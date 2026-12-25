// Y04 (D-TP-14, D-TP-67, Trello-Pivot §3) — the night's round: what the webhook missed is found, whatever the reason. One
// job a Bangkok day, started by the tick there is (no other Scheduler), in steps that fit a run each; where it got to is
// stored on the job, so the next tick goes on from there and a worker that died loses one step at most.
//   1. what gave up: syncs and new cards that failed every time are tried again;
//   2. cards that wait for their labels to be put right are looked at again;
//   3. every board in use, page by page: a card that may be a job now, and one of a job that somebody changed;
//   4. every open job: one without the card it should have gets it, and a card that is not where it was is noted.
// FU-92: after a restore nobody had prepared, before all that (`relink`): the cards made since the copy that was put
// back, and which job each is of, by OSS's own line on it. Until that is done nothing else about Trello goes on.
// It changes no job and writes nothing on Trello: it leaves the same jobs the webhook and the commands leave, which look
// at everything again. Finding the same twice therefore does nothing twice. A card that is no job and has no category or
// topic is read and forgotten.
import { TRELLO_BOARDS, TRELLO_RELINK_PATH, TRELLO_UNCLASSIFIED, allBoards, jobCardsInput, loadRequest, memoryOfRestored, needsAttention, relinkOf, syncsToTrello, trelloCardJobDocument, trelloCardJobPath, trelloCardPath, trelloLinkOf, trelloLinkPath, trelloSyncJobDocument, trelloSyncJobPath, trelloUnclassifiedPath, type StoredCard, type TrelloRelink } from '@gm/api/commands';
import { cardChanged, cardPlace, linkedRequestId, newCard, planJobCards, settleFoundCards, type CardContext, type FoundCard, type TrelloBoardFacts } from '@gm/domain';
import { MINUTE_MS, addElapsed } from '@gm/time';
import { JobFailed, SCHEDULED_WORK_COLLECTION, type JobContext, type JobHandler } from '../scheduled-work';
import type { DueCursor, StoredData, WorkerTransaction } from '../store';
import { MAX_TRELLO_PAGE, type TrelloCard } from '../trello';
import { directoryOf, membersOf } from './trello-people';
import { CLOCK_MARGIN_MS, type TrelloSyncDeps } from './trello-sync';

/** One job document per Bangkok date: a night that failed for good never stops the next. */
export const trelloReconcileJobId = (bangkokDate: string): string => `trello_reconcile-${bangkokDate}`;

/** What one run does at most: far less than its lease, and few calls in a row to Trello. */
export const STEPS_PER_RUN = 5;
export const RUN_BUDGET_MS = 2 * MINUTE_MS;
export const OPEN_JOBS_PER_STEP = 25;
/** Failed jobs of any kind are listed together, so more are read than are tried again. */
const FAILED_PER_STEP = 50;
/** Cards waiting for people: a list to be worked down, not an archive. */
const MAX_UNCLASSIFIED = 200;
const RETRIED: readonly unknown[] = ['trello_sync', 'trello_card'];

type Phase = 'relink' | 'settled' | 'failed' | 'unclassified' | 'cards' | 'jobs';
interface Progress {
  readonly phase: Phase;
  /** `relink`, `cards`: the board. */
  readonly board?: string;
  /** Where the last step of this phase (and board) stopped. */
  readonly after?: string;
  /** `failed`: with `after`, the time it is ordered by. */
  readonly at?: number;
  /** Boards Trello did not let OSS read, by how many: the round ends as failed, for the Admin to see. */
  readonly unread?: number;
}
const START: Progress = { phase: 'failed' };
export const RELINK: Progress = { phase: 'relink' };

export function trelloReconcileJob(deps: TrelloSyncDeps): JobHandler {
  const { store, client, now } = deps;

  return async (context: JobContext) => {
    const path = `${SCHEDULED_WORK_COLLECTION}/${context.job.id}`;
    /** Everything is written while this run is the job's latest. */
    async function checked<T>(work: (transaction: WorkerTransaction) => Promise<T>): Promise<T> {
      const run = await context.runChecked(work);
      if (run.kind !== 'ran') throw new Stopped();
      return run.value;
    }
    const sync = (transaction: WorkerTransaction, requestId: string) => transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now()));
    const lookAt = (transaction: WorkerTransaction, cardId: string) => transaction.set(trelloCardJobPath(cardId), trelloCardJobDocument(cardId, now()));
    const waits = (job: StoredData | undefined) => job?.state === 'scheduled';

    /** The board this step is at, and where on it. */
    async function boardOf({ board: boardId, after }: Progress) {
      const boards = (await checked(allBoards)).filter((one) => one.active).sort((a, b) => (a.boardId < b.boardId ? -1 : 1));
      const board = boards.find((one) => (boardId === undefined ? true : after === undefined ? one.boardId > boardId : one.boardId >= boardId));
      return { boards, board, after: board?.boardId === boardId ? after : undefined };
    }

    /** One page of one board: which of the cards made since the copy are of jobs that are there. */
    async function relink(progress: Progress): Promise<Progress> {
      const marker = relinkOf(await checked((transaction) => transaction.get(TRELLO_RELINK_PATH)));
      if (marker === undefined) return START;
      const { unread = 0 } = progress;
      const { board, after } = await boardOf(progress);
      if (board === undefined) {
        // Cards nobody has looked at yet would get a second one later: everything waits on, and the next tick looks again.
        if (unread > 0) throw new JobFailed('TRELLO_BOARD_UNREAD', true);
        return { phase: 'settled' };
      }
      const page = await client.listCards(board.boardId, { limit: MAX_TRELLO_PAGE, madeSince: Math.max(0, marker.since - CLOCK_MARGIN_MS), ...(after === undefined ? {} : { after }) });
      if (!page.ok) {
        // The others are looked at meanwhile.
        if (page.kind === 'not_found' || page.kind === 'permanent') return { phase: 'relink', board: board.boardId, unread: unread + 1 };
        throw new JobFailed(page.code);
      }
      // The first one made: a copy somebody made of a card carries the same line.
      for (const card of [...page.value.cards].sort((a, b) => (a.cardId < b.cardId ? -1 : 1))) {
        const requestId = await checked((transaction) => jobOf(transaction, card));
        if (requestId !== undefined) await settle(requestId, marker, card);
      }
      return { phase: 'relink', board: board.boardId, ...(page.value.next === undefined ? {} : { after: page.value.next }), ...(unread === 0 ? {} : { unread }) };
    }

    /** The job this card is of, unless the job has one on this board that was there first: then it is a copy, and a card of its own. */
    async function jobOf(transaction: WorkerTransaction, card: TrelloCard): Promise<string | undefined> {
      const row = (await transaction.get(trelloCardPath(card.cardId)))?.request_id;
      const requestId = typeof row === 'string' ? row : linkedRequestId(card.description);
      const loaded = requestId === undefined ? undefined : await loadRequest(transaction, requestId);
      if (requestId === undefined || loaded === undefined || !syncsToTrello(loaded.record)) return undefined;
      const { cards: linked } = trelloLinkOf(await transaction.get(trelloLinkPath(requestId)));
      const there = linked[card.boardId];
      const first = (there?.state === 'live' || there?.state === 'retired') && there.card_id! < card.cardId;
      return first || Object.values(linked).some((entry) => entry.card_id === card.cardId) ? undefined : requestId;
    }

    /** The cards of one job, with the one just found: which is its main one, and which OSS had put away. */
    async function settle(requestId: string, { rule }: TrelloRelink, found?: TrelloCard): Promise<void> {
      const known = await checked(async (transaction) => trelloLinkOf(await transaction.get(trelloLinkPath(requestId))).cards);
      const cards: FoundCard[] = found === undefined ? [] : [{ boardId: found.boardId, cardId: found.cardId, main: known[found.boardId]?.main === true, archived: found.archived, complete: found.complete }];
      for (const [boardId, { state, card_id: cardId, main }] of Object.entries(known)) {
        if (boardId === found?.boardId || cardId === undefined || (state !== 'live' && state !== 'retired')) continue;
        const read = await client.getCard(cardId);
        if (!read.ok && read.kind !== 'not_found' && read.kind !== 'permanent') throw new JobFailed(read.code);
        // One that is gone or went elsewhere is settled by the job's sync.
        if (read.ok && read.value.boardId === boardId) cards.push({ boardId, cardId, main, archived: read.value.archived, complete: read.value.complete });
      }
      const settled = settleFoundCards(cards);
      await checked(async (transaction) => {
        if (found !== undefined && (await jobOf(transaction, found)) !== requestId) return;
        const loaded = await loadRequest(transaction, requestId);
        if (loaded === undefined) return;
        const { record } = loaded;
        const stored = await transaction.get(trelloLinkPath(requestId));
        const link = trelloLinkOf(stored);
        const boards = await allBoards(transaction);
        const directory = await directoryOf(transaction, [record.assignee_id, record.handler_id, ...record.related_person_ids]);
        const next: Record<string, StoredCard> = { ...link.cards };
        for (const { boardId, main, state } of settled) {
          const entry = link.cards[boardId];
          const cardId = cards.find((card) => card.boardId === boardId)!.cardId;
          if (entry?.card_id === cardId && entry.state === state && entry.main === main) continue;
          // Asked for its technician's details, or not: better not asked than asked twice.
          next[boardId] = { state, main, card_id: cardId, commented_revision: record.revision, details_asked: true, ...(state === 'live' ? { revision: record.revision, touched: {}, restored: true as const } : {}) };
        }
        const changed = Object.keys(next).filter((boardId) => next[boardId] !== link.cards[boardId]);
        if (changed.length === 0) return;
        for (const boardId of changed) {
          const board = boards.find((one) => one.boardId === boardId);
          if (next[boardId]!.state === 'live' && board !== undefined) next[boardId] = { ...next[boardId]!, ...memoryOfRestored(rule, record, { ...link, cards: next }, { boardId, context: { board, directory }, boards }) };
        }
        const at = now();
        transaction.set(trelloLinkPath(requestId), { created_at: at, allowed: {}, ...stored, request_id: requestId, updated_at: at, cards: next, attention: needsAttention(next) });
        if (found !== undefined) {
          const { card_id: replaced } = link.cards[found.boardId] ?? {};
          if (replaced !== undefined && link.cards[found.boardId]?.state === 'live') transaction.delete(trelloCardPath(replaced));
          transaction.set(trelloCardPath(found.cardId), { request_id: requestId, board_id: found.boardId });
        }
        sync(transaction, requestId);
      });
    }

    /** The jobs that had more than one card in the copy: the job may have gone back to the other since. */
    async function settled({ after }: Progress): Promise<Progress> {
      const marker = relinkOf(await checked((transaction) => transaction.get(TRELLO_RELINK_PATH)));
      const left = (marker?.requestIds ?? []).filter((id) => after === undefined || id > after).sort();
      const page = left.slice(0, OPEN_JOBS_PER_STEP);
      if (marker !== undefined) for (const requestId of page) await settle(requestId, marker);
      if (left.length > page.length) return { phase: 'settled', after: page.at(-1)! };
      await checked(async (transaction) => transaction.delete(TRELLO_RELINK_PATH));
      return START;
    }

    async function failed({ after, at, ...progress }: Progress): Promise<Progress> {
      const cursor: DueCursor | undefined = after === undefined || at === undefined ? undefined : { id: after, at };
      const rows = await store.due('scheduled_work', 'failed', context.now, FAILED_PER_STEP, cursor);
      for (const { id, data } of rows) {
        if (!RETRIED.includes(data.kind)) continue;
        await checked(async (transaction) => {
          const job = await transaction.get(`${SCHEDULED_WORK_COLLECTION}/${id}`);
          if (job?.state !== 'failed') return;
          if (typeof job.request_id === 'string') sync(transaction, job.request_id);
          else if (typeof job.card_id === 'string') lookAt(transaction, job.card_id);
        });
      }
      const last = rows.at(-1);
      return last === undefined || rows.length < FAILED_PER_STEP ? { ...progress, phase: 'unclassified' } : { ...progress, phase: 'failed', after: last.id, at: Number(last.data.next_run_at) };
    }

    async function unclassified(progress: Progress): Promise<Progress> {
      await checked(async (transaction) => {
        for (const { id } of await listAll(transaction, TRELLO_UNCLASSIFIED, MAX_UNCLASSIFIED)) lookAt(transaction, id);
      });
      return { ...progress, phase: 'cards' };
    }

    /** One page of one board. */
    async function cards(progress: Progress): Promise<Progress> {
      const { unread = 0 } = progress;
      const { boards, board, after: next } = await boardOf(progress);
      if (board === undefined) return { phase: 'jobs', ...(unread === 0 ? {} : { unread }) };
      const since = await checked(async (transaction) => {
        const stored = await transaction.get(`${TRELLO_BOARDS}/${board.boardId}`);
        if (stored === undefined || typeof stored.sync_since === 'number') return stored?.sync_since as number | undefined;
        // Not `updated_at`: the Admin's own page has not become old by this.
        transaction.set(`${TRELLO_BOARDS}/${board.boardId}`, { ...stored, sync_since: now() });
        return now();
      });
      const page = await client.listCards(board.boardId, { limit: MAX_TRELLO_PAGE, ...(next === undefined ? {} : { after: next }) });
      if (!page.ok) {
        // Nothing wrong with the others: they go on.
        if (page.kind === 'not_found' || page.kind === 'permanent') return { phase: 'cards', board: board.boardId, unread: unread + 1 };
        throw new JobFailed(page.code);
      }
      const listed = page.value.cards;
      const { known, directory } = await checked(async (transaction) => {
        const jobs = new Map<string, string>();
        for (const { cardId } of listed) {
          const requestId = (await transaction.get(trelloCardPath(cardId)))?.request_id;
          if (typeof requestId === 'string') jobs.set(cardId, requestId);
        }
        return { known: jobs, directory: await membersOf(transaction, listed.flatMap((card) => (jobs.has(card.cardId) ? card.memberIds : []))) };
      });
      for (const card of listed) {
        const requestId = known.get(card.cardId);
        if (requestId !== undefined) await ofJob(requestId, card, { board, directory }, boards);
        else if (newCard(card, { board, directory }, since).kind !== 'leave') await maybeJob(card.cardId);
      }
      return { phase: 'cards', board: board.boardId, ...(page.value.next === undefined ? {} : { after: page.value.next }), ...(unread === 0 ? {} : { unread }) };
    }

    const maybeJob = (cardId: string) =>
      checked(async (transaction) => {
        // One that waits for its labels was looked at in step 2.
        if ((await transaction.get(trelloUnclassifiedPath(cardId))) === undefined && !waits(await transaction.get(trelloCardJobPath(cardId)))) lookAt(transaction, cardId);
      });

    const ofJob = (requestId: string, card: TrelloCard, context: CardContext, boards: readonly TrelloBoardFacts[]) =>
      checked(async (transaction) => {
        const stored = await transaction.get(trelloLinkPath(requestId));
        const { cards: linked } = trelloLinkOf(stored);
        const [on, entry] = Object.entries(linked).find(([, one]) => one.card_id === card.cardId) ?? [];
        if (stored === undefined || on === undefined || entry === undefined || (entry.state !== 'live' && entry.state !== 'lost')) return;
        const place = cardPlace({ boardId: on, main: entry.main, otherBoardIds: Object.keys(linked).filter((one) => one !== on) }, card, boards);
        // Who was on it and is not any more: only somebody still bound to the same member was taken off.
        const left = (entry.seen?.personIds ?? []).filter((id) => !card.memberIds.includes(entry.seen?.ids[id] ?? ''));
        const everybody = { ...context, directory: { ...(await directoryOf(transaction, left)), ...context.directory } };
        // Where it is, a lost one is found again: the board was out of reach for a while, or it came back.
        const found = entry.state === 'lost' && place !== 'gone';
        if (!found && (entry.state !== 'live' || (place === 'here' && !cardChanged(entry.seen, card, everybody)))) return;
        again(transaction, requestId, stored, on, { ...entry, state: 'live' });
      });

    /** Its next sync reads the card. Who changed it is not known. */
    function again(transaction: WorkerTransaction, requestId: string, stored: StoredData, boardId: string, entry: StoredCard): void {
      transaction.set(trelloLinkPath(requestId), { ...stored, updated_at: now(), cards: { ...trelloLinkOf(stored).cards, [boardId]: { ...entry, touched: entry.touched ?? {} } } });
      sync(transaction, requestId);
    }

    async function jobs({ after, ...progress }: Progress): Promise<Progress | undefined> {
      const ids = await context.openRequests(after, OPEN_JOBS_PER_STEP);
      for (const requestId of ids) await open(requestId);
      const last = ids.at(-1);
      return last === undefined || ids.length < OPEN_JOBS_PER_STEP ? undefined : { ...progress, phase: 'jobs', after: last };
    }

    async function open(requestId: string): Promise<void> {
      const live = await checked(async (transaction) => {
        const loaded = await loadRequest(transaction, requestId);
        if (loaded === undefined || !syncsToTrello(loaded.record) || waits(await transaction.get(trelloSyncJobPath(requestId)))) return [];
        const link = trelloLinkOf(await transaction.get(trelloLinkPath(requestId)));
        const boards = await allBoards(transaction);
        const active = (boardId: string) => boards.some((board) => board.boardId === boardId && board.active);
        const unmade = planJobCards(jobCardsInput(loaded.record, link), boards).cards.some(({ boardId }) => link.cards[boardId] === undefined);
        if (unmade || Object.entries(link.cards).some(([boardId, { state }]) => state === 'creating' && active(boardId))) {
          sync(transaction, requestId);
          return [];
        }
        return Object.entries(link.cards).filter(([boardId, { state }]) => state === 'live' && active(boardId));
      });
      for (const [boardId, { card_id: cardId }] of live) {
        const read = await client.getCard(cardId!);
        if (!read.ok && read.kind !== 'not_found') throw new JobFailed(read.code);
        // One that is there was compared with the rest of its board.
        if (read.ok && read.value.boardId === boardId) continue;
        await checked(async (transaction) => {
          const stored = await transaction.get(trelloLinkPath(requestId));
          const entry = trelloLinkOf(stored).cards[boardId];
          if (stored !== undefined && entry?.state === 'live' && entry.card_id === cardId) again(transaction, requestId, stored, boardId, entry);
        });
      }
    }

    const STEPS = { relink, settled, failed, unclassified, cards, jobs } satisfies Record<Phase, (progress: Progress) => Promise<Progress | undefined>>;
    const stored = context.job.data.progress as Progress | undefined;
    let progress: Progress = stored ?? START;
    try {
      const until = addElapsed(now(), RUN_BUDGET_MS);
      for (let step = 0; step < STEPS_PER_RUN && now() < until; step += 1) {
        const next = await STEPS[progress.phase](progress);
        if (next === undefined) {
          if (progress.unread !== undefined) throw new JobFailed('TRELLO_BOARD_UNREAD', true);
          return { kind: 'done' };
        }
        progress = next;
        const at = progress;
        // A step done: the next one has all its tries before it.
        await checked(async (transaction) => transaction.set(path, { ...(await transaction.get(path)), progress: at, attempts: 0 }));
      }
      return { kind: 'reschedule', at: addElapsed(now(), MINUTE_MS) };
    } catch (error) {
      if (error instanceof Stopped) return { kind: 'superseded' };
      throw error;
    }
  };
}

/** Another worker has the job now. */
class Stopped extends Error {}

const listAll = (transaction: WorkerTransaction, collection: string, limit: number) => {
  if (transaction.listAll === undefined) throw new Error('this store cannot list');
  return transaction.listAll(collection, limit);
};

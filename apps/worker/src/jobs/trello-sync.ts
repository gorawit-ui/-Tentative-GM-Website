// Y02 (D-TP-14/21/52/53, D-TP-65) — the `trello_sync` job of one request: its cards on Trello say what the job says
// now, whatever happened in between. From the latest job each time, so a rerun writes nothing that is there already.
//   - The answer of a creation is stored on its own, not under the job's lease: a card that was made is never
//     forgotten because the job changed meanwhile. An answer that never came is looked up on the board (OSS's own
//     line in the text) before anything is made again: Trello has no idempotency key.
//   - A comment is marked before it is sent and told at most once; a step is never told twice.
//   - Trello is only called between transactions. What it refuses or cannot do ends this job, which the tick tries
//     again within bounds; the request itself is never touched. No card is ever deleted.
import { gmHistoryPath, historyPath, allBoards, jobCardsInput, loadRequest, syncsToTrello, trelloLinkOf, trelloLinkPath, type LifecycleDirectories, type StoredCard, type TrelloLink } from '@gm/api/commands';
import { repairDetailsOf, type RequestRecord } from '@gm/contracts';
import {
  JOB_LEASE_MS,
  REPAIR_TOPIC,
  DEFAULT_PRIORITY,
  cardFor,
  cardSync,
  eventComment,
  linkedRequestId,
  mentionedOwners,
  planJobCards,
  repairDetailsComment,
  sameSentCard,
  sentCard,
  type CardChange,
  type CardContext,
  type CardJob,
  type CommentEvent,
  type PlannedCard,
  type TrelloBoardFacts,
} from '@gm/domain';
import { MINUTE_MS, addElapsed, type Instant } from '@gm/time';
import { requestLink } from '../messages';
import { JobFailed, type JobContext, type JobHandler } from '../scheduled-work';
import type { StoredData, WorkerStore, WorkerTransaction } from '../store';
import { MAX_TRELLO_PAGE, type TrelloAnswer, type TrelloCard, type TrelloClient, type TrelloFailure } from '../trello';

export interface TrelloSyncDeps {
  readonly store: WorkerStore;
  readonly client: TrelloClient;
  readonly webBaseUrl: string;
  readonly now: () => Instant;
}

/** Steps told in one run at most, the latest ones: a card is for following the job, not its archive. */
export const MAX_COMMENTED_STEPS = 20;
/** Pages looked through for a card whose creation got no answer; only cards made since then are asked for. */
const MAX_LOOKED_PAGES = 20;
/** Trello's clock may be behind this one. */
const CLOCK_MARGIN_MS = 5 * MINUTE_MS;
const UNKNOWN_GM = 'ทีม GM';

/** The job changed while this ran: the newer sync job does the rest. */
class Overtaken extends Error {}

interface Loaded {
  readonly record: RequestRecord;
  readonly link: TrelloLink;
  readonly boards: readonly TrelloBoardFacts[];
  /** Trello member → person, for the people of this job, now and as last written. */
  readonly directory: CardContext['directory'];
  readonly names: ReadonlyMap<string, string>;
}

const fail = ({ kind, code }: TrelloFailure): never => {
  throw new JobFailed(code, kind === 'permanent');
};

export function trelloSyncJob(deps: TrelloSyncDeps, directories: Pick<LifecycleDirectories, 'peopleDirectory'>): JobHandler {
  const { store, client, webBaseUrl, now } = deps;

  return async (context: JobContext) => {
    const { request_id: given } = context.job.data;
    if (typeof given !== 'string' || given === '') throw new JobFailed('JOB_INVALID', true);
    const requestId: string = given;
    const url = requestLink(webBaseUrl, requestId);

    /** A step that only counts while this run is the job's latest. */
    async function checked<T>(work: (transaction: WorkerTransaction) => Promise<T>): Promise<T> {
      const run = await context.runChecked(work);
      if (run.kind !== 'ran') throw new Overtaken();
      return run.value;
    }

    const load = async (transaction: WorkerTransaction): Promise<Loaded | undefined> => {
      const loaded = await loadRequest(transaction, requestId);
      if (loaded === undefined || !syncsToTrello(loaded.record)) return undefined;
      const { record } = loaded;
      const link = trelloLinkOf(await transaction.get(trelloLinkPath(requestId)));
      const boards = await allBoards(transaction);
      const people = [...new Set([record.assignee_id, record.handler_id, ...record.related_person_ids, ...Object.values(link.cards).flatMap((card) => card.sent?.personIds ?? [])].filter((id) => id !== undefined))];
      const directory: Record<string, { personId: string; isGm: boolean }> = {};
      for (const personId of people) {
        const person = await transaction.get(`people/${personId}`);
        if (typeof person?.trello_member_id === 'string') directory[person.trello_member_id] = { personId, isGm: true };
      }
      return { record, link, boards, directory, names: await directories.peopleDirectory.displayNames(transaction, people) };
    };

    const write = (transaction: WorkerTransaction, stored: StoredData | undefined, boardId: string, card: StoredCard | undefined) => {
      const { [boardId]: _before, ...others } = trelloLinkOf(stored).cards;
      const at = now();
      transaction.set(trelloLinkPath(requestId), { created_at: at, allowed: {}, ...stored, request_id: requestId, updated_at: at, cards: { ...others, ...(card === undefined ? {} : { [boardId]: card }) } });
    };
    /** What is known now about one card, whoever changed the job meanwhile. */
    const save = (boardId: string, change: (card: StoredCard | undefined) => StoredCard | undefined) =>
      store.runTransaction(async (transaction) => {
        const stored = await transaction.get(trelloLinkPath(requestId));
        write(transaction, stored, boardId, change(trelloLinkOf(stored).cards[boardId]));
      });
    const lost = (boardId: string) => save(boardId, (card) => ({ ...card!, state: 'lost' }));

    /** Everything at once; if that is refused, without the members (one of them may not be on that board). */
    async function writeWithMembers<T>(change: CardChange, call: (change: CardChange) => Promise<TrelloAnswer<T>>): Promise<{ readonly answer: TrelloAnswer<T>; readonly refused?: string }> {
      const answer = await call(change);
      if (answer.ok || answer.kind !== 'permanent' || (change.memberIds ?? []).length === 0) return { answer };
      const { memberIds: _members, ...rest } = change;
      return { answer: await call(rest), refused: answer.code };
    }

    /** A creation without an answer: is the card there? */
    async function recover(boardId: string, entry: StoredCard): Promise<void> {
      const startedAt = entry.started_at ?? 0;
      if (entry.unanswered !== true && addElapsed(startedAt, JOB_LEASE_MS) > now()) throw new JobFailed('TRELLO_CREATE_RUNNING');
      let found: TrelloCard | undefined;
      let after: string | undefined;
      for (let page = 0; found === undefined; page += 1) {
        if (page === MAX_LOOKED_PAGES) throw new JobFailed('TRELLO_LOOK_TOO_LONG');
        const answer = await client.listCards(boardId, { limit: MAX_TRELLO_PAGE, madeSince: startedAt - CLOCK_MARGIN_MS, ...(after === undefined ? {} : { after }) });
        if (!answer.ok) return fail(answer);
        // The first one made: a copy somebody made of it carries the same line.
        found = answer.value.cards.filter((card) => linkedRequestId(card.description) === requestId).sort((a, b) => (a.cardId < b.cardId ? -1 : 1))[0];
        after = answer.value.next;
        if (after === undefined) break;
      }
      const card = found;
      await save(boardId, (latest) => {
        if (latest?.state !== 'creating') return latest;
        if (card === undefined) return undefined;
        const { started_at: _started, unanswered: _unanswered, ...rest } = latest;
        return { ...rest, state: 'live', card_id: card.cardId };
      });
    }

    async function create(planned: PlannedCard, job: CardJob, on: CardContext, revision: number): Promise<void> {
      const { boardId, main } = planned;
      const mine = await checked(async (transaction) => {
        const stored = await transaction.get(trelloLinkPath(requestId));
        if (trelloLinkOf(stored).cards[boardId] !== undefined) return false;
        write(transaction, stored, boardId, { state: 'creating', main, started_at: now(), commented_revision: revision });
        return true;
      });
      if (!mine) throw new JobFailed('TRELLO_CREATE_RUNNING');
      const { name, description, labelIds, memberIds } = cardFor(job, on);
      const { answer, refused } = await writeWithMembers({ memberIds }, ({ memberIds: members = [] }) => client.createCard({ listId: on.board.inboxListId!, name, description, labelIds, memberIds: members }));
      if (!answer.ok) {
        await save(boardId, (card) => (answer.kind === 'unknown' && card !== undefined ? { ...card, unanswered: true } : undefined));
        return fail(answer);
      }
      await save(boardId, () => ({ state: 'live', main, card_id: answer.value.cardId, sent: sentCard(job), commented_revision: revision, ...(refused === undefined ? {} : { refused }) }));
    }

    async function update(planned: PlannedCard, entry: StoredCard, job: CardJob, on: CardContext, revision: number): Promise<void> {
      const { boardId, main } = planned;
      const sent = sentCard(job, entry.sent);
      const back = entry.state === 'retired';
      if (!back && entry.main === main && entry.sent !== undefined && sameSentCard(sent, entry.sent)) return;
      const read = await client.getCard(entry.card_id!);
      if (!read.ok) return read.kind === 'not_found' ? lost(boardId) : fail(read);
      // Moved to another board, its labels mean something else: for a person to settle.
      if (read.value.boardId !== boardId) return lost(boardId);
      const change = cardSync(job, entry.sent, read.value, on);
      let refused: string | undefined;
      if (Object.keys(change).length > 0) {
        await checked(async () => undefined);
        const written = await writeWithMembers(change, (one) => (Object.keys(one).length === 0 ? Promise.resolve(read) : client.updateCard(entry.card_id!, one)));
        if (!written.answer.ok) return written.answer.kind === 'not_found' ? lost(boardId) : fail(written.answer);
        ({ refused } = written);
      }
      await save(boardId, (card) => {
        const { refused: _refused, ...rest } = card ?? entry;
        // Back on a board it had left: what happened elsewhere meanwhile is not told here.
        return { ...rest, state: 'live', main, sent, ...(back ? { commented_revision: revision } : {}), ...(refused === undefined ? {} : { refused }) };
      });
    }

    /** One comment, at most once: `claim` marks it before it is sent, `undo` after Trello said it was not done. */
    async function tell(boardId: string, cardId: string, text: string, mentionMemberIds: readonly string[], claim: (card: StoredCard) => StoredCard | undefined, undo: (card: StoredCard) => StoredCard): Promise<'told' | 'lost'> {
      const mine = await checked(async (transaction) => {
        const stored = await transaction.get(trelloLinkPath(requestId));
        const card = trelloLinkOf(stored).cards[boardId];
        const next = card === undefined ? undefined : claim(card);
        if (next !== undefined) write(transaction, stored, boardId, next);
        return next !== undefined;
      });
      if (!mine) return 'told';
      const answer = await client.addComment(cardId, { text, mentionMemberIds });
      // `unknown`: it may be there, and there is no way to tell. Better not told than told twice.
      if (answer.ok || answer.kind === 'unknown') return 'told';
      if (answer.kind === 'not_found') {
        await lost(boardId);
        return 'lost';
      }
      if (answer.kind === 'permanent') {
        await save(boardId, (card) => ({ ...card!, refused: answer.code }));
        return 'told';
      }
      await save(boardId, (card) => undo(card!));
      return fail(answer);
    }

    async function comment(planned: PlannedCard, loaded: Loaded): Promise<void> {
      const { boardId, personIds } = planned;
      const { record, link, directory } = loaded;
      const entry = link.cards[boardId]!;
      const memberIds = (people: readonly string[]) => Object.entries(directory).flatMap(([memberId, { personId }]) => (people.includes(personId) ? [memberId] : []));
      const about = { isConfidential: record.is_confidential, url };
      const last = record.revision;
      const from = Math.max(entry.commented_revision ?? last, last - MAX_COMMENTED_STEPS);
      const steps = from >= last ? [] : await stepsAfter(from, last);
      for (const { revision, event, actorId } of steps) {
        const text = eventComment(event, about);
        if (text === undefined) continue;
        const told = await tell(
          boardId,
          entry.card_id!,
          text,
          memberIds(mentionedOwners([record.assignee_id, record.handler_id], personIds, actorId)),
          (card) => ((card.commented_revision ?? 0) >= revision || card.posting === revision ? undefined : { ...card, commented_revision: revision - 1, posting: revision }),
          ({ posting: _posting, ...card }) => card,
        );
        if (told === 'lost') return;
      }
      if (from < last || entry.posting !== undefined) {
        await save(boardId, (card) => {
          const { posting: _posting, ...rest } = card!;
          return { ...rest, commented_revision: Math.max(last, rest.commented_revision ?? 0) };
        });
      }
    }

    /** The job's steps after `from`, people by name. A step only GM may read is in `gm_history` alone (D-TP-59). */
    const stepsAfter = (from: number, last: number) =>
      store.runTransaction(async (transaction) => {
        const stored: { readonly revision: number; readonly data: StoredData }[] = [];
        for (let revision = from + 1; revision <= last; revision += 1) {
          const data = (await transaction.get(historyPath(requestId, revision))) ?? (await transaction.get(gmHistoryPath(requestId, revision)));
          if (data !== undefined) stored.push({ revision, data });
        }
        const id = (data: StoredData, key: string) => (typeof data[key] === 'string' ? data[key] : undefined);
        const PEOPLE = ['actor_id', 'assignee_id', 'previous_assignee_id', 'handler_id', 'previous_handler_id'];
        const names = await directories.peopleDirectory.displayNames(transaction, [...new Set(stored.flatMap(({ data }) => PEOPLE.map((key) => id(data, key))).filter((one) => one !== undefined && one !== 'system') as string[])]);
        // D-S10-1: never an e-mail in place of a name.
        const nameOf = (personId: string | undefined) => (personId === undefined ? undefined : [names.get(personId)].find((name) => name !== undefined && !name.includes('@')) ?? UNKNOWN_GM);
        return stored.map(({ revision, data }) => {
          const actorId = id(data, 'actor_id') ?? 'system';
          const waitingOn = data.waiting_on as { readonly kind?: unknown; readonly team_label?: unknown } | undefined;
          const event: CommentEvent = {
            kind: String(data.kind),
            at: Number(data.at),
            actor: actorId === 'system' ? undefined : nameOf(actorId),
            to: nameOf(id(data, data.kind === 'delegated' ? 'handler_id' : 'assignee_id')),
            from: nameOf(id(data, data.kind === 'delegated' ? 'previous_handler_id' : 'previous_assignee_id')),
            waitingOn: waitingOn === undefined ? undefined : { kind: String(waitingOn.kind), team: typeof waitingOn.team_label === 'string' ? waitingOn.team_label : undefined },
          };
          return { revision, actorId, event };
        });
      });

    /** D-TP-51: once, for a repair with nothing filled in. */
    async function askForDetails(planned: PlannedCard, { record, link }: Loaded): Promise<void> {
      const entry = link.cards[planned.boardId];
      const open = record.status !== 'completed' && record.status !== 'cancelled';
      if (entry?.state !== 'live' || !planned.main || entry.details_asked === true || !open || record.is_confidential || record.topic !== REPAIR_TOPIC || Object.keys(repairDetailsOf(record.repair_details)).length > 0) return;
      await tell(
        planned.boardId,
        entry.card_id!,
        repairDetailsComment(url),
        [],
        (card) => (card.details_asked === true ? undefined : { ...card, details_asked: true }),
        ({ details_asked: _asked, ...card }) => card,
      );
    }

    async function retire(boardId: string, entry: StoredCard, job: CardJob): Promise<void> {
      await checked(async () => undefined);
      const answer = await client.updateCard(entry.card_id!, { archived: true });
      if (!answer.ok) return answer.kind === 'not_found' ? lost(boardId) : fail(answer);
      await save(boardId, (card) => ({ ...card!, state: 'retired', main: false, sent: { ...(card!.sent ?? sentCard(job)), archived: true } }));
    }

    try {
      const first = await checked(load);
      if (first === undefined) return { kind: 'superseded' };
      const active = (boardId: string) => first.boards.some((board) => board.boardId === boardId && board.active);
      for (const [boardId, entry] of Object.entries(first.link.cards)) if (entry.state === 'creating' && active(boardId)) await recover(boardId, entry);

      const loaded = (await checked(load)) ?? first;
      const { record, link, boards, directory } = loaded;
      const plan = planJobCards(jobCardsInput(record, link), boards);
      const jobOn = (personIds: readonly string[]): CardJob => ({
        url,
        requestNumber: record.request_number,
        title: record.summary_title,
        description: record.description,
        category: record.category,
        topic: record.topic,
        priority: record.priority ?? DEFAULT_PRIORITY,
        locationId: record.location_id,
        isConfidential: record.is_confidential,
        // No field of its own in OSS (FU-79): the label HR on a card stays as the team put it.
        teamLabels: [],
        status: record.status,
        personIds,
      });
      const on = (boardId: string): CardContext => ({ board: boards.find((board) => board.boardId === boardId)!, directory });
      for (const planned of plan.cards) {
        const entry = link.cards[planned.boardId];
        const job = jobOn(planned.personIds);
        if (entry === undefined) await create(planned, job, on(planned.boardId), record.revision);
        else await update(planned, entry, job, on(planned.boardId), record.revision);
      }

      const after = (await checked(load)) ?? loaded;
      const told = [...plan.cards, ...plan.retire.map((boardId) => ({ boardId, main: false, personIds: link.cards[boardId]?.sent?.personIds ?? [] }))];
      for (const planned of told) if (after.link.cards[planned.boardId]?.state === 'live') await comment(planned, after);
      for (const planned of plan.cards) await askForDetails(planned, after);
      for (const boardId of plan.retire) await retire(boardId, link.cards[boardId]!, jobOn([]));
      return { kind: 'done' };
    } catch (error) {
      if (error instanceof Overtaken) return { kind: 'superseded' };
      throw error;
    }
  };
}

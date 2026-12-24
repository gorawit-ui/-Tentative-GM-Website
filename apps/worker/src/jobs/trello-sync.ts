// Y02/Y03 (D-TP-14/21/28/29/52/53, D-TP-65/66) — the `trello_sync` job of one request, both ways: first what people did
// on its cards is taken into the job (@gm/api takeIncoming), then its cards on Trello say what the job says now,
// whatever happened in between. From the latest job each time, so a rerun writes nothing that is there already.
//   - The cards are read once a run, and only when the job or (so the webhook said) a card changed. What OSS writes
//     comes back as a webhook too: the card is then as it was last seen, and nothing follows from it.
//   - The answer of a creation is stored on its own, not under the job's lease: a card that was made is never
//     forgotten because the job changed meanwhile. An answer that never came is looked up on the board (OSS's own
//     line in the text) before anything is made again: Trello has no idempotency key.
//   - A comment is marked before it is sent and told at most once; a step is never told twice.
//   - Trello is only called between transactions. What it refuses or cannot do ends this job, which the tick tries
//     again within bounds; the request itself is never touched. No card is ever deleted.
import { MAX_BOARDS, cancelDeleted, gmHistoryPath, historyPath, allBoards, cardWaits, jobCardsInput, loadRequest, needsAttention, syncsToTrello, takeIncoming, trelloCardPath, trelloLinkOf, trelloLinkPath, type IncomingOutcome, type LifecycleDirectories, type StoredCard, type TrelloLink } from '@gm/api/commands';
import { repairDetailsOf, type RequestRecord } from '@gm/contracts';
import {
  JOB_LEASE_MS,
  REPAIR_TOPIC,
  DEFAULT_PRIORITY,
  cardFor,
  cardPlace,
  cardProblems,
  cardSync,
  eventComment,
  isOpenStatus,
  linkedRequestId,
  mentionedOwners,
  movedCard,
  planJobCards,
  rememberCard,
  repairDetailsComment,
  sameSentCard,
  seenCard,
  sentCard,
  type CardChange,
  type CardContext,
  type CardJob,
  type CommentEvent,
  type DeploymentEnvironment,
  type JobOutcome,
  type PlannedCard,
  type TrelloBoardFacts,
} from '@gm/domain';
import { MINUTE_MS, addElapsed, type Instant } from '@gm/time';
import { requestLink } from '../messages';
import { JobFailed, type JobContext, type JobHandler } from '../scheduled-work';
import type { StoredData, WorkerStore, WorkerTransaction } from '../store';
import { MAX_TRELLO_PAGE, type TrelloAnswer, type TrelloCard, type TrelloClient, type TrelloFailure } from '../trello';
import { isGmNow, membersOf } from './trello-people';

export interface TrelloSyncDeps {
  readonly store: WorkerStore;
  readonly client: TrelloClient;
  readonly webBaseUrl: string;
  readonly now: () => Instant;
  /** Y04: decides the number of a job made from a card (GM- / DEV-). */
  readonly environment: DeploymentEnvironment;
}

/** Steps told in one run at most, the latest ones: a card is for following the job, not its archive. */
export const MAX_COMMENTED_STEPS = 20;
/** Pages looked through for a card whose creation got no answer; only cards made since then are asked for. */
const MAX_LOOKED_PAGES = 20;
/** Trello's clock may be behind this one. */
const CLOCK_MARGIN_MS = 5 * MINUTE_MS;
const UNKNOWN_GM = 'ทีม GM';
const UNKNOWN_MEMBER = 'สมาชิกบน Trello';
/** Steps taken from the cards in one run; far more than there are things to change on a card. */
const MAX_INCOMING_STEPS = 30;

/** The job changed while this ran: the newer sync job does the rest. */
class Overtaken extends Error {}
/** Y04: a card is on another board now; everything is planned again from there. */
class Moved extends Error {}

interface Loaded {
  readonly record: RequestRecord;
  readonly link: TrelloLink;
  readonly boards: readonly TrelloBoardFacts[];
  /** Trello member → person, for the people of this job, now and as last written. */
  readonly directory: CardContext['directory'];
  readonly gmPersonIds: readonly string[];
}

/** A card as read in this run, and what the webhook had said of it by then. */
interface ReadCard {
  readonly card: TrelloCard;
  readonly touched: StoredCard['touched'];
}
type Refusal = Extract<IncomingOutcome, { kind: 'refused' }>;

const fail = ({ kind, code }: TrelloFailure): never => {
  throw new JobFailed(code, kind === 'permanent');
};

export function trelloSyncJob(deps: TrelloSyncDeps, directories: LifecycleDirectories): JobHandler {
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
      const people = [...new Set([record.assignee_id, record.handler_id, ...record.related_person_ids, ...Object.values(link.cards).flatMap((card) => [...(card.sent?.personIds ?? []), ...(card.seen?.personIds ?? [])])].filter((id) => id !== undefined))];
      const directory: Record<string, { personId: string; isGm: boolean }> = {};
      const gmPersonIds: string[] = [];
      for (const personId of people) {
        const person = await transaction.get(`people/${personId}`);
        if (isGmNow(person)) gmPersonIds.push(personId);
        if (typeof person?.trello_member_id === 'string') directory[person.trello_member_id] = { personId, isGm: isGmNow(person) };
      }
      return { record, link, boards, directory, gmPersonIds };
    };

    /** Whoever is on the cards or touched them, and is bound to a person. */
    const peopleOf = (memberIds: readonly string[]) => store.runTransaction((transaction) => membersOf(transaction, memberIds));

    const write = (transaction: WorkerTransaction, stored: StoredData | undefined, boardId: string, card: StoredCard | undefined) => {
      const { [boardId]: _before, ...others } = trelloLinkOf(stored).cards;
      const at = now();
      const cards = { ...others, ...(card === undefined ? {} : { [boardId]: card }) };
      transaction.set(trelloLinkPath(requestId), { created_at: at, allowed: {}, ...stored, request_id: requestId, updated_at: at, cards, attention: needsAttention(cards) });
      // Y03: how the webhook finds the job of a card.
      if (card?.state === 'live') transaction.set(trelloCardPath(card.card_id!), { request_id: requestId, board_id: boardId });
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
      // As it was asked for: whatever somebody did to it since is theirs, and comes with the next look.
      const seen = seenCard({ cardId: answer.value.cardId, boardId, name, description, labelIds, memberIds: refused === undefined ? memberIds : [], complete: false, archived: false }, on, !job.isConfidential);
      await save(boardId, () => ({ state: 'live', main, card_id: answer.value.cardId, sent: sentCard(job), seen, revision, commented_revision: revision, ...(refused === undefined ? {} : { refused }) }));
    }

    const unchanged = ({ main }: PlannedCard, entry: StoredCard, job: CardJob) => entry.state === 'live' && entry.main === main && entry.sent !== undefined && sameSentCard(sentCard(job, entry.sent), entry.sent);

    /** The card, or undefined when it is not where it was: for a person to settle. */
    async function look(boardId: string, entry: StoredCard): Promise<TrelloCard | undefined> {
      const read = await client.getCard(entry.card_id!);
      if (!read.ok && read.kind !== 'not_found') return fail(read);
      const card = read.ok ? read.value : undefined;
      if (card?.boardId === boardId) return card;
      const moved = await checked(async (transaction) => {
        const stored = await transaction.get(trelloLinkPath(requestId));
        const { cards, chosen } = trelloLinkOf(stored);
        const { [boardId]: latest, ...others } = cards;
        const boards = await allBoards(transaction);
        if (latest?.card_id !== entry.card_id || card === undefined || cardPlace({ boardId, main: entry.main, otherBoardIds: Object.keys(others) }, card, boards) !== 'moved') return false;
        const loaded = await loadRequest(transaction, requestId);
        const directory = await membersOf(transaction, card.memberIds);
        // The job goes with its card (D-TP-30): that is where the team put it.
        const assigneeId = loaded?.record.assignee_id;
        const next = { ...stored, cards: others, chosen: { ...chosen, board_id: card.boardId, assignee_id: assigneeId } };
        if (assigneeId === undefined) delete (next.chosen as { assignee_id?: string | undefined }).assignee_id;
        write(transaction, next, card.boardId, { ...latest!, ...movedCard(latest!, card, { board: boards.find((one) => one.boardId === card.boardId)!, directory }), touched: latest!.touched ?? {} });
        return true;
      });
      if (moved) throw new Moved();
      // Deleted, for sure: Trello said so. Merely not to be found may be a board out of reach, and changes no job.
      const deleted = card === undefined ? entry.touched?.deleted : undefined;
      if (deleted !== undefined && entry.main) {
        const by = deleted.member_id === undefined ? undefined : (await peopleOf([deleted.member_id]))[deleted.member_id]?.personId;
        await checked((transaction) => cancelDeleted(transaction, { requestId, boardId, personId: by, now: now() }, directories));
      } else await lost(boardId);
      return undefined;
    }

    async function update(planned: PlannedCard, entry: StoredCard, job: CardJob, on: CardContext, revision: number, given: ReadCard | undefined, refusals: readonly Refusal[]): Promise<void> {
      const { boardId, main } = planned;
      const back = entry.state === 'retired';
      if (given === undefined && unchanged(planned, entry, job)) return;
      const card = given?.card ?? (await look(boardId, entry));
      if (card === undefined) return;
      const change = cardSync(job, entry.sent, card, on);
      let refused: string | undefined;
      if (Object.keys(change).length > 0) {
        await checked(async () => undefined);
        const written = await writeWithMembers(change, (one) => (Object.keys(one).length === 0 ? Promise.resolve({ ok: true, value: card }) : client.updateCard(entry.card_id!, one)));
        if (!written.answer.ok) return written.answer.kind === 'not_found' ? lost(boardId) : fail(written.answer);
        ({ refused } = written);
      }
      const { memberIds: _members, ...withoutMembers } = change;
      const written: TrelloCard = { ...card, ...(refused === undefined ? change : withoutMembers) };
      const [before, after] = [card, written].map((one) => seenCard(one, on, !job.isConfidential, entry.seen)) as [NonNullable<StoredCard['seen']>, NonNullable<StoredCard['seen']>];
      const problems = cardProblems(written, on);
      const mine = refusals.filter((one) => one.boardId === boardId);
      const unmapped = written.memberIds.filter((id) => on.directory[id] === undefined).length;
      const seen = rememberCard(back ? undefined : entry.seen, { before, after }, { refused: mine.map(({ field }) => field), problems, ended: !isOpenStatus(job.status) });
      const at = now();
      await save(boardId, (latest) => {
        // A newer run looked at it meanwhile: what it saw is later than this.
        if (latest === undefined || JSON.stringify(latest.seen) !== JSON.stringify(entry.seen)) return latest;
        const { refused: _refused, touched, problems: _problems, conflicts, unmapped_members: _unmapped, ...rest } = latest;
        const later = Object.fromEntries(Object.entries(touched ?? {}).filter(([field, touch]) => JSON.stringify(touch) !== JSON.stringify(given?.touched?.[field as keyof NonNullable<StoredCard['touched']>])));
        return {
          ...rest,
          state: 'live',
          main,
          sent: sentCard(job, after),
          seen,
          revision,
          // Back on a board it had left: what happened elsewhere meanwhile is not told here.
          ...(back ? { commented_revision: revision } : {}),
          ...(refused === undefined ? {} : { refused }),
          ...(Object.keys(later).length === 0 ? {} : { touched: later }),
          ...(problems.length === 0 ? {} : { problems }),
          ...(mine.length === 0 ? {} : { conflicts: mine.map(({ field, code }) => ({ field, code, at: conflicts?.find((one) => one.field === field && one.code === code)?.at ?? at })) }),
          ...(unmapped === 0 ? {} : { unmapped_members: unmapped }),
        };
      });
    }

    /** Y03: what people did on the cards, one step after another, each on the latest job. */
    async function takeIn(read: ReadonlyMap<string, ReadCard>, directory: CardContext['directory'], gmPersonIds: readonly string[]): Promise<readonly Refusal[]> {
      const refusals: Refusal[] = [];
      const cards = [...read.values()].map(({ card }) => card);
      for (let step = 0; ; step += 1) {
        if (step === MAX_INCOMING_STEPS) throw new JobFailed('TRELLO_INCOMING_ENDLESS');
        const outcome = await checked((transaction) => takeIncoming(transaction, { requestId, cards, directory, gmPersonIds, refused: refusals.map(({ field }) => field), now: now() }, directories));
        if (outcome.kind === 'none') return refusals;
        if (outcome.kind === 'refused') refusals.push(outcome);
      }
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
        // Done on this very card.
        if (entry.own_revisions?.includes(revision) === true) continue;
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
          const { posting: _posting, own_revisions: own = [], ...rest } = card!;
          const later = own.filter((revision) => revision > last);
          return { ...rest, commented_revision: Math.max(last, rest.commented_revision ?? 0), ...(later.length === 0 ? {} : { own_revisions: later }) };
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
        const PEOPLE = ['actor_id', 'trello_actor_id', 'assignee_id', 'previous_assignee_id', 'handler_id', 'previous_handler_id'];
        const names = await directories.peopleDirectory.displayNames(transaction, [...new Set(stored.flatMap(({ data }) => PEOPLE.map((key) => id(data, key))).filter((one) => one !== undefined && one !== 'system') as string[])]);
        // D-S10-1: never an e-mail in place of a name.
        const nameOf = (personId: string | undefined) => (personId === undefined ? undefined : [names.get(personId)].find((name) => name !== undefined && !name.includes('@')) ?? UNKNOWN_GM);
        return stored.map(({ revision, data }) => {
          const actorId = id(data, 'trello_actor_id') ?? id(data, 'actor_id') ?? 'system';
          const waitingOn = data.waiting_on as { readonly kind?: unknown; readonly team_label?: unknown } | undefined;
          const event: CommentEvent = {
            kind: String(data.kind),
            at: Number(data.at),
            actor: actorId !== 'system' ? nameOf(actorId) : data.via === 'trello' ? UNKNOWN_MEMBER : undefined,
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
      await save(boardId, ({ touched: _touched, problems: _problems, conflicts: _conflicts, unmapped_members: _unmapped, own_revisions: _own, ...card } = entry) => ({ ...card, state: 'retired', main: false, sent: { ...(card.sent ?? sentCard(job)), archived: true } }));
    }

    async function round(): Promise<JobOutcome> {
      const first = await checked(load);
      if (first === undefined) return { kind: 'superseded' };
      const active = (boardId: string) => first.boards.some((board) => board.boardId === boardId && board.active);
      for (const [boardId, entry] of Object.entries(first.link.cards)) if (entry.state === 'creating' && active(boardId)) await recover(boardId, entry);

      const jobOn = (record: RequestRecord, personIds: readonly string[]): CardJob => ({
        url,
        requestNumber: record.request_number,
        title: record.summary_title,
        description: record.description,
        category: record.category,
        topic: record.topic,
        priority: record.priority ?? DEFAULT_PRIORITY,
        locationId: record.location_id,
        isConfidential: record.is_confidential,
        teamLabels: record.team_labels ?? [],
        status: record.status,
        personIds,
      });
      const planOf = ({ record, link, boards }: Loaded) => planJobCards(jobCardsInput(record, link), boards);

      let loaded = (await checked(load)) ?? first;
      const read = new Map<string, ReadCard>();
      let refusals: readonly Refusal[] = [];
      let members: CardContext['directory'] = {};
      const live = Object.entries(loaded.link.cards).filter(([boardId, entry]) => entry.state === 'live' && active(boardId));
      const intended = planOf(loaded);
      const moved = intended.retire.length > 0 || intended.cards.some((planned) => loaded.link.cards[planned.boardId]?.state === 'live' && !unchanged(planned, loaded.link.cards[planned.boardId]!, jobOn(loaded.record, planned.personIds)));
      // All of them or none: who is on the job is told by its cards together.
      // What the job refused before may be possible now, also when nothing the card shows has changed (waiting → working).
      const retry = live.some(([, entry]) => entry.revision !== loaded.record.revision && Object.keys(cardWaits(entry)).length > 0);
      if (moved || retry || live.some(([, entry]) => entry.touched !== undefined)) {
        for (const [boardId, entry] of live) {
          const card = await look(boardId, entry);
          if (card !== undefined) read.set(boardId, { card, touched: entry.touched });
        }
        members = await peopleOf([...read.values()].flatMap(({ card, touched }) => [...card.memberIds, ...Object.values(touched ?? {}).flatMap(({ member_id: id }) => (id === undefined ? [] : [id]))]));
        const gmPersonIds = [...loaded.gmPersonIds, ...Object.values(members).flatMap(({ personId, isGm }) => (isGm ? [personId] : []))];
        refusals = await takeIn(read, { ...loaded.directory, ...members }, gmPersonIds);
        loaded = (await checked(load)) ?? loaded;
      }

      const { record, link, boards } = loaded;
      const plan = planOf(loaded);
      const on = (boardId: string): CardContext => ({ board: boards.find((board) => board.boardId === boardId)!, directory: { ...members, ...loaded.directory } });
      for (const planned of plan.cards) {
        const entry = link.cards[planned.boardId];
        const job = jobOn(record, planned.personIds);
        if (entry === undefined) await create(planned, job, on(planned.boardId), record.revision);
        else await update(planned, entry, job, on(planned.boardId), record.revision, read.get(planned.boardId), refusals);
      }

      const after = (await checked(load)) ?? loaded;
      const told = [...plan.cards, ...plan.retire.map((boardId) => ({ boardId, main: false, personIds: link.cards[boardId]?.sent?.personIds ?? [] }))];
      for (const planned of told) if (after.link.cards[planned.boardId]?.state === 'live') await comment(planned, after);
      for (const planned of plan.cards) await askForDetails(planned, after);
      for (const boardId of plan.retire) await retire(boardId, link.cards[boardId]!, jobOn(record, []));
      return { kind: 'done' };
    }

    for (let moves = 0; ; moves += 1) {
      try {
        return await round();
      } catch (error) {
        if (error instanceof Overtaken) return { kind: 'superseded' };
        // Moved again while this ran: the next try finds it.
        if (error instanceof Moved && moves < MAX_BOARDS) continue;
        if (error instanceof Moved) throw new JobFailed('TRELLO_CARD_MOVING');
        throw error;
      }
    }
  };
}

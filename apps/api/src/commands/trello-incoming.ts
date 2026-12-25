// Y03 (D-TP-10/28/29/52/64, D-TP-66) — one step of what people did on a job's Trello cards, taken into the job. The
// worker reads the cards and calls this again and again, each time in a transaction of its own, until nothing is
// left: the step is planned from the job as it is in that transaction (@gm/domain nextIncoming), so it always has the
// latest revision (Q-TP-4), and what was settled is stored with it, so a rerun does not do it twice.
//   - A step is a command the job already has, run by the system; the history names who did it on Trello.
//   - What a command refuses changes nothing and is handed back with its reason.
//   - Only what Trello can say and no command does is written here: words, the place of any job, the team, and a
//     person put on a confidential job, who is related without the right to read it (D-TP-29).
import type { LifecycleCommandEnvelope, RequestRecord, WaitingCommandEnvelope } from '@gm/contracts';
import {
  DEFAULT_PRIORITY,
  LifecycleRejected,
  RequestRejected,
  SECRET_FROM_TRELLO,
  afterStep,
  cardPeople,
  fieldsChangedBy,
  isOpenStatus,
  nextIncoming,
  unknownCard,
  type Actor,
  type CardContext,
  type CardField,
  type CardTouch,
  type IncomingCard,
  type IncomingJob,
  type IncomingStep,
  type TrelloCardFacts,
} from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected, type RoutingDirectory } from './execute-command';
import { releaseAssignmentOf, runLifecycleCommand } from './lifecycle';
import { advanced, gmHistoryPath, historyPath, loadRequest, persistChange, type LifecycleDirectories, type Loaded, type Persisted, type RecordTransaction, type RequestChange } from './request-change';
import { allBoards, needsAttention, syncsToTrello, trelloLinkOf, trelloLinkPath, type StoredCard } from './trello-links';
import { MAX_INCOMING_TITLE_CHARS } from './trello-intake';
import type { CommandTransaction } from './transaction-port';
import { runWaitingCommand } from './waiting';

/** Steps of the job looked back through for when OSS last changed a label. */
const MAX_LOOKED_BACK = 50;

export interface IncomingInput {
  readonly requestId: string;
  /** The live cards of the job, as just read from Trello. */
  readonly cards: readonly TrelloCardFacts[];
  /** Trello member → person, for the cards' members, whoever touched them, and the job's own people. */
  readonly directory: CardContext['directory'];
  readonly gmPersonIds: readonly string[];
  /** Refused already in this run. */
  readonly refused: readonly CardField[];
  readonly now: Instant;
}
export type IncomingOutcome = { readonly kind: 'none' | 'taken' } | { readonly kind: 'refused'; readonly boardId: string; readonly field: CardField; readonly code: string };

const SYSTEM: Actor = { personId: 'system', role: 'gm_admin' };
const NOTE = { confidential: SECRET_FROM_TRELLO, completed: 'ปิดจาก Trello', cancelled: 'archive ใน Trello', deleted: 'ลบการ์ดใน Trello', unticked: 'เอาเครื่องหมายเสร็จออกใน Trello', unarchived: 'นำการ์ดออกจาก archive ใน Trello' } as const;

const jobOf = (record: RequestRecord): IncomingJob => ({
  title: record.summary_title,
  description: record.description,
  status: record.status,
  isConfidential: record.is_confidential,
  category: record.category,
  topic: record.topic,
  priority: record.priority ?? DEFAULT_PRIORITY,
  locationId: record.location_id,
  teamLabels: record.team_labels ?? [],
  assigneeId: record.assignee_id,
  handlerId: record.handler_id,
  relatedPersonIds: record.related_person_ids,
  requesterId: record.requester_id,
});

const LABEL_FIELDS: readonly CardField[] = ['category', 'topic', 'priority', 'location'];

/** Whoever reads the job only because it says so, and is on its card for that. */
const readersOnCard = (record: RequestRecord, directory: CardContext['directory']) =>
  cardPeople({ isConfidential: record.is_confidential, relatedPersonIds: record.related_person_ids, confidentialGrantIds: record.confidential_grant_ids }, { main: true, second: false }).filter((id) => !Object.values(directory).some((one) => one.personId === id && one.isGm));

/** When each label last changed in the job after OSS wrote its cards; only asked when one was changed on a card too. */
async function changedInOss(transaction: RecordTransaction, { requestId, record }: Loaded, cards: readonly (IncomingCard & { readonly revision: number })[]): Promise<Partial<Record<CardField, Instant>>> {
  const touched = cards.filter((card) => LABEL_FIELDS.some((field) => card.touched[field] !== undefined));
  const from = Math.max(record.revision - MAX_LOOKED_BACK, Math.min(record.revision, ...touched.map((card) => card.revision)));
  const found: Partial<Record<CardField, Instant>> = {};
  for (let revision = from + 1; revision <= record.revision; revision += 1) {
    const event = await transaction.get(historyPath(requestId, revision));
    if (event !== undefined) for (const field of fieldsChangedBy(event)) found[field] = Number(event.at);
  }
  return found;
}

export async function takeIncoming(transaction: RecordTransaction & Pick<CommandTransaction, 'listAll'>, input: IncomingInput, directories: LifecycleDirectories): Promise<IncomingOutcome> {
  const { requestId, directory, refused, now } = input;
  const loaded = await loadRequest(transaction, requestId);
  if (loaded === undefined || !syncsToTrello(loaded.record)) return { kind: 'none' };
  const { record } = loaded;
  const stored = await transaction.get(trelloLinkPath(requestId));
  const link = trelloLinkOf(stored);
  const boards = await allBoards(transaction);
  const cards = input.cards.flatMap((card): readonly (IncomingCard & { readonly revision: number })[] => {
    const entry = link.cards[card.boardId];
    const board = boards.find((one) => one.boardId === card.boardId);
    if (board === undefined || entry?.state !== 'live' || entry.card_id !== card.cardId) return [];
    const context = { board, directory };
    // Nothing known of how OSS left it: there is nothing to compare, and the card is only written. After a restore (FU-92)
    // it may still say who is to be kept out.
    const { sent, seen } = entry.sent === undefined && entry.restored === true ? unknownCard(card, context, { isConfidential: record.is_confidential, readerIds: entry.main && entry.refused === undefined ? readersOnCard(record, directory) : [] }) : entry;
    if (sent === undefined || seen === undefined) return [];
    const touched: Partial<Record<CardField, CardTouch>> = {};
    for (const [field, touch] of Object.entries(entry.touched ?? {})) {
      if (field !== 'card' && field !== 'deleted') touched[field as CardField] = { at: touch.at, personId: touch.member_id === undefined ? undefined : directory[touch.member_id]?.personId };
    }
    return [{ main: entry.main, card, context, sent, seen, touched, revision: entry.revision ?? 0 }];
  });
  if (cards.length === 0) return { kind: 'none' };
  const step = nextIncoming(jobOf(record), cards, { isGm: (id) => input.gmPersonIds.includes(id), changedInOss: await changedInOss(transaction, loaded, cards), refused });
  if (step === undefined) return { kind: 'none' };
  const { boardId } = step;
  try {
    const entry = link.cards[boardId]!;
    // FU-92: the job catches up with what was so before a restore. Nobody is told, and no card of the job.
    const quiet = entry.restored === true;
    const revision = await run(transaction, loaded, step, now, { ...directories, routingDirectory: fromTrello(directories.routingDirectory, step.by, quiet) });
    const card = cards.find((one) => one.card.boardId === boardId)!;
    const { action } = step;
    const own = (one: StoredCard): Pick<StoredCard, 'own_revisions'> => (revision === record.revision ? {} : { own_revisions: [...(one.own_revisions ?? []), revision] });
    const others = quiet ? Object.fromEntries(Object.entries(link.cards).map(([id, one]) => [id, one.state === 'live' ? { ...one, ...own(one) } : one])) : link.cards;
    transaction.set(trelloLinkPath(requestId), {
      ...stored,
      updated_at: now,
      // D-TP-30: whoever was put on this card has the job here, not on their own board.
      ...(action.type === 'assign_request' && action.boardId !== undefined ? { chosen: { board_id: action.boardId, assignee_id: action.personId } } : {}),
      cards: { ...others, [boardId]: { ...entry, ...afterStep(card, step, [record.assignee_id, record.handler_id]), ...own(entry) } },
    });
    return { kind: 'taken' };
  } catch (error) {
    // The rules refuse before anything is written, so this transaction has nothing to undo.
    if (error instanceof LifecycleRejected || error instanceof RequestRejected || error instanceof CommandRejected) return { kind: 'refused', boardId, field: step.about, code: error.code };
    throw error;
  }
}

/**
 * Y04 (Trello-Pivot §3: deleted on one side = closed on the other, never deleted): Trello said somebody deleted the
 * card of the job's main owner. The job is cancelled, whole and to be opened again; its card is gone.
 */
export async function cancelDeleted(transaction: RecordTransaction, input: { readonly requestId: string; readonly boardId: string; readonly personId?: string | undefined; readonly now: Instant }, directories: LifecycleDirectories): Promise<void> {
  const { requestId, boardId, personId, now } = input;
  const loaded = await loadRequest(transaction, requestId);
  const stored = await transaction.get(trelloLinkPath(requestId));
  const link = trelloLinkOf(stored);
  const entry = link.cards[boardId];
  if (loaded === undefined || entry === undefined) return;
  if (isOpenStatus(loaded.record.status)) await run(transaction, loaded, { boardId, action: { type: 'cancel_request' }, fields: [], about: 'archived' }, now, { ...directories, routingDirectory: fromTrello(directories.routingDirectory, personId) }, NOTE.deleted);
  const { touched: _touched, ...rest } = entry;
  const cards = { ...link.cards, [boardId]: { ...rest, state: 'lost' as const } };
  transaction.set(trelloLinkPath(requestId), { ...stored, updated_at: now, cards, attention: needsAttention(cards) });
}

const fromTrello = (directory: RoutingDirectory, personId: string | undefined, quiet = false): RoutingDirectory => ({
  ...directory,
  load: async (transaction) => ({ ...(await directory.load(transaction)), fromTrello: { ...(personId === undefined ? {} : { personId }), ...(quiet ? { quiet } : {}) } }),
});

const revisionOf = ({ result }: Persisted): number => Number(result.revision);

/** The job's revision after the step. */
async function run(transaction: RecordTransaction, loaded: Loaded, { action }: IncomingStep, now: Instant, directories: LifecycleDirectories, cancelledBecause: string = NOTE.cancelled): Promise<number> {
  const { requestId, record } = loaded;
  const common = { request_id: requestId, expected_revision: record.revision };
  const context = { actor: SYSTEM, now, ...directories };
  const lifecycle = async <T extends LifecycleCommandEnvelope['type']>(type: T, payload: Omit<Extract<LifecycleCommandEnvelope, { type: T }>['payload'], keyof typeof common>, actor = SYSTEM) =>
    revisionOf(await runLifecycleCommand(transaction, { command_id: 'trello', type, payload: { ...common, ...payload } } as unknown as LifecycleCommandEnvelope, { ...context, actor }));
  const waiting = async <T extends WaitingCommandEnvelope['type']>(type: T, payload: Omit<Extract<WaitingCommandEnvelope, { type: T }>['payload'], keyof typeof common>) =>
    revisionOf(await runWaitingCommand(transaction, { command_id: 'trello', type, payload: { ...common, ...payload } } as unknown as WaitingCommandEnvelope, context));
  const edit = async (change: Omit<RequestChange, 'notices'>) => {
    const routing = await directories.routingDirectory.load(transaction);
    return revisionOf(await persistChange(transaction, loaded, { ...change, notices: [] }, { actorId: SYSTEM.personId, now, routing, peopleDirectory: directories.peopleDirectory }));
  };
  const event = (kind: string) => ({ kind, at: now, actor_id: SYSTEM.personId, revision: record.revision + 1 });
  /** Only GM hear of it: nobody's unread clock moves. */
  const gmOnly = (change: Partial<RequestRecord>, history: ReturnType<typeof event>) => edit({ next: { ...record, ...change, revision: record.revision + 1 }, extraWrites: [{ path: gmHistoryPath(requestId, record.revision + 1), data: history }] });

  switch (action.type) {
    case 'refuse':
      throw new CommandRejected(action.code, 'Refused by the rules of the way back');
    case 'mark_confidential':
      // FU-79(2): only the GM team reads it until a GM adds people in OSS.
      return waiting('mark_confidential', { sensitivity_reason: 'other', note: NOTE.confidential, keep_related_person_ids: [] });
    case 'assign_request':
      return lifecycle('assign_request', { assignee_id: action.personId });
    case 'release_owner':
      return record.revision + Number(await releaseAssignmentOf(transaction, { requestId, personId: action.personId, now, reason: 'REMOVED_ON_TRELLO' }, directories));
    case 'remove_handler':
      return lifecycle('delegate_request', {});
    case 'add_related_persons': {
      if (!record.is_confidential) return waiting('add_related_persons', { person_ids: action.personIds });
      const added = action.personIds.filter((id) => !record.related_person_ids.includes(id));
      return gmOnly({ related_person_ids: [...record.related_person_ids, ...added] }, { ...event('related_persons_added'), ...{ person_ids: added, granted_person_ids: [] } });
    }
    case 'remove_related_person':
      return waiting('remove_related_person', { person_id: action.personId });
    case 'set_request_labels':
      return lifecycle('set_request_labels', { category: action.category, ...(action.topic === undefined ? {} : { topic: action.topic }), priority: action.priority });
    case 'set_location': {
      const { locationId } = action;
      if (locationId !== undefined && (await transaction.get(`locations/${locationId}`))?.active !== true) throw new CommandRejected('LOCATION_UNAVAILABLE', 'No such place, or it is closed');
      // An area belongs to its place.
      const { location_id: from, area_id: _area, ...rest } = record;
      const places = { ...(locationId === undefined ? {} : { location_id: locationId }), ...(from === undefined ? {} : { previous_location_id: from }) };
      return edit({ next: { ...rest, ...(locationId === undefined ? {} : { location_id: locationId }), ...advanced(record, now) }, history: { ...event('location_changed'), ...places } });
    }
    case 'edit_words': {
      const { title, description } = action;
      if (title !== undefined && [...title].length > MAX_INCOMING_TITLE_CHARS) throw new CommandRejected('TITLE_TOO_LONG', 'The name of the card is too long for a title');
      const { description: before, ...rest } = record;
      const text = description === undefined ? before : (description ?? undefined);
      return edit({
        next: { ...rest, ...(title === undefined ? {} : { summary_title: title }), ...(text === undefined ? {} : { description: text }), ...advanced(record, now) },
        // Which ones, never what they said: a job made confidential later has no words left behind here.
        history: { ...event('words_changed'), changed_fields: [...(title === undefined ? [] : ['summary_title']), ...(description === undefined ? [] : ['description'])] },
      });
    }
    case 'set_team':
      return gmOnly({ team_labels: action.teamLabels }, { ...event('team_changed'), ...{ team_labels: action.teamLabels } });
    case 'accept_request':
      return lifecycle('accept_request', {}, { personId: action.personId, role: 'gm_staff' });
    case 'resume_work':
      return waiting('resume_work', {});
    case 'release_hold':
      return lifecycle('release_hold', {});
    case 'hold_request':
      return lifecycle('hold_request', {});
    case 'complete_request':
      return lifecycle('complete_request', { resolution_summary: NOTE.completed });
    case 'cancel_request':
      return lifecycle('cancel_request', { reason: cancelledBecause });
    case 'reopen_request':
      return lifecycle('reopen_request', { reason: action.from === 'complete' ? NOTE.unticked : NOTE.unarchived });
  }
}

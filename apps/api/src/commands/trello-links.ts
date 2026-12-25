// Y02 (D-TP-14/30/52, D-TP-65) — which Trello cards a job has. `trello_links/{request_id}`, API and worker only (no
// client rule): the board chosen when the job was made, the boards a GM let a confidential job on, and one entry
// per board with the card's ID and what OSS last wrote there. Nothing here talks to Trello: the transaction that
// changes a job stores `scheduled_work/trello_sync-{id}`, one per job however often it changes, and the worker
// does the rest from the job as it is then. Trello being down therefore never touches a command.
import type { CardWaitsView, RequestRecord } from '@gm/contracts';
import { DEFAULT_PRIORITY, boardProblem, isGm, planJobCards, type Actor, type CardField, type CardJob, type CardProblem, type CardRule, type JobCardLink, type JobCardsInput, type SeenCard, type SentCard, type TrelloBoardFacts } from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected, type CommandResult, type RoutingDirectory } from './execute-command';
import { loadRequest, type RecordTransaction } from './request-change';
import type { CommandTransaction, StoredData } from './transaction-port';

export const TRELLO_LINKS = 'trello_links';
export const TRELLO_BOARDS = 'trello_boards';
/** Bounded reads: the company has three boards (D-TP-1); the cap leaves room without being open-ended. */
export const MAX_BOARDS = 20;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Y03: what became of a board's matched labels on Trello itself, until the Admin saves the matching again. */
export type LabelAlert = 'changed' | 'deleted';
export const labelAlertsOf = (data: StoredData): Readonly<Record<string, LabelAlert>> => (isRecord(data.label_alerts) ? (data.label_alerts as Record<string, LabelAlert>) : {});

export const boardFactsOf = (id: string, data: StoredData | undefined): TrelloBoardFacts | undefined =>
  data === undefined
    ? undefined
    : {
        boardId: id,
        name: String(data.name ?? ''),
        active: data.active !== false,
        // Y03: a label deleted on Trello is matched to nothing until the Admin matches it again.
        labelIds: isRecord(data.label_ids) ? (Object.fromEntries(Object.entries(data.label_ids).filter(([code, value]) => typeof value === 'string' && labelAlertsOf(data)[code] !== 'deleted')) as Record<string, string>) : {},
        ownerPersonIds: Array.isArray(data.owner_person_ids) ? data.owner_person_ids.filter((value): value is string => typeof value === 'string') : [],
        ...(typeof data.inbox_list_id === 'string' ? { inboxListId: data.inbox_list_id } : {}),
      };

export async function allBoards(transaction: Pick<CommandTransaction, 'listAll'>): Promise<readonly TrelloBoardFacts[]> {
  if (transaction.listAll === undefined) throw new Error('this store cannot list boards');
  const rows = await transaction.listAll(TRELLO_BOARDS, MAX_BOARDS);
  return rows.map((row) => boardFactsOf(row.id, row.data)).filter((board): board is TrelloBoardFacts => board !== undefined);
}

/** One board's card of a job. */
export interface StoredCard {
  /** `creating`: asked for, and nothing is known of it until the answer is stored. */
  readonly state: 'creating' | JobCardLink['state'];
  readonly main: boolean;
  readonly card_id?: string;
  /** `creating` only: since when, and whether an answer was lost (then it is looked for before it is made again). */
  readonly started_at?: Instant;
  readonly unanswered?: true;
  readonly sent?: SentCard;
  /** The job's last step the card was told of; `posting` = the one being told now, never told twice. */
  readonly commented_revision?: number;
  readonly posting?: number;
  /** D-TP-51: the technician's details were asked for. */
  readonly details_asked?: true;
  /** What Trello did not take although the rest was written (`TRELLO_…`). */
  readonly refused?: string;
  // Y03, the way back.
  /** What was on the card when it was last looked at; the difference is what people did since. */
  readonly seen?: SeenCard;
  /** The job's revision when `sent` was written. */
  readonly revision?: number;
  /** What the webhook said was changed since the card was last read (`card` = it was moved or deleted): by whom, when. Empty = to be looked at again, nobody is known to have changed it. */
  readonly touched?: Readonly<Partial<Record<TouchedField, StoredTouch>>>;
  /** Steps of the job that were done on this very card: it is not told of them. */
  readonly own_revisions?: readonly number[];
  /** Labels or a name that cannot be read (D-TP-5): what they say waits. */
  readonly problems?: readonly CardProblem[];
  /** Changes the job could not follow, by reason; they stay on the card for people to settle. */
  readonly conflicts?: readonly StoredConflict[];
  /** Members on the card nobody is bound to. */
  readonly unmapped_members?: number;
  /** FU-92: its job went back to an older copy of the database. Until OSS has written the card once, what is taken from it is what was so before: nobody is told again. */
  readonly restored?: true;
}

/** `deleted` (Y04): Trello said the card was deleted, not only that it is not to be found. */
export type TouchedField = CardField | 'card' | 'deleted';
export interface StoredTouch {
  readonly at: Instant;
  readonly member_id?: string;
}
export interface StoredConflict {
  readonly field: CardField;
  readonly code: string;
  readonly at: Instant;
}

/** Y03: which job a card is of, so a webhook finds it. API and worker only. */
export const trelloCardPath = (cardId: string): string => `trello_cards/${cardId}`;

export const cardWaits = ({ problems = [], conflicts = [], unmapped_members: unmapped = 0 }: StoredCard): CardWaitsView => ({
  ...(problems.length === 0 ? {} : { problems }),
  ...(conflicts.length === 0 ? {} : { waiting: conflicts.map(({ field, code }) => ({ field, code })) }),
  ...(unmapped === 0 ? {} : { unknown_members: unmapped }),
});

/** For the Admin's list: something on a card waits for a person. */
export const needsAttention = (cards: TrelloLink['cards']): boolean =>
  Object.values(cards).some((card) => card.state === 'live' && Object.keys(cardWaits(card)).length > 0);

export interface TrelloLink {
  readonly chosen?: { readonly board_id: string; readonly assignee_id?: string };
  /** Board → which GM let a confidential job on it, and when. */
  readonly allowed: Readonly<Record<string, { readonly by_id: string; readonly at: Instant }>>;
  readonly cards: Readonly<Record<string, StoredCard>>;
}

export const trelloLinkPath = (requestId: string): string => `${TRELLO_LINKS}/${requestId}`;

export const trelloLinkOf = (stored: StoredData | undefined): TrelloLink => ({
  ...(isRecord(stored?.chosen) ? { chosen: stored.chosen as unknown as NonNullable<TrelloLink['chosen']> } : {}),
  allowed: isRecord(stored?.allowed) ? (stored.allowed as unknown as TrelloLink['allowed']) : {},
  cards: isRecord(stored?.cards) ? (stored.cards as unknown as TrelloLink['cards']) : {},
});

/** Only the GM team's own jobs: what somebody else reported is not written to Trello (D-TP-21). */
export const syncsToTrello = (record: Pick<RequestRecord, 'type'>): boolean => record.type === 'gm_task';

export const trelloSyncJobPath = (requestId: string): string => `scheduled_work/trello_sync-${requestId}`;
export const trelloSyncJobDocument = (requestId: string, now: Instant): Record<string, unknown> => ({ kind: 'trello_sync', state: 'scheduled', next_run_at: now, attempts: 0, created_at: now, request_id: requestId });

export const jobCardsInput = (record: Pick<RequestRecord, 'status' | 'is_confidential' | 'category' | 'created_by_id' | 'assignee_id' | 'handler_id' | 'related_person_ids' | 'confidential_grant_ids'>, link: TrelloLink): JobCardsInput => ({
  status: record.status,
  isConfidential: record.is_confidential,
  category: record.category,
  createdById: record.created_by_id,
  assigneeId: record.assignee_id,
  handlerId: record.handler_id,
  relatedPersonIds: record.related_person_ids,
  confidentialGrantIds: record.confidential_grant_ids,
  chosen: link.chosen === undefined ? undefined : { boardId: link.chosen.board_id, assigneeId: link.chosen.assignee_id },
  allowedBoardIds: Object.keys(link.allowed),
  links: Object.entries(link.cards).flatMap(([boardId, { state, main }]) => (state === 'creating' ? [] : [{ boardId, state, main }])),
});

/** The job as its card on one board shows it. */
export const cardJobOf = (record: CardRecord, url: string, personIds: readonly string[]): CardJob => ({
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
type CardRecord = Pick<RequestRecord, 'request_number' | 'summary_title' | 'description' | 'category' | 'topic' | 'priority' | 'location_id' | 'is_confidential' | 'team_labels' | 'status'>;

/**
 * FU-92 (D-TP-82): a copy was put back and nobody kept which card is of which job. While this is there no card is made,
 * written or taken in: the worker first looks for the cards made since `since` (trello-reconcile). Written by the
 * restore script, thrown away by the worker.
 */
export const TRELLO_RELINK_PATH = 'integration_state/trello_relink';
export interface TrelloRelink {
  readonly since: Instant;
  readonly rule: CardRule;
  /** Open jobs that had more than one card in the copy: which of them is the main one now? */
  readonly requestIds: readonly string[];
}
export const relinkOf = (stored: StoredData | undefined): TrelloRelink | undefined =>
  stored === undefined
    ? undefined
    : {
        since: Number.isSafeInteger(stored.since) ? (stored.since as number) : 0,
        rule: stored.rule === 'cards_follow_jobs' ? 'cards_follow_jobs' : 'jobs_follow_cards',
        requestIds: Array.isArray(stored.request_ids) ? stored.request_ids.filter((id): id is string => typeof id === 'string') : [],
      };

/** D-TP-30: the board the GM chose for a new job, checked before anything is written. */
export async function chosenBoard(
  transaction: Pick<CommandTransaction, 'get'>,
  routing: RoutingDirectory,
  boardId: string | undefined,
  job: { readonly category: string; readonly isConfidential: boolean },
): Promise<string | undefined> {
  if (boardId === undefined) return undefined;
  if (routing.trelloSync !== true) throw new CommandRejected('TRELLO_OFF', 'Trello is not connected');
  const problem = boardProblem(boardFactsOf(boardId, await transaction.get(`${TRELLO_BOARDS}/${boardId}`)), job);
  if (problem !== undefined) throw new CommandRejected(problem, 'No card can be made on this board');
  return boardId;
}

/** With a new job: the choice, which also lets a confidential job on that board, and its first sync. */
export function linkNewJob(transaction: Pick<CommandTransaction, 'set'>, requestId: string, boardId: string | undefined, by: { readonly actorId: string; readonly assigneeId: string | undefined; readonly now: Instant }): void {
  const { actorId, assigneeId, now } = by;
  if (boardId !== undefined) {
    transaction.set(trelloLinkPath(requestId), {
      request_id: requestId,
      created_at: now,
      updated_at: now,
      chosen: { board_id: boardId, ...(assigneeId === undefined ? {} : { assignee_id: assigneeId }) },
      allowed: { [boardId]: { by_id: actorId, at: now } },
      cards: {},
    });
  }
  transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now));
}

/** D-TP-52: a GM lets a confidential job have a card on one more board, or (Y04) any job a new one for a card that is gone. Changes nothing of the job itself. */
export async function runAllowCardBoard(
  transaction: RecordTransaction & Pick<CommandTransaction, 'listAll'>,
  payload: { readonly request_id: string; readonly board_id: string },
  context: { readonly actor: Actor; readonly now: Instant; readonly routingDirectory: RoutingDirectory },
): Promise<{ readonly result: CommandResult; readonly outboxIds: readonly string[] }> {
  const { actor, now } = context;
  if (!isGm(actor)) throw new CommandRejected('GM_ONLY', 'Only GM can do this');
  if (context.routingDirectory.trelloSync !== true) throw new CommandRejected('TRELLO_OFF', 'Trello is not connected');
  const { request_id: requestId, board_id: boardId } = payload;
  const loaded = await loadRequest(transaction, requestId);
  if (loaded === undefined) throw new CommandRejected('REQUEST_NOT_FOUND', 'No such request');
  const { record } = loaded;
  const stored = await transaction.get(trelloLinkPath(requestId));
  const link = trelloLinkOf(stored);
  const result = { result: { request_id: requestId, request_number: record.request_number, revision: record.revision, status: record.status }, outboxIds: [] };
  const { [boardId]: there, ...others } = link.cards;
  if (Object.hasOwn(link.allowed, boardId) && there?.state !== 'lost') return result;
  const { blocked } = planJobCards(jobCardsInput(record, link), await allBoards(transaction));
  // Only the board the job waits for: the page may show a second owner who is not on it any more. Y04: also one whose card
  // was deleted or taken elsewhere, for a new one; the old one stays this job's (`trello_cards`), wherever it is.
  if (!syncsToTrello(record) || !blocked.some((one) => one.boardId === boardId && (one.reason === 'NEEDS_CONFIRMATION' || one.reason === 'CARD_LOST'))) throw new CommandRejected('CARD_BOARD_NOT_ASKED', 'This job does not wait for that board');
  transaction.set(trelloLinkPath(requestId), { created_at: now, ...stored, request_id: requestId, updated_at: now, cards: there?.state === 'lost' ? others : link.cards, allowed: { ...link.allowed, [boardId]: { by_id: actor.personId, at: now } } });
  transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now));
  return result;
}

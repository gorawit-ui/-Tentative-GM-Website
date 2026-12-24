// Y02 (D-TP-14/30/52, D-TP-65) — which Trello cards a job has. `trello_links/{request_id}`, API and worker only (no
// client rule): the board chosen when the job was made, the boards a GM let a confidential job on, and one entry
// per board with the card's ID and what OSS last wrote there. Nothing here talks to Trello: the transaction that
// changes a job stores `scheduled_work/trello_sync-{id}`, one per job however often it changes, and the worker
// does the rest from the job as it is then. Trello being down therefore never touches a command.
import type { RequestRecord } from '@gm/contracts';
import { boardProblem, isGm, planJobCards, type Actor, type JobCardLink, type JobCardsInput, type SentCard, type TrelloBoardFacts } from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected, type CommandResult, type RoutingDirectory } from './execute-command';
import { loadRequest, type RecordTransaction } from './request-change';
import type { CommandTransaction, StoredData } from './transaction-port';

export const TRELLO_LINKS = 'trello_links';
export const TRELLO_BOARDS = 'trello_boards';
/** Bounded reads: the company has three boards (D-TP-1); the cap leaves room without being open-ended. */
export const MAX_BOARDS = 20;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const boardFactsOf = (id: string, data: StoredData | undefined): TrelloBoardFacts | undefined =>
  data === undefined
    ? undefined
    : {
        boardId: id,
        name: String(data.name ?? ''),
        active: data.active !== false,
        labelIds: isRecord(data.label_ids) ? (Object.fromEntries(Object.entries(data.label_ids).filter(([, value]) => typeof value === 'string')) as Record<string, string>) : {},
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
}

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

export const jobCardsInput = (record: RequestRecord, link: TrelloLink): JobCardsInput => ({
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

/** D-TP-52: a GM lets a confidential job have a card on one more board. Changes nothing of the job itself. */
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
  if (Object.hasOwn(link.allowed, boardId)) return result;
  const { blocked } = planJobCards(jobCardsInput(record, link), await allBoards(transaction));
  // Only the board the job waits for: the page may show a second owner who is not on it any more.
  if (!syncsToTrello(record) || !blocked.some((one) => one.boardId === boardId && one.reason === 'NEEDS_CONFIRMATION')) throw new CommandRejected('CARD_BOARD_NOT_ASKED', 'This job does not wait for that board');
  transaction.set(trelloLinkPath(requestId), { created_at: now, ...stored, request_id: requestId, updated_at: now, cards: link.cards, allowed: { ...link.allowed, [boardId]: { by_id: actor.personId, at: now } } });
  transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now));
  return result;
}

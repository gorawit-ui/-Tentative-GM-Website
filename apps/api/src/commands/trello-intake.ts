// Y04 (D-TP-5/10/14/19/25/28/29/52, D-TP-67) — a card the team made on Trello becomes a job, in one transaction with
// `trello_cards/{card_id}`, which is what says that it is one: however often and from wherever it is asked for (a
// webhook, the night's round, both at once), a card has one job.
//   - The job is the card's: made when the card was (its SLA starts there), its first GM the owner, the others related.
//     Nobody is told by OSS, as Trello already told whoever was put on it, and the first round brings in many at once.
//   - Its first sync does the rest with the rules the way back has: `Hold`, done, OSS's line, a missing category label.
//   - A copied card carries OSS's line of another job. It is a job of its own; only while that job's own card is being
//     made there and its answer is not in yet is a card with its line left alone, because it may be that one.
//   - What nobody can read waits in `trello_unclassified/{card_id}`, with its reasons, until the card says it clearly.
// API and worker only (no client rule for either collection).
import { createHash } from 'node:crypto';
import { SECRET_FROM_TRELLO, linkedRequestId, newCard, takenCard, type CardContext, type CardProblem, type DeploymentEnvironment, type JobReading, type RequestDraft, type TrelloCardFacts } from '@gm/domain';
import type { Instant } from '@gm/time';
import { BOARD_COUNTER_PATH, REQUESTS_COLLECTION, newRequestRecord, nextRequestNumber, storeNewRequest } from './execute-command';
import type { LifecycleDirectories, RecordTransaction } from './request-change';
import { withNewSla } from './sla';
import { TRELLO_BOARDS, boardFactsOf, needsAttention, trelloCardPath, trelloLinkOf, trelloLinkPath, trelloSyncJobDocument, trelloSyncJobPath, type StoredCard } from './trello-links';
import type { StoredData } from './transaction-port';

export const TRELLO_UNCLASSIFIED = 'trello_unclassified';
export const trelloUnclassifiedPath = (cardId: string): string => `${TRELLO_UNCLASSIFIED}/${cardId}`;
/** `trello_unclassified/{card_id}`: a card with labels OSS cannot read. */
export interface UnclassifiedCard {
  readonly board_id: string;
  readonly problems: readonly CardProblem[];
  /** Absent of a card with `ลับ` on it, or without a name. */
  readonly title?: string;
  readonly is_confidential: boolean;
  readonly found_at: Instant;
}

const hashOf = (cardId: string) => createHash('sha256').update(`trello-card:${cardId}`).digest('hex').slice(0, 32);
/** Job IDs go to the log, card IDs do not. */
export const trelloCardJobPath = (cardId: string): string => `scheduled_work/trello_card-${hashOf(cardId)}`;
/** One per card, however often it changes: the worker looks at the card as it is then. */
export const trelloCardJobDocument = (cardId: string, now: Instant): Record<string, unknown> => ({ kind: 'trello_card', state: 'scheduled', next_run_at: now, attempts: 0, created_at: now, card_id: cardId });

/** Longer than any title a person would write; Trello takes thousands of characters. */
export const MAX_INCOMING_TITLE_CHARS = 500;
/** On the Admin's list only. */
const MAX_LISTED_TITLE_CHARS = 120;
const cut = (text: string, limit: number) => ([...text].length <= limit ? text : `${[...text].slice(0, limit - 1).join('')}…`);

export type TakeCardOutcome =
  | { readonly kind: 'taken'; readonly requestId: string }
  /** `known`: it is a job's card already. `left`: nobody's business, or history. `creating`: it may be the one OSS is making. */
  | { readonly kind: 'known' | 'left' | 'unclassified' | 'creating' };

export interface TakeCardInput {
  /** As just read from Trello. */
  readonly card: TrelloCardFacts;
  /** Everybody on it who is bound to a person. */
  readonly directory: CardContext['directory'];
  readonly environment: DeploymentEnvironment;
  readonly now: Instant;
}

/** The same card asks for the same ID, whoever asks. */
const requestIdOf = (cardId: string) => `req-t${hashOf(cardId)}`;

const draftOf = (reading: JobReading, locationId: string | undefined): RequestDraft => ({
  type: 'gm_task',
  source: 'trello',
  origin: 'gm_initiated',
  createdById: 'system',
  summaryTitle: cut(reading.title, MAX_INCOMING_TITLE_CHARS),
  category: reading.category,
  ...(reading.topic === undefined ? {} : { topic: reading.topic }),
  priority: reading.priority,
  ...(locationId === undefined ? {} : { locationId }),
  ...(reading.description === undefined ? {} : { description: reading.description }),
  isConfidential: reading.isConfidential,
  // FU-79(2): only the GM team reads it until a GM adds people in OSS; whoever is on the card is related and waits.
  ...(reading.isConfidential ? { sensitivityReason: 'other' as const, sensitivityNote: SECRET_FROM_TRELLO } : {}),
  relatedPersonIds: reading.members.relatedPersonIds,
  requiresRequesterConfirmation: false,
});

export async function takeCard(transaction: RecordTransaction, input: TakeCardInput, directories: LifecycleDirectories): Promise<TakeCardOutcome> {
  const { card, directory, environment, now } = input;
  const boxPath = trelloUnclassifiedPath(card.cardId);
  const [known, box, storedBoard] = [await transaction.get(trelloCardPath(card.cardId)), await transaction.get(boxPath), await transaction.get(`${TRELLO_BOARDS}/${card.boardId}`)];
  const left = (kind: 'known' | 'left') => {
    if (box !== undefined) transaction.delete(boxPath);
    return { kind } as const;
  };
  if (known !== undefined) return left('known');
  const board = boardFactsOf(card.boardId, storedBoard);
  if (board === undefined || !board.active) return left('left');
  const context: CardContext = { board, directory };
  const since = typeof storedBoard?.sync_since === 'number' ? storedBoard.sync_since : undefined;
  const found = newCard(card, context, since);
  if (found.kind === 'leave') return left('left');

  const named = linkedRequestId(card.description);
  if (named !== undefined && trelloLinkOf(await transaction.get(trelloLinkPath(named))).cards[card.boardId]?.state === 'creating') return { kind: 'creating' };

  if (found.kind === 'unclassified') {
    const entry: UnclassifiedCard = {
      board_id: card.boardId,
      problems: found.problems,
      ...(found.title === undefined ? {} : { title: cut(found.title, MAX_LISTED_TITLE_CHARS) }),
      is_confidential: found.isConfidential,
      found_at: typeof box?.found_at === 'number' ? box.found_at : now,
    };
    if (!sameEntry(box, entry)) transaction.set(boxPath, entry);
    return { kind: 'unclassified' };
  }

  // Every read before the first write (Firestore transactions).
  const { reading, early } = found;
  const requestId = requestIdOf(card.cardId);
  const locationId = reading.locationId !== undefined && (await transaction.get(`locations/${reading.locationId}`))?.active === true ? reading.locationId : undefined;
  const { requestNumber, commit } = await nextRequestNumber(transaction, environment);
  const { workCalendar } = await directories.routingDirectory.load(transaction);
  const draft = draftOf(reading, locationId);
  const { assigneeId } = reading.members;
  const personIds = [...(assigneeId === undefined ? [] : [assigneeId]), ...reading.members.relatedPersonIds];
  const names = await directories.peopleDirectory.displayNames(transaction, personIds);
  const boardCounter = draft.isConfidential ? await transaction.get(BOARD_COUNTER_PATH) : undefined;
  const base = newRequestRecord(draft, requestNumber, now, assigneeId, undefined);
  // D-TP-19: its time starts with the card, also when that means it is late the moment it comes in.
  const made = { ...base, created_at: Math.min(reading.createdAt ?? now, now), ...(reading.teamLabels.length === 0 ? {} : { team_labels: reading.teamLabels }) };
  const record = await withNewSla(transaction, made, { now, workCalendar });

  commit();
  storeNewRequest(transaction, requestId, record, { names, boardCounter, workCalendar, actorId: 'system', now });
  transaction.set(`${REQUESTS_COLLECTION}/${requestId}/history/created`, { kind: 'request_created', at: now, actor_id: 'system', via: 'trello', origin: record.origin, ...(assigneeId === undefined ? {} : { assignee_id: assigneeId }) });
  const entry: StoredCard = {
    state: 'live',
    main: true,
    card_id: card.cardId,
    ...takenCard(card, context, reading, { title: record.summary_title, locationId, personIds }),
    revision: 1,
    commented_revision: 1,
    // What is left of it is looked at by its first sync.
    touched: {},
    // The first round brings many at once: their technician's details are not asked for.
    ...(early ? { details_asked: true as const } : {}),
  };
  transaction.set(trelloLinkPath(requestId), {
    request_id: requestId,
    created_at: now,
    updated_at: now,
    // D-TP-30: it stays where the team made it, whose default board that may be.
    chosen: { board_id: card.boardId, ...(assigneeId === undefined ? {} : { assignee_id: assigneeId }) },
    allowed: {},
    cards: { [card.boardId]: entry },
    attention: needsAttention({ [card.boardId]: entry }),
  });
  transaction.set(trelloCardPath(card.cardId), { request_id: requestId, board_id: card.boardId });
  transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now));
  if (box !== undefined) transaction.delete(boxPath);
  return { kind: 'taken', requestId };
}

const sameEntry = (stored: StoredData | undefined, entry: UnclassifiedCard) =>
  stored !== undefined && stored.board_id === entry.board_id && stored.title === entry.title && stored.is_confidential === entry.is_confidential && JSON.stringify(stored.problems) === JSON.stringify(entry.problems);

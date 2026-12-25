// Y01 — one Trello card ↔ one job (Trello-Pivot §3), pure: no Trello call, no Firestore. Three questions
// the sync (Y02–Y04) asks, always about the latest card and the latest job:
//   - `readCard`: what does this card say? Not ours, “ยังไม่ระบุประเภท” with every reason, or a job;
//   - `cardFor`: what should the card of this job be? What is not OSS's on it (the team's own labels,
//     members nobody is bound to, the due date, the list) is kept;
//   - `cardDifferences` / `cardUpdate`: where do the two differ, and what must be written? Nothing when
//     they agree, which is also what ends a loop (D-TP-14).
// Labels count by the board's own label IDs only (D-TP-13). A label the board does not have is no
// difference: its absence on a card says nothing. The list is information, never read here (D-TP-40).
import { instantOfObjectId, type Instant } from '@gm/time';
import { reject, type RequestStatus } from './command-guards';
import { planCardMembers, resolveBoardLabels, type CardMembersPlan, type MemberDirectoryEntry, type TrelloBoardFacts } from './trello-registry';
import { LABEL_MASTER, cardLabelCodes, classifyCardLabels, type CardClassification, type CardLabelProblem, type JobLabels, type LabelGroup } from './trello-taxonomy';

export interface TrelloCardFacts {
  readonly cardId: string;
  readonly boardId: string;
  readonly name: string;
  readonly description: string;
  readonly labelIds: readonly string[];
  readonly memberIds: readonly string[];
  /** Read only: OSS has no due date of its own yet (FU-76); never the SLA clock (D-TP-14). */
  readonly dueAt?: Instant;
  readonly complete: boolean;
  readonly archived: boolean;
}

export interface CardContext {
  /** The card's own board. */
  readonly board: TrelloBoardFacts;
  /** Trello member ID → person. */
  readonly directory: Readonly<Record<string, MemberDirectoryEntry>>;
}

/**
 * What a card may be told of a job. No reporter detail, private file, or technician's name or phone
 * (D-TP-21/51): they have no field here.
 */
export interface CardJob extends Omit<JobLabels, 'onHold'> {
  /** The way back: `{web}/requests/{id}`. */
  readonly url: string;
  readonly requestNumber: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status: RequestStatus;
  /** Who belongs on this card, the main owner first; on two boards each owner has their own card (D-TP-52). */
  readonly personIds: readonly string[];
  /**
   * A GM Admin took the flag off in OSS and the card is to be told. Without it `ลับ` on a card stays:
   * somebody may just have put it there, and OSS must hear of it before anything takes it off.
   */
  readonly confidentialRemoved?: boolean;
}

/** The people of a job that is on a card already. */
export interface CardPeople {
  readonly assigneeId?: string | undefined;
  readonly handlerId?: string | undefined;
  readonly relatedPersonIds: readonly string[];
  readonly confidentialGrantIds?: readonly string[] | undefined;
  readonly requesterId?: string | undefined;
}

export type CardProblem = CardLabelProblem | 'NO_TITLE';

type Classified = Extract<CardClassification, { ok: true }>;

export type CardReading =
  /** D-TP-5: no category, no topic, never a job: someone's own card. Nothing of it is taken along. */
  | { readonly kind: 'not_synced' }
  | { readonly kind: 'unclassified'; readonly problems: readonly CardProblem[] }
  | (Omit<Classified, 'ok'> & {
      readonly kind: 'job';
      /** When the card was made; absent = not known. */
      readonly createdAt?: Instant;
      readonly title: string;
      readonly description?: string;
      readonly dueAt?: Instant;
      readonly complete: boolean;
      readonly archived: boolean;
      readonly members: CardMembersPlan;
    });

const LINK_LABEL = 'GM One Stop Service: ';
/** The line OSS writes under the text; Trello may show its link another way, so the whole line counts. */
const LINK_LINE = /(?:\n+---)?\n+GM One Stop Service: .*/g;
const unix = (text: string) => text.replaceAll('\r\n', '\n');
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The text of a card without OSS's own line; none = `undefined`. */
export function descriptionText(description: string): string | undefined {
  const text = `\n${unix(description)}`.replace(LINK_LINE, '').trim();
  return text === '' ? undefined : text;
}

/**
 * The request OSS's own line names. Only to find a card whose creation got no answer: a copied card carries
 * the line too, so which card is whose is what OSS stored, never this.
 */
export function linkedRequestId(description: string): string | undefined {
  const line = unix(description).split('\n').find((one) => one.startsWith(LINK_LABEL));
  return /\/requests\/([A-Za-z0-9_-]+)/.exec(line ?? '')?.[1];
}

const withLink = (text: string | undefined, url: string) => `${text === undefined ? '' : `${text}\n\n---\n`}${LINK_LABEL}${url}`;

function ofBoard(card: TrelloCardFacts, { board }: CardContext): void {
  if (card.boardId !== board.boardId) reject('CARD_BOARD_MISMATCH', 'A card is read only through its own board');
}

/** `people`: those of the job this card belongs to; absent = the card is no job yet. */
export function readCard(card: TrelloCardFacts, context: CardContext, people?: CardPeople): CardReading {
  ofBoard(card, context);
  const labels = classifyCardLabels(resolveBoardLabels(context.board, card.labelIds));
  const reasons = labels.ok ? [] : labels.reasons;
  if (people === undefined && reasons.length === 1 && reasons[0] === 'NO_CATEGORY') return { kind: 'not_synced' };
  const title = oneLine(card.name);
  if (!labels.ok || title === '') return { kind: 'unclassified', problems: [...reasons, ...(title === '' ? (['NO_TITLE'] as const) : [])] };
  const { ok: _ok, ...said } = labels;
  const createdAt = instantOfObjectId(card.cardId);
  const description = descriptionText(card.description);
  return {
    kind: 'job',
    ...said,
    title,
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(description === undefined ? {} : { description }),
    ...(card.dueAt === undefined ? {} : { dueAt: card.dueAt }),
    complete: card.complete,
    archived: card.archived,
    members: planCardMembers({
      isConfidential: said.isConfidential,
      memberIds: card.memberIds,
      directory: context.directory,
      currentAssigneeId: people?.assigneeId,
      currentHandlerId: people?.handlerId,
      currentRelatedIds: people?.relatedPersonIds ?? [],
      currentGrantIds: people?.confidentialGrantIds,
      requesterId: people?.requesterId,
    }),
  };
}

/** What OSS writes on a card. */
export interface CardContent {
  readonly name: string;
  readonly description: string;
  readonly labelIds: readonly string[];
  readonly memberIds: readonly string[];
  readonly complete: boolean;
  readonly archived: boolean;
}
export type CardChange = Partial<CardContent>;

export interface CardPlan extends CardContent {
  /** Labels the job should carry and this board does not have (Admin: `/admin/trello`). */
  readonly missingLabelCodes: readonly string[];
  /** People of the job with no Trello member bound to them. */
  readonly unboundPersonIds: readonly string[];
}

const codesOf = (job: CardJob) => cardLabelCodes({ ...job, onHold: job.status === 'on_hold' });

/**
 * `card`: as it is on Trello now; absent = one is to be made. Of a confidential job the title and text are
 * never sent (Q-TP-18): a new card has the number and the way back, one that is there keeps its own words.
 */
export function cardFor(job: CardJob, context: CardContext, card?: TrelloCardFacts): CardPlan {
  if (card !== undefined) ofBoard(card, context);
  const { board, directory } = context;
  const codes = codesOf(job);
  const wanted = codes.map((code) => board.labelIds[code]).filter((id) => id !== undefined);
  const ours = new Set(Object.values(board.labelIds));
  if (job.confidentialRemoved !== true) ours.delete(board.labelIds.confidential ?? '');
  const memberOf = new Map(Object.entries(directory).map(([memberId, { personId }]) => [personId, memberId]));
  const people = [...new Set(job.personIds)];
  const members = people.map((personId) => memberOf.get(personId)).filter((id) => id !== undefined);
  // What is there keeps its place; what is missing goes after it.
  const merge = (now: readonly string[], want: readonly string[], isOurs: (id: string) => boolean) => [...new Set([...now.filter((id) => !isOurs(id) || want.includes(id)), ...want])];
  return {
    name: !job.isConfidential ? oneLine(job.title) : (card?.name ?? `งานภายใน ${job.requestNumber}`),
    description: withLink(job.isConfidential ? descriptionText(card?.description ?? '') : descriptionText(job.description ?? ''), job.url),
    labelIds: merge(card?.labelIds ?? [], wanted, (id) => ours.has(id)),
    memberIds: merge(card?.memberIds ?? [], members, (id) => directory[id] !== undefined),
    // D-TP-28: Complete = done, archive = cancelled; a finished card may be archived too.
    complete: job.status === 'completed' || (job.status === 'cancelled' && card?.complete === true),
    archived: job.status === 'cancelled' || (job.status === 'completed' && card?.archived === true),
    missingLabelCodes: codes.filter((code) => board.labelIds[code] === undefined),
    unboundPersonIds: people.filter((personId) => !memberOf.has(personId)),
  };
}

export type CardField = 'title' | 'description' | 'category' | 'topic' | 'priority' | 'location' | 'confidential' | 'team' | 'hold' | 'members' | 'complete' | 'archived';

const FIELD_OF_GROUP: Readonly<Record<LabelGroup, CardField>> = {
  category: 'category', topic: 'topic', priority: 'priority', location: 'location', visibility: 'confidential', team: 'team', status: 'hold',
};
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((one) => b.includes(one));

/** Where the card says something else than the job. Which side is right is the caller's question (D-TP-28). */
export function cardDifferences(job: CardJob, card: TrelloCardFacts, context: CardContext): readonly CardField[] {
  const plan = cardFor(job, context, card);
  const { labelIds } = context.board;
  const wanted = new Set<string>(codesOf(job));
  const groups = LABEL_MASTER.filter(({ code }) => labelIds[code] !== undefined && wanted.has(code) !== card.labelIds.includes(labelIds[code])).map(({ group }) => group);
  return [
    ...(oneLine(card.name) === plan.name || job.isConfidential ? [] : (['title'] as const)),
    ...(descriptionText(card.description) === descriptionText(plan.description) ? [] : (['description'] as const)),
    ...[...new Set(groups)].map((group) => FIELD_OF_GROUP[group]),
    ...(sameSet([...new Set(card.memberIds)], plan.memberIds) ? [] : (['members'] as const)),
    ...(card.complete === plan.complete ? [] : (['complete'] as const)),
    ...(card.archived === plan.archived ? [] : (['archived'] as const)),
  ];
}

/** What to write so that the card says what the job says: only that, and `{}` when it does already. */
export function cardUpdate(job: CardJob, card: TrelloCardFacts, context: CardContext): CardChange {
  const { name, description, labelIds, memberIds, complete, archived } = cardFor(job, context, card);
  const differs = new Set(cardDifferences(job, card, context));
  const linked = linkedRequestId(card.description) === linkedRequestId(description);
  return {
    ...(differs.has('title') ? { name } : {}),
    ...(differs.has('description') || !linked ? { description } : {}),
    ...(sameSet([...new Set(card.labelIds)], labelIds) ? {} : { labelIds }),
    ...(differs.has('members') ? { memberIds } : {}),
    ...(differs.has('complete') ? { complete } : {}),
    ...(differs.has('archived') ? { archived } : {}),
  };
}

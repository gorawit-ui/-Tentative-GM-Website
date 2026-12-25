// Y02 — OSS → Trello, the rules (D-TP-14/16/21/30/52/53, D-TP-65), pure: which boards a job has a card on and
// who is on each, what OSS may write on a card that is there, and the bot's comments.
//   - A field is written only when OSS's side of it moved since the last write (`SentCard`). Where only the
//     card moved, somebody changed it on Trello: that is for the way back (./trello-incoming), never written over here.
//   - A card is never deleted: one on a board the job has left is archived.
//   - Of a confidential job a card is told the number and the way back, and a comment that something moved.
import { formatThaiDateTime, type Instant } from '@gm/time';
import type { RequestStatus } from './command-guards';
import { cardFor, cardUpdate, descriptionText, linkedRequestId, type CardChange, type CardContext, type CardJob, type TrelloCardFacts } from './trello-card';
import { resolveBoardLabels, type TrelloBoardFacts } from './trello-registry';
import { LABEL_MASTER, cardLabelCodes, classifyCardLabels } from './trello-taxonomy';

// ---- Which boards ----

export type JobCardState =
  /** There, and OSS writes on it. */
  | 'live'
  /** Archived by OSS because the job left the board. */
  | 'retired'
  /** Gone from Trello, or moved to another board: a person decides (Y04). */
  | 'lost';

export interface JobCardLink {
  readonly boardId: string;
  readonly state: JobCardState;
  /** The main owner's card. */
  readonly main: boolean;
}

export interface JobCardsInput {
  readonly status: RequestStatus;
  readonly isConfidential: boolean;
  /** Labels the card must carry for Trello to say what kind of job it is. */
  readonly category: string;
  readonly createdById: string;
  readonly assigneeId?: string | undefined;
  readonly handlerId?: string | undefined;
  readonly relatedPersonIds: readonly string[];
  readonly confidentialGrantIds?: readonly string[] | undefined;
  /** D-TP-30: the board chosen when the job was made, and the main owner it was chosen for. */
  readonly chosen?: { readonly boardId: string; readonly assigneeId?: string | undefined } | undefined;
  /** Boards a GM let a confidential job on (D-TP-52). */
  readonly allowedBoardIds: readonly string[];
  readonly links: readonly JobCardLink[];
}

export const BOARD_BLOCKS = [
  /** A confidential job goes to a further board only when a GM says so (D-TP-52). */
  'NEEDS_CONFIRMATION',
  /** No “OSS Inbox” list, or not the labels this job needs (Admin: `/admin/trello`). */
  'BOARD_NOT_READY',
  'BOARD_OFF',
  /** The card that was there is gone: it is not made again by itself. */
  'CARD_LOST',
] as const;
export type BoardBlock = (typeof BOARD_BLOCKS)[number];

export interface PlannedCard {
  readonly boardId: string;
  readonly main: boolean;
  /** Who belongs on this card, the main owner first. */
  readonly personIds: readonly string[];
}

export interface JobCardsPlan {
  /** Cards to make or keep up to date. */
  readonly cards: readonly PlannedCard[];
  readonly blocked: readonly { readonly boardId: string; readonly reason: BoardBlock }[];
  /** Boards the job has left: archive the card there. */
  readonly retire: readonly string[];
  /** Nobody of this job has a board (D-TP-30). */
  readonly noBoard: boolean;
}

/** Who belongs on the main owner's card, or on the second owner's where that is another one; the owner first. */
export function cardPeople(job: Pick<JobCardsInput, 'isConfidential' | 'assigneeId' | 'handlerId' | 'relatedPersonIds' | 'confidentialGrantIds'>, on: { readonly main: boolean; /** The second owner has a card of their own. */ readonly second: boolean }): readonly string[] {
  const { assigneeId, handlerId } = job;
  const readers = job.isConfidential ? job.relatedPersonIds.filter((id) => (job.confidentialGrantIds ?? []).includes(id)) : job.relatedPersonIds;
  const people = on.main ? [assigneeId, ...(on.second ? [] : [handlerId]), ...readers.filter((id) => !on.second || id !== handlerId)] : [handlerId];
  return [...new Set(people.filter((id) => id !== undefined))];
}

const ended = (status: RequestStatus) => status === 'completed' || status === 'cancelled';

/** Why a new card cannot be made on this board for now; `undefined` = it can. */
export function boardProblem(board: TrelloBoardFacts | undefined, job: { readonly category: string; readonly isConfidential: boolean }): Exclude<BoardBlock, 'NEEDS_CONFIRMATION' | 'CARD_LOST'> | undefined {
  if (board === undefined || !board.active) return 'BOARD_OFF';
  const needed = LABEL_MASTER.filter((label) => (label.group === 'category' && label.category === job.category) || (label.group === 'visibility' && job.isConfidential));
  return board.inboxListId === undefined || needed.some(({ code }) => board.labelIds[code] === undefined) ? 'BOARD_NOT_READY' : undefined;
}

export const defaultBoardOf = (boards: readonly TrelloBoardFacts[], personId: string | undefined): string | undefined =>
  personId === undefined ? undefined : boards.find((board) => board.ownerPersonIds.includes(personId))?.boardId;

/**
 * One card per owner's board (D-TP-52): the main owner's, and the second owner's when theirs is another one.
 * The board chosen for the main owner counts while they have the job; after that, the new owner's own board,
 * else where the job already is.
 */
export function planJobCards(job: JobCardsInput, boards: readonly TrelloBoardFacts[]): JobCardsPlan {
  const { assigneeId, handlerId, chosen, links } = job;
  const live = links.filter((link) => link.state === 'live');
  const mainBoard =
    chosen !== undefined && chosen.assigneeId === assigneeId
      ? chosen.boardId
      : (defaultBoardOf(boards, assigneeId) ?? live.find((link) => link.main)?.boardId ?? chosen?.boardId ?? defaultBoardOf(boards, job.createdById));
  const second = defaultBoardOf(boards, handlerId);
  const secondBoard = second === mainBoard ? undefined : second;

  const blocked: { boardId: string; reason: BoardBlock }[] = [];
  /** True = a card is, or can be, on this board. */
  const usable = (boardId: string | undefined): boardId is string => {
    if (boardId === undefined) return false;
    const block = (reason: BoardBlock) => {
      blocked.push({ boardId, reason });
      return false;
    };
    const board = boards.find((one) => one.boardId === boardId);
    const link = links.find((one) => one.boardId === boardId);
    if (link?.state === 'live') return board?.active === true || block('BOARD_OFF');
    // A job that ended before it had a card gets none.
    if (ended(job.status)) return false;
    if (link?.state === 'lost') return block('CARD_LOST');
    if (job.isConfidential && !job.allowedBoardIds.includes(boardId)) return block('NEEDS_CONFIRMATION');
    const problem = boardProblem(board, job);
    return problem === undefined || block(problem);
  };
  const mainOk = usable(mainBoard);
  const secondOk = usable(secondBoard);

  const targets: PlannedCard[] = [
    ...(mainOk ? [{ boardId: mainBoard!, main: true, personIds: cardPeople(job, { main: true, second: secondOk }) }] : []),
    ...(secondOk ? [{ boardId: secondBoard!, main: false, personIds: cardPeople(job, { main: false, second: true }) }] : []),
  ];
  const left = live.filter((link) => !targets.some((card) => card.boardId === link.boardId) && !blocked.some((one) => one.boardId === link.boardId));
  // While the new main card cannot be made, the old one stays: the job is never without one because of a move.
  const leaves = mainOk && !ended(job.status);
  const writable = left.filter((link) => boards.some((board) => board.boardId === link.boardId && board.active));
  return {
    cards: leaves ? targets : [...targets, ...writable.map(({ boardId, main }) => ({ boardId, main, personIds: [] }))],
    blocked,
    retire: leaves ? writable.map((link) => link.boardId) : [],
    noBoard: mainBoard === undefined,
  };
}

// ---- What to write ----

/** What OSS last wrote on a card, its own side only. A confidential job leaves no words here. */
export interface SentCard {
  readonly isConfidential: boolean;
  readonly title?: string;
  readonly description?: string;
  readonly labelCodes: readonly string[];
  readonly personIds: readonly string[];
  readonly complete: boolean;
  readonly archived: boolean;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((one) => b.includes(one));

export function sentCard(job: CardJob, before?: SentCard): SentCard {
  const description = descriptionText(job.description ?? '');
  return {
    isConfidential: job.isConfidential,
    ...(job.isConfidential ? {} : { title: oneLine(job.title), ...(description === undefined ? {} : { description }) }),
    labelCodes: cardLabelCodes({ ...job, onHold: job.status === 'on_hold' }),
    personIds: [...new Set(job.personIds)],
    // D-TP-28. A job cancelled after it was done stays ticked; a finished card somebody archived stays so (Y03).
    complete: job.status === 'completed' || (job.status === 'cancelled' && before?.complete === true),
    archived: job.status === 'cancelled' || (job.status === 'completed' && before?.archived === true),
  };
}

/** OSS's side is what it was at the last write: there is nothing to ask Trello about. */
export function sameSentCard(a: SentCard, b: SentCard): boolean {
  return (
    a.isConfidential === b.isConfidential && a.title === b.title && a.description === b.description && a.complete === b.complete && a.archived === b.archived && same(a.labelCodes, b.labelCodes) && same(a.personIds, b.personIds)
  );
}

/**
 * What to write on a card that is there: only what OSS changed since `sent`. `context.directory` needs the
 * people of this job, now and as sent; any other member of the card is somebody else's and stays.
 * Made confidential in OSS, a card loses the words OSS gave it; words somebody wrote on Trello stay (Q-TP-18).
 */
export function cardSync(job: CardJob, sent: SentCard | undefined, card: TrelloCardFacts, context: CardContext): CardChange {
  if (sent === undefined) return cardUpdate(job, card, context);
  const next = sentCard(job, sent);
  const hidden = next.isConfidential && !sent.isConfidential;
  const plan = cardFor({ ...job, confidentialRemoved: sent.isConfidential && !next.isConfidential }, context, card);
  const neutral = cardFor(job, context);

  const text = descriptionText(card.description);
  const name = hidden ? (oneLine(card.name) === sent.title ? neutral.name : card.name) : next.title === sent.title ? card.name : plan.name;
  const description = hidden ? (text === sent.description ? neutral.description : plan.description) : next.description === sent.description && next.isConfidential === sent.isConfidential ? undefined : plan.description;
  // The line back is OSS's own: put back under whatever text the card has.
  const linked = linkedRequestId(card.description) === linkedRequestId(neutral.description);
  const kept = cardFor({ ...job, isConfidential: false, description: text }, context, card).description;
  const written = description ?? (linked ? card.description : kept);

  const { labelIds } = context.board;
  const moved = new Set(LABEL_MASTER.filter(({ code }) => sent.labelCodes.includes(code) !== next.labelCodes.includes(code)).map(({ group }) => group));
  // Two labels OSS puts back by itself: `ลับ`, which only a GM Admin takes off in OSS, and the category of a card
  // that has a topic alone (D-TP-51).
  if (next.isConfidential) moved.add('visibility');
  const read = classifyCardLabels(resolveBoardLabels(context.board, card.labelIds));
  if (read.ok && read.fillCategoryLabel !== undefined && read.category === job.category) moved.add('category');
  const settled = new Set(LABEL_MASTER.filter(({ group }) => !moved.has(group)).map(({ code }) => labelIds[code]));
  const labels = [...new Set([...card.labelIds.filter((id) => settled.has(id) || plan.labelIds.includes(id)), ...plan.labelIds.filter((id) => !settled.has(id))])];

  const members = same(next.personIds, sent.personIds) ? card.memberIds : plan.memberIds;
  return {
    ...(name === card.name ? {} : { name }),
    ...(descriptionText(written) === text && linked ? {} : { description: written }),
    ...(same([...new Set(card.labelIds)], labels) ? {} : { labelIds: labels }),
    ...(same([...new Set(card.memberIds)], members) ? {} : { memberIds: members }),
    ...(next.complete === sent.complete || next.complete === card.complete ? {} : { complete: next.complete }),
    ...(next.archived === sent.archived || next.archived === card.archived ? {} : { archived: next.archived }),
  };
}

// ---- The bot's comments ----

/** One step of the job's history, people by name; only what a comment may use has a field (D-TP-21/51). */
export interface CommentEvent {
  readonly kind: string;
  readonly at: Instant;
  /** Absent = the system. */
  readonly actor?: string | undefined;
  readonly to?: string | undefined;
  readonly from?: string | undefined;
  /** `kind` of who is waited for, and the team when it is one; never a contractor's or a person's name. */
  readonly waitingOn?: { readonly kind: string; readonly team?: string | undefined } | undefined;
}

const WAITED: Readonly<Record<string, string>> = { person: 'คนในบริษัท', contractor: 'ผู้รับเหมา', government: 'หน่วยงานราชการ' };

function eventWords({ kind, to, from, waitingOn }: CommentEvent): string | undefined {
  switch (kind) {
    case 'accepted':
      return from === undefined || from === to ? 'รับงานแล้ว' : `รับงานแทน ${from}`;
    case 'coordinated':
      return 'ประสานงานแล้ว';
    case 'waiting_started':
      return `เริ่มรอ${waitingOn?.kind === 'team' ? `ทีม ${waitingOn.team ?? 'อื่น'}` : (WAITED[waitingOn?.kind ?? ''] ?? 'ผู้อื่น')}`;
    case 'waiting_ended':
      return 'เลิกรอ กลับมาทำต่อ';
    case 'held':
      return 'พักงาน';
    case 'hold_released':
      return 'กลับมาทำต่อหลังพัก';
    case 'assigned':
      return `โอนงานให้ ${to ?? 'GM อีกคน'}`;
    case 'unassigned':
      return 'งานยังไม่มีผู้รับผิดชอบ';
    case 'delegated':
      return to === undefined ? `${from ?? 'ผู้รับงานต่อ'} ไม่ได้รับงานต่อแล้ว` : `จ่ายงานให้ ${to} ทำต่อ`;
    case 'completed':
      return 'งานเสร็จแล้ว';
    case 'cancelled':
      return 'ยกเลิกงาน';
    case 'reopened':
    case 'not_resolved':
      return 'เปิดงานอีกครั้ง';
    default:
      return undefined;
  }
}

/** D-TP-53: the comment of one step, or `undefined` for a step that gets none. */
export function eventComment(event: CommentEvent, job: { readonly isConfidential: boolean; readonly url: string }): string | undefined {
  const words = eventWords(event);
  if (words === undefined) return undefined;
  const at = formatThaiDateTime(event.at);
  const line = job.isConfidential ? `งานนี้มีการอัปเดตเมื่อ ${at} อ่านได้ในระบบ` : `${words} ${event.actor === undefined ? 'โดยระบบ' : `โดย ${event.actor}`} เมื่อ ${at}`;
  return `${BOT_MARK} ${line}\n${job.url}`;
}

/** Every comment of the bot starts so; also how the way back tells its own (D-TP-21). */
export const BOT_MARK = '[OSS]';

/** D-TP-51: once, on the main card of a repair with nothing filled in; Trello cannot open the form by itself. */
export const repairDetailsComment = (url: string): string => `${BOT_MARK} งานนี้ยังไม่มีรายละเอียดช่าง ใส่ได้ที่หน้างานในระบบ\n${url}`;

/** The people on this card to call: the owners somebody else acted for (D-TP-53). */
export const mentionedOwners = (owners: readonly (string | undefined)[], onCard: readonly string[], actorId: string): readonly string[] =>
  [...new Set(owners.filter((id) => id !== undefined))].filter((id) => id !== actorId && onCard.includes(id));

// TP05 — the Trello board registry (D-TP-13/14/30, D-TP-10, D-TP-29). Pure rules the Admin commands and
// the later sync (stage 3) share:
//   - boards: ID + name, one label-ID map per board (OSS code → that board's Trello label ID). A card's
//     labels are matched by ID, never by name or colour, and only through its own board's map;
//   - members: a Trello member ID belongs to one person (kept off the repo, FU-54);
//   - a card's Members become assignee/related, but on a confidential card nobody is granted detail
//     access by the sync: new members wait for the GM's confirmation (D-TP-29, C6/FU-07).
import { reject } from './command-guards';
import { LABEL_MASTER } from './trello-taxonomy';

/** Trello IDs are 24 hex digits; test and registry IDs may be any 8–64 letters/digits. */
const TRELLO_ID = /^[A-Za-z0-9]{8,64}$/;
export const isTrelloId = (value: unknown): value is string => typeof value === 'string' && TRELLO_ID.test(value);

export const MAX_BOARD_NAME_CHARS = 100;

export interface TrelloBoardFacts {
  readonly boardId: string;
  readonly name: string;
  readonly active: boolean;
  /** OSS label code → this board's Trello label ID. */
  readonly labelIds: Readonly<Record<string, string>>;
  /** D-TP-30: people whose new cards default to this board. */
  readonly ownerPersonIds: readonly string[];
  /** Y02 (D-TP-14): the “OSS Inbox” list new cards go into; none = OSS makes no card here. */
  readonly inboxListId?: string | undefined;
}

const squeeze = (value: string) => value.replace(/\s+/g, ' ').trim();

function freeName(others: readonly TrelloBoardFacts[], typed: string): string {
  const name = squeeze(typed);
  if (name === '' || [...name].length > MAX_BOARD_NAME_CHARS) return reject('BOARD_NAME_INVALID', 'Board name must be 1–100 characters');
  if (others.some((board) => squeeze(board.name).toLowerCase() === name.toLowerCase())) return reject('BOARD_NAME_TAKEN', 'Another board already has this name');
  return name;
}

export function planBoardRegistration(existing: readonly TrelloBoardFacts[], input: { readonly boardId: string; readonly name: string }): { readonly boardId: string; readonly name: string } {
  if (!isTrelloId(input.boardId)) return reject('BOARD_ID_INVALID', 'Board ID must be 8–64 letters or digits');
  if (existing.some((board) => board.boardId === input.boardId)) return reject('BOARD_EXISTS', 'This board is already registered');
  return { boardId: input.boardId, name: freeName(existing, input.name) };
}

/** U09: a board registered under the wrong name gets another; its ID never changes. */
export function planBoardRename(existing: readonly TrelloBoardFacts[], input: { readonly boardId: string; readonly name: string }): { readonly name: string } {
  const others = existing.filter((board) => board.boardId !== input.boardId);
  if (others.length === existing.length) return reject('BOARD_NOT_FOUND', 'No such board');
  return { name: freeName(others, input.name) };
}

/** D-TP-30: who defaults to this board when they create a card; a person defaults to one board only. */
export function planBoardOwners(boards: readonly TrelloBoardFacts[], boardId: string, ownerPersonIds: readonly string[]): readonly string[] {
  if (!boards.some((board) => board.boardId === boardId)) return reject('BOARD_NOT_FOUND', 'No such board');
  const owners = [...new Set(ownerPersonIds)];
  for (const board of boards) {
    if (board.boardId !== boardId && board.ownerPersonIds.some((id) => owners.includes(id))) {
      return reject('OWNER_BOARD_CONFLICT', 'A person can default to one board only');
    }
  }
  return owners;
}

/** Y02: the board's “OSS Inbox” list; `undefined` clears it, and OSS makes no more cards there. */
export function planBoardInbox(listId: string | undefined): { readonly inboxListId: string | undefined } {
  if (listId !== undefined && !isTrelloId(listId)) return reject('LIST_ID_INVALID', 'List ID must be 8–64 letters or digits');
  return { inboxListId: listId };
}

const LABEL_CODES: ReadonlySet<string> = new Set(LABEL_MASTER.map((label) => label.code));

/**
 * The whole label-ID map of one board (replaces the old one). Reports which of the master labels the
 * board does not have yet, so setup can tell “42 of 42” from a half-created board.
 */
export function planBoardLabelMap(
  _board: TrelloBoardFacts,
  map: Readonly<Record<string, string>>,
): { readonly labelIds: Readonly<Record<string, string>>; readonly missingCodes: readonly string[]; readonly complete: boolean } {
  const used = new Set<string>();
  for (const [code, id] of Object.entries(map)) {
    if (!LABEL_CODES.has(code)) return reject('LABEL_CODE_UNKNOWN', `Unknown label code ${code}`);
    if (!isTrelloId(id)) return reject('LABEL_ID_INVALID', `Label ID for ${code} must be 8–64 letters or digits`);
    if (used.has(id)) return reject('LABEL_ID_DUPLICATE', 'One Trello label cannot stand for two OSS labels');
    used.add(id);
  }
  const missingCodes = LABEL_MASTER.map((label) => label.code).filter((code) => !Object.hasOwn(map, code));
  return { labelIds: { ...map }, missingCodes, complete: missingCodes.length === 0 };
}

/** The OSS codes of the label IDs on one card of `board`; unknown IDs are ignored, a repeated ID counts once. */
export function resolveBoardLabels(board: TrelloBoardFacts, trelloLabelIds: readonly string[]): readonly string[] {
  const byId = new Map(Object.entries(board.labelIds).map(([code, id]) => [id, code] as const));
  const codes: string[] = [];
  for (const id of new Set(trelloLabelIds)) {
    const code = byId.get(id);
    if (code !== undefined) codes.push(code);
  }
  return codes;
}

/** D-TP-10 / FU-54: a Trello member ID belongs to at most one person; `undefined` clears it. */
export function planMemberBinding(
  personId: string,
  trelloMemberId: string | undefined,
  others: readonly { readonly personId: string; readonly trelloMemberId: string }[],
): { readonly trelloMemberId: string | undefined } {
  if (trelloMemberId === undefined) return { trelloMemberId: undefined };
  if (!isTrelloId(trelloMemberId)) return reject('MEMBER_ID_INVALID', 'Member ID must be 8–64 letters or digits');
  if (others.some((other) => other.personId !== personId && other.trelloMemberId === trelloMemberId)) {
    return reject('MEMBER_ID_TAKEN', 'This Trello member is already bound to another person');
  }
  return { trelloMemberId };
}

export interface MemberDirectoryEntry {
  readonly personId: string;
  readonly isGm: boolean;
}

export interface CardMembersPlan {
  readonly assigneeId: string | undefined;
  /** The job's second GM, while on the card (D-TP-59); Trello has no such thing, so never a new one. */
  readonly handlerId: string | undefined;
  readonly relatedPersonIds: readonly string[];
  /** Confidential cards only (otherwise `undefined`): the grants that survive — never new ones. */
  readonly confidentialGrantIds: readonly string[] | undefined;
  /** Confidential cards only: related people who cannot read the detail until a GM confirms (D-TP-29). */
  readonly pendingConfirmationIds: readonly string[];
  /** Trello members with no person bound — reported to the GM, never guessed. */
  readonly unmappedMemberIds: readonly string[];
}

/**
 * D-TP-10: the first member who is a mapped GM is the assignee; every other mapped member is related.
 * A job that has an owner keeps them while they are on the card, whatever the order. Taken off, a GM who was
 * not on the job before takes over, else its second GM, else the first GM left.
 * D-TP-29: on a confidential card the sync never writes a grant — a member added on Trello is related
 * but “รอยืนยัน” until a GM confirms in OSS; confirmed grants stay while the person stays on the card.
 */
export function planCardMembers(input: {
  readonly isConfidential: boolean;
  readonly memberIds: readonly string[];
  readonly directory: Readonly<Record<string, MemberDirectoryEntry>>;
  readonly currentAssigneeId?: string | undefined;
  readonly currentHandlerId?: string | undefined;
  readonly currentRelatedIds: readonly string[];
  readonly currentGrantIds: readonly string[] | undefined;
  readonly requesterId: string | undefined;
}): CardMembersPlan {
  const unmapped: string[] = [];
  const people: MemberDirectoryEntry[] = [];
  for (const memberId of new Set(input.memberIds)) {
    const entry = input.directory[memberId];
    if (entry === undefined) unmapped.push(memberId);
    else if (!people.some((person) => person.personId === entry.personId)) people.push(entry);
  }
  const { currentAssigneeId: owner, currentHandlerId: second } = input;
  const gms = people.filter((person) => person.isGm).map((person) => person.personId);
  const handler = gms.find((id) => id === second);
  const successor = () => gms.find((id) => id !== second && !input.currentRelatedIds.includes(id)) ?? handler ?? gms[0];
  const assignee = owner === undefined ? gms[0] : (gms.find((id) => id === owner) ?? successor());
  const handlerId = handler === assignee ? undefined : handler;
  const related = people.filter((person) => ![assignee, handlerId, input.requesterId].includes(person.personId));
  const relatedPersonIds = related.map((person) => person.personId);
  const base = { assigneeId: assignee, handlerId, relatedPersonIds, unmappedMemberIds: unmapped };
  if (!input.isConfidential) return { ...base, confidentialGrantIds: undefined, pendingConfirmationIds: [] };
  const granted = new Set(input.currentGrantIds ?? []);
  return {
    ...base,
    confidentialGrantIds: relatedPersonIds.filter((id) => granted.has(id)),
    pendingConfirmationIds: related.filter((person) => !person.isGm && !granted.has(person.personId)).map((person) => person.personId),
  };
}

/** Related people of a confidential request who have no confirmed grant (GM read everything already). */
export function pendingConfirmationIds(
  request: { readonly isConfidential: boolean; readonly relatedPersonIds: readonly string[]; readonly confidentialGrantIds?: readonly string[] | undefined },
  isGm: (personId: string) => boolean = () => false,
): readonly string[] {
  if (!request.isConfidential) return [];
  const granted = new Set(request.confidentialGrantIds ?? []);
  return request.relatedPersonIds.filter((id) => !granted.has(id) && !isGm(id));
}

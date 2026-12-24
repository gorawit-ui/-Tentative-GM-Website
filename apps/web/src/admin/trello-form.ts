// U09 — the Trello registry's forms, without React. An Admin exports a board from Trello as JSON and the page
// reads it here, in the browser: the board's ID and name, its labels, members and lists. Nothing else of the file
// is kept (it holds every card) and the file is never sent. Names only help to fill the form: what is saved is
// an ID per label that the Admin confirmed, and only the ID is used afterwards (D-TP-13).
import { LABEL_MASTER } from '@gm/domain';

export interface TrelloLabel {
  readonly id: string;
  readonly name: string;
  readonly color?: string;
}
export interface TrelloMember {
  readonly id: string;
  readonly name: string;
  readonly username: string;
}
export interface TrelloBoardFile {
  readonly id: string;
  readonly name: string;
  readonly labels: readonly TrelloLabel[];
  readonly members: readonly TrelloMember[];
  /** Its open lists (Y02: one of them is the “OSS Inbox”). */
  readonly lists: readonly { readonly id: string; readonly name: string }[];
}

/** D-TP-14: what the list for new cards is called on every board. */
export const INBOX_NAME = 'OSS Inbox';
/** The list of that name, when there is exactly one. */
export function proposeInbox({ lists }: TrelloBoardFile): string | undefined {
  const [match, another] = lists.filter((list) => sameName(list.name) === sameName(INBOX_NAME));
  return another === undefined ? match?.id : undefined;
}

/** OSS label code → what is chosen for it; '' = none. */
export type LabelEdits = Readonly<Record<string, string>>;

/** An export carries the board's latest 1,000 actions with its cards; more than this is not one board. */
export const MAX_BOARD_FILE_BYTES = 50 * 1024 * 1024;

const FULL_ID = /^[0-9a-f]{24}$/;
/** The full ID as Trello writes it; the short one in a board's link is something else and is not taken. */
export function cleanTrelloId(typed: string): string | undefined {
  const id = typed.trim().toLowerCase();
  return FULL_ID.test(id) ? id : undefined;
}
export const ID_HINT = 'ID ของ Trello มี 24 ตัว (0-9 และ a-f) รหัสสั้นในลิงก์ของบอร์ดใช้ไม่ได้';

const squeeze = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const sameName = (value: string) => squeeze(value.normalize('NFC')).toLowerCase();
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The entries with a usable ID. */
const entries = (value: unknown) =>
  (Array.isArray(value) ? value : []).flatMap((item: unknown) => {
    const id = isRecord(item) && typeof item.id === 'string' ? cleanTrelloId(item.id) : undefined;
    return id === undefined ? [] : [{ id, item: item as Record<string, unknown> }];
  });

export function readBoardFile(text: string): { readonly file: TrelloBoardFile } | { readonly problem: string } {
  const problem = 'ไฟล์นี้ไม่ใช่ไฟล์ JSON ของบอร์ด Trello เลือกไฟล์ที่ได้จาก Export as JSON';
  let board: unknown;
  try {
    board = JSON.parse(text);
  } catch {
    return { problem };
  }
  if (!isRecord(board) || typeof board.id !== 'string' || !Array.isArray(board.labels)) return { problem };
  const id = cleanTrelloId(board.id);
  if (id === undefined) return { problem };
  return {
    file: {
      id,
      name: squeeze(board.name),
      labels: entries(board.labels).map(({ id: labelId, item }) => ({ id: labelId, name: squeeze(item.name), ...(typeof item.color === 'string' ? { color: item.color } : {}) })),
      members: entries(board.members).map(({ id: memberId, item }) => ({ id: memberId, name: squeeze(item.fullName), username: squeeze(item.username) })),
      lists: entries(board.lists)
        .filter(({ item }) => item.closed !== true)
        .map(({ id: listId, item }) => ({ id: listId, name: squeeze(item.name) })),
    },
  };
}

const COLORS: Readonly<Record<string, string>> = { green: 'เขียว', yellow: 'เหลือง', orange: 'ส้ม', red: 'แดง', purple: 'ม่วง', blue: 'น้ำเงิน', sky: 'ฟ้า', lime: 'เขียวมะนาว', pink: 'ชมพู', black: 'ดำ' };
/** A Trello label in words; its colour tells two of one name apart. */
export function trelloLabelName({ name, color }: TrelloLabel): string {
  const [base = '', shade] = (color ?? '').split('_');
  const colour = color === undefined ? 'ไม่มีสี' : `${COLORS[base] ?? base}${shade === 'light' ? 'อ่อน' : shade === 'dark' ? 'เข้ม' : ''}`;
  return `${name === '' ? 'ไม่มีชื่อ' : name} (${colour})`;
}

/** Labels to fill in from the file: the name is on the board exactly once. What is matched and still there stays. */
export function proposeLabels(file: TrelloBoardFile, stored: LabelEdits): LabelEdits {
  const onBoard = new Set(file.labels.map((label) => label.id));
  const taken = new Set(Object.values(stored).filter((id) => onBoard.has(id)));
  const proposed: Record<string, string> = {};
  for (const { code, trelloName } of LABEL_MASTER) {
    if (onBoard.has(stored[code] ?? '')) continue;
    const [match, another] = file.labels.filter((label) => sameName(label.name) === sameName(trelloName));
    if (match === undefined || another !== undefined || taken.has(match.id)) continue;
    proposed[code] = match.id;
    taken.add(match.id);
  }
  return proposed;
}

/** What a person has to look at: no ID yet, or (the file says) deleted on Trello or called something else now. */
export function labelsToCheck(stored: LabelEdits, edits: LabelEdits, file: TrelloBoardFile | undefined): readonly string[] {
  return LABEL_MASTER.filter(({ code, trelloName }) => {
    const id = edits[code] ?? stored[code] ?? '';
    if (id === '' || file === undefined) return id === '';
    const label = file.labels.find((candidate) => candidate.id === id);
    return label === undefined || sameName(label.name) !== sameName(trelloName);
  }).map((label) => label.code);
}

export interface LabelChange {
  readonly code: string;
  readonly name: string;
  readonly kind: 'added' | 'changed' | 'removed';
  readonly id: string | undefined;
}

/** The whole map to save, what differs from the stored one, and what is wrong at which label. */
export function planLabelSave(stored: LabelEdits, edits: LabelEdits): { readonly map: Readonly<Record<string, string>>; readonly changes: readonly LabelChange[]; readonly problems: Readonly<Record<string, string>>; readonly missing: number } {
  const map: Record<string, string> = {};
  const changes: LabelChange[] = [];
  const problems: Record<string, string> = {};
  for (const { code, trelloName } of LABEL_MASTER) {
    const before = stored[code];
    const typed = edits[code];
    const id = typed === undefined ? before : typed.trim() === '' ? undefined : cleanTrelloId(typed);
    if (typed !== undefined && typed.trim() !== '' && id === undefined) problems[code] = ID_HINT;
    if (id !== undefined) map[code] = id;
    if (id !== before) changes.push({ code, name: trelloName, kind: before === undefined ? 'added' : id === undefined ? 'removed' : 'changed', id });
  }
  for (const { code } of changes) {
    const twin = LABEL_MASTER.find((other) => other.code !== code && map[code] !== undefined && map[other.code] === map[code]);
    if (twin !== undefined) problems[code] = `label นี้จับคู่กับ “${twin.trelloName}” อยู่แล้ว`;
  }
  return { map, changes, problems, missing: LABEL_MASTER.length - Object.keys(map).length };
}

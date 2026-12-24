// U04 (A20, D-TP-50) — what a GM can do from a card, as commands, and the words for how it went. Pure: the
// API decides everything again (role, status, revision); this only offers what makes sense for the status
// and says plainly what happened. A message names the job by its number, never by its title (C3).
import { ApiCallError } from '../api-error';
import { STATUS_LABELS } from '../labels';
import type { CardAction } from './CardMenu';
import type { GmCard } from './gm-card';
import type { CommandAnswer } from './send-command';
import { REPAIR_TOPIC, ownerIds, type RequestStatus } from '@gm/domain';

export type CardCommand =
  | 'accept'
  | 'take_over'
  | 'complete'
  | 'wait'
  | 'hold'
  | 'release'
  | 'resume'
  | 'followed_up'
  | 'assign'
  | 'repair_details'
  // U08: about the GM's own profile, not the job.
  | 'focus'
  // U06: only on the job's own page.
  | 'hold_reason'
  | 'remind'
  | 'change_party'
  | 'coordinate'
  | 'labels'
  | 'cancel'
  | 'reopen';

const ACCEPT: CardAction = { key: 'accept', label: 'รับงาน' };
const TAKE_OVER: CardAction = { key: 'take_over', label: 'รับแทน' };
const HOLD: CardAction = { key: 'hold', label: 'พักงาน' };
const ASSIGN: CardAction = { key: 'assign', label: 'มอบหมาย' };
const FOCUS: CardAction = { key: 'focus', label: 'ปักว่ากำลังทำ' };

// One array per case, so a card that did not change is not drawn again.
const NONE: readonly CardAction[] = [];
const QUEUED: readonly CardAction[] = [ACCEPT, HOLD, ASSIGN];
const QUEUED_FOR_ANOTHER: readonly CardAction[] = [TAKE_OVER, HOLD, ASSIGN];
const BY_STATUS: Readonly<Partial<Record<RequestStatus, readonly CardAction[]>>> = {
  in_progress: [{ key: 'complete', label: 'เสร็จ' }, { key: 'wait', label: 'รอผู้อื่น' }, HOLD, ASSIGN],
  waiting: [{ key: 'resume', label: 'กลับมาทำ' }, { key: 'followed_up', label: 'ติดตามแล้ว' }, ASSIGN],
  on_hold: [{ key: 'release', label: 'ทำต่อ' }, ASSIGN],
};

/** U08 (F07): “กำลังทำตอนนี้” of the home page, offered on the GM's own jobs in progress. */
const MY_WORK: readonly CardAction[] = [...BY_STATUS.in_progress!, FOCUS];

/** M05: a #ซ่อมบำรุง job also has its details; one array per list of the others. */
const withRepairDetails = new Map([QUEUED, QUEUED_FOR_ANOTHER, MY_WORK, ...Object.values(BY_STATUS)].map((list) => [list, [...list, { key: 'repair_details', label: 'รายละเอียดช่าง' }]] as const));

/** The commands of a card, the usual one first. A finished job is reopened from its own page (U06). */
export function cardActions(card: GmCard, me: string): readonly CardAction[] {
  const list = statusActions(card, me);
  return card.topic === REPAIR_TOPIC ? (withRepairDetails.get(list) ?? list) : list;
}

function statusActions(card: GmCard, me: string): readonly CardAction[] {
  if (card.revision === undefined) return NONE;
  if (card.status === 'queued') return card.assigneeId === undefined || ownerIds(card).includes(me) ? QUEUED : QUEUED_FOR_ANOTHER;
  if (card.status === 'in_progress' && ownerIds(card).includes(me)) return MY_WORK;
  return BY_STATUS[card.status] ?? NONE;
}

/** U06 (design v3 A4) — the same commands on the job's own page, with the ones that need more thought. The first is the usual next step. */
export function pageActions(card: GmCard, me: string, job: { readonly coordinated: boolean; readonly canRemind: boolean }): readonly CardAction[] {
  if (card.revision === undefined) return NONE;
  const coordinate: readonly CardAction[] = job.coordinated ? [] : [{ key: 'coordinate', label: 'ประสานงานแล้ว' }];
  const hold: CardAction = { key: 'hold_reason', label: 'พักไว้ (Hold)' };
  const more: readonly CardAction[] = [
    { key: 'assign', label: card.assigneeId === undefined ? 'มอบหมาย' : 'เปลี่ยนผู้รับผิดชอบ' },
    { key: 'labels', label: 'เปลี่ยนหัวข้อ / Priority' },
    ...(card.topic === REPAIR_TOPIC ? [{ key: 'repair_details', label: 'รายละเอียดช่าง' }] : []),
    { key: 'cancel', label: 'ยกเลิกงาน' },
  ];
  switch (card.status) {
    case 'queued':
      return [statusActions(card, me)[0]!, hold, ...more];
    case 'in_progress':
      return [{ key: 'complete', label: 'เสร็จแล้ว' }, { key: 'wait', label: 'รอผู้อื่น' }, ...coordinate, hold, ...(ownerIds(card).includes(me) ? [FOCUS] : []), ...more];
    case 'waiting':
      return [{ key: 'resume', label: 'กลับมาทำ' }, { key: 'followed_up', label: 'ติดตามแล้ว' }, ...(job.canRemind && !card.partyResponded ? [{ key: 'remind', label: 'ส่งเตือนอีกครั้ง' }] : []), { key: 'change_party', label: 'เปลี่ยนฝ่ายที่รอ' }, ...coordinate, ...more];
    case 'on_hold':
      return [{ key: 'release', label: 'ทำต่อ' }, ...coordinate, ...more];
    default:
      return [{ key: 'reopen', label: 'เปิดงานกลับ' }];
  }
}

/** What became of “ส่งเตือนอีกครั้ง”: one a business day per job (C3). */
const REMINDED: Readonly<Record<string, string>> = {
  send_now: 'กำลังส่งเตือนทาง Slack',
  next_business_day: 'วันนี้เป็นวันหยุด ระบบจะส่งเตือนเช้าวันทำการถัดไป',
  quota_used: 'วันนี้ส่งเตือนไปแล้ว จึงบันทึกว่าติดตามแล้วอย่างเดียว',
};

/** Commands sent at once, without a sheet: the menu and the command are the two taps (Part 3 §9). */
export interface DirectCommand {
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly done: string | ((answer: CommandAnswer) => string);
  /** U08: changes the GM's own profile (`/api/gm/profile`), so the card has no new revision to wait for. */
  readonly profile?: true;
}

export function directCommand(key: string, card: GmCard): DirectCommand | undefined {
  const payload = { request_id: card.requestId, expected_revision: card.revision };
  switch (key as CardCommand) {
    case 'accept':
      return { type: 'accept_request', payload, done: `รับงาน ${card.number} แล้ว` };
    case 'hold':
      return { type: 'hold_request', payload, done: `พักงาน ${card.number} แล้ว` };
    case 'release':
      return { type: 'release_hold', payload, done: `ปล่อยงาน ${card.number} ให้ทำต่อแล้ว` };
    case 'resume':
      return { type: 'resume_work', payload, done: `งาน ${card.number} กลับมาทำต่อแล้ว` };
    case 'focus':
      return { type: 'set_focus', payload: { request_id: card.requestId }, profile: true, done: `ปักงาน ${card.number} เป็นงานที่กำลังทำแล้ว ทีม GM เห็นในหน้าภาพรวม` };
    case 'followed_up':
      return { type: 'follow_up', payload, done: `บันทึกว่าติดตามงาน ${card.number} แล้ว ไม่ได้ส่งข้อความเตือน` };
    case 'remind':
      return { type: 'follow_up', payload: { ...payload, remind: true }, done: ({ reminder }) => `งาน ${card.number}: ${REMINDED[reminder?.status ?? ''] ?? 'บันทึกว่าติดตามแล้ว'}` };
    default:
      return undefined;
  }
}

/** Statuses a sheet's command can still be saved from, when the job changed while the sheet was open. */
const SHEET_STATUSES = {
  complete: ['in_progress'],
  wait: ['in_progress'],
  // Whoever has it now may not be who the question was about: ask again from the card.
  take_over: [],
  assign: ['queued', 'in_progress', 'waiting', 'on_hold'],
  repair_details: ['queued', 'in_progress', 'waiting', 'on_hold'],
  hold_reason: ['queued', 'in_progress'],
  change_party: ['waiting'],
  coordinate: ['in_progress', 'waiting', 'on_hold'],
  labels: ['queued', 'in_progress', 'waiting', 'on_hold'],
  cancel: ['queued', 'in_progress', 'waiting', 'on_hold'],
  reopen: ['completed', 'cancelled'],
} as const satisfies Readonly<Record<string, readonly RequestStatus[]>>;
export type SheetKind = keyof typeof SHEET_STATUSES;
export const isSheetKind = (key: string): key is SheetKind => Object.hasOwn(SHEET_STATUSES, key);

export interface Failure {
  readonly text: string;
  /** The same command may be sent again as it is: the API runs one command ID once. */
  readonly retry: boolean;
  /** The job changed first (409). */
  readonly conflict: boolean;
  /** After a conflict: the revision to save on, when the command still makes sense. */
  readonly revision?: number;
}

export const COMMAND_WORDS: Readonly<Record<string, string>> = {
  FOCUS_NOT_IN_PROGRESS: 'งานนี้ไม่ได้กำลังดำเนินการแล้ว จึงปักไม่ได้',
  INVALID_TRANSITION: 'สถานะของงานนี้ทำคำสั่งนี้ไม่ได้แล้ว',
  TAKEOVER_CONFIRMATION_REQUIRED: 'งานนี้มอบหมายให้ GM คนอื่นอยู่ เลือก “รับแทน” ในเมนูของการ์ด',
  ASSIGNEE_NOT_AVAILABLE: 'คนนี้ไม่ได้เป็น GM ที่ใช้งานอยู่แล้ว เลือกคนอื่น',
  ALREADY_ASSIGNED: 'คนนี้รับผิดชอบงานนี้อยู่แล้ว',
  NO_MAIN_OWNER: 'งานนี้ยังไม่มีเจ้าของหลัก เลือกผู้รับผิดชอบก่อน',
  NOT_DELEGATED: 'งานนี้มีผู้รับผิดชอบคนเดียวอยู่แล้ว',
  CONFIDENTIAL_GRANT_REQUIRED: 'งานลับ: ต้องยืนยันให้สิทธิ์อ่านก่อน หรือปิดการแจ้ง',
  NOT_A_REPAIR_JOB: 'งานนี้ไม่ได้อยู่ในหัวข้อ #ซ่อมบำรุง แล้ว',
  REPAIR_DETAILS_UNCHANGED: 'ข้อมูลเหมือนที่บันทึกไว้แล้ว',
  ALREADY_COORDINATED: 'งานนี้บันทึกว่าประสานงานแล้ว',
  LABELS_UNCHANGED: 'หัวข้อและ Priority เหมือนเดิมอยู่แล้ว',
  TOPIC_CATEGORY_MISMATCH: 'หัวข้อนี้อยู่คนละหมวดกับงาน',
  REMINDER_NO_RECIPIENTS: 'ไม่มีใครได้รับแจ้งในช่วงรอนี้ จึงไม่มีใครให้เตือน',
  // Answers of the requester and the waited party (U06).
  ALREADY_RESPONDED: 'มีคนในฝ่ายเดียวกันตอบไปแล้ว',
  STALE_WAITING_INTERVAL: 'GM ไม่ได้รอเรื่องนี้อยู่แล้ว',
  NOT_CURRENT_RECIPIENT: 'GM ไม่ได้รอคุณอยู่แล้ว',
  STALE_COMPLETION_CYCLE: 'งานนี้ถูกเปิดกลับหรือปิดรอบใหม่แล้ว',
  NOT_AWAITING_CONFIRMATION: 'งานนี้ไม่ได้รอคำยืนยันแล้ว',
  ALREADY_CLOSED: 'งานนี้ปิดแล้ว',
  LOCATION_UNAVAILABLE: 'สถานที่นี้ปิดใช้แล้ว เลือกสถานที่อื่น',
  TECHNICIAN_UNAVAILABLE: 'ช่างคนนี้ถูกปิดใช้หรือลบออกจากทะเบียนแล้ว เลือกคนอื่น',
  // Trello (Y02).
  CARD_BOARD_NOT_ASKED: 'งานนี้ไม่ได้รอสร้างการ์ดบนบอร์ดนั้นแล้ว',
  TRELLO_OFF: 'ระบบปิดการส่งไป Trello แล้ว',
  REQUEST_NOT_FOUND: 'ไม่พบงานนี้แล้ว',
  GM_ONLY: 'บัญชีนี้ไม่มีสิทธิ์ GM แล้ว',
  ROUTING_NOT_CONFIGURED: 'ระบบยังไม่ได้ตั้งผู้รับผิดชอบเริ่มต้น แจ้ง GM Admin',
  CALENDAR_NOT_CONFIGURED: 'ระบบยังไม่ได้ตั้งปฏิทินบริษัท แจ้ง GM Admin',
};

/** Why a command was not saved, in words that also say what is true now. `kind`: the sheet it came from. */
export function failureOf(error: unknown, card: Pick<GmCard, 'number'>, kind?: SheetKind): Failure {
  if (!(error instanceof ApiCallError)) return { text: `ยังไม่ได้บันทึกงาน ${card.number} ลองใหม่อีกครั้ง`, retry: true, conflict: false };
  const { code, status, current } = error;
  if (code === 'NETWORK') return { text: `เชื่อมต่อไม่ได้ ยังไม่ทราบว่างาน ${card.number} บันทึกแล้วหรือไม่ ลองใหม่ได้ ระบบไม่บันทึกซ้ำ`, retry: true, conflict: false };
  if (code === 'REVISION_CONFLICT' || code === 'ALREADY_ACCEPTED' || code === 'NOT_WAITING') {
    const now = current?.status as RequestStatus | undefined;
    const label = now === undefined ? undefined : STATUS_LABELS[now];
    const taker = (current?.assignee_display as { readonly display_name?: unknown } | undefined)?.display_name;
    const what =
      code === 'ALREADY_ACCEPTED'
        ? `งาน ${card.number} มีผู้รับแล้ว${typeof taker === 'string' ? `: ${taker}` : ''}`
        : `งาน ${card.number} มีคนเปลี่ยนก่อนคุณ${label === undefined ? '' : ` ตอนนี้ “${label}”`}`;
    const again = kind !== undefined && now !== undefined && (SHEET_STATUSES[kind] as readonly RequestStatus[]).includes(now) && typeof current?.revision === 'number' ? current.revision : undefined;
    return { text: `${what} คำสั่งของคุณจึงยังไม่ถูกบันทึก`, retry: false, conflict: true, ...(again === undefined ? {} : { revision: again }) };
  }
  const words = COMMAND_WORDS[code];
  if (words !== undefined) return { text: `${words} (งาน ${card.number} ยังไม่เปลี่ยน)`, retry: false, conflict: false };
  return { text: `บันทึกงาน ${card.number} ไม่สำเร็จ (${code})`, retry: status >= 500, conflict: false };
}

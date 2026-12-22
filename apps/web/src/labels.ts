// A09, U02 — the Thai names of menus, pages and roles (design v3; Part 2 §2–3.1).
import type { AdminSection, AppArea, RequestStatus, Role } from '@gm/domain';

export const AREA_LABELS: Readonly<Record<AppArea, string>> = {
  home: 'ภาพรวม',
  my_requests: 'คำขอของฉัน',
  repair: 'แจ้งซ่อม',
  board: 'งานของทีม',
  jobs: 'รายการงาน',
  maintenance: 'ซ่อมบำรุง',
  team: 'ติดต่อ GM',
  request_detail: 'รายละเอียดงาน',
  gm_create: 'สร้างงาน GM / เปิดแทน',
  gm_on_behalf: 'เปิดแทนผู้ขอ',
  admin: 'Admin',
};

export const ADMIN_LABELS: Readonly<Record<AdminSection, string>> = {
  locations: 'สถานที่และบริเวณ',
  qr: 'QR ของบริเวณ',
  users: 'รายชื่อพนักงานและสิทธิ์',
  calendars: 'ปฏิทินบริษัท',
  sla: 'นโยบาย SLA',
  trello: 'ทะเบียน Trello',
  content: 'เนื้อหาติดต่อทีม GM / FAQ',
  health: 'สุขภาพระบบ',
};

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  requester: 'พนักงาน',
  viewer: 'ผู้ดูภาพรวม',
  gm_staff: 'ทีม GM',
  gm_admin: 'GM Admin',
};

/** U01 (D-TP-46): the design v3 names; the badge test compares them with tokens.json. */
export const STATUS_LABELS: Readonly<Record<RequestStatus, string>> = {
  queued: 'รอรับงาน',
  in_progress: 'กำลังดำเนินการ',
  waiting: 'รอผู้อื่น',
  on_hold: 'พักไว้ (Hold)',
  completed: 'เสร็จแล้ว',
  cancelled: 'ยกเลิก',
};

/** How an SLA is shown; the clock itself is `packages/time` (M01). */
export type SlaDisplay = 'ok' | 'near' | 'over' | 'paused' | 'unset';
export const SLA_LABELS: Readonly<Record<SlaDisplay, string>> = {
  ok: 'ตามกำหนด',
  near: 'ใกล้ครบ',
  over: 'เกิน SLA',
  paused: 'พัก SLA',
  unset: 'ยังไม่กำหนด SLA',
};

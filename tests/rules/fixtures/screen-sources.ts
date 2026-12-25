// D-ACL-5/6 — where each screen loads its data under the ACL matrix, and the Storage policy. Rendered
// into docs/spec/ACL-MATRIX.md; `screen-sources.test.ts` checks that every Firestore source a screen
// uses is allowed for everyone who opens that screen, so the table cannot promise a read the Rules deny.
// Anything a screen cannot load under these rules is listed as an open question (docs/sessions/S10.md),
// not fixed by widening the Rules.
import { ACTIVE_SUBJECTS, GM_SUBJECTS, type AclOperation, type SubjectKey } from './acl-matrix';

export interface FirestoreSource {
  /** `RESOURCES[].key` in the ACL matrix. */
  readonly resource: string;
  readonly operations: readonly AclOperation[];
  readonly use: string;
  /** Only part of the screen's audience uses this source (e.g. a confidential request needs a grant). */
  readonly audience?: readonly SubjectKey[];
}

export interface ScreenDataSources {
  readonly screen: string;
  readonly audience: readonly SubjectKey[];
  readonly audienceLabel: string;
  readonly firestore: readonly FirestoreSource[];
  /** Data that only the API returns (it checks the ACL itself, Part 6 §6.5). */
  readonly api: readonly string[];
  /** Open questions in docs/sessions/S10.md: data the screen needs that it cannot load under this matrix. */
  readonly questions: readonly string[];
}

const RELATED: readonly SubjectKey[] = ['related_person', 'related_unconfirmed', 'viewer_related', 'viewer_unconfirmed'];
const NON_GM_ACTIVE: readonly SubjectKey[] = ACTIVE_SUBJECTS.filter((key) => !GM_SUBJECTS.includes(key));

export const SCREEN_SOURCES: readonly ScreenDataSources[] = [
  {
    screen: 'บอร์ดสาธารณะ /jobs (UI-08 มุมมองสรุป, U07)',
    audience: ACTIVE_SUBJECTS,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้',
    firestore: [
      { resource: 'viewer_jobs', operations: ['list'], use: 'เฉพาะงานที่เปิดชื่อได้ (D-TP-35 `title`): งานเปิดไม่เกิน 200 งานเสร็จทีละ 50 อ่านครั้งเดียว ไม่ใช่ listener; ไม่มีชื่อ PIC และ priority (D-TP-68)' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อสถานที่ในรายการและตัวกรอง' },
    ],
    api: ['TP04: จำนวนงานเปิดที่เห็นแค่จำนวน ต่อหมวด (GET /api/viewer/counts) — งานลับ/#HR & Payroll ไม่นับ'],
    questions: [],
  },
  {
    screen: 'บอร์ด GM (UI-08 มุมมองจัดการ)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'gm_request_summaries', operations: ['list'], use: 'การ์ดทุกงานรวมงานลับ/stale: listener 4 ชุด (เปิด / รอยืนยัน / ปิด 7 วัน / ยกเลิก 7 วัน) ชุดละไม่เกิน 200 + โหลดเพิ่ม; “ดูทั้งหมด” ทีละ 50 ไม่ใช่ listener (U03)' },
      { resource: 'people_picker', operations: ['list'], use: 'ช่องเลือกคนใน sheet รอผู้อื่น/เพิ่มคนในงานลับ (D-ACL-1): อ่านครั้งเดียวต่อการเปิดบอร์ด (U04)' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อสถานที่' },
      { resource: 'areas', operations: ['list'], use: 'ชื่อบริเวณ' },
      { resource: 'gm_request_details', operations: ['get'], use: 'M05: รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น ไม่ใช่ listener (ชื่อ/เบอร์ช่างอยู่ที่นี่ที่เดียว)' },
      { resource: 'gm_request_summaries', operations: ['get'], use: 'M05: สถานที่ล่าสุดของงานใน sheet เดียวกัน' },
    ],
    api: ['U03: ปฏิทินบริษัท (GET /api/gm/calendar) เพื่อแสดงวันทำการ', 'U04: รายชื่อ GM ที่ใช้งานอยู่และใครลา (GET /api/gm/members) ใน sheet มอบหมาย', 'U04: ดูก่อนยืนยันรอผู้อื่น (POST /api/requests/{id}/waiting-preview)', 'ทุก action (รับ/มอบหมาย/รอ/เสร็จ/ยกเลิก/เปิดกลับ/ติดธงลับ) เป็น command ผ่าน API', 'U06: อ่านแต่ละงานถึงไหนแล้ว (GET /api/gm/seen) สำหรับ “มีอัปเดตใหม่”'],
    questions: [],
  },
  {
    screen: 'งานซ่อมบำรุง /maintenance — ทีม GM (M03)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'gm_request_summaries', operations: ['list'], use: 'เฉพาะหมวดทรัพย์สิน & อาคาร: listener 4 ชุดแบบเดียวกับบอร์ด GM ชุดละไม่เกิน 200 + โหลดเพิ่ม' },
      { resource: 'people_picker', operations: ['list'], use: 'ช่องเลือกคนใน sheet ของคำสั่ง (เหมือนบอร์ด GM)' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อและลำดับสถานที่' },
      { resource: 'gm_request_details', operations: ['get'], use: 'M05: รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น ไม่ใช่ listener (ชื่อ/เบอร์ช่างอยู่ที่นี่ที่เดียว)' },
      { resource: 'gm_request_summaries', operations: ['get'], use: 'M05: สถานที่ล่าสุดของงานใน sheet เดียวกัน' },
    ],
    api: ['คำสั่งบนการ์ดผ่าน /api/commands; ปฏิทินบริษัท (GET /api/gm/calendar) สำหรับอายุงานเป็นวันทำการ'],
    questions: [],
  },
  {
    screen: 'ทะเบียนช่าง /maintenance/technicians และช่องเลือกช่างใน sheet รายละเอียดช่าง — ทีม GM (M06)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [{ resource: 'technicians', operations: ['list'], use: 'ทั้งทะเบียน (ไม่เกิน 200) อ่านครั้งเดียวเมื่อเปิดหน้าหรือ sheet และหลังบันทึก ไม่ใช่ listener' }],
    api: ['เพิ่ม/แก้/ปิดใช้/ลบ ผ่าน POST /api/gm/technicians'],
    questions: [],
  },
  {
    screen: 'ฟอร์มสร้างงาน GM ทับหน้าที่เปิดอยู่ — ทีม GM (U05)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'locations', operations: ['list'], use: 'เลือกสถานที่ที่เปิดใช้ อ่านครั้งเดียวเมื่อเปิดฟอร์ม' },
      { resource: 'people_picker', operations: ['list'], use: 'ช่องผู้เกี่ยวข้อง อ่านเมื่อเปิดส่วน “เพิ่มเติม” เท่านั้น' },
    ],
    api: ['รายชื่อ GM ที่ใช้งานอยู่และใครลา (GET /api/gm/members)', 'Y02: บอร์ด Trello ที่เลือกได้ (GET /api/gm/boards) ว่างเมื่อยังไม่เปิดซิงก์', 'สร้างงานผ่านคำสั่ง create_gm_task (POST /api/commands)'],
    questions: [],
  },
  {
    screen: 'งานซ่อมบำรุง /maintenance — คนนอกทีม GM (M03)',
    audience: NON_GM_ACTIVE,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้ นอกทีม GM',
    firestore: [
      { resource: 'viewer_jobs', operations: ['list'], use: 'งานเปิดของหมวดทรัพย์สิน & อาคารที่เปิดชื่อได้ ทีละ 50 อ่านครั้งเดียว ไม่ใช่ listener' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อและลำดับสถานที่' },
    ],
    api: ['จำนวนงานเปิดที่เห็นแค่จำนวนของหมวดนี้ (GET /api/viewer/counts) — งานลับไม่อยู่ในรายการและไม่นับ'],
    questions: [],
  },
  {
    screen: 'หน้าแรกของคนนอกทีม GM (U07)',
    audience: NON_GM_ACTIVE,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้ นอกทีม GM',
    firestore: [
      { resource: 'viewer_jobs', operations: ['list'], use: 'งานเปิดที่เปิดชื่อได้ (ไม่เกิน 200) ใช้นับตามสถานที่/หมวดและค้นหา + 5 งานที่อัปเดตล่าสุด อ่านครั้งเดียว ไม่ใช่ listener' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อและลำดับสถานที่' },
    ],
    api: ['จำนวนงานเปิดที่เห็นแค่จำนวน ต่อหมวด (GET /api/viewer/counts) — งานลับ/#HR & Payroll ไม่อยู่ในตัวเลขใด'],
    questions: [],
  },
  {
    screen: 'ภาพรวม / — งาน และทีม GM ตอนนี้ (UI-02, U08)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'gm_request_summaries', operations: ['list'], use: 'listener 4 ชุดเดียวกับบอร์ด GM ตัวเลขทุกกล่องนับจากการ์ดชุดนี้จึงตรงกับบอร์ด' },
      { resource: 'gm_profiles', operations: ['list'], use: 'listener: สถานะที่อยู่ วันลา และงานที่ปักของ GM (ไม่เกิน 200)' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อสถานที่' },
      { resource: 'people_picker', operations: ['list'], use: 'ช่องเลือกคนใน sheet ของคำสั่ง (เหมือนบอร์ด GM)' },
      { resource: 'gm_request_details', operations: ['get'], use: 'รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น' },
    ],
    api: ['ชื่อ GM ที่ใช้งานอยู่ (GET /api/gm/members) และปฏิทินบริษัท (GET /api/gm/calendar)', 'เปลี่ยนสถานะที่อยู่/วันลา/งานที่ปัก ของตัวเองเท่านั้น (POST /api/gm/profile)', 'คำสั่งบนการ์ดผ่าน /api/commands'],
    questions: [],
  },
  {
    screen: 'ติดต่อทีม GM /team (UI-09, U08)',
    audience: ACTIVE_SUBJECTS,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้',
    firestore: [{ resource: 'content_pages', operations: ['get'], use: 'content_pages/team: หน้าที่ ช่องทางติดต่อ ลิงก์ และ FAQ ที่ GM Admin พิมพ์เอง อ่านครั้งเดียว' }],
    api: [],
    questions: [],
  },
  {
    screen: 'จัดการเนื้อหา /admin/content (UI-12 §13.5, U08)',
    audience: ['gm_admin'],
    audienceLabel: 'GM Admin',
    firestore: [{ resource: 'content_pages', operations: ['get'], use: 'content_pages/contact (ก่อนเข้าสู่ระบบ) และ content_pages/team (หลังเข้าสู่ระบบ) แยกคนละเอกสาร' }],
    api: ['บันทึกผ่าน POST /api/admin/commands (save_prelogin_contacts, save_team_page)'],
    questions: [],
  },
  {
    screen: 'หน้าแรก — แถบ “มี X งานรอคุณยืนยัน” (UI-02) — ยังไม่ทำจนกว่าจะมีหน้าคำขอของฉัน (FU-84)',
    audience: NON_GM_ACTIVE,
    audienceLabel: 'ผู้ขอ (ทุกบัญชีที่ใช้งานได้)',
    firestore: [],
    api: ['จำนวนงานที่ requester_id = ฉัน, status = completed และยังไม่มี closed_at (Part 2 Addendum) จาก endpoint ส่วนบุคคลเดียวกับคำขอของฉัน (D-S10-2)'],
    questions: [],
  },
  {
    screen: 'คำขอของฉัน — แท็บที่ฉันขอ (UI-06)',
    audience: ACTIVE_SUBJECTS,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้',
    firestore: [{ resource: 'user_state.own', operations: ['list'], use: 'รายการงานของฉัน (relation type) และ last_seen_activity_seq สำหรับจุด “มีอัปเดตใหม่”' }],
    api: ['สรุปการ์ดของแต่ละงาน (สถานะ ผู้รับผิดชอบ รอใคร กำหนดยืนยัน) — API ตรวจ ACL ปัจจุบันก่อนคืน (§6.4 แถว user_state)'],
    questions: [],
  },
  {
    screen: 'คำขอของฉัน — แท็บเกี่ยวข้องกับฉัน รวมงานที่ติดตาม (UI-06)',
    audience: ACTIVE_SUBJECTS,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้',
    firestore: [
      { resource: 'user_state.own', operations: ['list'], use: 'งานที่ฉันเป็น related หรือ watcher (relation type)' },
    ],
    api: [
      'งานที่ติดตาม: “ติดตามอยู่ — ดูข้อมูลสรุป” จาก GET /api/me/requests (TP04: request_summaries เป็นของ GM แล้ว; หน้านี้อยู่หลังสวิตช์ฟอร์มแจ้งซ่อม, D-TP-18)',
      'สรุปการ์ดของงานที่ฉันเป็น related — API ตรวจ ACL ปัจจุบัน (งานลับเฉพาะเมื่อได้รับการยืนยัน, D-ACL-2)',
    ],
    questions: [],
  },
  {
    screen: 'รายละเอียดงาน /requests/{id} — ทีม GM (UI-07, U06)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'gm_request_summaries', operations: ['get'], use: 'listener ของงานเดียวที่เปิดอยู่: สถานะ ผู้รับผิดชอบ SLA และ revision ที่คำสั่งใช้' },
      { resource: 'gm_request_details', operations: ['get'], use: 'รายละเอียดช่างของงาน #ซ่อมบำรุง (รวมงานที่จบแล้ว) อ่านเมื่อเปิดหน้าและเมื่องานเปลี่ยน ไม่ใช่ listener' },
      { resource: 'technicians', operations: ['get'], use: 'ช่างในทะเบียนที่งานนี้เลือกไว้ คนเดียว' },
      { resource: 'locations', operations: ['list'], use: 'ชื่อสถานที่ใน sheet มอบหมาย' },
      { resource: 'people_picker', operations: ['list'], use: 'ช่องเลือกคนใน sheet รอผู้อื่น/เปลี่ยนฝ่ายที่รอ' },
    ],
    api: [
      'ทั้งหน้า (GET /api/requests/{id}/page): รายละเอียด คอมเมนต์ ประวัติรวม gm_history ช่วงรอ ช่วงพัก ผลการแจ้ง Slack',
      'อ่านถึงไหนแล้ว (POST /api/requests/{id}/gm-seen, GET /api/gm/seen) สำหรับ “มีอัปเดตใหม่” บนบอร์ด',
      'ทุกคำสั่งและคอมเมนต์ผ่าน /api/commands',
    ],
    questions: [],
  },
  {
    screen: 'รายละเอียดงาน /requests/{id} — ผู้ขอ ผู้เกี่ยวข้อง และฝ่ายที่ถูกรอ (UI-07, U06)',
    audience: ['requester', ...RELATED, 'waiting_party'],
    audienceLabel: 'ผู้ขอของงาน / related ทุก role / ผู้รับแจ้งของช่วงรอปัจจุบัน',
    firestore: [],
    api: [
      'ทั้งหน้า (GET /api/requests/{id}/page) — API ตรวจ parent ACL ทุกครั้ง งานลับเฉพาะคนที่ GM ยืนยัน (D-ACL-2); ไม่มีข้อมูลเฉพาะทีม GM และไม่มี ID ของคน',
      'อ่านถึงไหนแล้ว (POST /api/requests/{id}/seen)',
      'คอมเมนต์ / ฝั่งฉันเรียบร้อยแล้ว / ยืนยัน / ยังไม่เรียบร้อย เป็น command',
    ],
    questions: [],
  },
  {
    screen: 'รายละเอียดงาน /requests/{id} — คนอื่น (UI-07 มุมมอง summary-only, U06)',
    audience: NON_GM_ACTIVE,
    audienceLabel: 'ทุกบัญชีที่ใช้งานได้ นอกทีม GM ที่ไม่มีสิทธิ์อ่านรายละเอียด',
    firestore: [],
    api: ['GET /api/requests/{id}/page: เฉพาะงานที่เปิดชื่อได้ (viewer_jobs, D-TP-35) ได้ข้อมูลสรุป; งานอื่นตอบเหมือนไม่มีงานนั้น', 'watcher ของงานที่ไม่เปิดชื่อ: ยังไม่มีมุมมองสรุป (FU-63; หลังสวิตช์ฟอร์มแจ้งซ่อม)'],
    questions: [],
  },
  {
    screen: 'ต่ออายุ (Infrastructure R4)',
    audience: GM_SUBJECTS,
    audienceLabel: 'GM Staff / GM Admin',
    firestore: [
      { resource: 'renewal_items', operations: ['list'], use: 'รายการ active เรียงตาม expires_on (§6.11)' },
      { resource: 'renewal_items.cycles', operations: ['list'], use: 'รอบต่ออายุของรายการ' },
      { resource: 'gm_request_summaries', operations: ['get'], use: 'สถานะงานต่ออายุที่เปิดแล้ว' },
    ],
    api: ['เพิ่ม/แก้/ปิดรอบ/archive/import เป็น command'],
    questions: [],
  },
  {
    screen: 'Dashboard / Scorecard / CSV (UI-11, ด่าน B)',
    audience: [...GM_SUBJECTS, 'viewer', 'viewer_related', 'viewer_unconfirmed'],
    audienceLabel: 'GM (full scope) และ Viewer (public scope)',
    firestore: [],
    api: ['aggregate ตาม scope + visibility_epoch — client ไม่อ่าน dashboard_public / dashboard_gm / scorecards ตรง (§6.4)'],
    questions: [],
  },
];

/** D-ACL-5: Storage objects (Part 6 §6.10). Firebase Storage Rules deny every client, every role. */
export const STORAGE_SAMPLE_PATHS: readonly string[] = [
  'requests/req-acl-general/attachments/att-acl-1.jpg',
  'requests/req-acl-secret/attachments/att-acl-2.jpg',
  'pending/uid-requester/upload-1.jpg',
  'contributions/req-acl-general/acl.watcher@tdfb.co/photo-1.jpg',
  'renewals/ri-1/document.pdf',
  'unknown/path.bin',
];

export const STORAGE_POLICY: readonly string[] = [
  'client อ่าน เขียน list หรือลบ object ใน Storage ผ่าน Firebase SDK ไม่ได้ทุก role (`infra/storage.rules` ปฏิเสธทั้งหมด) — ทดสอบใน Rules tests ทุก subject × ตัวอย่าง path',
  'bucket เป็น private และ uniform bucket-level access ไม่มี public ACL และไม่ใช้ Firebase download-token URL อายุยาว (§6.10)',
  'ดูรูป/ไฟล์: API ตรวจ ACL ปัจจุบันของงาน (หรือ contribution ของตัวเองสำหรับ watcher) ทุกครั้งที่ขอลิงก์ แล้วออก **signed URL แบบ GET เฉพาะ object นั้น อายุสั้น 5 นาที** (Part 6 §6.10, D-S10-3) เป็น bearer จนหมดอายุ จึงมี revoke window ไม่เกินอายุลิงก์; หน้าเว็บขอ URL ใหม่เองเมื่อหมดอายุ; ห้าม log URL; response เป็น private, no-store',
  'อัปโหลด: browser ส่งไฟล์ตรงไป Storage ไม่ผ่าน API ทั้งไฟล์ ด้วย **signed URL แบบ PUT เฉพาะ object อายุ 15 นาที** (D-S10-3: รูปย่อแล้วไฟล์เล็ก เผื่อเน็ตช้าที่คลังและโรงงาน) ที่ API ออกให้หลังตรวจสิทธิ์ ผูก actor + request/contribution จำกัดขนาด/ชนิด เป็นสถานะ pending',
  'pending ไม่เปิดให้ผู้อื่น; server finalize ตรวจขนาดจริงและ decode ภาพก่อนเปิดอ่าน; orphan ลบหลัง 24 ชม. ผ่าน cleanup เดิม; เดา path ไม่ได้สิทธิ์',
  'ไม่ persistent-cache รูปหรือรายละเอียดลับใน PWA',
  'ทดสอบ upload/finalize/signed URL กับ path ของคนอื่นใน S12 (API/Storage authorization emulator)',
];

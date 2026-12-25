// M05 (D-TP-51/54/58) — the details of a repair job (#ซ่อมบำรุง): what kind of repair, what is wrong and
// where, and the technician. All optional. GM only: a technician's name and phone are personal data and
// never leave the GM documents — no summary for others, message, Trello comment, history or log.
// The kind is chosen from a list here, not from Trello labels; the SLA stays at the topic (D-TP-20).
import { OPEN_STATUSES, reject, requireGmActor, requireStatus, requireWritable, type RequestStatus } from './command-guards';
import { typedContactPurgeAt, type Instant } from '@gm/time';
import type { Actor } from './request-creation';
import { MAINTENANCE_SYMPTOMS, OTHER_SYMPTOM_KEY, type MaintenanceSymptom } from './maintenance-catalog';
import type { TopicCode } from './trello-taxonomy';

export const REPAIR_TOPIC = 'asset_maintenance' satisfies TopicCode;

/** D-TP-54: the repair form's list plus four, “อื่นๆ” (typed) last. */
export const REPAIR_TYPES: readonly MaintenanceSymptom[] = [
  ...MAINTENANCE_SYMPTOMS.filter(({ key }) => key !== OTHER_SYMPTOM_KEY),
  { key: 'water_pump', label: 'ปั๊มน้ำ' },
  { key: 'plumbing', label: 'ประปา/ท่อรั่ว' },
  { key: 'door_lock', label: 'ประตู/กุญแจ' },
  { key: 'roof_leak', label: 'หลังคา/รั่วซึม' },
  { key: OTHER_SYMPTOM_KEY, label: 'อื่นๆ' },
];

export interface RepairDetails {
  readonly type?: string | undefined;
  /** Typed by the GM; only with “อื่นๆ”. */
  readonly typeText?: string | undefined;
  readonly symptom?: string | undefined;
  readonly spot?: string | undefined;
  /** M06: a technician of the register (`technicians/{id}`); their name and phone are only there. */
  readonly technicianId?: string | undefined;
  /** Typed for this job alone, never together with `technicianId`; taken out 90 days after the job ended. */
  readonly technicianName?: string | undefined;
  readonly technicianPhone?: string | undefined;
}
export type RepairField = keyof RepairDetails;

export const REPAIR_FIELD_LIMITS = { type: 40, typeText: 60, symptom: 500, spot: 200, technicianId: 128, technicianName: 100, technicianPhone: 40 } as const satisfies Readonly<Record<RepairField, number>>;
const FIELDS = Object.keys(REPAIR_FIELD_LIMITS) as readonly RepairField[];

/** “แอร์”, or what was typed for “อื่นๆ”. */
export function repairTypeLabel(details: Pick<RepairDetails, 'type' | 'typeText'>): string | undefined {
  if (details.type === OTHER_SYMPTOM_KEY && details.typeText !== undefined) return details.typeText;
  return REPAIR_TYPES.find(({ key }) => key === details.type)?.label;
}

/** Enough digits to call, nothing that is not part of a phone number; “ต่อ 12” is. */
export function isPhoneText(text: string): boolean {
  return /^[\d+()\-.,/# ]+(?:(?:ต่อ|ext\.?)[\d ,]+)?$/iu.test(text) && (text.match(/\d/g)?.length ?? 0) >= 3;
}

/** Trimmed, empty ones left out; refused rather than cut. */
export function cleanRepairDetails(input: RepairDetails): RepairDetails {
  const kept = Object.fromEntries(FIELDS.map((field) => [field, input[field]?.trim()] as const).filter(([, value]) => value !== undefined && value !== '')) as RepairDetails;
  const long = FIELDS.find((field) => (kept[field]?.length ?? 0) > REPAIR_FIELD_LIMITS[field]);
  if (long !== undefined) reject('REPAIR_DETAIL_TOO_LONG', `${long} is longer than ${REPAIR_FIELD_LIMITS[long]} characters`);
  if (kept.type !== undefined && !REPAIR_TYPES.some(({ key }) => key === kept.type)) reject('REPAIR_TYPE_UNKNOWN', 'Not one of the kinds of repair');
  if (kept.typeText !== undefined && kept.type !== OTHER_SYMPTOM_KEY) reject('REPAIR_TYPE_TEXT_UNEXPECTED', 'A typed kind goes with “other” only');
  if (kept.technicianPhone !== undefined && !isPhoneText(kept.technicianPhone)) reject('PHONE_INVALID', 'This is not a phone number');
  if (kept.technicianId !== undefined && (kept.technicianName ?? kept.technicianPhone) !== undefined) reject('TECHNICIAN_TWICE', 'A technician of the register is not typed as well');
  return kept;
}

/** Q-TP-17: when the name and phone typed into this job go; undefined = none typed, or the job has not ended. */
export function typedTechnicianPurgeAt(job: { readonly status: RequestStatus; readonly closedAt?: Instant | undefined; readonly cancelledAt?: Instant | undefined; readonly details?: RepairDetails | undefined }): Instant | undefined {
  if ((job.details?.technicianName ?? job.details?.technicianPhone) === undefined) return undefined;
  const endedAt = job.status === 'cancelled' ? job.cancelledAt : job.closedAt;
  return endedAt === undefined ? undefined : typedContactPurgeAt(endedAt);
}

export function withoutTypedTechnician(details: RepairDetails): RepairDetails {
  const { technicianName: _name, technicianPhone: _phone, ...kept } = details;
  return kept;
}

/**
 * A GM saves the details as they should be, with the place of the job (none = ส่วนกลาง). Not GM progress, so
 * the stale clock does not move (like the labels, PRD §6.4). `changed` names fields, never their values.
 */
export function setRepairDetails(
  job: { readonly source: 'web' | 'trello'; readonly status: RequestStatus; readonly topic?: TopicCode | undefined; readonly details?: RepairDetails | undefined; readonly locationId?: string | undefined },
  command: { readonly actor: Actor; readonly details: RepairDetails; readonly locationId?: string | undefined },
): { readonly details: RepairDetails; readonly changed: readonly RepairField[]; readonly locationChanged: boolean } {
  requireWritable(job);
  requireGmActor(command.actor);
  requireStatus(job, OPEN_STATUSES, 'set repair details');
  if (job.topic !== REPAIR_TOPIC) reject('NOT_A_REPAIR_JOB', 'Only a #ซ่อมบำรุง job has repair details');
  const details = cleanRepairDetails(command.details);
  const changed = FIELDS.filter((field) => details[field] !== job.details?.[field]);
  const locationChanged = command.locationId !== job.locationId;
  if (changed.length === 0 && !locationChanged) reject('REPAIR_DETAILS_UNCHANGED', 'The details are already these');
  return { details, changed, locationChanged };
}

/** “รอรายละเอียดช่าง”: an open repair job nobody has written any of the details of. The place alone is not one. */
export function awaitsRepairDetails(job: { readonly status: RequestStatus; readonly topic?: TopicCode | undefined; readonly hasRepairDetails: boolean }): boolean {
  return !job.hasRepairDetails && job.topic === REPAIR_TOPIC && (OPEN_STATUSES as readonly RequestStatus[]).includes(job.status);
}

/** Words in a title that say which kind it is; the first match wins, so the more exact come first. */
const TITLE_WORDS: readonly (readonly [string, readonly string[]])[] = [
  ['air_purifier', ['เครื่องฟอก']],
  ['roof_leak', ['หลังคา', 'กันสาด', 'รั่วซึม', 'น้ำซึม', 'ฝ้ารั่ว']],
  ['water_pump', ['ปั๊ม', 'ปั้ม']],
  ['electrical_panel', ['ตู้ไฟ', 'เบรกเกอร์', 'เบรคเกอร์']],
  ['power_outage', ['ไฟดับ', 'ไฟตก']],
  ['light_bulb', ['หลอดไฟ', 'โคมไฟ']],
  ['cctv', ['กล้อง', 'cctv']],
  ['internet', ['อินเทอร์เน็ต', 'อินเตอร์เน็ต', 'wi-fi', 'wifi', 'ไวไฟ', 'เน็ตล่ม']],
  ['printer', ['ปริ้น', 'printer', 'เครื่องพิมพ์']],
  ['elevator', ['ลิฟ']],
  ['sink', ['ซิงค์', 'ซิ้งค์', 'อ่างล้าง']],
  ['plumbing', ['ประปา', 'ท่อ', 'ก๊อก', 'น้ำรั่ว']],
  ['restroom', ['ห้องน้ำ', 'ชักโครก', 'ส้วม']],
  ['door_lock', ['ประตู', 'กุญแจ', 'ลูกบิด']],
  ['aircon', ['แอร์', 'เครื่องปรับอากาศ']],
  ['shelf', ['shelf', 'ชั้นวาง']],
  ['desk', ['โต๊ะ']],
];

/** D-TP-54: a kind to offer from the title; the GM takes it or not. */
export function suggestRepairType(title: string): string | undefined {
  // “แอร์” also begins “แอร์พอร์ต”, and “ท่อ” begins “ท่อน”.
  const words = title.toLowerCase().replaceAll(/แอร์พอร์ต|ท่อน(?!้)/g, ' ');
  return TITLE_WORDS.find(([, list]) => list.some((word) => words.includes(word)))?.[0];
}

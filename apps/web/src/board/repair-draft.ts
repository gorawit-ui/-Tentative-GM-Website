// M05 (D-TP-58) — the form of a repair job's details, without the screen: what is typed, what is wrong with
// it, what is sent, and how it goes together with what another GM saved meanwhile.
import { repairDetailsDocument } from '@gm/contracts';
import { OTHER_SYMPTOM_KEY, REPAIR_FIELD_LIMITS, cleanRepairDetails, isPhoneText, type RepairDetails, type RepairField } from '@gm/domain';
import { PHONE_HINT } from '../components/phone';
import { mergeDraft } from './merge-draft';

export type RepairDraftField = RepairField | 'locationId';
/** Every field as text; '' = none. */
export type RepairDraft = Readonly<Record<RepairDraftField, string>>;

export const REPAIR_DRAFT_FIELDS: readonly RepairDraftField[] = ['type', 'typeText', 'symptom', 'spot', 'locationId', 'technicianId', 'technicianName', 'technicianPhone'];
const TECHNICIAN_FIELDS: readonly RepairDraftField[] = ['technicianId', 'technicianName', 'technicianPhone'];
export const REPAIR_FIELD_LABELS: Readonly<Record<RepairDraftField, string>> = {
  type: 'ประเภทงานซ่อม',
  typeText: 'ระบุประเภท',
  symptom: 'อาการ',
  spot: 'จุดที่เสีย',
  locationId: 'สถานที่',
  technicianId: 'ช่าง',
  technicianName: 'ชื่อช่าง',
  technicianPhone: 'เบอร์ช่าง',
};

export function repairDraftOf(details: RepairDetails, locationId: string | undefined): RepairDraft {
  const all = { ...details, locationId };
  return Object.fromEntries(REPAIR_DRAFT_FIELDS.map((field) => [field, all[field] ?? ''])) as Record<RepairDraftField, string>;
}

/** As it is compared and sent: trimmed; typed text only with “อื่นๆ”, a typed name and phone only without one of the register. */
function cleaned(draft: RepairDraft): RepairDraft {
  const trimmed = Object.fromEntries(REPAIR_DRAFT_FIELDS.map((field) => [field, draft[field].trim()])) as Record<RepairDraftField, string>;
  return { ...trimmed, ...(trimmed.type === OTHER_SYMPTOM_KEY ? {} : { typeText: '' }), ...(trimmed.technicianId === '' ? {} : { technicianName: '', technicianPhone: '' }) };
}

export const sameDraft = (a: RepairDraft, b: RepairDraft): boolean => {
  const [left, right] = [cleaned(a), cleaned(b)];
  return REPAIR_DRAFT_FIELDS.every((field) => left[field] === right[field]);
};

export function repairErrors(draft: RepairDraft): Readonly<Partial<Record<RepairDraftField, string>>> {
  const { locationId: _place, ...details } = cleaned(draft);
  const long = Object.entries(REPAIR_FIELD_LIMITS).flatMap(([field, limit]) => (details[field as RepairField].length > limit ? [[field, `ยาวเกิน ${limit} ตัวอักษร`]] : []));
  const phone = details.technicianPhone !== '' && !isPhoneText(details.technicianPhone) ? { technicianPhone: PHONE_HINT } : {};
  return { ...phone, ...Object.fromEntries(long) };
}

/** The fields of `set_repair_details`; the caller has checked `repairErrors`. */
export function repairPayload(draft: RepairDraft): Readonly<Record<string, unknown>> {
  const { locationId, ...details } = cleaned(draft);
  return { ...repairDetailsDocument(cleanRepairDetails(details)), ...(locationId === '' ? {} : { location_id: locationId }) };
}

/** The kind and its typed text are one answer; so is the technician: one GM's name never goes with another's number. */
export const mergeRepairDraft = (base: RepairDraft, mine: RepairDraft, latest: RepairDraft) =>
  mergeDraft<RepairDraftField>({ base, mine, latest }, REPAIR_DRAFT_FIELDS, [['type', 'typeText'], TECHNICIAN_FIELDS]);

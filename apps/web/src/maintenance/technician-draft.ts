// M06 (Q-TP-17) — the form of one technician without the screen: what is typed, what is wrong with it, what is
// sent, how it goes together with what another GM saved meanwhile, and why a change was not saved.
import { technicianFields } from '@gm/contracts';
import { REPAIR_TYPES, TECHNICIAN_FIELD_LIMITS, cleanTechnician, isPhoneText, isWebLink, type StoredTechnician, type TechnicianDetails, type TechnicianTextField } from '@gm/domain';
import { ApiCallError } from '../api-error';
import { mergeDraft, type Draft } from '../board/merge-draft';
import { PHONE_HINT } from '../components/phone';

export type TechnicianDraftField = TechnicianTextField | 'types';
/** Every field as text, '' = none; `types`: the keys in the list's order, with commas. */
export type TechnicianDraft = Draft<TechnicianDraftField>;

export const TECHNICIAN_FIELD_LABELS: Readonly<Record<TechnicianDraftField, string>> = {
  name: 'ชื่อช่างหรือร้าน',
  types: 'ประเภทงานที่ทำได้',
  phone: 'เบอร์โทร',
  line: 'LINE',
  note: 'หมายเหตุ',
  contactName: 'ชื่อผู้ติดต่อ',
  facebook: 'Facebook',
  link: 'ลิงก์',
  address: 'ที่อยู่',
};
const FIELDS = Object.keys(TECHNICIAN_FIELD_LABELS) as readonly TechnicianDraftField[];
const TEXT_FIELDS = Object.keys(TECHNICIAN_FIELD_LIMITS) as readonly TechnicianTextField[];

const typeKeys = (types: string): readonly string[] => types.split(',').filter((key) => key !== '');
export const hasType = (draft: TechnicianDraft, key: string): boolean => typeKeys(draft.types).includes(key);
export function withType(draft: TechnicianDraft, key: string, on: boolean): TechnicianDraft {
  const chosen = new Set(typeKeys(draft.types));
  if (on) chosen.add(key);
  else chosen.delete(key);
  return { ...draft, types: REPAIR_TYPES.map((type) => type.key).filter((type) => chosen.has(type)).join(',') };
}

export function technicianDraftOf(stored: Partial<TechnicianDetails>): TechnicianDraft {
  return Object.fromEntries(FIELDS.map((field) => [field, field === 'types' ? (stored.types ?? []).join(',') : (stored[field] ?? '')])) as Record<TechnicianDraftField, string>;
}

export const sameTechnician = (a: TechnicianDraft, b: TechnicianDraft): boolean => FIELDS.every((field) => a[field].trim() === b[field].trim());

export function technicianErrors(draft: TechnicianDraft): Readonly<Partial<Record<TechnicianDraftField, string>>> {
  const text = (field: TechnicianTextField) => draft[field].trim();
  return {
    ...(text('name') === '' ? { name: 'ใส่ชื่อช่างหรือชื่อร้าน' } : {}),
    ...(text('phone') !== '' && !isPhoneText(text('phone')) ? { phone: PHONE_HINT } : {}),
    ...(text('link') !== '' && !isWebLink(text('link')) ? { link: 'ใส่ลิงก์เต็มที่ขึ้นต้นด้วย https:// หรือ http://' } : {}),
    ...Object.fromEntries(TEXT_FIELDS.flatMap((field) => (text(field).length > TECHNICIAN_FIELD_LIMITS[field] ? [[field, `ยาวเกิน ${TECHNICIAN_FIELD_LIMITS[field]} ตัวอักษร`]] : []))),
  };
}

/** The fields of `save_technician`; the caller has checked `technicianErrors`. */
export const technicianPayload = (draft: TechnicianDraft): Readonly<Record<string, unknown>> => ({ ...technicianFields(cleanTechnician({ ...draft, types: typeKeys(draft.types) })) });

/** The fields of the command that say which one, as it was read. */
export const targetOf = ({ id, revision }: StoredTechnician) => ({ technician_id: id, expected_revision: revision });

export const mergeTechnicianDraft = (base: TechnicianDraft, mine: TechnicianDraft, latest: TechnicianDraft) => mergeDraft({ base, mine, latest }, FIELDS);

/** What a field says, for a person. */
export const fieldText = (field: TechnicianDraftField, value: string): string =>
  value === '' ? 'ว่าง' : field === 'types' ? typeLabels(typeKeys(value)).join(', ') : value;

export const typeLabels = (types: readonly string[]): readonly string[] => REPAIR_TYPES.filter(({ key }) => types.includes(key)).map(({ label }) => label);

export interface TechnicianFailure {
  readonly text: string;
  /** `changed`: another GM saved first; `gone`: deleted. */
  readonly kind: 'changed' | 'gone' | 'other';
}

const WORDS: Readonly<Record<string, string>> = {
  NETWORK: 'เชื่อมต่อไม่ได้ ยังไม่ทราบว่าบันทึกแล้วหรือไม่ ลองใหม่ได้ ระบบไม่บันทึกซ้ำ',
  TECHNICIAN_EXISTS: 'มีช่างชื่อและเบอร์นี้ในทะเบียนแล้ว (อาจปิดใช้อยู่)',
  TECHNICIAN_CHANGED: 'GM อีกคนเพิ่งแก้ข้อมูลช่างคนนี้ จึงยังไม่ได้บันทึก',
  TECHNICIAN_NOT_FOUND: 'ช่างคนนี้ถูกลบออกจากทะเบียนแล้ว',
  TECHNICIANS_FULL: 'ทะเบียนเต็มแล้ว (200 รายการ) ลบช่างที่ไม่ใช้ก่อนเพิ่มใหม่',
  GM_ONLY: 'บัญชีนี้ไม่มีสิทธิ์ GM แล้ว',
};

export function technicianFailure(error: unknown): TechnicianFailure {
  const code = error instanceof ApiCallError ? error.code : 'INTERNAL';
  return { text: WORDS[code] ?? `บันทึกไม่สำเร็จ (${code}) ลองใหม่อีกครั้ง`, kind: code === 'TECHNICIAN_CHANGED' ? 'changed' : code === 'TECHNICIAN_NOT_FOUND' ? 'gone' : 'other' };
}

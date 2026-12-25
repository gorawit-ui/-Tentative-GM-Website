// U08 (UI-12 §13.5) — the words and the drafts of the content forms. What is allowed is in @gm/contracts, the same for
// the API. Pure.
import { CONTENT_LISTS, contentEntryOf, contentProblem, fieldRulesOf, type ContentList, type ContentProblem } from '@gm/contracts';

/** One entry as typed: every field of its list, empty text where nothing is. */
export interface DraftEntry {
  readonly key: number;
  readonly values: Readonly<Record<string, string>>;
}

export const LIST_WORDS: Readonly<Record<ContentList, { readonly title: string; readonly one: string }>> = {
  prelogin_contacts: { title: 'ช่องทางติดต่อ', one: 'ช่องทาง' },
  duties: { title: 'ทีม GM ดูแลเรื่องอะไร', one: 'เรื่อง' },
  contacts: { title: 'ช่องทางติดต่อ', one: 'ช่องทาง' },
  links: { title: 'ลิงก์ที่ใช้บ่อย', one: 'ลิงก์' },
  faq: { title: 'คำถามที่พบบ่อย', one: 'คำถาม' },
};

export const FIELD_WORDS: Readonly<Record<string, string>> = {
  label: 'ชื่อที่แสดง',
  contact_name: 'ชื่อผู้ติดต่อ',
  phone: 'เบอร์โทร',
  detail: 'รายละเอียด',
  url: 'ลิงก์ (ขึ้นต้นด้วย https:// หรือ tel:)',
  title: 'เรื่อง',
  question: 'คำถาม',
  answer: 'คำตอบ',
};

export const problemText = (problem: ContentProblem, max: number): string =>
  ({ required: 'กรอกช่องนี้ก่อนบันทึก', too_long: `ยาวเกิน ${max} ตัวอักษร`, not_phone: 'กรอกเฉพาะตัวเลข เว้นวรรค ขีด หรือ + นำหน้า', not_link: 'ลิงก์ต้องขึ้นต้นด้วย https:// หรือ tel:' })[problem];

/** A stored list for the form: also an entry that breaks the rules, so that it is mended and not lost. */
export function draftOf(list: ContentList, stored: unknown, newKey: () => number): readonly DraftEntry[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item))
    .slice(0, CONTENT_LISTS[list].max)
    .map((item) => ({ key: newKey(), values: { ...blankValues(list), ...contentEntryOf(list, item) } }));
}

export const blankValues = (list: ContentList): Readonly<Record<string, string>> => Object.fromEntries(fieldRulesOf(list).map(([field]) => [field, '']));

const isBlank = (entry: DraftEntry) => Object.values(entry.values).every((text) => text.trim() === '');

/** An entry with nothing in it is not saved and is no mistake. */
export const problemsOf = (list: ContentList, entry: DraftEntry): Readonly<Record<string, ContentProblem>> =>
  isBlank(entry) ? {} : Object.fromEntries(fieldRulesOf(list).flatMap(([field, rule]) => {
    const problem = contentProblem(rule, entry.values[field] ?? '');
    return problem === undefined ? [] : [[field, problem]];
  }));

export const payloadOf = (list: ContentList, entries: readonly DraftEntry[]) => entries.filter((entry) => !isBlank(entry)).map((entry) => contentEntryOf(list, entry.values));

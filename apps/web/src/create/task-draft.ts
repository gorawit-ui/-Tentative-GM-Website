// U05 (D-TP-61) — what a GM typed for a new job, what is still missing, who will see it, and the command. Pure:
// the API decides everything again. “ลับไหม” has no answer until the GM gives one (D-S04-3).
import { DEFAULT_PRIORITY, GM_CATEGORY_KEYS, TOPICS, publicDisclosure, type GmCategory, type Priority, type TopicCode } from '@gm/domain';
import type { GmBoardsView } from '@gm/contracts';
import { ApiCallError } from '../api-error';
import { COMMAND_WORDS } from '../board/actions';
import type { PickerPerson } from '../board/firestore-source';

/** The three C6 answers, and “something else that is confidential” with the GM's own reason (D-S05-6). */
export const SECRECY = ['general', 'contract', 'personnel', 'other'] as const;
export type Secrecy = (typeof SECRECY)[number];
export const SECRECY_LABELS: Readonly<Record<Secrecy, string>> = {
  general: 'ไม่ลับ',
  contract: 'ลับ: สัญญา',
  personnel: 'ลับ: เรื่องบุคคล',
  other: 'ลับ: เรื่องอื่น',
};

export interface TaskDraft {
  readonly title: string;
  readonly category: GmCategory | '';
  readonly topic: TopicCode | '';
  readonly priority: Priority;
  readonly locationId: string;
  /** Empty: whoever creates it. */
  readonly assigneeId: string;
  readonly handlerId: string;
  readonly secrecy: Secrecy | '';
  readonly secretNote: string;
  readonly description: string;
  readonly related: readonly PickerPerson[];
  /** The related people a confidential job was opened to (C3); another choice asks again. */
  readonly grantedTo: string | undefined;
  /** Y02 (D-TP-30): the board chosen for its Trello card; empty: the owner's own. */
  readonly boardId: string;
}

export type TaskBoards = GmBoardsView['items'];

export const emptyTask = (category: GmCategory | '' = ''): TaskDraft => ({
  title: '',
  category,
  topic: '',
  priority: DEFAULT_PRIORITY,
  locationId: '',
  assigneeId: '',
  handlerId: '',
  secrecy: '',
  secretNote: '',
  description: '',
  related: [],
  grantedTo: undefined,
  boardId: '',
});

const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];

/** The topics to choose from, by category: of the chosen one, or all of them (choosing one chooses its category). */
export function topicGroups(category: GmCategory | ''): readonly { readonly category: GmCategory; readonly topics: readonly TopicCode[] }[] {
  return GM_CATEGORY_KEYS.filter((key) => category === '' || key === category)
    .map((key) => ({ category: key, topics: TOPIC_CODES.filter((code) => TOPICS[code].category === key) }))
    .filter((group) => group.topics.length > 0);
}

/** A topic always belongs to its category: another category drops it. */
export const withCategory = (draft: TaskDraft, category: GmCategory | ''): TaskDraft => ({
  ...draft,
  category,
  topic: draft.topic !== '' && TOPICS[draft.topic].category === category ? draft.topic : '',
});

export const withTopic = (draft: TaskDraft, topic: TopicCode | ''): TaskDraft => ({ ...draft, topic, ...(topic === '' ? {} : { category: TOPICS[topic].category }) });

/** Nobody is both the owner and the second person; `me` stands for no choice. */
export const withOwner = (draft: TaskDraft, assigneeId: string, me: string): TaskDraft => {
  const owner = assigneeId === me ? '' : assigneeId;
  return { ...draft, assigneeId: owner, handlerId: draft.handlerId === (owner === '' ? me : owner) ? '' : draft.handlerId };
};

/** The board its card goes to: chosen, else of whoever is responsible, else of whoever creates it (D-TP-30). */
export function boardOf(draft: TaskDraft, boards: TaskBoards, me: string): TaskBoards[number] | undefined {
  const of = (personId: string) => boards.find((board) => board.owner_person_ids.includes(personId));
  return boards.find((board) => board.board_id === draft.boardId) ?? of(draft.assigneeId === '' ? me : draft.assigneeId) ?? of(me);
}

export const isSecret = (draft: TaskDraft): boolean => draft.secrecy !== '' && draft.secrecy !== 'general';
export const relatedKey = (draft: TaskDraft): string => draft.related.map((person) => person.id).join(' ');
export const needsGrant = (draft: TaskDraft): boolean => isSecret(draft) && draft.related.length > 0;

export const TITLE_LIMIT = 200;
export type TaskField = 'title' | 'category' | 'secrecy' | 'secretNote' | 'grant';

export function taskErrors(draft: TaskDraft): Readonly<Partial<Record<TaskField, string>>> {
  const title = draft.title.trim();
  return {
    ...(title === '' ? { title: 'ใส่ชื่องาน' } : title.length > TITLE_LIMIT ? { title: `ชื่องานยาวเกิน ${TITLE_LIMIT} ตัวอักษร ย้ายส่วนที่เหลือไปช่องรายละเอียด` } : {}),
    ...(draft.category === '' ? { category: 'เลือกหมวดงาน' } : {}),
    ...(draft.secrecy === '' ? { secrecy: 'ตอบก่อนว่างานนี้ลับหรือไม่' } : {}),
    ...(draft.secrecy === 'other' && draft.secretNote.trim() === '' ? { secretNote: 'บอกสั้นๆ ว่าทำไมต้องลับ' } : {}),
    ...(needsGrant(draft) && draft.grantedTo !== relatedKey(draft) ? { grant: 'ยืนยันการให้สิทธิ์ก่อน หรือเอาผู้เกี่ยวข้องออก' } : {}),
  };
}

/** `boardId`: as shown on the form, so a confidential job goes to the board the GM saw (D-TP-52). */
export function taskPayload(draft: TaskDraft, boardId = ''): Readonly<Record<string, unknown>> {
  const some = (key: string, value: string) => (value.trim() === '' ? {} : { [key]: value.trim() });
  return {
    summary_title: draft.title.trim(),
    category: draft.category,
    ...some('topic', draft.topic),
    priority: draft.priority,
    ...some('location_id', draft.locationId),
    ...some('assignee_id', draft.assigneeId),
    ...some('handler_id', draft.handlerId),
    ...some('description', draft.description),
    ...some('board_id', boardId),
    ...(draft.secrecy === 'other' ? { sensitivity_subject: 'general', mark_confidential: true, confidential_note: draft.secretNote.trim() } : { sensitivity_subject: draft.secrecy }),
    ...(draft.related.length === 0 ? {} : { related_person_ids: draft.related.map((person) => person.id) }),
    ...(needsGrant(draft) ? { confirm_confidential_grant: true } : {}),
  };
}

/** Who can read it once it is there (D-TP-35), said before it is created; nothing until both answers are given. */
export function whoSees(draft: TaskDraft): { readonly open: boolean; readonly text: string } | undefined {
  if (draft.category === '' || draft.secrecy === '') return undefined;
  if (isSecret(draft)) return { open: false, text: `เห็นเฉพาะทีม GM${draft.related.length === 0 ? '' : ' และผู้เกี่ยวข้องที่เลือก'} คนอื่นไม่เห็นแม้ในจำนวน` };
  switch (publicDisclosure({ category: draft.category, isConfidential: false, ...(draft.topic === '' ? {} : { topic: draft.topic }) })) {
    case 'title':
      return { open: true, text: 'ทุกคนในบริษัทเห็นชื่องาน สถานที่ สถานะ และชื่อผู้รับผิดชอบ อย่าใส่ชื่อหรือเบอร์ช่างในชื่องาน' };
    case 'count_only':
      return { open: false, text: 'คนนอกทีม GM เห็นแค่จำนวนงานของหมวดนี้ ไม่เห็นชื่องาน' };
    case 'excluded':
      return { open: false, text: 'คนนอกทีม GM ไม่เห็นงานนี้ แม้ในจำนวน' };
  }
}

/** Something typed or chosen that closing would lose. */
export const hasWork = (draft: TaskDraft, start: TaskDraft): boolean => JSON.stringify(draft) !== JSON.stringify(start);

const WORDS: Readonly<Record<string, string>> = {
  BOARD_OFF: 'บอร์ด Trello นี้ปิดใช้แล้ว เลือกบอร์ดอื่น',
  BOARD_NOT_READY: 'บอร์ด Trello นี้ยังตั้งค่าไม่ครบ เลือกบอร์ดอื่น หรือแจ้ง GM Admin',
  TRELLO_OFF: 'ระบบปิดการส่งไป Trello แล้ว เปิดฟอร์มนี้ใหม่',
  TOPIC_CATEGORY_MISMATCH: 'หัวข้อนี้ไม่ได้อยู่ในหมวดที่เลือก เลือกใหม่',
  ALREADY_ASSIGNED: 'ผู้รับงานต่อต้องเป็นคนละคนกับผู้รับผิดชอบ',
  CONFIDENTIAL_GRANT_REQUIRED: 'งานลับ: ต้องยืนยันให้ผู้เกี่ยวข้องอ่านก่อน',
};

export function taskFailure(error: unknown): { readonly text: string; readonly retry: boolean } {
  if (!(error instanceof ApiCallError)) return { text: 'ยังไม่ได้สร้างงาน ลองใหม่อีกครั้ง', retry: true };
  const { code, status } = error;
  if (code === 'NETWORK') return { text: 'เชื่อมต่อไม่ได้ ยังไม่ทราบว่างานถูกสร้างแล้วหรือไม่ กดลองใหม่ได้ ระบบไม่สร้างซ้ำถ้ายังไม่แก้ข้อมูล', retry: true };
  const words = WORDS[code] ?? COMMAND_WORDS[code];
  return words === undefined ? { text: `สร้างงานไม่สำเร็จ (${code})`, retry: status >= 500 } : { text: `${words} (ยังไม่ได้สร้างงาน)`, retry: false };
}

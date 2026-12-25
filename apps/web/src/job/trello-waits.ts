// Y03 (D-TP-5/28/66) — what is on a job's Trello card and not in the job, in words with what to do about it: one line each.
// The same lines on the job's page and on the Admin's list.
import type { CardWaitsView } from '@gm/contracts';
import type { CardField, CardProblem } from '@gm/domain';

export const PROBLEMS: Readonly<Record<CardProblem, string>> = {
  NO_CATEGORY: 'การ์ดมีหลายหัวข้อแต่ไม่มีหมวด ให้ติดหมวดเดียวกับหัวข้อเดียวบนการ์ด',
  MULTIPLE_CATEGORIES: 'การ์ดติดมากกว่าหนึ่งหมวด ให้เหลือหมวดเดียวบนการ์ด',
  MULTIPLE_TOPICS: 'การ์ดติดมากกว่าหนึ่งหัวข้อ ให้เหลือหัวข้อเดียวบนการ์ด',
  TOPIC_PARENT_MISMATCH: 'หัวข้อบนการ์ดไม่อยู่ในหมวดที่ติดไว้ ให้แก้ให้ตรงกันบนการ์ด',
  MULTIPLE_PRIORITIES: 'การ์ดติดมากกว่าหนึ่ง Priority ให้เหลืออันเดียวบนการ์ด',
  MULTIPLE_LOCATIONS: 'การ์ดติดมากกว่าหนึ่งสถานที่ ให้เหลือที่เดียวบนการ์ด',
  NO_TITLE: 'การ์ดไม่มีชื่อ ให้ใส่ชื่อบนการ์ด',
};
const FIELDS: Readonly<Record<CardField, string>> = {
  title: 'ชื่อ',
  description: 'รายละเอียด',
  category: 'หมวดหรือหัวข้อ',
  topic: 'หมวดหรือหัวข้อ',
  priority: 'Priority',
  location: 'สถานที่',
  confidential: 'การติดลับ',
  team: 'ทีม',
  hold: 'การพักงาน',
  members: 'คนบนการ์ด',
  complete: 'การทำเสร็จ',
  archived: 'การ archive',
};
const WHY: Readonly<Record<string, string>> = {
  NO_MAIN_OWNER: 'ยังไม่มีผู้รับผิดชอบ ให้มอบหมายก่อน',
  LOCATION_UNAVAILABLE: 'สถานที่นี้ปิดใช้หรือไม่มีในระบบ',
  TITLE_TOO_LONG: 'ชื่อบนการ์ดยาวเกินไป',
  ASSIGNEE_NOT_AVAILABLE: 'คนบนการ์ดไม่ใช่ทีม GM ที่ใช้งานอยู่',
};

export function trelloWaits({ problems = [], waiting = [], unknown_members: unknown = 0 }: CardWaitsView): readonly string[] {
  return [
    ...problems.map((problem) => PROBLEMS[problem]),
    ...waiting.map(({ field, code }) => (field === 'hold' ? 'การ์ดติด Hold หรือเอา Hold ออก แต่งานพักหรือกลับมาทำตอนนี้ไม่ได้ ให้แก้สถานะในระบบหรือแก้ label บนการ์ด' : `${FIELDS[field]}บนการ์ดยังไม่เข้าระบบ: ${WHY[code] ?? 'สถานะของงานตอนนี้ยังทำไม่ได้'}`)),
    ...(unknown === 0 ? [] : [`มีสมาชิก Trello ${unknown} คนบนการ์ดที่ยังไม่ได้ผูกกับคนในระบบ`]),
  ];
}

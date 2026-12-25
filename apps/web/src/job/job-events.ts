// U06 (UI-07) — one event of a job's history in words. Who and when stand next to it; what was written goes under it.
import { TOPICS, priorityLabel, type GmCategory, type Priority, type TopicCode } from '@gm/domain';
import type { JobEventView } from '@gm/contracts';
import { categoryName } from '../components/Badges';

const topicName = (topic: string | undefined) => (topic === undefined ? 'ไม่ระบุ' : (TOPICS[topic as TopicCode]?.trelloName ?? topic));
const categoryWords = (category: string | undefined) => (category === undefined ? 'ไม่ระบุ' : categoryName(category as GmCategory));
const priorityName = (priority: string | undefined) => (priority === undefined ? 'ไม่ระบุ' : (priorityLabel(priority as Priority) ?? priority));

const CLOSED: Readonly<Record<string, string>> = { requester_confirmed: 'ยืนยันว่าเรียบร้อย ปิดงานแล้ว', auto_closed: 'ปิดงานอัตโนมัติ เพราะครบเวลายืนยัน', gm_closed: 'ปิดงาน' };
const REMINDED: Readonly<Record<string, string>> = { send_now: ' และส่งเตือนทาง Slack', next_business_day: ' และจะส่งเตือนเช้าวันทำการถัดไป' };
const FIELDS: Readonly<Record<string, string>> = {
  repair_type: 'ประเภทงานซ่อม',
  repair_type_text: 'ประเภทงานซ่อม',
  symptom: 'อาการ',
  spot: 'จุดที่เสีย',
  technician_id: 'ช่าง',
  technician_name: 'ช่าง',
  technician_phone: 'เบอร์ช่าง',
};

function labelChange({ category, previous_category, topic, previous_topic, priority, previous_priority }: JobEventView): string {
  const parts = [
    ...(category === previous_category ? [] : [`หมวด ${categoryWords(previous_category)} เป็น ${categoryWords(category)}`]),
    ...(topic === previous_topic ? [] : [`หัวข้อ ${topicName(previous_topic)} เป็น ${topicName(topic)}`]),
    ...(priority === previous_priority ? [] : [` Priority ${priorityName(previous_priority)} เป็น ${priorityName(priority)}`]),
  ];
  return `เปลี่ยน${parts.length === 0 ? 'หัวข้อหรือ Priority' : parts.join(' และ').replaceAll('  ', ' ')}`;
}

export function eventWords(event: JobEventView): string {
  const { to, from, people = [] } = event;
  const names = people.join(', ');
  switch (event.kind) {
    case 'request_created':
      return `${event.from_trello === true ? 'การ์ดเข้ามาเป็นงาน' : 'เปิดงาน'}${to === undefined ? '' : ` ผู้รับผิดชอบคือ ${to}`}`;
    case 'accepted':
      return from === undefined || from === to ? 'รับงาน' : `รับงานแทน ${from}`;
    case 'assigned':
      return from === undefined || from === to ? `มอบหมายให้ ${to ?? 'ไม่ทราบชื่อ'}` : `โอนงานจาก ${from} ให้ ${to ?? 'ไม่ทราบชื่อ'}`;
    case 'delegated':
      return to === undefined ? `${from ?? 'ผู้รับงานต่อ'} ไม่ได้รับงานต่อแล้ว` : `จ่ายงานให้ ${to} ทำต่อ`;
    case 'unassigned':
      return 'งานกลับไปยังไม่มอบหมาย';
    case 'completed':
      return event.closure_kind === undefined ? 'ทำเสร็จแล้ว' : 'ทำเสร็จและปิดงานแล้ว';
    case 'closed':
      return CLOSED[event.closure_kind ?? ''] ?? 'ปิดงาน';
    case 'not_resolved':
      return 'แจ้งว่ายังไม่เรียบร้อย งานเปิดอีกครั้ง';
    case 'cancelled':
      return 'ยกเลิกงาน';
    case 'reopened':
      return 'เปิดงานกลับ';
    case 'held':
      return 'พักงาน';
    case 'hold_released':
      return 'กลับมาทำต่อหลังพัก';
    case 'coordinated':
      return 'ประสานงานแล้ว';
    case 'waiting_started':
      return `เริ่มรอ ${event.waiting_on ?? 'ผู้อื่น'}`;
    case 'waiting_ended':
      return 'เลิกรอ กลับมาทำงานต่อ';
    case 'followed_up':
      return `ติดตามฝ่ายที่รอแล้ว${REMINDED[event.reminder ?? ''] ?? ''}`;
    case 'waiting_party_responded':
      return 'ตอบว่าฝั่งของตนเรียบร้อยแล้ว';
    case 'related_persons_added':
      return `เพิ่มผู้เกี่ยวข้อง${names === '' ? '' : `: ${names}`}`;
    case 'related_person_removed':
      return `นำผู้เกี่ยวข้องออก${names === '' ? '' : `: ${names}`}`;
    case 'confidential_flag_set':
      return 'ตั้งเป็นงานลับ';
    case 'confidential_flag_removed':
      return 'เลิกเป็นงานลับ';
    case 'labels_changed':
      return labelChange(event);
    case 'location_changed':
      return `เปลี่ยนสถานที่${event.previous_place === undefined ? '' : `จาก ${event.previous_place} `}เป็น ${event.place ?? 'ส่วนกลาง'}`;
    case 'repair_details_changed': {
      const fields = [...new Set((event.changed_fields ?? []).map((field) => FIELDS[field] ?? 'อื่นๆ'))];
      return `แก้รายละเอียดช่าง${fields.length === 0 ? '' : `: ${fields.join(', ')}`}`;
    }
    case 'words_changed': {
      const fields = event.changed_fields ?? [];
      return `แก้${[...(fields.includes('summary_title') ? ['ชื่องาน'] : []), ...(fields.includes('description') || fields.length === 0 ? ['รายละเอียด'] : [])].join('และ')}`;
    }
    case 'team_changed':
      return 'เปลี่ยนป้ายทีมของงาน';
    case 'restored':
      return 'กู้คืนข้อมูลจากชุดสำรอง งานกลับไปเป็นอย่างตอนที่สำรองไว้';
    case 'watcher_contribution':
      return 'แจ้งปัญหาเดียวกันเพิ่ม';
    default:
      return 'มีการเปลี่ยนแปลง';
  }
}

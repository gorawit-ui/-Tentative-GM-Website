// U06 — every kind of event the API stores has its own words, and none of them shows a code.
import { describe, expect, it } from 'vitest';
import type { JobEventView } from '@gm/contracts';
import { eventWords } from './job-events';

const words = (kind: string, over: Partial<JobEventView> = {}) => eventWords({ id: 'e1', kind, at: 1, by: 'คุณเอ', ...over });
const KINDS = [
  'request_created', 'accepted', 'assigned', 'delegated', 'unassigned', 'completed', 'closed', 'not_resolved', 'cancelled', 'reopened', 'held', 'hold_released', 'coordinated', 'waiting_started', 'waiting_ended', 'followed_up',
  'waiting_party_responded', 'related_persons_added', 'related_person_removed', 'confidential_flag_set', 'confidential_flag_removed', 'labels_changed', 'location_changed', 'repair_details_changed', 'words_changed', 'team_changed', 'watcher_contribution',
];

describe('eventWords', () => {
  it('FU-89: put back from a copy', () => {
    expect(words('restored')).toBe('กู้คืนข้อมูลจากชุดสำรอง งานกลับไปเป็นอย่างตอนที่สำรองไว้');
  });
  it('every kind says something of its own; one nobody knows is only a change', () => {
    const said = KINDS.map((kind) => words(kind));
    expect(new Set(said).size).toBe(KINDS.length);
    for (const text of said) expect(text).not.toMatch(/undefined|_|มีการเปลี่ยนแปลง/);
    expect(words('something_new')).toBe('มีการเปลี่ยนแปลง');
  });
  it('who it went to', () => {
    expect(words('request_created', { to: 'คุณบี' })).toBe('เปิดงาน ผู้รับผิดชอบคือ คุณบี');
    expect(words('accepted', { to: 'คุณเอ' })).toBe('รับงาน');
    expect(words('accepted', { to: 'คุณเอ', from: 'คุณบี' })).toBe('รับงานแทน คุณบี');
    expect(words('assigned', { to: 'คุณบี' })).toBe('มอบหมายให้ คุณบี');
    expect(words('assigned', { to: 'คุณบี', from: 'คุณซี' })).toBe('โอนงานจาก คุณซี ให้ คุณบี');
    expect(words('delegated', { to: 'คุณบี' })).toBe('จ่ายงานให้ คุณบี ทำต่อ');
    expect(words('delegated', { from: 'คุณบี' })).toBe('คุณบี ไม่ได้รับงานต่อแล้ว');
    expect(words('related_persons_added', { people: ['คุณบี', 'คุณซี'] })).toBe('เพิ่มผู้เกี่ยวข้อง: คุณบี, คุณซี');
  });
  it('words changed on Trello', () => {
    expect(words('words_changed', { changed_fields: ['summary_title', 'description'] })).toBe('แก้ชื่องานและรายละเอียด');
    expect(words('words_changed', { changed_fields: ['summary_title'] })).toBe('แก้ชื่องาน');
  });
  it('what changed, by name', () => {
    expect(words('labels_changed', { priority: 'urgent', previous_priority: 'normal' })).toBe('เปลี่ยน Priority 7 days เป็น P2 · 3 days');
    expect(words('labels_changed', { topic: 'asset_it', priority: 'normal', previous_priority: 'normal' })).toBe('เปลี่ยนหัวข้อ ไม่ระบุ เป็น #IT & อุปกรณ์');
    expect(words('labels_changed', { category: 'damage', previous_category: 'assets_facilities', previous_topic: 'asset_it', priority: 'normal', previous_priority: 'normal' })).toBe('เปลี่ยนหมวด ทรัพย์สิน & อาคาร เป็น Damage & Scrap และหัวข้อ #IT & อุปกรณ์ เป็น ไม่ระบุ');
    expect(words('location_changed', { place: 'FAC17', previous_place: 'FAC16' })).toBe('เปลี่ยนสถานที่จาก FAC16 เป็น FAC17');
    expect(words('repair_details_changed', { changed_fields: ['technician_name', 'technician_phone', 'repair_type', 'repair_type_text'] })).toBe('แก้รายละเอียดช่าง: ช่าง, เบอร์ช่าง, ประเภทงานซ่อม');
    expect(words('waiting_started', { waiting_on: 'ช่างแอร์' })).toBe('เริ่มรอ ช่างแอร์');
  });
  it('how it was closed, and what became of a reminder', () => {
    expect(words('closed', { closure_kind: 'requester_confirmed' })).toContain('ยืนยันว่าเรียบร้อย');
    expect(words('closed', { closure_kind: 'auto_closed' })).toContain('อัตโนมัติ');
    expect(words('completed', { closure_kind: 'gm_closed' })).toBe('ทำเสร็จและปิดงานแล้ว');
    expect(words('followed_up', { reminder: 'send_now' })).toBe('ติดตามฝ่ายที่รอแล้ว และส่งเตือนทาง Slack');
    expect(words('followed_up')).toBe('ติดตามฝ่ายที่รอแล้ว');
  });
});

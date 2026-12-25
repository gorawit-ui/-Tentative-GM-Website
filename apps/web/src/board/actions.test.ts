// U04 (A20, D-TP-50) — which commands a card offers, what they send, and the words when one is not saved.
import { describe, expect, it } from 'vitest';
import { REQUEST_STATUSES } from '@gm/domain';
import { parseCommand } from '@gm/contracts';
import { ApiCallError } from '../api-error';
import { cardActions, directCommand, failureOf, isSheetKind, pageActions } from './actions';
import { gmCardOf } from './gm-card';

const base = { request_number: 'GM-0001', summary_title: 'ชื่องานลับห้ามอยู่ในข้อความ', status: 'queued', revision: 3, created_at: 1, last_updated_at: 1 };
const card = (over: Record<string, unknown> = {}) => gmCardOf('r1', { ...base, ...over });
const offered = (over: Record<string, unknown> = {}) => cardActions(card(over), 'me').map((action) => action.label);

describe('cardActions', () => {
  it('a waiting-to-be-accepted job: accept, or take over when it is another GM’s', () => {
    expect(offered()).toEqual(['รับงาน', 'พักงาน', 'มอบหมาย']);
    expect(offered({ assignee_id: 'me' })).toEqual(['รับงาน', 'พักงาน', 'มอบหมาย']);
    expect(offered({ assignee_id: 'other' })).toEqual(['รับแทน', 'พักงาน', 'มอบหมาย']);
  });
  it('U10: the second person accepts it like the main owner does; for a third GM it is a take-over', () => {
    expect(offered({ assignee_id: 'other', handler_id: 'me' })).toEqual(['รับงาน', 'พักงาน', 'มอบหมาย']);
    expect(offered({ assignee_id: 'other', handler_id: 'third' })).toEqual(['รับแทน', 'พักงาน', 'มอบหมาย']);
  });
  it('the other open statuses', () => {
    expect(offered({ status: 'in_progress' })).toEqual(['เสร็จ', 'รอผู้อื่น', 'พักงาน', 'มอบหมาย']);
    // U08: “กำลังทำตอนนี้” on the GM's own jobs, one array for all of them.
    for (const mine of [{ assignee_id: 'me' }, { assignee_id: 'other', handler_id: 'me' }]) expect(offered({ status: 'in_progress', ...mine })).toEqual(['เสร็จ', 'รอผู้อื่น', 'พักงาน', 'มอบหมาย', 'ปักว่ากำลังทำ']);
    expect(offered({ status: 'in_progress', assignee_id: 'other' })).not.toContain('ปักว่ากำลังทำ');
    expect(cardActions(card({ status: 'in_progress', assignee_id: 'me' }), 'me')).toBe(cardActions(card({ status: 'in_progress', assignee_id: 'me', topic: 'asset_it' }), 'me'));
    expect(offered({ status: 'waiting' })).toEqual(['กลับมาทำ', 'ติดตามแล้ว', 'มอบหมาย']);
    expect(offered({ status: 'on_hold' })).toEqual(['ทำต่อ', 'มอบหมาย']);
  });
  it('M05: a #ซ่อมบำรุง job also has its details, while it is open', () => {
    const repair = { topic: 'asset_maintenance' };
    expect(offered(repair)).toEqual(['รับงาน', 'พักงาน', 'มอบหมาย', 'รายละเอียดช่าง']);
    expect(offered({ ...repair, status: 'on_hold' })).toEqual(['ทำต่อ', 'มอบหมาย', 'รายละเอียดช่าง']);
    expect(offered({ ...repair, status: 'completed' })).toEqual([]);
    expect(offered({ ...repair, revision: undefined })).toEqual([]);
    expect(cardActions(card(repair), 'me')).toBe(cardActions(card({ ...repair, request_number: 'GM-0002' }), 'me'));
  });
  it('nothing on a finished job, and nothing without a revision to act on', () => {
    expect(offered({ status: 'completed' })).toEqual([]);
    expect(offered({ status: 'cancelled' })).toEqual([]);
    expect(offered({ revision: undefined })).toEqual([]);
  });
  it('the same list object for the same case: a card that did not change is not drawn again', () => {
    expect(cardActions(card(), 'me')).toBe(cardActions(card({ request_number: 'GM-0002' }), 'me'));
  });
  it('every command is either sent at once or has a sheet', () => {
    for (const status of REQUEST_STATUSES)
      for (const assignee_id of [undefined, 'other'])
        for (const { key } of cardActions(card({ status, assignee_id, topic: 'asset_maintenance' }), 'me')) expect([key, directCommand(key, card()) !== undefined, isSheetKind(key)].slice(1).filter(Boolean), key).toHaveLength(1);
  });
  it('what is sent at once is a command the API takes, on the revision shown', () => {
    for (const key of ['accept', 'hold', 'release', 'resume', 'followed_up']) {
      const { type, payload } = directCommand(key, card())!;
      expect(parseCommand({ command_id: '7d0a2f5e-0000-4000-8000-000000000001', type, payload })).toMatchObject({ type, payload: { request_id: 'r1', expected_revision: 3 } });
    }
    // “ติดตามแล้ว” only writes it down: a reminder is asked for on the job's own page.
    expect(directCommand('followed_up', card())?.payload).not.toHaveProperty('remind');
  });
});

describe('pageActions (U06)', () => {
  const NEW = { coordinated: false, canRemind: false };
  const on = (over: Record<string, unknown>, job = NEW) => pageActions(card(over), 'me', job).map((action) => action.label);

  it('the usual next step first, cancelling last, and a way back from a finished job', () => {
    expect(on({})).toEqual(['รับงาน', 'พักไว้ (Hold)', 'มอบหมาย', 'เปลี่ยนหัวข้อ / Priority', 'ยกเลิกงาน']);
    expect(on({ assignee_id: 'other' })[0]).toBe('รับแทน');
    expect(on({ status: 'in_progress', assignee_id: 'me' })).toEqual(['เสร็จแล้ว', 'รอผู้อื่น', 'ประสานงานแล้ว', 'พักไว้ (Hold)', 'ปักว่ากำลังทำ', 'เปลี่ยนผู้รับผิดชอบ', 'เปลี่ยนหัวข้อ / Priority', 'ยกเลิกงาน']);
    expect(on({ status: 'on_hold' })[0]).toBe('ทำต่อ');
    expect(on({ status: 'completed' })).toEqual(['เปิดงานกลับ']);
    expect(on({ status: 'cancelled' })).toEqual(['เปิดงานกลับ']);
    expect(on({ revision: undefined })).toEqual([]);
  });
  it('“ประสานงานแล้ว” once; a reminder only when someone was told and has not answered', () => {
    expect(on({ status: 'in_progress' }, { ...NEW, coordinated: true })).not.toContain('ประสานงานแล้ว');
    expect(on({ status: 'waiting' })).not.toContain('ส่งเตือนอีกครั้ง');
    expect(on({ status: 'waiting' }, { ...NEW, canRemind: true })).toContain('ส่งเตือนอีกครั้ง');
    expect(on({ status: 'waiting', waiting_party_responded: true }, { ...NEW, canRemind: true })).not.toContain('ส่งเตือนอีกครั้ง');
  });
  it('every one is sent at once or has a sheet', () => {
    for (const status of REQUEST_STATUSES)
      for (const { key } of pageActions(card({ status, topic: 'asset_maintenance' }), 'me', { coordinated: false, canRemind: true })) expect([directCommand(key, card()) !== undefined, isSheetKind(key)].filter(Boolean), key).toHaveLength(1);
  });
  it('a reminder says what became of it', () => {
    const { payload, done } = directCommand('remind', card())!;
    expect(payload).toMatchObject({ remind: true });
    const said = done as (answer: { revision: number; reminder?: { status: string } }) => string;
    expect(said({ revision: 4, reminder: { status: 'send_now' } })).toBe('งาน GM-0001: กำลังส่งเตือนทาง Slack');
    expect(said({ revision: 4, reminder: { status: 'quota_used' } })).toContain('วันนี้ส่งเตือนไปแล้ว');
    expect(said({ revision: 4 })).toBe('งาน GM-0001: บันทึกว่าติดตามแล้ว');
  });
});

describe('failureOf', () => {
  const failed = (code: string, status = 422, current?: Record<string, unknown>, kind?: 'complete' | 'assign' | 'take_over') => failureOf(new ApiCallError(status, code, current), card(), kind);

  it('changed by someone else: the status now, and the revision to save on only where the command still fits', () => {
    const now = { revision: 7, status: 'waiting' };
    expect(failed('REVISION_CONFLICT', 409, now, 'complete')).toEqual({ text: 'งาน GM-0001 มีคนเปลี่ยนก่อนคุณ ตอนนี้ “รอผู้อื่น” คำสั่งของคุณจึงยังไม่ถูกบันทึก', retry: false, conflict: true });
    expect(failed('REVISION_CONFLICT', 409, now, 'assign')).toMatchObject({ conflict: true, revision: 7 });
    expect(failed('REVISION_CONFLICT', 409, { ...now, status: 'queued' }, 'take_over')).not.toHaveProperty('revision');
    expect(failed('REVISION_CONFLICT', 409, now)).not.toHaveProperty('revision');
  });
  it('accepted first by another GM: who', () => {
    expect(failed('ALREADY_ACCEPTED', 409, { revision: 4, status: 'in_progress', assignee_display: { person_id: 'x', display_name: 'คุณเอ' } }).text).toBe('งาน GM-0001 มีผู้รับแล้ว: คุณเอ คำสั่งของคุณจึงยังไม่ถูกบันทึก');
  });
  it('no answer, or a fault of the server: may be tried again, and no promise about what was saved', () => {
    expect(failed('NETWORK', 0)).toMatchObject({ retry: true, text: expect.stringContaining('ยังไม่ทราบ') });
    expect(failed('INTERNAL', 500)).toMatchObject({ retry: true });
    expect(failed('INVALID_TRANSITION')).toMatchObject({ retry: false, conflict: false });
    expect(failureOf(new Error('x'), card())).toMatchObject({ retry: true });
  });
  it('never the title of the job (C3)', () => {
    for (const code of ['REVISION_CONFLICT', 'ALREADY_ACCEPTED', 'NETWORK', 'ASSIGNEE_NOT_AVAILABLE', 'SOMETHING_ELSE']) expect(failed(code, 409, { status: 'waiting', revision: 2 }).text).not.toContain(base.summary_title);
    for (const key of ['accept', 'hold', 'release', 'resume', 'followed_up', 'focus']) expect(directCommand(key, card())?.done).not.toContain(base.summary_title);
  });
});

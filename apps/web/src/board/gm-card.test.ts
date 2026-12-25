// U03 — a summary document as a board card, and what the card says about it (U4, F4, FU-10).
import { describe, expect, it } from 'vitest';
import type { CalendarSnapshot } from '@gm/time';
import { cardSignals, cardSla, gmCardOf, jobAge, slaDetail } from './gm-card';

const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-23T10:00:00+07:00');
const CALENDAR: CalendarSnapshot = { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] };
const base = { request_number: 'GM-0001', summary_title: 'งาน', category: 'assets_facilities', priority: 'urgent', status: 'queued', is_confidential: false, stale: false, created_at: NOW, last_updated_at: NOW };
const signals = (over: Record<string, unknown>, calendar: CalendarSnapshot | 'none' = CALENDAR) => cardSignals(gmCardOf('r1', { ...base, ...over }), NOW, calendar === 'none' ? undefined : calendar).map((signal) => signal.text);

describe('gmCardOf', () => {
  it('reads Timestamps and epoch milliseconds alike', () => {
    const card = gmCardOf('r1', { ...base, created_at: { toMillis: () => 5 }, closed_at: { toMillis: () => 7 } });
    expect(card).toMatchObject({ requestId: 'r1', number: 'GM-0001', createdAt: 5, closedAt: 7, lastUpdatedAt: NOW, priority: 'urgent' });
  });
  it('leaves absent fields out, and an old document without a priority is the default one (D-TP-7)', () => {
    const { priority: _none, ...old } = base;
    const card = gmCardOf('r1', old);
    expect(card.priority).toBe('normal');
    expect(card.assigneeId).toBeUndefined();
    expect(card.topic).toBeUndefined();
  });
  it('U04: the revision a command acts on; an older summary has none', () => {
    expect(gmCardOf('r1', { ...base, revision: 4, requester_confirms: true })).toMatchObject({ revision: 4, requesterConfirms: true });
    const old = gmCardOf('r1', base);
    expect([old.revision, old.requesterConfirms]).toEqual([undefined, undefined]);
  });
});

describe('cardSignals', () => {
  it('U06: something new to read comes first; a job stored before that has none', () => {
    const card = gmCardOf('r1', { ...base, requester_not_notified: { reason: 'x', at: NOW }, gm_activity_seq: 2 });
    expect(card.gmActivitySeq).toBe(2);
    expect(gmCardOf('r1', base).gmActivitySeq).toBe(0);
    expect(cardSignals(card, NOW, CALENDAR, true).map((signal) => signal.text)).toEqual(['มีอัปเดตใหม่', 'ผู้ขอยังไม่ได้รับแจ้ง']);
  });

  it('nothing to say about a fresh job', () => expect(signals({})).toEqual([]));

  it('stale in business days; without the calendar the words stay, without a number', () => {
    // Tue 15 Dec 10:00 → Wed 23 Dec 10:00 = 6 business days.
    const stale = { stale: true, last_updated_at: at('2026-12-15T10:00:00+07:00') };
    expect(signals(stale)).toEqual(['ไม่ขยับ 6 วันทำการ · ถึงเวลาติดตาม']);
    expect(signals(stale, 'none')).toEqual(['ไม่ขยับเกิน 3 วันทำการ · ถึงเวลาติดตาม']);
  });

  it('waiting: on whom and for how long', () => {
    expect(signals({ status: 'waiting', waiting_on_label: 'ช่างแอร์', waiting_since: at('2026-12-21T10:00:00+07:00') })).toEqual(['รอ ช่างแอร์ · 2 วันทำการ']);
    expect(signals({ status: 'waiting' })).toEqual(['รอผู้อื่น']);
  });

  it('the order: requester not told, party answered, stale, waiting', () => {
    expect(
      signals({ status: 'waiting', waiting_on_label: 'ไอที', waiting_since: at('2026-12-15T10:00:00+07:00'), requester_not_notified: { reason: 'delivery_failed', at: NOW }, waiting_party_responded: true, stale: true, last_updated_at: at('2026-12-15T10:00:00+07:00') }),
    ).toEqual(['ผู้ขอยังไม่ได้รับแจ้ง', 'ฝ่ายที่รอตอบแล้ว', 'ไม่ขยับ 6 วันทำการ · ถึงเวลาติดตาม', 'รอ ไอที · 6 วันทำการ']);
  });

  it('held, awaiting confirmation, closed and cancelled say since when', () => {
    expect(signals({ status: 'on_hold', hold_started_at: at('2026-12-21T09:00:00+07:00') })).toEqual([expect.stringMatching(/^พักตั้งแต่ .*21 ธ\.ค\./)]);
    expect(signals({ status: 'completed', awaiting_confirmation: true, auto_close_due_at: at('2026-12-28T09:00:00+07:00') })).toEqual([expect.stringMatching(/^รอผู้ขอยืนยัน · ปิดอัตโนมัติ .*28 ธ\.ค\./)]);
    expect(signals({ status: 'completed', closed_at: at('2026-12-22T09:00:00+07:00') })).toEqual([expect.stringMatching(/^ปิดเมื่อ .*22 ธ\.ค\./)]);
    expect(signals({ status: 'cancelled', cancelled_at: at('2026-12-22T09:00:00+07:00') })).toEqual([expect.stringMatching(/^ยกเลิกเมื่อ .*22 ธ\.ค\./)]);
  });
});

describe('the SLA of a card (M01)', () => {
  const stamp = (value: number) => ({ toMillis: () => value });
  const T = Date.parse('2027-01-11T09:00:00+07:00');
  const H = 3_600_000;
  const shown = (sla: unknown, now: number) => cardSla(gmCardOf('r1', { status: 'in_progress', sla }), now);
  const running = { clock: 'running', near_at: stamp(T + 18 * H), due_at: stamp(T + 24 * H), overdue_at: stamp(T + 24 * H + 1) };

  it('a running one turns near and over by the clock, without a new write', () => {
    expect([T, T + 18 * H, T + 24 * H, T + 24 * H + 1].map((now) => shown(running, now))).toEqual(['ok', 'near', 'near', 'over']);
  });
  it('paused, over although paused, and finished: only being late is said', () => {
    expect(shown({ clock: 'paused' }, T)).toBe('paused');
    expect(shown({ clock: 'paused', sla_breached_at: stamp(T) }, T)).toBe('over');
    expect(shown({ clock: 'stopped' }, T)).toBe('unset');
    expect(shown({ clock: 'stopped', sla_breached_at: stamp(T) }, T)).toBe('over');
  });
  it('none, or something unknown, is “not set”, never a guess', () => {
    for (const sla of [undefined, null, {}, { clock: 'later' }]) expect(shown(sla, T)).toBe('unset');
  });
});

describe('M03: SLA time and age', () => {
  const detail = (sla: Record<string, unknown> | undefined, over: Record<string, unknown> = {}) => slaDetail(gmCardOf('r1', { ...base, ...over, ...(sla === undefined ? {} : { sla }) }), NOW);
  const due = at('2026-12-25T16:00:00+07:00');
  it('says when it is due, since when it is late, or that it was in time', () => {
    expect(detail({ clock: 'running', due_at: due })).toMatch(/^ครบ 25 ธ\.ค\. 2569/);
    expect(detail({ clock: 'running', due_at: NOW - 1, overdue_at: NOW - 1 })).toMatch(/^เกินตั้งแต่ 23 ธ\.ค\. 2569/);
    expect(detail({ clock: 'paused', sla_breached_at: at('2026-12-21T09:00:00+07:00') })).toMatch(/^เกินตั้งแต่ 21 ธ\.ค\. 2569/);
    expect(detail({ clock: 'stopped' }, { status: 'completed' })).toBe('ทำทันกำหนด');
  });
  it('nothing without an SLA, while the clock is paused, or for a cancelled job', () => {
    expect([detail(undefined), detail({ clock: 'paused' }), detail({ clock: 'stopped' }, { status: 'cancelled' })]).toEqual([undefined, undefined, undefined]);
  });
  it('age in open days since it was made, until it ended; unknown without the calendar', () => {
    const made = { created_at: at('2026-12-15T10:00:00+07:00') };
    expect(jobAge(gmCardOf('r1', { ...base, ...made }), NOW, CALENDAR)).toBe('6 วันทำการ');
    expect(jobAge(gmCardOf('r1', { ...base, ...made, status: 'completed', completed_at: at('2026-12-17T10:00:00+07:00') }), NOW, CALENDAR)).toBe('2 วันทำการ');
    expect(jobAge(gmCardOf('r1', base), NOW, undefined)).toBeUndefined();
  });
});

describe('M05: the details of a repair job', () => {
  const repair = { topic: 'asset_maintenance' };
  it('“รอรายละเอียดช่าง” last, until someone wrote any of them or the job ended', () => {
    expect(signals(repair)).toEqual(['รอรายละเอียดช่าง']);
    expect(signals({ ...repair, status: 'on_hold', hold_started_at: NOW }).at(-1)).toBe('รอรายละเอียดช่าง');
    expect(signals({ ...repair, has_repair_details: true })).toEqual([]);
    expect(signals({ topic: 'asset_it' })).toEqual([]);
    expect(signals({ ...repair, status: 'completed', closed_at: NOW })).not.toContain('รอรายละเอียดช่าง');
  });
  it('the kind by its words', () => expect(gmCardOf('r1', { ...base, repair_type_label: 'แอร์' }).repairType).toBe('แอร์'));
});

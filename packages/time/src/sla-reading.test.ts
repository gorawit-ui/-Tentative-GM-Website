// M01 — where an SLA stands: used, when it is near, due and overdue (Part 6 §6.7, PRD §6.1/§6.2/§6.9).
import { describe, expect, it } from 'vitest';
import { BUSINESS_DAY_MS, HOUR_MS, addDuration, slaElapsed, slaReading, type CalendarSnapshot, type SlaClock } from './index';

const at = (date: string) => Date.parse(date);
const MON = at('2026-10-05T09:00:00+07:00');
const h = (hours: number) => MON + hours * HOUR_MS;
const CALENDAR: CalendarSnapshot = { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] };
const clock = (extra: Partial<SlaClock> = {}): SlaClock => ({ startedAt: MON, unit: 'business_days', calendarSnapshot: CALENDAR, waitingIntervals: [], ...extra });
const DAY = BUSINESS_DAY_MS;

describe('slaReading: a running clock', () => {
  it('PRD §6.1 example: Fri 16:00 + 1 business day is due Mon 16:00; continuous is due Sat 16:00', () => {
    const friday = at('2026-10-02T16:00:00+07:00');
    expect(slaReading(clock({ startedAt: friday }), DAY, friday)).toEqual({
      clock: 'running', elapsed: 0, breached: false,
      nearAt: at('2026-10-05T10:00:00+07:00'), dueAt: at('2026-10-05T16:00:00+07:00'), overdueAt: at('2026-10-05T16:00:00+07:00') + 1,
    });
    expect(slaReading(clock({ startedAt: friday, unit: 'continuous_24h' }), DAY, friday).dueAt).toBe(at('2026-10-03T16:00:00+07:00'));
  });
  it('used up exactly is not a breach; one more millisecond is', () => {
    expect(slaReading(clock(), DAY, h(24)).breached).toBe(false);
    const over = slaReading(clock(), DAY, h(24) + 1);
    expect([over.breached, over.overdueAt]).toEqual([true, h(24) + 1]);
  });
  it('a budget that ends with Friday is due at midnight and overdue only when Monday starts', () => {
    const start = at('2026-10-09T00:00:00+07:00'); // Friday 00:00
    const reading = slaReading(clock({ startedAt: start }), DAY, start);
    expect(reading.dueAt).toBe(at('2026-10-10T00:00:00+07:00'));
    expect(reading.overdueAt).toBe(at('2026-10-12T00:00:00+07:00') + 1);
    const sunday = at('2026-10-11T12:00:00+07:00');
    expect([slaReading(clock({ startedAt: start }), DAY, sunday).breached, sunday >= reading.overdueAt!]).toEqual([false, false]);
  });
  it('near = 25 % of the budget or less is left (PRD §6.9)', () => {
    expect(slaReading(clock(), 4 * HOUR_MS, h(1)).nearAt).toBe(h(3));
  });
  it('holidays of the snapshot are skipped', () => {
    expect(slaReading(clock({ calendarSnapshot: { ...CALENDAR, holidays: ['2026-10-06'] } }), DAY, MON).dueAt).toBe(h(48));
  });
});

describe('slaReading: pauses', () => {
  it('Part 6 §6.7: Mon 09 → wait 12 → response Tue 12 → 24 h used up on Wed 09', () => {
    const waited = clock({ waitingIntervals: [{ startedAt: h(3), respondedAt: h(27), exitedAt: h(30) }] });
    expect(slaReading(waited, DAY, h(30))).toMatchObject({ clock: 'running', elapsed: 6 * HOUR_MS, dueAt: h(48) });
  });
  it('an open wait or hold is paused: no due time, because it moves', () => {
    for (const paused of [clock({ waitingIntervals: [{ startedAt: h(3) }] }), clock({ holdIntervals: [{ startedAt: h(3) }] })]) {
      expect(slaReading(paused, DAY, h(10))).toEqual({ clock: 'paused', elapsed: 3 * HOUR_MS, breached: false });
      expect(slaReading(paused, DAY, h(3)).clock).toBe('paused');
    }
  });
  it('the party answered: the clock runs again although the status is still waiting', () => {
    expect(slaReading(clock({ waitingIntervals: [{ startedAt: h(3), respondedAt: h(5) }] }), DAY, h(5)).clock).toBe('running');
  });
  it('a pause does not clear a breach: the crossing before it stays', () => {
    const late = clock({ holdIntervals: [{ startedAt: h(30) }] });
    expect(slaReading(late, DAY, h(100))).toMatchObject({ clock: 'paused', breached: true, dueAt: h(24), overdueAt: h(24) + 1 });
  });
  it('the crossing is found after pauses in the middle', () => {
    const request = clock({ holdIntervals: [{ startedAt: h(2), releasedAt: h(4) }, { startedAt: h(6), releasedAt: h(7) }] });
    expect(slaReading(request, 5 * HOUR_MS, h(20))).toMatchObject({ breached: true, dueAt: h(8), overdueAt: h(8) + 1 });
  });
  it('used up exactly when a pause starts: overdue as soon as it ends', () => {
    const request = clock({ holdIntervals: [{ startedAt: h(5), releasedAt: h(9) }] });
    expect(slaReading(request, 5 * HOUR_MS, h(9))).toMatchObject({ breached: false, dueAt: h(5), overdueAt: h(9) + 1 });
  });
});

describe('slaReading: stopped and invalid', () => {
  it('stopped in time keeps no future due time; stopped late keeps when it crossed', () => {
    expect(slaReading(clock({ stoppedAt: h(10) }), DAY, h(100))).toEqual({ clock: 'stopped', elapsed: 10 * HOUR_MS, breached: false });
    expect(slaReading(clock({ stoppedAt: h(30) }), DAY, h(100))).toMatchObject({ clock: 'stopped', breached: true, overdueAt: h(24) + 1 });
  });
  it('agrees with slaElapsed and addDuration', () => {
    const request = clock({ waitingIntervals: [{ startedAt: h(30), exitedAt: h(50) }] });
    expect(slaReading(request, 5 * DAY, h(200)).elapsed).toBe(slaElapsed(request, h(200)));
    for (const unit of ['business_days', 'continuous_24h'] as const) expect(slaReading(clock({ unit }), 3 * DAY, MON).dueAt).toBe(addDuration(MON, 3, unit, CALENDAR));
  });
  it.each([0, -1, 1.5, Number.NaN])('refuses a budget of %s', (budget) => expect(() => slaReading(clock(), budget, MON)).toThrow(RangeError));
});

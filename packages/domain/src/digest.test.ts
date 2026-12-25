// M04 (D-TP-70) — what one GM reads in the morning: their own open jobs that are over their SLA, near it, due
// today, or that nobody has moved for more than 3 business days. The rules are the board's and the home page's.
import { describe, expect, it } from 'vitest';
import { DIGEST_GROUPS, digestOf, type DigestJob } from './index';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const HOUR = 3_600_000;
const ME = 'gm.one@tdfb.co';
const OTHER = 'gm.two@tdfb.co';

let count = 0;
const job = (over: Partial<DigestJob> = {}): DigestJob => ({
  requestId: `req-${++count}`,
  number: `GM-${String(count).padStart(4, '0')}`,
  title: 'งาน',
  isConfidential: false,
  status: 'in_progress',
  assigneeId: ME,
  lastUpdatedAt: NOW - HOUR,
  stale: false,
  ...over,
});
const running = (near: number, over: number) => ({ clock: 'running' as const, nearAt: NOW + near * HOUR, dueAt: NOW + over * HOUR, overdueAt: NOW + over * HOUR + 1 });
const NEAR = running(-1, 5);
const OVER = running(-9, -3);
/** 09:00 now: due at 16:00, near from 10:00. */
const TODAY = running(1, 7);
const FINE = running(4, 20);

const numbers = (jobs: readonly DigestJob[], person = ME) => Object.fromEntries(digestOf(jobs, person, NOW).map((group) => [group.key, group.jobs.map((found) => found.requestId)]));

describe('digestOf', () => {
  it('the groups in this order, only the ones that have something', () => {
    const [over, near, today, stale] = [job({ sla: OVER }), job({ sla: NEAR }), job({ sla: TODAY }), job({ stale: true })];
    expect(DIGEST_GROUPS).toEqual(['over', 'near', 'today', 'stale', 'unassigned']);
    expect(digestOf([stale, today, near, over, job({ sla: FINE }), job()], ME, NOW).map((group) => group.key)).toEqual(['over', 'near', 'today', 'stale']);
    expect(numbers([near])).toEqual({ near: [near.requestId] });
    expect(digestOf([job({ sla: FINE }), job()], ME, NOW)).toEqual([]);
  });

  it('a job is in one group only: over or near says more than “nobody moved it”', () => {
    const [over, near] = [job({ sla: OVER, stale: true }), job({ sla: NEAR, stale: true })];
    expect(numbers([over, near])).toEqual({ over: [over.requestId], near: [near.requestId] });
  });

  it('mine as the main owner or as the one it was handed to; nobody else’s, and none without an owner', () => {
    const [owned, handed] = [job({ sla: OVER }), job({ sla: OVER, assigneeId: OTHER, handlerId: ME })];
    const rest = [job({ sla: OVER, assigneeId: OTHER }), job({ sla: OVER, assigneeId: undefined })];
    expect(numbers([owned, handed, ...rest]).over).toEqual([owned.requestId, handed.requestId]);
    expect(numbers([owned, handed, ...rest], OTHER).over).toEqual([handed.requestId, rest[0]!.requestId]);
  });

  it('D-TP-71: a GM Admin also reads the jobs nobody has, for the same reasons, after their own', () => {
    const nobody = { assigneeId: undefined, status: 'queued' as const };
    const [stale, today, over, near] = [job({ ...nobody, stale: true }), job({ ...nobody, sla: TODAY }), job({ ...nobody, sla: OVER }), job({ ...nobody, sla: NEAR })];
    const [own, fine, cancelled] = [job({ stale: true }), job({ ...nobody, sla: FINE }), job({ ...nobody, status: 'cancelled', cancelledAt: NOW, sla: OVER })];
    const all = [stale, today, over, near, own, fine, cancelled, job({ sla: OVER, assigneeId: OTHER })];
    const groups = digestOf(all, ME, NOW, true);
    expect(groups.map((group) => [group.key, group.jobs.map((found) => [found.requestId, found.reason])])).toEqual([
      ['stale', [[own.requestId, 'stale']]],
      ['unassigned', [[over.requestId, 'over'], [near.requestId, 'near'], [today.requestId, 'today'], [stale.requestId, 'stale']]],
    ]);
    expect(digestOf(all, ME, NOW).map((group) => group.key)).toEqual(['stale']);
  });

  it('due before midnight is told this morning: tomorrow’s digest would find it late', () => {
    const [last, next] = [job({ sla: running(9, 15 - 1 / HOUR) }), job({ sla: running(9, 15) })];
    expect(numbers([last, next])).toEqual({ today: [last.requestId] });
    // Its clock does not run: nothing is due today.
    expect(numbers([job({ sla: { ...TODAY, clock: 'paused' } })])).toEqual({});
  });

  it('a paused SLA is not “near”, but the job is still there when nobody moved it (PRD §6.9)', () => {
    const waiting = job({ status: 'waiting', sla: { clock: 'paused' } });
    expect(numbers([waiting])).toEqual({});
    expect(numbers([{ ...waiting, stale: true }])).toEqual({ stale: [waiting.requestId] });
  });

  it('over stays over while it waits or is on hold (D-TP-17)', () => {
    const held = job({ status: 'on_hold', sla: { clock: 'paused', breachedAt: NOW - HOUR } });
    expect(numbers([held])).toEqual({ over: [held.requestId] });
  });

  it('a finished or cancelled job is not in it, late or not', () => {
    const late = { clock: 'stopped' as const, breachedAt: NOW - HOUR };
    expect(numbers([job({ status: 'completed', sla: late }), job({ status: 'completed', closedAt: NOW, sla: late }), job({ status: 'cancelled', cancelledAt: NOW, sla: late })])).toEqual({});
  });

  it('stale by its threshold too, when the stored flag has not been written yet', () => {
    const passed = job({ staleThresholdAt: NOW - 1 });
    expect(numbers([passed, job({ staleThresholdAt: NOW + 1 })])).toEqual({ stale: [passed.requestId] });
  });

  it('the most urgent first: late the longest, due the soonest, still the longest', () => {
    const over = [job({ sla: running(-9, -1) }), job({ sla: { clock: 'paused', breachedAt: NOW - 8 * HOUR } }), job({ sla: running(-9, -2) })];
    const near = [job({ sla: running(-1, 6) }), job({ sla: running(-1, 2) })];
    const stale = [job({ stale: true, lastUpdatedAt: NOW - 100 * HOUR }), job({ stale: true, lastUpdatedAt: NOW - 200 * HOUR })];
    expect(numbers([...over, ...near, ...stale])).toEqual({
      over: [over[1]!.requestId, over[2]!.requestId, over[0]!.requestId],
      near: [near[1]!.requestId, near[0]!.requestId],
      stale: [stale[1]!.requestId, stale[0]!.requestId],
    });
  });

  it('says when: late since, due at, last moved', () => {
    const groups = digestOf([job({ sla: OVER }), job({ sla: { clock: 'stopped', breachedAt: 5 }, status: 'queued' }), job({ sla: NEAR }), job({ stale: true, lastUpdatedAt: 7 })], ME, NOW);
    expect(groups.map((group) => group.jobs.map((found) => found.at))).toEqual([[5, OVER.overdueAt], [NEAR.dueAt], [7]]);
  });
});

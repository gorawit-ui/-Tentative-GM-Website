// M01 — SLA rules (D-TP-15/17/19/20/22/33, C8): policies per topic × priority, the terms copied into a
// job, what stops and pauses its clock, and how a board says it. Business time itself is @gm/time.
import { describe, expect, it } from 'vitest';
import { HOUR_MS, type CalendarSnapshot } from '@gm/time';
import {
  LifecycleRejected, PRIORITIES, attachSla, changeLabels, coordinateRequest, evaluateSla, planSlaPolicies, prefilledSlaTarget,
  slaBudget, slaDisplayNow, slaPolicyKey, type Actor, type LifecycleState, type SlaFacts, type SlaTarget,
} from './index';

const at = (date: string) => Date.parse(date);
const MON = at('2026-12-14T09:00:00+07:00');
const h = (hours: number) => MON + hours * HOUR_MS;
const CALENDAR: CalendarSnapshot = { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] };
const GM: Actor = { personId: 'gm.one@tdfb.co', role: 'gm_staff' };
const STAFF: Actor = { personId: 'staff@tdfb.co', role: 'requester' };
const ONE_DAY: SlaTarget = { milestone: 'completion', amount: 1, amountUnit: 'days', unit: 'business_days' };
const facts = (over: Partial<SlaFacts> = {}): SlaFacts => ({ createdAt: MON, waits: [], holds: [], stops: [], ...over });
const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof LifecycleRejected) return error.code;
    throw error;
  }
  return undefined;
};

describe('policies', () => {
  const policy = { topic: 'asset_maintenance', priority: 'urgent', target: { ...ONE_DAY, amount: 3 }, enabled: true } as const;
  it('one per topic and priority, by master code', () => {
    expect(planSlaPolicies([policy])).toEqual([{ key: 'asset_maintenance--urgent', ...policy }]);
    expect(slaPolicyKey('asset_it', 'normal')).toBe('asset_it--normal');
  });
  it('days and hours as a budget: one business day is 24 hours on open days', () => {
    expect(slaBudget(ONE_DAY)).toBe(24 * HOUR_MS);
    expect(slaBudget({ ...ONE_DAY, amount: 4, amountUnit: 'hours' })).toBe(4 * HOUR_MS);
  });
  it.each([0, -1, 1.5, 366])('refuses %s days', (amount) => expect(codeOf(() => planSlaPolicies([{ ...policy, target: { ...ONE_DAY, amount } }]))).toBe('SLA_AMOUNT_INVALID'));
  it('refuses an empty list and the same cell twice', () => {
    expect(codeOf(() => planSlaPolicies([]))).toBe('SLA_POLICIES_EMPTY');
    expect(codeOf(() => planSlaPolicies([policy, { ...policy, enabled: false }]))).toBe('SLA_POLICY_DUPLICATE');
  });
  it('D-TP-33: the priority window is only a suggestion; “No rush” suggests nothing', () => {
    expect(PRIORITIES.map((priority) => prefilledSlaTarget(priority)?.amount)).toEqual([1, 3, 5, 7, undefined]);
    expect(prefilledSlaTarget('urgent')).toEqual({ milestone: 'completion', amount: 3, amountUnit: 'days', unit: 'business_days' });
  });
});

describe('attaching and evaluating', () => {
  it('starts when the card was created, not when it was attached (D-TP-19)', () => {
    expect(attachSla(ONE_DAY, CALENDAR, MON)).toEqual({ startedAt: MON, originalDueAt: h(24) });
  });
  const evaluate = (over: Partial<SlaFacts>, now: number, breachedAt?: number, target: SlaTarget | undefined = ONE_DAY) => evaluateSla({ target, calendar: CALENDAR, facts: facts(over), breachedAt, now })!;
  it('running, paused by a wait or a hold (D-TP-17), stopped when done', () => {
    expect(evaluate({}, h(1))).toMatchObject({ clock: 'running', dueAt: h(24) });
    expect(evaluate({ waits: [{ startedAt: h(1) }] }, h(5))).toMatchObject({ clock: 'paused', elapsed: HOUR_MS });
    expect(evaluate({ holds: [{ startedAt: h(1) }] }, h(5)).clock).toBe('paused');
    expect(evaluate({ completedAt: h(5) }, h(90))).toEqual({ clock: 'stopped', elapsed: 5 * HOUR_MS, budget: 24 * HOUR_MS });
    expect(evaluate({ cancelledAt: h(5) }, h(90)).clock).toBe('stopped');
  });
  it('reopened work goes on from what was used; the time it was finished does not count', () => {
    expect(evaluate({ stops: [{ startedAt: h(5), endedAt: h(20) }] }, h(21))).toMatchObject({ clock: 'running', elapsed: 6 * HOUR_MS, dueAt: h(39) });
  });
  it('a breach keeps the moment it happened through a pause, a cancel and new terms', () => {
    const crossed = evaluate({ holds: [{ startedAt: h(30) }] }, h(40));
    expect(crossed.breachedAt).toBe(h(24) + 1);
    expect(evaluate({ cancelledAt: h(30) }, h(40)).breachedAt).toBe(h(24) + 1);
    expect(evaluate({}, h(1), h(-9)).breachedAt).toBe(h(-9));
    expect(evaluateSla({ target: undefined, calendar: CALENDAR, facts: facts(), breachedAt: h(-9), now: h(1) })).toEqual({ clock: 'stopped', breachedAt: h(-9) });
    expect(evaluateSla({ target: undefined, calendar: CALENDAR, facts: facts(), now: h(1) })).toBeUndefined();
  });
  it('coordination: accepting is not enough; the recorded coordination stops it for good', () => {
    const target: SlaTarget = { ...ONE_DAY, milestone: 'coordination' };
    expect(evaluate({}, h(2), undefined, target).clock).toBe('running');
    expect(evaluate({ coordinatedAt: h(2), stops: [{ startedAt: h(5), endedAt: h(9) }] }, h(90), undefined, target)).toMatchObject({ clock: 'stopped', elapsed: 2 * HOUR_MS });
    expect(evaluate({ completedAt: h(3) }, h(90), undefined, target).clock).toBe('stopped');
    expect(evaluate({ coordinatedAt: h(2) }, h(3)).clock).toBe('running');
  });
  it('a clock a little behind the one that wrote the job is not an error', () => {
    expect(evaluate({}, MON - 5)).toMatchObject({ clock: 'running', elapsed: 0 });
  });
});

describe('what a card says', () => {
  const running = { clock: 'running', nearAt: h(18), dueAt: h(24), overdueAt: h(24) + 1 } as const;
  it.each([
    [undefined, h(1), 'unset'], [running, h(17), 'ok'], [running, h(18), 'near'], [running, h(24), 'near'], [running, h(24) + 1, 'over'],
    [{ clock: 'paused' }, h(90), 'paused'], [{ clock: 'paused', breachedAt: h(2) }, h(90), 'over'], [{ clock: 'stopped' }, h(90), 'ok'], [{ clock: 'stopped', breachedAt: h(2) }, h(90), 'over'],
  ] as const)('%j at %s → %s', (sla, now, shown) => expect(slaDisplayNow(sla, now)).toBe(shown));
});

describe('changing topic and priority', () => {
  const job = { source: 'web', status: 'in_progress', category: 'assets_facilities', priority: 'normal' } as const;
  it('sets both and says what changed', () => {
    expect(changeLabels(job, { actor: GM, topic: 'asset_maintenance', priority: 'urgent' })).toEqual({ topic: 'asset_maintenance', priority: 'urgent' });
    expect(changeLabels({ ...job, topic: 'asset_it' }, { actor: GM, priority: 'normal' })).toEqual({ priority: 'normal' });
  });
  it('another category, with a topic of its own or none (FU-61)', () => {
    expect(changeLabels({ ...job, topic: 'asset_it' }, { actor: GM, category: 'government_compliance', topic: 'gov_fda', priority: 'normal' })).toEqual({ category: 'government_compliance', topic: 'gov_fda', priority: 'normal' });
    expect(changeLabels({ ...job, topic: 'asset_it' }, { actor: GM, category: 'damage', priority: 'normal' })).toEqual({ category: 'damage', priority: 'normal' });
    expect(changeLabels(job, { actor: GM, category: 'assets_facilities', priority: 'urgent' })).toEqual({ priority: 'urgent' });
    expect(codeOf(() => changeLabels({ ...job, topic: 'asset_it' }, { actor: GM, category: 'damage', topic: 'asset_it', priority: 'normal' }))).toBe('TOPIC_CATEGORY_MISMATCH');
    expect(codeOf(() => changeLabels(job, { actor: GM, category: 'assets_facilities', priority: 'normal' }))).toBe('LABELS_UNCHANGED');
  });
  it.each([
    ['GM_ONLY', job, { actor: STAFF, priority: 'urgent' }],
    ['TOPIC_CATEGORY_MISMATCH', job, { actor: GM, topic: 'gov_fda', priority: 'normal' }],
    ['LABELS_UNCHANGED', job, { actor: GM, priority: 'normal' }],
    ['INVALID_TRANSITION', { ...job, status: 'completed' }, { actor: GM, priority: 'urgent' }],
  ] as const)('%s', (code, state, command) => expect(codeOf(() => changeLabels(state, command))).toBe(code));
});

describe('ประสานช่างแล้ว', () => {
  const state: LifecycleState = { source: 'web', status: 'in_progress', lastUpdatedAt: MON, completionCycleId: 0 };
  it('records when, keeps the status, and is GM progress (PRD §6.4)', () => {
    const { state: next, event } = coordinateRequest(state, { actor: GM, now: h(2), note: ' นัดช่างพรุ่งนี้ ' });
    expect(next).toEqual({ ...state, coordinatedAt: h(2), lastUpdatedAt: h(2) });
    expect(event).toEqual({ kind: 'coordinated', at: h(2), actorId: GM.personId, note: 'นัดช่างพรุ่งนี้' });
  });
  it.each([
    ['GM_ONLY', state, { actor: STAFF, note: 'x' }], ['NOTE_REQUIRED', state, { actor: GM, note: ' ' }],
    ['INVALID_TRANSITION', { ...state, status: 'queued' }, { actor: GM, note: 'x' }],
    ['ALREADY_COORDINATED', { ...state, coordinatedAt: MON }, { actor: GM, note: 'x' }],
  ] as const)('%s', (code, from, command) => expect(codeOf(() => coordinateRequest(from, { ...command, now: h(2) }))).toBe(code));
});

// Trello Pivot D-TP-8 / D-TP-17 / D-TP-28: `on_hold` — a GM pauses a request on purpose (label `Hold`).
// Separate from `waiting` (no party is waited on). Fixture people are synthetic.
import { describe, expect, it } from 'vitest';
import type { Instant } from '@gm/time';
import {
  LifecycleRejected,
  acceptRequest,
  cancelRequest,
  completeRequest,
  holdRequest,
  releaseAssignment,
  releaseHold,
  OPEN_STATUSES,
  REQUEST_STATUSES,
  isOpenStatus,
  type Actor,
  type LifecycleState,
} from './index';

const GM: Actor = { personId: 'person-gm-01', role: 'gm_staff' };
const VIEWER: Actor = { personId: 'person-viewer-01', role: 'viewer' };
const bkk = (date: string, time: string): Instant => Date.parse(`${date}T${time}:00+07:00`);
const CREATED = bkk('2027-01-04', '09:00');
const HOLD_AT = bkk('2027-01-05', '10:00');
const RELEASE_AT = bkk('2027-01-07', '15:00');

const state = (overrides: Partial<LifecycleState> = {}): LifecycleState => ({
  source: 'trello',
  status: 'in_progress',
  assigneeId: GM.personId,
  lastUpdatedAt: CREATED,
  completionCycleId: 0,
  ...overrides,
});

function rejectionCode(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof LifecycleRejected) return error.code;
    throw error;
  }
  throw new Error('expected LifecycleRejected');
}

describe('on_hold is a request status (D-TP-8)', () => {
  it('sits between waiting and completed in the status list', () => {
    expect(REQUEST_STATUSES).toEqual(['queued', 'in_progress', 'waiting', 'on_hold', 'completed', 'cancelled']);
  });
  it('is an open status: on the board, counted, stale-checked and released with an inactive assignee (D-TP-17)', () => {
    expect(OPEN_STATUSES).toEqual(['queued', 'in_progress', 'waiting', 'on_hold']);
    expect(REQUEST_STATUSES.filter(isOpenStatus)).toEqual(OPEN_STATUSES);
  });
});

describe('holdRequest: GM pauses a request', () => {
  it('in_progress → on_hold, remembers where it came from and when, counts as GM progress', () => {
    const { state: held, event } = holdRequest(state(), { actor: GM, now: HOLD_AT, reason: '  รออนุมัติงบ  ' });
    expect(held).toEqual({ ...state(), status: 'on_hold', heldFromStatus: 'in_progress', holdStartedAt: HOLD_AT, lastUpdatedAt: HOLD_AT });
    expect(event).toEqual({ kind: 'held', at: HOLD_AT, actorId: GM.personId, heldFromStatus: 'in_progress', reason: 'รออนุมัติงบ' });
  });
  it('queued → on_hold; the reason is optional', () => {
    const { state: held, event } = holdRequest(state({ status: 'queued' }), { actor: GM, now: HOLD_AT });
    expect(held.heldFromStatus).toBe('queued');
    expect(event).not.toHaveProperty('reason');
  });
  it('not from waiting, completed, cancelled or on_hold (Q-TP-5: Trello change goes to the conflict inbox)', () => {
    for (const status of ['waiting', 'completed', 'cancelled'] as const) {
      expect(rejectionCode(() => holdRequest(state({ status }), { actor: GM, now: HOLD_AT }))).toBe('INVALID_TRANSITION');
    }
    const held = holdRequest(state(), { actor: GM, now: HOLD_AT }).state;
    expect(rejectionCode(() => holdRequest(held, { actor: GM, now: RELEASE_AT }))).toBe('INVALID_TRANSITION');
  });
  it('GM only', () => {
    expect(rejectionCode(() => holdRequest(state(), { actor: VIEWER, now: HOLD_AT }))).toBe('GM_ONLY');
  });
});

describe('releaseHold: back to where it was', () => {
  const held = (from: 'queued' | 'in_progress', overrides: Partial<LifecycleState> = {}) =>
    holdRequest(state({ status: from, ...overrides }), { actor: GM, now: HOLD_AT }).state;

  it('returns to in_progress and reports the ended hold interval for the SLA pause', () => {
    const { state: released, event } = releaseHold(held('in_progress'), { actor: GM, now: RELEASE_AT });
    expect(released).toEqual({ ...state(), lastUpdatedAt: RELEASE_AT });
    expect(event).toEqual({
      kind: 'hold_released',
      at: RELEASE_AT,
      actorId: GM.personId,
      endedHoldInterval: { startedAt: HOLD_AT, releasedAt: RELEASE_AT },
    });
  });
  it('returns to queued when it was queued, or when nobody is assigned any more', () => {
    expect(releaseHold(held('queued'), { actor: GM, now: RELEASE_AT }).state.status).toBe('queued');
    const unassigned = releaseAssignment(held('in_progress'), { personId: GM.personId, now: RELEASE_AT });
    expect(unassigned?.state).toMatchObject({ status: 'on_hold', heldFromStatus: 'queued' });
    expect(unassigned?.state).not.toHaveProperty('assigneeId');
    expect(releaseHold(unassigned!.state, { actor: GM, now: RELEASE_AT }).state.status).toBe('queued');
  });
  it('only from on_hold, GM only', () => {
    expect(rejectionCode(() => releaseHold(state(), { actor: GM, now: RELEASE_AT }))).toBe('INVALID_TRANSITION');
    expect(rejectionCode(() => releaseHold(held('in_progress'), { actor: VIEWER, now: RELEASE_AT }))).toBe('GM_ONLY');
  });
});

describe('other commands on a held request', () => {
  const held = holdRequest(state(), { actor: GM, now: HOLD_AT }).state;
  it('cancel (archive on Trello) ends the hold and keeps the interval in the event', () => {
    const { state: cancelled, event } = cancelRequest(held, { actor: GM, now: RELEASE_AT, reason: 'archive ใน Trello' });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled).not.toHaveProperty('heldFromStatus');
    expect(cancelled).not.toHaveProperty('holdStartedAt');
    expect(event.endedHoldInterval).toEqual({ startedAt: HOLD_AT, releasedAt: RELEASE_AT });
  });
  it('accept and complete need the hold released first', () => {
    expect(rejectionCode(() => acceptRequest(held, { actor: GM, now: RELEASE_AT }))).toBe('INVALID_TRANSITION');
    expect(rejectionCode(() => completeRequest(held, { actor: GM, now: RELEASE_AT, resolutionSummary: 'เสร็จ' }))).toBe('INVALID_TRANSITION');
  });
  it('commands do not mutate their input', () => {
    const input = Object.freeze(state());
    holdRequest(input, { actor: GM, now: HOLD_AT });
    expect(input).toEqual(state());
  });
});

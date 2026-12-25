// FU-04 / U04 (D-TP-50): `assign` — a GM gives a request to a GM. Part 6 §6.6 “assign: ตรวจ effective leave ณ
// server now”, A3: someone on leave may be chosen, but the screen must say so. People are synthetic.
import { describe, expect, it } from 'vitest';
import type { Instant } from '@gm/time';
import { LifecycleRejected, assignRequest, type Actor, type GmMember, type LifecycleState, type RequestStatus } from './index';

const GM: Actor = { personId: 'person-gm-01', role: 'gm_staff' };
const ADMIN: Actor = { personId: 'person-gm-09', role: 'gm_admin' };
const VIEWER: Actor = { personId: 'person-viewer-01', role: 'viewer' };
const bkk = (date: string, time: string): Instant => Date.parse(`${date}T${time}:00+07:00`);
const CREATED = bkk('2027-01-04', '09:00');
const NOW = bkk('2027-01-05', '10:00');

const member = (personId: string, over: Partial<GmMember> = {}): GmMember => ({ personId, active: true, ...over });
const onLeave = (personId: string, leaveEndsOn?: string): GmMember =>
  member(personId, { profile: { personId, presenceStatus: { kind: 'on_leave' }, presenceUpdatedAt: bkk('2027-01-05', '08:00'), ...(leaveEndsOn === undefined ? {} : { leaveEndsOn }) } });
const TWO = 'person-gm-02';

const state = (over: Partial<LifecycleState> = {}): LifecycleState => ({
  source: 'web',
  status: 'in_progress',
  assigneeId: GM.personId,
  lastUpdatedAt: CREATED,
  completionCycleId: 0,
  ...over,
});

function code(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof LifecycleRejected) return error.code;
    throw error;
  }
  throw new Error('expected LifecycleRejected');
}

describe('assignRequest', () => {
  it('changes the one person responsible, says who had it, and counts as GM progress', () => {
    const { state: next, event, assigneeOnLeave } = assignRequest(state(), { actor: GM, now: NOW, assignee: member(TWO) });
    expect(next).toEqual({ ...state(), assigneeId: TWO, lastUpdatedAt: NOW });
    expect(event).toEqual({ kind: 'assigned', at: NOW, actorId: GM.personId, assigneeId: TWO, previousAssigneeId: GM.personId });
    expect(assigneeOnLeave).toBe(false);
  });

  it('a request nobody has: no previous person; it still waits in the queue to be accepted', () => {
    const { assigneeId: _none, ...unassigned } = state({ status: 'queued' });
    const { state: next, event } = assignRequest(unassigned, { actor: ADMIN, now: NOW, assignee: member(TWO) });
    expect(next).toMatchObject({ status: 'queued', assigneeId: TWO });
    expect(event).not.toHaveProperty('previousAssigneeId');
  });

  it.each<RequestStatus>(['queued', 'in_progress', 'waiting', 'on_hold'])('%s keeps its status and everything else', (status) => {
    const held = status === 'on_hold' ? { heldFromStatus: 'in_progress' as const, holdStartedAt: CREATED } : {};
    const before = state({ status, ...held });
    expect(assignRequest(before, { actor: GM, now: NOW, assignee: member(TWO) }).state).toEqual({ ...before, assigneeId: TWO, lastUpdatedAt: NOW });
  });

  it.each<RequestStatus>(['completed', 'cancelled'])('%s is past the work', (status) => {
    expect(code(() => assignRequest(state({ status }), { actor: GM, now: NOW, assignee: member(TWO) }))).toBe('INVALID_TRANSITION');
  });

  it('someone on leave can be chosen, and the result says so (A3)', () => {
    expect(assignRequest(state(), { actor: GM, now: NOW, assignee: onLeave(TWO, '2027-01-08') })).toMatchObject({ assigneeOnLeave: true, state: { assigneeId: TWO } });
    // Leave of one day (no end date) ends with the day.
    expect(assignRequest(state(), { actor: GM, now: bkk('2027-01-06', '09:00'), assignee: onLeave(TWO) }).assigneeOnLeave).toBe(false);
  });

  it('a GM on leave taking a request themself is not warned (D-S07-4)', () => {
    const before = state({ status: 'queued', assigneeId: TWO });
    expect(assignRequest(before, { actor: GM, now: NOW, assignee: onLeave(GM.personId, '2027-01-08') })).toMatchObject({ assigneeOnLeave: false, state: { assigneeId: GM.personId } });
  });

  it.each([
    ['not a GM (unknown to the GM list)', undefined],
    ['a GM who is switched off', member(TWO, { active: false })],
  ])('refuses %s', (_label, assignee) => {
    expect(code(() => assignRequest(state(), { actor: GM, now: NOW, assignee }))).toBe('ASSIGNEE_NOT_AVAILABLE');
  });

  it('refuses the person who already has it: nothing would change', () => {
    expect(code(() => assignRequest(state({ assigneeId: TWO }), { actor: GM, now: NOW, assignee: member(TWO) }))).toBe('ALREADY_ASSIGNED');
  });

  it('only a GM', () => {
    expect(code(() => assignRequest(state(), { actor: VIEWER, now: NOW, assignee: member(TWO) }))).toBe('GM_ONLY');
  });
});

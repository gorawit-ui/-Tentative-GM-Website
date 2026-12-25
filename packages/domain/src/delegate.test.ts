// U10 (D-TP-52, D-TP-54, D-TP-59): “จ่ายงาน” — the main owner stays and a second GM does the work; “โอนงาน”
// (assign) replaces the main owner. One request, one status, one SLA clock. People are synthetic.
import { describe, expect, it } from 'vitest';
import type { Instant } from '@gm/time';
import {
  LifecycleRejected,
  acceptRequest,
  assignRequest,
  cancelRequest,
  completeRequest,
  currentWork,
  delegateRequest,
  holdRequest,
  ownerIds,
  releaseAssignment,
  releaseHold,
  reopenRequest,
  type Actor,
  type GmMember,
  type LifecycleState,
  type RequestStatus,
} from './index';

const bkk = (date: string, time: string): Instant => Date.parse(`${date}T${time}:00+07:00`);
const CREATED = bkk('2027-01-04', '09:00');
const NOW = bkk('2027-01-05', '10:00');
const MAIN = 'person-gm-01';
const DOER = 'person-gm-02';
const THIRD = 'person-gm-03';
const gm = (personId: string): Actor => ({ personId, role: 'gm_staff' });
const VIEWER: Actor = { personId: 'person-viewer-01', role: 'viewer' };
const member = (personId: string, over: Partial<GmMember> = {}): GmMember => ({ personId, active: true, ...over });
const onLeave = (personId: string): GmMember => member(personId, { profile: { personId, presenceStatus: { kind: 'on_leave' }, presenceUpdatedAt: NOW, leaveEndsOn: '2027-01-08' } });

const state = (over: Partial<LifecycleState> = {}): LifecycleState => ({ source: 'web', status: 'in_progress', assigneeId: MAIN, lastUpdatedAt: CREATED, completionCycleId: 0, ...over });
const shared = (over: Partial<LifecycleState> = {}) => state({ handlerId: DOER, ...over });
const give = (from: LifecycleState, handlerId: string | undefined, by = MAIN, handler: GmMember | undefined = handlerId === undefined ? undefined : member(handlerId)) =>
  delegateRequest(from, { actor: gm(by), now: NOW, handlerId, handler });

function code(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof LifecycleRejected) return error.code;
    throw error;
  }
  throw new Error('expected LifecycleRejected');
}

describe('delegateRequest (จ่ายงาน)', () => {
  it('adds the second person; the main owner, the status and everything else stay', () => {
    const { state: next, event, handlerOnLeave } = give(state(), DOER);
    expect(next).toEqual({ ...state(), handlerId: DOER, lastUpdatedAt: NOW });
    expect(event).toEqual({ kind: 'delegated', at: NOW, actorId: MAIN, handlerId: DOER });
    expect(handlerOnLeave).toBe(false);
  });

  it.each<RequestStatus>(['queued', 'in_progress', 'waiting', 'on_hold'])('%s keeps its status', (status) => {
    const before = state({ status, ...(status === 'on_hold' ? { heldFromStatus: 'in_progress' as const, holdStartedAt: CREATED } : {}) });
    expect(give(before, DOER).state).toEqual({ ...before, handlerId: DOER, lastUpdatedAt: NOW });
  });

  it.each<RequestStatus>(['completed', 'cancelled'])('%s is past the work', (status) => {
    expect(code(() => give(state({ status }), DOER))).toBe('INVALID_TRANSITION');
  });

  it('to someone else, or back to the main owner alone: who had it is in the event', () => {
    expect(give(shared(), THIRD, DOER)).toMatchObject({ state: { assigneeId: MAIN, handlerId: THIRD }, event: { handlerId: THIRD, previousHandlerId: DOER, actorId: DOER } });
    const { state: alone, event } = give(shared(), undefined);
    expect(alone).toEqual({ ...state(), lastUpdatedAt: NOW });
    expect(alone).not.toHaveProperty('handlerId');
    expect(event).toEqual({ kind: 'delegated', at: NOW, actorId: MAIN, previousHandlerId: DOER });
  });

  it('refuses a request nobody has: a main owner is chosen first', () => {
    const { assigneeId: _none, ...nobody } = state({ status: 'queued' });
    expect(code(() => give(nobody, DOER))).toBe('NO_MAIN_OWNER');
  });

  it('refuses the main owner, the same second person again, and taking out nobody', () => {
    expect(code(() => give(state(), MAIN))).toBe('ALREADY_ASSIGNED');
    expect(code(() => give(shared(), DOER))).toBe('ALREADY_ASSIGNED');
    expect(code(() => give(state(), undefined))).toBe('NOT_DELEGATED');
  });

  it('only an active GM, chosen by a GM; someone on leave may be chosen and the result says so', () => {
    expect(code(() => delegateRequest(state(), { actor: gm(MAIN), now: NOW, handlerId: DOER, handler: undefined }))).toBe('ASSIGNEE_NOT_AVAILABLE');
    expect(code(() => give(state(), DOER, MAIN, member(DOER, { active: false })))).toBe('ASSIGNEE_NOT_AVAILABLE');
    expect(code(() => delegateRequest(state(), { actor: VIEWER, now: NOW, handlerId: DOER, handler: member(DOER) }))).toBe('GM_ONLY');
    expect(give(state(), DOER, MAIN, onLeave(DOER)).handlerOnLeave).toBe(true);
    expect(give(state(), DOER, DOER, onLeave(DOER)).handlerOnLeave).toBe(false);
  });
});

describe('the other commands on a request with two people', () => {
  it('the second person accepts it as it is: no take-over, the main owner stays', () => {
    const { state: next, event } = acceptRequest(shared({ status: 'queued' }), { actor: gm(DOER), now: NOW });
    expect(next).toMatchObject({ status: 'in_progress', assigneeId: MAIN, handlerId: DOER });
    expect(event).toEqual({ kind: 'accepted', at: NOW, actorId: DOER });
  });

  it('a third GM still has to say it is a take-over, and replaces the main owner only', () => {
    const queued = shared({ status: 'queued' });
    expect(code(() => acceptRequest(queued, { actor: gm(THIRD), now: NOW }))).toBe('TAKEOVER_CONFIRMATION_REQUIRED');
    expect(acceptRequest(queued, { actor: gm(THIRD), now: NOW, takeOver: true })).toMatchObject({ state: { assigneeId: THIRD, handlerId: DOER }, event: { previousAssigneeId: MAIN } });
  });

  it('either of them completes or cancels the whole request; reopened, both still have it', () => {
    for (const by of [MAIN, DOER]) {
      const done = completeRequest(shared(), { actor: gm(by), now: NOW, resolutionSummary: 'เปลี่ยนหลอดไฟแล้ว', confirmationCalendar: { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] } as never });
      expect(done.state).toMatchObject({ status: 'completed', closedAt: NOW, assigneeId: MAIN, handlerId: DOER });
      expect(reopenRequest(done.state, { actor: gm(by), now: NOW, reason: 'ยังไม่ติด' }).state).toMatchObject({ assigneeId: MAIN, handlerId: DOER });
    }
    expect(cancelRequest(shared(), { actor: gm(DOER), now: NOW, reason: 'ซ้ำ' }).state).toMatchObject({ status: 'cancelled', assigneeId: MAIN, handlerId: DOER });
  });

  it('a hold and its release keep both', () => {
    const held = holdRequest(shared(), { actor: gm(DOER), now: NOW, reason: undefined }).state;
    expect(releaseHold(held, { actor: gm(MAIN), now: NOW + 1 }).state).toMatchObject({ status: 'in_progress', assigneeId: MAIN, handlerId: DOER });
  });

  it('โอนงาน changes the main owner; given to the second person, one person has it again', () => {
    const assign = (to: string) => assignRequest(shared(), { actor: gm(MAIN), now: NOW, assignee: member(to) }).state;
    expect(assign(THIRD)).toMatchObject({ assigneeId: THIRD, handlerId: DOER });
    expect(assign(DOER)).toMatchObject({ assigneeId: DOER });
    expect(assign(DOER)).not.toHaveProperty('handlerId');
  });
});

describe('an account switched off (D-A10-2) on a request with two people', () => {
  it('the main owner: the second person becomes the main owner and the work goes on', () => {
    for (const status of ['queued', 'in_progress', 'waiting'] as const) {
      const result = releaseAssignment(shared({ status }), { personId: MAIN, now: NOW });
      expect(result?.state).toEqual(state({ status, assigneeId: DOER }));
      expect(result?.event).toEqual({ kind: 'assigned', at: NOW, actorId: 'system', assigneeId: DOER, previousAssigneeId: MAIN, reason: 'ASSIGNEE_INACTIVE' });
    }
    const held = shared({ status: 'on_hold', heldFromStatus: 'in_progress', holdStartedAt: CREATED });
    expect(releaseAssignment(held, { personId: MAIN, now: NOW })?.state).toMatchObject({ heldFromStatus: 'in_progress', assigneeId: DOER });
  });

  it('the second person: only they go, the clock of GM progress does not move', () => {
    const result = releaseAssignment(shared(), { personId: DOER, now: NOW });
    expect(result?.state).toEqual(state());
    expect(result?.event).toEqual({ kind: 'delegated', at: NOW, actorId: 'system', previousHandlerId: DOER, reason: 'ASSIGNEE_INACTIVE' });
    expect(releaseAssignment(shared({ status: 'completed' }), { personId: DOER, now: NOW })).toBeUndefined();
  });
});

describe('who has the request', () => {
  it('ownerIds: the main owner first, then the second person', () => {
    expect(ownerIds(shared())).toEqual([MAIN, DOER]);
    expect(ownerIds(state())).toEqual([MAIN]);
    expect(ownerIds({})).toEqual([]);
  });

  it('“กำลังทำตอนนี้” of the second person falls back to it like the main owner’s', () => {
    const requests = [{ id: 'req-1', source: 'web' as const, status: 'in_progress' as const, summaryTitle: 'ซ่อมไฟ', isConfidential: false, assigneeId: MAIN, handlerId: DOER, lastUpdatedAt: NOW }];
    const work = (personId: string) => currentWork({ personId, presenceStatus: { kind: 'unspecified' } }, { requests, viewerCanSeeDetail: () => true }).kind;
    expect([MAIN, DOER, THIRD].map(work)).toEqual(['latest_in_progress', 'latest_in_progress', 'none']);
  });
});

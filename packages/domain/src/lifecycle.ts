// Lifecycle commands (S05): accept, complete, confirm, not resolved, auto-close, cancel, reopen
// (F04, F06, PRD §6.5, US-08/09, C2, C5, Part 6 §6.6/§6.9). Pure: callers pass `now` and the
// calendar snapshot; persistence, revision checks and notifications are elsewhere.
// Waiting / follow-up / waiting-party response belong to S06; first assignment and leave to S07.
// U04 / FU-04 (D-TP-50): `assignRequest` — a GM gives an open request to a GM.
import { autoCloseDue, type CalendarSnapshot, type Instant } from '@gm/time';
import {
  OPEN_STATUSES,
  reject,
  requireGmActor,
  requireReason,
  requireStatus,
  requireWritable,
  type RequestStatus,
} from './command-guards';
import { isOnLeave } from './presence';
import type { Actor } from './request-creation';
import type { GmMember } from './routing';
import { endWaitingInterval, type EndedWaitingInterval } from './waiting';

export { LifecycleRejected, OPEN_STATUSES, REQUEST_STATUSES, isOpenStatus, type OpenStatus, type RequestStatus } from './command-guards';

/** How a completed request was closed; history keeps them apart (F06). */
export type ClosureKind = 'requester_confirmed' | 'auto_closed' | 'gm_closed';

export interface LifecycleState {
  readonly source: 'web' | 'trello';
  readonly status: RequestStatus;
  /** Present only for a real requester account; decides whether completion needs confirmation (F06). */
  readonly requesterId?: string;
  /** The GM responsible (“เจ้าของหลัก”). */
  readonly assigneeId?: string;
  /** U10 (D-TP-52): the GM it was handed to (“ผู้รับงานต่อ”) — never without a main owner, never the same person. */
  readonly handlerId?: string;
  /** GM progress clock used for stale (Part 6 §6.4.1). */
  readonly lastUpdatedAt: Instant;
  /** Completion round (`completion_cycle_id`); 0 before the first completion, never reset. */
  readonly completionCycleId: number;
  readonly completedAt?: Instant;
  /** Calendar copied when the confirmation wait starts (Part 6 §6.7). */
  readonly confirmationCalendarSnapshot?: CalendarSnapshot;
  readonly autoCloseDueAt?: Instant;
  readonly closedAt?: Instant;
  readonly closureKind?: ClosureKind;
  readonly cancelledAt?: Instant;
  /** D-TP-8: present only while `on_hold` — the status a release returns to. */
  readonly heldFromStatus?: HeldFromStatus;
  /** D-TP-17: start of the open hold (pauses the SLA); present only while `on_hold`. */
  readonly holdStartedAt?: Instant;
  /** M01: when a technician was arranged (“ประสานช่างแล้ว”); once per request, kept through reopening. */
  readonly coordinatedAt?: Instant;
}

/** Statuses a hold can start from (D-TP-8; not from waiting — Q-TP-5). */
export type HeldFromStatus = 'queued' | 'in_progress';
/** A finished hold, for the SLA pause (`@gm/time` HoldInterval) and history. */
export interface EndedHoldInterval {
  readonly startedAt: Instant;
  readonly releasedAt: Instant;
}

export type LifecycleEventKind =
  | 'accepted'
  /** D-TP-50: a GM made someone (or themself) responsible; the status does not change. */
  | 'assigned'
  /** U10 (D-TP-59): “จ่ายงาน” — a second GM was added, changed or taken out; GM only, the status does not change. */
  | 'delegated'
  | 'completed'
  | 'closed'
  | 'not_resolved'
  | 'cancelled'
  | 'reopened'
  /** D-A10-2: the assignee's account was switched off; the request waits for any GM again. */
  | 'unassigned'
  /** D-TP-8: GM put the request on hold / released it. */
  | 'held'
  | 'hold_released'
  /** M01 (PRD US-06): a technician was arranged; the status does not change. */
  | 'coordinated';

/** History entry produced by a command (the caller persists it). */
export interface LifecycleEvent {
  readonly kind: LifecycleEventKind;
  readonly at: Instant;
  /** Person ID, or 'system' for the auto-close tick. */
  readonly actorId: string;
  readonly completionCycleId?: number;
  readonly closureKind?: ClosureKind;
  readonly reason?: string;
  readonly resolutionSummary?: string;
  /** D-TP-50: who is responsible after `assigned`. */
  readonly assigneeId?: string;
  /** Who had the request before: a take-over (D-S05-5), `assigned` or `unassigned`. */
  readonly previousAssigneeId?: string;
  /** U10: the second person after `delegated` (none = taken out), and who was before. */
  readonly handlerId?: string;
  readonly previousHandlerId?: string;
  /** Cancel from waiting closes the open waiting interval (S06). */
  readonly endedWaitingInterval?: EndedWaitingInterval;
  /** D-TP-8: where a hold started from. */
  readonly heldFromStatus?: HeldFromStatus;
  /** D-TP-17: release or cancel ends the open hold. */
  readonly endedHoldInterval?: EndedHoldInterval;
  /** M01: who was arranged and what was agreed (GM only). */
  readonly note?: string;
}

/** Commands return the whole request with only lifecycle fields changed, so history-adjacent
 * fields such as `sla_breached_at` survive cancel/reopen (US-09). */
export interface LifecycleResult<S extends LifecycleState = LifecycleState> {
  readonly state: S;
  readonly event: LifecycleEvent;
}

export type AutoCloseSkipReason =
  | 'not_completed'
  | 'already_closed'
  | 'stale_completion_cycle'
  | 'not_due';

export type AutoCloseResult<S extends LifecycleState = LifecycleState> =
  | { readonly applied: true; readonly state: S; readonly event: LifecycleEvent }
  | { readonly applied: false; readonly state: S; readonly skipReason: AutoCloseSkipReason };


export interface ActorCommand {
  readonly actor: Actor;
  readonly now: Instant;
}

/** Fields that belong to one completion or cancellation and are cleared when the request moves on. */
type RoundField =
  | 'completedAt'
  | 'confirmationCalendarSnapshot'
  | 'autoCloseDueAt'
  | 'closedAt'
  | 'closureKind'
  | 'cancelledAt';

/** Copy of `state` without the given round fields (absent, never `undefined`); history keeps the old values. */
function without<S extends LifecycleState>(state: S, fields: readonly RoundField[]): S {
  const dropped: readonly string[] = fields;
  return Object.fromEntries(Object.entries(state).filter(([key]) => !dropped.includes(key))) as S;
}

const CURRENT_ROUND: readonly RoundField[] = [
  'completedAt',
  'confirmationCalendarSnapshot',
  'autoCloseDueAt',
  'closedAt',
  'closureKind',
  'cancelledAt',
];

/** Requester answers (F06): only the real requester, on the current, still-open completion cycle. */
function requireOpenConfirmation(state: LifecycleState, actor: Actor, completionCycleId: number): void {
  requireWritable(state);
  if (state.requesterId === undefined || actor.personId !== state.requesterId) {
    reject('REQUESTER_ONLY', 'Only the requester can confirm or report not resolved');
  }
  if (state.status !== 'completed') reject('NOT_AWAITING_CONFIRMATION', 'The request is not awaiting confirmation');
  if (state.closedAt !== undefined) reject('ALREADY_CLOSED', 'The request is already closed');
  if (completionCycleId !== state.completionCycleId) {
    reject('STALE_COMPLETION_CYCLE', 'The answer refers to an earlier completion');
  }
}

/** U10: the GMs who have a request — the main owner, then the second person. */
export function ownerIds(request: { readonly assigneeId?: string | undefined; readonly handlerId?: string | undefined }): readonly string[] {
  return [request.assigneeId, request.handlerId].filter((id) => id !== undefined);
}

/** D-A10-2: statuses whose assignee is still working on the request (completed waits for the requester). */
const RELEASED_STATUSES: readonly RequestStatus[] = OPEN_STATUSES;

/**
 * D-A10-2: the Admin switched off `personId`, a GM still assigned to this request — it becomes
 * “ยังไม่มอบหมาย”: no assignee; in progress goes back to queued; waiting keeps waiting on the same
 * party (the interval is not touched); on hold stays on hold but will be released to queued. Not GM progress, so the stale clock does not move. Nothing to do
 * (undefined) when the request is someone else's, already unassigned or past the work (Trello cards
 * included, D-TP-2) —
 * so running it again is harmless.
 * U10 (D-TP-59): with a second person, they become the main owner and the work goes on as it was; a
 * second person switched off is only taken out.
 */
export function releaseAssignment<S extends LifecycleState>(
  state: S,
  command: { readonly personId: string; readonly now: Instant; /** Why, when it is not the Admin who switched them off. */ readonly reason?: string | undefined },
): LifecycleResult<S> | undefined {
  if (!ownerIds(state).includes(command.personId) || !RELEASED_STATUSES.includes(state.status)) return undefined;
  const { assigneeId: previousAssigneeId, handlerId, ...rest } = state;
  const event = { at: command.now, actorId: 'system', reason: command.reason ?? 'ASSIGNEE_INACTIVE' };
  if (handlerId === command.personId) return { state: { ...rest, assigneeId: previousAssigneeId } as S, event: { kind: 'delegated', ...event, previousHandlerId: handlerId } };
  if (handlerId !== undefined) return { state: { ...rest, assigneeId: handlerId } as S, event: { kind: 'assigned', ...event, assigneeId: handlerId, previousAssigneeId: command.personId } };
  return {
    state: {
      ...rest,
      status: state.status === 'in_progress' ? 'queued' : state.status,
      ...(state.heldFromStatus === undefined ? {} : { heldFromStatus: 'queued' }),
    } as S,
    event: { kind: 'unassigned', ...event, previousAssigneeId: command.personId },
  };
}

export function acceptRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & {
    /** D-S05-5: explicit confirmation to take over a request assigned to another GM. */
    readonly takeOver?: boolean | undefined;
  },
): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['queued'], 'accept');
  const previousAssigneeId = state.assigneeId;
  const { personId } = command.actor;
  // U10: the second person accepts for both; the main owner stays.
  const takesOver = previousAssigneeId !== undefined && !ownerIds(state).includes(personId);
  if (takesOver && command.takeOver !== true) {
    reject('TAKEOVER_CONFIRMATION_REQUIRED', 'The request is assigned to another GM; confirm the take-over explicitly');
  }
  return {
    state: { ...state, status: 'in_progress', assigneeId: state.handlerId === personId ? previousAssigneeId : personId, lastUpdatedAt: command.now },
    event: {
      kind: 'accepted',
      at: command.now,
      actorId: personId,
      ...(takesOver ? { previousAssigneeId } : {}),
    },
  };
}

/**
 * D-TP-50 (FU-04, Part 6 §6.6 `assign`): one active GM becomes responsible for an open request. The
 * status stays (a queued one still waits for them to accept it), and nothing else of the request
 * changes. Someone on leave now may be chosen; the result says so for the screen to show (A3) — not
 * for a GM taking it themself (D-S07-4). A GM action, so `last_updated_at` moves (D-S05-3).
 * U10 (“โอนงาน”): only the main owner changes; when the second person gets it, one person has it again.
 */
export function assignRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & {
    /** The chosen person among the GMs, as the server reads them now; `undefined` = not a GM. */
    readonly assignee: GmMember | undefined;
  },
): LifecycleResult<S> & { readonly assigneeOnLeave: boolean } {
  const { actor, now, assignee } = command;
  requireWritable(state);
  requireGmActor(actor);
  requireStatus(state, OPEN_STATUSES, 'assign');
  if (assignee === undefined || !assignee.active) reject('ASSIGNEE_NOT_AVAILABLE', 'Only an active GM can be responsible for a request');
  const previousAssigneeId = state.assigneeId;
  if (previousAssigneeId === assignee.personId) reject('ALREADY_ASSIGNED', 'This GM is already responsible for the request');
  const { handlerId, ...rest } = state;
  return {
    state: { ...rest, ...(handlerId === undefined || handlerId === assignee.personId ? {} : { handlerId }), assigneeId: assignee.personId, lastUpdatedAt: now } as S,
    event: {
      kind: 'assigned',
      at: now,
      actorId: actor.personId,
      assigneeId: assignee.personId,
      ...(previousAssigneeId === undefined ? {} : { previousAssigneeId }),
    },
    assigneeOnLeave: assignee.personId !== actor.personId && isOnLeave(assignee.profile, now),
  };
}

/**
 * U10 (D-TP-52/54, “จ่ายงาน”): the main owner stays and one more active GM does the work; without
 * `handlerId` the second person is taken out. Nothing else changes, not even the SLA. The same rules as
 * `assignRequest` for who may be chosen and for leave.
 */
export function delegateRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & {
    readonly handlerId: string | undefined;
    /** That person among the GMs, as the server reads them now; `undefined` = not a GM. */
    readonly handler: GmMember | undefined;
  },
): LifecycleResult<S> & { readonly handlerOnLeave: boolean } {
  const { actor, now, handlerId, handler } = command;
  requireWritable(state);
  requireGmActor(actor);
  requireStatus(state, OPEN_STATUSES, 'delegate');
  if (state.assigneeId === undefined) reject('NO_MAIN_OWNER', 'Choose who is responsible before handing the request on');
  const { handlerId: previousHandlerId, ...rest } = state;
  if (handlerId === undefined && previousHandlerId === undefined) reject('NOT_DELEGATED', 'Nobody else has this request');
  if (handlerId !== undefined) {
    if (handler === undefined || !handler.active) reject('ASSIGNEE_NOT_AVAILABLE', 'Only an active GM can be given a request');
    if (ownerIds(state).includes(handlerId)) reject('ALREADY_ASSIGNED', 'This GM already has the request');
  }
  return {
    state: { ...rest, ...(handlerId === undefined ? {} : { handlerId }), lastUpdatedAt: now } as S,
    event: {
      kind: 'delegated',
      at: now,
      actorId: actor.personId,
      ...(handlerId === undefined ? {} : { handlerId }),
      ...(previousHandlerId === undefined ? {} : { previousHandlerId }),
    },
    handlerOnLeave: handlerId !== undefined && handlerId !== actor.personId && isOnLeave(handler?.profile, now),
  };
}

/**
 * M01 (PRD US-06, Part 6 §6.6 `coordinateTechnician`): the GM arranged a technician. Accepting is not that,
 * so it is recorded on its own, once, with who or what was agreed. GM progress (PRD §6.4).
 */
export function coordinateRequest<S extends LifecycleState>(state: S, command: ActorCommand & { readonly note: string }): LifecycleResult<S> {
  const { actor, now } = command;
  requireWritable(state);
  requireGmActor(actor);
  requireStatus(state, ['in_progress', 'waiting', 'on_hold'], 'coordinate');
  if (state.coordinatedAt !== undefined) reject('ALREADY_COORDINATED', 'A technician was already recorded for this request');
  const note = command.note.trim();
  if (note === '') reject('NOTE_REQUIRED', 'Say who was arranged or what was agreed');
  return { state: { ...state, coordinatedAt: now, lastUpdatedAt: now }, event: { kind: 'coordinated', at: now, actorId: actor.personId, note } };
}

/**
 * GM records the result and completes (F06). With a requester the request waits for confirmation
 * until `autoCloseDue`; without one (gm_task, text-name on-behalf) it closes at once.
 */
export function completeRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & {
    readonly resolutionSummary: string;
    /** Calendar copied for the confirmation window; required when there is a requester (C5). */
    readonly confirmationCalendar?: CalendarSnapshot | undefined;
  },
): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['in_progress'], 'complete');
  const resolutionSummary = command.resolutionSummary.trim();
  if (resolutionSummary === '') reject('RESULT_SUMMARY_REQUIRED', 'A result summary is required to complete');
  const { now } = command;
  const completionCycleId = state.completionCycleId + 1;
  const base = {
    ...without(state, CURRENT_ROUND),
    status: 'completed' as const,
    completionCycleId,
    completedAt: now,
    lastUpdatedAt: now,
  };
  const event = { kind: 'completed' as const, at: now, actorId: command.actor.personId, completionCycleId };

  if (state.requesterId === undefined) {
    return {
      state: { ...base, closedAt: now, closureKind: 'gm_closed' },
      event: { ...event, closureKind: 'gm_closed', resolutionSummary },
    };
  }
  const calendar = command.confirmationCalendar;
  if (calendar === undefined) {
    reject('CONFIRMATION_CALENDAR_REQUIRED', 'A request with a requester needs the confirmation calendar');
  }
  return {
    state: { ...base, confirmationCalendarSnapshot: calendar, autoCloseDueAt: autoCloseDue(now, calendar) },
    event: { ...event, resolutionSummary },
  };
}

/** Requester confirms the current completion: closed by the requester, due date kept. */
export function confirmCompletion<S extends LifecycleState>(
  state: S,
  command: ActorCommand & { readonly completionCycleId: number },
): LifecycleResult<S> {
  requireOpenConfirmation(state, command.actor, command.completionCycleId);
  return {
    state: { ...state, closedAt: command.now, closureKind: 'requester_confirmed' },
    event: {
      kind: 'closed',
      at: command.now,
      actorId: command.actor.personId,
      completionCycleId: state.completionCycleId,
      closureKind: 'requester_confirmed',
    },
  };
}

/** Requester says it is not resolved: back to in_progress, the cycle's due date no longer applies. */
export function reportNotResolved<S extends LifecycleState>(
  state: S,
  command: ActorCommand & { readonly completionCycleId: number; readonly reason: string },
): LifecycleResult<S> {
  requireOpenConfirmation(state, command.actor, command.completionCycleId);
  const reason = requireReason(command.reason);
  return {
    // D-S05-3: every status change updates last_updated_at, whoever makes it.
    state: { ...without(state, CURRENT_ROUND), status: 'in_progress', lastUpdatedAt: command.now },
    event: {
      kind: 'not_resolved',
      at: command.now,
      actorId: command.actor.personId,
      completionCycleId: state.completionCycleId,
      reason,
    },
  };
}

/**
 * Scheduler auto-close (Part 6 §6.9): rechecks the latest state and skips, never throws, when the job
 * is obsolete. `closedAt` is the real close time; the original due is kept; `lastUpdatedAt` untouched.
 */
export function autoCloseRequest<S extends LifecycleState>(
  state: S,
  command: { readonly now: Instant; readonly completionCycleId: number },
): AutoCloseResult<S> {
  const skip = (skipReason: AutoCloseSkipReason): AutoCloseResult<S> => ({ applied: false, state, skipReason });
  if (state.status !== 'completed') return skip('not_completed');
  if (state.closedAt !== undefined) return skip('already_closed');
  if (command.completionCycleId !== state.completionCycleId) return skip('stale_completion_cycle');
  if (state.autoCloseDueAt === undefined || command.now < state.autoCloseDueAt) return skip('not_due');
  return {
    applied: true,
    state: { ...state, closedAt: command.now, closureKind: 'auto_closed' },
    event: {
      kind: 'closed',
      at: command.now,
      actorId: 'system',
      completionCycleId: state.completionCycleId,
      closureKind: 'auto_closed',
    },
  };
}

export function cancelRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & { readonly reason: string },
): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['queued', 'in_progress', 'waiting', 'on_hold'], 'cancel');
  const reason = requireReason(command.reason);
  // S06: cancelling while waiting ends the open waiting interval; history keeps it.
  const { state: ended, endedInterval } = endWaitingInterval(state, command.now);
  // D-TP-17: cancelling while on hold ends the open hold the same way.
  const { state: unheld, endedHoldInterval } = endHold(ended, command.now);
  return {
    state: { ...unheld, status: 'cancelled', cancelledAt: command.now, lastUpdatedAt: command.now },
    event: {
      kind: 'cancelled',
      at: command.now,
      actorId: command.actor.personId,
      reason,
      ...(endedInterval === undefined ? {} : { endedWaitingInterval: endedInterval }),
      ...(endedHoldInterval === undefined ? {} : { endedHoldInterval }),
    },
  };
}

/** GM reopens: completed → in_progress, cancelled → queued. Earlier rounds stay in history. */
export function reopenRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & { readonly reason: string },
): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['completed', 'cancelled'], 'reopen');
  const reason = requireReason(command.reason);
  const event = { kind: 'reopened' as const, at: command.now, actorId: command.actor.personId, reason };
  const reopened = { ...without(state, CURRENT_ROUND), lastUpdatedAt: command.now };
  if (state.status === 'cancelled') return { state: { ...reopened, status: 'queued' }, event };
  return {
    state: { ...reopened, status: 'in_progress' },
    event: { ...event, completionCycleId: state.completionCycleId },
  };
}

/** Drops the hold fields and reports the ended interval (nothing when the request is not on hold). */
export function endHold<S extends LifecycleState>(state: S, now: Instant): { readonly state: S; readonly endedHoldInterval?: EndedHoldInterval } {
  if (state.holdStartedAt === undefined) return { state };
  const { heldFromStatus: _from, holdStartedAt, ...rest } = state;
  return { state: rest as S, endedHoldInterval: { startedAt: holdStartedAt, releasedAt: now } };
}

/**
 * D-TP-8: GM puts a queued or in-progress request on hold (Trello label `Hold`). Not from `waiting`
 * (a party is already waited on — Q-TP-5) nor after the work. A GM action, so `last_updated_at` moves
 * (D-S05-3); the stale clock keeps running while held (D-TP-17), only the SLA pauses.
 */
export function holdRequest<S extends LifecycleState>(
  state: S,
  command: ActorCommand & { readonly reason?: string | undefined },
): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['queued', 'in_progress'], 'hold');
  const heldFromStatus: HeldFromStatus = state.status === 'queued' ? 'queued' : 'in_progress';
  const reason = command.reason?.trim();
  return {
    state: { ...state, status: 'on_hold', heldFromStatus, holdStartedAt: command.now, lastUpdatedAt: command.now },
    event: {
      kind: 'held',
      at: command.now,
      actorId: command.actor.personId,
      heldFromStatus,
      ...(reason === undefined || reason === '' ? {} : { reason }),
    },
  };
}

/** D-TP-8: release the hold — back to where it came from (queued when nobody is assigned any more). */
export function releaseHold<S extends LifecycleState>(state: S, command: ActorCommand): LifecycleResult<S> {
  requireWritable(state);
  requireGmActor(command.actor);
  requireStatus(state, ['on_hold'], 'release hold');
  const back: HeldFromStatus = state.heldFromStatus === 'in_progress' && state.assigneeId !== undefined ? 'in_progress' : 'queued';
  const { state: unheld, endedHoldInterval } = endHold(state, command.now);
  return {
    state: { ...unheld, status: back, lastUpdatedAt: command.now },
    event: {
      kind: 'hold_released',
      at: command.now,
      actorId: command.actor.personId,
      ...(endedHoldInterval === undefined ? {} : { endedHoldInterval }),
    },
  };
}

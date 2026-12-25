// A03 — lifecycle commands persisted (S05 domain rules; Part 6 §6.6/§6.9). One transaction per
// command, every read before the first write:
//   read   request + GM detail → access (unreadable = 404) → who may act → `expected_revision`
//          (stale = 409 with the latest status, never written over) → the open waiting interval
//          (A04) → domain rule (@gm/domain) → routing facts (company calendar, GM pins) → then the
//          shared pipeline (request-change.ts) reads and writes the rest
//   write  `requests/{id}` (revision + 1, unread clock) + summaries, history event, board counter,
//          user_state, focus release, the auto-close job of a completion that waits for the
//          requester, outbox notices and the latest status notice per recipient (D-A06-6); FU-26:
//          cancelling a waiting request also closes its interval document
// TP02 (D-TP-8/17/38): hold / release on the same pipeline. A hold opens `hold_intervals/h{n}` (the
// request keeps `hold_interval_seq`, `held_from_status`, `hold_started_at`); release or a cancel while
// held closes it, read before any write. The GM's reason is GM-only (gm_history), no one is notified.
// U04 / FU-04 (D-TP-50): assign on the same pipeline. The new GM and the one who had it are told (never the
// actor); the requester is not (the status does not change). A pin of the GM who had it goes with it.
// M01: “ประสานช่างแล้ว” (what was agreed is GM-only, D-TP-51) and the topic / priority of an open request
// (FU-61); the SLA itself follows every change in the pipeline (sla.ts).
// M05: the details of a repair job, GM only: no notice, no history others read; `gm_history` names the fields
// that changed and never their values (a technician's name and phone, D-TP-51). A new place is for everyone.
// Auto-close is the same pipeline run by the worker's `auto_close` job (actor `system`): it rechecks
// the latest state (§6.9), so it and the requester's answer close a request once.
import { REPAIR_DETAIL_KEYS, TECHNICIANS_COLLECTION, repairDetailsDocument, repairDetailsOf, type CalendarSnapshotDocument, type HoldIntervalDocument, type LifecycleCommandEnvelope, type RequestRecord, type SetRepairDetailsPayload, type SetRequestLabelsPayload } from '@gm/contracts';
import {
  acceptRequest,
  assignRequest,
  autoCloseRequest,
  cancelRequest,
  changeLabels,
  canReadRequestDetail,
  completeRequest,
  confirmCompletion,
  coordinateRequest,
  delegateRequest,
  DEFAULT_PRIORITY,
  holdRequest,
  releaseHold,
  isGm,
  ownerIds,
  allGmNoticeRecipients,
  releaseAssignment,
  reopenRequest,
  reportNotResolved,
  setRepairDetails,
  type Actor,
  type AutoCloseSkipReason,
  type EndedHoldInterval,
  type LifecycleEvent,
  type LifecycleState,
} from '@gm/domain';
import type { Instant } from '@gm/time';
import { fromCalendarSnapshotDocument, toCalendarSnapshotDocument } from '../calendar-snapshot';
import { CommandRejected, type PeopleDirectory, type RoutingFacts } from './execute-command';
import { holdIntervalPath } from './hold-paths';
import { assignedOutbox, delegatedOutbox, inheritedOutbox, lifecycleOutbox, unassignedOutbox, type LifecycleNoticeKind, type OutboxEntry } from './outbox';
import {
  advanced,
  currentState,
  gmHistoryPath,
  loadRequest,
  persistChange,
  type LifecycleDirectories,
  type Loaded,
  type Persisted,
  type RecordTransaction,
} from './request-change';
import { endedIntervalDocument, exitedInterval, intervalPath, toWaitingState } from './waiting-state';
import type { StoredData } from './transaction-port';

export { type LifecycleDirectories, type RecordTransaction } from './request-change';
export { HOLD_INTERVALS, holdIntervalPath } from './hold-paths';

export const SCHEDULED_WORK_COLLECTION = 'scheduled_work';

/** `scheduled_work` ID of the auto-close job of one completion cycle (Part 6 §6.9: request + cycle). */
export function autoCloseJobId(requestId: string, completionCycleId: number): string {
  return `auto_close-${requestId}-c${completionCycleId}`;
}

const GM_COMMANDS = new Set(['accept_request', 'assign_request', 'delegate_request', 'complete_request', 'cancel_request', 'reopen_request', 'hold_request', 'release_hold', 'coordinate_request', 'set_request_labels', 'set_repair_details']);

/** The hold interval open on this request, if it is on hold. */
function currentHoldIntervalId(record: RequestRecord): number | undefined {
  return record.status === 'on_hold' && record.hold_started_at !== undefined && (record.hold_interval_seq ?? 0) > 0 ? record.hold_interval_seq : undefined;
}
const WAITING_FIELDS = ['waiting_on', 'current_waiting_interval_id', 'waiting_since', 'waiting_party_responded', 'responded_at'] as const;

/** The request as the domain sees it: lifecycle fields, plus (A04) the open waiting interval. */
function toLifecycleState(record: RequestRecord, interval: StoredData | undefined): LifecycleState {
  const confirmation = record.confirmation_calendar_snapshot;
  const held = record.status === 'on_hold' && record.hold_started_at !== undefined;
  return {
    ...toWaitingState(record, interval),
    ...(confirmation === undefined ? {} : { confirmationCalendarSnapshot: fromCalendarSnapshotDocument(confirmation) }),
    // D-TP-38: no stored origin (an older hold) = back to the queue.
    ...(held ? { heldFromStatus: record.held_from_status ?? 'queued', holdStartedAt: record.hold_started_at! } : {}),
    ...(record.coordinate_at === undefined ? {} : { coordinatedAt: record.coordinate_at }),
  };
}

/** The request after the domain result: lifecycle fields from `state`, everything else kept. */
function applyState(record: RequestRecord, state: LifecycleState, snapshot: CalendarSnapshotDocument | undefined, now: Instant): RequestRecord {
  const dropped = new Set<string>([
    'assignee_id',
    'handler_id',
    'completed_at',
    'auto_close_due_at',
    'closed_at',
    'closure_kind',
    'cancelled_at',
    'confirmation_calendar_snapshot',
    'held_from_status',
    'hold_started_at',
    // A request that is no longer waiting keeps no current-wait fields (its intervals keep the history).
    ...(state.status === 'waiting' ? [] : WAITING_FIELDS),
  ]);
  const kept = Object.fromEntries(Object.entries(record).filter(([key]) => !dropped.has(key))) as unknown as RequestRecord;
  const optional = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : ({ [key]: value } as { readonly [P in K]: V }));
  return {
    ...kept,
    status: state.status,
    ...optional('assignee_id', state.assigneeId),
    ...optional('handler_id', state.handlerId),
    last_updated_at: state.lastUpdatedAt,
    completion_cycle_id: state.completionCycleId,
    ...optional('completed_at', state.completedAt),
    ...optional('auto_close_due_at', state.autoCloseDueAt),
    ...optional('closed_at', state.closedAt),
    ...optional('closure_kind', state.closureKind),
    ...optional('cancelled_at', state.cancelledAt),
    ...optional('coordinate_at', state.coordinatedAt),
    ...optional('confirmation_calendar_snapshot', state.confirmationCalendarSnapshot === undefined ? undefined : snapshot),
    ...(state.status === 'on_hold' ? optional('held_from_status', state.heldFromStatus) : {}),
    ...(state.status === 'on_hold' ? optional('hold_started_at', state.holdStartedAt) : {}),
    ...advanced(record, now),
  };
}

const NOTICE_KIND: Readonly<Record<LifecycleEvent['kind'], LifecycleNoticeKind | undefined>> = {
  accepted: 'request_accepted',
  // D-TP-50: only the GMs concerned hear it (assignedOutbox); the status did not change.
  assigned: undefined,
  // U10: only the GMs concerned (delegatedOutbox).
  delegated: undefined,
  completed: 'request_completed',
  not_resolved: 'request_not_resolved',
  cancelled: 'request_cancelled',
  reopened: 'request_reopened',
  // Closing does not change the status; the requester or the tick did it (no notice, Q-A03-3).
  closed: undefined,
  // D-A10-2: the GMs hear it (unassignedOutbox), the requester's request just waits again.
  unassigned: undefined,
  // D-TP-8: holding is the GM's own planning — no notice (the Trello comment is phase 3, D-TP-21).
  held: undefined,
  hold_released: undefined,
  // The status does not change; the comment on the Trello card is phase 3 (D-TP-53).
  coordinated: undefined,
};

function endedHoldDocument(intervalId: number, ended: EndedHoldInterval): Record<string, unknown> {
  return { interval_id: intervalId, started_at: ended.startedAt, released_at: ended.releasedAt };
}

function historyDocument(event: LifecycleEvent, revision: number, autoCloseDueAt: Instant | undefined, holdIntervalId: number | undefined): Record<string, unknown> {
  return {
    kind: event.kind,
    at: event.at,
    actor_id: event.actorId,
    revision,
    ...(event.completionCycleId === undefined ? {} : { completion_cycle_id: event.completionCycleId }),
    ...(event.closureKind === undefined ? {} : { closure_kind: event.closureKind }),
    // TP02: the reason for a hold is the GM's own note (gm_history), not for the requester.
    ...(event.reason === undefined || event.kind === 'held' ? {} : { reason: event.reason }),
    ...(event.heldFromStatus === undefined ? {} : { held_from_status: event.heldFromStatus }),
    ...(event.resolutionSummary === undefined ? {} : { resolution_summary: event.resolutionSummary }),
    ...(event.assigneeId === undefined ? {} : { assignee_id: event.assigneeId }),
    ...(event.previousAssigneeId === undefined ? {} : { previous_assignee_id: event.previousAssigneeId }),
    ...(event.handlerId === undefined ? {} : { handler_id: event.handlerId }),
    ...(event.previousHandlerId === undefined ? {} : { previous_handler_id: event.previousHandlerId }),
    ...(event.kind === 'completed' && autoCloseDueAt !== undefined ? { auto_close_due_at: autoCloseDueAt } : {}),
    // FU-26: cancelling while waiting ends the open interval; history keeps it.
    ...(event.endedWaitingInterval === undefined ? {} : { ended_waiting_interval: endedIntervalDocument(event.endedWaitingInterval) }),
    ...(event.endedHoldInterval === undefined || holdIntervalId === undefined ? {} : { ended_hold_interval: endedHoldDocument(holdIntervalId, event.endedHoldInterval) }),
  };
}

/**
 * D-A03-2: the assignee hears “not resolved”; D-A03-4: the previous assignee hears of a take-over. U10: of two
 * people who have it, both hear “not resolved”, and the other one that it was finished or cancelled.
 */
function gmNotices(event: LifecycleEvent, next: RequestRecord): NonNullable<Parameters<typeof lifecycleOutbox>[0]['gmRecipients']> {
  const owners = ownerIds({ assigneeId: next.assignee_id, handlerId: next.handler_id });
  const all = (eventKind: 'request_not_resolved' | 'request_completed' | 'request_cancelled') => owners.map((personId) => ({ personId, eventKind }));
  if (event.kind === 'not_resolved') return all('request_not_resolved');
  if (owners.length === 2 && event.kind === 'completed') return all('request_completed');
  if (owners.length === 2 && event.kind === 'cancelled') return all('request_cancelled');
  if (event.kind === 'accepted' && event.previousAssigneeId !== undefined) return [{ personId: event.previousAssigneeId, eventKind: 'request_taken_over' }];
  return [];
}

/** One lifecycle event through the shared pipeline: the request, its notices, its own documents. */
function persist(
  transaction: RecordTransaction,
  loaded: Loaded,
  outcome: { readonly state: LifecycleState; readonly event: LifecycleEvent },
  context: {
    readonly actorId: string;
    readonly now: Instant;
    readonly routing: RoutingFacts;
    readonly peopleDirectory: PeopleDirectory;
    readonly interval?: StoredData | undefined;
    /** TP02: the stored open hold interval (read before any write), closed by release or cancel. */
    readonly holdInterval?: StoredData | undefined;
    /** Notices built from the request after the change (D-A10-2: every GM on release). */
    readonly extraNotices?: (next: RequestRecord) => readonly OutboxEntry[];
  },
): Promise<Persisted> {
  const { requestId, record } = loaded;
  const { state, event } = outcome;
  const { now } = context;
  const snapshot =
    event.kind === 'completed' && state.confirmationCalendarSnapshot !== undefined
      ? toCalendarSnapshotDocument(state.confirmationCalendarSnapshot, { sourceCalendarId: 'company', snapshotAt: now })
      : record.confirmation_calendar_snapshot;
  const openHoldId = currentHoldIntervalId(record);
  const newHoldId = event.kind === 'held' ? (record.hold_interval_seq ?? 0) + 1 : undefined;
  // U10 (D-TP-59): who else works on it is the GM team's own — no history or unread step for anyone else.
  const gmOnly = event.kind === 'delegated';
  const next = {
    ...applyState(record, state, snapshot, now),
    ...(gmOnly ? { activity_seq: record.activity_seq, last_activity_at: record.last_activity_at } : {}),
    ...(newHoldId === undefined ? {} : { hold_interval_seq: newHoldId }),
  };
  const noticeKind = NOTICE_KIND[event.kind];
  const notices =
    noticeKind === undefined
      ? []
      : lifecycleOutbox({
          requestId,
          requestNumber: next.request_number,
          revision: next.revision,
          activitySeq: next.activity_seq ?? next.revision,
          eventKind: noticeKind,
          actorId: context.actorId,
          ...(next.requester_id === undefined ? {} : { requesterId: next.requester_id }),
          watcherIds: next.watcher_ids,
          gmRecipients: gmNotices(event, next),
          isConfidential: next.is_confidential,
          ...(noticeKind === 'request_completed' && next.auto_close_due_at !== undefined ? { autoCloseDueAt: next.auto_close_due_at } : {}),
          now,
        });
  const allNotices = [...notices, ...(context.extraNotices?.(next) ?? [])];
  const extraWrites: { path: string; data: object }[] = [];
  if (event.kind === 'completed' && next.closed_at === undefined && next.auto_close_due_at !== undefined) {
    // Part 6 §6.9 auto-close: one job per request + completion cycle, run by the worker's tick.
    extraWrites.push({
      path: `${SCHEDULED_WORK_COLLECTION}/${autoCloseJobId(requestId, next.completion_cycle_id)}`,
      data: {
        kind: 'auto_close',
        state: 'scheduled',
        next_run_at: next.auto_close_due_at,
        attempts: 0,
        request_id: requestId,
        completion_cycle_id: next.completion_cycle_id,
        created_at: now,
      },
    });
  }
  if (event.endedWaitingInterval !== undefined) {
    extraWrites.push({ path: intervalPath(requestId, event.endedWaitingInterval.intervalId), data: exitedInterval(context.interval, event.endedWaitingInterval, 'cancelled') });
  }
  if (newHoldId !== undefined) {
    const opened: HoldIntervalDocument = { interval_id: newHoldId, started_at: now, held_from_status: state.heldFromStatus ?? 'queued', opened_by_id: context.routing.fromTrello?.personId ?? context.actorId };
    extraWrites.push({ path: holdIntervalPath(requestId, newHoldId), data: opened });
    if (event.reason !== undefined) {
      extraWrites.push({ path: gmHistoryPath(requestId, next.revision), data: { kind: 'held', at: event.at, actor_id: event.actorId, revision: next.revision, reason: event.reason } });
    }
  }
  if (gmOnly) {
    extraWrites.push({ path: gmHistoryPath(requestId, next.revision), data: historyDocument(event, next.revision, undefined, undefined) });
  }
  if (event.note !== undefined) {
    extraWrites.push({ path: gmHistoryPath(requestId, next.revision), data: { kind: event.kind, at: event.at, actor_id: event.actorId, revision: next.revision, note: event.note } });
  }
  if (event.endedHoldInterval !== undefined && openHoldId !== undefined) {
    extraWrites.push({
      path: holdIntervalPath(requestId, openHoldId),
      data: {
        ...(context.holdInterval ?? { interval_id: openHoldId, started_at: event.endedHoldInterval.startedAt, held_from_status: record.held_from_status ?? 'queued' }),
        released_at: event.endedHoldInterval.releasedAt,
        ended_by: event.kind === 'cancelled' ? 'cancelled' : 'released',
        closed_by_id: context.routing.fromTrello?.personId ?? context.actorId,
      },
    });
  }
  return persistChange(transaction, loaded, { next, ...(gmOnly ? {} : { history: historyDocument(event, next.revision, next.auto_close_due_at, openHoldId) }), notices: allNotices, extraWrites }, context);
}

function conflict(loaded: Loaded, command: LifecycleCommandEnvelope, actor: Actor): never {
  const { record, stored } = loaded;
  const current = currentState(record);
  if (command.type === 'accept_request' && record.status !== 'queued' && record.assignee_id !== undefined && ![record.assignee_id, record.handler_id].includes(actor.personId)) {
    // “มีคนรับไปแล้ว”: who took it (a GM sees GM names).
    throw new CommandRejected('ALREADY_ACCEPTED', 'Another GM accepted this request first', {
      ...current,
      ...(stored.assignee_display === undefined ? {} : { assignee_display: stored.assignee_display }),
    });
  }
  throw new CommandRejected('REVISION_CONFLICT', 'The request changed since it was loaded', current);
}

/** One lifecycle command from the API (inside the command transaction of `executeCommand`). */
export async function runLifecycleCommand(
  transaction: RecordTransaction,
  command: LifecycleCommandEnvelope,
  context: { readonly actor: Actor; readonly now: Instant } & LifecycleDirectories,
): Promise<Persisted> {
  const { actor, now } = context;
  const { payload } = command;
  const loaded = await loadRequest(transaction, payload.request_id);
  const viewer = { personId: actor.personId, role: actor.role, enabled: true, corporate: true };
  if (loaded === undefined) throw new CommandRejected('REQUEST_NOT_FOUND', 'No such request');
  const { record } = loaded;
  const facts = {
    requesterId: record.requester_id,
    relatedPersonIds: record.related_person_ids,
    isConfidential: record.is_confidential,
    confidentialGrantIds: record.confidential_grant_ids,
  };
  // Someone who may not read the request learns nothing about it, not even that it exists.
  if (!canReadRequestDetail(viewer, facts)) throw new CommandRejected('REQUEST_NOT_FOUND', 'No such request');
  if (GM_COMMANDS.has(command.type) && !isGm(actor)) throw new CommandRejected('GM_ONLY', 'Only GM can do this');
  if (!GM_COMMANDS.has(command.type) && record.requester_id !== actor.personId) {
    throw new CommandRejected('REQUESTER_ONLY', 'Only the requester can confirm or report not resolved');
  }
  if (record.revision !== payload.expected_revision) conflict(loaded, command, actor);

  // A04: the open interval (its recipients), so a cancel can close it (FU-26).
  const interval = record.current_waiting_interval_id === undefined ? undefined : await transaction.get(intervalPath(loaded.requestId, record.current_waiting_interval_id));
  const holdId = currentHoldIntervalId(record);
  const holdInterval = holdId === undefined ? undefined : await transaction.get(holdIntervalPath(loaded.requestId, holdId));
  const state = toLifecycleState(record, interval);
  const routing = await context.routingDirectory.load(transaction);
  if (command.type === 'assign_request') {
    const assigneeId = command.payload.assignee_id;
    // D-A10-1: who is an active GM, and on leave now, as the server reads it in this transaction.
    const outcome = assignRequest(state, { actor, now, assignee: routing.members.find((member) => member.personId === assigneeId) });
    return handOver(transaction, loaded, { ...outcome, onLeave: outcome.assigneeOnLeave }, { actorId: actor.personId, now, routing, peopleDirectory: context.peopleDirectory, interval, holdInterval });
  }
  if (command.type === 'delegate_request') {
    const handlerId = command.payload.handler_id;
    const outcome = delegateRequest(state, { actor, now, handlerId, handler: routing.members.find((member) => member.personId === handlerId) });
    return handOver(transaction, loaded, { ...outcome, onLeave: outcome.handlerOnLeave }, { actorId: actor.personId, now, routing, peopleDirectory: context.peopleDirectory, interval, holdInterval });
  }
  if (command.type === 'set_request_labels') return setLabels(transaction, loaded, command.payload, { actor, now, routing, peopleDirectory: context.peopleDirectory });
  if (command.type === 'set_repair_details') return setDetails(transaction, loaded, command.payload, { actor, now, routing, peopleDirectory: context.peopleDirectory });
  const outcome = (() => {
    switch (command.type) {
      case 'accept_request':
        return acceptRequest(state, { actor, now, takeOver: command.payload.take_over });
      case 'complete_request':
        return completeRequest(state, { actor, now, resolutionSummary: command.payload.resolution_summary, confirmationCalendar: routing.workCalendar });
      case 'confirm_completion':
        return confirmCompletion(state, { actor, now, completionCycleId: command.payload.completion_cycle_id });
      case 'report_not_resolved':
        return reportNotResolved(state, { actor, now, completionCycleId: command.payload.completion_cycle_id, reason: command.payload.reason });
      case 'cancel_request':
        return cancelRequest(state, { actor, now, reason: command.payload.reason });
      case 'reopen_request':
        return reopenRequest(state, { actor, now, reason: command.payload.reason });
      case 'hold_request':
        return holdRequest(state, { actor, now, reason: command.payload.reason });
      case 'release_hold':
        return releaseHold(state, { actor, now });
      case 'coordinate_request':
        return coordinateRequest(state, { actor, now, note: command.payload.note });
    }
  })();
  return persist(transaction, loaded, outcome, { actorId: actor.personId, now, routing, peopleDirectory: context.peopleDirectory, interval, holdInterval });
}

/** M01 / FU-61: topic and priority of an open request; the SLA terms follow (request-change.ts). No notice. */
async function setLabels(
  transaction: RecordTransaction,
  loaded: Loaded,
  payload: SetRequestLabelsPayload,
  context: { readonly actor: Actor; readonly now: Instant; readonly routing: RoutingFacts; readonly peopleDirectory: PeopleDirectory },
): Promise<Persisted> {
  const { requestId, record } = loaded;
  const { actor, now } = context;
  const before = record.priority ?? DEFAULT_PRIORITY;
  const labels = changeLabels({ source: record.source, status: record.status, category: record.category, topic: record.topic, priority: before }, { actor, category: payload.category, topic: payload.topic, priority: payload.priority });
  const reason = payload.reason?.trim();
  const { topic: from, ...kept } = record;
  const next: RequestRecord = { ...kept, ...labels, ...advanced(record, now) };
  const change = {
    kind: 'labels_changed',
    at: now,
    actor_id: actor.personId,
    revision: next.revision,
    priority: labels.priority,
    previous_priority: before,
    ...(labels.category === undefined ? {} : { category: labels.category, previous_category: record.category }),
    ...(labels.topic === undefined ? {} : { topic: labels.topic }),
    ...(from === undefined ? {} : { previous_topic: from }),
  };
  return persistChange(
    transaction,
    loaded,
    {
      next,
      history: change,
      notices: [],
      labels: { actorId: actor.personId, ...(reason === undefined || reason === '' ? {} : { reason }) },
      ...(reason === undefined || reason === '' ? {} : { extraWrites: [{ path: gmHistoryPath(requestId, next.revision), data: { ...change, reason } }] }),
    },
    { actorId: actor.personId, now, routing: context.routing, peopleDirectory: context.peopleDirectory },
  );
}

/** M05 (D-TP-58): the details of a repair job and its place. */
async function setDetails(
  transaction: RecordTransaction,
  loaded: Loaded,
  payload: SetRepairDetailsPayload,
  context: { readonly actor: Actor; readonly now: Instant; readonly routing: RoutingFacts; readonly peopleDirectory: PeopleDirectory },
): Promise<Persisted> {
  const { requestId, record } = loaded;
  const { actor, now, routing, peopleDirectory } = context;
  const locationId = payload.location_id;
  const before = repairDetailsOf(record.repair_details);
  const outcome = setRepairDetails(
    { source: record.source, status: record.status, topic: record.topic, details: before, locationId: record.location_id },
    { actor, details: repairDetailsOf(payload), locationId },
  );
  if (outcome.locationChanged && locationId !== undefined && (await transaction.get(`locations/${locationId}`))?.active !== true) {
    throw new CommandRejected('LOCATION_UNAVAILABLE', 'No such place, or it is closed');
  }
  // M06: one of the register by ID; a job keeps the one it has when they are switched off or deleted.
  const { technicianId } = outcome.details;
  if (technicianId !== undefined && technicianId !== before.technicianId && (await transaction.get(`${TECHNICIANS_COLLECTION}/${technicianId}`))?.active !== true) {
    throw new CommandRejected('TECHNICIAN_UNAVAILABLE', 'No such technician, or they are switched off');
  }
  const { repair_details: _before, ...rest } = record;
  const { location_id: from, area_id: _area, ...elsewhere } = rest;
  const details = repairDetailsDocument(outcome.details);
  const next: RequestRecord = {
    // An area belongs to its place.
    ...(outcome.locationChanged ? { ...elsewhere, ...(locationId === undefined ? {} : { location_id: locationId }) } : rest),
    ...(details === undefined ? {} : { repair_details: details }),
    ...(outcome.locationChanged ? advanced(record, now) : { revision: record.revision + 1 }),
  };
  const event = { at: now, actor_id: actor.personId, revision: next.revision };
  return persistChange(
    transaction,
    loaded,
    {
      next,
      ...(outcome.locationChanged
        ? { history: { kind: 'location_changed', ...event, ...(locationId === undefined ? {} : { location_id: locationId }), ...(from === undefined ? {} : { previous_location_id: from }) } }
        : {}),
      notices: [],
      ...(outcome.changed.length === 0
        ? {}
        : { extraWrites: [{ path: gmHistoryPath(requestId, next.revision), data: { kind: 'repair_details_changed', ...event, changed_fields: outcome.changed.map((field) => REPAIR_DETAIL_KEYS[field]) } }] }),
    },
    { actorId: actor.personId, now, routing, peopleDirectory },
  );
}

/** “กำลังทำตอนนี้” of a GM who no longer has the request: read before any write; the result clears it. */
async function pinOf(transaction: RecordTransaction, requestId: string, personId: string | undefined): Promise<() => void> {
  const path = `gm_profiles/${personId}`;
  const profile = personId === undefined ? undefined : await transaction.get(path);
  if (profile?.focus_request_id !== requestId) return () => undefined;
  const { focus_request_id: _released, ...rest } = profile;
  return () => transaction.set(path, rest);
}

/** D-TP-50 “โอนงาน” / U10 “จ่ายงาน”: the change, its notices, the pin of who had it, and the leave to show. */
async function handOver(
  transaction: RecordTransaction,
  loaded: Loaded,
  outcome: { readonly state: LifecycleState; readonly event: LifecycleEvent; readonly onLeave: boolean },
  context: Parameters<typeof persist>[3],
): Promise<Persisted> {
  const { event, state } = outcome;
  // Any other status has no pin (D-S07-6).
  const unpin = await pinOf(transaction, loaded.requestId, state.status === 'in_progress' ? (event.previousAssigneeId ?? event.previousHandlerId) : undefined);
  const persisted = await persist(transaction, loaded, outcome, {
    ...context,
    extraNotices: (next) => {
      const common = { ...noticeFacts(loaded.requestId, next, context.now), actorId: context.actorId, assigneeId: next.assignee_id! };
      return event.kind === 'assigned' ? assignedOutbox({ ...common, previousAssigneeId: event.previousAssigneeId }) : delegatedOutbox({ ...common, handlerId: event.handlerId, previousHandlerId: event.previousHandlerId });
    },
  });
  unpin();
  return { ...persisted, result: { ...persisted.result, assignee_on_leave: outcome.onLeave } };
}

const noticeFacts = (requestId: string, next: RequestRecord, now: Instant) => ({
  requestId,
  requestNumber: next.request_number,
  revision: next.revision,
  activitySeq: next.activity_seq ?? next.revision,
  isConfidential: next.is_confidential,
  now,
});

export type AutoCloseOutcome =
  | { readonly kind: 'closed' }
  | { readonly kind: 'skipped'; readonly reason: AutoCloseSkipReason | 'not_found'; readonly dueAt?: Instant };

/**
 * The auto-close job (Part 6 §6.9): recheck `completed`, `closed_at` empty, the same completion
 * cycle and the due time on the latest request, then close it as `system`. Skips, never throws.
 */
export async function autoCloseInTransaction(
  transaction: RecordTransaction,
  input: { readonly requestId: string; readonly completionCycleId: number; readonly now: Instant },
  directories: LifecycleDirectories,
): Promise<AutoCloseOutcome> {
  const loaded = await loadRequest(transaction, input.requestId);
  if (loaded === undefined) return { kind: 'skipped', reason: 'not_found' };
  const result = autoCloseRequest(toLifecycleState(loaded.record, undefined), { now: input.now, completionCycleId: input.completionCycleId });
  if (!result.applied) {
    return {
      kind: 'skipped',
      reason: result.skipReason,
      ...(result.skipReason === 'not_due' && loaded.record.auto_close_due_at !== undefined ? { dueAt: loaded.record.auto_close_due_at } : {}),
    };
  }
  const routing = await directories.routingDirectory.load(transaction);
  await persist(transaction, loaded, result, { actorId: 'system', now: input.now, routing, peopleDirectory: directories.peopleDirectory });
  return { kind: 'closed' };
}

/**
 * D-A10-2: the Admin switched off `personId`, a GM: if this request is still theirs and open, it becomes
 * “ยังไม่มอบหมาย” (actor `system`) and every available GM hears it. Rechecks the latest request, so a
 * request already released or taken by someone else is left alone (returns false) — safe to repeat.
 * U10 (D-TP-59): with two people, the other one keeps it as the main owner, and only they hear.
 */
export async function releaseAssignmentOf(
  transaction: RecordTransaction,
  input: { readonly requestId: string; readonly personId: string; readonly now: Instant; readonly reason?: string },
  directories: LifecycleDirectories,
): Promise<boolean> {
  const loaded = await loadRequest(transaction, input.requestId);
  if (loaded === undefined) return false;
  const { record } = loaded;
  const interval = record.current_waiting_interval_id === undefined ? undefined : await transaction.get(intervalPath(loaded.requestId, record.current_waiting_interval_id));
  const outcome = releaseAssignment(toLifecycleState(record, interval), { personId: input.personId, now: input.now, reason: input.reason });
  if (outcome === undefined) return false;
  const routing = await directories.routingDirectory.load(transaction);
  // D-A12-2: a GM demoted to a role that is not a GM is no longer among the routing members, so
  // their pin on this request is released here (read before any write).
  const unpin = await pinOf(transaction, loaded.requestId, input.personId);
  await persist(transaction, loaded, outcome, {
    actorId: 'system',
    now: input.now,
    routing,
    peopleDirectory: directories.peopleDirectory,
    interval,
    extraNotices: (next) => {
      const { event } = outcome;
      const facts = noticeFacts(loaded.requestId, next, input.now);
      // U10: with a second person nobody else has to take it over.
      if (event.kind === 'assigned') return inheritedOutbox({ ...facts, assigneeId: next.assignee_id! });
      if (event.kind === 'delegated') return delegatedOutbox({ ...facts, actorId: 'system', assigneeId: next.assignee_id! });
      return unassignedOutbox({ ...facts, gmRecipientIds: allGmNoticeRecipients(routing.members, input.now, input.personId) });
    },
  });
  unpin();
  return true;
}

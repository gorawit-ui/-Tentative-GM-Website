// M01 — the SLA of one request, kept up to date by every write of it (D-TP-15/17/19, C8, Part 6 §6.7). No job
// of its own: only a write can pause, stop or change a clock, and each one works out from the stored waits
// and holds exactly when the target was passed, so a breach is found with its real time however late the
// next write is. Between writes a reader compares `overdue_at` with its clock. All reads, before any write.
import {
  currentSlaTarget,
  slaFactsOf,
  slaStandingDocument,
  slaTargetDocument,
  slaTargetOf,
  type HoldIntervalDocument,
  type RequestRecord,
  type SlaPolicyDocument,
  type SlaSnapshotDocument,
} from '@gm/contracts';
import { DEFAULT_PRIORITY, attachSla, evaluateSla, slaPolicyKey } from '@gm/domain';
import type { CalendarSnapshot, Instant } from '@gm/time';
import { fromCalendarSnapshotDocument, toCalendarSnapshotDocument } from '../calendar-snapshot';
import { companyCalendarOf } from '../firestore/directories';
import type { CommandTransaction, StoredData } from './transaction-port';
import { holdIntervalPath } from './hold-paths';
import { intervalPath } from './waiting-state';

export const SLA_POLICIES_COLLECTION = 'sla_policies';

type Reader = Pick<CommandTransaction, 'get'>;
type Labels = Pick<RequestRecord, 'topic' | 'priority'>;

/** Why and by whom the topic or priority changed (`set_request_labels`). */
export interface LabelChange {
  readonly actorId: string;
  readonly reason?: string | undefined;
}

const keyOf = (labels: Labels) => (labels.topic === undefined ? undefined : slaPolicyKey(labels.topic, labels.priority ?? DEFAULT_PRIORITY));

/** The policy in force for these labels; no topic, no policy or one switched off = none (D-TP-22). */
async function policyFor(transaction: Reader, labels: Labels): Promise<{ readonly key: string; readonly policy: SlaPolicyDocument } | undefined> {
  const key = keyOf(labels);
  if (key === undefined) return undefined;
  const stored = (await transaction.get(`${SLA_POLICIES_COLLECTION}/${key}`)) as unknown as SlaPolicyDocument | undefined;
  return stored?.enabled === true ? { key, policy: stored } : undefined;
}

/** The calendar of its place where the Admin has set one, else the company's (Part 6 §6.7). */
async function snapshotFor(transaction: Reader, key: string, policy: SlaPolicyDocument, record: RequestRecord, company: CalendarSnapshot, now: Instant): Promise<SlaSnapshotDocument> {
  const own = record.location_id === undefined ? undefined : await transaction.get(`calendars/${record.location_id}`);
  const calendar = own === undefined ? company : companyCalendarOf(own);
  const target = slaTargetOf(policy);
  const { startedAt, originalDueAt } = attachSla(target, calendar, record.created_at);
  return {
    policy_key: key,
    ...slaTargetDocument(target),
    calendar_snapshot: toCalendarSnapshotDocument(calendar, { sourceCalendarId: own === undefined ? 'company' : record.location_id!, snapshotAt: now }),
    started_at: startedAt,
    original_due_at: originalDueAt,
    attached_at: now,
  };
}

/** The stored waits and holds as they will be after this change. */
async function intervalsOf(transaction: Reader, requestId: string, record: RequestRecord, next: RequestRecord, writes: ReadonlyMap<string, object>) {
  const read = async (path: (id: string, n: number) => string, before: number, after: number): Promise<StoredData[]> => {
    const found: StoredData[] = [];
    for (let n = 1; n <= after; n += 1) {
      const at = path(requestId, n);
      const document = (writes.get(at) as StoredData | undefined) ?? (n <= before ? await transaction.get(at) : undefined);
      if (document !== undefined) found.push(document);
    }
    return found;
  };
  const waits = (of: RequestRecord) => Math.max(of.waiting_interval_seq ?? 0, of.current_waiting_interval_id ?? 0);
  return {
    waits: await read(intervalPath, waits(record), waits(next)),
    holds: (await read(holdIntervalPath, record.hold_interval_seq ?? 0, next.hold_interval_seq ?? 0)) as unknown as HoldIntervalDocument[],
  };
}

function standingOf(record: RequestRecord, facts: ReturnType<typeof slaFactsOf>, now: Instant): RequestRecord {
  const { sla_standing: _before, ...rest } = record;
  if (record.sla_snapshot === undefined) return rest;
  const target = currentSlaTarget(record);
  const standing = evaluateSla({ target, calendar: fromCalendarSnapshotDocument(record.sla_snapshot.calendar_snapshot), facts, breachedAt: record.sla_breached_at, now });
  if (standing === undefined) return rest;
  return {
    ...rest,
    sla_standing: slaStandingDocument(standing, target, now),
    ...(standing.breachedAt === undefined ? {} : { sla_breached_at: standing.breachedAt }),
  };
}

/** A new request: the policy of its topic and priority, if one is in force. */
export async function withNewSla(transaction: Reader, record: RequestRecord, context: { readonly now: Instant; readonly workCalendar: CalendarSnapshot }): Promise<RequestRecord> {
  const found = await policyFor(transaction, record);
  if (found === undefined) return record;
  const sla_snapshot = await snapshotFor(transaction, found.key, found.policy, record, context.workCalendar, context.now);
  return standingOf({ ...record, sla_snapshot }, slaFactsOf(record, [], []), context.now);
}

/** Taken up again after it was completed or cancelled: that time counts for nothing (PRD §6.2). */
function withStop(record: RequestRecord, next: RequestRecord, now: Instant): RequestRecord {
  const endedAt = record.completed_at ?? record.cancelled_at;
  if (endedAt === undefined || next.completed_at !== undefined || next.cancelled_at !== undefined) return next;
  return { ...next, stopped_intervals: [...(record.stopped_intervals ?? []), { started_at: endedAt, ended_at: Math.max(endedAt, now) }] };
}

/**
 * `next` with its SLA. A request without one costs no read unless its labels change. After such a change
 * the terms first copied stay as they were (C8): the new ones are an adjustment beside them, and a target
 * already passed stays passed.
 */
export async function withSla(
  transaction: Reader,
  change: { readonly requestId: string; readonly record: RequestRecord; readonly next: RequestRecord; readonly writes: readonly { readonly path: string; readonly data: object }[]; readonly labels?: LabelChange | undefined },
  context: { readonly now: Instant; readonly workCalendar: CalendarSnapshot },
): Promise<RequestRecord> {
  const { requestId, record, labels } = change;
  const { now, workCalendar } = context;
  const next = withStop(record, change.next, now);
  if (labels === undefined && record.sla_snapshot === undefined) return next;
  const found = labels === undefined ? undefined : await policyFor(transaction, next);
  if (record.sla_snapshot === undefined && found === undefined) return next;

  const intervals = await intervalsOf(transaction, requestId, record, next, new Map(change.writes.map((write) => [write.path, write.data])));
  const facts = slaFactsOf(next, intervals.waits, intervals.holds);
  if (labels === undefined) return standingOf(next, facts, now);
  if (record.sla_snapshot === undefined) {
    const sla_snapshot = await snapshotFor(transaction, found!.key, found!.policy, next, workCalendar, now);
    return standingOf({ ...next, sla_snapshot }, facts, now);
  }

  const { sla_adjustment: _replaced, ...before } = standingOf(next, facts, now);
  const key = keyOf(next);
  if (key === record.sla_snapshot.policy_key) return standingOf(before, facts, now);
  const target = found === undefined ? undefined : slaTargetOf(found.policy);
  return standingOf(
    {
      ...before,
      sla_adjustment: {
        ...(key === undefined ? {} : { policy_key: key }),
        ...(target === undefined
          ? {}
          : { target: slaTargetDocument(target), planned_due_at: attachSla(target, fromCalendarSnapshotDocument(record.sla_snapshot.calendar_snapshot), next.created_at).originalDueAt }),
        adjusted_at: now,
        adjusted_by_id: labels.actorId,
        ...(labels.reason === undefined ? {} : { reason: labels.reason }),
      },
    },
    facts,
    now,
  );
}

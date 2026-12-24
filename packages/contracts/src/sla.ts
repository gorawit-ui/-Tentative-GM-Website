// M01 — stored SLA documents (C8, D-TP-15, Part 6 §6.7), snake_case like every stored field:
//   sla_policies/{topic}--{priority}   what the GM Admin set; API only
//   gm_request_details/{id}            `sla_snapshot` (the terms copied when the SLA started to apply, never
//                                      rewritten), `sla_adjustment` (other terms after a change of topic or
//                                      priority), `sla_standing`, `sla_breached_at`, `coordinate_at`, `stopped_intervals`
//   gm_request_summaries/{id}.sla      the standing, for the GM board. Nothing of it is public or in requests/{id}.
import type { Priority, SlaAmountUnit, SlaFacts, SlaMilestone, SlaStanding, SlaTarget, TopicCode } from '@gm/domain';
import type { DurationUnit, WaitingInterval } from '@gm/time';
import type { CalendarSnapshotDocument } from './calendar';
import { holdIntervalsForSla, type HoldIntervalDocument } from './hold-intervals';
import type { RequestRecord } from './request-document';

export interface SlaTargetDocument {
  readonly milestone_type: SlaMilestone;
  readonly amount: number;
  readonly amount_unit: SlaAmountUnit;
  readonly unit: DurationUnit;
}

export interface SlaPolicyDocument extends SlaTargetDocument {
  readonly topic: TopicCode;
  readonly priority: Priority;
  readonly enabled: boolean;
  readonly updated_at: number;
  readonly updated_by_id: string;
}

export interface SlaSnapshotDocument extends SlaTargetDocument {
  readonly policy_key: string;
  /** Copied with its `source` (C8 `calendar_ref`) and hash. */
  readonly calendar_snapshot: CalendarSnapshotDocument;
  readonly started_at: number;
  readonly original_due_at: number;
  readonly attached_at: number;
}

export interface SlaAdjustmentDocument {
  /** Absent when the topic was taken off. */
  readonly policy_key?: string;
  /** Absent: the new topic and priority have no policy, so no target applies now. */
  readonly target?: SlaTargetDocument;
  readonly planned_due_at?: number;
  readonly adjusted_at: number;
  readonly adjusted_by_id: string;
  readonly reason?: string;
}

/** As of the last write; `near_at` / `due_at` / `overdue_at` let a reader follow a running clock. */
export interface SlaStandingDocument extends Partial<SlaTargetDocument> {
  readonly clock: SlaStanding['clock'];
  readonly elapsed_ms?: number;
  readonly as_of: number;
  readonly near_at?: number;
  readonly due_at?: number;
  readonly overdue_at?: number;
}

/** A time the request was completed or cancelled and then taken up again. */
export interface StoppedIntervalDocument {
  readonly started_at: number;
  readonly ended_at: number;
}

export type GmSlaSummary = SlaStandingDocument & { readonly sla_breached_at?: number };

export function slaTargetOf(document: SlaTargetDocument): SlaTarget {
  return { milestone: document.milestone_type, amount: document.amount, amountUnit: document.amount_unit, unit: document.unit };
}

export function slaTargetDocument(target: SlaTarget): SlaTargetDocument {
  return { milestone_type: target.milestone, amount: target.amount, amount_unit: target.amountUnit, unit: target.unit };
}

export function slaStandingDocument(standing: SlaStanding, target: SlaTarget | undefined, asOf: number): SlaStandingDocument {
  return {
    ...(target === undefined ? {} : slaTargetDocument(target)),
    clock: standing.clock,
    as_of: asOf,
    ...(standing.elapsed === undefined ? {} : { elapsed_ms: standing.elapsed }),
    ...(standing.nearAt === undefined ? {} : { near_at: standing.nearAt }),
    ...(standing.dueAt === undefined ? {} : { due_at: standing.dueAt }),
    ...(standing.overdueAt === undefined ? {} : { overdue_at: standing.overdueAt }),
  };
}

/** The terms that apply now: the adjusted ones when the labels changed, else the ones first copied. */
export function currentSlaTarget(record: Pick<RequestRecord, 'sla_snapshot' | 'sla_adjustment'>): SlaTarget | undefined {
  const document = record.sla_adjustment === undefined ? record.sla_snapshot : record.sla_adjustment.target;
  return document === undefined ? undefined : slaTargetOf(document);
}

type StoredWait = Readonly<Record<string, unknown>>;

/** Stored waiting intervals as pauses. A damaged document is refused, never guessed. */
export function waitingIntervalsForSla(documents: Iterable<StoredWait>): readonly WaitingInterval[] {
  return [...documents].map((document) => {
    const time = (key: string) => {
      const value = document[key];
      if (value === undefined) return undefined;
      if (!Number.isSafeInteger(value)) throw new RangeError(`waiting interval ${String(document.interval_id)} has a damaged ${key}`);
      return value as number;
    };
    const startedAt = time('started_at');
    if (startedAt === undefined) throw new RangeError(`waiting interval ${String(document.interval_id)} has no start`);
    const respondedAt = time('responded_at');
    const exitedAt = time('exited_at');
    return { startedAt, ...(respondedAt === undefined ? {} : { respondedAt }), ...(exitedAt === undefined ? {} : { exitedAt }) };
  });
}

export function slaFactsOf(record: RequestRecord, waits: Iterable<StoredWait>, holds: Iterable<HoldIntervalDocument>): SlaFacts {
  return {
    createdAt: record.created_at,
    completedAt: record.completed_at,
    cancelledAt: record.cancelled_at,
    coordinatedAt: record.coordinate_at,
    waits: waitingIntervalsForSla(waits),
    holds: holdIntervalsForSla(holds),
    stops: (record.stopped_intervals ?? []).map((stop) => ({ startedAt: stop.started_at, endedAt: stop.ended_at })),
  };
}

/** The other way: a stored summary (instants as numbers) for the domain's `slaDisplayNow`. */
export function slaStandingOf({ clock, near_at: nearAt, due_at: dueAt, overdue_at: overdueAt, sla_breached_at: breachedAt }: GmSlaSummary): SlaStanding {
  return {
    clock,
    ...(nearAt === undefined ? {} : { nearAt }),
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(overdueAt === undefined ? {} : { overdueAt }),
    ...(breachedAt === undefined ? {} : { breachedAt }),
  };
}

/** `gm_request_summaries/{id}.sla`; absent = “ยังไม่กำหนด SLA”. */
export function gmSlaSummary(record: Pick<RequestRecord, 'sla_standing' | 'sla_breached_at'>): GmSlaSummary | undefined {
  if (record.sla_standing === undefined) return undefined;
  return { ...record.sla_standing, ...(record.sla_breached_at === undefined ? {} : { sla_breached_at: record.sla_breached_at }) };
}

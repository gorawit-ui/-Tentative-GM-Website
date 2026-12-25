// M01 — SLA rules (D-TP-15/17/19/20/22/33, C8, Part 6 §6.7). Pure; every time calculation is @gm/time's.
//   policy      one per topic × priority, set by the GM Admin; none (or switched off) = “ยังไม่กำหนด SLA”
//   terms       copied into the job when they start to apply, so a later policy change leaves it alone
//   clock       from the card's creation; waits (until answered) and holds pause it; done / cancelled stop
//               it, and a reopened job goes on from what it had used
//   breach      the moment the target was passed is kept whatever happens later
import { BUSINESS_DAY_MS, HOUR_MS, slaReading, type CalendarSnapshot, type DurationUnit, type HoldInterval, type Instant, type SlaClock, type WaitingInterval } from '@gm/time';
import { OPEN_STATUSES, reject, requireGmActor, requireStatus, requireWritable, type RequestStatus } from './command-guards';
import type { Actor, GmCategory } from './request-creation';
import { TOPICS, type Priority, type TopicCode } from './trello-taxonomy';

/** What ends the clock: the work done, or a technician arranged (accepting the job is neither). */
export const SLA_MILESTONES = ['completion', 'coordination'] as const;
export type SlaMilestone = (typeof SLA_MILESTONES)[number];
export const SLA_AMOUNT_UNITS = ['days', 'hours'] as const;
export type SlaAmountUnit = (typeof SLA_AMOUNT_UNITS)[number];
export const SLA_CLOCK_UNITS = ['business_days', 'continuous_24h'] as const satisfies readonly DurationUnit[];

export interface SlaTarget {
  readonly milestone: SlaMilestone;
  readonly amount: number;
  readonly amountUnit: SlaAmountUnit;
  /** Which days count: open days of the calendar, or every day. */
  readonly unit: DurationUnit;
}

export interface SlaPolicyInput {
  readonly topic: TopicCode;
  readonly priority: Priority;
  readonly target: SlaTarget;
  readonly enabled: boolean;
}

const MAX_DAYS = 365;

export function slaPolicyKey(topic: TopicCode, priority: Priority): string {
  return `${topic}--${priority}`;
}

/** The target in milliseconds of its own clock: one business day is 24 hours on open days (PRD §6.1). */
export function slaBudget(target: Pick<SlaTarget, 'amount' | 'amountUnit'>): number {
  return target.amount * (target.amountUnit === 'days' ? BUSINESS_DAY_MS : HOUR_MS);
}

export function planSlaPolicies(inputs: readonly SlaPolicyInput[]): readonly (SlaPolicyInput & { readonly key: string })[] {
  if (inputs.length === 0) return reject('SLA_POLICIES_EMPTY', 'No policy was given');
  const planned = inputs.map((input) => {
    const { amount, amountUnit } = input.target;
    const max = amountUnit === 'days' ? MAX_DAYS : MAX_DAYS * 24;
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > max) reject('SLA_AMOUNT_INVALID', `The target must be a whole number from 1 to ${max} ${amountUnit}`);
    return { key: slaPolicyKey(input.topic, input.priority), ...input };
  });
  if (new Set(planned.map((policy) => policy.key)).size !== planned.length) return reject('SLA_POLICY_DUPLICATE', 'A topic and priority was given twice');
  return planned;
}

const PRIORITY_DAYS: Readonly<Record<Priority, number | undefined>> = { very_urgent: 1, urgent: 3, important: 5, normal: 7, not_urgent: undefined };

/** D-TP-33: what the Admin page fills in before anyone has confirmed it. It never applies by itself. */
export function prefilledSlaTarget(priority: Priority): SlaTarget | undefined {
  const amount = PRIORITY_DAYS[priority];
  return amount === undefined ? undefined : { milestone: 'completion', amount, amountUnit: 'days', unit: 'business_days' };
}

/** What happened to one job, as far as its SLA is concerned. */
export interface SlaFacts {
  readonly createdAt: Instant;
  readonly completedAt?: Instant | undefined;
  readonly cancelledAt?: Instant | undefined;
  readonly coordinatedAt?: Instant | undefined;
  readonly waits: readonly WaitingInterval[];
  readonly holds: readonly HoldInterval[];
  /** Times it was completed or cancelled and then taken up again. */
  readonly stops: readonly { readonly startedAt: Instant; readonly endedAt: Instant }[];
}

/** The start and the first due time, before any pause: kept for reports (C8 `original_due_at`). */
export function attachSla(target: SlaTarget, calendar: CalendarSnapshot, createdAt: Instant): { readonly startedAt: Instant; readonly originalDueAt: Instant } {
  const reading = slaReading({ startedAt: createdAt, unit: target.unit, calendarSnapshot: calendar, waitingIntervals: [] }, slaBudget(target), createdAt);
  return { startedAt: createdAt, originalDueAt: reading.dueAt! };
}

/** How an SLA stands as of one write; the instants let a reader follow a running clock without the history. */
export interface SlaStanding {
  readonly clock: 'running' | 'paused' | 'stopped';
  readonly elapsed?: number;
  readonly budget?: number;
  readonly nearAt?: Instant;
  readonly dueAt?: Instant;
  readonly overdueAt?: Instant;
  readonly breachedAt?: Instant;
}

/** `target` undefined = the job had an SLA, but its topic and priority have none now: only a breach is left. */
export function evaluateSla(input: {
  readonly target: SlaTarget | undefined;
  readonly calendar: CalendarSnapshot;
  readonly facts: SlaFacts;
  /** A breach already recorded. */
  readonly breachedAt?: Instant | undefined;
  readonly now: Instant;
}): SlaStanding | undefined {
  const { target, calendar, facts } = input;
  if (target === undefined) return input.breachedAt === undefined ? undefined : { clock: 'stopped', breachedAt: input.breachedAt };
  const ended = [facts.completedAt, facts.cancelledAt, target.milestone === 'coordination' ? facts.coordinatedAt : undefined].filter((value): value is Instant => value !== undefined);
  const clock: SlaClock = {
    startedAt: facts.createdAt,
    ...(ended.length === 0 ? {} : { stoppedAt: Math.min(...ended) }),
    unit: target.unit,
    calendarSnapshot: calendar,
    waitingIntervals: facts.waits,
    holdIntervals: [...facts.holds, ...facts.stops.map((stop) => ({ startedAt: stop.startedAt, releasedAt: stop.endedAt }))],
  };
  const budget = slaBudget(target);
  // Two servers' clocks may differ by a moment; a job is never evaluated before it began.
  const { breached, clock: state, elapsed, nearAt, dueAt, overdueAt } = slaReading(clock, budget, Math.max(input.now, facts.createdAt));
  const breachedAt = input.breachedAt ?? (breached ? overdueAt : undefined);
  return {
    clock: state,
    elapsed,
    budget,
    ...(nearAt === undefined ? {} : { nearAt }),
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(overdueAt === undefined ? {} : { overdueAt }),
    ...(breachedAt === undefined ? {} : { breachedAt }),
  };
}

export type SlaDisplay = 'ok' | 'near' | 'over' | 'paused' | 'unset';

/** What a card says now. Overdue wins over paused: a pause does not clear it (D-TP-17). */
export function slaDisplayNow(sla: Pick<SlaStanding, 'clock' | 'nearAt' | 'overdueAt' | 'breachedAt'> | undefined, now: Instant): SlaDisplay {
  if (sla === undefined) return 'unset';
  if (sla.breachedAt !== undefined) return 'over';
  if (sla.clock === 'paused') return 'paused';
  if (sla.clock === 'stopped') return 'ok';
  if (sla.overdueAt !== undefined && now >= sla.overdueAt) return 'over';
  return sla.nearAt !== undefined && now >= sla.nearAt ? 'near' : 'ok';
}

/**
 * FU-61: a GM sets the topic and priority of an open job (both as they should be after it). Not GM progress,
 * so the stale clock does not move (PRD §6.4). The category stays unless another is given (Y01); it decides
 * which topics fit, and is in the answer only when it changed.
 */
export function changeLabels(
  job: { readonly source: 'web' | 'trello'; readonly status: RequestStatus; readonly category: GmCategory; readonly topic?: TopicCode | undefined; readonly priority: Priority },
  command: { readonly actor: Actor; readonly category?: GmCategory | undefined; readonly topic?: TopicCode | undefined; readonly priority: Priority },
): { readonly category?: GmCategory; readonly topic?: TopicCode; readonly priority: Priority } {
  requireWritable(job);
  requireGmActor(command.actor);
  requireStatus(job, OPEN_STATUSES, 'change labels');
  const { category = job.category, topic, priority } = command;
  if (topic !== undefined && TOPICS[topic].category !== category) reject('TOPIC_CATEGORY_MISMATCH', 'The topic belongs to another category');
  if (category === job.category && topic === job.topic && priority === job.priority) reject('LABELS_UNCHANGED', 'The labels are already these');
  return { ...(category === job.category ? {} : { category }), ...(topic === undefined ? {} : { topic }), priority };
}

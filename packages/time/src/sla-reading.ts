// M01 — where one SLA stands against its budget (C8, Part 6 §6.7): the same pauses and units as `slaElapsed`,
// plus the instants a screen or a query can compare with the clock without reading any history again.
import { addBusinessDuration } from './business-time';
import type { Instant } from './calendar';
import { measure, pausesOf, slaElapsed, type SlaClock } from './waiting-time';

/** “ใกล้ครบ”: this share of the budget or less is left (PRD §6.9). */
export const SLA_NEAR_SHARE = 0.25;

export interface SlaReading {
  /** `stopped`: the milestone was reached; `paused`: an open wait or hold. */
  readonly clock: 'running' | 'paused' | 'stopped';
  /** Raw milliseconds used, in the unit of the clock. */
  readonly elapsed: number;
  /** More than the budget was used (exactly the budget is in time). */
  readonly breached: boolean;
  /** When 25 % of the budget is left; only while running. */
  readonly nearAt?: Instant;
  /** When the budget is used up: while running, or once it was. A paused clock has none — it moves. */
  readonly dueAt?: Instant;
  /** First instant past the budget: skips closed days, so `now >= overdueAt` is the breach itself. */
  readonly overdueAt?: Instant;
}

/** The first instant at which `target` has been used; `undefined` = not reached and not running towards it. */
function reachedAt(request: SlaClock, now: Instant, target: number, running: boolean): Instant | undefined {
  const { end, pauses } = pausesOf(request, now);
  const add = (start: Instant, amount: number) => (request.unit === 'business_days' ? addBusinessDuration(start, amount, request.calendarSnapshot) : start + amount);
  let remaining = target;
  let cursor = request.startedAt;
  for (const stretch of [...pauses, { start: end, end }]) {
    const used = measure(cursor, stretch.start, request.unit, request.calendarSnapshot);
    if (remaining <= used) return add(cursor, remaining);
    remaining -= used;
    cursor = stretch.end;
  }
  return running ? add(end, remaining) : undefined;
}

export function slaReading(request: SlaClock, budget: number, now: Instant): SlaReading {
  if (!Number.isSafeInteger(budget) || budget <= 0) throw new RangeError('budget must be a positive whole number of milliseconds');
  const elapsed = slaElapsed(request, now);
  const stopped = request.stoppedAt !== undefined && request.stoppedAt <= now;
  const openWait = request.waitingIntervals.some((wait) => wait.startedAt <= now && (wait.respondedAt ?? Infinity) > now && (wait.exitedAt ?? Infinity) > now);
  const openHold = (request.holdIntervals ?? []).some((hold) => hold.startedAt <= now && (hold.releasedAt ?? Infinity) > now);
  const clock = stopped ? 'stopped' : openWait || openHold ? 'paused' : 'running';
  const running = clock === 'running';
  const breached = elapsed > budget;
  const base = { clock, elapsed, breached } as const;
  if (!running && !breached) return base;
  const dueAt = reachedAt(request, now, budget, running);
  const overdueAt = reachedAt(request, now, budget + 1, running);
  const nearAt = running ? reachedAt(request, now, Math.ceil(budget * (1 - SLA_NEAR_SHARE)), true) : undefined;
  return {
    ...base,
    ...(nearAt === undefined ? {} : { nearAt }),
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(overdueAt === undefined ? {} : { overdueAt }),
  };
}

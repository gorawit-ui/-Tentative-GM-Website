// M04 (B09, D-TP-30, D-TP-70, D-TP-71, PRD §6.9) — one GM's morning digest: their own open jobs that are over their SLA, near
// it, due before the day ends, or that nobody has moved for more than 3 business days. The same rules as the board and
// the home page, so the message and the page it links to say the same; “due today” is the digest's own: with a target of
// one day, a job made late in the afternoon would otherwise go from in time to late between two mornings. Pure; it
// includes confidential jobs, whose title the message leaves out.
import { startOfNextBangkokDay, type Instant } from '@gm/time';
import { boardSection } from './board';
import { isStaleNow, type BoardCard } from './board-view';
import { ownerIds } from './lifecycle';
import { slaDisplayNow, type SlaStanding } from './sla';

/** Why a job is told, most urgent first; a job has the first one that fits. */
export const DIGEST_REASONS = ['over', 'near', 'today', 'stale'] as const;
export type DigestReason = (typeof DIGEST_REASONS)[number];
/** In the order they are read: one's own jobs, then (GM Admin only) those nobody has. */
export const DIGEST_GROUPS = [...DIGEST_REASONS, 'unassigned'] as const;
export type DigestGroupKey = (typeof DIGEST_GROUPS)[number];

export interface DigestJob
  extends Pick<BoardCard, 'requestId' | 'number' | 'title' | 'isConfidential' | 'status' | 'assigneeId' | 'handlerId' | 'closedAt' | 'cancelledAt' | 'lastUpdatedAt' | 'stale' | 'staleThresholdAt'> {
  readonly sla?: Pick<SlaStanding, 'clock' | 'nearAt' | 'dueAt' | 'overdueAt' | 'breachedAt'> | undefined;
}

/** `at` = late since / due at / last moved. */
export type ToldJob = DigestJob & { readonly reason: DigestReason; readonly at: Instant };

export interface DigestGroup {
  readonly key: DigestGroupKey;
  /** Most urgent first. */
  readonly jobs: readonly ToldJob[];
}

function told(job: DigestJob, now: Instant): ToldJob | undefined {
  const sla = slaDisplayNow(job.sla, now);
  if (sla === 'over') return { ...job, reason: 'over', at: job.sla?.breachedAt ?? job.sla?.overdueAt ?? now };
  if (sla === 'near') return { ...job, reason: 'near', at: job.sla?.dueAt ?? now };
  if (job.sla?.clock === 'running' && job.sla.dueAt !== undefined && job.sla.dueAt < startOfNextBangkokDay(now)) return { ...job, reason: 'today', at: job.sla.dueAt };
  return isStaleNow(job, now) ? { ...job, reason: 'stale', at: job.lastUpdatedAt } : undefined;
}

/**
 * Only the groups that have something: none at all = nothing to tell this person today. `tellUnassigned` (a GM Admin):
 * with the jobs nobody has, for the same reasons, since no one else's digest has them (FU-85).
 */
export function digestOf(jobs: readonly DigestJob[], personId: string, now: Instant, tellUnassigned = false): readonly DigestGroup[] {
  const groups = new Map<DigestGroupKey, ToldJob[]>(DIGEST_GROUPS.map((key) => [key, []]));
  for (const job of jobs) {
    const owners = ownerIds(job);
    const mine = owners.includes(personId);
    if ((!mine && !(tellUnassigned && owners.length === 0)) || boardSection(job, now) !== 'open') continue;
    const found = told(job, now);
    if (found !== undefined) groups.get(mine ? found.reason : 'unassigned')?.push(found);
  }
  const urgency = (job: ToldJob) => DIGEST_REASONS.indexOf(job.reason);
  return [...groups]
    .map(([key, found]) => ({ key, jobs: found.sort((a, b) => urgency(a) - urgency(b) || a.at - b.at || a.number.localeCompare(b.number)) }))
    .filter((group) => group.jobs.length > 0);
}

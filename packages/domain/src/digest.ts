// M04 (B09, D-TP-30, D-TP-70, PRD §6.9) — one GM's morning digest: their own open jobs that are over their SLA, near
// it, due before the day ends, or that nobody has moved for more than 3 business days. The same rules as the board and
// the home page, so the message and the page it links to say the same; “due today” is the digest's own: with a target of
// one day, a job made late in the afternoon would otherwise go from in time to late between two mornings. Pure; it
// includes confidential jobs, whose title the message leaves out.
import { startOfNextBangkokDay, type Instant } from '@gm/time';
import { boardSection } from './board';
import { isStaleNow, type BoardCard } from './board-view';
import { ownerIds } from './lifecycle';
import { slaDisplayNow, type SlaStanding } from './sla';

/** In the order they are read; a job is in the first one that fits. */
export const DIGEST_GROUPS = ['over', 'near', 'today', 'stale'] as const;
export type DigestGroupKey = (typeof DIGEST_GROUPS)[number];

export interface DigestJob
  extends Pick<BoardCard, 'requestId' | 'number' | 'title' | 'isConfidential' | 'status' | 'assigneeId' | 'handlerId' | 'closedAt' | 'cancelledAt' | 'lastUpdatedAt' | 'stale' | 'staleThresholdAt'> {
  readonly sla?: Pick<SlaStanding, 'clock' | 'nearAt' | 'dueAt' | 'overdueAt' | 'breachedAt'> | undefined;
}

export interface DigestGroup<Job extends DigestJob = DigestJob> {
  readonly key: DigestGroupKey;
  /** Most urgent first; `at` = late since / due at / last moved. */
  readonly jobs: readonly (Job & { readonly at: Instant })[];
}

/** Only the groups that have something: none at all = nothing to tell this person today. */
export function digestOf<Job extends DigestJob>(jobs: readonly Job[], personId: string, now: Instant): readonly DigestGroup<Job>[] {
  const groups: Record<DigestGroupKey, (Job & { readonly at: Instant })[]> = { over: [], near: [], today: [], stale: [] };
  const dayEnds = startOfNextBangkokDay(now);
  for (const job of jobs) {
    if (!ownerIds(job).includes(personId) || boardSection(job, now) !== 'open') continue;
    const sla = slaDisplayNow(job.sla, now);
    if (sla === 'over') groups.over.push({ ...job, at: job.sla?.breachedAt ?? job.sla?.overdueAt ?? now });
    else if (sla === 'near') groups.near.push({ ...job, at: job.sla?.dueAt ?? now });
    else if (job.sla?.clock === 'running' && job.sla.dueAt !== undefined && job.sla.dueAt < dayEnds) groups.today.push({ ...job, at: job.sla.dueAt });
    else if (isStaleNow(job, now)) groups.stale.push({ ...job, at: job.lastUpdatedAt });
  }
  return DIGEST_GROUPS.map((key) => ({ key, jobs: groups[key].sort((a, b) => a.at - b.at || a.number.localeCompare(b.number)) })).filter((group) => group.jobs.length > 0);
}

// M04 (D-TP-70) — the outbox entry of one GM's morning digest and what it says. The entry is a person and a date only:
// the ID is made of the two, so a day's digest exists once however often the job runs, and nothing about a request is
// stored in it. The jobs are read when it is sent, so a retry says what is true then.
import { outboxDocument, outboxId } from '@gm/api/commands';
import { slaStandingOf, type GmSlaSummary } from '@gm/contracts';
import { OPEN_STATUSES, digestOf, type DigestGroup, type DigestJob, type RequestStatus } from '@gm/domain';
import type { Instant } from '@gm/time';
import type { StoredData, WorkerTransaction } from './store';

export const DIGEST_EVENT_KIND = 'digest';
/** Open jobs of one person read for one message, per role (a GM holds tens, not hundreds). */
export const MAX_DIGEST_READ = 300;

export function digestEntry(businessDate: string, recipientId: string, now: Instant): { readonly id: string; readonly data: Record<string, unknown> } {
  const eventId = `digest:${businessDate}`;
  return {
    id: outboxId(eventId, recipientId, 'auto'),
    data: outboxDocument({
      event_id: eventId,
      event_kind: DIGEST_EVENT_KIND,
      business_date: businessDate,
      recipient_id: recipientId,
      audience: 'gm',
      channel: 'auto',
      state: 'pending',
      attempts: 0,
      next_attempt_at: now,
      created_at: now,
    }),
  };
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const instant = (value: unknown): Instant | undefined => (Number.isSafeInteger(value) ? (value as Instant) : undefined);

function digestJobOf(requestId: string, summary: StoredData): DigestJob {
  return {
    requestId,
    number: text(summary.request_number) ?? requestId,
    title: text(summary.summary_title) ?? '',
    // Anything but a clear “no” is treated as confidential (C3).
    isConfidential: summary.is_confidential !== false,
    status: summary.status as RequestStatus,
    assigneeId: text(summary.assignee_id),
    handlerId: text(summary.handler_id),
    lastUpdatedAt: instant(summary.last_updated_at) ?? 0,
    stale: summary.stale === true,
    staleThresholdAt: instant(summary.stale_threshold_at),
    sla: summary.sla === undefined ? undefined : slaStandingOf(summary.sla as GmSlaSummary),
  };
}

/**
 * The person's open jobs as the GM board has them now: main owner, or the one it was handed to (U10); for a GM Admin
 * also those nobody has (D-TP-71).
 */
export async function readDigest(transaction: WorkerTransaction, personId: string, now: Instant, isAdmin: boolean): Promise<readonly DigestGroup[]> {
  const { query } = transaction;
  if (query === undefined) throw new Error('this store cannot query open requests');
  const jobs = new Map<string, DigestJob>();
  const whose = [{ field: 'assignee_id', value: personId }, { field: 'handler_id', value: personId }, ...(isAdmin ? [{ field: 'is_assigned', value: false }] : [])];
  for (const { field, value } of whose) {
    const rows = await query('gm_request_summaries', [{ field, op: '==', value }, { field: 'status', op: 'in', value: OPEN_STATUSES }], MAX_DIGEST_READ);
    for (const { id, data } of rows) jobs.set(id, digestJobOf(id, data));
  }
  return digestOf([...jobs.values()], personId, now, isAdmin);
}

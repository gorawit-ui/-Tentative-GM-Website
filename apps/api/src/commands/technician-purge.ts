// M06 (Q-TP-17) — a technician's name and phone typed into one job are taken out 90 days after it ended. The
// write that ends a job (and any later one) stores `scheduled_work/typed_contact_purge-{id}` with the due time;
// the tick runs it, on the job as it is then: opened again, ended later, or nothing typed any more = nothing
// done. Not an event of the job — no revision, history or unread step — and a second run changes nothing.
import { gmRepairSummary, repairDetailsDocument, repairDetailsOf, type RequestRecord } from '@gm/contracts';
import { typedTechnicianPurgeAt, withoutTypedTechnician } from '@gm/domain';
import type { Instant } from '@gm/time';
import { GM_REQUEST_DETAILS_COLLECTION, GM_SUMMARIES_COLLECTION } from './execute-command';
import { loadRequest, type RecordTransaction } from './request-change';

export const technicianPurgeJobPath = (requestId: string): string => `scheduled_work/typed_contact_purge-${requestId}`;

const purgeAt = (record: RequestRecord): Instant | undefined =>
  typedTechnicianPurgeAt({ status: record.status, closedAt: record.closed_at, cancelledAt: record.cancelled_at, details: repairDetailsOf(record.repair_details) });

/** The job to store with a write of the request; none while it is open or nothing was typed. */
export function technicianPurgeJob(requestId: string, record: RequestRecord, now: Instant): Record<string, unknown> | undefined {
  const at = purgeAt(record);
  return at === undefined ? undefined : { kind: 'typed_contact_purge', state: 'scheduled', next_run_at: at, attempts: 0, created_at: now, request_id: requestId };
}

export type TechnicianPurge = { readonly kind: 'purged' } | { readonly kind: 'nothing' } | { readonly kind: 'not_due'; readonly dueAt: Instant };

export async function purgeTypedTechnician(transaction: RecordTransaction, input: { readonly requestId: string; readonly now: Instant }): Promise<TechnicianPurge> {
  const { requestId, now } = input;
  const loaded = await loadRequest(transaction, requestId);
  const dueAt = loaded === undefined ? undefined : purgeAt(loaded.record);
  if (loaded === undefined || dueAt === undefined) return { kind: 'nothing' };
  if (dueAt > now) return { kind: 'not_due', dueAt };
  const detailPath = `${GM_REQUEST_DETAILS_COLLECTION}/${requestId}`;
  const summaryPath = `${GM_SUMMARIES_COLLECTION}/${requestId}`;
  const { repair_details: _typed, ...detail } = (await transaction.get(detailPath)) ?? {};
  const summary = await transaction.get(summaryPath);
  const kept = repairDetailsDocument(withoutTypedTechnician(repairDetailsOf(loaded.record.repair_details)));
  transaction.set(detailPath, { ...detail, ...(kept === undefined ? {} : { repair_details: kept }) });
  if (summary !== undefined) {
    const { has_repair_details: _has, repair_type_label: _label, ...rest } = summary;
    transaction.set(summaryPath, { ...rest, ...gmRepairSummary(kept) });
  }
  return { kind: 'purged' };
}

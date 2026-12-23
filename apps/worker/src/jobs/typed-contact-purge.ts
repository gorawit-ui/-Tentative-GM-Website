// M06 (Q-TP-17) — the `typed_contact_purge` job of one request: 90 days after it ended, the technician's name
// and phone typed into it go. The API's transaction decides on the latest request, so a job opened again, or
// closed again later, is left alone or done on its new day; a rerun changes nothing.
import { purgeTypedTechnician } from '@gm/api/commands';
import { JobFailed, type JobHandler } from '../scheduled-work';

export function typedContactPurgeJob(): JobHandler {
  return async (context) => {
    const requestId = context.job.data.request_id;
    if (typeof requestId !== 'string' || requestId === '') throw new JobFailed('JOB_INVALID', true);
    const run = await context.runChecked((transaction) => purgeTypedTechnician(transaction, { requestId, now: context.now }));
    if (run.kind !== 'ran' || run.value.kind === 'nothing') return { kind: 'superseded' };
    return run.value.kind === 'not_due' ? { kind: 'reschedule', at: run.value.dueAt } : { kind: 'done' };
  };
}

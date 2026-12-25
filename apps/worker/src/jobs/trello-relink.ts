// FU-92 (D-TP-82) — after an older copy of the database was put back and nobody had kept which card is of which job: the
// cards are looked for first (trello-reconcile), and everything else about Trello waits. Otherwise a job whose card was
// made after the copy gets a second one, and that card becomes a second job.
import { TRELLO_RELINK_PATH } from '@gm/api/commands';
import { MINUTE_MS, addElapsed, type Instant } from '@gm/time';
import type { JobOutcome } from '@gm/domain';
import { SCHEDULED_WORK_COLLECTION } from '../scheduled-work';
import type { WorkerTransaction } from '../store';

export const RELINK_JOB_PATH = `${SCHEDULED_WORK_COLLECTION}/trello_reconcile-relink`;

/** True = this job has to wait; it has all its tries before it when its turn comes. */
export async function waitsForRelink(transaction: WorkerTransaction, jobId: string): Promise<boolean> {
  if ((await transaction.get(TRELLO_RELINK_PATH)) === undefined) return false;
  const path = `${SCHEDULED_WORK_COLLECTION}/${jobId}`;
  transaction.set(path, { ...(await transaction.get(path)), attempts: 0 });
  return true;
}
/** Sooner than the next tick, which is what really paces it. */
export const afterRelink = (now: Instant): JobOutcome => ({ kind: 'reschedule', at: addElapsed(now, 5 * MINUTE_MS) });

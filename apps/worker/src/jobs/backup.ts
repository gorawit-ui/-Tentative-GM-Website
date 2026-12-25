// FU-89 (D-TP-80, Part 6 §6.9/§6.13) — the `backup` job: one per Bangkok day, started by the tick there is. It asks
// Firestore for a copy of the whole database at one moment, then looks again at each tick until the copy is there.
// The day, the copy's name and the operation are kept on the job, and what is already running is looked up before one is
// started, so an answer that got lost, a second worker or a retry never makes a second copy of the same thing.
import { BACKUP_TIMEOUT_MS, MAX_EXPORTS_PER_DAY, backupPrefix, type BackupState } from '@gm/domain';
import { MINUTE_MS, addElapsed, bangkokDateOf, isIsoDate, lastWholeMinute, type Instant } from '@gm/time';
import type { DatabaseExports, ExportOperation } from '../database-export';
import { JobFailed, SCHEDULED_WORK_COLLECTION, type JobContext, type JobHandler } from '../scheduled-work';

/** Read by the Admin's health page. */
export const BACKUP_STATE_PATH = 'integration_state/backup';
export const backupJobId = (bangkokDate: string): string => `backup-${bangkokDate}`;
/** How long until the next look; the 15-minute tick is what really paces it. */
const LOOK_AGAIN_MS = 5 * MINUTE_MS;

interface Copy {
  /** Copies started for this day so far. */
  readonly export_count: number;
  readonly export_prefix: string;
  readonly snapshot_at: Instant;
  readonly export_started_at: Instant;
  readonly operation?: string;
}

function copyOf(data: Readonly<Record<string, unknown>>): Copy | undefined {
  const { export_count: count, export_prefix: prefix, snapshot_at: snapshotAt, export_started_at: startedAt, operation } = data;
  if (typeof prefix !== 'string' || !Number.isSafeInteger(count) || !Number.isSafeInteger(snapshotAt) || !Number.isSafeInteger(startedAt)) return undefined;
  return { export_count: count as number, export_prefix: prefix, snapshot_at: snapshotAt as Instant, export_started_at: startedAt as Instant, ...(typeof operation === 'string' ? { operation } : {}) };
}

/** One write, if this worker still has the job; else the other one goes on from what is stored. */
async function write(context: JobContext, work: Parameters<JobContext['runChecked']>[0]): Promise<void> {
  if ((await context.runChecked(work)).kind !== 'ran') throw new JobFailed('JOB_LEASE_LOST');
}

function keep(context: JobContext, fields: object): Promise<void> {
  const path = `${SCHEDULED_WORK_COLLECTION}/${context.job.id}`;
  return write(context, async (transaction) => transaction.set(path, { ...(await transaction.get(path)), ...fields }));
}

/** The first name of the day nobody has used: after a restore the job forgets the copies made since. */
function freePrefix(date: string, known: readonly ExportOperation[]): string {
  let sequence = 1;
  while (known.some(({ prefix }) => prefix === backupPrefix(date, sequence))) sequence += 1;
  return backupPrefix(date, sequence);
}

export function backupJob(exports: DatabaseExports): JobHandler {
  return async (context) => {
    const { business_date: date } = context.job.data;
    if (!isIsoDate(date)) throw new JobFailed('JOB_INVALID', true);
    let copy = copyOf(context.job.data);
    let operation: ExportOperation | undefined;

    if (copy?.operation !== undefined) operation = await exports.get(copy.operation);
    else {
      const known = await exports.list();
      operation = copy === undefined ? undefined : known.find(({ prefix, state }) => prefix === copy?.export_prefix && state !== 'failed');
      if (operation === undefined) {
        // A day late is another day's copy, which has its own job (also after a restore: this one may be of the past).
        if (bangkokDateOf(context.now) !== date) return { kind: 'superseded' };
        // Somebody's own export, yesterday's that hangs, or an import: a restore is going on.
        if (known.some(({ state }) => state === 'running')) throw new JobFailed('EXPORT_ALREADY_RUNNING');
        const count = (copy?.export_count ?? 0) + 1;
        if (count > MAX_EXPORTS_PER_DAY) throw new JobFailed('EXPORT_TRIED_ENOUGH', true);
        copy = { export_count: count, export_prefix: freePrefix(date, known), snapshot_at: lastWholeMinute(context.now), export_started_at: context.now };
        // Kept before asking: if the answer is lost, the next attempt finds the copy by its name.
        await keep(context, copy);
        try {
          operation = await exports.start(copy.export_prefix, copy.snapshot_at);
        } catch (error) {
          // Refused: nothing was started, so it is not one of the day's three; the job's own attempts are the limit.
          if (error instanceof JobFailed && error.code.startsWith('EXPORT_HTTP_4')) await keep(context, { export_count: count - 1 });
          throw error;
        }
      }
      await keep(context, { operation: operation.name });
    }

    const { export_started_at: startedAt, snapshot_at: snapshotAt, export_prefix: prefix, export_count: count } = copy!;
    if (operation.state === 'running') {
      if (context.now - startedAt > BACKUP_TIMEOUT_MS) throw new JobFailed('EXPORT_NEVER_FINISHED', true);
      // Waiting is not a failed attempt.
      await keep(context, { attempts: 0 });
      return { kind: 'reschedule', at: addElapsed(context.now, LOOK_AGAIN_MS) };
    }
    if (operation.state === 'failed') {
      // The next attempt starts another, under another name.
      await keep(context, { operation: null });
      throw new JobFailed('EXPORT_FAILED', count >= MAX_EXPORTS_PER_DAY);
    }
    await write(context, async (transaction) => {
      const latest = (await transaction.get(BACKUP_STATE_PATH))?.snapshot_at;
      if (typeof latest === 'number' && latest >= snapshotAt) return;
      transaction.set(BACKUP_STATE_PATH, { snapshot_at: snapshotAt, completed_at: context.now, prefix } satisfies BackupState);
    });
    return { kind: 'done' };
  };
}

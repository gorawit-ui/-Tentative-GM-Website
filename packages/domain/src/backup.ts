// FU-89 (D-TP-80, Part 6 §6.13) — the daily copy of the database: how old the newest may be before the Admin sees
// red, how long one may take, and what a stored state says on the health page. Making it is the worker's.
import { MINUTE_MS, type Instant } from '@gm/time';

/** Part 6 §6.13. Old ones go by the bucket's own rule (infra/backup-bucket-lifecycle.json), never by this system. */
export const BACKUP_DAYS_KEPT = 7;
/**
 * The copy of 03:00 is a day old the next night; a night's five attempts are over by about 08:20. Older than this
 * at 09:00 means a night without one, on the morning after it.
 */
export const BACKUP_STALE_AFTER_MS = 30 * 60 * MINUTE_MS;
/** A small database is copied in minutes: past this it is not going to finish. */
export const BACKUP_TIMEOUT_MS = 6 * 60 * MINUTE_MS;
/** Copies started for one day, whatever happened to them: each reads every document (Part 6 §6.12). */
export const MAX_EXPORTS_PER_DAY = 3;

/** `integration_state/backup`, written when a copy is complete. */
export interface BackupState {
  /** The moment the copy shows, not when it was finished. */
  readonly snapshot_at: Instant;
  readonly completed_at: Instant;
  /** Where in the bucket: `firestore/2027-01-11-1`. */
  readonly prefix: string;
}

export function backupPrefix(businessDate: string, sequence: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate) || !Number.isSafeInteger(sequence) || sequence < 1) throw new RangeError('a copy is named by its day and a number from 1');
  return `firestore/${businessDate}-${sequence}`;
}

export type BackupHealth =
  | { readonly level: 'ok'; readonly snapshotAt: Instant }
  /** None yet: right on a new system, wrong on one in use. */
  | { readonly level: 'warning'; readonly reason: 'BACKUP_NEVER' }
  | { readonly level: 'red'; readonly reason: 'BACKUP_LATE'; readonly snapshotAt: Instant };

export function backupHealth(stored: unknown, now: Instant): BackupHealth {
  const snapshotAt = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>).snapshot_at : undefined;
  if (!Number.isSafeInteger(snapshotAt)) return { level: 'warning', reason: 'BACKUP_NEVER' };
  const at = snapshotAt as Instant;
  return now - at > BACKUP_STALE_AFTER_MS ? { level: 'red', reason: 'BACKUP_LATE', snapshotAt: at } : { level: 'ok', snapshotAt: at };
}

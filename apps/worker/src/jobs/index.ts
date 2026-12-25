// The worker's job handlers by kind, shared by the entrypoint and the emulator tests (A03 auto-close,
// A05 stale + presence reset, A10 display refresh, D-A10-2 release of a switched-off GM's requests,
// M06 typed technicians, Y02–Y04 Trello cards;
// M04 morning digest; FU-89 daily backup; B15 renewal… arrive with their tasks).
import type { LifecycleDirectories } from '@gm/api/commands';
import type { ScheduledWorkKind } from '@gm/domain';
import type { JobHandler } from '../scheduled-work';
import { databaseExports, type ExportConfig } from '../database-export';
import { autoCloseJob } from './auto-close';
import { backupJob } from './backup';
import { digestJob } from './digest';
import { displayRefreshJob } from './display-refresh';
import { presenceResetJob } from './presence-reset';
import { releaseAssignmentsJob } from './release-assignments';
import { staleJob } from './stale';
import { trelloCardJob } from './trello-card';
import { trelloReconcileJob } from './trello-reconcile';
import { trelloSyncJob, type TrelloSyncDeps } from './trello-sync';
import { typedContactPurgeJob } from './typed-contact-purge';

/**
 * `trello` (Y02): what the sync writes through; absent = this worker does not write to Trello. `backup` (FU-89): where the
 * daily copy of the database goes; absent = this worker makes none.
 */
export function workerJobHandlers(directories: LifecycleDirectories, trello?: TrelloSyncDeps, backup?: ExportConfig): Partial<Record<ScheduledWorkKind, JobHandler>> {
  return {
    auto_close: autoCloseJob(directories),
    stale: staleJob(),
    presence_reset: presenceResetJob(),
    display_refresh: displayRefreshJob(directories),
    release_assignments: releaseAssignmentsJob(directories),
    typed_contact_purge: typedContactPurgeJob(),
    digest: digestJob(directories),
    ...(backup === undefined ? {} : { backup: backupJob(databaseExports(backup)) }),
    ...(trello === undefined ? {} : { trello_sync: trelloSyncJob(trello, directories), trello_card: trelloCardJob(trello, directories), trello_reconcile: trelloReconcileJob(trello) }),
  };
}

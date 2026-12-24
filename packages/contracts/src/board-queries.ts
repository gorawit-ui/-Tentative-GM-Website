// U03 (FU-13, D-S11-3, Part 6 §6.11) — the queries behind the GM board, as data: the web client runs them
// (GM only, by the Rules), the Rules tests run the same ones, and the index test checks
// infra/firestore.indexes.json against them. The maintenance page (M03) runs the same sections for its one
// category; what a viewer reads, there and in the job list (U07), is `viewer_jobs` and nothing else (D-TP-44). Every query is sorted newest first and bounded; a section
// that fills its limit is continued from its last document, never cut silently.
import { MAINTENANCE_CATEGORY, OPEN_STATUSES, type GmCategory } from '@gm/domain';
import type { Instant } from '@gm/time';
import { ARCHIVE_PAGE_SIZE, MAX_LIST_LIMIT } from './query-limits';

export const BOARD_SECTIONS = ['open', 'awaiting', 'closed', 'cancelled'] as const;
export type BoardSectionKey = (typeof BOARD_SECTIONS)[number];

export interface BoardQuery {
  readonly collection: 'gm_request_summaries' | 'viewer_jobs';
  /** Only this category. */
  readonly category?: GmCategory;
  readonly where?: {
    readonly field: 'status' | 'awaiting_confirmation' | 'closed_at' | 'cancelled_at';
    readonly op: 'in' | '==' | '>';
    readonly value: readonly string[] | boolean | number;
    /** `value` is epoch milliseconds, stored as a Timestamp. */
    readonly instant?: true;
  };
  /** Descending. */
  readonly orderBy: 'created_at' | 'last_updated_at' | 'completed_at' | 'closed_at' | 'cancelled_at';
  readonly limit: number;
}

const collection = 'gm_request_summaries';

/** The live board (U3): `cutoff` = `boardRecentCutoff(now)`, used by the closed and cancelled sections. */
export function boardSectionQuery(section: BoardSectionKey, cutoff: Instant, category?: GmCategory): BoardQuery {
  const query = sectionQuery(section, cutoff);
  return category === undefined ? query : { ...query, category };
}

/** M03: open maintenance jobs whose title a viewer may read, a page at a time, no listener. */
export function viewerMaintenanceQuery(): BoardQuery {
  return { collection: 'viewer_jobs', category: MAINTENANCE_CATEGORY, where: { field: 'status', op: 'in', value: [...OPEN_STATUSES] }, orderBy: 'created_at', limit: ARCHIVE_PAGE_SIZE };
}

/** U07: every open job whose title a viewer may read. As many as one read may have, so its numbers are whole. */
export function viewerOpenQuery(): BoardQuery {
  return { collection: 'viewer_jobs', where: { field: 'status', op: 'in', value: [...OPEN_STATUSES] }, orderBy: 'created_at', limit: MAX_LIST_LIMIT };
}

/** U07: the finished ones, a page at a time; a job opened again has no finish time, so it is not here. */
export function viewerFinishedQuery(): BoardQuery {
  return { collection: 'viewer_jobs', orderBy: 'completed_at', limit: ARCHIVE_PAGE_SIZE };
}

/** U07: what changed last, whatever its status, for the home page. */
export const VIEWER_LATEST_JOBS = 5;
export function viewerLatestQuery(): BoardQuery {
  return { collection: 'viewer_jobs', orderBy: 'last_updated_at', limit: VIEWER_LATEST_JOBS };
}

function sectionQuery(section: BoardSectionKey, cutoff: Instant): BoardQuery {
  const limit = MAX_LIST_LIMIT;
  switch (section) {
    case 'open':
      return { collection, where: { field: 'status', op: 'in', value: [...OPEN_STATUSES] }, orderBy: 'created_at', limit };
    case 'awaiting':
      return { collection, where: { field: 'awaiting_confirmation', op: '==', value: true }, orderBy: 'completed_at', limit };
    case 'closed':
      return { collection, where: { field: 'closed_at', op: '>', value: cutoff, instant: true }, orderBy: 'closed_at', limit };
    case 'cancelled':
      return { collection, where: { field: 'cancelled_at', op: '>', value: cutoff, instant: true }, orderBy: 'cancelled_at', limit };
  }
}

export type BoardHistoryStatus = 'completed' | 'cancelled';

/** “ดูทั้งหมด” (U3): read a page at a time, no listener. Reopened jobs have no close time, so they are not in it. */
export function boardHistoryQuery(status: BoardHistoryStatus): BoardQuery {
  return { collection, orderBy: status === 'completed' ? 'closed_at' : 'cancelled_at', limit: ARCHIVE_PAGE_SIZE };
}

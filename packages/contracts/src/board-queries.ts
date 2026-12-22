// U03 (FU-13, D-S11-3, Part 6 §6.11) — the queries behind the GM board, as data: the web client runs them
// (GM only, by the Rules), the Rules tests run the same ones, and the index test checks
// infra/firestore.indexes.json against them. Every query is sorted newest first and bounded; a section
// that fills its limit is continued from its last document, never cut silently.
import { OPEN_STATUSES } from '@gm/domain';
import type { Instant } from '@gm/time';
import { ARCHIVE_PAGE_SIZE, MAX_LIST_LIMIT } from './query-limits';

export const BOARD_SECTIONS = ['open', 'awaiting', 'closed', 'cancelled'] as const;
export type BoardSectionKey = (typeof BOARD_SECTIONS)[number];

export interface BoardQuery {
  readonly collection: 'gm_request_summaries';
  readonly where?: {
    readonly field: 'status' | 'awaiting_confirmation' | 'closed_at' | 'cancelled_at';
    readonly op: 'in' | '==' | '>';
    readonly value: readonly string[] | boolean | number;
    /** `value` is epoch milliseconds, stored as a Timestamp. */
    readonly instant?: true;
  };
  /** Descending. */
  readonly orderBy: 'created_at' | 'completed_at' | 'closed_at' | 'cancelled_at';
  readonly limit: number;
}

const collection = 'gm_request_summaries';

/** The live board (U3): `cutoff` = `boardRecentCutoff(now)`, used by the closed and cancelled sections. */
export function boardSectionQuery(section: BoardSectionKey, cutoff: Instant): BoardQuery {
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

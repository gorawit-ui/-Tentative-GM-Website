// U03 (FU-13, Part 6 §6.11) — the four live queries of the GM board and the closed-jobs list: each one
// bounded, and none reads old jobs to throw them away. Their composite indexes are checked in
// apps/api/src/endpoints/board-index.test.ts.
import { describe, expect, it } from 'vitest';
import { ARCHIVE_PAGE_SIZE, BOARD_SECTIONS, MAX_LIST_LIMIT, VIEWER_LATEST_JOBS, boardHistoryQuery, boardSectionQuery, viewerFinishedQuery, viewerLatestQuery, viewerOpenQuery } from './index';

const CUTOFF = Date.parse('2026-12-16T10:00:00+07:00');

describe('GM board queries', () => {
  it('open jobs have no age limit; awaiting confirmation neither; closed and cancelled start at the cutoff', () => {
    expect(BOARD_SECTIONS.map((section) => boardSectionQuery(section, CUTOFF))).toEqual([
      { collection: 'gm_request_summaries', where: { field: 'status', op: 'in', value: ['queued', 'in_progress', 'waiting', 'on_hold'] }, orderBy: 'created_at', limit: MAX_LIST_LIMIT },
      { collection: 'gm_request_summaries', where: { field: 'awaiting_confirmation', op: '==', value: true }, orderBy: 'completed_at', limit: MAX_LIST_LIMIT },
      { collection: 'gm_request_summaries', where: { field: 'closed_at', op: '>', value: CUTOFF, instant: true }, orderBy: 'closed_at', limit: MAX_LIST_LIMIT },
      { collection: 'gm_request_summaries', where: { field: 'cancelled_at', op: '>', value: CUTOFF, instant: true }, orderBy: 'cancelled_at', limit: MAX_LIST_LIMIT },
    ]);
  });

  it('“ดูทั้งหมด” is a page of 50, newest first', () => {
    expect(boardHistoryQuery('completed')).toEqual({ collection: 'gm_request_summaries', orderBy: 'closed_at', limit: ARCHIVE_PAGE_SIZE });
    expect(boardHistoryQuery('cancelled')).toEqual({ collection: 'gm_request_summaries', orderBy: 'cancelled_at', limit: ARCHIVE_PAGE_SIZE });
  });

  it('U07: what a viewer reads is viewer_jobs only, bounded, with no filter that could name a hidden job', () => {
    expect(viewerOpenQuery()).toEqual({ collection: 'viewer_jobs', where: { field: 'status', op: 'in', value: ['queued', 'in_progress', 'waiting', 'on_hold'] }, orderBy: 'created_at', limit: MAX_LIST_LIMIT });
    expect(viewerFinishedQuery()).toEqual({ collection: 'viewer_jobs', orderBy: 'completed_at', limit: ARCHIVE_PAGE_SIZE });
    expect(viewerLatestQuery()).toEqual({ collection: 'viewer_jobs', orderBy: 'last_updated_at', limit: VIEWER_LATEST_JOBS });
  });
});

// M03, U07 (D-TP-44) — the reads behind every page for people outside the GM team: `viewer_jobs`, the places, and
// the number of open jobs whose title is not shown. Read when a page opens or is refreshed; no listener, and kept
// nowhere but in the page itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { viewerFinishedQuery, viewerLatestQuery, viewerMaintenanceQuery, viewerOpenQuery, type BoardQuery } from '@gm/contracts';
import type { Instant } from '@gm/time';
import { apiCall } from '../api-client';
import { readPage, readPlaces, type Cursor, type Place } from '../board/firestore-source';
import { viewerJobOf, type ViewerJob } from './viewer-job';
import type { OtherCounts } from './viewer-view';

export interface ViewerJobs {
  readonly jobs: readonly ViewerJob[];
  /** There are older ones. */
  readonly next: Cursor | undefined;
  readonly places: readonly Place[];
  readonly asOf: Instant;
}
export interface OpenViewerJobs extends ViewerJobs {
  /** Absent when that number could not be read; the jobs are shown all the same. */
  readonly others: OtherCounts | undefined;
}
export interface ViewerOverview extends OpenViewerJobs {
  readonly latest: readonly ViewerJob[];
}

async function readJobs(query: BoardQuery, before: ViewerJobs | undefined): Promise<ViewerJobs> {
  const [page, places] = await Promise.all([readPage(query, viewerJobOf, before?.next), before?.places ?? readPlaces().catch(() => [])]);
  const known = new Set(before?.jobs.map((job) => job.requestId));
  return { jobs: [...(before?.jobs ?? []), ...page.cards.filter((job) => !known.has(job.requestId))], next: page.next, places, asOf: before?.asOf ?? Date.now() };
}

const readOthers = async (): Promise<OtherCounts | undefined> =>
  apiCall<{ readonly counts: OtherCounts }>('GET', '/api/viewer/counts').then(
    ({ counts }) => counts,
    () => undefined,
  );

async function withOthers(query: BoardQuery, before: OpenViewerJobs | undefined): Promise<OpenViewerJobs> {
  const [jobs, others] = await Promise.all([readJobs(query, before), before === undefined ? readOthers() : before.others]);
  return { ...jobs, others };
}

export const readMaintenanceJobs = (before?: OpenViewerJobs) => withOthers(viewerMaintenanceQuery(), before);
export const readOpenJobs = (before?: OpenViewerJobs) => withOthers(viewerOpenQuery(), before);
export const readFinishedJobs = async (before?: OpenViewerJobs): Promise<OpenViewerJobs> => ({ ...(await readJobs(viewerFinishedQuery(), before)), others: undefined });
export async function readOverview(): Promise<ViewerOverview> {
  const [open, latest] = await Promise.all([readOpenJobs(), readPage(viewerLatestQuery(), viewerJobOf)]);
  return { ...open, latest: latest.cards };
}

export interface Reading<T> {
  readonly data: T | undefined;
  readonly busy: boolean;
  readonly failed: boolean;
  readonly refresh: () => void;
  readonly more: () => void;
}

/** `load` is a function of this file: another one is another list, read from its start. The last read asked for wins. */
export function useReading<T>(load: (before?: T) => Promise<T>): Reading<T> {
  const [state, setState] = useState<{ readonly of: typeof load; readonly data: T }>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const data = state?.of === load ? state.data : undefined;

  const read = useCallback(
    async (before?: T) => {
      const ticket = ++latest.current;
      setBusy(true);
      setFailed(false);
      try {
        const loaded = await load(before);
        if (ticket === latest.current) setState({ of: load, data: loaded });
      } catch {
        if (ticket === latest.current) setFailed(true);
      } finally {
        if (ticket === latest.current) setBusy(false);
      }
    },
    [load],
  );
  useEffect(() => {
    void read();
    return () => {
      latest.current += 1;
    };
  }, [read]);
  return { data, busy, failed, refresh: () => void read(), more: () => void read(data) };
}

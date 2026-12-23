// U06 (UI-07, D-TP-62) — the page of one job, asked for as this person may see it. Kept only while the page is open.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobPageView } from '@gm/contracts';
import { ApiCallError, apiCall } from '../api-client';
import type { GmCard } from '../board/gm-card';

const path = (requestId: string) => `/api/requests/${encodeURIComponent(requestId)}`;
const readJobPage = (requestId: string, all: boolean) => apiCall<JobPageView>('GET', `${path(requestId)}/page${all ? '?all=1' : ''}`);

/** This person has the page up to this step in front of them: the “มีอัปเดตใหม่” of the lists goes out. */
function markRead(view: JobPageView): void {
  if (view.access === 'summary') return;
  const { gm, request_id, activity_seq } = view;
  if (gm !== undefined && gm.activity_seq > 0) apiCall('POST', `${path(request_id)}/gm-seen`, { gm_activity_seq: gm.activity_seq }).catch(() => undefined);
  if (gm === undefined && activity_seq > 0) apiCall('POST', `${path(request_id)}/seen`, { activity_seq }).catch(() => undefined);
}

export interface JobPageData {
  readonly view: JobPageView | undefined;
  /** No such job, or not for this person: nothing of it stays on the screen. */
  readonly gone: boolean;
  readonly failed: boolean;
  readonly busy: boolean;
  readonly reload: () => void;
  readonly loadAll: () => void;
  readonly all: boolean;
}

/** `live`: the job as the GM's listener has it now; the page is asked for again when it is newer than what is shown. */
export function useJobPage(requestId: string, live?: GmCard): JobPageData {
  const [state, setState] = useState<Pick<JobPageData, 'view' | 'gone' | 'failed' | 'busy'>>({ view: undefined, gone: false, failed: false, busy: true });
  const [all, setAll] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let open = true;
    setState((now) => ({ ...now, busy: true }));
    readJobPage(requestId, all).then(
      (view) => {
        if (!open) return;
        setState({ view, gone: false, failed: false, busy: false });
        markRead(view);
      },
      (error: unknown) => {
        if (!open) return;
        const refused = error instanceof ApiCallError && [400, 401, 403, 404].includes(error.status);
        setState((now) => (refused ? { view: undefined, gone: true, failed: false, busy: false } : { ...now, failed: true, busy: false }));
      },
    );
    return () => {
      open = false;
    };
  }, [requestId, all, turn]);

  const reload = useCallback(() => setTurn((now) => now + 1), []);
  const { view } = state;
  const askedFor = useRef<string>(undefined);
  useEffect(() => {
    if (live === undefined || view === undefined || view.access === 'summary') return;
    const stamp = `${live.revision}:${live.lastUpdatedAt}:${live.gmActivitySeq}`;
    const newer = (live.revision ?? 0) > view.revision || live.lastUpdatedAt > view.last_updated_at || live.gmActivitySeq > (view.gm?.activity_seq ?? 0);
    // Once for each change, whatever the answer says.
    if (!newer || askedFor.current === stamp) return;
    askedFor.current = stamp;
    reload();
  }, [live, view, reload]);
  // Without a listener: when they come back to the page.
  useEffect(() => {
    if (live !== undefined) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [live, reload]);

  return { ...state, reload, loadAll: useCallback(() => setAll(true), []), all };
}

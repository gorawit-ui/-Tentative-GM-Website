// TP04 — what a viewer gets besides `viewer_jobs` (D-TP-35, D-TP-44): the number of open jobs per
// category whose title they may not read (`count_only`). Only numbers: no IDs, titles, statuses or
// ages. Confidential jobs and #HR & Payroll (`excluded`) are never counted. Counted with aggregation
// queries over the GM summaries (Admin SDK), so nothing per job leaves the server.
import { GM_CATEGORY_KEYS, OPEN_STATUSES, type GmCategory } from '@gm/domain';
import { authenticate, guarded } from './authenticate';
import type { ApiDeps } from './deps';

export interface ViewerCounts {
  /** Every category, zero included, so the shape never depends on what exists. */
  readonly counts: Readonly<Record<GmCategory, number>>;
}

export function readViewerCounts(deps: ApiDeps, idToken: string | undefined): Promise<ViewerCounts> {
  return guarded(deps, 'viewer.counts', undefined, async () => {
    await authenticate(deps, idToken);
    const entries = await Promise.all(
      GM_CATEGORY_KEYS.map(async (category) => {
        const query = deps.db
          .collection('gm_request_summaries')
          .where('viewer_disclosure', '==', 'count_only')
          .where('category', '==', category)
          .where('status', 'in', [...OPEN_STATUSES]);
        return [category, (await query.count().get()).data().count] as const;
      }),
    );
    return { counts: Object.fromEntries(entries) as Record<GmCategory, number> };
  });
}

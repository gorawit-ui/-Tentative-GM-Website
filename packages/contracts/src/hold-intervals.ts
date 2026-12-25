// TP02 (D-TP-17/38): one document per hold, `requests/{id}/hold_intervals/h{n}` (API only, like the
// waiting intervals). Opened by hold_request, closed by release_hold or a cancel while held. The SLA
// clock (`slaElapsed` in @gm/time) pauses for these intervals.
import type { HeldFromStatus } from '@gm/domain';
import type { HoldInterval } from '@gm/time';

export interface HoldIntervalDocument {
  readonly interval_id: number;
  readonly started_at: number;
  readonly held_from_status: HeldFromStatus;
  readonly opened_by_id: string;
  /** Absent while the request is still on hold. */
  readonly released_at?: number;
  readonly ended_by?: 'released' | 'cancelled';
  readonly closed_by_id?: string;
}

/** Stored intervals as SLA pauses, oldest first. A damaged document is refused, never guessed. */
export function holdIntervalsForSla(documents: Iterable<HoldIntervalDocument>): readonly HoldInterval[] {
  const intervals: HoldInterval[] = [];
  for (const document of documents) {
    const { started_at: startedAt, released_at: releasedAt } = document;
    if (!Number.isSafeInteger(startedAt)) throw new RangeError(`hold interval ${String(document.interval_id)} has no start`);
    if (releasedAt !== undefined && (!Number.isSafeInteger(releasedAt) || releasedAt < startedAt)) {
      throw new RangeError(`hold interval ${String(document.interval_id)} ends before it starts`);
    }
    intervals.push(releasedAt === undefined ? { startedAt } : { startedAt, releasedAt });
  }
  return intervals.sort((a, b) => a.startedAt - b.startedAt);
}

import { REQUESTS_COLLECTION } from './execute-command';

export const HOLD_INTERVALS = 'hold_intervals';

/** TP02: `requests/{id}/hold_intervals/h{n}` (API only, like the waiting intervals). */
export function holdIntervalPath(requestId: string, intervalId: number): string {
  return `${REQUESTS_COLLECTION}/${requestId}/${HOLD_INTERVALS}/h${String(intervalId).padStart(6, '0')}`;
}

import { HOUR_MS, type Instant } from './calendar';

/** U3: “7 วันล่าสุด” is a rolling 168 hours (not business days) for closed/cancelled cards. */
export const BOARD_RECENT_WINDOW_MS = 7 * 24 * HOUR_MS;

/** Instant after which a close/cancel is still “recent” (`closed_at > cutoff` stays on the live board). */
export function boardRecentCutoff(now: Instant): Instant {
  if (!Number.isSafeInteger(now)) throw new RangeError('now must be an integer epoch-millisecond instant');
  return now - BOARD_RECENT_WINDOW_MS;
}

/**
 * U03: when a board left open asks again with a new cutoff — once a day, or on coming back to the
 * foreground after an hour (Part 6 §6.11). In between the screen drops cards past the window itself.
 */
export function boardCutoffRefreshDue(cutoffTakenAt: Instant, now: Instant, backInForeground: boolean): boolean {
  return now - cutoffTakenAt >= (backInForeground ? HOUR_MS : 24 * HOUR_MS);
}

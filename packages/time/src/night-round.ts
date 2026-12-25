import type { Instant } from './calendar';
import { MINUTE_MS } from './elapsed';
import { dayNumberAt, startOfDay, zonedFormatter } from './zoned-date';

const BANGKOK = zonedFormatter('Asia/Bangkok');
/** Y04 (D-TP-14/67): when the night's comparison with Trello may start; nobody works then. */
export const NIGHT_ROUND_HOUR = 2;
/** FU-89 (D-TP-80): when the day's backup may start: after the round above, before anyone works. */
export const BACKUP_ROUND_HOUR = 3;

const bangkokHour = (instant: Instant, hour: number): Instant => {
  if (!Number.isSafeInteger(instant)) throw new RangeError('instant must be an integer epoch-millisecond instant');
  return startOfDay(BANGKOK, dayNumberAt(BANGKOK, instant)) + hour * 3_600_000;
};

/** 02:00 Asia/Bangkok on the Bangkok day `instant` falls on (it may be past already). */
export function nightRoundAt(instant: Instant): Instant {
  return bangkokHour(instant, NIGHT_ROUND_HOUR);
}

/** 03:00 Asia/Bangkok on the Bangkok day `instant` falls on (it may be past already). */
export function backupRoundAt(instant: Instant): Instant {
  return bangkokHour(instant, BACKUP_ROUND_HOUR);
}

/** The last whole minute that is over at `instant`: what a Firestore export takes as its one moment. */
export function lastWholeMinute(instant: Instant): Instant {
  if (!Number.isSafeInteger(instant)) throw new RangeError('instant must be an integer epoch-millisecond instant');
  return (Math.ceil(instant / MINUTE_MS) - 1) * MINUTE_MS;
}

// @gm/time — pure business-time functions (Part 6 §6.7, TEST-CHECKLIST §1).
// Every calculation receives instants, durations and calendar snapshots as arguments;
// no Firestore/HTTP and no wall-clock reads inside a calculation.
export {
  BUSINESS_DAY_MS,
  HOUR_MS,
  snapshotCalendar,
  type CalendarSnapshot,
  type DurationUnit,
  type Instant,
  type IsoWeekday,
} from './calendar';
export { addBusinessDuration, addDuration, businessDuration } from './business-time';
export { STALE_AFTER_MS, autoCloseDue, isAutoCloseDue, staleDueAt, staleState, typedContactPurgeAt, type StaleState } from './lifecycle-clocks';
export { businessDateBucket, nextWorkingMorning, workingMorningOn, type BusinessDateBucket } from './business-date';
export { bangkokDateOf, presenceExpiresAt, startOfNextBangkokDay } from './presence-clock';
export { BOARD_RECENT_WINDOW_MS, boardCutoffRefreshDue, boardRecentCutoff } from './board-window';
export { MINUTE_MS, addElapsed } from './elapsed';
export { formatBusinessDuration, type DurationTextContext } from './display';
export {
  mergeIntervals, effectiveWaitingEnd, waitingElapsed, slaElapsed,
  type TimeInterval, type WaitingInterval, type HoldInterval, type SlaClock,
} from './waiting-time';
export { SLA_NEAR_SHARE, slaReading, type SlaReading } from './sla-reading';
export { BACKUP_ROUND_HOUR, NIGHT_ROUND_HOUR, backupRoundAt, lastWholeMinute, nightRoundAt } from './night-round';
export { instantOfObjectId } from './object-id';
export { formatThaiDateTime, formatThaiUpdated } from './thai-date';
export {
  BUDDHIST_ERA_OFFSET,
  CALENDAR_CE_YEARS,
  THAI_MONTHS,
  THAI_MONTHS_SHORT,
  THAI_WEEKDAYS,
  datesOfMonth,
  formatThaiDate,
  isIsoDate,
  isLocalTimeOfDay,
  isoDateFromThaiInput,
  toBuddhistYear,
  type MonthDate,
  type ThaiDateInput,
  type ThaiDateInputError,
} from './calendar-input';

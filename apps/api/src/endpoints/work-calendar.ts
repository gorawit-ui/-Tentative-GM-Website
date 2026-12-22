// U03 — `GET /api/gm/calendar`: the company work calendar for the GM screens, so the board can write
// “ไม่ขยับ 4 วันทำการ” with the same @gm/time functions as the server (F4, U4). GM only: the calendar
// document itself has no client Rule, and nobody else is shown stale (U4). Dates only — no holiday names.
import { isGm } from '@gm/domain';
import { companyCalendarOf } from '../firestore/directories';
import { authenticate, guarded } from './authenticate';
import type { ApiDeps } from './deps';
import { ApiError } from './errors';

export interface WorkCalendarView {
  readonly timezone: string;
  readonly open_weekdays: readonly number[];
  readonly holidays: readonly string[];
}

export function readWorkCalendar(deps: ApiDeps, idToken: string | undefined): Promise<WorkCalendarView> {
  return guarded(deps, 'gm.calendar', undefined, async () => {
    const { viewer } = await authenticate(deps, idToken);
    if (!isGm(viewer)) throw new ApiError(403, 'GM_ONLY');
    const stored = (await deps.db.doc('calendars/company').get()).data();
    if (stored === undefined) throw new ApiError(503, 'CALENDAR_NOT_CONFIGURED');
    const calendar = companyCalendarOf(stored);
    return { timezone: calendar.timeZone, open_weekdays: [...calendar.openWeekdays], holidays: [...calendar.holidays] };
  });
}

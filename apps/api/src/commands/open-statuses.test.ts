// D-TP-8 / D-TP-17: `on_hold` is open work — the stale check, the switch-off release (D-A10-2) and
// the confidential counter treat it like queued / in progress / waiting.
import { describe, expect, it } from 'vitest';
import { snapshotCalendar } from '@gm/time';
import { OPEN_ASSIGNED_STATUSES } from '../admin/people';
import { OPEN_FOR_STALE, staleJobDocument } from './stale-job';

const CALENDAR = snapshotCalendar({ timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] });
const NOW = Date.parse('2027-01-04T09:00:00+07:00');

describe('on_hold is open for the API jobs', () => {
  it('the stale check is scheduled for a request on hold', () => {
    expect([...OPEN_FOR_STALE]).toContain('on_hold');
    expect(staleJobDocument('req-1', { status: 'on_hold', revision: 3, last_updated_at: NOW }, CALENDAR, NOW)).toMatchObject({ state: 'scheduled' });
  });
  it('a switched-off GM releases their requests on hold too', () => {
    expect(OPEN_ASSIGNED_STATUSES).toContain('on_hold');
  });
});

// A09 — the phase A routes of Part 2 §3.1 and the area each belongs to; URL parameters are context, not
// permission (the area is then checked with canOpenArea, and the API checks again).
import { describe, expect, it } from 'vitest';
import { GM_CREATE_PATH, REPAIR_PATH, hidesBottomNav, routeOf } from './routes';

describe('routeOf', () => {
  it.each([
    ['/', '', { area: 'home' }],
    ['/my-requests', '', { area: 'my_requests' }],
    ['/requests/new', '?type=maintenance&origin=requester', { area: 'repair' }],
    ['/requests/new', '?origin=requester&type=maintenance', { area: 'repair' }],
    ['/requests/new', '?type=gm_task&origin=gm_initiated', { area: 'gm_create' }],
    ['/requests/new', '?type=maintenance&origin=gm_on_behalf', { area: 'gm_on_behalf' }],
    ['/requests/req-0427', '', { area: 'request_detail', requestId: 'req-0427' }],
    ['/requests/%E0%A4%A', '', { area: 'request_detail', requestId: '%E0%A4%A' }],
    ['/board', '', { area: 'board' }],
    ['/board/history', '?status=completed', { area: 'board', history: 'completed' }],
    ['/board/history', '?status=cancelled', { area: 'board', history: 'cancelled' }],
    ['/team', '', { area: 'team' }],
    // U02 (D-TP-47): the public job list, the maintenance page and the two new Admin pages.
    ['/jobs', '', { area: 'jobs' }],
    ['/maintenance', '', { area: 'maintenance' }],
    ['/maintenance/technicians', '', { area: 'maintenance', view: 'technicians' }],
    ['/admin/sla', '', { area: 'admin', section: 'sla' }],
    ['/admin/trello', '', { area: 'admin', section: 'trello' }],
    ['/admin/locations', '', { area: 'admin', section: 'locations' }],
    ['/admin/qr', '', { area: 'admin', section: 'qr' }],
    ['/admin/users', '', { area: 'admin', section: 'users' }],
    ['/admin/calendars', '', { area: 'admin', section: 'calendars' }],
    ['/admin/content', '', { area: 'admin', section: 'content' }],
    // A11: the system health page (FU-25), one location's areas, and the print page of one QR code.
    ['/admin/health', '', { area: 'admin', section: 'health' }],
    // A10: the people CSV import steps.
    ['/admin/users/import', '', { area: 'admin', section: 'users', view: 'import' }],
    ['/admin/locations/loc-wh300', '', { area: 'admin', section: 'locations', itemId: 'loc-wh300' }],
    ['/admin/qr/Qr1234567890abcdefghij/print', '', { area: 'admin', section: 'qr', itemId: 'Qr1234567890abcdefghij', view: 'print' }],
    // A12: a scanned QR opens the repair form with that code (checked by the API: unknown, off, or the
    // area off → the page says so and the person picks the place themself).
    ['/q/A11FixtureQrPackOne001', '', { area: 'repair', qrId: 'A11FixtureQrPackOne001' }],
    ['/q/qr-1', '', { area: 'repair', qrId: 'qr-1' }],
  ] as const)('%s%s → %o', (pathname, search, expected) => {
    expect(routeOf(pathname, search)).toEqual(expected);
  });

  it.each([
    ['/requests/new', ''],
    ['/requests/new', '?type=gm_task&origin=requester'],
    ['/requests/new', '?type=document_request&origin=requester'],
    ['/admin', ''],
    ['/admin/users/extra', ''],
    ['/admin/calendars/2027', ''],
    ['/admin/locations/loc-wh300/extra', ''],
    ['/admin/qr/Qr1234567890abcdefghij', ''],
    ['/admin/qr/not-a-qr-id/print', ''],
    ['/admin/health/now', ''],
    ['/admin/trello/board-1', ''],
    ['/maintenance/loc-wh300', ''],
    ['/jobs/req-0427', ''],
    ['/dashboard', ''],
    ['/board/history', ''],
    ['/board/history', '?status=queued'],
    ['/q/', ''],
    ['/q/A11FixtureQrPackOne001/extra', ''],
    ['/requests/', ''],
  ])('%s%s → not a phase A page', (pathname, search) => {
    expect(routeOf(pathname, search)).toEqual({ area: 'not_found' });
  });

  it('the paths the menus link to are the ones routeOf knows', () => {
    const [repairPath, repairSearch] = REPAIR_PATH.split('?');
    expect(routeOf(repairPath ?? '', `?${repairSearch}`)).toEqual({ area: 'repair' });
    const [gmPath, gmSearch] = GM_CREATE_PATH.split('?');
    expect(routeOf(gmPath ?? '', `?${gmSearch}`)).toEqual({ area: 'gm_create' });
  });
});

describe('hidesBottomNav (Part 5 Patch F6: the whole repair form)', () => {
  it.each([
    [{ area: 'repair' }, true],
    [{ area: 'repair', qrId: 'A11FixtureQrPackOne001' }, true],
    [{ area: 'gm_on_behalf' }, true],
    [{ area: 'gm_create' }, false],
    [{ area: 'home' }, false],
    [{ area: 'board' }, false],
  ] as const)('%o → %s', (route, hidden) => {
    expect(hidesBottomNav(route)).toBe(hidden);
  });
});

// A09 — which areas of the web app a signed-in person may open (Part 2 §2–3, Part 3 §0.2, D-S04-6).
// The web hides what a role cannot use and refuses the URL as well; the API and Rules still decide
// every read and command — this only keeps the screens honest.
import { describe, expect, it } from 'vitest';
import { ADMIN_SECTIONS, APP_AREAS, bottomNavigation, canOpenArea, navigationFor, type AppArea, type FeatureFlags, type NavigationViewer } from './index';

/** The menus of phase A, with the repair intake on (D-TP-18 switched off below). */
const ON: FeatureFlags = { repairIntake: true };
const OFF: FeatureFlags = { repairIntake: false };

const viewer = (role: NavigationViewer['role'], enabled = true): NavigationViewer => ({ role, enabled });
/** U02 (D-TP-47): the GM team and everyone else have their own menu and list page. */
const GM_PRIMARY: readonly AppArea[] = ['home', 'my_requests', 'repair', 'board', 'maintenance', 'team'];
const VIEWER_PRIMARY: readonly AppArea[] = ['home', 'my_requests', 'repair', 'jobs', 'maintenance', 'team'];
const ADMIN = ['locations', 'qr', 'users', 'calendars', 'sla', 'trello', 'content', 'health'];

describe('navigationFor: the menu of each role', () => {
  it('requester: the viewer layout with the public job list, never the GM board; no GM button, no Admin', () => {
    expect(navigationFor(viewer('requester'), ON)).toEqual({ layout: 'viewer', primary: VIEWER_PRIMARY, gm: [], admin: [] });
  });

  it('D-S04-6: a Viewer opens their own requests too, so the same items as a requester (newer than Part 3 §0.2)', () => {
    expect(navigationFor(viewer('viewer'), ON)).toEqual({ layout: 'viewer', primary: VIEWER_PRIMARY, gm: [], admin: [] });
  });

  it('GM Staff: the GM layout with the team board and “สร้างงาน GM / เปิดแทน”; no Admin', () => {
    expect(navigationFor(viewer('gm_staff'), ON)).toEqual({ layout: 'gm', primary: GM_PRIMARY, gm: ['gm_create'], admin: [] });
  });

  it('GM Admin: as GM Staff plus the Admin pages, SLA policy and the Trello registry included (U02)', () => {
    expect(navigationFor(viewer('gm_admin'), ON)).toEqual({ layout: 'gm', primary: GM_PRIMARY, gm: ['gm_create'], admin: ADMIN });
    expect(ADMIN_SECTIONS).toEqual(ADMIN);
  });

  it.each([undefined, viewer('gm_admin', false), viewer('requester', false)])('no account or a disabled one → no menu at all (%o)', (who) => {
    expect(navigationFor(who, ON)).toEqual({ layout: 'viewer', primary: [], gm: [], admin: [] });
  });
});

describe('canOpenArea: the URL is refused as well, not only hidden', () => {
  const table: readonly [AppArea, readonly NavigationViewer['role'][]][] = [
    ['home', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    ['my_requests', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    ['repair', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    // U02: the GM board reads gm_request_summaries (GM only in the Rules); everyone else has /jobs.
    ['board', ['gm_staff', 'gm_admin']],
    ['jobs', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    ['maintenance', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    ['team', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    // The page opens for everyone; what it shows is decided per request by the API (summary vs detail).
    ['request_detail', ['requester', 'viewer', 'gm_staff', 'gm_admin']],
    ['gm_create', ['gm_staff', 'gm_admin']],
    ['gm_on_behalf', ['gm_staff', 'gm_admin']],
    ['admin', ['gm_admin']],
  ];

  it('covers every area', () => {
    expect(table.map(([area]) => area)).toEqual([...APP_AREAS]);
  });

  it.each(table)('%s opens for %j only', (area, allowed) => {
    for (const role of ['requester', 'viewer', 'gm_staff', 'gm_admin'] as const) {
      expect(canOpenArea(viewer(role), area, ON)).toBe(allowed.includes(role));
      expect(canOpenArea(viewer(role, false), area, ON)).toBe(false);
    }
    expect(canOpenArea(undefined, area, ON)).toBe(false);
  });
});

describe('TP03 / D-TP-18: the repair intake switched off (the default)', () => {
  it('no “คำขอของฉัน” or “แจ้งซ่อม” in the menu, and no QR page for the Admin', () => {
    expect(navigationFor(viewer('requester'), OFF)).toEqual({ layout: 'viewer', primary: ['home', 'jobs', 'maintenance', 'team'], gm: [], admin: [] });
    expect(navigationFor(viewer('gm_admin'), OFF)).toEqual({ layout: 'gm', primary: ['home', 'board', 'maintenance', 'team'], gm: ['gm_create'], admin: ADMIN.filter((section) => section !== 'qr') });
  });

  it.each(['my_requests', 'repair', 'gm_on_behalf'] as const)('%s is refused for every role (not only hidden)', (area) => {
    for (const role of ['requester', 'viewer', 'gm_staff', 'gm_admin'] as const) expect(canOpenArea(viewer(role), area, OFF)).toBe(false);
  });

  it.each(['home', 'board', 'jobs', 'maintenance', 'team', 'request_detail', 'gm_create', 'admin'] as const)('%s is unchanged', (area) => {
    for (const role of ['requester', 'viewer', 'gm_staff', 'gm_admin'] as const) {
      expect(canOpenArea(viewer(role), area, OFF)).toBe(canOpenArea(viewer(role), area, ON));
    }
  });
});

describe('U02: the mobile bottom navigation holds at most five items', () => {
  it('four items without the repair intake: all of them, nothing left over', () => {
    expect(bottomNavigation(navigationFor(viewer('viewer'), OFF).primary)).toEqual({ bar: ['home', 'jobs', 'maintenance', 'team'], more: [] });
  });

  it('six with it: “แจ้งซ่อม” stays in the middle and the sixth goes to “เมนูเพิ่มเติม”', () => {
    expect(bottomNavigation(GM_PRIMARY)).toEqual({ bar: ['home', 'my_requests', 'repair', 'board', 'maintenance'], more: ['team'] });
  });
});

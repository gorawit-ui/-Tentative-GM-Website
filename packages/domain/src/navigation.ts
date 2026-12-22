// A09, U02 — the areas of the web app and who may open them (Part 2 §2–3.1; D-TP-30, D-TP-47). The GM
// team and everyone else get two different layouts and menus: the GM board (`/board`) is theirs alone,
// everyone else has the public job list (`/jobs`, D-TP-44); both have `/maintenance`. Only GM Staff/Admin
// have “สร้างงาน GM / เปิดแทน” and only GM Admin has the Admin pages. The web hides what a role cannot open and refuses the
// URL as well; the API and Rules decide every read and command on their own (this is not the ACL).
import { REPAIR_INTAKE_ADMIN_SECTIONS, REPAIR_INTAKE_AREAS, type FeatureFlags } from './features';
import type { Role } from './request-creation';

export const APP_AREAS = ['home', 'my_requests', 'repair', 'board', 'jobs', 'maintenance', 'team', 'request_detail', 'gm_create', 'gm_on_behalf', 'admin'] as const;
export type AppArea = (typeof APP_AREAS)[number];

/** Part 2 §3.1 “Admin ใน A”; A11 adds the system health page (FU-25), U02 the SLA policy and the Trello registry. */
export const ADMIN_SECTIONS = ['locations', 'qr', 'users', 'calendars', 'sla', 'trello', 'content', 'health'] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

/** Who is looking, from access/{uid} (a verified company sign-in is checked before this). */
export interface NavigationViewer {
  readonly role: Role;
  readonly enabled: boolean;
}

export interface Navigation {
  /** `gm`: sidebar and tools; `viewer`: a top bar, read only (D-TP-30). Any role outside the GM team is a viewer. */
  readonly layout: 'gm' | 'viewer';
  /** The main menu in this order; on mobile see `bottomNavigation`. */
  readonly primary: readonly AppArea[];
  /** The separate GM entry (desktop top bar, mobile “เมนูเพิ่มเติม”). */
  readonly gm: readonly AppArea[];
  /** GM Admin only (desktop sidebar, mobile “เมนูเพิ่มเติม”). */
  readonly admin: readonly AdminSection[];
}

const GM_PRIMARY: readonly AppArea[] = ['home', 'my_requests', 'repair', 'board', 'maintenance', 'team'];
const VIEWER_PRIMARY: readonly AppArea[] = ['home', 'my_requests', 'repair', 'jobs', 'maintenance', 'team'];
/** `viewer_jobs` is readable by every active account, so a GM may look at `/jobs` too (not in their menu). */
const EVERY_ROLE: ReadonlySet<AppArea> = new Set([...VIEWER_PRIMARY, 'request_detail']);
const GM_ONLY: ReadonlySet<AppArea> = new Set(['board', 'gm_create', 'gm_on_behalf']);
const NOTHING: Navigation = { layout: 'viewer', primary: [], gm: [], admin: [] };
const MAX_BOTTOM_ITEMS = 5;

const isGmRole = (role: Role) => role === 'gm_staff' || role === 'gm_admin';

/** TP03 (D-TP-18): the repair intake's areas exist only while it is switched on. */
const switchedOn = (area: AppArea, features: FeatureFlags) => features.repairIntake || !REPAIR_INTAKE_AREAS.includes(area);

export function canOpenArea(viewer: NavigationViewer | undefined, area: AppArea, features: FeatureFlags): boolean {
  if (viewer === undefined || !viewer.enabled) return false;
  if (!switchedOn(area, features)) return false;
  if (EVERY_ROLE.has(area)) return true;
  if (GM_ONLY.has(area)) return isGmRole(viewer.role);
  return area === 'admin' && viewer.role === 'gm_admin';
}

export function navigationFor(viewer: NavigationViewer | undefined, features: FeatureFlags): Navigation {
  if (viewer === undefined || !viewer.enabled) return NOTHING;
  const gm = isGmRole(viewer.role);
  return {
    layout: gm ? 'gm' : 'viewer',
    primary: (gm ? GM_PRIMARY : VIEWER_PRIMARY).filter((area) => switchedOn(area, features)),
    gm: gm ? ['gm_create'] : [],
    admin: viewer.role === 'gm_admin' ? ADMIN_SECTIONS.filter((section) => features.repairIntake || !REPAIR_INTAKE_ADMIN_SECTIONS.includes(section)) : [],
  };
}

/** The mobile bottom bar holds five items at most; the rest go to “เมนูเพิ่มเติม”. */
export function bottomNavigation(primary: readonly AppArea[]): { readonly bar: readonly AppArea[]; readonly more: readonly AppArea[] } {
  return { bar: primary.slice(0, MAX_BOTTOM_ITEMS), more: primary.slice(MAX_BOTTOM_ITEMS) };
}

// A09 — the phase A routes of Part 2 §3.1 and the area each one belongs to. Query parameters are the
// context of the page, never a permission: the area is checked with `canOpenArea`, and the API checks
// every read and command again.
import type { BoardHistoryStatus } from '@gm/contracts';
import { ADMIN_SECTIONS, isQrId, type AdminSection, type AppArea } from '@gm/domain';

export type AppRoute =
  | { readonly area: Exclude<AppArea, 'request_detail' | 'admin'> }
  | { readonly area: 'request_detail'; readonly requestId: string }
  /** A12: a scanned QR code (`/q/:qr_id`) opens the repair form with that code; the API says what it points at. */
  | { readonly area: 'repair'; readonly qrId: string }
  /** U03: every closed (or cancelled) job, a page at a time — “ดูทั้งหมด” of the board. */
  | { readonly area: 'board'; readonly history: BoardHistoryStatus }
  /** M06: the register of technicians, for the GM team alone. */
  | { readonly area: 'maintenance'; readonly view: 'technicians' }
  | { readonly area: 'admin'; readonly section: AdminSection; readonly itemId?: string; readonly view?: 'print' | 'import' }
  | { readonly area: 'not_found' };

export const HOME_PATH = '/';
export const MY_REQUESTS_PATH = '/my-requests';
export const REPAIR_PATH = '/requests/new?type=maintenance&origin=requester';
export const GM_CREATE_PATH = '/requests/new?type=gm_task&origin=gm_initiated';
export const ON_BEHALF_PATH = '/requests/new?type=maintenance&origin=gm_on_behalf';
export const BOARD_PATH = '/board';
export const boardHistoryPath = (status: BoardHistoryStatus) => `/board/history?status=${status}`;
export const requestPath = (requestId: string) => `/requests/${encodeURIComponent(requestId)}`;
/** U02 (D-TP-47): the public job list (viewer_jobs) and the maintenance page. */
export const JOBS_PATH = '/jobs';
export const MAINTENANCE_PATH = '/maintenance';
export const TECHNICIANS_PATH = '/maintenance/technicians';
export const TEAM_PATH = '/team';
export const adminPath = (section: AdminSection) => `/admin/${section}`;
/** A11: one location's areas, and the print page of one QR code. */
export const locationPath = (locationId: string) => `/admin/locations/${encodeURIComponent(locationId)}`;
export const qrPrintPath = (qrId: string) => `/admin/qr/${qrId}/print`;
/** A10: the people CSV import steps. */
export const CONTENT_PATH = '/admin/content';
export const PEOPLE_IMPORT_PATH = '/admin/users/import';

/** The path each menu entry links to. */
export const AREA_PATHS: Readonly<Record<Exclude<AppArea, 'request_detail' | 'admin'>, string>> = {
  home: HOME_PATH,
  my_requests: MY_REQUESTS_PATH,
  repair: REPAIR_PATH,
  gm_create: GM_CREATE_PATH,
  gm_on_behalf: ON_BEHALF_PATH,
  board: BOARD_PATH,
  jobs: JOBS_PATH,
  maintenance: MAINTENANCE_PATH,
  team: TEAM_PATH,
};

const NEW_REQUEST_FORMS: readonly (readonly [type: string, origin: string, area: 'repair' | 'gm_create' | 'gm_on_behalf'])[] = [
  ['maintenance', 'requester', 'repair'],
  ['gm_task', 'gm_initiated', 'gm_create'],
  ['maintenance', 'gm_on_behalf', 'gm_on_behalf'],
];

/** A path segment as text; a malformed escape stays as typed (the API then says the code is not found). */
function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function routeOf(pathname: string, search: string): AppRoute {
  switch (pathname) {
    case HOME_PATH:
      return { area: 'home' };
    case MY_REQUESTS_PATH:
      return { area: 'my_requests' };
    case BOARD_PATH:
      return { area: 'board' };
    case '/board/history': {
      const status = new URLSearchParams(search).get('status');
      return status === 'completed' || status === 'cancelled' ? { area: 'board', history: status } : { area: 'not_found' };
    }
    case JOBS_PATH:
      return { area: 'jobs' };
    case MAINTENANCE_PATH:
      return { area: 'maintenance' };
    case TECHNICIANS_PATH:
      return { area: 'maintenance', view: 'technicians' };
    case TEAM_PATH:
      return { area: 'team' };
    case '/requests/new': {
      const params = new URLSearchParams(search);
      const form = NEW_REQUEST_FORMS.find(([type, origin]) => params.get('type') === type && params.get('origin') === origin);
      return form === undefined ? { area: 'not_found' } : { area: form[2] };
    }
    default:
      break;
  }
  const qr = /^\/q\/([^/]+)$/.exec(pathname);
  if (qr?.[1] !== undefined) return { area: 'repair', qrId: safeDecode(qr[1]) };
  const detail = /^\/requests\/([^/]+)$/.exec(pathname);
  if (detail?.[1] !== undefined) return { area: 'request_detail', requestId: safeDecode(detail[1]) };
  const admin = /^\/admin\/([^/]+)$/.exec(pathname);
  const section = ADMIN_SECTIONS.find((candidate) => candidate === admin?.[1]);
  if (section !== undefined) return { area: 'admin', section };
  if (pathname === PEOPLE_IMPORT_PATH) return { area: 'admin', section: 'users', view: 'import' };
  const location = /^\/admin\/locations\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/.exec(pathname);
  if (location?.[1] !== undefined) return { area: 'admin', section: 'locations', itemId: location[1] };
  const print = /^\/admin\/qr\/([^/]+)\/print$/.exec(pathname);
  if (print?.[1] !== undefined && isQrId(print[1])) return { area: 'admin', section: 'qr', itemId: print[1], view: 'print' };
  return { area: 'not_found' };
}

/** Part 5 Patch F6: no bottom navigation for the whole repair form (also when a GM opens it for someone). */
export function hidesBottomNav(route: AppRoute): boolean {
  return route.area === 'repair' || route.area === 'gm_on_behalf';
}

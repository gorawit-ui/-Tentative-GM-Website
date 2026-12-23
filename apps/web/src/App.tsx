// A09 — routes (Part 2 §3.1). /login is the only page without a session; every other address needs an
// active company account (otherwise: to /login?next=…, or the account's state page), then the area of
// the address must be one the role may open (canOpenArea) — a hidden menu is never the only guard, and
// the API and Rules check every read and command again.
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { canOpenArea, navigationFor, type Role } from '@gm/domain';
import { features } from './features';
import { AREA_LABELS } from './labels';
import { CalendarPage } from './admin/CalendarPage';
import { HealthPage } from './admin/HealthPage';
import { LocationDetailPage, LocationsPage } from './admin/LocationsPage';
import { PeopleImportPage } from './admin/PeopleImportPage';
import { QrPage, QrPrintPage } from './admin/QrPages';
import { SlaPage } from './admin/SlaPage';
import { UsersPage } from './admin/UsersPage';
import { BoardPage } from './board/BoardPage';
import { HistoryPage } from './board/HistoryPage';
import { MaintenancePage } from './maintenance/MaintenancePage';
import { TechniciansPage } from './maintenance/TechniciansPage';
import { ViewerMaintenancePage } from './maintenance/ViewerMaintenancePage';
import { AccountStatePage } from './pages/AccountStatePage';
import { RepairPage } from './repair/RepairPage';
import { AdminPage, FormPage, ForbiddenPage, HomePage, NotFoundPage, PlaceholderPage } from './pages/AppPages';
import { LoginPage } from './pages/LoginPage';
import { routeOf, type AppRoute } from './routes';
import { safeReturnPath } from './session';
import { useSession } from './session-context';
import { AppShell } from './shell/AppShell';

/** The login page for a signed-out visit, keeping where the person was going (not for home). */
export function loginPathFor(path: string): string {
  return path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`;
}

const isGm = (role: Role) => navigationFor({ role, enabled: true }, features).layout === 'gm';

function LoginRoute() {
  const { state } = useSession();
  const [params] = useSearchParams();
  switch (state.kind) {
    case 'active':
      return <Navigate to={safeReturnPath(params.get('next'))} replace />;
    case 'disabled':
    case 'no_access':
    case 'error':
      return <AccountStatePage kind={state.kind} user={state.user} />;
    default:
      return <LoginPage busy={state.kind !== 'signed_out'} />;
  }
}

function Page({ route, role, name }: { readonly route: AppRoute; readonly role: Role; readonly name: string }) {
  if (route.area === 'not_found') return <NotFoundPage />;
  if (!canOpenArea({ role, enabled: true }, route.area, features)) return <ForbiddenPage role={role} />;
  switch (route.area) {
    case 'home':
      return <HomePage name={name} role={role} />;
    case 'my_requests':
      return <PlaceholderPage title="คำขอของฉัน" what="งานที่ฉันขอ และงานที่เกี่ยวข้องกับฉัน พร้อมจุด “มีอัปเดตใหม่”" />;
    case 'repair':
      // A12: steps 1–3 and the QR landing (`/q/:qr_id`); step 4 with A14.
      return <RepairPage qrId={'qrId' in route ? route.qrId : undefined} />;
    case 'gm_create':
      return <FormPage title={AREA_LABELS.gm_create} what="ฟอร์มสร้างงาน GM หน้าเดียว และเปิดงานแทนผู้ขอ" />;
    case 'gm_on_behalf':
      return <FormPage title={AREA_LABELS.gm_on_behalf} what="ฟอร์มแจ้งซ่อมพร้อมเลือกผู้ขอจากรายชื่อหรือพิมพ์ชื่อ" />;
    case 'request_detail':
      return <PlaceholderPage title={AREA_LABELS.request_detail} what="สรุปหรือรายละเอียดงานตามสิทธิ์ของบัญชีนี้ ประวัติ และสิ่งที่ทำได้ตามบทบาท" />;
    case 'board':
      return 'history' in route ? <HistoryPage key={route.history} status={route.history} /> : <BoardPage />;
    case 'jobs':
      // U07 fills it from `viewer_jobs` only (D-TP-44); this page never reads the GM's own summaries.
      return <PlaceholderPage title="รายการงาน" what="งานของทีม GM ที่เปิดให้ทุกคนดูได้ ส่วนงานอื่นแสดงเป็นจำนวนเท่านั้น" />;
    case 'maintenance':
      // M06: technicians' names and phones; the Rules refuse other people whatever the address.
      if ('view' in route) return isGm(role) ? <TechniciansPage /> : <ForbiddenPage role={role} />;
      // M03: two pages, two sources — what a viewer may not see is never sent to them (D-TP-44).
      return isGm(role) ? <MaintenancePage /> : <ViewerMaintenancePage />;
    case 'team':
      return <PlaceholderPage title="ติดต่อทีม GM" what="หน้าที่ของทีม GM ช่องทางติดต่อ FAQ และลิงก์บริการเดิม" />;
    case 'admin':
      return <AdminSectionPage route={route} />;
  }
}

/** A11, A10, M02: the Admin pages that exist; Trello (U09) and content stay “ยังไม่เปิดใช้งาน”. */
function AdminSectionPage({ route }: { readonly route: Extract<AppRoute, { area: 'admin' }> }) {
  // TP03 (D-TP-18): with the repair intake off there are no area or QR pages (places stay).
  if (!features.repairIntake && (route.section === 'qr' || (route.section === 'locations' && route.itemId !== undefined))) return <NotFoundPage />;
  switch (route.section) {
    case 'locations':
      return route.itemId === undefined ? <LocationsPage /> : <LocationDetailPage key={route.itemId} locationId={route.itemId} />;
    case 'qr':
      return route.view === 'print' && route.itemId !== undefined ? <QrPrintPage qrId={route.itemId} /> : <QrPage />;
    case 'calendars':
      return <CalendarPage />;
    case 'health':
      return <HealthPage />;
    case 'users':
      return route.view === 'import' ? <PeopleImportPage /> : <UsersPage />;
    case 'sla':
      return <SlaPage />;
    default:
      return <AdminPage section={route.section} />;
  }
}

function SignedInApp() {
  const { state } = useSession();
  const location = useLocation();
  switch (state.kind) {
    case 'signed_out':
      return <Navigate to={loginPathFor(`${location.pathname}${location.search}`)} replace />;
    case 'starting':
    case 'checking':
      return <LoginPage busy />;
    case 'disabled':
    case 'no_access':
    case 'error':
      return <AccountStatePage kind={state.kind} user={state.user} />;
    case 'active': {
      const route = routeOf(location.pathname, location.search);
      return (
        <AppShell route={route} role={state.role} name={state.user.name} email={state.user.email}>
          <Page route={route} role={state.role} name={state.user.name} />
        </AppShell>
      );
    }
  }
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="*" element={<SignedInApp />} />
    </Routes>
  );
}


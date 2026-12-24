// A09 — the pages inside the shell. Each later task fills its own page (home A23/A16, my requests A16,
// repair A12–A13, detail A17, board A18–A19, team A23, GM forms A21, Admin A10/A11/A23); until then a
// page says plainly that it is not open yet — no sample data, nothing fetched. Dates and times come
// from formatThaiDateTime only (FU-36, D-A07-2).
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AdminSection, Role } from '@gm/domain';
import { formatThaiDateTime } from '@gm/time';
import { Icon, type IconName } from '../components/Icon';
import { PageState } from '../components/PageState';
import { ADMIN_LABELS, ROLE_LABELS } from '../labels';
import { features } from '../features';
import { BOARD_PATH, HOME_PATH, MAINTENANCE_PATH, MY_REQUESTS_PATH, REPAIR_PATH, TEAM_PATH } from '../routes';
import { ViewerHome } from '../viewer/ViewerHome';

function PageHead({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <div className="gm-page-head">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {children}
      </div>
    </div>
  );
}

function NotReady({ what }: { readonly what: string }) {
  return (
    <div className="gm-not-ready" role="status">
      <strong>ยังไม่เปิดใช้งานในรุ่นนี้</strong>
      <p>{what}</p>
    </div>
  );
}

interface QuickLink {
  readonly to: string;
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
}
const TEAM_LINK: QuickLink = { to: TEAM_PATH, icon: 'users', title: 'ติดต่อทีม GM', text: 'หาเจ้าของเรื่องได้ตรงคน' };
const MAINTENANCE_LINK: QuickLink = { to: MAINTENANCE_PATH, icon: 'building', title: 'งานซ่อมบำรุง', text: 'ดูตามสถานที่' };
/** Phase A with the repair intake on (D-TP-18). */
const INTAKE_LINKS: readonly QuickLink[] = [
  { to: REPAIR_PATH, icon: 'repair', title: 'แจ้งซ่อม', text: 'เริ่มเรื่องได้ใน 4 ขั้น' },
  { to: MY_REQUESTS_PATH, icon: 'list', title: 'คำขอของฉัน', text: 'ดูความคืบหน้าและยืนยันงาน' },
  TEAM_LINK,
];
const GM_LINKS: readonly QuickLink[] = [{ to: BOARD_PATH, icon: 'board', title: 'งานของทีม', text: 'งานเปิดทั้งหมดตามสถานะ' }, MAINTENANCE_LINK, TEAM_LINK];

function QuickLinks({ links }: { readonly links: readonly QuickLink[] }) {
  return (
    <nav className="gm-quick-grid" aria-label="ทางลัด">
      {links.map((item) => (
        <Link key={item.to} to={item.to} className="gm-quick-card">
          <span className="gm-quick-icon">
            <Icon name={item.icon} />
          </span>
          <span>
            <strong>{item.title}</strong>
            <span className="gm-quick-text">{item.text}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}

/** U07. TP03 (D-TP-18): an invitation to ask for work only while the repair form is switched on. */
export function ViewerHomePage({ name }: { readonly name: string }) {
  if (features.repairIntake) return <ViewerHome name={name} title="วันนี้ให้ GM ช่วยเรื่องอะไร?" links={<QuickLinks links={INTAKE_LINKS} />} />;
  return (
    <ViewerHome
      name={name}
      title={
        <>
          วันนี้ GM กำลัง<span>ดูแลอะไรอยู่?</span>
        </>
      }
    />
  );
}

/** The GM team's; U08 fills it. */
export function HomePage({ name }: { readonly name: string }) {
  const now = Date.now();
  return (
    <>
      <PageHead title="วันนี้ทีม GM กำลังทำอะไร">
        <p>
          {name} ·{' '}
          <time dateTime={new Date(now).toISOString()} data-testid="today">
            {formatThaiDateTime(now)}
          </time>
        </p>
      </PageHead>
      <QuickLinks links={features.repairIntake ? INTAKE_LINKS : GM_LINKS} />
      <NotReady what="งานเปิด งานของฉัน และงานที่ใกล้ครบกำหนด จะแสดงที่นี่" />
    </>
  );
}

export function PlaceholderPage({ title, what, children }: { readonly title: string; readonly what: string; readonly children?: ReactNode }) {
  return (
    <>
      <PageHead title={title} />
      {children}
      <NotReady what={what} />
    </>
  );
}

/** Part 5 Patch F6: the repair form hides the bottom navigation, so it has its own way out. */
export function FormPage({ title, what }: { readonly title: string; readonly what: string }) {
  return (
    <>
      <PageHead title={title} />
      <NotReady what={what} />
      <div className="gm-actions">
        <Link to={HOME_PATH} className="gm-btn gm-btn--secondary">
          <Icon name="back" />
          ออกจากฟอร์ม
        </Link>
      </div>
    </>
  );
}

export const ADMIN_PAGE_TEXT: Readonly<Record<AdminSection, string>> = {
  locations: 'สถานที่ 5 แห่งและบริเวณย่อย การเปิด/ปิดใช้งาน',
  qr: 'เลือกสถานที่/บริเวณแล้วสร้าง QR ที่ผูกกับบริเวณนั้น',
  users: 'รายชื่อพนักงาน role และสถานะการจับคู่ Slack',
  calendars: 'ปฏิทินบริษัท จันทร์–ศุกร์ และวันหยุด',
  content: 'เนื้อหาติดต่อทีม GM / FAQ และช่องทางติดต่อก่อนเข้าสู่ระบบ',
  sla: 'กรอบเวลาของแต่ละหัวข้อและความเร่ง ค่าที่เติมไว้ต้องกดยืนยันก่อนเปิดใช้',
  trello: 'บอร์ด Trello ป้ายกำกับ และการจับคู่สมาชิก Trello กับรายชื่อพนักงาน',
  health: 'เวลา tick ล่าสุด สถานะแอป Slack งานที่ล้มเหลว และการแจ้งเตือนที่ส่งไม่ได้',
};

export function AdminPage({ section }: { readonly section: AdminSection }) {
  return <PlaceholderPage title={ADMIN_LABELS[section]} what={ADMIN_PAGE_TEXT[section]} />;
}

function BackHome() {
  return (
    <Link to={HOME_PATH} className="gm-btn gm-btn--secondary">
      กลับหน้าภาพรวม
    </Link>
  );
}

export function ForbiddenPage({ role }: { readonly role: Role }) {
  return (
    <PageState scene="no-access" title="ไม่มีสิทธิ์เข้าหน้านี้" headingLevel={1} action={<BackHome />}>
      <p>{`บัญชีนี้ (${ROLE_LABELS[role]}) เปิดหน้านี้ไม่ได้ ถ้าจำเป็นต้องใช้ ติดต่อ GM Admin`}</p>
    </PageState>
  );
}

export function NotFoundPage() {
  return (
    <PageState scene="search-empty" title="ไม่พบหน้านี้" headingLevel={1} action={<BackHome />}>
      <p>ลิงก์อาจพิมพ์ผิดหรือหน้านี้ไม่มีแล้ว</p>
    </PageState>
  );
}

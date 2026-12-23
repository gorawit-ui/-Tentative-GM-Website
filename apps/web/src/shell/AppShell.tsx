// A09, U02 — the shell after login (D-TP-30, D-TP-47; design v3 “Navigation”). Two layouts from
// navigationFor: the GM team works from a sidebar (220px, 72px from 1024 to 1365px) with the Admin pages
// for GM Admin and a top bar with “สร้างงาน GM” (a form over the page, U05); everyone else reads from a top navigation with
// no tools at all. On mobile (< 1024px) both have a bottom navigation of at most five items and
// “เมนูเพิ่มเติม”; it is hidden during the repair form (Part 5 Patch F6). A page a role may not open is
// refused by the router as well (canOpenArea) — the API and Rules still decide every read.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { bottomNavigation, navigationFor, type AdminSection, type AppArea, type Role } from '@gm/domain';
import { Icon, type IconName } from '../components/Icon';
import { ADMIN_LABELS, AREA_LABELS, ROLE_LABELS } from '../labels';
import { features } from '../features';
import { AREA_PATHS, adminPath, hidesBottomNav, type AppRoute } from '../routes';
import { CreateTaskLink } from '../create/CreateTaskLink';
import { useSession } from '../session-context';

type MenuArea = Exclude<AppArea, 'request_detail' | 'admin'>;

const AREA_ICONS: Readonly<Record<MenuArea, IconName>> = {
  home: 'home',
  my_requests: 'list',
  repair: 'repair',
  board: 'board',
  jobs: 'list',
  maintenance: 'building',
  team: 'users',
  gm_create: 'plus',
  gm_on_behalf: 'plus',
};

const ADMIN_ICONS: Readonly<Record<AdminSection, IconName>> = {
  locations: 'location',
  qr: 'qr',
  users: 'users',
  calendars: 'calendar',
  sla: 'clock',
  trello: 'link',
  content: 'file',
  health: 'pulse',
};

const isMenuArea = (area: AppArea): area is MenuArea => area !== 'request_detail' && area !== 'admin';

function pageLabel(route: AppRoute): string {
  if (route.area === 'admin') return ADMIN_LABELS[route.section];
  if (route.area === 'not_found') return 'ไม่พบหน้านี้';
  return AREA_LABELS[route.area];
}

/** Links of the main menu; the entry of the open page is “the current page” (a request detail is none). */
function AreaLinks({ areas, route, onPick }: { readonly areas: readonly MenuArea[]; readonly route: AppRoute; readonly onPick?: () => void }) {
  return (
    <>
      {areas.map((area) => {
        const label = (
          <>
            <Icon name={AREA_ICONS[area]} />
            <span className="gm-nav-label">{AREA_LABELS[area]}</span>
          </>
        );
        return area === 'gm_create' ? (
          <CreateTaskLink key={area} onPick={onPick}>
            {label}
          </CreateTaskLink>
        ) : (
          <Link key={area} to={AREA_PATHS[area]} className={area === 'repair' ? 'gm-nav-repair' : undefined} aria-current={route.area === area ? 'page' : undefined} onClick={onPick}>
            {label}
          </Link>
        );
      })}
    </>
  );
}

function AdminLinks({ sections, onPick }: { readonly sections: readonly AdminSection[]; readonly onPick?: () => void }) {
  return (
    <>
      {sections.map((section) => (
        <NavLink key={section} to={adminPath(section)} onClick={onPick}>
          <Icon name={ADMIN_ICONS[section]} />
          <span className="gm-nav-label">{ADMIN_LABELS[section]}</span>
        </NavLink>
      ))}
    </>
  );
}

function Brand({ name, sub, className }: { readonly name: string; readonly sub: string; readonly className?: string }) {
  return (
    <Link to={AREA_PATHS.home} className={className === undefined ? 'gm-brand' : `gm-brand ${className}`}>
      <img className="gm-brand-symbol" src="/icon.svg" alt="" width="36" height="36" />
      <span className="gm-brand-copy">
        <span className="gm-brand-name">{name}</span>
        <span className="gm-brand-sub">{sub}</span>
      </span>
    </Link>
  );
}

interface ShellProps {
  readonly route: AppRoute;
  /** Path and query of the page shown: not the browser's while a form is open over it (U05). */
  readonly address: string;
  readonly role: Role;
  readonly name: string;
  readonly email: string;
  readonly children: ReactNode;
}

export function AppShell({ route, address, role, name, email, children }: ShellProps) {
  const { leave } = useSession();
  const navigation = navigationFor({ role, enabled: true }, features);
  const primary = navigation.primary.filter(isMenuArea);
  const bottom = bottomNavigation(navigation.primary);
  const more = bottom.more.filter(isMenuArea);
  const gm = navigation.gm.filter(isMenuArea);
  const isViewer = navigation.layout === 'viewer';
  const showBottomNav = !hidesBottomNav(route);
  const menuRef = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const firstRender = useRef(true);

  // A new page: close the sheet, and give keyboard and screen-reader users the new heading.
  useEffect(() => {
    setMenuOpen(false);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [address]);

  useEffect(() => {
    const dialog = menuRef.current;
    if (dialog === null) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open) dialog.close();
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);
  const logout = () => void leave();
  const roleLabel = ROLE_LABELS[role];

  const account = (
    <div className={isViewer ? 'gm-account gm-desktop-only' : 'gm-sidebar-footer'}>
      <div className="gm-account-who">
        <p className="gm-sidebar-text gm-sidebar-person">{name}</p>
        <p className="gm-sidebar-text">{roleLabel}</p>
      </div>
      <button type="button" className="gm-btn gm-btn--secondary min-h-touch px-3 text-caption font-semibold" data-testid="compact-action" aria-label="ออกจากระบบ" onClick={logout}>
        <Icon name="logout" />
        <span className="gm-nav-label">ออกจากระบบ</span>
      </button>
    </div>
  );

  return (
    <div className={isViewer ? 'gm-app gm-app--viewer' : 'gm-app'} data-testid="app-shell" data-layout={navigation.layout}>
      <a className="gm-skip-link" href="#main">
        ข้ามไปเนื้อหา
      </a>
      {!isViewer && (
        <aside className="gm-sidebar" data-testid="sidebar" aria-label="GM One Stop Service">
          <Brand name="One Stop Service" sub="TDFB · MATCHAZUKI" />
          <nav className="gm-side-nav" aria-label="เมนูหลัก">
            <AreaLinks areas={primary} route={route} />
          </nav>
          {navigation.admin.length > 0 && (
            <nav className="gm-side-nav" aria-labelledby="sidebar-admin-heading">
              <p className="gm-side-heading" id="sidebar-admin-heading">
                Admin
              </p>
              <AdminLinks sections={navigation.admin} />
            </nav>
          )}
          {account}
        </aside>
      )}

      <div className={showBottomNav ? 'gm-main-area gm-with-bottom-nav' : 'gm-main-area'}>
        <header className="gm-topbar">
          <Brand name="GM Service" sub="One Stop Service" className={isViewer ? undefined : 'gm-mobile-only'} />
          {isViewer ? (
            <nav className="gm-top-nav" aria-label="เมนูหลัก">
              <AreaLinks areas={primary} route={route} />
            </nav>
          ) : (
            <div className="gm-topbar-title">
              <p>{`ทีม GM / ${pageLabel(route)}`}</p>
              <p className="gm-topbar-page">{`${name} · ${roleLabel}`}</p>
            </div>
          )}
          <div className="gm-topbar-actions">
            {gm.includes('gm_create') && (
              <CreateTaskLink className="gm-btn gm-btn--secondary gm-desktop-only">
                <Icon name="plus" />
                {AREA_LABELS.gm_create}
              </CreateTaskLink>
            )}
            {!isViewer && primary.includes('repair') && (
              <Link to={AREA_PATHS.repair} className="gm-btn gm-btn--primary gm-desktop-only">
                <Icon name="repair" />
                {AREA_LABELS.repair}
              </Link>
            )}
            {isViewer && account}
            <button
              type="button"
              className="gm-btn gm-btn--secondary gm-mobile-only min-h-touch px-3 text-caption font-semibold"
              data-testid="compact-action"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" />
              เมนูเพิ่มเติม
            </button>
          </div>
        </header>

        <main className="gm-main" id="main">
          <div className="gm-page" data-testid="page" key={address}>
            {children}
          </div>
        </main>
      </div>

      {showBottomNav && (
        <nav className="gm-bottom-nav" aria-label="เมนูหลักบนมือถือ">
          <AreaLinks areas={bottom.bar.filter(isMenuArea)} route={route} />
        </nav>
      )}

      <dialog ref={menuRef} className="gm-sheet" aria-labelledby="more-menu-heading" onClose={closeMenu} onCancel={closeMenu}>
        {menuOpen && (
          <>
            <div className="gm-sheet-head">
              <h2 id="more-menu-heading">เมนูเพิ่มเติม</h2>
              <button type="button" className="gm-btn gm-btn--secondary min-h-touch px-3" onClick={closeMenu}>
                <Icon name="close" />
                ปิด
              </button>
            </div>
            <div className="gm-sheet-body">
              <div className="gm-sheet-account">
                <p className="font-semibold">{name}</p>
                <p>{`${email} · ${roleLabel}`}</p>
              </div>
              {(gm.length > 0 || more.length > 0) && (
                <div className="gm-menu-list">
                  <AreaLinks areas={[...gm, ...more]} route={route} onPick={closeMenu} />
                </div>
              )}
              {navigation.admin.length > 0 && (
                <nav className="gm-menu-list" aria-labelledby="sheet-admin-heading">
                  <p className="gm-menu-heading" id="sheet-admin-heading">
                    Admin
                  </p>
                  <AdminLinks sections={navigation.admin} onPick={closeMenu} />
                </nav>
              )}
              <button type="button" className="gm-btn gm-btn--secondary w-full" onClick={logout}>
                <Icon name="logout" />
                ออกจากระบบ
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

// U02 (D-TP-30, D-TP-47) — the app as it ships (repair intake off): the GM team and everyone else get
// their own layout and menu, and a page of the GM team is refused to a viewer from the menu, from the URL
// and by the API with their own sign-in. Runs against the second web build (playwright.config.ts).
import { expect, test, type Page } from '@playwright/test';
import { horizontalOverflow, idToken, isMobileWidth, keepLocal, logout, signInToShell, smallTargets, watchErrors, type AccountKey } from '../support/app';

test.use({ baseURL: 'http://127.0.0.1:5173' });
const API = 'http://127.0.0.1:8787';

const VIEWER_MENU = ['ภาพรวม', 'รายการงาน', 'ซ่อมบำรุง', 'ติดต่อ GM'];
const GM_MENU = ['ภาพรวม', 'งานของทีม', 'ซ่อมบำรุง', 'ติดต่อ GM'];
const ADMIN_MENU = ['สถานที่และบริเวณ', 'รายชื่อพนักงานและสิทธิ์', 'ปฏิทินบริษัท', 'นโยบาย SLA', 'ทะเบียน Trello', 'เนื้อหาติดต่อทีม GM / FAQ', 'สุขภาพระบบ'];

let problems: string[] = [];

test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const mainMenu = (page: Page) => page.getByRole('navigation', isMobileWidth(page) ? { name: 'เมนูหลักบนมือถือ' } : { name: 'เมนูหลัก', exact: true });
const texts = async (page: Page) => (await mainMenu(page).getByRole('link').allTextContents()).map((text) => text.trim());

/** Every link of the shell, the mobile sheet included. */
async function shellLinks(page: Page): Promise<string[]> {
  if (isMobileWidth(page)) await page.getByRole('button', { name: 'เมนูเพิ่มเติม' }).click();
  const links = await page.locator('a[href]').evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? ''));
  if (isMobileWidth(page)) await page.getByRole('dialog', { name: 'เมนูเพิ่มเติม' }).getByRole('button', { name: 'ปิด' }).click();
  return links;
}

for (const key of ['viewer', 'requester'] as const) {
  test(`${key}: the viewer layout — read-only menu, no sidebar, no link to a GM or Admin page`, async ({ page }) => {
    await signInToShell(page, key);
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-layout', 'viewer');
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
    expect(await texts(page)).toEqual(VIEWER_MENU);
    const links = await shellLinks(page);
    expect(links.filter((href) => href.startsWith('/admin') || href.startsWith('/board') || href.startsWith('/requests/new') || href === '/my-requests')).toEqual([]);
    for (const [label, path, heading] of [
      ['รายการงาน', '/jobs', 'รายการงาน'],
      ['ซ่อมบำรุง', '/maintenance', 'งานซ่อมบำรุง'],
      ['ติดต่อ GM', '/team', 'ติดต่อทีม GM'],
      ['ภาพรวม', '/', 'วันนี้ GM กำลังดูแลอะไรอยู่?'],
    ] as const) {
      await mainMenu(page).getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(new URL(path, 'http://127.0.0.1:5173').href);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(mainMenu(page).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
    }
  });
}

test('GM staff: the GM layout with the team board and “สร้างงาน GM / เปิดแทน”, no Admin menu', async ({ page }) => {
  await signInToShell(page, 'gm');
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-layout', 'gm');
  expect(await texts(page)).toEqual(GM_MENU);
  const links = await shellLinks(page);
  expect(links.some((href) => href.startsWith('/requests/new?type=gm_task'))).toBe(true);
  expect(links.filter((href) => href.startsWith('/admin'))).toEqual([]);
});

test('GM Admin: the Admin menu with the SLA policy and the Trello registry, and both open', async ({ page }) => {
  await signInToShell(page, 'admin');
  if (isMobileWidth(page)) await page.getByRole('button', { name: 'เมนูเพิ่มเติม' }).click();
  const admin = page.getByRole('navigation', { name: 'Admin' });
  expect((await admin.getByRole('link').allTextContents()).map((text) => text.trim())).toEqual(ADMIN_MENU);
  await admin.getByRole('link', { name: 'ทะเบียน Trello' }).click();
  await expect(page).toHaveURL(/\/admin\/trello$/);
  await expect(page.getByRole('heading', { level: 1, name: 'ทะเบียน Trello' })).toBeVisible();
  await page.goto('/admin/sla');
  await expect(page.getByRole('heading', { level: 1, name: 'นโยบาย SLA' })).toBeVisible();
  // The longest menu: on a laptop it scrolls, with “ออกจากระบบ” still on screen.
  if (!isMobileWidth(page)) await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeInViewport({ ratio: 1 });
});

const GM_PAGES = ['/board', '/requests/new?type=gm_task&origin=gm_initiated'];
const ADMIN_PAGES = ['/admin/sla', '/admin/trello', '/admin/users', '/admin/locations', '/admin/calendars', '/admin/content', '/admin/health'];
const REFUSED: readonly [AccountKey, readonly string[]][] = [
  ['viewer', [...GM_PAGES, ...ADMIN_PAGES]],
  ['requester', [...GM_PAGES, ...ADMIN_PAGES]],
  ['gm', ADMIN_PAGES],
];

for (const [key, paths] of REFUSED) {
  test(`${key}: the URL of a page that is not theirs is refused, and nothing of it is asked for`, async ({ page }) => {
    await signInToShell(page, key);
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(`${API}/api/admin`)) asked.push(request.url());
    });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' }), path).toBeVisible();
    }
    expect(asked).toEqual([]);
  });
}

test('the API refuses the Trello registry to everyone but GM Admin, whatever the page shows', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440x900', 'not a layout test: once is enough');
  for (const [key, status] of [
    ['viewer', 403],
    ['requester', 403],
    ['gm', 403],
    ['admin', 200],
  ] as const) {
    await signInToShell(page, key);
    const answer = await page.request.get(`${API}/api/admin/trello`, { headers: { Authorization: `Bearer ${await idToken(page)}` } });
    expect(answer.status(), key).toBe(status);
    await logout(page);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('the viewer layout fits: no horizontal scroll and targets ≥ 44px, at 1024px as well', async ({ page }) => {
  await signInToShell(page, 'viewer');
  const sizes = isMobileWidth(page) ? [page.viewportSize()] : [page.viewportSize(), { width: 1024, height: 768 }];
  for (const size of sizes) {
    if (size !== null) await page.setViewportSize(size);
    for (const path of ['/', '/jobs', '/maintenance', '/team']) {
      await page.goto(path);
      // The page itself, not the “checking the account” screen before it.
      await expect(page.getByTestId('page').getByRole('heading', { level: 1 })).toBeVisible();
      expect(await horizontalOverflow(page), `${path} at ${size?.width}`).toBeLessThanOrEqual(0);
      expect(await smallTargets(page), `${path} at ${size?.width}`).toEqual([]);
    }
  }
});

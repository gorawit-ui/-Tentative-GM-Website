// U03 (UI-08, A18–A19, D-TP-48) — the GM team's board: what it shows, how it fits each screen, the filter,
// that it is live while open and stops listening when closed, and the list of closed jobs.
import { expect, test, type Page } from '@playwright/test';
import { DAY, HOUR, ago, card, cards, onlyMine, searchBox, seedJob, seedJobs, type Job } from '../support/board';
import { box, horizontalOverflow, isMobileWidth, keepLocal, logout, signInToShell, smallTargets, watchErrors } from '../support/app';

test.use({ baseURL: 'http://127.0.0.1:5173' });

const GM_ID = 'a09.gm@tdfb.co';
let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => {
  expect(problems).toEqual([]);
});

const prefixFor = (name: string) => `${name}${test.info().project.name.replace(/\D/g, '')}`.toUpperCase();
const group = (page: Page, key: string) => page.locator(`[data-testid="board-group"][data-group="${key}"]`);
const lane = (page: Page, key: string) => page.locator(`[data-testid="board-lane"][data-group="${key}"]`);
const view = (page: Page, wide: string, narrow = wide) => page.getByRole('group', { name: 'มุมมอง' }).getByRole('button', { name: isMobileWidth(page) ? narrow : wide });
const titles = (page: Page, scope = page.locator('main')) => scope.getByTestId('job-card').getByRole('heading', { level: 3 }).allTextContents();
/** Job numbers that a narrow card pushes under its priority badge. */
const hiddenNumbers = (page: Page) =>
  page.getByTestId('job-card').evaluateAll((all) =>
    all.flatMap((element) => {
      const number = element.querySelector('.gm-job-id > span');
      const badge = element.querySelector('.gm-job-priority > *');
      if (number === null || badge === null) return ['no number or badge'];
      const [a, b] = [number.getBoundingClientRect(), badge.getBoundingClientRect()];
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom ? [number.textContent ?? ''] : [];
    }),
  );
const filterDialog = (page: Page) => page.getByRole('dialog', { name: 'ตัวกรองงาน' });

test('by status: every open job in working order with its facts, and the closed ones of 7 days folded', async ({ page }) => {
  const prefix = prefixFor('LST');
  const urgent = await seedJob(prefix, 1, 'แอร์ห้องประชุมไม่เย็น', { priority: 'very_urgent', topic: 'asset_maintenance', location_id: 'loc-fac17', assignee_id: GM_ID, assignee_label: 'คุณจีเอ็ม ทดสอบ' });
  const old = await seedJob(prefix, 9, 'ทำความสะอาดโกดัง', { location_id: 'loc-wh300' });
  await seedJob(prefix, 2, 'จัดซื้อวัสดุแพ็ก', { category: 'purchasing_bills' });
  const secret = await seedJob(prefix, 3, 'เอกสารเงินเดือน', { status: 'in_progress', category: 'documents_admin', is_confidential: true });
  const waiting = await seedJob(prefix, 4, 'เช็กระบบไฟฟ้า', { status: 'waiting', waiting_on_kind: 'contractor', waiting_on_label: 'ช่างไฟ', waiting_since: ago(HOUR), waiting_party_responded: true });
  const held = await seedJob(prefix, 5, 'ย้ายตู้เอกสาร', { status: 'on_hold', hold_started_at: ago(DAY) });
  const stale = await seedJob(prefix, 6, 'ต่อใบอนุญาต', { status: 'in_progress', stale: true, last_updated_at: ago(20 * DAY) });
  const awaiting = await seedJob(prefix, 7, 'ซ่อมประตูโหลด', { status: 'completed', completed_at: ago(30 * DAY) });
  const closed = await seedJob(prefix, 8, 'เปลี่ยนหลอดไฟ', { status: 'completed', completed_at: ago(4 * DAY), closed_at: ago(2 * DAY) });
  const tooOld = await seedJob(prefix, 10, 'งานปิดนานแล้ว', { status: 'completed', completed_at: ago(12 * DAY), closed_at: ago(8 * DAY) });
  const cancelled = await seedJob(prefix, 11, 'งานที่ยกเลิก', { status: 'cancelled', cancelled_at: ago(DAY) });

  await signInToShell(page, 'gm');
  await page.goto('/board');
  await onlyMine(page, prefix);

  expect(await page.getByTestId('board-group').evaluateAll((all) => all.map((element) => element.getAttribute('data-group')))).toEqual(['queued', 'in_progress', 'waiting', 'on_hold', 'completed', 'cancelled']);
  await expect(group(page, 'queued')).toContainText('3 งาน');
  // The most urgent first, then the oldest.
  expect(await titles(page, group(page, 'queued'))).toEqual([urgent.title, old.title, 'จัดซื้อวัสดุแพ็ก']);
  await expect(card(page, urgent)).toContainText('P1 · Today');
  for (const text of [urgent.number, 'ทรัพย์สิน & อาคาร', '#ซ่อมบำรุง', 'FAC17', 'คุณจีเอ็ม ทดสอบ']) await expect(card(page, urgent)).toContainText(text);
  await expect(card(page, old)).toContainText('ยังไม่มอบหมาย');
  await expect(card(page, secret)).toContainText('ลับ');
  await expect(card(page, waiting)).toContainText('รอ ช่างไฟ · ไม่ถึง 1 วันทำการ');
  await expect(card(page, waiting)).toContainText('ฝ่ายที่รอตอบแล้ว');
  await expect(card(page, held)).toContainText('พักตั้งแต่');
  await expect(card(page, stale)).toContainText(/ไม่ขยับ \d+ วันทำการ · ถึงเวลาติดตาม/);

  // Closed groups start folded with their number and what still waits for the requester.
  const done = group(page, 'completed');
  await expect(done).toContainText('2 งาน');
  await expect(done).toContainText('รอยืนยัน 1');
  await expect(card(page, awaiting)).toHaveCount(0);
  await done.getByRole('button', { name: /เสร็จแล้ว/ }).click();
  expect(await titles(page, done)).toEqual([awaiting.title, closed.title]);
  await expect(card(page, awaiting)).toContainText('รอผู้ขอยืนยัน');
  await expect(card(page, tooOld)).toHaveCount(0);
  await expect(card(page, cancelled)).toHaveCount(0);
  await expect(done.getByRole('link', { name: 'ดูงานที่ปิดแล้วทั้งหมด' })).toHaveAttribute('href', '/board/history?status=completed');

  // The whole card opens the job.
  await card(page, held).click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(new RegExp(`/requests/${held.id}$`));
});

test('A18/A19: it fits every screen without a horizontal scroll, with targets of 44px', async ({ page }) => {
  const prefix = prefixFor('FIT');
  const jobs: Job[] = [];
  const words = ['ซ่อมแอร์ห้องประชุม', 'ซ่อมประตูโหลดสินค้า', 'ซ่อมกันสาดคลังสินค้า', 'ตรวจถังดับเพลิง'];
  for (const [index, title] of words.entries())
    jobs.push(await seedJob(prefix, index + 1, title, { status: 'queued', priority: 'urgent', topic: 'asset_maintenance', has_repair_details: true, location_id: 'loc-fac17', assignee_id: GM_ID, assignee_label: 'คุณจีเอ็ม ทดสอบ', created_at: ago((9 - index) * DAY) }));
  await seedJob(prefix, 5, 'ชื่องานยาวมากที่ต้องตัดขึ้นบรรทัดใหม่ในการ์ดเล็กโดยไม่ล้นออกนอกหน้าจอVeryLongWordWithoutAnySpaceAtAll', { status: 'in_progress' });
  await seedJob(prefix, 6, 'รอใบเสนอราคา', { status: 'waiting', waiting_on_label: 'ผู้รับเหมา', waiting_since: ago(DAY) });
  await seedJob(prefix, 7, 'พักงานทาสี', { status: 'on_hold', hold_started_at: ago(DAY) });
  await seedJob(prefix, 8, 'ซ่อมก๊อกน้ำ', { status: 'completed', completed_at: ago(HOUR) });

  await signInToShell(page, 'gm');
  await page.goto('/board');
  await onlyMine(page, prefix);
  await expect(card(page, jobs[0]!)).toBeVisible();
  const { width, height } = page.viewportSize()!;
  const fits = async (what: string) => {
    expect(await horizontalOverflow(page), `${what}: horizontal scroll`).toBeLessThanOrEqual(0);
    expect(await smallTargets(page), `${what}: targets under 44px`).toEqual([]);
    expect(await hiddenNumbers(page), `${what}: job numbers under the priority badge`).toEqual([]);
  };

  if (isMobileWidth(page)) {
    const navTop = (await box(page.getByRole('navigation', { name: 'เมนูหลักบนมือถือ' }))).y;
    const whole = [];
    for (const job of jobs) {
      const area = await box(card(page, job));
      if (area.y + area.height <= navTop) whole.push(job.title);
    }
    // 360×640: the first card in full; 390×844: three.
    expect(whole.length, `cards in full on ${width}×${height}`).toBeGreaterThanOrEqual(width === 390 ? 3 : 1);
    await fits('list');
    for (const [name, narrow] of [['ตามผู้รับผิดชอบ', 'ตามคน'], ['ตามสถานที่', 'ตามสถานที่']] as const) {
      await view(page, name, narrow).click();
      await fits(narrow);
    }
    await expect(page.getByRole('button', { name: 'กระดาน' })).toHaveCount(0);
    return;
  }

  for (const size of [{ width, height }, { width: 1024, height: 768 }, { width: 1536, height: 864 }]) {
    await page.setViewportSize(size);
    const at = `${size.width}px`;
    await view(page, 'รายการตามสถานะ').click();
    await fits(`${at} list`);
    await view(page, 'กระดาน').click();
    await expect(lane(page, 'on_hold')).toBeVisible();
    const right = size.width;
    for (const status of ['queued', 'in_progress', 'waiting', 'on_hold']) {
      const area = await box(lane(page, status));
      expect(area.x + area.width, `${at}: ${status} column inside the screen`).toBeLessThanOrEqual(right);
      expect(area.y, `${at}: ${status} column starts on the first screen`).toBeLessThan(size.height - 100);
    }
    await fits(`${at} columns`);
    const folded = page.getByTestId('board-folded');
    if (size.width >= 1536) {
      await expect(folded).toHaveCount(0);
      const fifth = await box(lane(page, 'completed'));
      expect(fifth.x).toBeGreaterThan((await box(lane(page, 'on_hold'))).x);
      expect(fifth.x + fifth.width).toBeLessThanOrEqual(right);
      expect(Math.abs((await box(lane(page, 'cancelled'))).x - fifth.x)).toBeLessThan(1);
    } else {
      await expect(lane(page, 'completed')).toHaveCount(0);
      const done = folded.getByRole('button', { name: /เสร็จแล้ว/ });
      await expect(done).toContainText('รอยืนยัน 1');
      await done.click();
      await expect(lane(page, 'completed')).toContainText('ซ่อมก๊อกน้ำ');
      await fits(`${at} unfolded`);
      await done.click();
    }
    for (const name of ['ตามผู้รับผิดชอบ', 'ตามสถานที่']) {
      await view(page, name).click();
      await fits(`${at} ${name}`);
    }
  }
});

test('by person and by place: my own first, “ยังไม่มอบหมาย” and ส่วนกลาง last, each card with its status', async ({ page }) => {
  const prefix = prefixFor('GRP');
  await seedJob(prefix, 1, 'งานของพลอย', { assignee_id: 'u03.ploy@tdfb.co', assignee_label: 'คุณพลอย ทดสอบ', location_id: 'loc-fac17' });
  await seedJob(prefix, 2, 'งานของฉัน', { assignee_id: GM_ID, assignee_label: 'คุณจีเอ็ม ทดสอบ', location_id: 'loc-wh300', status: 'on_hold', hold_started_at: ago(HOUR) });
  await seedJob(prefix, 3, 'งานที่ยังไม่มีคนรับ');
  await signInToShell(page, 'gm');
  await page.goto('/board');
  await onlyMine(page, prefix);
  const heads = async () => (await page.getByTestId('board-group').getByRole('heading', { level: 2 }).allTextContents()).map((text) => text.trim());
  await view(page, 'ตามผู้รับผิดชอบ', 'ตามคน').click();
  expect(await heads()).toEqual(['คุณจีเอ็ม ทดสอบ (ฉัน)1 งาน', 'คุณพลอย ทดสอบ1 งาน', 'ยังไม่มอบหมาย1 งาน']);
  await expect(cards(page).first()).toContainText('พักไว้ (Hold)');
  await view(page, 'ตามสถานที่').click();
  expect(await heads()).toEqual(['WH3001 งาน', 'FAC171 งาน', 'ส่วนกลาง1 งาน']);
});

test('the filter: a draft until “แสดงผล”, chips that can be removed, kept for this tab but never the text', async ({ page }) => {
  const prefix = prefixFor('FLT');
  const mine = await seedJob(prefix, 1, 'ซ่อมไฟทางเดิน', { topic: 'asset_maintenance', priority: 'urgent', assignee_id: GM_ID, assignee_label: 'คุณจีเอ็ม ทดสอบ', location_id: 'loc-fac16' });
  const other = await seedJob(prefix, 2, 'ตั้งจ่ายค่าไฟ', { category: 'purchasing_bills', topic: 'purch_accounting', is_confidential: true });
  await signInToShell(page, 'gm');
  await page.goto('/board');
  await onlyMine(page, prefix);
  await expect(cards(page)).toHaveCount(2);

  // Quick filters.
  await page.getByRole('button', { name: /^ของฉัน/ }).click();
  await expect(card(page, other)).toHaveCount(0);
  await page.getByRole('button', { name: /^ยังไม่มอบหมาย \d/ }).click();
  await expect(card(page, mine)).toHaveCount(0);
  await expect(card(page, other)).toBeVisible();
  await page.getByRole('button', { name: /^ทั้งหมด/ }).click();

  // The sheet: closing it changes nothing.
  const openSheet = page.getByRole('button', { name: /^ตัวกรอง/ });
  await openSheet.click();
  const sheet = filterDialog(page);
  await sheet.getByLabel('หมวดงาน').selectOption({ label: 'ทรัพย์สิน & อาคาร' });
  expect(await sheet.getByLabel('หัวข้อ').getByRole('option').allTextContents()).toEqual(['ทุกหัวข้อ', '#ซ่อมบำรุง', '#IT & อุปกรณ์', '#แม่บ้าน & ความสะอาด', '#สถานที่ & สัญญาเช่า']);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
  await expect(sheet.getByRole('button', { name: 'แสดงผล' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(openSheet).toBeFocused();
  await expect(cards(page)).toHaveCount(2);

  await openSheet.click();
  await expect(sheet.getByLabel('หมวดงาน')).toHaveValue('');
  await sheet.getByLabel('หมวดงาน').selectOption({ label: 'จัดซื้อ & บิล' });
  await sheet.getByLabel('งานลับ').selectOption({ label: 'เฉพาะงานลับ' });
  await sheet.getByRole('button', { name: 'แสดงผล' }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(card(page, other)).toBeVisible();

  // Kept for this tab after a reload, but the search text is not, and it is not in the address.
  await page.reload();
  await expect(searchBox(page)).toHaveValue('');
  expect(new URL(page.url()).search).toBe('');
  const chips = page.getByRole('group', { name: 'ตัวกรองที่ใช้อยู่' });
  await expect(chips.getByRole('button')).toHaveText(['จัดซื้อ & บิล', 'เฉพาะงานลับ', 'ล้างทั้งหมด']);
  await onlyMine(page, prefix);
  await chips.getByRole('button', { name: 'เอาตัวกรอง หมวดงาน: จัดซื้อ & บิล ออก' }).click();
  await chips.getByRole('button', { name: /งานลับ/ }).click();
  await expect(chips).toHaveCount(0);
  await expect(cards(page)).toHaveCount(2);

  // Nothing matches: said as such, with the way back.
  await searchBox(page).fill(`${prefix} ไม่มีจริง`);
  await expect(page.getByRole('heading', { name: 'ไม่พบงานที่ตรงกับตัวกรอง' })).toBeVisible();
  await page.getByRole('button', { name: 'ล้างคำค้นและตัวกรอง' }).click();
  await expect(searchBox(page)).toHaveValue('');
  await expect(cards(page)).not.toHaveCount(0);

  // The next person on this device starts with the default board.
  await page.getByRole('button', { name: /^ของฉัน/ }).click();
  await logout(page);
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

/** Firestore listen targets of the board's collection that are open now, from what the page sends. */
function boardTargets(page: Page): Set<number> {
  const open = new Set<number>();
  // Another address ends every listener of the page before, and its SDK has no time to say so. That page may still open
  // some until the new one is there (G01). A move inside the app loads nothing, so it clears nothing.
  let leaving = false;
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame() || !leaving) return;
    leaving = false;
    open.clear();
  });
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) leaving = true;
    if (!request.url().includes('/Listen/channel') || request.method() !== 'POST') return;
    for (const [, value] of new URLSearchParams(request.postData() ?? '')) {
      if (!value.startsWith('{')) continue;
      const message = JSON.parse(value) as { addTarget?: { targetId: number }; removeTarget?: number };
      if (message.addTarget !== undefined && value.includes('gm_request_summaries')) open.add(message.addTarget.targetId);
      if (message.removeTarget !== undefined) open.delete(message.removeTarget);
    }
  });
  return open;
}

test('live while open: a change shows by itself; leaving the board ends its listeners, and coming back opens four again', async ({ page }) => {
  const prefix = prefixFor('LIV');
  const job = await seedJob(prefix, 1, 'งานที่กำลังจะเปลี่ยน');
  const targets = boardTargets(page);
  await signInToShell(page, 'gm');
  const toBoard = () => page.getByRole('navigation', { name: isMobileWidth(page) ? 'เมนูหลักบนมือถือ' : 'เมนูหลัก', exact: true }).getByRole('link', { name: 'งานของทีม' }).click();
  await toBoard();
  await onlyMine(page, prefix);
  await expect(group(page, 'queued')).toContainText('1 งาน');
  await expect.poll(() => targets.size).toBe(4);

  await seedJob(prefix, 1, job.title, { status: 'in_progress', assignee_id: GM_ID, assignee_label: 'คุณจีเอ็ม ทดสอบ', last_updated_at: new Date() });
  await expect(group(page, 'in_progress').locator(`[data-request="${job.id}"]`)).toContainText('คุณจีเอ็ม ทดสอบ');
  await expect(group(page, 'queued')).toContainText('0 งาน');
  await seedJob(prefix, 1, job.title, { status: 'cancelled', cancelled_at: new Date(), last_updated_at: new Date() });
  await expect(group(page, 'cancelled')).toContainText('1 งาน');

  await page.getByRole('link', { name: 'ติดต่อ GM' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'ติดต่อทีม GM' })).toBeVisible();
  await expect.poll(() => targets.size).toBe(0);
  await toBoard();
  await expect.poll(() => targets.size).toBe(4);
});

test('the connection drops: the last data stays with its time, and it goes on by itself', async ({ context, page }) => {
  test.skip(!['mobile-390x844', 'laptop-1366x768'].includes(test.info().project.name), 'not a layout test: one phone and one laptop');
  const prefix = prefixFor('OFF');
  const job = await seedJob(prefix, 1, 'งานตอนออฟไลน์');
  await signInToShell(page, 'gm');
  await page.goto('/board');
  await onlyMine(page, prefix);
  await expect(card(page, job)).toBeVisible();
  // The browser says so as well: a test machine without a network never sends the event by itself.
  const tell = (event: 'offline' | 'online') => page.evaluate((name) => window.dispatchEvent(new Event(name)), event);
  await context.setOffline(true);
  await tell('offline');
  await expect(page.getByText(/การเชื่อมต่อขาดหาย ข้อมูลที่เห็นเป็นของ .* น\./)).toBeVisible({ timeout: 20_000 });
  await expect(card(page, job)).toBeVisible();
  await context.setOffline(false);
  await tell('online');
  await expect(page.getByText(/การเชื่อมต่อขาดหาย/)).toHaveCount(0, { timeout: 20_000 });
  problems = problems.filter((text) => !/ERR_INTERNET_DISCONNECTED|ERR_BLOCKED_BY_CLIENT/.test(text));
});

test('every closed and cancelled job: 50 at a time, as of a time, not live; only for the GM team', async ({ page }) => {
  const prefix = prefixFor('HIS');
  const old = await seedJob(prefix, 1, 'งานที่ปิดเดือนก่อน', { status: 'completed', completed_at: ago(33 * DAY), closed_at: ago(30 * DAY) });
  const paging = test.info().project.name === 'desktop-1440x900';
  if (paging) await seedJobs(Array.from({ length: 53 }, (_, index) => 100 + index).map((serial) => [prefix, serial, `งานยกเลิกเก่า ${serial}`, { status: 'cancelled', cancelled_at: ago(60 * DAY + serial * HOUR) }]));
  await signInToShell(page, 'gm');
  // From here on: the home page, where the sign-in ends, listens to the board too (U08).
  const targets = boardTargets(page);
  await page.goto('/board/history?status=completed');
  await expect(page.getByRole('heading', { level: 1, name: 'งานที่ปิดแล้ว' })).toBeVisible();
  await expect(page.getByText(/^ข้อมูล ณ .* น\.$/)).toBeVisible();
  await expect(card(page, old)).toContainText('ปิดเมื่อ');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
  // One read: its target is closed just after the answer. A live listener would stay open.
  await expect.poll(() => targets.size).toBe(0);
  await page.getByRole('link', { name: 'งานที่ยกเลิก' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'งานที่ยกเลิก' })).toBeVisible();
  await expect(card(page, old)).toHaveCount(0);
  if (paging) {
    await expect(cards(page)).toHaveCount(50);
    await page.getByRole('button', { name: 'โหลดงานเก่ากว่านี้' }).click();
    await expect(page.locator(`[data-request^="req-${prefix.toLowerCase()}"]`)).toHaveCount(53);
    await expect(page.getByRole('button', { name: 'โหลดงานเก่ากว่านี้' })).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'กลับไปงานของทีม' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'งานของทีม' })).toBeVisible();

  await logout(page);
  await expect(page).toHaveURL(/\/login$/);
  targets.clear();
  await signInToShell(page, 'viewer', '/board/history?status=completed');
  await expect(page.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' })).toBeVisible();
  await page.goto('/board');
  await expect(page.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' })).toBeVisible();
  expect(targets.size).toBe(0);
});

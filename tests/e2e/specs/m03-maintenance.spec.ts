// M03 (D-TP-15, D-TP-57) — the maintenance page. GM: jobs by topic and place, numbers that are the list's,
// commands and live changes. Everyone else: `viewer_jobs` and a number, nothing more. The four projects share
// one emulator with the other specs: each finds its GM jobs by a person of its own. With
// M03_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/M03.webp.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { DAY, HOUR, ago, card, cards, seedJob, type Job } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, isMobileWidth, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, writeDocument, type FixtureData } from '../support/emulator';

const OUT = process.env.M03_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(45_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const topic = (page: Page, key: string) => page.locator(`[data-testid="maintenance-topic"][data-topic="${key}"]`);
const place = (page: Page, topicKey: string, key: string) => topic(page, topicKey).locator(`[data-testid="maintenance-place"][data-place="${key}"]`);
const tile = (page: Page, name: string) => page.getByRole('group', { name: 'สรุปและเลือกดู' }).getByRole('button', { name: new RegExp(`^${name}`) });

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-gm=GM: by topic and place', '02-over=GM: only over SLA', '03-viewer=viewer'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}

async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}

async function filterBy(page: Page, field: string, choice: string): Promise<void> {
  await page.getByRole('button', { name: 'ตัวกรอง', exact: false }).first().click();
  const sheet = page.getByRole('dialog', { name: 'ตัวกรองงาน' });
  // A label's text starts with its name; its choices follow.
  await sheet.locator('label').filter({ hasText: new RegExp(`^${field.replaceAll(/[()]/g, '\\$&')}`) }).locator('select').selectOption({ label: choice });
  await sheet.getByRole('button', { name: 'แสดงผล' }).click();
}

test('GM: by topic then place; each number lists exactly its jobs; filters change both', async ({ page }, testInfo) => {
  const prefix = `MT${testInfo.project.name.replace(/\D/g, '')}`;
  const who = { assignee_id: `m03.${prefix.toLowerCase()}@tdfb.co`, assignee_label: `คุณซ่อม ${prefix.slice(2)}` };
  const repair = { topic: 'asset_maintenance', ...who };
  const make = (serial: number, title: string, over: FixtureData) => seedJob(prefix, serial, title, over);
  const air = await make(1, 'ซ่อมแอร์ห้องประชุม', { ...repair, priority: 'very_urgent', location_id: 'loc-fac17', status: 'in_progress', created_at: ago(5 * DAY), sla: { clock: 'running', near_at: ago(3 * DAY), due_at: ago(2 * DAY), overdue_at: ago(2 * DAY) } });
  await make(2, 'เปลี่ยนหลอดไฟทางเดินชั้น 2', { ...repair, location_id: 'loc-wh300', sla: { clock: 'running', near_at: ago(HOUR), due_at: new Date(Date.now() + DAY), overdue_at: new Date(Date.now() + DAY) } });
  await make(3, 'ซ่อมประตูโหลดสินค้า', { ...repair, priority: 'urgent', location_id: 'loc-wh300', status: 'on_hold', hold_started_at: ago(DAY), sla: { clock: 'paused', sla_breached_at: ago(3 * DAY) } });
  await make(4, 'ตรวจปั๊มน้ำ', { ...repair, status: 'waiting', waiting_on_label: 'ช่างปั๊ม', waiting_since: ago(DAY) });
  const secret = await make(5, 'ติดตั้งกล้องห้องเก็บเอกสาร', { ...who, topic: 'asset_it', location_id: 'loc-office195', is_confidential: true });
  await make(6, 'งานอาคารที่ยังไม่มีหัวข้อ', who);
  const finished = await make(7, 'เปลี่ยนก๊อกน้ำ', { ...repair, status: 'completed', completed_at: ago(HOUR), sla: { clock: 'stopped' } });
  await make(8, 'จัดซื้อกระดาษ', { ...who, category: 'purchasing_bills' });

  await signInToShell(page, 'gm', '/maintenance');
  await expect(card(page, air)).toBeVisible({ timeout: 15_000 });
  await filterBy(page, 'ผู้รับผิดชอบ (PIC)', who.assignee_label);
  await expect(cards(page)).toHaveCount(6);
  await expect(topic(page, 'asset_maintenance').locator('summary')).toContainText('4 งาน · เกิน SLA 2 · ใกล้ครบ 1 · พัก 1');
  await expect(place(page, 'asset_maintenance', 'loc-wh300')).toContainText('2 งาน · เกิน SLA 1 · ใกล้ครบ 1 · พัก 1');
  await expect(place(page, 'asset_maintenance', 'none')).toContainText('ส่วนกลาง');
  await expect(topic(page, 'none')).toContainText('ยังไม่ระบุหัวข้อ');
  await expect(card(page, secret)).toContainText('ลับ');
  await expect(card(page, air)).toContainText('เกินตั้งแต่');
  await expect(card(page, air)).toContainText(/\d+ วันทำการ/);
  await expect(page.locator('main')).not.toContainText('จัดซื้อกระดาษ');
  await expect(page.getByRole('table')).toHaveCount((page.viewportSize()?.width ?? 0) >= 1280 ? 3 : 0);
  await expectLayout(page);
  await shot(page, testInfo, '01-gm');

  for (const [name, count] of [['เกิน SLA', 2], ['ใกล้ครบ SLA', 1], ['พักไว้', 1], ['งานเปิด', 6]] as const) {
    await expect(tile(page, name)).toContainText(String(count));
    await tile(page, name).click();
    await expect(tile(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(count);
    if (name === 'เกิน SLA') await shot(page, testInfo, '02-over');
  }
  await filterBy(page, 'สถานที่', 'WH300');
  await expect(cards(page)).toHaveCount(2);
  await expect(tile(page, 'งานเปิด')).toContainText('2');
  await expect(tile(page, 'เกิน SLA')).toContainText('1');
  // Coming back from a job finds the filter as it was.
  await cards(page).first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/requests\//);
  // Only the board's side of these jobs was written: the API knows no such job (U06).
  await expect(page.getByRole('heading', { level: 1, name: 'เปิดงานนี้ไม่ได้' })).toBeVisible();
  expect(problems.splice(0)).toEqual([expect.stringContaining('404')]);
  await page.goBack();
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole('button', { name: /เอาตัวกรอง สถานที่/ }).click();
  await filterBy(page, 'สถานะ', 'เสร็จแล้ว');
  await expect(cards(page)).toHaveCount(1);
  await expect(card(page, finished)).toContainText('ทำทันกำหนด');
  await filterBy(page, 'สถานะ', 'ยกเลิก');
  await expect(page.getByText('ไม่พบงานที่ตรงกับตัวกรอง')).toBeVisible();
  if (!isMobileWidth(page)) {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole('button', { name: /เอาตัวกรอง สถานะ/ }).click();
    await expect(cards(page)).toHaveCount(6);
    await expect(page.getByRole('table')).toHaveCount(0);
    await expectLayout(page);
  }
});

test('GM: a command from this page is saved and shown, live', async ({ page }) => {
  await signInToShell(page, 'gm', '/maintenance');
  const gm = await actor(page);
  const job: Job = await gm.gmTask(`ซ่อมไฟ ${test.info().project.name}`, { topic: 'asset_maintenance' });
  await expect(card(page, job)).toContainText('รอรับงาน', { timeout: 15_000 });
  await card(page, job).getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
  await page.getByRole('menuitem', { name: 'รับงาน', exact: true }).click();
  await expect(card(page, job)).toContainText('กำลังดำเนินการ');
  await expect(page.getByTestId('toast')).toContainText(`รับงาน ${job.number} แล้ว`);
  await expect(place(page, 'asset_maintenance', 'none').locator(`[data-request="${job.id}"]`)).toBeVisible();
});

const PUBLIC: readonly (readonly [string, FixtureData])[] = [
  ['ซ่อมแอร์ห้องประชุม', { topic: 'asset_maintenance', location_id: 'loc-fac17', status: 'in_progress' }],
  ['เปลี่ยนหลอดไฟทางเดินชั้น 2', { topic: 'asset_maintenance', location_id: 'loc-wh300', status: 'queued' }],
  ['ติดตั้งจุด Wi-Fi โกดัง', { topic: 'asset_it', location_id: 'loc-wh300', status: 'waiting' }],
  ['ทำความสะอาดถังน้ำ', { topic: 'asset_cleaning', status: 'on_hold' }],
];

for (const key of ['viewer', 'requester'] as const) {
  test(`${key}: open jobs by place from viewer_jobs only, the rest as a number, no PIC, no command, no link`, async ({ page }, testInfo) => {
    for (const [index, [title, over]] of PUBLIC.entries()) {
      const id = `req-m03-public-${index}`;
      // The same documents from every project.
      await writeDocument(emulatorTarget(), 'viewer_jobs', id, { request_id: id, request_number: `GM-7${index}`, summary_title: title, category: 'assets_facilities', priority: 'normal', is_assigned: true, assignee_label: 'คุณเจ้าของงาน', created_at: ago((index + 1) * DAY), last_updated_at: ago(HOUR), ...over });
    }
    const hidden = await seedJob(`MV${testInfo.project.name.replace(/\D/g, '')}`, 1, 'ต่อสัญญาเช่าโกดัง', { topic: 'asset_lease' });
    const asked: string[] = [];
    page.on('request', (request) => {
      if (/gm_request_summaries|\/api\/gm\//.test(`${request.url()} ${decodeURIComponent((request.postData() ?? '').replaceAll('+', ' ').replaceAll(/%(?![0-9a-f]{2})/gi, ''))}`)) asked.push(request.url());
    });
    await signInToShell(page, key, '/maintenance');
    const site = page.locator('[data-testid="viewer-place"][data-place="loc-wh300"]');
    await expect(site.getByRole('heading')).toContainText('WH300');
    await expect(site).toContainText('ติดตั้งจุด Wi-Fi โกดัง');
    await expect(site).toContainText('เปิดเมื่อ');
    await expect(page.locator('[data-testid="viewer-place"][data-place="none"]')).toContainText('ส่วนกลาง');
    await expect(page.getByTestId('viewer-others')).toContainText(/อีก \d+ งาน ซึ่งแสดงเฉพาะจำนวน/);
    const main = page.getByTestId('page');
    await expect(main).not.toContainText(hidden.title);
    await expect(main).not.toContainText('คุณเจ้าของงาน');
    await expect(main).not.toContainText('SLA');
    await expect(main.locator('a[href^="/requests"]')).toHaveCount(0);
    await expect(main.getByRole('button')).toHaveText(['รีเฟรช']);
    expect(asked).toEqual([]);
    await expectLayout(page);
    if (key === 'viewer') await shot(page, testInfo, '03-viewer');
  });
}

test('viewer: when the jobs cannot be read the page says so and keeps what it had', async ({ page }) => {
  await signInToShell(page, 'viewer', '/maintenance');
  await expect(page.getByText(/^ข้อมูล ณ /)).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'รีเฟรช' }).click();
  await expect(page.getByRole('alert')).toContainText('โหลดข้อมูลไม่สำเร็จ', { timeout: 30_000 });
  await expect(page.getByText(/^ข้อมูล ณ /)).toBeVisible();
  await page.context().setOffline(false);
  // Firestore takes a moment to notice that the line is back.
  await expect(async () => {
    await page.getByRole('button', { name: 'รีเฟรช' }).click();
    await expect(page.getByRole('button', { name: 'รีเฟรช' })).toBeEnabled({ timeout: 12_000 });
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 30_000 });
  // Being offline is what this test asked for.
  problems = problems.filter((line) => !/ERR_INTERNET_DISCONNECTED|ERR_BLOCKED_BY_CLIENT|Could not reach Cloud Firestore/.test(line));
});

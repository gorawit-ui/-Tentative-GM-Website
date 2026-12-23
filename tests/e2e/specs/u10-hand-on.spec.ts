// U10 (D-TP-52/54/59) — “จ่ายงาน” from the card: the main owner stays and a second GM has the job too, both see
// it in “ของฉัน”, either of them finishes the whole of it, and “โอนงาน” replaces the main owner. Against the
// real API on the emulators; people and jobs are made up. With U10_SCREENSHOTS_DIR set it also takes the
// pictures of docs/screenshots/U10.webp.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { card, searchBox, type Job } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument } from '../support/emulator';

const OUT = process.env.U10_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(60_000);

const GM = 'a09.gm@tdfb.co';
const ADMIN = 'a09.admin@tdfb.co';
const GM_NAME = 'คุณจีเอ็ม ทดสอบ';
const ADMIN_NAME = 'คุณแอดมิน ทดสอบ';
let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems.filter((problem) => !/Failed to load resource/.test(problem))).toEqual([]));

const LABELS = ['01-hand-on=hand on (default)', '02-two=two people on the card', '03-change=change or take out', '04-transfer=transfer', '05-finish=one finishes it for both', '06-person=by person'];
async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), LABELS.join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function choose(page: Page, job: Job, command: string): Promise<void> {
  await card(page, job).first().getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
  await page.getByRole('menuitem', { name: command, exact: true }).click();
}
const sheet = (page: Page) => page.getByRole('dialog', { name: 'มอบหมายงาน' });
const toast = (page: Page) => page.getByTestId('toast');
const mine = (page: Page) => page.getByRole('button', { name: /^ของฉัน \d/ });
const summary = (job: Job) => readDocument(emulatorTarget(), 'gm_request_summaries', job.id);
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
async function boardOf(page: Page, who: 'gm' | 'admin', title: string) {
  await signInToShell(page, who, '/board');
  await expect(page.getByTestId('open-count')).toHaveText(/\d+\+? งานเปิด/, { timeout: 15_000 });
  await searchBox(page).fill(title);
  return actor(page);
}
/** A job in progress whose main owner is the GM who is looking. */
async function started(page: Page, title: string) {
  const gm = await boardOf(page, 'gm', title);
  const job = await gm.gmTask(title);
  await gm.send('accept_request', { request_id: job.id, expected_revision: 1, take_over: true });
  await expect(card(page, job)).toContainText(GM_NAME);
  return { gm, job };
}
async function asAdmin(browser: Browser, page: Page, title: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize() });
  await keepLocal(context);
  const other = await context.newPage();
  await boardOf(other, 'admin', title);
  return other;
}

test('hand on: both people have the job in “ของฉัน”, and the second one finishes it for both', async ({ page, browser }, testInfo) => {
  const title = `เปลี่ยนหลอดไฟโกดัง ${testInfo.project.name}`;
  const { job } = await started(page, title);
  const admin = await asAdmin(browser, page, title);
  await mine(admin).click();
  await expect(card(admin, job)).toHaveCount(0);

  await choose(page, job, 'มอบหมาย');
  const form = sheet(page);
  await expect(form.getByRole('radio', { name: 'จ่ายงาน' })).toBeChecked();
  await expect(form).toContainText(`${GM_NAME} ยังเป็นเจ้าของหลัก`);
  await expect(form.getByRole('button', { name: new RegExp(`${GM_NAME} \\(ฉัน\\)`) })).toBeDisabled();
  await expect(form.getByRole('button', { name: new RegExp(ADMIN_NAME) })).toBeEnabled();
  await expect(form).not.toContainText('@');
  await expectLayout(page);
  await shot(page, testInfo, '01-hand-on');
  await form.getByRole('button', { name: new RegExp(ADMIN_NAME) }).click();
  await expect(toast(page)).toContainText(`จ่ายงาน ${job.number} ให้ ${ADMIN_NAME} ทำต่อแล้ว`);
  for (const name of [GM_NAME, ADMIN_NAME]) await expect(card(page, job)).toContainText(name);
  expect(await summary(job)).toMatchObject({ status: 'in_progress', assignee_id: GM, handler_id: ADMIN });
  await mine(page).click();
  await expect(card(page, job)).toBeVisible();
  await expectLayout(page);
  await toast(page).getByRole('button').click();
  await shot(page, testInfo, '02-two');

  // The second person sees it at once in their own list and finishes it.
  await expect(card(admin, job)).toBeVisible();
  await choose(admin, job, 'เสร็จ');
  const done = admin.getByRole('dialog', { name: 'งานเสร็จแล้ว' });
  await expect(done).toContainText('บันทึกครั้งเดียวจบทั้งงาน');
  await done.getByLabel('ผลที่ทำ').fill('เปลี่ยนหลอดครบทุกดวงแล้ว');
  await shot(admin, testInfo, '05-finish');
  await done.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(toast(admin)).toContainText(`ปิดงาน ${job.number} แล้ว`);
  await expect(page.locator(`[data-testid="board-group"][data-group="in_progress"] [data-request="${job.id}"]`)).toHaveCount(0);
  expect(await summary(job)).toMatchObject({ status: 'completed', assignee_id: GM, handler_id: ADMIN });
  await admin.context().close();
});

test('change or take out the second person, and transfer to them', async ({ page }, testInfo) => {
  const title = `ตรวจถังดับเพลิง ${testInfo.project.name}`;
  const { gm, job } = await started(page, title);
  await gm.send('delegate_request', { request_id: job.id, expected_revision: 2, handler_id: ADMIN });
  await expect(card(page, job)).toContainText(ADMIN_NAME);

  await choose(page, job, 'มอบหมาย');
  const form = sheet(page);
  await expect(form.getByRole('button', { name: new RegExp(`${ADMIN_NAME}.*รับงานต่ออยู่แล้ว`) })).toBeDisabled();
  await expectLayout(page);
  await shot(page, testInfo, '03-change');
  await form.getByRole('button', { name: `ให้ ${GM_NAME} ทำคนเดียว` }).click();
  await expect(toast(page)).toContainText(`งาน ${job.number} เหลือ ${GM_NAME} คนเดียวแล้ว`);
  await expect(card(page, job)).not.toContainText(ADMIN_NAME);
  expect(await summary(job)).not.toHaveProperty('handler_id');

  await gm.send('delegate_request', { request_id: job.id, expected_revision: 4, handler_id: ADMIN });
  await expect(card(page, job)).toContainText(ADMIN_NAME);
  await choose(page, job, 'มอบหมาย');
  await form.getByRole('radio', { name: 'โอนงาน' }).check();
  await expect(form).toContainText(`คนที่เลือกเป็นเจ้าของหลักแทน ${GM_NAME}`);
  await expectLayout(page);
  await shot(page, testInfo, '04-transfer');
  await form.getByRole('button', { name: new RegExp(ADMIN_NAME) }).click();
  await expect(toast(page)).toContainText(`โอนงาน ${job.number} ให้ ${ADMIN_NAME} แล้ว`);
  await expect(card(page, job)).not.toContainText(GM_NAME);
  const after = await summary(job);
  expect(after).toMatchObject({ assignee_id: ADMIN });
  expect(after).not.toHaveProperty('handler_id');
});

test('by person: the job is in both people’s groups, and in one when only one is asked for', async ({ page }, testInfo) => {
  const title = `จัดห้องประชุมใหญ่ ${testInfo.project.name}`;
  const { gm, job } = await started(page, title);
  await gm.send('delegate_request', { request_id: job.id, expected_revision: 2, handler_id: ADMIN });
  await expect(card(page, job)).toContainText(ADMIN_NAME);
  await page.getByRole('button', { name: /^ตาม(ผู้รับผิดชอบ|คน)$/ }).click();
  const heads = page.locator('[data-testid="board-group"]').filter({ has: card(page, job) });
  await expect(heads).toHaveCount(2);
  await expectLayout(page);
  await shot(page, testInfo, '06-person');
  await mine(page).click();
  await expect(heads).toHaveCount(1);
  await expect(heads).toHaveAttribute('data-group', GM);
});

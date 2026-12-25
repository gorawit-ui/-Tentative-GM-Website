// U06 (A16, A17, D-TP-62) — the page of one job: every command of a GM and the way back from a wrong one, what the
// requester, the waited party and a stranger get, comments, “มีอัปเดตใหม่” and the place on the board, access taken away
// while the page is open, and a comment that was not saved.
// With U06_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/U06.webp.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';
import { card, searchBox, seedJobs, type Job } from '../support/board';
import { actor, type Actor } from '../support/commands';
import { account, horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors, type AccountKey } from '../support/app';
import { emulatorTarget, readDocument } from '../support/emulator';

const OUT = process.env.U06_SCREENSHOTS_DIR;
const ORIGIN = 'http://127.0.0.1:5173';
const look = { baseURL: ORIGIN, ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) };
const REQUESTER = 'a09.requester@tdfb.co';
const VIEWER = 'a09.viewer@tdfb.co';
test.use(look);
test.setTimeout(60_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

async function shot(page: Page, testInfo: TestInfo, name: string, whole = false): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-gm=GM, in progress', '02-waiting=GM, waiting', '03-cancel=before cancelling', '04-reopened=opened again', '05-confirm=requester', '06-answer=waited party', '07-summary=everyone else', '08-none=no permission', '09-update=new on the board'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  if (whole) await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
  // The whole page too, next to the sheet's pictures.
  if (!whole) return;
  mkdirSync(join(`${OUT}-whole`, testInfo.project.name), { recursive: true });
  await page.screenshot({ path: join(`${OUT}-whole`, testInfo.project.name, `${name}.png`), animations: 'disabled', fullPage: true });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
/** A title no other test has; plain for the pictures (one project at a time). */
const named = (what: string, { project }: TestInfo) => (OUT === undefined ? `${what} ${project.name}-${randomUUID().slice(0, 4)}` : what);
const stored = async (job: Job) => (await readDocument(emulatorTarget(), 'requests', job.id)) as Record<string, unknown>;
const act = async (who: Actor, job: Job, type: string, payload: Record<string, unknown> = {}) => who.send(type, { request_id: job.id, expected_revision: (await stored(job)).revision, ...payload });
const pathOf = (job: Job) => `/requests/${job.id}`;
const part = (page: Page, id: string) => page.getByTestId(`job-${id}`);
const events = (page: Page) => page.getByTestId('job-event');
const command = (page: Page, name: string) => part(page, 'actions').getByRole('button', { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const status = (page: Page) => page.getByTestId('job-badges');
/** It lies over the bottom of a small screen for five seconds. */
const closeToast = (page: Page) => page.getByRole('button', { name: 'ปิดข้อความ' }).click();
async function say(where: Locator, text: string): Promise<void> {
  await where.getByLabel('เขียนคอมเมนต์').fill(text);
  await where.getByRole('button', { name: 'ส่งคอมเมนต์' }).click();
}
/** Someone else on their own device. */
async function another(browser: Browser, testInfo: TestInfo, key: AccountKey, path: string): Promise<{ readonly page: Page; readonly close: () => Promise<void> }> {
  const context = await browser.newContext({ ...look, viewport: testInfo.project.use.viewport ?? null });
  await keepLocal(context);
  const page = await context.newPage();
  await signInToShell(page, key, path);
  return { page, close: () => context.close() };
}

test('GM: from the board to the job, “ประสานงานแล้ว”, waiting, a reminder, another party, back to work, done, open again', async ({ page }, testInfo) => {
  const title = named('ขอใบเสนอราคาเครื่องพิมพ์', testInfo);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(title, { description: 'เครื่องเดิมหมดสัญญาสิ้นเดือน', topic: 'asset_it', location_id: 'loc-fac16' });
  await act(gm, job, 'accept_request', { take_over: true });
  await searchBox(page).fill(title);
  await card(page, job).getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(pathOf(job));
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeFocused();
  await expect(part(page, 'details')).toContainText('เครื่องเดิมหมดสัญญาสิ้นเดือน');
  await expect(part(page, 'details')).toContainText('FAC16');
  await expect(status(page)).toContainText('กำลังดำเนินการ');
  await expect(status(page)).toContainText('#IT & อุปกรณ์');
  await expect(events(page).last()).toContainText('เปิดงาน');
  await expect(page.locator('main')).not.toContainText('@tdfb.co');

  await command(page, 'ประสานงานแล้ว').click();
  const coordinate = dialog(page, 'ประสานงานแล้ว');
  await expect(coordinate.getByRole('textbox')).toBeFocused();
  await coordinate.getByRole('button', { name: 'บันทึกว่าประสานงานแล้ว' }).click();
  await expect(coordinate.getByRole('textbox')).toHaveAccessibleDescription(/ระบุว่าประสานกับใคร/);
  await coordinate.getByRole('textbox').fill('นัดผู้ขายวันศุกร์');
  await coordinate.getByRole('button', { name: 'บันทึกว่าประสานงานแล้ว' }).click();
  await expect(coordinate).toHaveCount(0);
  await expect(events(page).first()).toContainText('ประสานงานแล้ว');
  await expect(events(page).first()).toContainText('นัดผู้ขายวันศุกร์');
  await expect(events(page).first()).toContainText('เห็นเฉพาะทีม GM');
  await expect(command(page, 'ประสานงานแล้ว')).toHaveCount(0);
  await closeToast(page);
  await expectLayout(page);
  await shot(page, testInfo, '01-gm', true);

  await command(page, 'รอผู้อื่น').click();
  const wait = dialog(page, 'รอผู้อื่น');
  await wait.getByRole('radio', { name: 'พนักงาน' }).check();
  await wait.getByRole('searchbox').fill('ผู้ขอ');
  await wait.getByRole('button', { name: /คุณผู้ขอ ทดสอบ/ }).click();
  await wait.getByLabel(/หมายเหตุ/).fill('ขอรุ่นเครื่องเดิม');
  await expect(wait).toContainText('จะแจ้ง: คุณผู้ขอ ทดสอบ');
  await wait.getByRole('button', { name: 'บันทึกว่ารอ' }).click();
  await expect(status(page)).toContainText('รอผู้อื่น');
  await expect(page.getByTestId('job-wait')).toContainText('รอ คุณผู้ขอ ทดสอบ');
  await expect(page.getByTestId('job-wait')).toContainText('ขอรุ่นเครื่องเดิม');
  // Nothing is sent in this environment: the page says what the outbox says.
  await expect(page.getByRole('list', { name: 'ผลการแจ้งทาง Slack' })).toContainText('แจ้ง คุณผู้ขอ ทดสอบ: กำลังส่ง');
  await expect(part(page, 'related')).toContainText('คุณผู้ขอ ทดสอบ');
  await closeToast(page);
  await expectLayout(page);
  await shot(page, testInfo, '02-waiting', true);

  await command(page, 'ส่งเตือนอีกครั้ง').click();
  await expect(page.getByTestId('toast')).toContainText(/ส่งเตือน/);
  await expect(events(page).first()).toContainText('ติดตามฝ่ายที่รอแล้ว');
  await command(page, 'เปลี่ยนฝ่ายที่รอ').click();
  const change = dialog(page, 'เปลี่ยนฝ่ายที่รอ');
  await expect(change).toContainText('ตอนนี้รอ คุณผู้ขอ ทดสอบ');
  await change.getByRole('radio', { name: 'ผู้รับเหมา' }).check();
  await change.getByLabel('ชื่อผู้รับเหมา').fill('ร้านเครื่องพิมพ์สมมติ');
  await change.getByLabel(/หมายเหตุ/).fill('ได้รุ่นแล้ว รอราคา');
  await change.getByRole('button', { name: 'บันทึกว่ารอ' }).click();
  await expect(page.getByTestId('job-wait')).toHaveCount(2);
  await expect(page.getByTestId('job-wait').first()).toContainText('รอ ร้านเครื่องพิมพ์สมมติ');
  await expect(page.getByTestId('job-wait').last()).toContainText('เคยรอ คุณผู้ขอ ทดสอบ');
  // Nobody of ours was told: there is nobody to remind.
  await expect(command(page, 'ส่งเตือนอีกครั้ง')).toHaveCount(0);

  await command(page, 'กลับมาทำ').click();
  await expect(command(page, 'เสร็จแล้ว')).toBeVisible();
  await command(page, 'เสร็จแล้ว').click();
  await dialog(page, 'งานเสร็จแล้ว').getByLabel('ผลที่ทำ').fill('ได้ใบเสนอราคาแล้ว');
  await dialog(page, 'งานเสร็จแล้ว').getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(status(page)).toContainText('เสร็จแล้ว');
  await expect(part(page, 'history')).toContainText('ได้ใบเสนอราคาแล้ว');
  expect(await stored(job)).toMatchObject({ status: 'completed' });

  await command(page, 'เปิดงานกลับ').click();
  await dialog(page, 'เปิดงานกลับ').getByLabel('เหตุผลที่เปิดกลับ').fill('ราคายังไม่รวมค่าขนส่ง');
  await dialog(page, 'เปิดงานกลับ').getByRole('button', { name: 'เปิดงานกลับ' }).click();
  await expect(status(page)).toContainText('กำลังดำเนินการ');
  expect(await stored(job)).toMatchObject({ status: 'in_progress' });
});

test('cancelling needs a reason, says so, and can be undone; holding with a reason only GM read', async ({ page }, testInfo) => {
  const title = named('จองห้องประชุมใหญ่', testInfo);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(title);
  await page.goto(pathOf(job));

  await command(page, 'พักไว้ (Hold)').click();
  await dialog(page, 'พักงาน').getByRole('textbox').fill('รอวันจัดงานใหม่');
  await dialog(page, 'พักงาน').getByRole('button', { name: 'พักงาน' }).click();
  await expect(status(page)).toContainText('พักไว้');
  await expect(events(page).first()).toContainText('รอวันจัดงานใหม่');
  await expect(events(page).first()).toContainText('ข้อความนี้เห็นเฉพาะทีม GM');
  await expect(page.getByTestId('job-hold')).toContainText('ถึงตอนนี้');
  await command(page, 'ทำต่อ').click();
  await expect(status(page)).toContainText('รอรับงาน');
  if (OUT !== undefined) await closeToast(page);

  await command(page, 'ยกเลิกงาน').click();
  const cancel = dialog(page, 'ยกเลิกงาน');
  await cancel.getByRole('button', { name: 'ยืนยันยกเลิกงาน' }).click();
  await expect(cancel.getByLabel('เหตุผลที่ยกเลิก')).toBeFocused();
  await expect(cancel.getByLabel('เหตุผลที่ยกเลิก')).toHaveAccessibleDescription(/ระบุเหตุผลที่ยกเลิก/);
  expect(await stored(job)).toMatchObject({ status: 'queued' });
  await expectLayout(page);
  await cancel.getByLabel('เหตุผลที่ยกเลิก').fill('เปิดงานซ้ำ');
  await shot(page, testInfo, '03-cancel');
  await cancel.getByRole('button', { name: 'ยืนยันยกเลิกงาน' }).click();
  await expect(status(page)).toContainText('ยกเลิก');
  await expect(part(page, 'actions').getByRole('button')).toHaveText(['เปิดงานกลับ']);
  expect(await stored(job)).toMatchObject({ status: 'cancelled' });

  await command(page, 'เปิดงานกลับ').click();
  const reopen = dialog(page, 'เปิดงานกลับ');
  await expect(reopen).toContainText('งานกลับไปรอรับงาน');
  await reopen.getByLabel('เหตุผลที่เปิดกลับ').fill('ยกเลิกผิดงาน');
  await reopen.getByRole('button', { name: 'เปิดงานกลับ' }).click();
  await expect(status(page)).toContainText('รอรับงาน');
  await expect(events(page).nth(0)).toContainText('ยกเลิกผิดงาน');
  await expect(events(page).nth(1)).toContainText('เปิดงานซ้ำ');
  expect(await stored(job)).toMatchObject({ status: 'queued' });
  await closeToast(page);
  await expectLayout(page);
  await shot(page, testInfo, '04-reopened', true);
});

test('topic and priority: another GM was first — what it is now is said, then saved on top', async ({ page }, testInfo) => {
  const title = named('ต่อสัญญาอินเทอร์เน็ต', testInfo);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(title);
  await page.goto(pathOf(job));
  await command(page, 'เปลี่ยนหัวข้อ / Priority').click();
  const labels = dialog(page, 'เปลี่ยนหัวข้อ / Priority');
  await labels.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(labels).toContainText('เหมือนเดิมอยู่แล้ว');
  await labels.getByLabel('หัวข้อ').selectOption({ label: '#IT & อุปกรณ์' });
  await labels.getByLabel('Priority').selectOption({ label: 'P2 · 3 days' });
  await act(gm, job, 'set_request_labels', { priority: 'important' });
  await labels.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(labels.getByTestId('not-saved')).toContainText('มีคนเปลี่ยนก่อนคุณ');
  await expect(labels).toContainText('ตอนนี้: ไม่ระบุหัวข้อ · P3 · 5 days');
  await expectLayout(page);
  await labels.getByRole('button', { name: 'บันทึกอีกครั้ง' }).click();
  await expect(labels).toHaveCount(0);
  await expect(status(page)).toContainText('P2 · 3 days');
  await expect(events(page).first()).toContainText('เปลี่ยนหัวข้อ ไม่ระบุ เป็น #IT & อุปกรณ์ และ Priority P3 · 5 days เป็น P2 · 3 days');
  // The refused save, as the browser logs it.
  expect(problems.splice(0)).toEqual([expect.stringContaining('409')]);
});

test('the requester: comments, is asked whether it is good, says no, then yes; the GM sees that there is something new', async ({ page, browser }, testInfo) => {
  const title = named('หนังสือรับรองการทำงาน', testInfo);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.forRequester(title, REQUESTER);
  await act(gm, job, 'accept_request', { take_over: true });
  await act(gm, job, 'hold_request', { reason: 'ความลับของทีมจีเอ็ม' });
  await act(gm, job, 'release_hold');

  const asker = await another(browser, testInfo, 'requester', pathOf(job));
  const theirs = asker.page;
  await expect(theirs.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(part(theirs, 'comments')).toContainText('ยังไม่มีคอมเมนต์');
  await expect(part(theirs, 'actions')).toHaveCount(0);
  await expect(theirs.locator('main')).not.toContainText(/ความลับของทีมจีเอ็ม|@tdfb\.co|เฉพาะทีม GM/);
  await say(part(theirs, 'comments'), 'ขอภาษาอังกฤษด้วย');
  await expect(theirs.getByTestId('job-comment')).toContainText('ขอภาษาอังกฤษด้วย');
  await expect(part(theirs, 'comments').getByLabel('เขียนคอมเมนต์')).toHaveValue('');
  await expectLayout(theirs);

  // On the GM's board, until this GM has read it.
  await page.goto('/board');
  await searchBox(page).fill(title);
  await expect(card(page, job)).toContainText('มีอัปเดตใหม่');
  await shot(page, testInfo, '09-update');
  await card(page, job).getByRole('link', { name: title }).click();
  await expect(page.getByTestId('job-comment')).toContainText('ขอภาษาอังกฤษด้วย');
  await say(part(page, 'comments'), 'ได้ครับ');
  await expect(page.getByTestId('job-comment')).toHaveCount(2);
  await expect(page.getByTestId('job-comment').first()).toContainText('ทีม GM');
  await page.getByRole('link', { name: 'กลับ' }).click();
  await expect(page).toHaveURL('/board');
  await expect(card(page, job)).toBeVisible();
  await expect(card(page, job)).not.toContainText('มีอัปเดตใหม่');

  await act(gm, job, 'complete_request', { resolution_summary: 'ออกหนังสือให้แล้ว' });
  await theirs.reload();
  const panel = part(theirs, 'confirm');
  await expect(panel).toContainText('ออกหนังสือให้แล้ว');
  await expect(theirs.getByTestId('job-comment')).toHaveCount(2);
  await expectLayout(theirs);
  await shot(theirs, testInfo, '05-confirm', true);
  await panel.getByRole('button', { name: 'ยังไม่เรียบร้อย' }).click();
  await expect(panel.getByRole('textbox')).toBeFocused();
  await panel.getByRole('button', { name: 'ส่งว่ายังไม่เรียบร้อย' }).click();
  await expect(panel).toContainText('บอกว่ายังมีอะไรไม่เรียบร้อย');
  await panel.getByRole('textbox').fill('ชื่อสะกดผิด');
  await panel.getByRole('button', { name: 'ส่งว่ายังไม่เรียบร้อย' }).click();
  await expect(panel).toHaveCount(0);
  await expect(status(theirs)).toContainText('กำลังดำเนินการ');
  await expect(events(theirs).first()).toContainText('ชื่อสะกดผิด');

  await act(gm, job, 'complete_request', { resolution_summary: 'แก้ชื่อแล้ว' });
  await theirs.reload();
  await panel.getByRole('button', { name: 'ยืนยันว่าเรียบร้อย' }).click();
  await expect(panel).toHaveCount(0);
  await expect(events(theirs).first()).toContainText('ยืนยันว่าเรียบร้อย ปิดงานแล้ว');
  expect((await stored(job)).closed_at).toBeDefined();
  await asker.close();
});

test('the waited party answers once; taken off the job while the page is open, nothing of it stays', async ({ page, browser }, testInfo) => {
  const title = named('ตรวจสัญญาผู้ให้บริการ', testInfo);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(title, { sensitivity_subject: 'contract' });
  await act(gm, job, 'accept_request', { take_over: true });
  await act(gm, job, 'enter_waiting', { waiting_on: { kind: 'person', person_id: VIEWER }, notify: true, confirm_confidential_grant: true, note: 'ช่วยดูข้อ 7' });

  const party = await another(browser, testInfo, 'viewer', pathOf(job));
  const theirs = party.page;
  const panel = part(theirs, 'answer');
  await expect(panel).toContainText('ช่วยดูข้อ 7');
  await expect(status(theirs)).toContainText('ลับ');
  await expectLayout(theirs);
  await shot(theirs, testInfo, '06-answer', true);
  await panel.getByLabel(/ข้อความถึง GM/).fill('ข้อ 7 ใช้ได้');
  await panel.getByRole('button', { name: 'ฝั่งฉันเรียบร้อยแล้ว' }).click();
  await expect(panel).toHaveCount(0);
  await expect(theirs.getByTestId('job-wait')).toContainText('ข้อ 7 ใช้ได้');
  // The GM decides what comes next.
  await page.goto(pathOf(job));
  await expect(page.getByRole('list', { name: 'สถานะตอนนี้' })).toContainText('ฝ่ายที่รอตอบแล้ว');
  await expect(command(page, 'ส่งเตือนอีกครั้ง')).toHaveCount(0);
  await expect(part(page, 'related')).toContainText('อ่านรายละเอียดได้');
  expect(await stored(job)).toMatchObject({ status: 'waiting' });
  await command(page, 'กลับมาทำ').click();
  await expect(status(page)).toContainText('กำลังดำเนินการ');

  await act(gm, job, 'remove_related_person', { person_id: VIEWER });
  await say(part(theirs, 'comments'), 'ยังเห็นอยู่ไหม');
  await expect(theirs.getByTestId('not-saved')).toBeVisible();
  await theirs.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(theirs.getByRole('heading', { level: 1, name: 'เปิดงานนี้ไม่ได้' })).toBeVisible();
  await expect(theirs.locator('body')).not.toContainText(title);
  await expect(theirs.locator('body')).not.toContainText(job.number);
  await party.close();
});

test('everyone else: a summary when the title is for all, else the same words as for no job at all', async ({ page, browser }, testInfo) => {
  const [open, secret] = [named('หลังคารั่วหน้าโกดัง', testInfo), named('สัญญาเช่าฉบับใหม่', testInfo)];
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const shown = await gm.gmTask(open, { topic: 'asset_maintenance', description: 'เฉพาะผู้มีสิทธิ์อ่าน', location_id: 'loc-fac16' });
  const hidden = await gm.gmTask(secret, { sensitivity_subject: 'contract' });

  const stranger = await another(browser, testInfo, 'requester', pathOf(shown));
  const theirs = stranger.page;
  await expect(theirs.getByRole('heading', { level: 1, name: open })).toBeVisible();
  await expect(part(theirs, 'summary')).toContainText('รายละเอียดของงานนี้จำกัดเฉพาะผู้มีสิทธิ์');
  await expect(part(theirs, 'summary')).toContainText('FAC16');
  // D-TP-68: nor who has it, nor how urgent it is.
  for (const hidden of ['เฉพาะผู้มีสิทธิ์อ่าน', account('gm').name, '7 days']) await expect(theirs.locator('main')).not.toContainText(hidden);
  for (const id of ['comments', 'history', 'related', 'actions']) await expect(part(theirs, id)).toHaveCount(0);
  await expectLayout(theirs);
  await shot(theirs, testInfo, '07-summary');

  const said: string[] = [];
  for (const path of [pathOf(hidden), '/requests/req-no-such-job']) {
    await theirs.goto(path);
    await expect(theirs.getByRole('heading', { level: 1, name: 'เปิดงานนี้ไม่ได้' })).toBeVisible();
    said.push(await theirs.locator('main').innerText());
  }
  expect(new Set(said).size).toBe(1);
  expect(said[0]).not.toContain(secret);
  await expectLayout(theirs);
  await shot(theirs, testInfo, '08-none');
  await theirs.getByRole('link', { name: 'กลับ' }).click();
  await expect(theirs).toHaveURL('/');
  await stranger.close();
});

test('a comment that got no answer keeps its text and is not written twice', async ({ page }, testInfo) => {
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(named('สั่งซื้อกระดาษ', testInfo));
  await page.goto(pathOf(job));
  const comments = part(page, 'comments');
  await comments.getByRole('button', { name: 'ส่งคอมเมนต์' }).click();
  await expect(comments.getByRole('textbox')).toHaveAccessibleDescription(/พิมพ์คอมเมนต์ก่อนส่ง/);
  // It reaches the API; the answer does not come back.
  await page.route('**/api/commands', async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await say(comments, 'ของหมดแล้ว');
  // As long as the API takes on a busy machine; how fast it is, is not what this is about.
  await expect(page.getByTestId('not-saved')).toContainText('ยังไม่ทราบ', { timeout: 15_000 });
  await expect(comments.getByRole('textbox')).toHaveValue('ของหมดแล้ว');
  expect(problems.splice(0)).toEqual([expect.stringContaining('ERR_FAILED')]);
  await comments.getByRole('button', { name: 'ส่งคอมเมนต์' }).click();
  await expect(comments.getByRole('textbox')).toHaveValue('');
  await expect(page.getByTestId('job-comment')).toHaveCount(1);
});

test('a finished repair still shows its technician (FU-75), and only to GM', async ({ page }, testInfo) => {
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(named('เปลี่ยนปั๊มน้ำ', testInfo), { topic: 'asset_maintenance' });
  await act(gm, job, 'set_repair_details', { repair_type: 'water_pump', symptom: 'น้ำไม่ขึ้น', technician_name: 'ช่างสมมติ', technician_phone: '02-000-0000' });
  await act(gm, job, 'accept_request', { take_over: true });
  await act(gm, job, 'complete_request', { resolution_summary: 'เปลี่ยนปั๊มแล้ว' });
  await page.goto(pathOf(job));
  await expect(part(page, 'repair')).toContainText('ช่างสมมติ');
  await expect(part(page, 'repair').getByRole('link', { name: 'โทร 02-000-0000' })).toHaveAttribute('href', 'tel:020000000');
  await expect(page.locator('main')).not.toContainText('undefined');
  await expectLayout(page);
});

test('back on the board: the same place in the list; opened by its own address: to the board', async ({ page }, testInfo) => {
  const prefix = `SCR${testInfo.project.name.slice(0, 1).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`;
  await seedJobs(Array.from({ length: 9 }, (_, index) => [prefix, index + 1, `งานทดสอบการเลื่อน ${index + 1}`] as const));
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(`${prefix} งานที่เปิดดู`);
  await searchBox(page).fill(prefix);
  await expect(page.getByTestId('job-card')).toHaveCount(10);
  await page.evaluate(() => window.scrollTo(0, 250));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await card(page, job).getByRole('link', { name: job.title }).evaluate((link: HTMLElement) => link.click());
  await expect(page.getByRole('heading', { level: 1, name: job.title })).toBeInViewport();
  await page.goBack();
  await expect(searchBox(page)).toHaveValue(prefix);
  await expect(page.getByTestId('job-card')).toHaveCount(10);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);

  await page.goto(pathOf(job));
  await page.getByRole('link', { name: 'กลับ' }).click();
  await expect(page).toHaveURL('/board');
});

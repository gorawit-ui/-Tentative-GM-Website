// U05 (A21, D-TP-61) — “สร้างงาน GM” over the page the GM is on: three answers are enough, the topic follows its
// category, who will see the job is said first, nothing typed is lost, and a lost answer makes no second job.
// With U05_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/U05.webp.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { searchBox } from '../support/board';
import { horizontalOverflow, isMobileWidth, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';

const OUT = process.env.U05_SCREENSHOTS_DIR;
const PATH = '/requests/new?type=gm_task&origin=gm_initiated';
const ADMIN = 'คุณแอดมิน ทดสอบ';
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(45_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-empty=over the page', '02-missing=what is missing', '03-filled=everyone sees it', '04-secret=confidential', '05-leave=before closing', '06-failed=no answer', '07-made=created'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
/** A title no other test has; plain for the pictures. */
const named = (what: string, { project }: TestInfo) => (OUT === undefined ? `${what} ${project.name}-${randomUUID().slice(0, 4)}` : what);
const sheet = (page: Page) => page.getByRole('dialog', { name: 'สร้างงาน GM' });
const opener = (page: Page) => (isMobileWidth(page) ? page.getByRole('main') : page.getByRole('banner')).getByRole('link', { name: 'สร้างงาน GM' });
const pick = (form: Locator, name: string | RegExp, label: string) => form.getByRole('combobox', { name }).selectOption({ label });
const create = (form: Locator) => form.getByRole('button', { name: 'สร้างงาน', exact: true }).click();
const onBoard = async (page: Page, title: string) => {
  await searchBox(page).fill(title);
  return page.getByTestId('job-card').filter({ hasText: title });
};

test('from the board: a title, a category and “ไม่ลับ” make a job of mine that is on the board at once', async ({ page }, testInfo) => {
  const title = named('ต่อสัญญาบริการทดสอบ', testInfo);
  await signInToShell(page, 'gm', '/board');
  await opener(page).click();
  const form = sheet(page);
  await expect(form.getByLabel('ชื่องาน')).toBeFocused();
  await expect(page).toHaveURL(PATH);
  await expect(page.locator('main h1')).toHaveText('งานของทีม');
  await expect(form.getByRole('radio', { checked: true })).toHaveCount(0);
  await expectLayout(page);
  await shot(page, testInfo, '01-empty');

  // What is missing, at the field, the first one in focus.
  await create(form);
  await expect(form.getByLabel('ชื่องาน')).toBeFocused();
  await expect(form.getByLabel('ชื่องาน')).toHaveAccessibleDescription('ใส่ชื่องาน');
  await expect(form.getByRole('combobox', { name: 'หมวดงาน' })).toHaveAccessibleDescription('เลือกหมวดงาน');
  await expect(form.getByText('ตอบก่อนว่างานนี้ลับหรือไม่')).toBeVisible();
  await expectLayout(page);
  await shot(page, testInfo, '02-missing');

  await form.getByLabel('ชื่องาน').fill(title);
  await form.getByRole('combobox', { name: 'หมวดงาน' }).selectOption('purchasing_bills');
  await create(form);
  await expect(form.getByRole('radio', { name: 'ไม่ลับ' })).toBeFocused();
  await form.getByText('ไม่ลับ', { exact: true }).click();
  await expect(form.getByTestId('who-sees')).toBeVisible();
  await create(form);
  await expect(form.getByRole('heading', { name: /^สร้างงาน DEV-\d+ แล้ว$/ })).toBeFocused();
  await expect(form.getByTestId('task-made')).toContainText('ผู้รับผิดชอบ: คุณจีเอ็ม ทดสอบ');
  await expect(form.getByRole('button', { name: /รายละเอียดช่าง/ })).toHaveCount(0);
  await form.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(form).toHaveCount(0);
  await expect(page).toHaveURL('/board');
  await expect(opener(page)).toBeFocused();
  await expect(await onBoard(page, title)).toHaveCount(1);
});

test('from the maintenance page: topic, place and two GMs, then the technician of the same job', async ({ page }, testInfo) => {
  const title = named('ปั๊มน้ำชั้น 2 ไม่ทำงาน', testInfo);
  await signInToShell(page, 'gm', '/maintenance');
  await opener(page).click();
  const form = sheet(page);
  await expect(page.locator('main h1')).toHaveText('งานซ่อมบำรุง');
  await expect(form.getByRole('combobox', { name: 'หมวดงาน' })).toHaveValue('assets_facilities');
  await form.getByLabel('ชื่องาน').fill(title);
  await pick(form, 'หัวข้อ', '#ซ่อมบำรุง');
  await pick(form, 'Priority', 'P2 · 3 days');
  await pick(form, 'สถานที่', 'FAC16');
  await pick(form, 'ผู้รับผิดชอบ', ADMIN);
  await pick(form, /ผู้รับงานต่อ/, 'คุณจีเอ็ม ทดสอบ (ฉัน)');
  await form.getByText('ไม่ลับ', { exact: true }).click();
  await expect(form.getByTestId('who-sees')).toContainText('ทุกคนในบริษัทเห็นชื่องาน');
  await expectLayout(page);
  if (OUT !== undefined) await form.locator('.gm-sheet-body').evaluate((body) => body.scrollTo(0, 0));
  await shot(page, testInfo, '03-filled');
  await create(form);
  await expect(form.getByTestId('task-made')).toContainText(`${ADMIN} → ฉัน`);
  await expectLayout(page);
  await shot(page, testInfo, '07-made');

  await form.getByRole('button', { name: 'ใส่รายละเอียดช่างต่อเลย' }).click();
  const details = page.getByRole('dialog', { name: 'รายละเอียดช่าง' });
  await expect(details.getByRole('combobox', { name: /สถานที่/ })).toHaveValue('loc-fac16');
  await details.getByRole('combobox', { name: 'ประเภทงานซ่อม' }).selectOption({ label: 'ปั๊มน้ำ' });
  await details.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(form.getByText('บันทึกรายละเอียดช่างแล้ว')).toBeVisible();
  await form.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(page).toHaveURL('/maintenance');
  await page.goto('/board');
  const job = await onBoard(page, title);
  await expect(job).toContainText('FAC16');
  await expect(job).toContainText(ADMIN);
});

test('the topic follows its category; a confidential job says so and asks before anyone else may read it', async ({ page }, testInfo) => {
  const title = named('ต่อสัญญาเช่าโกดังสมมติ', testInfo);
  await signInToShell(page, 'gm', '/board');
  await opener(page).click();
  const form = sheet(page);
  await form.getByLabel('ชื่องาน').fill(title);
  // Choosing a topic first fills the category in; another category drops the topic.
  await pick(form, 'หัวข้อ', '#อย.');
  await expect(form.getByRole('combobox', { name: 'หมวดงาน' })).toHaveValue('government_compliance');
  await form.getByRole('combobox', { name: 'หมวดงาน' }).selectOption('assets_facilities');
  await expect(form.getByRole('combobox', { name: 'หัวข้อ' })).toHaveValue('');
  await expect(form.getByRole('combobox', { name: 'หัวข้อ' }).getByRole('option', { name: '#อย.' })).toHaveCount(0);

  await form.getByText('ลับ: เรื่องอื่น').click();
  await create(form);
  await expect(form.getByLabel('ทำไมต้องลับ')).toBeFocused();
  await form.getByText('ลับ: สัญญา').click();
  await expect(form.getByTestId('who-sees')).toContainText('เห็นเฉพาะทีม GM');
  await form.getByText('เพิ่มเติม (รายละเอียด ผู้เกี่ยวข้อง)').click();
  await form.getByLabel('ผู้เกี่ยวข้อง').fill('ผู้ขอ');
  await form.getByRole('button', { name: /คุณผู้ขอ ทดสอบ/ }).click();
  await create(form);
  const grant = form.getByRole('checkbox', { name: /คุณผู้ขอ ทดสอบ/ });
  await expect(grant).toBeFocused();
  await expect(grant).not.toBeChecked();
  await expectLayout(page);
  await shot(page, testInfo, '04-secret');
  await grant.check();
  await create(form);
  await expect(form.getByTestId('task-made')).toBeVisible();
  await form.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(await onBoard(page, title)).toContainText('ลับ');
});

test('closing asks before it throws away what was typed; the address alone opens the form over the board', async ({ page }, testInfo) => {
  await signInToShell(page, 'gm', PATH);
  const form = sheet(page);
  await expect(page.locator('main h1')).toHaveText('งานของทีม');
  await form.getByLabel('ชื่องาน').fill('พิมพ์ค้างไว้');
  const question = form.getByRole('heading', { name: 'ทิ้งงานที่กรอกไว้?' });
  await page.keyboard.press('Escape');
  await expect(question).toBeFocused();
  await expectLayout(page);
  await shot(page, testInfo, '05-leave');
  await page.keyboard.press('Escape');
  await expect(form.getByLabel('ชื่องาน')).toHaveValue('พิมพ์ค้างไว้');
  await form.getByRole('button', { name: 'ปิดโดยไม่บันทึก' }).click();
  await form.getByRole('button', { name: 'กรอกต่อ' }).click();
  await expect(form.getByLabel('ชื่องาน')).toHaveValue('พิมพ์ค้างไว้');
  await form.getByRole('button', { name: 'ยกเลิก' }).click();
  await form.getByRole('button', { name: 'ทิ้ง', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page).toHaveURL('/board');
  // Nothing typed: no question.
  await opener(page).click();
  await expect(form.getByLabel('ชื่องาน')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(page).toHaveURL('/board');
});

test('the answer is lost: trying again makes no second job, and “สร้างอีกงาน” starts empty', async ({ page }, testInfo) => {
  const title = named('ตรวจถังดับเพลิงสมมติ', testInfo);
  await signInToShell(page, 'gm', '/board');
  if (isMobileWidth(page)) {
    await page.getByRole('button', { name: 'เมนูเพิ่มเติม' }).click();
    await page.getByRole('dialog', { name: 'เมนูเพิ่มเติม' }).getByRole('link', { name: 'สร้างงาน GM' }).click();
  } else {
    await opener(page).click();
  }
  const form = sheet(page);
  await form.getByLabel('ชื่องาน').fill(title);
  await form.getByRole('combobox', { name: 'หมวดงาน' }).selectOption('employee_activities');
  await expect(form.getByRole('combobox', { name: 'หัวข้อ' })).toBeDisabled();
  await form.getByText('ไม่ลับ', { exact: true }).click();
  // Saved by the API, but the answer never arrives.
  await page.route('**/api/commands', async (route) => {
    await route.fetch();
    await route.abort('failed');
  }, { times: 1 });
  await create(form);
  await expect(form.getByTestId('not-created')).toContainText('ระบบไม่สร้างซ้ำ');
  await expect(form.getByLabel('ชื่องาน')).toHaveValue(title);
  await form.getByTestId('not-created').scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '06-failed');
  problems = problems.filter((problem) => !/Failed to load resource|ERR_FAILED/.test(problem));
  await form.getByRole('button', { name: 'ลองใหม่' }).click();
  await expect(form.getByTestId('task-made')).toBeVisible();
  await form.getByRole('button', { name: 'สร้างอีกงาน' }).click();
  await expect(form.getByLabel('ชื่องาน')).toHaveValue('');
  await expect(form.getByLabel('ชื่องาน')).toBeFocused();
  await form.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(page).toHaveURL('/board');
  await expect(await onBoard(page, title)).toHaveCount(1);
});

test('an employee has no button for it and the address is refused', async ({ page }) => {
  await signInToShell(page, 'requester', '/maintenance');
  await expect(page.getByRole('link', { name: 'สร้างงาน GM' })).toHaveCount(0);
  await page.goto(PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' })).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});

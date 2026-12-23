// M05 (D-TP-51/54/58) — “รายละเอียดช่าง” of a repair job, saved through the API and seen on the page: optional
// fields, the badge while there are none, two GMs at once, and nothing of it for people outside the team.
// With M05_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/M05.webp.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { card, searchBox, type Job } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument } from '../support/emulator';

const OUT = process.env.M05_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(45_000);

const BADGE = 'รอรายละเอียดช่าง';
let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-badge=no details yet', '02-empty=the form', '03-error=a wrong phone', '04-saved=saved', '05-clash=two GMs at once'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
const sheet = (page: Page) => page.getByRole('dialog', { name: 'รายละเอียดช่าง' });
async function open(page: Page, job: Job): Promise<void> {
  await card(page, job).getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
  await page.getByRole('menuitem', { name: 'รายละเอียดช่าง', exact: true }).click();
}
async function start(page: Page, path: string, title: string): Promise<{ readonly job: Job; readonly gm: Awaited<ReturnType<typeof actor>> }> {
  await signInToShell(page, 'gm', path);
  const gm = await actor(page);
  const job = await gm.gmTask(title, { topic: 'asset_maintenance' });
  // The board is shared with the other specs and a long group is cut short.
  if (path === '/board') await searchBox(page).fill(title);
  await expect(card(page, job)).toContainText(BADGE, { timeout: 15_000 });
  return { job, gm };
}

test('GM: the badge, the form, a wrong phone, saved, and read again', async ({ page }, testInfo) => {
  const { job } = await start(page, '/maintenance', `ซ่อมแอร์ห้องประชุม ${testInfo.project.name}`);
  await card(page, job).scrollIntoViewIfNeeded();
  await shot(page, testInfo, '01-badge');
  await open(page, job);
  const form = sheet(page);
  await expect(form.getByLabel('ประเภทงานซ่อม')).toBeFocused();
  await expectLayout(page);
  await shot(page, testInfo, '02-empty');
  // Saving nothing says so and sends nothing.
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(form).toContainText('ยังไม่มีอะไรเปลี่ยน');

  await form.getByRole('button', { name: 'ใช้ “แอร์” จากชื่องาน' }).click();
  await expect(form.getByLabel('ประเภทงานซ่อม')).toHaveValue('aircon');
  await form.getByLabel('อาการ').fill('เปิดแล้วไม่เย็น มีน้ำหยด');
  await form.getByLabel('จุดที่เสีย').fill('เครื่องริมหน้าต่าง');
  await form.getByLabel('สถานที่').selectOption({ label: 'WH300' });
  // M06: typed for this job alone, not one of the register.
  await expect(form.getByLabel('ชื่อช่าง')).toHaveCount(0);
  await form.getByLabel('ช่าง', { exact: true }).selectOption({ label: 'พิมพ์ชื่อและเบอร์เอง' });
  await form.getByLabel('ชื่อช่าง').fill('ช่างสมมติ');
  await form.getByLabel('เบอร์ช่าง').fill('ถามพี่เอ');
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(form.getByLabel('เบอร์ช่าง')).toBeFocused();
  await expect(form.getByLabel('เบอร์ช่าง')).toHaveAccessibleDescription(/ใส่เฉพาะเบอร์โทร/);
  await expectLayout(page);
  await shot(page, testInfo, '03-error');
  await form.getByLabel('เบอร์ช่าง').fill('089-000-1234 ต่อ 5');
  await form.getByRole('button', { name: /^บันทึก/ }).click();

  await expect(page.getByTestId('toast')).toContainText(`บันทึกรายละเอียดช่างของงาน ${job.number} แล้ว`);
  await expect(form).toHaveCount(0);
  await expect(card(page, job)).not.toContainText(BADGE);
  await expect(card(page, job)).toContainText('แอร์');
  await expect(page.locator(`[data-testid="maintenance-place"][data-place="loc-wh300"] [data-request="${job.id}"]`)).toBeVisible();
  // The page itself never shows who the technician is.
  await expect(page.locator('main')).not.toContainText('ช่างสมมติ');
  await card(page, job).scrollIntoViewIfNeeded();
  await shot(page, testInfo, '04-saved');
  expect(await readDocument(emulatorTarget(), 'gm_request_details', job.id)).toMatchObject({ repair_details: { repair_type: 'aircon', technician_name: 'ช่างสมมติ', technician_phone: '089-000-1234 ต่อ 5' } });

  await open(page, job);
  await expect(form.getByLabel('ชื่อช่าง')).toHaveValue('ช่างสมมติ');
  await expect(form.getByLabel('สถานที่')).toHaveValue('loc-wh300');
  await expect(form.getByRole('link', { name: /โทร/ })).toHaveAttribute('href', 'tel:0890001234');
  await expectLayout(page);
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});

test('GM board: “อื่นๆ” is typed; another GM saved first — nothing typed is lost and nothing is overwritten unseen', async ({ page }, testInfo) => {
  const { job, gm } = await start(page, '/board', `ซ่อมรั้วด้านหลัง ${testInfo.project.name}`);
  await open(page, job);
  const form = sheet(page);
  await expect(form.getByRole('button', { name: /จากชื่องาน/ })).toHaveCount(0);
  await form.getByLabel('ประเภทงานซ่อม').selectOption({ label: 'อื่นๆ' });
  await form.getByLabel('ระบุประเภท').fill('รั้ว');
  await form.getByLabel('อาการ').fill('รั้วเอียง');
  await gm.send('set_repair_details', { request_id: job.id, expected_revision: 1, symptom: 'เสาหัก', technician_name: 'ช่างบี' });
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(form.getByTestId('clashes')).toContainText('อาการ: เสาหัก');
  await expect(form.getByLabel('อาการ')).toHaveValue('รั้วเอียง');
  await expect(form.getByLabel('ชื่อช่าง')).toHaveValue('ช่างบี');
  await expectLayout(page);
  await form.getByTestId('clashes').scrollIntoViewIfNeeded();
  await shot(page, testInfo, '05-clash');
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(page.getByTestId('toast')).toContainText('บันทึกรายละเอียดช่าง');
  await expect(card(page, job)).toContainText('รั้ว');
  expect((await readDocument(emulatorTarget(), 'gm_request_details', job.id)).repair_details).toEqual({ repair_type: 'other', repair_type_text: 'รั้ว', symptom: 'รั้วเอียง', technician_name: 'ช่างบี' });
  // A 409 is written to the console by the browser itself.
  problems = problems.filter((line) => !/409/.test(line));
});

test('GM: details that cannot be read are not shown as an empty form', async ({ page }, testInfo) => {
  const { job } = await start(page, '/maintenance', `ซ่อมประตู ${testInfo.project.name}`);
  await card(page, job).getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
  await page.context().setOffline(true);
  await page.getByRole('menuitem', { name: 'รายละเอียดช่าง', exact: true }).click();
  await expect(sheet(page)).toContainText('โหลดรายละเอียดไม่สำเร็จ', { timeout: 30_000 });
  await expect(sheet(page).getByLabel('อาการ')).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(async () => {
    const retry = sheet(page).getByRole('button', { name: /ลองอีกครั้ง|ลองใหม่|โหลดอีกครั้ง/ });
    if (await retry.isVisible()) await retry.click();
    await expect(sheet(page).getByLabel('อาการ')).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  problems = problems.filter((line) => !/ERR_INTERNET_DISCONNECTED|ERR_BLOCKED_BY_CLIENT|Could not reach Cloud Firestore/.test(line));
});

test('outside the team: the job by its title, and no word of the details', async ({ page, browser }, testInfo) => {
  const { job, gm } = await start(page, '/maintenance', `ซ่อมปั๊มน้ำหลังอาคาร ${testInfo.project.name}`);
  await gm.send('set_repair_details', { request_id: job.id, expected_revision: 1, repair_type: 'water_pump', symptom: 'เสียงดังมาก', technician_name: 'ช่างซี', technician_phone: '089-000-9999', location_id: 'loc-wh300' });
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize() });
  await keepLocal(context);
  const outside = await context.newPage();
  await signInToShell(outside, 'viewer', '/maintenance');
  const main = outside.getByTestId('page');
  await expect(main).toContainText(job.title);
  for (const word of [BADGE, 'เสียงดังมาก', 'ช่างซี', '089-000-9999', 'รายละเอียดช่าง']) await expect(main).not.toContainText(word);
  await context.close();
});

// M06 (Q-TP-17) — “ทะเบียนช่าง” through the API and on the page: adding, finding, changing, two GMs at once, switching
// off and deleting; a job that takes its technician from it; and nothing of it for people outside the team.
// The register is shared with the other projects running: each test looks for its own names.
// With M06_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/M06.webp.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { card, type Job } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, idToken, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument } from '../support/emulator';

const OUT = process.env.M06_SCREENSHOTS_DIR;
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
  writeFileSync(join(OUT, 'labels.txt'), ['01-list=the register', '02-form=a new one', '03-error=what is wrong', '04-clash=two GMs at once', '05-delete=before deleting', '06-job=in a job', '07-typed=typed for one job'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
/** The register's command as another GM's web app would send it. */
async function send(page: Page, type: string, payload: Record<string, unknown>): Promise<{ readonly technician_id: string; readonly revision: number }> {
  const response = await fetch('http://127.0.0.1:8787/api/gm/technicians', { method: 'POST', headers: { authorization: `Bearer ${await idToken(page)}`, 'content-type': 'application/json' }, body: JSON.stringify({ command_id: randomUUID(), type, payload }) });
  const body = (await response.json()) as { result: { technician_id: string; revision: number } };
  expect(response.ok, JSON.stringify(body)).toBe(true);
  return body.result;
}
const one = (page: Page, name: string): Locator => page.getByTestId('technician').filter({ hasText: name });
/** It lies over the bottom of a small screen for five seconds, and longer while the mouse is on it. */
const closeToast = (page: Page) => page.getByRole('button', { name: 'ปิดข้อความ' }).click();
const search = (page: Page) => page.getByLabel('ค้นหาช่าง');
/** A name no other test has; plain for the pictures (one project at a time). */
const named = (what: string, { project }: TestInfo) => (OUT === undefined ? `${what} ${project.name}-${randomUUID().slice(0, 4)}` : what);

test('GM: from the maintenance page — add, find, call, switch off, on again, delete', async ({ page }, testInfo) => {
  const [name, other] = [named('ร้านแอร์สมมติ', testInfo), named('ช่างไฟสมมติ', testInfo)];
  await signInToShell(page, 'gm', '/maintenance');
  await page.getByRole('link', { name: 'ทะเบียนช่าง' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'ทะเบียนช่าง' })).toBeFocused();

  await page.getByRole('button', { name: 'เพิ่มช่าง' }).click();
  const form = page.getByRole('dialog', { name: 'เพิ่มช่าง' });
  await expect(form.getByLabel('ชื่อช่างหรือร้าน')).toBeFocused();
  await expectLayout(page);
  await shot(page, testInfo, '02-form');
  await form.getByLabel('เบอร์โทร').fill('ถามพี่เอ');
  await form.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(form.getByLabel('ชื่อช่างหรือร้าน')).toBeFocused();
  await expect(form.getByLabel('ชื่อช่างหรือร้าน')).toHaveAccessibleDescription('ใส่ชื่อช่างหรือชื่อร้าน');
  await expect(form.getByLabel('เบอร์โทร')).toHaveAccessibleDescription(/ใส่เฉพาะเบอร์โทร/);
  await shot(page, testInfo, '03-error');
  await form.getByLabel('ชื่อช่างหรือร้าน').fill(name);
  await form.getByLabel('แอร์', { exact: true }).check();
  await form.getByLabel('ปั๊มน้ำ').check();
  await form.getByLabel('เบอร์โทร').fill('089-000-1111 ต่อ 2');
  await form.getByLabel('LINE').fill('@example-air');
  await form.getByLabel('หมายเหตุ').fill('มาได้เฉพาะวันธรรมดา');
  await form.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText(`เพิ่ม ${name} แล้ว`);
  await expect(form).toHaveCount(0);
  await expect(one(page, name)).toContainText('มาได้เฉพาะวันธรรมดา');
  await expect(one(page, name).getByRole('link', { name: /โทร/ })).toHaveAttribute('href', 'tel:0890001111');

  // By kind, by the kind's name, by the number.
  await send(page, 'save_technician', { name: other, types: [], phone: '089-000-2222' });
  if (OUT !== undefined) {
    await send(page, 'save_technician', { name: 'บริษัท ปั๊มและประปาสมมติ', types: ['water_pump', 'plumbing'], phone: '02-000-3333 ต่อ 12', contact_name: 'คุณตัวอย่าง', address: 'ถนนสมมติ เขตทดสอบ', link: 'https://example.com' });
    await send(page, 'save_technician', { name: 'ช่างกุญแจสมมติ', types: ['door_lock'], line: '@example-key' });
  }
  await page.reload();
  await expect(one(page, other)).toBeVisible();
  await expectLayout(page);
  await shot(page, testInfo, '01-list');
  await page.getByRole('combobox', { name: 'ประเภทงาน' }).selectOption({ label: 'ปั๊มน้ำ' });
  await expect(one(page, other)).toHaveCount(0);
  await expect(one(page, name)).toBeVisible();
  await page.getByRole('combobox', { name: 'ประเภทงาน' }).selectOption('');
  await search(page).fill('0890002222');
  await expect(one(page, other)).toBeVisible();
  await expect(one(page, name)).toHaveCount(0);

  await search(page).fill(name);
  await one(page, name).getByRole('button', { name: 'ปิดใช้' }).click();
  await expect(page.getByTestId('toast')).toContainText(`ปิดใช้ ${name} แล้ว`);
  await closeToast(page);
  await expect(one(page, name)).toHaveCount(0);
  await page.getByLabel(/แสดงช่างที่ปิดใช้/).check();
  await expect(one(page, name)).toContainText('ปิดใช้');
  await one(page, name).getByRole('button', { name: 'เปิดใช้' }).click();
  await expect(one(page, name)).toHaveAttribute('data-active', 'true');
  await closeToast(page);

  const id = (await one(page, name).getAttribute('data-technician')) ?? '';
  await one(page, name).getByRole('button', { name: 'แก้ไข' }).click();
  const edit = page.getByRole('dialog', { name: 'แก้ข้อมูลช่าง' });
  await edit.getByRole('button', { name: 'ลบช่างคนนี้ออกจากทะเบียน' }).click();
  await expect(edit.getByRole('heading', { name: `ลบ ${name} ออกจากทะเบียน?` })).toBeFocused();
  await expectLayout(page);
  await shot(page, testInfo, '05-delete');
  await edit.getByRole('button', { name: 'ลบถาวร' }).click();
  await expect(page.getByTestId('toast')).toContainText(`ลบ ${name} ออกจากทะเบียนแล้ว`);
  await expect(one(page, name)).toHaveCount(0);
  await expect(readDocument(emulatorTarget(), 'technicians', id)).rejects.toThrow();
});

test('two GMs change the same technician: nothing typed is lost, nothing is overwritten unseen', async ({ page }, testInfo) => {
  const name = named('ช่างประปาสมมติ', testInfo);
  await signInToShell(page, 'gm', '/maintenance/technicians');
  const { technician_id: id } = await send(page, 'save_technician', { name, types: ['plumbing'], phone: '089-000-3333' });
  await page.reload();
  await search(page).fill(name);
  await one(page, name).getByRole('button', { name: 'แก้ไข' }).click();
  const form = page.getByRole('dialog', { name: 'แก้ข้อมูลช่าง' });
  await form.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(form).toContainText('ยังไม่มีอะไรเปลี่ยน');
  await form.getByLabel('เบอร์โทร').fill('089-000-4444');
  await send(page, 'save_technician', { technician_id: id, expected_revision: 1, name, types: ['plumbing'], phone: '089-000-5555', note: 'ปิดวันอาทิตย์' });
  await form.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(form.getByTestId('not-saved')).toContainText('เบอร์โทร: 089-000-5555');
  await expect(form.getByLabel('เบอร์โทร')).toHaveValue('089-000-4444');
  await expect(form.getByLabel('หมายเหตุ')).toHaveValue('ปิดวันอาทิตย์');
  await expectLayout(page);
  await form.getByTestId('not-saved').scrollIntoViewIfNeeded();
  await shot(page, testInfo, '04-clash');
  await form.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText(`บันทึก ${name} แล้ว`);
  expect(await readDocument(emulatorTarget(), 'technicians', id)).toMatchObject({ phone: '089-000-4444', note: 'ปิดวันอาทิตย์', revision: 3 });
  problems = problems.filter((line) => !/409/.test(line));
});

const sheet = (page: Page) => page.getByRole('dialog', { name: 'รายละเอียดช่าง' });
async function openJob(page: Page, job: Job): Promise<void> {
  await card(page, job).getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
  await page.getByRole('menuitem', { name: 'รายละเอียดช่าง', exact: true }).click();
}
const technicianOf = async (job: Job) => (await readDocument(emulatorTarget(), 'gm_request_details', job.id)).repair_details as Record<string, unknown>;

test('a job takes one of the register; a new number, switching off and deleting show there', async ({ page }, testInfo) => {
  const [name, off, elsewhere] = [named('บริการแอร์ตัวอย่าง', testInfo), named('แอร์เลิกสมมติ', testInfo), named('ประตูสมมติ', testInfo)];
  await signInToShell(page, 'gm', '/maintenance');
  const { technician_id: id } = await send(page, 'save_technician', { name, types: ['aircon'], phone: '089-000-6666', line: '@example' });
  const { technician_id: offId } = await send(page, 'save_technician', { name: off, types: ['aircon'] });
  await send(page, 'set_technician_active', { technician_id: offId, expected_revision: 1, active: false });
  await send(page, 'save_technician', { name: elsewhere, types: ['door_lock'] });
  const job = await (await actor(page)).gmTask(named('ซ่อมแอร์ห้องประชุม', testInfo), { topic: 'asset_maintenance' });
  await expect(card(page, job)).toBeVisible({ timeout: 15_000 });
  await openJob(page, job);
  const form = sheet(page);
  await form.getByLabel('ประเภทงานซ่อม').selectOption('aircon');
  const choice = form.getByLabel('ช่าง', { exact: true });
  await expect(choice.locator('optgroup[label="ทำ “แอร์” ได้"] option', { hasText: name })).toHaveCount(1);
  await expect(choice.locator('optgroup[label="ช่างอื่นในทะเบียน"] option', { hasText: elsewhere })).toHaveCount(1);
  await expect(choice.locator('option', { hasText: off })).toHaveCount(0);
  await choice.selectOption(id);
  await expect(form.getByTestId('chosen-technician').getByRole('link', { name: /โทร/ })).toHaveAttribute('href', 'tel:0890006666');
  await expectLayout(page);
  await form.getByTestId('chosen-technician').scrollIntoViewIfNeeded();
  await shot(page, testInfo, '06-job');
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(form).toHaveCount(0);
  expect(await technicianOf(job)).toEqual({ repair_type: 'aircon', technician_id: id });

  await send(page, 'save_technician', { technician_id: id, expected_revision: 1, name, types: ['aircon'], phone: '089-000-7777' });
  await send(page, 'set_technician_active', { technician_id: id, expected_revision: 2, active: false });
  await openJob(page, job);
  await expect(form.getByTestId('chosen-technician')).toContainText('089-000-7777');
  await expect(choice.locator('option:checked')).toContainText('(ปิดใช้)');
  await page.keyboard.press('Escape');
  await send(page, 'delete_technician', { technician_id: id, expected_revision: 3 });
  await openJob(page, job);
  await expect(choice.locator('option:checked')).toHaveText('ช่างที่ลบออกจากทะเบียนแล้ว');
});

test('typed for one job, then kept in the register', async ({ page }, testInfo) => {
  const name = named('ช่างรั้วสมมติ', testInfo);
  await signInToShell(page, 'gm', '/maintenance');
  const job = await (await actor(page)).gmTask(named('ซ่อมปั๊มน้ำ', testInfo), { topic: 'asset_maintenance' });
  await expect(card(page, job)).toBeVisible({ timeout: 15_000 });
  await openJob(page, job);
  const form = sheet(page);
  await form.getByLabel('ประเภทงานซ่อม').selectOption('water_pump');
  await form.getByLabel('ช่าง', { exact: true }).selectOption('typed');
  await form.getByLabel('ชื่อช่าง').fill(name);
  await form.getByLabel('เบอร์ช่าง').fill('089-000-8888');
  await expect(form.getByLabel('เบอร์ช่าง')).toHaveAccessibleDescription(/ครบ 90 วัน/);
  await expectLayout(page);
  await form.getByRole('button', { name: 'เก็บเข้าทะเบียนช่าง' }).scrollIntoViewIfNeeded();
  await shot(page, testInfo, '07-typed');
  await form.getByRole('button', { name: 'เก็บเข้าทะเบียนช่าง' }).click();
  await expect(form).toContainText('เก็บเข้าทะเบียนแล้ว');
  await expect(form.getByLabel('ช่าง', { exact: true }).locator('option:checked')).toContainText(name);
  await expect(form.getByLabel('ชื่อช่าง')).toHaveCount(0);
  await form.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(form).toHaveCount(0);
  const saved = await technicianOf(job);
  expect(Object.keys(saved).sort()).toEqual(['repair_type', 'technician_id']);
  expect(await readDocument(emulatorTarget(), 'technicians', String(saved.technician_id))).toMatchObject({ name, phone: '089-000-8888', types: ['water_pump'], active: true });
});

for (const who of ['viewer', 'requester'] as const) {
  test(`${who}: no link, no page, no technician`, async ({ page }) => {
    await signInToShell(page, who, '/maintenance');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'ทะเบียนช่าง' })).toHaveCount(0);
    await page.goto('/maintenance/technicians');
    await expect(page.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' })).toBeVisible();
    await expect(page.getByTestId('technician')).toHaveCount(0);
  });
}

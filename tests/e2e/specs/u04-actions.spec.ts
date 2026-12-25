// U04 (A20, D-TP-50) — the commands of a card on the GM board, against the real API on the emulators: two
// taps for the usual ones, nothing shown as done before it is, a change by someone else said plainly, and
// the grant of a confidential job confirmed on its own. Emulators only; people and jobs are made up.
import { expect, test, type Page } from '@playwright/test';
import { DAY, card, onlyMine, searchBox, type Job } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument, writeDocument } from '../support/emulator';

test.use({ baseURL: 'http://127.0.0.1:5173' });
test.setTimeout(45_000);

const GM = 'a09.gm@tdfb.co';
const ADMIN = 'a09.admin@tdfb.co';
const REQUESTER = 'a09.requester@tdfb.co';
let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
// A refused command is an HTTP error in the console; nothing else may be there.
test.afterEach(() => expect(problems.filter((problem) => !/Failed to load resource/.test(problem))).toEqual([]));

const prefixFor = (name: string) => `${name}${test.info().project.name.replace(/\D/g, '')}`.toUpperCase();
const group = (page: Page, key: string) => page.locator(`[data-testid="board-group"][data-group="${key}"]`);
const inGroup = (page: Page, key: string, job: Job) => group(page, key).locator(`[data-request="${job.id}"]`);
const menuButton = (page: Page, job: Job) => card(page, job).getByRole('button', { name: `คำสั่งงาน ${job.number}` });
async function choose(page: Page, job: Job, command: string): Promise<void> {
  await menuButton(page, job).click();
  await page.getByRole('menuitem', { name: command, exact: true }).click();
}
const toast = (page: Page) => page.getByTestId('toast');
const stored = (job: Job) => readDocument(emulatorTarget(), 'requests', job.id);
async function board(page: Page, prefix: string) {
  await signInToShell(page, 'gm');
  const gm = await actor(page);
  await page.goto('/board');
  await onlyMine(page, prefix);
  return gm;
}

test('accept, hold, go on, follow up: the menu and the command are the two taps, and the card moves when it is saved', async ({ page }) => {
  const prefix = prefixFor('ACT');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} ซ่อมแอร์`);
  await expect(inGroup(page, 'queued', job)).toBeVisible();

  await choose(page, job, 'รับงาน');
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();
  await expect(toast(page)).toContainText(`รับงาน ${job.number} แล้ว`);
  await expect(toast(page)).not.toContainText(job.title);
  await expect(card(page, job)).toContainText('คุณจีเอ็ม ทดสอบ');
  // The card was drawn again in another group: the focus went with it.
  await expect(menuButton(page, job)).toBeFocused();

  await choose(page, job, 'พักงาน');
  await expect(inGroup(page, 'on_hold', job)).toBeVisible();
  await choose(page, job, 'ทำต่อ');
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();

  await gm.send('enter_waiting', { request_id: job.id, expected_revision: (await stored(job)).revision, waiting_on: { kind: 'contractor', name: 'ช่างแอร์' } });
  await expect(inGroup(page, 'waiting', job)).toBeVisible();
  await choose(page, job, 'ติดตามแล้ว');
  await expect(toast(page)).toContainText('ไม่ได้ส่งข้อความเตือน');
  await expect(card(page, job)).not.toHaveAttribute('aria-busy', 'true');
  await choose(page, job, 'กลับมาทำ');
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();
  expect(await stored(job)).toMatchObject({ status: 'in_progress', assignee_id: GM });
  // A success leaves by itself.
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 });
});

test('done: the result is asked for, and the sheet says what happens next', async ({ page }) => {
  const prefix = prefixFor('DON');
  const gm = await board(page, prefix);
  const own = await gm.gmTask(`${prefix} งานภายใน`);
  const asked = await gm.forRequester(`${prefix} หนังสือรับรอง`, REQUESTER);
  for (const job of [own, asked]) await gm.send('accept_request', { request_id: job.id, expected_revision: (await stored(job)).revision, take_over: true });
  await expect(inGroup(page, 'in_progress', asked)).toBeVisible();

  await choose(page, own, 'เสร็จ');
  const sheet = page.getByRole('dialog', { name: 'งานเสร็จแล้ว' });
  await expect(sheet.getByLabel('ผลที่ทำ')).toBeFocused();
  await expect(sheet.getByLabel('ผลที่ทำ')).toHaveValue('');
  await expect(sheet).toContainText('ปิดงานทันที');
  await sheet.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(sheet).toContainText('ระบุว่าทำอะไรไปแล้ว');
  await expect(sheet.getByLabel('ผลที่ทำ')).toBeFocused();
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await smallTargets(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(menuButton(page, own)).toBeFocused();

  await choose(page, asked, 'เสร็จ');
  await expect(sheet).toContainText('ผู้ขอมีเวลายืนยัน 3 วันทำการ');
  await sheet.getByLabel('ผลที่ทำ').fill('ออกหนังสือให้แล้ว');
  await sheet.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(toast(page)).toContainText('รอผู้ขอยืนยัน');
  await expect(card(page, asked)).toHaveCount(0);
  await expect(group(page, 'completed')).toContainText('รอยืนยัน 1');
  expect(await stored(asked)).toMatchObject({ status: 'completed' });
});

test('waiting: starts empty; a person is told unless turned off, and what that gives them is shown first', async ({ page }) => {
  const prefix = prefixFor('WAI');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} ขอใบเสนอราคา`);
  await gm.send('accept_request', { request_id: job.id, expected_revision: 1, take_over: true });
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();

  await choose(page, job, 'รอผู้อื่น');
  const sheet = page.getByRole('dialog', { name: 'รอผู้อื่น' });
  await expect(sheet.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  const save = sheet.getByRole('button', { name: 'บันทึกว่ารอ' });
  await save.click();
  await expect(sheet).toContainText('เลือกว่ารอใครอยู่');

  await sheet.getByRole('radio', { name: 'พนักงาน' }).check();
  await save.click();
  await expect(sheet).toContainText('เลือกพนักงานที่รอ');
  await sheet.getByRole('searchbox').fill('ผู้ขอ');
  await sheet.getByRole('button', { name: /คุณผู้ขอ ทดสอบ/ }).click();
  await expect(sheet.getByRole('checkbox', { name: /แจ้งทาง Slack/ })).toBeChecked();
  await expect(sheet).toContainText('จะแจ้ง: คุณผู้ขอ ทดสอบ');
  await expect(sheet).toContainText('จะเพิ่มเป็นผู้เกี่ยวข้อง');
  await expect(sheet).toContainText('ผู้ขอและผู้เกี่ยวข้องเห็นหมายเหตุนี้');
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await smallTargets(page)).toEqual([]);

  // Another kind forgets the person: nobody is told by accident.
  await sheet.getByRole('radio', { name: 'ผู้รับเหมา' }).check();
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  await sheet.getByRole('radio', { name: 'พนักงาน' }).check();
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  await sheet.getByRole('searchbox').fill('ผู้ขอ');
  await page.keyboard.press('Enter');
  await expect(sheet).toContainText('จะแจ้ง: คุณผู้ขอ ทดสอบ');
  await sheet.getByLabel(/หมายเหตุ/).fill('รอใบเสนอราคา');
  await save.click();
  await expect(inGroup(page, 'waiting', job)).toBeVisible();
  await expect(toast(page)).toContainText('กำลังแจ้ง คุณผู้ขอ ทดสอบ');
  expect(await stored(job)).toMatchObject({ status: 'waiting', waiting_on: { kind: 'person', person_id: REQUESTER }, related_person_ids: [REQUESTER] });
});

test('a confidential job: the right to read is its own question, never part of saving', async ({ page }) => {
  const prefix = prefixFor('SEC');
  const gm = await board(page, prefix);
  const jobs = [await gm.gmTask(`${prefix} หนึ่ง`, { mark_confidential: true, confidential_note: 'เรื่องส่วนบุคคล' }), await gm.gmTask(`${prefix} สอง`, { mark_confidential: true, confidential_note: 'เรื่องส่วนบุคคล' })] as const;
  for (const job of jobs) await gm.send('accept_request', { request_id: job.id, expected_revision: 1, take_over: true });
  const sheet = page.getByRole('dialog', { name: 'รอผู้อื่น' });
  const open = async (job: Job) => {
    await expect(inGroup(page, 'in_progress', job)).toBeVisible();
    await choose(page, job, 'รอผู้อื่น');
    await sheet.getByRole('radio', { name: 'พนักงาน' }).check();
    await sheet.getByRole('searchbox').fill('ผู้ขอ');
    await sheet.getByRole('button', { name: /คุณผู้ขอ ทดสอบ/ }).click();
    await expect(sheet.getByTestId('grant')).toBeVisible();
  };
  const grant = sheet.getByRole('checkbox', { name: /อ่านรายละเอียดงานลับนี้/ });
  const save = sheet.getByRole('button', { name: 'บันทึกว่ารอ' });

  await open(jobs[0]);
  await expect(grant).not.toBeChecked();
  await save.click();
  await expect(sheet).toContainText('ยืนยันการให้สิทธิ์ก่อน');
  await expect(grant).toBeFocused();
  expect(await stored(jobs[0])).toMatchObject({ status: 'in_progress' });
  await grant.check();
  await save.click();
  await expect(inGroup(page, 'waiting', jobs[0])).toBeVisible();
  expect(await stored(jobs[0])).toMatchObject({ confidential_grant_ids: [REQUESTER] });

  // Without the grant it can still wait: nobody told, nobody added.
  await open(jobs[1]);
  await sheet.getByRole('checkbox', { name: /แจ้งทาง Slack/ }).uncheck();
  await expect(sheet.getByTestId('grant')).toHaveCount(0);
  await save.click();
  await expect(inGroup(page, 'waiting', jobs[1])).toBeVisible();
  const quiet = await stored(jobs[1]);
  expect(quiet.related_person_ids).toEqual([]);
  expect(quiet.confidential_grant_ids ?? []).toEqual([]);
});

test('assign: who is on leave is said, and asked about, before the job is given', async ({ page }) => {
  const until = new Date(Date.now() + 5 * DAY + 7 * 3_600_000).toISOString().slice(0, 10);
  await writeDocument(emulatorTarget(), 'gm_profiles', 'a10.gm.busy@tdfb.co', { presence_status: { kind: 'on_leave' }, presence_updated_at: new Date(), leave_ends_on: until });
  const prefix = prefixFor('ASG');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} ตรวจถังดับเพลิง`);
  await expect(inGroup(page, 'queued', job)).toBeVisible();

  await choose(page, job, 'มอบหมาย');
  const sheet = page.getByRole('dialog', { name: 'มอบหมายงาน' });
  // U10: handing on is the default; this is about who is responsible.
  await sheet.getByRole('radio', { name: 'โอนงาน' }).check();
  const away = sheet.getByRole('button', { name: /คุณจีเอ็ม งานค้าง/ });
  await expect(away).toContainText('ลาอยู่ ถึง');
  await expect(sheet).not.toContainText('@');
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await smallTargets(page)).toEqual([]);
  await away.click();
  await expect(sheet).toContainText('ยังโอนได้');
  expect((await stored(job)).assignee_id).not.toBe('a10.gm.busy@tdfb.co');
  await sheet.getByRole('button', { name: 'โอนงานทั้งที่ลา' }).click();
  await expect(card(page, job)).toContainText('คุณจีเอ็ม งานค้าง');
  await expect(toast(page)).toContainText('โอนงาน');
  // Given to somebody else and still waiting: taking it is a question of its own.
  await expect(inGroup(page, 'queued', job)).toBeVisible();
  await choose(page, job, 'รับแทน');
  const over = page.getByRole('dialog', { name: 'รับงานแทน' });
  await expect(over).toContainText('คุณจีเอ็ม งานค้าง');
  await over.getByRole('button', { name: 'รับแทน' }).click();
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();
  expect(await stored(job)).toMatchObject({ assignee_id: GM, status: 'in_progress' });

  await choose(page, job, 'มอบหมาย');
  await sheet.getByRole('radio', { name: 'โอนงาน' }).check();
  await expect(sheet.getByRole('button', { name: /คุณจีเอ็ม ทดสอบ \(ฉัน\)/ })).toBeDisabled();
  await sheet.getByRole('button', { name: /คุณแอดมิน ทดสอบ/ }).click();
  await expect(card(page, job)).toContainText('คุณแอดมิน ทดสอบ');
  expect(await stored(job)).toMatchObject({ assignee_id: ADMIN, status: 'in_progress' });
});

test('changed by someone else first: said plainly, what was typed stays, and saving again is a choice', async ({ page }) => {
  const prefix = prefixFor('CON');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} ขัดกัน`);
  await gm.send('accept_request', { request_id: job.id, expected_revision: 1, take_over: true });
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();

  // Still in progress, but given to another GM while the sheet was open.
  await choose(page, job, 'เสร็จ');
  const sheet = page.getByRole('dialog', { name: 'งานเสร็จแล้ว' });
  await sheet.getByLabel('ผลที่ทำ').fill('ทำเสร็จแล้ว');
  await gm.send('assign_request', { request_id: job.id, expected_revision: 2, assignee_id: ADMIN });
  await sheet.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(sheet.getByTestId('not-saved')).toContainText('มีคนเปลี่ยนก่อนคุณ');
  await expect(sheet.getByTestId('not-saved')).toContainText('ผู้รับผิดชอบตอนนี้: คุณแอดมิน ทดสอบ');
  await expect(sheet.getByLabel('ผลที่ทำ')).toHaveValue('ทำเสร็จแล้ว');
  expect(await stored(job)).toMatchObject({ status: 'in_progress', revision: 3 });

  // Then put on hold: this command makes no sense any more.
  await gm.send('hold_request', { request_id: job.id, expected_revision: 3 });
  await sheet.getByRole('button', { name: 'บันทึกอีกครั้ง' }).click();
  await expect(sheet.getByTestId('not-saved')).toContainText('ตอนนี้ “พักไว้');
  await expect(sheet.locator('button[type="submit"]')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(sheet).toHaveCount(0);

  // A command sent at once: another GM's change arrives at the API just before it.
  await page.route('**/api/commands', async (route) => {
    await gm.send('cancel_request', { request_id: job.id, expected_revision: 4, reason: 'ซ้ำ' });
    await route.continue();
  });
  await choose(page, job, 'ทำต่อ');
  await expect(toast(page)).toHaveAttribute('data-kind', 'error');
  await expect(toast(page)).toContainText('ตอนนี้ “ยกเลิก');
  await expect(toast(page).getByRole('button', { name: 'ลองใหม่' })).toHaveCount(0);
});

test('no answer: the card does not move, the message stays, and trying again saves it once', async ({ page }) => {
  const prefix = prefixFor('NET');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} เน็ตหลุด`);
  await expect(inGroup(page, 'queued', job)).toBeVisible();
  const ids: string[] = [];
  // Saved, but the answer is lost on the way back.
  await page.route('**/api/commands', async (route) => {
    ids.push((route.request().postDataJSON() as { command_id: string }).command_id);
    if (ids.length === 1) {
      await route.abort('failed');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await choose(page, job, 'รับงาน');
  await expect(toast(page)).toContainText('ยังไม่ทราบว่างาน');
  await expect(inGroup(page, 'queued', job)).toBeVisible();
  await page.waitForTimeout(5_500);
  await toast(page).getByRole('button', { name: 'ลองใหม่' }).click();
  await expect(card(page, job)).toContainText('กำลังบันทึก…');
  await expect(card(page, job)).toHaveAttribute('aria-busy', 'true');
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();
  await expect(card(page, job)).not.toContainText('กำลังบันทึก…');
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(await stored(job)).toMatchObject({ revision: 2 });
});

test('with the keyboard alone, and every view has the commands', async ({ page }) => {
  const prefix = prefixFor('KEY');
  const gm = await board(page, prefix);
  const job = await gm.gmTask(`${prefix} คีย์บอร์ด`);
  await expect(inGroup(page, 'queued', job)).toBeVisible();
  await menuButton(page, job).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'รับงาน' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(inGroup(page, 'in_progress', job)).toBeVisible();
  await expect(menuButton(page, job)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'เสร็จ' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'รอผู้อื่น' })).toBeFocused();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'รอผู้อื่น' });
  await expect(sheet.getByRole('radio').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menuButton(page, job)).toBeFocused();

  await page.getByRole('group', { name: 'มุมมอง' }).getByRole('button', { name: /ตามคน|ตามผู้รับผิดชอบ/ }).click();
  await choose(page, job, 'พักงาน');
  await expect(card(page, job)).toContainText('พักตั้งแต่');
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await smallTargets(page)).toEqual([]);
  // The job a search hides after a command does not leave the focus nowhere to be found.
  await expect(searchBox(page)).toHaveValue(prefix);
});

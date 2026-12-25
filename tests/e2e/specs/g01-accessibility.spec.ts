// G01 (A25) — every page of the app as it ships, and the dialogs people work in, for each kind of account at the four
// sizes: WCAG 2.1 AA (axe-core), no horizontal scroll, touch targets, no motion when less is asked for, no console
// error. With real jobs on them, made through the API.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { LABEL_MASTER } from '@gm/domain';
import { accessibilityProblems } from '../support/accessibility';
import { actor, type Actor } from '../support/commands';
import { account, horizontalOverflow, keepLocal, logout, signIn, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument, writeDocument } from '../support/emulator';
import { card, removeJobs, type Job } from '../support/board';

test.use({ baseURL: 'http://127.0.0.1:5173' });
test.setTimeout(150_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  problems = watchErrors(page);
});
/** Taken off the boards after each test. */
let made: Job[] = [];
test.afterEach(async () => {
  await removeJobs(made);
  made = [];
  expect(problems).toEqual([]);
});

/** Every test here asks for less motion. */
const motion = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((element) => {
        const { animationName, transitionDuration } = getComputedStyle(element);
        return animationName !== 'none' || transitionDuration.split(',').some((value) => parseFloat(value) > 0);
      })
      .map((element) => `${element.tagName.toLowerCase()}.${element.classList[0] ?? ''}`),
  );
async function check(page: Page, name: string, within?: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect.soft(await accessibilityProblems(page, within), `${name}: WCAG 2.1 AA`).toEqual([]);
  expect.soft(await horizontalOverflow(page), `${name}: horizontal scroll`).toBeLessThanOrEqual(0);
  expect.soft(await smallTargets(page), `${name}: targets under 44px`).toEqual([]);
  expect.soft(await motion(page), `${name}: moves although less motion was asked for`).toEqual([]);
}
/** The page has its data: nothing on it says it is still loading. */
async function visit(page: Page, path: string, heading: string | RegExp): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.getByText(/^กำลังโหลด/)).toHaveCount(0);
}

const act = async (gm: Actor, job: Job, type: string, payload: Record<string, unknown> = {}) => gm.send(type, { request_id: job.id, expected_revision: (await readDocument(emulatorTarget(), 'requests', job.id)).revision, ...payload });
/** One job in each state a GM meets. */
async function jobs(page: Page): Promise<Readonly<Record<'new' | 'waiting' | 'held' | 'done' | 'cancelled' | 'secret' | 'repair', Job>>> {
  const gm = await actor(page);
  const word = randomUUID().slice(0, 4);
  const all = {
    new: await gm.gmTask(`สั่งกระดาษ A4 ${word}`, { category: 'purchasing_bills', priority: 'urgent' }),
    waiting: await gm.gmTask(`ต่อสัญญาเครื่องถ่ายเอกสาร ${word}`, { topic: 'asset_it', location_id: 'loc-fac16', description: 'รอใบเสนอราคาสองเจ้า' }),
    held: await gm.gmTask(`ย้ายโต๊ะห้องประชุม ${word}`, { location_id: 'loc-office195' }),
    done: await gm.gmTask(`ล้างแอร์ชั้น 2 ${word}`, { topic: 'asset_maintenance', location_id: 'loc-wh300' }),
    cancelled: await gm.gmTask(`ซื้อพัดลม ${word}`, {}),
    secret: await gm.gmTask(`เรื่องภายใน ${word}`, { mark_confidential: true, confidential_note: 'ทดสอบ' }),
    repair: await gm.gmTask(`ซ่อมประตูม้วน ${word}`, { topic: 'asset_maintenance', location_id: 'loc-wh300', priority: 'very_urgent' }),
  };
  for (const job of [all.waiting, all.held, all.done]) await act(gm, job, 'accept_request', { take_over: true });
  await act(gm, all.waiting, 'enter_waiting', { waiting_on: { kind: 'contractor', name: 'ร้านเครื่องถ่ายเอกสาร' }, note: 'ขอราคาใหม่' });
  await act(gm, all.held, 'hold_request', { reason: 'รอปรับผังห้อง' });
  await act(gm, all.done, 'complete_request', { resolution_summary: 'ล้างครบทุกเครื่อง' });
  await act(gm, all.cancelled, 'cancel_request', { reason: 'มีของเดิมแล้ว' });
  await gm.send('add_comment', { request_id: all.waiting.id, text: 'ร้านแจ้งว่าจะส่งราคาพรุ่งนี้' });
  made.push(...Object.values(all));
  return all;
}

test('the check sees what it is for: faint text, a control and a field without a name, a skipped heading', async ({ page }) => {
  await visit(page, '/login', 'GM One Stop Service');
  await page.evaluate(() => {
    const bad = document.createElement('div');
    bad.innerHTML = '<p style="color:#bbb;background:#fff">จางเกินไป</p><button style="width:44px;height:44px"></button><input style="height:44px"><h5>ข้ามระดับ</h5>';
    document.querySelector('main')?.append(bad);
  });
  const found = await accessibilityProblems(page);
  for (const rule of ['color-contrast', 'button-name', 'label', 'heading-order']) expect(found.some((line) => line.startsWith(`${rule}:`)), `${rule} in ${found.join('\n')}`).toBe(true);
});

test('signed out, switched off and not set up yet', async ({ page }) => {
  await visit(page, '/login', 'GM One Stop Service');
  await check(page, 'login');
  await signIn(page, 'disabled');
  await expect(page.getByRole('heading', { level: 1, name: 'บัญชีถูกปิด' })).toBeVisible();
  await check(page, 'switched off');
});

test('GM: home, board, maintenance, technicians, contact and a job in each state', async ({ page }) => {
  await signInToShell(page, 'gm');
  const each = await jobs(page);
  for (const [path, heading] of [
    ['/', 'ภาพรวมงาน GM'],
    ['/board', 'งานของทีม'],
    ['/board/history?status=completed', /./],
    ['/maintenance', 'งานซ่อมบำรุง'],
    ['/maintenance/technicians', /./],
    ['/team', 'ติดต่อทีม GM'],
    ['/jobs', 'รายการงาน'],
    ['/admin/sla', 'ไม่มีสิทธิ์เข้าหน้านี้'],
    ['/no-such-page', 'ไม่พบหน้านี้'],
  ] as const) {
    await visit(page, path, heading);
    await check(page, path);
  }
  for (const [state, job] of Object.entries(each)) {
    await visit(page, `/requests/${job.id}`, /./);
    await expect(page.getByTestId('job-badges')).toBeVisible();
    await check(page, `job: ${state}`);
  }
});

/** Buttons that act at once, or leave the page; the rest open a dialog or a part of the page. */
const ACTS = /^(รับงาน|ทำต่อ|กลับมาทำ|ประสานงานแล้ว|ติดตามแล้ว|ส่งคอมเมนต์|คัดลอก|รีเฟรช|ออกจากระบบ|ปิดใช้|เปิดใช้|บันทึก|โหลด)/;
/** Tab goes round inside the dialog: nothing behind it takes the focus. */
async function staysInside(page: Page, name: string): Promise<void> {
  for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab']) {
    await page.keyboard.press(key);
    expect.soft(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest('dialog:modal') !== null), `${name}: focus behind the dialog after ${key}`).toBe(true);
  }
}
/** Opens every dialog that a button of the page opens, checks it, and closes it with Escape: the focus goes back. */
async function dialogs(page: Page, name: string): Promise<string[]> {
  const opened: string[] = [];
  const buttons = page.getByTestId('page').getByRole('button', { disabled: false });
  const count = await buttons.count();
  for (let index = 0; index < count; index += 1) {
    const button = buttons.nth(index);
    const label = ((await button.getAttribute('aria-label')) ?? (await button.textContent()) ?? '').trim();
    if (ACTS.test(label) || !(await button.isVisible())) continue;
    await button.click();
    const dialog = page.getByRole('dialog');
    if (!(await dialog.waitFor({ timeout: 700 }).then(() => true, () => false))) continue;
    const title = (await dialog.getByRole('heading').first().innerText()).trim();
    if (!opened.includes(title)) {
      opened.push(title);
      await expect(dialog.getByText(/^กำลังโหลด/)).toHaveCount(0);
      await check(page, `${name} › ${title}`);
      await staysInside(page, `${name} › ${title}`);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.soft(button, `${name} › ${title}: the focus goes back`).toBeFocused();
  }
  return opened;
}

test('GM: every dialog of a job in each state', async ({ page }) => {
  await signInToShell(page, 'gm');
  const seen: Record<string, string[]> = {};
  for (const [state, job] of Object.entries(await jobs(page))) {
    await visit(page, `/requests/${job.id}`, /./);
    await expect(page.getByTestId('job-badges')).toBeVisible();
    seen[state] = await dialogs(page, state);
  }
  const open = ['มอบหมายงาน', 'เปลี่ยนหัวข้อ / Priority', 'ยกเลิกงาน'];
  expect(seen).toEqual({ new: ['พักงาน', ...open], waiting: ['เปลี่ยนฝ่ายที่รอ', ...open], held: open, done: ['เปิดงานกลับ'], cancelled: ['เปิดงานกลับ'], secret: ['พักงาน', ...open], repair: ['พักงาน', 'มอบหมายงาน', 'เปลี่ยนหัวข้อ / Priority', 'รายละเอียดช่าง', 'ยกเลิกงาน'] });
});

/** One button, one dialog. */
async function opens(page: Page, name: string, button: Locator): Promise<void> {
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  await button.click();
  await expect(dialog, name).toBeVisible();
  await expect(dialog.getByText(/^กำลังโหลด/)).toHaveCount(0);
  await check(page, name);
  await staysInside(page, name);
  await page.keyboard.press('Escape');
  await expect(dialog, name).toHaveCount(0);
  await expect.soft(button, `${name}: the focus goes back`).toBeFocused();
}

test('GM: the dialogs of home, the technicians and the board, and the menu of a card', async ({ page }) => {
  await signInToShell(page, 'gm');
  const { repair } = await jobs(page);
  await act(await actor(page), repair, 'accept_request', { take_over: true });
  await visit(page, '/', 'ภาพรวมงาน GM');
  await opens(page, 'home › presence', page.getByRole('button', { name: 'เปลี่ยนสถานะ' }).first());
  await visit(page, '/maintenance/technicians', /./);
  await opens(page, 'technicians › add', page.getByRole('button', { name: 'เพิ่มช่าง' }));

  await visit(page, '/board', 'งานของทีม');
  const only = card(page, repair);
  await expect(only).toBeVisible();
  await opens(page, 'board › filter', page.getByRole('button', { name: /^ตัวกรอง/ }).first());
  const create = page.getByRole('link', { name: 'สร้างงาน GM' }).filter({ visible: true }).first();
  await opens(page, 'board › create a job', create);
  const more = only.getByRole('button', { name: `คำสั่งงาน ${repair.number}` });
  await more.click();
  const menu = page.getByRole('menu', { name: `คำสั่งงาน ${repair.number}` });
  await expect(menu).toBeVisible();
  await check(page, 'board › menu of a card');
  const commands = await menu.getByRole('menuitem').allInnerTexts();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  for (const command of commands.filter((name) => !/^(พักงาน|ประสานงานแล้ว|ปักว่า)/.test(name))) {
    await more.click();
    const item = menu.getByRole('menuitem', { name: command, exact: true });
    await item.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog, command).toBeVisible();
    await expect(dialog.getByText(/^กำลังโหลด/)).toHaveCount(0);
    await check(page, `board › ${command}`);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.soft(more, `board › ${command}: the focus goes back`).toBeFocused();
  }
  expect(commands).toEqual(expect.arrayContaining(['รอผู้อื่น', 'มอบหมาย', 'รายละเอียดช่าง']));
});

test('GM Admin: every page of the Admin menu', async ({ page }) => {
  await signInToShell(page, 'admin');
  for (const section of ['users', 'users/import', 'calendars', 'sla', 'trello', 'content', 'health', 'locations', 'locations/loc-wh300']) {
    await visit(page, `/admin/${section}`, /./);
    await check(page, `/admin/${section}`);
  }
});

test('viewer and requester: every page, a job as everyone sees it, one they are asked about and one that waits for their answer', async ({ page, browser }) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize() });
  await keepLocal(context);
  const theirs = await context.newPage();
  await signInToShell(theirs, 'gm');
  const gm = await actor(theirs);
  const word = randomUUID().slice(0, 4);
  const open = await gm.gmTask(`ซ่อมหลังคา ${word}`, { topic: 'asset_maintenance', location_id: 'loc-fac16' });
  const contract = await gm.gmTask(`ตรวจสัญญา ${word}`, { sensitivity_subject: 'contract' });
  await act(gm, contract, 'accept_request', { take_over: true });
  await act(gm, contract, 'enter_waiting', { waiting_on: { kind: 'person', person_id: account('viewer').email }, notify: true, confirm_confidential_grant: true, note: 'ช่วยดูข้อ 7' });
  const asked = await gm.forRequester(`ขอหนังสือรับรอง ${word}`, account('requester').email);
  await act(gm, asked, 'accept_request', { take_over: true });
  await act(gm, asked, 'complete_request', { resolution_summary: 'ส่งให้ทางอีเมลแล้ว' });
  made.push(open, contract, asked);
  await context.close();

  for (const [key, own, part] of [['viewer', contract, 'job-answer'], ['requester', asked, 'job-confirm']] as const) {
    await signInToShell(page, key);
    for (const [path, heading] of [
      ['/', /./],
      ['/jobs', 'รายการงาน'],
      ['/maintenance', 'งานซ่อมบำรุง'],
      ['/team', 'ติดต่อทีม GM'],
      ['/board', 'ไม่มีสิทธิ์เข้าหน้านี้'],
      [`/requests/${open.id}`, open.title],
      [`/requests/${own.id}`, own.title],
    ] as const) {
      await visit(page, path, heading);
      await check(page, `${key}: ${path}`);
    }
    await expect(page.getByTestId(part)).toBeVisible();
    await logout(page);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('GM Admin: the dialogs of SLA, the Trello register and the accounts', async ({ page }) => {
  const id = randomBytes(12).toString('hex');
  const name = `GM ${id.slice(0, 5)}`;
  await writeDocument(emulatorTarget(), 'trello_boards', id, { name, active: true, label_ids: Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, randomBytes(12).toString('hex')])), owner_person_ids: [] });
  await signInToShell(page, 'admin');
  await visit(page, '/admin/sla', 'นโยบาย SLA');
  await opens(page, 'SLA › one topic', page.getByRole('button', { name: /^ตั้งค่า SLA ของ/ }).first());

  await visit(page, '/admin/trello', 'ทะเบียน Trello');
  await opens(page, 'Trello › add a board', page.getByRole('button', { name: 'เพิ่มบอร์ด' }));
  await opens(page, 'Trello › someone outside the team', page.getByRole('button', { name: 'ผูกคนนอกทีม GM' }));
  const board = page.getByTestId('trello-board').filter({ hasText: name });
  for (const button of [/จับคู่ label/, /คนที่ใช้/, /แก้ชื่อ/, /list รับงาน/]) await opens(page, `Trello › ${button.source}`, board.getByRole('button', { name: button }));
  await opens(page, 'ปิดใช้บอร์ด', board.getByRole('button', { name: /^ปิดใช้/ }));
  await writeDocument(emulatorTarget(), 'trello_boards', id, { name, active: false, label_ids: {}, owner_person_ids: [] });

  await visit(page, '/admin/users', 'รายชื่อพนักงานและสิทธิ์');
  const person = page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: 'คุณผู้ดู ทดสอบ' }).filter({ visible: true }).first();
  await opens(page, 'ปิดบัญชี', person.getByRole('button', { name: 'ปิดบัญชี', exact: true }));
});

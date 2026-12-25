// U09 (B4, FU-64, D-TP-63) — `/admin/trello`: a board from its own export, its labels matched by hand where the
// names do not settle it, whose cards go there, who is which Trello member, and who may read a confidential job.
// The export is made here: no Trello, no real name. With U09_SCREENSHOTS_DIR it takes docs/screenshots/U09.webp.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { LABEL_MASTER } from '@gm/domain';
import { horizontalOverflow, idToken, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { actor } from '../support/commands';
import { emulatorTarget, readDocument, writeDocument } from '../support/emulator';

const OUT = process.env.U09_SCREENSHOTS_DIR;
const API = 'http://127.0.0.1:8787';
const look = { baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) };
test.use(look);
test.setTimeout(60_000);

const hex = () => randomBytes(12).toString('hex');
const SECRET_CARD = 'การ์ดที่ห้ามออกจากเครื่อง';

let problems: string[] = [];
let sent: string[] = [];
let seeded: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
  sent = [];
  seeded = [];
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`));
});
test.afterEach(async () => {
  // The other files' lists of the GM team stay as they were.
  for (const id of seeded) await writeDocument(emulatorTarget(), 'people', id, { email: id, name: id, role: 'gm_staff', active: false });
  expect(problems).toEqual([]);
  expect(sent.filter((line) => line.includes(SECRET_CARD))).toEqual([]);
});

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-empty=nothing registered', '02-labels=labels to look at', '03-confirm=before saving', '04-boards=boards', '05-members=people', '06-owners=whose board', '07-grant=who may read'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
const named = (what: string, { project }: TestInfo) => (OUT === undefined ? `${what} ${project.name}-${randomBytes(2).toString('hex')}` : what);
async function gm(name: string): Promise<string> {
  const id = `u09.${randomBytes(4).toString('hex')}@tdfb.co`;
  await writeDocument(emulatorTarget(), 'people', id, { email: id, name, role: 'gm_staff', active: true });
  seeded.push(id);
  return id;
}

interface Export {
  readonly id: string;
  readonly name: string;
  readonly labels: { id: string; name: string; color: string | null }[];
  readonly members: { id: string; fullName: string; username: string }[];
}
const boardExport = (name: string): Export => ({ id: hex(), name, labels: LABEL_MASTER.map((label) => ({ id: hex(), name: label.trelloName, color: 'green_dark' })), members: [] });
const asFile = (board: Export) => ({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...board, cards: [{ id: hex(), name: SECRET_CARD }] })) });
const choose = (where: Locator, board: Export) => where.getByLabel('ไฟล์ JSON ของบอร์ด').setInputFiles(asFile(board));
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const boardCard = (page: Page, name: string) => page.getByTestId('trello-board').filter({ has: page.getByRole('heading', { name, exact: true }) });
const closeToast = (page: Page) => page.getByRole('button', { name: 'ปิดข้อความ' }).click();
const storedBoard = (board: Export) => readDocument(emulatorTarget(), 'trello_boards', board.id);
async function admin(page: Page, type: string, payload: Record<string, unknown>): Promise<void> {
  const answer = await page.request.post(`${API}/api/admin/commands`, { headers: { authorization: `Bearer ${await idToken(page)}` }, data: { command_id: crypto.randomUUID(), type, payload } });
  expect(answer.ok(), `${type}: ${await answer.text()}`).toBe(true);
}
async function open(page: Page): Promise<void> {
  await signInToShell(page, 'admin', '/admin/trello');
  await expect(page.getByRole('heading', { name: 'บอร์ด', exact: true })).toBeVisible();
}

test('a board from its export: names fill the labels, a person settles the rest, only IDs are saved', async ({ page }, testInfo) => {
  const board = boardExport(named('GM Main', testInfo));
  const at = (code: string) => board.labels[LABEL_MASTER.findIndex((label) => label.code === code)]!;
  at('confidential').name = 'งานลับมาก';
  const twin = { id: hex(), name: at('on_hold').name, color: 'red' };
  board.labels.push(twin);
  await open(page);
  if (OUT !== undefined) await expect(page.getByText('ยังไม่มีบอร์ด')).toBeVisible();
  await shot(page, testInfo, '01-empty');

  await page.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();
  const add = dialog(page, 'เพิ่มบอร์ด');
  await add.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();
  await expect(add.getByText('กรอกชื่อบอร์ด')).toBeVisible();
  await add.getByLabel('ไฟล์ JSON ของบอร์ด').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') });
  await expect(add.getByText(/ไม่ใช่ไฟล์ JSON ของบอร์ด/)).toBeVisible();
  await choose(add, board);
  await expect(add.getByText(`อ่านแล้ว: ${board.name}`)).toBeVisible();
  await expect(add.getByLabel('ID ของบอร์ด')).toHaveValue(board.id);
  await expectLayout(page);
  await add.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();

  // Straight on to its labels; the file does not have to be chosen again.
  const labels = dialog(page, `label ของ ${board.name}`);
  await expect(labels.getByText(/ใช้ไฟล์ที่อ่านไว้แล้ว/)).toBeVisible();
  await expect(labels.getByTestId('label-count')).toHaveText('จับคู่แล้ว 40 จาก 42 ยังขาด 2');
  await expect(labels.getByTestId(/^label-(?!count)/)).toHaveCount(2);
  await labels.getByTestId('label-confidential').getByRole('combobox').selectOption({ label: 'งานลับมาก (เขียวเข้ม)' });
  await expect(labels.getByTestId('label-confidential')).toContainText('บน Trello ใช้ชื่อ “งานลับมาก”');
  await labels.getByTestId('label-confidential').scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '02-labels');
  // One label for two is said at the field.
  await labels.getByTestId('label-on_hold').getByRole('combobox').selectOption(at('confidential').id);
  await labels.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(labels.getByText(/อยู่แล้ว/).first()).toBeVisible();
  await labels.getByTestId('label-on_hold').getByRole('combobox').selectOption(twin.id);
  await labels.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(labels.getByRole('heading', { name: 'จะเปลี่ยน 42 label' })).toBeFocused();
  await expect(labels.getByTestId('label-changes').getByRole('listitem')).toHaveCount(42);
  expect((await storedBoard(board)).label_ids).toEqual({});
  await shot(page, testInfo, '03-confirm');
  await labels.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(labels).toBeHidden();
  await expect(boardCard(page, board.name)).toContainText('label ครบ');
  expect((await storedBoard(board)).label_ids).toMatchObject({ on_hold: twin.id, confidential: at('confidential').id });

  // Another board's file is refused; without a change nothing is saved.
  await boardCard(page, board.name).getByRole('button', { name: /จับคู่ label/ }).click();
  await choose(labels, boardExport('Other board'));
  await expect(labels.getByText(/ไฟล์นี้เป็นของบอร์ด “Other board”/)).toBeVisible();
  await labels.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(labels.getByText('ยังไม่มีอะไรเปลี่ยน')).toBeVisible();
  await labels.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(labels).toBeHidden();
});

test('a board typed by hand; a label map saved by someone else meanwhile is kept, and what was typed stays', async ({ page }, testInfo) => {
  const board = boardExport(named('GM Typed', testInfo));
  const [mine, theirs] = [hex(), hex()];
  await open(page);
  await page.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();
  const add = dialog(page, 'เพิ่มบอร์ด');
  await add.getByLabel('ชื่อบอร์ดในระบบนี้').fill(board.name);
  await add.getByLabel('ID ของบอร์ด').fill('aBcD1234');
  await add.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();
  await expect(add.getByText(/รหัสสั้นในลิงก์/)).toBeVisible();
  await expect(add.getByLabel('ID ของบอร์ด')).toBeFocused();
  await add.getByLabel('ID ของบอร์ด').fill(board.id);
  await add.getByRole('button', { name: 'เพิ่มบอร์ด' }).click();

  const labels = dialog(page, `label ของ ${board.name}`);
  await expect(labels.getByTestId('label-count')).toHaveText('จับคู่แล้ว 0 จาก 42 ยังขาด 42');
  await labels.getByTestId('label-confidential').getByRole('textbox').fill(mine);
  await admin(page, 'set_board_label_map', { board_id: board.id, label_ids: { on_hold: theirs } });
  await labels.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await labels.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(labels.getByTestId('not-saved')).toContainText('ยังไม่ได้บันทึก');
  expect(problems.splice(0)).toEqual([expect.stringContaining('409')]);
  await expect(labels.getByTestId('label-confidential').getByRole('textbox')).toHaveValue(mine);
  await expect(labels.getByTestId('label-on_hold').getByRole('textbox')).toHaveValue(theirs);
  await labels.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(labels.getByTestId('label-changes').getByRole('listitem')).toHaveCount(1);
  await labels.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(labels).toBeHidden();
  expect((await storedBoard(board)).label_ids).toEqual({ on_hold: theirs, confidential: mine });
  await expect(boardCard(page, board.name)).toContainText('ยังขาด 40 label');
  await boardCard(page, board.name).getByText('label ที่ยังขาด').click();
  await expect(boardCard(page, board.name)).toContainText('WH300');
});

test('whose board it is, its name, closed and opened again', async ({ page }, testInfo) => {
  const [first, second] = [boardExport(named('GM Office', testInfo)), boardExport(named('GM Building', testInfo))];
  const [ann, bee] = [await gm(named('คุณแอน สมมติ', testInfo)), await gm(named('คุณบี สมมติ', testInfo))];
  await open(page);
  await admin(page, 'register_board', { board_id: first.id, name: first.name });
  await admin(page, 'register_board', { board_id: second.id, name: second.name });
  await admin(page, 'set_board_label_map', { board_id: first.id, label_ids: Object.fromEntries(LABEL_MASTER.map((label, index) => [label.code, first.labels[index]!.id])) });
  await admin(page, 'set_board_label_map', { board_id: second.id, label_ids: Object.fromEntries(LABEL_MASTER.slice(3).map((label, index) => [label.code, second.labels[index + 3]!.id])) });
  await admin(page, 'set_board_owners', { board_id: second.id, owner_person_ids: [bee] });
  await page.reload();
  await boardCard(page, first.name).getByRole('button', { name: /คนที่ใช้/ }).click();
  const owners = dialog(page, `คนที่ใช้บอร์ด ${first.name}`);
  const person = (id: string, more = '') => owners.locator('label.gm-check').filter({ hasText: more === '' ? id : more });
  await expect(owners.getByText(`ใช้บอร์ด ${second.name} อยู่`)).toBeVisible();
  await expect(person(bee, second.name).getByRole('checkbox')).toBeDisabled();
  await person(ann).click();
  await expectLayout(page);
  await shot(page, testInfo, '06-owners');
  await owners.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(owners).toBeHidden();
  expect((await storedBoard(first)).owner_person_ids).toEqual([ann]);
  await expect(boardCard(page, first.name)).toContainText('บอร์ดเริ่มต้นของ คุณแอน สมมติ');
  await closeToast(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectLayout(page);
  await shot(page, testInfo, '04-boards');

  await boardCard(page, first.name).getByRole('button', { name: /แก้ชื่อ/ }).click();
  const rename = dialog(page, `แก้ชื่อบอร์ด ${first.name}`);
  await rename.getByLabel('ชื่อบอร์ดในระบบนี้').fill(second.name);
  await rename.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(rename.getByTestId('not-saved')).toContainText('มีบอร์ดชื่อนี้แล้ว');
  expect(problems.splice(0)).toEqual([expect.stringContaining('422')]);
  const renamed = `${first.name} ใหม่`;
  await rename.getByLabel('ชื่อบอร์ดในระบบนี้').fill(renamed);
  await rename.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(boardCard(page, renamed)).toBeVisible();

  await boardCard(page, renamed).getByRole('button', { name: /ปิดใช้/ }).click();
  await page.getByRole('alertdialog', { name: `ปิดใช้บอร์ด ${renamed}` }).getByRole('button', { name: 'ปิดใช้บอร์ด' }).click();
  await expect(boardCard(page, renamed).getByRole('button', { name: /เปิดใช้/ })).toBeVisible();
  expect(await storedBoard(first)).toMatchObject({ active: false, name: renamed });
  await closeToast(page);
  await boardCard(page, renamed).getByRole('button', { name: /เปิดใช้/ }).click();
  await expect(boardCard(page, renamed).getByRole('button', { name: /ปิดใช้/ })).toBeVisible();
});

test('a person is bound to a Trello member that is chosen, never guessed; taken out again', async ({ page }, testInfo) => {
  const [ann, bee] = [await gm(named('คุณแอน สมมติ', testInfo)), await gm(named('คุณบี สมมติ', testInfo))];
  const board = { ...boardExport('GM Members'), members: [{ id: hex(), fullName: 'Ann Example', username: `ann_${hex().slice(0, 4)}` }, { id: hex(), fullName: 'Bee Example', username: 'bee_example' }] };
  const row = (id: string) => page.getByTestId('trello-person').filter({ hasText: id });
  await open(page);
  await expect(row(ann)).toContainText('ยังไม่ผูก');
  await row(ann).getByRole('button', { name: /ผูก/ }).click();
  const sheet = dialog(page, /สมาชิก Trello ของ คุณแอน/);
  await choose(sheet, boardExport('No members'));
  await expect(sheet.getByText('ไฟล์นี้ไม่มีรายชื่อสมาชิก')).toBeVisible();
  await choose(sheet, board);
  const pick = sheet.getByRole('combobox', { name: 'สมาชิก Trello' });
  await expect(pick).toHaveValue('');
  await pick.selectOption(board.members[0]!.id);
  await expectLayout(page);
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(row(ann)).toContainText('ผูกแล้ว Ann Example');
  await closeToast(page);
  await row(ann).scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '05-members');

  await row(bee).getByRole('button', { name: /ผูก/ }).click();
  const other = dialog(page, /สมาชิก Trello ของ คุณบี/);
  await other.getByRole('combobox', { name: 'สมาชิก Trello' }).selectOption(board.members[0]!.id);
  await other.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(other.getByText(/ผูกกับ คุณแอน สมมติ.*อยู่แล้ว/)).toBeVisible();
  await other.getByRole('button', { name: 'ยกเลิก' }).click();

  await row(ann).getByRole('button', { name: /เปลี่ยน/ }).click();
  await sheet.getByRole('combobox', { name: 'สมาชิก Trello' }).selectOption('');
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(row(ann)).toContainText('ยังไม่ผูก');
  expect(await readDocument(emulatorTarget(), 'people', ann)).not.toHaveProperty('trello_member_id');

  // Someone outside the team is found by name first.
  await closeToast(page);
  await page.getByRole('button', { name: 'ผูกคนนอกทีม GM' }).click();
  const find = dialog(page, 'ผูกคนนอกทีม GM');
  await find.getByLabel('ชื่อหรืออีเมล').fill('a09.viewer');
  await find.getByRole('button', { name: 'ค้นหา' }).click();
  await find.getByRole('button', { name: /คุณผู้ดู ทดสอบ/ }).click();
  await expect(dialog(page, /สมาชิก Trello ของ คุณผู้ดู ทดสอบ/).getByRole('combobox', { name: 'สมาชิก Trello' })).toHaveValue('');
});

test('a related person of a confidential job reads it only once an Admin says so', async ({ page }, testInfo) => {
  const REQUESTER = 'a09.requester@tdfb.co';
  const VIEWER = 'a09.viewer@tdfb.co';
  await open(page);
  const me = await actor(page);
  const job = await me.gmTask(named('เตรียมเอกสารสัญญาเช่า', testInfo), { related_person_ids: [REQUESTER, VIEWER] });
  const revision = async () => (await readDocument(emulatorTarget(), 'requests', job.id)).revision;
  await me.send('mark_confidential', { request_id: job.id, expected_revision: await revision(), sensitivity_reason: 'contract', keep_related_person_ids: [] });
  await page.reload();
  const waiting = page.getByTestId('pending-grant').filter({ hasText: job.number });
  await expect(waiting).toContainText('รอยืนยัน: คุณผู้ขอ ทดสอบ, คุณผู้ดู ทดสอบ');
  await expect(waiting.getByRole('link')).toHaveAttribute('href', `/requests/${job.id}`);

  await waiting.getByRole('button', { name: /เลือกคนที่อ่านได้/ }).click();
  const grant = dialog(page, 'ให้สิทธิ์อ่านงานลับ');
  for (const box of await grant.getByRole('checkbox').all()) await expect(box).not.toBeChecked();
  await grant.getByRole('button', { name: 'ให้สิทธิ์อ่าน' }).click();
  await expect(grant.getByText('เลือกอย่างน้อย 1 คน')).toBeVisible();
  await grant.locator('label.gm-check').filter({ hasText: REQUESTER }).click();
  await expectLayout(page);
  await shot(page, testInfo, '07-grant');

  // Someone changed the job meanwhile: nothing is given on what was read before.
  await me.send('accept_request', { request_id: job.id, expected_revision: await revision() });
  await grant.getByRole('button', { name: 'ให้สิทธิ์อ่าน' }).click();
  await expect(grant.getByTestId('not-saved')).toContainText('ยังไม่ถูกบันทึก');
  expect(problems.splice(0)).toEqual([expect.stringContaining('409')]);
  expect((await readDocument(emulatorTarget(), 'requests', job.id)).confidential_grant_ids ?? []).toEqual([]);
  await grant.getByRole('button', { name: 'ปิด', exact: true }).click();

  await waiting.getByRole('button', { name: /เลือกคนที่อ่านได้/ }).click();
  await grant.locator('label.gm-check').filter({ hasText: REQUESTER }).click();
  await grant.getByRole('button', { name: 'ให้สิทธิ์อ่าน' }).click();
  await expect(grant).toBeHidden();
  await expect(waiting).toContainText('รอยืนยัน: คุณผู้ดู ทดสอบ');
  await expect(waiting).not.toContainText('คุณผู้ขอ ทดสอบ');
  expect((await readDocument(emulatorTarget(), 'requests', job.id)).confidential_grant_ids).toEqual([REQUESTER]);
});

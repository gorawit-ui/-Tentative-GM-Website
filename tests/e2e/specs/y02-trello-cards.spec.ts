// Y02 (D-TP-14/30/52, D-TP-65) — what a person sees of the cards OSS writes: the list new cards go into, the board of
// a new job, and the cards of a job with the word a GM gives for a confidential one. No Trello and no worker here:
// what the worker writes is in tests/emulator/trello-sync.test.ts. With Y02_SCREENSHOTS_DIR it takes the pictures
// of docs/screenshots/Y02.webp.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { LABEL_MASTER } from '@gm/domain';
import { horizontalOverflow, isMobileWidth, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { actor } from '../support/commands';
import { emulatorTarget, readDocument, removeDocument, writeDocument } from '../support/emulator';

const OUT = process.env.Y02_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(60_000);

const hex = () => randomBytes(12).toString('hex');
const EXTRA_GM = `y02.${randomBytes(4).toString('hex')}@tdfb.co`;
let problems: string[] = [];
let boards: string[] = [];
let links: string[] = [];
let people: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
  [boards, links, people] = [[], [], []];
});
test.afterEach(async () => {
  // The other files see no board and no extra GM of this one.
  for (const id of boards) await removeDocument(emulatorTarget(), 'trello_boards', id);
  for (const id of links) await removeDocument(emulatorTarget(), 'trello_links', id);
  for (const id of people) await writeDocument(emulatorTarget(), 'people', id, { email: id, name: id, role: 'gm_staff', active: false });
  expect(problems).toEqual([]);
});

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-inbox=list for new cards', '02-create=board of a new job', '03-confirm=confidential, second board', '04-cards=cards of a job', '05-failed=Trello not reached'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
const named = (what: string, { project }: TestInfo) => (OUT === undefined ? `${what} ${project.name}-${randomBytes(2).toString('hex')}` : what);
async function board(name: string, { inbox = true, ...over }: { readonly inbox?: boolean; readonly owner_person_ids?: readonly string[] } = {}): Promise<string> {
  const id = hex();
  await writeDocument(emulatorTarget(), 'trello_boards', id, { name, active: true, label_ids: Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, hex()])), owner_person_ids: [], ...(inbox ? { inbox_list_id: hex() } : {}), ...over });
  boards.push(id);
  return id;
}
const cardRow = (page: Page, name: string) => page.getByTestId('job-card-board').filter({ hasText: name });

test('GM Admin: the “OSS Inbox” of a board, found in its export by name', async ({ page }, testInfo) => {
  const name = named('GM Main', testInfo);
  const id = await board(name, { inbox: false });
  const inbox = hex();
  await signInToShell(page, 'admin', '/admin/trello');
  const item = page.getByTestId('trello-board').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await expect(item).toContainText('ยังไม่ตั้ง list รับงาน');
  await item.getByRole('button', { name: /^list รับงาน/ }).click();
  const sheet = page.getByRole('dialog', { name: `list รับงานของ ${name}` });
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet.getByText('เลือกหรือกรอก list ก่อน')).toBeVisible();
  await expect(sheet.getByLabel('list ที่การ์ดใหม่เข้า')).toBeFocused();
  const file = { id, name, labels: [], members: [], lists: [{ id: hex(), name: 'กำลังทำ' }, { id: inbox, name: 'OSS Inbox' }, { id: hex(), name: 'เก่า', closed: true }] };
  await sheet.getByLabel('ไฟล์ JSON ของบอร์ด').setInputFiles({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  const list = sheet.getByRole('combobox', { name: 'list ที่การ์ดใหม่เข้า' });
  await expect(list).toHaveValue(inbox);
  await expect(list.getByRole('option')).toHaveText(['ยังไม่ตั้ง', 'กำลังทำ', 'OSS Inbox']);
  await list.scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '01-inbox');
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(item).toContainText('ตั้ง list รับงานแล้ว');
  expect((await readDocument(emulatorTarget(), 'trello_boards', id)).inbox_list_id).toBe(inbox);
});

test('a new confidential job: the board is chosen, and the card says so little that it is told', async ({ page }, testInfo) => {
  const [one, two] = [named('บอร์ดทีมหนึ่ง', testInfo), named('บอร์ดทีมสอง', testInfo)];
  await board(one);
  const second = await board(two);
  await board(named('บอร์ดยังไม่พร้อม', testInfo), { inbox: false });
  await signInToShell(page, 'gm', '/board');
  await (isMobileWidth(page) ? page.getByRole('main') : page.getByRole('banner')).getByRole('link', { name: 'สร้างงาน GM' }).click();
  const form = page.getByRole('dialog', { name: 'สร้างงาน GM' });
  const choice = form.getByRole('combobox', { name: 'การ์ด Trello อยู่บอร์ด' });
  await expect(choice.getByRole('option', { name: one })).toHaveCount(1);
  await expect(choice.getByRole('option', { name: /บอร์ดยังไม่พร้อม/ })).toHaveCount(0);
  await form.getByLabel('ชื่องาน').fill(named('สัญญาที่ปรึกษาสมมติ', testInfo));
  await form.getByRole('combobox', { name: 'หมวดงาน' }).selectOption('documents_admin');
  await choice.selectOption({ label: two });
  await expect(choice).toHaveAccessibleDescription('');
  await form.getByText('ลับ: สัญญา', { exact: true }).click();
  await expect(choice).toHaveAccessibleDescription(/งานภายใน/);
  await choice.scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '02-create');
  const sent = page.waitForResponse((response) => response.url().endsWith('/api/commands'));
  await form.getByRole('button', { name: 'สร้างงาน', exact: true }).click();
  await expect(form.getByTestId('task-made')).toBeVisible();
  const { result } = (await (await sent).json()) as { result: { request_id: string } };
  links.push(result.request_id);
  expect(await readDocument(emulatorTarget(), 'trello_links', result.request_id)).toMatchObject({ chosen: { board_id: second } });
  expect(await readDocument(emulatorTarget(), 'scheduled_work', `trello_sync-${result.request_id}`)).toMatchObject({ kind: 'trello_sync', state: 'scheduled' });
});

test('the job’s page: where its cards are, and a GM lets a confidential job on the second owner’s board', async ({ page }, testInfo) => {
  const [one, two] = [named('บอร์ดทีมหนึ่ง', testInfo), named('บอร์ดทีมสอง', testInfo)];
  const helper = `${testInfo.project.name.replace(/\W/g, '')}.${EXTRA_GM}`;
  await writeDocument(emulatorTarget(), 'people', helper, { email: helper, name: 'คุณผู้ช่วย ทดสอบ', role: 'gm_staff', active: true });
  people.push(helper);
  const first = await board(one);
  const second = await board(two, { owner_person_ids: [helper] });
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(named('สัญญาที่ปรึกษาสมมติ', testInfo), { category: 'documents_admin', sensitivity_subject: 'contract', board_id: first, handler_id: helper });
  links.push(job.id);
  await page.goto(`/requests/${job.id}`);
  await expect(cardRow(page, one)).toHaveAttribute('data-state', 'planned');
  await expect(cardRow(page, two)).toContainText('รอทีม GM ยืนยัน');
  await cardRow(page, two).scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '03-confirm');
  await cardRow(page, two).getByRole('button', { name: /สร้างการ์ดบนบอร์ดนี้/ }).click();
  await expect(cardRow(page, two)).toHaveAttribute('data-state', 'planned');
  await expect(cardRow(page, two).getByRole('button')).toHaveCount(0);
  const link = await readDocument(emulatorTarget(), 'trello_links', job.id);
  expect(Object.keys(link.allowed as object).sort()).toEqual([first, second].sort());

  // As the worker leaves it: one card there, the other one deleted on Trello.
  const now = new Date();
  const card = { state: 'live', main: true, card_id: hex(), commented_revision: 1 };
  await writeDocument(emulatorTarget(), 'trello_links', job.id, { ...link, cards: { [first]: card, [second]: { ...card, main: false, state: 'lost' } } });
  const sync = { kind: 'trello_sync', next_run_at: now, attempts: 1, created_at: now, request_id: job.id };
  await writeDocument(emulatorTarget(), 'scheduled_work', `trello_sync-${job.id}`, { ...sync, state: 'done' });
  await page.reload();
  await expect(cardRow(page, one)).toContainText('มีการ์ดแล้ว');
  await expect(cardRow(page, two)).toContainText('ระบบไม่สร้างใหม่ให้เอง');
  await cardRow(page, two).scrollIntoViewIfNeeded();
  await shot(page, testInfo, '04-cards');
  await writeDocument(emulatorTarget(), 'scheduled_work', `trello_sync-${job.id}`, { ...sync, state: 'failed', last_error_code: 'TRELLO_UNREACHABLE' });
  await page.reload();
  await expect(page.getByTestId('job-trello')).toContainText('ส่งไป Trello ไม่สำเร็จ');
  await cardRow(page, two).scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '05-failed');
});

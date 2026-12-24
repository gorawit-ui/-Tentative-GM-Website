// G01 (A24, A25) — what leaves the server for people outside the GM team, read off the wire on every page; a job made
// confidential while they look at it; and one job from the first tap to the end with two GMs and a reader.
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { account, isMobileWidth, keepLocal, signInToShell, watchErrors, type AccountKey } from '../support/app';
import { card, removeJobs, searchBox, type Job } from '../support/board';
import { actor, type Actor } from '../support/commands';
import { emulatorTarget, readDocument } from '../support/emulator';
import { watchReceived, type Received } from '../support/received';

const ORIGIN = 'http://127.0.0.1:5173';
test.use({ baseURL: ORIGIN });
test.setTimeout(120_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
/** Taken off the boards after each test. */
let made: Job[] = [];
test.afterEach(async () => {
  await removeJobs(made);
  made = [];
  expect(problems).toEqual([]);
});

const word = () => randomUUID().slice(0, 6);
const act = async (gm: Actor, job: Job, type: string, payload: Record<string, unknown> = {}) => gm.send(type, { request_id: job.id, expected_revision: (await readDocument(emulatorTarget(), 'requests', job.id)).revision, ...payload });
const rows = (page: Page, list: string) => page.getByTestId(list).getByTestId('viewer-job');
const search = (page: Page) => page.getByRole('searchbox', { name: 'ค้นหางานหรือสถานที่' });

/** Another person on their own device; everything it gets is kept. */
async function another(browser: Browser, page: Page, key: AccountKey, path = '/'): Promise<{ readonly page: Page; readonly context: BrowserContext; readonly got: Received; readonly errors: string[] }> {
  const context = await browser.newContext({ baseURL: ORIGIN, viewport: page.viewportSize() });
  await keepLocal(context);
  const theirs = await context.newPage();
  const errors = watchErrors(theirs);
  const got = await watchReceived(theirs);
  await signInToShell(theirs, key, path);
  return { page: theirs, context, got, errors };
}
async function kept(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const stored = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map(({ url }) => url)));
    return JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, stored, databases: (await indexedDB.databases()).map(({ name }) => name), state: history.state as unknown });
  });
}

/** What people outside the team may ask for (ACL-MATRIX): nothing else, whatever address they type. */
const COLLECTIONS = ['access', 'content_pages', 'locations', 'viewer_jobs'];
const CALLS = [/^GET \/api\/viewer\/counts$/, /^GET \/api\/me$/, /^POST \/api\/me\/login$/, /^GET \/api\/requests\/[^/]+\/page$/, /^GET \/api\/public\/contact$/];

for (const key of ['viewer', 'requester'] as const) {
  test(`${key}: on every page and every address, nothing of a confidential job, no person, no technician and no note is sent`, async ({ page, browser }) => {
    const tag = word();
    await signInToShell(page, 'gm');
    const gm = await actor(page);
    const place = { topic: 'asset_maintenance', location_id: 'loc-wh300' };
    const shown = await gm.gmTask(`ซ่อมประตูหน้า ${tag}`, { ...place, description: `รายละเอียดภายใน${tag}`, priority: 'urgent' });
    const counted = await gm.gmTask(`สั่งของให้ผู้บริหาร ${tag}`, { category: 'purchasing_bills' });
    const secret = await gm.gmTask(`เปลี่ยนกุญแจห้องนิรภัย ${tag}`, { ...place, mark_confidential: true, confidential_note: `เหตุผลลับ${tag}` });
    const staff = await gm.gmTask(`เงินเดือนใหม่ ${tag}`, { category: 'documents_admin', topic: 'admin_hr' });
    made.push(shown, counted, secret, staff);
    for (const job of [shown, secret]) {
      await act(gm, job, 'accept_request', { take_over: true });
      await act(gm, job, 'set_repair_details', { repair_type: 'water_pump', symptom: `อาการ${tag}`, technician_name: `ช่างสมมติ${tag}`, technician_phone: '089-000-7777' });
      await gm.send('add_comment', { request_id: job.id, text: `คุยในทีม${tag}` });
      await act(gm, job, 'hold_request', { reason: `พักเพราะ${tag}` });
    }
    const never = [counted, secret, staff].flatMap(({ title, number }) => [title, number]);
    never.push(`รายละเอียดภายใน${tag}`, `เหตุผลลับ${tag}`, `อาการ${tag}`, `ช่างสมมติ${tag}`, '089-000-7777', `คุยในทีม${tag}`, `พักเพราะ${tag}`, account('gm').name, account('gm').email, account('admin').email);

    const { page: theirs, context, got, errors } = await another(browser, page, key);
    // The check reads the stream: the job they may see did come this way.
    await theirs.goto('/jobs');
    await search(theirs).fill(tag);
    await expect(rows(theirs, 'viewer-list')).toHaveCount(1);
    expect(got.text()).toContain(shown.title);
    for (const path of ['/', '/jobs', '/maintenance', '/team', `/requests/${shown.id}`]) {
      await theirs.goto(path);
      await expect(theirs.getByTestId('page').getByRole('heading', { level: 1 })).toBeVisible();
      await expect(theirs.getByText(/^กำลังโหลด/)).toHaveCount(0);
    }
    for (const path of ['/board', '/board/history?status=completed', '/maintenance/technicians', '/requests/new?type=gm_task&origin=gm_initiated', '/admin/users', '/admin/users/import', '/admin/sla', '/admin/trello', '/admin/calendars', '/admin/content', '/admin/health', '/admin/locations', '/admin/locations/loc-wh300', '/admin/qr']) {
      await theirs.goto(path);
      await expect(theirs.getByRole('heading', { level: 1, name: 'ไม่มีสิทธิ์เข้าหน้านี้' }), path).toBeVisible();
    }
    expect(errors.splice(0)).toEqual([]);
    for (const job of [counted, secret, staff]) {
      await theirs.goto(`/requests/${job.id}`);
      await expect(theirs.getByRole('heading', { level: 1, name: 'เปิดงานนี้ไม่ได้' })).toBeVisible();
    }
    // The API said no to each, as for a job that is not there.
    expect(errors.splice(0).filter((line) => !/404/.test(line))).toEqual([]);

    const sent = got.text();
    expect(never.filter((text) => sent.includes(text))).toEqual([]);
    const asked = got.asked();
    expect(asked.filter((name) => !COLLECTIONS.includes(name) && !CALLS.some((call) => call.test(name)))).toEqual([]);
    expect(asked).toContain('viewer_jobs');
    const device = await kept(theirs);
    for (const text of [...never, shown.title, shown.number]) expect(device).not.toContain(text);
    await context.close();
  });
}

test('made confidential while others look at it: gone from their next read, their page and the numbers; nothing sent after', async ({ page, browser }) => {
  const tag = word();
  await signInToShell(page, 'gm');
  const gm = await actor(page);
  const job = await gm.gmTask(`ย้ายตู้เอกสาร ${tag}`, { topic: 'asset_maintenance', location_id: 'loc-wh300' });
  made.push(job);
  await act(gm, job, 'accept_request', { take_over: true });

  const list = await another(browser, page, 'viewer', '/jobs');
  const detail = await another(browser, page, 'requester', `/requests/${job.id}`);
  await search(list.page).fill(tag);
  await expect(rows(list.page, 'viewer-list')).toHaveCount(1);
  await expect(detail.page.getByRole('heading', { level: 1, name: job.title })).toBeVisible();

  await act(gm, job, 'mark_confidential', { sensitivity_reason: 'personnel', keep_related_person_ids: [] });
  list.got.forget();
  detail.got.forget();
  await list.page.getByRole('button', { name: 'รีเฟรช' }).click();
  await expect(rows(list.page, 'viewer-list')).toHaveCount(0);
  await detail.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(detail.page.getByRole('heading', { level: 1, name: 'เปิดงานนี้ไม่ได้' })).toBeVisible();
  for (const { page: theirs, got } of [list, detail]) {
    await theirs.goto('/maintenance');
    await expect(theirs.getByRole('heading', { level: 1, name: 'งานซ่อมบำรุง' })).toBeVisible();
    await expect(theirs.getByText(/^กำลังโหลด/)).toHaveCount(0);
    await expect(theirs.locator('body')).not.toContainText(tag);
    expect(got.text()).not.toContain(job.title);
    expect(got.text()).not.toContain(job.number);
    expect(await kept(theirs)).not.toContain(tag);
  }
  expect(list.errors).toEqual([]);
  expect(detail.errors.filter((line) => !/404/.test(line))).toEqual([]);

  // The team still has it, marked, and with the same people as before: nobody was given a right to it.
  await page.goto('/board');
  await searchBox(page).fill(tag);
  await expect(card(page, job)).toContainText('ลับ');
  expect(await readDocument(emulatorTarget(), 'requests', job.id)).toMatchObject({ is_confidential: true, related_person_ids: [] });
  await list.context.close();
  await detail.context.close();
});

test('the whole way: made by one GM, seen by a reader, handed on, waiting, back, done by the other — and a confidential one beside it that nobody else ever sees', async ({ page, browser }) => {
  const tag = word();
  const title = `ซ่อมไฟทางเดิน ${tag}`;
  await signInToShell(page, 'gm', '/board');
  const secret = await (await actor(page)).gmTask(`เลิกจ้างผู้รับเหมา ${tag}`, { topic: 'asset_maintenance', mark_confidential: true, confidential_note: 'ยังไม่ประกาศ' });
  const reader = await another(browser, page, 'viewer', '/jobs');
  const other = await another(browser, page, 'admin', '/board');
  await search(reader.page).fill(tag);
  const readerSees = async (list: 'open' | 'finished', status: RegExp) => {
    await reader.page.goto('/jobs');
    if (list === 'finished') await reader.page.getByRole('button', { name: 'เสร็จแล้ว' }).or(reader.page.getByRole('link', { name: 'เสร็จแล้ว' })).first().click();
    await search(reader.page).fill(tag);
    await expect(rows(reader.page, 'viewer-list')).toHaveCount(1);
    await expect(rows(reader.page, 'viewer-list')).toContainText(status);
  };

  await (isMobileWidth(page) ? page.getByRole('main') : page.getByRole('banner')).getByRole('link', { name: 'สร้างงาน GM' }).click();
  const form = page.getByRole('dialog', { name: 'สร้างงาน GM' });
  await form.getByLabel('ชื่องาน').fill(title);
  await form.getByRole('combobox', { name: 'หมวดงาน' }).selectOption('assets_facilities');
  await form.getByRole('combobox', { name: 'หัวข้อ' }).selectOption({ label: '#ซ่อมบำรุง' });
  await form.getByRole('combobox', { name: 'สถานที่' }).selectOption({ label: 'FAC16' });
  await form.getByText('ไม่ลับ', { exact: true }).click();
  await form.getByRole('button', { name: 'สร้างงาน', exact: true }).click();
  await form.getByRole('button', { name: 'เสร็จ' }).click();
  await searchBox(page).fill(title);
  const mine = page.getByTestId('job-card').filter({ hasText: title });
  await expect(mine).toHaveCount(1);
  const job: Job = { id: (await mine.getAttribute('data-request'))!, number: String((await readDocument(emulatorTarget(), 'requests', (await mine.getAttribute('data-request'))!)).request_number), title };
  made.push(secret, job);
  const command = async (where: Page, name: string) => {
    await card(where, job).first().getByRole('button', { name: `คำสั่งงาน ${job.number}` }).click();
    await where.getByRole('menuitem', { name, exact: true }).click();
  };
  const inGroup = (where: Page, group: string) => where.locator(`[data-testid="board-group"][data-group="${group}"] [data-request="${job.id}"]`);
  await readerSees('open', /FAC16/);
  await command(page, 'รับงาน');
  await expect(inGroup(page, 'in_progress')).toBeVisible();

  await command(page, 'มอบหมาย');
  await page.getByRole('dialog', { name: 'มอบหมายงาน' }).getByRole('button', { name: new RegExp(account('admin').name) }).click();
  await searchBox(other.page).fill(title);
  // Not before the other board has it: a command on an older card is refused, and says so (U04).
  await expect(card(other.page, job)).toContainText(account('admin').name);
  await command(other.page, 'รอผู้อื่น');
  const wait = other.page.getByRole('dialog', { name: 'รอผู้อื่น' });
  await wait.getByRole('radio', { name: 'ผู้รับเหมา' }).check();
  await wait.getByLabel(/ชื่อ/).fill(`ร้านไฟ${tag}`);
  await wait.getByRole('button', { name: 'บันทึกว่ารอ' }).click();
  await expect(wait).toHaveCount(0);
  await expect(inGroup(other.page, 'waiting')).toBeVisible();
  await expect(inGroup(page, 'waiting')).toBeVisible();
  await readerSees('open', /รอ/);
  await command(page, 'กลับมาทำ');
  await expect(inGroup(other.page, 'in_progress')).toBeVisible();
  await command(other.page, 'เสร็จ');
  const done = other.page.getByRole('dialog', { name: 'งานเสร็จแล้ว' });
  await done.getByLabel('ผลที่ทำ').fill(`เปลี่ยนสายครบ${tag}`);
  await done.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
  await expect(inGroup(page, 'in_progress')).toHaveCount(0);
  await readerSees('finished', /เสร็จ/);

  const sent = reader.got.text();
  expect(sent).toContain(title);
  for (const text of [secret.title, secret.number, `ร้านไฟ${tag}`, `เปลี่ยนสายครบ${tag}`, account('gm').name, account('admin').name]) expect(sent).not.toContain(text);
  expect([...reader.errors, ...other.errors]).toEqual([]);
  await reader.context.close();
  await other.context.close();
});

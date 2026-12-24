// U08 (A23, SC-9, D-TP-69, design v3 A2) — the GM team's home page, a GM's own presence and pin, “ติดต่อทีม GM” and the
// Admin form of its text. The specs share one emulator: a test finds its own jobs by a word of its own, and numbers of
// the whole team are compared between two pages. What changes a person's profile or the contact page runs in one project
// each, so that two runs never write the same document. With U08_SCREENSHOTS_DIR set it also takes the pictures of
// docs/screenshots/U08.webp (`--workers=1`, one project per emulator).
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { DAY, HOUR, ago, card, cards, seedJob, type Job } from '../support/board';
import { actor } from '../support/commands';
import { account, horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, readDocument, removeDocument, writeDocument } from '../support/emulator';

const OUT = process.env.U08_SCREENSHOTS_DIR;
const look = { baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) };
test.use(look);
test.setTimeout(60_000);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-home=GM home', '02-over=over SLA chosen', '03-presence=own presence', '04-team=contact page', '05-content=admin form'].join('\n'));
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    return document.fonts.ready;
  });
  await page.screenshot({ path: join(OUT, testInfo.project.name, `${name}.png`), animations: 'disabled' });
  mkdirSync(join(`${OUT}-whole`, testInfo.project.name), { recursive: true });
  await page.screenshot({ path: join(`${OUT}-whole`, testInfo.project.name, `${name}.png`), animations: 'disabled', fullPage: true });
}
async function expectLayout(page: Page): Promise<void> {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}
/** The same page at every width of the plan, for a test that runs in one project. */
async function expectLayoutEverywhere(page: Page): Promise<void> {
  const before = page.viewportSize()!;
  for (const [width, height] of [[360, 640], [390, 844], [768, 1024], [1366, 768], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await expectLayout(page);
  }
  await page.setViewportSize(before);
}

const GM = 'a09.gm@tdfb.co';
const ADMIN = 'a09.admin@tdfb.co';
const nameOf = (key: 'gm' | 'admin') => account(key).name;
const wordOf = () => `H${randomUUID().slice(0, 5)}`;
const tile = (page: Page, key: string) => page.locator(`button[data-tile="${key}"]`);
const jobs = (page: Page) => page.getByTestId('home-jobs');
const person = (page: Page, id: string) => page.locator(`[data-testid="team-row"][data-person="${id}"]`);
const ready = (page: Page) => expect(tile(page, 'open').locator('strong')).toHaveText(/^\d+\+?$/, { timeout: 15_000 });
const mine = { status: 'in_progress', assignee_id: GM, assignee_label: 'คุณจีเอ็ม ทดสอบ', revision: 1 };
/** An SLA that ended `ms` ago; negative: still to come, and near. */
const slaEnded = (ms: number) => ({ sla: { clock: 'running', near_at: ago(DAY + Math.abs(ms)), due_at: ago(ms), overdue_at: ago(ms) } });

async function choose(page: Page, key: string): Promise<void> {
  await tile(page, key).click();
  await expect(tile(page, key)).toHaveAttribute('aria-pressed', 'true');
  await expect(jobs(page)).toHaveAttribute('data-list', key);
  const all = jobs(page).getByRole('button', { name: /^ดูทั้งหมด/ });
  if ((await all.count()) > 0) await all.click();
}

test('GM home: every number is the length of its own list and the number of the board', async ({ page, context }) => {
  test.skip(OUT !== undefined);
  const word = wordOf();
  const repair = await seedJob(word, 1, `งานซ่อม ${word}`, { ...mine, topic: 'asset_maintenance', location_id: 'loc-wh300' });
  const waiting = await seedJob(word, 2, `งานรอ ${word}`, { ...mine, status: 'waiting' });
  const nobody = await seedJob(word, 3, `งานใหม่ ${word}`, { revision: 1 });
  const held = await seedJob(word, 4, `งานพัก ${word}`, { ...mine, status: 'on_hold', assignee_id: ADMIN, handler_id: GM, handler_label: 'คุณจีเอ็ม ทดสอบ', stale: true });
  const secret = await seedJob(word, 5, `งานลับ ${word}`, { ...mine, is_confidential: true, viewer_disclosure: 'excluded' });
  const late = await seedJob(word, 8, `งานเกิน ${word}`, { ...mine, ...slaEnded(DAY) });
  const soon = await seedJob(word, 9, `งานใกล้ครบ ${word}`, { ...mine, ...slaEnded(-HOUR) });
  const done = await seedJob(word, 6, `งานจบ ${word}`, { ...mine, status: 'completed', completed_at: ago(HOUR) });
  await signInToShell(page, 'gm');
  await ready(page);
  await expect(page.getByRole('heading', { level: 1, name: 'ภาพรวมงาน GM' })).toBeVisible();
  await expect(tile(page, 'mine')).toHaveAttribute('aria-pressed', 'true');

  const lists: readonly (readonly [string, readonly Job[], readonly Job[]])[] = [
    ['mine', [repair, waiting, held, secret, late, soon], [nobody, done]],
    ['open', [repair, waiting, nobody, held, secret], [done]],
    ['waiting', [waiting], [repair, held]],
    ['on_hold', [held], [waiting]],
    ['unassigned', [nobody], [repair]],
    ['stale', [held], [repair]],
    ['over', [late], [soon, repair]],
    ['near', [soon], [late, repair]],
    ['repair', [repair], [waiting]],
  ];
  for (const [key, inside, outside] of lists) {
    await choose(page, key);
    for (const job of inside) await expect(card(page, job), `${key}: ${job.title}`).toHaveCount(1);
    for (const job of outside) await expect(card(page, job), `${key}: ${job.title}`).toHaveCount(0);
    // Other tests add jobs meanwhile: number and list are read at one moment.
    await expect(async () => {
      const [number, shown, folded] = await page.evaluate((name) => {
        const list = document.querySelector('[data-testid="home-jobs"]')!;
        return [document.querySelector(`button[data-tile="${name}"] strong`)!.textContent, list.querySelectorAll('[data-testid="job-card"]').length, /ดูทั้งหมด/.test(list.textContent ?? '')] as const;
      }, key);
      expect(folded).toBe(false);
      expect(Number.parseInt(number!, 10)).toBe(shown);
    }).toPass();
  }
  await expect(card(page, repair)).toContainText('WH300');
  await expectLayout(page);

  // The board, open at the same time, has the same number of open jobs.
  const board = await context.newPage();
  await board.goto('/board');
  await expect(async () => {
    const [here, there] = await Promise.all([tile(page, 'open').locator('strong').textContent(), board.getByTestId('open-count').textContent()]);
    expect(there).toContain(`${here} งานเปิด`);
  }).toPass({ timeout: 20_000 });
  await board.close();

  // A new job is there without reloading.
  await choose(page, 'unassigned');
  const fresh = await seedJob(word, 7, `งานเพิ่งเข้า ${word}`, { revision: 1 });
  await expect(card(page, fresh)).toBeVisible();
});

test('GM home: the links open the board on the same jobs', async ({ page }) => {
  test.skip(OUT !== undefined);
  const word = wordOf();
  const waiting = await seedJob(word, 1, `งานรอ ${word}`, { ...mine, status: 'waiting' });
  const other = await seedJob(word, 2, `งานใหม่ ${word}`, { revision: 1 });
  await signInToShell(page, 'gm');
  await ready(page);
  await choose(page, 'waiting');
  await jobs(page).getByRole('link', { name: 'เปิดในบอร์ด' }).click();
  await expect(page).toHaveURL(/\/board$/);
  await page.getByRole('searchbox', { name: /ค้นหางานในบอร์ด/ }).fill(word);
  await expect(card(page, waiting)).toBeVisible();
  await expect(card(page, other)).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('link', { name: 'เปิดบอร์ดตามผู้รับผิดชอบ' }).click();
  await expect(page.getByRole('group', { name: 'มุมมอง' }).locator('[aria-pressed="true"]')).toHaveText(/คน|ผู้รับผิดชอบ/);
});

test('GM home: on a small phone the chosen list comes into view', async ({ page }, testInfo) => {
  test.skip(OUT !== undefined || !testInfo.project.name.startsWith('mobile'));
  await signInToShell(page, 'gm');
  await ready(page);
  await tile(page, 'over').click();
  await expect(page.getByRole('heading', { level: 2, name: /^งานเกิน SLA/ })).toBeInViewport();
  // Not hidden behind the bars at the top and the bottom.
  const at = await page.locator('#home-jobs').evaluate((heading) => {
    const { left, top, height } = heading.getBoundingClientRect();
    return heading.contains(document.elementFromPoint(left + 5, top + height / 2));
  });
  expect(at).toBe(true);
});

test('GM home: a command on a card works as on the board', async ({ page }) => {
  test.skip(OUT !== undefined);
  await signInToShell(page, 'gm');
  const job = await (await actor(page)).gmTask(`งานคำสั่ง ${wordOf()}`, { topic: 'asset_it', assignee_id: GM });
  await ready(page);
  await choose(page, 'mine');
  await card(page, job).getByRole('button', { name: /คำสั่ง/ }).click();
  await page.getByRole('menuitem', { name: 'พักงาน' }).click();
  await expect(page.getByText(`พักงาน ${job.number} แล้ว`)).toBeVisible();
  await choose(page, 'on_hold');
  await expect(card(page, job)).toBeVisible();
});

test('a GM sets where they are, their leave, and the job they are on; another GM sees it at once', async ({ page, browser }, testInfo) => {
  test.skip(OUT !== undefined || testInfo.project.name !== 'mobile-390x844', 'writes the profile of one person');
  // Someone no other spec gives a job to: a person on leave is asked about first (U04).
  const id = account('logout').email;
  await writeDocument(emulatorTarget(), 'gm_profiles', id, { presence_status: { kind: 'unspecified' } });
  await signInToShell(page, 'logout');
  const job = await (await actor(page)).gmTask(`งานที่ทำอยู่ ${wordOf()}`, { topic: 'asset_it', assignee_id: id });
  await ready(page);
  const me = person(page, id);
  await expect(me).toContainText('(คุณ)');
  await expect(me).toContainText('ยังไม่ระบุว่าอยู่ที่ไหน');
  await expect(page.getByTestId('team-row').first()).toHaveAttribute('data-person', id);

  const other = await browser.newContext(look);
  await keepLocal(other);
  const colleague = await other.newPage();
  await signInToShell(colleague, 'admin');
  await ready(colleague);
  await expect(person(colleague, id)).toBeVisible();
  // Only their own.
  await expect(person(colleague, id).getByRole('button')).toHaveCount(0);

  await me.getByRole('button', { name: 'เปลี่ยนสถานะ' }).click();
  const sheet = page.getByRole('dialog', { name: 'ตอนนี้คุณอยู่ที่ไหน' });
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet.getByRole('alert').filter({ hasText: 'เลือกสถานะก่อนบันทึก' })).toBeVisible();
  await sheet.getByRole('radio', { name: 'อยู่ WH300', exact: true }).check();
  await expectLayoutEverywhere(page);
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(me).toContainText('อยู่ WH300');
  await expect(person(colleague, id)).toContainText('อยู่ WH300');

  // The job: pinned from its card, shown to the others, off again.
  await choose(page, 'mine');
  await card(page, job).getByRole('button', { name: /คำสั่ง/ }).click();
  if ((await page.getByRole('menuitem', { name: 'รับงาน' }).count()) > 0) {
    await page.getByRole('menuitem', { name: 'รับงาน' }).click();
    await expect(page.getByText(`รับงาน ${job.number} แล้ว`)).toBeVisible();
    await card(page, job).getByRole('button', { name: /คำสั่ง/ }).click();
  }
  await page.getByRole('menuitem', { name: 'ปักว่ากำลังทำ' }).click();
  await expect(me.getByTestId('current-work')).toHaveAttribute('data-work', 'pinned');
  await expect(person(colleague, id).getByTestId('current-work').getByRole('link', { name: job.title })).toBeVisible();
  await expect(me).toContainText('อยู่ WH300');
  await expectLayoutEverywhere(page);
  await me.getByRole('button', { name: 'เลิกปักงาน' }).click();
  await expect(page.getByText('เลิกปักงานแล้ว')).toBeVisible();
  await expect(me.getByTestId('current-work')).not.toHaveAttribute('data-work', 'pinned');

  // Leave, with its last day in พ.ศ.
  await me.getByRole('button', { name: 'เปลี่ยนสถานะ' }).click();
  await expect(sheet.getByRole('radio', { name: 'อยู่ WH300' })).toBeChecked();
  await sheet.getByRole('radio', { name: 'ลา', exact: true }).check();
  await sheet.getByLabel('ปี (พ.ศ.)').fill('2027');
  await expect(sheet).toContainText('ดูเหมือนเป็น ค.ศ.');
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('วันที่', { exact: true }).fill('31');
  await sheet.getByLabel('เดือน').selectOption({ label: 'ธันวาคม' });
  await sheet.getByLabel('ปี (พ.ศ.)').fill('2580');
  await expectLayoutEverywhere(page);
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(person(colleague, id)).toContainText('ลา ถึง 31 ธ.ค. 2580');
  expect(await readDocument(emulatorTarget(), 'gm_profiles', id)).toMatchObject({ leave_ends_on: '2037-12-31' });
  await other.close();
});

test('a profile that cannot be saved says so, and the sheet stays', async ({ page }) => {
  test.skip(OUT !== undefined);
  await signInToShell(page, 'gm');
  await ready(page);
  await page.route('**/api/gm/profile', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await person(page, GM).getByRole('button', { name: 'เปลี่ยนสถานะ' }).click();
  const sheet = page.getByRole('dialog', { name: 'ตอนนี้คุณอยู่ที่ไหน' });
  await sheet.getByRole('radio', { name: 'ออกนอกสถานที่', exact: true }).check();
  await sheet.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(sheet).toContainText('ยังไม่ทราบว่าบันทึกแล้วหรือไม่');
  await expect(sheet.getByRole('button', { name: 'ลองใหม่' })).toBeVisible();
  problems = problems.filter((line) => !/ERR_FAILED/.test(line));
});

test('the contact page: written by the GM Admin, read by everyone; someone else’s change is not overwritten unasked', async ({ page, browser }, testInfo) => {
  test.skip(OUT !== undefined || testInfo.project.name !== 'mobile-390x844', 'writes the one contact page');
  await removeDocument(emulatorTarget(), 'content_pages', 'team');
  await signInToShell(page, 'admin');
  await page.goto('/team');
  await expect(page.getByRole('heading', { name: 'ยังไม่มีข้อมูลติดต่อ' })).toBeVisible();
  await page.getByRole('link', { name: 'แก้เนื้อหาหน้านี้' }).click();
  const form = page.getByTestId('content-team');
  await expect(page.getByTestId('content-prelogin').getByLabel('เบอร์โทร').first()).toHaveValue('02-000-0000');

  const list = (name: string) => form.locator(`[data-list="${name}"]`);
  await list('duties').getByRole('button', { name: 'เพิ่มเรื่อง' }).click();
  await expect(list('duties').getByRole('textbox', { name: 'เรื่อง' })).toBeFocused();
  await page.keyboard.type('ดูแลอาคารและห้องประชุม');
  await list('contacts').getByRole('button', { name: 'เพิ่มช่องทาง' }).click();
  await list('contacts').getByLabel('ชื่อที่แสดง').fill('โทรหาทีม GM');
  await list('contacts').getByLabel('เบอร์โทร').fill('02-000-0000');
  await list('links').getByRole('button', { name: 'เพิ่มลิงก์' }).click();
  await list('links').getByLabel('ชื่อที่แสดง').fill('คู่มือห้องประชุม');
  await list('links').getByLabel(/^ลิงก์/).fill('example.com');
  for (const [question, answer] of [['ขอกุญแจได้ที่ไหน', 'ห้อง GM ชั้น 1\nจันทร์ถึงศุกร์'], ['แอร์ไม่เย็นทำอย่างไร', 'แจ้งทีม GM พร้อมชื่อห้อง']] as const) {
    await list('faq').getByRole('button', { name: 'เพิ่มคำถาม' }).click();
    await list('faq').getByRole('textbox', { name: 'คำถาม' }).last().fill(question);
    await list('faq').getByLabel('คำตอบ').last().fill(answer);
  }
  await form.getByRole('button', { name: 'บันทึกหน้าติดต่อทีม GM' }).click();
  await expect(form).toContainText('ลิงก์ต้องขึ้นต้นด้วย https:// หรือ tel:');
  await expect(list('links').getByLabel(/^ลิงก์/)).toBeFocused();
  await list('links').getByLabel(/^ลิงก์/).fill('https://example.com/rooms');
  await list('faq').getByRole('button', { name: 'เลื่อนขึ้น คำถามที่ 2' }).click();
  await expectLayoutEverywhere(page);
  await form.getByRole('button', { name: 'บันทึกหน้าติดต่อทีม GM' }).click();
  await expect(form.getByRole('status')).toContainText('บันทึกแล้ว');

  // A viewer reads it; a GM Admin's button is not theirs.
  const other = await browser.newContext(look);
  await keepLocal(other);
  const reader = await other.newPage();
  await signInToShell(reader, 'viewer');
  await reader.goto('/team');
  await expect(reader.getByRole('heading', { name: 'ดูแลอาคารและห้องประชุม' })).toBeVisible();
  await expect(reader.getByRole('link', { name: '02-000-0000' })).toHaveAttribute('href', 'tel:020000000');
  await expect(reader.getByRole('link', { name: 'คู่มือห้องประชุม' })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(reader.locator('summary')).toHaveText(['แอร์ไม่เย็นทำอย่างไร', 'ขอกุญแจได้ที่ไหน']);
  await expect(reader.getByText('จันทร์ถึงศุกร์')).toBeHidden();
  await reader.locator('summary').last().click();
  await expect(reader.getByText('จันทร์ถึงศุกร์')).toBeVisible();
  await expect(reader.getByRole('link', { name: 'แก้เนื้อหาหน้านี้' })).toHaveCount(0);
  await expectLayoutEverywhere(reader);
  await other.close();

  // Someone else saves; this form still has the old version.
  await writeDocument(emulatorTarget(), 'content_pages', 'team', { duties: [{ title: 'ของอีกคน' }], contacts: [], links: [], faq: [], updated_at: new Date() });
  await list('duties').getByRole('textbox', { name: 'เรื่อง' }).fill('ของฉัน');
  await form.getByRole('button', { name: 'บันทึกหน้าติดต่อทีม GM' }).click();
  await expect(form.getByRole('alert')).toContainText('ข้อความที่คุณพิมพ์ยังอยู่');
  await expect(list('duties').getByRole('textbox', { name: 'เรื่อง' })).toHaveValue('ของฉัน');
  expect(await readDocument(emulatorTarget(), 'content_pages', 'team')).toMatchObject({ duties: [{ title: 'ของอีกคน' }] });
  await form.getByRole('button', { name: 'บันทึกทับ' }).click();
  await expect(form.getByRole('status')).toContainText('บันทึกแล้ว');
  expect(await readDocument(emulatorTarget(), 'content_pages', 'team')).toMatchObject({ duties: [{ title: 'ของฉัน' }] });
  problems = problems.filter((line) => !line.includes('409'));
});

test('pictures', async ({ page, browser }, testInfo) => {
  test.skip(OUT === undefined, 'only with U08_SCREENSHOTS_DIR');
  test.setTimeout(120_000);
  const seed = (serial: number, title: string, over: Record<string, unknown>) => seedJob('GM-2570', serial, title, over);
  const him = { status: 'in_progress', assignee_id: ADMIN, assignee_label: nameOf('admin'), revision: 1 };
  await seed(1, 'ซ่อมแอร์ห้องประชุม', { ...mine, topic: 'asset_maintenance', priority: 'very_urgent', location_id: 'loc-fac16', ...slaEnded(DAY) });
  await seed(2, 'ซ่อมประตูโหลดสินค้า', { ...mine, topic: 'asset_maintenance', priority: 'urgent', location_id: 'loc-wh300', ...slaEnded(-HOUR) });
  await seed(3, 'ต่อสัญญาเช่าเครื่องถ่ายเอกสาร', { ...mine, topic: 'asset_lease', status: 'waiting', waiting_party_label: 'ฝ่ายบัญชี' });
  await seed(4, 'ตรวจระบบกล้องวงจรปิด', { ...him, topic: 'asset_it', location_id: 'loc-wh300' });
  await seed(5, 'เปลี่ยนไฟทางเดิน', { ...him, topic: 'asset_maintenance', status: 'on_hold', stale: true });
  await seed(6, 'จัดซื้อเก้าอี้สำนักงาน', { category: 'purchasing_bills', revision: 1 });
  await writeDocument(emulatorTarget(), 'gm_profiles', GM, { presence_status: { kind: 'at_location', location_id: 'loc-wh300' }, presence_updated_at: ago(60_000), focus_request_id: 'req-gm-2570-001' });
  await writeDocument(emulatorTarget(), 'gm_profiles', ADMIN, { presence_status: { kind: 'on_leave' }, presence_updated_at: ago(60_000), leave_ends_on: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10) });
  await writeDocument(emulatorTarget(), 'content_pages', 'team', {
    duties: [{ title: 'อาคารและห้องประชุม', detail: 'แอร์ ไฟ ประปา กุญแจ และการจองห้อง' }, { title: 'จัดซื้อและบิล', detail: 'ของใช้สำนักงานและค่าใช้จ่ายส่วนกลาง' }],
    contacts: [{ label: 'โทรหาทีม GM', phone: '02-000-0000', detail: 'จันทร์–ศุกร์ 08:30–17:30 น.' }],
    links: [{ label: 'คู่มือใช้ห้องประชุม', url: 'https://example.com/rooms' }],
    faq: [{ question: 'แอร์ไม่เย็นทำอย่างไร', answer: 'แจ้งทีม GM พร้อมชื่อห้อง' }, { question: 'ขอกุญแจได้ที่ไหน', answer: 'ห้อง GM ชั้น 1' }],
    updated_at: new Date(),
  });
  await signInToShell(page, 'gm');
  await ready(page);
  await expect(person(page, GM)).toContainText('อยู่ WH300');
  await expect(cards(page).first()).toBeVisible();
  await expectLayout(page);
  await shot(page, testInfo, '01-home');
  await choose(page, 'over');
  await shot(page, testInfo, '02-over');
  await person(page, GM).getByRole('button', { name: 'เปลี่ยนสถานะ' }).click();
  await shot(page, testInfo, '03-presence');
  await page.goto('/team');
  await page.locator('summary').first().click();
  await expectLayout(page);
  await shot(page, testInfo, '04-team');
  const other = await browser.newContext({ ...testInfo.project.use, ...look });
  await keepLocal(other);
  const admin = await other.newPage();
  await signInToShell(admin, 'admin');
  await admin.goto('/admin/content');
  await expect(admin.getByTestId('content-team').getByLabel('คำตอบ').first()).toHaveValue(/แอร์|แจ้ง/);
  await expectLayout(admin);
  await shot(admin, testInfo, '05-content');
  await other.close();
});

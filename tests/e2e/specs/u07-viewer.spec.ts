// U07 (D-TP-68, design v3 C1–C2) — the home page and the job list for everyone outside the GM team: jobs whose title may
// be read, numbers for the rest, nothing of a confidential job, nobody's name, no priority, no command. The specs
// share one emulator: a test finds its own jobs by a word of its own and compares numbers between pages. With
// U07_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/U07.webp (`--workers=1`).
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { DAY, HOUR, ago, seedJob } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, isMobileWidth, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { emulatorTarget, writeDocument, writeDocuments, type FixtureData } from '../support/emulator';

const OUT = process.env.U07_SCREENSHOTS_DIR;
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
  writeFileSync(join(OUT, 'labels.txt'), ['01-home=home', '02-found=home: search', '03-jobs=job list, open', '04-place=one place', '05-finished=finished', '06-job=one job'].join('\n'));
  if (name !== '06-job') await expect(page.getByRole('button', { name: 'รีเฟรช' })).toBeEnabled();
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

/** Jobs as the API leaves them in `viewer_jobs`; `word` is in every title. */
async function publish(word: string, jobs: readonly (readonly [string, FixtureData])[]): Promise<readonly string[]> {
  const documents = jobs.map(([title, over], index) => {
    const id = `req-u07-${word.toLowerCase()}-${index}`;
    return { id, data: { request_id: id, request_number: `V${word}-${index}`, summary_title: `${title}${OUT === undefined ? ` ${word}` : ''}`, category: 'assets_facilities', topic: 'asset_maintenance', status: 'queued', created_at: ago((index + 1) * DAY), last_updated_at: ago((index + 1) * HOUR), ...over } };
  });
  await writeDocuments(emulatorTarget(), 'viewer_jobs', documents);
  return documents.map(({ data }) => data.summary_title);
}
const wordOf = () => `U${randomUUID().slice(0, 5)}`;
const main = (page: Page) => page.getByTestId('page');
const placeCard = (page: Page, key: string) => page.locator(`[data-testid="place-card"][data-place="${key}"]`);
const rows = (page: Page, list: string) => page.getByTestId(list).getByTestId('viewer-job');
const search = (page: Page) => page.getByRole('searchbox', { name: 'ค้นหางานหรือสถานที่' });
const numberIn = (text: string) => Number(/\d+/.exec(text)?.[0] ?? NaN);

/** What the page asked for that is the GM team's. */
function watchGmReads(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const said = `${request.url()} ${decodeURIComponent((request.postData() ?? '').replaceAll('+', ' ').replaceAll(/%(?![0-9a-f]{2})/gi, ''))}`;
    if (/gm_request|request_summaries|gm_profiles|board_counters|\/api\/gm\//.test(said)) asked.push(request.url());
  });
  return asked;
}

for (const key of ['viewer', 'requester'] as const) {
  test(`${key}: home by place, by category and the latest; hidden jobs are a number, confidential ones nothing`, async ({ page }, testInfo) => {
    const word = wordOf();
    const [air, light, party, water] = await publish(word, [
      ['ซ่อมแอร์ห้องประชุม', { location_id: 'loc-fac17', status: 'in_progress', last_updated_at: new Date() }],
      ['เปลี่ยนหลอดไฟทางเดินชั้น 2', { location_id: 'loc-wh300' }],
      ['เตรียมกิจกรรมปีใหม่', { category: 'employee_activities', topic: 'none', location_id: 'loc-office195' }],
      ['ทำความสะอาดถังน้ำ', { topic: 'asset_cleaning', status: 'on_hold' }],
    ]);
    const lease = await seedJob(`UH${word}`, 1, `ต่อสัญญาเช่าโกดัง ${word}`, { topic: 'asset_lease', location_id: 'loc-wh300' });
    const secret = await seedJob(`UH${word}`, 2, `งานลับของทีม ${word}`, { is_confidential: true, viewer_disclosure: 'excluded' });
    const asked = watchGmReads(page);
    await signInToShell(page, key);
    await expect(page.getByRole('heading', { level: 1, name: 'วันนี้ GM กำลังดูแลอะไรอยู่?' })).toBeVisible();
    for (const place of ['loc-wh300', 'loc-fac16', 'loc-fac17', 'loc-office195', 'loc-cafe222', 'none']) await expect(placeCard(page, place)).toBeVisible();
    await expect(placeCard(page, 'loc-wh300')).toContainText(/WH300.*[1-9]\d*\+? งานเปิด/s);
    await expect(page.getByTestId('category-count')).toHaveCount(7);
    await expect(page.getByTestId('viewer-total')).toContainText(/^[1-9]\d*\+? งานเปิด$/);
    // The categories without titles are numbers, not links.
    await expect(page.locator('[data-testid="category-count"][data-category="assets_facilities"]').getByRole('link')).toHaveCount(1);
    await expect(page.locator('[data-testid="category-count"][data-category="purchasing_bills"]').getByRole('link')).toHaveCount(0);
    await expect(async () => {
      await writeDocument(emulatorTarget(), 'viewer_jobs', `req-u07-${word.toLowerCase()}-0`, { request_id: `req-u07-${word.toLowerCase()}-0`, request_number: `V${word}-0`, summary_title: air, category: 'assets_facilities', topic: 'asset_maintenance', location_id: 'loc-fac17', status: 'in_progress', created_at: ago(DAY), last_updated_at: new Date() });
      await page.getByRole('button', { name: 'รีเฟรช' }).click();
      await expect(rows(page, 'viewer-latest').filter({ hasText: air })).toContainText(/FAC17.*อัปเดตเมื่อ.*กำลังดำเนินการ/s, { timeout: 3_000 });
    }).toPass();
    expect(await rows(page, 'viewer-latest').count()).toBeLessThanOrEqual(5);
    await expectLayout(page);
    if (key === 'viewer') await shot(page, testInfo, '01-home');

    await search(page).fill(OUT === undefined ? word : 'wh300');
    if (OUT !== undefined) await shot(page, testInfo, '02-found');
    await search(page).fill(OUT === undefined ? word : `v${word}`);
    await expect(rows(page, 'viewer-found')).toHaveCount(4);
    for (const title of [air, light, party, water]) await expect(rows(page, 'viewer-found').filter({ hasText: title })).toHaveCount(1);
    await expect(rows(page, 'viewer-found').filter({ hasText: water })).toContainText('ส่วนกลาง');
    for (const hidden of [lease.title, lease.number, secret.title, secret.number, 'SLA', 'days', '@']) await expect(main(page)).not.toContainText(hidden);
    await expect(main(page).getByRole('button')).toHaveText(['รีเฟรช']);
    await search(page).fill('ไม่มีงานชื่อนี้แน่นอน');
    await expect(page.getByRole('heading', { name: 'ไม่พบงานเปิดที่ตรงกับคำค้น' })).toBeVisible();
    await page.getByRole('button', { name: 'ล้างการค้นหา' }).click();
    await expect(placeCard(page, 'loc-wh300')).toBeVisible();
    expect(asked).toEqual([]);
  });
}

test('viewer: a place on the home page opens its jobs; the list filters, searches and is found as it was left', async ({ page, browser }, testInfo) => {
  const gmContext = await browser.newContext({ ...look, viewport: testInfo.project.use.viewport ?? null });
  await keepLocal(gmContext);
  const gmPage = await gmContext.newPage();
  const gmPerson = await signInToShell(gmPage, 'gm', '/board');
  const word = wordOf();
  const gm = await actor(gmPage);
  // A job of the API's own, so that its page opens; very urgent, and the GM has it: a viewer learns neither.
  const real = await gm.gmTask(OUT === undefined ? `ซ่อมประตูโหลดสินค้า ${word}` : 'ซ่อมประตูโหลดสินค้า', { topic: 'asset_maintenance', location_id: 'loc-fac16', priority: 'very_urgent', description: 'รายละเอียดภายใน' });
  await gmContext.close();
  const [light, , finished] = await publish(word, [
    ['เปลี่ยนหลอดไฟทางเดินชั้น 2', { location_id: 'loc-fac16', status: 'waiting' }],
    ['เตรียมกิจกรรมปีใหม่', { category: 'employee_activities', topic: 'none', location_id: 'loc-fac16' }],
    ['เปลี่ยนก๊อกน้ำ', { location_id: 'loc-wh300', status: 'completed', completed_at: ago(HOUR) }],
    ['ซ่อมหลังคา', { location_id: 'loc-wh300', status: 'cancelled', cancelled_at: ago(HOUR) }],
  ]);
  const asked = watchGmReads(page);
  await signInToShell(page, 'viewer');
  await expect(placeCard(page, 'loc-fac16')).toContainText('งานเปิด');
  await placeCard(page, 'loc-fac16').getByRole('link').click();
  await expect(page).toHaveURL(/\/jobs\?place=loc-fac16$/);
  await expect(page.getByRole('heading', { level: 1, name: 'รายการงาน' })).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'สถานที่' })).toHaveValue('loc-fac16');
  await expect(rows(page, 'viewer-list').first()).toBeVisible();
  await expect(rows(page, 'viewer-list').filter({ hasNotText: 'FAC16' })).toHaveCount(0);
  await shot(page, testInfo, '04-place');

  await search(page).fill(OUT === undefined ? word : 'ประตูโหลดสินค้า');
  if (OUT === undefined) {
    await expect(rows(page, 'viewer-list')).toHaveCount(3);
    await page.getByRole('combobox', { name: 'หมวด' }).selectOption({ label: 'ทรัพย์สิน & อาคาร' });
    await expect(rows(page, 'viewer-list')).toHaveCount(2);
    await expect(rows(page, 'viewer-list').filter({ hasText: light ?? '' })).toContainText('รอผู้อื่น');
    await expect(page.getByTestId('viewer-shown')).toContainText(/^พบ 2 จาก \d+\+? งาน$/);
  }
  // What was chosen is not in the address.
  await expect(page).toHaveURL(/\/jobs\?place=loc-fac16$/);
  await expectLayout(page);

  await rows(page, 'viewer-list').getByRole('link', { name: real.title }).click();
  await expect(page.getByRole('heading', { level: 1, name: real.title })).toBeVisible();
  await expect(page.getByTestId('job-summary')).toContainText('FAC16');
  for (const hidden of [gmPerson.name, 'P1', 'Today', 'รายละเอียดภายใน', '@']) await expect(main(page)).not.toContainText(hidden);
  await shot(page, testInfo, '06-job');
  await page.goBack();
  await expect(search(page)).toHaveValue(OUT === undefined ? word : 'ประตูโหลดสินค้า');
  await expect(rows(page, 'viewer-list').filter({ hasText: real.title }).first()).toBeVisible();

  await page.getByRole('combobox', { name: 'สถานที่' }).selectOption({ label: 'ทุกสถานที่' });
  await page.getByRole('button', { name: 'เสร็จแล้ว', exact: true }).click();
  await search(page).fill(OUT === undefined ? word : '');
  if (OUT === undefined) await expect(rows(page, 'viewer-list')).toHaveCount(1);
  await expect(rows(page, 'viewer-list').filter({ hasText: finished ?? '' }).first()).toContainText('เสร็จเมื่อ');
  await expect(page.getByTestId('viewer-others')).toHaveCount(0);
  await shot(page, testInfo, '05-finished');

  // From the menu it starts afresh, with the other jobs as numbers.
  const menu = page.getByRole('navigation', isMobileWidth(page) ? { name: 'เมนูหลักบนมือถือ' } : { name: 'เมนูหลัก', exact: true });
  await menu.getByRole('link', { name: 'รายการงาน' }).click();
  await expect(search(page)).toHaveValue('');
  await expect(page.getByRole('button', { name: 'กำลังดูแล', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page, 'viewer-list').first()).toBeVisible();
  await shot(page, testInfo, '03-jobs');
  await search(page).fill(`ไม่มีงาน ${word}`);
  await expect(page.getByRole('heading', { name: 'ไม่พบงานที่ตรงกับที่เลือก' })).toBeVisible();
  await page.getByRole('button', { name: 'ล้างการค้นหาและตัวกรอง' }).click();
  await expect(rows(page, 'viewer-list').first()).toBeVisible();
  expect(asked).toEqual([]);
});

test('viewer: the numbers of the home page are those of the list, and nothing read stays on the device', async ({ page }) => {
  const word = wordOf();
  await publish(word, [['ซ่อมพัดลมระบายอากาศ', { location_id: 'loc-cafe222' }]]);
  await seedJob(`UN${word}`, 1, `ซื้อกระดาษ ${word}`, { category: 'purchasing_bills' });
  await signInToShell(page, 'viewer');
  // Other tests add jobs meanwhile: the two pages are compared until they were read with nothing in between.
  await expect(async () => {
    await page.goto('/');
    const home = numberIn(await placeCard(page, 'loc-cafe222').innerText({ timeout: 5_000 }).then((text) => text.replace('Cafe 222', '')));
    const bills = numberIn(await page.locator('[data-testid="category-count"][data-category="purchasing_bills"] strong').innerText());
    await placeCard(page, 'loc-cafe222').getByRole('link').click();
    await expect(page.getByTestId('viewer-shown')).toContainText(`พบ ${home} จาก`, { timeout: 5_000 });
    await expect(rows(page, 'viewer-list')).toHaveCount(home, { timeout: 1_000 });
    await expect(page.getByTestId('viewer-others').getByRole('listitem').filter({ hasText: 'จัดซื้อ & บิล' })).toContainText(`${bills} งาน`, { timeout: 1_000 });
  }).toPass({ timeout: 40_000 });
  await search(page).fill(word);
  await expect(rows(page, 'viewer-list')).toHaveCount(1);
  const kept = await page.evaluate(async () => ({ local: { ...localStorage }, session: { ...sessionStorage }, caches: await caches.keys(), databases: (await indexedDB.databases()).map(({ name }) => name ?? ''), state: JSON.stringify(history.state) }));
  expect(kept.caches).toEqual([]);
  expect(kept.databases.filter((name) => name.startsWith('firestore'))).toEqual([]);
  expect(JSON.stringify(kept)).not.toContain(word);
});

test('viewer: a number that cannot be read is said to be unknown, not 0; offline keeps what was there', async ({ page }) => {
  await publish(wordOf(), [['ตรวจปั๊มน้ำ', {}]]);
  await page.route('**/api/viewer/counts', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"TEMPORARY"}' }));
  await signInToShell(page, 'viewer');
  await expect(page.getByText('โหลดจำนวนงานของหมวดอื่นไม่สำเร็จ')).toBeVisible();
  await expect(page.getByTestId('category-count')).toHaveCount(2);
  await expect(page.getByTestId('viewer-total')).toHaveCount(0);
  await page.unroute('**/api/viewer/counts');
  await page.getByRole('button', { name: 'รีเฟรช' }).click();
  await expect(page.getByTestId('category-count')).toHaveCount(7);

  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'รีเฟรช' }).click();
  await expect(page.getByRole('alert')).toContainText('โหลดข้อมูลไม่สำเร็จ', { timeout: 30_000 });
  await expect(page.getByTestId('category-count')).toHaveCount(7);
  await expect(page.getByText(/^ข้อมูล ณ /)).toBeVisible();
  await page.context().setOffline(false);
  // Both are what this test asked for.
  problems = problems.filter((line) => !/503|ERR_INTERNET_DISCONNECTED|ERR_BLOCKED_BY_CLIENT|Could not reach Cloud Firestore/.test(line));
});

test('GM: may open the job list and sees what everyone else sees; their own home page is not this one', async ({ page }) => {
  const word = wordOf();
  await publish(word, [['ซ่อมไฟหน้าอาคาร', { location_id: 'loc-wh300' }]]);
  const secret = await seedJob(`UG${word}`, 1, `งานลับ ${word}`, { is_confidential: true, viewer_disclosure: 'excluded' });
  await signInToShell(page, 'gm');
  await expect(page.getByRole('heading', { level: 1, name: 'วันนี้ทีม GM กำลังทำอะไร' })).toBeVisible();
  await expect(page.getByTestId('place-card')).toHaveCount(0);
  await page.goto('/jobs');
  await search(page).fill(word);
  await expect(rows(page, 'viewer-list')).toHaveCount(1);
  await expect(main(page)).not.toContainText(secret.number);
  if (!isMobileWidth(page)) await page.setViewportSize({ width: 1024, height: 768 });
  await expectLayout(page);
});

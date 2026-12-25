// M02 — `/admin/sla`: a suggestion is not in force, only confirmed cells are saved, nothing typed is lost and
// nobody's change is overwritten (D-TP-22/33). Each viewport project has its own topics, so the four run side
// by side on one emulator. With M02_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/M02.webp.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { horizontalOverflow, idToken, isMobileWidth, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';

const API = 'http://127.0.0.1:8787';
const OUT = process.env.M02_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });

const OWN: Readonly<Record<string, readonly [string, string][]>> = {
  'mobile-360x640': [['gov_fda', '#อย.'], ['gov_import', '#นำเข้า & ศุลกากร']],
  'mobile-390x844': [['gov_excise', '#สรรพสามิต'], ['gov_standard', '#มอก. & สคบ.']],
  'laptop-1366x768': [['gov_tax_license', '#ภาษี & ใบอนุญาต'], ['gov_safety', '#ความปลอดภัย & สุขอนามัย']],
  'desktop-1440x900': [['gov_brand_legal', '#แบรนด์ & กฎหมาย'], ['gov_grant', '#ทุน & BOI']],
};
const own = (testInfo: TestInfo, which: 0 | 1) => {
  const [code, name] = OWN[testInfo.project.name]![which]!;
  return { code, name };
};

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const cell = (page: Page, topic: string, priority: string) => page.getByTestId(`sla-${topic}-${priority}`);
const fields = (page: Page, priority: string) => page.getByRole('dialog').getByTestId(`edit-${priority}`);

async function openTopic(page: Page, topic: { readonly code: string; readonly name: string }): Promise<void> {
  await page.getByLabel('หมวด').selectOption({ label: 'ภาครัฐ & Compliance' });
  if (isMobileWidth(page)) {
    const details = page.locator('details', { hasText: topic.name });
    if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
  }
  await page.getByRole('button', { name: `ตั้งค่า SLA ของ ${topic.name}`, exact: true }).click();
  await expect(page.getByRole('dialog', { name: `SLA ของ ${topic.name}` })).toBeVisible();
}

/** A select cuts off what does not fit without a sign of it: the longest choice must fit its box. */
async function cutOffSelects(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d')!;
    return [...document.querySelectorAll('select')].flatMap((select) => {
      const style = getComputedStyle(select);
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      // 20px for the arrow.
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20;
      return [...select.options].filter((option) => pen.measureText(option.text).width > room).map((option) => option.text);
    });
  });
}

async function expectLayout(page: Page): Promise<void> {
  expect(await cutOffSelects(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  const dir = join(OUT, testInfo.project.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-page=SLA policies', '02-edit=one topic', '03-confirm=confirm', '04-saved=saved'].join('\n'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
}

test('suggestions are not in force; only what was switched on and confirmed is saved', async ({ page }, testInfo) => {
  const topic = own(testInfo, 0);
  const sent: unknown[] = [];
  page.on('request', (request) => {
    if (request.url() === `${API}/api/admin/commands` && request.method() === 'POST') sent.push(request.postDataJSON());
  });
  await signInToShell(page, 'admin', '/admin/sla');
  await expect(page.getByTestId('sla-count')).toContainText('จาก 20 ช่อง');
  await expect(cell(page, 'asset_maintenance', 'urgent')).toContainText('ยังไม่ตั้ง');
  await expect(cell(page, 'asset_maintenance', 'urgent')).toContainText('เสนอ: เสร็จใน 3 วันทำการ');
  await expectLayout(page);
  await shot(page, testInfo, '01-page');

  await openTopic(page, topic);
  const sheet = page.getByRole('dialog');
  for (const priority of ['very_urgent', 'urgent', 'important', 'normal', 'not_urgent']) await expect(fields(page, priority).getByRole('checkbox')).not.toBeChecked();
  await expectLayout(page);
  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(sheet).toContainText('ยังไม่มีอะไรเปลี่ยน');
  expect(sent).toEqual([]);

  // “No rush” has no suggestion: switched on without a target it is refused here, at its field.
  await fields(page, 'very_urgent').getByRole('checkbox').check();
  await fields(page, 'not_urgent').getByRole('checkbox').check();
  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(fields(page, 'not_urgent')).toContainText('กรอกจำนวนเต็ม 1–365 วัน');
  await expect(fields(page, 'not_urgent').getByLabel('เป้าหมาย')).toBeFocused();
  await fields(page, 'not_urgent').getByRole('checkbox').uncheck();
  await fields(page, 'urgent').getByRole('checkbox').check();
  await fields(page, 'urgent').getByLabel('เป้าหมาย').fill('8');
  await fields(page, 'urgent').getByLabel('หน่วย').selectOption({ label: 'ชั่วโมง' });
  await expect(fields(page, 'urgent')).toContainText('เสร็จใน 8 ชั่วโมง (นับเฉพาะวันทำการ)');
  await fields(page, 'very_urgent').scrollIntoViewIfNeeded();
  await shot(page, testInfo, '02-edit');

  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(sheet.getByRole('heading', { name: 'จะเปลี่ยน 2 ช่อง' })).toBeFocused();
  await expect(sheet.getByTestId('sla-changes').getByRole('listitem')).toHaveText([/P1 · Today.*เปิดใช้: เสร็จใน 1 วันทำการ/, /P2 · 3 days.*เปิดใช้: เสร็จใน 8 ชั่วโมง/]);
  expect(sent).toEqual([]);
  await expectLayout(page);
  await shot(page, testInfo, '03-confirm');
  await sheet.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('มีผลกับงานใหม่');
  await expect(cell(page, topic.code, 'very_urgent')).toContainText('เปิดใช้');
  await expect(cell(page, topic.code, 'urgent')).toContainText('เสร็จใน 8 ชั่วโมง');
  await expect(cell(page, topic.code, 'important')).toContainText('ยังไม่ตั้ง');
  await expect(page.getByRole('button', { name: `ตั้งค่า SLA ของ ${topic.name}`, exact: true })).toBeFocused();
  expect(sent).toHaveLength(1);
  await expectLayout(page);
  await shot(page, testInfo, '04-saved');

  await page.reload();
  await openTopic(page, topic);
  await expect(fields(page, 'urgent').getByLabel('เป้าหมาย')).toHaveValue('8');
  await fields(page, 'urgent').getByRole('checkbox').uncheck();
  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(sheet.getByTestId('sla-changes')).toContainText('ปิดใช้: งานใหม่จะไม่มี SLA');
  await expect(sheet.getByTestId('sla-changes')).toContainText('เดิม: เสร็จใน 8 ชั่วโมง');
  await sheet.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(cell(page, topic.code, 'urgent')).toContainText('ปิดอยู่');
});

test('changed by someone else meanwhile: not overwritten, what was typed stays; no answer: tried again as the same command', async ({ page }, testInfo) => {
  const topic = own(testInfo, 1);
  await signInToShell(page, 'admin', '/admin/sla');
  await openTopic(page, topic);
  const sheet = page.getByRole('dialog');
  await fields(page, 'important').getByRole('checkbox').check();
  await fields(page, 'important').getByLabel('เป้าหมาย').fill('4');

  const terms = { topic: topic.code, milestone_type: 'completion', amount: 6, amount_unit: 'days', unit: 'business_days', enabled: true };
  const other = await fetch(`${API}/api/admin/commands`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await idToken(page)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ command_id: randomUUID(), type: 'set_sla_policies', payload: { policies: ['important', 'normal'].map((priority) => ({ ...terms, priority })) } }),
  });
  expect(other.status, await other.text()).toBe(200);

  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await sheet.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(sheet.getByTestId('not-saved')).toContainText('มีคนแก้นโยบายของหัวข้อนี้');
  await expect(fields(page, 'important').getByLabel('เป้าหมาย')).toHaveValue('4');
  await expect(fields(page, 'normal').getByLabel('เป้าหมาย')).toHaveValue('6');
  await expectLayout(page);
  await sheet.getByRole('button', { name: 'ตรวจก่อนบันทึก' }).click();
  await expect(sheet.getByTestId('sla-changes').getByRole('listitem')).toHaveText([/เปลี่ยนเป็น: เสร็จใน 4 วันทำการ.*เดิม: เสร็จใน 6 วันทำการ/]);

  const ids: string[] = [];
  await page.route(`${API}/api/admin/commands`, async (route) => {
    ids.push((route.request().postDataJSON() as { command_id: string }).command_id);
    // The first one is saved, but its answer never comes back.
    if (ids.length === 1) {
      await route.fetch();
      await route.abort();
    } else await route.continue();
  });
  await sheet.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(sheet.getByTestId('not-saved')).toContainText('เชื่อมต่อไม่ได้');
  await sheet.getByRole('button', { name: 'ยืนยันและบันทึก' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(cell(page, topic.code, 'important')).toContainText('เสร็จใน 4 วันทำการ');
  expect(ids[0]).toBe(ids[1]);
  // The refused and the cut-off request are what this test asked for.
  problems = problems.filter((line) => !/status of 409|ERR_FAILED/.test(line));
});

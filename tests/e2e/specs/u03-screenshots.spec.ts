// U03 — screenshots of the GM board as it ships, at the four sizes and at 1024 and 1536px, for
// docs/screenshots/U03.webp, and of the card alone (D-TP-49) for U03-card.webp. Runs only when U03_SCREENSHOTS_DIR is set. Motion is off; the jobs are made up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { DAY, HOUR, ago, cards, onlyMine, seedJob } from '../support/board';
import { isMobileWidth, keepLocal, signInToShell } from '../support/app';
import type { FixtureData } from '../support/emulator';

const OUT = process.env.U03_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', deviceScaleFactor: 2 });

const ME = { assignee_id: 'a09.gm@tdfb.co', assignee_label: 'คุณจีเอ็ม ทดสอบ' };
const PLOY = { assignee_id: 'u03.ploy@tdfb.co', assignee_label: 'คุณพลอย ทดสอบ' };
const jobs = (): readonly (readonly [string, FixtureData])[] => [
  ['ซ่อมแอร์ห้องประชุม', { priority: 'very_urgent', topic: 'asset_maintenance', location_id: 'loc-fac17', ...ME }],
  ['ซ่อมประตูโหลดสินค้า', { priority: 'urgent', topic: 'asset_maintenance', location_id: 'loc-wh300', ...ME }],
  ['ซ่อมกันสาดคลังสินค้า', { priority: 'urgent', topic: 'asset_maintenance', location_id: 'loc-wh300' }],
  ['จัดซื้อวัสดุแพ็กสินค้าเดือนมกราคมและเปรียบเทียบราคาจากสามร้าน', { category: 'purchasing_bills', topic: 'purch_supplies' }],
  ['จัดแฟ้มเอกสารพนักงาน', { status: 'in_progress', category: 'documents_admin', topic: 'admin_hr', is_confidential: true, priority: 'important', ...ME }],
  ['ต่อใบอนุญาต อย.', { status: 'in_progress', category: 'government_compliance', topic: 'gov_fda', stale: true, last_updated_at: ago(12 * DAY), ...PLOY }],
  ['เช็กระบบไฟฟ้า', { status: 'waiting', location_id: 'loc-fac16', waiting_on_label: 'ช่างไฟภายนอก', waiting_since: ago(3 * DAY), waiting_party_responded: true, ...ME }],
  ['ย้ายตู้เอกสารชั้น 2', { status: 'on_hold', location_id: 'loc-office195', hold_started_at: ago(2 * DAY), priority: 'not_urgent' }],
  ['เปลี่ยนหลอดไฟทางเดิน', { status: 'completed', location_id: 'loc-cafe222', completed_at: ago(HOUR), auto_close_due_at: new Date(Date.now() + 3 * DAY) }],
  ['ทำป้ายชื่อห้อง', { status: 'completed', completed_at: ago(4 * DAY), closed_at: ago(DAY) }],
  ['จองรถตู้', { status: 'cancelled', cancelled_at: ago(DAY) }],
];

const LABELS = ['01-list=GM board: by status', '02-filter=filter sheet', '03-person=by person', '04-columns=columns (desktop)', '05-columns-1024=columns at 1024px', '06-columns-1536=five columns at 1536px', '07-nothing=no match', '08-history=closed jobs'];

test.describe('@screenshots', () => {
  test.skip(OUT === undefined, 'set U03_SCREENSHOTS_DIR to take the screenshots');

  test('U03 board', async ({ context, page }, testInfo) => {
    test.setTimeout(60_000);
    await keepLocal(context);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const dir = join(OUT ?? '.', testInfo.project.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(OUT ?? '.', 'labels.txt'), LABELS.join('\n'));
    // As long as a real number, one digit per project.
    const prefix = `GM-${testInfo.project.name.replace(/\D/g, '').charAt(1)}`;
    for (const [index, [title, over]] of jobs().entries()) await seedJob(prefix, index + 1, title, over);
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
    };
    await signInToShell(page, 'gm');
    await page.goto('/board');
    await onlyMine(page, prefix);
    await expect(cards(page)).toHaveCount(8);
    await shot('01-list');
    await page.getByRole('button', { name: /^ตัวกรอง/ }).click();
    await shot('02-filter');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: isMobileWidth(page) ? 'ตามคน' : 'ตามผู้รับผิดชอบ' }).click();
    await shot('03-person');
    if (!isMobileWidth(page)) {
      const size = page.viewportSize();
      await page.getByRole('button', { name: 'กระดาน' }).click();
      await shot('04-columns');
      await page.setViewportSize({ width: 1024, height: 768 });
      await shot('05-columns-1024');
      await page.setViewportSize({ width: 1536, height: 864 });
      await shot('06-columns-1536');
      if (size !== null) await page.setViewportSize(size);
    }
    await page.getByRole('searchbox').fill('ไม่มีงานชื่อนี้');
    await expect(page.getByRole('heading', { name: 'ไม่พบงานที่ตรงกับตัวกรอง' })).toBeVisible();
    await shot('07-nothing');
    await page.goto('/board/history?status=completed');
    await expect(cards(page).first()).toBeVisible();
    await shot('08-history');
  });
});

test.describe('@screenshots card', () => {
  test.skip(OUT === undefined, 'set U03_SCREENSHOTS_DIR to take the screenshots');

  test('the card at the six widths and in its states', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440x900', 'the lab has its own width');
    const dir = join(OUT ?? '.', 'card');
    mkdirSync(dir, { recursive: true });
    for (const [name, query] of [
      ['358', 'width=358&columns=2'],
      ['328', 'width=328&columns=2'],
      ['250', 'width=250&columns=3'],
      ['228', 'width=228&columns=3'],
      ['200', 'width=200&columns=3'],
      ['1100', 'width=1100'],
      ['358-all', 'width=358&columns=2&status&sla&actions'],
      ['358-saving', 'width=358&columns=2&actions&saving'],
      ['328-long', 'width=328&columns=2&jobs=long'],
      ['1100-long', 'width=1100&jobs=long'],
    ] as const) {
      await page.goto(`http://127.0.0.1:4174/?${query}`);
      await expect(cards(page).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.locator('main').screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
    }
  });
});

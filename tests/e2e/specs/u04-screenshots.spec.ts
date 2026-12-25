// U04 — screenshots of the card commands as they ship, at the four sizes, for docs/screenshots/U04.webp.
// Runs only when U04_SCREENSHOTS_DIR is set. Motion is off; people and jobs are made up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { DAY, card, onlyMine, type Job } from '../support/board';
import { actor } from '../support/commands';
import { keepLocal, signInToShell } from '../support/app';
import { emulatorTarget, readDocument, writeDocument } from '../support/emulator';

const OUT = process.env.U04_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', deviceScaleFactor: 2 });

const LABELS = ['01-menu=card menu', '02-saved=saved (toast)', '03-waiting=waiting: person', '04-grant=waiting: confidential', '05-complete=done', '06-assign=assign', '07-leave=assign: on leave', '08-conflict=changed by someone else', '09-error=no answer'];

test.describe('@screenshots', () => {
  test.skip(OUT === undefined, 'set U04_SCREENSHOTS_DIR to take the screenshots');

  test('U04 card commands', async ({ context, page }, testInfo) => {
    test.setTimeout(90_000);
    await keepLocal(context);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const dir = join(OUT ?? '.', testInfo.project.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(OUT ?? '.', 'labels.txt'), LABELS.join('\n'));
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
    };
    await writeDocument(emulatorTarget(), 'gm_profiles', 'a10.gm.busy@tdfb.co', { presence_status: { kind: 'on_leave' }, presence_updated_at: new Date(), leave_ends_on: new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10) });
    await writeDocument(emulatorTarget(), 'gm_profiles', 'a09.admin@tdfb.co', { presence_status: { kind: 'at_location', location_id: 'loc-wh300' }, presence_updated_at: new Date() });
    await signInToShell(page, 'gm');
    const gm = await actor(page);
    const place = `ชั้น ${testInfo.project.name.replace(/\D/g, '')}`;
    const queued = await gm.gmTask(`ซ่อมแอร์ห้องประชุม ${place}`, { priority: 'very_urgent' });
    const going = await gm.gmTask(`ขอใบเสนอราคาเครื่องพิมพ์ ${place}`, { category: 'purchasing_bills' });
    const secret = await gm.gmTask(`เอกสารส่วนบุคคล ${place}`, { category: 'documents_admin', mark_confidential: true, confidential_note: 'ข้อมูลส่วนบุคคล' });
    for (const job of [going, secret]) await gm.send('accept_request', { request_id: job.id, expected_revision: 1, take_over: true });
    await page.goto('/board');
    await onlyMine(page, place);
    await expect(card(page, secret)).toBeVisible();
    const choose = async (job: Job, command: string) => {
      await card(page, job).getByRole('button', { name: /คำสั่งงาน/ }).click();
      await page.getByRole('menuitem', { name: command, exact: true }).click();
    };
    const sheet = page.getByRole('dialog');

    await card(page, queued).getByRole('button', { name: /คำสั่งงาน/ }).click();
    await shot('01-menu');
    await page.getByRole('menuitem', { name: 'รับงาน' }).click();
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(card(page, queued)).not.toHaveAttribute('aria-busy', 'true');
    await shot('02-saved');
    const wait = async (job: Job) => {
      await choose(job, 'รอผู้อื่น');
      await sheet.getByRole('radio', { name: 'พนักงาน' }).check();
      await sheet.getByRole('searchbox').fill('ผู้ขอ');
      await sheet.getByRole('button', { name: /คุณผู้ขอ/ }).click();
      await expect(sheet).toContainText('จะแจ้ง:');
    };
    await wait(going);
    await shot('03-waiting');
    await page.keyboard.press('Escape');
    await wait(secret);
    await sheet.getByTestId('grant').scrollIntoViewIfNeeded();
    await shot('04-grant');
    await page.keyboard.press('Escape');
    await choose(going, 'เสร็จ');
    await sheet.getByLabel('ผลที่ทำ').fill('ได้ใบเสนอราคาครบ 3 ร้านแล้ว');
    await shot('05-complete');
    await gm.send('assign_request', { request_id: going.id, expected_revision: 2, assignee_id: 'a09.admin@tdfb.co' });
    await expect(card(page, going)).toContainText('คุณแอดมิน');
    await sheet.getByRole('button', { name: 'บันทึกว่าเสร็จ' }).click();
    await expect(sheet.getByTestId('not-saved')).toBeVisible();
    await shot('08-conflict');
    await page.keyboard.press('Escape');
    await choose(going, 'มอบหมาย');
    await expect(sheet.getByRole('button', { name: /งานค้าง/ })).toBeVisible();
    await shot('06-assign');
    await sheet.getByRole('button', { name: /งานค้าง/ }).click();
    await shot('07-leave');
    await page.keyboard.press('Escape');
    await page.route('**/api/commands', (route) => route.abort('failed'));
    await choose(going, 'พักงาน');
    await expect(page.getByTestId('toast')).toBeVisible();
    await shot('09-error');
    expect((await readDocument(emulatorTarget(), 'requests', going.id)).status).toBe('in_progress');
  });
});

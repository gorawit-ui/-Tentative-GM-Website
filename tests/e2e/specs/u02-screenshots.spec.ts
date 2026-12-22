// U02 — screenshots of the two layouts as they ship (repair intake off), at the four sizes and at 1024px,
// for docs/screenshots/U02.webp. Runs only when U02_SCREENSHOTS_DIR is set. Motion is off.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { isMobileWidth, keepLocal, logout, signInToShell } from '../support/app';

const OUT = process.env.U02_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173' });

const SHOTS = [
  ['viewer', '01-viewer-home', '/', 'viewer: home'],
  ['viewer', '02-viewer-jobs', '/jobs', 'viewer: job list'],
  ['viewer', '03-viewer-maintenance', '/maintenance', 'viewer: maintenance'],
  ['viewer', '04-viewer-refused', '/board', 'viewer: GM board refused'],
  ['admin', '05-gm-home', '/', 'GM Admin: home'],
  ['admin', '06-gm-board', '/board', 'GM: team board'],
  ['admin', '07-gm-maintenance', '/maintenance', 'GM: maintenance'],
  ['admin', '08-admin-sla', '/admin/sla', 'Admin: SLA policy'],
  ['admin', '09-admin-trello', '/admin/trello', 'Admin: Trello registry'],
] as const;

test.describe('@screenshots', () => {
  test.skip(OUT === undefined, 'set U02_SCREENSHOTS_DIR to take the screenshots');

  test('U02 layouts', async ({ context, page }, testInfo) => {
    test.setTimeout(60_000);
    await keepLocal(context);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const dir = join(OUT ?? '.', testInfo.project.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(OUT ?? '.', 'labels.txt'), [...SHOTS.map(([, row, , label]) => `${row}=${label}`), '10-menu=GM Admin: more menu (mobile)'].join('\n'));
    let who = '';
    for (const [key, row, path] of SHOTS) {
      if (who !== key) {
        if (who !== '') {
          await logout(page);
          await expect(page).toHaveURL(/\/login$/);
        }
        await signInToShell(page, key);
        who = key;
      }
      await page.goto(path);
      await expect(page.getByTestId('page').getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `${row}.png`), animations: 'disabled' });
    }
    if (isMobileWidth(page)) await page.getByRole('button', { name: 'เมนูเพิ่มเติม' }).click();
    await page.screenshot({ path: join(dir, '10-menu.png'), animations: 'disabled' });
  });
});

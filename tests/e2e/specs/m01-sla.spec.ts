// M01 — the SLA badge on the GM board: a job made through the API under a policy the Admin saved, and
// stored standings that turn near and over by the clock. The policy uses a topic no other spec uses, and
// each viewport project its own priority.
// With M01_SCREENSHOTS_DIR set it also takes the pictures of docs/screenshots/M01.webp.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { HOUR, ago, card, onlyMine, seedJob } from '../support/board';
import { actor } from '../support/commands';
import { horizontalOverflow, idToken, keepLocal, signInToShell } from '../support/app';

const OUT = process.env.M01_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.beforeEach(async ({ context }) => void (await keepLocal(context)));

const TERMS = { milestone_type: 'completion', amount: 1, amount_unit: 'days', unit: 'continuous_24h' };
const running = (used: number) => ({
  ...TERMS,
  clock: 'running',
  elapsed_ms: 0,
  as_of: ago(used * HOUR),
  near_at: ago((used - 18) * HOUR),
  due_at: ago((used - 24) * HOUR),
  overdue_at: ago((used - 24) * HOUR - 1),
});

test('each card says how its SLA stands; none is no badge and no guess', async ({ page }, testInfo) => {
  const prefix = `M01-${testInfo.project.name.replace(/\D/g, '')}`;
  const [fine, near, over, paused, late, none] = await Promise.all([
    seedJob(prefix, 1, 'ต่อสัญญาอินเทอร์เน็ต', { status: 'in_progress', sla: running(2) }),
    seedJob(prefix, 2, 'ซ่อมปั๊มน้ำชั้น 1', { status: 'in_progress', priority: 'urgent', sla: running(20) }),
    seedJob(prefix, 3, 'แอร์ห้องประชุมไม่เย็น', { status: 'in_progress', priority: 'very_urgent', sla: running(30) }),
    seedJob(prefix, 4, 'เปลี่ยนหลอดไฟคลัง', { status: 'on_hold', hold_started_at: ago(HOUR), sla: { ...TERMS, clock: 'paused', elapsed_ms: HOUR, as_of: ago(HOUR) } }),
    seedJob(prefix, 5, 'ซ่อมประตูม้วน', { status: 'on_hold', hold_started_at: ago(HOUR), sla: { ...TERMS, clock: 'paused', elapsed_ms: 30 * HOUR, as_of: ago(HOUR), sla_breached_at: ago(6 * HOUR) } }),
    seedJob(prefix, 6, 'จัดเก็บเอกสาร', { status: 'in_progress' }),
  ]);
  await signInToShell(page, 'gm', '/board');
  await onlyMine(page, prefix);
  for (const [job, words] of [[fine, 'ตามกำหนด'], [near, 'ใกล้ครบ'], [over, 'เกิน SLA'], [paused, 'พัก SLA'], [late, 'เกิน SLA']] as const) await expect(card(page, job)).toContainText(words);
  await expect(card(page, none)).toBeVisible();
  await expect(card(page, none)).not.toContainText('SLA');
  await expect(page.locator('.gm-board-head')).not.toContainText('ยังไม่กำหนด SLA');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (OUT !== undefined) {
    const dir = join(OUT, testInfo.project.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(OUT, 'labels.txt'), '01-board=SLA badges');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(dir, '01-board.png'), animations: 'disabled' });
  }
});

test('a policy saved by the Admin gives the next job its SLA; a hold pauses it on the open board', async ({ page, browser }, testInfo) => {
  const priority = { 'mobile-360x640': 'very_urgent', 'mobile-390x844': 'urgent', 'laptop-1366x768': 'important' }[testInfo.project.name] ?? 'not_urgent';
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173' });
  await keepLocal(context);
  const adminPage = await context.newPage();
  await signInToShell(adminPage, 'admin');
  const saved = await fetch('http://127.0.0.1:8787/api/admin/commands', {
    method: 'POST',
    headers: { authorization: `Bearer ${await idToken(adminPage)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ command_id: randomUUID(), type: 'set_sla_policies', payload: { policies: [{ topic: 'asset_lease', priority, ...TERMS, enabled: true }] } }),
  });
  expect(saved.status, await saved.text()).toBe(200);
  await context.close();

  await signInToShell(page, 'gm');
  const gm = await actor(page);
  const job = await gm.gmTask(`ตรวจสัญญาเช่าห้อง ${testInfo.project.name}`, { topic: 'asset_lease', priority });
  await page.goto('/board');
  await onlyMine(page, job.number);
  await expect(card(page, job)).toContainText('ตามกำหนด');
  await gm.send('hold_request', { request_id: job.id, expected_revision: 1 });
  await expect(card(page, job)).toContainText('พัก SLA');
});

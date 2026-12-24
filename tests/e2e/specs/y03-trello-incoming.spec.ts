// Y03 (D-TP-5/28, D-TP-66) — what a person sees of the way back from Trello: what waits on a card on the job's page, who did
// what on Trello in its history, and the Admin's list of cards and labels to see to. No Trello and no worker here: how a
// change on a card gets into the job is in tests/emulator/trello-incoming.test.ts. With Y03_SCREENSHOTS_DIR it takes
// the pictures of docs/screenshots/Y03.webp.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { LABEL_MASTER } from '@gm/domain';
import { horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { actor } from '../support/commands';
import { emulatorTarget, readDocument, removeDocument, writeDocument } from '../support/emulator';

const OUT = process.env.Y03_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(60_000);

const hex = () => randomBytes(12).toString('hex');
let problems: string[] = [];
let boards: string[] = [];
let links: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
  [boards, links] = [[], []];
});
test.afterEach(async () => {
  // The other files see no board of this one.
  for (const id of boards) await removeDocument(emulatorTarget(), 'trello_boards', id);
  for (const id of links) await removeDocument(emulatorTarget(), 'trello_links', id);
  expect(problems).toEqual([]);
});

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-card=what waits on the card', '02-history=done on Trello', '03-admin=cards that wait', '04-labels=a label deleted on Trello'].join('\n'));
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


test('a card says what waits on it, the history who did it on Trello, and the Admin has the list', async ({ page, browser }, testInfo) => {
  const name = named('บอร์ดทีมหนึ่ง', testInfo);
  const boardId = await board(name);
  const { email: gmId } = await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(named('ซ่อมประตูห้องประชุม', testInfo), { category: 'assets_facilities', topic: 'asset_cleaning', board_id: boardId });
  links.push(job.id);
  // As the worker leaves it.
  const link = await readDocument(emulatorTarget(), 'trello_links', job.id);
  const card = { state: 'live', main: true, card_id: hex(), commented_revision: 1 };
  const waiting = { ...card, problems: ['MULTIPLE_CATEGORIES'], conflicts: [{ field: 'hold', code: 'INVALID_TRANSITION', at: 1 }], unmapped_members: 1 };
  await writeDocument(emulatorTarget(), 'trello_links', job.id, { ...link, attention: true, cards: { [boardId]: waiting } });
  await writeDocument(emulatorTarget(), 'scheduled_work', `trello_sync-${job.id}`, { kind: 'trello_sync', next_run_at: new Date(), attempts: 1, created_at: new Date(), request_id: job.id, state: 'done' });
  const event = (kind: string, over: object) => ({ kind, at: Date.now(), actor_id: 'system', via: 'trello', ...over });
  await writeDocument(emulatorTarget(), `requests/${job.id}/history`, 'r000002', event('words_changed', { revision: 2, trello_actor_id: gmId, changed_fields: ['summary_title'] }));
  await writeDocument(emulatorTarget(), `requests/${job.id}/history`, 'r000003', event('unassigned', { revision: 3, reason: 'REMOVED_ON_TRELLO' }));

  await page.goto(`/requests/${job.id}`);
  await expect(cardRow(page, name)).toContainText('มีการ์ดแล้ว');
  await expect(cardRow(page, name).getByTestId('card-waits')).toHaveText([/มากกว่าหนึ่งหมวด/, /Hold/, /1 คน/]);
  await cardRow(page, name).scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '01-card');
  const done = page.getByTestId('job-event');
  await expect(done.filter({ hasText: 'คุณจีเอ็ม ทดสอบ แก้ชื่องาน (จาก Trello)' })).toHaveCount(1);
  const released = done.filter({ hasText: 'งานกลับไปยังไม่มอบหมาย' });
  await expect(released).toContainText('สมาชิกบน Trello');
  await expect(released).not.toContainText('REMOVED');
  await released.scrollIntoViewIfNeeded();
  await shot(page, testInfo, '02-history');

  // The Admin's list, and a label somebody deleted on Trello.
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize(), ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
  await keepLocal(context);
  const admin = await context.newPage();
  await signInToShell(admin, 'admin', '/admin/trello');
  const item = admin.getByTestId('card-attention').filter({ hasText: job.number });
  await expect(item).toContainText(`${name}: การ์ดติดมากกว่าหนึ่งหมวด`);
  await item.scrollIntoViewIfNeeded();
  await expectLayout(admin);
  await shot(admin, testInfo, '03-admin');
  await writeDocument(emulatorTarget(), 'trello_boards', boardId, { ...(await readDocument(emulatorTarget(), 'trello_boards', boardId)), label_alerts: { urgent: 'deleted' } });
  await admin.reload();
  const row = admin.getByTestId('trello-board').filter({ has: admin.getByRole('heading', { name, exact: true }) });
  await expect(row.getByTestId('label-alerts')).toContainText('(ถูกลบ)');
  await row.scrollIntoViewIfNeeded();
  await expectLayout(admin);
  await shot(admin, testInfo, '04-labels');
  await context.close();
});

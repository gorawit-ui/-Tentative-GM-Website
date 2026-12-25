// Y04 (D-TP-5, D-TP-67) — what a person sees of cards that became jobs: who opened it, a card that is gone and the button
// for a new one, and the Admin's list of cards nobody can read. No Trello and no worker here: how a card becomes a job is
// in tests/emulator/trello-intake.test.ts. With Y04_SCREENSHOTS_DIR it takes the pictures of docs/screenshots/Y04.webp.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { LABEL_MASTER } from '@gm/domain';
import { horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { actor } from '../support/commands';
import { emulatorTarget, readDocument, removeDocument, writeDocument } from '../support/emulator';

const OUT = process.env.Y04_SCREENSHOTS_DIR;
test.use({ baseURL: 'http://127.0.0.1:5173', ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
test.setTimeout(60_000);

const hex = () => randomBytes(12).toString('hex');
let problems: string[] = [];
let boards: string[] = [];
let links: string[] = [];
let waiting: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
  [boards, links, waiting] = [[], [], []];
});
test.afterEach(async () => {
  // The other files see no board of this one.
  for (const id of boards) await removeDocument(emulatorTarget(), 'trello_boards', id);
  for (const id of waiting) await removeDocument(emulatorTarget(), 'trello_unclassified', id);
  for (const id of links) await removeDocument(emulatorTarget(), 'trello_links', id);
  expect(problems).toEqual([]);
});

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (OUT === undefined) return;
  mkdirSync(join(OUT, testInfo.project.name), { recursive: true });
  writeFileSync(join(OUT, 'labels.txt'), ['01-job=a job from a card', '02-history=its history', '03-lost=a card that is gone', '04-unclassified=cards nobody can read'].join('\n'));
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


test('a job says that it came from Trello, a card that is gone can be made anew, and the Admin has the cards nobody can read', async ({ page, browser }, testInfo) => {
  const name = named('บอร์ดทีมหนึ่ง', testInfo);
  const boardId = await board(name);
  await signInToShell(page, 'gm', '/board');
  const gm = await actor(page);
  const job = await gm.gmTask(named('ล้างแอร์ชั้นสอง', testInfo), { category: 'assets_facilities', topic: 'asset_cleaning', board_id: boardId });
  links.push(job.id);
  // As the worker leaves a job it made from a card.
  const target = emulatorTarget();
  const stored = await readDocument(target, 'requests', job.id);
  await writeDocument(target, 'requests', job.id, { ...stored, source: 'trello', created_by_id: 'system' });
  const link = await readDocument(target, 'trello_links', job.id);
  const card = { state: 'live', main: true, card_id: hex(), commented_revision: 1 };
  await writeDocument(target, 'trello_links', job.id, { ...link, cards: { [boardId]: card } });
  await writeDocument(target, 'scheduled_work', `trello_sync-${job.id}`, { kind: 'trello_sync', next_run_at: new Date(), attempts: 1, created_at: new Date(), request_id: job.id, state: 'done' });
  const history = await readDocument(target, `requests/${job.id}/history`, 'created');
  await writeDocument(target, `requests/${job.id}/history`, 'created', { ...history, actor_id: 'system', via: 'trello' });

  await page.goto(`/requests/${job.id}`);
  await expect(page.getByText('สมาชิกบน Trello', { exact: true }).first()).toBeVisible();
  await expect(cardRow(page, name)).toContainText('มีการ์ดแล้ว');
  await expect(cardRow(page, name).getByRole('button')).toHaveCount(0);
  await expectLayout(page);
  await shot(page, testInfo, '01-job');
  const made = page.getByTestId('job-event').filter({ hasText: 'การ์ดเข้ามาเป็นงาน' });
  await expect(made).toContainText('(จาก Trello)');
  await made.scrollIntoViewIfNeeded();
  await shot(page, testInfo, '02-history');

  // Somebody took the card away.
  await writeDocument(target, 'trello_links', job.id, { ...link, cards: { [boardId]: { ...card, state: 'lost' } } });
  await page.reload();
  await expect(cardRow(page, name)).toContainText('หาการ์ดบนบอร์ดนี้ไม่เจอ');
  await expect(cardRow(page, name)).not.toContainText('งานภายใน');
  await cardRow(page, name).scrollIntoViewIfNeeded();
  await expectLayout(page);
  await shot(page, testInfo, '03-lost');
  await cardRow(page, name).getByRole('button', { name: /สร้างการ์ดใหม่บนบอร์ดนี้/ }).click();
  await expect(cardRow(page, name)).toHaveAttribute('data-state', 'planned');
  await expect(cardRow(page, name).getByRole('button')).toHaveCount(0);
  expect((await readDocument(target, 'trello_links', job.id)).cards).toEqual({});

  const [open, secret] = [hex(), hex()];
  const title = named('ขอเปลี่ยนหลอดไฟและสั่งน้ำดื่ม', testInfo);
  await writeDocument(target, 'trello_unclassified', open, { board_id: boardId, problems: ['MULTIPLE_CATEGORIES'], title, is_confidential: false, found_at: new Date() });
  await writeDocument(target, 'trello_unclassified', secret, { board_id: boardId, problems: ['MULTIPLE_CATEGORIES'], is_confidential: true, found_at: new Date() });
  waiting.push(open, secret);
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize(), ...(OUT === undefined ? {} : { deviceScaleFactor: 2 }) });
  await keepLocal(context);
  const admin = await context.newPage();
  await signInToShell(admin, 'admin', '/admin/trello');
  const items = admin.getByTestId('card-unclassified').filter({ hasText: name });
  await expect(items).toHaveCount(2);
  await expect(items.filter({ hasText: title })).toContainText('มากกว่าหนึ่งหมวด');
  await expect(items.filter({ hasText: 'การ์ดลับ (ไม่แสดงชื่อ)' })).toHaveCount(1);
  await items.first().scrollIntoViewIfNeeded();
  await expectLayout(admin);
  await shot(admin, testInfo, '04-unclassified');
  await context.close();
});

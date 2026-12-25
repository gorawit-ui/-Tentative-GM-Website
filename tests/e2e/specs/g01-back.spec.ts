// G01 (Part 5 “ย้อนกลับ”, FU-77) — back from a job, the page is as it was left: the same list, groups opened or shown in
// full, and the same place on it. A new visit from the menu starts from the beginning.
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { DAY, HOUR, ago, card, removeJobs, searchBox, seedJobs, type Job } from '../support/board';
import { actor } from '../support/commands';
import { keepLocal, signInToShell, watchErrors } from '../support/app';

test.use({ baseURL: 'http://127.0.0.1:5173' });
test.setTimeout(60_000);

let problems: string[] = [];
let made: Pick<Job, 'id'>[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(async () => {
  await removeJobs(made);
  made = [];
  expect(problems).toEqual([]);
});

const prefix = () => `BK${randomUUID().slice(0, 6).toUpperCase()}`;
async function seed(word: string, count: number, over: Parameters<typeof seedJobs>[0][number][3] = {}): Promise<void> {
  await seedJobs(Array.from({ length: count }, (_, index) => [word, index + 1, `งานทดสอบการกลับ ${index + 1}`, over] as const));
  made.push(...Array.from({ length: count }, (_, index) => ({ id: `req-${word}-${String(index + 1).padStart(3, '0')}`.toLowerCase() })));
}
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** To the end of the page, into a job, and back. */
async function thereAndBack(page: Page, job: Job): Promise<number> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 40));
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(200);
  // Clicked where it is: Playwright's own click would scroll to it first.
  await card(page, job).getByRole('link', { name: job.title }).evaluate((link: HTMLElement) => link.click());
  await expect(page.getByRole('heading', { level: 1, name: job.title })).toBeInViewport();
  await page.goBack();
  return before;
}

/**
 * `thereAndBack` ends where it began. All specs share the lists of the home page and of finished jobs: a job that another
 * one adds or takes away meanwhile moves the page, so then it is done once more.
 */
async function samePlace(page: Page, job: Job, asBefore: () => Promise<void>): Promise<void> {
  await expect(async () => {
    const before = await thereAndBack(page, job);
    await asBefore();
    await expect.poll(() => scrollY(page), { timeout: 4_000 }).toBe(before);
  }).toPass({ timeout: 40_000 });
}

test('the board: a group shown in full and one that was folded', async ({ page }) => {
  const word = prefix();
  await seed(word, 14);
  await signInToShell(page, 'gm', '/board');
  const job = await (await actor(page)).gmTask(`${word} งานที่เปิดดู`);
  made.push(job);
  // By person: folding groups on every screen; on a desktop the columns are the first choice.
  await page.getByRole('group', { name: 'มุมมอง' }).getByRole('button', { name: /^ตาม(คน|ผู้รับผิดชอบ)$/ }).click();
  await searchBox(page).fill(word);
  const cards = page.getByTestId('job-card');
  const nobody = page.locator('[data-testid="board-group"][data-group="none"]');
  await expect(cards).toHaveCount(11);
  await page.getByRole('button', { name: /^ดูงานทั้งหมด 14 งาน/ }).click();
  await expect(cards).toHaveCount(15);
  const before = await thereAndBack(page, job);
  await expect(searchBox(page)).toHaveValue(word);
  await expect(cards).toHaveCount(15);
  await expect.poll(() => scrollY(page)).toBe(before);

  await nobody.getByRole('button', { expanded: true }).first().click();
  await expect(cards).toHaveCount(1);
  await card(page, job).getByRole('link', { name: job.title }).click();
  await expect(page.getByRole('heading', { level: 1, name: job.title })).toBeVisible();
  await page.goBack();
  await expect(card(page, job)).toBeVisible();
  await expect(cards).toHaveCount(1);
});

test('the home page: the list that was chosen, in full; from the menu it is “ของฉัน” again', async ({ page }) => {
  const word = prefix();
  // More than the ten shown at first.
  await seed(word, 12, { status: 'on_hold', assignee_id: 'a09.gm@tdfb.co', assignee_label: 'คุณจีเอ็ม ทดสอบ', created_at: ago(DAY), last_updated_at: ago(HOUR) });
  // The team is under the list and comes later: until it is there, the page is too short to go back to the end.
  await page.route('**/api/gm/members', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await signInToShell(page, 'gm');
  const gm = await actor(page);
  const job = await gm.gmTask(`${word} งานที่เปิดดู`);
  made.push(job);
  await gm.send('hold_request', { request_id: job.id, expected_revision: 1, reason: 'รอก่อน' });
  const list = page.getByTestId('home-jobs');
  await page.locator('button[data-tile="on_hold"]').click();
  await expect(list).toHaveAttribute('data-list', 'on_hold');
  await list.getByRole('button', { name: /^ดูทั้งหมด/ }).click();
  await expect(card(page, job)).toBeVisible();
  await expect(page.getByTestId('team-row').first()).toBeVisible();
  await samePlace(page, job, async () => {
    await expect(list).toHaveAttribute('data-list', 'on_hold');
    await expect(card(page, job)).toBeVisible();
    await expect(page.getByTestId('team-row').first()).toBeVisible();
  });

  // Another visit, from another page.
  await page.locator('a[href="/board"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL('/board');
  await page.getByRole('link', { name: 'ภาพรวม' }).filter({ visible: true }).first().click();
  await expect(list).toHaveAttribute('data-list', 'mine');
});

test('finished jobs: the same place on the list', async ({ page }) => {
  const word = prefix();
  await signInToShell(page, 'gm');
  const gm = await actor(page);
  const job = await gm.gmTask(`${word} งานที่เปิดดู`);
  made.push(job);
  await gm.send('cancel_request', { request_id: job.id, expected_revision: 1, reason: 'ซ้ำ' });
  await seed(word, 12, { status: 'cancelled', cancelled_at: ago(HOUR), closed_at: ago(HOUR), awaiting_confirmation: false });
  await page.goto('/board/history?status=cancelled');
  await expect(card(page, job)).toBeVisible();
  await samePlace(page, job, () => expect(card(page, job)).toBeVisible());
});

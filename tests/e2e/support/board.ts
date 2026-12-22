// U03 — jobs for the GM board specs, written as the API stores them (`gm_request_summaries`, Timestamps).
// The four projects share one emulator: each test uses its own prefix in the job number and finds its jobs
// with the search box.
import { expect, type Page } from '@playwright/test';
import { emulatorTarget, writeDocument, type FixtureData } from './emulator';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const ago = (ms: number) => new Date(Date.now() - ms);

export interface Job {
  readonly id: string;
  readonly number: string;
  readonly title: string;
}

export async function seedJob(prefix: string, serial: number, title: string, over: FixtureData = {}): Promise<Job> {
  const number = `${prefix}-${String(serial).padStart(3, '0')}`;
  const id = `req-${number.toLowerCase()}`;
  const status = (over.status as string | undefined) ?? 'queued';
  await writeDocument(emulatorTarget(), 'gm_request_summaries', id, {
    request_id: id,
    request_number: number,
    summary_title: title,
    type: 'gm_task',
    category: 'assets_facilities',
    priority: 'normal',
    viewer_disclosure: 'count_only',
    source: 'web',
    origin: 'gm_initiated',
    status,
    awaiting_confirmation: status === 'completed' && over.closed_at === undefined,
    is_confidential: false,
    created_at: ago(serial * HOUR),
    last_updated_at: ago(serial * HOUR),
    watcher_count: 0,
    stale: false,
    ...over,
  });
  return { id, number, title };
}

export const card = (page: Page, job: Job) => page.locator(`[data-testid="job-card"][data-request="${job.id}"]`);
export const cards = (page: Page) => page.getByTestId('job-card');
export const searchBox = (page: Page) => page.getByRole('searchbox', { name: /ค้นหางานในบอร์ด/ });

/** The board with only this test's jobs on it. */
export async function onlyMine(page: Page, prefix: string): Promise<void> {
  await expect(page.getByTestId('open-count')).toHaveText(/\d+\+? งานเปิด/, { timeout: 15_000 });
  await searchBox(page).fill(prefix);
}

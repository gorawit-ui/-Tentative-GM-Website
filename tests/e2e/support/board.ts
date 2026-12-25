// U03 — jobs for the GM board specs, written as the API stores them (`gm_request_summaries`, Timestamps).
// The four projects share one emulator: each test uses its own prefix in the job number and finds its jobs
// with the search box.
import { expect, type Page } from '@playwright/test';
import { emulatorTarget, removeDocument, writeDocument, writeDocuments, type FixtureData } from './emulator';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const ago = (ms: number) => new Date(Date.now() - ms);

export interface Job {
  readonly id: string;
  readonly number: string;
  readonly title: string;
}

export async function seedJob(prefix: string, serial: number, title: string, over: FixtureData = {}): Promise<Job> {
  const { job, data } = jobFixture(prefix, serial, title, over);
  await writeDocument(emulatorTarget(), 'gm_request_summaries', job.id, data);
  return job;
}

/** Off the boards again: they load 200 open jobs, and all specs of a run share them. */
export async function removeJobs(jobs: readonly Pick<Job, 'id'>[]): Promise<void> {
  for (const { id } of jobs) for (const collection of ['gm_request_summaries', 'viewer_jobs']) await removeDocument(emulatorTarget(), collection, id);
}

/** Many jobs at once, as in one commit. */
export async function seedJobs(jobs: readonly Parameters<typeof seedJob>[]): Promise<void> {
  await writeDocuments(emulatorTarget(), 'gm_request_summaries', jobs.map((job) => jobFixture(...job)).map(({ job, data }) => ({ id: job.id, data })));
}

function jobFixture(prefix: string, serial: number, title: string, over: FixtureData = {}): { readonly job: Job; readonly data: FixtureData } {
  const number = `${prefix}-${String(serial).padStart(3, '0')}`;
  const id = `req-${number.toLowerCase()}`;
  const status = (over.status as string | undefined) ?? 'queued';
  const data = {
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
  };
  return { job: { id, number, title }, data };
}

export const card = (page: Page, job: Job) => page.locator(`[data-testid="job-card"][data-request="${job.id}"]`);
export const cards = (page: Page) => page.getByTestId('job-card');
export const searchBox = (page: Page) => page.getByRole('searchbox', { name: /ค้นหางานในบอร์ด/ });

/** The board with only this test's jobs on it. */
export async function onlyMine(page: Page, prefix: string): Promise<void> {
  await expect(page.getByTestId('open-count')).toHaveText(/\d+\+? งานเปิด/, { timeout: 15_000 });
  await searchBox(page).fill(prefix);
}

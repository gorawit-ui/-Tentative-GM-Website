// FU-89 (D-TP-80, Part 6 §6.9/§6.13) — the day's copy of the database, started by the tick there is, on the Firestore
// emulator with a stand-in for Firestore's Admin API. One copy a day whatever goes wrong on the way: an answer that got
// lost, two workers, a copy that fails, one that hangs, somebody else's export or an import going on.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MINUTE_MS } from '@gm/time';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { localAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { BACKUP_STATE_PATH } from '../../apps/worker/src/jobs/backup';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runJob } from '../../apps/worker/src/scheduled-work';
import { runTick } from '../../apps/worker/src/tick';
import { blockedHosts } from '../rules/network-guard';
import { captureLogs, type LogCapture } from './support/api-harness';
import { startFakeFirestoreAdmin, type FakeFirestoreAdmin } from './support/fake-firestore-admin';
import { TEST_MAX_ATTEMPTS, clearFirestore, emulatorClient, readDoc, writeDoc, type EmulatorClient } from './support/firestore-client-store';

const PROJECT = 'gm-example-dev';
const BUCKET = 'gm-example-backup';
const TOKEN = 'ya29.not-a-real-token';
const JOB = 'scheduled_work/backup-2027-01-11';
const at = (iso: string) => Date.parse(iso);
const NIGHT = at('2027-01-11T03:00:20+07:00');

let google: FakeFirestoreAdmin;
let worker: EmulatorClient;
let logs: LogCapture;
let now = NIGHT;

const directories = { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() };
const deps = (withBackup = true): WorkerDeps => ({
  store: adminWorkerStore(worker.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
  adapter: localAdapter(consoleWorkerLogger),
  now: () => now,
  newLeaseId: () => randomUUID(),
  log: consoleWorkerLogger,
  jobHandlers: workerJobHandlers(directories, undefined, withBackup ? { apiBaseUrl: google.apiBaseUrl, projectId: PROJECT, bucket: BUCKET, accessToken: async () => TOKEN, timeoutMs: 2_000 } : undefined),
});
const tick = async (minutesLater = 0) => {
  now += minutesLater * MINUTE_MS;
  await runTick(deps());
};
const job = () => readDoc(worker.db, JOB);
const state = () => readDoc(worker.db, BACKUP_STATE_PATH);
const uris = () => google.operations.map(({ metadata }) => metadata.outputUriPrefix);
const starts = () => google.calls.filter(({ method }) => method === 'POST').length;

beforeAll(async () => {
  google = await startFakeFirestoreAdmin(PROJECT);
  worker = emulatorClient();
  logs = captureLogs();
});
afterAll(async () => {
  logs.stop();
  await worker.close();
  await google.close();
  expect(blockedHosts).toEqual([]);
});
beforeEach(async () => {
  now = NIGHT;
  google.reset();
  await clearFirestore();
});

describe('one copy a day, from the tick there is', () => {
  it('waits for 03:00, asks for the whole database at one moment, and says when it is there', async () => {
    now = at('2027-01-11T00:15:00+07:00');
    await tick();
    expect(await job()).toMatchObject({ kind: 'backup', state: 'scheduled', next_run_at: at('2027-01-11T03:00:00+07:00') });
    expect(google.calls).toEqual([]);

    now = NIGHT;
    await tick();
    expect(google.operations).toHaveLength(1);
    // The whole database (no list of collections), at the last whole minute, to our own place in the bucket.
    expect(google.operations[0]!.metadata).toMatchObject({ outputUriPrefix: `gs://${BUCKET}/firestore/2027-01-11-1`, snapshotTime: '2027-01-10T20:00:00.000Z' });
    expect(google.calls.every(({ authorization }) => authorization === `Bearer ${TOKEN}`)).toBe(true);
    expect(await job()).toMatchObject({ state: 'scheduled', attempts: 0 });
    expect(await state()).toBeUndefined();

    // Still running at the next tick: no second one, no attempt used.
    await tick(15);
    expect(starts()).toBe(1);
    expect(await job()).toMatchObject({ state: 'scheduled', attempts: 0 });

    google.finish('SUCCESSFUL');
    await tick(15);
    expect(await job()).toMatchObject({ state: 'done' });
    expect(await state()).toEqual({ snapshot_at: at('2027-01-11T03:00:00+07:00'), completed_at: now, prefix: 'firestore/2027-01-11-1' });

    // The rest of the day: nothing more.
    for (let index = 0; index < 4; index += 1) await tick(60);
    expect(starts()).toBe(1);
  });

  it('a worker without a backup bucket makes no job at all', async () => {
    await runTick(deps(false));
    expect(await job()).toBeUndefined();
  });

  it('switched on in the afternoon, the first copy is made at once', async () => {
    now = at('2027-01-11T14:00:30+07:00');
    await tick();
    expect(uris()).toEqual([`gs://${BUCKET}/firestore/2027-01-11-1`]);
  });
});

describe('never a second copy of the same thing', () => {
  it('the answer to the start got lost → the next attempt finds the copy by its name', async () => {
    google.answer('POST', { kind: 'lost' });
    await tick();
    expect(google.operations).toHaveLength(1);
    expect(await job()).toMatchObject({ state: 'scheduled', last_error_code: 'EXPORT_NO_ANSWER' });
    google.finish('SUCCESSFUL');
    await tick(15);
    expect(starts()).toBe(1);
    expect(await job()).toMatchObject({ state: 'done' });
    expect((await state())?.prefix).toBe('firestore/2027-01-11-1');
  });

  it('two workers at the same time: one of them asks', async () => {
    now = at('2027-01-11T02:45:00+07:00');
    await tick();
    now = NIGHT;
    const results = await Promise.all([runJob(deps(), 'backup-2027-01-11'), runJob(deps(), 'backup-2027-01-11')]);
    expect(results.sort()).toEqual(['rescheduled', 'skipped']);
    expect(starts()).toBe(1);
  });

  it.each([
    ['somebody’s own export', 'Export', 'gs://elsewhere/by-hand'],
    ['an import: a restore is going on', 'Import', undefined],
  ] as const)('does not start next to %s; afterwards it does', async (_what, kind, uri) => {
    // On the second page of the list, behind what is long over.
    google.add('Export', 'SUCCESSFUL', `gs://${BUCKET}/firestore/2027-01-09-1`);
    google.add('Index', 'PROCESSING');
    google.add(kind, 'PROCESSING', uri);
    await tick();
    expect(starts()).toBe(0);
    expect(await job()).toMatchObject({ state: 'scheduled', last_error_code: 'EXPORT_ALREADY_RUNNING' });
    google.finish('SUCCESSFUL');
    await tick(15);
    expect(starts()).toBe(1);
  });

  it('after a restore the job knows nothing of the copy made in the morning: the next has another name', async () => {
    google.add('Export', 'SUCCESSFUL', `gs://${BUCKET}/firestore/2027-01-11-1`);
    await tick();
    expect(uris().at(-1)).toBe(`gs://${BUCKET}/firestore/2027-01-11-2`);
  });
});

describe('what goes wrong is seen', () => {
  it('a copy that fails is tried again under another name, three times a day at most; the last good one stays named', async () => {
    const yesterday = { snapshot_at: NIGHT - 24 * 60 * MINUTE_MS, completed_at: NIGHT - 23 * 60 * MINUTE_MS, prefix: 'firestore/2027-01-10-1' };
    await writeDoc(worker.db, BACKUP_STATE_PATH, yesterday);
    for (let index = 0; index < 20; index += 1) {
      await tick(15);
      if (google.operations.length > 0 && google.operations.at(-1)!.done !== true) google.finish(index % 2 === 0 ? 'FAILED' : 'CANCELLED');
    }
    expect(uris()).toEqual([1, 2, 3].map((sequence) => `gs://${BUCKET}/firestore/2027-01-11-${sequence}`));
    expect(await job()).toMatchObject({ state: 'failed', last_error_code: 'EXPORT_FAILED' });
    expect(await state()).toEqual(yesterday);
    // The next night is another job.
    now = at('2027-01-12T03:00:20+07:00');
    await tick();
    expect(uris().at(-1)).toBe(`gs://${BUCKET}/firestore/2027-01-12-1`);
  });

  it('one that never finishes fails after six hours', async () => {
    await tick();
    for (let index = 0; index < 24; index += 1) await tick(15);
    expect(await job()).toMatchObject({ state: 'scheduled' });
    await tick(15);
    expect(await job()).toMatchObject({ state: 'failed', last_error_code: 'EXPORT_NEVER_FINISHED' });
    expect(starts()).toBe(1);
  });

  it('no right to export: the code of it, the bounded number of attempts, and nothing of the answer in the log', async () => {
    google.answer('POST', ...Array.from({ length: 9 }, () => ({ kind: 'http', status: 403 }) as const));
    for (let index = 0; index < 24; index += 1) await tick(15);
    expect(await job()).toMatchObject({ state: 'failed', attempts: 5, last_error_code: 'EXPORT_HTTP_403' });
    expect(starts()).toBe(5);
    const written = logs.lines.join('\n');
    expect(written).toContain('EXPORT_HTTP_403');
    for (const secret of [TOKEN, PROJECT, BUCKET]) expect(written).not.toContain(secret);
  });

  it('the right is given in the meantime → the same night still gets its copy', async () => {
    google.answer('POST', ...Array.from({ length: 4 }, () => ({ kind: 'http', status: 403 }) as const));
    for (let index = 0; index < 24; index += 1) await tick(15);
    expect(uris()).toEqual([`gs://${BUCKET}/firestore/2027-01-11-1`]);
  });

  it('a list that cannot be read starts nothing', async () => {
    google.answer('GET', { kind: 'http', status: 503 });
    await tick();
    expect(starts()).toBe(0);
    expect(await job()).toMatchObject({ state: 'scheduled', last_error_code: 'EXPORT_HTTP_503' });
  });

  it('a job of a day that is over makes no copy: that of today has its own', async () => {
    await writeDoc(worker.db, 'scheduled_work/backup-2027-01-09', { kind: 'backup', state: 'scheduled', next_run_at: NIGHT - MINUTE_MS, attempts: 0, business_date: '2027-01-09' });
    await tick();
    expect(await readDoc(worker.db, 'scheduled_work/backup-2027-01-09')).toMatchObject({ state: 'superseded' });
    expect(uris()).toEqual([`gs://${BUCKET}/firestore/2027-01-11-1`]);
  });
});

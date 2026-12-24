// M04 (B09, D-TP-30, D-TP-70, D-TP-71, PRD §6.9) — the morning digest on the emulators, from real jobs with a real SLA: one
// message per GM per working day at the Admin's morning time, from the one tick there is; what it says is what is true
// when it goes; nobody outside the GM team gets one; a retry, a second worker, an outage or a closed day never makes two.
// Emulator only (demo-* project): the adapters are the local one, a fake Slack on 127.0.0.1 or a stand-in for e-mail.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DeliveryOutcome } from '@gm/domain';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { channelRouter, disabledAdapter, localAdapter, sandboxAdapter, type DigestMessage, type NotificationAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { slackAdapter } from '../../apps/worker/src/slack';
import { runTick } from '../../apps/worker/src/tick';
import { blockedHosts } from '../rules/network-guard';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { startFakeSlack } from './support/fake-slack';
import { TEST_MAX_ATTEMPTS, clearFirestore, emulatorClient, readCollection, readDoc, type EmulatorClient } from './support/firestore-client-store';

const bkk = (local: string) => Date.parse(`${local}+07:00`);
/** Monday 11 January 2027. With one business day of SLA, a job made now is near on Tuesday 03:00 and due Tuesday 09:00. */
const MONDAY = bkk('2027-01-11T09:00:00');
const TUE = (time: string) => bkk(`2027-01-12T${time}:00`);
const WED = (time: string) => bkk(`2027-01-13T${time}:00`);
const BASE = 'https://gm.example.test';

const GM1 = 'm04.gm.one@tdfb.co';
const GM2 = 'm04.gm.two@tdfb.co';
const ADMIN = 'm04.admin@tdfb.co';
const VIEWER = 'm04.viewer@tdfb.co';
const NAMES: Readonly<Record<string, string>> = { [GM1]: 'คุณจีเอ็ม หนึ่ง', [GM2]: 'คุณจีเอ็ม สอง', [ADMIN]: 'คุณแอดมิน สาม', [VIEWER]: 'คุณคนนอกทีม' };
const ROLES: Readonly<Record<string, string>> = { [GM1]: 'gm_staff', [GM2]: 'gm_staff', [ADMIN]: 'gm_admin', [VIEWER]: 'viewer' };
const TITLE = 'ซ่อมปั๊มน้ำ WH300';
const SECRET = 'เรื่องลับห้ามหลุด';

const directories = { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() };
const tokens = new Map<string, string>();
let harness: ApiHarness;
let workerA: EmulatorClient;
let workerB: EmulatorClient;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
let now = MONDAY;
const setNow = (instant: number) => {
  now = instant;
  harness.setNow(instant);
};

const digests: DigestMessage[] = [];
const accept = async (id: string): Promise<DeliveryOutcome> => ({ kind: 'accepted', providerId: `test-${id}` });
let answer: (id: string) => Promise<DeliveryOutcome> = accept;
/** Other notices (a job given to someone…) go to the local adapter and are not what is counted here. */
const recording: NotificationAdapter = {
  send: (message) => {
    if (!('digest' in message)) return localAdapter(consoleWorkerLogger).send(message);
    digests.push(message);
    return answer(message.outboxId);
  },
};

const deps = (adapter: NotificationAdapter = recording, worker: EmulatorClient = workerA): WorkerDeps => ({
  store: adminWorkerStore(worker.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
  adapter,
  now: () => now,
  newLeaseId: () => randomUUID(),
  log: consoleWorkerLogger,
  jobHandlers: workerJobHandlers(directories),
});
/** The Scheduler calls at these times and at no other. */
async function ticks(times: readonly number[], adapter?: NotificationAdapter): Promise<void> {
  for (const time of times) {
    setNow(time);
    expect(await runTick(deps(adapter))).toMatchObject({ ran: true });
  }
}
const everyQuarter = (from: number, to: number) => Array.from({ length: (to - from) / 900_000 + 1 }, (_, index) => from + index * 900_000);

/** Who was told, and which jobs in which group. */
const told = () => digests.map(({ address, digest }) => [address, digest.businessDate, Object.fromEntries(digest.groups.map((group) => [group.key, group.jobs.map((job) => job.requestId)]))]);
const entries = async () => [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.event_kind === 'digest');
const entryOf = async (who: string) => (await entries()).filter((entry) => entry.recipient_id === who);
const job = (date: string) => readDoc(harness.db, `scheduled_work/digest-${date}`);

async function post(who: string, path: string, type: string, payload: Record<string, unknown>): Promise<Record<string, any>> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens.get(who) ?? ''}`, 'content-type': 'application/json' },
    body: JSON.stringify({ command_id: randomUUID(), type, payload }),
  });
  const body = (await response.json()) as Record<string, any>;
  expect(response.status, `${type}: ${JSON.stringify(body)}`).toBe(200);
  return body;
}
async function act(id: string, type: string, payload: Record<string, unknown> = {}, who = GM1): Promise<void> {
  const expected = (await readDoc(harness.db, `requests/${id}`))?.revision;
  await post(who, '/api/commands', type, { request_id: id, expected_revision: expected, ...payload });
}
/** A job of `who`, made now (Monday 09:00 unless moved) with one business day of SLA. */
async function newJob(over: Record<string, unknown> = {}, who = GM1): Promise<string> {
  const payload = { summary_title: TITLE, category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', sensitivity_subject: 'general', ...over };
  return (await post(who, '/api/commands', 'create_gm_task', payload)).result.request_id as string;
}

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(MONDAY);
  workerA = emulatorClient();
  workerB = emulatorClient();
  await clearAuth();
  for (const personId of Object.keys(ROLES)) tokens.set(personId, '');
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-m04-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => Promise.reject(new CommandRejected('CATALOG_NOT_READY', 'unused')) },
      ...directories,
      taskQueue: { enqueue: async () => undefined },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  logs?.stop();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await harness?.close();
  await workerA?.close();
  await workerB?.close();
});

const setCalendar = (holidays: readonly string[]) => harness.db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays });

beforeEach(async () => {
  setNow(MONDAY);
  digests.length = 0;
  answer = accept;
  await clearFirestore();
  for (const [personId, role] of Object.entries(ROLES)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
    await harness.db.doc(`people/${personId}`).set({ email: personId, name: NAMES[personId], role, active: true });
  }
  await harness.db.doc('settings/routing').set({ default_owner_by_type: { maintenance: GM1, document_request: GM1 } });
  await setCalendar([]);
  const cell = { topic: 'asset_maintenance', priority: 'urgent', milestone_type: 'completion', amount: 1, amount_unit: 'days', unit: 'business_days', enabled: true };
  await post(ADMIN, '/api/admin/commands', 'set_sla_policies', { policies: [cell] });
});

describe('one message per GM per working day', () => {
  it('a day of ticks: nothing before 09:00, one at 09:00, nothing after; the next day says how it is then', async () => {
    const id = await newJob();
    await ticks(everyQuarter(TUE('00:00'), TUE('08:45')));
    expect(digests).toEqual([]);
    expect(await job('2027-01-12')).toMatchObject({ kind: 'digest', state: 'scheduled', next_run_at: TUE('09:00') });
    // Nobody is written to while it waits, and the tick has nothing to do.
    expect(await entries()).toEqual([]);
    setNow(TUE('08:45'));
    expect(await runTick(deps())).toMatchObject({ ran: true, jobs: { done: 0, retried: 0, failed: 0 } });

    // Due at 09:00 exactly is not late yet (M01).
    await ticks(everyQuarter(TUE('09:00'), TUE('12:00')));
    expect(told()).toEqual([[GM1, '2027-01-12', { near: [id] }]]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'done' });

    await ticks([WED('00:00'), WED('09:00'), WED('09:15')]);
    expect(told().slice(1)).toEqual([[GM1, '2027-01-13', { over: [id] }]]);
  });

  it('made late on Monday, so due on Tuesday afternoon: told on Tuesday morning, before it is late', async () => {
    setNow(bkk('2027-01-11T16:00:00'));
    const id = await newJob();
    await ticks([TUE('00:00'), TUE('09:00'), WED('09:00')]);
    expect(told().map(([, date, groups]) => [date, groups])).toEqual([
      ['2027-01-12', { today: [id] }],
      ['2027-01-13', { over: [id] }],
    ]);
  });

  it('two workers at the same moment, and the job run again, still make one', async () => {
    await newJob();
    await ticks([TUE('00:00')]);
    setNow(TUE('09:00'));
    await Promise.all([runTick(deps()), runTick(deps(recording, workerB))]);
    expect(digests).toHaveLength(1);
    // As after a worker that died between sending and settling the job.
    await harness.db.doc('scheduled_work/digest-2027-01-12').update({ state: 'scheduled' });
    await ticks([TUE('09:30')]);
    expect(digests).toHaveLength(1);
    expect(await entryOf(GM1)).toHaveLength(1);
  });

  it('a closed day has none, and the next open day has it', async () => {
    const id = await newJob();
    await setCalendar(['2027-01-12']);
    await ticks([TUE('00:00'), TUE('09:00'), TUE('09:15')]);
    expect(digests).toEqual([]);
    expect(await entries()).toEqual([]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'done' });
    // The SLA copied Monday's calendar, so the holiday announced later does not move its due time (D-TP-55).
    await ticks([WED('00:00'), WED('09:00')]);
    expect(told()).toEqual([[GM1, '2027-01-13', { over: [id] }]]);
  });

  it('the worker was away over the morning: today’s goes out once when it is back', async () => {
    await newJob();
    await ticks([TUE('14:00'), TUE('14:15')]);
    expect(told().map(([who, date]) => [who, date])).toEqual([[GM1, '2027-01-12']]);
  });

  it('away since before the morning until the next day: that day’s is never sent, only the new one', async () => {
    await newJob();
    await ticks([TUE('00:00')]);
    await ticks([WED('00:15'), WED('09:00')]);
    expect(told().map(([who, date]) => [who, date])).toEqual([[GM1, '2027-01-13']]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'superseded' });
  });
});

describe('the time the Admin sets', () => {
  it('08:30 instead of 09:00', async () => {
    await newJob();
    await post(ADMIN, '/api/admin/commands', 'set_reminder_time', { working_morning_time: '08:30' });
    await ticks([TUE('00:00'), TUE('08:15')]);
    expect(digests).toEqual([]);
    await ticks([TUE('08:30'), TUE('09:00')]);
    expect(digests).toHaveLength(1);
  });

  it('made later while the day’s job waits: it goes at the new time, once', async () => {
    await newJob();
    await ticks([TUE('00:00')]);
    setNow(TUE('08:00'));
    await post(ADMIN, '/api/admin/commands', 'set_reminder_time', { working_morning_time: '10:00' });
    await ticks([TUE('09:00'), TUE('09:45')]);
    expect(digests).toEqual([]);
    await ticks([TUE('10:00'), TUE('10:15')]);
    expect(digests).toHaveLength(1);
  });

  it('no company calendar: tried again, then left for the Admin to see', async () => {
    await harness.db.doc('calendars/company').delete();
    await ticks([TUE('09:00')]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'scheduled', last_error_code: 'CALENDAR_NOT_CONFIGURED' });
    await setCalendar([]);
    await ticks([TUE('09:15')]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'done' });
  });
});

describe('who gets it (D-TP-30)', () => {
  it('the main owner and the one it was handed to; not another GM, and nobody outside the team', async () => {
    const [shared, own] = [await newJob(), await newJob({ summary_title: 'งานของสอง' }, GM2)];
    await act(shared, 'delegate_request', { handler_id: GM2 });
    await ticks([TUE('00:00'), TUE('09:00')]);
    expect(new Map(told().map(([who, , groups]) => [who, groups]))).toEqual(new Map([
      [GM1, { near: [shared] }],
      [GM2, { near: [shared, own] }],
    ]));
    // The Admin is a GM without a job of theirs; the viewer has no entry at all.
    expect(await entryOf(ADMIN)).toMatchObject([{ state: 'suppressed', last_error_code: 'NOTHING_TO_TELL' }]);
    expect(await entryOf(VIEWER)).toEqual([]);
  });

  it('D-TP-71: a job nobody has is told to the GM Admin, not to every GM; given to someone, it is theirs', async () => {
    const [left, other] = [await newJob({}, GM2), await newJob()];
    // GM2’s account is switched off: their job has no owner (D-A10-2).
    await post(ADMIN, '/api/admin/commands', 'set_person_active', { person_id: GM2, active: false, release_open_requests: 1 });
    expect(await readDoc(harness.db, `gm_request_summaries/${left}`)).toMatchObject({ is_assigned: false, status: 'queued' });
    expect(await readDoc(harness.db, `gm_request_summaries/${other}`)).toMatchObject({ is_assigned: true });
    await ticks([TUE('00:00'), TUE('09:00')]);
    expect(new Map(told().map(([who, , groups]) => [who, groups]))).toEqual(new Map([
      [ADMIN, { unassigned: [left] }],
      [GM1, { near: [other] }],
    ]));
    digests.length = 0;
    await act(left, 'assign_request', { assignee_id: GM1 }, ADMIN);
    await ticks([WED('00:00'), WED('09:00')]);
    expect(told().map(([who]) => who)).toEqual([GM1]);
    expect(told()[0]![2]).toEqual({ over: expect.arrayContaining([left, other]) });
  });

  it('a GM who is on leave gets none that day, and all of it when they are back', async () => {
    const id = await newJob();
    await harness.db.doc(`gm_profiles/${GM1}`).set({ presence_status: { kind: 'on_leave' }, presence_updated_at: new Date(MONDAY), leave_ends_on: '2027-01-12' });
    await ticks([TUE('00:00'), TUE('09:00')]);
    expect(digests).toEqual([]);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'suppressed', last_error_code: 'ON_LEAVE' }]);
    await ticks([WED('00:00'), WED('09:00')]);
    expect(told()).toEqual([[GM1, '2027-01-13', { over: [id] }]]);
  });

  it('an account switched off has no entry; one that left the team before a retry is not told', async () => {
    await newJob();
    await newJob({}, GM2);
    await harness.db.doc(`people/${GM2}`).update({ active: false });
    answer = async () => ({ kind: 'retryable', code: 'SLACK_UNREACHABLE' });
    await ticks([TUE('09:00')]);
    expect(await entryOf(GM2)).toEqual([]);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'pending', attempts: 1 }]);
    await harness.db.doc(`people/${GM1}`).update({ role: 'viewer' });
    digests.length = 0;
    await ticks([TUE('09:15')]);
    expect(digests).toEqual([]);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'suppressed', last_error_code: 'NO_ACCESS' }]);
  });
});

describe('sending it', () => {
  it('a failed send is tried again, with what is true then', async () => {
    const [first, second] = [await newJob(), await newJob({ summary_title: 'งานที่สอง' })];
    answer = async () => ({ kind: 'retryable', code: 'SLACK_UNREACHABLE' });
    await ticks([TUE('09:00')]);
    setNow(TUE('09:05'));
    await act(first, 'accept_request');
    await act(first, 'complete_request', { resolution_summary: 'เสร็จแล้ว' });
    answer = accept;
    await ticks([TUE('09:15'), TUE('09:30')]);
    expect(told().map(([, , groups]) => groups)).toEqual([{ near: [first, second] }, { over: [second] }]);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'provider_accepted', attempts: 2 }]);
  });

  it('everything was finished before the retry: nothing is sent', async () => {
    const id = await newJob();
    answer = async () => ({ kind: 'retryable', code: 'SLACK_UNREACHABLE' });
    await ticks([TUE('09:00')]);
    await act(id, 'cancel_request', { reason: 'ไม่ต้องทำแล้ว' });
    await ticks([TUE('09:15')]);
    expect(digests).toHaveLength(1);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'suppressed', last_error_code: 'NOTHING_TO_TELL' }]);
  });

  it('no answer from the provider: it may have arrived, so it is never sent a second time', async () => {
    await newJob();
    answer = async () => ({ kind: 'unknown', code: 'SLACK_TIMEOUT' });
    await ticks([TUE('09:00'), TUE('09:15'), TUE('12:00')]);
    expect(digests).toHaveLength(1);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'delivery_unknown', last_error_code: 'SLACK_TIMEOUT' }]);
  });

  it('still not sent when the day is over: dropped, the new day has its own', async () => {
    await newJob();
    answer = async () => ({ kind: 'deferred', code: 'EMAIL_CAP_REACHED', retryAt: WED('00:00') });
    await ticks([TUE('09:00')]);
    answer = accept;
    digests.length = 0;
    await ticks([WED('00:00'), WED('09:00')]);
    expect(told().map(([, date]) => date)).toEqual(['2027-01-13']);
    expect((await entryOf(GM1)).find((entry) => entry.business_date === '2027-01-12')).toMatchObject({ state: 'suppressed', last_error_code: 'DIGEST_OUTDATED' });
  });

  it('notifications switched off: failed once with the reason, for the Admin’s health page', async () => {
    await newJob();
    await ticks([TUE('09:00'), TUE('09:15')], disabledAdapter());
    expect(await entryOf(GM1)).toMatchObject([{ state: 'failed', last_error_code: 'CHANNEL_DISABLED', attempts: 1 }]);
    expect(await job('2027-01-12')).toMatchObject({ state: 'done' });
  });

  it('dev: only the sandbox list hears anything (D-A07-8)', async () => {
    await newJob();
    await newJob({}, GM2);
    await ticks([TUE('09:00')], sandboxAdapter(recording, { slackUserIds: new Set(), emails: new Set([GM2]) }));
    expect(told().map(([who]) => who)).toEqual([GM2]);
    expect(await entryOf(GM1)).toMatchObject([{ state: 'suppressed', last_error_code: 'NOT_IN_SANDBOX' }]);
  });
});

describe('what leaves the system (C3)', () => {
  it('in Slack: the title and the time of a general job, only the number of a confidential one; e-mail when Slack cannot', async () => {
    const [general, secret] = [await newJob(), await newJob({ summary_title: SECRET, category: 'documents_admin', topic: undefined, sensitivity_subject: 'contract' })];
    const numberOf = async (id: string) => String((await readDoc(harness.db, `requests/${id}`))?.request_number);
    const [openNumber, secretNumber] = [await numberOf(general), await numberOf(secret)];
    expect((await readDoc(harness.db, `gm_request_summaries/${secret}`))?.is_confidential).toBe(true);
    await harness.db.doc(`gm_request_summaries/${secret}`).update({ stale: true });
    await harness.db.doc(`people/${GM1}`).update({ slack_user_id: 'U0M04GMONE' });
    const slack = await startFakeSlack();
    try {
      const adapter = channelRouter({ slack: slackAdapter({ apiBaseUrl: slack.apiBaseUrl, token: 'xoxb-test', webBaseUrl: BASE, timeoutMs: 2_000 }, consoleWorkerLogger), email: recording });
      await ticks([TUE('09:00')], adapter);
      expect(slack.calls.map((call) => call.body)).toEqual([
        expect.objectContaining({
          channel: 'U0M04GMONE',
          text: [
            '*สรุปงาน 12 ม.ค. 2570* ใกล้ครบ SLA 1 · ไม่ขยับเกิน 3 วันทำการ 1',
            '',
            'ใกล้ครบ SLA',
            `• <${BASE}/requests/${general}|${openNumber}> ${TITLE} · ครบ 12 ม.ค. 2570 09:00 น.`,
            '',
            'ไม่ขยับเกิน 3 วันทำการ',
            `• <${BASE}/requests/${secret}|${secretNumber}> ดูรายละเอียดในระบบ`,
            `<${BASE}/|เปิดหน้าแรก>`,
          ].join('\n'),
        }),
      ]);
      slack.answer({ kind: 'error', error: 'user_not_found' });
      await ticks([WED('09:00')], adapter);
    } finally {
      await slack.close();
    }
    expect(digests.map(({ channel, address }) => [channel, address])).toEqual([['email', GM1]]);
    expect((await entryOf(GM1)).find((entry) => entry.business_date === '2027-01-13')).toMatchObject({ state: 'provider_accepted', delivery_channel: 'email', slack_fallback_code: 'SLACK_NOT_MAPPED' });
  });

  it('the stored entry is a person and a date: nothing about any request', async () => {
    const id = await newJob();
    await ticks([TUE('09:00')]);
    const [stored] = await entryOf(GM1);
    expect(Object.keys(stored!).sort()).toEqual(['attempts', 'audience', 'business_date', 'channel', 'created_at', 'delivery_channel', 'event_id', 'event_kind', 'expire_at', 'last_attempt_at', 'next_attempt_at', 'provider_id', 'recipient_id', 'state']);
    expect(JSON.stringify(stored)).not.toContain(id);
  });

  it('no name, title or address in the log, and no real host was called', () => {
    const output = logs.lines.join('\n');
    for (const word of [...Object.values(NAMES), GM1, GM2, TITLE, SECRET, 'U0M04GMONE']) expect(output).not.toContain(word);
    expect(blockedHosts).toEqual([]);
  });
});

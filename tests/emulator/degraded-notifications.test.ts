// G01 (A24, PRD §6.10, Part 2 A1.2) — the same work with every mix of approved channels: Slack and e-mail, Slack alone,
// e-mail alone, neither. The work and what the app shows are the same each time; whoever a channel that is on can reach
// is told once; whoever it cannot reach is shown to the GM. From the API commands to the provider, on the emulators, with
// a fake Slack and a fake Gmail on 127.0.0.1.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { channelRouter, disabledAdapter, type NotificationAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { gmailAdapter } from '../../apps/worker/src/gmail';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { slackAdapter } from '../../apps/worker/src/slack';
import { runTick } from '../../apps/worker/src/tick';
import { blockedHosts } from '../rules/network-guard';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { startFakeGmail, type FakeGmail } from './support/fake-gmail';
import { startFakeSlack, type FakeSlack } from './support/fake-slack';
import { TEST_MAX_ATTEMPTS, clearFirestore, emulatorClient, readCollection, readDoc, type EmulatorClient } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T10:00:00+07:00');
const MINUTE = 60_000;
const BASE = 'https://gm.example.test';
/** Two GMs and two requesters: one of each is in Slack, the other has a company e-mail only. */
const GM = 'g01.gm.slack@tdfb.co';
const GM_MAIL = 'g01.gm.mail@tdfb.co';
const ASKER = 'g01.asker.slack@tdfb.co';
const ASKER_MAIL = 'g01.asker.mail@tdfb.co';
const SLACK_IDS: Readonly<Record<string, string>> = { [GM]: 'U0G01GM', [ASKER]: 'U0G01ASKER' };
const ROLES: Readonly<Record<string, string>> = { [GM]: 'gm_staff', [GM_MAIL]: 'gm_admin', [ASKER]: 'requester', [ASKER_MAIL]: 'requester' };
const TITLE = 'ขอหนังสือรับรองการทำงาน';
const SECRET = 'สัญญาจ้างที่ห้ามหลุด';

type Mode = 'both' | 'slack_only' | 'mail_only' | 'neither';

const tokens = new Map<string, string>();
let harness: ApiHarness;
let worker: EmulatorClient;
let slack: FakeSlack;
let gmail: FakeGmail;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
let now = NOW;
const pass = (ms: number) => {
  now += ms;
  harness.setNow(now);
};

function adapterFor(mode: Mode): NotificationAdapter {
  const slackOn = slackAdapter({ apiBaseUrl: slack.apiBaseUrl, token: 'xoxb-test', webBaseUrl: BASE, timeoutMs: 2_000 }, consoleWorkerLogger);
  const mailOn = gmailAdapter({ apiBaseUrl: gmail.apiBaseUrl, accessToken: async () => 'test-token', sender: { address: 'gm-notify@tdfb.co', name: 'GM One Stop Service' }, webBaseUrl: BASE, timeoutMs: 2_000 }, consoleWorkerLogger);
  return channelRouter({
    slack: mode === 'both' || mode === 'slack_only' ? slackOn : disabledAdapter(),
    email: mode === 'both' || mode === 'mail_only' ? mailOn : disabledAdapter(),
  });
}
const deps = (mode: Mode): WorkerDeps => ({
  store: adminWorkerStore(worker.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
  adapter: adapterFor(mode),
  now: () => now,
  newLeaseId: () => randomUUID(),
  log: consoleWorkerLogger,
  jobHandlers: {},
});
async function tick(mode: Mode): Promise<void> {
  pass(MINUTE);
  expect(await runTick(deps(mode))).toMatchObject({ ran: true });
}

async function act(who: string, type: string, payload: Record<string, unknown>): Promise<Record<string, any>> {
  pass(MINUTE);
  const response = await fetch(`${baseUrl}/api/commands`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens.get(who) ?? ''}`, 'content-type': 'application/json' },
    body: JSON.stringify({ command_id: randomUUID(), type, payload }),
  });
  const body = (await response.json()) as Record<string, any>;
  expect(response.status, `${type}: ${JSON.stringify(body)}`).toBe(200);
  return body.result;
}
const change = async (who: string, id: string, type: string, payload: Record<string, unknown> = {}) =>
  act(who, type, { request_id: id, expected_revision: (await readDoc(harness.db, `requests/${id}`))?.revision, ...payload });
const ask = async (asker: string, over: Record<string, unknown> = {}): Promise<string> =>
  (await act(GM_MAIL, 'create_on_behalf', { requester: { person_id: asker }, details: { type: 'document_request', summary_title: TITLE, sensitivity_subject: 'general', ...over } })).request_id;

/** One request from being asked to being confirmed, with the worker at each step. */
async function wholeJob(mode: Mode, asker: string): Promise<string> {
  const id = await ask(asker);
  await tick(mode);
  await change(GM, id, 'accept_request');
  await tick(mode);
  await change(GM, id, 'complete_request', { resolution_summary: 'ออกเอกสารแล้ว' });
  await tick(mode);
  const { completion_cycle_id } = (await readDoc(harness.db, `requests/${id}`)) ?? {};
  await change(asker, id, 'confirm_completion', { completion_cycle_id });
  await tick(mode);
  return id;
}

const outbox = async (id: string) => [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.request_id === id);
const what = (entry: Record<string, unknown>) => `${String(entry.event_kind)} → ${String(entry.recipient_id)}`;
/** Everyone the providers were given, by person; a fake answer is one message. */
const reached = () => [
  ...slack.calls.map((call) => Object.keys(SLACK_IDS).find((person) => SLACK_IDS[person] === call.body.channel) ?? 'nobody'),
  ...gmail.calls.map((call) => (/[^\s<]+@tdfb\.co/.exec(call.headers.to ?? '')?.[0] ?? 'nobody')),
];

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  worker = emulatorClient();
  slack = await startFakeSlack();
  gmail = await startFakeGmail();
  await clearAuth();
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-g01-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => Promise.reject(new CommandRejected('CATALOG_NOT_READY', 'unused')) },
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory(),
      taskQueue: { enqueue: async () => undefined },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  logs?.stop();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await Promise.all([slack?.close(), gmail?.close(), harness?.close(), worker?.close()]);
});

beforeEach(async () => {
  now = NOW;
  harness.setNow(now);
  slack.reset();
  gmail.reset();
  await clearFirestore();
  for (const [personId, role] of Object.entries(ROLES)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
    await harness.db.doc(`people/${personId}`).set({ email: personId, name: `คุณ ${personId.split('@')[0]}`, role, active: true, ...(SLACK_IDS[personId] === undefined ? {} : { slack_user_id: SLACK_IDS[personId] }) });
  }
  await harness.db.doc('settings/routing').set({ default_owner_by_type: { maintenance: GM, document_request: GM } });
  await harness.db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
});

/** Whom each mix can reach, of the four. */
const REACHES: Readonly<Record<Mode, readonly string[]>> = {
  both: [GM, GM_MAIL, ASKER, ASKER_MAIL],
  slack_only: [GM, ASKER],
  mail_only: [GM, GM_MAIL, ASKER, ASKER_MAIL],
  neither: [],
};

describe.each(Object.keys(REACHES) as Mode[])('channels: %s', (mode) => {
  it.each([['in Slack', ASKER], ['with e-mail only', ASKER_MAIL]])('a requester %s: the job runs to its end, each notice goes out once to whoever can be reached', async (_label, asker) => {
    const id = await wholeJob(mode, asker);
    expect(await readDoc(harness.db, `requests/${id}`)).toMatchObject({ status: 'completed', closed_at: expect.anything() });

    const entries = await outbox(id);
    expect(entries.length).toBeGreaterThanOrEqual(3);
    // One entry per event and person, and one message per entry that could go.
    expect(new Set(entries.map(what)).size).toBe(entries.length);
    const [sent, failed] = [entries.filter((entry) => entry.state === 'provider_accepted'), entries.filter((entry) => entry.state === 'failed')];
    expect(sent.length + failed.length).toBe(entries.length);
    expect(sent.map((entry) => entry.recipient_id).every((who) => REACHES[mode].includes(String(who)))).toBe(true);
    expect(failed.map((entry) => entry.recipient_id).some((who) => REACHES[mode].includes(String(who)))).toBe(false);
    expect(failed.every((entry) => entry.last_error_code === 'CHANNEL_DISABLED')).toBe(true);
    expect(reached().sort()).toEqual(sent.map((entry) => String(entry.recipient_id)).sort());
    if (mode === 'mail_only' || mode === 'neither') expect(slack.calls).toEqual([]);
    if (mode === 'slack_only' || mode === 'neither') expect(gmail.calls).toEqual([]);
  });

  it('the GM sees which requester was not told, and only then', async () => {
    const [one, two] = [await ask(ASKER), await ask(ASKER_MAIL)];
    for (const id of [one, two]) await change(GM, id, 'accept_request');
    await tick(mode);
    const shown = async (id: string) => (await readDoc(harness.db, `gm_request_summaries/${id}`))?.requester_not_notified !== undefined;
    expect([await shown(one), await shown(two)]).toEqual([!REACHES[mode].includes(ASKER), !REACHES[mode].includes(ASKER_MAIL)]);
    // Never in what the requester or anyone else reads.
    expect(JSON.stringify([await readDoc(harness.db, `requests/${two}`), await readDoc(harness.db, `request_summaries/${two}`), await readDoc(harness.db, `viewer_jobs/${two}`)])).not.toContain('not_notified');
  });

  it('later ticks send nothing again, and a channel switched on later does not send what is past (D-A02-3)', async () => {
    const id = await ask(ASKER_MAIL);
    await change(GM, id, 'accept_request');
    await tick(mode);
    const [before, sent] = [await outbox(id), reached()];
    pass(20 * MINUTE);
    await tick(mode);
    await tick('both');
    expect(await outbox(id)).toEqual(before);
    expect(reached()).toEqual(sent);
  });

  it('a confidential job: whatever goes out has the number and the link, never the title', async () => {
    const id = await ask(ASKER, { summary_title: SECRET, sensitivity_subject: 'contract' });
    expect(await readDoc(harness.db, `requests/${id}`)).toMatchObject({ is_confidential: true });
    await change(GM, id, 'accept_request');
    await tick(mode);
    const words = [...slack.calls.map((call) => JSON.stringify(call.body)), ...gmail.calls.map((call) => `${call.headers.subject ?? ''}\n${call.body}`)];
    expect(words.length > 0).toBe(REACHES[mode].length > 0);
    for (const text of words) {
      expect(text).not.toContain(SECRET);
      expect(text).toContain(`${BASE}/requests/${id}`);
    }
  });
});

describe('the work itself does not depend on the channels', () => {
  it('the request, its history and what everyone reads are the same in all four', async () => {
    const seen: unknown[] = [];
    for (const mode of Object.keys(REACHES) as Mode[]) {
      now = NOW;
      harness.setNow(now);
      const id = await wholeJob(mode, ASKER_MAIL);
      const { requester_not_notified: _badge, ...board } = (await readDoc(harness.db, `gm_request_summaries/${id}`)) ?? {};
      const history = [...(await readCollection(harness.db, `requests/${id}/history`)).values()].map(({ kind, at, actor_id }) => [kind, at, actor_id]).sort();
      const same = JSON.stringify([await readDoc(harness.db, `requests/${id}`), board, history]).replaceAll(id, 'ID').replace(/DEV-\d+/g, 'NUMBER');
      seen.push(JSON.parse(same));
    }
    for (const other of seen.slice(1)) expect(other).toEqual(seen[0]);
  });

  it('no address, Slack ID or title in the log, and no real host was called', () => {
    const output = logs.lines.join('\n');
    for (const word of [...Object.keys(ROLES), ...Object.values(SLACK_IDS), TITLE, SECRET]) expect(output).not.toContain(word);
    expect(blockedHosts).toEqual([]);
  });
});

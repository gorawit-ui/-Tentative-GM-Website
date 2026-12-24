// M01 — SLA through the HTTP API on the emulators (D-TP-15/17/19/22/33, C8, Part 6 §6.7): the Admin's
// policies, the terms copied into a job, the clock through hold / wait / done / reopen, the sticky breach,
// a change of topic or priority, and that none of it leaves the GM's documents. Emulator only (demo-*
// project); people, places and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;
const h = (hours: number) => NOW + hours * HOUR;
const ADMIN = 'm01.admin@tdfb.co';
const GM = 'm01.gm@tdfb.co';
const STAFF = 'm01.staff@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [ADMIN]: 'gm_admin', [GM]: 'gm_staff', [STAFF]: 'requester' };
const ONE_DAY = { milestone_type: 'completion', amount: 1, amount_unit: 'days', unit: 'business_days' };
const cell = (over: Record<string, unknown> = {}) => ({ topic: 'asset_maintenance', priority: 'urgent', ...ONE_DAY, enabled: true, ...over });

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
const tokens = new Map<string, string>();

async function call(who: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Record<string, any> }> {
  const headers: Record<string, string> = { authorization: `Bearer ${tokens.get(who) ?? ''}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, any>) };
}
const policies = (list: unknown[], who = ADMIN) => call(who, 'POST', '/api/admin/commands', { command_id: randomUUID(), type: 'set_sla_policies', payload: { policies: list } });
const table = async () => (await call(ADMIN, 'GET', '/api/admin/sla')).body.policies as { topic: string; priority: string; state: string; target?: unknown }[];

/** One command at a time, always on the current revision. */
async function act(at: number, id: string, type: string, payload: Record<string, unknown> = {}, who = GM) {
  harness.setNow(at);
  const revision = (await readDoc(harness.db, `requests/${id}`))?.revision;
  return call(who, 'POST', '/api/commands', { command_id: randomUUID(), type, payload: { request_id: id, expected_revision: revision, ...payload } });
}
async function ok(at: number, id: string, type: string, payload: Record<string, unknown> = {}, who = GM) {
  const reply = await act(at, id, type, payload, who);
  expect(reply, `${type} at ${(at - NOW) / HOUR} h`).toMatchObject({ status: 200 });
}
async function newTask(over: Record<string, unknown> = {}): Promise<string> {
  harness.setNow(NOW);
  const payload = { summary_title: 'ซ่อมปั๊มน้ำ', category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', sensitivity_subject: 'general', ...over };
  const reply = await call(GM, 'POST', '/api/commands', { command_id: randomUUID(), type: 'create_gm_task', payload });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body.result.request_id as string;
}
const board = async (id: string) => (await readDoc(harness.db, `gm_request_summaries/${id}`))?.sla as Record<string, unknown> | undefined;
const detail = async (id: string) => (await readDoc(harness.db, `gm_request_details/${id}`)) as Record<string, any>;

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearAuth();
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-m01-${String(++ids).padStart(4, '0')}`,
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
  await harness?.close();
});

beforeEach(async () => {
  harness.setNow(NOW);
  await clearFirestore();
  for (const [personId, role] of Object.entries(ROLES)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
    await harness.db.doc(`people/${personId}`).set({ email: personId, name: personId.split('@')[0], role, active: true });
  }
  await harness.db.doc('settings/routing').set({ default_owner_by_type: { maintenance: GM, document_request: GM } });
  await harness.db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
});

describe('policies', () => {
  it('GM Admin only: a GM and an employee get 403 and nothing is written', async () => {
    for (const who of [GM, STAFF]) {
      expect(await call(who, 'GET', '/api/admin/sla')).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
      expect(await policies([cell()], who)).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
    }
    expect((await readCollection(harness.db, 'sla_policies')).size).toBe(0);
  });

  it('every topic × priority is listed; suggestions are not in force until saved', async () => {
    const before = await table();
    expect(before).toHaveLength(23 * 5);
    expect(before.every((policy) => policy.state === 'not_set')).toBe(true);
    const of = (list: typeof before, priority: string) => list.find((policy) => policy.topic === 'asset_maintenance' && policy.priority === priority);
    expect(of(before, 'urgent')?.target).toEqual({ ...ONE_DAY, amount: 3 });
    expect(of(before, 'not_urgent')).not.toHaveProperty('target');
    expect(await board(await newTask())).toBeUndefined();

    expect(await policies([cell(), cell({ priority: 'normal', enabled: false })])).toMatchObject({ status: 200, body: { result: { saved: 2 } } });
    const after = await table();
    expect([of(after, 'urgent')?.state, of(after, 'normal')?.state, of(after, 'important')?.state]).toEqual(['on', 'off', 'not_set']);
    expect(await board(await newTask({ priority: 'normal' }))).toBeUndefined();
  });

  it('M02: a policy changed since it was read is refused, with the rest of that save; the latest one can be changed', async () => {
    await policies([cell()]);
    harness.setNow(h(1));
    for (const seen of [{}, { expected_updated_at: NOW - 1 }]) {
      const reply = await policies([cell({ priority: 'normal' }), cell({ amount: 2, ...seen })]);
      expect(reply).toEqual({ status: 409, body: { error: 'SLA_POLICY_CHANGED' } });
    }
    expect((await readCollection(harness.db, 'sla_policies')).size).toBe(1);
    expect(await policies([cell({ amount: 2, enabled: false, expected_updated_at: NOW })])).toMatchObject({ status: 200 });
    expect((await table()).find((policy) => policy.state !== 'not_set')).toMatchObject({ state: 'off', target: { amount: 2 }, updated_at: h(1) });
  });

  it.each([
    ['an unknown topic', [cell({ topic: 'nope' })], 400],
    ['a missing switch', [{ topic: 'asset_it', priority: 'urgent', ...ONE_DAY }], 400],
    ['the same cell twice', [cell(), cell()], 422],
    ['400 days', [cell({ amount: 400 })], 422],
  ])('refuses %s and stores nothing', async (_name, list, status) => {
    expect((await policies(list)).status).toBe(status);
    expect((await readCollection(harness.db, 'sla_policies')).size).toBe(0);
  });
});

describe('the terms of a job', () => {
  it('copied at creation with the calendar; a later policy and calendar change leave the job alone', async () => {
    await policies([cell()]);
    const id = await newTask();
    const stored = await detail(id);
    expect(stored.sla_snapshot).toMatchObject({ policy_key: 'asset_maintenance--urgent', ...ONE_DAY, started_at: NOW, original_due_at: h(24), attached_at: NOW, calendar_snapshot: { open_weekdays: [1, 2, 3, 4, 5] } });
    expect(await board(id)).toEqual({ ...ONE_DAY, clock: 'running', elapsed_ms: 0, as_of: NOW, near_at: h(18), due_at: h(24), overdue_at: h(24) + 1 });

    await policies([cell({ amount: 9, expected_updated_at: NOW })]);
    await harness.db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2027-01-12'] });
    await ok(h(1), id, 'accept_request');
    expect((await detail(id)).sla_snapshot).toEqual(stored.sla_snapshot);
    expect(await board(id)).toMatchObject({ clock: 'running', due_at: h(24) });
  });

  it('uses the calendar of its place when one is set', async () => {
    await policies([cell()]);
    await harness.db.doc('locations/loc-a').set({ label: 'A', active: true });
    await harness.db.doc('calendars/loc-a').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2027-01-12'] });
    const id = await newTask({ location_id: 'loc-a' });
    expect((await detail(id)).sla_snapshot.original_due_at).toBe(h(48));
  });

  it('nothing of it in the public summary, the viewer card, the request or its history', async () => {
    await policies([cell()]);
    const id = await newTask();
    await ok(h(30), id, 'accept_request');
    await ok(h(31), id, 'set_request_labels', { topic: 'asset_maintenance', priority: 'normal', reason: 'เลื่อนได้' });
    const elsewhere = [
      ...['requests', 'request_summaries', 'viewer_jobs'].map((collection) => readDoc(harness.db, `${collection}/${id}`)),
      readCollection(harness.db, `requests/${id}/history`).then((events) => [...events.values()]),
      readCollection(harness.db, 'outbox').then((entries) => [...entries.values()]),
    ];
    for (const found of await Promise.all(elsewhere)) expect(JSON.stringify(found ?? {})).not.toMatch(/sla|overdue|"due_at|เลื่อนได้/);
  });
});

describe('the clock', () => {
  it('hold and wait pause it, done stops it, not resolved goes on from what was used', async () => {
    await policies([cell()]);
    const id = await newTask();
    await ok(h(2), id, 'accept_request');
    await ok(h(4), id, 'hold_request');
    expect(await board(id)).toEqual({ ...ONE_DAY, clock: 'paused', elapsed_ms: 4 * HOUR, as_of: h(4) });
    await ok(h(10), id, 'release_hold');
    expect(await board(id)).toMatchObject({ clock: 'running', elapsed_ms: 4 * HOUR, due_at: h(30) });
    await ok(h(11), id, 'enter_waiting', { waiting_on: { kind: 'contractor', name: 'ร้านปั๊ม' } });
    expect(await board(id)).toMatchObject({ clock: 'paused', elapsed_ms: 5 * HOUR });
    await ok(h(20), id, 'resume_work');
    expect(await board(id)).toMatchObject({ clock: 'running', elapsed_ms: 5 * HOUR, due_at: h(39) });
    await ok(h(21), id, 'complete_request', { resolution_summary: 'เปลี่ยนปั๊มแล้ว' });
    expect(await board(id)).toEqual({ ...ONE_DAY, clock: 'stopped', elapsed_ms: 6 * HOUR, as_of: h(21) });
    await ok(h(25), id, 'reopen_request', { reason: 'ยังรั่ว' });
    expect(await board(id)).toMatchObject({ clock: 'running', elapsed_ms: 6 * HOUR, due_at: h(43) });
    expect((await detail(id)).stopped_intervals).toEqual([{ started_at: h(21), ended_at: h(25) }]);
  });

  it('a breach is dated when it happened, although the next write came later, and stays after that', async () => {
    await policies([cell()]);
    const id = await newTask();
    await ok(h(1), id, 'accept_request');
    await ok(h(30), id, 'hold_request');
    expect(await board(id)).toMatchObject({ clock: 'paused', sla_breached_at: h(24) + 1 });
    await ok(h(31), id, 'cancel_request', { reason: 'ยกเลิก' });
    await ok(h(32), id, 'reopen_request', { reason: 'ทำต่อ' });
    expect((await detail(id)).sla_breached_at).toBe(h(24) + 1);
  });

  it('“ประสานช่างแล้ว” stops a coordination SLA, accepting does not; the note is for GMs only; once', async () => {
    await policies([cell({ milestone_type: 'coordination', amount: 4, amount_unit: 'hours' })]);
    const id = await newTask();
    await ok(h(1), id, 'accept_request');
    expect(await board(id)).toMatchObject({ milestone_type: 'coordination', clock: 'running', due_at: h(4) });
    expect(await act(h(2), id, 'coordinate_request', { note: 'x' }, STAFF)).toMatchObject({ status: 404 });
    await ok(h(2), id, 'coordinate_request', { note: 'ช่างเข้าพรุ่งนี้เช้า' });
    expect(await board(id)).toMatchObject({ clock: 'stopped', elapsed_ms: 2 * HOUR });
    expect(await readDoc(harness.db, `requests/${id}`)).toMatchObject({ status: 'in_progress', last_updated_at: h(2) });
    expect(JSON.stringify([...(await readCollection(harness.db, `requests/${id}/gm_history`)).values()])).toContain('ช่างเข้าพรุ่งนี้เช้า');
    expect(JSON.stringify([...(await readCollection(harness.db, `requests/${id}/history`)).values()])).not.toContain('ช่างเข้าพรุ่งนี้เช้า');
    expect(await act(h(3), id, 'coordinate_request', { note: 'อีกครั้ง' })).toMatchObject({ status: 422, body: { error: 'ALREADY_COORDINATED' } });
  });
});

describe('set_request_labels (FU-61)', () => {
  it('another priority: new target beside the first terms, from the creation, with the reason for GMs', async () => {
    await policies([cell(), cell({ priority: 'very_urgent', amount: 4, amount_unit: 'hours' })]);
    const id = await newTask();
    const first = (await detail(id)).sla_snapshot;
    await ok(h(2), id, 'set_request_labels', { topic: 'asset_maintenance', priority: 'very_urgent', reason: 'น้ำท่วมแล้ว' });
    const stored = await detail(id);
    expect(stored.sla_snapshot).toEqual(first);
    expect(stored.sla_adjustment).toEqual({ policy_key: 'asset_maintenance--very_urgent', target: { ...ONE_DAY, amount: 4, amount_unit: 'hours' }, planned_due_at: h(4), adjusted_at: h(2), adjusted_by_id: GM, reason: 'น้ำท่วมแล้ว' });
    expect(await board(id)).toMatchObject({ amount: 4, clock: 'running', elapsed_ms: 2 * HOUR, due_at: h(4) });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ priority: 'very_urgent', topic: 'asset_maintenance' });
    // Not GM progress: the stale clock stays (PRD §6.4). The reason is not in the shared history.
    expect((await readDoc(harness.db, `requests/${id}`))?.last_updated_at).toBe(NOW);
    expect(JSON.stringify([...(await readCollection(harness.db, `requests/${id}/history`)).values()])).not.toContain('น้ำท่วมแล้ว');

    await ok(h(3), id, 'set_request_labels', { topic: 'asset_maintenance', priority: 'urgent' });
    expect(await detail(id)).not.toHaveProperty('sla_adjustment');
    expect(await board(id)).toMatchObject({ amount: 1, due_at: h(24) });
  });

  it('labels without a policy leave no target, but a breach that happened stays', async () => {
    await policies([cell()]);
    const [early, late] = [await newTask(), await newTask()];
    await ok(h(2), early, 'set_request_labels', { priority: 'urgent' });
    expect(await board(early)).toBeUndefined();
    expect((await detail(early)).sla_snapshot).toBeDefined();
    await ok(h(30), late, 'set_request_labels', { topic: 'asset_it', priority: 'urgent' });
    expect(await board(late)).toEqual({ clock: 'stopped', as_of: h(30), sla_breached_at: h(24) + 1 });
  });

  it('a job without an SLA gets one from its creation when its labels now have a policy', async () => {
    await policies([cell()]);
    const id = await newTask({ priority: 'normal' });
    await ok(h(1), id, 'accept_request');
    await ok(h(2), id, 'hold_request');
    await ok(h(5), id, 'release_hold');
    await ok(h(6), id, 'set_request_labels', { topic: 'asset_maintenance', priority: 'urgent' });
    expect((await detail(id)).sla_snapshot).toMatchObject({ started_at: NOW, attached_at: h(6) });
    expect(await board(id)).toMatchObject({ elapsed_ms: 3 * HOUR, due_at: h(27) });
  });

  it('another category (FU-61): everywhere at once, the target with it, and out of what the company reads', async () => {
    await policies([cell()]);
    const id = await newTask();
    expect(await readDoc(harness.db, `viewer_jobs/${id}`)).toMatchObject({ category: 'assets_facilities' });
    await ok(h(2), id, 'set_request_labels', { category: 'government_compliance', topic: 'gov_fda', priority: 'urgent' });
    for (const path of ['requests', 'request_summaries', 'gm_request_summaries']) expect(await readDoc(harness.db, `${path}/${id}`), path).toMatchObject({ category: 'government_compliance' });
    expect(await readDoc(harness.db, `viewer_jobs/${id}`)).toBeUndefined();
    expect(await board(id)).toBeUndefined();
    const last = [...(await readCollection(harness.db, `requests/${id}/history`)).values()].find((event) => event.kind === 'labels_changed');
    expect(last).toMatchObject({ category: 'government_compliance', previous_category: 'assets_facilities', topic: 'gov_fda', previous_topic: 'asset_maintenance' });
    // Back again without a topic; a change that is only of the priority names no category.
    await ok(h(3), id, 'set_request_labels', { category: 'assets_facilities', priority: 'urgent' });
    await ok(h(4), id, 'set_request_labels', { priority: 'normal' });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ category: 'assets_facilities', priority: 'normal' });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).not.toHaveProperty('topic');
    expect(await readDoc(harness.db, `requests/${id}/history/r000004`)).not.toHaveProperty('category');
  });

  it('refuses a topic of another category, no change, an employee, and an old revision', async () => {
    const id = await newTask();
    const same = { topic: 'asset_maintenance', priority: 'urgent' };
    expect(await act(h(1), id, 'set_request_labels', { ...same, topic: 'gov_fda' })).toMatchObject({ status: 422, body: { error: 'TOPIC_CATEGORY_MISMATCH' } });
    expect(await act(h(1), id, 'set_request_labels', same)).toMatchObject({ status: 422, body: { error: 'LABELS_UNCHANGED' } });
    expect(await act(h(1), id, 'set_request_labels', { priority: 'normal' }, STAFF)).toMatchObject({ status: 404 });
    expect(await act(h(1), id, 'set_request_labels', { priority: 'normal', expected_revision: 9 })).toMatchObject({ status: 409 });
  });
});

// M06 — the register of technicians through the HTTP API on the emulators (Q-TP-17): any GM changes it and nobody
// else, a name or phone is in no other document, answer or log, a job names one by ID, and what was typed into
// one job goes 90 days after it ended. Emulator only (demo-* project); people and numbers are made up.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { MINUTE_MS, typedContactPurgeAt } from '../../packages/time/src/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { localAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runTick } from '../../apps/worker/src/tick';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;
const GM = 'm06.gm@tdfb.co';
const OTHER_GM = 'm06.gm2@tdfb.co';
const STAFF = 'm06.staff@tdfb.co';
const VIEWER = 'm06.viewer@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [GM]: 'gm_staff', [OTHER_GM]: 'gm_admin', [STAFF]: 'requester', [VIEWER]: 'viewer' };
const NAME = 'ช่างสมมติ-ทดสอบ';
const PHONE = '089-000-5678';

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
async function act(id: string, type: string, payload: Record<string, unknown> = {}, who = GM) {
  const revision = (await readDoc(harness.db, `requests/${id}`))?.revision;
  return call(who, 'POST', '/api/commands', { command_id: randomUUID(), type, payload: { request_id: id, expected_revision: revision, ...payload } });
}
const save = (id: string, payload: Record<string, unknown>, who = GM) => act(id, 'set_repair_details', payload, who);
async function newTask(over: Record<string, unknown> = {}): Promise<string> {
  const reply = await call(GM, 'POST', '/api/commands', { command_id: randomUUID(), type: 'create_gm_task', payload: { summary_title: 'ซ่อมปั๊มน้ำ', category: 'assets_facilities', topic: 'asset_maintenance', sensitivity_subject: 'general', ...over } });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body.result.request_id as string;
}
const register = (type: string, payload: Record<string, unknown>, who = GM, commandId: string = randomUUID()) => call(who, 'POST', '/api/gm/technicians', { command_id: commandId, type, payload });
async function add(fields: Record<string, unknown> = {}): Promise<string> {
  const reply = await register('save_technician', { name: NAME, types: ['aircon'], phone: PHONE, ...fields });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body.result.technician_id as string;
}
const technician = (id: string) => readDoc(harness.db, `technicians/${id}`);
const job = (id: string) => readDoc(harness.db, `scheduled_work/typed_contact_purge-${id}`);
const tick = (at: number) => {
  harness.setNow(at);
  const deps: WorkerDeps = { store: adminWorkerStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }), adapter: localAdapter(consoleWorkerLogger), now: () => at, newLeaseId: () => randomUUID(), log: consoleWorkerLogger, jobHandlers: workerJobHandlers({ peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() }) };
  return runTick(deps);
};
const detail = async (id: string) => (await readDoc(harness.db, `gm_request_details/${id}`)) as Record<string, any>;
const summary = async (id: string) => (await readDoc(harness.db, `gm_request_summaries/${id}`)) as Record<string, any>;

/** Every stored document, subcollections included. */
async function everything(db: Firestore): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const walk = async (collection: CollectionReference): Promise<void> => {
    for (const reference of await collection.listDocuments()) {
      const data = (await reference.get()).data();
      if (data !== undefined) found.set(reference.path, JSON.stringify(data));
      await Promise.all((await reference.listCollections()).map(walk));
    }
  };
  await Promise.all((await db.listCollections()).map(walk));
  return found;
}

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
      newRequestId: () => `req-m06-${String(++ids).padStart(4, '0')}`,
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
    await harness.db.doc(`people_picker/${personId}`).set({ name: personId.split('@')[0] });
  }
  await harness.db.doc('settings/routing').set({ default_owner_by_type: { maintenance: GM, document_request: GM } });
  await harness.db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await harness.db.doc('locations/loc-wh300').set({ label: 'WH300', active: true, order: 1 });
  await harness.db.doc('locations/loc-old').set({ label: 'เดิม', active: false, order: 2 });
});

const DAY = 24 * HOUR;

describe('the register', () => {
  it('any GM adds, changes, switches off and deletes; what was typed is in one document and in no answer or log', async () => {
    const id = await add({ contact_name: 'คุณติดต่อ-ทดสอบ', link: 'https://example.com/a', note: 'โน้ต-ทดสอบ' });
    expect(id).toMatch(/^tech-[0-9a-f]{12}$/);
    expect(await technician(id)).toEqual({ name: NAME, types: ['aircon'], phone: PHONE, contact_name: 'คุณติดต่อ-ทดสอบ', link: 'https://example.com/a', note: 'โน้ต-ทดสอบ', active: true, revision: 1, created_at: NOW, created_by_id: GM, updated_at: NOW, updated_by_id: GM });
    harness.setNow(NOW + HOUR);
    const changed = await register('save_technician', { technician_id: id, expected_revision: 1, name: NAME, types: ['water_pump', 'aircon'], phone: PHONE }, OTHER_GM);
    expect(changed).toEqual({ status: 200, body: { replayed: false, result: { technician_id: id, revision: 2 } } });
    expect(await technician(id)).toEqual({ name: NAME, types: ['aircon', 'water_pump'], phone: PHONE, active: true, revision: 2, created_at: NOW, created_by_id: GM, updated_at: NOW + HOUR, updated_by_id: OTHER_GM });
    expect(await register('set_technician_active', { technician_id: id, expected_revision: 2, active: false })).toMatchObject({ status: 200, body: { result: { revision: 3 } } });
    expect(await technician(id)).toMatchObject({ active: false, name: NAME, revision: 3 });

    const documents = await everything(harness.db);
    for (const secret of [NAME, PHONE]) expect([...documents].filter(([, data]) => data.includes(secret)).map(([path]) => path)).toEqual([`technicians/${id}`]);
    expect(await register('delete_technician', { technician_id: id, expected_revision: 3 }, OTHER_GM)).toMatchObject({ status: 200 });
    expect([...(await everything(harness.db)).values()].filter((data) => data.includes(NAME) || data.includes(PHONE))).toEqual([]);
    for (const secret of [NAME, PHONE, 'คุณติดต่อ-ทดสอบ', 'โน้ต-ทดสอบ']) expect(JSON.stringify([changed, logs])).not.toContain(secret);
  });

  it('nobody outside the team, whatever they send; nobody without signing in', async () => {
    const id = await add();
    for (const who of [STAFF, VIEWER]) {
      expect(await register('save_technician', { name: 'x', types: [] }, who)).toEqual({ status: 403, body: { error: 'GM_ONLY' } });
      expect(await register('delete_technician', { technician_id: id, expected_revision: 1 }, who)).toEqual({ status: 403, body: { error: 'GM_ONLY' } });
      expect(await register('nonsense', {}, who)).toEqual({ status: 403, body: { error: 'GM_ONLY' } });
    }
    expect((await register('delete_technician', { technician_id: id, expected_revision: 1 }, 'nobody')).status).toBe(401);
    expect(await technician(id)).toMatchObject({ revision: 1 });
  });

  it('the same click twice adds one; its ID for something else is refused', async () => {
    const commandId = randomUUID();
    const payload = { name: NAME, types: [] };
    const [first, second] = [await register('save_technician', payload, GM, commandId), await register('save_technician', payload, GM, commandId)];
    expect([first.body.replayed, second.body.replayed, second.body.result]).toEqual([false, true, first.body.result]);
    expect((await readCollection(harness.db, 'technicians')).size).toBe(1);
    expect(await register('save_technician', { ...payload, name: 'อีกคน' }, GM, commandId)).toMatchObject({ status: 409, body: { error: 'COMMAND_ID_CONFLICT' } });
  });

  it('two GMs add the same one at the same moment: one gets in', async () => {
    const replies = await Promise.all([GM, OTHER_GM].map((who) => register('save_technician', { name: NAME, types: [], phone: PHONE }, who)));
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await readCollection(harness.db, 'technicians')).size).toBe(1);
  });

  it.each<readonly [number, string, string, Record<string, unknown>]>([
    [409, 'TECHNICIAN_CHANGED', 'save_technician', { expected_revision: 9, name: 'x', types: [] }],
    [409, 'TECHNICIAN_CHANGED', 'set_technician_active', { expected_revision: 9, active: false }],
    [409, 'TECHNICIAN_CHANGED', 'delete_technician', { expected_revision: 9 }],
    [404, 'TECHNICIAN_NOT_FOUND', 'delete_technician', { technician_id: 'tech-none', expected_revision: 1 }],
    [422, 'PHONE_INVALID', 'save_technician', { expected_revision: 1, name: 'x', types: [], phone: 'ถามพี่เอ' }],
    [422, 'LINK_INVALID', 'save_technician', { expected_revision: 1, name: 'x', types: [], link: 'javascript:alert(1)' }],
    [400, 'FIELD_REQUIRED', 'save_technician', { name: 'x', types: [] }],
  ])('%i %s', async (status, error, type, payload) => {
    const id = await add();
    expect(await register(type, { technician_id: id, ...payload })).toMatchObject({ status, body: { error } });
    expect(await technician(id)).toMatchObject({ revision: 1, name: NAME });
  });
});

describe('a job and its technician', () => {
  it('has the ID alone; a new number needs no change of the job; one switched off or gone is not given to a new job', async () => {
    const id = await add();
    const requestId = await newTask();
    expect(await save(requestId, { repair_type: 'aircon', technician_id: id })).toMatchObject({ status: 200 });
    expect((await detail(requestId)).repair_details).toEqual({ repair_type: 'aircon', technician_id: id });
    expect(await summary(requestId)).toMatchObject({ has_repair_details: true, repair_type_label: 'แอร์' });
    expect(JSON.stringify([await summary(requestId), await readDoc(harness.db, `requests/${requestId}`), await readDoc(harness.db, `viewer_jobs/${requestId}`)])).not.toContain(id);

    await register('set_technician_active', { technician_id: id, expected_revision: 1, active: false });
    // This job keeps them; another is not given them.
    expect(await save(requestId, { repair_type: 'aircon', technician_id: id, symptom: 'ไม่เย็น' })).toMatchObject({ status: 200 });
    const other = await newTask();
    expect(await save(other, { technician_id: id })).toMatchObject({ status: 422, body: { error: 'TECHNICIAN_UNAVAILABLE' } });
    expect(await save(other, { technician_id: 'tech-none' })).toMatchObject({ status: 422, body: { error: 'TECHNICIAN_UNAVAILABLE' } });
    expect(await save(other, { technician_id: id, technician_name: NAME })).toMatchObject({ status: 422, body: { error: 'TECHNICIAN_TWICE' } });
    await register('delete_technician', { technician_id: id, expected_revision: 2 });
    expect(await save(requestId, { technician_id: id })).toMatchObject({ status: 200 });
  });
});

describe('what was typed into one job', () => {
  const typed = { repair_type: 'aircon', symptom: 'ไม่เย็น', technician_name: NAME, technician_phone: PHONE };
  async function closed(details: Record<string, unknown>, how = 'complete_request'): Promise<string> {
    const id = await newTask();
    if (Object.keys(details).length > 0) await save(id, details);
    expect(await job(id)).toBeUndefined();
    if (how === 'complete_request') await act(id, 'accept_request');
    const reply = await act(id, how, how === 'complete_request' ? { resolution_summary: 'เสร็จ' } : { reason: 'ไม่ต้องทำแล้ว' });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return id;
  }

  it.each(['complete_request', 'cancel_request'])('%s: 90 days later the name and phone go, the rest stays, and nothing else moves', async (how) => {
    const id = await closed(typed, how);
    const due = typedContactPurgeAt(NOW);
    expect(due).toBe(NOW + 90 * DAY);
    expect(await job(id)).toEqual({ kind: 'typed_contact_purge', state: 'scheduled', next_run_at: due, attempts: 0, created_at: NOW, request_id: id });
    await tick(due - MINUTE_MS);
    expect((await detail(id)).repair_details).toEqual(typed);

    const before = { request: await readDoc(harness.db, `requests/${id}`), summary: await summary(id), detail: await detail(id), history: (await readCollection(harness.db, `requests/${id}/history`)).size, outbox: (await readCollection(harness.db, 'outbox')).size };
    await tick(due);
    const { technician_name: _name, technician_phone: _phone, ...kept } = typed;
    expect(await detail(id)).toEqual({ ...before.detail, repair_details: kept });
    expect(await summary(id)).toEqual(before.summary);
    expect(await readDoc(harness.db, `requests/${id}`)).toEqual(before.request);
    expect((await readCollection(harness.db, `requests/${id}/history`)).size).toBe(before.history);
    expect((await readCollection(harness.db, 'outbox')).size).toBe(before.outbox);
    expect([...(await everything(harness.db)).values()].filter((data) => data.includes(NAME) || data.includes(PHONE))).toEqual([]);
    expect(await job(id)).toMatchObject({ state: 'done' });

    // Run again by hand: the same.
    const after = await detail(id);
    await harness.db.doc(`scheduled_work/typed_contact_purge-${id}`).update({ state: 'scheduled' });
    await tick(due + 20 * MINUTE_MS);
    expect(await detail(id)).toEqual(after);
    expect(await job(id)).toMatchObject({ state: 'superseded' });
  });

  it('only a name was there: the job has no details left, on the board either', async () => {
    const id = await closed({ technician_name: NAME });
    await tick(typedContactPurgeAt(NOW));
    expect(await detail(id)).not.toHaveProperty('repair_details');
    expect(await summary(id)).not.toHaveProperty('has_repair_details');
  });

  it('one of the register, or nothing typed: no job is stored', async () => {
    expect(await job(await closed({ repair_type: 'aircon', technician_id: await add() }))).toBeUndefined();
    expect(await job(await closed({}))).toBeUndefined();
  });

  it('opened again: it stays while the job is open, and goes 90 days after the new end', async () => {
    const id = await closed(typed);
    harness.setNow(NOW + DAY);
    const reopened = await act(id, 'reopen_request', { reason: 'ยังไม่เย็น' });
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200);
    await tick(typedContactPurgeAt(NOW));
    expect((await detail(id)).repair_details).toEqual(typed);
    expect(await job(id)).toMatchObject({ state: 'superseded' });
    const end = typedContactPurgeAt(NOW) + HOUR;
    harness.setNow(end);
    expect((await act(id, 'complete_request', { resolution_summary: 'เสร็จอีกครั้ง' })).status).toBe(200);
    expect(await job(id)).toMatchObject({ state: 'scheduled', next_run_at: end + 90 * DAY });
    await tick(end + 90 * DAY);
    expect((await detail(id)).repair_details).not.toHaveProperty('technician_name');
  });
});

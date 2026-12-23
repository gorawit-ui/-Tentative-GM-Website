// M05 — the details of a repair job through the HTTP API on the emulators (D-TP-51/54/58): who may save them,
// what is stored where, and that a technician's name and phone are in `gm_request_details/{id}` and in no
// other document, answer or log. Emulator only (demo-* project); people, places and numbers are made up.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;
const GM = 'm05.gm@tdfb.co';
const OTHER_GM = 'm05.gm2@tdfb.co';
const STAFF = 'm05.staff@tdfb.co';
const VIEWER = 'm05.viewer@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [GM]: 'gm_staff', [OTHER_GM]: 'gm_admin', [STAFF]: 'requester', [VIEWER]: 'viewer' };
const NAME = 'ช่างสมมติ-ทดสอบ';
const PHONE = '089-000-1234';
const FULL = { repair_type: 'water_pump', symptom: 'มีเสียงดัง-ทดสอบ', spot: 'หลังอาคาร-ทดสอบ', technician_name: NAME, technician_phone: PHONE };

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
      newRequestId: () => `req-m05-${String(++ids).padStart(4, '0')}`,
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

describe('set_repair_details', () => {
  it('is in the GM detail only: no other document, answer or log has the technician, for anyone', async () => {
    const id = await newTask({ related_person_ids: [STAFF] });
    expect(await save(id, { ...FULL, location_id: 'loc-wh300' })).toMatchObject({ status: 200 });
    expect(await save(id, { ...FULL, symptom: 'น้ำไม่ขึ้น', location_id: 'loc-wh300' })).toMatchObject({ status: 200 });
    // Whatever is written later does not carry it along.
    expect(await act(id, 'accept_request')).toMatchObject({ status: 200 });
    expect(await act(id, 'complete_request', { resolution_summary: 'เปลี่ยนแล้ว' })).toMatchObject({ status: 200 });

    expect((await detail(id)).repair_details).toEqual({ ...FULL, symptom: 'น้ำไม่ขึ้น' });
    const documents = await everything(harness.db);
    expect([...documents.keys()]).toEqual(expect.arrayContaining([`requests/${id}`, `viewer_jobs/${id}`, `request_summaries/${id}`, `requests/${id}/gm_history/r000002`]));
    for (const secret of [NAME, PHONE, FULL.spot, 'น้ำไม่ขึ้น']) expect([...documents].filter(([, data]) => data.includes(secret)).map(([path]) => path), secret).toEqual([`gm_request_details/${id}`]);

    const answers = [];
    for (const who of [STAFF, VIEWER, GM]) for (const path of [`/api/requests/${id}`, `/api/requests/${id}/history`, `/api/requests/${id}/gm-history`, `/api/me/requests`, '/api/viewer/counts']) answers.push(await call(who, 'GET', path));
    expect(answers.filter(({ status }) => status === 200).length).toBeGreaterThan(5);
    const said = `${JSON.stringify(answers)}${JSON.stringify(logs)}`;
    for (const secret of [NAME, PHONE, FULL.spot, FULL.symptom]) expect(said).not.toContain(secret);
  });

  it('the board gets the kind and that there are details; the viewer copy gets neither', async () => {
    const id = await newTask();
    expect(await summary(id)).not.toHaveProperty('has_repair_details');
    await save(id, { repair_type: 'other', repair_type_text: 'รั้ว' });
    expect(await summary(id)).toMatchObject({ has_repair_details: true, repair_type_label: 'รั้ว', revision: 2 });
    for (const name of ['viewer_jobs', 'request_summaries', 'requests']) expect(JSON.stringify(await readDoc(harness.db, `${name}/${id}`))).not.toMatch(/repair|รั้ว/);
    // Taking everything out again: nothing is left behind.
    await save(id, {});
    expect(await detail(id)).not.toHaveProperty('repair_details');
    expect(await summary(id)).not.toHaveProperty('has_repair_details');
  });

  it('nobody outside the GM team is told: no unread step, history or message; the stale clock stays', async () => {
    const id = await newTask({ related_person_ids: [STAFF] });
    const before = { request: await readDoc(harness.db, `requests/${id}`), seen: await readDoc(harness.db, `user_state/${STAFF}/requests/${id}`), outbox: (await readCollection(harness.db, 'outbox')).size };
    harness.setNow(NOW + HOUR);
    await save(id, FULL);
    expect(await readDoc(harness.db, `requests/${id}`)).toEqual({ ...before.request, revision: 2 });
    expect(await readDoc(harness.db, `user_state/${STAFF}/requests/${id}`)).toEqual(before.seen);
    expect((await readCollection(harness.db, 'outbox')).size).toBe(before.outbox);
    expect((await readCollection(harness.db, `requests/${id}/history`)).has('r000002')).toBe(false);
    expect(await readDoc(harness.db, `requests/${id}/gm_history/r000002`)).toEqual({ kind: 'repair_details_changed', at: NOW + HOUR, actor_id: GM, revision: 2, changed_fields: Object.keys(FULL) });
  });

  it('a new place is for everyone: in the job, the viewer copy and the history; a closed one is refused', async () => {
    const id = await newTask({ related_person_ids: [STAFF] });
    expect(await save(id, { location_id: 'loc-old' })).toMatchObject({ status: 422, body: { error: 'LOCATION_UNAVAILABLE' } });
    expect(await save(id, { location_id: 'loc-none' })).toMatchObject({ status: 422 });
    expect(await save(id, { location_id: 'loc-wh300' })).toMatchObject({ status: 200 });
    for (const name of ['requests', 'viewer_jobs', 'gm_request_summaries']) expect(await readDoc(harness.db, `${name}/${id}`)).toMatchObject({ location_id: 'loc-wh300' });
    expect(await readDoc(harness.db, `requests/${id}/history/r000002`)).toEqual({ kind: 'location_changed', at: NOW, actor_id: GM, revision: 2, location_id: 'loc-wh300' });
    expect(await readDoc(harness.db, `requests/${id}/gm_history/r000002`)).toBeUndefined();
    // The place alone is not a detail of the repair.
    expect(await summary(id)).not.toHaveProperty('has_repair_details');
    // Closed later: the job keeps it while other fields change.
    await harness.db.doc('locations/loc-wh300').update({ active: false });
    expect(await save(id, { spot: 'ชั้น 2', location_id: 'loc-wh300' })).toMatchObject({ status: 200 });
    expect(await save(id, { spot: 'ชั้น 2' })).toMatchObject({ status: 200 });
    expect(await readDoc(harness.db, `requests/${id}`)).not.toHaveProperty('location_id');
  });

  it('GM only: a related person is refused, a stranger does not learn that the job exists', async () => {
    const id = await newTask({ related_person_ids: [STAFF] });
    expect(await save(id, FULL, STAFF)).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect(await save(id, FULL, VIEWER)).toMatchObject({ status: 404, body: { error: 'REQUEST_NOT_FOUND' } });
    expect(await detail(id)).not.toHaveProperty('repair_details');
  });

  it('two GMs: the second save on an old revision is refused, and the first stays', async () => {
    const id = await newTask();
    await save(id, FULL);
    const late = await save(id, { technician_name: 'คนอื่น', expected_revision: 1 }, OTHER_GM);
    expect(late).toMatchObject({ status: 409, body: { error: 'REVISION_CONFLICT', current: { revision: 2 } } });
    expect(JSON.stringify(late)).not.toContain(NAME);
    expect((await detail(id)).repair_details).toEqual(FULL);
  });

  it.each([
    ['another topic', { topic: 'asset_it' }, FULL, 422, 'NOT_A_REPAIR_JOB'],
    ['no topic', { topic: undefined }, FULL, 422, 'NOT_A_REPAIR_JOB'],
    ['nothing new', {}, {}, 422, 'REPAIR_DETAILS_UNCHANGED'],
    ['an unknown kind', {}, { repair_type: 'ice_machine' }, 422, 'REPAIR_TYPE_UNKNOWN'],
    ['words for a phone', {}, { technician_phone: 'โทรหาเอ' }, 422, 'PHONE_INVALID'],
    ['an unknown field', {}, { technician_line: 'x' }, 400, undefined],
  ])('%s is refused', async (_name, over, payload, status, error) => {
    const id = await newTask(over);
    const reply = await save(id, payload);
    expect(reply.status).toBe(status);
    if (error !== undefined) expect(reply.body.error).toBe(error);
    expect((await summary(id)).revision).toBe(1);
  });

  it('a confidential job: the same, and still nothing public', async () => {
    const id = await newTask({ mark_confidential: true, confidential_note: 'ทดสอบ' });
    expect(await save(id, FULL)).toMatchObject({ status: 200 });
    expect((await detail(id)).repair_details).toEqual(FULL);
    expect(await readDoc(harness.db, `viewer_jobs/${id}`)).toBeUndefined();
    expect(await readDoc(harness.db, `request_summaries/${id}`)).toBeUndefined();
  });
});

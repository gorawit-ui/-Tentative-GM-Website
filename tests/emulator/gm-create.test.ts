// U05 (D-TP-61) — “สร้างงาน GM” through the HTTP API on the emulators: a place, another GM as the owner and a
// second one from the start; each of them is told once; a second person and a confidential job stay inside the
// GM team. Emulator only (demo-* project); people, places and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { firestoreMaintenanceCatalog } from '../../apps/api/src/firestore/catalog';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00'); // Monday

const GM1 = 'u05.gm.one@tdfb.co';
const GM2 = 'u05.gm.two@tdfb.co';
const EMPLOYEE = 'u05.employee@tdfb.co';
const GM_OFF = 'u05.gm.off@tdfb.co';
const GM3 = 'u05.gm.three@tdfb.co';
const ADMIN = 'u05.admin@tdfb.co';
const NAMES: Readonly<Record<string, string>> = {
  [GM1]: 'คุณจีเอ็ม หนึ่ง เอ',
  [GM2]: 'คุณจีเอ็ม สอง บี',
  [GM_OFF]: 'คุณจีเอ็ม ปิดแล้ว',
  [EMPLOYEE]: 'คุณผู้แจ้ง ซี',
  [GM3]: 'คุณจีเอ็ม สาม ดี',
  [ADMIN]: 'คุณแอดมิน เอฟ',
};

const ROLES: Readonly<Record<string, string>> = { [GM1]: 'gm_staff', [GM2]: 'gm_staff', [GM3]: 'gm_staff', [ADMIN]: 'gm_admin', [EMPLOYEE]: 'requester' };

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
const tokens = new Map<string, string>();

interface Reply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

async function act(who: string, type: string, payload: Record<string, unknown>, commandId: string = randomUUID()): Promise<Reply> {
  const response = await fetch(`${baseUrl}/api/commands`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens.get(who) ?? ''}`, 'content-type': 'application/json' },
    body: JSON.stringify({ command_id: commandId, type, payload }),
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>) };
}

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: personId !== GM_OFF, role: ROLES[personId] ?? 'gm_staff' });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { maintenance: GM1, document_request: GM2 } });
  for (const gm of [GM1, GM2, GM3]) batch.set(harness.db.doc(`gm_profiles/${gm}`), { presence_status: { kind: 'unspecified' } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-31', '2027-01-01'] });
  batch.set(harness.db.doc('locations/loc-fac16'), { label: 'FAC16', active: true, order: 1 });
  batch.set(harness.db.doc('locations/loc-old'), { label: 'ที่เก่า', active: false, order: 2 });
  await batch.commit();
  for (const [personId, role] of Object.entries(ROLES)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
    await harness.db.doc(`people/${personId}`).update({ uid: signedIn.uid });
  }
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-u05-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: firestoreMaintenanceCatalog(),
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory(),
      taskQueue: { enqueue: async () => undefined },
      features: { repairIntake: false },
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


const TASK = { summary_title: 'ซ่อมปั๊มน้ำชั้น 2', category: 'assets_facilities', topic: 'asset_maintenance', sensitivity_subject: 'general' };
const create = (over: Record<string, unknown> = {}, by = GM1, commandId?: string) => act(by, 'create_gm_task', { ...TASK, ...over }, commandId);
const made = async (over: Record<string, unknown> = {}, by = GM1) => {
  harness.setNow(NOW);
  const reply = await create(over, by);
  expect(reply, JSON.stringify(reply.body)).toMatchObject({ status: 200 });
  return reply.body.result as { readonly request_id: string } & Record<string, unknown>;
};
const read = (collection: string, id: string) => readDoc(harness.db, `${collection}/${id}`);
const noticesOf = async (id: string) =>
  [...(await readCollection(harness.db, 'outbox')).values()]
    .filter((entry) => entry.request_id === id)
    .map((entry) => [entry.event_kind, entry.recipient_id, entry.audience, entry.actor_id])
    .sort();
const requests = async () => (await readCollection(harness.db, 'requests')).size;

describe('create_gm_task (สร้างงาน GM)', () => {
  it('the title and category are enough: it is the creator’s, nobody is told', async () => {
    const result = await made();
    expect(result).toEqual({ request_id: result.request_id, request_number: expect.stringMatching(/^DEV-\d{4}$/), status: 'queued', is_assigned: true, revision: 1, assignee_label: NAMES[GM1] });
    const board = await read('gm_request_summaries', result.request_id);
    expect(board).toMatchObject({ assignee_id: GM1, topic: 'asset_maintenance', revision: 1 });
    for (const field of ['location_id', 'handler_id']) expect(board).not.toHaveProperty(field);
    expect(await noticesOf(result.request_id)).toEqual([]);
  });

  it('a place, another owner and a second GM: each is told once, in words of their own', async () => {
    const { request_id: id, ...result } = await made({ location_id: 'loc-fac16', assignee_id: GM2, handler_id: GM3, related_person_ids: [EMPLOYEE, GM3] });
    expect(result).toMatchObject({ is_assigned: true, assignee_label: NAMES[GM2] });
    expect(result).not.toHaveProperty('assignee_on_leave');
    expect(await read('gm_request_summaries', id)).toMatchObject({ location_id: 'loc-fac16', assignee_id: GM2, assignee_label: NAMES[GM2], handler_id: GM3, handler_label: NAMES[GM3] });
    expect(await read('viewer_jobs', id)).toMatchObject({ location_id: 'loc-fac16' });
    expect(JSON.stringify(await read('viewer_jobs', id))).not.toContain(NAMES[GM2]);
    expect(await noticesOf(id)).toEqual([
      ['related_added', EMPLOYEE, 'related', GM1],
      ['request_assigned', GM2, 'gm', GM1],
      ['request_delegated', GM3, 'gm', GM1],
    ]);
    expect((await readDoc(harness.db, `requests/${id}/history/created`))?.assignee_id).toBe(GM2);
    expect(await readDoc(harness.db, `requests/${id}/gm_history/r000001`)).toEqual({ kind: 'delegated', at: NOW, actor_id: GM1, revision: 1, handler_id: GM3 });
    // The second person works on it like after “จ่ายงาน”.
    expect(await act(GM3, 'accept_request', { request_id: id, expected_revision: 1 })).toMatchObject({ status: 200, body: { result: { status: 'in_progress' } } });
  });

  it('who the second person is stays inside the GM team', async () => {
    const { request_id: id } = await made({ handler_id: GM3 });
    const outside = JSON.stringify([await read('requests', id), await read('request_summaries', id), await read('viewer_jobs', id), [...(await readCollection(harness.db, `requests/${id}/history`)).values()]]);
    expect(outside).toContain(TASK.summary_title);
    expect(outside).not.toMatch(/u05\.gm\.three|สาม ดี|handler|delegated/);
  });

  it('given to someone else and kept to do myself: only the owner is told', async () => {
    const { request_id: id } = await made({ assignee_id: GM2, handler_id: GM1 });
    expect(await noticesOf(id)).toEqual([['request_assigned', GM2, 'gm', GM1]]);
  });

  it('an owner on leave is allowed and said', async () => {
    await harness.db.doc(`gm_profiles/${GM2}`).set({ presence_status: { kind: 'on_leave' }, presence_updated_at: new Date(NOW), leave_ends_on: '2026-12-29' });
    expect(await made({ assignee_id: GM2 })).toMatchObject({ is_assigned: true, assignee_on_leave: true });
    await harness.db.doc(`gm_profiles/${GM2}`).set({ presence_status: { kind: 'unspecified' } });
  });

  it('a confidential one leaves nothing for other people, and names nobody who was not confirmed', async () => {
    harness.setNow(NOW);
    const secret = { summary_title: 'สัญญาเช่าโกดังสมมติ', topic: 'asset_lease', sensitivity_subject: 'contract', location_id: 'loc-fac16' };
    const before = await requests();
    expect(await create({ ...secret, related_person_ids: [EMPLOYEE] })).toMatchObject({ status: 422, body: { error: 'CONFIDENTIAL_GRANT_REQUIRED' } });
    expect(await requests()).toBe(before);
    const { request_id: id } = await made({ ...secret, assignee_id: GM2 });
    expect(await read('gm_request_summaries', id)).toMatchObject({ is_confidential: true, location_id: 'loc-fac16' });
    for (const collection of ['viewer_jobs', 'request_summaries']) expect(await read(collection, id)).toBeUndefined();
    const [notice] = [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.request_id === id);
    expect(notice).toMatchObject({ recipient_id: GM2, confidential: true });
    expect(logs.lines.join('\n')).not.toContain(secret.summary_title);
  });

  it('refusals write nothing', async () => {
    const before = await requests();
    for (const [over, error] of [
      [{ location_id: 'loc-old' }, 'LOCATION_UNAVAILABLE'],
      [{ location_id: 'loc-nowhere' }, 'LOCATION_UNAVAILABLE'],
      [{ assignee_id: EMPLOYEE }, 'ASSIGNEE_NOT_AVAILABLE'],
      [{ handler_id: GM_OFF }, 'ASSIGNEE_NOT_AVAILABLE'],
      [{ handler_id: GM1 }, 'ALREADY_ASSIGNED'],
      [{ topic: 'gov_fda' }, 'TOPIC_CATEGORY_MISMATCH'],
    ] as const) {
      expect(await create(over)).toMatchObject({ status: 422, body: { error } });
    }
    expect(await create({ assignee_id: GM2 }, EMPLOYEE)).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect(await requests()).toBe(before);
  });

  it('sent twice: one job, told once', async () => {
    harness.setNow(NOW);
    const before = await requests();
    const commandId = randomUUID();
    const first = await create({ assignee_id: GM2 }, GM1, commandId);
    const again = await create({ assignee_id: GM2 }, GM1, commandId);
    expect(again.body.result).toEqual(first.body.result);
    expect(await requests()).toBe(before + 1);
    expect(await noticesOf((first.body.result as { request_id: string }).request_id)).toHaveLength(1);
  });
});

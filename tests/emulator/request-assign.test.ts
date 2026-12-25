// FU-04 / U04 (D-TP-50) — assign through the HTTP API on the emulators (Part 6 §6.6 `assign`): one GM becomes
// responsible, checked against the GMs and their leave as they are now; the two GMs concerned are told,
// the requester is not; the pin of the GM who had it goes; and the list of GMs the sheet shows. Emulator
// only (demo-* project); people, places and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CommandRejected, type MaintenanceCatalog } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;

const GM1 = 'u04.gm.one@tdfb.co';
const GM2 = 'u04.gm.two@tdfb.co';
const EMPLOYEE = 'u04.employee@tdfb.co';
const GM_OFF = 'u04.gm.off@tdfb.co';
const OTHER = 'u04.other@tdfb.co';
const NAMES: Readonly<Record<string, string>> = {
  [GM1]: 'คุณจีเอ็ม หนึ่ง เอ',
  [GM2]: 'คุณจีเอ็ม สอง บี',
  [GM_OFF]: 'คุณจีเอ็ม ปิดแล้ว',
  [EMPLOYEE]: 'คุณผู้แจ้ง ซี',
  [OTHER]: 'คุณคนอื่น อี',
};

const CATALOG: MaintenanceCatalog = {
  async resolve(_tx, selection) {
    if (selection.location_id !== 'loc-fac16' || selection.symptom_key !== 'internet_down') throw new CommandRejected('CATALOG_UNKNOWN', 'unknown');
    return { location: { id: 'loc-fac16', label: 'FAC16' }, symptom: { key: 'internet_down', label: 'อินเทอร์เน็ตใช้ไม่ได้' } };
  },
};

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

const request = (id: string) => readDoc(harness.db, `requests/${id}`);
const revisionOf = async (id: string) => (await request(id))?.revision as number;
const children = async (id: string, child: string) => [...(await readCollection(harness.db, `requests/${id}/${child}`)).entries()];
const history = async (id: string) => (await children(id, 'history')).map(([, event]) => event);
const outboxOf = async (id: string) => [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.request_id === id);

const open = async () =>
  [...(await readCollection(harness.db, 'request_summaries')).entries()]
    .filter(([, summary]) => ['queued', 'in_progress', 'waiting', 'on_hold'].includes(String(summary.status)))
    .map(([id]) => id)
    .sort()
    .slice(0, 20);

async function newRepair(): Promise<string> {
  harness.setNow(NOW);
  const reply = await act(EMPLOYEE, 'create_maintenance', { location_id: 'loc-fac16', symptom_key: 'internet_down', description: 'โต๊ะ 4 เน็ตหลุด', known_duplicate_ids: await open() });
  expect(reply.status).toBe(200);
  return (reply.body.result as { request_id: string }).request_id;
}

async function accepted(id: string): Promise<void> {
  harness.setNow(NOW + HOUR);
  expect((await act(GM1, 'accept_request', { request_id: id, expected_revision: await revisionOf(id) })).status).toBe(200);
}

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: personId !== GM_OFF, role: [GM1, GM2, GM_OFF].includes(personId) ? 'gm_staff' : 'requester' });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { maintenance: GM1, document_request: GM2 } });
  for (const gm of [GM1, GM2]) batch.set(harness.db.doc(`gm_profiles/${gm}`), { presence_status: { kind: 'unspecified' } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-31', '2027-01-01'] });
  await batch.commit();
  const roles: Record<string, string> = { [GM1]: 'gm_staff', [GM2]: 'gm_staff', [EMPLOYEE]: 'requester', [OTHER]: 'requester' };
  for (const [personId, role] of Object.entries(roles)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
  }
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-u04-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: CATALOG,
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory(),
      taskQueue: { enqueue: async () => undefined },
      features: { repairIntake: true },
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

const assign = async (id: string, assigneeId: string, by = GM1, revision?: number) =>
  act(by, 'assign_request', { request_id: id, expected_revision: revision ?? (await revisionOf(id)), assignee_id: assigneeId });
const noticesOf = async (id: string) =>
  (await outboxOf(id)).filter((entry) => !['request_created', 'request_accepted'].includes(String(entry.event_kind))).map((entry) => [entry.event_kind, entry.recipient_id, entry.audience, entry.actor_id]).sort();
const profile = (who: string) => harness.db.doc(`gm_profiles/${who}`);
async function members(who: string): Promise<Reply> {
  const response = await fetch(`${baseUrl}/api/gm/members`, { headers: { authorization: `Bearer ${tokens.get(who) ?? ''}` } });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('assign_request', () => {
  it('in progress: the other GM has it now, on the request and the boards; both GMs are told, the requester is not', async () => {
    const id = await newRepair();
    await accepted(id);
    await profile(GM1).set({ presence_status: { kind: 'unspecified' }, focus_request_id: id });
    const at = NOW + 2 * HOUR;
    harness.setNow(at);
    const reply = await assign(id, GM2);
    expect(reply).toMatchObject({ status: 200, body: { result: { request_id: id, revision: 3, status: 'in_progress', assignee_on_leave: false } } });
    expect(await request(id)).toMatchObject({ status: 'in_progress', assignee_id: GM2, assignee_display: { display_name: NAMES[GM2] }, last_updated_at: at, revision: 3 });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ assignee_id: GM2, assignee_label: NAMES[GM2], revision: 3, requester_confirms: true });
    expect((await history(id)).find((event) => event.kind === 'assigned')).toMatchObject({ actor_id: GM1, assignee_id: GM2, previous_assignee_id: GM1, revision: 3 });
    // The actor gave away their own request: only the new GM hears it.
    expect(await noticesOf(id)).toEqual([['request_assigned', GM2, 'gm', GM1]]);
    // “กำลังทำตอนนี้” of the GM who had it is released.
    expect(await readDoc(harness.db, `gm_profiles/${GM1}`)).not.toHaveProperty('focus_request_id');
  });

  it('a GM taking it, or a third GM giving it on: the GM who had it is told which', async () => {
    const taken = await newRepair(); // GM1 is the default owner
    harness.setNow(NOW + HOUR);
    expect((await assign(taken, GM2, GM2)).status).toBe(200);
    expect(await request(taken)).toMatchObject({ status: 'queued', assignee_id: GM2 });
    expect(await noticesOf(taken)).toEqual([['request_taken_over', GM1, 'gm', GM2]]);
    const given = taken;
    expect((await assign(given, GM1, GM1)).status).toBe(200);
    expect(await noticesOf(given)).toEqual([
      ['request_taken_over', GM1, 'gm', GM2],
      ['request_taken_over', GM2, 'gm', GM1],
    ]);
  });

  it('someone on leave now can be chosen: the answer says so; yesterday’s one-day leave does not count', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    await profile(GM2).set({ presence_status: { kind: 'on_leave' }, presence_updated_at: NOW, leave_ends_on: '2026-12-30' });
    expect(await assign(id, GM2)).toMatchObject({ status: 200, body: { result: { assignee_on_leave: true } } });
    expect(await request(id)).toMatchObject({ assignee_id: GM2 });
    expect((await members(GM1)).body.items).toEqual([
      expect.objectContaining({ person_id: GM2, display_name: NAMES[GM2], presence: 'on_leave', leave_ends_on: '2026-12-30' }),
      expect.objectContaining({ person_id: GM1, display_name: NAMES[GM1], presence: 'unspecified' }),
    ]);
    await assign(id, GM1);
    await profile(GM2).set({ presence_status: { kind: 'on_leave' }, presence_updated_at: NOW - 24 * HOUR });
    expect(await assign(id, GM2)).toMatchObject({ status: 200, body: { result: { assignee_on_leave: false } } });
    await profile(GM2).set({ presence_status: { kind: 'unspecified' } });
  });

  it('refuses a person who is not an active GM, the same GM again, a non-GM caller, and a finished request', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    for (const who of [EMPLOYEE, GM_OFF, 'u04.nobody@tdfb.co']) expect(await assign(id, who)).toMatchObject({ status: 422, body: { error: 'ASSIGNEE_NOT_AVAILABLE' } });
    expect(await assign(id, GM1)).toMatchObject({ status: 422, body: { error: 'ALREADY_ASSIGNED' } });
    expect(await assign(id, GM2, EMPLOYEE)).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect(await assign(id, GM2, OTHER)).toMatchObject({ status: 404, body: { error: 'REQUEST_NOT_FOUND' } });
    expect((await act(GM1, 'cancel_request', { request_id: id, expected_revision: 1, reason: 'แจ้งซ้ำ' })).status).toBe(200);
    expect(await assign(id, GM2)).toMatchObject({ status: 422, body: { error: 'INVALID_TRANSITION' } });
    expect(await noticesOf(id)).toEqual([['request_cancelled', EMPLOYEE, 'requester', undefined]]);
  });

  it('two GMs at once: the slower one is refused with the latest state and nothing is written over', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    expect((await act(GM2, 'accept_request', { request_id: id, expected_revision: 1, take_over: true })).status).toBe(200);
    expect(await assign(id, GM1, GM1, 1)).toMatchObject({ status: 409, body: { error: 'REVISION_CONFLICT', current: { revision: 2, status: 'in_progress' } } });
    expect(await request(id)).toMatchObject({ assignee_id: GM2, revision: 2 });
  });

  it('a repeated command answers the same and tells nobody twice', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    const commandId = randomUUID();
    const payload = { request_id: id, expected_revision: 1, assignee_id: GM2 };
    const first = await act(GM1, 'assign_request', payload, commandId);
    expect(await act(GM1, 'assign_request', payload, commandId)).toMatchObject({ status: 200, body: { replayed: true, result: first.body.result } });
    expect(await noticesOf(id)).toHaveLength(1);
  });

  it('on hold: still on hold for the new GM, who gets it back in progress when it is released', async () => {
    const id = await newRepair();
    await accepted(id);
    harness.setNow(NOW + 2 * HOUR);
    await act(GM1, 'hold_request', { request_id: id, expected_revision: 2 });
    expect(await assign(id, GM2)).toMatchObject({ status: 200, body: { result: { status: 'on_hold' } } });
    expect(await request(id)).toMatchObject({ held_from_status: 'in_progress', hold_interval_seq: 1, assignee_id: GM2 });
    expect(await act(GM2, 'release_hold', { request_id: id, expected_revision: 4 })).toMatchObject({ status: 200, body: { result: { status: 'in_progress' } } });
  });
});

describe('GET /api/gm/members', () => {
  it('active GMs only, and only for a GM', async () => {
    expect(((await members(GM1)).body.items as { person_id: string }[]).map((item) => item.person_id).sort()).toEqual([GM1, GM2]);
    expect(await members(EMPLOYEE)).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect((await members('nobody')).status).toBe(401);
  });
});

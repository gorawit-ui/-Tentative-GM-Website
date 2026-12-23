// U10 (D-TP-52, D-TP-54, D-TP-59) — “จ่ายงาน” through the HTTP API on the emulators: the main owner stays and a
// second GM has the request too; either of them finishes the whole of it; only the GMs concerned are told, and
// nobody outside the GM team can tell. Emulator only (demo-* project); people, places and IDs are synthetic.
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

const GM1 = 'u10.gm.one@tdfb.co';
const GM2 = 'u10.gm.two@tdfb.co';
const EMPLOYEE = 'u10.employee@tdfb.co';
const GM_OFF = 'u10.gm.off@tdfb.co';
const GM3 = 'u10.gm.three@tdfb.co';
const ADMIN = 'u10.admin@tdfb.co';
const NAMES: Readonly<Record<string, string>> = {
  [GM1]: 'คุณจีเอ็ม หนึ่ง เอ',
  [GM2]: 'คุณจีเอ็ม สอง บี',
  [GM_OFF]: 'คุณจีเอ็ม ปิดแล้ว',
  [EMPLOYEE]: 'คุณผู้แจ้ง ซี',
  [GM3]: 'คุณจีเอ็ม สาม ดี',
  [ADMIN]: 'คุณแอดมิน เอฟ',
};

const ROLES: Readonly<Record<string, string>> = { [GM1]: 'gm_staff', [GM2]: 'gm_staff', [GM3]: 'gm_staff', [ADMIN]: 'gm_admin', [EMPLOYEE]: 'requester' };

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
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: personId !== GM_OFF, role: ROLES[personId] ?? 'gm_staff' });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { maintenance: GM1, document_request: GM2 } });
  for (const gm of [GM1, GM2, GM3]) batch.set(harness.db.doc(`gm_profiles/${gm}`), { presence_status: { kind: 'unspecified' } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-31', '2027-01-01'] });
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
      newRequestId: () => `req-u10-${String(++ids).padStart(4, '0')}`,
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

const give = async (id: string, handlerId: string | undefined, by = GM1) =>
  act(by, 'delegate_request', { request_id: id, expected_revision: await revisionOf(id), ...(handlerId === undefined ? {} : { handler_id: handlerId }) });
const board = (id: string) => readDoc(harness.db, `gm_request_summaries/${id}`);
/** What anyone outside the GM team reads of a request. */
const outside = async (id: string) => JSON.stringify([await request(id), await readDoc(harness.db, `request_summaries/${id}`), await readDoc(harness.db, `viewer_jobs/${id}`), await history(id)]);

describe('delegate_request (จ่ายงาน)', () => {
  it('both people have it; the second and nobody else is told; the SLA, the status and what others read stay', async () => {
    const id = await newRepair();
    await accepted(id);
    const before = await request(id);
    const detailBefore = await readDoc(harness.db, `gm_request_details/${id}`);
    harness.setNow(NOW + 2 * HOUR);
    expect(await give(id, GM2)).toMatchObject({ status: 200, body: { result: { request_id: id, revision: 3, status: 'in_progress', assignee_on_leave: false } } });
    expect(await board(id)).toMatchObject({ assignee_id: GM1, assignee_label: NAMES[GM1], handler_id: GM2, handler_label: NAMES[GM2], revision: 3 });
    // Only the revision and the GM progress clock moved: no unread step for the requester.
    expect(await request(id)).toEqual({ ...before, revision: 3, last_updated_at: NOW + 2 * HOUR });
    expect(await readDoc(harness.db, `gm_request_details/${id}`)).toEqual({ ...detailBefore, handler_id: GM2 });
    expect(await noticesOf(id)).toEqual([['request_delegated', GM2, 'gm', GM1]]);
    expect((await children(id, 'gm_history')).map(([, event]) => event).find((event) => event.kind === 'delegated')).toEqual({ kind: 'delegated', at: NOW + 2 * HOUR, actor_id: GM1, revision: 3, handler_id: GM2 });
    expect(await outside(id)).not.toMatch(/u10\.gm\.two|สอง บี|handler|delegated/);
  });

  it('either of them finishes the whole request; the other one hears it', async () => {
    const id = await newRepair();
    await accepted(id);
    await give(id, GM2);
    expect(await act(GM2, 'complete_request', { request_id: id, expected_revision: 3, resolution_summary: 'ต่อสายใหม่แล้ว' })).toMatchObject({ status: 200, body: { result: { status: 'completed' } } });
    expect(await board(id)).toMatchObject({ status: 'completed', assignee_id: GM1, handler_id: GM2 });
    const told = (await noticesOf(id)).filter(([kind]) => kind === 'request_completed');
    expect(told).toEqual([
      ['request_completed', EMPLOYEE, 'requester', undefined],
      ['request_completed', GM1, 'gm', GM2],
    ]);
    // “ยังไม่เรียบร้อย” comes back to both.
    expect(await act(EMPLOYEE, 'report_not_resolved', { request_id: id, expected_revision: 4, completion_cycle_id: 1, reason: 'ยังหลุดอยู่' })).toMatchObject({ status: 200 });
    expect((await noticesOf(id)).filter(([kind]) => kind === 'request_not_resolved').map(([, who]) => who)).toEqual([GM1, GM2]);
    // Whose cancel it is does not matter either.
    expect(await act(GM1, 'cancel_request', { request_id: id, expected_revision: 5, reason: 'แจ้งซ้ำ' })).toMatchObject({ status: 200 });
    expect((await noticesOf(id)).filter(([kind, , audience]) => kind === 'request_cancelled' && audience === 'gm')).toEqual([['request_cancelled', GM2, 'gm', GM1]]);
  });

  it('a queued request: the second person accepts it without taking it over', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    expect(await give(id, GM2)).toMatchObject({ status: 200, body: { result: { status: 'queued' } } });
    expect(await act(GM3, 'accept_request', { request_id: id, expected_revision: 2 })).toMatchObject({ status: 422, body: { error: 'TAKEOVER_CONFIRMATION_REQUIRED' } });
    expect(await act(GM2, 'accept_request', { request_id: id, expected_revision: 2 })).toMatchObject({ status: 200, body: { result: { status: 'in_progress' } } });
    expect(await board(id)).toMatchObject({ assignee_id: GM1, handler_id: GM2 });
    expect((await noticesOf(id)).map(([kind]) => kind)).toEqual(['request_delegated']);
  });

  it('to another GM, then taken out: the ones concerned are told and the pin of who had it goes', async () => {
    const id = await newRepair();
    await accepted(id);
    await give(id, GM2);
    await profile(GM2).set({ presence_status: { kind: 'unspecified' }, focus_request_id: id });
    await profile(GM1).set({ presence_status: { kind: 'unspecified' }, focus_request_id: id });
    expect(await give(id, GM3, ADMIN)).toMatchObject({ status: 200 });
    expect(await readDoc(harness.db, `gm_profiles/${GM2}`)).not.toHaveProperty('focus_request_id');
    expect(await readDoc(harness.db, `gm_profiles/${GM1}`)).toHaveProperty('focus_request_id', id);
    expect(await noticesOf(id)).toEqual([
      ['request_delegated', GM3, 'gm', ADMIN],
      ['request_delegated', GM2, 'gm', GM1],
      ['request_delegated_on', GM1, 'gm', ADMIN],
      ['request_delegation_ended', GM2, 'gm', ADMIN],
    ]);
    expect(await give(id, undefined, GM3)).toMatchObject({ status: 200 });
    expect(await board(id)).not.toHaveProperty('handler_id');
    expect(await board(id)).not.toHaveProperty('handler_label');
    expect((await noticesOf(id)).at(-1)).toEqual(['request_returned', GM1, 'gm', GM3]);
    await profile(GM1).set({ presence_status: { kind: 'unspecified' } });
  });

  it('โอนงาน to the second person: one person has it again', async () => {
    const id = await newRepair();
    await accepted(id);
    await give(id, GM2);
    expect(await assign(id, GM2)).toMatchObject({ status: 200 });
    expect(await board(id)).toMatchObject({ assignee_id: GM2 });
    expect(await board(id)).not.toHaveProperty('handler_id');
    expect(await readDoc(harness.db, `gm_request_details/${id}`)).not.toHaveProperty('handler_id');
  });

  it('refusals write nothing: not a GM, no main owner, the same person, nobody to take out, a late revision', async () => {
    const id = await newRepair();
    await accepted(id);
    for (const who of [EMPLOYEE, GM_OFF]) expect(await give(id, who)).toMatchObject({ status: 422, body: { error: 'ASSIGNEE_NOT_AVAILABLE' } });
    expect(await give(id, GM1)).toMatchObject({ status: 422, body: { error: 'ALREADY_ASSIGNED' } });
    expect(await give(id, undefined)).toMatchObject({ status: 422, body: { error: 'NOT_DELEGATED' } });
    expect(await give(id, GM2, EMPLOYEE)).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect(await act(GM1, 'delegate_request', { request_id: id, expected_revision: 1, handler_id: GM2 })).toMatchObject({ status: 409, body: { error: 'REVISION_CONFLICT' } });
    expect(await noticesOf(id)).toEqual([]);
    expect(await revisionOf(id)).toBe(2);
  });

  it('a repeated command answers the same and tells nobody twice', async () => {
    const id = await newRepair();
    const payload = { request_id: id, expected_revision: 1, handler_id: GM2 };
    const commandId = randomUUID();
    const first = await act(GM1, 'delegate_request', payload, commandId);
    expect(await act(GM1, 'delegate_request', payload, commandId)).toMatchObject({ status: 200, body: { replayed: true, result: first.body.result } });
    expect(await noticesOf(id)).toHaveLength(1);
  });

  it('a confidential request: the board copy stays GM only and the notice is marked confidential', async () => {
    harness.setNow(NOW);
    const made = await act(GM1, 'create_gm_task', { summary_title: 'เรื่องลับทดสอบ', category: 'documents_admin', sensitivity_subject: 'contract' });
    expect(made).toMatchObject({ status: 200 });
    const id = (made.body.result as { request_id: string }).request_id;
    if ((await board(id))?.assignee_id === undefined) expect(await assign(id, GM1, GM2)).toMatchObject({ status: 200 });
    expect(await give(id, GM2)).toMatchObject({ status: 200 });
    expect(await board(id)).toMatchObject({ is_confidential: true, handler_id: GM2 });
    expect((await outboxOf(id)).find((entry) => entry.event_kind === 'request_delegated')).toMatchObject({ recipient_id: GM2, confidential: true });
    expect(await readDoc(harness.db, `request_summaries/${id}`)).toBeUndefined();
    expect(await readDoc(harness.db, `viewer_jobs/${id}`)).toBeUndefined();
  });
});

describe('an account switched off (D-A10-2) with two people on the request', () => {
  const admin = async (type: string, payload: Record<string, unknown>) => {
    const response = await fetch(`${baseUrl}/api/admin/commands`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.get(ADMIN) ?? ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ command_id: randomUUID(), type, payload }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const openOf = async (who: string) => {
    const response = await fetch(`${baseUrl}/api/admin/people`, { headers: { authorization: `Bearer ${tokens.get(ADMIN) ?? ''}` } });
    return ((await response.json()) as { people: { person_id: string; open_assigned: number }[] }).people.find((person) => person.person_id === who)?.open_assigned;
  };

  it('counts both kinds; the main owner’s work passes to the second person, the second person only leaves', async () => {
    // GM3 is the main owner of one and the second person of another.
    const main = await newRepair();
    await accepted(main);
    await assign(main, GM3);
    await give(main, GM2);
    const second = await newRepair();
    await accepted(second);
    await give(second, GM3);
    const left = { at: NOW + HOUR };
    expect(await openOf(GM3)).toBe(2);
    harness.setNow(NOW + 5 * HOUR);
    expect(await admin('set_person_active', { person_id: GM3, active: false })).toMatchObject({ status: 409, body: { error: 'OPEN_REQUESTS_ASSIGNED', current: { open_assigned: 2 } } });
    expect(await admin('set_person_active', { person_id: GM3, active: false, release_open_requests: 2 })).toMatchObject({ status: 200, body: { result: { released: 2 } } });
    expect(await board(main)).toMatchObject({ status: 'in_progress', assignee_id: GM2, last_updated_at: left.at });
    expect(await board(main)).not.toHaveProperty('handler_id');
    expect((await noticesOf(main)).filter(([, , , actor]) => actor === 'system')).toEqual([['request_inherited', GM2, 'gm', 'system']]);
    expect(await board(second)).toMatchObject({ status: 'in_progress', assignee_id: GM1, last_updated_at: left.at });
    expect(await board(second)).not.toHaveProperty('handler_id');
    expect((await noticesOf(second)).filter(([, , , actor]) => actor === 'system')).toEqual([['request_returned', GM1, 'gm', 'system']]);
    expect(await outside(second)).not.toMatch(/u10\.gm\.three|handler/);
    expect(await openOf(GM3)).toBe(0);
  });
});

// TP02 — hold / release through the HTTP API on the emulators (D-TP-8/17/38): one transaction per
// command with `expected_revision`, the stored hold fields, one hold interval document per hold
// (`requests/{id}/hold_intervals/h{n}`, closed on release or cancel), history for people with detail
// access, the GM's reason in gm_history only, no notice to the requester, and the GM task's topic and
// priority on the GM board. Emulator only (demo-* project); people, places and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { holdIntervalsForSla, type HoldIntervalDocument } from '@gm/contracts';
import { CommandRejected, type MaintenanceCatalog } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;

const GM1 = 'tp02.gm.one@tdfb.co';
const GM2 = 'tp02.gm.two@tdfb.co';
const EMPLOYEE = 'tp02.employee@tdfb.co';
const OTHER = 'tp02.other@tdfb.co';
const NAMES: Readonly<Record<string, string>> = {
  [GM1]: 'คุณจีเอ็ม หนึ่ง เอ',
  [GM2]: 'คุณจีเอ็ม สอง บี',
  [EMPLOYEE]: 'คุณผู้แจ้ง ซี',
  [OTHER]: 'คุณคนอื่น อี',
};
const HOLD_REASON = 'รอช่างนัดวันเข้ามาหลังปีใหม่';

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
const holdIntervals = async (id: string) => await children(id, 'hold_intervals');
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

async function hold(id: string, at: number, reason?: string): Promise<Reply> {
  harness.setNow(at);
  return act(GM1, 'hold_request', { request_id: id, expected_revision: await revisionOf(id), ...(reason === undefined ? {} : { reason }) });
}

async function release(id: string, at: number, by = GM1): Promise<Reply> {
  harness.setNow(at);
  return act(by, 'release_hold', { request_id: id, expected_revision: await revisionOf(id) });
}

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: true, role: [GM1, GM2].includes(personId) ? 'gm_staff' : 'requester' });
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
      newRequestId: () => `req-tp02-${String(++ids).padStart(4, '0')}`,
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

describe('hold_request', () => {
  it('in progress → on_hold: hold fields, an open interval, history without the reason, the reason in gm_history, both boards', async () => {
    const id = await newRepair();
    await accepted(id);
    const heldAt = NOW + 2 * HOUR;
    const reply = await hold(id, heldAt, `  ${HOLD_REASON}  `);
    expect(reply).toMatchObject({ status: 200, body: { replayed: false, result: { request_id: id, revision: 3, status: 'on_hold' } } });
    expect(await request(id)).toMatchObject({
      status: 'on_hold',
      assignee_id: GM1,
      held_from_status: 'in_progress',
      hold_started_at: heldAt,
      hold_interval_seq: 1,
      last_updated_at: heldAt,
      revision: 3,
    });
    expect(await holdIntervals(id)).toEqual([
      ['h000001', { interval_id: 1, started_at: heldAt, held_from_status: 'in_progress', opened_by_id: GM1 }],
    ]);
    const held = (await history(id)).find((event) => event.kind === 'held');
    expect(held).toMatchObject({ kind: 'held', at: heldAt, actor_id: GM1, revision: 3, held_from_status: 'in_progress' });
    expect(JSON.stringify(held)).not.toContain(HOLD_REASON);
    expect(JSON.stringify(await request(id))).not.toContain(HOLD_REASON);
    expect((await children(id, 'gm_history')).map(([, event]) => event)).toEqual([
      expect.objectContaining({ kind: 'held', revision: 3, reason: HOLD_REASON }),
    ]);
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ status: 'on_hold', held_from_status: 'in_progress', hold_started_at: heldAt, priority: 'normal' });
    const summary = await readDoc(harness.db, `request_summaries/${id}`);
    expect(summary).toMatchObject({ status: 'on_hold' });
    for (const field of ['held_from_status', 'hold_started_at', 'priority', 'topic']) expect(summary).not.toHaveProperty(field);
    // D-TP-8: holding is the GM's own planning; nobody is sent a notice.
    expect((await outboxOf(id)).filter((entry) => !['request_created', 'request_accepted'].includes(String(entry.event_kind)))).toEqual([]);
  });

  it('a queued request can be held too, without a reason', async () => {
    const id = await newRepair();
    expect(await hold(id, NOW + HOUR)).toMatchObject({ status: 200, body: { result: { status: 'on_hold' } } });
    expect(await request(id)).toMatchObject({ held_from_status: 'queued' });
    expect(await children(id, 'gm_history')).toEqual([]);
  });

  it('only GM; not from waiting; accept and complete wait for the release', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    expect(await act(EMPLOYEE, 'hold_request', { request_id: id, expected_revision: 1 })).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
    expect(await act(OTHER, 'hold_request', { request_id: id, expected_revision: 1 })).toMatchObject({ status: 404, body: { error: 'REQUEST_NOT_FOUND' } });
    await accepted(id);
    harness.setNow(NOW + 2 * HOUR);
    expect((await act(GM1, 'enter_waiting', { request_id: id, expected_revision: 2, waiting_on: { kind: 'contractor', name: 'ร้านแอร์' } })).status).toBe(200);
    expect(await hold(id, NOW + 3 * HOUR)).toMatchObject({ status: 422, body: { error: 'INVALID_TRANSITION' } });

    const other = await newRepair();
    await hold(other, NOW + HOUR);
    expect(await act(GM2, 'accept_request', { request_id: other, expected_revision: 2 })).toMatchObject({ status: 422, body: { error: 'INVALID_TRANSITION' } });
    expect(await act(GM1, 'complete_request', { request_id: other, expected_revision: 2, resolution_summary: 'x' })).toMatchObject({ status: 422, body: { error: 'INVALID_TRANSITION' } });
    expect(await act(EMPLOYEE, 'release_hold', { request_id: other, expected_revision: 2 })).toMatchObject({ status: 403, body: { error: 'GM_ONLY' } });
  });

  it('a stale revision is refused with the latest state; a repeated command replays without a second interval', async () => {
    const id = await newRepair();
    harness.setNow(NOW + HOUR);
    const commandId = randomUUID();
    const first = await act(GM1, 'hold_request', { request_id: id, expected_revision: 1 }, commandId);
    expect(first.status).toBe(200);
    expect(await act(GM1, 'hold_request', { request_id: id, expected_revision: 1 }, commandId)).toMatchObject({ status: 200, body: { replayed: true, result: first.body.result } });
    expect(await act(GM2, 'hold_request', { request_id: id, expected_revision: 1 })).toMatchObject({ status: 409, body: { error: 'REVISION_CONFLICT', current: { revision: 2, status: 'on_hold' } } });
    expect(await holdIntervals(id)).toHaveLength(1);
  });
});

describe('release_hold', () => {
  it('back to in_progress with the assignee kept; hold fields gone; the interval closed; history keeps the interval', async () => {
    const id = await newRepair();
    await accepted(id);
    const heldAt = NOW + 2 * HOUR;
    await hold(id, heldAt);
    const releasedAt = NOW + 5 * HOUR;
    expect(await release(id, releasedAt, GM2)).toMatchObject({ status: 200, body: { result: { revision: 4, status: 'in_progress' } } });
    const stored = await request(id);
    expect(stored).toMatchObject({ status: 'in_progress', assignee_id: GM1, last_updated_at: releasedAt, hold_interval_seq: 1 });
    for (const field of ['held_from_status', 'hold_started_at']) expect(stored).not.toHaveProperty(field);
    const gm = await readDoc(harness.db, `gm_request_summaries/${id}`);
    for (const field of ['held_from_status', 'hold_started_at']) expect(gm).not.toHaveProperty(field);
    expect(await holdIntervals(id)).toEqual([
      ['h000001', { interval_id: 1, started_at: heldAt, held_from_status: 'in_progress', opened_by_id: GM1, released_at: releasedAt, ended_by: 'released', closed_by_id: GM2 }],
    ]);
    expect((await history(id)).find((event) => event.kind === 'hold_released')).toMatchObject({
      actor_id: GM2,
      revision: 4,
      ended_hold_interval: { interval_id: 1, started_at: heldAt, released_at: releasedAt },
    });
  });

  it('a second hold opens interval 2; the SLA pauses for both', async () => {
    const id = await newRepair();
    await accepted(id);
    await hold(id, NOW + 2 * HOUR);
    await release(id, NOW + 3 * HOUR);
    await hold(id, NOW + 4 * HOUR);
    expect(await request(id)).toMatchObject({ hold_interval_seq: 2, hold_started_at: NOW + 4 * HOUR });
    const stored = (await holdIntervals(id)).map(([, data]) => data as unknown as HoldIntervalDocument);
    expect(holdIntervalsForSla(stored)).toEqual([
      { startedAt: NOW + 2 * HOUR, releasedAt: NOW + 3 * HOUR },
      { startedAt: NOW + 4 * HOUR },
    ]);
  });

  it('nothing on hold → INVALID_TRANSITION', async () => {
    const id = await newRepair();
    expect(await release(id, NOW + HOUR)).toMatchObject({ status: 422, body: { error: 'INVALID_TRANSITION' } });
  });
});

describe('cancel while on hold', () => {
  it('ends the hold: interval closed as cancelled, hold fields gone, the requester told of the cancel', async () => {
    const id = await newRepair();
    await accepted(id);
    await hold(id, NOW + 2 * HOUR);
    harness.setNow(NOW + 6 * HOUR);
    expect(await act(GM1, 'cancel_request', { request_id: id, expected_revision: await revisionOf(id), reason: 'ผู้แจ้งย้ายโต๊ะแล้ว' })).toMatchObject({ status: 200, body: { result: { status: 'cancelled' } } });
    const stored = await request(id);
    for (const field of ['held_from_status', 'hold_started_at']) expect(stored).not.toHaveProperty(field);
    expect((await holdIntervals(id))[0]?.[1]).toMatchObject({ released_at: NOW + 6 * HOUR, ended_by: 'cancelled', closed_by_id: GM1 });
    expect((await history(id)).find((event) => event.kind === 'cancelled')).toMatchObject({ ended_hold_interval: { interval_id: 1, started_at: NOW + 2 * HOUR, released_at: NOW + 6 * HOUR } });
    expect((await outboxOf(id)).filter((entry) => entry.event_kind === 'request_cancelled')).toEqual([expect.objectContaining({ recipient_id: EMPLOYEE })]);
  });
});

describe('create_gm_task with topic and priority (D-TP-7/10)', () => {
  it('stored on the request and shown on the GM board only', async () => {
    harness.setNow(NOW);
    const reply = await act(GM1, 'create_gm_task', { summary_title: 'ต่อใบอนุญาต อย. ฉลากใหม่', category: 'government_compliance', sensitivity_subject: 'general', topic: 'gov_fda', priority: 'urgent' });
    expect(reply.status).toBe(200);
    const id = (reply.body.result as { request_id: string }).request_id;
    expect(await request(id)).toMatchObject({ topic: 'gov_fda', priority: 'urgent' });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ topic: 'gov_fda', priority: 'urgent' });
    const summary = await readDoc(harness.db, `request_summaries/${id}`);
    expect(summary).not.toHaveProperty('topic');
    expect(summary).not.toHaveProperty('priority');
  });

  it('a topic of another category is refused', async () => {
    expect(
      await act(GM1, 'create_gm_task', { summary_title: 'เปลี่ยนเมาส์', category: 'government_compliance', sensitivity_subject: 'general', topic: 'asset_it' }),
    ).toMatchObject({ status: 422, body: { error: 'TOPIC_CATEGORY_MISMATCH' } });
  });
});

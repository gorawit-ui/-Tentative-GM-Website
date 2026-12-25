// U06 (FU-61, FU-02, FU-50, D-TP-62) — the page of one job through the HTTP API on the emulators: who may read what,
// comments and whose clocks they move, waits / holds / GM history by name, and undoing a decision for real.
// Emulator only (demo-* project); people, places and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { JobDetailView } from '@gm/contracts';
import type { MaintenanceCatalog } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00'); // Monday
const HOUR = 3_600_000;
const GM1 = 'u06.gm.one@tdfb.co';
const GM2 = 'u06.gm.two@tdfb.co';
const ASKER = 'u06.asker@tdfb.co';
const HELPER = 'u06.helper@tdfb.co';
const STRANGER = 'u06.stranger@tdfb.co';
const NAMES: Readonly<Record<string, string>> = { [GM1]: 'คุณจีเอ็ม หนึ่ง', [GM2]: 'คุณจีเอ็ม สอง', [ASKER]: 'คุณผู้ขอ เอ', [HELPER]: 'คุณผู้ช่วย บี', [STRANGER]: 'คุณคนอื่น ซี' };
const ROLES: Readonly<Record<string, string>> = { [GM1]: 'gm_staff', [GM2]: 'gm_admin', [ASKER]: 'requester', [HELPER]: 'requester', [STRANGER]: 'viewer' };

const CATALOG: MaintenanceCatalog = {
  resolve: async () => ({ location: { id: 'loc-fac16', label: 'FAC16' }, symptom: { key: 'internet_down', label: 'อินเทอร์เน็ตใช้ไม่ได้' } }),
};

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
let clock = NOW;
const tokens = new Map<string, string>();

interface Reply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

async function call(who: string | undefined, method: 'GET' | 'POST', path: string, body?: unknown): Promise<Reply> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(who === undefined ? {} : { authorization: `Bearer ${tokens.get(who) ?? ''}` }), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>) };
}
/** One command, a minute after the last thing that happened. */
async function act(who: string, type: string, payload: Record<string, unknown>): Promise<Reply> {
  harness.setNow((clock += 60_000));
  return call(who, 'POST', '/api/commands', { command_id: randomUUID(), type, payload });
}
const doc = (path: string) => readDoc(harness.db, path);
const revisionOf = async (id: string) => (await doc(`requests/${id}`))?.revision as number;
async function change(who: string, type: string, id: string, payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const reply = await act(who, type, { request_id: id, expected_revision: await revisionOf(id), ...payload });
  expect(reply, `${type} ${JSON.stringify(reply.body)}`).toMatchObject({ status: 200 });
  return reply.body.result as Record<string, unknown>;
}
const say = (who: string, id: string, text: string) => act(who, 'add_comment', { request_id: id, text });
async function page(who: string, id: string, query = ''): Promise<JobDetailView> {
  const reply = await call(who, 'GET', `/api/requests/${id}/page${query}`);
  expect(reply.status).toBe(200);
  return reply.body as unknown as JobDetailView;
}
async function created(type: string, payload: Record<string, unknown>): Promise<string> {
  const reply = await act(GM1, type, payload);
  expect(reply, JSON.stringify(reply.body)).toMatchObject({ status: 200 });
  return (reply.body.result as { request_id: string }).request_id;
}
/** A document asked for by ASKER, with HELPER related. */
async function asked(subject = 'general'): Promise<string> {
  const id = await created('create_on_behalf', { requester: { person_id: ASKER }, details: { type: 'document_request', summary_title: 'หนังสือรับรองเงินเดือน', description: 'ใช้ยื่นวีซ่า', sensitivity_subject: subject } });
  await change(GM1, 'add_related_persons', id, { person_ids: [HELPER], ...((await doc(`requests/${id}`))?.is_confidential === true ? { confirm_confidential_grant: true } : {}) });
  return id;
}
const task = (over: Record<string, unknown> = {}) => created('create_gm_task', { summary_title: 'ต่อสัญญาเครื่องถ่ายเอกสาร', category: 'assets_facilities', sensitivity_subject: 'general', ...over });

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: true, role: ROLES[personId] });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { maintenance: GM1, document_request: GM1 } });
  batch.set(harness.db.doc('locations/loc-fac16'), { label: 'FAC16', active: true });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-31', '2027-01-01'] });
  await batch.commit();
  for (const [personId, role] of Object.entries(ROLES)) {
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
      newRequestId: () => `req-u06-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: CATALOG,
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

describe('who gets what', () => {
  it('a job nobody outside may see answers a stranger like one that does not exist: page, comment, every child', async () => {
    const id = await asked('personnel');
    expect((await doc(`requests/${id}`))?.is_confidential).toBe(true);
    for (const path of [`/api/requests/${id}/page`, `/api/requests/${id}`, `/api/requests/${id}/comments`, `/api/requests/${id}/history`, `/api/requests/${id}/waiting-intervals`]) {
      expect(await call(STRANGER, 'GET', path), path).toEqual(await call(STRANGER, 'GET', path.replace(id, 'req-none')));
      expect((await call(STRANGER, 'GET', path)).status, path).toBe(404);
      expect((await call(undefined, 'GET', path)).status, path).toBe(401);
    }
    expect((await say(STRANGER, id, 'ขอดูหน่อย')).status).toBe(404);
    expect(await readCollection(harness.db, `requests/${id}/comments`)).toHaveProperty('size', 0);
  });

  it('a job whose title anyone may read: a stranger gets the summary, by name, and may not write on it', async () => {
    const id = await task({ topic: 'asset_maintenance', location_id: 'loc-fac16', description: 'ลับเฉพาะทีม' });
    expect(await doc(`viewer_jobs/${id}`)).toBeDefined();
    const reply = await call(STRANGER, 'GET', `/api/requests/${id}/page`);
    expect(reply).toMatchObject({ status: 200, body: { access: 'summary', job: { summary_title: 'ต่อสัญญาเครื่องถ่ายเอกสาร', place: 'FAC16' } } });
    expect(JSON.stringify(reply.body)).not.toMatch(/ลับเฉพาะทีม|@|events|comments/);
    expect((await say(STRANGER, id, 'ถึงไหนแล้ว')).status).toBe(404);
  });

  it('requester and related people read the job without what only GM know; losing access closes it at once', async () => {
    const id = await asked();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'delegate_request', id, { handler_id: GM2 });
    await change(GM1, 'coordinate_request', id, { note: 'โทรหาธนาคารแล้ว' });
    await change(GM1, 'hold_request', id, { reason: 'รอผู้บริหารเซ็น' });
    const gm = await page(GM2, id);
    expect(gm).toMatchObject({ access: 'gm', created_by: NAMES[GM1], requester: NAMES[ASKER], assignee: NAMES[GM1], related: [{ name: NAMES[HELPER] }], gm: { handler: NAMES[GM2], holds: [{ interval_id: 1, by: NAMES[GM1] }], can_remind: false } });
    expect(gm.gm?.coordinated_at).toBeGreaterThan(NOW);
    expect(gm.events.map((event) => event.kind)).toEqual(['held', 'coordinated', 'delegated', 'accepted', 'related_persons_added', 'request_created']);
    expect(gm.events[0]).toMatchObject({ gm_text: 'รอผู้บริหารเซ็น' });
    expect(gm.events[2]).toMatchObject({ gm_only: true, to: NAMES[GM2] });
    for (const who of [ASKER, HELPER]) {
      const seen = await page(who, id);
      expect(seen).toMatchObject({ access: 'detail', description: 'ใช้ยื่นวีซ่า', status: 'on_hold' });
      expect(seen).not.toHaveProperty('gm');
      expect(seen.events.map((event) => event.kind)).not.toContain('delegated');
      expect(JSON.stringify(seen)).not.toMatch(/รอผู้บริหารเซ็น|โทรหาธนาคาร|จีเอ็ม สอง|gm_text|gm_only|@/);
    }
    await change(GM1, 'remove_related_person', id, { person_id: HELPER });
    expect((await call(HELPER, 'GET', `/api/requests/${id}/page`)).status).toBe(404);
    expect((await say(HELPER, id, 'ยังอยู่ไหม')).status).toBe(404);
  });
});

describe('comments (FU-02, D-S05-3, A17)', () => {
  const clocks = async (id: string) => {
    const request = await doc(`requests/${id}`);
    const summary = await doc(`gm_request_summaries/${id}`);
    return { revision: request?.revision, updated: request?.last_updated_at, step: request?.activity_seq, gm: summary?.gm_activity_seq ?? 0 };
  };

  it('the requester’s is new to the GM team and moves nothing of theirs; a GM’s is progress; the revision stays', async () => {
    const id = await asked();
    const before = await clocks(id);
    expect((await say(ASKER, id, '  ขอภายในวันศุกร์ค่ะ ')).status).toBe(200);
    const after = await clocks(id);
    expect(after).toEqual({ ...before, step: Number(before.step) + 1, gm: Number(before.gm) + 1 });
    expect(await doc(`user_state/${HELPER}/requests/${id}`)).toMatchObject({ activity_seq: after.step, last_seen_activity_seq: 0 });
    expect((await say(GM1, id, 'รับทราบค่ะ')).status).toBe(200);
    const progress = await clocks(id);
    expect(progress).toMatchObject({ revision: before.revision, gm: after.gm, step: Number(after.step) + 1, updated: clock });
    expect((await doc(`gm_request_summaries/${id}`))?.last_updated_at).toBe(clock);
    const shown = await page(HELPER, id);
    expect(shown.comments).toMatchObject([
      { by: NAMES[GM1], from_gm: true, text: 'รับทราบค่ะ' },
      { by: NAMES[ASKER], from_gm: false, text: 'ขอภายในวันศุกร์ค่ะ' },
    ]);
    // No event of its own, and no message.
    expect(shown.events.map((event) => event.kind)).toEqual(['related_persons_added', 'request_created']);
    const notices = [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.request_id === id).map((entry) => entry.event_kind);
    expect(notices).not.toContain('comment_added');
  });

  it('a GM’s open sheet does not lose to a comment', async () => {
    const id = await asked();
    const seen = await revisionOf(id);
    await say(ASKER, id, 'ด่วนนะคะ');
    expect((await act(GM1, 'accept_request', { request_id: id, expected_revision: seen })).status).toBe(200);
  });

  it('writing does not mark unread what the writer had not opened', async () => {
    const id = await asked();
    await change(GM1, 'accept_request', id);
    await say(ASKER, id, 'ถึงไหนแล้วคะ');
    const state = await doc(`user_state/${ASKER}/requests/${id}`);
    expect(Number(state?.last_seen_activity_seq)).toBeLessThan(Number(state?.activity_seq));
  });

  it('a finished job takes comments and nothing moves; empty and too long are refused; a retry is one comment', async () => {
    const id = await task();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'complete_request', id, { resolution_summary: 'ต่อสัญญาแล้ว' });
    const before = await clocks(id);
    const command = { command_id: randomUUID(), type: 'add_comment', payload: { request_id: id, text: 'สัญญาอยู่ในแฟ้ม' } };
    harness.setNow((clock += 60_000));
    expect((await call(GM2, 'POST', '/api/commands', command)).status).toBe(200);
    expect((await call(GM2, 'POST', '/api/commands', command)).body.replayed).toBe(true);
    expect((await clocks(id)).updated).toBe(before.updated);
    expect((await page(GM1, id)).comments).toHaveLength(1);
    expect(await say(GM1, id, '   ')).toMatchObject({ status: 422, body: { error: 'COMMENT_REQUIRED' } });
    expect(await say(GM1, id, 'ก'.repeat(2_001))).toMatchObject({ status: 422, body: { error: 'COMMENT_TOO_LONG' } });
  });
});

describe('waiting (A2, §9.3)', () => {
  it('only the person waited on is asked to answer; GM see how the message went; the answer closes the question', async () => {
    const id = await asked();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'enter_waiting', id, { waiting_on: { kind: 'person', person_id: HELPER }, notify: true, note: 'ขอสำเนาบัตร' });
    const gm = await page(GM1, id);
    expect(gm.gm?.can_remind).toBe(true);
    expect(gm.waits).toMatchObject([{ interval_id: 1, waiting_on: NAMES[HELPER], note: 'ขอสำเนาบัตร', notices: [{ to: NAMES[HELPER], state: 'sending' }] }]);
    const entry = [...(await readCollection(harness.db, 'outbox')).entries()].find(([, stored]) => stored.request_id === id && stored.event_kind === 'waiting_requested')!;
    await harness.db.doc(`outbox/${entry[0]}`).update({ state: 'failed', last_error_code: 'SLACK_X' });
    expect((await page(GM1, id)).waits[0]?.notices).toMatchObject([{ to: NAMES[HELPER], state: 'failed' }]);
    const reminded = await change(GM1, 'follow_up', id, { remind: true });
    expect(reminded.reminder).toMatchObject({ status: 'send_now' });
    expect((await page(GM1, id)).waits[0]?.notices).toHaveLength(2);

    const asker = await page(ASKER, id);
    expect(asker).not.toHaveProperty('answer_interval_id');
    expect(JSON.stringify(asker)).not.toMatch(/notices|SLACK_X/);
    expect((await act(ASKER, 'respond_waiting_party', { request_id: id, waiting_interval_id: 1 })).status).toBe(403);
    expect((await page(HELPER, id)).answer_interval_id).toBe(1);
    expect((await act(HELPER, 'respond_waiting_party', { request_id: id, waiting_interval_id: 1, note: 'ส่งแล้วค่ะ' })).status).toBe(200);
    const answered = await page(HELPER, id);
    expect(answered).not.toHaveProperty('answer_interval_id');
    expect(answered.waits[0]).toMatchObject({ responded_by: NAMES[HELPER], response_note: 'ส่งแล้วค่ะ' });
    expect((await act(HELPER, 'respond_waiting_party', { request_id: id, waiting_interval_id: 1 })).status).toBe(409);
  });

  it('another waited party with a note (FU-35): the old wait ends, the new one says why', async () => {
    const id = await asked();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'enter_waiting', id, { waiting_on: { kind: 'person', person_id: HELPER }, notify: true });
    await change(GM1, 'change_waiting_party', id, { waiting_on: { kind: 'government', name: 'สำนักงานเขต' }, notify: false, note: 'ต้องใช้ฉบับจริง' });
    const { waits, gm } = await page(GM1, id);
    expect(waits).toMatchObject([{ interval_id: 2, waiting_on: 'สำนักงานเขต', note: 'ต้องใช้ฉบับจริง' }, { interval_id: 1, waiting_on: NAMES[HELPER] }]);
    expect(waits[1]?.ended_at).toBe(waits[0]?.started_at);
    expect(waits[0]).not.toHaveProperty('notices');
    expect(gm?.can_remind).toBe(false);
  });
});

describe('undoing a decision (A17)', () => {
  it('cancelled and opened again, finished and opened again: the job really is open, and the history says why', async () => {
    const id = await task();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'cancel_request', id, { reason: 'ผู้ขายเลิกกิจการ' });
    expect(await page(GM1, id)).toMatchObject({ status: 'cancelled' });
    await change(GM2, 'reopen_request', id, { reason: 'ได้ผู้ขายใหม่' });
    const back = await page(GM1, id);
    expect(['queued', 'in_progress']).toContain(back.status);
    expect(back).not.toHaveProperty('cancelled_at');
    expect(back.events.slice(0, 2)).toMatchObject([{ kind: 'reopened', by: NAMES[GM2], text: 'ได้ผู้ขายใหม่' }, { kind: 'cancelled', text: 'ผู้ขายเลิกกิจการ' }]);
    expect(await doc(`gm_request_summaries/${id}`)).toMatchObject({ status: back.status });
    if (back.status === 'queued') await change(GM1, 'accept_request', id);
    await change(GM1, 'complete_request', id, { resolution_summary: 'ต่อสัญญาแล้ว' });
    await change(GM1, 'reopen_request', id, { reason: 'ลืมแนบสัญญา' });
    expect(['queued', 'in_progress']).toContain((await page(GM1, id)).status);
  });

  it('the requester is asked, says it is not done, and then that it is', async () => {
    const id = await asked();
    await change(GM1, 'accept_request', id);
    await change(GM1, 'complete_request', id, { resolution_summary: 'ส่งหนังสือแล้ว' });
    expect(await page(HELPER, id)).not.toHaveProperty('confirm_cycle_id');
    const cycle = (await page(ASKER, id)).confirm_cycle_id;
    expect(cycle).toBeGreaterThan(0);
    expect((await act(HELPER, 'report_not_resolved', { request_id: id, expected_revision: await revisionOf(id), completion_cycle_id: cycle, reason: 'x' })).status).toBe(403);
    await change(ASKER, 'report_not_resolved', id, { completion_cycle_id: cycle, reason: 'ชื่อสะกดผิด' });
    const again = await page(ASKER, id);
    expect(again).toMatchObject({ status: 'in_progress' });
    expect(again.events[0]).toMatchObject({ kind: 'not_resolved', text: 'ชื่อสะกดผิด', by: NAMES[ASKER] });
    await change(GM1, 'complete_request', id, { resolution_summary: 'แก้ชื่อแล้ว' });
    await change(ASKER, 'confirm_completion', id, { completion_cycle_id: (await page(ASKER, id)).confirm_cycle_id });
    expect(await page(ASKER, id)).toMatchObject({ closure_kind: 'requester_confirmed' });
    expect(await page(ASKER, id)).not.toHaveProperty('confirm_cycle_id');
  });
});

describe('“มีอัปเดตใหม่” for GM (FU-50)', () => {
  it('each GM has their own mark, never past what there is; nobody else has one', async () => {
    const id = await asked();
    await say(ASKER, id, 'หนึ่ง');
    await say(HELPER, id, 'สอง');
    const seq = (await page(GM1, id)).gm?.activity_seq;
    expect(seq).toBe(2);
    const mark = (who: string, value: unknown) => call(who, 'POST', `/api/requests/${id}/gm-seen`, { gm_activity_seq: value });
    expect((await mark(GM1, 99)).body).toEqual({ seen: 2 });
    expect((await mark(GM1, 1)).body).toEqual({ seen: 2 });
    expect((await call(GM1, 'GET', '/api/gm/seen')).body).toEqual({ seen: { [id]: 2 } });
    expect((await call(GM2, 'GET', '/api/gm/seen')).body).toEqual({ seen: {} });
    expect((await mark(ASKER, 1)).status).toBe(403);
    expect((await call(ASKER, 'GET', '/api/gm/seen')).status).toBe(403);
    expect((await mark(GM1, '2')).status).toBe(400);
    expect((await call(GM1, 'POST', '/api/requests/req-none/gm-seen', { gm_activity_seq: 1 })).status).toBe(404);
  });
});

describe('a long history', () => {
  it('fifty at a time, the newest; all of it when asked', async () => {
    const id = await task();
    const batch = harness.db.batch();
    for (let index = 1; index <= 60; index += 1) batch.set(harness.db.doc(`requests/${id}/comments/x${String(index).padStart(3, '0')}`), { at: NOW - 100 * HOUR + index, actor_id: GM1, from_gm: true, text: `ที่ ${index}` });
    await batch.commit();
    const first = await page(GM1, id);
    expect(first.comments).toHaveLength(50);
    expect(first.more).toBe(true);
    expect(first.comments[0]?.text).toBe('ที่ 60');
    const all = await page(GM1, id, '?all=1');
    expect(all.comments).toHaveLength(60);
    expect(all.more).toBe(false);
  });
});

it('the log of all this has no name, address or words of a comment', () => {
  expect(logs.lines.join('\n')).not.toMatch(/u06\.|คุณ|วันศุกร์/);
});

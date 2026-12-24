// U08 — a GM's presence and pin, and the two pages the GM Admin writes, through the HTTP API on the emulators (F07, C7,
// FU-39, D-TP-69). Emulator only (demo-* project); people and numbers are made up.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { PUBLIC_CONTACT_TTL_MS } from '../../apps/api/src/endpoints/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const GM = 'u08.gm@tdfb.co';
const ADMIN = 'u08.admin@tdfb.co';
const STAFF = 'u08.staff@tdfb.co';
const VIEWER = 'u08.viewer@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [GM]: 'gm_staff', [ADMIN]: 'gm_admin', [STAFF]: 'requester', [VIEWER]: 'viewer' };

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
const tokens = new Map<string, string>();

async function call(who: string | undefined, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Record<string, any> }> {
  const headers: Record<string, string> = who === undefined ? {} : { authorization: `Bearer ${tokens.get(who) ?? ''}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}
const mine = (type: string, payload: Record<string, unknown> = {}, who: string | undefined = GM, commandId: string = randomUUID()) => call(who, 'POST', '/api/gm/profile', { command_id: commandId, type, payload });
const admin = (type: string, payload: Record<string, unknown>, who = ADMIN) => call(who, 'POST', '/api/admin/commands', { command_id: randomUUID(), type, payload });
const profile = (who = GM) => readDoc(harness.db, `gm_profiles/${who}`);
async function act(id: string, type: string, payload: Record<string, unknown> = {}) {
  const revision = (await readDoc(harness.db, `requests/${id}`))?.revision;
  const reply = await call(GM, 'POST', '/api/commands', { command_id: randomUUID(), type, payload: { request_id: id, expected_revision: revision, ...payload } });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
}
async function workingOn(over: Record<string, unknown> = {}): Promise<string> {
  const reply = await call(GM, 'POST', '/api/commands', { command_id: randomUUID(), type: 'create_gm_task', payload: { summary_title: 'งานทดสอบ', category: 'assets_facilities', topic: 'asset_it', sensitivity_subject: 'general', assignee_id: GM, ...over } });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  const id = reply.body.result.request_id as string;
  if ((await readDoc(harness.db, `requests/${id}`))?.status === 'queued') await act(id, 'accept_request');
  return id;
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
      newRequestId: () => `req-u08-${String(++ids).padStart(4, '0')}`,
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
  await harness.db.doc('locations/loc-wh300').set({ label: 'WH300', active: true, order: 1 });
  await harness.db.doc('locations/loc-old').set({ label: 'เดิม', active: false, order: 2 });
});

describe('presence', () => {
  it('a GM sets their own: a place, leave with its last day, and back to nothing; the pin and other fields stay', async () => {
    await harness.db.doc(`gm_profiles/${GM}`).set({ presence_status: { kind: 'unspecified' }, focus_request_id: 'req-x', kept: true });
    expect(await mine('set_presence', { kind: 'at_location', location_id: 'loc-wh300' })).toEqual({ status: 200, body: { replayed: false, result: {} } });
    expect(await profile()).toEqual({ presence_status: { kind: 'at_location', location_id: 'loc-wh300' }, presence_updated_at: NOW, focus_request_id: 'req-x', kept: true });
    expect((await call(ADMIN, 'GET', '/api/gm/members')).body.items.find((item: { person_id: string }) => item.person_id === GM)).toMatchObject({ presence: 'at_location', location_id: 'loc-wh300' });
    await mine('set_presence', { kind: 'on_leave', leave_ends_on: '2027-01-12' });
    expect(await profile()).toMatchObject({ presence_status: { kind: 'on_leave' }, leave_ends_on: '2027-01-12' });
    await mine('set_presence', { kind: 'off_site' });
    expect(await profile()).not.toHaveProperty('leave_ends_on');
    // A GM without a document yet.
    expect((await mine('set_presence', { kind: 'off_site' }, ADMIN)).status).toBe(200);
    expect(await profile(ADMIN)).toEqual({ presence_status: { kind: 'off_site' }, presence_updated_at: NOW });
  });
  it('refused: a closed or unknown place, a day that has passed; nothing is written', async () => {
    for (const [payload, code] of [
      [{ kind: 'at_location', location_id: 'loc-old' }, 'PRESENCE_LOCATION_INACTIVE'],
      [{ kind: 'at_location', location_id: 'loc-none' }, 'PRESENCE_LOCATION_UNKNOWN'],
      [{ kind: 'at_location' }, 'PRESENCE_LOCATION_REQUIRED'],
      [{ kind: 'on_leave', leave_ends_on: '2027-01-10' }, 'LEAVE_END_IN_PAST'],
      [{ kind: 'on_leave', leave_ends_on: 'พรุ่งนี้' }, 'LEAVE_END_INVALID'],
      [{ kind: 'off_site', leave_ends_on: '2027-01-12' }, 'LEAVE_END_NOT_APPLICABLE'],
    ] as const) {
      expect(await mine('set_presence', payload), code).toEqual({ status: 422, body: { error: code } });
    }
    expect(await profile()).toBeUndefined();
  });
  it('only the GM team, only signed in, and never for someone else', async () => {
    for (const who of [STAFF, VIEWER]) expect(await mine('set_presence', { kind: 'off_site' }, who)).toEqual({ status: 403, body: { error: 'GM_ONLY' } });
    expect((await call(undefined, 'POST', '/api/gm/profile', {})).status).toBe(401);
    expect(await mine('set_presence', { kind: 'off_site', person_id: GM }, ADMIN)).toMatchObject({ status: 400, body: { path: 'payload.person_id' } });
    expect(await readCollection(harness.db, 'gm_profiles')).toEqual(new Map());
  });
});

describe('กำลังทำตอนนี้', () => {
  it('pinning is no progress on the job; a second pin replaces the first; the same command twice is one', async () => {
    const [first, second] = [await workingOn(), await workingOn()];
    const before = await readDoc(harness.db, `requests/${first}`);
    const key = randomUUID();
    harness.setNow(NOW + 60_000);
    expect((await mine('set_focus', { request_id: first }, GM, key)).status).toBe(200);
    expect((await mine('set_focus', { request_id: first }, GM, key)).body.replayed).toBe(true);
    expect(await profile()).toMatchObject({ focus_request_id: first });
    expect(await readDoc(harness.db, `requests/${first}`)).toEqual(before);
    await mine('set_focus', { request_id: second });
    expect(await profile()).toMatchObject({ focus_request_id: second });
    await mine('clear_focus');
    expect(await profile()).not.toHaveProperty('focus_request_id');
    expect((await mine('clear_focus')).status).toBe(200);
  });
  it('only a job in progress; one that starts waiting is unpinned by itself', async () => {
    const id = await workingOn();
    await mine('set_focus', { request_id: id });
    await act(id, 'hold_request');
    expect(await profile()).not.toHaveProperty('focus_request_id');
    expect(await mine('set_focus', { request_id: id })).toEqual({ status: 422, body: { error: 'FOCUS_NOT_IN_PROGRESS' } });
    expect(await mine('set_focus', { request_id: 'req-none' })).toEqual({ status: 404, body: { error: 'REQUEST_NOT_FOUND' } });
  });
  it('pinning at the moment the job is put on hold never leaves a job that is not in progress pinned', async () => {
    for (let round = 0; round < 4; round += 1) {
      const id = await workingOn();
      await Promise.all([mine('set_focus', { request_id: id }), act(id, 'hold_request')]);
      expect(await profile()).not.toMatchObject({ focus_request_id: id });
    }
  });
});

describe('the pages of the GM Admin', () => {
  const CONTACT = { label: 'โทรหาทีม GM', phone: '02-000-0000' };
  const PAGE = { duties: [{ title: 'ดูแลอาคาร' }], contacts: [], links: [{ label: 'คู่มือ', url: 'https://example.com/guide' }], faq: [{ question: 'ถาม', answer: 'ตอบ\nสองบรรทัด' }] };

  it('before and after login are two documents; neither says who wrote it', async () => {
    expect((await admin('save_prelogin_contacts', { contacts: [CONTACT] })).body.result).toEqual({ updated_at: NOW });
    expect((await admin('save_team_page', PAGE)).status).toBe(200);
    expect(await readDoc(harness.db, 'content_pages/contact')).toEqual({ prelogin_contacts: [CONTACT], updated_at: NOW });
    expect(await readDoc(harness.db, 'content_pages/team')).toEqual({ ...PAGE, updated_at: NOW });
    harness.setNow(NOW + PUBLIC_CONTACT_TTL_MS);
    expect((await call(undefined, 'GET', '/api/public/contact')).body).toEqual({ contacts: [CONTACT] });
    expect(JSON.stringify(logs)).not.toContain(CONTACT.phone);
  });
  it('saved on the version that was read; other fields of the document stay', async () => {
    await harness.db.doc('content_pages/contact').set({ title: 'เดิม', prelogin_contacts: [] });
    expect((await admin('save_prelogin_contacts', { contacts: [CONTACT] })).status).toBe(200);
    expect(await readDoc(harness.db, 'content_pages/contact')).toEqual({ title: 'เดิม', prelogin_contacts: [CONTACT], updated_at: NOW });
    harness.setNow(NOW + 1000);
    for (const expected of [{}, { expected_updated_at: NOW - 1 }]) expect(await admin('save_prelogin_contacts', { contacts: [], ...expected })).toEqual({ status: 409, body: { error: 'CONTENT_CHANGED' } });
    expect((await admin('save_prelogin_contacts', { contacts: [], expected_updated_at: NOW })).status).toBe(200);
  });
  it('GM Admin only; a link that is not one is refused; a page full of Thai fits', async () => {
    for (const who of [GM, STAFF, VIEWER]) expect(await admin('save_team_page', PAGE, who)).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
    expect(await admin('save_team_page', { ...PAGE, links: [{ label: 'x', url: 'javascript:alert(1)' }] })).toMatchObject({ status: 400, body: { path: 'payload.links[0].url' } });
    expect(await readDoc(harness.db, 'content_pages/team')).toBeUndefined();
    const full = { ...PAGE, faq: Array.from({ length: 30 }, () => ({ question: 'ก'.repeat(160), answer: 'ข'.repeat(1000) })) };
    expect((await admin('save_team_page', full)).status).toBe(200);
  });
});

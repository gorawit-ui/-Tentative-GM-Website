// TP04 — the viewer projection on the emulators (D-TP-35, D-TP-44): every command writes or removes
// `viewer_jobs/{id}` in the same transaction, only for jobs whose title a viewer may read; the GM
// summary records the disclosure class; GET /api/viewer/counts answers open `count_only` jobs per
// category (never confidential or #HR & Payroll), to any active account and nobody else.
// Emulator only (demo-* project); people and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GM_CATEGORY_KEYS } from '@gm/domain';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00');
const GM = 'tp04.gm@tdfb.co';
const VIEWER = 'tp04.viewer@tdfb.co';
const DISABLED = 'tp04.disabled@tdfb.co';
const NAMES: Readonly<Record<string, string>> = { [GM]: 'คุณจีเอ็ม ทดสอบ', [VIEWER]: 'คุณดูอย่างเดียว', [DISABLED]: 'คุณปิดบัญชี' };

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let ids = 0;
const tokens = new Map<string, string>();

async function call(method: string, path: string, who: string | undefined, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(who === undefined ? {} : { authorization: `Bearer ${tokens.get(who) ?? ''}` }), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>) };
}

const act = (type: string, payload: Record<string, unknown>) => call('POST', '/api/commands', GM, { command_id: randomUUID(), type, payload });

async function task(title: string, extra: Record<string, unknown>): Promise<string> {
  const reply = await act('create_gm_task', { summary_title: title, sensitivity_subject: 'general', ...extra });
  expect(reply.status).toBe(200);
  return (reply.body.result as { request_id: string }).request_id;
}

const revisionOf = async (id: string) => (await readDoc(harness.db, `requests/${id}`))?.revision as number;
const viewerJob = (id: string) => readDoc(harness.db, `viewer_jobs/${id}`);
const counts = async (who: string | null = VIEWER) => call('GET', '/api/viewer/counts', who ?? undefined);

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  for (const [personId, name] of Object.entries(NAMES)) batch.set(harness.db.doc(`people/${personId}`), { name, email: personId, active: true });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: {} });
  batch.set(harness.db.doc(`gm_profiles/${GM}`), { presence_status: { kind: 'unspecified' } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await batch.commit();
  const roles: Record<string, [string, boolean]> = { [GM]: ['gm_staff', true], [VIEWER]: ['viewer', true], [DISABLED]: ['viewer', false] };
  for (const [personId, [role, enabled]] of Object.entries(roles)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled });
  }
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-tp04-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => { throw new Error('not used'); } },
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

describe('viewer_jobs', () => {
  it('a title job gets a viewer document with the allowlist only; the GM summary says “title”', async () => {
    const id = await task('ซ่อมไฟทางเดินชั้น 2', { category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', description: 'รายละเอียดภายใน' });
    expect(await viewerJob(id)).toEqual({
      request_id: id,
      request_number: expect.any(String),
      summary_title: 'ซ่อมไฟทางเดินชั้น 2',
      category: 'assets_facilities',
      topic: 'asset_maintenance',
      priority: 'urgent',
      status: 'queued',
      // A GM task opened by a GM starts with them as PIC (S04); only the display name travels.
      is_assigned: true,
      assignee_label: NAMES[GM],
      created_at: NOW,
      last_updated_at: NOW,
    });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ viewer_disclosure: 'title' });
  });

  it.each([
    ['count_only', 'งานทรัพย์สินไม่มีหัวข้อ', { category: 'assets_facilities' }],
    ['count_only', 'ต่อสัญญาเช่าโกดัง', { category: 'assets_facilities', topic: 'asset_lease' }],
    ['excluded', 'ปรับเงินเดือนรอบปี', { category: 'documents_admin', topic: 'admin_hr' }],
    ['excluded', 'ข้อพิพาทกับคู่ค้า', { category: 'assets_facilities', topic: 'asset_maintenance', mark_confidential: true, confidential_note: 'GM เท่านั้น' }],
  ])('%s: %s has no viewer document', async (disclosure, title, extra) => {
    const id = await task(title, extra);
    expect(await viewerJob(id)).toBeUndefined();
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ viewer_disclosure: disclosure });
  });

  it('follows the job: accept and complete update it, marking it confidential removes it', async () => {
    const id = await task('ทำความสะอาดห้องประชุม', { category: 'assets_facilities', topic: 'asset_cleaning' });
    harness.setNow(NOW + 60_000);
    expect((await act('accept_request', { request_id: id, expected_revision: await revisionOf(id) })).status).toBe(200);
    expect(await viewerJob(id)).toMatchObject({ status: 'in_progress', is_assigned: true, assignee_label: NAMES[GM], last_updated_at: NOW + 60_000 });
    expect(JSON.stringify(await viewerJob(id))).not.toContain('@');
    harness.setNow(NOW + 120_000);
    const marked = await act('mark_confidential', { request_id: id, expected_revision: await revisionOf(id), sensitivity_reason: 'contract', keep_related_person_ids: [] });
    expect(marked).toMatchObject({ status: 200 });
    expect(await viewerJob(id)).toBeUndefined();
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ viewer_disclosure: 'excluded' });
  });
});

describe('GET /api/viewer/counts', () => {
  it('open count_only jobs per category, every category listed; title, confidential and HR & Payroll jobs never counted', async () => {
    const reply = await counts();
    expect(reply.status).toBe(200);
    const byCategory = reply.body.counts as Record<string, number>;
    expect(Object.keys(byCategory).sort()).toEqual([...GM_CATEGORY_KEYS].sort());
    // From the cases above: two count_only asset jobs; HR & Payroll and confidential jobs are not counted.
    expect(byCategory).toMatchObject({ assets_facilities: 2, documents_admin: 0 });
    expect(Object.keys(reply.body).sort()).toEqual(['counts']);
  });

  it('a count_only job that is cancelled leaves the count', async () => {
    const id = await task('ต่อสัญญาเช่าออฟฟิศ', { category: 'assets_facilities', topic: 'asset_lease' });
    expect(((await counts()).body.counts as Record<string, number>).assets_facilities).toBe(3);
    harness.setNow(NOW + 180_000);
    expect((await act('cancel_request', { request_id: id, expected_revision: await revisionOf(id), reason: 'ไม่ต่อแล้ว' })).status).toBe(200);
    expect(((await counts()).body.counts as Record<string, number>).assets_facilities).toBe(2);
  });

  it('GM may read it; signed-out and disabled accounts may not', async () => {
    expect((await counts(GM)).status).toBe(200);
    expect(await counts(null)).toMatchObject({ status: 401 });
    expect(await counts(DISABLED)).toMatchObject({ status: 403, body: { error: 'ACCOUNT_DISABLED' } });
  });
});

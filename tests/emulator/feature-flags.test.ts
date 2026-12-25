// TP03 (D-TP-18): with the repair intake off (the default when nothing turns it on) the API refuses the
// repair form, QR, duplicate check, “คำขอของฉัน”, a GM repair for someone else and the Admin's area / QR
// commands — before any read or write — while GM tasks, places, the calendar and every existing request
// keep working. Emulator only (demo-* project); people and IDs are synthetic.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FeatureFlags } from '@gm/domain';
import { CommandRejected, type MaintenanceCatalog } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection } from './support/firestore-client-store';

const NOW = Date.parse('2026-12-28T09:00:00+07:00');
const ADMIN = 'tp03.admin@tdfb.co';
const EMPLOYEE = 'tp03.employee@tdfb.co';
const QR = 'Qx3Pp0kq0YzP0b1pVwCq6w';

const CATALOG: MaintenanceCatalog = {
  async resolve(_tx, selection) {
    if (selection.location_id !== 'loc-fac16' || selection.symptom_key !== 'internet_down') throw new CommandRejected('CATALOG_UNKNOWN', 'unknown');
    return { location: { id: 'loc-fac16', label: 'FAC16' }, symptom: { key: 'internet_down', label: 'อินเทอร์เน็ตใช้ไม่ได้' } };
  },
};

let harness: ApiHarness;
let logs: LogCapture;
const servers: Server[] = [];
let off = '';
let on = '';
let ids = 0;
const tokens = new Map<string, string>();

async function start(features: FeatureFlags | undefined): Promise<string> {
  const server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-tp03-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: CATALOG,
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory(),
      taskQueue: { enqueue: async () => undefined },
      ...(features === undefined ? {} : { features }),
    }),
  );
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function call(base: string, who: string, method: 'GET' | 'POST', path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${tokens.get(who) ?? ''}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>) };
}

const command = (base: string, who: string, type: string, payload: Record<string, unknown>) => call(base, who, 'POST', '/api/commands', { command_id: randomUUID(), type, payload });
const adminCommand = (base: string, type: string, payload: Record<string, unknown>) => call(base, ADMIN, 'POST', '/api/admin/commands', { command_id: randomUUID(), type, payload });
const requestCount = async () => (await readCollection(harness.db, 'requests')).size;

const REPAIR = { location_id: 'loc-fac16', symptom_key: 'internet_down', known_duplicate_ids: [] };
const ON_BEHALF_REPAIR = { requester: { name_text: 'คุณสมมติ ฝ่ายขาย' }, details: { type: 'maintenance', location_id: 'loc-fac16', symptom_key: 'internet_down' } };
const DISABLED = { status: 404, body: { error: 'FEATURE_DISABLED' } };

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearFirestore();
  await clearAuth();
  const batch = harness.db.batch();
  batch.set(harness.db.doc(`people/${ADMIN}`), { name: 'คุณแอดมิน จีเอ็ม', email: ADMIN, active: true, role: 'gm_admin' });
  batch.set(harness.db.doc(`people/${EMPLOYEE}`), { name: 'คุณพนักงาน ซี', email: EMPLOYEE, active: true, role: 'requester' });
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { maintenance: ADMIN, document_request: ADMIN } });
  batch.set(harness.db.doc(`gm_profiles/${ADMIN}`), { presence_status: { kind: 'unspecified' } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await batch.commit();
  for (const [personId, role] of [[ADMIN, 'gm_admin'], [EMPLOYEE, 'requester']] as const) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await harness.db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
  }
  off = await start(undefined);
  on = await start({ repairIntake: true });
});

afterAll(async () => {
  logs?.stop();
  for (const server of servers) await new Promise<void>((resolve) => server.close(() => resolve()));
  await harness?.close();
});

describe('repair intake off (nothing set = off)', () => {
  it.each([
    ['repair options', '/api/repair/options'],
    ['duplicate check', '/api/repair/duplicates?location_id=loc-fac16&symptom_key=internet_down'],
    ['QR landing', `/api/repair/qr/${QR}`],
    ['คำขอของฉัน', '/api/me/requests'],
  ])('%s → 404 FEATURE_DISABLED', async (_label, path) => {
    expect(await call(off, EMPLOYEE, 'GET', path)).toMatchObject(DISABLED);
  });

  it('the repair form and a GM repair for someone else are refused and write nothing', async () => {
    const before = await requestCount();
    expect(await command(off, EMPLOYEE, 'create_maintenance', REPAIR)).toMatchObject(DISABLED);
    expect(await command(off, ADMIN, 'create_on_behalf', ON_BEHALF_REPAIR)).toMatchObject(DISABLED);
    expect(await requestCount()).toBe(before);
  });

  it('a GM task and a document request for someone else still work', async () => {
    expect((await command(off, ADMIN, 'create_gm_task', { summary_title: 'ต่อใบอนุญาต อย.', category: 'government_compliance', sensitivity_subject: 'general' })).status).toBe(200);
    expect(
      (await command(off, ADMIN, 'create_on_behalf', { requester: { name_text: 'คุณสมมติ ฝ่ายขาย' }, details: { type: 'document_request', summary_title: 'หนังสือรับรองการทำงาน', sensitivity_subject: 'general' } })).status,
    ).toBe(200);
  });

  it('the Admin keeps places but cannot add areas or QR codes', async () => {
    const added = await adminCommand(off, 'add_location', { label: 'FAC18' });
    expect(added.status).toBe(200);
    const locationId = (added.body.result as { location_id: string }).location_id;
    expect(await adminCommand(off, 'add_area', { location_id: locationId, label: 'ห้องประชุม' })).toMatchObject(DISABLED);
    expect(await adminCommand(off, 'set_qr_active', { qr_id: QR, active: false })).toMatchObject(DISABLED);
    expect((await call(off, ADMIN, 'GET', '/api/admin/places')).status).toBe(200);
  });

  it('a refusal says nothing to a caller who is not signed in either way (the switch is checked first)', async () => {
    expect(await call(off, 'nobody', 'GET', '/api/repair/options')).toMatchObject(DISABLED);
  });
});

describe('repair intake on', () => {
  it('the same calls work again', async () => {
    expect((await call(on, EMPLOYEE, 'GET', '/api/repair/options')).status).toBe(200);
    expect((await call(on, EMPLOYEE, 'GET', '/api/me/requests')).status).toBe(200);
    expect((await command(on, EMPLOYEE, 'create_maintenance', REPAIR)).status).toBe(200);
  });
});

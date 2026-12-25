// FU-88(6) — an empty system can be put to use: the first GM Admin and settings/routing are made once, then that
// person signs in and reaches the Admin page. It only adds, makes no second GM Admin, and says nothing of who it
// was. Emulators only.
import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runFirstSetup } from '../../apps/api/src/admin/first-setup';
import type { MaintenanceCatalog } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, clearAuth, type ApiHarness } from './support/api-harness';
import { clearFirestore, readCollection, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-04T09:00:00+07:00');
const ADMIN = 'g02.first.admin@tdfb.co';
const OTHER = 'g02.other@tdfb.co';
const NAME = 'คุณแอดมิน คนแรก';
const NO_CATALOG: MaintenanceCatalog = { resolve: async () => Promise.reject(new Error('unused')) };

let harness: ApiHarness;
let server: Server;
let url = '';
const setup = (email = ADMIN, name = NAME) => runFirstSetup(adminCommandStore(harness.db), { email, name }, NOW);

async function call(token: string, method: 'GET' | 'POST', path: string, body?: unknown) {
  const response = await fetch(`${url}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** The script itself, answered from stdin. */
function script(answers: readonly string[], env: Record<string, string | undefined> = {}): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = execFile(
      process.execPath,
      ['--import', 'tsx', 'scripts/first-setup.ts'],
      { cwd: fileURLToPath(new URL('../../', import.meta.url)), env: { ...process.env, ...env } },
      (error, stdout, stderr) => resolve({ code: error === null ? 0 : 1, output: `${stdout}${stderr}` }),
    );
    child.stdin?.end(answers.map((answer) => `${answer}\n`).join(''));
  });
}

beforeAll(async () => {
  harness = apiHarness(NOW);
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db),
      environment: 'dev',
      allowedOrigins: [],
      newRequestId: () => 'req-g02-first',
      maintenanceCatalog: NO_CATALOG,
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory(),
      taskQueue: { enqueue: async () => undefined },
      features: { repairIntake: false },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  await clearFirestore();
  await clearAuth();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await clearFirestore();
  await clearAuth();
  await harness.close();
});

describe('the first GM Admin', () => {
  it('an empty system: made, signs in and opens the Admin page', async () => {
    expect(await setup(' G02.First.Admin@TDFB.co ')).toEqual({ admin: 'created', routing: 'created' });
    expect(await readDoc(harness.db, `people/${ADMIN}`)).toMatchObject({ email: ADMIN, name: NAME, role: 'gm_admin', active: true });
    expect(await readDoc(harness.db, `people_picker/${ADMIN}`)).toEqual({ name: NAME });
    expect(await readDoc(harness.db, 'settings/routing')).toEqual({ default_owner_by_type: {} });

    const { idToken } = await harness.signIn(ADMIN);
    expect(await call(idToken, 'POST', '/api/me/link', {})).toMatchObject({ status: 200, body: { result: 'linked' } });
    expect(await call(idToken, 'GET', '/api/admin/people')).toMatchObject({ status: 200, body: { total: 1 } });
  });

  it('somebody who tried to sign in before: linked at once', async () => {
    const { idToken, uid } = await harness.signIn(ADMIN);
    expect(await call(idToken, 'POST', '/api/me/link', {})).toMatchObject({ body: { result: 'not_listed' } });
    await setup();
    expect(await readDoc(harness.db, `access/${uid}`)).toEqual({ person_id: ADMIN, role: 'gm_admin', enabled: true });
    expect((await readCollection(harness.db, 'unlisted_logins')).size).toBe(0);
  });

  it('again: nothing changes, a name typed differently included', async () => {
    await setup();
    await harness.db.doc('settings/routing').set({ default_owner_by_type: { hr_payroll: ADMIN } });
    const before = await readDoc(harness.db, `people/${ADMIN}`);
    expect(await setup(ADMIN, 'ชื่ออื่น')).toEqual({ admin: 'already', routing: 'already' });
    expect(await readDoc(harness.db, `people/${ADMIN}`)).toEqual(before);
    expect(await readDoc(harness.db, 'settings/routing')).toEqual({ default_owner_by_type: { hr_payroll: ADMIN } });
  });

  it('is no way around the Admin page: no second GM Admin, and nobody on the list is raised or switched on', async () => {
    await setup();
    await expect(setup(OTHER, 'คนอื่น')).rejects.toMatchObject({ code: 'ADMIN_EXISTS' });
    await clearFirestore();
    for (const person of [{ role: 'requester', active: true }, { role: 'gm_admin', active: false }]) {
      await harness.db.doc(`people/${OTHER}`).set({ email: OTHER, name: 'คนอื่น', ...person });
      await expect(setup(OTHER, 'คนอื่น')).rejects.toMatchObject({ code: 'PERSON_EXISTS' });
      expect(await readDoc(harness.db, `people/${OTHER}`)).toMatchObject(person);
    }
    expect(await readDoc(harness.db, 'settings/routing')).toBeUndefined();
  });

  it.each(['someone@gmail.com', 'someone@tdfb.co.th', ''])('refuses %j', async (email) => {
    await expect(setup(email)).rejects.toMatchObject({ code: 'FIELD_INVALID' });
    expect((await readCollection(harness.db, 'people')).size).toBe(0);
  });
});

describe('npm run setup:first', () => {
  it('asks, writes, and says neither the e-mail nor the name', async () => {
    const { code, output } = await script([ADMIN, NAME]);
    expect(output).toContain('first GM Admin: created');
    expect(output).toContain('settings/routing: created');
    expect(output).not.toContain(ADMIN);
    expect(output).not.toContain(NAME);
    expect(code).toBe(0);
    expect(await readDoc(harness.db, `people/${ADMIN}`)).toMatchObject({ role: 'gm_admin', active: true });
  });

  it('stops with a code: a wrong e-mail, no answer, or a project nobody approved (before it asks anything)', async () => {
    const wrong = await script(['someone@gmail.com', NAME]);
    expect(wrong.code).toBe(1);
    expect(wrong.output).toContain('[FIELD_INVALID]');
    expect(wrong.output).not.toContain('someone@gmail.com');
    expect((await script([])).code).toBe(1);
    const real = await script([ADMIN, NAME, 'tdfb-gm-dev'], { FIRESTORE_EMULATOR_HOST: undefined, GCLOUD_PROJECT: undefined, GOOGLE_CLOUD_PROJECT: undefined, GM_DEV_PROJECT_ID: 'tdfb-gm-dev' });
    expect(real.code).toBe(1);
    expect(real.output).toContain('[TARGET_NOT_APPROVED]');
    expect(real.output).not.toContain('E-mail');
    expect((await readCollection(harness.db, 'people')).size).toBe(0);
  });
});

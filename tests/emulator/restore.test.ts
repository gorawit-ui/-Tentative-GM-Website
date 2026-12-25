// FU-89 (D-TP-81, Part 6 §6.13) — an older copy of the database is put back, for real: exported and imported by the
// emulator, with everything done through the API in between. First what goes wrong when nothing is put right, then
// that nobody sees or may do more than just before the restore, and that work goes on. Emulators only; people and
// jobs are synthetic.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { CollectionReference } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { captureBeforeRestore, repairAfterRestore, restoreReport, type RestoreDeps } from '../../apps/api/src/admin/restore';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { localAdapter } from '../../apps/worker/src/adapters';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runTick } from '../../apps/worker/src/tick';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readCollection, readDoc } from './support/firestore-client-store';
import { copyDatabase, type DatabaseCopy } from './support/firestore-copy';

const START = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const BOSS = 'fu89.boss@tdfb.co';
const GM = 'fu89.gm@tdfb.co';
const LEAVER = 'fu89.leaver@tdfb.co';
const RISER = 'fu89.riser@tdfb.co';
const ASKER = 'fu89.asker@tdfb.co';
const HELPER = 'fu89.helper@tdfb.co';
const VIEWER = 'fu89.viewer@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [BOSS]: 'gm_admin', [GM]: 'gm_staff', [LEAVER]: 'gm_staff', [RISER]: 'requester', [ASKER]: 'requester', [HELPER]: 'requester', [VIEWER]: 'viewer' };
const SECRET_TITLE = 'ซ่อมตู้เซฟห้องผู้บริหาร';

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
let clock = START;
let ids = 0;
let copy: DatabaseCopy | undefined;
const tokens = new Map<string, string>();
const uids = new Map<string, string>();
const directories = { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() };

interface Reply {
  readonly status: number;
  readonly body: Record<string, any>;
}
async function call(who: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<Reply> {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { authorization: `Bearer ${tokens.get(who)!}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, any>) };
}
async function command(who: string, path: string, type: string, payload: object): Promise<Record<string, any>> {
  harness.setNow((clock += 60_000));
  const reply = await call(who, 'POST', path, { command_id: randomUUID(), type, payload });
  expect(reply.status, `${type} ${JSON.stringify(reply.body)}`).toBe(200);
  return reply.body.result as Record<string, any>;
}
const doc = (path: string) => readDoc(harness.db, path);
const act = (who: string, type: string, payload: object) => command(who, '/api/commands', type, payload);
const change = async (who: string, type: string, id: string, payload: object = {}) => act(who, type, { request_id: id, expected_revision: (await doc(`requests/${id}`))?.revision, ...payload });
const admin = (type: string, payload: object) => command(BOSS, '/api/admin/commands', type, payload);
/** Theirs from the start. */
const task = async (title: string, who = GM) => (await act(who, 'create_gm_task', { summary_title: title, category: 'assets_facilities', topic: 'asset_maintenance', sensitivity_subject: 'general' })).request_id as string;
const asked = async (title: string, subject = 'general') => {
  const id = (await act(GM, 'create_on_behalf', { requester: { person_id: ASKER }, details: { type: 'document_request', summary_title: title, sensitivity_subject: subject } })).request_id as string;
  await change(GM, 'add_related_persons', id, { person_ids: [HELPER], ...(subject === 'general' ? {} : { confirm_confidential_grant: true }) });
  return id;
};
const tick = () => {
  clock += 60_000;
  return runTick({ store: adminWorkerStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }), adapter: localAdapter(consoleWorkerLogger), now: () => clock, newLeaseId: () => randomUUID(), log: consoleWorkerLogger, jobHandlers: workerJobHandlers(directories) });
};
const deps = (): RestoreDeps => ({ db: harness.db, store: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }), now: (clock += 60_000), directories });
const CAPTURED = { kind: 'captured' } as const;
const NOTHING_CAPTURED = { kind: 'without_capture' } as const;
const page = (who: string, id: string) => call(who, 'GET', `/api/requests/${id}/page`);
const numberOf = async (id: string) => (await doc(`requests/${id}`))?.request_number as string;
const unsent = async () => [...(await readCollection(harness.db, 'outbox'))].filter(([, data]) => data.state === 'pending').map(([id]) => id);

/** Every stored document, subcollections included. */
async function everything(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const walk = async (collection: CollectionReference): Promise<void> => {
    for (const reference of await collection.listDocuments()) {
      const data = (await reference.get()).data();
      if (data !== undefined) found.set(reference.path, JSON.stringify(data));
      await Promise.all((await reference.listCollections()).map(walk));
    }
  };
  await Promise.all((await harness.db.listCollections()).map(walk));
  return found;
}
async function putBack(): Promise<void> {
  await copy!.putBack();
}

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(START);
  await clearAuth();
  for (const personId of Object.keys(ROLES)) {
    const { idToken, uid } = await harness.signIn(personId);
    tokens.set(personId, idToken);
    uids.set(personId, uid);
  }
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: [],
      newRequestId: () => `req-fu89-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => ({ location: { id: 'loc-fac16', label: 'FAC16' }, symptom: { key: 'internet_down', label: 'อินเทอร์เน็ตใช้ไม่ได้' } }) },
      ...directories,
      taskQueue: { enqueue: async () => undefined },
      features: { repairIntake: true },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  logs?.stop();
  await copy?.remove();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await clearFirestore();
  await clearAuth();
  await harness?.close();
});

/** The system as it was when the copy was made, and what was done since. */
interface World {
  readonly secret: string;
  readonly left: string;
  readonly opened: string;
  readonly leavers: string;
  readonly untouched: string;
  readonly waited: string;
  readonly moved: string;
  readonly finished: string;
  readonly newer: string;
  readonly technician: string;
}

async function live(): Promise<World> {
  await copy?.remove();
  await clearFirestore();
  clock += 60 * 60_000;
  harness.setNow(clock);
  const batch = harness.db.batch();
  for (const [personId, role] of Object.entries(ROLES)) {
    batch.set(harness.db.doc(`people/${personId}`), { name: `คุณ${personId.slice(5, 9)}`, email: personId, active: true, role, uid: uids.get(personId)! });
    batch.set(harness.db.doc(`people_picker/${personId}`), { name: `คุณ${personId.slice(5, 9)}` });
    batch.set(harness.db.doc(`access/${uids.get(personId)!}`), { person_id: personId, role, enabled: true });
  }
  batch.set(harness.db.doc('settings/routing'), { default_owner_by_type: { document_request: GM } });
  batch.set(harness.db.doc('calendars/company'), { timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await batch.commit();

  expect((await tick()).ran).toBe(true);
  // The notices of these are still to be sent when the copy is made, and go out after it.
  const secret = await task(SECRET_TITLE);
  const left = await asked('หนังสือรับรองเงินเดือน');
  const opened = await asked('เอกสารบุคคล', 'personnel');
  const leavers = await task('เปลี่ยนหลอดไฟ', LEAVER);
  await change(LEAVER, 'accept_request', leavers);
  const untouched = await task('ล้างแอร์');
  const waited = await task('ซ่อมประตู');
  await change(GM, 'accept_request', waited);
  const moved = await task('จัดห้องเงินเดือน');
  const finished = await task('ซ่อมก๊อก');
  await change(GM, 'accept_request', finished);
  const technician = (await command(GM, '/api/gm/technicians', 'save_technician', { name: 'ช่างทดสอบ', types: ['aircon'], phone: '020000000' })).technician_id as string;

  copy = await copyDatabase();

  await change(GM, 'mark_confidential', secret, { sensitivity_reason: 'contract', keep_related_person_ids: [] });
  await change(GM, 'remove_related_person', left, { person_id: HELPER });
  await change(BOSS, 'remove_confidential_flag', opened, { reason: 'ไม่ลับแล้ว' });
  await change(GM, 'enter_waiting', waited, { waiting_on: { kind: 'contractor', name: 'ร้านประตู' } });
  await change(GM, 'set_request_labels', moved, { category: 'documents_admin', topic: 'admin_hr', priority: 'normal' });
  await change(GM, 'complete_request', finished, { resolution_summary: 'เปลี่ยนก๊อกแล้ว' });
  await admin('set_person_active', { person_id: LEAVER, active: false, release_open_requests: 1 });
  await admin('set_person_role', { person_id: RISER, role: 'gm_staff' });
  await command(GM, '/api/gm/technicians', 'delete_technician', { technician_id: technician, expected_revision: 1 });
  await tick();
  const newer = await asked('งานใหม่หลังสำรอง');
  return { secret, left, opened, leavers, untouched, waited, moved, finished, newer, technician };
}

describe('a copy put back, after restore:before', () => {
  let world: World;
  let sent: string[] = [];

  beforeAll(async () => {
    world = await live();
    sent = await unsent();
    await captureBeforeRestore(deps());
    await putBack();
  });

  it('left alone, the copy undoes who may see and do what (why this is needed)', async () => {
    expect(await page(VIEWER, world.secret)).toMatchObject({ status: 200, body: { job: { summary_title: SECRET_TITLE } } });
    expect((await page(HELPER, world.left)).status).toBe(200);
    expect((await call(LEAVER, 'GET', `/api/requests/${world.secret}/page`)).body.access).toBe('gm');
    expect((await doc('system_counters/request_sequence'))?.last_issued).toBe(8);
    expect(await numberOf(world.newer)).toBe('DEV-0009');
    expect(await doc(`technicians/${world.technician}`)).toBeDefined();
    // Confidential in the copy, but the summary written when it was opened up is still there.
    expect(await doc(`requests/${world.opened}`)).toMatchObject({ is_confidential: true });
    expect(await doc(`request_summaries/${world.opened}`)).toBeDefined();
  });

  it('restore:check says it all and writes nothing', async () => {
    const before = await everything();
    const report = await restoreReport(deps(), CAPTURED);
    expect(await everything()).toEqual(before);
    const number = Object.fromEntries(await Promise.all(Object.entries(world).filter(([key]) => key !== 'technician').map(async ([key, id]) => [key, await numberOf(id as string)]))) as Record<keyof World, string>;
    expect(report.clean).toBe(false);
    expect(new Map(report.jobs.toRepair.map(({ number: one, ...rest }) => [one, rest]))).toEqual(
      new Map([
        [number.secret, { undone: 1, status: 'queued', narrowed: true }],
        [number.left, { undone: 1, status: 'queued', narrowed: true }],
        [number.opened, { undone: 1, status: 'queued', narrowed: false }],
        [number.leavers, { undone: 1, status: 'in_progress', statusBefore: 'queued', narrowed: false }],
        [number.waited, { undone: 1, status: 'in_progress', statusBefore: 'waiting', narrowed: false }],
        [number.moved, { undone: 1, status: 'queued', narrowed: true }],
        [number.finished, { undone: 1, status: 'in_progress', statusBefore: 'completed', narrowed: false }],
      ]),
    );
    expect(report.jobs).toMatchObject({ checked: 9, closedOff: [], unknownRepairs: [], missing: [], titleWentBack: [], narrowerThanBefore: [number.opened] });
    expect(report.people).toEqual({ checked: 7, changed: ['gm_staff → gm_staff (off)'], lowerThanBefore: ['gm_staff → requester'], accessCorrected: 1, missing: 0 });
    expect(report).toMatchObject({ technicians: 1, lastIssued: { from: 8, to: 9 }, setUpWentBack: [`technicians/${world.technician}`] });
    expect(report.notices).toBeGreaterThan(0);
    expect(JSON.stringify(report)).not.toMatch(/@|ซ่อม|คุณ/);
  });

  it('restore:repair puts it right, once', async () => {
    const report = await repairAfterRestore(deps(), CAPTURED);
    expect(report.jobs.toRepair).toHaveLength(7);

    expect((await page(VIEWER, world.secret)).status).toBe(404);
    expect(await doc(`viewer_jobs/${world.secret}`)).toBeUndefined();
    expect(await doc(`request_summaries/${world.secret}`)).toBeUndefined();
    expect(await doc(`requests/${world.secret}`)).toMatchObject({ is_confidential: true, sensitivity_reason: 'contract' });
    expect((await page(HELPER, world.left)).status).toBe(404);
    expect((await page(ASKER, world.left)).status).toBe(200);
    expect(await doc(`requests/${world.opened}`)).toMatchObject({ is_confidential: true, sensitivity_reason: 'personnel', confidential_grant_ids: [HELPER] });
    expect(await doc(`request_summaries/${world.opened}`)).toBeUndefined();
    expect(await doc(`requests/${world.moved}`)).toMatchObject({ category: 'documents_admin', topic: 'admin_hr' });
    expect((await page(VIEWER, world.moved)).status).toBe(404);

    expect(await doc(`people/${LEAVER}`)).toMatchObject({ role: 'gm_staff', active: false });
    expect(await doc(`people_picker/${LEAVER}`)).toBeUndefined();
    expect(await doc(`access/${uids.get(LEAVER)!}`)).toMatchObject({ enabled: false });
    expect((await page(LEAVER, world.untouched)).status).toBe(403);
    expect(await doc(`people/${RISER}`)).toMatchObject({ role: 'requester', active: true });
    expect(await doc(`access/${uids.get(RISER)!}`)).toEqual({ person_id: RISER, role: 'requester', enabled: true });
    expect(await doc(`technicians/${world.technician}`)).toBeUndefined();
    expect((await doc('system_counters/request_sequence'))?.last_issued).toBe(9);
    expect((await doc('board_counters/public'))?.internal_board_count).toBe(2);
    expect(logs.lines.join('\n')).not.toContain(SECRET_TITLE);

    // Jobs nobody had touched since are left as they are.
    expect((await doc(`requests/${world.newer}`))?.revision).toBe(2);
    const untouched = await readCollection(harness.db, `requests/${world.untouched}/history`);
    expect([...untouched.values()].map(({ kind }) => kind)).not.toContain('restored');

    // Done: what was kept is gone with its e-mails, and there is nothing to run again.
    const runs = await readCollection(harness.db, 'restore_runs');
    expect([...runs.values()]).toEqual([expect.objectContaining({ state: 'repaired', jobs_repaired: 7, captured: true })]);
    expect([...(await everything()).keys()].filter((path) => path.startsWith('restore_runs/') && path.split('/').length > 2)).toEqual([]);
    await expect(restoreReport(deps(), CAPTURED)).rejects.toMatchObject({ code: 'NO_CAPTURE' });
  });

  it('nobody hears anything twice, or of what was undone; what had not been sent still goes', async () => {
    expect(sent.length).toBeGreaterThan(0);
    expect((await unsent()).sort()).toEqual([...sent].sort());
    const stopped = [...(await readCollection(harness.db, 'outbox')).values()].filter((entry) => entry.last_error_code === 'RESTORED');
    expect(stopped.length).toBeGreaterThan(0);
    expect(stopped.every((entry) => entry.state === 'suppressed')).toBe(true);
  });

  it('work goes on: the job says what happened, takes the next change, and numbers go on', async () => {
    const { body } = await page(GM, world.waited);
    expect(body).toMatchObject({ status: 'in_progress', revision: 4 });
    expect(body.events[0]).toMatchObject({ kind: 'restored' });
    // The wait that was undone is over, and the next one is another.
    expect(await doc(`requests/${world.waited}/waiting_intervals/w000001`)).toMatchObject({ exit_reason: 'cancelled' });
    expect(await change(GM, 'enter_waiting', world.waited, { waiting_on: { kind: 'contractor', name: 'ร้านใหม่' } })).toMatchObject({ waiting_interval_id: 2 });
    await change(GM, 'complete_request', world.finished, { resolution_summary: 'เปลี่ยนก๊อกแล้ว' });
    expect(await numberOf(await task('งานหลังกู้คืน'))).toBe('DEV-0010');
    // Somebody who left holds no open job: the tick gives it back, as when they were switched off.
    expect((await tick()).ran).toBe(true);
    expect(await doc(`requests/${world.leavers}`)).toMatchObject({ status: 'queued' });
    expect((await doc(`requests/${world.leavers}`))?.assignee_id).toBeUndefined();
  });
});

describe('order and interruptions', () => {
  beforeEach(async () => {
    await live();
  });

  it('nothing before the import, nothing new over what was kept, and a repair cut off goes on', async () => {
    await expect(restoreReport(deps(), CAPTURED)).rejects.toMatchObject({ code: 'NO_CAPTURE' });
    const first = await captureBeforeRestore(deps());
    await expect(repairAfterRestore(deps(), CAPTURED)).rejects.toMatchObject({ code: 'IMPORT_NOT_SEEN' });
    // Again, before the import: the newer one counts.
    const second = await captureBeforeRestore(deps());
    expect([...(await readCollection(harness.db, 'restore_runs')).keys()]).toEqual([second.runId]);
    expect(second.runId).not.toBe(first.runId);

    await putBack();
    await expect(captureBeforeRestore(deps())).rejects.toMatchObject({ code: 'REPAIR_FIRST' });
    await expect(repairAfterRestore(deps(), NOTHING_CAPTURED)).rejects.toMatchObject({ code: 'CAPTURE_THERE' });

    // Cut off in the middle of the jobs.
    const whole = deps();
    let transactions = 0;
    const cut: RestoreDeps = { ...whole, store: { runTransaction: (work) => (++transactions > 5 ? Promise.reject(new Error('cut off')) : whole.store.runTransaction(work)) } };
    await expect(repairAfterRestore(cut, CAPTURED)).rejects.toMatchObject({ code: 'JOB_NOT_REPAIRED', message: expect.stringMatching(/^DEV-000\d could not/) });
    await repairAfterRestore(deps(), CAPTURED);
    for (const [id] of await readCollection(harness.db, 'requests')) {
      const kinds = [...(await readCollection(harness.db, `requests/${id}/history`)).values()].map(({ kind }) => kind);
      expect(kinds.filter((kind) => kind === 'restored').length, id).toBeLessThanOrEqual(1);
    }
    expect(await doc(`access/${uids.get(LEAVER)!}`)).toMatchObject({ enabled: false });
  });

  it('held or taken up again since the copy, a title since put right, a setting changed, a job lost', async () => {
    const [held, released, renamed, lost] = [await task('งาน ก'), await task('งาน ข'), await task('ชื่อที่ไม่ควรเห็น'), await task('งาน ง')];
    for (const id of [held, released]) await change(GM, 'accept_request', id);
    await change(GM, 'hold_request', released, { reason: 'รอของ' });
    await copy!.remove();
    copy = await copyDatabase();
    await change(GM, 'hold_request', held, { reason: 'รอช่าง' });
    await change(GM, 'release_hold', released);
    await change(GM, 'hold_request', released, { reason: 'รออีกครั้ง' });
    await harness.db.doc(`requests/${renamed}`).update({ summary_title: 'ชื่อใหม่' });
    await harness.db.doc('settings/routing').set({ default_owner_by_type: {} });
    const newer = await task('งานใหม่');
    const [renamedNumber, newerNumber] = [await numberOf(renamed), await numberOf(newer)];
    await captureBeforeRestore(deps());
    await harness.db.doc(`requests/${newer}`).delete();
    await harness.db.doc(`requests/${lost}`).delete();
    await putBack();
    const report = await repairAfterRestore(deps(), CAPTURED);
    expect(report.jobs).toMatchObject({ titleWentBack: [renamedNumber], missing: [newerNumber] });
    expect(report.setUpWentBack).toContain('settings/routing');
    expect((await page(GM, lost)).status).toBe(200);

    // The hold that was undone is over; the next one has its own number.
    expect(await doc(`requests/${held}`)).toMatchObject({ status: 'in_progress' });
    expect((await doc(`requests/${held}/hold_intervals/h000001`))?.released_at).toEqual(expect.any(Number));
    await change(GM, 'hold_request', held, { reason: 'รอช่างอีกครั้ง' });
    expect((await doc(`requests/${held}`))?.hold_interval_seq).toBe(2);
    // On hold in the copy: on hold again, and can be taken up.
    expect(await doc(`requests/${released}`)).toMatchObject({ status: 'on_hold', hold_interval_seq: 1 });
    await change(GM, 'release_hold', released);
    expect(await doc(`requests/${released}/hold_intervals/h000001`)).toMatchObject({ ended_by: 'released' });
  });

  it('a job damaged in the copy is named, and stops the rest from being called done', async () => {
    const damaged = await task('งานเสีย');
    await harness.db.doc(`requests/${damaged}`).update({ last_updated_at: 'เมื่อวาน' });
    await copy!.remove();
    copy = await copyDatabase();
    await harness.db.doc(`requests/${damaged}`).update({ last_updated_at: START, revision: 2 });
    await captureBeforeRestore(deps());
    await putBack();
    await expect(repairAfterRestore(deps(), CAPTURED)).rejects.toMatchObject({ code: 'JOB_NOT_REPAIRED', message: expect.stringContaining(await numberOf(damaged)) });
    expect([...(await readCollection(harness.db, 'restore_runs')).values()]).toEqual([expect.objectContaining({ state: 'captured' })]);
  });

  it('GM Admin handed over since the copy: the new one can still administer, the old one cannot', async () => {
    await admin('set_person_role', { person_id: GM, role: 'gm_admin' });
    await command(GM, '/api/admin/commands', 'set_person_role', { person_id: BOSS, role: 'requester' });
    await captureBeforeRestore(deps());
    await putBack();
    await repairAfterRestore(deps(), CAPTURED);
    expect((await call(GM, 'GET', '/api/admin/health')).status).toBe(200);
    expect((await call(BOSS, 'GET', '/api/admin/health')).status).toBe(403);
  });
});

describe('restore:before could not be run', () => {
  it('every job changed since is kept to the GM team and its requester; accounts and numbers from what is left', async () => {
    const world = await live();
    await putBack();
    const known = { kind: 'without_capture', lastNumberKnown: 14 } as const;
    const checked = await restoreReport(deps(), known);
    expect(checked.people).toMatchObject({ changed: ['gm_staff → gm_staff (off)'], lowerThanBefore: ['gm_staff → requester'] });
    const report = await repairAfterRestore(deps(), known);
    expect(report.jobs.closedOff).toHaveLength(7);
    expect(report.lastIssued).toEqual({ from: 8, to: 14 });
    for (const id of [world.secret, world.left, world.opened, world.moved]) {
      expect(await doc(`requests/${id}`), id).toMatchObject({ is_confidential: true, confidential_grant_ids: [] });
      for (const who of [VIEWER, HELPER]) expect((await page(who, id)).status, `${who} ${id}`).toBe(404);
    }
    expect((await page(ASKER, world.left)).status).toBe(200);
    expect((await page(LEAVER, world.untouched)).status).toBe(403);
    expect((await page(VIEWER, world.untouched)).status).toBe(200);
    expect(await doc(`technicians/${world.technician}`)).toBeUndefined();
    expect(await unsent()).toEqual([]);
    // A GM has looked: opened again as any other job.
    await change(BOSS, 'remove_confidential_flag', world.finished, { reason: 'ตรวจแล้ว' });
    expect((await page(VIEWER, world.finished)).status).toBe(200);
  });

  it('a repair cannot be confidential: it is named, to be looked at', async () => {
    await live();
    const repair = (await act(ASKER, 'create_maintenance', { location_id: 'loc-fac16', symptom_key: 'internet_down' })).request_id as string;
    await copy!.remove();
    copy = await copyDatabase();
    await change(GM, 'accept_request', repair);
    await putBack();
    const report = await repairAfterRestore(deps(), NOTHING_CAPTURED);
    expect(report.jobs).toMatchObject({ closedOff: [], unknownRepairs: [await numberOf(repair)] });
    expect(await doc(`requests/${repair}`)).toMatchObject({ is_confidential: false, status: 'queued', revision: 3 });
    expect((await page(ASKER, repair)).status).toBe(200);
  });

  it('the database was lost: the copy alone, as it was, and the number somebody found in a mail', async () => {
    const world = await live();
    await clearFirestore();
    await expect(captureBeforeRestore(deps())).rejects.toMatchObject({ code: 'NOTHING_TO_KEEP' });
    await putBack();
    const report = await repairAfterRestore(deps(), { kind: 'without_capture', lastNumberKnown: 9 });
    expect(report.jobs).toMatchObject({ checked: 8, toRepair: [], closedOff: [] });
    expect((await page(GM, world.waited)).status).toBe(200);
    expect(await numberOf(await task('งานหลังกู้คืน'))).toBe('DEV-0010');
  });
});

describe('npm run restore:*', () => {
  function script(args: readonly string[], answers: readonly string[] = [], env: Record<string, string | undefined> = {}): Promise<{ code: number; output: string }> {
    return new Promise((resolve) => {
      const child = execFile(process.execPath, ['--import', 'tsx', 'scripts/restore.ts', ...args], { cwd: fileURLToPath(new URL('../../', import.meta.url)), env: { ...process.env, ...env } }, (error, stdout, stderr) => resolve({ code: error === null ? 0 : 1, output: `${stdout}${stderr}` }));
      child.stdin?.end(answers.map((answer) => `${answer}\n`).join(''));
    });
  }

  it('before, check, repair: job numbers and counts, no title, name or e-mail', async () => {
    // The script goes by the real clock.
    clock = Date.now() - 5 * 60 * 60_000;
    const world = await live();
    const before = await script(['before']);
    expect(before).toMatchObject({ code: 0, output: expect.stringContaining('Kept: 9 jobs, 7 people') });
    await putBack();
    const check = await script(['check']);
    expect(check).toMatchObject({ code: 0, output: expect.stringContaining('Nothing was written. Next: restore:repair.') });
    expect(check.output).toContain(`${await numberOf(world.finished)}: 1 change(s) undone, was completed, is in_progress again`);
    const repair = await script(['repair']);
    expect(repair).toMatchObject({ code: 0, output: expect.stringContaining('Done and checked again.') });
    expect(`${before.output}${check.output}${repair.output}`).not.toMatch(/@|ซ่อม|คุณ/);
    expect(await script(['repair'])).toMatchObject({ code: 1, output: expect.stringContaining('[NO_CAPTURE]') });
  });

  it('stops with a code: a wrong word, a number that is none, a project nobody approved', async () => {
    const [none, wrong, number, real] = await Promise.all([
      script([]),
      script(['before', '--without-capture']),
      script(['repair', '--without-capture'], ['12']),
      script(['repair'], ['tdfb-gm-dev'], { FIRESTORE_EMULATOR_HOST: undefined, GCLOUD_PROJECT: undefined, GOOGLE_CLOUD_PROJECT: undefined, GM_DEV_PROJECT_ID: 'tdfb-gm-dev' }),
    ]);
    expect([none, wrong, number, real].map(({ code }) => code)).toEqual([1, 1, 1, 1]);
    expect(none.output).toContain('[USAGE]');
    expect(wrong.output).toContain('[USAGE]');
    expect(number.output).toContain('[NUMBER_INVALID]');
    expect(real.output).toContain('[TARGET_NOT_APPROVED]');
  });
});

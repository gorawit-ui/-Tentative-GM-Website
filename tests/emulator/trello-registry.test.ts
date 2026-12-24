// TP05 — the Trello registry through the Admin API on the emulators (D-TP-10/13/14/29/30): boards, the
// label-ID map per board, the owner (default board) of a creator, the Trello member ↔ person binding,
// and what a confidential card's new member can read before a GM confirms. GM Admin only; the registry
// is API-only (no client rule). Synthetic IDs; emulator only (demo-* project).
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AdminTrelloView } from '@gm/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LABEL_MASTER, canReadRequestDetail, classifyCardLabels, pendingConfirmationIds, planCardMembers, resolveBoardLabels, type TrelloBoardFacts } from '@gm/domain';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const APP_ORIGIN = 'https://gm-dev.tdfb.co';
const ADMIN = 'tp05.admin@tdfb.co';
const GM = 'tp05.gm@tdfb.co';
const STAFF = 'tp05.staff@tdfb.co';
const OUTSIDER = 'tp05.outsider@tdfb.co';
const ROLES: Readonly<Record<string, string>> = { [ADMIN]: 'gm_admin', [GM]: 'gm_staff', [STAFF]: 'requester', [OUTSIDER]: 'viewer' };
const BOARD_A = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const BOARD_B = 'b1b2c3d4e5f6a7b8c9d0e1f2';
const MEMBER_1 = 'm1b2c3d4e5f6a7b8c9d0e1f2';
const MEMBER_2 = 'm2b2c3d4e5f6a7b8c9d0e1f2';
const lid = (n: number) => `lbl${String(n).padStart(6, '0')}`;

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let baseUrl = '';
const tokens = new Map<string, string>();

async function call(who: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { origin: APP_ORIGIN, authorization: `Bearer ${tokens.get(who) ?? ''}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>) };
}
const admin = (type: string, payload: Record<string, unknown>, who = ADMIN, commandId = randomUUID()) =>
  call(who, 'POST', '/api/admin/commands', { command_id: commandId, type, payload });
const registry = async () => (await call(ADMIN, 'GET', '/api/admin/trello')).body as unknown as AdminTrelloView;
const fullMap = () => Object.fromEntries(LABEL_MASTER.map((label, index) => [label.code, lid(index + 1)]));

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearAuth();
  server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: [APP_ORIGIN],
      newRequestId: () => 'req-tp05-unused',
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
});

describe('GM Admin only', () => {
  it.each([GM, STAFF, OUTSIDER])('%s: registry read and every registry command → 403, nothing written', async (who) => {
    expect(await call(who, 'GET', '/api/admin/trello')).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
    for (const [type, payload] of [
      ['register_board', { board_id: BOARD_A, name: 'GM Main' }],
      ['set_person_trello_member', { person_id: GM, trello_member_id: MEMBER_1 }],
    ] as const) {
      expect(await admin(type, payload, who)).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
    }
    expect(await readDoc(harness.db, `trello_boards/${BOARD_A}`)).toBeUndefined();
    expect((await readDoc(harness.db, `people/${GM}`))?.trello_member_id).toBeUndefined();
  });
});

describe('boards and label maps', () => {
  it('registers a board, stores its label-ID map, reports how many of the master labels are still missing', async () => {
    expect(await admin('register_board', { board_id: BOARD_A, name: ' GM  Main ' })).toMatchObject({ status: 200, body: { replayed: false, result: { board_id: BOARD_A } } });
    expect((await registry()).boards).toEqual([
      { board_id: BOARD_A, name: 'GM Main', active: true, label_ids: {}, missing_label_count: LABEL_MASTER.length, owner_person_ids: [], label_alerts: [], updated_at: NOW },
    ]);
    const half = await admin('set_board_label_map', { board_id: BOARD_A, label_ids: { asset_building: lid(1), asset_maintenance: lid(2) } });
    expect(half).toMatchObject({ status: 200, body: { result: { complete: false, missing_label_count: LABEL_MASTER.length - 2 } } });
    expect(await admin('set_board_label_map', { board_id: BOARD_A, label_ids: fullMap() })).toMatchObject({ status: 200, body: { result: { complete: true, missing_label_count: 0 } } });
    expect((await registry()).boards[0]).toMatchObject({ label_ids: fullMap(), missing_label_count: 0 });
    expect(await readDoc(harness.db, `trello_boards/${BOARD_A}`)).toMatchObject({ name: 'GM Main', active: true, created_at: NOW });
  });

  it('refuses the same board twice, a name taken, an unknown label code, a duplicate label ID, an unknown board — each with its own code', async () => {
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' });
    expect(await admin('register_board', { board_id: BOARD_A, name: 'Other' })).toMatchObject({ status: 422, body: { error: 'BOARD_EXISTS' } });
    expect(await admin('register_board', { board_id: BOARD_B, name: 'gm main' })).toMatchObject({ status: 422, body: { error: 'BOARD_NAME_TAKEN' } });
    expect(await admin('set_board_label_map', { board_id: BOARD_A, label_ids: { not_a_label: lid(1) } })).toMatchObject({ status: 422, body: { error: 'LABEL_CODE_UNKNOWN' } });
    expect(await admin('set_board_label_map', { board_id: BOARD_A, label_ids: { asset_building: lid(1), admin_docs: lid(1) } })).toMatchObject({ status: 422, body: { error: 'LABEL_ID_DUPLICATE' } });
    expect(await admin('set_board_label_map', { board_id: BOARD_B, label_ids: {} })).toMatchObject({ status: 422, body: { error: 'BOARD_NOT_FOUND' } });
    expect((await readDoc(harness.db, `trello_boards/${BOARD_A}`))?.label_ids).toEqual({});
  });

  it('the same command ID again replays; a closed board stays in the registry', async () => {
    const id = randomUUID();
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' }, ADMIN, id);
    expect(await admin('register_board', { board_id: BOARD_A, name: 'GM Main' }, ADMIN, id)).toMatchObject({ status: 200, body: { replayed: true } });
    expect(await admin('set_board_active', { board_id: BOARD_A, active: false })).toMatchObject({ status: 200, body: { result: { active: false } } });
    expect((await registry()).boards[0]).toMatchObject({ active: false });
  });

  it('the stored map is what resolves a card’s label IDs, per board and by ID only', async () => {
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' });
    await admin('register_board', { board_id: BOARD_B, name: 'GM Second' });
    await admin('set_board_label_map', { board_id: BOARD_A, label_ids: fullMap() });
    const stored = async (id: string): Promise<TrelloBoardFacts> => {
      const data = (await readDoc(harness.db, `trello_boards/${id}`))!;
      return { boardId: id, name: String(data.name), active: data.active === true, labelIds: data.label_ids as Record<string, string>, ownerPersonIds: data.owner_person_ids as string[] };
    };
    const code = (c: string) => fullMap()[c]!;
    const onA = resolveBoardLabels(await stored(BOARD_A), [code('asset_building'), code('asset_maintenance'), code('confidential')]);
    expect(classifyCardLabels(onA)).toMatchObject({ ok: true, category: 'assets_facilities', topic: 'asset_maintenance', isConfidential: true });
    expect(resolveBoardLabels(await stored(BOARD_B), [code('asset_building')])).toEqual([]);
  });
});

describe('the default board of a creator (D-TP-30)', () => {
  it('a person defaults to one board; owners must be on the people list', async () => {
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' });
    await admin('register_board', { board_id: BOARD_B, name: 'GM Second' });
    expect(await admin('set_board_owners', { board_id: BOARD_A, owner_person_ids: [GM] })).toMatchObject({ status: 200, body: { result: { owner_person_ids: [GM] } } });
    expect(await admin('set_board_owners', { board_id: BOARD_B, owner_person_ids: [GM] })).toMatchObject({ status: 422, body: { error: 'OWNER_BOARD_CONFLICT' } });
    expect(await admin('set_board_owners', { board_id: BOARD_B, owner_person_ids: ['nobody@tdfb.co'] })).toMatchObject({ status: 404, body: { error: 'PERSON_NOT_FOUND' } });
    expect((await registry()).boards.map((board) => [board.board_id, board.owner_person_ids])).toEqual([[BOARD_A, [GM]], [BOARD_B, []]]);
  });
});

describe('U09 — kept from what someone else just changed', () => {
  it('a label map or owners read before another change are refused; read again they are saved', async () => {
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' });
    const read = (await registry()).boards[0]!.updated_at;
    harness.setNow(NOW + 1000);
    expect(await admin('set_board_label_map', { board_id: BOARD_A, label_ids: { asset_building: lid(1) }, expected_updated_at: read })).toMatchObject({ status: 200 });
    for (const [type, over] of [['set_board_label_map', { label_ids: {} }], ['set_board_owners', { owner_person_ids: [GM] }]] as const) {
      expect(await admin(type, { board_id: BOARD_A, ...over, expected_updated_at: read })).toEqual({ status: 409, body: { error: 'BOARD_CHANGED' } });
    }
    const latest = (await registry()).boards[0]!;
    expect(latest).toMatchObject({ label_ids: { asset_building: lid(1) }, owner_person_ids: [], updated_at: NOW + 1000 });
    expect(await admin('set_board_owners', { board_id: BOARD_A, owner_person_ids: [GM], expected_updated_at: latest.updated_at })).toMatchObject({ status: 200 });
  });

  it('a board gets another name, never one that is taken; its labels stay', async () => {
    await admin('register_board', { board_id: BOARD_A, name: 'GM Main' });
    await admin('register_board', { board_id: BOARD_B, name: 'GM Second' });
    await admin('set_board_label_map', { board_id: BOARD_A, label_ids: fullMap() });
    expect(await admin('rename_board', { board_id: BOARD_A, name: 'gm second' })).toMatchObject({ status: 422, body: { error: 'BOARD_NAME_TAKEN' } });
    expect(await admin('rename_board', { board_id: BOARD_A, name: 'GM Office' }, GM)).toEqual({ status: 403, body: { error: 'GM_ADMIN_ONLY' } });
    expect(await admin('rename_board', { board_id: BOARD_A, name: 'GM Office' })).toMatchObject({ status: 200, body: { result: { board_id: BOARD_A } } });
    expect((await registry()).boards.map((board) => [board.name, board.missing_label_count])).toEqual([['GM Office', 0], ['GM Second', LABEL_MASTER.length]]);
  });
});

describe('U09 — who still cannot read a confidential job (D-TP-29)', () => {
  const job = (id: string, over: Record<string, unknown> = {}) =>
    harness.db.doc(`requests/${id}`).set({ request_number: id.toUpperCase(), summary_title: `งาน ${id}`, revision: 3, status: 'in_progress', source: 'web', is_confidential: true, related_person_ids: [STAFF, GM, OUTSIDER], confidential_grant_ids: [OUTSIDER], last_updated_at: NOW, ...over });

  it('lists open confidential jobs with the people who wait: not GMs, not those with the right, not other jobs', async () => {
    await job('req-u09-a');
    await job('req-u09-granted', { confidential_grant_ids: [STAFF, OUTSIDER] });
    await job('req-u09-general', { is_confidential: false });
    await job('req-u09-done', { status: 'completed' });
    const view = await registry();
    expect(view.pending_grants).toEqual([
      { request_id: 'req-u09-a', request_number: 'REQ-U09-A', summary_title: 'งาน req-u09-a', revision: 3, people: [{ person_id: STAFF, name: 'tp05.staff' }] },
    ]);
    expect(view.pending_more).toBe(false);
    expect((await call(GM, 'GET', '/api/admin/trello')).status).toBe(403);
  });
});

describe('Trello member ↔ person (D-TP-10, FU-54)', () => {
  it('binds, rebinds and clears; one member belongs to one person', async () => {
    expect(await admin('set_person_trello_member', { person_id: GM, trello_member_id: MEMBER_1 })).toMatchObject({ status: 200, body: { result: { person_id: GM, trello_member_id: MEMBER_1 } } });
    expect(await admin('set_person_trello_member', { person_id: STAFF, trello_member_id: MEMBER_1 })).toMatchObject({ status: 422, body: { error: 'MEMBER_ID_TAKEN' } });
    expect(await admin('set_person_trello_member', { person_id: GM, trello_member_id: MEMBER_2 })).toMatchObject({ status: 200 });
    expect(await admin('set_person_trello_member', { person_id: STAFF, trello_member_id: MEMBER_1 })).toMatchObject({ status: 200 });
    // The GM team, bound or not, and whoever else is bound.
    expect((await registry()).people).toEqual([
      { person_id: ADMIN, name: 'tp05.admin', is_gm: true, active: true },
      { person_id: GM, name: 'tp05.gm', is_gm: true, active: true, trello_member_id: MEMBER_2 },
      { person_id: STAFF, name: 'tp05.staff', is_gm: false, active: true, trello_member_id: MEMBER_1 },
    ]);
    expect(await admin('set_person_trello_member', { person_id: STAFF })).toMatchObject({ status: 200, body: { result: { person_id: STAFF } } });
    expect((await readDoc(harness.db, `people/${STAFF}`))?.trello_member_id).toBeUndefined();
    expect(await admin('set_person_trello_member', { person_id: 'nobody@tdfb.co', trello_member_id: MEMBER_1 })).toMatchObject({ status: 404, body: { error: 'PERSON_NOT_FOUND' } });
    // The role and access are untouched by a binding.
    expect(await readDoc(harness.db, `people/${GM}`)).toMatchObject({ role: 'gm_staff', active: true });
  });
});

describe('a new member on a confidential card (D-TP-29)', () => {
  const viewerOf = (personId: string, role: 'gm_staff' | 'requester' | 'viewer') => ({ personId, role, enabled: true, corporate: true });
  const directory = { [MEMBER_1]: { personId: GM, isGm: true }, [MEMBER_2]: { personId: STAFF, isGm: false } };

  it('is related but cannot read the detail until a GM confirms the grant', () => {
    const plan = planCardMembers({ isConfidential: true, memberIds: [MEMBER_1, MEMBER_2], directory, currentRelatedIds: [], currentGrantIds: [], requesterId: undefined });
    const facts = { relatedPersonIds: plan.relatedPersonIds, isConfidential: true, confidentialGrantIds: plan.confidentialGrantIds ?? [] };
    expect(plan.assigneeId).toBe(GM);
    expect(plan.pendingConfirmationIds).toEqual([STAFF]);
    expect(canReadRequestDetail(viewerOf(STAFF, 'requester'), facts)).toBe(false);
    expect(canReadRequestDetail(viewerOf(STAFF, 'viewer'), facts)).toBe(false);
    expect(canReadRequestDetail(viewerOf(GM, 'gm_staff'), facts)).toBe(true);
    // After the GM confirms (the grant is recorded), they read it — and stay pending-free.
    const confirmed = { ...facts, confidentialGrantIds: [STAFF] };
    expect(canReadRequestDetail(viewerOf(STAFF, 'requester'), confirmed)).toBe(true);
    expect(pendingConfirmationIds({ isConfidential: true, relatedPersonIds: confirmed.relatedPersonIds, confidentialGrantIds: confirmed.confidentialGrantIds })).toEqual([]);
  });
});

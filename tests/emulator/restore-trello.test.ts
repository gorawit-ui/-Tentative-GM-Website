// FU-92 (D-TP-82) — an older copy of the database is put back while Trello stays as it is: the emulator's own export and
// import, the real API and worker, and a Trello in memory. No card gets a second job, no job a second card, nobody is
// told twice, and nobody sees more than just before the restore. Emulators only; people, cards and jobs are synthetic.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { LABEL_MASTER, type CardRule } from '@gm/domain';
import { MINUTE_MS, type Instant } from '@gm/time';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { captureBeforeRestore, repairAfterRestore, restoreReport, type RestoreDeps, type RestoreReport } from '../../apps/api/src/admin/restore';
import { CommandRejected } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { disabledAdapter } from '../../apps/worker/src/adapters';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runTick } from '../../apps/worker/src/tick';
import { MAX_TRELLO_PAGE, type TrelloCard } from '../../apps/worker/src/trello';
import { fakeTrello, type FakeTrello } from '../../apps/worker/src/trello-fake';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';
import { copyDatabase, type DatabaseCopy } from './support/firestore-copy';

const START = Date.parse('2027-01-11T09:00:00+07:00'); // Monday
const ONE = 'fu92.one@tdfb.co';
const TWO = 'fu92.two@tdfb.co';
const BOSS = 'fu92.boss@tdfb.co';
const STAFF = 'fu92.staff@tdfb.co';
const OTHER = 'fu92.other@tdfb.co';
const PEOPLE: Readonly<Record<string, { readonly name: string; readonly role: string; readonly member?: string }>> = {
  [ONE]: { name: 'คุณหนึ่ง', role: 'gm_staff', member: 'member0001' },
  [TWO]: { name: 'คุณสอง', role: 'gm_staff', member: 'member0002' },
  [BOSS]: { name: 'คุณหัวหน้า', role: 'gm_admin' },
  [STAFF]: { name: 'คุณพนักงาน', role: 'requester', member: 'member0009' },
  [OTHER]: { name: 'คุณอีกคน', role: 'requester', member: 'member0008' },
};
const BOARD_1 = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const BOARD_2 = 'b1b2c3d4e5f6a7b8c9d0e1f2';
const [LIST_1, LIST_2] = ['listaaaa0001', 'listbbbb0001'];
const lid = (code: string, prefix: string) => `${prefix}${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const map = (prefix: string) => Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code, prefix)]));
const MEMBERS = ['member0001', 'member0002', 'member0008', 'member0009'];

let harness: ApiHarness;
let logs: LogCapture;
let server: Server;
let trello: FakeTrello;
let copy: DatabaseCopy | undefined;
let base = '';
let ids = 0;
let now: Instant = START;
const tokens = new Map<string, string>();
const uids = new Map<string, string>();
const at = (instant: Instant) => {
  now = instant;
  harness.setNow(instant);
};
const directories = { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory({ trelloSync: true }) };

async function command(who: string, path: string, type: string, payload: object): Promise<Record<string, unknown>> {
  at(now + MINUTE_MS);
  const response = await fetch(`${base}${path}`, { method: 'POST', headers: { authorization: `Bearer ${tokens.get(who)!}`, 'content-type': 'application/json' }, body: JSON.stringify({ command_id: randomUUID(), type, payload }) });
  const body = (await response.json()) as { readonly result: Record<string, unknown> };
  expect(response.status, `${type} ${JSON.stringify(body)}`).toBe(200);
  return body.result;
}
const doc = (path: string) => readDoc(harness.db, path);
const admin = (type: string, payload: object) => command(BOSS, '/api/admin/commands', type, payload);
const create = async (title: string, over: object = {}, who = ONE) =>
  (await command(who, '/api/commands', 'create_gm_task', { summary_title: title, category: 'assets_facilities', topic: 'asset_cleaning', priority: 'normal', sensitivity_subject: 'general', ...over })).request_id as string;
const act = async (who: string, type: string, id: string, payload: object = {}) => command(who, '/api/commands', type, { request_id: id, expected_revision: (await doc(`requests/${id}`))?.revision, ...payload });

async function tick(times = 1): Promise<void> {
  for (let time = 0; time < times; time += 1) {
    at(now + 15 * MINUTE_MS);
    const store = adminWorkerStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS });
    const jobHandlers = workerJobHandlers(directories, { store, client: trello.client, webBaseUrl: 'https://gm-dev.example.test', now: () => now, environment: 'dev' });
    expect(await runTick({ store, adapter: disabledAdapter(), now: () => now, newLeaseId: () => randomUUID(), log: consoleWorkerLogger, jobHandlers })).toMatchObject({ ran: true });
  }
}
/** The ticks after the restore, then the night's round and those after it. */
async function days(): Promise<void> {
  await tick(3);
  at(Date.parse('2027-01-12T01:50:00+07:00'));
  await tick(6);
}
const cardsOf = (id: string) => trello.cards().filter((card) => card.description.endsWith(`/requests/${id}`));
const cardOf = (id: string, board = BOARD_1): TrelloCard => cardsOf(id).find((card) => card.boardId === board)!;
const comments = (id: string) => cardsOf(id).flatMap((card) => trello.actions.filter((action) => action.kind === 'commented' && action.cardId === card.cardId)).length;
/** Done on the board, and told by the webhook. */
async function edit(id: string, change: Parameters<FakeTrello['personEdits']>[1], board = BOARD_1): Promise<void> {
  trello.personEdits(cardOf(id, board).cardId, change);
  await harness.db.doc(`trello_links/${id}`).update({ [`cards.${board}.touched`]: {} });
  await harness.db.doc(`scheduled_work/trello_sync-${id}`).update({ state: 'scheduled', next_run_at: new Date(now), attempts: 0 });
}
const all = async (collection: string) => new Map((await harness.db.collection(collection).get()).docs.map((one) => [one.id, one.data()]));
const job = async (id: string) => ({ ...(await doc(`requests/${id}`)), ...(await doc(`gm_request_details/${id}`)) }) as Record<string, unknown>;
const link = async (id: string) => (await doc(`trello_links/${id}`)) as { readonly cards: Record<string, Record<string, unknown>> };

const deps = (): RestoreDeps => {
  at(now + MINUTE_MS);
  return { db: harness.db, store: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }), now, directories: { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() } };
};
const takeCopy = async () => {
  copy = await copyDatabase();
};
type How = 'captured' | 'forgotten' | 'lost';
/** `captured`: as the runbook says. `forgotten`: over the living database, nothing captured. `lost`: into an empty one. */
async function putBack(how: How, rule?: CardRule): Promise<RestoreReport> {
  if (how === 'captured') await captureBeforeRestore(deps());
  if (how === 'lost') await clearFirestore();
  await copy!.putBack();
  return repairAfterRestore(deps(), how === 'captured' ? { kind: 'captured' } : { kind: 'without_capture' }, rule);
}
/** What must not grow after a restore. */
const told = async () => ({ notices: [...(await all('outbox')).keys()].sort(), comments: trello.actions.filter(({ kind }) => kind === 'commented').length });

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(START);
  await clearAuth();
  for (const personId of Object.keys(PEOPLE)) {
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
      newRequestId: () => `req-fu92-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => Promise.reject(new CommandRejected('CATALOG_NOT_READY', 'unused')) },
      ...directories,
      taskQueue: { enqueue: async () => undefined },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  logs?.stop();
  await copy?.remove();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await clearFirestore();
  await clearAuth();
  await harness?.close();
});
beforeEach(async () => {
  at(START);
  await clearFirestore();
  await copy?.remove();
  copy = undefined;
  const { db } = harness;
  for (const [id, { name, role, member }] of Object.entries(PEOPLE)) {
    const uid = uids.get(id)!;
    await db.doc(`access/${uid}`).set({ person_id: id, role, enabled: true });
    await db.doc(`people/${id}`).set({ email: id, name, role, active: true, uid, ...(member === undefined ? {} : { trello_member_id: member }) });
    await db.doc(`people_picker/${id}`).set({ name });
  }
  await db.doc('settings/routing').set({ default_owner_by_type: {} });
  await db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await db.doc(`trello_boards/${BOARD_1}`).set({ name: 'บอร์ดหนึ่ง', active: true, label_ids: map('one'), owner_person_ids: [ONE], inbox_list_id: LIST_1 });
  await db.doc(`trello_boards/${BOARD_2}`).set({ name: 'บอร์ดสอง', active: true, label_ids: map('two'), owner_person_ids: [TWO], inbox_list_id: LIST_2 });
  trello = fakeTrello({
    now: () => now,
    boards: [
      { boardId: BOARD_1, listIds: [LIST_1!], labelIds: [...Object.values(map('one')), 'renewed00001'], memberIds: MEMBERS },
      { boardId: BOARD_2, listIds: [LIST_2!], labelIds: Object.values(map('two')), memberIds: MEMBERS },
    ],
  });
  await tick();
});

const NAMES = ['quiet', 'renamed', 'labelled', 'done', 'moved', 'cancelled', 'secret', 'left', 'joined', 'fresh', 'home'] as const;
type World = Readonly<Record<(typeof NAMES)[number], string>>;

/** A copy is made, and work goes on in OSS and on Trello. */
async function live(): Promise<World> {
  const made: Record<string, string> = {};
  for (const name of NAMES) if (name !== 'fresh') made[name] = await create(`งาน ${name}`);
  await act(ONE, 'add_related_persons', made.left!, { person_ids: [STAFF] });
  await tick();
  // This one went to the other board before the copy, and comes home after it.
  await act(ONE, 'assign_request', made.home!, { assignee_id: TWO });
  await tick();
  // Its card is made right after the copy.
  made.fresh = await create('งาน fresh');
  await takeCopy();
  await tick();
  const world = made as World;
  await edit(world.renamed, { name: 'ชื่อใหม่บน Trello' });
  await edit(world.labelled, { labelIds: [lid('admin_docs', 'one'), lid('admin_hr', 'one'), lid('urgent', 'one')] });
  await act(ONE, 'accept_request', world.done);
  await act(ONE, 'complete_request', world.done, { resolution_summary: 'เรียบร้อย' });
  await act(ONE, 'assign_request', world.moved, { assignee_id: TWO });
  await act(ONE, 'cancel_request', world.cancelled, { reason: 'ไม่ต้องทำแล้ว' });
  await act(ONE, 'mark_confidential', world.secret, { sensitivity_reason: 'contract', keep_related_person_ids: [] });
  await act(ONE, 'remove_related_person', world.left, { person_id: STAFF });
  await edit(world.joined, { memberIds: ['member0001', 'member0008'] });
  await act(TWO, 'assign_request', world.home, { assignee_id: ONE });
  await tick();
  return world;
}
/** What the live system says of each job, and its cards. */
async function picture(world: World) {
  const facts = await Promise.all(
    NAMES.map(async (name) => {
      const { status, summary_title: title, is_confidential: secret, assignee_id: assignee, related_person_ids: related, category, topic, priority } = await job(world[name]);
      const cards = cardsOf(world[name]).map(({ cardId, boardId, name: words, labelIds, memberIds, complete, archived }) => ({ cardId, boardId, words, labels: [...labelIds].sort(), members: [...memberIds].sort(), complete, archived }));
      return [name, { status, title, secret, assignee, related, category, topic, priority, cards: cards.sort((a, b) => (a.cardId < b.cardId ? -1 : 1)) }] as const;
    }),
  );
  return Object.fromEntries(facts) as Record<(typeof NAMES)[number], (typeof facts)[number][1]>;
}

describe('the cards are ahead: the jobs follow them', () => {
  it.each(['captured', 'forgotten', 'lost'] as const)('%s: every job is as it was, on the cards it had', async (how) => {
    const world = await live();
    const before = await picture(world);
    expect(before.renamed.title).toBe('ชื่อใหม่บน Trello');
    expect(before.labelled).toMatchObject({ category: 'documents_admin', topic: 'admin_hr', priority: 'urgent' });
    expect(before.moved).toMatchObject({ assignee: TWO, cards: [{ boardId: BOARD_1, archived: true }, { boardId: BOARD_2, archived: false }] });
    expect(before.home).toMatchObject({ assignee: ONE, cards: [{ boardId: BOARD_1, archived: false }, { boardId: BOARD_2, archived: true }] });
    expect(before.secret.cards).toMatchObject([{ words: expect.stringMatching(/^งานภายใน DEV-/) }]);

    const report = await putBack(how, 'jobs_follow_cards');
    expect(report.cards).toMatchObject({ lookFor: how !== 'captured', undecided: false });
    expect((await job(world.renamed)).summary_title).toBe('งาน renamed');
    const quiet = await told();
    await days();
    expect(await told()).toEqual(quiet);
    expect(trello.cards()).toHaveLength(NAMES.length + 2);
    expect((await all('requests')).size).toBe(NAMES.length);
    expect(await doc('integration_state/trello_relink')).toBeUndefined();

    const after = await picture(world);
    if (how === 'forgotten') {
      // Nobody knows who a job that changed was closed to: only GM see it, and its card says so too.
      const changed = NAMES.filter((name) => !['quiet', 'fresh'].includes(name));
      for (const name of changed) expect(after[name].secret, name).toBe(true);
      expect(after.quiet).toEqual(before.quiet);
      expect(after.fresh).toEqual(before.fresh);
      expect(Object.fromEntries(changed.map((name) => [name, [after[name].status, after[name].assignee]]))).toEqual(Object.fromEntries(changed.map((name) => [name, [before[name].status, before[name].assignee]])));
    } else {
      // The words of a job made confidential came back with the copy, and stay behind its flag.
      expect(after).toEqual(before);
    }
    // And work goes on: told once, on its own card.
    const said = comments(world.moved);
    await act(TWO, 'accept_request', world.moved);
    await tick();
    expect(comments(world.moved)).toBe(said + 1);
    expect((await link(world.moved)).cards[BOARD_2]).not.toHaveProperty('restored');
  });
});

describe('what a card cannot say', () => {
  it.each(['captured', 'lost'] as const)('%s: a second GM is related again, not the second owner; a deleted card leaves its job to a person', async (how) => {
    const [shared, deleted] = [await create('งานสองคน'), await create('งานที่การ์ดถูกลบ')];
    await tick();
    await takeCopy();
    await act(ONE, 'delegate_request', shared, { handler_id: TWO });
    await tick();
    expect(cardsOf(shared)).toHaveLength(2);
    const { cardId } = cardOf(deleted);
    trello.personDeletes(cardId);
    await harness.db.doc(`trello_links/${deleted}`).update({ [`cards.${BOARD_1}.touched`]: { deleted: { at: now } } });
    await harness.db.doc(`scheduled_work/trello_sync-${deleted}`).update({ state: 'scheduled', next_run_at: new Date(now), attempts: 0 });
    await tick();
    expect(await job(deleted)).toMatchObject({ status: 'cancelled' });
    await putBack(how, 'jobs_follow_cards');
    const quiet = await told();
    await days();
    expect(await told()).toEqual(quiet);
    expect(await job(shared)).toMatchObject({ status: 'queued', assignee_id: ONE, related_person_ids: [TWO] });
    expect((await job(shared)).handler_id).toBeUndefined();
    expect([cardOf(shared), cardOf(shared, BOARD_2)]).toMatchObject([{ archived: false, memberIds: ['member0001', 'member0002'] }, { archived: true }]);
    expect(await job(deleted)).toMatchObject({ status: 'queued' });
    expect((await link(deleted)).cards[BOARD_1]).toMatchObject({ state: 'lost' });
    expect(trello.cards()).toHaveLength(2);
  });
});

describe('nobody sees more than just before the restore', () => {
  it('made confidential, taken off, moved to a kind outsiders do not see, and the card had not been told: OSS’s word stays', async () => {
    const [secret, left, kind] = [await create('ความลับ secret'), await create('งาน left'), await create('งาน kind')];
    await act(ONE, 'add_related_persons', secret, { person_ids: [STAFF] });
    await act(ONE, 'add_related_persons', left, { person_ids: [STAFF] });
    await tick();
    await takeCopy();
    await act(ONE, 'mark_confidential', secret, { sensitivity_reason: 'contract', keep_related_person_ids: [] });
    await act(ONE, 'remove_related_person', left, { person_id: STAFF });
    await act(ONE, 'set_request_labels', kind, { category: 'documents_admin', topic: 'admin_hr', priority: 'normal' });
    // The system is closed before the worker gets to the cards.
    await putBack('captured', 'jobs_follow_cards');
    await days();
    expect(await job(secret)).toMatchObject({ is_confidential: true, summary_title: 'ความลับ secret', confidential_grant_ids: [] });
    expect(cardOf(secret)).toMatchObject({ name: expect.stringMatching(/^งานภายใน DEV-/), memberIds: ['member0001'] });
    expect(cardOf(secret).labelIds).toContain(lid('confidential', 'one'));
    expect((await job(left)).related_person_ids).toEqual([]);
    expect(cardOf(left).memberIds).toEqual(['member0001']);
    expect(await job(kind)).toMatchObject({ category: 'documents_admin', topic: 'admin_hr' });
    expect([...cardOf(kind).labelIds].sort()).toEqual([lid('admin_docs', 'one'), lid('admin_hr', 'one')].sort());
    expect(await doc(`viewer_jobs/${kind}`)).toBeUndefined();
  });

  it.each(['jobs_follow_cards', 'cards_follow_jobs'] as const)('the database is lost, %s: `ลับ` on a card is the only trace, and it counts, and so does being taken off one', async (rule) => {
    const [secret, left, untold] = [await create('ความลับ secret'), await create('งานที่เอาคนออก'), await create('งานธรรมดา')];
    for (const id of [secret, left, untold]) await act(ONE, 'add_related_persons', id, { person_ids: [STAFF] });
    await tick();
    await takeCopy();
    await act(ONE, 'mark_confidential', secret, { sensitivity_reason: 'contract', keep_related_person_ids: [] });
    await act(ONE, 'remove_related_person', left, { person_id: STAFF });
    await tick();
    expect(cardOf(secret)).toMatchObject({ name: expect.stringMatching(/^งานภายใน DEV-/), memberIds: ['member0001'] });
    await putBack('lost', rule);
    // The first ticks, before the site is opened (DEV-DEPLOY-RUNBOOK 9.3).
    await tick(3);
    expect(await job(secret)).toMatchObject({ is_confidential: true });
    await days();
    expect(await job(secret)).toMatchObject({ is_confidential: true, confidential_grant_ids: [] });
    expect(await doc(`viewer_jobs/${secret}`)).toBeUndefined();
    expect(cardOf(secret)).toMatchObject({ name: expect.stringMatching(/^งานภายใน DEV-/) });
    expect(cardOf(secret).labelIds).toContain(lid('confidential', 'one'));
    expect(cardOf(secret).memberIds).not.toContain('member0009');
    expect([(await job(left)).related_person_ids, cardOf(left).memberIds]).toEqual([[], ['member0001']]);
    expect(await job(untold)).toMatchObject({ is_confidential: false, related_person_ids: [STAFF] });
    expect(cardOf(untold).memberIds).toEqual(['member0001', 'member0009']);
  });

  it('a board and a member the Admin had put right stay so; the wrong person gets no job through the old one', async () => {
    const id = await create('งานหนึ่ง');
    await admin('set_person_trello_member', { person_id: OTHER });
    await admin('set_person_trello_member', { person_id: STAFF });
    // Bound to the wrong person in the copy.
    await admin('set_person_trello_member', { person_id: OTHER, trello_member_id: 'member0009' });
    await tick();
    await takeCopy();
    await admin('set_person_trello_member', { person_id: OTHER });
    await admin('set_person_trello_member', { person_id: STAFF, trello_member_id: 'member0009' });
    const labels = { ...map('one'), urgent: 'renewed00001' };
    await harness.db.doc(`trello_boards/${BOARD_1}`).update({ label_ids: labels });
    for (const how of ['captured', 'forgotten'] as const) {
      const report = await putBack(how, 'jobs_follow_cards');
      expect(report.cards.setUp, how).toBe(how === 'captured' ? 3 : 2);
      expect([(await doc(`people/${OTHER}`))?.trello_member_id, (await doc(`people/${STAFF}`))?.trello_member_id], how).toEqual([undefined, 'member0009']);
      // Without a capture the boards are the copy's: for the Admin to look at.
      expect(((await doc(`trello_boards/${BOARD_1}`))?.label_ids as Record<string, string>).urgent, how).toBe(how === 'captured' ? 'renewed00001' : lid('urgent', 'one'));
      if (how === 'captured') {
        await edit(id, { memberIds: ['member0001', 'member0009'], labelIds: [...cardOf(id).labelIds, 'renewed00001'] });
        await days();
        expect(await job(id)).toMatchObject({ related_person_ids: [STAFF], priority: 'urgent' });
        at(now + MINUTE_MS);
      }
    }
  });
});

describe('the restore was to undo something: the cards go back with their jobs', () => {
  it.each(['captured', 'forgotten'] as const)('%s: cancelled, renamed, moved and given away by mistake', async (how) => {
    const [first, named, given] = [await create('งานแรก'), await create('งานชื่อเดิม'), await create('งานของหนึ่ง')];
    await tick();
    await takeCopy();
    await act(ONE, 'cancel_request', first, { reason: 'กดผิด' });
    await edit(named, { name: 'ชื่อผิด', labelIds: [lid('employee_activity', 'one')] });
    await act(ONE, 'assign_request', given, { assignee_id: TWO });
    await tick();
    expect(await job(named)).toMatchObject({ summary_title: 'ชื่อผิด', category: 'employee_activities' });
    expect(cardOf(first).archived).toBe(true);
    expect(cardOf(given)).toMatchObject({ archived: true });
    await putBack(how, 'cards_follow_jobs');
    const quiet = await told();
    await days();
    expect(await told()).toEqual(quiet);
    expect(await job(first)).toMatchObject({ status: 'queued', summary_title: 'งานแรก' });
    expect(await job(named)).toMatchObject({ summary_title: 'งานชื่อเดิม', category: 'assets_facilities', topic: 'asset_cleaning' });
    expect(await job(given)).toMatchObject({ assignee_id: ONE, related_person_ids: [] });
    expect(cardOf(first)).toMatchObject({ archived: false });
    expect([...cardOf(named).labelIds].filter((label) => label !== lid('confidential', 'one')).sort()).toEqual([lid('asset_building', 'one'), lid('asset_cleaning', 'one')].sort());
    expect(trello.cards()).toHaveLength(4);
    expect((await all('requests')).size).toBe(3);
    if (how === 'captured') {
      expect(cardOf(named).name).toBe('งานชื่อเดิม');
      expect([cardOf(given).archived, cardOf(given, BOARD_2).archived]).toEqual([false, true]);
    } else {
      // Nobody knows who they were closed to: the cards say that they are confidential. Their words are left to a GM.
      for (const id of [first, named]) expect(cardOf(id).labelIds).toContain(lid('confidential', 'one'));
      // A confidential job gets no card on another board before a GM says so; the one it has stays.
      expect([cardOf(given).archived, cardOf(given, BOARD_2).archived, cardOf(given, BOARD_2).labelIds.includes(lid('confidential', 'two'))]).toEqual([true, false, true]);
    }
  });
});

describe('the database is lost: the cards are looked for before anything else', () => {
  it('a card whose job is gone comes in as a new one; a copied card is a job of its own; nothing moves before the search is over', async () => {
    const kept = await create('งานเดิม');
    await takeCopy();
    await tick();
    const lost = await create('งานที่หายไปกับฐานข้อมูล');
    const hidden = await create('ความลับที่หายไป', { sensitivity_subject: 'contract', board_id: BOARD_1 });
    await tick();
    const original = cardOf(kept);
    const copied = trello.personCreates({ boardId: BOARD_1, name: 'สำเนาของงานเดิม', description: original.description, labelIds: original.labelIds, memberIds: ['member0002'] });
    expect(cardOf(hidden).name).toMatch(/^งานภายใน DEV-/);
    const cards = trello.cards().length;

    const report = await putBack('lost', 'jobs_follow_cards');
    expect(report.cards).toMatchObject({ jobs: [], lookFor: true });
    // Trello does not answer: the search begins again with the next tick, and the rest goes on waiting.
    trello.fail(...Array.from({ length: 6 }, () => ({ kind: 'retryable' as const, code: 'TRELLO_UNAVAILABLE' })));
    const asked = trello.calls.length;
    await tick(6);
    expect(trello.calls).toHaveLength(asked + 6);
    expect(await doc('integration_state/trello_relink')).toBeDefined();
    expect(await doc(`scheduled_work/trello_sync-${kept}`)).toMatchObject({ state: 'scheduled', attempts: 0 });
    expect(trello.cards()).toHaveLength(cards);
    await days();
    await tick(4);
    expect(trello.cards()).toHaveLength(cards);
    expect((await link(kept)).cards[BOARD_1]).toMatchObject({ state: 'live', card_id: original.cardId });
    const requests = [...(await all('requests')).values()];
    expect(requests).toHaveLength(4);
    expect(requests.map((one) => one.summary_title)).toEqual(expect.arrayContaining(['งานเดิม', 'งานที่หายไปกับฐานข้อมูล', 'สำเนาของงานเดิม', expect.stringMatching(/^งานภายใน DEV-/)]));
    expect(requests.find((one) => String(one.summary_title).startsWith('งานภายใน'))).toMatchObject({ is_confidential: true });
    expect(await doc(`requests/${lost}`)).toBeUndefined();
    // Each card leads to its own job now.
    for (const card of trello.cards()) {
      const row = (await doc(`trello_cards/${card.cardId}`))!.request_id as string;
      expect(card.description.endsWith(`/requests/${row}`), card.name).toBe(true);
    }
    expect((await doc(`trello_cards/${copied.cardId}`))!.request_id).not.toBe(kept);
  });
  it('more cards than fit a page, and a board that cannot be read: all of it waits until that one is read or no longer used', async () => {
    const made = [await create('งานหนึ่ง'), await create('งานสอง')];
    await harness.db.doc('trello_boards/c1b2c3d4e5f6a7b8c9d0e1f2').set({ name: 'บอร์ดที่ปิดไปแล้ว', active: true, label_ids: {}, owner_person_ids: [] });
    await takeCopy();
    for (let card = 0; card < MAX_TRELLO_PAGE + 5; card += 1) trello.personCreates({ boardId: BOARD_1, name: 'การ์ดของทีม' });
    await tick();
    const before = trello.cards().map(({ cardId }) => cardId);
    await putBack('lost', 'jobs_follow_cards');
    // Nothing can be read at all (a token that is not good any more): that is not the same as nothing to be found.
    trello.fail(...Array.from({ length: 2 }, () => ({ kind: 'permanent' as const, code: 'TRELLO_UNAUTHORIZED' })));
    await tick();
    expect(await doc('scheduled_work/trello_reconcile-relink')).toMatchObject({ state: 'failed', last_error_code: 'TRELLO_BOARD_UNREAD' });
    expect((await link(made[0]!))?.cards).toBeUndefined();
    await tick(4);
    // The board that can be read is done; still no card is made or changed.
    expect(await doc('integration_state/trello_relink')).toBeDefined();
    expect(await doc(`scheduled_work/trello_sync-${made[0]!}`)).toMatchObject({ state: 'scheduled', attempts: 0 });
    await harness.db.doc('trello_boards/c1b2c3d4e5f6a7b8c9d0e1f2').update({ active: false });
    await days();
    expect(await doc('integration_state/trello_relink')).toBeUndefined();
    expect(trello.cards().map(({ cardId }) => cardId)).toEqual(before);
    for (const id of made) expect((await link(id)).cards[BOARD_1]).toMatchObject({ state: 'live', card_id: cardOf(id).cardId });
    expect(await doc('scheduled_work/trello_reconcile-relink')).toMatchObject({ state: 'done' });
  });
});

describe('which side is right has to be said', () => {
  it('a job that went back has a card: the check names it, the repair writes nothing until it is told', async () => {
    const id = await create('งานหนึ่ง');
    await create('งานสอง');
    await tick();
    await takeCopy();
    await act(ONE, 'accept_request', id);
    await tick();
    await captureBeforeRestore(deps());
    await copy!.putBack();
    const number = (await job(id)).request_number;
    expect((await restoreReport(deps(), { kind: 'captured' })).cards).toMatchObject({ jobs: [number], undecided: true });
    const [request, before] = [await job(id), await link(id)];
    await expect(repairAfterRestore(deps(), { kind: 'captured' })).rejects.toMatchObject({ code: 'CARDS_UNDECIDED' });
    expect([await job(id), await link(id)]).toEqual([request, before]);
    expect((await restoreReport(deps(), { kind: 'captured' }, 'cards_follow_jobs')).cards.undecided).toBe(false);
    expect((await repairAfterRestore(deps(), { kind: 'captured' }, 'cards_follow_jobs')).cards.jobs).toEqual([number]);
  });
  it('no job with a card went back: nothing to say', async () => {
    const id = await create('งานหนึ่ง');
    await tick();
    await takeCopy();
    await create('งานใหม่กว่า');
    await tick();
    const before = await link(id);
    const report = await putBack('captured');
    expect(report.cards).toMatchObject({ jobs: [], undecided: false, lookFor: false });
    expect(await link(id)).toEqual(before);
    await days();
    expect([trello.cards().length, (await all('requests')).size]).toEqual([2, 2]);
  });
  it('a repair that was cut off is done again, also with the other answer', async () => {
    const [first, second] = [await create('งานหนึ่ง'), await create('งานสอง')];
    await tick();
    await takeCopy();
    for (const id of [first, second]) await act(ONE, 'cancel_request', id, { reason: 'กดผิด' });
    await tick();
    await captureBeforeRestore(deps());
    await copy!.putBack();
    const cut = deps();
    let runs = 0;
    const store: RestoreDeps['store'] = { runTransaction: (work) => ((runs += 1) === 2 ? Promise.reject(new Error('cut off')) : cut.store.runTransaction(work)) };
    await expect(repairAfterRestore({ ...cut, store }, { kind: 'captured' }, 'jobs_follow_cards')).rejects.toMatchObject({ code: 'JOB_NOT_REPAIRED' });
    // Still not without an answer, although one of them has been put right.
    await expect(repairAfterRestore(deps(), { kind: 'captured' })).rejects.toMatchObject({ code: 'CARDS_UNDECIDED' });
    expect((await repairAfterRestore(deps(), { kind: 'captured' }, 'cards_follow_jobs')).cards.jobs).toHaveLength(2);
    await days();
    for (const id of [first, second]) expect([(await job(id)).status, cardOf(id).archived]).toEqual(['queued', false]);
  });
  it('without a capture, done twice: the last answer counts', async () => {
    const id = await create('งานหนึ่ง');
    await tick();
    await takeCopy();
    await act(ONE, 'cancel_request', id, { reason: 'กดผิด' });
    await tick();
    await putBack('lost', 'jobs_follow_cards');
    expect((await restoreReport(deps(), { kind: 'without_capture' }, 'jobs_follow_cards')).clean).toBe(true);
    await repairAfterRestore(deps(), { kind: 'without_capture' }, 'cards_follow_jobs');
    expect(await doc('integration_state/trello_relink')).toMatchObject({ rule: 'cards_follow_jobs' });
    await days();
    expect([(await job(id)).status, cardOf(id).archived]).toEqual(['queued', false]);
  });

  function script(args: readonly string[], answers: readonly string[] = []): Promise<{ code: number; output: string }> {
    return new Promise((resolve) => {
      const child = execFile(process.execPath, ['--import', 'tsx', 'scripts/restore.ts', ...args], { cwd: fileURLToPath(new URL('../../', import.meta.url)), env: process.env }, (error, stdout, stderr) => resolve({ code: error === null ? 0 : 1, output: `${stdout}${stderr}` }));
      child.stdin?.end(answers.map((answer) => `${answer}\n`).join(''));
    });
  }
  it('the script asks for it, and prints numbers and counts only', async () => {
    // The script goes by the real clock.
    at(Date.now() - 5 * 60 * MINUTE_MS);
    const id = await create('งานลับมาก');
    await tick();
    await takeCopy();
    await act(ONE, 'accept_request', id);
    const number = String((await job(id)).request_number);
    expect(await script(['before'])).toMatchObject({ code: 0 });
    await copy!.putBack();
    const [check, both, undecided] = await Promise.all([script(['check']), script(['check', '--jobs-follow-cards', '--cards-follow-jobs']), script(['repair'])]);
    expect(check).toMatchObject({ code: 0, output: expect.stringContaining(`Of these jobs a Trello card did not go back (1):\n  ${number}`) });
    expect(check.output).toContain('--jobs-follow-cards');
    expect(both).toMatchObject({ code: 1, output: expect.stringContaining('[USAGE]') });
    expect(undecided).toMatchObject({ code: 1, output: expect.stringContaining('[CARDS_UNDECIDED]') });
    const repair = await script(['repair', '--jobs-follow-cards']);
    expect(repair).toMatchObject({ code: 0, output: expect.stringContaining('Trello: the cards of 1 job(s)') });
    const again = await script(['check', '--without-capture'], ['']);
    expect(again).toMatchObject({ code: 0, output: expect.stringContaining('the worker looks for cards made since the copy') });
    expect(`${check.output}${undecided.output}${repair.output}${again.output}`).not.toMatch(/@|งาน|คุณ|บอร์ด/);
  });
});

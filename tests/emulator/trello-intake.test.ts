// Y04 — cards the team makes on Trello become jobs, and the night's round finds what no webhook told of, through the real
// API and worker on the emulators with the Trello in memory. Synthetic IDs, people and secret only.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { JobDetailView } from '@gm/contracts';
import { LABEL_MASTER } from '@gm/domain';
import { HOUR_MS, MINUTE_MS, instantOfObjectId } from '@gm/time';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected, trelloCardJobPath, trelloSignature } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { disabledAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runJob, type JobResult } from '../../apps/worker/src/scheduled-work';
import { runTick } from '../../apps/worker/src/tick';
import { fakeTrello, type FakeTrello } from '../../apps/worker/src/trello-fake';
import type { TrelloCard } from '../../apps/worker/src/trello';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const ONE = 'y04.one@tdfb.co';
const TWO = 'y04.two@tdfb.co';
const NO_BOARD = 'y04.three@tdfb.co';
const ADMIN = 'y04.admin@tdfb.co';
const STAFF = 'y04.staff@tdfb.co';
const PEOPLE: Readonly<Record<string, { readonly name: string; readonly role: string; readonly member?: string }>> = {
  [ONE]: { name: 'คุณหนึ่ง', role: 'gm_staff', member: 'member0001' },
  [TWO]: { name: 'คุณสอง', role: 'gm_staff', member: 'member0002' },
  [NO_BOARD]: { name: 'คุณสาม', role: 'gm_staff' },
  [ADMIN]: { name: 'คุณแอดมิน', role: 'gm_admin' },
  [STAFF]: { name: 'คุณพนักงาน', role: 'requester', member: 'member0009' },
};
const BOARD_1 = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const BOARD_2 = 'b1b2c3d4e5f6a7b8c9d0e1f2';
const LIST_1 = 'a1b2c3d4e5f6a7b8c9d0eeee';
const LIST_2 = 'b1b2c3d4e5f6a7b8c9d0eeee';
const lid = (code: string, prefix: string) => `${prefix}${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const map = (prefix: string) => Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code, prefix)]));

let harness: ApiHarness;
let logs: LogCapture;
let trello: FakeTrello;
const servers: Server[] = [];
let on = '';
let off = '';
const WEBHOOK = { secret: 'made-up-secret', callbackUrl: 'https://gm-dev.example.test/api/trello/webhook' };
const WEB = 'https://gm-dev.example.test';
let ids = 0;
let now = NOW;
const tokens = new Map<string, string>();
const at = (instant: number) => {
  now = instant;
  harness.setNow(instant);
};

async function serve(trelloSync: boolean): Promise<string> {
  const server = createServer(
    createApiHandler({
      api: harness.deps,
      commandStore: adminCommandStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS }),
      environment: 'dev',
      allowedOrigins: ['https://gm-dev.tdfb.co'],
      newRequestId: () => `req-y04-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => Promise.reject(new CommandRejected('CATALOG_NOT_READY', 'unused')) },
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory({ trelloSync }),
      taskQueue: { enqueue: async () => undefined },
      ...(trelloSync ? { trelloWebhook: WEBHOOK } : {}),
    }),
  );
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

interface Reply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}
async function call(who: string, method: 'GET' | 'POST', path: string, body?: unknown, base = on): Promise<Reply> {
  const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${tokens.get(who) ?? ''}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}
const command = (who: string, type: string, payload: Record<string, unknown>, base = on) => call(who, 'POST', '/api/commands', { command_id: randomUUID(), type, payload }, base);

const task = (over: Record<string, unknown> = {}) => ({ summary_title: 'ซ่อมแอร์ห้องประชุม', category: 'assets_facilities', topic: 'asset_cleaning', priority: 'urgent', sensitivity_subject: 'general', description: 'น้ำหยด', ...over });
async function create(over: Record<string, unknown> = {}, who = ONE, base = on): Promise<string> {
  const reply = await command(who, 'create_gm_task', task(over), base);
  expect(reply, JSON.stringify(reply.body)).toMatchObject({ status: 200 });
  return (reply.body.result as { request_id: string }).request_id;
}
/** A command on a job at its latest revision. */
async function act(who: string, type: string, id: string, payload: Record<string, unknown> = {}): Promise<void> {
  const revision = (await readDoc(harness.db, `requests/${id}`))?.revision;
  const reply = await command(who, type, { request_id: id, expected_revision: revision, ...payload });
  expect(reply, JSON.stringify(reply.body)).toMatchObject({ status: 200 });
}

function worker(): WorkerDeps {
  const store = adminWorkerStore(harness.db, { maxAttempts: TEST_MAX_ATTEMPTS });
  const directories = { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory({ trelloSync: true }) };
  return { store, adapter: disabledAdapter(), now: () => now, newLeaseId: () => randomUUID(), log: consoleWorkerLogger, jobHandlers: workerJobHandlers(directories, { store, client: trello.client, webBaseUrl: WEB, now: () => now, environment: 'dev' }) };
}
const jobPath = (id: string) => `scheduled_work/trello_sync-${id}`;
const sync = (id: string): Promise<JobResult> => runJob(worker(), `trello_sync-${id}`);
/** The next tries, each when it is due. */
async function retry(id: string): Promise<JobResult> {
  at(Number((await readDoc(harness.db, jobPath(id)))?.next_run_at));
  return sync(id);
}
const cardsOf = (id: string) => trello.cards().filter((card) => card.description.includes(`/requests/${id}`));
const cardOn = (id: string, board = BOARD_1) => cardsOf(id).find((card) => card.boardId === board);
const comments = (cardId: string | undefined) => trello.actions.filter((action) => action.kind === 'commented' && action.cardId === cardId).map((action) => ({ text: action.text ?? '', mentioned: action.mentioned }));
const link = (id: string) => readDoc(harness.db, `trello_links/${id}`);
const page = async (id: string, who = ONE, base = on) => (await call(who, 'GET', `/api/requests/${id}/page`, undefined, base)).body as unknown as JobDetailView;

beforeAll(async () => {
  logs = captureLogs();
  harness = apiHarness(NOW);
  await clearAuth();
  [on, off] = await Promise.all([serve(true), serve(false)]);
});
afterAll(async () => {
  logs?.stop();
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await harness?.close();
});
beforeEach(async () => {
  at(NOW);
  await clearFirestore();
  const { db } = harness;
  for (const [personId, { name, role, member }] of Object.entries(PEOPLE)) {
    const signedIn = await harness.signIn(personId);
    tokens.set(personId, signedIn.idToken);
    await db.doc(`access/${signedIn.uid}`).set({ person_id: personId, role, enabled: true });
    await db.doc(`people/${personId}`).set({ email: personId, name, role, active: true, ...(member === undefined ? {} : { trello_member_id: member }) });
  }
  await db.doc('settings/routing').set({ default_owner_by_type: {} });
  await db.doc('calendars/company').set({ timezone: 'Asia/Bangkok', open_weekdays: [1, 2, 3, 4, 5], holidays: [] });
  await db.doc(`trello_boards/${BOARD_1}`).set({ name: 'บอร์ดหนึ่ง', active: true, label_ids: map('one'), owner_person_ids: [ONE], inbox_list_id: LIST_1 });
  await db.doc(`trello_boards/${BOARD_2}`).set({ name: 'บอร์ดสอง', active: true, label_ids: map('two'), owner_person_ids: [TWO], inbox_list_id: LIST_2 });
  trello = fakeTrello({
    now: () => now,
    boards: [
      { boardId: BOARD_1, listIds: [LIST_1, 'list-doing'], labelIds: Object.values(map('one')), memberIds: ['member0001', 'member0002', 'member0009', 'nobody0001'] },
      { boardId: BOARD_2, listIds: [LIST_2], labelIds: Object.values(map('two')), memberIds: ['member0001', 'member0002', 'member0009'] },
    ],
  });
});



let actions = 0;
const said = (type: string, data: Record<string, unknown>, by = 'member0002') => JSON.stringify({ action: { id: `ac${String(++actions).padStart(22, '0')}`, type, date: new Date(now).toISOString(), idMemberCreator: by, data }, model: { id: BOARD_1 } });
async function webhook(body: string): Promise<unknown> {
  const response = await fetch(`${on}/api/trello/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-trello-webhook': trelloSignature(WEBHOOK, Buffer.from(body)) }, body });
  expect(response.status).toBe(200);
  return ((await response.json()) as { result: unknown }).result;
}
const of = (card: Pick<TrelloCard, 'cardId' | 'boardId'>) => ({ board: { id: card.boardId }, card: { id: card.cardId } });
const labels = (codes: readonly string[], prefix = 'one') => codes.map((code) => lid(code, prefix));
const CATEGORY = 'assets_facilities';
const categoryOf = (category: string) => LABEL_MASTER.find((label) => label.group === 'category' && label.category === category)!.code;
const CODES = [categoryOf(CATEGORY), 'asset_cleaning'];
const TWO_CATEGORIES = [categoryOf(CATEGORY), categoryOf('damage')];
/** A card the team makes on a board, with a category and a topic. */
const personCard = (over: Partial<TrelloCard> & { readonly codes?: readonly string[] } = {}): TrelloCard => {
  const { codes = CODES, ...rest } = over;
  const boardId = rest.boardId ?? BOARD_1;
  return trello.personCreates({ name: 'ล้างแอร์ชั้นสอง', description: 'สองเครื่อง', memberIds: ['member0002', 'member0009'], labelIds: labels(codes, boardId === BOARD_1 ? 'one' : 'two'), ...rest, boardId });
};
const newCardJob = (cardId: string): Promise<JobResult> => runJob(worker(), trelloCardJobPath(cardId).split('/')[1]!);
const requestOf = async (cardId: string) => (await readDoc(harness.db, `trello_cards/${cardId}`))?.request_id as string | undefined;
/** Trello says the card got its category, and the worker looks at it. */
async function labelled(card: TrelloCard, code = CODES[0]!): Promise<string> {
  expect(await webhook(said('addLabelToCard', { ...of(card), label: { id: lid(code, card.boardId === BOARD_1 ? 'one' : 'two') } }))).toBe('new_card');
  expect(await newCardJob(card.cardId)).toBe('done');
  return (await requestOf(card.cardId))!;
}
const record = async (id: string) => ({ ...(await readDoc(harness.db, `requests/${id}`)), ...(await readDoc(harness.db, `gm_request_details/${id}`)) }) as Record<string, unknown>;
const all = async (collection: string) => (await harness.db.collection(collection).get()).docs;
const count = async (collection: string) => (await all(collection)).length;
const jobsOf = async (kind: string, state = 'scheduled') => (await all('scheduled_work')).filter((doc) => doc.get('kind') === kind && doc.get('state') === state).map((doc) => doc.id);
const calls = (kind: string) => trello.calls.filter((one) => one === kind).length;
const NIGHT = Date.parse('2027-01-12T02:00:00+07:00');
/** The night's round to its end, then everything it left, as the ticks of the night would. */
async function night(date = '2027-01-12', at_ = Date.parse(`${date}T02:00:00+07:00`)): Promise<JobResult> {
  at(at_);
  const id = `trello_reconcile-${date}`;
  if ((await readDoc(harness.db, `scheduled_work/${id}`)) === undefined) await harness.db.doc(`scheduled_work/${id}`).set({ kind: 'trello_reconcile', state: 'scheduled', next_run_at: now, attempts: 0, created_at: now });
  let result = await runJob(worker(), id);
  for (let runs = 1; result === 'rescheduled'; runs += 1) {
    expect(runs).toBeLessThan(30);
    at(now + 15 * MINUTE_MS);
    result = await runJob(worker(), id);
  }
  return result;
}
async function settle(): Promise<void> {
  for (const kind of ['trello_card', 'trello_sync']) for (const id of await jobsOf(kind)) expect(await runJob(worker(), id), id).toBe('done');
}

describe('a card made on Trello becomes a job', () => {
  it('its category, topic, place and team; the first GM has it, the others are related; its time is the card’s (D-TP-10/19)', async () => {
    await harness.db.doc('locations/loc-fac17').set({ label: 'FAC17', active: true });
    const card = personCard({ codes: [...CODES, 'urgent', 'fac17', 'team_hr'] });
    at(NOW + 3 * HOUR_MS);
    const id = await labelled(card);
    expect(await record(id)).toMatchObject({ source: 'trello', type: 'gm_task', origin: 'gm_initiated', created_by_id: 'system', status: 'queued', revision: 1, summary_title: 'ล้างแอร์ชั้นสอง', description: 'สองเครื่อง', category: CATEGORY, topic: 'asset_cleaning', priority: 'urgent', location_id: 'loc-fac17', team_labels: ['HR'], assignee_id: TWO, related_person_ids: [STAFF], is_confidential: false });
    expect((await harness.db.doc(`requests/${id}`).get()).get('created_at').toMillis()).toBe(instantOfObjectId(card.cardId));
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ summary_title: 'ล้างแอร์ชั้นสอง', assignee_label: 'คุณสอง', viewer_disclosure: 'title' });
    expect(await count('viewer_jobs')).toBe(1);
    // Trello has told whoever was put on it.
    expect(await count('outbox')).toBe(0);
    // Its first sync only puts the way back under the text.
    expect(await sync(id)).toBe('done');
    const after = trello.cards()[0]!;
    expect(after).toEqual({ ...card, description: `สองเครื่อง\n\n---\nGM One Stop Service: ${WEB}/requests/${id}` });
    expect(await record(id)).toMatchObject({ revision: 1 });
    expect(comments(card.cardId)).toEqual([]);
    const view = await page(id);
    expect(view).toMatchObject({ created_by: 'สมาชิกบน Trello', created_at: instantOfObjectId(card.cardId) });
    expect(view.events).toEqual([expect.objectContaining({ kind: 'request_created', from_trello: true, to: 'คุณสอง' })]);
    expect(view.gm?.trello?.cards).toEqual([{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'on_board' }]);
    const related = await page(id, STAFF);
    expect(related).toMatchObject({ access: 'detail', created_by: 'ทีม GM' });
    expect(JSON.stringify(related)).not.toContain('Trello');
  });
  it('told twice, looked at by two workers at once, and by the night: one job', async () => {
    const card = personCard();
    await webhook(said('addLabelToCard', { ...of(card), label: { id: lid(CODES[0]!, 'one') } }));
    const twice = await Promise.all([newCardJob(card.cardId), newCardJob(card.cardId)]);
    expect(twice.sort()).toEqual(['done', 'skipped']);
    await harness.db.doc(trelloCardJobPath(card.cardId)).update({ state: 'scheduled' });
    expect(await newCardJob(card.cardId)).toBe('done');
    await settle();
    expect(await night()).toBe('done');
    expect(await jobsOf('trello_card')).toEqual([]);
    expect(await jobsOf('trello_sync')).toEqual([]);
    expect(await count('requests')).toBe(1);
    expect(await readDoc(harness.db, 'system_counters/request_sequence')).toEqual({ last_issued: 1 });
    expect(trello.cards()).toHaveLength(1);
  });
  it('without a category or a topic nothing of it is kept, also when it is told of; thrown away before OSS saw it: neither', async () => {
    const own = personCard({ codes: ['urgent', 'confidential'], name: 'นัดหมอฟัน' });
    for (const [type, data] of [['createCard', {}], ['updateCard', { old: { name: 'x' } }], ['addLabelToCard', { label: { id: lid('urgent', 'one') } }], ['addMemberToCard', { idMember: 'member0002' }], ['deleteCard', {}]] as const) {
      expect(await webhook(said(type, { ...of(own), ...data }))).toBe('ignored');
    }
    expect([await count('integration_inbox'), await count('scheduled_work')]).toEqual([0, 0]);
    const away = personCard({ archived: true });
    await webhook(said('addLabelToCard', { ...of(away), label: { id: lid(CODES[0]!, 'one') } }));
    expect(await newCardJob(away.cardId)).toBe('done');
    // A copy is looked at, as it comes with its labels; this one has none that count.
    expect(await webhook(said('copyCard', of(own)))).toBe('new_card');
    expect(await newCardJob(own.cardId)).toBe('done');
    expect(await night()).toBe('done');
    expect([await count('requests'), await count('trello_cards'), await count('trello_unclassified'), await count('trello_links')]).toEqual([0, 0, 0, 0]);
    expect(JSON.stringify((await all('scheduled_work')).map((doc) => doc.data()))).not.toContain('หมอฟัน');
  });
  it('a topic alone: its category is filled in, in OSS and on the card (D-TP-51)', async () => {
    const card = personCard({ codes: ['asset_cleaning'] });
    const id = await labelled(card, 'asset_cleaning');
    expect(await record(id)).toMatchObject({ category: CATEGORY, topic: 'asset_cleaning' });
    expect(await sync(id)).toBe('done');
    expect(trello.cards()[0]!.labelIds.toSorted()).toEqual(labels(CODES).toSorted());
  });
  it('a copy of a job’s card is a job of its own, and its line points to itself (D-TP-64)', async () => {
    const id = await create();
    await sync(id);
    const { cardId: _cardId, ...original } = cardOn(id)!;
    const copy = trello.personCreates({ ...original, name: 'ซ่อมแอร์อีกห้อง' });
    expect(await webhook(said('copyCard', of(copy)))).toBe('new_card');
    expect(await newCardJob(copy.cardId)).toBe('done');
    const second = (await requestOf(copy.cardId))!;
    expect(second).not.toBe(id);
    expect(await sync(second)).toBe('done');
    expect(trello.cards().map(({ description }) => /requests\/(\S+)/.exec(description)?.[1])).toEqual([id, second]);
    expect(await record(second)).toMatchObject({ summary_title: 'ซ่อมแอร์อีกห้อง', description: 'น้ำหยด' });
  });
  it('nobody of the team on it: nobody has it; members OSS does not know are counted for the GM', async () => {
    const id = await labelled(personCard({ memberIds: ['nobody0001', 'member0009'] }));
    expect(await sync(id)).toBe('done');
    expect((await record(id)).assignee_id).toBeUndefined();
    expect((await page(id)).gm?.trello?.cards).toEqual([expect.objectContaining({ state: 'on_board', unknown_members: 1 })]);
    // The board the team made it on is where it stays once somebody has it.
    await act(ONE, 'accept_request', id);
    expect(await sync(id)).toBe('done');
    expect(trello.cards()).toHaveLength(1);
    expect(trello.cards()[0]!.memberIds).toContain('member0001');
  });
  it('changed while OSS looked at it: nothing is lost', async () => {
    const card = personCard();
    const id = await labelled(card);
    trello.personEdits(card.cardId, { name: 'ล้างแอร์ทั้งชั้น', labelIds: labels([...CODES, 'on_hold']) });
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ summary_title: 'ล้างแอร์ทั้งชั้น', status: 'on_hold' });
  });
  it('`Hold`, a closed place, done: each by the rules there are', async () => {
    const held = await labelled(personCard({ codes: [...CODES, 'on_hold', 'fac17'] }));
    expect(await sync(held)).toBe('done');
    expect(await record(held)).toMatchObject({ status: 'on_hold' });
    expect((await record(held)).location_id).toBeUndefined();
    expect((await page(held)).gm?.trello?.cards[0]).toMatchObject({ waiting: [{ field: 'location', code: 'LOCATION_UNAVAILABLE' }] });
    // Made and finished before the worker came round.
    await harness.db.doc(`trello_boards/${BOARD_1}`).update({ sync_since: new Date(NOW - HOUR_MS) });
    for (const archived of [false, true]) {
      const done = await labelled(personCard({ complete: true, archived }));
      expect(await sync(done)).toBe('done');
      expect(await record(done)).toMatchObject({ status: 'completed', closure_kind: 'gm_closed', assignee_id: TWO });
      expect(cardsOf(done)[0]).toMatchObject({ complete: true, archived });
    }
  });
  it('Trello does not answer: tried again; a board OSS does not use, or one switched off: nothing', async () => {
    const card = personCard();
    await webhook(said('addLabelToCard', { ...of(card), label: { id: lid(CODES[0]!, 'one') } }));
    trello.fail({ kind: 'retryable', code: 'TRELLO_NOT_REACHED' });
    expect(await newCardJob(card.cardId)).toBe('retry');
    await harness.db.doc(`trello_boards/${BOARD_1}`).update({ active: false });
    at(now + HOUR_MS);
    expect(await newCardJob(card.cardId)).toBe('done');
    expect(await webhook(said('copyCard', of(card)))).toBe('ignored');
    expect(await webhook(said('copyCard', { ...of(card), board: { id: 'c1b2c3d4e5f6a7b8c9d0e1f2' } }))).toBe('ignored');
    expect(await night()).toBe('done');
    expect(await count('requests')).toBe(0);
  });
});

describe('`ลับ` on a new card (D-TP-29, FU-79)', () => {
  it('the GM team alone reads it; whoever else is on it is related and waits for a GM’s word', async () => {
    const id = await labelled(personCard({ codes: [...CODES, 'confidential'] }));
    expect(await record(id)).toMatchObject({ is_confidential: true, sensitivity_reason: 'other', sensitivity_note: 'ติดลับจาก Trello', related_person_ids: [STAFF], summary_title: 'ล้างแอร์ชั้นสอง' });
    expect((await record(id)).confidential_grant_ids ?? []).toEqual([]);
    expect((await call(STAFF, 'GET', `/api/requests/${id}/page`)).status).toBe(404);
    expect([await count('request_summaries'), await count('viewer_jobs')]).toEqual([0, 0]);
    expect(await readDoc(harness.db, 'board_counters/public')).toMatchObject({ internal_board_count: 1 });
    expect(JSON.stringify(await link(id))).not.toMatch(/ล้างแอร์|สองเครื่อง/);
    expect(await sync(id)).toBe('done');
    // The words the team gave its own card stay there (Q-TP-18).
    expect(trello.cards()[0]).toMatchObject({ name: 'ล้างแอร์ชั้นสอง', labelIds: labels([...CODES, 'confidential']) });
    const { body } = await call(ADMIN, 'GET', '/api/admin/trello');
    expect(body.pending_grants).toEqual([expect.objectContaining({ request_id: id, people: [{ person_id: STAFF, name: 'คุณพนักงาน' }] })]);
  });
});

describe('labels nobody can read: “ยังไม่ระบุประเภท”', () => {
  const listed = async () => (await call(ADMIN, 'GET', '/api/admin/trello')).body.unclassified;
  const relabel = (card: TrelloCard, codes: readonly string[]) => trello.personEdits(card.cardId, { labelIds: labels(codes) });
  it('waits for the team with its reasons, is no job, and becomes one once it is put right', async () => {
    const card = personCard({ codes: TWO_CATEGORIES });
    const secret = personCard({ codes: [...TWO_CATEGORIES, 'confidential'], name: 'เรื่องที่ไม่ควรเห็น' });
    for (const one of [card, secret]) expect(await labelled(one)).toBeUndefined();
    expect(await listed()).toEqual([
      { card_id: card.cardId, board_name: 'บอร์ดหนึ่ง', title: 'ล้างแอร์ชั้นสอง', is_confidential: false, problems: ['MULTIPLE_CATEGORIES'], found_at: NOW },
      { card_id: secret.cardId, board_name: 'บอร์ดหนึ่ง', is_confidential: true, problems: ['MULTIPLE_CATEGORIES'], found_at: NOW },
    ]);
    expect(JSON.stringify(await all('trello_unclassified'))).not.toContain('ไม่ควรเห็น');
    expect(await count('requests')).toBe(0);
    relabel(card, CODES);
    expect(await webhook(said('removeLabelFromCard', { ...of(card), label: { id: lid(TWO_CATEGORIES[1]!, 'one') } }))).toBe('new_card');
    expect(await newCardJob(card.cardId)).toBe('done');
    expect(await requestOf(card.cardId)).toBeDefined();
    expect(await listed()).toHaveLength(1);
  });
  it('leaves the list when its labels, or the card, are gone; also when only the night finds out', async () => {
    const [one, two, three] = [personCard({ codes: TWO_CATEGORIES }), personCard({ codes: TWO_CATEGORIES }), personCard({ codes: TWO_CATEGORIES })];
    for (const card of [one, two, three]) await labelled(card);
    trello.personDeletes(one.cardId);
    expect(await webhook(said('deleteCard', of(one)))).toBe('new_card');
    expect(await newCardJob(one.cardId)).toBe('done');
    expect(await listed()).toHaveLength(2);
    relabel(two, []);
    trello.personDeletes(three.cardId);
    expect(await night()).toBe('done');
    await settle();
    expect(await listed()).toEqual([]);
  });
});

describe('the night’s round (D-TP-14)', () => {
  it('starts from the tick there is, once a day, at two in the morning', async () => {
    const card = personCard();
    at(Date.parse('2027-01-12T00:05:00+07:00'));
    await runTick(worker());
    expect(await readDoc(harness.db, 'scheduled_work/trello_reconcile-2027-01-12')).toMatchObject({ state: 'scheduled', next_run_at: NIGHT });
    expect(calls('listCards')).toBe(0);
    for (let tick = 0; tick < 10; tick += 1) {
      at(NIGHT + tick * 15 * MINUTE_MS);
      await runTick(worker());
    }
    expect(await readDoc(harness.db, 'scheduled_work/trello_reconcile-2027-01-12')).toMatchObject({ state: 'done' });
    expect(await jobsOf('trello_reconcile', 'done')).toHaveLength(1);
    const id = (await requestOf(card.cardId))!;
    expect(cardsOf(id)).toHaveLength(1);
    expect(calls('listCards')).toBe(2);
    expect(await count('requests')).toBe(1);
  });
  it('the first one: what is open comes in without a word, what was finished stays history; run again nothing is made twice (D-TP-25)', async () => {
    const open = personCard();
    const repair = personCard({ codes: [CODES[0]!, 'asset_maintenance'] });
    const other = personCard({ boardId: BOARD_2 });
    for (const old of [{ complete: true }, { complete: true, archived: true }, { archived: true }, { codes: [] }]) personCard(old);
    for (const date of ['2027-01-12', '2027-01-13']) {
      expect(await night(date)).toBe('done');
      await settle();
      expect((await all('trello_cards')).map((doc) => doc.id).sort()).toEqual([open, repair, other].map(({ cardId }) => cardId).sort());
      expect(await count('requests')).toBe(3);
    }
    expect(trello.cards()).toHaveLength(7);
    expect([await count('outbox'), calls('createCard'), calls('addComment')]).toEqual([0, 0, 0]);
    // The team’s own new repair later is asked for the technician’s details as ever (D-TP-51).
    const later = await labelled(personCard({ codes: [CODES[0]!, 'asset_maintenance'] }));
    expect(await sync(later)).toBe('done');
    expect(calls('addComment')).toBe(1);
  });
  it('finds every change no webhook told of; nobody is named for it', async () => {
    const ids: string[] = [];
    for (let n = 0; n < 5; n += 1) ids.push(await create());
    for (const id of ids) expect(await sync(id)).toBe('done');
    const [words, done, same, gone, away] = ids as [string, string, string, string, string];
    await act(ONE, 'accept_request', done);
    await settle();
    trello.personEdits(cardOn(words)!.cardId, { name: 'ชื่อใหม่' });
    trello.personEdits(cardOn(done)!.cardId, { complete: true });
    trello.personDeletes(cardOn(gone)!.cardId);
    trello.personEdits(cardOn(away)!.cardId, { boardId: BOARD_2, labelIds: [] });
    expect(await night()).toBe('done');
    expect((await jobsOf('trello_sync')).sort()).toEqual([words, done, gone, away].map((id) => `trello_sync-${id}`).sort());
    await settle();
    expect(await record(words)).toMatchObject({ summary_title: 'ชื่อใหม่' });
    expect((await page(words)).events.find(({ kind }) => kind === 'words_changed')).toMatchObject({ from_trello: true });
    expect((await page(words)).events.find(({ kind }) => kind === 'words_changed')?.by).toBeUndefined();
    expect(await record(done)).toMatchObject({ status: 'completed' });
    expect(await record(same)).toMatchObject({ revision: 1 });
    // Not to be found is not deleted: the job stays, and people decide.
    expect(await record(gone)).toMatchObject({ status: 'queued' });
    expect(await link(gone)).toMatchObject({ cards: { [BOARD_1]: { state: 'lost' } } });
    expect(await link(away)).toMatchObject({ cards: { [BOARD_2]: { state: 'live' } } });
    // FU-92: somebody taken off a card, unheard, although nobody else on that page of the board is them.
    await act(ONE, 'add_related_persons', same, { person_ids: [STAFF] });
    await settle();
    expect(cardOn(same)!.memberIds).toEqual(['member0001', 'member0009']);
    trello.personEdits(cardOn(same)!.cardId, { memberIds: ['member0001'] });
    // A finished job’s card opened again, unheard.
    trello.personEdits(cardOn(done)!.cardId, { complete: false });
    expect(await night('2027-01-13')).toBe('done');
    await settle();
    expect(await record(done)).toMatchObject({ status: 'in_progress' });
    expect(await record(same)).toMatchObject({ related_person_ids: [] });
  });
  it('gives a card to jobs that should have one, and tries again what gave up', async () => {
    const before = await create({}, ONE, off);
    const { inbox_list_id: _inbox, ...noInbox } = (await harness.db.doc(`trello_boards/${BOARD_2}`).get()).data()!;
    await harness.db.doc(`trello_boards/${BOARD_2}`).set(noInbox);
    const unready = await create({}, TWO);
    expect(await sync(unready)).toBe('done');
    const down = await create();
    const [failure] = [{ kind: 'permanent', code: 'TRELLO_LABEL_INVALID' } as const];
    trello.fail(failure, failure);
    expect(await sync(down)).toBe('failed');
    expect(trello.cards()).toEqual([]);
    await harness.db.doc(`trello_boards/${BOARD_2}`).update({ inbox_list_id: LIST_2 });
    expect(await night()).toBe('done');
    await settle();
    expect([before, unready, down].map((id) => cardsOf(id).length)).toEqual([1, 1, 1]);
    const made = calls('createCard');
    expect(await night('2027-01-13')).toBe('done');
    await settle();
    expect(calls('createCard')).toBe(made);
  });
  it('goes on from where it stopped, page after page; an answer that does not come costs one step', async () => {
    for (let n = 0; n < 230; n += 1) personCard(n % 40 === 0 ? {} : { codes: [] });
    personCard({ boardId: BOARD_2 });
    trello.fail({ kind: 'retryable', code: 'TRELLO_NOT_REACHED' });
    expect(await night()).toBe('retry');
    expect(await readDoc(harness.db, 'scheduled_work/trello_reconcile-2027-01-12')).toMatchObject({ last_error_code: 'TRELLO_NOT_REACHED', progress: { phase: 'cards' } });
    expect(await night('2027-01-12', NIGHT + HOUR_MS)).toBe('done');
    expect(calls('listCards')).toBe(5);
    expect(await jobsOf('trello_card')).toHaveLength(7);
  });
  it('a board Trello does not let OSS read: the others go on, no job is touched, and the Admin sees it; found again later', async () => {
    const id = await create();
    await sync(id);
    const other = personCard({ boardId: BOARD_2 });
    const { client } = trello;
    trello = { ...trello, client: { ...client, listCards: (boardId, page_) => (boardId === BOARD_1 ? Promise.resolve({ ok: false, kind: 'not_found', code: 'TRELLO_NOT_FOUND' }) : client.listCards(boardId, page_)), getCard: (cardId) => (cardId === cardOn(id)!.cardId ? Promise.resolve({ ok: false, kind: 'not_found', code: 'TRELLO_NOT_FOUND' }) : client.getCard(cardId)) } };
    expect(await night()).toBe('failed');
    expect(await readDoc(harness.db, 'scheduled_work/trello_reconcile-2027-01-12')).toMatchObject({ last_error_code: 'TRELLO_BOARD_UNREAD' });
    await settle();
    expect(await requestOf(other.cardId)).toBeDefined();
    expect(await record(id)).toMatchObject({ status: 'queued' });
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'lost' } } });
    trello = { ...trello, client };
    trello.personEdits(cardOn(id)!.cardId, { name: 'ระหว่างนั้น' });
    expect(await night('2027-01-13')).toBe('done');
    await settle();
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'live' } } });
    expect(await record(id)).toMatchObject({ summary_title: 'ระหว่างนั้น' });
  });
  it('leaves alone a card OSS may be making right now', async () => {
    const id = await create();
    trello.fail({ kind: 'unknown', code: 'TRELLO_NO_ANSWER', done: true });
    expect(await sync(id)).toBe('retry');
    const [card] = trello.cards();
    await webhook(said('copyCard', of(card!)));
    expect(await newCardJob(card!.cardId)).toBe('retry');
    expect(await retry(id)).toBe('done');
    at(now + HOUR_MS);
    expect(await newCardJob(card!.cardId)).toBe('done');
    expect([await count('requests'), trello.cards().length]).toEqual([1, 1]);
  });
});

describe('a job’s card goes away', () => {
  it('moved to another board of the team: the job goes along, with its labels put right there; the owner stays (D-TP-30)', async () => {
    const id = await create();
    await sync(id);
    const card = cardOn(id)!;
    trello.personEdits(card.cardId, { boardId: BOARD_2, listId: LIST_2, labelIds: [lid('urgent', 'two')], name: 'ชื่อที่แก้ไปด้วย' });
    await webhook(said('moveCardToBoard', { board: { id: BOARD_2 }, card: { id: card.cardId } }));
    expect(await sync(id)).toBe('done');
    const [moved] = trello.cards();
    expect(trello.cards()).toHaveLength(1);
    expect(moved).toMatchObject({ boardId: BOARD_2, archived: false });
    expect(moved!.labelIds.toSorted()).toEqual(labels([...CODES, 'urgent'], 'two').toSorted());
    expect(await record(id)).toMatchObject({ assignee_id: ONE, summary_title: 'ชื่อที่แก้ไปด้วย', category: CATEGORY, topic: 'asset_cleaning', status: 'queued' });
    expect((await page(id)).gm?.trello?.cards).toEqual([{ board_id: BOARD_2, board_name: 'บอร์ดสอง', state: 'on_board' }]);
    // From then on like any other card.
    trello.personEdits(card.cardId, { complete: true });
    expect(await webhook(said('updateCard', { board: { id: BOARD_2 }, card: { id: card.cardId }, old: { dueComplete: false } }))).toBe('marked');
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ status: 'completed' });
  });
  it('moved and made secret on the way: that counts first', async () => {
    const id = await create();
    await sync(id);
    trello.personEdits(cardOn(id)!.cardId, { boardId: BOARD_2, labelIds: labels([...CODES, 'confidential'], 'two') });
    await webhook(said('moveCardToBoard', { board: { id: BOARD_2 }, card: { id: cardOn(id, BOARD_2)!.cardId } }));
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ is_confidential: true });
  });
  it('moved out of the team’s boards, or onto the second owner’s: noted, never made again by itself; a GM may ask for a new one', async () => {
    const id = await create({ handler_id: TWO });
    await sync(id);
    const [first, second] = [cardOn(id)!, cardOn(id, BOARD_2)!];
    trello.personEdits(first.cardId, { boardId: BOARD_2 });
    await webhook(said('moveCardToBoard', { board: { id: BOARD_2 }, card: { id: first.cardId } }));
    expect(await sync(id)).toBe('done');
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'lost' }, [BOARD_2]: { state: 'live', card_id: second.cardId } } });
    expect(await night()).toBe('done');
    expect(await jobsOf('trello_sync')).toEqual([]);
    expect(await command(STAFF, 'allow_card_board', { request_id: id, board_id: BOARD_1 })).toMatchObject({ status: 403 });
    expect(await command(ONE, 'allow_card_board', { request_id: id, board_id: BOARD_1 })).toMatchObject({ status: 200 });
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id).filter((card) => card.boardId === BOARD_1)).toHaveLength(1);
    // Asked for twice: still one.
    expect(await command(ONE, 'allow_card_board', { request_id: id, board_id: BOARD_1 })).toMatchObject({ status: 200 });
    await settle();
    expect(cardsOf(id).filter((card) => card.boardId === BOARD_1)).toHaveLength(1);
    // The card it replaced is still that job’s, wherever it is: no job of its own.
    expect(await night('2027-01-13')).toBe('done');
    await settle();
    expect(await count('requests')).toBe(1);
  });
  it('deleted by somebody: the job is cancelled, says by whom, and can be opened again with a new card (Trello-Pivot §3)', async () => {
    const id = await create({ handler_id: TWO });
    await sync(id);
    const card = cardOn(id)!;
    trello.personDeletes(card.cardId);
    expect(await webhook(said('deleteCard', of(card)))).toBe('marked');
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ status: 'cancelled' });
    expect((await page(id)).events.find(({ kind }) => kind === 'cancelled')).toMatchObject({ by: 'คุณสอง', from_trello: true, text: 'ลบการ์ดใน Trello' });
    // The second owner’s card goes with it, but only into the archive.
    expect(cardOn(id, BOARD_2)).toMatchObject({ archived: true });
    await act(ONE, 'reopen_request', id, { reason: 'ลบผิดใบ' });
    expect(await sync(id)).toBe('done');
    expect(cardOn(id)).toBeUndefined();
    expect((await page(id)).gm?.trello?.cards).toContainEqual({ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'lost' });
    expect(await command(ONE, 'allow_card_board', { request_id: id, board_id: BOARD_1 })).toMatchObject({ status: 200 });
    expect(await sync(id)).toBe('done');
    expect(cardOn(id)).toMatchObject({ archived: false });
  });
  it('the second owner’s deleted: only their card is gone', async () => {
    const id = await create({ handler_id: TWO });
    await sync(id);
    const card = cardOn(id, BOARD_2)!;
    trello.personDeletes(card.cardId);
    await webhook(said('deleteCard', of(card)));
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ status: 'queued', handler_id: TWO });
    expect(cardOn(id)).toMatchObject({ archived: false });
  });
});

it('no name, e-mail, title or Trello ID reaches the log', () => {
  const lines = logs.lines.join('\n');
  expect(lines).toContain('trello.webhook');
  expect(lines).toContain('trello_card-');
  expect(lines).not.toMatch(/[0-9a-f]{8}0{8,}/);
  expect(lines).not.toMatch(/ล้างแอร์|คุณหนึ่ง|y04\.one@|member0001|made-up|a1b2c3d4e5f6a7b8c9d0e1f2/);
});

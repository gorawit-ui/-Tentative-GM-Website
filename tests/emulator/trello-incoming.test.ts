// Y03 — Trello → OSS through the real API and worker on the emulators, with the Trello in memory: the signed webhook,
// what each change on a card does to its job (D-TP-28/29), who is written as having done it, that nothing goes
// round in circles, and what stays for people to settle. Synthetic IDs, people and secret only.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { JobDetailView } from '@gm/contracts';
import { LABEL_MASTER } from '@gm/domain';
import { HOUR_MS } from '@gm/time';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected, trelloSignature } from '../../apps/api/src/commands/index';
import { adminCommandStore } from '../../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../../apps/api/src/firestore/directories';
import { createApiHandler } from '../../apps/api/src/http/app';
import { disabledAdapter } from '../../apps/worker/src/adapters';
import type { WorkerDeps } from '../../apps/worker/src/deps';
import { adminWorkerStore } from '../../apps/worker/src/firestore-store';
import { workerJobHandlers } from '../../apps/worker/src/jobs/index';
import { consoleWorkerLogger } from '../../apps/worker/src/log';
import { runJob, type JobResult } from '../../apps/worker/src/scheduled-work';
import { fakeTrello, type FakeTrello } from '../../apps/worker/src/trello-fake';
import type { TrelloCard } from '../../apps/worker/src/trello';
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const ONE = 'y03.one@tdfb.co';
const TWO = 'y03.two@tdfb.co';
const NO_BOARD = 'y03.three@tdfb.co';
const ADMIN = 'y03.admin@tdfb.co';
const STAFF = 'y03.staff@tdfb.co';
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
      newRequestId: () => `req-y03-${String(++ids).padStart(4, '0')}`,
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
const admin = (type: string, payload: Record<string, unknown>) => call(ADMIN, 'POST', '/api/admin/commands', { command_id: randomUUID(), type, payload });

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
  return { store, adapter: disabledAdapter(), now: () => now, newLeaseId: () => randomUUID(), log: consoleWorkerLogger, jobHandlers: workerJobHandlers(directories, { store, client: trello.client, webBaseUrl: 'https://gm-dev.example.test', now: () => now, environment: 'dev' }) };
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
interface Told {
  readonly type: string;
  readonly data: Record<string, unknown>;
  readonly by?: string | undefined;
  readonly id?: string;
  readonly date?: number;
}
const said = ({ type, data, by, id, date = now }: Told) => JSON.stringify({ action: { id: id ?? `ac${String(++actions).padStart(22, '0')}`, type, date: new Date(date).toISOString(), ...(by === undefined ? {} : { idMemberCreator: by }), data }, model: { id: BOARD_1 } });
/** Trello calls: signed over the body and the address. */
async function webhook(body: string, signature: string | undefined = trelloSignature(WEBHOOK, Buffer.from(body)), base = on): Promise<Reply> {
  const response = await fetch(`${base}/api/trello/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...(signature === undefined ? {} : { 'x-trello-webhook': signature }) }, body });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}
const OLD: Readonly<Record<string, string>> = { name: 'name', description: 'desc', complete: 'dueComplete', archived: 'closed' };
/** Somebody changes a card on the board, and Trello tells of each thing. */
async function person(card: TrelloCard, change: Partial<Omit<TrelloCard, 'cardId'>>, by: string | undefined = 'member0002'): Promise<void> {
  const before = trello.cards().find(({ cardId }) => cardId === card.cardId)!;
  trello.personEdits(card.cardId, change);
  const data = { board: { id: before.boardId }, card: { id: card.cardId } };
  const told: Told[] = Object.keys(change).flatMap((key) => (OLD[key] === undefined ? [] : [{ type: 'updateCard', data: { ...data, old: { [OLD[key]]: before[key as 'name'] } } }]));
  const diff = (key: 'labelIds' | 'memberIds', add: string, remove: string, of: (id: string) => object) => {
    const after = change[key] ?? before[key];
    for (const id of after.filter((one) => !before[key].includes(one))) told.push({ type: add, data: { ...data, ...of(id) } });
    for (const id of before[key].filter((one) => !after.includes(one))) told.push({ type: remove, data: { ...data, ...of(id) } });
  };
  diff('labelIds', 'addLabelToCard', 'removeLabelFromCard', (id) => ({ label: { id } }));
  diff('memberIds', 'addMemberToCard', 'removeMemberFromCard', (id) => ({ idMember: id }));
  for (const one of told) expect(await webhook(said({ ...one, by }))).toMatchObject({ status: 200 });
}
const record = async (id: string) => ({ ...(await readDoc(harness.db, `requests/${id}`)), ...(await readDoc(harness.db, `gm_request_details/${id}`)) }) as Record<string, unknown>;
const history = async (id: string, kind = 'history') => (await harness.db.collection(`requests/${id}/${kind}`).get()).docs.map((doc) => doc.data());
const without = (card: TrelloCard, ...codes: string[]) => card.labelIds.filter((one) => !codes.map((code) => lid(code, 'one')).includes(one));
/** A job with its card, everything told. */
async function made(over: Record<string, unknown> = {}, who = ONE): Promise<{ readonly id: string; readonly card: TrelloCard }> {
  const id = await create(over, who);
  expect(await sync(id)).toBe('done');
  return { id, card: cardOn(id)! };
}
const calls = (kind: string) => trello.calls.filter((one) => one === kind).length;

describe('the webhook', () => {
  it('answers Trello’s first look, takes only what Trello signed, and is not there while Trello is off', async () => {
    const url = (base: string) => `${base}/api/trello/webhook`;
    expect((await fetch(url(on), { method: 'HEAD' })).status).toBe(200);
    expect((await fetch(url(off), { method: 'HEAD' })).status).toBe(404);
    expect((await fetch(url(on))).status).toBe(405);
    const { id, card } = await made();
    const body = said({ type: 'updateCard', by: 'member0002', data: { board: { id: BOARD_1 }, card: { id: card.cardId }, old: { name: 'x' } } });
    const right = trelloSignature(WEBHOOK, Buffer.from(body));
    for (const wrong of ['', 'x', right.slice(1), trelloSignature({ ...WEBHOOK, secret: 'other' }, Buffer.from(body)), trelloSignature({ ...WEBHOOK, callbackUrl: `${WEBHOOK.callbackUrl}/` }, Buffer.from(body)), trelloSignature(WEBHOOK, Buffer.from(`${body} `))]) {
      expect(await webhook(body, wrong)).toEqual({ status: 401, body: { error: 'SIGNATURE_INVALID' } });
    }
    expect(await sync(id)).toBe('skipped');
    expect(await webhook(body, right, off)).toMatchObject({ status: 404 });
    expect(await webhook('no json')).toMatchObject({ status: 400 });
    expect(await webhook(body)).toEqual({ status: 200, body: { result: 'marked' } });
    expect(await webhook(`{"x":"${'y'.repeat(600_000)}"}`)).toMatchObject({ status: 413 });
  });
  it('an action counts once, and only IDs of it are kept', async () => {
    const { id, card } = await made();
    const body = said({ type: 'updateCard', by: 'member0002', data: { board: { id: BOARD_1, name: 'ลับ' }, card: { id: card.cardId, name: 'ชื่อในข้อความ' }, old: { name: 'x' } } });
    expect((await webhook(body)).body).toEqual({ result: 'marked' });
    expect(await sync(id)).toBe('done');
    expect((await webhook(body)).body).toEqual({ result: 'repeated' });
    expect(await sync(id)).toBe('skipped');
    const inbox = (await harness.db.collection('integration_inbox').get()).docs.map((doc) => doc.data());
    expect(inbox).toEqual([{ provider: 'trello', action_id: expect.stringMatching(/^ac0+/), created_at: expect.anything(), expire_at: expect.anything() }]);
  });
  it('a card OSS does not know, comments, lists, due dates, other labels: nothing is stored', async () => {
    const { id, card } = await made();
    const data = { board: { id: BOARD_1 }, card: { id: card.cardId } };
    for (const one of [
      { type: 'commentCard', data: { ...data, text: 'ครับ' } },
      { type: 'updateCard', data: { ...data, old: { idList: 'x' } } },
      { type: 'updateCard', data: { ...data, old: { due: null } } },
      { type: 'addLabelToCard', data: { ...data, label: { id: 'teamlabel1' } } },
      { type: 'updateCard', data: { board: { id: BOARD_1 }, card: { id: 'c1b2c3d4e5f6a7b8c9d0e1f2' }, old: { name: 'x' } } },
      { type: 'createCard', data },
      { type: 'updateLabel', data: { board: { id: BOARD_1 }, label: { id: 'teamlabel1' }, old: { name: 'x' } } },
    ]) expect((await webhook(said(one))).body).toEqual({ result: 'ignored' });
    expect((await webhook('{}')).body).toEqual({ result: 'ignored' });
    expect((await harness.db.collection('integration_inbox').get()).size).toBe(0);
    expect(await sync(id)).toBe('skipped');
  });
});

describe('a change on the card changes the job', () => {
  it('words, labels, place and team, in one round; the history says who, on Trello; nothing is written back', async () => {
    await harness.db.doc('locations/loc-fac17').set({ label: 'FAC17', active: true });
    const { id, card } = await made();
    await person(card, { name: 'ซ่อมแอร์ห้องใหญ่', description: card.description.replace('น้ำหยด', 'น้ำหยดหนัก'), labelIds: [...without(card, 'urgent', 'asset_cleaning'), lid('very_urgent', 'one'), lid('asset_it', 'one'), lid('fac17', 'one'), lid('team_hr', 'one')] });
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ summary_title: 'ซ่อมแอร์ห้องใหญ่', description: 'น้ำหยดหนัก', priority: 'very_urgent', topic: 'asset_it', location_id: 'loc-fac17', team_labels: ['HR'] });
    expect(await readDoc(harness.db, `gm_request_summaries/${id}`)).toMatchObject({ summary_title: 'ซ่อมแอร์ห้องใหญ่', priority: 'very_urgent' });
    expect(calls('updateCard')).toBe(0);
    expect(comments(card.cardId)).toEqual([]);
    const events = (await history(id)).filter((event) => event.via === 'trello');
    expect(events.map(({ kind }) => kind).sort()).toEqual(['labels_changed', 'labels_changed', 'location_changed', 'words_changed']);
    for (const event of events) expect(event).toMatchObject({ actor_id: 'system', trello_actor_id: TWO });
    expect(JSON.stringify(events)).not.toMatch(/ห้องใหญ่|หนัก/);
    const view = await page(id);
    expect(view.events.filter((event) => event.from_trello).map(({ kind, by }) => [kind, by])).toEqual(expect.arrayContaining([['words_changed', 'คุณสอง'], ['team_changed', 'คุณสอง']]));
    await harness.db.doc(jobPath(id)).update({ state: 'scheduled' });
    await sync(id);
    expect((await record(id)).revision).toBe(6);
  });
  it('done on Trello = closed in OSS, whatever it was doing; unticked = opened again (D-TP-28)', async () => {
    for (const before of [[], ['accept_request'], ['accept_request', 'enter_waiting'], ['hold_request']]) {
      const { id, card } = await made();
      for (const type of before) await act(ONE, type, id, type === 'enter_waiting' ? { waiting_on: { kind: 'contractor', name: 'ร้านสมมติ' }, notify: false } : {});
      await sync(id);
      await person(card, { complete: true });
      expect(await sync(id)).toBe('done');
      expect(await record(id)).toMatchObject({ status: 'completed', closure_kind: 'gm_closed', assignee_id: ONE });
      expect(cardOn(id)).toMatchObject({ complete: true, archived: false });
      expect((await history(id)).find((event) => event.kind === 'completed')).toMatchObject({ resolution_summary: 'ปิดจาก Trello', trello_actor_id: TWO });
      await person(card, { complete: false });
      await sync(id);
      expect(await record(id)).toMatchObject({ status: 'in_progress' });
    }
  });
  it('archived and not done = cancelled; back = opened again; a finished card may be archived (D-TP-28)', async () => {
    const { id, card } = await made();
    await person(card, { archived: true });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'cancelled' });
    expect((await history(id)).find((event) => event.kind === 'cancelled')).toMatchObject({ reason: 'archive ใน Trello' });
    await person(card, { archived: false });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'queued' });
    await person(card, { complete: true });
    await person(card, { archived: true });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'completed' });
    expect(cardOn(id)).toMatchObject({ complete: true, archived: true });
    await act(ONE, 'reopen_request', id, { reason: 'ยังไม่ดี' });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ complete: false, archived: false });
    expect(await record(id)).toMatchObject({ status: 'in_progress' });
  });
  it('`Hold` put on and taken off', async () => {
    const { id, card } = await made();
    await person(card, { labelIds: [...card.labelIds, lid('on_hold', 'one')] });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'on_hold' });
    await person(card, { labelIds: card.labelIds });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'queued' });
  });
  it('changed on both sides at once: the later one stays, on both (Trello-Pivot §3)', async () => {
    const { id, card } = await made();
    const p1 = { labelIds: [...without(card, 'urgent'), lid('very_urgent', 'one')] };
    at(NOW + HOUR_MS);
    await person(card, p1);
    at(NOW + 2 * HOUR_MS);
    await act(ONE, 'set_request_labels', id, { topic: 'asset_cleaning', priority: 'important' });
    await sync(id);
    expect(await record(id)).toMatchObject({ priority: 'important' });
    expect(cardOn(id)!.labelIds).toContain(lid('important', 'one'));
    expect(cardOn(id)!.labelIds).not.toContain(lid('very_urgent', 'one'));
    at(NOW + 3 * HOUR_MS);
    await act(ONE, 'set_request_labels', id, { topic: 'asset_cleaning', priority: 'normal' });
    at(NOW + 4 * HOUR_MS);
    await person(card, p1);
    await sync(id);
    expect(await record(id)).toMatchObject({ priority: 'very_urgent' });
  });
  it('what OSS writes comes back as a webhook and changes nothing: no circle', async () => {
    const { id, card } = await made();
    await act(ONE, 'hold_request', id);
    await sync(id);
    const { revision } = await record(id);
    const data = { board: { id: BOARD_1 }, card: { id: card.cardId } };
    expect((await webhook(said({ type: 'addLabelToCard', data: { ...data, label: { id: lid('on_hold', 'one') } }, by: 'botmember1' }))).body).toEqual({ result: 'marked' });
    const written = calls('updateCard');
    expect(await sync(id)).toBe('done');
    expect(await sync(id)).toBe('skipped');
    expect([calls('updateCard'), (await record(id)).revision]).toEqual([written, revision]);
    expect((await link(id))?.cards).toMatchObject({ [BOARD_1]: expect.not.objectContaining({ touched: expect.anything() }) });
  });
  it('OSS puts back the category of a topic alone (D-TP-51)', async () => {
    const { id, card } = await made();
    await person(card, { labelIds: without(card, 'asset_building') });
    await sync(id);
    expect(cardOn(id)!.labelIds).toContain(lid('asset_building', 'one'));
    expect((await record(id)).revision).toBe(1);
  });
});

describe('`ลับ` (D-TP-29/64, FU-79)', () => {
  it('put on a card: the GM team alone reads the job from then on, before anything else of the card is taken', async () => {
    const { id, card } = await made({ related_person_ids: [STAFF], handler_id: TWO });
    expect((await page(id, STAFF)).summary_title).toBe('ซ่อมแอร์ห้องประชุม');
    expect(await readDoc(harness.db, `request_summaries/${id}`)).toBeDefined();
    await person(card, { name: 'เรื่องที่เพิ่งพิมพ์', labelIds: [...card.labelIds, lid('confidential', 'one')] });
    await sync(id);
    expect(await record(id)).toMatchObject({ is_confidential: true, sensitivity_reason: 'other', sensitivity_note: 'ติดลับจาก Trello', confidential_grant_ids: [], related_person_ids: [STAFF], summary_title: 'ซ่อมแอร์ห้องประชุม' });
    expect(await readDoc(harness.db, `request_summaries/${id}`)).toBeUndefined();
    expect(await readDoc(harness.db, `viewer_jobs/${id}`)).toBeUndefined();
    expect((await call(STAFF, 'GET', `/api/requests/${id}/page`)).status).toBe(404);
    // The team's own words stay on their card; OSS's go from the other one, and out of what OSS remembers.
    expect(cardOn(id)).toMatchObject({ name: 'เรื่องที่เพิ่งพิมพ์' });
    expect(cardOn(id, BOARD_2)!.name).toMatch(/^งานภายใน /);
    expect(JSON.stringify(await link(id))).not.toMatch(/ซ่อมแอร์|เพิ่งพิมพ์|น้ำหยด/);
    await person(card, { name: 'แก้อีก', labelIds: card.labelIds });
    await sync(id);
    expect(await record(id)).toMatchObject({ is_confidential: true, summary_title: 'ซ่อมแอร์ห้องประชุม' });
    expect(cardOn(id)!.labelIds).toContain(lid('confidential', 'one'));
  });
  it('counts on a card whose other labels make no sense, and those wait', async () => {
    const { id, card } = await made();
    await person(card, { labelIds: [...card.labelIds, lid('gov_compliance', 'one'), lid('confidential', 'one')] });
    await sync(id);
    expect(await record(id)).toMatchObject({ is_confidential: true, category: 'assets_facilities' });
    expect((await link(id))?.cards).toMatchObject({ [BOARD_1]: { problems: ['MULTIPLE_CATEGORIES'] } });
  });
  it('somebody put on its card is related and waits for a GM’s word; nobody is told', async () => {
    const { id, card } = await made({ summary_title: 'สัญญาลับ', sensitivity_subject: 'contract', category: 'documents_admin', topic: undefined, board_id: BOARD_1 });
    await person(card, { memberIds: [...card.memberIds, 'member0009'] });
    await sync(id);
    expect(await record(id)).toMatchObject({ related_person_ids: [STAFF] });
    expect((await record(id)).confidential_grant_ids ?? []).toEqual([]);
    expect((await call(STAFF, 'GET', `/api/requests/${id}/page`)).status).toBe(404);
    expect((await call(ADMIN, 'GET', '/api/admin/trello')).body).toMatchObject({ pending_grants: [{ request_id: id, people: [{ person_id: STAFF }] }] });
    expect((await harness.db.collection('outbox').where('recipient_id', '==', STAFF).get()).size).toBe(0);
    expect(cardOn(id)!.memberIds).toContain('member0009');
  });
});

describe('members (D-TP-10/29/52)', () => {
  it('put on = related and told; taken off = no longer; one nobody is bound to is only noted', async () => {
    const { id, card } = await made();
    await person(card, { memberIds: [...card.memberIds, 'member0009', 'nobody0001'] });
    await sync(id);
    expect(await record(id)).toMatchObject({ assignee_id: ONE, related_person_ids: [STAFF] });
    expect((await harness.db.collection('outbox').where('recipient_id', '==', STAFF).get()).size).toBe(1);
    expect((await link(id))?.cards).toMatchObject({ [BOARD_1]: { unmapped_members: 1 } });
    await person(card, { memberIds: card.memberIds });
    await sync(id);
    expect(await record(id)).toMatchObject({ related_person_ids: [] });
  });
  it('the owner taken off and another GM put on: theirs, still on this board; the one who did it is not told', async () => {
    const { id, card } = await made();
    await act(ONE, 'accept_request', id);
    await sync(id);
    await person(card, { memberIds: ['member0002'] });
    await sync(id);
    expect(await record(id)).toMatchObject({ assignee_id: TWO, status: 'in_progress' });
    expect(cardsOf(id).map(({ boardId, archived }) => [boardId, archived])).toEqual([[BOARD_1, false]]);
    const told = (await harness.db.collection('outbox').get()).docs.map((doc) => doc.get('recipient_id'));
    expect(told).toContain(ONE);
    expect(told).not.toContain(TWO);
  });
  it('the last owner taken off: nobody has it, and that is why', async () => {
    const { id, card } = await made();
    await person(card, { memberIds: [] });
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'queued' });
    expect(await record(id)).not.toHaveProperty('assignee_id');
    expect((await history(id)).find((event) => event.kind === 'unassigned')).toMatchObject({ reason: 'REMOVED_ON_TRELLO', trello_actor_id: TWO });
  });
  it('two owners, two boards: one card says nothing of the other’s people; done on one is done on both, and only the other is told', async () => {
    const { id } = await made({ handler_id: TWO });
    const other = cardOn(id, BOARD_2)!;
    await person(other, { memberIds: [...other.memberIds, 'member0009'] });
    await sync(id);
    expect(await record(id)).toMatchObject({ assignee_id: ONE, handler_id: TWO, related_person_ids: [STAFF] });
    await person(other, { complete: true });
    await sync(id);
    expect(cardsOf(id).map(({ complete }) => complete)).toEqual([true, true]);
    expect(comments(other.cardId)).toEqual([]);
    expect(comments(cardOn(id)!.cardId).at(-1)).toMatchObject({ text: expect.stringContaining('งานเสร็จแล้ว โดย คุณสอง'), mentioned: ['member0001'] });
    await person(other, { complete: false, memberIds: [] });
    await sync(id);
    expect(await record(id)).not.toHaveProperty('handler_id');
    expect(cardOn(id, BOARD_2)).toMatchObject({ archived: true });
  });
});

describe('what stays for people', () => {
  it('`Hold` on a job that waits: refused, shown to the GM and the Admin, and settled by itself later', async () => {
    const { id, card } = await made();
    await act(ONE, 'accept_request', id);
    await act(ONE, 'enter_waiting', id, { waiting_on: { kind: 'contractor', name: 'ร้านสมมติ' }, notify: false });
    await sync(id);
    await person(card, { labelIds: [...card.labelIds, lid('on_hold', 'one')] });
    expect(await sync(id)).toBe('done');
    expect(await record(id)).toMatchObject({ status: 'waiting' });
    expect(cardOn(id)!.labelIds).toContain(lid('on_hold', 'one'));
    expect((await page(id)).gm?.trello?.cards).toEqual([{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'on_board', waiting: [{ field: 'hold', code: 'INVALID_TRANSITION' }] }]);
    const number = (await record(id)).request_number;
    expect((await call(ADMIN, 'GET', '/api/admin/trello')).body).toMatchObject({ attention: [{ request_id: id, request_number: number, cards: [{ board_name: 'บอร์ดหนึ่ง', waiting: [{ field: 'hold', code: 'INVALID_TRANSITION' }] }] }] });
    await act(ONE, 'resume_work', id);
    await sync(id);
    expect(await record(id)).toMatchObject({ status: 'on_hold' });
    expect((await call(ADMIN, 'GET', '/api/admin/trello')).body).toMatchObject({ attention: [] });
  });
  it('labels nobody can read wait, whole; put right, the difference counts', async () => {
    await harness.db.doc('locations/loc-fac16').set({ label: 'FAC16', active: true });
    const { id, card } = await made();
    await person(card, { name: 'ชื่อใหม่', labelIds: [...card.labelIds, lid('gov_compliance', 'one'), lid('fac16', 'one')] });
    await sync(id);
    expect(await record(id)).toMatchObject({ category: 'assets_facilities', summary_title: 'ชื่อใหม่' });
    expect(await record(id)).not.toHaveProperty('location_id');
    expect((await page(id)).gm?.trello?.cards).toMatchObject([{ problems: ['MULTIPLE_CATEGORIES'] }]);
    await person(card, { labelIds: [...card.labelIds, lid('fac16', 'one')] });
    await sync(id);
    expect(await record(id)).toMatchObject({ location_id: 'loc-fac16' });
    expect((await link(id))?.attention).toBe(false);
  });
  it('a label renamed or deleted on Trello: the Admin is told until the matching is saved; a deleted one was taken off by nobody', async () => {
    const { id, card } = await made();
    const label = (code: string) => ({ board: { id: BOARD_1 }, label: { id: lid(code, 'one') } });
    expect((await webhook(said({ type: 'updateLabel', data: { ...label('important'), old: { name: 'x' } } }))).body).toEqual({ result: 'label' });
    expect((await webhook(said({ type: 'updateLabel', data: { ...label('important'), old: { color: 'red' } } }))).body).toEqual({ result: 'ignored' });
    expect((await webhook(said({ type: 'deleteLabel', data: label('urgent') }))).body).toEqual({ result: 'label' });
    await person(card, { name: 'ชื่อใหม่', labelIds: without(card, 'urgent') });
    await sync(id);
    expect(await record(id)).toMatchObject({ summary_title: 'ชื่อใหม่', priority: 'urgent' });
    const boards = async () => ((await call(ADMIN, 'GET', '/api/admin/trello')).body.boards as { board_id: string; label_alerts: unknown }[]).find((one) => one.board_id === BOARD_1);
    expect(await boards()).toMatchObject({ label_alerts: [{ code: 'urgent', alert: 'deleted' }, { code: 'important', alert: 'changed' }] });
    expect(await admin('set_board_label_map', { board_id: BOARD_1, label_ids: map('one') })).toMatchObject({ status: 200 });
    expect(await boards()).toMatchObject({ label_alerts: [] });
  });
});

describe('Trello or the worker fails on the way', () => {
  it('not reached: tried again with nothing lost; the job changed meanwhile: the newer run does it all', async () => {
    const { id, card } = await made();
    await person(card, { complete: true });
    trello.fail({ kind: 'retryable', code: 'TRELLO_UNREACHABLE' });
    expect(await sync(id)).toBe('retry');
    expect(await record(id)).toMatchObject({ status: 'queued' });
    expect(await retry(id)).toBe('done');
    expect(await record(id)).toMatchObject({ status: 'completed' });

    const next = await made();
    const { client } = trello;
    trello = { ...trello, client: { ...client, getCard: async (cardId: string) => {
      const answer = await client.getCard(cardId);
      await person(next.card, { complete: true });
      return answer;
    } } };
    await person(next.card, { name: 'ชื่อใหม่' });
    expect(await sync(next.id)).toBe('lease_lost');
    expect(await record(next.id)).toMatchObject({ status: 'queued', summary_title: 'ซ่อมแอร์ห้องประชุม' });
    trello = { ...trello, client };
    expect(await sync(next.id)).toBe('done');
    expect(await record(next.id)).toMatchObject({ status: 'completed', summary_title: 'ชื่อใหม่' });
  });
  it('the worker stops after a step was taken: it is not taken twice', async () => {
    const { id, card } = await made({ handler_id: TWO });
    await person(card, { complete: true, memberIds: [...card.memberIds, 'member0009'] });
    // The other card cannot be written; everything on the first one has been taken by then.
    const { client } = trello;
    trello = { ...trello, client: { ...client, updateCard: async () => ({ ok: false, kind: 'retryable', code: 'TRELLO_UNREACHABLE' }) } };
    expect(await sync(id)).toBe('retry');
    const { revision } = await record(id);
    trello = { ...trello, client };
    expect(await retry(id)).toBe('done');
    expect(await record(id)).toMatchObject({ revision, status: 'completed', related_person_ids: [STAFF] });
    expect(cardsOf(id).map(({ complete }) => complete)).toEqual([true, true]);
  });
  it('deleted: the job is cancelled at once, nothing is deleted in OSS (Y04, Trello-Pivot §3)', async () => {
    const { id, card } = await made();
    trello.personDeletes(card.cardId);
    expect((await webhook(said({ type: 'deleteCard', data: { board: { id: BOARD_1 }, card: { id: card.cardId } } }))).body).toEqual({ result: 'marked' });
    expect(await sync(id)).toBe('done');
    expect((await page(id)).gm?.trello?.cards).toEqual([]);
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'lost' } } });
    expect(await record(id)).toMatchObject({ status: 'cancelled' });
  });
});

it('no name, e-mail, title, secret or Trello ID reaches the log', () => {
  const all = logs.lines.join('\n');
  expect(all).toContain('trello.webhook');
  expect(all).not.toMatch(/ซ่อมแอร์|คุณหนึ่ง|y03\.one@|member0001|made-up|a1b2c3d4e5f6a7b8c9d0e1f2/);
});

// Y02 — OSS → Trello through the real API and worker on the emulators, with the Trello in memory: a job makes and
// changes its cards, comments are told once, a second owner's board gets its own card, a confidential job says only
// its number, and Trello failing in any way neither loses the job nor makes a card twice. Synthetic IDs only.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { GmBoardsView, JobDetailView } from '@gm/contracts';
import { LABEL_MASTER } from '@gm/domain';
import { HOUR_MS, MINUTE_MS } from '@gm/time';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommandRejected } from '../../apps/api/src/commands/index';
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
import { apiHarness, captureLogs, clearAuth, type ApiHarness, type LogCapture } from './support/api-harness';
import { TEST_MAX_ATTEMPTS, clearFirestore, readDoc } from './support/firestore-client-store';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const ONE = 'y02.one@tdfb.co';
const TWO = 'y02.two@tdfb.co';
const NO_BOARD = 'y02.three@tdfb.co';
const ADMIN = 'y02.admin@tdfb.co';
const STAFF = 'y02.staff@tdfb.co';
const PEOPLE: Readonly<Record<string, { readonly name: string; readonly role: string; readonly member?: string }>> = {
  [ONE]: { name: 'คุณหนึ่ง', role: 'gm_staff', member: 'member0001' },
  [TWO]: { name: 'คุณสอง', role: 'gm_staff', member: 'member0002' },
  [NO_BOARD]: { name: 'คุณสาม', role: 'gm_staff' },
  [ADMIN]: { name: 'คุณแอดมิน', role: 'gm_admin' },
  [STAFF]: { name: 'คุณพนักงาน', role: 'requester' },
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
      newRequestId: () => `req-y02-${String(++ids).padStart(4, '0')}`,
      maintenanceCatalog: { resolve: async () => Promise.reject(new CommandRejected('CATALOG_NOT_READY', 'unused')) },
      peopleDirectory: transactionPeopleDirectory(),
      routingDirectory: transactionRoutingDirectory({ trelloSync }),
      taskQueue: { enqueue: async () => undefined },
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
      { boardId: BOARD_1, listIds: [LIST_1, 'list-doing'], labelIds: Object.values(map('one')), memberIds: ['member0001'] },
      { boardId: BOARD_2, listIds: [LIST_2], labelIds: Object.values(map('two')), memberIds: ['member0001', 'member0002'] },
    ],
  });
});

describe('a new job', () => {
  it('gets one card in the “OSS Inbox” of its owner’s board, and running again does nothing', async () => {
    const id = await create({ related_person_ids: [STAFF] });
    expect(trello.calls).toEqual([]);
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toEqual([
      expect.objectContaining({ boardId: BOARD_1, listId: LIST_1, name: 'ซ่อมแอร์ห้องประชุม', description: `น้ำหยด\n\n---\nGM One Stop Service: https://gm-dev.example.test/requests/${id}`, labelIds: ['asset_building', 'asset_cleaning', 'urgent'].map((code) => lid(code, 'one')), memberIds: ['member0001'], complete: false, archived: false }),
    ]);
    expect((await page(id)).gm?.trello).toEqual({ cards: [{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'on_board' }], sync: 'done', no_board: false });
    expect(await sync(id)).toBe('skipped');
    await harness.db.doc(jobPath(id)).update({ state: 'scheduled' });
    expect(await sync(id)).toBe('done');
    expect(trello.calls).toEqual(['createCard']);
  });
  it('goes to the board the GM chose; a board that is not ready is refused and nothing is created (D-TP-30)', async () => {
    const boards = (await call(ONE, 'GET', '/api/gm/boards')).body as unknown as GmBoardsView;
    expect(boards).toEqual({ on: true, items: [{ board_id: BOARD_2, name: 'บอร์ดสอง', owner_person_ids: [TWO] }, { board_id: BOARD_1, name: 'บอร์ดหนึ่ง', owner_person_ids: [ONE] }].sort((a, b) => a.name.localeCompare(b.name, 'th')) });
    const id = await create({ board_id: BOARD_2 });
    await sync(id);
    expect(cardsOf(id).map((card) => card.boardId)).toEqual([BOARD_2]);
    const before = ids;
    await harness.db.doc(`trello_boards/${BOARD_2}`).update({ active: false });
    expect(await command(ONE, 'create_gm_task', task({ board_id: BOARD_2 }))).toMatchObject({ status: 422, body: { error: 'BOARD_OFF' } });
    expect(await readDoc(harness.db, `requests/req-y02-${String(before + 1).padStart(4, '0')}`)).toBeUndefined();
  });
  it('nobody of the job has a board: no card, no failure, and the page says so', async () => {
    const id = await create({}, NO_BOARD);
    expect(await sync(id)).toBe('done');
    expect(trello.calls).toEqual([]);
    expect((await page(id)).gm?.trello).toEqual({ cards: [], sync: 'done', no_board: true });
  });
  it('the owner is not a member of that board: the card is made without them', async () => {
    const id = await create({ board_id: BOARD_1, assignee_id: TWO });
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toEqual([expect.objectContaining({ boardId: BOARD_1, memberIds: [] })]);
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'live', refused: 'TRELLO_MEMBER_INVALID' } } });
  });
});

describe('a changed job', () => {
  it('changes its card and tells what happened, each step once; the owner is called only when somebody else acted', async () => {
    const id = await create();
    await sync(id);
    at(NOW + HOUR_MS);
    await act(ONE, 'accept_request', id);
    await act(ONE, 'enter_waiting', id, { waiting_on: { kind: 'contractor', name: 'ช่างสมมติ 081-000-0000' }, notify: false });
    await act(TWO, 'resume_work', id);
    await act(TWO, 'hold_request', id, { reason: 'รองบปีหน้า' });
    expect(await sync(id)).toBe('done');
    const card = cardOn(id)!;
    expect(card.labelIds).toContain(lid('on_hold', 'one'));
    const url = `https://gm-dev.example.test/requests/${id}`;
    expect(comments(card.cardId)).toEqual([
      { text: `[OSS] รับงานแล้ว โดย คุณหนึ่ง เมื่อ 11 ม.ค. 2570 10:00 น.\n${url}`, mentioned: undefined },
      { text: `[OSS] เริ่มรอผู้รับเหมา โดย คุณหนึ่ง เมื่อ 11 ม.ค. 2570 10:00 น.\n${url}`, mentioned: undefined },
      { text: `[OSS] เลิกรอ กลับมาทำต่อ โดย คุณสอง เมื่อ 11 ม.ค. 2570 10:00 น.\n${url}`, mentioned: ['member0001'] },
      { text: `[OSS] พักงาน โดย คุณสอง เมื่อ 11 ม.ค. 2570 10:00 น.\n${url}`, mentioned: ['member0001'] },
    ]);
    await act(ONE, 'release_hold', id);
    await act(ONE, 'complete_request', id, { resolution_summary: 'เปลี่ยนอะไหล่แล้ว' });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ complete: true, archived: false });
    expect(cardOn(id)!.labelIds).not.toContain(lid('on_hold', 'one'));
    expect(comments(card.cardId).slice(4).map(({ text }) => text.split(' โดย ')[0])).toEqual(['[OSS] กลับมาทำต่อหลังพัก', '[OSS] งานเสร็จแล้ว']);
    // What was only written for GM never leaves.
    expect(JSON.stringify([trello.cards(), trello.actions])).not.toMatch(/ช่างสมมติ|081-000|รองบ|เปลี่ยนอะไหล่|@tdfb/);
  });
  it('cancelled = archived, opened again = back; nothing is deleted (D-TP-28)', async () => {
    const id = await create();
    await sync(id);
    await act(ONE, 'cancel_request', id, { reason: 'ซ้ำ' });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ archived: true, complete: false });
    await act(ONE, 'reopen_request', id, { reason: 'ต้องทำต่อ' });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ archived: false });
    expect(cardsOf(id)).toHaveLength(1);
  });
  it('what the team changed on the card stays; only what OSS changed is written', async () => {
    const id = await create();
    await sync(id);
    const { cardId, labelIds } = cardOn(id)!;
    trello.personEdits(cardId, { name: 'ชื่อที่ทีมแก้', listId: 'list-doing', dueAt: NOW + HOUR_MS, labelIds: [...labelIds, 'teamlabel'] });
    await act(ONE, 'accept_request', id);
    await sync(id);
    // No label the team made itself is written: there is nothing for OSS to change on this card.
    expect(cardOn(id)).toMatchObject({ name: 'ชื่อที่ทีมแก้', listId: 'list-doing', dueAt: NOW + HOUR_MS });
    expect(trello.calls.filter((one) => one === 'updateCard')).toEqual([]);
  });
  it('many changes before a round: one job, one update', async () => {
    const id = await create();
    await act(ONE, 'accept_request', id);
    await act(ONE, 'set_request_labels', id, { topic: 'asset_cleaning', priority: 'important' });
    await sync(id);
    expect(trello.calls).toEqual(['createCard']);
    expect(cardOn(id)!.labelIds).toContain(lid('important', 'one'));
  });
  it('a comment somebody writes in OSS is no change of the card', async () => {
    const id = await create();
    await sync(id);
    expect(await command(ONE, 'add_comment', { request_id: id, text: 'โทรแล้ว' })).toMatchObject({ status: 200 });
    expect(await sync(id)).toBe('skipped');
  });
  it('a repair without its details is asked for them once, with the way to the form (D-TP-51)', async () => {
    const id = await create({ topic: 'asset_maintenance' });
    await sync(id);
    await act(ONE, 'accept_request', id);
    await sync(id);
    expect(comments(cardOn(id)!.cardId).map(({ text }) => text.split('\n')[0])).toEqual(['[OSS] งานนี้ยังไม่มีรายละเอียดช่าง ใส่ได้ที่หน้างานในระบบ', '[OSS] รับงานแล้ว โดย คุณหนึ่ง เมื่อ 11 ม.ค. 2570 09:00 น.']);
  });
});

describe('two owners (D-TP-52)', () => {
  it('a card on each one’s board; whoever finishes the job finishes both cards', async () => {
    const id = await create();
    await act(ONE, 'accept_request', id);
    await sync(id);
    await act(ONE, 'delegate_request', id, { handler_id: TWO });
    await sync(id);
    expect(cardsOf(id).map(({ boardId, memberIds }) => [boardId, memberIds])).toEqual([
      [BOARD_1, ['member0001']],
      [BOARD_2, ['member0002']],
    ]);
    expect(comments(cardOn(id)!.cardId).at(-1)!.text).toContain('จ่ายงานให้ คุณสอง ทำต่อ');
    at(NOW + HOUR_MS);
    await act(TWO, 'complete_request', id, { resolution_summary: 'เสร็จ' });
    await sync(id);
    expect(cardsOf(id).map((card) => card.complete)).toEqual([true, true]);
    expect(comments(cardOn(id)!.cardId).at(-1)).toMatchObject({ mentioned: ['member0001'] });
    expect(comments(cardOn(id, BOARD_2)!.cardId).at(-1)!.mentioned).toBeUndefined();
  });
  it('given to somebody on another board: a card there, the old one is told and archived; given back, it is the same card', async () => {
    const id = await create();
    await sync(id);
    const first = cardOn(id)!.cardId;
    await act(ONE, 'assign_request', id, { assignee_id: TWO });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ archived: true, complete: false });
    expect(comments(first).at(-1)!.text).toContain('โอนงานให้ คุณสอง');
    expect(cardOn(id, BOARD_2)).toMatchObject({ archived: false, memberIds: ['member0002'] });
    await act(TWO, 'accept_request', id);
    await sync(id);
    expect(comments(first)).toHaveLength(1);
    await act(TWO, 'assign_request', id, { assignee_id: ONE });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ cardId: first, archived: false });
    expect(cardOn(id, BOARD_2)).toMatchObject({ archived: true });
    expect(cardsOf(id)).toHaveLength(2);
    expect((await readDoc(harness.db, `requests/${id}`))?.created_at).toBe(NOW);
  });
});

describe('a confidential job (Q-TP-18, D-TP-52)', () => {
  const secret = { summary_title: 'สัญญาจ้างลับสุดยอด', sensitivity_subject: 'contract', category: 'documents_admin', topic: undefined, description: 'เงื่อนไขลับ', board_id: BOARD_1 };
  it('a card says its number and the way back; comments neither what nor who', async () => {
    const id = await create(secret);
    await sync(id);
    const number = String((await readDoc(harness.db, `requests/${id}`))?.request_number);
    expect(cardOn(id)).toMatchObject({ name: `งานภายใน ${number}`, description: `GM One Stop Service: https://gm-dev.example.test/requests/${id}` });
    expect(cardOn(id)!.labelIds).toContain(lid('confidential', 'one'));
    await act(TWO, 'accept_request', id, { take_over: true });
    await sync(id);
    expect(JSON.stringify([trello.cards(), trello.actions])).not.toMatch(/สัญญา|เงื่อนไข|คุณสอง|รับงาน/);
    expect(comments(cardOn(id)!.cardId).at(-1)!.text).toContain('งานนี้มีการอัปเดตเมื่อ');
  });
  it('the second owner’s board waits for a GM’s word, which can be given once and only for that board', async () => {
    const id = await create({ ...secret, handler_id: TWO });
    await sync(id);
    expect(cardsOf(id).map((card) => card.boardId)).toEqual([BOARD_1]);
    expect((await page(id)).gm?.trello?.cards).toEqual([
      { board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'on_board' },
      { board_id: BOARD_2, board_name: 'บอร์ดสอง', state: 'needs_confirmation' },
    ]);
    const allow = (who: string, board: string, base = on) => command(who, 'allow_card_board', { request_id: id, board_id: board }, base);
    expect(await allow(STAFF, BOARD_2)).toMatchObject({ status: 403 });
    expect(await allow(ONE, 'c1b2c3d4e5f6a7b8c9d0e1f2')).toMatchObject({ status: 422, body: { error: 'CARD_BOARD_NOT_ASKED' } });
    expect(await allow(ONE, BOARD_2, off)).toMatchObject({ status: 422, body: { error: 'TRELLO_OFF' } });
    const revision = (await readDoc(harness.db, `requests/${id}`))?.revision;
    expect(await allow(TWO, BOARD_2)).toMatchObject({ status: 200, body: { result: { revision } } });
    expect(await allow(ONE, BOARD_2)).toMatchObject({ status: 200 });
    expect((await link(id))?.allowed).toMatchObject({ [BOARD_1]: { by_id: ONE }, [BOARD_2]: { by_id: TWO } });
    await sync(id);
    expect(cardOn(id, BOARD_2)!.name).toMatch(/^งานภายใน /);
  });
  it('flagged confidential after its card was made: the words OSS put there go', async () => {
    const id = await create();
    await sync(id);
    await act(ONE, 'mark_confidential', id, { sensitivity_reason: 'other', note: 'เหตุผลลับ', keep_related_person_ids: [] });
    await sync(id);
    expect(cardOn(id)).toMatchObject({ name: expect.stringMatching(/^งานภายใน /), description: expect.not.stringContaining('น้ำหยด') });
    expect(JSON.stringify(await link(id))).not.toMatch(/ซ่อมแอร์|น้ำหยด/);
  });
});

describe('Trello fails', () => {
  it('not reached: the job in OSS goes on, and the next try makes the one card', async () => {
    trello.fail({ kind: 'retryable', code: 'TRELLO_UNREACHABLE' }, { kind: 'unavailable', code: 'TRELLO_UNAUTHORIZED' });
    const id = await create();
    expect(await sync(id)).toBe('retry');
    expect(await readDoc(harness.db, jobPath(id))).toMatchObject({ state: 'scheduled', last_error_code: 'TRELLO_UNREACHABLE' });
    expect((await page(id)).gm?.trello).toEqual({ cards: [{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'planned' }], sync: 'waiting', no_board: false });
    expect(await retry(id)).toBe('retry');
    await act(ONE, 'accept_request', id);
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toHaveLength(1);
  });
  it('down for every try: given up visibly, and the next change of the job starts again', async () => {
    trello.fail(...Array.from({ length: 5 }, () => ({ kind: 'retryable' as const, code: 'TRELLO_UNREACHABLE' })));
    const id = await create();
    await sync(id);
    for (const expected of ['retry', 'retry', 'retry', 'failed']) expect(await retry(id)).toBe(expected);
    expect((await page(id)).gm?.trello?.sync).toBe('failed');
    await act(ONE, 'accept_request', id);
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toHaveLength(1);
  });
  it.each([true, false])('the answer of a creation is lost (made: %s): looked for first, so there is one card', async (done) => {
    trello.fail({ kind: 'unknown', code: 'TRELLO_NO_ANSWER', done });
    const id = await create();
    await sync(id);
    await act(ONE, 'accept_request', id);
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toHaveLength(1);
    expect(trello.calls.filter((one) => one === 'createCard')).toHaveLength(done ? 1 : 2);
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'live', card_id: cardOn(id)!.cardId } } });
  });
  it('the worker died after the card was made: found again, also when somebody copied it meanwhile', async () => {
    const id = await create();
    await sync(id);
    const { cardId, ...card } = cardOn(id)!;
    await harness.db.doc(`trello_links/${id}`).set({ request_id: id, allowed: {}, cards: { [BOARD_1]: { state: 'creating', main: true, started_at: now, commented_revision: 1 } } });
    await harness.db.doc(jobPath(id)).update({ state: 'scheduled' });
    // It may still be running: nothing is made while that is possible.
    expect(await sync(id)).toBe('retry');
    at(NOW + MINUTE_MS);
    trello.personCreates(card);
    expect(await retry(id)).toBe('done');
    expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { card_id: cardId } } });
    expect(trello.calls.filter((one) => one === 'createCard')).toHaveLength(1);
  });
  it('a comment: not done = tried again; no answer = not told a second time; the other steps go on', async () => {
    const id = await create();
    await sync(id);
    await act(ONE, 'accept_request', id);
    await act(ONE, 'hold_request', id);
    // The card's own update first (read, write), then the comments.
    trello.fail({ kind: 'retryable', code: 'TRELLO_UNREACHABLE' });
    expect(await sync(id)).toBe('retry');
    expect(await retry(id)).toBe('done');
    await act(ONE, 'release_hold', id);
    await act(ONE, 'complete_request', id, { resolution_summary: 'เสร็จ' });
    const cardId = cardOn(id)!.cardId;
    const before = comments(cardId).length;
    expect(before).toBe(2);
    const client = trello.client;
    let first = true;
    const lossy = { ...client, addComment: async (...given: Parameters<typeof client.addComment>) => {
      const answer = await client.addComment(...given);
      if (!first) return answer;
      first = false;
      return { ok: false, kind: 'unknown', code: 'TRELLO_NO_ANSWER' } as const;
    } };
    trello = { ...trello, client: lossy };
    expect(await sync(id)).toBe('done');
    expect(comments(cardId)).toHaveLength(before + 2);
    await harness.db.doc(jobPath(id)).update({ state: 'scheduled' });
    await sync(id);
    expect(comments(cardId)).toHaveLength(before + 2);
  });
  it('the card is not to be found, or on a board OSS does not use: noted and left alone, never made again by itself', async () => {
    for (const away of [(cardId: string) => trello.personDeletes(cardId), (cardId: string) => void trello.personEdits(cardId, { boardId: 'c1b2c3d4e5f6a7b8c9d0e1f2' })]) {
      const id = await create();
      await sync(id);
      const { cardId } = cardOn(id)!;
      away(cardId);
      await act(ONE, 'hold_request', id);
      expect(await sync(id)).toBe('done');
      await act(ONE, 'release_hold', id);
      expect(await sync(id)).toBe('done');
      expect(await link(id)).toMatchObject({ cards: { [BOARD_1]: { state: 'lost' } } });
      expect((await page(id)).gm?.trello?.cards).toEqual([{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'lost' }]);
      expect(await readDoc(harness.db, `requests/${id}`)).toMatchObject({ status: 'queued' });
    }
    expect(trello.calls.filter((one) => one === 'createCard')).toHaveLength(2);
  });
  it('refused for good (a label deleted on Trello): stops at once, with the reason', async () => {
    trello.fail({ kind: 'permanent', code: 'TRELLO_LABEL_INVALID' }, { kind: 'permanent', code: 'TRELLO_LABEL_INVALID' });
    const id = await create();
    expect(await sync(id)).toBe('failed');
    expect(await readDoc(harness.db, jobPath(id))).toMatchObject({ state: 'failed', last_error_code: 'TRELLO_LABEL_INVALID' });
    expect(await link(id)).toMatchObject({ cards: {} });
  });
  it('the job changes while its card is being made: the card is kept, and the newer sync finishes the rest', async () => {
    const id = await create();
    const { client } = trello;
    const slow = { ...client, createCard: async (card: Parameters<typeof client.createCard>[0]) => {
      const answer = await client.createCard(card);
      await act(ONE, 'accept_request', id);
      return answer;
    } };
    trello = { ...trello, client: slow };
    expect(await sync(id)).toBe('lease_lost');
    trello = { ...trello, client };
    expect(await sync(id)).toBe('done');
    expect(cardsOf(id)).toHaveLength(1);
    expect(comments(cardOn(id)!.cardId).map(({ text }) => text.split(' โดย ')[0])).toEqual(['[OSS] รับงานแล้ว']);
  });
});

describe('Trello is off (as shipped)', () => {
  it('no sync job, no card on the page, no boards to choose, and a board is refused', async () => {
    const id = await create({}, ONE, off);
    expect(await readDoc(harness.db, jobPath(id))).toBeUndefined();
    expect(await link(id)).toBeUndefined();
    expect((await page(id, ONE, off)).gm).not.toHaveProperty('trello');
    expect((await call(ONE, 'GET', '/api/gm/boards', undefined, off)).body).toEqual({ on: false, items: [] });
    expect(await command(ONE, 'create_gm_task', task({ board_id: BOARD_1 }), off)).toMatchObject({ status: 422, body: { error: 'TRELLO_OFF' } });
  });
  it('the boards are for GM only, and a related person sees nothing of the cards', async () => {
    expect((await call(STAFF, 'GET', '/api/gm/boards')).status).toBe(403);
    const id = await create({ related_person_ids: [STAFF] });
    await sync(id);
    expect(JSON.stringify(await page(id, STAFF))).not.toMatch(/trello|บอร์ดหนึ่ง/i);
  });
});

describe('the “OSS Inbox” of a board', () => {
  it('set and cleared by the GM Admin', async () => {
    expect(await admin('set_board_inbox', { board_id: BOARD_1, list_id: LIST_2 })).toMatchObject({ status: 200, body: { result: { inbox_list_id: LIST_2 } } });
    expect((await call(ADMIN, 'GET', '/api/admin/trello')).body).toMatchObject({ boards: expect.arrayContaining([expect.objectContaining({ board_id: BOARD_1, inbox_list_id: LIST_2, label_ids: map('one') })]) });
    expect(await admin('set_board_inbox', { board_id: BOARD_1, list_id: 'OSS Inbox' })).toMatchObject({ status: 422, body: { error: 'LIST_ID_INVALID' } });
    expect(await admin('set_board_inbox', { board_id: BOARD_1 })).toMatchObject({ status: 200 });
    expect(await readDoc(harness.db, `trello_boards/${BOARD_1}`)).not.toHaveProperty('inbox_list_id');
    const id = await create();
    await sync(id);
    expect(trello.calls).toEqual([]);
    expect((await page(id)).gm?.trello?.cards).toEqual([{ board_id: BOARD_1, board_name: 'บอร์ดหนึ่ง', state: 'not_ready' }]);
  });
});

it('no name, e-mail, title or Trello ID reaches the log', () => {
  const all = logs.lines.join('\n');
  expect(all).toContain('job.settled');
  expect(all).not.toMatch(/ซ่อมแอร์|คุณหนึ่ง|y02\.one@|member0001|a1b2c3d4e5f6a7b8c9d0e1f2/);
});

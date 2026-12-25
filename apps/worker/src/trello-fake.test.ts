// Y01 — the port and its stand-in, with the pure card rules of `@gm/domain` on top: a job goes to a card,
// a person changes it, OSS sees what changed. Synthetic IDs; nothing reaches a network.
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LABEL_MASTER, cardDifferences, cardFor, cardUpdate, linkedRequestId, readCard, type CardContext, type CardJob } from '@gm/domain';
import { MAX_TRELLO_PAGE, type TrelloAnswer } from './trello';
import { fakeTrello, type FakeTrello } from './trello-fake';

const NOW = Date.parse('2027-01-11T09:00:00+07:00');
const [BOARD, OTHER] = ['board000A', 'board000B'];
const labelIds = Object.fromEntries(LABEL_MASTER.map(({ code }, n) => [code, `label${String(n).padStart(5, '0')}`]));
const context: CardContext = {
  board: { boardId: BOARD, name: 'GM Main', active: true, labelIds, ownerPersonIds: [] },
  directory: { member0001: { personId: 'gm.one@tdfb.co', isGm: true }, member0002: { personId: 'gm.two@tdfb.co', isGm: true } },
};
const job: CardJob = {
  url: 'https://gm-dev.example.test/requests/req-1', requestNumber: 'GM-0001', title: 'ซ่อมแอร์', category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent',
  isConfidential: false, teamLabels: [], status: 'queued', personIds: ['gm.one@tdfb.co'],
};
const newCard = () => ({ listId: 'inboxA001', ...cardFor(job, context) });

let trello: FakeTrello;
const ok = async <T>(answer: Promise<TrelloAnswer<T>>): Promise<T> => {
  const got = await answer;
  if (!got.ok) throw new Error(got.code);
  return got.value;
};
beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  trello = fakeTrello({
    now: () => NOW,
    boards: [
      { boardId: BOARD, listIds: ['inboxA001'], labelIds: [...Object.values(labelIds), 'ownLabel1'], memberIds: ['member0001', 'member0002', 'memberXXX'] },
      { boardId: OTHER, listIds: ['inboxB001'], labelIds: [], memberIds: [] },
    ],
  });
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('a job and its card', () => {
  it('made, read back as the same job, and then there is nothing to write', async () => {
    const card = await ok(trello.client.createCard(newCard()));
    expect(readCard(card, context)).toMatchObject({ kind: 'job', createdAt: NOW, title: 'ซ่อมแอร์', category: 'assets_facilities', topic: 'asset_maintenance', members: { assigneeId: 'gm.one@tdfb.co' } });
    expect(cardUpdate(job, card, context)).toEqual({});
  });
  it('OSS moves on: one update, and the card agrees; what the team put on it stays', async () => {
    const { cardId } = await ok(trello.client.createCard(newCard()));
    const now = trello.personEdits(cardId, { labelIds: [...trello.cards()[0]!.labelIds, 'ownLabel1'], memberIds: ['member0001', 'memberXXX'], listId: 'week-02' });
    const done: CardJob = { ...job, status: 'completed', priority: 'normal' };
    const after = await ok(trello.client.updateCard(cardId, cardUpdate(done, now, context)));
    expect(cardDifferences(done, after, context)).toEqual([]);
    expect(after).toMatchObject({ complete: true, listId: 'week-02', memberIds: ['member0001', 'memberXXX'] });
    expect(after.labelIds).toContain('ownLabel1');
    expect(after.labelIds).not.toContain(labelIds.urgent);
  });
  it('a person changes the card: OSS sees which fields, by ID', async () => {
    const { cardId } = await ok(trello.client.createCard(newCard()));
    trello.personEdits(cardId, { name: 'ซ่อมแอร์ชั้น 2', complete: true, memberIds: ['member0001', 'member0002'] });
    expect(cardDifferences(job, await ok(trello.client.getCard(cardId)), context)).toEqual(['title', 'members', 'complete']);
    expect(trello.actions.map(({ kind, by }) => `${by} ${kind}`)).toEqual(['bot created', 'person updated']);
  });
  it('a card with only a topic gets its category label (D-TP-51)', async () => {
    const card = trello.personCreates({ boardId: BOARD, name: 'น้ำรั่ว', labelIds: [labelIds.asset_maintenance!] });
    const said = readCard(card, context);
    if (said.kind !== 'job') throw new Error(said.kind);
    const asJob: CardJob = { ...job, title: said.title, category: said.category, topic: said.topic, priority: said.priority, personIds: [] };
    expect(cardUpdate(asJob, card, context).labelIds).toEqual([labelIds.asset_maintenance, labelIds.asset_building]);
  });
});

describe('what goes wrong', () => {
  it('no answer, but the card was made: it is found by its line instead of being made twice', async () => {
    trello.fail({ kind: 'unknown', code: 'TRELLO_TIMEOUT', done: true });
    expect(await trello.client.createCard(newCard())).toEqual({ ok: false, kind: 'unknown', code: 'TRELLO_TIMEOUT' });
    const { cards } = await ok(trello.client.listCards(BOARD, { limit: MAX_TRELLO_PAGE }));
    expect(cards.filter((card) => linkedRequestId(card.description) === 'req-1')).toHaveLength(1);
  });
  it('a failure before anything was done does nothing, says how long to wait, and the next call works', async () => {
    trello.fail({ kind: 'retryable', code: 'TRELLO_RATE_LIMITED', retryAfterMs: 10_000 }, { kind: 'unavailable', code: 'TRELLO_UNAUTHORIZED' });
    expect(await trello.client.createCard(newCard())).toEqual({ ok: false, kind: 'retryable', code: 'TRELLO_RATE_LIMITED', retryAfterMs: 10_000 });
    expect(await trello.client.createCard(newCard())).toMatchObject({ kind: 'unavailable' });
    expect([trello.cards(), trello.actions]).toEqual([[], []]);
    expect(await trello.client.createCard(newCard())).toMatchObject({ ok: true });
    expect(trello.calls).toEqual(['createCard', 'createCard', 'createCard']);
  });
  it('another board’s label, a member not on the board, no name: refused, and nothing changed', async () => {
    const { cardId } = await ok(trello.client.createCard(newCard()));
    const before = trello.cards();
    for (const [change, code] of [[{ labelIds: ['nope'] }, 'TRELLO_LABEL_INVALID'], [{ memberIds: ['nope'] }, 'TRELLO_MEMBER_INVALID'], [{ name: ' ' }, 'TRELLO_NAME_INVALID']] as const) {
      expect(await trello.client.updateCard(cardId, change)).toEqual({ ok: false, kind: 'permanent', code });
    }
    expect(trello.cards()).toEqual(before);
    expect(await trello.client.addComment(cardId, { text: ' ', mentionMemberIds: [] })).toMatchObject({ kind: 'permanent' });
  });
  it('a deleted card, or one that never was', async () => {
    const { cardId } = trello.personCreates({ boardId: BOARD });
    trello.personDeletes(cardId);
    for (const answer of [trello.client.getCard(cardId), trello.client.updateCard(cardId, { complete: true }), trello.client.addComment(cardId, { text: '[OSS] x', mentionMemberIds: [] }), trello.client.listCards('nope', { limit: 1 }), trello.client.createCard({ ...newCard(), listId: 'nope' })]) {
      expect(await answer).toEqual({ ok: false, kind: 'not_found', code: 'TRELLO_NOT_FOUND' });
    }
  });
});

describe('listing and comments', () => {
  it('a page at a time, each card once, archived ones too, only of that board', async () => {
    const made = [1, 2, 3, 4, 5].map((n) => trello.personCreates({ boardId: BOARD, name: `งาน ${n}`, archived: n === 2 }).cardId);
    trello.personCreates({ boardId: OTHER });
    const seen: string[] = [];
    let after: string | undefined;
    do {
      const page = await ok(trello.client.listCards(BOARD, { limit: 2, ...(after === undefined ? {} : { after }) }));
      seen.push(...page.cards.map((card) => card.cardId));
      after = page.next;
    } while (after !== undefined);
    expect(seen).toEqual(made);
    expect(trello.calls).toHaveLength(3);
    expect(await trello.client.listCards(BOARD, { limit: MAX_TRELLO_PAGE + 1 })).toMatchObject({ kind: 'permanent' });
  });
  it('a comment has an action ID of its own', async () => {
    const { cardId } = await ok(trello.client.createCard(newCard()));
    const { actionId } = await ok(trello.client.addComment(cardId, { text: '[OSS] รับงานแล้ว', mentionMemberIds: [] }));
    expect(trello.actions.at(-1)).toEqual({ actionId, kind: 'commented', cardId, by: 'bot', text: '[OSS] รับงานแล้ว' });
  });
});

describe('the port cannot do what must never be done', () => {
  it('has no way to delete, move or list anything else', () => expect(Object.keys(trello.client).sort()).toEqual(['addComment', 'createCard', 'getCard', 'listCards', 'updateCard']));
  it('no source file of the worker names a Trello address or token yet (Y05)', () => {
    const sources = readdirSync(new URL('./', import.meta.url)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    expect(sources).toContain('trello.ts');
    for (const name of sources) expect(readFileSync(new URL(name, import.meta.url), 'utf8'), name).not.toMatch(/trello\.com|TRELLO_(API_)?(KEY|TOKEN)/i);
  });
});

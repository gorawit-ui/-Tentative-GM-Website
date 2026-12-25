// Y03 — what is signed, and what of an action matters. The worked signature was made with openssl, not with this code.
import { describe, expect, it } from 'vitest';
import { isSignedByTrello, readTrelloAction, trelloSignature } from './trello-webhook';

const config = { secret: 'made-up-secret', callbackUrl: 'https://gm-dev.example.test/api/trello/webhook' };

describe('isSignedByTrello', () => {
  const body = Buffer.from('{"action":{"name":"งาน"}}');
  it('base64 HMAC-SHA1 of the raw body, then the address', () => {
    expect(trelloSignature(config, body)).toBe('lJweq+EEy7a81zX6L962mLJZVx0=');
    expect(isSignedByTrello(config, body, trelloSignature(config, body))).toBe(true);
  });
  it.each([undefined, '', 'x', 'lJweq+EEy7a81zX6L962mLJZVx0= '])('refuses %j', (given) => {
    expect(isSignedByTrello(config, body, given)).toBe(false);
  });
});

describe('readTrelloAction', () => {
  const ids = { action: 'a1b2c3d4e5f6a7b8c9d00001', board: 'a1b2c3d4e5f6a7b8c9d00002', card: 'a1b2c3d4e5f6a7b8c9d00003', label: 'a1b2c3d4e5f6a7b8c9d00004', member: 'a1b2c3d4e5f6a7b8c9d00005' };
  const action = (type: string, data: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({ action: { id: ids.action, type, date: '2027-01-11T02:00:00.000Z', idMemberCreator: ids.member, data: { board: { id: ids.board }, card: { id: ids.card }, ...data }, ...over } });
  const facts = { actionId: ids.action, boardId: ids.board, memberId: ids.member, at: Date.parse('2027-01-11T09:00:00+07:00') };

  it('the fields OSS keeps with a card, by what they were before', () => {
    for (const [old, field] of Object.entries({ name: 'title', desc: 'description', closed: 'archived', dueComplete: 'complete', idBoard: 'card' })) {
      expect(readTrelloAction(action('updateCard', { old: { [old]: 'x', pos: 1 } }))).toEqual({ ...facts, what: { kind: 'card', cardId: ids.card, fields: [field] } });
    }
    for (const type of ['addMemberToCard', 'removeMemberFromCard']) expect(readTrelloAction(action(type))).toMatchObject({ what: { fields: ['members'] } });
    expect(readTrelloAction(action('moveCardFromBoard'))).toEqual({ ...facts, what: { kind: 'card', cardId: ids.card, fields: ['card'] } });
    // Y04: these come with their labels; and only this one says for sure that a card is deleted.
    for (const type of ['moveCardToBoard', 'copyCard']) expect(readTrelloAction(action(type))).toEqual({ ...facts, what: { kind: 'card', cardId: ids.card, fields: ['card'], arrived: true } });
    expect(readTrelloAction(action('deleteCard'))).toEqual({ ...facts, what: { kind: 'card', cardId: ids.card, fields: ['card', 'deleted'] } });
    for (const type of ['addLabelToCard', 'removeLabelFromCard']) expect(readTrelloAction(action(type, { label: { id: ids.label } }))).toMatchObject({ what: { kind: 'card', cardId: ids.card, labelId: ids.label } });
  });
  it('a label of the board itself', () => {
    expect(readTrelloAction(action('updateLabel', { label: { id: ids.label }, old: { name: 'x' } }))).toMatchObject({ what: { kind: 'label', labelId: ids.label, alert: 'changed' } });
    expect(readTrelloAction(action('deleteLabel', { label: { id: ids.label } }))).toMatchObject({ what: { kind: 'label', alert: 'deleted' } });
  });
  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['a list', []],
    ['no action', {}],
    ['a comment, also the bot’s own', action('commentCard', { text: '[OSS] x' })],
    ['a list or a due date', action('updateCard', { old: { idList: 'x', due: null } })],
    ['a key every object has', action('updateCard', { old: { constructor: 'x' } })],
    ['a new card: its labels come after it', action('createCard')],
    ['a copy of no card', action('copyCard', { card: { id: 'x' } })],
    ['no card', action('updateCard', { card: undefined, old: { name: 'x' } })],
    ['a card ID that is a path', action('updateCard', { card: { id: '../people/x' }, old: { name: 'x' } })],
    ['an action ID that is none', action('addMemberToCard', {}, { id: 'a/b' })],
    ['a label without an ID', action('addLabelToCard', { label: { name: 'ลับ' } })],
    ['another colour of a label', action('updateLabel', { label: { id: ids.label }, old: { color: 'red' } })],
    ['a new label', action('createLabel', { label: { id: ids.label } })],
  ])('%s says nothing', (_what, body) => {
    expect(readTrelloAction(body)).toBeUndefined();
  });
  it('a date that cannot be read is not guessed, nor who it was', () => {
    expect(readTrelloAction(action('addMemberToCard', {}, { date: 'เมื่อวาน', idMemberCreator: 5 }))).toEqual({ actionId: ids.action, boardId: ids.board, at: undefined, what: { kind: 'card', cardId: ids.card, fields: ['members'] } });
  });
});

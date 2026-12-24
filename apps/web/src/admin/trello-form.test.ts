// U09 — reading a board's own JSON export and planning its label map. Synthetic IDs and names only.
import { describe, expect, it } from 'vitest';
import { LABEL_MASTER } from '@gm/domain';
import { cleanTrelloId, labelsToCheck, planLabelSave, proposeInbox, proposeLabels, readBoardFile, trelloLabelName, type TrelloBoardFile } from './trello-form';

const hex = (n: number) => n.toString(16).padStart(24, '0');
const BOARD = hex(0xb0a2d);
const full = { ...Object.fromEntries(LABEL_MASTER.map((label, index) => [label.code, hex(index + 1)])) };
const fileOf = (over: Partial<TrelloBoardFile> = {}): TrelloBoardFile => ({ id: BOARD, name: 'GM Test', labels: LABEL_MASTER.map((label, index) => ({ id: hex(index + 1), name: label.trelloName })), members: [], lists: [], ...over });
const exported = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ id: BOARD, name: ' GM  Test ', labels: [{ id: hex(1), idBoard: BOARD, name: 'ลับ', color: 'black_dark' }], members: [{ id: hex(90), fullName: 'คนทดสอบ', username: 'tester' }], cards: [{ id: hex(500), name: 'การ์ดลับ', desc: 'ห้ามเก็บ' }], ...over });

describe('readBoardFile', () => {
  it('takes the board, its labels and members, and nothing of its cards', () => {
    const read = readBoardFile(exported());
    expect(read).toEqual({ file: { id: BOARD, name: 'GM Test', labels: [{ id: hex(1), name: 'ลับ', color: 'black_dark' }], members: [{ id: hex(90), name: 'คนทดสอบ', username: 'tester' }], lists: [] } });
    expect(JSON.stringify(read)).not.toMatch(/การ์ดลับ|ห้ามเก็บ/);
  });
  it('its open lists, and the one called “OSS Inbox” when there is exactly one (Y02)', () => {
    const lists = [{ id: hex(700), name: ' oss  inbox ' }, { id: hex(701), name: 'Doing' }, { id: hex(702), name: 'OSS Inbox', closed: true }];
    const read = readBoardFile(exported({ lists }));
    expect(read).toMatchObject({ file: { lists: [{ id: hex(700), name: 'oss inbox' }, { id: hex(701), name: 'Doing' }] } });
    expect('file' in read && proposeInbox(read.file)).toBe(hex(700));
    expect(proposeInbox(fileOf({ lists: [{ id: hex(1), name: 'OSS Inbox' }, { id: hex(2), name: 'OSS Inbox' }] }))).toBeUndefined();
    expect(proposeInbox(fileOf())).toBeUndefined();
  });
  it('a file without members can still be used for its labels', () => {
    expect(readBoardFile(exported({ members: undefined }))).toMatchObject({ file: { members: [] } });
  });
  it.each([
    ['not JSON', 'id,name\n1,2'],
    ['a list', '[]'],
    ['no board ID', exported({ id: 'abcd1234' })],
    ['no labels', exported({ labels: undefined })],
    ['null', 'null'],
  ])('%s is not a board', (_label, text) => expect(readBoardFile(text)).toHaveProperty('problem'));
  it('an entry without a usable ID is left out', () => {
    expect(readBoardFile(exported({ labels: [{ name: 'x' }, null, { id: hex(2), name: '' }] }))).toMatchObject({ file: { labels: [{ id: hex(2), name: '' }] } });
  });
});

describe('cleanTrelloId', () => {
  it('24 hex digits, spaces around and capitals forgiven; the short ID of a link is not one', () => {
    expect(cleanTrelloId(` ${BOARD.toUpperCase()} `)).toBe(BOARD);
    for (const wrong of ['', 'aBcD1234', `${BOARD}0`, 'z'.repeat(24)]) expect(cleanTrelloId(wrong)).toBeUndefined();
  });
});

describe('proposeLabels: by name, only to be confirmed', () => {
  it('fills every label whose name is on the board once', () => {
    expect(proposeLabels(fileOf(), {})).toEqual(full);
    expect(proposeLabels(fileOf({ labels: [{ id: hex(9), name: '  P1  ·  today ' }] }), {})).toEqual({ very_urgent: hex(9) });
  });
  it('two labels of one name: left to a person', () => {
    const twice = [...fileOf().labels, { id: hex(77), name: 'ลับ' }];
    expect(proposeLabels(fileOf({ labels: twice }), {})).not.toHaveProperty('confidential');
  });
  it('a label that is matched and still on the board stays, whatever its name is now', () => {
    const renamed = fileOf({ labels: [{ id: hex(50), name: 'Secret' }, { id: hex(51), name: 'ลับ' }] });
    expect(proposeLabels(renamed, { confidential: hex(50) })).toEqual({});
  });
  it('a label deleted on Trello is proposed again; one ID never stands for two', () => {
    expect(proposeLabels(fileOf({ labels: [{ id: hex(51), name: 'ลับ' }] }), { confidential: hex(50) })).toEqual({ confidential: hex(51) });
    expect(proposeLabels(fileOf({ labels: [{ id: hex(51), name: 'ลับ' }] }), { on_hold: hex(51) })).toEqual({});
  });
});

describe('planLabelSave', () => {
  it('says what is added, changed and taken out, and sends the whole map', () => {
    const plan = planLabelSave({ confidential: hex(1), on_hold: hex(2), wh300: hex(3) }, { confidential: hex(4), on_hold: '', fac16: hex(5), exp: '' });
    expect(plan.problems).toEqual({});
    expect(plan.map).toEqual({ confidential: hex(4), wh300: hex(3), fac16: hex(5) });
    expect(plan.changes.map(({ code, kind }) => [code, kind])).toEqual([['fac16', 'added'], ['confidential', 'changed'], ['on_hold', 'removed']]);
    expect(plan.missing).toBe(LABEL_MASTER.length - 3);
  });
  it('a wrong ID and one ID used twice are said at their fields; the same again is no change', () => {
    expect(planLabelSave({}, { wh300: 'short' }).problems).toHaveProperty('wh300');
    expect(Object.keys(planLabelSave({ wh300: hex(3) }, { fac16: hex(3) }).problems)).toEqual(['fac16']);
    expect(planLabelSave({ wh300: hex(3) }, { wh300: hex(3) }).changes).toEqual([]);
  });
  it('swapping two labels is allowed', () => {
    expect(planLabelSave({ wh300: hex(3), fac16: hex(4) }, { wh300: hex(4), fac16: hex(3) })).toMatchObject({ problems: {}, map: { wh300: hex(4), fac16: hex(3) } });
  });
});

describe('labelsToCheck', () => {
  it('those without an ID; with the file also those deleted, renamed or just proposed over another', () => {
    const { confidential: _missing, ...most } = full;
    expect(labelsToCheck(most, {}, undefined)).toEqual(['confidential']);
    const labels = fileOf().labels.filter((label) => label.id !== full.on_hold).map((label) => (label.id === full.wh300 ? { ...label, name: 'โกดังเก่า' } : label));
    expect(labelsToCheck(full, {}, fileOf({ labels }))).toEqual(['wh300', 'on_hold']);
    expect(labelsToCheck({}, full, fileOf())).toEqual([]);
  });
});

it('trelloLabelName: a label without a name is said by its colour', () => {
  expect(trelloLabelName({ id: hex(1), name: '', color: 'green_light' })).toBe('ไม่มีชื่อ (เขียวอ่อน)');
  expect(trelloLabelName({ id: hex(1), name: 'ลับ' })).toBe('ลับ (ไม่มีสี)');
});

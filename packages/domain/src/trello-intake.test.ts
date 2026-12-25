// Y04 — which cards become jobs, and where a job's card went. Synthetic IDs, people and words only.
import { describe, expect, it } from 'vitest';
import { LABEL_MASTER, cardChanged, cardPlace, movedCard, newCard, nextIncoming, seenCard, takenCard, type CardContext, type IncomingJob, type JobReading, type TrelloBoardFacts, type TrelloCardFacts } from './index';

const lid = (code: string, prefix = 'one') => `${prefix}${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const board = (boardId: string, prefix: string, active = true): TrelloBoardFacts => ({ boardId, name: boardId, active, labelIds: Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code, prefix)])), ownerPersonIds: [] });
const directory = { mA: { personId: 'gm.one@tdfb.co', isGm: true }, mS: { personId: 'staff@tdfb.co', isGm: false } };
const ONE: CardContext = { board: board('board0001', 'one'), directory };
const TWO: CardContext = { board: board('board0002', 'two'), directory };
const MADE = Date.parse('2027-01-11T09:00:00+07:00');
const idAt = (instant: number) => `${Math.floor(instant / 1000).toString(16).padStart(8, '0')}0000000000000001`;
const card = (over: Partial<TrelloCardFacts> & { readonly codes?: readonly string[] } = {}): TrelloCardFacts => {
  const { codes = ['assets_facility', 'asset_cleaning'], ...rest } = over;
  return { cardId: idAt(MADE), boardId: 'board0001', name: ' ล้าง แอร์ ', description: 'ชั้นสอง', labelIds: codes.map((code) => lid(code, rest.boardId === 'board0002' ? 'two' : 'one')), memberIds: ['mA', 'mS', 'nobody'], complete: false, archived: false, ...rest };
};
const CATEGORY = LABEL_MASTER.find((label) => label.group === 'category' && label.category === 'assets_facilities')!.code;
const OTHER = LABEL_MASTER.find((label) => label.group === 'category' && label.category !== 'assets_facilities')!.code;
const PLACE = LABEL_MASTER.find((label) => label.group === 'location')!;
const codes = [CATEGORY, 'asset_cleaning'];
const read = (given: TrelloCardFacts, since: number | undefined = MADE - 1000): JobReading => {
  const found = newCard(given, ONE, since);
  if (found.kind !== 'job') throw new Error(found.kind);
  return found.reading;
};

describe('newCard', () => {
  it('no category and no topic: nobody’s business, whatever else is on it', () => {
    for (const labels of [[], ['confidential'], ['urgent', 'on_hold']]) expect(newCard(card({ codes: labels }), ONE, undefined)).toEqual({ kind: 'leave' });
    expect(newCard({ ...card({ codes: [] }), labelIds: ['teamlabel1'] }, ONE, undefined)).toEqual({ kind: 'leave' });
  });
  it('a category, or a topic alone, makes it a job since it was made (D-TP-19/51)', () => {
    expect(newCard(card({ codes }), ONE, MADE)).toMatchObject({ kind: 'job', early: false, reading: { title: 'ล้าง แอร์', category: 'assets_facilities', topic: 'asset_cleaning', createdAt: MADE, members: { assigneeId: 'gm.one@tdfb.co', relatedPersonIds: ['staff@tdfb.co'], unmappedMemberIds: ['nobody'] } } });
    expect(newCard(card({ codes: ['asset_cleaning'] }), ONE, MADE)).toMatchObject({ kind: 'job', reading: { fillCategoryLabel: CATEGORY } });
  });
  it('made before the board was first looked at: open ones come in quietly, finished ones stay history (D-TP-25)', () => {
    for (const since of [undefined, MADE + 1000]) {
      expect(newCard(card({ codes }), ONE, since)).toMatchObject({ kind: 'job', early: true });
      expect(newCard(card({ codes, complete: true }), ONE, since)).toEqual({ kind: 'leave' });
      expect(newCard(card({ codes, complete: true, archived: true }), ONE, since)).toEqual({ kind: 'leave' });
    }
    // An ID that says nothing of when.
    expect(newCard(card({ codes, cardId: 'card0001', complete: true }), ONE, MADE)).toEqual({ kind: 'leave' });
  });
  it('made since and finished before OSS saw it: work all the same; thrown away: not', () => {
    for (const archived of [false, true]) expect(newCard(card({ codes, complete: true, archived }), ONE, MADE)).toMatchObject({ kind: 'job', early: false });
    expect(newCard(card({ codes, archived: true }), ONE, MADE)).toEqual({ kind: 'leave' });
  });
  it('labels nobody can read, or no name: for people, with every reason; the name of a secret one is not taken along', () => {
    expect(newCard(card({ codes: [CATEGORY, OTHER] }), ONE, MADE)).toEqual({ kind: 'unclassified', problems: ['MULTIPLE_CATEGORIES'], isConfidential: false, title: 'ล้าง แอร์' });
    expect(newCard(card({ codes: [CATEGORY, OTHER, 'confidential'] }), ONE, MADE)).toEqual({ kind: 'unclassified', problems: ['MULTIPLE_CATEGORIES'], isConfidential: true });
    expect(newCard(card({ codes, name: '  ' }), ONE, MADE)).toEqual({ kind: 'unclassified', problems: ['NO_TITLE'], isConfidential: false });
    for (const ended of [{ complete: true }, { archived: true }, { complete: true, archived: true }]) expect(newCard(card({ codes: [CATEGORY, OTHER], ...ended }), ONE, MADE)).toEqual({ kind: 'leave' });
  });
});

describe('takenCard', () => {
  const jobOf = (reading: JobReading, locationId?: string): IncomingJob => ({ title: reading.title, description: reading.description, status: 'queued', isConfidential: reading.isConfidential, category: reading.category, topic: reading.topic, priority: reading.priority, locationId, teamLabels: reading.teamLabels, assigneeId: reading.members.assigneeId, relatedPersonIds: reading.members.relatedPersonIds });
  const next = (given: TrelloCardFacts, locationId?: string) => {
    const reading = read(given);
    const job = jobOf(reading, locationId);
    const taken = takenCard(given, ONE, reading, { title: reading.title, locationId, personIds: ['gm.one@tdfb.co', 'staff@tdfb.co'] });
    return { taken, step: nextIncoming(job, [{ main: true, card: given, context: ONE, ...taken, touched: {} }], { isGm: () => true, changedInOss: {}, refused: [] }) };
  };
  it('nothing is left to take in of a plain card, also with a place OSS has', () => {
    expect(next(card({ codes })).step).toBeUndefined();
    expect(next(card({ codes: ['asset_cleaning'] })).step).toBeUndefined();
    expect(next(card({ codes: [...codes, 'urgent', PLACE.code] }), PLACE.group === 'location' ? PLACE.locationId : '').step).toBeUndefined();
  });
  it('done, `Hold` and a place OSS does not have are left for the way back and its rules', () => {
    expect(next(card({ codes, complete: true })).step).toMatchObject({ action: { type: 'accept_request', personId: 'gm.one@tdfb.co' } });
    expect(next(card({ codes: [...codes, 'on_hold'] })).step).toMatchObject({ action: { type: 'hold_request' } });
    expect(next(card({ codes: [...codes, PLACE.code] })).step).toMatchObject({ action: { type: 'set_location' }, about: 'location' });
  });
  it('of a secret card no words are remembered', () => {
    const { taken, step } = next(card({ codes: [...codes, 'confidential'] }));
    expect(step).toBeUndefined();
    expect(JSON.stringify(taken)).not.toMatch(/แอร์|ชั้นสอง/);
    expect(taken.sent).toMatchObject({ isConfidential: true, labelCodes: expect.arrayContaining(['confidential']) });
  });
});

describe('a job’s card later on', () => {
  const seen = seenCard(card({ codes }), ONE, true);
  it('changed since it was looked at, or not', () => {
    expect(cardChanged(seen, card({ codes }), ONE)).toBe(false);
    for (const change of [{ name: 'อื่น' }, { complete: true }, { archived: true }, { memberIds: [] }, { description: '' }]) expect(cardChanged(seen, card({ codes, ...change }), ONE)).toBe(true);
    expect(cardChanged(undefined, card({ codes }), ONE)).toBe(true);
    // Another list, a due date, a label of the team’s own, a member nobody is bound to: nothing to OSS.
    expect(cardChanged(seen, { ...card({ codes }), dueAt: MADE, memberIds: ['mA', 'mS'], labelIds: [...card({ codes }).labelIds, 'teamlabel1'] }, ONE)).toBe(false);
  });
  it('here, moved along with its job, or gone', () => {
    const boards = [ONE.board, TWO.board, board('board0003', 'three', false)];
    const at = { boardId: 'board0001', main: true, otherBoardIds: [] };
    expect(cardPlace(at, undefined, boards)).toBe('gone');
    expect(cardPlace(at, { boardId: 'board0001' }, boards)).toBe('here');
    expect(cardPlace(at, { boardId: 'board0002' }, boards)).toBe('moved');
    expect(cardPlace({ ...at, main: false }, { boardId: 'board0002' }, boards)).toBe('gone');
    expect(cardPlace({ ...at, otherBoardIds: ['board0002'] }, { boardId: 'board0002' }, boards)).toBe('gone');
    expect(cardPlace(at, { boardId: 'board0003' }, boards)).toBe('gone');
    expect(cardPlace(at, { boardId: 'elsewhere1' }, boards)).toBe('gone');
  });
  it('labels Trello dropped on the way were taken off by nobody; `ลับ` put on meanwhile counts; people and words go on', () => {
    const sent = { ...seen, labelCodes: codes };
    const there = card({ boardId: 'board0002', codes: ['confidential'], name: 'ชื่อใหม่', memberIds: ['mA'] });
    const moved = movedCard({ sent, seen }, there, TWO);
    expect(moved.seen).toMatchObject({ labelCodes: [], personIds: ['gm.one@tdfb.co', 'staff@tdfb.co'], title: 'ล้าง แอร์' });
    expect(moved.sent?.labelCodes).toEqual([]);
    expect(moved.seen?.ids).toEqual({ 'gm.one@tdfb.co': 'mA', 'staff@tdfb.co': 'mS' });
    const job: IncomingJob = { title: 'ล้าง แอร์', description: 'ชั้นสอง', status: 'queued', isConfidential: false, category: 'assets_facilities', topic: 'asset_cleaning', priority: 'normal', teamLabels: [], assigneeId: 'gm.one@tdfb.co', relatedPersonIds: ['staff@tdfb.co'] };
    const step = (codes: readonly string[]) => nextIncoming(job, [{ main: true, card: card({ boardId: 'board0002', codes, name: 'ชื่อใหม่', memberIds: ['mA'] }), context: TWO, sent: moved.sent!, seen: moved.seen!, touched: {} }], { isGm: () => true, changedInOss: {}, refused: [] });
    expect(step(['confidential'])).toMatchObject({ action: { type: 'mark_confidential' } });
    expect(step([])).toMatchObject({ action: { type: 'remove_related_person' } });
    expect(movedCard({}, there, TWO)).toEqual({});
  });
});

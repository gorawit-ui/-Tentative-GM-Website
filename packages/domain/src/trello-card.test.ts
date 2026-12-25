// Y01 — one Trello card ↔ one job. Synthetic IDs, people and words only.
import { describe, expect, it } from 'vitest';
import {
  LABEL_MASTER,
  REQUEST_STATUSES,
  cardDifferences,
  cardFor,
  cardUpdate,
  descriptionText,
  linkedRequestId,
  readCard,
  type CardContext,
  type CardJob,
  type TrelloCardFacts,
} from './index';

const BOARD = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const lid = (code: string) => `lbl${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const labelIds = Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code)]));
const GM = 'gm.one@tdfb.co';
const SECOND = 'gm.two@tdfb.co';
const STAFF = 'staff@tdfb.co';
const context: CardContext = {
  board: { boardId: BOARD, name: 'GM Main', active: true, labelIds, ownerPersonIds: [GM] },
  directory: { member0001: { personId: GM, isGm: true }, member0002: { personId: SECOND, isGm: true }, member0003: { personId: STAFF, isGm: false } },
};
const without = (...codes: string[]): CardContext => ({ ...context, board: { ...context.board, labelIds: Object.fromEntries(Object.entries(labelIds).filter(([code]) => !codes.includes(code))) } });
const URL = 'https://gm-dev.example.test/requests/req-1';
const job = (over: Partial<CardJob> = {}): CardJob => ({
  url: URL, requestNumber: 'GM-0001', title: 'ซ่อมแอร์ห้องประชุม', description: 'น้ำหยด\nชั้น 2', category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', locationId: 'loc-fac17',
  isConfidential: false, teamLabels: [], status: 'in_progress', personIds: [GM, STAFF], ...over,
});
const card = (over: Partial<TrelloCardFacts> = {}): TrelloCardFacts => ({
  cardId: '5f000000aaaaaaaaaaaaaaaa', boardId: BOARD, name: 'ซ่อมแอร์ห้องประชุม', description: 'น้ำหยด\nชั้น 2', complete: false, archived: false,
  labelIds: ['asset_building', 'asset_maintenance', 'urgent', 'fac17'].map(lid), memberIds: ['member0001', 'member0003'], ...over,
});
const labelled = (...codes: string[]) => card({ labelIds: codes.map(lid) });
/** The card as Trello keeps it once `job` was written to it. */
const written = (from: CardJob, on: CardContext = context, before?: TrelloCardFacts): TrelloCardFacts => {
  const { name, description, labelIds: labels, memberIds, complete, archived } = cardFor(from, on, before);
  return card({ name, description, labelIds: labels, memberIds, complete, archived });
};

describe('readCard: what a card says', () => {
  it('title, text, labels by ID, members, complete, archive, due date and when it was made', () => {
    expect(readCard(card({ name: '  ซ่อมแอร์ \n ห้องประชุม ', dueAt: 1_800_000_000_000 }), context)).toEqual({
      kind: 'job', createdAt: 0x5f000000 * 1000, title: 'ซ่อมแอร์ ห้องประชุม', description: 'น้ำหยด\nชั้น 2', category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', locationId: 'loc-fac17',
      isConfidential: false, teamLabels: [], onHold: false, dueAt: 1_800_000_000_000, complete: false, archived: false,
      members: { assigneeId: GM, handlerId: undefined, relatedPersonIds: [STAFF], confidentialGrantIds: undefined, pendingConfirmationIds: [], unmappedMemberIds: [] },
    });
  });
  it('labels count by the board’s own ID: another board’s, or one the team made itself, say nothing', () => {
    expect(readCard(card({ labelIds: ['otherBoardLabel1', lid('asset_building')] }), context)).toMatchObject({ kind: 'job', category: 'assets_facilities', priority: 'normal' });
    expect(readCard(card({ labelIds: ['otherBoardLabel1'] }), context)).toEqual({ kind: 'not_synced' });
  });
  it('the topic alone is enough; the category label is to be put on the card (D-TP-51)', () => {
    const read = readCard(labelled('asset_maintenance'), context);
    expect(read).toMatchObject({ kind: 'job', category: 'assets_facilities', topic: 'asset_maintenance', fillCategoryLabel: 'asset_building' });
  });
  it('no category and no topic: a private card, of which nothing is taken along (D-TP-5)', () => {
    expect(readCard(labelled('urgent', 'confidential'), context)).toEqual({ kind: 'not_synced' });
    expect(readCard(card({ labelIds: [], name: '' }), context)).toEqual({ kind: 'not_synced' });
  });
  it('a card of a job whose category was taken off goes to “ยังไม่ระบุประเภท”, not out of sight', () => {
    expect(readCard(labelled('urgent'), context, { relatedPersonIds: [] })).toEqual({ kind: 'unclassified', problems: ['NO_CATEGORY'] });
  });
  it('labels that break a rule, or no name: every reason', () => {
    expect(readCard(card({ labelIds: ['asset_building', 'gov_fda', 'urgent', 'important'].map(lid), name: ' ' }), context)).toEqual({ kind: 'unclassified', problems: ['TOPIC_PARENT_MISMATCH', 'MULTIPLE_PRIORITIES', 'NO_TITLE'] });
  });
  it('a card is read only through its own board', () => {
    expect(() => readCard(card({ boardId: 'b1b2c3d4e5f6a7b8c9d0e1f2' }), context)).toThrow(expect.objectContaining({ code: 'CARD_BOARD_MISMATCH' }));
    expect(() => cardDifferences(job(), card({ boardId: 'b1b2c3d4e5f6a7b8c9d0e1f2' }), context)).toThrow(expect.objectContaining({ code: 'CARD_BOARD_MISMATCH' }));
  });
  it('members nobody is bound to are reported and get nothing; a new one on a confidential card waits (D-TP-29)', () => {
    const read = readCard(card({ labelIds: [lid('asset_building'), lid('confidential')], memberIds: ['member0001', 'member0003', 'memberXXXX'] }), context);
    expect(read).toMatchObject({ kind: 'job', isConfidential: true, members: { relatedPersonIds: [STAFF], confidentialGrantIds: [], pendingConfirmationIds: [STAFF], unmappedMemberIds: ['memberXXXX'] } });
  });
  it('the second GM of the job stays the second GM (D-TP-59)', () => {
    const read = readCard(card({ memberIds: ['member0002', 'member0001', 'member0003'] }), context, { assigneeId: GM, handlerId: SECOND, relatedPersonIds: [STAFF] });
    expect(read).toMatchObject({ members: { assigneeId: GM, handlerId: SECOND, relatedPersonIds: [STAFF] } });
  });
  it('an ID that is not Trello’s own says nothing of when', () => expect(readCard(card({ cardId: 'card0001' }), context)).not.toHaveProperty('createdAt'));
});

describe('cardFor: what the card of a job should be', () => {
  it('a new card: the title, the text with the way back, label IDs of this board, members with the owner first', () => {
    expect(cardFor(job(), context)).toEqual({
      name: 'ซ่อมแอร์ห้องประชุม', description: `น้ำหยด\nชั้น 2\n\n---\nGM One Stop Service: ${URL}`, labelIds: ['asset_building', 'asset_maintenance', 'urgent', 'fac17'].map(lid),
      memberIds: ['member0001', 'member0003'], complete: false, archived: false, missingLabelCodes: [], unboundPersonIds: [],
    });
  });
  it.each([
    ['queued', false, false, false], ['in_progress', false, false, false], ['waiting', false, false, false], ['on_hold', false, false, true],
    ['completed', true, false, false], ['cancelled', false, true, false],
  ] as const)('%s → complete %s, archived %s, Hold %s (D-TP-8/28)', (status, complete, archived, hold) => {
    const made = cardFor(job({ status }), context);
    expect([made.complete, made.archived, made.labelIds.includes(lid('on_hold'))]).toEqual([complete, archived, hold]);
  });
  it('covers every status there is', () => expect(REQUEST_STATUSES).toHaveLength(6));
  it('says what it could not put on the card: a label the board lacks, people without a member', () => {
    expect(cardFor(job({ personIds: ['new@tdfb.co', GM] }), without('urgent'))).toMatchObject({ missingLabelCodes: ['urgent'], unboundPersonIds: ['new@tdfb.co'], memberIds: ['member0001'] });
  });
  it('keeps what is not OSS’s on the card: the team’s own labels, members nobody is bound to', () => {
    const made = cardFor(job(), context, card({ labelIds: ['ownLabel01', lid('gov_compliance'), lid('urgent')], memberIds: ['memberXXXX', 'member0002', 'member0001'] }));
    expect(made.labelIds).toEqual(['ownLabel01', ...['urgent', 'asset_building', 'asset_maintenance', 'fac17'].map(lid)]);
    expect(made.memberIds).toEqual(['memberXXXX', 'member0001', 'member0003']);
  });
  it('a finished card that was archived stays archived; one of a cancelled job keeps its tick (D-TP-28)', () => {
    expect(cardFor(job({ status: 'completed' }), context, card({ complete: true, archived: true }))).toMatchObject({ complete: true, archived: true });
    expect(cardFor(job({ status: 'cancelled' }), context, card({ complete: true }))).toMatchObject({ complete: true, archived: true });
    expect(cardFor(job(), context, card({ complete: true, archived: true }))).toMatchObject({ complete: false, archived: false });
  });
  it('confidential: a new card gives the number and the way back, not the title or the text', () => {
    const made = cardFor(job({ isConfidential: true }), context);
    expect(made).toMatchObject({ name: 'งานภายใน GM-0001', description: `GM One Stop Service: ${URL}` });
    expect(made.labelIds).toContain(lid('confidential'));
    expect(JSON.stringify(made)).not.toMatch(/แอร์|น้ำหยด/);
  });
});

describe('the way back to OSS in the text of a card', () => {
  it('is not part of the text, wherever a person or Trello left it', () => {
    const { description } = cardFor(job(), context);
    expect(descriptionText(description)).toBe('น้ำหยด\nชั้น 2');
    expect(descriptionText(`${description}\nเพิ่มเติม: นัดช่างแล้ว`)).toBe('น้ำหยด\nชั้น 2\nเพิ่มเติม: นัดช่างแล้ว');
    expect(descriptionText(`น้ำหยด\r\n\r\n---\r\nGM One Stop Service: [${URL}](${URL} "smartCard-inline")\r\n`)).toBe('น้ำหยด');
    expect(descriptionText(`GM One Stop Service: ${URL}`)).toBeUndefined();
    expect(descriptionText('---\nของทีมเอง')).toBe('---\nของทีมเอง');
  });
  it('names the job, for finding a card whose creation got no answer', () => {
    expect(linkedRequestId(cardFor(job(), context).description)).toBe('req-1');
    expect(linkedRequestId(`GM One Stop Service: [${URL}](${URL} "smartCard-inline")`)).toBe('req-1');
    expect(linkedRequestId(`ดู ${URL}`)).toBeUndefined();
    expect(linkedRequestId('')).toBeUndefined();
  });
});

describe('a card and its job in step: nothing left to do, so no loop', () => {
  it.each([
    ['every status', REQUEST_STATUSES.map((status) => job({ status }))],
    ['nothing optional', [job({ description: undefined, topic: undefined, locationId: undefined, priority: 'normal', personIds: [] })]],
    ['HR, a place without a label, another team', [job({ teamLabels: ['HR', 'ACC'], locationId: 'loc-new' })]],
    ['confidential', [job({ isConfidential: true })]],
  ])('%s', (_label, jobs) => {
    for (const one of jobs) {
      expect(cardDifferences(one, written(one), context)).toEqual([]);
      expect(cardUpdate(one, written(one), context)).toEqual({});
    }
  });
  it('writing twice is writing once, on any card', () => {
    const before = card({ name: 'x', labelIds: ['ownLabel01', lid('gov_compliance'), lid('confidential')], memberIds: ['memberXXXX', 'member0002'], complete: true, archived: true });
    expect(cardUpdate(job(), written(job(), context, before), context)).toEqual({});
  });
  it('order, spaces and how Trello shows the link are no difference', () => {
    const same = written(job());
    expect(cardDifferences(job(), { ...same, name: ` ${same.name} `, labelIds: [...same.labelIds].reverse(), memberIds: [...same.memberIds].reverse(), description: `น้ำหยด\nชั้น 2\n\n---\nGM One Stop Service: [${URL}](${URL} "x")` }, context)).toEqual([]);
  });
  it('what the board cannot say is no difference: a missing label does not end a hold', () => {
    const held = job({ status: 'on_hold', priority: 'urgent' });
    const board = without('on_hold', 'urgent');
    expect(cardDifferences(held, written(held, board), board)).toEqual([]);
  });
});

describe('cardDifferences / cardUpdate: only what is different', () => {
  const same = written(job());
  const swap = (from: string, to?: string) => ({ labelIds: [...same.labelIds.filter((id) => id !== lid(from)), ...(to === undefined ? [] : [lid(to)])] });
  it.each([
    ['title', { name: 'ซ่อมแอร์ห้องอื่น' }], ['description', { description: 'น้ำไม่หยดแล้ว' }], ['category', swap('asset_building')], ['topic', swap('asset_maintenance', 'asset_it')],
    ['priority', swap('urgent')], ['location', swap('fac17', 'fac16')], ['team', swap('', 'team_hr')], ['hold', swap('', 'on_hold')],
    ['members', { memberIds: ['member0001'] }], ['complete', { complete: true }], ['archived', { archived: true }],
  ] as const)('%s', (field, change) => {
    const changed = { ...same, ...change };
    expect(cardDifferences(job(), changed, context)).toEqual([field]);
    const update = cardUpdate(job(), changed, context);
    expect(Object.keys(update)).toHaveLength(1);
    expect(cardDifferences(job(), { ...changed, ...update }, context)).toEqual([]);
  });
  it('ลับ just put on the card is heard of, and never taken off by OSS unless an Admin did (C3)', () => {
    const marked = { ...same, ...swap('', 'confidential') };
    expect(cardDifferences(job(), marked, context)).toEqual(['confidential']);
    expect(cardUpdate(job(), marked, context)).toEqual({});
    expect(cardUpdate(job({ confidentialRemoved: true }), marked, context)).toEqual({ labelIds: same.labelIds });
  });
  it('a lost way back is put back, but is no change of the text', () => {
    const lost = { ...same, description: 'น้ำหยด\nชั้น 2' };
    expect(cardDifferences(job(), lost, context)).toEqual([]);
    expect(cardUpdate(job(), lost, context)).toEqual({ description: same.description });
  });
  it('confidential: the title and text on the card are left alone, and OSS’s are never sent', () => {
    const secret = job({ isConfidential: true });
    const theirs = { ...written(secret), name: 'ชื่อที่ทีมตั้งเอง', description: 'ข้อความเดิม' };
    expect(cardDifferences(secret, theirs, context)).toEqual([]);
    expect(cardUpdate(secret, theirs, context)).toEqual({ description: `ข้อความเดิม\n\n---\nGM One Stop Service: ${URL}` });
  });
});

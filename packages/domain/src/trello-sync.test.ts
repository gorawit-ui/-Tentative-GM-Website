// Y02 — OSS → Trello rules. Synthetic IDs, people and words only.
import { describe, expect, it } from 'vitest';
import {
  LABEL_MASTER,
  boardProblem,
  cardFor,
  cardSync,
  eventComment,
  mentionedOwners,
  planBoardInbox,
  planJobCards,
  repairDetailsComment,
  sameSentCard,
  sentCard,
  type CardContext,
  type CardJob,
  type JobCardsInput,
  type SentCard,
  type TrelloBoardFacts,
  type TrelloCardFacts,
} from './index';

const lid = (code: string, prefix = 'lbl') => `${prefix}${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const labelIds = Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code)]));
const A = 'gm.one@tdfb.co';
const B = 'gm.two@tdfb.co';
const C = 'gm.three@tdfb.co';
const STAFF = 'staff@tdfb.co';
const board = (boardId: string, ownerPersonIds: readonly string[], over: Partial<TrelloBoardFacts> = {}): TrelloBoardFacts => ({ boardId, name: boardId, active: true, labelIds, ownerPersonIds, inboxListId: `${boardId}list`, ...over });
const ONE = board('board0001', [A]);
const TWO = board('board0002', [B]);
const boards = [ONE, TWO];
const job = (over: Partial<JobCardsInput> = {}): JobCardsInput => ({ status: 'queued', isConfidential: false, category: 'assets_facilities', createdById: A, assigneeId: A, relatedPersonIds: [], allowedBoardIds: [], links: [], ...over });
const live = (boardId: string, main = true) => ({ boardId, state: 'live' as const, main });

describe('planJobCards: one card per owner’s board (D-TP-52)', () => {
  it('the main owner’s board, with the related people on the card', () => {
    expect(planJobCards(job({ relatedPersonIds: [STAFF] }), boards)).toEqual({ cards: [{ boardId: 'board0001', main: true, personIds: [A, STAFF] }], blocked: [], retire: [], noBoard: false });
  });
  it('a second owner on another board: a card each; on the same board, or with none: one card, both on it', () => {
    expect(planJobCards(job({ handlerId: B }), boards).cards).toEqual([
      { boardId: 'board0001', main: true, personIds: [A] },
      { boardId: 'board0002', main: false, personIds: [B] },
    ]);
    expect(planJobCards(job({ handlerId: B }), [board('board0001', [A, B])]).cards).toEqual([{ boardId: 'board0001', main: true, personIds: [A, B] }]);
    expect(planJobCards(job({ handlerId: C }), boards).cards).toEqual([{ boardId: 'board0001', main: true, personIds: [A, C] }]);
  });
  it('the board chosen when the job was made counts while its owner has it (D-TP-30)', () => {
    const chosen = { boardId: 'board0002', assigneeId: A };
    expect(planJobCards(job({ chosen }), boards).cards.map((card) => card.boardId)).toEqual(['board0002']);
    // Given to someone with a board of their own: there, and the old card is archived.
    expect(planJobCards(job({ chosen: { boardId: 'board0001', assigneeId: A }, assigneeId: B, links: [live('board0001')] }), boards)).toMatchObject({ cards: [{ boardId: 'board0002', main: true, personIds: [B] }], retire: ['board0001'] });
    // To someone without one, or to nobody: it stays where it is.
    for (const assigneeId of [C, undefined]) {
      expect(planJobCards(job({ chosen: { boardId: 'board0001', assigneeId: A }, assigneeId, links: [{ ...live('board0001'), state: 'retired' }, live('board0002')] }), boards)).toMatchObject({ cards: [{ boardId: 'board0002', main: true }], retire: [] });
    }
  });
  it('an owner with no board: the creator’s; nobody has one: no card, and it says so', () => {
    expect(planJobCards(job({ assigneeId: C }), boards).cards).toEqual([{ boardId: 'board0001', main: true, personIds: [C] }]);
    expect(planJobCards(job({ assigneeId: C, createdById: C }), boards)).toEqual({ cards: [], blocked: [], retire: [], noBoard: true });
  });
  it('a board without its “OSS Inbox”, its labels, or switched off gets no card; the second owner is on the main one meanwhile', () => {
    for (const [over, reason] of [
      [{ inboxListId: undefined }, 'BOARD_NOT_READY'],
      [{ labelIds: {} }, 'BOARD_NOT_READY'],
      [{ active: false }, 'BOARD_OFF'],
    ] as const) {
      expect(planJobCards(job({ handlerId: B }), [ONE, board('board0002', [B], over)])).toEqual({ cards: [{ boardId: 'board0001', main: true, personIds: [A, B] }], blocked: [{ boardId: 'board0002', reason }], retire: [], noBoard: false });
    }
    // Any other missing label is no reason (D-TP-64).
    const { urgent: _urgent, ...rest } = labelIds;
    expect(boardProblem(board('board0001', [], { labelIds: rest }), { category: 'assets_facilities', isConfidential: false })).toBeUndefined();
    const { confidential: _confidential, ...open } = labelIds;
    expect(boardProblem(board('board0001', [], { labelIds: open }), { category: 'assets_facilities', isConfidential: true })).toBe('BOARD_NOT_READY');
  });
  it('a card that is there needs no list any more; on a board switched off it is neither written nor archived', () => {
    expect(planJobCards(job({ links: [live('board0001')] }), [board('board0001', [A], { inboxListId: undefined })]).cards).toHaveLength(1);
    expect(planJobCards(job({ links: [live('board0001')] }), [board('board0001', [A], { active: false })])).toEqual({ cards: [], blocked: [{ boardId: 'board0001', reason: 'BOARD_OFF' }], retire: [], noBoard: false });
    expect(planJobCards(job({ assigneeId: B, links: [live('board0001')] }), [board('board0001', [A], { active: false }), TWO])).toMatchObject({ cards: [{ boardId: 'board0002' }], retire: [] });
  });
  it('confidential: a further board only when a GM said so; where it is, it stays until then', () => {
    const secret = job({ isConfidential: true, allowedBoardIds: ['board0001'] });
    expect(planJobCards(secret, boards).cards).toHaveLength(1);
    expect(planJobCards({ ...secret, handlerId: B }, boards)).toEqual({ cards: [{ boardId: 'board0001', main: true, personIds: [A, B] }], blocked: [{ boardId: 'board0002', reason: 'NEEDS_CONFIRMATION' }], retire: [], noBoard: false });
    expect(planJobCards({ ...secret, handlerId: B, allowedBoardIds: ['board0001', 'board0002'] }, boards).cards).toHaveLength(2);
    // Given away: the old card stays, without its old owner, until the new board is allowed.
    expect(planJobCards({ ...secret, assigneeId: B, links: [live('board0001')] }, boards)).toEqual({ cards: [{ boardId: 'board0001', main: true, personIds: [] }], blocked: [{ boardId: 'board0002', reason: 'NEEDS_CONFIRMATION' }], retire: [], noBoard: false });
    // Made confidential while on two boards: both cards are there already.
    expect(planJobCards({ ...secret, handlerId: B, links: [live('board0001'), live('board0002', false)] }, boards).cards).toHaveLength(2);
  });
  it('confidential: related people are on the card only once they may read the job', () => {
    const secret = job({ isConfidential: true, allowedBoardIds: ['board0001'], relatedPersonIds: [STAFF, C] });
    expect(planJobCards(secret, boards).cards[0]!.personIds).toEqual([A]);
    expect(planJobCards({ ...secret, confidentialGrantIds: [C] }, boards).cards[0]!.personIds).toEqual([A, C]);
  });
  it('a job that ended gets no first card, and its cards stay where they are', () => {
    for (const status of ['completed', 'cancelled'] as const) {
      expect(planJobCards(job({ status }), boards)).toEqual({ cards: [], blocked: [], retire: [], noBoard: false });
      expect(planJobCards(job({ status, handlerId: B, links: [live('board0001'), live('board0002', false)] }), boards)).toMatchObject({ cards: [{ boardId: 'board0001' }, { boardId: 'board0002' }], retire: [] });
    }
  });
  it('the second owner gone: their card is archived; a lost card is not made again', () => {
    expect(planJobCards(job({ links: [live('board0001'), live('board0002', false)] }), boards)).toMatchObject({ cards: [{ boardId: 'board0001' }], retire: ['board0002'] });
    expect(planJobCards(job({ links: [{ ...live('board0001'), state: 'lost' }] }), boards)).toEqual({ cards: [], blocked: [{ boardId: 'board0001', reason: 'CARD_LOST' }], retire: [], noBoard: false });
  });
});

const context: CardContext = { board: ONE, directory: { member0001: { personId: A, isGm: true }, member0002: { personId: B, isGm: true } } };
const cardJob = (over: Partial<CardJob> = {}): CardJob => ({
  url: 'https://gm-dev.example.test/requests/req-1', requestNumber: 'GM-0001', title: 'ซ่อมแอร์', description: 'น้ำหยด', category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent',
  isConfidential: false, teamLabels: [], status: 'in_progress', personIds: [A], ...over,
});
const written = (from: CardJob, over: Partial<TrelloCardFacts> = {}): TrelloCardFacts => {
  const { name, description, labelIds: labels, memberIds, complete, archived } = cardFor(from, context);
  return { cardId: '5f000000aaaaaaaaaaaaaaaa', boardId: ONE.boardId, name, description, labelIds: labels, memberIds, complete, archived, ...over };
};
const LINK = 'GM One Stop Service: https://gm-dev.example.test/requests/req-1';

describe('cardSync: only what OSS changed since it last wrote', () => {
  const before = cardJob();
  const sent = sentCard(before);
  it('nothing changed in OSS: nothing is written, whatever people did on the card', () => {
    const touched = written(before, { name: 'ชื่อที่ทีมแก้', description: `ข้อความใหม่\n\n---\n${LINK}`, labelIds: [lid('asset_building'), lid('fac17'), 'teamlabel01'], memberIds: ['member0002', 'memberzzzz'], complete: true });
    expect(cardSync(before, sent, touched, context)).toEqual({});
    expect(sameSentCard(sent, sentCard(before))).toBe(true);
  });
  it('one thing changed in OSS: that alone, over what people did elsewhere on the card', () => {
    const touched = written(before, { name: 'ชื่อที่ทีมแก้', labelIds: [...written(before).labelIds.filter((id) => id !== lid('urgent')), lid('important'), 'teamlabel01'], memberIds: ['member0002', 'memberzzzz'] });
    expect(cardSync(cardJob({ status: 'on_hold' }), sent, touched, context)).toEqual({ labelIds: [...touched.labelIds, lid('on_hold')] });
    expect(cardSync(cardJob({ personIds: [B] }), sent, touched, context)).toEqual({});
    expect(cardSync(cardJob({ personIds: [A, B] }), sent, touched, context)).toEqual({ memberIds: ['member0002', 'memberzzzz', 'member0001'] });
    expect(cardSync(cardJob({ title: 'ซ่อมแอร์ใหม่' }), sent, touched, context)).toEqual({ name: 'ซ่อมแอร์ใหม่' });
    expect(cardSync(cardJob({ priority: 'normal' }), sent, touched, context)).toEqual({ labelIds: touched.labelIds.filter((id) => id !== lid('important')) });
  });
  it('another topic and category replace the old labels; members of the job follow, others stay', () => {
    const next = cardJob({ category: 'documents_admin', topic: undefined, personIds: [B] });
    const card = written(before, { memberIds: ['member0001', 'memberzzzz'] });
    const change = cardSync(next, sent, card, context);
    expect(change.labelIds).toEqual([lid('urgent'), lid(LABEL_MASTER.find((label) => label.group === 'category' && label.category === 'documents_admin')!.code)]);
    expect(change.memberIds).toEqual(['memberzzzz', 'member0002']);
  });
  it('done, cancelled, opened again (D-TP-28)', () => {
    const card = written(before);
    const done = cardJob({ status: 'completed' });
    expect(cardSync(done, sent, card, context)).toEqual({ complete: true });
    const cancelled = cardJob({ status: 'cancelled' });
    expect(cardSync(cancelled, sent, card, context)).toEqual({ archived: true });
    const afterDone = sentCard(done, sent);
    expect(sentCard(cancelled, afterDone)).toMatchObject({ complete: true, archived: true });
    expect(cardSync(before, sentCard(cancelled, afterDone), { ...card, complete: true, archived: true }, context)).toEqual({ complete: false, archived: false });
    // Archived by a person after it was done: OSS has nothing to say about that.
    expect(cardSync(done, afterDone, { ...card, complete: true, archived: true }, context)).toEqual({});
  });
  it('a card OSS archived when the job left the board is opened again when it comes back', () => {
    expect(cardSync(before, { ...sent, archived: true }, written(before, { archived: true }), context)).toEqual({ archived: false });
  });
  it('made confidential in OSS: the words OSS gave the card go, words written on Trello stay (Q-TP-18)', () => {
    const secret = cardJob({ isConfidential: true });
    expect(cardSync(secret, sent, written(before), context)).toEqual({ name: 'งานภายใน GM-0001', description: LINK, labelIds: [...written(before).labelIds, lid('confidential')] });
    const own = written(before, { name: 'คำของทีม', description: `ของทีม\n\n---\n${LINK}` });
    expect(cardSync(secret, sent, own, context)).toEqual({ labelIds: [...own.labelIds, lid('confidential')] });
    expect(JSON.stringify(sentCard(secret))).not.toMatch(/ซ่อมแอร์|น้ำหยด/);
  });
  it('no longer confidential: the label comes off and the title is told', () => {
    const secret = cardJob({ isConfidential: true });
    const change = cardSync(before, sentCard(secret), written(secret), context);
    expect(change).toMatchObject({ name: 'ซ่อมแอร์', description: `น้ำหยด\n\n---\n${LINK}` });
    expect(change.labelIds).not.toContain(lid('confidential'));
  });
  it('OSS’s line went missing: it is put back under the text of the card', () => {
    expect(cardSync(before, sent, written(before, { description: 'ของทีม' }), context)).toEqual({ description: `ของทีม\n\n---\n${LINK}` });
    expect(cardSync(before, sent, written(before, { description: '' }), context)).toEqual({ description: LINK });
  });
  it('nothing known of the last write: the whole card is compared', () => {
    expect(cardSync(before, undefined, written(before), context)).toEqual({});
    expect(cardSync(before, undefined, written(before, { name: 'อื่น' }), context)).toEqual({ name: 'ซ่อมแอร์' });
  });
  it('what was written settles: a second look has nothing to write', () => {
    const states: CardJob[] = [cardJob({ status: 'on_hold' }), cardJob({ isConfidential: true }), cardJob({ status: 'completed', personIds: [A, B] }), cardJob({ category: 'documents_admin', topic: undefined }), cardJob({ description: undefined })];
    for (const next of states) {
      const card = written(before);
      const changed = { ...card, ...cardSync(next, sent, card, context) };
      const after: SentCard = sentCard(next, sent);
      expect(cardSync(next, after, changed, context)).toEqual({});
      expect(cardSync(next, sent, changed, context)).toEqual({});
    }
  });
});

describe('the bot’s comments (D-TP-21/51/53)', () => {
  const at = Date.parse('2027-01-06T16:00:00+07:00');
  const url = 'https://gm-dev.example.test/requests/req-1';
  const say = (event: Partial<Parameters<typeof eventComment>[0]> & { readonly kind: string }, isConfidential = false) => eventComment({ at, actor: 'คุณหนึ่ง', ...event }, { isConfidential, url });
  it('what happened, by whom, when, and the way back', () => {
    expect(say({ kind: 'accepted' })).toBe(`[OSS] รับงานแล้ว โดย คุณหนึ่ง เมื่อ 6 ม.ค. 2570 16:00 น.\n${url}`);
    expect(say({ kind: 'completed', actor: undefined })).toContain('งานเสร็จแล้ว โดยระบบ เมื่อ');
    expect(say({ kind: 'delegated', to: 'คุณสอง' })).toContain('จ่ายงานให้ คุณสอง ทำต่อ โดย คุณหนึ่ง');
    expect(say({ kind: 'assigned', to: 'คุณสอง' })).toContain('โอนงานให้ คุณสอง โดย คุณหนึ่ง');
  });
  it('who is waited for by kind: no contractor’s, technician’s or colleague’s name', () => {
    expect(say({ kind: 'waiting_started', waitingOn: { kind: 'contractor' } })).toContain('เริ่มรอผู้รับเหมา โดย');
    expect(say({ kind: 'waiting_started', waitingOn: { kind: 'person' } })).toContain('เริ่มรอคนในบริษัท โดย');
    expect(say({ kind: 'waiting_started', waitingOn: { kind: 'team', team: 'IT' } })).toContain('เริ่มรอทีม IT โดย');
    expect(say({ kind: 'waiting_started' })).toContain('เริ่มรอผู้อื่น โดย');
  });
  it('only the steps of D-TP-53 get one', () => {
    for (const kind of ['accepted', 'coordinated', 'waiting_started', 'waiting_ended', 'held', 'hold_released', 'assigned', 'unassigned', 'delegated', 'completed', 'cancelled', 'reopened', 'not_resolved']) expect(say({ kind }), kind).toMatch(/^\[OSS\] /);
    for (const kind of ['request_created', 'closed', 'followed_up', 'labels_changed', 'related_persons_added', 'confidential_flag_set', 'location_changed', 'repair_details_changed', 'waiting_party_responded']) expect(say({ kind }), kind).toBeUndefined();
  });
  it('confidential: neither what happened nor who did it', () => {
    expect(say({ kind: 'delegated', to: 'คุณสอง' }, true)).toBe(`[OSS] งานนี้มีการอัปเดตเมื่อ 6 ม.ค. 2570 16:00 น. อ่านได้ในระบบ\n${url}`);
  });
  it('an owner is called only when somebody else acted, and only on their own card', () => {
    expect(mentionedOwners([A, B], [A, B], A)).toEqual([B]);
    expect(mentionedOwners([A, undefined], [A], A)).toEqual([]);
    expect(mentionedOwners([A, B], [B], C)).toEqual([B]);
  });
  it('the repair details are asked for with the way to the form', () => {
    expect(repairDetailsComment(url)).toBe(`[OSS] งานนี้ยังไม่มีรายละเอียดช่าง ใส่ได้ที่หน้างานในระบบ\n${url}`);
  });
});

describe('planBoardInbox', () => {
  it('a Trello ID, or none', () => {
    expect(planBoardInbox('5f000000aaaaaaaaaaaaaaaa')).toEqual({ inboxListId: '5f000000aaaaaaaaaaaaaaaa' });
    expect(planBoardInbox(undefined)).toEqual({ inboxListId: undefined });
    expect(() => planBoardInbox('OSS Inbox')).toThrow('List ID');
  });
});

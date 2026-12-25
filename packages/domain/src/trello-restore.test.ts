// FU-92 — what OSS remembers of the cards of jobs that went back. Synthetic IDs, people and words only.
import { describe, expect, it } from 'vitest';
import {
  LABEL_MASTER,
  cardFor,
  cardPeople,
  cardSync,
  nextIncoming,
  restoredCard,
  unknownCard,
  seenCard,
  sentCard,
  settleFoundCards,
  type CardBefore,
  type CardContext,
  type CardJob,
  type CardMemory,
  type IncomingAction,
  type IncomingJob,
  type TrelloCardFacts,
} from './index';

const lid = (code: string) => `one${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const labels = (...codes: string[]) => codes.map(lid);
const A = 'gm.one@tdfb.co';
const B = 'gm.two@tdfb.co';
const X = 'staff.x@tdfb.co';
const Y = 'staff.y@tdfb.co';
const directory = { mA: { personId: A, isGm: true }, mB: { personId: B, isGm: true }, mX: { personId: X, isGm: false }, mY: { personId: Y, isGm: false } };
const context: CardContext = { board: { boardId: 'board0001', name: 'หนึ่ง', active: true, labelIds: Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code)])), ownerPersonIds: [A], inboxListId: 'list0001' }, directory };

type Job = IncomingJob & { readonly confidentialGrantIds?: readonly string[] };
const copy: Job = { title: 'ซ่อมแอร์', description: 'น้ำหยด', status: 'in_progress', isConfidential: false, category: 'assets_facilities', topic: 'asset_cleaning', priority: 'normal', teamLabels: [], assigneeId: A, relatedPersonIds: [X] };
const cardJob = (job: Job): CardJob => ({ ...job, url: 'https://gm-dev.example.test/requests/req-1', requestNumber: 'GM-0001', personIds: cardPeople(job, { main: true, second: false }) });
/** The card as OSS wrote it for this job, and what it kept of that. */
const written = (job: Job) => {
  const { name, description, labelIds, memberIds, complete, archived } = cardFor(cardJob(job), context);
  const card: TrelloCardFacts = { cardId: '5f0000000000000000000001', boardId: 'board0001', name, description, labelIds, memberIds, complete, archived };
  return { card, sent: sentCard(cardJob(job)), seen: seenCard(card, context, !job.isConfidential) };
};
/** `job` just before the restore, on a card that was last written for `told`. */
const beforeOf = (job: Job, told: Pick<CardBefore, 'sent' | 'seen'> = written(job)): CardBefore => ({ job: cardJob(job), peopleIds: [job.assigneeId, job.handlerId, job.requesterId, ...job.relatedPersonIds].filter((id) => id !== undefined), sent: told.sent, seen: told.seen });
const step = (job: Job, card: TrelloCardFacts, memory: CardMemory): IncomingAction | undefined =>
  nextIncoming(job, [{ main: true, card, context, sent: memory.sent!, seen: memory.seen!, touched: {} }], { isGm: (id) => id === A || id === B, changedInOss: {}, refused: [] })?.action;

describe('jobs_follow_cards: whatever the card says beyond the copy is newer', () => {
  const back = (job: Job, before?: CardBefore) => restoredCard('jobs_follow_cards', cardJob(job), context, before);

  it('a card that says what the copy says: nothing to do on either side', () => {
    const { card, ...told } = written(copy);
    for (const memory of [back(copy), back(copy, beforeOf(copy, told))]) {
      expect(step(copy, card, memory)).toBeUndefined();
      expect(cardSync(cardJob(copy), memory.sent, card, context)).toEqual({});
    }
  });
  it.each([
    ['its name', { title: 'ซ่อมแอร์ห้องใหญ่' }, { type: 'edit_words', title: 'ซ่อมแอร์ห้องใหญ่' }],
    ['its kind', { category: 'documents_admin', topic: 'admin_hr' }, { type: 'set_request_labels', category: 'documents_admin', topic: 'admin_hr', priority: 'normal' }],
    ['somebody who joined', { relatedPersonIds: [X, Y] }, { type: 'add_related_persons', personIds: [Y] }],
    ['somebody who left', { relatedPersonIds: [] }, { type: 'remove_related_person', personId: X }],
    ['its new owner', { assigneeId: B }, { type: 'assign_request', personId: B, previousId: A, boardId: 'board0001' }],
    ['done', { status: 'completed' }, { type: 'complete_request' }],
    ['cancelled', { status: 'cancelled' }, { type: 'cancel_request' }],
    ['on hold', { status: 'on_hold' }, { type: 'hold_request' }],
  ] as const)('%s is taken into the job, whether OSS or the team had changed it', (_what, change, action) => {
    const then: Job = { ...copy, ...change } as Job;
    const { card, ...told } = written(then);
    expect(step(copy, card, back(copy, beforeOf(then, told)))).toEqual(action);
    expect(step(copy, card, back(copy))).toEqual(action);
  });
  it('finished in the copy and opened again since: opened again', () => {
    const done: Job = { ...copy, status: 'completed' };
    expect(step(done, written(copy).card, back(done, beforeOf(copy)))).toEqual({ type: 'reopen_request', from: 'complete' });
  });

  it('made confidential since: the card’s stand-in for a name is never taken for one, and its words are not written', () => {
    const secret: Job = { ...copy, isConfidential: true, confidentialGrantIds: [] };
    const { card, ...told } = written(secret);
    expect(card.name).toBe('งานภายใน GM-0001');
    const memory = back(secret, beforeOf(secret, told));
    expect(step(secret, card, memory)).toBeUndefined();
    expect(JSON.stringify(memory)).not.toContain('ซ่อมแอร์');
    expect(cardSync(cardJob(secret), memory.sent, card, context)).toEqual({});
    // Nobody knows how it was, and the copy has it open: `ลับ` on the card says so before anything else does.
    expect(step(copy, card, back(copy))).toEqual({ type: 'mark_confidential' });
  });
  it('made confidential, and the card had not been told: its words still come off', () => {
    const secret: Job = { ...copy, isConfidential: true, confidentialGrantIds: [] };
    const { card, ...told } = written(copy);
    const memory = back(secret, beforeOf(secret, told));
    expect(step(secret, card, memory)).toBeUndefined();
    expect(cardSync(cardJob(secret), memory.sent, card, context)).toMatchObject({ name: 'งานภายใน GM-0001', labelIds: labels('confidential', 'asset_building', 'asset_cleaning').sort(), memberIds: ['mA'] });
  });
  it('opened up since: confidential as in the copy, the card gets `ลับ` back and keeps the words only it has', () => {
    const secret: Job = { ...copy, isConfidential: true, confidentialGrantIds: [] };
    const { card, ...told } = written({ ...copy, title: 'ชื่อที่ใหม่กว่า' });
    const memory = back(secret, beforeOf(copy, told));
    expect(step(secret, card, memory)).toBeUndefined();
    const change = cardSync(cardJob(secret), memory.sent, card, context);
    expect(change.labelIds).toContain(lid('confidential'));
    expect(change).not.toHaveProperty('name');
  });
  it('opened up, and the card had not been told: open, and the card gets the name', () => {
    const { card, ...told } = written({ ...copy, isConfidential: true, confidentialGrantIds: [X] });
    const memory = back(copy, beforeOf(copy, told));
    expect(step(copy, card, memory)).toBeUndefined();
    const change = cardSync(cardJob(copy), memory.sent, card, context);
    expect(change).toMatchObject({ name: 'ซ่อมแอร์' });
    expect(change.labelIds).not.toContain(lid('confidential'));
  });

  it('taken off the job, and the card had not been told: they do not get back in, and come off the card', () => {
    const then: Job = { ...copy, assigneeId: B, relatedPersonIds: [] };
    const { card, ...told } = written({ ...copy, assigneeId: B });
    const narrowed: Job = { ...copy, relatedPersonIds: [] };
    const memory = back(narrowed, beforeOf(then, told));
    // The new owner is newer than the copy; X is not.
    expect(step(narrowed, card, memory)).toMatchObject({ type: 'assign_request', personId: B });
    const now: Job = { ...narrowed, assigneeId: B };
    expect(cardSync(cardJob(now), { ...memory.sent!, personIds: [B, X] }, card, context)).toEqual({ memberIds: ['mB'] });
  });
  it('moved to a kind outsiders do not see, and the card had not been told: the job keeps it, the card follows', () => {
    const then: Job = { ...copy, category: 'documents_admin', topic: 'admin_hr' };
    const { card, ...told } = written(copy);
    const memory = back(then, beforeOf(then, told));
    expect(step(then, card, memory)).toBeUndefined();
    expect([...cardSync(cardJob(then), memory.sent, card, context).labelIds!].sort()).toEqual([...cardFor(cardJob(then), context).labelIds].sort());
  });
  it('somebody Trello never took on the card has not been taken off by anybody', () => {
    const { card, sent, seen } = written(copy);
    const alone: TrelloCardFacts = { ...card, memberIds: ['mA'] };
    const memory = back(copy, beforeOf(copy, { sent, seen: { ...seen, personIds: [A] } }));
    expect(step(copy, alone, memory)).toBeUndefined();
    // Known to have been there: then it was somebody.
    expect(step(copy, alone, back(copy, beforeOf(copy, { sent, seen })))).toEqual({ type: 'remove_related_person', personId: X });
  });
});

describe('cards_follow_jobs: the cards go back too', () => {
  it('everything OSS or the team had changed is written back; what was done after the last look is still theirs', () => {
    const then: Job = { ...copy, title: 'ชื่อผิด', status: 'cancelled', assigneeId: B };
    const { card, ...told } = written(then);
    const memory = restoredCard('cards_follow_jobs', cardJob(copy), context, beforeOf(then, told));
    expect(memory).toEqual(told);
    expect(step(copy, card, memory)).toBeUndefined();
    expect(cardSync(cardJob(copy), memory.sent, card, context)).toEqual({ name: 'ซ่อมแอร์', archived: false, memberIds: ['mX', 'mA'] });
    expect(step(copy, { ...card, labelIds: [...card.labelIds, lid('urgent')] }, memory)).toMatchObject({ type: 'set_request_labels', priority: 'urgent' });
  });
  it('nobody knows how it was: nothing is remembered before the card is read', () => {
    expect(restoredCard('cards_follow_jobs', cardJob(copy), context)).toEqual({});
  });
});

describe('unknownCard: what a card nobody remembers still says of who is kept out', () => {
  const job = { isConfidential: false, readerIds: [X] };
  it('nothing: whatever else is on it is not taken, and all of it is written', () => {
    const { card } = written({ ...copy, title: 'ชื่อผิด', status: 'cancelled', priority: 'urgent' });
    const memory = unknownCard(card, context, job);
    expect(step(copy, card, memory)).toBeUndefined();
    expect(cardSync(cardJob(copy), memory.sent, card, context)).toEqual(cardSync(cardJob(copy), undefined, card, context));
  });
  it('`ลับ` counts, whoever put it there', () => {
    const { card } = written({ ...copy, isConfidential: true });
    const memory = unknownCard(card, context, job);
    expect(memory.seen.labelCodes).not.toContain('confidential');
    expect(step(copy, card, memory)).toEqual({ type: 'mark_confidential' });
    // Known to be so already: nothing to take.
    expect(step({ ...copy, isConfidential: true }, card, unknownCard(card, context, { isConfidential: true, readerIds: [] }))).toBeUndefined();
  });
  it('somebody who is not on it any more is taken off the job; a GM, who reads it anyway, is put back', () => {
    const { card } = written(copy);
    const alone: TrelloCardFacts = { ...card, memberIds: ['mA'] };
    expect(step(copy, alone, unknownCard(alone, context, job))).toEqual({ type: 'remove_related_person', personId: X });
    expect(step(copy, alone, unknownCard(alone, context, { ...job, readerIds: [] }))).toBeUndefined();
    expect(step(copy, card, unknownCard(card, context, job))).toBeUndefined();
  });
});

describe('settleFoundCards: which card is whose, from the cards alone', () => {
  const card = (n: number, over: object = {}) => ({ boardId: `board000${n}`, cardId: `5f000000000000000000000${n}`, main: n === 1, archived: false, complete: false, ...over });
  it('the first one put away and a newer one there: the job went to the newer', () => {
    expect(settleFoundCards([card(1, { archived: true }), card(2)])).toEqual([{ boardId: 'board0001', main: false, state: 'retired' }, { boardId: 'board0002', main: true, state: 'live' }]);
  });
  it('both there: the second is the other owner’s', () => {
    expect(settleFoundCards([card(1), card(2)])).toEqual([{ boardId: 'board0001', main: true, state: 'live' }, { boardId: 'board0002', main: false, state: 'live' }]);
  });
  it('all put away: the last one says the job was cancelled; done and put away is not put away', () => {
    expect(settleFoundCards([card(1, { archived: true }), card(2, { archived: true }), card(3, { archived: true })]).filter(({ state }) => state === 'live')).toEqual([{ boardId: 'board0003', main: true, state: 'live' }]);
    expect(settleFoundCards([card(1, { archived: true, complete: true }), card(2, { archived: true })])).toEqual([{ boardId: 'board0001', main: true, state: 'live' }, { boardId: 'board0002', main: false, state: 'retired' }]);
  });
  it('one alone is its job’s, whatever became of it', () => {
    expect(settleFoundCards([card(2, { archived: true })])).toEqual([{ boardId: 'board0002', main: true, state: 'live' }]);
  });
});

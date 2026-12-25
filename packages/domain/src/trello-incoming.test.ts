// Y03 — Trello → OSS rules. Synthetic IDs, people and words only.
import { describe, expect, it } from 'vitest';
import {
  LABEL_MASTER,
  afterStep,
  cardProblems,
  cardFor,
  cardSync,
  fieldsChangedBy,
  nextIncoming,
  rememberCard,
  seenCard,
  sentCard,
  type CardContext,
  type CardField,
  type CardJob,
  type CardTouch,
  type IncomingAction,
  type IncomingCard,
  type IncomingJob,
  type RequestStatus,
  type TrelloBoardFacts,
  type TrelloCardFacts,
} from './index';

const lid = (code: string, prefix = 'one') => `${prefix}${String(LABEL_MASTER.findIndex((label) => label.code === code) + 1).padStart(6, '0')}`;
const map = (prefix: string) => Object.fromEntries(LABEL_MASTER.map(({ code }) => [code, lid(code, prefix)]));
const A = 'gm.one@tdfb.co';
const B = 'gm.two@tdfb.co';
const C = 'gm.three@tdfb.co';
const STAFF = 'staff@tdfb.co';
const GM = [A, B, C];
const directory = { mA: { personId: A, isGm: true }, mB: { personId: B, isGm: true }, mC: { personId: C, isGm: true }, mS: { personId: STAFF, isGm: false } };
const memberOf = (personId: string) => Object.entries(directory).find(([, one]) => one.personId === personId)?.[0];
const board = (boardId: string, labels: Readonly<Record<string, string>>): TrelloBoardFacts => ({ boardId, name: boardId, active: true, labelIds: labels, ownerPersonIds: [] });
const contexts: Readonly<Record<string, CardContext>> = { board0001: { board: board('board0001', map('one')), directory }, board0002: { board: board('board0002', map('two')), directory } };

const start: IncomingJob = { title: 'ซ่อมแอร์', description: 'น้ำหยด', status: 'in_progress', isConfidential: false, category: 'assets_facilities', topic: 'asset_cleaning', priority: 'urgent', teamLabels: [], assigneeId: A, relatedPersonIds: [] };
const cardJob = (job: IncomingJob, personIds: readonly string[]): CardJob => ({ ...job, url: 'https://gm-dev.example.test/requests/req-1', requestNumber: 'GM-0001', personIds });

/** One card as it is right after OSS wrote it. */
const made = (job: IncomingJob, personIds: readonly string[], boardId = 'board0001'): IncomingCard => {
  const context = contexts[boardId]!;
  const { name, description, labelIds, memberIds, complete, archived } = cardFor(cardJob(job, personIds), context);
  const card: TrelloCardFacts = { cardId: `5f00000000000000${boardId.slice(1)}`, boardId, name, description, labelIds, memberIds, complete, archived };
  return { main: boardId === 'board0001', card, context, sent: sentCard(cardJob(job, personIds)), seen: seenCard(card, context, !job.isConfidential), touched: {} };
};
type Touched = Partial<Record<CardField, CardTouch>>;
const edited = (one: IncomingCard, change: Partial<TrelloCardFacts>, touched: Touched = {}): IncomingCard => ({ ...one, card: { ...one.card, ...change }, touched });

interface World {
  readonly job: IncomingJob;
  readonly cards: readonly IncomingCard[];
  readonly actions: readonly IncomingAction[];
  readonly refused: readonly CardField[];
}
/** What the commands of a job do, in short. */
function done(job: IncomingJob, action: IncomingAction): IncomingJob {
  const set = (over: Partial<IncomingJob>) => ({ ...job, ...over });
  const status = (to: RequestStatus) => set({ status: to });
  switch (action.type) {
    case 'mark_confidential': return set({ isConfidential: true });
    case 'assign_request': return set({ assigneeId: action.personId, handlerId: job.handlerId === action.personId ? undefined : job.handlerId });
    case 'release_owner': return set({ assigneeId: undefined, status: job.status === 'in_progress' ? 'queued' : job.status });
    case 'remove_handler': return set({ handlerId: undefined });
    case 'add_related_persons': return set({ relatedPersonIds: [...job.relatedPersonIds, ...action.personIds] });
    case 'remove_related_person': return set({ relatedPersonIds: job.relatedPersonIds.filter((id) => id !== action.personId) });
    case 'set_request_labels': return set({ category: action.category, topic: action.topic, priority: action.priority });
    case 'set_location': return set({ locationId: action.locationId });
    case 'edit_words': return set({ ...(action.title === undefined ? {} : { title: action.title }), ...(action.description === undefined ? {} : { description: action.description ?? undefined }) });
    case 'set_team': return set({ teamLabels: action.teamLabels });
    case 'accept_request': return set({ status: 'in_progress', assigneeId: job.handlerId === action.personId ? job.assigneeId : action.personId });
    case 'resume_work': return status('in_progress');
    case 'release_hold': return status(job.assigneeId === undefined ? 'queued' : 'in_progress');
    case 'hold_request': return status('on_hold');
    case 'complete_request': return status('completed');
    case 'cancel_request': return status('cancelled');
    case 'reopen_request': return status(action.from === 'complete' ? 'in_progress' : 'queued');
    case 'refuse': throw new Error('nothing to do');
  }
}
function take(job: IncomingJob, cards: readonly IncomingCard[], options: { readonly changedInOss?: Partial<Record<CardField, number>>; readonly refuses?: readonly string[] } = {}): World {
  let world: World = { job, cards, actions: [], refused: [] };
  for (let turn = 0; ; turn += 1) {
    if (turn > 12) throw new Error('it never ends');
    const step = nextIncoming(world.job, world.cards, { isGm: (id) => GM.includes(id), changedInOss: options.changedInOss ?? {}, refused: world.refused });
    if (step === undefined) return world;
    const { action } = step;
    const actions = [...world.actions, action];
    if (action.type === 'refuse' || options.refuses?.includes(action.type) === true) {
      world = { ...world, actions, refused: [...world.refused, step.about] };
      continue;
    }
    const next = done(world.job, action);
    world = { ...world, job: next, actions, cards: world.cards.map((one) => (one.card.boardId === step.boardId ? { ...one, ...afterStep(one, step, [next.assigneeId, next.handlerId]) } : one)) };
  }
}
const kinds = (world: World) => world.actions.map(({ type }) => type);

/** Then OSS writes; afterwards nobody has anything left to say. */
function settle(world: World, people: Readonly<Record<string, readonly string[]>>) {
  const ended = !['queued', 'in_progress', 'waiting', 'on_hold'].includes(world.job.status);
  const cards = world.cards.map((one) => {
    const job = cardJob(world.job, people[one.card.boardId] ?? []);
    const change = cardSync(job, one.sent, one.card, one.context);
    const after = { ...one.card, ...change };
    const words = !world.job.isConfidential;
    const [was, is] = [seenCard(one.card, one.context, words, one.seen), seenCard(after, one.context, words, one.seen)];
    return { change, card: { ...one, card: after, touched: {}, sent: sentCard(job, is), seen: rememberCard(one.seen, { before: was, after: is }, { refused: world.refused, problems: cardProblems(after, one.context), ended }) } };
  });
  for (const { card } of cards) expect(cardSync(cardJob(world.job, people[card.card.boardId] ?? []), card.sent, card.card, card.context)).toEqual({});
  return cards;
}

describe('one card', () => {
  const one = made(start, [A]);
  const { labelIds } = one.card;
  const without = (...codes: string[]) => labelIds.filter((id) => !codes.map((code) => lid(code)).includes(id));

  it('as OSS left it: nothing to do; the team’s own label, a list or a due date is nothing either (D-TP-23/40)', () => {
    expect(take(start, [one]).actions).toEqual([]);
    expect(take(start, [edited(one, { labelIds: [...labelIds, 'teamlabel'], dueAt: 1, memberIds: ['mA', 'nobody'] })]).actions).toEqual([]);
  });

  it.each<[string, Partial<TrelloCardFacts>, Partial<IncomingJob>, readonly string[]]>([
    ['a name', { name: ' ซ่อมแอร์  ห้องประชุม ' }, { title: 'ซ่อมแอร์ ห้องประชุม' }, ['edit_words']],
    ['the text, OSS’s own line left out', { description: `หยดหนักขึ้น\n\n---\nGM One Stop Service: https://gm-dev.example.test/requests/req-1` }, { description: 'หยดหนักขึ้น' }, ['edit_words']],
    ['no text any more', { description: '' }, { description: undefined }, ['edit_words']],
    ['a priority', { labelIds: [...without('urgent'), lid('very_urgent')] }, { priority: 'very_urgent' }, ['set_request_labels']],
    ['no priority label = P4', { labelIds: without('urgent') }, { priority: 'normal' }, ['set_request_labels']],
    ['another topic of the category', { labelIds: [...without('asset_cleaning'), lid('asset_it')] }, { topic: 'asset_it' }, ['set_request_labels']],
    ['another category with its topic', { labelIds: [...without('asset_cleaning', 'asset_building'), lid('gov_compliance'), lid('gov_fda')] }, { category: 'government_compliance', topic: 'gov_fda' }, ['set_request_labels']],
    ['a place', { labelIds: [...labelIds, lid('fac17')] }, { locationId: 'loc-fac17' }, ['set_location']],
    ['the team HR', { labelIds: [...labelIds, lid('team_hr')] }, { teamLabels: ['HR'] }, ['set_team']],
    ['Hold', { labelIds: [...labelIds, lid('on_hold')] }, { status: 'on_hold' }, ['hold_request']],
    ['done', { complete: true }, { status: 'completed' }, ['complete_request']],
    ['archived and not done = cancelled', { archived: true }, { status: 'cancelled' }, ['cancel_request']],
    ['done and archived = done', { complete: true, archived: true }, { status: 'completed' }, ['complete_request']],
    ['done with Hold put on = done', { complete: true, labelIds: [...labelIds, lid('on_hold')] }, { status: 'completed' }, ['complete_request']],
  ])('%s', (_what, change, over, expected) => {
    const world = take(start, [edited(one, change)]);
    expect(kinds(world)).toEqual(expected);
    expect(world.job).toEqual({ ...start, ...over });
    // Told once: the card as OSS then leaves it asks for nothing more.
    const [after] = settle(world, { board0001: [A] });
    expect(take(world.job, [after!.card]).actions).toEqual([]);
  });

  it('several things at once are one step each, a secret first and the status last', () => {
    const world = take(start, [edited(one, { name: 'ใหม่', complete: true, memberIds: ['mA', 'mS'], labelIds: [...without('urgent'), lid('fac16'), lid('confidential')] })]);
    expect(kinds(world)).toEqual(['mark_confidential', 'add_related_persons', 'set_request_labels', 'set_location', 'complete_request']);
    expect(world.job).toMatchObject({ isConfidential: true, title: 'ซ่อมแอร์' });
  });

  it('done goes the way of the commands: whoever waits resumes, a held job is released, a queued one is accepted', () => {
    const ticked = (status: RequestStatus, over: Partial<IncomingJob> = {}, touched: Touched = {}) => {
      const job = { ...start, status, ...over };
      return take(job, [edited(made(job, job.assigneeId === undefined ? [] : [job.assigneeId]), { complete: true }, touched)]);
    };
    expect(kinds(ticked('waiting'))).toEqual(['resume_work', 'complete_request']);
    expect(kinds(ticked('on_hold'))).toEqual(['release_hold', 'complete_request']);
    expect(ticked('queued').actions).toEqual([{ type: 'accept_request', personId: A }, { type: 'complete_request' }]);
    // Nobody has it: the GM who ticked it; somebody unknown, or not a GM: refused, and the job stays as it was.
    expect(ticked('queued', { assigneeId: undefined }, { complete: { at: 5, personId: B } }).actions[0]).toEqual({ type: 'accept_request', personId: B });
    for (const personId of [undefined, STAFF]) {
      const world = ticked('queued', { assigneeId: undefined }, { complete: { at: 5, personId } });
      expect(world).toMatchObject({ actions: [{ type: 'refuse', code: 'NO_MAIN_OWNER' }], refused: ['complete'], job: { status: 'queued' } });
      // It stays on the card, and is taken once somebody has the job.
      const [after] = settle(world, { board0001: [] });
      expect(after).toMatchObject({ change: {}, card: { seen: { complete: false } } });
      expect(kinds(take({ ...world.job, assigneeId: A }, [after!.card]))).toEqual(['accept_request', 'complete_request']);
    }
  });

  it('taken back: unticked = opened again, out of the archive = opened again; a finished card may be archived', () => {
    const finished = { ...start, status: 'completed' as const };
    const card = made(finished, [A]);
    expect(take(finished, [edited(card, { complete: false })])).toMatchObject({ actions: [{ type: 'reopen_request', from: 'complete' }], job: { status: 'in_progress' } });
    const cancelled = { ...start, status: 'cancelled' as const };
    expect(take(cancelled, [edited(made(cancelled, [A]), { archived: false })])).toMatchObject({ actions: [{ type: 'reopen_request', from: 'archived' }], job: { status: 'queued' } });
    const put = take(finished, [edited(card, { archived: true })]);
    expect(put.actions).toEqual([]);
    const [after] = settle(put, { board0001: [A] });
    expect(after!.change).toEqual({});
    expect(take(finished, [edited(after!.card, { archived: false })]).actions).toEqual([]);
    // Opened again in OSS: its card comes out of the archive, and that is no order to cancel.
    expect(take(start, [after!.card]).actions).toEqual([]);
    expect(cardSync(cardJob(start, [A]), after!.card.sent, after!.card.card, after!.card.context)).toEqual({ complete: false, archived: false });
  });

  it('of a job that ended only its status and `ลับ` are taken; the rest once it is opened again', () => {
    const finished = { ...start, status: 'completed' as const };
    const card = edited(made(finished, [A]), { name: 'ใหม่', memberIds: ['mA', 'mB'], labelIds: [...labelIds, lid('fac16')] });
    const world = take(finished, [card]);
    expect(world.actions).toEqual([]);
    const [after] = settle(world, { board0001: [A] });
    expect(kinds(take({ ...start }, [after!.card]))).toEqual(['add_related_persons', 'set_location', 'edit_words']);
    expect(kinds(take(finished, [edited(made(finished, [A]), { labelIds: [...labelIds, lid('confidential')] })]))).toEqual(['mark_confidential']);
  });

  it('what a command refuses stays on the card and is not asked twice in a run', () => {
    const waiting = { ...start, status: 'waiting' as const };
    const world = take(waiting, [edited(made(waiting, [A]), { labelIds: [...labelIds, lid('on_hold')], name: 'ใหม่' })], { refuses: ['hold_request'] });
    expect(kinds(world)).toEqual(['edit_words', 'hold_request']);
    const [after] = settle(world, { board0001: [A] });
    expect(after!.change).toEqual({});
    expect(kinds(take(waiting, [after!.card], { refuses: ['hold_request'] }))).toEqual(['hold_request']);
    expect(kinds(take(start, [after!.card]))).toEqual(['hold_request']);
  });
});

describe('labels that make no sense (D-TP-5/51)', () => {
  const one = made(start, [A]);
  it('they wait, the rest of the card counts, and once put right only the difference is taken', () => {
    const two = edited(one, { labelIds: [...one.card.labelIds, lid('gov_compliance'), lid('fac16')], name: 'ใหม่' });
    expect(cardProblems(two.card, two.context)).toEqual(['MULTIPLE_CATEGORIES']);
    const world = take(start, [two]);
    expect(kinds(world)).toEqual(['edit_words']);
    const [after] = settle(world, { board0001: [A] });
    expect(after!.change).toEqual({});
    expect(take(world.job, [edited(after!.card, { labelIds: [...one.card.labelIds, lid('fac16')] })]).actions).toEqual([{ type: 'set_location', locationId: 'loc-fac16' }]);
  });
  it('`ลับ` counts even there, and on a card with no category left', () => {
    for (const labels of [[lid('confidential')], [...one.card.labelIds, lid('gov_compliance'), lid('confidential')]]) expect(kinds(take(start, [edited(one, { labelIds: labels })]))).toEqual(['mark_confidential']);
  });
  it('a topic alone: the job keeps its category, and its label is put back on the card', () => {
    const card = edited(one, { labelIds: [lid('asset_cleaning'), lid('urgent')] });
    const world = take(start, [card]);
    expect(world.actions).toEqual([]);
    expect(settle(world, { board0001: [A] })[0]!.change.labelIds).toContain(lid('asset_building'));
  });
  it('a label the board does not have was never on the card, so it was not taken off', () => {
    const bare = { ...one, context: { ...one.context, board: { ...one.context.board, labelIds: Object.fromEntries(Object.entries(map('one')).filter(([code]) => code !== 'asset_cleaning')) } } };
    const card = { ...bare, seen: seenCard(bare.card, bare.context, true) };
    expect(take(start, [edited(card, { labelIds: card.card.labelIds.filter((id) => id !== lid('urgent')) })]).job).toMatchObject({ topic: 'asset_cleaning', priority: 'normal' });
  });
  it('the Admin matches a label or a person to another Trello ID, or to none: nobody took it off the card', () => {
    const labels = { ...map('one') };
    for (const next of [{ ...labels, urgent: 'newlabel01' }, Object.fromEntries(Object.entries(labels).filter(([code]) => code !== 'urgent'))]) {
      const matched = { ...one, context: { ...one.context, board: board('board0001', next) } };
      expect(take(start, [matched]).actions).toEqual([]);
      const [after] = settle(take(start, [matched]), { board0001: [A] });
      expect(take(start, [after!.card]).actions).toEqual([]);
      // Another priority put on the card does count.
      expect(take(start, [edited(matched, { labelIds: [...one.card.labelIds, lid('important')] })]).job.priority).toBe('important');
    }
    for (const people of [{}, { mOther: directory.mA }] as readonly CardContext['directory'][]) {
      expect(take(start, [{ ...one, context: { ...one.context, directory: people } }]).actions).toEqual([]);
    }
  });
  it('an empty name is not taken', () => {
    const card = edited(one, { name: '  ' });
    expect(cardProblems(card.card, card.context)).toEqual(['NO_TITLE']);
    expect(take(start, [card]).actions).toEqual([]);
  });
});

describe('changed on both sides: the later one stays (Trello-Pivot §3)', () => {
  // OSS made it P3 after it last wrote the card; somebody put P1 on the card.
  const job = { ...start, priority: 'important' as const };
  const one = made(start, [A]);
  const card = (at?: number) => edited(one, { labelIds: [...one.card.labelIds.filter((id) => id !== lid('urgent')), lid('very_urgent')] }, at === undefined ? {} : { priority: { at, personId: B } });
  it('the card later: taken; OSS later, or not known when: OSS’s, written on the card', () => {
    expect(take(job, [card(20)], { changedInOss: { priority: 10 } }).job.priority).toBe('very_urgent');
    for (const world of [take(job, [card(10)], { changedInOss: { priority: 20 } }), take(job, [card()], { changedInOss: { priority: 20 } }), take(job, [card(20)])]) {
      expect(world.actions).toEqual([]);
      expect(settle(world, { board0001: [A] })[0]!.card.card.labelIds).toContain(lid('important'));
    }
  });
  it('another field that only the card changed is taken all the same', () => {
    const both = edited(card(10), { name: 'ใหม่' }, { priority: { at: 10 } });
    expect(take(job, [both], { changedInOss: { priority: 20 } }).job).toMatchObject({ title: 'ใหม่', priority: 'important' });
  });
  it('which steps of the job’s history count', () => {
    expect(fieldsChangedBy({ kind: 'labels_changed', priority: 'urgent', previous_priority: 'normal' })).toEqual(['priority']);
    expect(fieldsChangedBy({ kind: 'labels_changed', priority: 'urgent', previous_priority: 'urgent', topic: 'asset_it' })).toEqual(['category', 'topic']);
    expect(fieldsChangedBy({ kind: 'location_changed' })).toEqual(['location']);
    expect(fieldsChangedBy({ kind: 'accepted' })).toEqual([]);
  });
});

describe('members (D-TP-10/29/52/64)', () => {
  const people = (job: IncomingJob, from: readonly string[], to: readonly string[]) => take(job, [edited(made(job, from), { memberIds: to.map((id) => memberOf(id)!) })]);
  it('put on = related, a GM too; taken off = no longer; whoever is on it already is no news', () => {
    expect(people(start, [A], [A, STAFF, B]).actions).toEqual([{ type: 'add_related_persons', personIds: [STAFF, B] }]);
    const job = { ...start, relatedPersonIds: [STAFF, B] };
    expect(people(job, [A, STAFF, B], [A, B]).actions).toEqual([{ type: 'remove_related_person', personId: STAFF }]);
    expect(people(job, [A], [A, STAFF]).actions).toEqual([]);
  });
  it('the owner taken off: the GM just put on has it, else nobody; the order of members means nothing', () => {
    expect(people(start, [A], [B]).actions).toEqual([{ type: 'assign_request', personId: B, previousId: A, boardId: 'board0001' }]);
    expect(people(start, [A], [B, A]).actions).toEqual([{ type: 'add_related_persons', personIds: [B] }]);
    expect(people(start, [A], [STAFF]).actions).toEqual([{ type: 'release_owner', personId: A }, { type: 'add_related_persons', personIds: [STAFF] }]);
    expect(people({ ...start, assigneeId: undefined }, [], [B]).actions).toEqual([{ type: 'assign_request', personId: B, boardId: 'board0001' }]);
  });
  it('a related person who has no Trello stays; so does a member nobody is bound to', () => {
    const job = { ...start, relatedPersonIds: ['no.trello@tdfb.co'] };
    expect(take(job, [edited(made(job, [A]), { memberIds: ['mA', 'mB', 'nobody'] })]).job.relatedPersonIds).toEqual(['no.trello@tdfb.co', B]);
  });
  it('two owners, a card each: neither card has both, and nobody is taken off because of that (FU-79)', () => {
    const job = { ...start, handlerId: B };
    const cards = [made(job, [A]), made(job, [B], 'board0002')] as const;
    expect(take(job, cards).actions).toEqual([]);
    expect(take(job, [cards[0], edited(cards[1], { memberIds: ['mB', 'mS'] })]).job).toMatchObject({ assigneeId: A, handlerId: B, relatedPersonIds: [STAFF] });
    // The second one is off their card: no longer handed to them. On the other card too: still theirs.
    expect(take(job, [cards[0], edited(cards[1], { memberIds: [] })]).actions).toEqual([{ type: 'remove_handler', personId: B }]);
    expect(take(job, [edited(cards[0], { memberIds: ['mA', 'mB'] }), edited(cards[1], { memberIds: [] })]).actions).toEqual([]);
    // The main owner is off theirs: the second one has the job.
    expect(take(job, [edited(cards[0], { memberIds: [] }), cards[1]]).actions).toEqual([{ type: 'assign_request', personId: B, previousId: A }]);
  });
  it('undone in OSS right after it was taken: the card follows OSS, it is not taken again', () => {
    const world = people(start, [A], [B]);
    expect(take(start, world.cards).actions).toEqual([]);
    expect(cardSync(cardJob(start, [A]), world.cards[0]!.sent, world.cards[0]!.card, world.cards[0]!.context)).toEqual({ memberIds: ['mA'] });
  });
  it('done on one card is done for both, and the other card is told (D-TP-52)', () => {
    const job = { ...start, handlerId: B };
    const world = take(job, [made(job, [A]), edited(made(job, [B], 'board0002'), { complete: true })]);
    expect(kinds(world)).toEqual(['complete_request']);
    expect(settle(world, { board0001: [A], board0002: [B] }).map(({ change }) => change)).toEqual([{ complete: true }, {}]);
  });
});

describe('a confidential job (D-TP-29/64, Q-TP-18)', () => {
  it('`ลับ` put on a card: that card keeps the team’s words, the other card loses OSS’s, OSS keeps neither', () => {
    const job = { ...start, handlerId: B, relatedPersonIds: [STAFF] };
    const one = made(job, [A, STAFF]);
    const world = take(job, [edited(one, { labelIds: [...one.card.labelIds, lid('confidential')], name: 'ใหม่' }), made(job, [B], 'board0002')]);
    expect(kinds(world)).toEqual(['mark_confidential']);
    // Nobody related may read it any more, and they stay on the card: it is the team's board (D-TP-29).
    const outbound = world.cards.map((card) => ({ ...card, context: { ...card.context, directory: { mA: directory.mA, mB: directory.mB } } }));
    const cards = settle({ ...world, cards: outbound }, { board0001: [A], board0002: [B] });
    expect(cards[0]!.change).toEqual({});
    expect(cards[1]!.change).toMatchObject({ name: 'งานภายใน GM-0001' });
    expect(JSON.stringify(cards.map(({ card: { sent, seen } }) => [sent, seen]))).not.toMatch(/ใหม่|ซ่อมแอร์|น้ำหยด/);
  });
  const secret = { ...start, isConfidential: true };
  it('its words never come back, `ลับ` taken off is put on again, somebody put on is only related', () => {
    const one = made(secret, [A]);
    const world = take(secret, [edited(one, { name: 'อะไรก็ได้', labelIds: one.card.labelIds.filter((id) => id !== lid('confidential')), memberIds: ['mA', 'mS'] })]);
    expect(world.actions).toEqual([{ type: 'add_related_persons', personIds: [STAFF] }]);
    expect(world.cards[0]!.sent.personIds).toEqual([A]);
    expect(settle(world, { board0001: [A] })[0]!.change.labelIds).toContain(lid('confidential'));
  });
  it('no longer confidential in OSS: the label still on the card does not make it so again', () => {
    expect(take(start, [made(secret, [A])]).actions).toEqual([]);
  });
});

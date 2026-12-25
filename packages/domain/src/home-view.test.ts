// U08 (A23) — the numbers of the GM home page are the board's, and each is the length of its own list.
import { describe, expect, it } from 'vitest';
import { HOME_LISTS, NO_BOARD_FILTER, boardTotals, groupBoard, homeView, type BoardCard, type SlaDisplay } from './index';

const NOW = Date.parse('2027-01-11T10:00:00+07:00');
const HOUR = 3_600_000;
type Card = BoardCard & { readonly sla: SlaDisplay };
const card = (requestId: string, over: Partial<Card> = {}): Card => ({
  requestId, number: requestId, title: requestId, category: 'assets_facilities', topic: 'asset_it', priority: 'normal', status: 'in_progress',
  assigneeId: 'other', assigneeLabel: 'คุณบี', isConfidential: false, createdAt: NOW - HOUR, lastUpdatedAt: NOW - HOUR, stale: false, sla: 'unset', ...over,
});
const CARDS: readonly Card[] = [
  card('calm', { assigneeId: 'me', assigneeLabel: 'ฉัน', priority: 'very_urgent' }),
  card('late', { assigneeId: 'me', assigneeLabel: 'ฉัน', sla: 'over', status: 'waiting' }),
  card('soon', { handlerId: 'me', handlerLabel: 'ฉัน', sla: 'near' }),
  card('held', { status: 'on_hold', stale: true, topic: 'asset_maintenance' }),
  card('nobody', { status: 'queued', assigneeId: undefined, assigneeLabel: undefined, isConfidential: true, sla: 'over' }),
  card('forgotten', { staleThresholdAt: NOW - 1 }),
  card('done', { assigneeId: 'me', status: 'completed', completedAt: NOW - HOUR, sla: 'over', topic: 'asset_maintenance' }),
  card('dropped', { assigneeId: 'me', status: 'cancelled', cancelledAt: NOW - HOUR }),
];
const view = (cards = CARDS) => homeView(cards, { now: NOW, me: 'me', slaOf: (job) => job.sla });
const ids = (jobs: readonly Card[]) => jobs.map((job) => job.requestId);

describe('homeView', () => {
  it('every number is the board’s', () => {
    const { lists } = view();
    const totals = boardTotals(CARDS, NOW, 'me');
    expect({ open: lists.open.length, mine: lists.mine.length, unassigned: lists.unassigned.length, waiting: lists.waiting.length, onHold: lists.on_hold.length, stale: lists.stale.length }).toEqual(totals);
    expect(totals).toEqual({ open: 6, mine: 3, unassigned: 1, waiting: 1, onHold: 1, stale: 2 });
  });
  it('the late ones first, then those nearly late, then as on the board; a finished job is in no list', () => {
    const { lists } = view();
    expect(ids(lists.mine)).toEqual(['late', 'soon', 'calm']);
    expect([ids(lists.over).sort(), ids(lists.near), ids(lists.repair)]).toEqual([['late', 'nobody'], ['soon'], ['held']]);
    for (const key of HOME_LISTS) expect(ids(lists[key]), key).not.toEqual(expect.arrayContaining(['done']));
  });
  it('what each person has is their group on the board, late ones apart; nobody’s last', () => {
    expect(view().loads).toEqual([
      { key: 'me', label: 'ฉัน', open: 3, over: 1 },
      { key: 'other', label: 'คุณบี', open: 3, over: 0 },
      { key: 'none', label: undefined, open: 1, over: 1 },
    ]);
    const groups = groupBoard(CARDS, 'person', NO_BOARD_FILTER, { now: NOW, me: 'me' });
    expect(view().loads.map(({ key, open }) => [key, open])).toEqual(groups.map((group) => [group.key, group.cards.length]));
  });
  it('no jobs', () => {
    expect(view([])).toMatchObject({ lists: { open: [], mine: [] }, loads: [{ key: 'none', open: 0, over: 0 }] });
  });
});

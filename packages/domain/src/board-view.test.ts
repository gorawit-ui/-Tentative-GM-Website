// U03 (D-TP-48) — how the GM board filters, orders and groups the cards it has loaded.
import { describe, expect, it } from 'vitest';
import type { Instant } from '@gm/time';
import { NO_BOARD_FILTER, activeFilterCount, boardTotals, groupBoard, isStaleNow, matchesBoardFilter, type BoardCard, type BoardFilter } from './index';

const NOW: Instant = Date.parse('2026-12-23T10:00:00+07:00');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ME = 'me@x';

let serial = 0;
const card = (over: Partial<BoardCard> = {}): BoardCard => {
  serial += 1;
  return {
    requestId: `r${serial}`,
    number: `GM-${String(serial).padStart(4, '0')}`,
    title: `งาน ${serial}`,
    category: 'assets_facilities',
    priority: 'normal',
    status: 'queued',
    isConfidential: false,
    stale: false,
    createdAt: NOW - serial * HOUR,
    lastUpdatedAt: NOW - serial * HOUR,
    ...over,
  };
};
const filter = (over: Partial<BoardFilter>): BoardFilter => ({ ...NO_BOARD_FILTER, ...over });
const ids = (cards: readonly BoardCard[]) => cards.map((item) => item.requestId);

describe('matchesBoardFilter', () => {
  it('no filter keeps everything, the unassigned and the confidential included', () => {
    expect(matchesBoardFilter(card(), NO_BOARD_FILTER, ME)).toBe(true);
    expect(matchesBoardFilter(card({ isConfidential: true }), NO_BOARD_FILTER, ME)).toBe(true);
  });

  it('quick filters: “ของฉัน” and “ยังไม่มอบหมาย”', () => {
    expect(matchesBoardFilter(card({ assigneeId: ME }), filter({ quick: 'mine' }), ME)).toBe(true);
    expect(matchesBoardFilter(card({ assigneeId: 'other@x' }), filter({ quick: 'mine' }), ME)).toBe(false);
    expect(matchesBoardFilter(card(), filter({ quick: 'mine' }), ME)).toBe(false);
    expect(matchesBoardFilter(card(), filter({ quick: 'unassigned' }), ME)).toBe(true);
    expect(matchesBoardFilter(card({ assigneeId: ME }), filter({ quick: 'unassigned' }), ME)).toBe(false);
  });

  it.each<[string, Partial<BoardFilter>, Partial<BoardCard>, Partial<BoardCard>]>([
    ['category', { category: 'damage' }, { category: 'damage' }, {}],
    ['topic', { topic: 'asset_it' }, { topic: 'asset_it' }, { topic: 'asset_cleaning' }],
    ['a job without a topic never matches a topic', { topic: 'asset_it' }, { topic: 'asset_it' }, {}],
    ['priority', { priority: 'very_urgent' }, { priority: 'very_urgent' }, {}],
    ['location', { locationId: 'loc-wh300' }, { locationId: 'loc-wh300' }, { locationId: 'loc-fac17' }],
    ['ส่วนกลาง = no location (D-TP-12)', { locationId: 'none' }, {}, { locationId: 'loc-fac17' }],
    ['assignee', { assigneeId: 'a@x' }, { assigneeId: 'a@x' }, { assigneeId: 'b@x' }],
    ['status', { status: 'on_hold' }, { status: 'on_hold' }, { status: 'waiting' }],
    ['confidential only', { confidential: 'only' }, { isConfidential: true }, {}],
    ['without confidential', { confidential: 'none' }, {}, { isConfidential: true }],
  ])('%s', (_name, wanted, yes, no) => {
    expect(matchesBoardFilter(card(yes), filter(wanted), ME)).toBe(true);
    expect(matchesBoardFilter(card(no), filter(wanted), ME)).toBe(false);
  });

  it('filters add up', () => {
    const both = filter({ quick: 'mine', priority: 'urgent' });
    expect(matchesBoardFilter(card({ assigneeId: ME, priority: 'urgent' }), both, ME)).toBe(true);
    expect(matchesBoardFilter(card({ assigneeId: ME }), both, ME)).toBe(false);
  });

  it('text looks in the number and the title, without case and outer spaces', () => {
    const job = card({ number: 'GM-0427', title: 'ซ่อมแอร์ ห้อง Meeting' });
    for (const text of ['0427', 'gm-0427', ' แอร์ ', 'MEETING']) expect(matchesBoardFilter(job, filter({ text }), ME), text).toBe(true);
    expect(matchesBoardFilter(job, filter({ text: 'ประตู' }), ME)).toBe(false);
    expect(matchesBoardFilter(job, filter({ text: '   ' }), ME)).toBe(true);
  });

  it('activeFilterCount counts the choices of the filter sheet, not the quick filter or the text', () => {
    expect(activeFilterCount(NO_BOARD_FILTER)).toBe(0);
    expect(activeFilterCount(filter({ quick: 'mine', text: 'x', category: 'damage', status: 'queued' }))).toBe(2);
  });
});

describe('groupBoard by status', () => {
  it('every status in working order, on hold after waiting, empty groups kept', () => {
    expect(groupBoard([], 'status', NO_BOARD_FILTER, { now: NOW, me: ME }).map((group) => group.key)).toEqual(['queued', 'in_progress', 'waiting', 'on_hold', 'completed', 'cancelled']);
  });

  it('open groups: the most urgent first, then the oldest', () => {
    const old = card({ createdAt: NOW - 9 * DAY });
    const fresh = card({ createdAt: NOW - DAY });
    const urgent = card({ priority: 'very_urgent', createdAt: NOW });
    const later = card({ priority: 'not_urgent', createdAt: NOW - 30 * DAY });
    expect(ids(groupBoard([fresh, later, old, urgent], 'status', NO_BOARD_FILTER, { now: NOW, me: ME })[0]?.cards ?? [])).toEqual(ids([urgent, old, fresh, later]));
  });

  it('“เสร็จแล้ว”: awaiting confirmation first whatever its age, then the latest closed; past 168 hours is gone', () => {
    const awaiting = card({ status: 'completed', completedAt: NOW - 30 * DAY });
    const closed = card({ status: 'completed', closedAt: NOW - 2 * DAY });
    const latest = card({ status: 'completed', closedAt: NOW - HOUR });
    const old = card({ status: 'completed', closedAt: NOW - 7 * DAY });
    const cancelled = card({ status: 'cancelled', cancelledAt: NOW - HOUR });
    const oldCancelled = card({ status: 'cancelled', cancelledAt: NOW - 8 * DAY });
    const groups = groupBoard([closed, old, latest, awaiting, cancelled, oldCancelled], 'status', NO_BOARD_FILTER, { now: NOW, me: ME });
    expect(ids(groups.find((group) => group.key === 'completed')?.cards ?? [])).toEqual(ids([awaiting, latest, closed]));
    expect(ids(groups.find((group) => group.key === 'cancelled')?.cards ?? [])).toEqual(ids([cancelled]));
  });

  it('applies the filter; a status filter leaves only that group', () => {
    const mine = card({ assigneeId: ME });
    const groups = groupBoard([mine, card()], 'status', filter({ quick: 'mine' }), { now: NOW, me: ME });
    expect(groups.flatMap((group) => ids(group.cards))).toEqual([mine.requestId]);
    expect(groupBoard([mine], 'status', filter({ status: 'on_hold' }), { now: NOW, me: ME }).map((group) => group.key)).toEqual(['on_hold']);
  });
});

describe('groupBoard by person and by place', () => {
  it('person: my own first, then by name, “ยังไม่มอบหมาย” last and always there', () => {
    const cards = [card(), card({ assigneeId: 'b@x', assigneeLabel: 'พลอย' }), card({ assigneeId: 'a@x', assigneeLabel: 'กานต์' }), card({ assigneeId: ME, assigneeLabel: 'เอม' })];
    expect(groupBoard(cards, 'person', NO_BOARD_FILTER, { now: NOW, me: ME }).map((group) => [group.key, group.label])).toEqual([
      [ME, 'เอม'],
      ['a@x', 'กานต์'],
      ['b@x', 'พลอย'],
      ['none', undefined],
    ]);
    expect(groupBoard([], 'person', NO_BOARD_FILTER, { now: NOW, me: ME }).map((group) => group.key)).toEqual(['none']);
  });

  it('U10: a job two people have is both people’s, but one job in the totals', () => {
    const shared = card({ assigneeId: 'a@x', assigneeLabel: 'กานต์', handlerId: ME, handlerLabel: 'เอม' });
    expect(['a@x', ME, 'b@x'].map((who) => matchesBoardFilter(shared, filter({ quick: 'mine' }), who))).toEqual([true, true, false]);
    expect(['a@x', ME, 'b@x'].map((assigneeId) => matchesBoardFilter(shared, filter({ assigneeId }), ME))).toEqual([true, true, false]);
    expect(boardTotals([shared, card()], NOW, ME)).toMatchObject({ open: 2, mine: 1, unassigned: 1 });
    const groups = (chosen: BoardFilter) => groupBoard([shared], 'person', chosen, { now: NOW, me: ME }).map((group) => [group.key, group.label, group.cards.length]);
    expect(groups(NO_BOARD_FILTER)).toEqual([[ME, 'เอม', 1], ['a@x', 'กานต์', 1], ['none', undefined, 0]]);
    // Asked for one person: only that person's group.
    expect(groups(filter({ quick: 'mine' }))).toEqual([[ME, 'เอม', 1], ['none', undefined, 0]]);
    expect(groups(filter({ assigneeId: 'a@x' }))).toEqual([['a@x', 'กานต์', 1], ['none', undefined, 0]]);
  });

  it('place: in the order given, a place that is not listed after them, ส่วนกลาง last', () => {
    const cards = [card(), card({ locationId: 'loc-b' }), card({ locationId: 'loc-gone' }), card({ locationId: 'loc-a' })];
    expect(groupBoard(cards, 'place', NO_BOARD_FILTER, { now: NOW, me: ME, places: ['loc-a', 'loc-b', 'loc-empty'] }).map((group) => group.key)).toEqual(['loc-a', 'loc-b', 'loc-gone', 'none']);
  });

  it('shows open jobs only, unless a status is chosen in the filter', () => {
    const closed = card({ status: 'completed', closedAt: NOW - HOUR, assigneeId: ME });
    const open = card({ status: 'on_hold', assigneeId: ME });
    expect(groupBoard([closed, open], 'person', NO_BOARD_FILTER, { now: NOW, me: ME })[0]?.cards).toEqual([open]);
    expect(groupBoard([closed, open], 'person', filter({ status: 'completed' }), { now: NOW, me: ME })[0]?.cards).toEqual([closed]);
  });
});

describe('totals and stale', () => {
  it('counts the open jobs of the whole team', () => {
    const cards = [card(), card({ status: 'waiting', assigneeId: ME }), card({ status: 'on_hold', assigneeId: 'a@x', stale: true }), card({ status: 'completed', closedAt: NOW - HOUR })];
    expect(boardTotals(cards, NOW, ME)).toEqual({ open: 3, mine: 1, unassigned: 1, waiting: 1, onHold: 1, stale: 1 });
  });

  it('a job turns stale on screen at its threshold without a new write, and only while open (U4)', () => {
    expect(isStaleNow(card({ staleThresholdAt: NOW }), NOW)).toBe(false);
    expect(isStaleNow(card({ staleThresholdAt: NOW - 1 }), NOW)).toBe(true);
    expect(isStaleNow(card({ stale: true }), NOW)).toBe(true);
    expect(isStaleNow(card({ status: 'completed', closedAt: NOW, stale: true }), NOW)).toBe(false);
  });
});

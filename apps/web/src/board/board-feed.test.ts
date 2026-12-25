// U03 (Part 6 §6.11, FU-13) — the live board: one listener per query, pages that follow each other's
// last document, nothing cut silently, and every listener stopped when the board closes.
import { describe, expect, it, vi } from 'vitest';
import type { BoardQuery } from '@gm/contracts';
import { boardRecentCutoff } from '@gm/time';
import { BoardFeed, type FeedPage } from './board-feed';

const START = Date.parse('2026-12-23T10:00:00+07:00');
const HOUR = 3_600_000;
const LIMIT = 200;

interface Subscription {
  readonly query: BoardQuery;
  readonly after: string | undefined;
  readonly next: (page: FeedPage<string>) => void;
  readonly fail: () => void;
  stopped: boolean;
}

const doc = (id: string, over: Record<string, unknown> = {}): FeedPage<string>['docs'][number] => ({
  id,
  data: { request_number: id, summary_title: id, category: 'assets_facilities', priority: 'normal', status: 'queued', is_confidential: false, stale: false, created_at: START, last_updated_at: START, ...over },
});
/** `count` open jobs named from `prefix`; the cursor is the last ID. */
const page = (prefix: string, count: number, live = true): FeedPage<string> => {
  const docs = Array.from({ length: count }, (_, index) => doc(`${prefix}${index}`));
  const last = docs.at(-1);
  return { docs, live, ...(last === undefined ? {} : { last: { cursor: last.id, key: last.id } }) };
};
const of = (...docs: FeedPage<string>['docs'][number][]): FeedPage<string> => {
  const last = docs.at(-1);
  return { docs, live: true, ...(last === undefined ? {} : { last: { cursor: last.id, key: last.id } }) };
};

function harness() {
  const all: Subscription[] = [];
  const clock = { now: START };
  const onChange = vi.fn();
  const feed = new BoardFeed<string>(
    (query, after, next, fail) => {
      const subscription: Subscription = { query, after, next, fail, stopped: false };
      all.push(subscription);
      return () => {
        subscription.stopped = true;
      };
    },
    () => clock.now,
    onChange,
  );
  const active = () => all.filter((subscription) => !subscription.stopped);
  const on = (field: string) => active().filter((subscription) => subscription.query.where?.field === field);
  const fillRest = () => ['awaiting_confirmation', 'closed_at', 'cancelled_at'].forEach((field) => on(field)[0]?.next(of()));
  return { feed, all, active, on, clock, onChange, fillRest };
}
const ids = (feed: BoardFeed<string>) => feed.state().cards.map((card) => card.requestId);

describe('BoardFeed', () => {
  it('opens exactly four listeners, each bounded, with the 168-hour cutoff', () => {
    const { feed, active } = harness();
    feed.start();
    feed.start();
    expect(active().map((subscription) => [subscription.query.where?.field, subscription.query.limit])).toEqual([
      ['status', LIMIT],
      ['awaiting_confirmation', LIMIT],
      ['closed_at', LIMIT],
      ['cancelled_at', LIMIT],
    ]);
    expect(active()[2]?.query.where?.value).toBe(boardRecentCutoff(START));
  });

  it('is ready when every section has answered', () => {
    const { feed, on, fillRest } = harness();
    feed.start();
    expect(feed.state()).toMatchObject({ ready: false, live: false });
    on('status')[0]?.next(page('a', 2));
    expect(feed.state().ready).toBe(false);
    fillRest();
    expect(feed.state()).toMatchObject({ ready: true, live: true, failed: false, more: [], syncedAt: START });
    expect(ids(feed)).toEqual(['a0', 'a1']);
  });

  it('stop() ends every listener and ignores what still arrives', () => {
    const { feed, all, active, onChange } = harness();
    feed.start();
    feed.stop();
    expect(active()).toEqual([]);
    onChange.mockClear();
    all[0]?.next(page('late', 1));
    expect(onChange).not.toHaveBeenCalled();
    expect(ids(feed)).toEqual([]);
  });

  it('a full page says there is more, and “โหลดเพิ่ม” continues after its last document', () => {
    const { feed, on, fillRest } = harness();
    feed.start();
    on('status')[0]?.next(page('a', LIMIT));
    fillRest();
    expect(feed.state().more).toEqual(['open']);
    feed.loadMore('open');
    expect(on('status').map((subscription) => subscription.after)).toEqual([undefined, 'a199']);
    expect(feed.state().loadingMore).toBe(true);
    on('status')[1]?.next(page('b', 3));
    expect(feed.state()).toMatchObject({ more: [], loadingMore: false });
    expect(ids(feed)).toHaveLength(LIMIT + 3);
  });

  it('the second page follows when a new job moves the end of the first; jobs in between stay on the board', () => {
    const { feed, on, fillRest, active } = harness();
    feed.start();
    on('status')[0]?.next(page('a', LIMIT));
    fillRest();
    feed.loadMore('open');
    on('status')[1]?.next(page('b', 3));
    // One more at the top: a199 falls off the first page.
    const moved = { ...page('a', LIMIT - 1), docs: [doc('new'), ...page('a', LIMIT - 1).docs] };
    on('status')[0]?.next(moved);
    expect(on('status').map((subscription) => subscription.after)).toEqual([undefined, 'a198']);
    expect(active()).toHaveLength(5);
    expect(ids(feed)).toContain('b0');
    on('status')[1]?.next(of(doc('a199'), ...page('b', 3).docs));
    expect(ids(feed)).toHaveLength(LIMIT + 4);
    // Same end again: no new listener.
    const before = on('status')[1];
    on('status')[0]?.next(moved);
    expect(on('status')[1]).toBe(before);
  });

  it('when the first page is no longer full the second one is dropped', () => {
    const { feed, on, fillRest } = harness();
    feed.start();
    on('status')[0]?.next(page('a', LIMIT));
    fillRest();
    feed.loadMore('open');
    on('status')[1]?.next(page('b', 1));
    on('status')[0]?.next(page('a', 5));
    expect(on('status')).toHaveLength(1);
    expect(ids(feed)).toHaveLength(5);
  });

  it('a job in two sections for a moment is one card: the newer one', () => {
    const { feed, on, fillRest } = harness();
    feed.start();
    on('status')[0]?.next(of(doc('x')));
    fillRest();
    on('awaiting_confirmation')[0]?.next(of(doc('x', { status: 'completed', last_updated_at: START + 1 })));
    expect(feed.state().cards.map((card) => [card.requestId, card.status])).toEqual([['x', 'completed']]);
  });

  it('offline: keeps the last data and says since when; live again clears it', () => {
    const { feed, on, fillRest, clock } = harness();
    feed.start();
    on('status')[0]?.next(page('a', 2));
    fillRest();
    clock.now += HOUR;
    on('status')[0]?.next(page('a', 2, false));
    expect(feed.state()).toMatchObject({ ready: true, live: false, syncedAt: START + HOUR });
    clock.now += HOUR;
    on('status')[0]?.next({ docs: [], live: false });
    expect(ids(feed)).toEqual(['a0', 'a1']);
    expect(feed.state().syncedAt).toBe(START + HOUR);
    on('status')[0]?.next(page('a', 1));
    expect(feed.state()).toMatchObject({ live: true, syncedAt: START + 2 * HOUR });
  });

  it('offline from the start is not “no jobs”', () => {
    const { feed, active } = harness();
    feed.start();
    active().forEach((subscription) => subscription.next({ docs: [], live: false }));
    expect(feed.state()).toMatchObject({ ready: false, live: false });
  });

  it('a refused section keeps the others and its last data; retry opens it again', () => {
    const { feed, on, all, fillRest, active } = harness();
    feed.start();
    on('status')[0]?.next(page('a', 2));
    fillRest();
    all[0]?.fail();
    expect(feed.state()).toMatchObject({ ready: true, failed: true });
    expect(ids(feed)).toEqual(['a0', 'a1']);
    feed.retry();
    expect(active()).toHaveLength(4);
    on('status')[0]?.next(page('a', 1));
    expect(feed.state().failed).toBe(false);
    expect(ids(feed)).toEqual(['a0']);
  });

  it('the cutoff moves: after a day, or back in the foreground after an hour — only the two closed sections ask again', () => {
    const { feed, on, clock, fillRest, active } = harness();
    feed.start();
    on('status')[0]?.next(of());
    fillRest();
    on('closed_at')[0]?.next(of(doc('c', { status: 'completed', closed_at: START - HOUR })));
    const open = on('status')[0];
    clock.now += HOUR - 1;
    feed.rollCutoff(true);
    expect(on('closed_at')[0]?.query.where?.value).toBe(boardRecentCutoff(START));
    clock.now += 1;
    feed.rollCutoff(false);
    expect(on('closed_at')[0]?.query.where?.value).toBe(boardRecentCutoff(START));
    feed.rollCutoff(true);
    expect(on('closed_at')[0]?.query.where?.value).toBe(boardRecentCutoff(START + HOUR));
    expect(on('cancelled_at')[0]?.query.where?.value).toBe(boardRecentCutoff(START + HOUR));
    expect(on('status')[0]).toBe(open);
    expect(active()).toHaveLength(4);
    // The cards stay until the new answer comes.
    expect(ids(feed)).toEqual(['c']);
  });

  it('M03: a page of one category reads only that category, in every section', () => {
    const seen: BoardQuery[] = [];
    const feed = new BoardFeed<string>((query) => (seen.push(query), () => undefined), () => START, () => undefined, 'assets_facilities');
    feed.start();
    expect(seen.map((query) => query.category)).toEqual(Array(4).fill('assets_facilities'));
  });
});

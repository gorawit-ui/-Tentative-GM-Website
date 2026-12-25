// M03 — the maintenance page: topic → place, and numbers that are always those of the jobs listed.
import { describe, expect, it } from 'vitest';
import type { BoardCard } from './board-view';
import { maintenanceView, type MaintenanceFocus } from './maintenance-view';
import type { SlaDisplay } from './sla';

const NOW = Date.parse('2026-12-23T10:00:00+07:00');
const HOUR = 3_600_000;
type Card = BoardCard & { readonly sla: SlaDisplay };
const card = (requestId: string, over: Partial<Card> = {}): Card => ({
  requestId, number: requestId, title: requestId, category: 'assets_facilities', topic: 'asset_maintenance', priority: 'normal', status: 'queued',
  isConfidential: false, createdAt: NOW - HOUR, lastUpdatedAt: NOW - HOUR, stale: false, sla: 'unset', ...over,
});
const CARDS: readonly Card[] = [
  card('air', { locationId: 'loc-b', sla: 'over', status: 'on_hold' }),
  card('door', { locationId: 'loc-a', sla: 'near', priority: 'urgent' }),
  card('lamp', { locationId: 'loc-a', sla: 'ok', createdAt: NOW - 9 * HOUR }),
  card('roof', { sla: 'paused', status: 'waiting' }),
  card('laptop', { topic: 'asset_it', locationId: 'loc-a', isConfidential: true }),
  card('mystery', { topic: undefined, locationId: 'loc-gone' }),
  card('done', { status: 'completed', completedAt: NOW - HOUR, sla: 'over' }),
  card('long-done', { status: 'completed', completedAt: NOW - 999 * HOUR, closedAt: NOW - 998 * HOUR }),
  card('bill', { category: 'purchasing_bills', topic: 'buy_supplies' as never }),
];
const view = (focus: MaintenanceFocus = 'all', filter = {}) => maintenanceView(CARDS, { quick: 'all', text: '', ...filter }, focus, { now: NOW, me: '', places: ['loc-a', 'loc-b'], slaOf: (job) => job.sla });
const listed = (shown: ReturnType<typeof view>) => shown.topics.flatMap((topic) => topic.places.flatMap((place) => place.cards.map((job) => job.requestId)));

describe('maintenanceView', () => {
  it('open jobs of the category by topic then place, in the order of the topics and of the Admin; the rest last', () => {
    expect(view().topics.map((topic) => [topic.key, topic.places.map((place) => [place.key, place.cards.map((job) => job.requestId)])])).toEqual([
      ['asset_maintenance', [['loc-a', ['door', 'lamp']], ['loc-b', ['air']], ['none', ['roof']]]],
      ['asset_it', [['loc-a', ['laptop']]]],
      ['none', [['loc-gone', ['mystery']]]],
    ]);
  });
  it('counts: an overdue job on hold is in both', () => {
    expect(view().counts).toEqual({ all: 6, over: 1, near: 1, on_hold: 1 });
    expect(view().topics[0]).toMatchObject({ counts: { all: 4, over: 1, near: 1, on_hold: 1 } });
    expect(view().topics[0]?.places[1]).toMatchObject({ counts: { all: 1, over: 1, near: 0, on_hold: 1 } });
  });
  it.each(['all', 'over', 'near', 'on_hold'] as const)('“%s”: the list has as many jobs as its number, and the numbers stay', (focus) => {
    for (const filter of [{}, { locationId: 'loc-a' }, { priority: 'urgent' }, { topic: 'asset_it' }, { status: 'completed' }]) {
      const shown = view(focus, filter);
      expect(listed(shown)).toHaveLength(shown.counts[focus]);
      expect(shown.counts).toEqual(view('all', filter).counts);
      expect(shown.topics.reduce((sum, topic) => sum + topic.counts.all, 0)).toBe(shown.counts[focus]);
    }
  });
  it('finished jobs only when asked for, and not older than the live board', () => {
    expect(listed(view('all', { status: 'completed' }))).toEqual(['done']);
  });
});

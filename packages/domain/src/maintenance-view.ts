// M03 (D-TP-15, D-TP-57) — the GM team's maintenance page: the jobs of one category by topic, then by place,
// and the numbers over them. The numbers are counted from the very jobs listed, so they cannot disagree.
// Pure; like the board it includes confidential jobs, so nothing here is for a viewer.
import type { Instant } from '@gm/time';
import { boardSection, isOnLiveBoard } from './board';
import { BOARD_NONE, compareCards, matchesBoardFilter, type BoardCard, type BoardFilter } from './board-view';
import type { GmCategory } from './request-creation';
import type { SlaDisplay } from './sla';
import { TOPICS, type TopicCode } from './trello-taxonomy';

export const MAINTENANCE_CATEGORY = 'assets_facilities' satisfies GmCategory;

/** What a number of the summary stands for; choosing one lists exactly those jobs. */
export const MAINTENANCE_FOCUSES = ['all', 'over', 'near', 'on_hold'] as const;
export type MaintenanceFocus = (typeof MAINTENANCE_FOCUSES)[number];
export type MaintenanceCounts = Readonly<Record<MaintenanceFocus, number>>;

export interface MaintenancePlace<Card> {
  /** A location ID or `BOARD_NONE` (ส่วนกลาง). */
  readonly key: string;
  readonly counts: MaintenanceCounts;
  readonly cards: readonly Card[];
}
export interface MaintenanceTopic<Card> {
  /** A topic or `BOARD_NONE`. */
  readonly key: TopicCode | typeof BOARD_NONE;
  readonly counts: MaintenanceCounts;
  readonly places: readonly MaintenancePlace<Card>[];
}
export interface MaintenanceView<Card> {
  /** Of everything the filter lets through, whichever number is chosen. */
  readonly counts: MaintenanceCounts;
  readonly topics: readonly MaintenanceTopic<Card>[];
}
export interface MaintenanceContext<Card> {
  readonly now: Instant;
  readonly me: string;
  /** Location IDs in the Admin's order. */
  readonly places: readonly string[];
  readonly slaOf: (card: Card) => SlaDisplay;
}

const TOPIC_ORDER = Object.keys(TOPICS);
const rankIn = (order: readonly string[], key: string) => (key === BOARD_NONE ? Infinity : order.includes(key) ? order.indexOf(key) : order.length);

function groupBy<Card>(cards: readonly Card[], keyOf: (card: Card) => string, order: readonly string[]): readonly (readonly [string, readonly Card[]])[] {
  const groups = new Map<string, Card[]>();
  for (const card of cards) groups.set(keyOf(card), [...(groups.get(keyOf(card)) ?? []), card]);
  return [...groups].sort(([a], [b]) => (rankIn(order, a) === rankIn(order, b) ? a.localeCompare(b) : rankIn(order, a) - rankIn(order, b)));
}

/** By place in the Admin's order, ส่วนกลาง (`BOARD_NONE`) last. */
export function groupByPlace<Card extends { readonly locationId?: string | undefined }>(cards: readonly Card[], places: readonly string[]): readonly (readonly [string, readonly Card[]])[] {
  return groupBy(cards, (card) => card.locationId ?? BOARD_NONE, places);
}

/** Open jobs, unless the filter asks for a status; closed ones as long as the board keeps them (7 days). */
export function maintenanceView<Card extends BoardCard>(cards: readonly Card[], filter: BoardFilter, focus: MaintenanceFocus, { now, me, places, slaOf }: MaintenanceContext<Card>): MaintenanceView<Card> {
  const fits = (card: Card, by: MaintenanceFocus) => by === 'all' || (by === 'on_hold' ? card.status === 'on_hold' : slaOf(card) === by);
  const count = (some: readonly Card[]) => Object.fromEntries(MAINTENANCE_FOCUSES.map((by) => [by, some.filter((card) => fits(card, by)).length])) as Record<MaintenanceFocus, number>;
  const passed = cards.filter(
    (card) =>
      card.category === MAINTENANCE_CATEGORY &&
      matchesBoardFilter(card, filter, me) &&
      (filter.status === undefined ? boardSection(card, now) === 'open' : isOnLiveBoard(card, now)),
  );
  const listed = passed.filter((card) => fits(card, focus)).sort(compareCards);
  return {
    counts: count(passed),
    topics: groupBy(listed, (card) => card.topic ?? BOARD_NONE, TOPIC_ORDER).map(([key, ofTopic]) => ({
      key: key as TopicCode | typeof BOARD_NONE,
      counts: count(ofTopic),
      places: groupByPlace(ofTopic, places).map(([place, there]) => ({ key: place, counts: count(there), cards: there })),
    })),
  };
}

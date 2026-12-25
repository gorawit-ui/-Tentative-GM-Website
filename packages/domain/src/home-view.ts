// U08 (A23, SC-9, D-TP-69) — the GM team's home page: the numbers on top, the jobs behind each of them, and how much
// everyone has. A number is the length of its own list, and the lists use the board's own rules, so the page cannot
// disagree with itself or with the board. Pure; it includes confidential jobs, so nothing here is for a viewer.
import type { Instant } from '@gm/time';
import { boardSection } from './board';
import { NO_BOARD_FILTER, compareCards, groupBoard, isStaleNow, type BoardCard } from './board-view';
import { ownerIds } from './lifecycle';
import { REPAIR_TOPIC } from './repair-details';
import type { SlaDisplay } from './sla';

export const HOME_LISTS = ['mine', 'open', 'near', 'over', 'waiting', 'on_hold', 'unassigned', 'stale', 'repair'] as const;
export type HomeList = (typeof HOME_LISTS)[number];

export interface HomeLoad {
  /** A person ID or `BOARD_NONE`. */
  readonly key: string;
  readonly label?: string | undefined;
  readonly open: number;
  readonly over: number;
}
export interface HomeView<Card> {
  readonly lists: Readonly<Record<HomeList, readonly Card[]>>;
  /** Me first, then by name, nobody's jobs last; a job two people have counts for both (U10), as on the board. */
  readonly loads: readonly HomeLoad[];
}

export function homeView<Card extends BoardCard>(cards: readonly Card[], { now, me, slaOf }: { readonly now: Instant; readonly me: string; readonly slaOf: (card: Card) => SlaDisplay }): HomeView<Card> {
  const urgency = (card: Card) => ['over', 'near'].indexOf(slaOf(card)) + 1 || 3;
  const open = cards.filter((card) => boardSection(card, now) === 'open').sort((a, b) => urgency(a) - urgency(b) || compareCards(a, b));
  const fits: Readonly<Record<HomeList, (card: Card) => boolean>> = {
    mine: (card) => ownerIds(card).includes(me),
    open: () => true,
    near: (card) => slaOf(card) === 'near',
    over: (card) => slaOf(card) === 'over',
    waiting: (card) => card.status === 'waiting',
    on_hold: (card) => card.status === 'on_hold',
    unassigned: (card) => card.assigneeId === undefined,
    stale: (card) => isStaleNow(card, now),
    repair: (card) => card.topic === REPAIR_TOPIC,
  };
  return {
    lists: Object.fromEntries(HOME_LISTS.map((key) => [key, open.filter(fits[key])])) as unknown as Record<HomeList, readonly Card[]>,
    loads: groupBoard(cards, 'person', NO_BOARD_FILTER, { now, me }).map((group) => ({
      key: group.key,
      label: group.label,
      open: group.cards.length,
      over: group.cards.filter((card) => slaOf(card as Card) === 'over').length,
    })),
  };
}

// U03 (D-TP-48) — the GM board on screen: which of the loaded cards match the filter, how they are
// ordered and grouped (by status, person or place) and the team totals. Pure; the data is
// `gm_request_summaries`, which only the GM team may read (Rules), so confidential jobs are included here
// and marked — nothing in this file is for a viewer (their list is `viewer_jobs`, U07).
import type { Instant } from '@gm/time';
import { boardSection, isOnLiveBoard, type BoardFacts } from './board';
import type { RequestStatus } from './command-guards';
import type { GmCategory } from './request-creation';
import { ownerIds } from './lifecycle';
import { PRIORITIES, type Priority, type TopicCode } from './trello-taxonomy';

export interface BoardCard {
  readonly requestId: string;
  readonly number: string;
  readonly title: string;
  readonly category: GmCategory;
  readonly topic?: TopicCode | undefined;
  readonly priority: Priority;
  readonly status: RequestStatus;
  readonly locationId?: string | undefined;
  readonly assigneeId?: string | undefined;
  readonly assigneeLabel?: string | undefined;
  /** U10: the second person (“ผู้รับงานต่อ”); the job is theirs as much as the main owner's. */
  readonly handlerId?: string | undefined;
  readonly handlerLabel?: string | undefined;
  readonly isConfidential: boolean;
  readonly createdAt: Instant;
  readonly lastUpdatedAt: Instant;
  readonly completedAt?: Instant | undefined;
  readonly closedAt?: Instant | undefined;
  readonly cancelledAt?: Instant | undefined;
  readonly stale: boolean;
  readonly staleThresholdAt?: Instant | undefined;
}

/** Group key and filter value for “no location” (ส่วนกลาง, D-TP-12) and “no assignee”. */
export const BOARD_NONE = 'none';

export type BoardQuickFilter = 'all' | 'mine' | 'unassigned';

/** What the filter sheet chooses (absent = everything), the quick filter and the text typed. */
export interface BoardFilter {
  readonly quick: BoardQuickFilter;
  readonly text: string;
  readonly category?: GmCategory | undefined;
  readonly topic?: TopicCode | undefined;
  readonly priority?: Priority | undefined;
  /** A location ID or `BOARD_NONE`. */
  readonly locationId?: string | undefined;
  readonly assigneeId?: string | undefined;
  readonly status?: RequestStatus | undefined;
  readonly confidential?: 'only' | 'none' | undefined;
}
export const NO_BOARD_FILTER: BoardFilter = { quick: 'all', text: '' };

const SHEET_FIELDS = ['category', 'topic', 'priority', 'locationId', 'assigneeId', 'status', 'confidential'] as const satisfies readonly (keyof BoardFilter)[];
export type BoardFilterField = (typeof SHEET_FIELDS)[number];

export function activeFilterCount(filter: BoardFilter): number {
  return SHEET_FIELDS.filter((field) => filter[field] !== undefined).length;
}

const plain = (text: string) => text.normalize('NFC').trim().toLowerCase();

export function matchesBoardFilter(card: BoardCard, filter: BoardFilter, me: string): boolean {
  if (filter.quick === 'mine' && !ownerIds(card).includes(me)) return false;
  if (filter.quick === 'unassigned' && card.assigneeId !== undefined) return false;
  if (filter.category !== undefined && card.category !== filter.category) return false;
  if (filter.topic !== undefined && card.topic !== filter.topic) return false;
  if (filter.priority !== undefined && card.priority !== filter.priority) return false;
  if (filter.locationId !== undefined && (card.locationId ?? BOARD_NONE) !== filter.locationId) return false;
  if (filter.assigneeId !== undefined && !ownerIds(card).includes(filter.assigneeId)) return false;
  if (filter.status !== undefined && card.status !== filter.status) return false;
  if (filter.confidential !== undefined && card.isConfidential !== (filter.confidential === 'only')) return false;
  const text = plain(filter.text);
  return text === '' || plain(card.number).includes(text) || plain(card.title).includes(text);
}

/** Working order; `on_hold` is an open status of its own (D-TP-38), closed ones last. */
export const BOARD_STATUS_ORDER = ['queued', 'in_progress', 'waiting', 'on_hold', 'completed', 'cancelled'] as const satisfies readonly RequestStatus[];

const isOpen = (card: BoardFacts, now: Instant) => boardSection(card, now) === 'open';

/** Open: the most urgent first, then the oldest. Closed: awaiting confirmation first, then the latest. */
export function compareCards(a: BoardCard, b: BoardCard): number {
  const ended = (card: BoardCard) => card.closedAt ?? card.cancelledAt;
  if (a.status === 'completed' || a.status === 'cancelled') {
    return (ended(b) ?? Infinity) === (ended(a) ?? Infinity) ? (b.completedAt ?? 0) - (a.completedAt ?? 0) : (ended(b) ?? Infinity) - (ended(a) ?? Infinity);
  }
  return PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.createdAt - b.createdAt || (a.requestId < b.requestId ? -1 : 1);
}

export type BoardGrouping = 'status' | 'person' | 'place';
export interface BoardGroup {
  /** A status, a person ID, a location ID, or `BOARD_NONE`. */
  readonly key: string;
  /** The person's display name; the screen names statuses and places itself. */
  readonly label?: string | undefined;
  readonly cards: readonly BoardCard[];
}
export interface BoardGroupContext {
  readonly now: Instant;
  readonly me: string;
  /** Location IDs in the Admin's order. */
  readonly places?: readonly string[];
}

export function groupBoard(cards: readonly BoardCard[], by: BoardGrouping, filter: BoardFilter, { now, me, places = [] }: BoardGroupContext): readonly BoardGroup[] {
  const shown = cards.filter((card) => isOnLiveBoard(card, now) && matchesBoardFilter(card, filter, me));
  if (by === 'status') {
    return BOARD_STATUS_ORDER.filter((status) => filter.status === undefined || filter.status === status).map((status) => ({
      key: status,
      cards: shown.filter((card) => card.status === status).sort(compareCards),
    }));
  }
  // Who has what now: closed jobs only when that status is asked for.
  const listed = filter.status === undefined ? shown.filter((card) => isOpen(card, now)) : shown;
  const asked = [filter.quick === 'mine' ? me : undefined, filter.assigneeId].filter((id) => id !== undefined);
  const groups = new Map<string, BoardCard[]>(by === 'person' ? [[BOARD_NONE, []]] : []);
  for (const card of listed) {
    // U10: a job two people have is in both of their groups, or in that of the one person asked for.
    const owners = by === 'person' ? ownerIds(card).filter((id) => asked.length === 0 || asked.includes(id)) : [card.locationId ?? BOARD_NONE];
    for (const key of owners.length === 0 ? [BOARD_NONE] : owners) groups.set(key, [...(groups.get(key) ?? []), card]);
  }
  const labelOf = (key: string, group: readonly BoardCard[]) => group.map((card) => (card.assigneeId === key ? card.assigneeLabel : card.handlerLabel)).find((label) => label !== undefined);
  const rank = (key: string) => {
    if (key === BOARD_NONE) return Infinity;
    if (by === 'person') return key === me ? 0 : 1;
    const place = places.indexOf(key);
    return place < 0 ? places.length : place;
  };
  return [...groups]
    .map(([key, group]) => ({ key, ...(by === 'person' && key !== BOARD_NONE ? { label: labelOf(key, group) } : {}), cards: group.sort(compareCards) }))
    .sort((a, b) => (rank(a.key) === rank(b.key) ? (a.label ?? a.key).localeCompare(b.label ?? b.key, 'th') : rank(a.key) - rank(b.key)));
}

export interface BoardTotals {
  readonly open: number;
  readonly mine: number;
  readonly unassigned: number;
  readonly waiting: number;
  readonly onHold: number;
  readonly stale: number;
}

export function boardTotals(cards: readonly BoardCard[], now: Instant, me: string): BoardTotals {
  const open = cards.filter((card) => isOpen(card, now));
  const count = (test: (card: BoardCard) => boolean) => open.filter(test).length;
  return {
    open: open.length,
    mine: count((card) => ownerIds(card).includes(me)),
    unassigned: count((card) => card.assigneeId === undefined),
    waiting: count((card) => card.status === 'waiting'),
    onHold: count((card) => card.status === 'on_hold'),
    stale: count((card) => isStaleNow(card, now)),
  };
}

/** U4: the stored flag, or its threshold passed since the last write (the worker may not have run yet). */
export function isStaleNow(card: Pick<BoardCard, 'status' | 'closedAt' | 'cancelledAt' | 'stale' | 'staleThresholdAt'>, now: Instant): boolean {
  return isOpen(card, now) && (card.stale || (card.staleThresholdAt !== undefined && now > card.staleThresholdAt));
}

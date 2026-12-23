// U03 (D-TP-48) — which view and filter the board had, kept in this tab's sessionStorage for the same
// person: coming back from a job finds the board as it was. Never in the address (a filter names people by
// ID), never the text typed in the search box, and logout empties sessionStorage (device.ts).
import {
  BOARD_STATUS_ORDER,
  GM_CATEGORY_KEYS,
  NO_BOARD_FILTER,
  PRIORITIES,
  TOPICS,
  type BoardFilter,
  type BoardGrouping,
  type BoardQuickFilter,
  type TopicCode,
} from '@gm/domain';

export const BOARD_STATE_KEY = 'gm.board.view';
/** M03: the maintenance page has a filter of its own. */
export const MAINTENANCE_STATE_KEY = 'gm.maintenance.view';
const VERSION = 1;

/** `columns` is the same grouping by status, side by side (desktop only). */
export type BoardView = BoardGrouping | 'columns';
export const BOARD_VIEWS: readonly BoardView[] = ['status', 'columns', 'person', 'place'];

export interface BoardState {
  readonly view: BoardView;
  readonly filter: BoardFilter;
}

const DEFAULT_STATE: BoardState = { view: 'status', filter: NO_BOARD_FILTER };
const QUICK: readonly BoardQuickFilter[] = ['all', 'mine', 'unassigned'];
const oneOf = <T>(allowed: readonly T[], value: unknown): T | undefined => allowed.find((candidate) => candidate === value);
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

export function saveBoardState(storage: Storage, personId: string, { view, filter }: BoardState, key = BOARD_STATE_KEY): void {
  const { text: _typed, ...kept } = filter;
  try {
    storage.setItem(key, JSON.stringify({ v: VERSION, personId, view, filter: kept }));
  } catch {
    // A full or refusing storage only means the board opens with its default view next time.
  }
}

export function loadBoardState(storage: Storage, personId: string, key = BOARD_STATE_KEY): BoardState {
  try {
    const stored = JSON.parse(storage.getItem(key) ?? 'null') as Record<string, unknown> | null;
    if (stored?.v !== VERSION || stored.personId !== personId) return DEFAULT_STATE;
    const saved = (stored.filter ?? {}) as Record<string, unknown>;
    const choices = {
      category: oneOf(GM_CATEGORY_KEYS, saved.category),
      topic: oneOf(Object.keys(TOPICS) as TopicCode[], saved.topic),
      priority: oneOf(PRIORITIES, saved.priority),
      locationId: text(saved.locationId),
      assigneeId: text(saved.assigneeId),
      status: oneOf(BOARD_STATUS_ORDER, saved.status),
      confidential: oneOf(['only', 'none'] as const, saved.confidential),
    };
    return {
      view: oneOf(BOARD_VIEWS, stored.view) ?? 'status',
      filter: { quick: oneOf(QUICK, saved.quick) ?? 'all', text: '', ...Object.fromEntries(Object.entries(choices).filter(([, value]) => value !== undefined)) },
    };
  } catch {
    return DEFAULT_STATE;
  }
}

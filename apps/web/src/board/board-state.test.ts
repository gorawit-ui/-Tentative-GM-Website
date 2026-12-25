// U03 (D-TP-48) — the view and filter of the board stay in this tab for the same person; the text typed
// never does, and anything unusable is dropped.
import { describe, expect, it } from 'vitest';
import { NO_BOARD_FILTER } from '@gm/domain';
import { BOARD_STATE_KEY, loadBoardState, saveBoardState } from './board-state';

function memory(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

describe('board state in sessionStorage', () => {
  it('comes back for the same person, without the search text', () => {
    const storage = memory();
    saveBoardState(storage, 'me@x', { view: 'person', filter: { ...NO_BOARD_FILTER, quick: 'mine', text: 'เงินเดือน', category: 'damage', confidential: 'only' } });
    expect(storage.getItem(BOARD_STATE_KEY)).not.toContain('เงินเดือน');
    expect(loadBoardState(storage, 'me@x')).toEqual({ view: 'person', filter: { quick: 'mine', text: '', category: 'damage', confidential: 'only' } });
    expect(loadBoardState(storage, 'other@x')).toEqual({ view: 'status', filter: NO_BOARD_FILTER });
  });

  it('values that no longer exist are ignored', () => {
    const storage = memory();
    storage.setItem(BOARD_STATE_KEY, JSON.stringify({ v: 1, personId: 'me@x', view: 'gantt', filter: { quick: 'x', status: 'gone', topic: 'gone', priority: 'urgent', locationId: 7 } }));
    expect(loadBoardState(storage, 'me@x')).toEqual({ view: 'status', filter: { quick: 'all', text: '', priority: 'urgent' } });
    storage.setItem(BOARD_STATE_KEY, '{');
    expect(loadBoardState(storage, 'me@x')).toEqual({ view: 'status', filter: NO_BOARD_FILTER });
  });

  it('a storage that refuses never stops the board', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } } as unknown as Storage;
    expect(() => saveBoardState(broken, 'me@x', { view: 'status', filter: NO_BOARD_FILTER })).not.toThrow();
    expect(loadBoardState(broken, 'me@x').view).toBe('status');
  });
});

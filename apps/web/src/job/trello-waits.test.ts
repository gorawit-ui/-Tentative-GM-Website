// Y03 — everything that can wait on a card says what to do, and none of it shows a code.
import { describe, expect, it } from 'vitest';
import type { CardWaitsView } from '@gm/contracts';
import { trelloWaits } from './trello-waits';

describe('trelloWaits', () => {
  it('nothing waits: nothing is said', () => {
    expect(trelloWaits({})).toEqual([]);
  });
  it('one line for each, in words', () => {
    const view: CardWaitsView = {
      problems: ['NO_CATEGORY', 'MULTIPLE_CATEGORIES', 'MULTIPLE_TOPICS', 'TOPIC_PARENT_MISMATCH', 'MULTIPLE_PRIORITIES', 'MULTIPLE_LOCATIONS', 'NO_TITLE'],
      waiting: [{ field: 'hold', code: 'INVALID_TRANSITION' }, { field: 'complete', code: 'NO_MAIN_OWNER' }, { field: 'location', code: 'LOCATION_UNAVAILABLE' }, { field: 'title', code: 'TITLE_TOO_LONG' }, { field: 'members', code: 'SOMETHING_NEW' }],
      unknown_members: 2,
    };
    const said = trelloWaits(view);
    expect(new Set(said).size).toBe(13);
    for (const line of said) expect(line).not.toMatch(/undefined|[A-Z]_[A-Z]/);
    expect(said.at(-1)).toContain('2 คน');
  });
});

// U03 (Part 6 §6.11, FU-13, D-S11-3) — the live data of the GM board: one listener per query, each
// bounded. A section that fills its limit says so and continues with a next page that starts after the
// last document of the page before it; when that end moves, the next page is asked again from the new end,
// so no job falls between two pages. Closing the board stops every listener. No Firebase in here: the
// source is handed in (firestore-source.ts), which is also how the tests count listeners.
import { BOARD_SECTIONS, boardSectionQuery, type BoardQuery, type BoardSectionKey } from '@gm/contracts';
import type { GmCategory } from '@gm/domain';
import { boardCutoffRefreshDue, boardRecentCutoff, type Instant } from '@gm/time';
import { gmCardOf, type GmCard } from './gm-card';

export interface FeedPage<Cursor> {
  readonly docs: readonly { readonly id: string; readonly data: Readonly<Record<string, unknown>> }[];
  /** False while the answer comes from this page's memory only (offline or still connecting). */
  readonly live: boolean;
  /** The last document: where the next page starts, and a key that changes when that place does. */
  readonly last?: { readonly cursor: Cursor; readonly key: string };
}

/** Opens one listener and returns how to stop it. */
export type Listen<Cursor> = (query: BoardQuery, after: Cursor | undefined, next: (page: FeedPage<Cursor>) => void, fail: () => void) => () => void;

export interface BoardFeedState {
  readonly cards: readonly GmCard[];
  /** Every section has answered (or was refused); before that an empty list says nothing. */
  readonly ready: boolean;
  readonly live: boolean;
  readonly failed: boolean;
  /** When everything on screen was last known to be current. */
  readonly syncedAt?: Instant;
  /** Sections with more jobs than are loaded. */
  readonly more: readonly BoardSectionKey[];
  readonly loadingMore: boolean;
}

interface Slot<Cursor> {
  readonly afterKey: string | undefined;
  stop: () => void;
  page?: FeedPage<Cursor> | undefined;
}
interface Section<Cursor> {
  slots: Slot<Cursor>[];
  wanted: number;
  failed: boolean;
}

export class BoardFeed<Cursor> {
  private readonly sections = new Map<BoardSectionKey, Section<Cursor>>();
  private cutoffTakenAt: Instant = 0;
  private syncedAt: Instant | undefined;
  private wasLive = false;

  private readonly listen: Listen<Cursor>;
  private readonly now: () => Instant;
  private readonly onChange: (state: BoardFeedState) => void;
  private readonly category: GmCategory | undefined;

  /** `category`: only its jobs are read (M03), not all of them to leave most out. */
  constructor(listen: Listen<Cursor>, now: () => Instant, onChange: (state: BoardFeedState) => void, category?: GmCategory) {
    this.listen = listen;
    this.now = now;
    this.onChange = onChange;
    this.category = category;
  }

  start(): void {
    if (this.sections.size > 0) return;
    this.cutoffTakenAt = this.now();
    for (const key of BOARD_SECTIONS) this.sections.set(key, { slots: [], wanted: 1, failed: false });
    for (const key of BOARD_SECTIONS) this.open(key, 0, undefined);
  }

  stop(): void {
    for (const section of this.sections.values()) for (const slot of section.slots) slot.stop();
    this.sections.clear();
  }

  loadMore(key: BoardSectionKey): void {
    const section = this.sections.get(key);
    if (section === undefined || !this.hasMore(key, section)) return;
    section.wanted = section.slots.length + 1;
    this.follow(key, section);
    this.changed();
  }

  /** Opens the refused sections again; what they showed stays until the new answer. */
  retry(): void {
    for (const [key, section] of this.sections) if (section.failed) this.reopen(key, section);
    this.changed();
  }

  /** The 7-day window moves once a day, or on coming back to the page after an hour. */
  rollCutoff(backInForeground: boolean): void {
    if (this.sections.size === 0 || !boardCutoffRefreshDue(this.cutoffTakenAt, this.now(), backInForeground)) return;
    this.cutoffTakenAt = this.now();
    for (const key of ['closed', 'cancelled'] as const) {
      const section = this.sections.get(key);
      if (section !== undefined) this.reopen(key, section);
    }
  }

  state(): BoardFeedState {
    const sections = [...this.sections];
    const cards = new Map<string, GmCard>();
    for (const [, section] of sections)
      for (const slot of section.slots)
        for (const { id, data } of slot.page?.docs ?? []) {
          const card = gmCardOf(id, data);
          const known = cards.get(id);
          // Moving between two sections, a job can be in both for a moment: the newer one counts.
          if (known === undefined || card.lastUpdatedAt >= known.lastUpdatedAt) cards.set(id, card);
        }
    return {
      cards: [...cards.values()],
      ready: sections.length > 0 && sections.every(([, section]) => section.failed || section.slots[0]?.page !== undefined),
      live: this.isLive(),
      failed: sections.some(([, section]) => section.failed),
      ...(this.syncedAt === undefined ? {} : { syncedAt: this.syncedAt }),
      more: sections.filter(([key, section]) => this.hasMore(key, section)).map(([key]) => key),
      loadingMore: sections.some(([, section]) => section.slots.length > 1 && section.slots.some((slot) => slot.page === undefined)),
    };
  }

  private query(key: BoardSectionKey): BoardQuery {
    return boardSectionQuery(key, boardRecentCutoff(this.cutoffTakenAt), this.category);
  }

  private isLive(): boolean {
    return this.sections.size > 0 && [...this.sections.values()].every((section) => !section.failed && section.slots.every((slot) => slot.page?.live === true));
  }

  private isFull(key: BoardSectionKey, page: FeedPage<Cursor> | undefined): boolean {
    return page?.last !== undefined && page.docs.length >= this.query(key).limit;
  }

  private hasMore(key: BoardSectionKey, section: Section<Cursor>): boolean {
    return !section.failed && this.isFull(key, section.slots.at(-1)?.page);
  }

  private reopen(key: BoardSectionKey, section: Section<Cursor>): void {
    section.failed = false;
    this.open(key, 0, undefined);
  }

  private open(key: BoardSectionKey, index: number, after: FeedPage<Cursor>['last']): void {
    const section = this.sections.get(key);
    if (section === undefined) return;
    const previous = section.slots[index];
    const slot: Slot<Cursor> = { afterKey: after?.key, stop: () => undefined, page: previous?.page };
    section.slots[index] = slot;
    const current = () => this.sections.get(key) === section && section.slots[index] === slot;
    // The new listener first, so the documents both share stay in memory.
    slot.stop = this.listen(
      this.query(key),
      after?.cursor,
      (page) => {
        if (!current()) return;
        // Offline answers may be empty or partial: they never replace what is on screen.
        if (page.live) slot.page = page;
        else if (slot.page !== undefined) slot.page = { ...slot.page, live: false };
        else if (page.docs.length > 0) slot.page = page;
        this.follow(key, section);
        this.changed();
      },
      () => {
        if (!current()) return;
        section.failed = true;
        this.changed();
      },
    );
    previous?.stop();
  }

  /** Keeps the later pages of a section behind the current end of the page before them. */
  private follow(key: BoardSectionKey, section: Section<Cursor>): void {
    for (let index = 0; index < section.slots.length; index += 1) {
      const page = section.slots[index]?.page;
      if (page === undefined || !page.live) return;
      if (!this.isFull(key, page)) {
        for (const slot of section.slots.splice(index + 1)) slot.stop();
        section.wanted = index + 1;
        return;
      }
      const next = section.slots[index + 1];
      if (index + 1 < section.wanted && (next === undefined || next.afterKey !== page.last?.key)) this.open(key, index + 1, page.last);
    }
  }

  private changed(): void {
    const live = this.isLive();
    if (live || this.wasLive) this.syncedAt = this.now();
    this.wasLive = live;
    this.onChange(this.state());
  }
}

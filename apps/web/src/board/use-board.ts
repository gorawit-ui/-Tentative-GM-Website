// U03 — the board's data for React: starts the feed when the page opens, stops it when it closes, ticks
// once a minute (a card leaves the 7-day window, or turns stale, without any write) and moves the window
// on coming back to the page.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardSectionKey } from '@gm/contracts';
import type { GmCategory } from '@gm/domain';
import type { CalendarSnapshot, Instant } from '@gm/time';
import { BoardFeed, type BoardFeedState } from './board-feed';
import { listenToBoard, readCompanyCalendar, readGmSeen, readPlaces, type Cursor, type Place } from './firestore-source';
import type { GmCard } from './gm-card';

const TICK_MS = 60_000;
const EMPTY: BoardFeedState = { cards: [], ready: false, live: false, failed: false, more: [], loadingMore: false };

export interface BoardData extends BoardFeedState {
  readonly now: Instant;
  readonly loadMore: (section: BoardSectionKey) => void;
  readonly retry: () => void;
}

export function useBoardFeed(category?: GmCategory): BoardData {
  const [state, setState] = useState<BoardFeedState>(EMPTY);
  const [now, setNow] = useState(() => Date.now());
  const feedRef = useRef<BoardFeed<Cursor>>(undefined);
  useEffect(() => {
    const feed = new BoardFeed<Cursor>(listenToBoard, () => Date.now(), (next) => {
      setNow(Date.now());
      setState(next);
    }, category);
    feedRef.current = feed;
    feed.start();
    const tick = (backInForeground: boolean) => {
      setNow(Date.now());
      feed.rollCutoff(backInForeground);
    };
    const timer = setInterval(() => tick(false), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      feed.stop();
      feedRef.current = undefined;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [category]);
  const loadMore = useCallback((section: BoardSectionKey) => feedRef.current?.loadMore(section), []);
  const retry = useCallback(() => feedRef.current?.retry(), []);
  return { ...state, now, loadMore, retry };
}

/** Place names and the work calendar: read once per visit. Without them the board still works (IDs of
    unknown places are not shown, stale has no number). */
export function useBoardNames(): { readonly places: readonly Place[]; readonly calendar: CalendarSnapshot | undefined } {
  const [places, setPlaces] = useState<readonly Place[]>([]);
  const [calendar, setCalendar] = useState<CalendarSnapshot>();
  useEffect(() => {
    let open = true;
    readPlaces().then((found) => open && setPlaces(found), () => undefined);
    readCompanyCalendar().then((found) => open && setCalendar(found), () => undefined);
    return () => {
      open = false;
    };
  }, []);
  return { places, calendar };
}

/**
 * U06 / FU-50 — whether someone outside the GM team wrote on a job since this GM last opened it. Asked for once per
 * visit, and only when some job has such a step at all; not known = nothing is said.
 */
export function useUnread(cards: readonly GmCard[]): (card: GmCard) => boolean {
  const [seen, setSeen] = useState<Readonly<Record<string, number>>>();
  const any = cards.some((card) => card.gmActivitySeq > 0);
  useEffect(() => {
    if (!any) return undefined;
    let open = true;
    readGmSeen().then((found) => open && setSeen(found), () => undefined);
    return () => {
      open = false;
    };
  }, [any]);
  return useCallback((card) => seen !== undefined && card.gmActivitySeq > (seen[card.requestId] ?? 0), [seen]);
}

/** True once `value` has stayed true for `ms`: a moment of reconnecting is not worth a warning. */
export function useLasting(value: boolean, ms: number): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!value) {
      setLasting(false);
      return undefined;
    }
    const timer = setTimeout(() => setLasting(true), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return value && lasting;
}

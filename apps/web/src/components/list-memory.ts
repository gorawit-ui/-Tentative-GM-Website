// U06 (FU-68) — a long list keeps its place: back from a job, the page has the words that were searched for (U07: or
// everything that was chosen) and is scrolled to where it was. Per history entry and in memory only, so a new visit from the menu starts at the top and
// what was typed is stored nowhere (D-TP-48).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

interface Place {
  readonly top?: number;
  readonly kept?: unknown;
  readonly parts?: Readonly<Record<string, unknown>>;
}
const places = new Map<string, Place>();

/** What this history entry was left with. */
export const keptAt = <T>(key: string): T | undefined => places.get(key)?.kept as T | undefined;

/** What was in the search box of this history entry. */
export const searchedAt = (key: string): string => keptAt<string>(key) ?? '';

/**
 * G01 (FU-77) — state of one part of the list, e.g. a group that was folded or shown in full: back from a job it is as it
 * was left, or the page could not scroll to where it was. `name` is the part's own on this page.
 */
export function useKeptState<T>(name: string, initial: T): readonly [T, (value: T) => void] {
  const { key } = useLocation();
  const [value, setValue] = useState<{ readonly set: boolean; readonly is: T }>(() => {
    const parts = places.get(key)?.parts;
    return parts !== undefined && name in parts ? { set: true, is: parts[name] as T } : { set: false, is: initial };
  });
  // Also when a form opened over the list made another entry of the same page.
  useEffect(() => {
    if (value.set) places.set(key, { ...places.get(key), parts: { ...places.get(key)?.parts, [name]: value.is } });
  }, [key, name, value]);
  return [value.is, useCallback((is: T) => setValue({ set: true, is }), [])];
}

/** How long the rest of the page may take to come before its place is given up. */
const REST_MS = 5_000;

/** `ready`: the list is drawn, so there is something to scroll. */
export function useListMemory(ready: boolean, kept: unknown): void {
  const { key } = useLocation();
  // The words stay with the entry they were typed at; a form opened over the list is another entry.
  const typedAt = useRef(key);
  useEffect(() => {
    typedAt.current = key;
  }, [key]);
  useEffect(() => {
    places.set(typedAt.current, { ...places.get(typedAt.current), kept });
  }, [kept]);
  // Layout effect: it stops listening before the next page, which may be shorter, moves the scroll itself.
  useLayoutEffect(() => {
    if (!ready) return undefined;
    let wanted = places.get(key)?.top;
    // What is under the list may come later (G01: the team on the GM home page), and until then the page is too short to
    // go back to its end. It goes on as the page grows, until it is there or the person moves by themselves.
    const go = () => {
      if (wanted === undefined) return;
      window.scrollTo({ top: wanted, behavior: 'instant' });
      if (Math.abs(window.scrollY - wanted) <= 1) wanted = undefined;
    };
    const remember = () => {
      if (wanted === undefined) places.set(key, { ...places.get(key), top: window.scrollY });
    };
    const stop = () => {
      if (wanted === undefined) return;
      wanted = undefined;
      remember();
    };
    go();
    const grown = new ResizeObserver(go);
    grown.observe(document.body);
    const timer = setTimeout(stop, REST_MS);
    const byHand = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const name of byHand) window.addEventListener(name, stop, { passive: true });
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      grown.disconnect();
      clearTimeout(timer);
      for (const name of byHand) window.removeEventListener(name, stop);
      window.removeEventListener('scroll', remember);
    };
  }, [ready, key]);
}

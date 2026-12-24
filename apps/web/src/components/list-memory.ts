// U06 (FU-68) — a long list keeps its place: back from a job, the page has the words that were searched for (U07: or
// everything that was chosen) and is scrolled to where it was. Per history entry and in memory only, so a new visit from the menu starts at the top and
// what was typed is stored nowhere (D-TP-48).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';

interface Place {
  readonly top?: number;
  readonly kept?: unknown;
}
const places = new Map<string, Place>();

/** What this history entry was left with. */
export const keptAt = <T>(key: string): T | undefined => places.get(key)?.kept as T | undefined;

/** What was in the search box of this history entry. */
export const searchedAt = (key: string): string => keptAt<string>(key) ?? '';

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
    const before = places.get(key)?.top;
    if (before !== undefined) window.scrollTo({ top: before, behavior: 'instant' });
    const remember = () => places.set(key, { ...places.get(key), top: window.scrollY });
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [ready, key]);
}

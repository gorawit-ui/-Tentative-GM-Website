// One layout switch per width, rendered once (never both layouts with one hidden).
import { useCallback, useSyncExternalStore } from 'react';

export function useMinWidth(px: number): boolean {
  const media = `(min-width: ${px}px)`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const query = window.matchMedia(media);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    [media],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(media).matches, () => false);
}

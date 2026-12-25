import type { Instant } from './calendar';

/**
 * D-TP-19: a Trello card's ID starts with the second it was made (8 of its 24 hex digits, Unix time).
 * Anything else says nothing of when: `undefined`, shown as “ไม่ทราบ”, never guessed.
 */
export function instantOfObjectId(id: string): Instant | undefined {
  if (!/^[0-9a-f]{24}$/i.test(id)) return undefined;
  const seconds = Number.parseInt(id.slice(0, 8), 16);
  return seconds === 0 ? undefined : seconds * 1000;
}

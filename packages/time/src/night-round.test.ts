// Y04 — when the night's comparison with Trello starts (Bangkok days, whatever the server's zone).
import { describe, expect, it } from 'vitest';
import { nightRoundAt } from './index';

const at = (iso: string) => Date.parse(iso);

describe('nightRoundAt', () => {
  it.each([
    ['2027-01-11T00:00:00+07:00', '2027-01-11T02:00:00+07:00'],
    ['2027-01-11T01:59:59+07:00', '2027-01-11T02:00:00+07:00'],
    ['2027-01-11T23:59:59+07:00', '2027-01-11T02:00:00+07:00'],
    ['2027-01-10T17:00:00Z', '2027-01-11T02:00:00+07:00'],
    ['2026-12-31T16:59:59Z', '2026-12-31T02:00:00+07:00'],
  ])('%s → %s', (instant, round) => {
    expect(nightRoundAt(at(instant))).toBe(at(round));
  });
  it('rejects what is no instant', () => {
    expect(() => nightRoundAt(Number.NaN)).toThrow(RangeError);
  });
});

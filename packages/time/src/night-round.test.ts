// Y04 — when the night's comparison with Trello starts; FU-89 — and the day's backup, and the moment it is
// taken at (Bangkok days, whatever the server's zone).
import { describe, expect, it } from 'vitest';
import { backupRoundAt, lastWholeMinute, nightRoundAt } from './index';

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

describe('backupRoundAt (FU-89)', () => {
  it.each([
    ['2027-01-11T00:00:00+07:00', '2027-01-11T03:00:00+07:00'],
    ['2027-01-11T23:59:59+07:00', '2027-01-11T03:00:00+07:00'],
    ['2027-01-10T17:00:00Z', '2027-01-11T03:00:00+07:00'],
  ])('%s → %s', (instant, round) => {
    expect(backupRoundAt(at(instant))).toBe(at(round));
  });
  it('is after the round with Trello, so the copy has what that changed', () => {
    expect(backupRoundAt(at('2027-01-11T09:00:00+07:00'))).toBeGreaterThan(nightRoundAt(at('2027-01-11T09:00:00+07:00')));
  });
});

describe('lastWholeMinute (FU-89): a whole minute, always in the past', () => {
  it.each([
    ['2027-01-11T03:00:00.001+07:00', '2027-01-11T03:00:00+07:00'],
    ['2027-01-11T03:00:59.999+07:00', '2027-01-11T03:00:00+07:00'],
    // The minute that starts now is not over.
    ['2027-01-11T03:00:00+07:00', '2027-01-11T02:59:00+07:00'],
  ])('%s → %s', (instant, minute) => {
    expect(lastWholeMinute(at(instant))).toBe(at(minute));
  });
  it('rejects what is no instant', () => {
    expect(() => lastWholeMinute(1.5)).toThrow(RangeError);
  });
});

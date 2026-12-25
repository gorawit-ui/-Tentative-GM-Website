// FU-89 (D-TP-80) — the daily copy: its name, and when its age turns the Admin's page red.
import { describe, expect, it } from 'vitest';
import { BACKUP_STALE_AFTER_MS, backupHealth, backupPrefix } from './index';

const at = (iso: string) => Date.parse(iso);
const COPY = at('2027-01-11T02:59:00+07:00');

describe('backupPrefix', () => {
  it('names a copy by its day and number, so a second one of the day never lands on the first', () => {
    expect(backupPrefix('2027-01-11', 1)).toBe('firestore/2027-01-11-1');
    expect(backupPrefix('2027-01-11', 2)).toBe('firestore/2027-01-11-2');
  });
  it.each([
    ['11-01-2027', 1],
    ['2027-01-11/..', 1],
    ['2027-01-11', 0],
    ['2027-01-11', 1.5],
  ])('refuses %s %s', (date, sequence) => {
    expect(() => backupPrefix(date, sequence)).toThrow(RangeError);
  });
});

describe('backupHealth', () => {
  it.each([undefined, null, {}, { snapshot_at: 'yesterday' }])('no copy yet (%o) → to check, not “fine”', (stored) => {
    expect(backupHealth(stored, COPY)).toEqual({ level: 'warning', reason: 'BACKUP_NEVER' });
  });
  it('the next night, before its own copy is ready, the last one is still in time', () => {
    expect(backupHealth({ snapshot_at: COPY }, at('2027-01-12T08:30:00+07:00'))).toEqual({ level: 'ok', snapshotAt: COPY });
  });
  it('a night without a copy is red when the working day starts', () => {
    expect(backupHealth({ snapshot_at: COPY }, at('2027-01-12T09:00:00+07:00'))).toEqual({ level: 'red', reason: 'BACKUP_LATE', snapshotAt: COPY });
  });
  it('counts from the moment the copy shows, not from when it was finished', () => {
    expect(backupHealth({ snapshot_at: COPY, completed_at: COPY + 3_600_000 }, COPY + BACKUP_STALE_AFTER_MS + 1).level).toBe('red');
    expect(backupHealth({ snapshot_at: COPY }, COPY + BACKUP_STALE_AFTER_MS).level).toBe('ok');
  });
});

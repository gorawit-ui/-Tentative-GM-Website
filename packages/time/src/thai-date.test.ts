// A07 — the date shown in messages and on screens (Part 3 §1: Thai, Buddhist-era year, Asia/Bangkok
// time, an explicit time for important events): one pure formatter for both, so a notice and the
// page it links to say the same thing.
import { describe, expect, it } from 'vitest';
import { formatThaiDateTime, formatThaiUpdated } from './index';

const at = (iso: string) => Date.parse(iso);

describe('formatThaiDateTime', () => {
  it('day, Thai short month, Buddhist-era year, 24-hour Bangkok time', () => {
    expect(formatThaiDateTime(at('2027-01-06T16:00:00+07:00'))).toBe('6 ม.ค. 2570 16:00 น.');
    expect(formatThaiDateTime(at('2026-10-09T08:05:00+07:00'))).toBe('9 ต.ค. 2569 08:05 น.');
  });

  it('uses the Bangkok date, not UTC: 00:30 on New Year in Bangkok is still 31 Dec in UTC', () => {
    expect(formatThaiDateTime(at('2026-12-31T17:30:00Z'))).toBe('1 ม.ค. 2570 00:30 น.');
  });

  it('every month has its Thai short name', () => {
    const months = Array.from({ length: 12 }, (_, index) => formatThaiDateTime(Date.UTC(2027, index, 15, 5, 0)).split(' ')[1]);
    expect(months).toEqual(['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']);
  });

  it('refuses something that is not an instant', () => {
    expect(() => formatThaiDateTime(Number.NaN)).toThrow(RangeError);
    expect(() => formatThaiDateTime(1.5)).toThrow(RangeError);
  });
});

// Job Card Round 2 (D-TP-49): the short “last updated” of a card, on the Bangkok calendar date of now.
describe('formatThaiUpdated', () => {
  const now = at('2026-12-23T10:00:00+07:00');
  it.each([
    ['2026-12-23T09:20:00+07:00', 'วันนี้ 09:20'],
    ['2026-12-23T00:00:00+07:00', 'วันนี้ 00:00'],
    ['2026-12-22T23:59:00+07:00', 'เมื่อวาน 23:59'],
    ['2026-12-21T23:59:00+07:00', '21 ธ.ค. 23:59'],
    ['2026-12-11T10:00:00+07:00', '11 ธ.ค. 10:00'],
  ])('%s → %s', (instant, shown) => expect(formatThaiUpdated(at(instant), now)).toBe(shown));

  it('another year says its year; yesterday across New Year is still yesterday', () => {
    expect(formatThaiUpdated(at('2025-12-23T09:20:00+07:00'), now)).toBe('23 ธ.ค. 2568 09:20');
    expect(formatThaiUpdated(at('2026-12-31T18:00:00+07:00'), at('2027-01-01T08:00:00+07:00'))).toBe('เมื่อวาน 18:00');
    expect(formatThaiUpdated(at('2026-12-30T18:00:00+07:00'), at('2027-01-01T08:00:00+07:00'))).toBe('30 ธ.ค. 2569 18:00');
  });

  it('the day is Bangkok’s, not UTC’s', () => {
    // 01:00 on the 23rd in Bangkok is still the 22nd in UTC.
    expect(formatThaiUpdated(at('2026-12-22T18:00:00Z'), now)).toBe('วันนี้ 01:00');
  });

  it('a server clock a little ahead: today stays today, tomorrow is a date', () => {
    expect(formatThaiUpdated(now + 60_000, now)).toBe('วันนี้ 10:01');
    expect(formatThaiUpdated(at('2026-12-24T00:00:00+07:00'), now)).toBe('24 ธ.ค. 00:00');
  });

  it('refuses something that is not an instant', () => {
    expect(() => formatThaiUpdated(Number.NaN, now)).toThrow(RangeError);
    expect(() => formatThaiUpdated(now, Number.NaN)).toThrow(RangeError);
  });
});

// A07 — the date and time people read (Part 3 §1: Thai, Buddhist-era year, Asia/Bangkok, an explicit
// time for important events such as the auto-close). One pure formatter for messages and screens, so a
// notice says the same date as the page it links to: `6 ม.ค. 2570 16:00 น.`
import type { Instant } from './calendar';
import { BUDDHIST_ERA_OFFSET, THAI_MONTHS_SHORT } from './calendar-input';
import { dayNumberAt, zonedFormatter } from './zoned-date';

const BANGKOK = zonedFormatter('Asia/Bangkok');

function thaiFields(instant: Instant) {
  if (!Number.isSafeInteger(instant)) throw new RangeError('instant must be an integer epoch-millisecond instant');
  const fields: Record<string, string> = {};
  for (const part of BANGKOK.formatToParts(instant)) if (part.type !== 'literal') fields[part.type] = part.value;
  return { date: `${Number(fields.day)} ${THAI_MONTHS_SHORT[Number(fields.month) - 1]}`, year: Number(fields.year) + BUDDHIST_ERA_OFFSET, time: `${fields.hour}:${fields.minute}` };
}

export function formatThaiDateTime(instant: Instant): string {
  const { date, year, time } = thaiFields(instant);
  return `${date} ${year} ${time} น.`;
}

/**
 * The short time of the last update on a job card (D-TP-49): `วันนี้ 09:20`, `เมื่อวาน 15:05`,
 * `11 ธ.ค. 10:00`, with the year only when it is not this one. Days are Bangkok calendar dates. The full
 * date stays available to the reader through `formatThaiDateTime`.
 */
export function formatThaiUpdated(instant: Instant, now: Instant): string {
  const { date, year, time } = thaiFields(instant);
  const current = thaiFields(now);
  const daysAgo = dayNumberAt(BANGKOK, now) - dayNumberAt(BANGKOK, instant);
  if (daysAgo === 0) return `วันนี้ ${time}`;
  if (daysAgo === 1) return `เมื่อวาน ${time}`;
  return `${date}${year === current.year ? '' : ` ${year}`} ${time}`;
}

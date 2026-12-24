// A11 (moved here for U08) — a date typed as day / month / year in พ.ศ.; it is stored in ค.ศ. A year that looks like
// ค.ศ. is refused with the reason, never shifted (D-S01-6).
import { useId } from 'react';
import { BUDDHIST_ERA_OFFSET, CALENDAR_CE_YEARS, THAI_MONTHS, isoDateFromThaiInput, toBuddhistYear, type ThaiDateInputError } from '@gm/time';

export interface DateFields {
  readonly day: string;
  readonly month: string;
  readonly beYear: string;
}

export const fieldsOf = (iso: string): DateFields => ({ day: String(Number(iso.slice(8, 10))), month: String(Number(iso.slice(5, 7))), beYear: String(toBuddhistYear(Number(iso.slice(0, 4)))) });

export function inputError(error: ThaiDateInputError, beYear: string): string {
  switch (error) {
    case 'YEAR_MISSING':
      return 'กรอกปี พ.ศ. เป็นตัวเลข เช่น 2570';
    case 'YEAR_LOOKS_CE':
      return `ปี ${beYear.trim()} ดูเหมือนเป็น ค.ศ. กรอกเป็น พ.ศ. เช่น ${Number(beYear) + BUDDHIST_ERA_OFFSET}`;
    case 'YEAR_OUT_OF_RANGE':
      return `ปี พ.ศ. ต้องอยู่ระหว่าง ${toBuddhistYear(CALENDAR_CE_YEARS.first)}–${toBuddhistYear(CALENDAR_CE_YEARS.last)}`;
    case 'DATE_INVALID':
      return 'ไม่มีวันที่นี้ในปฏิทิน ตรวจวันที่และเดือน';
  }
}

/** `previewId`: the line that says which date it is, or what is wrong. */
export function ThaiDateFields({ fields, onChange, previewId, readOnly = false }: { readonly fields: DateFields; readonly onChange: (next: DateFields) => void; readonly previewId: string; readonly readOnly?: boolean }) {
  const monthId = useId();
  const parsed = isoDateFromThaiInput(fields);
  const touched = fields.beYear.trim() !== '' && fields.day.trim() !== '';
  const yearProblem = !parsed.ok && touched && parsed.error !== 'DATE_INVALID';
  return (
    <div className="gm-holiday-date">
      <label className="gm-field">
        <span>วันที่</span>
        <input className="gm-input" inputMode="numeric" value={fields.day} maxLength={2} readOnly={readOnly} onChange={(event) => onChange({ ...fields, day: event.target.value })} required />
      </label>
      <div className="gm-field">
        <label htmlFor={monthId}>เดือน</label>
        <select id={monthId} className="gm-input" value={fields.month} disabled={readOnly} onChange={(event) => onChange({ ...fields, month: event.target.value })}>
          {THAI_MONTHS.map((month, index) => (
            <option key={month} value={String(index + 1)}>
              {month}
            </option>
          ))}
        </select>
      </div>
      <label className="gm-field">
        <span>ปี (พ.ศ.)</span>
        <input
          className="gm-input"
          inputMode="numeric"
          value={fields.beYear}
          maxLength={4}
          readOnly={readOnly}
          aria-invalid={yearProblem ? 'true' : undefined}
          aria-describedby={previewId}
          onChange={(event) => onChange({ ...fields, beYear: event.target.value })}
          required
        />
      </label>
    </div>
  );
}

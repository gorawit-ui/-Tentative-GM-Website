// U08 (F07, C7, A3) — where I am today, or my leave and its last day. It ends by itself at midnight (leave: after its
// last day), and it does not touch any job.
import { useId, useState, type FormEvent } from 'react';
import { PRESENCE_KIND_LABELS, effectivePresence, type GmProfile, type PresenceKind } from '@gm/domain';
import { bangkokDateOf, formatThaiDate, isoDateFromThaiInput } from '@gm/time';
import { ApiCallError } from '../api-client';
import type { Place } from '../board/firestore-source';
import { CommandSender } from '../board/send-command';
import { postProfile } from '../board/use-commands';
import { Buttons } from '../board/sheet-parts';
import { Sheet } from '../components/Sheet';
import { ThaiDateFields, fieldsOf, inputError } from '../components/ThaiDateFields';
import { leaveDayOf } from './team-rows';

const WORDS: Readonly<Record<string, string>> = {
  NETWORK: 'เชื่อมต่อไม่ได้ ยังไม่ทราบว่าบันทึกแล้วหรือไม่ ลองใหม่ได้',
  PRESENCE_LOCATION_INACTIVE: 'สถานที่นี้ปิดใช้แล้ว เลือกสถานที่อื่น',
  PRESENCE_LOCATION_UNKNOWN: 'ไม่พบสถานที่นี้แล้ว เลือกสถานที่อื่น',
  LEAVE_END_IN_PAST: 'วันสุดท้ายที่ลาผ่านไปแล้ว',
  LEAVE_END_INVALID: 'วันสุดท้ายที่ลาไม่ถูกต้อง',
  GM_ONLY: 'บัญชีนี้ไม่มีสิทธิ์ GM แล้ว',
};
export const profileErrorText = (error: unknown): string => {
  const code = error instanceof ApiCallError ? error.code : 'INTERNAL';
  return WORDS[code] ?? `บันทึกไม่สำเร็จ (${code}) ลองใหม่อีกครั้ง`;
};

const PLACE = 'place:';
const OTHERS: readonly Exclude<PresenceKind, 'at_location'>[] = ['off_site', 'on_leave', 'unspecified'];

export function PresenceSheet({ profile, places, onSaved, onClose }: { readonly profile: GmProfile | undefined; readonly places: readonly Place[]; readonly onSaved: (text: string) => void; readonly onClose: () => void }) {
  const id = useId();
  const [now] = useState(() => Date.now());
  const [choice, setChoice] = useState(() => {
    const status = profile === undefined ? undefined : effectivePresence(profile, now).status;
    if (status === undefined || status.kind === 'unspecified') return undefined;
    return status.kind === 'at_location' ? `${PLACE}${status.locationId}` : status.kind;
  });
  const [until, setUntil] = useState(() => fieldsOf(leaveDayOf(profile, now)));
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sender] = useState(() => new CommandSender(postProfile));
  const day = isoDateFromThaiInput(until);
  const dayProblem = !day.ok ? inputError(day.error, until.beYear) : day.iso < bangkokDateOf(now) ? 'เลือกวันนี้หรือหลังจากนี้' : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (choice === undefined) return setMissing(true);
    if (choice === 'on_leave' && dayProblem !== undefined) return undefined;
    setBusy(true);
    setFailure(undefined);
    const payload = choice.startsWith(PLACE) ? { kind: 'at_location', location_id: choice.slice(PLACE.length) } : { kind: choice, ...(choice === 'on_leave' && day.ok ? { leave_ends_on: day.iso } : {}) };
    try {
      await sender.send({ type: 'set_presence', payload });
      onSaved('เปลี่ยนสถานะของคุณแล้ว ทีม GM เห็นทันที');
    } catch (error) {
      setFailure(profileErrorText(error));
      setBusy(false);
    }
  };
  const option = (value: string, label: string) => (
    <label key={value} className="gm-check">
      <input
        type="radio"
        name={`${id}-presence`}
        checked={choice === value}
        aria-describedby={`${id}-error`}
        onChange={() => {
          setChoice(value);
          setMissing(false);
        }}
      />
      <span className="gm-check-box gm-check-box--radio" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
  return (
    <Sheet title="ตอนนี้คุณอยู่ที่ไหน" busy={busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset className="gm-kinds" disabled={busy}>
          <legend>ทีม GM เห็นสถานะนี้ คนนอกทีมไม่เห็น</legend>
          {places.filter((place) => place.closed !== true).map((place) => option(`${PLACE}${place.id}`, `อยู่ ${place.label}`))}
          {OTHERS.map((kind) => option(kind, PRESENCE_KIND_LABELS[kind]))}
          <p id={`${id}-error`} className="gm-error" role="alert">
            {missing && 'เลือกสถานะก่อนบันทึก'}
          </p>
        </fieldset>
        {choice === 'on_leave' ? (
          <div className="gm-field" role="group" aria-labelledby={`${id}-until`}>
            <span id={`${id}-until`}>วันสุดท้ายที่ลา</span>
            <ThaiDateFields fields={until} onChange={setUntil} previewId={`${id}-day`} readOnly={busy} />
            <p id={`${id}-day`} className={dayProblem === undefined ? 'gm-action-hint' : 'gm-error'} aria-live="polite">
              {dayProblem ?? (day.ok ? `ลาถึง ${formatThaiDate(day.iso, { weekday: true })} แล้วสถานะกลับเป็น “ไม่ระบุ” เอง` : '')}
            </p>
          </div>
        ) : (
          <p className="gm-action-hint">สถานะนี้ใช้ถึงเที่ยงคืนวันนี้ แล้วกลับเป็น “ไม่ระบุ” เอง</p>
        )}
        <div role="alert">{failure !== undefined && <p className="gm-notice gm-notice--danger">{failure}</p>}</div>
        <Buttons command={{ busy, failure: undefined, over: false }} label={failure === undefined ? 'บันทึก' : 'ลองใหม่'} onClose={onClose} />
      </form>
    </Sheet>
  );
}

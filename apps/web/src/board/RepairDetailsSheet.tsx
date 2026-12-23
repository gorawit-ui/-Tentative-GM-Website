// M05 (D-TP-51/54/58) — “รายละเอียดช่าง” of a #ซ่อมบำรุง job: the kind of repair, what is wrong and where, and
// the technician. Nothing is required. Read when the sheet opens and held only while it is open: a
// technician's name and phone are for the GM team alone.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { OTHER_SYMPTOM_KEY, REPAIR_TYPES, repairTypeLabel, suggestRepairType } from '@gm/domain';
import { Icon } from '../components/Icon';
import { readPlaces, readRepairDetails, type Place } from './firestore-source';
import { REPAIR_FIELD_LABELS, mergeRepairDraft, repairDraftOf, repairErrors, repairPayload, sameDraft, type RepairDraft, type RepairDraftField } from './repair-draft';
import { Buttons, NotSaved, ReadFailed, Sheet, useRead, useSheetCommand, type SheetProps } from './sheet-parts';

export function RepairDetailsSheet(props: SheetProps) {
  const { card, onClose } = props;
  const { requestId } = card;
  const stored = useRead(useCallback(() => Promise.all([readRepairDetails(requestId), readPlaces()]), [requestId]));
  if (stored.data !== undefined) return <RepairForm {...props} stored={stored.data[0]} places={stored.data[1]} />;
  return (
    <Sheet title="รายละเอียดช่าง" card={card} busy={false} onClose={onClose}>
      {stored.failed ? <ReadFailed onRetry={stored.retry}>โหลดรายละเอียดไม่สำเร็จ</ReadFailed> : <p role="status">กำลังโหลดรายละเอียด</p>}
    </Sheet>
  );
}

function RepairForm({ stored, places, ...props }: SheetProps & { readonly stored: Awaited<ReturnType<typeof readRepairDetails>>; readonly places: readonly Place[] }) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('repair_details', props);
  const [base, setBase] = useState<RepairDraft>(() => repairDraftOf(stored.details, stored.locationId));
  const [draft, setDraft] = useState(base);
  const [tried, setTried] = useState(false);
  const [clashes, setClashes] = useState<readonly { readonly field: RepairDraftField; readonly text: string }[]>([]);
  const [checking, setChecking] = useState<'busy' | 'failed'>();
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useEffect(() => form.current?.querySelector('select')?.focus(), []);

  const words = useCallback(
    (field: RepairDraftField, value: string): string => {
      if (value === '') return 'ว่าง';
      if (field === 'type') return repairTypeLabel({ type: value }) ?? value;
      return field === 'locationId' ? (places.find((place) => place.id === value)?.label ?? 'ไม่ทราบสถานที่') : value;
    },
    [places],
  );

  // Someone else saved first: their version comes in before this one can be saved over it.
  const latest = useRef({ base, draft });
  latest.current = { base, draft };
  const compare = useCallback(async () => {
    setChecking('busy');
    try {
      const { details, locationId } = await readRepairDetails(card.requestId);
      const now = repairDraftOf(details, locationId);
      const merged = mergeRepairDraft(latest.current.base, latest.current.draft, now);
      setBase(now);
      setDraft(merged.draft);
      setClashes(merged.clashes.map((field) => ({ field, text: words(field, now[field]) })));
      setChecking(undefined);
    } catch {
      setChecking('failed');
    }
  }, [card.requestId, words]);
  const { failure, over } = command;
  useEffect(() => {
    if (failure?.conflict === true && !over) void compare();
  }, [failure, over, compare]);

  const errors = repairErrors(draft);
  const unchanged = sameDraft(draft, base);
  const change = (field: RepairDraftField) => (event: { readonly target: { readonly value: string } }) => {
    const { value } = event.target;
    setDraft((now) => ({ ...now, [field]: value }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (over || command.busy || checking !== undefined) return;
    setTried(true);
    if (unchanged) return;
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setClashes([]);
    void command.send('set_repair_details', repairPayload(draft), () => `บันทึกรายละเอียดช่างของงาน ${card.number} แล้ว`);
  };

  const field = (name: RepairDraftField, control: (shared: Readonly<Record<string, unknown>>) => ReactNode, hint?: string) => (
    <div className="gm-field">
      <label htmlFor={`${id}-${name}`}>{REPAIR_FIELD_LABELS[name]}</label>
      {control({
        id: `${id}-${name}`,
        className: 'gm-input',
        value: draft[name],
        onChange: change(name),
        autoComplete: 'off',
        'aria-invalid': (tried && errors[name] !== undefined) || undefined,
        'aria-describedby': `${id}-${name}-error ${id}-${name}-hint`,
      })}
      <p id={`${id}-${name}-error`} className="gm-error">
        {tried && errors[name]}
      </p>
      <p id={`${id}-${name}-hint`} className="gm-action-hint">
        {hint}
      </p>
    </div>
  );
  const suggested = draft.type === '' ? suggestRepairType(card.title) : undefined;
  const phone = base.technicianPhone.match(/^[\d+()\-. ]+/)?.[0].replaceAll(/[^\d+]/g, '') ?? '';

  return (
    <Sheet title="รายละเอียดช่าง" card={card} busy={command.busy} onClose={onClose}>
      <form ref={form} className="gm-action-form" noValidate autoComplete="off" onSubmit={submit}>
        <p className="gm-action-hint">
          <Icon name="lock" /> ไม่บังคับทุกช่อง เห็นเฉพาะทีม GM และระบบไม่ส่งชื่อหรือเบอร์ช่างออกไปที่อื่น
        </p>
        <fieldset className="gm-repair-fields" disabled={command.busy || over}>
          {field('type', (shared) => (
            <select {...shared}>
              <option value="">ไม่ระบุ</option>
              {REPAIR_TYPES.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          ))}
          {suggested !== undefined && (
            <button
              type="button"
              className="gm-btn gm-btn--secondary gm-repair-suggest"
              onClick={() => {
                setDraft((now) => ({ ...now, type: suggested }));
                form.current?.querySelector('select')?.focus();
              }}
            >
              ใช้ “{repairTypeLabel({ type: suggested })}” จากชื่องาน
            </button>
          )}
          {draft.type === OTHER_SYMPTOM_KEY && field('typeText', (shared) => <input {...shared} />)}
          {field('symptom', (shared) => (
            <textarea {...shared} rows={2} />
          ))}
          {field('spot', (shared) => (
            <input {...shared} placeholder="เช่น ห้องประชุมชั้น 2" />
          ))}
          {field(
            'locationId',
            (shared) => (
              <select {...shared}>
                <option value="">ส่วนกลาง / ไม่ระบุ</option>
                {places
                  .filter((place) => place.closed !== true || place.id === draft.locationId)
                  .map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.label}
                    </option>
                  ))}
              </select>
            ),
            'สถานที่ของงานนี้ ทุกคนที่เห็นงานเห็นสถานที่ด้วย',
          )}
          {field('technicianName', (shared) => (
            <input {...shared} />
          ))}
          {field('technicianPhone', (shared) => (
            <input {...shared} type="tel" />
          ))}
          {phone !== '' && (
            <a className="gm-btn gm-btn--secondary gm-repair-suggest" href={`tel:${phone}`}>
              <Icon name="phone" />
              โทร {base.technicianPhone}
            </a>
          )}
        </fieldset>
        <NotSaved failure={failure} live={live} />
        {clashes.length > 0 && (
          <div className="gm-notice gm-notice--warning" role="alert" data-testid="clashes">
            <p>GM อีกคนเพิ่งแก้ช่องเดียวกัน ถ้าบันทึกอีกครั้ง ค่าของคุณจะแทนค่านี้</p>
            <ul>
              {clashes.map((clash) => (
                <li key={clash.field}>
                  {REPAIR_FIELD_LABELS[clash.field]}: {clash.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        {checking === 'failed' && <ReadFailed onRetry={() => void compare()}>โหลดข้อมูลล่าสุดไม่สำเร็จ โหลดอีกครั้งก่อนบันทึก</ReadFailed>}
        <p role="status">{tried && unchanged && !command.busy && 'ยังไม่มีอะไรเปลี่ยน'}</p>
        <Buttons command={command} label="บันทึก" onClose={onClose} blocked={checking !== undefined} />
      </form>
    </Sheet>
  );
}

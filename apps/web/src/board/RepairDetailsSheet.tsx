// M05 (D-TP-51/54/58) — “รายละเอียดช่าง” of a #ซ่อมบำรุง job: the kind of repair, what is wrong and where, and
// the technician: one of the register (M06), or typed for this job alone. Nothing is required. Read when the sheet opens and held only while it is open: a
// technician's name and phone are for the GM team alone.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { OTHER_SYMPTOM_KEY, REPAIR_TYPES, repairTypeLabel, suggestRepairType, type StoredTechnician } from '@gm/domain';
import { Icon } from '../components/Icon';
import { telHref } from '../components/phone';
import { TechnicianContact } from '../maintenance/TechnicianContact';
import { technicianFailure } from '../maintenance/technician-draft';
import { postTechnician, readTechnicians } from '../maintenance/technician-source';
import { readPlaces, readRepairDetails, type Place } from './firestore-source';
import { REPAIR_FIELD_LABELS, mergeRepairDraft, repairDraftOf, repairErrors, repairPayload, sameDraft, type RepairDraft, type RepairDraftField } from './repair-draft';
import { CommandSender } from './send-command';
import { Buttons, NotSaved, ReadFailed, Sheet, useRead, useSheetCommand, type SheetProps } from './sheet-parts';

export function RepairDetailsSheet(props: SheetProps) {
  const { card, onClose } = props;
  const { requestId } = card;
  const stored = useRead(useCallback(() => Promise.all([readRepairDetails(requestId), readPlaces(), readTechnicians()]), [requestId]));
  if (stored.data !== undefined) return <RepairForm {...props} stored={stored.data[0]} places={stored.data[1]} register={stored.data[2]} />;
  return (
    <Sheet title="รายละเอียดช่าง" card={card} busy={false} onClose={onClose}>
      {stored.failed ? <ReadFailed onRetry={stored.retry}>โหลดรายละเอียดไม่สำเร็จ</ReadFailed> : <p role="status">กำลังโหลดรายละเอียด</p>}
    </Sheet>
  );
}

const TYPED = 'typed';

function RepairForm({ stored, places, register, ...props }: SheetProps & { readonly stored: Awaited<ReturnType<typeof readRepairDetails>>; readonly places: readonly Place[]; readonly register: readonly StoredTechnician[] }) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('repair_details', props);
  const [base, setBase] = useState<RepairDraft>(() => repairDraftOf(stored.details, stored.locationId));
  const [draft, setDraft] = useState(base);
  const [tried, setTried] = useState(false);
  const [clashes, setClashes] = useState<readonly { readonly field: RepairDraftField; readonly text: string }[]>([]);
  const [checking, setChecking] = useState<'busy' | 'failed'>();
  const [technicians, setTechnicians] = useState(register);
  const [typing, setTyping] = useState(false);
  const [kept, setKept] = useState<'busy' | 'done' | { readonly failed: string }>();
  const [sender] = useState(() => new CommandSender(postTechnician));
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useEffect(() => form.current?.querySelector('select')?.focus(), []);

  const words = useCallback(
    (field: RepairDraftField, value: string): string => {
      if (value === '') return 'ว่าง';
      if (field === 'type') return repairTypeLabel({ type: value }) ?? value;
      if (field === 'technicianId') return technicians.find((one) => one.id === value)?.name ?? 'ช่างในทะเบียน';
      return field === 'locationId' ? (places.find((place) => place.id === value)?.label ?? 'ไม่ทราบสถานที่') : value;
    },
    [places, technicians],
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
    if (over || command.busy || checking !== undefined || kept === 'busy') return;
    setTried(true);
    if (unchanged) return;
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setClashes([]);
    setKept(undefined);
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
  const chosen = technicians.find((one) => one.id === draft.technicianId);
  const isTyped = draft.technicianId === '' && (typing || draft.technicianName !== '' || draft.technicianPhone !== '');
  const call = isTyped && errors.technicianPhone === undefined ? telHref(draft.technicianPhone) : undefined;
  // Those who do this kind come first; one switched off is offered only to the job that has them.
  const offered = technicians.filter((one) => one.active || one.id === draft.technicianId).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const fits = offered.filter((one) => draft.type !== '' && one.types.includes(draft.type));
  const groups: readonly (readonly [string, readonly StoredTechnician[]])[] = [
    [`ทำ “${repairTypeLabel({ type: draft.type }) ?? ''}” ได้`, fits],
    [fits.length === 0 ? 'ทะเบียนช่าง' : 'ช่างอื่นในทะเบียน', offered.filter((one) => !fits.includes(one))],
  ];
  const choose = (value: string) => {
    setTyping(value === TYPED);
    setKept(undefined);
    setDraft((now) => ({ ...now, technicianId: value === TYPED ? '' : value, ...(value === '' ? { technicianName: '', technicianPhone: '' } : {}) }));
  };
  /** What was typed becomes one of the register, and this job's technician; the job itself is saved as always. */
  const keep = async () => {
    if (kept === 'busy') return;
    setKept('busy');
    try {
      const [name, phone] = [draft.technicianName.trim(), draft.technicianPhone.trim()];
      const fields = { name, types: draft.type === '' ? [] : [draft.type], ...(phone === '' ? {} : { phone }) };
      const { technician_id: added = '', revision } = await sender.send({ type: 'save_technician', payload: fields });
      setTechnicians((now) => [...now, { ...fields, id: added, active: true, revision }]);
      setDraft((now) => ({ ...now, technicianId: added }));
      setTyping(false);
      setKept('done');
    } catch (error) {
      setKept({ failed: technicianFailure(error).text });
      // Someone may have added them meanwhile: then they can be chosen above.
      readTechnicians().then(setTechnicians, () => undefined);
    }
  };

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
          {field('technicianId', (shared) => (
            <select {...shared} value={isTyped ? TYPED : draft.technicianId} onChange={(event) => choose(event.target.value)}>
              <option value="">ไม่ระบุ</option>
              {draft.technicianId !== '' && chosen === undefined && <option value={draft.technicianId}>ช่างที่ลบออกจากทะเบียนแล้ว</option>}
              {groups.map(
                ([label, some]) =>
                  some.length > 0 && (
                    <optgroup key={label} label={label}>
                      {some.map((one) => (
                        <option key={one.id} value={one.id}>
                          {`${one.name}${one.active ? '' : ' (ปิดใช้)'}${one.phone === undefined ? '' : ` · ${one.phone}`}`}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
              <option value={TYPED}>พิมพ์ชื่อและเบอร์เอง</option>
            </select>
          ))}
          {chosen !== undefined && (
            <div className="gm-tech-chosen" data-testid="chosen-technician">
              <TechnicianContact technician={chosen} />
              <p className="gm-action-hint">แก้ชื่อหรือเบอร์ได้ที่หน้าทะเบียนช่าง</p>
            </div>
          )}
          {isTyped && (
            <>
              {field('technicianName', (shared) => (
                <input {...shared} />
              ))}
              {field(
                'technicianPhone',
                (shared) => (
                  <input {...shared} type="tel" />
                ),
                'ชื่อและเบอร์ที่พิมพ์เองเก็บกับงานนี้เท่านั้น ระบบลบให้หลังงานปิดครบ 90 วัน',
              )}
              {call !== undefined && (
                <a className="gm-btn gm-btn--secondary gm-repair-suggest" href={call}>
                  <Icon name="phone" />
                  โทร {draft.technicianPhone}
                </a>
              )}
              {draft.technicianName.trim() !== '' && errors.technicianName === undefined && errors.technicianPhone === undefined && (
                <button type="button" className="gm-btn gm-btn--secondary gm-repair-suggest" aria-disabled={kept === 'busy' || undefined} onClick={() => void keep()}>
                  <Icon name="plus" />
                  {kept === 'busy' ? 'กำลังเก็บ…' : 'เก็บเข้าทะเบียนช่าง'}
                </button>
              )}
            </>
          )}
          <p role="status">{kept === 'done' && 'เก็บเข้าทะเบียนแล้ว กด “บันทึก” เพื่อใช้ช่างคนนี้กับงาน'}</p>
          <div role="alert">{typeof kept === 'object' && <p className="gm-error">{kept.failed}</p>}</div>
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

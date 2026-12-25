// M06 — adding or changing one technician, and deleting them for good. What is typed stays when a save fails;
// when another GM saved first, theirs comes in before this one can be saved over it.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { REPAIR_TYPES, type StoredTechnician, type TechnicianTextField } from '@gm/domain';
import { CommandSender } from '../board/send-command';
import { Sheet } from '../components/Sheet';
import {
  TECHNICIAN_FIELD_LABELS,
  fieldText,
  hasType,
  mergeTechnicianDraft,
  sameTechnician,
  targetOf,
  technicianDraftOf,
  technicianErrors,
  technicianFailure,
  technicianPayload,
  withType,
  type TechnicianDraftField,
} from './technician-draft';
import { postTechnician, readTechnicians } from './technician-source';

const MORE: readonly TechnicianTextField[] = ['contactName', 'facebook', 'link', 'address'];

export function TechnicianSheet({
  technician,
  startType,
  onSaved,
  onClose,
  onStale,
}: {
  /** Absent: a new one. */
  readonly technician: StoredTechnician | undefined;
  /** The kind the page is showing: a new one probably does that. */
  readonly startType: string;
  readonly onSaved: (words: string) => void;
  readonly onClose: () => void;
  /** The list behind the sheet is out of date. */
  readonly onStale: () => void;
}) {
  const [stored, setStored] = useState(technician);
  const [base, setBase] = useState(() => technicianDraftOf(technician ?? {}));
  const [draft, setDraft] = useState(() => (technician === undefined && startType !== '' ? withType(base, startType, true) : base));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [gone, setGone] = useState(false);
  const [clashes, setClashes] = useState<readonly { readonly field: TechnicianDraftField; readonly text: string }[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [sender] = useState(() => new CommandSender(postTechnician));
  const form = useRef<HTMLFormElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => (deleting ? question.current : form.current?.querySelector('input'))?.focus(), [deleting]);

  const errors = technicianErrors(draft);
  const name = stored?.name ?? draft.name.trim();

  const catchUp = async () => {
    if (stored === undefined) return;
    try {
      const now = (await readTechnicians()).find((one) => one.id === stored.id);
      if (now === undefined) {
        setGone(true);
        setFailure('ช่างคนนี้ถูกลบออกจากทะเบียนแล้ว');
        return;
      }
      const latest = technicianDraftOf(now);
      const merged = mergeTechnicianDraft(base, draft, latest);
      setStored(now);
      setBase(latest);
      setDraft(merged.draft);
      setClashes(merged.clashes.map((field) => ({ field, text: fieldText(field, latest[field]) })));
    } catch {
      setFailure('GM อีกคนเพิ่งแก้ข้อมูลช่างคนนี้ แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กดบันทึกเพื่อลองใหม่');
    }
  };
  const send = async (type: string, payload: Readonly<Record<string, unknown>>, words: string) => {
    setBusy(true);
    setFailure(undefined);
    setClashes([]);
    try {
      await sender.send({ type, payload: { ...(stored === undefined ? {} : targetOf(stored)), ...payload } });
      onSaved(words);
    } catch (error) {
      const why = technicianFailure(error);
      setFailure(why.text);
      setGone(why.kind === 'gone');
      if (why.kind !== 'other') onStale();
      if (why.kind === 'changed') await catchUp();
      setDeleting(false);
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || gone) return;
    if (deleting) {
      void send('delete_technician', {}, `ลบ ${name} ออกจากทะเบียนแล้ว`);
      return;
    }
    setTried(true);
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (stored !== undefined && sameTechnician(draft, base)) return;
    void send('save_technician', technicianPayload(draft), stored === undefined ? `เพิ่ม ${draft.name.trim()} แล้ว` : `บันทึก ${draft.name.trim()} แล้ว`);
  };

  const field = (key: TechnicianTextField, control: (shared: Readonly<Record<string, unknown>>) => ReactNode = (shared) => <input {...shared} />) => (
    <div className="gm-field">
      <label htmlFor={`${id}-${key}`}>{TECHNICIAN_FIELD_LABELS[key]}</label>
      {control({
        id: `${id}-${key}`,
        className: 'gm-input',
        value: draft[key],
        onChange: (event: { readonly target: { readonly value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
        autoComplete: 'off',
        required: key === 'name' || undefined,
        'aria-invalid': (tried && errors[key] !== undefined) || undefined,
        'aria-describedby': `${id}-${key}-error`,
      })}
      <p id={`${id}-${key}-error`} className="gm-error">
        {tried && errors[key]}
      </p>
    </div>
  );

  return (
    <Sheet title={stored === undefined ? 'เพิ่มช่าง' : 'แก้ข้อมูลช่าง'} busy={busy} onClose={onClose}>
      <form ref={form} className="gm-action-form" noValidate autoComplete="off" onSubmit={submit}>
        {deleting ? (
          <>
            <div className="gm-notice gm-notice--warning">
              <h3 ref={question} tabIndex={-1}>
                ลบ {name} ออกจากทะเบียน?
              </h3>
              <p>ชื่อ เบอร์ และข้อมูลทั้งหมดของช่างคนนี้จะหายถาวร งานที่เคยเลือกไว้จะขึ้นว่า “ช่างที่ลบออกจากทะเบียนแล้ว” ถ้าแค่ไม่ใช้ต่อ ให้กด “ปิดใช้” แทน</p>
            </div>
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => setDeleting(false)}>
                ไม่ลบ
              </button>
              <button type="submit" className="gm-btn gm-btn--danger" aria-disabled={busy || undefined}>
                {busy ? 'กำลังลบ…' : 'ลบถาวร'}
              </button>
            </div>
          </>
        ) : (
          <>
            <fieldset className="gm-repair-fields" disabled={busy || gone}>
              {field('name')}
              <fieldset className="gm-kinds gm-tech-kinds">
                <legend>{TECHNICIAN_FIELD_LABELS.types} (เลือกได้หลายข้อ)</legend>
                {REPAIR_TYPES.map(({ key, label }) => (
                  <label key={key} className="gm-check">
                    <input type="checkbox" checked={hasType(draft, key)} onChange={(event) => setDraft(withType(draft, key, event.target.checked))} />
                    <span className="gm-check-box" aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
              {field('phone', (shared) => (
                <input {...shared} type="tel" />
              ))}
              {field('line')}
              {field('note', (shared) => (
                <textarea {...shared} rows={2} />
              ))}
              <details className="gm-tech-more" open={MORE.some((key) => base[key] !== '' || (tried && errors[key] !== undefined)) || undefined}>
                <summary>ข้อมูลเพิ่มเติม (ผู้ติดต่อ Facebook ลิงก์ ที่อยู่)</summary>
                <div className="gm-repair-fields">
                  {field('contactName')}
                  {field('facebook')}
                  {field('link', (shared) => (
                    <input {...shared} type="url" placeholder="https://" />
                  ))}
                  {field('address')}
                </div>
              </details>
            </fieldset>
            <div role="alert">
              {failure !== undefined && (
                <div className="gm-notice gm-notice--warning" data-testid="not-saved">
                  <p>{failure}</p>
                  {clashes.length > 0 && (
                    <>
                      <p>คุณแก้ช่องเดียวกันกับเขา ถ้าบันทึกอีกครั้ง ค่าของคุณจะแทนค่านี้</p>
                      <ul>
                        {clashes.map((clash) => (
                          <li key={clash.field}>
                            {TECHNICIAN_FIELD_LABELS[clash.field]}: {clash.text}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </div>
            <p role="status">{tried && stored !== undefined && !busy && failure === undefined && sameTechnician(draft, base) && 'ยังไม่มีอะไรเปลี่ยน'}</p>
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={onClose}>
                {gone ? 'ปิด' : 'ยกเลิก'}
              </button>
              {!gone && (
                <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={busy || undefined}>
                  {busy ? 'กำลังบันทึก…' : 'บันทึก'}
                </button>
              )}
            </div>
            {stored !== undefined && !gone && (
              <button type="button" className="gm-text-link gm-tech-delete" disabled={busy} onClick={() => setDeleting(true)}>
                ลบช่างคนนี้ออกจากทะเบียน
              </button>
            )}
          </>
        )}
      </form>
    </Sheet>
  );
}

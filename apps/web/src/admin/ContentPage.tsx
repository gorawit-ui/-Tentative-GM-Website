// U08 (UI-12 §13.5, FU-39, D-TP-69) — the text of two places, apart because their readers are: the login page (anyone
// who opens it) and “ติดต่อทีม GM” (people who signed in). Each is its own document with its own save. When someone
// else saved first, what was typed stays and the Admin chooses.
import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { CONTENT_LISTS, PRELOGIN_PAGE_PATH, TEAM_LISTS, TEAM_PAGE_PATH, fieldRulesOf, type ContentList } from '@gm/contracts';
import { formatThaiDateTime } from '@gm/time';
import { readContent, type ContentDocument } from '../content/content-source';
import { ADMIN_LABELS } from '../labels';
import { AdminApiError, adminCommand, adminErrorText } from './api';
import { AdminHead, LoadFailed, Loading, SaveLine, useAdminData, type Saved } from './common';
import { FIELD_WORDS, LIST_WORDS, blankValues, draftOf, payloadOf, problemText, problemsOf, type DraftEntry } from './content-form';

interface Section {
  readonly key: string;
  readonly title: string;
  readonly intro: string;
  readonly path: string;
  readonly command: string;
  readonly lists: readonly ContentList[];
  /** The name of a list in the command. */
  readonly field: (list: ContentList) => string;
  readonly saved: string;
}
const SECTIONS: readonly Section[] = [
  {
    key: 'prelogin',
    title: 'หน้าเข้าสู่ระบบ',
    intro: 'ทุกคนที่เปิดหน้าเข้าสู่ระบบเห็นข้อมูลนี้ รวมถึงคนนอกบริษัท ใส่เฉพาะเบอร์กลางหรือช่องทางที่เปิดเผยได้',
    path: PRELOGIN_PAGE_PATH,
    command: 'save_prelogin_contacts',
    lists: ['prelogin_contacts'],
    field: () => 'contacts',
    saved: 'บันทึกแล้ว หน้าเข้าสู่ระบบเปลี่ยนตามภายใน 1 นาที',
  },
  {
    key: 'team',
    title: 'หน้าติดต่อทีม GM',
    intro: 'ทุกคนที่เข้าสู่ระบบแล้วเห็นข้อมูลนี้ หัวข้อที่ไม่มีรายการจะไม่แสดง',
    path: TEAM_PAGE_PATH,
    command: 'save_team_page',
    lists: TEAM_LISTS,
    field: (list) => list,
    saved: 'บันทึกแล้ว หน้าติดต่อทีม GM เปลี่ยนแล้ว',
  },
];

export function ContentPage() {
  return (
    <>
      <AdminHead title={ADMIN_LABELS.content}>
        <p>ข้อความธรรมดาเท่านั้น ลิงก์ใส่ได้เฉพาะช่องลิงก์</p>
      </AdminHead>
      <div className="gm-admin-sections">
        {SECTIONS.map((section) => (
          <SectionCard key={section.key} section={section} />
        ))}
      </div>
    </>
  );
}

function SectionCard({ section }: { readonly section: Section }) {
  const { state, reload } = useAdminData(useCallback(() => readContent(section.path), [section.path]));
  const id = useId();
  return (
    <section className="gm-admin-panel gm-admin-stack" aria-labelledby={id} data-testid={`content-${section.key}`}>
      <h2 id={id}>{section.title}</h2>
      <p className="gm-admin-muted">{section.intro}</p>
      {state.kind === 'loading' && <Loading what="กำลังโหลดเนื้อหา" />}
      {state.kind === 'failed' && <LoadFailed onRetry={() => void reload()} />}
      {state.kind === 'ready' && <SectionForm section={section} opened={state.data} />}
    </section>
  );
}

type Draft = Readonly<Partial<Record<ContentList, readonly DraftEntry[]>>>;

function SectionForm({ section, opened }: { readonly section: Section; readonly opened: ContentDocument }) {
  const keys = useRef(0);
  const newKey = () => ++keys.current;
  const draftFrom = (document: ContentDocument): Draft => Object.fromEntries(section.lists.map((list) => [list, draftOf(list, document.fields?.[list], newKey)]));
  const [draft, setDraft] = useState<Draft>(() => draftFrom(opened));
  const [version, setVersion] = useState(opened.updatedAt);
  /** What someone else saved while this form was open. */
  const [theirs, setTheirs] = useState<ContentDocument>();
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved>({ kind: 'idle' });
  const form = useRef<HTMLFormElement>(null);
  // A try that got no answer may have been saved: the same content again keeps its command ID (Part 6 §6.6).
  const last = useRef<{ readonly key: string; readonly id: string }>(undefined);
  const entriesOf = (list: ContentList) => draft[list] ?? [];
  const change = (list: ContentList, next: readonly DraftEntry[]) => {
    setDraft((now) => ({ ...now, [list]: next }));
    setSaved({ kind: 'idle' });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setAsked(true);
    if (section.lists.some((list) => entriesOf(list).some((entry) => Object.keys(problemsOf(list, entry)).length > 0))) {
      setSaved({ kind: 'error', text: 'ยังไม่ได้บันทึก มีช่องที่ต้องแก้' });
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const payload = { ...Object.fromEntries(section.lists.map((list) => [section.field(list), payloadOf(list, entriesOf(list))])), ...(version === undefined ? {} : { expected_updated_at: version }) };
    const key = JSON.stringify(payload);
    const id = last.current?.key === key ? last.current.id : crypto.randomUUID();
    last.current = { key, id };
    setBusy(true);
    setSaved({ kind: 'idle' });
    try {
      const { result } = await adminCommand(section.command, payload, id);
      last.current = undefined;
      setVersion(result.updated_at as number);
      setTheirs(undefined);
      setAsked(false);
      setSaved({ kind: 'done', text: section.saved });
    } catch (error) {
      let text = adminErrorText(error);
      if (error instanceof AdminApiError && error.code === 'CONTENT_CHANGED') {
        try {
          const latest = await readContent(section.path);
          setTheirs(latest);
          setVersion(latest.updatedAt);
          text = `${text} ข้อความที่คุณพิมพ์ยังอยู่ ถ้ากดบันทึกอีกครั้งจะทับของที่เขาบันทึกไว้`;
        } catch (unread) {
          text = adminErrorText(unread);
        }
      }
      setSaved({ kind: 'error', text });
    }
    setBusy(false);
  };

  return (
    <form ref={form} className="gm-content-form" noValidate onSubmit={(event) => void save(event)}>
      {section.lists.map((list) => (
        <ListFields key={list} list={list} entries={entriesOf(list)} asked={asked} busy={busy} newKey={newKey} onChange={(next) => change(list, next)} />
      ))}
      <SaveLine saved={saved} />
      <div className="gm-admin-row-buttons">
        <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={busy || undefined}>
          {busy ? 'กำลังบันทึก…' : theirs === undefined ? `บันทึก${section.title}` : 'บันทึกทับ'}
        </button>
        {theirs !== undefined && (
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            disabled={busy}
            onClick={() => {
              setDraft(draftFrom(theirs));
              setTheirs(undefined);
              setSaved({ kind: 'idle' });
            }}
          >
            ใช้ฉบับล่าสุดแทนของฉัน
          </button>
        )}
      </div>
      {version !== undefined && <p className="gm-admin-muted">แก้ล่าสุด {formatThaiDateTime(version)}</p>}
    </form>
  );
}

function ListFields({ list, entries, asked, busy, newKey, onChange }: { readonly list: ContentList; readonly entries: readonly DraftEntry[]; readonly asked: boolean; readonly busy: boolean; readonly newKey: () => number; readonly onChange: (next: readonly DraftEntry[]) => void }) {
  const { title, one } = LIST_WORDS[list];
  const { max } = CONTENT_LISTS[list];
  const box = useRef<HTMLFieldSetElement>(null);
  /** After an entry is added, moved or taken away the focus goes to where the change is, never to the page. */
  const focusEntry = (index: number) =>
    requestAnimationFrame(() => (box.current?.querySelectorAll('.gm-content-entry')[index]?.querySelector<HTMLElement>('input, textarea') ?? box.current?.querySelector<HTMLElement>(':scope > div > button'))?.focus());
  const move = (from: number, to: number) => {
    const next = [...entries];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
    focusEntry(to);
  };
  return (
    <fieldset ref={box} className="gm-content-list" disabled={busy} data-list={list}>
      <legend>
        {title} <span className="gm-admin-muted">({entries.length}/{max})</span>
      </legend>
      {entries.map((entry, index) => (
        <EntryFields
          key={entry.key}
          list={list}
          entry={entry}
          name={`${one}ที่ ${index + 1}`}
          problems={asked ? problemsOf(list, entry) : {}}
          onChange={(values) => onChange(entries.map((other) => (other === entry ? { ...entry, values } : other)))}
          onUp={index === 0 ? undefined : () => move(index, index - 1)}
          onRemove={() => {
            onChange(entries.filter((other) => other !== entry));
            focusEntry(Math.max(0, index - 1));
          }}
        />
      ))}
      <div>
        <button
          type="button"
          className="gm-btn gm-btn--secondary"
          disabled={entries.length >= max}
          onClick={() => {
            onChange([...entries, { key: newKey(), values: blankValues(list) }]);
            focusEntry(entries.length);
          }}
        >
          เพิ่ม{one}
        </button>
      </div>
    </fieldset>
  );
}

function EntryFields({ list, entry, name, problems, onChange, onUp, onRemove }: { readonly list: ContentList; readonly entry: DraftEntry; readonly name: string; readonly problems: ReturnType<typeof problemsOf>; readonly onChange: (values: DraftEntry['values']) => void; readonly onUp: (() => void) | undefined; readonly onRemove: () => void }) {
  const id = useId();
  return (
    <fieldset className="gm-content-entry">
      <legend>{name}</legend>
      {fieldRulesOf(list).map(([field, rule]) => {
        const problem = problems[field];
        const props = {
          id: `${id}-${field}`,
          className: 'gm-input',
          value: entry.values[field] ?? '',
          required: rule.required === true,
          'aria-invalid': problem !== undefined || undefined,
          'aria-describedby': `${id}-${field}-error`,
        };
        const set = (text: string) => onChange({ ...entry.values, [field]: text });
        return (
          <div key={field} className={rule.is === 'lines' ? 'gm-field gm-content-wide' : 'gm-field'}>
            <label htmlFor={props.id}>
              {FIELD_WORDS[field]}
              {rule.required !== true && <span className="gm-admin-muted"> (ไม่บังคับ)</span>}
            </label>
            {rule.is === 'lines' ? <textarea {...props} rows={3} onChange={(event) => set(event.target.value)} /> : <input {...props} type="text" inputMode={rule.is === 'phone' ? 'tel' : rule.is === 'link' ? 'url' : undefined} onChange={(event) => set(event.target.value)} />}
            <p id={`${id}-${field}-error`} className="gm-error">
              {problem !== undefined && problemText(problem, rule.max)}
            </p>
          </div>
        );
      })}
      <div className="gm-admin-row-buttons gm-content-wide">
        {onUp !== undefined && (
          <button type="button" className="gm-btn gm-btn--secondary" onClick={onUp}>
            เลื่อนขึ้น<span className="gm-sr-only"> {name}</span>
          </button>
        )}
        <button type="button" className="gm-btn gm-btn--secondary" onClick={onRemove}>
          ลบ<span className="gm-sr-only"> {name}</span>
        </button>
      </div>
    </fieldset>
  );
}

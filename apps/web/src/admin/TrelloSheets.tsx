// U09 — the sheets of `/admin/trello`: a board, its labels, whose cards go to it, which Trello member a person
// is, and who may read a confidential job. A board's JSON export fills the forms (./trello-form.ts); it is read
// in the browser only. What is typed stays when a save fails, and a change made meanwhile is not overwritten.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AdminPendingGrantView, AdminTrelloBoardView, AdminTrelloPersonView, AdminTrelloView } from '@gm/contracts';
import { LABEL_MASTER } from '@gm/domain';
import { postCommand } from '../api-client';
import { failureOf } from '../board/actions';
import { CommandSender } from '../board/send-command';
import { Sheet } from '../components/Sheet';
import { AdminApiError, adminCommand, adminErrorText, getPeople, getTrello } from './api';
import { ID_HINT, INBOX_NAME, MAX_BOARD_FILE_BYTES, cleanTrelloId, labelsToCheck, planLabelSave, proposeInbox, proposeLabels, readBoardFile, trelloLabelName, type LabelEdits, type TrelloBoardFile, type TrelloMember } from './trello-form';

interface SheetProps {
  readonly onSaved: (text: string) => void;
  readonly onClose: () => void;
}

/** One change of a sheet: busy, why it was not saved. A try without an answer keeps its command ID (Part 6 §6.6). */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const last = useRef<{ readonly key: string; readonly id: string }>(undefined);
  /** Undefined = saved; otherwise the code of what went wrong. */
  const save = async (type: string, payload: Record<string, unknown>): Promise<string | undefined> => {
    if (busy) return 'BUSY';
    const key = JSON.stringify([type, payload]);
    const id = last.current?.key === key ? last.current.id : crypto.randomUUID();
    last.current = { key, id };
    setBusy(true);
    setFailure(undefined);
    try {
      await adminCommand(type, payload, id);
      return undefined;
    } catch (error) {
      setFailure(adminErrorText(error));
      return error instanceof AdminApiError ? error.code : 'INTERNAL';
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, setFailure, save };
}

const NotSaved = ({ text }: { readonly text: string | undefined }) => (
  <div role="alert">
    {text !== undefined && (
      <p className="gm-notice gm-notice--danger" data-testid="not-saved">
        {text}
      </p>
    )}
  </div>
);

function Buttons({ busy, label, onClose, dismiss = 'ยกเลิก' }: { readonly busy: boolean; readonly label: string; readonly onClose: () => void; readonly dismiss?: string }) {
  return (
    <div className="gm-action-buttons">
      <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={onClose}>
        {dismiss}
      </button>
      <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={busy || undefined}>
        {busy ? 'กำลังบันทึก…' : label}
      </button>
    </div>
  );
}

/** Reads one board's export; the file stays on this computer. */
export function BoardFileField({ known, onFile }: { /** Read earlier on this page: it need not be chosen again. */ readonly known?: TrelloBoardFile | undefined; readonly onFile: (file: TrelloBoardFile) => string | undefined }) {
  const id = useId();
  const [problem, setProblem] = useState<string>();
  const [read, setRead] = useState(known === undefined ? undefined : `ใช้ไฟล์ที่อ่านไว้แล้ว: ${known.name} มี ${known.labels.length} label ไม่ต้องเลือกใหม่`);
  const choose = async (chosen: File | undefined) => {
    setRead(undefined);
    setProblem(undefined);
    if (chosen === undefined) return;
    if (chosen.size > MAX_BOARD_FILE_BYTES) {
      setProblem('ไฟล์ใหญ่เกิน 50 MB ตรวจว่าเลือกไฟล์ของบอร์ดเดียว');
      return;
    }
    const result = readBoardFile(await chosen.text().catch(() => ''));
    const wrong = 'problem' in result ? result.problem : onFile(result.file);
    setProblem(wrong);
    if ('file' in result && wrong === undefined) setRead(`อ่านแล้ว: ${result.file.name} มี ${result.file.labels.length} label และสมาชิก ${result.file.members.length} คน`);
  };
  return (
    <div className="gm-field gm-trello-file">
      <label htmlFor={id}>ไฟล์ JSON ของบอร์ด</label>
      <input id={id} type="file" accept=".json,application/json" className="gm-input gm-file-input" aria-invalid={problem === undefined ? undefined : 'true'} aria-describedby={`${id}-says`} onChange={(event) => void choose(event.target.files?.[0])} />
      <div id={`${id}-says`} role="status">
        {problem !== undefined ? <p className="gm-error">{problem}</p> : read !== undefined ? <p>{read}</p> : null}
      </div>
      <details>
        <summary>วิธีเอาไฟล์จาก Trello</summary>
        <p>เปิดบอร์ดใน Trello บนคอมพิวเตอร์ เปิดเมนูของบอร์ด เลือก Print, export, and share แล้วเลือก Export as JSON ถ้าเบราว์เซอร์เปิดเป็นหน้าข้อความ ให้บันทึกหน้านั้นเป็นไฟล์ .json</p>
      </details>
      <p className="gm-admin-muted">ระบบอ่านเฉพาะชื่อบอร์ด label list และสมาชิก ในเครื่องนี้เท่านั้น ไม่ส่งไฟล์หรือการ์ดออกไป</p>
    </div>
  );
}

export function RegisterSheet({ boards, onRegistered, onClose }: { readonly boards: readonly AdminTrelloBoardView[]; readonly onRegistered: (boardId: string, file: TrelloBoardFile | undefined) => void; readonly onClose: () => void }) {
  const { busy, failure, save } = useSave();
  const [file, setFile] = useState<TrelloBoardFile>();
  const [boardId, setBoardId] = useState('');
  const [name, setName] = useState('');
  const [tried, setTried] = useState(false);
  const id = useId();
  const clean = cleanTrelloId(boardId);
  const known = boards.find((board) => board.board_id === clean);
  const idProblem = clean === undefined ? ID_HINT : known === undefined ? undefined : `บอร์ดนี้ลงทะเบียนแล้วในชื่อ “${known.name}”`;
  const nameProblem = name.trim() === '' ? 'กรอกชื่อบอร์ด' : undefined;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    const form = event.currentTarget;
    if (clean === undefined || idProblem !== undefined || nameProblem !== undefined) {
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if ((await save('register_board', { board_id: clean, name })) === undefined) onRegistered(clean, file?.id === clean ? file : undefined);
  };
  return (
    <Sheet title="เพิ่มบอร์ด" busy={busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <BoardFileField
          onFile={(read) => {
            setFile(read);
            setBoardId(read.id);
            setName(read.name);
            return undefined;
          }}
        />
        <div className="gm-field">
          <label htmlFor={`${id}-name`}>ชื่อบอร์ดในระบบนี้</label>
          <input id={`${id}-name`} className="gm-input" maxLength={100} value={name} aria-invalid={tried && nameProblem !== undefined ? 'true' : undefined} aria-describedby={`${id}-name-says`} onChange={(event) => setName(event.target.value)} />
          <p id={`${id}-name-says`} className="gm-error">{tried ? nameProblem : ''}</p>
        </div>
        <div className="gm-field">
          <label htmlFor={`${id}-id`}>ID ของบอร์ด</label>
          <input id={`${id}-id`} className="gm-input gm-trello-id" autoComplete="off" spellCheck={false} maxLength={40} value={boardId} aria-invalid={tried && idProblem !== undefined ? 'true' : undefined} aria-describedby={`${id}-id-says`} onChange={(event) => setBoardId(event.target.value)} />
          <p id={`${id}-id-says`} className={tried && idProblem !== undefined ? 'gm-error' : 'gm-admin-muted'}>{(tried ? idProblem : undefined) ?? 'เลือกไฟล์แล้วระบบเติมให้'}</p>
        </div>
        <Buttons busy={busy} label="เพิ่มบอร์ด" onClose={onClose} />
      </form>
    </Sheet>
  );
}

export function RenameSheet({ board, onSaved, onClose }: SheetProps & { readonly board: AdminTrelloBoardView }) {
  const { busy, failure, save } = useSave();
  const [name, setName] = useState(board.name);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === board.name) onClose();
    else if ((await save('rename_board', { board_id: board.board_id, name })) === undefined) onSaved('แก้ชื่อบอร์ดแล้ว');
  };
  return (
    <Sheet title={`แก้ชื่อบอร์ด ${board.name}`} busy={busy} onClose={onClose}>
      <form className="gm-action-form" onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <label className="gm-field">
          <span>ชื่อบอร์ดในระบบนี้</span>
          <input className="gm-input" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="gm-admin-muted">เปลี่ยนเฉพาะชื่อที่แสดงในระบบนี้ ชื่อบน Trello ไม่เปลี่ยน</p>
        <Buttons busy={busy} label="บันทึก" onClose={onClose} />
      </form>
    </Sheet>
  );
}

/** Y02 (D-TP-14): the list new cards go into. Until it is set, OSS makes no card on this board. */
export function InboxSheet({ board, known, onFile, onSaved, onClose }: SheetProps & { readonly board: AdminTrelloBoardView; readonly known: TrelloBoardFile | undefined; readonly onFile: (file: TrelloBoardFile) => void }) {
  const { busy, failure, save } = useSave();
  const [file, setFile] = useState(known);
  const stored = board.inbox_list_id ?? '';
  const [listId, setListId] = useState(stored === '' && known !== undefined ? (proposeInbox(known) ?? '') : stored);
  const [tried, setTried] = useState(false);
  const id = useId();
  const clean = cleanTrelloId(listId);
  const problem = listId.trim() !== '' && clean === undefined ? ID_HINT : clean === undefined && stored === '' ? 'เลือกหรือกรอก list ก่อน' : undefined;
  const gone = file !== undefined && listId !== '' && !file.lists.some((list) => list.id === clean);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    const form = event.currentTarget;
    if (problem !== undefined) return requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    if (clean === stored) return onClose();
    if ((await save('set_board_inbox', { board_id: board.board_id, ...(clean === undefined ? {} : { list_id: clean }) })) === undefined) onSaved(clean === undefined ? `เอา list รับงานของ ${board.name} ออกแล้ว` : `ตั้ง list รับงานของ ${board.name} แล้ว`);
  };
  const shared = { id: `${id}-list`, value: listId, className: 'gm-input', 'aria-invalid': tried && problem !== undefined ? ('true' as const) : undefined, 'aria-describedby': `${id}-says` };
  return (
    <Sheet title={`list รับงานของ ${board.name}`} busy={busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <p>{`การ์ดที่ระบบสร้างจะเข้า list นี้ แล้วทีมย้ายไป list ไหนก็ได้ สร้าง list ชื่อ “${INBOX_NAME}” บนบอร์ดก่อน แล้ว export ไฟล์ใหม่`}</p>
        <BoardFileField
          known={known}
          onFile={(read) => {
            if (read.id !== board.board_id) return `ไฟล์นี้เป็นของบอร์ด “${read.name}” ไม่ใช่ ${board.name}`;
            setFile(read);
            onFile(read);
            const inbox = proposeInbox(read);
            if (inbox !== undefined) setListId(inbox);
            return undefined;
          }}
        />
        <div className="gm-field">
          <label htmlFor={`${id}-list`}>list ที่การ์ดใหม่เข้า</label>
          {file === undefined ? (
            <input {...shared} className="gm-input gm-trello-id" autoComplete="off" spellCheck={false} maxLength={40} placeholder="ID 24 ตัว" onChange={(event) => setListId(event.target.value)} />
          ) : (
            <select {...shared} onChange={(event) => setListId(event.target.value)}>
              <option value="">ยังไม่ตั้ง</option>
              {gone && <option value={listId}>{`ID เดิม …${listId.slice(-6)}`}</option>}
              {file.lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name === '' ? `ไม่มีชื่อ …${list.id.slice(-6)}` : list.name}
                </option>
              ))}
            </select>
          )}
          <p id={`${id}-says`} className={(tried && problem !== undefined) || gone ? 'gm-error' : 'gm-admin-muted'}>
            {(tried ? problem : undefined) ?? (gone ? 'list นี้ไม่มีหรือถูกปิดบนบอร์ดแล้ว เลือกใหม่' : 'ถ้าเอาออก ระบบจะไม่สร้างการ์ดใหม่บนบอร์ดนี้ การ์ดเดิมยังอัปเดตต่อ')}
          </p>
        </div>
        <Buttons busy={busy} label="บันทึก" onClose={onClose} />
      </form>
    </Sheet>
  );
}

const GROUP_LABELS: Readonly<Record<string, string>> = { category: 'หมวด', topic: 'หัวข้อ', priority: 'ความเร่ง', location: 'สถานที่', visibility: 'งานลับ', team: 'ทีม', status: 'สถานะ' };
const ALL_CODES = LABEL_MASTER.map((label) => label.code);

function LabelField({ code, stored, edits, file, problem, onChange }: { readonly code: string; readonly stored: LabelEdits; readonly edits: LabelEdits; readonly file: TrelloBoardFile | undefined; readonly problem: string | undefined; readonly onChange: (id: string) => void }) {
  const id = useId();
  const label = LABEL_MASTER.find((candidate) => candidate.code === code)!;
  const value = edits[code] ?? stored[code] ?? '';
  const chosen = file?.labels.find((candidate) => candidate.id === value);
  const gone = file !== undefined && value !== '' && chosen === undefined;
  const says =
    problem ??
    (gone ? 'label ที่เคยจับคู่ไว้ไม่มีบนบอร์ดนี้แล้ว เลือกใหม่' : chosen !== undefined && chosen.name !== label.trelloName ? `บน Trello ใช้ชื่อ “${chosen.name === '' ? 'ไม่มีชื่อ' : chosen.name}”` : value === '' ? 'ยังไม่จับคู่' : '');
  const shared = { id, value, 'aria-invalid': problem === undefined ? undefined : ('true' as const), 'aria-describedby': `${id}-says` };
  return (
    <div className="gm-field" data-testid={`label-${code}`}>
      <label htmlFor={id}>
        {label.trelloName} <span className="gm-admin-muted">{GROUP_LABELS[label.group]}</span>
      </label>
      {file === undefined ? (
        <input {...shared} className="gm-input gm-trello-id" autoComplete="off" spellCheck={false} maxLength={40} placeholder="ID 24 ตัว" onChange={(event) => onChange(event.target.value)} />
      ) : (
        <select {...shared} className="gm-input" onChange={(event) => onChange(event.target.value)}>
          <option value="">ยังไม่จับคู่</option>
          {gone && <option value={value}>{`ID เดิม …${value.slice(-6)}`}</option>}
          {file.labels.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {trelloLabelName(candidate)}
            </option>
          ))}
        </select>
      )}
      <p id={`${id}-says`} className={problem !== undefined || gone ? 'gm-error' : 'gm-admin-muted'}>
        {says}
      </p>
    </div>
  );
}

const CHANGE_WORDS = { added: 'เพิ่ม', changed: 'เปลี่ยน', removed: 'เอาออก' } as const;

export function LabelsSheet({ opened, known, onFile, onSaved, onClose }: SheetProps & { readonly opened: AdminTrelloBoardView; readonly known: TrelloBoardFile | undefined; readonly onFile: (file: TrelloBoardFile) => void }) {
  const { busy, failure, setFailure, save } = useSave();
  const [board, setBoard] = useState(opened);
  const [file, setFile] = useState(known);
  const [edits, setEdits] = useState<LabelEdits>(() => (known === undefined ? {} : proposeLabels(known, opened.label_ids)));
  const stored = board.label_ids;
  // Which rows are shown is decided when the list is asked for, so a row does not go away while it is filled in.
  const [rows, setRows] = useState<readonly string[]>(() => labelsToCheck(stored, edits, known));
  const [all, setAll] = useState(rows.length === 0);
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const plan = planLabelSave(stored, edits);
  const wrong = Object.keys(plan.problems);
  const have = ALL_CODES.length - plan.missing;
  const nameOf = (id: string | undefined) => {
    const label = file?.labels.find((candidate) => candidate.id === id);
    return label === undefined ? `ID …${(id ?? '').slice(-6)}` : trelloLabelName(label);
  };

  useEffect(() => {
    if (step === 'confirm') heading.current?.focus();
  }, [step]);

  const take = (read: TrelloBoardFile): string | undefined => {
    if (read.id !== board.board_id) return `ไฟล์นี้เป็นของบอร์ด “${read.name}” ไม่ใช่ ${board.name}`;
    // What was typed by hand stays; the file fills the rest.
    const next = { ...proposeLabels(read, { ...stored, ...edits }) };
    const merged = { ...edits, ...next };
    setFile(read);
    onFile(read);
    setEdits(merged);
    setRows(labelsToCheck(stored, merged, read));
    setAll(false);
    return undefined;
  };
  const review = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setFailure(undefined);
    if (wrong.length > 0) {
      setRows([...new Set([...rows, ...wrong])]);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    } else if (plan.changes.length > 0) setStep('confirm');
  };
  const send = async () => {
    const code = await save('set_board_label_map', { board_id: board.board_id, label_ids: plan.map, ...(board.updated_at === undefined ? {} : { expected_updated_at: board.updated_at }) });
    if (code === undefined) return onSaved(`บันทึก label ของ ${board.name} แล้ว ครบ ${have} จาก ${ALL_CODES.length}`);
    if (code !== 'BOARD_CHANGED') return;
    try {
      const latest = (await getTrello()).boards.find((candidate) => candidate.board_id === board.board_id);
      if (latest === undefined) return;
      setBoard(latest);
      setStep('edit');
      setAll(true);
      setFailure('มีคนแก้บอร์ดนี้ระหว่างที่เปิดอยู่ ยังไม่ได้บันทึก ช่องที่คุณแก้ยังอยู่ ช่องอื่นเป็นค่าล่าสุดแล้ว ตรวจอีกครั้งก่อนบันทึก');
    } catch (unread) {
      setFailure(adminErrorText(unread));
    }
  };

  const shown = all ? ALL_CODES : ALL_CODES.filter((code) => rows.includes(code));
  return (
    <Sheet title={`label ของ ${board.name}`} className="gm-sla-sheet" busy={busy} onClose={onClose}>
      {step === 'edit' ? (
        <form ref={form} className="gm-action-form" noValidate onSubmit={review}>
          <NotSaved text={failure} />
          <BoardFileField known={known} onFile={take} />
          <p role="status" data-testid="label-count">{`จับคู่แล้ว ${have} จาก ${ALL_CODES.length}${plan.missing > 0 ? ` ยังขาด ${plan.missing}` : ''}`}</p>
          <label className="gm-check">
            <input
              type="checkbox"
              checked={all}
              onChange={(event) => {
                setAll(event.target.checked);
                if (!event.target.checked) setRows(labelsToCheck(stored, edits, file));
              }}
            />
            <span className="gm-check-box" aria-hidden="true" />
            <span>{`แสดงทั้ง ${ALL_CODES.length} label`}</span>
          </label>
          {shown.length === 0 ? (
            <p>ไม่มี label ที่ต้องดูเพิ่ม</p>
          ) : (
            <fieldset className="gm-trello-labels">
              <legend>{all ? 'ทุก label' : 'label ที่ต้องเลือกเองหรือตรวจดู'}</legend>
              {shown.map((code) => (
                <LabelField key={code} code={code} stored={stored} edits={edits} file={file} problem={tried ? plan.problems[code] : undefined} onChange={(id) => setEdits({ ...edits, [code]: id })} />
              ))}
            </fieldset>
          )}
          <p role="status">{tried && wrong.length === 0 && plan.changes.length === 0 ? 'ยังไม่มีอะไรเปลี่ยน' : ''}</p>
          <Buttons busy={busy} label="ตรวจก่อนบันทึก" onClose={onClose} />
        </form>
      ) : (
        <form
          className="gm-action-form"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <h3 ref={heading} tabIndex={-1}>{`จะเปลี่ยน ${plan.changes.length} label`}</h3>
          <p>{plan.missing === 0 ? `หลังบันทึก บอร์ดนี้มีครบ ${ALL_CODES.length} label` : `หลังบันทึก บอร์ดนี้ยังขาด ${plan.missing} label`}</p>
          <ul className="gm-trello-changes" data-testid="label-changes">
            {plan.changes.map((change) => (
              <li key={change.code}>
                <strong>{change.name}</strong>
                <span>{change.kind === 'removed' ? CHANGE_WORDS.removed : `${CHANGE_WORDS[change.kind]}: ${nameOf(change.id)}`}</span>
              </li>
            ))}
          </ul>
          <NotSaved text={failure} />
          <Buttons busy={busy} label="ยืนยันและบันทึก" dismiss="กลับไปแก้" onClose={() => setStep('edit')} />
        </form>
      )}
    </Sheet>
  );
}

function PersonChecks({ legend, people, chosen, taken, onChange }: { readonly legend: string; readonly people: readonly { readonly person_id: string; readonly name: string }[]; readonly chosen: readonly string[]; readonly taken?: ReadonlyMap<string, string>; readonly onChange: (chosen: readonly string[]) => void }) {
  return (
    <fieldset className="gm-trello-people">
      <legend>{legend}</legend>
      {people.map((person) => {
        const elsewhere = taken?.get(person.person_id);
        return (
          <label key={person.person_id} className="gm-check">
            <input type="checkbox" disabled={elsewhere !== undefined} checked={chosen.includes(person.person_id)} onChange={(event) => onChange(event.target.checked ? [...chosen, person.person_id] : chosen.filter((id) => id !== person.person_id))} />
            <span className="gm-check-box" aria-hidden="true" />
            <span>
              {person.name}
              <span className="gm-admin-muted"> {elsewhere === undefined ? person.person_id : `ใช้บอร์ด ${elsewhere} อยู่`}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function OwnersSheet({ opened, registry, onSaved, onClose }: SheetProps & { readonly opened: AdminTrelloBoardView; readonly registry: AdminTrelloView }) {
  const { busy, failure, setFailure, save } = useSave();
  const [latest, setLatest] = useState({ board: opened, registry });
  const { board } = latest;
  const [chosen, setChosen] = useState(opened.owner_person_ids);
  const taken = new Map(latest.registry.boards.filter((other) => other.board_id !== board.board_id).flatMap((other) => other.owner_person_ids.map((id) => [id, other.name] as const)));
  // An owner who left the team is still shown, to be taken out.
  const people = latest.registry.people.filter((person) => (person.is_gm && person.active) || board.owner_person_ids.includes(person.person_id));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const code = await save('set_board_owners', { board_id: board.board_id, owner_person_ids: chosen, ...(board.updated_at === undefined ? {} : { expected_updated_at: board.updated_at }) });
    if (code === undefined) return onSaved(`บันทึกคนที่ใช้บอร์ด ${board.name} แล้ว`);
    if (code !== 'BOARD_CHANGED' && code !== 'OWNER_BOARD_CONFLICT') return;
    try {
      const now = await getTrello();
      const same = now.boards.find((candidate) => candidate.board_id === board.board_id);
      if (same === undefined) return;
      setLatest({ board: same, registry: now });
      const others = new Set(now.boards.filter((other) => other.board_id !== same.board_id).flatMap((other) => other.owner_person_ids));
      setChosen(chosen.filter((id) => !others.has(id)));
      setFailure('มีคนแก้ทะเบียนระหว่างที่เปิดอยู่ ยังไม่ได้บันทึก ตรวจรายชื่ออีกครั้งแล้วกดบันทึก');
    } catch (unread) {
      setFailure(adminErrorText(unread));
    }
  };
  return (
    <Sheet title={`คนที่ใช้บอร์ด ${board.name}`} busy={busy} onClose={onClose}>
      <form className="gm-action-form" onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <p>เมื่อคนเหล่านี้สร้างงาน ระบบจะเลือกบอร์ดนี้ให้ก่อน แต่เปลี่ยนได้ทุกครั้ง หนึ่งคนมีบอร์ดเริ่มต้นได้บอร์ดเดียว</p>
        <PersonChecks legend="ทีม GM" people={people} chosen={chosen} taken={taken} onChange={setChosen} />
        <Buttons busy={busy} label="บันทึก" onClose={onClose} />
      </form>
    </Sheet>
  );
}

export type MemberTarget = Pick<AdminTrelloPersonView, 'person_id' | 'name' | 'trello_member_id'>;

const memberName = (member: TrelloMember) => [member.name, member.username === '' ? '' : `@${member.username}`].filter((part) => part !== '').join(' ') || member.id;

export function MemberSheet({ person, registry, members, onFile, onSaved, onClose }: SheetProps & { readonly person: MemberTarget; readonly registry: AdminTrelloView; /** From the boards' files read on this page. */ readonly members: readonly TrelloMember[]; readonly onFile: (file: TrelloBoardFile) => void }) {
  const { busy, failure, save } = useSave();
  const [typed, setTyped] = useState(person.trello_member_id ?? '');
  const [tried, setTried] = useState(false);
  const id = useId();
  const memberId = cleanTrelloId(typed);
  const holder = registry.people.find((other) => other.person_id !== person.person_id && other.trello_member_id === memberId && memberId !== undefined);
  const problem = typed.trim() === '' ? undefined : memberId === undefined ? ID_HINT : holder === undefined ? undefined : `สมาชิก Trello คนนี้ผูกกับ ${holder.name} อยู่แล้ว`;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    const form = event.currentTarget;
    if (problem !== undefined) requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    else if (memberId === person.trello_member_id) onClose();
    else if ((await save('set_person_trello_member', { person_id: person.person_id, ...(memberId === undefined ? {} : { trello_member_id: memberId }) })) === undefined) onSaved(memberId === undefined ? `เอาการผูก Trello ของ ${person.name} ออกแล้ว` : `ผูก ${person.name} กับสมาชิก Trello แล้ว`);
  };
  const shared = { id, value: typed, 'aria-invalid': tried && problem !== undefined ? ('true' as const) : undefined, 'aria-describedby': `${id}-says` };
  return (
    <Sheet title={`สมาชิก Trello ของ ${person.name}`} busy={busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <p className="gm-admin-muted">{person.person_id}</p>
        {members.length === 0 && (
          <BoardFileField
            onFile={(file) => {
              if (file.members.length === 0) return 'ไฟล์นี้ไม่มีรายชื่อสมาชิก';
              onFile(file);
              return undefined;
            }}
          />
        )}
        <div className="gm-field">
          <label htmlFor={id}>{members.length === 0 ? 'ID ของสมาชิก Trello' : 'สมาชิก Trello'}</label>
          {members.length === 0 ? (
            <input {...shared} className="gm-input gm-trello-id" autoComplete="off" spellCheck={false} maxLength={40} placeholder="ID 24 ตัว" onChange={(event) => setTyped(event.target.value)} />
          ) : (
            <select {...shared} className="gm-input" onChange={(event) => setTyped(event.target.value)}>
              <option value="">ไม่ผูก</option>
              {typed !== '' && !members.some((member) => member.id === typed) && <option value={typed}>{`ID เดิม …${typed.slice(-6)}`}</option>}
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {memberName(member)}
                </option>
              ))}
            </select>
          )}
          <p id={`${id}-says`} className={tried && problem !== undefined ? 'gm-error' : 'gm-admin-muted'}>
            {(tried ? problem : undefined) ?? (members.length === 0 ? 'เว้นว่าง = ไม่ผูก' : 'เลือกจากไฟล์ของบอร์ด ระบบไม่เดาให้ว่าใครเป็นใคร')}
          </p>
        </div>
        <Buttons busy={busy} label="บันทึก" onClose={onClose} />
      </form>
    </Sheet>
  );
}

/** Someone outside the GM team who is a member of a board: found by name or e-mail first. */
export function FindPersonSheet({ onChosen, onClose }: { readonly onChosen: (person: MemberTarget) => void; readonly onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [found, setFound] = useState<{ readonly people: readonly MemberTarget[]; readonly more: boolean }>();
  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || query.trim() === '') return;
    setBusy(true);
    setFailure(undefined);
    try {
      const page = await getPeople(query);
      setFound({ people: page.people.filter((person) => person.active), more: page.next_offset !== undefined });
    } catch (error) {
      setFailure(error instanceof AdminApiError && error.code === 'NETWORK' ? adminErrorText(error) : 'ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
    setBusy(false);
  };
  return (
    <Sheet title="ผูกคนนอกทีม GM" busy={busy} onClose={onClose}>
      <form className="gm-action-form" onSubmit={(event) => void search(event)}>
        <NotSaved text={failure} />
        <label className="gm-field">
          <span>ชื่อหรืออีเมล</span>
          <input className="gm-input" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button type="submit" className="gm-btn gm-btn--secondary" aria-disabled={busy || undefined}>
          {busy ? 'กำลังค้นหา…' : 'ค้นหา'}
        </button>
        <div role="status">{found === undefined ? null : found.people.length === 0 ? <p>ไม่พบคนนี้ในรายชื่อพนักงาน</p> : found.more ? <p>พบหลายคน พิมพ์ให้เจาะจงขึ้น</p> : null}</div>
        {found !== undefined && found.people.length > 0 && (
          <ul className="gm-trello-found">
            {found.people.map((person) => (
              <li key={person.person_id}>
                <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onChosen(person)}>
                  <span>{person.name}</span> <span className="gm-admin-muted">{person.person_id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </Sheet>
  );
}

/** D-TP-29, C3: the right to read a confidential job, given by name; nobody is ticked beforehand. */
export function GrantSheet({ job, onSaved, onStale, onClose }: SheetProps & { readonly job: AdminPendingGrantView; /** The list behind the sheet is out of date. */ readonly onStale: () => void }) {
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [over, setOver] = useState(false);
  const [sender] = useState(() => new CommandSender(postCommand));
  const names = job.people.filter((person) => chosen.includes(person.person_id)).map((person) => person.name);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (busy || chosen.length === 0) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await sender.send({ type: 'add_related_persons', payload: { request_id: job.request_id, expected_revision: job.revision, person_ids: chosen, confirm_confidential_grant: true } });
      onSaved(`${names.join(', ')} อ่านงาน ${job.request_number} ได้แล้ว`);
      return;
    } catch (error) {
      const why = failureOf(error, { number: job.request_number });
      setFailure(why.text);
      if (!why.retry) {
        setOver(true);
        onStale();
      }
    }
    setBusy(false);
  };
  let action: ReactNode = <Buttons busy={busy} label="ให้สิทธิ์อ่าน" onClose={onClose} />;
  if (over)
    action = (
      <div className="gm-action-buttons">
        <button type="button" className="gm-btn gm-btn--secondary" onClick={onClose}>
          ปิด
        </button>
      </div>
    );
  return (
    <Sheet title="ให้สิทธิ์อ่านงานลับ" busy={busy} onClose={onClose}>
      <form className="gm-action-form" onSubmit={(event) => void submit(event)}>
        <NotSaved text={failure} />
        <p className="gm-action-job">
          <strong>{job.request_number}</strong> {job.summary_title}
        </p>
        <PersonChecks legend="ใครอ่านรายละเอียดงานนี้ได้" people={job.people} chosen={chosen} onChange={setChosen} />
        <p>คนที่เลือกจะเห็นรายละเอียด คอมเมนต์ และประวัติของงานนี้ทั้งหมด คนที่ไม่เลือกยังอ่านไม่ได้เหมือนเดิม</p>
        <p role="status" className="gm-error">{tried && chosen.length === 0 ? 'เลือกอย่างน้อย 1 คน' : ''}</p>
        {action}
      </form>
    </Sheet>
  );
}

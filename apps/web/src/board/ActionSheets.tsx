// U04 (A20, D-TP-50) — the commands that need an answer first: done (what was the result), waiting (on whom),
// taking over, and giving the job to another GM. Nothing is chosen for the GM. A sheet keeps what was
// typed when the save fails, and when the job changed meanwhile it says what is true now before saving again.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PRESENCE_KIND_LABELS } from '@gm/domain';
import { formatThaiDate } from '@gm/time';
import { apiCall, postCommand } from '../api-client';
import { Icon } from '../components/Icon';
import { failureOf, type Failure, type SheetKind } from './actions';
import { readGmMembers, readPeople, type GmMember, type PickerPerson } from './firestore-source';
import type { GmCard } from './gm-card';
import { PersonPicker } from './PersonPicker';
import { CommandSender, type CommandAnswer } from './send-command';
import { WAITING_KINDS, waitingAnswer, waitingPayload, type WaitingDraft, type WaitingPreview } from './waiting-draft';

export interface SheetProps {
  /** As it was when the sheet opened. */
  readonly card: GmCard;
  /** As the live board has it now. */
  readonly live: GmCard | undefined;
  readonly me: string;
  readonly placeNames: ReadonlyMap<string, string>;
  readonly onSaved: (card: GmCard, revision: number, text: string) => void;
  readonly onClose: () => void;
}

/** One command of a sheet: busy, why it was not saved, and the revision to save on. */
function useSheetCommand(kind: SheetKind, { card, onSaved }: SheetProps) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [revision, setRevision] = useState(card.revision);
  const [sender] = useState(() => new CommandSender(postCommand));
  const send = async (type: string, payload: Readonly<Record<string, unknown>>, done: (answer: CommandAnswer) => string) => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const answer = await sender.send({ type, payload: { request_id: card.requestId, expected_revision: revision, ...payload } });
      onSaved(card, answer.revision, done(answer));
    } catch (error) {
      const why = failureOf(error, card, kind);
      if (why.revision !== undefined) setRevision(why.revision);
      setFailure(why);
      setBusy(false);
    }
  };
  /** The job is past this command: nothing left to save here. */
  const over = failure?.conflict === true && failure.revision === undefined;
  return { busy, failure, over, send };
}

function Sheet({ title, card, busy, onClose, children }: { readonly title: string; readonly card: GmCard; readonly busy: boolean; readonly onClose: () => void; readonly children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Closing it here, before it is taken away, gives the focus back to the card.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="gm-sheet gm-action-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        if (ref.current?.open === false) onClose();
      }}
    >
      <div className="gm-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="gm-btn gm-btn--secondary" aria-label="ปิดโดยไม่บันทึก" disabled={busy} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="gm-sheet-body">
        <p className="gm-action-job">
          <strong>{card.number}</strong> {card.title}
        </p>
        {children}
      </div>
    </dialog>
  );
}

/** Why it was not saved; after a change by someone else, also what the job is now. */
function NotSaved({ failure, live }: { readonly failure: Failure | undefined; readonly live: GmCard | undefined }) {
  return (
    <div role="alert">
      {failure !== undefined && (
        <div className={failure.conflict ? 'gm-notice gm-notice--warning' : 'gm-notice gm-notice--danger'} data-testid="not-saved">
          <p>{failure.text}</p>
          {failure.conflict && live !== undefined && (
            <p>ผู้รับผิดชอบตอนนี้: {live.assigneeId === undefined ? 'ยังไม่มอบหมาย' : (live.assigneeLabel ?? 'ไม่ทราบชื่อ')}</p>
          )}
          {failure.conflict && <p>{failure.revision === undefined ? 'ปิดหน้าต่างนี้แล้วดูการ์ดอีกครั้ง' : 'ถ้ายังต้องการ ตรวจแล้วกดบันทึกอีกครั้งได้'}</p>}
        </div>
      )}
    </div>
  );
}

function Buttons({ command, label, onClose, blocked = false }: { readonly command: Pick<ReturnType<typeof useSheetCommand>, 'busy' | 'failure' | 'over'>; readonly label: string; readonly onClose: () => void; readonly blocked?: boolean }) {
  const { busy, failure, over } = command;
  return (
    <div className="gm-action-buttons">
      <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={onClose}>
        {over ? 'ปิด' : 'ยกเลิก'}
      </button>
      {!over && (
        <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={busy || blocked || undefined}>
          {busy ? 'กำลังบันทึก…' : failure?.retry === true ? 'ลองใหม่' : failure?.revision !== undefined ? 'บันทึกอีกครั้ง' : label}
        </button>
      )}
    </div>
  );
}

function CompleteSheet(props: SheetProps) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('complete', props);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useEffect(() => field.current?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (command.over) return;
    if (text.trim() === '') {
      setMissing(true);
      field.current?.focus();
      return;
    }
    void command.send('complete_request', { resolution_summary: text.trim() }, () => (card.requesterConfirms === false ? `ปิดงาน ${card.number} แล้ว` : `งาน ${card.number} เสร็จแล้ว รอผู้ขอยืนยัน`));
  };
  return (
    <Sheet title="งานเสร็จแล้ว" card={card} busy={command.busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={submit}>
        <div className="gm-field">
          <label htmlFor={id}>ผลที่ทำ</label>
          <textarea
            ref={field}
            id={id}
            className="gm-input"
            rows={3}
            value={text}
            readOnly={command.busy}
            required
            aria-invalid={missing || undefined}
            aria-describedby={`${id}-error ${id}-hint`}
            onChange={(event) => {
              setText(event.target.value);
              setMissing(false);
            }}
          />
          <p id={`${id}-error`} className="gm-error">
            {missing && 'ระบุว่าทำอะไรไปแล้ว'}
          </p>
          <p id={`${id}-hint`} className="gm-action-hint">
            {card.requesterConfirms === false ? 'งานนี้ไม่มีผู้ขอที่ต้องยืนยัน บันทึกแล้วปิดงานทันที' : 'ผู้ขอและผู้เกี่ยวข้องเห็นข้อความนี้ ผู้ขอมีเวลายืนยัน 3 วันทำการ แล้วระบบปิดงานเอง'}
          </p>
        </div>
        <NotSaved failure={command.failure} live={live} />
        <Buttons command={command} label="บันทึกว่าเสร็จ" onClose={onClose} />
      </form>
    </Sheet>
  );
}

function TakeOverSheet(props: SheetProps) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('take_over', props);
  const owner = card.assigneeLabel ?? 'GM อีกคน';
  return (
    <Sheet title="รับงานแทน" card={card} busy={command.busy} onClose={onClose}>
      <form
        className="gm-action-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!command.over) void command.send('accept_request', { take_over: true }, () => `รับงาน ${card.number} แทน${owner}แล้ว`);
        }}
      >
        <p>งานนี้มอบหมายให้ {owner} อยู่ ถ้ารับแทน คุณจะเป็นผู้รับผิดชอบ และระบบจะแจ้ง {owner}</p>
        <NotSaved failure={command.failure} live={live} />
        <Buttons command={command} label="รับแทน" onClose={onClose} />
      </form>
    </Sheet>
  );
}

/** Read when the sheet opens, and again on “ลองใหม่”. */
function useRead<T>(read: () => Promise<T>): { readonly data: T | undefined; readonly failed: boolean; readonly retry: () => void } {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let open = true;
    setFailed(false);
    read().then(
      (found) => open && setData(found),
      () => open && setFailed(true),
    );
    return () => {
      open = false;
    };
  }, [read, turn]);
  return { data, failed, retry: useCallback(() => setTurn((value) => value + 1), []) };
}

function ReadFailed({ children, onRetry }: { readonly children: string; readonly onRetry: () => void }) {
  return (
    <div className="gm-notice gm-notice--warning" role="alert">
      <p>{children}</p>
      <div>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={onRetry}>
          โหลดอีกครั้ง
        </button>
      </div>
    </div>
  );
}

const leaveText = (member: GmMember) => `ลาอยู่${member.leave_ends_on === undefined ? '' : ` ถึง ${formatThaiDate(member.leave_ends_on)}`}`;

function AssignSheet(props: SheetProps) {
  const { card, live, me, placeNames, onClose } = props;
  const command = useSheetCommand('assign', props);
  const members = useRead(readGmMembers);
  const [asked, setAsked] = useState<GmMember>();
  const [chosen, setChosen] = useState<GmMember>();
  const warning = useRef<HTMLHeadingElement>(null);
  useEffect(() => warning.current?.focus(), [asked]);
  const owner = (live ?? card).assigneeId;
  const assign = (member: GmMember, knowsLeave: boolean) => {
    setChosen(member);
    void command.send('assign_request', { assignee_id: member.person_id }, (answer) => `มอบหมายงาน ${card.number} ให้ ${member.display_name} แล้ว${answer.assignee_on_leave === true && !knowsLeave ? ' · ตอนนี้ลาอยู่' : ''}`);
  };
  const about = (member: GmMember): string => {
    if (member.presence === 'on_leave') return leaveText(member);
    if (member.presence === 'at_location') return `อยู่ ${(member.location_id === undefined ? undefined : placeNames.get(member.location_id)) ?? 'ไม่ทราบสถานที่'}`;
    return member.presence === 'off_site' ? PRESENCE_KIND_LABELS.off_site : 'ยังไม่ระบุว่าอยู่ที่ไหน';
  };
  return (
    <Sheet title="มอบหมายงาน" card={card} busy={command.busy} onClose={onClose}>
      <form
        className="gm-action-form"
        onSubmit={(event) => {
          event.preventDefault();
          const member = asked ?? chosen;
          if (member !== undefined && !command.over) assign(member, asked !== undefined);
        }}
      >
        <NotSaved failure={command.failure} live={live} />
        {asked !== undefined ? (
          <>
            <div className="gm-notice gm-notice--warning">
              <h3 ref={warning} tabIndex={-1}>
                {asked.display_name} {leaveText(asked)}
              </h3>
              <p>ยังมอบหมายได้ แต่งานอาจไม่มีคนเริ่มจนกว่าจะกลับมา</p>
            </div>
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" disabled={command.busy} onClick={() => setAsked(undefined)}>
                เลือกคนอื่น
              </button>
              {!command.over && (
                <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={command.busy || undefined}>
                  {command.busy ? 'กำลังบันทึก…' : 'มอบหมายทั้งที่ลา'}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            {!command.over && members.data === undefined && !members.failed && <p role="status">กำลังโหลดรายชื่อ GM</p>}
            {members.failed && <ReadFailed onRetry={members.retry}>โหลดรายชื่อ GM ไม่สำเร็จ</ReadFailed>}
            {!command.over && members.data !== undefined && (
              <>
                <p>เลือกผู้รับผิดชอบคนใหม่ บันทึกทันทีที่เลือก และระบบจะแจ้งคนนั้น</p>
                <ul className="gm-choices">
                  {members.data.map((member) => {
                    const has = member.person_id === owner;
                    return (
                      <li key={member.person_id}>
                        <button
                          type="button"
                          className="gm-choice"
                          disabled={has}
                          aria-disabled={command.busy || undefined}
                          onClick={() => {
                            if (command.busy) return;
                            // A GM may take a job while on leave without being asked (D-S07-4).
                            if (member.presence === 'on_leave' && member.person_id !== me) setAsked(member);
                            else assign(member, false);
                          }}
                        >
                          <strong>
                            {member.display_name}
                            {member.person_id === me && ' (ฉัน)'}
                          </strong>
                          <span data-leave={member.presence === 'on_leave' || undefined}>{has ? 'รับผิดชอบอยู่แล้ว' : command.busy && chosen === member ? 'กำลังบันทึก…' : about(member)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" disabled={command.busy} onClick={onClose}>
                {command.over ? 'ปิด' : 'ยกเลิก'}
              </button>
              {command.failure?.retry === true && (
                <button type="submit" className="gm-btn gm-btn--primary">
                  ลองใหม่
                </button>
              )}
            </div>
          </>
        )}
      </form>
    </Sheet>
  );
}

/** Who would be told and what that gives them, as the server sees it for this very answer. */
function useWaitingPreview(requestId: string, body: string | undefined) {
  const [preview, setPreview] = useState<{ readonly body: string; readonly data?: WaitingPreview }>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (body === undefined) return undefined;
    let open = true;
    setPreview(undefined);
    apiCall<WaitingPreview>('POST', `/api/requests/${encodeURIComponent(requestId)}/waiting-preview`, JSON.parse(body)).then(
      (data) => open && setPreview({ body, data }),
      () => open && setPreview({ body }),
    );
    return () => {
      open = false;
    };
  }, [requestId, body, turn]);
  const current = body !== undefined && preview?.body === body ? preview : undefined;
  return { data: current?.data, failed: current !== undefined && current.data === undefined, retry: () => setTurn((value) => value + 1) };
}

function WaitSheet(props: SheetProps) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('wait', props);
  const people = useRead(readPeople);
  const [draft, setDraft] = useState<WaitingDraft>({ chosen: [], text: '', notify: true, note: '' });
  const [granted, setGranted] = useState<string>();
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();

  useEffect(() => form.current?.querySelector('input')?.focus(), []);

  const answer = waitingAnswer(draft);
  const told = answer.ok && answer.notify;
  const body = told ? JSON.stringify({ waiting_on: answer.waitingOn, notify: true }) : undefined;
  const preview = useWaitingPreview(card.requestId, body);
  const names = (ids: readonly string[]) => ids.map((person) => preview.data?.recipients.find((recipient) => recipient.person_id === person)?.display_name ?? 'ไม่ทราบชื่อ').join(', ');
  const needsGrant = preview.data?.needs_confidential_grant === true;
  // The grant is for the people it was given for: another choice asks again.
  const grantedNow = granted !== undefined && granted === body;
  const missing = tried && !answer.ok ? answer.missing : undefined;
  const pending = told && preview.data === undefined;
  const change = (next: Partial<WaitingDraft>) => setDraft((current) => ({ ...current, ...next }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (command.over || command.busy) return;
    setTried(true);
    if (!answer.ok || pending || (needsGrant && !grantedNow)) {
      // After the messages are drawn: to the first field that needs something.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] input')?.focus());
      return;
    }
    void command.send('enter_waiting', waitingPayload(answer, draft.note, needsGrant), () => `งาน ${card.number} รอผู้อื่นแล้ว${told ? ` และกำลังแจ้ง ${names((preview.data?.recipients ?? []).map((recipient) => recipient.person_id))}` : ''}`);
  };

  const kind = WAITING_KINDS.find((entry) => entry.kind === draft.kind);
  const picks = draft.kind === 'person' || draft.kind === 'team';
  const textError = missing === 'text';
  return (
    <Sheet title="รอผู้อื่น" card={card} busy={command.busy} onClose={onClose}>
      <form ref={form} className="gm-action-form" noValidate onSubmit={submit}>
        <fieldset className="gm-kinds" data-invalid={missing === 'kind' || undefined} disabled={command.busy}>
          <legend>รอใครอยู่</legend>
          {WAITING_KINDS.map((entry) => (
            <label key={entry.kind} className="gm-check">
              <input type="radio" name={`${id}-kind`} value={entry.kind} checked={draft.kind === entry.kind} aria-describedby={missing === 'kind' ? `${id}-kind-error` : undefined} onChange={() => change({ kind: entry.kind, chosen: [], text: '' })} />
              <span className="gm-check-box gm-check-box--radio" aria-hidden="true" />
              {entry.label}
            </label>
          ))}
          {missing === 'kind' && (
            <p id={`${id}-kind-error`} className="gm-error">
              เลือกว่ารอใครอยู่
            </p>
          )}
        </fieldset>

        {kind?.textLabel !== undefined && (
          <div className="gm-field">
            <label htmlFor={`${id}-text`}>{kind.textLabel}</label>
            <input id={`${id}-text`} className="gm-input" autoComplete="off" value={draft.text} readOnly={command.busy} aria-invalid={textError || undefined} aria-describedby={`${id}-text-error ${id}-text-hint`} onChange={(event) => change({ text: event.target.value })} />
            <p id={`${id}-text-error`} className="gm-error">
              {textError && `ระบุ${kind.textLabel}`}
            </p>
            <p id={`${id}-text-hint`} className="gm-action-hint">
              {draft.kind === 'team' ? 'เป็นชื่อเรียกเท่านั้น ไม่ได้ให้สิทธิ์ใครเห็นงานนี้' : 'ระบบไม่ส่งข้อความถึงคนนอกบริษัท'}
            </p>
          </div>
        )}

        {picks &&
          (people.failed ? (
            <ReadFailed onRetry={people.retry}>โหลดรายชื่อพนักงานไม่สำเร็จ</ReadFailed>
          ) : (
            <PersonPicker
              key={draft.kind}
              label={draft.kind === 'person' ? 'พนักงานที่รอ' : 'ผู้ติดต่อของทีม (ไม่บังคับ ไม่เกิน 3 คน)'}
              people={people.data?.people}
              complete={people.data?.complete !== false}
              chosen={draft.chosen}
              max={draft.kind === 'person' ? 1 : 3}
              error={missing === 'person' ? 'เลือกพนักงานที่รอ' : undefined}
              disabled={command.busy}
              onChange={(chosen: readonly PickerPerson[]) => change({ chosen })}
            />
          ))}

        {picks && draft.chosen.length > 0 && (
          <div className="gm-action-notify">
            <label className="gm-check">
              <input type="checkbox" checked={draft.notify} disabled={command.busy} onChange={(event) => change({ notify: event.target.checked })} />
              <span className="gm-check-box" aria-hidden="true" />
              แจ้งทาง Slack ว่ากำลังรอ
            </label>
            <div role="status">
              {pending && !preview.failed && 'กำลังตรวจว่าใครจะได้รับแจ้ง'}
              {preview.data !== undefined && (
                <>
                  <p>จะแจ้ง: {names(preview.data.recipients.map((recipient) => recipient.person_id))}</p>
                  {preview.data.new_related_person_ids.length > 0 && <p>จะเพิ่มเป็นผู้เกี่ยวข้อง อ่านรายละเอียดและคอมเมนต์งานนี้ได้: {names(preview.data.new_related_person_ids)}</p>}
                </>
              )}
              {!draft.notify && 'ไม่ส่งข้อความ และไม่เพิ่มใครเป็นผู้เกี่ยวข้อง'}
            </div>
            {preview.failed && <ReadFailed onRetry={preview.retry}>ตรวจรายชื่อผู้รับแจ้งไม่สำเร็จ โหลดอีกครั้งหรือปิดการแจ้งก่อนบันทึก</ReadFailed>}
            {needsGrant && preview.data !== undefined && (
              <div className="gm-notice gm-notice--danger" data-testid="grant">
                <p>
                  <Icon name="lock" /> งานลับ: คนต่อไปนี้ยังไม่มีสิทธิ์อ่าน
                </p>
                <label className="gm-check">
                  <input type="checkbox" checked={grantedNow} disabled={command.busy} aria-invalid={(tried && !grantedNow) || undefined} aria-describedby={`${id}-grant-error`} onChange={(event) => setGranted(event.target.checked ? body : undefined)} />
                  <span className="gm-check-box" aria-hidden="true" />
                  <span>ให้ {names(preview.data.new_grant_person_ids)} อ่านรายละเอียดงานลับนี้</span>
                </label>
                <p id={`${id}-grant-error`}>{tried && !grantedNow ? 'ยืนยันการให้สิทธิ์ก่อน หรือปิดการแจ้งด้านบน' : 'ถ้าไม่ต้องการให้สิทธิ์ ปิดการแจ้งด้านบน งานยังเปลี่ยนเป็นรอผู้อื่นได้'}</p>
              </div>
            )}
          </div>
        )}

        {draft.kind !== undefined && (
          <div className="gm-field">
            <label htmlFor={`${id}-note`}>หมายเหตุ (ไม่บังคับ)</label>
            <textarea id={`${id}-note`} className="gm-input" rows={2} value={draft.note} readOnly={command.busy} aria-describedby={`${id}-note-hint`} onChange={(event) => change({ note: event.target.value })} />
            <p id={`${id}-note-hint`} className="gm-action-hint">
              ผู้ขอและผู้เกี่ยวข้องเห็นหมายเหตุนี้{card.isConfidential && ' (งานลับ: ไม่ส่งไปกับข้อความ Slack หรืออีเมล)'}
            </p>
          </div>
        )}
        <NotSaved failure={command.failure} live={live} />
        <Buttons command={command} label="บันทึกว่ารอ" onClose={onClose} blocked={pending} />
      </form>
    </Sheet>
  );
}

const SHEETS = { complete: CompleteSheet, wait: WaitSheet, take_over: TakeOverSheet, assign: AssignSheet } as const satisfies Readonly<Record<SheetKind, (props: SheetProps) => ReactNode>>;

export function ActionSheet({ kind, ...props }: SheetProps & { readonly kind: SheetKind }) {
  const Shown = SHEETS[kind];
  return <Shown {...props} />;
}

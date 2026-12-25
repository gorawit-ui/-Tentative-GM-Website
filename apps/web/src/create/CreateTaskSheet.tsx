// U05 (A21, design v3 A6, D-TP-61) — “สร้างงาน GM” over the page the GM was on: a title, a category and whether it
// is confidential are enough; everything else is there and optional. It says who will see the job before it is
// created, and which Trello board its card goes to while cards are written there (Y02, D-TP-30).
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PRIORITIES, REPAIR_TOPIC, TOPICS, GM_CATEGORY_KEYS, priorityLabel, type GmCategory, type Priority, type TopicCode } from '@gm/domain';
import { postCommand } from '../api-client';
import { readGmBoards, readGmMembers, readPeople, readPlaces, type GmMember } from '../board/firestore-source';
import { gmCardOf, type GmCard } from '../board/gm-card';
import { PersonPicker } from '../board/PersonPicker';
import { RepairDetailsSheet } from '../board/RepairDetailsSheet';
import { CommandSender } from '../board/send-command';
import { ReadFailed, useRead } from '../board/sheet-parts';
import { categoryName } from '../components/Badges';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { AREA_LABELS } from '../labels';
import { SECRECY, SECRECY_LABELS, boardOf, emptyTask, hasWork, isSecret, needsGrant, relatedKey, taskErrors, taskFailure, taskPayload, topicGroups, whoSees, withCategory, withOwner, withTopic, type TaskDraft, type TaskField } from './task-draft';

const NO_PLACES: ReadonlyMap<string, string> = new Map();

interface Made {
  readonly card: GmCard;
  readonly owner: string;
}

export function CreateTaskSheet({ me, name, category, onClose }: { readonly me: string; readonly name: string; /** Of the page behind it, if it is about one. */ readonly category: GmCategory | undefined; readonly onClose: () => void }) {
  const [made, setMade] = useState<Made>();
  const [details, setDetails] = useState<'open' | 'saved'>();
  const [round, setRound] = useState(0);
  if (made === undefined) return <TaskForm key={round} me={me} name={name} category={category} onMade={setMade} onClose={onClose} />;
  if (details === 'open') {
    return <RepairDetailsSheet card={made.card} live={undefined} me={me} placeNames={NO_PLACES} onSaved={() => setDetails('saved')} onClose={() => setDetails(undefined)} />;
  }
  return (
    <TaskMade
      made={made}
      detailsSaved={details === 'saved'}
      onDetails={() => setDetails('open')}
      onAnother={() => {
        setMade(undefined);
        setDetails(undefined);
        setRound(round + 1);
      }}
      onClose={onClose}
    />
  );
}

function TaskMade({ made: { card, owner }, detailsSaved, onDetails, onAnother, onClose }: { readonly made: Made; readonly detailsSaved: boolean; readonly onDetails: () => void; readonly onAnother: () => void; readonly onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Sheet title={AREA_LABELS.gm_create} busy={false} onClose={onClose}>
      <div className="gm-action-form" data-testid="task-made">
        <div className="gm-task-made">
          <Icon name="circle-check" />
          <div>
            <h3 ref={heading} tabIndex={-1}>
              สร้างงาน {card.number} แล้ว
            </h3>
            <p>{card.title}</p>
            <p className="gm-action-hint">ผู้รับผิดชอบ: {owner}</p>
          </div>
        </div>
        {detailsSaved && <p role="status">บันทึกรายละเอียดช่างแล้ว</p>}
        {card.topic === REPAIR_TOPIC && !detailsSaved && (
          <button type="button" className="gm-btn gm-btn--secondary" onClick={onDetails}>
            <Icon name="repair" />
            ใส่รายละเอียดช่างต่อเลย
          </button>
        )}
        <div className="gm-action-buttons">
          <button type="button" className="gm-btn gm-btn--secondary" onClick={onAnother}>
            สร้างอีกงาน
          </button>
          <button type="button" className="gm-btn gm-btn--primary" onClick={onClose}>
            เสร็จ
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function TaskForm({ me, name, category, onMade, onClose }: { readonly me: string; readonly name: string; readonly category: GmCategory | undefined; readonly onMade: (made: Made) => void; readonly onClose: () => void }) {
  const [start] = useState(() => emptyTask(category));
  const [draft, setDraft] = useState(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof taskFailure>>();
  const [leaving, setLeaving] = useState(false);
  const [more, setMore] = useState(false);
  const [sender] = useState(() => new CommandSender(postCommand));
  const places = useRead(readPlaces);
  const members = useRead(readGmMembers);
  const boards = useRead(readGmBoards);
  const form = useRef<HTMLFormElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => (leaving ? question.current : form.current?.querySelector('input'))?.focus(), [leaving]);

  const errors = taskErrors(draft);
  const shown = (field: TaskField) => (tried ? errors[field] : undefined);
  const change = (next: Partial<TaskDraft>) => setDraft((now) => ({ ...now, ...next }));
  const others = (members.data ?? []).filter((member) => member.person_id !== me);
  const owner = draft.assigneeId === '' ? undefined : others.find((member) => member.person_id === draft.assigneeId);
  const second = others.find((member) => member.person_id === draft.handlerId);
  const away = [owner, second].filter((member): member is GmMember => member?.presence === 'on_leave').map((member) => member.display_name);
  const sees = whoSees(draft);
  const topics = topicGroups(draft.category);
  const board = boardOf(draft, boards.data ?? [], me);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (leaving) {
      onClose();
      return;
    }
    setTried(true);
    if (Object.keys(errors).length > 0) {
      if (errors.grant !== undefined) setMore(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] input')?.focus());
      return;
    }
    setBusy(true);
    setFailure(undefined);
    try {
      const { request_id: requestId, request_number: number, revision, assignee_label: ownerLabel } = await sender.send({ type: 'create_gm_task', payload: taskPayload(draft, board?.board_id) });
      const card = gmCardOf(requestId ?? '', { request_number: number, summary_title: draft.title.trim(), status: 'queued', revision, category: draft.category, ...(draft.topic === '' ? {} : { topic: draft.topic }) });
      onMade({ card, owner: `${ownerLabel ?? owner?.display_name ?? name}${second === undefined ? '' : ` → ${second.display_name}`}${draft.handlerId === me ? ' → ฉัน' : ''}` });
    } catch (error) {
      setFailure(taskFailure(error));
      setBusy(false);
    }
  };

  const field = (key: string, label: string, control: (shared: { readonly id: string; readonly className: string; readonly 'aria-describedby': string; readonly 'aria-invalid': true | undefined }) => ReactNode, error?: string, hint?: string) => (
    <div className="gm-field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      {control({ id: `${id}-${key}`, className: 'gm-input', 'aria-describedby': `${id}-${key}-error ${id}-${key}-hint`, 'aria-invalid': error === undefined ? undefined : true })}
      <p id={`${id}-${key}-error`} className="gm-error">
        {error}
      </p>
      <p id={`${id}-${key}-hint`} className="gm-action-hint">
        {hint}
      </p>
    </div>
  );
  const people = (skip: string) =>
    others
      .filter((member) => member.person_id !== skip)
      .map((member) => (
        <option key={member.person_id} value={member.person_id}>
          {`${member.display_name}${member.presence === 'on_leave' ? ' (ลา)' : ''}`}
        </option>
      ));

  return (
    <Sheet
      title={AREA_LABELS.gm_create}
      className="gm-task-sheet"
      busy={busy}
      onClose={onClose}
      mayClose={() => {
        if (!leaving && !hasWork(draft, start)) return true;
        setLeaving(!leaving);
        return false;
      }}
    >
      <form ref={form} className="gm-action-form" noValidate autoComplete="off" onSubmit={(event) => void submit(event)}>
        {leaving ? (
          <>
            <div className="gm-notice gm-notice--warning">
              <h3 ref={question} tabIndex={-1}>
                ทิ้งงานที่กรอกไว้?
              </h3>
              <p>งานนี้ยังไม่ถูกสร้าง ถ้าปิดตอนนี้ข้อมูลที่กรอกจะหาย</p>
            </div>
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setLeaving(false)}>
                กรอกต่อ
              </button>
              <button type="submit" className="gm-btn gm-btn--danger">
                ทิ้ง
              </button>
            </div>
          </>
        ) : (
          <>
            <fieldset className="gm-repair-fields" disabled={busy}>
              {field('title', 'ชื่องาน', (shared) => <input {...shared} required value={draft.title} onChange={(event) => change({ title: event.target.value })} />, shown('title'))}
              <div className="gm-task-pair">
                {field(
                  'category',
                  'หมวดงาน',
                  (shared) => (
                    <select {...shared} required value={draft.category} onChange={(event) => setDraft((now) => withCategory(now, event.target.value as GmCategory | ''))}>
                      <option value="">เลือกหมวด</option>
                      {GM_CATEGORY_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {categoryName(key)}
                        </option>
                      ))}
                    </select>
                  ),
                  shown('category'),
                )}
                {field(
                  'topic',
                  'หัวข้อ',
                  (shared) => (
                    <select {...shared} value={draft.topic} disabled={topics.length === 0} onChange={(event) => setDraft((now) => withTopic(now, event.target.value as TopicCode | ''))}>
                      <option value="">{topics.length === 0 ? 'หมวดนี้ไม่มีหัวข้อ' : 'ไม่ระบุ'}</option>
                      {topics.map((group) => (
                        <optgroup key={group.category} label={categoryName(group.category)}>
                          {group.topics.map((code) => (
                            <option key={code} value={code}>
                              {TOPICS[code].trelloName}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  ),
                  undefined,
                  draft.category === '' ? 'เลือกหัวข้อได้เลย ระบบเติมหมวดให้' : undefined,
                )}
              </div>
              <fieldset className="gm-kinds" data-invalid={shown('secrecy') !== undefined || undefined}>
                <legend>งานนี้ลับไหม</legend>
                {SECRECY.map((secrecy) => (
                  <label key={secrecy} className="gm-check">
                    <input type="radio" name={`${id}-secrecy`} checked={draft.secrecy === secrecy} aria-describedby={`${id}-secrecy-error`} onChange={() => change({ secrecy, grantedTo: undefined })} />
                    <span className="gm-check-box gm-check-box--radio" aria-hidden="true" />
                    {SECRECY_LABELS[secrecy]}
                  </label>
                ))}
                <p id={`${id}-secrecy-error`} className="gm-error">
                  {shown('secrecy')}
                </p>
              </fieldset>
              {draft.secrecy === 'other' && field('note', 'ทำไมต้องลับ', (shared) => <input {...shared} required value={draft.secretNote} onChange={(event) => change({ secretNote: event.target.value })} />, shown('secretNote'), 'เห็นเฉพาะทีม GM')}
              <p role="status" className={sees === undefined ? undefined : `gm-notice ${sees.open ? 'gm-notice--info' : 'gm-task-closed'}`} data-testid="who-sees">
                {sees !== undefined && (
                  <span>
                    <Icon name={isSecret(draft) ? 'lock' : 'users'} /> {sees.text}
                  </span>
                )}
              </p>
              <div className="gm-task-pair">
                {field('priority', 'Priority', (shared) => (
                  <select {...shared} value={draft.priority} onChange={(event) => change({ priority: event.target.value as Priority })}>
                    {PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>
                        {priorityLabel(priority)}
                      </option>
                    ))}
                  </select>
                ))}
                {field('place', 'สถานที่', (shared) => (
                  <select {...shared} value={draft.locationId} onChange={(event) => change({ locationId: event.target.value })}>
                    <option value="">ส่วนกลาง / ไม่ระบุ</option>
                    {(places.data ?? [])
                      .filter((place) => place.closed !== true)
                      .map((place) => (
                        <option key={place.id} value={place.id}>
                          {place.label}
                        </option>
                      ))}
                  </select>
                ))}
                {field('owner', 'ผู้รับผิดชอบ', (shared) => (
                  <select {...shared} value={draft.assigneeId} onChange={(event) => setDraft((now) => withOwner(now, event.target.value, me))}>
                    <option value="">{`${name} (ฉัน)`}</option>
                    {people(me)}
                  </select>
                ))}
                {field('second', 'ผู้รับงานต่อ (ไม่บังคับ)', (shared) => (
                  <select {...shared} value={draft.handlerId} onChange={(event) => change({ handlerId: event.target.value })}>
                    <option value="">ไม่มี</option>
                    {draft.assigneeId !== '' && <option value={me}>{`${name} (ฉัน)`}</option>}
                    {people(draft.assigneeId)}
                  </select>
                ))}
              </div>
              {(boards.data ?? []).length > 0 &&
                field(
                  'board',
                  'การ์ด Trello อยู่บอร์ด',
                  (shared) => (
                    <select {...shared} value={board?.board_id ?? ''} onChange={(event) => change({ boardId: event.target.value })}>
                      {board === undefined && <option value="">ยังไม่มีการ์ด (ไม่มีบอร์ดของผู้รับผิดชอบ)</option>}
                      {(boards.data ?? []).map((one) => (
                        <option key={one.board_id} value={one.board_id}>
                          {one.name}
                        </option>
                      ))}
                    </select>
                  ),
                  undefined,
                  board !== undefined && isSecret(draft) ? 'งานลับ: การ์ดแสดงแค่ “งานภายใน” กับเลขงาน ไม่มีชื่อเรื่องหรือรายละเอียด' : undefined,
                )}
              {(places.failed || members.failed || boards.failed) && (
                <ReadFailed
                  onRetry={() => {
                    if (places.failed) places.retry();
                    if (members.failed) members.retry();
                    if (boards.failed) boards.retry();
                  }}
                >
                  โหลดรายชื่อสถานที่ ทีม GM หรือบอร์ดไม่สำเร็จ สร้างงานได้โดยไม่เลือกช่องเหล่านี้
                </ReadFailed>
              )}
              {away.length > 0 && <p className="gm-notice gm-notice--warning">{away.join(', ')} ลาอยู่ ยังเลือกได้ ระบบจะแจ้งตามปกติ</p>}
              <details className="gm-tech-more" open={more} onToggle={(event) => setMore(event.currentTarget.open)}>
                <summary>เพิ่มเติม (รายละเอียด ผู้เกี่ยวข้อง)</summary>
                {more && (
                  <div className="gm-repair-fields">
                    {field('description', 'รายละเอียด', (shared) => <textarea {...shared} rows={3} value={draft.description} onChange={(event) => change({ description: event.target.value })} />, undefined, 'อ่านได้เฉพาะทีม GM และผู้เกี่ยวข้อง')}
                    <RelatedPeople draft={draft} busy={busy} error={shown('grant')} onChange={change} />
                  </div>
                )}
              </details>
            </fieldset>
            <div role="alert">
              {failure !== undefined && (
                <div className="gm-notice gm-notice--danger" data-testid="not-created">
                  <p>{failure.text}</p>
                </div>
              )}
            </div>
            <div className="gm-action-buttons">
              <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => (hasWork(draft, start) ? setLeaving(true) : onClose())}>
                ยกเลิก
              </button>
              <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={busy || undefined}>
                {busy ? 'กำลังสร้าง…' : failure?.retry === true ? 'ลองใหม่' : 'สร้างงาน'}
              </button>
            </div>
          </>
        )}
      </form>
    </Sheet>
  );
}

/** Read only when it is opened: most jobs name nobody else. */
function RelatedPeople({ draft, busy, error, onChange }: { readonly draft: TaskDraft; readonly busy: boolean; readonly error: string | undefined; readonly onChange: (next: Partial<TaskDraft>) => void }) {
  const people = useRead(readPeople);
  const id = useId();
  const key = relatedKey(draft);
  if (people.failed) return <ReadFailed onRetry={people.retry}>โหลดรายชื่อพนักงานไม่สำเร็จ</ReadFailed>;
  return (
    <>
      <PersonPicker label="ผู้เกี่ยวข้อง (ไม่เกิน 10 คน)" people={people.data?.people} complete={people.data?.complete !== false} chosen={draft.related} max={10} error={undefined} disabled={busy} onChange={(related) => onChange({ related })} />
      {draft.related.length > 0 && !isSecret(draft) && <p className="gm-action-hint">คนที่เลือกอ่านรายละเอียดและคอมเมนต์งานนี้ได้ และระบบจะแจ้งเขา</p>}
      {needsGrant(draft) && (
        <div className="gm-notice gm-notice--danger" data-testid="grant">
          <label className="gm-check">
            <input type="checkbox" checked={draft.grantedTo === key} aria-invalid={error !== undefined || undefined} aria-describedby={`${id}-grant`} onChange={(event) => onChange({ grantedTo: event.target.checked ? key : undefined })} />
            <span className="gm-check-box" aria-hidden="true" />
            <span>ให้ {draft.related.map((person) => person.name).join(', ')} อ่านรายละเอียดงานลับนี้</span>
          </label>
          <p id={`${id}-grant`}>{error ?? 'ถ้าไม่ต้องการให้สิทธิ์ เอาชื่อออกจากช่องผู้เกี่ยวข้อง'}</p>
        </div>
      )}
    </>
  );
}

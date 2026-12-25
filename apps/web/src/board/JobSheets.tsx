// U06 (FU-61, FU-70, FU-71) — the sheets that open only from a job's own page: one text and a button (cancel, open
// again, hold with a reason, “ประสานงานแล้ว”), and the topic with the priority.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { PRIORITIES, TOPICS, priorityLabel, type Priority, type TopicCode } from '@gm/domain';
import type { SheetKind } from './actions';
import type { GmCard } from './gm-card';
import { Buttons, NotSaved, Sheet, useSheetCommand, type SheetProps } from './sheet-parts';

interface TextQuestion {
  readonly title: string;
  readonly type: string;
  readonly field: 'reason' | 'note';
  readonly label: string;
  /** Absent = it may stay empty. */
  readonly missing?: string;
  readonly hint: string;
  readonly submit: string;
  readonly danger?: boolean;
  readonly done: (card: GmCard) => string;
}

const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];
const GM_ONLY = 'เห็นเฉพาะทีม GM';
const QUESTIONS = {
  cancel: {
    title: 'ยกเลิกงาน',
    type: 'cancel_request',
    field: 'reason',
    label: 'เหตุผลที่ยกเลิก',
    missing: 'ระบุเหตุผลที่ยกเลิก',
    hint: 'ทุกคนที่เปิดรายละเอียดงานนี้ได้ จะเห็นเหตุผล ถ้ายกเลิกผิด เปิดงานกลับได้',
    submit: 'ยืนยันยกเลิกงาน',
    danger: true,
    done: (card) => `ยกเลิกงาน ${card.number} แล้ว`,
  },
  reopen: {
    title: 'เปิดงานกลับ',
    type: 'reopen_request',
    field: 'reason',
    label: 'เหตุผลที่เปิดกลับ',
    missing: 'ระบุเหตุผลที่เปิดกลับ',
    hint: 'ทุกคนที่เปิดรายละเอียดงานนี้ได้ จะเห็นเหตุผล',
    submit: 'เปิดงานกลับ',
    done: (card) => `เปิดงาน ${card.number} กลับแล้ว`,
  },
  hold_reason: {
    title: 'พักงาน',
    type: 'hold_request',
    field: 'reason',
    label: 'เหตุผลที่พัก (ไม่บังคับ)',
    hint: `${GM_ONLY} ระหว่างพัก SLA หยุดนับ`,
    submit: 'พักงาน',
    done: (card) => `พักงาน ${card.number} แล้ว`,
  },
  coordinate: {
    title: 'ประสานงานแล้ว',
    type: 'coordinate_request',
    field: 'note',
    label: 'ประสานกับใคร หรือตกลงอะไรไว้',
    missing: 'ระบุว่าประสานกับใคร หรือตกลงอะไรไว้',
    hint: `${GM_ONLY} สถานะงานไม่เปลี่ยน`,
    submit: 'บันทึกว่าประสานงานแล้ว',
    done: (card) => `งาน ${card.number} บันทึกว่าประสานงานแล้ว`,
  },
} as const satisfies Partial<Record<SheetKind, TextQuestion>>;

function TextSheet({ kind, ...props }: SheetProps & { readonly kind: keyof typeof QUESTIONS }) {
  const { card, live, onClose } = props;
  const asked: TextQuestion = QUESTIONS[kind];
  const command = useSheetCommand(kind, props);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useEffect(() => field.current?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (command.over) return;
    const said = text.trim();
    if (said === '' && asked.missing !== undefined) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    void command.send(asked.type, said === '' ? {} : { [asked.field]: said }, () => asked.done(card));
  };
  return (
    <Sheet title={asked.title} card={card} busy={command.busy} onClose={onClose}>
      <form className="gm-action-form" noValidate onSubmit={submit}>
        {kind === 'reopen' && <p>{card.status === 'cancelled' ? 'งานกลับไปรอรับงาน' : 'งานกลับไปกำลังดำเนินการ กับผู้รับผิดชอบคนเดิม'}</p>}
        <div className="gm-field">
          <label htmlFor={id}>{asked.label}</label>
          <textarea
            ref={field}
            id={id}
            className="gm-input"
            rows={3}
            value={text}
            readOnly={command.busy}
            required={asked.missing !== undefined}
            aria-invalid={missing || undefined}
            aria-describedby={`${id}-error ${id}-hint`}
            onChange={(event) => {
              setText(event.target.value);
              setMissing(false);
            }}
          />
          <p id={`${id}-error`} className="gm-error">
            {missing && asked.missing}
          </p>
          <p id={`${id}-hint`} className="gm-action-hint">
            {asked.hint}
          </p>
        </div>
        <NotSaved failure={command.failure} live={live} />
        <Buttons command={command} label={asked.submit} onClose={onClose} danger={asked.danger === true} {...(kind === 'cancel' ? { dismiss: 'ไม่ยกเลิกงาน' } : {})} />
      </form>
    </Sheet>
  );
}

const topicName = (topic: string | undefined) => (topic === undefined || topic === '' ? 'ไม่ระบุหัวข้อ' : (TOPICS[topic as TopicCode]?.trelloName ?? topic));

function LabelsSheet(props: SheetProps) {
  const { card, live, onClose } = props;
  const command = useSheetCommand('labels', props);
  const [topic, setTopic] = useState<TopicCode | ''>(card.topic ?? '');
  const [priority, setPriority] = useState<Priority>(card.priority);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useEffect(() => form.current?.querySelector('select')?.focus(), []);
  const now = live ?? card;
  const unchanged = topic === (now.topic ?? '') && priority === now.priority;
  const topics = TOPIC_CODES.filter((code) => TOPICS[code].category === card.category);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (command.over) return;
    setTried(true);
    if (unchanged) return;
    void command.send('set_request_labels', { ...(topic === '' ? {} : { topic }), priority, ...(reason.trim() === '' ? {} : { reason: reason.trim() }) }, () => `งาน ${card.number}: ${topicName(topic)} · ${priorityLabel(priority)}`);
  };
  return (
    <Sheet title="เปลี่ยนหัวข้อ / Priority" card={card} busy={command.busy} onClose={onClose}>
      <form ref={form} className="gm-action-form" noValidate onSubmit={submit}>
        <div className="gm-field">
          <label htmlFor={`${id}-topic`}>หัวข้อ</label>
          <select id={`${id}-topic`} className="gm-input" value={topic} disabled={command.busy || topics.length === 0} onChange={(event) => setTopic(event.target.value as TopicCode | '')}>
            <option value="">{topics.length === 0 ? 'หมวดนี้ไม่มีหัวข้อ' : 'ไม่ระบุ'}</option>
            {topics.map((code) => (
              <option key={code} value={code}>
                {TOPICS[code].trelloName}
              </option>
            ))}
          </select>
        </div>
        <div className="gm-field">
          <label htmlFor={`${id}-priority`}>Priority</label>
          <select id={`${id}-priority`} className="gm-input" value={priority} disabled={command.busy} aria-describedby={`${id}-hint`} onChange={(event) => setPriority(event.target.value as Priority)}>
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {priorityLabel(value)}
              </option>
            ))}
          </select>
          <p id={`${id}-hint`} className="gm-action-hint">
            กำหนด SLA คำนวณใหม่ตาม Priority โดยไม่ลบเวลาที่ผ่านไปแล้ว
          </p>
        </div>
        <div className="gm-field">
          <label htmlFor={`${id}-reason`}>เหตุผล (ไม่บังคับ)</label>
          <textarea id={`${id}-reason`} className="gm-input" rows={2} value={reason} readOnly={command.busy} aria-describedby={`${id}-reason-hint`} onChange={(event) => setReason(event.target.value)} />
          <p id={`${id}-reason-hint`} className="gm-action-hint">
            {GM_ONLY}
          </p>
        </div>
        <p role="status">{tried && unchanged && !command.busy ? 'หัวข้อและ Priority เหมือนเดิมอยู่แล้ว' : ''}</p>
        <NotSaved failure={command.failure} live={live} />
        {command.failure?.conflict === true && live !== undefined && (
          <p>
            ตอนนี้: {topicName(live.topic)} · {priorityLabel(live.priority)}
          </p>
        )}
        <Buttons command={command} label="บันทึก" onClose={onClose} />
      </form>
    </Sheet>
  );
}

const textSheet = (kind: keyof typeof QUESTIONS) =>
  function QuestionSheet(props: SheetProps) {
    return <TextSheet {...props} kind={kind} />;
  };

export const JOB_SHEETS = { cancel: textSheet('cancel'), reopen: textSheet('reopen'), hold_reason: textSheet('hold_reason'), coordinate: textSheet('coordinate'), labels: LabelsSheet };

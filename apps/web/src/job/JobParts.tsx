// U06 (UI-07, design v3 A4) — the parts of a job's page that a GM, the requester and related people share.
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { JobDetailView, JobEventView, JobNoticeView, JobWaitView } from '@gm/contracts';
import { MAX_COMMENT_CHARS, type Priority } from '@gm/domain';
import { formatBusinessDuration, formatThaiDateTime, businessDuration, type CalendarSnapshot, type Instant } from '@gm/time';
import { postCommand } from '../api-client';
import { failureOf } from '../board/actions';
import { CommandSender, type CommandToSend } from '../board/send-command';
import { CategoryName, ConfidentialBadge, PriorityBadge, StatusBadge, TopicBadge } from '../components/Badges';
import { Icon } from '../components/Icon';
import { eventWords } from './job-events';

/** Back to where the person came from, kept as it was; opened by its own address: to `fallback`. */
export function BackLink({ fallback }: { readonly fallback: string }) {
  const navigate = useNavigate();
  return (
    <Link
      to={fallback}
      className="gm-text-link"
      onClick={(event) => {
        const { idx } = (window.history.state ?? {}) as { readonly idx?: number };
        if (event.metaKey || event.ctrlKey || event.shiftKey || idx === undefined || idx === 0) return;
        event.preventDefault();
        void navigate(-1);
      }}
    >
      <Icon name="back" />
      กลับ
    </Link>
  );
}

function CopyNumber({ number }: { readonly number: string }) {
  const [said, setSaid] = useState('');
  const copy = () => {
    navigator.clipboard.writeText(number).then(
      () => setSaid('คัดลอกแล้ว'),
      () => setSaid('คัดลอกไม่ได้ เลือกเลขงานเองแทน'),
    );
  };
  return (
    <span className="gm-page-number">
      <strong>{number}</strong>
      <button type="button" className="gm-text-button" onClick={copy}>
        คัดลอกเลขงาน
      </button>
      <span role="status">{said}</span>
    </span>
  );
}

/** One heading for the whole life of the page, so the focus stays on it while the job loads. */
export function JobHead({ title, job, fallback }: { readonly title: string; readonly job?: Pick<JobDetailView, 'request_number' | 'category' | 'topic' | 'status'> & { readonly priority?: Priority; readonly is_confidential?: boolean } | undefined; readonly fallback: string }) {
  return (
    <div className="gm-job-page-head">
      <BackLink fallback={fallback} />
      <h1 tabIndex={-1}>{title}</h1>
      {job !== undefined && (
        <>
          <CopyNumber number={job.request_number} />
          <div className="gm-job-page-badges" data-testid="job-badges">
            <StatusBadge status={job.status} />
            {job.priority !== undefined && <PriorityBadge priority={job.priority} />}
            <CategoryName category={job.category} />
            {job.topic !== undefined && <TopicBadge topic={job.topic} />}
            {job.is_confidential === true && <ConfidentialBadge />}
          </div>
        </>
      )}
    </div>
  );
}

export function Section({ title, tone, id, children }: { readonly title: string; readonly tone?: 'ask'; readonly id?: string; readonly children: ReactNode }) {
  const headingId = useId();
  return (
    <section className="gm-card gm-job-section" aria-labelledby={headingId} data-tone={tone} data-testid={id}>
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  );
}

export function Facts({ facts }: { readonly facts: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="gm-job-facts">
      {facts
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function DetailsSection({ view, owner }: { readonly view: JobDetailView; readonly owner: ReactNode }) {
  return (
    <Section title="รายละเอียดงาน" id="job-details">
      {view.description !== undefined && <p className="gm-job-text">{view.description}</p>}
      <Facts
        facts={[
          ['สถานที่', view.place ?? 'ส่วนกลาง'],
          ['ผู้รับผิดชอบ', owner],
          ['ผู้ขอ', view.requester],
          ['เปิดโดย', view.created_by],
          ['เปิดเมื่อ', formatThaiDateTime(view.created_at)],
          ['เสร็จเมื่อ', view.completed_at === undefined ? undefined : formatThaiDateTime(view.completed_at)],
          ['ปิดเมื่อ', view.closed_at === undefined ? undefined : formatThaiDateTime(view.closed_at)],
          ['ปิดอัตโนมัติ', view.closed_at !== undefined || view.auto_close_due_at === undefined ? undefined : `${formatThaiDateTime(view.auto_close_due_at)} ถ้าผู้ขอไม่ตอบ`],
          ['ยกเลิกเมื่อ', view.cancelled_at === undefined ? undefined : formatThaiDateTime(view.cancelled_at)],
          ['ประสานงานแล้ว', view.gm?.coordinated_at === undefined ? undefined : formatThaiDateTime(view.gm.coordinated_at)],
        ]}
      />
    </Section>
  );
}

const NOTICE_WORDS: Readonly<Record<JobNoticeView['state'], string>> = {
  sending: 'กำลังส่ง',
  sent: 'ส่งแล้ว',
  failed: 'ส่งไม่สำเร็จ ติดต่อเองแทน',
  unknown: 'ไม่ทราบผล ตรวจกับผู้รับก่อนส่งซ้ำ',
  not_sent: 'ไม่ได้ส่ง เพราะงานเปลี่ยนไปก่อน',
};

function Wait({ wait, now, calendar }: { readonly wait: JobWaitView; readonly now: Instant; readonly calendar: CalendarSnapshot | undefined }) {
  const until = wait.ended_at ?? now;
  const lasted = calendar === undefined || until <= wait.started_at ? undefined : formatBusinessDuration(businessDuration(wait.started_at, until, calendar), 'waiting');
  return (
    <li data-testid="job-wait" data-open={wait.ended_at === undefined || undefined}>
      <strong>
        {wait.ended_at === undefined ? 'รอ' : 'เคยรอ'} {wait.waiting_on}
      </strong>
      <span className="gm-job-when">
        {formatThaiDateTime(wait.started_at)}
        {wait.ended_at !== undefined && ` ถึง ${formatThaiDateTime(wait.ended_at)}`}
        {lasted !== undefined && ` · ${lasted}`}
      </span>
      {wait.note !== undefined && <p className="gm-job-quote">{wait.note}</p>}
      {wait.responded_at !== undefined && (
        <p>
          {wait.responded_by ?? 'ฝ่ายที่รอ'} ตอบว่าเรียบร้อยแล้ว · {formatThaiDateTime(wait.responded_at)}
        </p>
      )}
      {wait.response_note !== undefined && <p className="gm-job-quote">{wait.response_note}</p>}
      {wait.notices !== undefined && (
        <ul className="gm-job-notices" aria-label="ผลการแจ้งทาง Slack">
          {wait.notices.map((notice, index) => (
            <li key={index} data-state={notice.state}>
              <Icon name={notice.state === 'sent' ? 'circle-check' : notice.state === 'sending' ? 'clock' : 'circle-alert'} />
              <span>
                {notice.reminder === true ? 'เตือน' : 'แจ้ง'} {notice.to}: {NOTICE_WORDS[notice.state]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function WaitsSection({ view, now, calendar }: { readonly view: JobDetailView; readonly now: Instant; readonly calendar?: CalendarSnapshot | undefined }) {
  if (view.waits.length === 0) return null;
  return (
    <Section title="ช่วงที่รอผู้อื่น" id="job-waits">
      <ul className="gm-job-list">
        {view.waits.map((wait) => (
          <Wait key={wait.interval_id} wait={wait} now={now} calendar={calendar} />
        ))}
      </ul>
    </Section>
  );
}

export function RelatedSection({ view }: { readonly view: JobDetailView }) {
  return (
    <Section title="ผู้เกี่ยวข้อง" id="job-related">
      {view.related.length === 0 ? (
        <p className="gm-job-when">ไม่มีผู้เกี่ยวข้อง</p>
      ) : (
        <ul className="gm-job-list">
          {view.related.map(({ name, can_read }, index) => (
            <li key={index}>
              {name}
              {can_read !== undefined && <span className={can_read ? 'gm-job-when' : 'gm-job-waiting'}>{can_read ? 'อ่านรายละเอียดได้' : 'รอ GM ยืนยันก่อนอ่านรายละเอียดได้'}</span>}
            </li>
          ))}
        </ul>
      )}
      {view.related.length > 0 && <p className="gm-job-when">อ่านและคอมเมนต์ได้ แต่ไม่ใช่ผู้รับผิดชอบ</p>}
    </Section>
  );
}

function Event({ event }: { readonly event: JobEventView }) {
  return (
    <li data-testid="job-event" data-kind={event.kind}>
      <span className="gm-job-when">{formatThaiDateTime(event.at)}</span>
      <span>
        <strong>{event.by ?? (event.from_trello === true ? 'สมาชิกบน Trello' : 'ระบบ')}</strong> {eventWords(event)}
        {event.from_trello === true && ' (จาก Trello)'}
      </span>
      {event.text !== undefined && <p className="gm-job-quote">{event.text}</p>}
      {event.gm_text !== undefined && <p className="gm-job-quote">{event.gm_text}</p>}
      {(event.gm_only === true || event.gm_text !== undefined) && <span className="gm-job-when">{event.gm_only === true ? 'เห็นเฉพาะทีม GM' : 'ข้อความนี้เห็นเฉพาะทีม GM'}</span>}
    </li>
  );
}

export function HistorySection({ view, all, busy, onAll }: { readonly view: JobDetailView; readonly all: boolean; readonly busy: boolean; readonly onAll: () => void }) {
  return (
    <Section title="ประวัติงาน" id="job-history">
      <ol className="gm-job-list gm-job-events">
        {view.events.map((event) => (
          <Event key={event.id} event={event} />
        ))}
      </ol>
      {view.more &&
        (all ? (
          <p className="gm-job-when">แสดงได้ไม่เกิน 200 รายการล่าสุดของแต่ละส่วน</p>
        ) : (
          <button type="button" className="gm-btn gm-btn--secondary" aria-disabled={busy || undefined} onClick={onAll}>
            {busy ? 'กำลังโหลด…' : 'โหลดประวัติและคอมเมนต์เก่ากว่านี้'}
          </button>
        ))}
    </Section>
  );
}

/** A command sent from the page itself: what was typed stays until it is saved. */
export function usePageCommand(number: string, onSaved: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [sender] = useState(() => new CommandSender(postCommand));
  const send = async (command: CommandToSend): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setProblem(undefined);
    try {
      await sender.send(command);
      onSaved();
      return true;
    } catch (error) {
      const failure = failureOf(error, { number });
      setProblem(failure.text);
      // Someone was first: show what is true now.
      if (failure.conflict) onSaved();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, send };
}

export function CommentsSection({ view, onSaved }: { readonly view: JobDetailView; readonly onSaved: () => void }) {
  const command = usePageCommand(view.request_number, onSaved);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [said, setSaid] = useState('');
  const id = useId();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (command.busy) return;
    const comment = text.trim();
    const wrong = comment === '' ? 'พิมพ์คอมเมนต์ก่อนส่ง' : [...comment].length > MAX_COMMENT_CHARS ? `ยาวเกิน ${MAX_COMMENT_CHARS} ตัวอักษร` : undefined;
    setError(wrong);
    setSaid('');
    if (wrong !== undefined) {
      document.getElementById(id)?.focus();
      return;
    }
    if (await command.send({ type: 'add_comment', payload: { request_id: view.request_id, text: comment } })) {
      setText('');
      setSaid('ส่งคอมเมนต์แล้ว');
    }
  };
  return (
    <Section title="คอมเมนต์" id="job-comments">
      <form className="gm-action-form" noValidate onSubmit={(event) => void submit(event)}>
        <div className="gm-field">
          <label htmlFor={id}>เขียนคอมเมนต์</label>
          <textarea
            id={id}
            className="gm-input"
            rows={2}
            value={text}
            readOnly={command.busy}
            aria-invalid={error !== undefined || undefined}
            aria-describedby={`${id}-error ${id}-hint`}
            onChange={(event) => {
              setText(event.target.value);
              setError(undefined);
              setSaid('');
            }}
          />
          <p id={`${id}-error`} className="gm-error">
            {error}
          </p>
          <p id={`${id}-hint`} className="gm-action-hint">
            ทีม GM ผู้ขอ และผู้เกี่ยวข้องที่อ่านงานนี้ได้ จะเห็นคอมเมนต์ แก้หรือลบภายหลังไม่ได้
          </p>
        </div>
        <Problem text={command.problem} />
        <div className="gm-job-send">
          <button type="submit" className="gm-btn gm-btn--secondary" aria-disabled={command.busy || undefined}>
            {command.busy ? 'กำลังส่ง…' : 'ส่งคอมเมนต์'}
          </button>
          <span role="status">{said}</span>
        </div>
      </form>
      {view.comments.length === 0 ? (
        <p className="gm-job-when">ยังไม่มีคอมเมนต์</p>
      ) : (
        <ul className="gm-job-list">
          {view.comments.map((comment) => (
            <li key={comment.id} data-testid="job-comment">
              <span>
                <strong>{comment.by}</strong>
                {comment.from_gm && <span className="gm-job-when"> · ทีม GM</span>}
              </span>
              <span className="gm-job-when">{formatThaiDateTime(comment.at)}</span>
              <p className="gm-job-text">{comment.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function Problem({ text }: { readonly text: string | undefined }) {
  return (
    <div role="alert">
      {text !== undefined && (
        <div className="gm-notice gm-notice--danger" data-testid="not-saved">
          <p>{text}</p>
        </div>
      )}
    </div>
  );
}

/** The waited party's answer (A2.1): GM still decides what comes next. */
export function AnswerPanel({ view, onSaved }: { readonly view: JobDetailView; readonly onSaved: () => void }) {
  const command = usePageCommand(view.request_number, onSaved);
  const [note, setNote] = useState('');
  const id = useId();
  const interval = view.answer_interval_id;
  if (interval === undefined) return null;
  const asked = view.waits.find((wait) => wait.interval_id === interval)?.note;
  return (
    <Section title="ทีม GM กำลังรอคุณ" tone="ask" id="job-answer">
      {asked !== undefined && <p className="gm-job-quote">{asked}</p>}
      <form
        className="gm-action-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void command.send({ type: 'respond_waiting_party', payload: { request_id: view.request_id, waiting_interval_id: interval, ...(note.trim() === '' ? {} : { note: note.trim() }) } });
        }}
      >
        <div className="gm-field">
          <label htmlFor={id}>ข้อความถึง GM (ไม่บังคับ)</label>
          <textarea id={id} className="gm-input" rows={2} value={note} readOnly={command.busy} aria-describedby={`${id}-hint`} onChange={(event) => setNote(event.target.value)} />
          <p id={`${id}-hint`} className="gm-action-hint">
            ผู้ขอและผู้เกี่ยวข้องที่อ่านงานนี้ได้ จะเห็นข้อความด้วย
          </p>
        </div>
        <Problem text={command.problem} />
        <button type="submit" className="gm-btn gm-btn--primary" aria-disabled={command.busy || undefined}>
          {command.busy ? 'กำลังบันทึก…' : 'ฝั่งฉันเรียบร้อยแล้ว'}
        </button>
      </form>
    </Section>
  );
}

/** The requester says whether the work is good; silence closes it by itself. */
export function ConfirmPanel({ view, onSaved }: { readonly view: JobDetailView; readonly onSaved: () => void }) {
  const command = usePageCommand(view.request_number, onSaved);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const id = useId();
  const field = `${id}-reason`;
  useEffect(() => {
    if (asking) document.getElementById(field)?.focus();
  }, [asking, field]);
  const cycle = view.confirm_cycle_id;
  if (cycle === undefined) return null;
  const about = { request_id: view.request_id, expected_revision: view.revision, completion_cycle_id: cycle };
  const result = view.events.find((event) => event.kind === 'completed')?.text;
  return (
    <Section title="งานนี้เรียบร้อยไหม" tone="ask" id="job-confirm">
      {result !== undefined && (
        <div>
          <p>ทีม GM แจ้งว่าทำเสร็จแล้ว</p>
          <p className="gm-job-quote">{result}</p>
        </div>
      )}
      {view.auto_close_due_at !== undefined && <p className="gm-job-when">ถ้าไม่ตอบ งานปิดเอง {formatThaiDateTime(view.auto_close_due_at)}</p>}
      {asking && (
        <div className="gm-field">
          <label htmlFor={field}>ยังมีอะไรไม่เรียบร้อย</label>
          <textarea
            id={field}
            className="gm-input"
            rows={3}
            value={reason}
            readOnly={command.busy}
            required
            aria-invalid={missing || undefined}
            aria-describedby={`${id}-error`}
            onChange={(event) => {
              setReason(event.target.value);
              setMissing(false);
            }}
          />
          <p id={`${id}-error`} className="gm-error">
            {missing && 'บอกว่ายังมีอะไรไม่เรียบร้อย'}
          </p>
        </div>
      )}
      <Problem text={command.problem} />
      <div className="gm-action-buttons">
        <button
          type="button"
          className="gm-btn gm-btn--secondary"
          aria-disabled={command.busy || undefined}
          onClick={() => {
            if (command.busy) return;
            if (!asking) setAsking(true);
            else if (reason.trim() === '') {
              setMissing(true);
              document.getElementById(field)?.focus();
            } else void command.send({ type: 'report_not_resolved', payload: { ...about, reason: reason.trim() } });
          }}
        >
          {asking ? 'ส่งว่ายังไม่เรียบร้อย' : 'ยังไม่เรียบร้อย'}
        </button>
        {asking ? (
          <button type="button" className="gm-btn gm-btn--secondary" disabled={command.busy} onClick={() => setAsking(false)}>
            ย้อนกลับ
          </button>
        ) : (
          <button type="button" className="gm-btn gm-btn--primary" aria-disabled={command.busy || undefined} onClick={() => void command.send({ type: 'confirm_completion', payload: about })}>
            {command.busy ? 'กำลังบันทึก…' : 'ยืนยันว่าเรียบร้อย'}
          </button>
        )}
      </div>
    </Section>
  );
}

// U06 (UI-07, design v3 A4, D-TP-62) — the page of one job. A GM: live from the board's own summary, every command of
// the job, and what the API answers for a GM. The requester and related people: what the API answers for them, with
// their answer, their confirmation and comments. Everyone else: the summary, when the job has one. A job that is not
// there and a job that may not be seen look the same. Nothing is said to be done before the API says so.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { REPAIR_TOPIC, repairTypeLabel, TOPICS } from '@gm/domain';
import type { JobDetailView, JobPageView } from '@gm/contracts';
import { formatThaiDateTime } from '@gm/time';
import { ActionSheet } from '../board/ActionSheets';
import { pageActions } from '../board/actions';
import { listenToJob, readRepairDetails } from '../board/firestore-source';
import { cardSignals, cardSla, jobAge, slaDetail, type GmCard } from '../board/gm-card';
import { Owners } from '../board/JobCard';
import { ReadFailed, useRead } from '../board/sheet-parts';
import { useBoardNames } from '../board/use-board';
import { useCardCommands } from '../board/use-commands';
import { SlaBadge } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { telHref } from '../components/phone';
import { Toast } from '../components/Toast';
import { AREA_LABELS } from '../labels';
import { TechnicianContact } from '../maintenance/TechnicianContact';
import { readTechnician } from '../maintenance/technician-source';
import { BOARD_PATH, HOME_PATH } from '../routes';
import { useSession } from '../session-context';
import { AnswerPanel, BackLink, CommentsSection, ConfirmPanel, DetailsSection, Facts, HistorySection, JobHead, RelatedSection, Section, WaitsSection } from './JobParts';
import { useJobPage, type JobPageData } from './job-source';
import { TrelloSection } from './TrelloSection';

const TICK_MS = 60_000;
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The same words whether there is no such job or it is not for this person. */
function NoJob({ fallback }: { readonly fallback: string }) {
  useEffect(() => {
    // The page may have shown the job until now: the focus goes to what replaced it.
    if (document.activeElement === null || document.activeElement === document.body) document.querySelector<HTMLElement>('main h1')?.focus();
  }, []);
  return (
    <PageState scene="no-access" title="เปิดงานนี้ไม่ได้" headingLevel={1} action={<BackLink fallback={fallback} />}>
      <p>ไม่พบงานนี้ หรือบัญชีนี้ไม่มีสิทธิ์ดู</p>
    </PageState>
  );
}

function Loading({ page }: { readonly page: JobPageData }) {
  if (page.failed) return <ReadFailed onRetry={page.reload}>โหลดรายละเอียดงานไม่สำเร็จ</ReadFailed>;
  return (
    <div className="gm-board-loading" role="status">
      <span className="gm-skeleton" aria-hidden="true" />
      <span className="gm-skeleton" aria-hidden="true" />
      <span className="gm-sr-only">กำลังโหลดรายละเอียดงาน</span>
    </div>
  );
}

const Stale = ({ page }: { readonly page: JobPageData }) => (page.failed && page.view !== undefined ? <ReadFailed onRetry={page.reload}>โหลดข้อมูลล่าสุดไม่สำเร็จ ข้อมูลที่เห็นอาจไม่ใช่ล่าสุด</ReadFailed> : null);

/** M05/M06 on the job's page (FU-75): also after the job ended, when its sheet no longer opens. GM only by the Rules. */
function RepairSection({ card }: { readonly card: GmCard }) {
  const { requestId, revision } = card;
  const read = useRead(
    useCallback(async () => {
      // Asked for again when the job changes.
      void revision;
      const { details } = await readRepairDetails(requestId);
      return { details, technician: details.technicianId === undefined ? undefined : await readTechnician(details.technicianId) };
    }, [requestId, revision]),
  );
  const { details, technician } = read.data ?? {};
  const href = telHref(details?.technicianPhone);
  return (
    <Section title="รายละเอียดช่าง" id="job-repair">
      {read.failed && <ReadFailed onRetry={read.retry}>โหลดรายละเอียดช่างไม่สำเร็จ</ReadFailed>}
      {details === undefined ? (
        !read.failed && <p role="status">กำลังโหลดรายละเอียดช่าง</p>
      ) : Object.keys(details).length === 0 ? (
        <p className="gm-job-when">ยังไม่มีรายละเอียดช่าง</p>
      ) : (
        <>
          <Facts
            facts={[
              ['ประเภทงานซ่อม', repairTypeLabel(details)],
              ['อาการ', details.symptom],
              ['จุดที่เสีย', details.spot],
              ['ช่าง', technician?.name ?? details.technicianName ?? (details.technicianId === undefined ? undefined : 'ช่างที่ลบออกจากทะเบียนแล้ว')],
              ['เบอร์ช่าง', technician !== undefined || href !== undefined ? undefined : details.technicianPhone],
            ]}
          />
          {technician !== undefined && <TechnicianContact technician={technician} />}
          {technician === undefined && href !== undefined && (
            <a className="gm-btn gm-btn--secondary gm-tech-call" href={href}>
              <Icon name="phone" />
              โทร {details.technicianPhone}
            </a>
          )}
        </>
      )}
    </Section>
  );
}

function SlaSection({ card, view, now, age }: { readonly card: GmCard; readonly view: JobDetailView; readonly now: number; readonly age: string | undefined }) {
  const detail = slaDetail(card, now);
  const holds = view.gm?.holds ?? [];
  return (
    <Section title="SLA ของงาน" id="job-sla">
      <div className="gm-job-sla">
        <SlaBadge state={cardSla(card, now)} />
        {detail !== undefined && <span>{detail}</span>}
      </div>
      <Facts facts={[['อายุงาน', age]]} />
      <p className="gm-job-when">อายุงานนับตั้งแต่เปิด รวมช่วงรอและช่วงพัก</p>
      {holds.length > 0 && (
        <ul className="gm-job-list" aria-label="ช่วงที่พักงาน">
          {holds.map((hold) => (
            <li key={hold.interval_id} data-testid="job-hold">
              พักโดย {hold.by}
              <span className="gm-job-when">
                {formatThaiDateTime(hold.started_at)} {hold.ended_at === undefined ? 'ถึงตอนนี้' : `ถึง ${formatThaiDateTime(hold.ended_at)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Columns({ children, side }: { readonly children: ReactNode; readonly side: ReactNode }) {
  return (
    <div className="gm-job-columns">
      <div className="gm-job-column">{children}</div>
      <div className="gm-job-column">{side}</div>
    </div>
  );
}

function GmJobPage({ requestId, me }: { readonly requestId: string; readonly me: string }) {
  const [listening, setListening] = useState<{ readonly card?: GmCard; readonly gone?: true; readonly failed?: true }>({});
  const [turn, setTurn] = useState(0);
  useEffect(
    () =>
      listenToJob(
        requestId,
        (card) => setListening(card === undefined ? { gone: true } : { card }),
        () => setListening({ failed: true }),
      ),
    [requestId, turn],
  );
  const { card } = listening;
  const page = useJobPage(requestId, card);
  const { places, calendar } = useBoardNames();
  const placeNames = useMemo(() => new Map(places.map((place) => [place.id, place.label])), [places]);
  const now = useNow();
  const cards = useMemo(() => (card === undefined ? [] : [card]), [card]);
  const commands = useCardCommands(cards);
  const { sheet } = commands;
  // The first thing shown; a refused read clears it all.
  if (page.gone || listening.gone === true) return <NoJob fallback={BOARD_PATH} />;
  const view = page.view?.access === 'summary' ? undefined : page.view;

  let body: ReactNode = <Loading page={page} />;
  if (view !== undefined) {
    const saving = card !== undefined && commands.saving.has(requestId);
    const actions = card === undefined ? [] : pageActions(card, me, { coordinated: view.gm?.coordinated_at !== undefined, canRemind: view.gm?.can_remind === true });
    const signals = card === undefined ? [] : cardSignals(card, now, calendar);
    body = (
      <>
        <Stale page={page} />
        {listening.failed === true && <ReadFailed onRetry={() => setTurn(turn + 1)}>ติดตามงานแบบสดไม่ได้ จึงยังใช้คำสั่งไม่ได้</ReadFailed>}
        {signals.length > 0 && (
          <ul className="gm-job-signals gm-job-now" aria-label="สถานะตอนนี้">
            {signals.map((signal) => (
              <li key={signal.kind} data-signal={signal.kind}>
                <Icon name={signal.icon} />
                <span>{signal.text}</span>
              </li>
            ))}
          </ul>
        )}
        <AnswerPanel view={view} onSaved={page.reload} />
        <ConfirmPanel view={view} onSaved={page.reload} />
        <Columns
          side={
            <>
              <RelatedSection view={view} />
              {view.gm?.trello !== undefined && <TrelloSection view={view} trello={view.gm.trello} onSaved={page.reload} />}
              <HistorySection view={view} all={page.all} busy={page.busy} onAll={page.loadAll} />
            </>
          }
        >
          <DetailsSection view={view} owner={card === undefined ? [view.assignee ?? 'ยังไม่มอบหมาย', view.gm?.handler].filter(Boolean).join(' → ') : <Owners card={card} />} />
          {card !== undefined && card.topic === REPAIR_TOPIC && <RepairSection card={card} />}
          {card !== undefined && <SlaSection card={card} view={view} now={now} age={jobAge(card, now, calendar)} />}
          <WaitsSection view={view} now={now} calendar={calendar} />
          {card !== undefined && actions.length > 0 && (
            <Section title="ดำเนินการกับงาน" id="job-actions">
              <div className="gm-job-actions" aria-busy={saving || undefined}>
                {actions.map(({ key, label }, index) => (
                  <button key={key} type="button" className={`gm-btn ${index === 0 ? 'gm-btn--primary' : 'gm-btn--secondary'}`} data-command={key} aria-disabled={saving || undefined} onClick={() => commands.run(key, card)}>
                    {label}
                  </button>
                ))}
              </div>
              <p role="status">{saving ? 'กำลังบันทึก…' : ''}</p>
            </Section>
          )}
          <CommentsSection view={view} onSaved={page.reload} />
        </Columns>
      </>
    );
  }
  return (
    <div className="gm-board gm-job-page">
      <JobHead title={card?.title ?? view?.summary_title ?? AREA_LABELS.request_detail} job={view === undefined ? undefined : card === undefined ? view : { ...view, status: card.status, priority: card.priority, category: card.category, topic: card.topic, is_confidential: card.isConfidential }} fallback={BOARD_PATH} />
      {body}
      {sheet !== undefined && <ActionSheet key={sheet.kind} kind={sheet.kind} card={sheet.card} live={card} me={me} placeNames={placeNames} onSaved={commands.saved} onClose={commands.closeSheet} />}
      <Toast message={commands.toast} onClose={commands.closeToast} />
    </div>
  );
}

function SummaryBody({ job }: { readonly job: Extract<JobPageView, { access: 'summary' }>['job'] }) {
  return (
    <Section title="ข้อมูลสรุป" id="job-summary">
      <p>รายละเอียดของงานนี้จำกัดเฉพาะผู้มีสิทธิ์</p>
      <Facts
        facts={[
          ['สถานที่', job.place ?? 'ส่วนกลาง'],
          ['ผู้ดูแล', 'ทีม GM'],
          ['หัวข้อ', job.topic === undefined ? undefined : TOPICS[job.topic].trelloName],
          ['เปิดเมื่อ', formatThaiDateTime(job.created_at)],
          ['อัปเดตเมื่อ', formatThaiDateTime(job.last_updated_at)],
          ['เสร็จเมื่อ', job.completed_at === undefined ? undefined : formatThaiDateTime(job.completed_at)],
        ]}
      />
    </Section>
  );
}

function PersonJobPage({ requestId }: { readonly requestId: string }) {
  const page = useJobPage(requestId);
  const now = useNow();
  const { view } = page;
  if (page.gone) return <NoJob fallback={HOME_PATH} />;
  let body: ReactNode = <Loading page={page} />;
  if (view?.access === 'summary') {
    body = (
      <>
        <Stale page={page} />
        <SummaryBody job={view.job} />
      </>
    );
  } else if (view !== undefined) {
    body = (
      <>
        <Stale page={page} />
        <AnswerPanel view={view} onSaved={page.reload} />
        <ConfirmPanel view={view} onSaved={page.reload} />
        <Columns
          side={
            <>
              <RelatedSection view={view} />
              <HistorySection view={view} all={page.all} busy={page.busy} onAll={page.loadAll} />
            </>
          }
        >
          <DetailsSection view={view} owner={view.assignee ?? 'ยังไม่มอบหมาย'} />
          <WaitsSection view={view} now={now} />
          <CommentsSection view={view} onSaved={page.reload} />
        </Columns>
      </>
    );
  }
  const job = view?.access === 'summary' ? view.job : view;
  return (
    <div className="gm-board gm-job-page">
      <JobHead title={job?.summary_title ?? AREA_LABELS.request_detail} job={job} fallback={HOME_PATH} />
      {body}
    </div>
  );
}

export function JobPage({ requestId, gm }: { readonly requestId: string; readonly gm: boolean }) {
  const { state } = useSession();
  if (gm) return <GmJobPage requestId={requestId} me={state.kind === 'active' ? state.personId : ''} />;
  return <PersonJobPage requestId={requestId} />;
}

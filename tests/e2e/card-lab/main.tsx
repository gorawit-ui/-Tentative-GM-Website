// Job Card Round 2 (D-TP-49) — the real card component on made-up jobs, for the browser tests only: any
// width, and the parts that Phase 1 keeps off (SLA, commands, saving). Nothing here reaches the web build;
// a command only waits and changes nothing.
//   ?width=358&jobs=design|long|plain&status&sla&actions&saving&columns=2
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { LABEL_MASTER, TOPICS, PRIORITIES, type GmCategory, type RequestStatus, type TopicCode } from '@gm/domain';
import type { CalendarSnapshot } from '@gm/time';
import { JobCard } from '../../../apps/web/src/board/JobCard';
import type { CardAction } from '../../../apps/web/src/board/CardMenu';
import { gmCardOf, type GmCard } from '../../../apps/web/src/board/gm-card';
import type { SlaDisplay } from '../../../apps/web/src/labels';
import design from '../../../reference/gm-job-card-round2/fixtures.json';
import '../../../apps/web/src/styles/app.css';

const query = new URLSearchParams(location.search);
const on = (name: string) => query.has(name);
const width = Number(query.get('width') ?? 358);
const NOW = Date.parse(design.asOf);
const CALENDAR: CalendarSnapshot = { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] };
const at = (iso: string) => Date.parse(iso);

interface LabJob {
  readonly card: GmCard;
  readonly place: string;
  readonly sla: SlaDisplay;
}

const categoryOf = (code: string) => LABEL_MASTER.flatMap((label) => (label.group === 'category' && label.code === code ? [label.category] : []))[0];
const topicOf = (name: string) => (Object.keys(TOPICS) as TopicCode[]).find((code) => TOPICS[code].trelloName === name);
const SLA: Readonly<Record<string, SlaDisplay>> = { on_track: 'ok', near: 'near', over: 'over', paused: 'paused' };

const designJobs = design.jobs.map((job): LabJob => ({
  place: job.site,
  sla: SLA[job.demoSla ?? ''] ?? 'unset',
  card: gmCardOf(job.id.toLowerCase(), {
    request_number: job.id,
    summary_title: job.title,
    category: categoryOf(job.categoryKey),
    topic: topicOf(job.topic),
    // The design has no “รอรายละเอียดช่าง” (M05): these are filled in.
    has_repair_details: true,
    priority: PRIORITIES[Number(job.p.slice(1)) - 1],
    status: job.status,
    is_confidential: 'secret' in job && job.secret === true,
    assignee_id: job.owner ?? undefined,
    assignee_label: job.owner ?? undefined,
    created_at: at(job.date),
    last_updated_at: at(job.date),
    stale: job.id === 'GM-0398',
    waiting_party_responded: job.id === 'GM-0412',
    waiting_on_label: job.id === 'GM-0412' ? 'ช่างไฟภายนอก' : undefined,
    waiting_since: at('2026-12-21T10:00:00+07:00'),
    hold_started_at: at('2026-12-21T14:30:00+07:00'),
  }),
}));

/** The longest things a card may have to hold: Thai marks, English, one word without a space, every warning. */
const longJobs = ([
  { request_number: 'GM-10000', summary_title: 'ปรับปรุงพื้นที่จัดเก็บสินค้าที่ชั้นลอยและติดตั้งชั้นวางใหม่ให้ครบทุกจุดก่อนสิ้นเดือนนี้', topic: 'asset_cleaning', is_confidential: true, priority: 'not_urgent' },
  { request_number: 'GM-10001', summary_title: 'Replace the emergency lighting batteries in every warehouse before the annual inspection', category: 'improvement_projects', is_confidential: true, priority: 'important' },
  { request_number: 'GM-10002', summary_title: 'ชื่องานVeryLongWordWithoutAnySpaceAtAllThatNeverEndsAndKeepsGoing', category: 'damage', last_updated_at: at('2025-11-30T23:59:00+07:00') },
  { request_number: 'GM-10003', summary_title: 'ผู้รู้กตัญญู ณ ที่นี้ ปั๊มน้ำ กุฏิ ฎีกา ซื้อปุ๋ย ป้ายผู้ใหญ่', category: 'employee_activities', status: 'waiting', stale: true, requester_not_notified: {}, waiting_party_responded: true, waiting_on_label: 'ผู้รับเหมาระบบปรับอากาศและไฟฟ้าอาคารสำนักงาน', waiting_since: at('2026-11-02T10:00:00+07:00'), last_updated_at: at('2026-11-02T10:00:00+07:00') },
  { request_number: 'GM-10004', summary_title: 'รอยืนยัน', category: 'documents_admin', status: 'completed', completed_at: NOW, auto_close_due_at: at('2026-12-28T10:00:00+07:00') },
  { request_number: 'GM-10005', summary_title: 'ยังไม่มีหมวด', category: undefined },
  // M05: 60 characters typed for “อื่นๆ”, without a space; and the badge while there are no details.
  { request_number: 'GM-10006', summary_title: 'ซ่อมรั้ว', topic: 'asset_maintenance', has_repair_details: true, repair_type_label: 'VeryLongKindOfRepairTypedWithoutAnySpaceAtAllThatKeepsGoing' },
  { request_number: 'GM-10007', summary_title: 'ซ่อมแอร์', topic: 'asset_maintenance', status: 'waiting', stale: true, waiting_on_label: 'ผู้รับเหมา', waiting_since: at('2026-11-02T10:00:00+07:00') },
] as readonly Readonly<Record<string, unknown>>[]).map((over, index): LabJob => ({
  place: 'อาคารสำนักงานใหญ่ ชั้น 2 ห้องประชุมเล็ก',
  sla: index % 2 === 0 ? 'near' : 'over',
  card: gmCardOf(`long-${index}`, { category: 'assets_facilities', priority: 'very_urgent', status: 'queued', assignee_id: 'x', assignee_label: 'คุณณัฐกฤตาภรณ์ วงศ์ประเสริฐสุขสวัสดิ์', created_at: NOW, last_updated_at: at('2026-11-30T23:59:00+07:00'), ...over }),
}));

const ACTIONS: Readonly<Partial<Record<RequestStatus, readonly CardAction[]>>> = {
  queued: [{ key: 'accept', label: 'รับงาน' }],
  in_progress: [{ key: 'complete', label: 'เสร็จ' }, { key: 'wait', label: 'รอผู้อื่น' }, { key: 'hold', label: 'พักงาน' }],
  waiting: [{ key: 'resume', label: 'กลับมาทำ' }],
  on_hold: [{ key: 'resume', label: 'ทำต่อ' }],
};

function LabCard({ job }: { readonly job: LabJob }) {
  const [saving, setSaving] = useState(on('saving'));
  const [last, setLast] = useState('');
  return (
    <>
      <JobCard
        card={job.card}
        placeName={job.place}
        now={NOW}
        calendar={CALENDAR}
        showStatus={on('status')}
        sla={on('sla') ? job.sla : undefined}
        actions={on('actions') ? ACTIONS[job.card.status] : undefined}
        saving={saving}
        onAction={(key) => {
          setLast(key);
          setSaving(true);
          setTimeout(() => setSaving(false), 600);
        }}
      />
      {last !== '' && <output hidden data-testid="last-action">{last}</output>}
    </>
  );
}

/** A draft whose category is still being chosen: the same card, a new category. */
function Draft() {
  const [category, setCategory] = useState('');
  const first = designJobs[0];
  if (first === undefined) return null;
  return (
    <>
      <label>
        หมวดงาน
        <select className="gm-input" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">ยังไม่เลือก</option>
          {LABEL_MASTER.flatMap((label) => (label.group === 'category' ? [<option key={label.code} value={label.category}>{label.trelloName}</option>] : []))}
        </select>
      </label>
      <LabCard job={{ ...first, card: { ...first.card, topic: undefined, category: category as GmCategory } }} />
    </>
  );
}

/** Where a press on a card would have gone. */
function Where() {
  return <output data-testid="where" className="gm-sr-only">{useLocation().pathname}</output>;
}

const sets: Readonly<Record<string, readonly LabJob[]>> = { design: designJobs, long: longJobs, plain: designJobs.filter((job) => ['GM-0427', 'GM-0431', 'GM-0405'].includes(job.card.number)) };
const jobs = sets[query.get('jobs') ?? 'design'] ?? designJobs;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryRouter>
      <main style={{ padding: 16, width: 'max-content' }}>
        <h1 className="gm-sr-only">Job card lab</h1>
        {on('draft') ? (
          <ul className="gm-jobs" style={{ width }}>
            <li>
              <Draft />
            </li>
          </ul>
        ) : (
          <ul className="gm-jobs" style={{ gridTemplateColumns: `repeat(${Number(query.get('columns') ?? 1)}, ${width}px)`, alignItems: 'start' }}>
            {jobs.map((job) => (
              <li key={job.card.requestId}>
                <LabCard job={job} />
              </li>
            ))}
          </ul>
        )}
        <Where />
      </main>
    </MemoryRouter>
  </StrictMode>,
);

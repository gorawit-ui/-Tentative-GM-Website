// M03, U07 — what the viewer pages share: “as of when” with its refresh, a job as a row, and the honest states. A row
// has no command, no PIC, no priority and no SLA (D-TP-35/57/68): none of them is in what the page was sent.
import { Link } from 'react-router';
import { TOPICS } from '@gm/domain';
import { formatThaiDateTime, type Instant } from '@gm/time';
import { StatusBadge, categoryName } from '../components/Badges';
import { Icon } from '../components/Icon';
import type { ViewerJob } from './viewer-job';
import type { Reading } from './viewer-source';

type AnyReading = Pick<Reading<{ readonly asOf: Instant }>, 'data' | 'busy' | 'failed' | 'refresh'>;

export function AsOf({ reading: { data, busy } }: { readonly reading: AnyReading }) {
  return <p role="status">{data === undefined ? (busy ? 'กำลังโหลดงาน' : '') : `ข้อมูล ณ ${formatThaiDateTime(data.asOf)}`}</p>;
}

export function RefreshButton({ reading: { busy, refresh } }: { readonly reading: AnyReading }) {
  return (
    <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={refresh}>
      <Icon name="refresh" />
      รีเฟรช
    </button>
  );
}

/** Loading for the first time, or could not load: what was there before stays. */
export function ReadingNotices({ reading: { data, busy, failed } }: { readonly reading: AnyReading }) {
  return (
    <>
      {failed && (
        <div className="gm-notice gm-notice--warning" role="alert">
          <p>โหลดข้อมูลไม่สำเร็จ ตรวจการเชื่อมต่อแล้วกด “รีเฟรช”</p>
        </div>
      )}
      {data === undefined && busy && (
        <div className="gm-board-loading" aria-hidden="true">
          <span className="gm-skeleton" />
          <span className="gm-skeleton" />
        </div>
      )}
    </>
  );
}

const WHEN = { opened: 'เปิดเมื่อ', finished: 'เสร็จเมื่อ', updated: 'อัปเดตเมื่อ' } as const;
const whenOf = (job: ViewerJob, when: keyof typeof WHEN) => (when === 'updated' ? job.updatedAt : when === 'finished' ? (job.completedAt ?? job.updatedAt) : job.createdAt);

/** `place`: named where the list is not already of one place. `linked`: the title opens the job's own page, where the API decides what this person sees. */
export function ViewerJobRow({ job, place, when = 'opened', category = false, linked = false }: { readonly job: ViewerJob; readonly place?: string; readonly when?: keyof typeof WHEN; readonly category?: boolean; readonly linked?: boolean }) {
  const facts = [job.number, place, category ? categoryName(job.category) : undefined, job.topic === undefined ? undefined : TOPICS[job.topic]?.trelloName];
  return (
    <li className="gm-mt-public" data-testid="viewer-job" data-request={job.requestId}>
      {linked ? (
        <Link className="gm-viewer-title" to={`/requests/${job.requestId}`}>
          {job.title}
        </Link>
      ) : (
        <strong>{job.title}</strong>
      )}
      <span className="gm-mt-muted">
        {facts.filter((fact) => fact !== undefined && fact !== '').join(' · ')} · {WHEN[when]} {formatThaiDateTime(whenOf(job, when))}
      </span>
      <StatusBadge status={job.status} />
    </li>
  );
}

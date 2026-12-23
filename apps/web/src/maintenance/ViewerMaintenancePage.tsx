// M03 (D-TP-35/44/57, design v3 C3) — the maintenance page for everyone outside the GM team: open jobs by
// place from `viewer_jobs`, where only jobs whose title may be read exist at all, and from the API the number
// of the category's other open jobs. Confidential jobs are in neither. Read when opened, no listener; the
// page says as of when. No PIC, no SLA, no waited party, no link into a job.
import { useCallback, useEffect, useRef, useState } from 'react';
import { viewerMaintenanceQuery } from '@gm/contracts';
import { BOARD_NONE, MAINTENANCE_CATEGORY, TOPICS, groupByPlace, type GmCategory, type RequestStatus, type TopicCode } from '@gm/domain';
import { formatThaiDateTime, type Instant } from '@gm/time';
import { apiCall } from '../api-client';
import { readPage, readPlaces, type Cursor, type Place } from '../board/firestore-source';
import { StatusBadge } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { viewerJobOf, type ViewerJob } from './viewer-job';

interface Loaded {
  readonly jobs: readonly ViewerJob[];
  readonly next: Cursor | undefined;
  /** Open jobs of the category whose title is not shown; absent when that number could not be read. */
  readonly others: number | undefined;
  readonly asOf: Instant;
}

const readOthers = async () => (await apiCall<{ readonly counts: Readonly<Record<GmCategory, number>> }>('GET', '/api/viewer/counts')).counts[MAINTENANCE_CATEGORY];

function JobItem({ job }: { readonly job: ViewerJob }) {
  return (
    <li className="gm-mt-public" data-testid="viewer-job" data-request={job.requestId}>
      <strong>{job.title}</strong>
      <span className="gm-mt-muted">
        {job.number}
        {job.topic !== undefined && ` · ${TOPICS[job.topic as TopicCode]?.trelloName ?? ''}`} · เปิดเมื่อ {formatThaiDateTime(job.createdAt)}
      </span>
      <StatusBadge status={job.status as RequestStatus} />
    </li>
  );
}

export function ViewerMaintenancePage() {
  const [loaded, setLoaded] = useState<Loaded>();
  const [places, setPlaces] = useState<readonly Place[]>([]);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const read = useCallback(async (before?: Loaded) => {
    const ticket = ++latest.current;
    setBusy(true);
    setFailed(false);
    try {
      const [page, others] = await Promise.all([readPage(viewerMaintenanceQuery(), viewerJobOf, before?.next), before === undefined ? readOthers().catch(() => undefined) : before.others]);
      if (ticket !== latest.current) return;
      const known = new Set(before?.jobs.map((job) => job.requestId));
      setLoaded({ jobs: [...(before?.jobs ?? []), ...page.cards.filter((job) => !known.has(job.requestId))], next: page.next, others, asOf: before?.asOf ?? Date.now() });
    } catch {
      if (ticket === latest.current) setFailed(true);
    } finally {
      if (ticket === latest.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    void read();
    readPlaces().then(setPlaces, () => undefined);
    return () => {
      latest.current += 1;
    };
  }, [read]);

  const names = new Map(places.map((place) => [place.id, place.label]));
  const groups = groupByPlace(loaded?.jobs ?? [], places.map((place) => place.id));
  return (
    <div className="gm-board gm-mt">
      <div className="gm-page-head">
        <div>
          <h1 tabIndex={-1}>งานซ่อมบำรุง</h1>
          <p>งานที่ทีม GM กำลังดูแล ตามสถานที่</p>
          <p role="status">{loaded === undefined ? (busy ? 'กำลังโหลดงาน' : '') : `ข้อมูล ณ ${formatThaiDateTime(loaded.asOf)}`}</p>
        </div>
        <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => void read()}>
          <Icon name="refresh" />
          รีเฟรช
        </button>
      </div>
      {failed && (
        <div className="gm-notice gm-notice--warning" role="alert">
          <p>โหลดข้อมูลไม่สำเร็จ ตรวจการเชื่อมต่อแล้วกด “รีเฟรช”</p>
        </div>
      )}
      {loaded === undefined && busy && (
        <div className="gm-board-loading" aria-hidden="true">
          <span className="gm-skeleton" />
          <span className="gm-skeleton" />
        </div>
      )}
      {loaded !== undefined && loaded.jobs.length === 0 && <PageState scene="no-jobs" title="ยังไม่มีงานที่เปิดให้ดู" />}
      {groups.length > 0 && (
        <div className="gm-mt-sites">
          {groups.map(([key, jobs]) => {
            const name = key === BOARD_NONE ? 'ส่วนกลาง' : (names.get(key) ?? 'ไม่ทราบสถานที่');
            return (
              <section key={key} className="gm-mt-site" data-testid="viewer-place" data-place={key} aria-label={name}>
                <h2>
                  <Icon name="location" /> {name} <span className="gm-mt-muted">{jobs.length}
                    {loaded?.next !== undefined && '+'} งาน
                  </span>
                </h2>
                <ul>
                  {jobs.map((job) => (
                    <JobItem key={job.requestId} job={job} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {loaded?.next !== undefined && (
        <div className="gm-actions">
          <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => void read(loaded)}>
            โหลดงานเก่ากว่านี้
          </button>
        </div>
      )}
      {loaded?.others !== undefined && loaded.others > 0 && <p data-testid="viewer-others">และงานทรัพย์สิน & อาคารที่เปิดอยู่อีก {loaded.others} งาน ซึ่งแสดงเฉพาะจำนวน</p>}
    </div>
  );
}

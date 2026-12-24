// M03 (D-TP-35/44/57/68, design v3 C3) — the maintenance page for everyone outside the GM team: open jobs by
// place from `viewer_jobs`, where only jobs whose title may be read exist at all, and from the API the number
// of the category's other open jobs. Confidential jobs are in neither. Read when opened, no listener; the
// page says as of when. No link into a job.
import { BOARD_NONE, MAINTENANCE_CATEGORY, groupByPlace } from '@gm/domain';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { AsOf, ReadingNotices, RefreshButton, ViewerJobRow } from '../viewer/ViewerParts';
import { readMaintenanceJobs, useReading } from '../viewer/viewer-source';
import { placeName } from '../viewer/viewer-view';

export function ViewerMaintenancePage() {
  const reading = useReading(readMaintenanceJobs);
  const { data, busy, more } = reading;
  const places = data?.places ?? [];
  const others = data?.others?.[MAINTENANCE_CATEGORY] ?? 0;
  const groups = groupByPlace(data?.jobs ?? [], places.map((place) => place.id));
  return (
    <div className="gm-board gm-mt">
      <div className="gm-page-head">
        <div>
          <h1 tabIndex={-1}>งานซ่อมบำรุง</h1>
          <p>งานที่ทีม GM กำลังดูแล ตามสถานที่</p>
          <AsOf reading={reading} />
        </div>
        <RefreshButton reading={reading} />
      </div>
      <ReadingNotices reading={reading} />
      {data !== undefined && data.jobs.length === 0 && <PageState scene="no-jobs" title="ยังไม่มีงานที่เปิดให้ดู" />}
      {groups.length > 0 && (
        <div className="gm-mt-sites">
          {groups.map(([key, jobs]) => {
            const name = placeName(key === BOARD_NONE ? undefined : key, places);
            return (
              <section key={key} className="gm-mt-site" data-testid="viewer-place" data-place={key} aria-label={name}>
                <h2>
                  <Icon name="location" /> {name}{' '}
                  <span className="gm-mt-muted">
                    {jobs.length}
                    {data?.next !== undefined && '+'} งาน
                  </span>
                </h2>
                <ul>
                  {jobs.map((job) => (
                    <ViewerJobRow key={job.requestId} job={job} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {data?.next !== undefined && (
        <div className="gm-actions">
          <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={more}>
            โหลดงานเก่ากว่านี้
          </button>
        </div>
      )}
      {others > 0 && <p data-testid="viewer-others">และงานทรัพย์สิน & อาคารที่เปิดอยู่อีก {others} งาน ซึ่งแสดงเฉพาะจำนวน</p>}
    </div>
  );
}

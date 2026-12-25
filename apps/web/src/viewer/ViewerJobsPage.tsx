// U07 (D-TP-35/44/47/68, design v3 C2) — the job list for everyone: jobs whose title may be read, open or finished,
// from `viewer_jobs`; the other open ones as a number per category. Search and filters work on what was read. A link
// from the home page may choose a place or a category; what is chosen here stays out of the address (D-TP-48).
import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { BOARD_NONE, VIEWER_TITLE_CATEGORIES, type GmCategory } from '@gm/domain';
import { categoryName } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { keptAt, useListMemory } from '../components/list-memory';
import { AsOf, ReadingNotices, RefreshButton, ViewerJobRow } from './ViewerParts';
import { readFinishedJobs, readOpenJobs, useReading } from './viewer-source';
import { CATEGORY_ORDER, matchesViewerJob, placeName, type OtherCounts, type ViewerFilter } from './viewer-view';

interface Chosen extends ViewerFilter {
  readonly view: 'open' | 'finished';
}

/** A visit from the menu or from a link starts afresh; back from a job finds the list as it was left. */
export function ViewerJobsPage() {
  return <JobList key={useLocation().key} />;
}

function JobList() {
  const { key } = useLocation();
  const [params] = useSearchParams();
  const [chosen, setChosen] = useState<Chosen>(
    () => keptAt<Chosen>(key) ?? { view: 'open', text: '', category: VIEWER_TITLE_CATEGORIES.find((category) => category === params.get('category')), place: params.get('place') ?? undefined },
  );
  const reading = useReading(chosen.view === 'open' ? readOpenJobs : readFinishedJobs);
  const { data, busy, more } = reading;
  useListMemory(data !== undefined, chosen);

  const places = data?.places ?? [];
  const shown = useMemo(() => data?.jobs.filter((job) => matchesViewerJob(job, chosen, data.places)) ?? [], [data, chosen]);
  // A link may name a place that is not in the list: it is still what was chosen.
  const placeKeys = [...places.map((place) => place.id), BOARD_NONE];
  const filtered = chosen.text.trim() !== '' || chosen.category !== undefined || chosen.place !== undefined;
  const clear = () => setChosen({ view: chosen.view, text: '' });

  return (
    <div className="gm-board gm-viewer">
      <div className="gm-page-head">
        <div>
          <h1 tabIndex={-1}>รายการงาน</h1>
          <p>งานของทีม GM ที่ทุกคนดูความคืบหน้าได้</p>
          <AsOf reading={reading} />
        </div>
        <RefreshButton reading={reading} />
      </div>
      <div className="gm-board-tools">
        <div className="gm-views" role="group" aria-label="เลือกรายการ">
          {([['open', 'กำลังดูแล'], ['finished', 'เสร็จแล้ว']] as const).map(([view, label]) => (
            <button key={view} type="button" aria-pressed={chosen.view === view} onClick={() => setChosen({ ...chosen, view })}>
              {label}
            </button>
          ))}
        </div>
        <div className="gm-viewer-filters">
          <label className="gm-search">
            <Icon name="search" />
            <span className="gm-sr-only">ค้นหางานหรือสถานที่</span>
            <input type="search" className="gm-input" placeholder="ค้นหางานหรือสถานที่" autoComplete="off" value={chosen.text} onChange={(event) => setChosen({ ...chosen, text: event.target.value })} />
          </label>
          <label>
            <span className="gm-sr-only">หมวด</span>
            <select className="gm-input" value={chosen.category ?? ''} onChange={(event) => setChosen({ ...chosen, category: (event.target.value || undefined) as GmCategory | undefined })}>
              <option value="">ทุกหมวด</option>
              {VIEWER_TITLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {categoryName(category)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="gm-sr-only">สถานที่</span>
            <select className="gm-input" value={chosen.place ?? ''} onChange={(event) => setChosen({ ...chosen, place: event.target.value || undefined })}>
              <option value="">ทุกสถานที่</option>
              {(chosen.place === undefined || placeKeys.includes(chosen.place) ? placeKeys : [chosen.place, ...placeKeys]).map((place) => (
                <option key={place} value={place}>
                  {placeName(place, places)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <ReadingNotices reading={reading} />
      {data !== undefined && data.jobs.length === 0 && <PageState scene="no-jobs" title="ยังไม่มีงานที่เปิดให้ดู" />}
      {data !== undefined && data.jobs.length > 0 && (
        <p role="status" className="gm-mt-muted" data-testid="viewer-shown">
          {filtered ? `พบ ${shown.length} จาก ${data.jobs.length}${data.next === undefined ? '' : '+'} งาน` : `${shown.length}${data.next === undefined ? '' : '+'} งาน`}
        </p>
      )}
      {data !== undefined && data.jobs.length > 0 && shown.length === 0 && (
        <PageState
          scene="search-empty"
          title="ไม่พบงานที่ตรงกับที่เลือก"
          action={
            <button type="button" className="gm-btn gm-btn--secondary" onClick={clear}>
              ล้างการค้นหาและตัวกรอง
            </button>
          }
        />
      )}
      {shown.length > 0 && (
        <ul className="gm-viewer-rows" data-testid="viewer-list">
          {shown.map((job) => (
            <ViewerJobRow key={job.requestId} job={job} place={placeName(job.locationId, places)} when={chosen.view === 'open' ? 'opened' : 'finished'} category linked />
          ))}
        </ul>
      )}
      {data?.next !== undefined && (
        <div className="gm-actions">
          <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={more}>
            โหลดงานเก่ากว่านี้
          </button>
          {filtered && <p className="gm-mt-muted">ค้นหาเฉพาะงานที่โหลดมาแล้ว</p>}
        </div>
      )}
      {data?.others !== undefined && <OtherJobs others={data.others} category={chosen.category} />}
    </div>
  );
}

function OtherJobs({ others, category }: { readonly others: OtherCounts; readonly category: GmCategory | undefined }) {
  const counted = CATEGORY_ORDER.filter((key) => (category === undefined || key === category) && others[key] > 0);
  if (counted.length === 0) return null;
  return (
    <section className="gm-viewer-others" data-testid="viewer-others" aria-label="งานที่แสดงเฉพาะจำนวน">
      <h2>งานเปิดอื่นที่แสดงเฉพาะจำนวน</h2>
      <ul>
        {counted.map((key) => (
          <li key={key}>
            {categoryName(key)} <strong>{others[key]}</strong> งาน
          </li>
        ))}
      </ul>
    </section>
  );
}

// U07 (D-TP-30/35/44/68, design v3 C1) — the home page of everyone outside the GM team: open jobs by place and by
// category, and what changed last. Places count the jobs whose title may be read; categories add the ones that are a
// number only. Confidential and #HR & Payroll jobs are in no number, because they are in nothing this page is sent.
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { formatThaiDateTime } from '@gm/time';
import hello from '../assets/scenes/hello.webp';
import { CategoryName } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { searchedAt, useListMemory } from '../components/list-memory';
import { JOBS_PATH } from '../routes';
import { SITE_ART } from './site-art';
import { AsOf, ReadingNotices, RefreshButton, ViewerJobRow } from './ViewerParts';
import { readOverview, useReading, type ViewerOverview } from './viewer-source';
import { countByCategory, countByPlace, matchesViewerJob, placeName, type PlaceCount } from './viewer-view';

const jobsOf = (filter: Readonly<Record<string, string>>) => `${JOBS_PATH}?${new URLSearchParams(filter).toString()}`;

/** `title`, `links`: another question and its shortcuts while the repair form is switched on (D-TP-18). */
export function ViewerHome({ name, title, links }: { readonly name: string; readonly title: ReactNode; readonly links?: ReactNode }) {
  const { key } = useLocation();
  const now = Date.now();
  const [text, setText] = useState(() => searchedAt(key));
  const reading = useReading(readOverview);
  const { data } = reading;
  useListMemory(data !== undefined, text);
  return (
    <div className="gm-board gm-viewer">
      <div className="gm-viewer-hero">
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          <p>ติดตามความคืบหน้าของงานที่ทีม GM เปิดให้ดูในแต่ละสถานที่</p>
          <p className="gm-mt-muted">
            {name} ·{' '}
            <time dateTime={new Date(now).toISOString()} data-testid="today">
              {formatThaiDateTime(now)}
            </time>
          </p>
        </div>
        <img src={hello} alt="" width="512" height="512" />
      </div>
      {links}
      <label className="gm-search gm-viewer-search">
        <Icon name="search" />
        <span className="gm-sr-only">ค้นหางานหรือสถานที่</span>
        <input type="search" className="gm-input" placeholder="ค้นหางานหรือสถานที่" autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <ReadingNotices reading={reading} />
      {data !== undefined && (text.trim() === '' ? <Overview data={data} /> : <Found data={data} text={text} onClear={() => setText('')} />)}
      <div className="gm-viewer-asof">
        <AsOf reading={reading} />
        <RefreshButton reading={reading} />
      </div>
    </div>
  );
}

function Found({ data, text, onClear }: { readonly data: ViewerOverview; readonly text: string; readonly onClear: () => void }) {
  const found = data.jobs.filter((job) => matchesViewerJob(job, { text }, data.places));
  return (
    <section className="gm-viewer-section" aria-labelledby="viewer-found">
      <div className="gm-viewer-head">
        <h2 id="viewer-found">ผลการค้นหาในงานเปิด</h2>
        <span role="status">{found.length} งาน</span>
      </div>
      {found.length === 0 ? (
        <PageState
          scene="search-empty"
          title="ไม่พบงานเปิดที่ตรงกับคำค้น"
          action={
            <button type="button" className="gm-btn gm-btn--secondary" onClick={onClear}>
              ล้างการค้นหา
            </button>
          }
        />
      ) : (
        <ul className="gm-viewer-rows" data-testid="viewer-found">
          {found.map((job) => (
            <ViewerJobRow key={job.requestId} job={job} place={placeName(job.locationId, data.places)} category linked />
          ))}
        </ul>
      )}
      <Link className="gm-text-link" to={JOBS_PATH}>
        ดูรายการงานทั้งหมด รวมที่เสร็จแล้ว
      </Link>
    </section>
  );
}

function PlaceCard({ place: { key, name, open }, more }: { readonly place: PlaceCount; readonly more: string }) {
  const art = SITE_ART[key];
  const inside = (
    <>
      {art === undefined ? <Icon name="building" /> : <img src={art.src} alt="" width="156" height="132" />}
      <strong className="gm-place-name">{name}</strong>
      <span className="gm-place-open">
        <strong>
          {open}
          {open > 0 && more}
        </strong>{' '}
        งานเปิด
        {open > 0 && <Icon name="chevron-down" />}
      </span>
    </>
  );
  return (
    <li data-testid="place-card" data-place={key} data-tint={art?.tint}>
      {open === 0 ? <div className="gm-place-card">{inside}</div> : <Link className="gm-place-card" to={jobsOf({ place: key })}>{inside}</Link>}
    </li>
  );
}

function Overview({ data: { jobs, next, others, places, latest } }: { readonly data: ViewerOverview }) {
  const categories = countByCategory(jobs, others);
  const total = categories.reduce((sum, { open }) => sum + open, 0);
  /** More open jobs than one read has: every number is “at least”. */
  const more = next === undefined ? '' : '+';
  return (
    <>
      <section className="gm-viewer-section" aria-labelledby="viewer-places">
        <div className="gm-viewer-head">
          <h2 id="viewer-places">งานตามสถานที่</h2>
          <span className="gm-mt-muted">นับเฉพาะงานที่เปิดชื่อให้ดูได้</span>
        </div>
        <ul className="gm-place-cards">
          {countByPlace(jobs, places).map((place) => (
            <PlaceCard key={place.key} place={place} more={more} />
          ))}
        </ul>
      </section>
      <div className="gm-viewer-columns">
        <section className="gm-viewer-section" aria-labelledby="viewer-categories">
          <div className="gm-viewer-head">
            <h2 id="viewer-categories">งานตามหมวด</h2>
            {others !== undefined && (
              <strong data-testid="viewer-total">
                {total}
                {more} งานเปิด
              </strong>
            )}
          </div>
          <ul className="gm-viewer-categories">
            {categories.map(({ category, open, listed }) => (
              <li key={category} data-testid="category-count" data-category={category}>
                {listed > 0 ? (
                  <Link to={jobsOf({ category })}>
                    <CategoryName category={category} />
                  </Link>
                ) : (
                  <CategoryName category={category} />
                )}
                <strong>
                  {open}
                  {listed > 0 && more}
                </strong>
              </li>
            ))}
          </ul>
          <p className="gm-mt-muted">{others === undefined ? 'โหลดจำนวนงานของหมวดอื่นไม่สำเร็จ กด “รีเฟรช” เพื่อลองใหม่' : 'หมวดที่กดไม่ได้แสดงเฉพาะจำนวน'}</p>
        </section>
        <section className="gm-viewer-section" aria-labelledby="viewer-latest">
          <div className="gm-viewer-head">
            <h2 id="viewer-latest">อัปเดตล่าสุด</h2>
            <Link className="gm-text-link" to={JOBS_PATH}>
              ดูรายการงาน
            </Link>
          </div>
          {latest.length === 0 ? (
            <p className="gm-mt-muted">ยังไม่มีงานที่เปิดให้ดู</p>
          ) : (
            <ul className="gm-viewer-rows" data-testid="viewer-latest">
              {latest.map((job) => (
                <ViewerJobRow key={job.requestId} job={job} place={placeName(job.locationId, places)} when="updated" linked />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

// U03 (U3 “ดูทั้งหมด”) — every closed or cancelled job, newest first, 50 at a time. Read when asked, not a
// listener: the page says as of when, and “รีเฟรช” reads again. GM only (Rules).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { boardHistoryQuery, type BoardHistoryStatus } from '@gm/contracts';
import { formatThaiDateTime, type Instant } from '@gm/time';
import { Icon } from '../components/Icon';
import { useListMemory } from '../components/list-memory';
import { PageState } from '../components/PageState';
import { BOARD_PATH, boardHistoryPath } from '../routes';
import { JobCard } from './JobCard';
import { readBoardPage, type Cursor } from './firestore-source';
import type { GmCard } from './gm-card';
import { useBoardNames } from './use-board';

const TITLES: Readonly<Record<BoardHistoryStatus, string>> = { completed: 'งานที่ปิดแล้ว', cancelled: 'งานที่ยกเลิก' };

interface Loaded {
  readonly cards: readonly GmCard[];
  readonly next?: Cursor | undefined;
  readonly asOf: Instant;
}

export function HistoryPage({ status }: { readonly status: BoardHistoryStatus }) {
  const { places, calendar } = useBoardNames();
  const [loaded, setLoaded] = useState<Loaded>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  useListMemory(loaded !== undefined, undefined);

  const read = useCallback(
    async (after?: { readonly cards: readonly GmCard[]; readonly cursor: Cursor; readonly asOf: Instant }) => {
      const ticket = ++latest.current;
      setBusy(true);
      setFailed(false);
      try {
        const page = await readBoardPage(boardHistoryQuery(status), after?.cursor);
        if (ticket !== latest.current) return;
        const known = new Set(after?.cards.map((card) => card.requestId));
        setLoaded({ cards: [...(after?.cards ?? []), ...page.cards.filter((card) => !known.has(card.requestId))], next: page.next, asOf: after?.asOf ?? Date.now() });
      } catch {
        if (ticket === latest.current) setFailed(true);
      } finally {
        if (ticket === latest.current) setBusy(false);
      }
    },
    [status],
  );
  useEffect(() => {
    void read();
    return () => {
      latest.current += 1;
    };
  }, [read]);

  const names = new Map(places.map((place) => [place.id, place.label]));
  const { cards, next, asOf } = loaded ?? { cards: [], next: undefined, asOf: undefined };
  return (
    <div className="gm-board">
      <div className="gm-page-head">
        <div>
          <Link to={BOARD_PATH} className="gm-text-link">
            <Icon name="back" />
            กลับไปงานของทีม
          </Link>
          <h1 tabIndex={-1}>{TITLES[status]}</h1>
          <p role="status">{asOf === undefined ? 'กำลังโหลดงาน' : `ข้อมูล ณ ${formatThaiDateTime(asOf)}`}</p>
        </div>
        <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => void read()}>
          <Icon name="refresh" />
          รีเฟรช
        </button>
      </div>
      <nav className="gm-views gm-history-tabs" aria-label="งานที่จบแล้ว">
        {(['completed', 'cancelled'] as const).map((key) => (
          <Link key={key} to={boardHistoryPath(key)} aria-current={key === status ? 'page' : undefined}>
            {TITLES[key]}
          </Link>
        ))}
      </nav>
      {failed && (
        <div className="gm-notice gm-notice--warning" role="alert">
          <p>โหลดข้อมูลไม่สำเร็จ ตรวจการเชื่อมต่อแล้วกด “รีเฟรช”</p>
        </div>
      )}
      {loaded === undefined && !failed && (
        <div className="gm-board-loading" aria-hidden="true">
          <span className="gm-skeleton" />
          <span className="gm-skeleton" />
        </div>
      )}
      {loaded !== undefined && cards.length === 0 && <PageState scene="no-jobs" title={`ยังไม่มี${TITLES[status]}`} />}
      {/* A card's title is a third-level heading: the list needs one above it (G01). */}
      {cards.length > 0 && <h2 className="gm-sr-only">รายการ{TITLES[status]}</h2>}
      {cards.length > 0 && (
        <ul className="gm-jobs" data-testid="history-list">
          {cards.map((card) => (
            <li key={card.requestId}>
              <JobCard card={card} placeName={card.locationId === undefined ? 'ส่วนกลาง' : names.get(card.locationId)} now={asOf ?? 0} calendar={calendar} />
            </li>
          ))}
        </ul>
      )}
      {next !== undefined && asOf !== undefined && (
        <div className="gm-actions">
          <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => void read({ cards, cursor: next, asOf })}>
            โหลดงานเก่ากว่านี้
          </button>
        </div>
      )}
    </div>
  );
}

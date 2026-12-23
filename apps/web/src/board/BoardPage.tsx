// U03 (UI-08, design v3 A3, D-TP-48) — the GM team's board: every open job, awaiting confirmation, and
// what closed or was cancelled in the last 7 days, live. Grouped by status (list or columns), by person or
// by place; one filter for all of them. The usual commands of a job are on its card (U04); the rest are on
// its own page (U06).
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  BOARD_NONE,
  NO_BOARD_FILTER,
  activeFilterCount,
  boardTotals,
  groupBoard,
  type BoardFilter,
  type BoardFilterField,
  type BoardGroup,
  type BoardQuickFilter,
  type RequestStatus,
} from '@gm/domain';
import type { BoardSectionKey } from '@gm/contracts';
import { formatThaiDateTime, type CalendarSnapshot, type Instant } from '@gm/time';
import { StatusName } from '../components/Badges';
import { Icon, type IconName } from '../components/Icon';
import { PageState } from '../components/PageState';
import { Toast } from '../components/Toast';
import { useMinWidth } from '../components/use-min-width';
import { STATUS_LABELS } from '../labels';
import { GM_CREATE_PATH, boardHistoryPath } from '../routes';
import { useSession } from '../session-context';
import { ActionSheet } from './ActionSheets';
import { cardActions } from './actions';
import { FILTER_FIELDS, FILTER_LABELS, FilterSheet, filterOptions, withChoice, type FilterPerson } from './FilterSheet';
import { JobCard } from './JobCard';
import { loadBoardState, saveBoardState, type BoardView } from './board-state';
import type { Place } from './firestore-source';
import { cardSla, type GmCard } from './gm-card';
import { useCardCommands, type CardCommands } from './use-commands';
import { useBoardFeed, useBoardNames, useLasting } from './use-board';

/** A group shows this many jobs until “ดูงานทั้งหมด” (design v3): a long group never buries the next one. */
const GROUP_PREVIEW = 10;
const NOT_LIVE_NOTICE_MS = 4_000;
/** The first answer may take longer on a slow line; Firestore itself gives up waiting after 10 seconds. */
const FIRST_LOAD_NOTICE_MS = 10_000;

const VIEW_LABELS: Readonly<Record<BoardView, { readonly wide: string; readonly narrow: string; readonly icon: IconName }>> = {
  status: { wide: 'รายการตามสถานะ', narrow: 'ตามสถานะ', icon: 'list' },
  columns: { wide: 'กระดาน', narrow: 'กระดาน', icon: 'board' },
  person: { wide: 'ตามผู้รับผิดชอบ', narrow: 'ตามคน', icon: 'users' },
  place: { wide: 'ตามสถานที่', narrow: 'ตามสถานที่', icon: 'location' },
};
const WIDE_VIEWS: readonly BoardView[] = ['status', 'columns', 'person', 'place'];
const NARROW_VIEWS: readonly BoardView[] = ['status', 'person', 'place'];

const isClosedKey = (key: string): key is 'completed' | 'cancelled' => key === 'completed' || key === 'cancelled';
const cardsOf = (group: BoardGroup) => group.cards as readonly GmCard[];

interface CardContext {
  readonly now: Instant;
  readonly calendar: CalendarSnapshot | undefined;
  readonly placeNames: ReadonlyMap<string, string>;
  readonly showStatus: boolean;
  readonly me: string;
  readonly saving: CardCommands['saving'];
  readonly run: CardCommands['run'];
}

function Jobs({ group, context, label }: { readonly group: BoardGroup; readonly context: CardContext; readonly label: string }) {
  const [all, setAll] = useState(false);
  const cards = cardsOf(group);
  const shown = all ? cards : cards.slice(0, GROUP_PREVIEW);
  return (
    <>
      <ul className="gm-jobs">
        {shown.map((card) => (
          <li key={card.requestId}>
            <JobCard
              card={card}
              placeName={card.locationId === undefined ? 'ส่วนกลาง' : context.placeNames.get(card.locationId)}
              now={context.now}
              calendar={context.calendar}
              showStatus={context.showStatus}
              sla={cardSla(card, context.now)}
              actions={cardActions(card, context.me)}
              saving={context.saving.has(card.requestId)}
              onAction={context.run}
            />
          </li>
        ))}
      </ul>
      {cards.length > GROUP_PREVIEW && (
        <button type="button" className="gm-group-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `แสดงแค่ ${GROUP_PREVIEW} งานแรก` : `ดูงานทั้งหมด ${cards.length} งาน`}
          <span className="gm-sr-only"> ({label})</span>
        </button>
      )}
    </>
  );
}

const awaitingCount = (group: BoardGroup) => (group.key === 'completed' ? cardsOf(group).filter((card) => card.closedAt === undefined).length : 0);

/** A group of the list, person and place views: its heading opens and closes it. */
function Group({
  group,
  heading,
  label,
  tone,
  context,
  startOpen,
  footer,
}: {
  readonly group: BoardGroup;
  readonly heading: ReactNode;
  readonly label: string;
  readonly tone?: string | undefined;
  readonly context: CardContext;
  readonly startOpen: boolean;
  readonly footer?: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const bodyId = useId();
  const awaiting = awaitingCount(group);
  const empty = group.cards.length === 0 && footer === undefined;
  const summary = (
    <>
      <span className="gm-group-name">{heading}</span>
      <span className="gm-group-count">{group.cards.length} งาน</span>
      {awaiting > 0 && <span className="gm-group-awaiting">รอยืนยัน {awaiting}</span>}
    </>
  );
  return (
    <section className="gm-group" data-testid="board-group" data-group={group.key} data-tone={tone} aria-label={label}>
      <h2 className="gm-group-head">
        {empty ? (
          <span className="gm-group-toggle">{summary}</span>
        ) : (
          <button type="button" className="gm-group-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            {summary}
            <Icon name="chevron-down" />
          </button>
        )}
      </h2>
      {!empty && (
        <div id={bodyId} className="gm-group-body" hidden={!open}>
          {open && (
            <>
              <Jobs group={group} context={context} label={label} />
              {footer}
            </>
          )}
        </div>
      )}
    </section>
  );
}

const closedFooter = (status: 'completed' | 'cancelled') => (
  <p className="gm-group-foot">
    7 วันล่าสุด ·{' '}
    <Link to={boardHistoryPath(status)}>
      ดู{status === 'completed' ? 'งานที่ปิดแล้ว' : 'งานที่ยกเลิก'}ทั้งหมด
    </Link>
  </p>
);

const statusTone = (status: string) => `status-${status.replaceAll('_', '-')}`;

/** Column view (A19): the open statuses side by side; the closed ones are folded until 1536px. */
function Columns({ groups, context }: { readonly groups: readonly BoardGroup[]; readonly context: CardContext }) {
  const five = useMinWidth(1536);
  const [unfolded, setUnfolded] = useState<string>();
  const lane = (group: BoardGroup) => {
    const status = group.key as RequestStatus;
    const awaiting = awaitingCount(group);
    return (
      <section key={group.key} className="gm-lane" data-testid="board-lane" data-group={group.key} data-tone={statusTone(status)} aria-labelledby={`gm-lane-${group.key}`}>
        <h2 className="gm-lane-head" id={`gm-lane-${group.key}`}>
          <StatusName status={status} />
          <span className="gm-group-count">{group.cards.length} งาน</span>
          {awaiting > 0 && <span className="gm-group-awaiting">รอยืนยัน {awaiting}</span>}
        </h2>
        {group.cards.length === 0 ? <p className="gm-lane-empty">ไม่มีงาน</p> : <Jobs group={group} context={context} label={STATUS_LABELS[status]} />}
        {isClosedKey(group.key) && closedFooter(group.key)}
      </section>
    );
  };
  const open = groups.filter((group) => !isClosedKey(group.key));
  const closed = groups.filter((group) => isClosedKey(group.key));
  const shown = closed.find((group) => group.key === unfolded);
  return (
    <>
      {!five && closed.length > 0 && (
        <div className="gm-folded" data-testid="board-folded">
          {closed.map((group) => {
            const awaiting = awaitingCount(group);
            return (
              <button key={group.key} type="button" className="gm-folded-lane" data-tone={statusTone(group.key)} aria-expanded={unfolded === group.key} onClick={() => setUnfolded(unfolded === group.key ? undefined : group.key)}>
                <StatusName status={group.key as RequestStatus} />
                <span className="gm-group-count">{group.cards.length} งาน</span>
                {awaiting > 0 && <span className="gm-group-awaiting">รอยืนยัน {awaiting}</span>}
                <Icon name="chevron-down" />
              </button>
            );
          })}
        </div>
      )}
      {!five && shown !== undefined && <div className="gm-unfolded">{lane(shown)}</div>}
      <div className={five && closed.length > 0 && open.length > 0 ? 'gm-lanes gm-lanes--five' : 'gm-lanes'} data-lanes={open.length}>
        {open.map(lane)}
        {five && closed.length > 0 && <div className="gm-lane-stack">{closed.map(lane)}</div>}
      </div>
    </>
  );
}

function QuickFilters({ quick, counts, onPick }: { readonly quick: BoardQuickFilter; readonly counts: Readonly<Record<BoardQuickFilter, string>>; readonly onPick: (quick: BoardQuickFilter) => void }) {
  const names: readonly (readonly [BoardQuickFilter, string])[] = [
    ['all', 'ทั้งหมด'],
    ['mine', 'ของฉัน'],
    ['unassigned', 'ยังไม่มอบหมาย'],
  ];
  return (
    <div className="gm-quick" role="group" aria-label="ตัวกรองเร็ว">
      {names.map(([key, name]) => (
        <button key={key} type="button" className="gm-chip" aria-pressed={quick === key} onClick={() => onPick(key)}>
          {name} <span className="gm-chip-count">{counts[key]}</span>
        </button>
      ))}
    </div>
  );
}

/** The chosen filters, each removable on its own. */
function ActiveFilters({ filter, places, people, onChange }: { readonly filter: BoardFilter; readonly places: readonly Place[]; readonly people: readonly FilterPerson[]; readonly onChange: (filter: BoardFilter) => void }) {
  if (activeFilterCount(filter) === 0) return null;
  const options = filterOptions(filter, places, people);
  const active = FILTER_FIELDS.filter((field): field is BoardFilterField => filter[field] !== undefined);
  return (
    <div className="gm-active-filters" role="group" aria-label="ตัวกรองที่ใช้อยู่">
      {active.map((field) => {
        const name = options[field].find(([value]) => value === filter[field])?.[1] ?? '';
        return (
          <button key={field} type="button" className="gm-chip gm-chip--remove" aria-label={`เอาตัวกรอง ${FILTER_LABELS[field]}: ${name} ออก`} onClick={() => onChange(withChoice(filter, field, undefined))}>
            <span>{name}</span>
            <Icon name="close" />
          </button>
        );
      })}
      <button type="button" className="gm-chip gm-chip--clear" onClick={() => onChange({ quick: filter.quick, text: filter.text })}>
        ล้างทั้งหมด
      </button>
    </div>
  );
}

const SECTION_WORDS: Readonly<Record<BoardSectionKey, string>> = { open: 'งานเปิด', awaiting: 'งานรอยืนยัน', closed: 'งานที่ปิดแล้ว', cancelled: 'งานที่ยกเลิก' };

export function BoardPage() {
  const { state: session } = useSession();
  const me = session.kind === 'active' ? session.personId : '';
  const board = useBoardFeed();
  const { places, calendar } = useBoardNames();
  const wide = useMinWidth(1024);
  const [saved] = useState(() => loadBoardState(sessionStorage, me));
  const [view, setView] = useState<BoardView>(saved.view);
  const [filter, setFilter] = useState<BoardFilter>(saved.filter);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  useEffect(() => saveBoardState(sessionStorage, me, { view, filter }), [me, view, filter]);

  const { cards, now } = board;
  const commands = useCardCommands(cards);
  const { sheet } = commands;
  const shownView: BoardView = !wide && view === 'columns' ? 'status' : view;
  const placeNames = useMemo(() => new Map(places.map((place) => [place.id, place.label])), [places]);
  const people = useMemo(() => {
    const known = new Map<string, string>();
    for (const card of cards) if (card.assigneeId !== undefined) known.set(card.assigneeId, card.assigneeLabel ?? 'ไม่ทราบชื่อ');
    return [...known].map(([id, label]): FilterPerson => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'th'));
  }, [cards]);
  const totals = useMemo(() => boardTotals(cards, now, me), [cards, now, me]);
  const groups = useMemo(
    () => groupBoard(cards, shownView === 'columns' ? 'status' : shownView, filter, { now, me, places: places.map((place) => place.id) }),
    [cards, shownView, filter, now, me, places],
  );
  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    filterButton.current?.focus();
  }, []);

  const notLive = useLasting(!board.live && !board.failed, board.ready ? NOT_LIVE_NOTICE_MS : FIRST_LOAD_NOTICE_MS);
  const moreOpen = board.more.includes('open');
  const count = (value: number) => `${value}${moreOpen ? '+' : ''}`;
  const filtered = filter.quick !== 'all' || filter.text.trim() !== '' || activeFilterCount(filter) > 0;
  const nothing = groups.every((group) => group.cards.length === 0);
  const clearAll = () => setFilter(NO_BOARD_FILTER);
  const context: CardContext = { now, calendar, placeNames, showStatus: shownView === 'person' || shownView === 'place', me, saving: commands.saving, run: commands.run };

  let body: ReactNode;
  if (!board.ready) {
    body = notLive ? (
      <PageState scene="offline" title="ยังเชื่อมต่อไม่ได้">
        งานจะแสดงเองเมื่อกลับมาออนไลน์
      </PageState>
    ) : (
      <div className="gm-board-loading" role="status">
        <span className="gm-skeleton" aria-hidden="true" />
        <span className="gm-skeleton" aria-hidden="true" />
        <span className="gm-skeleton" aria-hidden="true" />
        <span className="gm-sr-only">กำลังโหลดงาน</span>
      </div>
    );
  } else if (nothing && filtered && cards.length > 0) {
    body = (
      <PageState
        scene="search-empty"
        title="ไม่พบงานที่ตรงกับตัวกรอง"
        action={
          <button type="button" className="gm-btn gm-btn--secondary" onClick={clearAll}>
            ล้างคำค้นและตัวกรอง
          </button>
        }
      >
        {board.more.length > 0 ? 'ค้นเฉพาะงานที่โหลดแล้ว ลองโหลดเพิ่มหรือล้างตัวกรอง' : 'ลองเปลี่ยนคำค้นหรือล้างตัวกรอง'}
      </PageState>
    );
  } else if (cards.length === 0 && board.failed) {
    // Nothing loaded: the notice above says so; empty groups would read as “no jobs”.
    body = null;
  } else if (cards.length === 0) {
    body = (
      <PageState scene="no-jobs" title="ยังไม่มีงานในบอร์ด">
        งานใหม่จะแสดงที่นี่ทันทีที่มีคนเปิด
      </PageState>
    );
  } else if (shownView === 'columns') {
    body = <Columns groups={groups} context={context} />;
  } else {
    const byStatus = shownView === 'status';
    body = (
      <div className={byStatus ? 'gm-groups' : 'gm-groups gm-groups--lanes'} data-view={shownView}>
        {groups.map((group) => {
          const status = group.key as RequestStatus;
          const closed = byStatus && isClosedKey(group.key);
          const name =
            shownView === 'person'
              ? group.key === BOARD_NONE
                ? 'ยังไม่มอบหมาย'
                : `${group.label ?? 'ไม่ทราบชื่อ'}${group.key === me ? ' (ฉัน)' : ''}`
              : group.key === BOARD_NONE
                ? 'ส่วนกลาง'
                : (placeNames.get(group.key) ?? 'ไม่ทราบสถานที่');
          return (
            <Group
              // A status asked for in the filter opens by itself.
              key={`${shownView}:${group.key}:${filter.status ?? ''}`}
              group={group}
              label={byStatus ? STATUS_LABELS[status] : name}
              heading={byStatus ? <StatusName status={status} /> : name}
              tone={byStatus ? statusTone(group.key) : undefined}
              context={context}
              startOpen={!closed || filter.status !== undefined}
              footer={closed && isClosedKey(group.key) ? closedFooter(group.key) : undefined}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="gm-board">
      <div className="gm-page-head gm-board-head">
        <div>
          <h1 tabIndex={-1}>งานของทีม</h1>
          <p>
            <span data-testid="open-count">{board.ready ? `${count(totals.open)} งานเปิด` : 'กำลังโหลดงาน'}</span>
            {/* M01: only while no job has one; each card says its own. */}
            {board.ready && !cards.some((card) => card.sla !== undefined) && ' · ยังไม่กำหนด SLA'}
          </p>
        </div>
        <Link to={GM_CREATE_PATH} className="gm-btn gm-btn--primary gm-mobile-only" aria-label="สร้างงาน GM / เปิดแทน">
          <Icon name="plus" />
        </Link>
      </div>

      {wide && (
        <dl className="gm-tiles" data-testid="board-tiles">
          {(
            [
              ['งานที่เปิดอยู่', totals.open, 'open'],
              ['รอผู้อื่น', totals.waiting, 'waiting'],
              ['พักไว้ (Hold)', totals.onHold, 'on-hold'],
              ['ไม่ขยับเกิน 3 วันทำการ', totals.stale, 'stale'],
            ] as const
          ).map(([name, value, tile]) => (
            <div key={tile} className="gm-tile" data-tile={tile}>
              <dt>{name}</dt>
              <dd>{board.ready ? count(value) : '–'}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="gm-board-tools">
        <div className="gm-views" role="group" aria-label="มุมมอง">
          {(wide ? WIDE_VIEWS : NARROW_VIEWS).map((key) => (
            <button key={key} type="button" aria-pressed={shownView === key} onClick={() => setView(key)}>
              {wide && <Icon name={VIEW_LABELS[key].icon} />}
              {wide ? VIEW_LABELS[key].wide : VIEW_LABELS[key].narrow}
            </button>
          ))}
        </div>
        <div className="gm-board-find">
          <label className="gm-search">
            <Icon name="search" />
            <span className="gm-sr-only">ค้นหางานในบอร์ด (เลขงานหรือชื่องาน)</span>
            <input type="search" className="gm-input" placeholder="ค้นหาเลขหรือชื่องาน" autoComplete="off" value={filter.text} onChange={(event) => setFilter({ ...filter, text: event.target.value })} />
          </label>
          <button ref={filterButton} type="button" className="gm-btn gm-btn--secondary" aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>
            <Icon name="filter" />
            ตัวกรอง
            {activeFilterCount(filter) > 0 && <span className="gm-chip-count">{activeFilterCount(filter)}</span>}
          </button>
        </div>
        <QuickFilters
          quick={filter.quick}
          counts={{ all: board.ready ? count(totals.open) : '', mine: board.ready ? count(totals.mine) : '', unassigned: board.ready ? count(totals.unassigned) : '' }}
          onPick={(quick) => setFilter({ ...filter, quick })}
        />
        <ActiveFilters filter={filter} places={places} people={people} onChange={setFilter} />
      </div>

      {board.failed && (
        <div className="gm-notice gm-notice--warning" role="alert">
          <p>
            โหลดงานบางส่วนไม่สำเร็จ{board.syncedAt === undefined ? '' : ` ข้อมูลที่เห็นเป็นของ ${formatThaiDateTime(board.syncedAt)}`}
          </p>
          <div>
            <button type="button" className="gm-btn gm-btn--secondary" onClick={board.retry}>
              ลองใหม่
            </button>
          </div>
        </div>
      )}
      {notLive && board.ready && (
        <div className="gm-notice gm-notice--warning" role="status">
          <p>
            การเชื่อมต่อขาดหาย{board.syncedAt === undefined ? '' : ` ข้อมูลที่เห็นเป็นของ ${formatThaiDateTime(board.syncedAt)}`} จะอัปเดตเองเมื่อกลับมาออนไลน์
          </p>
        </div>
      )}

      {body}

      {board.ready && board.more.length > 0 && (
        <div className="gm-board-more">
          <p>ยังมี{board.more.map((section) => SECTION_WORDS[section]).join(' และ')}มากกว่าที่แสดง ตัวเลขและการค้นหานับเฉพาะงานที่โหลดแล้ว</p>
          <div className="gm-actions">
            {board.more.map((section) => (
              <button key={section} type="button" className="gm-btn gm-btn--secondary" disabled={board.loadingMore} onClick={() => board.loadMore(section)}>
                โหลด{SECTION_WORDS[section]}เพิ่ม
              </button>
            ))}
          </div>
        </div>
      )}

      <FilterSheet
        open={sheetOpen}
        filter={filter}
        places={places}
        people={people}
        onApply={(next) => {
          setFilter({ ...next, quick: filter.quick, text: filter.text });
          closeSheet();
        }}
        onClose={closeSheet}
      />
      {sheet !== undefined && (
        <ActionSheet
          key={`${sheet.kind}:${sheet.card.requestId}`}
          kind={sheet.kind}
          card={sheet.card}
          live={cards.find((card) => card.requestId === sheet.card.requestId)}
          me={me}
          placeNames={placeNames}
          onSaved={commands.saved}
          onClose={commands.closeSheet}
        />
      )}
      <Toast message={commands.toast} onClose={commands.closeToast} />
    </div>
  );
}

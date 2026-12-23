// M03 (D-TP-15, D-TP-57, design v3 A5) — the GM team's maintenance page: the jobs of ทรัพย์สิน & อาคาร live,
// by topic and then by place. The numbers on top are the jobs below: choosing one lists exactly those. Rows
// on a wide screen, the board's own cards below that; the commands are the board's (U04). GM only by the
// Rules — other people get ViewerMaintenancePage, which reads other data.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import {
  BOARD_NONE,
  MAINTENANCE_CATEGORY,
  NO_BOARD_FILTER,
  TOPICS,
  activeFilterCount,
  maintenanceView,
  type BoardFilter,
  type BoardFilterField,
  type MaintenanceCounts,
  type MaintenanceFocus,
  type MaintenanceTopic,
} from '@gm/domain';
import { formatThaiDateTime, type CalendarSnapshot, type Instant } from '@gm/time';
import { ActionSheet } from '../board/ActionSheets';
import { CardMenu } from '../board/CardMenu';
import { FeedLoading, FeedMore, FeedNotices, useNotLive } from '../board/FeedState';
import { ActiveFilters, FilterSheet, peopleOn } from '../board/FilterSheet';
import { JobCard, Owners } from '../board/JobCard';
import { cardActions } from '../board/actions';
import { MAINTENANCE_STATE_KEY, loadBoardState, saveBoardState } from '../board/board-state';
import { cardSignals, cardSla, jobAge, slaDetail, type GmCard } from '../board/gm-card';
import { useBoardFeed, useBoardNames, useUnread } from '../board/use-board';
import { searchedAt, useListMemory } from '../components/list-memory';
import { useCardCommands, type CardCommands } from '../board/use-commands';
import { ConfidentialBadge, PriorityBadge, SlaBadge, StatusBadge } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { Toast } from '../components/Toast';
import { useMinWidth } from '../components/use-min-width';
import { CreateTaskLink } from '../create/CreateTaskLink';
import { STATUS_LABELS } from '../labels';
import { TECHNICIANS_PATH, requestPath } from '../routes';
import { useSession } from '../session-context';

const FIELDS: readonly BoardFilterField[] = ['topic', 'locationId', 'priority', 'assigneeId', 'status'];

interface RowContext {
  readonly now: Instant;
  readonly calendar: CalendarSnapshot | undefined;
  readonly placeNames: ReadonlyMap<string, string>;
  readonly me: string;
  readonly saving: CardCommands['saving'];
  readonly run: CardCommands['run'];
  readonly unread: (card: GmCard) => boolean;
  readonly table: boolean;
}

/** “5 งาน · เกิน SLA 1 · พัก 1”: only what there is. */
function countsText(counts: MaintenanceCounts): string {
  const some = (label: string, value: number) => (value === 0 ? [] : [`${label} ${value}`]);
  return [`${counts.all} งาน`, ...some('เกิน SLA', counts.over), ...some('ใกล้ครบ', counts.near), ...some('พัก', counts.on_hold)].join(' · ');
}

function JobRow({ card, context: { now, calendar, me, saving, run, unread } }: { readonly card: GmCard; readonly context: RowContext }) {
  const busy = saving.has(card.requestId);
  const actions = cardActions(card, me);
  const signals = cardSignals(card, now, calendar, unread(card));
  const detail = slaDetail(card, now);
  const sla = cardSla(card, now);
  return (
    <tr data-testid="job-card" data-request={card.requestId} aria-busy={busy || undefined}>
      <th scope="row">
        <Link to={requestPath(card.requestId)} className="gm-mt-title">
          {card.title} <span className="gm-mt-number">{card.repairType === undefined ? card.number : `${card.number} · ${card.repairType}`}</span>
        </Link>
        {card.isConfidential && <ConfidentialBadge />}
      </th>
      <td>
        <PriorityBadge priority={card.priority} />
      </td>
      <td className={card.assigneeId === undefined ? 'gm-mt-muted' : undefined}>
        <Owners card={card} />
      </td>
      <td>{jobAge(card, now, calendar) ?? `ตั้งแต่ ${formatThaiDateTime(card.createdAt)}`}</td>
      <td>
        <span className="gm-mt-stack">
          {card.sla === undefined ? <span className="gm-mt-muted">ยังไม่กำหนด</span> : sla !== 'unset' && <SlaBadge state={sla} />}
          {detail !== undefined && <span>{detail}</span>}
        </span>
      </td>
      <td>
        <span className="gm-mt-stack">
          <StatusBadge status={card.status} />
          {signals.map((signal) => (
            <span key={signal.kind} className="gm-mt-signal" data-signal={signal.kind}>
              {signal.text}
            </span>
          ))}
          {busy && <span role="status">กำลังบันทึก…</span>}
        </span>
      </td>
      <td>{actions.length > 0 && <CardMenu number={card.number} actions={actions} busy={busy} onAction={(key) => run(key, card)} />}</td>
    </tr>
  );
}

function factsOf(card: GmCard, { now, calendar }: RowContext): readonly string[] {
  const age = jobAge(card, now, calendar);
  const detail = slaDetail(card, now);
  return [...(age === undefined ? [] : [`อายุงาน ${age}`]), ...(detail === undefined ? [] : [detail])];
}

function TopicSection({ topic, context }: { readonly topic: MaintenanceTopic<GmCard>; readonly context: RowContext }) {
  const name = topic.key === BOARD_NONE ? 'ยังไม่ระบุหัวข้อ' : TOPICS[topic.key].trelloName;
  const placeName = (key: string) => (key === BOARD_NONE ? 'ส่วนกลาง' : (context.placeNames.get(key) ?? 'ไม่ทราบสถานที่'));
  return (
    <details className="gm-mt-topic" data-testid="maintenance-topic" data-topic={topic.key} open>
      <summary>
        <h2>{name}</h2>
        <span className="gm-mt-muted">{countsText(topic.counts)}</span>
      </summary>
      {context.table ? (
        <table className="gm-mt-table" aria-label={`งาน ${name}`}>
          <thead>
            <tr>
              <th scope="col">งาน</th>
              <th scope="col">Priority</th>
              <th scope="col">ผู้รับผิดชอบ</th>
              <th scope="col">อายุงาน</th>
              <th scope="col">SLA</th>
              <th scope="col">สถานะ</th>
              <th scope="col">
                <span className="gm-sr-only">คำสั่ง</span>
              </th>
            </tr>
          </thead>
          {topic.places.map((place) => (
            <tbody key={place.key} data-testid="maintenance-place" data-place={place.key}>
              <tr className="gm-mt-place">
                <th scope="rowgroup" colSpan={7}>
                  <Icon name="location" /> {placeName(place.key)} <span className="gm-mt-muted">{countsText(place.counts)}</span>
                </th>
              </tr>
              {place.cards.map((card) => (
                <JobRow key={card.requestId} card={card} context={context} />
              ))}
            </tbody>
          ))}
        </table>
      ) : (
        topic.places.map((place) => (
          <section key={place.key} className="gm-mt-cards" data-testid="maintenance-place" data-place={place.key} aria-label={`${name} ${placeName(place.key)}`}>
            <p className="gm-mt-place">
              <Icon name="location" /> <strong>{placeName(place.key)}</strong> <span className="gm-mt-muted">{countsText(place.counts)}</span>
            </p>
            <ul className="gm-jobs">
              {place.cards.map((card) => (
                <li key={card.requestId}>
                  <JobCard
                    card={card}
                    placeName={undefined}
                    now={context.now}
                    calendar={context.calendar}
                    showStatus
                    sla={cardSla(card, context.now)}
                    facts={factsOf(card, context)}
                    actions={cardActions(card, context.me)}
                    saving={context.saving.has(card.requestId)}
                    unread={context.unread(card)}
                    onAction={context.run}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </details>
  );
}

export function MaintenancePage() {
  const { state: session } = useSession();
  const me = session.kind === 'active' ? session.personId : '';
  const board = useBoardFeed(MAINTENANCE_CATEGORY);
  const { places, calendar } = useBoardNames();
  const table = useMinWidth(1280);
  const { key } = useLocation();
  const [filter, setFilter] = useState<BoardFilter>(() => ({ ...loadBoardState(sessionStorage, me, MAINTENANCE_STATE_KEY).filter, text: searchedAt(key) }));
  const [focus, setFocus] = useState<MaintenanceFocus>('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  useEffect(() => saveBoardState(sessionStorage, me, { view: 'status', filter }, MAINTENANCE_STATE_KEY), [me, filter]);

  const { cards, now } = board;
  const commands = useCardCommands(cards);
  const unread = useUnread(cards);
  useListMemory(board.ready, filter.text);
  const { sheet } = commands;
  const notLive = useNotLive(board);
  const placeNames = useMemo(() => new Map(places.map((place) => [place.id, place.label])), [places]);
  const people = useMemo(() => peopleOn(cards), [cards]);
  const { counts, topics } = useMemo(
    () => maintenanceView(cards, filter, focus, { now, me, places: places.map((place) => place.id), slaOf: (card) => cardSla(card, now) }),
    [cards, filter, focus, now, me, places],
  );
  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    filterButton.current?.focus();
  }, []);

  const more = board.more.length > 0 ? '+' : '';
  const filtered = focus !== 'all' || activeFilterCount(filter) > 0;
  const tiles: readonly (readonly [MaintenanceFocus, string])[] = [
    ['all', filter.status === undefined ? 'งานเปิด' : STATUS_LABELS[filter.status]],
    ['over', 'เกิน SLA'],
    ['near', 'ใกล้ครบ SLA'],
    ['on_hold', 'พักไว้ (Hold)'],
  ];
  const context: RowContext = { now, calendar, placeNames, me, saving: commands.saving, run: commands.run, unread, table };

  let body: ReactNode;
  if (!board.ready) body = <FeedLoading notLive={notLive} />;
  else if (topics.length > 0) {
    body = topics.map((topic) => <TopicSection key={topic.key} topic={topic} context={context} />);
  } else if (filtered) {
    body = (
      <PageState
        scene="search-empty"
        title="ไม่พบงานที่ตรงกับตัวกรอง"
        action={
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            onClick={() => {
              setFocus('all');
              setFilter(NO_BOARD_FILTER);
            }}
          >
            ล้างตัวกรอง
          </button>
        }
      >
        {more === '' ? 'ลองเปลี่ยนหรือล้างตัวกรอง' : 'ตัวกรองดูเฉพาะงานที่โหลดแล้ว ลองโหลดเพิ่มหรือล้างตัวกรอง'}
      </PageState>
    );
  } else if (!board.failed) {
    // Refused: the notice says so; “no jobs” would be a guess.
    body = <PageState scene="no-jobs" title="ไม่มีงานซ่อมบำรุงที่เปิดอยู่" />;
  }

  return (
    <div className="gm-board gm-mt">
      <div className="gm-page-head gm-board-head">
        <div>
          <h1 tabIndex={-1}>งานซ่อมบำรุง</h1>
          <p>
            หมวดทรัพย์สิน & อาคาร ตามหัวข้อและสถานที่
            {board.ready && cards.length > 0 && !cards.some((card) => card.sla !== undefined) && ' · ยังไม่กำหนด SLA'}
          </p>
        </div>
        <CreateTaskLink className="gm-btn gm-btn--primary gm-mobile-only" iconOnly>
          <Icon name="plus" />
        </CreateTaskLink>
      </div>

      <div className="gm-mt-tiles" role="group" aria-label="สรุปและเลือกดู">
        {tiles.map(([key, name]) => (
          <button key={key} type="button" className="gm-mt-tile" data-tile={key} aria-pressed={focus === key} onClick={() => setFocus(key)}>
            <span>{name}</span> <strong>{board.ready ? `${counts[key]}${more}` : '–'}</strong>
          </button>
        ))}
      </div>

      <div className="gm-mt-tools">
        <button ref={filterButton} type="button" className="gm-btn gm-btn--secondary" aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>
          <Icon name="filter" />
          ตัวกรอง
          {activeFilterCount(filter) > 0 && <span className="gm-chip-count">{activeFilterCount(filter)}</span>}
        </button>
        <Link to={TECHNICIANS_PATH} className="gm-btn gm-btn--secondary">
          <Icon name="users" />
          ทะเบียนช่าง
        </Link>
        <ActiveFilters filter={filter} places={places} people={people} onChange={setFilter} />
      </div>

      <FeedNotices board={board} notLive={notLive} />
      {body}
      <FeedMore board={board} />

      <FilterSheet
        open={sheetOpen}
        filter={filter}
        places={places}
        people={people}
        fields={FIELDS}
        category={MAINTENANCE_CATEGORY}
        onApply={(next) => {
          setFilter(next);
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

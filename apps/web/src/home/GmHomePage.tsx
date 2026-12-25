// U08 (UI-02, SC-9, D-TP-69, design v3 A2) — the GM team's home page: the numbers of the board, the jobs behind the one
// that is chosen (my own first), and the team — where each GM is, what they are doing, how much they have. Everything
// is counted from the board's own live jobs, so the numbers are the board's. GM only by the Rules.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { NO_BOARD_FILTER, REPAIR_TOPIC, homeView, type BoardFilter, type HomeList } from '@gm/domain';
import { formatThaiDateTime } from '@gm/time';
import hello from '../assets/scenes/hello.webp';
import { ActionSheet } from '../board/ActionSheets';
import { FeedLoading, FeedMore, FeedNotices, useNotLive } from '../board/FeedState';
import { JobCard, ownerInitial } from '../board/JobCard';
import { cardActions } from '../board/actions';
import { saveBoardState, type BoardView } from '../board/board-state';
import { readGmMembers, type Place } from '../board/firestore-source';
import { cardSla } from '../board/gm-card';
import { CommandSender } from '../board/send-command';
import { ReadFailed, useRead } from '../board/sheet-parts';
import { useBoardFeed, useBoardNames, useUnread } from '../board/use-board';
import { postProfile, useCardCommands, type CardCommands } from '../board/use-commands';
import { Icon } from '../components/Icon';
import { useKeptState, useListMemory } from '../components/list-memory';
import { PageState } from '../components/PageState';
import { Toast } from '../components/Toast';
import { CreateTaskLink } from '../create/CreateTaskLink';
import { BOARD_PATH, requestPath } from '../routes';
import { useSession } from '../session-context';
import { PresenceSheet, profileErrorText } from './PresenceSheet';
import { useGmProfiles, type GmProfiles } from './profile-source';
import { teamRows, type TeamRow } from './team-rows';

/** A list shows this many jobs until “ดูทั้งหมด”, so that the team below it is never out of reach. */
const SHOWN_FIRST = 10;

const LISTS: Readonly<Record<HomeList, { readonly name: string; readonly title: string; readonly empty: string; /** What the board shows for it, where the board can. */ readonly filter?: Partial<BoardFilter> }>> = {
  open: { name: 'งานที่เปิดอยู่', title: 'งานที่เปิดอยู่ทั้งหมด', empty: 'ไม่มีงานที่เปิดอยู่', filter: {} },
  mine: { name: 'งานของฉัน', title: 'งานของฉันที่ต้องจัดการ', empty: 'ตอนนี้ไม่มีงานของคุณที่เปิดอยู่', filter: { quick: 'mine' } },
  near: { name: 'ใกล้ครบ SLA', title: 'งานใกล้ครบ SLA', empty: 'ไม่มีงานใกล้ครบ SLA' },
  over: { name: 'เกิน SLA', title: 'งานเกิน SLA', empty: 'ไม่มีงานเกิน SLA' },
  waiting: { name: 'รอผู้อื่น', title: 'งานที่รอผู้อื่น', empty: 'ไม่มีงานที่รอผู้อื่น', filter: { status: 'waiting' } },
  on_hold: { name: 'พักไว้', title: 'งานที่พักไว้', empty: 'ไม่มีงานที่พักไว้', filter: { status: 'on_hold' } },
  unassigned: { name: 'ยังไม่มอบหมาย', title: 'งานที่ยังไม่มอบหมาย', empty: 'ทุกงานมีผู้รับผิดชอบแล้ว', filter: { quick: 'unassigned' } },
  stale: { name: 'ไม่ขยับ', title: 'งานที่ไม่ขยับ', empty: 'ไม่มีงานที่ไม่ขยับ' },
  repair: { name: 'งานซ่อมค้าง', title: 'งานซ่อมที่ยังไม่เสร็จ', empty: 'ไม่มีงานซ่อมค้าง', filter: { topic: REPAIR_TOPIC } },
};
const CHIPS = ['waiting', 'on_hold', 'unassigned', 'stale', 'repair'] as const satisfies readonly HomeList[];

export function GmHomePage({ quickLinks }: { readonly quickLinks?: ReactNode }) {
  const { state: session } = useSession();
  const me = session.kind === 'active' ? session.personId : '';
  const board = useBoardFeed();
  const { places, calendar } = useBoardNames();
  const members = useRead(readGmMembers);
  const team = useGmProfiles();
  // Back from a job: the same list, as long as it was, at the same place (G01).
  const [chosen, setChosen] = useKeptState<HomeList>('home:list', 'mine');
  const [all, setAll] = useKeptState('home:all', false);
  useListMemory(board.ready, undefined);
  const { cards, now } = board;
  const commands = useCardCommands(cards);
  const unread = useUnread(cards);
  const notLive = useNotLive(board);
  const placeNames = useMemo(() => new Map(places.map((place) => [place.id, place.label])), [places]);
  const { lists, loads } = useMemo(() => homeView(cards, { now, me, slaOf: (card) => cardSla(card, now) }), [cards, now, me]);
  const rows = useMemo(() => teamRows({ members: members.data, loads, profiles: team.profiles, cards, placeNames, me, now }), [members.data, loads, team.profiles, cards, placeNames, me, now]);

  // The open jobs beyond the loaded part are in no number yet: “+” says so.
  const more = board.more.includes('open') ? '+' : '';
  const count = (key: HomeList) => (board.ready ? `${lists[key].length}${more}` : '–');
  const noSla = board.ready && lists.open.length > 0 && !cards.some((card) => card.sla !== undefined);
  const list = useRef<HTMLElement>(null);
  const choose = (key: HomeList) => {
    setChosen(key);
    setAll(false);
    // On a small phone the list is below the screen: without this a tap would seem to do nothing.
    requestAnimationFrame(() => {
      if ((list.current?.getBoundingClientRect().top ?? 0) > window.innerHeight * 0.75) list.current?.scrollIntoView({ block: 'start' });
    });
  };
  const tile = (key: HomeList, className: string) => (
    <button key={key} type="button" className={className} data-tile={key} aria-pressed={chosen === key} onClick={() => choose(key)}>
      <span>{LISTS[key].name}</span> <strong>{count(key)}</strong>
    </button>
  );
  const jobs = lists[chosen];
  const shown = all ? jobs : jobs.slice(0, SHOWN_FIRST);
  const { sheet } = commands;

  return (
    <div className="gm-board gm-home">
      <div className="gm-page-head gm-board-head">
        <div>
          <h1 tabIndex={-1}>ภาพรวมงาน GM</h1>
          <p>
            <time dateTime={new Date(now).toISOString()} data-testid="today">
              {formatThaiDateTime(now)}
            </time>
          </p>
        </div>
        <CreateTaskLink className="gm-btn gm-btn--primary gm-mobile-only" iconOnly>
          <Icon name="plus" />
        </CreateTaskLink>
      </div>

      <FeedNotices board={board} notLive={notLive} />

      <div className="gm-home-summary" role="group" aria-label="สรุปและเลือกดู">
        <div className="gm-home-main">
          {tile('open', 'gm-home-tile')}
          {tile('mine', 'gm-home-tile')}
        </div>
        {tile('near', 'gm-home-tile')}
        {tile('over', 'gm-home-tile')}
        <div className="gm-home-hub">
          <p>
            <span>HUB · น้องฮับ</span>
            <strong>{!board.ready ? 'กำลังดูงานให้อยู่นะ' : lists.mine.length === 0 ? 'วันนี้ไม่มีงานค้างของคุณ' : `วันนี้มี ${count('mine')} งานของคุณนะ`}</strong>
          </p>
          <img src={hello} alt="" width="512" height="512" />
        </div>
        <div className="gm-home-chips">{CHIPS.map((key) => tile(key, 'gm-chip gm-home-chip'))}</div>
      </div>
      {noSla && <p className="gm-mt-muted">ยังไม่มีงานที่กำหนด SLA ตัวเลขใกล้ครบและเกิน SLA จึงเป็น 0</p>}

      <div className="gm-home-columns">
        <section ref={list} className="gm-home-section" aria-labelledby="home-jobs" data-testid="home-jobs" data-list={chosen}>
          <div className="gm-home-head">
            <h2 id="home-jobs" aria-live="polite">
              {LISTS[chosen].title}
              {board.ready && <span className="gm-mt-muted"> {count(chosen)} งาน</span>}
            </h2>
            {LISTS[chosen].filter !== undefined && (
              <BoardLink me={me} filter={LISTS[chosen].filter} view="status">
                เปิดในบอร์ด
              </BoardLink>
            )}
          </div>
          {!board.ready ? (
            <FeedLoading notLive={notLive} />
          ) : jobs.length === 0 ? (
            !board.failed && (
              <PageState scene={chosen === 'open' || chosen === 'mine' ? 'no-jobs' : 'all-done'} title={LISTS[chosen].empty}>
                {more !== '' && 'นับเฉพาะงานที่โหลดแล้ว'}
              </PageState>
            )
          ) : (
            <>
              <ul className="gm-jobs">
                {shown.map((card) => (
                  <li key={card.requestId}>
                    <JobCard
                      card={card}
                      placeName={card.locationId === undefined ? undefined : placeNames.get(card.locationId)}
                      now={now}
                      calendar={calendar}
                      showStatus
                      sla={cardSla(card, now)}
                      actions={cardActions(card, me)}
                      saving={commands.saving.has(card.requestId)}
                      unread={unread(card)}
                      onAction={commands.run}
                    />
                  </li>
                ))}
              </ul>
              {shown.length < jobs.length && (
                <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setAll(true)}>
                  ดูทั้งหมด {count(chosen)} งาน
                </button>
              )}
            </>
          )}
          <FeedMore board={board} />
        </section>

        <section className="gm-home-section" aria-labelledby="home-team" data-testid="home-team">
          <div className="gm-home-head">
            <h2 id="home-team">ทีม GM ตอนนี้</h2>
            <BoardLink me={me} filter={{}} view="person">
              เปิดบอร์ดตามผู้รับผิดชอบ
            </BoardLink>
          </div>
          {members.failed && <ReadFailed onRetry={members.retry}>โหลดรายชื่อ GM ไม่สำเร็จ</ReadFailed>}
          {team.failed && <ReadFailed onRetry={team.retry}>โหลดสถานะของทีมไม่สำเร็จ</ReadFailed>}
          <Team rows={rows} me={me} more={more} ready={board.ready && (members.data !== undefined || members.failed)} team={team} places={places} say={commands.say} />
        </section>
      </div>
      {quickLinks}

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

/** The board opens as this link says, by the choice it keeps for this person (D-TP-48); the address names nobody. */
function BoardLink({ me, filter, view, children }: { readonly me: string; readonly filter: Partial<BoardFilter>; readonly view: BoardView; readonly children: string }) {
  return (
    <Link to={BOARD_PATH} className="gm-home-link" onClick={() => saveBoardState(sessionStorage, me, { view, filter: { ...NO_BOARD_FILTER, ...filter } })}>
      {children}
    </Link>
  );
}

function Team({ rows, me, more, ready, team, places, say }: { readonly rows: readonly TeamRow[]; readonly me: string; readonly more: string; readonly ready: boolean; readonly team: GmProfiles; readonly places: readonly Place[]; readonly say: CardCommands['say'] }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sender] = useState(() => new CommandSender(postProfile));
  const close = useCallback(() => setEditing(false), []);
  const unpin = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await sender.send({ type: 'clear_focus', payload: {} });
      say('success', 'เลิกปักงานแล้ว');
    } catch (error) {
      say('error', profileErrorText(error), () => void unpin());
    }
    setBusy(false);
  };
  if (!ready) return <p role="status">กำลังโหลดทีม GM</p>;
  const most = Math.max(1, ...rows.map((row) => row.open));
  return (
    <>
      <ul className="gm-home-team">
        {rows.map((row) => {
          const { key, name, open, over, presence, work } = row;
          return (
            <li key={key} data-testid="team-row" data-person={key}>
              <span className="gm-job-avatar gm-home-avatar" aria-hidden="true">
                {(name === undefined ? undefined : ownerInitial(name)) ?? '–'}
              </span>
              <div className="gm-home-who">
                <strong>
                  {name ?? 'ยังไม่มอบหมาย'}
                  {key === me && ' (คุณ)'}
                </strong>
                {presence !== undefined && (
                  <span className={presence.away ? 'gm-home-away' : 'gm-mt-muted'}>
                    {presence.text}
                    {presence.detail !== undefined && <span className="gm-mt-muted"> · {presence.detail}</span>}
                  </span>
                )}
                {work !== undefined && (
                  <span data-testid="current-work" data-work={work.kind}>
                    {'requestId' in work ? (
                      <>
                        {work.kind === 'pinned' ? 'กำลังทำ' : 'งานล่าสุด'}: <Link to={requestPath(work.requestId)}>{work.summaryTitle}</Link>
                      </>
                    ) : (
                      <span className="gm-mt-muted">{work.label}</span>
                    )}
                  </span>
                )}
              </div>
              <p className="gm-home-load">
                <strong>
                  {open}
                  {more}
                </strong>{' '}
                <span className="gm-sr-only">งาน</span>
                {over > 0 && <span className="gm-home-late">เกิน SLA {over}</span>}
              </p>
              <span className="gm-home-bar" aria-hidden="true">
                <span style={{ width: `${((open - over) / most) * 100}%` }} />
                <span data-late style={{ width: `${(over / most) * 100}%` }} />
              </span>
              {key === me && presence !== undefined && (
                <div className="gm-home-mine">
                  <button type="button" className="gm-btn gm-btn--secondary" aria-haspopup="dialog" onClick={() => setEditing(true)}>
                    เปลี่ยนสถานะ
                  </button>
                  {work?.kind === 'pinned' && (
                    <button type="button" className="gm-btn gm-btn--secondary" aria-disabled={busy || undefined} onClick={() => void unpin()}>
                      เลิกปักงาน
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <PresenceSheet
          profile={team.profiles?.get(me)}
          places={places}
          onSaved={(text) => {
            close();
            say('success', text);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

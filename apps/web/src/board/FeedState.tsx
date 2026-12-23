// U03 (split off for M03) — what a page says about the live data it shows: still loading, partly refused,
// offline, or more than is loaded. Nothing is ever cut silently.
import type { BoardSectionKey } from '@gm/contracts';
import { formatThaiDateTime } from '@gm/time';
import { PageState } from '../components/PageState';
import { useLasting, type BoardData } from './use-board';

const NOT_LIVE_NOTICE_MS = 4_000;
/** The first answer may take longer on a slow line; Firestore itself gives up waiting after 10 seconds. */
const FIRST_LOAD_NOTICE_MS = 10_000;

export function useNotLive(board: BoardData): boolean {
  return useLasting(!board.live && !board.failed, board.ready ? NOT_LIVE_NOTICE_MS : FIRST_LOAD_NOTICE_MS);
}

export function FeedLoading({ notLive }: { readonly notLive: boolean }) {
  return notLive ? (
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
}

export function FeedNotices({ board, notLive }: { readonly board: BoardData; readonly notLive: boolean }) {
  return (
    <>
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
    </>
  );
}

const SECTION_WORDS: Readonly<Record<BoardSectionKey, string>> = { open: 'งานเปิด', awaiting: 'งานรอยืนยัน', closed: 'งานที่ปิดแล้ว', cancelled: 'งานที่ยกเลิก' };

export function FeedMore({ board }: { readonly board: BoardData }) {
  if (!board.ready || board.more.length === 0) return null;
  return (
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
  );
}

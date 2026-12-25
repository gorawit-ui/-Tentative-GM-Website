// Y02 (D-TP-52) — the Trello cards of a job, for GM: one per board of its owners, why one is missing, and the word a
// GM gives before a confidential job gets a card on a second board, or (Y04) any job a new one for a card that is gone. Y03: what was changed on a card and is not in the job. A job in OSS never waits for any of this.
import type { JobCardViewState, JobDetailView, JobTrelloView } from '@gm/contracts';
import { trelloWaits } from './trello-waits';
import { Problem, Section, usePageCommand } from './JobParts';

const STATES: Readonly<Record<Exclude<JobCardViewState, 'planned'>, string>> = {
  on_board: 'มีการ์ดแล้ว',
  needs_confirmation: 'งานลับ: รอทีม GM ยืนยันก่อนสร้างการ์ดบนบอร์ดนี้',
  not_ready: 'ยังสร้างการ์ดไม่ได้ บอร์ดนี้ตั้งค่า label หรือ list รับงานไม่ครบ แจ้ง GM Admin',
  off: 'บอร์ดนี้ปิดใช้อยู่ ระบบไม่ส่งข้อมูลไป',
  lost: 'หาการ์ดบนบอร์ดนี้ไม่เจอ อาจถูกลบหรือย้ายไปบอร์ดที่ระบบไม่ได้ใช้ ระบบไม่สร้างใหม่ให้เอง',
};

/** A card that can be made is made at the next round, or once the job changes when none is due. */
const PLANNED: Readonly<Record<JobTrelloView['sync'], string>> = {
  waiting: 'ยังไม่มีการ์ด ระบบจะสร้างในรอบส่งถัดไป',
  done: 'ยังไม่มีการ์ด ระบบจะสร้างเมื่องานนี้เปลี่ยนอีกครั้ง หรือในรอบตรวจทุกคืน',
  failed: 'ยังไม่มีการ์ด',
};

/** What is said of the job as a whole; nothing when the cards say it all. */
function overall({ cards, sync, no_board: noBoard }: JobTrelloView): string | undefined {
  if (sync === 'failed') return 'ส่งไป Trello ไม่สำเร็จหลังลองครบทุกครั้ง งานในระบบนี้ไม่กระทบ ระบบจะลองใหม่เมื่องานนี้เปลี่ยนอีกครั้ง หรือในรอบตรวจทุกคืน';
  if (sync === 'waiting' && cards.some((card) => card.state === 'on_board')) return 'มีการเปลี่ยนแปลงที่รอซิงก์กับ Trello';
  if (cards.length > 0) return undefined;
  return noBoard ? 'ยังไม่มีการ์ด เพราะผู้รับผิดชอบยังไม่มีบอร์ด Trello ในระบบ' : 'งานนี้ไม่มีการ์ดบน Trello';
}

export function TrelloSection({ view, trello, onSaved }: { readonly view: JobDetailView; readonly trello: JobTrelloView; readonly onSaved: () => void }) {
  const command = usePageCommand(view.request_number, onSaved);
  const says = overall(trello);
  return (
    <Section title="การ์ด Trello" id="job-trello">
      {says !== undefined && <p className={trello.sync === 'failed' ? 'gm-notice gm-notice--warning' : 'gm-job-when'}>{says}</p>}
      {trello.cards.length > 0 && (
        <ul className="gm-job-list">
          {trello.cards.map((card) => (
            <li key={card.board_id} data-testid="job-card-board" data-state={card.state}>
              <strong>{card.board_name}</strong>
              <span>{card.state === 'planned' ? PLANNED[trello.sync] : STATES[card.state]}</span>
              {trelloWaits(card).map((line) => (
                <p key={line} className="gm-notice gm-notice--warning" data-testid="card-waits">
                  {line}
                </p>
              ))}
              {(card.state === 'needs_confirmation' || card.state === 'lost') && (
                <>
                  {view.is_confidential && <span className="gm-job-when">ทุกคนบนบอร์ดจะเห็นว่ามีงานนี้ แต่เห็นแค่ “งานภายใน” กับเลขงาน ไม่เห็นชื่อเรื่องหรือรายละเอียด</span>}
                  <button type="button" className="gm-btn gm-btn--secondary" aria-disabled={command.busy || undefined} onClick={() => void command.send({ type: 'allow_card_board', payload: { request_id: view.request_id, board_id: card.board_id } })}>
                    {command.busy ? 'กำลังบันทึก…' : card.state === 'lost' ? 'สร้างการ์ดใหม่บนบอร์ดนี้' : 'สร้างการ์ดบนบอร์ดนี้'}
                    <span className="gm-sr-only"> {card.board_name}</span>
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Problem text={command.problem} />
    </Section>
  );
}

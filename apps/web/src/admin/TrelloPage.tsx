// U09 — `/admin/trello` (B4, D-TP-10/13/29/30, FU-64): the boards with how complete their labels are and whose
// cards go there, which Trello member each person is, and who still waits for the right to read a confidential
// job. GM Admin only, by the API. Nothing here talks to Trello: the sync that will use this comes later (Y).
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import type { AdminPendingGrantView, AdminTrelloBoardView, AdminTrelloPersonView, AdminTrelloView } from '@gm/contracts';
import { LABEL_MASTER } from '@gm/domain';
import { formatThaiDateTime } from '@gm/time';
import { Toast, type ToastMessage } from '../components/Toast';
import { PROBLEMS, trelloWaits } from '../job/trello-waits';
import { requestPath } from '../routes';
import { adminCommand, adminErrorText, getTrello } from './api';
import { ActiveBadge, AdminHead, ConfirmDialog, LoadFailed, Loading, useAdminData, useWide } from './common';
import type { TrelloBoardFile, TrelloMember } from './trello-form';
import { FindPersonSheet, GrantSheet, InboxSheet, LabelsSheet, MemberSheet, OwnersSheet, RegisterSheet, RenameSheet, type MemberTarget } from './TrelloSheets';

type Open =
  | { readonly kind: 'register' | 'find' }
  | { readonly kind: 'labels' | 'owners' | 'inbox' | 'rename' | 'close'; readonly boardId: string }
  | { readonly kind: 'member'; readonly person: MemberTarget }
  | { readonly kind: 'grant'; readonly job: AdminPendingGrantView };

function Board({ board, names, onOpen, onActivate }: { readonly board: AdminTrelloBoardView; readonly names: ReadonlyMap<string, string>; readonly onOpen: (open: Open) => void; readonly onActivate: () => void }) {
  const { board_id: boardId, missing_label_count: missing, owner_person_ids: owners } = board;
  const of = <span className="gm-sr-only"> ของบอร์ด {board.name}</span>;
  return (
    <li className="gm-admin-card" data-testid="trello-board">
      <div className="gm-admin-card-head">
        <h3>{board.name}</h3>
        <ActiveBadge active={board.active} />
      </div>
      <p>
        <span className={`gm-badge ${missing === 0 ? 'gm-badge--ok' : 'gm-badge--muted'}`}>{missing === 0 ? 'label ครบ' : `ยังขาด ${missing} label`}</span> {`จับคู่แล้ว ${LABEL_MASTER.length - missing} จาก ${LABEL_MASTER.length}`}
      </p>
      {missing > 0 && missing < LABEL_MASTER.length && (
        <details className="gm-trello-missing">
          <summary>label ที่ยังขาด</summary>
          <p>
            {LABEL_MASTER.filter((label) => !Object.hasOwn(board.label_ids, label.code))
              .map((label) => label.trelloName)
              .join(', ')}
          </p>
        </details>
      )}
      {board.label_alerts.length > 0 && (
        <p className="gm-notice gm-notice--warning" data-testid="label-alerts">
          {`label ที่จับคู่ไว้ถูกแก้บน Trello: ${board.label_alerts.map(({ code, alert }) => `${LABEL_MASTER.find((label) => label.code === code)?.trelloName ?? code} (${alert === 'deleted' ? 'ถูกลบ' : 'เปลี่ยนชื่อ'})`).join(', ')} ตรวจแล้วบันทึกการจับคู่อีกครั้ง`}
        </p>
      )}
      <p>{owners.length === 0 ? 'ยังไม่มีคนที่ใช้บอร์ดนี้เป็นบอร์ดเริ่มต้น' : `บอร์ดเริ่มต้นของ ${owners.map((id) => names.get(id) ?? id).join(', ')}`}</p>
      <p>
        <span className={`gm-badge ${board.inbox_list_id === undefined ? 'gm-badge--muted' : 'gm-badge--ok'}`}>{board.inbox_list_id === undefined ? 'ยังไม่ตั้ง list รับงาน' : 'ตั้ง list รับงานแล้ว'}</span>
        {board.inbox_list_id === undefined && ' ระบบจะยังไม่สร้างการ์ดบนบอร์ดนี้'}
      </p>
      <p className="gm-admin-muted gm-trello-id">ID {boardId}</p>
      <div className="gm-admin-row-buttons">
        <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onOpen({ kind: 'labels', boardId })}>
          จับคู่ label{of}
        </button>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onOpen({ kind: 'owners', boardId })}>
          คนที่ใช้{of}
        </button>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onOpen({ kind: 'inbox', boardId })}>
          list รับงาน{of}
        </button>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onOpen({ kind: 'rename', boardId })}>
          แก้ชื่อ{of}
        </button>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={() => (board.active ? onOpen({ kind: 'close', boardId }) : onActivate())}>
          {board.active ? 'ปิดใช้' : 'เปิดใช้'}
          {of}
        </button>
      </div>
    </li>
  );
}

function Members({ people, members, onOpen }: { readonly people: readonly AdminTrelloPersonView[]; readonly members: readonly TrelloMember[]; readonly onOpen: (open: Open) => void }) {
  const wide = useWide();
  const bound = (person: AdminTrelloPersonView) => {
    if (person.trello_member_id === undefined) return <span className="gm-badge gm-badge--muted">ยังไม่ผูก</span>;
    const member = members.find((candidate) => candidate.id === person.trello_member_id);
    return (
      <span>
        <span className="gm-badge gm-badge--ok">ผูกแล้ว</span> {member === undefined ? <span className="gm-trello-id">{`ID …${person.trello_member_id.slice(-6)}`}</span> : member.name || member.username}
      </span>
    );
  };
  const about = (person: AdminTrelloPersonView) => `${person.is_gm ? 'ทีม GM' : 'นอกทีม GM'}${person.active ? '' : ' ปิดบัญชีแล้ว'}`;
  const button = (person: AdminTrelloPersonView) => (
    <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onOpen({ kind: 'member', person })}>
      {person.trello_member_id === undefined ? 'ผูก' : 'เปลี่ยน'}
      <span className="gm-sr-only">สมาชิก Trello ของ {person.name}</span>
    </button>
  );
  if (!wide)
    return (
      <ul className="gm-admin-cards">
        {people.map((person) => (
          <li key={person.person_id} className="gm-admin-card" data-testid="trello-person">
            <div className="gm-admin-card-head">
              <strong>{person.name}</strong>
              {bound(person)}
            </div>
            <p className="gm-admin-muted">
              {person.person_id} · {about(person)}
            </p>
            <div className="gm-admin-row-buttons">{button(person)}</div>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="gm-admin-panel">
      <table className="gm-admin-table" aria-label="คนในระบบกับสมาชิก Trello">
        <thead>
          <tr>
            <th scope="col">ชื่อ</th>
            <th scope="col">ทีม</th>
            <th scope="col">สมาชิก Trello</th>
            <th scope="col">
              <span className="gm-sr-only">แก้ไข</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.person_id} data-testid="trello-person">
              <td>
                {person.name}
                <br />
                <span className="gm-admin-muted">{person.person_id}</span>
              </td>
              <td>{about(person)}</td>
              <td>{bound(person)}</td>
              <td>{button(person)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Registry({ registry, reload }: { readonly registry: AdminTrelloView; readonly reload: () => Promise<void> }) {
  const [open, setOpen] = useState<Open>();
  const [toast, setToast] = useState<ToastMessage>();
  // Read from the Admin's own files while the page is open; never stored, never sent.
  const [files, setFiles] = useState<ReadonlyMap<string, TrelloBoardFile>>(new Map());
  const close = useCallback(() => setOpen(undefined), []);
  const closeToast = useCallback(() => setToast(undefined), []);
  const say = (tone: ToastMessage['tone'], text: string) => setToast((before) => ({ id: (before?.id ?? 0) + 1, tone, text }));
  const saved = (text: string) => {
    close();
    say('success', text);
    void reload();
  };
  const keep = (file: TrelloBoardFile) => setFiles((before) => new Map(before).set(file.id, file));
  const activate = async (board: AdminTrelloBoardView, active: boolean) => {
    try {
      await adminCommand('set_board_active', { board_id: board.board_id, active });
      saved(active ? `เปิดใช้บอร์ด ${board.name} แล้ว` : `ปิดใช้บอร์ด ${board.name} แล้ว`);
    } catch (error) {
      close();
      say('error', adminErrorText(error));
    }
  };

  const { boards, people, pending_grants: pending } = registry;
  const names = new Map(people.map((person) => [person.person_id, person.name]));
  const members = [...new Map([...files.values()].flatMap((file) => file.members.map((member) => [member.id, member] as const))).values()];
  const listed = people.filter((person) => person.trello_member_id !== undefined || (person.is_gm && person.active));
  const team = listed.filter((person) => person.is_gm && person.active);
  const board = open !== undefined && 'boardId' in open ? boards.find((candidate) => candidate.board_id === open.boardId) : undefined;
  return (
    <div className="gm-admin-sections">
      <section className="gm-admin-stack" aria-labelledby="trello-boards">
        <div className="gm-trello-head">
          <h2 id="trello-boards">บอร์ด</h2>
          <button type="button" className="gm-btn gm-btn--primary" onClick={() => setOpen({ kind: 'register' })}>
            เพิ่มบอร์ด
          </button>
        </div>
        {boards.length === 0 ? (
          <div className="gm-admin-empty">
            <strong>ยังไม่มีบอร์ด</strong>
            <p>เพิ่มบอร์ดของทีม GM แล้วจับคู่ label ของแต่ละบอร์ดกับ label กลาง {LABEL_MASTER.length} ตัว</p>
          </div>
        ) : (
          <ul className="gm-admin-cards gm-trello-boards">
            {boards.map((item) => (
              <Board key={item.board_id} board={item} names={names} onOpen={setOpen} onActivate={() => void activate(item, true)} />
            ))}
          </ul>
        )}
      </section>

      <section className="gm-admin-stack" aria-labelledby="trello-attention">
        <h2 id="trello-attention">การ์ดที่รอแก้</h2>
        <p className="gm-admin-muted">สิ่งที่คนแก้บนการ์ดแล้วระบบนำเข้างานไม่ได้ การ์ดยังอยู่ตามที่แก้ไว้ และรายการจะหายเองเมื่อแก้แล้ว</p>
        {registry.attention.length === 0 ? (
          <p>ไม่มีการ์ดที่รอแก้</p>
        ) : (
          <ul className="gm-admin-cards">
            {registry.attention.map((job) => (
              <li key={job.request_id} className="gm-admin-card" data-testid="card-attention">
                <div className="gm-admin-card-head">
                  <Link className="gm-text-link" to={requestPath(job.request_id)}>
                    {job.request_number} {job.summary_title}
                  </Link>
                </div>
                {job.cards.flatMap((card) => trelloWaits(card).map((line) => <p key={`${card.board_name} ${line}`}>{`${card.board_name}: ${line}`}</p>))}
              </li>
            ))}
          </ul>
        )}
        {registry.attention_more && <p className="gm-notice gm-notice--warning">มีมากกว่าที่แสดงในครั้งเดียว แก้รายการข้างบนแล้วที่เหลือจะขึ้นมา</p>}
      </section>

      <section className="gm-admin-stack" aria-labelledby="trello-unclassified">
        <h2 id="trello-unclassified">การ์ดที่ยังไม่ระบุประเภท</h2>
        <p className="gm-admin-muted">การ์ดที่ติดหมวดหรือหัวข้อแล้ว แต่ label ขัดกันจนระบบไม่รู้ว่าเป็นงานอะไร จึงยังไม่เป็นงาน แก้บน Trello แล้วการ์ดจะเข้ามาเป็นงานเอง</p>
        {registry.unclassified.length === 0 ? (
          <p>ไม่มีการ์ดที่ต้องแก้</p>
        ) : (
          <ul className="gm-admin-cards">
            {registry.unclassified.map((card) => (
              <li key={card.card_id} className="gm-admin-card" data-testid="card-unclassified">
                <div className="gm-admin-card-head">
                  <strong>{card.title ?? (card.is_confidential ? 'การ์ดลับ (ไม่แสดงชื่อ)' : 'การ์ดที่ไม่มีชื่อ')}</strong>
                </div>
                <p className="gm-admin-muted">{`บอร์ด ${card.board_name} พบเมื่อ ${formatThaiDateTime(card.found_at)}`}</p>
                {card.problems.map((problem) => (
                  <p key={problem}>{PROBLEMS[problem]}</p>
                ))}
              </li>
            ))}
          </ul>
        )}
        {registry.unclassified_more && <p className="gm-notice gm-notice--warning">มีมากกว่าที่แสดงในครั้งเดียว แก้รายการข้างบนแล้วที่เหลือจะขึ้นมา</p>}
      </section>

      <section className="gm-admin-stack" aria-labelledby="trello-pending">
        <h2 id="trello-pending">งานลับที่รอยืนยันสิทธิ์อ่าน</h2>
        <p className="gm-admin-muted">ผู้เกี่ยวข้องของงานลับที่ยังเปิดอยู่ แต่ยังอ่านรายละเอียดไม่ได้ รวมคนที่ทีม GM เลือกไว้เองว่าไม่ให้อ่าน ถ้าไม่ต้องการให้อ่านไม่ต้องทำอะไร</p>
        {pending.length === 0 ? (
          <p>ไม่มีใครรอยืนยัน</p>
        ) : (
          <ul className="gm-admin-cards">
            {pending.map((job) => (
              <li key={job.request_id} className="gm-admin-card" data-testid="pending-grant">
                <div className="gm-admin-card-head">
                  <Link className="gm-text-link" to={requestPath(job.request_id)}>
                    {job.request_number} {job.summary_title}
                  </Link>
                </div>
                <p>รอยืนยัน: {job.people.map((person) => person.name).join(', ')}</p>
                <div className="gm-admin-row-buttons">
                  <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setOpen({ kind: 'grant', job })}>
                    เลือกคนที่อ่านได้<span className="gm-sr-only"> ของงาน {job.request_number}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {registry.pending_more && <p className="gm-notice gm-notice--warning">มีงานลับที่เปิดอยู่มากกว่าที่ตรวจได้ในครั้งเดียว รายการนี้อาจไม่ครบ</p>}
      </section>

      <section className="gm-admin-stack" aria-labelledby="trello-members">
        <div className="gm-trello-head">
          <h2 id="trello-members">คนในระบบกับสมาชิก Trello</h2>
          <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setOpen({ kind: 'find' })}>
            ผูกคนนอกทีม GM
          </button>
        </div>
        <p data-testid="member-count">{`ทีม GM ผูกแล้ว ${team.filter((person) => person.trello_member_id !== undefined).length} จาก ${team.length} คน`}</p>
        <Members people={listed} members={members} onOpen={setOpen} />
      </section>

      {open?.kind === 'register' && (
        <RegisterSheet
          boards={boards}
          onClose={close}
          onRegistered={(boardId, file) => {
            if (file !== undefined) keep(file);
            say('success', 'เพิ่มบอร์ดแล้ว ต่อไปจับคู่ label');
            // Its labels next: the board is on the page once it is read again.
            setOpen({ kind: 'labels', boardId });
            void reload();
          }}
        />
      )}
      {open?.kind === 'labels' && board !== undefined && <LabelsSheet key={board.board_id} opened={board} known={files.get(board.board_id)} onFile={keep} onSaved={saved} onClose={close} />}
      {open?.kind === 'owners' && board !== undefined && <OwnersSheet opened={board} registry={registry} onSaved={saved} onClose={close} />}
      {open?.kind === 'inbox' && board !== undefined && <InboxSheet board={board} known={files.get(board.board_id)} onFile={keep} onSaved={saved} onClose={close} />}
      {open?.kind === 'rename' && board !== undefined && <RenameSheet board={board} onSaved={saved} onClose={close} />}
      {open?.kind === 'close' && board !== undefined && (
        <ConfirmDialog title={`ปิดใช้บอร์ด ${board.name}`} confirm="ปิดใช้บอร์ด" onCancel={close} onConfirm={() => activate(board, false)}>
          <p>เมื่อเชื่อม Trello แล้ว ระบบจะไม่อ่านหรือเขียนการ์ดของบอร์ดที่ปิดใช้ ข้อมูล label ที่จับคู่ไว้ยังอยู่ และเปิดใช้อีกครั้งได้</p>
        </ConfirmDialog>
      )}
      {open?.kind === 'find' && <FindPersonSheet onClose={close} onChosen={(person) => setOpen({ kind: 'member', person: people.find((known) => known.person_id === person.person_id) ?? person })} />}
      {open?.kind === 'member' && <MemberSheet key={open.person.person_id} person={open.person} registry={registry} members={members} onFile={keep} onSaved={saved} onClose={close} />}
      {open?.kind === 'grant' && <GrantSheet job={open.job} onSaved={saved} onStale={() => void reload()} onClose={close} />}
      <Toast message={toast} onClose={closeToast} />
    </div>
  );
}

export function TrelloPage() {
  const { state, reload } = useAdminData(getTrello);
  return (
    <>
      <AdminHead title="ทะเบียน Trello">
        <p>บอกระบบว่าบอร์ด label และสมาชิก Trello ตัวไหนตรงกับอะไรในระบบนี้</p>
        <p className="gm-notice gm-notice--info">ยังไม่ได้เชื่อมกับ Trello สิ่งที่ตั้งในหน้านี้จะเริ่มใช้เมื่อเปิดการซิงก์</p>
      </AdminHead>
      {state.kind === 'loading' && <Loading what="กำลังโหลดทะเบียน Trello…" />}
      {state.kind === 'failed' && <LoadFailed onRetry={() => void reload()} />}
      {state.kind === 'ready' && <Registry registry={state.data} reload={reload} />}
    </>
  );
}

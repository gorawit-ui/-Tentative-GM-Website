// M06 (Q-TP-17, SC-7) — “ทะเบียนช่าง”: the technicians the GM team calls, by kind of repair. Any GM adds,
// changes, switches off or deletes one here; a job names one of them and shows what is written here now.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { REPAIR_TYPES, findTechnicians, type StoredTechnician } from '@gm/domain';
import { ReadFailed, useRead } from '../board/sheet-parts';
import { CommandSender } from '../board/send-command';
import { Icon } from '../components/Icon';
import { PageState } from '../components/PageState';
import { Toast, type ToastMessage } from '../components/Toast';
import { MAINTENANCE_PATH } from '../routes';
import { TechnicianContact } from './TechnicianContact';
import { TechnicianSheet } from './TechnicianSheet';
import { targetOf, technicianFailure, typeLabels } from './technician-draft';
import { postTechnician, readTechnicians } from './technician-source';

function TechnicianCard({ technician, busy, onEdit, onActive }: { readonly technician: StoredTechnician; readonly busy: boolean; readonly onEdit: () => void; readonly onActive: () => void }) {
  const { name, types, active } = technician;
  return (
    <li className="gm-tech" data-testid="technician" data-technician={technician.id} data-active={active} aria-busy={busy || undefined}>
      <div className="gm-tech-head">
        <h2>{name}</h2>
        {!active && <span className="gm-badge gm-badge--muted">ปิดใช้</span>}
      </div>
      {types.length === 0 ? (
        <p className="gm-mt-muted">ยังไม่ระบุประเภทงาน</p>
      ) : (
        <ul className="gm-tech-types" aria-label="ประเภทงานที่ทำได้">
          {typeLabels(types).map((label) => (
            <li key={label} className="gm-badge gm-badge--info">
              {label}
            </li>
          ))}
        </ul>
      )}
      <TechnicianContact technician={technician} />
      <div className="gm-tech-buttons">
        <button type="button" className="gm-btn gm-btn--secondary" aria-label={`แก้ไข ${name}`} disabled={busy} onClick={onEdit}>
          แก้ไข
        </button>
        <button type="button" className="gm-btn gm-btn--secondary" aria-label={`${active ? 'ปิดใช้' : 'เปิดใช้'} ${name}`} disabled={busy} onClick={onActive}>
          {active ? 'ปิดใช้' : 'เปิดใช้'}
        </button>
      </div>
    </li>
  );
}

export function TechniciansPage() {
  const { data: all, failed, retry: reload } = useRead(readTechnicians);
  const [text, setText] = useState('');
  const [type, setType] = useState('');
  const [withInactive, setWithInactive] = useState(false);
  const [sheet, setSheet] = useState<StoredTechnician | 'new'>();
  const [busy, setBusy] = useState<string>();
  const [toast, setToast] = useState<ToastMessage>();
  const [sender] = useState(() => new CommandSender(postTechnician));
  const closeToast = useCallback(() => setToast(undefined), []);
  const say = (tone: ToastMessage['tone'], words: string) => setToast((last) => ({ id: (last?.id ?? 0) + 1, tone, text: words }));
  const found = useMemo(() => findTechnicians(all ?? [], { text, type, withInactive }), [all, text, type, withInactive]);
  const switchedOff = (all ?? []).filter(({ active }) => !active).length;

  const setActive = async (technician: StoredTechnician) => {
    const active = !technician.active;
    setBusy(technician.id);
    try {
      await sender.send({ type: 'set_technician_active', payload: { ...targetOf(technician), active } });
      say('success', active ? `เปิดใช้ ${technician.name} แล้ว` : `ปิดใช้ ${technician.name} แล้ว งานใหม่เลือกช่างคนนี้ไม่ได้ งานเดิมยังเห็นอยู่`);
    } catch (error) {
      say('error', technicianFailure(error).text);
    }
    reload();
    setBusy(undefined);
  };

  let body: ReactNode;
  if (all === undefined) body = failed ? null : <p role="status">กำลังโหลดทะเบียนช่าง</p>;
  else if (all.length === 0) {
    body = (
      <PageState scene="no-jobs" title="ยังไม่มีช่างในทะเบียน">
        เพิ่มช่างที่ทีมเรียกใช้ประจำ แล้วเลือกจากรายชื่อนี้ในรายละเอียดของงานซ่อมได้เลย
      </PageState>
    );
  } else if (found.length === 0) {
    body = (
      <PageState
        scene="search-empty"
        title="ไม่พบช่างที่ตรงกับที่ค้น"
        action={
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            onClick={() => {
              setText('');
              setType('');
              setWithInactive(true);
            }}
          >
            ดูช่างทั้งหมด
          </button>
        }
      >
        ลองคำอื่น เลือกทุกประเภท หรือแสดงช่างที่ปิดใช้
      </PageState>
    );
  } else {
    body = (
      <ul className="gm-techs">
        {found.map((technician) => (
          <TechnicianCard key={technician.id} technician={technician} busy={busy === technician.id} onEdit={() => setSheet(technician)} onActive={() => void setActive(technician)} />
        ))}
      </ul>
    );
  }

  return (
    <div className="gm-board gm-mt">
      <Link className="gm-text-link gm-tech-back" to={MAINTENANCE_PATH}>
        <Icon name="back" />
        งานซ่อมบำรุง
      </Link>
      <div className="gm-page-head gm-board-head">
        <div>
          <h1 tabIndex={-1}>ทะเบียนช่าง</h1>
          <p>เห็นและแก้ได้เฉพาะทีม GM แก้เบอร์ที่นี่ที่เดียว งานที่เลือกช่างคนนี้เห็นเบอร์ใหม่ทันที</p>
        </div>
        <button type="button" className="gm-btn gm-btn--primary gm-tech-add" aria-haspopup="dialog" onClick={() => setSheet('new')}>
          <Icon name="plus" />
          เพิ่มช่าง
        </button>
      </div>

      {all !== undefined && all.length > 0 && (
        <div className="gm-tech-tools" role="search">
          <label className="gm-field">
            <span>ค้นหาช่าง</span>
            <input type="search" className="gm-input" value={text} placeholder="ชื่อ เบอร์ หรือคำในหมายเหตุ" autoComplete="off" onChange={(event) => setText(event.target.value)} />
          </label>
          <label className="gm-field">
            <span>ประเภทงาน</span>
            <select className="gm-input" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">ทุกประเภท</option>
              {REPAIR_TYPES.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {switchedOff > 0 && (
            <label className="gm-check">
              <input type="checkbox" checked={withInactive} onChange={(event) => setWithInactive(event.target.checked)} />
              <span className="gm-check-box" aria-hidden="true" />
              <span>แสดงช่างที่ปิดใช้ ({switchedOff})</span>
            </label>
          )}
          <p role="status" className="gm-mt-muted">{`พบ ${found.length} รายการ`}</p>
        </div>
      )}
      {failed && <ReadFailed onRetry={reload}>{all === undefined ? 'โหลดทะเบียนช่างไม่สำเร็จ' : 'โหลดข้อมูลล่าสุดไม่สำเร็จ รายการด้านล่างอาจไม่ใช่ล่าสุด'}</ReadFailed>}
      {body}

      {sheet !== undefined && (
        <TechnicianSheet
          technician={sheet === 'new' ? undefined : sheet}
          startType={type}
          onSaved={(words) => {
            setSheet(undefined);
            say('success', words);
            reload();
          }}
          onClose={() => setSheet(undefined)}
          onStale={reload}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </div>
  );
}

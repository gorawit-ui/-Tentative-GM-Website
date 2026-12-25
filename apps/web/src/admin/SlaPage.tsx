// M02 — `/admin/sla` (design v3 B3, D-TP-15/22/33): the SLA policy of every topic × priority, a category at a
// time — a table on a desktop, topics that open on a phone. A topic is changed in one sheet: its five cells,
// then a list of exactly what will change, and only “ยืนยันและบันทึก” sends it. What the page suggests is
// marked as not set and never applies by itself. A policy someone else changed meanwhile is not overwritten.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { AdminSlaPolicyView } from '@gm/contracts';
import { GM_CATEGORY_KEYS, SLA_AMOUNT_UNITS, SLA_CLOCK_UNITS, SLA_MILESTONES, TOPICS, priorityLabel, type GmCategory, type Priority, type TopicCode } from '@gm/domain';
import { formatThaiDateTime } from '@gm/time';
import { PriorityBadge, categoryName } from '../components/Badges';
import { Sheet } from '../components/Sheet';
import { Toast, type ToastMessage } from '../components/Toast';
import { AdminApiError, adminCommand, adminErrorText, getSla } from './api';
import { AdminHead, LoadFailed, Loading, useAdminData, useWide } from './common';
import { AMOUNT_UNIT_LABELS, CLOCK_UNIT_LABELS, MILESTONE_LABELS, cellFormOf, planSlaSave, targetText, typedTarget, type CellEdits, type CellForm } from './sla-form';

const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];
/** Categories that have topics; a policy hangs on a topic. */
const CATEGORIES = GM_CATEGORY_KEYS.filter((category) => TOPIC_CODES.some((topic) => TOPICS[topic].category === category));

interface TopicPolicies {
  readonly topic: TopicCode;
  readonly policies: readonly AdminSlaPolicyView[];
}

const topicName = (topic: TopicCode) => TOPICS[topic].trelloName;
const onCount = (policies: readonly AdminSlaPolicyView[]) => policies.filter((policy) => policy.state === 'on').length;

function CellSummary({ policy }: { readonly policy: AdminSlaPolicyView }) {
  const { state, target } = policy;
  const words = target === undefined ? 'ไม่มีค่าที่เสนอ' : state === 'not_set' ? `เสนอ: ${targetText(target)}` : targetText(target);
  return (
    <span className="gm-sla-cell" data-state={state} data-testid={`sla-${policy.topic}-${policy.priority}`}>
      <span className={`gm-badge ${state === 'on' ? 'gm-badge--ok' : 'gm-badge--muted'}`}>{state === 'on' ? 'เปิดใช้' : state === 'off' ? 'ปิดอยู่' : 'ยังไม่ตั้ง'}</span>
      <span>{words}</span>
    </span>
  );
}

function CellFields({ policy, form, problem, onChange }: { readonly policy: AdminSlaPolicyView; readonly form: CellForm; readonly problem: string | undefined; readonly onChange: (form: CellForm) => void }) {
  const id = useId();
  const set = (over: Partial<CellForm>) => onChange({ ...form, ...over });
  const target = typedTarget(policy, form);
  return (
    <fieldset className="gm-sla-fields" data-testid={`edit-${policy.priority}`}>
      <legend>
        <PriorityBadge priority={policy.priority} />
      </legend>
      <label className="gm-check">
        <input type="checkbox" checked={form.enabled} onChange={(event) => set({ enabled: event.target.checked })} />
        <span className="gm-check-box" aria-hidden="true" />
        <span>เปิดใช้</span>
      </label>
      <label className="gm-field">
        <span>เป้าหมาย</span>
        <input id={`${id}-amount`} className="gm-input" inputMode="numeric" maxLength={4} value={form.amount} aria-invalid={problem === undefined ? undefined : 'true'} aria-describedby={`${id}-says`} onChange={(event) => set({ amount: event.target.value })} />
      </label>
      <label className="gm-field">
        <span>หน่วย</span>
        <select className="gm-input" value={form.amountUnit} onChange={(event) => set({ amountUnit: SLA_AMOUNT_UNITS.find((unit) => unit === event.target.value) ?? form.amountUnit })}>
          {SLA_AMOUNT_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {AMOUNT_UNIT_LABELS[unit]}
            </option>
          ))}
        </select>
      </label>
      <label className="gm-field">
        <span>นับ</span>
        <select className="gm-input" value={form.unit} onChange={(event) => set({ unit: SLA_CLOCK_UNITS.find((unit) => unit === event.target.value) ?? form.unit })}>
          {SLA_CLOCK_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {CLOCK_UNIT_LABELS[unit]}
            </option>
          ))}
        </select>
      </label>
      <label className="gm-field">
        <span>นาฬิกาหยุดเมื่อ</span>
        <select className="gm-input" value={form.milestone} onChange={(event) => set({ milestone: SLA_MILESTONES.find((milestone) => milestone === event.target.value) ?? form.milestone })}>
          {SLA_MILESTONES.map((milestone) => (
            <option key={milestone} value={milestone}>
              {MILESTONE_LABELS[milestone]}
            </option>
          ))}
        </select>
      </label>
      <p id={`${id}-says`} className={problem === undefined ? 'gm-sla-says' : 'gm-sla-says gm-error'}>
        {problem ?? (target === undefined ? 'ยังไม่มีเป้าหมาย' : `${targetText(target)}${policy.state === 'not_set' && !form.enabled ? ' — ยังไม่เปิดใช้' : ''}`)}
      </p>
    </fieldset>
  );
}

function TopicSheet({ topic, opened, onSaved, onClose }: { readonly topic: TopicCode; readonly opened: readonly AdminSlaPolicyView[]; readonly onSaved: (text: string) => void; readonly onClose: () => void }) {
  const [policies, setPolicies] = useState(opened);
  const [edits, setEdits] = useState<CellEdits>({});
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  // A try that got no answer may have been saved: the same changes again keep their command ID (Part 6 §6.6).
  const last = useRef<{ readonly key: string; readonly id: string }>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const plan = planSlaSave(policies, edits);
  const wrong = Object.keys(plan.problems).length > 0;
  const coordination = policies.some((policy) => (edits[policy.priority] ?? cellFormOf(policy)).milestone === 'coordination');

  useEffect(() => {
    if (step === 'confirm') heading.current?.focus();
  }, [step]);

  const review = (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setFailure(undefined);
    if (wrong) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    else if (plan.changes.length > 0) setStep('confirm');
  };

  const save = async () => {
    if (busy) return;
    const payload = { policies: plan.changes.map((change) => change.payload) };
    const key = JSON.stringify(payload);
    const id = last.current?.key === key ? last.current.id : crypto.randomUUID();
    last.current = { key, id };
    setBusy(true);
    setFailure(undefined);
    try {
      await adminCommand('set_sla_policies', payload, id);
      onSaved(`บันทึกนโยบาย SLA ของ ${topicName(topic)} แล้ว มีผลกับงานใหม่`);
      return;
    } catch (error) {
      let text = adminErrorText(error);
      if (error instanceof AdminApiError && error.code === 'SLA_POLICY_CHANGED') {
        try {
          const latest = (await getSla()).policies.filter((policy) => policy.topic === topic);
          setPolicies(latest);
          setStep('edit');
          text = `${text} — ช่องที่คุณแก้ยังอยู่ ช่องอื่นเป็นค่าล่าสุดแล้ว ตรวจอีกครั้งก่อนบันทึก`;
        } catch (unread) {
          text = adminErrorText(unread);
        }
      }
      setFailure(text);
    }
    setBusy(false);
  };

  const said = (
    <div role="alert">
      {failure !== undefined && (
        <p className="gm-notice gm-notice--danger" data-testid="not-saved">
          {failure}
        </p>
      )}
    </div>
  );

  return (
    <Sheet title={`SLA ของ ${topicName(topic)}`} className="gm-sla-sheet" busy={busy} onClose={onClose}>
      {step === 'edit' ? (
        <form ref={form} className="gm-action-form" noValidate onSubmit={review}>
          {said}
          {policies.map((policy) => (
            <CellFields
              key={policy.priority}
              policy={policy}
              form={edits[policy.priority] ?? cellFormOf(policy)}
              problem={asked ? plan.problems[policy.priority] : undefined}
              onChange={(next) => setEdits({ ...edits, [policy.priority]: next })}
            />
          ))}
          {coordination && <p className="gm-notice gm-notice--info">ปุ่มบันทึก “ประสานช่างแล้ว” ยังไม่เปิดใช้ ระหว่างนี้นาฬิกาแบบนี้จะหยุดเมื่องานเสร็จ</p>}
          <p role="status">{asked && !wrong && plan.changes.length === 0 ? 'ยังไม่มีอะไรเปลี่ยน' : ''}</p>
          <div className="gm-action-buttons">
            <button type="button" className="gm-btn gm-btn--secondary" onClick={onClose}>
              ยกเลิก
            </button>
            <button type="submit" className="gm-btn gm-btn--primary">
              ตรวจก่อนบันทึก
            </button>
          </div>
        </form>
      ) : (
        <div className="gm-action-form">
          <h3 ref={heading} tabIndex={-1}>
            {`จะเปลี่ยน ${plan.changes.length} ช่อง`}
          </h3>
          <ul className="gm-sla-changes" data-testid="sla-changes">
            {plan.changes.map((change) => (
              <li key={change.priority}>
                <PriorityBadge priority={change.priority} />
                <span>{change.text}</span>
                {change.before !== undefined && <span className="gm-admin-muted">เดิม: {change.before}</span>}
              </li>
            ))}
          </ul>
          <p>มีผลกับงานใหม่เท่านั้น งานที่เปิดอยู่แล้วใช้กติกาเดิม เว้นแต่มีการแก้หัวข้อหรือความเร่งของงานนั้น</p>
          {said}
          <div className="gm-action-buttons">
            <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={() => setStep('edit')}>
              กลับไปแก้
            </button>
            <button type="button" className="gm-btn gm-btn--primary" aria-disabled={busy || undefined} onClick={() => void save()}>
              {busy ? 'กำลังบันทึก…' : 'ยืนยันและบันทึก'}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

const lastChange = (policies: readonly AdminSlaPolicyView[]) => {
  const times = policies.flatMap((policy) => (policy.updated_at === undefined ? [] : [policy.updated_at]));
  return times.length === 0 ? undefined : `แก้ล่าสุด ${formatThaiDateTime(Math.max(...times))}`;
};

function EditButton({ topic, onEdit }: { readonly topic: TopicCode; readonly onEdit: (topic: TopicCode) => void }) {
  return (
    <button type="button" className="gm-btn gm-btn--secondary" onClick={() => onEdit(topic)}>
      ตั้งค่า<span className="gm-sr-only"> SLA ของ {topicName(topic)}</span>
    </button>
  );
}

function Matrix({ rows, label, onEdit }: { readonly rows: readonly TopicPolicies[]; readonly label: string; readonly onEdit: (topic: TopicCode) => void }) {
  const priorities: readonly Priority[] = rows[0]?.policies.map((policy) => policy.priority) ?? [];
  return (
    <div className="gm-admin-panel">
      <table className="gm-admin-table gm-sla-table" aria-label={`นโยบาย SLA: ${label}`}>
        <thead>
          <tr>
            <th scope="col">หัวข้อ</th>
            {priorities.map((priority) => (
              <th key={priority} scope="col">
                {priorityLabel(priority)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ topic, policies }) => (
            <tr key={topic}>
              <th scope="row">
                <span className="gm-sla-topic">
                  <span>{topicName(topic)}</span>
                  {lastChange(policies) !== undefined && <span className="gm-admin-muted">{lastChange(policies)}</span>}
                  <EditButton topic={topic} onEdit={onEdit} />
                </span>
              </th>
              {policies.map((policy) => (
                <td key={policy.priority}>
                  <CellSummary policy={policy} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Accordion({ rows, onEdit }: { readonly rows: readonly TopicPolicies[]; readonly onEdit: (topic: TopicCode) => void }) {
  return (
    <ul className="gm-admin-cards">
      {rows.map(({ topic, policies }, index) => (
        <li key={topic}>
          <details className="gm-sla-details" open={index === 0}>
            <summary>
              <span>{topicName(topic)}</span>
              <span className="gm-admin-muted">{`เปิดใช้ ${onCount(policies)} จาก ${policies.length}`}</span>
            </summary>
            <dl className="gm-sla-list">
              {policies.map((policy) => (
                <div key={policy.priority}>
                  <dt>
                    <PriorityBadge priority={policy.priority} />
                  </dt>
                  <dd>
                    <CellSummary policy={policy} />
                  </dd>
                </div>
              ))}
            </dl>
            {lastChange(policies) !== undefined && <p className="gm-admin-muted">{lastChange(policies)}</p>}
            <EditButton topic={topic} onEdit={onEdit} />
          </details>
        </li>
      ))}
    </ul>
  );
}

export function SlaPage() {
  const { state, reload } = useAdminData(getSla);
  const wide = useWide();
  const [category, setCategory] = useState<GmCategory>('assets_facilities');
  const [editing, setEditing] = useState<TopicCode>();
  const [toast, setToast] = useState<ToastMessage>();
  const closeToast = useCallback(() => setToast(undefined), []);
  const all = state.kind === 'ready' ? state.data.policies : [];
  const rows = TOPIC_CODES.filter((topic) => TOPICS[topic].category === category).map((topic): TopicPolicies => ({ topic, policies: all.filter((policy) => policy.topic === topic) }));
  const shown = rows.flatMap((row) => row.policies);
  const opened = rows.find((row) => row.topic === editing);
  return (
    <>
      <AdminHead title="นโยบาย SLA">
        <p>ตั้งเป้าเวลาต่อหัวข้อและความเร่ง ค่าที่เสนอไว้ยังไม่มีผลจนกว่าจะเปิดใช้และยืนยัน ช่องที่ไม่เปิดใช้ = “ยังไม่กำหนด SLA”</p>
        <p>เริ่มนับตั้งแต่สร้างงาน หยุดชั่วคราวเมื่อพักงานหรือรอผู้อื่น 1 วันทำการ = 24 ชั่วโมงบนวันที่เปิดทำการ เช่น สร้างศุกร์ 16:00 เป้า 1 วันทำการ ครบจันทร์ 16:00</p>
      </AdminHead>
      {state.kind === 'loading' && <Loading what="กำลังโหลดนโยบาย SLA…" />}
      {state.kind === 'failed' && <LoadFailed onRetry={() => void reload()} />}
      {state.kind === 'ready' && (
        <div className="gm-admin-sections">
          <div className="gm-sla-choose">
            <label className="gm-field">
              <span>หมวด</span>
              <select className="gm-input" value={category} onChange={(event) => setCategory(CATEGORIES.find((key) => key === event.target.value) ?? category)}>
                {CATEGORIES.map((key) => (
                  <option key={key} value={key}>
                    {categoryName(key)}
                  </option>
                ))}
              </select>
            </label>
            <p data-testid="sla-count">{`เปิดใช้ ${onCount(shown)} จาก ${shown.length} ช่องในหมวดนี้`}</p>
          </div>
          {wide ? <Matrix rows={rows} label={categoryName(category)} onEdit={setEditing} /> : <Accordion key={category} rows={rows} onEdit={setEditing} />}
        </div>
      )}
      {editing !== undefined && opened !== undefined && (
        <TopicSheet
          key={editing}
          topic={editing}
          opened={opened.policies}
          onClose={() => setEditing(undefined)}
          onSaved={(text) => {
            setEditing(undefined);
            setToast((before) => ({ id: (before?.id ?? 0) + 1, tone: 'success', text }));
            void reload();
          }}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </>
  );
}

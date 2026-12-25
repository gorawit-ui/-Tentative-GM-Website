// M02 — the SLA cells of one topic as a form (D-TP-33): what each says, and what a save would change. A cell
// nobody has confirmed shows the suggestion of its priority, switched off, and is never sent by itself.
import type { AdminSlaPolicyView, SlaPolicyPayload, SlaTargetDocument } from '@gm/contracts';
import { LifecycleRejected, planSlaPolicies, type Priority, type SlaAmountUnit, type SlaMilestone, type SlaTarget } from '@gm/domain';

export interface CellForm {
  readonly enabled: boolean;
  /** As typed. */
  readonly amount: string;
  readonly amountUnit: SlaAmountUnit;
  readonly unit: SlaTarget['unit'];
  readonly milestone: SlaMilestone;
}

/** Only the cells the Admin touched; the others follow what is stored. */
export type CellEdits = Readonly<Partial<Record<Priority, CellForm>>>;

export interface CellChange {
  readonly priority: Priority;
  readonly text: string;
  /** What is stored now, when there is something. */
  readonly before?: string;
  readonly payload: SlaPolicyPayload;
}

export const AMOUNT_PROBLEM = 'กรอกจำนวนเต็ม 1–365 วัน หรือ 1–8,760 ชั่วโมง';
export const MILESTONE_LABELS: Readonly<Record<SlaMilestone, string>> = { completion: 'งานเสร็จ', coordination: 'ประสานช่างแล้ว' };
export const AMOUNT_UNIT_LABELS: Readonly<Record<SlaAmountUnit, string>> = { days: 'วัน', hours: 'ชั่วโมง' };
export const CLOCK_UNIT_LABELS: Readonly<Record<SlaTarget['unit'], string>> = { business_days: 'เฉพาะวันทำการ', continuous_24h: 'ทุกวัน' };

export function targetText(target: SlaTargetDocument): string {
  const what = target.milestone_type === 'completion' ? 'เสร็จใน' : 'ประสานช่างใน';
  const business = target.unit === 'business_days';
  if (target.amount_unit === 'days' && business) return `${what} ${target.amount} วันทำการ`;
  return `${what} ${target.amount} ${AMOUNT_UNIT_LABELS[target.amount_unit]} (นับ${CLOCK_UNIT_LABELS[target.unit]})`;
}

export function cellFormOf(policy: AdminSlaPolicyView): CellForm {
  const { target } = policy;
  return {
    enabled: policy.state === 'on',
    amount: target === undefined ? '' : String(target.amount),
    amountUnit: target?.amount_unit ?? 'days',
    unit: target?.unit ?? 'business_days',
    milestone: target?.milestone_type ?? 'completion',
  };
}

/** The target as typed, or nothing when it is not one (the limits are the domain's). */
export function typedTarget(policy: AdminSlaPolicyView, form: CellForm): SlaTargetDocument | undefined {
  const typed = form.amount.trim();
  if (!/^\d+$/.test(typed)) return undefined;
  const amount = Number(typed);
  try {
    planSlaPolicies([{ topic: policy.topic, priority: policy.priority, target: { milestone: form.milestone, amount, amountUnit: form.amountUnit, unit: form.unit }, enabled: form.enabled }]);
  } catch (error) {
    if (error instanceof LifecycleRejected) return undefined;
    throw error;
  }
  return { milestone_type: form.milestone, amount, amount_unit: form.amountUnit, unit: form.unit };
}

function changeText(policy: AdminSlaPolicyView, form: CellForm, target: SlaTargetDocument): string {
  if (!form.enabled) return policy.state === 'on' ? 'ปิดใช้: งานใหม่จะไม่มี SLA' : `บันทึกค่าไว้ ยังไม่เปิดใช้: ${targetText(target)}`;
  return `${policy.state === 'on' ? 'เปลี่ยนเป็น' : 'เปิดใช้'}: ${targetText(target)}`;
}

/** The changes to confirm, or why there are none to save: one wrong cell holds back the whole save. */
export function planSlaSave(policies: readonly AdminSlaPolicyView[], edits: CellEdits): { readonly changes: readonly CellChange[]; readonly problems: Readonly<Partial<Record<Priority, string>>> } {
  const changes: CellChange[] = [];
  const problems: Partial<Record<Priority, string>> = {};
  for (const policy of policies) {
    const form = edits[policy.priority];
    if (form === undefined || JSON.stringify(form) === JSON.stringify({ ...form, ...cellFormOf(policy) })) continue;
    if (policy.state === 'not_set' && !form.enabled && form.amount.trim() === '') continue;
    const target = typedTarget(policy, form);
    if (target === undefined) {
      problems[policy.priority] = AMOUNT_PROBLEM;
      continue;
    }
    changes.push({
      priority: policy.priority,
      text: changeText(policy, form, target),
      ...(policy.state === 'not_set' || policy.target === undefined ? {} : { before: policy.state === 'on' ? targetText(policy.target) : `ปิดอยู่ (${targetText(policy.target)})` }),
      payload: {
        topic: policy.topic,
        priority: policy.priority,
        ...target,
        enabled: form.enabled,
        ...(policy.updated_at === undefined ? {} : { expected_updated_at: policy.updated_at }),
      },
    });
  }
  return { changes: Object.keys(problems).length > 0 ? [] : changes, problems };
}

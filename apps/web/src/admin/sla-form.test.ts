// M02 — what the SLA form says and saves: a suggestion is never sent by itself, only what was changed goes.
import { describe, expect, it } from 'vitest';
import type { AdminSlaPolicyView } from '@gm/contracts';
import { cellFormOf, planSlaSave, targetText, type CellForm } from './sla-form';

const TARGET = { milestone_type: 'completion', amount: 3, amount_unit: 'days', unit: 'business_days' } as const;
const suggested: AdminSlaPolicyView = { topic: 'asset_maintenance', priority: 'urgent', state: 'not_set', target: TARGET };
const blank: AdminSlaPolicyView = { topic: 'asset_maintenance', priority: 'not_urgent', state: 'not_set' };
const on: AdminSlaPolicyView = { topic: 'asset_maintenance', priority: 'very_urgent', state: 'on', target: { ...TARGET, amount: 1 }, updated_at: 5 };
const edit = (policy: AdminSlaPolicyView, over: Partial<CellForm>) => ({ [policy.priority]: { ...cellFormOf(policy), ...over } });

describe('targetText', () => {
  it.each([
    [TARGET, 'เสร็จใน 3 วันทำการ'],
    [{ ...TARGET, unit: 'continuous_24h' }, 'เสร็จใน 3 วัน (นับทุกวัน)'],
    [{ ...TARGET, amount: 4, amount_unit: 'hours' }, 'เสร็จใน 4 ชั่วโมง (นับเฉพาะวันทำการ)'],
    [{ ...TARGET, milestone_type: 'coordination', amount: 4, amount_unit: 'hours', unit: 'continuous_24h' }, 'ประสานช่างใน 4 ชั่วโมง (นับทุกวัน)'],
  ] as const)('%j → %s', (target, text) => expect(targetText(target)).toBe(text));
});

describe('planSlaSave', () => {
  it('a suggestion starts switched off, and nothing is saved until something is changed', () => {
    expect(cellFormOf(suggested)).toEqual({ enabled: false, amount: '3', amountUnit: 'days', unit: 'business_days', milestone: 'completion' });
    expect(cellFormOf(blank).amount).toBe('');
    expect(planSlaSave([suggested, blank, on], {})).toEqual({ changes: [], problems: {} });
    expect(planSlaSave([suggested], edit(suggested, {}))).toEqual({ changes: [], problems: {} });
  });
  it('switched on: the whole cell goes, without a time seen', () => {
    expect(planSlaSave([suggested, blank], edit(suggested, { enabled: true })).changes).toEqual([
      { priority: 'urgent', text: 'เปิดใช้: เสร็จใน 3 วันทำการ', payload: { topic: 'asset_maintenance', priority: 'urgent', ...TARGET, enabled: true } },
    ]);
  });
  it('a saved one: what it was, and when it was read', () => {
    const { changes } = planSlaSave([on], edit(on, { amount: '2' }));
    expect(changes[0]).toMatchObject({ text: 'เปลี่ยนเป็น: เสร็จใน 2 วันทำการ', before: 'เสร็จใน 1 วันทำการ', payload: { amount: 2, enabled: true, expected_updated_at: 5 } });
    expect(planSlaSave([on], edit(on, { enabled: false })).changes[0]?.text).toBe('ปิดใช้: งานใหม่จะไม่มี SLA');
    expect(planSlaSave([{ ...on, state: 'off' }], edit({ ...on, state: 'off' }, { amount: '2' })).changes[0]?.text).toBe('บันทึกค่าไว้ ยังไม่เปิดใช้: เสร็จใน 2 วันทำการ');
  });
  it.each(['', '0', '1.5', '-2', 'สาม', '366'])('refuses “%s” days and saves nothing', (amount) => {
    const plan = planSlaSave([suggested, on], { ...edit(suggested, { enabled: true, amount }), ...edit(on, { amount: '2' }) });
    expect(plan.changes).toEqual([]);
    expect(Object.keys(plan.problems)).toEqual(['urgent']);
  });
  it('a cell nobody set, left empty and off, is still not set', () => {
    expect(planSlaSave([blank], edit(blank, { unit: 'continuous_24h' }))).toEqual({ changes: [], problems: {} });
    expect(Object.keys(planSlaSave([blank], edit(blank, { enabled: true })).problems)).toEqual(['not_urgent']);
  });
});

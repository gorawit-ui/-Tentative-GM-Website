// M05 — the details of a repair job: optional, checked, GM only, and the badge while nobody wrote any.
import { describe, expect, it } from 'vitest';
import { MAINTENANCE_SYMPTOMS, REPAIR_TYPES, awaitsRepairDetails, cleanRepairDetails, isPhoneText, repairTypeLabel, setRepairDetails, suggestRepairType, typedTechnicianPurgeAt, withoutTypedTechnician, type RepairDetails } from './index';

const GM = { personId: 'gm@tdfb.co', role: 'gm_staff' } as const;
const job = { source: 'web', status: 'in_progress', topic: 'asset_maintenance' } as const;
const save = (details: RepairDetails, over: Record<string, unknown> = {}, command: Record<string, unknown> = {}) => setRepairDetails({ ...job, ...over }, { actor: GM, details, ...command });
const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe('REPAIR_TYPES (D-TP-54)', () => {
  it('the form’s kinds, four more, “อื่นๆ” last; the form’s own list stays as it was', () => {
    expect(REPAIR_TYPES.map(({ label }) => label).slice(-6)).toEqual(['ตู้ไฟ', 'ปั๊มน้ำ', 'ประปา/ท่อรั่ว', 'ประตู/กุญแจ', 'หลังคา/รั่วซึม', 'อื่นๆ']);
    expect(REPAIR_TYPES).toHaveLength(MAINTENANCE_SYMPTOMS.length + 4);
    expect(new Set(REPAIR_TYPES.map(({ key }) => key)).size).toBe(REPAIR_TYPES.length);
  });
  it('label: the kind, or what was typed for “อื่นๆ”', () => {
    expect([repairTypeLabel({ type: 'aircon' }), repairTypeLabel({ type: 'other', typeText: 'รั้ว' }), repairTypeLabel({ type: 'other' }), repairTypeLabel({}), repairTypeLabel({ type: 'x' })]).toEqual(['แอร์', 'รั้ว', 'อื่นๆ', undefined, undefined]);
  });
});

describe('cleanRepairDetails', () => {
  it('every field is optional; blanks are left out, the rest trimmed', () => {
    expect(cleanRepairDetails({})).toEqual({});
    expect(cleanRepairDetails({ symptom: ' ไม่เย็น ', spot: '  ', technicianName: 'ช่างเอ' })).toEqual({ symptom: 'ไม่เย็น', technicianName: 'ช่างเอ' });
  });
  it.each([
    ['REPAIR_TYPE_UNKNOWN', { type: 'ice_machine' }],
    ['REPAIR_TYPE_TEXT_UNEXPECTED', { type: 'aircon', typeText: 'x' }],
    ['PHONE_INVALID', { technicianPhone: 'ช่างเอ' }],
    ['TECHNICIAN_TWICE', { technicianId: 'tech-1', technicianName: 'ช่างเอ' }],
    ['TECHNICIAN_TWICE', { technicianId: 'tech-1', technicianPhone: '0812345678' }],
    ['REPAIR_DETAIL_TOO_LONG', { spot: 'x'.repeat(201) }],
  ])('%s', (expected, details) => expect(code(() => cleanRepairDetails(details))).toBe(expected));
  it('phones as people write them', () => {
    for (const phone of ['081-234-5678', '+66 81 234 5678', '02 123 4567 ต่อ 12', '1669', '0812345678, 0898765432']) expect(isPhoneText(phone), phone).toBe(true);
    for (const phone of ['12', 'โทรมาเลย', '081 ช่างเอ', '-']) expect(isPhoneText(phone), phone).toBe(false);
  });
});

describe('setRepairDetails', () => {
  it('names the changed fields, never their values', () => {
    const result = save({ type: 'aircon', technicianPhone: '0812345678' }, { details: { type: 'aircon', symptom: 'ไม่เย็น' } });
    expect(result).toEqual({ details: { type: 'aircon', technicianPhone: '0812345678' }, changed: ['symptom', 'technicianPhone'], locationChanged: false });
  });
  it('the place alone can change, or be taken away', () => {
    expect(save({}, {}, { locationId: 'loc-a' })).toMatchObject({ changed: [], locationChanged: true });
    expect(save({}, { locationId: 'loc-a' })).toMatchObject({ locationChanged: true });
  });
  it.each([
    ['REPAIR_DETAILS_UNCHANGED', () => save({ type: 'aircon' }, { details: { type: 'aircon' }, locationId: 'a' }, { locationId: 'a' })],
    ['NOT_A_REPAIR_JOB', () => save({ type: 'aircon' }, { topic: 'asset_it' })],
    ['NOT_A_REPAIR_JOB', () => save({ type: 'aircon' }, { topic: undefined })],
    ['INVALID_TRANSITION', () => save({ type: 'aircon' }, { status: 'completed' })],
    ['GM_ONLY', () => save({ type: 'aircon' }, {}, { actor: { personId: 'a@tdfb.co', role: 'requester' } })],
  ])('%s', (expected, run) => expect(code(run)).toBe(expected));
});

describe('typed technician: when the name and phone go (Q-TP-17)', () => {
  const DAY = 86_400_000;
  const at = (over: Record<string, unknown>) => typedTechnicianPurgeAt({ status: 'completed', closedAt: 1_000, details: { technicianPhone: '0812345678' }, ...over });
  it('90 days after the job was closed or cancelled', () => {
    expect(at({})).toBe(1_000 + 90 * DAY);
    expect(at({ status: 'cancelled', closedAt: undefined, cancelledAt: 5_000 })).toBe(5_000 + 90 * DAY);
  });
  it('never: still open, waiting to be confirmed, or nothing typed', () => {
    expect([at({ status: 'in_progress', closedAt: undefined }), at({ closedAt: undefined }), at({ details: { technicianId: 'tech-1', symptom: 'x' } }), at({ details: undefined })]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('takes out the two and nothing else', () => {
    expect(withoutTypedTechnician({ type: 'aircon', symptom: 'ไม่เย็น', spot: 'ชั้น 2', technicianName: 'ช่างเอ', technicianPhone: '1669' })).toEqual({ type: 'aircon', symptom: 'ไม่เย็น', spot: 'ชั้น 2' });
  });
});

describe('awaitsRepairDetails', () => {
  it('open #ซ่อมบำรุง jobs without any', () => {
    const of = (over: Record<string, unknown>) => awaitsRepairDetails({ status: 'queued', topic: 'asset_maintenance', hasRepairDetails: false, ...over });
    expect([of({}), of({ status: 'on_hold' }), of({ hasRepairDetails: true }), of({ topic: 'asset_it' }), of({ topic: undefined }), of({ status: 'completed' }), of({ status: 'cancelled' })]).toEqual([true, true, false, false, false, false, false]);
  });
});

describe('suggestRepairType', () => {
  it.each([
    ['ซ่อมแอร์ห้องประชุม', 'aircon'],
    ['เปลี่ยนหลอดไฟทางเดินชั้น 2', 'light_bulb'],
    ['ซ่อมปั๊มน้ำ', 'water_pump'],
    ['ท่อน้ำรั่วห้องน้ำ WH300', 'plumbing'],
    ['ห้องน้ำชั้น 1 กดไม่ลง', 'restroom'],
    ['ซ่อมประตูโหลดสินค้า', 'door_lock'],
    ['ซ่อมกันสาดคลังสินค้า', 'roof_leak'],
    ['ติดตั้งจุด Wi-Fi โกดัง', 'internet'],
    ['ซ่อมรั้ว', undefined],
    ['รับของที่แอร์พอร์ตลิงก์', undefined],
  ])('%s → %s', (title, kind) => expect(suggestRepairType(title)).toBe(kind));
  it('only offers kinds that exist', () => {
    for (const title of ['เครื่องฟอก', 'หลังคา', 'ตู้ไฟ', 'ไฟดับ', 'กล้อง', 'ปริ้น', 'ลิฟท์', 'ซิงค์', 'กุญแจ', 'shelf', 'โต๊ะ']) expect(REPAIR_TYPES.map(({ key }) => key)).toContain(suggestRepairType(title));
  });
});

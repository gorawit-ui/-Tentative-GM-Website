// M05 — the form of a repair job's details: what is sent, what is wrong, and two GMs at once.
import { describe, expect, it } from 'vitest';
import { parseCommand } from '@gm/contracts';
import { mergeRepairDraft, repairDraftOf, repairErrors, repairPayload, sameDraft } from './repair-draft';

const stored = repairDraftOf({ type: 'aircon', symptom: 'ไม่เย็น', technicianName: 'ช่างเอ' }, 'loc-a');

describe('repairPayload', () => {
  it('only what is filled in, and a command the API takes', () => {
    const payload = repairPayload({ ...stored, spot: ' ห้องประชุม ', technicianPhone: '081-234-5678' });
    expect(payload).toEqual({ repair_type: 'aircon', symptom: 'ไม่เย็น', spot: 'ห้องประชุม', technician_name: 'ช่างเอ', technician_phone: '081-234-5678', location_id: 'loc-a' });
    const command = { command_id: '7d0a2f5e-0000-4000-8000-000000000001', type: 'set_repair_details', payload: { request_id: 'r1', expected_revision: 2, ...payload } };
    expect(parseCommand(command)).toEqual(command);
  });
  it('one of the register goes by ID alone; what was typed before is not sent', () => {
    const payload = repairPayload({ ...stored, technicianId: 'tech-1', technicianPhone: 'ไม่ใช่เบอร์' });
    expect(payload).toEqual({ repair_type: 'aircon', symptom: 'ไม่เย็น', technician_id: 'tech-1', location_id: 'loc-a' });
    expect(repairErrors({ ...stored, technicianId: 'tech-1', technicianPhone: 'ไม่ใช่เบอร์' })).toEqual({});
  });
  it('typed text goes only with “อื่นๆ”; an empty form sends nothing', () => {
    expect(repairPayload({ ...stored, typeText: 'รั้ว' })).not.toHaveProperty('repair_type_text');
    expect(repairPayload({ ...stored, type: 'other', typeText: 'รั้ว' })).toMatchObject({ repair_type: 'other', repair_type_text: 'รั้ว' });
    expect(repairPayload(repairDraftOf({}, undefined))).toEqual({});
  });
});

describe('repairErrors, sameDraft', () => {
  it('nothing is required; a phone is a phone; too long is said, not cut', () => {
    expect(repairErrors(repairDraftOf({}, undefined))).toEqual({});
    expect(Object.keys(repairErrors({ ...stored, technicianPhone: 'ช่างเอ', spot: 'x'.repeat(201) })).sort()).toEqual(['spot', 'technicianPhone']);
  });
  it('spaces and left-over typed text are not a change', () => {
    expect(sameDraft(stored, { ...stored, symptom: ' ไม่เย็น ', typeText: 'x' })).toBe(true);
    expect(sameDraft(stored, { ...stored, locationId: '' })).toBe(false);
  });
});

describe('mergeRepairDraft: another GM saved first', () => {
  it('what I did not touch follows theirs; what we both changed stays mine and is named', () => {
    const mine = { ...stored, symptom: 'น้ำหยด' };
    const theirs = { ...stored, symptom: 'เสียงดัง', technicianName: 'ช่างบี', locationId: 'loc-b' };
    const { draft, clashes } = mergeRepairDraft(stored, mine, theirs);
    expect(draft).toEqual({ ...theirs, symptom: 'น้ำหยด' });
    expect(clashes).toEqual(['symptom']);
  });
  it('the same change is not a clash; the kind and its typed text go together', () => {
    expect(mergeRepairDraft(stored, { ...stored, spot: 'ชั้น 2' }, { ...stored, spot: 'ชั้น 2' }).clashes).toEqual([]);
    const { draft, clashes } = mergeRepairDraft(stored, { ...stored, type: 'water_pump' }, { ...stored, type: 'other', typeText: 'รั้ว' });
    expect([draft.type, draft.typeText, clashes]).toEqual(['water_pump', '', ['type', 'typeText']]);
  });
  it('one GM’s name never goes with the other’s number, nor with one of the register', () => {
    const phone = mergeRepairDraft(stored, { ...stored, technicianPhone: '0811111111' }, { ...stored, technicianName: 'ช่างบี' });
    expect([phone.draft.technicianName, phone.draft.technicianPhone, phone.clashes]).toEqual(['ช่างเอ', '0811111111', ['technicianName']]);
    const chosen = mergeRepairDraft(stored, { ...stored, technicianId: 'tech-1' }, { ...stored, technicianName: 'ช่างบี', technicianPhone: '1669' });
    expect(repairPayload(chosen.draft)).toMatchObject({ technician_id: 'tech-1' });
    expect(repairPayload(chosen.draft)).not.toHaveProperty('technician_name');
  });
});

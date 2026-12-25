// M06 — the form of a technician: what is sent, what is wrong, two GMs at once, and what a refusal says.
import { describe, expect, it } from 'vitest';
import { parseTechnicianCommand } from '@gm/contracts';
import { ApiCallError } from '../api-error';
import { fieldText, hasType, mergeTechnicianDraft, sameTechnician, targetOf, technicianDraftOf, technicianErrors, technicianFailure, technicianPayload, withType } from './technician-draft';

const stored = { id: 'tech-1', active: true, revision: 3, name: 'ช่างสมมติ', types: ['aircon'], phone: '1669', contactName: 'คุณเอ' };
const draft = technicianDraftOf(stored);

describe('technicianPayload', () => {
  it('all the fields that are filled in, and a command the API takes', () => {
    const payload = { ...targetOf(stored), ...technicianPayload({ ...withType(draft, 'water_pump', true), note: ' มาเร็ว ' }) };
    expect(payload).toEqual({ technician_id: 'tech-1', expected_revision: 3, name: 'ช่างสมมติ', types: ['aircon', 'water_pump'], phone: '1669', contact_name: 'คุณเอ', note: 'มาเร็ว' });
    const command = { command_id: '7d0a2f5e-0000-4000-8000-000000000001', type: 'save_technician', payload };
    expect(parseTechnicianCommand(command)).toEqual(command);
  });
  it('kinds go on and off, in the list’s order', () => {
    const two = withType(withType(draft, 'water_pump', true), 'aircon', true);
    expect([two.types, hasType(two, 'aircon'), withType(two, 'aircon', false).types]).toEqual(['aircon,water_pump', true, 'water_pump']);
    expect([fieldText('types', two.types), fieldText('types', ''), fieldText('phone', '1669')]).toEqual(['แอร์, ปั๊มน้ำ', 'ว่าง', '1669']);
  });
});

describe('technicianErrors, sameTechnician', () => {
  it('only the name is required', () => {
    expect(technicianErrors({ ...technicianDraftOf({}), name: 'x' })).toEqual({});
    expect(Object.keys(technicianErrors({ ...technicianDraftOf({}), name: ' ', phone: 'ถามพี่เอ', link: 'example.com', note: 'x'.repeat(501) })).sort()).toEqual(['link', 'name', 'note', 'phone']);
  });
  it('spaces are not a change', () => {
    expect([sameTechnician(draft, { ...draft, note: ' ' }), sameTechnician(draft, withType(draft, 'aircon', false))]).toEqual([true, false]);
  });
});

it('another GM saved first: theirs comes in, what we both changed is named', () => {
  const { draft: merged, clashes } = mergeTechnicianDraft(draft, { ...draft, phone: '191' }, { ...draft, phone: '199', note: 'ปิดวันอาทิตย์' });
  expect([merged.phone, merged.note, clashes]).toEqual(['191', 'ปิดวันอาทิตย์', ['phone']]);
});

it('a refusal says what is true now', () => {
  expect(technicianFailure(new ApiCallError(409, 'TECHNICIAN_CHANGED')).kind).toBe('changed');
  expect(technicianFailure(new ApiCallError(404, 'TECHNICIAN_NOT_FOUND')).kind).toBe('gone');
  expect(technicianFailure(new ApiCallError(422, 'NEW_CODE')).text).toContain('NEW_CODE');
  expect(technicianFailure(new Error('x')).kind).toBe('other');
});

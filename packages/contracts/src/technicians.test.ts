// M06 — the technician commands at the API boundary, and the stored document.
import { describe, expect, it } from 'vitest';
import { ContractRejected, TECHNICIAN_COMMAND_TYPES, parseTechnicianCommand, technicianDetailsOf, technicianFields, technicianOf } from './index';

const ID = '7d0a2f5e-0000-4000-8000-000000000001';
const parse = (type: string, payload: unknown, over: Record<string, unknown> = {}) => parseTechnicianCommand({ command_id: ID, type, payload, ...over });
const FIELDS = { name: 'ช่างสมมติ', types: ['aircon'], phone: '1669', line: 'x', contact_name: 'คุณเอ', facebook: 'ร้านเอ', link: 'https://example.com', address: 'บางนา', note: 'มาเร็ว' };
const target = { technician_id: 'tech-1', expected_revision: 2 };
const refused = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof ContractRejected) return `${error.code} ${error.path}`;
    throw error;
  }
  return undefined;
};

describe('parseTechnicianCommand', () => {
  it('what is sent comes through as it is', () => {
    expect(TECHNICIAN_COMMAND_TYPES).toEqual(['save_technician', 'set_technician_active', 'delete_technician']);
    for (const payload of [FIELDS, { ...FIELDS, ...target }, { name: 'a', types: [] }]) expect(parse('save_technician', payload).payload).toEqual(payload);
    expect(parse('set_technician_active', { ...target, active: false }).payload).toEqual({ ...target, active: false });
    expect(parse('delete_technician', target).payload).toEqual(target);
  });
  it.each<readonly [string, string, unknown]>([
    ['FIELD_REQUIRED payload.name', 'save_technician', { types: [] }],
    ['FIELD_REQUIRED payload.types', 'save_technician', { name: 'a' }],
    ['FIELD_TYPE payload.types', 'save_technician', { name: 'a', types: [1] }],
    ['FIELD_REQUIRED payload.expected_revision', 'save_technician', { name: 'a', types: [], technician_id: 'tech-1' }],
    ['FIELD_REQUIRED payload.technician_id', 'save_technician', { name: 'a', types: [], expected_revision: 1 }],
    ['FIELD_REQUIRED payload.active', 'set_technician_active', target],
    ['COMMAND_TYPE_UNKNOWN type', 'drop_technicians', {}],
  ])('%s', (expected, type, payload) => expect(refused(() => parse(type, payload))).toBe(expected));
  it('unknown fields and other IDs are refused', () => {
    expect(refused(() => parse('save_technician', { ...FIELDS, active: true }))).toContain('payload.active');
    expect(refused(() => parse('delete_technician', target, { command_id: 'x' }))).toBe('COMMAND_ID_INVALID command_id');
  });
});

describe('the stored document', () => {
  it('there and back; a broken one is still a technician without details, switched off', () => {
    const { contact_name: contactName, ...rest } = FIELDS;
    const details = { ...rest, contactName };
    expect(technicianFields(details)).toEqual(FIELDS);
    expect(technicianDetailsOf(FIELDS)).toEqual(details);
    expect(technicianOf('tech-1', { name: 5, types: 'x' })).toEqual({ id: 'tech-1', name: '', types: [], active: false, revision: 0 });
  });
});

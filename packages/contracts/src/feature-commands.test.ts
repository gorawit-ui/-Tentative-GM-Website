// TP03 (D-TP-18): which commands belong to the repair intake, so the API refuses them while it is off.
import { describe, expect, it } from 'vitest';
import { adminCommandNeedsRepairIntake, commandNeedsRepairIntake, parseAdminCommand, parseCommand } from './index';

const ID = '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c';
const command = (type: string, payload: Record<string, unknown>) => parseCommand({ command_id: ID, type, payload });
const admin = (type: string, payload: Record<string, unknown>) => parseAdminCommand({ command_id: ID, type, payload });

describe('commandNeedsRepairIntake', () => {
  it('the requester repair form and a GM repair for someone else', () => {
    expect(commandNeedsRepairIntake(command('create_maintenance', { location_id: 'loc-fac16', symptom_key: 'internet_down' }))).toBe(true);
    expect(
      commandNeedsRepairIntake(command('create_on_behalf', { requester: { name_text: 'คุณสมมติ' }, details: { type: 'maintenance', location_id: 'loc-fac16', symptom_key: 'internet_down' } })),
    ).toBe(true);
  });

  it('not a GM task, a document request made for someone, or any command on an existing request', () => {
    expect(commandNeedsRepairIntake(command('create_gm_task', { summary_title: 'ต่อใบอนุญาต', category: 'government_compliance', sensitivity_subject: 'general' }))).toBe(false);
    expect(
      commandNeedsRepairIntake(command('create_on_behalf', { requester: { name_text: 'คุณสมมติ' }, details: { type: 'document_request', summary_title: 'หนังสือรับรอง', sensitivity_subject: 'general' } })),
    ).toBe(false);
    expect(commandNeedsRepairIntake(command('watch_request', { request_id: 'req-1' }))).toBe(false);
    expect(commandNeedsRepairIntake(command('accept_request', { request_id: 'req-1', expected_revision: 1 }))).toBe(false);
  });
});

describe('adminCommandNeedsRepairIntake', () => {
  it('areas and QR codes', () => {
    expect(adminCommandNeedsRepairIntake(admin('add_area', { location_id: 'loc-fac16', label: 'ห้องประชุม' }))).toBe(true);
    expect(adminCommandNeedsRepairIntake(admin('set_qr_active', { qr_id: 'Qx3Pp0kq0YzP0b1pVwCq6w', active: false }))).toBe(true);
  });

  it('not the places, the calendar or people (still used, D-TP-18)', () => {
    expect(adminCommandNeedsRepairIntake(admin('add_location', { label: 'FAC18' }))).toBe(false);
    expect(adminCommandNeedsRepairIntake(admin('set_open_weekdays', { open_weekdays: [1, 2, 3, 4, 5] }))).toBe(false);
  });
});

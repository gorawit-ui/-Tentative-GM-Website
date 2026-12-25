// U10 (D-TP-59): the `delegate_request` command, and where the second GM (“ผู้รับงานต่อ”) is written: the GM
// board and the GM-only detail, never what a requester, related person or viewer reads. Synthetic data.
import { describe, expect, it } from 'vitest';
import { snapshotCalendar } from '@gm/time';
import { ContractRejected, LIFECYCLE_COMMAND_TYPES, PRIVATE_REQUEST_FIELDS, REQUEST_DOCUMENT_FIELDS, buildRequestProjections, joinRequestRecord, parseCommand, type RequestRecord } from './index';

const body = (payload: Record<string, unknown>) => ({ command_id: '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c', type: 'delegate_request', payload });

describe('delegate_request', () => {
  it('names the second GM on a known revision; without one, the main owner has it alone again', () => {
    expect(LIFECYCLE_COMMAND_TYPES).toContain('delegate_request');
    for (const payload of [{ request_id: 'req-1', expected_revision: 2, handler_id: 'gm.two@tdfb.co' }, { request_id: 'req-1', expected_revision: 2 }]) expect(parseCommand(body(payload))).toEqual(body(payload));
  });

  it.each([
    ['an empty person', { request_id: 'req-1', expected_revision: 2, handler_id: '' }],
    ['null', { request_id: 'req-1', expected_revision: 2, handler_id: null }],
    ['not a person ID', { request_id: 'req-1', expected_revision: 2, handler_id: '../people' }],
    ['no revision', { request_id: 'req-1', handler_id: 'gm.two@tdfb.co' }],
    ['an unknown field', { request_id: 'req-1', expected_revision: 2, handler_id: 'gm.two@tdfb.co', assignee_id: 'gm.two@tdfb.co' }],
  ])('refuses %s', (_label, payload) => {
    expect(() => parseCommand(body(payload))).toThrow(ContractRejected);
  });
});

describe('where the second GM is written', () => {
  const NOW = Date.parse('2027-01-05T10:00:00+07:00');
  const record = {
    request_number: 'GM-0510',
    type: 'maintenance',
    category: 'assets_facilities',
    topic: 'asset_maintenance',
    summary_title: 'เปลี่ยนหลอดไฟ — FAC17',
    source: 'web',
    origin: 'web',
    status: 'in_progress',
    is_confidential: false,
    sensitivity_reason: 'none',
    created_by_id: 'employee01@tdfb.co',
    requester_id: 'employee01@tdfb.co',
    assignee_id: 'gm.one@tdfb.co',
    handler_id: 'gm.two@tdfb.co',
    related_person_ids: ['employee02@tdfb.co'],
    watcher_ids: [],
    confidential_grant_ids: [],
    created_at: NOW,
    last_updated_at: NOW,
    completion_cycle_id: 0,
    revision: 4,
  } as unknown as RequestRecord;
  const names = new Map([['gm.one@tdfb.co', 'คุณจีเอ็ม หนึ่ง'], ['gm.two@tdfb.co', 'คุณจีเอ็ม สอง']]);
  const project = (request: RequestRecord) =>
    buildRequestProjections('req-0510', request, {
      now: NOW,
      workCalendar: snapshotCalendar({ timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] }),
      personLabel: (id) => names.get(id),
      personTeamLabel: () => undefined,
    });

  it('the GM board has both people, the GM-only detail keeps the ID, and the request reads back whole', () => {
    const made = project(record);
    expect(made.gm).toMatchObject({ assignee_id: 'gm.one@tdfb.co', assignee_label: 'คุณจีเอ็ม หนึ่ง', handler_id: 'gm.two@tdfb.co', handler_label: 'คุณจีเอ็ม สอง' });
    expect(made.gmDetail).toMatchObject({ handler_id: 'gm.two@tdfb.co' });
    expect(joinRequestRecord(made.detail, made.gmDetail)).toMatchObject({ assignee_id: 'gm.one@tdfb.co', handler_id: 'gm.two@tdfb.co' });
  });

  it('the requester, related people and viewers read the main owner only', () => {
    const { public: summary, viewer, detail } = project(record);
    expect(viewer).not.toBeNull();
    expect(JSON.stringify([summary, viewer, detail])).not.toMatch(/gm\.two|สอง|handler/);
    expect(REQUEST_DOCUMENT_FIELDS).not.toContain('handler_id');
    for (const field of ['handler_id', 'handler_label']) expect(PRIVATE_REQUEST_FIELDS).toContain(field);
  });

  it('a request of one person has neither field', () => {
    const { handler_id: _none, ...alone } = record;
    expect(Object.keys(project(alone as RequestRecord).gm)).not.toEqual(expect.arrayContaining(['handler_id']));
    expect(project(alone as RequestRecord).gm).not.toHaveProperty('handler_label');
  });
});

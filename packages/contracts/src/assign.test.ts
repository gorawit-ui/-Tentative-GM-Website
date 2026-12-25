// FU-04 / U04 (D-TP-50): the `assign_request` command, and what the GM board needs to act on a job
// (`revision`, `requester_confirms`) — GM projection only. Synthetic data.
import { describe, expect, it } from 'vitest';
import { snapshotCalendar } from '@gm/time';
import { ContractRejected, LIFECYCLE_COMMAND_TYPES, REQUEST_SUMMARY_FIELDS, VIEWER_JOB_FIELDS, buildRequestProjections, parseCommand, type RequestRecord } from './index';

const COMMAND_ID = '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c';
const body = (payload: Record<string, unknown>) => ({ command_id: COMMAND_ID, type: 'assign_request', payload });

describe('assign_request', () => {
  it('is a lifecycle command on a known revision', () => {
    expect(LIFECYCLE_COMMAND_TYPES).toContain('assign_request');
    const command = body({ request_id: 'req-1', expected_revision: 2, assignee_id: 'gm.two@tdfb.co' });
    expect(parseCommand(JSON.parse(JSON.stringify(command)))).toEqual(command);
  });

  it.each([
    ['no assignee', { request_id: 'req-1', expected_revision: 2 }],
    ['an empty assignee', { request_id: 'req-1', expected_revision: 2, assignee_id: '' }],
    ['an assignee that is not a person ID', { request_id: 'req-1', expected_revision: 2, assignee_id: '../people' }],
    ['no revision', { request_id: 'req-1', assignee_id: 'gm.two@tdfb.co' }],
    ['an unknown field', { request_id: 'req-1', expected_revision: 2, assignee_id: 'gm.two@tdfb.co', on_leave: true }],
  ])('refuses %s', (_label, payload) => {
    expect(() => parseCommand(body(payload))).toThrow(ContractRejected);
  });
});

describe('the GM board card carries what a command needs', () => {
  const NOW = Date.parse('2027-01-05T10:00:00+07:00');
  const record = (over: Partial<RequestRecord> = {}): RequestRecord => ({
    request_number: 'GM-0500',
    type: 'maintenance',
    category: 'assets_facilities',
    summary_title: 'แอร์ไม่เย็น — FAC17',
    source: 'web',
    origin: 'web',
    status: 'in_progress',
    is_confidential: false,
    sensitivity_reason: 'none',
    created_by_id: 'employee01@tdfb.co',
    requester_id: 'employee01@tdfb.co',
    related_person_ids: [],
    watcher_ids: [],
    confidential_grant_ids: [],
    created_at: NOW,
    last_updated_at: NOW,
    completion_cycle_id: 0,
    revision: 4,
    ...over,
  }) as unknown as RequestRecord;
  const project = (request: RequestRecord) =>
    buildRequestProjections('req-0500', request, {
      now: NOW,
      workCalendar: snapshotCalendar({ timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] }),
      personLabel: () => 'คุณทดสอบ',
      personTeamLabel: () => undefined,
    });

  it('the revision the GM acts on, and whether completing waits for a requester', () => {
    expect(project(record()).gm).toMatchObject({ revision: 4, requester_confirms: true });
    const { requester_id: _none, ...gmTask } = record();
    expect(project(gmTask as RequestRecord).gm).toMatchObject({ requester_confirms: false });
  });

  it('D-TP-71: whether anyone has it, which a missing owner cannot answer in a query', () => {
    const { assignee_id: _none, ...unassigned } = record();
    expect(project({ ...unassigned, assignee_id: 'gm01@tdfb.co' } as RequestRecord).gm).toMatchObject({ is_assigned: true });
    expect(project(unassigned as RequestRecord).gm).toMatchObject({ is_assigned: false });
  });

  it('never in what a non-GM reads, and never who the requester is', () => {
    for (const field of ['revision', 'requester_confirms']) {
      expect(REQUEST_SUMMARY_FIELDS).not.toContain(field);
      expect(VIEWER_JOB_FIELDS).not.toContain(field);
    }
    expect(JSON.stringify(project(record()).gm)).not.toContain('employee01');
  });
});

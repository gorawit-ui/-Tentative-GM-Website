// TP04 — the viewer projection (D-TP-35, D-TP-44): `viewer_jobs/{id}` exists only for jobs whose
// title a viewer may read, carries a narrow allowlist, and the GM summary says how each job is
// disclosed so the API can count `count_only` jobs without exposing them. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { snapshotCalendar, type Instant } from '@gm/time';
import {
  PRIVATE_REQUEST_FIELDS,
  VIEWER_JOB_FIELDS,
  buildRequestProjections,
  toViewerJobDocument,
  type RequestRecord,
} from './index';

const COMPANY = snapshotCalendar({ timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] });
const CREATED: Instant = Date.parse('2027-01-11T09:00:00+07:00');
const UPDATED: Instant = Date.parse('2027-01-12T10:00:00+07:00');

const JOB: RequestRecord = {
  request_number: 'GM-0601',
  type: 'gm_task',
  source: 'trello',
  origin: 'gm_initiated',
  created_by_id: 'gm.staff01@tdfb.co',
  created_at: CREATED,
  summary_title: 'ซ่อมประตูม้วนหน้าโกดัง',
  description: 'รายละเอียดภายในของทีม',
  category: 'assets_facilities',
  topic: 'asset_maintenance',
  priority: 'urgent',
  location_id: 'loc-wh300',
  assignee_id: 'gm.staff01@tdfb.co',
  is_confidential: false,
  related_person_ids: ['someone@tdfb.co'],
  watcher_ids: ['watcher@tdfb.co'],
  team_labels: ['ทีมคลัง'],
  status: 'in_progress',
  revision: 2,
  last_updated_at: UPDATED,
  completion_cycle_id: 0,
};

const context = { now: UPDATED, workCalendar: COMPANY, personLabel: () => 'คุณ GM หนึ่ง', personTeamLabel: () => 'ทีม GM' };
const viewerOf = (request: RequestRecord) => toViewerJobDocument('req-0601', request, context);

describe('toViewerJobDocument', () => {
  it('a title job carries the narrow allowlist: title, place, priority, status, PIC label and times', () => {
    expect(viewerOf(JOB)).toEqual({
      request_id: 'req-0601',
      request_number: 'GM-0601',
      summary_title: 'ซ่อมประตูม้วนหน้าโกดัง',
      category: 'assets_facilities',
      topic: 'asset_maintenance',
      priority: 'urgent',
      location_id: 'loc-wh300',
      status: 'in_progress',
      is_assigned: true,
      assignee_label: 'คุณ GM หนึ่ง',
      created_at: CREATED,
      last_updated_at: UPDATED,
    });
  });

  it('never carries a private field, a person ID or anything outside VIEWER_JOB_FIELDS', () => {
    const keys = Object.keys(viewerOf({ ...JOB, status: 'waiting', waiting_on: { kind: 'person', person_id: 'someone@tdfb.co' }, waiting_since: UPDATED }) ?? {});
    expect(keys.filter((key) => !(VIEWER_JOB_FIELDS as readonly string[]).includes(key))).toEqual([]);
    const allowedPrivate = new Set(['topic', 'priority']);
    expect(keys.filter((key) => (PRIVATE_REQUEST_FIELDS as readonly string[]).includes(key) && !allowedPrivate.has(key))).toEqual([]);
    expect(JSON.stringify(viewerOf(JOB))).not.toContain('@');
  });

  it('no stored priority reads as P4 (normal); no assignee = not assigned and no label', () => {
    const { priority: _p, assignee_id: _a, ...rest } = JOB;
    expect(viewerOf(rest)).toMatchObject({ priority: 'normal', is_assigned: false });
    expect(viewerOf(rest)).not.toHaveProperty('assignee_label');
  });

  it('employee activities are title jobs whatever their topic', () => {
    const { topic: _t, ...rest } = JOB;
    expect(viewerOf({ ...rest, category: 'employee_activities' })).not.toBeNull();
  });

  it.each([
    ['an asset job without a topic', (({ topic: _t, ...rest }) => rest)(JOB)],
    ['#สถานที่ & สัญญาเช่า', { ...JOB, topic: 'asset_lease' } as RequestRecord],
    ['another category (documents)', { ...JOB, category: 'documents_admin', topic: 'admin_company_docs' } as RequestRecord],
    ['#HR & Payroll', { ...JOB, category: 'documents_admin', topic: 'admin_hr' } as RequestRecord],
    ['a confidential title-class job', { ...JOB, is_confidential: true } as RequestRecord],
  ])('%s has no viewer document', (_label, request) => {
    expect(viewerOf(request)).toBeNull();
  });
});

describe('projections carry the viewer document and the disclosure class', () => {
  it.each([
    ['title', JOB],
    ['count_only', { ...JOB, topic: 'asset_lease' } as RequestRecord],
    ['excluded', { ...JOB, category: 'documents_admin', topic: 'admin_hr' } as RequestRecord],
    ['excluded', { ...JOB, is_confidential: true } as RequestRecord],
  ])('%s', (disclosure, request) => {
    const projections = buildRequestProjections('req-0601', request, context);
    expect(projections.gm.viewer_disclosure).toBe(disclosure);
    expect(projections.viewer).toEqual(disclosure === 'title' ? viewerOf(request) : null);
  });

  it('the public summary does not carry the disclosure class', () => {
    expect(buildRequestProjections('req-0601', JOB, context).public).not.toHaveProperty('viewer_disclosure');
  });
});

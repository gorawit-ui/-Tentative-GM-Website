// S09 — the ACL matrix fixture itself: complete, default deny, no client writes, and consistent with
// the domain read predicates the API uses (so S10/S11 Rules and the API enforce one policy).
import { describe, expect, it } from 'vitest';
import { toRequestSummaryDocument } from '@gm/contracts';
import { canReadGmProjections, canReadPublicSummaries, canReadRequestDetail, canReadViewerJobs } from '@gm/domain';
import {
  ACL_OPERATIONS,
  ACTIVE_SUBJECTS,
  GENERAL_REQUEST_ID,
  GM_SUBJECTS,
  RESOURCES,
  SAMPLE_REQUESTS,
  SECRET_REQUEST_ID,
  SUBJECTS,
  SUBJECT_KEYS,
  accessViewerOf,
  decide,
  matrixCells,
  seedDocuments,
  type SubjectKey,
} from './acl-matrix';

const facts = (id: string) => {
  const request = SAMPLE_REQUESTS[id];
  if (request === undefined) throw new Error(`no sample ${id}`);
  return {
    requesterId: request.requester_id,
    relatedPersonIds: request.related_person_ids,
    isConfidential: request.is_confidential,
    confidentialGrantIds: request.confidential_grant_ids,
  };
};

describe('ACL matrix — shape', () => {
  it('covers every subject the task lists (and signed-out / unverified as extra deny rows)', () => {
    expect(SUBJECT_KEYS).toEqual(
      expect.arrayContaining([
        'requester',
        'related_person',
        'watcher',
        'waiting_party',
        'viewer',
        'gm_staff',
        'gm_admin',
        'inactive',
        'outsider',
      ]),
    );
  });

  it('has one cell per subject × resource × operation, each allow or deny', () => {
    const cells = matrixCells();
    expect(cells).toHaveLength(SUBJECT_KEYS.length * RESOURCES.length * ACL_OPERATIONS.length);
    expect(new Set(cells.map((cell) => cell.expected))).toEqual(new Set(['allow', 'deny']));
  });

  it('resource keys are unique and every path exists in the seed (or is deliberately absent)', () => {
    expect(new Set(RESOURCES.map((resource) => resource.key)).size).toBe(RESOURCES.length);
    const seeded = seedDocuments();
    for (const cell of matrixCells().filter((c) => c.operation === 'get' && c.subject.auth !== null)) {
      if (['request_summaries.confidential_absent', 'viewer_jobs.count_only_absent', 'viewer_jobs.confidential_absent'].includes(cell.resource.key)) {
        expect(seeded.has(cell.path), cell.path).toBe(false);
      } else expect(seeded.has(cell.path), cell.path).toBe(true);
    }
  });

  it('covers every collection of Part 6 §6.4 plus an unmatched path', () => {
    const collections = new Set(
      RESOURCES.map((resource) => (typeof resource.path === 'string' ? resource.path : resource.path(SUBJECTS.employee)).split('/')[0]),
    );
    for (const name of [
      'request_summaries',
      'requests',
      'gm_request_summaries',
      'gm_request_details',
      'people',
      'people_picker',
      'technicians',
      'access',
      'gm_profiles',
      'gm_profile_summaries',
      'user_state',
      'locations',
      'areas',
      'qr_codes',
      'calendars',
      'sla_policies',
      'settings',
      'content_pages',
      'announcements',
      'renewal_items',
      'dashboard_public',
      'dashboard_gm',
      'scorecards',
      'commands',
      'outbox',
      'outbox_heads',
      'scheduled_work',
      'system_counters',
      'imports',
      'integration_inbox',
      'integration_state',
      'board_counters',
      'restore_runs',
      'trello_boards',
      'trello_links',
      'trello_cards',
      'trello_unclassified',
      'gm_seen',
      'unknown_collection',
    ]) {
      expect(collections, name).toContain(name);
    }
  });
});

describe('D-A04-4: the public visibility epoch has its own row', () => {
  it('system_counters/public_visibility is listed (and so shown in ACL-MATRIX.md) as server/API only', () => {
    const row = RESOURCES.find((resource) => resource.key === 'system_counters.public_visibility');
    expect(row).toMatchObject({ path: 'system_counters/public_visibility', allow: {} });
    expect(row?.description).toContain('public_visibility_epoch');
  });
});

describe('A08: the e-mail send counter has its own row', () => {
  it('system_counters/email_send is listed (and so shown in ACL-MATRIX.md) as server/worker only', () => {
    const row = RESOURCES.find((resource) => resource.key === 'system_counters.email_send');
    expect(row).toMatchObject({ path: 'system_counters/email_send', allow: {} });
    expect(row?.description).toContain('30');
  });
});

describe('ACL matrix — default deny', () => {
  it('an unknown resource or anything not listed is denied', () => {
    expect(decide('gm_admin', 'no_such_resource', 'get')).toBe('deny');
    expect(decide('gm_admin', 'commands', 'get')).toBe('deny');
  });

  it('no client create, update or delete anywhere (every mutation goes through the API)', () => {
    expect(matrixCells().filter((cell) => cell.operation !== 'get' && cell.operation !== 'list' && cell.expected === 'allow')).toEqual([]);
  });

  it.each(['outsider', 'unverified', 'anonymous'] as const)('%s is denied everything', (key) => {
    expect(matrixCells().filter((cell) => cell.subject.key === key && cell.expected === 'allow')).toEqual([]);
  });

  it('U08 (D-TP-69): where a GM is, their leave and their pinned job — the GM team only, and nobody writes it from the browser', () => {
    for (const subject of SUBJECT_KEYS) for (const operation of ACL_OPERATIONS) expect(decide(subject, 'gm_profiles', operation), `${subject} ${operation}`).toBe(GM_SUBJECTS.includes(subject) && ['get', 'list'].includes(operation) ? 'allow' : 'deny');
  });

  it('an inactive account can only read its own access document', () => {
    expect(
      matrixCells()
        .filter((cell) => cell.subject.key === 'inactive' && cell.expected === 'allow')
        .map((cell) => `${cell.resource.key}:${cell.operation}`),
    ).toEqual(['access.self:get']);
  });

  it('subcollections, people, the unused GM profile summaries, aggregates and server collections: nobody, not even GM Admin', () => {
    for (const key of [
      'requests.history',
      'requests.comments',
      'requests.gm_history',
      'requests.waiting_intervals',
      'people',
      'gm_profile_summaries',
      'dashboard_public',
      'dashboard_gm',
      'scorecards',
      'commands',
      'outbox',
      'outbox_heads',
      'system_counters',
      // D-A04-4: the public visibility epoch is read by the API only.
      'system_counters.public_visibility',
      // A08: the e-mail cap counter is the worker's.
      'system_counters.email_send',
    ]) {
      for (const subject of SUBJECT_KEYS) {
        for (const operation of ACL_OPERATIONS) expect(decide(subject, key, operation), `${subject} ${key} ${operation}`).toBe('deny');
      }
    }
  });
});

describe('ACL matrix — the same policy as the domain predicates', () => {
  it.each(SUBJECT_KEYS)('%s: public summaries follow canReadPublicSummaries', (key) => {
    const expected = canReadPublicSummaries(accessViewerOf(key)) ? 'allow' : 'deny';
    expect(decide(key, 'request_summaries', 'get')).toBe(expected);
    expect(decide(key, 'request_summaries', 'list')).toBe(expected);
  });

  it.each(SUBJECT_KEYS)('%s: viewer_jobs follow canReadViewerJobs; a job without a document is never opened by ID (TP04)', (key) => {
    const expected = canReadViewerJobs(accessViewerOf(key)) ? 'allow' : 'deny';
    expect(decide(key, 'viewer_jobs', 'get')).toBe(expected);
    expect(decide(key, 'viewer_jobs', 'list')).toBe(expected);
    for (const absent of ['viewer_jobs.count_only_absent', 'viewer_jobs.confidential_absent']) expect(decide(key, absent, 'get')).toBe('deny');
  });

  it.each(SUBJECT_KEYS)('%s: GM summaries follow canReadGmProjections', (key) => {
    expect(decide(key, 'gm_request_summaries', 'get')).toBe(canReadGmProjections(accessViewerOf(key)) ? 'allow' : 'deny');
  });

  it.each(SUBJECT_KEYS)('%s: request detail (general and confidential) follows canReadRequestDetail', (key) => {
    const viewer = accessViewerOf(key);
    expect(decide(key, 'requests.general', 'get')).toBe(canReadRequestDetail(viewer, facts(GENERAL_REQUEST_ID)) ? 'allow' : 'deny');
    expect(decide(key, 'requests.confidential', 'get')).toBe(canReadRequestDetail(viewer, facts(SECRET_REQUEST_ID)) ? 'allow' : 'deny');
  });

  it('watcher and team-label member alone get no detail (U1, C4); listing all requests is GM only', () => {
    for (const key of ['watcher', 'team_label_member', 'employee', 'viewer'] as const satisfies readonly SubjectKey[]) {
      expect(decide(key, 'requests.general', 'get')).toBe('deny');
    }
    for (const key of ACTIVE_SUBJECTS) {
      expect(decide(key, 'requests.general', 'list')).toBe(key === 'gm_staff' || key === 'gm_admin' ? 'allow' : 'deny');
    }
  });

  it('the seed has no public summary for the confidential sample and no private field in the public one', () => {
    const seeded = seedDocuments();
    expect(seeded.has(`request_summaries/${SECRET_REQUEST_ID}`)).toBe(false);
    expect(toRequestSummaryDocument(SECRET_REQUEST_ID, SAMPLE_REQUESTS[SECRET_REQUEST_ID]!, {
      personLabel: () => undefined,
      personTeamLabel: () => undefined,
    })).toBeNull();
    const text = JSON.stringify(seeded.get(`request_summaries/${GENERAL_REQUEST_ID}`));
    for (const secret of ['@', 'รายละเอียดที่ผู้แจ้งพิมพ์', 'att-acl', 'ทีมบัญชี']) expect(text).not.toContain(secret);
  });
});

describe('D-S09 in the matrix', () => {
  it('D-S09-2 (now D-ACL-2): a related Viewer opens the confidential request only with the confirmed grant', () => {
    expect(decide('viewer_related', 'requests.confidential', 'get')).toBe('allow');
    expect(decide('viewer_unconfirmed', 'requests.confidential', 'get')).toBe('deny');
    expect(decide('viewer_unconfirmed', 'requests.general', 'get')).toBe('allow');
    expect(decide('viewer', 'requests.confidential', 'get')).toBe('deny');
  });

  it('D-S09-5: the watcher list and the confidential note are only in gm_request_details (GM read)', () => {
    const seeded = seedDocuments();
    for (const id of [GENERAL_REQUEST_ID, SECRET_REQUEST_ID]) {
      expect(seeded.get(`requests/${id}`)).not.toHaveProperty('watcher_ids');
      expect(seeded.get(`requests/${id}`)).not.toHaveProperty('sensitivity_note');
    }
    expect(seeded.get(`gm_request_details/${GENERAL_REQUEST_ID}`)).toEqual({ watcher_ids: ['acl.watcher@tdfb.co'] });
    expect(seeded.get(`gm_request_details/${SECRET_REQUEST_ID}`)).toMatchObject({ sensitivity_note: expect.any(String) });
    for (const key of SUBJECT_KEYS) {
      expect(decide(key, 'gm_request_details', 'get')).toBe(key === 'gm_staff' || key === 'gm_admin' ? 'allow' : 'deny');
    }
  });

  it('D-S09-6: an inactive account reads only its own access document', () => {
    expect(
      matrixCells()
        .filter((cell) => cell.subject.key === 'inactive' && cell.expected === 'allow')
        .map((cell) => `${cell.resource.key}:${cell.operation}`),
    ).toEqual(['access.self:get']);
  });
});

describe('D-ACL review changes in the matrix', () => {
  it('D-ACL-1: people_picker is read by GM Staff and GM Admin only', () => {
    for (const key of SUBJECT_KEYS) {
      const expected = key === 'gm_staff' || key === 'gm_admin' ? 'allow' : 'deny';
      expect(decide(key, 'people_picker', 'get'), key).toBe(expected);
      expect(decide(key, 'people_picker', 'list'), key).toBe(expected);
    }
  });

  it('D-ACL-2: a related person without a confirmed grant (any role) cannot open the confidential request', () => {
    expect(SUBJECT_KEYS).toContain('related_unconfirmed');
    expect(decide('related_unconfirmed' as SubjectKey, 'requests.general', 'get')).toBe('allow');
    expect(decide('related_unconfirmed' as SubjectKey, 'requests.confidential', 'get')).toBe('deny');
    expect(decide('related_person', 'requests.confidential', 'get')).toBe('allow');
    expect(decide('requester', 'requests.confidential', 'get')).toBe('allow');
  });

  it('D-ACL-3 + TP04: board_counters/public can be opened (get) by GM only; the collection cannot be listed', () => {
    for (const key of SUBJECT_KEYS) {
      expect(decide(key, 'board_counters', 'list'), key).toBe('deny');
      expect(decide(key, 'board_counters', 'get'), key).toBe(canReadGmProjections(accessViewerOf(key)) ? 'allow' : 'deny');
    }
    expect(decide('employee', 'board_counters', 'get')).toBe('deny');
    expect(decide('viewer', 'board_counters', 'get')).toBe('deny');
  });
});

describe('S10 fixture fix', () => {
  it('user_state.other belongs to none of the subjects, so it is someone else’s for every subject', () => {
    const other = RESOURCES.find((resource) => resource.key === 'user_state.other')!;
    expect(typeof other.path).toBe('string');
    for (const key of SUBJECT_KEYS) {
      const own = SUBJECTS[key].access?.person_id;
      if (own !== undefined) expect(other.path as string).not.toContain(`user_state/${own}/`);
    }
    expect(seedDocuments().has(other.path as string)).toBe(true);
  });
});


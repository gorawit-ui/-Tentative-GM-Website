// TP02 — Trello Pivot fields at the API boundary (D-TP-7/8/10/17/38): hold / release commands, the
// optional topic and priority of a GM task, the stored hold fields and hold intervals, and what each
// projection carries. People and requests are synthetic.
import { describe, expect, it } from 'vitest';
import { snapshotCalendar, slaElapsed, type Instant } from '@gm/time';
import {
  ContractRejected,
  LIFECYCLE_COMMAND_TYPES,
  PRIVATE_REQUEST_FIELDS,
  REQUEST_DOCUMENT_FIELDS,
  REQUEST_SUMMARY_FIELDS,
  buildRequestProjections,
  holdIntervalsForSla,
  joinRequestRecord,
  parseCommand,
  splitRequestRecord,
  type HoldIntervalDocument,
  type RequestRecord,
} from './index';

const COMMAND_ID = '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c';
const body = (type: string, payload: Record<string, unknown>) => ({ command_id: COMMAND_ID, type, payload });
const bkk = (date: string, time: string): Instant => Date.parse(`${date}T${time}:00+07:00`);
const HOUR = 3_600_000;

describe('hold_request / release_hold commands', () => {
  it('are lifecycle commands on a known revision', () => {
    expect(LIFECYCLE_COMMAND_TYPES).toEqual(expect.arrayContaining(['hold_request', 'release_hold']));
  });

  it.each([
    body('hold_request', { request_id: 'req-1', expected_revision: 2 }),
    body('hold_request', { request_id: 'req-1', expected_revision: 2, reason: 'รอใบเสนอราคารอบหน้า' }),
    body('release_hold', { request_id: 'req-1', expected_revision: 3 }),
    // M01
    body('coordinate_request', { request_id: 'req-1', expected_revision: 3, note: 'ช่างเข้าพรุ่งนี้' }),
    body('set_request_labels', { request_id: 'req-1', expected_revision: 3, topic: 'asset_it', priority: 'urgent', reason: 'ใช้งานไม่ได้' }),
    body('set_request_labels', { request_id: 'req-1', expected_revision: 3, priority: 'normal' }),
    // Y01
    body('set_request_labels', { request_id: 'req-1', expected_revision: 3, category: 'government_compliance', topic: 'gov_fda', priority: 'normal' }),
  ])('%j parses into a fresh object', (command) => {
    expect(parseCommand(JSON.parse(JSON.stringify(command)))).toEqual(command);
  });

  it.each([
    ['hold without a revision', body('hold_request', { request_id: 'req-1' })],
    ['release without a revision', body('release_hold', { request_id: 'req-1' })],
    ['release with a reason (unknown field)', body('release_hold', { request_id: 'req-1', expected_revision: 3, reason: 'x' })],
    ['hold with an unknown field', body('hold_request', { request_id: 'req-1', expected_revision: 2, until: 'next week' })],
    ['coordinate without a note', body('coordinate_request', { request_id: 'req-1', expected_revision: 3 })],
    ['labels without a priority', body('set_request_labels', { request_id: 'req-1', expected_revision: 3, topic: 'asset_it' })],
    ['an unknown topic', body('set_request_labels', { request_id: 'req-1', expected_revision: 3, topic: 'x', priority: 'normal' })],
    ['an unknown category', body('set_request_labels', { request_id: 'req-1', expected_revision: 3, category: 'gov_compliance', priority: 'normal' })],
    ['hold with a non-text reason', body('hold_request', { request_id: 'req-1', expected_revision: 2, reason: 5 })],
  ])('%s is refused', (_label, command) => {
    expect(() => parseCommand(command)).toThrow(ContractRejected);
  });
});

describe('create_gm_task: optional topic and priority (D-TP-7/10)', () => {
  const task = (extra: Record<string, unknown>) =>
    body('create_gm_task', { summary_title: 'ต่อใบอนุญาต อย. ฉลากใหม่', category: 'government_compliance', sensitivity_subject: 'general', ...extra });

  it('takes a master topic code and a priority key', () => {
    expect(parseCommand(task({ topic: 'gov_fda', priority: 'urgent' })).payload).toMatchObject({ topic: 'gov_fda', priority: 'urgent' });
  });

  it('leaves both out when not given', () => {
    const payload = parseCommand(task({})).payload;
    expect(payload).not.toHaveProperty('topic');
    expect(payload).not.toHaveProperty('priority');
  });

  it('U05: takes a place, the GM responsible and a second GM', () => {
    const choice = { location_id: 'loc-fac16', assignee_id: 'gm.one@tdfb.co', handler_id: 'gm.two@tdfb.co' };
    expect(parseCommand(task(choice)).payload).toMatchObject(choice);
    for (const key of Object.keys(choice)) expect(parseCommand(task({})).payload).not.toHaveProperty(key);
  });

  it.each([
    ['an unknown topic', { topic: 'gov_unknown' }],
    ['a Trello label name instead of a code', { topic: '#อย.' }],
    ['an unknown priority', { priority: 'P1' }],
    ['a priority label instead of a key', { priority: 'P2 · 3 days' }],
    ['a place that is not an ID', { location_id: 'loc/other' }],
    ['a second person who is not a person ID', { handler_id: 'a/b' }],
    ['an empty owner', { assignee_id: '' }],
  ])('refuses %s', (_label, extra) => {
    expect(() => parseCommand(task(extra))).toThrow(ContractRejected);
  });
});

const COMPANY = snapshotCalendar({ timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] });
const CREATED = bkk('2026-12-28', '09:00');
const HELD = bkk('2026-12-28', '10:00');

const TASK: RequestRecord = {
  request_number: 'GM-0510',
  type: 'gm_task',
  source: 'trello',
  origin: 'gm_initiated',
  created_by_id: 'gm.staff01@tdfb.co',
  created_at: CREATED,
  summary_title: 'ต่อใบอนุญาต อย. ฉลากใหม่',
  category: 'government_compliance',
  topic: 'gov_fda',
  priority: 'urgent',
  assignee_id: 'gm.staff01@tdfb.co',
  is_confidential: false,
  related_person_ids: [],
  watcher_ids: [],
  status: 'on_hold',
  held_from_status: 'in_progress',
  hold_started_at: HELD,
  hold_interval_seq: 1,
  revision: 3,
  last_updated_at: HELD,
  completion_cycle_id: 0,
};

const context = (now: Instant) => ({ now, workCalendar: COMPANY, personLabel: () => 'คุณ GM หนึ่ง', personTeamLabel: () => undefined });

describe('stored fields', () => {
  it('topic, priority and the hold fields are request fields that survive split + join', () => {
    for (const field of ['topic', 'priority', 'held_from_status', 'hold_started_at', 'hold_interval_seq']) {
      expect(REQUEST_DOCUMENT_FIELDS as readonly string[]).toContain(field);
    }
    const { request, gmDetail } = splitRequestRecord(TASK);
    expect(joinRequestRecord(request, gmDetail)).toEqual(TASK);
  });
});

describe('projections', () => {
  it('the GM summary shows topic, priority and when / from where the request was held', () => {
    expect(buildRequestProjections('req-0510', TASK, context(HELD + HOUR)).gm).toMatchObject({
      topic: 'gov_fda',
      priority: 'urgent',
      status: 'on_hold',
      held_from_status: 'in_progress',
      hold_started_at: HELD,
    });
  });

  it('no priority stored = P4 “7 days” on the GM board (D-TP-7)', () => {
    const { priority: _none, topic: _noTopic, ...plain } = TASK;
    const gm = buildRequestProjections('req-0510', plain, context(HELD)).gm;
    expect(gm.priority).toBe('normal');
    expect(gm).not.toHaveProperty('topic');
  });

  it('a released request carries no hold fields on the GM board', () => {
    const { held_from_status: _from, hold_started_at: _at, ...rest } = TASK;
    const gm = buildRequestProjections('req-0510', { ...rest, status: 'in_progress' }, context(HELD + HOUR)).gm;
    expect(gm).not.toHaveProperty('held_from_status');
    expect(gm).not.toHaveProperty('hold_started_at');
  });

  it('the public summary gets none of them until the viewer rule decides (TP04, D-TP-35)', () => {
    const summary = buildRequestProjections('req-0510', TASK, context(HELD)).public;
    const keys = Object.keys(summary ?? {});
    for (const field of ['topic', 'priority', 'held_from_status', 'hold_started_at', 'hold_interval_seq']) {
      expect(keys).not.toContain(field);
      expect(PRIVATE_REQUEST_FIELDS as readonly string[]).toContain(field);
      expect(REQUEST_SUMMARY_FIELDS as readonly string[]).not.toContain(field);
    }
  });
});

describe('hold intervals for the SLA clock (D-TP-17)', () => {
  const closed: HoldIntervalDocument = {
    interval_id: 1,
    started_at: HELD,
    held_from_status: 'in_progress',
    opened_by_id: 'gm.staff01@tdfb.co',
    released_at: HELD + 2 * HOUR,
    ended_by: 'released',
    closed_by_id: 'gm.staff01@tdfb.co',
  };

  it('closed intervals map to start / release; the open one has no release yet', () => {
    const open: HoldIntervalDocument = { interval_id: 2, started_at: HELD + 5 * HOUR, held_from_status: 'queued', opened_by_id: 'gm.staff01@tdfb.co' };
    expect(holdIntervalsForSla([open, closed])).toEqual([
      { startedAt: HELD, releasedAt: HELD + 2 * HOUR },
      { startedAt: HELD + 5 * HOUR },
    ]);
  });

  it('the SLA clock pauses for the stored intervals', () => {
    const elapsed = slaElapsed(
      { startedAt: CREATED, unit: 'continuous_24h', calendarSnapshot: COMPANY, waitingIntervals: [], holdIntervals: holdIntervalsForSla([closed]) },
      HELD + 4 * HOUR,
    );
    expect(elapsed).toBe(3 * HOUR);
  });

  it('a damaged document (no start, or released before it started) is refused, never guessed', () => {
    expect(() => holdIntervalsForSla([{ ...closed, started_at: undefined } as unknown as HoldIntervalDocument])).toThrow(RangeError);
    expect(() => holdIntervalsForSla([{ ...closed, released_at: HELD - 1 }])).toThrow(RangeError);
  });
});

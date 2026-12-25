import { describe, expect, it } from 'vitest';
import { jobComments, jobEvents, jobHold, jobNotice, jobWait } from './index';

const NAMES = { person: (id: string) => `คุณ${id.split('@')[0]}`, place: (id: string) => id.toUpperCase() };
const GM = 'gm@tdfb.co';
const OTHER = 'other@tdfb.co';

describe('the history of a job (U06)', () => {
  const history = new Map<string, Record<string, unknown>>([
    ['created', { kind: 'request_created', at: 1, actor_id: GM, origin: 'gm_initiated', routing_reason: 'default_owner', assignee_id: GM }],
    ['r000002', { kind: 'held', at: 2, actor_id: GM, revision: 2, held_from_status: 'queued', secret_field: 'x' }],
    ['r000003', { kind: 'completed', at: 3, actor_id: GM, revision: 3, resolution_summary: 'เปลี่ยนหลอดแล้ว', auto_close_due_at: 9 }],
    ['r000005', { kind: 'closed', at: 9, actor_id: 'system', revision: 5, closure_kind: 'auto_closed' }],
  ]);
  const gmHistory = new Map<string, Record<string, unknown>>([
    ['r000002', { kind: 'held', at: 2, actor_id: GM, revision: 2, reason: 'รออะไหล่' }],
    ['r000004', { kind: 'delegated', at: 4, actor_id: GM, revision: 4, handler_id: OTHER }],
    ['contribution-1', { kind: 'watcher_contribution', actor_id: OTHER, note: 'ชั้น 2 ก็ดับ', photo_count: 0, created_at: 5 }],
  ]);

  it('newest first, by name, with the words of the change; nothing about what only GM know', () => {
    const events = jobEvents(history, undefined, NAMES);
    expect(events).toEqual([
      { id: 'r000005', kind: 'closed', at: 9, closure_kind: 'auto_closed' },
      { id: 'r000003', kind: 'completed', at: 3, by: 'คุณgm', text: 'เปลี่ยนหลอดแล้ว', auto_close_due_at: 9 },
      { id: 'r000002', kind: 'held', at: 2, by: 'คุณgm' },
      { id: 'created', kind: 'request_created', at: 1, by: 'คุณgm', to: 'คุณgm' },
    ]);
  });

  it('for a GM one list: the reason joins its own event, what nobody else is told is marked', () => {
    const events = jobEvents(history, gmHistory, NAMES);
    expect(events.map((event) => event.id)).toEqual(['r000005', 'contribution-1', 'r000004', 'r000003', 'r000002', 'created']);
    expect(events[4]).toEqual({ id: 'r000002', kind: 'held', at: 2, by: 'คุณgm', gm_text: 'รออะไหล่' });
    expect(events[2]).toEqual({ id: 'r000004', kind: 'delegated', at: 4, by: 'คุณgm', gm_only: true, to: 'คุณother' });
    expect(events[1]).toMatchObject({ gm_only: true, by: 'คุณother', gm_text: 'ชั้น 2 ก็ดับ' });
    expect(JSON.stringify(events)).not.toContain('@');
  });

  it('what changed: labels, place, people, the waited party, a reminder', () => {
    const one = (stored: Record<string, unknown>) => jobEvents(new Map([['r', { at: 1, actor_id: GM, ...stored }]]), undefined, NAMES)[0];
    expect(one({ kind: 'labels_changed', priority: 'urgent', previous_priority: 'normal', topic: 'a', previous_topic: 'b' })).toMatchObject({ priority: 'urgent', previous_priority: 'normal', topic: 'a', previous_topic: 'b' });
    expect(one({ kind: 'labels_changed', category: 'damage', previous_category: 'assets_facilities', priority: 'normal', previous_priority: 'normal' })).toMatchObject({ category: 'damage', previous_category: 'assets_facilities' });
    expect(one({ kind: 'location_changed', location_id: 'fac16' })).toEqual({ id: 'r', kind: 'location_changed', at: 1, by: 'คุณgm', place: 'FAC16' });
    expect(one({ kind: 'related_persons_added', person_ids: [OTHER], granted_person_ids: [] })).toMatchObject({ people: ['คุณother'] });
    expect(one({ kind: 'related_person_removed', person_id: OTHER })).toMatchObject({ people: ['คุณother'] });
    expect(one({ kind: 'waiting_started', waiting_on: { kind: 'person', person_id: OTHER }, note: 'ขอใบเสนอราคา' })).toMatchObject({ waiting_on: 'คุณother', text: 'ขอใบเสนอราคา' });
    expect(one({ kind: 'waiting_started', waiting_on: { kind: 'team', team_label: 'ACC' } })).toMatchObject({ waiting_on: 'ACC' });
    expect(one({ kind: 'followed_up', reminder: { status: 'quota_used', business_date: '2026-12-23' } })).toMatchObject({ reminder: 'quota_used' });
  });
});

it('comments, waits and holds by name, newest comment first', () => {
  expect(jobComments(new Map([['c1', { at: 1, actor_id: OTHER, from_gm: false, text: 'ก' }], ['c2', { at: 2, actor_id: GM, from_gm: true, text: 'ข' }]]), NAMES)).toEqual([
    { id: 'c2', at: 2, by: 'คุณgm', from_gm: true, text: 'ข' },
    { id: 'c1', at: 1, by: 'คุณother', from_gm: false, text: 'ก' },
  ]);
  const stored = { interval_id: 1, waiting_on: { kind: 'government', name: 'สำนักงานเขต' }, recipient_ids: [], started_at: 1, started_by_id: GM, responded_at: 3, responded_by_id: OTHER, response_note: 'ส่งแล้ว', exited_at: 4, exit_reason: 'resumed' };
  expect(jobWait(stored, NAMES, [])).toEqual({ interval_id: 1, waiting_on: 'สำนักงานเขต', started_at: 1, by: 'คุณgm', responded_at: 3, responded_by: 'คุณother', response_note: 'ส่งแล้ว', ended_at: 4 });
  expect(jobHold({ interval_id: 2, started_at: 5, held_from_status: 'queued', opened_by_id: GM }, NAMES)).toEqual({ interval_id: 2, started_at: 5, by: 'คุณgm' });
});

it('how a message to the waited party went: a name and a state, no provider detail', () => {
  const stored = { recipient_id: OTHER, event_kind: 'waiting_requested', next_attempt_at: 7, created_at: 1, provider_id: 'secret', last_error_code: 'X' };
  for (const [state, shown] of [['pending', 'sending'], ['processing', 'sending'], ['provider_accepted', 'sent'], ['failed', 'failed'], ['delivery_unknown', 'unknown'], ['suppressed', 'not_sent']]) {
    expect(jobNotice({ ...stored, state }, NAMES)).toEqual({ to: 'คุณother', state: shown, at: 7 });
  }
  expect(jobNotice({ ...stored, event_kind: 'waiting_reminder', state: 'failed' }, NAMES)).toMatchObject({ reminder: true });
  expect(jobNotice({ ...stored, state: 'odd' }, NAMES)).toBeUndefined();
});

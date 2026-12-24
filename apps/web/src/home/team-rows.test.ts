// U08 (F07, C7) — who is where, what they are doing, how much they have.
import { describe, expect, it } from 'vitest';
import type { GmProfile } from '@gm/domain';
import type { GmMember } from '../board/firestore-source';
import { gmCardOf } from '../board/gm-card';
import { leaveDayOf, teamRows } from './team-rows';

const NOW = Date.parse('2027-01-11T10:00:00+07:00');
const HOUR = 3_600_000;
const member = (person_id: string, display_name: string): GmMember => ({ person_id, display_name, presence: 'unspecified' });
const MEMBERS = [member('b', 'บี'), member('a', 'เอ'), member('me', 'ฮับ')];
const card = (id: string, over: Record<string, unknown> = {}) =>
  gmCardOf(id, { request_number: id, summary_title: `งาน ${id}`, category: 'assets_facilities', priority: 'normal', status: 'in_progress', is_confidential: false, created_at: { toMillis: () => NOW }, last_updated_at: { toMillis: () => NOW }, revision: 1, ...over });
const rows = (over: Partial<Parameters<typeof teamRows>[0]> = {}) =>
  teamRows({ members: MEMBERS, loads: [], profiles: new Map(), cards: [], placeNames: new Map([['wh', 'WH300']]), me: 'me', now: NOW, ...over });
const profiles = (...list: GmProfile[]) => new Map(list.map((profile) => [profile.personId, profile]));

describe('teamRows', () => {
  it('me first, then by name; people who left but have jobs too; nobody’s jobs last, only when there are some', () => {
    const loads = [{ key: 'gone', label: 'คนเก่า', open: 1, over: 1 }, { key: 'b', label: 'บี', open: 2, over: 0 }, { key: 'none', open: 3, over: 0 }];
    expect(rows({ loads }).map(({ key, open, over }) => [key, open, over])).toEqual([['me', 0, 0], ['gone', 1, 1], ['b', 2, 0], ['a', 0, 0], ['none', 3, 0]]);
    expect(rows({ loads }).find((row) => row.key === 'gone')).toEqual({ key: 'gone', name: 'คนเก่า', open: 1, over: 1 });
    expect(rows({ loads: [{ key: 'none', open: 0, over: 0 }] }).map((row) => row.key)).not.toContain('none');
  });
  it('where they are, since when; yesterday’s is gone; leave says until when', () => {
    const at = (key: string, profile: Omit<GmProfile, 'personId'>) => rows({ profiles: profiles({ personId: key, ...profile }) }).find((row) => row.key === key)?.presence;
    expect(at('a', { presenceStatus: { kind: 'at_location', locationId: 'wh' }, presenceUpdatedAt: NOW - HOUR })).toEqual({ text: 'อยู่ WH300', detail: 'ตั้งเมื่อวันนี้ 09:00', away: false });
    expect(at('a', { presenceStatus: { kind: 'at_location', locationId: 'gone' }, presenceUpdatedAt: NOW })?.text).toBe('อยู่ ไม่ทราบสถานที่');
    expect(at('a', { presenceStatus: { kind: 'off_site' }, presenceUpdatedAt: NOW - 24 * HOUR })).toEqual({ text: 'ยังไม่ระบุว่าอยู่ที่ไหน', away: false });
    expect(at('a', { presenceStatus: { kind: 'on_leave' }, presenceUpdatedAt: NOW - 24 * HOUR, leaveEndsOn: '2027-01-12' })).toEqual({ text: 'ลา ถึง 12 ม.ค. 2570', away: true });
  });
  it('the pinned job, else the latest in progress, else none; a pin on a job that moved on is no pin', () => {
    const cards = [card('old', { assignee_id: 'a', last_updated_at: { toMillis: () => NOW - HOUR } }), card('new', { assignee_id: 'b', handler_id: 'a' }), card('held', { assignee_id: 'a', status: 'on_hold' })];
    const work = (focusRequestId?: string) => rows({ cards, profiles: profiles({ personId: 'a', presenceStatus: { kind: 'unspecified' }, ...(focusRequestId === undefined ? {} : { focusRequestId }) }) }).find((row) => row.key === 'a')?.work;
    expect(work('old')).toMatchObject({ kind: 'pinned', requestId: 'old' });
    expect(work()).toMatchObject({ kind: 'latest_in_progress', requestId: 'new' });
    expect(work('held')).toMatchObject({ kind: 'latest_in_progress', requestId: 'new' });
    expect(rows({ cards }).find((row) => row.key === 'me')?.work).toMatchObject({ kind: 'none' });
  });
  it('names or profiles not read: the jobs are still counted, and nothing is said about where anyone is', () => {
    const loads = [{ key: 'b', label: 'บี', open: 2, over: 0 }];
    expect(rows({ members: undefined, loads })).toEqual([{ key: 'b', name: 'บี', open: 2, over: 0 }]);
    for (const row of rows({ profiles: undefined, loads })) expect([row.presence, row.work]).toEqual([undefined, undefined]);
  });
});

it('leaveDayOf: the day of the leave that is on, otherwise today', () => {
  expect(leaveDayOf({ personId: 'a', presenceStatus: { kind: 'on_leave' }, presenceUpdatedAt: NOW, leaveEndsOn: '2027-01-20' }, NOW)).toBe('2027-01-20');
  expect(leaveDayOf(undefined, NOW)).toBe('2027-01-11');
});

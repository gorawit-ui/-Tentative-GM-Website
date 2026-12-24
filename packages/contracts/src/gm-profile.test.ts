// U08 (F07) — a GM's profile as stored, and the commands that change it.
import { describe, expect, it } from 'vitest';
import { ContractRejected, gmProfileOf, parseGmProfileCommand, withGmProfile } from './index';

const ID = '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c';
const refused = (type: string, payload: unknown) => {
  try {
    parseGmProfileCommand({ command_id: ID, type, payload });
  } catch (error) {
    if (error instanceof ContractRejected) return `${error.code} ${error.path}`;
    throw error;
  }
  return 'accepted';
};

describe('the stored profile', () => {
  it('there and back; other fields of the document stay, old ones of the profile go', () => {
    const stored = { presence_status: { kind: 'on_leave' }, presence_updated_at: 5, leave_ends_on: '2027-01-05', focus_request_id: 'r1', extra: 1 };
    const profile = gmProfileOf('gm@tdfb.co', stored)!;
    expect(profile).toEqual({ personId: 'gm@tdfb.co', presenceStatus: { kind: 'on_leave' }, presenceUpdatedAt: 5, leaveEndsOn: '2027-01-05', focusRequestId: 'r1' });
    expect(withGmProfile(stored, profile)).toEqual(stored);
    expect(withGmProfile(stored, { personId: 'gm@tdfb.co', presenceStatus: { kind: 'at_location', locationId: 'loc-a' }, presenceUpdatedAt: 9 })).toEqual({ presence_status: { kind: 'at_location', location_id: 'loc-a' }, presence_updated_at: 9, extra: 1 });
    expect(withGmProfile(undefined, { personId: 'x', presenceStatus: { kind: 'unspecified' } })).toEqual({ presence_status: { kind: 'unspecified' } });
  });
  it('no document = no profile; an unknown presence reads as ไม่ระบุ', () => {
    expect(gmProfileOf('x', undefined)).toBeUndefined();
    for (const status of [undefined, { kind: 'at_location' }, { kind: 'asleep' }]) expect(gmProfileOf('x', { presence_status: status })?.presenceStatus).toEqual({ kind: 'unspecified' });
  });
});

describe('parseGmProfileCommand', () => {
  it('known fields only', () => {
    expect(parseGmProfileCommand({ command_id: ID, type: 'set_presence', payload: { kind: 'on_leave', leave_ends_on: '2027-01-05' } }).payload).toEqual({ kind: 'on_leave', leave_ends_on: '2027-01-05' });
    expect([refused('set_focus', { request_id: 'r1' }), refused('clear_focus', {})]).toEqual(['accepted', 'accepted']);
  });
  it.each([
    ['set_presence', { kind: 'asleep' }, 'FIELD_INVALID payload.kind'],
    // Whose it is comes from the sign-in, never from the body.
    ['set_presence', { kind: 'off_site', person_id: 'other@tdfb.co' }, 'UNKNOWN_FIELD payload.person_id'],
    ['set_presence', { kind: 'at_location', location_id: 'a/b' }, 'FIELD_INVALID payload.location_id'],
    ['set_focus', {}, 'FIELD_REQUIRED payload.request_id'],
    ['clear_focus', { request_id: 'r1' }, 'UNKNOWN_FIELD payload.request_id'],
    ['set_mood', {}, 'COMMAND_TYPE_UNKNOWN type'],
  ])('%s %j → %s', (type, payload, expected) => expect(refused(type, payload)).toBe(expected));
});

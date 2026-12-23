// U04 (F05 §9.1–9.2, C3) — the “รอผู้อื่น” sheet: nothing chosen at the start, and the command it makes.
import { describe, expect, it } from 'vitest';
import { WAITING_PARTY_KINDS } from '@gm/domain';
import { parseCommand } from '@gm/contracts';
import { matchPeople } from './PersonPicker';
import { WAITING_KINDS, waitingAnswer, waitingPayload, type WaitingDraft } from './waiting-draft';

const EMPTY: WaitingDraft = { chosen: [], text: '', notify: true, note: '' };
const A = { id: 'a@tdfb.co', name: 'คุณเอ ใจดี', teamLabel: 'บัญชี' };
const B = { id: 'b@tdfb.co', name: 'คุณบี ใจดี' };
const payload = (draft: Partial<WaitingDraft>, granted = false) => {
  const answer = waitingAnswer({ ...EMPTY, ...draft });
  if (!answer.ok) return answer.missing;
  const made = waitingPayload(answer, draft.note ?? '', granted);
  parseCommand({ command_id: '7d0a2f5e-0000-4000-8000-000000000001', type: 'enter_waiting', payload: { request_id: 'r1', expected_revision: 1, ...made } });
  return made;
};

describe('the waiting draft', () => {
  it('offers every kind there is, and asks for what each needs', () => {
    expect(WAITING_KINDS.map((entry) => entry.kind)).toEqual([...WAITING_PARTY_KINDS]);
    expect(payload({})).toBe('kind');
    expect(payload({ kind: 'person' })).toBe('person');
    for (const kind of ['team', 'contractor', 'government', 'other'] as const) expect(payload({ kind, text: '  ' })).toBe('text');
  });
  it('a person: told unless turned off', () => {
    expect(payload({ kind: 'person', chosen: [A] })).toEqual({ waiting_on: { kind: 'person', person_id: A.id }, notify: true });
    expect(payload({ kind: 'person', chosen: [A], notify: false, note: ' รอใบเสนอราคา ' })).toEqual({ waiting_on: { kind: 'person', person_id: A.id }, notify: false, note: 'รอใบเสนอราคา' });
  });
  it('a team: a name; told only when contacts are chosen', () => {
    expect(payload({ kind: 'team', text: ' บัญชี ' })).toEqual({ waiting_on: { kind: 'team', team_label: 'บัญชี' } });
    expect(payload({ kind: 'team', text: 'บัญชี', chosen: [A, B] })).toEqual({ waiting_on: { kind: 'team', team_label: 'บัญชี', contact_ids: [A.id, B.id] }, notify: true });
  });
  it('an outside party: nobody is told, whatever the box said before', () => {
    expect(payload({ kind: 'contractor', text: 'ร้านแอร์', notify: true })).toEqual({ waiting_on: { kind: 'contractor', name: 'ร้านแอร์' } });
  });
  it('the grant goes only when it was given', () => {
    expect(payload({ kind: 'person', chosen: [A] }, true)).toMatchObject({ confirm_confidential_grant: true });
    expect(payload({ kind: 'person', chosen: [A] })).not.toHaveProperty('confirm_confidential_grant');
  });
});

describe('finding a person', () => {
  it('by name, team or e-mail, every word; not who is chosen already; nobody before typing', () => {
    expect(matchPeople([A, B], '', [])).toEqual([]);
    expect(matchPeople([A, B], 'ใจดี', [])).toEqual([A, B]);
    expect(matchPeople([A, B], 'ใจดี บัญชี', [])).toEqual([A]);
    expect(matchPeople([A, B], 'B@TDFB', [])).toEqual([B]);
    expect(matchPeople([A, B], 'ใจดี', [A])).toEqual([B]);
  });
});

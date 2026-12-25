// U08 (FU-39, UI-09, §13.5) — what the GM Admin may put on the two pages, and what a page shows of what is stored.
import { describe, expect, it } from 'vitest';
import { CONTENT_LISTS, ContractRejected, contentListOf, contentProblem, fieldRulesOf, parseAdminCommand, teamPageOf } from './index';

const send = (type: string, payload: unknown) => parseAdminCommand({ command_id: '0b9d6c43-8a1e-4c55-9e0f-3f7f5f1a2b3c', type, payload }).payload;
function refused(type: string, payload: unknown): string {
  try {
    send(type, payload);
  } catch (error) {
    if (error instanceof ContractRejected) return `${error.code} ${error.path}`;
    throw error;
  }
  return 'accepted';
}
const EMPTY = { duties: [], contacts: [], links: [], faq: [] };

describe('saving a page', () => {
  it('trimmed, one line where it is one line, empty fields left out', () => {
    expect(send('save_team_page', { ...EMPTY, duties: [{ title: ' ดูแล  อาคาร ', detail: ' ' }], faq: [{ question: 'เปิดกี่โมง?', answer: ' จันทร์\r\nศุกร์ ' }], expected_updated_at: 5 })).toEqual({
      ...EMPTY,
      duties: [{ title: 'ดูแล อาคาร' }],
      faq: [{ question: 'เปิดกี่โมง?', answer: 'จันทร์\nศุกร์' }],
      expected_updated_at: 5,
    });
    expect(send('save_prelogin_contacts', { contacts: [{ label: 'โทรหาทีม GM', phone: '02-000-0000', url: 'https://example.com/gm' }] })).toEqual({ contacts: [{ label: 'โทรหาทีม GM', phone: '02-000-0000', url: 'https://example.com/gm' }] });
  });
  it.each([
    ['save_prelogin_contacts', { contacts: [{ label: '  ' }] }, 'FIELD_REQUIRED payload.contacts[0].label'],
    ['save_prelogin_contacts', { contacts: [{ label: 'a', url: 'javascript:alert(1)' }] }, 'FIELD_INVALID payload.contacts[0].url'],
    ['save_prelogin_contacts', { contacts: [{ label: 'a', phone: 'ถามพี่เอ' }] }, 'FIELD_INVALID payload.contacts[0].phone'],
    ['save_prelogin_contacts', { contacts: [{ label: 'a', email: 'x@example.com' }] }, 'UNKNOWN_FIELD payload.contacts[0].email'],
    ['save_prelogin_contacts', { contacts: Array.from({ length: 6 }, () => ({ label: 'a' })) }, 'FIELD_INVALID payload.contacts'],
    ['save_prelogin_contacts', { contacts: [], faq: [] }, 'UNKNOWN_FIELD payload.faq'],
    ['save_team_page', { ...EMPTY, prelogin_contacts: [] }, 'UNKNOWN_FIELD payload.prelogin_contacts'],
    ['save_team_page', { duties: [], contacts: [], links: [] }, 'FIELD_REQUIRED payload.faq'],
    ['save_team_page', { ...EMPTY, faq: [{ question: 'x', answer: 'ก'.repeat(1001) }] }, 'FIELD_INVALID payload.faq[0].answer'],
    ['save_team_page', { ...EMPTY, links: [{ label: 'x' }] }, 'FIELD_REQUIRED payload.links[0].url'],
    ['save_team_page', { ...EMPTY, duties: [{ title: 7 }] }, 'FIELD_TYPE payload.duties[0].title'],
  ])('%s refuses %j', (type, payload, expected) => expect(refused(type, payload)).toBe(expected));
});

describe('showing a page', () => {
  it('nothing stored = nothing shown; an entry that breaks the rules is left out', () => {
    expect(teamPageOf(undefined)).toEqual(EMPTY);
    expect(teamPageOf({ duties: 'x', links: [{ label: 'ดี', url: 'https://example.com' }, { label: 'ร้าย', url: 'data:text/html,x' }, null, 4], faq: [{ question: 'ไม่มีคำตอบ' }] })).toEqual({ ...EMPTY, links: [{ label: 'ดี', url: 'https://example.com' }] });
    expect(contentListOf('duties', Array.from({ length: 40 }, () => ({ title: 'x' })))).toHaveLength(CONTENT_LISTS.duties.max);
  });
  it('the form says the same as the command', () => {
    const rule = Object.fromEntries(fieldRulesOf('contacts'));
    expect([contentProblem(rule.label!, ''), contentProblem(rule.detail!, ''), contentProblem(rule.detail!, 'x'.repeat(161)), contentProblem(rule.phone!, 'abc'), contentProblem(rule.url!, 'example.com'), contentProblem(rule.url!, 'tel:02-000-0000')]).toEqual(['required', undefined, 'too_long', 'not_phone', 'not_link', undefined]);
  });
});

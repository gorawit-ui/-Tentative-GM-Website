// U08 — the drafts of the content forms.
import { describe, expect, it } from 'vitest';
import { CONTENT_LISTS, fieldRulesOf, type ContentList } from '@gm/contracts';
import { FIELD_WORDS, LIST_WORDS, blankValues, draftOf, payloadOf, problemsOf } from './content-form';

let keys = 0;
const newKey = () => ++keys;
const entry = (list: ContentList, values: Record<string, string>) => ({ key: newKey(), values: { ...blankValues(list), ...values } });

describe('content-form', () => {
  it('there and back is the same content', () => {
    const stored = [{ label: 'โทรหาทีม GM', phone: '02-000-0000' }, { label: 'LINE', url: 'https://example.com/line' }];
    expect(payloadOf('contacts', draftOf('contacts', stored, newKey))).toEqual(stored);
    expect(draftOf('contacts', undefined, newKey)).toEqual([]);
  });
  it('a stored entry that breaks the rules is shown to be mended', () => {
    const [bad] = draftOf('links', [{ label: 'เก่า', url: 'http://example.com' }], newKey);
    expect(problemsOf('links', bad!)).toEqual({ url: 'not_link' });
  });
  it('an empty entry is neither saved nor a mistake; a half one is', () => {
    expect([problemsOf('faq', entry('faq', {})), payloadOf('faq', [entry('faq', { question: ' ' })])]).toEqual([{}, []]);
    expect(problemsOf('faq', entry('faq', { question: 'ถาม' }))).toEqual({ answer: 'required' });
  });
  it('every list and field has its words', () => {
    for (const list of Object.keys(CONTENT_LISTS) as ContentList[]) {
      expect(LIST_WORDS[list].title).not.toBe('');
      for (const [field] of fieldRulesOf(list)) expect(FIELD_WORDS[field], field).toBeDefined();
    }
  });
});

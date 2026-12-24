// U08 (UI-09, UI-12 §13.5, FU-39, D-TP-69) — the two pages the GM Admin writes, two documents so that one cannot leak
// into the other: `content_pages/contact.prelogin_contacts` is shown to anyone who opens the login page (A09), and
// `content_pages/team` to people who signed in. One list of fields and limits for the form, the command and the page.
// Plain text only; a link is `https:` or `tel:` (contactUrlHref). The documents name no one who edited them: every
// signed-in account may read them.
import { contactUrlHref, isContactPhone } from './public-contact';
import { ContractRejected, isPlainObject, join, requiredField, strictObject, type JsonObject } from './strict';

export const PRELOGIN_PAGE_PATH = 'content_pages/contact';
export const TEAM_PAGE_PATH = 'content_pages/team';

interface FieldRule {
  readonly max: number;
  readonly required?: true;
  readonly is?: 'link' | 'phone' | 'lines';
}

const CONTACT = {
  label: { max: 80, required: true },
  contact_name: { max: 80 },
  phone: { max: 20, is: 'phone' },
  detail: { max: 160 },
  url: { max: 500, is: 'link' },
} as const satisfies Readonly<Record<string, FieldRule>>;

/** Every list of both pages: how many entries, and the fields of one, in the order of the form. */
export const CONTENT_LISTS = {
  prelogin_contacts: { max: 5, fields: CONTACT },
  duties: { max: 12, fields: { title: { max: 80, required: true }, detail: { max: 300, is: 'lines' } } },
  contacts: { max: 10, fields: CONTACT },
  links: { max: 10, fields: { label: { max: 80, required: true }, url: { max: 500, required: true, is: 'link' }, detail: { max: 160 } } },
  faq: { max: 30, fields: { question: { max: 160, required: true }, answer: { max: 1000, required: true, is: 'lines' } } },
} as const satisfies Readonly<Record<string, { readonly max: number; readonly fields: Readonly<Record<string, FieldRule>> }>>;

export type ContentList = keyof typeof CONTENT_LISTS;
type Fields<L extends ContentList> = (typeof CONTENT_LISTS)[L]['fields'];
type RequiredKeys<F> = { [K in keyof F]: F[K] extends { readonly required: true } ? K : never }[keyof F];
export type ContentEntry<L extends ContentList> = { readonly [K in RequiredKeys<Fields<L>>]: string } & { readonly [K in Exclude<keyof Fields<L>, RequiredKeys<Fields<L>>>]?: string };

export const TEAM_LISTS = ['duties', 'contacts', 'links', 'faq'] as const satisfies readonly ContentList[];
export type TeamPage = { readonly [L in (typeof TEAM_LISTS)[number]]: readonly ContentEntry<L>[] };

export const fieldRulesOf = (list: ContentList): readonly (readonly [field: string, rule: FieldRule])[] => Object.entries(CONTENT_LISTS[list].fields);

/** Trimmed; one line, unless the field may have several. */
const plainText = (text: string, rule: FieldRule) => (rule.is === 'lines' ? text.replace(/\r\n?/g, '\n') : text.replace(/\s+/g, ' ')).trim();

export type ContentProblem = 'required' | 'too_long' | 'not_phone' | 'not_link';

export function contentProblem(rule: FieldRule, typed: string): ContentProblem | undefined {
  const text = plainText(typed, rule);
  if (text === '') return rule.required === true ? 'required' : undefined;
  if ([...text].length > rule.max) return 'too_long';
  if (rule.is === 'phone' && !isContactPhone(text)) return 'not_phone';
  if (rule.is === 'link' && contactUrlHref(text) === undefined) return 'not_link';
  return undefined;
}

/** An entry as it is kept: its own fields only, empty ones left out. The problems are `contentProblem`'s to say. */
export function contentEntryOf<L extends ContentList>(list: L, source: Readonly<Record<string, unknown>>): ContentEntry<L> {
  return Object.fromEntries(
    fieldRulesOf(list).flatMap(([field, rule]) => {
      const value = source[field];
      const text = typeof value === 'string' ? plainText(value, rule) : '';
      return text === '' ? [] : [[field, text]];
    }),
  ) as ContentEntry<L>;
}

/** A stored list for the screen: an entry that breaks the rules (not written by the API) is not shown. */
export function contentListOf<L extends ContentList>(list: L, stored: unknown): readonly ContentEntry<L>[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter(isPlainObject)
    .map((item) => contentEntryOf(list, item))
    .filter((entry) => fieldRulesOf(list).every(([field, rule]) => contentProblem(rule, (entry as Readonly<Record<string, string>>)[field] ?? '') === undefined))
    .slice(0, CONTENT_LISTS[list].max);
}

export const teamPageOf = (stored: Readonly<Record<string, unknown>> | undefined): TeamPage => ({
  duties: contentListOf('duties', stored?.duties),
  contacts: contentListOf('contacts', stored?.contacts),
  links: contentListOf('links', stored?.links),
  faq: contentListOf('faq', stored?.faq),
});

/** One list of a command: refused, not mended, so that what was typed is never cut without a word. */
export function contentListField<L extends ContentList>(object: JsonObject, path: string, list: L, key: string = list): readonly ContentEntry<L>[] {
  const at = join(path, key);
  const value = requiredField(object, path, key);
  if (!Array.isArray(value)) throw new ContractRejected('FIELD_TYPE', at, `${at} must be a list`);
  if (value.length > CONTENT_LISTS[list].max) throw new ContractRejected('FIELD_INVALID', at, `${at} has more than ${CONTENT_LISTS[list].max} entries`);
  const rules = fieldRulesOf(list);
  return value.map((item, index) => {
    const here = `${at}[${index}]`;
    const entry = strictObject(item, here, rules.map(([field]) => field));
    for (const [field, rule] of rules) {
      const typed = entry[field] ?? '';
      if (typeof typed !== 'string') throw new ContractRejected('FIELD_TYPE', join(here, field), `${join(here, field)} must be text`);
      const problem = contentProblem(rule, typed);
      if (problem === 'required') throw new ContractRejected('FIELD_REQUIRED', join(here, field), `${join(here, field)} is required`);
      if (problem !== undefined) throw new ContractRejected('FIELD_INVALID', join(here, field), `${join(here, field)}: ${problem}`);
    }
    return contentEntryOf(list, entry);
  });
}

import { describe, expect, it } from 'vitest';
import { telHref } from './phone';

describe('telHref', () => {
  it.each([
    ['089-000-1234 ต่อ 5', 'tel:0890001234'],
    [' +66 89 000 1234', 'tel:+66890001234'],
    ['(02) 000-1234, 089-000-1234', 'tel:020001234'],
    ['ถามพี่เอ', undefined],
    ['', undefined],
    [undefined, undefined],
  ])('%s → %s', (text, href) => expect(telHref(text)).toBe(href));
});

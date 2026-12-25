import { describe, expect, it } from 'vitest';
import { instantOfObjectId } from './index';

describe('instantOfObjectId (D-TP-19: when a Trello card was made)', () => {
  it('reads the seconds in the first eight hex digits', () => {
    // 2027-01-11 09:00:00 in Bangkok
    const at = Date.parse('2027-01-11T09:00:00+07:00');
    expect(instantOfObjectId(`${(at / 1000).toString(16)}0123456789abcdef`)).toBe(at);
    expect(instantOfObjectId('5F000000AAAAAAAAAAAAAAAA')).toBe(0x5f000000 * 1000);
  });
  it.each(['', '5f000000', '5f000000aaaaaaaaaaaaaaaaa', 'zf000000aaaaaaaaaaaaaaaa', 'lbl000001', '00000000aaaaaaaaaaaaaaaa'])('%j says nothing: not known, never guessed', (id) =>
    expect(instantOfObjectId(id)).toBeUndefined());
});

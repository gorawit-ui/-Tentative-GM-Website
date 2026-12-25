// M06 — the register of technicians: what is kept, who may change it, two GMs at once, and finding one. Names
// and numbers are made up.
import { describe, expect, it } from 'vitest';
import { MAX_TECHNICIANS, cleanTechnician, findTechnicians, isWebLink, planDeleteTechnician, planSaveTechnician, planTechnicianActive, type StoredTechnician, type TechnicianDetails } from './index';

const GM = { personId: 'gm@tdfb.co', role: 'gm_staff' } as const;
const OUTSIDER = { personId: 'a@tdfb.co', role: 'viewer' } as const;
const stored = (id: string, over: Partial<StoredTechnician> = {}): StoredTechnician => ({ id, name: `ช่าง ${id}`, types: [], active: true, revision: 1, ...over });
const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe('cleanTechnician', () => {
  it('a name is enough; blanks are left out, kinds are in the list’s order and once', () => {
    expect(cleanTechnician({ name: ' ช่างเอ ', phone: ' ' })).toEqual({ name: 'ช่างเอ', types: [] });
    expect(cleanTechnician({ name: 'ช่างเอ', types: ['water_pump', 'aircon', 'aircon'], note: ' มาเร็ว ' })).toEqual({ name: 'ช่างเอ', types: ['aircon', 'water_pump'], note: 'มาเร็ว' });
  });
  it.each<readonly [string, Partial<TechnicianDetails>]>([
    ['TECHNICIAN_NAME_REQUIRED', { name: '  ', phone: '0812345678' }],
    ['TECHNICIAN_FIELD_TOO_LONG', { name: 'x'.repeat(101) }],
    ['PHONE_INVALID', { name: 'a', phone: 'ถามพี่เอ' }],
    ['LINK_INVALID', { name: 'a', link: 'javascript:alert(1)' }],
    ['REPAIR_TYPE_UNKNOWN', { name: 'a', types: ['ice_machine'] }],
  ])('%s', (expected, input) => expect(code(() => cleanTechnician(input))).toBe(expected));
  it('isWebLink: http and https only', () => {
    expect(['https://example.com/a?b=1', 'http://example.com'].every(isWebLink)).toBe(true);
    for (const text of ['example.com', 'data:text/html,x', 'https://', 'https://a b', ' https://a.co']) expect(isWebLink(text), text).toBe(false);
  });
});

describe('planSaveTechnician', () => {
  const all = [stored('a', { name: 'ช่างเอ', phone: '081-234-5678' }), stored('b', { name: 'ช่างบี', active: false, revision: 4 })];
  it('a new one starts in use; a change keeps on/off and goes one revision on', () => {
    expect(planSaveTechnician(all, { actor: GM, details: { name: 'ช่างซี' } })).toEqual({ details: { name: 'ช่างซี', types: [] }, active: true, revision: 1 });
    expect(planSaveTechnician(all, { actor: GM, target: { id: 'b', revision: 4 }, details: { name: 'ช่างบี', phone: '1669' } })).toMatchObject({ active: false, revision: 5 });
  });
  it('the same name with another number is another technician; the same number written differently is not', () => {
    expect(code(() => planSaveTechnician(all, { actor: GM, details: { name: 'ช่างเอ', phone: '0899999999' } }))).toBeUndefined();
    expect(code(() => planSaveTechnician(all, { actor: GM, details: { name: ' ช่างเอ', phone: '081 234 5678' } }))).toBe('TECHNICIAN_EXISTS');
    // Saving one again is not a double of itself.
    expect(code(() => planSaveTechnician(all, { actor: GM, target: { id: 'a', revision: 1 }, details: { name: 'ช่างเอ', phone: '0812345678' } }))).toBeUndefined();
  });
  it.each([
    ['GM_ONLY', { actor: OUTSIDER, details: { name: 'x' } }],
    ['TECHNICIAN_NOT_FOUND', { actor: GM, target: { id: 'z', revision: 1 }, details: { name: 'x' } }],
    ['TECHNICIAN_CHANGED', { actor: GM, target: { id: 'b', revision: 3 }, details: { name: 'x' } }],
  ])('%s', (expected, command) => expect(code(() => planSaveTechnician(all, command))).toBe(expected));
  it('full: no new one, but the ones there can be changed', () => {
    const full = Array.from({ length: MAX_TECHNICIANS }, (_, index) => stored(`t${index}`));
    expect(code(() => planSaveTechnician(full, { actor: GM, details: { name: 'อีกคน' } }))).toBe('TECHNICIANS_FULL');
    expect(code(() => planSaveTechnician(full, { actor: GM, target: { id: 't0', revision: 1 }, details: { name: 'ชื่อใหม่' } }))).toBeUndefined();
  });
});

describe('switching off and deleting', () => {
  it('on the revision that was read, by a GM', () => {
    expect(planTechnicianActive(stored('a', { revision: 2 }), { actor: GM, revision: 2, active: false })).toEqual({ revision: 3 });
    expect(code(() => planDeleteTechnician(stored('a'), { actor: GM, revision: 1 }))).toBeUndefined();
    for (const run of [(one: StoredTechnician | undefined, actor: typeof GM | typeof OUTSIDER, revision: number) => planTechnicianActive(one, { actor, revision, active: true }), (one: StoredTechnician | undefined, actor: typeof GM | typeof OUTSIDER, revision: number) => planDeleteTechnician(one, { actor, revision })]) {
      expect([code(() => run(stored('a'), OUTSIDER, 1)), code(() => run(undefined, GM, 1)), code(() => run(stored('a'), GM, 9))]).toEqual(['GM_ONLY', 'TECHNICIAN_NOT_FOUND', 'TECHNICIAN_CHANGED']);
    }
  });
});

describe('findTechnicians', () => {
  const all = [stored('1', { name: 'ร้านบี', types: ['aircon'], phone: '02-111-2222', note: 'บางนา' }), stored('2', { name: 'ช่างเอ', types: ['aircon', 'water_pump'], phone: '081-234-5678' }), stored('3', { name: 'ช่างเลิก', types: ['aircon'], active: false })];
  const find = (over: Partial<Parameters<typeof findTechnicians>[1]>) => findTechnicians(all, { text: '', type: '', withInactive: false, ...over }).map(({ id }) => id);
  it('by kind, by name order, those switched off only when asked for', () => {
    expect(find({})).toEqual(['2', '1']);
    expect(find({ type: 'water_pump' })).toEqual(['2']);
    expect(find({ type: 'aircon', withInactive: true })).toHaveLength(3);
  });
  it('by any word, the kind’s name, or a number in any spelling', () => {
    expect([find({ text: 'บางนา' }), find({ text: 'ปั๊มน้ำ' }), find({ text: '0812345' }), find({ text: '234 56' }), find({ text: 'แอร์ บี' }), find({ text: 'ไม่มี' })]).toEqual([['1'], ['2'], ['2'], ['2'], ['1'], []]);
  });
});

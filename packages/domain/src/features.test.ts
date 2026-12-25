// TP03 (D-TP-18): the repair intake — repair form, QR, areas, duplicate check and “คำขอของฉัน” — sits
// behind one switch that is off unless a deployment turns it on. The code and its tests stay.
import { describe, expect, it } from 'vitest';
import { DEFAULT_FEATURES, REPAIR_INTAKE_ADMIN_SECTIONS, REPAIR_INTAKE_AREAS, parseFeatureFlag, parseTrelloSync, parseTrelloWebhook } from './index';

describe('parseFeatureFlag', () => {
  it.each([undefined, '', '  ', 'off', 'OFF'])('%j → off', (raw) => {
    expect(parseFeatureFlag(raw, 'GM_REPAIR_INTAKE')).toBe(false);
  });

  it.each(['on', ' ON '])('%j → on', (raw) => {
    expect(parseFeatureFlag(raw, 'GM_REPAIR_INTAKE')).toBe(true);
  });

  it.each(['true', '1', 'yes', 'enabled'])('%j is refused (one spelling only, so a typo never turns it on or off silently)', (raw) => {
    expect(() => parseFeatureFlag(raw, 'GM_REPAIR_INTAKE')).toThrow(/GM_REPAIR_INTAKE/);
  });
});

describe('what the switch covers', () => {
  it('is off by default', () => {
    expect(DEFAULT_FEATURES).toEqual({ repairIntake: false });
  });

  it('the requester form, the GM on-behalf repair form, “คำขอของฉัน” and the QR admin page', () => {
    expect(REPAIR_INTAKE_AREAS).toEqual(['my_requests', 'repair', 'gm_on_behalf']);
    expect(REPAIR_INTAKE_ADMIN_SECTIONS).toEqual(['qr']);
  });
});

describe('parseTrelloWebhook (Y03)', () => {
  const both = { secret: ' made-up ', callbackUrl: 'https://gm-dev.example.test/api/trello/webhook' };
  it('both or neither, and only on the emulators with the sync on', () => {
    expect(parseTrelloWebhook({ secret: undefined, callbackUrl: ' ' }, { emulators: false, trelloSync: false })).toBeUndefined();
    expect(parseTrelloWebhook(both, { emulators: true, trelloSync: true })).toEqual({ ...both, secret: 'made-up' });
    for (const half of [{ ...both, secret: '' }, { ...both, callbackUrl: undefined }]) expect(() => parseTrelloWebhook(half, { emulators: true, trelloSync: true })).toThrow('together');
    for (const on of [{ emulators: false, trelloSync: true }, { emulators: true, trelloSync: false }]) expect(() => parseTrelloWebhook(both, on)).toThrow('Y05');
  });
});

describe('parseTrelloSync (Y02)', () => {
  it('off by default; on only on the emulators until the real adapter exists', () => {
    expect(parseTrelloSync(undefined, false)).toBe(false);
    expect(parseTrelloSync('on', true)).toBe(true);
    expect(() => parseTrelloSync('on', false)).toThrow('Y05');
    expect(() => parseTrelloSync('yes', true)).toThrow('GM_TRELLO_SYNC');
  });
});

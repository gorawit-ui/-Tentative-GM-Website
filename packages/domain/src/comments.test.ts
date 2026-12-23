import { describe, expect, it } from 'vitest';
import { MAX_COMMENT_CHARS, OPEN_STATUSES, REQUEST_STATUSES, commentOn } from './index';

const NOW = Date.parse('2026-12-23T10:00:00+07:00');
const BEFORE = NOW - 86_400_000;
const GM = { personId: 'gm@tdfb.co', role: 'gm_staff' } as const;
const ADMIN = { personId: 'admin@tdfb.co', role: 'gm_admin' } as const;
const REQUESTER = { personId: 'staff@tdfb.co', role: 'requester' } as const;
const VIEWER = { personId: 'viewer@tdfb.co', role: 'viewer' } as const;
const state = (status: (typeof REQUEST_STATUSES)[number]) => ({ status, lastUpdatedAt: BEFORE });

describe('commentOn (FU-02, D-S06-1, D-S05-3)', () => {
  it.each(OPEN_STATUSES)('a GM comment on a %s job is GM progress', (status) => {
    for (const actor of [GM, ADMIN]) expect(commentOn(state(status), { actor, now: NOW, text: ' โทรตามแล้ว ' })).toEqual({ text: 'โทรตามแล้ว', lastUpdatedAt: NOW, tellsGm: false });
  });

  it.each(['completed', 'cancelled'] as const)('on a %s job anyone may still write, and nothing moves', (status) => {
    expect(commentOn(state(status), { actor: GM, now: NOW, text: 'ใบเสร็จอยู่ในแฟ้ม' }).lastUpdatedAt).toBe(BEFORE);
    expect(commentOn(state(status), { actor: REQUESTER, now: NOW, text: 'ยังมีน้ำหยด' })).toEqual({ text: 'ยังมีน้ำหยด', lastUpdatedAt: BEFORE, tellsGm: true });
  });

  it.each(REQUEST_STATUSES)('a comment from outside the GM team is never GM progress, and is news to them (%s)', (status) => {
    for (const actor of [REQUESTER, VIEWER]) expect(commentOn(state(status), { actor, now: NOW, text: 'ถึงไหนแล้ว' })).toMatchObject({ lastUpdatedAt: BEFORE, tellsGm: true });
  });

  it('needs words, and not too many of them', () => {
    for (const text of ['', '  \n ']) expect(() => commentOn(state('queued'), { actor: GM, now: NOW, text })).toThrow(expect.objectContaining({ code: 'COMMENT_REQUIRED' }));
    expect(commentOn(state('queued'), { actor: GM, now: NOW, text: 'ก'.repeat(MAX_COMMENT_CHARS) }).text).toHaveLength(MAX_COMMENT_CHARS);
    expect(() => commentOn(state('queued'), { actor: GM, now: NOW, text: 'ก'.repeat(MAX_COMMENT_CHARS + 1) })).toThrow(expect.objectContaining({ code: 'COMMENT_TOO_LONG' }));
  });
});

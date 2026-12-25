// FU-89 (D-TP-81) — after an older copy of the database is put back, nobody sees or may do more than just before it.
import { describe, expect, it } from 'vitest';
import { RESTORE_REVIEW_NOTE, accountsAfterRestore, closedOffReaders, lastIssuedAfterRestore, narrowerReaders, type AccountState, type JobReaders } from './index';

const general = (related: string[] = [], watchers: string[] = []): JobReaders => ({ isConfidential: false, relatedPersonIds: related, watcherIds: watchers });
const secret = (related: string[], grants: string[], over: Partial<JobReaders> = {}): JobReaders => ({ isConfidential: true, sensitivityReason: 'personnel', relatedPersonIds: related, confidentialGrantIds: grants, watcherIds: [], ...over });

describe('narrowerReaders', () => {
  it('nothing changed → the same', () => {
    expect(narrowerReaders(general(['a', 'b'], ['w']), general(['a', 'b'], ['w']))).toEqual(general(['a', 'b'], ['w']));
    expect(narrowerReaders(secret(['a', 'b'], ['a']), secret(['a', 'b'], ['a']))).toEqual(secret(['a', 'b'], ['a']));
  });
  it('made confidential after the copy → confidential, for whom the GM had kept', () => {
    expect(narrowerReaders(general(['a', 'b']), secret(['a', 'b', 'c'], ['b', 'c'], { sensitivityReason: 'contract' }))).toEqual(secret(['a', 'b'], ['b'], { sensitivityReason: 'contract' }));
  });
  it('opened up after the copy → still confidential, with the reason of the copy', () => {
    const restored = secret(['a', 'b'], ['a'], { sensitivityReason: 'other', sensitivityNote: 'ราคาคู่แข่ง' });
    expect(narrowerReaders(restored, general(['a', 'b']))).toEqual(restored);
  });
  it('taken off after the copy → does not come back; added after it → added again by a person', () => {
    expect(narrowerReaders(general(['a', 'b'], ['v', 'w']), general(['b', 'c'], ['w', 'x']))).toEqual(general(['b'], ['w']));
    expect(narrowerReaders(secret(['a', 'b'], ['a', 'b']), secret(['b'], ['b']))).toEqual(secret(['b'], ['b']));
  });
  it('a flag without its reason (damaged) gets one, so that it can be stored', () => {
    const { sensitivityReason: _reason, ...damaged } = secret([], []);
    expect(narrowerReaders(general(), damaged)).toMatchObject({ isConfidential: true, sensitivityReason: 'other', sensitivityNote: RESTORE_REVIEW_NOTE });
  });
});

describe('closedOffReaders', () => {
  it('general or confidential: nobody but the GM team and the requester, until a GM has looked', () => {
    expect(closedOffReaders(general(['a'], ['w']))).toEqual({ isConfidential: true, sensitivityReason: 'other', sensitivityNote: RESTORE_REVIEW_NOTE, relatedPersonIds: ['a'], watcherIds: ['w'], confidentialGrantIds: [] });
    expect(closedOffReaders(secret(['a'], ['a']))).toEqual(secret(['a'], []));
  });
});

describe('accountsAfterRestore', () => {
  const on = (role: AccountState['role']): AccountState => ({ role, active: true });
  const off = (role: AccountState['role']): AccountState => ({ role, active: false });
  const after = (restored: Record<string, AccountState>, before: Record<string, AccountState>) => Object.fromEntries(accountsAfterRestore(new Map(Object.entries(restored)), new Map(Object.entries(before))));

  it('switched off or lowered after the copy stays so; raised or switched on has to be done again', () => {
    expect(
      after(
        { boss: on('gm_admin'), left: on('gm_staff'), lowered: on('gm_staff'), raised: on('requester'), viewer: on('viewer'), back: off('requester') },
        { boss: on('gm_admin'), left: off('gm_staff'), lowered: on('requester'), raised: on('gm_staff'), viewer: on('requester'), back: on('requester') },
      ),
    ).toEqual({ boss: on('gm_admin'), left: off('gm_staff'), lowered: on('requester'), raised: on('requester'), viewer: on('viewer'), back: off('requester') });
  });
  it('somebody the time before says nothing of: as in the copy', () => {
    expect(after({ boss: on('gm_admin'), one: on('requester') }, { boss: on('gm_admin') })).toMatchObject({ one: on('requester') });
  });
  it('the GM Admin was handed over after the copy: the new one stays, the old one does not come back', () => {
    expect(after({ old: on('gm_admin'), next: on('gm_staff') }, { old: off('gm_admin'), next: on('gm_admin') })).toEqual({ old: off('gm_admin'), next: on('gm_admin') });
  });
  it('no GM Admin just before it either (that was the damage): those of the copy', () => {
    expect(after({ boss: on('gm_admin'), one: on('gm_staff') }, { boss: off('requester'), one: off('gm_staff') })).toEqual({ boss: on('gm_admin'), one: off('gm_staff') });
  });
});

describe('lastIssuedAfterRestore', () => {
  it('the highest of the numbers in use, the counter of the copy and that of just before', () => {
    expect(lastIssuedAfterRestore(['GM-0007', 'GM-0011', 'DEV-0003'], [9, 10])).toBe(11);
    expect(lastIssuedAfterRestore(['GM-0007'], [9, 14])).toBe(14);
    expect(lastIssuedAfterRestore(['GM-12345'], [])).toBe(12345);
    expect(lastIssuedAfterRestore([undefined, 'x', 'GM-'], [undefined, 'y'])).toBe(0);
  });
});

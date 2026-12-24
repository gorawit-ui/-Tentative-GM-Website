// TP05 — the board registry (D-TP-13/14/30): per-board label ID maps (matching by ID, never name or
// colour), the Trello member ↔ person binding (D-TP-10) and what a card's Members mean on a
// confidential card (D-TP-29: new members wait for the GM's confirmation). Synthetic IDs only.
import { describe, expect, it } from 'vitest';
import { addRelatedPersons } from './related-people';
import { LABEL_MASTER, classifyCardLabels } from './trello-taxonomy';
import {
  isTrelloId,
  pendingConfirmationIds,
  planBoardLabelMap,
  planBoardOwners,
  planBoardRegistration,
  planBoardRename,
  planCardMembers,
  planMemberBinding,
  resolveBoardLabels,
  type TrelloBoardFacts,
} from './trello-registry';

const BOARD_A = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const BOARD_B = 'b1b2c3d4e5f6a7b8c9d0e1f2';
const board = (overrides: Partial<TrelloBoardFacts> = {}): TrelloBoardFacts => ({ boardId: BOARD_A, name: 'GM Main', active: true, labelIds: {}, ownerPersonIds: [], ...overrides });
const lid = (n: number) => `lbl${String(n).padStart(6, '0')}`;

describe('isTrelloId', () => {
  it.each(['a1b2c3d4e5f6a7b8c9d0e1f2', 'lbl000001'])('%s is accepted', (id) => expect(isTrelloId(id)).toBe(true));
  it.each(['', 'short', 'has space 12345', 'a/b/c/d/e/f/g', 'x'.repeat(65), 'ลับ12345678'])('%j is refused', (id) => expect(isTrelloId(id)).toBe(false));
});

describe('planBoardRegistration', () => {
  it('registers a new board with a trimmed name', () => {
    expect(planBoardRegistration([], { boardId: BOARD_A, name: '  GM   Main ' })).toEqual({ boardId: BOARD_A, name: 'GM Main' });
  });
  it.each([
    ['bad ID', { boardId: 'x', name: 'GM' }, 'BOARD_ID_INVALID'],
    ['empty name', { boardId: BOARD_B, name: '   ' }, 'BOARD_NAME_INVALID'],
    ['over-long name', { boardId: BOARD_B, name: 'ก'.repeat(101) }, 'BOARD_NAME_INVALID'],
  ])('%s is refused', (_label, input, code) => {
    expect(() => planBoardRegistration([], input)).toThrow(expect.objectContaining({ code }));
  });
  it('the same board twice, or two boards with one name, is refused', () => {
    expect(() => planBoardRegistration([board()], { boardId: BOARD_A, name: 'Other' })).toThrow(expect.objectContaining({ code: 'BOARD_EXISTS' }));
    expect(() => planBoardRegistration([board()], { boardId: BOARD_B, name: ' gm main ' })).toThrow(expect.objectContaining({ code: 'BOARD_NAME_TAKEN' }));
  });
});

describe('planBoardRename (U09)', () => {
  const other = board({ boardId: BOARD_B, name: 'GM Second' });
  it('gives a board another name; its own name in other spacing or case is fine', () => {
    expect(planBoardRename([board(), other], { boardId: BOARD_A, name: ' GM  Office ' })).toEqual({ name: 'GM Office' });
    expect(planBoardRename([board(), other], { boardId: BOARD_A, name: 'gm main' })).toEqual({ name: 'gm main' });
  });
  it.each([
    ['another board’s name', { boardId: BOARD_A, name: 'gm second' }, 'BOARD_NAME_TAKEN'],
    ['no name', { boardId: BOARD_A, name: ' ' }, 'BOARD_NAME_INVALID'],
    ['a board that is not registered', { boardId: 'c1b2c3d4e5f6a7b8c9d0e1f2', name: 'X' }, 'BOARD_NOT_FOUND'],
  ])('%s is refused', (_label, input, code) => {
    expect(() => planBoardRename([board(), other], input)).toThrow(expect.objectContaining({ code }));
  });
});

describe('planBoardLabelMap', () => {
  const full = Object.fromEntries(LABEL_MASTER.map((label, index) => [label.code, lid(index + 1)]));

  it('accepts a code → Trello label ID map and reports what is still missing of the 42', () => {
    const plan = planBoardLabelMap(board(), { asset_building: lid(1), asset_maintenance: lid(2) });
    expect(plan.labelIds).toEqual({ asset_building: lid(1), asset_maintenance: lid(2) });
    expect(plan.missingCodes).toHaveLength(LABEL_MASTER.length - 2);
    expect(plan.complete).toBe(false);
  });
  it('a full map is complete', () => {
    expect(planBoardLabelMap(board(), full)).toMatchObject({ complete: true, missingCodes: [] });
  });
  it.each([
    ['an unknown code', { not_a_label: lid(1) }, 'LABEL_CODE_UNKNOWN'],
    ['a bad label ID', { asset_building: 'x' }, 'LABEL_ID_INVALID'],
    ['one Trello label for two codes', { asset_building: lid(1), admin_docs: lid(1) }, 'LABEL_ID_DUPLICATE'],
  ])('%s is refused', (_label, map, code) => {
    expect(() => planBoardLabelMap(board(), map)).toThrow(expect.objectContaining({ code }));
  });
  it('replaces the whole map (a removed code is gone), never merges', () => {
    const first = planBoardLabelMap(board(), { asset_building: lid(1), admin_docs: lid(2) });
    expect(planBoardLabelMap(board({ labelIds: first.labelIds }), { asset_building: lid(1) }).labelIds).toEqual({ asset_building: lid(1) });
  });
});

describe('planBoardOwners (D-TP-30: the default board of a creator)', () => {
  const other = board({ boardId: BOARD_B, name: 'GM Second', ownerPersonIds: ['gm.two@tdfb.co'] });
  it('sets the people whose new cards default to this board (deduplicated, order kept)', () => {
    expect(planBoardOwners([board(), other], BOARD_A, ['gm.one@tdfb.co', 'gm.one@tdfb.co', 'gm.three@tdfb.co'])).toEqual(['gm.one@tdfb.co', 'gm.three@tdfb.co']);
    expect(planBoardOwners([board(), other], BOARD_A, [])).toEqual([]);
  });
  it('a person defaults to one board only', () => {
    expect(() => planBoardOwners([board(), other], BOARD_A, ['gm.two@tdfb.co'])).toThrow(expect.objectContaining({ code: 'OWNER_BOARD_CONFLICT' }));
    expect(planBoardOwners([board(), other], BOARD_B, ['gm.two@tdfb.co'])).toEqual(['gm.two@tdfb.co']);
  });
  it('an unknown board is refused', () => {
    expect(() => planBoardOwners([board()], BOARD_B, [])).toThrow(expect.objectContaining({ code: 'BOARD_NOT_FOUND' }));
  });
});

describe('resolveBoardLabels: by ID, per board', () => {
  const a = board({ labelIds: { asset_building: lid(1), asset_maintenance: lid(2), urgent: lid(3), confidential: lid(4), wh300: lid(5) } });
  const b = board({ boardId: BOARD_B, labelIds: { asset_building: lid(11), asset_maintenance: lid(12) } });

  it('maps the label IDs on a card to codes that classifyCardLabels understands', () => {
    const codes = resolveBoardLabels(a, [lid(1), lid(2), lid(3), lid(5)]);
    expect(codes).toEqual(['asset_building', 'asset_maintenance', 'urgent', 'wh300']);
    expect(classifyCardLabels(codes)).toMatchObject({ ok: true, category: 'assets_facilities', topic: 'asset_maintenance', priority: 'urgent', locationId: 'loc-wh300', isConfidential: false });
  });
  it('the same ID means nothing on another board; unknown IDs are ignored; a repeated ID counts once', () => {
    expect(resolveBoardLabels(b, [lid(1), lid(2)])).toEqual([]);
    expect(resolveBoardLabels(a, [lid(1), lid(1), 'zzzzzzzz9'])).toEqual(['asset_building']);
  });
  it('the confidential label is read from its ID, not its name', () => {
    expect(classifyCardLabels(resolveBoardLabels(a, [lid(1), lid(4)]))).toMatchObject({ ok: true, isConfidential: true });
  });
});

describe('planMemberBinding (D-TP-10, FU-54)', () => {
  const others = [{ personId: 'someone.else@tdfb.co', trelloMemberId: 'mem000000000000000000001' }];
  it('binds a Trello member ID to a person; clearing is allowed', () => {
    expect(planMemberBinding('gm.one@tdfb.co', 'mem000000000000000000002', others)).toEqual({ trelloMemberId: 'mem000000000000000000002' });
    expect(planMemberBinding('gm.one@tdfb.co', undefined, others)).toEqual({ trelloMemberId: undefined });
  });
  it('one member ID can belong to one person only; the same person keeps their own', () => {
    expect(() => planMemberBinding('gm.one@tdfb.co', 'mem000000000000000000001', others)).toThrow(expect.objectContaining({ code: 'MEMBER_ID_TAKEN' }));
    expect(planMemberBinding('someone.else@tdfb.co', 'mem000000000000000000001', others)).toEqual({ trelloMemberId: 'mem000000000000000000001' });
  });
  it('a malformed ID is refused', () => {
    expect(() => planMemberBinding('gm.one@tdfb.co', 'bad', others)).toThrow(expect.objectContaining({ code: 'MEMBER_ID_INVALID' }));
  });
});

describe('planCardMembers (D-TP-10, D-TP-29)', () => {
  const GM1 = 'gm.one@tdfb.co';
  const GM2 = 'gm.two@tdfb.co';
  const STAFF = 'staff@tdfb.co';
  const directory = {
    mem1: { personId: GM1, isGm: true },
    mem2: { personId: GM2, isGm: true },
    mem3: { personId: STAFF, isGm: false },
  };
  const base = { currentRelatedIds: [] as string[], currentGrantIds: [] as string[] | undefined, requesterId: undefined as string | undefined };

  it('first mapped GM is the PIC, the rest are related; members nobody knows are reported, never guessed', () => {
    const plan = planCardMembers({ ...base, isConfidential: false, memberIds: ['mem2', 'mem1', 'memX', 'mem3'], directory });
    expect(plan).toMatchObject({ assigneeId: GM2, relatedPersonIds: [GM1, STAFF], unmappedMemberIds: ['memX'] });
  });
  it('no mapped GM → no PIC (the card stays unassigned)', () => {
    expect(planCardMembers({ ...base, isConfidential: false, memberIds: ['mem3'], directory })).toMatchObject({ assigneeId: undefined, relatedPersonIds: [STAFF] });
  });
  it('a general card: related people read it as before; no grant list', () => {
    const plan = planCardMembers({ ...base, isConfidential: false, memberIds: ['mem1', 'mem3'], directory });
    expect(plan.confidentialGrantIds).toBeUndefined();
    expect(plan.pendingConfirmationIds).toEqual([]);
  });
  it('a confidential card: new members become related but are NOT granted — they wait for the GM', () => {
    const plan = planCardMembers({ ...base, isConfidential: true, memberIds: ['mem1', 'mem2', 'mem3'], directory });
    expect(plan.relatedPersonIds).toEqual([GM2, STAFF]);
    expect(plan.confidentialGrantIds).toEqual([]);
    // GM read every request already, so only the non-GM member waits.
    expect(plan.pendingConfirmationIds).toEqual([STAFF]);
  });
  it('a grant the GM already confirmed is kept; a member removed from the card loses the grant', () => {
    const kept = planCardMembers({ ...base, isConfidential: true, currentRelatedIds: [STAFF], currentGrantIds: [STAFF], memberIds: ['mem1', 'mem3'], directory });
    expect(kept.confidentialGrantIds).toEqual([STAFF]);
    expect(kept.pendingConfirmationIds).toEqual([]);
    const removed = planCardMembers({ ...base, isConfidential: true, currentRelatedIds: [STAFF], currentGrantIds: [STAFF], memberIds: ['mem1'], directory });
    expect(removed.relatedPersonIds).toEqual([]);
    expect(removed.confidentialGrantIds).toEqual([]);
  });
  describe('a job that has its people already (D-TP-52/59)', () => {
    const read = (memberIds: string[], people: { currentAssigneeId?: string; currentHandlerId?: string; currentRelatedIds?: string[] }) => {
      const { assigneeId, handlerId, relatedPersonIds } = planCardMembers({ ...base, isConfidential: false, memberIds, directory, ...people });
      return [assigneeId, handlerId, relatedPersonIds];
    };
    it('the owner stays while on the card, in whatever order Trello lists them', () => {
      expect(read(['mem2', 'mem1'], { currentAssigneeId: GM1 })).toEqual([GM1, undefined, [GM2]]);
      expect(read(['mem2', 'mem3', 'mem1'], { currentAssigneeId: GM1, currentHandlerId: GM2 })).toEqual([GM1, GM2, [STAFF]]);
    });
    it('the owner taken off: a GM just added takes over, else the second GM, else one already there', () => {
      const three = { ...directory, mem4: { personId: 'gm.three@tdfb.co', isGm: true } };
      expect(planCardMembers({ ...base, isConfidential: false, directory: three, memberIds: ['mem2', 'mem4'], currentAssigneeId: GM1, currentHandlerId: GM2 })).toMatchObject({ assigneeId: 'gm.three@tdfb.co', handlerId: GM2, relatedPersonIds: [] });
      expect(planCardMembers({ ...base, isConfidential: false, directory: three, memberIds: ['mem4', 'mem2'], currentAssigneeId: GM1, currentHandlerId: GM2, currentRelatedIds: ['gm.three@tdfb.co'] })).toMatchObject({ assigneeId: GM2, handlerId: undefined, relatedPersonIds: ['gm.three@tdfb.co'] });
      expect(read(['mem2', 'mem3'], { currentAssigneeId: GM1, currentRelatedIds: [GM2, STAFF] })).toEqual([GM2, undefined, [STAFF]]);
    });
    it('the second GM taken off, or nobody left', () => {
      expect(read(['mem1'], { currentAssigneeId: GM1, currentHandlerId: GM2 })).toEqual([GM1, undefined, []]);
      expect(read([], { currentAssigneeId: GM1, currentHandlerId: GM2 })).toEqual([undefined, undefined, []]);
    });
  });
  it('the requester is never added as related, and a person is listed once', () => {
    const plan = planCardMembers({ ...base, requesterId: STAFF, isConfidential: false, memberIds: ['mem1', 'mem3', 'mem3'], directory });
    expect(plan.relatedPersonIds).toEqual([]);
  });
  it('a card that just became confidential keeps nobody’s access until the GM confirms', () => {
    const plan = planCardMembers({ ...base, isConfidential: true, currentRelatedIds: [STAFF], currentGrantIds: undefined, memberIds: ['mem1', 'mem3'], directory });
    expect(plan.pendingConfirmationIds).toEqual([STAFF]);
  });
});

describe('pendingConfirmationIds', () => {
  it('lists related people without a confirmed grant on a confidential request; none on a general one', () => {
    expect(pendingConfirmationIds({ isConfidential: true, relatedPersonIds: ['a@tdfb.co', 'b@tdfb.co'], confidentialGrantIds: ['a@tdfb.co'] })).toEqual(['b@tdfb.co']);
    expect(pendingConfirmationIds({ isConfidential: false, relatedPersonIds: ['a@tdfb.co'] })).toEqual([]);
    expect(pendingConfirmationIds({ isConfidential: true, relatedPersonIds: ['a@tdfb.co', 'b@tdfb.co'] }, (id) => id === 'a@tdfb.co')).toEqual(['b@tdfb.co']);
  });
});

describe('confirming a waiting member uses the existing grant path (C3, FU-07)', () => {
  const GM = { personId: 'gm.one@tdfb.co', role: 'gm_staff' as const };
  const state = { source: 'trello' as const, isConfidential: true, relatedPersonIds: ['staff@tdfb.co'], confidentialGrantIds: [] as string[], lastUpdatedAt: 1 };

  it('a GM adds the already-related person with the separate confirmation → the grant is recorded; without it nothing changes', () => {
    expect(() => addRelatedPersons(state, { actor: GM, now: 2, personIds: ['staff@tdfb.co'] })).toThrow(expect.objectContaining({ code: 'CONFIDENTIAL_GRANT_REQUIRED' }));
    const { state: next } = addRelatedPersons(state, { actor: GM, now: 2, personIds: ['staff@tdfb.co'], confirmConfidentialGrant: true });
    expect(next.confidentialGrantIds).toEqual(['staff@tdfb.co']);
    expect(next.relatedPersonIds).toEqual(['staff@tdfb.co']);
    expect(pendingConfirmationIds(next)).toEqual([]);
  });
});

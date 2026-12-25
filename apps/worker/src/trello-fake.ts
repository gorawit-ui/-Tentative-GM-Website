// Y01 — a Trello in memory, for tests and the local emulators: no network, no token, nothing kept. It does
// what the port (`./trello`) says, keeps the actions a webhook would tell of (Y03), and answers as told:
// a failure before anything was done, or one after it was done (the answer that never came back).
// How the real Trello words its answers is not copied here; that is checked at Y05 (FU-65).
import type { CardChange } from '@gm/domain';
import { instantOfObjectId, type Instant } from '@gm/time';
import { MAX_TRELLO_PAGE, type TrelloAnswer, type TrelloCard, type TrelloClient, type TrelloFailure } from './trello';

export interface FakeTrelloBoard {
  readonly boardId: string;
  readonly listIds: readonly string[];
  readonly labelIds: readonly string[];
  readonly memberIds: readonly string[];
}

export interface FakeTrelloAction {
  readonly actionId: string;
  readonly kind: 'created' | 'updated' | 'commented' | 'removed';
  readonly cardId: string;
  /** `bot` = through the port, `person` = on the board. */
  readonly by: 'bot' | 'person';
  readonly text?: string;
  /** Members called in a comment. */
  readonly mentioned?: readonly string[];
}

export type FakeTrelloFailure = Omit<TrelloFailure, 'ok'> & { /** It was done, and only the answer was lost. */ readonly done?: boolean };

export interface FakeTrello {
  readonly client: TrelloClient;
  readonly actions: readonly FakeTrelloAction[];
  /** Calls made through the port, failed ones too. */
  readonly calls: readonly (keyof TrelloClient)[];
  cards(): readonly TrelloCard[];
  /** Someone makes, changes or deletes a card on the board itself. */
  personCreates(card: Partial<TrelloCard> & Pick<TrelloCard, 'boardId'>): TrelloCard;
  personEdits(cardId: string, change: Partial<Omit<TrelloCard, 'cardId'>>): TrelloCard;
  personDeletes(cardId: string): void;
  /** How the next calls end, in order; after them every call works. */
  fail(...failures: FakeTrelloFailure[]): void;
}

const refuse = (code: string): TrelloFailure => ({ ok: false, kind: 'permanent', code });
const NOT_FOUND: TrelloFailure = { ok: false, kind: 'not_found', code: 'TRELLO_NOT_FOUND' };

export function fakeTrello(options: { readonly boards: readonly FakeTrelloBoard[]; readonly now: () => Instant }): FakeTrello {
  const boards = new Map(options.boards.map((board) => [board.boardId, board]));
  const cards = new Map<string, TrelloCard>();
  const actions: FakeTrelloAction[] = [];
  const calls: (keyof TrelloClient)[] = [];
  const failures: FakeTrelloFailure[] = [];
  let made = 0;
  /** Like Trello's: when it was made, then a counter. */
  const newId = () => `${Math.floor(options.now() / 1000).toString(16).padStart(8, '0')}${(++made).toString(16).padStart(16, '0')}`;
  const record = (action: Omit<FakeTrelloAction, 'actionId'>): string => {
    const actionId = newId();
    actions.push({ actionId, ...action });
    return actionId;
  };
  const put = (card: TrelloCard): TrelloCard => {
    cards.set(card.cardId, card);
    return card;
  };
  const there = (cardId: string): TrelloCard => {
    const card = cards.get(cardId);
    if (card === undefined) throw new Error(`fake Trello: no card ${cardId}`);
    return card;
  };
  /** What a board would not take. */
  const wrongFor = (board: FakeTrelloBoard, { name, labelIds = [], memberIds = [] }: CardChange): TrelloFailure | undefined => {
    if (name?.trim() === '') return refuse('TRELLO_NAME_INVALID');
    if (labelIds.some((id) => !board.labelIds.includes(id))) return refuse('TRELLO_LABEL_INVALID');
    if (memberIds.some((id) => !board.memberIds.includes(id))) return refuse('TRELLO_MEMBER_INVALID');
    return undefined;
  };

  async function answer<T>(call: keyof TrelloClient, act: () => TrelloAnswer<T>): Promise<TrelloAnswer<T>> {
    calls.push(call);
    const failure = failures.shift();
    if (failure === undefined) return act();
    const { done, ...said } = failure;
    if (done === true) act();
    return { ok: false, ...said };
  }

  const client: TrelloClient = {
    getCard: (cardId) =>
      answer('getCard', () => {
        const card = cards.get(cardId);
        return card === undefined ? NOT_FOUND : { ok: true, value: card };
      }),
    listCards: (boardId, { limit, after, madeSince = 0 }) =>
      answer('listCards', () => {
        if (!boards.has(boardId)) return NOT_FOUND;
        if (!Number.isInteger(limit) || limit < 1 || limit > MAX_TRELLO_PAGE) return refuse('TRELLO_LIMIT_INVALID');
        const rest = [...cards.values()].filter((card) => card.boardId === boardId && (after === undefined || card.cardId > after) && (instantOfObjectId(card.cardId) ?? 0) >= madeSince).sort((a, b) => (a.cardId < b.cardId ? -1 : 1));
        const page = rest.slice(0, limit);
        return { ok: true, value: { cards: page, ...(rest.length > limit ? { next: page.at(-1)!.cardId } : {}) } };
      }),
    createCard: ({ listId, name, description, labelIds, memberIds }) =>
      answer('createCard', () => {
        const board = [...boards.values()].find((one) => one.listIds.includes(listId));
        if (board === undefined) return NOT_FOUND;
        const wrong = wrongFor(board, { name, labelIds, memberIds });
        if (wrong !== undefined) return wrong;
        const card = put({ cardId: newId(), boardId: board.boardId, listId, name, description, labelIds: [...labelIds], memberIds: [...memberIds], complete: false, archived: false });
        record({ kind: 'created', cardId: card.cardId, by: 'bot' });
        return { ok: true, value: card };
      }),
    updateCard: (cardId, change) =>
      answer('updateCard', () => {
        const card = cards.get(cardId);
        if (card === undefined) return NOT_FOUND;
        const wrong = wrongFor(boards.get(card.boardId)!, change);
        if (wrong !== undefined) return wrong;
        const next = put({ ...card, ...change });
        record({ kind: 'updated', cardId, by: 'bot' });
        return { ok: true, value: next };
      }),
    addComment: (cardId, { text, mentionMemberIds }) =>
      answer('addComment', () => {
        if (!cards.has(cardId)) return NOT_FOUND;
        if (text.trim() === '') return refuse('TRELLO_COMMENT_INVALID');
        return { ok: true, value: { actionId: record({ kind: 'commented', cardId, by: 'bot', text, ...(mentionMemberIds.length === 0 ? {} : { mentioned: mentionMemberIds }) }) } };
      }),
  };

  return {
    client,
    actions,
    calls,
    cards: () => [...cards.values()],
    personCreates: (given) => {
      const board = boards.get(given.boardId);
      if (board === undefined) throw new Error(`fake Trello: no board ${given.boardId}`);
      const card = put({ cardId: newId(), listId: board.listIds[0] ?? '', name: 'การ์ดใหม่', description: '', labelIds: [], memberIds: [], complete: false, archived: false, ...given });
      record({ kind: 'created', cardId: card.cardId, by: 'person' });
      return card;
    },
    personEdits: (cardId, change) => {
      const before = there(cardId);
      // Moved: Trello keeps of its labels and members what the other board has too.
      const elsewhere = change.boardId !== undefined && change.boardId !== before.boardId;
      const board = !elsewhere ? undefined : boards.get(change.boardId);
      const moved = !elsewhere ? {} : { listId: board?.listIds[0] ?? '', labelIds: before.labelIds.filter((id) => board?.labelIds.includes(id) === true), memberIds: before.memberIds.filter((id) => board?.memberIds.includes(id) === true) };
      const card = put({ ...before, ...moved, ...change });
      record({ kind: 'updated', cardId, by: 'person' });
      return card;
    },
    personDeletes: (cardId) => {
      cards.delete(there(cardId).cardId);
      record({ kind: 'removed', cardId, by: 'person' });
    },
    fail: (...next) => {
      failures.push(...next);
    },
  };
}

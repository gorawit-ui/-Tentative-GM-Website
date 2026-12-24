// Y01 — what the sync needs of Trello, and nothing more (Trello-Pivot §3, D-TP-14/21). The only
// implementation is the stand-in (`./trello-fake`): no code here can reach the real Trello, whose adapter
// is Y05 (needs FU-52/53/54/65). Rules of the port, whoever implements it:
//   - there is no way to delete a card for good: ending one is `archived` (both sides, D-TP-14);
//   - it never retries by itself and never throws for an answer it understood: the caller settles it;
//   - `unknown` = it may have been done. Trello has no idempotency key, so the caller looks before it does
//     it again: the card of a request is found by OSS's own line in its text (`linkedRequestId`);
//   - every write is told what it became (the card), never which action it was: only a comment has an ID.
//     Which webhook is our own echo is therefore settled by comparing (`cardDifferences`), not by action ID;
//   - nothing of a card, a member or the token goes to the log.
import type { CardChange, CardContent, TrelloCardFacts } from '@gm/domain';
import type { Instant } from '@gm/time';

export interface TrelloCard extends TrelloCardFacts {
  /** Information only (“อยู่ใน list …”), never a status (D-TP-40). */
  readonly listId: string;
}

export interface NewTrelloCard extends Pick<CardContent, 'name' | 'description' | 'labelIds' | 'memberIds'> {
  /** The board's “OSS Inbox”. */
  readonly listId: string;
}

export type TrelloFailureKind =
  /** No such card (or none the bot may see): it was deleted or moved out of reach. */
  | 'not_found'
  /** Not done; worth another try (rate limit, Trello not reached). */
  | 'retryable'
  /** It may have been done. */
  | 'unknown'
  /** Refused because of what was asked (a label of another board): the same again will not help. */
  | 'permanent'
  /** The key, token or bot account does not work: nothing will, until an Admin sees to it. */
  | 'unavailable';

export interface TrelloFailure {
  readonly ok: false;
  readonly kind: TrelloFailureKind;
  /** `TRELLO_…`: safe for the log. */
  readonly code: string;
  readonly retryAfterMs?: number;
}
export type TrelloAnswer<T> = { readonly ok: true; readonly value: T } | TrelloFailure;

export interface TrelloCardPage {
  readonly cards: readonly TrelloCard[];
  /** Where the next page starts; absent = this was the last. */
  readonly next?: string;
}

/** A comment of the bot. The people to call are given by member ID: how Trello writes a mention is the adapter's. */
export interface NewTrelloComment {
  readonly text: string;
  readonly mentionMemberIds: readonly string[];
}

/** One listing never asks for more than this. */
export const MAX_TRELLO_PAGE = 100;

export interface TrelloClient {
  getCard(cardId: string): Promise<TrelloAnswer<TrelloCard>>;
  /** The cards of a board, archived ones too, a page at a time (the nightly round, Y04); `madeSince`: no older ones. */
  listCards(boardId: string, page: { readonly limit: number; readonly after?: string; readonly madeSince?: Instant }): Promise<TrelloAnswer<TrelloCardPage>>;
  createCard(card: NewTrelloCard): Promise<TrelloAnswer<TrelloCard>>;
  /** Only the given fields; label and member lists are the whole list. */
  updateCard(cardId: string, change: CardChange): Promise<TrelloAnswer<TrelloCard>>;
  addComment(cardId: string, comment: NewTrelloComment): Promise<TrelloAnswer<{ readonly actionId: string }>>;
}

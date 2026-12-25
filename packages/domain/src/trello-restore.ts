// FU-92 (D-TP-82) — cards of jobs that went back to an older copy of the database, pure. Trello did not go back with
// them, so the two sides disagree about everything since the copy. Which side is right depends on why the copy was put
// back, which only a person knows (`CardRule`); whichever it is:
//   - nobody sees more than just before the restore (D-TP-81): a confidential job stays so, somebody taken off a job and
//     not yet off its card does not get back in through the card;
//   - what is written only on Trello — the words of a card — is never thrown away unless it was asked for.
// Everything else is left to the rules both ways already have (./trello-incoming, ./trello-sync): what is worked out here
// is only what OSS is to remember of a card, `sent` and `seen`.
import { cardFor, type CardContext, type CardField, type CardJob, type TrelloCardFacts } from './trello-card';
import { LABEL_FIELDS, codesOf, seenCard, seenFields, withFields, type SeenCard } from './trello-incoming';
import { sentCard, type JobCardState, type SentCard } from './trello-sync';

/**
 * `jobs_follow_cards`: the database was damaged or lost, so the cards are ahead of the jobs and bring them up to date.
 * `cards_follow_jobs`: the copy was put back to undo something that had reached the cards; they go back too.
 */
export const CARD_RULES = ['jobs_follow_cards', 'cards_follow_jobs'] as const;
export type CardRule = (typeof CARD_RULES)[number];

/** A card and its job just before the restore. */
export interface CardBefore {
  /** What its card would have said; the words are not needed: OSS has no command that changes them. */
  readonly job: Omit<CardJob, 'url' | 'requestNumber' | 'title' | 'description'>;
  /** Everybody the job had, on whichever card. */
  readonly peopleIds: readonly string[];
  readonly sent: SentCard;
  readonly seen: SeenCard;
}

export interface CardMemory {
  readonly sent?: SentCard;
  readonly seen?: SeenCard;
}

const COMPARED: readonly CardField[] = [...LABEL_FIELDS, 'confidential', 'team', 'hold', 'complete', 'archived'];
const changed = (a: SentCard, b: SentCard) => (field: CardField): boolean => {
  if (field === 'complete' || field === 'archived') return a[field] !== b[field];
  const [one, other] = [codesOf(a, [field]), codesOf(b, [field])];
  return one.length !== other.length || one.some((code) => !other.includes(code));
};
const without = (ids: readonly string[], left: readonly string[]) => ids.filter((id) => !left.includes(id));

/** What OSS remembers of a live card of `job`, which went back. `before` absent = nobody knows how it was. */
export function restoredCard(rule: CardRule, job: CardJob, context: CardContext, before?: CardBefore): CardMemory {
  // As OSS left the card, so what the job says now is OSS's change. Not known: `unknownCard`, once the card is read.
  if (rule === 'cards_follow_jobs') return before === undefined ? {} : { sent: before.sent, seen: before.seen };

  // As if the card said what the job says, so whatever else it says was done on the card.
  const { name, description, labelIds, memberIds, complete, archived } = cardFor(job, context);
  const sent = sentCard(job);
  const seen = seenCard({ cardId: '', boardId: context.board.boardId, name, description, labelIds, memberIds, complete, archived }, context, !job.isConfidential);
  if (before === undefined) return { sent, seen };

  // Except where OSS had moved and the card had not been told: there the card is behind, not ahead.
  const said = sentCard({ ...before.job, url: '', requestNumber: '', title: '' }, before.sent);
  const late = COMPARED.filter(changed(said, before.sent));
  const hidden = late.includes('confidential');
  // A category and its topic are one thing, and so are `ลับ` and whether the words are shown.
  const fields: readonly CardField[] = [...late, ...(late.includes('category') || late.includes('topic') ? (['category', 'topic'] as const) : []), ...(hidden ? (['title', 'description'] as const) : [])];
  // On the card although OSS had taken them off the job, or off this card; or put on by OSS, and Trello did not take them.
  const off = before.seen.personIds.filter((id) => !before.peopleIds.includes(id) || (before.sent.personIds.includes(id) && !before.job.personIds.includes(id)));
  const never = without(before.sent.personIds, before.seen.personIds);
  const people = (ids: readonly string[]) => [...ids, ...without(off, ids)];
  const [was, now] = [withFields(sent, before.sent, fields), seenFields(seen, before.seen, fields)];
  const personIds = people(without(now.personIds, never));
  return {
    sent: { ...was, isConfidential: hidden ? before.sent.isConfidential : was.isConfidential, personIds: people(was.personIds) },
    seen: {
      ...now,
      isConfidential: hidden ? before.seen.isConfidential : now.isConfidential,
      personIds,
      ids: { ...now.ids, ...Object.fromEntries(off.flatMap((id) => (before.seen.ids[id] === undefined ? [] : [[id, before.seen.ids[id]]]))) },
    },
  };
}

/**
 * A card that goes back with its job, and nobody knows how OSS left it: as it is now, so that it is only written — except
 * for what keeps people out, the one trace there may be of it. `ลับ` on the card makes the job confidential, and whoever
 * the job would let in through this card (`readerIds`) and is not on it any more is taken off the job.
 */
export function unknownCard(card: TrelloCardFacts, context: CardContext, job: { readonly isConfidential: boolean; readonly readerIds: readonly string[] }): Required<CardMemory> {
  const now = seenCard(card, context, !job.isConfidential);
  const missing = Object.entries(context.directory).filter(([, { personId }]) => job.readerIds.includes(personId) && !now.personIds.includes(personId));
  const seen: SeenCard = {
    ...now,
    labelCodes: now.labelCodes.filter((code) => job.isConfidential || code !== 'confidential'),
    personIds: [...now.personIds, ...missing.map(([, { personId }]) => personId)],
    ids: { ...now.ids, ...Object.fromEntries(missing.map(([memberId, { personId }]) => [personId, memberId])) },
  };
  const { ids: _ids, ...sent } = seen;
  return { sent, seen };
}

export interface FoundCard {
  readonly boardId: string;
  readonly cardId: string;
  readonly main: boolean;
  readonly archived: boolean;
  readonly complete: boolean;
}

/**
 * Nobody kept which card was whose, and a job turns out to have more than one: a card put away unfinished while another
 * is still there is one OSS had archived because the job left that board, not a job somebody cancelled. The card made
 * last is where the job went.
 */
export function settleFoundCards(cards: readonly FoundCard[]): readonly { readonly boardId: string; readonly main: boolean; readonly state: Exclude<JobCardState, 'lost'> }[] {
  const away = (card: FoundCard) => card.archived && !card.complete;
  const newest = (list: readonly FoundCard[]) => [...list].sort((a, b) => (a.cardId < b.cardId ? 1 : -1))[0];
  const there = cards.filter((card) => !away(card));
  const main = there.find((card) => card.main) ?? newest(there) ?? newest(cards);
  return cards.map((card) => ({ boardId: card.boardId, main: card === main, state: card === main || !away(card) ? 'live' : 'retired' }));
}

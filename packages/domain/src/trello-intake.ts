// Y04 — cards that are no job of OSS yet, and cards that went somewhere (D-TP-5/10/14/19/25/28/29/51, D-TP-67), pure.
//   - `newCard`: is a card of the team's boards a job, something for people to put right, or nobody's business? A
//     card without a category or a topic is the last one, whatever else it says: nothing of it is kept.
//   - A card that was finished or thrown away before its board was looked at the first time stays history on Trello.
//     One made since then and finished before OSS saw it was work all the same: it comes in, and is then closed.
//   - `takenCard`: a new job starts with everything on its card but `Hold`, “done” and a place OSS does not have.
//     Those are left as changes nobody has taken in yet, so the way back (./trello-incoming) does each with its own rules.
//   - `cardPlace`: a job's card is where it was, was moved to another board of the team, or is gone.
import type { Instant } from '@gm/time';
import { readCard, type CardContext, type CardProblem, type CardReading, type TrelloCardFacts } from './trello-card';
import { seenCard, labelField, type SeenCard } from './trello-incoming';
import { resolveBoardLabels, type TrelloBoardFacts } from './trello-registry';
import { sameSentCard, type SentCard } from './trello-sync';
import { cardLabelCodes } from './trello-taxonomy';

/** FU-79(2): why a job is confidential when `ลับ` came from its card. */
export const SECRET_FROM_TRELLO = 'ติดลับจาก Trello';

export type JobReading = Extract<CardReading, { kind: 'job' }>;

export type NewCard =
  | { readonly kind: 'leave' }
  /** “ยังไม่ระบุประเภท”; the name of a card with `ลับ` on it is not taken along. */
  | { readonly kind: 'unclassified'; readonly problems: readonly CardProblem[]; readonly isConfidential: boolean; readonly title?: string }
  | { readonly kind: 'job'; readonly reading: JobReading; /** It was there before OSS looked at the board: it comes in without a word. */ readonly early: boolean };

/** `since`: when OSS first looked at this board; absent = not yet, so whatever is there was there before. */
export function newCard(card: TrelloCardFacts, context: CardContext, since: Instant | undefined): NewCard {
  const reading = readCard(card, context);
  if (reading.kind === 'not_synced') return { kind: 'leave' };
  // Thrown away without being done.
  if (card.archived && !card.complete) return { kind: 'leave' };
  if (reading.kind === 'unclassified') {
    if (card.complete) return { kind: 'leave' };
    const isConfidential = resolveBoardLabels(context.board, card.labelIds).some((code) => labelField(code) === 'confidential');
    const title = card.name.replace(/\s+/g, ' ').trim();
    return { kind: 'unclassified', problems: reading.problems, isConfidential, ...(isConfidential || title === '' ? {} : { title }) };
  }
  const early = since === undefined || reading.createdAt === undefined || reading.createdAt < since;
  return card.complete && early ? { kind: 'leave' } : { kind: 'job', reading, early };
}

/** What to remember of a card just taken in: what OSS says of it, and what was seen on it. */
export function takenCard(card: TrelloCardFacts, context: CardContext, reading: JobReading, job: { readonly title: string; readonly locationId?: string | undefined; readonly personIds: readonly string[] }): { readonly sent: SentCard; readonly seen: SeenCard } {
  const now = seenCard(card, context, !reading.isConfidential);
  const left = (code: string) => labelField(code) === 'hold' || (labelField(code) === 'location' && job.locationId === undefined);
  return {
    sent: {
      isConfidential: reading.isConfidential,
      ...(reading.isConfidential ? {} : { title: job.title, ...(reading.description === undefined ? {} : { description: reading.description }) }),
      labelCodes: cardLabelCodes({ ...reading, locationId: job.locationId, onHold: false }),
      personIds: job.personIds,
      complete: false,
      archived: false,
    },
    seen: { ...now, labelCodes: now.labelCodes.filter((code) => !left(code)), complete: false, archived: false },
  };
}

/** Somebody changed a card since it was last looked at: the webhook did not say so, or was lost. */
export const cardChanged = (seen: SeenCard | undefined, card: TrelloCardFacts, context: CardContext): boolean => seen === undefined || !sameSentCard(seenCard(card, context, !seen.isConfidential, seen), seen);

export type CardPlace = 'here' | 'moved' | 'gone';

/**
 * Only the main owner's card takes its job along to another board of the team; the second owner's is on their own
 * board or nowhere (D-TP-52), and a board carries one card of a job.
 */
export function cardPlace(at: { readonly boardId: string; readonly main: boolean; readonly otherBoardIds: readonly string[] }, card: Pick<TrelloCardFacts, 'boardId'> | undefined, boards: readonly TrelloBoardFacts[]): CardPlace {
  if (card === undefined) return 'gone';
  if (card.boardId === at.boardId) return 'here';
  return at.main && !at.otherBoardIds.includes(card.boardId) && boards.some((board) => board.boardId === card.boardId && board.active) ? 'moved' : 'gone';
}

/**
 * A card on its new board. Trello keeps of its labels what it finds there, so what they say is not what somebody
 * decided: they count as OSS's own last words, and it puts right what differs from the job. `ลับ` counts at once.
 */
export function movedCard(before: { readonly sent?: SentCard | undefined; readonly seen?: SeenCard | undefined }, card: TrelloCardFacts, context: CardContext): { readonly sent?: SentCard; readonly seen?: SeenCard } {
  const { sent, seen } = before;
  if (sent === undefined || seen === undefined) return {};
  const now = seenCard(card, context, !seen.isConfidential);
  const labelCodes = now.labelCodes.filter((code) => labelField(code) !== 'confidential' || seen.labelCodes.includes(code));
  const ids = Object.fromEntries(Object.entries({ ...now.ids, ...Object.fromEntries(seen.personIds.flatMap((id) => (seen.ids[id] === undefined ? [] : [[id, seen.ids[id]]]))) }).filter(([key]) => labelCodes.includes(key) || seen.personIds.includes(key)));
  return { sent: { ...sent, labelCodes }, seen: { ...seen, labelCodes, ids } };
}

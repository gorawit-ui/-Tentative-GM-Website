// FU-92 (D-TP-82) — what is stored of a card whose job went back to an older copy of the database: by the restore script
// for the cards somebody still knows of (admin/restore-trello), by the worker for those it finds on the boards
// (trello-reconcile). The rules are in @gm/domain (trello-restore.ts).
import type { RequestRecord } from '@gm/contracts';
import { cardPeople, planJobCards, restoredCard, sentCard, type CardContext, type CardMemory, type CardRule, type TrelloBoardFacts } from '@gm/domain';
import { cardJobOf, jobCardsInput, type StoredCard, type TrelloLink } from './trello-links';

/** What the cards of a job depend on. */
export type CardsRecord = Pick<
  RequestRecord,
  'request_number' | 'summary_title' | 'description' | 'status' | 'category' | 'topic' | 'priority' | 'location_id' | 'team_labels' | 'is_confidential' | 'created_by_id' | 'assignee_id' | 'handler_id' | 'requester_id' | 'related_person_ids' | 'confidential_grant_ids'
>;

/** Who OSS has on the card of this board; on one the job as it is now would leave, whoever its place in the job has. */
export function peopleOnCard(record: CardsRecord, link: TrelloLink, boards: readonly TrelloBoardFacts[], boardId: string): readonly string[] {
  const input = jobCardsInput(record, link);
  const main = link.cards[boardId]?.main === true;
  const second = !main || Object.entries(link.cards).some(([other, card]) => other !== boardId && (card.state === 'live' || card.state === 'creating') && !card.main);
  const planned = planJobCards(input, boards).cards.find((card) => card.boardId === boardId)?.personIds ?? [];
  return planned.length > 0 ? planned : cardPeople(input, { main, second });
}

/** The job, on every card, and who asked for it. */
const peopleOfJob = (record: CardsRecord) => [record.assignee_id, record.handler_id, record.requester_id, ...record.related_person_ids].filter((id) => id !== undefined);

/**
 * `record`: the job as it is after the restore. `before`: the job and its card just before it. Without it only `entry` as
 * the copy has it is known, which tells one thing: whom Trello would not take on that card.
 */
export function memoryOfRestored(rule: CardRule, record: CardsRecord, link: TrelloLink, on: { readonly boardId: string; readonly context: CardContext; readonly boards: readonly TrelloBoardFacts[] }, before?: CardsRecord): CardMemory {
  const { boardId, context, boards } = on;
  const entry: StoredCard | undefined = link.cards[boardId];
  const job = cardJobOf(record, '', peopleOnCard(record, link, boards, boardId));
  if (entry?.sent === undefined || entry.seen === undefined) return restoredCard(rule, job, context);
  const { sent, seen } = entry;
  if (before !== undefined) return restoredCard(rule, job, context, { job: cardJobOf(before, '', peopleOnCard(before, link, boards, boardId)), peopleIds: peopleOfJob(before), sent, seen });
  if (rule === 'cards_follow_jobs') return restoredCard(rule, job, context);
  return restoredCard(rule, job, context, { job, peopleIds: peopleOfJob(record), sent: { ...sentCard(job), personIds: sent.personIds }, seen });
}

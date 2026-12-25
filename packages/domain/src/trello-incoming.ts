// Y03 — Trello → OSS, the rules (D-TP-10/14/28/29/51/52/64, D-TP-66), pure. What people changed on the cards of a job
// since OSS last saw them (`seen`), and the next step that takes it into the job. One step at a time: each is a
// command the job already has, run on the latest job, after which this is asked again.
//   - Three sides per field: the job, what OSS last wrote (`sent`) and what was last on the card (`seen`). Only the
//     card moved: OSS takes it. Both moved: the later one stays (Trello-Pivot §3); when that is not known, OSS's.
//   - `ลับ` put on a card comes first and always counts, also on a card whose other labels make no sense.
//   - The words of a confidential job never come back: its card may carry only the number (Q-TP-18).
//   - Who was put on or taken off is worked out over all cards: with two owners no card has everybody (FU-79).
//   - What the job cannot do is refused with its reason and stays on the card for people to settle; nothing is guessed.
import type { Instant } from '@gm/time';
import { isOpenStatus, type RequestStatus } from './command-guards';
import type { GmCategory } from './request-creation';
import { descriptionText, type CardContext, type CardField, type CardProblem, type TrelloCardFacts } from './trello-card';
import { planCardMembers, resolveBoardLabels } from './trello-registry';
import type { SentCard } from './trello-sync';
import { LABEL_MASTER, cardLabelCodes, classifyCardLabels, type LabelGroup, type Priority, type TopicCode } from './trello-taxonomy';

/** A card as it was on Trello at some moment, in OSS's terms: the labels and people OSS knows. */
export interface SeenCard extends SentCard {
  /** The Trello ID behind each label code and person, as they were matched then. */
  readonly ids: Readonly<Record<string, string>>;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((one) => b.includes(one));

/**
 * `withWords`: false for a confidential job, whose card's words are not kept anywhere in OSS. `last`: how it was
 * seen before. When the Admin has since matched a label or a person to another Trello ID, nobody took it off the
 * card: it counts as still there, until another one of its kind is.
 */
export function seenCard(card: TrelloCardFacts, { board, directory }: CardContext, withWords: boolean, last?: SeenCard): SeenCard {
  const description = descriptionText(card.description);
  const found = resolveBoardLabels(board, card.labelIds);
  const memberIds = Object.fromEntries(Object.entries(directory).map(([memberId, { personId }]) => [personId, memberId]));
  const people = [...new Set(card.memberIds.map((id) => directory[id]?.personId).filter((id) => id !== undefined))];
  const labelCodes = [...found, ...(last?.labelCodes ?? []).filter((code) => !found.some((one) => one === code || GROUP_OF.get(one) === GROUP_OF.get(code)) && last?.ids[code] !== board.labelIds[code])];
  const personIds = [...people, ...(last?.personIds ?? []).filter((id) => !people.includes(id) && last?.ids[id] !== memberIds[id])];
  const idOf = (key: string, id: string | undefined): readonly [string, string][] => (id === undefined ? [] : [[key, id]]);
  return {
    isConfidential: !withWords,
    ...(withWords ? { title: oneLine(card.name), ...(description === undefined ? {} : { description }) } : {}),
    labelCodes,
    personIds,
    complete: card.complete,
    archived: card.archived,
    ids: Object.fromEntries([...labelCodes.flatMap((code) => idOf(code, found.includes(code) ? board.labelIds[code] : last?.ids[code])), ...personIds.flatMap((id) => idOf(id, people.includes(id) ? memberIds[id] : last?.ids[id]))]),
  };
}

/** The job as the way back needs it. */
export interface IncomingJob {
  readonly title: string;
  readonly description?: string | undefined;
  readonly status: RequestStatus;
  readonly isConfidential: boolean;
  readonly category: GmCategory;
  readonly topic?: TopicCode | undefined;
  readonly priority: Priority;
  readonly locationId?: string | undefined;
  readonly teamLabels: readonly string[];
  readonly assigneeId?: string | undefined;
  readonly handlerId?: string | undefined;
  readonly relatedPersonIds: readonly string[];
  readonly requesterId?: string | undefined;
}

/** Who last changed something of a card on Trello, and when, as the webhook told. */
export interface CardTouch {
  readonly at: Instant;
  /** Absent = a member nobody is bound to. */
  readonly personId?: string | undefined;
}

export interface IncomingCard {
  readonly main: boolean;
  readonly card: TrelloCardFacts;
  /** `directory`: everybody on the card who is bound to a person. */
  readonly context: CardContext;
  readonly sent: SentCard;
  readonly seen: SeenCard;
  readonly touched: Readonly<Partial<Record<CardField, CardTouch>>>;
}

export type IncomingAction =
  | { readonly type: 'mark_confidential' }
  | { readonly type: 'assign_request'; readonly personId: string; readonly previousId?: string; /** The card they were put on: the job stays there. */ readonly boardId?: string }
  | { readonly type: 'release_owner'; readonly personId: string }
  | { readonly type: 'remove_handler'; readonly personId: string }
  | { readonly type: 'add_related_persons'; readonly personIds: readonly string[] }
  | { readonly type: 'remove_related_person'; readonly personId: string }
  | { readonly type: 'set_request_labels'; readonly category: GmCategory; readonly topic?: TopicCode; readonly priority: Priority }
  | { readonly type: 'set_location'; readonly locationId?: string }
  | { readonly type: 'edit_words'; readonly title?: string; /** `null` = the text was taken off. */ readonly description?: string | null }
  | { readonly type: 'set_team'; readonly teamLabels: readonly string[] }
  | { readonly type: 'accept_request'; readonly personId: string }
  | { readonly type: 'resume_work' | 'release_hold' | 'hold_request' | 'complete_request' | 'cancel_request' }
  | { readonly type: 'reopen_request'; readonly from: 'complete' | 'archived' }
  /** It cannot be done, whatever is tried. */
  | { readonly type: 'refuse'; readonly code: string };

export interface IncomingStep {
  /** The card it was done on. */
  readonly boardId: string;
  readonly action: IncomingAction;
  /** What of that card is settled once this is done; empty = a step on the way (a job is accepted before it is done). */
  readonly fields: readonly CardField[];
  /** The field a refusal is about. */
  readonly about: CardField;
  /** Who did it on Trello; absent = not known. */
  readonly by?: string;
}

const GROUP_FIELD: Readonly<Record<LabelGroup, CardField>> = { category: 'category', topic: 'topic', priority: 'priority', location: 'location', visibility: 'confidential', team: 'team', status: 'hold' };
const GROUP_OF = new Map<string, LabelGroup>(LABEL_MASTER.map(({ code, group }) => [code, group]));
export const labelField = (code: string): CardField | undefined => {
  const group = GROUP_OF.get(code);
  return group === undefined ? undefined : GROUP_FIELD[group];
};
export const codesOf = (side: SentCard, fields: readonly CardField[]) => side.labelCodes.filter((code) => fields.includes(labelField(code)!));

export const LABEL_FIELDS: readonly CardField[] = ['category', 'topic', 'priority', 'location'];
/** Not taken from the card of a job that ended: they wait until it is opened again. */
const OPEN_ONLY: readonly CardField[] = ['title', 'description', ...LABEL_FIELDS, 'team', 'hold', 'members'];

export interface IncomingContext {
  readonly isGm: (personId: string) => boolean;
  /** When the job's own value last changed, for the fields where both sides may have moved. */
  readonly changedInOss: Readonly<Partial<Record<CardField, Instant>>>;
  /** Refused already in this run. */
  readonly refused: readonly CardField[];
}

interface Side extends IncomingCard {
  readonly now: SeenCard;
}

/** What of this card has to wait: refused, the job ended, or its labels make no sense. */
export function cardProblems(card: TrelloCardFacts, context: CardContext): readonly CardProblem[] {
  const read = classifyCardLabels(resolveBoardLabels(context.board, card.labelIds));
  return [...(read.ok ? [] : read.reasons), ...(oneLine(card.name) === '' ? (['NO_TITLE'] as const) : [])];
}

export function nextIncoming(job: IncomingJob, cards: readonly IncomingCard[], context: IncomingContext): IncomingStep | undefined {
  const sides: readonly Side[] = cards.map((one) => ({ ...one, now: seenCard(one.card, one.context, !one.seen.isConfidential, one.seen) }));
  const open = isOpenStatus(job.status);
  const free = (...fields: CardField[]) => fields.every((field) => !context.refused.includes(field));
  const step = (side: Side, action: IncomingAction, about: CardField, fields: readonly CardField[] = [about]): IncomingStep => {
    const touches = [...new Set([about, ...fields])].map((field) => side.touched[field]).filter((touch) => touch !== undefined);
    const by = touches.sort((a, b) => b.at - a.at)[0]?.personId;
    return { boardId: side.card.boardId, action, fields, about, ...(by === undefined ? {} : { by }) };
  };
  const when = (side: Side, fields: readonly CardField[]) => Math.max(-1, ...fields.map((field) => side.touched[field]?.at ?? -1));
  const jobCodes = cardLabelCodes({ ...job, onHold: job.status === 'on_hold' });
  const ossSide: SentCard = { isConfidential: false, labelCodes: jobCodes, personIds: [], complete: false, archived: false };
  /** The cards on which these labels were changed, the latest first, unless the job's own change is later. */
  const labelsMoved = (fields: readonly CardField[]) =>
    sides
      .filter((side) => {
        if (same(codesOf(side.now, fields), codesOf(side.seen, fields))) return false;
        if (same(codesOf(side.sent, fields), codesOf(ossSide, fields))) return true;
        const oss = Math.max(-1, ...fields.map((field) => context.changedInOss[field] ?? -1));
        return oss !== -1 && when(side, fields) > oss;
      })
      .sort((a, b) => when(b, fields) - when(a, fields));

  // 1. A secret first: nothing else of the card is told or taken before that.
  if (!job.isConfidential) {
    const flagged = sides.find((side) => side.now.labelCodes.includes('confidential') && !side.seen.labelCodes.includes('confidential'));
    if (flagged !== undefined) return step(flagged, { type: 'mark_confidential' }, 'confidential');
  }

  if (open) {
    if (free('members')) {
      const found = members(job, sides, context, step);
      if (found !== undefined) return found;
    }

    // 2. What kind of job it is. A category and its topic are one thing.
    const readable = (side: Side) => {
      const read = classifyCardLabels(side.now.labelCodes);
      return read.ok ? read : undefined;
    };
    if (free('category')) {
      for (const side of labelsMoved(['category', 'topic'])) {
        const read = readable(side);
        if (read === undefined || (read.category === job.category && read.topic === job.topic)) continue;
        return step(side, { type: 'set_request_labels', category: read.category, ...(read.topic === undefined ? {} : { topic: read.topic }), priority: job.priority }, 'category', ['category', 'topic']);
      }
    }
    if (free('priority')) {
      for (const side of labelsMoved(['priority'])) {
        const read = readable(side);
        if (read === undefined || read.priority === job.priority) continue;
        return step(side, { type: 'set_request_labels', category: job.category, ...(job.topic === undefined ? {} : { topic: job.topic }), priority: read.priority }, 'priority');
      }
    }
    if (free('location')) {
      for (const side of labelsMoved(['location'])) {
        const read = readable(side);
        if (read === undefined || read.locationId === job.locationId) continue;
        return step(side, { type: 'set_location', ...(read.locationId === undefined ? {} : { locationId: read.locationId }) }, 'location');
      }
    }
    if (free('team')) {
      const known = LABEL_MASTER.flatMap((label) => (label.group === 'team' ? [label] : []));
      for (const side of labelsMoved(['team'])) {
        const teamLabels = [...job.teamLabels.filter((team) => !known.some((label) => label.team === team)), ...known.filter((label) => side.now.labelCodes.includes(label.code)).map((label) => label.team)];
        if (!same(teamLabels, job.teamLabels)) return step(side, { type: 'set_team', teamLabels }, 'team');
      }
    }

    // 3. Its words.
    if (!job.isConfidential) {
      for (const side of [...sides].sort((a, b) => when(b, ['title', 'description']) - when(a, ['title', 'description']))) {
        const { now, seen, sent } = side;
        if (seen.isConfidential || sent.isConfidential) continue;
        const title = free('title') && now.title !== '' && now.title !== seen.title && now.title !== job.title && sent.title === oneLine(job.title);
        const jobText = descriptionText(job.description ?? '');
        const text = free('description') && now.description !== seen.description && now.description !== jobText && sent.description === jobText;
        if (title || text) {
          return step(side, { type: 'edit_words', ...(title ? { title: now.title! } : {}), ...(text ? { description: now.description ?? null } : {}) }, title ? 'title' : 'description', [...(title ? (['title'] as const) : []), ...(text ? (['description'] as const) : [])]);
        }
      }
    }
  }

  // 4. Where it stands. Done wins over archived and over `Hold`.
  const ticked = sides.find((side) => side.now.complete && !side.seen.complete);
  if (open && ticked !== undefined && free('complete')) {
    if (job.status === 'waiting') return step(ticked, { type: 'resume_work' }, 'complete', []);
    if (job.status === 'on_hold') return step(ticked, { type: 'release_hold' }, 'complete', []);
    if (job.status === 'in_progress') return step(ticked, { type: 'complete_request' }, 'complete');
    // Nobody accepted it in OSS: its owner did it, or the GM who ticked it.
    const by = ticked.touched.complete?.personId;
    const doer = job.assigneeId ?? (by !== undefined && context.isGm(by) ? by : undefined);
    return step(ticked, doer === undefined ? { type: 'refuse', code: 'NO_MAIN_OWNER' } : { type: 'accept_request', personId: doer }, 'complete', []);
  }
  if (job.status === 'completed' && free('complete')) {
    const unticked = sides.find((side) => !side.now.complete && side.seen.complete);
    if (unticked !== undefined) return step(unticked, { type: 'reopen_request', from: 'complete' }, 'complete');
  }
  if (free('archived')) {
    const put = sides.find((side) => side.now.archived && !side.seen.archived && !side.now.complete);
    if (open && put !== undefined) return step(put, { type: 'cancel_request' }, 'archived');
    const back = sides.find((side) => !side.now.archived && side.seen.archived);
    if (job.status === 'cancelled' && back !== undefined) return step(back, { type: 'reopen_request', from: 'archived' }, 'archived');
  }
  if (open && ticked === undefined && free('hold')) {
    const held = sides.find((side) => side.now.labelCodes.includes('on_hold') && !side.seen.labelCodes.includes('on_hold'));
    if (held !== undefined && job.status !== 'on_hold') return step(held, { type: 'hold_request' }, 'hold');
    const freed = sides.find((side) => !side.now.labelCodes.includes('on_hold') && side.seen.labelCodes.includes('on_hold'));
    if (freed !== undefined && job.status === 'on_hold') return step(freed, { type: 'release_hold' }, 'hold');
  }
  return undefined;
}

function members(
  job: IncomingJob,
  sides: readonly Side[],
  { isGm }: IncomingContext,
  step: (side: Side, action: IncomingAction, about: CardField, fields?: readonly CardField[]) => IncomingStep,
): IncomingStep | undefined {
  const { assigneeId, handlerId, relatedPersonIds, requesterId } = job;
  const on = (personId: string) => sides.some((side) => side.now.personIds.includes(personId));
  const has = new Set([assigneeId, handlerId, requesterId, ...relatedPersonIds]);
  const ordered = [...sides].sort((a, b) => Number(b.main) - Number(a.main));
  const added = ordered.flatMap((side) => side.now.personIds.filter((id) => !side.seen.personIds.includes(id) && !has.has(id)).map((id) => ({ side, id })));
  // Still on the job's other card = not taken off the job.
  const removed = ordered.flatMap((side) => side.seen.personIds.filter((id) => !on(id) && id !== requesterId && has.has(id)).map((id) => ({ side, id })));
  if (added.length === 0 && removed.length === 0) return undefined;

  const gone = new Set(removed.map(({ id }) => id));
  const everybody = [...new Set([...ordered.flatMap((side) => side.now.personIds), ...[assigneeId, handlerId, ...relatedPersonIds].filter((id) => id !== undefined)])].filter((id) => !gone.has(id));
  const plan = planCardMembers({
    isConfidential: false,
    memberIds: everybody,
    directory: Object.fromEntries(everybody.map((personId) => [personId, { personId, isGm: isGm(personId) }])),
    currentAssigneeId: assigneeId,
    currentHandlerId: handlerId,
    currentRelatedIds: relatedPersonIds,
    currentGrantIds: undefined,
    requesterId,
  });
  const where = (id: string | undefined) => (added.find((one) => one.id === id) ?? removed.find((one) => one.id === assigneeId) ?? added[0] ?? removed[0])!.side;
  if (plan.assigneeId === undefined && assigneeId !== undefined) return step(where(undefined), { type: 'release_owner', personId: assigneeId }, 'members', []);
  // A job nobody has goes to a GM who was put on it, not to one who was only related all along.
  if (plan.assigneeId !== undefined && plan.assigneeId !== assigneeId && (assigneeId !== undefined || added.some(({ id }) => isGm(id)))) {
    const put = added.find(({ id }) => id === plan.assigneeId);
    return step(where(plan.assigneeId), { type: 'assign_request', personId: plan.assigneeId, ...(assigneeId === undefined ? {} : { previousId: assigneeId }), ...(put === undefined ? {} : { boardId: put.side.card.boardId }) }, 'members', []);
  }
  if (handlerId !== undefined && gone.has(handlerId)) return step(removed.find(({ id }) => id === handlerId)!.side, { type: 'remove_handler', personId: handlerId }, 'members', []);
  const related = added.filter(({ id }) => plan.relatedPersonIds.includes(id));
  if (related.length > 0) {
    const { side } = related[0]!;
    return step(side, { type: 'add_related_persons', personIds: [...new Set(related.filter((one) => one.side === side).map(({ id }) => id))] }, 'members', []);
  }
  const left = removed.find(({ id }) => relatedPersonIds.includes(id));
  return left === undefined ? undefined : step(left.side, { type: 'remove_related_person', personId: left.id }, 'members', []);
}

/** `side` with these fields as `value` has them. */
export function withFields(side: SentCard, value: SentCard, fields: readonly CardField[]): SentCard {
  const take = (field: CardField) => fields.includes(field);
  const { title, description, ...rest } = side;
  const words = { title: take('title') ? value.title : title, description: take('description') ? value.description : description };
  return {
    ...rest,
    ...(words.title === undefined ? {} : { title: words.title }),
    ...(words.description === undefined ? {} : { description: words.description }),
    labelCodes: [...side.labelCodes.filter((code) => !take(labelField(code)!)), ...value.labelCodes.filter((code) => take(labelField(code)!))],
    personIds: take('members') ? value.personIds : side.personIds,
    complete: take('complete') ? value.complete : side.complete,
    archived: take('archived') ? value.archived : side.archived,
  };
}

export function seenFields(side: SeenCard, value: SeenCard, fields: readonly CardField[]): SeenCard {
  const next = withFields(side, value, fields);
  const id = (key: string, field: CardField) => (fields.includes(field) ? (value.ids[key] ?? side.ids[key]) : (side.ids[key] ?? value.ids[key]));
  const ids = [...next.labelCodes.map((code) => [code, id(code, labelField(code)!)]), ...next.personIds.map((personId) => [personId, id(personId, 'members')])];
  return { ...next, ids: Object.fromEntries(ids.filter(([, one]) => one !== undefined)) as Record<string, string> };
}

/**
 * Both sides of the card a step was done on, stored with the step itself: a rerun, or somebody undoing it in OSS
 * right after, never takes it from the card a second time.
 */
export function afterStep(card: IncomingCard, step: IncomingStep, owners: readonly (string | undefined)[]): { readonly sent: SentCard; readonly seen: SeenCard } {
  const { action } = step;
  const { sent, seen, context } = card;
  const now = seenCard(card.card, context, !seen.isConfidential, seen);
  if (action.type === 'mark_confidential') {
    // The words on this card are the team's: they stay there, and nowhere in OSS's notes of it (Q-TP-18).
    const quiet = (side: SentCard, personIds: readonly string[]): SentCard => ({ isConfidential: true, labelCodes: [...side.labelCodes, 'confidential'], personIds, complete: side.complete, archived: side.archived });
    return { sent: quiet(sent, sent.personIds.filter((id) => owners.includes(id))), seen: { ...quiet(seen, seen.personIds), ids: { ...seen.ids, ...now.ids } } };
  }
  const people: { readonly added: readonly string[]; readonly removed: readonly string[] } = (() => {
    switch (action.type) {
      case 'assign_request':
        return { added: [action.personId], removed: action.previousId === undefined ? [] : [action.previousId] };
      case 'release_owner':
      case 'remove_handler':
      case 'remove_related_person':
        return { added: [], removed: [action.personId] };
      case 'add_related_persons':
        return { added: action.personIds, removed: [] };
      default:
        return { added: [], removed: [] };
    }
  })();
  const settle = <S extends SentCard>({ personIds, ...rest }: S, added: readonly string[]) => {
    return { ...rest, personIds: [...personIds.filter((id) => !people.removed.includes(id)), ...added.filter((id) => now.personIds.includes(id) && !personIds.includes(id))] };
  };
  // Related to a confidential job without the right to read it: on the card because the team put them there, not OSS.
  const pending = seen.isConfidential && action.type === 'add_related_persons';
  return { sent: settle(withFields(sent, now, step.fields), pending ? [] : people.added), seen: { ...settle(seenFields(seen, now, step.fields), people.added), ids: { ...seen.ids, ...now.ids } } };
}

/** Everything a card carries in OSS's terms. */
const ALL_FIELDS: readonly CardField[] = ['title', 'description', ...LABEL_FIELDS, 'confidential', 'team', 'hold', 'members', 'complete', 'archived'];

/**
 * What to remember of the card once a run is over. `before` / `after`: the card as read, and with what OSS then wrote.
 * What could not be taken stays unseen, so it is looked at again when the job or the card changes.
 */
export function rememberCard(
  seen: SeenCard | undefined,
  cards: { readonly before: SeenCard; readonly after: SeenCard },
  waiting: { readonly refused: readonly CardField[]; readonly problems: readonly CardProblem[]; readonly ended: boolean },
): SeenCard {
  const { before, after } = cards;
  if (seen === undefined || seen.isConfidential !== after.isConfidential) return after;
  const labels = waiting.problems.some((problem) => problem !== 'NO_TITLE');
  const waits = (field: CardField) =>
    waiting.refused.includes(field) || (field === 'topic' && waiting.refused.includes('category')) || (waiting.ended && OPEN_ONLY.includes(field)) || (labels && LABEL_FIELDS.includes(field)) || (field === 'title' && waiting.problems.includes('NO_TITLE'));
  const written = (field: CardField) => JSON.stringify(withFields(before, after, [field])) !== JSON.stringify(withFields(before, before, [field]));
  return seenFields(after, seen, ALL_FIELDS.filter((field) => waits(field) && !written(field)));
}

/** History event → the fields of the card it changed, to know which side is later. Words have no command in OSS. */
export function fieldsChangedBy(event: Readonly<Record<string, unknown>>): readonly CardField[] {
  if (event.kind === 'location_changed') return ['location'];
  if (event.kind !== 'labels_changed') return [];
  const type = event.category !== event.previous_category || event.topic !== event.previous_topic;
  return [...(type ? (['category', 'topic'] as const) : []), ...(event.priority === event.previous_priority ? [] : (['priority'] as const))];
}

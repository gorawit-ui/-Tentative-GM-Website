// FU-92 (D-TP-82) — the Trello side of putting an older copy of the database back (./restore). Trello itself did not go
// back, so what only describes Trello is put back as it was just before the restore: which card is of which job, the
// boards, who is which member. A job that did go back disagrees with its cards about everything since the copy; the
// administrator says which side is right (`CardRule`), and it is written down so that the job's next sync does just that,
// with the rules both ways have anyway. Without a capture nobody knows which cards were made since the copy: the worker
// has to look for them on the boards before it does anything else (`TRELLO_RELINK_PATH`).
// Nothing here talks to Trello.
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { canonicalJson, type RequestRecord } from '@gm/contracts';
import { isGmRole, isOpenStatus, type CardContext, type CardRule, type TrelloBoardFacts } from '@gm/domain';
import type { Instant } from '@gm/time';
import { TRELLO_BOARDS, TRELLO_LINKS, TRELLO_RELINK_PATH, boardFactsOf, needsAttention, relinkOf, syncsToTrello, trelloCardPath, trelloLinkOf, trelloLinkPath, trelloSyncJobDocument, trelloSyncJobPath, type StoredCard } from '../commands/trello-links';
import { memoryOfRestored, type CardsRecord } from '../commands/trello-restored';
import type { StoredData } from '../commands/transaction-port';
import { allOf, existing, pagesOf, readAt, text, whole, writeAll, type Write } from './restore-db';

/** What Trello looked like to OSS just before the restore. */
export interface CardsBefore {
  readonly links: ReadonlyMap<string, StoredData>;
  readonly boards: ReadonlyMap<string, StoredData>;
}

export async function captureCards(db: Firestore, run: DocumentReference): Promise<void> {
  for (const collection of [TRELLO_LINKS, TRELLO_BOARDS]) {
    for await (const page of pagesOf(db, collection)) await writeAll(db, page.map(({ id, data }) => ({ ref: run.collection(collection).doc(id), data })));
  }
}
export async function capturedCards(db: Firestore, runPath: string): Promise<CardsBefore> {
  const [links, boards] = await Promise.all([TRELLO_LINKS, TRELLO_BOARDS].map(async (collection) => new Map((await allOf(db, `${runPath}/${collection}`)).map(({ id, data }) => [id, data]))));
  return { links: links!, boards: boards! };
}

export interface CardsReport {
  /** Went back and have cards: which side is right has to be said. */
  readonly jobs: readonly string[];
  /** Jobs whose cards are written down anew. */
  readonly links: number;
  /** Boards and members put back. */
  readonly setUp: number;
  /** The worker has to look for cards made since the copy first. */
  readonly lookFor: boolean;
  /** Nobody has said which side is right, and somebody has to. */
  readonly undecided: boolean;
}

export interface JobAfter {
  readonly id: string;
  /** As it is once it is repaired. */
  readonly record: RequestRecord;
  readonly before?: (CardsRecord & { readonly revision: number }) | undefined;
  readonly undone: number;
}

export interface CardsInput {
  readonly db: Firestore;
  readonly now: Instant;
  readonly rule: CardRule | undefined;
  /** Absent = nothing was captured. */
  readonly captured?: CardsBefore | undefined;
  /** Person → their Trello member just before the restore, for whom that is known. */
  readonly members: ReadonlyMap<string, string | undefined>;
  readonly write: boolean;
}

/** One look at everything; with `write` it puts right what it finds. Jobs come a page at a time, repaired already. */
export async function restoredCards({ db, now, rule: given, captured, members, write }: CardsInput) {
  const rule: CardRule = given ?? 'jobs_follow_cards';
  const [storedBoards, people, tick, marker] = await Promise.all([allOf(db, TRELLO_BOARDS), allOf(db, 'people'), readAt(db, 'scheduled_work/tick'), readAt(db, TRELLO_RELINK_PATH)]);

  const setUp: Write[] = [];
  const boards: TrelloBoardFacts[] = [];
  for (const { id, data } of storedBoards) {
    const was = captured?.boards.get(id) ?? data;
    if (canonicalJson(was) !== canonicalJson(data)) setUp.push({ ref: db.doc(`${TRELLO_BOARDS}/${id}`), data: was });
    boards.push(boardFactsOf(id, was)!);
  }
  const directory: Record<string, CardContext['directory'][string]> = {};
  for (const { id, data } of people) {
    const memberId = members.has(id) ? members.get(id) : text(data.trello_member_id);
    if (memberId !== undefined) directory[memberId] = { personId: id, isGm: data.active === true && isGmRole(data.role) };
    if (memberId === text(data.trello_member_id)) continue;
    const { trello_member_id: _member, ...rest } = data;
    setUp.push({ ref: db.doc(`people/${id}`), data: { ...rest, ...(memberId === undefined ? {} : { trello_member_id: memberId }), updated_at: now } });
  }
  if (write) await writeAll(db, setUp);

  const lookFor = captured === undefined && boards.length > 0;
  /** Open, with more than one card. */
  const several: string[] = [];
  const jobs: string[] = [];
  let links = 0;
  let linked = false;

  /** The entries of one job as they have to be; `was`: as OSS last knew them. */
  function cardsAfter({ record, before }: JobAfter, was: StoredData): Readonly<Record<string, StoredCard>> {
    const link = trelloLinkOf(was);
    const { revision } = record;
    return Object.fromEntries(
      Object.entries(link.cards).map(([boardId, entry]): [string, StoredCard] => {
        // Steps of the job from here on are new ones, whatever their numbers said before.
        if (entry.state === 'creating') return [boardId, { ...entry, commented_revision: revision }];
        if (entry.state !== 'live') return [boardId, entry];
        // Done already, by a run that was cut off: the copy's own entry is gone.
        if (captured === undefined && entry.restored === true && entry.revision === revision && (entry.sent === undefined) === (rule === 'cards_follow_jobs')) return [boardId, entry];
        const board = boards.find((one) => one.boardId === boardId);
        const { posting: _posting, own_revisions: _own, problems: _problems, conflicts: _conflicts, sent, seen, ...rest } = entry;
        const memory = board === undefined ? { sent, seen } : memoryOfRestored(rule, record, link, { boardId, context: { board, directory }, boards }, captured === undefined ? undefined : before);
        return [boardId, { ...rest, ...(memory.sent === undefined ? {} : { sent: memory.sent }), ...(memory.seen === undefined ? {} : { seen: memory.seen }), revision, commented_revision: revision, touched: entry.touched ?? {}, restored: true }];
      }),
    );
  }

  async function page(jobsAfter: readonly JobAfter[]): Promise<void> {
    const own = jobsAfter.filter(({ record }) => syncsToTrello(record));
    const stored = await existing(db, own.map(({ id }) => trelloLinkPath(id)));
    const writes: Write[] = [];
    const cardRows: { readonly path: string; readonly data: StoredData }[] = [];
    for (const job of own) {
      const { id, record, before, undone } = job;
      const now_ = stored.get(trelloLinkPath(id));
      const was = captured === undefined ? now_ : captured.links.get(id);
      if (was === undefined) continue;
      const { cards: entries } = trelloLinkOf(was);
      const some = Object.keys(entries).length > 0;
      linked ||= some;
      if (isOpenStatus(record.status) && Object.values(entries).filter(({ state }) => state === 'live' || state === 'retired').length > 1) several.push(id);
      const back = captured === undefined ? undone > 0 : before !== undefined && record.revision > before.revision;
      if (back && some) jobs.push(record.request_number);
      const cards = captured === undefined || back ? cardsAfter(job, was) : entries;
      const next = { ...was, cards, attention: needsAttention(cards) };
      if (canonicalJson(plain(next)) !== canonicalJson(plain(now_ ?? {}))) {
        links += 1;
        writes.push({ ref: db.doc(trelloLinkPath(id)), data: { ...next, updated_at: now } }, { ref: db.doc(trelloSyncJobPath(id)), data: trelloSyncJobDocument(id, now) });
      }
      for (const [boardId, { card_id: cardId }] of Object.entries(cards)) if (cardId !== undefined) cardRows.push({ path: trelloCardPath(cardId), data: { request_id: id, board_id: boardId } });
    }
    const rows = await existing(db, cardRows.map(({ path }) => path));
    const wrong = cardRows.filter(({ path, data }) => canonicalJson(rows.get(path) ?? {}) !== canonicalJson(data));
    setUp.push(...wrong.map(({ path, data }) => ({ ref: db.doc(path), data })));
    if (write) await writeAll(db, [...wrong.map(({ path, data }) => ({ ref: db.doc(path), data })), ...writes]);
  }

  async function finish(): Promise<{ readonly report: CardsReport; readonly pending: number }> {
    const looking = relinkOf(marker);
    const toMark = lookFor && (looking?.rule !== rule || canonicalJson(looking.requestIds) !== canonicalJson(several));
    if (write && toMark) await writeAll(db, [{ ref: db.doc(TRELLO_RELINK_PATH), data: { since: whole(tick?.last_started_at), rule, request_ids: several, created_at: now } }]);
    return {
      report: { jobs, links, setUp: setUp.length, lookFor, undecided: given === undefined && (captured === undefined ? lookFor || linked : jobs.length > 0) },
      pending: links + setUp.length + Number(toMark),
    };
  }
  return { page, finish };
}

const plain = ({ updated_at: _updated, attention: _attention, ...link }: StoredData) => link;

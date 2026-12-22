// U03 — the GM board's queries (@gm/contracts) on Firestore: a listener for each live section, one read
// per page for the closed-jobs list. GM only by the Rules, whatever the menu shows.
import { Timestamp, collection, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import type { BoardQuery } from '@gm/contracts';
import { apiCall } from '../api-client';
import { db } from '../firebase';
import { snapshotCalendar, type CalendarSnapshot, type IsoWeekday } from '@gm/time';
import type { FeedPage, Listen } from './board-feed';
import { gmCardOf, type GmCard } from './gm-card';

export type Cursor = QueryDocumentSnapshot;

function toFirestore({ collection: name, where: condition, orderBy: field, limit: size }: BoardQuery, after: Cursor | undefined) {
  const parts: QueryConstraint[] = [];
  if (condition !== undefined) parts.push(where(condition.field, condition.op, condition.instant === true ? Timestamp.fromMillis(condition.value as number) : condition.value));
  parts.push(orderBy(field, 'desc'));
  if (after !== undefined) parts.push(startAfter(after));
  return query(collection(db, name), ...parts, limit(size));
}

/** Where a page ends: the document and the value it is sorted by. */
function endOf(docs: readonly QueryDocumentSnapshot[], field: string): FeedPage<Cursor>['last'] {
  const last = docs.at(-1);
  if (last === undefined) return undefined;
  const value: unknown = last.get(field);
  return { cursor: last, key: `${last.id}@${value instanceof Timestamp ? value.toMillis() : String(value)}` };
}

export const listenToBoard: Listen<Cursor> = (boardQuery, after, next, fail) =>
  onSnapshot(
    toFirestore(boardQuery, after),
    { includeMetadataChanges: true },
    (snapshot) => {
      const last = endOf(snapshot.docs, boardQuery.orderBy);
      next({ docs: snapshot.docs.map((document) => ({ id: document.id, data: document.data() })), live: !snapshot.metadata.fromCache, ...(last === undefined ? {} : { last }) });
    },
    () => fail(),
  );

export interface HistoryPage {
  readonly cards: readonly GmCard[];
  /** Absent on the last page. */
  readonly next?: Cursor;
}

export async function readBoardPage(boardQuery: BoardQuery, after?: Cursor): Promise<HistoryPage> {
  const { docs } = await getDocsFromServer(toFirestore(boardQuery, after));
  const last = docs.length < boardQuery.limit ? undefined : docs.at(-1);
  return { cards: docs.map((document) => gmCardOf(document.id, document.data())), ...(last === undefined ? {} : { next: last }) };
}

export interface Place {
  readonly id: string;
  readonly label: string;
}

/** Every location in the Admin's order, closed ones included (old jobs still name them). */
export async function readPlaces(): Promise<readonly Place[]> {
  const { docs } = await getDocsFromServer(query(collection(db, 'locations'), orderBy('order'), limit(200)));
  return docs.map((document) => ({ id: document.id, label: String(document.get('label') ?? document.id) }));
}

export async function readCompanyCalendar(): Promise<CalendarSnapshot> {
  const view = await apiCall<{ readonly timezone: string; readonly open_weekdays: IsoWeekday[]; readonly holidays: string[] }>('GET', '/api/gm/calendar');
  return snapshotCalendar({ timeZone: view.timezone, openWeekdays: view.open_weekdays, holidays: view.holidays });
}

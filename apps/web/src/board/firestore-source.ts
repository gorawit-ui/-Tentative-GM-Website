// U03 — the GM board's queries (@gm/contracts) on Firestore: a listener for each live section, one read
// per page for the closed-jobs list. GM only by the Rules, whatever the menu shows.
import { Timestamp, collection, doc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import { repairDetailsOf, type BoardQuery, type GmBoardsView, type RepairDetailsDocument } from '@gm/contracts';
import type { PresenceKind, RepairDetails } from '@gm/domain';
import { apiCall } from '../api-client';
import { db } from '../firebase';
import { snapshotCalendar, type CalendarSnapshot, type IsoWeekday } from '@gm/time';
import type { FeedPage, Listen } from './board-feed';
import { gmCardOf, type GmCard } from './gm-card';

export type Cursor = QueryDocumentSnapshot;

function toFirestore({ collection: name, category, where: condition, orderBy: field, limit: size }: BoardQuery, after: Cursor | undefined) {
  const parts: QueryConstraint[] = [];
  if (category !== undefined) parts.push(where('category', '==', category));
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

export interface ReadPage<Card> {
  readonly cards: readonly Card[];
  /** Absent on the last page. */
  readonly next?: Cursor;
}

export const readBoardPage = (boardQuery: BoardQuery, after?: Cursor) => readPage(boardQuery, gmCardOf, after);

export async function readPage<Card>(boardQuery: BoardQuery, cardOf: (id: string, data: Readonly<Record<string, unknown>>) => Card, after?: Cursor): Promise<ReadPage<Card>> {
  const { docs } = await getDocsFromServer(toFirestore(boardQuery, after));
  const last = docs.length < boardQuery.limit ? undefined : docs.at(-1);
  return { cards: docs.map((document) => cardOf(document.id, document.data())), ...(last === undefined ? {} : { next: last }) };
}

export interface PickerPerson {
  readonly id: string;
  readonly name: string;
  readonly teamLabel?: string;
}

const PICKER_PAGE = 200;
const PICKER_PAGES = 10;

/** The people a GM can choose (U04), by name, a bounded page at a time; `complete`: nobody was left out. */
export async function readPeople(): Promise<{ readonly people: readonly PickerPerson[]; readonly complete: boolean }> {
  const people: PickerPerson[] = [];
  let after: Cursor | undefined;
  for (let page = 0; page < PICKER_PAGES; page += 1) {
    const { docs } = await getDocsFromServer(query(collection(db, 'people_picker'), orderBy('name'), ...(after === undefined ? [] : [startAfter(after)]), limit(PICKER_PAGE)));
    for (const document of docs) {
      const team: unknown = document.get('team_label');
      people.push({ id: document.id, name: String(document.get('name')), ...(typeof team === 'string' && team !== '' ? { teamLabel: team } : {}) });
    }
    after = docs.at(-1);
    if (docs.length < PICKER_PAGE) return { people, complete: true };
  }
  return { people, complete: false };
}

export interface GmMember {
  readonly person_id: string;
  readonly display_name: string;
  readonly presence: PresenceKind;
  readonly location_id?: string;
  readonly leave_ends_on?: string;
}

export const readGmMembers = async (): Promise<readonly GmMember[]> => (await apiCall<{ readonly items: readonly GmMember[] }>('GET', '/api/gm/members')).items;

/** Y02: the boards a new job's Trello card can go to; none while OSS does not write to Trello. */
export const readGmBoards = async (): Promise<GmBoardsView['items']> => (await apiCall<GmBoardsView>('GET', '/api/gm/boards')).items;

/** U06: one job of the board, live while its own page is open; undefined = there is none. */
export const listenToJob = (requestId: string, next: (card: GmCard | undefined) => void, fail: () => void): (() => void) =>
  onSnapshot(
    doc(db, 'gm_request_summaries', requestId),
    (snapshot) => {
      // From the cache only the job itself says something; “not there” is the server's to say.
      if (snapshot.exists()) next(gmCardOf(snapshot.id, snapshot.data()));
      else if (!snapshot.metadata.fromCache) next(undefined);
    },
    () => fail(),
  );

/** M05: the details of a repair job, read when its sheet opens and kept nowhere. GM only by the Rules. */
export async function readRepairDetails(requestId: string): Promise<{ readonly details: RepairDetails; readonly locationId: string | undefined }> {
  const [detail, summary] = await Promise.all(['gm_request_details', 'gm_request_summaries'].map((name) => getDocFromServer(doc(db, name, requestId))));
  const place: unknown = summary?.get('location_id');
  return { details: repairDetailsOf(detail?.get('repair_details') as RepairDetailsDocument | undefined), locationId: typeof place === 'string' ? place : undefined };
}

/** U06 / FU-50: how far this GM has read each job. */
export const readGmSeen = async (): Promise<Readonly<Record<string, number>>> => (await apiCall<{ readonly seen: Readonly<Record<string, number>> }>('GET', '/api/gm/seen')).seen;

export interface Place {
  readonly id: string;
  readonly label: string;
  /** Closed: old jobs still name it, no job is given it. */
  readonly closed?: boolean;
}

/** Every location in the Admin's order, closed ones included (old jobs still name them). */
export async function readPlaces(): Promise<readonly Place[]> {
  const { docs } = await getDocsFromServer(query(collection(db, 'locations'), orderBy('order'), limit(200)));
  return docs.map((document) => ({ id: document.id, label: String(document.get('label') ?? document.id), ...(document.get('active') === true ? {} : { closed: true }) }));
}

export async function readCompanyCalendar(): Promise<CalendarSnapshot> {
  const view = await apiCall<{ readonly timezone: string; readonly open_weekdays: IsoWeekday[]; readonly holidays: string[] }>('GET', '/api/gm/calendar');
  return snapshotCalendar({ timeZone: view.timezone, openWeekdays: view.open_weekdays, holidays: view.holidays });
}

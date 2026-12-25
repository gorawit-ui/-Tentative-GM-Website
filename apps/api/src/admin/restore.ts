// FU-89 (D-TP-81, Part 6 §6.13) — around putting an older copy of the database back (DEV-DEPLOY-RUNBOOK §9). An import
// writes the copy over what is there and leaves everything newer standing, so a job made confidential after the copy
// is open to everybody again, somebody switched off gets back in, and numbers are given out twice. Run by the
// administrator with the system closed (scripts/restore.ts), never by the API or the worker:
//   captureBeforeRestore   before the import: what decides who sees what, now
//   restoreReport          after it: what has to be put right, writing nothing
//   repairAfterRestore     puts it right, looks again, and throws the capture away
// The rules are in @gm/domain (restore.ts): nobody sees or may do more than just before the restore. Tells the
// administrator numbers of jobs and counts: no titles, no names, no e-mails. Nobody is notified.
import { createHash } from 'node:crypto';
import { FieldPath, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { canonicalJson, joinRequestRecord, toBoardCountersDocument, viewerDisclosureOf, type GmRequestDetailDocument, type RequestDocument, type RequestRecord } from '@gm/contracts';
import { accessFor, accountsAfterRestore, closedOffReaders, lastIssuedAfterRestore, narrowerReaders, type AccountState, type JobReaders, type Role } from '@gm/domain';
import type { Instant } from '@gm/time';
import {
  BOARD_COUNTER_PATH,
  COMMANDS_COLLECTION,
  CommandRejected,
  GM_REQUEST_DETAILS_COLLECTION,
  OUTBOX_COLLECTION,
  PUBLIC_SUMMARIES_COLLECTION,
  REQUESTS_COLLECTION,
  REQUEST_COUNTER_PATH,
  VIEWER_JOBS_COLLECTION,
} from '../commands/execute-command';
import { HOLD_INTERVALS, holdIntervalPath } from '../commands/hold-paths';
import { PUBLIC_VISIBILITY_PATH, loadRequest, persistChange, type LifecycleDirectories } from '../commands/request-change';
import type { CommandStore, StoredData } from '../commands/transaction-port';
import { WAITING_INTERVALS, intervalPath } from '../commands/waiting-state';
import { fromStored, toStored } from '../firestore/admin-store';
import { personFacts, restorePerson } from './people';

export const RESTORE_RUNS_COLLECTION = 'restore_runs';
/** In every copy of a system in use. A mark set on it before the import is gone after one. */
const TICK_PATH = 'scheduled_work/tick';
const PAGE = 200;
const UNSENT = ['pending', 'processing'];
/** What people set up by hand and may have to set up again: told, never changed here. */
const SET_UP_BY_HAND = ['settings', 'calendars', 'sla_policies', 'locations', 'areas', 'qr_codes', 'content_pages', 'announcements', 'technicians', 'trello_boards'] as const;

export interface RestoreDeps {
  readonly db: Firestore;
  readonly store: CommandStore;
  readonly now: Instant;
  readonly directories: LifecycleDirectories;
}

const CAPTURED_FIELDS = [
  'request_number',
  'status',
  'revision',
  'summary_title',
  'category',
  'topic',
  'is_confidential',
  'sensitivity_reason',
  'sensitivity_note',
  'related_person_ids',
  'confidential_grant_ids',
  'watcher_ids',
  'activity_seq',
] as const satisfies readonly (keyof RequestRecord)[];
type CapturedRequest = Pick<RequestRecord, (typeof CAPTURED_FIELDS)[number]>;
type Account = AccountState & { readonly uid?: string };

/** How things were just before the restore, as far as anybody knows. */
interface Before {
  readonly runId?: string;
  readonly requests: ReadonlyMap<string, CapturedRequest>;
  readonly people: ReadonlyMap<string, Account>;
  readonly unsent: ReadonlySet<string>;
  readonly setUp: ReadonlyMap<string, string>;
  readonly lastIssued?: number;
  readonly visibilityEpoch?: number;
}

export interface JobToRepair {
  readonly number: string;
  /** Changes since the copy that are undone. */
  readonly undone: number;
  readonly status: string;
  readonly statusBefore?: string;
  /** Who sees it is narrowed to what it was before the restore. */
  readonly narrowed: boolean;
}

export interface RestoreReport {
  /** Nothing left to put right: the system may be opened. */
  readonly clean: boolean;
  readonly jobs: {
    readonly checked: number;
    readonly toRepair: readonly JobToRepair[];
    /** Changed after the copy and nobody knows how: kept from everybody but the GM team and the requester. */
    readonly closedOff: readonly string[];
    /** The same for a repair, which cannot be confidential: to be looked at. */
    readonly unknownRepairs: readonly string[];
    /** Open to fewer people than before the restore: a GM opens them again where that is right. */
    readonly narrowerThanBefore: readonly string[];
    readonly titleWentBack: readonly string[];
    /** Were there before the restore and are gone. */
    readonly missing: readonly string[];
  };
  readonly people: {
    readonly checked: number;
    /** Accounts not as the copy has them, as “gm_staff → requester”. */
    readonly changed: readonly string[];
    /** Lower than before the restore: a GM Admin gives the role or the account again. */
    readonly lowerThanBefore: readonly string[];
    readonly accessCorrected: number;
    readonly missing: number;
  };
  readonly notices: number;
  readonly technicians: number;
  readonly lastIssued: { readonly from: number; readonly to: number };
  readonly counters: number;
  /** Set up by hand, and not as it was before the restore: `settings/routing`. */
  readonly setUpWentBack: readonly string[];
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const whole = (value: unknown): number => (Number.isSafeInteger(value) ? (value as number) : 0);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const hash = (data: StoredData) => createHash('sha256').update(canonicalJson(data)).digest('hex');

interface Row {
  readonly id: string;
  readonly data: StoredData;
}

/** A whole collection, a page at a time. */
async function* pagesOf(db: Firestore, path: string): AsyncGenerator<readonly Row[]> {
  let after: string | undefined;
  for (;;) {
    const ordered = db.collection(path).orderBy(FieldPath.documentId()).limit(PAGE);
    const { docs } = await (after === undefined ? ordered : ordered.startAfter(after)).get();
    if (docs.length > 0) yield docs.map((doc) => ({ id: doc.id, data: fromStored(doc.data()) }));
    if (docs.length < PAGE) return;
    after = docs.at(-1)!.id;
  }
}
async function allOf(db: Firestore, path: string): Promise<Row[]> {
  const rows: Row[] = [];
  for await (const page of pagesOf(db, path)) rows.push(...page);
  return rows;
}
async function readAt(db: Firestore, path: string): Promise<StoredData | undefined> {
  const snapshot = await db.doc(path).get();
  return snapshot.exists ? fromStored(snapshot.data() ?? {}) : undefined;
}
async function existing(db: Firestore, paths: readonly string[]): Promise<Map<string, StoredData>> {
  const found = new Map<string, StoredData>();
  if (paths.length === 0) return found;
  for (const snapshot of await db.getAll(...paths.map((path) => db.doc(path)))) if (snapshot.exists) found.set(snapshot.ref.path, fromStored(snapshot.data() ?? {}));
  return found;
}
async function writeAll(db: Firestore, writes: readonly { readonly ref: DocumentReference; readonly data?: object }[]): Promise<void> {
  for (let start = 0; start < writes.length; start += PAGE) {
    const batch = db.batch();
    for (const { ref, data } of writes.slice(start, start + PAGE)) if (data === undefined) batch.delete(ref);
    else batch.set(ref, toStored(data));
    await batch.commit();
  }
}

async function unsentNotices(db: Firestore): Promise<Row[]> {
  const { docs } = await db.collection(OUTBOX_COLLECTION).where('state', 'in', UNSENT).get();
  return docs.map((doc) => ({ id: doc.id, data: fromStored(doc.data()) }));
}

async function setUpHashes(db: Firestore): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  for (const collection of SET_UP_BY_HAND) for (const { id, data } of await allOf(db, collection)) hashes.set(`${collection}/${id}`, hash(data));
  return hashes;
}

const accountOf = (id: string, data: StoredData): Account => {
  const { role, active } = personFacts(id, data)!;
  const uid = text(data.uid);
  return { role, active, ...(uid === undefined ? {} : { uid }) };
};

// ---------- before the import ----------

/** Newest first. More than one: the copy was made in the middle of an earlier restore. */
async function capturedRuns(db: Firestore): Promise<Row[]> {
  const { docs } = await db.collection(RESTORE_RUNS_COLLECTION).where('state', '==', 'captured').get();
  return docs.map((doc) => ({ id: doc.id, data: fromStored(doc.data()) })).sort((a, b) => whole(b.data.captured_at) - whole(a.data.captured_at));
}

/** The run that was captured and not finished, if there is one. */
async function openRun(db: Firestore): Promise<{ readonly id: string; readonly data: StoredData; readonly imported: boolean } | undefined> {
  const run = (await capturedRuns(db))[0];
  if (run === undefined) return undefined;
  return { ...run, imported: (await readAt(db, TICK_PATH))?.restore_run !== run.id };
}

/** Its rows hold e-mails and who was in on what: kept only until the repair is done. */
async function dropRun(db: Firestore, runId: string): Promise<void> {
  await db.recursiveDelete(db.doc(`${RESTORE_RUNS_COLLECTION}/${runId}`));
}

export interface Captured {
  readonly runId: string;
  readonly jobs: number;
  readonly people: number;
  readonly notices: number;
  /** When the worker's tick last started: with the system closed that is a while ago. */
  readonly lastTickAt?: Instant;
}

export async function captureBeforeRestore({ db, now }: Pick<RestoreDeps, 'db' | 'now'>): Promise<Captured> {
  const open = await openRun(db);
  if (open?.imported === true) throw new CommandRejected('REPAIR_FIRST', 'A copy has been imported and not repaired yet: run restore:check and restore:repair');
  const tick = await readAt(db, TICK_PATH);
  if (tick === undefined) throw new CommandRejected('NOTHING_TO_KEEP', 'This database has never been in use, or is lost: import the copy, then use --without-capture');
  if (open !== undefined) await dropRun(db, open.id);

  const runId = `run-${now}`;
  const run = db.doc(`${RESTORE_RUNS_COLLECTION}/${runId}`);
  await run.set(toStored({ state: 'capturing', captured_at: now }));
  let jobs = 0;
  for await (const page of pagesOf(db, REQUESTS_COLLECTION)) {
    const details = await existing(db, page.map(({ id }) => `${GM_REQUEST_DETAILS_COLLECTION}/${id}`));
    await writeAll(
      db,
      page.map(({ id, data }) => {
        const record = joinRequestRecord(data as unknown as RequestDocument, details.get(`${GM_REQUEST_DETAILS_COLLECTION}/${id}`) as unknown as GmRequestDetailDocument | undefined);
        return { ref: run.collection('requests').doc(id), data: Object.fromEntries(CAPTURED_FIELDS.filter((field) => record[field] !== undefined).map((field) => [field, record[field]])) };
      }),
    );
    jobs += page.length;
  }
  const people = await allOf(db, 'people');
  const notices = await unsentNotices(db);
  const setUp = await setUpHashes(db);
  await writeAll(db, [
    ...people.map(({ id, data }) => ({ ref: run.collection('people').doc(id), data: accountOf(id, data) })),
    ...notices.map(({ id }) => ({ ref: run.collection('outbox').doc(id), data: {} })),
    ...[...setUp].map(([path, sha256]) => ({ ref: run.collection('set_up').doc(path.replace('/', ':')), data: { path, sha256 } })),
  ]);
  const [sequence, visibility] = await Promise.all([readAt(db, REQUEST_COUNTER_PATH), readAt(db, PUBLIC_VISIBILITY_PATH)]);
  const batch = db.batch();
  batch.set(run, toStored({ state: 'captured', captured_at: now, last_issued: whole(sequence?.last_issued), public_visibility_epoch: whole(visibility?.public_visibility_epoch) }));
  batch.set(db.doc(TICK_PATH), { restore_run: runId }, { merge: true });
  await batch.commit();
  return { runId, jobs, people: people.length, notices: notices.length, ...(typeof tick.last_started_at === 'number' ? { lastTickAt: tick.last_started_at } : {}) };
}

// ---------- after it ----------

async function capturedBefore(db: Firestore): Promise<Before> {
  const run = await openRun(db);
  if (run === undefined) throw new CommandRejected('NO_CAPTURE', 'Nothing was captured before this restore (restore:before): use --without-capture');
  if (!run.imported) throw new CommandRejected('IMPORT_NOT_SEEN', 'The copy has not been imported since restore:before, or not all of it');
  const rows = (name: string) => allOf(db, `${RESTORE_RUNS_COLLECTION}/${run.id}/${name}`);
  const [requests, people, outbox, setUp] = await Promise.all([rows('requests'), rows('people'), rows('outbox'), rows('set_up')]);
  return {
    runId: run.id,
    requests: new Map(requests.map(({ id, data }) => [id, data as unknown as CapturedRequest])),
    people: new Map(people.map(({ id, data }) => [id, accountOf(id, data)])),
    unsent: new Set(outbox.map(({ id }) => id)),
    setUp: new Map(setUp.map(({ data }) => [String(data.path), String(data.sha256)])),
    lastIssued: whole(run.data.last_issued),
    visibilityEpoch: whole(run.data.public_visibility_epoch),
  };
}

/**
 * Nothing captured: what the import left standing still tells who was switched off or lowered since the copy (the
 * Admin's commands), and which jobs changed (their history), but not how. A database that was lost altogether tells
 * nothing: everything since the copy is unknown.
 */
async function pieceTogether(db: Firestore, lastNumberKnown: number | undefined): Promise<Before> {
  if ((await openRun(db))?.imported === true) throw new CommandRejected('CAPTURE_THERE', 'This restore was captured: run it without --without-capture');
  const { docs } = await db.collection(COMMANDS_COLLECTION).where('type', 'in', ['admin.set_person_role', 'admin.set_person_active']).get();
  const done = docs.map((doc) => fromStored(doc.data())).sort((a, b) => whole(a.created_at) - whole(b.created_at));
  const people = new Map<string, Account>();
  for (const { id, data } of await allOf(db, 'people')) {
    const mine = done.map((command) => command.result as StoredData).filter((result) => result.person_id === id);
    const role = mine.findLast((result) => result.role !== undefined)?.role;
    const active = mine.findLast((result) => result.active !== undefined)?.active;
    // The last thing done to an account is how it was, whether the copy has it or not.
    if (role !== undefined || active !== undefined) people.set(id, accountOf(id, { ...data, ...(role === undefined ? {} : { role }), ...(active === undefined ? {} : { active }) }));
  }
  return { requests: new Map(), people, unsent: new Set(), setUp: new Map(), ...(lastNumberKnown === undefined ? {} : { lastIssued: lastNumberKnown }) };
}

const readersOf = (record: CapturedRequest): JobReaders => ({
  // Damaged = confidential, like the Rules (aclFacts).
  isConfidential: record.is_confidential !== false,
  ...(record.sensitivity_reason === undefined ? {} : { sensitivityReason: record.sensitivity_reason }),
  ...(record.sensitivity_note === undefined ? {} : { sensitivityNote: record.sensitivity_note }),
  relatedPersonIds: strings(record.related_person_ids),
  watcherIds: strings(record.watcher_ids),
  ...(record.confidential_grant_ids === undefined ? {} : { confidentialGrantIds: strings(record.confidential_grant_ids) }),
});

function withReaders(record: RequestRecord, readers: JobReaders): RequestRecord {
  const { sensitivity_reason: _reason, sensitivity_note: _note, confidential_grant_ids: _grants, ...rest } = record;
  return {
    ...rest,
    is_confidential: readers.isConfidential,
    ...(readers.sensitivityReason === undefined ? {} : { sensitivity_reason: readers.sensitivityReason }),
    ...(readers.sensitivityNote === undefined ? {} : { sensitivity_note: readers.sensitivityNote }),
    related_person_ids: readers.relatedPersonIds,
    watcher_ids: readers.watcherIds,
    ...(readers.confidentialGrantIds === undefined ? {} : { confidential_grant_ids: readers.confidentialGrantIds }),
  };
}

const SHOWN = { excluded: 0, count_only: 1, title: 2 } as const;
const readerCount = (readers: JobReaders) => (readers.isConfidential ? (readers.confidentialGrantIds ?? []) : readers.relatedPersonIds).length;

interface JobPlan {
  /** Absent = as it should be. */
  readonly next?: RequestRecord;
  readonly undone: number;
  readonly narrowed: boolean;
  readonly unknown: boolean;
}

/** `latest`: the last change of this job that anybody still knows of. `shown`: which copies for others are there. */
function planJob(record: RequestRecord, before: CapturedRequest | undefined, latest: number, shown: { readonly summary: boolean; readonly viewer: boolean }): JobPlan {
  const undone = Math.max(0, latest - record.revision);
  const unknown = before === undefined && undone > 0;
  const readers = readersOf(record);
  const wanted = before !== undefined ? narrowerReaders(readers, readersOf(before)) : unknown && record.type !== 'maintenance' ? closedOffReaders(readers) : readers;
  let next = withReaders(record, wanted);
  // D-TP-35: moved after the copy to a category or topic outsiders do not see by title.
  if (before !== undefined) {
    const { topic: _topic, ...rest } = next;
    const moved: RequestRecord = { ...rest, category: before.category, ...(before.topic === undefined ? {} : { topic: before.topic }) };
    if (SHOWN[viewerDisclosureOf(moved)] < SHOWN[viewerDisclosureOf(next)]) next = moved;
  }
  const narrowed = canonicalJson(next) !== canonicalJson(withReaders(record, readers));
  // Left by the import: made after the copy, of a job the copy keeps from them.
  const contradicts = shown.summary === next.is_confidential || shown.viewer !== (viewerDisclosureOf(next) === 'title');
  if (undone === 0 && !narrowed && !contradicts) return { undone, narrowed, unknown };
  return { next: { ...next, revision: latest + 1, activity_seq: Math.max(whole(record.activity_seq) + undone, whole(before?.activity_seq)) + 1 }, undone, narrowed, unknown };
}

const numbered = (prefix: string, value: number) => `${prefix}${String(value).padStart(6, '0')}`;
/** The documents of a job's list after number `after`, by ID. */
async function idsAfter(db: Firestore, path: string, prefix: string, after: number): Promise<string[]> {
  const { docs } = await db.collection(path).where(FieldPath.documentId(), '>', numbered(prefix, after)).where(FieldPath.documentId(), '<', `${prefix}~`).select().get();
  return docs.map((doc) => doc.id);
}
const lastNumber = (ids: readonly string[], otherwise: number) => ids.reduce((last, id) => Math.max(last, Number(id.slice(1)) || 0), otherwise);

async function latestRevision(db: Firestore, requestId: string, record: RequestRecord, before: CapturedRequest | undefined): Promise<number> {
  if (before !== undefined && Number.isSafeInteger(before.revision)) return Math.max(record.revision, before.revision);
  const path = `${REQUESTS_COLLECTION}/${requestId}`;
  const [history, gmHistory] = await Promise.all([idsAfter(db, `${path}/history`, 'r', record.revision), idsAfter(db, `${path}/gm_history`, 'r', record.revision)]);
  return lastNumber([...history, ...gmHistory], record.revision);
}

/** One job, through the pipeline every change goes through; the waits and holds since the copy are over. */
async function repairJob({ db, store, now, directories }: RestoreDeps, requestId: string, before: CapturedRequest | undefined): Promise<void> {
  const loaded = await loadRequest({ get: (path) => readAt(db, path) }, requestId);
  if (loaded === undefined) return;
  const path = `${REQUESTS_COLLECTION}/${requestId}`;
  const [waits, holds, latest] = await Promise.all([
    idsAfter(db, `${path}/${WAITING_INTERVALS}`, 'w', whole(loaded.record.waiting_interval_seq)),
    idsAfter(db, `${path}/${HOLD_INTERVALS}`, 'h', whole(loaded.record.hold_interval_seq)),
    latestRevision(db, requestId, loaded.record, before),
  ]);
  await store.runTransaction(async (transaction) => {
    const fresh = await loadRequest(transaction, requestId);
    if (fresh === undefined) return;
    const [summary, viewer] = [await transaction.get(`${PUBLIC_SUMMARIES_COLLECTION}/${requestId}`), await transaction.get(`${VIEWER_JOBS_COLLECTION}/${requestId}`)];
    const { next } = planJob(fresh.record, before, latest, { summary: summary !== undefined, viewer: viewer !== undefined });
    if (next === undefined) return;
    const extraWrites: { path: string; data: object }[] = [];
    for (const [ids, pathOf, end] of [
      [waits, intervalPath, { exited_at: now, exit_reason: 'cancelled' }],
      [holds, holdIntervalPath, { released_at: now, ended_by: 'cancelled', closed_by_id: 'system' }],
    ] as const) {
      for (const id of ids) {
        const interval = await transaction.get(pathOf(requestId, Number(id.slice(1))));
        if (interval !== undefined && interval.exited_at === undefined && interval.released_at === undefined) extraWrites.push({ path: pathOf(requestId, Number(id.slice(1))), data: { ...interval, ...end } });
      }
    }
    const [waitSeq, holdSeq] = [lastNumber(waits, whole(next.waiting_interval_seq)), lastNumber(holds, whole(next.hold_interval_seq))];
    await persistChange(
      transaction,
      fresh,
      {
        // A new wait or hold never takes the number, and so the notices, of one that was undone.
        next: { ...next, last_activity_at: now, ...(waitSeq === 0 ? {} : { waiting_interval_seq: waitSeq }), ...(holdSeq === 0 || next.status === 'on_hold' ? {} : { hold_interval_seq: holdSeq }) },
        history: { kind: 'restored', at: now, actor_id: 'system', revision: next.revision },
        notices: [],
        extraWrites,
      },
      { actorId: 'system', now, routing: await directories.routingDirectory.load(transaction), peopleDirectory: directories.peopleDirectory },
    );
    if (next.is_confidential) transaction.delete(`${PUBLIC_SUMMARIES_COLLECTION}/${requestId}`);
  });
}

const accountWords = ({ role, active }: AccountState) => (active ? role : `${role} (off)`);

async function people({ db, store, now }: RestoreDeps, before: Before, write: boolean) {
  const [rows, access, picker] = await Promise.all([allOf(db, 'people'), allOf(db, 'access'), allOf(db, 'people_picker')]);
  const restored = new Map(rows.map(({ id, data }) => [id, accountOf(id, data)]));
  const wanted = accountsAfterRestore(restored, before.people);
  const listed = new Set(picker.map(({ id }) => id));
  const accountsChanged: string[] = [];
  const lowerThanBefore: string[] = [];
  const uids = new Map<string, string>();
  const changed: { readonly personId: string; readonly role: Role; readonly active: boolean; readonly uid?: string }[] = [];
  for (const [id, now_] of restored) {
    const { role, active } = wanted.get(id)!;
    const was = before.people.get(id);
    // One account of a person is on at a time: another one that is on was linked after the copy.
    const others = access.filter((row) => row.data.person_id === id && row.data.enabled === true && row.id !== now_.uid).map((row) => row.id);
    const uid = (before.runId === undefined ? undefined : was?.uid) ?? (others.length === 1 ? others[0] : now_.uid);
    if (uid !== undefined) uids.set(uid, id);
    if (role !== now_.role || active !== now_.active) accountsChanged.push(`${accountWords(now_)} → ${accountWords({ role, active })}`);
    if (was !== undefined && (role !== was.role || active !== was.active)) lowerThanBefore.push(`${accountWords(was)} → ${accountWords({ role, active })}`);
    if (role !== now_.role || active !== now_.active || uid !== now_.uid || active !== listed.has(id)) changed.push({ personId: id, role, active, ...(uid === undefined ? {} : { uid }) });
  }
  const accessWrites: { ref: DocumentReference; data: object }[] = [];
  const expected = new Map([...uids].map(([uid, personId]) => [uid, accessFor({ personId, ...wanted.get(personId)! })]));
  for (const { id, data } of access) if (!expected.has(id) && data.enabled !== false) accessWrites.push({ ref: db.doc(`access/${id}`), data: { ...data, enabled: false } });
  const stored = new Map(access.map(({ id, data }) => [id, data]));
  for (const [uid, data] of expected) if (canonicalJson(stored.get(uid) ?? {}) !== canonicalJson(data)) accessWrites.push({ ref: db.doc(`access/${uid}`), data });
  if (write) {
    // First who gets in, then the rest of the account.
    await writeAll(db, accessWrites);
    for (const [index, person] of changed.entries()) await store.runTransaction((transaction) => restorePerson(transaction, { ...person, jobId: `release-restore-${now}-${index + 1}` }, now));
  }
  return {
    pending: changed.length + accessWrites.length,
    report: { checked: rows.length, changed: accountsChanged.sort(), lowerThanBefore: lowerThanBefore.sort(), accessCorrected: accessWrites.length, missing: [...before.people.keys()].filter((id) => !restored.has(id)).length },
  };
}

/** Sent since the copy, or of what is undone: never sent (again). */
async function notices({ db, now }: RestoreDeps, before: Before, write: boolean): Promise<number> {
  const stop: Row[] = [];
  const rows = await unsentNotices(db);
  const about = await existing(db, [...new Set(rows.flatMap(({ data }) => (text(data.request_id) === undefined ? [] : [`${REQUESTS_COLLECTION}/${String(data.request_id)}`])))]);
  for (const row of rows) {
    const requestId = String(row.data.request_id);
    const undone = whole(before.requests.get(requestId)?.revision) > whole(about.get(`${REQUESTS_COLLECTION}/${requestId}`)?.revision);
    if (!before.unsent.has(row.id) || undone) stop.push(row);
  }
  if (write) {
    await writeAll(
      db,
      stop.map(({ id, data }) => {
        const { lease_id: _lease, lease_until: _until, ...rest } = data;
        return { ref: db.doc(`${OUTBOX_COLLECTION}/${id}`), data: { ...rest, state: 'suppressed', next_attempt_at: now, last_error_code: 'RESTORED' } };
      }),
    );
  }
  return stop.length;
}

/** Q-TP-17: a technician somebody asked to be taken out does not come back with the copy. */
async function technicians({ db }: RestoreDeps, write: boolean): Promise<number> {
  const { docs } = await db.collection(COMMANDS_COLLECTION).where('type', '==', 'technician.delete_technician').get();
  const ids = docs.flatMap((doc) => text((doc.data().result as StoredData | undefined)?.technician_id) ?? []);
  const back = await existing(db, [...new Set(ids)].map((id) => `technicians/${id}`));
  if (write) await writeAll(db, [...back.keys()].map((path) => ({ ref: db.doc(path) })));
  return back.size;
}

/** Looks at everything once; with `write` it puts right what it finds on the way. */
async function pass(deps: RestoreDeps, before: Before, write: boolean): Promise<RestoreReport> {
  const { db, now } = deps;
  const stopped = await notices(deps, before, write);
  const accounts = await people(deps, before, write);
  const deleted = await technicians(deps, write);

  const toRepair: JobToRepair[] = [];
  const [closedOff, unknownRepairs, narrowerThanBefore, titleWentBack] = [[], [], [], []] as string[][] as [string[], string[], string[], string[]];
  const seen = new Set<string>();
  const records: RequestRecord[] = [];
  for await (const page of pagesOf(db, REQUESTS_COLLECTION)) {
    const beside = await existing(db, page.flatMap(({ id }) => [GM_REQUEST_DETAILS_COLLECTION, PUBLIC_SUMMARIES_COLLECTION, VIEWER_JOBS_COLLECTION].map((collection) => `${collection}/${id}`)));
    for (const { id, data } of page) {
      seen.add(id);
      const record = joinRequestRecord(data as unknown as RequestDocument, beside.get(`${GM_REQUEST_DETAILS_COLLECTION}/${id}`) as unknown as GmRequestDetailDocument | undefined);
      const was = before.requests.get(id);
      const plan = planJob(record, was, await latestRevision(db, id, record, was), { summary: beside.has(`${PUBLIC_SUMMARIES_COLLECTION}/${id}`), viewer: beside.has(`${VIEWER_JOBS_COLLECTION}/${id}`) });
      const { request_number: number } = record;
      const next = plan.next ?? record;
      records.push(next);
      if (was !== undefined) {
        const [after, once] = [readersOf(next), readersOf(was)];
        if ((after.isConfidential && !once.isConfidential) || readerCount(after) < readerCount(once)) narrowerThanBefore.push(number);
        if (was.summary_title !== record.summary_title) titleWentBack.push(number);
      }
      if (plan.unknown) (record.type === 'maintenance' ? unknownRepairs : closedOff).push(number);
      if (plan.next === undefined) continue;
      toRepair.push({ number, undone: plan.undone, status: record.status, ...(was === undefined || was.status === record.status ? {} : { statusBefore: was.status }), narrowed: plan.narrowed });
      if (!write) continue;
      try {
        await repairJob(deps, id, was);
      } catch (error) {
        if (error instanceof CommandRejected) throw error;
        throw new CommandRejected('JOB_NOT_REPAIRED', `${number} could not be put right. Run it again; if it stops at the same job, that job is damaged in the copy`);
      }
    }
  }

  const [sequence, board, visibility] = await Promise.all([readAt(db, REQUEST_COUNTER_PATH), readAt(db, BOARD_COUNTER_PATH), readAt(db, PUBLIC_VISIBILITY_PATH)]);
  const from = whole(sequence?.last_issued);
  const to = lastIssuedAfterRestore([...records, ...before.requests.values()].map((record) => record.request_number), [from, before.lastIssued]);
  const counters: { ref: DocumentReference; data: object }[] = [];
  if (to !== from) counters.push({ ref: db.doc(REQUEST_COUNTER_PATH), data: { last_issued: to } });
  const count = toBoardCountersDocument(records, now);
  if (whole(board?.internal_board_count) !== count.internal_board_count) counters.push({ ref: db.doc(BOARD_COUNTER_PATH), data: count });
  if (whole(visibility?.public_visibility_epoch) < whole(before.visibilityEpoch)) counters.push({ ref: db.doc(PUBLIC_VISIBILITY_PATH), data: { public_visibility_epoch: whole(before.visibilityEpoch) + 1, as_of: now } });
  if (write) await writeAll(db, counters);

  const setUp = before.runId === undefined ? new Map<string, string>() : await setUpHashes(db);
  return {
    clean: stopped + accounts.pending + deleted + toRepair.length + counters.length === 0,
    jobs: { checked: records.length, toRepair, closedOff, unknownRepairs, narrowerThanBefore, titleWentBack, missing: [...before.requests].filter(([id]) => !seen.has(id)).map(([, was]) => was.request_number) },
    people: accounts.report,
    notices: stopped,
    technicians: deleted,
    lastIssued: { from, to },
    counters: counters.length,
    setUpWentBack: [...new Set([...before.setUp.keys(), ...setUp.keys()])].filter((path) => setUp.get(path) !== before.setUp.get(path)).sort(),
  };
}

export type RestoreKnowledge = { readonly kind: 'captured' } | { readonly kind: 'without_capture'; /** The highest number of a job anybody finds in a mail or a chat. */ readonly lastNumberKnown?: number };

const knowledge = (db: Firestore, known: RestoreKnowledge) => (known.kind === 'captured' ? capturedBefore(db) : pieceTogether(db, known.lastNumberKnown));

/** What `repairAfterRestore` would do; writes nothing. */
export async function restoreReport(deps: RestoreDeps, known: RestoreKnowledge): Promise<RestoreReport> {
  return pass(deps, await knowledge(deps.db, known), false);
}

/** Safe to run again after it was cut off: it goes on from what is there. */
export async function repairAfterRestore(deps: RestoreDeps, known: RestoreKnowledge): Promise<RestoreReport> {
  const { db, now } = deps;
  const before = await knowledge(db, known);
  const report = await pass(deps, before, true);
  if (!(await pass(deps, before, false)).clean) throw new CommandRejected('NOT_CLEAN_YET', 'Something is still not as it should be: is the system closed? Run it again');
  const runId = before.runId ?? `run-${now}`;
  for (const { id } of await capturedRuns(db)) await dropRun(db, id);
  await db.doc(`${RESTORE_RUNS_COLLECTION}/${runId}`).set(
    toStored({ state: 'repaired', repaired_at: now, captured: before.runId !== undefined, jobs_repaired: report.jobs.toRepair.length, people_changed: report.people.changed.length, notices_stopped: report.notices }),
  );
  return report;
}


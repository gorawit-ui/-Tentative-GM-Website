// U03 (FU-13, U3) — the GM board's own queries on the emulator, with real Timestamps: what each live
// section returns at the 168-hour edge, that a full page continues from its last document, and that only
// the GM team may run them. The queries are the ones the web client runs (@gm/contracts).
import { assertFails, assertSucceeds, type RulesTestContext, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { BOARD_SECTIONS, boardHistoryQuery, boardSectionQuery, viewerFinishedQuery, viewerLatestQuery, viewerMaintenanceQuery, viewerOpenQuery, type BoardQuery } from '@gm/contracts';
import { MAINTENANCE_CATEGORY } from '@gm/domain';
import { boardRecentCutoff } from '@gm/time';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACTIVE_SUBJECTS, GM_SUBJECTS, type SubjectKey } from './fixtures/acl-matrix';
import { seed, startRulesEnvironment, subjectClient, type ClientFirestore } from './support/rules-env';

const NOW = Date.parse('2027-01-04T10:00:00+07:00');
const HOUR = 3_600_000;
const WEEK = 168 * HOUR;
const at = (ms: number) => firebase.firestore.Timestamp.fromMillis(ms);

let env: RulesTestEnvironment;
const clients = new Map<string, RulesTestContext>();
const dbOf = (key: SubjectKey) => subjectClient(env, clients, key).firestore();

function run(db: ClientFirestore, query: BoardQuery, after?: firebase.firestore.DocumentSnapshot, limit = query.limit) {
  let built: firebase.firestore.Query = db.collection(query.collection);
  if (query.category !== undefined) built = built.where('category', '==', query.category);
  if (query.where !== undefined) built = built.where(query.where.field, query.where.op, query.where.instant === true ? at(query.where.value as number) : query.where.value);
  built = built.orderBy(query.orderBy, 'desc');
  if (after !== undefined) built = built.startAfter(after);
  return built.limit(limit).get();
}

const JOBS: Record<string, Record<string, unknown>> = {
  'u03-queued': { status: 'queued', created_at: at(NOW - 40 * 24 * HOUR), awaiting_confirmation: false },
  'u03-held': { status: 'on_hold', created_at: at(NOW - 2 * HOUR), awaiting_confirmation: false, is_confidential: true },
  'u03-waiting': { status: 'waiting', created_at: at(NOW - 3 * HOUR), awaiting_confirmation: false },
  'u03-awaiting-old': { status: 'completed', created_at: at(NOW - 60 * 24 * HOUR), completed_at: at(NOW - 30 * 24 * HOUR), awaiting_confirmation: true },
  'u03-closed-in': { status: 'completed', created_at: at(NOW - 20 * 24 * HOUR), completed_at: at(NOW - WEEK), closed_at: at(NOW - WEEK + 1), awaiting_confirmation: false },
  'u03-closed-out': { status: 'completed', created_at: at(NOW - 20 * 24 * HOUR), completed_at: at(NOW - WEEK), closed_at: at(NOW - WEEK), awaiting_confirmation: false },
  'u03-cancelled-in': { status: 'cancelled', created_at: at(NOW - 9 * HOUR), cancelled_at: at(NOW - HOUR), awaiting_confirmation: false },
  'u03-cancelled-out': { status: 'cancelled', created_at: at(NOW - 20 * 24 * HOUR), cancelled_at: at(NOW - WEEK - HOUR), awaiting_confirmation: false },
};
const idsOf = (snapshot: firebase.firestore.QuerySnapshot) => snapshot.docs.map((document) => document.id).filter((id) => id.startsWith('u03-'));

beforeAll(async () => {
  env = await startRulesEnvironment();
  await seed(env, new Map(Object.entries(JOBS).map(([id, data]) => [`gm_request_summaries/${id}`, { request_id: id, category: id === 'u03-held' ? 'documents_admin' : 'assets_facilities', ...data }])));
  await seed(
    env,
    new Map([
      ['viewer_jobs/u03-seen', { request_id: 'u03-seen', category: 'assets_facilities', status: 'queued', created_at: at(NOW - HOUR), last_updated_at: at(NOW - HOUR) }],
      ['viewer_jobs/u03-party', { request_id: 'u03-party', category: 'employee_activities', status: 'queued', created_at: at(NOW - 2 * HOUR), last_updated_at: at(NOW - 2 * HOUR) }],
      ['viewer_jobs/u03-done', { request_id: 'u03-done', category: 'assets_facilities', status: 'completed', created_at: at(NOW - HOUR), completed_at: at(NOW - HOUR), last_updated_at: at(NOW - HOUR / 2) }],
      ['viewer_jobs/u03-done-old', { request_id: 'u03-done-old', category: 'employee_activities', status: 'completed', created_at: at(NOW - 9 * WEEK), completed_at: at(NOW - 8 * WEEK), closed_at: at(NOW - 7 * WEEK), last_updated_at: at(NOW - 7 * WEEK) }],
      ['viewer_jobs/u03-dropped', { request_id: 'u03-dropped', category: 'assets_facilities', status: 'cancelled', created_at: at(NOW - 9 * WEEK), cancelled_at: at(NOW - 6 * WEEK), last_updated_at: at(NOW - 6 * WEEK) }],
    ]),
  );
});
afterAll(() => env.cleanup());

describe('GM board queries on the emulator (U03)', () => {
  const cutoff = boardRecentCutoff(NOW);

  it.each([
    ['open', ['u03-held', 'u03-waiting', 'u03-queued']],
    ['awaiting', ['u03-awaiting-old']],
    ['closed', ['u03-closed-in']],
    ['cancelled', ['u03-cancelled-in']],
  ] as const)('%s: newest first, old closed jobs are never read', async (section, expected) => {
    expect(idsOf(await run(dbOf('gm_staff'), boardSectionQuery(section, cutoff)))).toEqual(expected);
  });

  it('a full page continues after its last document, without a gap or a repeat', async () => {
    const query = boardSectionQuery('open', cutoff);
    const all = idsOf(await run(dbOf('gm_staff'), query));
    const seen: string[] = [];
    let last: firebase.firestore.DocumentSnapshot | undefined;
    for (;;) {
      const page = await run(dbOf('gm_staff'), query, last, 2);
      seen.push(...idsOf(page));
      last = page.docs.at(-1);
      if (page.size < 2) break;
    }
    expect(seen).toEqual(all);
  });

  it('“ดูทั้งหมด” has the old ones as well', async () => {
    expect(idsOf(await run(dbOf('gm_admin'), boardHistoryQuery('completed')))).toEqual(['u03-closed-in', 'u03-closed-out']);
    expect(idsOf(await run(dbOf('gm_admin'), boardHistoryQuery('cancelled')))).toEqual(['u03-cancelled-in', 'u03-cancelled-out']);
  });

  it('M03: the maintenance page reads its own category only', async () => {
    expect(idsOf(await run(dbOf('gm_staff'), boardSectionQuery('open', cutoff, MAINTENANCE_CATEGORY)))).toEqual(['u03-waiting', 'u03-queued']);
  });

  it.each(ACTIVE_SUBJECTS)('M03: %s reads the open maintenance jobs of viewer_jobs', async (subject) => {
    expect(idsOf(await run(dbOf(subject), viewerMaintenanceQuery()))).toEqual(['u03-seen']);
  });

  it.each(ACTIVE_SUBJECTS)('U07: %s reads the open jobs of every category, the finished ones and the latest updates of viewer_jobs', async (subject) => {
    expect(idsOf(await run(dbOf(subject), viewerOpenQuery()))).toEqual(['u03-seen', 'u03-party']);
    expect(idsOf(await run(dbOf(subject), viewerFinishedQuery()))).toEqual(['u03-done', 'u03-done-old']);
    expect(idsOf(await run(dbOf(subject), viewerLatestQuery()))).toEqual(['u03-done', 'u03-seen', 'u03-party', 'u03-dropped', 'u03-done-old']);
  });

  it.each(ACTIVE_SUBJECTS.map((subject) => [subject, GM_SUBJECTS.includes(subject)] as const))('%s may run them: %s', async (subject, allowed) => {
    for (const query of [...BOARD_SECTIONS.map((section) => boardSectionQuery(section, cutoff)), boardSectionQuery('open', cutoff, MAINTENANCE_CATEGORY), boardHistoryQuery('completed'), boardHistoryQuery('cancelled')]) {
      await (allowed ? assertSucceeds(run(dbOf(subject), query)) : assertFails(run(dbOf(subject), query)));
    }
  });
});

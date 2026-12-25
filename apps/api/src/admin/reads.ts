// A11 — what the Admin pages read (GM Admin only; the caller checks the role first). Bounded reads,
// once per page open (no listeners): the places with their QR codes, the company calendar with the
// reminder time, and the system health as counts and codes — never who a notice was for (FU-25).
import type { AdminCalendarView, AdminHealthView, AdminPlacesView, AdminTrelloView } from '@gm/contracts';
import {
  DEFAULT_WORKING_MORNING_TIME,
  LABEL_MASTER,
  OPEN_STATUSES,
  REQUEST_TYPES,
  ROLES,
  SLACK_FALLBACK_CODES,
  companyCalendarContentOf,
  defaultOwnerIssue,
  pendingConfirmationIds,
  systemHealth,
  type DefaultOwnerProblem,
  type FailedJob,
  type Role,
} from '@gm/domain';
import { isLocalTimeOfDay } from '@gm/time';
import { Timestamp, type Query } from 'firebase-admin/firestore';
import type { ApiDeps } from '../endpoints/deps';
import { aclFacts } from '../endpoints/requests';
import { fromStored } from '../firestore/admin-store';
import { COMPANY_CALENDAR_PATH, NOTIFICATION_SETTINGS_PATH } from './commands';
import { TRELLO_UNCLASSIFIED, type UnclassifiedCard } from '../commands/trello-intake';
import { MAX_BOARDS, TRELLO_BOARDS, TRELLO_LINKS, boardFactsOf, cardWaits, labelAlertsOf, trelloLinkOf } from '../commands/trello-links';

/** Upper bounds of one page's reads (D-S10-4 spirit: no unbounded collection read). */
export const MAX_ADMIN_LOCATIONS = 50;
export const MAX_ADMIN_AREAS = 1000;
export const MAX_ADMIN_QR_CODES = 1000;
export const MAX_FAILED_JOBS_SHOWN = 20;
/** D-A11-6: notices counted on the health page are those of the last 7 days. */
export const HEALTH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const orderOf = (data: Readonly<Record<string, unknown>>) => (typeof data.order === 'number' ? data.order : Number.MAX_SAFE_INTEGER);
const labelOf = (data: Readonly<Record<string, unknown>>) => String(data.label ?? '');

export async function readPlaces(api: Pick<ApiDeps, 'db'>): Promise<AdminPlacesView> {
  const [locations, areas, qrCodes] = await Promise.all([
    api.db.collection('locations').limit(MAX_ADMIN_LOCATIONS).get(),
    api.db.collection('areas').limit(MAX_ADMIN_AREAS).get(),
    api.db.collection('qr_codes').limit(MAX_ADMIN_QR_CODES).get(),
  ]);
  const locationRows = locations.docs
    .map((doc) => ({ id: doc.id, data: fromStored(doc.data()) }))
    .sort((a, b) => orderOf(a.data) - orderOf(b.data) || labelOf(a.data).localeCompare(labelOf(b.data), 'th'));
  const position = new Map(locationRows.map((row, index) => [row.id, index]));
  const areaRows = areas.docs
    .map((doc) => ({ id: doc.id, data: fromStored(doc.data()) }))
    .sort(
      (a, b) =>
        (position.get(String(a.data.location_id)) ?? Number.MAX_SAFE_INTEGER) - (position.get(String(b.data.location_id)) ?? Number.MAX_SAFE_INTEGER) ||
        orderOf(a.data) - orderOf(b.data) ||
        labelOf(a.data).localeCompare(labelOf(b.data), 'th'),
    );
  return {
    locations: locationRows.map(({ id, data }) => {
      const own = areaRows.filter((area) => area.data.location_id === id);
      return {
        id,
        label: labelOf(data),
        active: data.active !== false,
        area_count: own.length,
        active_area_count: own.filter((area) => area.data.active !== false).length,
      };
    }),
    areas: areaRows.map(({ id, data }) => ({
      id,
      location_id: String(data.location_id ?? ''),
      label: labelOf(data),
      active: data.active !== false,
      ...(typeof data.qr_id === 'string' ? { qr_id: data.qr_id } : {}),
    })),
    qr_codes: qrCodes.docs.map((doc) => {
      const data = fromStored(doc.data());
      return { id: doc.id, location_id: String(data.location_id ?? ''), area_id: String(data.area_id ?? ''), active: data.active !== false };
    }),
  };
}

export async function readCalendar(api: Pick<ApiDeps, 'db'>): Promise<AdminCalendarView> {
  const [calendar, settings] = await Promise.all([api.db.doc(COMPANY_CALENDAR_PATH).get(), api.db.doc(NOTIFICATION_SETTINGS_PATH).get()]);
  const content = companyCalendarContentOf(calendar.exists ? calendar.data() : undefined);
  const time = settings.exists ? settings.data()?.working_morning_time : undefined;
  const custom = isLocalTimeOfDay(time);
  const revision = calendar.data()?.revision;
  return {
    configured: calendar.exists,
    ...(calendar.exists && typeof revision === 'number' ? { revision } : {}),
    timezone: content.timezone,
    open_weekdays: [...content.openWeekdays],
    holidays: content.holidays.map((date) => ({ date, ...(content.holidayNames[date] === undefined ? {} : { name: content.holidayNames[date] }) })),
    working_morning_time: custom ? (time as string) : DEFAULT_WORKING_MORNING_TIME,
    working_morning_time_is_default: !custom,
  };
}

const countOf = async (query: Query) => (await query.count().get()).data().count;

/** D-A10-1: each configured default owner that is not an active GM (by the role in people). */
async function defaultOwnerProblems(db: ApiDeps['db']): Promise<DefaultOwnerProblem[]> {
  const owners = ((await db.doc('settings/routing').get()).data()?.default_owner_by_type ?? {}) as Record<string, unknown>;
  const problems: DefaultOwnerProblem[] = [];
  for (const type of REQUEST_TYPES) {
    const ownerId = owners[type];
    if (type === 'gm_task' || typeof ownerId !== 'string' || ownerId === '') continue;
    const person = (await db.doc(`people/${ownerId}`).get()).data();
    const role = (ROLES as readonly string[]).includes(String(person?.role)) ? (person?.role as Role) : 'requester';
    const code = defaultOwnerIssue(person === undefined ? undefined : { personId: ownerId, role, active: person.active === true });
    if (code !== undefined) problems.push({ type, code });
  }
  return problems;
}

export async function readHealth(api: Pick<ApiDeps, 'db' | 'now'>): Promise<AdminHealthView> {
  const { db } = api;
  const now = api.now();
  const outbox = db.collection('outbox');
  const failedJobsQuery = db.collection('scheduled_work').where('state', '==', 'failed');
  // D-A11-6: what went wrong in the last 7 days (by the time of the attempt that settled it); the
  // e-mail cap queue is what waits now, so it is counted whole.
  const since = now - HEALTH_WINDOW_MS;
  const recent = (query: Query) => query.where('next_attempt_at', '>=', Timestamp.fromMillis(since));
  const [tick, slackApp, backup, failed, deliveryUnknown, emailCapPending, fallbackCounts, failedJobs, failedJobCount, defaultOwnerIssues] = await Promise.all([
    db.doc('scheduled_work/tick').get(),
    db.doc('integration_state/slack_app').get(),
    db.doc('integration_state/backup').get(),
    countOf(recent(outbox.where('state', '==', 'failed'))),
    countOf(recent(outbox.where('state', '==', 'delivery_unknown'))),
    countOf(outbox.where('state', '==', 'pending').where('last_error_code', '==', 'EMAIL_CAP_REACHED')),
    Promise.all(SLACK_FALLBACK_CODES.map(async (code) => [code, await countOf(recent(outbox.where('slack_fallback_code', '==', code)))] as const)),
    failedJobsQuery.limit(MAX_FAILED_JOBS_SHOWN).get(),
    countOf(failedJobsQuery),
    defaultOwnerProblems(db),
  ]);
  const slackFallback: Record<string, number> = {};
  for (const [code, count] of fallbackCounts) if (count > 0) slackFallback[code] = count;
  const jobs: FailedJob[] = failedJobs.docs.map((doc) => {
    const data = fromStored(doc.data());
    const at = typeof data.last_attempt_at === 'number' ? data.last_attempt_at : typeof data.next_run_at === 'number' ? data.next_run_at : undefined;
    return { id: doc.id, kind: String(data.kind ?? ''), ...(typeof data.last_error_code === 'string' ? { code: data.last_error_code } : {}), ...(at === undefined ? {} : { at }) };
  });
  const health = systemHealth({
    now,
    tick: tick.exists ? fromStored(tick.data() ?? {}) : undefined,
    slackApp: slackApp.exists ? fromStored(slackApp.data() ?? {}) : undefined,
    backup: backup.exists ? fromStored(backup.data() ?? {}) : undefined,
    outbox: { failed, deliveryUnknown, emailCapPending },
    slackFallback,
    failedJobs: jobs,
    failedJobCount,
    defaultOwnerIssues,
  });
  const tickBody: AdminHealthView['tick'] =
    health.tick.level === 'ok'
      ? { level: 'ok', ...(health.tick.lastStartedAt === undefined ? {} : { last_started_at: health.tick.lastStartedAt }), last_completed_at: health.tick.lastCompletedAt }
      : {
          level: 'red',
          reason: health.tick.reason,
          ...(health.tick.lastStartedAt === undefined ? {} : { last_started_at: health.tick.lastStartedAt }),
          ...(health.tick.lastCompletedAt === undefined ? {} : { last_completed_at: health.tick.lastCompletedAt }),
        };
  return {
    level: health.level,
    checked_at: now,
    tick: tickBody,
    slack_app: health.slackApp,
    backup: { level: health.backup.level, ...('reason' in health.backup ? { reason: health.backup.reason } : {}), ...('snapshotAt' in health.backup ? { snapshot_at: health.backup.snapshotAt } : {}) } as AdminHealthView['backup'],
    outbox: { failed, delivery_unknown: deliveryUnknown, email_cap_pending: emailCapPending },
    slack_fallback: health.slackFallback,
    failed_jobs: health.failedJobs,
    failed_job_count: health.failedJobCount,
    default_owner_issues: health.defaultOwnerIssues,
  };
}

/** Bound of the people carrying a Trello member ID (the GM team plus whoever the Admin binds), and of the GM team. */
export const MAX_MEMBER_BINDINGS = 200;
/** Open confidential jobs looked at for people who still wait for the right to read (D-TP-29). */
export const MAX_CONFIDENTIAL_LOOKED_AT = 200;
/** Y03: jobs whose cards wait for people, the ones shown at once. */
export const MAX_ATTENTION_JOBS = 50;
/** Y04: cards whose labels nobody can read, the ones shown at once, the oldest first. */
export const MAX_UNCLASSIFIED_CARDS = 50;
const GM_ROLES = ROLES.filter((role) => role === 'gm_staff' || role === 'gm_admin');

/** TP05/U09: the boards with their label maps, the people a Trello member can be, and who waits for a grant. */
export async function readTrelloRegistry(api: Pick<ApiDeps, 'db'>): Promise<AdminTrelloView> {
  const { db } = api;
  const [boards, team, bound, confidential, attention, unclassified] = await Promise.all([
    db.collection(TRELLO_BOARDS).limit(MAX_BOARDS).get(),
    db.collection('people').where('role', 'in', GM_ROLES).limit(MAX_MEMBER_BINDINGS).get(),
    db.collection('people').where('trello_member_id', '>', '').limit(MAX_MEMBER_BINDINGS).get(),
    db.collection('requests').where('is_confidential', '==', true).where('status', 'in', [...OPEN_STATUSES]).limit(MAX_CONFIDENTIAL_LOOKED_AT).get(),
    db.collection(TRELLO_LINKS).where('attention', '==', true).limit(MAX_ATTENTION_JOBS + 1).get(),
    db.collection(TRELLO_UNCLASSIFIED).orderBy('found_at').limit(MAX_UNCLASSIFIED_CARDS + 1).get(),
  ]);
  const people = new Map([...team.docs, ...bound.docs].map((doc) => [doc.id, doc.data()]));
  const jobs = confidential.docs.map((doc) => ({ id: doc.id, data: fromStored(doc.data()), facts: aclFacts(doc.data()) }));
  const rows = boards.docs.flatMap((doc) => {
    const data = fromStored(doc.data());
    const board = boardFactsOf(doc.id, data);
    return board === undefined ? [] : [{ board, updatedAt: data.updated_at, alerts: labelAlertsOf(data) }];
  });
  // Named on the page but neither a GM nor bound: the owners who left the team, and related people.
  const others = [...new Set([...rows.flatMap(({ board }) => board.ownerPersonIds), ...jobs.flatMap(({ facts }) => facts.relatedPersonIds)])].filter((id) => !people.has(id));
  const read = others.length === 0 ? [] : await db.getAll(...others.map((id) => db.doc(`people/${id}`)));
  const named = new Map([...people, ...read.map((doc) => [doc.id, doc.data() ?? {}] as const)]);
  const waiting = attention.docs.slice(0, MAX_ATTENTION_JOBS);
  const waitingJobs = waiting.length === 0 ? [] : await db.getAll(...waiting.map((doc) => db.doc(`requests/${doc.id}`)));
  const nameOf = (id: string) => String(named.get(id)?.name ?? id);
  const isGmNow = (id: string) => named.get(id)?.active === true && (GM_ROLES as readonly unknown[]).includes(named.get(id)?.role);
  const owners = new Set(rows.flatMap(({ board }) => board.ownerPersonIds));
  return {
    boards: rows
      .sort((a, b) => a.board.name.localeCompare(b.board.name, 'th'))
      .map(({ board, updatedAt, alerts }) => ({
        board_id: board.boardId,
        name: board.name,
        active: board.active,
        label_ids: board.labelIds,
        missing_label_count: LABEL_MASTER.filter((label) => !Object.hasOwn(board.labelIds, label.code)).length,
        owner_person_ids: board.ownerPersonIds,
        ...(board.inboxListId === undefined ? {} : { inbox_list_id: board.inboxListId }),
        label_alerts: LABEL_MASTER.flatMap(({ code }) => (alerts[code] === undefined ? [] : [{ code, alert: alerts[code] }])),
        ...(typeof updatedAt === 'number' ? { updated_at: updatedAt } : {}),
      })),
    people: [...named]
      .filter(([id]) => people.has(id) || owners.has(id))
      .map(([id, data]) => ({
        person_id: id,
        name: nameOf(id),
        is_gm: (GM_ROLES as readonly unknown[]).includes(data.role),
        active: data.active === true,
        ...(typeof data.trello_member_id === 'string' && data.trello_member_id !== '' ? { trello_member_id: data.trello_member_id } : {}),
      }))
      .sort((a, b) => Number(b.is_gm) - Number(a.is_gm) || a.name.localeCompare(b.name, 'th') || a.person_id.localeCompare(b.person_id)),
    pending_grants: jobs
      .map(({ id, data, facts }) => ({ id, data, waiting: pendingConfirmationIds(facts, isGmNow) }))
      .filter(({ waiting }) => waiting.length > 0)
      .sort((a, b) => Number(b.data.last_updated_at ?? 0) - Number(a.data.last_updated_at ?? 0))
      .map(({ id, data, waiting }) => ({
        request_id: id,
        request_number: String(data.request_number ?? ''),
        summary_title: String(data.summary_title ?? ''),
        revision: Number(data.revision ?? 0),
        people: waiting.map((personId) => ({ person_id: personId, name: nameOf(personId) })),
      })),
    pending_more: confidential.size === MAX_CONFIDENTIAL_LOOKED_AT,
    attention: waiting
      .map((doc, index) => ({
        request_id: doc.id,
        request_number: String(waitingJobs[index]?.get('request_number') ?? ''),
        summary_title: String(waitingJobs[index]?.get('summary_title') ?? ''),
        cards: Object.entries(trelloLinkOf(fromStored(doc.data())).cards)
          .filter(([, card]) => card.state === 'live' && Object.keys(cardWaits(card)).length > 0)
          .map(([boardId, card]) => ({ board_name: rows.find(({ board }) => board.boardId === boardId)?.board.name ?? '', ...cardWaits(card) })),
      }))
      .sort((a, b) => a.request_number.localeCompare(b.request_number)),
    attention_more: attention.size > MAX_ATTENTION_JOBS,
    unclassified: unclassified.docs.slice(0, MAX_UNCLASSIFIED_CARDS).map((doc) => {
      const { board_id: boardId, title, problems, is_confidential: secret, found_at: foundAt } = fromStored(doc.data()) as unknown as UnclassifiedCard;
      return { card_id: doc.id, board_name: rows.find(({ board }) => board.boardId === boardId)?.board.name ?? '', ...(title === undefined ? {} : { title }), is_confidential: secret, problems, found_at: foundAt };
    }),
    unclassified_more: unclassified.size > MAX_UNCLASSIFIED_CARDS,
  };
}

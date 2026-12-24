// U06 (UI-07, FU-61, D-TP-62) — `GET /api/requests/{id}/page`: everything the page of one job shows, cut for the
// person asking. GM: all of it with what only GM read (second owner, holds, GM history, how the message to the
// waited party went). Requester and related people with access: the job, its comments, its history, its waits.
// Any other active account: only the viewer projection, and only for a job that has one (D-TP-35). Nobody else
// can tell a job they may not see from one that does not exist. People and places are answered by name.
import {
  ARCHIVE_PAGE_SIZE,
  MAX_LIST_LIMIT,
  UNKNOWN_PERSON_DISPLAY_NAME,
  VIEWER_JOB_FIELDS,
  jobComments,
  jobEvents,
  jobHold,
  jobNotice,
  jobWait,
  isPersonId,
  type GmRequestDetailDocument,
  type HoldIntervalDocument,
  type JobDetailView,
  type JobNames,
  type JobNoticeView,
  type JobPageView,
  type RequestDocument,
  type ViewerJobDocument,
} from '@gm/contracts';
import { DEFAULT_PRIORITY, canReadRequestDetail, isGm, type AccessViewer } from '@gm/domain';
import { OUTBOX_COLLECTION } from '../commands/execute-command';
import { outboxId } from '../commands/outbox';
import { fromStored } from '../firestore/admin-store';
import { authenticate, guarded } from './authenticate';
import type { ApiDeps } from './deps';
import { ApiError, notFound } from './errors';
import { jobTrello } from './gm-trello';
import { aclFacts, requireRequestId } from './requests';

type Stored = Readonly<Record<string, unknown>>;
type Children = ReadonlyMap<string, Stored>;

const strings = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/** The newest of one kind, and whether there are older ones. */
async function newest(deps: ApiDeps, path: string, field: string, limit: number): Promise<{ readonly items: Children; readonly more: boolean }> {
  const { docs } = await deps.db.collection(path).orderBy(field, 'desc').limit(limit + 1).get();
  return { items: new Map(docs.slice(0, limit).map((doc) => [doc.id, fromStored(doc.data())])), more: docs.length > limit };
}

/** The labels of every ID found in what was read; one read per person and place. */
async function namesOf(deps: ApiDeps, stored: readonly Stored[]): Promise<JobNames> {
  const people = new Set<string>();
  const places = new Set<string>();
  const look = (value: unknown, key: string) => {
    if (typeof value === 'string') {
      if (/(^|_)location_id$/.test(key)) places.add(value);
      else if (/_ids?$/.test(key) && isPersonId(value)) people.add(value);
    } else if (Array.isArray(value)) value.forEach((item) => look(item, key));
    else if (value !== null && typeof value === 'object') for (const [inner, item] of Object.entries(value)) look(item, inner);
  };
  stored.forEach((item) => look(item, ''));
  const refs = [...[...people].map((id) => deps.db.doc(`people/${id}`)), ...[...places].filter((id) => !id.includes('/')).map((id) => deps.db.doc(`locations/${id}`))];
  const labels = new Map<string, string>();
  for (const snapshot of refs.length === 0 ? [] : await deps.db.getAll(...refs)) {
    const label: unknown = snapshot.get('name') ?? snapshot.get('label');
    // D-S10-1: never an e-mail in place of a name.
    if (typeof label === 'string' && label.trim() !== '' && !label.includes('@')) labels.set(snapshot.ref.path, label.trim());
  }
  return { person: (id) => labels.get(`people/${id}`) ?? UNKNOWN_PERSON_DISPLAY_NAME, place: (id) => labels.get(`locations/${id}`) ?? 'ไม่ทราบสถานที่' };
}

/** Part 2 §9.3: the first message of the open wait and the last reminder, to each person told. */
async function noticesOf(deps: ApiDeps, requestId: string, request: RequestDocument, wait: Stored | undefined): Promise<readonly Stored[]> {
  const intervalId = request.current_waiting_interval_id;
  if (request.status !== 'waiting' || intervalId === undefined || wait === undefined) return [];
  const keys = [`w${intervalId}`, ...(request.last_reminder_business_date === undefined ? [] : [`remind-${request.last_reminder_business_date}`])];
  const refs = strings(wait.recipient_ids).flatMap((personId) => keys.map((key) => deps.db.doc(`${OUTBOX_COLLECTION}/${outboxId(`${requestId}:${key}`, personId, 'auto')}`)));
  if (refs.length === 0) return [];
  // A reminder of an earlier wait on the same day is not this one's.
  return (await deps.db.getAll(...refs)).flatMap((snapshot) => (snapshot.exists && snapshot.get('waiting_interval_id') === intervalId ? [fromStored(snapshot.data() ?? {})] : []));
}

async function detailOf(deps: ApiDeps, viewer: AccessViewer, requestId: string, stored: Stored, options: JobPageOptions): Promise<JobDetailView> {
  const request = stored as unknown as RequestDocument & { readonly requester_display?: unknown };
  const gm = isGm(viewer);
  const limit = options.all === true ? MAX_LIST_LIMIT : ARCHIVE_PAGE_SIZE;
  const path = `requests/${requestId}`;
  const none = { items: new Map() as Children, more: false };
  const [history, comments, waits, gmHistory, contributions, holds, gmDetail] = await Promise.all([
    newest(deps, `${path}/history`, 'at', limit),
    newest(deps, `${path}/comments`, 'at', limit),
    newest(deps, `${path}/waiting_intervals`, 'started_at', limit),
    gm ? newest(deps, `${path}/gm_history`, 'at', limit) : none,
    // What watchers added when they followed the job (U1) is stored with `created_at`.
    gm ? newest(deps, `${path}/gm_history`, 'created_at', limit) : none,
    gm ? newest(deps, `${path}/hold_intervals`, 'started_at', limit) : none,
    gm ? deps.db.doc(`gm_request_details/${requestId}`).get() : undefined,
  ]);
  const gmOnly = gmDetail?.exists === true ? (fromStored(gmDetail.data() ?? {}) as unknown as GmRequestDetailDocument) : undefined;
  const openWait = [...waits.items.values()].find((wait) => wait.interval_id === request.current_waiting_interval_id);
  const [outbox, trello] = await Promise.all([gm ? noticesOf(deps, requestId, request, openWait) : [], gm && options.trello === true ? jobTrello(deps, requestId, request, gmOnly) : undefined]);
  const names = await namesOf(deps, [stored, { handler_id: gmOnly?.handler_id }, ...[history, comments, waits, gmHistory, contributions, holds].flatMap(({ items }) => [...items.values()]), ...outbox]);
  const notices = outbox.map((entry) => jobNotice(entry, names)).filter((notice): notice is JobNoticeView => notice !== undefined);

  const events = jobEvents(history.items, gm ? new Map([...gmHistory.items, ...contributions.items]) : undefined, names);
  // Of two lists read apart, only the part both reach back to is whole.
  const since = Math.max(0, ...[history, gmHistory].filter((list) => list.more).map((list) => Math.min(...[...list.items.values()].map((item) => Number(item.at)))));
  const mine = (id: string | undefined) => id === viewer.personId;
  const waitingForMe = request.status === 'waiting' && request.waiting_party_responded !== true && openWait !== undefined && strings(openWait.recipient_ids).some(mine);
  const requester = request.requester_id === undefined ? request.requester_name_text : names.person(request.requester_id);
  return {
    access: gm ? 'gm' : 'detail',
    request_id: requestId,
    request_number: request.request_number,
    summary_title: request.summary_title,
    ...(request.description === undefined || request.description.trim() === '' ? {} : { description: request.description }),
    category: request.category,
    ...(request.topic === undefined ? {} : { topic: request.topic }),
    priority: request.priority ?? DEFAULT_PRIORITY,
    ...(request.location_id === undefined ? {} : { place: names.place(request.location_id) }),
    status: request.status,
    is_confidential: request.is_confidential,
    revision: request.revision,
    activity_seq: request.activity_seq ?? 0,
    created_at: request.created_at,
    last_updated_at: request.last_updated_at,
    // Y04: from a card; that it was one is the GM team's to know (D-TP-66).
    created_by: request.source === 'trello' ? (gm ? 'สมาชิกบน Trello' : 'ทีม GM') : names.person(request.created_by_id),
    ...(requester === undefined ? {} : { requester }),
    ...(request.assignee_id === undefined ? {} : { assignee: names.person(request.assignee_id) }),
    ...(request.completed_at === undefined ? {} : { completed_at: request.completed_at }),
    ...(request.closed_at === undefined ? {} : { closed_at: request.closed_at }),
    ...(request.closure_kind === undefined ? {} : { closure_kind: request.closure_kind }),
    ...(request.cancelled_at === undefined ? {} : { cancelled_at: request.cancelled_at }),
    ...(request.auto_close_due_at === undefined ? {} : { auto_close_due_at: request.auto_close_due_at }),
    related: request.related_person_ids.map((personId) => ({ name: names.person(personId), ...(gm && request.is_confidential ? { can_read: (request.confidential_grant_ids ?? []).includes(personId) } : {}) })),
    comments: jobComments(comments.items, names),
    events: events.filter((event) => event.at >= since),
    waits: [...waits.items.values()].map((wait) => jobWait(wait, names, wait === openWait ? notices : undefined)),
    more: [history, comments, waits, gmHistory, contributions, holds].some((list) => list.more),
    ...(waitingForMe ? { answer_interval_id: request.current_waiting_interval_id! } : {}),
    ...(request.status === 'completed' && request.closed_at === undefined && mine(request.requester_id) ? { confirm_cycle_id: request.completion_cycle_id } : {}),
    ...(gm
      ? {
          gm: {
            ...(gmOnly?.handler_id === undefined ? {} : { handler: names.person(gmOnly.handler_id) }),
            holds: [...holds.items.values()].map((hold) => jobHold(hold as unknown as HoldIntervalDocument, names)),
            ...(gmOnly?.coordinate_at === undefined ? {} : { coordinated_at: gmOnly.coordinate_at }),
            activity_seq: gmOnly?.gm_activity_seq ?? 0,
            can_remind: request.status === 'waiting' && strings(openWait?.recipient_ids).some((personId) => !mine(personId)),
            ...(trello === undefined ? {} : { trello }),
          },
        }
      : {}),
  };
}

export interface JobPageOptions {
  readonly all?: boolean;
  /** Y02: this deployment writes to Trello, so a GM is shown the job's cards. */
  readonly trello?: boolean;
}

export function readJobPage(deps: ApiDeps, idToken: string | undefined, requestId: string, options: JobPageOptions = {}): Promise<JobPageView> {
  return guarded(deps, 'job_page.read', requestId, async () => {
    const { viewer } = await authenticate(deps, idToken);
    requireRequestId(requestId);
    const snapshot = await deps.db.doc(`requests/${requestId}`).get();
    const request = snapshot.exists ? fromStored(snapshot.data() ?? {}) : undefined;
    if (request !== undefined && canReadRequestDetail(viewer, aclFacts(request))) return detailOf(deps, viewer, requestId, request, options);
    const job = await deps.db.doc(`viewer_jobs/${requestId}`).get();
    if (request === undefined || !job.exists) throw notFound();
    const shown = fromStored(job.data() ?? {});
    const document = Object.fromEntries(VIEWER_JOB_FIELDS.filter((field) => shown[field] !== undefined).map((field) => [field, shown[field]])) as unknown as ViewerJobDocument;
    const names = await namesOf(deps, [{ location_id: document.location_id }]);
    return { access: 'summary', job: { ...document, ...(document.location_id === undefined ? {} : { place: names.place(document.location_id) }) } };
  });
}

/**
 * FU-50 (D-A13-2) — how far each GM has read what people outside the team wrote on a job. One small document per
 * GM and job, `gm_seen/{person}/requests/{id}`, only through the API; the board puts “มีอัปเดตใหม่” on a card whose
 * `gm_activity_seq` is past it.
 */
export function markGmSeen(deps: ApiDeps, idToken: string | undefined, requestId: string, seq: number): Promise<{ readonly seen: number }> {
  return guarded(deps, 'gm_seen.mark', requestId, async () => {
    const { viewer } = await authenticate(deps, idToken);
    if (!isGm(viewer)) throw new ApiError(403, 'GM_ONLY');
    requireRequestId(requestId);
    if (!Number.isSafeInteger(seq) || seq < 0) throw new ApiError(400, 'ACTIVITY_SEQ_INVALID');
    const ref = deps.db.doc(`gm_seen/${viewer.personId}/requests/${requestId}`);
    return deps.db.runTransaction(async (transaction) => {
      const [stored, gmDetail] = await Promise.all([transaction.get(ref), transaction.get(deps.db.doc(`gm_request_details/${requestId}`))]);
      if (!gmDetail.exists) throw notFound();
      const before = Number(stored.get('seq') ?? 0);
      // Never more than there is to see.
      const seen = Math.max(before, Math.min(seq, Number(gmDetail.get('gm_activity_seq') ?? 0)));
      if (seen !== before) transaction.set(ref, { seq: seen, at: deps.now() });
      return { seen };
    });
  });
}

/** The caller's own marks, the latest MAX_LIST_LIMIT jobs. */
export function readGmSeen(deps: ApiDeps, idToken: string | undefined): Promise<{ readonly seen: Readonly<Record<string, number>> }> {
  return guarded(deps, 'gm_seen.read', undefined, async () => {
    const { viewer } = await authenticate(deps, idToken);
    if (!isGm(viewer)) throw new ApiError(403, 'GM_ONLY');
    const { docs } = await deps.db.collection(`gm_seen/${viewer.personId}/requests`).orderBy('at', 'desc').limit(MAX_LIST_LIMIT).get();
    return { seen: Object.fromEntries(docs.map((doc) => [doc.id, Number(doc.get('seq') ?? 0)])) };
  });
}

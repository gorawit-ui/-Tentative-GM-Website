// Projections of one `requests/{id}` document (S09: Part 6 §6.4/§6.4.1/§6.11, C6, C11, U1, U3, U4):
//   public  `request_summaries/{id}`     — allowlist, never for a confidential request
//   GM      `gm_request_summaries/{id}`  — board for GM, confidential included, with the stale flag
//   viewer  `viewer_jobs/{id}`           — TP04 (D-TP-35): only jobs whose title a viewer may read
//   detail  `requests/{id}`              — the restricted layer itself, known fields only
// plus the company-wide `internal_board_count` for confidential requests. Pure: the caller passes
// `now`, the work calendar and display names; nothing here reads Firestore.
import { staleState, type CalendarSnapshot, type Instant } from '@gm/time';
import { DEFAULT_PRIORITY, OPEN_STATUSES, type HeldFromStatus, type Priority, type PublicDisclosure, type TopicCode } from '@gm/domain';
import {
  splitRequestRecord,
  type RequesterNotNotifiedDocument,
  type GmRequestDetailDocument,
  type RequestDocument,
  type RequestRecord,
  type WaitingOnDocument,
} from './request-document';
import {
  isAwaitingConfirmation,
  toRequestSummaryDocument,
  watcherCount,
  type RequestSummaryDocument,
} from './request-summary';
import { gmRepairSummary, type GmRepairSummary } from './repair-details';
import { gmSlaSummary, type GmSlaSummary } from './sla';
import { toViewerJobDocument, viewerDisclosureOf, type ViewerJobDocument } from './viewer-jobs';

export interface ProjectionContext {
  readonly now: Instant;
  /** The company work calendar (A) used for the stale clock. */
  readonly workCalendar: CalendarSnapshot;
  /** Display name for a person ID (from `people_picker`); never an email. */
  readonly personLabel: (personId: string) => string | undefined;
  /** D-S09-1: the team label of a person (from `people_picker`), shown instead of their name. */
  readonly personTeamLabel: (personId: string) => string | undefined;
}

export interface GmRequestSummaryDocument extends Partial<GmRepairSummary> {
  readonly request_id: string;
  readonly request_number: string;
  /** U04: the revision a GM acts on from the board (`expected_revision`); GM only. */
  readonly revision: number;
  readonly summary_title: string;
  readonly type: RequestRecord['type'];
  readonly category: RequestRecord['category'];
  /** TP02 (D-TP-10): master topic; absent = none chosen. */
  readonly topic?: TopicCode;
  /** TP02 (D-TP-7): always shown; no stored priority = P4 “7 days”. */
  readonly priority: Priority;
  /** TP04 (D-TP-35): how a viewer may see this job — the API counts `count_only` jobs from this. */
  readonly viewer_disclosure: PublicDisclosure;
  readonly source: RequestRecord['source'];
  readonly origin: RequestRecord['origin'];
  readonly location_id?: string;
  readonly area_id?: string;
  readonly symptom_key?: string;
  readonly status: RequestRecord['status'];
  readonly awaiting_confirmation: boolean;
  /** U04: completing it waits for a requester with an account (F06) — whether, never who. */
  readonly requester_confirms: boolean;
  readonly is_confidential: boolean;
  /** D-TP-71: a missing `assignee_id` cannot be queried; this can. */
  readonly is_assigned: boolean;
  readonly assignee_id?: string;
  readonly assignee_label?: string;
  /** U10: the second GM; never in what a requester or viewer reads (D-TP-59). */
  readonly handler_id?: string;
  readonly handler_label?: string;
  readonly waiting_on_kind?: WaitingOnDocument['kind'];
  readonly waiting_on_label?: string;
  readonly waiting_since?: number;
  readonly waiting_party_responded?: boolean;
  /** TP02 (D-TP-38): while on hold — where it came from and since when. */
  readonly held_from_status?: HeldFromStatus;
  readonly hold_started_at?: number;
  readonly created_at: number;
  readonly last_updated_at: number;
  readonly completed_at?: number;
  readonly closed_at?: number;
  readonly cancelled_at?: number;
  readonly auto_close_due_at?: number;
  readonly watcher_count: number;
  /** U4: only GM see stale; raw > 3 business days since `last_updated_at`, open statuses only. */
  readonly stale: boolean;
  /** When an open request becomes stale (for the scheduler); absent once it is not open. */
  readonly stale_threshold_at?: number;
  /** A06: “ผู้ขอยังไม่ได้รับแจ้ง” — GM board only, never in the public summary or `requests/{id}`. */
  readonly requester_not_notified?: RequesterNotNotifiedDocument;
  /** D-A13-2: GM-only steps for “มีอัปเดตใหม่” (a watcher’s note); absent = none. */
  readonly gm_activity_seq?: number;
  /** M01: how its SLA stands; absent = “ยังไม่กำหนด SLA”. GM board only. */
  readonly sla?: GmSlaSummary;
}

/** D-S10-1: a person shown on the detail page — never an e-mail as the name. */
export interface PersonDisplay {
  readonly person_id: string;
  readonly display_name: string;
}

/** D-S10-1: name pairs written into `requests/{id}` so the detail page needs no extra lookup. */
export const REQUEST_DISPLAY_FIELDS = ['created_by_display', 'requester_display', 'assignee_display', 'related_people_display'] as const;

/** Shown when the directory has no usable name for a person (same neutral word as D-S09-1). */
export const UNKNOWN_PERSON_DISPLAY_NAME = 'พนักงาน';

/** `requests/{id}` as read by people with detail access: known fields plus the display pairs. */
export type RequestDetailDocument = RequestDocument & {
  /** D-S11-1: “เปิดเรื่องโดย [GM]”. */
  readonly created_by_display?: PersonDisplay;
  readonly requester_display?: PersonDisplay;
  readonly assignee_display?: PersonDisplay;
  readonly related_people_display: readonly PersonDisplay[];
};

export interface RequestProjections {
  readonly public: RequestSummaryDocument | null;
  /** TP04: `viewer_jobs/{id}`; `null` = no document (count only, confidential, HR & Payroll). */
  readonly viewer: ViewerJobDocument | null;
  readonly gm: GmRequestSummaryDocument;
  readonly detail: RequestDetailDocument;
  /** `gm_request_details/{id}`: watcher list and confidential note, GM only (D-S09-5). */
  readonly gmDetail: GmRequestDetailDocument;
}

/** `board_counters/public`: company-wide count only, no IDs, titles or per-filter numbers. */
export interface BoardCountersDocument {
  readonly internal_board_count: number;
  readonly as_of: number;
}

const OPEN: readonly RequestRecord['status'][] = OPEN_STATUSES;

/** Copied as they are into the GM summary; private detail (text, photos, people, notes) is left behind. */
const GM_COPIED_FIELDS = [
  'request_number',
  'revision',
  'summary_title',
  'type',
  'category',
  'topic',
  'source',
  'origin',
  'location_id',
  'area_id',
  'symptom_key',
  'status',
  'is_confidential',
  'assignee_id',
  'handler_id',
  'waiting_since',
  'waiting_party_responded',
  'held_from_status',
  'hold_started_at',
  'created_at',
  'last_updated_at',
  'completed_at',
  'closed_at',
  'cancelled_at',
  'auto_close_due_at',
] as const satisfies readonly (keyof RequestRecord & keyof GmRequestSummaryDocument)[];

function pick<K extends keyof RequestRecord>(request: RequestRecord, fields: readonly K[]): Partial<Pick<RequestRecord, K>> {
  return Object.fromEntries(fields.filter((field) => request[field] !== undefined).map((field) => [field, request[field]])) as Partial<
    Pick<RequestRecord, K>
  >;
}

/** The real waited party for GM: a person's display name, the team label, or the external name. */
function waitingOnLabel(waitingOn: WaitingOnDocument, context: ProjectionContext): string | undefined {
  if (waitingOn.kind === 'person') return waitingOn.person_id === undefined ? undefined : context.personLabel(waitingOn.person_id);
  if (waitingOn.kind === 'team') return waitingOn.team_label;
  return waitingOn.name;
}

export function toGmRequestSummaryDocument(
  requestId: string,
  request: RequestRecord,
  context: ProjectionContext,
): GmRequestSummaryDocument {
  const assigneeLabel = request.assignee_id === undefined ? undefined : context.personLabel(request.assignee_id);
  const handlerLabel = request.handler_id === undefined ? undefined : context.personLabel(request.handler_id);
  const waitingOn = request.status === 'waiting' ? request.waiting_on : undefined;
  const waitingLabel = waitingOn === undefined ? undefined : waitingOnLabel(waitingOn, context);
  const open = OPEN.includes(request.status);
  const sla = gmSlaSummary(request);
  const stale = open ? staleState(request.last_updated_at, context.now, context.workCalendar) : undefined;
  return {
    request_id: requestId,
    ...pick(request, GM_COPIED_FIELDS),
    priority: request.priority ?? DEFAULT_PRIORITY,
    viewer_disclosure: viewerDisclosureOf(request),
    awaiting_confirmation: isAwaitingConfirmation(request),
    requester_confirms: request.requester_id !== undefined,
    is_assigned: request.assignee_id !== undefined,
    ...(assigneeLabel === undefined ? {} : { assignee_label: assigneeLabel }),
    ...(handlerLabel === undefined ? {} : { handler_label: handlerLabel }),
    ...(waitingOn === undefined ? {} : { waiting_on_kind: waitingOn.kind }),
    ...(waitingLabel === undefined ? {} : { waiting_on_label: waitingLabel }),
    watcher_count: watcherCount(request),
    stale: stale?.stale ?? false,
    ...(stale === undefined ? {} : { stale_threshold_at: stale.thresholdAt }),
    ...(request.requester_not_notified === undefined ? {} : { requester_not_notified: request.requester_not_notified }),
    // D-A13-2: “มีอัปเดตใหม่” on the GM side (a watcher’s note); never in the public summary.
    ...(request.gm_activity_seq === undefined ? {} : { gm_activity_seq: request.gm_activity_seq }),
    ...(sla === undefined ? {} : { sla }),
    // M05: the kind and whether there are details; the technician stays in gm_request_details.
    ...gmRepairSummary(request.repair_details),
  } as GmRequestSummaryDocument;
}

/**
 * The restricted layer: the request's own known fields (unknown stored keys are dropped) plus the
 * D-S10-1 name pairs, written by the API at save time so the detail page needs no extra lookup.
 */
export function toRequestDetailDocument(request: RequestRecord, context: Pick<ProjectionContext, 'personLabel'>): RequestDetailDocument {
  const display = (personId: string): PersonDisplay => {
    const label = context.personLabel(personId)?.trim();
    // D-S10-1: never an e-mail (or nothing) in place of a name.
    const usable = label !== undefined && label !== '' && !label.includes('@');
    return { person_id: personId, display_name: usable ? label : UNKNOWN_PERSON_DISPLAY_NAME };
  };
  return {
    ...splitRequestRecord(request).request,
    created_by_display: display(request.created_by_id),
    ...(request.requester_id === undefined ? {} : { requester_display: display(request.requester_id) }),
    ...(request.assignee_id === undefined ? {} : { assignee_display: display(request.assignee_id) }),
    related_people_display: request.related_person_ids.map(display),
  };
}

/** All three projections of one request, written together in the command transaction (A01/A03). */
export function buildRequestProjections(requestId: string, request: RequestRecord, context: ProjectionContext): RequestProjections {
  return {
    public: toRequestSummaryDocument(requestId, request, context),
    viewer: toViewerJobDocument(requestId, request),
    gm: toGmRequestSummaryDocument(requestId, request, context),
    detail: toRequestDetailDocument(request, context),
    gmDetail: splitRequestRecord(request).gmDetail,
  };
}

/**
 * “งานภายใน X รายการ” (D-S09-4): confidential requests still open — queued, in progress, waiting or
 * completed awaiting confirmation — company-wide, no detail. Closed or cancelled ones are not counted,
 * so the number only changes when a request is written, never just because time passes.
 */
export function toBoardCountersDocument(requests: Iterable<RequestRecord>, now: Instant): BoardCountersDocument {
  let count = 0;
  for (const request of requests) {
    if (!request.is_confidential) continue;
    const open = OPEN.includes(request.status) || isAwaitingConfirmation(request);
    if (open) count += 1;
  }
  return { internal_board_count: count, as_of: now };
}

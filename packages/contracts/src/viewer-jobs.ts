// TP04 — the viewer projection `viewer_jobs/{id}` (D-TP-35, D-TP-44). The only per-job data anyone
// outside the GM team reads. A document exists only when `publicDisclosure` says `title`; `count_only`
// jobs reach a viewer as a number from the API (GET /api/viewer/counts) and `excluded` jobs
// (confidential, #HR & Payroll) not at all. An allowlist like the public summary: no person IDs, no
// description, no waited party, no watchers, no stale flag.
import { DEFAULT_PRIORITY, publicDisclosure, type GmCategory, type Priority, type PublicDisclosure, type RequestStatus, type TopicCode } from '@gm/domain';
import type { RequestRecord } from './request-document';
import type { ProjectionContext } from './projections';

export interface ViewerJobDocument {
  readonly request_id: string;
  readonly request_number: string;
  readonly summary_title: string;
  readonly category: GmCategory;
  readonly topic?: TopicCode;
  /** No stored priority = P4 “7 days” (D-TP-7). */
  readonly priority: Priority;
  readonly location_id?: string;
  readonly status: RequestStatus;
  readonly is_assigned: boolean;
  /** Display name of the PIC (never an ID or email). */
  readonly assignee_label?: string;
  readonly created_at: number;
  readonly last_updated_at: number;
  readonly completed_at?: number;
  readonly closed_at?: number;
  readonly cancelled_at?: number;
}

export const VIEWER_JOB_FIELDS = [
  'request_id',
  'request_number',
  'summary_title',
  'category',
  'topic',
  'priority',
  'location_id',
  'status',
  'is_assigned',
  'assignee_label',
  'created_at',
  'last_updated_at',
  'completed_at',
  'closed_at',
  'cancelled_at',
] as const satisfies readonly (keyof ViewerJobDocument)[];

const COPIED = [
  'request_number',
  'summary_title',
  'category',
  'topic',
  'location_id',
  'status',
  'created_at',
  'last_updated_at',
  'completed_at',
  'closed_at',
  'cancelled_at',
] as const satisfies readonly (keyof RequestRecord & keyof ViewerJobDocument)[];

/** D-TP-35 for one stored request (stable topic/category keys, never display names). */
export function viewerDisclosureOf(request: RequestRecord): PublicDisclosure {
  return publicDisclosure({
    category: request.category,
    ...(request.topic === undefined ? {} : { topic: request.topic }),
    isConfidential: request.is_confidential,
  });
}

/** The viewer document of a request, or `null` unless its title may be shown (deny by default). */
export function toViewerJobDocument(
  requestId: string,
  request: RequestRecord,
  context: Pick<ProjectionContext, 'personLabel'>,
): ViewerJobDocument | null {
  if (viewerDisclosureOf(request) !== 'title') return null;
  const copied = Object.fromEntries(COPIED.filter((field) => request[field] !== undefined).map((field) => [field, request[field]]));
  const assigneeLabel = request.assignee_id === undefined ? undefined : context.personLabel(request.assignee_id);
  const usableLabel = assigneeLabel !== undefined && assigneeLabel.trim() !== '' && !assigneeLabel.includes('@') ? assigneeLabel.trim() : undefined;
  return {
    request_id: requestId,
    ...copied,
    priority: request.priority ?? DEFAULT_PRIORITY,
    is_assigned: request.assignee_id !== undefined,
    ...(usableLabel === undefined ? {} : { assignee_label: usableLabel }),
  } as ViewerJobDocument;
}

// M03, U07 — one `viewer_jobs` document as the public pages show it. Read field by field: a field that is not
// named here never reaches a page.
import type { GmCategory, RequestStatus, TopicCode } from '@gm/domain';
import type { Instant } from '@gm/time';

export interface ViewerJob {
  readonly requestId: string;
  readonly number: string;
  readonly title: string;
  readonly category: GmCategory;
  readonly topic?: TopicCode | undefined;
  readonly locationId?: string | undefined;
  readonly status: RequestStatus;
  readonly createdAt: Instant;
  readonly updatedAt: Instant;
  readonly completedAt?: Instant | undefined;
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);
const instant = (value: unknown): Instant | undefined => (typeof value === 'number' ? value : (value as { readonly toMillis?: () => number } | null | undefined)?.toMillis?.());

export function viewerJobOf(requestId: string, data: Readonly<Record<string, unknown>>): ViewerJob {
  const createdAt = instant(data.created_at) ?? 0;
  return {
    requestId,
    number: text(data.request_number) ?? requestId,
    title: text(data.summary_title) ?? '',
    category: data.category as GmCategory,
    topic: text(data.topic) as TopicCode | undefined,
    locationId: text(data.location_id),
    status: data.status as RequestStatus,
    createdAt,
    updatedAt: instant(data.last_updated_at) ?? createdAt,
    completedAt: instant(data.completed_at),
  };
}

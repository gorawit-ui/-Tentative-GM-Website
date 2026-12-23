// M03 — one `viewer_jobs` document as the public page shows it. Read field by field: the PIC's name is in the
// document (D-TP-44) but not on this page (design v3 C3).
import type { Instant } from '@gm/time';

export interface ViewerJob {
  readonly requestId: string;
  readonly number: string;
  readonly title: string;
  readonly topic?: string | undefined;
  readonly locationId?: string | undefined;
  readonly status: string;
  readonly createdAt: Instant;
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

export function viewerJobOf(requestId: string, data: Readonly<Record<string, unknown>>): ViewerJob {
  const created = data.created_at as { readonly toMillis?: () => number } | number | undefined;
  return {
    requestId,
    number: text(data.request_number) ?? requestId,
    title: text(data.summary_title) ?? '',
    topic: text(data.topic),
    locationId: text(data.location_id),
    status: String(data.status),
    createdAt: typeof created === 'number' ? created : (created?.toMillis?.() ?? 0),
  };
}

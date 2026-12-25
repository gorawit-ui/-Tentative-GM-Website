// FU-88 (7) — the attachment bucket is optional at start: photos belong to the repair intake, which is off
// in the GM phase (D-TP-18). Without a bucket the API runs and only the attachment endpoints refuse.
import type { ApiDeps, AttachmentStorage } from './deps';
import { ApiError } from './errors';

/** Google Cloud Storage bucket names: 3–222 of a–z 0–9 . _ -, starting and ending with a letter or digit. */
const BUCKET_NAME = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/;

/** `GM_ATTACHMENT_BUCKET`: unset or blank → no bucket; anything that is not a bucket name stops the start. */
export function attachmentBucketName(value: string | undefined): string | undefined {
  const name = value?.trim() ?? '';
  if (name === '') return undefined;
  if (!BUCKET_NAME.test(name)) throw new Error('GM_ATTACHMENT_BUCKET must be a bucket name only (no gs://, no folder), or not set');
  return name;
}

/** Called after the caller's access is checked and before anything is written. */
export function requireAttachmentStorage(deps: Pick<ApiDeps, 'attachments'>): AttachmentStorage {
  if (deps.attachments === undefined) throw new ApiError(503, 'ATTACHMENTS_NOT_CONFIGURED');
  return deps.attachments;
}

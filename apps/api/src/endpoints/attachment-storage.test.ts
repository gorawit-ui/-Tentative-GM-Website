// FU-88(7) — gm-api starts without a bucket (the repair intake and photos are off in the GM phase, D-TP-18);
// only the attachment endpoints refuse, with a code that says why.
import { describe, expect, it } from 'vitest';
import { attachmentBucketName, requireAttachmentStorage } from './attachment-storage';
import type { AttachmentStorage } from './deps';
import { ApiError } from './errors';

describe('GM_ATTACHMENT_BUCKET', () => {
  it.each([undefined, '', '  '])('%j → no bucket: attachments are off', (value) => {
    expect(attachmentBucketName(value)).toBeUndefined();
  });

  it.each(['tdfb-gm-dev-attachments', 'demo-gm-e2e.appspot.com', ' demo-gm-local.appspot.com '])('%j is a bucket name', (value) => {
    expect(attachmentBucketName(value)).toBe(value.trim());
  });

  it.each(['gs://tdfb-gm-dev-attachments', 'bucket/folder', 'https://storage.googleapis.com/x', 'Has Space', 'a'])('refuses %j at start: a typo never becomes “off”', (value) => {
    expect(() => attachmentBucketName(value)).toThrow(/GM_ATTACHMENT_BUCKET/);
  });
});

describe('requireAttachmentStorage', () => {
  it('gives the storage when there is one', () => {
    const storage = { bucket: {}, signer: {} } as unknown as AttachmentStorage;
    expect(requireAttachmentStorage({ attachments: storage })).toBe(storage);
  });

  it('503 ATTACHMENTS_NOT_CONFIGURED when there is none', () => {
    try {
      requireAttachmentStorage({});
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 503, code: 'ATTACHMENTS_NOT_CONFIGURED' });
    }
  });
});

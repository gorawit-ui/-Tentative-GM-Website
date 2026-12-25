// U06 (FU-02, D-TP-62) — a comment on a job, through the same write pipeline as every other change
// (request-change.ts). Whoever may read the job may write on it; anyone else is told it does not exist. The
// revision stays: nobody's open sheet or running job loses to a comment. The unread clock does move (the
// requester and related people see “มีอัปเดตใหม่”), so `comments/c{step}` is one document per comment; what
// someone outside the GM team wrote also moves the GM team's own clock (D-A13-2). No message is sent.
import type { AddCommentPayload } from '@gm/contracts';
import { canReadRequestDetail, commentOn, isGm, type Actor } from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected, REQUESTS_COLLECTION } from './execute-command';
import { loadRequest, persistChange, type LifecycleDirectories, type Persisted, type RecordTransaction } from './request-change';

export async function runAddComment(
  transaction: RecordTransaction,
  payload: AddCommentPayload,
  context: { readonly actor: Actor; readonly now: Instant } & LifecycleDirectories,
): Promise<Persisted> {
  const { actor, now } = context;
  const loaded = await loadRequest(transaction, payload.request_id);
  const record = loaded?.record;
  const viewer = { personId: actor.personId, role: actor.role, enabled: true, corporate: true };
  if (
    loaded === undefined ||
    record === undefined ||
    !canReadRequestDetail(viewer, { requesterId: record.requester_id, relatedPersonIds: record.related_person_ids, isConfidential: record.is_confidential, confidentialGrantIds: record.confidential_grant_ids })
  ) {
    throw new CommandRejected('REQUEST_NOT_FOUND', 'No such request');
  }
  const comment = commentOn({ status: record.status, lastUpdatedAt: record.last_updated_at }, { actor, now, text: payload.text });
  const step = (record.activity_seq ?? 0) + 1;
  const routing = await context.routingDirectory.load(transaction);
  return persistChange(
    transaction,
    loaded,
    {
      next: {
        ...record,
        last_updated_at: comment.lastUpdatedAt,
        activity_seq: step,
        last_activity_at: now,
        ...(comment.tellsGm ? { gm_activity_seq: (record.gm_activity_seq ?? 0) + 1 } : {}),
      },
      commented: true,
      notices: [],
      extraWrites: [{ path: `${REQUESTS_COLLECTION}/${loaded.requestId}/comments/c${String(step).padStart(6, '0')}`, data: { at: now, actor_id: actor.personId, from_gm: isGm(actor), text: comment.text } }],
    },
    { actorId: actor.personId, now, routing, peopleDirectory: context.peopleDirectory },
  );
}

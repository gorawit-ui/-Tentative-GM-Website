// A01 — outbox entries written in the create transaction (Part 6 §6.6/§6.10: key event + recipient +
// channel; states pending → processing → provider_accepted / failed / delivery_unknown / suppressed).
// Nothing is sent here. D-A01-3: one entry per recipient with `channel: auto`; the worker (A02)
// chooses the channel when it sends (Slack DM when mapped, else company e-mail, A1.2) and writes the
// channel it used and the result back on the entry. The actor is never a recipient (D-S08-2). The
// document ID is a hash, so no e-mail appears in IDs or paths.
import { createHash } from 'node:crypto';
import type { Instant } from '@gm/time';

export type OutboxChannel = 'auto';
/** A04: `waiting_party` — the person or team contact a request waits on (F05 §9.1); D-A04-3: `related` — a person just added as related. */
export type OutboxAudience = 'gm' | 'requester' | 'watcher' | 'waiting_party' | 'related';

export interface OutboxEntry {
  readonly id: string;
  readonly data: {
    readonly event_id: string;
    readonly event_kind: 'request_created' | LifecycleNoticeKind | GmLifecycleNoticeKind | WaitingNoticeKind | 'related_added';
    readonly request_id: string;
    /** D-A01-4: the number the recipient sees (also for confidential requests). */
    readonly request_number: string;
    readonly recipient_id: string;
    /** `gm`: the routing notice; `requester`: a GM opened the request on their behalf (D-A01-4). */
    readonly audience: OutboxAudience;
    readonly channel: OutboxChannel;
    /** Confidential requests get the number + neutral text + link only (Part 6 §6.10). */
    readonly confidential: boolean;
    readonly state: 'pending';
    readonly attempts: number;
    readonly next_attempt_at: Instant;
    readonly created_at: Instant;
    readonly auto_close_due_at?: Instant;
    /** A06: the request revision of the event (D-A03-7 compares status notices by it). */
    readonly revision: number;
    /** A06: the request's unread step of the event (the requester badge compares by it). */
    readonly activity_seq: number;
    /** A04: a message to the waited party is bound to its interval (Part 6 §6.6), rechecked at send time. */
    readonly waiting_interval_id?: number;
    /** A07: `unassigned` — the all-GM notice of a request routing left unassigned (A3, UI-15 “ยังไม่มอบหมาย”). */
    readonly notice_variant?: 'unassigned';
    /** D-A07-1: who acted, for notices that name them (GM who asked / reminded / took over / added, who answered). */
    readonly actor_id?: string;
  };
}

export function outboxId(eventId: string, recipientId: string, channel: OutboxChannel): string {
  return createHash('sha256').update(`${eventId}\u0000${recipientId}\u0000${channel}`, 'utf8').digest('hex').slice(0, 40);
}

export function newRequestOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly actorId: string;
  /** Who routing tells: the assignee, or every available GM (A01). */
  readonly gmRecipientIds: readonly string[];
  /** D-A01-4: the requester's person ID when they have an account (none for a text name or a GM task). */
  readonly requesterId?: string;
  readonly isConfidential: boolean;
  /** A07: routing told every GM because no one was assigned (A3); the GM entries say so. */
  readonly noticeVariant?: 'unassigned';
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:created`;
  // One entry per recipient per event (D-A01-3); the actor is never told (D-S08-2).
  const audiences = new Map<string, OutboxAudience>();
  for (const personId of input.gmRecipientIds) audiences.set(personId, 'gm');
  // D-A01-4: a requester with an account who did not create the request themself (a GM opened it on
  // their behalf) is told, with the request number. A requester who is also a GM recipient gets one
  // entry, the GM one.
  if (input.requesterId !== undefined && !audiences.has(input.requesterId)) audiences.set(input.requesterId, 'requester');
  audiences.delete(input.actorId);
  return [...audiences].map(([recipientId, audience]) => ({
    id: outboxId(eventId, recipientId, 'auto'),
    data: {
      event_id: eventId,
      event_kind: 'request_created',
      request_id: input.requestId,
      request_number: input.requestNumber,
      recipient_id: recipientId,
      audience,
      channel: 'auto',
      confidential: input.isConfidential,
      state: 'pending',
      attempts: 0,
      next_attempt_at: input.now,
      created_at: input.now,
      // A new request is revision 1 and unread step 1.
      revision: 1,
      activity_seq: 1,
      ...(audience === 'gm' && input.noticeVariant !== undefined ? { notice_variant: input.noticeVariant } : {}),
    },
  }));
}

/**
 * A03: status-change notices; `closed` (requester confirmed / auto-close) does not change the status.
 * A04: entering waiting tells who the request waits on; D-A04-2: resuming work sends no message
 * (the update dot only — nothing to do, and the completion notice follows).
 */
export type LifecycleNoticeKind =
  | 'request_accepted'
  | 'request_completed'
  | 'request_not_resolved'
  | 'request_cancelled'
  | 'request_reopened'
  | 'request_waiting';
/** A04: the waited party is asked / reminded (F05 §9.1, §9.4); the GM hears the party answered (A2.1). */
export type WaitingNoticeKind = 'waiting_requested' | 'waiting_reminder' | 'waiting_party_responded';
/** A04: messages to the waited party — sent only while their interval is current and they have access (F05 §9.3). */
export const WAITING_PARTY_NOTICE_KINDS: ReadonlySet<string> = new Set<string>(['waiting_requested', 'waiting_reminder']);
/** D-A03-2 / D-A03-4: what a GM hears about a status change made by someone else. */
export type GmLifecycleNoticeKind =
  | 'request_not_resolved'
  | 'request_taken_over'
  | 'request_unassigned'
  | 'request_assigned'
  | 'request_reassigned'
  /** U10 (D-TP-59), to the second person: yours to do / not any more. */
  | 'request_delegated'
  | 'request_delegation_ended'
  /** U10, to the main owner: another GM does it / the acting GM does it / they have it alone again. */
  | 'request_delegated_on'
  | 'request_joined'
  | 'request_returned'
  /** U10: the main owner's account was switched off; the second person is the main owner now. */
  | 'request_inherited'
  /** U10: the other of the two people finished or cancelled it. */
  | 'request_completed'
  | 'request_cancelled';

/** D-A03-7: status notices — an older one to the same person on the same request is superseded by a newer one. */
export const STATUS_NOTICE_KINDS: ReadonlySet<string> = new Set<string>([
  'request_accepted',
  'request_completed',
  'request_not_resolved',
  'request_cancelled',
  'request_reopened',
  'request_taken_over',
  // D-TP-50: “given to you” is out of date once the request is given to someone else.
  'request_assigned',
  'request_reassigned',
  // U10: the same for “do this” and “no longer yours”.
  'request_delegated',
  'request_delegation_ended',
  'request_delegated_on',
  'request_joined',
  'request_returned',
  'request_inherited',
  'request_waiting',
]);

/**
 * A03 — who hears about a status change: the requester with an account (PRD §6.9 “requester ได้แจ้ง
 * เมื่อสถานะเปลี่ยน”, US-08) and the watchers of a general request (U1: summary only, never of a
 * confidential one), plus (A06) the GM a change lands on: the assignee when the requester says “not
 * resolved” (D-A03-2), the previous assignee on a take-over (D-A03-4) and (U10) the other of two people. One entry per person per
 * event, never the actor (D-S08-2). The event is the revision the command produced, so a retried
 * command (same revision) cannot add a second notice.
 */
export function lifecycleOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly revision: number;
  readonly eventKind: LifecycleNoticeKind;
  readonly actorId: string;
  readonly requesterId?: string;
  readonly watcherIds: readonly string[];
  readonly isConfidential: boolean;
  /** `request_completed` awaiting confirmation: the real auto-close time for the message (UI-15). */
  readonly autoCloseDueAt?: Instant;
  /** A06: the request's unread step of this event. */
  readonly activitySeq: number;
  /** D-A03-2: the assignee on “not resolved”; D-A03-4: the previous assignee on a take-over. */
  readonly gmRecipients?: readonly { readonly personId: string; readonly eventKind: GmLifecycleNoticeKind }[];
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:r${input.revision}`;
  const recipients = new Map<string, { readonly audience: OutboxAudience; readonly eventKind: LifecycleNoticeKind | GmLifecycleNoticeKind }>();
  if (input.requesterId !== undefined) recipients.set(input.requesterId, { audience: 'requester', eventKind: input.eventKind });
  if (!input.isConfidential) {
    for (const watcherId of input.watcherIds) if (!recipients.has(watcherId)) recipients.set(watcherId, { audience: 'watcher', eventKind: input.eventKind });
  }
  for (const gm of input.gmRecipients ?? []) if (!recipients.has(gm.personId)) recipients.set(gm.personId, { audience: 'gm', eventKind: gm.eventKind });
  recipients.delete(input.actorId);
  return [...recipients].map(([recipientId, { audience, eventKind }]) => ({
    id: outboxId(eventId, recipientId, 'auto'),
    data: {
      event_id: eventId,
      event_kind: eventKind,
      request_id: input.requestId,
      request_number: input.requestNumber,
      recipient_id: recipientId,
      audience,
      channel: 'auto',
      confidential: input.isConfidential,
      state: 'pending',
      attempts: 0,
      next_attempt_at: input.now,
      created_at: input.now,
      ...(input.autoCloseDueAt === undefined ? {} : { auto_close_due_at: input.autoCloseDueAt }),
      revision: input.revision,
      activity_seq: input.activitySeq,
      // D-A07-1: a GM learns which GM did it (not the requester's “not resolved”).
      ...(audience === 'gm' && eventKind !== 'request_not_resolved' ? { actor_id: input.actorId } : {}),
    },
  }));
}

/**
 * D-A10-2: the Admin switched off the assignee; every available GM (D-S07-3, GMs by role D-A10-1) hears
 * that the request waits for someone to take it (“ยังไม่มอบหมาย”). One entry per GM per event.
 */
export function unassignedOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly revision: number;
  readonly activitySeq: number;
  readonly gmRecipientIds: readonly string[];
  readonly isConfidential: boolean;
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:r${input.revision}`;
  return [...new Set(input.gmRecipientIds)].map((recipientId) =>
    entry(eventId, recipientId, {
      event_kind: 'request_unassigned',
      request_id: input.requestId,
      request_number: input.requestNumber,
      audience: 'gm',
      confidential: input.isConfidential,
      next_attempt_at: input.now,
      created_at: input.now,
      revision: input.revision,
      activity_seq: input.activitySeq,
      notice_variant: 'unassigned',
    }),
  );
}

/**
 * D-TP-50 (FU-04) — a GM made a GM responsible: the new one hears “given to you”; the one who had it hears
 * who took it (`request_taken_over`, D-A03-4) or that it went to another GM. Never the actor (D-S08-2).
 */
export function assignedOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly revision: number;
  readonly activitySeq: number;
  readonly actorId: string;
  readonly assigneeId: string;
  readonly previousAssigneeId?: string | undefined;
  readonly isConfidential: boolean;
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const { actorId, assigneeId, previousAssigneeId } = input;
  const told: [string, GmLifecycleNoticeKind][] = [[assigneeId, 'request_assigned']];
  if (previousAssigneeId !== undefined) told.push([previousAssigneeId, assigneeId === actorId ? 'request_taken_over' : 'request_reassigned']);
  return gmOutbox(input, told);
}

/**
 * U10 (D-TP-59) — “จ่ายงาน”: the second person hears it is theirs to do, the main owner that someone else does
 * it (or does no longer), and the one who had it before that it is not theirs any more.
 */
export function delegatedOutbox(input: Omit<Parameters<typeof assignedOutbox>[0], 'previousAssigneeId'> & { readonly handlerId?: string | undefined; readonly previousHandlerId?: string | undefined }): readonly OutboxEntry[] {
  const told: [string, GmLifecycleNoticeKind][] = [];
  if (input.handlerId !== undefined) told.push([input.handlerId, 'request_delegated']);
  if (input.previousHandlerId !== undefined) told.push([input.previousHandlerId, 'request_delegation_ended']);
  told.push([input.assigneeId, input.handlerId === undefined ? 'request_returned' : input.handlerId === input.actorId ? 'request_joined' : 'request_delegated_on']);
  return gmOutbox(input, told);
}

/** U05 (D-TP-61): a new GM task given to other GMs: each hears once what it is to them. */
export function givenOutbox(input: Omit<Parameters<typeof assignedOutbox>[0], 'assigneeId' | 'previousAssigneeId'> & { readonly assigneeId?: string | undefined; readonly handlerId?: string | undefined }): readonly OutboxEntry[] {
  const { assigneeId, handlerId, ...facts } = input;
  return gmOutbox(facts, [
    ...(assigneeId === undefined ? [] : [[assigneeId, 'request_assigned'] as const]),
    ...(handlerId === undefined ? [] : [[handlerId, 'request_delegated'] as const]),
  ]);
}

/** U10: the main owner's account was switched off and the second person has the request now. */
export function inheritedOutbox(input: Omit<Parameters<typeof assignedOutbox>[0], 'actorId' | 'previousAssigneeId'>): readonly OutboxEntry[] {
  return gmOutbox({ ...input, actorId: 'system' }, [[input.assigneeId, 'request_inherited']]);
}

/** One entry per GM of `told`, never the actor (D-S08-2), who the message names. */
function gmOutbox(input: Omit<Parameters<typeof assignedOutbox>[0], 'assigneeId' | 'previousAssigneeId'>, told: readonly (readonly [string, GmLifecycleNoticeKind])[]): readonly OutboxEntry[] {
  return told
    .filter(([recipientId]) => recipientId !== input.actorId)
    .map(([recipientId, eventKind]) =>
      entry(`${input.requestId}:r${input.revision}`, recipientId, {
        event_kind: eventKind,
        request_id: input.requestId,
        request_number: input.requestNumber,
        audience: 'gm',
        confidential: input.isConfidential,
        next_attempt_at: input.now,
        created_at: input.now,
        revision: input.revision,
        activity_seq: input.activitySeq,
        actor_id: input.actorId,
      }),
    );
}

function entry(
  eventId: string,
  recipientId: string,
  fields: Omit<OutboxEntry['data'], 'event_id' | 'recipient_id' | 'channel' | 'state' | 'attempts'>,
): OutboxEntry {
  return {
    id: outboxId(eventId, recipientId, 'auto'),
    data: { event_id: eventId, recipient_id: recipientId, channel: 'auto', state: 'pending', attempts: 0, ...fields },
  };
}

/**
 * A04 — the message to the waited party (F05 §9.1): the first notice of an interval
 * (`waiting_requested`, event = request + interval) or a reminder (`waiting_reminder`, event = request +
 * business-date bucket, Part 6 §6.6 “resend key ต่องานต่อ business-date bucket”), so a retried command
 * cannot add a second one. A reminder deferred from a closed day is due at `sendAt` (D-S06-2). The
 * requester waited on keeps the `requester` audience (their badge, A1.2); never the actor (D-S08-2).
 */
export function waitingPartyOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly eventKind: 'waiting_requested' | 'waiting_reminder';
  /** `w{interval}` for the first notice, `remind-{YYYY-MM-DD}` for a reminder. */
  readonly eventKey: string;
  readonly intervalId: number;
  readonly recipientIds: readonly string[];
  readonly actorId: string;
  readonly requesterId?: string;
  readonly isConfidential: boolean;
  readonly revision: number;
  readonly activitySeq: number;
  readonly now: Instant;
  readonly sendAt?: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:${input.eventKey}`;
  return [...new Set(input.recipientIds)]
    .filter((recipientId) => recipientId !== input.actorId)
    .map((recipientId) =>
      entry(eventId, recipientId, {
        event_kind: input.eventKind,
        request_id: input.requestId,
        request_number: input.requestNumber,
        audience: recipientId === input.requesterId ? 'requester' : 'waiting_party',
        confidential: input.isConfidential,
        next_attempt_at: input.sendAt ?? input.now,
        created_at: input.now,
        revision: input.revision,
        activity_seq: input.activitySeq,
        waiting_interval_id: input.intervalId,
        // D-A07-1: the message names the GM who asked / reminded.
        actor_id: input.actorId,
      }),
    );
}

/** A04 / A2.1: “ฝ่ายที่รอตอบกลับแล้ว” to the assigned GM (or the GM team when unassigned), never the person who answered. */
export function respondedOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly revision: number;
  readonly activitySeq: number;
  readonly intervalId: number;
  readonly gmRecipientIds: readonly string[];
  readonly actorId: string;
  readonly isConfidential: boolean;
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:r${input.revision}`;
  return [...new Set(input.gmRecipientIds)]
    .filter((recipientId) => recipientId !== input.actorId)
    .map((recipientId) =>
      entry(eventId, recipientId, {
        event_kind: 'waiting_party_responded',
        request_id: input.requestId,
        request_number: input.requestNumber,
        audience: 'gm',
        confidential: input.isConfidential,
        next_attempt_at: input.now,
        created_at: input.now,
        revision: input.revision,
        activity_seq: input.activitySeq,
        waiting_interval_id: input.intervalId,
        // D-A07-1: the GM hears who answered.
        actor_id: input.actorId,
      }),
    );
}

/**
 * D-A04-3: one DM to each person just added as related (people who do not know they were added never
 * open “เกี่ยวข้องกับฉัน”); never on removal, never the actor. Someone made related by being waited on
 * gets the waiting DM instead (the caller does not call this for them).
 */
export function relatedAddedOutbox(input: {
  readonly requestId: string;
  readonly requestNumber: string;
  readonly revision: number;
  readonly activitySeq: number;
  readonly personIds: readonly string[];
  readonly actorId: string;
  readonly isConfidential: boolean;
  readonly now: Instant;
}): readonly OutboxEntry[] {
  const eventId = `${input.requestId}:r${input.revision}`;
  return [...new Set(input.personIds)]
    .filter((recipientId) => recipientId !== input.actorId)
    .map((recipientId) =>
      entry(eventId, recipientId, {
        event_kind: 'related_added',
        request_id: input.requestId,
        request_number: input.requestNumber,
        audience: 'related',
        confidential: input.isConfidential,
        next_attempt_at: input.now,
        created_at: input.now,
        revision: input.revision,
        activity_seq: input.activitySeq,
        // D-A07-1: the message names the GM who added.
        actor_id: input.actorId,
      }),
    );
}

/** D-A06-6: server-only `outbox_heads/{request_id}` — latest status-notice revision per recipient. */
export const OUTBOX_HEADS_COLLECTION = 'outbox_heads';

/** The recipient's key in the head record: a hash of the person ID, so no e-mail is a field name. */
export function outboxHeadKey(recipientId: string): string {
  return createHash('sha256').update(recipientId, 'utf8').digest('hex').slice(0, 40);
}

const revisionsOf = (head: Readonly<Record<string, unknown>> | undefined): Readonly<Record<string, unknown>> => {
  const revisions = head?.status_revision_by_recipient;
  return revisions !== null && typeof revisions === 'object' && !Array.isArray(revisions) ? (revisions as Readonly<Record<string, unknown>>) : {};
};

/** The revision of the latest status notice to this person on this request (0 = none recorded). */
export function latestStatusRevision(head: Readonly<Record<string, unknown>> | undefined, recipientId: string): number {
  const revision = revisionsOf(head)[outboxHeadKey(recipientId)];
  return Number.isSafeInteger(revision) ? (revision as number) : 0;
}

/**
 * D-A06-6: the head record after the entries of one transaction, written in that same transaction;
 * undefined when none of them is a status notice (nothing to record, no write).
 */
export function outboxHeadAfter(
  requestId: string,
  previous: Readonly<Record<string, unknown>> | undefined,
  entries: readonly OutboxEntry[],
): { readonly request_id: string; readonly status_revision_by_recipient: Readonly<Record<string, number>> } | undefined {
  const status = entries.filter((entry) => STATUS_NOTICE_KINDS.has(entry.data.event_kind));
  if (status.length === 0) return undefined;
  const revisions: Record<string, number> = {};
  for (const [key, revision] of Object.entries(revisionsOf(previous))) if (Number.isSafeInteger(revision)) revisions[key] = revision as number;
  for (const entry of status) {
    const key = outboxHeadKey(entry.data.recipient_id);
    revisions[key] = Math.max(revisions[key] ?? 0, entry.data.revision);
  }
  return { request_id: requestId, status_revision_by_recipient: revisions };
}

// U03 — one `gm_request_summaries` document as a card of the GM board, and the short lines the card says
// about it. Decisions use the raw times (@gm/time); the text is rounded down by the shared formatter (F4).
// Stored instants are Timestamps; the domain works in epoch milliseconds.
import { DEFAULT_PRIORITY, PRIORITIES, awaitsRepairDetails, isStaleNow, slaDisplayNow, type BoardCard, type GmCategory, type Priority, type RequestStatus, type SlaDisplay, type SlaStanding, type TopicCode } from '@gm/domain';
import { STALE_AFTER_MS, businessDuration, formatBusinessDuration, formatThaiDateTime, type CalendarSnapshot, type Instant } from '@gm/time';
import type { IconName } from '../components/Icon';

export interface GmCard extends BoardCard {
  /** What a command acts on (`expected_revision`); a summary written before U04 has none, so no commands. */
  readonly revision?: number | undefined;
  /** Completing it waits for a requester with an account; unknown on a summary written before U04. */
  readonly requesterConfirms?: boolean | undefined;
  readonly waitingOnLabel?: string | undefined;
  readonly waitingSince?: Instant | undefined;
  readonly partyResponded: boolean;
  readonly holdStartedAt?: Instant | undefined;
  readonly awaitingConfirmation: boolean;
  readonly autoCloseDueAt?: Instant | undefined;
  readonly requesterNotNotified: boolean;
  /** M05: someone wrote the details of the repair (never who the technician is). */
  readonly hasRepairDetails: boolean;
  /** “แอร์”, or what the GM typed. */
  readonly repairType?: string | undefined;
  /** U06 / FU-50: steps written by people outside the GM team; a GM who opened fewer has something new to read. */
  readonly gmActivitySeq: number;
  /** M01; absent = “ยังไม่กำหนด SLA”. */
  readonly sla?: Pick<SlaStanding, 'clock' | 'nearAt' | 'dueAt' | 'overdueAt' | 'breachedAt'> | undefined;
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

function instant(value: unknown): Instant | undefined {
  if (typeof value === 'number') return value;
  const stored = value as { readonly toMillis?: () => number } | null | undefined;
  return typeof stored?.toMillis === 'function' ? stored.toMillis() : undefined;
}

function slaOf(value: unknown): GmCard['sla'] {
  const stored = value as Readonly<Record<string, unknown>> | null | undefined;
  const clock = (['running', 'paused', 'stopped'] as const).find((known) => known === stored?.clock);
  if (stored === null || stored === undefined || clock === undefined) return undefined;
  const times = { nearAt: instant(stored.near_at), dueAt: instant(stored.due_at), overdueAt: instant(stored.overdue_at), breachedAt: instant(stored.sla_breached_at) };
  return { clock, ...(Object.fromEntries(Object.entries(times).filter(([, at]) => at !== undefined)) as Partial<Record<keyof typeof times, Instant>>) };
}

/** The badge now: a running SLA turns near and over by itself; a finished job only says it was late. */
export function cardSla(card: GmCard, now: Instant): SlaDisplay {
  const shown = slaDisplayNow(card.sla, now);
  return shown === 'ok' && card.sla?.clock === 'stopped' ? 'unset' : shown;
}

/** Beside the badge (M03): when it is or was due. The time itself, not “N days left”: open days are the job's own calendar. */
export function slaDetail(card: GmCard, now: Instant): string | undefined {
  const { sla } = card;
  if (sla === undefined) return undefined;
  if (cardSla(card, now) === 'over') {
    const since = sla.breachedAt ?? sla.overdueAt;
    return since === undefined ? undefined : `เกินตั้งแต่ ${formatThaiDateTime(since)}`;
  }
  if (sla.clock === 'stopped') return card.status === 'cancelled' ? undefined : 'ทำทันกำหนด';
  return sla.clock === 'running' && sla.dueAt !== undefined ? `ครบ ${formatThaiDateTime(sla.dueAt)}` : undefined;
}

/** How long the job has existed; waits and holds count too (Pivot §4). It stops when the job ends. */
export function jobAge(card: GmCard, now: Instant, calendar: CalendarSnapshot | undefined): string | undefined {
  return calendar === undefined ? undefined : formatBusinessDuration(elapsed(card.createdAt, card.completedAt ?? card.cancelledAt ?? now, calendar), 'waiting');
}

export function gmCardOf(requestId: string, data: Readonly<Record<string, unknown>>): GmCard {
  const createdAt = instant(data.created_at) ?? 0;
  return {
    requestId,
    number: text(data.request_number) ?? requestId,
    title: text(data.summary_title) ?? '',
    revision: Number.isSafeInteger(data.revision) ? (data.revision as number) : undefined,
    requesterConfirms: typeof data.requester_confirms === 'boolean' ? data.requester_confirms : undefined,
    category: data.category as GmCategory,
    topic: text(data.topic) as TopicCode | undefined,
    priority: PRIORITIES.find((priority) => priority === data.priority) ?? (DEFAULT_PRIORITY satisfies Priority),
    status: data.status as RequestStatus,
    locationId: text(data.location_id),
    assigneeId: text(data.assignee_id),
    assigneeLabel: text(data.assignee_label),
    handlerId: text(data.handler_id),
    handlerLabel: text(data.handler_label),
    isConfidential: data.is_confidential === true,
    createdAt,
    lastUpdatedAt: instant(data.last_updated_at) ?? createdAt,
    completedAt: instant(data.completed_at),
    closedAt: instant(data.closed_at),
    cancelledAt: instant(data.cancelled_at),
    stale: data.stale === true,
    staleThresholdAt: instant(data.stale_threshold_at),
    waitingOnLabel: text(data.waiting_on_label),
    waitingSince: instant(data.waiting_since),
    partyResponded: data.waiting_party_responded === true,
    holdStartedAt: instant(data.hold_started_at),
    awaitingConfirmation: data.awaiting_confirmation === true,
    autoCloseDueAt: instant(data.auto_close_due_at),
    // Stored as why and since when (A06), present only while the requester has not been told.
    requesterNotNotified: typeof data.requester_not_notified === 'object' && data.requester_not_notified !== null,
    hasRepairDetails: data.has_repair_details === true,
    repairType: text(data.repair_type_label),
    gmActivitySeq: Number.isSafeInteger(data.gm_activity_seq) ? (data.gm_activity_seq as number) : 0,
    sla: slaOf(data.sla),
  };
}

/** Who has it: the main owner, then (U10) the GM it was handed to; none = “ยังไม่มอบหมาย”. */
export function ownerNames(card: Pick<GmCard, 'assigneeId' | 'assigneeLabel' | 'handlerId' | 'handlerLabel'>): readonly string[] {
  const unknown = 'ไม่ทราบชื่อ';
  if (card.assigneeId === undefined) return [];
  return card.handlerId === undefined ? [card.assigneeLabel ?? unknown] : [card.assigneeLabel ?? unknown, card.handlerLabel ?? unknown];
}

export interface CardSignal {
  readonly kind: 'update' | 'not_notified' | 'party_responded' | 'stale' | 'waiting' | 'held' | 'awaiting' | 'ended' | 'repair_details';
  readonly icon: IconName;
  readonly text: string;
}

/** Raw business time since `from`; a clock a little ahead of ours counts as nothing yet. */
const elapsed = (from: Instant, now: Instant, calendar: CalendarSnapshot) => (now > from ? businessDuration(from, now, calendar) : 0);

function staleText(card: GmCard, now: Instant, calendar: CalendarSnapshot | undefined): string {
  const raw = calendar === undefined ? 0 : elapsed(card.lastUpdatedAt, now, calendar);
  // No calendar here, or it changed since the server decided: the fact without a number that may be wrong.
  return raw > STALE_AFTER_MS ? formatBusinessDuration(raw, 'gm_stale') : 'ไม่ขยับเกิน 3 วันทำการ · ถึงเวลาติดตาม';
}

/** What needs an eye first comes first: requester not told, party answered, stale; then where the job stands. */
export function cardSignals(card: GmCard, now: Instant, calendar: CalendarSnapshot | undefined, unread = false): readonly CardSignal[] {
  const signals: CardSignal[] = [];
  if (unread) signals.push({ kind: 'update', icon: 'pulse', text: 'มีอัปเดตใหม่' });
  if (card.requesterNotNotified) signals.push({ kind: 'not_notified', icon: 'bell', text: 'ผู้ขอยังไม่ได้รับแจ้ง' });
  if (card.status === 'waiting' && card.partyResponded) signals.push({ kind: 'party_responded', icon: 'circle-check', text: 'ฝ่ายที่รอตอบแล้ว' });
  if (isStaleNow(card, now)) signals.push({ kind: 'stale', icon: 'triangle-alert', text: staleText(card, now, calendar) });
  if (card.status === 'waiting') {
    const whom = card.waitingOnLabel === undefined ? 'รอผู้อื่น' : `รอ ${card.waitingOnLabel}`;
    const since = card.waitingSince === undefined || calendar === undefined ? '' : ` · ${formatBusinessDuration(elapsed(card.waitingSince, now, calendar), 'waiting')}`;
    signals.push({ kind: 'waiting', icon: 'hourglass', text: `${whom}${since}` });
  }
  if (card.status === 'on_hold' && card.holdStartedAt !== undefined) signals.push({ kind: 'held', icon: 'circle-pause', text: `พักตั้งแต่ ${formatThaiDateTime(card.holdStartedAt)}` });
  if (card.status === 'completed' && card.closedAt === undefined)
    signals.push({ kind: 'awaiting', icon: 'clock', text: `รอผู้ขอยืนยัน${card.autoCloseDueAt === undefined ? '' : ` · ปิดอัตโนมัติ ${formatThaiDateTime(card.autoCloseDueAt)}`}` });
  if (card.closedAt !== undefined && card.status === 'completed') signals.push({ kind: 'ended', icon: 'circle-check', text: `ปิดเมื่อ ${formatThaiDateTime(card.closedAt)}` });
  if (card.cancelledAt !== undefined && card.status === 'cancelled') signals.push({ kind: 'ended', icon: 'circle-x', text: `ยกเลิกเมื่อ ${formatThaiDateTime(card.cancelledAt)}` });
  // D-TP-51: nobody wrote what is broken or who repairs it yet.
  if (awaitsRepairDetails(card)) signals.push({ kind: 'repair_details', icon: 'repair', text: 'รอรายละเอียดช่าง' });
  return signals;
}

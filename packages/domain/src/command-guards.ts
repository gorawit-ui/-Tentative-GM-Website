// Shared guards for commands on an existing request (S05/S06, D-S05). Pure.
import { isGm, type Actor } from './request-creation';

/** D-TP-8: `on_hold` = a GM paused the request on purpose (Trello label `Hold`), separate from `waiting`. */
export const REQUEST_STATUSES = ['queued', 'in_progress', 'waiting', 'on_hold', 'completed', 'cancelled'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Work not yet finished: on the board, counted as open, stale-checked (on_hold too — D-TP-17). */
export const OPEN_STATUSES = ['queued', 'in_progress', 'waiting', 'on_hold'] as const satisfies readonly RequestStatus[];
export type OpenStatus = (typeof OPEN_STATUSES)[number];

export function isOpenStatus(status: RequestStatus): status is OpenStatus {
  return (OPEN_STATUSES as readonly RequestStatus[]).includes(status);
}

/** A command on an existing request was refused; `code` is stable for API/UI mapping. */
export class LifecycleRejected extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'LifecycleRejected';
    this.code = code;
  }
}

export function reject(code: string, message: string): never {
  throw new LifecycleRejected(code, message);
}

/**
 * D-TP-2 (Trello Pivot): Trello cards are synced both ways, so a request from Trello is as writable as
 * one created on the web — the old F04 read-only rule (`READ_ONLY_SOURCE`) no longer applies. Kept as
 * the single place to refuse writes by source if that ever changes.
 */
export function requireWritable(_state: { readonly source: 'web' | 'trello' }): void {
  // Every source is writable.
}

export function requireGmActor(actor: Actor): void {
  if (!isGm(actor)) reject('GM_ONLY', 'Only GM staff or GM Admin can run this command');
}

export function requireStatus(
  state: { readonly status: RequestStatus },
  allowed: readonly RequestStatus[],
  command: string,
): void {
  if (!allowed.includes(state.status)) reject('INVALID_TRANSITION', `${command} is not allowed from ${state.status}`);
}

export function requireReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed === '') reject('REASON_REQUIRED', 'A reason is required');
  return trimmed;
}


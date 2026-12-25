// U06 (FU-02, D-S06-1, D-TP-62) — a comment on a job. Pure. Who may read the job may comment on it (UI-07); the
// caller checks that. A GM's comment is GM progress while the job is open (D-S05-3); anyone else's is not, but is
// news to the GM team (“มีอัปเดตใหม่”, D-A13-2). A finished job still takes comments: it is how a requester asks
// for it to be opened again.
import type { Instant } from '@gm/time';
import { isOpenStatus, reject, type RequestStatus } from './command-guards';
import { isGm, type Actor } from './request-creation';

export const MAX_COMMENT_CHARS = 2_000;

export function commentOn(
  state: { readonly status: RequestStatus; readonly lastUpdatedAt: Instant },
  command: { readonly actor: Actor; readonly now: Instant; readonly text: string },
): { readonly text: string; readonly lastUpdatedAt: Instant; readonly tellsGm: boolean } {
  const text = command.text.trim();
  if (text === '') reject('COMMENT_REQUIRED', 'Write something first');
  if ([...text].length > MAX_COMMENT_CHARS) reject('COMMENT_TOO_LONG', `A comment is up to ${MAX_COMMENT_CHARS} characters`);
  const byGm = isGm(command.actor);
  return { text, lastUpdatedAt: byGm && isOpenStatus(state.status) ? command.now : state.lastUpdatedAt, tellsGm: !byGm };
}

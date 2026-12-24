// U08 (FU-39, D-TP-69) — the pages the GM Admin writes. Each is saved whole, on the version that was read: a page
// someone else changed meanwhile is refused. Who saved it is in `commands` only — everyone may read the page.
import { PRELOGIN_PAGE_PATH, TEAM_PAGE_PATH, type AdminCommand } from '@gm/contracts';
import type { Instant } from '@gm/time';
import { CommandRejected } from '../commands/execute-command';
import type { CommandTransaction } from '../commands/transaction-port';
import type { StandaloneResult } from './run-once';

export async function saveContent(
  transaction: Pick<CommandTransaction, 'get' | 'set'>,
  command: Extract<AdminCommand, { type: 'save_prelogin_contacts' | 'save_team_page' }>,
  now: Instant,
): Promise<StandaloneResult> {
  const { expected_updated_at: expected, ...content } = command.payload;
  const path = command.type === 'save_team_page' ? TEAM_PAGE_PATH : PRELOGIN_PAGE_PATH;
  const stored = await transaction.get(path);
  if (stored?.updated_at !== expected) throw new CommandRejected('CONTENT_CHANGED', 'The page changed since it was read');
  const fields = 'faq' in content ? content : { prelogin_contacts: content.contacts };
  transaction.set(path, { ...stored, ...fields, updated_at: now });
  return { updated_at: now };
}

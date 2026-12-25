// FU-88 (6) — the two things an empty system needs before anybody can use it, which no page can make: the first
// GM Admin (everyone else is added by a GM Admin) and `settings/routing` (without it no job can be created).
// Run once by the administrator (scripts/first-setup.ts, DEV-DEPLOY-RUNBOOK §5). It only ever adds: a person or a
// setting that is there is never changed, and once there is a GM Admin it makes no other, so it is no way around
// the Admin page.
import { personIdFromCsvEmail } from '@gm/contracts';
import type { Instant } from '@gm/time';
import { CommandRejected } from '../commands/execute-command';
import type { CommandStore } from '../commands/transaction-port';
import { activeGmAdmins, addPerson } from './people';

export const ROUTING_PATH = 'settings/routing';

export interface FirstSetupResult {
  readonly admin: 'created' | 'already';
  readonly routing: 'created' | 'already';
}

export async function runFirstSetup(store: CommandStore, input: { readonly email: string; readonly name: string }, now: Instant): Promise<FirstSetupResult> {
  const email = personIdFromCsvEmail(input.email);
  return store.runTransaction(async (transaction) => {
    const admins = await activeGmAdmins(transaction);
    const routing = await transaction.get(ROUTING_PATH);
    const already = admins.includes(email);
    if (!already && admins.length > 0) throw new CommandRejected('ADMIN_EXISTS', 'There is a GM Admin already: add people on the Admin page');
    // PERSON_EXISTS when this person is on the list with another role or switched off: not changed here.
    if (!already) await addPerson(transaction, { email, name: input.name }, now, 'gm_admin');
    // No default owners: who is a GM comes from the role (D-A10-1); the pages work with an empty map.
    if (routing === undefined) transaction.set(ROUTING_PATH, { default_owner_by_type: {} });
    return { admin: already ? 'already' : 'created', routing: routing === undefined ? 'created' : 'already' };
  });
}

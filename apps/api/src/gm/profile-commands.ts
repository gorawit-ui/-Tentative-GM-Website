// U08 (F07, C7, D-TP-69) — a GM changes their own presence and pin (`gm_profiles/{their person ID}`). One transaction
// each, idempotent like the Admin's commands. The job is only read, so pinning is no progress on it (D-S05-3); it is
// read in the same transaction, so a job that stops being in progress at that moment is not left pinned.
import { GM_PROFILES_COLLECTION, gmProfileOf, withGmProfile, type GmProfileCommand } from '@gm/contracts';
import { clearFocus, requireGmActor, setFocus, setPresence, type Actor, type GmProfile, type RequestStatus } from '@gm/domain';
import type { Instant } from '@gm/time';
import { runOnce, type StandaloneOutcome } from '../admin/run-once';
import { CommandRejected } from '../commands/execute-command';
import type { CommandStore, CommandTransaction } from '../commands/transaction-port';

export interface GmProfileCommandContext {
  readonly actor: Actor;
  readonly now: Instant;
}

async function changed(transaction: CommandTransaction, command: GmProfileCommand, profile: GmProfile, context: GmProfileCommandContext): Promise<GmProfile> {
  switch (command.type) {
    case 'set_presence': {
      const { kind, location_id: locationId, leave_ends_on: leaveEndsOn } = command.payload;
      const location = locationId === undefined ? undefined : await transaction.get(`locations/${locationId}`);
      const locations = locationId === undefined || location === undefined ? [] : [{ id: locationId, label: String(location.label ?? ''), active: location.active !== false }];
      return setPresence(profile, { ...context, presence: { kind, locationId }, locations, leaveEndsOn }).profile;
    }
    case 'set_focus': {
      const { request_id: id } = command.payload;
      const job = await transaction.get(`requests/${id}`);
      if (job === undefined) throw new CommandRejected('REQUEST_NOT_FOUND', 'No such request');
      return setFocus(profile, {
        ...context,
        request: { id, source: job.source === 'trello' ? 'trello' : 'web', status: job.status as RequestStatus, ...(typeof job.closed_at === 'number' ? { closedAt: job.closed_at } : {}) },
      }).profile;
    }
    case 'clear_focus':
      return clearFocus(profile, context).profile;
  }
}

export function executeGmProfileCommand(store: CommandStore, command: GmProfileCommand, context: GmProfileCommandContext): Promise<StandaloneOutcome> {
  const { actor, now } = context;
  requireGmActor(actor);
  const path = `${GM_PROFILES_COLLECTION}/${actor.personId}`;
  return runOnce(store, command, { actorId: actor.personId, now, family: 'gm_profile' }, async (transaction) => {
    const stored = await transaction.get(path);
    const profile = gmProfileOf(actor.personId, stored) ?? { personId: actor.personId, presenceStatus: { kind: 'unspecified' } };
    transaction.set(path, withGmProfile(stored, await changed(transaction, command, profile, context)));
    return {};
  });
}

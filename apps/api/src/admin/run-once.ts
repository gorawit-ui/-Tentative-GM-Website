// A11, M06 — a command that is not on one request (the Admin's, the technicians'): one transaction, idempotent
// by `command_id` like request commands (`commands/{id}`: same key + same body → the first result again; same
// key + another body → COMMAND_ID_CONFLICT). The caller has checked the role before.
import type { Instant } from '@gm/time';
import { COMMANDS_COLLECTION, COMMAND_EXPIRY_FIELD, COMMAND_RETENTION_MS, CommandRejected } from '../commands/execute-command';
import { commandFingerprint } from '../commands/fingerprint';
import type { CommandStore, CommandTransaction } from '../commands/transaction-port';

/** Stored for the replay: IDs and counts only, never what was typed. */
export type StandaloneResult = Readonly<Record<string, unknown>>;

export interface StandaloneOutcome {
  readonly replayed: boolean;
  readonly result: StandaloneResult;
}

export function runOnce(
  store: CommandStore,
  command: { readonly command_id: string; readonly type: string; readonly payload: unknown },
  context: { readonly actorId: string; readonly now: Instant; readonly family: string },
  run: (transaction: CommandTransaction) => Promise<StandaloneResult>,
): Promise<StandaloneOutcome> {
  const fingerprint = commandFingerprint(context.actorId, command);
  const commandPath = `${COMMANDS_COLLECTION}/${command.command_id}`;
  return store.runTransaction(async (transaction) => {
    const stored = await transaction.get(commandPath);
    if (stored !== undefined) {
      if (stored.fingerprint !== fingerprint) throw new CommandRejected('COMMAND_ID_CONFLICT', 'This command ID was already used for a different command');
      return { replayed: true, result: stored.result as StandaloneResult };
    }
    const result = await run(transaction);
    transaction.set(commandPath, {
      type: `${context.family}.${command.type}`,
      actor_id: context.actorId,
      fingerprint,
      result,
      created_at: context.now,
      [COMMAND_EXPIRY_FIELD]: context.now + COMMAND_RETENTION_MS,
    });
    return { replayed: false, result };
  });
}

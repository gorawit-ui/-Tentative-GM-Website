// Y04 (D-TP-5, D-TP-67) — the `trello_card` job of one card that is no job yet: read it as it is now, and let the API's
// transaction say what it is (@gm/api takeCard). Asked for by the webhook or the night's round, as often as they like.
import { takeCard, trelloUnclassifiedPath, type LifecycleDirectories } from '@gm/api/commands';
import type { TrelloCard } from '../trello';
import { JobFailed, type JobHandler } from '../scheduled-work';
import { membersOf } from './trello-people';
import { afterRelink, waitsForRelink } from './trello-relink';
import type { TrelloSyncDeps } from './trello-sync';

export function trelloCardJob(deps: TrelloSyncDeps, directories: LifecycleDirectories): JobHandler {
  return async (context) => {
    const { card_id: cardId } = context.job.data;
    if (typeof cardId !== 'string' || cardId === '') throw new JobFailed('JOB_INVALID', true);
    const read = await deps.client.getCard(cardId);
    if (!read.ok && read.kind !== 'not_found') throw new JobFailed(read.code, read.kind === 'permanent');
    const card: TrelloCard | undefined = read.ok ? read.value : undefined;
    const run = await context.runChecked(async (transaction) => {
      if (await waitsForRelink(transaction, context.job.id)) return { kind: 'waits' } as const;
      if (card === undefined) {
        transaction.delete(trelloUnclassifiedPath(cardId));
        return undefined;
      }
      const directory = await membersOf(transaction, card.memberIds);
      return takeCard(transaction, { card, directory, environment: deps.environment, now: deps.now() }, directories);
    });
    if (run.kind === 'ran' && run.value?.kind === 'waits') return afterRelink(deps.now());
    if (run.kind === 'ran' && run.value?.kind === 'creating') throw new JobFailed('TRELLO_CREATE_RUNNING');
    return { kind: run.kind === 'ran' ? 'done' : 'superseded' };
  };
}

// M06 (Q-TP-17) — changes to the register of technicians (`technicians/{id}`), by any GM. One transaction each,
// idempotent like the Admin's commands. What is stored with the command and what is logged is the ID: a name
// or phone is in `technicians/{id}` alone, and deleting that document is all there is to delete.
import { TECHNICIANS_COLLECTION, technicianDetailsOf, technicianFields, technicianOf, type TechnicianCommand, type TechnicianDocument } from '@gm/contracts';
import { MAX_TECHNICIANS, planDeleteTechnician, planSaveTechnician, planTechnicianActive, requireGmActor, type Actor } from '@gm/domain';
import type { Instant } from '@gm/time';
import { runOnce, type StandaloneOutcome, type StandaloneResult } from '../admin/run-once';
import { CommandRejected } from '../commands/execute-command';
import type { CommandStore, CommandTransaction } from '../commands/transaction-port';

export interface TechnicianCommandContext {
  readonly actor: Actor;
  readonly now: Instant;
  /** Suffix of a new technician's ID (`tech-{suffix}`): random, it says nothing about them. */
  readonly newId: () => string;
}

const pathOf = (id: string) => `${TECHNICIANS_COLLECTION}/${id}`;

async function save(transaction: CommandTransaction, payload: Extract<TechnicianCommand, { type: 'save_technician' }>['payload'], { actor, now }: TechnicianCommandContext, newId: string): Promise<StandaloneResult> {
  if (transaction.listAll === undefined) throw new Error('this store cannot list technicians');
  const all = await transaction.listAll(TECHNICIANS_COLLECTION, MAX_TECHNICIANS);
  const id = payload.technician_id ?? newId;
  const stored = all.find((row) => row.id === id)?.data;
  if (payload.technician_id === undefined && stored !== undefined) throw new CommandRejected('TECHNICIAN_ID_COLLISION', 'Generated technician ID already exists; try again');
  const planned = planSaveTechnician(
    all.map((row) => technicianOf(row.id, row.data)),
    { actor, details: technicianDetailsOf(payload), ...(payload.technician_id === undefined ? {} : { target: { id, revision: payload.expected_revision } }) },
  );
  const document: TechnicianDocument = {
    ...technicianFields(planned.details),
    active: planned.active,
    revision: planned.revision,
    created_at: typeof stored?.created_at === 'number' ? stored.created_at : now,
    created_by_id: typeof stored?.created_by_id === 'string' ? stored.created_by_id : actor.personId,
    updated_at: now,
    updated_by_id: actor.personId,
  };
  transaction.set(pathOf(id), document);
  return { technician_id: id, revision: planned.revision };
}

async function run(transaction: CommandTransaction, command: TechnicianCommand, context: TechnicianCommandContext, newId: string): Promise<StandaloneResult> {
  if (command.type === 'save_technician') return save(transaction, command.payload, context, newId);
  const { actor, now } = context;
  const { technician_id: id, expected_revision: revision } = command.payload;
  const data = await transaction.get(pathOf(id));
  const stored = data === undefined ? undefined : technicianOf(id, data);
  if (command.type === 'delete_technician') {
    planDeleteTechnician(stored, { actor, revision });
    transaction.delete(pathOf(id));
    return { technician_id: id, revision };
  }
  const { active } = command.payload;
  const planned = planTechnicianActive(stored, { actor, revision, active });
  transaction.update(pathOf(id), { active, revision: planned.revision, updated_at: now, updated_by_id: actor.personId });
  return { technician_id: id, revision: planned.revision };
}

export function executeTechnicianCommand(store: CommandStore, command: TechnicianCommand, context: TechnicianCommandContext): Promise<StandaloneOutcome> {
  requireGmActor(context.actor);
  // Chosen once, so every attempt of the transaction writes the same ID.
  const newId = `tech-${context.newId()}`;
  return runOnce(store, command, { actorId: context.actor.personId, now: context.now, family: 'technician' }, (transaction) => run(transaction, command, context, newId));
}

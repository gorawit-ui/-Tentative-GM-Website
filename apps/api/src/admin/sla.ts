// M01 — the SLA policies (D-TP-15/22/33): `sla_policies/{topic}--{priority}`, one per cell of the table, set
// by the GM Admin. API-only (Rules: no client read). A job copies its terms, so a change here reaches only
// jobs whose SLA starts to apply later (C8). Nothing is in force until the Admin has switched it on. A policy
// someone else changed since it was read is refused, with all the others of the same save (M02).
import { slaTargetDocument, slaTargetOf, type AdminCommand, type AdminSlaView, type SlaPolicyDocument } from '@gm/contracts';
import { PRIORITIES, TOPICS, planSlaPolicies, prefilledSlaTarget, slaPolicyKey, type TopicCode } from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected } from '../commands/execute-command';
import type { CommandTransaction } from '../commands/transaction-port';
import { SLA_POLICIES_COLLECTION } from '../commands/sla';
import type { ApiDeps } from '../endpoints/deps';
import { fromStored } from '../firestore/admin-store';

const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];

export async function setSlaPolicies(
  transaction: Pick<CommandTransaction, 'get' | 'set'>,
  payload: Extract<AdminCommand, { type: 'set_sla_policies' }>['payload'],
  context: { readonly actorId: string; readonly now: Instant },
): Promise<Readonly<Record<string, unknown>>> {
  const planned = planSlaPolicies(payload.policies.map((policy) => ({ topic: policy.topic, priority: policy.priority, target: slaTargetOf(policy), enabled: policy.enabled })));
  for (const [index, { key }] of planned.entries()) {
    const stored = await transaction.get(`${SLA_POLICIES_COLLECTION}/${key}`);
    if (stored?.updated_at !== payload.policies[index]?.expected_updated_at) throw new CommandRejected('SLA_POLICY_CHANGED', 'A policy changed since it was read');
  }
  for (const { key, topic, priority, target, enabled } of planned) {
    const document: SlaPolicyDocument = { topic, priority, ...slaTargetDocument(target), enabled, updated_at: context.now, updated_by_id: context.actorId };
    transaction.set(`${SLA_POLICIES_COLLECTION}/${key}`, document);
  }
  return { saved: planned.length };
}

export async function readSlaPolicies(api: Pick<ApiDeps, 'db'>): Promise<AdminSlaView> {
  const cells = TOPIC_CODES.flatMap((topic) => PRIORITIES.map((priority) => ({ topic, priority })));
  const rows = await api.db.collection(SLA_POLICIES_COLLECTION).limit(cells.length).get();
  const stored = new Map(rows.docs.map((row) => [row.id, fromStored(row.data()) as unknown as SlaPolicyDocument]));
  return {
    policies: cells.map(({ topic, priority }) => {
      const policy = stored.get(slaPolicyKey(topic, priority));
      if (policy !== undefined) return { topic, priority, state: policy.enabled ? 'on' : 'off', target: slaTargetDocument(slaTargetOf(policy)), updated_at: policy.updated_at };
      const suggested = prefilledSlaTarget(priority);
      return { topic, priority, state: 'not_set', ...(suggested === undefined ? {} : { target: slaTargetDocument(suggested) }) };
    }),
  };
}

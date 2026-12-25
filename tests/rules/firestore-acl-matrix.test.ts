// S10 — every cell of the ACL matrix fixture against infra/firestore.rules on the emulator: allowed
// cells must succeed, everything else must fail (default deny, no client writes anywhere).
// get = open one document; list = query the whole collection without filters (Rules never filter
// results, Part 6 §6.5) with the largest allowed limit (200, D-S10-4); create = a new document in the collection; update/delete = the document.
import { assertFails, assertSucceeds, type RulesTestContext, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RESOURCES, SUBJECT_KEYS, matrixCells, type MatrixCell } from './fixtures/acl-matrix';
import { RUN_OPERATION, startRulesEnvironment, subjectClient } from './support/rules-env';

let env: RulesTestEnvironment;
const clients = new Map<string, RulesTestContext>();

beforeAll(async () => {
  env = await startRulesEnvironment();
});

afterAll(async () => {
  await env?.cleanup();
});

const cells = matrixCells();
const label = (cell: MatrixCell) => `${cell.resource.key} ${cell.operation} → ${cell.expected}`;

describe('ACL matrix fixture is complete', () => {
  it('has a decision for every subject × resource × operation', () => {
    expect(cells).toHaveLength(SUBJECT_KEYS.length * RESOURCES.length * 5);
  });
});

describe.each(SUBJECT_KEYS)('%s', (subjectKey) => {
  it.each(cells.filter((cell) => cell.subject.key === subjectKey).map((cell) => [label(cell), cell] as const))('%s', async (_label, cell) => {
    const db = subjectClient(env, clients, subjectKey).firestore();
    const attempt = RUN_OPERATION[cell.operation](db, cell.path);
    if (cell.expected === 'allow') await assertSucceeds(attempt);
    else await assertFails(attempt);
  });
});

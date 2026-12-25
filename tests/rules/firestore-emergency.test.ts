// FU-88(8) — the emergency Rules (infra/emergency): every read and write of every subject is refused, the
// GM Admin's too, on the same data the normal Rules open. Their own firebase.json deploys only these Rules,
// so an emergency deploy cannot touch the indexes, Storage or Hosting. Emulator only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertFails, assertSucceeds, type RulesTestContext, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SUBJECT_KEYS, matrixCells, type MatrixCell } from './fixtures/acl-matrix';
import { EMERGENCY_RULES_PATH, RUN_OPERATION, startRulesEnvironment, subjectClient } from './support/rules-env';

let env: RulesTestEnvironment;
const clients = new Map<string, RulesTestContext>();
const cells = matrixCells();
const attempt = (cell: MatrixCell) => RUN_OPERATION[cell.operation](subjectClient(env, clients, cell.subject.key).firestore(), cell.path);

describe('emergency Rules', () => {
  // The normal Rules first, on the same documents: the refusals below come from the emergency file.
  beforeAll(async () => {
    env = await startRulesEnvironment();
    for (const cell of cells.filter(({ subject, expected }) => subject.key === 'gm_admin' && expected === 'allow')) await assertSucceeds(attempt(cell));
    await env.cleanup();
    clients.clear();
    env = await startRulesEnvironment(EMERGENCY_RULES_PATH);
  });

  // Leave the emulator with the normal Rules for the files that run after this one.
  afterAll(async () => {
    await env.cleanup();
    await (await startRulesEnvironment()).cleanup();
  });

  it.each(SUBJECT_KEYS)('%s: nothing can be read or written, their own access document included', async (key) => {
    const own = cells.filter(({ subject }) => subject.key === key);
    expect(own.length).toBeGreaterThan(100);
    await Promise.all(own.map((cell) => assertFails(attempt(cell))));
  });

  it('the file has one statement: deny everything', () => {
    const source = readFileSync(EMERGENCY_RULES_PATH, 'utf8').replaceAll(/\/\/.*$/gm, '');
    expect([...source.matchAll(/\ballow\b[^;]*;/g)].map(([statement]) => statement)).toEqual(['allow read, write: if false;']);
    expect(source).toContain('match /{document=**}');
  });

  it('its firebase.json names these Rules and nothing else', () => {
    const config = JSON.parse(readFileSync(fileURLToPath(new URL('../../infra/emergency/firebase.json', import.meta.url)), 'utf8')) as unknown;
    expect(config).toEqual({ firestore: { rules: 'firestore.rules' } });
  });
});

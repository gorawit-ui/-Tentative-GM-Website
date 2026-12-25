// `npm run setup:first` — once per project, by the administrator: the first GM Admin and settings/routing
// (apps/api/src/admin/first-setup.ts; DEV-DEPLOY-RUNBOOK §5).
//
//   GM_DEV_PROJECT_ID=<approved dev project> npm run setup:first
//
// The target is checked before anything is asked or connected: the approved dev project (as deploy:dev), or the
// emulators. The e-mail and name are asked for, not given as arguments, so they stay out of the shell history, and
// nothing of them is printed. Signs in as the administrator (application default login), never with a key file.
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { ContractRejected } from '@gm/contracts';
import { runFirstSetup } from '../apps/api/src/admin/first-setup';
import { CommandRejected } from '../apps/api/src/commands/execute-command';
import { adminCommandStore } from '../apps/api/src/firestore/admin-store';
import { GuardError, parseDevTargetsConfig } from './lib/dev-deploy-guard.mjs';
import { firstSetupTarget } from './lib/first-setup-target.mjs';

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

async function main(): Promise<void> {
  const firebaserc = existsSync(new URL('../.firebaserc', import.meta.url)) ? read('../.firebaserc') : null;
  const target = firstSetupTarget({ env: process.env, config: parseDevTargetsConfig(read('../infra/deploy/dev-targets.json')), firebaserc });
  console.info(`first set-up of ${target.projectId}${target.emulator ? ' (emulator)' : ''}`);

  const input = createInterface({ input: process.stdin });
  const lines = input[Symbol.asyncIterator]();
  const ask = async (question: string): Promise<string> => {
    process.stdout.write(`${question}: `);
    const { value } = (await lines.next()) as { value?: string };
    return value?.trim() ?? '';
  };
  const email = await ask('E-mail of the first GM Admin (@tdfb.co)');
  const name = await ask('Name shown in the app');
  const typed = target.emulator ? target.projectId : await ask(`Type ${target.projectId} to write to it`);
  input.close();
  if (typed !== target.projectId) throw new GuardError('NOT_CONFIRMED', 'Nothing was written.');

  const db = getFirestore(initializeApp({ projectId: target.projectId }));
  const result = await runFirstSetup(adminCommandStore(db), { email, name }, Date.now());
  console.info(`\nfirst GM Admin: ${result.admin}\nsettings/routing: ${result.routing}`);
}

main().catch((error: unknown) => {
  // Codes and our own words only: other errors can carry the e-mail in a document path.
  const known = error instanceof GuardError || error instanceof CommandRejected || error instanceof ContractRejected;
  console.error(known ? `\nsetup:first stopped [${error.code}]: ${error.message}` : `\nsetup:first failed [${String((error as { code?: unknown }).code ?? 'UNKNOWN')}]`);
  process.exitCode = 1;
});

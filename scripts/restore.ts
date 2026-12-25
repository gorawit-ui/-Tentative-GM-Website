// `npm run restore:before | restore:check | restore:repair` — around putting an older copy of the database back, by the
// administrator, with the system closed (apps/api/src/admin/restore.ts; DEV-DEPLOY-RUNBOOK §9).
//
//   GM_DEV_PROJECT_ID=<approved dev project> npm run restore:before
//   … import the copy …
//   GM_DEV_PROJECT_ID=<approved dev project> npm run restore:check      (writes nothing)
//   GM_DEV_PROJECT_ID=<approved dev project> npm run restore:repair
//
// After `--` on the last two:
//   --without-capture     restore:before could not be run
//   --jobs-follow-cards   the database was damaged or lost: what Trello's cards say since the copy goes into the jobs
//   --cards-follow-jobs   to undo something that had reached the cards: they go back with their jobs
// One of the last two has to be said when a job that went back has a Trello card. The import itself is not done here, and
// nothing here talks to Trello. The target is checked first, as in setup:first. Prints numbers of jobs and counts: no
// titles, names or e-mails.
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { requestNumberSequence, type CardRule } from '@gm/domain';
import { captureBeforeRestore, repairAfterRestore, restoreReport, type RestoreKnowledge, type RestoreReport } from '../apps/api/src/admin/restore';
import { CommandRejected } from '../apps/api/src/commands/execute-command';
import { adminCommandStore } from '../apps/api/src/firestore/admin-store';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '../apps/api/src/firestore/directories';
import { GuardError, parseDevTargetsConfig } from './lib/dev-deploy-guard.mjs';
import { firstSetupTarget } from './lib/first-setup-target.mjs';

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const STEPS = ['before', 'check', 'repair'] as const;
const RULES: Readonly<Record<string, CardRule>> = { '--jobs-follow-cards': 'jobs_follow_cards', '--cards-follow-jobs': 'cards_follow_jobs' };

function list(title: string, items: readonly string[]): void {
  if (items.length > 0) console.info(`${title} (${items.length}):\n  ${items.join('\n  ')}`);
}

function print(report: RestoreReport, done: boolean): void {
  const { jobs, people, cards } = report;
  console.info(`\n${done ? 'Put right' : 'To put right'}:`);
  console.info(`  jobs ${jobs.toRepair.length} of ${jobs.checked}, accounts ${people.changed.length} of ${people.checked}, sign-ins ${people.accessCorrected}, notices not sent ${report.notices}, technicians deleted again ${report.technicians}, counters ${report.counters}`);
  console.info(`  the next job number follows ${report.lastIssued.to}${report.lastIssued.to === report.lastIssued.from ? '' : ` (the copy said ${report.lastIssued.from})`}`);
  if (cards.links + cards.setUp > 0 || cards.lookFor) console.info(`  Trello: the cards of ${cards.links} job(s), ${cards.setUp} board(s), member(s) and card(s)${cards.lookFor ? '; the worker looks for cards made since the copy before anything else' : ''}`);
  list('Jobs that went back', jobs.toRepair.map((job) => `${job.number}: ${job.undone} change(s) undone, ${job.statusBefore === undefined ? job.status : `was ${job.statusBefore}, is ${job.status} again`}${job.narrowed ? ', open to fewer people than in the copy' : ''}`));
  list('Accounts', people.changed);
  list('Of these jobs a Trello card did not go back', cards.jobs);
  console.info('\nTo look at by hand:');
  list('Jobs changed since the copy, nobody knows how: only the GM team and the requester see them until a GM decides', jobs.closedOff);
  list('Repairs changed since the copy, nobody knows how: check who is related', jobs.unknownRepairs);
  list('Jobs open to fewer people than just before the restore: open them again where that is right', jobs.narrowerThanBefore);
  list('Jobs whose title went back: check it says nothing it should not', jobs.titleWentBack);
  list('Jobs that are gone', jobs.missing);
  list('Accounts lower than just before the restore: give the role or the account again on the Admin page', people.lowerThanBefore);
  if (people.missing > 0) console.info(`People that are gone: ${people.missing}`);
  list('Set up by hand, not as it was just before the restore', report.setUpWentBack);
  if (cards.lookFor) console.info('The Trello boards, their labels and owners: they are the copy\'s, look at them on the Admin page before the site is opened');
}

async function main(): Promise<void> {
  const [step, ...options] = process.argv.slice(2);
  const rules = options.filter((option) => Object.hasOwn(RULES, option));
  if (!(STEPS as readonly unknown[]).includes(step) || options.some((option) => option !== '--without-capture' && !rules.includes(option)) || rules.length > 1 || (step === 'before' && options.length > 0)) {
    throw new GuardError('USAGE', 'restore:before, restore:check or restore:repair; the last two may have -- --without-capture, and one of --jobs-follow-cards and --cards-follow-jobs');
  }
  const rule = RULES[rules[0] ?? ''];
  const firebaserc = existsSync(new URL('../.firebaserc', import.meta.url)) ? read('../.firebaserc') : null;
  const target = firstSetupTarget({ env: process.env, config: parseDevTargetsConfig(read('../infra/deploy/dev-targets.json')), firebaserc });
  console.info(`restore:${step} of ${target.projectId}${target.emulator ? ' (emulator)' : ''}`);

  const input = createInterface({ input: process.stdin });
  const lines = input[Symbol.asyncIterator]();
  const ask = async (question: string): Promise<string> => {
    process.stdout.write(`${question}: `);
    const { value } = (await lines.next()) as { value?: string };
    return value?.trim() ?? '';
  };
  let known: RestoreKnowledge = { kind: 'captured' };
  if (options.includes('--without-capture')) {
    console.info('Without a capture: who a job was closed to since the copy is not known, so every job changed since is closed off. What was lost with the database is not told here at all.');
    const number = await ask('The highest job number found in any mail, chat or Trello card, as GM-0123 (empty = none)');
    const last = requestNumberSequence(number);
    if (number !== '' && last === undefined) throw new GuardError('NUMBER_INVALID', 'A job number is GM- or DEV- and at least four digits.');
    known = { kind: 'without_capture', ...(last === undefined ? {} : { lastNumberKnown: last }) };
  }
  if (step !== 'check') {
    console.info('The Scheduler has to be paused and the site closed until restore:repair is done.');
    const typed = target.emulator ? target.projectId : await ask(`Type ${target.projectId} to write to it`);
    if (typed !== target.projectId) throw new GuardError('NOT_CONFIRMED', 'Nothing was written.');
  }
  input.close();

  const db = getFirestore(initializeApp({ projectId: target.projectId }));
  const now = Date.now();
  if (step === 'before') {
    const captured = await captureBeforeRestore({ db, now });
    console.info(`\nKept: ${captured.jobs} jobs, ${captured.people} people, ${captured.notices} notices not sent yet.`);
    if (captured.lastTickAt !== undefined) console.info(`The worker last ran ${Math.round((now - captured.lastTickAt) / 60_000)} minutes ago. Under 15: is the Scheduler really paused? Then run this again.`);
    console.info('Next: import the copy, then restore:check.');
    return;
  }
  const deps = { db, store: adminCommandStore(db), now, directories: { peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() } };
  const report = step === 'check' ? await restoreReport(deps, known, rule) : await repairAfterRestore(deps, known, rule);
  print(report, step === 'repair');
  if (report.cards.undecided) console.info('\nWhich side is right, the jobs or their Trello cards, has to be said: add --jobs-follow-cards (the database was damaged or lost) or --cards-follow-jobs (to undo something that had reached the cards) to restore:repair.');
  console.info(step === 'repair' ? '\nDone and checked again. The system may be opened once the lists above have been looked at.' : report.clean ? '\nNothing to put right.' : '\nNothing was written. Next: restore:repair.');
}

main().catch((error: unknown) => {
  // Codes and our own words only: other errors can carry an e-mail in a document path.
  const known = error instanceof GuardError || error instanceof CommandRejected;
  console.error(known ? `\nrestore stopped [${error.code}]: ${error.message}` : `\nrestore failed [${String((error as { code?: unknown }).code ?? 'UNKNOWN')}]`);
  process.exitCode = 1;
});

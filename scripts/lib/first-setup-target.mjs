// @ts-check
/** Where `npm run setup:first` may write (scripts/first-setup.ts). Pure, like dev-deploy-guard.mjs. */
import { GuardError, approvedDevProject } from './dev-deploy-guard.mjs';

/**
 * @param {import('./dev-deploy-guard.mjs').TargetInput} input
 * @returns {{ projectId: string, emulator: boolean }}
 */
export function firstSetupTarget(input) {
  const { env } = input;
  const host = env.FIRESTORE_EMULATOR_HOST ?? '';
  if (host === '') return { projectId: approvedDevProject(input), emulator: false };
  const projectId = env.GCLOUD_PROJECT ?? '';
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host) || !/^demo-[a-z0-9-]+$/.test(projectId) || (env.GM_DEV_PROJECT_ID ?? '') !== '') {
    throw new GuardError('EMULATOR_PROJECT', 'FIRESTORE_EMULATOR_HOST is set: it must be on this machine, with a demo-* GCLOUD_PROJECT and no GM_DEV_PROJECT_ID.');
  }
  return { projectId, emulator: true };
}

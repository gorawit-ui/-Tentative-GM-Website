// @ts-check
/**
 * Which project a web build is for. The build leaves `gm-build.json` next to its files (apps/web/vite.config.ts;
 * Hosting does not publish it), and `firebase deploy` runs this check first (firebase.json `predeploy`).
 */
import { GuardError } from './dev-deploy-guard.mjs';

/**
 * @param {unknown} build parsed gm-build.json, or undefined when there is none
 * @param {string | undefined} projectId the project the Firebase CLI deploys to (GCLOUD_PROJECT of its hooks)
 * @returns {{ environment: string, projectId: string }}
 */
export function checkHostingBuild(build, projectId) {
  if (projectId === undefined || projectId === '') throw new GuardError('BUILD_TARGET_UNKNOWN', 'GCLOUD_PROJECT is not set: run this through `firebase deploy --project`.');
  const { environment, project_id: builtFor } = /** @type {{ environment?: unknown, project_id?: unknown }} */ (build ?? {});
  if (typeof environment !== 'string' || typeof builtFor !== 'string') throw new GuardError('BUILD_MISSING', 'apps/web/dist has no gm-build.json: build the web app first.');
  if (environment !== 'dev' && environment !== 'prod') {
    throw new GuardError('BUILD_LOCAL', 'apps/web/dist is a local build (emulators only). Build again with VITE_GM_ENVIRONMENT and the settings of the project.');
  }
  if (builtFor !== projectId) throw new GuardError('BUILD_OTHER_PROJECT', `apps/web/dist was built for ${builtFor}, not for ${projectId}.`);
  return { environment, projectId };
}

#!/usr/bin/env node
// @ts-check
// Run by `firebase deploy --only hosting` before anything is uploaded (firebase.json `predeploy`).
import { readFileSync } from 'node:fs';
import { GuardError } from './lib/dev-deploy-guard.mjs';
import { checkHostingBuild } from './lib/hosting-build.mjs';

/** @returns {unknown} */
function readBuild() {
  try {
    return JSON.parse(readFileSync(new URL('../apps/web/dist/gm-build.json', import.meta.url), 'utf8'));
  } catch {
    return undefined;
  }
}

try {
  const { environment, projectId } = checkHostingBuild(readBuild(), process.env.GCLOUD_PROJECT);
  console.info(`hosting build: ${environment}, project ${projectId}`);
} catch (error) {
  if (!(error instanceof GuardError)) throw error;
  console.error(`hosting deploy blocked [${error.code}]: ${error.message}`);
  process.exitCode = 1;
}

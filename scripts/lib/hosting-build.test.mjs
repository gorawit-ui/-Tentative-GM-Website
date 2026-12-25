// @ts-check
// FU-88(1, 3) — a web build for this machine, or for another project, never goes to Hosting.
import { describe, expect, it } from 'vitest';
import { GuardError } from './dev-deploy-guard.mjs';
import { checkHostingBuild } from './hosting-build.mjs';

const DEV = { environment: 'dev', project_id: 'tdfb-gm-dev' };

/** @param {() => unknown} run */
function codeOf(run) {
  try {
    run();
  } catch (error) {
    if (error instanceof GuardError) return error.code;
    throw error;
  }
  return 'passed';
}

describe('checkHostingBuild', () => {
  it('passes a build made for the project being deployed to', () => {
    expect(checkHostingBuild(DEV, 'tdfb-gm-dev')).toEqual({ environment: 'dev', projectId: 'tdfb-gm-dev' });
  });

  it.each([
    ['the project is not known', DEV, undefined, 'BUILD_TARGET_UNKNOWN'],
    ['there is no build', undefined, 'tdfb-gm-dev', 'BUILD_MISSING'],
    ['the note is something else', { project: 'tdfb-gm-dev' }, 'tdfb-gm-dev', 'BUILD_MISSING'],
    ['a local build', { environment: 'local', project_id: 'demo-gm-local' }, 'tdfb-gm-dev', 'BUILD_LOCAL'],
    ['a local build, whatever its project says', { environment: 'local', project_id: 'tdfb-gm-dev' }, 'tdfb-gm-dev', 'BUILD_LOCAL'],
    ['a dev build to another project', DEV, 'tdfb-gm-prod', 'BUILD_OTHER_PROJECT'],
  ])('refuses when %s', (_case, build, project, code) => {
    expect(codeOf(() => checkHostingBuild(build, project))).toBe(code);
  });
});

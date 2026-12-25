// @ts-check
// FU-88(6) — where `npm run setup:first` may write: the emulators of a demo project, or the approved dev project.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GuardError, parseDevTargetsConfig } from './dev-deploy-guard.mjs';
import { firstSetupTarget } from './first-setup-target.mjs';

const APPROVED = { status: 'approved', approvedBy: 'fixture-infra-owner', approvedAt: '2026-12-25', adapter: null, allowedDevProjectIds: ['gm-fixture-dev-1'], deniedProjectIds: ['tdfb-gm-prod'] };
const committed = parseDevTargetsConfig(JSON.parse(readFileSync(new URL('../../infra/deploy/dev-targets.json', import.meta.url), 'utf8')));
const EMULATOR = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', GCLOUD_PROJECT: 'demo-gm-local' };

/**
 * @param {Record<string, string | undefined>} env
 * @param {import('./dev-deploy-guard.mjs').DevTargetsConfig} [config]
 */
const target = (env, config = APPROVED) => firstSetupTarget({ env, config, firebaserc: null });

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

describe('firstSetupTarget', () => {
  it('the emulators of a demo project', () => {
    expect(target(EMULATOR)).toEqual({ projectId: 'demo-gm-local', emulator: true });
  });

  it('the approved dev project, before there is a deploy adapter', () => {
    expect(target({ GM_DEV_PROJECT_ID: 'gm-fixture-dev-1' })).toEqual({ projectId: 'gm-fixture-dev-1', emulator: false });
  });

  it.each([
    ['nothing named', {}, 'TARGET_EMPTY'],
    ['production', { GM_DEV_PROJECT_ID: 'tdfb-gm-prod' }, 'TARGET_PROD'],
    ['a project nobody approved', { GM_DEV_PROJECT_ID: 'tdfb-gm-dev' }, 'TARGET_NOT_APPROVED'],
    ['a key file', { GM_DEV_PROJECT_ID: 'gm-fixture-dev-1', GOOGLE_APPLICATION_CREDENTIALS: '/x.json' }, 'CREDENTIAL_OVERRIDE_SET'],
    ['an emulator with a real project', { ...EMULATOR, GCLOUD_PROJECT: 'gm-fixture-dev-1' }, 'EMULATOR_PROJECT'],
    ['an emulator with no project', { ...EMULATOR, GCLOUD_PROJECT: undefined }, 'EMULATOR_PROJECT'],
    ['an emulator on another machine', { ...EMULATOR, FIRESTORE_EMULATOR_HOST: '10.0.0.5:8080' }, 'EMULATOR_PROJECT'],
    ['both an emulator and a dev project', { ...EMULATOR, GM_DEV_PROJECT_ID: 'gm-fixture-dev-1' }, 'EMULATOR_PROJECT'],
  ])('refuses %s', (_case, env, code) => {
    expect(codeOf(() => target(env))).toBe(code);
  });

  it.each(['tdfb-gm-dev', 'gm-fixture-dev-1'])('with the committed list nothing real passes (%s)', (project) => {
    expect(codeOf(() => target({ GM_DEV_PROJECT_ID: project }, committed))).toBe('TARGET_NOT_APPROVED');
  });
});

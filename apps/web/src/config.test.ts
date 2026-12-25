// A09, FU-37 — the web app's Firebase/API settings. Two kinds of build and nothing in between: a local one
// (a `demo-*` project, every endpoint on this machine) and a deployed one (a named dev or prod project with
// all of its settings, the API on the app's own address). A half-filled build is refused.
import { describe, expect, it } from 'vitest';
import { resolveWebConfig } from './config';

/** The shape of a Firebase web key; not a real one, and put together here so no scanner takes it for one. */
const FAKE_API_KEY = `AIza${'0'.repeat(35)}`;
const DEV = {
  VITE_GM_ENVIRONMENT: 'dev',
  VITE_GM_FIREBASE_PROJECT_ID: 'tdfb-gm-dev',
  VITE_GM_FIREBASE_API_KEY: FAKE_API_KEY,
  VITE_GM_FIREBASE_AUTH_DOMAIN: 'gm-dev.tdfb.co',
};

describe('FU-37: a deployed build', () => {
  it('dev: the named project, its own address for sign-in, the API on the same address, no emulator', () => {
    expect(resolveWebConfig(DEV)).toEqual({
      environment: 'dev',
      projectId: 'tdfb-gm-dev',
      apiKey: FAKE_API_KEY,
      authDomain: 'gm-dev.tdfb.co',
      apiBaseUrl: '',
      repairIntake: false,
    });
  });

  it('prod is named as prod', () => {
    expect(resolveWebConfig({ ...DEV, VITE_GM_ENVIRONMENT: 'prod', VITE_GM_FIREBASE_PROJECT_ID: 'tdfb-gm-prod', VITE_GM_FIREBASE_AUTH_DOMAIN: 'gm.tdfb.co' })).toMatchObject({
      environment: 'prod',
      projectId: 'tdfb-gm-prod',
      authDomain: 'gm.tdfb.co',
    });
  });

  it.each(['VITE_GM_FIREBASE_PROJECT_ID', 'VITE_GM_FIREBASE_API_KEY', 'VITE_GM_FIREBASE_AUTH_DOMAIN'])('refuses to go on without %s', (name) => {
    expect(() => resolveWebConfig({ ...DEV, [name]: undefined })).toThrow(new RegExp(name));
    expect(() => resolveWebConfig({ ...DEV, [name]: ' ' })).toThrow(new RegExp(name));
  });

  it.each([
    ['VITE_GM_ENVIRONMENT', 'production'],
    ['VITE_GM_ENVIRONMENT', 'local'],
    ['VITE_GM_FIREBASE_PROJECT_ID', 'demo-gm-dev'],
    ['VITE_GM_FIREBASE_PROJECT_ID', 'TDFB GM'],
    ['VITE_GM_FIREBASE_API_KEY', 'demo-api-key'],
    ['VITE_GM_FIREBASE_AUTH_DOMAIN', 'https://gm-dev.tdfb.co'],
    ['VITE_GM_FIREBASE_AUTH_DOMAIN', 'gm-dev.tdfb.co/app'],
    ['VITE_GM_FIREBASE_AUTH_DOMAIN', 'localhost'],
    ['VITE_GM_FIREBASE_AUTH_DOMAIN', '127.0.0.1'],
  ])('refuses %s = %j', (name, value) => {
    expect(() => resolveWebConfig({ ...DEV, [name]: value })).toThrow(new RegExp(name));
  });

  it('a dev build never names a production project', () => {
    expect(() => resolveWebConfig({ ...DEV, VITE_GM_FIREBASE_PROJECT_ID: 'tdfb-gm-prod' })).toThrow(/VITE_GM_FIREBASE_PROJECT_ID/);
  });

  it.each([
    ['VITE_GM_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099'],
    ['VITE_GM_FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'],
    ['VITE_GM_API_BASE_URL', 'http://127.0.0.1:8787'],
    ['VITE_GM_API_BASE_URL', 'https://gm-api.example.com'],
  ])('refuses %s = %j: nothing of a local build', (name, value) => {
    expect(() => resolveWebConfig({ ...DEV, [name]: value })).toThrow(new RegExp(name));
  });

  it('only a production build: `vite dev` never opens a real project from a developer machine', () => {
    expect(() => resolveWebConfig({ ...DEV, DEV: true })).toThrow(/npm run build/);
    expect(resolveWebConfig({ DEV: true }).environment).toBe('local');
  });
});

describe('resolveWebConfig', () => {
  it('nothing set → the local dev emulators of demo-gm-local and the local API', () => {
    expect(resolveWebConfig({})).toEqual({
      environment: 'local',
      projectId: 'demo-gm-local',
      apiKey: 'demo-api-key',
      authDomain: 'demo-gm-local.firebaseapp.com',
      emulators: { authUrl: 'http://127.0.0.1:9099', firestore: { host: '127.0.0.1', port: 8080 } },
      apiBaseUrl: 'http://127.0.0.1:8787',
      repairIntake: false,
    });
  });

  it('TP03 / D-TP-18: the repair intake is off unless VITE_GM_REPAIR_INTAKE=on; anything else is refused', () => {
    expect(resolveWebConfig({}).repairIntake).toBe(false);
    expect(resolveWebConfig({ VITE_GM_REPAIR_INTAKE: 'off' }).repairIntake).toBe(false);
    expect(resolveWebConfig({ VITE_GM_REPAIR_INTAKE: 'on' }).repairIntake).toBe(true);
    expect(() => resolveWebConfig({ VITE_GM_REPAIR_INTAKE: 'true' })).toThrow(/VITE_GM_REPAIR_INTAKE/);
  });

  it('the e2e build names its demo project and ports', () => {
    expect(
      resolveWebConfig({
        VITE_GM_FIREBASE_PROJECT_ID: 'demo-gm-e2e',
        VITE_GM_AUTH_EMULATOR_URL: 'http://localhost:9199',
        VITE_GM_FIRESTORE_EMULATOR_HOST: 'localhost:8181',
        VITE_GM_API_BASE_URL: 'http://localhost:8788/',
        VITE_GM_REPAIR_INTAKE: 'on',
      }),
    ).toEqual({
      environment: 'local',
      projectId: 'demo-gm-e2e',
      apiKey: 'demo-api-key',
      authDomain: 'demo-gm-e2e.firebaseapp.com',
      emulators: { authUrl: 'http://localhost:9199', firestore: { host: 'localhost', port: 8181 } },
      apiBaseUrl: 'http://localhost:8788',
      repairIntake: true,
    });
  });

  it.each(['gm-prod', 'tdfb-gm-dev', 'demo', 'DEMO-gm', ''])('a project that is not demo-* (%j) is refused by its name alone: a local build has only a demo project', (projectId) => {
    expect(() => resolveWebConfig({ VITE_GM_FIREBASE_PROJECT_ID: projectId })).toThrow(/demo-/);
  });

  it.each([
    ['VITE_GM_FIREBASE_API_KEY', FAKE_API_KEY],
    ['VITE_GM_FIREBASE_AUTH_DOMAIN', 'gm-dev.tdfb.co'],
  ])('a local build refuses %s: settings of a real project need VITE_GM_ENVIRONMENT', (name, value) => {
    expect(() => resolveWebConfig({ [name]: value })).toThrow(new RegExp(name));
  });

  it.each([
    ['VITE_GM_AUTH_EMULATOR_URL', 'https://identitytoolkit.googleapis.com'],
    ['VITE_GM_AUTH_EMULATOR_URL', 'http://10.0.0.5:9099'],
    ['VITE_GM_FIRESTORE_EMULATOR_HOST', 'firestore.googleapis.com:443'],
    ['VITE_GM_FIRESTORE_EMULATOR_HOST', '127.0.0.1'],
    ['VITE_GM_API_BASE_URL', 'https://gm-api.example.com'],
    ['VITE_GM_API_BASE_URL', 'http://127.0.0.1.example.com:8787'],
  ])('refuses %s = %j: emulators and API stay on this machine', (name, value) => {
    expect(() => resolveWebConfig({ [name]: value })).toThrow();
  });
});

describe('A11: the base URL printed in QR codes (Part 6 §6.2: `{base}/q/{qr_id}` on the custom domain)', () => {
  it('not set → none (the page uses its own origin and prints only a watermarked sample)', () => {
    expect(resolveWebConfig({}).publicBaseUrl).toBeUndefined();
  });

  it.each([
    ['https://gm.tdfb.co', 'https://gm.tdfb.co'],
    ['https://gm-dev.tdfb.co/', 'https://gm-dev.tdfb.co'],
    ['http://127.0.0.1:4173', 'http://127.0.0.1:4173'],
  ])('%j → %j (an origin only; it is printed, not called)', (raw, origin) => {
    expect(resolveWebConfig({ VITE_GM_PUBLIC_BASE_URL: raw }).publicBaseUrl).toBe(origin);
  });

  it.each(['http://gm.tdfb.co', 'https://gm.tdfb.co/app', 'gm.tdfb.co', 'https://gm.tdfb.co?x=1', 'ftp://gm.tdfb.co'])('refuses %j', (raw) => {
    expect(() => resolveWebConfig({ VITE_GM_PUBLIC_BASE_URL: raw })).toThrow(/VITE_GM_PUBLIC_BASE_URL/);
  });
});

describe('D-A11-3: the production domain that lifts the QR watermark comes from config, not code', () => {
  it('not set → none (every printed QR is a sample)', () => {
    expect(resolveWebConfig({}).prodBaseUrl).toBeUndefined();
  });

  it('an https origin', () => {
    expect(resolveWebConfig({ VITE_GM_PROD_BASE_URL: 'https://gm.tdfb.co/' }).prodBaseUrl).toBe('https://gm.tdfb.co');
  });

  it.each(['http://gm.tdfb.co', 'https://gm.tdfb.co/app', 'gm.tdfb.co'])('refuses %j', (raw) => {
    expect(() => resolveWebConfig({ VITE_GM_PROD_BASE_URL: raw })).toThrow(/VITE_GM_PROD_BASE_URL/);
  });
});

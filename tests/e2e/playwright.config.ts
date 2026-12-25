// `npm run test:e2e` runs this config inside `firebase emulators:exec` (scripts/emulators.mjs).
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { DEPLOYED } from './support/deployed';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
/** The e2e profile's project in scripts/emulators.mjs. */
const E2E_PROJECT = 'demo-gm-e2e';

// Viewports from TEST-CHECKLIST §4. Chromium only (Part 6 §6.3: Playwright/local Chromium).
const VIEWPORTS = [
  { name: 'mobile-360x640', width: 360, height: 640, mobile: true },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
  { name: 'laptop-1366x768', width: 1366, height: 768, mobile: false },
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
];

export default defineConfig({
  testDir: './specs',
  outputDir: '../../test-results/e2e',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // Late in a full run the shared emulator answers a command several times slower than in a single file (U06, U09).
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../../playwright-report' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    trace: 'retain-on-failure',
  },
  projects: VIEWPORTS.map(({ name, width, height, mobile }) => ({
    name,
    use: { browserName: 'chromium', viewport: { width, height }, isMobile: mobile, hasTouch: mobile },
  })),
  // Tests run against the production builds, not the dev servers: the web app built for the e2e
  // emulators (A09: demo-* project only, everything on 127.0.0.1), served with the rewrites, headers and
  // Content-Security-Policy of firebase.json (FU-88), and the API on the same emulators
  // (the login page's pre-login contact box reads it). The emulator variables come from
  // `firebase emulators:exec` and are passed on to both.
  webServer: [
    {
      command: 'npm run build -w @gm/web && node tests/e2e/support/hosting-server.mjs apps/web/dist 4173 --emulators',
      cwd: repoRoot,
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        VITE_GM_FIREBASE_PROJECT_ID: E2E_PROJECT,
        VITE_GM_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
        VITE_GM_FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        VITE_GM_API_BASE_URL: 'http://127.0.0.1:8787',
        // TP03 (D-TP-18): the phase A suites (repair form, QR, FAC17, my requests) run with the intake on.
        VITE_GM_REPAIR_INTAKE: 'on',
      },
    },
    {
      // U02: the web app as it ships (repair intake off, D-TP-18), for the menu and route specs. Port 5173
      // is already an allowed local origin of the API.
      command: 'npm run build -w @gm/web -- --outDir dist-intake-off --emptyOutDir && node tests/e2e/support/hosting-server.mjs apps/web/dist-intake-off 5173 --emulators',
      cwd: repoRoot,
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        VITE_GM_FIREBASE_PROJECT_ID: E2E_PROJECT,
        VITE_GM_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
        VITE_GM_FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        VITE_GM_API_BASE_URL: 'http://127.0.0.1:8787',
        VITE_GM_REPAIR_INTAKE: 'off',
      },
    },
    {
      // FU-37: a build with the settings of a deployed app and the policy word for word (specs/g02-hosting.spec.ts).
      command: `npm run build -w @gm/web -- --outDir dist-deployed --emptyOutDir && node tests/e2e/support/hosting-server.mjs apps/web/dist-deployed ${DEPLOYED.port}`,
      cwd: repoRoot,
      url: `http://127.0.0.1:${DEPLOYED.port}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        VITE_GM_ENVIRONMENT: 'dev',
        VITE_GM_FIREBASE_PROJECT_ID: DEPLOYED.projectId,
        VITE_GM_FIREBASE_API_KEY: DEPLOYED.apiKey,
        VITE_GM_FIREBASE_AUTH_DOMAIN: DEPLOYED.domain,
      },
    },
    {
      // Job Card Round 2 (D-TP-49): the card component alone, at the widths and with the optional parts the
      // app does not turn on yet. Never part of the web build.
      command: 'npx vite build tests/e2e/card-lab && npx vite preview tests/e2e/card-lab',
      cwd: repoRoot,
      url: 'http://127.0.0.1:4174',
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'npm run build -w @gm/api && npm run start -w @gm/api',
      cwd: repoRoot,
      url: 'http://127.0.0.1:8787/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { HOST: '127.0.0.1', PORT: '8787', GM_ENVIRONMENT: 'local', GM_ATTACHMENT_BUCKET: `${E2E_PROJECT}.appspot.com`, GM_REPAIR_INTAKE: 'on', GM_TRELLO_SYNC: 'on' },
    },
  ],
});

// A09, FU-37 — the web app's Firebase and API settings, from Vite build variables. Two kinds of build:
//   local (nothing named): a `demo-*` project on the emulators, every endpoint on this machine, so no real
//     Google Cloud / Firebase project is ever reached;
//   deployed (VITE_GM_ENVIRONMENT=dev|prod): the project, web key and sign-in domain must all be named, no
//     emulator, and the API on the app's own address (Hosting sends /api/** to gm-api, firebase.json).
// A mix of the two is refused. The build checks this before it starts (build-check.ts).

import { parseFeatureFlag } from '@gm/domain';

export interface WebConfig {
  readonly environment: 'local' | 'dev' | 'prod';
  readonly projectId: string;
  /** Names the project to Google; not a secret (it is in every page). Any value works with the emulator. */
  readonly apiKey: string;
  /** Where the sign-in helper pages are: the app's own domain (Safari and Firefox block another one). */
  readonly authDomain: string;
  /** A local build only. */
  readonly emulators?: { readonly authUrl: string; readonly firestore: { readonly host: string; readonly port: number } };
  /** Before `/api/…`; empty = the app's own address. */
  readonly apiBaseUrl: string;
  /**
   * A11: the origin printed in QR codes (`{base}/q/{qr_id}`, Part 6 §6.2) — printed, never called, so
   * any https origin is accepted. Unset → the page's own origin, and the print page is a sample.
   */
  readonly publicBaseUrl?: string;
  /**
   * D-A11-3: the production domain that lifts the QR print watermark (proposed https://gm.tdfb.co,
   * confirmed by the administrators at P7-INFRA-01). Unset → every printed QR is a sample.
   */
  readonly prodBaseUrl?: string;
  /** TP03 (D-TP-18): repair form, QR, areas, “คำขอของฉัน” — off unless VITE_GM_REPAIR_INTAKE=on. */
  readonly repairIntake: boolean;
}

/** `import.meta.env`: the VITE_ variables, and Vite's own flags. */
export type WebEnv = Readonly<Record<string, string | boolean | undefined>>;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const DEMO_PROJECT = /^demo-[a-z0-9-]+$/;
/** A Google Cloud project ID, and what is refused in a dev build (as in scripts/lib/dev-deploy-guard.mjs). */
const PROJECT = /^(?!demo-)[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const PROD_LIKE = /(^|-)prod(uction)?(-|$)/;
const API_KEY = /^AIza[0-9A-Za-z_-]{35}$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const LOCAL_ONLY = ['VITE_GM_AUTH_EMULATOR_URL', 'VITE_GM_FIRESTORE_EMULATOR_HOST', 'VITE_GM_API_BASE_URL'];
const DEPLOYED_ONLY = ['VITE_GM_FIREBASE_API_KEY', 'VITE_GM_FIREBASE_AUTH_DOMAIN'];

function value(env: WebEnv, name: string, fallback: string): string {
  const given = env[name];
  return typeof given !== 'string' || given.trim() === '' ? fallback : given.trim();
}

function refuseGiven(env: WebEnv, names: readonly string[], why: string): void {
  const given = names.filter((name) => value(env, name, '') !== '');
  if (given.length > 0) throw new Error(`${given.join(', ')}: ${why}`);
}

function named(env: WebEnv, name: string, pattern: RegExp, what: string): string {
  const given = value(env, name, '');
  if (!pattern.test(given)) throw new Error(`${name} must be ${what}`);
  return given;
}

/** An http(s) URL on this machine, without a trailing slash. */
function localUrl(raw: string, name: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be a URL on this machine`);
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !LOOPBACK.has(url.hostname) || url.pathname.replace(/\/+$/, '') !== '' || url.search !== '') {
    throw new Error(`${name} must be http://127.0.0.1:<port> or http://localhost:<port> (a local build)`);
  }
  return url.origin;
}

function localHost(raw: string, name: string): { host: string; port: number } {
  const match = /^(127\.0\.0\.1|localhost|\[::1\]):(\d{2,5})$/.exec(raw);
  const port = Number(match?.[2]);
  if (match === null || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be 127.0.0.1:<port> or localhost:<port> (a local build)`);
  }
  return { host: match[1] ?? '127.0.0.1', port };
}

/** An https origin (or this machine for local runs), without a trailing slash. */
function publicOrigin(raw: string, name: string): string {
  const match = /^(https:\/\/[a-z0-9.-]+(?::\d{1,5})?|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?)\/?$/i.exec(raw);
  if (match?.[1] === undefined) throw new Error(`${name} must be an https origin such as https://gm.tdfb.co (no path)`);
  return match[1].toLowerCase();
}

type Target = Pick<WebConfig, 'environment' | 'projectId' | 'apiKey' | 'authDomain' | 'emulators' | 'apiBaseUrl'>;

function localTarget(env: WebEnv): Target {
  const projectId = env.VITE_GM_FIREBASE_PROJECT_ID ?? 'demo-gm-local';
  if (typeof projectId !== 'string' || !DEMO_PROJECT.test(projectId)) {
    throw new Error('VITE_GM_FIREBASE_PROJECT_ID must be a demo-* emulator project; a real one also needs VITE_GM_ENVIRONMENT');
  }
  refuseGiven(env, DEPLOYED_ONLY, 'only in a build with VITE_GM_ENVIRONMENT=dev or prod');
  return {
    environment: 'local',
    projectId,
    apiKey: 'demo-api-key',
    // Needed by the SDK; with the emulator nothing is loaded from this domain.
    authDomain: `${projectId}.firebaseapp.com`,
    emulators: {
      authUrl: localUrl(value(env, 'VITE_GM_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099'), 'VITE_GM_AUTH_EMULATOR_URL'),
      firestore: localHost(value(env, 'VITE_GM_FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), 'VITE_GM_FIRESTORE_EMULATOR_HOST'),
    },
    apiBaseUrl: localUrl(value(env, 'VITE_GM_API_BASE_URL', 'http://127.0.0.1:8787'), 'VITE_GM_API_BASE_URL'),
  };
}

function deployedTarget(env: WebEnv, environment: string): Target {
  if (environment !== 'dev' && environment !== 'prod') throw new Error('VITE_GM_ENVIRONMENT must be dev or prod, or not set for a local build');
  // D-A01-1: a page on a developer's machine works with the emulators there, never with dev or prod.
  if (env.DEV === true) throw new Error(`VITE_GM_ENVIRONMENT=${environment} is for npm run build only, not for the local dev server`);
  refuseGiven(env, LOCAL_ONLY, 'only in a local build; a deployed app has no emulator and its API is on its own address');
  const projectId = named(env, 'VITE_GM_FIREBASE_PROJECT_ID', PROJECT, 'the project ID of the deployed app');
  if (environment === 'dev' && PROD_LIKE.test(projectId)) throw new Error('VITE_GM_FIREBASE_PROJECT_ID names a production project in a dev build');
  return {
    environment,
    projectId,
    apiKey: named(env, 'VITE_GM_FIREBASE_API_KEY', API_KEY, 'the web API key of the Firebase app'),
    authDomain: named(env, 'VITE_GM_FIREBASE_AUTH_DOMAIN', DOMAIN, "the app's own domain, such as gm-dev.tdfb.co (no https://, no path)"),
    apiBaseUrl: '',
  };
}

export function resolveWebConfig(env: WebEnv): WebConfig {
  const environment = value(env, 'VITE_GM_ENVIRONMENT', '');
  return {
    ...(environment === '' ? localTarget(env) : deployedTarget(env, environment)),
    ...(value(env, 'VITE_GM_PUBLIC_BASE_URL', '') === '' ? {} : { publicBaseUrl: publicOrigin(value(env, 'VITE_GM_PUBLIC_BASE_URL', ''), 'VITE_GM_PUBLIC_BASE_URL') }),
    ...(value(env, 'VITE_GM_PROD_BASE_URL', '') === '' ? {} : { prodBaseUrl: publicOrigin(value(env, 'VITE_GM_PROD_BASE_URL', ''), 'VITE_GM_PROD_BASE_URL') }),
    repairIntake: parseFeatureFlag(value(env, 'VITE_GM_REPAIR_INTAKE', ''), 'VITE_GM_REPAIR_INTAKE'),
  };
}

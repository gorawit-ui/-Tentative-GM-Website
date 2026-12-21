// A09 — the web app's Firebase and API settings, from Vite build variables. Until P7-INFRA-01 names the
// real project (FU-37), a build can only run against the local emulators of a `demo-*` project: every
// endpoint must be on this machine, so no real Google Cloud / Firebase project is ever reached.

import { parseFeatureFlag } from '@gm/domain';

export interface WebConfig {
  readonly projectId: string;
  /** Any value works with the Auth emulator; not a secret. */
  readonly apiKey: string;
  readonly authEmulatorUrl: string;
  readonly firestoreEmulator: { readonly host: string; readonly port: number };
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

export type WebEnv = Readonly<Record<string, string | undefined>>;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const DEMO_PROJECT = /^demo-[a-z0-9-]+$/;

function value(env: WebEnv, name: string, fallback: string): string {
  const given = env[name]?.trim();
  return given === undefined || given === '' ? fallback : given;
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
    throw new Error(`${name} must be http://127.0.0.1:<port> or http://localhost:<port> (emulators only until P7-INFRA-01)`);
  }
  return url.origin;
}

function localHost(raw: string, name: string): { host: string; port: number } {
  const match = /^(127\.0\.0\.1|localhost|\[::1\]):(\d{2,5})$/.exec(raw);
  const port = Number(match?.[2]);
  if (match === null || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be 127.0.0.1:<port> or localhost:<port> (emulators only until P7-INFRA-01)`);
  }
  return { host: match[1] ?? '127.0.0.1', port };
}

/** An https origin (or this machine for local runs), without a trailing slash. */
function publicOrigin(raw: string, name: string): string {
  const match = /^(https:\/\/[a-z0-9.-]+(?::\d{1,5})?|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?)\/?$/i.exec(raw);
  if (match?.[1] === undefined) throw new Error(`${name} must be an https origin such as https://gm.tdfb.co (no path)`);
  return match[1].toLowerCase();
}

export function resolveWebConfig(env: WebEnv): WebConfig {
  const projectId = env.VITE_GM_FIREBASE_PROJECT_ID ?? 'demo-gm-local';
  if (!DEMO_PROJECT.test(projectId)) {
    throw new Error('VITE_GM_FIREBASE_PROJECT_ID must be a demo-* emulator project; a real project waits for P7-INFRA-01');
  }
  return {
    projectId,
    apiKey: 'demo-api-key',
    authEmulatorUrl: localUrl(value(env, 'VITE_GM_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099'), 'VITE_GM_AUTH_EMULATOR_URL'),
    firestoreEmulator: localHost(value(env, 'VITE_GM_FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), 'VITE_GM_FIRESTORE_EMULATOR_HOST'),
    apiBaseUrl: localUrl(value(env, 'VITE_GM_API_BASE_URL', 'http://127.0.0.1:8787'), 'VITE_GM_API_BASE_URL'),
    ...(value(env, 'VITE_GM_PUBLIC_BASE_URL', '') === '' ? {} : { publicBaseUrl: publicOrigin(value(env, 'VITE_GM_PUBLIC_BASE_URL', ''), 'VITE_GM_PUBLIC_BASE_URL') }),
    ...(value(env, 'VITE_GM_PROD_BASE_URL', '') === '' ? {} : { prodBaseUrl: publicOrigin(value(env, 'VITE_GM_PROD_BASE_URL', ''), 'VITE_GM_PROD_BASE_URL') }),
    repairIntake: parseFeatureFlag(env.VITE_GM_REPAIR_INTAKE, 'VITE_GM_REPAIR_INTAKE'),
  };
}

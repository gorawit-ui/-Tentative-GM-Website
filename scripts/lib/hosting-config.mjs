// @ts-check
/**
 * Reads the `hosting` part of firebase.json the way the Firebase CLI's own local server does (superstatic:
 * the first rewrite whose glob matches; every header whose glob matches, a later one wins). Used by the test
 * of that file and by the e2e server; Firebase Hosting itself is checked after a deploy (DEV-DEPLOY-RUNBOOK §7.1).
 */
import { createRequire } from 'node:module';

/**
 * @typedef {{ source: string, destination?: string, run?: { serviceId: string, region: string } }} Rewrite
 * @typedef {{ source: string, headers: { key: string, value: string }[] }} HeaderRule
 * @typedef {{ public: string, ignore: string[], predeploy: string[], rewrites: Rewrite[], headers: HeaderRule[] }} HostingConfig
 */

const patterns = createRequire(import.meta.url)('superstatic/lib/utils/patterns');

/**
 * @param {HostingConfig} hosting
 * @param {string} path
 * @returns {Rewrite | undefined}
 */
export function rewriteFor(hosting, path) {
  return hosting.rewrites.find((rule) => patterns.configMatcher(path, rule));
}

/**
 * @param {HostingConfig} hosting
 * @param {string} path
 * @returns {Record<string, string>}
 */
export function headersFor(hosting, path) {
  const matched = hosting.headers.filter((rule) => patterns.configMatcher(path, rule)).flatMap((rule) => rule.headers);
  return Object.fromEntries(matched.map(({ key, value }) => [key, value]));
}

/**
 * @param {string} policy
 * @returns {Record<string, string[]>}
 */
export function parseCsp(policy) {
  return Object.fromEntries(
    policy
      .split(';')
      .map((directive) => directive.trim().split(/\s+/))
      .map(([name = '', ...sources]) => [name, sources]),
  );
}

/** @param {Readonly<Record<string, readonly string[]>>} directives */
export function writeCsp(directives) {
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ');
}

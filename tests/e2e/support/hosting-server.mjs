#!/usr/bin/env node
// @ts-check
/**
 * Serves a web build the way Firebase Hosting will: the rewrites, headers and Content-Security-Policy of
 * firebase.json, through superstatic (what the Firebase CLI's own local server uses). `/api/**` goes to the API
 * on this machine instead of Cloud Run. The whole e2e run goes through it, so a page that the real policy would
 * break fails here first.
 *
 *   node tests/e2e/support/hosting-server.mjs <build folder> <port> [--emulators]
 *
 * --emulators: the build is a local one, so the policy also names the API and the emulators of this machine.
 * Without it the policy is used word for word.
 */
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import superstatic from 'superstatic';
import { parseCsp, writeCsp } from '../../../scripts/lib/hosting-config.mjs';

const API = { host: '127.0.0.1', port: 8787 };
const AUTH = 'http://127.0.0.1:9099';
const LOCAL_SOURCES = /** @type {const} */ ({ 'connect-src': ['http://127.0.0.1:8787', 'http://127.0.0.1:8080', AUTH], 'frame-src': [AUTH] });

const [folder, port, mode] = process.argv.slice(2);
if (folder === undefined || !/^\d+$/.test(port ?? '')) throw new Error('usage: hosting-server.mjs <build folder> <port> [--emulators]');

/** @type {{ hosting: import('../../../scripts/lib/hosting-config.mjs').HostingConfig }} */
const { hosting } = JSON.parse(readFileSync(new URL('../../../firebase.json', import.meta.url), 'utf8'));

/** @param {string} policy */
function withLocalSources(policy) {
  const csp = parseCsp(policy);
  for (const [name, sources] of Object.entries(LOCAL_SOURCES)) csp[name] = [...(csp[name] ?? []), ...sources];
  return writeCsp(csp);
}

const headers = hosting.headers.map((rule) => ({
  ...rule,
  headers: rule.headers.map(({ key, value }) => ({ key, value: key === 'Content-Security-Policy' && mode === '--emulators' ? withLocalSources(value) : value })),
}));

/**
 * @param {http.IncomingMessage} request
 * @param {http.ServerResponse} response
 */
function toApi(request, response) {
  const forwarded = http.request(
    { ...API, method: request.method, path: request.url, headers: { ...request.headers, host: `${API.host}:${API.port}`, 'x-forwarded-host': request.headers.host ?? '' } },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    },
  );
  forwarded.on('error', () => {
    response.statusCode = 502;
    response.end();
  });
  request.pipe(forwarded);
}

superstatic
  .server({
    hostname: '127.0.0.1',
    port: Number(port),
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    stack: 'strict',
    config: /** @type {any} */ ({ ...hosting, public: folder, headers }),
    rewriters: { run: async () => toApi },
  })
  .listen(() => console.info(`hosting: ${folder} on http://127.0.0.1:${port}`));

// @ts-check
// FU-88(3) — the `hosting` part of firebase.json: which path goes where, what is cached, and the
// Content-Security-Policy. tests/e2e runs the whole app under these headers (support/hosting-server.mjs).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headersFor, parseCsp, rewriteFor } from './hosting-config.mjs';

/** @type {{ hosting: import('./hosting-config.mjs').HostingConfig }} */
const { hosting } = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
const INDEX = { destination: '/index.html' };
const API = { run: { serviceId: 'gm-api', region: 'asia-southeast1' } };

describe('where a path goes', () => {
  it.each(['/', '/login', '/admin/users', '/board', '/q/abc', '/apis', '/health'])('%s → the app', (path) => {
    expect(rewriteFor(hosting, path)).toMatchObject(INDEX);
  });

  it.each(['/api/commands', '/api/public/contact', '/api/admin/people'])('%s → gm-api', (path) => {
    expect(rewriteFor(hosting, path)).toMatchObject(API);
  });

  it('a file of an older release that is gone is a 404, not the page of the app', () => {
    expect(rewriteFor(hosting, '/assets/index-old.js')).toBeUndefined();
  });

  it('Google’s own pages under /__/ (the sign-in helper) are left alone', () => {
    expect(rewriteFor(hosting, '/__/auth/handler')).toBeUndefined();
  });

  it('the worker has no public path', () => {
    expect(JSON.stringify(hosting)).not.toContain('gm-worker');
  });
});

describe('caching', () => {
  it.each(['/', '/index.html', '/admin/users', '/icon.svg'])('%s is asked for again every time, so a new release is seen at once', (path) => {
    expect(headersFor(hosting, path)['Cache-Control']).toBe('no-cache');
  });

  it('files with a hash in their name are kept', () => {
    expect(headersFor(hosting, '/assets/index-abc.js')['Cache-Control']).toBe('public, max-age=31536000, immutable');
  });

  it('answers of the API keep their own no-store', () => {
    expect(headersFor(hosting, '/api/me/requests')).not.toHaveProperty('Cache-Control');
  });
});

describe('security headers', () => {
  const pages = ['/', '/login', '/admin/users', '/assets/index-abc.js', '/icon.svg'];

  it.each(pages)('%s', (path) => {
    expect(headersFor(hosting, path)).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
    });
  });

  it('no header of ours on /__/: the sign-in helper page is Google’s and is shown inside ours', () => {
    expect(headersFor(hosting, '/__/auth/iframe')).toEqual({});
    expect(headersFor(hosting, '/__/auth/handler')).toEqual({});
  });

  const csp = parseCsp(String(headersFor(hosting, '/')['Content-Security-Policy']));

  it('nothing is allowed unless it is named', () => {
    expect(csp['default-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'none'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
  });

  it('scripts: the app and Google’s loader for the sign-in window; never inline and never eval', () => {
    expect(csp['script-src']).toEqual(["'self'", 'https://apis.google.com']);
  });

  it('data goes to the app’s own address, sign-in and Firestore only', () => {
    expect(csp['connect-src']).toEqual(["'self'", 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://firestore.googleapis.com']);
  });

  it('style sheets are the app’s own; only a style attribute may be inline (Google’s loader hides its frame with one)', () => {
    expect(csp['style-src']).toEqual(["'self'"]);
    expect(csp['style-src-attr']).toEqual(["'unsafe-inline'"]);
  });

  it('no wildcard and no plain http', () => {
    expect(Object.values(csp).flat().filter((source) => source.includes('*') || source.startsWith('http:'))).toEqual([]);
  });
});

describe('the rest', () => {
  it('serves the web build, and never the note of which project it is for', () => {
    expect(hosting.public).toBe('apps/web/dist');
    const folder = mkdtempSync(join(tmpdir(), 'gm-hosting-'));
    try {
      for (const name of ['index.html', 'gm-build.json', '.env']) writeFileSync(join(folder, name), '');
      const { listFiles } = createRequire(import.meta.url)('firebase-tools/lib/listFiles');
      expect(listFiles(folder, hosting.ignore)).toEqual(['index.html']);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('checks before every deploy that the build is for that project', () => {
    expect(hosting.predeploy).toEqual(['node scripts/check-hosting-build.mjs']);
  });

  it('is what the Firebase CLI takes', () => {
    const validate = createRequire(import.meta.url)('firebase-tools/lib/firebaseConfigValidate').getValidator();
    validate(JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8')));
    expect(validate.errors).toBeNull();
  });
});

// G02 (FU-37, FU-88) — the build as it would be deployed: the settings of a real project, on its own https
// address, under the headers and Content-Security-Policy of firebase.json word for word. No request leaves this
// machine: every address is answered here, and one that is not expected fails the test.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { GOOGLE_BUTTON } from '../support/app';
import { DEPLOYED } from '../support/deployed';

const ORIGIN = `https://${DEPLOYED.domain}`;
const SERVED = `http://127.0.0.1:${DEPLOYED.port}`;
const GAPI_SHIM = fileURLToPath(new URL('../support/gapi-shim.js', import.meta.url));
const FIRESTORE = 'https://firestore.googleapis.com';
/** In place of Google's helper pages under /__/auth/: a frame that only says it is there. */
const HELPER = `<!doctype html><title>sign-in helper</title>
<script>window.gapi_onload = () => { if (parent !== window) gapi.iframes.getContext().getParentIframe(); };</script>
<script src="https://apis.google.com/js/api.js"></script>`;
const UID = 'uid-g02-synthetic';
const EMAIL = 'g02.synthetic@tdfb.co';

/** Answers for the app's domain (from the build), Google's loader and sign-in; everything else is refused and kept. */
async function standIn(context: BrowserContext) {
  const seen: URL[] = [];
  const unexpected: string[] = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    seen.push(url);
    if (url.origin === ORIGIN && url.pathname.startsWith('/__/')) {
      return route.fulfill({ contentType: 'text/html', body: HELPER });
    }
    if (url.origin === ORIGIN) {
      const response = await route.fetch({ url: `${SERVED}${url.pathname}${url.search}` });
      return route.fulfill({ response });
    }
    if (url.origin === 'https://apis.google.com') return route.fulfill({ path: GAPI_SHIM, contentType: 'text/javascript' });
    if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/projects') {
      return route.fulfill({ json: { projectId: DEPLOYED.projectId, authorizedDomains: [DEPLOYED.domain] } });
    }
    if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:lookup') {
      return route.fulfill({ json: { users: [{ localId: UID, email: EMAIL, emailVerified: true, providerUserInfo: [{ providerId: 'google.com', email: EMAIL }] }] } });
    }
    // Firestore is reached, but says no: this run has no data behind the deployed build.
    if (url.origin === FIRESTORE) return route.fulfill({ status: 403, json: { error: { code: 403, status: 'PERMISSION_DENIED' } } });
    // What the Firestore SDK looks at to see whether there is a network at all.
    if (`${url.origin}${url.pathname}` === 'https://www.google.com/images/cleardot.gif') return route.abort();
    unexpected.push(url.origin);
    return route.abort();
  });
  return { seen, unexpected };
}

// Requests still on their way when a test ends are not part of it.
test.afterEach(async ({ context }) => {
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});

/** What the browser refused because of the policy. */
async function watchPolicy(page: Page): Promise<string[]> {
  const refused: string[] = [];
  await page.exposeFunction('gmPolicyRefused', (what: string) => refused.push(what));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { gmPolicyRefused(what: string): void }).gmPolicyRefused(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return refused;
}

const token = (claims: object) => ['{"alg":"none"}', JSON.stringify(claims), 'x'].map((part) => Buffer.from(part).toString('base64url')).join('.');

test('the login page: its own address for the API, and the sign-in window opens on that domain', async ({ page, context }) => {
  const { seen, unexpected } = await standIn(context);
  const refused = await watchPolicy(page);
  await page.goto(`${ORIGIN}/admin/users`);
  await expect(page.getByRole('button', { name: GOOGLE_BUTTON })).toBeVisible();
  // The contact box before login comes through /api/** on the same address.
  await expect.poll(() => seen.map(({ href }) => href)).toContain(`${ORIGIN}/api/public/contact`);

  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: GOOGLE_BUTTON }).click();
  const popup = await opened;
  await popup.waitForURL((url) => url.pathname === '/__/auth/handler');
  const handler = new URL(popup.url());
  expect(handler.origin).toBe(ORIGIN);
  expect(handler.searchParams.get('apiKey')).toBe(DEPLOYED.apiKey);
  expect(handler.searchParams.get('providerId')).toBe('google.com');
  expect(JSON.parse(handler.searchParams.get('customParameters') ?? '{}')).toMatchObject({ hd: 'tdfb.co' });
  // The helper frame that hears the answer is on the same domain and was allowed to load.
  expect(seen.some(({ origin, pathname }) => origin === ORIGIN && pathname === '/__/auth/iframe')).toBe(true);

  expect(refused).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('signed in: the access document is asked from Firestore of that project, not from an emulator', async ({ page, context }) => {
  const { seen, unexpected } = await standIn(context);
  const refused = await watchPolicy(page);
  const now = Math.floor(Date.now() / 1000);
  const accessToken = token({ sub: UID, user_id: UID, email: EMAIL, email_verified: true, iat: now, auth_time: now, exp: now + 3600, firebase: { sign_in_provider: 'google.com', identities: {} } });
  const user = {
    uid: UID,
    email: EMAIL,
    emailVerified: true,
    isAnonymous: false,
    providerData: [],
    stsTokenManager: { accessToken, refreshToken: 'none', expirationTime: (now + 3600) * 1000 },
    createdAt: String(now * 1000),
    lastLoginAt: String(now * 1000),
    apiKey: DEPLOYED.apiKey,
    appName: '[DEFAULT]',
  };
  await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [`firebase:authUser:${DEPLOYED.apiKey}:[DEFAULT]`, JSON.stringify(user)]);
  await page.goto(`${ORIGIN}/`);
  await expect.poll(() => seen.some(({ origin, pathname }) => origin === FIRESTORE && pathname.endsWith('/Listen/channel'))).toBe(true);
  const listen = seen.find(({ origin, pathname }) => origin === FIRESTORE && pathname.endsWith('/Listen/channel'));
  expect(listen?.searchParams.get('database')).toBe(`projects/${DEPLOYED.projectId}/databases/(default)`);
  expect(refused).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('the server gives the policy of firebase.json as it is written, a missing file is a 404 and the API is behind /api', async ({ request }) => {
  const home = await request.get(`${SERVED}/board`);
  expect(home.status()).toBe(200);
  expect(home.headers()['content-security-policy']).not.toContain('127.0.0.1');
  expect(home.headers()['cache-control']).toBe('no-cache');
  expect((await request.get(`${SERVED}/assets/index-gone.js`)).status()).toBe(404);
  const contact = await request.get(`${SERVED}/api/public/contact`);
  expect(contact.status()).toBe(200);
  expect(contact.headers()['cache-control']).toBe('no-store');
  expect((await request.get(`${SERVED}/api/admin/people`)).status()).toBe(401);
});

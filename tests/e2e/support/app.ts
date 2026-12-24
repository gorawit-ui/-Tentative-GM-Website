// A09 — shared steps for the web app specs: sign in with Google through the Auth emulator's own
// sign-in window (the fixture accounts are listed there), keep the browser on this machine, and the
// layout measures every page is checked with.
import { fileURLToPath } from 'node:url';
import { expect, type BrowserContext, type Locator, type Page, type Request } from '@playwright/test';
import { fixtureAuthUsers, type FixtureAuthUser } from './emulator';

export type AccountKey = 'requester' | 'viewer' | 'gm' | 'admin' | 'disabled' | 'offboard' | 'logout' | 'new' | 'first' | 'joiner' | 'outsider' | 'lookalike';

export function account(key: AccountKey): FixtureAuthUser {
  const found = fixtureAuthUsers().find((user) => user.uid === `uid-a09-${key}`);
  if (found === undefined) throw new Error(`no fixture account ${key}`);
  return found;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const GAPI_SHIM = fileURLToPath(new URL('./gapi-shim.js', import.meta.url));

interface ListenChannel {
  readonly url: URL;
  readonly page: Page | undefined;
  /** The next request number and the next message number of the channel. */
  rid: number;
  ofs: number;
}

/**
 * Takes the listeners of pages that are gone off the Firestore emulator. It never notices that a browser left: it
 * keeps every later change for each old listener until its memory is full, and then the whole run stands still
 * (U08). Closing the channel does not help, only `removeTarget` does. A listener is taken off only after its page
 * was closed or replaced, so no test sees a difference.
 */
function endOldListeners(context: BrowserContext): void {
  const open = new Map<string, ListenChannel>();
  const targets = new Map<Page | undefined, Set<number>>();
  const pageOf = (request: Request): Page | undefined => {
    try {
      return request.frame().page();
    } catch {
      return undefined;
    }
  };
  const end = (sids: readonly string[]) => {
    for (const sid of sids) {
      const channel = open.get(sid);
      const ids = [...(targets.get(channel?.page) ?? [])];
      open.delete(sid);
      if (channel === undefined || ids.length === 0) continue;
      const { url } = channel;
      url.searchParams.set('RID', String(channel.rid));
      for (const name of ['TYPE', 'CI']) url.searchParams.delete(name);
      const body = new URLSearchParams({ count: String(ids.length), ofs: String(channel.ofs) });
      ids.forEach((id, index) => body.set(`req${index}___data__`, JSON.stringify({ database: url.searchParams.get('database'), removeTarget: id })));
      // The emulator may be on its way out itself.
      void fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(5_000) }).then((answer) => answer.arrayBuffer()).catch(() => undefined);
    }
  };
  const sidsOf = (page: Page) => [...open].filter(([, channel]) => channel.page === page).map(([sid]) => sid);
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/google.firestore.v1.Firestore/Listen/channel')) {
      const page = pageOf(request);
      const body = new URLSearchParams(request.postData() ?? '');
      for (const [name, value] of body) {
        const id = name.endsWith('___data__') ? (JSON.parse(value) as { addTarget?: { targetId?: number } }).addTarget?.targetId : undefined;
        if (id !== undefined) targets.set(page, (targets.get(page) ?? new Set()).add(id));
      }
      const sid = url.searchParams.get('SID');
      if (sid === null) return;
      const channel = open.get(sid) ?? { url, page, rid: 1, ofs: 1 };
      channel.rid = Math.max(channel.rid, (Number(url.searchParams.get('RID')) || 0) + 1);
      channel.ofs = Math.max(channel.ofs, Number(body.get('ofs')) + Number(body.get('count')));
      open.set(sid, channel);
      return;
    }
    if (!request.isNavigationRequest()) return;
    const page = pageOf(request);
    if (page === undefined || request.frame() !== page.mainFrame()) return;
    const old = sidsOf(page);
    if (old.length > 0) page.once('domcontentloaded', () => end(old));
  });
  context.on('page', (page) => page.once('close', () => end(sidsOf(page))));
  context.once('close', () => end([...open.keys()]));
}

/**
 * Only this machine: the built app, the local API and the emulators. Anything else (e.g. the emulator
 * sign-in window's web fonts) is refused and remembered, so a test can say the app itself reached no
 * other host. Google's gapi loader, which Firebase Auth's popup flow loads even with the emulator, is
 * answered by the local stand-in (support/gapi-shim.js) — apis.google.com is out of reach here.
 */
export async function keepLocal(context: BrowserContext): Promise<{ readonly blocked: string[]; readonly gapi: string[] }> {
  const blocked: string[] = [];
  const gapi: string[] = [];
  endOldListeners(context);
  await context.route(
    (url) => !LOCAL_HOSTS.has(url.hostname) && url.protocol !== 'data:' && url.protocol !== 'blob:',
    async (route) => {
      blocked.push(`${new URL(route.request().url()).host} (${route.request().frame().url().includes('/emulator/auth/') ? 'emulator window' : 'app'})`);
      await route.abort('blockedbyclient');
    },
  );
  // Registered last, so it is asked first.
  await context.route(
    (url) => url.origin === 'https://apis.google.com' && url.pathname === '/js/api.js',
    async (route) => {
      gapi.push(new URL(route.request().frame().url()).origin);
      await route.fulfill({ path: GAPI_SHIM, contentType: 'text/javascript; charset=utf-8' });
    },
  );
  return { blocked, gapi };
}

/**
 * FU-86: now and then, just after it started, the Firestore emulator does not know a channel it opened a moment ago. The
 * SDK opens another by itself, after a look at whether there is a network at all (blocked here). Once per page is
 * forgiven; a page that keeps losing its channel is an error. A refused read or query never comes this way: it is
 * said inside the channel.
 */
const DROPPED_CHANNEL = [
  'Failed to load resource: the server responded with a status of 400 (Bad Request) 127.0.0.1:8080/google.firestore.v1.Firestore/Listen/channel',
  'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector www.google.com/images/cleardot.gif',
];

/** Console errors and uncaught exceptions of the app page; a resource that failed says which one (never its query). */
export function watchErrors(page: Page): string[] {
  const problems: string[] = [];
  const dropped = new Set(DROPPED_CHANNEL);
  // Going to another address cuts the old page's connections; what its SDK says of that, nobody is there to see (G01).
  let leaving = false;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) leaving = true;
  });
  page.on('domcontentloaded', () => {
    leaving = false;
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (leaving && message.text().includes('Could not reach Cloud Firestore backend')) return;
    const { url } = message.location();
    const failed = message.text().startsWith('Failed to load resource') && URL.canParse(url) ? ` ${new URL(url).host}${new URL(url).pathname}` : '';
    const said = `${message.text()}${failed}`;
    if (!dropped.delete(said)) problems.push(said);
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

export const GOOGLE_BUTTON = 'เข้าสู่ระบบด้วย Google';

/** Opens the Google sign-in window from the login page and picks the account there. */
export async function chooseGoogleAccount(page: Page, who: FixtureAuthUser): Promise<void> {
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: GOOGLE_BUTTON }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await popup.locator('li.js-reuse-account', { hasText: who.email }).click();
  await popup.waitForEvent('close');
}

/** Signs in from /login (or the page the app sent us to) and waits until the app has decided. */
export async function signIn(page: Page, key: AccountKey, path = '/login'): Promise<FixtureAuthUser> {
  const who = account(key);
  await page.goto(path);
  await chooseGoogleAccount(page, who);
  return who;
}

/** Signed in as an active account: the shell is there. */
export async function signInToShell(page: Page, key: AccountKey, path?: string): Promise<FixtureAuthUser> {
  const who = await signIn(page, key, path);
  await expect(page.getByTestId('app-shell')).toBeVisible();
  return who;
}

/**
 * Logs out from wherever the layout has the button (mobile: “เมนูเพิ่มเติม”; desktop: sidebar or top bar) and
 * waits for the fresh login page: the address is already /login before that load (device.ts), so a test that
 * goes on by the address alone collides with it.
 */
export async function logout(page: Page): Promise<void> {
  if (isMobileWidth(page)) await page.getByRole('button', { name: 'เมนูเพิ่มเติม' }).click();
  const scope = isMobileWidth(page) ? page.getByRole('dialog', { name: 'เมนูเพิ่มเติม' }) : page;
  const freshPage = page.waitForEvent('load');
  await scope.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await freshPage;
}

export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Visible buttons, links and form controls shorter than 44px (Part 3 §0.1 touch target). */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const small: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')) {
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      // The skip link is placed off-screen until it has keyboard focus.
      if (box.bottom <= 0) continue;
      if (box.height < 44 - 0.5) small.push(`${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 40)}" ${box.height.toFixed(1)}px`);
    }
    return small;
  });
}

export function isMobileWidth(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) < 1024;
}

export async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('element has no box');
  return found;
}

/** Records in the Firebase Auth IndexedDB store (the signed-in user, if any). */
export async function storedAuthUsers(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('firebaseLocalStorageDb');
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            db.close();
            resolve(0);
            return;
          }
          const request = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
          request.onsuccess = () => {
            const users = (request.result as { fbase_key?: string }[]).filter((row) => row.fbase_key?.startsWith('firebase:authUser:'));
            db.close();
            resolve(users.length);
          };
          request.onerror = () => {
            db.close();
            resolve(0);
          };
        };
      }),
  );
}

/** The signed-in person's own ID token, to ask the API directly what it answers them. */
export async function idToken(page: Page): Promise<string> {
  const token = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('firebaseLocalStorageDb');
        open.onerror = () => reject(new Error('no auth storage'));
        open.onsuccess = () => {
          const request = open.result.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
          request.onerror = () => reject(new Error('auth storage unreadable'));
          request.onsuccess = () => {
            const rows = request.result as { fbase_key?: string; value?: { stsTokenManager?: { accessToken?: string } } }[];
            open.result.close();
            resolve(rows.find((row) => row.fbase_key?.startsWith('firebase:authUser:'))?.value?.stsTokenManager?.accessToken ?? '');
          };
        };
      }),
  );
  expect(token).not.toBe('');
  return token;
}

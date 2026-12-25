// G01 — everything a page got from the API and Firestore, streams included, and the collections it asked for: “never
// sent, then hidden” can only be seen here, not on the screen. Chromium only (DevTools protocol), as the whole suite.
import type { CDPSession, Page } from '@playwright/test';

const DATA_HOSTS = ['127.0.0.1:8787', '127.0.0.1:8080'];

export interface Received {
  /** All bodies so far, as text. */
  readonly text: () => string;
  /** The collections of every Firestore listener or read, e.g. `viewer_jobs`, and `METHOD /api/…` of every API call. */
  readonly asked: () => readonly string[];
  readonly forget: () => void;
}

/** Call before the page opens anything. */
export async function watchReceived(page: Page): Promise<Received> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  let bodies = new Map<string, Buffer[]>();
  const asked = new Set<string>();
  const add = (id: string, data: string | undefined) => {
    if (data === undefined || data === '') return;
    bodies.set(id, [...(bodies.get(id) ?? []), Buffer.from(data, 'base64')]);
  };
  cdp.on('Network.requestWillBeSent', ({ request }) => {
    const url = new URL(request.url);
    if (url.host === DATA_HOSTS[0] && request.method !== 'OPTIONS') asked.add(`${request.method} ${url.pathname}`);
    if (url.host !== DATA_HOSTS[1]) return;
    const said = decodeURIComponent((request.postData ?? '').replaceAll('+', ' ').replaceAll(/%(?![0-9a-f]{2})/gi, ''));
    for (const [, name] of said.matchAll(/"collectionId":\s*"([^"]+)"/g)) asked.add(name!);
    for (const [, name] of said.matchAll(/\/documents\/([^/"]+)\/[^"]+"/g)) asked.add(name!);
  });
  cdp.on('Network.responseReceived', ({ requestId, response }) => {
    if (!DATA_HOSTS.includes(new URL(response.url).host)) return;
    // Bytes as they come: a listener's answer never ends while the page is open.
    void cdp.send('Network.streamResourceContent', { requestId }).then(({ bufferedData }) => add(requestId, bufferedData), () => undefined);
  });
  cdp.on('Network.dataReceived', ({ requestId, data }) => add(requestId, data));
  await cdp.send('Network.enable', { maxPostDataSize: 1_000_000 });
  return {
    text: () => [...bodies.values()].map((parts) => Buffer.concat(parts).toString('utf8')).join('\n'),
    asked: () => [...asked].sort(),
    forget: () => {
      bodies = new Map();
      asked.clear();
    },
  };
}

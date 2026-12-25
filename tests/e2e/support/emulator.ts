// Firestore emulator REST helpers for E2E seeding. `Bearer owner` is the emulator's own admin
// bypass token; it has no meaning outside the local emulator.
import { readFileSync } from 'node:fs';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values: FirestoreValue[] } }
  | { mapValue: { fields: Record<string, FirestoreValue> } };

export type FixtureData = Record<string, unknown>;
/** A09: a Google account in the Auth emulator (uid fixed so `access/{uid}` can be seeded). */
export interface FixtureAuthUser {
  readonly uid: string;
  readonly email: string;
  readonly name: string;
}
export interface Fixtures {
  readonly collections: Record<string, Record<string, FixtureData>>;
  readonly auth_users: Record<string, FixtureAuthUser | string>;
}

export interface EmulatorTarget {
  readonly host: string;
  readonly project: string;
}

const OWNER = { Authorization: 'Bearer owner' };

export function emulatorTarget(): EmulatorTarget {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const project = process.env.GCLOUD_PROJECT ?? '';
  if (!host || !project.startsWith('demo-')) {
    throw new Error('Run E2E with `npm run test:e2e` (Firebase emulators on a demo-* project).');
  }
  return { host, project };
}

export function loadFixtures(): Fixtures {
  return JSON.parse(readFileSync(new URL('../fixtures/th-fixtures.json', import.meta.url), 'utf8')) as Fixtures;
}

function toValue(value: unknown): FirestoreValue {
  if (value === null) return { nullValue: null };
  // U03: a stored instant (Timestamp), as the API writes it.
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } };
  if (typeof value === 'object') return { mapValue: { fields: toFields(value as FixtureData) } };
  throw new Error(`Unsupported fixture value: ${typeof value}`);
}

function toFields(data: FixtureData): Record<string, FirestoreValue> {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toValue(value)]));
}

function fromValue(value: FirestoreValue): unknown {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return new Date(value.timestampValue);
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(fromValue);
  return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, fromValue(item)]));
}

function documentUrl({ host, project }: EmulatorTarget, collection: string, id: string): string {
  return `http://${host}/v1/projects/${project}/databases/(default)/documents/${collection}/${encodeURIComponent(id)}`;
}

/** One connection per call: an emulator closes an idle one, and a call that reuses it at that moment fails ("other side closed"). */
function send(url: string, init: { readonly method?: string; readonly headers?: Record<string, string>; readonly body?: string } = {}): Promise<Response> {
  return fetch(url, { ...init, headers: { ...init.headers, connection: 'close' } });
}

async function expectOk(response: Response, action: string): Promise<Response> {
  if (!response.ok) throw new Error(`${action} failed: ${response.status} ${await response.text()}`);
  return response;
}

export async function clearFirestore({ host, project }: EmulatorTarget): Promise<void> {
  const url = `http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`;
  await expectOk(await send(url, { method: 'DELETE' }), 'clear Firestore emulator');
}

export async function writeDocument(target: EmulatorTarget, collection: string, id: string, data: FixtureData) {
  const response = await send(documentUrl(target, collection, id), {
    method: 'PATCH',
    headers: { ...OWNER, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ fields: toFields(data) }),
  });
  await expectOk(response, `seed ${collection}/${id}`);
}

/** Many documents in one commit: the emulator takes writes one at a time, about 0.4 s each late in a full run. */
export async function writeDocuments(target: EmulatorTarget, collection: string, documents: readonly { readonly id: string; readonly data: FixtureData }[]) {
  const root = documentUrl(target, collection, '').replace(/\/[^/]*\/$/, '');
  const response = await send(`${root}:commit`, {
    method: 'POST',
    headers: { ...OWNER, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      writes: documents.map(({ id, data }) => ({ update: { name: `${root.slice(root.indexOf('projects/'))}/${collection}/${id}`, fields: toFields(data) } })),
    }),
  });
  await expectOk(response, `seed ${documents.length} ${collection}`);
}

export async function removeDocument(target: EmulatorTarget, collection: string, id: string): Promise<void> {
  await expectOk(await send(documentUrl(target, collection, id), { method: 'DELETE', headers: OWNER }), `remove ${collection}/${id}`);
}

export async function readDocument(target: EmulatorTarget, collection: string, id: string): Promise<FixtureData> {
  const response = await expectOk(await send(documentUrl(target, collection, id), { headers: OWNER }), `read ${collection}/${id}`);
  const document = (await response.json()) as { fields?: Record<string, FirestoreValue> };
  return fromValue({ mapValue: { fields: document.fields ?? {} } }) as FixtureData;
}

/** A09: the Auth emulator of the same demo project (`FIREBASE_AUTH_EMULATOR_HOST`). */
function authHost(): string {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) throw new Error('Run E2E with `npm run test:e2e` (the Auth emulator is part of the e2e profile).');
  return host;
}

export function fixtureAuthUsers(): FixtureAuthUser[] {
  return Object.values(loadFixtures().auth_users).filter((user): user is FixtureAuthUser => typeof user === 'object');
}

export async function clearAuthUsers({ project }: EmulatorTarget): Promise<void> {
  await expectOk(await send(`http://${authHost()}/emulator/v1/projects/${project}/accounts`, { method: 'DELETE' }), 'clear Auth emulator');
}

/**
 * Google accounts with fixed UIDs; the emulator's sign-in window lists them, and picking one signs in
 * as that UID (the Google subject is the account's provider raw ID).
 */
export async function createAuthUsers({ project }: EmulatorTarget, users: readonly FixtureAuthUser[]): Promise<void> {
  const response = await send(`http://${authHost()}/identitytoolkit.googleapis.com/v1/projects/${project}/accounts:batchCreate`, {
    method: 'POST',
    headers: { ...OWNER, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      users: users.map((user) => ({
        localId: user.uid,
        email: user.email,
        emailVerified: true,
        displayName: user.name,
        providerUserInfo: [{ providerId: 'google.com', rawId: `google-${user.uid}`, email: user.email, displayName: user.name }],
      })),
    }),
  });
  await expectOk(response, 'create Auth emulator accounts');
  const body = (await response.json()) as { error?: unknown[] };
  if ((body.error ?? []).length > 0) throw new Error(`create Auth emulator accounts: ${JSON.stringify(body.error)}`);
}

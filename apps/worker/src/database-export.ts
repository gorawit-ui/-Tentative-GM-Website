// FU-89 (D-TP-80, Part 6 §6.13) — Firestore's own export to the private backup bucket, through its Admin REST API:
// start one, ask how it is going, list those there are. Nothing here can import, restore or delete: the worker's
// account has no such right either. Tests point `apiBaseUrl` at a fake on 127.0.0.1.
// Every failure is worth another try (a missing right may be there in an hour); the job's attempts are bounded.
import { isTimeout } from './provider-http';
import { JobFailed } from './scheduled-work';

export const FIRESTORE_ADMIN_BASE_URL = 'https://firestore.googleapis.com';
export const DEFAULT_EXPORT_TIMEOUT_MS = 30_000;
/** Operations looked through before starting one; Google keeps finished ones for a while. */
const PAGE_SIZE = 100;
const MAX_PAGES = 5;

export interface ExportConfig {
  readonly apiBaseUrl: string;
  readonly projectId: string;
  readonly bucket: string;
  /** A current OAuth access token of the worker's own service account; never logged. */
  readonly accessToken: () => Promise<string>;
  readonly timeoutMs: number;
}

export interface ExportOperation {
  readonly name: string;
  readonly state: 'running' | 'done' | 'failed';
  /** Under the bucket: `firestore/2027-01-11-1`. Absent = not a copy to this bucket (an import, or somewhere else). */
  readonly prefix?: string;
}

export interface DatabaseExports {
  /** `prefix` under the backup bucket; `snapshotAt` a whole minute that is over, at most an hour ago. */
  start(prefix: string, snapshotAt: number): Promise<ExportOperation>;
  get(name: string): Promise<ExportOperation>;
  /** Exports and imports of the database; index builds are left out. */
  list(): Promise<readonly ExportOperation[]>;
}

interface StoredOperation {
  readonly name?: unknown;
  readonly done?: unknown;
  readonly error?: unknown;
  readonly metadata?: { readonly '@type'?: unknown; readonly operationState?: unknown; readonly outputUriPrefix?: unknown };
}

const COPIES = /\.(?:Export|Import)DocumentsMetadata$/;

export function databaseExports(config: ExportConfig): DatabaseExports {
  const database = `projects/${config.projectId}/databases/(default)`;
  const base = config.apiBaseUrl.replace(/\/+$/, '');
  const root = `gs://${config.bucket}/`;

  async function call(method: 'GET' | 'POST', path: string, body?: object): Promise<Record<string, unknown>> {
    let token: string;
    try {
      token = await config.accessToken();
    } catch {
      throw new JobFailed('EXPORT_AUTH_UNAVAILABLE');
    }
    let response: Response;
    try {
      response = await fetch(`${base}/v1/${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      if (response.ok) return (await response.json()) as Record<string, unknown>;
    } catch (error) {
      throw new JobFailed(isTimeout(error) ? 'EXPORT_TIMEOUT' : 'EXPORT_NO_ANSWER');
    }
    // The text of a refusal names the project and the account: the status is enough.
    throw new JobFailed(`EXPORT_HTTP_${response.status}`);
  }

  function operationOf(stored: StoredOperation): ExportOperation {
    // Only an operation of this database is ever asked for again.
    if (typeof stored.name !== 'string' || !stored.name.startsWith(`${database}/operations/`) || !/^[\w-]+$/.test(stored.name.slice(`${database}/operations/`.length))) throw new JobFailed('EXPORT_BAD_ANSWER');
    const { operationState: state, outputUriPrefix: uri } = stored.metadata ?? {};
    const failed = stored.error !== undefined || state === 'FAILED' || state === 'CANCELLED';
    return {
      name: stored.name,
      state: stored.done !== true ? 'running' : failed ? 'failed' : 'done',
      ...(typeof uri === 'string' && uri.startsWith(root) ? { prefix: uri.slice(root.length) } : {}),
    };
  }

  return {
    start: async (prefix, snapshotAt) => operationOf(await call('POST', `${database}:exportDocuments`, { outputUriPrefix: `${root}${prefix}`, snapshotTime: new Date(snapshotAt).toISOString() })),
    get: async (name) => operationOf(await call('GET', name)),
    async list() {
      const found: ExportOperation[] = [];
      let token = '';
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const body = await call('GET', `${database}/operations?pageSize=${PAGE_SIZE}${token === '' ? '' : `&pageToken=${encodeURIComponent(token)}`}`);
        const operations = Array.isArray(body.operations) ? (body.operations as StoredOperation[]) : [];
        found.push(...operations.filter(({ metadata }) => typeof metadata?.['@type'] === 'string' && COPIES.test(metadata['@type'])).map(operationOf));
        token = typeof body.nextPageToken === 'string' ? body.nextPageToken : '';
        if (token === '') return found;
      }
      // Not all of them seen: one may be running, so none is started.
      throw new JobFailed('EXPORT_LIST_TOO_LONG');
    },
  };
}

export interface BackupTarget {
  readonly projectId: string;
  readonly bucket: string;
}

const BUCKET_NAME = /^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/;

/**
 * `GM_BACKUP_BUCKET`: the private bucket of the copies, by name; unset = this worker makes none. The database copied is
 * the one the worker itself reads: `GOOGLE_CLOUD_PROJECT` names it for both. Never from an emulator.
 */
export function resolveBackupTarget(env: Readonly<Record<string, string | undefined>>): BackupTarget | undefined {
  const bucket = env.GM_BACKUP_BUCKET;
  if (bucket === undefined) return undefined;
  if (!BUCKET_NAME.test(bucket)) throw new Error('GM_BACKUP_BUCKET must be a bucket name, without gs:// or a path');
  if (env.FIRESTORE_EMULATOR_HOST !== undefined) throw new Error('GM_BACKUP_BUCKET must not be set with the emulators');
  const projectId = env.GOOGLE_CLOUD_PROJECT ?? '';
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) throw new Error('GM_BACKUP_BUCKET needs GOOGLE_CLOUD_PROJECT: the project of this database');
  return { projectId, bucket };
}

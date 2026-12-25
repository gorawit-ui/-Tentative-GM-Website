// FU-89 — the part of the Firestore Admin REST API the daily copy uses (start an export, ask for one, list them), on
// 127.0.0.1 and never the real one. It follows the shapes of google/firestore/admin/v1 (firestore_admin.proto,
// operation.proto). A started export runs until the test says how it ended.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeOperation {
  readonly name: string;
  done?: boolean;
  error?: { readonly code: number; readonly message: string };
  readonly metadata: { readonly '@type': string; readonly outputUriPrefix?: string; readonly snapshotTime?: string; operationState: string };
}

/** `lost`: the export starts, its answer never arrives. */
export type FakeAnswer = { readonly kind: 'http'; readonly status: number } | { readonly kind: 'lost' };

export interface FakeFirestoreAdmin {
  /** `http://127.0.0.1:<port>` — instead of https://firestore.googleapis.com. */
  readonly apiBaseUrl: string;
  readonly operations: FakeOperation[];
  readonly calls: { readonly method: string; readonly path: string; readonly authorization: string | undefined }[];
  /** For the next calls with this method (POST = start, GET = list and look), in order; then normal again. */
  answer(method: 'GET' | 'POST', ...answers: FakeAnswer[]): void;
  finish(state: 'SUCCESSFUL' | 'FAILED' | 'CANCELLED', index?: number): void;
  /** Somebody else's operation. */
  add(kind: 'Export' | 'Import' | 'Index', state: string, uri?: string): void;
  reset(): void;
  close(): Promise<void>;
}

export async function startFakeFirestoreAdmin(projectId: string): Promise<FakeFirestoreAdmin> {
  const root = `/v1/projects/${projectId}/databases/(default)`;
  const operations: FakeOperation[] = [];
  const calls: { method: string; path: string; authorization: string | undefined }[] = [];
  let queues: Partial<Record<string, FakeAnswer[]>> = {};
  let sequence = 0;
  const create = (type: string, state: string, uri?: string, snapshotTime?: string): FakeOperation => {
    sequence += 1;
    const operation: FakeOperation = {
      name: `projects/${projectId}/databases/(default)/operations/Op${sequence}-x_`,
      metadata: { '@type': `type.googleapis.com/google.firestore.admin.v1.${type}`, operationState: state, ...(uri === undefined ? {} : { outputUriPrefix: uri }), ...(snapshotTime === undefined ? {} : { snapshotTime }) },
      ...(['SUCCESSFUL', 'FAILED', 'CANCELLED'].includes(state) ? { done: true } : {}),
    };
    operations.push(operation);
    return operation;
  };
  const server: Server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const url = new URL(request.url ?? '/', 'http://fake');
      const path = decodeURI(url.pathname);
      calls.push({ method: request.method ?? '', path: `${path}${url.search}`, authorization: request.headers.authorization });
      const answer = queues[request.method ?? '']?.shift();
      const json = (status: number, body: object) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      if (answer?.kind === 'http') return json(answer.status, { error: { code: answer.status, message: `gm-worker@${projectId} may not do this`, status: 'X' } });
      if (request.method === 'POST' && path === `${root}:exportDocuments`) {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { outputUriPrefix: string; snapshotTime: string };
        const operation = create('ExportDocumentsMetadata', 'PROCESSING', body.outputUriPrefix, body.snapshotTime);
        if (answer?.kind === 'lost') return response.destroy();
        return json(200, operation);
      }
      if (request.method === 'GET' && path === `${root}/operations`) {
        // Pages of two, so that a second page is always looked at.
        const start = Number(url.searchParams.get('pageToken') ?? 0);
        return json(200, { ...(operations.length === 0 ? {} : { operations: operations.slice(start, start + 2) }), ...(start + 2 < operations.length ? { nextPageToken: String(start + 2) } : {}) });
      }
      const found = operations.find(({ name }) => path === `/v1/${name}`);
      return found === undefined ? json(404, { error: { code: 404 } }) : json(200, found);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    apiBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    operations,
    calls,
    answer: (method, ...answers) => {
      queues[method] = answers;
    },
    finish: (state, index = operations.length - 1) => {
      const operation = operations[index]!;
      operation.done = true;
      operation.metadata.operationState = state;
      if (state !== 'SUCCESSFUL') operation.error = { code: 13, message: 'told to fail' };
    },
    add: (kind, state, uri) => {
      create(kind === 'Index' ? 'IndexOperationMetadata' : `${kind}DocumentsMetadata`, state, uri);
    },
    reset: () => {
      operations.length = 0;
      calls.length = 0;
      queues = {};
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

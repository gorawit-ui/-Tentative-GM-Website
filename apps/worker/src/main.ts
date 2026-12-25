// gm-worker entrypoint (Cloud Run, IAM-only; locally against the emulators with `npm run dev`).
// A02: the tick (one Scheduler job in prod, manual tick in dev) and outbox tasks. Notifications use
// the local or disabled adapter only: A07's Slack adapter is wired after P7-ADMIN-03 (FU-33), A08's
// Gmail adapter after P7-ADMIN-02 (FU-34). `GM_WEB_BASE_URL` is where message links point (P7-INFRA-01 sets the real
// domain). D-A07-8: dev and local notify only the `GM_NOTIFY_SANDBOX` list (Slack IDs / company e-mails;
// none = nobody), prod has no list. Credentials come from the runtime; nothing here creates cloud
// resources. Not imported by tests.
import { randomUUID } from 'node:crypto';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { transactionPeopleDirectory, transactionRoutingDirectory } from '@gm/api/directories';
import { notificationAdapter, sandboxAdapter } from './adapters';
import { DEFAULT_EXPORT_TIMEOUT_MS, FIRESTORE_ADMIN_BASE_URL, resolveBackupTarget } from './database-export';
import type { WorkerDeps } from './deps';
import { adminWorkerStore } from './firestore-store';
import { createWorkerHandler, workerOperations } from './http';
import { workerJobHandlers } from './jobs/index';
import { consoleWorkerLogger } from './log';
import { resolveNotificationMode, resolveSandboxRecipients, resolveWebBaseUrl, resolveWorkerEnvironment } from './notification-mode';
import { startServer } from './server';

const notificationMode = resolveNotificationMode(process.env.GM_NOTIFICATION_ADAPTER);
const webBaseUrl = resolveWebBaseUrl(process.env.GM_WEB_BASE_URL);
const sandbox = resolveSandboxRecipients(resolveWorkerEnvironment(process.env.GM_ENVIRONMENT), process.env.GM_NOTIFY_SANDBOX);
const adapter = notificationAdapter(notificationMode, consoleWorkerLogger, { webBaseUrl });
const backupTarget = resolveBackupTarget(process.env);
console.info(`gm-worker notification adapter: ${notificationMode}; daily backup: ${backupTarget === undefined ? 'off' : 'on'}`);
const db = getFirestore(initializeApp());
// FU-89: the worker's own service account asks for the copy; the answer to who it is comes from the runtime.
const backup =
  backupTarget === undefined
    ? undefined
    : { ...backupTarget, apiBaseUrl: FIRESTORE_ADMIN_BASE_URL, timeoutMs: DEFAULT_EXPORT_TIMEOUT_MS, accessToken: async () => (await applicationDefault().getAccessToken()).access_token };
const deps: WorkerDeps = {
  store: adminWorkerStore(db),
  adapter: sandbox === undefined ? adapter : sandboxAdapter(adapter, sandbox),
  now: () => Date.now(),
  newLeaseId: () => randomUUID(),
  log: consoleWorkerLogger,
  // Y02: no Trello here, so no `trello_sync` handler: the adapter comes with Y05 (the API leaves no such job until then).
  // A03 auto-close, A05 stale + presence reset; M04 digest; FU-89 backup; the rest arrive with their tasks (B15 renewal…).
  jobHandlers: workerJobHandlers({ peopleDirectory: transactionPeopleDirectory(), routingDirectory: transactionRoutingDirectory() }, undefined, backup),
};
startServer({
  name: 'gm-worker',
  handler: createWorkerHandler({ notificationMode, operations: workerOperations(deps), log: consoleWorkerLogger }),
  defaultPort: 8788,
});

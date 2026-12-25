// A09 — Firebase for the web app: the emulators in a local build, the named project in a deployed one
// (config.ts, FU-37). Auth keeps the signed-in user in IndexedDB like any Firebase web app;
// Firestore keeps nothing on the device (memory cache only — CLAUDE.md “no private PWA cache”), and
// logout clears the rest (device.ts).
import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache } from 'firebase/firestore';
import { resolveWebConfig, type WebEnv } from './config';

export const webConfig = resolveWebConfig(import.meta.env as WebEnv);

const app = initializeApp({
  apiKey: webConfig.apiKey,
  projectId: webConfig.projectId,
  authDomain: webConfig.authDomain,
});

export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
export const db = initializeFirestore(app, { localCache: memoryLocalCache() });

const { emulators } = webConfig;
if (emulators !== undefined) {
  // No emulator banner over the page (it would cover the bottom navigation).
  connectAuthEmulator(auth, emulators.authUrl, { disableWarnings: true });
  connectFirestoreEmulator(db, emulators.firestore.host, emulators.firestore.port);
}

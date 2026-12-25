// FU-37 — before every web build: the settings are checked here, so a wrong or half-filled one stops the
// build instead of a blank page in front of people (config.ts reads them again in the browser).
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { resolveWebConfig } from './src/config';

try {
  const { environment, projectId } = resolveWebConfig(loadEnv('production', fileURLToPath(new URL('.', import.meta.url)), 'VITE_'));
  console.info(`web build: ${environment}, project ${projectId}`);
} catch (error) {
  console.error(`web build stopped: ${error instanceof Error ? error.message : 'the settings cannot be read'}`);
  process.exitCode = 1;
}

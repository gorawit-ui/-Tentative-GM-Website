import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Which project the build is for: `gm-build.json`, read before a deploy (scripts/lib/hosting-build.mjs), never published. */
function buildNote(): Plugin {
  let note = {};
  return {
    name: 'gm-build-note',
    apply: 'build',
    configResolved({ env }) {
      note = { environment: env.VITE_GM_ENVIRONMENT?.trim() || 'local', project_id: env.VITE_GM_FIREBASE_PROJECT_ID?.trim() || 'demo-gm-local' };
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'gm-build.json', source: `${JSON.stringify(note)}\n` });
    },
  };
}

// Loopback only; strict ports so dev/E2E never silently move to another port.
// A09: Tailwind v4 through its Vite plugin; the entry (src/styles/app.css) is P1 with @config.
export default defineConfig({
  plugins: [react(), tailwindcss(), buildNote()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});

import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Built into node_modules/.tmp, never committed: the lab is only for the browser tests.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss()],
  build: { outDir: fileURLToPath(new URL('../../../node_modules/.tmp/card-lab', import.meta.url)), emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
});

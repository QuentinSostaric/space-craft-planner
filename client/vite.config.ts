import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootPackageJson = JSON.parse(
  readFileSync(resolve(__dirname, '../package.json'), 'utf8'),
) as { version?: string };
const appVersion = rootPackageJson.version ?? '0.0.0';

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    // Keep each release outside stale asset fallback entries cached by the CDN.
    assetsDir: `assets/${appVersion}`,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        quest: resolve(__dirname, 'quest.html'),
        hudEditor: resolve(__dirname, 'hud-editor.html'),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined;
          }

          if (
            id.includes('node_modules/primereact/') ||
            id.includes('node_modules/primeicons/')
          ) {
            return 'prime-vendor';
          }

          if (id.includes('node_modules/chart.js/')) {
            return 'charts';
          }

          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }

          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    // Tailscale access: the machine's MagicDNS name and any tailnet FQDN.
    allowedHosts: ['qcomputer', '.ts.net'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8788',
        changeOrigin: true,
      },
    },
  },
});

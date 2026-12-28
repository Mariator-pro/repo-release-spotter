import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import { bundledFiles } from './scripts/licenses.ts';

const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string };

// The original host stays, as the server compares it with the origin. Safari keeps no secure cookie from
// http://localhost, so only here the login gets a plain one. One left on localhost by a
// built version does not count.
const forward = (port: number): ProxyOptions => ({
  target: `http://127.0.0.1:${port}`,
  changeOrigin: false,
  configure: (proxy) => {
    proxy.on('proxyReq', (req) => {
      const cookie = req.getHeader('cookie');
      if (typeof cookie === 'string') req.setHeader('cookie', cookie.replace(/__Host-spotter=[^;]*;?\s*/g, '').replace('dev-spotter=', '__Host-spotter='));
    });
    proxy.on('proxyRes', (res) => {
      const set = res.headers['set-cookie'];
      if (set) res.headers['set-cookie'] = set.map((c) => c.replace('__Host-spotter=', 'dev-spotter=').replace('; Secure', ''));
    });
  },
});

// In development the API server runs inside Vite on a free port, with its data in data/ and the login
// "admin" / "development-only"; Vite forwards /api to it.
function apiServer(): Plugin {
  let close = async () => {};
  return {
    name: 'spotter-api',
    apply: 'serve',
    async config() {
      const { start } = await import('./src/server/start.ts');
      const s = await start({
        dataDir: resolve(import.meta.dirname, 'data'),
        port: 0,
        host: '127.0.0.1',
        user: process.env.SPOTTER_USER || 'admin',
        password: process.env.SPOTTER_PASSWORD || 'development-only',
        ...(process.env.GITHUB_TOKEN ? { githubToken: process.env.GITHUB_TOKEN } : {}),
        ...(process.env.NTFY_TOKEN ? { ntfyToken: process.env.NTFY_TOKEN } : {}),
        licensesFile: resolve(import.meta.dirname, 'dist', 'THIRD_PARTY_LICENSES.txt'),
        log: console.log,
      });
      close = s.close;
      return { server: { proxy: { '/api/': forward(s.port) } } };
    },
    configureServer(server) {
      server.httpServer?.once('close', () => void close());
    },
  };
}

export default defineConfig({
  root: 'src/ui',
  plugins: [react(), tailwindcss(), apiServer(), bundledFiles()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: '../../dist/ui', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});

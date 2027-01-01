import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function refreshDataPlugin() {
  return {
    name: 'refresh-market-data',
    configureServer(server: {
      middlewares: {
        use: (
          route: string,
          handler: (
            req: { method?: string },
            res: {
              statusCode: number;
              setHeader: (k: string, v: string) => void;
              end: (body: string) => void;
            },
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use('/api/refresh-data', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }
        const child = spawn(
          process.execPath,
          ['-e', "import('./scripts/fetch-data.mjs').then(m=>m.fetchAndSaveMarketData()).then(()=>import('./scripts/generate-report.mjs'))"],
          {
            cwd: process.cwd(),
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        );
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => {
          stdout += chunk.toString();
        });
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('close', (code) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          if (code === 0) {
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, message: stdout.trim() }));
          } else {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: stderr.trim() || stdout.trim() || `Exit code ${code}` }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), refreshDataPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        'ai-prediction': path.resolve(__dirname, 'ai-prediction/index.html'),
        'fear-greed-signals': path.resolve(__dirname, 'fear-greed-signals/index.html'),
        'asset-allocation': path.resolve(__dirname, 'asset-allocation/index.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});

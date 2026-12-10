import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

function tabletDebugLoggerPlugin(): Plugin {
  const logFile = path.resolve(__dirname, 'tablet-debug.log');
  return {
    name: 'tablet-debug-logger',
    configureServer(server) {
      fs.writeFileSync(
        logFile,
        `=== OKIPOS Tablet Debug Log started ${new Date().toISOString()} ===\n`,
        'utf8'
      );
      server.middlewares.use('/__debug_log', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk.toString();
          });
          req.on('end', () => {
            try {
              const entry = JSON.parse(body);
              const line = `[${entry.ts || new Date().toISOString()}] [${entry.category || 'LOG'}] ${entry.message || ''}${
                entry.data !== undefined ? ' | ' + JSON.stringify(entry.data) : ''
              }\n`;
              fs.appendFileSync(logFile, line, 'utf8');
              console.log(line.trimEnd());
            } catch {
              fs.appendFileSync(logFile, `[RAW] ${body}\n`, 'utf8');
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end('{"ok":true}');
          });
          return;
        }
        res.statusCode = 405;
        res.end();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), tabletDebugLoggerPlugin()],
  server: {
    host: true,
    port: 5173,
    open: false,
  },
});

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';
import { loadConfig } from './config.js';
import { initSchema, openDatabase } from './db.js';
import { sendJson, sendText } from './http.js';
import { handleAdminRoute } from './routes-admin.js';
import { handlePublicRoute } from './routes-public.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function serveStaticFile(res, relPath, isHtml = false) {
  const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, normalized);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    sendText(res, 404, 'Not found');
    return;
  }
  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    sendText(res, 200, data, contentType, isHtml);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

export function createAppServer(config, dbBundle) {
  const { db, transaction } = dbBundle;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);

      if (await handlePublicRoute(req, res, pathname, { config, db, transaction })) {
        return;
      }
      if (await handleAdminRoute(req, res, pathname, { config, db, transaction })) {
        return;
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        if (pathname === '/' || pathname === '/index.html') {
          await serveStaticFile(res, 'index.html', true);
          return;
        }
        if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
          await serveStaticFile(res, 'admin.html', true);
          return;
        }
        if (pathname.startsWith('/styles/') || pathname.startsWith('/js/')) {
          await serveStaticFile(res, pathname.slice(1), false);
          return;
        }
      }

      sendJson(res, 404, { error: 'Not found.' });
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error.' });
      } else {
        res.end();
      }
    }
  });
}

export function bootstrap(rawEnv = process.env, { readEnvFile = true } = {}) {
  const config = loadConfig(rawEnv, { readEnvFile });
  const dbBundle = openDatabase(config.dbPath);

  let defaultPwSalt = '';
  let defaultPwHash = '';
  if (config.defaultInitialPassword) {
    const hashed = hashPassword(config.defaultInitialPassword);
    defaultPwSalt = hashed.saltHex;
    defaultPwHash = hashed.hashHex;
  }
  initSchema(dbBundle.db, { defaultPwSalt, defaultPwHash });

  const server = createAppServer(config, dbBundle);
  return { config, dbBundle, server };
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  let app;
  try {
    app = bootstrap(process.env, { readEnvFile: true });
  } catch (err) {
    console.error(`[startup] ${err.message}`);
    process.exit(1);
  }

  const { config, dbBundle, server } = app;
  server.listen(config.port, config.bindHost, () => {
    console.log(
      `[secret-santa] Listening on http://${config.bindHost}:${config.port} (trustProxy=${config.trustProxy})`
    );
  });

  const shutdown = (signal) => {
    console.log(`[secret-santa] Received ${signal}, shutting down...`);
    server.close(() => {
      dbBundle.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

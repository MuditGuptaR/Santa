import fs from 'node:fs';
import path from 'node:path';

const WEAK_ADMIN_PASSWORDS = new Set([
  'changemeadmin123',
  'changeme',
  'admin',
  'admin123',
  'admin1234567',
  'password',
  'password1234',
  '123456789012',
  'secretsanta',
  'secretsanta123',
]);

export function readDotEnvFile(envPath = path.resolve(process.cwd(), '.env')) {
  const loaded = {};
  if (!fs.existsSync(envPath)) return loaded;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    loaded[key] = val;
  }
  return loaded;
}

export function loadConfig(rawEnv = process.env, { readEnvFile = false, envPath } = {}) {
  const env = readEnvFile ? { ...readDotEnvFile(envPath), ...rawEnv } : { ...rawEnv };

  const adminPassword = String(env.ADMIN_PASSWORD || '').trim();
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error(
      'ADMIN_PASSWORD is required and must be at least 12 characters long. Set it in .env or the environment.'
    );
  }
  if (WEAK_ADMIN_PASSWORDS.has(adminPassword.toLowerCase())) {
    throw new Error('ADMIN_PASSWORD matches a weak placeholder. Choose a unique strong password.');
  }

  const port = Number.parseInt(String(env.PORT || '3090'), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${env.PORT}`);
  }

  const cookieSecureRaw = String(env.COOKIE_SECURE || 'auto').trim().toLowerCase();
  const cookieSecureMode =
    cookieSecureRaw === 'true' || cookieSecureRaw === 'false' || cookieSecureRaw === 'auto'
      ? cookieSecureRaw
      : 'auto';

  let publicOrigin = '';
  if (env.PUBLIC_ORIGIN && String(env.PUBLIC_ORIGIN).trim()) {
    const parsed = new URL(String(env.PUBLIC_ORIGIN).trim());
    publicOrigin = parsed.origin;
  }

  const bindHost = String(env.BIND_HOST || env.BIND_ADDR || '127.0.0.1').trim();
  const dbPath = String(env.DB_PATH || path.resolve(process.cwd(), 'data', 'portal.db')).trim();
  const defaultInitialPassword = String(env.DEFAULT_INITIAL_PASSWORD || '').trim();
  const trustProxy = String(env.TRUST_PROXY || 'false').trim().toLowerCase() === 'true';

  return Object.freeze({
    port,
    bindHost,
    dbPath,
    adminPassword,
    defaultInitialPassword,
    trustProxy,
    cookieSecureMode,
    publicOrigin,
  });
}

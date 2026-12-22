import crypto from 'node:crypto';

export const PARTICIPANT_COOKIE = 'santa_session';
export const ADMIN_COOKIE = 'santa_admin_session';

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const MAX_PHONE_OR_ADMIN_FAILS = 5;
const MAX_IP_FAILS = 10;
const TEMP_PW_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
const DUMMY_HASH = crypto
  .scryptSync('dummy-timing-equalizer', Buffer.from(DUMMY_SALT, 'hex'), SCRYPT_KEYLEN, SCRYPT_OPTS)
  .toString('hex');

export function hashPassword(plain, saltHex = null) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(plain), salt, SCRYPT_KEYLEN, SCRYPT_OPTS);
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex'),
  };
}

export function verifyPassword(plain, saltHex, hashHex) {
  if (!saltHex || !hashHex) return false;
  const { hashHex: computed } = hashPassword(plain, saltHex);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(hashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function equalStringsConstantTime(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  const maxLen = Math.max(bufA.length, bufB.length, 1);
  const paddedA = Buffer.alloc(maxLen);
  const paddedB = Buffer.alloc(maxLen);
  bufA.copy(paddedA);
  bufB.copy(paddedB);
  return crypto.timingSafeEqual(paddedA, paddedB) && bufA.length === bufB.length;
}

export function generateInitialPassword() {
  let left = '';
  let right = '';
  for (let i = 0; i < 5; i += 1) {
    left += TEMP_PW_ALPHABET[crypto.randomInt(0, TEMP_PW_ALPHABET.length)];
    right += TEMP_PW_ALPHABET[crypto.randomInt(0, TEMP_PW_ALPHABET.length)];
  }
  return `${left}-${right}`;
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function buildCookieHeader(name, value, { path = '/', secure = false, maxAgeSec = 604800 } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function pruneExpiredSessions(db, now = Date.now()) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
}

export function createSession(db, role, participantId = null, now = Date.now()) {
  pruneExpiredSessions(db, now);
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sessions (token_hash, role, participant_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, role, participantId, expiresAt, now);
  return { rawToken, expiresAt };
}

export function deleteSession(db, rawToken) {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
}

export function revokeParticipantSessions(db, participantId) {
  db.prepare("DELETE FROM sessions WHERE role = 'participant' AND participant_id = ?").run(
    participantId
  );
}

export function resolveSession(db, rawToken, expectedRole, now = Date.now()) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      'SELECT token_hash, role, participant_id, expires_at FROM sessions WHERE token_hash = ?'
    )
    .get(tokenHash);
  if (!row || row.role !== expectedRole || row.expires_at <= now) {
    if (row && row.expires_at <= now) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    return null;
  }

  if (expectedRole === 'admin') {
    return { role: 'admin', participantId: null, tokenHash };
  }

  const participant = db
    .prepare(
      'SELECT id, phone, active, must_reset_password, included_in_draw, name FROM participants WHERE id = ?'
    )
    .get(row.participant_id);
  if (!participant || participant.active !== 1) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    role: 'participant',
    participantId: participant.id,
    phone: participant.phone,
    name: participant.name,
    mustResetPassword: participant.must_reset_password === 1,
    tokenHash,
  };
}

export function checkLockout(db, bucketKey, now = Date.now()) {
  const row = db
    .prepare('SELECT fail_count, window_start, locked_until FROM auth_attempts WHERE bucket_key = ?')
    .get(bucketKey);
  if (!row) return { locked: false, retryAfterSec: 0 };
  if (row.locked_until > now) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((row.locked_until - now) / 1000)),
    };
  }
  if (now - row.window_start > LOCKOUT_WINDOW_MS) {
    db.prepare('DELETE FROM auth_attempts WHERE bucket_key = ?').run(bucketKey);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailure(db, bucketKey, maxFails, now = Date.now()) {
  const row = db
    .prepare('SELECT fail_count, window_start, locked_until FROM auth_attempts WHERE bucket_key = ?')
    .get(bucketKey);
  if (!row || now - row.window_start > LOCKOUT_WINDOW_MS) {
    const lockedUntil = maxFails <= 1 ? now + LOCKOUT_WINDOW_MS : 0;
    db.prepare(
      'INSERT OR REPLACE INTO auth_attempts (bucket_key, fail_count, window_start, locked_until) VALUES (?, ?, ?, ?)'
    ).run(bucketKey, 1, now, lockedUntil);
    return;
  }
  const failCount = row.fail_count + 1;
  const lockedUntil = failCount >= maxFails ? now + LOCKOUT_WINDOW_MS : row.locked_until;
  db.prepare(
    'UPDATE auth_attempts SET fail_count = ?, locked_until = ? WHERE bucket_key = ?'
  ).run(failCount, lockedUntil, bucketKey);
}

export function clearFailures(db, bucketKey) {
  db.prepare('DELETE FROM auth_attempts WHERE bucket_key = ?').run(bucketKey);
}

export function authenticateParticipant(db, phone, password, clientIp, now = Date.now()) {
  const ipBucket = `user:ip:${clientIp}`;
  const phoneBucket = `user:phone:${phone}`;

  const ipLock = checkLockout(db, ipBucket, now);
  if (ipLock.locked) return { status: 'locked', retryAfterSec: ipLock.retryAfterSec };

  const phoneLock = checkLockout(db, phoneBucket, now);
  if (phoneLock.locked) return { status: 'locked', retryAfterSec: phoneLock.retryAfterSec };

  const row = db
    .prepare(
      'SELECT id, phone, pw_salt, pw_hash, active, must_reset_password, name FROM participants WHERE phone = ?'
    )
    .get(phone);

  if (!row || row.active !== 1) {
    verifyPassword(password, DUMMY_SALT, DUMMY_HASH);
    recordFailure(db, ipBucket, MAX_IP_FAILS, now);
    recordFailure(db, phoneBucket, MAX_PHONE_OR_ADMIN_FAILS, now);
    return { status: 'invalid' };
  }

  const ok = verifyPassword(password, row.pw_salt, row.pw_hash);
  if (!ok) {
    recordFailure(db, ipBucket, MAX_IP_FAILS, now);
    recordFailure(db, phoneBucket, MAX_PHONE_OR_ADMIN_FAILS, now);
    return { status: 'invalid' };
  }

  clearFailures(db, phoneBucket);
  const { rawToken } = createSession(db, 'participant', row.id, now);
  return {
    status: row.must_reset_password === 1 ? 'reset_required' : 'ok',
    token: rawToken,
    participant: {
      id: row.id,
      phone: row.phone,
      name: row.name,
      mustResetPassword: row.must_reset_password === 1,
    },
  };
}

export function authenticateAdmin(db, password, expectedPassword, clientIp, now = Date.now()) {
  const ipBucket = `admin:ip:${clientIp}`;
  const lock = checkLockout(db, ipBucket, now);
  if (lock.locked) return { status: 'locked', retryAfterSec: lock.retryAfterSec };

  if (!equalStringsConstantTime(password, expectedPassword)) {
    recordFailure(db, ipBucket, MAX_PHONE_OR_ADMIN_FAILS, now);
    return { status: 'invalid' };
  }

  clearFailures(db, ipBucket);
  const { rawToken } = createSession(db, 'admin', null, now);
  return { status: 'ok', token: rawToken };
}

export function completePasswordReset(db, transaction, participantId, newPassword, confirmPassword, now = Date.now()) {
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    return { ok: false, status: 400, error: 'New password must be between 8 and 128 characters.' };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, status: 400, error: 'Passwords do not match.' };
  }

  const row = db
    .prepare('SELECT id, phone, pw_salt, pw_hash FROM participants WHERE id = ? AND active = 1')
    .get(participantId);
  if (!row) {
    return { ok: false, status: 404, error: 'Participant not found.' };
  }

  const digitsOnly = newPassword.replace(/\D+/g, '');
  if (newPassword.trim() === row.phone || digitsOnly === row.phone) {
    return { ok: false, status: 400, error: 'Password cannot be your phone number.' };
  }
  if (verifyPassword(newPassword, row.pw_salt, row.pw_hash)) {
    return { ok: false, status: 400, error: 'Choose a new password different from your temporary password.' };
  }

  const { saltHex, hashHex } = hashPassword(newPassword);
  const freshToken = transaction(() => {
    db.prepare(
      'UPDATE participants SET pw_salt = ?, pw_hash = ?, must_reset_password = 0 WHERE id = ?'
    ).run(saltHex, hashHex, participantId);
    revokeParticipantSessions(db, participantId);
    return createSession(db, 'participant', participantId, now).rawToken;
  });

  return { ok: true, token: freshToken };
}

export function getDefaultPasswordHash(db) {
  const saltRow = db.prepare("SELECT value FROM settings WHERE key = 'default_pw_salt'").get();
  const hashRow = db.prepare("SELECT value FROM settings WHERE key = 'default_pw_hash'").get();
  if (!saltRow?.value || !hashRow?.value) return null;
  return { saltHex: saltRow.value, hashHex: hashRow.value };
}

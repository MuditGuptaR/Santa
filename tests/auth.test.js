import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  authenticateAdmin,
  authenticateParticipant,
  completePasswordReset,
  hashPassword,
  resolveSession,
  revokeParticipantSessions,
  verifyPassword,
} from '../src/auth.js';
import { initSchema, openDatabase } from '../src/db.js';

function makeDb() {
  const bundle = openDatabase(':memory:');
  initSchema(bundle.db);
  return bundle;
}

test('scrypt hashes and verifies passwords with unique salts', () => {
  const a = hashPassword('MySecretPass1');
  const b = hashPassword('MySecretPass1');
  assert.notEqual(a.saltHex, b.saltHex);
  assert.equal(verifyPassword('MySecretPass1', a.saltHex, a.hashHex), true);
  assert.equal(verifyPassword('WrongPass', a.saltHex, a.hashHex), false);
});

test('participant reset gate blocks reuse of temp password and phone, rotates session', () => {
  const { db, transaction, close } = makeDb();
  try {
    const pw = hashPassword('Temp-1234');
    const info = db
      .prepare('INSERT INTO participants (phone, pw_salt, pw_hash, must_reset_password) VALUES (?, ?, ?, 1)')
      .run('9876543210', pw.saltHex, pw.hashHex);
    const id = Number(info.lastInsertRowid);

    const login = authenticateParticipant(db, '9876543210', 'Temp-1234', '127.0.0.1');
    assert.equal(login.status, 'reset_required');

    const oldToken = login.token;
    assert.equal(completePasswordReset(db, transaction, id, 'short', 'short').ok, false);
    assert.equal(completePasswordReset(db, transaction, id, 'Temp-1234', 'Temp-1234').ok, false);
    assert.equal(completePasswordReset(db, transaction, id, '9876543210', '9876543210').ok, false);

    const okReset = completePasswordReset(db, transaction, id, 'StrongNewPass9!', 'StrongNewPass9!');
    assert.equal(okReset.ok, true);
    assert.notEqual(okReset.token, oldToken);
    assert.equal(resolveSession(db, oldToken, 'participant'), null);

    const newSession = resolveSession(db, okReset.token, 'participant');
    assert.equal(newSession.mustResetPassword, false);

    revokeParticipantSessions(db, id);
    assert.equal(resolveSession(db, okReset.token, 'participant'), null);
  } finally {
    close();
  }
});

test('login lockouts persist in SQLite across reopening database', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-lock-'));
  const dbPath = path.join(tmpDir, 'portal.db');
  const first = openDatabase(dbPath);
  initSchema(first.db);

  for (let i = 0; i < 5; i += 1) {
    const res = authenticateAdmin(first.db, 'bad-password', 'VeryStrongAdminPass123!', '203.0.113.5');
    assert.equal(res.status, 'invalid');
  }
  first.close();

  const second = openDatabase(dbPath);
  const locked = authenticateAdmin(
    second.db,
    'VeryStrongAdminPass123!',
    'VeryStrongAdminPass123!',
    '203.0.113.5'
  );
  assert.equal(locked.status, 'locked');
  assert.ok(locked.retryAfterSec > 0);
  second.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

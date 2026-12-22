import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  let txDepth = 0;
  function transaction(fn) {
    if (txDepth > 0) {
      throw new Error('Nested transactions are not supported.');
    }
    txDepth += 1;
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure if connection is already closing
      }
      throw err;
    } finally {
      txDepth -= 1;
    }
  }

  function close() {
    db.close();
  }

  return { db, transaction, close };
}

export function initSchema(db, { defaultPwSalt = '', defaultPwHash = '' } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      pw_salt TEXT NOT NULL,
      pw_hash TEXT NOT NULL,
      must_reset_password INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      included_in_draw INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL DEFAULT '',
      delivery_mode TEXT NOT NULL DEFAULT 'ship' CHECK (delivery_mode IN ('ship', 'in_person')),
      address TEXT NOT NULL DEFAULT '',
      landmark_pincode TEXT NOT NULL DEFAULT '',
      address_line1 TEXT NOT NULL DEFAULT '',
      address_line2 TEXT NOT NULL DEFAULT '',
      landmark TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      delivery_phone TEXT NOT NULL DEFAULT '',
      likes TEXT NOT NULL DEFAULT '',
      wishlist_urls TEXT NOT NULL DEFAULT '[]',
      dislikes_avoid TEXT NOT NULL DEFAULT '',
      sizes TEXT NOT NULL DEFAULT '',
      note_for_santa TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('participant', 'admin')),
      participant_id INTEGER REFERENCES participants(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_participant ON sessions(participant_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS auth_attempts (
      bucket_key TEXT PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      window_start INTEGER NOT NULL,
      locked_until INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exclusions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      blocker_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      UNIQUE(blocker_id, blocked_id),
      CHECK (blocker_id != blocked_id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      santa_id INTEGER UNIQUE NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      giftee_id INTEGER UNIQUE NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      unwrapped INTEGER NOT NULL DEFAULT 0,
      gift_status TEXT NOT NULL DEFAULT 'brainstorming'
        CHECK (gift_status IN ('brainstorming', 'ordered', 'shipped')),
      eta_hint TEXT NOT NULL DEFAULT '',
      santa_clues TEXT NOT NULL DEFAULT '',
      giftee_guess TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (santa_id != giftee_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('santa', 'giftee')),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_assignment ON messages(assignment_id, id);

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const participantCols = new Set(
    db.prepare('PRAGMA table_info(participants)').all().map((col) => col.name)
  );
  const addressMigrations = [
    ['address_line1', "ALTER TABLE participants ADD COLUMN address_line1 TEXT NOT NULL DEFAULT ''"],
    ['address_line2', "ALTER TABLE participants ADD COLUMN address_line2 TEXT NOT NULL DEFAULT ''"],
    ['landmark', "ALTER TABLE participants ADD COLUMN landmark TEXT NOT NULL DEFAULT ''"],
    ['city', "ALTER TABLE participants ADD COLUMN city TEXT NOT NULL DEFAULT ''"],
    ['state', "ALTER TABLE participants ADD COLUMN state TEXT NOT NULL DEFAULT ''"],
    ['pincode', "ALTER TABLE participants ADD COLUMN pincode TEXT NOT NULL DEFAULT ''"],
    ['delivery_phone', "ALTER TABLE participants ADD COLUMN delivery_phone TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [colName, ddl] of addressMigrations) {
    if (!participantCols.has(colName)) {
      db.exec(ddl);
    }
  }

  db.exec("UPDATE assignments SET gift_status = 'shipped' WHERE gift_status = 'delivered'");

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('phase', 'collection');
  insertSetting.run('event_title', 'Secret Santa Exchange');
  insertSetting.run('budget_hint', '');
  insertSetting.run('exchange_date', '');
  insertSetting.run('venue_note', '');

  if (defaultPwSalt && defaultPwHash) {
    const existing = db.prepare("SELECT value FROM settings WHERE key = 'default_pw_hash'").get();
    if (!existing) {
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_pw_salt', ?)").run(
        defaultPwSalt
      );
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_pw_hash', ?)").run(
        defaultPwHash
      );
    }
  }
}

export function appendAudit(db, eventType, detail = '') {
  db.prepare('INSERT INTO audit_log (event_type, detail) VALUES (?, ?)').run(
    String(eventType).slice(0, 60),
    String(detail).slice(0, 200)
  );
  db.prepare(
    'DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT 500)'
  ).run();
}

export function backupDatabase(db, destPath) {
  const escaped = String(destPath).replaceAll("'", "''");
  db.exec(`VACUUM INTO '${escaped}'`);
}

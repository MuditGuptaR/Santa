# Data Model & API Contracts

Single source of truth for SQLite schema, phone normalization, authentication/Reset Gate behavior, and HTTP JSON contracts.

## SQLite Schema (`src/db.js`)

Pragmas executed immediately on open:
```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

### Tables

```sql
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
```

### Startup Migrations

`initSchema()` applies idempotent upgrades for existing SQLite files:
- Adds `address_line1`, `address_line2`, `landmark`, `city`, `state`, and `pincode` to `participants` if missing (checked via `PRAGMA table_info(participants)`).
- Converts any legacy `assignments.gift_status = 'delivered'` rows to `'shipped'`.

### Default `settings` Keys

| Key | Default | Notes |
| --- | --- | --- |
| `phase` | `'collection'` | `'collection' \| 'drawn' \| 'grand_reveal'` |
| `default_pw_salt` / `default_pw_hash` | From env `DEFAULT_INITIAL_PASSWORD` on first boot (optional) | Salted `scrypt` hash of the Organizer-configured fallback Initial Password; copied only when creating/resetting a user with `passwordMode: 'default'` so zero plaintext passwords are stored in SQLite |
| `event_title` | `'Secret Santa Exchange'` | Public after participant login |
| `budget_hint` | `''` | Optional spending cap text |
| `exchange_date` | `''` | Optional ISO date/datetime (`YYYY-MM-DD` or ISO8601) driving countdown |
| `venue_note` | `''` | Optional meetup/shipping deadline note |

---

## Phone Normalization Contract (`src/phone.js`)

Single-country 10-digit normalization rule:
1. Convert to string, trim, strip all non-digit characters (`+`, spaces, dashes, parentheses).
2. If length is `12` and starts with `'91'`, slice off leading `'91'`.
3. Else if length is `11` and starts with `'0'`, slice off leading `'0'`.
4. Require exact length `10` matching `/^[6-9]\d{9}$/` (or `/^\d{10}$/`—use `/^\d{10}$/` to avoid rejecting valid test/non-mobile 10-digit numbers if needed, while rejecting `< 10` or `> 10` digits after prefix strip).
5. Return `{ ok: true, phone }` or `{ ok: false, error: 'Enter a valid 10-digit phone number.' }`.

Apply `normalizePhone()` identically on Organizer participant creation and Participant login.

---

## Auth, Reset Gate & Lockout Rules (`src/auth.js`)

1. **Password Hashing**: `crypto.scryptSync(password, saltBytes, 64, { N: 16384, r: 8, p: 1 })` with 16-byte random salt. Constant-time compare via `crypto.timingSafeEqual`.
2. **Dummy Timing Check**: When a login phone does not exist, run `scryptSync` against a pre-generated dummy salt/hash before returning `401 Invalid phone number or password.`.
3. **Brute-Force Lockout (`auth_attempts`)**:
   - Track two buckets on participant login: `user:ip:<ip>` and `user:phone:<phone>`; track `admin:ip:<ip>` on `/admin/api/login`.
   - Window: 15 minutes (`900_000 ms`). Max failures: `5` (`10` for IP bucket so friends on shared Wi-Fi don't lock each other out prematurely; `5` per phone/admin bucket).
   - When exceeded, return `429 Too many attempts. Try again later.` with `Retry-After` header.
4. **Reset Gate State Machine**:
   - Participant signs in with Initial Password (`must_reset_password = 1`) → server creates session cookie (`santa_session`, 7-day TTL) and returns `{ ok: true, mustResetPassword: true }`.
   - While `must_reset_password = 1`, middleware rejects all `/api/*` routes except `/api/auth/me`, `/api/auth/reset-password`, and `/api/auth/logout` with HTTP `403 { error: "Password reset required.", code: "RESET_REQUIRED" }`.
   - On `POST /api/auth/reset-password`:
     - Validate `newPassword.length >= 8` (max `128`).
     - Reject if `newPassword` equals current Initial Password or equals normalized `phone`.
     - Update `pw_salt`, `pw_hash`, set `must_reset_password = 0`, **delete all sessions for `participant_id`**, insert a new session token hash, and set rotated `Set-Cookie`.

---

## Participant Profile Completeness & Validation

- **Required for "Profile Complete" badge**: `name.trim().length >= 2`, `likes.trim().length >= 3` (or `wishlistUrls.length >= 1`), and when `deliveryMode === 'ship'`, `addressLine1` (`>= 3`), `city` (`>= 2`), `state` (`>= 2`), and `pincode` strictly matching `/^\d{6}$/`.
- **PIN / Zip Validation**: Non-empty `pincode` must match `/^\d{6}$/` (digits only; letters, spaces, and wrong lengths return `400`). Legacy `address` / `landmark_pincode` remain updated as formatted summaries on save.
- **Wishlist URLs**: JSON array up to `8` entries. Each URL is parsed with `new URL(u)`; allow ONLY `protocol === 'http:' || protocol === 'https:'` (reject `javascript:`, `data:`, `file:`).
- **Post-Draw Editing**: Participants can edit their own profile in `collection` and `drawn` phases; changes reflect immediately on their Secret Santa's Giftee card. (Optionally lock profile edits in `grand_reveal` or leave editable.)

---

## Participant HTTP API (`/api/*`)

All `/api/*` endpoints (except `/health` and `/api/auth/login`) require a valid `santa_session` cookie. State-changing `POST`/`PUT`/`PATCH` requests require `Content-Type: application/json` and pass `assertSameOrigin()`.

| Method & Path | Gate | Request Body | Response / Behavior |
| --- | --- | --- | --- |
| `GET /health` | Public | — | `200 { ok: true }` |
| `POST /api/auth/login` | Public | `{ phone, password }` | `200 { ok: true, mustResetPassword }` or `401` / `429` |
| `POST /api/auth/reset-password` | Session (any) | `{ newPassword, confirmPassword }` | Updates password, rotates session, clears Reset Gate → `200 { ok: true }` |
| `POST /api/auth/logout` | Session (any) | `{}` | Deletes session row, clears cookie → `200 { ok: true }` |
| `GET /api/auth/me` | Session (any) | — | `200 { authenticated: true, mustResetPassword, phase }` (minimal bootstrap) |
| `GET /api/me` | Reset Gate cleared | — | Own profile + completeness checklist + event metadata (`eventTitle`, `budgetHint`, `exchangeDate`, `venueNote`, `phase`) + group gift progress summary (`{ totalAssigned, statusCounts }` when `phase !== 'collection'`) |
| `PUT /api/me` | Reset Gate cleared | `{ name, deliveryMode, addressLine1, addressLine2, landmark, city, state, pincode, likes, wishlistUrls, dislikesAvoid, sizes, noteForSanta }` | Validates fields, 6-digit numeric `pincode`, & `http:`/`https:` URLs → `200 { ok: true, profile, completeness }` |
| `GET /api/assignment` | Reset Gate cleared | — | `collection`: `200 { phase: 'collection', asSanta: null, asGiftee: null }`. `drawn`/`grand_reveal`: returns `{ phase, asSanta, asGiftee }` (strict shapes below) |
| `POST /api/assignment/unwrap` | Drawn+ & Reset cleared | `{}` | Marks `assignments.unwrapped = 1` where `santa_id = session.participantId` → `200 { ok: true }` |
| `PATCH /api/assignment/gift` | Drawn+ & Reset cleared | `{ giftStatus?, etaHint?, santaClues? }` | Updates only fields on `WHERE santa_id = session.participantId` → `200 { ok: true, giftStatus, etaHint, santaClues }` |
| `POST /api/guess` | Drawn+ & Reset cleared | `{ guess }` | Updates `assignments.giftee_guess` on `WHERE giftee_id = session.participantId` (`drawn` phase only; locks once `grand_reveal` begins) → `200 { ok: true, gifteeGuess }` |
| `GET /api/messages` | Drawn+ & Reset cleared | — | Returns `{ asSanta: [...], asGiftee: [...] }` with only `{ id, isMine, senderLabel, body, createdAt }` |
| `POST /api/messages` | Drawn+ & Reset cleared | `{ channel: 'as_santa' \| 'as_giftee', body }` | Inserts into matching assignment (`santa_id = me` or `giftee_id = me`). `body` trimmed 1..1000 chars → `201 { message }` |

### Strict `GET /api/assignment` Projections

- **`asSanta`** (who I am buying for):
  - `unwrapped`, `giftStatus`, `etaHint`, `santaClues`
  - `giftee`: `{ name, deliveryMode, addressLine1, addressLine2, landmark, city, state, pincode, address, landmarkPincode, likes, wishlistUrls, dislikesAvoid, sizes, noteForSanta }` (NOTE: never include Giftee's `phone` unless `deliveryMode === 'ship'`? Wait—address/landmark already supports courier contact via `noteForSanta` or Masked Thread; omit Giftee's `phone` by default so phone numbers never leak unless the user writes a courier contact in `noteForSanta`!)
  - `gifteeGuess`: included ONLY when `phase === 'grand_reveal'` (so Santa cannot react to their Giftee's guess prematurely).
- **`asGiftee`** (status of the gift coming to me):
  - In `drawn`: `{ giftStatus, etaHint, santaClues, gifteeGuess }` — **NEVER** includes `santa_id` or `santaName`.
  - In `grand_reveal`: adds `{ santaName }` (still **NEVER** includes Santa's phone, address, or any other participant's pairing).

---

## Organizer HTTP API (`/admin/api/*`)

Protected by `santa_admin_session` (`Path=/admin`). Login rate-limited per IP.

| Method & Path | Request Body | Response / Behavior |
| --- | --- | --- |
| `POST /admin/api/login` | `{ password }` | `200 { ok: true }` or `401` / `429` |
| `POST /admin/api/logout` | `{}` | Clears admin session → `200 { ok: true }` |
| `GET /admin/api/state` | — | **Blind Mode**: `{ settings: { phase, eventTitle, budgetHint, exchangeDate, venueNote, hasDefaultInitialPassword }, participants, exclusions, aggregateProgress, auditLog }` — **zero pairings or plaintext passwords returned** |
| `PATCH /admin/api/settings` | `{ eventTitle?, budgetHint?, exchangeDate?, venueNote?, defaultInitialPassword?, clearDefaultPassword? }` | Updates `settings` KV (hashes `defaultInitialPassword` into `default_pw_salt`/`default_pw_hash` when provided, or deletes both when `clearDefaultPassword: true`) → `200 { ok: true }` |
| `POST /admin/api/participants` | `{ phone, name?, passwordMode: 'custom' \| 'random' \| 'default', customPassword? }` | Normalizes phone, hashes password (`must_reset_password = 1`), returns `{ ok: true, participant, tempPasswordShownOnce }` (plaintext temp password shown once in modal if generated/custom so Organizer can share it, never stored in plaintext or returned in future `GET /state`!) |
| `PATCH /admin/api/participants/:id` | `{ active?, includedInDraw? }` | Toggles eligibility (`409` if trying to remove someone already in a `drawn` assignment without redraw) |
| `POST /admin/api/participants/:id/reset-password` | `{ passwordMode, customPassword? }` | Sets new Initial Password, sets `must_reset_password = 1`, revokes all participant sessions, returns `{ ok: true, tempPasswordShownOnce }` |
| `DELETE /admin/api/participants/:id` | — | Deletes participant (`409` if `phase !== 'collection'`) |
| `POST /admin/api/exclusions` | `{ blockerId, blockedId, mutual: true \| false }` | Adds directed or bidirectional exclusion rule (`collection` phase) |
| `DELETE /admin/api/exclusions/:id` | — | Removes exclusion rule (`collection` phase) |
| `POST /admin/api/draw` | `{ allowIncomplete?: boolean }` | Runs `validateExclusions` + `solveAssignments` inside a SQLite transaction, commits `assignments`, sets `phase = 'drawn'` → `200 { ok: true, matchedCount }` |
| `POST /admin/api/redraw` | `{ confirm: 'REDRAW' }` | Allowed in `drawn` phase (warns if any gift is already `ordered`/`shipped`); deletes current `assignments`/`messages`, re-runs solver, commits fresh `assignments`, logs `redraw_run` |
| `POST /admin/api/reset-to-collection` | `{ confirm: 'CLEAR_DRAW' }` | Clears `assignments`/`messages` and returns `phase = 'collection'` (e.g., if a participant dropped out before ordering and Organizer needs to edit exclusions/pool) |
| `POST /admin/api/grand-reveal` | `{ confirm: 'GRAND_REVEAL' }` | Advances `phase` from `'drawn'` → `'grand_reveal'`, logs `grand_reveal` |
| `POST /admin/api/break-glass` | `{ confirm: 'REVEAL_PAIRINGS' }` | **Emergency only**: logs `break_glass_reveal` in `audit_log` and returns `{ pairings: [{ santaName, santaPhone, gifteeName, gifteePhone, giftStatus }] }` |

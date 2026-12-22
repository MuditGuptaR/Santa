# Architecture & Deep Module Map

The codebase separates HTTP transport, persistence, domain rules, and browser views into small, single-purpose Node.js 22 ESM modules (`src/*.js`) with zero external runtime dependencies.

## Directory Layout

```text
secret-santa/
├── AGENTS.md                         # AI agent entry point & change routing
├── CONTEXT.md                        # Canonical domain glossary
├── README.md                         # Human quickstart
├── .env.example                      # Port (3090), secrets, proxy & event defaults
├── Dockerfile                        # node:22-alpine, non-root user, healthcheck
├── docker-compose.yml                # 127.0.0.1:${PORT:-3090}:3000 + ./data:/app/data
├── package.json                      # `"type": "module"`, `"test": "node --test tests/*.test.js"`
├── data/                             # Runtime SQLite WAL files (gitignored)
├── src/
│   ├── server.js                     # HTTP server lifecycle, routing dispatch, static files
│   ├── config.js                     # Env loading & fail-closed secret validation
│   ├── db.js                         # SQLite open, WAL pragmas, schema setup, backup helper
│   ├── http.js                       # Body caps, JSON responses, proxy IP, Origin CSRF, security headers
│   ├── phone.js                      # Strict 10-digit normalization
│   ├── auth.js                       # scrypt hashing, sessions, Reset Gate, persistent lockout
│   ├── lifecycle.js                  # Phase state machine & event settings
│   ├── matcher.js                    # Exclusion-aware derangement + anti-2-cycle solver
│   ├── routes-public.js              # /health and participant /api/* handlers
│   ├── routes-admin.js               # Isolated /admin/api/* handlers
│   └── public/                       # Vanilla HTML/CSS/JS frontend (details in docs/frontend-components.md)
└── tests/                            # node --test unit & isolation tests
```

## Module Seams & Interfaces

Each backend file is a deep module hiding implementation details behind a compact interface. Route handlers validate HTTP input, delegate business rules to modules, and return minimal JSON projections.

### 1. `src/config.js` (Configuration Seam)
- **Responsibility**: Parse `.env` / `process.env`, fail closed on startup if `ADMIN_PASSWORD` is missing, shorter than 12 characters, or matches known insecure placeholders.
- **Interface**: `readDotEnvFile(envPath)` and `loadConfig(rawEnv = process.env, { readEnvFile = false, envPath })` returning frozen config `{ port, bindHost, dbPath, adminPassword, defaultInitialPassword, trustProxy, cookieSecureMode, publicOrigin }`. `bootstrap()` loads `.env` automatically for local runs.
- **Invariants**: Never expose `adminPassword` or `defaultInitialPassword` to browser templates or logs.

### 2. `src/db.js` (Persistence Seam)
- **Responsibility**: Manage SQLite lifecycle (`node:sqlite` `DatabaseSync`), apply `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`, create schema idempotently, and provide transaction helpers + WAL-safe backup (`VACUUM INTO`).
- **Interface**:
  - `openDatabase(dbPath)` → `{ db, transaction(fn), close() }`
  - `initSchema(db, { defaultPwSalt, defaultPwHash })` (also runs idempotent `PRAGMA table_info(participants)` migrations for structured address columns and converts legacy `'delivered'` gift status rows to `'shipped'`)
  - `appendAudit(db, eventType, detail)` (keeps latest 500 entries)
  - `backupDatabase(db, destPath)`

### 3. `src/http.js` (Transport & Proxy Security Seam)
- **Responsibility**: Enforce `MAX_BODY_BYTES` (`32 KiB`), parse JSON safely, extract client IP behind `cloudflared`, detect HTTPS termination, enforce Origin/Host CSRF checks on state-changing routes, and attach baseline security headers.
- **Interface**:
  - `getClientIp(req, trustProxy)` → reads `CF-Connecting-IP` (first), then `X-Forwarded-For` leftmost IP only when `trustProxy === true` and socket peer is loopback/private bridge; otherwise `req.socket.remoteAddress`.
  - `isHttpsRequest(req, cookieSecureMode)` → checks `cookieSecureMode` (`auto|true|false`), `CF-Visitor` (`"https"`), and `X-Forwarded-Proto`.
  - `assertSameOrigin(req, expectedOrigin)` → verifies `Origin` (or `Referer` fallback) matches `Host` / `publicOrigin` on `POST`/`PUT`/`PATCH`/`DELETE`.
  - `applySecurityHeaders(res, { isHtml })` / `sendJson(res, status, payload, extraHeaders)` / `sendText(res, status, text, contentType, isHtml)` → sets `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Content-Security-Policy` (on HTML).

### 4. `src/phone.js` (Identity Normalization Seam)
- **Responsibility**: Normalize single-country 10-digit mobile numbers so formatting differences never split or lock out accounts.
- **Interface**: `normalizePhone(raw)` → `{ ok: true, phone: "9876543210" } | { ok: false, error }` (details in [`docs/data-model-and-api.md`](data-model-and-api.md)).

### 5. `src/auth.js` (Authentication, Reset Gate & Lockout Seam)
- **Responsibility**: Hash/verify passwords via `crypto.scrypt` + `crypto.timingSafeEqual`, execute dummy verification on unknown phones to equalize timing, persist SHA-256 hashed session tokens in SQLite, enforce the Reset Gate, and track failed attempts in SQLite.
- **Interface**:
  - `hashPassword(plain)` / `verifyPassword(plain, saltHex, hashHex)`
  - `checkLockout(db, bucketKey)` / `recordFailure(db, bucketKey)` / `clearFailures(db, bucketKey)`
  - `authenticateParticipant(db, phone, password, clientIp)` → returns `{ status: 'ok' | 'reset_required' | 'locked' | 'invalid', token, participant, retryAfterSec }`
  - `authenticateAdmin(db, password, expectedPassword, clientIp)`
  - `resolveSession(db, rawToken, expectedRole)` → validates expiry and live `active` + `must_reset_password` state
  - `completePasswordReset(db, transaction, participantId, newPassword, confirmPassword, now)` → updates hash, clears `must_reset_password`, deletes all user sessions, issues fresh rotated session token
  - `revokeParticipantSessions(db, participantId)`

### 6. `src/lifecycle.js` (Phase & Settings Seam)
- **Responsibility**: Gate operations by current Phase (`collection`, `drawn`, `grand_reveal`) and manage event metadata (`event_title`, `budget_hint`, `exchange_date`, `venue_note`, `default_initial_password`).
- **Interface**:
  - `getEventState(db)` → `{ phase, eventTitle, budgetHint, exchangeDate, venueNote }` (never leaks secrets or passwords)
  - `transitionPhase(db, nextPhase)` → enforces valid transitions (`collection -> drawn -> grand_reveal`, plus `drawn -> collection` only when resetting/clearing draw before completion)
  - `isValidPincode(raw)` (`/^\d{6}$/`), `formatStructuredAddress(profile)`, `computeCompleteness(profile)`, `getAggregateProgress(db)`

### 7. `src/matcher.js` (Pure Domain Solver Seam)
- **Responsibility**: Pure, deterministic-testable graph solver for Secret Santa drawings with no DB dependency.
- **Interface**:
  - `validateExclusions(participantIds, exclusions)` → checks pool size (`>= 2`, warns on `2` since mutual swap is unavoidable) and runs backtracking feasibility check to verify at least one valid Hamiltonian/derangement exists.
  - `solveAssignments(participantIds, exclusions, options)` → returns `{ ok: true, pairs: Array<{ santaId, gifteeId }>, hasTwoCycles: boolean } | { ok: false, reason }`.

### 8. `src/routes-public.js` & `src/routes-admin.js` (HTTP Controllers)
- **Public Controller (`routes-public.js`)**:
  - Must NEVER accept `participantId`, `userId`, `gifteeId`, or `assignmentId` from query/body to read/mutate records. Every query uses `session.participantId`.
  - Enforces `Reset Gate`: when `session.mustResetPassword === true`, every endpoint except `POST /api/auth/reset-password`, `POST /api/auth/logout`, and `GET /api/auth/me` returns `403 { code: "RESET_REQUIRED" }`.
- **Admin Controller (`routes-admin.js`)**:
  - Requires `session.role === 'admin'` on all `/admin/api/*` endpoints except `/admin/api/login` and `/admin/api/logout`.
  - `GET /admin/api/state` returns ONLY non-pairing state (Blind Mode).
  - `POST /admin/api/break-glass` requires `{ confirm: "REVEAL_PAIRINGS" }`, records a non-PII `audit_log` entry, and returns current `(santaName/phone -> gifteeName/phone)` mappings.

## Security & Privacy Boundaries

1. **Cookie Isolation**:
   - Participant cookie: `santa_session` (`Path=/`, `HttpOnly`, `SameSite=Lax`, `Secure` when HTTPS).
   - Admin cookie: `santa_admin_session` (`Path=/admin`, `HttpOnly`, `SameSite=Lax`, `Secure` when HTTPS). Path scoping keeps participant scripts from sending or touching admin cookies.
2. **No PII in Logs**: Log startup status, health/fatal errors, and audit event types only. Never log request bodies, phone numbers, addresses, initial passwords, or pairings.
3. **Neutral Unauthenticated Entry**: `GET /` serves the generic login shell and static assets with discreet metadata so unauthenticated visitors see zero friend names or group size.

## Test Surface (`tests/*.test.js`)

Run all tests with `node --test tests/*.test.js` using temporary in-memory or `os.tmpdir()` SQLite databases:
- `tests/phone.test.js`: valid 10-digit cases, `+91`/`0`/punctuation stripping, malformed/short/long rejections.
- `tests/auth.test.js`: `scrypt` verification, Reset Gate `403` enforcement, password reuse rejection (cannot reuse initial password or phone), session token rotation on reset, admin reset revoking live sessions, SQLite lockout persistence across reopen.
- `tests/matcher.test.js`: zero self-matches, exclusion enforcement, impossible constraint rejection, 2-cycle avoidance when `N >= 3` and feasible.
- `tests/isolation.test.js`: cross-participant IDOR rejection, Masked Thread identity stripping (`santa_id` never leaked in `drawn` phase), Blind Mode `/admin/api/state` never containing pairings, Grand Reveal exposing only own Santa.
- `tests/http-proxy.test.js`: `CF-Connecting-IP` extraction only when `trustProxy` + local peer, `CF-Visitor` HTTPS cookie flags, `Origin` CSRF rejections, body-size `413` caps.

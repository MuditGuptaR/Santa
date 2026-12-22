# Secret Santa Portal — Agent Guide

Single-container Node.js 22 + built-in SQLite (`node:sqlite`) + vanilla HTML/CSS/JS portal for a friends Secret Santa exchange, bound to localhost (`127.0.0.1:3090` by default) behind `cloudflared`.

## Context Pointers (Read Before Editing)

Read only the doc(s) matching the branch you are changing:

- **Domain terms, role names, or phase naming** → read [`CONTEXT.md`](CONTEXT.md) first; preserve canonical terms and `_Avoid_` aliases.
- **Module boundaries, seams, security invariants, or test strategy** → read [`docs/architecture.md`](docs/architecture.md).
- **Database tables, migrations, phone normalization, auth/reset gate, or JSON API contracts** → read [`docs/data-model-and-api.md`](docs/data-model-and-api.md).
- **Lifecycle phases, exclusion solver, redraw/dropout rules, clues, or free-text guesses** → read [`docs/matching-and-lifecycle.md`](docs/matching-and-lifecycle.md).
- **Participant screens, admin UI, vanilla JS components, CSS theme tokens, chimes, or XSS rules** → read [`docs/frontend-components.md`](docs/frontend-components.md).
- **Docker Compose, localhost port (`3090`), `cloudflared` proxy headers, or SQLite backups** → read [`docs/deployment-and-cloudflared.md`](docs/deployment-and-cloudflared.md).
- **Why an unusual architectural constraint exists** → check [`docs/adr/`](docs/adr/) before altering core patterns.

## Where to Change What (Feature & Bug Routing)

| Feature or Bug Area | Canonical Doc | Target File(s) |
| --- | --- | --- |
| Port, bind address, `ADMIN_PASSWORD`, proxy flags | [`docs/deployment-and-cloudflared.md`](docs/deployment-and-cloudflared.md) | `.env.example`, `docker-compose.yml`, `src/config.js` |
| Phone number parsing (`+91`, `0`, spaces, 10-digit check) | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/phone.js`, `src/public/js/shared.js` |
| Login, `scrypt` hashing, brute-force lockout, sessions | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/auth.js`, `src/http.js` |
| First-login / admin-reset `403` forced password change | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/auth.js`, `src/routes-public.js`, `src/public/js/portal-auth.js` |
| Participant profile fields, line-by-line address, 6-digit PIN/Zip, wishlist URLs | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/lifecycle.js`, `src/db.js`, `src/routes-public.js`, `src/public/js/{portal-profile,portal-match}.js` |
| Exclusion pairs, draw algorithm, anti-2-cycle, redraw | [`docs/matching-and-lifecycle.md`](docs/matching-and-lifecycle.md) | `src/matcher.js`, `src/routes-admin.js` |
| Phase transitions (`collection` → `drawn` → `grand_reveal`) | [`docs/matching-and-lifecycle.md`](docs/matching-and-lifecycle.md) | `src/lifecycle.js`, `src/routes-admin.js`, `src/public/js/portal-app.js` |
| Blind-admin readiness state & Break-Glass reveal | [`docs/architecture.md`](docs/architecture.md) | `src/routes-admin.js`, `src/public/js/admin-app.js` |
| Gift status tracker & group progress bar | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/routes-public.js`, `src/public/js/portal-match.js` |
| Masked Santa ↔ Giftee Q&A chat | [`docs/data-model-and-api.md`](docs/data-model-and-api.md) | `src/routes-public.js`, `src/public/js/portal-chat.js` |
| Santa clues, free-text guess, & post-exchange Grand Reveal | [`docs/matching-and-lifecycle.md`](docs/matching-and-lifecycle.md) | `src/routes-public.js`, `src/public/js/portal-match.js` |
| Warm Cream & Evergreen styling, gift unwrap, chimes, confetti | [`docs/frontend-components.md`](docs/frontend-components.md) | `src/public/styles/*.css`, `src/public/js/{mascot,audio,confetti}.js` |
| Cloudflare `CF-Connecting-IP`, `Secure` cookies, CSRF `Origin` | [`docs/deployment-and-cloudflared.md`](docs/deployment-and-cloudflared.md) | `src/http.js`, `src/config.js`, `src/server.js` |

## Non-Negotiable Invariants

1. **Zero IDOR & Strict Isolation**: Participant routes derive identity exclusively from `session.participantId`. Reject or ignore client-supplied `userId`/`gifteeId` overrides; never return another participant's PII or roster list (guesses are free-text).
2. **Blind Admin by Default**: `/admin/api/state` returns readiness and aggregate progress only. Pairing mappings leave the database only through the audited `/admin/api/break-glass` action.
3. **Server-Enforced Password Reset**: When `must_reset_password = 1`, every authenticated participant route except logout and password-reset returns `403 RESET_REQUIRED`. Rotating the password rotates the session token and revokes prior sessions.
4. **No Side-Channel Leaks**: Omit `"last active"` timestamps, online indicators, and raw courier tracking numbers/URLs. Keep login failures constant-time via dummy `scrypt` verification. Log zero PII (phones, addresses, pairings, passwords) to `stdout`.
5. **XSS & Header Hygiene**: Render untrusted strings with `textContent` or `esc()`, restrict wishlist links to `http:`/`https:`, and send `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and `Content-Security-Policy`.
6. **Deep Modules & Minimal Dependencies**: Keep runtime dependencies at zero (Node.js 22 stdlib + `node:sqlite` + vanilla browser JS). Place business rules inside `src/*.js` modules behind small interfaces testable with `node --test`.

## Commands

- Run locally (auto-loads `.env`): `node src/server.js` (requires Node 22.13+ or `node --experimental-sqlite src/server.js`)
- Run test suite: `node --test tests/*.test.js`
- Run Docker (localhost `127.0.0.1:3090`): `docker compose up -d --build`

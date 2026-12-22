# Secret Santa Portal

Private, zero-dependency Secret Santa web portal for a friend group, designed to run inside Docker on `127.0.0.1:3090` behind a dedicated `cloudflared` subdomain.

## Key Capabilities

- **Phone + Password Auth**: Single-country 10-digit phone normalization, per-user custom/generated/default initial passwords, server-enforced password reset on first login, and persistent brute-force lockouts.
- **Strict Privacy Isolation**: Zero-IDOR session-scoped APIs, Blind-by-Default `/admin` (with audited Break-Glass reveal), no public roster enumeration, and no timing/tracking side-channels.
- **Structured Gift Profiles**: Name, Ship vs In-Person delivery mode, line-by-line address + numeric 6-digit PIN/Zip code, likes, `http`/`https` wishlist links, allergies/avoid-list, sizes, and note for Santa (editable post-draw with live sync).
- **Exclusion-Aware Draw**: Exclusion pairs, flexible draw pool, anti-2-cycle preference, safe redraw before ordering, and manual Phase progression (`Collection` → `Drawn` → `Grand Reveal`).
- **Anonymous Delight**: Interactive unwrap animation, Web Audio chimes, Masked Santa ↔ Giftee Q&A chat, privacy-safe Gift Status Tracker, Santa-authored clues, free-text guessing, and post-exchange Grand Reveal.

## Quick Start (Local)

1. Copy `.env.example` to `.env` and set a strong `ADMIN_PASSWORD`.
2. Ensure Node.js `22.13+` is installed (`node --experimental-sqlite src/server.js` if on Node `22.5–22.12`).
3. Start locally:
   ```bash
   node src/server.js
   ```
4. Open `http://127.0.0.1:3090` (Participant portal) or `http://127.0.0.1:3090/admin` (Organizer portal).

## Quick Start (VPS + Docker + `cloudflared`)

1. Copy `.env.example` to `.env`, set `ADMIN_PASSWORD`, `TRUST_PROXY=true`, and your desired `PORT` (defaults to `3090` to stay separate from existing `3080`/`3081` services).
2. Launch container:
   ```bash
   docker compose up -d --build
   ```
3. Point your new `cloudflared` subdomain ingress rule to `http://127.0.0.1:3090`.

## Documentation Index

- **[AGENTS.md](AGENTS.md)** — AI agent entry point, invariants, and "Where to Change What" map
- **[CONTEXT.md](CONTEXT.md)** — Canonical domain glossary
- **[docs/architecture.md](docs/architecture.md)** — Backend modules, seams, security boundaries, and testing
- **[docs/data-model-and-api.md](docs/data-model-and-api.md)** — SQLite schema, auth/reset gate, and HTTP/JSON API spec
- **[docs/matching-and-lifecycle.md](docs/matching-and-lifecycle.md)** — Phase state machine, exclusion solver, clues, and guessing
- **[docs/frontend-components.md](docs/frontend-components.md)** — Views, vanilla JS components, Warm Cream & Evergreen theme, chimes
- **[docs/deployment-and-cloudflared.md](docs/deployment-and-cloudflared.md)** — Docker, port `3090` subdomain setup, `cloudflared` headers, and backups
- **[docs/adr/](docs/adr/)** — Architecture Decision Records

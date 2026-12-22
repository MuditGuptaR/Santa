# 0004 — Loopback Binding, Dedicated Port 3090, and `cloudflared` Proxy Trust

Status: accepted

The container binds strictly to `127.0.0.1:3090` (configurable via `.env` `PORT`, distinct from existing `3080`/`3081` services), persists sessions and login lockouts in SQLite rather than memory, and trusts `CF-Connecting-IP` and `CF-Visitor` / `X-Forwarded-Proto` only when `TRUST_PROXY=true`.

## Considered Options

- **Loopback `127.0.0.1:3090` + SQLite sessions/lockouts + conditional Cloudflare header trust**: Ensures external VPS interfaces never expose the app directly, preserves brute-force lockouts and logins across container restarts, and supports `Secure` cookies behind `cloudflared` TLS termination while keeping local `http://127.0.0.1:3090` testing working.
- **In-memory sessions/rate-limits + unconditional `Secure` cookies**: Breaks logins on container restart and fails silently over plain local HTTP, or breaks `Secure` protection behind `cloudflared` HTTP-to-origin forwarding.

## Consequences

- Operators hosting on a new subdomain only override `PORT` in `.env` and match it in `cloudflared` ingress.
- Running directly on a public port without `cloudflared` requires setting `TRUST_PROXY=false` so spoofed `CF-Connecting-IP` headers are ignored.

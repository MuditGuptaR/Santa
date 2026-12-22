# Deployment, Port `3090` & `cloudflared` Guide

Configures the portal as a single Docker container bound strictly to localhost on port **`3090`** (separate from `guest-portal` on `2026`, `sorry-page` on `3080`, and `date-page` on `3081`) so it can be exposed on its own `cloudflared` subdomain.

## Environment Variables (`.env.example`)

```dotenv
# Host loopback binding for cloudflared tunnel (never expose 0.0.0.0 on host)
BIND_ADDR=127.0.0.1
PORT=3090

# Required: strong admin password (>= 12 chars). Server refuses to start if missing/weak.
ADMIN_PASSWORD=

# Optional: global fallback Initial Password if admin chooses "Use Default" when adding a friend
DEFAULT_INITIAL_PASSWORD=

# Set true behind cloudflared so CF-Connecting-IP and CF-Visitor/X-Forwarded-Proto are honored
TRUST_PROXY=false

# 'auto' (recommended: Secure cookie over HTTPS tunnel, works over http://127.0.0.1 locally) | 'true' | 'false'
COOKIE_SECURE=auto

# Optional canonical origin check for strict CSRF verification (e.g. https://santa.yourdomain.com)
PUBLIC_ORIGIN=

# Optional SQLite path inside container
DB_PATH=/app/data/portal.db
```

> **Local vs VPS**: `src/config.js` auto-loads `.env` on startup. Keep `TRUST_PROXY=false` while testing locally on `127.0.0.1:3090`, and switch to `TRUST_PROXY=true` on the VPS behind `cloudflared`.
>
> **Changing the Port**: To use a different localhost port for your subdomain, change `PORT=3090` in `.env` and match the port in your `cloudflared` ingress config—no source code edits required.

## `Dockerfile` & `docker-compose.yml` Specs

**`Dockerfile`**:
- Base image: `node:22-alpine`
- Non-root runtime user (`USER node`)
- Copies `package.json` and `src/`
- Creates `/app/data` owned by `node`
- `HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`
- `CMD ["node", "src/server.js"]`

**`docker-compose.yml` (Coolify-ready)**:
- Uses `expose: ["3000"]` (no hardcoded host port binding or `container_name`, so Coolify's Traefik/Caddy proxy handles routing and zero-downtime redeploys cleanly).
- Declares all env vars explicitly via `${VAR:-default}` instead of a hard `env_file: .env` reference (which fails when `.env` isn't committed). `ADMIN_PASSWORD` still fails closed inside `src/config.js` if missing or shorter than 12 characters.
- Uses named volume `secret-santa-data:/app/data` so Docker copies the image's `node:node` (`1000:1000`) ownership automatically on first start.
- Defaults `TRUST_PROXY` to `true` and `COOKIE_SECURE` to `auto`.

**Running standalone behind `cloudflared` (without Coolify)**:
Create a `docker-compose.override.yml` locally (gitignored or untracked) with:
```yaml
services:
  secret-santa:
    ports:
      - "${BIND_ADDR:-127.0.0.1}:${PORT:-3090}:3000"
```

## `cloudflared` Tunnel Configuration

Add a dedicated subdomain entry to your VPS `cloudflared` `config.yml` **before** the catch-all `http_status:404` rule:

```yaml
ingress:
  - hostname: santa.yourdomain.com
    service: http://127.0.0.1:3090
  # ... existing subdomains (e.g. 3080, 3081) ...
  - service: http_status:404
```

### Cloudflare Proxy & Header Behavior
1. **TLS & Cookies**: `cloudflared` terminates HTTPS at Cloudflare's edge and connects to `127.0.0.1:3090` over loopback HTTP. `src/http.js` reads `CF-Visitor` (`{"scheme":"https"}`) and `X-Forwarded-Proto: https` when `TRUST_PROXY=true`, automatically adding `; Secure` to `santa_session` and `santa_admin_session` cookies in production while still allowing local testing on `http://127.0.0.1:3090`.
2. **Client IP for Lockouts**: When `TRUST_PROXY=true` and the TCP peer is loopback/Docker bridge, `src/http.js` reads `CF-Connecting-IP` so brute-force lockouts apply per visitor rather than locking out the entire `cloudflared` daemon.
3. **Caching Safety**: Every HTML and `/api/*` response sets `Cache-Control: no-store` so Cloudflare edge cache never stores personal profiles, addresses, or sessions.

## SQLite Backups & Operations

Because `./data/portal.db` runs in `WAL` mode and contains friends' phone numbers and addresses:
- Keep `./data` permissions restricted on the VPS (`chmod 700 data`).
- Never back up with a raw `cp` while the container is writing; create an atomic online snapshot inside the container:
  ```bash
  docker compose exec secret-santa node -e "import('node:sqlite').then(({DatabaseSync})=>{const d=new DatabaseSync('/app/data/portal.db');d.exec(\"VACUUM INTO '/app/data/backup.db'\");})"
  ```
- Verify locally after deploy:
  ```bash
  curl -sf http://127.0.0.1:3090/health
  ```

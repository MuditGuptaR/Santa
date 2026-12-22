# 0002 — Blind Admin Mode by Default with Break-Glass Reveal

Status: accepted

The Organizer dashboard (`/admin`) operates in Blind Mode by default—exposing participant readiness and aggregate gift status while excluding all `assignments` pairings—and exposes pairings only via a confirmed, audited Break-Glass endpoint (`/admin/api/break-glass`).

## Considered Options

- **Blind by default + Break-Glass**: Lets the Organizer participate in the exchange without spoiling who drew them, while preserving an emergency recovery path if a participant drops out after ordering.
- **Always-visible pairings table**: Simplifies admin troubleshooting but spoils the Organizer's own Secret Santa surprise.
- **Cryptographically sealed / zero-break-glass**: Prevents emergency fixes if a participant loses access or cancels mid-exchange.

## Consequences

- `GET /admin/api/state` must never query or serialize `santa_id -> giftee_id` mappings.
- Triggering Break-Glass requires typed confirmation (`REVEAL_PAIRINGS`) and appends a `break_glass_reveal` record to `audit_log`.

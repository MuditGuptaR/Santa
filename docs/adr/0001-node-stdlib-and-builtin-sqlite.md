# 0001 — Zero-Dependency Node.js 22 Stdlib and Built-in SQLite

Status: accepted

We use Node.js 22 ESM built-in modules (`node:http`, `node:crypto`, `node:sqlite`) and vanilla HTML/CSS/JS with zero npm dependencies instead of Express/React/external database drivers.

## Considered Options

- **Node.js 22 stdlib + `node:sqlite` + vanilla UI**: Matches existing `date-page` and `sorry-page` VPS containers, builds in seconds with zero supply-chain surface, and runs from a single SQLite file.
- **Node.js + Express + `better-sqlite3` / React**: Adds native C++ build toolchains (`python3`/`make`/`g++`) in Alpine containers and bundler complexity for a ~15-person private portal.
- **Python 3.12 stdlib + `sqlite3`**: Viable (used in `guest-portal`), rejected by owner preference to align with the newer Node 22 containers.

## Consequences

- Requires Node `22.13+` (or `--experimental-sqlite` on `22.5–22.12`).
- Every domain seam (`src/*.js`) stays decoupled from HTTP so unit tests run directly with `node --test`.

# Matching Engine, Phases & Clues/Guessing

Covers the exchange Phase state machine, exclusion-aware matching algorithm (`src/matcher.js`), redraw/dropout safeguards, Santa clues, and free-text guessing.

## Phase State Machine (`src/lifecycle.js`)

```text
  [collection] ──(Organizer: Run Draw & Reveal)──▶ [drawn] ──(Organizer: Grand Reveal)──▶ [grand_reveal]
       ▲                                              │
       └──────(Organizer: Clear Draw / Reset)─────────┘
```

1. **`collection`**:
   - Default starting Phase.
   - Organizer adds Participants, sets Exclusion Rules, and toggles who is in the Pool (`included_in_draw = 1` & `active = 1`).
   - Participants sign in, clear the Reset Gate, and fill their Gift Profiles.
   - Dashboard shows event rules/budget/countdown banner (if configured) and *"Waiting for the draw"* status.
2. **`drawn`**:
   - Entered when Organizer executes `POST /admin/api/draw`.
   - Each Participant in the Pool has one Secret Santa and one Giftee in `assignments`.
   - Participants still see an interactive sealed gift until they tap **Unwrap** (`assignments.unwrapped = 1`).
   - Participants can still edit their own Gift Profile; updates appear live on their Secret Santa's Giftee card.
   - Santa ↔ Giftee Masked Threads, Gift Status Tracker, Santa Clues, and Giftee Free-Text Guess are active.
3. **`grand_reveal`**:
   - Entered manually when Organizer triggers `POST /admin/api/grand-reveal`.
   - Locks Giftee guesses (`POST /api/guess` returns `409`).
   - Each Participant's incoming gift card now displays `santaName` (only their own Secret Santa) alongside their submitted `gifteeGuess` for comparison, and each Secret Santa sees what their Giftee guessed.

## Draw Pre-Checks & Exclusion Solver (`src/matcher.js`)

### Pool Selection & Incomplete Profile Warning
- Eligible pool = `participants WHERE active = 1 AND included_in_draw = 1`.
- Minimum pool size is `2` (`3+` strongly preferred).
- Before committing, `/admin/api/state` computes readiness for every eligible Participant:
  - `passwordResetDone`: `must_reset_password === 0`
  - `profileComplete`: satisfies Name, Likes/Wishlist, and Ship Address (if `delivery_mode === 'ship'`)
- If any eligible Participant is incomplete and `allowIncomplete !== true`, `POST /admin/api/draw` returns `409 { code: 'INCOMPLETE_PROFILES', incompleteNames: [...] }` so the Organizer explicitly confirms before proceeding.

### Matching Algorithm (`solveAssignments(participantIds, exclusions, options)`)
1. **Input**:
   - `participantIds`: unique integer IDs (`N >= 2`).
   - `exclusions`: `Array<{ blockerId, blockedId }>` (directed; mutual pairs appear as two entries).
2. **Candidate Adjacency List**:
   - For each Santa `u`, allowed Giftees `Adj[u] = participantIds.filter(v => v !== u && !isBlocked(u, v))`.
   - Fast-fail immediately if any `Adj[u].length === 0` or any Giftee `v` has zero valid incoming Santas.
3. **Solver Strategy (Backtracking with MRV + Randomized Tie-Breaking)**:
   - Shuffle candidate order using `crypto.randomInt` so every draw is cryptographically uniform among valid solutions.
   - Order unassigned Santas by **Minimum Remaining Values (MRV)** (fewest valid unused Giftees first) to solve tight exclusion graphs quickly without exponential stalls.
   - **Pass 1 (No 2-Cycles, when `N >= 3`)**: Reject assigning `u -> v` if `v -> u` is already assigned (prevents mutual swaps like `A <-> B` when a 3+ cycle exists).
   - **Pass 2 (Fallback)**: If Pass 1 finds no valid assignment due to tight exclusions (e.g., two disjoint couples or `N = 2`), rerun without the anti-2-cycle rule and return `hasTwoCycles: true`.
   - Step limit guard (e.g., `250_000` backtracking steps) prevents pathological timeouts on adversarial inputs, returning `{ ok: false, reason: 'EXCLUSIONS_TOO_RESTRICTIVE' }`.

### Redraw & Dropout Handling
- **Before gifts are ordered** (`ordered`/`shipped` count === 0):
  - Organizer can run `POST /admin/api/redraw` (new pairs immediately) or `POST /admin/api/reset-to-collection` (returns to `collection` to add/remove someone or update exclusions).
- **After gifts are already ordered**:
  - `GET /admin/api/state` exposes `aggregateProgress.statusCounts` (`brainstorming`, `ordered`, `shipped`).
  - `/admin` shows a red warning before allowing `redraw` or `reset-to-collection` if any status is beyond `brainstorming`.
  - For single-person mid-exchange emergencies, Organizer uses **Break-Glass Reveal** to coordinate manually.

## Santa Clues & Free-Text Guessing

- **Authoring Clues**: After `phase === 'drawn'`, a Secret Santa writes personal clues in `assignments.santa_clues` (max `1000` chars) via `PATCH /api/assignment/gift`. Clues can be updated anytime during `drawn`.
- **Viewing & Judging**: The Giftee sees `santa_clues` inside their **"My Incoming Gift"** panel right alongside Gift Status and safe ETA hints.
- **Free-Text Guess**: The Giftee submits or updates a free-text guess (`1..100` chars) in `assignments.giftee_guess` via `POST /api/guess`. No participant list or dropdown is rendered in the browser, keeping the roster strictly confidential.
- **Grand Reveal**: Once `phase === 'grand_reveal'`, the UI compares/displays the Giftee's guess next to `santaName` so everyone sees if they guessed right.

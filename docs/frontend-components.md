# Frontend Components & Visual Design

Vanilla HTML/CSS/JS frontend under `src/public/` with zero build step, zero third-party JS frameworks, and strict CSP compliance (`script-src 'self'`, no inline scripts/handlers/styles).

## File Map

```text
src/public/
├── index.html                  # Participant portal shell + discreet Open Graph metadata
├── admin.html                  # Isolated Organizer dashboard shell
├── images/
│   └── og-preview.png          # 1200x630 discreet WhatsApp/social link preview card
├── styles/
│   ├── tokens.css              # Nordic Twilight & Frost dual-theme tokens, typography, browser surfaces
│   ├── sky.css                 # Twilight sky, aurora drift, parallax pines, Santa sleigh arcs, admin sky
│   ├── portal.css              # Mobile-first + adaptive 2-column desktop layout, unwrap theater, chat
│   └── admin.css               # Dual-theme calm Operate tables, modals, danger zone, audit log
└── js/
    ├── theme-init.js           # Synchronous anti-flash bootstrap reading prefers-color-scheme + localStorage
    ├── theme.js                # 2-state Dark / Light toggle (defaults once to prefers-color-scheme)
    ├── icons.js                # Single-weight inline SVG icon set (stroke-width 1.8)
    ├── sky.js                  # Articulated Santa + 4-reindeer SVG, pine silhouettes, Canvas 2D snow & embers
    ├── shared.js               # api() wrapper, esc(), formatPhoneDisplay(), theme/sound popover controls
    ├── mascot.js               # Editorial wax-seal/ornament emblems + articulated wrapped gift SVG
    ├── audio.js                # Procedural Web Audio engine (celesta, sleigh bells, velvet reverb, ambient)
    ├── confetti.js             # Nordic luminous foil & 4-point diamond confetti burst
    ├── portal-auth.js          # Login screen + forced Reset Gate form
    ├── portal-profile.js       # Structured profile form, delivery toggle, wishlist editor, completeness meter
    ├── portal-match.js         # ~950ms unwrap theater, Giftee card, gift status/clues, incoming gift & guess
    ├── portal-chat.js          # Two-tab Masked Thread UI ("Ask my Giftee" / "Chat with my Santa")
    ├── portal-app.js           # Top-level state loader, sky mount, countdown tiles, phase switcher
    └── admin-app.js            # Isolated admin login, CRUD, exclusions, draw/reveal, break-glass & live audit log
```

## Design System (`styles/tokens.css`)

- **Palette ("Nordic Twilight & Frost" — WCAG AA Dual Theme)**:
  - **Dark (`[data-theme="dark"]`)**: starry navy `--bg: #0b132b`, frosted slate `--surface: rgba(22, 32, 58, 0.74)`, `--ink: #ecf1f8`, `--muted: #b0c2d6`, crimson `--accent: #b8294a`, ice-pine `--pine: #2f7d94`, gold `--gold: #e3c25a`.
  - **Light (`[data-theme="light"]`)**: frost canvas `--bg: #f2f6fa`, translucent white `--surface: rgba(255, 255, 255, 0.84)`, `--ink: #0f1b33`, `--muted: #435368`, berry `--accent: #9f1239`, slate-pine `--pine: #1f5b70`, gold `--gold: #c9a132` (`--gold-text: #7e5c0a`).
  - Defaults to `auto` (`prefers-color-scheme`), with a 3-state `Auto` → `Dark` → `Light` toggle persisted in `localStorage` (`santa_theme_mode`).
- **Typography**: Google Fonts `Fraunces` (optical-size editorial display headings) + `DM Sans` (body/UI), with `tabular-nums` on phone numbers, PIN codes, countdown tiles, and progress metrics.
- **Browser Surface Polish**: Themed `::selection`, `caret-color`, custom scrollbars, `:focus-visible` rings, `color-scheme`, and `text-underline-offset`.
- **Responsive Layout**:
  - Mobile-first single column (`560px` max on phones, `16px` input font size, `>= 44px` touch targets, `100dvh` + safe-area insets).
  - Adaptive desktop layout (`>= 960px`): widens to `980px` with a 2-column match view (Giftee card on the left, Incoming Gift card on the right) while preserving open sky margins for the sleigh.

## Atmospheric Sky & Santa Sleigh (`styles/sky.css` + `js/sky.js`)

- Hybrid stack for smooth mobile performance:
  1. Static gradient twilight/frost sky + soft moon + CSS aurora ribbons (`transform`/`opacity` only).
  2. Single Canvas 2D pass drawing twinkling stars, 2-depth snowfall, and live golden stardust embers spawned behind Santa's sleigh lantern.
  3. Articulated inline SVG Santa sleigh pulled by 4 staggered galloping reindeer with alternating diagonal arcs (`pass-ltr` / `pass-rtl`, flipped nose-first on return), ~24s pass including a quiet sky breather.
  4. Grounded layered SVG pine-ridge horizon silhouettes.
- Under `prefers-reduced-motion: reduce`, freezes aurora/sleigh/pines into a calm resting composition and draws a single static snow/star frame (zero `rAF` loop).
- `/admin` uses a calm static `.admin-sky` gradient without the flying sleigh so organizer tables stay crisp.

## Procedural Web Audio & Ambient Engine (`js/audio.js`)

Zero external audio files (stays within `default-src 'self'`). Lazily initialized on first user gesture with iOS Safari `'interrupted'` recovery and `visibilitychange` pausing.

- **Master Bus**: dry mix (`0.80`) + procedural **velvet-noise `ConvolverNode` reverb** (`2.0s`, `28ms` pre-delay, `4600 Hz` lowpass + highshelf damping, wet `0.34`) → `11 kHz` lowpass → subtle soft-clip `WaveShaperNode` → `DynamicsCompressorNode` → smooth click-free `masterGain`.
- **Voices & Cues**:
  - Celesta/glockenspiel additive sine partials (`1.00`, beating twin `+3.5c`, `2.00`, `2.76`, `5.40`) with felt-hammer lowpass sweep.
  - Gentle sleigh bells (highpass + triple bandpass noise rattle + 6 staggered micro-bell FM pings).
  - Multi-layer unwrap fanfare: paper rustle → hollow lid pop → `Fadd9 → Cmaj9(#11)` arpeggio + sleigh bells.
  - Distinct Grand Reveal flourish, message send chime, save chime, and soft wooden UI tap.
- **Ambient Popover**: Compact `Sound` header button reveals SFX Mute toggle plus opt-in ambient selector (`Off` / `Fireplace` pink-noise roar + Poisson crackles / `Wind` dual stereo-panned swept bandpass), defaulted to `Off` and paused whenever the tab is hidden.

## Participant Screens & Component Responsibilities

1. **Login & Reset Gate (`portal-auth.js`)**: Wax-seal Nordic star emblem, theme/sound controls, phone input with auto-normalization note, show/hide password toggle.
2. **Event Banner (`portal-app.js`)**: `eventTitle`, optional `budgetHint` / `venueNote`, structured `Days / Hrs / Min` countdown tiles, and group gift progress bar (`phase !== 'collection'`).
3. **My Gift Profile (`portal-profile.js`)**: Live completeness checklist (`Name`, `Delivery Mode & Address`, `Likes / Wishlist`), segmented delivery toggle, structured line-by-line address with live digits-only 6-digit `pincode` sanitization, wishlist URL list (up to 8, `http:`/`https:` only).
4. **My Match & Unwrap Theater (`portal-match.js`)**:
   - In `collection`: Nordic winter ornament emblem and waiting copy.
   - In `drawn` when `unwrapped === 0`: interactive wrapped gift SVG with tilt/sheen anticipation; tapping triggers `~950ms` choreography (bow fly → ribbon vanish → lid spring pop → warm interior light flare → diamond/foil confetti + sleigh-bell fanfare) synced with `POST /api/assignment/unwrap`.
   - In `drawn` / `grand_reveal` when `unwrapped === 1`: Giftee card (copyable address, wishlist links, status/ETA/clues editor) alongside Incoming Gift card (stepper, clues, free-text guess locked at reveal, Grand Reveal banner with one-time session chime).
5. **Masked Q&A Chat (`portal-chat.js`)**: Two clearly labeled threads (`Ask my Giftee` vs `Chat with my Santa`).

## Organizer Portal (`admin.html` + `admin-app.js`)

Self-contained dual-theme Operate console (zero shared JS imports with participant portal) featuring a 3-state theme toggle, Blind Mode readiness stats & participant table, one-time temp password modal, exclusion builder, typed confirmation modals (`REDRAW`, `CLEAR_DRAW`, `GRAND_REVEAL`, `REVEAL_PAIRINGS`), and immediate audit-log DOM refresh after Break-Glass reveal.

## Frontend Security & XSS Rules

- Route all untrusted user text through `esc()` or assign via `.textContent`.
- Zero inline `onclick="..."`, `<script>`, or `<style>` / `style="..."` attributes so CSP stays strict without `'unsafe-inline'`.
- Validate wishlist URLs to `http:` / `https:` only with `rel="noopener noreferrer"`.

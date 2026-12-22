// Editorial Holiday Artwork — Geometric emblems & articulated gift theater SVG

export function renderWaxSealEmblemSvg() {
  return `
    <svg class="emblem-svg" viewBox="0 0 96 96" fill="none" role="img" aria-label="Nordic holiday star emblem">
      <circle cx="48" cy="48" r="40" fill="var(--bg)" opacity="0.72" stroke="currentColor" stroke-width="1.25" stroke-opacity="0.28"/>
      <circle cx="48" cy="48" r="32" fill="var(--surface-solid)" stroke="var(--accent-border)" stroke-width="1.4"/>
      <circle cx="48" cy="48" r="32" fill="var(--accent-soft)"/>
      <path d="M48 19 L53.4 39.6 L74 45 L53.4 50.4 L48 71 L42.6 50.4 L22 45 L42.6 39.6 Z" fill="var(--gold)" opacity="0.92"/>
      <path d="M48 28 L50.8 42.2 L65 45 L50.8 47.8 L48 62 L45.2 47.8 L31 45 L45.2 42.2 Z" fill="var(--surface-solid)" opacity="0.55"/>
      <circle cx="48" cy="45" r="3.4" fill="var(--accent)"/>
      <circle cx="29" cy="28" r="1.8" fill="var(--gold)"/>
      <circle cx="67" cy="26" r="1.6" fill="var(--gold)" opacity="0.8"/>
      <circle cx="69" cy="64" r="1.9" fill="var(--pine)" opacity="0.75"/>
    </svg>
  `;
}

export function renderOrnamentCrestSvg() {
  return `
    <svg class="emblem-svg" viewBox="0 0 96 96" fill="none" role="img" aria-label="Winter bauble emblem">
      <line x1="48" y1="6" x2="48" y2="21" stroke="var(--gold)" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="41" y="21" width="14" height="7" rx="2" fill="var(--gold)"/>
      <circle cx="48" cy="56" r="29" fill="var(--pine-soft)" stroke="var(--pine-border)" stroke-width="1.5"/>
      <circle cx="48" cy="56" r="21" stroke="var(--gold-border)" stroke-width="1.2" stroke-dasharray="3 4"/>
      <path d="M48 39 L51.5 52.5 L65 56 L51.5 59.5 L48 73 L44.5 59.5 L31 56 L44.5 52.5 Z" fill="var(--gold)"/>
      <circle cx="48" cy="56" r="3" fill="var(--accent)"/>
    </svg>
  `;
}

export function renderWrappedGiftSvg() {
  return `
    <svg class="gift-box-svg" viewBox="0 0 200 180" fill="none" role="img" aria-label="Wrapped Nordic gift box">
      <!-- Ground contact shadow -->
      <ellipse class="gift-shadow" cx="100" cy="160" rx="64" ry="9" fill="rgba(7, 13, 28, 0.28)"/>

      <!-- Warm interior light flare rising when lid lifts -->
      <g class="gift-flare">
        <ellipse cx="100" cy="86" rx="54" ry="26" fill="var(--gold)" opacity="0.55"/>
        <path d="M100 72 L66 16 L84 16 Z" fill="var(--gold)" opacity="0.28"/>
        <path d="M100 72 L116 16 L134 16 Z" fill="var(--gold)" opacity="0.28"/>
        <path d="M100 72 L91 6 L109 6 Z" fill="#fff5cc" opacity="0.45"/>
      </g>

      <!-- Gift box base -->
      <g class="gift-base">
        <rect x="38" y="76" width="124" height="82" rx="10" fill="#9e1b3c" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
        <rect x="38" y="76" width="124" height="82" rx="10" fill="url(#giftBoxShade)"/>
        <!-- Vertical gold ribbon -->
        <rect class="gift-ribbon-v" x="90" y="76" width="20" height="82" fill="#e3c25a"/>
        <rect class="gift-ribbon-v" x="97" y="76" width="6" height="82" fill="#f7e39c" opacity="0.45"/>
        <!-- Subtle top recess shadow -->
        <rect x="38" y="76" width="124" height="10" rx="2" fill="rgba(10, 12, 24, 0.24)"/>
      </g>

      <!-- Articulated lid + bow group -->
      <g class="gift-lid">
        <rect x="28" y="54" width="144" height="28" rx="8" fill="#b8294a" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
        <rect x="88" y="54" width="24" height="28" fill="#e3c25a"/>
        <rect x="96" y="54" width="8" height="28" fill="#f7e39c" opacity="0.48"/>
        <g class="gift-bow">
          <path d="M100 54 C76 22 46 25 53 45 C57 54 78 52 100 54 Z" fill="#e3c25a" stroke="#b99123" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M100 54 C124 22 154 25 147 45 C143 54 122 52 100 54 Z" fill="#e3c25a" stroke="#b99123" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M98 52 C80 34 62 34 64 43" stroke="#fff3c4" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
          <path d="M102 52 C120 34 138 34 136 43" stroke="#fff3c4" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
          <circle cx="100" cy="52" r="9.5" fill="#d4aa37" stroke="#b99123" stroke-width="1.4"/>
          <circle cx="97.5" cy="49.5" r="3" fill="#fff6cf" opacity="0.6"/>
        </g>
      </g>

      <!-- Subtle floating diamond glints -->
      <path class="gift-sparkle s1" d="M26 36 L28.5 28 L31 36 L39 38.5 L31 41 L28.5 49 L26 41 L18 38.5 Z" fill="#e3c25a"/>
      <path class="gift-sparkle s2" d="M170 28 L172 22 L174 28 L180 30 L174 32 L172 38 L170 32 L164 30 Z" fill="#9fd0de"/>

      <defs>
        <linearGradient id="giftBoxShade" x1="38" y1="76" x2="162" y2="158" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="rgba(255,255,255,0.12)"/>
          <stop offset="50%" stop-color="rgba(255,255,255,0)"/>
          <stop offset="100%" stop-color="rgba(6,10,24,0.34)"/>
        </linearGradient>
      </defs>
    </svg>
  `;
}

// Keep alias for any clean semantic callers
export const renderSantaBearSvg = renderWaxSealEmblemSvg;

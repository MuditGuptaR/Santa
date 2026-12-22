import { playSantaHoHoHo } from './audio.js';
import { prefersReducedMotion } from './shared.js';

function buildPineRidgePath(width, height, seed, { treeCount, baseMin, baseMax, treeMin, treeMax }) {
  let s = seed >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const hillPts = [];
  const segs = 12;
  for (let i = 0; i <= segs; i += 1) {
    const x = (i / segs) * width;
    const wave =
      Math.sin((i / segs) * Math.PI * 2 + seed) * (baseMax - baseMin) * 0.42 +
      Math.cos((i / segs) * Math.PI * 4 + seed * 0.5) * (baseMax - baseMin) * 0.2;
    const y = height - ((baseMin + baseMax) * 0.5 + wave);
    hillPts.push([x, y]);
  }

  let hillsD = `M 0 ${height}`;
  for (const [x, y] of hillPts) {
    hillsD += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  hillsD += ` L ${width} ${height} Z`;

  let treesD = '';
  for (let i = 0; i < treeCount; i += 1) {
    const tx = ((i + rand() * 0.65) / treeCount) * width;
    const norm = (tx / width) * segs;
    const idx = Math.min(segs - 1, Math.floor(norm));
    const frac = norm - idx;
    const groundY = hillPts[idx][1] + (hillPts[idx + 1][1] - hillPts[idx][1]) * frac + 6;
    const th = treeMin + rand() * (treeMax - treeMin);
    const tw = th * (0.28 + rand() * 0.08);

    const tiers = 3;
    for (let t = 0; t < tiers; t += 1) {
      const topY = groundY - th + t * th * 0.24;
      const botY = groundY - th * (0.48 - t * 0.22);
      const w = tw * (0.55 + t * 0.28);
      treesD += ` M ${tx.toFixed(1)} ${topY.toFixed(1)} L ${(tx - w).toFixed(1)} ${botY.toFixed(1)} L ${(tx + w).toFixed(1)} ${botY.toFixed(1)} Z`;
    }
  }

  return `${hillsD} ${treesD}`;
}

// Reindeer with articulated 2-segment legs (upper hip/shoulder + lower knee/fetlock) & nodding head
function renderArticulatedDeer(idx, x, y, scale, isLead = false) {
  return `
    <g transform="translate(${x} ${y}) scale(${scale})">
      <g class="deer-body" data-deer="${idx}">
        <!-- Tail -->
        <path class="sleigh-body-fill" d="M2 18 C-3 15 -4 11 0 10 C3 12 4 15 4 18 Z"/>

        <!-- Far rear 2-segment leg -->
        <g data-leg="rr1" transform="translate(10 22)">
          <path class="sleigh-stroke" d="M0 0 L-2 10" stroke-width="2.1" stroke-linecap="round" fill="none" opacity="0.72"/>
          <g data-knee="rr1" transform="translate(-2 10)">
            <path class="sleigh-stroke" d="M0 0 L2 10" stroke-width="1.9" stroke-linecap="round" fill="none" opacity="0.72"/>
          </g>
        </g>

        <!-- Far front 2-segment leg -->
        <g data-leg="rf1" transform="translate(27 20)">
          <path class="sleigh-stroke" d="M0 0 L5 9" stroke-width="2.1" stroke-linecap="round" fill="none" opacity="0.72"/>
          <g data-knee="rf1" transform="translate(5 9)">
            <path class="sleigh-stroke" d="M0 0 L3 9" stroke-width="1.9" stroke-linecap="round" fill="none" opacity="0.72"/>
          </g>
        </g>

        <!-- Sleek torso -->
        <path class="sleigh-body-fill" d="M3 19 C4 13 11 12 19 14 C25 15 29 14 31 11 L35 19 C32 24 25 25 17 25 C9 25 4 23 3 19 Z"/>

        <!-- Near rear 2-segment leg -->
        <g data-leg="rr0" transform="translate(8 22)">
          <path class="sleigh-stroke" d="M0 0 L-3 11" stroke-width="2.5" stroke-linecap="round" fill="none"/>
          <g data-knee="rr0" transform="translate(-3 11)">
            <path class="sleigh-stroke" d="M0 0 L3 10" stroke-width="2.2" stroke-linecap="round" fill="none"/>
          </g>
        </g>

        <!-- Near front 2-segment leg -->
        <g data-leg="rf0" transform="translate(29 20)">
          <path class="sleigh-stroke" d="M0 0 L6 9" stroke-width="2.5" stroke-linecap="round" fill="none"/>
          <g data-knee="rf0" transform="translate(6 9)">
            <path class="sleigh-stroke" d="M0 0 L5 9" stroke-width="2.2" stroke-linecap="round" fill="none"/>
          </g>
        </g>

        <!-- Articulated neck, head & antlers -->
        <g data-head="${idx}" transform="translate(31 14)">
          <path class="sleigh-body-fill" d="M-2 2 L3 -9 C4 -11 7 -11 9 -10 L14 -7 C16 -6 15 -4 13 -3 L8 -3 L3 5 Z"/>
          <path class="sleigh-stroke" d="M6 -10 C5 -16 2 -20 -2 -22 M3 -17 L0 -15 M5 -19 L8 -23 M7 -10 C9 -15 12 -19 15 -20 M11 -16 L14 -14" stroke-width="1.5" stroke-linecap="round" fill="none"/>
          <path class="sleigh-accent-fill" d="M-2 1 L3 3 L1 6 L-4 4 Z"/>
          ${
            isLead
              ? '<circle class="rudolph-nose-glow" cx="15" cy="-6" r="4.5"/><circle cx="14.8" cy="-6" r="2.2" fill="#e64060"/>'
              : ''
          }
        </g>
      </g>
    </g>
  `;
}

function renderSleighSvg() {
  return `
    <svg class="sleigh-svg" viewBox="0 0 432 116" fill="none" aria-hidden="true">
      <g id="sleigh-flip-group">
        <!-- Rear swinging lantern -->
        <g id="sleigh-lantern-pivot" transform="translate(26 57)">
          <g id="sleigh-lantern-anchor">
            <path class="sleigh-stroke" d="M0 0 L-8 5" stroke-width="1.5" stroke-linecap="round"/>
            <circle class="sleigh-lantern-glow" cx="-8" cy="7" r="14"/>
            <circle class="sleigh-lantern-glow" cx="-8" cy="7" r="8"/>
            <circle class="sleigh-lantern-core" cx="-8" cy="7" r="3.4"/>
          </g>
        </g>

        <!-- Sleigh runners -->
        <path class="sleigh-stroke" d="M16 86 C15 94 24 98 38 98 L112 98 C129 98 138 89 137 80 C136 74 130 73 127 77 C126 79 128 82 131 81" stroke-width="2.6" stroke-linecap="round" fill="none"/>
        <path class="sleigh-stroke" d="M44 84 L44 98 M96 84 L96 98" stroke-width="2.2" stroke-linecap="round"/>

        <!-- Gift sack -->
        <path class="sleigh-body-fill" d="M36 60 C34 47 43 41 54 44 C63 46 65 53 64 62 Z"/>
        <path class="sleigh-body-fill" d="M42 44 C41 39 45 38 48 41 C51 38 55 39 54 44 Z"/>

        <!-- Santa silhouette + classic brimmed hat & flowing tail -->
        <path class="sleigh-accent-fill" d="M62 66 C61 54 67 46 76 46 C84 46 88 53 89 66 Z"/>
        <circle class="sleigh-body-fill" cx="76" cy="39" r="6.8"/>
        <path class="sleigh-beard-fill" d="M76 42.5 C81.5 41.8 84.5 45.8 81.5 49.8 C78 51 74 49 73.5 44.8 Z"/>
        <!-- Flowing tail pivoted inside the hat crown so there is zero gap or kink -->
        <g id="santa-hat-tip" transform="translate(73.5 29)">
          <path class="sleigh-accent-fill" d="M3 -1.2 C-2 -3.6 -9.5 -2.2 -13.5 4.2 C-9.2 2.4 -4.4 2.2 2 4.2 Z"/>
          <circle class="sleigh-beard-fill" cx="-14.2" cy="4.6" r="2.7"/>
        </g>
        <!-- Hat crown + fluffy cream brim -->
        <path class="sleigh-accent-fill" d="M68.5 35.2 C70 25.5 79.5 24 83.6 33.4 Z"/>
        <rect class="sleigh-beard-fill" x="67.6" y="33.1" width="17" height="4.2" rx="2.1" transform="rotate(-7 76 35)"/>
        <!-- Santa arm -->
        <path class="sleigh-stroke" d="M84 55 L99 58" stroke-width="3.2" stroke-linecap="round"/>

        <!-- Sleigh body -->
        <path class="sleigh-body-fill" d="M24 75 C23 63 28 55 39 55 L64 55 L73 68 L104 68 C113 68 119 59 125 55 C131 51 136 56 132 63 C126 74 119 86 104 86 L40 86 C30 86 25 82 24 75 Z"/>
        <path class="sleigh-accent-fill" d="M26 59 L63 59 L71 71 L106 71 L106 74 L69 74 L61 62 L26 62 Z" opacity="0.88"/>

        <!-- Dynamic flexing reins -->
        <path id="reins-upper" class="sleigh-stroke" d="M99 58 Q132 70 164 62 Q196 60 228 55 Q262 52 293 47 Q326 44 356 39" stroke-width="1.25" fill="none" opacity="0.72"/>
        <path id="reins-lower" class="sleigh-stroke" d="M99 58 Q135 63 174 58 Q216 53 240 50" stroke-width="0.9" fill="none" opacity="0.45"/>

        <!-- 4 articulated reindeer -->
        ${renderArticulatedDeer(3, 150, 44, 0.86, false)}
        ${renderArticulatedDeer(2, 213, 37, 0.9, false)}
        ${renderArticulatedDeer(1, 278, 30, 0.95, false)}
        ${renderArticulatedDeer(0, 343, 22, 1.0, true)}
      </g>
    </svg>
  `;
}

function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    dx:
      3 * uu * (p1.x - p0.x) +
      6 * u * t * (p2.x - p1.x) +
      3 * tt * (p3.x - p2.x),
    dy:
      3 * uu * (p1.y - p0.y) +
      6 * u * t * (p2.y - p1.y) +
      3 * tt * (p3.y - p2.y),
  };
}

let mounted = false;

function renderCrescentMoonSvg() {
  return `
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <defs>
        <mask id="crescent-cut-mask">
          <rect width="100" height="100" fill="#000"/>
          <circle cx="49" cy="51" r="35" fill="#fff"/>
          <circle cx="65" cy="39" r="29" fill="#000"/>
        </mask>
        <radialGradient id="crescentGrad" cx="32%" cy="32%" r="72%">
          <stop offset="0%" stop-color="#f8fbff"/>
          <stop offset="58%" stop-color="#d2e0f0"/>
          <stop offset="100%" stop-color="#9cb2cc"/>
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill="url(#crescentGrad)" mask="url(#crescent-cut-mask)"/>
      <path class="moon-companion-star" d="M71 25 L72.8 31.2 L79 33 L72.8 34.8 L71 41 L69.2 34.8 L63 33 L69.2 31.2 Z" fill="#f3dca0"/>
    </svg>
  `;
}

function renderSunSvg() {
  let rays = '';
  for (let i = 0; i < 12; i += 1) {
    const angle = i * 30;
    const len = i % 2 === 0 ? 44 : 39;
    rays += `<line x1="50" y1="${50 - 30}" x2="50" y2="${50 - len}" stroke="#f2be4c" stroke-width="${i % 2 === 0 ? '3.2' : '2.2'}" stroke-linecap="round" transform="rotate(${angle} 50 50)"/>`;
  }
  return `
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="sunDiscGrad" cx="38%" cy="34%" r="70%">
          <stop offset="0%" stop-color="#fff9db"/>
          <stop offset="55%" stop-color="#f7c852"/>
          <stop offset="100%" stop-color="#e39a22"/>
        </radialGradient>
      </defs>
      <g class="sun-rays">${rays}</g>
      <circle cx="50" cy="50" r="24" fill="url(#sunDiscGrad)"/>
      <circle cx="43" cy="43" r="6" fill="#fffdf2" opacity="0.35"/>
    </svg>
  `;
}

export function mountWinterSky() {
  if (mounted) return;
  mounted = true;

  const farPath = buildPineRidgePath(1200, 180, 11, {
    treeCount: 22,
    baseMin: 46,
    baseMax: 78,
    treeMin: 26,
    treeMax: 44,
  });
  const midPath = buildPineRidgePath(1200, 180, 47, {
    treeCount: 18,
    baseMin: 28,
    baseMax: 52,
    treeMin: 34,
    treeMax: 60,
  });
  const nearPath = buildPineRidgePath(1200, 180, 93, {
    treeCount: 14,
    baseMin: 12,
    baseMax: 28,
    treeMin: 44,
    treeMax: 76,
  });

  const wrapper = document.createElement('div');
  wrapper.className = 'sky-backdrop';
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.innerHTML = `
    <div class="sky-layer sky-layer-night"></div>
    <div class="sky-layer sky-layer-day"></div>
    <div id="sky-horizon-wash" class="sky-horizon-wash"></div>
    <div class="sky-aurora"></div>
    <div class="sky-celestial" id="sky-celestial">
      <div class="celestial-body celestial-moon">${renderCrescentMoonSvg()}</div>
      <div class="celestial-body celestial-sun">${renderSunSvg()}</div>
    </div>
    <canvas id="sky-canvas" class="sky-canvas"></canvas>
    <div class="sleigh-stage">
      <div id="sleigh-flight" class="sleigh-flight" title="Tap Santa for a sleigh bell sparkle">
        ${renderSleighSvg()}
      </div>
    </div>
    <div class="pine-horizon">
      <svg class="pine-layer pine-far" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMax slice"><path d="${farPath}"/></svg>
      <svg class="pine-layer pine-mid" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMax slice"><path d="${midPath}"/></svg>
      <svg class="pine-layer pine-near" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMax slice"><path d="${nearPath}"/></svg>
    </div>
  `;

  document.body.prepend(wrapper);

  const canvas = wrapper.querySelector('#sky-canvas');
  const ctx = canvas.getContext('2d');
  const moonEl = wrapper.querySelector('#sky-celestial');
  const washEl = wrapper.querySelector('#sky-horizon-wash');
  const flightEl = wrapper.querySelector('#sleigh-flight');
  const flipGroup = wrapper.querySelector('#sleigh-flip-group');
  const lanternPivot = wrapper.querySelector('#sleigh-lantern-pivot');
  const lanternAnchor = wrapper.querySelector('#sleigh-lantern-anchor');
  const hatTip = wrapper.querySelector('#santa-hat-tip');
  const reinsUpper = wrapper.querySelector('#reins-upper');
  const reinsLower = wrapper.querySelector('#reins-lower');

  const deerNodes = [0, 1, 2, 3].map((i) => {
    const body = wrapper.querySelector(`[data-deer="${i}"]`);
    return {
      body,
      head: wrapper.querySelector(`[data-head="${i}"]`),
      rf0: body.querySelector('[data-leg="rf0"]'),
      rf0k: body.querySelector('[data-knee="rf0"]'),
      rf1: body.querySelector('[data-leg="rf1"]'),
      rf1k: body.querySelector('[data-knee="rf1"]'),
      rr0: body.querySelector('[data-leg="rr0"]'),
      rr0k: body.querySelector('[data-knee="rr0"]'),
      rr1: body.querySelector('[data-leg="rr1"]'),
      rr1k: body.querySelector('[data-knee="rr1"]'),
      phase: i * 1.15 + Math.random() * 0.4,
    };
  });

  if (!ctx || !flightEl) return;

  let width = 0;
  let height = 0;
  let stars = [];
  let flakes = [];
  const embers = [];
  const wishStars = [];
  const fallingGifts = [];

  const GIFT_PALETTES = [
    { box: '#b8294a', ribbon: '#f3d27a', canopy: '#f5efe6', stripe: '#b8294a' },
    { box: '#2a6f86', ribbon: '#f5efe6', canopy: '#f5efe6', stripe: '#2a6f86' },
    { box: '#d4a634', ribbon: '#9f1239', canopy: '#faf3e6', stripe: '#d4a634' },
  ];

  function spawnFallingGift(x, y, scale = 0.85, forceParachute = false) {
    if (fallingGifts.length >= 8) return;
    const palette = GIFT_PALETTES[Math.floor(Math.random() * GIFT_PALETTES.length)];
    const hasParachute = forceParachute || Math.random() < 0.74;
    const size = (11 + Math.random() * 4.5) * Math.max(0.65, Math.min(1.18, scale));
    fallingGifts.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 0.42,
      vy: hasParachute ? 0.58 + Math.random() * 0.34 : 0.95 + Math.random() * 0.42,
      size,
      hasParachute,
      palette,
      rot: (Math.random() - 0.5) * 0.35,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (0.018 + Math.random() * 0.022),
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 1.5 + Math.random() * 0.8,
      driftAmp: hasParachute ? 0.52 + Math.random() * 0.25 : 0.22,
      life: 1,
    });
  }

  function drawFallingGift(g, timeSec, dark) {
    const s = g.size;
    const alpha = Math.max(0, Math.min(1, g.life));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(g.x, g.y);

    if (g.hasParachute) {
      const sway = Math.sin(timeSec * g.swaySpeed + g.swayPhase) * 0.24;
      ctx.rotate(sway);

      const cy = -s * 1.65;
      const cr = s * 0.95;

      // Delicate strings from canopy rim to box top
      ctx.strokeStyle = dark ? 'rgba(241, 245, 249, 0.72)' : 'rgba(36, 54, 79, 0.62)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-cr * 0.86, cy);
      ctx.lineTo(-s * 0.14, -s * 0.52);
      ctx.moveTo(cr * 0.86, cy);
      ctx.lineTo(s * 0.14, -s * 0.52);
      ctx.moveTo(0, cy - cr * 0.04);
      ctx.lineTo(0, -s * 0.52);
      ctx.stroke();

      // Parachute canopy dome
      ctx.fillStyle = g.palette.canopy;
      ctx.strokeStyle = dark ? 'rgba(15, 27, 51, 0.25)' : 'rgba(36, 54, 79, 0.28)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, cy, cr, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center accent stripe on canopy
      ctx.fillStyle = g.palette.stripe;
      ctx.beginPath();
      ctx.ellipse(0, cy - cr * 0.48, cr * 0.28, cr * 0.48, 0, Math.PI, 0, false);
      ctx.lineTo(cr * 0.28, cy);
      ctx.lineTo(-cr * 0.28, cy);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.rotate(g.rot);
    }

    // Gift box body
    const bw = s;
    const bh = s * 0.86;
    ctx.fillStyle = g.palette.box;
    ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 27, 51, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, Math.max(1.5, s * 0.14));
    } else {
      ctx.rect(-bw * 0.5, -bh * 0.5, bw, bh);
    }
    ctx.fill();
    ctx.stroke();

    // Cross ribbon
    const rw = Math.max(2, s * 0.2);
    ctx.fillStyle = g.palette.ribbon;
    ctx.fillRect(-rw * 0.5, -bh * 0.5, rw, bh);
    ctx.fillRect(-bw * 0.5, -rw * 0.5, bw, rw);

    // Tiny bow loops on top
    ctx.strokeStyle = g.palette.ribbon;
    ctx.lineWidth = Math.max(1.1, s * 0.11);
    ctx.beginPath();
    ctx.ellipse(-s * 0.15, -bh * 0.58, s * 0.14, s * 0.09, -0.45, 0, Math.PI * 2);
    ctx.ellipse(s * 0.15, -bh * 0.58, s * 0.14, s * 0.09, 0.45, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function initParticles() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const starCount = Math.min(115, Math.max(48, Math.floor((width * height) / 11000)));
    stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.74,
      r: Math.random() * 1.45 + 0.45,
      baseAlpha: Math.random() * 0.55 + 0.25,
      speed: Math.random() * 1.8 + 0.7,
      phase: Math.random() * Math.PI * 2,
    }));

    const flakeCount = Math.min(92, Math.max(40, Math.floor((width * height) / 14000)));
    flakes = Array.from({ length: flakeCount }, () => {
      const layer = Math.random();
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.8 + layer * 1.9,
        vy: 0.26 + layer * 0.68,
        vx: (Math.random() - 0.5) * 0.34,
        swayAmp: 0.25 + layer * 0.45,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.18 + layer * 0.44,
      };
    });
  }

  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  let nightMix = isDark() ? 1 : 0; // Smoothly lerped 1 (night) <-> 0 (day)

  // Procedural varied flight pass generator (any direction, depth, height, curve & breather)
  let lastArchetype = '';
  let passCount = 0;

  function pickNextPass(initialStart = false) {
    passCount += 1;
    const w = width || window.innerWidth;
    const h = height || window.innerHeight;
    const margin = 440;
    const mobileScale = w < 640 ? 0.68 : 1.0;

    // Every ~4th pass (never on first load), do a rare tiny moon-silhouette crossing
    const archetypes = ['high-soar', 'pine-skim', 'wave-swoop', 'diag-dive', 'diag-climb'];
    if (passCount >= 3 && passCount % 3 === 0) {
      archetypes.push('moon-cross');
    }
    const candidates = archetypes.filter((a) => a !== lastArchetype);
    const archetype = initialStart
      ? 'high-soar'
      : candidates[Math.floor(Math.random() * candidates.length)];
    lastArchetype = archetype;

    const dir = initialStart ? 1 : Math.random() < 0.5 ? 1 : -1;
    const fromX = dir === 1 ? -margin : w + margin;
    const toX = dir === 1 ? w + margin : -margin;

    let p0, p1, p2, p3, scaleStart, scaleEnd, duration, breather, wishChance;

    if (archetype === 'moon-cross' && moonEl) {
      const m = moonEl.getBoundingClientRect();
      const my = m.top + m.height * 0.52;
      p0 = { x: fromX, y: my + (Math.random() - 0.5) * 40 };
      p1 = { x: fromX + (toX - fromX) * 0.33, y: my - 24 - Math.random() * 20 };
      p2 = { x: fromX + (toX - fromX) * 0.68, y: my + 12 - Math.random() * 20 };
      p3 = { x: toX, y: my - 18 + (Math.random() - 0.5) * 30 };
      scaleStart = 0.38 * mobileScale;
      scaleEnd = 0.44 * mobileScale;
      duration = 21 + Math.random() * 5;
      breather = 5 + Math.random() * 5;
      wishChance = 0.85;
    } else if (archetype === 'pine-skim') {
      const lowY = h * (0.64 + Math.random() * 0.08);
      p0 = { x: fromX, y: lowY - h * (0.14 + Math.random() * 0.06) };
      p1 = { x: w * (dir === 1 ? 0.28 : 0.72), y: lowY + 28 };
      p2 = { x: w * (dir === 1 ? 0.68 : 0.32), y: lowY - 62 - Math.random() * 35 };
      p3 = { x: toX, y: h * (0.28 + Math.random() * 0.14) };
      scaleStart = 1.1 * mobileScale;
      scaleEnd = 0.72 * mobileScale;
      duration = 15 + Math.random() * 4;
      breather = 5 + Math.random() * 6;
      wishChance = 0.75;
    } else if (archetype === 'wave-swoop') {
      const midY = h * (0.18 + Math.random() * 0.14);
      p0 = { x: fromX, y: midY + (Math.random() < 0.5 ? -50 : 60) };
      p1 = { x: w * (dir === 1 ? 0.25 : 0.75), y: midY + 135 };
      p2 = { x: w * (dir === 1 ? 0.72 : 0.28), y: midY - 110 };
      p3 = { x: toX, y: midY + 25 };
      scaleStart = 0.48 * mobileScale;
      scaleEnd = 0.98 * mobileScale;
      duration = 16 + Math.random() * 4;
      breather = 4 + Math.random() * 5;
      wishChance = 0.9;
    } else if (archetype === 'diag-dive') {
      p0 = { x: fromX, y: h * (0.04 + Math.random() * 0.06) };
      p1 = { x: w * (dir === 1 ? 0.3 : 0.7), y: h * 0.18 };
      p2 = { x: w * (dir === 1 ? 0.7 : 0.3), y: h * 0.44 };
      p3 = { x: toX, y: h * (0.52 + Math.random() * 0.12) };
      scaleStart = 0.4 * mobileScale;
      scaleEnd = 1.08 * mobileScale;
      duration = 14 + Math.random() * 4;
      breather = 5 + Math.random() * 6;
      wishChance = 0.65;
    } else if (archetype === 'diag-climb') {
      p0 = { x: fromX, y: h * (0.5 + Math.random() * 0.12) };
      p1 = { x: w * (dir === 1 ? 0.32 : 0.68), y: h * 0.28 };
      p2 = { x: w * (dir === 1 ? 0.68 : 0.32), y: h * 0.14 };
      p3 = { x: toX, y: h * (0.03 + Math.random() * 0.06) };
      scaleStart = 1.06 * mobileScale;
      scaleEnd = 0.42 * mobileScale;
      duration = 17 + Math.random() * 4;
      breather = 5 + Math.random() * 5;
      wishChance = 0.7;
    } else {
      // high-soar (clean hero opening arc)
      const yA = h * (0.14 + Math.random() * 0.05);
      const yB = h * (0.06 + Math.random() * 0.05);
      p0 = { x: fromX, y: yA };
      p1 = { x: w * (dir === 1 ? 0.28 : 0.72), y: yB - 26 };
      p2 = { x: w * (dir === 1 ? 0.66 : 0.34), y: yB + 12 };
      p3 = { x: toX, y: yB - 14 };
      scaleStart = 0.56 * mobileScale;
      scaleEnd = 0.94 * mobileScale;
      duration = 18 + Math.random() * 4;
      breather = 4.5 + Math.random() * 5;
      wishChance = 0.8;
    }

    const dropCount = 1 + Math.floor(Math.random() * 3);
    const span = 0.52 / dropCount;
    const giftDrops = initialStart
      ? [0.42, 0.64]
      : Array.from(
          { length: dropCount },
          (_, i) => 0.24 + i * span + Math.random() * span * 0.7
        );

    return {
      archetype,
      dir,
      p0,
      p1,
      p2,
      p3,
      scaleStart,
      scaleEnd,
      duration,
      breather,
      progress: initialStart ? (w < 640 ? 0.45 : 0.35) : 0, // Start clearly in open sky on page load
      waiting: 0,
      willDropWish: Math.random() < wishChance,
      wishAt: 0.35 + Math.random() * 0.3,
      giftDrops,
      smoothedAngle: 0,
      strideClock: 0,
      currentScale: scaleStart,
    };
  }

  let currentPass = null;
  let lastTs = 0;

  function spawnSparkBurst(cx, cy, count = 22) {
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.8;
      embers.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.5,
        r: 1.5 + Math.random() * 2.6,
        life: 1,
        decay: 0.015 + Math.random() * 0.018,
      });
    }
  }

  flightEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = flightEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    spawnSparkBurst(cx, cy, 26);
    if (currentPass) {
      const sackX = currentPass.dir === 1 ? rect.left + rect.width * 0.22 : rect.left + rect.width * 0.78;
      spawnFallingGift(sackX, rect.top + rect.height * 0.55, currentPass.currentScale || 0.9, true);
    }
    playSantaHoHoHo();
  });

  function updateSleigh(dt, timeSec) {
    if (!currentPass) currentPass = pickNextPass(true);
    const p = currentPass;

    if (p.waiting > 0) {
      p.waiting -= dt;
      flightEl.style.opacity = '0';
      flightEl.style.pointerEvents = 'none';
      if (p.waiting <= 0) {
        currentPass = pickNextPass(false);
      }
      return;
    }

    // Evaluate curve position & slope; speed gently accelerates downhill, floats lightly uphill
    const pos = evalCubicBezier(p.p0, p.p1, p.p2, p.p3, p.progress);
    const slopeFactor = Math.max(0.76, Math.min(1.36, 1 + (pos.dy / Math.max(300, width)) * 0.55));
    p.progress += (dt / p.duration) * slopeFactor;

    if (p.progress >= 1) {
      p.waiting = p.breather;
      flightEl.style.opacity = '0';
      flightEl.style.pointerEvents = 'none';
      return;
    }

    const updated = evalCubicBezier(p.p0, p.p1, p.p2, p.p3, p.progress);
    // Gentle organic floating bob superimposed on the spline
    const bobY = Math.sin(timeSec * 1.9 + p.strideClock * 0.12) * 5.5;
    const x = updated.x - 180;
    const y = updated.y - 48 + bobY;

    // Tangent pitch angle in direction of travel, gently damped & clamped
    const travelDx = Math.abs(updated.dx) < 1 ? 1 : updated.dx;
    let rawAngle = (Math.atan2(updated.dy, travelDx) * 180) / Math.PI;
    if (p.dir === -1) {
      rawAngle = (Math.atan2(updated.dy, -updated.dx) * 180) / Math.PI * -1;
    }
    rawAngle = Math.max(-15, Math.min(15, rawAngle));
    p.smoothedAngle += (rawAngle - p.smoothedAngle) * Math.min(1, dt * 4.5);

    const midDepth = Math.sin(p.progress * Math.PI) * 0.08;
    const sc = p.scaleStart + (p.scaleEnd - p.scaleStart) * p.progress + midDepth;
    p.currentScale = sc;

    // Soft fade in/out at edges
    const edgeFade = Math.min(1, p.progress / 0.06, (1 - p.progress) / 0.06);
    const depthAlpha = p.archetype === 'moon-cross' ? 0.78 : 0.94;
    flightEl.style.opacity = (edgeFade * depthAlpha).toFixed(3);
    flightEl.style.pointerEvents = edgeFade > 0.2 ? 'auto' : 'none';
    flightEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(3)}) rotate(${p.smoothedAngle.toFixed(2)}deg)`;
    flipGroup.setAttribute('transform', p.dir === -1 ? 'translate(432 0) scale(-1 1)' : '');

    // Articulated organic reindeer gallop (2-segment hip + knee bend, nodding head)
    p.strideClock += dt * (4.9 + (slopeFactor - 0.8) * 3.0);
    for (const d of deerNodes) {
      const ph = p.strideClock + d.phase;
      const bodyY = Math.sin(ph) * 3.6;
      const bodyPitch = Math.cos(ph) * 3.8;
      d.body.setAttribute('transform', `translate(0 ${bodyY.toFixed(2)}) rotate(${bodyPitch.toFixed(2)} 18 19)`);
      if (d.head) {
        const nod = Math.sin(ph - 0.55) * 4.5;
        d.head.setAttribute('transform', `translate(31 14) rotate(${nod.toFixed(2)})`);
      }

      const animateLeg = (hip, knee, offset, isFront) => {
        const s = Math.sin(ph + offset);
        const c = Math.cos(ph + offset);
        const hipAng = isFront ? s * 28 - 4 : s * 26 + 4;
        // Tuck knee strongly when swinging forward/up, straighten when extending
        const kneeAng = isFront ? Math.max(-8, -c * 38 - 10) : Math.min(10, c * 32 + 12);
        hip.setAttribute(
          'transform',
          `translate(${isFront ? (offset === 0 ? 29 : 27) : offset === 0 ? 8 : 10} ${isFront ? 20 : 22}) rotate(${hipAng.toFixed(1)})`
        );
        knee.setAttribute(
          'transform',
          `translate(${isFront ? (offset === 0 ? 6 : 5) : offset === 0 ? -3 : -2} ${isFront ? 9 : offset === 0 ? 11 : 10}) rotate(${kneeAng.toFixed(1)})`
        );
      };

      animateLeg(d.rf0, d.rf0k, 0.0, true);
      animateLeg(d.rf1, d.rf1k, 0.65, true);
      animateLeg(d.rr0, d.rr0k, 2.55, false);
      animateLeg(d.rr1, d.rr1k, 3.2, false);
    }

    // Secondary physics: swinging lantern pendulum & flowing Santa hat lag
    if (lanternPivot) {
      const sway = Math.sin(timeSec * 3.1) * 7 + p.smoothedAngle * 0.45;
      lanternPivot.setAttribute('transform', `translate(26 57) rotate(${sway.toFixed(1)})`);
    }
    if (hatTip) {
      const flap = Math.sin(timeSec * 4.0) * 4.0 + Math.cos(p.strideClock * 0.65) * 2.0 - p.smoothedAngle * 0.18;
      hatTip.setAttribute('transform', `translate(73.5 29) rotate(${flap.toFixed(1)})`);
    }

    // Flexing reins following gallop undulation
    if (reinsUpper && reinsLower) {
      const w1 = Math.sin(p.strideClock + 1.2) * 3.2;
      const w2 = Math.sin(p.strideClock + 2.4) * 2.8;
      reinsUpper.setAttribute(
        'd',
        `M99 58 Q132 ${(70 + w1).toFixed(1)} 164 ${(62 + w2 * 0.5).toFixed(1)} Q196 ${(60 - w1 * 0.6).toFixed(1)} 228 ${(55 + w2 * 0.4).toFixed(1)} Q262 ${(52 + w1 * 0.4).toFixed(1)} 293 47 Q326 ${(44 + w2 * 0.3).toFixed(1)} 356 39`
      );
      reinsLower.setAttribute(
        'd',
        `M99 58 Q135 ${(63 + w2 * 0.6).toFixed(1)} 174 ${(58 - w1 * 0.4).toFixed(1)} Q216 ${(53 + w1 * 0.3).toFixed(1)} 240 50`
      );
    }

    // Depth-aware lantern stardust embers
    if (lanternAnchor && edgeFade > 0.3 && embers.length < 64 && Math.random() < 0.78) {
      const rect = lanternAnchor.getBoundingClientRect();
      if (rect.right > -20 && rect.left < width + 20) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const driftDir = p.dir === 1 ? -1 : 1;
        embers.push({
          x: cx + (Math.random() - 0.5) * 5 * sc,
          y: cy + (Math.random() - 0.5) * 6 * sc,
          vx: driftDir * (0.4 + Math.random() * 0.9) * Math.max(0.55, sc),
          vy: (Math.random() - 0.35) * 0.48,
          r: (1.0 + Math.random() * 2.1) * Math.max(0.5, sc),
          life: 1,
          decay: 0.012 + Math.random() * 0.016,
        });
      }
    }

    // Occasional falling wish star / warm sparkle drifting down over the pines
    if (p.willDropWish && p.progress >= p.wishAt && wishStars.length < 3) {
      p.willDropWish = false;
      const rect = flightEl.getBoundingClientRect();
      const sackX = p.dir === 1 ? rect.left + rect.width * 0.22 : rect.left + rect.width * 0.78;
      wishStars.push({
        x: sackX,
        y: rect.top + rect.height * 0.58,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.72 + Math.random() * 0.42,
        swayPhase: Math.random() * Math.PI * 2,
        size: 5 + Math.random() * 3,
        life: 1,
      });
    }

    // Drop tiny wrapped gifts gently from Santa's sack mid-flight
    while (p.giftDrops && p.giftDrops.length > 0 && p.progress >= p.giftDrops[0]) {
      p.giftDrops.shift();
      const rect = flightEl.getBoundingClientRect();
      if (rect.right > 20 && rect.left < width - 20) {
        const sackX = p.dir === 1 ? rect.left + rect.width * 0.2 : rect.left + rect.width * 0.8;
        spawnFallingGift(sackX, rect.top + rect.height * 0.52, sc, false);
        spawnSparkBurst(sackX, rect.top + rect.height * 0.52, 6);
      }
    }
  }

  function drawStar(cx, cy, size, alpha, color) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.28, -size * 0.28);
    ctx.lineTo(size, 0);
    ctx.lineTo(size * 0.28, size * 0.28);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * 0.28, size * 0.28);
    ctx.lineTo(-size, 0);
    ctx.lineTo(-size * 0.28, -size * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawStaticOrFrame(timeSec, dt, animate) {
    ctx.clearRect(0, 0, width, height);
    const targetNight = isDark() ? 1 : 0;
    if (animate) {
      nightMix += (targetNight - nightMix) * Math.min(1, dt * 3.2);
    } else {
      nightMix = targetNight;
    }

    // 1. Twinkling stars fade smoothly out at sunrise & back in at dusk
    if (nightMix > 0.02) {
      ctx.fillStyle = '#eef4ff';
      for (const s of stars) {
        const twinkle = animate
          ? 0.6 + 0.4 * Math.sin(timeSec * s.speed + s.phase)
          : 0.82;
        ctx.globalAlpha = s.baseAlpha * twinkle * nightMix;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Update organic sleigh flight
    if (animate) {
      updateSleigh(dt, timeSec);
    }

    // 3. Stardust embers (warm gold in twilight, subtle shimmer in daylight)
    const dark = nightMix > 0.5;
    for (let i = embers.length - 1; i >= 0; i -= 1) {
      const e = embers[i];
      if (animate) {
        e.x += e.vx;
        e.y += e.vy;
        e.life -= e.decay;
      }
      if (e.life <= 0) {
        embers.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = e.life * (dark ? 0.82 : 0.58);
      ctx.fillStyle = dark ? '#f6d476' : '#c99322';
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * (0.4 + 0.6 * e.life), 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Falling wish stars dropped occasionally from Santa's sleigh
    for (let i = wishStars.length - 1; i >= 0; i -= 1) {
      const wStar = wishStars[i];
      if (animate) {
        wStar.y += wStar.vy;
        wStar.x += wStar.vx + Math.sin(timeSec * 1.4 + wStar.swayPhase) * 0.45;
        wStar.life -= 0.0028;
        if (wStar.y > height - 20 || wStar.life <= 0) {
          wishStars.splice(i, 1);
          continue;
        }
      }
      drawStar(wStar.x, wStar.y, wStar.size, wStar.life * 0.9, dark ? '#fbe296' : '#c99322');
      // Subtle fading vertical trail
      ctx.globalAlpha = wStar.life * 0.28;
      ctx.fillStyle = dark ? '#fbe296' : '#c99322';
      ctx.beginPath();
      ctx.arc(wStar.x, wStar.y - 10, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4b. Tiny wrapped gifts floating down with parachutes or tumbling softly
    for (let i = fallingGifts.length - 1; i >= 0; i -= 1) {
      const g = fallingGifts[i];
      if (animate) {
        g.y += g.vy;
        g.x += g.vx + Math.sin(timeSec * g.swaySpeed + g.swayPhase) * g.driftAmp;
        if (!g.hasParachute) {
          g.rot += g.vrot;
          if (embers.length < 68 && Math.random() < 0.22) {
            embers.push({
              x: g.x + (Math.random() - 0.5) * g.size * 0.6,
              y: g.y - g.size * 0.4,
              vx: (Math.random() - 0.5) * 0.25,
              vy: -0.15,
              r: 1.0 + Math.random() * 1.1,
              life: 0.65,
              decay: 0.025,
            });
          }
        }
        // Fade gracefully into the pine horizon at the bottom
        if (g.y > height - 90) {
          g.life -= 0.024;
        }
        if (g.y > height + 24 || g.life <= 0) {
          fallingGifts.splice(i, 1);
          continue;
        }
      }
      drawFallingGift(g, timeSec, dark);
    }

    // 5. Layered snowfall
    ctx.fillStyle = dark ? '#eef5ff' : '#ffffff';
    for (const f of flakes) {
      if (animate) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(timeSec * 0.9 + f.phase) * f.swayAmp * 0.35;
        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x < -8) f.x = width + 8;
        if (f.x > width + 8) f.x = -8;
      }
      ctx.globalAlpha = f.alpha * (dark ? 0.9 : 0.84);
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  initParticles();

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      initParticles();
      if (prefersReducedMotion()) {
        drawStaticOrFrame(0, 0, false);
      }
    }, 150);
  });

  window.addEventListener('santa:theme-redraw', (ev) => {
    const nextTheme = ev?.detail?.resolved || (isDark() ? 'dark' : 'light');
    if (washEl && !prefersReducedMotion()) {
      washEl.classList.remove('dawn', 'dusk');
      void washEl.offsetWidth;
      washEl.classList.add(nextTheme === 'light' ? 'dawn' : 'dusk');
    }
    if (prefersReducedMotion()) {
      nightMix = nextTheme === 'dark' ? 1 : 0;
      drawStaticOrFrame(0, 0, false);
    }
  });

  if (prefersReducedMotion()) {
    drawStaticOrFrame(0, 0, false);
    return;
  }

  let rafId = null;
  function tick(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) * 0.001) : 0.016;
    lastTs = ts;
    try {
      if (!document.hidden) {
        drawStaticOrFrame(ts * 0.001, dt, true);
      }
    } catch {
      // Keep loop resilient against transient canvas errors
    } finally {
      rafId = requestAnimationFrame(tick);
    }
  }
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
  });
}

const STORAGE_KEY = 'santa_theme_mode';
const CYCLE = ['auto', 'dark', 'light'];

let listenerBound = false;
const subscribers = new Set();

export function getThemeMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'auto';
}

export function resolveTheme(mode = getThemeMode()) {
  if (mode === 'dark' || mode === 'light') return mode;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function applyTheme(mode) {
  const safeMode = CYCLE.includes(mode) ? mode : 'auto';
  const resolved = resolveTheme(safeMode);
  const root = document.documentElement;
  root.dataset.themeMode = safeMode;
  root.dataset.theme = resolved;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0B132B' : '#DCE7F3');
  }

  try {
    localStorage.setItem(STORAGE_KEY, safeMode);
  } catch {
    // Ignore storage access errors
  }

  for (const cb of subscribers) {
    cb(safeMode, resolved);
  }
  return { mode: safeMode, resolved };
}

let fadeTimer = null;

function runThemeCrossfade() {
  const root = document.documentElement;
  root.classList.add('theme-fallback-fade');
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    root.classList.remove('theme-fallback-fade');
  }, 1150);
}

function getNextThemeMode(current) {
  // Always switch immediately to the opposite visual theme on the first click from Auto
  const osDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const order = osDark ? ['auto', 'light', 'dark'] : ['auto', 'dark', 'light'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function cycleThemeMode(sourceEl = null) {
  const current = getThemeMode();
  const prevResolved = resolveTheme(current);
  const next = getNextThemeMode(current);
  const nextResolved = resolveTheme(next);
  const visualChanged = prevResolved !== nextResolved;

  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const notifySky = (resolved) => {
    window.dispatchEvent(new CustomEvent('santa:theme-redraw', { detail: { resolved } }));
  };

  if (!visualChanged || reduced) {
    const result = applyTheme(next);
    if (visualChanged) notifySky(result.resolved);
    return { ...result, visualChanged };
  }

  // Smooth live day/night crossfade so the crescent moon <-> sun arc, horizon dawn/dusk wash,
  // starry night -> daylight sky fade, cards, and typography all animate together cleanly.
  runThemeCrossfade();
  const result = applyTheme(next);
  notifySky(result.resolved);
  return { ...result, visualChanged };
}

export function getThemeLabel(mode = getThemeMode()) {
  if (mode === 'dark') return 'Dark';
  if (mode === 'light') return 'Light';
  return 'Auto';
}

export function onThemeChange(cb) {
  subscribers.add(cb);
  if (!listenerBound && window.matchMedia) {
    listenerBound = true;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (getThemeMode() === 'auto') {
        applyTheme('auto');
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', handler);
    } else if (mq.addListener) {
      mq.addListener(handler);
    }
  }
  return () => subscribers.delete(cb);
}

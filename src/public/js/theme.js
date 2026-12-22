const STORAGE_KEY = 'santa_theme_mode';
const subscribers = new Set();

function getSystemTheme() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function getThemeMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors
  }
  const current = document.documentElement.dataset.theme;
  if (current === 'dark' || current === 'light') return current;
  return getSystemTheme();
}

export function resolveTheme(mode = getThemeMode()) {
  return mode === 'light' ? 'light' : 'dark';
}

export function applyTheme(mode) {
  const resolved = mode === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = resolved;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0B132B' : '#DCE7F3');
  }

  try {
    localStorage.setItem(STORAGE_KEY, resolved);
  } catch {
    // Ignore storage access errors
  }

  for (const cb of subscribers) {
    cb(resolved, resolved);
  }
  return { mode: resolved, resolved };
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

export function cycleThemeMode() {
  const current = getThemeMode();
  const next = current === 'dark' ? 'light' : 'dark';
  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const notifySky = (resolved) => {
    window.dispatchEvent(new CustomEvent('santa:theme-redraw', { detail: { resolved } }));
  };

  if (!reduced) {
    runThemeCrossfade();
  }
  const result = applyTheme(next);
  notifySky(result.resolved);
  return { ...result, visualChanged: true };
}

export function getThemeLabel(mode = getThemeMode()) {
  return mode === 'light' ? 'Light' : 'Dark';
}

export function onThemeChange(cb) {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}

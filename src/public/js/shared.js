import {
  getAmbientMode,
  isMuted,
  playSoftTap,
  playThemeShift,
  setAmbientMode,
  setMuted,
} from './audio.js';
import { icon, themeIcon } from './icons.js';
import { cycleThemeMode, getThemeLabel, getThemeMode, onThemeChange } from './theme.js';

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

let toastTimer = null;

export function showToast(message, kind = 'ok', elementId = 'toast') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = String(message || '');
  el.className = `toast show ${kind === 'err' ? 'err' : 'ok'}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 3400);
}

export async function api(url, { method = 'GET', body } = {}) {
  const opts = {
    method,
    credentials: 'same-origin',
    headers: {},
  };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code || '';
    err.data = data;
    throw err;
  }
  return data;
}

export function formatPhoneDisplay(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return String(phone || '');
}

export function safeExternalUrl(raw) {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

export function attachPasswordToggles(root) {
  root.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pw');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
    });
  });
}

export async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(String(text));
    return true;
  }
  return false;
}

export function renderThemeAndSoundControls() {
  const mode = getThemeMode();
  const muted = isMuted();
  const ambient = getAmbientMode();

  return `
    <button
      type="button"
      class="btn-chip"
      data-theme-cycle
      title="Switch color theme (Auto / Dark / Light)"
      aria-label="Theme: ${esc(getThemeLabel(mode))}. Click to cycle."
    >
      ${themeIcon(mode)}
      <span>${esc(getThemeLabel(mode))}</span>
    </button>

    <div class="sound-control">
      <button
        type="button"
        class="btn-chip"
        data-sound-trigger
        aria-haspopup="true"
        aria-expanded="false"
        aria-label="Sound settings"
      >
        ${muted ? icon('volumeOff') : icon('volumeOn')}
        <span>Sound</span>
      </button>
      <div class="sound-popover hidden" data-sound-popover role="dialog" aria-label="Audio & ambient controls">
        <div class="row-between">
          <span class="sound-popover-title">Sound Effects</span>
          <button
            type="button"
            class="btn-ghost btn-sm"
            data-sfx-toggle
            aria-pressed="${String(!muted)}"
          >
            ${muted ? 'Muted' : 'On'}
          </button>
        </div>
        <div class="stack-xs">
          <span class="sound-popover-title">Ambient Background</span>
          <div class="ambient-options" role="radiogroup" aria-label="Ambient soundscape">
            <button type="button" class="ambient-btn ${ambient === 'off' ? 'active' : ''}" data-ambient="off" role="radio" aria-checked="${ambient === 'off'}">
              ${icon('musicOff')}
              <span>Off</span>
            </button>
            <button type="button" class="ambient-btn ${ambient === 'fireplace' ? 'active' : ''}" data-ambient="fireplace" role="radio" aria-checked="${ambient === 'fireplace'}">
              ${icon('flame')}
              <span>Fire</span>
            </button>
            <button type="button" class="ambient-btn ${ambient === 'wind' ? 'active' : ''}" data-ambient="wind" role="radio" aria-checked="${ambient === 'wind'}">
              ${icon('wind')}
              <span>Wind</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

let activePopoverClose = null;

export function bindThemeAndSoundControls(root) {
  const themeBtn = root.querySelector('[data-theme-cycle]');
  if (themeBtn) {
    const paintThemeBtn = (m, animateIcon = false) => {
      themeBtn.innerHTML = `${themeIcon(m)}<span>${esc(getThemeLabel(m))}</span>`;
      themeBtn.setAttribute('aria-label', `Theme: ${getThemeLabel(m)}. Click to cycle.`);
      if (animateIcon) {
        const svg = themeBtn.querySelector('.ui-icon');
        if (svg) svg.classList.add('theme-icon-pop');
      }
    };
    themeBtn.addEventListener('click', () => {
      const { resolved, visualChanged } = cycleThemeMode(themeBtn);
      if (visualChanged) {
        playThemeShift(resolved);
      } else {
        playSoftTap();
      }
    });
    const unsub = onThemeChange((m) => {
      if (!document.body.contains(themeBtn)) {
        unsub();
        return;
      }
      paintThemeBtn(m, true);
    });
  }

  const trigger = root.querySelector('[data-sound-trigger]');
  const popover = root.querySelector('[data-sound-popover]');
  if (!trigger || !popover) return;

  const syncTrigger = () => {
    const m = isMuted();
    trigger.innerHTML = `${m ? icon('volumeOff') : icon('volumeOn')}<span>Sound</span>`;
  };

  const closePopover = () => {
    popover.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (activePopoverClose === closePopover) {
      activePopoverClose = null;
    }
  };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = popover.classList.contains('hidden');
    if (activePopoverClose) activePopoverClose();
    if (opening) {
      popover.classList.remove('hidden');
      trigger.setAttribute('aria-expanded', 'true');
      activePopoverClose = closePopover;
      playSoftTap();
    }
  });

  popover.addEventListener('click', (e) => e.stopPropagation());

  const sfxBtn = popover.querySelector('[data-sfx-toggle]');
  if (sfxBtn) {
    sfxBtn.addEventListener('click', () => {
      const nextMuted = !isMuted();
      setMuted(nextMuted);
      sfxBtn.textContent = nextMuted ? 'Muted' : 'On';
      sfxBtn.setAttribute('aria-pressed', String(!nextMuted));
      syncTrigger();
      if (!nextMuted) playSoftTap();
    });
  }

  popover.querySelectorAll('[data-ambient]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-ambient');
      if (target !== 'off' && isMuted()) {
        setMuted(false);
        if (sfxBtn) {
          sfxBtn.textContent = 'On';
          sfxBtn.setAttribute('aria-pressed', 'true');
        }
        syncTrigger();
      }
      const active = setAmbientMode(target);
      popover.querySelectorAll('[data-ambient]').forEach((b) => {
        const isOn = b.getAttribute('data-ambient') === active;
        b.classList.toggle('active', isOn);
        b.setAttribute('aria-checked', String(isOn));
      });
      playSoftTap();
    });
  });
}

document.addEventListener('click', () => {
  if (activePopoverClose) activePopoverClose();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activePopoverClose) activePopoverClose();
});

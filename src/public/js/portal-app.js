import { playSoftTap } from './audio.js';
import { icon } from './icons.js';
import { renderLoginView, renderResetGateView } from './portal-auth.js';
import { renderChatTab } from './portal-chat.js';
import { renderMatchTab } from './portal-match.js';
import { renderProfileTab } from './portal-profile.js';
import {
  api,
  bindThemeAndSoundControls,
  esc,
  prefersReducedMotion,
  renderThemeAndSoundControls,
  showToast,
} from './shared.js';
import { mountWinterSky } from './sky.js';

const appEl = document.getElementById('app');
const TAB_ORDER = ['match', 'chat', 'profile'];

let activeTab = 'match';
let shellMounted = false;
let tabTransitionTimer = null;
let state = {
  profile: null,
  completeness: null,
  event: null,
  groupProgress: null,
  assignment: null,
  phase: 'collection',
};

function renderCountdownHtml(rawDate) {
  if (!rawDate) return '';
  const target = Date.parse(rawDate);
  if (Number.isNaN(target)) {
    return `<span class="event-pill">${esc(rawDate)}</span>`;
  }
  const diffMs = target - Date.now();
  if (diffMs <= 0) {
    return `<span class="event-pill">Exchange day is here</span>`;
  }
  const days = Math.floor(diffMs / 86_400_000);
  const hours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  const mins = Math.max(0, Math.floor((diffMs % 3_600_000) / 60_000));

  return `
    <div class="countdown-strip tabular" aria-label="Countdown to exchange">
      <div class="countdown-tile">
        <div class="countdown-val">${days}</div>
        <div class="countdown-unit">Days</div>
      </div>
      <div class="countdown-tile">
        <div class="countdown-val">${String(hours).padStart(2, '0')}</div>
        <div class="countdown-unit">Hrs</div>
      </div>
      <div class="countdown-tile">
        <div class="countdown-val">${String(mins).padStart(2, '0')}</div>
        <div class="countdown-unit">Min</div>
      </div>
    </div>
  `;
}

function handleAuthError(err) {
  if (err?.status === 401) {
    shellMounted = false;
    showLogin();
    return true;
  }
  if (err?.status === 403 && err.code === 'RESET_REQUIRED') {
    shellMounted = false;
    showResetGate();
    return true;
  }
  return false;
}

async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} });
  } catch {
    // Ignore logout errors
  }
  shellMounted = false;
  showLogin();
}

function showLogin() {
  shellMounted = false;
  renderLoginView(appEl, {
    onSuccess: (mustReset) => {
      if (mustReset) {
        showResetGate();
      } else {
        loadDashboard();
      }
    },
  });
}

function showResetGate() {
  shellMounted = false;
  renderResetGateView(appEl, {
    onResetDone: () => loadDashboard(),
    onLogout: logout,
  });
}

function renderBannerInner() {
  const ev = state.event;
  const countdownHtml = renderCountdownHtml(ev.exchangeDate);
  const prog = state.groupProgress;
  let progressHtml = '';

  if (prog && prog.totalAssigned > 0) {
    const done = prog.statusCounts.ordered + prog.statusCounts.shipped;
    progressHtml = `
      <div class="group-progress stack-sm">
        <div class="row-between small">
          <span class="muted-banner">Group progress</span>
          <span class="tabular"><strong>${done}/${prog.totalAssigned}</strong> picked &middot; <strong>${prog.statusCounts.shipped}</strong> shipped</span>
        </div>
        <progress class="festive-progress" value="${done}" max="${prog.totalAssigned}"></progress>
      </div>
    `;
  }

  return `
    <div class="event-banner-head">
      <div>
        <h1>${esc(ev.eventTitle || 'Secret Santa Exchange')}</h1>
        <div class="event-meta">
          ${ev.budgetHint ? `<span class="event-pill">Budget: ${esc(ev.budgetHint)}</span>` : ''}
          ${ev.venueNote ? `<span class="event-pill">${esc(ev.venueNote)}</span>` : ''}
        </div>
      </div>
      ${countdownHtml}
    </div>
    ${progressHtml}
  `;
}

function paintTabContent(panel) {
  if (activeTab === 'profile') {
    renderProfileTab(panel, state, {
      onSaved: (profile, completeness) => {
        state.profile = profile;
        state.completeness = completeness;
        updateShellMeta();
        paintTabContent(panel);
      },
      onAuthError: handleAuthError,
    });
  } else if (activeTab === 'chat') {
    renderChatTab(panel, state.phase, { onAuthError: handleAuthError });
  } else {
    renderMatchTab(panel, state.assignment, {
      onRefresh: loadDashboard,
      onAuthError: handleAuthError,
    });
  }
}

function updateShellMeta() {
  const banner = document.getElementById('event-banner');
  if (banner && state.event) {
    banner.innerHTML = renderBannerInner();
  }

  const indicator = document.getElementById('nav-tab-indicator');
  if (indicator) {
    indicator.dataset.index = String(Math.max(0, TAB_ORDER.indexOf(activeTab)));
  }

  appEl.querySelectorAll('[data-tab]').forEach((btn) => {
    const tab = btn.getAttribute('data-tab');
    const isActive = tab === activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
    if (tab === 'match') {
      const label = btn.querySelector('span');
      if (label) label.textContent = state.phase === 'collection' ? 'Status' : 'My Match';
    } else if (tab === 'profile') {
      const existingDot = btn.querySelector('.tab-dot');
      if (state.completeness?.isComplete && existingDot) {
        existingDot.remove();
      } else if (!state.completeness?.isComplete && !existingDot) {
        const dot = document.createElement('span');
        dot.className = 'tab-dot';
        dot.setAttribute('aria-label', 'Incomplete');
        btn.appendChild(dot);
      }
    }
  });
}

function switchTab(nextTab) {
  if (nextTab === activeTab) return;
  const prevIdx = TAB_ORDER.indexOf(activeTab);
  const nextIdx = TAB_ORDER.indexOf(nextTab);
  const movingRight = nextIdx > prevIdx;

  activeTab = nextTab;
  playSoftTap();
  updateShellMeta();

  const panel = document.getElementById('tab-panel');
  if (!panel) return;

  clearTimeout(tabTransitionTimer);
  panel.classList.remove(
    'panel-enter-right',
    'panel-enter-left',
    'panel-exit-left',
    'panel-exit-right'
  );

  if (prefersReducedMotion()) {
    paintTabContent(panel);
    return;
  }

  panel.classList.add(movingRight ? 'panel-exit-left' : 'panel-exit-right');
  tabTransitionTimer = setTimeout(() => {
    panel.classList.remove('panel-exit-left', 'panel-exit-right');
    paintTabContent(panel);
    // Reflow cleanly so the entrance animation always triggers
    void panel.offsetWidth;
    panel.classList.add(movingRight ? 'panel-enter-right' : 'panel-enter-left');
  }, 135);
}

function ensureDashboardShell() {
  if (shellMounted && document.getElementById('tab-panel')) {
    updateShellMeta();
    return;
  }

  shellMounted = true;
  const activeIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));

  appEl.innerHTML = `
    <header class="top-bar">
      <div class="brand-mark">
        <span class="brand-seal" aria-hidden="true">${icon('snowflake')}</span>
        <span class="brand-title">Secret Santa</span>
      </div>
      <div class="top-controls">
        ${renderThemeAndSoundControls()}
        <button type="button" id="logout-btn" class="btn-chip" aria-label="Sign Out">
          ${icon('logout')}
          <span>Sign Out</span>
        </button>
      </div>
    </header>

    <section id="event-banner" class="event-banner">
      ${renderBannerInner()}
    </section>

    <nav class="nav-tabs" role="tablist" aria-label="Portal sections">
      <span id="nav-tab-indicator" class="nav-tab-indicator" data-index="${activeIdx}" aria-hidden="true"></span>
      <button type="button" role="tab" aria-selected="${activeTab === 'match'}" class="nav-tab ${activeTab === 'match' ? 'active' : ''}" data-tab="match">
        ${icon('gift')}
        <span>${state.phase === 'collection' ? 'Status' : 'My Match'}</span>
      </button>
      <button type="button" role="tab" aria-selected="${activeTab === 'chat'}" class="nav-tab ${activeTab === 'chat' ? 'active' : ''}" data-tab="chat">
        ${icon('message')}
        <span>Q&amp;A</span>
      </button>
      <button type="button" role="tab" aria-selected="${activeTab === 'profile'}" class="nav-tab ${activeTab === 'profile' ? 'active' : ''}" data-tab="profile">
        ${icon('user')}
        <span>Profile</span>
        ${state.completeness?.isComplete ? '' : '<span class="tab-dot" aria-label="Incomplete"></span>'}
      </button>
    </nav>

    <main id="tab-panel" class="tab-panel"></main>
  `;

  bindThemeAndSoundControls(appEl);
  document.getElementById('logout-btn').addEventListener('click', logout);

  appEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.getAttribute('data-tab'));
    });
  });
}

async function loadDashboard() {
  try {
    const [meData, assignData] = await Promise.all([api('/api/me'), api('/api/assignment')]);
    state.profile = meData.profile;
    state.completeness = meData.completeness;
    state.event = meData.event;
    state.groupProgress = meData.groupProgress;
    state.phase = meData.event.phase;
    state.assignment = assignData;

    if (!shellMounted && state.phase === 'collection' && !state.completeness.isComplete) {
      activeTab = 'profile';
    }
    ensureDashboardShell();
    const panel = document.getElementById('tab-panel');
    if (panel) {
      paintTabContent(panel);
    }
  } catch (err) {
    if (handleAuthError(err)) return;
    showToast(err.message, 'err');
  }
}

async function boot() {
  mountWinterSky();
  try {
    const me = await api('/api/auth/me');
    if (me.mustResetPassword) {
      showResetGate();
    } else {
      await loadDashboard();
    }
  } catch {
    showLogin();
  }
}

boot();

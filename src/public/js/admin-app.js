// Isolated Organizer Console — Nordic Twilight & Frost (zero shared imports with participant portal)

const appEl = document.getElementById('admin-app');
const THEME_KEY = 'santa_theme_mode';
const THEME_CYCLE = ['auto', 'dark', 'light'];

let adminState = null;
let toastTimer = null;

const ICON_BASE = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z"/>',
  auto: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
};

function icon(name) {
  return `<svg ${ICON_BASE} class="ui-icon">${ICONS[name] || ''}</svg>`;
}

function getThemeMode() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

function resolveThemeMode(mode) {
  if (mode === 'dark' || mode === 'light') return mode;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyThemeMode(mode) {
  const safe = THEME_CYCLE.includes(mode) ? mode : 'auto';
  const resolved = resolveThemeMode(safe);
  document.documentElement.dataset.themeMode = safe;
  document.documentElement.dataset.theme = resolved;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0B132B' : '#DCE7F3');
  }
  try {
    localStorage.setItem(THEME_KEY, safe);
  } catch {
    // Ignore storage errors
  }
  return safe;
}

let adminFadeTimer = null;

function getNextAdminTheme(cur) {
  const osDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const order = osDark ? ['auto', 'light', 'dark'] : ['auto', 'dark', 'light'];
  return order[(order.indexOf(cur) + 1) % order.length];
}

function cycleAdminThemeWithReveal(sourceEl, onSwap) {
  const cur = getThemeMode();
  const prevResolved = resolveThemeMode(cur);
  const next = getNextAdminTheme(cur);
  const nextResolved = resolveThemeMode(next);
  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const commit = () => {
    const applied = applyThemeMode(next);
    if (onSwap) onSwap(applied);
    return applied;
  };

  if (prevResolved === nextResolved || reduced) {
    return commit();
  }

  const root = document.documentElement;
  root.classList.add('theme-fallback-fade');
  clearTimeout(adminFadeTimer);
  adminFadeTimer = setTimeout(() => root.classList.remove('theme-fallback-fade'), 1150);
  return commit();
}

function themeLabel(mode) {
  return mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'Auto';
}

function renderThemeButton() {
  const mode = getThemeMode();
  return `
    <button
      type="button"
      class="btn-chip"
      data-admin-theme-cycle
      aria-label="Theme: ${themeLabel(mode)}. Click to cycle."
    >
      ${icon(mode)}
      <span>${themeLabel(mode)}</span>
    </button>
  `;
}

function bindThemeButton(root) {
  const btn = root.querySelector('[data-admin-theme-cycle]');
  if (!btn) return;
  const paint = (mode) => {
    btn.innerHTML = `${icon(mode)}<span>${themeLabel(mode)}</span>`;
    btn.setAttribute('aria-label', `Theme: ${themeLabel(mode)}. Click to cycle.`);
    const svg = btn.querySelector('.ui-icon');
    if (svg) svg.classList.add('theme-icon-pop');
  };
  btn.addEventListener('click', () => {
    cycleAdminThemeWithReveal(btn, paint);
  });
}

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getThemeMode() === 'auto') {
      applyThemeMode('auto');
      const btn = document.querySelector('[data-admin-theme-cycle]');
      if (btn) {
        btn.innerHTML = `${icon('auto')}<span>Auto</span>`;
      }
    }
  });
}

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatPhone(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  return digits.length === 10 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : String(phone || '');
}

function showToast(message, isErr = false) {
  const el = document.getElementById('admin-toast');
  if (!el) return;
  el.textContent = String(message || '');
  el.className = `toast show ${isErr ? 'err' : 'ok'}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 3600);
}

async function adminApi(url, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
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

function attachPwToggles(root) {
  root.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('data-toggle-pw'));
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });
}

function renderAuditLogItems(auditLog) {
  if (!auditLog || !auditLog.length) {
    return `<p class="small muted">No audit events recorded yet.</p>`;
  }
  return auditLog
    .map(
      (a) =>
        `<div class="audit-item"><span><strong>${esc(a.eventType)}</strong> <span class="muted">${esc(a.detail)}</span></span><span class="muted tabular">${esc(a.createdAt)}</span></div>`
    )
    .join('');
}

function showModal(html, onBind) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="card modal-card stack-md">${html}</div>`;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  onBind(backdrop, close);
}

function showTempPasswordModal(title, phone, tempPassword, passwordMode) {
  const note =
    passwordMode === 'default'
      ? 'This participant uses the configured Default Initial Password and will be forced to reset it on first sign-in.'
      : 'Copy this Initial Password now — it is shown only once and is never stored in plain text.';

  showModal(
    `
      <h3>${esc(title)}</h3>
      <p class="small muted">${esc(note)}</p>
      <div class="temp-pw-box stack-sm">
        <div class="small"><strong>Phone:</strong> <span class="tabular">${esc(formatPhone(phone))}</span></div>
        ${
          tempPassword
            ? `<div class="temp-pw-code">${esc(tempPassword)}</div>
               <button type="button" id="copy-temp-btn" class="btn-secondary btn-sm">Copy Phone &amp; Password</button>`
            : `<div class="badge badge-gold">Uses Default Initial Password</div>`
        }
      </div>
      <button type="button" id="close-temp-btn" class="btn-pine btn-block">Done</button>
    `,
    (el, close) => {
      const copyBtn = el.querySelector('#copy-temp-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          const text = `Phone: ${phone}\nTemporary password: ${tempPassword}`;
          try {
            await navigator.clipboard.writeText(text);
            showToast('Copied credentials.');
          } catch {
            showToast('Select and copy manually.', true);
          }
        });
      }
      el.querySelector('#close-temp-btn').addEventListener('click', close);
    }
  );
}

function showTypedConfirmModal({ title, warning, phrase, buttonLabel, onConfirm }) {
  showModal(
    `
      <h3>${esc(title)}</h3>
      <div class="alert alert-error">${esc(warning)}</div>
      <form id="confirm-modal-form" class="stack-md">
        <div class="field">
          <label for="confirm-phrase-input">Type <code>${esc(phrase)}</code> to confirm</label>
          <input id="confirm-phrase-input" type="text" autocomplete="off" required />
        </div>
        <div class="row">
          <button type="button" id="cancel-confirm-btn" class="btn-secondary">Cancel</button>
          <button type="submit" class="btn-danger">${esc(buttonLabel)}</button>
        </div>
      </form>
    `,
    (el, close) => {
      el.querySelector('#cancel-confirm-btn').addEventListener('click', close);
      el.querySelector('#confirm-modal-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = el.querySelector('#confirm-phrase-input').value.trim();
        if (val !== phrase) {
          showToast(`Please type ${phrase} exactly.`, true);
          return;
        }
        try {
          await onConfirm(val);
          close();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  );
}

function renderLogin() {
  appEl.innerHTML = `
    <div class="admin-login-top">${renderThemeButton()}</div>
    <div class="admin-login-wrap">
      <div class="card stack-md">
        <div class="stack-xs">
          <h1>Organizer Console</h1>
          <p class="small muted">Blind Mode keeps pairings hidden while you manage participants and phases.</p>
        </div>
        <div id="admin-login-err" class="alert alert-error hidden" role="alert"></div>
        <form id="admin-login-form" class="stack-md">
          <div class="field">
            <label for="admin-pw">Admin password</label>
            <div class="pw-wrap">
              <input id="admin-pw" type="password" autocomplete="current-password" required />
              <button type="button" class="pw-toggle" data-toggle-pw="admin-pw">Show</button>
            </div>
          </div>
          <button type="submit" class="btn-primary btn-block">${icon('lock')} Unlock Console</button>
        </form>
      </div>
    </div>
  `;
  attachPwToggles(appEl);
  bindThemeButton(appEl);

  document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('admin-login-err');
    errEl.classList.add('hidden');
    try {
      await adminApi('/admin/api/login', {
        method: 'POST',
        body: { password: document.getElementById('admin-pw').value },
      });
      await loadState();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });
}

function renderDashboard() {
  const { settings, participants, exclusions, aggregateProgress, auditLog } = adminState;
  const phase = settings.phase;
  const pool = participants.filter((p) => p.active && p.includedInDraw);
  const resetDoneCount = pool.filter((p) => !p.mustResetPassword).length;
  const profileReadyCount = pool.filter((p) => p.completeness.isComplete).length;
  const sc = aggregateProgress.statusCounts;
  const orderedOrMore = sc.ordered + sc.shipped;

  appEl.innerHTML = `
    <header class="admin-header">
      <div class="stack-xs">
        <h1>Organizer Console</h1>
        <p class="small muted">Blind Mode active — assignments stay hidden unless you trigger Break-Glass.</p>
      </div>
      <div class="row">
        <span class="badge ${phase === 'collection' ? 'badge-gold' : phase === 'drawn' ? 'badge-pine' : 'badge-crimson'}">
          ${icon('shield')} Phase: ${esc(phase.replace('_', ' '))}
        </span>
        ${renderThemeButton()}
        <button type="button" id="admin-refresh-btn" class="btn-chip">${icon('refresh')} Refresh</button>
        <button type="button" id="admin-logout-btn" class="btn-chip">${icon('logout')} Sign Out</button>
      </div>
    </header>

    <section class="stats-grid">
      <div class="stat-tile">
        <div class="stat-num tabular">${pool.length}</div>
        <div class="stat-label">In Draw Pool</div>
      </div>
      <div class="stat-tile">
        <div class="stat-num tabular">${resetDoneCount}/${pool.length}</div>
        <div class="stat-label">Passwords Reset</div>
      </div>
      <div class="stat-tile">
        <div class="stat-num tabular">${profileReadyCount}/${pool.length}</div>
        <div class="stat-label">Profiles Complete</div>
      </div>
      <div class="stat-tile">
        <div class="stat-num tabular">${orderedOrMore}/${aggregateProgress.totalAssigned}</div>
        <div class="stat-label">Gifts Ordered+</div>
      </div>
      <div class="stat-tile">
        <div class="stat-num tabular">${sc.shipped}/${aggregateProgress.totalAssigned}</div>
        <div class="stat-label">Shipped</div>
      </div>
    </section>

    <section class="card stack-md">
      <h2>Phase Controls</h2>
      <div class="row">
        ${
          phase === 'collection'
            ? `<button type="button" id="run-draw-btn" class="btn-primary">Run Draw &amp; Reveal Matches</button>`
            : ''
        }
        ${
          phase === 'drawn'
            ? `<button type="button" id="grand-reveal-btn" class="btn-primary">Unlock Grand Reveal</button>
               <button type="button" id="redraw-btn" class="btn-secondary">Redraw Pairings</button>
               <button type="button" id="clear-draw-btn" class="btn-ghost">Reset to Collection</button>`
            : ''
        }
        ${
          phase === 'grand_reveal'
            ? `<span class="badge badge-pine">Exchange complete — everyone can see their own Secret Santa.</span>`
            : ''
        }
      </div>
      ${
        orderedOrMore > 0 && phase === 'drawn'
          ? `<div class="alert alert-error">${orderedOrMore} gift(s) are already marked Ordered or Shipped. Avoid redrawing unless everyone agrees.</div>`
          : ''
      }
    </section>

    <section class="card stack-md">
      <div class="row-between">
        <h2>Participants</h2>
        <span class="badge ${settings.hasDefaultInitialPassword ? 'badge-pine' : ''}">
          Default Initial PW: ${settings.hasDefaultInitialPassword ? 'Configured' : 'Not set'}
        </span>
      </div>

      <form id="add-participant-form" class="card-soft stack-md">
        <h3>Add Participant</h3>
        <div class="form-grid">
          <div class="field">
            <label for="new-p-phone">Phone number (10 digits)</label>
            <input id="new-p-phone" type="tel" placeholder="98765 43210" required />
          </div>
          <div class="field">
            <label for="new-p-name">Name (optional)</label>
            <input id="new-p-name" type="text" maxlength="80" placeholder="Friends can edit this later" />
          </div>
          <div class="field">
            <label for="new-p-pwmode">Initial Password mode</label>
            <select id="new-p-pwmode">
              <option value="random">Generate Random (Recommended)</option>
              <option value="custom">Custom Password</option>
              <option value="default" ${settings.hasDefaultInitialPassword ? '' : 'disabled'}>Use Default Fallback</option>
            </select>
          </div>
          <div class="field hidden" id="custom-pw-field">
            <label for="new-p-custompw">Custom Initial Password</label>
            <input id="new-p-custompw" type="text" maxlength="128" placeholder="At least 4 chars" />
          </div>
        </div>
        <button type="submit" class="btn-pine">Add Participant</button>
      </form>

      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Participant</th>
              <th>Phone</th>
              <th>Auth</th>
              <th>Profile</th>
              <th>Pool</th>
              <th>Gift Sent</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${
              participants.length
                ? participants
                    .map(
                      (p) => `
                  <tr>
                    <td><strong>${esc(p.name || '(Pending)')}</strong></td>
                    <td class="tabular">${esc(formatPhone(p.phone))}</td>
                    <td><span class="badge ${p.mustResetPassword ? 'badge-gold' : 'badge-pine'}">${p.mustResetPassword ? 'Temp PW' : 'Reset'}</span></td>
                    <td><span class="badge ${p.completeness.isComplete ? 'badge-pine' : ''}">${p.completeness.isComplete ? 'Complete' : 'Incomplete'}</span></td>
                    <td><span class="badge ${p.active && p.includedInDraw ? 'badge-pine' : ''}">${!p.active ? 'Disabled' : p.includedInDraw ? 'In Pool' : 'Skipped'}</span></td>
                    <td>${p.giftStatus ? `<span class="badge">${esc(p.giftStatus)}</span>` : '<span class="muted small">—</span>'}</td>
                    <td class="actions-cell">
                      <button type="button" class="btn-secondary btn-sm" data-act="pool" data-id="${p.id}" data-val="${p.includedInDraw ? '0' : '1'}">${p.includedInDraw ? 'Skip' : 'Include'}</button>
                      <button type="button" class="btn-secondary btn-sm" data-act="toggle" data-id="${p.id}" data-val="${p.active ? '0' : '1'}">${p.active ? 'Disable' : 'Enable'}</button>
                      <button type="button" class="btn-secondary btn-sm" data-act="reset-pw" data-id="${p.id}" data-phone="${esc(p.phone)}">Reset PW</button>
                      ${
                        phase === 'collection'
                          ? `<button type="button" class="btn-ghost btn-sm" data-act="delete" data-id="${p.id}" data-name="${esc(p.name || p.phone)}">Delete</button>`
                          : ''
                      }
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="7" class="muted">No participants yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </section>

    <section class="card stack-md">
      <h2>Exclusion Rules</h2>
      <p class="small muted">Prevent couples, siblings, or roommates from drawing each other. Editable during Collection phase.</p>

      ${
        phase === 'collection' && participants.length >= 2
          ? `
        <form id="add-excl-form" class="form-grid">
          <div class="field">
            <label for="excl-a">Participant A</label>
            <select id="excl-a">
              ${participants.map((p) => `<option value="${p.id}">${esc(p.name || p.phone)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="excl-b">Cannot match with</label>
            <select id="excl-b">
              ${participants.map((p, i) => `<option value="${p.id}" ${i === 1 ? 'selected' : ''}>${esc(p.name || p.phone)}</option>`).join('')}
            </select>
          </div>
          <label class="check-row">
            <input type="checkbox" id="excl-mutual" checked />
            Mutual (both ways)
          </label>
          <div class="field">
            <button type="submit" class="btn-secondary">Add Rule</button>
          </div>
        </form>
      `
          : ''
      }

      <div class="stack-sm">
        ${
          exclusions.length
            ? exclusions
                .map(
                  (ex) => `
                <div class="row-between card-soft">
                  <span><strong>${esc(ex.blockerName || ex.blockerPhone)}</strong> cannot draw <strong>${esc(ex.blockedName || ex.blockedPhone)}</strong></span>
                  ${
                    phase === 'collection'
                      ? `<button type="button" class="btn-ghost btn-sm" data-excl-del="${ex.id}">Remove</button>`
                      : ''
                  }
                </div>`
                )
                .join('')
            : `<p class="small muted">No exclusion rules configured.</p>`
        }
      </div>
    </section>

    <section class="card stack-md">
      <h2>Event Settings &amp; Default Password</h2>
      <form id="settings-form" class="stack-md">
        <div class="form-grid">
          <div class="field">
            <label for="set-title">Event title</label>
            <input id="set-title" type="text" maxlength="80" value="${esc(settings.eventTitle)}" />
          </div>
          <div class="field">
            <label for="set-budget">Budget hint (optional)</label>
            <input id="set-budget" type="text" maxlength="80" value="${esc(settings.budgetHint)}" placeholder="₹500 – ₹1,000" />
          </div>
          <div class="field">
            <label for="set-date">Exchange date (optional ISO)</label>
            <input id="set-date" type="datetime-local" value="${esc(settings.exchangeDate)}" />
          </div>
          <div class="field">
            <label for="set-venue">Venue / shipping note (optional)</label>
            <input id="set-venue" type="text" maxlength="200" value="${esc(settings.venueNote)}" placeholder="Ship by Dec 20 / Party at 8 PM" />
          </div>
          <div class="field">
            <label for="set-defpw">Set / update Default Initial Password</label>
            <input id="set-defpw" type="text" maxlength="128" placeholder="Leave blank to keep unchanged" />
          </div>
          <label class="check-row">
            <input type="checkbox" id="set-clear-defpw" />
            Clear Default Initial Password
          </label>
        </div>
        <button type="submit" class="btn-pine">Save Settings</button>
      </form>
    </section>

    <section class="card danger-zone stack-md">
      <div class="row-between">
        <div class="stack-xs">
          <h2>Emergency Break-Glass</h2>
          <p class="small muted">Viewing pairings spoils your own Secret Santa surprise and is recorded in the audit log.</p>
        </div>
        <button type="button" id="break-glass-btn" class="btn-danger btn-sm">Emergency: Reveal Pairings</button>
      </div>
      <div id="break-glass-output"></div>
    </section>

    <section class="card stack-sm">
      <h2>Audit Log (Non-PII)</h2>
      <div id="audit-log-list" class="audit-list">
        ${renderAuditLogItems(auditLog)}
      </div>
    </section>
  `;

  bindThemeButton(appEl);

  document.getElementById('admin-refresh-btn').addEventListener('click', loadState);
  document.getElementById('admin-logout-btn').addEventListener('click', async () => {
    await adminApi('/admin/api/logout', { method: 'POST', body: {} });
    renderLogin();
  });

  const pwModeSelect = document.getElementById('new-p-pwmode');
  const customPwField = document.getElementById('custom-pw-field');
  pwModeSelect.addEventListener('change', () => {
    customPwField.classList.toggle('hidden', pwModeSelect.value !== 'custom');
  });

  document.getElementById('add-participant-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const passwordMode = pwModeSelect.value;
    try {
      const res = await adminApi('/admin/api/participants', {
        method: 'POST',
        body: {
          phone: document.getElementById('new-p-phone').value,
          name: document.getElementById('new-p-name').value,
          passwordMode,
          customPassword: document.getElementById('new-p-custompw').value,
        },
      });
      await loadState();
      showTempPasswordModal(
        'Participant Added',
        res.phone,
        res.tempPasswordShownOnce,
        res.passwordMode
      );
    } catch (err) {
      showToast(err.message, true);
    }
  });

  appEl.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const act = btn.getAttribute('data-act');
      const id = btn.getAttribute('data-id');
      try {
        if (act === 'pool') {
          await adminApi(`/admin/api/participants/${id}`, {
            method: 'PATCH',
            body: { includedInDraw: btn.getAttribute('data-val') === '1' },
          });
          await loadState();
          showToast('Pool updated.');
        } else if (act === 'toggle') {
          await adminApi(`/admin/api/participants/${id}`, {
            method: 'PATCH',
            body: { active: btn.getAttribute('data-val') === '1' },
          });
          await loadState();
          showToast('Status updated.');
        } else if (act === 'delete') {
          const name = btn.getAttribute('data-name');
          if (!window.confirm(`Delete participant "${name}"?`)) return;
          await adminApi(`/admin/api/participants/${id}`, { method: 'DELETE' });
          await loadState();
          showToast('Participant deleted.');
        } else if (act === 'reset-pw') {
          const phone = btn.getAttribute('data-phone');
          showModal(
            `
              <h3>Reset Password</h3>
              <p class="small muted">Revokes all active sessions for ${esc(formatPhone(phone))} and forces a password change on next login.</p>
              <form id="admin-reset-pw-form" class="stack-md">
                <div class="field">
                  <label for="rp-mode">New Initial Password mode</label>
                  <select id="rp-mode">
                    <option value="random">Generate Random</option>
                    <option value="custom">Custom Password</option>
                    <option value="default" ${settings.hasDefaultInitialPassword ? '' : 'disabled'}>Use Default Fallback</option>
                  </select>
                </div>
                <div class="field hidden" id="rp-custom-wrap">
                  <label for="rp-custom">Custom password</label>
                  <input id="rp-custom" type="text" maxlength="128" />
                </div>
                <div class="row">
                  <button type="button" id="rp-cancel" class="btn-secondary">Cancel</button>
                  <button type="submit" class="btn-primary">Reset Password</button>
                </div>
              </form>
            `,
            (modal, close) => {
              const sel = modal.querySelector('#rp-mode');
              const wrap = modal.querySelector('#rp-custom-wrap');
              sel.addEventListener('change', () => wrap.classList.toggle('hidden', sel.value !== 'custom'));
              modal.querySelector('#rp-cancel').addEventListener('click', close);
              modal.querySelector('#admin-reset-pw-form').addEventListener('submit', async (ev) => {
                ev.preventDefault();
                try {
                  const res = await adminApi(`/admin/api/participants/${id}/reset-password`, {
                    method: 'POST',
                    body: {
                      passwordMode: sel.value,
                      customPassword: modal.querySelector('#rp-custom').value,
                    },
                  });
                  close();
                  await loadState();
                  showTempPasswordModal(
                    'Password Reset',
                    phone,
                    res.tempPasswordShownOnce,
                    res.passwordMode
                  );
                } catch (err) {
                  showToast(err.message, true);
                }
              });
            }
          );
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  const exclForm = document.getElementById('add-excl-form');
  if (exclForm) {
    exclForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await adminApi('/admin/api/exclusions', {
          method: 'POST',
          body: {
            blockerId: Number(document.getElementById('excl-a').value),
            blockedId: Number(document.getElementById('excl-b').value),
            mutual: document.getElementById('excl-mutual').checked,
          },
        });
        await loadState();
        showToast('Exclusion rule added.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  appEl.querySelectorAll('[data-excl-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await adminApi(`/admin/api/exclusions/${btn.getAttribute('data-excl-del')}`, {
          method: 'DELETE',
        });
        await loadState();
        showToast('Exclusion rule removed.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await adminApi('/admin/api/settings', {
        method: 'PATCH',
        body: {
          eventTitle: document.getElementById('set-title').value,
          budgetHint: document.getElementById('set-budget').value,
          exchangeDate: document.getElementById('set-date').value,
          venueNote: document.getElementById('set-venue').value,
          defaultInitialPassword: document.getElementById('set-defpw').value,
          clearDefaultPassword: document.getElementById('set-clear-defpw').checked,
        },
      });
      await loadState();
      showToast('Settings saved.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  const drawBtn = document.getElementById('run-draw-btn');
  if (drawBtn) {
    drawBtn.addEventListener('click', async () => {
      try {
        const res = await adminApi('/admin/api/draw', {
          method: 'POST',
          body: { allowIncomplete: false },
        });
        await loadState();
        showToast(
          `Draw complete (${res.matchedCount} matched${res.hasTwoCycles ? ', includes a 2-person swap due to rules' : ''}).`
        );
      } catch (err) {
        if (err.code === 'INCOMPLETE_PROFILES') {
          const names = (err.data?.incompleteNames || []).join(', ');
          const proceed = window.confirm(
            `These participants have not finished password reset or profile: ${names}.\n\nRun the draw anyway?`
          );
          if (!proceed) return;
          try {
            const res2 = await adminApi('/admin/api/draw', {
              method: 'POST',
              body: { allowIncomplete: true },
            });
            await loadState();
            showToast(`Draw complete (${res2.matchedCount} matched).`);
          } catch (err2) {
            showToast(err2.message, true);
          }
          return;
        }
        showToast(err.message, true);
      }
    });
  }

  const redrawBtn = document.getElementById('redraw-btn');
  if (redrawBtn) {
    redrawBtn.addEventListener('click', () => {
      showTypedConfirmModal({
        title: 'Redraw All Pairings',
        warning:
          orderedOrMore > 0
            ? `${orderedOrMore} gift(s) are already marked Ordered+. Redrawing deletes all existing assignments, clues, guesses, and anonymous messages.`
            : 'Redrawing replaces all assignments and clears existing anonymous messages and clues.',
        phrase: 'REDRAW',
        buttonLabel: 'Confirm Redraw',
        onConfirm: async (confirm) => {
          const res = await adminApi('/admin/api/redraw', { method: 'POST', body: { confirm } });
          await loadState();
          showToast(`Redraw complete (${res.matchedCount} matched).`);
        },
      });
    });
  }

  const clearBtn = document.getElementById('clear-draw-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      showTypedConfirmModal({
        title: 'Reset to Collection Phase',
        warning:
          'This deletes all assignments, clues, guesses, and anonymous messages so you can edit the pool or exclusion rules again.',
        phrase: 'CLEAR_DRAW',
        buttonLabel: 'Reset to Collection',
        onConfirm: async (confirm) => {
          await adminApi('/admin/api/reset-to-collection', { method: 'POST', body: { confirm } });
          await loadState();
          showToast('Returned to Collection phase.');
        },
      });
    });
  }

  const revealBtn = document.getElementById('grand-reveal-btn');
  if (revealBtn) {
    revealBtn.addEventListener('click', () => {
      showTypedConfirmModal({
        title: 'Unlock Grand Reveal',
        warning:
          'Guesses will lock and each participant will immediately see who their own Secret Santa was.',
        phrase: 'GRAND_REVEAL',
        buttonLabel: 'Unlock Reveal',
        onConfirm: async (confirm) => {
          await adminApi('/admin/api/grand-reveal', { method: 'POST', body: { confirm } });
          await loadState();
          showToast('Grand Reveal unlocked.');
        },
      });
    });
  }

  document.getElementById('break-glass-btn').addEventListener('click', () => {
    showTypedConfirmModal({
      title: 'Emergency Break-Glass Reveal',
      warning:
        'This displays every Secret Santa → Giftee pairing and may spoil your own surprise. The event is logged.',
      phrase: 'REVEAL_PAIRINGS',
      buttonLabel: 'Reveal Pairings',
      onConfirm: async (confirm) => {
        const res = await adminApi('/admin/api/break-glass', {
          method: 'POST',
          body: { confirm },
        });
        const out = document.getElementById('break-glass-output');
        out.innerHTML = res.pairings.length
          ? `
            <div class="table-scroll">
              <table>
                <thead><tr><th>Secret Santa</th><th>Giftee</th><th>Gift Status</th></tr></thead>
                <tbody>
                  ${res.pairings
                    .map(
                      (p) =>
                        `<tr><td>${esc(p.santaName || p.santaPhone)}</td><td>${esc(p.gifteeName || p.gifteePhone)}</td><td><span class="badge">${esc(p.giftStatus)}</span></td></tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          : `<p class="small muted">No pairings exist yet.</p>`;

        const refreshed = await adminApi('/admin/api/state');
        adminState = refreshed;
        // Re-render audit log immediately while keeping the revealed pairings table visible
        const auditEl = document.getElementById('audit-log-list');
        if (auditEl) {
          auditEl.innerHTML = renderAuditLogItems(refreshed.auditLog);
        }
        showToast('Break-glass reveal logged.');
      },
    });
  });
}

async function loadState() {
  try {
    adminState = await adminApi('/admin/api/state');
    renderDashboard();
  } catch (err) {
    if (err.status === 401) {
      renderLogin();
    } else {
      showToast(err.message, true);
    }
  }
}

loadState();

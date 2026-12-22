import { playSaveChime } from './audio.js';
import { renderWaxSealEmblemSvg } from './mascot.js';
import {
  api,
  attachPasswordToggles,
  bindThemeAndSoundControls,
  renderThemeAndSoundControls,
  showToast,
} from './shared.js';

export function renderLoginView(container, { onSuccess }) {
  container.innerHTML = `
    <div class="auth-topbar">${renderThemeAndSoundControls()}</div>
    <div class="auth-wrap">
      <div class="auth-hero">
        <div class="emblem-slot">${renderWaxSealEmblemSvg()}</div>
        <h1>Secret Santa</h1>
        <p class="muted">Sign in with your 10-digit phone number and password to enter the winter exchange.</p>
      </div>

      <form id="login-form" class="card stack-md" autocomplete="on" novalidate>
        <div id="login-err" class="alert alert-error hidden" role="alert"></div>

        <div class="field">
          <label for="login-phone">Phone number</label>
          <input
            id="login-phone"
            name="phone"
            type="tel"
            inputmode="tel"
            autocomplete="username"
            placeholder="98765 43210"
            required
          />
          <span class="field-hint">Spaces, dashes, leading 0, or +91 are handled automatically.</span>
        </div>

        <div class="field">
          <label for="login-pw">Password</label>
          <div class="pw-wrap">
            <input
              id="login-pw"
              name="password"
              type="password"
              autocomplete="current-password"
              placeholder="Enter your password"
              required
            />
            <button type="button" class="pw-toggle" data-toggle-pw="login-pw" aria-pressed="false">
              Show
            </button>
          </div>
        </div>

        <button type="submit" id="login-btn" class="btn-primary btn-block">Sign In</button>
        <p class="field-hint">First visit? Sign in with the temporary password your organizer shared — you'll pick your own right after.</p>
      </form>
    </div>
  `;

  attachPasswordToggles(container);
  bindThemeAndSoundControls(container);

  const form = document.getElementById('login-form');
  const errEl = document.getElementById('login-err');
  const btn = document.getElementById('login-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const phone = document.getElementById('login-phone').value;
      const password = document.getElementById('login-pw').value;
      const data = await api('/api/auth/login', { method: 'POST', body: { phone, password } });
      playSaveChime();
      onSuccess(Boolean(data.mustResetPassword));
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

export function renderResetGateView(container, { onResetDone, onLogout }) {
  container.innerHTML = `
    <div class="auth-topbar">${renderThemeAndSoundControls()}</div>
    <div class="auth-wrap">
      <div class="auth-hero">
        <div class="emblem-slot">${renderWaxSealEmblemSvg()}</div>
        <h1>Set Your Password</h1>
        <p class="muted">Before entering the exchange, replace your temporary password with a private one only you know.</p>
      </div>

      <form id="reset-form" class="card stack-md" novalidate>
        <div id="reset-err" class="alert alert-error hidden" role="alert"></div>

        <div class="field">
          <label for="new-pw">New password</label>
          <div class="pw-wrap">
            <input
              id="new-pw"
              type="password"
              autocomplete="new-password"
              minlength="8"
              placeholder="At least 8 characters"
              required
            />
            <button type="button" class="pw-toggle" data-toggle-pw="new-pw" aria-pressed="false">
              Show
            </button>
          </div>
          <span class="field-hint">Cannot match your phone number or temporary password.</span>
        </div>

        <div class="field">
          <label for="confirm-pw">Confirm new password</label>
          <div class="pw-wrap">
            <input
              id="confirm-pw"
              type="password"
              autocomplete="new-password"
              minlength="8"
              placeholder="Re-enter your new password"
              required
            />
            <button type="button" class="pw-toggle" data-toggle-pw="confirm-pw" aria-pressed="false">
              Show
            </button>
          </div>
        </div>

        <button type="submit" id="reset-btn" class="btn-pine btn-block">Save Password &amp; Enter</button>
        <button type="button" id="reset-logout" class="btn-ghost btn-block">Sign Out</button>
      </form>
    </div>
  `;

  attachPasswordToggles(container);
  bindThemeAndSoundControls(container);

  document.getElementById('reset-logout').addEventListener('click', onLogout);

  const form = document.getElementById('reset-form');
  const errEl = document.getElementById('reset-err');
  const btn = document.getElementById('reset-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');

    const newPassword = document.getElementById('new-pw').value;
    const confirmPassword = document.getElementById('confirm-pw').value;
    if (newPassword.length < 8) {
      errEl.textContent = 'New password must be at least 8 characters long.';
      errEl.classList.remove('hidden');
      return;
    }
    if (newPassword !== confirmPassword) {
      errEl.textContent = 'Passwords do not match.';
      errEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { newPassword, confirmPassword },
      });
      playSaveChime();
      showToast('Password updated. Welcome in.');
      onResetDone();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Save Password & Enter';
    }
  });
}

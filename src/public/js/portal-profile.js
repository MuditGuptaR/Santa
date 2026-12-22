import { playSaveChime, playSoftTap } from './audio.js';
import { icon } from './icons.js';
import { api, esc, showToast } from './shared.js';

export function renderProfileTab(container, state, { onSaved, onAuthError }) {
  const p = state.profile;
  const c = state.completeness;
  let deliveryMode = p.deliveryMode === 'in_person' ? 'in_person' : 'ship';
  let deliveryPhoneDraft = p.deliveryPhone || p.phone || '';
  let wishlist = [...(p.wishlistUrls || [])];

  function render() {
    container.innerHTML = `
      <div class="card profile-card stack-md">
        <div class="row-between">
          <h2>My Gift Profile</h2>
          <span class="badge ${c.isComplete ? 'badge-pine' : 'badge-gold'}">
            ${c.isComplete ? `${icon('check')} Ready for Draw` : 'Needs Details'}
          </span>
        </div>

        <div class="checklist" aria-label="Profile completeness checklist">
          <span class="badge ${c.hasName ? 'badge-pine' : ''}">${c.hasName ? icon('check') : icon('circle')} Name</span>
          <span class="badge ${c.hasAddress ? 'badge-pine' : ''}">${c.hasAddress ? icon('check') : icon('circle')} ${deliveryMode === 'in_person' ? 'Handover set' : 'Delivery address'}</span>
          <span class="badge ${c.hasPreferences ? 'badge-pine' : ''}">${c.hasPreferences ? icon('check') : icon('circle')} Likes / wishlist</span>
        </div>

        ${state.phase !== 'collection' ? '<div class="alert alert-info">Updates save live and appear immediately to your Secret Santa.</div>' : ''}
        <div id="profile-err" class="alert alert-error hidden" role="alert"></div>

        <form id="profile-form" class="stack-md" novalidate>
          <div class="field">
            <label for="pf-name">Your name (or nickname friends know)</label>
            <input id="pf-name" type="text" maxlength="80" value="${esc(p.name)}" placeholder="e.g. Rohan Sharma" />
          </div>

          <div class="field">
            <span class="field-label">How should your gift reach you?</span>
            <div class="seg-control">
              <button type="button" class="seg-btn ${deliveryMode === 'ship' ? 'active' : ''}" data-mode="ship">
                ${icon('package')}
                <span>Ship to me</span>
              </button>
              <button type="button" class="seg-btn ${deliveryMode === 'in_person' ? 'active' : ''}" data-mode="in_person">
                ${icon('handshake')}
                <span>In-person exchange</span>
              </button>
            </div>
          </div>

          <fieldset class="address-fieldset">
            <legend>${deliveryMode === 'ship' ? 'Delivery Address' : 'Address (Optional for In-Person)'}</legend>

            <div class="field">
              <label for="pf-line1">Flat / House no. &amp; building${deliveryMode === 'ship' ? ' *' : ''}</label>
              <input
                id="pf-line1"
                type="text"
                maxlength="160"
                autocomplete="address-line1"
                value="${esc(p.addressLine1)}"
                placeholder="e.g. Flat 402, Sunshine Residency"
              />
            </div>

            <div class="field">
              <label for="pf-line2">Street / Road / Area / Locality</label>
              <input
                id="pf-line2"
                type="text"
                maxlength="160"
                autocomplete="address-line2"
                value="${esc(p.addressLine2)}"
                placeholder="e.g. 12th Main Road, Indiranagar"
              />
            </div>

            <div class="field">
              <label for="pf-landmark">Nearby landmark / delivery note</label>
              <input
                id="pf-landmark"
                type="text"
                maxlength="160"
                value="${esc(p.landmark)}"
                placeholder="e.g. Opposite Metro Gate 2"
              />
            </div>

            <div class="field-row">
              <div class="field">
                <label for="pf-city">City / Town${deliveryMode === 'ship' ? ' *' : ''}</label>
                <input
                  id="pf-city"
                  type="text"
                  maxlength="80"
                  autocomplete="address-level2"
                  value="${esc(p.city)}"
                  placeholder="e.g. Bengaluru"
                />
              </div>

              <div class="field">
                <label for="pf-state">State${deliveryMode === 'ship' ? ' *' : ''}</label>
                <input
                  id="pf-state"
                  type="text"
                  maxlength="80"
                  autocomplete="address-level1"
                  value="${esc(p.state)}"
                  placeholder="e.g. Karnataka"
                />
              </div>
            </div>

            <div class="field">
              <label for="pf-pincode">PIN / Zip code${deliveryMode === 'ship' ? ' *' : ''}</label>
              <input
                id="pf-pincode"
                class="tabular"
                type="text"
                inputmode="numeric"
                autocomplete="postal-code"
                pattern="[0-9]{6}"
                maxlength="6"
                value="${esc(p.pincode)}"
                placeholder="560001"
              />
              <span class="field-hint">Numbers only (6 digits). Letters are blocked.</span>
              <span id="pincode-err" class="field-error" role="alert"></span>
            </div>

            <div class="field">
              <label for="pf-delivery-phone">Mobile number for delivery (optional)</label>
              <input
                id="pf-delivery-phone"
                class="tabular"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                maxlength="16"
                value="${esc(deliveryPhoneDraft)}"
                placeholder="98765 43210"
              />
              <span class="field-hint">Prefilled with your login number. Shown to your Secret Santa for courier delivery — edit to use an alternate number.</span>
            </div>
          </fieldset>

          <div class="field">
            <label for="pf-likes">Likes, hobbies &amp; gift ideas</label>
            <textarea id="pf-likes" maxlength="1000" placeholder="Specialty coffee, sci-fi books, cozy hoodies, desk gadgets...">${esc(p.likes)}</textarea>
          </div>

          <div class="field">
            <label>Wishlist links (optional, up to 8)</label>
            <div id="wishlist-items" class="stack-sm">
              ${wishlist
                .map(
                  (url, idx) => `
                  <div class="wishlist-row">
                    <input type="url" data-wish-idx="${idx}" value="${esc(url)}" placeholder="https://..." />
                    <button type="button" class="btn-ghost btn-sm" data-wish-del="${idx}" aria-label="Remove wishlist link">${icon('trash')}</button>
                  </div>`
                )
                .join('')}
            </div>
            ${
              wishlist.length < 8
                ? `<button type="button" id="add-wish-btn" class="btn-secondary btn-sm">${icon('plus')} Add wishlist link</button>`
                : ''
            }
            <span class="field-hint">Only http:// or https:// links are accepted.</span>
          </div>

          <div class="field">
            <label for="pf-avoid">Dislikes, allergies, or "please avoid"</label>
            <textarea id="pf-avoid" maxlength="600" placeholder="Nut allergy, no mugs, no scented candles...">${esc(p.dislikesAvoid)}</textarea>
          </div>

          <div class="field">
            <label for="pf-sizes">Sizes (optional)</label>
            <input id="pf-sizes" type="text" maxlength="200" value="${esc(p.sizes)}" placeholder="T-shirt: L, Shoes: UK 9, Ring: 16" />
          </div>

          <div class="field">
            <label for="pf-note">Secret note for your Santa</label>
            <textarea id="pf-note" maxlength="600" placeholder="Please don't put your real name on the gift note! Usually home after 6 PM.">${esc(p.noteForSanta)}</textarea>
          </div>

          <button type="submit" id="save-profile-btn" class="btn-primary btn-block">Save Profile</button>
        </form>
      </div>
    `;

    function captureDraft() {
      p.name = document.getElementById('pf-name').value;
      p.addressLine1 = document.getElementById('pf-line1').value;
      p.addressLine2 = document.getElementById('pf-line2').value;
      p.landmark = document.getElementById('pf-landmark').value;
      p.city = document.getElementById('pf-city').value;
      p.state = document.getElementById('pf-state').value;
      p.pincode = document.getElementById('pf-pincode').value;
      deliveryPhoneDraft = document.getElementById('pf-delivery-phone').value;
      p.likes = document.getElementById('pf-likes').value;
      p.dislikesAvoid = document.getElementById('pf-avoid').value;
      p.sizes = document.getElementById('pf-sizes').value;
      p.noteForSanta = document.getElementById('pf-note').value;
      p.deliveryMode = deliveryMode;
      wishlist = Array.from(container.querySelectorAll('[data-wish-idx]')).map((el) => el.value);
    }

    const pinInput = document.getElementById('pf-pincode');
    const pinErr = document.getElementById('pincode-err');
    pinInput.addEventListener('beforeinput', (e) => {
      if (e.data && /\D/.test(e.data)) {
        e.preventDefault();
        pinErr.textContent = 'Only digits (0–9) are allowed in PIN / Zip code.';
      }
    });
    pinInput.addEventListener('input', () => {
      const cleaned = pinInput.value.replace(/\D+/g, '').slice(0, 6);
      if (cleaned !== pinInput.value) {
        pinInput.value = cleaned;
        pinErr.textContent = 'Only digits (0–9) are allowed in PIN / Zip code.';
      } else if (cleaned.length === 0 || cleaned.length === 6) {
        pinErr.textContent = '';
      }
    });

    container.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        captureDraft();
        deliveryMode = btn.getAttribute('data-mode');
        p.deliveryMode = deliveryMode;
        playSoftTap();
        render();
      });
    });

    const addBtn = document.getElementById('add-wish-btn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        captureDraft();
        if (wishlist.length < 8) {
          wishlist.push('');
          playSoftTap();
          render();
          const inputs = container.querySelectorAll('[data-wish-idx]');
          if (inputs.length) inputs[inputs.length - 1].focus();
        }
      });
    }

    container.querySelectorAll('[data-wish-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        captureDraft();
        const idx = Number.parseInt(btn.getAttribute('data-wish-del'), 10);
        wishlist.splice(idx, 1);
        playSoftTap();
        render();
      });
    });

    document.getElementById('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      captureDraft();
      const errEl = document.getElementById('profile-err');
      const saveBtn = document.getElementById('save-profile-btn');
      errEl.classList.add('hidden');

      const trimmedPin = p.pincode.trim();
      if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
        errEl.textContent = 'PIN / Zip code must be exactly 6 digits (numbers only, no letters).';
        errEl.classList.remove('hidden');
        pinInput.focus();
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      const cleanUrls = wishlist.map((u) => u.trim()).filter(Boolean);
      try {
        const res = await api('/api/me', {
          method: 'PUT',
          body: {
            name: p.name,
            deliveryMode,
            addressLine1: p.addressLine1,
            addressLine2: p.addressLine2,
            landmark: p.landmark,
            city: p.city,
            state: p.state,
            pincode: trimmedPin,
            deliveryPhone: deliveryPhoneDraft.trim(),
            likes: p.likes,
            wishlistUrls: cleanUrls,
            dislikesAvoid: p.dislikesAvoid,
            sizes: p.sizes,
            noteForSanta: p.noteForSanta,
          },
        });
        playSaveChime();
        showToast('Profile saved.');
        onSaved(res.profile, res.completeness);
      } catch (err) {
        if (onAuthError(err)) return;
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Profile';
      }
    });
  }

  render();
}

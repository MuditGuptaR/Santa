import { playGrandRevealChime, playSaveChime, playUnwrapChime } from './audio.js';
import { burstConfetti } from './confetti.js';
import { icon } from './icons.js';
import { renderOrnamentCrestSvg, renderWrappedGiftSvg } from './mascot.js';
import { api, copyText, esc, formatPhoneDisplay, prefersReducedMotion, safeExternalUrl, showToast } from './shared.js';

const STEPS = [
  { key: 'brainstorming', label: 'Brainstorming' },
  { key: 'ordered', label: 'Ordered' },
  { key: 'shipped', label: 'Shipped' },
];

const REVEAL_CHIME_KEY = 'santa_grand_reveal_chimed';

function renderStepper(current) {
  const idx = Math.max(
    0,
    STEPS.findIndex((s) => s.key === current)
  );
  return `
    <div class="status-stepper" role="list" aria-label="Gift status progress">
      ${STEPS.map((s, i) => {
        const cls = i < idx ? 'done' : i === idx ? 'current' : '';
        return `<div class="step-pill ${cls}" role="listitem">${esc(s.label)}</div>`;
      }).join('')}
    </div>
  `;
}

function formatGifteeAddress(g) {
  const line1 = String(g.addressLine1 || '').trim();
  const line2 = String(g.addressLine2 || '').trim();
  const landmark = String(g.landmark || '').trim();
  const city = String(g.city || '').trim();
  const state = String(g.state || '').trim();
  const pincode = String(g.pincode || '').trim();
  if (line1 || line2 || landmark || city || state || pincode) {
    const cityState = [city, state].filter(Boolean).join(', ');
    const regionLine = pincode
      ? cityState
        ? `${cityState} - ${pincode}`
        : pincode
      : cityState;
    return [line1, line2, landmark ? `Landmark: ${landmark}` : '', regionLine]
      .filter(Boolean)
      .join('\n');
  }
  return [g.address, g.landmarkPincode].filter(Boolean).join('\n');
}

function detailBlock(label, value) {
  if (!value || !String(value).trim()) return '';
  return `
    <div class="detail-item">
      <div class="detail-label">${esc(label)}</div>
      <div class="detail-value">${esc(value)}</div>
    </div>
  `;
}

export function renderMatchTab(container, assignmentData, { onRefresh, onAuthError }) {
  const { phase, asSanta, asGiftee } = assignmentData;

  if (phase === 'collection') {
    container.innerHTML = `
      <div class="card empty-state stack-md">
        <div class="emblem-slot center-slot">${renderOrnamentCrestSvg()}</div>
        <h2>Waiting for the Draw</h2>
        <p class="muted">Your organizer will draw names once everyone completes their profile. Check back soon.</p>
      </div>
    `;
    return;
  }

  if (!asSanta && !asGiftee) {
    container.innerHTML = `
      <div class="card empty-state stack-sm">
        <h2>Not in This Draw</h2>
        <p class="muted">Your account was not included in the active draw pool. Check with your organizer if this looks wrong.</p>
      </div>
    `;
    return;
  }

  let incomingHtml = '';
  let santaHtml = '';

  // 1. Incoming gift & Grand Reveal card (always shown once drawn)
  if (asGiftee) {
    const isGrand = phase === 'grand_reveal';
    incomingHtml = `
      <div class="incoming-col">
        <div class="card stack-md">
          <div class="row-between">
            <h2>My Incoming Gift</h2>
            <span class="badge badge-gold">${isGrand ? `${icon('sparkles')} Revealed` : `${icon('lock')} Anonymous`}</span>
          </div>

          ${
            isGrand
              ? `
            <div class="reveal-banner card-reveal">
              <p class="small">Your Secret Santa was</p>
              <h3>${esc(asGiftee.santaName || 'Your Secret Santa')}</h3>
              ${
                asGiftee.gifteeGuess
                  ? `<p class="small reveal-guess">Your guess: <strong>${esc(asGiftee.gifteeGuess)}</strong></p>`
                  : ''
              }
            </div>
          `
              : ''
          }

          ${renderStepper(asGiftee.giftStatus)}

          ${
            asGiftee.etaHint
              ? `<div class="detail-item"><div class="detail-label">Delivery / ETA Hint</div><div class="detail-value">${esc(asGiftee.etaHint)}</div></div>`
              : ''
          }

          <div class="stack-sm">
            <div class="field-label">Clues from your Secret Santa</div>
            ${
              asGiftee.santaClues
                ? `<div class="clues-box">${esc(asGiftee.santaClues)}</div>`
                : `<div class="card-soft muted small">No clues posted yet. Your Secret Santa can drop hints here anytime.</div>`
            }
          </div>

          ${
            !isGrand
              ? `
            <form id="guess-form" class="stack-sm" novalidate>
              <div class="field">
                <label for="giftee-guess-input">Who do you think your Secret Santa is?</label>
                <input
                  id="giftee-guess-input"
                  type="text"
                  maxlength="100"
                  value="${esc(asGiftee.gifteeGuess)}"
                  placeholder="Type your best guess..."
                />
                <span class="field-hint">Free-text guess — locks once Grand Reveal opens.</span>
              </div>
              <button type="submit" id="save-guess-btn" class="btn-secondary btn-sm">Save Guess</button>
            </form>
          `
              : ''
          }
        </div>
      </div>
    `;

    if (isGrand) {
      try {
        if (sessionStorage.getItem(REVEAL_CHIME_KEY) !== '1') {
          sessionStorage.setItem(REVEAL_CHIME_KEY, '1');
          playGrandRevealChime();
          burstConfetti();
        }
      } catch {
        // Ignore sessionStorage failures
      }
    }
  }

  // 2. Who I'm Secret Santa For
  if (asSanta && !asSanta.unwrapped) {
    santaHtml = `
      <div class="santa-col">
        <div id="unwrap-card" class="card unwrap-card">
          <h2>Your Assignment Is Ready</h2>
          <p class="muted">Tap the gift box to break the seal and reveal who you're gifting this year.</p>
          <button type="button" id="unwrap-btn" class="gift-box-btn" aria-label="Unwrap your Secret Santa assignment">
            ${renderWrappedGiftSvg()}
          </button>
          <p class="small muted">Keep your cover safe — nobody else can see your assignment.</p>
        </div>
      </div>
    `;
  } else if (asSanta && asSanta.unwrapped) {
    const g = asSanta.giftee;
    const linksHtml = (g.wishlistUrls || [])
      .map((u) => {
        const safe = safeExternalUrl(u);
        return safe
          ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(safe)}</a>`
          : '';
      })
      .filter(Boolean)
      .join('');

    const fullAddress = formatGifteeAddress(g);

    santaHtml = `
      <div class="santa-col">
        <div class="card card-reveal stack-md">
          <div class="row-between">
            <div>
              <p class="small muted">You are Secret Santa for</p>
              <h2 class="giftee-name">${esc(g.name)}</h2>
            </div>
            <span class="badge ${g.deliveryMode === 'in_person' ? 'badge-pine' : 'badge-crimson'}">
              ${g.deliveryMode === 'in_person' ? `${icon('handshake')} In-person` : `${icon('package')} Ship gift`}
            </span>
          </div>

          ${
            phase === 'grand_reveal'
              ? `<div class="alert alert-info">Their guess for who had them: <strong>${esc(asSanta.gifteeGuess || '(No guess submitted)')}</strong></div>`
              : ''
          }

          <div class="detail-grid">
            ${
              fullAddress || g.deliveryPhone
                ? `
              <div class="detail-item">
                <div class="row-between">
                  <div class="detail-label">Delivery Address</div>
                  <button type="button" id="copy-addr-btn" class="btn-ghost btn-sm">${icon('copy')} Copy</button>
                </div>
                ${fullAddress ? `<div class="detail-value">${esc(fullAddress)}</div>` : `<div class="muted small">No street address provided yet.</div>`}
                ${
                  g.deliveryPhone
                    ? `<div class="detail-value tabular small"><strong>Mobile:</strong> ${esc(formatPhoneDisplay(g.deliveryPhone))}</div>`
                    : ''
                }
              </div>
            `
                : `<div class="detail-item"><div class="detail-label">Delivery Address</div><div class="muted small">No address provided yet. Ask gently in Anonymous Q&amp;A.</div></div>`
            }
            ${detailBlock('Likes & Gift Ideas', g.likes)}
            ${
              linksHtml
                ? `<div class="detail-item"><div class="detail-label">Wishlist Links</div><div class="wishlist-links">${linksHtml}</div></div>`
                : ''
            }
            ${detailBlock('Dislikes / Allergies / Avoid', g.dislikesAvoid)}
            ${detailBlock('Sizes', g.sizes)}
            ${detailBlock('Note from Giftee', g.noteForSanta)}
          </div>

          <form id="santa-gift-form" class="card-soft stack-md" novalidate>
            <h3>Gift Progress &amp; Clues</h3>
            <div class="field">
              <label for="santa-status">Gift status</label>
              <select id="santa-status">
                ${STEPS.map(
                  (s) =>
                    `<option value="${s.key}" ${asSanta.giftStatus === s.key ? 'selected' : ''}>${esc(s.label)}</option>`
                ).join('')}
              </select>
            </div>

            <div class="field">
              <label for="santa-eta">Safe ETA / delivery hint (shown to your Giftee)</label>
              <input
                id="santa-eta"
                type="text"
                maxlength="160"
                value="${esc(asSanta.etaHint)}"
                placeholder="e.g. Arriving Thursday evening"
              />
              <span class="field-hint">Privacy tip: skip raw tracking numbers, invoices, or seller receipts that might show your name or city.</span>
            </div>

            <div class="field">
              <label for="santa-clues">Write clues about yourself for your Giftee</label>
              <textarea
                id="santa-clues"
                maxlength="1000"
                placeholder="Drop playful hints so they can guess who you are..."
              >${esc(asSanta.santaClues)}</textarea>
            </div>

            <button type="submit" id="save-santa-btn" class="btn-pine btn-block">Update Gift &amp; Clues</button>
          </form>
        </div>
      </div>
    `;
  }

  const useTwoCol = Boolean(asSanta && asSanta.unwrapped && asGiftee);
  container.innerHTML = `<div class="match-layout ${useTwoCol ? 'two-col' : ''}">${santaHtml}${incomingHtml}</div>`;

  const unwrapBtn = document.getElementById('unwrap-btn');
  const unwrapCard = document.getElementById('unwrap-card');
  if (unwrapBtn) {
    unwrapBtn.addEventListener('click', async () => {
      unwrapBtn.disabled = true;
      if (unwrapCard) unwrapCard.classList.add('is-unwrapping');
      unwrapBtn.classList.add('is-unwrapping');
      playUnwrapChime();
      burstConfetti();

      try {
        const apiPromise = api('/api/assignment/unwrap', { method: 'POST', body: {} });
        const delayMs = prefersReducedMotion() ? 0 : 860;
        await Promise.all([apiPromise, new Promise((r) => setTimeout(r, delayMs))]);
        showToast('Gift unwrapped.');
        onRefresh();
      } catch (err) {
        if (unwrapCard) unwrapCard.classList.remove('is-unwrapping');
        unwrapBtn.classList.remove('is-unwrapping');
        if (onAuthError(err)) return;
        showToast(err.message, 'err');
        unwrapBtn.disabled = false;
      }
    });
  }

  const copyAddrBtn = document.getElementById('copy-addr-btn');
  if (copyAddrBtn && asSanta?.giftee) {
    copyAddrBtn.addEventListener('click', async () => {
      const text = [
        asSanta.giftee.name,
        formatGifteeAddress(asSanta.giftee),
        asSanta.giftee.deliveryPhone ? `Mobile: ${asSanta.giftee.deliveryPhone}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const ok = await copyText(text).catch(() => false);
      showToast(ok ? 'Address copied.' : 'Could not copy automatically.', ok ? 'ok' : 'err');
    });
  }

  const giftForm = document.getElementById('santa-gift-form');
  if (giftForm) {
    giftForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('save-santa-btn');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        await api('/api/assignment/gift', {
          method: 'PATCH',
          body: {
            giftStatus: document.getElementById('santa-status').value,
            etaHint: document.getElementById('santa-eta').value,
            santaClues: document.getElementById('santa-clues').value,
          },
        });
        playSaveChime();
        showToast('Gift status & clues updated.');
        onRefresh();
      } catch (err) {
        if (onAuthError(err)) return;
        showToast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Update Gift & Clues';
      }
    });
  }

  const guessForm = document.getElementById('guess-form');
  if (guessForm) {
    guessForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('save-guess-btn');
      btn.disabled = true;
      try {
        await api('/api/guess', {
          method: 'POST',
          body: { guess: document.getElementById('giftee-guess-input').value },
        });
        playSaveChime();
        showToast('Guess saved.');
        onRefresh();
      } catch (err) {
        if (onAuthError(err)) return;
        showToast(err.message, 'err');
        btn.disabled = false;
      }
    });
  }
}

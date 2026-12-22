import { playSendChime, playSoftTap } from './audio.js';
import { icon } from './icons.js';
import { api, esc, showToast } from './shared.js';

let activeChannel = 'as_santa';

export async function renderChatTab(container, phase, { onAuthError }) {
  if (phase === 'collection') {
    container.innerHTML = `
      <div class="card chat-card empty-state stack-sm">
        <h2>Anonymous Q&amp;A</h2>
        <p class="muted">Masked messaging opens right after the Secret Santa draw so you can ask about sizes or delivery timing anonymously.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `<div class="card chat-card"><p class="muted">Loading messages...</p></div>`;

  let data;
  try {
    data = await api('/api/messages');
  } catch (err) {
    if (onAuthError(err)) return;
    container.innerHTML = `<div class="card chat-card"><div class="alert alert-error">${esc(err.message)}</div></div>`;
    return;
  }

  function paint() {
    const messages = activeChannel === 'as_santa' ? data.asSanta : data.asGiftee;
    const hint =
      activeChannel === 'as_santa'
        ? 'Your name stays hidden — your Giftee only sees "Your Secret Santa".'
        : 'Reply directly to your Secret Santa without knowing who they are.';

    container.innerHTML = `
      <div class="card chat-card stack-md">
        <div class="row-between">
          <h2>Anonymous Q&amp;A</h2>
          <button type="button" id="chat-refresh-btn" class="btn-ghost btn-sm">${icon('refresh')} Refresh</button>
        </div>

        <div class="chat-subtabs">
          <button type="button" class="seg-btn ${activeChannel === 'as_santa' ? 'active' : ''}" data-channel="as_santa">
            Ask my Giftee
          </button>
          <button type="button" class="seg-btn ${activeChannel === 'as_giftee' ? 'active' : ''}" data-channel="as_giftee">
            Chat with my Santa
          </button>
        </div>

        <p class="field-hint">${esc(hint)}</p>

        <div id="chat-feed" class="chat-feed" aria-live="polite">
          ${
            messages.length
              ? messages
                  .map(
                    (m) => `
                  <div class="bubble ${m.isMine ? 'mine' : 'theirs'}">
                    <span class="bubble-meta">${esc(m.senderLabel)}</span>
                    <span class="bubble-body">${esc(m.body)}</span>
                  </div>`
                  )
                  .join('')
              : `<div class="empty-state small">No messages in this thread yet.</div>`
          }
        </div>

        <form id="chat-form" class="chat-composer" novalidate>
          <textarea
            id="chat-input"
            maxlength="1000"
            placeholder="${activeChannel === 'as_santa' ? 'Ask your Giftee a quick question...' : 'Send a note to your Secret Santa...'}"
            required
          ></textarea>
          <button type="submit" id="chat-send-btn" class="btn-pine btn-block">${icon('send')} Send Message</button>
        </form>
      </div>
    `;

    const feed = document.getElementById('chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;

    container.querySelectorAll('[data-channel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeChannel = btn.getAttribute('data-channel');
        playSoftTap();
        paint();
      });
    });

    document.getElementById('chat-refresh-btn').addEventListener('click', () => {
      playSoftTap();
      renderChatTab(container, phase, { onAuthError });
    });

    document.getElementById('chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input');
      const body = input.value.trim();
      if (!body) return;
      const sendBtn = document.getElementById('chat-send-btn');
      sendBtn.disabled = true;
      try {
        await api('/api/messages', {
          method: 'POST',
          body: { channel: activeChannel, body },
        });
        playSendChime();
        renderChatTab(container, phase, { onAuthError });
      } catch (err) {
        if (onAuthError(err)) return;
        showToast(err.message, 'err');
        sendBtn.disabled = false;
      }
    });
  }

  paint();
}

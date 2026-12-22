import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrap } from '../src/server.js';

function startTestServer() {
  const app = bootstrap(
    {
      ADMIN_PASSWORD: 'SuperStrongTestAdminPassword!99',
      DEFAULT_INITIAL_PASSWORD: 'DefaultTempPass1',
      PORT: '3090',
      BIND_HOST: '127.0.0.1',
      DB_PATH: ':memory:',
      TRUST_PROXY: 'false',
      COOKIE_SECURE: 'false',
    },
    { readEnvFile: false }
  );
  return new Promise((resolve) => {
    app.server.listen(0, '127.0.0.1', () => {
      const { port } = app.server.address();
      resolve({ ...app, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function reqJson(baseUrl, path, { method = 'GET', body, cookie = '' } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie')?.split(';')[0] || '';
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: setCookie };
}

test('full lifecycle enforces reset gate, blind admin, zero-IDOR, masked chat, and grand reveal', async () => {
  const app = await startTestServer();
  try {
    const { baseUrl } = app;

    // 1. Admin login
    const adminLogin = await reqJson(baseUrl, '/admin/api/login', {
      method: 'POST',
      body: { password: 'SuperStrongTestAdminPassword!99' },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = adminLogin.cookie;

    // 2. Create 3 participants (random, custom, default)
    const p1 = await reqJson(baseUrl, '/admin/api/participants', {
      method: 'POST',
      cookie: adminCookie,
      body: { phone: '+91 90000 00001', name: 'Alice', passwordMode: 'random' },
    });
    const p2 = await reqJson(baseUrl, '/admin/api/participants', {
      method: 'POST',
      cookie: adminCookie,
      body: { phone: '09000000002', name: 'Bob', passwordMode: 'custom', customPassword: 'BobTemp99' },
    });
    const p3 = await reqJson(baseUrl, '/admin/api/participants', {
      method: 'POST',
      cookie: adminCookie,
      body: { phone: '9000000003', name: 'Carol', passwordMode: 'default' },
    });
    assert.equal(p1.status, 201);
    assert.ok(p1.data.tempPasswordShownOnce);
    assert.equal(p2.data.tempPasswordShownOnce, 'BobTemp99');
    assert.equal(p3.data.tempPasswordShownOnce, null);

    // 3. Login with temp password -> Reset Gate blocks /api/me with 403 RESET_REQUIRED
    const login1 = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { phone: '9000000001', password: p1.data.tempPasswordShownOnce },
    });
    assert.equal(login1.status, 200);
    assert.equal(login1.data.mustResetPassword, true);

    const gatedMe = await reqJson(baseUrl, '/api/me', { cookie: login1.cookie });
    assert.equal(gatedMe.status, 403);
    assert.equal(gatedMe.data.code, 'RESET_REQUIRED');

    // Reset passwords & fill profiles for all 3 users
    const sessions = [];
    const creds = [
      { phone: '9000000001', temp: p1.data.tempPasswordShownOnce, next: 'AliceNewPass!1', name: 'Alice', addr: '101 Pine Road, Pune' },
      { phone: '9000000002', temp: 'BobTemp99', next: 'BobNewPass!2', name: 'Bob', addr: '202 Cedar Lane, Pune' },
      { phone: '9000000003', temp: 'DefaultTempPass1', next: 'CarolNewPass!3', name: 'Carol', addr: '303 Maple Ave, Pune' },
    ];
    for (const c of creds) {
      const l = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { phone: c.phone, password: c.temp },
      });
      const r = await reqJson(baseUrl, '/api/auth/reset-password', {
        method: 'POST',
        cookie: l.cookie,
        body: { newPassword: c.next, confirmPassword: c.next },
      });
      assert.equal(r.status, 200);
      assert.ok(r.cookie && r.cookie !== l.cookie);
      const badPinLetters = await reqJson(baseUrl, '/api/me', {
        method: 'PUT',
        cookie: r.cookie,
        body: {
          name: c.name,
          deliveryMode: 'ship',
          addressLine1: c.addr,
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '41AB01',
          likes: 'Books and coffee',
        },
      });
      assert.equal(badPinLetters.status, 400);

      const badPinLen = await reqJson(baseUrl, '/api/me', {
        method: 'PUT',
        cookie: r.cookie,
        body: {
          name: c.name,
          deliveryMode: 'ship',
          addressLine1: c.addr,
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '41100',
          likes: 'Books and coffee',
        },
      });
      assert.equal(badPinLen.status, 400);

      const prof = await reqJson(baseUrl, '/api/me', {
        method: 'PUT',
        cookie: r.cookie,
        body: {
          name: c.name,
          deliveryMode: 'ship',
          addressLine1: c.addr,
          addressLine2: 'Koregaon Park',
          landmark: 'Near Osho Park',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          likes: 'Books and coffee',
          wishlistUrls: ['https://example.com/wish', 'javascript:alert(1)'],
        },
      });
      assert.equal(prof.status, 400); // javascript: URL rejected!

      const badDeliveryPhone = await reqJson(baseUrl, '/api/me', {
        method: 'PUT',
        cookie: r.cookie,
        body: {
          name: c.name,
          deliveryMode: 'ship',
          addressLine1: c.addr,
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          deliveryPhone: '12345',
          likes: 'Books and coffee',
        },
      });
      assert.equal(badDeliveryPhone.status, 400);

      const profOk = await reqJson(baseUrl, '/api/me', {
        method: 'PUT',
        cookie: r.cookie,
        body: {
          name: c.name,
          deliveryMode: 'ship',
          addressLine1: c.addr,
          addressLine2: 'Koregaon Park',
          landmark: 'Near Osho Park',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          deliveryPhone: `+91 ${c.phone}`,
          likes: 'Books and coffee',
          wishlistUrls: ['https://example.com/wish'],
        },
      });
      assert.equal(profOk.status, 200);
      assert.equal(profOk.data.completeness.isComplete, true);
      assert.equal(profOk.data.profile.pincode, '411001');
      assert.equal(profOk.data.profile.deliveryPhone, c.phone);
      sessions.push({ ...c, cookie: r.cookie });
    }

    // 4. Draw in admin & verify Blind Mode never leaks pairings
    const draw = await reqJson(baseUrl, '/admin/api/draw', {
      method: 'POST',
      cookie: adminCookie,
      body: { allowIncomplete: false },
    });
    assert.equal(draw.status, 200);
    assert.equal(draw.data.matchedCount, 3);
    assert.equal(draw.data.hasTwoCycles, false);

    const blindState = await reqJson(baseUrl, '/admin/api/state', { cookie: adminCookie });
    assert.equal(blindState.status, 200);
    const stateJson = JSON.stringify(blindState.data);
    assert.equal(stateJson.includes('gifteeId'), false);
    assert.equal(stateJson.includes('santaId'), false);
    assert.equal(stateJson.includes('assignments'), false);
    assert.equal(stateJson.includes('Pine Road'), false);

    // 5. Verify participant isolation: cannot learn who their Santa is during 'drawn'
    const aliceAssign = await reqJson(baseUrl, '/api/assignment', { cookie: sessions[0].cookie });
    assert.equal(aliceAssign.status, 200);
    assert.equal(aliceAssign.data.asGiftee.santaName, undefined);
    assert.equal(aliceAssign.data.asGiftee.santa_id, undefined);
    assert.equal(aliceAssign.data.asSanta.giftee.phone, undefined);
    assert.ok(/^\d{10}$/.test(aliceAssign.data.asSanta.giftee.deliveryPhone));
    assert.equal(aliceAssign.data.asSanta.gifteeGuess, undefined);

    // Leaving deliveryPhone empty falls back to login phone so the delivering Secret Santa always has a contact number
    const clearDp = await reqJson(baseUrl, '/api/me', {
      method: 'PUT',
      cookie: sessions[1].cookie,
      body: {
        name: 'Bob',
        deliveryMode: 'ship',
        addressLine1: '202 Cedar Lane, Pune',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        deliveryPhone: '',
        likes: 'Books and coffee',
      },
    });
    assert.equal(clearDp.status, 200);
    assert.equal(clearDp.data.profile.deliveryPhone, '');
    const santaCheck = await reqJson(baseUrl, '/api/assignment', { cookie: sessions[0].cookie });
    assert.ok(/^\d{10}$/.test(santaCheck.data.asSanta.giftee.deliveryPhone));

    // 'delivered' status is rejected; only brainstorming/ordered/shipped are allowed
    const badStatus = await reqJson(baseUrl, '/api/assignment/gift', {
      method: 'PATCH',
      cookie: sessions[0].cookie,
      body: { giftStatus: 'delivered' },
    });
    assert.equal(badStatus.status, 400);

    // Alice posts clue & status as Santa, sends anonymous message to her Giftee
    await reqJson(baseUrl, '/api/assignment/gift', {
      method: 'PATCH',
      cookie: sessions[0].cookie,
      body: { giftStatus: 'shipped', etaHint: 'Friday evening', santaClues: 'I drink black coffee' },
    });
    await reqJson(baseUrl, '/api/messages', {
      method: 'POST',
      cookie: sessions[0].cookie,
      body: { channel: 'as_santa', body: 'Do you like dark chocolate?' },
    });

    // Find which user received Alice's clue
    const receivers = [];
    for (const s of sessions.slice(1)) {
      const a = await reqJson(baseUrl, '/api/assignment', { cookie: s.cookie });
      if (a.data.asGiftee.santaClues === 'I drink black coffee') {
        receivers.push({ s, a });
      }
    }
    assert.equal(receivers.length, 1);
    const gifteeSession = receivers[0].s;

    const msgs = await reqJson(baseUrl, '/api/messages', { cookie: gifteeSession.cookie });
    assert.equal(msgs.data.asGiftee.length, 1);
    assert.equal(msgs.data.asGiftee[0].senderLabel, 'Your Secret Santa');
    assert.equal(msgs.data.asGiftee[0].sender_role, undefined);

    // Giftee submits free-text guess
    const guess = await reqJson(baseUrl, '/api/guess', {
      method: 'POST',
      cookie: gifteeSession.cookie,
      body: { guess: 'Alice' },
    });
    assert.equal(guess.status, 200);

    // 6. Grand Reveal exposes ONLY own Santa's name and locks guesses
    const reveal = await reqJson(baseUrl, '/admin/api/grand-reveal', {
      method: 'POST',
      cookie: adminCookie,
      body: { confirm: 'GRAND_REVEAL' },
    });
    assert.equal(reveal.status, 200);

    const postReveal = await reqJson(baseUrl, '/api/assignment', { cookie: gifteeSession.cookie });
    assert.equal(postReveal.data.asGiftee.santaName, 'Alice');
    const lockedGuess = await reqJson(baseUrl, '/api/guess', {
      method: 'POST',
      cookie: gifteeSession.cookie,
      body: { guess: 'Bob' },
    });
    assert.equal(lockedGuess.status, 409);

    // 7. Break-glass reveals pairings and writes audit log
    const bg = await reqJson(baseUrl, '/admin/api/break-glass', {
      method: 'POST',
      cookie: adminCookie,
      body: { confirm: 'REVEAL_PAIRINGS' },
    });
    assert.equal(bg.status, 200);
    assert.equal(bg.data.pairings.length, 3);
  } finally {
    app.server.close();
    app.dbBundle.close();
  }
});

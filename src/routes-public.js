import {
  PARTICIPANT_COOKIE,
  authenticateParticipant,
  buildCookieHeader,
  completePasswordReset,
  deleteSession,
  parseCookies,
  resolveSession,
} from './auth.js';
import {
  assertSameOrigin,
  getClientIp,
  isHttpsRequest,
  isValidHttpUrl,
  readJsonBody,
  sendJson,
} from './http.js';
import {
  computeCompleteness,
  formatStructuredAddress,
  getAggregateProgress,
  getEventState,
  getPhase,
  isValidPincode,
} from './lifecycle.js';
import { normalizePhone } from './phone.js';

const VALID_GIFT_STATUSES = new Set(['brainstorming', 'ordered', 'shipped']);
const VALID_DELIVERY_MODES = new Set(['ship', 'in_person']);

function parseWishlistUrls(rawJson) {
  try {
    const parsed = JSON.parse(rawJson || '[]');
    return Array.isArray(parsed) ? parsed.filter((u) => isValidHttpUrl(u)) : [];
  } catch {
    return [];
  }
}

function rowToProfile(row) {
  return {
    phone: row.phone,
    name: row.name,
    deliveryMode: row.delivery_mode === 'in_person' ? 'in_person' : 'ship',
    addressLine1: row.address_line1 || '',
    addressLine2: row.address_line2 || '',
    landmark: row.landmark || '',
    city: row.city || '',
    state: row.state || '',
    pincode: row.pincode || '',
    deliveryPhone: row.delivery_phone || '',
    address: row.address || '',
    landmarkPincode: row.landmark_pincode || '',
    likes: row.likes,
    wishlistUrls: parseWishlistUrls(row.wishlist_urls),
    dislikesAvoid: row.dislikes_avoid,
    sizes: row.sizes,
    noteForSanta: row.note_for_santa,
  };
}

function formatMessageRow(row, viewerRole, { gifteeName = '', santaName = '', phase = 'drawn' }) {
  const isMine = row.sender_role === viewerRole;
  let senderLabel;
  if (isMine) {
    senderLabel = viewerRole === 'santa' ? 'You (Santa)' : 'You';
  } else if (viewerRole === 'santa') {
    senderLabel = gifteeName ? `${gifteeName} (Your Giftee)` : 'Your Giftee';
  } else {
    senderLabel = phase === 'grand_reveal' && santaName ? santaName : 'Your Secret Santa';
  }
  return {
    id: row.id,
    isMine,
    senderLabel,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function handlePublicRoute(req, res, pathname, { config, db, transaction }) {
  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (!pathname.startsWith('/api/')) {
    return false;
  }

  const isMutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (isMutating && !assertSameOrigin(req, config)) {
    sendJson(res, 403, { error: 'Forbidden cross-origin request.' });
    return true;
  }

  const secureCookie = isHttpsRequest(req, config.cookieSecureMode, config.trustProxy);
  const cookies = parseCookies(req.headers.cookie || '');
  const rawToken = cookies[PARTICIPANT_COOKIE] || '';

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const phoneCheck = normalizePhone(body.phone);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!phoneCheck.ok || !password) {
      sendJson(res, 400, { error: phoneCheck.error || 'Enter your phone number and password.' });
      return true;
    }

    const clientIp = getClientIp(req, config.trustProxy);
    const result = authenticateParticipant(db, phoneCheck.phone, password, clientIp);

    if (result.status === 'locked') {
      sendJson(
        res,
        429,
        { error: 'Too many failed attempts. Please try again later.' },
        { 'Retry-After': String(result.retryAfterSec) }
      );
      return true;
    }
    if (result.status === 'invalid') {
      sendJson(res, 401, { error: 'Invalid phone number or password.' });
      return true;
    }

    const cookieHeader = buildCookieHeader(PARTICIPANT_COOKIE, result.token, {
      path: '/',
      secure: secureCookie,
    });
    sendJson(
      res,
      200,
      {
        ok: true,
        mustResetPassword: result.status === 'reset_required',
      },
      { 'Set-Cookie': cookieHeader }
    );
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    deleteSession(db, rawToken);
    const clearCookie = buildCookieHeader(PARTICIPANT_COOKIE, '', {
      path: '/',
      secure: secureCookie,
      maxAgeSec: 0,
    });
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
    return true;
  }

  const session = resolveSession(db, rawToken, 'participant');
  if (!session) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    sendJson(res, 200, {
      authenticated: true,
      mustResetPassword: session.mustResetPassword,
      phase: getPhase(db),
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/reset-password') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const result = completePasswordReset(
      db,
      transaction,
      session.participantId,
      body.newPassword,
      body.confirmPassword
    );
    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return true;
    }

    const cookieHeader = buildCookieHeader(PARTICIPANT_COOKIE, result.token, {
      path: '/',
      secure: secureCookie,
    });
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader });
    return true;
  }

  // Server-enforced Reset Gate for all remaining participant endpoints.
  if (session.mustResetPassword) {
    sendJson(res, 403, { error: 'Password reset required.', code: 'RESET_REQUIRED' });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/me') {
    const row = db
      .prepare(
        `SELECT phone, name, delivery_mode, address, landmark_pincode,
                address_line1, address_line2, landmark, city, state, pincode, delivery_phone,
                likes, wishlist_urls, dislikes_avoid, sizes, note_for_santa
         FROM participants WHERE id = ?`
      )
      .get(session.participantId);
    const profile = rowToProfile(row);
    const event = getEventState(db);
    const groupProgress = event.phase === 'collection' ? null : getAggregateProgress(db);
    sendJson(res, 200, {
      profile,
      completeness: computeCompleteness(profile),
      event,
      groupProgress,
    });
    return true;
  }

  if (req.method === 'PUT' && pathname === '/api/me') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const deliveryMode = String(body.deliveryMode || 'ship').trim();
    if (!VALID_DELIVERY_MODES.has(deliveryMode)) {
      sendJson(res, 400, { error: 'Delivery mode must be ship or in_person.' });
      return true;
    }

    const rawWishlist = Array.isArray(body.wishlistUrls) ? body.wishlistUrls : [];
    if (rawWishlist.length > 8) {
      sendJson(res, 400, { error: 'You can add up to 8 wishlist links.' });
      return true;
    }
    const wishlistUrls = [];
    for (const item of rawWishlist) {
      const trimmed = String(item || '').trim();
      if (!trimmed) continue;
      if (!isValidHttpUrl(trimmed)) {
        sendJson(res, 400, { error: 'Wishlist links must start with http:// or https://.' });
        return true;
      }
      wishlistUrls.push(trimmed);
    }

    const name = String(body.name || '').trim().slice(0, 80);
    const addressLine1 = String(body.addressLine1 || '').trim().slice(0, 160);
    const addressLine2 = String(body.addressLine2 || '').trim().slice(0, 160);
    const landmark = String(body.landmark || '').trim().slice(0, 160);
    const city = String(body.city || '').trim().slice(0, 80);
    const state = String(body.state || '').trim().slice(0, 80);
    const rawPincode = body.pincode === undefined || body.pincode === null ? '' : String(body.pincode).trim();

    if (rawPincode && !isValidPincode(rawPincode)) {
      sendJson(res, 400, {
        error: 'PIN / Zip code must be exactly 6 digits (numbers only, no letters).',
      });
      return true;
    }

    const rawDeliveryPhone =
      body.deliveryPhone === undefined || body.deliveryPhone === null
        ? ''
        : String(body.deliveryPhone).trim();
    let deliveryPhone = '';
    if (rawDeliveryPhone) {
      const phoneCheck = normalizePhone(rawDeliveryPhone);
      if (!phoneCheck.ok) {
        sendJson(res, 400, { error: 'Delivery mobile number must be a valid 10-digit number.' });
        return true;
      }
      deliveryPhone = phoneCheck.phone;
    }

    const address = formatStructuredAddress({
      addressLine1,
      addressLine2,
      landmark,
      city,
      state,
      pincode: rawPincode,
    }).slice(0, 500);
    const landmarkPincode = [landmark, rawPincode].filter(Boolean).join(' - ').slice(0, 160);
    const likes = String(body.likes || '').trim().slice(0, 1000);
    const dislikesAvoid = String(body.dislikesAvoid || '').trim().slice(0, 600);
    const sizes = String(body.sizes || '').trim().slice(0, 200);
    const noteForSanta = String(body.noteForSanta || '').trim().slice(0, 600);

    db.prepare(
      `UPDATE participants
       SET name = ?, delivery_mode = ?, address = ?, landmark_pincode = ?,
           address_line1 = ?, address_line2 = ?, landmark = ?, city = ?, state = ?, pincode = ?, delivery_phone = ?,
           likes = ?, wishlist_urls = ?, dislikes_avoid = ?, sizes = ?, note_for_santa = ?
       WHERE id = ?`
    ).run(
      name,
      deliveryMode,
      address,
      landmarkPincode,
      addressLine1,
      addressLine2,
      landmark,
      city,
      state,
      rawPincode,
      deliveryPhone,
      likes,
      JSON.stringify(wishlistUrls),
      dislikesAvoid,
      sizes,
      noteForSanta,
      session.participantId
    );

    const updated = {
      phone: session.phone,
      name,
      deliveryMode,
      addressLine1,
      addressLine2,
      landmark,
      city,
      state,
      pincode: rawPincode,
      deliveryPhone,
      address,
      landmarkPincode,
      likes,
      wishlistUrls,
      dislikesAvoid,
      sizes,
      noteForSanta,
    };
    sendJson(res, 200, {
      ok: true,
      profile: updated,
      completeness: computeCompleteness(updated),
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/assignment') {
    const phase = getPhase(db);
    if (phase === 'collection') {
      sendJson(res, 200, { phase, asSanta: null, asGiftee: null });
      return true;
    }

    const santaRow = db
      .prepare(
        `SELECT a.unwrapped, a.gift_status, a.eta_hint, a.santa_clues, a.giftee_guess,
                g.phone AS giftee_login_phone, g.name, g.delivery_mode, g.address, g.landmark_pincode,
                g.address_line1, g.address_line2, g.landmark, g.city, g.state, g.pincode, g.delivery_phone,
                g.likes, g.wishlist_urls, g.dislikes_avoid, g.sizes, g.note_for_santa
         FROM assignments a
         JOIN participants g ON g.id = a.giftee_id
         WHERE a.santa_id = ?`
      )
      .get(session.participantId);

    const gifteeRow = db
      .prepare(
        `SELECT a.gift_status, a.eta_hint, a.santa_clues, a.giftee_guess,
                s.name AS santa_name
         FROM assignments a
         JOIN participants s ON s.id = a.santa_id
         WHERE a.giftee_id = ?`
      )
      .get(session.participantId);

    const asSanta = santaRow
      ? {
          unwrapped: santaRow.unwrapped === 1,
          giftStatus: santaRow.gift_status,
          etaHint: santaRow.eta_hint,
          santaClues: santaRow.santa_clues,
          giftee: {
            name: santaRow.name || 'Your Giftee',
            deliveryMode: santaRow.delivery_mode === 'in_person' ? 'in_person' : 'ship',
            addressLine1: santaRow.address_line1 || '',
            addressLine2: santaRow.address_line2 || '',
            landmark: santaRow.landmark || '',
            city: santaRow.city || '',
            state: santaRow.state || '',
            pincode: santaRow.pincode || '',
            deliveryPhone: santaRow.delivery_phone || santaRow.giftee_login_phone || '',
            address: santaRow.address || '',
            landmarkPincode: santaRow.landmark_pincode || '',
            likes: santaRow.likes,
            wishlistUrls: parseWishlistUrls(santaRow.wishlist_urls),
            dislikesAvoid: santaRow.dislikes_avoid,
            sizes: santaRow.sizes,
            noteForSanta: santaRow.note_for_santa,
          },
          ...(phase === 'grand_reveal' ? { gifteeGuess: santaRow.giftee_guess } : {}),
        }
      : null;

    const asGiftee = gifteeRow
      ? {
          giftStatus: gifteeRow.gift_status,
          etaHint: gifteeRow.eta_hint,
          santaClues: gifteeRow.santa_clues,
          gifteeGuess: gifteeRow.giftee_guess,
          ...(phase === 'grand_reveal'
            ? { santaName: gifteeRow.santa_name || 'Your Secret Santa' }
            : {}),
        }
      : null;

    sendJson(res, 200, { phase, asSanta, asGiftee });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assignment/unwrap') {
    if (getPhase(db) === 'collection') {
      sendJson(res, 409, { error: 'Draw has not happened yet.' });
      return true;
    }
    const info = db
      .prepare("UPDATE assignments SET unwrapped = 1, updated_at = datetime('now') WHERE santa_id = ?")
      .run(session.participantId);
    if (info.changes === 0) {
      sendJson(res, 404, { error: 'No assignment found for your account.' });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'PATCH' && pathname === '/api/assignment/gift') {
    if (getPhase(db) === 'collection') {
      sendJson(res, 409, { error: 'Draw has not happened yet.' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const row = db
      .prepare('SELECT gift_status, eta_hint, santa_clues FROM assignments WHERE santa_id = ?')
      .get(session.participantId);
    if (!row) {
      sendJson(res, 404, { error: 'No assignment found for your account.' });
      return true;
    }

    let giftStatus = row.gift_status;
    if (body.giftStatus !== undefined) {
      const candidate = String(body.giftStatus).trim();
      if (!VALID_GIFT_STATUSES.has(candidate)) {
        sendJson(res, 400, { error: 'Invalid gift status.' });
        return true;
      }
      giftStatus = candidate;
    }

    const etaHint =
      body.etaHint !== undefined ? String(body.etaHint).trim().slice(0, 160) : row.eta_hint;
    const santaClues =
      body.santaClues !== undefined
        ? String(body.santaClues).trim().slice(0, 1000)
        : row.santa_clues;

    db.prepare(
      "UPDATE assignments SET gift_status = ?, eta_hint = ?, santa_clues = ?, updated_at = datetime('now') WHERE santa_id = ?"
    ).run(giftStatus, etaHint, santaClues, session.participantId);

    sendJson(res, 200, { ok: true, giftStatus, etaHint, santaClues });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/guess') {
    const phase = getPhase(db);
    if (phase !== 'drawn') {
      sendJson(res, 409, {
        error:
          phase === 'collection'
            ? 'Guessing opens after the draw.'
            : 'Guesses are locked now that Grand Reveal is open.',
      });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const guess = String(body.guess || '').trim().slice(0, 100);
    const info = db
      .prepare("UPDATE assignments SET giftee_guess = ?, updated_at = datetime('now') WHERE giftee_id = ?")
      .run(guess, session.participantId);
    if (info.changes === 0) {
      sendJson(res, 404, { error: 'No incoming gift assignment found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, gifteeGuess: guess });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/messages') {
    const phase = getPhase(db);
    if (phase === 'collection') {
      sendJson(res, 200, { asSanta: [], asGiftee: [] });
      return true;
    }

    const santaAssignment = db
      .prepare(
        `SELECT a.id, g.name AS giftee_name
         FROM assignments a
         JOIN participants g ON g.id = a.giftee_id
         WHERE a.santa_id = ?`
      )
      .get(session.participantId);

    const gifteeAssignment = db
      .prepare(
        `SELECT a.id, s.name AS santa_name
         FROM assignments a
         JOIN participants s ON s.id = a.santa_id
         WHERE a.giftee_id = ?`
      )
      .get(session.participantId);

    const listMessages = db.prepare(
      'SELECT id, sender_role, body, created_at FROM messages WHERE assignment_id = ? ORDER BY id ASC LIMIT 200'
    );

    const asSanta = santaAssignment
      ? listMessages.all(santaAssignment.id).map((r) =>
          formatMessageRow(r, 'santa', {
            gifteeName: santaAssignment.giftee_name || '',
            phase,
          })
        )
      : [];

    const asGiftee = gifteeAssignment
      ? listMessages.all(gifteeAssignment.id).map((r) =>
          formatMessageRow(r, 'giftee', {
            santaName: gifteeAssignment.santa_name || '',
            phase,
          })
        )
      : [];

    sendJson(res, 200, { asSanta, asGiftee });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    const phase = getPhase(db);
    if (phase === 'collection') {
      sendJson(res, 409, { error: 'Messaging opens after the draw.' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const channel = String(body.channel || '').trim();
    const messageBody = String(body.body || '').trim();
    if (channel !== 'as_santa' && channel !== 'as_giftee') {
      sendJson(res, 400, { error: 'Invalid chat channel.' });
      return true;
    }
    if (!messageBody || messageBody.length > 1000) {
      sendJson(res, 400, { error: 'Message must be between 1 and 1000 characters.' });
      return true;
    }

    let assignment;
    let senderRole;
    if (channel === 'as_santa') {
      assignment = db
        .prepare('SELECT id FROM assignments WHERE santa_id = ?')
        .get(session.participantId);
      senderRole = 'santa';
    } else {
      assignment = db
        .prepare('SELECT id FROM assignments WHERE giftee_id = ?')
        .get(session.participantId);
      senderRole = 'giftee';
    }

    if (!assignment) {
      sendJson(res, 404, { error: 'No matching assignment found.' });
      return true;
    }

    const info = db
      .prepare('INSERT INTO messages (assignment_id, sender_role, body) VALUES (?, ?, ?)')
      .run(assignment.id, senderRole, messageBody);
    const created = db
      .prepare('SELECT id, sender_role, body, created_at FROM messages WHERE id = ?')
      .get(info.lastInsertRowid);

    sendJson(res, 201, {
      message: formatMessageRow(created, senderRole, { phase }),
    });
    return true;
  }

  sendJson(res, 404, { error: 'Endpoint not found.' });
  return true;
}

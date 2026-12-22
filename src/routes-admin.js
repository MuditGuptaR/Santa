import {
  ADMIN_COOKIE,
  authenticateAdmin,
  buildCookieHeader,
  deleteSession,
  generateInitialPassword,
  getDefaultPasswordHash,
  hashPassword,
  parseCookies,
  resolveSession,
  revokeParticipantSessions,
} from './auth.js';
import { appendAudit } from './db.js';
import {
  assertSameOrigin,
  getClientIp,
  isHttpsRequest,
  readJsonBody,
  sendJson,
} from './http.js';
import {
  computeCompleteness,
  getAggregateProgress,
  getEventState,
  getPhase,
  setSetting,
  updateEventSettings,
} from './lifecycle.js';
import { solveAssignments } from './matcher.js';
import { normalizePhone } from './phone.js';

function parseWishlistCount(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function resolveInitialPassword(db, passwordMode, customPassword) {
  if (passwordMode === 'random') {
    const plain = generateInitialPassword();
    const { saltHex, hashHex } = hashPassword(plain);
    return { ok: true, saltHex, hashHex, tempPasswordShownOnce: plain };
  }
  if (passwordMode === 'custom') {
    const plain = typeof customPassword === 'string' ? customPassword.trim() : '';
    if (plain.length < 4 || plain.length > 128) {
      return { ok: false, error: 'Custom initial password must be 4 to 128 characters.' };
    }
    const { saltHex, hashHex } = hashPassword(plain);
    return { ok: true, saltHex, hashHex, tempPasswordShownOnce: plain };
  }
  if (passwordMode === 'default') {
    const def = getDefaultPasswordHash(db);
    if (!def) {
      return {
        ok: false,
        error: 'No default initial password is configured. Set one in Event Settings or choose Custom / Random.',
      };
    }
    return {
      ok: true,
      saltHex: def.saltHex,
      hashHex: def.hashHex,
      tempPasswordShownOnce: null,
    };
  }
  return { ok: false, error: 'Invalid password mode.' };
}

function getBlindParticipants(db) {
  const rows = db
    .prepare(
      `SELECT p.id, p.phone, p.name, p.active, p.included_in_draw, p.must_reset_password,
              p.delivery_mode, p.address_line1, p.city, p.state, p.pincode,
              p.likes, p.wishlist_urls,
              a.gift_status AS sent_gift_status
       FROM participants p
       LEFT JOIN assignments a ON a.santa_id = p.id
       ORDER BY p.id ASC`
    )
    .all();

  return rows.map((r) => {
    const completeness = computeCompleteness({
      name: r.name,
      deliveryMode: r.delivery_mode,
      addressLine1: r.address_line1,
      city: r.city,
      state: r.state,
      pincode: r.pincode,
      likes: r.likes,
      wishlistUrls: parseWishlistCount(r.wishlist_urls),
    });
    return {
      id: r.id,
      phone: r.phone,
      name: r.name,
      active: r.active === 1,
      includedInDraw: r.included_in_draw === 1,
      mustResetPassword: r.must_reset_password === 1,
      deliveryMode: r.delivery_mode,
      completeness,
      giftStatus: r.sent_gift_status || null,
    };
  });
}

function getExclusionsList(db) {
  return db
    .prepare(
      `SELECT e.id, e.blocker_id AS blockerId, e.blocked_id AS blockedId,
              b.name AS blockerName, b.phone AS blockerPhone,
              t.name AS blockedName, t.phone AS blockedPhone
       FROM exclusions e
       JOIN participants b ON b.id = e.blocker_id
       JOIN participants t ON t.id = e.blocked_id
       ORDER BY e.id ASC`
    )
    .all();
}

export async function handleAdminRoute(req, res, pathname, { config, db, transaction }) {
  if (!pathname.startsWith('/admin/api/')) {
    return false;
  }

  const isMutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (isMutating && !assertSameOrigin(req, config)) {
    sendJson(res, 403, { error: 'Forbidden cross-origin request.' });
    return true;
  }

  const secureCookie = isHttpsRequest(req, config.cookieSecureMode, config.trustProxy);
  const cookies = parseCookies(req.headers.cookie || '');
  const rawToken = cookies[ADMIN_COOKIE] || '';

  if (req.method === 'POST' && pathname === '/admin/api/login') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    const clientIp = getClientIp(req, config.trustProxy);
    const result = authenticateAdmin(db, password, config.adminPassword, clientIp);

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
      appendAudit(db, 'admin_login_failed', 'invalid_password');
      sendJson(res, 401, { error: 'Incorrect admin password.' });
      return true;
    }

    const cookieHeader = buildCookieHeader(ADMIN_COOKIE, result.token, {
      path: '/admin',
      secure: secureCookie,
    });
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/logout') {
    deleteSession(db, rawToken);
    const clearCookie = buildCookieHeader(ADMIN_COOKIE, '', {
      path: '/admin',
      secure: secureCookie,
      maxAgeSec: 0,
    });
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
    return true;
  }

  const session = resolveSession(db, rawToken, 'admin');
  if (!session) {
    sendJson(res, 401, { error: 'Admin authentication required.' });
    return true;
  }

  // Blind Mode state: never returns pairings or plaintext passwords.
  if (req.method === 'GET' && pathname === '/admin/api/state') {
    const event = getEventState(db);
    const hasDefaultInitialPassword = Boolean(getDefaultPasswordHash(db));
    const participants = getBlindParticipants(db);
    const exclusions = getExclusionsList(db);
    const aggregateProgress = getAggregateProgress(db);
    const auditLog = db
      .prepare('SELECT id, event_type AS eventType, detail, created_at AS createdAt FROM audit_log ORDER BY id DESC LIMIT 50')
      .all();

    sendJson(res, 200, {
      settings: {
        ...event,
        hasDefaultInitialPassword,
      },
      participants,
      exclusions,
      aggregateProgress,
      auditLog,
    });
    return true;
  }

  if (req.method === 'PATCH' && pathname === '/admin/api/settings') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    try {
      updateEventSettings(db, body);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/participants') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const phoneCheck = normalizePhone(body.phone);
    if (!phoneCheck.ok) {
      sendJson(res, 400, { error: phoneCheck.error });
      return true;
    }

    const existing = db.prepare('SELECT id FROM participants WHERE phone = ?').get(phoneCheck.phone);
    if (existing) {
      sendJson(res, 409, { error: 'A participant with that phone number already exists.' });
      return true;
    }

    const passwordMode = String(body.passwordMode || 'random').trim();
    const pwRes = resolveInitialPassword(db, passwordMode, body.customPassword);
    if (!pwRes.ok) {
      sendJson(res, 400, { error: pwRes.error });
      return true;
    }

    const name = String(body.name || '').trim().slice(0, 80);
    const info = db
      .prepare(
        `INSERT INTO participants (phone, name, pw_salt, pw_hash, must_reset_password)
         VALUES (?, ?, ?, ?, 1)`
      )
      .run(phoneCheck.phone, name, pwRes.saltHex, pwRes.hashHex);

    sendJson(res, 201, {
      ok: true,
      participantId: Number(info.lastInsertRowid),
      phone: phoneCheck.phone,
      name,
      passwordMode,
      tempPasswordShownOnce: pwRes.tempPasswordShownOnce,
    });
    return true;
  }

  const participantPatchMatch = pathname.match(/^\/admin\/api\/participants\/(\d+)$/);
  if (participantPatchMatch && req.method === 'PATCH') {
    const id = Number.parseInt(participantPatchMatch[1], 10);
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const existing = db
      .prepare('SELECT id, active, included_in_draw FROM participants WHERE id = ?')
      .get(id);
    if (!existing) {
      sendJson(res, 404, { error: 'Participant not found.' });
      return true;
    }

    const nextActive = body.active !== undefined ? (body.active ? 1 : 0) : existing.active;
    const nextIncluded =
      body.includedInDraw !== undefined
        ? body.includedInDraw
          ? 1
          : 0
        : existing.included_in_draw;

    if (getPhase(db) !== 'collection' && (nextActive === 0 || nextIncluded === 0)) {
      const assigned = db
        .prepare('SELECT 1 FROM assignments WHERE santa_id = ? OR giftee_id = ?')
        .get(id, id);
      if (assigned) {
        sendJson(res, 409, {
          error: 'Cannot remove a participant who is currently assigned. Clear the draw or redraw first.',
        });
        return true;
      }
    }

    db.prepare('UPDATE participants SET active = ?, included_in_draw = ? WHERE id = ?').run(
      nextActive,
      nextIncluded,
      id
    );
    if (nextActive === 0) {
      revokeParticipantSessions(db, id);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (participantPatchMatch && req.method === 'DELETE') {
    const id = Number.parseInt(participantPatchMatch[1], 10);
    if (getPhase(db) !== 'collection') {
      sendJson(res, 409, {
        error: 'Participants cannot be deleted after the draw. Return to Collection phase first.',
      });
      return true;
    }
    const info = db.prepare('DELETE FROM participants WHERE id = ?').run(id);
    if (info.changes === 0) {
      sendJson(res, 404, { error: 'Participant not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  const resetMatch = pathname.match(/^\/admin\/api\/participants\/(\d+)\/reset-password$/);
  if (resetMatch && req.method === 'POST') {
    const id = Number.parseInt(resetMatch[1], 10);
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const existing = db.prepare('SELECT id FROM participants WHERE id = ?').get(id);
    if (!existing) {
      sendJson(res, 404, { error: 'Participant not found.' });
      return true;
    }

    const passwordMode = String(body.passwordMode || 'random').trim();
    const pwRes = resolveInitialPassword(db, passwordMode, body.customPassword);
    if (!pwRes.ok) {
      sendJson(res, 400, { error: pwRes.error });
      return true;
    }

    transaction(() => {
      db.prepare(
        'UPDATE participants SET pw_salt = ?, pw_hash = ?, must_reset_password = 1 WHERE id = ?'
      ).run(pwRes.saltHex, pwRes.hashHex, id);
      revokeParticipantSessions(db, id);
      appendAudit(db, 'admin_pw_reset', `mode=${passwordMode}`);
    });

    sendJson(res, 200, {
      ok: true,
      passwordMode,
      tempPasswordShownOnce: pwRes.tempPasswordShownOnce,
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/exclusions') {
    if (getPhase(db) !== 'collection') {
      sendJson(res, 409, { error: 'Exclusion rules can only be changed during Collection phase.' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const blockerId = Number.parseInt(String(body.blockerId), 10);
    const blockedId = Number.parseInt(String(body.blockedId), 10);
    const mutual = body.mutual !== false;

    if (!Number.isInteger(blockerId) || !Number.isInteger(blockedId) || blockerId === blockedId) {
      sendJson(res, 400, { error: 'Pick two different participants for an exclusion rule.' });
      return true;
    }

    const p1 = db.prepare('SELECT id FROM participants WHERE id = ?').get(blockerId);
    const p2 = db.prepare('SELECT id FROM participants WHERE id = ?').get(blockedId);
    if (!p1 || !p2) {
      sendJson(res, 404, { error: 'One or both participants were not found.' });
      return true;
    }

    transaction(() => {
      const stmt = db.prepare(
        'INSERT OR IGNORE INTO exclusions (blocker_id, blocked_id) VALUES (?, ?)'
      );
      stmt.run(blockerId, blockedId);
      if (mutual) {
        stmt.run(blockedId, blockerId);
      }
    });

    sendJson(res, 201, { ok: true, exclusions: getExclusionsList(db) });
    return true;
  }

  const exclDeleteMatch = pathname.match(/^\/admin\/api\/exclusions\/(\d+)$/);
  if (exclDeleteMatch && req.method === 'DELETE') {
    if (getPhase(db) !== 'collection') {
      sendJson(res, 409, { error: 'Exclusion rules can only be changed during Collection phase.' });
      return true;
    }
    const id = Number.parseInt(exclDeleteMatch[1], 10);
    db.prepare('DELETE FROM exclusions WHERE id = ?').run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && (pathname === '/admin/api/draw' || pathname === '/admin/api/redraw')) {
    const isRedraw = pathname === '/admin/api/redraw';
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }

    const currentPhase = getPhase(db);
    if (!isRedraw && currentPhase !== 'collection') {
      sendJson(res, 409, { error: 'Draw has already been run. Use Redraw or return to Collection first.' });
      return true;
    }
    if (isRedraw) {
      if (currentPhase !== 'drawn') {
        sendJson(res, 409, { error: 'Redraw is only allowed during the Drawn phase.' });
        return true;
      }
      if (body.confirm !== 'REDRAW') {
        sendJson(res, 400, { error: 'Type REDRAW to confirm regenerating all pairings.' });
        return true;
      }
    }

    const eligibleRows = db
      .prepare(
        `SELECT id, phone, name, must_reset_password, delivery_mode,
                address_line1, city, state, pincode, likes, wishlist_urls
         FROM participants
         WHERE active = 1 AND included_in_draw = 1
         ORDER BY id ASC`
      )
      .all();

    if (eligibleRows.length < 2) {
      sendJson(res, 400, { error: 'At least 2 active participants are required in the draw pool.' });
      return true;
    }

    const incompleteNames = [];
    for (const r of eligibleRows) {
      const c = computeCompleteness({
        name: r.name,
        deliveryMode: r.delivery_mode,
        addressLine1: r.address_line1,
        city: r.city,
        state: r.state,
        pincode: r.pincode,
        likes: r.likes,
        wishlistUrls: parseWishlistCount(r.wishlist_urls),
      });
      if (!c.isComplete || r.must_reset_password === 1) {
        incompleteNames.push(r.name || r.phone);
      }
    }

    if (!isRedraw && incompleteNames.length > 0 && body.allowIncomplete !== true) {
      sendJson(res, 409, {
        error: 'Some included participants have not finished resetting their password or profile.',
        code: 'INCOMPLETE_PROFILES',
        incompleteNames,
      });
      return true;
    }

    const exclusions = db
      .prepare('SELECT blocker_id AS blockerId, blocked_id AS blockedId FROM exclusions')
      .all();
    const solved = solveAssignments(
      eligibleRows.map((r) => r.id),
      exclusions
    );

    if (!solved.ok) {
      sendJson(res, 400, {
        error:
          solved.reason === 'NEED_AT_LEAST_TWO'
            ? 'At least 2 participants are needed.'
            : 'Exclusion rules are too restrictive — no valid Secret Santa draw exists.',
        code: solved.reason,
      });
      return true;
    }

    transaction(() => {
      db.prepare('DELETE FROM messages').run();
      db.prepare('DELETE FROM assignments').run();
      const insertPair = db.prepare(
        'INSERT INTO assignments (santa_id, giftee_id) VALUES (?, ?)'
      );
      for (const pair of solved.pairs) {
        insertPair.run(pair.santaId, pair.gifteeId);
      }
      setSetting(db, 'phase', 'drawn');
      appendAudit(
        db,
        isRedraw ? 'redraw_run' : 'draw_run',
        `pool_size=${solved.pairs.length};two_cycles=${solved.hasTwoCycles}`
      );
    });

    sendJson(res, 200, {
      ok: true,
      matchedCount: solved.pairs.length,
      hasTwoCycles: solved.hasTwoCycles,
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/reset-to-collection') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }
    if (getPhase(db) !== 'drawn') {
      sendJson(res, 409, { error: 'Can only clear draw during the Drawn phase.' });
      return true;
    }
    if (body.confirm !== 'CLEAR_DRAW') {
      sendJson(res, 400, { error: 'Type CLEAR_DRAW to confirm.' });
      return true;
    }

    transaction(() => {
      db.prepare('DELETE FROM messages').run();
      db.prepare('DELETE FROM assignments').run();
      setSetting(db, 'phase', 'collection');
      appendAudit(db, 'reset_to_collection', 'cleared_assignments');
    });

    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/grand-reveal') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }
    if (getPhase(db) !== 'drawn') {
      sendJson(res, 409, { error: 'Grand Reveal can only be unlocked from the Drawn phase.' });
      return true;
    }
    if (body.confirm !== 'GRAND_REVEAL') {
      sendJson(res, 400, { error: 'Type GRAND_REVEAL to confirm.' });
      return true;
    }

    transaction(() => {
      setSetting(db, 'phase', 'grand_reveal');
      appendAudit(db, 'grand_reveal', 'unlocked');
    });

    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && pathname === '/admin/api/break-glass') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return true;
    }
    if (body.confirm !== 'REVEAL_PAIRINGS') {
      sendJson(res, 400, { error: 'Type REVEAL_PAIRINGS to confirm emergency break-glass access.' });
      return true;
    }

    const pairings = db
      .prepare(
        `SELECT s.name AS santaName, s.phone AS santaPhone,
                g.name AS gifteeName, g.phone AS gifteePhone,
                a.gift_status AS giftStatus
         FROM assignments a
         JOIN participants s ON s.id = a.santa_id
         JOIN participants g ON g.id = a.giftee_id
         ORDER BY s.id ASC`
      )
      .all();

    appendAudit(db, 'break_glass_reveal', `rows=${pairings.length}`);
    sendJson(res, 200, { pairings });
    return true;
  }

  sendJson(res, 404, { error: 'Admin endpoint not found.' });
  return true;
}

import { hashPassword } from './auth.js';

export const VALID_PHASES = new Set(['collection', 'drawn', 'grand_reveal']);

const ALLOWED_TRANSITIONS = {
  collection: new Set(['drawn']),
  drawn: new Set(['collection', 'grand_reveal']),
  grand_reveal: new Set([]),
};

export function getSetting(db, key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(db, key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
}

export function getPhase(db) {
  const phase = getSetting(db, 'phase', 'collection');
  return VALID_PHASES.has(phase) ? phase : 'collection';
}

export function getEventState(db) {
  return {
    phase: getPhase(db),
    eventTitle: getSetting(db, 'event_title', 'Secret Santa Exchange'),
    budgetHint: getSetting(db, 'budget_hint', ''),
    exchangeDate: getSetting(db, 'exchange_date', ''),
    venueNote: getSetting(db, 'venue_note', ''),
  };
}

export function canTransitionPhase(fromPhase, toPhase) {
  return Boolean(ALLOWED_TRANSITIONS[fromPhase]?.has(toPhase));
}

export function transitionPhase(db, nextPhase) {
  const current = getPhase(db);
  if (!canTransitionPhase(current, nextPhase)) {
    throw new Error(`Invalid phase transition from ${current} to ${nextPhase}.`);
  }
  setSetting(db, 'phase', nextPhase);
  return nextPhase;
}

export function updateEventSettings(db, patch = {}) {
  if (patch.eventTitle !== undefined) {
    const val = String(patch.eventTitle).trim().slice(0, 80);
    setSetting(db, 'event_title', val || 'Secret Santa Exchange');
  }
  if (patch.budgetHint !== undefined) {
    setSetting(db, 'budget_hint', String(patch.budgetHint).trim().slice(0, 80));
  }
  if (patch.exchangeDate !== undefined) {
    setSetting(db, 'exchange_date', String(patch.exchangeDate).trim().slice(0, 40));
  }
  if (patch.venueNote !== undefined) {
    setSetting(db, 'venue_note', String(patch.venueNote).trim().slice(0, 200));
  }
  if (patch.clearDefaultPassword === true) {
    db.prepare("DELETE FROM settings WHERE key IN ('default_pw_salt', 'default_pw_hash')").run();
  } else if (typeof patch.defaultInitialPassword === 'string' && patch.defaultInitialPassword.trim().length > 0) {
    const raw = patch.defaultInitialPassword.trim();
    if (raw.length < 4 || raw.length > 128) {
      throw new Error('Default initial password must be between 4 and 128 characters.');
    }
    const { saltHex, hashHex } = hashPassword(raw);
    setSetting(db, 'default_pw_salt', saltHex);
    setSetting(db, 'default_pw_hash', hashHex);
  }
}

export function isValidPincode(raw) {
  return typeof raw === 'string' && /^\d{6}$/.test(raw);
}

export function formatStructuredAddress(profile) {
  const line1 = String(profile.addressLine1 || '').trim();
  const line2 = String(profile.addressLine2 || '').trim();
  const landmark = String(profile.landmark || '').trim();
  const city = String(profile.city || '').trim();
  const state = String(profile.state || '').trim();
  const pincode = String(profile.pincode || '').trim();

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

  return [profile.address, profile.landmarkPincode]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join('\n');
}

export function computeCompleteness(profile) {
  const hasName = String(profile.name || '').trim().length >= 2;
  const deliveryMode = profile.deliveryMode === 'in_person' ? 'in_person' : 'ship';
  const hasAddress =
    deliveryMode === 'in_person' ||
    (String(profile.addressLine1 || '').trim().length >= 3 &&
      String(profile.city || '').trim().length >= 2 &&
      String(profile.state || '').trim().length >= 2 &&
      isValidPincode(String(profile.pincode || '').trim()));
  const wishlistCount = Array.isArray(profile.wishlistUrls) ? profile.wishlistUrls.length : 0;
  const hasPreferences = String(profile.likes || '').trim().length >= 3 || wishlistCount > 0;
  return {
    hasName,
    hasAddress,
    hasPreferences,
    isComplete: hasName && hasAddress && hasPreferences,
  };
}

export function getAggregateProgress(db) {
  const rows = db
    .prepare('SELECT gift_status, COUNT(*) AS cnt FROM assignments GROUP BY gift_status')
    .all();
  const statusCounts = {
    brainstorming: 0,
    ordered: 0,
    shipped: 0,
  };
  let totalAssigned = 0;
  for (const row of rows) {
    if (Object.hasOwn(statusCounts, row.gift_status)) {
      statusCounts[row.gift_status] = row.cnt;
      totalAssigned += row.cnt;
    }
  }
  return { totalAssigned, statusCounts };
}

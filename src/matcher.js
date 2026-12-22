import crypto from 'node:crypto';

const DEFAULT_MAX_STEPS = 250_000;

function shuffleInPlace(arr, rngInt) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = rngInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildAdjacency(ids, exclusions) {
  const idSet = new Set(ids);
  const blocked = new Map();
  for (const id of ids) blocked.set(id, new Set());
  for (const rule of exclusions) {
    if (idSet.has(rule.blockerId) && idSet.has(rule.blockedId) && rule.blockerId !== rule.blockedId) {
      blocked.get(rule.blockerId).add(rule.blockedId);
    }
  }

  const adj = new Map();
  const inDegree = new Map();
  for (const id of ids) inDegree.set(id, 0);

  for (const u of ids) {
    const b = blocked.get(u);
    const list = [];
    for (const v of ids) {
      if (v !== u && !b.has(v)) {
        list.push(v);
        inDegree.set(v, inDegree.get(v) + 1);
      }
    }
    adj.set(u, list);
  }

  return { adj, inDegree };
}

function runMrvBacktrack(ids, adj, { forbidTwoCycles, maxSteps, rngInt }) {
  const assigned = new Map();
  const usedGiftees = new Set();
  const shuffledCandidates = new Map();
  for (const u of ids) {
    shuffledCandidates.set(u, shuffleInPlace([...adj.get(u)], rngInt));
  }

  let steps = 0;
  let stepLimitHit = false;

  function pickNextSanta() {
    let best = null;
    let bestCount = Infinity;
    for (const u of ids) {
      if (assigned.has(u)) continue;
      let count = 0;
      for (const v of shuffledCandidates.get(u)) {
        if (usedGiftees.has(v)) continue;
        if (forbidTwoCycles && assigned.get(v) === u) continue;
        count += 1;
      }
      if (count === 0) return { deadEnd: true };
      if (count < bestCount) {
        bestCount = count;
        best = u;
        if (count === 1) break;
      }
    }
    return best === null ? { done: true } : { santa: best };
  }

  function dfs() {
    steps += 1;
    if (steps > maxSteps) {
      stepLimitHit = true;
      return false;
    }

    const next = pickNextSanta();
    if (next.done) return true;
    if (next.deadEnd) return false;

    const u = next.santa;
    for (const v of shuffledCandidates.get(u)) {
      if (usedGiftees.has(v)) continue;
      if (forbidTwoCycles && assigned.get(v) === u) continue;

      assigned.set(u, v);
      usedGiftees.add(v);
      if (dfs()) return true;
      assigned.delete(u);
      usedGiftees.delete(v);
      if (stepLimitHit) return false;
    }
    return false;
  }

  const solved = dfs();
  if (!solved) {
    return { solved: false, stepLimitHit };
  }

  const pairs = [];
  let hasTwoCycles = false;
  for (const u of ids) {
    const v = assigned.get(u);
    pairs.push({ santaId: u, gifteeId: v });
    if (assigned.get(v) === u) hasTwoCycles = true;
  }
  return { solved: true, pairs, hasTwoCycles };
}

export function solveAssignments(
  participantIds,
  exclusions = [],
  { maxSteps = DEFAULT_MAX_STEPS, rngInt = (max) => crypto.randomInt(0, max) } = {}
) {
  const ids = [...new Set(participantIds)];
  if (ids.length < 2) {
    return { ok: false, reason: 'NEED_AT_LEAST_TWO' };
  }

  const { adj, inDegree } = buildAdjacency(ids, exclusions);
  for (const id of ids) {
    if (adj.get(id).length === 0 || inDegree.get(id) === 0) {
      return { ok: false, reason: 'EXCLUSIONS_TOO_RESTRICTIVE' };
    }
  }

  if (ids.length >= 3) {
    const pass1 = runMrvBacktrack(ids, adj, { forbidTwoCycles: true, maxSteps, rngInt });
    if (pass1.solved) {
      return { ok: true, pairs: pass1.pairs, hasTwoCycles: pass1.hasTwoCycles };
    }
  }

  const pass2 = runMrvBacktrack(ids, adj, { forbidTwoCycles: false, maxSteps, rngInt });
  if (pass2.solved) {
    return { ok: true, pairs: pass2.pairs, hasTwoCycles: pass2.hasTwoCycles };
  }

  return { ok: false, reason: 'EXCLUSIONS_TOO_RESTRICTIVE' };
}

export function validateExclusions(participantIds, exclusions = []) {
  const res = solveAssignments(participantIds, exclusions);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, hasTwoCycles: res.hasTwoCycles };
}

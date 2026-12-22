import assert from 'node:assert/strict';
import test from 'node:test';
import { solveAssignments, validateExclusions } from '../src/matcher.js';

function assertValidDerangement(ids, pairs, exclusions = []) {
  assert.equal(pairs.length, ids.length);
  const santas = new Set();
  const giftees = new Set();
  const blocked = new Set(exclusions.map((e) => `${e.blockerId}->${e.blockedId}`));

  for (const p of pairs) {
    assert.notEqual(p.santaId, p.gifteeId);
    assert.equal(blocked.has(`${p.santaId}->${p.gifteeId}`), false);
    santas.add(p.santaId);
    giftees.add(p.gifteeId);
  }
  assert.equal(santas.size, ids.length);
  assert.equal(giftees.size, ids.length);
}

test('rejects fewer than 2 participants', () => {
  assert.deepEqual(solveAssignments([1]), { ok: false, reason: 'NEED_AT_LEAST_TWO' });
});

test('solves 2 participants with unavoidable 2-cycle flag', () => {
  const res = solveAssignments([1, 2]);
  assert.equal(res.ok, true);
  assert.equal(res.hasTwoCycles, true);
  assertValidDerangement([1, 2], res.pairs);
});

test('avoids 2-person mutual swaps when N >= 3 and feasible', () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const exclusions = [
    { blockerId: 1, blockedId: 2 },
    { blockerId: 2, blockedId: 1 },
    { blockerId: 3, blockedId: 4 },
    { blockerId: 4, blockedId: 3 },
  ];
  for (let i = 0; i < 20; i += 1) {
    const res = solveAssignments(ids, exclusions);
    assert.equal(res.ok, true);
    assert.equal(res.hasTwoCycles, false);
    assertValidDerangement(ids, res.pairs, exclusions);
  }
});

test('falls back to 2-cycles when rules make 3+ cycles impossible', () => {
  const ids = [1, 2, 3, 4];
  // 1 and 2 can only match each other; 3 and 4 can only match each other.
  const exclusions = [
    { blockerId: 1, blockedId: 3 },
    { blockerId: 1, blockedId: 4 },
    { blockerId: 2, blockedId: 3 },
    { blockerId: 2, blockedId: 4 },
    { blockerId: 3, blockedId: 1 },
    { blockerId: 3, blockedId: 2 },
    { blockerId: 4, blockedId: 1 },
    { blockerId: 4, blockedId: 2 },
  ];
  const res = solveAssignments(ids, exclusions);
  assert.equal(res.ok, true);
  assert.equal(res.hasTwoCycles, true);
  assertValidDerangement(ids, res.pairs, exclusions);
});

test('fails cleanly on impossible exclusions', () => {
  const ids = [1, 2, 3];
  const exclusions = [
    { blockerId: 1, blockedId: 2 },
    { blockerId: 1, blockedId: 3 },
  ];
  assert.deepEqual(validateExclusions(ids, exclusions), {
    ok: false,
    reason: 'EXCLUSIONS_TOO_RESTRICTIVE',
  });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePhone } from '../src/phone.js';

test('normalizes plain 10-digit phone numbers', () => {
  assert.deepEqual(normalizePhone('9876543210'), { ok: true, phone: '9876543210' });
  assert.deepEqual(normalizePhone(9876543210), { ok: true, phone: '9876543210' });
});

test('strips spaces, dashes, parentheses, +91, and leading 0', () => {
  assert.deepEqual(normalizePhone('+91 98765 43210'), { ok: true, phone: '9876543210' });
  assert.deepEqual(normalizePhone('91-98765-43210'), { ok: true, phone: '9876543210' });
  assert.deepEqual(normalizePhone('09876543210'), { ok: true, phone: '9876543210' });
  assert.deepEqual(normalizePhone('(0) 98765-43210'), { ok: true, phone: '9876543210' });
});

test('rejects invalid phone lengths and non-phone input', () => {
  assert.equal(normalizePhone('98765').ok, false);
  assert.equal(normalizePhone('9876543210123').ok, false);
  assert.equal(normalizePhone('+1 9876543210').ok, false);
  assert.equal(normalizePhone('').ok, false);
  assert.equal(normalizePhone(null).ok, false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSameOrigin, getClientIp, isHttpsRequest, isValidHttpUrl } from '../src/http.js';

test('trusts CF-Connecting-IP only when trustProxy is true and peer is local/bridge', () => {
  const req = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { 'cf-connecting-ip': '198.51.100.77', 'x-forwarded-for': '203.0.113.10' },
  };
  assert.equal(getClientIp(req, true), '198.51.100.77');
  assert.equal(getClientIp(req, false), '127.0.0.1');

  const publicPeer = {
    socket: { remoteAddress: '198.51.100.99' },
    headers: { 'cf-connecting-ip': '1.2.3.4' },
  };
  assert.equal(getClientIp(publicPeer, true), '198.51.100.99');
});

test('detects HTTPS via cloudflared CF-Visitor and X-Forwarded-Proto', () => {
  const req = {
    socket: { remoteAddress: '::ffff:172.18.0.1', encrypted: false },
    headers: { 'cf-visitor': '{"scheme":"https"}' },
  };
  assert.equal(isHttpsRequest(req, 'auto', true), true);
  assert.equal(isHttpsRequest(req, 'auto', false), false);
  assert.equal(isHttpsRequest(req, 'false', true), false);
  assert.equal(isHttpsRequest(req, 'true', false), true);
});

test('blocks cross-site Origin and Sec-Fetch-Site CSRF requests', () => {
  assert.equal(
    assertSameOrigin({
      headers: { host: 'santa.example.com', origin: 'https://evil.example' },
    }),
    false
  );
  assert.equal(
    assertSameOrigin({
      headers: { host: 'santa.example.com', origin: 'https://santa.example.com' },
    }),
    true
  );
  assert.equal(
    assertSameOrigin({
      headers: { host: 'santa.example.com', 'sec-fetch-site': 'cross-site' },
    }),
    false
  );
});

test('validates safe wishlist HTTP(S) URLs only', () => {
  assert.equal(isValidHttpUrl('https://example.com/item'), true);
  assert.equal(isValidHttpUrl('http://example.com/item'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpUrl('data:text/html,<script>x</script>'), false);
});

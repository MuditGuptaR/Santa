export const MAX_BODY_BYTES = 32 * 1024;

export const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "media-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

export function isTrustedProxyPeer(rawAddr = '') {
  const addr = String(rawAddr).trim().toLowerCase();
  if (!addr) return false;
  if (addr === '127.0.0.1' || addr === '::1') return true;
  const normalized = addr.startsWith('::ffff:') ? addr.slice(7) : addr;
  if (normalized.startsWith('127.')) return true;
  if (normalized.startsWith('10.')) return true;
  if (normalized.startsWith('192.168.')) return true;
  const match172 = normalized.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const second = Number.parseInt(match172[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  return false;
}

export function getClientIp(req, trustProxy = false) {
  const remoteAddr = String(req.socket?.remoteAddress || 'unknown').trim();
  if (!trustProxy || !isTrustedProxyPeer(remoteAddr)) {
    return remoteAddr;
  }
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp.slice(0, 64);

  const xff = String(req.headers['x-forwarded-for'] || '').trim();
  if (xff) {
    const first = xff.split(',')[0].trim();
    if (first) return first.slice(0, 64);
  }
  return remoteAddr;
}

export function isHttpsRequest(req, cookieSecureMode = 'auto', trustProxy = false) {
  if (cookieSecureMode === 'true') return true;
  if (cookieSecureMode === 'false') return false;
  if (req.socket?.encrypted) return true;
  if (!trustProxy || !isTrustedProxyPeer(req.socket?.remoteAddress || '')) {
    return false;
  }
  const cfVisitor = String(req.headers['cf-visitor'] || '');
  if (cfVisitor.includes('"https"')) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return xfProto === 'https';
}

export function assertSameOrigin(req, { publicOrigin = '', trustProxy = false } = {}) {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  const allowedHosts = new Set();

  if (req.headers.host) {
    allowedHosts.add(String(req.headers.host).trim().toLowerCase());
  }
  if (trustProxy && req.headers['x-forwarded-host']) {
    const fwdHost = String(req.headers['x-forwarded-host']).split(',')[0].trim().toLowerCase();
    if (fwdHost) allowedHosts.add(fwdHost);
  }

  const checkOriginUrl = (raw) => {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (publicOrigin && parsed.origin.toLowerCase() === publicOrigin.toLowerCase()) return true;
      return allowedHosts.has(parsed.host.toLowerCase());
    } catch {
      return false;
    }
  };

  if (originHeader) {
    return checkOriginUrl(originHeader);
  }
  if (refererHeader) {
    return checkOriginUrl(refererHeader);
  }

  // Allow non-browser API clients/tests that send explicit application/json with no Origin/Referer.
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  return contentType.includes('application/json');
}

export function applySecurityHeaders(res, { isHtml = false } = {}) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isHtml) {
    res.setHeader('Content-Security-Policy', CSP_HEADER);
  }
}

export function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  applySecurityHeaders(res, { isHtml: false });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.writeHead(status);
  res.end(body);
}

export function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', isHtml = false) {
  const buf = Buffer.isBuffer(text) ? text : Buffer.from(String(text), 'utf8');
  applySecurityHeaders(res, { isHtml });
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', buf.length);
  res.writeHead(status);
  res.end(buf);
}

export function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType && !contentType.includes('application/json')) {
      reject(Object.assign(new Error('Content-Type must be application/json.'), { status: 415 }));
      return;
    }

    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Request payload too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(Object.assign(new Error('JSON body must be an object.'), { status: 400 }));
          return;
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload.'), { status: 400 }));
      }
    });
    req.on('error', () => {
      reject(Object.assign(new Error('Failed to read request body.'), { status: 400 }));
    });
  });
}

export function isValidHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

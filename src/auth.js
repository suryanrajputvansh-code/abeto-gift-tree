const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'abeto_session';
const CSRF_COOKIE_NAME = 'abeto_csrf';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function signPayload(encodedPayload, secret) {
  return crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

function createSessionToken(config) {
  const now = Date.now();
  const payload = {
    role: 'host',
    recipientId: config.recipientId,
    iat: now,
    exp: now + SESSION_TTL_MS,
    nonce: crypto.randomBytes(12).toString('hex')
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded, config.sessionSecret);
  return `${encoded}.${sig}`;
}

function verifySessionToken(token, config) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded, config.sessionSecret);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || payload.role !== 'host') return null;
    if (payload.recipientId !== config.recipientId) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function createCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

function safeEqual(aStr, bStr) {
  if (!aStr || !bStr || typeof aStr !== 'string' || typeof bStr !== 'string') return false;
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isSecureRequest(req, config) {
  return config.nodeEnv === 'production' || Boolean(req.secure);
}

function setSessionCookies(req, res, config) {
  const sessionToken = createSessionToken(config);
  const csrfToken = createCsrfToken();
  const secure = isSecureRequest(req, config);
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);

  res.cookie(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: maxAgeSec * 1000
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: maxAgeSec * 1000
  });

  return { sessionToken, csrfToken };
}

function clearSessionCookies(req, res, config) {
  const secure = isSecureRequest(req, config);
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'strict', secure, path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { httpOnly: false, sameSite: 'strict', secure, path: '/' });
}

module.exports = {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  parseCookies,
  createSessionToken,
  verifySessionToken,
  createCsrfToken,
  safeEqual,
  setSessionCookies,
  clearSessionCookies
};

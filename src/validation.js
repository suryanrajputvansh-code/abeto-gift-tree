const crypto = require('crypto');
const { GIFT_OPTIONS } = require('./config');

const MAX_SENDER_LENGTH = 80;
const MAX_EMAIL_LENGTH = 120;
const MAX_PHONE_LENGTH = 24;
const MAX_MESSAGE_LENGTH = 400;

// Client-and-server shared regex patterns (exported via /api/tree or constants)
const SENDER_REGEX = /^[\p{L}\p{N}][\p{L}\p{N} ._'’-]{0,79}$/u;
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const PHONE_REGEX = /^\+?[0-9][0-9\s().-]{6,20}[0-9]$/;
const ADMIN_TOKEN_REGEX = /^[\x21-\x7E]{8,256}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stripControlChars(value, preserveNewlines = false) {
  const str = String(value || '').replace(/\r\n/g, '\n');
  if (preserveNewlines) {
    return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
  }
  return str.replace(/[\x00-\x1F\x7F]/g, '').trim();
}

function hasDangerousKeys(value, depth = 0) {
  if (depth > 6 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeys(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasDangerousKeys(value[key], depth + 1)) return true;
  }
  return false;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

function matchOption(value, allowedList) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  return allowedList.find((item) => item.toLowerCase() === cleaned) || null;
}

function formatBoxSummary(box) {
  const patternMap = {
    'Polka dots': 'polka-dot',
    Stripes: 'striped',
    Tartan: 'tartan',
    Snowflakes: 'snowflake'
  };
  const patternText = patternMap[box.pattern] || box.pattern.toLowerCase();
  const shapeText = box.shape === 'Hatbox' ? 'hatbox' : `${box.shape.toLowerCase()} box`;
  return `${box.color} ${patternText} ${shapeText}, ${box.ribbon.toLowerCase()} ribbon`;
}

function validateGiftPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  if (hasDangerousKeys(body)) {
    return { error: 'Invalid input keys detected.', isSpam: true };
  }

  // Honeypot trap for automated spam bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'Submission rejected.', isSpam: true };
  }

  const sender = stripControlChars(body.sender, false).replace(/\s+/g, ' ');
  const email = stripControlChars(body.email, false);
  const phone = stripControlChars(body.phone, false);
  const message = stripControlChars(body.message, true);

  if (!sender) {
    return { error: 'Please enter your name.' };
  }
  if (sender.length > MAX_SENDER_LENGTH) {
    return { error: `Name must be ${MAX_SENDER_LENGTH} characters or fewer.` };
  }
  if (!SENDER_REGEX.test(sender)) {
    return {
      error: "Name may only contain letters, numbers, spaces, periods, hyphens, underscores, or apostrophes."
    };
  }

  if (email) {
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email)) {
      return { error: 'Please enter a valid email address (or leave it blank).' };
    }
  }

  if (phone) {
    const digitsOnly = phone.replace(/\D/g, '');
    if (
      phone.length > MAX_PHONE_LENGTH ||
      !PHONE_REGEX.test(phone) ||
      digitsOnly.length < 7 ||
      digitsOnly.length > 15
    ) {
      return { error: 'Please enter a valid phone number (7–15 digits, or leave it blank).' };
    }
  }

  if (!message) {
    return { error: 'Please write a message for the gift.' };
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` };
  }

  const rawBox = body.box && typeof body.box === 'object' ? body.box : {};
  const shape = matchOption(rawBox.shape, GIFT_OPTIONS.shapes);
  const material = matchOption(rawBox.material, GIFT_OPTIONS.materials);
  const pattern = matchOption(rawBox.pattern, GIFT_OPTIONS.patterns);
  const color = matchOption(rawBox.color, GIFT_OPTIONS.colors);
  const ribbon = matchOption(rawBox.ribbon, GIFT_OPTIONS.ribbons);

  if (!shape || !material || !pattern || !color || !ribbon) {
    return { error: 'Please select a valid gift box shape, material, pattern, color, and ribbon.' };
  }

  const box = { shape, material, pattern, color, ribbon };
  return {
    value: {
      sender,
      email: email || null,
      phone: phone || null,
      message,
      box,
      boxSummary: formatBoxSummary(box)
    }
  };
}

function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

function extractAdminToken(req) {
  const headerToken = req.get('x-admin-token');
  if (headerToken) return headerToken.trim();

  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  return '';
}

function isValidAdminToken(providedToken, expectedToken) {
  if (!expectedToken || !providedToken || typeof providedToken !== 'string') return false;
  if (!ADMIN_TOKEN_REGEX.test(providedToken)) return false;
  const a = Buffer.from(providedToken, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  MAX_SENDER_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_MESSAGE_LENGTH,
  SENDER_REGEX,
  EMAIL_REGEX,
  PHONE_REGEX,
  ADMIN_TOKEN_REGEX,
  UUID_REGEX,
  hasDangerousKeys,
  escapeHtml,
  formatBoxSummary,
  validateGiftPayload,
  isValidUuid,
  extractAdminToken,
  isValidAdminToken
};

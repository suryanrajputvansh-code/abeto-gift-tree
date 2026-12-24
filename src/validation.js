const crypto = require('crypto');
const { GIFT_OPTIONS } = require('./config');

const MAX_SENDER_LENGTH = 80;
const MAX_MESSAGE_LENGTH = 400;

function normalizeWhitespace(value) {
  return String(value || '').replace(/\r\n/g, '\n').trim();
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

  // Honeypot trap for automated spam bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'Submission rejected.', isSpam: true };
  }

  const sender = normalizeWhitespace(body.sender).replace(/\s+/g, ' ');
  const message = normalizeWhitespace(body.message);

  if (!sender) {
    return { error: 'Please enter your name.' };
  }
  if (sender.length > MAX_SENDER_LENGTH) {
    return { error: `Name must be ${MAX_SENDER_LENGTH} characters or fewer.` };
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
      message,
      box,
      boxSummary: formatBoxSummary(box)
    }
  };
}

function extractAdminToken(req) {
  const headerToken = req.get('x-admin-token');
  if (headerToken) return headerToken.trim();

  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  if (req.query && typeof req.query.token === 'string') {
    return req.query.token.trim();
  }

  return '';
}

function isValidAdminToken(providedToken, expectedToken) {
  if (!expectedToken || !providedToken) return false;
  const a = Buffer.from(providedToken, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  MAX_SENDER_LENGTH,
  MAX_MESSAGE_LENGTH,
  formatBoxSummary,
  validateGiftPayload,
  extractAdminToken,
  isValidAdminToken
};

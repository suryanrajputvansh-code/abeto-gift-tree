require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createConfig, GIFT_OPTIONS } = require('./src/config');
const { createStorage } = require('./src/storage');
const { notifyNewGift } = require('./src/notifications');
const {
  SENDER_REGEX,
  EMAIL_REGEX,
  PHONE_REGEX,
  hasDangerousKeys,
  validateGiftPayload,
  isValidUuid,
  extractAdminToken,
  isValidAdminToken
} = require('./src/validation');
const {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  parseCookies,
  verifySessionToken,
  safeEqual,
  setSessionCookies,
  clearSessionCookies
} = require('./src/auth');

function toPublicGift(record) {
  return {
    id: record.id,
    box: record.box,
    createdAt: record.createdAt
  };
}

function buildRateLimiter({ windowMs, max, messageText }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const resetTime = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : null;
      const retryAfterSeconds = resetTime
        ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
        : Math.ceil(windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: messageText,
        retryAfterSeconds
      });
    }
  });
}

async function createApp(options = {}) {
  const config = createConfig(options.configOverrides);
  const storage = options.storage || (await createStorage(config));
  const notifier = options.notifier || notifyNewGift;

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      frameguard: { action: 'deny' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"]
        }
      }
    })
  );

  app.use(express.json({ limit: '16kb' }));

  // Reject NoSQL/prototype-pollution keys in query and body
  app.use((req, res, next) => {
    if (hasDangerousKeys(req.query) || hasDangerousKeys(req.body)) {
      return res.status(400).json({ error: 'Malformed request parameters.' });
    }
    next();
  });

  // Same-origin CSRF check for mutating API requests when browser sends Origin/Referer
  app.use('/api', (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      return next();
    }
    const host = req.get('host');
    const origin = req.get('origin');
    const referer = req.get('referer');

    if (origin) {
      try {
        if (new URL(origin).host !== host) {
          return res.status(403).json({ error: 'Forbidden: cross-origin request blocked.' });
        }
      } catch {
        return res.status(403).json({ error: 'Forbidden: invalid origin header.' });
      }
    } else if (referer) {
      try {
        if (new URL(referer).host !== host) {
          return res.status(403).json({ error: 'Forbidden: cross-origin referer blocked.' });
        }
      } catch {
        return res.status(403).json({ error: 'Forbidden: invalid referer header.' });
      }
    }

    next();
  });

  const hostClients = new Set();
  const treeClients = new Set();

  function broadcastSse(clients, eventName, payload) {
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(clients)) {
      try {
        if (res.writableEnded || res.destroyed) {
          clients.delete(res);
          continue;
        }
        res.write(chunk);
      } catch {
        clients.delete(res);
      }
    }
  }

  // Burst protection: track recent identical message fingerprints
  const recentSubmissions = new Map();
  function isDuplicateBurst(sender, message) {
    const now = Date.now();
    for (const [key, expiresAt] of recentSubmissions.entries()) {
      if (expiresAt <= now) recentSubmissions.delete(key);
    }
    const fingerprint = `${sender.toLowerCase()}::${message.toLowerCase()}`;
    if (recentSubmissions.has(fingerprint)) return true;
    recentSubmissions.set(fingerprint, now + 30_000);
    return false;
  }

  const submitLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: options.rateLimitMax ?? 10,
    messageText: 'You are sending gifts too quickly. Please wait a few minutes before sending another.'
  });

  const loginLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: options.loginRateLimitMax ?? 5,
    messageText: 'Too many login attempts. Please wait 15 minutes before trying again.'
  });

  const signupLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: options.signupRateLimitMax ?? 5,
    messageText: 'Too many registration requests. Please try again later.'
  });

  const adminLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: options.adminRateLimitMax ?? 120,
    messageText: 'Too many inbox requests. Please wait a moment and try again.'
  });

  function resolveAdminAuth(req) {
    const headerToken = extractAdminToken(req);
    if (headerToken && isValidAdminToken(headerToken, config.adminToken)) {
      return { authenticated: true, via: 'header', recipientId: config.recipientId };
    }

    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[SESSION_COOKIE_NAME], config);
    if (session) {
      return {
        authenticated: true,
        via: 'cookie',
        recipientId: session.recipientId,
        csrfCookie: cookies[CSRF_COOKIE_NAME] || ''
      };
    }

    return { authenticated: false };
  }

  function requireAdmin(req, res, next) {
    if (!config.adminToken) {
      return res.status(503).json({
        error: 'Host inbox is disabled because ADMIN_TOKEN is not configured on the server.'
      });
    }

    const auth = resolveAdminAuth(req);
    if (!auth.authenticated || auth.recipientId !== config.recipientId) {
      return res.status(401).json({ error: 'Unauthorized: please sign in to the Host Inbox.' });
    }

    // Enforce double-submit CSRF token for cookie-authenticated state-changing requests
    if (auth.via === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const csrfHeader = (req.get('x-csrf-token') || '').trim();
      if (!auth.csrfCookie || !csrfHeader || !safeEqual(csrfHeader, auth.csrfCookie)) {
        return res.status(403).json({ error: 'Forbidden: invalid or missing CSRF token.' });
      }
    }

    req.adminAuth = auth;
    next();
  }

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      storage: storage.mode,
      discordWebhookConfigured: Boolean(config.discordWebhookUrl),
      discordBotDmConfigured: Boolean(config.discordBotToken && config.discordDmUserId),
      ntfyConfigured: Boolean(config.ntfyTopic),
      adminConfigured: Boolean(config.adminToken),
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/tree', async (req, res, next) => {
    try {
      const records = await storage.listAll();
      // Public endpoint intentionally omits sender names, contact info, and private messages
      res.json({
        treeTitle: config.treeTitle,
        recipientName: config.recipientName,
        defaultSender: config.defaultSender,
        createdAt: config.treeCreatedAt,
        giftCount: records.length,
        gifts: records.map(toPublicGift),
        options: GIFT_OPTIONS,
        validation: {
          senderPattern: SENDER_REGEX.source,
          emailPattern: EMAIL_REGEX.source,
          phonePattern: PHONE_REGEX.source
        }
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/tree/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('event: connected\ndata: {}\n\n');

    treeClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        treeClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      treeClients.delete(res);
    });
  });

  app.post('/api/auth/login', loginLimiter, (req, res) => {
    if (!config.adminToken) {
      return res.status(503).json({
        error: 'Host inbox is disabled because ADMIN_TOKEN is not configured on the server.'
      });
    }

    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!isValidAdminToken(token, config.adminToken)) {
      return res.status(401).json({ error: 'Invalid admin token. Please check and try again.' });
    }

    const { csrfToken } = setSessionCookies(req, res, config);
    res.json({
      ok: true,
      csrfToken,
      recipientName: config.recipientName,
      treeTitle: config.treeTitle
    });
  });

  app.post('/api/auth/signup', signupLimiter, (req, res) => {
    res.status(403).json({
      error: 'Public signup is disabled. This tree has a single private host configured via ADMIN_TOKEN.'
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookies(req, res, config);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', adminLimiter, (req, res) => {
    const auth = resolveAdminAuth(req);
    const cookies = parseCookies(req.headers.cookie);
    if (!auth.authenticated) {
      return res.json({ authenticated: false });
    }
    res.json({
      authenticated: true,
      csrfToken: cookies[CSRF_COOKIE_NAME] || ''
    });
  });

  app.post('/api/gifts', submitLimiter, async (req, res, next) => {
    try {
      const validation = validateGiftPayload(req.body);
      if (validation.error) {
        return res.status(validation.isSpam ? 400 : 422).json({ error: validation.error });
      }

      const { sender, email, phone, message, box, boxSummary } = validation.value;
      if (isDuplicateBurst(sender, message)) {
        return res.status(429).json({
          error: 'This exact gift message was just sent. Please wait a moment before sending again.',
          retryAfterSeconds: 30
        });
      }

      const saved = await storage.addGift({
        recipientId: config.recipientId,
        recipientName: config.recipientName,
        sender,
        email,
        phone,
        message,
        box,
        boxSummary
      });
      const all = await storage.listAll();

      const notifyResult = await notifier(saved, config);
      if (notifyResult.webhook?.error) {
        console.error('[Discord Webhook Error]', notifyResult.webhook.error);
      }
      if (notifyResult.botDm?.error) {
        console.error('[Discord Bot DM Error]', notifyResult.botDm.error);
      }
      if (notifyResult.ntfy?.error) {
        console.error('[ntfy Notification Error]', notifyResult.ntfy.error);
      }

      broadcastSse(treeClients, 'gift-added', {
        giftCount: all.length,
        gift: toPublicGift(saved)
      });
      broadcastSse(hostClients, 'inbox-gift', {
        giftCount: all.length,
        gift: saved
      });

      res.status(201).json({
        ok: true,
        giftCount: all.length,
        gift: toPublicGift(saved),
        notified: {
          hostInbox: true,
          discordWebhook: Boolean(notifyResult.webhook?.sent),
          discordBotDm: Boolean(notifyResult.botDm?.sent),
          ntfy: Boolean(notifyResult.ntfy?.sent)
        }
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/inbox', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      const records = await storage.listAll();
      const deleted = await storage.listDeleted();
      res.json({
        treeTitle: config.treeTitle,
        recipientName: config.recipientName,
        recipientId: config.recipientId,
        storageMode: storage.mode,
        total: records.length,
        deletedCount: deleted.length,
        discordWebhookConfigured: Boolean(config.discordWebhookUrl),
        ntfyConfigured: Boolean(config.ntfyTopic),
        gifts: records,
        deletedGifts: deleted
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/inbox/stream', adminLimiter, requireAdmin, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('event: connected\ndata: {}\n\n');

    hostClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        hostClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      hostClients.delete(res);
    });
  });

  app.delete('/api/inbox/:id', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid gift ID format.' });
      }
      const deleted = await storage.deleteGift(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Gift not found.' });
      }
      const remaining = await storage.listAll();
      const deletedGifts = await storage.listDeleted();
      broadcastSse(treeClients, 'gift-removed', {
        id: req.params.id,
        giftCount: remaining.length
      });
      broadcastSse(hostClients, 'inbox-removed', {
        id: req.params.id,
        giftCount: remaining.length,
        deletedCount: deletedGifts.length
      });
      res.json({ ok: true, giftCount: remaining.length, deletedCount: deletedGifts.length });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/inbox/:id/restore', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid gift ID format.' });
      }
      const restored = await storage.restoreGift(req.params.id);
      if (!restored) {
        return res.status(404).json({ error: 'Deleted gift not found.' });
      }
      const all = await storage.listAll();
      const deletedGifts = await storage.listDeleted();
      broadcastSse(treeClients, 'gift-added', {
        giftCount: all.length,
        gift: toPublicGift(restored)
      });
      broadcastSse(hostClients, 'inbox-gift', {
        giftCount: all.length,
        gift: restored
      });
      res.json({
        ok: true,
        giftCount: all.length,
        deletedCount: deletedGifts.length,
        gift: restored
      });
    } catch (err) {
      next(err);
    }
  });

  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));

  app.get('/host', (req, res) => {
    res.sendFile(path.join(publicDir, 'host.html'));
  });

  app.get('/inbox', (req, res) => {
    res.redirect(302, '/host' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''));
  });

  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err, req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, config, storage };
}

if (require.main === module) {
  createApp()
    .then(({ app, config, storage }) => {
      app.listen(config.port, () => {
        const baseUrl = `http://localhost:${config.port}`;
        console.log(`\nAbeto Gift Tree running at ${baseUrl}`);
        console.log(`Storage mode: ${storage.mode}`);
        console.log(`Recipient: ${config.recipientName} (${config.recipientId})`);
        console.log(`Friend / User Link: ${baseUrl}/`);
        if (config.adminToken) {
          console.log(`Host / Receiver Link: ${baseUrl}/host?token=${config.adminToken}`);
          if (config.tokenAutoGenerated) {
            console.log(
              '(Note: ADMIN_TOKEN was auto-generated for this dev session. Set ADMIN_TOKEN in .env for a persistent Host Link.)'
            );
          }
        } else {
          console.log('Warning: ADMIN_TOKEN is not set. Host Inbox (/api/inbox) is disabled.');
        }
        if (storage.mode === 'json-file' && config.nodeEnv === 'production') {
          console.warn(
            '[Warning] Running in production with json-file storage. Configure MONGODB_URI so gifts survive container restarts!'
          );
        }
        console.log(
          `Notifications: Discord=${config.discordWebhookUrl ? 'On' : 'Off'}, ntfy=${
            config.ntfyTopic ? 'On' : 'Off'
          }\n`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}

module.exports = { createApp };

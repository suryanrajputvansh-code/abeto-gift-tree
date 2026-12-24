require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createConfig, GIFT_OPTIONS } = require('./src/config');
const { createStorage } = require('./src/storage');
const { notifyNewGift } = require('./src/notifications');
const {
  validateGiftPayload,
  extractAdminToken,
  isValidAdminToken
} = require('./src/validation');

function toPublicGift(record) {
  return {
    id: record.id,
    box: record.box,
    createdAt: record.createdAt
  };
}

async function createApp(options = {}) {
  const config = createConfig(options.configOverrides);
  const storage = options.storage || (await createStorage(config));
  const notifier = options.notifier || notifyNewGift;

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"]
        }
      }
    })
  );

  app.use(express.json({ limit: '16kb' }));

  const hostClients = new Set();
  const treeClients = new Set();

  function broadcastSse(clients, eventName, payload) {
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      res.write(chunk);
    }
  }

  // Burst protection: track recent identical message hashes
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

  const submitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options.rateLimitMax ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many gifts submitted in a short time. Please wait a few minutes.' }
  });

  const adminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests.' }
  });

  function requireAdmin(req, res, next) {
    if (!config.adminToken) {
      return res.status(503).json({
        error: 'Host inbox is disabled because ADMIN_TOKEN is not configured on the server.'
      });
    }
    const token = extractAdminToken(req);
    if (!isValidAdminToken(token, config.adminToken)) {
      return res.status(401).json({ error: 'Unauthorized: invalid or missing admin token.' });
    }
    next();
  }

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      storage: storage.mode,
      discordWebhookConfigured: Boolean(config.discordWebhookUrl),
      discordBotDmConfigured: Boolean(config.discordBotToken && config.discordDmUserId),
      adminConfigured: Boolean(config.adminToken),
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/tree', async (req, res, next) => {
    try {
      const records = await storage.listAll();
      // Public endpoint intentionally omits sender names and private messages
      res.json({
        treeTitle: config.treeTitle,
        recipientName: config.recipientName,
        defaultSender: config.defaultSender,
        createdAt: config.treeCreatedAt,
        giftCount: records.length,
        gifts: records.map(toPublicGift),
        options: GIFT_OPTIONS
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
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      treeClients.delete(res);
    });
  });

  app.post('/api/gifts', submitLimiter, async (req, res, next) => {
    try {
      const validation = validateGiftPayload(req.body);
      if (validation.error) {
        return res.status(validation.isSpam ? 400 : 422).json({ error: validation.error });
      }

      const { sender, message, box, boxSummary } = validation.value;
      if (isDuplicateBurst(sender, message)) {
        return res.status(429).json({
          error: 'This exact gift message was just sent. Please wait a moment before sending again.'
        });
      }

      const saved = await storage.addGift({ sender, message, box, boxSummary });
      const all = await storage.listAll();

      // Fire external Discord notifications in background / safely
      const notifyResult = await notifier(saved, config);
      if (notifyResult.webhook?.error) {
        console.error('[Discord Webhook Error]', notifyResult.webhook.error);
      }
      if (notifyResult.botDm?.error) {
        console.error('[Discord Bot DM Error]', notifyResult.botDm.error);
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
          discordBotDm: Boolean(notifyResult.botDm?.sent)
        }
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/inbox', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      const records = await storage.listAll();
      res.json({
        treeTitle: config.treeTitle,
        recipientName: config.recipientName,
        total: records.length,
        discordWebhookConfigured: Boolean(config.discordWebhookUrl),
        gifts: records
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
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      hostClients.delete(res);
    });
  });

  app.delete('/api/inbox/:id', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      const deleted = await storage.deleteGift(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Gift not found.' });
      }
      const remaining = await storage.listAll();
      broadcastSse(treeClients, 'gift-removed', {
        id: req.params.id,
        giftCount: remaining.length
      });
      broadcastSse(hostClients, 'inbox-removed', {
        id: req.params.id,
        giftCount: remaining.length
      });
      res.json({ ok: true, giftCount: remaining.length });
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
        console.log(`Friend / User Link: ${baseUrl}/`);
        if (config.adminToken) {
          console.log(`Host / Receiver Link: ${baseUrl}/host?token=${config.adminToken}`);
          if (config.tokenAutoGenerated) {
            console.log('(Note: ADMIN_TOKEN was auto-generated for this dev session. Set ADMIN_TOKEN in .env for a persistent Host Link.)');
          }
        } else {
          console.log('Warning: ADMIN_TOKEN is not set. Host Inbox (/api/inbox) is disabled.');
        }
        console.log(
          `Discord Webhook: ${config.discordWebhookUrl ? 'Configured' : 'Not configured (optional — Host Link still receives all gifts live)'}\n`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}

module.exports = { createApp };

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');

describe('Abeto Gift Tree API', () => {
  let server;
  let baseUrl;
  let tempDir;
  let capturedNotifications = [];
  const adminToken = 'test-secret-admin-token-123456';

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abeto-test-'));
    const dataFilePath = path.join(tempDir, 'messages.json');

    const { app } = await createApp({
      rateLimitMax: 100,
      configOverrides: {
        NODE_ENV: 'test',
        ADMIN_TOKEN: adminToken,
        DATA_FILE_PATH: dataFilePath,
        TREE_TITLE: "Vansh Suryan's tree",
        RECIPIENT_NAME: 'Vansh Suryan'
      },
      notifier: async (gift) => {
        capturedNotifications.push(gift);
        return { webhook: { sent: true }, botDm: { sent: false, reason: 'not_configured' } };
      }
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('serves health check without exposing secrets', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.storage, 'json-file');
    assert.equal(body.adminConfigured, true);
    assert.equal('adminToken' in body, false);
  });

  it('starts with 0 gifts on public tree endpoint', async () => {
    const res = await fetch(`${baseUrl}/api/tree`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.treeTitle, "Vansh Suryan's tree");
    assert.equal(body.giftCount, 0);
    assert.deepEqual(body.gifts, []);
  });

  it('rejects unauthenticated access to /api/inbox', async () => {
    const res = await fetch(`${baseUrl}/api/inbox`);
    assert.equal(res.status, 401);

    const badRes = await fetch(`${baseUrl}/api/inbox`, {
      headers: { 'x-admin-token': 'wrong-token' }
    });
    assert.equal(badRes.status, 401);
  });

  it('validates invalid gift submissions and 400-character limit', async () => {
    const tooLong = 'x'.repeat(401);
    const res = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Friend',
        message: tooLong,
        box: {
          shape: 'Flat',
          material: 'Matte',
          pattern: 'Polka dots',
          color: 'Charcoal',
          ribbon: 'Brass'
        }
      })
    });
    assert.equal(res.status, 422);

    const honeypotRes = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Bot',
        message: 'Spam message',
        website: 'http://spam.example',
        box: {
          shape: 'Cube',
          material: 'Glossy',
          pattern: 'Stripes',
          color: 'Crimson',
          ribbon: 'Gold'
        }
      })
    });
    assert.equal(honeypotRes.status, 400);
  });

  it('stores a valid gift, hides private note publicly, triggers notification, and exposes it in /api/inbox', async () => {
    const submitRes = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Aarav',
        message: 'Merry Christmas Vansh! Wishing you an amazing year ahead.',
        box: {
          shape: 'Flat',
          material: 'Matte',
          pattern: 'Polka dots',
          color: 'Charcoal',
          ribbon: 'Brass'
        }
      })
    });

    assert.equal(submitRes.status, 201);
    const submitBody = await submitRes.json();
    assert.equal(submitBody.ok, true);
    assert.equal(submitBody.giftCount, 1);
    assert.equal(submitBody.notified.hostInbox, true);
    assert.equal(submitBody.notified.discordWebhook, true);
    assert.equal('message' in submitBody.gift, false);
    assert.equal('sender' in submitBody.gift, false);

    assert.equal(capturedNotifications.length, 1);
    assert.equal(capturedNotifications[0].sender, 'Aarav');

    // Public tree shows 1 gift box without leaking private message
    const treeRes = await fetch(`${baseUrl}/api/tree`);
    const treeBody = await treeRes.json();
    assert.equal(treeBody.giftCount, 1);
    assert.equal(treeBody.gifts.length, 1);
    assert.equal(treeBody.gifts[0].box.color, 'Charcoal');
    assert.equal('message' in treeBody.gifts[0], false);

    // Protected Host Inbox returns full gift newest-first
    const inboxRes = await fetch(`${baseUrl}/api/inbox`, {
      headers: { 'x-admin-token': adminToken }
    });
    assert.equal(inboxRes.status, 200);
    const inboxBody = await inboxRes.json();
    assert.equal(inboxBody.total, 1);
    assert.equal(inboxBody.gifts[0].sender, 'Aarav');
    assert.equal(inboxBody.gifts[0].message, 'Merry Christmas Vansh! Wishing you an amazing year ahead.');
    assert.equal(inboxBody.gifts[0].boxSummary, 'Charcoal polka-dot flat box, brass ribbon');

    // Host can delete a gift
    const giftId = inboxBody.gifts[0].id;
    const delRes = await fetch(`${baseUrl}/api/inbox/${giftId}`, {
      method: 'DELETE',
      headers: { 'x-admin-token': adminToken }
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.giftCount, 0);
  });

  it('serves both / and /host HTML pages', async () => {
    const userPage = await fetch(`${baseUrl}/`);
    assert.equal(userPage.status, 200);
    const userHtml = await userPage.text();
    assert.match(userHtml, /Vansh Suryan's tree/);

    const hostPage = await fetch(`${baseUrl}/host`);
    assert.equal(hostPage.status, 200);
    const hostHtml = await hostPage.text();
    assert.match(hostHtml, /Host Inbox/);
  });
});

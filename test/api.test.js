const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');

describe('Abeto Gift Tree API & Hardening', () => {
  let server;
  let baseUrl;
  let tempDir;
  let dataFilePath;
  const capturedNotifications = [];
  const adminToken = 'test-secret-admin-token-123456';

  async function startTestServer(extraOpts = {}) {
    const { app, storage } = await createApp({
      rateLimitMax: extraOpts.rateLimitMax ?? 100,
      loginRateLimitMax: extraOpts.loginRateLimitMax ?? 100,
      signupRateLimitMax: extraOpts.signupRateLimitMax ?? 100,
      configOverrides: {
        NODE_ENV: 'test',
        ADMIN_TOKEN: adminToken,
        DATA_FILE_PATH: dataFilePath,
        TREE_TITLE: "Vansh Suryan's tree",
        RECIPIENT_NAME: 'Vansh Suryan',
        RECIPIENT_ID: 'vansh-suryan'
      },
      notifier: async (gift) => {
        capturedNotifications.push(gift);
        return {
          webhook: { sent: true },
          botDm: { sent: false, reason: 'not_configured' },
          ntfy: { sent: false, reason: 'not_configured' }
        };
      }
    });

    const srv = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = srv.address();
    return { srv, url: `http://127.0.0.1:${addr.port}`, storage };
  }

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abeto-test-'));
    dataFilePath = path.join(tempDir, 'messages.json');
    const started = await startTestServer();
    server = started.srv;
    baseUrl = started.url;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('serves security headers, health check, and favicon on both pages', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.ok(res.headers.get('content-security-policy'));

    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.storage, 'json-file');
    assert.equal(body.adminConfigured, true);
    assert.equal('adminToken' in body, false);

    const favRes = await fetch(`${baseUrl}/favicon.svg`);
    assert.equal(favRes.status, 200);
    assert.match(favRes.headers.get('content-type') || '', /svg/);

    for (const pagePath of ['/', '/host']) {
      const htmlRes = await fetch(`${baseUrl}${pagePath}`);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.match(html, /rel="icon"[^>]*href="\/favicon\.svg"/);
    }
  });

  it('enforces regex validation for sender, email, phone, and allows normal message text', async () => {
    const validBox = {
      shape: 'Flat',
      material: 'Matte',
      pattern: 'Polka dots',
      color: 'Charcoal',
      ribbon: 'Brass'
    };

    // Reject script tag / invalid chars in sender
    const badSender = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: '<script>alert(1)</script>',
        message: 'Hello!',
        box: validBox
      })
    });
    assert.equal(badSender.status, 422);

    // Reject invalid email
    const badEmail = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Aarav',
        email: 'not-an-email',
        message: 'Hello!',
        box: validBox
      })
    });
    assert.equal(badEmail.status, 422);

    // Reject invalid phone
    const badPhone = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Aarav',
        phone: 'abc-123',
        message: 'Hello!',
        box: validBox
      })
    });
    assert.equal(badPhone.status, 422);

    // Reject MongoDB / prototype pollution keys
    const badKeys = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Aarav',
        message: 'Hello',
        box: validBox,
        $where: '1==1'
      })
    });
    assert.equal(badKeys.status, 400);

    // Reject cross-origin CSRF
    const csrfBlocked = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example'
      },
      body: JSON.stringify({
        sender: 'Aarav',
        message: 'Hello',
        box: validBox
      })
    });
    assert.equal(csrfBlocked.status, 403);
  });

  it('stores gift with normal punctuation/quotes, isolates private data, supports cookie auth, soft-delete, restore, and survives server restart', async () => {
    const validBox = {
      shape: 'Flat',
      material: 'Matte',
      pattern: 'Polka dots',
      color: 'Charcoal',
      ribbon: 'Brass'
    };

    const submitRes = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: "Mary-Jane O'Connor",
        email: 'mj@example.com',
        phone: '+1 (555) 234-5678',
        message: 'Merry Christmas Vansh! "Wishing" you 100% joy & peace <3 🎄',
        box: validBox
      })
    });
    assert.equal(submitRes.status, 201);
    const submitBody = await submitRes.json();
    assert.equal(submitBody.giftCount, 1);

    // Public endpoint hides sender, email, phone, and message
    const treeRes = await fetch(`${baseUrl}/api/tree`);
    const treeBody = await treeRes.json();
    assert.equal(treeBody.giftCount, 1);
    assert.equal('sender' in treeBody.gifts[0], false);
    assert.equal('email' in treeBody.gifts[0], false);
    assert.equal('phone' in treeBody.gifts[0], false);
    assert.equal('message' in treeBody.gifts[0], false);

    // Login via /api/auth/login -> HttpOnly session cookie + CSRF token
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: adminToken })
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.ok(loginData.csrfToken);

    const setCookies = loginRes.headers.getSetCookie();
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    assert.match(cookieHeader, /abeto_session=/);
    assert.match(cookieHeader, /abeto_csrf=/);

    // Fetch inbox using session cookie
    const inboxRes = await fetch(`${baseUrl}/api/inbox`, {
      headers: { Cookie: cookieHeader }
    });
    assert.equal(inboxRes.status, 200);
    const inboxBody = await inboxRes.json();
    assert.equal(inboxBody.total, 1);
    const giftId = inboxBody.gifts[0].id;
    assert.equal(inboxBody.gifts[0].recipientId, 'vansh-suryan');
    assert.equal(inboxBody.gifts[0].email, 'mj@example.com');

    // Cookie-authenticated DELETE without CSRF header must fail with 403
    const noCsrfDelete = await fetch(`${baseUrl}/api/inbox/${giftId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader }
    });
    assert.equal(noCsrfDelete.status, 403);

    // Soft-delete with valid CSRF header moves to trash
    const delRes = await fetch(`${baseUrl}/api/inbox/${giftId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'x-csrf-token': loginData.csrfToken }
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.giftCount, 0);
    assert.equal(delBody.deletedCount, 1);

    // Restore from trash
    const restoreRes = await fetch(`${baseUrl}/api/inbox/${giftId}/restore`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'x-csrf-token': loginData.csrfToken }
    });
    assert.equal(restoreRes.status, 200);
    const restoreBody = await restoreRes.json();
    assert.equal(restoreBody.giftCount, 1);

    // Simulate full server restart and verify message persists!
    await new Promise((resolve) => server.close(resolve));
    const restarted = await startTestServer();
    server = restarted.srv;
    baseUrl = restarted.url;

    const afterRestartInbox = await fetch(`${baseUrl}/api/inbox`, {
      headers: { 'x-admin-token': adminToken }
    });
    assert.equal(afterRestartInbox.status, 200);
    const afterRestartBody = await afterRestartInbox.json();
    assert.equal(afterRestartBody.total, 1);
    assert.equal(afterRestartBody.gifts[0].id, giftId);

    // Simulate corrupted/emptied primary JSON file -> WAL auto-recovery on server boot!
    await new Promise((resolve) => server.close(resolve));
    await fs.writeFile(dataFilePath, '[]\n', 'utf8');
    const recovered = await startTestServer();
    server = recovered.srv;
    baseUrl = recovered.url;

    const recoveredInbox = await fetch(`${baseUrl}/api/inbox`, {
      headers: { 'x-admin-token': adminToken }
    });
    const recoveredBody = await recoveredInbox.json();
    assert.equal(recoveredBody.total, 1);
    assert.equal(recoveredBody.gifts[0].id, giftId);
  });

  it('returns 429 rate-limit responses for login, signup, and gift sending', async () => {
    await new Promise((resolve) => server.close(resolve));
    const limited = await startTestServer({
      rateLimitMax: 1,
      loginRateLimitMax: 1,
      signupRateLimitMax: 1
    });
    server = limited.srv;
    baseUrl = limited.url;

    // 1st login fails 401, 2nd hits 429
    const l1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'wrong-token-123456' })
    });
    assert.equal(l1.status, 401);

    const l2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'wrong-token-123456' })
    });
    assert.equal(l2.status, 429);
    const l2Body = await l2.json();
    assert.match(l2Body.error, /Too many login attempts/i);

    // 1st signup hits 403, 2nd hits 429
    const s1 = await fetch(`${baseUrl}/api/auth/signup`, { method: 'POST' });
    assert.equal(s1.status, 403);
    const s2 = await fetch(`${baseUrl}/api/auth/signup`, { method: 'POST' });
    assert.equal(s2.status, 429);

    // 1st gift succeeds 201, 2nd hits 429
    const g1 = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Friend One',
        message: 'First festive note',
        box: {
          shape: 'Cube',
          material: 'Glossy',
          pattern: 'Stripes',
          color: 'Crimson',
          ribbon: 'Brass'
        }
      })
    });
    assert.equal(g1.status, 201);

    const g2 = await fetch(`${baseUrl}/api/gifts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'Friend Two',
        message: 'Second festive note',
        box: {
          shape: 'Cube',
          material: 'Glossy',
          pattern: 'Stripes',
          color: 'Crimson',
          ribbon: 'Brass'
        }
      })
    });
    assert.equal(g2.status, 429);
    const g2Body = await g2.json();
    assert.match(g2Body.error, /sending gifts too quickly/i);
  });
});

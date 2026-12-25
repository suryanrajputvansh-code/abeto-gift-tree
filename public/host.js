(function () {
  const { renderGiftSvg } = window.AbetoGiftRenderer;
  window.AbetoTreeScene.initSnowfall(document.getElementById('snowCanvas'));

  const TOKEN_REGEX = /^[\x21-\x7E]{8,256}$/;

  const els = {
    authCard: document.getElementById('authCard'),
    authForm: document.getElementById('authForm'),
    tokenInput: document.getElementById('tokenInput'),
    authError: document.getElementById('authError'),
    loginSubmitBtn: document.getElementById('loginSubmitBtn'),
    inboxView: document.getElementById('inboxView'),
    logoutBtn: document.getElementById('logoutBtn'),
    hostTreeTitle: document.getElementById('hostTreeTitle'),
    liveBadge: document.getElementById('liveBadge'),
    liveBadgeText: document.getElementById('liveBadgeText'),
    userLinkCode: document.getElementById('userLinkCode'),
    hostLinkCode: document.getElementById('hostLinkCode'),
    copyUserLinkBtn: document.getElementById('copyUserLinkBtn'),
    copyHostLinkBtn: document.getElementById('copyHostLinkBtn'),
    totalGiftsBadge: document.getElementById('totalGiftsBadge'),
    storageBadge: document.getElementById('storageBadge'),
    notifyStatusBadge: document.getElementById('notifyStatusBadge'),
    notifyPermissionBtn: document.getElementById('notifyPermissionBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    searchInput: document.getElementById('searchInput'),
    tabActiveBtn: document.getElementById('tabActiveBtn'),
    tabDeletedBtn: document.getElementById('tabDeletedBtn'),
    activeCountLabel: document.getElementById('activeCountLabel'),
    deletedCountLabel: document.getElementById('deletedCountLabel'),
    inboxError: document.getElementById('inboxError'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyCopy: document.getElementById('emptyCopy'),
    giftsGrid: document.getElementById('giftsGrid'),
    unwrapBackdrop: document.getElementById('unwrapBackdrop'),
    unwrapSender: document.getElementById('unwrapSender'),
    unwrapMeta: document.getElementById('unwrapMeta'),
    unwrapBoxSvg: document.getElementById('unwrapBoxSvg'),
    unwrapDesignTag: document.getElementById('unwrapDesignTag'),
    unwrapContact: document.getElementById('unwrapContact'),
    unwrapMessage: document.getElementById('unwrapMessage'),
    closeUnwrapBtn: document.getElementById('closeUnwrapBtn'),
    doneUnwrapBtn: document.getElementById('doneUnwrapBtn'),
    deleteFromModalBtn: document.getElementById('deleteFromModalBtn'),
    restoreFromModalBtn: document.getElementById('restoreFromModalBtn')
  };

  let csrfToken = '';
  let allGifts = [];
  let deletedGifts = [];
  let activeTab = 'active'; // 'active' | 'deleted'
  let newlyArrivedIds = new Set();
  let activeGiftId = null;
  let sseSource = null;
  let hadStreamDisconnect = false;

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/`/g, '&#96;');
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short'
      });
    } catch {
      return iso;
    }
  }

  function playArrivalChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [659.25, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.05, now + i * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.38);
      });
    } catch {}
  }

  function triggerDesktopNotification(gift) {
    playArrivalChime();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`New gift from ${gift.sender}`, {
          body: gift.message,
          icon: '/favicon.svg'
        });
      } catch {}
    }
  }

  function updateNotifyButtonState() {
    if (!('Notification' in window)) {
      els.notifyPermissionBtn.classList.add('hidden');
      return;
    }
    if (Notification.permission === 'granted') {
      els.notifyPermissionBtn.textContent = 'Browser Alerts On';
      els.notifyPermissionBtn.disabled = true;
    } else if (Notification.permission === 'denied') {
      els.notifyPermissionBtn.textContent = 'Alerts Blocked in Browser';
      els.notifyPermissionBtn.disabled = true;
    } else {
      els.notifyPermissionBtn.textContent = 'Enable Browser Alerts';
      els.notifyPermissionBtn.disabled = false;
    }
  }

  function renderGifts() {
    const query = els.searchInput.value.trim().toLowerCase();
    const list = activeTab === 'deleted' ? deletedGifts : allGifts;
    const filtered = list.filter((g) => {
      if (!query) return true;
      return (
        g.sender.toLowerCase().includes(query) ||
        g.message.toLowerCase().includes(query) ||
        (g.boxSummary || '').toLowerCase().includes(query)
      );
    });

    els.totalGiftsBadge.textContent = `${allGifts.length} ${
      allGifts.length === 1 ? 'gift' : 'gifts'
    } received`;
    els.activeCountLabel.textContent = String(allGifts.length);
    els.deletedCountLabel.textContent = String(deletedGifts.length);

    els.tabActiveBtn.classList.toggle('is-active', activeTab === 'active');
    els.tabDeletedBtn.classList.toggle('is-active', activeTab === 'deleted');
    els.tabActiveBtn.setAttribute('aria-selected', String(activeTab === 'active'));
    els.tabDeletedBtn.setAttribute('aria-selected', String(activeTab === 'deleted'));

    const isEmpty = list.length === 0;
    els.emptyState.classList.toggle('hidden', !isEmpty);
    if (activeTab === 'deleted') {
      els.emptyTitle.textContent = 'Trash is empty';
      els.emptyCopy.textContent = 'Moved-to-trash gifts can be restored from here at any time.';
    } else {
      els.emptyTitle.textContent = 'No gifts under the tree yet';
      els.emptyCopy.innerHTML =
        'Copy and share your <strong>Friend / User Link</strong> above. As soon as someone leaves a gift, it will appear right here in real time.';
    }

    els.giftsGrid.innerHTML = filtered
      .map((gift) => {
        const isNew = activeTab === 'active' && newlyArrivedIds.has(gift.id);
        return `
          <article class="gift-card ${isNew ? 'is-new' : ''}" data-gift-id="${escapeHtml(gift.id)}">
            <div class="gift-card-top">
              <div>${renderGiftSvg(gift.box, 58)}</div>
              <div class="gift-card-meta">
                <h2 class="gift-sender">${escapeHtml(gift.sender)}</h2>
                <p class="gift-time">${escapeHtml(formatDate(gift.createdAt))}</p>
              </div>
            </div>
            <p class="gift-message-preview">${escapeHtml(gift.message)}</p>
            <div class="gift-card-bottom">
              <span class="design-pill">${escapeHtml(gift.boxSummary)} • ${escapeHtml(gift.box.material)}</span>
              <button type="button" class="small-btn" data-unwrap-id="${escapeHtml(gift.id)}">
                ${activeTab === 'deleted' ? 'View / Restore' : 'Unwrap'}
              </button>
            </div>
          </article>`;
      })
      .join('');
  }

  function openUnwrapModal(id) {
    const pool = activeTab === 'deleted' ? deletedGifts : allGifts;
    const gift = pool.find((g) => g.id === id);
    if (!gift) return;
    activeGiftId = id;
    newlyArrivedIds.delete(id);

    els.unwrapSender.textContent = `From ${gift.sender}`;
    els.unwrapMeta.textContent = gift.deletedAt
      ? `${formatDate(gift.createdAt)} • Deleted ${formatDate(gift.deletedAt)}`
      : formatDate(gift.createdAt);
    els.unwrapBoxSvg.innerHTML = renderGiftSvg(gift.box, 96);
    els.unwrapDesignTag.textContent = `${gift.boxSummary} (${gift.box.material})`;

    const contacts = [gift.email, gift.phone].filter(Boolean);
    if (contacts.length > 0) {
      els.unwrapContact.textContent = `Contact: ${contacts.join(' • ')}`;
      els.unwrapContact.classList.remove('hidden');
    } else {
      els.unwrapContact.textContent = '';
      els.unwrapContact.classList.add('hidden');
    }

    els.unwrapMessage.textContent = gift.message;
    els.deleteFromModalBtn.classList.toggle('hidden', Boolean(gift.deletedAt));
    els.restoreFromModalBtn.classList.toggle('hidden', !gift.deletedAt);
    els.unwrapBackdrop.classList.remove('hidden');
    els.unwrapBackdrop.setAttribute('aria-hidden', 'false');
    renderGifts();
  }

  function closeUnwrapModal() {
    activeGiftId = null;
    els.unwrapBackdrop.classList.add('hidden');
    els.unwrapBackdrop.setAttribute('aria-hidden', 'true');
  }

  async function fetchInbox() {
    const res = await fetch('/api/inbox', { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      throw new Error(`Rate limit reached (429): ${data.error || 'Too many requests.'}`);
    }
    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed.');
    }
    return data;
  }

  function applyInboxData(data) {
    allGifts = Array.isArray(data.gifts) ? data.gifts : [];
    deletedGifts = Array.isArray(data.deletedGifts) ? data.deletedGifts : [];
    els.hostTreeTitle.textContent = data.treeTitle || "Vansh Suryan's tree";
    els.userLinkCode.textContent = `${window.location.origin}/`;
    els.hostLinkCode.textContent = `${window.location.origin}/host`;
    els.storageBadge.textContent = `Storage: ${data.storageMode || 'json-file'}`;

    const channels = ['Direct Inbox'];
    if (data.discordWebhookConfigured) channels.push('Discord');
    if (data.ntfyConfigured) channels.push('ntfy Push');
    els.notifyStatusBadge.textContent = `${channels.join(' + ')} Active`;
    renderGifts();
  }

  async function syncInboxSilently() {
    try {
      const data = await fetchInbox();
      applyInboxData(data);
    } catch (err) {
      els.inboxError.textContent = err.message;
      els.inboxError.classList.remove('hidden');
    }
  }

  function connectHostStream() {
    if (sseSource) {
      sseSource.close();
      sseSource = null;
    }
    if (typeof EventSource === 'undefined') return;

    sseSource = new EventSource('/api/inbox/stream');

    sseSource.addEventListener('open', () => {
      els.liveBadge.classList.remove('is-reconnecting');
      els.liveBadgeText.textContent = 'Live updates on';
      if (hadStreamDisconnect) {
        hadStreamDisconnect = false;
        syncInboxSilently();
      }
    });

    sseSource.addEventListener('error', () => {
      hadStreamDisconnect = true;
      els.liveBadge.classList.add('is-reconnecting');
      els.liveBadgeText.textContent = 'Reconnecting...';
    });

    sseSource.addEventListener('inbox-gift', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.gift && !allGifts.some((g) => g.id === payload.gift.id)) {
          allGifts.unshift(payload.gift);
          deletedGifts = deletedGifts.filter((g) => g.id !== payload.gift.id);
          newlyArrivedIds.add(payload.gift.id);
          renderGifts();
          triggerDesktopNotification(payload.gift);
        }
      } catch {}
    });

    sseSource.addEventListener('inbox-removed', (e) => {
      try {
        const payload = JSON.parse(e.data);
        allGifts = allGifts.filter((g) => g.id !== payload.id);
        syncInboxSilently();
      } catch {}
    });
  }

  async function loginWithToken(token) {
    if (!TOKEN_REGEX.test(token)) {
      throw new Error('Token must be 8–256 printable ASCII characters with no spaces.');
    }

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      const wait = data.retryAfterSeconds || res.headers.get('Retry-After');
      throw new Error(
        `Rate limit reached (429): ${data.error || 'Too many login attempts.'}${
          wait ? ` Try again in ~${wait}s.` : ''
        }`
      );
    }
    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed.');
    }
    csrfToken = data.csrfToken || '';
  }

  async function enterInbox() {
    els.authError.classList.add('hidden');
    els.inboxError.classList.add('hidden');
    const data = await fetchInbox();
    applyInboxData(data);

    els.authCard.classList.add('hidden');
    els.inboxView.classList.remove('hidden');
    els.logoutBtn.classList.remove('hidden');
    updateNotifyButtonState();
    connectHostStream();

    if (window.location.search.includes('token=')) {
      window.history.replaceState({}, '', '/host');
    }
  }

  els.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.classList.add('hidden');
    const token = els.tokenInput.value.trim();
    if (!token) {
      els.authError.textContent = 'Please enter your admin token.';
      els.authError.classList.remove('hidden');
      return;
    }

    els.loginSubmitBtn.disabled = true;
    try {
      await loginWithToken(token);
      els.tokenInput.value = '';
      await enterInbox();
    } catch (err) {
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    } finally {
      els.loginSubmitBtn.disabled = false;
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin'
    }).catch(() => {});
    csrfToken = '';
    if (sseSource) {
      sseSource.close();
      sseSource = null;
    }
    els.inboxView.classList.add('hidden');
    els.logoutBtn.classList.add('hidden');
    els.authCard.classList.remove('hidden');
    els.tokenInput.value = '';
  });

  els.refreshBtn.addEventListener('click', syncInboxSilently);
  els.searchInput.addEventListener('input', renderGifts);

  els.tabActiveBtn.addEventListener('click', () => {
    activeTab = 'active';
    renderGifts();
  });

  els.tabDeletedBtn.addEventListener('click', () => {
    activeTab = 'deleted';
    renderGifts();
  });

  els.notifyPermissionBtn.addEventListener('click', async () => {
    if ('Notification' in window) {
      await Notification.requestPermission();
      updateNotifyButtonState();
    }
  });

  els.giftsGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-unwrap-id]');
    if (!btn) return;
    openUnwrapModal(btn.dataset.unwrapId);
  });

  els.closeUnwrapBtn.addEventListener('click', closeUnwrapModal);
  els.doneUnwrapBtn.addEventListener('click', closeUnwrapModal);
  els.unwrapBackdrop.addEventListener('click', (e) => {
    if (e.target === els.unwrapBackdrop) closeUnwrapModal();
  });

  els.deleteFromModalBtn.addEventListener('click', async () => {
    if (!activeGiftId) return;
    const res = await fetch(`/api/inbox/${encodeURIComponent(activeGiftId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrfToken }
    });
    if (res.ok) {
      closeUnwrapModal();
      await syncInboxSilently();
    } else {
      const data = await res.json().catch(() => ({}));
      els.inboxError.textContent = data.error || 'Could not move gift to trash.';
      els.inboxError.classList.remove('hidden');
    }
  });

  els.restoreFromModalBtn.addEventListener('click', async () => {
    if (!activeGiftId) return;
    const res = await fetch(`/api/inbox/${encodeURIComponent(activeGiftId)}/restore`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrfToken }
    });
    if (res.ok) {
      closeUnwrapModal();
      activeTab = 'active';
      await syncInboxSilently();
    } else {
      const data = await res.json().catch(() => ({}));
      els.inboxError.textContent = data.error || 'Could not restore gift.';
      els.inboxError.classList.remove('hidden');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !els.inboxView.classList.contains('hidden')) {
      syncInboxSilently();
    }
  });

  async function copyText(btn, text) {
    try {
      await navigator.clipboard.writeText(text);
      const prev = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => {
        btn.textContent = prev;
      }, 1600);
    } catch {}
  }

  els.copyUserLinkBtn.addEventListener('click', () => {
    copyText(els.copyUserLinkBtn, `${window.location.origin}/`);
  });

  els.copyHostLinkBtn.addEventListener('click', () => {
    copyText(els.copyHostLinkBtn, `${window.location.origin}/host`);
  });

  // Boot: authenticate via ?token= query param OR existing HttpOnly cookie session
  (async function initAuth() {
    const params = new URLSearchParams(window.location.search);
    const urlToken = (params.get('token') || '').trim();
    try {
      if (urlToken) {
        await loginWithToken(urlToken);
        await enterInbox();
        return;
      }

      const sessionRes = await fetch('/api/auth/session', { credentials: 'same-origin' });
      const sessionData = await sessionRes.json().catch(() => ({}));
      if (sessionData.authenticated) {
        csrfToken = sessionData.csrfToken || '';
        await enterInbox();
      }
    } catch (err) {
      if (window.location.search.includes('token=')) {
        window.history.replaceState({}, '', '/host');
      }
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    }
  })();
})();

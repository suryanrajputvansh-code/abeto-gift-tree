(function () {
  const { renderGiftSvg } = window.AbetoGiftRenderer;
  window.AbetoTreeScene.initSnowfall(document.getElementById('snowCanvas'));

  const STORAGE_KEY = 'abeto_admin_token';
  const els = {
    authCard: document.getElementById('authCard'),
    authForm: document.getElementById('authForm'),
    tokenInput: document.getElementById('tokenInput'),
    authError: document.getElementById('authError'),
    inboxView: document.getElementById('inboxView'),
    logoutBtn: document.getElementById('logoutBtn'),
    hostTreeTitle: document.getElementById('hostTreeTitle'),
    userLinkCode: document.getElementById('userLinkCode'),
    hostLinkCode: document.getElementById('hostLinkCode'),
    copyUserLinkBtn: document.getElementById('copyUserLinkBtn'),
    copyHostLinkBtn: document.getElementById('copyHostLinkBtn'),
    totalGiftsBadge: document.getElementById('totalGiftsBadge'),
    discordStatusBadge: document.getElementById('discordStatusBadge'),
    refreshBtn: document.getElementById('refreshBtn'),
    searchInput: document.getElementById('searchInput'),
    emptyState: document.getElementById('emptyState'),
    giftsGrid: document.getElementById('giftsGrid'),
    unwrapBackdrop: document.getElementById('unwrapBackdrop'),
    unwrapSender: document.getElementById('unwrapSender'),
    unwrapMeta: document.getElementById('unwrapMeta'),
    unwrapBoxSvg: document.getElementById('unwrapBoxSvg'),
    unwrapDesignTag: document.getElementById('unwrapDesignTag'),
    unwrapMessage: document.getElementById('unwrapMessage'),
    closeUnwrapBtn: document.getElementById('closeUnwrapBtn'),
    doneUnwrapBtn: document.getElementById('doneUnwrapBtn'),
    deleteFromModalBtn: document.getElementById('deleteFromModalBtn')
  };

  let adminToken = '';
  let allGifts = [];
  let newlyArrivedIds = new Set();
  let activeGiftId = null;
  let sseSource = null;

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  function renderGifts() {
    const query = els.searchInput.value.trim().toLowerCase();
    const filtered = allGifts.filter((g) => {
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

    els.emptyState.classList.toggle('hidden', allGifts.length > 0);
    els.giftsGrid.innerHTML = filtered
      .map((gift) => {
        const isNew = newlyArrivedIds.has(gift.id);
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
                Unwrap
              </button>
            </div>
          </article>`;
      })
      .join('');
  }

  function openUnwrapModal(id) {
    const gift = allGifts.find((g) => g.id === id);
    if (!gift) return;
    activeGiftId = id;
    newlyArrivedIds.delete(id);
    els.unwrapSender.textContent = `From ${gift.sender}`;
    els.unwrapMeta.textContent = formatDate(gift.createdAt);
    els.unwrapBoxSvg.innerHTML = renderGiftSvg(gift.box, 96);
    els.unwrapDesignTag.textContent = `${gift.boxSummary} (${gift.box.material})`;
    els.unwrapMessage.textContent = gift.message;
    els.unwrapBackdrop.classList.remove('hidden');
    els.unwrapBackdrop.setAttribute('aria-hidden', 'false');
    renderGifts();
  }

  function closeUnwrapModal() {
    activeGiftId = null;
    els.unwrapBackdrop.classList.add('hidden');
    els.unwrapBackdrop.setAttribute('aria-hidden', 'true');
  }

  async function fetchInbox(token) {
    const res = await fetch('/api/inbox', {
      headers: { 'x-admin-token': token }
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed.');
    }
    return data;
  }

  function connectHostStream(token) {
    if (sseSource) {
      sseSource.close();
      sseSource = null;
    }
    if (typeof EventSource === 'undefined') return;
    sseSource = new EventSource(`/api/inbox/stream?token=${encodeURIComponent(token)}`);
    sseSource.addEventListener('inbox-gift', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.gift && !allGifts.some((g) => g.id === payload.gift.id)) {
          allGifts.unshift(payload.gift);
          newlyArrivedIds.add(payload.gift.id);
          renderGifts();
        }
      } catch {}
    });

    sseSource.addEventListener('inbox-removed', (e) => {
      try {
        const payload = JSON.parse(e.data);
        allGifts = allGifts.filter((g) => g.id !== payload.id);
        renderGifts();
      } catch {}
    });
  }

  async function unlockWithToken(token) {
    els.authError.classList.add('hidden');
    const data = await fetchInbox(token);
    adminToken = token;
    sessionStorage.setItem(STORAGE_KEY, token);

    allGifts = Array.isArray(data.gifts) ? data.gifts : [];
    els.hostTreeTitle.textContent = data.treeTitle || "Vansh Suryan's tree";
    const userUrl = `${window.location.origin}/`;
    els.userLinkCode.textContent = userUrl;
    els.hostLinkCode.textContent = `${window.location.origin}/host?token=••••••••`;
    els.discordStatusBadge.textContent = data.discordWebhookConfigured
      ? 'Direct Inbox + Discord Webhook Active'
      : 'Direct Inbox Active (No Discord needed)';

    els.authCard.classList.add('hidden');
    els.inboxView.classList.remove('hidden');
    els.logoutBtn.classList.remove('hidden');

    renderGifts();
    connectHostStream(token);

    if (window.location.search.includes('token=')) {
      window.history.replaceState({}, '', '/host');
    }
  }

  els.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = els.tokenInput.value.trim();
    if (!token) return;
    try {
      await unlockWithToken(token);
    } catch (err) {
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    }
  });

  els.logoutBtn.addEventListener('click', () => {
    sessionStorage.removeItem(STORAGE_KEY);
    adminToken = '';
    if (sseSource) sseSource.close();
    els.inboxView.classList.add('hidden');
    els.logoutBtn.classList.add('hidden');
    els.authCard.classList.remove('hidden');
    els.tokenInput.value = '';
  });

  els.refreshBtn.addEventListener('click', async () => {
    if (!adminToken) return;
    try {
      const data = await fetchInbox(adminToken);
      allGifts = data.gifts || [];
      renderGifts();
    } catch {}
  });

  els.searchInput.addEventListener('input', renderGifts);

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
    if (!activeGiftId || !adminToken) return;
    const res = await fetch(`/api/inbox/${encodeURIComponent(activeGiftId)}`, {
      method: 'DELETE',
      headers: { 'x-admin-token': adminToken }
    });
    if (res.ok) {
      allGifts = allGifts.filter((g) => g.id !== activeGiftId);
      closeUnwrapModal();
      renderGifts();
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
    if (!adminToken) return;
    copyText(
      els.copyHostLinkBtn,
      `${window.location.origin}/host?token=${encodeURIComponent(adminToken)}`
    );
  });

  // Auto-authenticate from ?token= query param or sessionStorage
  const params = new URLSearchParams(window.location.search);
  const initialToken = params.get('token') || sessionStorage.getItem(STORAGE_KEY) || '';
  if (initialToken) {
    unlockWithToken(initialToken).catch((err) => {
      sessionStorage.removeItem(STORAGE_KEY);
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    });
  }
})();

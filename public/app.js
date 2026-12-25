(function () {
  const { COLOR_HEX, RIBBON_HEX, renderGiftSvg, renderShapeIconSvg, formatBoxSummary } =
    window.AbetoGiftRenderer;

  const MATERIALS = [
    { value: 'Matte', sub: 'velvety' },
    { value: 'Glossy', sub: 'coated' },
    { value: 'Metallic', sub: 'mirror' },
    { value: 'Holographic', sub: 'iridescent' }
  ];

  const PATTERNS = [
    { value: 'Polka dots', sub: 'classic' },
    { value: 'Stripes', sub: 'candy cane' },
    { value: 'Tartan', sub: 'plaid' },
    { value: 'Snowflakes', sub: 'wintry' }
  ];

  const I18N = {
    EN: {
      madeOn: 'Made on',
      giftSingular: '1 gift under the tree',
      giftPlural: '{n} gifts under the tree',
      tagline: "It's Christmas.",
      leaveGift: 'Leave a gift',
      giftFor: 'A gift for {name}',
      chooseBox: 'Choose the box',
      nextBtn: 'Next: your message',
      yourMessage: 'Your message',
      yourName: 'Your name',
      namePlaceholder: 'Your name',
      msgPlaceholder: 'Whatever you want to tell {name}',
      changeBox: 'Change the box',
      submitBtn: 'Leave it under the tree',
      submitting: 'Wrapping gift...',
      successHeading: 'Gift placed!',
      successSub: "Safe under {name}'s tree",
      successCopy:
        "Your gift box is now under the tree, and your private note has been delivered directly to {name}'s inbox.",
      sendAnother: 'Send another',
      viewTree: 'View the tree',
      treeHint: 'Drag gently to rotate gifts around the tree'
    },
    ES: {
      madeOn: 'Creado el',
      giftSingular: '1 regalo bajo el árbol',
      giftPlural: '{n} regalos bajo el árbol',
      tagline: 'Es Navidad.',
      leaveGift: 'Dejar un regalo',
      giftFor: 'Un regalo para {name}',
      chooseBox: 'Elige la caja',
      nextBtn: 'Siguiente: tu mensaje',
      yourMessage: 'Tu mensaje',
      yourName: 'Tu nombre',
      namePlaceholder: 'Tu nombre',
      msgPlaceholder: 'Lo que quieras decirle a {name}',
      changeBox: 'Cambiar la caja',
      submitBtn: 'Déjalo bajo el árbol',
      submitting: 'Envolviendo...',
      successHeading: '¡Regalo colocado!',
      successSub: 'Bajo el árbol de {name}',
      successCopy:
        'Tu regalo ya está bajo el árbol y tu mensaje privado llegó directamente al buzón de {name}.',
      sendAnother: 'Enviar otro',
      viewTree: 'Ver el árbol',
      treeHint: 'Arrastra suavemente para girar los regalos'
    },
    FR: {
      madeOn: 'Créé le',
      giftSingular: '1 cadeau sous le sapin',
      giftPlural: '{n} cadeaux sous le sapin',
      tagline: "C'est Noël.",
      leaveGift: 'Déposer un cadeau',
      giftFor: 'Un cadeau pour {name}',
      chooseBox: 'Choisissez la boîte',
      nextBtn: 'Suivant : votre message',
      yourMessage: 'Votre message',
      yourName: 'Votre nom',
      namePlaceholder: 'Votre nom',
      msgPlaceholder: 'Ce que vous souhaitez dire à {name}',
      changeBox: 'Changer la boîte',
      submitBtn: 'Déposer sous le sapin',
      submitting: 'Emballage...',
      successHeading: 'Cadeau déposé !',
      successSub: 'Sous le sapin de {name}',
      successCopy:
        'Votre cadeau est maintenant sous le sapin et votre mot privé a été transmis directement à {name}.',
      sendAnother: 'Envoyer un autre',
      viewTree: 'Voir le sapin',
      treeHint: 'Glissez doucement pour faire pivoter les cadeaux'
    }
  };

  const state = {
    lang: 'EN',
    treeTitle: "Vansh Suryan's tree",
    recipientName: 'Vansh Suryan',
    defaultSender: '',
    createdAt: 'December 24, 2026',
    gifts: [],
    giftCount: 0,
    options: {
      shapes: ['Cube', 'Tall', 'Flat', 'Hatbox'],
      colors: Object.keys(COLOR_HEX),
      ribbons: Object.keys(RIBBON_HEX)
    },
    selectedBox: {
      shape: 'Flat',
      material: 'Matte',
      pattern: 'Polka dots',
      color: 'Charcoal',
      ribbon: 'Brass'
    },
    soundEnabled: false
  };

  // Gentle Web Audio chime player (zero external MP3 dependencies)
  let audioCtx = null;
  let melodyTimer = null;
  const CHIME_NOTES = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 659.25, 523.25];
  let noteIndex = 0;

  function playTone(freq, duration = 0.45, gainPeak = 0.03) {
    if (!state.soundEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    document.getElementById('soundBtn').setAttribute('aria-pressed', String(state.soundEnabled));
    document.getElementById('soundIconOff').classList.toggle('hidden', state.soundEnabled);
    document.getElementById('soundIconOn').classList.toggle('hidden', !state.soundEnabled);

    if (state.soundEnabled) {
      playTone(659.25, 0.5, 0.04);
      melodyTimer = setInterval(() => {
        playTone(CHIME_NOTES[noteIndex % CHIME_NOTES.length], 0.65, 0.022);
        noteIndex += 1;
      }, 1550);
    } else if (melodyTimer) {
      clearInterval(melodyTimer);
      melodyTimer = null;
    }
  }

  const treeScene = window.AbetoTreeScene.createTreeScene(
    document.getElementById('treeSvg'),
    document.getElementById('treeGiftsLayer'),
    document.getElementById('treeViewport')
  );
  window.AbetoTreeScene.initSnowfall(document.getElementById('snowCanvas'));

  const els = {
    treeTitle: document.getElementById('treeTitle'),
    treeDate: document.getElementById('treeDate'),
    giftCountText: document.getElementById('giftCountText'),
    treeTagline: document.getElementById('treeTagline'),
    leaveGiftLabel: document.getElementById('leaveGiftLabel'),
    treeHint: document.getElementById('treeHint'),
    langBtn: document.getElementById('langBtn'),
    soundBtn: document.getElementById('soundBtn'),
    helpBtn: document.getElementById('helpBtn'),
    helpBackdrop: document.getElementById('helpModalBackdrop'),
    closeHelpBtn: document.getElementById('closeHelpBtn'),
    openModalBtn: document.getElementById('openGiftModalBtn'),
    backdrop: document.getElementById('giftModalBackdrop'),
    stepCustomize: document.getElementById('stepCustomize'),
    stepMessage: document.getElementById('stepMessage'),
    stepSuccess: document.getElementById('stepSuccess'),
    sheetHeading: document.getElementById('sheetHeading'),
    sheetSubtitle: document.getElementById('sheetSubtitle'),
    boxPreviewCanvas: document.getElementById('boxPreviewCanvas'),
    boxSummaryLive: document.getElementById('boxSummaryLive'),
    shapeGrid: document.getElementById('shapeGrid'),
    materialGrid: document.getElementById('materialGrid'),
    patternGrid: document.getElementById('patternGrid'),
    colorGrid: document.getElementById('colorGrid'),
    ribbonGrid: document.getElementById('ribbonGrid'),
    selectedColorName: document.getElementById('selectedColorName'),
    selectedRibbonName: document.getElementById('selectedRibbonName'),
    nextToMessageBtn: document.getElementById('nextToMessageBtn'),
    messageHeading: document.getElementById('messageHeading'),
    messageBoxSummary: document.getElementById('messageBoxSummary'),
    senderLabel: document.getElementById('senderLabel'),
    senderInput: document.getElementById('senderInput'),
    emailInput: document.getElementById('emailInput'),
    phoneInput: document.getElementById('phoneInput'),
    messageLabel: document.getElementById('messageLabel'),
    messageInput: document.getElementById('messageInput'),
    websiteInput: document.getElementById('websiteInput'),
    charCounter: document.getElementById('charCounter'),
    formError: document.getElementById('formError'),
    backToBoxBtn: document.getElementById('backToBoxBtn'),
    submitGiftBtn: document.getElementById('submitGiftBtn'),
    successHeading: document.getElementById('successHeading'),
    successSubheading: document.getElementById('successSubheading'),
    successBoxPreview: document.getElementById('successBoxPreview'),
    successCopy: document.getElementById('successCopy'),
    sendAnotherBtn: document.getElementById('sendAnotherBtn'),
    viewTreeBtn: document.getElementById('viewTreeBtn')
  };

  function t(key, vars = {}) {
    const dict = I18N[state.lang] || I18N.EN;
    let str = dict[key] || I18N.EN[key] || key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(`{${k}}`, String(v));
    }
    return str;
  }

  function updateLocalizedText() {
    document.title = `Abeto — ${state.treeTitle}`;
    els.treeTitle.textContent = state.treeTitle;
    els.treeDate.textContent = `${t('madeOn')} ${state.createdAt}`;
    els.giftCountText.textContent =
      state.giftCount === 1
        ? t('giftSingular')
        : t('giftPlural', { n: state.giftCount });
    els.treeTagline.textContent = t('tagline');
    els.leaveGiftLabel.textContent = t('leaveGift');
    els.treeHint.textContent = t('treeHint');
    els.sheetHeading.textContent = t('giftFor', { name: state.recipientName });
    els.sheetSubtitle.textContent = t('chooseBox');
    els.nextToMessageBtn.textContent = t('nextBtn');
    els.messageHeading.textContent = t('yourMessage');
    els.senderLabel.textContent = t('yourName');
    els.senderInput.placeholder = t('namePlaceholder');
    els.messageLabel.textContent = t('yourMessage');
    els.messageInput.placeholder = t('msgPlaceholder', { name: state.recipientName });
    els.backToBoxBtn.textContent = t('changeBox');
    els.submitGiftBtn.textContent = t('submitBtn');
    els.successHeading.textContent = t('successHeading');
    els.successSubheading.textContent = t('successSub', { name: state.recipientName });
    els.successCopy.textContent = t('successCopy', { name: state.recipientName });
    els.sendAnotherBtn.textContent = t('sendAnother');
    els.viewTreeBtn.textContent = t('viewTree');
    els.langBtn.textContent = state.lang;
  }

  function renderOptionControls() {
    els.shapeGrid.innerHTML = state.options.shapes
      .map(
        (shape) => `
          <button type="button" class="shape-card ${
            state.selectedBox.shape === shape ? 'is-selected' : ''
          }" data-shape="${shape}">
            ${renderShapeIconSvg(shape)}
            <span>${shape}</span>
          </button>`
      )
      .join('');

    els.materialGrid.innerHTML = MATERIALS.map(
      (mat) => `
        <button type="button" class="option-card ${
          state.selectedBox.material === mat.value ? 'is-selected' : ''
        }" data-material="${mat.value}">
          <span class="option-title">${mat.value}</span>
          <span class="option-sub">${mat.sub}</span>
        </button>`
    ).join('');

    els.patternGrid.innerHTML = PATTERNS.map(
      (pat) => `
        <button type="button" class="option-card ${
          state.selectedBox.pattern === pat.value ? 'is-selected' : ''
        }" data-pattern="${pat.value}">
          <span class="option-title">${pat.value}</span>
          <span class="option-sub">${pat.sub}</span>
        </button>`
    ).join('');

    els.colorGrid.innerHTML = state.options.colors
      .map(
        (color) => `
          <button
            type="button"
            class="color-swatch ${state.selectedBox.color === color ? 'is-selected' : ''}"
            data-color="${color}"
            title="${color}"
            aria-label="${color}"
            style="background-color:${COLOR_HEX[color] || '#333'}"
          ></button>`
      )
      .join('');

    els.ribbonGrid.innerHTML = state.options.ribbons
      .map(
        (ribbon) => `
          <button type="button" class="ribbon-pill ${
            state.selectedBox.ribbon === ribbon ? 'is-selected' : ''
          }" data-ribbon="${ribbon}">
            <span class="ribbon-dot" style="background-color:${RIBBON_HEX[ribbon] || '#c7a246'}"></span>
            <span>${ribbon}</span>
          </button>`
      )
      .join('');

    const summary = formatBoxSummary(state.selectedBox);
    els.selectedColorName.textContent = state.selectedBox.color;
    els.selectedRibbonName.textContent = state.selectedBox.ribbon;
    els.boxSummaryLive.textContent = summary;
    els.messageBoxSummary.textContent = summary;
    els.boxPreviewCanvas.innerHTML = renderGiftSvg(state.selectedBox, 52);

    if (!els.backdrop.classList.contains('hidden')) {
      treeScene.setPreviewBox(state.selectedBox);
    }
  }

  function showStep(stepName) {
    els.stepCustomize.classList.toggle('hidden', stepName !== 'customize');
    els.stepMessage.classList.toggle('hidden', stepName !== 'message');
    els.stepSuccess.classList.toggle('hidden', stepName !== 'success');
  }

  function openGiftSheet() {
    els.formError.classList.add('hidden');
    showStep('customize');
    els.backdrop.classList.remove('hidden');
    els.backdrop.setAttribute('aria-hidden', 'false');
    renderOptionControls();
    treeScene.setPreviewBox(state.selectedBox);
  }

  function closeGiftSheet() {
    els.backdrop.classList.add('hidden');
    els.backdrop.setAttribute('aria-hidden', 'true');
    treeScene.setPreviewBox(null);
  }

  function updateCharCounter() {
    const len = els.messageInput.value.length;
    els.charCounter.textContent = `${len}/400`;
  }

  // Delegate option clicks
  els.shapeGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-shape]');
    if (!btn) return;
    state.selectedBox.shape = btn.dataset.shape;
    playTone(587.33, 0.16, 0.025);
    renderOptionControls();
  });

  els.materialGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-material]');
    if (!btn) return;
    state.selectedBox.material = btn.dataset.material;
    playTone(659.25, 0.16, 0.025);
    renderOptionControls();
  });

  els.patternGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pattern]');
    if (!btn) return;
    state.selectedBox.pattern = btn.dataset.pattern;
    playTone(698.46, 0.16, 0.025);
    renderOptionControls();
  });

  els.colorGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) return;
    state.selectedBox.color = btn.dataset.color;
    playTone(783.99, 0.16, 0.025);
    renderOptionControls();
  });

  els.ribbonGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ribbon]');
    if (!btn) return;
    state.selectedBox.ribbon = btn.dataset.ribbon;
    playTone(880, 0.16, 0.025);
    renderOptionControls();
  });

  els.openModalBtn.addEventListener('click', openGiftSheet);
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', closeGiftSheet);
  });

  els.backdrop.addEventListener('click', (e) => {
    if (e.target === els.backdrop) closeGiftSheet();
  });

  els.nextToMessageBtn.addEventListener('click', () => {
    showStep('message');
    if (!els.senderInput.value && state.defaultSender) {
      els.senderInput.value = state.defaultSender;
    }
    els.messageInput.focus();
  });

  els.backToBoxBtn.addEventListener('click', () => {
    els.formError.classList.add('hidden');
    showStep('customize');
  });

  els.messageInput.addEventListener('input', updateCharCounter);

  els.sendAnotherBtn.addEventListener('click', () => {
    els.messageInput.value = '';
    updateCharCounter();
    els.formError.classList.add('hidden');
    showStep('customize');
    treeScene.setPreviewBox(state.selectedBox);
  });

  const SENDER_REGEX = /^[\p{L}\p{N}][\p{L}\p{N} ._'’-]{0,79}$/u;
  const EMAIL_REGEX =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  const PHONE_REGEX = /^\+?[0-9][0-9\s().-]{6,20}[0-9]$/;

  els.stepMessage.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.formError.classList.add('hidden');

    const sender = els.senderInput.value.trim().replace(/\s+/g, ' ');
    const email = els.emailInput ? els.emailInput.value.trim() : '';
    const phone = els.phoneInput ? els.phoneInput.value.trim() : '';
    const message = els.messageInput.value.trim();

    if (!sender) {
      els.formError.textContent = 'Please enter your name.';
      els.formError.classList.remove('hidden');
      els.senderInput.focus();
      return;
    }
    if (!SENDER_REGEX.test(sender)) {
      els.formError.textContent =
        "Name may only contain letters, numbers, spaces, periods, hyphens, underscores, or apostrophes.";
      els.formError.classList.remove('hidden');
      els.senderInput.focus();
      return;
    }
    if (email && (email.length > 120 || !EMAIL_REGEX.test(email))) {
      els.formError.textContent = 'Please enter a valid email address (or leave it blank).';
      els.formError.classList.remove('hidden');
      els.emailInput.focus();
      return;
    }
    if (phone) {
      const digitsOnly = phone.replace(/\D/g, '');
      if (phone.length > 24 || !PHONE_REGEX.test(phone) || digitsOnly.length < 7 || digitsOnly.length > 15) {
        els.formError.textContent = 'Please enter a valid phone number (7–15 digits, or leave it blank).';
        els.formError.classList.remove('hidden');
        els.phoneInput.focus();
        return;
      }
    }
    if (!message) {
      els.formError.textContent = 'Please write a message before leaving your gift.';
      els.formError.classList.remove('hidden');
      els.messageInput.focus();
      return;
    }
    if (message.length > 400) {
      els.formError.textContent = 'Message must be 400 characters or fewer.';
      els.formError.classList.remove('hidden');
      els.messageInput.focus();
      return;
    }

    els.submitGiftBtn.disabled = true;
    els.submitGiftBtn.textContent = t('submitting');

    try {
      const response = await fetch('/api/gifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender,
          email: email || undefined,
          phone: phone || undefined,
          message,
          box: state.selectedBox,
          website: els.websiteInput.value
        })
      });

      const data = await response.json().catch(() => ({}));
      if (response.status === 429) {
        const retrySecs = data.retryAfterSeconds || response.headers.get('Retry-After');
        const waitNote = retrySecs ? ` Please wait ~${retrySecs}s before trying again.` : '';
        throw new Error(
          `Rate limit reached (429): ${data.error || 'Too many gifts sent.'}${waitNote}`
        );
      }
      if (!response.ok) {
        throw new Error(data.error || 'Could not save your gift. Please try again.');
      }

      if (data.gift && !state.gifts.some((g) => g.id === data.gift.id)) {
        state.gifts.unshift(data.gift);
      }
      state.giftCount = data.giftCount;
      updateLocalizedText();
      treeScene.setPreviewBox(null);
      treeScene.setGifts(state.gifts, data.gift?.id || null);

      els.successBoxPreview.innerHTML = renderGiftSvg(state.selectedBox, 92);
      els.messageInput.value = '';
      if (els.emailInput) els.emailInput.value = '';
      if (els.phoneInput) els.phoneInput.value = '';
      updateCharCounter();
      playTone(783.99, 0.35, 0.05);
      setTimeout(() => playTone(1046.5, 0.55, 0.05), 140);
      showStep('success');
    } catch (err) {
      els.formError.textContent = err.message;
      els.formError.classList.remove('hidden');
    } finally {
      els.submitGiftBtn.disabled = false;
      els.submitGiftBtn.textContent = t('submitBtn');
    }
  });

  // Header controls
  els.soundBtn.addEventListener('click', toggleSound);

  els.langBtn.addEventListener('click', () => {
    const order = ['EN', 'ES', 'FR'];
    state.lang = order[(order.indexOf(state.lang) + 1) % order.length];
    updateLocalizedText();
  });

  els.helpBtn.addEventListener('click', () => {
    els.helpBackdrop.classList.remove('hidden');
    els.helpBackdrop.setAttribute('aria-hidden', 'false');
  });

  els.closeHelpBtn.addEventListener('click', () => {
    els.helpBackdrop.classList.add('hidden');
    els.helpBackdrop.setAttribute('aria-hidden', 'true');
  });

  els.helpBackdrop.addEventListener('click', (e) => {
    if (e.target === els.helpBackdrop) {
      els.helpBackdrop.classList.add('hidden');
      els.helpBackdrop.setAttribute('aria-hidden', 'true');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.backdrop.classList.contains('hidden')) closeGiftSheet();
      if (!els.helpBackdrop.classList.contains('hidden')) {
        els.helpBackdrop.classList.add('hidden');
        els.helpBackdrop.setAttribute('aria-hidden', 'true');
      }
    }
  });

  async function loadTreeData() {
    try {
      const res = await fetch('/api/tree');
      if (!res.ok) return;
      const data = await res.json();
      state.treeTitle = data.treeTitle || state.treeTitle;
      state.recipientName = data.recipientName || state.recipientName;
      state.defaultSender = data.defaultSender || '';
      state.createdAt = data.createdAt || state.createdAt;
      state.gifts = Array.isArray(data.gifts) ? data.gifts : [];
      state.giftCount = typeof data.giftCount === 'number' ? data.giftCount : state.gifts.length;
      if (data.options) state.options = data.options;

      if (state.defaultSender && !els.senderInput.value) {
        els.senderInput.value = state.defaultSender;
      }

      updateLocalizedText();
      renderOptionControls();
      treeScene.setGifts(state.gifts);
    } catch (err) {
      console.error('Failed to load tree:', err);
    }
  }

  function connectLiveTreeUpdates() {
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/tree/stream');
    source.addEventListener('gift-added', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.gift && !state.gifts.some((g) => g.id === payload.gift.id)) {
          state.gifts.unshift(payload.gift);
        }
        if (typeof payload.giftCount === 'number') {
          state.giftCount = payload.giftCount;
        }
        updateLocalizedText();
        treeScene.setGifts(state.gifts, payload.gift?.id || null);
      } catch {}
    });

    source.addEventListener('gift-removed', (e) => {
      try {
        const payload = JSON.parse(e.data);
        state.gifts = state.gifts.filter((g) => g.id !== payload.id);
        state.giftCount = typeof payload.giftCount === 'number' ? payload.giftCount : state.gifts.length;
        updateLocalizedText();
        treeScene.setGifts(state.gifts);
      } catch {}
    });
  }

  updateLocalizedText();
  renderOptionControls();
  updateCharCounter();
  loadTreeData();
  connectLiveTreeUpdates();
})();

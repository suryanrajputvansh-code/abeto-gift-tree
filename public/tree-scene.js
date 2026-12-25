(function (global) {
  function buildTreeSvgMarkup() {
    // Sculpted glossy turquoise/teal layered cone tree matching the Abeto aesthetic
    const tiers = [
      { y: 316, rx: 122, ry: 22, h: 36, topRx: 98 },
      { y: 282, rx: 105, ry: 19, h: 35, topRx: 83 },
      { y: 249, rx: 89, ry: 16, h: 34, topRx: 68 },
      { y: 217, rx: 74, ry: 14, h: 32, topRx: 54 },
      { y: 187, rx: 60, ry: 12, h: 30, topRx: 41 },
      { y: 159, rx: 47, ry: 10, h: 28, topRx: 29 },
      { y: 133, rx: 35, ry: 8.5, h: 26, topRx: 17 }
    ];

    const tierPaths = tiers
      .map((t, idx) => {
        const yTop = t.y - t.h;
        return `
          <g>
            <path d="M ${280 - t.rx} ${t.y}
                     A ${t.rx} ${t.ry} 0 0 0 ${280 + t.rx} ${t.y}
                     L ${280 + t.topRx} ${yTop}
                     A ${t.topRx} ${t.ry * 0.72} 0 0 1 ${280 - t.topRx} ${yTop} Z"
                  fill="url(#tealBodyGrad)" />
            <ellipse cx="280" cy="${t.y}" rx="${t.rx}" ry="${t.ry}" fill="url(#tealRimGrad)" opacity="0.28" />
            <path d="M ${280 - t.rx + 8} ${t.y + 1}
                     A ${t.rx - 8} ${t.ry - 2} 0 0 0 ${280 - t.rx * 0.15} ${t.y + t.ry * 0.85}"
                  fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2.5" stroke-linecap="round" />
            ${
              idx === tiers.length - 1
                ? `<ellipse cx="280" cy="${yTop}" rx="${t.topRx}" ry="${t.ry * 0.68}" fill="#64b8be" />`
                : ''
            }
          </g>`;
      })
      .join('');

    const garlands = [
      { d: 'M 254 142 Q 282 158 310 144', bulbs: [[258, 146, '#ffd86b'], [273, 152, '#ff6b5c'], [288, 153, '#72e6ff'], [304, 148, '#ffffff']] },
      { d: 'M 232 184 Q 280 207 328 184', bulbs: [[238, 189, '#72e6ff'], [255, 196, '#ffd86b'], [273, 199, '#ff6b5c'], [292, 199, '#ffffff'], [311, 194, '#ffd86b'], [324, 187, '#ff77aa']] },
      { d: 'M 206 232 Q 280 264 354 232', bulbs: [[214, 238, '#ff6b5c'], [232, 246, '#ffd86b'], [252, 251, '#72e6ff'], [272, 253, '#ffffff'], [292, 252, '#ff6b5c'], [312, 249, '#ffd86b'], [331, 243, '#72e6ff'], [348, 236, '#ffffff']] },
      { d: 'M 180 282 Q 280 322 380 282', bulbs: [[188, 289, '#ffd86b'], [208, 298, '#72e6ff'], [230, 304, '#ff6b5c'], [252, 307, '#ffffff'], [274, 309, '#ffd86b'], [296, 307, '#72e6ff'], [318, 304, '#ff6b5c'], [340, 298, '#ffffff'], [360, 291, '#ffd86b'], [374, 284, '#72e6ff']] },
      { d: 'M 164 326 Q 280 364 396 326', bulbs: [[176, 333, '#ff6b5c'], [200, 341, '#ffffff'], [226, 346, '#ffd86b'], [254, 349, '#72e6ff'], [282, 350, '#ff6b5c'], [310, 348, '#ffd86b'], [338, 344, '#ffffff'], [364, 337, '#72e6ff'], [386, 329, '#ffd86b']] }
    ];

    const garlandSvg = garlands
      .map(
        (g, gi) => `
          <path d="${g.d}" fill="none" stroke="#245358" stroke-width="2" stroke-linecap="round" opacity="0.72" />
          ${g.bulbs
            .map(
              ([bx, by, col], bi) => `
                <circle class="tree-bulb" cx="${bx}" cy="${by}" r="3.4" fill="${col}" style="animation-delay:${((gi * 0.4 + bi * 0.23) % 2.4).toFixed(2)}s" />
                <circle cx="${bx - 0.9}" cy="${by - 0.9}" r="1" fill="#ffffff" opacity="0.85" />`
            )
            .join('')}`
      )
      .join('');

    const ornaments = [
      [252, 169, 6.2, '#e2b251'],
      [308, 174, 5.8, '#d47c58'],
      [230, 214, 7.2, '#f1efe6'],
      [330, 218, 6.8, '#e2b251'],
      [205, 260, 7.5, '#d47c58'],
      [272, 274, 7.6, '#e2b251'],
      [352, 264, 7.4, '#f1efe6'],
      [186, 307, 8.2, '#e2b251'],
      [246, 323, 8.0, '#d47c58'],
      [322, 324, 7.8, '#a4b79b'],
      [374, 310, 8.0, '#e2b251']
    ];

    const ornamentsSvg = ornaments
      .map(
        ([ox, oy, r, col]) => `
          <g>
            <rect x="${ox - 2}" y="${oy - r - 2.5}" width="4" height="3" rx="0.8" fill="#c7a246" />
            <circle cx="${ox}" cy="${oy}" r="${r}" fill="${col}" />
            <circle cx="${ox - r * 0.32}" cy="${oy - r * 0.32}" r="${r * 0.28}" fill="#ffffff" opacity="0.55" />
          </g>`
      )
      .join('');

    return `
      <defs>
        <linearGradient id="tealBodyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#3c8a91" />
          <stop offset="28%" stop-color="#69b8be" />
          <stop offset="65%" stop-color="#4b99a0" />
          <stop offset="100%" stop-color="#2c6f76" />
        </linearGradient>
        <linearGradient id="tealRimGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="100%" stop-color="#1d4d52" />
        </linearGradient>
        <linearGradient id="pedestalRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#deded8" />
          <stop offset="40%" stop-color="#f5f5f1" />
          <stop offset="100%" stop-color="#d5d5ce" />
        </linearGradient>
        <radialGradient id="pedestalTopGrad" cx="45%" cy="38%" r="60%">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="75%" stop-color="#f3f3ee" />
          <stop offset="100%" stop-color="#e7e7e1" />
        </radialGradient>
        <linearGradient id="starGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f5d26b" />
          <stop offset="55%" stop-color="#d39e2f" />
          <stop offset="100%" stop-color="#9e7219" />
        </linearGradient>
      </defs>

      <!-- Snowy circular pedestal -->
      <ellipse cx="280" cy="388" rx="236" ry="52" fill="rgba(20, 26, 22, 0.08)" />
      <path d="M 48 358 L 48 372 A 232 49 0 0 0 512 372 L 512 358 Z" fill="url(#pedestalRimGrad)" />
      <ellipse cx="280" cy="358" rx="232" ry="49" fill="url(#pedestalTopGrad)" />

      <!-- Tree shadow on snow -->
      <ellipse cx="280" cy="346" rx="120" ry="26" fill="rgba(45, 70, 68, 0.14)" />

      <!-- Trunk -->
      <path d="M 264 316 L 262 346 A 18 6 0 0 0 298 346 L 296 316 Z" fill="#4b3526" />

      <!-- Layered turquoise sculpted tree -->
      ${tierPaths}

      <!-- Fairy lights & ornaments -->
      ${garlandSvg}
      ${ornamentsSvg}

      <!-- Golden star on top -->
      <rect x="278" y="96" width="4" height="14" rx="1.5" fill="#c7972e" />
      <polygon
        points="280,62 286,77 302,78 289,88 294,103 280,94 266,103 271,88 258,78 274,77"
        fill="url(#starGrad)"
        stroke="#b58320"
        stroke-width="1"
        stroke-linejoin="round"
      />
    `;
  }

  function escapeAttr(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function createTreeScene(svgEl, giftsLayerEl, viewportEl) {
    svgEl.innerHTML = buildTreeSvgMarkup();

    let gifts = [];
    let previewBox = null;
    let rotationAngle = 0;
    let isDragging = false;
    let lastX = 0;
    let latestGiftId = null;

    function layoutGifts() {
      const items = [];
      const maxVisible = 16;
      const visibleGifts = gifts.slice(0, maxVisible);

      visibleGifts.forEach((gift, index) => {
        const ring = index < 9 ? 0 : 1;
        const countInRing = ring === 0 ? Math.min(visibleGifts.length, 9) : visibleGifts.length - 9;
        const idxInRing = ring === 0 ? index : index - 9;
        const baseAngle =
          (idxInRing / Math.max(1, countInRing)) * Math.PI * 2 +
          (ring === 1 ? Math.PI / 5 : 0.25) +
          rotationAngle;

        const rxPercent = ring === 0 ? 31 : 22;
        const ryPercent = ring === 0 ? 7.6 : 5.4;
        const centerX = 50;
        const centerY = 82.5;

        const x = centerX + Math.cos(baseAngle) * rxPercent;
        const y = centerY + Math.sin(baseAngle) * ryPercent;
        const depthScale = 0.86 + ((Math.sin(baseAngle) + 1) / 2) * 0.24;

        items.push({
          key: gift.id,
          box: gift.box,
          x,
          y,
          scale: depthScale,
          z: Math.round(y * 10),
          isPreview: false,
          justAdded: gift.id === latestGiftId
        });
      });

      if (previewBox) {
        items.push({
          key: '__preview__',
          box: previewBox,
          x: 50,
          y: 88.5,
          scale: 1.18,
          z: 999,
          isPreview: true,
          justAdded: false
        });
      }

      items.sort((a, b) => a.z - b.z);

      giftsLayerEl.innerHTML = items
        .map((item) => {
          const px = Math.round(52 * item.scale);
          const classes = [
            'tree-gift-slot',
            item.isPreview ? 'is-preview' : '',
            item.justAdded ? 'just-added' : ''
          ]
            .filter(Boolean)
            .join(' ');
          const label = escapeAttr(global.AbetoGiftRenderer.formatBoxSummary(item.box));
          return `<div class="${classes}" style="left:${item.x.toFixed(2)}%;top:${item.y.toFixed(
            2
          )}%;z-index:${item.z}" title="${label}" aria-label="${label}">${global.AbetoGiftRenderer.renderGiftSvg(
            item.box,
            px
          )}</div>`;
        })
        .join('');
    }

    // Gentle drag-to-rotate around the snowy pedestal
    viewportEl.addEventListener('pointerdown', (e) => {
      isDragging = true;
      lastX = e.clientX;
      viewportEl.setPointerCapture?.(e.pointerId);
    });

    viewportEl.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      rotationAngle += dx * 0.008;
      layoutGifts();
    });

    const stopDrag = () => {
      isDragging = false;
    };
    viewportEl.addEventListener('pointerup', stopDrag);
    viewportEl.addEventListener('pointercancel', stopDrag);

    return {
      setGifts(nextGifts, highlightId = null) {
        gifts = Array.isArray(nextGifts) ? nextGifts : [];
        latestGiftId = highlightId;
        layoutGifts();
      },
      setPreviewBox(box) {
        previewBox = box;
        layoutGifts();
      }
    };
  }

  function initSnowfall(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    const flakes = Array.from({ length: 85 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.1 + Math.random() * 2.1,
      speed: 0.00028 + Math.random() * 0.00045,
      drift: (Math.random() - 0.5) * 0.00025,
      alpha: 0.4 + Math.random() * 0.5
    }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize);

    function tick() {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speed;
        f.x += f.drift + Math.sin(f.y * 12) * 0.00012;
        if (f.y > 1.02) {
          f.y = -0.02;
          f.x = Math.random();
        }
        if (f.x < -0.02) f.x = 1.02;
        if (f.x > 1.02) f.x = -0.02;

        ctx.beginPath();
        ctx.arc(f.x * width, f.y * height, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  global.AbetoTreeScene = {
    createTreeScene,
    initSnowfall
  };
})(window);

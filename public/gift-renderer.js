(function (global) {
  const COLOR_HEX = {
    Crimson: '#b81d2a',
    Red: '#a83428',
    Brown: '#a55c35',
    Pink: '#d08c95',
    Gold: '#c99c33',
    'Sage green': '#8ea086',
    Teal: '#3f7b82',
    'Dark green': '#244232',
    'Light blue': '#9ac0dc',
    'Navy blue': '#22334d',
    Lavender: '#a9a2cf',
    Purple: '#5d3b73',
    Burgundy: '#4d2232',
    Ivory: '#eceae1',
    Charcoal: '#232624'
  };

  const RIBBON_HEX = {
    Brass: '#c7a246',
    Silver: '#c8cdd1',
    Ivory: '#f4f2e8',
    Pink: '#df94a1',
    Red: '#b5282c',
    Green: '#264d3b',
    Black: '#1d201e'
  };

  let uidCounter = 0;

  function shadeHex(hex, percent) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const amt = Math.round(2.55 * percent);
    const r = Math.min(255, Math.max(0, (num >> 16) + amt));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + amt));
    const b = Math.min(255, Math.max(0, (num & 0x0000ff) + amt));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  function isLightColor(hex) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 175;
  }

  function buildPatternDef(patternId, pattern, accentColor) {
    switch (pattern) {
      case 'Polka dots':
        return `
          <pattern id="${patternId}" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.45" fill="${accentColor}" opacity="0.72" />
            <circle cx="9" cy="9" r="1.45" fill="${accentColor}" opacity="0.72" />
          </pattern>`;
      case 'Stripes':
        return `
          <pattern id="${patternId}" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
            <rect width="4.2" height="10" fill="${accentColor}" opacity="0.45" />
          </pattern>`;
      case 'Tartan':
        return `
          <pattern id="${patternId}" width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="3.5" y="2" fill="${accentColor}" opacity="0.32" />
            <rect width="3.5" height="14" x="2" fill="${accentColor}" opacity="0.32" />
            <line x1="0" y1="10" x2="14" y2="10" stroke="${accentColor}" stroke-width="0.9" opacity="0.48" />
            <line x1="10" y1="0" x2="10" y2="14" stroke="${accentColor}" stroke-width="0.9" opacity="0.48" />
          </pattern>`;
      case 'Snowflakes':
        return `
          <pattern id="${patternId}" width="16" height="16" patternUnits="userSpaceOnUse">
            <g stroke="${accentColor}" stroke-width="1" stroke-linecap="round" opacity="0.7">
              <line x1="8" y1="4" x2="8" y2="12" />
              <line x1="4.5" y1="6" x2="11.5" y2="10" />
              <line x1="11.5" y1="6" x2="4.5" y2="10" />
            </g>
          </pattern>`;
      default:
        return '';
    }
  }

  function renderGiftSvg(box, sizePx = 56) {
    uidCounter += 1;
    const uid = `g${uidCounter}`;
    const baseHex = COLOR_HEX[box.color] || COLOR_HEX.Charcoal;
    const ribbonHex = RIBBON_HEX[box.ribbon] || RIBBON_HEX.Brass;
    const ribbonDark = shadeHex(ribbonHex, -18);
    const ribbonLight = shadeHex(ribbonHex, 18);

    const topHex = shadeHex(baseHex, 12);
    const leftHex = baseHex;
    const rightHex = shadeHex(baseHex, -14);
    const lightPattern = isLightColor(baseHex) ? '#323834' : '#f7f5ee';

    const patternId = `${uid}-pat`;
    const holoId = `${uid}-holo`;
    const glossId = `${uid}-gloss`;
    const metalId = `${uid}-metal`;
    const patternDef = buildPatternDef(patternId, box.pattern, lightPattern);

    const materialDefs = `
      <linearGradient id="${holoId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff9ad5" stop-opacity="0.34" />
        <stop offset="50%" stop-color="#8ff3ff" stop-opacity="0.32" />
        <stop offset="100%" stop-color="#ffe78f" stop-opacity="0.34" />
      </linearGradient>
      <linearGradient id="${glossId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.45" />
        <stop offset="45%" stop-color="#ffffff" stop-opacity="0.06" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="${metalId}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.05" />
        <stop offset="35%" stop-color="#ffffff" stop-opacity="0.38" />
        <stop offset="52%" stop-color="#ffffff" stop-opacity="0.04" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.16" />
      </linearGradient>
    `;

    const materialOverlayAttr =
      box.material === 'Holographic'
        ? `url(#${holoId})`
        : box.material === 'Glossy'
        ? `url(#${glossId})`
        : box.material === 'Metallic'
        ? `url(#${metalId})`
        : '';

    const bowSvg = (cx, cy) => `
      <g>
        <path d="M${cx} ${cy} C${cx - 14} ${cy - 12}, ${cx - 18} ${cy + 2}, ${cx - 2} ${cy + 2} Z" fill="${ribbonLight}" stroke="${ribbonDark}" stroke-width="0.9" />
        <path d="M${cx} ${cy} C${cx + 14} ${cy - 12}, ${cx + 18} ${cy + 2}, ${cx + 2} ${cy + 2} Z" fill="${ribbonLight}" stroke="${ribbonDark}" stroke-width="0.9" />
        <circle cx="${cx}" cy="${cy + 1}" r="3.4" fill="${ribbonHex}" stroke="${ribbonDark}" stroke-width="0.8" />
      </g>
    `;

    if (box.shape === 'Hatbox') {
      return `
        <svg width="${sizePx}" height="${sizePx}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
          <defs>${patternDef}${materialDefs}</defs>
          <ellipse cx="50" cy="84" rx="28" ry="8" fill="rgba(0,0,0,0.12)" />
          <!-- Cylinder body -->
          <path d="M24 44 L24 73 A26 10 0 0 0 76 73 L76 44 Z" fill="${leftHex}" />
          <path d="M24 44 L24 73 A26 10 0 0 0 76 73 L76 44 Z" fill="url(#${patternId})" />
          ${materialOverlayAttr ? `<path d="M24 44 L24 73 A26 10 0 0 0 76 73 L76 44 Z" fill="${materialOverlayAttr}" />` : ''}
          <!-- Lid -->
          <path d="M22 38 L22 47 A28 10 0 0 0 78 47 L78 38 Z" fill="${rightHex}" />
          <ellipse cx="50" cy="38" rx="28" ry="10" fill="${topHex}" />
          <ellipse cx="50" cy="38" rx="28" ry="10" fill="url(#${patternId})" opacity="0.7" />
          ${materialOverlayAttr ? `<ellipse cx="50" cy="38" rx="28" ry="10" fill="${materialOverlayAttr}" />` : ''}
          <!-- Vertical ribbon -->
          <path d="M46 47 L46 82 A26 10 0 0 0 54 82 L54 47 Z" fill="${ribbonHex}" />
          <ellipse cx="50" cy="38" rx="4.2" ry="10" fill="${ribbonLight}" />
          <path d="M22 38 A28 10 0 0 0 78 38" fill="none" stroke="${ribbonHex}" stroke-width="0" />
          ${bowSvg(50, 34)}
        </svg>`;
    }

    // Isometric box coordinates per shape
    const geom =
      box.shape === 'Tall'
        ? { topY: 16, midY: 31, botY: 84, leftX: 28, rightX: 72 }
        : box.shape === 'Flat'
        ? { topY: 38, midY: 53, botY: 78, leftX: 16, rightX: 84 }
        : { topY: 26, midY: 42, botY: 82, leftX: 22, rightX: 78 }; // Cube

    const cx = 50;
    const lidOffset = 6;
    const topPoly = `${cx},${geom.topY} ${geom.rightX},${geom.midY} ${cx},${geom.midY + (geom.midY - geom.topY)} ${geom.leftX},${geom.midY}`;
    const frontMidY = geom.midY + (geom.midY - geom.topY);
    const leftPoly = `${geom.leftX},${geom.midY} ${cx},${frontMidY} ${cx},${geom.botY} ${geom.leftX},${geom.botY - (geom.midY - geom.topY)}`;
    const rightPoly = `${cx},${frontMidY} ${geom.rightX},${geom.midY} ${geom.rightX},${geom.botY - (geom.midY - geom.topY)} ${cx},${geom.botY}`;

    const lMidX = (geom.leftX + cx) / 2;
    const lMidY = (geom.midY + frontMidY) / 2;
    const rMidX = (geom.rightX + cx) / 2;
    const rMidY = (geom.midY + frontMidY) / 2;
    const tLeftX = (geom.leftX + cx) / 2;
    const tLeftY = (geom.topY + geom.midY) / 2;
    const tRightX = (geom.rightX + cx) / 2;
    const tRightY = (geom.topY + geom.midY) / 2;

    const lBotY = (frontMidY - geom.midY) / 2 + (geom.botY - (geom.midY - geom.topY));
    const rBotY = lBotY;
    const rw = 4.5;

    return `
      <svg width="${sizePx}" height="${sizePx}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>${patternDef}${materialDefs}</defs>
        <polygon points="${cx},${geom.botY + 5} ${geom.rightX},${geom.botY - (geom.midY - geom.topY) + 4} ${cx},${geom.botY - 12} ${geom.leftX},${geom.botY - (geom.midY - geom.topY) + 4}" fill="rgba(0,0,0,0.11)" />
        <!-- Box faces -->
        <polygon points="${leftPoly}" fill="${leftHex}" />
        <polygon points="${rightPoly}" fill="${rightHex}" />
        <polygon points="${topPoly}" fill="${topHex}" />
        <!-- Pattern overlays -->
        <polygon points="${leftPoly}" fill="url(#${patternId})" />
        <polygon points="${rightPoly}" fill="url(#${patternId})" />
        <polygon points="${topPoly}" fill="url(#${patternId})" opacity="0.78" />
        ${
          materialOverlayAttr
            ? `<polygon points="${leftPoly}" fill="${materialOverlayAttr}" />
               <polygon points="${rightPoly}" fill="${materialOverlayAttr}" />
               <polygon points="${topPoly}" fill="${materialOverlayAttr}" />`
            : ''
        }
        <!-- Subtle lid line -->
        <polyline points="${geom.leftX},${geom.midY + lidOffset} ${cx},${frontMidY + lidOffset} ${geom.rightX},${geom.midY + lidOffset}" fill="none" stroke="rgba(0,0,0,0.12)" stroke-width="1" />
        <!-- Ribbon straps -->
        <polygon points="${lMidX - rw},${lMidY - 2} ${lMidX + rw},${lMidY + 2} ${lMidX + rw},${lBotY + 2} ${lMidX - rw},${lBotY - 2}" fill="${ribbonHex}" />
        <polygon points="${rMidX - rw},${rMidY + 2} ${rMidX + rw},${rMidY - 2} ${rMidX + rw},${rBotY - 2} ${rMidX - rw},${rBotY + 2}" fill="${ribbonDark}" />
        <polygon points="${tLeftX - rw},${tLeftY + 2} ${tLeftX + rw},${tLeftY - 2} ${rMidX + rw},${rMidY - 2} ${rMidX - rw},${rMidY + 2}" fill="${ribbonLight}" />
        <polygon points="${tRightX - rw},${tRightY - 2} ${tRightX + rw},${tRightY + 2} ${lMidX + rw},${lMidY + 2} ${lMidX - rw},${lMidY - 2}" fill="${ribbonLight}" />
        ${bowSvg(cx, geom.midY)}
      </svg>`;
  }

  function renderShapeIconSvg(shape) {
    switch (shape) {
      case 'Cube':
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`;
      case 'Tall':
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2l5.5 3v14L12 22l-5.5-3V5L12 2z"/><path d="M12 8.2L17.5 5M12 8.2V22M12 8.2L6.5 5"/></svg>`;
      case 'Flat':
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 7l9 4.5-9 4.5-9-4.5L12 7z"/><path d="M3 11.5v4L12 20l9-4.5v-4"/></svg>`;
      case 'Hatbox':
      default:
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><ellipse cx="12" cy="7.5" rx="7.5" ry="3"/><path d="M4.5 7.5v8.5c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V7.5"/></svg>`;
    }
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

  global.AbetoGiftRenderer = {
    COLOR_HEX,
    RIBBON_HEX,
    renderGiftSvg,
    renderShapeIconSvg,
    formatBoxSummary
  };
})(window);

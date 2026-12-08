/**
 * 时念文化 · 白给版 v0.07 真实主站纯自动多原色换肤引擎
 * 切换任意真实主播时，自动读取该主播的主页插图（.full-promo / .artwork-hero img / .auth-art / .hero img）
 * 实时提取多原色并重绘整站 UI，无任何多余的皮肤切换按钮。
 */
(function initShinianLiveEngine() {
  const MODE_KEY = 'shinian_theme_mode_v2';
  const CACHE_KEY = 'shinian_last_colors_v7';

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s * 100, l * 100];
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const hex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  function hexToRgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function hueDist(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  function extractMultiColors(imgEl) {
    try {
      const cvs = document.createElement('canvas');
      cvs.width = 72; cvs.height = 48;
      const ctx = cvs.getContext('2d');
      ctx.drawImage(imgEl, 0, 0, 72, 48);
      const data = ctx.getImageData(0, 0, 72, 48).data;
      const buckets = Array.from({ length: 24 }, () => ({ hSum: 0, sSum: 0, lSum: 0, w: 0 }));
      for (let i = 0; i < data.length; i += 4) {
        const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
        if (s < 14 || l < 10 || l > 92) continue;
        const b = Math.floor(((h % 360) + 360) % 360 / 15) % 24;
        const w = (s / 100) * (1 - Math.abs(l - 52) / 62) + 0.12;
        buckets[b].hSum += h * w; buckets[b].sSum += s * w; buckets[b].lSum += l * w; buckets[b].w += w;
      }
      const ranked = buckets.filter(b => b.w > 0.5).map(b => ({ h: b.hSum / b.w, s: b.sSum / b.w, l: b.lSum / b.w, w: b.w })).sort((a, b) => b.w - a.w);
      const picked = [];
      for (const c of ranked) {
        if (picked.every(p => hueDist(p.h, c.h) >= 36)) { picked.push(c); if (picked.length === 3) break; }
      }
      while (picked.length < 3) {
        const base = picked[0] || { h: 192, s: 68, l: 45 };
        picked.push({ h: (base.h + picked.length * 68) % 360, s: 56, l: 48 });
      }
      return picked;
    } catch { return null; }
  }

  let currentMode = 'auto';
  let lastColors = null;
  let lastHexes = ['#1496b0', '#6d5bb8', '#d6507f'];
  try {
    currentMode = localStorage.getItem(MODE_KEY) || 'auto';
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) lastColors = JSON.parse(cached);
  } catch {}

  function resolveTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    const h = new Date().getHours();
    return (h >= 19 || h < 6) ? 'dark' : 'light';
  }

  function applyPalette() {
    const resolved = resolveTheme(currentMode);
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);

    if (lastColors) {
      const [c1, c2, c3] = lastColors;
      const isDark = resolved === 'dark';
      const a1 = hslToHex(c1.h, isDark ? Math.min(84, Math.max(56, c1.s)) : Math.min(70, Math.max(46, c1.s)), isDark ? 60 : 41);
      const a2 = hslToHex(c2.h, isDark ? Math.min(76, Math.max(46, c2.s)) : Math.min(60, Math.max(38, c2.s)), isDark ? 66 : 47);
      const a3 = hslToHex(c3.h, isDark ? Math.min(80, Math.max(50, c3.s)) : Math.min(64, Math.max(42, c3.s)), isDark ? 64 : 50);
      lastHexes = [a1, a2, a3];

      const bg = isDark ? hslToHex(c1.h, 18, 6.8) : hslToHex(c1.h, 16, 90);
      const bgSurface = isDark ? hslToHex(c1.h, 16, 11) : hslToHex(c1.h, 14, 94.5);
      const bgSubtle = isDark ? hslToHex(c1.h, 15, 15.5) : hslToHex(c1.h, 16, 86.5);

      root.style.setProperty('--bg', bg);
      root.style.setProperty('--bg-surface', bgSurface);
      root.style.setProperty('--bg-subtle', bgSubtle);
      root.style.setProperty('--bg-elev', hexToRgba(bgSurface, 0.92));
      root.style.setProperty('--accent', a1);
      root.style.setProperty('--accent-2', a2);
      root.style.setProperty('--accent-3', a3);
      root.style.setProperty('--accent-fg', isDark ? '#070a10' : '#ffffff');
      root.style.setProperty('--accent-soft', hexToRgba(a1, isDark ? 0.16 : 0.12));
      root.style.setProperty('--accent-2-soft', hexToRgba(a2, isDark ? 0.15 : 0.11));
    }

    const sw = document.getElementById('shinianSwatches');
    if (sw) {
      sw.innerHTML = lastHexes.map(hx => `<span class="shinian-swatch" style="background:${hx}" title="${hx}"></span>`).join('')
        + `<span style="margin-left:4px;">${lastHexes.join(' · ').toUpperCase()}</span>`;
    }
    const rsw = document.getElementById('shinianRailSwatches');
    if (rsw) {
      rsw.innerHTML = lastHexes.map(hx => `<span class="shinian-swatch" style="background:${hx}" title="${hx}"></span>`).join('');
    }
    const rbtn = document.getElementById('shinianRailThemeBtn');
    const labels = { auto: '🕒 自动主题', light: '☀ 柔雾日间', dark: '⚡ 石墨夜间' };
    if (rbtn) rbtn.textContent = labels[currentMode] || labels.auto;
  }

  let lastExtractedUrl = '';
  function scanArtwork() {
    const img = document.querySelector('.full-promo, .artwork-hero img, .auth-art, .hero img');
    if (!img || !img.src || img.src === lastExtractedUrl) return;
    const run = () => {
      const cols = extractMultiColors(img);
      if (cols) {
        lastExtractedUrl = img.src;
        lastColors = cols;
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(cols)); } catch {}
        applyPalette();
      }
    };
    if (img.complete && img.naturalWidth > 0) run();
    else img.addEventListener('load', run, { once: true });
  }

  function enhanceLeftRail() {
    const sb = document.querySelector('.sidebar .sidebar-bottom');
    document.body.classList.toggle('shinian-has-rail', Boolean(sb));
    if (!sb || document.getElementById('shinianRailDock')) return;
    const dock = document.createElement('div');
    dock.id = 'shinianRailDock';
    dock.className = 'shinian-rail-dock';
    dock.innerHTML = `
      <div class="shinian-rail-palette">
        <span>AUTO COLOR</span>
        <span class="shinian-swatches" id="shinianRailSwatches"></span>
      </div>
      <button type="button" class="shinian-rail-theme-btn" id="shinianRailThemeBtn">🕒 自动主题</button>
    `;
    sb.appendChild(dock);
    document.getElementById('shinianRailThemeBtn').addEventListener('click', () => {
      const order = ['auto', 'light', 'dark'];
      currentMode = order[(order.indexOf(currentMode) + 1) % order.length];
      try { localStorage.setItem(MODE_KEY, currentMode); } catch {}
      const fab = document.getElementById('shinian-theme-fab');
      const labels = { auto: '🕒 自动主题', light: '☀ 柔雾日', dark: '⚡ 石墨夜' };
      if (fab) fab.textContent = labels[currentMode] || labels.auto;
      applyPalette();
    });
    applyPalette();
  }

  function enhanceHome() {
    const heroBox = document.querySelector('main > .artwork-hero, main > .hero');
    const statsBox = document.querySelector('main > .stats-grid');
    if (heroBox && statsBox && !document.querySelector('.shinian-home-hub')) {
      const anchorName = document.querySelector('.anchor-switch b')?.textContent?.trim() || '时念文化';
      const hub = document.createElement('div');
      hub.className = 'shinian-home-hub';

      const left = document.createElement('div');
      left.className = 'shinian-home-left';
      left.innerHTML = `
        <div>
          <span class="eyebrow">01 // FAN COMMAND CONSOLE</span>
          <h2 style="margin:6px 0 4px;font-size:24px;font-weight:850;">${anchorName}</h2>
          <p class="muted" style="font-size:13px;">界面多原色已根据当前主播的主页插图自动识别，点右上角可切换其他主播。</p>
        </div>
      `;
      const right = document.createElement('div');
      right.className = 'shinian-home-right';

      heroBox.parentNode.insertBefore(hub, heroBox);
      left.appendChild(statsBox);



      right.appendChild(heroBox);
      hub.appendChild(left);
      hub.appendChild(right);

      const items = [
        `<b>// ON AIR</b> ${anchorName} · 专属粉丝回馈空间`,
        `<b>// AUTO UI</b> 已根据当前主播主视觉自动识别多原色`,
        `<b>// INFO</b> 点击左侧或底部导航切换独立板块`
      ];
      const trackHtml = `<div class="shinian-marquee-track">${[...items, ...items].map(t => `<span class="shinian-marquee-item">${t}</span>`).join('')}</div>`;

      const topBar = document.createElement('div');
      topBar.className = 'shinian-marquee marquee-top';
      topBar.innerHTML = trackHtml;
      hub.before(topBar);

      const mainEl = document.querySelector('.workspace main');
      if (mainEl && !mainEl.querySelector('.marquee-bottom')) {
        const botBar = document.createElement('div');
        botBar.className = 'shinian-marquee marquee-bottom';
        botBar.innerHTML = trackHtml;
        mainEl.appendChild(botBar);
      }
      applyPalette();
    }

    const homeSec = document.querySelector('main > section.section');
    if (homeSec && !homeSec.dataset.shinianIsolated) {
      homeSec.dataset.shinianIsolated = '1';
      homeSec.innerHTML = `
        <div class="shinian-home-portal">
          <div>
            <span class="eyebrow">02 // GIFTS GALLERY</span>
            <h2 style="margin:4px 0 2px;font-size:17px;">回馈礼已独立至专属板块</h2>
            <p class="muted" style="font-size:12.5px;">Steam 式左单列 + 右详情栏，点击快速筛选并查看领取进度。</p>
          </div>
          <button type="button" class="button primary" data-route="gifts">前往回馈礼板块 →</button>
        </div>
      `;
    }
  }

  function enhanceGiftsSteam() {
    const grid = document.querySelector('.gift-grid.gifts-page');
    if (!grid || grid.dataset.steamEnhanced) return;
    grid.dataset.steamEnhanced = '1';
    grid.classList.add('steam-mode');

    const wrap = document.createElement('div');
    wrap.className = 'shinian-steam-wrap';
    const detail = document.createElement('aside');
    detail.className = 'shinian-steam-detail';
    grid.parentNode.insertBefore(wrap, grid);
    wrap.appendChild(grid);
    wrap.appendChild(detail);

    const cards = Array.from(grid.querySelectorAll('.gift-card'));
    function selectCard(card) {
      if (!card) return;
      cards.forEach(c => c.classList.toggle('steam-selected', c === card));
      const imgSrc = card.querySelector('.gift-image img')?.getAttribute('src') || '';
      const reqText = card.querySelector('.requirement')?.textContent?.trim() || '';
      const title = card.querySelector('.gift-name h3')?.textContent?.trim() || '';
      const statusEl = card.querySelector('.status');
      const statusHtml = statusEl ? statusEl.outerHTML : '';
      const desc = card.querySelector('.gift-body > p')?.textContent?.trim() || '点击下方按钮查看完整规则并领取。';
      const limit = card.querySelector('.gift-bottom span')?.textContent?.trim() || '';
      const giftId = card.querySelector('[data-act="gift"]')?.dataset.id || '';

      detail.innerHTML = `
        <img class="steam-detail-img" src="${imgSrc}" alt="${title}">
        <div class="steam-detail-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            ${statusHtml}
            <span class="beta">${reqText}</span>
          </div>
          <h3 style="margin:0;font-size:18px;font-weight:850;">${title}</h3>
          <div style="font-size:12px;color:var(--muted);">${limit}</div>
          <div class="steam-detail-desc">${desc}</div>
          <button type="button" class="button primary full" data-act="gift" data-id="${giftId}">打开领取与详情 →</button>
        </div>
      `;
    }

    cards.forEach((card) => {
      card.addEventListener('click', (e) => {
        if (window.getComputedStyle(detail).display !== 'none') {
          if (!e.target.closest('.text-button')) {
            e.preventDefault();
            e.stopPropagation();
            selectCard(card);
          }
        }
      }, true);
    });
    if (cards.length) selectCard(cards[0]);
  }

  function mountThemeFab() {
    if (document.getElementById('shinian-theme-fab')) return;
    const btn = document.createElement('button');
    btn.id = 'shinian-theme-fab';
    btn.type = 'button';
    const labels = { auto: '🕒 自动主题', light: '☀ 柔雾日', dark: '⚡ 石墨夜' };
    const sync = () => { btn.textContent = labels[currentMode] || labels.auto; };
    sync();
    btn.addEventListener('click', () => {
      const order = ['auto', 'light', 'dark'];
      currentMode = order[(order.indexOf(currentMode) + 1) % order.length];
      try { localStorage.setItem(MODE_KEY, currentMode); } catch {}
      sync();
      applyPalette();
    });
    document.body.appendChild(btn);
  }

  function runEnhancements() {
    enhanceLeftRail();
    scanArtwork();
    enhanceHome();
    enhanceGiftsSteam();
  }

  function extractFromUrl(url) {
    if (!url || url === lastExtractedUrl) return;
    const tmp = new Image();
    tmp.crossOrigin = 'anonymous';
    tmp.onload = () => {
      const cols = extractMultiColors(tmp);
      if (cols) {
        lastExtractedUrl = url;
        lastColors = cols;
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(cols)); } catch {}
        applyPalette();
      }
    };
    tmp.src = url;
  }

  /* 监听切换主播：无论当前在回馈礼还是我的页面，立即拉取新主播插图换色并自动回到首页 */
  document.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-act="select-anchor"]');
    if (!pick) return;
    const aid = pick.dataset.id;
    if (aid) {
      fetch('/api/session?anchor=' + encodeURIComponent(aid))
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          const banner = data?.anchor?.banner || '/assets/hero.svg';
          extractFromUrl(banner);
        })
        .catch(() => {});
    }
    setTimeout(() => {
      if (location.hash !== '#home') location.hash = 'home';
    }, 120);
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    applyPalette();
    mountThemeFab();
    runEnhancements();
    const obs = new MutationObserver(() => runEnhancements());
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();

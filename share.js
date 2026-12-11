// HHBL Sky Lane Weather — "Share today's verdict" image.
// © 2026 Thamarat Saikerdsri. Free to use and share with credit; do not claim as your own.
//
// Draws a 1080-wide card (verdict, score, conditions, rain countdown, best
// window) on a canvas from what the page has already rendered, so it always
// matches the screen and the chosen language. Phones get the native share
// sheet (LINE, Facebook, Messages…); everyone can save or copy the image.

const SHARE_URL = 'https://saikerdsri.github.io/hhbl-weather/';
const SH = {
  w: 1080, pad: 72,
  bg: '#0b0e13', text: '#ece7dc', soft: '#9aa3ae',
  gold: '#c9a962', goldBright: '#e8cd8f',
  band: {
    great: ['#123f28', '#23684a'], good: ['#2e3d14', '#52691f'], fair: ['#4a3510', '#7d5a17'],
    poor: ['#431d1d', '#6b2e2e'], closed: ['#1a2230', '#2d3d52'],
  },
  serif: "'Playfair Display', 'Noto Serif Thai', Georgia, serif",
  sans: "Inter, 'Noto Sans Thai', system-ui, sans-serif",
  emoji: "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif",
};

let shareBlob = null;
let shareUrlObj = null;

function shText(id) {
  const el = document.getElementById(id);
  return el ? el.textContent.trim() : '';
}

// Greedy line wrap. Thai has no spaces between words, so split with
// Intl.Segmenter where available (all current browsers), else per character.
function shWrap(ctx, text, maxW, maxLines) {
  let parts;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    parts = [...new Intl.Segmenter(LANG === 'th' ? 'th' : 'en', { granularity: 'word' }).segment(text)].map((s) => s.segment);
  } else {
    parts = LANG === 'th' ? [...text] : text.split(/(\s+)/);
  }
  const lines = [];
  let line = '';
  for (const p of parts) {
    const test = line + p;
    if (ctx.measureText(test).width > maxW && line.trim()) {
      lines.push(line.trim());
      line = p.trimStart();
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trim());
  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

function shRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shLoadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function buildShareImage() {
  await Promise.all([
    document.fonts.load(`700 60px ${SH.serif}`, 'Aaกข'),
    document.fonts.load(`600 60px ${SH.serif}`, 'Aaกข'),
    document.fonts.load(`400 30px ${SH.sans}`, 'Aaกข'),
    document.fonts.load(`700 30px ${SH.sans}`, 'Aaกข'),
    document.fonts.load(`800 30px ${SH.sans}`, '0123'),
  ].map((p) => p.catch(() => null)));
  const logo = await shLoadImg('icons/icon-192.png?v=3');

  const { w, pad } = SH;
  const inner = w - pad * 2;
  const c = document.createElement('canvas');
  c.width = w; c.height = 2000; // cropped to the content at the end
  const ctx = c.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  // Background + soft gold glow (matches the Lux theme)
  ctx.fillStyle = SH.bg;
  ctx.fillRect(0, 0, w, c.height);
  const glow = ctx.createRadialGradient(w * 0.85, 120, 0, w * 0.85, 120, 700);
  glow.addColorStop(0, 'rgba(201,169,98,0.18)');
  glow.addColorStop(1, 'rgba(201,169,98,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, 900);

  // ---- Header ----
  let y = pad;
  if (logo) {
    ctx.save();
    shRoundRect(ctx, pad, y, 96, 96, 22);
    ctx.clip();
    ctx.drawImage(logo, pad, y, 96, 96);
    ctx.restore();
  }
  ctx.fillStyle = SH.goldBright;
  ctx.font = `700 54px ${SH.serif}`;
  ctx.fillText('HHBL Sky Lane', pad + 124, y + 52);
  ctx.fillStyle = SH.soft;
  ctx.font = `400 26px ${SH.sans}`;
  ctx.fillText(t('share.place'), pad + 124, y + 90);
  y += 96 + 44;

  const now = new Date();
  const when = now.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }) +
    ' · ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  ctx.fillStyle = SH.text;
  ctx.font = `600 30px ${SH.sans}`;
  ctx.fillText(when, pad, y);
  y += 36;

  // ---- Verdict panel ----
  const verdictEl = document.getElementById('verdict');
  const band = (verdictEl.className.match(/v-(\w+)/) || [])[1] || 'fair';
  const title = shText('verdict-title');
  const detail = shText('verdict-detail');
  // final score (the ring may still be counting up on screen)
  const score = document.getElementById('score-value').dataset.score || shText('score-value');

  const textW = inner - 64 * 2;
  ctx.font = `700 64px ${SH.serif}`;
  const titleLines = shWrap(ctx, title, textW, 2);
  ctx.font = `400 32px ${SH.sans}`;
  const detailLines = shWrap(ctx, detail, textW, 3);
  const panelH = 64 + 150 + 72 + titleLines.length * 76 + 12 + detailLines.length * 46 + 56;
  const px = pad, py = y;

  const grad = ctx.createLinearGradient(px, py, px + inner, py + panelH);
  const [c0, c1] = SH.band[band] || SH.band.fair;
  grad.addColorStop(0, c0);
  grad.addColorStop(1, c1);
  shRoundRect(ctx, px, py, inner, panelH, 36);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,205,143,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Emoji
  ctx.font = `120px ${SH.emoji}`;
  ctx.fillStyle = '#fff';
  ctx.fillText(shText('verdict-emoji'), px + 56, py + 64 + 118);

  // Score ring
  const rx = px + inner - 64 - 86, ry = py + 64 + 78;
  ctx.beginPath();
  ctx.arc(rx, ry, 78, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = SH.goldBright;
  ctx.stroke();
  ctx.fillStyle = SH.goldBright;
  ctx.font = `800 64px ${SH.sans}`;
  ctx.textAlign = 'center';
  ctx.fillText(score, rx, ry + 22);
  ctx.font = `600 20px ${SH.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(t('share.scoreLabel'), rx, ry + 78 + 36);
  ctx.textAlign = 'left';

  let ty = py + 64 + 150 + 72 + 56;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 64px ${SH.serif}`;
  for (const l of titleLines) { ctx.fillText(l, px + 64, ty); ty += 76; }
  ty += 12 - 76 + 46;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `400 32px ${SH.sans}`;
  for (const l of detailLines) { ctx.fillText(l, px + 64, ty); ty += 46; }
  y = py + panelH + 48;

  // ---- Conditions grid (2 columns) ----
  const pmDot = getComputedStyle(document.getElementById('air-dot')).getPropertyValue('--band').trim();
  const tiles = [
    { icon: '🌡️', value: shText('current-temp'), name: shText('current-feels') },
    { icon: '💨', value: shText('stat-wind'), name: t('share.wind') },
    { icon: shText('surface-icon') || '🛣️', value: shText('stat-surface'), name: t('share.surface') },
    document.getElementById('stat-air').classList.contains('hidden')
      ? { icon: '☀️', value: shText('stat-uv'), name: t('share.uv') }
      : { dot: pmDot || '#888', value: shText('stat-pm25'), name: shText('stat-pm25-band') },
    { icon: '🌅', value: shText('stat-sunrise'), name: shText('sunrise-name') },
    { icon: '🌇', value: shText('stat-sunset'), name: shText('sunset-name') },
  ];
  const colW = (inner - 24) / 2, rowH = 112;
  tiles.forEach((tile, i) => {
    const tx = pad + (i % 2) * (colW + 24);
    const tyy = y + Math.floor(i / 2) * (rowH + 18);
    shRoundRect(ctx, tx, tyy, colW, rowH, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,169,98,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (tile.dot) {
      ctx.beginPath();
      ctx.arc(tx + 50, tyy + rowH / 2, 15, 0, Math.PI * 2);
      ctx.fillStyle = tile.dot;
      ctx.fill();
    } else {
      ctx.font = `44px ${SH.emoji}`;
      ctx.fillStyle = '#fff';
      ctx.fillText(tile.icon, tx + 26, tyy + rowH / 2 + 16);
    }
    ctx.fillStyle = SH.goldBright;
    ctx.font = `700 34px ${SH.sans}`;
    ctx.fillText(shWrap(ctx, tile.value, colW - 116, 1)[0] || '–', tx + 96, tyy + 50);
    ctx.fillStyle = SH.soft;
    ctx.font = `400 23px ${SH.sans}`;
    ctx.fillText(shWrap(ctx, tile.name, colW - 116, 1)[0] || '', tx + 96, tyy + 86);
  });
  y += 3 * (rowH + 18) + 14;

  // ---- Full-width lines: rain countdown, best ride window ----
  const lines = [];
  const rainBox = document.getElementById('rain-eta');
  if (rainBox && !rainBox.classList.contains('hidden')) {
    lines.push({ icon: document.getElementById('rain-eta-icon').dataset.emoji || '🌧️', text: shText('rain-eta-title') });
  }
  const win = document.querySelector('#ride-windows .window-row');
  if (win) {
    const q = (s) => (win.querySelector(s)?.textContent || '').trim();
    lines.push({ icon: '🚴', text: t('share.window', { day: q('.w-day'), time: q('.w-time'), band: q('.window-badge') }) });
  }
  for (const l of lines) {
    ctx.font = `40px ${SH.emoji}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(l.icon, pad + 4, y + 40);
    ctx.fillStyle = SH.text;
    ctx.font = `600 32px ${SH.sans}`;
    ctx.fillText(shWrap(ctx, l.text, inner - 80, 1)[0] || '', pad + 72, y + 38);
    y += 64;
  }

  // ---- Footer ----
  y += 20;
  const rule = ctx.createLinearGradient(pad, 0, pad + inner, 0);
  rule.addColorStop(0, SH.gold);
  rule.addColorStop(1, 'rgba(201,169,98,0)');
  ctx.fillStyle = rule;
  ctx.fillRect(pad, y, inner, 2);
  y += 52;
  ctx.fillStyle = SH.goldBright;
  ctx.font = `600 30px ${SH.sans}`;
  ctx.fillText(SHARE_URL.replace('https://', '').replace(/\/$/, ''), pad, y);
  ctx.fillStyle = SH.soft;
  ctx.font = `400 22px ${SH.sans}`;
  ctx.textAlign = 'right';
  ctx.fillText(t('share.live'), pad + inner, y);
  ctx.textAlign = 'left';
  y += pad - 10;

  // Crop to content
  const out = document.createElement('canvas');
  out.width = w; out.height = Math.ceil(y);
  out.getContext('2d').drawImage(c, 0, 0);
  return new Promise((resolve) => out.toBlob(resolve, 'image/png'));
}

// ---- Modal ----
const shareModal = document.getElementById('share-modal');
const shareGo = document.getElementById('share-go');
const shareSave = document.getElementById('share-save');
const shareCopy = document.getElementById('share-copy');
const shareStatus = document.getElementById('share-status');

function shareFile() {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  return new File([shareBlob], `hhbl-sky-lane-${day}.png`, { type: 'image/png' });
}
function shareMessage() {
  return t('share.text', { title: shText('verdict-title'), score: document.getElementById('score-value').dataset.score || shText('score-value'), url: SHARE_URL });
}

async function openShare() {
  shareModal.classList.remove('hidden');
  shareStatus.textContent = t('share.making');
  shareGo.disabled = true;
  shareCopy.disabled = true;
  shareSave.classList.add('disabled');
  try {
    shareBlob = await buildShareImage();
    if (shareUrlObj) URL.revokeObjectURL(shareUrlObj);
    shareUrlObj = URL.createObjectURL(shareBlob);
    document.getElementById('share-preview').src = shareUrlObj;
    shareSave.href = shareUrlObj;
    shareSave.download = shareFile().name;
    shareSave.classList.remove('disabled');
    // Native share sheet only where it can take an image file (mostly phones)
    const canFiles = !!(navigator.canShare && navigator.canShare({ files: [shareFile()] }));
    shareGo.classList.toggle('hidden', !canFiles);
    shareGo.disabled = false;
    shareCopy.classList.toggle('hidden', !(navigator.clipboard && window.ClipboardItem));
    shareCopy.disabled = false;
    shareStatus.textContent = '';
  } catch (e) {
    console.error('Share image failed:', e);
    shareStatus.textContent = t('share.failed');
  }
}

document.getElementById('share-btn').addEventListener('click', openShare);
shareGo.addEventListener('click', async () => {
  if (!shareBlob) return;
  try {
    await navigator.share({ files: [shareFile()], text: shareMessage() });
  } catch (e) {
    if (e.name === 'AbortError') return; // user closed the sheet
    // Some apps refuse text + file together — retry with the image alone
    try { await navigator.share({ files: [shareFile()] }); } catch (e2) {
      if (e2.name !== 'AbortError') shareStatus.textContent = t('share.failed');
    }
  }
});
shareCopy.addEventListener('click', async () => {
  if (!shareBlob) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': shareBlob })]);
    shareStatus.textContent = t('share.copied');
  } catch (e) {
    shareStatus.textContent = t('share.copyFailed');
  }
});
function closeShare() { shareModal.classList.add('hidden'); }
document.getElementById('share-close').addEventListener('click', closeShare);
shareModal.addEventListener('click', (e) => { if (e.target === shareModal) closeShare(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeShare(); });
// Language switched while open: redraw in the new language
document.addEventListener('langchange', () => { if (!shareModal.classList.contains('hidden')) openShare(); });

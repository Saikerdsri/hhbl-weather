// Live map for HHBL Sky Lane: lane geometry, animated rain radar (RainViewer),
// and a wind-flow particle layer driven by Open-Meteo wind data.

const MAP_CENTER = [13.687, 100.751];
const RAINVIEWER_META = 'https://api.rainviewer.com/public/weather-maps.json';
const RADAR_OPACITY = 0.65;
const RADAR_FRAME_MS = 700;      // time per frame
const RADAR_LAST_FRAME_MS = 1800; // hold on the newest frame a bit longer

let map = null;
let radarFrames = [];   // { time, layer, isForecast }
let radarIdx = 0;
let radarPlaying = true;
let radarTimer = null;
let laneLayers = [];    // { cat, base, layer } for every drawn lane polyline
let laneRing = null;    // main loop as an ordered counter-clockwise ring of [lat, lon]
let laneWindGroup = null;
let laneMode = localStorage.getItem('hhbl-lane-mode') === 'routes' ? 'routes' : 'wind';

// ---------- Map + lane ----------

function laneStyle(cat) {
  switch (cat) {
    case 'blue':   return { color: '#0e7dd1', weight: 4, opacity: 0.95 };
    case 'purple': return { color: '#8e44ad', weight: 3.5, opacity: 0.9 };
    case 'kids':   return { color: '#1fa855', weight: 3, opacity: 0.9 };
    case 'bridge': return { color: '#e8720c', weight: 4, opacity: 0.95 };
    default:       return { color: '#7b8a99', weight: 2, opacity: 0.6, dashArray: '4 4' };
  }
}

function isDarkTheme() {
  return window.APP_THEME === 'lux' || window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// Phones and tablets: one finger scrolls the page, two fingers move/zoom the map,
// so swiping past the map doesn't drag the track out of view. With dragging off,
// Leaflet's CSS gives the map touch-action: pan-x pan-y (the browser scrolls),
// and its pinch handler still pans and zooms with two fingers.
const MAP_TOUCH_FIRST = matchMedia('(pointer: coarse)').matches;
const MAP_HOME_ZOOM = 12;

function initMap() {
  if (map) return;
  const dark = isDarkTheme();
  map = L.map('map', {
    center: MAP_CENTER, zoom: MAP_HOME_ZOOM, scrollWheelZoom: false, maxZoom: 18,
    dragging: !MAP_TOUCH_FIRST,
  });
  addRecenterControl();
  if (MAP_TOUCH_FIRST) initTwoFingerHint();

  // Keyless basemap: OpenStreetMap in its own pane, darkened via CSS filter so
  // the radar overlay keeps its true colors. Full zoom detail, no API key.
  map.createPane('basemap');
  const basePane = map.getPane('basemap');
  basePane.style.zIndex = 150; // below tilePane (200) where the radar lives
  if (dark) basePane.classList.add('basemap-dark');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · radar <a href="https://www.rainviewer.com/">RainViewer</a>',
    maxZoom: 19,
    pane: 'basemap',
  }).addTo(map);

  // Lane geometry (generated from OSM into lane-data.js)
  if (typeof LANE_DATA !== 'undefined') {
    const order = ['misc', 'other_named', 'kids', 'bridge', 'purple', 'blue'];
    for (const cat of order) {
      for (const coords of (LANE_DATA[cat] || [])) {
        const style = laneStyle(cat);
        laneLayers.push({ cat, base: style, layer: L.polyline(coords, style).addTo(map) });
      }
    }
    laneRing = buildLaneRing(LANE_DATA.blue || []);
    initLaneWindControls();
  }

  L.marker(MAP_CENTER, { opacity: 0 }).addTo(map)
    .bindTooltip('HHBL Sky Lane', { permanent: false });

  initRadar();
  initWindCanvas();
}

// "Back to the track" button under the zoom buttons
function addRecenterControl() {
  const Recenter = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const bar = L.DomUtil.create('div', 'leaflet-bar map-recenter');
      const a = L.DomUtil.create('a', '', bar);
      a.href = '#';
      a.setAttribute('role', 'button');
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.2" class="dot"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12H6M18 12h3.5"/></svg>';
      const label = () => { a.title = t('map.recenter'); a.setAttribute('aria-label', t('map.recenter')); };
      label();
      document.addEventListener('langchange', label);
      L.DomEvent.disableClickPropagation(bar);
      L.DomEvent.on(a, 'click', (e) => {
        L.DomEvent.preventDefault(e);
        map.flyTo(MAP_CENTER, MAP_HOME_ZOOM, { duration: 0.8 });
      });
      return bar;
    },
  });
  new Recenter().addTo(map);
}

// One-finger sideways swipe on the map (trying to pan) -> brief "use two fingers" hint.
// Vertical swipes are page scrolling, so they stay quiet.
function initTwoFingerHint() {
  const el = document.getElementById('map');
  const hint = document.getElementById('map-hint');
  if (!hint) return;
  let start = null, hideTimer = 0, lastShown = 0;
  el.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    if (e.touches.length > 1) hint.classList.remove('show');
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
    if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    start = null;
    const now = Date.now();
    if (now - lastShown < 4000) return;
    lastShown = now;
    hint.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => hint.classList.remove('show'), 1800);
  }, { passive: true });
  el.addEventListener('touchend', () => { start = null; }, { passive: true });
}

// ---------- Rain radar animation (RainViewer free API) ----------

let radarControlsBound = false;
let radarUnavailable = false;

async function initRadar() {
  const label = document.getElementById('radar-time');
  if (!radarFrames.length) label.textContent = t('radar.loading');
  try {
    const res = await fetch(RAINVIEWER_META);
    const meta = await res.json();
    const host = meta.host;
    const past = (meta.radar?.past || []).slice(-7); // last ~70 minutes
    const nowcast = meta.radar?.nowcast || [];       // next ~30 minutes

    const entries = [
      ...past.map(f => ({ ...f, isForecast: false })),
      ...nowcast.map(f => ({ ...f, isForecast: true })),
    ];
    if (!entries.length) throw new Error('no radar frames');

    radarFrames = entries.map(f => ({
      time: f.time,
      isForecast: f.isForecast,
      layer: L.tileLayer(`${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        opacity: 0,
        zIndex: 400,
        maxZoom: 19,
        // RainViewer's free tiles stop at z7 (beyond that they return a
        // "Zoom Level Not Supported" watermark) — upscale z7 tiles instead.
        maxNativeZoom: 7,
      }).addTo(map),
    }));

    radarUnavailable = false;
    const slider = document.getElementById('radar-slider');
    slider.max = radarFrames.length - 1;
    // Bind once: this function re-runs every 5 minutes, and a second click
    // handler would make play/pause toggle twice (i.e. do nothing).
    if (!radarControlsBound) {
      radarControlsBound = true;
      slider.addEventListener('input', () => {
        setRadarPlaying(false);
        showRadarFrame(parseInt(slider.value, 10));
      });
      document.getElementById('radar-play').addEventListener('click', () => setRadarPlaying(!radarPlaying));
    }

    // Start on the newest observed frame, then animate
    radarIdx = Math.max(0, past.length - 1);
    showRadarFrame(radarIdx);
    scheduleRadarTick();

    // Refresh radar frames every 5 minutes
    setTimeout(() => { destroyRadar(); initRadar(); }, 5 * 60 * 1000);
  } catch (e) {
    console.error('Radar init failed:', e);
    radarUnavailable = true;
    label.textContent = t('radar.unavailable');
  }
}

function destroyRadar() {
  clearTimeout(radarTimer);
  for (const f of radarFrames) map.removeLayer(f.layer);
  radarFrames = [];
}

function showRadarFrame(idx) {
  if (!radarFrames.length) return;
  radarIdx = ((idx % radarFrames.length) + radarFrames.length) % radarFrames.length;
  radarFrames.forEach((f, i) => f.layer.setOpacity(i === radarIdx ? RADAR_OPACITY : 0));

  const f = radarFrames[radarIdx];
  const time = new Date(f.time * 1000).toLocaleTimeString('en-GB', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
  });
  document.getElementById('radar-time').textContent = f.isForecast ? t('radar.forecast', { time }) : time;
  document.getElementById('radar-slider').value = radarIdx;
}

function scheduleRadarTick() {
  clearTimeout(radarTimer);
  if (!radarPlaying || !radarFrames.length) return;
  const holdLast = radarIdx === radarFrames.length - 1;
  radarTimer = setTimeout(() => {
    showRadarFrame(radarIdx + 1);
    scheduleRadarTick();
  }, holdLast ? RADAR_LAST_FRAME_MS : RADAR_FRAME_MS);
}

function setRadarPlaying(playing) {
  radarPlaying = playing;
  document.getElementById('radar-play').textContent = playing ? '⏸' : '▶';
  scheduleRadarTick();
}

// ---------- Wind flow animation ----------

const wind = { speed: 0, dir: 0, gusts: 0 }; // dir = meteorological (blowing FROM), degrees
let particles = [];
const PARTICLE_COUNT = 110;

function initWindCanvas() {
  const canvas = document.getElementById('wind-canvas');
  const mapDiv = document.getElementById('map');
  const ctx = canvas.getContext('2d');

  function resize() {
    canvas.style.width = mapDiv.clientWidth + 'px';
    canvas.style.height = mapDiv.clientHeight + 'px';
    canvas.width = mapDiv.clientWidth * devicePixelRatio;
    canvas.height = mapDiv.clientHeight * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    spawnParticles(mapDiv.clientWidth, mapDiv.clientHeight);
  }
  new ResizeObserver(resize).observe(mapDiv);
  resize();

  const lux = window.APP_THEME === 'lux';
  const dark = isDarkTheme();
  const trailColor = lux ? 'rgba(232, 205, 143, 0.7)'
    : dark ? 'rgba(180, 220, 255, 0.65)' : 'rgba(10, 70, 130, 0.55)';
  const haloColor = dark ? 'rgba(0, 20, 40, 0.5)' : 'rgba(255, 255, 255, 0.7)';

  // Only animate while the map is on screen (saves battery while reading the rest)
  let onScreen = true, running = false;
  new IntersectionObserver((entries) => {
    onScreen = entries[0].isIntersecting;
    if (onScreen && !running) { running = true; requestAnimationFrame(step); }
  }).observe(mapDiv);

  function step() {
    if (!onScreen) { running = false; return; }
    const w = mapDiv.clientWidth, h = mapDiv.clientHeight;
    ctx.clearRect(0, 0, w, h);

    if (wind.speed > 0.5) {
      // Movement bearing = direction the wind blows TOWARD
      const bearing = (wind.dir + 180) * Math.PI / 180;
      const vx = Math.sin(bearing);
      const vy = -Math.cos(bearing);
      const px = 0.35 + wind.speed * 0.06; // px per frame

      for (const p of particles) {
        p.hist.push([p.x, p.y]);
        if (p.hist.length > 7) p.hist.shift();
        p.x += vx * px * p.mult;
        p.y += vy * px * p.mult;
        p.life -= 1;

        if (p.life <= 0 || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
          respawn(p, w, h);
        }

        if (p.hist.length > 1) {
          const alpha = Math.min(1, p.life / 30);
          ctx.lineCap = 'round';
          // halo pass for contrast on any basemap
          ctx.strokeStyle = haloColor;
          ctx.lineWidth = 2.6;
          ctx.globalAlpha = alpha * 0.8;
          drawTrail(ctx, p);
          // main pass
          ctx.strokeStyle = trailColor;
          ctx.lineWidth = 1.3;
          ctx.globalAlpha = alpha;
          drawTrail(ctx, p);
          ctx.globalAlpha = 1;
        }
      }
    }
    requestAnimationFrame(step);
  }
  running = true;
  requestAnimationFrame(step);
}

function drawTrail(ctx, p) {
  ctx.beginPath();
  ctx.moveTo(p.hist[0][0], p.hist[0][1]);
  for (let i = 1; i < p.hist.length; i++) ctx.lineTo(p.hist[i][0], p.hist[i][1]);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

function spawnParticles(w, h) {
  particles = Array.from({ length: PARTICLE_COUNT }, () => {
    const p = {};
    respawn(p, w, h);
    p.life = Math.random() * 90; // desync
    return p;
  });
}

function respawn(p, w, h) {
  p.x = Math.random() * w;
  p.y = Math.random() * h;
  p.mult = 0.7 + Math.random() * 0.6;
  p.life = 60 + Math.random() * 60;
  p.hist = [];
}

// ---------- Headwind / tailwind along the loop ----------
// Sky Lane is one-way and ridden counter-clockwise. The main (blue) loop is
// chained into one ordered ring, cut into ~100 m pieces, and each piece is
// coloured by the wind component along the rider's heading.

const LW_TAIL = [46, 196, 166];   // #2ec4a6  (CVD-checked against the head pole)
const LW_MID  = [100, 108, 120];  // #646c78  neutral: crosswind / calm
const LW_HEAD = [255, 122, 69];   // #ff7a45
const LW_FULL_KMH = 15;           // along-track wind at which the colour saturates
const LW_STEP_M = 100;
const LW_THRESHOLD = 3;           // km/h along-track before we call it head/tail

function ptKey(p) { return p[0].toFixed(5) + ',' + p[1].toFixed(5); }

function distM(a, b) {
  const toR = Math.PI / 180;
  const x = (b[1] - a[1]) * toR * Math.cos((a[0] + b[0]) / 2 * toR);
  const y = (b[0] - a[0]) * toR;
  return Math.hypot(x, y) * 6371000;
}

function bearingDeg(a, b) {
  const x = (b[1] - a[1]) * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180);
  const y = b[0] - a[0];
  return (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
}

function pathLen(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += distM(pts[i - 1], pts[i]);
  return s;
}

// OSM splits the loop into many ways (plus a few spurs around the start area).
// Take the longest way — certainly on the loop — and close it with the shortest
// path between its ends (Dijkstra over way endpoints), which skips the spurs.
function buildLaneRing(ways) {
  if (!ways.length) return null;
  let startIdx = 0;
  ways.forEach((w, i) => { if (pathLen(w) > pathLen(ways[startIdx])) startIdx = i; });
  const first = ways[startIdx];
  const src = ptKey(first[first.length - 1]);
  const dst = ptKey(first[0]);

  const edges = {};
  ways.forEach((w, i) => {
    if (i === startIdx) return;
    const a = ptKey(w[0]), b = ptKey(w[w.length - 1]), len = pathLen(w);
    (edges[a] = edges[a] || []).push({ to: b, way: i, rev: false, len });
    (edges[b] = edges[b] || []).push({ to: a, way: i, rev: true, len });
  });
  const dist = { [src]: 0 }, prev = {}, done = new Set();
  for (;;) {
    let u = null;
    for (const k in dist) if (!done.has(k) && (u === null || dist[k] < dist[u])) u = k;
    if (u === null || u === dst) break;
    done.add(u);
    for (const e of edges[u] || []) {
      const nd = dist[u] + e.len;
      if (dist[e.to] === undefined || nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = { from: u, e }; }
    }
  }
  if (dist[dst] === undefined) return null;

  const path = [];
  for (let k = dst; k !== src; k = prev[k].from) path.unshift(prev[k].e);
  let ring = first.slice();
  for (const e of path) {
    const pts = e.rev ? ways[e.way].slice().reverse() : ways[e.way];
    ring = ring.concat(pts.slice(1));
  }
  ring.pop(); // the last point repeats the first

  // Shoelace with x = lon, y = lat: positive area = counter-clockwise
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    area += a[1] * b[0] - b[1] * a[0];
  }
  if (area < 0) ring.reverse();

  return { pieces: splitRing(ring, LW_STEP_M) };
}

// Cut the closed ring into ~step-metre pieces that keep the real geometry.
function splitRing(ring, step) {
  const pieces = [];
  let cur = [ring[0]], acc = 0;
  for (let i = 0; i < ring.length; i++) {
    let a = ring[i];
    const b = ring[(i + 1) % ring.length];
    let seg = distM(a, b);
    while (seg > 0 && acc + seg >= step) {
      const t = (step - acc) / seg;
      const c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      cur.push(c);
      pieces.push(cur);
      cur = [c];
      a = c;
      seg = distM(a, b);
      acc = 0;
    }
    cur.push(b);
    acc += seg;
  }
  if (cur.length > 1) pieces.push(cur);
  return pieces.map((pts) => ({
    pts,
    len: pathLen(pts),
    heading: bearingDeg(pts[0], pts[pts.length - 1]),
    mid: pts[Math.floor(pts.length / 2)],
  }));
}

function mixRgb(a, b, t) {
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}

function laneWindColor(head) {
  const t = Math.max(-1, Math.min(1, head / LW_FULL_KMH));
  return t >= 0 ? mixRgb(LW_MID, LW_HEAD, t) : mixRgb(LW_MID, LW_TAIL, -t);
}

const SIDE_WORDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function sideKey(deg) { return SIDE_WORDS[Math.round(((deg % 360) + 360) % 360 / 45) % 8]; }
function sideWord(deg) { return t(`side.${sideKey(deg)}`); }

function pieceWind(p) {
  const rel = (wind.dir - p.heading) * Math.PI / 180; // wind FROM the way you face = headwind
  return { head: wind.speed * Math.cos(rel), cross: Math.abs(wind.speed * Math.sin(rel)) };
}

function pieceTip(p, w) {
  const h = Math.round(Math.abs(w.head));
  let s = w.head > LW_THRESHOLD ? t('lw.head', { v: h })
    : w.head < -LW_THRESHOLD ? t('lw.tail', { v: h })
    : t('lw.cross');
  if (w.cross > 8 && Math.abs(w.head) > LW_THRESHOLD) s += t('lw.side', { v: Math.round(w.cross) });
  return `${s}<br><span class="lw-tip-sub">${t('lw.riding', { dir: sideWord(p.heading) })}</span>`;
}

function initLaneWindControls() {
  const panel = document.getElementById('lane-wind');
  if (!panel || !laneRing) return;
  panel.classList.remove('hidden');
  panel.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      laneMode = btn.dataset.mode;
      localStorage.setItem('hhbl-lane-mode', laneMode);
      renderLaneWind();
    });
  });
}

function renderLaneWind() {
  if (!map || !laneRing) return;
  if (laneWindGroup) { map.removeLayer(laneWindGroup); laneWindGroup = null; }
  const windMode = laneMode === 'wind';

  // In wind view the blue loop is replaced by the coloured one; other routes fade back.
  for (const l of laneLayers) {
    if (l.cat === 'blue') l.layer.setStyle(windMode ? { opacity: 0 } : l.base);
    else l.layer.setStyle(windMode ? { opacity: l.base.opacity * 0.3 } : l.base);
  }
  document.querySelectorAll('#lane-wind [data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === laneMode);
    b.setAttribute('aria-pressed', b.dataset.mode === laneMode);
  });
  document.getElementById('lw-scale').classList.toggle('hidden', !windMode);
  document.getElementById('legend-blue').classList.toggle('hidden', windMode);
  const summary = document.getElementById('lw-summary');
  summary.innerHTML = laneWindSummary();
  if (!windMode) return;

  const group = L.layerGroup();
  const all = [laneRing.pieces[0].pts[0]];
  for (const p of laneRing.pieces) all.push(...p.pts.slice(1));
  L.polyline(all, { color: '#0b0e13', weight: 9, opacity: 0.85, interactive: false }).addTo(group);

  laneRing.pieces.forEach((p, i) => {
    const w = pieceWind(p);
    L.polyline(p.pts, { color: laneWindColor(w.head), weight: 5, opacity: 1, interactive: false }).addTo(group);
    // Wide invisible line = comfortable hover / tap target
    L.polyline(p.pts, { color: '#000', weight: 18, opacity: 0 })
      .bindTooltip(pieceTip(p, w), { sticky: true, className: 'lw-tip', direction: 'top', offset: [0, -8] })
      .addTo(group);
    // Riding-direction chevrons every ~1.5 km
    if (i % 15 === 7) {
      L.marker(p.mid, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'lw-chevron',
          iconSize: [16, 16],
          html: `<svg viewBox="0 0 16 16" style="transform:rotate(${p.heading}deg)"><path d="M3 11 L8 4 L13 11" /></svg>`,
        }),
      }).addTo(group);
    }
  });
  // Moving dashes in the riding direction: fast where the wind is at your back,
  // crawling into a headwind. Neighbouring pieces with the same speed are joined
  // so the dash pattern runs continuously. (Speeds: .lw-flow-* in style.css.)
  let run = null;
  const flush = () => {
    if (run && run.pts.length > 1) {
      L.polyline(run.pts, {
        color: '#fff4d6', weight: 2, opacity: 0.8, dashArray: '3 13', lineCap: 'round',
        interactive: false, className: `lw-flow lw-flow-${run.cls}`,
      }).addTo(group);
    }
  };
  for (const p of laneRing.pieces) {
    const cls = laneFlowClass(-pieceWind(p).head);
    if (run && run.cls === cls) run.pts.push(...p.pts.slice(1));
    else { flush(); run = { cls, pts: run ? [run.pts[run.pts.length - 1], ...p.pts.slice(1)] : p.pts.slice() }; }
  }
  flush();
  laneWindGroup = group.addTo(map);
}

// Along-track tailwind (km/h, negative = headwind) -> dash speed class 1 (slow) .. 5 (fast)
function laneFlowClass(tail) {
  if (wind.speed < LW_THRESHOLD) return 3;
  return tail >= 9 ? 5 : tail >= LW_THRESHOLD ? 4 : tail > -LW_THRESHOLD ? 3 : tail > -9 ? 2 : 1;
}

function laneWindSummary() {
  if (!laneRing) return '';
  const kmh = Math.round(wind.speed);
  if (wind.speed < 4) {
    return t('lw.calm', { v: kmh });
  }
  const pcs = laneRing.pieces.map((p) => ({ p, w: pieceWind(p) }));
  const cls = pcs.map(({ w }) => (w.head > LW_THRESHOLD ? 1 : w.head < -LW_THRESHOLD ? -1 : 0));
  const total = pcs.reduce((s, x) => s + x.p.len, 0);
  const headLen = pcs.reduce((s, x, i) => s + (cls[i] === 1 ? x.p.len : 0), 0);

  // Longest contiguous run of each class (the ring wraps around)
  const n = pcs.length;
  let start = cls.findIndex((c, i) => c !== cls[(i - 1 + n) % n]);
  if (start < 0) start = 0;
  const best = { 1: null, [-1]: null };
  for (let k = 0; k < n;) {
    const c = cls[(start + k) % n];
    let len = 0, headSum = 0, j = k;
    const idx = [];
    while (j < n && cls[(start + j) % n] === c) {
      const x = pcs[(start + j) % n];
      len += x.p.len; headSum += x.w.head * x.p.len; idx.push((start + j) % n); j++;
    }
    if (c !== 0 && (!best[c] || len > best[c].len)) best[c] = { len, avg: headSum / len, idx };
    k = j;
  }

  // Which side(s) of the loop a run covers, e.g. "on the west side heading south"
  // or "along the south and east sides" when it wraps a corner.
  const SIDES4 = ['north', 'east', 'south', 'west'];
  // Riding counter-clockwise, the outside of the loop is on your right — so a
  // stretch heading west is the north side, heading south the west side, etc.
  // (This names the slanted south-east leg "east" rather than splitting it.)
  const loopSide = (heading) => Math.round(((heading + 90) % 360) / 90) % 4;
  const describe = (run) => {
    const bySide = [0, 0, 0, 0];
    let hx = 0, hy = 0;
    for (const i of run.idx) {
      const p = pcs[i].p;
      bySide[loopSide(p.heading)] += p.len;
      hx += Math.sin(p.heading * Math.PI / 180) * p.len;
      hy += Math.cos(p.heading * Math.PI / 180) * p.len;
    }
    const sides = SIDES4.filter((_, s) => bySide[s] > run.len * 0.25).map((s) => t(`side.${s}`));
    const where = sides.length === 1
      ? t('lw.whereOne', { side: sides[0], heading: sideWord(Math.atan2(hx, hy) * 180 / Math.PI) })
      : t('lw.whereMany', { sides: sides.join(t('lw.and')) });
    return { km: (run.len / 1000).toFixed(1), where, v: Math.round(Math.abs(run.avg)) };
  };

  const parts = [t('lw.share', { pct: Math.round((headLen / total) * 100), v: kmh, dir: sideWord(wind.dir) })];
  if (best[1]) {
    parts.push(`<span class="lw-key lw-key-head"></span>${t('lw.toughest', describe(best[1]))}`);
  }
  if (best[-1]) {
    parts.push(`<span class="lw-key lw-key-tail"></span>${t('lw.easiest', describe(best[-1]))}`);
  }
  return parts.join(' ');
}

// For the headline: the loop side with the most tailwind and the most headwind,
// for a given wind (works before the map is drawn). Sides: north/east/south/west.
function laneWindSides(speed, dirFrom) {
  if (!laneRing && typeof LANE_DATA !== 'undefined') laneRing = buildLaneRing(LANE_DATA.blue || []);
  if (!laneRing || speed == null) return null;
  if (speed < 8) return { calm: true };
  const SIDES4 = ['north', 'east', 'south', 'west'];
  const sum = [0, 0, 0, 0], len = [0, 0, 0, 0];
  for (const p of laneRing.pieces) {
    const s = Math.round(((p.heading + 90) % 360) / 90) % 4; // same rule as laneWindSummary
    sum[s] += speed * Math.cos((dirFrom - p.heading) * Math.PI / 180) * p.len;
    len[s] += p.len;
  }
  const avg = sum.map((v, i) => (len[i] ? v / len[i] : 0));
  const tail = avg.indexOf(Math.min(...avg)), head = avg.indexOf(Math.max(...avg));
  return { tail: SIDES4[tail], head: SIDES4[head], strong: avg[head] >= 18 };
}

const COMPASS_PTS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
function compassName(deg) { return COMPASS_PTS[Math.round(deg / 22.5) % 16]; }

// Called from app.js after each forecast load
function updateMapWind(speed, dirFrom, gusts) {
  wind.speed = speed || 0;
  wind.dir = dirFrom || 0;
  wind.gusts = gusts || 0;
  // Compass arrow points where the wind blows TO
  document.getElementById('compass-arrow').setAttribute('transform', `rotate(${(dirFrom + 180) % 360} 30 30)`);
  document.getElementById('wind-speed-label').textContent = `${Math.round(speed)} ${t('u.kmh')}`;
  document.getElementById('wind-dir-label').textContent = `${compassName(dirFrom)} → ${compassName((dirFrom + 180) % 360)}`;
  renderLaneWind();
}

// Language switch: redraw the map's text (lane tooltips, summary, radar label)
document.addEventListener('langchange', () => {
  if (!map) return;
  updateMapWind(wind.speed, wind.dir, wind.gusts);
  if (radarUnavailable) document.getElementById('radar-time').textContent = t('radar.unavailable');
  else showRadarFrame(radarIdx);
});

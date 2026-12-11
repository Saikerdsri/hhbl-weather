// Motion for HHBL Sky Lane: a live sky behind the top of the page, and the
// verdict entrance + ride-score ring that fills and counts up.
//
// The sky follows the real conditions at the track:
//   - colours and sun position from today's sunrise/sunset (night = stars + moon)
//   - clouds from current cloud cover, drifting with the real wind
//   - rain streaks when the radar (nowcast.js) or the forecast says it's raining
// It pauses while the page is hidden, and shows a still frame for riders whose
// phone asks for reduced motion.
//
// Reads app.js globals (lastLoad, sunEvents) and nowcast.js globals (ncRadar,
// ncRadarAt); everything degrades quietly if they're missing.

(function () {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ===================== Live sky =====================
  // Kept dark and moody so the gold text always reads.
  const PALETTE = {
    night:  [[5, 7, 13],   [10, 16, 32],  [18, 26, 44]],
    dawn:   [[10, 16, 32], [44, 36, 66],  [128, 82, 70]],
    day:    [[12, 26, 46], [24, 50, 76],  [52, 82, 104]],
    storm:  [[10, 12, 16], [24, 29, 36],  [40, 46, 54]],
    sunset: [[16, 12, 30], [62, 34, 58],  [150, 88, 46]],
  };
  const TWILIGHT_MS = 30 * 60000; // glow starts ~30 min before sunrise / lingers after sunset

  const canvas = document.getElementById('sky');
  const ctx = canvas && canvas.getContext('2d');
  let W = 0, H = 0, running = false, haveScene = false;

  const cur = { cols: PALETTE.night.map((c) => c.slice()), sunX: 0.5, sunY: 0.3, sunA: 0, cloud: 0, rain: 0, vx: 5, night: 1, warm: 0 };
  let tgt = JSON.parse(JSON.stringify(cur));

  // Work out the scene from the latest forecast + radar.
  function readConditions() {
    const load = typeof lastLoad !== 'undefined' ? lastLoad : null;
    if (!load || !load.data || !load.data.current) return null;
    const d = load.data, c = d.current, now = Date.now();

    // Sun: 0 = sunrise, 1 = sunset, -1 = night
    let sun = c.is_day ? 0.5 : -1;
    if (typeof sunEvents === 'function') {
      const ev = sunEvents(d);
      const rise = [...ev].reverse().find((e) => e.kind === 'rise' && e.at <= now + TWILIGHT_MS);
      const set = rise && ev.find((e) => e.kind === 'set' && e.at > rise.at);
      if (rise && set && now <= set.at + TWILIGHT_MS) sun = Math.max(0, Math.min(1, (now - rise.at) / (set.at - rise.at)));
      else sun = -1;
    }

    // Rain (mm/h-ish): fresh radar wins, otherwise the forecast's current rain
    let rain = 0;
    const radarFresh = typeof ncRadar !== 'undefined' && ncRadar && now - ncRadarAt < 40 * 60000;
    if (radarFresh && ncRadar.rainingNow) rain = ncRadar.heavyNow ? 7 : ncRadar.lightSpotNow ? 1 : 3;
    else if ((c.precipitation || 0) >= 0.1) rain = Math.min(8, c.precipitation * 4);

    let cloud = c.cloud_cover != null ? c.cloud_cover / 100 : 0.3;
    if (rain > 0) cloud = Math.max(cloud, 0.85);

    return { sun, cloud, rain, wind: c.wind_speed_10m || 0, dir: c.wind_direction_10m || 0 };
  }

  function setTarget(s) {
    const name = s.rain > 0.3 ? 'storm' : s.sun < 0 ? 'night' : s.sun < 0.12 ? 'dawn' : s.sun > 0.88 ? 'sunset' : 'day';
    const t = Math.max(0, Math.min(1, s.sun));
    // wind blows FROM dir, so clouds travel the other way; keep a gentle minimum drift
    let vx = -Math.sin(s.dir * Math.PI / 180) * (6 + s.wind * 1.6);
    if (Math.abs(vx) < 5) vx = vx < 0 ? -5 : 5;
    tgt = {
      cols: PALETTE[name],
      sunX: 0.08 + 0.84 * t,                      // rises on the left, sets on the right
      sunY: 0.21 - 0.14 * Math.sin(Math.PI * t),  // high at midday, low at dawn/dusk
      sunA: s.sun < 0 ? 0 : s.rain > 0.3 ? 0.15 : 1 - 0.6 * s.cloud,
      cloud: s.cloud, rain: s.rain, vx,
      night: s.sun < 0 ? 1 : 0,
      warm: name === 'sunset' || name === 'dawn' ? 1 : 0,
    };
  }

  // Soft cloud blobs, pre-drawn once onto small sprites
  function makeCloudSprite(seed) {
    const c = document.createElement('canvas'); c.width = 420; c.height = 180;
    const g = c.getContext('2d');
    let r = seed;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 9; i++) {
      const x = 70 + rnd() * 280, y = 80 + (rnd() - 0.5) * 50, rad = 40 + rnd() * 55;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,255,255,.55)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    return c;
  }
  const SPRITES = [1, 7, 13, 29, 41].map(makeCloudSprite);
  const clouds = Array.from({ length: 14 }, (_, i) => ({
    sprite: SPRITES[i % SPRITES.length], x: Math.random(), y: 0.05 + Math.random() * 0.55,
    s: 0.6 + Math.random() * 0.9, depth: 0.5 + Math.random() * 0.8, rank: i / 14,
  }));
  const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random() * 0.75, r: Math.random() * 1.1 + 0.3, p: Math.random() * 6.28, f: 0.6 + Math.random() * 1.6 }));
  let drops = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduceMotion && haveScene) draw(0);
  }

  const mix = (a, b, k) => a + (b - a) * k;
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  let last = 0, time = 0;
  function frame(now) {
    if (document.hidden) { running = false; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    const k = 1 - Math.pow(0.02, dt); // ~2 s blend when conditions change
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cur.cols[i][j] = mix(cur.cols[i][j], tgt.cols[i][j], k);
    for (const p of ['sunX', 'sunY', 'sunA', 'cloud', 'rain', 'vx', 'night', 'warm']) cur[p] = mix(cur[p], tgt[p], k);
    draw(dt);
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || reduceMotion || document.hidden) return;
    running = true; last = performance.now();
    requestAnimationFrame(frame);
  }

  function draw(dt) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(cur.cols[0])); g.addColorStop(0.55, rgb(cur.cols[1])); g.addColorStop(1, rgb(cur.cols[2]));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // stars (night, clear skies)
    const starA = cur.night * (1 - cur.cloud);
    if (starA > 0.02) for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(time * s.f + s.p);
      ctx.fillStyle = `rgba(255,244,214,${(starA * tw * 0.9).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.283); ctx.fill();
    }

    // sun glow
    const sx = cur.sunX * W, sy = cur.sunY * H;
    if (cur.sunA > 0.01) {
      const R = Math.max(W, H) * (0.55 + 0.25 * cur.warm);
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      const core = cur.warm > 0.5 ? [255, 176, 96] : [255, 226, 160];
      const boost = 1 + 0.5 * cur.warm;
      sg.addColorStop(0, rgb(core, Math.min(1, 0.55 * boost) * cur.sunA));
      sg.addColorStop(0.08, rgb(core, 0.32 * boost * cur.sunA));
      sg.addColorStop(0.35, rgb(core, 0.10 * boost * cur.sunA));
      sg.addColorStop(1, rgb(core, 0));
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
      const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, 18);
      disc.addColorStop(0, rgb([255, 246, 220], 0.6 * cur.sunA));
      disc.addColorStop(0.6, rgb([255, 236, 190], 0.42 * cur.sunA));
      disc.addColorStop(1, rgb([255, 236, 190], 0));
      ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(sx, sy, 18, 0, 6.283); ctx.fill();
    }
    // moon
    if (cur.night > 0.05) {
      const mx = W * 0.78, my = H * 0.16, a = cur.night * (1 - 0.7 * cur.cloud);
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 120);
      mg.addColorStop(0, `rgba(220,226,255,${0.22 * a})`); mg.addColorStop(1, 'rgba(220,226,255,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(236,238,250,${0.85 * a})`;
      ctx.beginPath(); ctx.arc(mx, my, 11, 0, 6.283); ctx.fill();
    }

    // clouds: how many show depends on cover; they drift with the wind
    const tint = cur.rain > 0.5 ? 0.55 : 1;
    for (const c of clouds) {
      const show = Math.max(0, Math.min(1, (cur.cloud * 1.15 - c.rank) * 4));
      c.x += (cur.vx * c.depth * dt) / Math.max(W, 1);
      const cw = c.sprite.width * c.s;
      if (c.x * W > W + 40) c.x = -(cw + 40) / W;
      if (c.x * W < -cw - 40) c.x = (W + 40) / W;
      if (show <= 0) continue;
      ctx.globalAlpha = show * (0.16 + 0.22 * cur.cloud) * tint;
      ctx.drawImage(c.sprite, c.x * W, c.y * H, cw, c.sprite.height * c.s);
    }
    ctx.globalAlpha = 1;
    if (cur.warm > 0.05 && cur.cloud > 0.05) { // warm light on clouds at dawn/dusk
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(255,170,90,${0.06 * cur.warm})`; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    // rain streaks, slanted by the wind
    const want = Math.round(Math.min(320, cur.rain * 45));
    while (drops.length < want) drops.push({ x: Math.random() * W, y: Math.random() * H, l: 12 + Math.random() * 14, v: 520 + Math.random() * 260 });
    if (drops.length > want) drops.length = want;
    if (drops.length) {
      const slant = cur.vx * 4;
      ctx.strokeStyle = 'rgba(200,215,235,.28)'; ctx.lineWidth = 1; ctx.beginPath();
      for (const d of drops) {
        d.y += d.v * dt; d.x += slant * dt;
        if (d.y > H) { d.y = -d.l; d.x = Math.random() * W; }
        if (d.x > W) d.x -= W; if (d.x < 0) d.x += W;
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + (slant / d.v) * d.l, d.y + d.l);
      }
      ctx.stroke();
    }
  }

  // Called after every render (app.js) and once a minute (sun moves, radar updates).
  function updateSky() {
    if (!ctx) return;
    const s = readConditions();
    if (!s) return;
    setTarget(s);
    if (!haveScene) { // first data: jump straight to the scene instead of fading in from night
      Object.assign(cur, JSON.parse(JSON.stringify(tgt)));
      haveScene = true;
      canvas.classList.add('on');
    }
    if (reduceMotion) { Object.assign(cur, JSON.parse(JSON.stringify(tgt))); draw(0); }
    else start();
  }

  if (ctx) {
    addEventListener('resize', resize);
    resize();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && haveScene) { updateSky(); start(); } });
    setInterval(updateSky, 60000);
  }
  window.updateSky = updateSky;

  // ===================== Verdict entrance + score ring =====================
  const RING_C = 2 * Math.PI * 38;
  let shown = null, target = null, countRaf = 0;

  // Called from renderVerdict with the new score.
  window.motionScore = function (score) {
    const valEl = document.getElementById('score-value');
    const ring = document.getElementById('score-ring');
    const fill = document.getElementById('ring-fill');
    valEl.dataset.score = score; // the share image reads the final score from here
    if (!fill) { valEl.textContent = score; return; }
    fill.style.strokeDasharray = RING_C.toFixed(1);
    const first = shown === null;
    if (first) {
      document.getElementById('verdict').classList.add('enter');
      fill.style.transition = 'none';
      fill.style.strokeDashoffset = RING_C.toFixed(1);
      void fill.offsetWidth;
      fill.style.transition = '';
      shown = 0;
    }
    if (score === target) return; // same score (e.g. language switch): leave the ring as it is
    target = score;
    cancelAnimationFrame(countRaf);
    ring.classList.remove('done');
    const from = shown;
    const go = () => {
      fill.style.strokeDashoffset = (RING_C * (1 - score / 100)).toFixed(1);
      if (reduceMotion) { valEl.textContent = score; shown = score; return; }
      const t0 = performance.now(), dur = 1150;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        valEl.textContent = Math.round(from + (score - from) * e);
        if (p < 1) countRaf = requestAnimationFrame(step);
        else { shown = score; void ring.offsetWidth; ring.classList.add('done'); }
      };
      countRaf = requestAnimationFrame(step);
    };
    valEl.textContent = from;
    if (first) setTimeout(go, 260); else go();
  };
})();

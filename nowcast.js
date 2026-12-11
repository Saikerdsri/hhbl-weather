// HHBL Sky Lane Weather — "Rain arriving in ~X min" countdown.
// © 2026 Thamarat Saikerdsri. Free to use and share with credit; do not claim as your own.
//
// Two sources, radar first:
//  1. Radar nowcast. RainViewer no longer publishes forecast frames, so we make
//     our own: compare the latest radar frame with the one ~30 min earlier,
//     find the shift that best lines the rain up (= how the storms are moving),
//     then project every rain pixel forward and see when the first cluster
//     reaches the track. Good to ~90 min; Bangkok storms also pop up in place,
//     which no extrapolation can see — hence source 2.
//  2. Open-Meteo 15-minute forecast (interpolated from hourly in Thailand), for
//     rain that radar can't see yet.

const NC_Z = 7;
const NC_TILE_X0 = 99, NC_TILE_Y0 = 58;          // 2×2 tile mosaic, top-left tile
const NC_TRACK = { x: 210, y: 256 + 26 };        // track pixel in the 512×512 mosaic
const NC_KM_PER_PX = 1.19;                       // z7 at 13.7°N
const NC_LOOK_PX = 84;                           // look ~100 km around the track
const NC_HIT_KM = 5;                             // within this = rain on the loop (~6×4 km)
const NC_NEAR_KM = 50;                           // "showers nearby" radius
const NC_MAX_ETA = 90;                           // minutes — beyond this extrapolation is guesswork
const NC_MAX_SHIFT = 25;                         // px per frame pair (~60 km/h over 30 min)
const NC_SAMPLE_CAP = 3000;                      // rain pixels used for motion matching

let ncRadar = null;        // last radar analysis (null = not loaded / unavailable)
let ncRadarAt = 0;         // when it was fetched (ms)
let ncRadarFailed = false;
let ncSummary = null;      // { state, at } for the headline in app.js (rain wording stays consistent)

function ncLoadTile(host, frame, tx, ty) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 10000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = `${host}${frame.path}/256/${NC_Z}/${tx}/${ty}/2/1_1.png`;
  });
}

// Radar frame → Uint8Array mask over the 512×512 mosaic: 0 none, 1 light, 2 heavy
async function ncLoadMask(host, frame) {
  const imgs = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) =>
    ncLoadTile(host, frame, NC_TILE_X0 + dx, NC_TILE_Y0 + dy).then((img) => ({ img, dx, dy }))));
  // The tile under the track is essential; edge tiles may be missing
  if (!imgs[2].img) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  for (const { img, dx, dy } of imgs) if (img) ctx.drawImage(img, dx * 256, dy * 256);
  const px = ctx.getImageData(0, 0, 512, 512).data;
  const mask = new Uint8Array(512 * 512);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    if (px[i + 3] <= 60) continue;
    const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    mask[j] = lum < 60 ? 2 : 1; // same light/heavy split as the surface model
  }
  return mask;
}

// Best (dx, dy) that maps rain in `older` onto rain in `newer`, or null
function ncMotion(older, newer) {
  const pts = [];
  for (let j = 0; j < older.length; j++) if (older[j]) pts.push(j);
  let nNew = 0;
  for (let j = 0; j < newer.length; j++) if (newer[j]) nNew++;
  if (pts.length < 20 || nNew < 20) return null;
  const stride = Math.max(1, Math.floor(pts.length / NC_SAMPLE_CAP));
  const sample = [];
  for (let k = 0; k < pts.length; k += stride) sample.push(pts[k]);

  let best = null;
  for (let dy = -NC_MAX_SHIFT; dy <= NC_MAX_SHIFT; dy++) {
    for (let dx = -NC_MAX_SHIFT; dx <= NC_MAX_SHIFT; dx++) {
      let hit = 0, inside = 0;
      for (const j of sample) {
        const x = (j & 511) + dx, y = (j >> 9) + dy;
        if (x < 0 || y < 0 || x > 511 || y > 511) continue;
        inside++;
        if (newer[(y << 9) | x]) hit++;
      }
      if (inside < 15) continue;
      // Tiny preference for slower motion breaks ties toward "not moving"
      const score = hit / inside - 0.0004 * Math.hypot(dx, dy);
      if (!best || score > best.score) best = { dx, dy, score };
    }
  }
  return best && best.score >= 0.25 ? best : null;
}

function ncCompass(dxKm, dyKmSouth) {
  const deg = (Math.atan2(dxKm, -dyKmSouth) * 180 / Math.PI + 360) % 360;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8];
}

// Analyse the latest frame (and its motion) relative to the track
function ncAnalyse(latest, motion, gapMin) {
  const r = NC_LOOK_PX;
  const v = motion ? { x: motion.dx * NC_KM_PER_PX / gapMin, y: motion.dy * NC_KM_PER_PX / gapMin } : null;
  const speed2 = v ? v.x * v.x + v.y * v.y : 0;
  const moving = speed2 >= (5 / 60) ** 2; // ≥ 5 km/h

  const atTrack = [];   // intensities within NC_HIT_KM
  const arrivals = [];  // { t, heavy, x, y }
  const near = [];      // { d, x, y, heavy }
  for (let y = NC_TRACK.y - r; y <= NC_TRACK.y + r; y++) {
    for (let x = NC_TRACK.x - r; x <= NC_TRACK.x + r; x++) {
      const m = latest[(y << 9) | x];
      if (!m) continue;
      const rx = (x - NC_TRACK.x) * NC_KM_PER_PX, ry = (y - NC_TRACK.y) * NC_KM_PER_PX;
      const d = Math.hypot(rx, ry);
      if (d <= NC_HIT_KM) { atTrack.push(m); continue; }
      if (d <= NC_NEAR_KM) near.push({ d, x: rx, y: ry, heavy: m === 2 });
      if (!moving) continue;
      const tStar = -(rx * v.x + ry * v.y) / speed2;          // minutes to closest approach
      if (tStar <= 0) continue;
      const cx = rx + v.x * tStar, cy = ry + v.y * tStar;
      const dMin = Math.hypot(cx, cy);
      if (dMin >= NC_HIT_KM) continue;
      const tIn = tStar - Math.sqrt(NC_HIT_KM ** 2 - dMin ** 2) / Math.sqrt(speed2);
      if (tIn <= NC_MAX_ETA) arrivals.push({ t: tIn, heavy: m === 2, x: rx, y: ry, d });
    }
  }

  const out = {
    rainingNow: atTrack.length >= 3,
    heavyNow: atTrack.filter((m) => m === 2).length >= 3,
    // A few light pixels = a small drizzle cell; rider calibration says those leave the track merely damp
    lightSpotNow: atTrack.length < 12 && !atTrack.some((m) => m === 2),
    speedKmh: v ? Math.round(Math.sqrt(speed2) * 60) : null,
    eta: null, near: null,
  };
  // Need a cluster, not a stray pixel: use the 3rd-earliest arrival
  if (arrivals.length >= 3) {
    arrivals.sort((a, b) => a.t - b.t);
    const lead = arrivals[2];
    const wave = arrivals.filter((a) => a.t <= lead.t + 15);
    out.eta = {
      min: lead.t,
      heavy: wave.filter((a) => a.heavy).length >= 3,
      distKm: Math.round(lead.d),
      from: ncCompass(lead.x, lead.y),
    };
  }
  if (near.length >= 3) {
    near.sort((a, b) => a.d - b.d);
    const n = near[2];
    // Moving away / sideways vs. drifting in place
    out.near = { distKm: Math.max(NC_HIT_KM, Math.round(n.d)), dir: ncCompass(n.x, n.y), heavy: near.slice(0, 30).some((p) => p.heavy) };
  }
  return out;
}

async function refreshNowcastRadar(isRetry = false) {
  try {
    const meta = await (await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' })).json();
    const frames = meta.radar?.past || [];
    if (!frames.length) throw new Error('no radar frames');
    const latest = frames[frames.length - 1];
    // Partner frame ~30 min earlier (20–40 min is fine)
    let older = null;
    for (const f of frames) {
      const gap = latest.time - f.time;
      if (gap >= 1200 && gap <= 2400 && (!older || Math.abs(gap - 1800) < Math.abs(latest.time - older.time - 1800))) older = f;
    }
    const [mNew, mOld] = await Promise.all([
      ncLoadMask(meta.host, latest),
      older ? ncLoadMask(meta.host, older) : Promise.resolve(null),
    ]);
    if (!mNew) throw new Error('radar tile unavailable');
    const gapMin = older ? (latest.time - older.time) / 60 : 30;
    const motion = mOld ? ncMotion(mOld, mNew) : null;
    ncRadar = { frameTime: latest.time * 1000, motion, ...ncAnalyse(mNew, motion, gapMin) };
    ncRadarFailed = false;
  } catch (e) {
    console.warn('Rain nowcast radar unavailable:', e);
    ncRadar = null;
    ncRadarFailed = true;
    // RainViewer occasionally refuses a burst of requests on page load — try once more
    if (!isRetry) setTimeout(() => refreshNowcastRadar(true), 20000);
  }
  ncRadarAt = Date.now();
  renderNowcast();
}

// ---- Forecast side (Open-Meteo minutely_15, already in lastLoad) ----
function ncSlotStart(iso) { return Date.parse(`${iso}:00+07:00`) - 15 * 60000; } // value = preceding 15 min
const NC_WET_MM = 0.05; // per 15 min ≈ 0.2 mm/h, same "real rain" bar as the surface model

function ncModel() {
  const d = typeof lastLoad !== 'undefined' && lastLoad && lastLoad.data;
  const m = d && d.minutely_15;
  if (!m || !m.time) return null;
  const now = Date.now();
  const horizon = now + 3 * 3600000;
  let wetNow = false, start = null, prob = null, dryAt = null, maxProb = 0;
  for (let i = 0; i < m.time.length; i++) {
    const s = ncSlotStart(m.time[i]), e = s + 15 * 60000;
    if (e <= now) continue;
    if (s > horizon) break;
    // Bangkok often gets a high chance with ~0 mm forecast — note it, don't count it as rain
    maxProb = Math.max(maxProb, m.precipitation_probability?.[i] ?? 0);
    const wet = (m.precipitation[i] || 0) >= NC_WET_MM && (m.precipitation_probability?.[i] ?? 100) >= 40;
    if (s <= now) { wetNow = wet; if (!wet) continue; }
    if (wetNow) { if (!wet && dryAt == null) dryAt = s; continue; }
    if (wet && start == null) { start = s; prob = m.precipitation_probability?.[i] ?? null; }
  }
  return { wetNow, start, prob, dryAt, maxProb };
}

// ---- Rendering ----
const ncDuration = fmtDuration; // i18n.js
function ncClock(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
}

// Only touch text that changed, so the 30 s tick doesn't make screen readers repeat it
function ncSetText(id, s) {
  const el = document.getElementById(id);
  if (el.textContent !== s) el.textContent = s;
}

// Animated SVG icon (weather-icons.js); redrawn only when it changes. The emoji
// copy in data-emoji is what the share image prints.
function ncSetIcon(kind) {
  const el = document.getElementById('rain-eta-icon');
  if (el.dataset.kind === kind) return;
  el.innerHTML = wxKindIcon(kind, { live: true });
  el.dataset.kind = kind;
  el.dataset.emoji = wxEmoji(kind);
}

function renderNowcast() {
  const box = document.getElementById('rain-eta');
  if (!box) return;
  const model = ncModel();
  const radar = ncRadar;
  if (!radar && !model && !ncRadarFailed) return; // still loading
  const now = Date.now();
  const radarFresh = radar && now - radar.frameTime < 40 * 60000;

  let state, title, detail;
  if (radarFresh && radar.rainingNow) {
    state = 'now';
    title = t(radar.heavyNow ? 'nc.nowHeavy' : radar.lightSpotNow ? 'nc.nowLight' : 'nc.now');
    detail = model && model.wetNow && model.dryAt ? t('nc.easing', { time: ncClock(model.dryAt) })
      : t(radar.lightSpotNow ? 'nc.nowLightRadar' : 'nc.nowRadar');
  } else if (radarFresh && radar.eta) {
    const left = radar.eta.min - (now - radar.frameTime) / 60000;
    state = 'incoming';
    const what = t(radar.eta.heavy ? 'nc.heavyRain' : 'nc.showers');
    if (left < 3) {
      title = t('nc.anyMinute', { what });
    } else {
      const n = left > 15 ? Math.round(left / 5) * 5 : Math.round(left);
      title = t('nc.arriving', { what, dur: ncDuration(n) });
    }
    detail = t('nc.radarDetail', { km: radar.eta.distKm, dir: t('side.' + radar.eta.from), v: radar.speedKmh });
  } else if (!radarFresh && model && model.wetNow) {
    state = 'now';
    title = t('nc.nowForecast');
    detail = model.dryAt ? t('nc.easing', { time: ncClock(model.dryAt) }) : t('nc.noRadar');
  } else if (model && model.start != null) {
    const n = Math.max(15, Math.round((model.start - now) / 60000 / 15) * 15);
    state = 'forecast';
    title = t('nc.likely', { dur: ncDuration(n) });
    detail = t('nc.likelyDetail', { time: ncClock(model.start), p: model.prob ?? '–' }) +
      (radarFresh ? t('nc.radarQuiet') : '');
  } else if (radarFresh && radar.near) {
    state = 'near';
    title = t('nc.notHeading');
    detail = t(radar.near.heavy ? 'nc.nearHeavy' : 'nc.near', { km: radar.near.distKm, dir: t('side.' + radar.near.dir) });
  } else if (model && model.maxProb >= 50) {
    state = 'near';
    title = t(radarFresh ? 'nc.possibleRadar' : 'nc.possible');
    detail = t('nc.possibleDetail', { p: model.maxProb });
  } else {
    state = 'clear';
    title = t('nc.clear');
    detail = radarFresh ? t('nc.clearRadar') : t('nc.noRadar');
  }

  const at = state === 'forecast' && model ? model.start : null;
  const changed = !ncSummary || ncSummary.state !== state || ncSummary.at !== at;
  ncSummary = { state, at };
  if (changed && typeof lastLoad !== 'undefined' && lastLoad && typeof renderVerdict === 'function') {
    renderVerdict(lastLoad.data, lastLoad.nowIdx);
  }

  box.className = `rain-eta card nc-${state}`;
  const isDay = !(typeof lastLoad !== 'undefined' && lastLoad && lastLoad.data.current.is_day === 0);
  ncSetIcon({
    now: radarFresh && radar.heavyNow ? 'heavy-rain' : 'rain',
    incoming: 'rain',
    forecast: isDay ? 'sun-shower' : 'drizzle',
    near: isDay ? 'sun-cloud' : 'moon-cloud',
    clear: isDay ? 'sun' : 'moon',
  }[state]);
  ncSetText('rain-eta-title', title);
  ncSetText('rain-eta-detail', detail);
  const src = radarFresh
    ? t('nc.srcRadar', { time: ncClock(radar.frameTime) })
    : t('nc.srcForecast');
  ncSetText('rain-eta-src', src);
  box.classList.remove('hidden');
}

// Countdown ticks every 30 s; radar re-checked every 5 min (new frames every 10)
setInterval(renderNowcast, 30000);
setInterval(() => refreshNowcastRadar(), 5 * 60000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - ncRadarAt > 5 * 60000) refreshNowcastRadar();
});
document.addEventListener('langchange', renderNowcast);
refreshNowcastRadar();

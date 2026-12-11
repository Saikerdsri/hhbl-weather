// HHBL Sky Lane Weather — Suvarnabhumi bike lane, Bangkok
// © 2026 Thamarat Saikerdsri. Free to use and share with credit; do not claim as your own.
// Data: Open-Meteo (free, no API key). All times in Asia/Bangkok.

// Donations: see donate.js — the Support button appears automatically once
// donation-qr.png exists in the project root.

const LAT = 13.69;
const LON = 100.75;
const TZ = 'Asia/Bangkok';
const TRACK_OPEN = 6;   // 06:00
const TRACK_CLOSE = 21; // 21:00 (last entry earlier, lights on the lit loop)

const API_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
  `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day,cloud_cover` +
  `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m,uv_index,is_day,et0_fao_evapotranspiration` +
  `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunrise,sunset` +
  `&minutely_15=precipitation,precipitation_probability&forecast_minutely_15=16` + // rain countdown (nowcast.js)
  `&timezone=${encodeURIComponent(TZ)}&forecast_days=7&past_days=1`;

// Air quality: Open-Meteo's CAMS-based model (free, keyless, CORS-enabled).
// Air4Thai has real station data but sends no CORS header, so a browser page
// can't read it directly.
const AIR_URL =
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}` +
  `&current=pm2_5,pm10&hourly=pm2_5&timezone=${encodeURIComponent(TZ)}&past_days=1&forecast_days=3`;

// Thailand PCD PM2.5 bands (µg/m³, 2023 standard) — the scale and colors Thai
// riders know from Air4Thai. Penalties reflect that riders breathe hard.
// Labels and advice live in i18n.js ('pm.<key>', 'pmAdvice.<key>').
const PM25_BANDS = [
  { max: 15,       key: 'v-good',    color: '#3bccff', penalty: 0 },
  { max: 25,       key: 'good',      color: '#92d050', penalty: 0 },
  { max: 37.5,     key: 'moderate',  color: '#ffd23f', penalty: 6 },
  { max: 75,       key: 'affecting', color: '#ffa200', penalty: 20 },
  { max: Infinity, key: 'unhealthy', color: '#f04646', penalty: 40 },
];
const PM25_STANDARD = 37.5; // Thai 24-hour standard

function pm25Band(v) {
  return PM25_BANDS.find((b) => v <= b.max);
}
function pmLabel(b) { return t(`pm.${b.key}`); }
// Thai PCD band name, always in Thai — shown under the English label
function pmLabelTh(b) { return STR.th[`pm.${b.key}`]; }

async function fetchAir() {
  try {
    const r = await fetch(AIR_URL);
    return r.ok ? await r.json() : null;
  } catch (e) {
    console.warn('Air quality unavailable:', e);
    return null;
  }
}

// Air API hours line up with the weather API's local-time strings — map by time
function alignPm25(air, times) {
  if (!air || !air.hourly) return null;
  const byTime = new Map(air.hourly.time.map((t, i) => [t, air.hourly.pm2_5[i]]));
  return times.map((t) => (byTime.has(t) ? byTime.get(t) : null));
}

// WMO weather codes -> icons (day / night). Descriptions: i18n.js 'wmo.<code>'.
const WMO = {
  0:  ['☀️', '🌙'],
  1:  ['🌤️', '🌙'],
  2:  ['⛅', '☁️'],
  3:  ['☁️', '☁️'],
  // Fog emoji look wrong at small sizes (🌫️ = blank gray block on Windows,
  // 🌁 = cluttered cityscape) — show a cloud, softened by the .icon-fog blur
  45: ['☁️', '☁️'],
  48: ['☁️', '☁️'],
  51: ['🌦️', '🌧️'],
  53: ['🌦️', '🌧️'],
  55: ['🌧️', '🌧️'],
  61: ['🌦️', '🌧️'],
  63: ['🌧️', '🌧️'],
  65: ['🌧️', '🌧️'],
  66: ['🌧️', '🌧️'],
  67: ['🌧️', '🌧️'],
  71: ['🌨️', '🌨️'],
  73: ['🌨️', '🌨️'],
  75: ['🌨️', '🌨️'],
  77: ['🌨️', '🌨️'],
  80: ['🌦️', '🌧️'],
  81: ['🌧️', '🌧️'],
  82: ['⛈️', '⛈️'],
  85: ['🌨️', '🌨️'],
  86: ['🌨️', '🌨️'],
  95: ['⛈️', '⛈️'],
  96: ['⛈️', '⛈️'],
  99: ['⛈️', '⛈️'],
};

function wmoDesc(code) { return WMO[code] ? t(`wmo.${code}`) : t('wmo.unknown'); }
function wmoIcon(code, isDay) { return (WMO[code] || ['❓', '❓'])[isDay ? 0 : 1]; }
function isFog(code) { return code === 45 || code === 48; }

// ---- Track surface wetness model ----
// Simple water balance on the tarmac: each hour rain adds surface water (mm),
// evaporation removes it. Drying power comes from Open-Meteo's FAO reference
// evapotranspiration (sun + heat + wind + humidity), scaled up because hot
// asphalt dries much faster than the reference grass surface.
// Returns mm-equivalent wetness per hourly index (past 24h + full forecast).
// Calibrated from rider experience at HHBL (2026-09-01): the exposed, windy
// track dries fast — good to ride within ~3 h after rain — but damp patches
// (shade, painted lines, low spots) linger a few hours longer.
function computeSurfaceWetness(d) {
  const rain = d.hourly.precipitation;
  const et0 = d.hourly.et0_fao_evapotranspiration;
  const wind = d.hourly.wind_speed_10m;
  const wet = new Array(rain.length);
  let w = 0; // main surface water (mm) — dries fast
  let p = 0; // damp-patch water — small, dries slowly
  for (let i = 0; i < rain.length; i++) {
    const r = rain[i] || 0;
    w = Math.min(w + r, 6);        // asphalt sheds standing water; saturates
    p = Math.min(p + r * 0.1, 0.6); // a slice of every rain feeds the slow spots
    const evap = et0[i] || 0;
    const breeze = wind[i] || 0;
    w = Math.max(0, w - (0.3 + 4.0 * evap + breeze * 0.012)); // ~1.5-2 mm/h in daytime sun+wind
    p = Math.max(0, p - (0.03 + 0.4 * evap + breeze * 0.003)); // patches take hours longer
    wet[i] = w + p;
  }
  return wet;
}

// ---- Radar cross-check ----
// Open-Meteo's rain is model output and can miss hyper-local Bangkok showers
// (verified against the HHBL live camera). RainViewer radar is measured rain,
// so sample its past frames directly over the track and, when radar saw rain
// the model missed, force the surface wetness up accordingly.
const RADAR_TILE = { z: 7, x: 99, y: 59, px: 210, py: 26 }; // track position in tile

// Returns 0 = no echo, 1 = light echo (pale drizzle colors), 2 = heavy echo
// (dark/saturated colors). Calibrated against the HHBL live camera (2026-09-01):
// light drizzle echoes leave the fast-drying track merely damp, not soaked.
function sampleRadarFrame(host, frame) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => resolve(0), 8000);
    img.onload = () => {
      clearTimeout(t);
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        // ~±3.5 km box around the track (z7: 1 px ≈ 1.2 km)
        const px = ctx.getImageData(RADAR_TILE.px - 3, RADAR_TILE.py - 3, 6, 6).data;
        let cls = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] <= 60) continue; // no echo at this pixel
          const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
          // Universal-blue scheme, sampled live: drizzle/light rain = cyans and
          // mid-blues (lum ~80-160); heavy rain = dark navy/purple/deep red,
          // all lum < 60. (Hue tests misfire on pale smoothing-edge artifacts.)
          const heavy = lum < 60;
          cls = Math.max(cls, heavy ? 2 : 1);
          if (cls === 2) break;
        }
        resolve(cls);
      } catch (e) { resolve(0); }
    };
    img.onerror = () => { clearTimeout(t); resolve(0); };
    img.src = `${host}${frame.path}/256/${RADAR_TILE.z}/${RADAR_TILE.x}/${RADAR_TILE.y}/2/1_1.png`;
  });
}

async function radarRecentRain() {
  try {
    const meta = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
    const frames = meta.radar?.past || [];
    if (!frames.length) return null;
    const hits = await Promise.all(frames.map((f) => sampleRadarFrame(meta.host, f)));
    const lightFrames = hits.filter((h) => h === 1).length;
    const heavyFrames = hits.filter((h) => h === 2).length;
    const lastIdx = hits.reduce((a, h, i) => (h > 0 ? i : a), -1);
    return {
      lightFrames,
      heavyFrames,
      rainyFrames: lightFrames + heavyFrames,
      lastRainAgoMin: lastIdx >= 0 ? Math.max(0, Math.round((meta.generated - frames[lastIdx].time) / 60)) : null,
    };
  } catch (e) {
    console.warn('Radar cross-check unavailable:', e);
    return null;
  }
}

function applyRadarCorrection(d, nowIdx, radar) {
  d._radarRain = radar && radar.rainyFrames ? radar : null;
  if (!d._radarRain) return;
  // Drizzle echoes barely wet the exposed, fast-drying track (~0.08 mm per
  // 10-min frame → damp at most); heavy echoes count for real water. Radar
  // alone caps at "Wet" — "Soaked" needs model-confirmed heavy rain.
  const recency = Math.max(0.3, 1 - (radar.lastRainAgoMin || 0) / 180);
  let add = Math.min(2.5, 0.08 * radar.lightFrames + 0.5 * radar.heavyFrames) * recency;
  if (add < 0.15) return;
  const et0 = d.hourly.et0_fao_evapotranspiration;
  const wind = d.hourly.wind_speed_10m;
  for (let i = nowIdx; i < d._wetness.length && add > 0.05; i++) {
    d._wetness[i] = Math.max(d._wetness[i], add);
    add -= 0.3 + 4.0 * (et0[i] || 0) + (wind[i] || 0) * 0.012;
  }
}

const SURFACE_LEVELS = [
  { max: 0.1, key: 'dry', icon: '🛣️', penalty: 0 },
  { max: 0.8, key: 'damp', icon: '🛣️', penalty: 8 },
  { max: 3.0, key: 'wet', icon: '⚠️', penalty: 25 },
  { max: Infinity, key: 'soaked', icon: '⚠️', penalty: 40 },
];

function surfaceLevel(wetness) {
  return SURFACE_LEVELS.find((l) => wetness <= l.max);
}

// ---- Ride score: 0–100, higher = better riding conditions ----
function rideScore(h) {
  let score = 100;

  // Rain probability — the big one in Bangkok
  score -= (h.precipProb || 0) * 0.55;
  // Actual precipitation forecast (mm)
  if (h.precip > 0) score -= Math.min(40, h.precip * 18);
  // Thunderstorms are a hard no on an exposed airport loop
  if (h.code >= 95) score -= 50;
  else if (h.code >= 80) score -= 20;
  else if (h.code >= 61) score -= 15;
  else if (h.code >= 51) score -= 8;

  // Heat: apparent temperature
  const feels = h.feels;
  if (feels >= 42) score -= 30;
  else if (feels >= 38) score -= 18;
  else if (feels >= 35) score -= 9;

  // Wind (km/h) — Sky Lane is wide open, gusts matter
  if (h.gusts >= 45) score -= 20;
  else if (h.wind >= 30) score -= 12;
  else if (h.wind >= 20) score -= 5;

  // UV during the day
  if (h.uv >= 11) score -= 10;
  else if (h.uv >= 8) score -= 5;

  // Wet tarmac is slippery even after the rain stops
  score -= surfaceLevel(h.wetness || 0).penalty;
  // Fresh rain on dry tarmac lifts the oil film — the most slippery moment
  if (h.freshRain) score -= 12;

  // Dirty air: riders breathe several times more of it than someone at rest
  if (h.pm25 != null) score -= pm25Band(h.pm25).penalty;

  // A very likely soaking can never rate better than "fair"
  if ((h.precipProb || 0) >= 70) score = Math.min(score, 50);
  // Unhealthy air caps the rating however nice the weather: orange → fair, red → poor
  if (h.pm25 != null) {
    const air = pm25Band(h.pm25).key;
    if (air === 'affecting') score = Math.min(score, 54);
    else if (air === 'unhealthy') score = Math.min(score, 30);
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

function scoreBand(score) {
  if (score >= 75) return 'great';
  if (score >= 55) return 'good';
  if (score >= 35) return 'fair';
  return 'poor';
}

function bandLabel(band) { return t(`band.${band}`); }

// Time of day for the headline wording
function dayPart(hour) {
  return hour < 11 ? 'morning' : hour < 15 ? 'midday' : hour < 18 ? 'afternoon' : 'evening';
}

function verdictCopy(band, h, d, nowIdx) {
  const emoji = { great: '🚴', good: '👍', fair: '🤔', poor: '⛔' }[band];
  if (band === 'fair' || band === 'poor') {
    const why = reasonText(h) || t(`v.${band}.detail`);
    const better = betterLater(d, nowIdx);
    return [emoji, t(`v.${band}.title`), better ? `${why}${LANG === 'th' ? ' · ' : ' '}${better}` : why];
  }
  const hour = bangkokNow().getHours();
  const tip = rideTip(d, nowIdx, h);
  return [emoji, t(`v.${band}.${dayPart(hour)}`), tip || t(`v.${band}.detail`)];
}

// A short, friendly line from what matters most right now — e.g.
// "Dry until 17:00. Tailwind on the west side." Collects facts with a priority
// and shows the top two. Rain wording follows the radar strip (nowcast.js) so
// the two never disagree.
function rideTip(d, nowIdx, h) {
  const facts = []; // [priority, text] — lower = more important
  const add = (p, s) => facts.push([p, s]);
  const nc = typeof ncSummary !== 'undefined' ? ncSummary : null;
  const hourNow = bangkokNow().getHours();

  // 1. Rain timing
  if (nc && (nc.state === 'incoming' || nc.state === 'now')) {
    add(0, t('f.radarSoon'));
  } else if (nc && nc.state === 'forecast' && nc.at) {
    add(0, t('f.showersFrom', { time: fmtClock(nc.at) }));
  } else {
    let rainAt = null;
    for (let i = nowIdx + 1; i < d.hourly.time.length; i++) {
      const x = hourData(d, i);
      const hr = parseInt(x.time.slice(11, 13), 10);
      if (hr === 0 || hr >= TRACK_CLOSE) break; // only the rest of today's session
      if (x.precipProb >= 50 && (x.precip >= 0.3 || x.code >= 80)) { rainAt = x.time; break; }
    }
    // Rain within ~4 h matters most; a long dry spell is nice but less urgent
    const soon = rainAt && bkkMs(rainAt) - Date.now() < 4 * 3600000;
    if (rainAt) add(soon ? 0 : 5, t('f.dryUntil', { time: fmtHour(rainAt) }));
    else if (hourNow < TRACK_CLOSE - 1) add(5, t('f.dryClose'));
  }
  // Damp tarmac
  if ((h.wetness || 0) > 0.1) add(1, t('f.damp'));
  // Sunset coming up
  const set = sunEvents(d).find((e) => e.kind === 'set' && e.at > Date.now());
  if (set && set.at - Date.now() < 90 * 60000) add(2, t('f.sunset', { time: fmtClock(set.at) }));
  // Heat / cool
  if (h.feels >= 35) add(3, t('f.hot'));
  else if (h.feels <= 28) add(6, t('f.cool'));
  // Wind around the loop
  const lw = typeof laneWindSides === 'function'
    ? laneWindSides(d.current.wind_speed_10m, d.current.wind_direction_10m) : null;
  if (lw) {
    if (lw.calm) add(7, t('f.calm'));
    else if (lw.strong) add(2, t('f.headStrong', { side: t(`side.${lw.head}`) }));
    else add(4, t('f.tail', { side: t(`side.${lw.tail}`) }));
  }

  const pick = facts.sort((a, b) => a[0] - b[0]).slice(0, 2).map((f) => f[1]);
  if (!pick.length) return '';
  if (LANG === 'th') return pick.join(' · ');
  return pick.map((s) => s.charAt(0).toUpperCase() + s.slice(1) + '.').join(' ');
}

// Fair/poor now: the next hour today that scores good or better, if any
function betterLater(d, nowIdx) {
  for (let i = nowIdx + 1; i < d.hourly.time.length; i++) {
    const x = hourData(d, i);
    const hr = parseInt(x.time.slice(11, 13), 10);
    if (hr === 0 || hr >= TRACK_CLOSE) break;
    if (rideScore(x) >= 55) return t('f.betterAt', { time: fmtHour(x.time) });
  }
  return '';
}

// Track closed: preview the next opening (06:00–09:00) instead of a flat "closed"
function nextMorningTip(d, nowIdx) {
  const hourNow = bangkokNow().getHours();
  const scores = [], feels = [], rain = [];
  let started = false;
  for (let i = nowIdx; i < d.hourly.time.length; i++) {
    const x = hourData(d, i);
    const hr = parseInt(x.time.slice(11, 13), 10);
    if (hr >= TRACK_OPEN && hr < TRACK_OPEN + 3) {
      started = true;
      scores.push(rideScore(x)); feels.push(x.feels); rain.push(x.precipProb);
    } else if (started) break;
  }
  if (!scores.length) return '';
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const band = scoreBand(avg);
  return t('v.closed.next', {
    when: t(hourNow < TRACK_OPEN ? 'when.thisMorning' : 'when.tomorrowMorning'),
    range: `${String(TRACK_OPEN).padStart(2, '0')}:00–${String(TRACK_OPEN + 3).padStart(2, '0')}:00`,
    band: LANG === 'en' ? bandLabel(band).toLowerCase() : bandLabel(band),
    feels: Math.round(Math.max(...feels)),
    rain: Math.max(...rain),
  });
}

function reasonText(h) {
  const reasons = [];
  if (h.code >= 95) reasons.push(t('r.thunder'));
  else if (h.precipProb >= 60) reasons.push(t('r.rainHigh', { p: h.precipProb }));
  else if (h.precipProb >= 35) reasons.push(t('r.rainMid', { p: h.precipProb }));
  if (h.freshRain) reasons.push(t('r.freshRain'));
  else if ((h.wetness || 0) > 3) reasons.push(t('r.soaked'));
  else if ((h.wetness || 0) > 0.8) reasons.push(t('r.wet'));
  else if ((h.wetness || 0) > 0.1) reasons.push(t('r.damp'));
  if (h.pm25 != null && h.pm25 > 25) {
    const label = pmLabel(pm25Band(h.pm25));
    reasons.push(t('r.pm', { v: Math.round(h.pm25), label: LANG === 'en' ? label.toLowerCase() : label }));
  }
  if (h.feels >= 38) reasons.push(t('r.feels', { t: Math.round(h.feels) }));
  if (h.gusts >= 45) reasons.push(t('r.gusts', { g: Math.round(h.gusts) }));
  else if (h.wind >= 30) reasons.push(t('r.windy', { w: Math.round(h.wind) }));
  if (h.uv >= 8) reasons.push(t('r.uv', { u: Math.round(h.uv) }));
  if (!reasons.length) return '';
  if (LANG === 'th') return reasons.join(' · '); // Thai: no capitals or full stops
  const s = reasons.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

// Lowercase only the opening letter, leaving acronyms like "PM2.5" intact
function lowerFirst(s) {
  if (!s || /^[A-Z]{2}/.test(s)) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function hourData(d, i) {
  const wetness = d._wetness ? d._wetness[i] : 0;
  const prevWet = d._wetness && i > 0 ? d._wetness[i - 1] : 0;
  return {
    time: d.hourly.time[i],
    temp: d.hourly.temperature_2m[i],
    feels: d.hourly.apparent_temperature[i],
    precipProb: d.hourly.precipitation_probability[i],
    precip: d.hourly.precipitation[i],
    code: d.hourly.weather_code[i],
    wind: d.hourly.wind_speed_10m[i],
    gusts: d.hourly.wind_gusts_10m[i],
    uv: d.hourly.uv_index[i],
    isDay: d.hourly.is_day[i],
    wetness,
    freshRain: (d.hourly.precipitation[i] || 0) > 0.2 && prevWet < 0.1,
    pm25: d._pm25 ? d._pm25[i] : null,
  };
}

// Current time in Bangkok regardless of the viewer's timezone
function bangkokNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: TZ }));
}

function fmtHour(iso) {
  const h = parseInt(iso.slice(11, 13), 10);
  return `${String(h).padStart(2, '0')}:00`;
}

function fmtDay(iso, todayIso) {
  if (iso === todayIso) return t('day.today');
  const d = new Date(iso + 'T00:00:00');
  const tomorrow = new Date(todayIso + 'T00:00:00');
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.getTime() === tomorrow.getTime()) return t('day.tomorrow');
  return d.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

// ---- Rendering ----

function renderCurrent(d) {
  const c = d.current;
  // Animated SVG icon (weather-icons.js); only redrawn when the weather changes,
  // so a refresh or language switch doesn't restart the animation
  const iconEl = document.getElementById('current-icon');
  const kind = wxKind(c.weather_code, c.is_day);
  if (iconEl.dataset.kind !== kind) {
    iconEl.innerHTML = wxKindIcon(kind, { live: true });
    iconEl.dataset.kind = kind;
  }
  document.getElementById('current-temp').textContent = `${Math.round(c.temperature_2m)}°C`;
  document.getElementById('current-desc').textContent = wmoDesc(c.weather_code);
  document.getElementById('current-feels').textContent = t('cur.feels', { t: Math.round(c.apparent_temperature) });
  document.getElementById('stat-humidity').textContent = `${c.relative_humidity_2m}%`;
  document.getElementById('stat-wind').textContent = t('cur.wind', { w: Math.round(c.wind_speed_10m), g: Math.round(c.wind_gusts_10m) });
  document.getElementById('stat-rain').textContent = c.rain > 0 ? `${c.rain.toFixed(1)} ${t('u.mm')}` : t('cur.noRain');
  document.getElementById('stat-uv').textContent = c.uv_index != null ? c.uv_index.toFixed(1) : '–';
}

function renderAir(d, nowIdx) {
  const card = document.getElementById('air-card');
  const stat = document.getElementById('stat-air');
  const air = d._air;
  if (!air || !air.current || air.current.pm2_5 == null || !d._pm25) {
    card.classList.add('hidden');
    stat.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');

  const nowV = air.current.pm2_5;
  const band = pm25Band(nowV);

  // Compact tile in "Right now at the track"
  stat.classList.remove('hidden');
  document.getElementById('air-dot').style.setProperty('--band', band.color);
  document.getElementById('stat-pm25').textContent = `${nowV.toFixed(1)} µg/m³`;
  document.getElementById('stat-pm25-band').textContent = t('air.tile', { label: pmLabel(band) });

  document.getElementById('air-value').textContent = nowV.toFixed(1);
  const badge = document.getElementById('air-badge');
  badge.textContent = pmLabel(band);
  badge.style.setProperty('--band', band.color);
  // The Thai PCD name under the English label; redundant when already in Thai
  document.getElementById('air-th').textContent = LANG === 'th' ? '' : pmLabelTh(band);
  document.getElementById('air-advice').textContent = t(`pmAdvice.${band.key}`);

  // Next 48 hours: bar height = PM2.5, color = Thai band (redundant with height)
  const hours = [];
  for (let i = nowIdx; i < Math.min(nowIdx + 48, d._pm25.length); i++) {
    if (d._pm25[i] != null) hours.push({ t: d.hourly.time[i], v: d._pm25[i] });
  }
  const peak = hours.reduce((a, h) => (h.v > a.v ? h : a), hours[0]);
  const yMax = Math.max(45, peak.v * 1.2); // keep the 37.5 standard line in view
  const todayIso = d.hourly.time[nowIdx].slice(0, 10);
  document.getElementById('air-peak').textContent = t('air.peak', {
    v: Math.round(peak.v), day: fmtDay(peak.t.slice(0, 10), todayIso), hour: fmtHour(peak.t),
  });

  const chart = document.getElementById('air-chart');
  chart.innerHTML = '';
  const plot = document.createElement('div');
  plot.className = 'air-plot';
  const stdLine = document.createElement('div');
  stdLine.className = 'air-std';
  stdLine.style.bottom = `${(PM25_STANDARD / yMax) * 100}%`;
  plot.appendChild(stdLine);

  const axis = document.createElement('div');
  axis.className = 'air-axis';

  hours.forEach((h) => {
    const hr = parseInt(h.t.slice(11, 13), 10);
    const b = pm25Band(h.v);
    const col = document.createElement('div');
    col.className = 'air-col' + (hr < TRACK_OPEN || hr >= TRACK_CLOSE ? ' air-closed' : '');
    col.dataset.tip = `${fmtDay(h.t.slice(0, 10), todayIso)} ${fmtHour(h.t)} · ${h.v.toFixed(1)} µg/m³ · ${pmLabel(b)}`;
    const bar = document.createElement('div');
    bar.className = 'air-bar';
    bar.style.height = `${Math.max(2, (h.v / yMax) * 100)}%`;
    bar.style.background = b.color;
    col.appendChild(bar);
    plot.appendChild(col);

    const tick = document.createElement('span');
    if (hr % 6 === 0) {
      tick.textContent = hr === 0
        ? new Date(h.t.slice(0, 10) + 'T00:00:00').toLocaleDateString(dateLocale(), { weekday: 'short' })
        : String(hr).padStart(2, '0');
    }
    if (hr === 0) tick.className = 'air-tick-day';
    axis.appendChild(tick);
  });

  const tip = document.createElement('div');
  tip.className = 'air-tip hidden';
  chart.append(plot, axis, tip);

  const showTip = (e) => {
    const col = e.target.closest('.air-col');
    if (!col) return;
    tip.textContent = col.dataset.tip;
    tip.classList.remove('hidden');
    const cr = chart.getBoundingClientRect();
    const r = col.getBoundingClientRect();
    const x = r.left + r.width / 2 - cr.left;
    tip.style.left = `${Math.min(Math.max(x, 90), cr.width - 90)}px`;
    plot.querySelectorAll('.air-col.active').forEach((c) => c.classList.remove('active'));
    col.classList.add('active');
  };
  plot.addEventListener('pointermove', showTip);
  plot.addEventListener('pointerdown', showTip);
  plot.addEventListener('pointerleave', () => {
    tip.classList.add('hidden');
    plot.querySelectorAll('.air-col.active').forEach((c) => c.classList.remove('active'));
  });

  chart.setAttribute('aria-label', t('air.aria', { v: Math.round(peak.v) }));

  // Legend: every band, labelled, so color is never the only cue
  document.getElementById('air-legend').innerHTML = PM25_BANDS.map((b, i) => {
    const lo = i === 0 ? 0 : PM25_BANDS[i - 1].max;
    const range = b.max === Infinity ? `>${lo}` : `${lo}–${b.max}`;
    return `<span><i style="background:${b.color}"></i>${pmLabel(b)} <em>${range}</em></span>`;
  }).join('') + `<span><b class="air-std-key"></b>${t('air.standard')} <em>${PM25_STANDARD}</em></span>`;
}

function renderSurface(d, nowIdx) {
  const wet = d._wetness[nowIdx];
  const level = surfaceLevel(wet);
  document.getElementById('surface-icon').textContent = level.icon;
  document.getElementById('stat-surface').textContent = t(`surf.${level.key}`);

  const detail = document.getElementById('surface-detail');
  const firstBelow = (threshold) => {
    for (let i = nowIdx + 1; i < Math.min(nowIdx + 36, d._wetness.length); i++) {
      if (d._wetness[i] <= threshold) return i;
    }
    return -1;
  };
  if (wet <= 0.1) {
    detail.textContent = t('surf.label');
  } else if (wet <= 0.8) {
    const dryIdx = firstBelow(0.1);
    detail.textContent = dryIdx > 0
      ? t('surf.drying', { time: fmtHour(d.hourly.time[dryIdx]) })
      : t('surf.lingering');
  } else {
    const ridableIdx = firstBelow(0.8);
    detail.textContent = ridableIdx > 0
      ? t('surf.rideable', { time: fmtHour(d.hourly.time[ridableIdx]) })
      : t('surf.wetLong');
  }
  if (d._radarRain && wet > 0.1) {
    const kind = d._radarRain.heavyFrames ? t('surf.radarRain') : t('surf.radarLight');
    detail.textContent += t('surf.radar', { kind, min: d._radarRain.lastRainAgoMin });
  }
}

function renderVerdict(d, nowIdx) {
  const now = bangkokNow();
  const hour = now.getHours();
  const el = document.getElementById('verdict');
  const h = hourData(d, nowIdx);
  // Blend current observations into the score input where we have them
  h.precip = Math.max(h.precip, d.current.precipitation || 0);
  h.code = d.current.weather_code;
  h.feels = d.current.apparent_temperature;
  h.wind = d.current.wind_speed_10m;
  h.gusts = d.current.wind_gusts_10m;
  if (d._air && d._air.current && d._air.current.pm2_5 != null) h.pm25 = d._air.current.pm2_5;

  const score = rideScore(h);
  const band = scoreBand(score);

  if (hour < TRACK_OPEN || hour >= TRACK_CLOSE) {
    el.className = 'verdict v-closed';
    document.getElementById('verdict-emoji').textContent = '🌙';
    const open = `${String(TRACK_OPEN).padStart(2, '0')}:00`;
    document.getElementById('verdict-title').textContent = t('v.closed.title', { open });
    document.getElementById('verdict-detail').textContent = nextMorningTip(d, nowIdx) ||
      t('v.closed.detail', { open, close: `${TRACK_CLOSE}:00` });
  } else {
    const [emoji, title, detail] = verdictCopy(band, h, d, nowIdx);
    el.className = `verdict v-${band}`;
    document.getElementById('verdict-emoji').textContent = emoji;
    document.getElementById('verdict-title').textContent = title;
    document.getElementById('verdict-detail').textContent = detail;
  }
  // motion.js fills the ring and counts the number up; plain text if it's missing
  if (typeof motionScore === 'function') motionScore(score);
  else document.getElementById('score-value').textContent = score;
}

function renderHourly(d, nowIdx) {
  const container = document.getElementById('hourly');
  const keepX = container.scrollLeft; // a refresh / language switch keeps your place
  container.innerHTML = '';
  const end = Math.min(nowIdx + 24, d.hourly.time.length);
  for (let i = nowIdx; i < end; i++) {
    const h = hourData(d, i);
    const hr = parseInt(h.time.slice(11, 13), 10);
    if (hr === 0 && i !== nowIdx) {
      // Midnight: a slim divider naming the new day
      const day = document.createElement('div');
      day.className = 'day-divider';
      day.innerHTML = `<span>${t('day.tomorrow')}</span>`;
      container.appendChild(day);
    }
    const open = hr >= TRACK_OPEN && hr < TRACK_CLOSE;
    const band = scoreBand(rideScore(h));
    const cell = document.createElement('div');
    cell.className = `hour-cell h-${band}${open ? '' : ' h-closed'}`;
    cell.title = open
      ? t('h.title', { band: bandLabel(band), t: Math.round(h.feels), w: Math.round(h.wind) })
      : t('h.closed');
    cell.innerHTML = `
      <div class="hour-time">${i === nowIdx ? t('h.now') : fmtHour(h.time)}</div>
      <div class="hour-icon">${wxIcon(h.code, h.isDay, { live: i === nowIdx, label: wmoDesc(h.code) })}</div>
      <div class="hour-temp">${Math.round(h.temp)}°</div>
      <div class="hour-rain">${h.precipProb > 0 ? h.precipProb + '%' : '&nbsp;'}</div>`;
    container.appendChild(cell);

    // Sunrise / sunset falling inside this hour: a slim marker right after it
    const hourStart = bkkMs(h.time), hourEnd = hourStart + 3600000;
    for (const ev of sunEvents(d)) {
      if (ev.at < hourStart || ev.at >= hourEnd || ev.at < Date.now()) continue;
      const mark = document.createElement('div');
      mark.className = `sun-cell sun-${ev.kind}`;
      mark.title = t(`sun.${ev.kind}`);
      mark.innerHTML = `
        <div class="hour-time">${fmtClock(ev.at)}</div>
        <div class="hour-icon">${ev.kind === 'rise' ? '🌅' : '🌇'}</div>
        <div class="sun-label">${t(`sun.${ev.kind}Short`)}</div>`;
      container.appendChild(mark);
    }
  }
  container.scrollLeft = keepX;
  initStrip(container);
}

// ---- Swipe strips (hourly + daily) ----
// Horizontal strips that snap to each card, fade at the edges when there is
// more to see, and get ‹ › buttons on devices with a mouse. Set up once per strip.
function initStrip(el) {
  if (el._strip) { el._strip(); return; }
  const wrap = document.createElement('div');
  wrap.className = 'strip-wrap';
  el.parentNode.insertBefore(wrap, el);
  wrap.appendChild(el);
  const mkBtn = (dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `strip-btn strip-${dir}`;
    b.setAttribute('aria-label', t(dir === 'prev' ? 'strip.prev' : 'strip.next'));
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === 'prev' ? 'M14.5 6l-6 6 6 6' : 'M9.5 6l6 6-6 6'}"/></svg>`;
    b.addEventListener('click', () => {
      el.scrollBy({ left: (dir === 'prev' ? -1 : 1) * el.clientWidth * 0.8, behavior: 'smooth' });
    });
    wrap.appendChild(b);
    return b;
  };
  mkBtn('prev'); mkBtn('next');
  const update = () => {
    const max = el.scrollWidth - el.clientWidth;
    wrap.classList.toggle('more-left', el.scrollLeft > 4);
    wrap.classList.toggle('more-right', el.scrollLeft < max - 4);
  };
  el.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(el);
  const relabel = () => wrap.querySelectorAll('.strip-btn').forEach((b) => {
    b.setAttribute('aria-label', t(b.classList.contains('strip-prev') ? 'strip.prev' : 'strip.next'));
  });
  el._strip = () => { relabel(); update(); }; // re-render: new language, new width
  update();
  peekStrip(el);
}

// First visit only: nudge the strip sideways once it's on screen, so it's
// obvious it can be swiped.
function peekStrip(el) {
  if (localStorage.getItem('hhbl-strip-peek') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    if (el.scrollWidth <= el.clientWidth + 8 || el.scrollLeft > 0) return;
    localStorage.setItem('hhbl-strip-peek', '1');
    setTimeout(() => {
      el.scrollTo({ left: 70, behavior: 'smooth' });
      setTimeout(() => el.scrollTo({ left: 0, behavior: 'smooth' }), 650);
    }, 400);
  }, { threshold: 0.6 });
  io.observe(el);
}

// ---- Sunrise / sunset ----
// Open-Meteo gives local Bangkok times ("2026-12-08T06:31"); Bangkok is UTC+7 all year
function bkkMs(iso) { return Date.parse(`${iso}:00+07:00`); }
function fmtClock(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
}

// Every sunrise/sunset in the forecast, oldest first: { kind: 'rise'|'set', at: ms }
function sunEvents(d) {
  if (!d.daily.sunrise) return [];
  if (d._sun) return d._sun;
  const ev = [];
  d.daily.time.forEach((_, i) => {
    if (d.daily.sunrise[i]) ev.push({ kind: 'rise', at: bkkMs(d.daily.sunrise[i]) });
    if (d.daily.sunset[i]) ev.push({ kind: 'set', at: bkkMs(d.daily.sunset[i]) });
  });
  return (d._sun = ev.sort((a, b) => a.at - b.at));
}

// Two tiles: the next sunrise and the next sunset (today's, or tomorrow's once
// passed), with a countdown on whichever comes first.
function renderSun(d) {
  const events = sunEvents(d);
  if (!events.length) return;
  const now = Date.now();
  const next = events.find((e) => e.at > now);
  const todayIso = new Date(now).toLocaleDateString('en-CA', { timeZone: TZ });
  for (const kind of ['rise', 'set']) {
    const e = events.find((x) => x.kind === kind && x.at > now);
    if (!e) continue;
    const isTomorrow = new Date(e.at).toLocaleDateString('en-CA', { timeZone: TZ }) !== todayIso;
    let name = t(`sun.${kind}`);
    if (e === next) {
      const min = Math.round((e.at - now) / 60000);
      name = t('sun.in', { what: name, dur: fmtDuration(min > 60 ? Math.round(min / 5) * 5 : min) });
    } else if (isTomorrow) {
      name = t('sun.tomorrow', { what: name });
    }
    document.getElementById(`stat-sun${kind}`).textContent = fmtClock(e.at);
    document.getElementById(`sun${kind}-name`).textContent = name;
  }
}
setInterval(() => { if (lastLoad) renderSun(lastLoad.data); }, 60000);

function renderRideWindows(d, nowIdx) {
  const container = document.getElementById('ride-windows');
  container.innerHTML = '';
  const todayIso = d.hourly.time[nowIdx].slice(0, 10);

  // Group open-hours slots by date for the next ~3 days
  const byDay = new Map();
  for (let i = nowIdx; i < d.hourly.time.length; i++) {
    const h = hourData(d, i);
    const date = h.time.slice(0, 10);
    const hr = parseInt(h.time.slice(11, 13), 10);
    if (hr < TRACK_OPEN || hr >= TRACK_CLOSE) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ ...h, hr, score: rideScore(h) });
    if (byDay.size > 3 ) break;
  }

  let shown = 0;
  for (const [date, slots] of byDay) {
    if (shown >= 3) break;
    // Find the best contiguous run of >=2 hours with score >= 55, else best single hour
    let best = null;
    let run = [];
    const flush = () => {
      if (run.length >= 1) {
        const avg = run.reduce((s, x) => s + x.score, 0) / run.length;
        if (!best || run.length > best.slots.length || (run.length === best.slots.length && avg > best.avg)) {
          best = { slots: [...run], avg };
        }
      }
      run = [];
    };
    for (const s of slots) {
      if (s.score >= 55) run.push(s);
      else flush();
    }
    flush();

    const row = document.createElement('div');
    row.className = 'window-row';
    if (best && best.slots.length) {
      const first = best.slots[0];
      const last = best.slots[best.slots.length - 1];
      const band = scoreBand(best.avg);
      const why = reasonText(best.slots[0]) ||
        t('win.avg', { t: Math.round(best.slots.reduce((s, x) => s + x.feels, 0) / best.slots.length) });
      row.innerHTML = `
        <span class="w-day">${fmtDay(date, todayIso)}</span>
        <span class="w-time">${String(first.hr).padStart(2, '0')}:00–${String(last.hr + 1).padStart(2, '0')}:00</span>
        <span class="w-why">${why}</span>
        <span class="window-badge b-${band}">${bandLabel(band)}</span>`;
    } else {
      // No good window — show the least-bad hour
      const bestSlot = slots.reduce((a, b) => (b.score > a.score ? b : a), slots[0]);
      const rt = reasonText(bestSlot);
      const why = rt ? (LANG === 'en' ? lowerFirst(rt) : rt) : t('win.roughNone');
      row.innerHTML = `
        <span class="w-day">${fmtDay(date, todayIso)}</span>
        <span class="w-time">${String(bestSlot.hr).padStart(2, '0')}:00</span>
        <span class="w-why">${t('win.rough', { why })}</span>
        <span class="window-badge b-${scoreBand(bestSlot.score)}">${bandLabel(scoreBand(bestSlot.score))}</span>`;
    }
    container.appendChild(row);
    shown++;
  }

  if (!shown) {
    container.innerHTML = `<p class="no-window">${t('win.none')}</p>`;
  }
}

function renderDaily(d) {
  const container = document.getElementById('daily');
  container.innerHTML = '';
  // With past_days=1 the first daily entry is yesterday — start from today
  const now = bangkokNow();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const start = Math.max(0, d.daily.time.indexOf(todayIso));
  const idx = [];
  for (let i = start; i < d.daily.time.length; i++) idx.push(i);
  // Week-wide temperature span, so each card's bar shows where its day sits
  const lo = Math.min(...idx.map((i) => d.daily.temperature_2m_min[i]));
  const hi = Math.max(...idx.map((i) => d.daily.temperature_2m_max[i]));
  const pct = (v) => (hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50);
  for (const i of idx) {
    const iso = d.daily.time[i];
    const code = d.daily.weather_code[i];
    const tMin = d.daily.temperature_2m_min[i], tMax = d.daily.temperature_2m_max[i];
    const rainP = d.daily.precipitation_probability_max[i] ?? 0;
    const rainMm = d.daily.precipitation_sum[i] ?? 0;
    const date = new Date(iso + 'T00:00:00');
    const rel = fmtDay(iso, todayIso);
    const named = rel === t('day.today') || rel === t('day.tomorrow');
    const card = document.createElement('div');
    card.className = `day-card${i === start ? ' is-today' : ''}`;
    card.title = wmoDesc(code);
    card.innerHTML = `
      <div class="day-name">${named ? rel : date.toLocaleDateString(dateLocale(), { weekday: 'short' })}</div>
      <div class="day-date">${date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })}</div>
      <div class="day-icon">${wxIcon(code, 1, { label: wmoDesc(code) })}</div>
      <div class="day-temps"><b>${Math.round(tMax)}°</b><span class="t-min">${Math.round(tMin)}°</span></div>
      <div class="day-range" aria-hidden="true"><i style="left:${pct(tMin).toFixed(1)}%;right:${(100 - pct(tMax)).toFixed(1)}%"></i></div>
      <div class="day-rain${rainP >= 50 ? ' wet' : ''}">💧 ${rainP}%<span>${rainMm.toFixed(1)} ${t('u.mm')}</span></div>`;
    container.appendChild(card);
  }
  initStrip(container);
}

// Last successful load, kept so a language switch can re-render without refetching
let lastLoad = null;

function renderAll() {
  if (!lastLoad) return;
  const { data, nowIdx, at } = lastLoad;
  renderCurrent(data);
  renderSun(data);
  renderSurface(data, nowIdx);
  renderAir(data, nowIdx);
  renderVerdict(data, nowIdx);
  renderHourly(data, nowIdx);
  renderRideWindows(data, nowIdx);
  renderDaily(data);
  if (typeof renderNowcast === 'function') renderNowcast();
  if (typeof updateSky === 'function') updateSky();
  document.getElementById('last-updated').classList.remove('stale');
  document.getElementById('last-updated').textContent =
    t('status.updated', { time: at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) });
}

document.addEventListener('langchange', renderAll);

async function loadWeather() {
  const loading = document.getElementById('loading');
  const error = document.getElementById('error');
  const content = document.getElementById('content');
  const refreshBtn = document.getElementById('refresh-btn');
  // First load: shimmering placeholder cards. Refresh: keep the page where it is
  // and just spin the refresh button, so nothing jumps.
  const refreshing = !!lastLoad;
  if (refreshing) {
    if (refreshBtn.classList.contains('spinning')) return; // already updating
    refreshBtn.classList.remove('done');
    refreshBtn.classList.add('spinning');
    refreshBtn.setAttribute('aria-busy', 'true');
  } else {
    loading.classList.remove('hidden');
  }
  error.classList.add('hidden');

  try {
    const [res, radar, air] = await Promise.all([fetch(API_URL), radarRecentRain(), fetchAir()]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // Index of the current hour in the hourly arrays (API returns Bangkok local times)
    const now = bangkokNow();
    const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:00`;
    let nowIdx = data.hourly.time.indexOf(nowKey);
    if (nowIdx < 0) nowIdx = 24; // with past_days=1, "now" sits ~24h into the arrays

    data._wetness = computeSurfaceWetness(data);
    applyRadarCorrection(data, nowIdx, radar);
    data._air = air;
    data._pm25 = alignPm25(air, data.hourly.time);

    lastLoad = { data, nowIdx, at: new Date() };
    renderAll();
    if (refreshing) { // quick ✓ so a quiet refresh still shows it worked
      refreshBtn.classList.add('done');
      setTimeout(() => refreshBtn.classList.remove('done'), 1400);
    }

    loading.classList.add('hidden');
    if (content.classList.contains('hidden')) {
      content.classList.remove('hidden');
      content.classList.add('reveal'); // fade in after the placeholders
    }

    // Live map (defined in map.js) — init once the card is visible, then feed wind
    if (typeof initMap === 'function') {
      initMap();
      updateMapWind(data.current.wind_speed_10m, data.current.wind_direction_10m, data.current.wind_gusts_10m);
    }
  } catch (e) {
    console.error('Forecast load failed:', e);
    loading.classList.add('hidden');
    if (refreshing) {
      // Keep showing the last good forecast, with a note that it's not fresh
      const upd = document.getElementById('last-updated');
      upd.textContent = t('status.stale', { time: lastLoad.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) });
      upd.classList.add('stale');
    } else {
      content.classList.add('hidden');
      error.classList.remove('hidden');
    }
  } finally {
    refreshBtn.classList.remove('spinning');
    refreshBtn.removeAttribute('aria-busy');
  }
}

// Credit footer: keep the year current
document.getElementById('credit-year').textContent = bangkokNow().getFullYear();

// "Install as an app" guide. On Android/Chrome the browser hands us a real
// install prompt (beforeinstallprompt) — use it for one-tap install; everyone
// else (iPhone Safari included) gets the step-by-step modal.
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

const installModal = document.getElementById('install-modal');
document.getElementById('install-btn').addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (choice.outcome === 'accepted') return; // installed — no guide needed
  }
  installModal.classList.remove('hidden');
});
document.getElementById('install-close').addEventListener('click', () => installModal.classList.add('hidden'));
installModal.addEventListener('click', (e) => { if (e.target === installModal) installModal.classList.add('hidden'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') installModal.classList.add('hidden'); });

// PWA: register the service worker (works on https and localhost)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed:', e));
}

document.getElementById('refresh-btn').addEventListener('click', loadWeather);
loadWeather();
// Auto-refresh every 15 minutes
setInterval(loadWeather, 15 * 60 * 1000);

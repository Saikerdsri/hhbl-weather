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
  `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day` +
  `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m,uv_index,is_day,et0_fao_evapotranspiration` +
  `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max` +
  `&timezone=${encodeURIComponent(TZ)}&forecast_days=7&past_days=1`;

// Air quality: Open-Meteo's CAMS-based model (free, keyless, CORS-enabled).
// Air4Thai has real station data but sends no CORS header, so a browser page
// can't read it directly.
const AIR_URL =
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}` +
  `&current=pm2_5,pm10&hourly=pm2_5&timezone=${encodeURIComponent(TZ)}&past_days=1&forecast_days=3`;

// Thailand PCD PM2.5 bands (µg/m³, 2023 standard) — the scale and colors Thai
// riders know from Air4Thai. Penalties reflect that riders breathe hard.
const PM25_BANDS = [
  { max: 15,       key: 'v-good',    label: 'Very good',                 th: 'ดีมาก',                   color: '#3bccff', penalty: 0,
    advice: 'Clean air — ride as hard as you like.' },
  { max: 25,       key: 'good',      label: 'Good',                      th: 'ดี',                      color: '#92d050', penalty: 0,
    advice: 'Fine for all riding.' },
  { max: 37.5,     key: 'moderate',  label: 'Moderate',                  th: 'ปานกลาง',                 color: '#ffd23f', penalty: 6,
    advice: 'OK for most riders. If you\'re sensitive, ease off long hard efforts.' },
  { max: 75,       key: 'affecting', label: 'Starting to affect health', th: 'เริ่มมีผลกระทบต่อสุขภาพ', color: '#ffa200', penalty: 20,
    advice: 'Keep it short and easy — hard efforts mean breathing far more of it in.' },
  { max: Infinity, key: 'unhealthy', label: 'Affects health',            th: 'มีผลกระทบต่อสุขภาพ',      color: '#f04646', penalty: 40,
    advice: 'Skip outdoor riding today, or keep it very light.' },
];
const PM25_STANDARD = 37.5; // Thai 24-hour standard

function pm25Band(v) {
  return PM25_BANDS.find((b) => v <= b.max);
}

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

// WMO weather codes -> description + icons (day / night)
const WMO = {
  0:  ['Clear sky', '☀️', '🌙'],
  1:  ['Mainly clear', '🌤️', '🌙'],
  2:  ['Partly cloudy', '⛅', '☁️'],
  3:  ['Overcast', '☁️', '☁️'],
  // Fog emoji look wrong at small sizes (🌫️ = blank gray block on Windows,
  // 🌁 = cluttered cityscape) — show a cloud, softened by the .icon-fog blur
  45: ['Fog', '☁️', '☁️'],
  48: ['Depositing rime fog', '☁️', '☁️'],
  51: ['Light drizzle', '🌦️', '🌧️'],
  53: ['Drizzle', '🌦️', '🌧️'],
  55: ['Dense drizzle', '🌧️', '🌧️'],
  61: ['Slight rain', '🌦️', '🌧️'],
  63: ['Rain', '🌧️', '🌧️'],
  65: ['Heavy rain', '🌧️', '🌧️'],
  66: ['Freezing rain', '🌧️', '🌧️'],
  67: ['Heavy freezing rain', '🌧️', '🌧️'],
  71: ['Slight snow', '🌨️', '🌨️'],
  73: ['Snow', '🌨️', '🌨️'],
  75: ['Heavy snow', '🌨️', '🌨️'],
  77: ['Snow grains', '🌨️', '🌨️'],
  80: ['Rain showers', '🌦️', '🌧️'],
  81: ['Moderate showers', '🌧️', '🌧️'],
  82: ['Violent showers', '⛈️', '⛈️'],
  85: ['Snow showers', '🌨️', '🌨️'],
  86: ['Heavy snow showers', '🌨️', '🌨️'],
  95: ['Thunderstorm', '⛈️', '⛈️'],
  96: ['Thunderstorm + hail', '⛈️', '⛈️'],
  99: ['Thunderstorm + heavy hail', '⛈️', '⛈️'],
};

function wmoDesc(code) { return (WMO[code] || ['Unknown', '❓', '❓'])[0]; }
function wmoIcon(code, isDay) { return (WMO[code] || ['?', '❓', '❓'])[isDay ? 1 : 2]; }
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
  { max: 0.1, label: 'Dry', icon: '🛣️', penalty: 0 },
  { max: 0.8, label: 'Damp', icon: '🛣️', penalty: 8 },
  { max: 3.0, label: 'Wet', icon: '⚠️', penalty: 25 },
  { max: Infinity, label: 'Soaked', icon: '⚠️', penalty: 40 },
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

const BAND_LABEL = { great: 'Great', good: 'Good', fair: 'Fair', poor: 'Poor' };

function verdictCopy(band, h) {
  switch (band) {
    case 'great': return ['🚴', 'Great time to ride!', 'Conditions at Sky Lane look excellent. Roll out!'];
    case 'good':  return ['👍', 'Good riding conditions', 'A solid session is on — keep an eye on the sky.'];
    case 'fair':  return ['🤔', 'Rideable, but watch out', reasonText(h) || 'Conditions are mixed. Short loops recommended.'];
    default:      return ['⛔', 'Not a good time to ride', reasonText(h) || 'Sit this one out and check the next window.'];
  }
}

function reasonText(h) {
  const reasons = [];
  if (h.code >= 95) reasons.push('thunderstorms around');
  else if (h.precipProb >= 60) reasons.push(`${h.precipProb}% chance of rain`);
  else if (h.precipProb >= 35) reasons.push(`${h.precipProb}% rain chance`);
  if (h.freshRain) reasons.push('fresh rain on dry tarmac — extra slippery');
  else if ((h.wetness || 0) > 3) reasons.push('tarmac soaked — very slippery');
  else if ((h.wetness || 0) > 0.8) reasons.push('tarmac still wet from earlier rain');
  else if ((h.wetness || 0) > 0.1) reasons.push('tarmac damp in places');
  if (h.pm25 != null && h.pm25 > 25) {
    reasons.push(`PM2.5 ${Math.round(h.pm25)} µg/m³ (${pm25Band(h.pm25).label.toLowerCase()})`);
  }
  if (h.feels >= 38) reasons.push(`feels like ${Math.round(h.feels)}°C`);
  if (h.gusts >= 45) reasons.push(`gusts to ${Math.round(h.gusts)} km/h`);
  else if (h.wind >= 30) reasons.push(`windy (${Math.round(h.wind)} km/h)`);
  if (h.uv >= 8) reasons.push(`UV ${Math.round(h.uv)}`);
  if (!reasons.length) return '';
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
  if (iso === todayIso) return 'Today';
  const d = new Date(iso + 'T00:00:00');
  const tomorrow = new Date(todayIso + 'T00:00:00');
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.getTime() === tomorrow.getTime()) return 'Tomorrow';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

// ---- Rendering ----

function renderCurrent(d) {
  const c = d.current;
  document.getElementById('current-icon').textContent = wmoIcon(c.weather_code, c.is_day);
  document.getElementById('current-icon').classList.toggle('icon-fog', isFog(c.weather_code));
  document.getElementById('current-temp').textContent = `${Math.round(c.temperature_2m)}°C`;
  document.getElementById('current-desc').textContent = wmoDesc(c.weather_code);
  document.getElementById('current-feels').textContent = `Feels like ${Math.round(c.apparent_temperature)}°C`;
  document.getElementById('stat-humidity').textContent = `${c.relative_humidity_2m}%`;
  document.getElementById('stat-wind').textContent = `${Math.round(c.wind_speed_10m)} km/h (gusts ${Math.round(c.wind_gusts_10m)})`;
  document.getElementById('stat-rain').textContent = c.rain > 0 ? `${c.rain.toFixed(1)} mm` : 'None';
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
  document.getElementById('stat-pm25-band').textContent = `PM2.5 · ${band.label}`;

  document.getElementById('air-value').textContent = nowV.toFixed(1);
  const badge = document.getElementById('air-badge');
  badge.textContent = band.label;
  badge.style.setProperty('--band', band.color);
  document.getElementById('air-th').textContent = band.th;
  document.getElementById('air-advice').textContent = band.advice;

  // Next 48 hours: bar height = PM2.5, color = Thai band (redundant with height)
  const hours = [];
  for (let i = nowIdx; i < Math.min(nowIdx + 48, d._pm25.length); i++) {
    if (d._pm25[i] != null) hours.push({ t: d.hourly.time[i], v: d._pm25[i] });
  }
  const peak = hours.reduce((a, h) => (h.v > a.v ? h : a), hours[0]);
  const yMax = Math.max(45, peak.v * 1.2); // keep the 37.5 standard line in view
  const todayIso = d.hourly.time[nowIdx].slice(0, 10);
  document.getElementById('air-peak').textContent =
    `Peak ${Math.round(peak.v)} µg/m³ · ${fmtDay(peak.t.slice(0, 10), todayIso)} ${fmtHour(peak.t)}`;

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
    col.dataset.tip = `${fmtDay(h.t.slice(0, 10), todayIso)} ${fmtHour(h.t)} · ${h.v.toFixed(1)} µg/m³ · ${b.label}`;
    const bar = document.createElement('div');
    bar.className = 'air-bar';
    bar.style.height = `${Math.max(2, (h.v / yMax) * 100)}%`;
    bar.style.background = b.color;
    col.appendChild(bar);
    plot.appendChild(col);

    const tick = document.createElement('span');
    if (hr % 6 === 0) {
      tick.textContent = hr === 0
        ? new Date(h.t.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' })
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

  chart.setAttribute('aria-label',
    `PM2.5 for the next 48 hours, peaking at ${Math.round(peak.v)} micrograms per cubic metre`);

  // Legend: every band, labelled, so color is never the only cue
  document.getElementById('air-legend').innerHTML = PM25_BANDS.map((b, i) => {
    const lo = i === 0 ? 0 : PM25_BANDS[i - 1].max;
    const range = b.max === Infinity ? `>${lo}` : `${lo}–${b.max}`;
    return `<span><i style="background:${b.color}"></i>${b.label} <em>${range}</em></span>`;
  }).join('') + `<span><b class="air-std-key"></b>Thai standard <em>${PM25_STANDARD}</em></span>`;
}

function renderSurface(d, nowIdx) {
  const wet = d._wetness[nowIdx];
  const level = surfaceLevel(wet);
  document.getElementById('surface-icon').textContent = level.icon;
  document.getElementById('stat-surface').textContent = level.label;

  const detail = document.getElementById('surface-detail');
  const firstBelow = (threshold) => {
    for (let i = nowIdx + 1; i < Math.min(nowIdx + 36, d._wetness.length); i++) {
      if (d._wetness[i] <= threshold) return i;
    }
    return -1;
  };
  if (wet <= 0.1) {
    detail.textContent = 'Track surface';
  } else if (wet <= 0.8) {
    const dryIdx = firstBelow(0.1);
    detail.textContent = dryIdx > 0
      ? `Patches drying — dry ~${fmtHour(d.hourly.time[dryIdx])}`
      : 'Damp patches linger';
  } else {
    const ridableIdx = firstBelow(0.8);
    detail.textContent = ridableIdx > 0
      ? `Slippery — rideable ~${fmtHour(d.hourly.time[ridableIdx])}`
      : 'Slippery — wet for a while';
  }
  if (d._radarRain && wet > 0.1) {
    const kind = d._radarRain.heavyFrames ? 'rain' : 'light rain';
    detail.textContent += ` · radar saw ${kind} ${d._radarRain.lastRainAgoMin} min ago`;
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
    document.getElementById('verdict-title').textContent = 'Track is closed right now';
    document.getElementById('verdict-detail').textContent =
      `Sky Lane opens ${String(TRACK_OPEN).padStart(2, '0')}:00–${TRACK_CLOSE}:00. Check the ride windows below for your next session.`;
  } else {
    const [emoji, title, detail] = verdictCopy(band, h);
    el.className = `verdict v-${band}`;
    document.getElementById('verdict-emoji').textContent = emoji;
    document.getElementById('verdict-title').textContent = title;
    document.getElementById('verdict-detail').textContent = detail;
  }
  document.getElementById('score-value').textContent = score;
}

function renderHourly(d, nowIdx) {
  const container = document.getElementById('hourly');
  container.innerHTML = '';
  const end = Math.min(nowIdx + 24, d.hourly.time.length);
  for (let i = nowIdx; i < end; i++) {
    const h = hourData(d, i);
    const hr = parseInt(h.time.slice(11, 13), 10);
    const open = hr >= TRACK_OPEN && hr < TRACK_CLOSE;
    const band = scoreBand(rideScore(h));
    const cell = document.createElement('div');
    cell.className = `hour-cell h-${band}${open ? '' : ' h-closed'}`;
    cell.title = open
      ? `${BAND_LABEL[band]} · feels ${Math.round(h.feels)}°C · wind ${Math.round(h.wind)} km/h`
      : 'Track closed';
    cell.innerHTML = `
      <div class="hour-time">${i === nowIdx ? 'Now' : fmtHour(h.time)}</div>
      <div class="hour-icon${isFog(h.code) ? ' icon-fog' : ''}">${wmoIcon(h.code, h.isDay)}</div>
      <div class="hour-temp">${Math.round(h.temp)}°</div>
      <div class="hour-rain">${h.precipProb > 0 ? h.precipProb + '%' : '&nbsp;'}</div>`;
    container.appendChild(cell);
  }
}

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
      const why = reasonText(best.slots[0]) || `Avg feels-like ${Math.round(best.slots.reduce((s, x) => s + x.feels, 0) / best.slots.length)}°C, low rain risk.`;
      row.innerHTML = `
        <span class="w-day">${fmtDay(date, todayIso)}</span>
        <span class="w-time">${String(first.hr).padStart(2, '0')}:00–${String(last.hr + 1).padStart(2, '0')}:00</span>
        <span class="w-why">${why}</span>
        <span class="window-badge b-${band}">${BAND_LABEL[band]}</span>`;
    } else {
      // No good window — show the least-bad hour
      const bestSlot = slots.reduce((a, b) => (b.score > a.score ? b : a), slots[0]);
      row.innerHTML = `
        <span class="w-day">${fmtDay(date, todayIso)}</span>
        <span class="w-time">${String(bestSlot.hr).padStart(2, '0')}:00</span>
        <span class="w-why">Rough day — ${lowerFirst(reasonText(bestSlot)) || 'poor conditions all day.'} Best of a bad lot.</span>
        <span class="window-badge b-${scoreBand(bestSlot.score)}">${BAND_LABEL[scoreBand(bestSlot.score)]}</span>`;
    }
    container.appendChild(row);
    shown++;
  }

  if (!shown) {
    container.innerHTML = '<p class="no-window">No forecast slots available.</p>';
  }
}

function renderDaily(d) {
  const container = document.getElementById('daily');
  container.innerHTML = '';
  // With past_days=1 the first daily entry is yesterday — start from today
  const now = bangkokNow();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const start = Math.max(0, d.daily.time.indexOf(todayIso));
  for (let i = start; i < d.daily.time.length; i++) {
    const row = document.createElement('div');
    row.className = 'day-row';
    const code = d.daily.weather_code[i];
    row.innerHTML = `
      <span class="day-name">${fmtDay(d.daily.time[i], todayIso)}</span>
      <span class="day-icon${isFog(code) ? ' icon-fog' : ''}">${wmoIcon(code, 1)}</span>
      <span class="day-desc">${wmoDesc(code)}</span>
      <span class="day-rain">💧 ${d.daily.precipitation_probability_max[i] ?? 0}% · ${(d.daily.precipitation_sum[i] ?? 0).toFixed(1)} mm</span>
      <span class="day-temps">${Math.round(d.daily.temperature_2m_max[i])}° <span class="t-min">${Math.round(d.daily.temperature_2m_min[i])}°</span></span>`;
    container.appendChild(row);
  }
}

async function loadWeather() {
  const loading = document.getElementById('loading');
  const error = document.getElementById('error');
  const content = document.getElementById('content');
  loading.classList.remove('hidden');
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

    renderCurrent(data);
    renderSurface(data, nowIdx);
    renderAir(data, nowIdx);
    renderVerdict(data, nowIdx);
    renderHourly(data, nowIdx);
    renderRideWindows(data, nowIdx);
    renderDaily(data);

    document.getElementById('last-updated').textContent =
      'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    loading.classList.add('hidden');
    content.classList.remove('hidden');

    // Live map (defined in map.js) — init once the card is visible, then feed wind
    if (typeof initMap === 'function') {
      initMap();
      updateMapWind(data.current.wind_speed_10m, data.current.wind_direction_10m, data.current.wind_gusts_10m);
    }
  } catch (e) {
    console.error('Forecast load failed:', e);
    loading.classList.add('hidden');
    content.classList.add('hidden');
    error.classList.remove('hidden');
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

// Gold-styled SVG weather icons that replace the emoji, so they look the same
// on every phone and match the Lux theme.
//
//   wxIcon(code, isDay, { live, label })  -> SVG markup for a WMO weather code
//   wxKindIcon(kind, { live, label })     -> SVG markup for a named kind
//   wxKind(code, isDay)                   -> kind name ('sun', 'rain', ...)
//   wxEmoji(kind)                         -> matching emoji (share image text)
//
// "live" icons animate gently (rays turn, clouds drift, rain falls, lightning
// flickers). Others are drawn still. Styles: .wi in style.css.

(function () {
  // Shared gradients, defined once for the whole page.
  const DEFS = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
  <radialGradient id="wi-g-sun" cx=".4" cy=".38" r=".7"><stop offset="0" stop-color="#FFF4CC"/><stop offset=".55" stop-color="#F6CD66"/><stop offset="1" stop-color="#DB9A30"/></radialGradient>
  <linearGradient id="wi-g-moon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8E2"/><stop offset="1" stop-color="#D6CBA6"/></linearGradient>
  <linearGradient id="wi-g-cloud" gradientUnits="userSpaceOnUse" x1="0" y1="18" x2="0" y2="48"><stop offset="0" stop-color="#F6F8FB"/><stop offset="1" stop-color="#BCC5D2"/></linearGradient>
  <linearGradient id="wi-g-cloud-back" gradientUnits="userSpaceOnUse" x1="0" y1="18" x2="0" y2="48"><stop offset="0" stop-color="#C7CEDA"/><stop offset="1" stop-color="#8A94A5"/></linearGradient>
  <linearGradient id="wi-g-cloud-dark" gradientUnits="userSpaceOnUse" x1="0" y1="18" x2="0" y2="48"><stop offset="0" stop-color="#A3ACBB"/><stop offset="1" stop-color="#5E6878"/></linearGradient>
  <linearGradient id="wi-g-drop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE3FF"/><stop offset="1" stop-color="#4AA8E8"/></linearGradient>
  <linearGradient id="wi-g-bolt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF0B8"/><stop offset="1" stop-color="#F0B429"/></linearGradient>
</defs></svg>`;
  document.body.insertAdjacentHTML('afterbegin', DEFS);

  // ---- parts (64 × 64 drawing space) ----
  function sun(cx, cy, r) {
    let rays = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
      rays += `M${(cx + c * (r + 4)).toFixed(1)} ${(cy + s * (r + 4)).toFixed(1)}L${(cx + c * (r + 8.5)).toFixed(1)} ${(cy + s * (r + 8.5)).toFixed(1)}`;
    }
    return `<g class="wi-sun">
      <path class="wi-rays" d="${rays}" stroke="#F2C35C" stroke-width="3" stroke-linecap="round" fill="none"/>
      <circle class="wi-glow" cx="${cx}" cy="${cy}" r="${r + 3}" fill="#F6CD66" opacity=".22"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wi-g-sun)"/>
    </g>`;
  }
  function star(x, y, s, delay) {
    return `<path class="wi-star" style="animation-delay:${delay}s" d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z" fill="#FFF1C4"/>`;
  }
  function moon(cx, cy, R, stars = true) {
    // crescent: outer arc round the left, shallower inner arc back
    const d = `M${cx} ${cy - R}A${R} ${R} 0 0 0 ${cx} ${cy + R}A${R * 1.6} ${R * 1.6} 0 0 1 ${cx} ${cy - R}Z`;
    return `<g class="wi-moon"><path d="${d}" fill="url(#wi-g-moon)" transform="rotate(-24 ${cx} ${cy})"/>` +
      (stars ? star(cx + R + 3, cy - R + 3, 4, 0) + star(cx + R + 7, cy + 4, 2.8, 1.3) : '') + '</g>';
  }
  // A cloud is a few overlapping circles on a flat base (x 13–53.5, y 18.5–47).
  function cloud(tx, ty, s, tone = '', back = false) {
    const fill = `url(#wi-g-cloud${tone})`;
    return `<g transform="translate(${tx} ${ty}) scale(${s})"><g class="wi-cloud${back ? ' wi-cloud-back' : ''}" fill="${fill}">
      <circle cx="22" cy="38" r="9"/><circle cx="33" cy="31" r="12.5"/><circle cx="44" cy="37.5" r="9.5"/><rect x="22" y="37" width="22" height="10"/>
    </g></g>`;
  }
  function drops(xs, y0, len, width) {
    return xs.map((x, i) =>
      `<path class="wi-drop" style="animation-delay:${(-i * 0.37).toFixed(2)}s" d="M${x} ${y0}l-2 ${len}" stroke="url(#wi-g-drop)" stroke-width="${width}" stroke-linecap="round"/>`).join('');
  }
  function flakes(xs, y0) {
    return xs.map((x, i) => `<circle class="wi-flake" style="animation-delay:${(-i * 0.8).toFixed(1)}s" cx="${x}" cy="${y0 + (i % 2) * 5}" r="2.2" fill="#EEF4FF"/>`).join('');
  }
  const BOLT = '<path class="wi-bolt" d="M35 40 28 52.5h6l-4 10.5 11-14.5h-6.2l4.2-8.5z" fill="url(#wi-g-bolt)"/>';
  const FOG = [[14, 51, 46], [20, 56.5, 52], [12, 62, 40]].map(([x1, y, x2], i) =>
    `<path class="wi-fogline" style="animation-delay:${-i * 1.6}s" d="M${x1} ${y}H${x2}" stroke="#B9C2CF" stroke-width="3" stroke-linecap="round" opacity=".85"/>`).join('');

  const ART = {
    'sun': () => sun(32, 32, 11),
    'moon': () => moon(31, 33, 15),
    'sun-few': () => sun(25, 25, 10) + cloud(15, 13, 0.62),
    'moon-few': () => moon(27, 27, 13, false) + cloud(15, 14, 0.62),
    'sun-cloud': () => sun(22, 21, 9) + cloud(2, 5, 1),
    'moon-cloud': () => moon(23, 21, 11, false) + cloud(2, 5, 1),
    'cloud': () => cloud(0, 2, 1),
    'overcast': () => cloud(-7, -5, 0.86, '-back', true) + cloud(4, 6, 0.95),
    'fog': () => cloud(0, -6, 1) + FOG,
    'drizzle': () => cloud(0, -7, 1) + drops([24, 34, 44], 45, 6, 2),
    'sun-shower': () => sun(19, 17, 8) + cloud(2, -3, 1) + drops([26, 36, 46], 49, 7, 2.4),
    'rain': () => cloud(0, -7, 1) + drops([20, 29, 38, 47], 45, 8, 2.6),
    'heavy-rain': () => cloud(0, -8, 1, '-dark') + drops([17, 24, 31, 38, 45, 52], 44, 10, 2.6),
    'storm': () => cloud(0, -8, 1, '-dark') + BOLT + drops([19, 48], 44, 8, 2.4),
    'snow': () => cloud(0, -7, 1) + flakes([22, 32, 42], 47),
  };

  // WMO code -> [day kind, night kind]
  const WMO_KIND = {
    0: ['sun', 'moon'], 1: ['sun-few', 'moon-few'], 2: ['sun-cloud', 'moon-cloud'], 3: ['overcast', 'overcast'],
    45: ['fog', 'fog'], 48: ['fog', 'fog'],
    51: ['sun-shower', 'drizzle'], 53: ['drizzle', 'drizzle'], 55: ['rain', 'rain'],
    61: ['sun-shower', 'rain'], 63: ['rain', 'rain'], 65: ['heavy-rain', 'heavy-rain'],
    66: ['rain', 'rain'], 67: ['heavy-rain', 'heavy-rain'],
    71: ['snow', 'snow'], 73: ['snow', 'snow'], 75: ['snow', 'snow'], 77: ['snow', 'snow'],
    80: ['sun-shower', 'rain'], 81: ['rain', 'rain'], 82: ['storm', 'storm'],
    85: ['snow', 'snow'], 86: ['snow', 'snow'],
    95: ['storm', 'storm'], 96: ['storm', 'storm'], 99: ['storm', 'storm'],
  };
  const EMOJI = {
    'sun': '☀️', 'moon': '🌙', 'sun-few': '🌤️', 'moon-few': '🌙', 'sun-cloud': '⛅', 'moon-cloud': '☁️',
    'cloud': '☁️', 'overcast': '☁️', 'fog': '🌫️', 'drizzle': '🌧️', 'sun-shower': '🌦️', 'rain': '🌧️',
    'heavy-rain': '🌧️', 'storm': '⛈️', 'snow': '🌨️',
  };

  function wxKind(code, isDay) { return (WMO_KIND[code] || ['cloud', 'cloud'])[isDay ? 0 : 1]; }
  function wxKindIcon(kind, { live = false, label = '' } = {}) {
    const art = (ART[kind] || ART.cloud)();
    const a11y = label ? `role="img" aria-label="${String(label).replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
    return `<svg class="wi wi-${kind}${live ? ' wi-live' : ''}" viewBox="0 0 64 64" focusable="false" ${a11y}>${art}</svg>`;
  }
  function wxIcon(code, isDay, opts) { return wxKindIcon(wxKind(code, isDay), opts); }

  window.wxKind = wxKind;
  window.wxKindIcon = wxKindIcon;
  window.wxIcon = wxIcon;
  window.wxEmoji = (kind) => EMOJI[kind] || '☁️';
})();

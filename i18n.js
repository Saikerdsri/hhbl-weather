// Language support: English / ไทย.
// - Static page text: elements tagged data-i18n="key" (innerHTML), data-i18n-title
//   and data-i18n-aria. The English is the HTML itself; only Thai lives here.
// - Text built by the scripts: t('key', { vars }) — both languages below.
// Changing language fires a 'langchange' event; app.js / map.js / cam.js
// re-render from data they already have (no refetch).

const LANG_KEY = 'hhbl-lang';

let LANG = (() => {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'th' || saved === 'en') return saved;
  const prefs = navigator.languages || [navigator.language || ''];
  return prefs.some((l) => /^th\b/i.test(l || '')) ? 'th' : 'en';
})();

const STR = {
  en: {
    // header / status
    'status.updated': 'Updated {time}',
    'status.stale': "Couldn't update · data from {time}",
    'u.kmh': 'km/h',
    'u.mm': 'mm',
    'u.km': 'km',

    // weather codes (WMO)
    'wmo.0': 'Clear sky', 'wmo.1': 'Mainly clear', 'wmo.2': 'Partly cloudy', 'wmo.3': 'Overcast',
    'wmo.45': 'Fog', 'wmo.48': 'Depositing rime fog',
    'wmo.51': 'Light drizzle', 'wmo.53': 'Drizzle', 'wmo.55': 'Dense drizzle',
    'wmo.61': 'Slight rain', 'wmo.63': 'Rain', 'wmo.65': 'Heavy rain',
    'wmo.66': 'Freezing rain', 'wmo.67': 'Heavy freezing rain',
    'wmo.71': 'Slight snow', 'wmo.73': 'Snow', 'wmo.75': 'Heavy snow', 'wmo.77': 'Snow grains',
    'wmo.80': 'Rain showers', 'wmo.81': 'Moderate showers', 'wmo.82': 'Violent showers',
    'wmo.85': 'Snow showers', 'wmo.86': 'Heavy snow showers',
    'wmo.95': 'Thunderstorm', 'wmo.96': 'Thunderstorm + hail', 'wmo.99': 'Thunderstorm + heavy hail',
    'wmo.unknown': 'Unknown',

    // PM2.5 bands (Thai PCD scale)
    'pm.v-good': 'Very good', 'pm.good': 'Good', 'pm.moderate': 'Moderate',
    'pm.affecting': 'Starting to affect health', 'pm.unhealthy': 'Affects health',
    'pmAdvice.v-good': 'Clean air — ride as hard as you like.',
    'pmAdvice.good': 'Fine for all riding.',
    'pmAdvice.moderate': "OK for most riders. If you're sensitive, ease off long hard efforts.",
    'pmAdvice.affecting': 'Keep it short and easy — hard efforts mean breathing far more of it in.',
    'pmAdvice.unhealthy': 'Skip outdoor riding today, or keep it very light.',
    'air.tile': 'PM2.5 · {label}',
    'air.peak': 'Peak {v} µg/m³ · {day} {hour}',
    'air.aria': 'PM2.5 for the next 48 hours, peaking at {v} micrograms per cubic metre',
    'air.standard': 'Thai standard',

    // track surface
    'surf.dry': 'Dry', 'surf.damp': 'Damp', 'surf.wet': 'Wet', 'surf.soaked': 'Soaked',
    'surf.label': 'Track surface',
    'surf.drying': 'Patches drying — dry ~{time}',
    'surf.lingering': 'Damp patches linger',
    'surf.rideable': 'Slippery — rideable ~{time}',
    'surf.wetLong': 'Slippery — wet for a while',
    'surf.radar': ' · radar saw {kind} {min} min ago',
    'surf.radarRain': 'rain', 'surf.radarLight': 'light rain',

    // ride score bands
    'band.great': 'Great', 'band.good': 'Good', 'band.fair': 'Fair', 'band.poor': 'Poor',

    // verdict
    'v.great.title': 'Great time to ride!',
    'v.great.detail': 'Conditions at Sky Lane look excellent. Roll out!',
    'v.good.title': 'Good riding conditions',
    'v.good.detail': 'A solid session is on — keep an eye on the sky.',
    'v.fair.title': 'Rideable, but watch out',
    'v.fair.detail': 'Conditions are mixed. Short loops recommended.',
    'v.poor.title': 'Not a good time to ride',
    'v.poor.detail': 'Sit this one out and check the next window.',
    'v.closed.title': 'Track’s closed — opens {open}',
    'v.closed.next': '{when} {range} looks {band}: feels up to {feels}°, {rain}% chance of rain.',
    'when.thisMorning': 'This morning',
    'when.tomorrowMorning': 'Tomorrow morning',
    'v.great.morning': 'Perfect morning for a ride!',
    'v.great.midday': 'Great time to ride!',
    'v.great.afternoon': 'Great afternoon for a ride!',
    'v.great.evening': 'Lovely evening for a ride!',
    'v.good.morning': 'Good morning for a ride',
    'v.good.midday': 'Good time to ride',
    'v.good.afternoon': 'Good afternoon for a ride',
    'v.good.evening': 'Good evening for a ride',
    'f.dryUntil': 'dry until {time}',
    'f.betterAt': 'Better from {time}.',
    'f.dryClose': 'dry until closing time',
    'f.radarSoon': 'radar shows rain on the way — go now',
    'f.showersFrom': 'showers likely from {time}',
    'f.damp': 'a few damp patches on the tarmac',
    'f.sunset': 'sunset at {time} — lights on after',
    'f.hot': 'hot out there — take extra water',
    'f.cool': 'cool and fresh',
    'f.calm': 'barely a breath of wind',
    'f.tail': 'tailwind on the {side} side',
    'f.headStrong': 'stiff headwind on the {side} side',
    'v.closed.detail': 'Sky Lane opens {open}–{close}. Check the ride windows below for your next session.',

    // reasons
    'r.thunder': 'thunderstorms around',
    'r.rainHigh': '{p}% chance of rain',
    'r.rainMid': '{p}% rain chance',
    'r.freshRain': 'fresh rain on dry tarmac — extra slippery',
    'r.soaked': 'tarmac soaked — very slippery',
    'r.wet': 'tarmac still wet from earlier rain',
    'r.damp': 'tarmac damp in places',
    'r.pm': 'PM2.5 {v} µg/m³ ({label})',
    'r.feels': 'feels like {t}°C',
    'r.gusts': 'gusts to {g} km/h',
    'r.windy': 'windy ({w} km/h)',
    'r.uv': 'UV {u}',

    // current conditions
    'cur.feels': 'Feels like {t}°C',
    'cur.wind': '{w} km/h (gusts {g})',
    'cur.noRain': 'None',

    // hourly / days / windows
    'h.now': 'Now',
    'h.closed': 'Track closed',
    'h.title': '{band} · feels {t}°C · wind {w} km/h',
    'day.today': 'Today',
    'day.tomorrow': 'Tomorrow',
    'strip.prev': 'Scroll back',
    'strip.next': 'Scroll forward',
    'win.avg': 'Avg feels-like {t}°C, low rain risk.',
    'win.rough': 'Rough day — {why} Best of a bad lot.',
    'win.roughNone': 'poor conditions all day.',
    'win.none': 'No forecast slots available.',

    // map: radar
    'radar.loading': 'radar…',
    'radar.forecast': '{time} (forecast)',
    'radar.unavailable': 'radar unavailable',

    // map: wind along the loop
    'side.north': 'north', 'side.north-east': 'north-east', 'side.east': 'east', 'side.south-east': 'south-east',
    'side.south': 'south', 'side.south-west': 'south-west', 'side.west': 'west', 'side.north-west': 'north-west',
    'map.recenter': 'Back to the track',
    'map.twoFinger': 'Use two fingers to move the map',
    'lw.head': '<b>Headwind</b> ~{v} km/h',
    'lw.tail': '<b>Tailwind</b> ~{v} km/h',
    'lw.cross': '<b>Crosswind</b> — little push either way',
    'lw.side': ' · side gusts ~{v} km/h',
    'lw.riding': 'riding {dir}',
    'lw.calm': 'Barely any wind ({v} km/h) — no real headwind anywhere on the loop today.',
    'lw.share': '<strong>Headwind on {pct}% of the loop</strong> (wind {v} km/h from the {dir}).',
    'lw.toughest': 'Toughest: {km} km {where}, about {v} km/h in your face.',
    'lw.easiest': 'Easiest: {km} km {where}, ~{v} km/h at your back.',
    'lw.whereOne': 'on the {side} side heading {heading}',
    'lw.whereMany': 'along the {sides} sides',
    'lw.and': ' and ',

    // share image
    'share.place': 'Happy & Healthy Bike Lane · Suvarnabhumi, Bangkok',
    'share.scoreLabel': 'RIDE SCORE',
    'share.wind': 'Wind', 'share.uv': 'UV index', 'share.surface': 'Track surface',
    'share.window': 'Best ride window: {day} {time} · {band}',
    'share.live': 'Live radar, wind & hourly ride scores',
    'share.text': 'HHBL Sky Lane: {title} (ride score {score}/100). Live conditions: {url}',
    'share.making': 'Making the image…',
    'share.failed': "Couldn't share — try Save image instead.",
    'share.copied': 'Image copied — paste it into LINE or any chat.',
    'share.copyFailed': "Couldn't copy — try Save image instead.",

    // sunrise / sunset
    'sun.rise': 'Sunrise', 'sun.set': 'Sunset',
    'sun.riseShort': 'Sunrise', 'sun.setShort': 'Sunset',
    'sun.in': '{what} · in {dur}',
    'sun.tomorrow': '{what} · tomorrow',

    // rain countdown
    'nc.min': '{n} min', 'nc.h': '{h} h', 'nc.hmin': '{h} h {m} min',
    'nc.now': 'Raining at the track now',
    'nc.nowHeavy': 'Heavy rain at the track now',
    'nc.nowRadar': 'Radar shows rain over the loop — expect a wet surface.',
    'nc.nowLight': 'Light drizzle over the track',
    'nc.nowLightRadar': 'Radar shows a small, light patch over the loop — damp in places at most.',
    'nc.nowForecast': 'Rain forecast at the track now',
    'nc.easing': 'Forecast: easing around {time}.',
    'nc.showers': 'Showers', 'nc.heavyRain': 'Heavy rain',
    'nc.arriving': '{what} arriving in ~{dur}',
    'nc.anyMinute': '{what} reaching the track any minute now',
    'nc.radarDetail': 'Radar: rain {km} km to the {dir}, moving toward the track at ~{v} km/h.',
    'nc.likely': 'Rain likely in ~{dur}',
    'nc.likelyDetail': 'Forecast: from around {time} · {p}% chance.',
    'nc.radarQuiet': ' Radar shows nothing heading this way yet.',
    'nc.notHeading': 'No rain heading for the track',
    'nc.near': 'Showers {km} km to the {dir}, not moving this way.',
    'nc.nearHeavy': 'Heavy showers {km} km to the {dir}, not moving this way.',
    'nc.clear': 'No rain expected in the next 3 hours',
    'nc.clearRadar': 'Radar shows no showers within 50 km.',
    'nc.possibleRadar': 'Nothing on radar yet — but showers possible',
    'nc.possible': 'Showers possible in the next 3 hours',
    'nc.possibleDetail': 'Forecast: up to {p}% chance of a shower, though little rain is expected. Bangkok storms can pop up fast.',
    'nc.noRadar': 'Radar unavailable — forecast only.',
    'nc.srcRadar': 'radar {time}',
    'nc.srcForecast': 'forecast',

    // camera
    'cam.check': '↻ Check now',
    'cam.checking': 'Checking…',
    'cam.still': 'Still offline — ↻ try again',
  },

  th: {
    // ---- static page text (keys used in index.html) ----
    'hdr.subtitle': 'Happy &amp; Healthy Bike Lane · สุวรรณภูมิ กรุงเทพฯ',
    'hdr.loading': 'กำลังโหลด…',
    'hdr.refresh': 'รีเฟรชพยากรณ์',
    'load.text': 'กำลังโหลดพยากรณ์อากาศของเลนจักรยาน…',
    'err.text': 'โหลดพยากรณ์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง',
    'err.retry': 'ลองใหม่',
    'score.label': 'คะแนนการปั่น',
    'cur.title': 'ตอนนี้ที่สนาม',
    'stat.humidity': 'ความชื้น',
    'stat.wind': 'ลม',
    'stat.rain': 'ฝนตอนนี้',
    'stat.uv': 'ดัชนี UV',
    'stat.airTitle': 'ดูแนวโน้ม PM2.5 ใน 48 ชั่วโมง',
    'air.title': 'คุณภาพอากาศ — PM2.5 <span class="card-note">(เกณฑ์ของกรมควบคุมมลพิษ)</span>',
    'air.next48': '48 ชั่วโมงข้างหน้า <em>(สีจาง = สนามปิด)</em>',
    'air.note': 'ค่าประมาณจากแบบจำลองสำหรับพื้นที่ลาดกระบัง (Open-Meteo / CAMS) อัปเดตทุกชั่วโมง ดูค่าจากสถานีตรวจวัดจริงได้ที่ <a href="http://air4thai.pcd.go.th/" target="_blank" rel="noopener">Air4Thai</a> — สถานีที่ใกล้ที่สุด: สวนพระนคร เขตลาดกระบัง (4.7 กม.)',
    'win.title': 'ช่วงเวลาปั่นที่ดีที่สุด <span class="card-note">(สนามเปิด 06:00 – 21:00)</span>',
    'map.title': 'แผนที่สด — เรดาร์ฝนและลม <span class="card-note">(ไฮไลต์เส้นทาง HHBL)</span>',
    'map.compass': 'ทิศทางลม (ลูกศรชี้ไปทางที่ลมพัดไป)',
    'map.recenter': 'กลับไปที่สนาม',
    'map.twoFinger': 'ใช้สองนิ้วเพื่อเลื่อนแผนที่',
    'map.play': 'เล่น / หยุด ภาพเรดาร์',
    'lw.title': 'ลมตลอดเส้นทาง <span class="lw-sub">ปั่นทางเดียว ทวนเข็มนาฬิกา</span>',
    'lw.modeAria': 'สีของเส้นทาง',
    'lw.modeWind': 'ลม',
    'lw.modeRoutes': 'เส้นทาง',
    'lw.scale': '<span>ลมส่ง</span><i class="lw-bar"></i><span>ลมปะทะ</span><em>เส้นประเคลื่อนตามทิศทางการปั่น: เร็วเมื่อมีลมส่ง ช้าเมื่อเจอลมปะทะ · แตะที่เส้นทางเพื่อดูรายละเอียด</em>',
    'leg.blue': '<i class="line line-blue"></i>สกายเลน 23.5 กม.',
    'leg.purple': '<i class="line line-purple"></i>เลนสีม่วง',
    'leg.kids': '<i class="line line-kids"></i>ลู่ปั่นสำหรับเด็ก',
    'leg.bridge': '<i class="line line-bridge"></i>สกายบริดจ์',
    'leg.rain': '<i class="line line-rain"></i>กลุ่มฝน (เรดาร์)',
    'map.note': 'ภาพเมฆฝนเคลื่อนไหวจากเรดาร์ย้อนหลังราวหนึ่งชั่วโมง (มีภาพพยากรณ์ต่อท้ายเมื่อมีข้อมูล) — ดูว่ากลุ่มฝนเคลื่อนไปทางไหนเพื่อรู้ว่ามีอะไรกำลังมา เส้นลมแสดงทิศที่ลมพัดไป',
    'cam.title': 'กล้องสด — Bike Center <span class="card-note">(ภาพทางการจาก HHBL)</span>',
    'cam.videoTitle': 'กล้องสด Bike Center ของ HHBL',
    'cam.off1': '📷 กล้องของ HHBL ออฟไลน์อยู่ตอนนี้ (ปัญหาที่สตรีมของ HHBL ไม่ใช่เว็บนี้)',
    'cam.off2': 'ภาพจะกลับมาเองอัตโนมัติทันทีที่กล้องออนไลน์',
    'cam.page': 'หน้ากล้องของ HHBL ↗',
    'cam.note': 'วิธีเช็กผิวทางที่ดีที่สุด: <strong>ถ้าเห็นถนนเงาวาวหรือมีรอยเปียกเป็นหย่อมสีเข้มในกล้อง = ยังเปียกและลื่น</strong> ไม่ว่าพยากรณ์จะว่าอย่างไร ภาพจาก <a href="https://www.hhblbikelane.com/bike-center-cam/" target="_blank" rel="noopener">hhblbikelane.com</a> — ดูมุมกล้องอื่นๆ ได้ที่เว็บไซต์ของ HHBL',
    'hourly.title': '24 ชั่วโมงข้างหน้า',
    'leg.great': '<i class="dot dot-great"></i>ดีเยี่ยม',
    'leg.good': '<i class="dot dot-good"></i>ดี',
    'leg.fair': '<i class="dot dot-fair"></i>พอใช้',
    'leg.poor': '<i class="dot dot-poor"></i>ไม่เหมาะ',
    'daily.title': 'พยากรณ์ 7 วัน',
    'foot.data': 'ข้อมูลพยากรณ์จาก <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · ตำแหน่ง: สกายเลน ท่าอากาศยานสุวรรณภูมิ (13.69°N, 100.75°E)',
    'foot.score': 'คะแนนการปั่นคำนวณจากโอกาสฝนตก ปริมาณฝน ความร้อน ลม รังสี UV ฝุ่น PM2.5 เวลาเปิด-ปิดสนาม และความเปียกของผิวทางโดยประมาณ (คำนวณจากฝนที่ตกล่าสุดและสภาพการระเหย — ไม่ใช่เซนเซอร์จริง จุดที่มีร่มเงาและเส้นสีบนถนนจะลื่นนานกว่า) ดูท้องฟ้าก่อนออกปั่นทุกครั้ง 🚲',
    'foot.install': '📲 ติดตั้งเป็นแอป — ฟรี ไม่ต้องผ่าน App Store',
    'foot.privacy': 'นับจำนวนผู้เข้าชมแบบไม่ระบุตัวตนด้วย <a href="https://www.goatcounter.com/" target="_blank" rel="noopener">GoatCounter</a> — ไม่ใช้คุกกี้ ไม่เก็บข้อมูลส่วนตัว',
    'foot.rights': 'สงวนลิขสิทธิ์',
    'foot.terms': 'ใช้งานและแชร์ได้ฟรีสำหรับทุกคน กรุณาคงเครดิตนี้ไว้ — ห้ามอ้างว่าเป็นผลงานของตนเองหรือนำไปขาย',
    'foot.donate': '☕ สนับสนุนโปรเจกต์นี้',
    'modal.close': 'ปิด',
    'inst.title': 'ใช้งานเหมือนแอป',
    'inst.sub': 'เพิ่ม Sky Lane Weather ไว้บนหน้าจอโฮม — มีไอคอนของตัวเองและเปิดแบบเต็มจอ ไม่ต้องโหลดจาก App Store',
    'inst.ios1': 'เปิดเว็บนี้ใน <strong>Safari</strong>',
    'inst.ios2': 'แตะปุ่ม <strong>แชร์</strong> — รูปสี่เหลี่ยมมีลูกศรชี้ขึ้น ที่ด้านล่างของจอ',
    'inst.ios3': 'เลื่อนลงแล้วแตะ <strong>เพิ่มไปยังหน้าจอโฮม</strong>',
    'inst.ios4': 'แตะ <strong>เพิ่ม</strong> (มุมขวาบน) — ไอคอน Sky Lane จะปรากฏบนหน้าจอโฮม',
    'inst.and1': 'เปิดเว็บนี้ใน <strong>Chrome</strong>',
    'inst.and2': 'ถ้ามีแถบ <strong>ติดตั้งแอป</strong> เด้งขึ้นมา แตะได้เลย — เสร็จแล้ว',
    'inst.and3': 'หรือแตะ <strong>เมนู ⋮</strong> (มุมขวาบน) แล้วเลือก <strong>เพิ่มลงในหน้าจอหลัก</strong> / <strong>ติดตั้งแอป</strong>',
    'inst.and4': 'ยืนยัน — ไอคอน Sky Lane จะปรากฏบนหน้าจอหลัก',
    'inst.hint': 'เปิดจากหน้าจอโฮมได้ทันที แบบเต็มจอ เหมือนแอปทั่วไป',
    'don.title': 'สนับสนุน Sky Lane Weather',
    'don.sub': 'ถ้าแอปนี้เคยช่วยให้คุณไม่ต้องเปียกฝน เลี้ยงกาแฟสักแก้วก็ยินดีมาก ☕',
    'don.hint': 'สแกนด้วยแอปธนาคารหรือวอลเล็ตของคุณ',
    'don.pitch': 'ผู้สนับสนุนทุกคนจะได้รับ <strong>Ride Buddy</strong> — เพื่อนพิกเซลหนึ่งเดียวที่เกิดมาเพื่อคุณ:',
    'don.hatch': '🥚 ฟัก Ride Buddy ของฉัน',
    'don.rehatch': '↻ ฟักตัวใหม่',

    // ---- text built by the scripts ----
    'status.updated': 'อัปเดต {time}',
    'status.stale': 'อัปเดตไม่สำเร็จ · ข้อมูลเมื่อ {time}',
    'u.kmh': 'กม./ชม.',
    'u.mm': 'มม.',
    'u.km': 'กม.',

    'wmo.0': 'ท้องฟ้าแจ่มใส', 'wmo.1': 'ท้องฟ้าโปร่ง', 'wmo.2': 'มีเมฆบางส่วน', 'wmo.3': 'เมฆครึ้ม',
    'wmo.45': 'หมอก', 'wmo.48': 'หมอกเยือกแข็ง',
    'wmo.51': 'ฝนปรอยเล็กน้อย', 'wmo.53': 'ฝนปรอย', 'wmo.55': 'ฝนปรอยหนาแน่น',
    'wmo.61': 'ฝนตกเล็กน้อย', 'wmo.63': 'ฝนตก', 'wmo.65': 'ฝนตกหนัก',
    'wmo.66': 'ฝนเยือกแข็ง', 'wmo.67': 'ฝนเยือกแข็งหนัก',
    'wmo.71': 'หิมะเล็กน้อย', 'wmo.73': 'หิมะ', 'wmo.75': 'หิมะตกหนัก', 'wmo.77': 'เกล็ดหิมะ',
    'wmo.80': 'ฝนตกเป็นช่วงๆ', 'wmo.81': 'ฝนตกเป็นช่วงๆ ปานกลาง', 'wmo.82': 'ฝนตกหนักมากเป็นช่วงๆ',
    'wmo.85': 'หิมะตกเป็นช่วงๆ', 'wmo.86': 'หิมะตกหนักเป็นช่วงๆ',
    'wmo.95': 'พายุฝนฟ้าคะนอง', 'wmo.96': 'พายุฝนฟ้าคะนองและลูกเห็บ', 'wmo.99': 'พายุฝนฟ้าคะนองและลูกเห็บหนัก',
    'wmo.unknown': 'ไม่ทราบ',

    'pm.v-good': 'ดีมาก', 'pm.good': 'ดี', 'pm.moderate': 'ปานกลาง',
    'pm.affecting': 'เริ่มมีผลกระทบต่อสุขภาพ', 'pm.unhealthy': 'มีผลกระทบต่อสุขภาพ',
    'pmAdvice.v-good': 'อากาศสะอาด — ปั่นเต็มที่ได้เลย',
    'pmAdvice.good': 'ปั่นได้ทุกรูปแบบ',
    'pmAdvice.moderate': 'ปั่นได้ตามปกติ ถ้าคุณไวต่อฝุ่น ให้ลดการปั่นหนักต่อเนื่องนานๆ',
    'pmAdvice.affecting': 'ปั่นสั้นๆ เบาๆ — ยิ่งปั่นหนักยิ่งสูดฝุ่นเข้าไปมากขึ้นหลายเท่า',
    'pmAdvice.unhealthy': 'งดปั่นกลางแจ้งวันนี้ หรือปั่นเบาๆ เท่านั้น',
    'air.tile': 'PM2.5 · {label}',
    'air.peak': 'สูงสุด {v} µg/m³ · {day} {hour}',
    'air.aria': 'ค่า PM2.5 ใน 48 ชั่วโมงข้างหน้า สูงสุด {v} ไมโครกรัมต่อลูกบาศก์เมตร',
    'air.standard': 'มาตรฐานไทย',

    'surf.dry': 'แห้ง', 'surf.damp': 'ชื้น', 'surf.wet': 'เปียก', 'surf.soaked': 'เปียกโชก',
    'surf.label': 'ผิวลู่ปั่น',
    'surf.drying': 'บางจุดกำลังแห้ง — แห้งราว {time}',
    'surf.lingering': 'ยังมีจุดชื้นค้างอยู่',
    'surf.rideable': 'ลื่น — ปั่นได้ราว {time}',
    'surf.wetLong': 'ลื่น — ยังเปียกอีกพักใหญ่',
    'surf.radar': ' · เรดาร์พบ{kind}เมื่อ {min} นาทีก่อน',
    'surf.radarRain': 'ฝน', 'surf.radarLight': 'ฝนเล็กน้อย',

    'band.great': 'ดีเยี่ยม', 'band.good': 'ดี', 'band.fair': 'พอใช้', 'band.poor': 'ไม่เหมาะ',

    'v.great.title': 'เวลาดีเยี่ยมสำหรับการปั่น!',
    'v.great.detail': 'สภาพที่สกายเลนดีมาก ออกปั่นกันเลย!',
    'v.good.title': 'สภาพเหมาะกับการปั่น',
    'v.good.detail': 'ปั่นได้สบาย — แต่คอยดูท้องฟ้าไว้ด้วย',
    'v.fair.title': 'ปั่นได้ แต่ต้องระวัง',
    'v.fair.detail': 'สภาพอากาศไม่แน่นอน แนะนำให้ปั่นระยะสั้น',
    'v.poor.title': 'ยังไม่ใช่เวลาที่ดีสำหรับการปั่น',
    'v.poor.detail': 'พักก่อน แล้วดูช่วงเวลาถัดไป',
    'v.closed.title': 'สนามปิดแล้ว — เปิด {open}',
    'v.closed.next': '{when} ช่วง {range} สภาพ{band} รู้สึกร้อนสุด {feels}° โอกาสฝน {rain}%',
    'when.thisMorning': 'เช้านี้',
    'when.tomorrowMorning': 'พรุ่งนี้เช้า',
    'v.great.morning': 'เช้านี้เหมาะมากสำหรับการปั่น!',
    'v.great.midday': 'เวลาดีเยี่ยมสำหรับการปั่น!',
    'v.great.afternoon': 'บ่ายนี้ปั่นได้ดีเยี่ยม!',
    'v.great.evening': 'เย็นนี้ปั่นได้ดีเยี่ยม!',
    'v.good.morning': 'เช้านี้ปั่นได้ดี',
    'v.good.midday': 'สภาพเหมาะกับการปั่น',
    'v.good.afternoon': 'บ่ายนี้ปั่นได้ดี',
    'v.good.evening': 'เย็นนี้ปั่นได้ดี',
    'f.dryUntil': 'ไม่มีฝนจนถึง {time}',
    'f.betterAt': 'ดีขึ้นตั้งแต่ {time}',
    'f.dryClose': 'ไม่มีฝนจนสนามปิด',
    'f.radarSoon': 'เรดาร์เห็นฝนกำลังมา รีบออกปั่นเลย',
    'f.showersFrom': 'อาจมีฝนตั้งแต่ {time}',
    'f.damp': 'ผิวทางยังชื้นบางจุด',
    'f.sunset': 'พระอาทิตย์ตก {time} เปิดไฟหลังจากนั้น',
    'f.hot': 'อากาศร้อน พกน้ำเพิ่ม',
    'f.cool': 'อากาศเย็นสบาย',
    'f.calm': 'ลมสงบ',
    'f.tail': 'ลมส่งฝั่ง{side}',
    'f.headStrong': 'ลมปะทะแรงฝั่ง{side}',
    'v.closed.detail': 'สกายเลนเปิด {open}–{close} ดูช่วงเวลาปั่นด้านล่างสำหรับรอบถัดไปของคุณ',

    'r.thunder': 'มีพายุฝนฟ้าคะนอง',
    'r.rainHigh': 'โอกาสฝนตก {p}%',
    'r.rainMid': 'โอกาสฝน {p}%',
    'r.freshRain': 'ฝนเพิ่งตกบนถนนแห้ง — ลื่นเป็นพิเศษ',
    'r.soaked': 'ผิวทางเปียกโชก — ลื่นมาก',
    'r.wet': 'ผิวทางยังเปียกจากฝนก่อนหน้า',
    'r.damp': 'ผิวทางชื้นเป็นบางจุด',
    'r.pm': 'PM2.5 {v} µg/m³ ({label})',
    'r.feels': 'รู้สึกเหมือน {t}°C',
    'r.gusts': 'ลมกระโชกถึง {g} กม./ชม.',
    'r.windy': 'ลมแรง ({w} กม./ชม.)',
    'r.uv': 'UV {u}',

    'cur.feels': 'รู้สึกเหมือน {t}°C',
    'cur.wind': '{w} กม./ชม. (กระโชก {g})',
    'cur.noRain': 'ไม่มี',

    'h.now': 'ตอนนี้',
    'h.closed': 'สนามปิด',
    'h.title': '{band} · รู้สึก {t}°C · ลม {w} กม./ชม.',
    'day.today': 'วันนี้',
    'day.tomorrow': 'พรุ่งนี้',
    'strip.prev': 'เลื่อนกลับ',
    'strip.next': 'เลื่อนไปข้างหน้า',
    'win.avg': 'อุณหภูมิที่รู้สึกเฉลี่ย {t}°C ความเสี่ยงฝนต่ำ',
    'win.rough': 'วันนี้สภาพไม่ค่อยดี — {why} · ช่วงนี้ดีที่สุดของวันแล้ว',
    'win.roughNone': 'สภาพไม่ดีทั้งวัน',
    'win.none': 'ไม่มีข้อมูลพยากรณ์',

    'radar.loading': 'เรดาร์…',
    'radar.forecast': '{time} (พยากรณ์)',
    'radar.unavailable': 'เรดาร์ไม่พร้อมใช้งาน',

    'side.north': 'เหนือ', 'side.north-east': 'ตะวันออกเฉียงเหนือ', 'side.east': 'ตะวันออก',
    'side.south-east': 'ตะวันออกเฉียงใต้', 'side.south': 'ใต้', 'side.south-west': 'ตะวันตกเฉียงใต้',
    'side.west': 'ตะวันตก', 'side.north-west': 'ตะวันตกเฉียงเหนือ',
    'lw.head': '<b>ลมปะทะ</b> ~{v} กม./ชม.',
    'lw.tail': '<b>ลมส่ง</b> ~{v} กม./ชม.',
    'lw.cross': '<b>ลมขวาง</b> — แทบไม่ช่วยและไม่ต้าน',
    'lw.side': ' · ลมด้านข้าง ~{v} กม./ชม.',
    'lw.riding': 'ปั่นมุ่งหน้าทิศ{dir}',
    'lw.calm': 'ลมแทบไม่มี ({v} กม./ชม.) — วันนี้ไม่มีลมปะทะจริงจังตลอดเส้นทาง',
    'lw.share': '<strong>ลมปะทะ {pct}% ของเส้นทาง</strong> (ลม {v} กม./ชม. จากทิศ{dir})',
    'lw.toughest': 'หนักสุด: {km} กม. {where} ลมปะทะหน้าราว {v} กม./ชม.',
    'lw.easiest': 'สบายสุด: {km} กม. {where} ลมส่งหลังราว {v} กม./ชม.',
    'lw.whereOne': 'ฝั่ง{side} มุ่งหน้าทิศ{heading}',
    'lw.whereMany': 'ช่วงฝั่ง{sides}',
    'lw.and': 'และฝั่ง',

    // share image — static (index.html)
    'share.btn': '📤 แชร์สภาพสนามวันนี้',
    'share.title': 'แชร์สภาพสนามวันนี้',
    'share.sub': 'ส่งให้กลุ่มปั่นจักรยานทาง LINE, Facebook หรือที่อื่นๆ',
    'share.alt': 'ผลประเมินการปั่นวันนี้ที่สกายเลน HHBL',
    'share.go': '📤 แชร์…',
    'share.save': '⬇ บันทึกรูป',
    'share.copy': '⧉ คัดลอกรูป',
    // share image — generated
    'share.place': 'Happy & Healthy Bike Lane · สุวรรณภูมิ กรุงเทพฯ',
    'share.scoreLabel': 'คะแนนการปั่น',
    'share.wind': 'ลม', 'share.uv': 'ดัชนี UV', 'share.surface': 'ผิวทาง',
    'share.window': 'ช่วงปั่นที่ดีที่สุด: {day} {time} · {band}',
    'share.live': 'เรดาร์สด ลม และคะแนนการปั่นรายชั่วโมง',
    'share.text': 'สกายเลน HHBL: {title} (คะแนนการปั่น {score}/100) ดูสภาพสด: {url}',
    'share.making': 'กำลังสร้างรูป…',
    'share.failed': 'แชร์ไม่สำเร็จ — ลองกดบันทึกรูปแทน',
    'share.copied': 'คัดลอกรูปแล้ว — วางใน LINE หรือแชทใดก็ได้',
    'share.copyFailed': 'คัดลอกไม่สำเร็จ — ลองกดบันทึกรูปแทน',

    'sun.rise': 'พระอาทิตย์ขึ้น', 'sun.set': 'พระอาทิตย์ตก',
    'sun.riseShort': 'อาทิตย์ขึ้น', 'sun.setShort': 'อาทิตย์ตก',
    'sun.in': '{what} · อีก {dur}',
    'sun.tomorrow': '{what} · พรุ่งนี้',

    'nc.min': '{n} นาที', 'nc.h': '{h} ชม.', 'nc.hmin': '{h} ชม. {m} นาที',
    'nc.now': 'ฝนกำลังตกที่สนาม',
    'nc.nowHeavy': 'ฝนตกหนักที่สนามตอนนี้',
    'nc.nowRadar': 'เรดาร์พบฝนเหนือเส้นทาง — พื้นจะเปียก',
    'nc.nowLight': 'มีฝนปรอยเล็กน้อยเหนือสนาม',
    'nc.nowLightRadar': 'เรดาร์พบกลุ่มฝนเล็กๆ เบาๆ เหนือเส้นทาง — พื้นอาจชื้นบางจุด',
    'nc.nowForecast': 'พยากรณ์ว่าฝนกำลังตกที่สนาม',
    'nc.easing': 'พยากรณ์: ฝนน่าจะซาลงราว {time} น.',
    'nc.showers': 'ฝน', 'nc.heavyRain': 'ฝนหนัก',
    'nc.arriving': '{what}จะมาถึงในอีก ~{dur}',
    'nc.anyMinute': '{what}ใกล้ถึงสนามแล้ว อีกไม่กี่นาที',
    'nc.radarDetail': 'เรดาร์: กลุ่มฝนห่างไป {km} กม. ทางทิศ{dir} เคลื่อนเข้าหาสนาม ~{v} กม./ชม.',
    'nc.likely': 'มีแนวโน้มฝนตกในอีก ~{dur}',
    'nc.likelyDetail': 'พยากรณ์: เริ่มราว {time} น. · โอกาส {p}%',
    'nc.radarQuiet': ' · เรดาร์ยังไม่พบฝนเคลื่อนเข้ามา',
    'nc.notHeading': 'ยังไม่มีฝนมุ่งหน้ามาที่สนาม',
    'nc.near': 'มีฝนห่างไป {km} กม. ทางทิศ{dir} แต่ไม่ได้เคลื่อนมาทางนี้',
    'nc.nearHeavy': 'มีฝนหนักห่างไป {km} กม. ทางทิศ{dir} แต่ไม่ได้เคลื่อนมาทางนี้',
    'nc.clear': 'ไม่มีฝนใน 3 ชั่วโมงข้างหน้า',
    'nc.clearRadar': 'เรดาร์ไม่พบฝนในรัศมี 50 กม.',
    'nc.possibleRadar': 'เรดาร์ยังไม่พบฝน แต่อาจมีฝนเป็นช่วงๆ',
    'nc.possible': 'อาจมีฝนใน 3 ชั่วโมงข้างหน้า',
    'nc.possibleDetail': 'พยากรณ์: โอกาสฝนสูงสุด {p}% แต่ปริมาณน้อย — ฝนกรุงเทพฯ ก่อตัวได้เร็ว',
    'nc.noRadar': 'เรดาร์ไม่พร้อมใช้งาน — ใช้ข้อมูลพยากรณ์เท่านั้น',
    'nc.srcRadar': 'เรดาร์ {time} น.',
    'nc.srcForecast': 'พยากรณ์',

    'cam.check': '↻ ตรวจสอบตอนนี้',
    'cam.checking': 'กำลังตรวจสอบ…',
    'cam.still': 'ยังออฟไลน์ — ↻ ลองอีกครั้ง',
  },
};

// Minutes → "25 min" / "1 h 20 min" (or Thai equivalents)
function fmtDuration(min) {
  if (min < 60) return t('nc.min', { n: min });
  const h = Math.floor(min / 60), m = min % 60;
  return m ? t('nc.hmin', { h, m }) : t('nc.h', { h });
}

function t(key, vars) {
  let s = STR[LANG][key];
  if (s == null) s = STR.en[key];
  if (s == null) return key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return s;
}

function dateLocale() { return LANG === 'th' ? 'th-TH' : 'en-GB'; }

function applyStaticI18n() {
  document.documentElement.lang = LANG;
  const swap = (attr, get, set) => {
    document.querySelectorAll(`[${attr}]`).forEach((el) => {
      if (el._i18nEn == null) el._i18nEn = {};
      if (el._i18nEn[attr] == null) el._i18nEn[attr] = get(el);
      const th = STR.th[el.getAttribute(attr)];
      set(el, LANG === 'th' && th != null ? th : el._i18nEn[attr]);
    });
  };
  swap('data-i18n', (el) => el.innerHTML, (el, v) => { el.innerHTML = v; });
  swap('data-i18n-title', (el) => el.getAttribute('title') || '', (el, v) => el.setAttribute('title', v));
  swap('data-i18n-aria', (el) => el.getAttribute('aria-label') || '', (el, v) => el.setAttribute('aria-label', v));
  swap('data-i18n-alt', (el) => el.getAttribute('alt') || '', (el, v) => el.setAttribute('alt', v));
  document.querySelectorAll('.lang-toggle [data-lang]').forEach((b) => {
    const on = b.dataset.lang === LANG;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
}

function setLang(lang) {
  if (lang === LANG) return;
  LANG = lang;
  localStorage.setItem(LANG_KEY, lang);
  applyStaticI18n();
  document.dispatchEvent(new CustomEvent('langchange'));
}

document.querySelectorAll('.lang-toggle [data-lang]').forEach((b) => {
  b.addEventListener('click', () => setLang(b.dataset.lang));
});
applyStaticI18n();

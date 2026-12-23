// /api/weather: what it is like outside right now where the forest keeps its weather (Kessler Plaza, Oak Cliff, Dallas; the spot is rounded to about a kilometer).
//   GET -> { at, tempF, cloud, rain, snow, fog, windMph, gustMph, windFromDeg, thunder, storm:{bearing, km, strength, etaMin, severe, movingFromDeg, movingKt} | null, summary, live:true, sources }
// Built from what is OBSERVED, because forecast models miss storms: the latest reports of the airfields around Dallas (which say "thunderstorm", "thunderstorm in the vicinity"
// and "lightning distant north"), the Weather Service's active storm warnings (which carry each storm's tracked position and motion), and a model only to fill gaps.
// The same shape as an entry of world/weather, so the page and the brain read it alike. Cached for a minute.
import { json } from './notes.js';
export const HOME = { lat: 32.74, lon: -96.86 };
const UA = 'tokensforest.com (weather for a small art site; actrask on GitHub)';
const ST = { KRBD: [32.681, -96.868], KDAL: [32.847, -96.852], KGPM: [32.699, -97.047], KLNC: [32.578, -96.719], KDFW: [32.897, -97.038], KADS: [32.969, -96.836], KGKY: [32.664, -97.094], KHQZ: [32.747, -96.530],
  KJWY: [32.458, -96.912], KAFW: [32.987, -97.319], KFTW: [32.820, -97.362], KTKI: [33.178, -96.590], KDTO: [33.201, -97.198], KTRL: [32.709, -96.267] };
const R = Math.PI / 180, c01 = v => Math.max(0, Math.min(1, v));
export function polar(lat, lon) { const dy = (lat - HOME.lat) * 111.2, dx = (lon - HOME.lon) * 111.2 * Math.cos(HOME.lat * R); return { km: Math.hypot(dx, dy), bearing: (Math.atan2(dx, dy) / R + 360) % 360, dx, dy }; }
const DIRS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
export const compass = b => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
// "NE-S" (clockwise from northeast round to south), "N AND W", "ALQDS": the middle of what is named, or null for all around
export function dirsMid(txt) { if (!txt || /ALQDS|OHD/.test(txt)) return null; let sx = 0, sy = 0, n = 0;
  for (const part of txt.split(/\s+AND\s+|\s+/)) { const ab = part.split('-').filter(x => x in DIRS); if (!ab.length) continue; let a = DIRS[ab[0]], b = DIRS[ab[ab.length - 1]]; if (b < a) b += 360; const m = (a + b) / 2; sx += Math.sin(m * R); sy += Math.cos(m * R); n++; }
  return n ? (Math.atan2(sx, sy) / R + 360) % 360 : null; }
async function get(url, ms = 6000) { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/geo+json, application/json' }, signal: ac.signal }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; } finally { clearTimeout(t); } }
const COVER = { SKC: 0, CLR: 0, FEW: 0.2, SCT: 0.45, BKN: 0.8, OVC: 1, VV: 1 };
export function readStation(id, p, now) { if (!p || !p.timestamp) return null; const age = (now - Date.parse(p.timestamp)) / 60000; if (!(age < 100)) return null;
  const pos = polar(ST[id][0], ST[id][1]), pw = p.presentWeather || [], raw = String(p.rawMessage || ''), txt = String(p.textDescription || '');
  const has = re => pw.some(w => re.test(String(w.weather || ''))) || re.test(txt.toLowerCase());
  const ts = pw.some(w => /thunder/.test(String(w.weather || '')) && !w.inVicinity) || /\bTS(RA|GR|SN)?\b/.test(raw.split(' RMK')[0]) || (/thunder/i.test(txt) && !pw.some(w => w.inVicinity));
  const vcts = !ts && (pw.some(w => /thunder/.test(String(w.weather || '')) && w.inVicinity) || /\bVCTS\b/.test(raw));
  const inten = re => { const w = pw.find(x => re.test(String(x.weather || '')) && !x.inVicinity); if (!w) return re.test(txt.toLowerCase()) ? (/heavy/i.test(txt) ? 0.85 : /light/i.test(txt) ? 0.25 : 0.5) : 0; return w.intensity === 'heavy' ? 0.85 : w.intensity === 'light' ? 0.25 : 0.5; };
  const rain = inten(/rain|drizzle|shower/), snow = inten(/snow|ice|sleet/), vis = p.visibility && p.visibility.value;
  const fog = (rain + snow < 0.05 && (has(/fog|mist/) || (vis != null && vis < 3000))) ? c01(1 - (vis == null ? 1500 : vis) / 4000) : 0;
  const layers = p.cloudLayers || []; let cloud = null; for (const l of layers) if (l.amount in COVER) cloud = Math.max(cloud == null ? 0 : cloud, COVER[l.amount]);
  const cb = /\d{3}CB\b|\bCB\b/.test(raw);
  let ltg = null; const m = /\bLTG[A-Z]*\s+(?:(DSNT|VC|OHD)\s+)?((?:ALQDS|OHD|[NSEW]{1,3})(?:-[NSEW]{1,3})*(?:\s+AND\s+[NSEW]{1,3}(?:-[NSEW]{1,3})*)*)?/.exec(raw.split(' RMK')[1] || '');
  if (m) ltg = { far: m[1] === 'DSNT', mid: dirsMid(m[2] || '') };
  const num = v => (v && typeof v.value === 'number') ? v.value : null, tc = num(p.temperature), wk = num(p.windSpeed), gk = num(p.windGust);
  return { id, km: pos.km, bearing: pos.bearing, age, ts, vcts, rain, snow, fog, cloud, cb, ltg, tempF: tc == null ? null : tc * 9 / 5 + 32, windMph: wk == null ? null : wk * 0.6214, gustMph: gk == null ? null : gk * 0.6214, windFromDeg: num(p.windDirection), text: txt }; }
// a warning's tracked storm: "2026-12-23T03:11:00-00:00...storm...273DEG...32KT...33.79,-96.35 32.92,-96.88"
export function readMotion(s) { const m = /(\d{1,3})DEG\.\.\.(\d{1,3})KT\.\.\.([\d\s.,-]+)/.exec(String(s || '')); if (!m) return null;
  const pts = (m[3].match(/-?\d+\.\d+,-?\d+\.\d+/g) || []).map(x => x.split(',').map(Number)); if (!pts.length) return null; return { fromDeg: +m[1], kt: +m[2], pts }; }
function nearestOnLine(pts) { let best = null; const P = pts.map(p => polar(p[0], p[1]));
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[Math.min(i + 1, P.length - 1)], vx = b.dx - a.dx, vy = b.dy - a.dy, L2 = vx * vx + vy * vy, t = L2 ? c01(-(a.dx * vx + a.dy * vy) / L2) : 0, x = a.dx + vx * t, y = a.dy + vy * t, km = Math.hypot(x, y);
    if (!best || km < best.km) best = { km, bearing: (Math.atan2(x, y) / R + 360) % 360, dx: x, dy: y }; } return best; }
function inside(poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > HOME.lat) !== (yj > HOME.lat)) && (HOME.lon < (xj - xi) * (HOME.lat - yi) / (yj - yi) + xi)) c = !c; } return c; }
export function build(stations, alerts, model, now) {
  const S = stations.filter(Boolean).sort((a, b) => a.km - b.km), first = k => { const s = S.find(x => x[k] != null); return s ? s[k] : null; };
  const near = S.filter(s => s.km < 16), cur = (model && model.current) || {};
  let tempF = first('tempF'), windMph = first('windMph'), windFromDeg = first('windFromDeg'), gustMph = near.reduce((m, s) => Math.max(m, s.gustMph || 0), 0) || null, cloud = first('cloud');
  if (tempF == null && typeof cur.temperature_2m === 'number') tempF = cur.temperature_2m; if (windMph == null && typeof cur.wind_speed_10m === 'number') windMph = cur.wind_speed_10m; if (windFromDeg == null && typeof cur.wind_direction_10m === 'number') windFromDeg = cur.wind_direction_10m;
  const mCloud = typeof cur.cloud_cover === 'number' ? cur.cloud_cover / 100 : null; cloud = cloud == null ? (mCloud == null ? 0.3 : mCloud) : Math.max(cloud, (mCloud || 0) * 0.6);
  const mmh = typeof cur.precipitation === 'number' ? cur.precipitation * 4 : 0, cold = tempF != null && tempF <= 33;
  const close = S.filter(s => s.km < 9), mx = (L, k) => L.reduce((m, s) => Math.max(m, s[k]), 0);   // what falls HERE: the closest fields say; the model's rain counts only when none of them reported (a storm 12 km off is pouring on Love Field, not on Kessler)
  let rain = close.length ? mx(close, 'rain') : (cold ? 0 : c01(mmh / 8) * 0.9), snow = close.length ? mx(close, 'snow') : (cold ? c01(mmh / 4) : 0), fog = mx(close.length ? close : near, 'fog');
  // every sign of a storm, as a place: the nearest one is "the storm"
  const C = [];
  for (const s of S) { if (s.ts) C.push({ km: s.km, bearing: s.bearing, why: s.id + ' thunderstorm' }); else if (s.vcts) C.push({ km: s.km + 6, bearing: s.bearing, why: s.id + ' thunderstorm in the vicinity' });
    if (s.ltg && s.km < 30) { const far = s.ltg.far ? 32 : 12; if (s.ltg.mid == null) C.push({ km: s.km + far * 0.6, bearing: s.bearing, why: s.id + ' lightning all around' }); else { const x = s.km * Math.sin(s.bearing * R) + far * Math.sin(s.ltg.mid * R), y = s.km * Math.cos(s.bearing * R) + far * Math.cos(s.ltg.mid * R); C.push({ km: Math.hypot(x, y), bearing: (Math.atan2(x, y) / R + 360) % 360, why: s.id + ' lightning ' + (s.ltg.far ? 'distant ' : '') + compass(s.ltg.mid) }); } } }
  let warned = false, warnName = null;
  for (const f of ((alerts && alerts.features) || [])) { const p = f.properties || {}, ev = String(p.event || ''); if (!/Thunderstorm|Tornado|Special Weather Statement/i.test(ev)) continue; if (p.expires && Date.parse(p.expires) < now) continue;
    const mo = readMotion(((p.parameters || {}).eventMotionDescription || [])[0]), g = f.geometry, sev = /Warning/i.test(ev);
    if (g && g.type === 'Polygon' && g.coordinates && g.coordinates[0] && inside(g.coordinates[0]) && (sev || mo)) { warned = warned || sev; warnName = warnName || ev; }
    if (mo) { const n = nearestOnLine(mo.pts); if (n && n.km < 160) { const tw = (mo.fromDeg + 180) * R, vx = Math.sin(tw) * mo.kt * 1.852, vy = Math.cos(tw) * mo.kt * 1.852, closing = n.km > 0.5 ? -(n.dx * vx + n.dy * vy) / n.km : 0;
        C.push({ km: n.km, bearing: n.bearing, why: ev, severe: sev, movingFromDeg: mo.fromDeg, movingKt: mo.kt, etaMin: closing > 8 ? Math.round(n.km / closing * 60) : null }); } } }
  C.sort((a, b) => a.km - b.km); const top = C[0] || null, mv = C.find(c => c.movingKt != null && (!top || Math.abs(c.km - top.km) < 30)) || null;
  const here = S.some(s => s.ts && s.km < 8) || (warned && rain > 0.2) || !!(top && top.km < 7);   // (a station says 'thunderstorm' when it hears thunder: a storm within a few miles of IT, so only the closest fields count as 'here')
  let storm = null; if (top) { storm = { bearing: Math.round(top.bearing), km: Math.round(top.km * 10) / 10, strength: +c01(1 - (top.km - 5) / 95).toFixed(2), severe: !!(top.severe || warned || C.some(c => c.severe && c.km < top.km + 25)), why: top.why };
    if (mv) { storm.movingFromDeg = mv.movingFromDeg; storm.movingKt = mv.movingKt; if (mv.etaMin != null) storm.etaMin = mv.etaMin; } }
  if (here) { cloud = Math.max(cloud, 0.9); rain = Math.max(rain, near.some(s => s.ts && s.rain > 0) ? 0.6 : rain); }
  else if (storm) cloud = Math.max(cloud, 0.85 * c01(1 - (storm.km - 6) / 30));   // its anvil spreads overhead well before it arrives
  const thunder = !!here;
  const sky = snow > 0.05 ? (snow > 0.5 ? 'snow' : 'flurries') : rain > 0.05 ? (thunder ? 'thunderstorm' : rain > 0.6 ? 'heavy rain' : rain > 0.25 ? 'rain' : 'light rain') : thunder ? 'thunder and lightning overhead, no rain yet' : fog > 0.35 ? 'fog' : cloud > 0.8 ? 'overcast' : cloud > 0.45 ? 'mostly cloudy' : cloud > 0.2 ? 'partly cloudy' : 'clear';
  let summary = (tempF != null ? Math.round(tempF) + '\u00b0F, ' : '') + sky + (windMph != null ? ', wind ' + Math.round(windMph) + ' mph' + (windFromDeg != null ? ' from the ' + compass(windFromDeg) : '') + (gustMph && gustMph > windMph + 8 ? ' gusting ' + Math.round(gustMph) : '') : '') + '.';
  if (storm && !thunder) summary += ' A ' + (storm.severe ? 'severe ' : '') + 'thunderstorm is about ' + Math.max(1, Math.round(storm.km * 0.621)) + ' miles to the ' + compass(storm.bearing) + (storm.movingFromDeg != null ? ', moving ' + compass(storm.movingFromDeg + 180) : '') + (storm.etaMin != null && storm.etaMin < 120 ? ', here in about ' + storm.etaMin + ' minutes' : '') + '; lightning shows on that horizon.';
  else if (thunder && storm && storm.severe) summary += ' A severe thunderstorm warning is in effect.';
  const r2 = v => v == null ? null : Math.round(v * 100) / 100;
  return { at: new Date(now).toISOString(), location: 'Kessler Plaza, Dallas, TX', tempF: tempF == null ? null : Math.round(tempF * 10) / 10, cloud: r2(c01(cloud)), rain: r2(c01(rain)), snow: r2(c01(snow)), fog: r2(c01(fog)), windMph: windMph == null ? null : Math.round(windMph), gustMph: gustMph == null ? null : Math.round(gustMph), windFromDeg,
    thunder, storm, summary, live: true, sources: { stations: S.map(s => s.id + (s.ts ? ':TS' : s.vcts ? ':VCTS' : '') + (s.ltg ? ':LTG' : '')), signs: C.slice(0, 6).map(c => Math.round(c.km) + 'km ' + compass(c.bearing) + ' ' + c.why), warned: warnName, model: !!model } };
}
export async function liveWeather() {
  const now = Date.now(), ids = Object.keys(ST);
  const [alerts, model, ...obs] = await Promise.all([
    get('https://api.weather.gov/alerts/active?area=TX&event=' + encodeURIComponent('Severe Thunderstorm Warning,Tornado Warning,Special Weather Statement')),
    get('https://api.open-meteo.com/v1/forecast?latitude=' + HOME.lat + '&longitude=' + HOME.lon + '&current=temperature_2m,cloud_cover,precipitation,weather_code,wind_speed_10m,wind_direction_10m&temperature_unit=fahrenheit&wind_speed_unit=mph'),
    ...ids.map(id => get('https://api.weather.gov/stations/' + id + '/observations/latest'))]);
  const stations = obs.map((o, i) => readStation(ids[i], o && o.properties, now));
  if (!stations.some(Boolean) && !model) return null;
  return build(stations, alerts, model, now);
}
export async function onRequestGet({ request, waitUntil }) {
  const key = new Request(new URL('/api/weather?v=2', request.url).toString()), cache = caches.default;
  let hit = await cache.match(key); if (hit) return hit;
  const w = await liveWeather(); if (!w) return json({ error: 'No weather just now.' }, 503);
  const res = new Response(JSON.stringify(w), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' } });
  waitUntil(cache.put(key, res.clone())); return res;
}

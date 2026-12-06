// /api/world/patch: the hourly brain keeps the public world's "right now" current between Cam's full syncs.
//   POST (brain, header X-Forest-Sync) { at, docs: { "world/state": {...}, "gage/state": {...}, "world/weather": { log:[entries] }, "world/features": { items:[...] } } }
//   world/state and gage/state: the fields sent replace those fields (place, mood, needs, needsAt, plan, tick, lastTick...); the rest (threads etc.) is kept.
//   world/weather: entries are added to the log by their "at" (no duplicates, newest 48 kept). world/features: items replace the list when sent.
// Only these four docs can be patched; everything else still comes from "Sync to tokensforest.com" in the Claude artifact.
import { isSync, json } from '../notes.js';

const STATE = new Set(['place', 'mood', 'needs', 'needsAt', 'plan', 'tick', 'lastTick', 'known', 'hobbies']);
export async function onRequestPost({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  if (!isSync(request, env)) return json({ error: 'Private.' }, 403);
  let b; try { b = await request.json(); } catch (e) { return json({ error: 'Bad request.' }, 400); }
  const raw = await env.PHOTO_KV.get('world:snapshot'); if (!raw) return json({ error: 'No synced world yet.' }, 404);
  const w = JSON.parse(raw), d = w.docs || (w.docs = {}), p = (b && b.docs) || {}, done = [];
  for (const k of ['world/state', 'gage/state']) {
    const v = p[k]; if (!v || typeof v !== 'object') continue;
    const cur = d[k] || (d[k] = {}); for (const f of Object.keys(v)) if (STATE.has(f)) cur[f] = v[f]; done.push(k);
  }
  const wx = p['world/weather'];
  if (wx && Array.isArray(wx.log)) {
    const cur = d['world/weather'] || (d['world/weather'] = { location: 'Dallas, TX', log: [] }), have = new Set((cur.log || []).map(e => e.at));
    cur.log = (cur.log || []).concat(wx.log.filter(e => e && e.at && !have.has(e.at))).sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-48);
    cur.updatedAt = new Date().toISOString(); done.push('world/weather');
  }
  const ft = p['world/features'];
  if (ft && Array.isArray(ft.items)) { d['world/features'] = Object.assign(d['world/features'] || {}, { items: ft.items }); done.push('world/features'); }
  w.patchedAt = new Date().toISOString(); if (b.at) w.liveAt = String(b.at).slice(0, 40);
  await env.PHOTO_KV.put('world:snapshot', JSON.stringify(w));
  return json({ ok: true, patched: done });
}

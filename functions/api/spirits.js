// /api/spirits: Cam's visits to Gage's camp in the headset ("Into the Forest"), where he comes as a spirit of the forest.
//   POST (owner, header X-Forest-Admin): one visit, sent every minute while it lasts and once at the end (same id: it is updated in place)
//   GET  (owner or brain): { visits: [...] }  ?unseen=1 gives only those the brain has not written about yet
//   POST (brain, header X-Forest-Sync): { seen: [ids] } marks visits as written about
//   GET  ?tracks=1 (anyone): [{ id, start, last, n }], the visits whose path through the forest was kept
//   GET  ?track=<id> (anyone): { id, start, upm, pts: [[tenths of a second since start, head x,y,z, hand x,y,z, hand x,y,z], ...] } in the forest's own measure,
//        so the page can draw the spirit's glow where it was when that hour is played back. Paths hold no more than where the glow was in the forest.
// Only the maker's devices can log a visit: strangers in headsets are never sent to Gage. Storage: PHOTO_KV, 'spirit:<id>', kept 60 days.
import { isOwner, isSync, json } from './notes.js';

const TTL = 60*60*24*60;
async function all(env) {
  const r = await env.PHOTO_KV.list({ prefix: 'spirit:', limit: 200 }), out = [];
  for (const k of r.keys) { const v = await env.PHOTO_KV.get(k.name, { type: 'json' }); if (v) out.push(v); }
  return out.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}
export async function onRequestGet({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  const q = new URL(request.url).searchParams;
  if (q.get('tracks')) return json({ tracks: (await env.PHOTO_KV.get('stracks:index', { type: 'json' })) || [] });
  if (q.get('track')) { const tr = await env.PHOTO_KV.get('strack:' + String(q.get('track')).replace(/[^\w-]/g, '').slice(0, 40), { type: 'json' }); return tr ? json(tr) : json({ error: 'No such path.' }, 404); }
  if (!isOwner(request, env) && !isSync(request, env)) return json({ error: 'Private.' }, 403);
  const unseen = new URL(request.url).searchParams.get('unseen');
  let v = await all(env); if (unseen) v = v.filter(x => !x.seenAt);
  /* (12-18, Cam said yes to both of them remembering their talks with the spirit.) Each visit the brain has not written about yet carries the words really exchanged in it (functions/api/talk.js keeps them under the same visit id):
     talk:[{at, who:'spirit'|'gage'|'token', to, text}], at most the last 40 lines, each cut to 240 letters. A visit with no talk has no such field. */
  if (unseen) v = await Promise.all(v.map(async x => { try { const t = await env.PHOTO_KV.get('talk:' + String(x.id || '').replace(/[^\w-]/g, '').slice(0, 40), { type: 'json' });
    const lines = ((t && t.lines) || []).slice(-40).map(l => ({ at: l.at, who: l.who, to: l.who === 'spirit' ? (l.to || 'gage') : undefined, text: String(l.text || '').slice(0, 240) }));
    return lines.length ? { ...x, talk: lines } : x; } catch (e) { return x; } }));
  return json({ visits: v, now: new Date().toISOString() });
}
export async function onRequestPost({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  let b; try { b = await request.json(); } catch (e) { return json({ error: 'Bad request.' }, 400); }
  if (isSync(request, env) && b && Array.isArray(b.seen)) {
    const at = new Date().toISOString(); let n = 0;
    for (const id of b.seen.slice(0, 100)) { const k = 'spirit:' + String(id).replace(/[^\w-]/g, ''); const v = await env.PHOTO_KV.get(k, { type: 'json' }); if (v) { v.seenAt = at; await env.PHOTO_KV.put(k, JSON.stringify(v), { expirationTtl: TTL }); n++; } }
    return json({ ok: true, marked: n });
  }
  if (!isOwner(request, env)) return json({ error: 'Only the forest\'s maker is logged.' }, 403);
  const id = String((b && b.id) || '').replace(/[^\w-]/g, '').slice(0, 40); if (!id) return json({ error: 'No id.' }, 400);
  const num = (x, m) => { const n = Number(x); return isFinite(n) ? Math.max(0, Math.min(m, n)) : 0; };
  const iso = x => (typeof x === 'string' && !isNaN(Date.parse(x))) ? new Date(x).toISOString() : null;
  const k = 'spirit:' + id, old = (await env.PHOTO_KV.get(k, { type: 'json' })) || {};
  const v = { id, start: iso(b.start) || old.start || new Date().toISOString(), end: iso(b.end) || old.end || null, last: iso(b.last) || new Date().toISOString(),
    secs: num(b.secs, 86400), nearSecs: num(b.nearSecs, 86400), faceSecs: num(b.faceSecs, 86400), closestM: b.closestM == null ? null : num(b.closestM, 50),
    doing: Array.isArray(b.doing) ? b.doing.slice(0, 8).map(x => String(x).slice(0, 160)) : [], gageAsleep: !!b.gageAsleep, build: String(b.build || '').slice(0, 10), seenAt: old.seenAt || null };
  await env.PHOTO_KV.put(k, JSON.stringify(v), { expirationTtl: TTL });
  let kept = null;
  if (Array.isArray(b.trk) && b.trk.length) {   // the path: appended a minute at a time, kept as long as the journals it belongs to
    const tk = 'strack:' + id, tr = (await env.PHOTO_KV.get(tk, { type: 'json' })) || { id, start: v.start, upm: 1, pts: [] };
    const from = Math.max(0, Math.floor(Number(b.trkFrom) || 0)), rows = b.trk.slice(0, 900).map(r => Array.isArray(r) ? r.slice(0, 10).map(x => (x == null || !isFinite(Number(x))) ? null : Math.round(Number(x) * 100) / 100) : null).filter(r => r && r.length >= 4 && r[0] != null && r[1] != null && r[2] != null && r[3] != null);
    if (from >= tr.pts.length) tr.pts = tr.pts.concat(rows); else if (from + rows.length > tr.pts.length) tr.pts = tr.pts.concat(rows.slice(tr.pts.length - from));
    if (tr.pts.length > 7200) tr.pts.length = 7200;
    tr.upm = Math.max(0.01, Math.min(1000, Number(b.upm) || tr.upm || 1)); tr.start = v.start;
    await env.PHOTO_KV.put(tk, JSON.stringify(tr));
    let ix = (await env.PHOTO_KV.get('stracks:index', { type: 'json' })) || []; ix = ix.filter(e => e.id !== id);
    const lastDs = tr.pts.length ? tr.pts[tr.pts.length - 1][0] : 0; ix.push({ id, start: tr.start, last: new Date(Date.parse(tr.start) + lastDs * 100).toISOString(), n: tr.pts.length });
    ix.sort((x, y) => String(x.start).localeCompare(String(y.start))); if (ix.length > 600) ix = ix.slice(-600);
    await env.PHOTO_KV.put('stracks:index', JSON.stringify(ix)); kept = tr.pts.length;
  }
  return json({ ok: true, path: kept });
}

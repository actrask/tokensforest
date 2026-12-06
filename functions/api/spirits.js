// /api/spirits: Cam's visits to Gage's camp in the headset ("Into the Forest"), where he comes as a spirit of the forest.
//   POST (owner, header X-Forest-Admin): one visit, sent every minute while it lasts and once at the end (same id: it is updated in place)
//   GET  (owner or brain): { visits: [...] }  ?unseen=1 gives only those the brain has not written about yet
//   POST (brain, header X-Forest-Sync): { seen: [ids] } marks visits as written about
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
  if (!isOwner(request, env) && !isSync(request, env)) return json({ error: 'Private.' }, 403);
  const unseen = new URL(request.url).searchParams.get('unseen');
  let v = await all(env); if (unseen) v = v.filter(x => !x.seenAt);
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
  return json({ ok: true });
}

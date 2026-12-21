// /api/world/merge: the daily morning sync (Cam, 12-20: "automatically sync to tokensforest.com each morning at 5:30 am so any regular visitors will always have a fresh up to date start to the day").
//   POST (scheduled task, header X-Forest-Sync) { at, docs: { "<path>": <whole document>, ... } }
//   Each document sent replaces that document in the public world; documents not sent are kept as they are. Unlike /api/world (the owner's full sync from the artifact) nothing is ever removed,
//   and only the public documents can be written: the two characters' own docs and their journal days. Notes, the bibles, the secrets and the visitors list can not be sent here.
import { isSync, json } from '../notes.js';

const DOCS = new Set(['world/state', 'world/wants', 'world/treasures', 'world/features', 'world/gifts', 'world/weather', 'world/narration', 'world/photos',
  'gage/state', 'gage/projects', 'gage/wants', 'gage/narration', 'gage/photos']);
const DAY = /^(diary|gagediary)\/20\d\d-\d\d-\d\d$/;

export async function onRequestPost({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  if (!isSync(request, env)) return json({ error: 'Private.' }, 403);
  let b; try { b = await request.json(); } catch (e) { return json({ error: 'Bad request.' }, 400); }
  const p = b && b.docs; if (!p || typeof p !== 'object') return json({ error: 'No documents.' }, 400);
  const raw = await env.PHOTO_KV.get('world:snapshot'); if (!raw) return json({ error: 'No synced world yet.' }, 404);
  const w = JSON.parse(raw), d = w.docs || (w.docs = {}), done = [], skipped = [];
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (!(DOCS.has(k) || DAY.test(k)) || !v || typeof v !== 'object' || Array.isArray(v)) { skipped.push(k); continue; }
    // a state document must still be a state, a journal day must still hold its entries: a cut-short read never replaces a good document
    if (/\/state$/.test(k) && !(Array.isArray(v.plan) && v.needs)) { skipped.push(k); continue; }
    if (DAY.test(k) && !(Array.isArray(v.entries) && Array.isArray(v.moves) && (!d[k] || !Array.isArray(d[k].moves) || v.moves.length >= d[k].moves.length))) { skipped.push(k); continue; }
    if (/\/narration$/.test(k) && !(v.days && Object.keys(v.days).length >= Object.keys((d[k] && d[k].days) || {}).length)) { skipped.push(k); continue; }
    d[k] = v; done.push(k);
  }
  if (!done.length) return json({ ok: false, merged: [], skipped });
  const now = new Date().toISOString();
  w.mergedAt = now; w.syncedAt = now; w.exportedAt = String(b.at || now).slice(0, 40);
  const body = JSON.stringify(w);
  await env.PHOTO_KV.put('world:snapshot', body);
  return json({ ok: true, merged: done.length, skipped, kb: Math.round(body.length / 1024) });
}

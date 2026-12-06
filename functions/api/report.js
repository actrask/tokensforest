// /api/report: a log a viewer sends from the page's "Send log" button, for Claude to read.
//   POST {report:{...}}       -> { code }    kept 30 days under 'report:<code>' in PHOTO_KV; 30 sends an hour per address; up to 900 KB
//   GET  ?code=ABC123         -> the report itself (JSON)
//   GET  ?recent=1            -> the last 30 codes with time, build and where they came from (no contents)
// Reports hold no keys or passwords: the page leaves out anything stored under an admin key.
import { json } from './notes.js';
const AL = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export async function onRequestPost({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  const ip = request.headers.get('CF-Connecting-IP') || 'x', rk = 'reportip:' + ip, n = Number(await env.PHOTO_KV.get(rk)) || 0;
  if (n >= 30) return json({ error: 'Too many logs from here this hour.' }, 429);
  const txt = await request.text(); if (txt.length > 900000) return json({ error: 'That log is too big.' }, 413);
  let b; try { b = JSON.parse(txt); } catch (e) { return json({ error: 'Not a log.' }, 400); }
  const r = b && b.report; if (!r || typeof r !== 'object') return json({ error: 'Not a log.' }, 400);
  const by = new Uint8Array(6); crypto.getRandomValues(by); const code = Array.from(by, x => AL[x % AL.length]).join('');
  const at = new Date().toISOString(); r.receivedAt = at;
  await env.PHOTO_KV.put('report:' + code, JSON.stringify(r), { expirationTtl: 2592000 });
  await env.PHOTO_KV.put(rk, String(n + 1), { expirationTtl: 3600 });
  let list = []; try { list = JSON.parse(await env.PHOTO_KV.get('reports:recent') || '[]'); } catch (e) {}
  list.unshift({ code, at, build: String(r.build || '').slice(0, 40), where: String(r.where || '').slice(0, 20), device: String(r.deviceShort || '').slice(0, 60) });
  await env.PHOTO_KV.put('reports:recent', JSON.stringify(list.slice(0, 30)));
  return json({ code });
}
export async function onRequestGet({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  const u = new URL(request.url);
  if (u.searchParams.get('recent')) { let list = []; try { list = JSON.parse(await env.PHOTO_KV.get('reports:recent') || '[]'); } catch (e) {} return json({ recent: list }); }
  const code = String(u.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) return json({ error: 'Six letters and numbers, please.' }, 400);
  const v = await env.PHOTO_KV.get('report:' + code); if (!v) return json({ error: 'No log with that code (they are kept 30 days).' }, 404);
  return new Response(v, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

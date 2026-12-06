// /api/pair: pair a headset as the maker's device without typing the passphrase on it.
//   POST from an owner device (header X-Forest-Admin)  -> { code: "123456", expiresIn: 300 }   a one-time code, good for 5 minutes
//   POST { code } from the headset                      -> { key }  the device key, saved in that browser like #admin=... does
// A code works once. Wrong guesses are limited to 8 per 10 minutes per address. Storage: PHOTO_KV 'pair:<code>'.
import { isOwner, json } from './notes.js';

export async function onRequestPost({ request, env }) {
  if (!env.PHOTO_KV) return json({ error: 'Not set up.' }, 424);
  const key = (env.ADMIN_KEY || env.OWNER_KEY || '').trim();
  if (!key) return json({ error: 'No owner key is set.' }, 424);
  if (isOwner(request, env)) {
    const n = new Uint32Array(1); crypto.getRandomValues(n);
    const code = String(n[0] % 1000000).padStart(6, '0');
    await env.PHOTO_KV.put('pair:' + code, JSON.stringify({ at: new Date().toISOString() }), { expirationTtl: 300 });
    return json({ code, expiresIn: 300 });
  }
  let b = {}; try { b = await request.json(); } catch (e) {}
  const code = String(b.code || '').replace(/\D/g, '');
  if (code.length !== 6) return json({ error: 'Six digits, please.' }, 400);
  const ip = request.headers.get('CF-Connecting-IP') || 'x', fk = 'pairfail:' + ip;
  const fails = Number(await env.PHOTO_KV.get(fk)) || 0;
  if (fails >= 8) return json({ error: 'Too many tries. Wait ten minutes.' }, 429);
  const hit = await env.PHOTO_KV.get('pair:' + code);
  if (!hit) { await env.PHOTO_KV.put(fk, String(fails + 1), { expirationTtl: 600 }); return json({ error: 'That code did not work. Check it, or make a new one.' }, 403); }
  await env.PHOTO_KV.delete('pair:' + code);
  return json({ key });
}

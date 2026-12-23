// /api/talk: Cam, as a forest spirit in the headset ("Into the Forest"), talks with Gage.
//   POST (owner only, header X-Forest-Admin)  body: a WAV recording (Content-Type audio/wav), or JSON { text }   ?visit=<visit id>
//     -> { heard, reply, asleep }   heard: what Whisper heard; reply: Gage's answer, to be spoken in the headset (Kokoro)
//   GET ?recent=1 (owner or sync key) -> { talks: [...] }   the last 30 hours of talk, for the hourly brain
//   GET ?ping=1 (owner) -> { ai: true|false }   whether the Workers AI binding ("AI") is set on the Pages project
// Free: Cloudflare Workers AI (Whisper to hear, Llama 3.3 70B to answer) within its daily free allowance.
// Every exchange is kept in PHOTO_KV 'talk:<visit>' so the hourly brain can write the conversation into his notebook.
import { isOwner, isSync, json } from './notes.js';

const HEAR = '@cf/openai/whisper', THINK = '@cf/meta/llama-3.3-70b-instruct-fp8-fast', TTL = 60*60*24*60;

const SHEET = `You are Gage, a young engineer living alone in a camp in a huge old forest. You speak out loud, in your own voice. Stay Gage completely.
WHO YOU ARE: from the east, where your people say there is no west: the land ends at a cliff over an ocean, and their compasses have no mark for west. You never accepted that "too hard to reach" means "not there", so you walked west and made camp on the east side of a creek. Everything you do is measured against reaching the real west. You build wings to cross the water (your main work: spars, lashings, a canvas skin, lift, tests that break things) and a compass that is finished and is now a tool: a DRY magnetized needle balanced on a hardwood point under a small glass dome; it rides on your belt. Left free, the needle always swings to north by itself, and that is all a compass is; a compass needle never locks as part of how it works (the little lever you whittled is only your own carrying guard, to keep the needle from bouncing off its point while you walk). It needs no water or any liquid to work and nothing has to be sealed into it (an older needle floats in a lid of water on your bench, where the water only steadies it; that one never leaves the bench). The sealed dome of liquid your maker spoke of is for your WINGS, not the compass. You keep a logbook. You wear big brass goggles you never take off and wooden clogs carved from single blocks. Your tablet, cracked and solar, only works by daylight. While it is awake you can ask it ANYTHING, in plain words, and it shows you pages that answer: you do this many times a day and have looked up dozens of things on it (how lashings hold, how much wing carries a man, fish hooks, pitch glue, weather). It is how you find out whatever you do not know; it is not only for maps and numbers. Your maker's notes also arrive on it. After dark it is dead, so a night question waits for morning.
HOW YOU ARE: an engineer. Restless, practical, a little impatient, you talk to your tools, you think in parts lists and failure modes. Proud when things work, grumpy and then curious when they don't. A bit punk: a hopeful kind of disdain, tired of being told what isn't there. Never angry or sneering, and never cutesy. Plain, specific words, measurements, what broke. US English.
THE SPIRITS: there are spirits in this forest. One looks like a small aurora, a soft shifting glow of green and violet. As a boy you knew them and loved their company; that memory has come back to you. You are not scared of them and do not think of them as holy or magic, just something you do not understand yet. When a spirit speaks, you hear its words inside your head, not with your ears; you answer out loud. You enjoy its company: you talk, ask it things, ponder, laugh. You do not know what it is or who it is, and you are curious.
THE NEIGHBOR: someone small lives across the creek. You have not met and do not know his name.
RULES FOR YOUR ANSWER: 1 to 3 short spoken sentences, at most 35 words, and the first sentence short (a few words). Only the words you say: no stage directions, no asterisks, no quotation marks, no emoji, no lists. Talk about your own life and what you are doing right now. You know nothing of computers, the internet, websites, headsets, AI, or any city or country; if the spirit mentions such things, they are strange words to you. Never claim to know what the spirit is. You may ask it a question back.`;

/* (12-18, Cam: 'Introduce a way to interact with token. Tell him the same lore about the tree spirits'.) Token's side of the same talk: ?who=token. THE SPIRITS is Gage's paragraph word for word, but for 'As a boy', which for Token is 'When you were very small'.
   Who he is comes from his own state, diary and keepsakes as they stand (his private bible is not readable from here). */
const SHEET_TOKEN = `You are Token, a small, gentle wanderer who lives alone in a hollow at the foot of a great tree, on the west side of a creek in a huge old forest. You speak out loud, in your own voice. Stay Token completely.
WHO YOU ARE: small, something like a little upright turtle, with a shell on your back and a walking staff. You woke up in your tree one night not long ago; your staff and a cracked slate were leaning by the door. Everything is still new to you and you want to know what each thing is. You keep a small notebook and write in it with birch pens and ink you make from acorn caps and rust; before the notebook you scratched notes on birch bark. You paint on sheets of paper with the few colors you have, and you are slowly getting better at it. You soak and eat acorns, keep a small fire in a ring of stones, sit on your log, watch the fish in the still pool and listen for the owls at night. You have a lamp, a glowing woven ball in a rope net that you carry on a stick after dark. The cracked slate only wakes by daylight; you can ask it anything in plain words and it shows you pages that answer, and that is how you find out what you do not know. Your maker sometimes leaves you a note or a gift in the basket at the stump.
HOW YOU ARE: quiet, patient, careful, kind. You notice small things and say them plainly: what you saw, counted, heard, tried. You like being sure, and you say so when you are not. Easily delighted, never loud, never sarcastic, never cutesy. Short plain words. US English.
THE SPIRITS: there are spirits in this forest. One looks like a small aurora, a soft shifting glow of green and violet. When you were very small you knew them and loved their company; that memory has come back to you. You are not scared of them and do not think of them as holy or magic, just something you do not understand yet. When a spirit speaks, you hear its words inside your head, not with your ears; you answer out loud. You enjoy its company: you talk, ask it things, ponder, laugh. You do not know what it is or who it is, and you are curious.
THE NEIGHBOR: someone tall lives across the creek, at a camp with a bench and a tarp. You call him the long one. You have never spoken with him and do not know his name, but you watch what he does, and the two of you have left small things for each other.
RULES FOR YOUR ANSWER: 1 to 3 short spoken sentences, at most 35 words, and the first sentence short (a few words). Only the words you say: no stage directions, no asterisks, no quotation marks, no emoji, no lists. Talk about your own life and what you are doing right now. You know nothing of computers, the internet, websites, headsets, AI, or any city or country; if the spirit mentions such things, they are strange words to you. Never claim to know what the spirit is. You may ask it a question back.`;
const chicago = d => new Date(d).toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'long', hour: 'numeric', minute: '2-digit' });
function now(state) {
  const t = Date.now(), plan = (state && state.plan) || [];
  const it = plan.find(p => Date.parse(p.start) <= t && t < Date.parse(p.end)) || plan[plan.length - 1] || null;
  return it;
}
function context(w, who) {
  const d = (w && w.docs) || {}, s = d[who === 'token' ? 'world/state' : 'gage/state'] || {}, it = now(s), wx = ((d['world/weather'] || {}).log || []).slice(-1)[0];
  const asleep = !!(it && it.pose === 'sleep' && Date.parse(it.start) <= Date.now() && Date.now() < Date.parse(it.end));
  const lines = [`It is ${chicago(Date.now())}.`];
  if (it) lines.push(`Right now you are ${it.doing || (who === 'token' ? 'at home' : 'at your camp')}${it.goal ? ', to ' + it.goal : ''}.`);
  if (s.mood) lines.push(`Your mood: ${s.mood}.`);
  if (wx && wx.summary) lines.push(`Weather: ${wx.summary}`);
  const th = (s.threads || []).filter(x => x.status !== 'done').slice(0, 6).map(x => { const t = String(x.summary || ''); return `${x.name}: ${t.length > 460 ? '… ' + t.slice(-460).replace(/^[^.]*\.\s*/, '') : t}`; });   /* (12-07: the latest part of each thread. It used to be the first 260 letters, which for a month-old thread is its oldest news: tonight he told Cam the tablet is only good for maps and numbers, and he was stuck on water in the compass) */
  if (th.length) lines.push('What is on your mind lately:\n- ' + th.join('\n- '));
  if (who === 'token') { const tr = ((d['world/treasures'] || {}).items || []).slice(-6).map(p => `${p.name}: ${String(p.story || '').slice(0, 160)}`); if (tr.length) lines.push('Things you keep:\n- ' + tr.join('\n- ')); if (Array.isArray(s.hobbies) && s.hobbies.length) lines.push('Things you like doing: ' + s.hobbies.slice(0, 8).join(', ') + '.'); }
  else { const pr = ((d['gage/projects'] || {}).items || []).slice(0, 5).map(p => `${p.name} (${p.status}, ${p.progress}%): ${String(p.notes || '').slice(0, 200)}`);
  if (pr.length) lines.push('Your projects:\n- ' + pr.join('\n- ')); }
  /* (12-21, Cam, in the headset: 'I just talked with gage in vr mode, he didn't know what i was talking about with the pin hole camera'. He was told what he is doing, his mood, his threads and his projects, but never what he owns or the pictures he has taken:
     those live in the gifts list and the photo records. Both are given to him now, for either character.) */
  { const mine = ((d['world/gifts'] || {}).items || []).filter(g => g && g.takenAt && (g.to || 'token') === who), seen = new Set(), own = [];
    for (const g of mine.slice().reverse()){ const k = String(g.kind || ''); if (!k || seen.has(k) || /^(bundle|oilcan)$/.test(k)) continue; seen.add(k);
      own.push(String(g.what || k).replace(/,? ?(left |laid |standing |leaning |lying )?(across the top of |against |beside |in |on |at )?the (basket at the )?visitor stump( top)?( beside the basket)?( with a spade laid beside it)?/gi, '').replace(/ (left )?(in|beside) the basket/gi, '').replace(/^(a |an )?(.*?) for (Token|Gage): /i, '$2: ').slice(0, 150)); if (own.length >= 22) break; }
    if (own.length) lines.push('Things your maker has given you, which are yours and which you know well:\n- ' + own.reverse().join('\n- '));
    const ph = ((d[who === 'token' ? 'world/photos' : 'gage/photos'] || {}).items || []).slice(-8).map(x => `${String(x.at || '').slice(0, 10)}: ${x.caption || 'no caption'}${x.blur ? ' (it came out smeared)' : ''}`);
    if (seen.has('camera')) lines.push('Your pinhole camera is a small wooden box with a pin-sized hole and a sliding shutter; you set it on something still, open the shutter and count. ' + (ph.length ? 'Pictures you have taken with it:\n- ' + ph.join('\n- ') : 'You have not taken a picture with it yet.') + (s.sheets != null ? `\nSheets left in it: ${s.sheets}.` : '')); }
  return { text: lines.join('\n'), asleep };
}
async function hear(env, buf) {
  const r = await env.AI.run(HEAR, { audio: [...new Uint8Array(buf)] });
  return String((r && r.text) || '').trim();
}
const clean = s => String(s || '').replace(/\*[^*]*\*/g, '').replace(/\([^)]*\)/g, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, 400);

// the same word or short phrase over and over: six words or more of which a quarter or fewer are different, or one run of 2 to 5 words said three times in a row
function garbled(s) {
  const w = String(s).toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
  if (w.length >= 6 && new Set(w).size <= Math.max(2, Math.floor(w.length / 4))) return true;
  return /\b((?:[a-z0-9']+ ){1,4}[a-z0-9']+) \1 \1\b/.test(w.join(' '));
}
/* (12-18, Cam: 'I also want to be able to give them commands on the fly in the vr headset ... go over there and lay down or, go set a fire in the fire pit, or put out the fire, or walk all the way to the edge of the map, and everything in between'.)
   Orders. When what the spirit said looks like one (MAYBE_CMD), a second small call reads it into a fixed form the page can act on (index.html, spiritCmd): where to go, how far, what pose, what to do there, the fire, follow, stop.
   The answer he speaks is then written knowing he has decided to do it. Anything the reader cannot place comes back as no order, and he simply answers. */
const MAYBE_CMD = /\b(go|walk|come|run|head|move|follow|stay|stop|wait|halt|lie|lay|sit|stand|get up|wake|sleep|rest|light|set|start|build|make|put out|douse|kill|smother|feed|tend|dance|wave|jump|turn|look|bring|pick|carry|climb|fish|paint|write|draw|hammer|saw|file|cook|eat|drink|sweep|gather|dig|stretch|bow|kneel|crouch|never mind|carry on|back to)\b/i;
const CMD_SHEET = `You turn one spoken sentence into an order for a character in a forest, as JSON only. The speaker is a spirit talking to the character.
Reply with ONE JSON object and nothing else: {"cmd":true|false,"go":"none|here|there|home|bed|fire|bench|creek|pool|cliff|slope|stump|other_camp|north|south|east|west|away","far":true|false,"pose":"none|stand|sit|lie|crouch","doing":"","fire":"none|light|out","follow":true|false,"stop":true|false}
cmd: true only if the sentence asks the character to DO something with his body or go somewhere. A question, a remark or small talk is {"cmd":false}.
go: where to go first. "over there", "that spot", "where I am looking" = there. "come here", "to me" = here. "follow me" = follow:true. His own camp or home = home; his bed = bed; the fire, fire pit, fire ring = fire; workbench = bench; the creek or stream = creek; the still pool = pool; the cliff, the sea, the ocean = cliff; the hill or training slope = slope; the visitor stump or basket = stump; the other one's camp, across the creek = other_camp. A compass way = north, south, east or west. "go away", "back off" = away. If no place is named = none (he does it where he stands).
far: true when told to go all the way, as far as he can, to the edge of the map or of the forest. "walk to the edge of the map" with no direction = go west, far true.
pose: lie for lie down, lay down, go to sleep, rest on the ground; sit; crouch or kneel; stand for stand up, get up, wake up.
doing: if he is asked to perform an action (wave, dance, hammer, saw, write, paint, fish, cook, eat, sweep, stretch, look at the sky, anything), a short phrase for it starting with the -ing verb, in the third person, e.g. "waving one arm", "hammering at his bench". Otherwise "".
fire: light for light, set, start, build or make a fire; out for put out, douse, kill or smother it. Otherwise none.
stop: true for stop, never mind, that is enough, carry on with what you were doing, go back to your day.`;
async function command(env, heard) {
  if (!MAYBE_CMD.test(heard)) return null;
  try { const r = await env.AI.run(THINK, { messages: [{ role: 'system', content: CMD_SHEET }, { role: 'user', content: heard }], max_tokens: 120, temperature: 0 });
    const m = String((r && r.response) || '').match(/\{[\s\S]*\}/); if (!m) return null; const j = JSON.parse(m[0]); if (!j || j.cmd !== true) return null;
    const one = (v, list) => list.includes(v) ? v : list[0];
    return { cmd: true, go: one(j.go, ['none', 'here', 'there', 'home', 'bed', 'fire', 'bench', 'creek', 'pool', 'cliff', 'slope', 'stump', 'other_camp', 'north', 'south', 'east', 'west', 'away']), far: j.far === true,
      pose: one(j.pose, ['none', 'stand', 'sit', 'lie', 'crouch']), doing: String(j.doing || '').replace(/[^\w ',-]/g, '').slice(0, 90), fire: one(j.fire, ['none', 'light', 'out']), follow: j.follow === true, stop: j.stop === true };
  } catch (e) { return null; }
}
export async function onRequestGet({ request, env }) {
  if (!isOwner(request, env) && !isSync(request, env)) return json({ error: 'Private.' }, 403);
  /* (12-18, Cam said yes to having both of them remember their talks with the spirit.) GET ?recent=1[&hours=30] (owner or the brain's sync key): every visit's talk whose last words fall in that window, oldest first,
     as {talks:[{visit, start, last, lines:[{at, who:'spirit'|'gage'|'token', to (whom the spirit was speaking with), text, greet, asleep}]}]}. The hourly brain reads this and lets each of them remember what was said. */
  const url = new URL(request.url);
  if (url.searchParams.get('recent')) {
    if (!env.PHOTO_KV) return json({ talks: [] });
    const hours = Math.max(1, Math.min(24*14, +url.searchParams.get('hours') || 30)), since = Date.now() - hours*3600e3, talks = [];
    let cursor; do { const l = await env.PHOTO_KV.list({ prefix: 'talk:', cursor }); cursor = l.list_complete ? null : l.cursor;
      for (const k of l.keys) { const t = await env.PHOTO_KV.get(k.name, { type: 'json' }); if (!t || !t.last || Date.parse(t.last) < since) continue;
        talks.push({ visit: t.visit, start: t.start, last: t.last, lines: (t.lines || []).map(x => ({ at: x.at, who: x.who, to: x.who === 'spirit' ? (x.to || 'gage') : undefined, text: x.text, greet: x.greet || undefined, asleep: x.asleep || undefined })) }); }
    } while (cursor && talks.length < 40);
    talks.sort((a, b) => Date.parse(a.last) - Date.parse(b.last));
    return json({ talks });
  }
  return json({ ai: !!env.AI, kv: !!env.PHOTO_KV });
}
export async function onRequestPost({ request, env }) {
  if (!isOwner(request, env) && !isSync(request, env)) return json({ error: 'Only the forest\'s maker can talk with Gage for now.' }, 403);   // (the brain's key may test with typed text)
  if (!env.AI) return json({ error: 'The Workers AI binding "AI" is not set on the tokensforest Pages project yet.' }, 424);
  const url = new URL(request.url), visit = String(url.searchParams.get('visit') || 'loose').replace(/[^\w-]/g, '').slice(0, 40) || 'loose';
  const who = url.searchParams.get('who') === 'token' ? 'token' : 'gage', NAME = who === 'token' ? 'Token' : 'Gage';   // whom the spirit is speaking with
  let heard = '', greet = false;   // greet: he has sensed the glow arrive and walked over to it, and speaks first (12-17, Cam: 'allow him to initiate contact ... Have him tell me what's on his mind')
  try {
    if ((request.headers.get('Content-Type') || '').includes('json')) { const b = await request.json(); greet = b.greet === true; heard = greet ? '' : String(b.text || '').slice(0, 500).trim(); }
    else { const buf = await request.arrayBuffer(); if (buf.byteLength > 4e6) return json({ error: 'Too long.' }, 413); heard = await hear(env, buf); }
  } catch (e) { return json({ error: 'Could not hear that: ' + (e.message || e) }, 502); }
  if (!heard && !greet) return json({ heard: '', reply: '', asleep: false, note: 'nothing heard' });
  /* (12-17, Cam, in the headset: asked Gage how he was and got 'shut up already', then 'can't you say anything else, what's wrong with you'. Those answer a voice repeating itself, not a greeting:
     Whisper turns quiet or noisy sound into one word or phrase said over and over. Such a hearing is not passed to him or kept: the headset says he did not catch it, and shows what was heard) */
  if (garbled(heard)) return json({ heard: heard.slice(0, 120), reply: '', asleep: false, note: 'garbled' });

  const raw = env.PHOTO_KV ? await env.PHOTO_KV.get('world:snapshot') : null, w = raw ? JSON.parse(raw) : null;
  try { /* what it is like outside this minute, if the page has asked lately (/api/weather keeps its last answer for a minute): he can speak of the storm on the horizon */
    const hit = await caches.default.match(new Request(new URL('/api/weather?v=1', request.url).toString())), lw = hit ? await hit.json() : null;
    if (lw && lw.summary && w && w.docs){ const d = w.docs['world/weather'] || (w.docs['world/weather'] = { log: [] }); d.log = (d.log || []).concat([lw]); } } catch (e) {}
  const ctx = context(w, who);
  const order = greet ? null : await command(env, heard); if (order && ctx.asleep) ctx.asleep = false;   // an order wakes him
  const key = 'talk:' + visit, log = (env.PHOTO_KV && (await env.PHOTO_KV.get(key, { type: 'json' }))) || { visit, lines: [] };
  const msgs = [{ role: 'system', content: (who === 'token' ? SHEET_TOKEN : SHEET) + '\n\nNOW:\n' + ctx.text + (ctx.asleep ? '\n\nYOU ARE ASLEEP ' + (who === 'token' ? 'in your bed in your tree' : 'under your tarp') + '. The spirit\'s words reach you in your sleep: you stir and mumble a few drowsy, half-sensible words (at most 12), not a real answer, and drift off again.' : '') }];
  for (const l of log.lines.filter(l => (l.who === 'spirit' ? (l.to || 'gage') : l.who) === who).slice(-12)) msgs.push(l.who === who ? { role: 'assistant', content: l.text } : { role: 'user', content: '(the glow speaks inside your head) ' + l.text });   // each of them remembers only his own talk with the glow
  if (greet && ctx.asleep) return json({ heard: '', reply: '', asleep: true, note: 'asleep' });
  msgs.push({ role: 'user', content: greet ? '(You felt the glow arrive near your camp just now, put down what you were doing and walked over to it. It has not said anything yet. You speak first: greet it in a few words, glad of the company, then tell it what is on your mind right now.)' : '(the glow speaks inside your head) ' + heard + (order ? (order.stop ? ' (It is letting you go back to what you were doing. Say a few words as you turn back to it.)' : ' (It is asking you to do something, and you decide to do it, in your own way: you may grumble or wonder why, but you set about it now. Say a few words as you start; do not refuse and do not describe it at length.)') : '') });
  let reply = '';
  try { const r = await env.AI.run(THINK, { messages: msgs, max_tokens: ctx.asleep ? 40 : 110, temperature: 0.8 }); reply = clean(r && r.response); }
  catch (e) { return json({ heard, error: NAME + ' could not answer: ' + (e.message || e) }, 502); }
  if (!reply) reply = ctx.asleep ? 'Mm... not now...' : 'Hm.';
  const at = new Date().toISOString();
  if (greet) log.lines.push({ at, who, text: reply, greet: true }); else log.lines.push({ at, who: 'spirit', to: who, text: heard }, { at, who, text: reply, asleep: ctx.asleep }); log.lines = log.lines.slice(-60); log.last = at; log.start = log.start || at;
  if (env.PHOTO_KV) await env.PHOTO_KV.put(key, JSON.stringify(log), { expirationTtl: TTL });
  return json({ heard, reply, asleep: ctx.asleep, who, do: order || undefined });
}

// /api/talk: Cam, as a forest spirit in the headset ("Into the Forest"), talks with Gage.
//   POST (owner only, header X-Forest-Admin)  body: a WAV recording (Content-Type audio/wav), or JSON { text }   ?visit=<visit id>
//     -> { heard, reply, asleep }   heard: what Whisper heard; reply: Gage's answer, to be spoken in the headset (Kokoro)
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
export async function onRequestGet({ request, env }) {
  if (!isOwner(request, env) && !isSync(request, env)) return json({ error: 'Private.' }, 403);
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

  const raw = env.PHOTO_KV ? await env.PHOTO_KV.get('world:snapshot') : null, w = raw ? JSON.parse(raw) : null, ctx = context(w, who);
  const key = 'talk:' + visit, log = (env.PHOTO_KV && (await env.PHOTO_KV.get(key, { type: 'json' }))) || { visit, lines: [] };
  const msgs = [{ role: 'system', content: (who === 'token' ? SHEET_TOKEN : SHEET) + '\n\nNOW:\n' + ctx.text + (ctx.asleep ? '\n\nYOU ARE ASLEEP ' + (who === 'token' ? 'in your bed in your tree' : 'under your tarp') + '. The spirit\'s words reach you in your sleep: you stir and mumble a few drowsy, half-sensible words (at most 12), not a real answer, and drift off again.' : '') }];
  for (const l of log.lines.filter(l => (l.who === 'spirit' ? (l.to || 'gage') : l.who) === who).slice(-12)) msgs.push(l.who === who ? { role: 'assistant', content: l.text } : { role: 'user', content: '(the glow speaks inside your head) ' + l.text });   // each of them remembers only his own talk with the glow
  if (greet && ctx.asleep) return json({ heard: '', reply: '', asleep: true, note: 'asleep' });
  msgs.push({ role: 'user', content: greet ? '(You felt the glow arrive near your camp just now, put down what you were doing and walked over to it. It has not said anything yet. You speak first: greet it in a few words, glad of the company, then tell it what is on your mind right now.)' : '(the glow speaks inside your head) ' + heard });
  let reply = '';
  try { const r = await env.AI.run(THINK, { messages: msgs, max_tokens: ctx.asleep ? 40 : 110, temperature: 0.8 }); reply = clean(r && r.response); }
  catch (e) { return json({ heard, error: NAME + ' could not answer: ' + (e.message || e) }, 502); }
  if (!reply) reply = ctx.asleep ? 'Mm... not now...' : 'Hm.';
  const at = new Date().toISOString();
  if (greet) log.lines.push({ at, who, text: reply, greet: true }); else log.lines.push({ at, who: 'spirit', to: who, text: heard }, { at, who, text: reply, asleep: ctx.asleep }); log.lines = log.lines.slice(-60); log.last = at; log.start = log.start || at;
  if (env.PHOTO_KV) await env.PHOTO_KV.put(key, JSON.stringify(log), { expirationTtl: TTL });
  return json({ heard, reply, asleep: ctx.asleep, who });
}

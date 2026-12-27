/* "His paintings": everything Token has painted with the box of colors from his maker, read from his own diary and drawn here
   as a watercolor on paper (a beginner's at first, surer with every sheet he has painted: see SK): the colors he names, the thing he says he painted, and bare paper wherever he left it.
   Nothing is generated or stored: each painting is drawn fresh from his words, so it always matches what he wrote. */
(function(){
  if (window.__paintOn) return; window.__paintOn = true;
  var START = '2026-11-21';   // the day he carried the paint box home
  var ORD = ['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'];
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function CH(){ return window.__CH && window.__CH.token; }
  /* whose view is on screen: read off the Token / Gage switch at the top of the page itself (it is always there), and only then from the page's own hook */
  function who(){ try { var b = document.querySelector('#who button.on'); if (b && b.dataset && b.dataset.w) return b.dataset.w; } catch (e) {}
    try { var w = window.__forest && window.__forest.who && window.__forest.who(); if (w) return w; } catch (e) {} return 'token'; }
  function chiDay(t){ return new Intl.DateTimeFormat('en-CA', {timeZone:'America/Chicago', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date(t)); }
  function daysSince(){ var out = [], d = new Date(START + 'T12:00:00Z'), end = chiDay(Date.now()); while (true){ var k = d.toISOString().slice(0, 10); out.push(k); if (k >= end || out.length > 400) break; d.setUTCDate(d.getUTCDate() + 1); } return out; }

  /* ---- which diary entries are paintings */
  /* a painting is an entry where he says he put paint on a sheet: "painted the far bank", "painting the six fish", "laid on a gray wash".
     Laying sticks on a fire, something happening "while I painted", and thinking back over a sheet afterwards are not new paintings. */
  var PAINT = /\b(painted|repainted|painting (a|an|the|this|his|my|it|him|one|two|three|four|five|six|seven|eight|nine|ten|only|more)\b|drew (one|a) line|(laid|lays|laying) on (a |the |some |more |thin )?(wash|color|colour|paint|yellow|blue|gr[ae]y|red|green|brown|black|orange|white)|washed (in|on)|dabb(ed|ing))\b/i,
      NOTP = /\b(from|after|before|until|for|to go|when i come up from) painting\b|\bsticks? (from the stack )?on the fire\b|\bwhile i painted\b|\bpainted wrong\b|than painting\b|\bi painted the one part\b|\bone painted\b|\bbefore i paint|\bnext time\b.*\bpaint/i,
      LOOK = /^(held|holding|tilt|tapp|look|turn|lift|carr|propp|set |brought|untied)/i, NOTE = /^the one who drew me|^my maker/i;
  function sheetOf(t){ var m = t.match(new RegExp('\\b(' + ORD.join('|') + '|\\d+(?:st|nd|rd|th))\\s+(sheet|canvas|page)', 'i')); if (!m) return null;
    var w = m[1].toLowerCase(), n = ORD.indexOf(w) + 1 || parseInt(w, 10); return (m[2].toLowerCase() === 'canvas' ? 'c' : 's') + n; }
  function collect(){ var C = CH(), D = (C && C.DIARY) || {}, list = [], by = {};
    Object.keys(D).filter(function(d){ return d >= START; }).sort().forEach(function(d){ ((D[d] && D[d].entries) || []).forEach(function(e){
      var t = (e.text || ''); if (!e.at || e.kind === 'internet' || e.kind === 'dream') return;
      /* (an entry written while his plan says he is painting, about colors on the paper, is a painting too: "I mixed the yellow... on the paper") */
      var mv = ((D[d] && D[d].moves) || []).filter(function(m){ return m.start <= e.at && e.at <= m.end && /\bpaint(ing|s)?\b/i.test(m.doing || ''); })[0], byMove = !!(mv && e.kind === 'did' && /\b(paper|sheet|brush|mixed|wash)\b/i.test(t));
      if (!PAINT.test(t) && !byMove) return;
      if (!byMove && !t.split(/(?<=[.!?])\s+/).some(function(x){ return PAINT.test(x) && !NOTP.test(x); })) return;
      if (NOTE.test(t.trim()) || e.kind === 'visitor' || /^(while i painted|setting one clean|laid one clean)/i.test(t.trim())) return;   // a note from his maker about the paints is not a painting
      if (LOOK.test(t.trim()) && !/\b(painted|dabbed|laid on)\b/i.test(t.split('.')[0])) return;   // holding a dry sheet up to the light is looking, not painting
      var key = sheetOf(t) || ('e' + e.at), p = by[key];
      if (!p){ p = by[key] = {key:key, at:e.at, title:e.title || 'A painting', words:[], canvas:/canvas/i.test(t)}; list.push(p); }
      p.words.push(byMove && !PAINT.test(t) ? mv.doing.replace(/^painting/i, 'Painted') + '. ' + t : t); p.last = e.at; }); });
    list.slice().sort(function(a, b){ return Date.parse(a.at) - Date.parse(b.at); }).forEach(function(q, i){ q.n = i + 1; });   // how many he had painted, this one included: his skill on it
    /* (12-27, Cam: 'Token needs to be improving more as a better painter. Have him look up tutorials if need be'.) Practice alone (SK) tops out early and showed little. What he STUDIES now counts as well:
       every time he asks the slate about painting (washes, light and shade, distance, color, edges, composition...) is a lesson, and a sheet is painted with the lessons he had by then (p.les, p.topics; see MA).
       So the way for him to paint better is to look things up and then paint. */
    var LES = lessons(); list.forEach(function(q){ var t0 = Date.parse(q.at), n = 0, tp = {}; LES.forEach(function(L){ if (L.t < t0){ n++; for (var k in L.topics) tp[k] = 1; } }); q.les = n; q.topics = tp; });
    return list.sort(function(a, b){ return Date.parse(b.at) - Date.parse(a.at); }); }
  var LESSON = /\b(how (to|do you|painters?|people) (paint|draw|mix|keep|make a picture)|painters?\b|to paint\b|paint(ing)? (a|an|the|over|with|glass|water|light|fish|smoke|fire|sky|night)\b|brush(es|work)?\b|water ?colou?rs?|pigments?|wet[- ]on[- ]wet|dry ?brush|colou?r wheel|a picture look)/i,
      TOPIC = {light:/\b(light|shad(e|ow|ows|ing)|highlight|shine|glass|bright|dark(er|est)?|values?)\b/i, air:/\b(distan(ce|t)|far(ther)?|perspective|horizon|haze|paler|smaller|depth)\b/i, wash:/\b(wash(es)?|graded|wet|bleed|bloom|soft)\b/i,
        color:/\b(warm|cool|colou?rs?|mix(ing|ed)?|complement|gr[ae]ys?)\b/i, edge:/\b(edges?|lines?|outline|crisp|lost)\b/i, place:/\b(composition|thirds?|middle|cent(er|re)|where to put|arrange|balance|margin|tape)\b/i, night:/\b(night|moon|stars?|sky)\b/i};
  function lessons(){ var C = CH(), D = (C && C.DIARY) || {}, out = [];
    Object.keys(D).filter(function(d){ return d >= START; }).sort().forEach(function(d){ ((D[d] && D[d].entries) || []).forEach(function(e){ if (!e.at || e.kind !== 'internet') return; var t = (e.title || '') + ' ' + (e.text || ''); if (!LESSON.test(t)) return;
      var tp = {}; for (var k in TOPIC) if (TOPIC[k].test(t)) tp[k] = 1; out.push({t:Date.parse(e.at), at:e.at, title:e.title || '', topics:tp}); }); }); return out; }
  /* (12-07) his ink drawings: notebook pages he "drew" in his own acorn ink. Not part of the paintings gallery; the walls ask for them when he hangs one ("the old acorn-ink trunk") */
  function inkList(){ var C = CH(), D = (C && C.DIARY) || {}, list = [];
    Object.keys(D).sort().forEach(function(d){ ((D[d] && D[d].entries) || []).forEach(function(e){ var t = e.text || ''; if (!e.at || e.kind !== 'did' || !/^\s*(drew|sketched)\b/i.test(t) || PAINT.test(t.split('.')[0])) return;
      list.push({key:'e' + e.at, at:e.at, title:e.title || 'A drawing', words:[t], ink:true}); }); });
    return list; }
  function inkDraw(cv, p){ var t = p.words.join(' '), tl = t.toLowerCase(), R = rngOf(p.key + 'ink'), W = cv.width, H = cv.height, g = cv.getContext('2d'), i, INK = '#4a3320';
    g.fillStyle = '#ece1c8'; g.fillRect(0, 0, W, H); for (i = 0; i < 2200; i++){ g.fillStyle = 'rgba(110,90,60,' + (0.03 + 0.03*R()) + ')'; g.fillRect(R()*W, R()*H, 1 + R()*1.5, 1); }
    var said = /['‘“"]([^'’”"]{3,40})['’”"]/.exec(t), yb = H*(said ? 0.84 : 0.9), yt = H*0.07;
    if (/\b(trunk|tree)\b/.test(tl)){ var cx = W*0.42, wb = W*0.15, wt = W*0.105, lean = /lean/.test(tl) ? W*0.06 : W*0.015, side = function(sg){ var pts = []; for (i = 0; i <= 24; i++){ var u = i/24, y = yb + (yt - yb)*u, flare = Math.pow(1 - u, 5)*W*0.07; pts.push([cx + lean*u + sg*(wb + (wt - wb)*u + flare) + Math.sin(u*9 + sg)*3, y]); } return pts; };
      var L = side(-1), Rr = side(1); stroke(g, R, L, INK, 6, 0.9); stroke(g, R, Rr, INK, 6, 0.9); stroke(g, R, L, INK, 2.5, 0.5);
      for (i = 0; i < 46; i++){ var u = 0.04 + R()*0.92, y = yb + (yt - yb)*u, hw = (wb + (wt - wb)*u)*0.86, x = cx + lean*u + (R()*2 - 1)*hw, len = H*(0.03 + R()*0.06); line(g, R, x, y, x + (R() - 0.5)*5 + lean*len/(yb - yt), y - len, INK, 2 + R()*1.8, 0.45 + R()*0.3, 1.5); }   // bark: short broken strokes running up it
      if (/scar/.test(tl)){ var sy = yb + (yt - yb)*0.46, sx = cx + lean*0.46 - wb*0.2, sp = []; for (i = 0; i <= 20; i++){ var a = i/20*Math.PI*2; sp.push([sx + Math.cos(a)*W*0.035, sy + Math.sin(a)*H*0.085]); } stroke(g, R, sp, INK, 4, 0.85); for (i = 0; i < 7; i++) line(g, R, sx - W*0.022, sy - H*0.06 + i*H*0.02, sx + W*0.022, sy - H*0.065 + i*H*0.02, INK, 1.8, 0.5, 1); }
      line(g, R, W*0.08, yb + 3, W*0.92, yb + (R() - 0.5)*6, INK, 3.5, 0.7, 2);   // the ground
      for (i = 0; i < 5; i++){ var rx = cx + (R()*2 - 1)*(wb + W*0.07); line(g, R, rx, yb, rx + (rx < cx ? -1 : 1)*W*(0.03 + R()*0.04), yb + H*0.012, INK, 1.6, 0.55, 1.5); }
      if (/\b(straight line|line hanging|plumb|cord|string)\b/.test(tl)){ var topX = Rr[24][0] + 2, botX = topX; g.strokeStyle = rgba(INK, 0.95); g.lineWidth = 3.2; g.beginPath(); g.moveTo(topX, yt + 2); g.lineTo(botX, yb - H*0.05); g.stroke();   // the dead-straight line beside it: touching at the top, standing off at the bottom
        g.fillStyle = rgba(INK, 0.85); g.beginPath(); g.ellipse(botX, yb - H*0.035, W*0.014, H*0.016, 0, 0, Math.PI*2); g.fill(); } }
    else { var q = {key:p.key, at:p.at, title:p.title, words:p.words, canvas:false}; return draw(cv, q); }   // (any other drawing: the usual picture of what the words say)
    if (said){ g.fillStyle = rgba(INK, 0.85); g.font = 'italic ' + Math.round(W*0.062) + 'px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.save(); g.translate(W/2, H*0.94); g.rotate(-0.012); g.fillText(said[1], 0, 0); g.restore(); } }
  function loadDays(cb){ var need = daysSince().filter(function(d){ var C = CH(); return !(C && C.DIARY && C.DIARY[d]); }), n = need.length;
    if (!n || !window.__dayDoc) return cb(); var left = n, t = setTimeout(cb, 6000), fin = function(){ if (--left <= 0){ clearTimeout(t); cb(); } };
    need.forEach(function(d){ try { window.__dayDoc('token', d, fin); } catch (e) { fin(); } }); }

  /* ---- his hand gets better (12-18, Cam: 'Token's paintings should be getting better over time, they still look like a 3 year old baby painted those').
     Every painting knows how many he had painted before it (p.n, set in collect), and SK is his skill on that sheet: about 0.2 by his tenth, 0.5 by his twenty-fifth, 0.9 by his eightieth, still creeping up after.
     With skill his lines waver less and his washes keep cleaner edges (ST), he paints a thing larger on the sheet, gives it a light side, a shadow side and a shadow on the ground (formed),
     and from about his twentieth sheet tones the sky and the ground instead of leaving the thing on bare paper, unless he says he left the paper bare. The early sheets stay as they were.
     What skill adds is drawn with a random sequence of its own (R2), so what each painting already showed stays where it was. */
  var SK = 0, ST = 1, FORM = {}, MA = 0, TP = {};   /* MA: what study has given him on this sheet, 0 with no lessons, about 0.3 by five, 0.6 by fourteen, 0.8 by twenty-five; TP: which things he has read about */
  function skillOf(n){ return n ? 1 - Math.exp(-n/38) : 0; }
  function formed(g, cv, R2, x, y, s, ground, fn){ if (SK < 0.25){ fn(g); return; }
    var L = FORM.cv; if (!L || L.width !== cv.width || L.height !== cv.height){ L = FORM.cv = document.createElement('canvas'); L.width = cv.width; L.height = cv.height; }
    var lg = L.getContext('2d'); lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.clearRect(0, 0, L.width, L.height); lg.setTransform(g.getTransform());
    if (ground) blob(g, R2, x + s*0.3, y + s*0.03, s*(0.75 + 0.35*MA), s*0.1, TP.color ? '#3f4a6a' : '#4b4458', 0.035 + 0.035*SK + 0.05*MA*(TP.light ? 1 : 0.4), 3);   // its shadow on the ground, thrown to the right: his light comes from the upper left
    fn(lg);
    lg.globalCompositeOperation = 'source-atop'; var gr = lg.createLinearGradient(x - s*0.8, y - s*1.1, x + s*0.8, y + s*0.1);
    var lk = TP.light ? MA : MA*0.4; gr.addColorStop(0, 'rgba(255,247,226,' + (0.3*SK + 0.14*lk).toFixed(3) + ')'); gr.addColorStop(0.42, 'rgba(255,247,226,0)'); gr.addColorStop(0.58, 'rgba(48,40,68,0)'); gr.addColorStop(1, 'rgba(48,40,68,' + (0.36*SK + 0.3*lk).toFixed(3) + ')');   // (a painter who has read about light commits to a darker shadow side)
    lg.fillStyle = gr; lg.fillRect(x - s*4, y - s*4, s*8, s*8); lg.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(L, 0, 0); g.restore(); }
  /* ---- drawing: watercolor on paper from his words */
  var COL = {blue:'#3d6cad', yellow:'#e6bf3c', gold:'#d6a531', gray:'#8b9096', grey:'#8b9096', brown:'#8a5733', orange:'#df8536', red:'#bf4337', green:'#5c8c46',
    black:'#2b2723', purple:'#76579a', violet:'#76579a', pink:'#d98ba0', ochre:'#c4943a', rust:'#a4512c', olive:'#7d7d3a', white:null, cream:null};
  function rngOf(s){ var h = 2166136261; for (var i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return function(){ h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000)/100000; }; }
  function rgba(hex, a){ var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function blob(g, R, cx, cy, rx, ry, col, alpha, layers){ // a wash: several thin, ragged layers, each with a darker dried edge
    for (var L = 0; L < (layers || 5); L++){ var n = 22, pts = [], j = (0.22 + 0.1*R())*(1 - 0.45*SK);
      for (var i = 0; i < n; i++){ var a = i/n*Math.PI*2, r = 1 + (R() - 0.5)*j*2; pts.push([cx + Math.cos(a)*rx*r, cy + Math.sin(a)*ry*r]); }
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (i = 1; i <= n; i++){ var p = pts[i % n], q = pts[(i - 1) % n]; g.quadraticCurveTo(q[0], q[1], (p[0] + q[0])/2, (p[1] + q[1])/2); } g.closePath();
      g.fillStyle = rgba(col, alpha); g.fill(); g.strokeStyle = rgba(col, alpha*1.6); g.lineWidth = 1.4; g.stroke(); } }
  function band(g, R, x, y, w, h, col){ for (var L = 0; L < 5; L++){ g.beginPath(); var s = 14;
      g.moveTo(x + (R() - 0.5)*6, y + (R() - 0.5)*6); for (var i = 1; i <= s; i++) g.lineTo(x + w*i/s + (R() - 0.5)*7, y + (R() - 0.5)*7);
      for (i = s; i >= 0; i--) g.lineTo(x + w*i/s + (R() - 0.5)*7, y + h + (R() - 0.5)*7); g.closePath(); g.fillStyle = rgba(col, 0.16); g.fill(); g.strokeStyle = rgba(col, 0.22); g.stroke(); } }
  function stroke(g, R, pts, col, w, a){ g.strokeStyle = rgba(col, a); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + (R() - 0.5)*2*ST, pts[i][1] + (R() - 0.5)*2*ST); g.stroke(); }
  /* ---- what the painting shows.
     He paints many different things, so the picture is composed from his own sentence rather than picked from a few stock shapes:
     the things he names (and how many), where he says they are (left, right, the far bank, between, the corners), the colors he gives them,
     and what the paint did (ran, crept, bloomed, was left bare). Every sheet also has its own hand: horizon, tilt, wetness and brush weight come from that sheet alone. */
  function subject(words){ var out = []; words.forEach(function(w){ var ss = w.split(/(?<=[.!?])\s+/), on = false, got = 0;
      ss.forEach(function(x){ var act = PAINT.test(x) && !NOTP.test(x), about = /^(it|its|they|one|the (tail|spots?|speckles?|splash|paper|sheet|colou?rs?|yellow|blue|gr[ae]y|orange|green|red|brown|wet|smoke|spots))\b/i.test(x.trim()) && !/\b(knock\w*|stranger|long one|across the water|he|sheets used)\b/i.test(x);
        if (act || (on && about)){ out.push(x); on = true; got++; } else on = false; });
      if (!got && ss[0]) out.push(ss[0]); });
    return out.join(' '); }
  var NUM = {a:1, an:1, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, both:2, several:4, few:3, many:7};
  var CW = Object.keys(COL).concat(['silver', 'dark', 'pale', 'mud', 'acorn black', 'gray-green', 'grey-green']).join('|');
  function mix(a, b, t){ var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), f = function(s){ return Math.round(((x >> s) & 255)*(1 - t) + ((y >> s) & 255)*t); }; return '#' + ((1 << 24) | (f(16) << 16) | (f(8) << 8) | f(0)).toString(16).slice(1); }
  function colNear(t, i, dflt){ // the color word nearest before a thing ("a brown slope"), or just after it ("the creek between in blue", "fish, gray with silver")
    var pre = t.slice(Math.max(0, i - 38), i).split(/[,;:.]/).pop(), post = t.slice(i, i + 46), m, last = null, re = new RegExp('\\b(' + CW + ')\\b', 'g');
    while ((m = re.exec(pre))) last = m[1]; if (!last){ m = new RegExp('^[a-z’ -]{0,16}?(?:\\bin|\\bwith|\\bof|:)\\s+(?:a |the |thin |little )?(' + CW + ')\\b').exec(post); if (m) last = m[1]; }
    if (!last) return dflt; if (last === 'silver') return '#aab3bd'; if (last === 'mud') return '#7b6a4a'; if (last === 'acorn black') return '#3a302a'; if (/gr[ae]y-green/.test(last)) return '#7f8f7a';
    if (last === 'dark') return dflt ? mix(dflt, '#2b2723', 0.45) : '#3b3631'; if (last === 'pale') return dflt ? mix(dflt, '#f4eedf', 0.5) : '#cfc8b6'; return COL[last] || dflt; }
  function cntNear(t, i){ var m = /\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|both|several|few|many)\s+(?:\w+\s+){0,2}$/.exec(t.slice(Math.max(0, i - 30), i)); return m ? NUM[m[1]] : 0; }
  function sideOf(t, i, j){ var a = Math.max(t.lastIndexOf(',', i), t.lastIndexOf(';', i), t.lastIndexOf('.', i), t.lastIndexOf(':', i), i - 60) + 1, b = t.slice(j).search(/[,;.:]/), s = t.slice(Math.max(0, a), b < 0 ? t.length : Math.min(t.length, j + b, j + 60));   /* only within its own phrase */ // where he says it is
    return {left:/\b(on|to) the left\b|\bleft of\b/.test(s), right:/\b(on|to) the right\b|\bright of\b/.test(s), far:/\bfar (bank|side|shore)\b|\bacross\b|\bhis side\b|\bover there\b/.test(s), small:/\b(small|little|tiny|thin)\b/.test(t.slice(Math.max(0, i - 22), i)), big:/\b(big|great|long|tall|fat)\b/.test(t.slice(Math.max(0, i - 16), i))}; }
  /* the things he might paint: [name, pattern, where it sits by default (s sky, g ground, w water), natural size] */
  var THINGS = [
    ['fish', /\bfish(es)?\b|\btrout\b|\bminnows?\b/, 'w', 0.3], ['fire', /\b(fires?|flames?|embers|coals)\b/, 'g', 0.16], ['smoke', /\bsmokes?\b/, 's', 0.3], ['figure', /\b(him|stranger|long one|a (small )?dark shape|myself|me)\b/, 'g', 0.2],
    ['bench', /\bbench\b|\btable\b/, 'g', 0.16], ['tarp', /\b(tarp|cloth roof|canvas roof|lean-to|tent|roof)\b/, 'g', 0.26], ['stones', /\b(heap of (flat )?stones|ring of stones|stones|pebbles|rocks)\b/, 'g', 0.14], ['stone', /\b(landing stone|warm stone|flat stone|stone|rock|boulder)\b/, 'g', 0.2],
    ['sticks', /\b(sticks|stakes|posts|poles)\b/, 'g', 0.24], ['string', /\b(string|cord|line|rope|thread)\b/, 'g', 0.3], ['board', /\b(board|plank|boards)\b/, 'g', 0.34], ['spade', /\b(spade|shovel)\b/, 'g', 0.12],
    ['tree', /\b(trees?|trunks?|oaks?|pines?|willows?)\b/, 'g', 0.5], ['leaf', /\b(leaf|leaves)\b/, 'g', 0.08], ['flower', /\b(flowers?|blossoms?)\b/, 'g', 0.1], ['mushroom', /\bmushrooms?\b/, 'g', 0.1], ['acorn', /\bacorns?\b/, 'g', 0.07],
    ['sun', /\bsun\b/, 's', 0.1], ['moon', /\bmoon\b/, 's', 0.09], ['star', /\b(stars?|planets?|saturn|dots? of light)\b/, 's', 0.03], ['cloud', /\bclouds?\b/, 's', 0.26], ['bird', /\b(birds?|owls?|herons?|crows?|ducks?|geese)\b/, 's', 0.1],
    ['splash', /\bsplash(es)?\b/, 'w', 0.14], ['door', /\b(door|burrow|doorway)\b/, 'g', 0.2], ['stump', /\bstump\b/, 'g', 0.14], ['lamp', /\b(lamp|lantern|candle)\b/, 'g', 0.08], ['hill', /\b(hills?|ridge|cliff|mountain)\b/, 'g', 0.5],
    ['jar', /\bjar\b/, 'g', 0.3], ['box', /\bbox\b/, 'g', 0.24], ['pebble', /\bpebbles?\b/, 'g', 0.07],
    ['wings', /\b(wings?|glider|kite)\b/, 's', 0.3], ['boat', /\b(boat|raft)\b/, 'w', 0.26], ['bridge', /\bbridge\b/, 'w', 0.5], ['cup', /\b(cup|tin|bowl|pot|basket)\b/, 'g', 0.07], ['thorn', /\b(thorn|hook)\b/, 'w', 0.04], ['reeds', /\b(reeds?|grass(es)?|ferns?|rushes)\b/, 'g', 0.14], ['rain', /\brain\b/, 's', 0.6], ['snow', /\b(snow|frost)\b/, 's', 0.6]];
  function parse(t0){ var found = [], used = [], t = t0.replace(/\b(came out |look(s|ed)? |is |was )?(like|as if|the way) [^.;,]*/g, function(m){ return m.replace(/[a-z]/g, '_'); }).replace(/acorn black/g, '_____ black');
    THINGS.forEach(function(T){ var re = new RegExp(T[1].source, 'g'), m; while ((m = re.exec(t))){ var i = m.index, j = i + m[0].length, hit = false; used.forEach(function(u){ if (i < u[1] && j > u[0]) hit = true; }); if (hit) continue;
        if (T[0] === 'figure' && /\b(me|myself)\b/.test(m[0]) && !/painted (me|myself)/.test(t)) continue;
        if (T[0] === 'figure' && /^('|\u2019)s\b/.test(t.slice(j, j + 3))) continue;                                              // "the long one's box" is the box
        if (T[0] === 'bench' && /\b(at|on|by|to) (his|the|my|a) $/.test(t.slice(Math.max(0, i - 8), i))) continue;                     // "sitting at his table" is where he painted, not what
        if (T[0] === 'cup' && found.some(function(f){ return f.k === 'box' || f.k === 'jar'; })) continue;                          // "the tin gray" is the box he is painting
        if (T[0] === 'stones' && /pebble/.test(m[0])) continue;                                                                    // a pebble is its own thing now                       // "it reminded me" is not a portrait
        if (T[0] === 'fire' && /\b(by|at|beside) (the|my|his) fire\b|firelight/.test(t.slice(Math.max(0, i - 12), j + 2))) continue;       // painting by the fire is not painting the fire
        if (T[0] === 'string' && /\b(a|one|thin|faint) line\b/.test(t.slice(Math.max(0, i - 8), j)) && !/string|cord/.test(t)) continue;      // "drew one line" is a brush line, handled on its own
        if (T[0] === 'stone' && /\b(on|onto|upon) the (warm |flat )?stone to dry\b/.test(t.slice(Math.max(0, i - 10), j + 8))) continue;
        if (T[0] === 'cup' && /\b(filled|dipped|rinsed|water)\b/.test(t.slice(Math.max(0, i - 30), j + 12))) continue;                     // his water cup is a tool, not the picture
        if (T[0] === 'sun' && /\b(in the sun|sun's out|sun laid|dry)\b/.test(t.slice(Math.max(0, i - 8), j + 8)) && !/painted the sun/.test(t)) continue;
        used.push([i, j]); var s = sideOf(t, i, j), n = cntNear(t, i) || (/s$|es$/.test(m[0]) && !/grass|rushes/.test(m[0]) ? 3 : 1);
        if (T[0] === 'stones') n = /ring/.test(m[0]) ? 0 : 6;
        found.push({k:T[0], zone:T[2], size:T[3], n:Math.min(n, 12), i:i, w:m[0], side:s, col:colNear(t, i, null)}); } });
    found.sort(function(a, b){ return a.i - b.i; });
    { var em, er = /\band (his|hers|mine|the other(?: one)?|another) (?:on|to) the (right|left)\b/g; while ((em = er.exec(t))){ var prev = null; found.forEach(function(f){ if (!prev && f.i < em.index && (f.side.left || f.side.right) && f.k !== 'stones') prev = f; });   // "my fire on the left ... and his on the right": a second one of the same thing
        if (prev){ var cp = {}; for (var q in prev) cp[q] = prev[q]; cp.i = em.index; cp.side = {left:em[2] === 'left', right:em[2] === 'right'}; cp.twin = true; found.push(cp); } } found.sort(function(a, b){ return a.i - b.i; }); }
    var seen = {}, out = [];
    found.forEach(function(f){ var key = f.k + (f.side.left ? 'L' : f.side.right ? 'R' : ''); if (!(f.side.left || f.side.right) && !seen[key] && (seen[f.k + 'L'] || seen[f.k + 'R'])) return; if (seen[key] && !(f.side.left || f.side.right)) { if (f.col && !seen[key].col) seen[key].col = f.col; seen[key].n = Math.max(seen[key].n, f.n); return; } seen[key] = f; out.push(f); });
    return out; }

  /* brushes */
  function wash(g, R, pts, col, a, layers, rag){ for (var L = 0; L < (layers || 4); L++){ g.beginPath(); for (var i = 0; i <= pts.length; i++){ var p = pts[i % pts.length], x = p[0] + (R() - 0.5)*(rag || 7)*ST, y = p[1] + (R() - 0.5)*(rag || 7)*ST; if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
      g.closePath(); g.fillStyle = rgba(col, a); g.fill(); g.strokeStyle = rgba(col, a*1.5); g.lineWidth = 1.2; g.stroke(); } }
  function rectPts(x, y, w, h, n){ var p = [], i; n = n || 10; for (i = 0; i <= n; i++) p.push([x + w*i/n, y]); for (i = 1; i <= n/2; i++) p.push([x + w, y + h*i/(n/2)]); for (i = n - 1; i >= 0; i--) p.push([x + w*i/n, y + h]); for (i = n/2 - 1; i > 0; i--) p.push([x, y + h*i/(n/2)]); return p; }
  function line(g, R, x0, y0, x1, y1, col, w, a, wob){ var n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0)/14)), pts = []; for (var i = 0; i <= n; i++) pts.push([x0 + (x1 - x0)*i/n + (R() - 0.5)*(wob || 2)*ST, y0 + (y1 - y0)*i/n + (R() - 0.5)*(wob || 2)*ST]); stroke(g, R, pts, col, w, a); }
  function dot(g, x, y, r, col, a){ g.fillStyle = rgba(col, a); g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  function tail(g, R, x, y, l, h, col){ for (var L = 0; L < 4; L++){ g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + l + (R() - 0.5)*6, y - h*0.5 + (R() - 0.5)*6); g.lineTo(x + l*0.82, y + (R() - 0.5)*4); g.lineTo(x + l + (R() - 0.5)*6, y + h*0.5 + (R() - 0.5)*6); g.closePath(); g.fillStyle = rgba(col, 0.14); g.fill(); } }
  function fish(g, R, t, x, y, l, o){ var h = l*(o.fat ? 0.42 : 0.3), back = o.back || COL.brown, belly = o.belly || mix(back, '#f4eedf', 0.6), dir = o.dir || 1;
    g.save(); g.translate(x, y); g.rotate(o.rot || 0); g.scale(dir, 1);
    blob(g, R, 0, h*0.16, l*0.46, h*0.36, belly, 0.12, 3); blob(g, R, 0, -h*0.12, l*0.46, h*0.34, back, 0.15, 4);
    tail(g, R, l*0.4, 0, l*(o.bigTail ? 0.42 : 0.22), h*(o.bigTail ? 1.9 : 1.2), back);
    if (o.silver) line(g, R, -l*0.36, -h*0.24, l*0.3, -h*0.2, '#dfe6ee', Math.max(1.5, l*0.02), 0.8, 1);
    if (o.hard){ g.strokeStyle = rgba('#3b3631', 0.5); g.lineWidth = 1.6; g.beginPath(); g.ellipse(0, 0, l*0.46, h*0.42, 0, 0, Math.PI*2); g.stroke(); }
    dot(g, -l*0.36, -h*0.08, Math.max(1.6, l*0.014), '#2b2723', 0.9);
    if (o.spots){ var n = o.spots === 2 ? 7 : 11; for (var k = 0; k < n; k++){ var u = o.spots === 2 ? (k + 0.5)/n : R(); dot(g, -l*0.3 + u*l*0.62, -h*0.3 + (o.spots === 2 ? 0.25 + 0.3*(k % 2) : R())*h*0.5, o.spots === 2 ? l*0.022 : l*(0.008 + R()*0.01), o.spotCol || '#3c2819', 0.6); } }
    if (o.hook){ g.strokeStyle = rgba('#3a302a', 0.8); g.lineWidth = 1.6; g.beginPath(); g.arc(-l*0.5, h*0.02, l*0.035, 0, Math.PI*1.5); g.stroke(); }
    g.restore(); }
  function fire(g, R, x, y, s, o){ o = o || {}; if (o.ring) for (var k = 0; k < 9; k++){ var a = k/9*Math.PI*2; blob(g, R, x + Math.cos(a)*s*0.95, y + s*0.55 + Math.sin(a)*s*0.3, s*0.2, s*0.13, '#8b9096', 0.16, 2); }
    blob(g, R, x, y, s*0.55, s*(o.low ? 0.4 : 0.95), o.col || COL.orange, 0.13, 5); blob(g, R, x + (R() - 0.5)*s*0.2, y + s*0.2, s*0.28, s*(o.low ? 0.25 : 0.5), o.low ? COL.red : COL.yellow, 0.2, 4);
    if (!o.low) for (k = 0; k < 3; k++) line(g, R, x + (k - 1)*s*0.25, y + s*0.2, x + (k - 1)*s*0.35 + (R() - 0.5)*s*0.3, y - s*(0.8 + R()*0.5), COL.orange, 2 + R()*2, 0.35, 3); }
  function smoke(g, R, x, y, h, lean, col, ran){ for (var k = 0; k < 3; k++){ var pts = [], n = 9; for (var i = 0; i <= n; i++){ var u = i/n; pts.push([x + lean*u*h + Math.sin(u*5 + k)*h*0.03*(1 + u*2), y - u*h]); } stroke(g, R, pts, col, 2.5 + k + R()*2, 0.22); }
    if (ran) blob(g, R, x + lean*h, y - h, h*0.5, h*0.22, col, 0.07, 4); }
  function figure(g, R, x, y, s, o){ o = o || {}; var c = o.col || '#3b3631', tall = o.tall ? 1.5 : 1, bend = o.bent ? s*0.35 : s*0.08;
    line(g, R, x, y, x + bend*0.3, y - s*0.5*tall, c, Math.max(2.5, s*0.16), 0.75, 1.5); line(g, R, x + bend*0.3, y - s*0.5*tall, x + bend, y - s*0.85*tall, c, Math.max(2.5, s*0.15), 0.75, 1.5);
    dot(g, x + bend*1.15, y - s*tall, Math.max(2.2, s*0.13), c, 0.8); if (o.spade) line(g, R, x + bend*1.4, y - s*0.7*tall, x + bend*1.9, y + s*0.05, '#6b5136', 2, 0.7, 1); }
  function bench(g, R, x, y, s){ line(g, R, x - s*0.5, y - s*0.35, x + s*0.5, y - s*0.35, COL.brown, 4, 0.7, 1.5); line(g, R, x - s*0.4, y - s*0.35, x - s*0.42, y, COL.brown, 3, 0.6); line(g, R, x + s*0.4, y - s*0.35, x + s*0.42, y, COL.brown, 3, 0.6); }
  function thing(g, R, t, o, x, y, s, env){ var W = env.W, H = env.H, c = o.col, k, i, tf = env.full || t;   /* tf: everything he wrote about the sheet, for details he gives in a later sentence */
    switch (o.k){
      case 'fire': fire(g, R, x, y - s*0.3, s*0.75, {ring:/ring of stones/.test(t) && !o.twin, low:/embers|coals/.test(o.w), col:c}); break;
      case 'smoke': smoke(g, R, x, y, s*1.6, env.lean, c || '#8b9096', /ran (out|in)|too much water/.test(t)); break;
      case 'figure': figure(g, R, x, y, s, {col:c, tall:/long/.test(t), bent:/bent|bend|crouch|stoop/.test(t), spade:/spade|shovel/.test(t)}); break;
      case 'bench': bench(g, R, x, y, s); break;
      case 'tarp': wash(g, R, [[x - s*0.55, y], [x - s*0.1, y - s*0.75], [x + s*0.6, y - s*0.15], [x + s*0.55, y]], c || '#cfc4a8', 0.2, 4, 5); line(g, R, x - s*0.1, y - s*0.75, x - s*0.1, y, COL.brown, 2.5, 0.6); line(g, R, x - s*0.1, y - s*0.75, x + s*0.6, y - s*0.15, '#8a7a5c', 1.5, 0.6); break;
      case 'stones': for (k = 0; k < (o.n || 6); k++) blob(g, R, x + (k % 3 - 1)*s*0.36 + (R() - 0.5)*s*0.15, y - Math.floor(k/3)*s*0.2 - (k % 3 === 1 ? s*0.07 : 0), s*0.24, s*0.1, c || '#8b9096', 0.17, 3); break;
      case 'stone': if (/bright|water .* round|round it/.test(t)){ blob(g, R, x, y, s*1.7, s*0.9, COL.blue, 0.05, 3); g.save(); g.globalCompositeOperation = 'destination-out'; g.restore(); blob(g, R, x, y, s*1.05, s*0.5, '#f4eedf', 0.5, 3); } blob(g, R, x, y, s*0.75, s*0.3, c || '#8b9096', 0.18, 5); break;
      case 'sticks': for (k = 0; k < (o.n > 1 ? o.n : 4); k++){ var sx = x + (k - ((o.n > 1 ? o.n : 4) - 1)/2)*s*0.42; line(g, R, sx, y, sx + (R() - 0.5)*s*0.08, y - s*(0.8 + R()*0.25), c || COL.brown, 3 + R()*1.5, 0.7, 1.5); env.tops = env.tops || []; env.tops.push([sx, y - s*0.75]); } break;
      case 'string': if (env.tops && env.tops.length > 1){ for (i = 1; i < env.tops.length; i++) line(g, R, env.tops[i - 1][0], env.tops[i - 1][1], env.tops[i][0], env.tops[i][1], c || '#6e6658', 1.3, 0.8, 1); } else line(g, R, x - s*0.6, y - s*0.3, x + s*0.6, y - s*0.25, c || '#6e6658', 1.3, 0.8, 2); break;
      case 'board': wash(g, R, rectPts(x - s*0.6, y - s*0.1, s*1.2, s*0.1, 6), c || '#a67c52', 0.22, 3, 3); break;
      case 'spade': line(g, R, x, y, x + s*0.2, y - s, '#6b5136', 2.5, 0.7); break;
      case 'tree': wash(g, R, rectPts(x - s*0.06, y - s*0.95, s*0.12, s*0.95, 6), c && c !== COL.green ? c : COL.brown, 0.16, 4, 5); if (!/trunk/.test(o.w)) blob(g, R, x, y - s, s*0.34, s*0.3, c === COL.brown ? COL.green : (c || COL.green), 0.1, 5); break;
      case 'leaf': if (/\bburn(ed|t)\b/.test(t)){ var S2 = s*2.6, lp2 = [], ly0 = y - S2*0.2, lw = function(u){ return S2*0.36*Math.pow(Math.sin(Math.PI*u), 0.7)*(1.1 - 0.35*u); };   /* (12-18) the burned leaf: one leaf, large, lying on the sheet, pointed at both ends; red where the fire was fed, black where it went out, and the hole in it left as bare paper */
          for (i = 0; i <= 14; i++) lp2.push([x - S2 + 2*S2*i/14, ly0 - lw(i/14)]); for (i = 14; i >= 0; i--) lp2.push([x - S2 + 2*S2*i/14, ly0 + lw(i/14)*0.85]);
          wash(g, R, lp2, c || '#a8743a', 0.2, 4, 2.5); if (/\bred\b/.test(tf)) blob(g, R, x + S2*0.3, ly0, S2*0.34, S2*0.24, COL.red, 0.15, 4); if (/\bblack\b/.test(tf)) blob(g, R, x - S2*0.34, ly0, S2*0.34, S2*0.24, '#2b2723', 0.17, 4);
          line(g, R, x - S2*1.12, ly0, x + S2*0.98, ly0, '#6b4a2a', 1.4, 0.6, 0.8); for (k = -3; k <= 3; k++) if (k) line(g, R, x + k*S2*0.24, ly0, x + k*S2*0.24 + S2*0.14, ly0 - lw(0.5 + k*0.12)*0.8, '#6b4a2a', 0.9, 0.35, 0.8), line(g, R, x + k*S2*0.24, ly0, x + k*S2*0.24 + S2*0.14, ly0 + lw(0.5 + k*0.12)*0.68, '#6b4a2a', 0.9, 0.35, 0.8);
          if (/\bhole\b/.test(tf)){ blob(g, R, x - S2*0.02, ly0, S2*0.19, S2*0.16, '#2b2723', 0.22, 3); blob(g, R, x - S2*0.02, ly0, S2*0.14, S2*0.115, '#f4eedf', 0.7, 4); } break; }
        for (k = 0; k < Math.max(1, o.n); k++){ var lx = x + (R() - 0.5)*s*3*Math.min(1, o.n - 1), ly = y - R()*s*2*Math.min(1, o.n - 1); g.save(); g.translate(lx, ly); g.rotate(R()*6); blob(g, R, 0, 0, s*0.6, s*0.26, c || COL.orange, 0.2, 3); line(g, R, -s*0.6, 0, s*0.6, 0, '#6b5136', 1, 0.6, 0.5); g.restore(); } break;
      case 'flower': for (k = 0; k < 6; k++){ var fa = k/6*Math.PI*2; blob(g, R, x + Math.cos(fa)*s*0.5, y - s + Math.sin(fa)*s*0.5, s*0.3, s*0.3, c || COL.pink, 0.2, 3); } dot(g, x, y - s, s*0.2, COL.yellow, 0.8); line(g, R, x, y - s*0.5, x, y + s*0.6, COL.green, 2, 0.6); break;
      case 'mushroom': blob(g, R, x, y - s*0.7, s*0.6, s*0.32, c || COL.red, 0.2, 4); line(g, R, x, y - s*0.5, x, y, '#cfc4a8', s*0.22, 0.7, 1); break;
      case 'acorn': for (k = 0; k < Math.max(1, Math.min(o.n, 5)); k++){ var ax = x + k*s*1.3; blob(g, R, ax, y, s*0.4, s*0.5, c || COL.brown, 0.22, 3); blob(g, R, ax, y - s*0.4, s*0.46, s*0.22, '#6b5136', 0.25, 2); } break;
      case 'sun': blob(g, R, x, y, s*0.6, s*0.6, c || COL.yellow, 0.2, 5); break;
      case 'moon': blob(g, R, x, y, s*0.5, s*0.5, '#f4eedf', 0.5, 2); blob(g, R, x, y, s*0.5, s*0.5, c || '#d9d2ba', 0.14, 3); break;
      case 'star': for (k = 0; k < Math.max(1, o.n); k++) dot(g, x + (k ? (R() - 0.5)*W*0.6 : 0), y + (k ? (R() - 0.5)*H*0.2 : 0), 2.5 + R()*2.5, c || COL.gold, 0.9); break;
      case 'cloud': if (SK < 0.4){ blob(g, R, x, y, s*0.6, s*0.22, c || '#a9adb3', 0.09, 5); break; }
        { var cn = Math.max(1, Math.min(o.n, 3)), dark = c === '#3b3631' || /dark cloud/.test(tf), cc2 = dark ? '#5a5d66' : (c || '#a9adb3');   /* (12-18) clouds as he describes them once he can: heaped tops, a flat belly, and the glow inside the dark one */
          for (k = 0; k < cn; k++){ var cx2 = x + (k - (cn - 1)/2)*s*1.3, cs = s*(cn > 1 ? 0.85 : 1.35);
            for (i = 0; i < 4; i++) blob(g, R, cx2 + (i - 1.5)*cs*0.3, y - cs*(0.14 + 0.1*(i % 2)), cs*0.3, cs*0.26, dark ? cc2 : '#fbf7ea', dark ? 0.11 : 0.45, 3);
            blob(g, R, cx2, y - cs*0.08, cs*0.62, cs*0.2, cc2, dark ? 0.13 : 0.06, 4); wash(g, R, rectPts(cx2 - cs*0.62, y + cs*0.02, cs*1.24, cs*0.1, 6), dark ? '#3f424a' : '#8b9096', 0.16, 3, 2);
            if (/glow/.test(tf)) blob(g, R, cx2, y - cs*0.12, cs*0.24, cs*0.15, COL.yellow, 0.2, 4); } } break;
      case 'bird': for (k = 0; k < Math.max(1, Math.min(o.n, 5)); k++){ var bx = x + k*s*1.2, by = y + (k % 2)*s*0.5; if (/owl/.test(o.w)){ blob(g, R, bx, by, s*0.4, s*0.6, c || COL.brown, 0.18, 4); dot(g, bx - s*0.14, by - s*0.2, s*0.1, '#f4eedf', 0.95); dot(g, bx + s*0.14, by - s*0.2, s*0.1, '#f4eedf', 0.95); } else { stroke(g, R, [[bx - s*0.5, by - s*0.15], [bx - s*0.2, by - s*0.32], [bx, by], [bx + s*0.2, by - s*0.32], [bx + s*0.5, by - s*0.15]], c || '#3b3631', 2, 0.75); } } break;
      case 'splash': for (k = 0; k < 7; k++){ var sa = -Math.PI*(0.08 + 0.84*k/6); g.save(); g.translate(x + Math.cos(sa)*s*0.5, y + Math.sin(sa)*s*0.5); g.rotate(sa); g.strokeStyle = rgba(COL.blue, 0.35); g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, s*0.34, s*0.15, 0, 0, Math.PI*2); g.stroke(); g.restore(); } break;
      case 'door': wash(g, R, [[x - s*0.4, y], [x - s*0.4, y - s*0.6], [x - s*0.2, y - s*0.95], [x + s*0.2, y - s*0.95], [x + s*0.4, y - s*0.6], [x + s*0.4, y]], c || '#3b3631', 0.2, 5, 5); break;
      case 'stump': wash(g, R, rectPts(x - s*0.4, y - s*0.6, s*0.8, s*0.6, 6), c || COL.brown, 0.18, 4, 5); blob(g, R, x, y - s*0.6, s*0.42, s*0.12, '#c9b48a', 0.3, 3); break;
      case 'lamp': blob(g, R, x, y - s, s*1.6, s*1.6, COL.yellow, 0.06, 4); blob(g, R, x, y - s, s*0.4, s*0.55, c || COL.gold, 0.3, 3); break;
      case 'hill': wash(g, R, [[x - s, y], [x - s*0.5, y - s*0.32], [x, y - s*0.45], [x + s*0.55, y - s*0.3], [x + s, y]], c || COL.olive, 0.12, 4, 8); break;
      case 'wings': for (k = -1; k <= 1; k += 2) wash(g, R, [[x, y], [x + k*s*0.9, y - s*0.25], [x + k*s, y - s*0.05], [x + k*s*0.5, y + s*0.12]], c || '#cfc4a8', 0.2, 3, 4); line(g, R, x - s*0.9, y - s*0.2, x + s*0.9, y - s*0.2, COL.brown, 1.5, 0.6); break;
      case 'boat': wash(g, R, [[x - s*0.6, y - s*0.12], [x + s*0.6, y - s*0.12], [x + s*0.4, y + s*0.1], [x - s*0.4, y + s*0.1]], c || COL.brown, 0.2, 4, 4); break;
      case 'bridge': line(g, R, x - s, y, x + s, y, c || COL.brown, 5, 0.7, 2); for (k = -2; k <= 2; k++) line(g, R, x + k*s*0.4, y, x + k*s*0.4, y + s*0.2, COL.brown, 2.5, 0.6); break;
      case 'cup': wash(g, R, [[x - s*0.4, y - s], [x + s*0.4, y - s], [x + s*0.3, y], [x - s*0.3, y]], c || '#8b9096', 0.22, 3, 3); break;
      case 'jar': { var jw = s*0.42, jh = s;   /* (12-18) a glass jar: thin gray-green glass, whatever shows through it, the shine left as bare paper, a rim, and its wire */
        wash(g, R, [[x - jw, y], [x - jw, y - jh*0.78], [x - jw*0.62, y - jh*0.92], [x - jw*0.62, y - jh], [x + jw*0.62, y - jh], [x + jw*0.62, y - jh*0.92], [x + jw, y - jh*0.78], [x + jw, y]], c || '#9aa7a4', 0.1, 4, 3);
        if (/far bank|showing through|through it/.test(tf)) wash(g, R, rectPts(x - jw*0.92, y - jh*0.62, jw*1.84, jh*0.24, 6), '#8a7f72', 0.13, 3, 3);
        if (/\bfull\b|water in/.test(t)) wash(g, R, rectPts(x - jw*0.92, y - jh*0.7, jw*1.84, jh*0.68, 6), COL.blue, 0.07, 3, 3);
        wash(g, R, /across its top/.test(tf) ? rectPts(x - jw*0.5, y - jh*0.88, jw, jh*0.12, 4) : rectPts(x - jw*0.66, y - jh*0.74, jw*0.22, jh*0.6, 4), '#f4eedf', 0.55, 2, 2);
        line(g, R, x - jw, y, x + jw, y, '#5c6168', 1.6, 0.6, 1); line(g, R, x - jw*0.62, y - jh, x + jw*0.62, y - jh, '#5c6168', 1.8, 0.7, 1); line(g, R, x + jw, y, x + jw, y - jh*0.78, '#5c6168', 1.2, 0.45, 1);
        stroke(g, R, [[x - jw*0.62, y - jh*0.96], [x - jw*0.3, y - jh*1.24], [x + jw*0.3, y - jh*1.24], [x + jw*0.62, y - jh*0.96]], '#4a4640', /thick as a twig/.test(t) ? 4.5 : 1.4, 0.75); } break;
      case 'box': { var bw = s*0.72, bh = s*0.6;   /* a tin box seen a little from above: its front, its lid going back, holes left as bare paper, and the slats under it */
        wash(g, R, rectPts(x - bw, y - bh, bw*2, bh, 8), c || '#8b9096', 0.2, 4, 3); wash(g, R, [[x - bw, y - bh], [x - bw*0.68, y - bh*1.34], [x + bw*1.12, y - bh*1.34], [x + bw, y - bh]], '#a2a7ac', 0.15, 3, 3);
        line(g, R, x - bw, y - bh, x + bw, y - bh, '#5c6168', 1.4, 0.55, 1);
        if (/holes?/.test(tf)) for (k = 0; k < 9; k++) dot(g, x - bw*0.6 + (k % 3)*bw*0.6, y - bh*0.76 + Math.floor(k/3)*bh*0.27, Math.max(1.8, s*0.04), '#f4eedf', 0.95);
        if (/slats?/.test(tf)) for (k = 0; k < 4; k++) line(g, R, x - bw*0.84 + k*bw*0.56, y - bh*0.06, x - bw*0.84 + k*bw*0.56, y + s*0.12, COL.brown, 3.2, 0.7, 1); } break;
      case 'pebble': blob(g, R, x, y - s*0.45, s*0.62, s*0.45, c || '#8f877c', 0.24, 4); break;
      case 'reeds': for (k = 0; k < 9; k++) line(g, R, x + (k - 4)*s*0.14, y, x + (k - 4)*s*0.2 + (R() - 0.5)*s*0.2, y - s*(0.6 + R()*0.6), c || COL.green, 1.6 + R(), 0.6, 1.5); break;
      case 'rain': for (k = 0; k < 60; k++){ var rx = R()*W, ry = R()*H*0.8; line(g, R, rx, ry, rx - 5, ry + 16, c || COL.blue, 1.3, 0.35, 0.5); } break;
      case 'snow': for (k = 0; k < 80; k++) dot(g, R()*W, R()*H, 1.5 + R()*2, '#ffffff', 0.8); break; } }
  function fishOpts(t, o){ var back = colNear(t, t.search(/\bon (the|its|their) backs?\b|\bon top\b/) + 1 || o.i, null) || o.col;
    var m = /\b(\w+(?:-\w+)?) on (?:the|its) back\b|\b(\w+) on top\b/.exec(t); if (m){ var w = m[1] || m[2]; back = /gr[ae]y-green/.test(w) ? '#7f8f7a' : (COL[w] || back); }
    if (/\bgr[ae]y\b/.test(t) && !back) back = '#8b9096'; if (/silver curve|silver fish/.test(t)) back = '#aab3bd';
    return {back:back || COL.brown, belly:/pale|paler/.test(t) ? '#d9d6cc' : null, silver:/silver/.test(t), spots:/spots?|speckle/.test(t) ? (/too big|too even/.test(t) ? 2 : 1) : 0, spotCol:/brown speckle/.test(t) ? COL.brown : null,
      bigTail:/tail (came out |is |was )?too big/.test(t), hard:/hard at the edges|flat/.test(t), hook:/thorn|hook/.test(t), dark:/so dark|like mud|darker/.test(t)}; }

  function draw(cv, p){ if (p.ink) return inkDraw(cv, p); SK = skillOf(p.n); MA = p.les ? 1 - Math.exp(-p.les/20) : 0; TP = p.topics || {}; ST = (1 - 0.55*SK)*(1 - 0.3*MA); var R2 = rngOf(p.key + 'skill'); var t = subject(p.words).toLowerCase(), R = rngOf(p.key + t.slice(0, 60)), W = cv.width, H = cv.height, g = cv.getContext('2d'), i, k;
    var paper = p.canvas ? '#efe6d2' : mix('#f4eedf', '#efe3c8', R()*0.6); g.fillStyle = paper; g.fillRect(0, 0, W, H);
    if (cv.fine) g.globalAlpha = 0;   /* the full-size finish makes its own paper grain; these little flecks would come out as blocks there (still drawn, unseen, so the painting's random sequence stays the same) */
    for (i = 0; i < 2600; i++){ g.fillStyle = 'rgba(120,100,70,' + (0.025 + 0.03*R()) + ')'; g.fillRect(R()*W, R()*H, 1 + R()*1.5, 1); }   // paper tooth
    g.globalAlpha = 1;
    var hand = {tilt:(R() - 0.5)*0.05, hz:0.36 + R()*0.2, lean:(R() < 0.5 ? -1 : 1)*(0.12 + R()*0.22), wet:0.8 + R()*0.5};
    var cols = [], tt = t + ' ' + String(p.title || '').toLowerCase(); Object.keys(COL).forEach(function(c){ if (COL[c] && new RegExp('\\b' + c + '\\b').test(tt)) cols.push(COL[c]); });
    var c0 = cols[0] || COL.ochre, c1 = cols[1] || COL.blue, bare = /\bbare\b|leave the white|paper between/.test(t), ran = /\bran (into|in|out)|crept|bloomed|bled\b/.test(t);
    g.save(); g.translate(W/2, H/2); g.rotate(hand.tilt); g.translate(-W/2, -H/2);
    var done = false, env = {W:W, H:H, lean:hand.lean, full:p.words.join(' ').toLowerCase()};

    /* --- studies: sheets where he is trying the paint itself rather than picturing a thing */
    if (/\b(row of|little|twelve|\d+)\s+(little )?squares\b|\bsquares\b/.test(t)){ done = true; var n = 12, sw = W*0.062, gap = W*0.012, x0 = (W - n*(sw + gap))/2, yel = ['#f0d55a', '#e6bf3c', '#e9c94a', '#d6a531', '#e2b23a', '#c4943a'];
      for (k = 0; k < n; k++){ var sc = k === n - 1 && /mud/.test(t) ? '#7b6a4a' : k < 6 ? yel[k] : [COL.orange, COL.red, COL.pink, COL.green, COL.blue, COL.brown][k - 6];
        wash(g, R, rectPts(x0 + k*(sw + gap), H*0.4 + (R() - 0.5)*8, sw, sw*(0.9 + R()*0.3), 4), sc, 0.2, 4, 3); line(g, R, x0 + k*(sw + gap) + sw*0.3, H*0.4 + sw*1.5, x0 + k*(sw + gap) + sw*0.7, H*0.4 + sw*1.55, '#3b3631', 1.2, 0.6, 1); } }
    else if (/\b(cord|string)\b/.test(t) && /straight down|on the end of|hangs? straight|one \w+ stroke/.test(t) && !/fish/.test(t)){ done = true;   /* (12-18) the cord that hangs straight: one stroke down the sheet, leaning if he says it leans, and the pebble on its end if he painted it */
      var cx0 = W*(/bare half/.test(t) ? 0.66 : 0.5), lean0 = /\bleans?\b/.test(t) ? -W*0.022 : 0, cy1 = H*0.66, cc = colNear(t, t.search(/cord|string/), null) || COL.brown;
      line(g, R, cx0, H*0.08, cx0 + lean0, cy1, cc, 2.4 + 1.2*SK, 0.75, 1.2);
      if (/pebble/.test(t)){ var pc = /brown/.test(t) ? mix('#8b9096', COL.brown, 0.45) : '#8b9096'; formed(g, cv, R2, cx0 + lean0, cy1 + H*0.075, H*0.07, false, function(q){ blob(q, R, cx0 + lean0, cy1 + H*0.04, H*0.05, H*0.04, pc, 0.26, 5); }); } }
    else if (/\bhump\b/.test(t) && /water/.test(t)){ done = true;   /* the hump of water over a stone: a few curved strokes, the top left bare where it shines */
      wash(g, R, rectPts(0, H*0.52, W, H*0.3, 14), COL.blue, 0.06, 4, 8);
      for (k = 0; k < 4; k++){ var hp = [], rr0 = W*(0.2 - k*0.028), yy0 = H*(0.56 - k*0.012); for (i = 0; i <= 14; i++){ var ua = i/14; if (k === 3 && ua > 0.36 && ua < 0.64) continue; hp.push([W*0.5 + (ua - 0.5)*2*rr0, yy0 - Math.sin(ua*Math.PI)*H*(0.13 - k*0.022)]); } stroke(g, R, hp, k % 2 ? '#5c7ea8' : COL.blue, 3.2 - k*0.4, 0.5); }
      for (k = 0; k < 4; k++) line(g, R, W*(0.12 + 0.2*k), H*(0.66 + 0.03*(k % 2)), W*(0.24 + 0.2*k), H*(0.665 + 0.03*(k % 2)), COL.blue, 1.5, 0.4, 2); }
    else if (/\b(one|a single|a) line\b/.test(t) && !/fish|string|cord/.test(t)){ done = true; var lc = cols[0] || COL.rust, pts = []; for (i = 0; i <= 20; i++) pts.push([W*(0.16 + 0.66*i/20), H*(0.5 + 0.05*Math.sin(i*0.5 + R())) - i*H*0.004]);
      stroke(g, R, pts, lc, 5 + R()*3, /faint/.test(t) ? 0.22 : 0.5); if (/came off|smudge/.test(t)) blob(g, R, W*0.6, H*0.47, W*0.05, H*0.05, paper, 0.5, 3); }
    else if (/\bstripes?\b/.test(t)){ done = true; var ns = 5 + Math.floor(R()*3), sc0 = /yellow/.test(t) ? COL.yellow : c0, sc1 = /gr[ae]y/.test(t) ? '#8b9096' : (cols[1] || null), ang = hand.lean*0.6;
      g.save(); g.translate(W/2, H/2); g.rotate(ang); for (k = 0; k < ns*2 - 1; k++){ var sy = -H*0.36 + k*H*0.72/(ns*2 - 1), col = k % 2 ? sc1 : sc0; if (col) wash(g, R, rectPts(-W*0.4, sy, W*0.8, H*0.72/(ns*2 - 1)*0.92, 12), col, k % 2 ? 0.1 : 0.17, 4, 4); }
      if (ran) blob(g, R, W*0.34, 0, W*0.1, H*0.3, mix(sc0, sc1 || paper, 0.5), 0.1, 5); g.restore(); }
    else if (/\b(one side|on one side)\b.*\b(other)\b/.test(t) && cols.length > 1){ done = true;   // half and half, and whatever happened where they met
      blob(g, R, W*0.3, H*0.5, W*0.22, H*0.3, cols[0], 0.09, 6); blob(g, R, W*0.7, H*0.5, W*0.22, H*0.3, cols[1], 0.09, 6);
      if (ran || /green/.test(t)) blob(g, R, W*0.5, H*(0.42 + R()*0.14), W*0.11, H*0.22, /green/.test(t) ? COL.green : mix(cols[0], cols[1], 0.5), 0.1, 7); }
    else if ((/\bband\b|along (one|the other|its|the) edge|\bedge\b/.test(t)) && !/\b(jar|box|fish|moon)\b/.test(t)){ done = true;   /* ("the edge of its tail", "off the edge of the sheet" are not a band of color along an edge) */ var bh = H*(0.16 + R()*0.06), vert = false, yb = /yellow/.test(t), bb = /blue/.test(t), both = (yb && bb) || /other edge/.test(t);
      var e1 = vert ? rectPts(W*0.05, H*0.06, W*0.17, H*0.88, 8) : rectPts(W*0.04, H*0.06, W*0.92, bh, 12), e2 = vert ? rectPts(W*0.78, H*0.06, W*0.17, H*0.88, 8) : rectPts(W*0.04, H*0.94 - bh, W*0.92, bh, 12);
      if (yb || !bb) wash(g, R, e1, yb ? COL.yellow : c0, 0.17, 5, 5); if (bb && both || (bb && !yb)) wash(g, R, both ? e2 : e1, COL.blue, 0.17, 5, 5);
      if (both && !(yb && bb) && /other edge/.test(t)){ wash(g, R, e1, COL.yellow, 0.07, 3, 5); } }
    else if (/\bfallen leaves\b|\bleaves (on|over|across) the ground\b/.test(t) && parse(t).every(function(o){ return o.k === 'leaf' || o.k === 'fire' || o.k === 'stones'; })){ done = true;   /* (12-07, "Yellow by day": the fallen leaves by the ring, lit from the side by a low sun; it used to come out as three small tan leaves on an empty sheet) */
      var lyel = /yellow/.test(tt), base = lyel ? COL.yellow : (cols[0] || COL.orange), nl = 34;
      wash(g, R, rectPts(W*0.05, H*0.2, W*0.9, H*0.66, 14), mix(COL.brown, paper, 0.55), 0.07, 3, 9);   // the ground under them, thin
      for (k = 0; k < nl; k++){ var u = R(), lx2 = W*(0.1 + 0.8*R()), ly2 = H*(0.24 + 0.6*u), sz = W*(0.03 + 0.03*u + 0.012*R()), lc2 = R() < 0.22 ? mix(base, COL.brown, 0.55) : R() < 0.5 ? mix(base, COL.gold, 0.5) : base, ang2 = R()*Math.PI;
        blob(g, R, lx2 + sz*0.5, ly2 + sz*0.28, sz*0.9, sz*0.3, '#5a4a3a', 0.05, 2);   // its shadow, thrown long to one side by the low sun
        g.save(); g.translate(lx2, ly2); g.rotate(ang2); var lp = []; for (i = 0; i <= 16; i++){ var a2 = i/16*Math.PI*2, rr2 = 1 - 0.55*Math.pow(Math.abs(Math.sin(a2)), 0.7); lp.push([Math.cos(a2)*sz*(0.55 + 0.45*rr2), Math.sin(a2)*sz*0.42*(0.6 + 0.4*Math.abs(Math.cos(a2)))]); }
        wash(g, R, lp, lc2, 0.26, 4, 2.5); line(g, R, -sz*1.05, 0, sz*0.95, 0, '#7a5a34', 1.1, 0.55, 0.6); g.restore(); }
      if (/brown/.test(tt)) for (k = 0; k < 5; k++) blob(g, R, W*(0.15 + 0.7*R()), H*(0.3 + 0.5*R()), W*0.03, H*0.02, COL.brown, 0.08, 2); }
    else if (/\bplain\b.*\bwash\b|\bwash across\b|nothing else on it/.test(t)){ done = true; var wc = cols[0] || '#8b9096'; for (k = 0; k < 7; k++) wash(g, R, rectPts(W*0.06, H*(0.08 + k*0.12), W*0.88, H*0.13, 14), wc, 0.07 + 0.012*k, 2, 6); }
    else if (/\b(yellow|blue|red|green|orange) again\b|\bstayed (yellow|blue|red|green)\b/.test(t) && !parse(t).length){ done = true; blob(g, R, W*(0.4 + R()*0.2), H*(0.42 + R()*0.14), W*0.2, H*0.2, c0, 0.11, 7); }

    if (!done){ var th = parse(t), has = function(k){ return th.some(function(o){ return o.k === k; }); }, first = function(k){ return th.filter(function(o){ return o.k === k; })[0]; };
      var water = /\b(creek|pool|water|stream|shallows|river|pond)\b/.exec(t), sky = /\bsky\b/.exec(t), bank = /\b(far bank|slope|his side of the creek|shore|bank)\b/.exec(t), farAny = !!bank || th.some(function(o){ return o.side.far; });
      var lr = th.some(function(o){ return o.side.left; }) && th.some(function(o){ return o.side.right; }), wcol = water ? (colNear(t, water.index, null) || COL.blue) : COL.blue, hz = H*hand.hz;
      var onlyFish = th.length && th.every(function(o){ return o.k === 'fish' || o.k === 'thorn' || o.k === 'splash'; });
      if (sky){ var skc = colNear(t, sky.index, null) || (/gr[ae]y/.test(t) ? '#8b9096' : COL.blue), gapS = bare && /between/.test(t); if (gapS){ wash(g, R, rectPts(0, 0, W*0.44, hz*1.05, 10), skc, 0.08, 4, 8); wash(g, R, rectPts(W*0.56, 0, W*0.44, hz*1.05, 10), skc, 0.08, 4, 8); } else wash(g, R, rectPts(0, 0, W, hz*1.05, 14), skc, 0.08, 4, 8); }
      if (bank){ var bc = colNear(t, bank.index, null) || COL.brown; wash(g, R, [[0, hz*1.15], [W*0.25, hz*0.8], [W*0.6, hz*0.72], [W, hz*0.9], [W, hz*1.3], [0, hz*1.4]], bc, 0.1, 5, 9); }
      if (water && !(bare && /creek between/.test(t)) && !onlyFish){ if (lr && /between/.test(t)){ var sk = hand.lean*W*0.25; wash(g, R, [[W*0.42 + sk, 0], [W*0.56 + sk, 0], [W*0.6 - sk, H], [W*0.4 - sk, H]], wcol, 0.11, 5, 9); }   // the creek running between his side and the other
        else if (farAny){ wash(g, R, rectPts(0, hz*1.3, W, H*0.2, 14), wcol, 0.09, 4, 8); for (k = 0; k < 3 + Math.floor(R()*3); k++){ var ry = hz*1.34 + R()*H*0.15, rx = R()*W*0.6; line(g, R, rx, ry, rx + W*(0.12 + R()*0.2), ry + (R() - 0.5)*4, wcol, 1.6, 0.4, 2); } }
        else if (!has('stone')){ var pool = /\bpool|pond\b/.test(water[0]); if (pool) blob(g, R, W*0.5, H*0.56, W*0.4, H*0.28, wcol, 0.06, 5); else wash(g, R, rectPts(0, H*0.5, W, H*0.4, 14), wcol, 0.07, 4, 9);
          var nr = 3 + Math.floor(R()*4); for (k = 0; k < nr; k++){ var yy = H*(0.42 + R()*0.38), xx = W*(0.1 + R()*0.5), ww = W*(0.12 + R()*0.28), pts2 = []; for (var x = 0; x <= ww; x += 12) pts2.push([xx + x, yy + Math.sin(x*0.05 + k)*3]); stroke(g, R, pts2, /dark/.test(t) ? '#5c6168' : wcol, 1.5 + R()*2, 0.4); } } }
      var R3 = rngOf(p.key + 'study'), nightS = /\b(moon|night|stars?|after dark|dark sky|blue-black)\b/.test(t), duskS = /\b(dusk|sundown|sunset|evening|orange sky|low sun)\b/.test(t), scene = MA > 0.12 && !/\bsquares?\b|\bstripes?\b|\bone line\b|\bdabs?\b/.test(t);
      if (scene){ /* a studied sheet is a place, not a thing on blank paper: a graded sky (cool above, warming to the horizon; at night his darkest blue-black, with the moon and stars kept as bare paper from the start),
           ground under it, and, once he has read about distance, the far trunks of his own forest standing pale along the horizon */
        var skyA = 0.1 + 0.3*MA*(TP.wash ? 1 : 0.6), top = nightS ? '#1d2440' : duskS ? '#6a7fae' : (sky && colNear(t, sky.index, null)) || '#7fa0c8', low = nightS ? '#3a4466' : duskS ? '#e9a56a' : (TP.color ? '#f0d9b0' : '#cfdbe6');
        var mx = W*(0.3 + 0.4*R3()), my = hz*(0.3 + 0.3*R3()), mr = H*(0.05 + 0.03*R3()), hasMoon = /\bmoon\b/.test(t);
        g.save(); if (hasMoon || (nightS && MA > 0.3)){ g.beginPath(); g.rect(-W*0.2, -H*0.2, W*1.4, H*1.4); if (hasMoon){ g.moveTo(mx + mr, my); g.arc(mx, my, mr, 0, Math.PI*2, true); }
            if (nightS && MA > 0.3) for (k = 0; k < 14 + 30*MA; k++){ var sx2 = W*R3(), sy2 = hz*0.95*R3(), sr = 0.7 + 1.3*R3(); g.moveTo(sx2 + sr, sy2); g.arc(sx2, sy2, sr, 0, Math.PI*2, true); } g.clip('evenodd'); }
        if (!onlyFish || nightS){ var sg = g.createLinearGradient(0, -H*0.05, 0, hz*1.1), sa = skyA*(nightS ? 2.4 : 1); sg.addColorStop(0, rgba(top, Math.min(0.95, sa))); sg.addColorStop(0.55, rgba(mix(top, low, 0.55), Math.min(0.9, sa*0.8))); sg.addColorStop(1, rgba(low, Math.min(0.85, sa*(nightS ? 0.7 : 0.45))));
          g.fillStyle = sg; g.fillRect(-W*0.1, -H*0.1, W*1.2, hz*1.1 + H*0.1);
          for (k = 0; k < 2; k++) wash(g, R3, rectPts(-W*0.06, -H*0.05 + hz*0.3*k, W*1.12, hz*(0.45 + 0.3*R3()), 14), top, 0.035*(nightS ? 2 : 1), 3, 16); }
        g.restore();
        if (hasMoon && nightS && MA > 0.4){ var hg = g.createRadialGradient(mx, my, mr, mx, my, mr*4); hg.addColorStop(0, 'rgba(244,238,223,' + (0.22*MA).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(244,238,223,0)'); g.fillStyle = hg; g.fillRect(mx - mr*4, my - mr*4, mr*8, mr*8); }   // the glow round a moon the paper was left bare for
        if (!water && !bank && !onlyFish){ var gcol = nightS ? '#2c3350' : mix(COL.brown, duskS ? '#b98a5a' : '#c9b48a', 0.6), ga = (0.14 + 0.3*MA)*(nightS ? 1.6 : 1), gg = g.createLinearGradient(0, hz, 0, H*1.02);
          gg.addColorStop(0, rgba(gcol, ga*0.35)); gg.addColorStop(0.35, rgba(gcol, ga*0.75)); gg.addColorStop(1, rgba(mix(gcol, '#4a3a2e', 0.35), Math.min(0.9, ga*1.15))); g.fillStyle = gg; g.fillRect(-W*0.1, hz, W*1.2, H*1.1 - hz);
          wash(g, R3, rectPts(-W*0.06, hz*(0.99 + 0.03*R3()), W*1.12, H*0.05, 14), mix(gcol, '#4a3a2e', 0.3), 0.05 + 0.05*MA, 3, 10); }   // the soft dark line where ground meets air
        if (TP.air && MA > 0.3 && !onlyFish && !/\bindoors?\b|\btable\b|\bshelf\b|\bdoor pulled\b/.test(t)){ var nt = 5 + Math.floor(5*R3()), far = nightS ? '#141a30' : mix('#8fa3bf', low, 0.35);
          for (k = 0; k < nt; k++){ var tx = W*(0.03 + 0.94*(k + R3()*0.8)/nt), tw = W*(0.018 + 0.035*R3())*(0.6 + 0.6*MA), tb = hz*(1.0 + 0.05*R3()); wash(g, R3, [[tx - tw*0.5, -H*0.05], [tx + tw*0.5, -H*0.05], [tx + tw*0.62, tb], [tx - tw*0.62, tb]], far, (0.07 + 0.12*MA)*(0.5 + 0.5*R3())*(nightS ? 2.2 : 1), 3, 5); } } }
      if (SK > 0.4 && !bare && th.length && !scene){ var a0 = (SK - 0.4)/0.6, tone = function(y0, y1, col, a){ var gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(-W*0.1, Math.min(y0, y1), W*1.2, Math.abs(y1 - y0)); };   /* (12-18) with practice he tones the sheet with graded washes, strongest at the top and at the bottom and fading to bare paper between: air above, ground under */
        if (onlyFish){ if (!water){ tone(H*0.1, H*0.55, '#7f9bb5', 0.13*a0); tone(H*0.92, H*0.5, '#6f8ca8', 0.16*a0); for (k = 0; k < 5; k++){ var wy = H*(0.24 + 0.13*k), wx = W*(0.06 + 0.5*R2()); line(g, R2, wx, wy, wx + W*(0.14 + 0.2*R2()), wy + 2, '#5c7ea8', 1.3, 0.3*a0, 2); } } }
        else { if (!sky) tone(0, hz*1.05, '#9fb4cf', 0.17*a0);
          if (!bank && !water) tone(H*0.98, hz*1.02, mix(COL.brown, '#c9b48a', 0.55), 0.22*a0); } }
      /* where things go: by what he said, otherwise spread across the sheet in the order he named them */
      var ground = th.filter(function(o){ return o.k !== 'fish' && o.k !== 'splash' && o.k !== 'thorn' && o.zone !== 's'; }), gi = 0, free = ground.filter(function(o){ return !o.side.left && !o.side.right; }).length;
      var BACK = {hill:0, tarp:1, tree:2, door:2, stump:3}; th.slice().sort(function(a, b){ return (BACK[a.k] != null ? BACK[a.k] : 9) - (BACK[b.k] != null ? BACK[b.k] : 9) || a.i - b.i; }).forEach(function(o){ if (o.k === 'fish' || o.k === 'thorn' || (o.k === 'stones' && o.n === 0)) return; var s = o.size*H*(o.side.small ? 0.6 : o.side.big ? 1.25 : 1), x, y;
        if (th.length <= 3 && o.zone !== 's') s *= 1.45; if (o.zone !== 's') s *= 1 + 0.28*SK;
        if (o.zone === 's'){ x = W*(0.2 + R()*0.6); y = o.k === 'smoke' ? 0 : hz*(0.25 + R()*0.5); }
        else { x = o.side.left ? W*(0.2 + R()*0.08) : o.side.right ? W*(0.72 + R()*0.08) : W*(free > 1 ? 0.16 + 0.68*(gi + 0.5)/free + (R() - 0.5)*0.06 : 0.38 + R()*0.24); if (!o.side.left && !o.side.right) gi++;
          y = (o.side.far || (farAny && !lr)) ? hz*(0.98 + R()*0.1) : H*(0.6 + R()*0.14); if (o.side.far || (farAny && !lr)) s *= 0.62; }
        if (o.k === 'moon' && scene && nightS && /\bmoon\b/.test(t)){ o._x = mx; o._y = my; return; }
        if (o.k === 'tree' && scene && nightS && TP.air) return;   // (at night his trees are the dark far trunks already laid against the sky)   // (on a studied night sheet the moon is the paper itself, kept clear of the dark wash)
        if (o.k === 'smoke'){ var src = first('fire') || first('tarp'), nS = Math.max(1, Math.min(o.n, 4)); for (k = 0; k < nS; k++){ var sx = src && src._x != null && nS === 1 ? src._x : W*(nS > 1 ? 0.24 + 0.52*k/(nS - 1) : 0.3 + R()*0.4); smoke(g, R, sx, src && src._y != null && nS === 1 ? src._y - H*0.1 : H*(0.62 + R()*0.1), H*(0.34 + R()*0.14), /straight up/.test(t) ? 0 : hand.lean, o.col || '#8b9096', /ran (out|in)|too much water/.test(t)); } return; }
        if (o.k === 'splash'){ var ff = first('fish'); x = ff && ff._x != null ? ff._x : x; y = H*0.7; }
        if (o.k === 'bench' && first('figure') && first('figure')._x != null){ x = first('figure')._x + s*0.5; y = first('figure')._y; }
        if (o.k === 'spade') return; if (o.k === 'tarp' && (o.side.left || o.side.right)){ y -= H*0.05; s *= 1.25; }
        if (o.k === 'stone' && /corner|door|round it/.test(t)){ x = W*0.5; y = H*0.55; s = H*0.24; }
        o._x = x; o._y = y; if (o.zone === 's' || o.k === 'hill' || o.k === 'smoke' || o.k === 'splash' || o.k === 'string' || o.k === 'tarp') thing(g, R, t, o, x, y, s, env); else formed(g, cv, R2, x, y, o.k === 'leaf' && /\bburn(ed|t)\b/.test(t) ? s*2.6 : s, !(o.k === 'leaf' || o.k === 'acorn' || o.k === 'pebble'), function(q){ thing(q, R, t, o, x, y, s, env); }); });
      var F = first('fish'); if (F){ var fo = fishOpts(t, F), n = F.n, leap = /flew|leap|jump|curve over|out of the water/.test(t); if (fo.dark) fo.back = mix(fo.back, '#2b2723', 0.35);
        if (n > 1){ var dir = R() < 0.5 ? 1 : -1, fat = Math.floor(R()*n); for (k = 0; k < n; k++){ var col = k % 3, row = Math.floor(k/3), rows = Math.ceil(n/3); fo.dir = dir; fo.fat = /fatter/.test(t) && k === fat; fo.rot = (R() - 0.5)*0.12;
            (function(fx2, fy2){ formed(g, cv, R2, fx2, fy2 + W*0.03, W*0.1, false, function(q){ fish(q, R, t, fx2, fy2, W*0.2, fo); }); })(W*(0.24 + col*0.26 + (row % 2)*0.06) + (R() - 0.5)*W*0.04, H*(0.5 - (rows - 1)*0.11 + row*0.22) + (R() - 0.5)*H*0.04); } }
        else { fo.dir = R() < 0.5 ? 1 : -1; fo.rot = leap ? -0.5*fo.dir : (R() - 0.5)*0.16; var fx = W*(0.4 + R()*0.2), fy = leap ? H*0.36 : H*(0.46 + R()*0.12), fl = W*(0.34 + R()*0.14);
          if (leap){ wash(g, R, rectPts(0, H*0.62, W, H*0.3, 14), COL.blue, 0.08, 4, 8); if (!has('splash')) thing(g, R, t, {k:'splash', side:{}}, fx, H*0.68, H*0.14, env); }
          F._x = fx; formed(g, cv, R2, fx, fy + fl*0.16, fl*0.5, false, function(q){ fish(q, R, t, fx, fy, fl, fo); }); if (/ghost|smaller now/.test(t)){ g.save(); g.globalAlpha = 0.16; tail(g, R, fx + fl*0.4*fo.dir, fy, fl*0.5*fo.dir, fl*0.33, '#a08458'); g.restore(); } } }
      if (!th.length && !water && !sky){ var nb = 1 + Math.min(2, cols.length); for (k = 0; k < nb; k++) blob(g, R, W*(0.25 + R()*0.5), H*(0.3 + R()*0.4), W*(0.12 + R()*0.16), H*(0.12 + R()*0.16), cols[k] || c0, 0.08, 6); }
      if (ran && cols.length > 1 && !/smoke/.test(t)){ var fr = th.filter(function(o){ return o.k === 'fire' && o._x != null; }), a = fr[fr.length - 1], rc = a && water ? mix(COL.orange, wcol, 0.35) : mix(cols[0], cols[1], 0.5);
        blob(g, R, a ? (a._x + W*0.5)/2 : W*(0.4 + R()*0.2), a ? a._y - H*0.02 : H*(0.45 + R()*0.15), W*0.09, H*0.1, rc, 0.1, 6); } }
    if (MA > 0.35 && !done){ var R4 = rngOf(p.key + 'finish'), nightF = /\b(moon|night|stars?|after dark|blue-black)\b/.test(t);
      /* the last things a practiced hand adds: a few dry-brush drags across the ground, grass ticks and fallen leaves in the foreground, a spatter, and, when he has read about edges, his darkest darks restated */
      var hzF = H*hand.hz; if (!/\bwater\b|\bcreek\b|\bpool\b|\bfish\b/.test(t)){ for (k = 0; k < 3 + Math.round(5*MA); k++){ var dy = hzF*1.1 + (H - hzF*1.1)*R4(), dx = W*R4()*0.7; line(g, R4, dx, dy, dx + W*(0.1 + 0.25*R4()), dy + (R4() - 0.5)*5, nightF ? '#1c2238' : '#7a5c3c', 3 + 7*R4(), 0.03 + 0.05*MA, 3); }
        for (k = 0; k < Math.round(16*MA); k++){ var gx = W*R4(), gy = H*(0.8 + 0.18*R4()), gh = H*(0.02 + 0.035*R4()); line(g, R4, gx, gy, gx + (R4() - 0.5)*8, gy - gh, nightF ? '#141a30' : mix('#6d7a3e', '#a8843f', R4()), 1 + R4(), 0.3 + 0.3*MA, 1); } }
      for (k = 0; k < Math.round(26*MA); k++){ g.fillStyle = rgba(nightF ? '#141a30' : '#5a4636', 0.1 + 0.2*R4()); g.beginPath(); g.arc(W*R4(), H*(0.55 + 0.45*R4()), 0.6 + 1.6*R4(), 0, Math.PI*2); g.fill(); } }
    if (/\b(four |dark(ened)? |the )?corners\b/.test(t) && /dark|black/.test(t)) [[0, 0], [W, 0], [0, H], [W, H]].forEach(function(c){ blob(g, R, c[0], c[1], W*0.2, H*0.24, '#3a302a', 0.07, 6); });
    if (/fuzz|fuzzy|rough/.test(t)){ for (i = 0; i < 400; i++){ g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(W*0.62 + R()*W*0.2, H*0.38 + R()*H*0.25, 1.5, 1.5); } }
    g.restore();
    if (MA > 0.45 && !done && !p.canvas){ /* he has learned to tape his sheet down first: when the tape comes off the picture stops at a clean edge with bare paper all round */
      var mg = Math.round(Math.min(W, H)*(0.035 + 0.03*MA)); g.fillStyle = paper; g.fillRect(0, 0, W, mg); g.fillRect(0, H - mg, W, mg); g.fillRect(0, 0, mg, H); g.fillRect(W - mg, 0, mg, H);
      g.strokeStyle = 'rgba(90,75,55,0.16)'; g.lineWidth = 1; g.strokeRect(mg + 0.5, mg + 0.5, W - 2*mg - 1, H - 2*mg - 1); }
    if (p.canvas){ g.strokeStyle = 'rgba(90,70,45,0.35)'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10); } }

  /* ---- the card */
  function fmt(t){ try { return new Date(t).toLocaleString(undefined, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}); } catch (e) { return t; } }
  function open(){ var rc = document.getElementById('readCard'); if (!rc) return; var card = rc.firstElementChild; card.classList.add('big');
    card.innerHTML = '<div style="font:700 35px Gaegu;margin:0 0 10px">Token’s paintings</div><div style="opacity:.75">Looking through his notebook…</div>';
    card.scrollTop = 0; rc.style.display = 'flex';
    loadDays(function(){ var L = collect();
      card.innerHTML = '<div style="font:700 35px Gaegu;margin:0 0 10px">Token’s paintings</div>' +
        (L.length ? '<div style="margin:6px 0 14px;opacity:.8;font-size:17px">Painted with the box of colors his maker left at the stump. Each one is drawn here from what he wrote about it, bare paper and all.</div>' +
          L.map(function(p, i){ return '<figure style="margin:0 0 30px;padding:12px 12px 14px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);border-radius:12px"><canvas class="pntC" data-i="' + i + '" width="600" height="' + (p.canvas ? 520 : 420) + '" style="width:100%;height:auto;display:block;background:#f4eedf;border-radius:2px;box-shadow:0 6px 18px rgba(0,0,0,.4)"></canvas>' +
            /* (12-09, Cam: "it's hard to tell which description goes to which painting ... move download full size to right justified, reduce 33%": each painting and its words sit in one framed card, the words right under the painting; the button is a third smaller, on the right beside the title) */
            '<figcaption style="margin-top:12px"><button class="btn pntD" data-i="' + i + '" style="float:right;margin:0 0 6px 12px;font-size:10px;padding:4px 9px">Download full size</button><b>' + esc(p.title) + '</b><br><span style="opacity:.65;font-size:16px">' + esc(fmt(p.at)) + '</span><br><span style="font-size:17px">' + esc(p.words.join(' ')) + '</span><div style="clear:both"></div></figcaption></figure>'; }).join('')
          : '<div style="margin:6px 0">Token has his paints, but he hasn’t painted anything yet.</div>') +
        '<button class="btn" style="margin-top:14px;width:100%">Close</button>';
      card.querySelectorAll('canvas.pntC').forEach(function(c){ try { draw(c, L[+c.dataset.i]); } catch (e) {} });
      card.querySelectorAll('button.pntD').forEach(function(bt){ bt.onclick = function(){ save(L[+bt.dataset.i], bt); }; });
      var cl = card.querySelectorAll('button'); cl[cl.length - 1].onclick = function(){ rc.style.display = 'none'; }; }); }
  /* the same painting, drawn again six times larger (3600 pixels wide) and handed over as a PNG: the phone's share sheet where there is one (Save Image), a plain download elsewhere */
  /* full-size finish: enlarged, the washes are only smooth shapes, which reads as blur. Real watercolor has detail at this scale, so it is added pixel by pixel at the final size:
     the tooth of cold-press paper (lit from the upper left), pigment settling into the hollows of the paper and thinning on its peaks, a slow mottling inside each wash,
     and the darker line where a wash dried at its edge. All of it is seeded from the painting itself, so the same painting always comes out the same. */
  function enhance(cv, p){ var W = cv.width, H = cv.height, g = cv.getContext('2d'), R = rngOf('fin' + p.key), N = 512, M = N - 1;
    function tile(rad, passes){ var a = new Float32Array(N*N), b = new Float32Array(N*N), i, x, y, k, t; for (i = 0; i < N*N; i++) a[i] = R();
      for (k = 0; k < passes; k++){ for (y = 0; y < N; y++) for (x = 0; x < N; x++){ t = 0; for (i = -rad; i <= rad; i++) t += a[y*N + ((x + i) & M)]; b[y*N + x] = t; }
        for (y = 0; y < N; y++) for (x = 0; x < N; x++){ t = 0; for (i = -rad; i <= rad; i++) t += b[((y + i) & M)*N + x]; a[y*N + x] = t; } }
      var mn = 1e30, mx = -1e30; for (i = 0; i < N*N; i++){ if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; } for (i = 0; i < N*N; i++) a[i] = (a[i] - mn)/(mx - mn)*2 - 1; return a; }
    var fine = tile(2, 2), mid = tile(7, 2), slow = tile(24, 2);
    var pc = p.canvas ? [239, 230, 210] : [244, 238, 223];
    // a soft, small copy of the painting: where the paint is thinner than its surroundings is an edge
    var sw = Math.round(W/10), sh = Math.round(H/10), c1 = document.createElement('canvas'), c2 = document.createElement('canvas'); c1.width = sw; c1.height = sh; c2.width = Math.round(sw/2.5); c2.height = Math.round(sh/2.5);
    var g1 = c1.getContext('2d'), g2 = c2.getContext('2d'); g1.drawImage(cv, 0, 0, sw, sh); g2.drawImage(c1, 0, 0, c2.width, c2.height); g1.drawImage(c2, 0, 0, sw, sh);
    var sd = g1.getImageData(0, 0, sw, sh).data, soft = new Float32Array(sw*sh), i; for (i = 0; i < sw*sh; i++) soft[i] = Math.min(1, (Math.abs(sd[i*4] - pc[0]) + Math.abs(sd[i*4 + 1] - pc[1]) + Math.abs(sd[i*4 + 2] - pc[2]))/110);
    var band = 256; for (var y0 = 0; y0 < H; y0 += band){ var bh = Math.min(band, H - y0), im = g.getImageData(0, y0, W, bh), d = im.data;
      for (var yy = 0; yy < bh; yy++){ var y = y0 + yy, fy = (y + 0.5)/10 - 0.5, sy = Math.max(0, Math.min(sh - 2, Math.floor(fy))), ty = Math.max(0, Math.min(1, fy - sy));
        for (var x = 0; x < W; x++){ var o = (yy*W + x)*4, r = d[o], gg = d[o + 1], bb = d[o + 2];
          var am = (Math.abs(r - pc[0]) + Math.abs(gg - pc[1]) + Math.abs(bb - pc[2]))/110; if (am > 1) am = 1;
          var hF = fine[(y & M)*N + (x & M)], hM = mid[((y*0.5) & M)*N + ((x*0.5) & M)], hh = 0.6*hF + 0.4*hM;
          var hU = 0.6*fine[((y - 2) & M)*N + ((x - 2) & M)] + 0.4*mid[(((y - 2)*0.5) & M)*N + (((x - 2)*0.5) & M)], lit = hh - hU;   // slope toward the light
          var sl = slow[((y*0.21) & M)*N + ((x*0.21) & M)];
          var fx = (x + 0.5)/10 - 0.5, sx = Math.max(0, Math.min(sw - 2, Math.floor(fx))), tx = Math.max(0, Math.min(1, fx - sx)), q = sy*sw + sx;
          var sf = (soft[q]*(1 - tx) + soft[q + 1]*tx)*(1 - ty) + (soft[q + sw]*(1 - tx) + soft[q + sw + 1]*tx)*ty, edge = am - sf - 0.03; if (edge < 0) edge = 0; if (edge > 0.5) edge = 0.5;
          var f = 1 + 0.05*lit + 0.012*hh + am*(0.16*hh + 0.07*sl) - edge*0.5;
          d[o] = r*f; d[o + 1] = gg*f; d[o + 2] = bb*f; } }
      g.putImageData(im, 0, y0); } }
  function save(p, bt){ var K = 6, w = 600, h = p.canvas ? 520 : 420, cv = document.createElement('canvas'); cv.width = w*K; cv.height = h*K; var g = cv.getContext('2d'); g.scale(K, K);
    var old = bt.textContent; bt.textContent = 'Painting it full size…'; bt.disabled = true; var done = function(msg){ bt.textContent = msg || old; bt.disabled = false; if (msg) setTimeout(function(){ bt.textContent = old; }, 4000); };
    setTimeout(function(){ try { draw({width:w, height:h, fine:true, getContext:function(){ return g; }}, p); enhance(cv, p); } catch (e) { return done('Could not draw it'); }
      var name = 'token-painting-' + String(p.title || 'painting').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + String(p.at || '').slice(0, 10) + '.png';
      cv.toBlob(function(bl){ if (!bl) return done('Could not save it');
        var plain = function(){ var u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(u); }, 30000); done('Saved'); };
        try { var f = new File([bl], name, {type:'image/png'}); if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({files:[f]})){ navigator.share({files:[f], title:p.title || 'Token’s painting'}).then(function(){ done(); }, function(e){ if (e && e.name === 'AbortError') done(); else plain(); }); return; } } catch (e) {}
        plain(); }, 'image/png'); }, 30); }
  function addBtn(){ var bs = document.getElementById('btns'); if (!bs || document.getElementById('pntBtn')) return !!bs;
    var b = document.createElement('button'); b.className = 'btn light'; b.id = 'pntBtn'; b.textContent = 'His paintings';
    var after = document.getElementById('phoBtn'); bs.insertBefore(b, after ? after.nextSibling : null); b.onclick = open; return true; }
  var tries = 0, iv = setInterval(function(){ tries++; if (addBtn() || tries > 60){ if (tries > 60) clearInterval(iv); } var b = document.getElementById('pntBtn'), ph = document.getElementById('phoBtn'); if (b && ph && ph.nextSibling !== b) ph.parentNode.insertBefore(b, ph.nextSibling);   /* keep it right under "His pictures" (that button is added late) */ vis(b, who() === 'token');
    /* and in his Details panel, as a tab beside "his things" */
    var tb = document.getElementById('pntTab'), th = document.getElementById('thingsTab'); if (!tb && th){ tb = document.createElement('button'); tb.className = 'tab'; tb.id = 'pntTab'; tb.dataset.t = 'paintings'; tb.textContent = 'his paintings'; th.parentNode.insertBefore(tb, th.nextSibling);
      tb.onclick = function(){ var d = document.getElementById('diary'); if (d) d.classList.remove('open'); open(); }; }
    vis(tb, who() === 'token'); }, 1000);
  /* (whose view it is can change at any time: the button and the tab follow it for as long as the page is open, not just its first minute) */
  /* (12-08, Cam: "Token's paintings are still showing up on Gage's menu": the Details tabs are styled display:inline-block !important, which beat the plain inline hide. The hide is marked important too now) */
  var vis = function(e, on){ if (!e) return; if (on) e.style.removeProperty('display'); else e.style.setProperty('display', 'none', 'important'); };
  setInterval(function(){ var on = who() === 'token'; vis(document.getElementById('pntBtn'), on); vis(document.getElementById('pntTab'), on); }, 400);
  window.__paintDraw = draw; window.__paintCollect = collect; window.__paintSheetOf = sheetOf; window.__paintLoad = loadDays; window.__paintInk = inkList; window.__paintParse = function(w){ var t = subject(w).toLowerCase(); return {t:t, th:parse(t).map(function(o){ return o.k + (o.n > 1 ? 'x' + o.n : '') + (o.side.left ? ':L' : o.side.right ? ':R' : '') + (o.side.far ? ':far' : '') + (o.col ? o.col : ''); })}; };
})();

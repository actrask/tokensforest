/* Token's Forest in a headset (AR). Public site only; shown only in a headset browser. Two modes:
   - Tabletop: the whole map as a living model on a real table, seen through the headset's passthrough cameras.
   - Into the Forest: a patch of Gage's camp on your floor at life size (Gage stands 5 ft 3 in), to walk up to and around on foot.

   How it works
   - The page hands over its renderer, scene and camera in window.__arKit (set in frame() in index.html) and, while
     window.__arDraw is set, lets this file draw each frame instead of the pencil pass.
   - Nothing in the world is scaled. The viewer is made a giant instead: each eye's position is multiplied by S
     (world units per real meter) and the view stays rigid, so lights, shadows and shaders behave as on the page.
   - A headset cannot draw 1,700 separate objects twice a frame, so the still things (trees, rocks, furniture) are
     fused into a few merged meshes when AR starts ("bake"). The characters, fires, water and anything that moves stay live.
   - What the pencil pass adds on the page (ink lines, haze, sky, stars, bloom, smoke particles) is not drawn here.

   Controls (Touch controllers)
     hold one grip        move the map and turn it with your wrist
     hold both grips      pull apart / push together to resize, and turn
     thumbstick           left-right turns, up-down raises or lowers
     trigger              treetops on / off (off by default: the trees are cut low so the forest floor can be seen from above)
     A or X               daylight preview on / off (the light only; their day carries on in real time)
     B or Y               show / hide the card with these controls and the frame rate
*/
(function(){
  'use strict';
  var FORCE = /(?:^#|&)ar\b/.test(location.hash || ''), FIX = /(?:^#|&)arfix\b/.test(location.hash || ''), HEADSET = /OculusBrowser|Quest/.test(navigator.userAgent) || /(?:^#|&)headset\b/.test(location.hash || '');   // #ar shows the button outside a headset (for testing); #arfix holds the detail level
  if (!navigator.xr || !(FORCE || /OculusBrowser|Quest/.test(navigator.userAgent))) return;

  var A = {on:false, session:null, K:null, inXR:false, frame:null, chainDead:false, save:null,
           place:null, placed:false, anchor:null, anchorWant:0, grab:null, card:null, cardOn:true,
           bake:null, snap:null, snapAt:0, bakedS:0, demoted:null, lastCheck:0, lastBake:0, tier:0,
           fpsN:0, fpsT:0, fps:0, slow:0, shadowT:-99, day:false, t0:0, btn:{}};
  var KEY = 'forestAR', WKEY = 'forestARwalk', VER = '7.8';
  var GAGE_M = 1.6002*0.603, WALK = {x:24.6, z:4.75}, WALK0 = {x:24.6, z:4.75}, WALK_R0 = 7.62;   /* (5.22: 50 ft across, Cam 12-06) */   /* (5.19: the patch half again as wide, 2.5 -> 3.75 m, Cam 12-06) */   // Into the Forest: Gage's height sets the scale (5.14: shown at 60% of life size, so he stands about 3 ft 2 in); the patch is centered on his fire circle; 2.5 m from the center to each straight edge (5 m across) to start, the right stick makes it smaller or larger
  function walk(){ return A.mode === 'walk'; }
  function upm(){ var c = A.K.CH.gage, ik = c && c.ik; return (ik && ik.Hc > 0.3 ? ik.Hc : 0.958)/GAGE_M; }   // world units per real meter at life size
  function floorAt(B0, x, z){ return B0.yb + B0.ta*(x - B0.cx) + B0.tb*(z - B0.cz); }   // (Into the Forest: where your floor is, in the forest)
  function scaleS(B0){ return walk() ? A.upmS : B0.span/A.place.size; }
  var OCT = []; for (var oi = 0; oi < 8; oi++) OCT.push([Math.cos(oi*Math.PI/4), Math.sin(oi*Math.PI/4)]);
  function walkCrop(){   // the octagon of ground shown at life size; its lowest ground point is set on your floor
    var K = A.K, R = A.walkR*A.upmS, cx = WALK.x, cz = WALK.z, n = 0, sy = 0, sxy = 0, szy = 0, sxx = 0, szz = 0;
    for (var j = -10; j <= 10; j++) for (var i = -10; i <= 10; i++){ var dx = R*i/10, dz = R*j/10; if (Math.max(Math.abs(dx), Math.abs(dz), (Math.abs(dx) + Math.abs(dz))*0.7071) > R) continue;
      var y = K.G(cx + dx, cz + dz); n++; sy += y; sxy += dx*y; szy += dz*y; sxx += dx*dx; szz += dz*dz; }
    // the camp's ground slopes gently downhill; it is fitted with a flat plane and the whole camp is tipped (a few degrees) so that plane lies on your floor
    var c = sy/n, a = sxx ? sxy/sxx : 0, b = szz ? szy/szz : 0;
    return {x0:cx - R, x1:cx + R, z0:cz - R, z1:cz + R, cx:cx, cz:cz, span:2*R, R:R, yb:c, ta:a, tb:b, oct:true, cave:full().cave};
  }   // (VER is shown on the button and the card, to tell which build a headset has loaded)
  // the part of the world shown: a square of ground, cut at the cliff's lip (or at the fence, until the cliff is found)
  var Z0 = -52, Z1 = 52, X1 = 52, YB = -1.6, YTOP = 8, MARGIN = 9, EARTH = [0.36, 0.30, 0.20], PATH = [0.50, 0.42, 0.29];   // (ground and path colors, linear)   // (YTOP: where the trees are cut when the treetops are off)
  var TESTS = ['everything', 'no small plants', 'no plants, no fused forest', 'only your room (passthrough)'];   // the test switch (thumbstick click): what each step leaves out, to see in the headset which part costs the frames
  var TIERS = [{rMin:0.0012, grass:1, shadowEvery:1}, {rMin:0.0025, grass:0.6, shadowEvery:2}, {rMin:0.004, grass:0.4, shadowEvery:4}];

  function known(){ var K = A.K, s = {}; ['token', 'gage'].forEach(function(id){ var k = K.CH[id] && K.CH[id].STATE && K.CH[id].STATE.known; (k || []).forEach(function(n){ s[n] = 1; }); }); return s; }
  function full(){ var k = known(); var x0 = k.cliff ? -47 : -36; return {x0:x0, x1:X1, z0:Z0, z1:Z1, cx:(x0 + X1)/2, cz:0, span:Math.max(X1 - x0, Z1 - Z0), cave:!k.cave}; }
  function whereAre(){ var K = A.K, out = []; ['token', 'gage'].forEach(function(id){ var c = K.CH[id]; if (c && c.tok && isFinite(c.tok.x) && isFinite(c.tok.z)) out.push({x:c.tok.x, z:c.tok.z}); }); return out; }
  /* the table shows a square fitted around the two of them (the whole map makes them too small to find); it is fitted again when one walks out of it */
  function cropNow(){
    var F = full(), ps = whereAre(); if (!ps.length) return F;
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; ps.forEach(function(p){ x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
    var span = Math.max(x1 - x0, z1 - z0) + 2*MARGIN; span = Math.max(26, span); if (span >= Math.min(F.x1 - F.x0, F.z1 - F.z0)) return F;
    var cx = (x0 + x1)/2, cz = (z0 + z1)/2, h = span/2;
    cx = Math.max(F.x0 + h, Math.min(F.x1 - h, cx)); cz = Math.max(F.z0 + h, Math.min(F.z1 - h, cz));
    return {x0:cx - h, x1:cx + h, z0:cz - h, z1:cz + h, cx:cx, cz:cz, span:span, cave:F.cave};
  }
  function bounds(){ if (!A.crop) A.crop = walk() ? walkCrop() : cropNow(); return A.crop; }
  function cropCheck(){   // someone has walked to the edge (or they are now close enough for a much tighter square): fit it again
    var B = A.crop, ps = whereAre(); if (walk() || !B || !ps.length) return false;
    var out = ps.some(function(p){ return p.x < B.x0 + 3 || p.x > B.x1 - 3 || p.z < B.z0 + 3 || p.z > B.z1 - 3; });
    var N = cropNow(); if (out || N.span < B.span*0.6 || N.cave !== B.cave){ A.crop = N; return true; } return false;
  }

  /* ------------------------------------------------------------------ the button */
  var btn = null, btnW = null, btnM = null, bar = null, fsb = null;
  function labelButtons(){ if (btn) btn.innerHTML = 'Tabletop<small>the forest on your table \u00b7 build ' + VER + '</small>'; if (btnW) btnW.innerHTML = 'Into the Forest<small>Gage\u2019s camp in your room, walk around it \u00b7 build ' + VER + '</small>'; if (btnM) btnM.innerHTML = 'MAX<small>the full desktop picture in VR, a stress test \u00b7 build ' + VER + '</small>'; }
  function showButton(xr){
    if (bar) return;
    var css = document.createElement('style');
    css.textContent = '#arBar{position:fixed;z-index:60;left:50%;top:12px;transform:translateX(-50%);display:flex;gap:10px;align-items:stretch}#arBar button{padding:10px 20px;border:0;border-radius:999px;background:rgba(30,25,22,.82);color:#efe6d6;font:700 15px/1.2 system-ui,sans-serif;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.3)}#arBar button:disabled{opacity:.6}#arBar small{display:block;font-weight:500;font-size:11px;opacity:.8;margin-top:2px}body.present.playing #arGo,body.cine #arGo,body.present.playing #arWalk,body.cine #arWalk{display:none}body.present.playing #fsGo,body.cine #fsGo{opacity:.35}';
    document.head.appendChild(css);
    bar = document.createElement('div'); bar.id = 'arBar';
    bar.style.setProperty('visibility', 'visible', 'important');   // (the title card hides every other button on the page; these stay)
    fsb = document.createElement('button'); fsb.id = 'fsGo'; fsb.type = 'button'; fsb.textContent = 'Full screen';
    fsb.addEventListener('click', function(e){ e.stopPropagation(); var d = document; try { if (d.fullscreenElement) d.exitFullscreen(); else d.documentElement.requestFullscreen({navigationUI:'hide'}); } catch (x) {} });
    document.addEventListener('fullscreenchange', function(){ fsb.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
    bar.appendChild(fsb);
    if (xr){ btn = document.createElement('button'); btn.id = 'arGo'; btn.type = 'button';
      btn.addEventListener('click', function(e){ e.stopPropagation(); start('table'); });
      btnW = document.createElement('button'); btnW.id = 'arWalk'; btnW.type = 'button';
      btnW.addEventListener('click', function(e){ e.stopPropagation(); start('walk'); });
      btnS = document.createElement('button'); btnS.id = 'arStory'; btnS.type = 'button'; btnS.innerHTML = 'Gage\u2019s day<small>told aloud, you go where he goes \u00b7 build ' + VER + '</small>';
      btnS.addEventListener('click', function(e){ e.stopPropagation(); storyStart(); });
      btnM = document.createElement('button'); btnM.id = 'arMax'; btnM.type = 'button'; btnM.addEventListener('click', function(e){ e.stopPropagation(); maxStart(); });
      labelButtons(); bar.appendChild(btn); bar.appendChild(btnW); bar.appendChild(btnS); bar.appendChild(btnM); }
    document.body.appendChild(bar);
  }
  function say(t){ var b = walk() ? btnW : btn; if (b){ b.innerHTML = t; } }
  /* ------------------------------------------------------------------ the headset's own front screen
     In a headset browser the page loads the forest but never draws its full picture (the pencil passes alone bring a headset to a crawl).
     Behind this screen the world is kept current once a second, without drawing; "Open the full page anyway" brings the page back as on any other device. */
  var land = null, idle = {on:false, timer:0};
  function idleDraw(){ if (A.on) return false; if (!idle.on) return false; clearTimeout(idle.timer); idle.timer = setTimeout(function(){ if (idle.on && !A.on && window.__arKit){ window.__arSlowTick = true; requestAnimationFrame(window.__arKit.frame); } }, 1000); return true; }   // the world's logic ran (frame() up to the headset hook); nothing is drawn; the next pass in a second
  function idleOn(){ idle.on = true; window.__arDraw = idleDraw; var b = document.getElementById('boot'); if (b) b.remove(); if (land){ land.style.display = 'flex'; if (bar && bar.parentNode !== land.box) land.box.insertBefore(bar, land.full); } document.body.classList.add('arLanding');
    if (window.__arKit) requestAnimationFrame(window.__arKit.frame); }
  function idleOff(){ idle.on = false; clearTimeout(idle.timer); if (window.__arDraw === idleDraw) window.__arDraw = null; if (land) land.style.display = 'none'; if (bar){ document.body.appendChild(bar); } document.body.classList.remove('arLanding'); if (window.__arKit) requestAnimationFrame(window.__arKit.frame); }
  function makeLanding(){
    var css = document.createElement('style');
    css.textContent = '#arLand{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:#1b1612 url(hero.jpg) center/cover no-repeat}#arLand:before{content:"";position:absolute;inset:0;background:rgba(20,16,12,.55)}#arLand .box{position:relative;text-align:center;color:#efe6d6;font:500 18px/1.4 system-ui,sans-serif;max-width:720px;padding:24px}#arLand h1{font:700 44px/1.1 Georgia,serif;margin:0 0 6px}#arLand p{margin:0 0 22px;opacity:.85}#arLand #arBar{position:static;transform:none;margin:0 auto 22px}#arLand .full{background:none;border:1px solid rgba(239,230,214,.5);color:#efe6d6;border-radius:999px;padding:8px 18px;font:500 14px system-ui,sans-serif;cursor:pointer}#arBack{position:fixed;z-index:60;right:12px;top:12px;padding:8px 16px;border:0;border-radius:999px;background:rgba(30,25,22,.82);color:#efe6d6;font:600 13px system-ui,sans-serif;cursor:pointer;display:none}body.arFull #arBack{display:block}#arLand,#arLand *,#arBack{visibility:visible!important}';   // (the title card hides every other button on the page; these stay)
    document.head.appendChild(css);
    land = document.createElement('div'); land.id = 'arLand'; land.style.setProperty('visibility', 'visible', 'important');
    land.innerHTML = '<div class="box"><h1>Token\u2019s Forest</h1><p>Headset view. <b>Tabletop</b> puts the whole forest on a table in your room; <b>Into the Forest</b> sets Gage\u2019s camp on your floor, to walk around. The full page is made for screens and runs slowly here.</p><button class="full" type="button">Open the full page anyway (slow in a headset)</button></div>';
    land.box = land.firstChild; land.full = land.box.querySelector('.full');
    land.full.addEventListener('click', function(e){ e.stopPropagation(); document.body.classList.add('arFull'); idleOff(); });
    document.body.appendChild(land);
    // pairing: make this headset one of the maker's devices with a six-digit code from the keeper page (no passphrase typing in the headset)
    (function(){
      var css2 = document.createElement('style');
      css2.textContent = '#arPair{margin-top:14px;font:500 14px system-ui,sans-serif;opacity:.85}#arPair button.pp{background:none;border:1px solid rgba(239,230,214,.5);color:#efe6d6;border-radius:999px;padding:8px 18px;font:500 14px system-ui,sans-serif;cursor:pointer}#arPad{display:none;margin:14px auto 0;max-width:330px}#arPad .shown{font:700 40px/1.2 ui-monospace,monospace;letter-spacing:.2em;min-height:52px;margin-bottom:10px}#arPad .keys{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}#arPad .keys button{height:68px;border:0;border-radius:14px;background:rgba(239,230,214,.16);color:#efe6d6;font:600 30px system-ui,sans-serif;cursor:pointer}#arPad .keys button:active{background:rgba(239,230,214,.35)}#arPad .msg{min-height:22px;margin-top:10px;font-size:15px}';
      document.head.appendChild(css2);
      var has = ''; try { has = localStorage.getItem('forestAdmin') || ''; } catch (e) {}
      var w = document.createElement('div'); w.id = 'arPair';
      if (has){ w.innerHTML = 'This headset is paired as yours: your visits reach Gage.<br><button class="pp" type="button" style="margin-top:10px">Let Gage hear you (microphone)</button>'; land.box.appendChild(w);
        var mb = w.querySelector('.pp'), heard = function(){ mb.replaceWith(document.createTextNode('Gage can hear you: in Into the Forest, hold A or X to talk.')); };
        try { navigator.permissions.query({name:'microphone'}).then(function(q){ if (q.state === 'granted') heard(); }).catch(function(){}); } catch (e) {}
        mb.addEventListener('click', function(e){ e.stopPropagation(); navigator.mediaDevices.getUserMedia({audio:true}).then(function(st){ st.getTracks().forEach(function(t){ t.stop(); }); heard(); }).catch(function(err){ mb.textContent = 'Microphone blocked: ' + ((err && err.message) || err); }); });
        return; }
      w.innerHTML = '<button class="pp" type="button">Pair this headset as yours</button><div id="arPad"><div class="shown"></div><div class="keys"></div><div class="msg">Enter the six digits from the keeper page.</div></div>';
      land.box.appendChild(w);
      var pad = w.querySelector('#arPad'), shown = pad.querySelector('.shown'), keys = pad.querySelector('.keys'), msg = pad.querySelector('.msg'), code = '', busy = false;
      function show(){ shown.textContent = (code + '______').slice(0, 6).replace(/(...)(...)/, '$1 $2'); }
      function send(){ busy = true; msg.textContent = 'Checking…';
        fetch('/api/pair', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code:code}), cache:'no-store'})
          .then(function(r){ return r.json(); }).then(function(j){ busy = false;
            if (j && j.key){ try { localStorage.setItem('forestAdmin', j.key); } catch (e) {} pad.style.display = 'none'; w.querySelector('.pp').style.display = 'none'; w.insertAdjacentText('beforeend', 'Paired. This headset is yours: your visits reach Gage.'); return; }
            msg.textContent = (j && j.error) || 'That did not work.'; code = ''; show(); })
          .catch(function(){ busy = false; msg.textContent = 'Could not reach the forest. Try again.'; });
      }
      ['1','2','3','4','5','6','7','8','9','⌫','0','✕'].forEach(function(k){ var b = document.createElement('button'); b.type = 'button'; b.textContent = k;
        b.addEventListener('click', function(e){ e.stopPropagation(); if (busy) return;
          if (k === '⌫') code = code.slice(0, -1); else if (k === '✕'){ code = ''; pad.style.display = 'none'; } else if (code.length < 6) code += k;
          show(); if (code.length === 6) send(); });
        keys.appendChild(b); });
      w.querySelector('.pp').addEventListener('click', function(e){ e.stopPropagation(); pad.style.display = pad.style.display === 'block' ? 'none' : 'block'; code = ''; show(); });
    })();
    var back = document.createElement('button'); back.id = 'arBack'; back.type = 'button'; back.textContent = 'Headset screen';
    back.style.setProperty('visibility', 'visible', 'important'); back.style.setProperty('z-index', '10000', 'important');
    back.addEventListener('click', function(e){ e.stopPropagation(); document.body.classList.remove('arFull'); idleOn(); });
    document.body.appendChild(back);
  }
  function whenBody(f){ if (document.body) f(); else document.addEventListener('DOMContentLoaded', f); }
  navigator.xr.isSessionSupported('immersive-ar').then(function(ok){ whenBody(function(){ showButton(!!ok); if (HEADSET){ makeLanding(); idleOn(); } }); }).catch(function(){ whenBody(function(){ showButton(false); if (HEADSET){ makeLanding(); idleOn(); } }); });

  /* ------------------------------------------------------------------ start / stop */
  /* ---- Gage's day, in the forest: his last whole day is told aloud (the page's own narration and replay), and Into the Forest follows the telling. Whenever he leaves the
     patch, or settles somewhere new, it all fades to black, the patch moves to where he is now, you are stood on clear ground a little way off facing him, and it fades back.
     Started from the landing screen because the voice may only start from a tap. The trigger pauses and resumes the telling. ---- */
  var btnS = null;
  function chiDayNow(){ return new Intl.DateTimeFormat('en-CA', {timeZone:'America/Chicago', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date()); }
  function storyStart(){ var F = window.__forest; if (!F || !F.days || A.on || A.session) return; var N = F.days('gage') || {}, today = chiDayNow();
    var ds = Object.keys(N).filter(function(d){ return N[d] && N[d].text && d < today; }).sort().reverse().slice(0, 6);   // newest whole day first
    var go = function(day){ A.storyWant = {who:'gage', day:day}; try { F.play('gage', day); } catch (e) { console.warn('[ar] story', e); }
      window.__ev && window.__ev('ar', 'Gage’s day in the forest: ' + day); start('walk'); };
    /* only a day the narrator has recorded can be told (a day retold since its recording waits for the next night's): the newest one with its recording */
    var tryDay = function(i){ if (i >= ds.length){ if (btnS) btnS.innerHTML = 'No recorded day yet<small>the narrator records each night</small>'; return; }
      var day = ds[i]; fetch('audio/gage-' + day + '-' + F.fnv(N[day].text.trim()) + '.mp3', {method:'HEAD', cache:'no-store'}).then(function(r){ if (r.ok) go(day); else tryDay(i + 1); }).catch(function(){ tryDay(i + 1); }); };
    if (btnS) btnS.innerHTML = 'Finding his day…'; tryDay(0); }
  function storyFree(x, z, gy){ var K = A.K, y = K.G(x, z); if (y < -0.35 || Math.abs(y - gy) > 0.45) return false;
    var O = K.OBST || []; for (var i = 0; i < O.length; i++){ var o = O[i]; if (Math.hypot(o.x - x, o.z - z) < (o.r || 0.3) + 0.3) return false; } return true; }
  function storySpot(G, face){ var D = 1.4*A.upmS, gy = A.K.G(G.x, G.z);   // in front of his face first, then round him either way
    for (var k = 0; k < 12; k++){ var a = face + (k % 2 ? 1 : -1)*Math.ceil(k/2)*Math.PI/6, x = G.x + Math.sin(a)*D, z = G.z + Math.cos(a)*D; if (storyFree(x, z, gy)) return {x:x, z:z}; }
    return {x:G.x + Math.sin(face)*D, z:G.z + Math.cos(face)*D}; }
  function storyMove(G, face, ref, f){ var P = A.place, vp = f.getViewerPose(ref); if (!vp) return false; var hp = vp.transform.position, hy = yawOf(vp.transform.orientation);
    var U = storySpot(G, face), vx = G.x - U.x, vz = G.z - U.z, d = Math.hypot(vx, vz)/A.upmS, hv = Math.atan2(-vx, -vz);   // (the heading from your new spot to him, in the world)
    WALK.x = G.x; WALK.z = G.z; P.yaw = hy - hv; P.x = hp.x - Math.sin(hy)*d; P.z = hp.z - Math.cos(hy)*d; P.y = 0;   // he is put d meters in front of where you face; the patch is centered on him
    A.crop = null; if (A.bake) unbake(); A.snap = null; A.rebake = false; A.lastBake = 0; A.anchor = null; A.anchorWant++;
    A.story.at = {x:G.x, z:G.z}; A.story.moves++; window.__ev && window.__ev('ar', 'story move ' + A.story.moves + ' to ' + G.x.toFixed(1) + ', ' + G.z.toFixed(1)); return true; }
  function storyStep(now){ var S = A.story, F = window.__forest, K = A.K, T = K.THREE; if (!S || !walk()) return;
    if (!A.veil){ A.veil = new T.Mesh(new T.SphereGeometry(0.25, 16, 8), new T.MeshBasicMaterial({color:0x000000, transparent:true, opacity:0, side:T.BackSide, depthTest:false, depthWrite:false, fog:false})); A.veil.userData.arOwn = true; A.veil.renderOrder = 99999; A.veil.frustumCulled = false; K.scene.add(A.veil); }
    var on = F && F.on && F.on(); if (!on && !S.over && now - S.t0 > 4000){ S.over = true; A.cardOn = true; }
    if (!S.fade && (S.over || !on || F.time() < 0.3)) return;   /* (the first move waits for the telling to have put him where its first moment is; when it is all told, you stay where it ended) */
    var g = K.CH && K.CH.gage && K.CH.gage.group; if (!g) return; var G = g.getWorldPosition(new T.Vector3()), face = g.rotation.y;
    var fd = S.fade; if (fd){ var e = now - fd.t;
      if (fd.ph === 'out'){ A.veil.material.opacity = Math.min(1, e/260); if (e >= 260){ if (storyMove(fd.G, fd.face, K.renderer.xr.getReferenceSpace(), A.frame)){ fd.ph = 'hold'; fd.t = now; } } }
      else if (fd.ph === 'hold'){ A.veil.material.opacity = 1; window.__arCut = (window.__arCut || 0) + 1;   /* (the light may move to the new hour only while the view is black) */ if ((A.bake && !A.rebake && now - fd.t > 300) || e > 3500){ fd.ph = 'in'; fd.t = now; } }
      else { A.veil.material.opacity = Math.max(0, 1 - e/340); if (e >= 340){ S.fade = null; A.veil.material.opacity = 0; } }
      return; }
    if (now - S.chk < 400) return; S.chk = now;
    var moved = S.last ? Math.hypot(G.x - S.last.x, G.z - S.last.z) : 9; S.last = {x:G.x, z:G.z}; if (moved < 0.04) S.still += 0.4; else S.still = 0;
    var fromC = Math.hypot(G.x - WALK.x, G.z - WALK.z), R = A.walkR*A.upmS, fromAt = S.at ? Math.hypot(G.x - S.at.x, G.z - S.at.z) : 99;
    if (!S.at || fromC > 0.8*R || (fromAt > 1.5 && S.still >= 1.6)) S.fade = {ph:'out', t:now, G:{x:G.x, z:G.z}, face:face}; }
  function start(mode){
    var K = window.__arKit; if (!K || A.on || A.session) return;
    window.__btVR = false; A.mode = mode === 'walk' ? 'walk' : 'table'; A.K = K; A.upmS = upm(); A.natOn = A.mode === 'walk' && (/[#&]arlook=page/.test(location.hash) || (Q3 && !/[#&]arlook=old/.test(location.hash)));   /* (5.25, Cam 12-06: on Quest 3, Into the Forest shows the page's own scene: its real objects, materials, ground and sun shadows, not the fused low-detail copy made for the Quest 2; #arlook=old brings that back, #arlook=page forces the new one on any headset) */
    if (A.mode === 'walk' && adminKey()){ try { A.preCtx = new (window.AudioContext || window.webkitAudioContext)(); A.preCtx.resume(); } catch (e) { A.preCtx = null; } }   // (sound may only start from this tap)
    if (btn) btn.disabled = true; if (btnW) btnW.disabled = true;
    clearTimeout(idle.timer);
    A.K = K; try { snapshot(); } catch (e) { A.snap = null; }   // a first look at what is where, so the still things can be fused on the very first headset frame
    /* the floor first as a must; if the headset will not promise one (a Quest 3 with a stationary boundary, or one just set up, answers NotSupportedError), ask again with the floor only
       wished for, and if it is still not given, stand the forest on the standing origin dropped by a grown-up's eye height (see below). #arnofloor skips the first ask, for testing */
    var cfgs = [{requiredFeatures:['local-floor'], optionalFeatures:['anchors']}, {optionalFeatures:['local-floor', 'anchors']}]; if (/[#&]arnofloor/.test(location.hash)) cfgs.shift();
    var ask = function(i){ return navigator.xr.requestSession('immersive-ar', cfgs[i]).catch(function(e){ if (i + 1 < cfgs.length && e && e.name === 'NotSupportedError'){ window.__ev && window.__ev('ar', 'session ask ' + (i + 1) + ' refused (' + e.name + '), asking without requiring the floor'); return ask(i + 1); } throw e; }); };
    ask(0).then(function(session){
      A.K = K; A.session = session; var r = K.renderer, T = K.THREE;
      try { var F = window.__forest; if (F && F.on && F.on() && !A.storyWant) F.stop(); } catch (e) {}   // (unless the telling is what was asked for)
      A.story = A.storyWant && A.mode === 'walk' ? {who:A.storyWant.who, day:A.storyWant.day, t0:performance.now(), chk:0, last:null, still:0, at:null, moves:0, fade:null, over:false} : null; A.storyWant = null;   // a day being told stops: the table shows the forest as it is now
      A.save = {free:K.FREE.on, dir:K.DIR.on, peek:K.PEEK.on, bg:K.scene.background, cs:r.outputColorSpace, tm:r.toneMapping, ex:r.toneMappingExposure,
                near:K.camera.near, far:K.camera.far, clip:r.clippingPlanes, auto:r.xr.cameraAutoUpdate, hour:window.__hour,
                sun:{l:K.sun.shadow.camera.left, r:K.sun.shadow.camera.right, t:K.sun.shadow.camera.top, b:K.sun.shadow.camera.bottom, nb:K.sun.shadow.normalBias, au:K.sun.shadow.autoUpdate},
                lights:[], mirrors:[], grass:[], cuts:[], lit:[], ground:[], pools:[], sunCast:K.sun.castShadow};
      A.cutU = {value:new T.Vector4(-1e9, 1e9, -1e9, 1e9)}; A.cutO = {value:new T.Vector4(0, 0, 1e9, 0)};
      // the page's last pass (exposure, and the yellow-orange of sunlit ground pulled back) never runs in the headset: the same grade is done inside every material instead, as the renderer's "custom tone mapping"
      A.save.chunk = T.ShaderChunk.tonemapping_pars_fragment;
      if (A.natOn){ A.save.shChunk = T.ShaderChunk.shadowmap_pars_fragment; T.ShaderChunk.shadowmap_pars_fragment = A.save.shChunk.replace('#define PCSS_BS 16', '#define PCSS_BS 6').replace('#define PCSS_FS 32', '#define PCSS_FS 12'); }   /* (page look: the page's soft sun shadows, with 18 lookups a pixel in place of 48) */
      var C = T.ShaderChunk; A.save.fogChunks = [C.fog_pars_vertex, C.fog_vertex, C.fog_pars_fragment, C.fog_fragment];   // atmosphere: aerial haze across the depth of the table and a low mist on the forest floor (thicker in the creek bed), worked out in each material's own fog step
      C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vArW;\n#endif';
      C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n #ifdef USE_INSTANCING\n vArW = (modelMatrix*instanceMatrix*vec4(transformed, 1.0)).xyz;\n #else\n vArW = (modelMatrix*vec4(transformed, 1.0)).xyz;\n #endif\n#endif';
      C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vArW; uniform float fogNear; uniform float fogFar;\n#endif';
      C.fog_fragment = '#ifdef USE_FOG\n float arDepth = max(0.0, length(vArW - cameraPosition) - fogNear); float arSpan = max(1.0, fogFar - fogNear);\n float arAer = 1.0 - exp(-1.3*arDepth/arSpan);\n float arMist = 1.0 - exp(-arDepth*0.045*exp(-max(0.0, vArW.y + 0.7)/1.4));\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(0.42*arAer + 0.55*arMist, 0.0, 0.72));\n#endif';
      T.ShaderChunk.tonemapping_pars_fragment = A.save.chunk.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
        'vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; float L = dot(color, vec3(0.299, 0.587, 0.114)); float warm = clamp((color.r - color.b)*2.4, 0.0, 1.0)*smoothstep(0.3, 0.75, L); color = mix(color, vec3(L), 0.14 + 0.34*warm); float gex = max(color.g - max(color.r, color.b), 0.0); color = mix(color, vec3(L)*vec3(0.92, 1.0, 0.86), clamp(gex*3.0, 0.0, 0.55)); color *= 1.0 - 0.25*clamp(gex*3.0, 0.0, 1.0); vec3 hi = max(color - 0.78, 0.0); color = min(color, vec3(0.78)) + hi/(1.0 + 3.5*hi); return clamp(color, 0.0, 1.0); }');
      r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.CustomToneMapping;   // the page shows its picture ungraded-linear with an exposure; so does the table
      var ef = session.enabledFeatures, floorOK = ef ? (Array.prototype.indexOf.call(ef, 'local-floor') >= 0 && !/[#&]arnofloor/.test(location.hash)) : true; A.floorMode = floorOK ? 'local-floor' : 'local, floor estimated 1.6 m below the eyes';
      window.__ev && window.__ev('ar', 'reference space: ' + A.floorMode + (ef ? ' (enabled: ' + Array.prototype.join.call(ef, ', ') + ')' : ''));
      r.xr.setReferenceSpaceType(floorOK ? 'local-floor' : 'local'); r.xr.cameraAutoUpdate = false; try { r.xr.setFramebufferScaleFactor(Q3 ? 1.0 : 0.75); } catch (e) {} A.aa = !/[#&]araa=0/.test(location.hash) && !!window.__glAttrs; (window.__glAttrs || []).forEach(function(a){ a.antialias = A.aa; }); var fm = /[#&]arfov=([0-9.]+)/.exec(location.hash); A.fov = fm ? Math.max(0, Math.min(1, +fm[1])) : (Q3 ? 0.25 : 1); try { r.xr.setFoveation(A.fov); } catch (e) {} window.__ev && window.__ev('ar', 'edges: ' + (A.aa ? '4x smoothing' : 'no smoothing') + ', foveation ' + A.fov);   /* (5.23: the headset gets 4x edge smoothing (#araa=0 turns it off) and, on Quest 3, a gentle foveation (0.25, was the library's 1.0: the edges of your view were drawn coarse); #arfov=0..1 to try others) */   /* (5.19: the Quest 3 draws at its full resolution) */   // (three quarters of the headset's full resolution: a phone-class chip)
      session.addEventListener('end', stop);
      return r.xr.setSession(session).then(function(){
        if (!floorOK){ try { var base = r.xr.getReferenceSpace(); r.xr.setReferenceSpace(base.getOffsetReferenceSpace(new XRRigidTransform({x:0, y:-1.6, z:0}))); } catch (e) { window.__ev && window.__ev('ar', 'floor offset failed: ' + (e && e.message || e)); } }   /* (the standing origin is at the eyes: the floor is put 1.6 m below them) */
        K.FREE.on = true; K.DIR.on = false; K.PEEK.on = false;
        K.camera.near = 0.05; K.camera.far = 30;   // real meters, for the headset
        var sc = K.sun.shadow.camera; if (!A.natOn){ sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.updateProjectionMatrix(); K.sun.shadow.normalBias = 0.11; } K.sun.shadow.autoUpdate = false;   /* (page look: the page's own shadow camera, 22 each way, which its soft-shadow filter is built around) */
        if (K.WX_LEAVES && K.WX_LEAVES.mesh){ A.save.leaves = [K.WX_LEAVES.mesh, K.WX_LEAVES.mesh.layers.mask]; K.WX_LEAVES.mesh.layers.set(31); }   // no falling leaves on the table
        K.sun.castShadow = !!A.natOn;   // no shadow map in the headset (redrawing it cost the headset its smoothness in build 5.4): sun and shadow are worked out once for each point of the fused forest instead, see relight()   // the sun (or moon) throws shadows on the table with the engine's standard soft filter: the page's own soft shadows look up the shadow map 48 times a pixel, far too dear for a headset
        K.scene.traverse(function(o){
          if (o.isMesh && !o.isInstancedMesh && o.material && o.material.isMeshBasicMaterial && o.material.map && o.material.blending === T.AdditiveBlending && !o.userData.arOwn){ var gp = o.geometry; if (!gp.boundingSphere) gp.computeBoundingSphere(); if (gp.boundingSphere.radius > 1.2){ A.save.pools.push([o, o.layers.mask]); o.layers.set(31); } }   // the lanterns' painted light pools on the ground: the baked lamp light takes their place here (on top of it they read as stray white shapes)
          if (o.isLight && o !== K.sun && !o.isHemisphereLight && !o.isAmbientLight){ A.save.lit.push([o, o.visible]); o.visible = false; }   // one sun (or moon) and the sky light the table; the twenty small lights are left out
          if (!A.natOn && o.isMesh && !o.isInstancedMesh && o.material && o.material.userData && o.material.userData.proc && o.geometry){ var gg = o.geometry; if (!gg.boundingSphere) gg.computeBoundingSphere(); if (gg.boundingSphere.radius > 20){ A.save.ground.push([o, o.layers.mask]); o.layers.set(31); } }   // the wide ground (240,000 triangles, a costly coat) is left out: a light sheet of the same shape stands in for it
          if (o.isLight && o !== K.sun && o.castShadow && o.shadow){ A.save.lights.push([o, o.shadow.autoUpdate]); o.shadow.autoUpdate = false; }   // only the sun (or moon) throws shadows on the table
          if (o.isMesh && o.material && o.material.uniforms && o.material.uniforms.tDiffuse){ A.save.mirrors.push([o, o.onBeforeRender]); o.onBeforeRender = function(){}; }   // the water keeps its last reflection: no mirror passes in the headset
          if (o.isInstancedMesh && (o.count > 100 || o.userData.grassTile) && !(K.WX_LEAVES && o === K.WX_LEAVES.mesh)){ A.save.grass.push([o, o.count]); }
          if (o.isMesh && o.material && o.material.isShaderMaterial && !o.userData.arOwn && o.geometry && !o.material.userData.arCut){   // a wide custom-shader surface (the creek's water) ignores the renderer's clip planes: cut it to the square in its own shader
            var gm = o.geometry; if (!gm.boundingSphere) gm.computeBoundingSphere(); var mm = o.material, re = /void\s+main\s*\(\s*\)\s*\{/;
            if (gm.boundingSphere.radius > 20 && re.test(mm.vertexShader) && re.test(mm.fragmentShader)){ A.save.cuts.push([mm, mm.vertexShader, mm.fragmentShader]); mm.userData.arCut = true; mm.uniforms.arB = A.cutU; mm.uniforms.arO = A.cutO;
              mm.vertexShader = 'varying vec3 arW;\n' + mm.vertexShader.replace(re, function(x){ return x + ' arW = (modelMatrix*vec4(position, 1.0)).xyz;'; });
              mm.fragmentShader = 'varying vec3 arW; uniform vec4 arB; uniform vec4 arO;\n' + mm.fragmentShader.replace(re, function(x){ return x + ' if (arW.x < arB.x || arW.x > arB.y || arW.z < arB.z || arW.z > arB.w) discard; if (arO.w > 0.5){ vec2 arD = abs(arW.xz - arO.xy); if (max(max(arD.x, arD.y), (arD.x + arD.y)*0.70711) > arO.z) discard; }'; }); mm.needsUpdate = true; } }
        });
        if (window.__vr) window.__vr.init(A, VER, Q3); A.nb = null; A.nbCur = null; A.natLamps = undefined; A.nbMsg = ''; A.cardSet = false; A.crop = null; A.demoted = new WeakSet(); A.drifts = new WeakMap(); A.lastNow = 0; A.tier = 1; A.fpsN = 0; A.fpsT = 0; A.fps = 0; A.slow = 0; A.bake = null; A.shadowT = -99; A.chainDead = false; A.placed = false; A.grab = null; A.anchor = null; A.day = false; A.tops = walk(); A.test = 0;
        A.t0 = performance.now(); loadPlace(); makeCard();
        A.secs = {}; A.secN = 0; A.secShow = []; A.markT = 0;
        window.__arMark = function(label){ var n = performance.now(); if (label && A.markT) A.secs[label] = (A.secs[label] || 0) + n - A.markT; A.markT = n; };   // the page's sections, timed (see frame() in index.html)
        A.face = null; A.faceT = null; A.come = null; window.__inHeadset = true; visitStart(); if (walk()) talkInit();
        A.on = true; window.__arDraw = draw;
        r.setAnimationLoop(tick);
      });
    }).catch(function(e){ console.warn('[ar] could not start', e); if (A.storyWant){ try { window.__forest.stop(); } catch (x) {} A.storyWant = null; } if (A.session){ try { A.session.end(); } catch (x) {} } A.session = null; if (btn){ btn.disabled = false; var em = String(e && (e.name ? e.name + ': ' : '') + (e && e.message || e)).slice(0, 120); say('Could not open AR<small>' + em + '</small>'); if (btnW) btnW.disabled = false;
        if (window.__sendLog){ window.__ev && window.__ev('ar', 'could not start: ' + em); window.__sendLog(function(h){ var m = /<b[^>]*>([A-Z0-9]{4,8})<\/b>/.exec(h); if (m) say('Could not open AR<small>' + em + '<br>log code ' + m[1] + ' (tap again to retry)</small>'); }); } } });   /* (a failed start sends the log by itself; its code shows on the button) */
  }
  function stop(){
    var K = A.K; if (!K) return; var r = K.renderer, s = A.save;
    A.on = false; window.__arDraw = null; window.__arMark = null; window.__btVR = false;
    visitSend(true); A.visit = null; aurOff(); A.face = null; A.faceT = null; A.come = null; window.__come = null; window.__inHeadset = false; window.__cmd = null; window.__fireCmd = null; talkOff();
    if (A.story){ try { window.__forest.stop(); } catch (e) {} A.story = null; } WALK.x = WALK0.x; WALK.z = WALK0.z; A.roamed = false; A.turnFlick = false; A.recT = 0; try { peekOff(); } catch (e) {} if (A.veil){ if (A.veil.parent) A.veil.parent.remove(A.veil); A.veil.geometry.dispose(); A.veil.material.dispose(); A.veil = null; }
    try { r.setAnimationLoop(null); } catch (e) {}
    unbake();
    if (A.card){ K.scene.remove(A.card.mesh); A.card.tex.dispose(); A.card.mesh.geometry.dispose(); A.card.mesh.material.dispose(); A.card = null; }
    if (A.skirt){ K.scene.remove(A.skirt); A.skirt.geometry.dispose(); A.skirt.material.dispose(); A.skirt = null; }
    if (A.sheet){ K.scene.remove(A.sheet); A.sheet.geometry.dispose(); A.sheet.material.dispose(); A.sheet = null; }
    if (A.labels){ for (var lk in A.labels){ var LL = A.labels[lk]; if (LL.mesh.parent) LL.mesh.parent.remove(LL.mesh); LL.tex.dispose(); LL.mesh.geometry.dispose(); LL.mesh.material.dispose(); } A.labels = null; }
    K.scene.fog = null; A.fog = null; if (A.dome){ if (A.dome.parent) A.dome.parent.remove(A.dome); A.dome.geometry.dispose(); A.dome.material.dispose(); A.dome = null; }
    if (s){
      if (s.chunk) K.THREE.ShaderChunk.tonemapping_pars_fragment = s.chunk;
      K.scene.overrideMaterial = null; A.test = 0; nbOff();
      if (s.shChunk) K.THREE.ShaderChunk.shadowmap_pars_fragment = s.shChunk;
      if (s.fogChunks){ var C2 = K.THREE.ShaderChunk; C2.fog_pars_vertex = s.fogChunks[0]; C2.fog_vertex = s.fogChunks[1]; C2.fog_pars_fragment = s.fogChunks[2]; C2.fog_fragment = s.fogChunks[3]; }
      K.FREE.on = s.free; K.DIR.on = s.dir; K.PEEK.on = s.peek; K.scene.background = s.bg;
      r.outputColorSpace = s.cs; r.toneMapping = s.tm; r.toneMappingExposure = s.ex; r.clippingPlanes = s.clip; r.xr.cameraAutoUpdate = s.auto; r.xr.enabled = false;
      K.camera.near = s.near; K.camera.far = s.far; window.__hour = s.hour;
      var sc = K.sun.shadow.camera; sc.left = s.sun.l; sc.right = s.sun.r; sc.top = s.sun.t; sc.bottom = s.sun.b; sc.updateProjectionMatrix(); K.sun.shadow.normalBias = s.sun.nb; K.sun.shadow.autoUpdate = s.sun.au; K.sun.shadow.needsUpdate = true;
      s.lights.forEach(function(p){ p[0].shadow.autoUpdate = p[1]; }); s.mirrors.forEach(function(p){ p[0].onBeforeRender = p[1]; }); s.grass.forEach(function(p){ if (p[2]){ p[0].instanceMatrix.array.set(p[2]); p[0].instanceMatrix.needsUpdate = true; if (p[3] && p[0].instanceColor){ p[0].instanceColor.array.set(p[3]); p[0].instanceColor.needsUpdate = true; } } p[0].count = p[1]; });
      if (s.leaves) s.leaves[0].layers.mask = s.leaves[1];
      if (s.pools) s.pools.forEach(function(p){ p[0].layers.mask = p[1]; });
      K.sun.castShadow = s.sunCast; if (s.sunRadius != null) K.sun.shadow.radius = s.sunRadius; s.lit.forEach(function(p){ p[0].visible = p[1]; if (p[3] != null) p[0].castShadow = p[3]; }); s.ground.forEach(function(p){ p[0].layers.mask = p[1]; });
      s.cuts.forEach(function(p){ p[0].vertexShader = p[1]; p[0].fragmentShader = p[2]; delete p[0].uniforms.arB; delete p[0].uniforms.arO; delete p[0].userData.arCut; p[0].needsUpdate = true; });
    }
    K.camera.position.set(2.5, 1.9, -0.6); K.camera.quaternion.identity(); K.camera.scale.set(1, 1, 1); K.controls.target.set(0.15, 0.6, -5.2);
    try { K.resize(); } catch (e) {}
    A.session = null; A.save = null; A.anchor = null; A.snap = null; A.err = 0;
    if (btn) btn.disabled = false; if (btnW) btnW.disabled = false; labelButtons();
    if (idle.on){ A.chainDead = false; window.__arDraw = idleDraw; requestAnimationFrame(K.frame); }   // back to the headset's front screen: the world kept current, nothing drawn
    else if (A.chainDead){ A.chainDead = false; requestAnimationFrame(K.frame); }   // the page's own loop stopped while the headset had the picture: start it again
  }
  function tick(time, xrFrame){
    if (!A.on || !xrFrame) return;
    var nT = performance.now(); window.__arSlowTick = nT - (A.slowAt || 0) > 1000; if (window.__arSlowTick) A.slowAt = nT;   // (the page sets its lamps' brightness for the hour once a second while the headset draws)
    A.inXR = true; A.frame = xrFrame; A.rt = A.K.renderer.getRenderTarget(); var tk0 = performance.now(); A.tDraw = 0;
    try { A.K.frame(); } catch (e) { if (!A.err){ A.err = 1; console.error('[ar] frame', e); } } finally { A.inXR = false; A.frame = null; }
    A.secN++; if (A.secN >= 60){ var ks = Object.keys(A.secs).map(function(k){ return [k, A.secs[k]/A.secN]; }).sort(function(a, b){ return b[1] - a[1]; }); A.secShow = ks.slice(0, 3); A.secs = {}; A.secN = 0; }
    var all = performance.now() - tk0; A.msAll = (A.msAll || all)*0.95 + all*0.05; A.msDraw = (A.msDraw || A.tDraw)*0.95 + A.tDraw*0.05;
  }

  /* ------------------------------------------------------------------ where the table is */
  function loadPlace(){ var p = null; try { p = JSON.parse(localStorage.getItem(walk() ? WKEY : KEY) || 'null'); } catch (e) {}
    A.place = {x:0, y:walk() ? 0 : 0.45, z:-0.8, yaw:0, size:(p && p.size) || 1.0}; A.walkR = Math.max(1.2, Math.min(15.24, (p && p.r) ? (p.v >= 4 ? p.r : Math.max(WALK_R0, p.v >= 2 ? p.r : p.r*1.5)) : WALK_R0));   /* (5.21: a size saved before 5.21 is raised to at least 3.75 m once, Cam 12-06: the wider patch did not show on his Quest 3) */   /* (a size saved before 5.19 grows by half once) */ A.stored = p; A.anchorTried = false; }
  function savePlace(){ try { localStorage.setItem(walk() ? WKEY : KEY, JSON.stringify({size:A.place.size, r:A.walkR, v:4, uuid:A.stored && A.stored.uuid || null})); } catch (e) {} }
  function restoreAnchor(){   // the headset remembers the spot between visits (a persistent anchor), where it can
    if (A.anchorTried) return; A.anchorTried = true; var s = A.session, p = A.stored;
    if (!p || !p.uuid || !s.restorePersistentAnchor) return;
    s.restorePersistentAnchor(p.uuid).then(function(a){ if (A.session === s){ A.anchor = a; A.placed = true; } }).catch(function(){ if (A.stored) A.stored.uuid = null; });
  }
  function dropAnchor(){   // called when the map has been let go: pin the new spot
    var s = A.session, f = A.frame, K = A.K; if (!f || !f.createAnchor) return;
    var ref = K.renderer.xr.getReferenceSpace(), P = A.place, want = ++A.anchorWant, h = P.yaw/2;
    var old = A.stored && A.stored.uuid; A.anchor = null;
    var pr; try { pr = f.createAnchor(new XRRigidTransform({x:P.x, y:P.y, z:P.z}, {x:0, y:Math.sin(h), z:0, w:Math.cos(h)}), ref); } catch (e) { return; }
    if (!pr || !pr.then) return;
    pr.then(function(a){ if (A.session !== s || want !== A.anchorWant){ try { a.delete(); } catch (e) {} return; }
      A.anchor = a;
      if (a.requestPersistentHandle) a.requestPersistentHandle().then(function(uuid){ if (old && s.deletePersistentAnchor) s.deletePersistentAnchor(old).catch(function(){}); A.stored = {size:A.place.size, r:A.walkR, v:4, uuid:uuid}; savePlace(); }).catch(function(){});
    }).catch(function(){});
  }
  function yawOf(q){ return Math.atan2(2*(q.w*q.y + q.x*q.z), 1 - 2*(q.y*q.y + q.x*q.x)); }   // heading about the vertical
  function input(dt){
    var K = A.K, f = A.frame, s = A.session, ref = K.renderer.xr.getReferenceSpace(), P = A.place; if (!ref) return;
    // first frame with a head pose: set the map down in front of the viewer, at coffee-table height, until told otherwise
    if (!A.placed){ var vp = f.getViewerPose(ref); if (vp){ var o = vp.transform.orientation, hy = yawOf(o), hp = vp.transform.position;
        if (walk()){ P.x = hp.x; P.z = hp.z; P.y = 0; }   /* (5.19: you start in the middle of the patch, Cam 12-06; it was set out in front of you, its near edge 40 cm away) */   // the camp on the floor just in front of you (its near edge 40 cm away); carry it into a corner with a grip
        else { P.x = hp.x - Math.sin(hy)*0.9; P.z = hp.z - Math.cos(hy)*0.9; P.y = Math.max(0.3, Math.min(0.45, hp.y - 0.5)); }
        P.yaw = hy; A.placed = true; restoreAnchor(); } }
    var hands = [], st = {rx:0, ry:0, lx:0, ly:0};
    for (var i = 0; i < s.inputSources.length; i++){ var src = s.inputSources[i], gp = src.gamepad; if (!gp || !src.gripSpace) continue;
      var pose = f.getPose(src.gripSpace, ref); var b = gp.buttons, ax = gp.axes;
      var h = {id:src.handedness, grip:!!(b[1] && b[1].pressed), pos:pose ? pose.transform.position : null, yaw:pose ? yawOf(pose.transform.orientation) : 0};
      if (ax.length >= 4){ var sx = Math.abs(ax[2]) > 0.2 ? ax[2] : 0, sy = Math.abs(ax[3]) > 0.2 ? ax[3] : 0; if (src.handedness === 'left'){ st.lx += sx; st.ly += sy; } else { st.rx += sx; st.ry += sy; } }
      var k4 = 'a' + src.handedness, k5 = 'b' + src.handedness, p4 = !!(b[4] && b[4].pressed), p5 = !!(b[5] && b[5].pressed);
      var k0 = 't' + src.handedness, p0 = !!(b[0] && b[0].pressed), k3 = 's' + src.handedness, p3 = !!(b[3] && b[3].pressed);
      if (p3 && !A.btn[k3] && walk()) campHop(f, ref); else if (p3 && !A.btn[k3]){ A.test = ((A.test || 0) + 1) % TESTS.length; A.fpsN = 0; A.fpsT = 0; A.fps = 0; A.lastNow = 0; A.gpuMs = 0; } A.btn[k3] = p3;
      if (p5 && !A.btn[k5]){ A.cardOn = !A.cardOn; A.cardSet = false; } if (p0 && !A.btn[k0] && !walk()) toggleTops(); if (p0 && !A.btn[k0] && walk() && !A.story) peekSet(!A.peek); if (p0 && !A.btn[k0] && walk() && A.story){ try { var au = window.__forest.audio; if (au.paused) au.play(); else au.pause(); } catch (e) {} } if (walk()){ if (p4 && !A.btn[k4]) talkDown(); else if (!p4 && A.btn[k4]) talkUp(); } A.btn[k4] = p4; A.btn[k5] = p5; A.btn[k0] = p0;
      hands.push(h); }
    A.handRef = []; for (var hi = 0; hi < s.inputSources.length; hi++){ var hsrc = s.inputSources[hi]; if (!hsrc.gripSpace) continue; var hpz = f.getPose(hsrc.gripSpace, ref); if (hpz) A.handRef.push(hpz.transform.position); }   // (controllers or bare hands: where each one is, for the spirit glow)
    var held = hands.filter(function(h){ return h.grip && h.pos; });
    if (walk() && held.length > 1) held = held.slice(0, 1);   // (life size is not resized by hand)
    var mode = held.length >= 2 ? 2 : held.length;
    if (mode !== (A.grab ? A.grab.mode : 0) || (A.grab && mode === 1 && A.grab.id !== held[0].id)){
      if (mode === 0){ A.grab = null; savePlace(); if (!(walk() && A.roamed)) dropAnchor(); if (A.bake && (P.size > A.bakedSize*1.6 || P.size < A.bakedSize/1.6)) A.snap = null, A.rebake = true; }
      else if (mode === 1){ var c = held[0]; A.grab = {mode:1, id:c.id, p0:{x:c.pos.x, y:c.pos.y, z:c.pos.z}, y0:c.yaw, P0:{x:P.x, y:P.y, z:P.z, yaw:P.yaw, size:P.size}}; A.anchor = null; A.anchorWant++; }
      else { var a = held[0].pos, bb = held[1].pos; A.grab = {mode:2, m0:{x:(a.x + bb.x)/2, y:(a.y + bb.y)/2, z:(a.z + bb.z)/2}, a0:Math.atan2(bb.x - a.x, bb.z - a.z), d0:Math.max(0.05, Math.hypot(bb.x - a.x, bb.z - a.z, bb.y - a.y)), P0:{x:P.x, y:P.y, z:P.z, yaw:P.yaw, size:P.size}}; A.anchor = null; A.anchorWant++; }
    }
    if (walk() && held.length && (st.ry || st.ly)){ var rz = Math.abs(st.ry) > Math.abs(st.ly) ? st.ry : st.ly; A.walkR = Math.max(1.2, Math.min(15.24, A.walkR - rz*dt*1.6)); A.walkResize = performance.now(); A.crop = null; }   // (7.3: the patch is resized with a grip held and either stick pushed up or down; the sticks alone now move you)
    var g = A.grab;
    if (g && g.mode === 1){ var c1 = held[0], d = c1.yaw - g.y0, cs = Math.cos(d), sn = Math.sin(d), ox = g.P0.x - g.p0.x, oz = g.P0.z - g.p0.z;
      P.x = c1.pos.x + ox*cs + oz*sn; P.z = c1.pos.z - ox*sn + oz*cs; P.y = walk() ? 0 : g.P0.y + (c1.pos.y - g.p0.y); P.yaw = g.P0.yaw + d; }   // (at life size it stays on the floor)
    else if (g && g.mode === 2){ var a2 = held[0].pos, b2 = held[1].pos, mx = (a2.x + b2.x)/2, my = (a2.y + b2.y)/2, mz = (a2.z + b2.z)/2;
      var sc = Math.hypot(b2.x - a2.x, b2.z - a2.z, b2.y - a2.y)/g.d0, size = Math.max(0.3, Math.min(8, g.P0.size*sc)); sc = size/g.P0.size;
      var d2 = Math.atan2(b2.x - a2.x, b2.z - a2.z) - g.a0, c2 = Math.cos(d2), s2 = Math.sin(d2), ox2 = (g.P0.x - g.m0.x)*sc, oz2 = (g.P0.z - g.m0.z)*sc;
      P.x = mx + ox2*c2 + oz2*s2; P.z = mz - ox2*s2 + oz2*c2; P.y = my + (g.P0.y - g.m0.y)*sc; P.yaw = g.P0.yaw + d2; P.size = size; }
    else {
      if (A.anchor && A.anchor.anchorSpace){ var ap = null; try { ap = f.getPose(A.anchor.anchorSpace, ref); } catch (e) {} if (ap){ P.x = ap.transform.position.x; P.y = ap.transform.position.y; P.z = ap.transform.position.z; P.yaw = yawOf(ap.transform.orientation); } }
      if (walk()){   // Into the Forest: you walk; the right stick only makes the patch smaller or larger to fit your room
        /* (7.3, Cam 12-18: 'I shouldn't need 2 controllers to do that... There needs to be free roam vr controls in addition to a peek inside-esque mode'.
           Either stick moves you through the forest the way you look (the forest slides the other way), so one controller in either hand is enough; the right stick sideways turns you in steps of 30 degrees.
           The patch of ground follows: when you have gone well off its middle it is laid again around you. A click of either stick hops between the two homes (campHop); the trigger opens Token's tree (peekSet).) */
        if (A.walkResize && performance.now() - A.walkResize > 700){ A.walkResize = 0; savePlace(); A.snap = null; A.rebake = true; }
        var vpw = A.story ? null : f.getViewerPose(ref);
        if (vpw){ var hpw = vpw.transform.position, hyw = yawOf(vpw.transform.orientation), dtr = Math.min(0.05, dt), nowR = performance.now();
          var turn = Math.abs(st.rx) > Math.abs(st.ry) ? st.rx : 0, mvY = Math.max(-1, Math.min(1, st.ly + (turn ? 0 : st.ry))), mvX = Math.abs(st.lx) > 1 ? st.lx/Math.abs(st.lx) : st.lx;
          if (mvX || mvY){ var spw = 1.3*dtr, fwW = -mvY*spw, rtW = mvX*spw; P.x += Math.sin(hyw)*fwW - Math.cos(hyw)*rtW; P.z += Math.cos(hyw)*fwW + Math.sin(hyw)*rtW; A.anchor = null; A.anchorWant++; A.roamed = true; A.roamT = nowR; }
          if (Math.abs(turn) > 0.6){ if (!A.turnFlick){ A.turnFlick = true; var dT = (turn > 0 ? -1 : 1)*Math.PI/6, cT = Math.cos(dT), sT = Math.sin(dT), oxT = P.x - hpw.x, ozT = P.z - hpw.z; P.x = hpw.x + oxT*cT + ozT*sT; P.z = hpw.z - oxT*sT + ozT*cT; P.yaw += dT; A.anchor = null; A.anchorWant++; A.roamed = true; } }
          else if (Math.abs(st.rx) < 0.3) A.turnFlick = false;
          if (A.roamed && nowR - (A.recT || 0) > 5000){ var cw = A.K.camera.position, dCw = Math.hypot(cw.x - WALK.x, cw.z - WALK.z), Rw = A.walkR*A.upmS;   // (where you stand in the forest, as of the last frame drawn)
            if (dCw > 0.8*Rw || (dCw > 0.4*Rw && nowR - (A.roamT || 0) > 600)){ WALK.x = Math.max(-40, Math.min(46, cw.x)); WALK.z = Math.max(-46, Math.min(46, cw.z)); P.x = hpw.x; P.z = hpw.z; A.recT = nowR; A.crop = null; A.snap = null; A.rebake = true; } }
        }
      }
      else if (st.rx || st.ry || st.lx || st.ly){
        var vp3 = f.getViewerPose(ref), hp3 = vp3 ? vp3.transform.position : {x:P.x, z:P.z}, hy3 = vp3 ? yawOf(vp3.transform.orientation) : 0;
        if (st.lx || st.ly){   // left stick: you move over the forest the way you are looking (the forest slides the other way), faster when it is large
          var sp = Math.max(0.15, 0.3*P.size)*dt, fw = -st.ly*sp, rt = st.lx*sp;
          P.x += Math.sin(hy3)*fw - Math.cos(hy3)*rt; P.z += Math.cos(hy3)*fw + Math.sin(hy3)*rt; }
        if (st.rx){ var d3 = -st.rx*dt*1.1, c3 = Math.cos(d3), s3 = Math.sin(d3), ox3 = P.x - hp3.x, oz3 = P.z - hp3.z;   // right stick, sideways: you turn where you stand
          P.x = hp3.x + ox3*c3 + oz3*s3; P.z = hp3.z - ox3*s3 + oz3*c3; P.yaw += d3; }
        if (st.ry) P.y = Math.max(-1.5, Math.min(2.2, P.y - st.ry*dt*0.4));   // right stick, up and down: the forest rises or sinks
        A.anchor = null; A.anchorWant++; A.nudge = performance.now(); }
      else if (A.nudge && performance.now() - A.nudge > 600){ A.nudge = 0; savePlace(); dropAnchor(); }
    }
  }
  function campHop(f, ref){ if (A.story) return;   // (7.3) a click of either stick: from Gage's camp to Token's home, or back; you arrive standing in the middle of it
    var tk = {x:2.2, z:-1.2}, tw = Math.hypot(WALK.x - tk.x, WALK.z - tk.z) > Math.hypot(WALK.x - WALK0.x, WALK.z - WALK0.z) ? tk : WALK0, P = A.place, vp = f.getViewerPose(ref);
    WALK.x = tw.x; WALK.z = tw.z; if (vp){ P.x = vp.transform.position.x; P.z = vp.transform.position.z; P.y = 0; }
    A.anchor = null; A.anchorWant++; A.roamed = true; A.recT = performance.now(); A.crop = null; A.snap = null; A.rebake = true; A.face = null; A.faceT = null; A.cardSet = false; }
  /* (7.3) Peek inside: Token's home tree, and his room in it, are sliced level at 1.25 m above his floor (about your waist at this scale), so you look down into the room over the cut trunk.
     Only that tree is cut: a cutting plane of its own on the materials of the trunk and the room, never the renderer's planes (those would also take the card, the captions and every other tree). */
  function peekSet(on){ var K = A.K, T = K.THREE, r = K.renderer; A.peek = !!on;
    if (!A.peekPl){ if (!on) return; A.peekPl = new T.Plane(new T.Vector3(0, -1, 0), 1e4); A.peekMats = []; A.peekLocal = r.localClippingEnabled; r.localClippingEnabled = true;
      var live = new Set(); for (var id in K.CH){ var gch = K.CH[id].group; if (gch) gch.traverse(function(o){ live.add(o); }); }
      var at = null, wp = new T.Vector3(), sph = new T.Sphere(), seen = new Set(); K.scene.updateMatrixWorld(true);
      K.scene.traverse(function(o){ if (!at && o.name === 'Burrow'){ o.getWorldPosition(wp); at = {x:wp.x, y:wp.y, z:wp.z}; } });
      if (!at) at = {x:0, y:K.G(0, -5.6), z:-5.6};
      A.peekY = at.y + 1.25;
      K.scene.traverse(function(o){ if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.userData.arOwn || live.has(o)) return; var g = o.geometry; if (!g || !g.attributes.position) return;
        var inB = o.name === 'HomeTrunk'; for (var q = o; q && !inB; q = q.parent) if (q.name === 'Burrow') inB = true;
        if (!inB){ if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);   // other things in the room that reach above the cut (what hangs on his wall)
          if (sph.radius > 1.5 || Math.hypot(sph.center.x - at.x, sph.center.z - at.z) > 2.0 || sph.center.y + sph.radius < A.peekY || sph.center.y > at.y + 2.6) return; }
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(function(m){ if (!m || m.isShaderMaterial || seen.has(m)) return; seen.add(m); A.peekMats.push([m, m.clippingPlanes]); m.clippingPlanes = [A.peekPl]; m.needsUpdate = true; }); }); }
    A.peekPl.constant = on ? A.peekY : 1e4; }
  function peekOff(){ if (A.peekPl){ A.peekMats.forEach(function(p){ p[0].clippingPlanes = p[1]; p[0].needsUpdate = true; }); try { A.K.renderer.localClippingEnabled = A.peekLocal; } catch (e) {} } A.peekPl = null; A.peekMats = null; A.peek = false; }
  function toggleTops(){ A.tops = !A.tops; sides(); }
  function sides(){ var T = A.K.THREE; if (A.bake) A.bake.meshes.forEach(function(m){ var want = A.tops ? m.userData.side : T.DoubleSide; if (m.material.side !== want){ m.material.side = want; m.material.needsUpdate = true; } }); }   // cut trunks are seen from inside too

  /* ------------------------------------------------------------------ the still forest, fused ("bake") */
  function effVisible(o, scene){ for (var q = o; q; q = q.parent){ if (!q.visible) return false; if (q === scene) return true; } return false; }   // also false once it has left the scene
  function snapshot(){
    var K = A.K, m = new Map(); K.scene.updateMatrixWorld(true);
    K.scene.traverse(function(o){ if (o.isMesh && !o.isInstancedMesh && !o.userData.arOwn) m.set(o, Float64Array.from(o.matrixWorld.elements)); });
    A.snap = m; A.snapAt = performance.now();
  }
  function same(a, e){ for (var i = 0; i < 16; i++) if (Math.abs(a[i] - e[i]) > 1e-6*(1 + Math.abs(e[i]))) return false; return true; }
  function unbake(){
    var B = A.bake, K = A.K; if (!B) return;
    B.hidden.forEach(function(mask, o){ o.layers.mask = mask; });
    B.meshes.forEach(function(m){ K.scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
    A.bake = null;
  }
  function bake(){
    var K = A.K, T = K.THREE, B0 = bounds(), tier = TIERS[A.tier], S = scaleS(B0), rMin = walk() ? 0.004 : tier.rMin*S, t0 = performance.now();
    if (window.__btAll) window.__btAll(false);   /* (6.2: the page's joined objects are parted before the patch is worked out again, so each object's own layer is the one remembered; they join again a few seconds later) */
    unbake(); K.scene.updateMatrixWorld(true);
    var live = new Set(); for (var id in K.CH){ var gch = K.CH[id].group; if (gch) gch.traverse(function(o){ live.add(o); }); }
    var hidden = new Map(), src = [], sph = new T.Sphere(), box = new T.Box3(), nV = [0, 0], nI = [0, 0], skipped = 0;
    K.scene.traverse(function(o){
      if (!o.isMesh || o.userData.arOwn) return;
      if (!effVisible(o, K.scene)) return;
      var g = o.geometry; if (!g || !g.attributes.position) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      var c = sph.center, r = sph.radius, isLive = live.has(o);
      // off the table, hidden by the cave's veil, or too small to see at this size: not drawn at all
      var off = !isLive && r < 20 && (c.x + r < B0.x0 || c.x - r > B0.x1 || c.z + r < B0.z0 || c.z - r > B0.z1);
      var veiled = !isLive && B0.cave && r < 20 && Math.hypot(c.x - K.CAVE.x, c.z - K.CAVE.z) < 9.5;
      var tiny = !A.natOn && !isLive && !o.isInstancedMesh && r < rMin;
      if (!off && !isLive && !o.isInstancedMesh && r >= 20){ if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(o.matrixWorld); off = box.max.x < B0.x0 || box.min.x > B0.x1 || box.max.z < B0.z0 || box.min.z > B0.z1; }   // (a wide thing wholly off the square: the sea, the cliff)
      if (off || veiled || tiny){ hidden.set(o, o.layers.mask); skipped++; return; }
      if (A.natOn) return;   /* (page look: everything on the patch is drawn as the page draws it) */
      if (o.isInstancedMesh || o.isSkinnedMesh || isLive || A.demoted.has(o) || r >= 60) return;   // (the tall trunks, some 23 across, are fused too: left out, they kept the page's bark texture)
      var m = o.material; if (!m || Array.isArray(m)) return;
      if (!(m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial)) return;
      if (m.map || m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.side === T.BackSide) return;
      if (m.userData && m.userData.proc) return;   // (the forest floor's pebbles, twigs and leaves are drawn by its own shader, with no texture image: fused, it was flat brown, and it flickered back every time the forest was fused again. Cam wants the textured floor, so it stays live)
      if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b)*m.emissiveIntensity > 0.02) return;
      if (!g.attributes.normal || (g.morphAttributes && Object.keys(g.morphAttributes).length)) return;
      if (o.layers.mask & ~3) return;   // (hair, flames and see-through cloth have layers of their own)
      var was = A.snap && A.snap.get(o); if (!was || !same(was, o.matrixWorld.elements)) return;   // it moved while we watched: stays live
      var k = m.side === T.DoubleSide ? 1 : 0; nV[k] += g.attributes.position.count; nI[k] += g.index ? g.index.count : g.attributes.position.count;
      src.push(o);
    });
    var BARK = new T.Color(0x8a7560);
    var SA = surfArrays(), bk = [0, 1].map(function(k){ return nV[k] ? {pos:new Float32Array(nV[k]*3), nor:new Int16Array(nV[k]*3), col:new Uint16Array(nV[k]*3), idx:new Uint32Array(nI[k]), surf:SA ? new Float32Array(nV[k]*2).fill(-1) : null, v:0, i:0} : null; });
    var nm = new T.Matrix3(), v = new T.Vector3(), n = new T.Vector3(), mats = new Map();
    src.forEach(function(o){
      var g = o.geometry, m = o.material, k = m.side === T.DoubleSide ? 1 : 0, b = bk[k], P = g.attributes.position, N = g.attributes.normal, C = m.vertexColors ? g.attributes.color : null, e = o.matrixWorld;
      nm.getNormalMatrix(e); var flip = e.determinant() < 0, cr = m.color.r, cg = m.color.g, cb = m.color.b, base = b.v, cnt = P.count, sf = b.surf ? surfOf(m) : null;
      if (sf){ for (var si = 0; si < cnt; si++){ b.surf[(base + si)*2] = sf[0]; b.surf[(base + si)*2 + 1] = sf[1]; } }
      if (m.userData && m.userData.proc){ cr *= PATH[0]; cg *= PATH[1]; cb *= PATH[2]; }
      else if ((o.name === 'Trunk' && o.parent && o.parent.name === 'Burrow') || o.name === 'HomeTrunk' || o.name === 'HomeRoot'){ cr = BARK.r; cg = BARK.g; cb = BARK.b; if (sf) for (var sj = 0; sj < cnt; sj++) b.surf[(base + sj)*2 + 1] = -sf[1]; }   // (with surfaces: the bark's detail only, on the tuned color, flagged by a negative scale)   // (the outside of Token's tree: on the page its bark texture darkens a pale base color to match the other trunks)   // (paths and pads: their true color is made in the page's ground shader, their base color is near white)
      for (var i = 0; i < cnt; i++){
        v.fromBufferAttribute(P, i).applyMatrix4(e); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); var j = (base + i)*3;
        b.pos[j] = v.x; b.pos[j + 1] = v.y; b.pos[j + 2] = v.z; b.nor[j] = n.x*32767; b.nor[j + 1] = n.y*32767; b.nor[j + 2] = n.z*32767;
        var r1 = cr, g1 = cg, b1 = cb; if (C){ r1 *= C.getX(i); g1 *= C.getY(i); b1 *= C.getZ(i); }
        b.col[j] = Math.min(1, r1)*65535; b.col[j + 1] = Math.min(1, g1)*65535; b.col[j + 2] = Math.min(1, b1)*65535; }
      var I = g.index, ic = I ? I.count : cnt, dr = g.drawRange, i0 = Math.max(0, dr.start || 0), i1 = Math.min(ic, dr.count === Infinity ? ic : i0 + dr.count);
      for (var q = i0; q + 2 < i1; q += 3){ var a = I ? I.getX(q) : q, bq = I ? I.getX(q + 1) : q + 1, c2 = I ? I.getX(q + 2) : q + 2;
        b.idx[b.i++] = base + a; b.idx[b.i++] = base + (flip ? c2 : bq); b.idx[b.i++] = base + (flip ? bq : c2); }
      b.v += cnt; hidden.set(o, o.layers.mask); mats.set(o, Float64Array.from(e.elements));
    });
    var tAO = performance.now(); heightMap(B0, bk);
    var meshes = [], tris = 0;
    bk.forEach(function(b, k){ if (!b || !b.i) return;
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(b.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(b.nor, 3, true)); g.setAttribute('color', new T.BufferAttribute(b.col, 3, true)); if (b.surf) g.setAttribute('surf', new T.BufferAttribute(b.surf, 2));
      g.setIndex(new T.BufferAttribute(b.i === b.idx.length ? b.idx : b.idx.subarray(0, b.i), 1)); g.setAttribute('skyVis', new T.BufferAttribute(skyVisFor(b.pos), 1)); addLit(g);
      var mt = new T.MeshLambertMaterial({vertexColors:true, side:k ? T.DoubleSide : T.FrontSide}); try { K.patchRim(mt, K.WORLD_MUL); } catch (e) {} skyVisMat(mt); if (b.surf) surfMat(mt);
      var me = new T.Mesh(g, mt); me.frustumCulled = false; me.castShadow = me.receiveShadow = true; me.userData.arOwn = true; me.userData.side = mt.side; me.name = 'ARBake' + k; K.scene.add(me); meshes.push(me); tris += b.i/3; });
    hidden.forEach(function(mask, o){ o.layers.set(31); });   // out of every camera's sight, without touching .visible (the page switches that itself)
    A.save.grass.forEach(function(p){ var o = p[0], im = o.instanceMatrix, ic = o.instanceColor, a = im.array;
      if (!p[2]){ p[2] = a.slice(); p[3] = ic ? ic.array.slice() : null; } else { a.set(p[2]); if (ic && p[3]) ic.array.set(p[3]); }   // (the full set is kept and put back on leaving)
      var e = o.matrixWorld.elements, keep = 0, ci = ic ? ic.itemSize : 0, pad = 1.5;
      for (var i = 0; i < p[1]; i++){ var j = i*16, lx = a[j + 12], ly = a[j + 13], lz = a[j + 14], wx = e[0]*lx + e[4]*ly + e[8]*lz + e[12], wz = e[2]*lx + e[6]*ly + e[10]*lz + e[14];
        if (wx < B0.x0 - pad || wx > B0.x1 + pad || wz < B0.z0 - pad || wz > B0.z1 + pad) continue;
        if (keep !== i){ a.copyWithin(keep*16, j, j + 16); if (ic) ic.array.copyWithin(keep*ci, i*ci, i*ci + ci); } keep++; }
      im.needsUpdate = true; if (ic) ic.needsUpdate = true; o.count = Math.max(0, Math.round(keep*tier.grass)); });   // plants in clumps (instanced): only those standing on the square
    A.bake = {meshes:meshes, hidden:hidden, mats:mats, n:src.length, tris:Math.round(tris), skipped:skipped, ms:Math.round(performance.now() - t0), aoMs:Math.round(performance.now() - tAO)};
    A.relit = null; A.relitAt = 0;
    A.bakedSize = A.place.size; A.lastBake = performance.now(); A.rebake = false; A.shadowT = -99; A.fpsN = 0; A.fpsT = 0; A.lastNow = 0;
    sides(); buildSkirt(B0); if (!A.natOn) buildSheet(B0); A.relit = null; A.relitAt = 0;
    if (A.natOn){ var cand = [], lv = new T.Vector3(); A.save.lit.forEach(function(p){ var L = p[0]; p[2] = false; if (!(L.isPointLight || L.isSpotLight) || !p[1]) return; L.getWorldPosition(lv); var dd = Math.hypot(lv.x - B0.cx, lv.z - B0.cz); if (dd < B0.R + 2) cand.push([dd, p]); });
      cand.sort(function(a, b){ return a[0] - b[0]; }).slice(0, 3).forEach(function(c){ var p = c[1]; p[2] = true; if (p[3] == null) p[3] = p[0].castShadow; p[0].castShadow = false; }); }   /* (page look: the three lamps or fires nearest the middle of the patch light it, without shadow maps of their own) */
  }
  /* sun and lamp light, worked out per point of the fused forest and the ground (no shadow map, no extra lights in the headset):
     sun visibility is found by walking toward the sun over the height map; each lamp or fire on the square adds its light by distance and facing.
     It is worked out again every 20 s, spread over a few frames, so the sun's slow travel and the lamps coming on at dusk are followed. */
  function addLit(g){ var c = g.attributes.position.count; g.setAttribute('sunVis', new A.K.THREE.BufferAttribute(new Float32Array(c).fill(1), 1)); g.setAttribute('lampIrr', new A.K.THREE.BufferAttribute(new Float32Array(c*3), 3)); }
  function lampList(B0){
    var K = A.K, T = K.THREE, v = new T.Vector3(), d = new T.Vector3(), out = [];
    A.save.lit.forEach(function(p){ var L = p[0]; if (!(L.isPointLight || L.isSpotLight) || !(L.intensity > 0)) return; L.getWorldPosition(v); var R = L.distance || 12;
      if (v.x < B0.x0 - R || v.x > B0.x1 + R || v.z < B0.z0 - R || v.z > B0.z1 + R) return;
      var o = {x:v.x, y:v.y, z:v.z, r:L.color.r*L.intensity, g:L.color.g*L.intensity, b:L.color.b*L.intensity, dist:L.distance || 0, decay:L.decay == null ? 2 : L.decay, spot:null};
      if (L.isSpotLight){ L.target.getWorldPosition(d); d.sub(v).normalize(); o.spot = {x:d.x, y:d.y, z:d.z, c0:Math.cos(L.angle), c1:Math.cos(L.angle*(1 - (L.penumbra || 0)))}; }
      out.push(o); });
    return out;
  }
  var SUN_D = [0.2, 0.4, 0.65, 0.95, 1.3, 1.75, 2.3, 3, 3.9, 5, 6.5, 8.5, 11, 15, 20];
  function hAt(M, x, z){ var fx = (x - M.x0)/M.cs - 0.5, fz = (z - M.z0)/M.cs - 0.5, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    if (i < 0 || j < 0 || i >= M.N - 1 || j >= M.N - 1) return -1e9; var k = j*M.N + i, H = M.H;
    return (H[k]*(1 - tx) + H[k + 1]*tx)*(1 - tz) + (H[k + M.N]*(1 - tx) + H[k + M.N + 1]*tx)*tz; }   // (smooth between cells, so shadow edges are not stair-stepped)
  function sunAt(x, y, z, sd){
    var M = A.hm; if (!M || sd.y <= 0.02) return 0; var hz = Math.hypot(sd.x, sd.z); if (hz < 1e-4) return 1; var ux = sd.x/hz, uz = sd.z/hz, rise = sd.y/hz, occ = 0;
    for (var i = 0; i < SUN_D.length; i++){ var r = SUN_D[i], h = hAt(M, x + ux*r, z + uz*r); if (h < -1e8) break;
      var over = h - (y + 0.12 + rise*r); if (over > 0){ occ = Math.max(occ, Math.min(1, over/(0.5 + 0.06*r))); if (occ >= 1) break; } }   // (the edge softens with distance from what casts it, as a real shadow's does)
    return 1 - occ;
  }
  function relightGeo(g, from, to, sd, lamps){
    var P = g.attributes.position.array, N = g.attributes.normal ? g.attributes.normal : null, sv = g.attributes.sunVis.array, li = g.attributes.lampIrr.array, nx, ny, nz;
    for (var i = from; i < to; i++){ var x = P[i*3], y = P[i*3 + 1], z = P[i*3 + 2];
      sv[i] = sunAt(x, y, z, sd);
      if (N){ nx = N.getX(i); ny = N.getY(i); nz = N.getZ(i); } else { nx = 0; ny = 1; nz = 0; }
      var r = 0, gg = 0, b = 0;
      for (var k = 0; k < lamps.length; k++){ var L = lamps[k], dx = L.x - x, dy = L.y - y, dz = L.z - z, dd = Math.sqrt(dx*dx + dy*dy + dz*dz) || 1e-3;
        if (L.dist && dd > L.dist) continue;
        var nl = (nx*dx + ny*dy + nz*dz)/dd; if (nl <= 0) continue;
        var att = 1/Math.max(Math.pow(dd, L.decay), 0.01); if (L.dist){ var q = Math.max(0, 1 - Math.pow(dd/L.dist, 4)); att *= q*q; }
        if (L.spot){ var sc = -(dx*L.spot.x + dy*L.spot.y + dz*L.spot.z)/dd; if (sc <= L.spot.c0) continue; att *= Math.min(1, (sc - L.spot.c0)/Math.max(1e-4, L.spot.c1 - L.spot.c0)); }
        var f = nl*att; r += L.r*f; gg += L.g*f; b += L.b*f; }
      li[i*3] = r; li[i*3 + 1] = gg; li[i*3 + 2] = b; }
  }
  function relightStep(now){   // a share of the forest's points each frame; when all are done the new light is shown at once
    var K = A.K; if (!A.bake || !A.hm) return;
    var geos = A.bake.meshes.map(function(m){ return m.geometry; }); if (A.sheet) geos.push(A.sheet.geometry);
    if (!A.relit){ if (now - (A.relitAt || 0) < (A.relitAt ? 20000 : 0)) return; A.relit = {gi:0, i:0, sd:K.sunDir.clone(), lamps:lampList(bounds()), t0:now}; }
    var J = A.relit, budget = 12000;
    while (budget > 0 && J.gi < geos.length){ var g = geos[J.gi], n = g.attributes.position.count, to = Math.min(n, J.i + budget); relightGeo(g, J.i, to, J.sd, J.lamps); budget -= to - J.i; J.i = to; if (J.i >= n){ J.gi++; J.i = 0; } }
    if (J.gi >= geos.length){ geos.forEach(function(g){ g.attributes.sunVis.needsUpdate = true; g.attributes.lampIrr.needsUpdate = true; }); A.relitAt = now; A.lampN = J.lamps.length; A.relit = null; }
  }
  function concatF(a, b){ var c = new Float32Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }
  function drift(){   // has anything we fused since moved, appeared or gone? then it becomes live and the rest is fused again
    var B = A.bake, K = A.K, bad = 0; if (!B) return;
    B.mats.forEach(function(e, o){ if (!effVisible(o, K.scene) || !same(e, o.matrixWorld.elements)){ var n = (A.drifts.get(o) || 0) + 1; A.drifts.set(o, n); if (n >= 3) A.demoted.add(o); bad++; if (A.dbg) A.dbg.push([o.name, o.parent && o.parent.name, o.layers.mask, effVisible(o, K.scene), o.userData.srcName || '', (function(){ var d = 0; for (var i = 0; i < 16; i++) d = Math.max(d, Math.abs(e[i] - o.matrixWorld.elements[i])); return +d.toFixed(4); })(), o.geometry.boundingSphere ? +o.geometry.boundingSphere.radius.toFixed(2) : 0, +o.matrixWorld.elements[12].toFixed(1), +o.matrixWorld.elements[14].toFixed(1)]); } });
    if (bad){ A.rebake = true; }
  }
  /* ambient occlusion as real sky visibility: a height map of everything fused (and the ground) is made over the square, and for each point the horizon is
     found in eight directions; the part of the sky it can still see darkens only the sky's light (the indirect light), never the sun's */
  function heightMap(B0, bk){   // the top of everything fused, cell by cell, filled from whole triangles (not only their corners), over the ground
    var K = A.K, N = 256, cs = (B0.x1 - B0.x0)/N, H = new Float32Array(N*N), i, j;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) H[j*N + i] = K.G(B0.x0 + (i + 0.5)*cs, B0.z0 + (j + 0.5)*cs);
    bk.forEach(function(b){ if (!b) return; var P = b.pos, I = b.idx, n = b.i;
      for (var t = 0; t < n; t += 3){ var a = I[t]*3, c = I[t + 1]*3, d = I[t + 2]*3;
        var ax = (P[a] - B0.x0)/cs - 0.5, az = (P[a + 2] - B0.z0)/cs - 0.5, cx = (P[c] - B0.x0)/cs - 0.5, cz = (P[c + 2] - B0.z0)/cs - 0.5, dx = (P[d] - B0.x0)/cs - 0.5, dz = (P[d + 2] - B0.z0)/cs - 0.5;
        var i0 = Math.max(0, Math.ceil(Math.min(ax, cx, dx))), i1 = Math.min(N - 1, Math.floor(Math.max(ax, cx, dx))), j0 = Math.max(0, Math.ceil(Math.min(az, cz, dz))), j1 = Math.min(N - 1, Math.floor(Math.max(az, cz, dz)));
        var hm = Math.max(P[a + 1], P[c + 1], P[d + 1]);
        if (i1 < i0 || j1 < j0){ var ri = Math.round((ax + cx + dx)/3), rj = Math.round((az + cz + dz)/3); if (ri >= 0 && rj >= 0 && ri < N && rj < N && hm > H[rj*N + ri]) H[rj*N + ri] = hm; continue; }   // (smaller than a cell: its highest corner)
        var den = (cz - dz)*(ax - dx) + (dx - cx)*(az - dz); if (Math.abs(den) < 1e-9) continue;
        for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++){
          var w1 = ((cz - dz)*(ii - dx) + (dx - cx)*(jj - dz))/den, w2 = ((dz - az)*(ii - dx) + (ax - dx)*(jj - dz))/den, w3 = 1 - w1 - w2;
          if (w1 < -0.02 || w2 < -0.02 || w3 < -0.02) continue;
          var hh = w1*P[a + 1] + w2*P[c + 1] + w3*P[d + 1], k = jj*N + ii; if (hh > H[k]) H[k] = hh; } } });
    A.hm = {H:H, N:N, cs:cs, x0:B0.x0, z0:B0.z0};
  }
  var SKY_D = [0.35, 0.7, 1.2, 1.9, 2.8, 4, 5.6, 7.5], SKY_A = [];
  for (var sa = 0; sa < 8; sa++) SKY_A.push([Math.cos(sa*Math.PI/4 + 0.2), Math.sin(sa*Math.PI/4 + 0.2)]);
  function skyAt(x, y, z){
    var M = A.hm; if (!M) return 1; var sum = 0;
    for (var d = 0; d < 8; d++){ var dx = SKY_A[d][0], dz = SKY_A[d][1], best = 0;
      for (var s2 = 0; s2 < SKY_D.length; s2++){ var r = SKY_D[s2], ci = Math.floor((x + dx*r - M.x0)/M.cs), cj = Math.floor((z + dz*r - M.z0)/M.cs); if (ci < 0 || cj < 0 || ci >= M.N || cj >= M.N) break;
        var t = (M.H[cj*M.N + ci] - y - 0.05)/r; if (t > best) best = t; }
      var s3 = best*best/(1 + best*best); sum += 1 - s3; }   // the cosine-weighted sky behind a horizon at that elevation
    var ci0 = Math.floor((x - M.x0)/M.cs), cj0 = Math.floor((z - M.z0)/M.cs), over = (ci0 >= 0 && cj0 >= 0 && ci0 < M.N && cj0 < M.N) ? M.H[cj0*M.N + ci0] - y : 0;
    var v = sum/8; if (over > 0.4) v *= 0.55;   // something overhead (a canopy, a roof): most of the sky is behind it
    return Math.max(0.3, Math.min(1, v));   // (leaves and gaps always let some sky through)
  }
  function skyVisFor(pos, n){ var c = pos.length/3, out = new Float32Array(c); for (var i = 0; i < c; i++) out[i] = skyAt(pos[i*3], pos[i*3 + 1], pos[i*3 + 2]); return out; }
  /* ---- Quest 3 surfaces: hybrid procedural PBR (Cam approved the direction, 2026-12-06).
     The page's own procedural maps (bark, soil, rock, and with #arsurf=all also wood, cloth, moss, metal) are read back once into two 512 px texture arrays with
     mipmaps (color + roughness, and normals). Each fused vertex carries which layer it wears and at what scale, so the whole forest is still two draw calls; the
     shader samples them triplanar in world space, bends the normal for the sun, and adds two octaves of live noise for broad variation. The baked sky, sun and
     lamp light stay on top. Quest 3 only (or #arpbr to test elsewhere, #arpbr=0 to switch off): the Quest 2 keeps its plain fused colors. */
  var SURF_ON = (/Quest 3|Quest Pro/.test(navigator.userAgent) || /[#&]arpbr(?!=0)/.test(location.hash)) && !/[#&]arpbr=0/.test(location.hash);
  var Q3 = /Quest 3|Quest Pro/.test(navigator.userAgent), SURF_SETS = (/[#&]arsurf=all/.test(location.hash) || (Q3 && !/[#&]arsurf=basic/.test(location.hash))) ? ['bark', 'soil', 'rock', 'wood', 'cloth', 'moss', 'metal'] : ['bark', 'soil', 'rock'];   /* (5.19: the Quest 3 held 90 fps with three, so it gets all seven; #arsurf=basic goes back to three) */
  function surfArrays(){ if (A.surf !== undefined) return A.surf; A.surf = null; var K = A.K, T = K.THREE; if (!SURF_ON || !K.PBRTEX || !K.renderer.capabilities.isWebGL2) return null;
    var N = Q3 ? 1024 : 512, L = SURF_SETS.length, alb = new Uint8Array(N*N*4*L), nrm = new Uint8Array(N*N*4*L), cv = document.createElement('canvas'); cv.width = cv.height = N; var g = cv.getContext('2d', {willReadFrequently:true}), t0 = performance.now();
    try { SURF_SETS.forEach(function(set, li){ var tx = K.PBRTEX.get(set), o = li*N*N*4, rd = function(t){ g.clearRect(0, 0, N, N); g.drawImage(t.image, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };
        var a = rd(tx.map), r = rd(tx.rgh), n = rd(tx.nrm); for (var i = 0; i < N*N; i++){ var j = i*4; alb[o + j] = a[j]; alb[o + j + 1] = a[j + 1]; alb[o + j + 2] = a[j + 2]; alb[o + j + 3] = r[j]; nrm[o + j] = n[j]; nrm[o + j + 1] = n[j + 1]; nrm[o + j + 2] = n[j + 2]; nrm[o + j + 3] = 255; } }); }
    catch (e){ console.warn('surfaces', e); return null; }
    var mk = function(d, srgb){ var t = new T.DataArrayTexture(d, N, N, L); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; };
    var idx = {}; SURF_SETS.forEach(function(s2, i){ idx[s2] = i; });
    A.surf = {alb:mk(alb, true), nrm:mk(nrm, false), idx:idx, ms:Math.round(performance.now() - t0)}; return A.surf; }
  function surfOf(m){ var S = A.surf; if (!S || !m || !m.userData) return null; var set = m.userData.triSet || m.userData.tri; if (!set || S.idx[set] == null) return null;
    return [S.idx[set], (m.userData.triScale || (A.K.TRI_SCALE && A.K.TRI_SCALE[set]) || 1)]; }
  function surfMat(mt){ var S = A.surf; if (!S) return; var prev = mt.onBeforeCompile, key = mt.customProgramCacheKey;
    mt.onBeforeCompile = function(sh, rr){ if (prev) prev.call(this, sh, rr); sh.uniforms.tSA = {value:S.alb}; sh.uniforms.tSN = {value:S.nrm};
      sh.vertexShader = 'attribute vec2 surf; varying vec2 vSurf; varying vec3 vSP; varying vec3 vSN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSurf = surf; vSP = (modelMatrix*vec4(transformed, 1.0)).xyz; vSN = normalize(mat3(modelMatrix)*objectNormal);');
      sh.fragmentShader = 'precision mediump sampler2DArray;\nuniform sampler2DArray tSA, tSN; varying vec2 vSurf; varying vec3 vSP; varying vec3 vSN; float sRough = 1.0;\n' +
        'float sH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7)))*43758.5453); }\n' +
        'float sN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f); return mix(mix(mix(sH(i), sH(i + vec3(1,0,0)), f.x), mix(sH(i + vec3(0,1,0)), sH(i + vec3(1,1,0)), f.x), f.y), mix(mix(sH(i + vec3(0,0,1)), sH(i + vec3(1,0,1)), f.x), mix(sH(i + vec3(0,1,1)), sH(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
        'vec3 sW(){ vec3 w = pow(abs(normalize(vSN)), vec3(4.0)); return w/(w.x + w.y + w.z); }\n' +
        sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n if (vSurf.x > -0.5){ vec3 w = sW(), p = vSP/abs(vSurf.y); float l = vSurf.x;\n' +
          '  vec4 a4 = texture(tSA, vec3(p.zy, l))*w.x + texture(tSA, vec3(p.xz, l))*w.y + texture(tSA, vec3(p.xy, l))*w.z; vec3 a = a4.rgb; sRough = a4.a;\n' +
          '  a = vSurf.y < 0.0 ? a/max(textureLod(tSA, vec3(0.5, 0.5, l), 10.0).rgb, vec3(0.05)) : a*1.16;\n' +
          '  float bn = sN(vSP*0.31)*0.6 + sN(vSP*0.83)*0.4; diffuseColor.rgb *= a*(0.9 + 0.2*bn); }')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n#if NUM_DIR_LIGHTS > 0\n if (vSurf.x > -0.5){ vec3 Ls = directionalLights[0].direction, Hh = normalize(Ls + normalize(vViewPosition)); float gl = exp2(9.0*(1.0 - sRough) + 1.0);\n' +
          '  float sp = pow(max(dot(normal, Hh), 0.0), gl)*(gl + 2.0)/8.0*0.04*max(dot(normal, Ls), 0.0)*(1.0 - 0.6*sRough); reflectedLight.directDiffuse += directionalLights[0].color*sp; }\n#endif')   /* (a sun sheen from each surface's own roughness, added before the baked sun shadow is applied, so it is shaded like the rest of the sunlight) */
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (vSurf.x > -0.5){ vec3 w = sW(), p = vSP/abs(vSurf.y), N0 = normalize(vSN)*faceDirection; float l = vSurf.x;\n' +
          '  vec3 tx = texture(tSN, vec3(p.zy, l)).xyz*2.0 - 1.0, ty = texture(tSN, vec3(p.xz, l)).xyz*2.0 - 1.0, tz = texture(tSN, vec3(p.xy, l)).xyz*2.0 - 1.0;\n' +
          '  vec3 nx = vec3(tx.xy + N0.zy, abs(tx.z)*N0.x), ny = vec3(ty.xy + N0.xz, abs(ty.z)*N0.y), nz = vec3(tz.xy + N0.xy, abs(tz.z)*N0.z);\n' +
          '  vec3 Nw = normalize(nx.zyx*w.x + ny.xzy*w.y + nz.xyz*w.z); normal = normalize((viewMatrix*vec4(Nw, 0.0)).xyz); }'); };   // (whiteout blend: each plane\'s bumps are added onto the surface normal along that plane)
    mt.customProgramCacheKey = function(){ return (key ? key.call(this) : '') + '|surf'; }; }
  function skyVisMat(mt){ var prev = mt.onBeforeCompile, key = mt.customProgramCacheKey;
    mt.onBeforeCompile = function(sh, rr){ if (prev) prev.call(this, sh, rr);
      sh.vertexShader = 'attribute float skyVis; attribute float sunVis; attribute vec3 lampIrr; varying float vSkyVis; varying float vSunVis; varying vec3 vLampIrr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkyVis = skyVis; vSunVis = sunVis; vLampIrr = lampIrr;');
      sh.fragmentShader = 'varying float vSkyVis; varying float vSunVis; varying vec3 vLampIrr;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= vSkyVis; reflectedLight.directDiffuse *= vSunVis; reflectedLight.directDiffuse += vLampIrr*BRDF_Lambert(diffuseColor.rgb);'); };   // (the sun is the only direct light drawn in the headset, so its shadow scales all of the direct light)
    mt.customProgramCacheKey = function(){ return (key ? key.call(this) : '') + '|lit'; }; }
  /* the ground itself: a light sheet over the square, shaped by the page's own height function, a little darker and cooler down in the creek bed */
  function buildSheet(B0){
    var K = A.K, T = K.THREE; if (A.sheet){ K.scene.remove(A.sheet); A.sheet.geometry.dispose(); A.sheet.material.dispose(); A.sheet = null; }
    var n = Math.max(60, Math.min(200, Math.round(B0.span/0.22))), pos = new Float32Array((n + 1)*(n + 1)*3), col = new Float32Array((n + 1)*(n + 1)*3), idx = new Uint32Array(n*n*6), k = 0, q = 0;
    for (var j = 0; j <= n; j++) for (var i = 0; i <= n; i++){ var x = B0.x0 + (B0.x1 - B0.x0)*i/n, z = B0.z0 + (B0.z1 - B0.z0)*j/n, y = K.G(x, z);
      var h = Math.sin(x*12.9898 + z*78.233)*43758.5453; h = h - Math.floor(h); var v = 0.9 + 0.2*h, wet = Math.max(0, Math.min(1, (-0.35 - y)/0.5));
      pos[k] = x; pos[k + 1] = y - 0.015; pos[k + 2] = z; col[k] = EARTH[0]*v*(1 - 0.45*wet); col[k + 1] = EARTH[1]*v*(1 - 0.38*wet); col[k + 2] = EARTH[2]*v*(1 - 0.25*wet); k += 3; }
    for (var j2 = 0; j2 < n; j2++) for (var i2 = 0; i2 < n; i2++){ var a = j2*(n + 1) + i2, b = a + 1, c = a + n + 1, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); g.computeVertexNormals();
    var gm = new T.MeshLambertMaterial({vertexColors:true, polygonOffset:true, polygonOffsetFactor:2, polygonOffsetUnits:8}); skyVisMat(gm); { var SA2 = surfArrays(); if (SA2 && SA2.idx.soil != null){ var sfv = new Float32Array(pos.length/3*2); for (var si2 = 0; si2 < sfv.length; si2 += 2){ sfv[si2] = SA2.idx.soil; sfv[si2 + 1] = -((K.TRI_SCALE && K.TRI_SCALE.soil) || 2.4); } g.setAttribute('surf', new T.BufferAttribute(sfv, 2)); surfMat(gm); } }   /* (the ground sheet: soil detail on its tuned earth color) */ g.setAttribute('skyVis', new T.BufferAttribute(skyVisFor(pos, n), 1)); addLit(g);   // (pushed just behind the true ground in depth: pads, leaves and roots laid on it never trade places with it as the head moves)
    var m = new T.Mesh(g, gm); m.receiveShadow = true; m.userData.arOwn = true; m.frustumCulled = false; m.name = 'ARGround'; K.scene.add(m); A.sheet = m;
  }
  /* the cut edge of the ground: a low wall of earth around the square, so the model reads as a slab and not as a floating sheet */
  function buildSkirt(B0){
    var K = A.K, T = K.THREE; if (A.skirt){ K.scene.remove(A.skirt); A.skirt.geometry.dispose(); A.skirt.material.dispose(); A.skirt = null; }
    var pts = [], e = 0.03, st = 0.5, x, z, yb = B0.oct ? B0.yb : YB;
    if (B0.oct){ var Rv = (B0.R - 0.01)/Math.cos(Math.PI/8), stp = 0.08;   // the octagon's corners sit between the eight edge directions
      for (var vi = 0; vi < 8; vi++){ var a0 = (vi + 0.5)*Math.PI/4, a1 = (vi + 1.5)*Math.PI/4, ax0 = B0.cx + Math.cos(a0)*Rv, az0 = B0.cz + Math.sin(a0)*Rv, ax1 = B0.cx + Math.cos(a1)*Rv, az1 = B0.cz + Math.sin(a1)*Rv, nseg = Math.max(1, Math.ceil(Math.hypot(ax1 - ax0, az1 - az0)/stp));
        for (var si = 0; si < nseg; si++) pts.push([ax0 + (ax1 - ax0)*si/nseg, az0 + (az1 - az0)*si/nseg]); }
      pts.push(pts[0]); }
    else { for (x = B0.x0; x <= B0.x1; x += st) pts.push([x, B0.z0 + e]); for (z = B0.z0; z <= B0.z1; z += st) pts.push([B0.x1 - e, z]);
      for (x = B0.x1; x >= B0.x0; x -= st) pts.push([x, B0.z1 - e]); for (z = B0.z1; z >= B0.z0; z -= st) pts.push([B0.x0 + e, z]); }
    var pos = [], idx = [];
    pts.forEach(function(p, i){ var px = Math.max(B0.x0 + e, Math.min(B0.x1 - e, p[0])), pz = Math.max(B0.z0 + e, Math.min(B0.z1 - e, p[1])), yf = B0.oct ? floorAt(B0, px, pz) : yb, y = Math.max(yf + 0.002, K.G(px, pz) - 0.02); pos.push(px, y, pz, px, yf + 0.002, pz);
      if (i){ var a = (i - 1)*2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    var m = new T.Mesh(g, new T.MeshLambertMaterial({color:0x3b2d22, side:T.DoubleSide})); m.userData.arOwn = true; m.frustumCulled = false; m.name = 'ARSkirt'; K.scene.add(m); A.skirt = m;
  }

  /* ------------------------------------------------------------------ the card (controls + frame rate) */
  function makeCard(){
    var K = A.K, T = K.THREE, c = document.createElement('canvas'); c.width = 768; c.height = 520;
    var tex = new T.CanvasTexture(c); tex.colorSpace = T.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
    var mat = new T.ShaderMaterial({uniforms:{map:{value:tex}}, transparent:true, depthWrite:true, side:T.DoubleSide,   // (it writes depth, so the room dimmer goes around it, not over it)

      vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
      fragmentShader:'uniform sampler2D map; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.03) discard; gl_FragColor = c; }'});
    var mesh = new T.Mesh(new T.PlaneGeometry(1, 520/768), mat); mesh.userData.arOwn = true; mesh.frustumCulled = false; mesh.renderOrder = 999; mesh.name = 'ARCard'; K.scene.add(mesh);
    A.card = {c:c, tex:tex, mesh:mesh, at:0}; drawCard();
  }
  /* (6.0) how the forest is drawn on a Quest 3 moved to vr.js; these pass through to it */
  function vrOn(){ return !!window.__vr; }
  function natBench(now){ if (vrOn()) window.__vr.bench(now); }
  function nbOff(){ if (vrOn()) window.__vr.off(); }
  function glowTick(){ if (vrOn()) window.__vr.glow(); }
  function lampTick(){ if (vrOn()) window.__vr.lamps(); }
  function groundBake(){ return vrOn() ? window.__vr.ground() : false; }
  function drawCard(){
    var C = A.card; if (!C) return; var g = C.c.getContext('2d'), W = C.c.width, H = C.c.height;
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(30,25,22,0.86)'; var r = 28; g.beginPath(); g.moveTo(r, 0); g.arcTo(W, 0, W, H, r); g.arcTo(W, H, 0, H, r); g.arcTo(0, H, 0, 0, r); g.arcTo(0, 0, W, 0, r); g.fill();
    g.fillStyle = '#efe6d6'; g.font = '700 34px system-ui, sans-serif'; g.fillText(walk() ? (A.story ? 'Gage\u2019s day, ' + A.story.day.slice(5).replace('-', '/') + (A.story.over ? ': all told' : (function(){ try { return window.__forest.audio.paused ? ': paused (trigger)' : ': being told'; } catch (e) { return ''; } })()) : 'Into the Forest: Gage\u2019s camp') : "Token's Forest, on your table", 34, 58); g.font = '500 21px system-ui, sans-serif'; g.fillStyle = 'rgba(239,230,214,0.6)'; g.fillText('build ' + VER + (A.natOn ? ' \u00b7 page look' : ''), W - (A.natOn ? 250 : 120), 56); g.fillStyle = '#efe6d6';
    g.font = '500 25px system-ui, sans-serif'; var L = walk() ? [['Either stick', 'push to glide through the forest'], ['Right stick', 'sideways: turn'], ['Click a stick', 'hop: Gage\'s camp / Token\'s home'], ['Trigger', 'open or close Token\'s tree'], ['Hold a grip', 'carry the patch; + stick: resize'], ['Hold A or X', adminKey() ? 'talk to whoever is nearer' : (A.pairNote && performance.now() - A.pairNote < 12000 ? 'not paired: exit, tap Pair on the front screen' : 'talk (pair this headset first)')], ['B or Y', 'hide this card']] : [['Left stick', 'move over the forest'], ['Right stick', 'turn where you stand, raise or lower'], ['Hold one grip', 'move it, turn with your wrist'], ['Hold both grips', 'pull apart to resize'], ['Trigger', A.tops ? 'cut the trees low' : 'show the treetops'], ['B or Y', 'hide this card']];
    L.forEach(function(l, i){ var y = 98 + i*34; g.fillStyle = '#e9b866'; g.fillText(l[0], 34, y); g.fillStyle = '#efe6d6'; g.fillText(l[1], 270, y); });
    g.font = '500 21px system-ui, sans-serif'; g.fillStyle = 'rgba(239,230,214,0.75)';
    var B = A.bake, P = A.place;
    g.fillText((A.fps ? Math.round(A.fps) + ' frames a second' : 'measuring') + ' · detail ' + ['full', 'normal', 'low'][A.tier] + ' · ' + (walk() ? '60% of life size \u00b7 ' + (A.walkR*2*3.281).toFixed(0) + ' ft across' : (P ? Math.round(P.size*39.37) + ' in across' : '')) + (B ? '' : ' · preparing the forest…'), 34, H - 58);
    g.fillText('graphics chip: ' + (A.gpuExt ? (A.gpuMs ? A.gpuMs.toFixed(1) + ' ms' : 'measuring') : 'no timer on this device') + ' \u00b7 processor ' + (A.msAll ? A.msAll.toFixed(1) : '?') + ' ms' + (A.talk && A.talk.voiceDev ? ' \u00b7 voice ' + A.talk.voiceDev + (A.talk.voiceMs ? ' ' + (A.talk.voiceMs/1000).toFixed(1) + ' s' : ' ready') : (A.talk ? ' \u00b7 voice loading' : '')), 34, H - 26);
    g.fillStyle = '#e9b866'; g.fillText(A.nbMsg ? A.nbMsg : 'Test (right stick click): ' + TESTS[A.test || 0], 34, H - 92);
    g.fillStyle = 'rgba(239,230,214,0.75)'; var sh = A.secShow && A.secShow.length ? A.secShow : null; g.fillText('The page\u2019s slowest parts, each frame:' + (sh ? '' : ' measuring'), 34, H - 200);
    if (sh) sh.forEach(function(x, i){ g.fillText(x[1].toFixed(1) + ' ms  ' + x[0], 54, H - 170 + i*26); });
    C.tex.needsUpdate = true;
  }

  /* what each of them is doing, on a small card over their head that fades in as you lean close and out as you pull back */
  function labelFor(id){
    var K = A.K, T = K.THREE, L = A.labels[id]; if (L) return L;
    var c = document.createElement('canvas'); c.width = 640; c.height = 200; var tex = new T.CanvasTexture(c); tex.colorSpace = T.NoColorSpace; tex.minFilter = T.LinearMipmapLinearFilter;
    var mat = new T.ShaderMaterial({uniforms:{map:{value:tex}, op:{value:0}}, transparent:true, depthTest:false, depthWrite:false, side:T.DoubleSide,
      vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
      fragmentShader:'uniform sampler2D map; uniform float op; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb, c.a*op); }'});
    var m = new T.Mesh(new T.PlaneGeometry(1, 200/640), mat); m.renderOrder = 20; m.frustumCulled = false; m.userData.arOwn = true; m.visible = false; m.name = 'ARLabel_' + id;
    L = A.labels[id] = {c:c, tex:tex, mesh:m, txt:'', op:0}; return L;
  }
  function drawLabel(L, name, txt){
    var g = L.c.getContext('2d'), W = L.c.width, H = L.c.height, r = 26; g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(30,25,22,0.84)'; g.beginPath(); g.moveTo(r, 0); g.arcTo(W, 0, W, H, r); g.arcTo(W, H, 0, H, r); g.arcTo(0, H, 0, 0, r); g.arcTo(0, 0, W, 0, r); g.fill();
    g.fillStyle = '#e9b866'; g.font = '700 34px Georgia, serif'; g.fillText(name, 28, 50);
    g.fillStyle = '#efe6d6'; g.font = '500 27px system-ui, sans-serif';
    var words = String(txt || '').split(/\s+/), line = '', y = 96, lines = 0;
    for (var i = 0; i < words.length; i++){ var test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > W - 56 && line){ if (lines === 2){ line += '\u2026'; break; } g.fillText(line, 28, y); y += 36; lines++; line = words[i]; } else line = test; }
    if (line) g.fillText(line, 28, y);
    L.tex.needsUpdate = true;
  }
  function labels(S, B0, now){
    var K = A.K; A.labels = A.labels || {}; if (!A.domeScene) A.domeScene = new K.THREE.Scene();
    var cam = K.camera.position;
    ['token', 'gage'].forEach(function(id){ var c = K.CH[id], tk = c && c.tok; if (!tk || !c.parts || !c.parts.Head) return;
      var L = labelFor(id), m = L.mesh; if (m.parent !== A.domeScene) A.domeScene.add(m);
      c.parts.Head.getWorldPosition(m.position); var on = tk.x >= B0.x0 && tk.x <= B0.x1 && tk.z >= B0.z0 && tk.z <= B0.z1;
      var d = m.position.distanceTo(cam)/S;   // real meters from your eyes to their head
      if (on && B0.oct){ var ldx = Math.abs(tk.x - B0.cx), ldz = Math.abs(tk.z - B0.cz); on = Math.max(ldx, ldz, (ldx + ldz)*0.7071) <= B0.R; }
      var want = on ? Math.max(0, Math.min(1, walk() ? (2.0 - d)/0.6 : (0.5 - d)/0.16)) : 0;   // table: full by 34 cm, gone past 50 cm; life size: full by 1.5 m, gone past 2.3 m
      L.op += (want - L.op)*0.12; m.material.uniforms.op.value = L.op; m.visible = L.op > 0.01; if (!m.visible) return;
      var txt = tk.doingTxt || ''; if (id === ((A.talk && A.talk.who) || 'gage') && A.talk && A.talk.cap && performance.now() < A.talk.capUntil) txt = A.talk.cap; if (txt !== L.txt){ L.txt = txt; drawLabel(L, id === 'gage' ? 'Gage' : 'Token', txt); }
      if (walk() && L.dy == null){ var hb = new K.THREE.Box3(), hb1 = new K.THREE.Box3(); c.parts.Head.traverse(function(o){ if (o.isMesh && effVisible(o, K.scene)) hb.union(hb1.setFromObject(o, true)); }); L.dy = hb.isEmpty() ? 0.3*S : Math.max(0, hb.max.y - m.position.y); }   // (visible parts only)   // (his hair stands well above his head: the card goes over the tallest spike)
      var w = (walk() ? 0.4 : 0.15)*S; m.scale.set(w, w, w); m.position.y += walk() ? L.dy + (0.07 + 0.5*100/640)*S : 0.045*S; m.lookAt(cam); });
  }

  /* ------------------------------------------------------------------ Into the Forest: you are a spirit of the forest (build 5.9)
     Gage notices you when you come within about 2 m of him and turns to face you; he lets you go past 2.6 m.
     Standing: his eyes and head come round first, then his body follows, with a small step in place while it turns.
     Seated, crouched or at work: only his head turns (his hands stay on what they are doing). Asleep: he sleeps on.
     All of it is laid over the pose the page gives him this frame and put back after drawing, so his story keeps control of where he goes.
     Your hands carry a faint aurora (how a forest spirit looks to him), and your visits are logged for his hourly brain (owner devices only). */
  function wrapA(a){ return Math.atan2(Math.sin(a), Math.cos(a)); }
  function faceViewer(S, B0, dt, now){
    var K = A.K, c = K.CH.gage, tk = c && c.tok, P = c && c.parts, g = c && c.group; A.faceSv = null;
    if (!tk || !P || !P.Head || !g || !g.visible || !isFinite(tk.x)) { A.face = null; return; }
    var F = A.face || (A.face = {e:0, body:0, ang:0, vel:0, hy:0, hp:0, near:false, since:0, step:0});
    var cam = K.camera.position, dx = cam.x - g.position.x, dz = cam.z - g.position.z, dH = Math.hypot(dx, dz)/S;   // real meters, along the floor
    var on = true; if (B0.oct){ var ldx = Math.abs(tk.x - B0.cx), ldz = Math.abs(tk.z - B0.cz); on = Math.max(ldx, ldz, (ldx + ldz)*0.7071) <= B0.R; }
    var asleep = tk.pose === 'sleep';
    if (!F.near && on && !asleep && dH < 2.0){ F.near = true; F.since = now; } else if (F.near && (!on || asleep || dH > 2.6)) F.near = false;
    var want = F.near && now - F.since > 450 ? 1 : 0;   // a beat before he notices
    F.e += (want - F.e)*Math.min(1, dt*(want > F.e ? 2.0 : 1.1));
    var canBody = !tk.walking && (!tk.pose || tk.pose === 'stand');
    F.body += ((canBody ? 1 : 0) - F.body)*Math.min(1, dt*1.5);
    var base = g.rotation.y, diff = wrapA(Math.atan2(dx, dz) - base);
    // the body: follows after the head, never faster than an easy turn, eased in and out
    var tgt = diff*F.e*F.body, err = wrapA(tgt - F.ang), vMax = 1.7, acc = 5.0;
    var vWant = Math.max(-vMax, Math.min(vMax, err*2.2)); F.vel += Math.max(-acc*dt, Math.min(acc*dt, vWant - F.vel)); F.ang += F.vel*dt;
    // the head: what the body has not turned yet, within what a neck can do; it leads
    var rem = wrapA(diff - F.ang), hyT = Math.max(-1.1, Math.min(1.1, rem));
    var hw = P.Head.getWorldPosition(A.faceV || (A.faceV = new K.THREE.Vector3())), hpT = Math.max(-0.45, Math.min(0.35, -Math.atan2(cam.y - hw.y, Math.max(0.05, Math.hypot(cam.x - hw.x, cam.z - hw.z)))));
    F.hy += (hyT - F.hy)*Math.min(1, dt*4.0); F.hp += (hpT - F.hp)*Math.min(1, dt*3.0);
    if (F.e < 0.002 && Math.abs(F.ang) < 0.002){ F.ang = 0; F.vel = 0; return; }
    var sv = A.faceSv = {gy:g.rotation.y, hx:P.Head.rotation.x, hy:P.Head.rotation.y};
    g.rotation.y = base + F.ang;
    P.Head.rotation.y = sv.hy + (F.hy - sv.hy)*F.e; P.Head.rotation.x = sv.hx + (F.hp - sv.hx)*F.e*0.8;
    var sp = Math.abs(F.vel);   // a small step in place while he turns, so his feet do not just slide round
    if (canBody && sp > 0.08 && P.LegL && P.LegR){ F.step += sp*dt*7; var k = Math.min(0.28, sp*0.3);
      sv.ll = P.LegL.rotation.x; sv.lr = P.LegR.rotation.x; P.LegL.rotation.x += Math.max(0, Math.sin(F.step))*k; P.LegR.rotation.x += Math.max(0, -Math.sin(F.step))*k; }
  }
  function faceRestore(){ var s = A.faceSv; if (!s) return; var c = A.K.CH.gage, P = c.parts; c.group.rotation.y = s.gy; P.Head.rotation.x = s.hx; P.Head.rotation.y = s.hy; if (s.ll != null){ P.LegL.rotation.x = s.ll; P.LegR.rotation.x = s.lr; } A.faceSv = null; }

  function auroraMat(T){
    return new T.ShaderMaterial({uniforms:{t:{value:0}, op:{value:0}}, transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
      vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
      fragmentShader:'uniform float t; uniform float op; varying vec2 vUv;\n' +
        'void main(){ vec2 p = vUv*2.0 - 1.0; float r = length(p*vec2(1.0, 0.8)); float fall = smoothstep(1.0, 0.15, r);\n' +
        ' float w = p.x*3.0 + sin(p.y*2.3 + t*0.7)*0.9 + sin(p.y*5.1 - t*1.1)*0.35;\n' +
        ' float band = 0.55 + 0.45*sin(w + t*0.9); band *= 0.6 + 0.4*sin(p.y*7.0 + t*1.7 + p.x*2.0);\n' +
        ' float h = clamp(0.5 + 0.5*p.y + 0.15*sin(w), 0.0, 1.0); vec3 col = mix(vec3(0.15, 0.95, 0.62), vec3(0.55, 0.35, 1.0), h);\n' +
        ' gl_FragColor = vec4(col*fall*band*op, 1.0); }'});
  }
  function spiritHands(S, B0, YF, now, dayAmt){
    var K = A.K, T = K.THREE; if (!A.aur){ A.aur = []; }
    var hr = A.handRef || [], P = A.place, cam = K.camera.position;
    while (A.aur.length < hr.length){ var m = new T.Mesh(new T.PlaneGeometry(1, 1.3), auroraMat(T)); m.userData.arOwn = true; m.frustumCulled = false; m.renderOrder = 15; m.name = 'ARSpirit'; K.scene.add(m); A.aur.push(m); }
    var op = 0.16 + 0.2*(1 - Math.max(0, Math.min(1, dayAmt)));   // faint by day, a little brighter at night; never more than a glow
    for (var i = 0; i < A.aur.length; i++){ var m2 = A.aur[i], h = hr[i]; if (!h){ m2.visible = false; continue; }
      var v = (A.aurV || (A.aurV = new T.Vector3())).set(h.x - P.x, h.y - P.y, h.z - P.z).applyQuaternion(_qy).multiplyScalar(S); if (B0.oct && A.tiltQ) v.applyQuaternion(A.tiltQ); v.x += B0.cx; v.y += YF; v.z += B0.cz;
      m2.position.copy(v); m2.lookAt(cam); m2.scale.setScalar(0.16*S); m2.visible = true; m2.material.uniforms.t.value = now/1000 + i*3.7; m2.material.uniforms.op.value = op*(A.talk && A.talk.state === 'listening' ? 2.4 : 1); }
  }
  function aurOff(){ if (!A.aur) return; A.aur.forEach(function(m){ if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }); A.aur = null; }

  // visits: logged only on the maker's own devices (the site's admin key is in this browser); strangers are never logged
  function adminKey(){ try { return localStorage.getItem('forestAdmin') || ''; } catch (e) { return ''; } }
  function visitStart(){ if (!walk() || !adminKey()) { A.visit = null; return; } var d = new Date();
    A.visit = {id:d.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 7), start:d.toISOString(), secs:0, nearSecs:0, faceSecs:0, closest:null, doing:[], asleep:false, sent:0, t0:d.getTime(), trk:[], trkSent:0, trkAt:0}; }
  function visitTick(dt, now){ var V = A.visit; if (!V) return; V.secs += dt; var K = A.K, c = K.CH.gage, tk = c && c.tok, F = A.face;
    if (F && F.near){ V.nearSecs += dt; } if (F && F.e > 0.8) V.faceSecs += dt;
    if (F && F.near && tk){ var d = Math.hypot(K.camera.position.x - c.group.position.x, K.camera.position.z - c.group.position.z)/(A.upmS || 1); if (V.closest == null || d < V.closest) V.closest = d; }
    if (tk){ if (tk.pose === 'sleep') V.asleep = true; var txt = tk.doingTxt || ''; if (txt && V.doing[V.doing.length - 1] !== txt && V.doing.length < 8) V.doing.push(txt); }
    /* (6.6, Cam: "show the green glow ... I want to see that in the replays in the real position". Twice a second, while the forest is live (not a told story), where your head and each glowing hand are in the forest is noted,
       in the forest's own measure, so the page can draw the glow there and turn Gage's head to it when that hour is played back. Up to an hour a visit.) */
    if (!A.story && now - V.trkAt >= 500 && V.trk.length < 7200){ V.trkAt = now; var r2 = function(x){ return Math.round(x*100)/100; }, cp = K.camera.position, row = [Math.round((Date.now() - V.t0)/100), r2(cp.x), r2(cp.y), r2(cp.z)];
      for (var hi = 0; hi < 2; hi++){ var am = A.aur && A.aur[hi]; if (am && am.visible) row.push(r2(am.position.x), r2(am.position.y), r2(am.position.z)); else row.push(null, null, null); } V.trk.push(row); }
    if (now - V.sent > 60000){ V.sent = now; visitSend(false); } }
  function visitSend(done){ var V = A.visit, key = adminKey(); if (!V || !key || V.secs < 5) return;
    var body = {id:V.id, start:V.start, end:done ? new Date().toISOString() : null, last:new Date().toISOString(), secs:Math.round(V.secs), nearSecs:Math.round(V.nearSecs), faceSecs:Math.round(V.faceSecs), closestM:V.closest == null ? null : Math.round(V.closest*100)/100, doing:V.doing, gageAsleep:V.asleep, build:VER, upm:A.upmS || 1, trkFrom:V.trkSent, trk:V.trk.slice(V.trkSent, V.trkSent + 900)}; V.trkSent += body.trk.length;
    try { fetch('/api/spirits', {method:'POST', keepalive:true, headers:{'Content-Type':'application/json', 'X-Forest-Admin':key}, body:JSON.stringify(body)}).catch(function(){}); } catch (e) {} }

  /* ------------------------------------------------------------------ Talking with Gage (build 5.11; owner devices only)
     Hold A or X: your hands' glow brightens and the headset listens (up to 15 s). Let go: /api/talk hears you (Whisper) and Gage answers
     (an open model on Cloudflare, free allowance). His answer is spoken by Kokoro, made in a worker in this browser (free), from where his head is,
     and his mouth opens with the loudness of his voice (window.__gageTalk, read by gageFace in index.html). Asleep, he stirs and mumbles.
     The mic permission is asked once on the front screen ("Let Gage hear you"); here it opens silently. Voice: localStorage gageVoice, default am_eric at 0.8 speed (Cam's pick; see /voices). */
  var KOKORO = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';
  /* (12-10, Cam: 'make it so gages voice is set to am_eric at 0.80 speed across all devices'.) am_eric at 0.8 is the built-in setting now. Each device kept its own earlier pick, so every device is reset to it once (gageVoiceSet); a pick made on /voices after that still holds on that device. The speed was fixed at 1 and not kept anywhere; it is kept beside the voice now. */
  function gageVoice(){ try { if (localStorage.getItem('gageVoiceSet') !== '2'){ localStorage.setItem('gageVoice', 'am_eric'); localStorage.setItem('gageSpeed', '0.8'); localStorage.setItem('gageVoiceSet', '2'); } return localStorage.getItem('gageVoice') || 'am_eric'; } catch (e) { return 'am_eric'; } }
  function gageSpeed(){ try { var v = parseFloat(localStorage.getItem('gageSpeed')); return v >= 0.5 && v <= 1.5 ? v : 0.8; } catch (e) { return 0.8; } }
/* (7.0, Cam: 'Introduce a way to interact with token.') The same hold-to-talk reaches whichever of the two is nearer to you when you start speaking (talkWho): his name goes with the recording (/api/talk?who=), he answers in his own voice from where his head is, and his card shows the words.
     Token's voice is 'bm_fable' at 0.9 unless this device has its own pick (localStorage tokenVoice, tokenSpeed). Token also turns his head and then himself to look at you when you come within 2 m, the way Gage does (faceTok: Gage's own code run on Token). Gage alone walks over and speaks first. */
/* (7.1, Cam: 'I also want to be able to give them commands on the fly'.) When the talk service hears an order in what you said it sends it back as `do`; setCmd hands it to the page (window.__cmd, spiritCmd in index.html), with the spot on the ground you were looking at when you let go of the button ('over there': gazeGround).
     cmdTick keeps the page told where you are while an order stands, so 'come here' and 'follow me' work. The orders and any fire they lit end with the visit. */
  function gazeGround(S){ var K = A.K, cam = K.camera, p = cam.position, f = new K.THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), G = K.G;
    if (G) for (var d = 0.5*S; d < 70*S; d += 0.35*S){ var x = p.x + f.x*d, y = p.y + f.y*d, z = p.z + f.z*d; if (y <= G(x, z)) return {x:x, z:z}; }
    var h = Math.hypot(f.x, f.z) || 1; return {x:p.x + f.x/h*12*S, z:p.z + f.z/h*12*S}; }
  function setCmd(who, d){ if (!d || !d.cmd) return; var W = window.__cmd || (window.__cmd = {}); A.cmdN = (A.cmdN || 0) + 1;
    W[who === 'token' ? 'token' : 'gage'] = {n:A.cmdN, go:d.go || 'none', far:!!d.far, pose:d.pose || 'none', doing:String(d.doing || '').slice(0, 90), fire:d.fire || 'none', follow:!!d.follow, stop:!!d.stop, there:(A.talk && A.talk.there) || null}; }
  function cmdTick(S, now){ var W = window.__cmd; if (!W) return; var cam = A.K.camera.position; W.t = now; W.sx = cam.x; W.sz = cam.z; W.S = S; }
  function talkWho(){ var K = A.K, cam = K.camera.position, best = 'gage', bd = 1e9; ['gage', 'token'].forEach(function(id){ var c = K.CH[id], g = c && c.group; if (!g || !g.visible || !c.tok || !isFinite(c.tok.x)) return; var d = Math.hypot(cam.x - g.position.x, cam.z - g.position.z); if (d < bd){ bd = d; best = id; } }); return best; }
  function tokenVoice(){ try { return localStorage.getItem('tokenVoice') || 'bm_fable'; } catch (e) { return 'bm_fable'; } }
  function tokenSpeed(){ try { var v = parseFloat(localStorage.getItem('tokenSpeed')); return v >= 0.5 && v <= 1.5 ? v : 0.9; } catch (e) { return 0.9; } }
  function faceTok(S, B0, dt, now){ var K = A.K, g0 = K.CH.gage, f0 = A.face, s0 = A.faceSv; if (!K.CH.token) return; K.CH.gage = K.CH.token; A.face = A.faceT || null; try { faceViewer(S, B0, dt, now); } catch (e) {} A.faceT = A.face; A.faceSvT = A.faceSv; K.CH.gage = g0; A.face = f0; A.faceSv = s0; }
  function faceTokRestore(){ if (!A.faceSvT) return; var K = A.K, g0 = K.CH.gage, s0 = A.faceSv; K.CH.gage = K.CH.token; A.faceSv = A.faceSvT; try { faceRestore(); } catch (e) {} A.faceSvT = null; K.CH.gage = g0; A.faceSv = s0; }
  function talkInit(){
    if (A.talk || !adminKey()) return; var T = A.talk = {state:'idle', cap:'', capUntil:0, say:0, lvl:0};
    try { T.ctx = A.preCtx || new (window.AudioContext || window.webkitAudioContext)(); A.preCtx = null; T.ctx.resume(); } catch (e) { A.talk = null; return; }
    voiceStart(T); micStart(T);
  }
  /* (7.4, Cam: 'when I talk to Gage, the screen stutters and shakes as he's coming up with his answer'.) His voice is made on the headset. On the graphics chip (WebGPU) that work shares the chip
     with the picture. voiceWatch times the frames while a reply is being voiced against the frames at rest; if they collapse, the voice moves to the processor (voiceDev = 'wasm', remembered) and stays there.
     localStorage voiceDev = 'webgpu' forces it back; the last timings are kept in localStorage voiceJank. */
  function voicePref(){ try { return localStorage.getItem('voiceDev') || ''; } catch (e) { return ''; } }
  function voiceStart(T, pref){ pref = pref || voicePref(); try { if (T.w) T.w.terminate(); } catch (e) {} T.w = null; T.voiceReady = false; T.voiceDev = null;
    var src = "import {KokoroTTS} from '" + KOKORO + "'; let tts = null, dev = 'wasm'; const PREF = '" + (pref === 'wasm' ? 'wasm' : '') + "';" +
      "const M = 'onnx-community/Kokoro-82M-v1.0-ONNX', warm = m => Promise.race([m.generate('Hm.', {voice:'am_fenrir'}), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 15000))]);" +
      "const ready = (async () => { if (PREF !== 'wasm' && self.navigator && navigator.gpu){ try { const a = await navigator.gpu.requestAdapter(); if (a){ const m = await KokoroTTS.from_pretrained(M, {dtype:'fp32', device:'webgpu'}); const t0 = performance.now(); await warm(m); tts = m; dev = 'webgpu'; postMessage({ready:true, dev, warmMs:performance.now() - t0}); return; } } catch (e) {} }" +
      " const m = await KokoroTTS.from_pretrained(M, {dtype:'q8', device:'wasm'}); const t0 = performance.now(); await m.generate('Hm.', {voice:'am_fenrir'}); tts = m; postMessage({ready:true, dev, warmMs:performance.now() - t0}); })().catch(e => postMessage({error:String((e && e.message) || e)}));" +
      "onmessage = async e => { const d = e.data; try { await ready; const t0 = performance.now(); const r = await tts.generate(d.text, {voice:d.voice, speed:d.speed || 1}); postMessage({id:d.id, part:d.part, last:d.last, audio:r.audio, rate:r.sampling_rate, ms:performance.now() - t0, dev}, [r.audio.buffer]); } catch (err) { postMessage({id:d.id, part:d.part, last:d.last, error:String((err && err.message) || err)}); } };";
    try { T.w = new Worker(URL.createObjectURL(new Blob([src], {type:'text/javascript'})), {type:'module'});
      T.w.onmessage = function(e){ var d = e.data; if (d.ready){ T.voiceReady = true; T.voiceDev = d.dev; T.warmMs = d.warmMs; return; } if (d.error && !d.id){ T.voiceErr = d.error; return; }
        if (d.id !== T.say) return; if (d.error){ if (d.last){ T.state = T.src ? T.state : 'idle'; } if (d.last) voiceDone(T); if (!d.part) caption('(no voice: ' + d.error.slice(0, 60) + ') ' + T.reply, 9000); return; } T.voiceMs = d.ms; if (d.last) voiceDone(T); speak(d); }; }
    catch (e) { T.voiceErr = String(e); }
  }
  function voiceWatch(dt){ var T = A.talk; if (!T || !(dt > 0) || dt > 1000) return; var J = T.jk || (T.jk = {bn:0, bs:0, base:14, sn:0, ss:0, so:0, sm:0});
    if (T.synth){ J.sn++; J.ss += dt; if (dt > J.sm) J.sm = dt; if (dt > J.base*1.8 + 2) J.so++; }
    else if (T.state === 'idle'){ J.bn++; J.bs += dt; if (J.bn > 240){ J.bn *= 0.5; J.bs *= 0.5; } if (J.bn > 30) J.base = J.bs/J.bn; } }
  function voiceDone(T){ if (!T.synth) return; T.synth = false; var J = T.jk; if (!J || J.sn < 20){ if (J){ J.sn = 0; J.ss = 0; J.so = 0; J.sm = 0; } return; }
    var r = {dev:T.voiceDev, base:+J.base.toFixed(1), avg:+(J.ss/J.sn).toFixed(1), max:Math.round(J.sm), late:+(J.so/J.sn).toFixed(2), n:J.sn, ms:Math.round(T.voiceMs || 0), at:Date.now()}; J.sn = 0; J.ss = 0; J.so = 0; J.sm = 0;
    T.jank = r; (T.jankLog = T.jankLog || []).push(r); if (T.jankLog.length > 12) T.jankLog.shift(); try { localStorage.setItem('voiceJank', JSON.stringify(T.jankLog)); } catch (e) {}
    if (r.dev === 'webgpu' && voicePref() !== 'webgpu' && (r.avg > r.base*1.35 || r.late > 0.12)){ try { localStorage.setItem('voiceDev', 'wasm'); } catch (e) {} T.moved = r; voiceStart(T, 'wasm'); } }
  function micStart(T){
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true, noiseSuppression:true, autoGainControl:true}}).then(function(st){
      if (A.talk !== T){ st.getTracks().forEach(function(t){ t.stop(); }); return; }
      T.mic = st; var s2 = T.ctx.createMediaStreamSource(st), pr = T.ctx.createScriptProcessor(4096, 1, 1), mute = T.ctx.createGain(); mute.gain.value = 0;
      pr.onaudioprocess = function(ev){ if (T.bufs && T.bufN < T.ctx.sampleRate*15){ var c = new Float32Array(ev.inputBuffer.getChannelData(0)); T.bufs.push(c); T.bufN += c.length; } };
      s2.connect(pr); pr.connect(mute); mute.connect(T.ctx.destination); T.pr = pr; }).catch(function(e){ T.micErr = String((e && e.message) || e); });
  }
  function caption(s, ms){ var T = A.talk; if (!T) return; T.cap = s; T.capUntil = performance.now() + (ms || 6000); }
  function talkDown(){ var T = A.talk; if (!T){ if (!adminKey()){ A.pairNote = performance.now(); A.cardOn = true; } return; }   /* (5.21: an unpaired headset says why it cannot talk) */
    T.who = talkWho();
    if (!T.mic){ caption(T.micErr ? 'Gage cannot hear you: ' + T.micErr.slice(0, 50) : 'Gage cannot hear you yet: on the front screen, tap "Let Gage hear you".', 6000); return; }
    (T.srcs || []).forEach(function(x){ try { x.stop(); } catch (e) {} }); T.srcs = []; T.src = null; T.say++; T.synth = false; T.ctx.resume(); T.bufs = []; T.bufN = 0; T.state = 'listening'; caption('…', 60000); }
  function wav16(bufs, rate){ var n = 0; bufs.forEach(function(b){ n += b.length; }); var all = new Float32Array(n), o = 0; bufs.forEach(function(b){ all.set(b, o); o += b.length; });
    var r = rate/16000, m = Math.floor(n/r), dv = new DataView(new ArrayBuffer(44 + m*2)), ws = function(p, s){ for (var i = 0; i < s.length; i++) dv.setUint8(p + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + m*2, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, m*2, true);
    for (var i = 0; i < m; i++){ var a = Math.floor(i*r), b = Math.min(n, Math.floor((i + 1)*r)), s = 0; for (var j = a; j < b; j++) s += all[j]; s /= Math.max(1, b - a); dv.setInt16(44 + i*2, Math.max(-1, Math.min(1, s))*32767, true); }
    return new Blob([dv], {type:'audio/wav'}); }
  function talkUp(){ var T = A.talk; if (!T || T.state !== 'listening') return; var bufs = T.bufs || []; T.bufs = null; try { T.there = gazeGround(A.lastS || 1); } catch (e) { T.there = null; }
    if (T.bufN < T.ctx.sampleRate*0.35){ T.state = 'idle'; caption('', 1); return; }
    T.state = 'thinking'; caption('…', 30000); var id = ++T.say;
    fetch('/api/talk?who=' + (T.who || 'gage') + '&visit=' + encodeURIComponent((A.visit && A.visit.id) || ''), {method:'POST', headers:{'Content-Type':'audio/wav', 'X-Forest-Admin':adminKey()}, body:wav16(bufs, T.ctx.sampleRate)})
      .then(function(r){ return r.json(); }).then(function(j){ if (id !== T.say) return; gotReply(j, id); })
      .catch(function(e){ T.state = 'idle'; caption('(could not reach the forest)', 5000); }); }
  function gotReply(j, id){ var T = A.talk; if (!T) return;
        if (j.error){ T.state = 'idle'; caption('(' + j.error.slice(0, 90) + ')', 8000); return; }
        if (!j.reply){ T.state = 'idle'; caption(j.heard ? '(he did not catch that. It sounded like: ' + String(j.heard).slice(0, 70) + ')' : '(he did not catch that)', j.heard ? 8000 : 4000); return; }
        try { setCmd(T.who, j.do); } catch (e) {}
        T.reply = j.reply; T.asleep = !!j.asleep; caption(T.w && j.heard ? 'You: ' + String(j.heard).slice(0, 120) : j.reply, 30000);   /* (6.8, Cam: 'Why is he being so combative?' He answers what the headset heard, which was never shown. It shows on his card now until he starts to speak) */
        if (T.w){ var parts = j.reply.match(/[^.!?]+[.!?]*/g) || [j.reply]; parts = parts.map(function(x){ return x.trim(); }).filter(Boolean); T.queueEnd = 0; T.parts = parts.length; T.synth = true;
          parts.forEach(function(tx, k){ T.w.postMessage({id:id, part:k, last:k === parts.length - 1, text:tx, voice:T.who === 'token' ? tokenVoice() : gageVoice(), speed:(T.who === 'token' ? tokenSpeed() : gageSpeed())*(j.asleep ? 0.9 : 1)}); }); } else { T.state = 'idle'; caption(j.reply, 9000); } }
  /* (6.9, Cam: 'allow him to initiate contact and walk up to my forest spirit location and acknowledge me ... Have him tell me what's on his mind'.) Each frame the page is told where you are (window.__come; spiritCome in index.html walks him over, once a visit, 2.5 s after you arrive, never from his sleep or in a told story).
     He stays while you are within 6 m (8 s of grace) or the two of you are talking, up to 4 minutes after the last words. When he has reached you (ph 'with') he speaks first: /api/talk {greet:true} (owner devices; others get the walk and the lifted hand). */
  function comeTick(S, now){ var K = A.K, c = K.CH.gage, tk = c && c.tok, T = A.talk, cam = K.camera.position;
    if (A.story || !tk || !isFinite(tk.x)){ window.__come = null; return; }
    var C = A.come || (A.come = {n:Date.now(), t0:now, greeted:false, near:now, last:now});
    var busy = !!(T && T.state !== 'idle'); if (busy) C.last = now; if (Math.hypot(cam.x - tk.x, cam.z - tk.z)/S < 6) C.near = now;
    var ph = (window.__come && window.__come.n === C.n && window.__come.ph) || 'idle';
    window.__come = {x:cam.x, z:cam.z, S:S, t:now, n:C.n, call:now - C.t0 > 2500, stay:busy || (now - C.near < 8000 && now - C.last < 240000), ph:ph};
    if (ph === 'with' && !C.greeted){ C.greeted = true; C.last = now; talkGreet(); } }
  function talkGreet(){ var T = A.talk; if (!T || T.state !== 'idle' || !adminKey()) return; T.who = 'gage'; T.state = 'thinking'; var id = ++T.say;
    fetch('/api/talk?visit=' + encodeURIComponent((A.visit && A.visit.id) || ''), {method:'POST', headers:{'Content-Type':'application/json', 'X-Forest-Admin':adminKey()}, body:JSON.stringify({greet:true})})
      .then(function(r){ return r.json(); }).then(function(j){ if (id !== T.say) return; if (j.error || !j.reply){ T.state = 'idle'; return; } gotReply(j, id); }).catch(function(){ if (id === T.say) T.state = 'idle'; }); }
  function speak(d){ var T = A.talk, c = T.ctx; c.resume();
    var b = c.createBuffer(1, d.audio.length, d.rate); b.copyToChannel(d.audio, 0); var s = c.createBufferSource(); s.buffer = b;
    if (!T.pan){ T.pan = c.createPanner(); T.pan.panningModel = 'HRTF'; T.pan.distanceModel = 'inverse'; T.pan.refDistance = 1; T.pan.rolloffFactor = 0.8;
      T.an = c.createAnalyser(); T.an.fftSize = 512; T.gain = c.createGain(); T.gain.connect(T.an); T.an.connect(T.pan); T.pan.connect(c.destination); T.td = new Float32Array(T.an.fftSize); }
    T.gain.gain.value = T.asleep ? 0.55 : 1; s.connect(T.gain); var at = Math.max(c.currentTime + 0.02, T.queueEnd || 0); T.queueEnd = at + b.duration; T.src = s; (T.srcs = T.srcs || []).push(s); T.state = 'speaking';
    if (!d.part) caption(T.reply, 30000); s.onended = function(){ if (T.src === s && d.last){ T.src = null; T.state = 'idle'; caption(T.reply, 5000); } }; s.start(at); }
  function talkTick(S){ var T = A.talk; if (!T || !T.ctx) return; var K = A.K, c = K.CH[T.who === 'token' ? 'token' : 'gage'], L = T.ctx.listener, cam = K.camera, s = 1/S;
    var p = cam.position, f = (A.tv1 || (A.tv1 = new K.THREE.Vector3())).set(0, 0, -1).applyQuaternion(cam.quaternion), u = (A.tv2 || (A.tv2 = new K.THREE.Vector3())).set(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX){ L.positionX.value = p.x*s; L.positionY.value = p.y*s; L.positionZ.value = p.z*s; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z; }
    else { L.setPosition(p.x*s, p.y*s, p.z*s); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    if (T.pan && c && c.parts && c.parts.Head){ var h = c.parts.Head.getWorldPosition(A.tv3 || (A.tv3 = new K.THREE.Vector3())); if (T.pan.positionX){ T.pan.positionX.value = h.x*s; T.pan.positionY.value = h.y*s; T.pan.positionZ.value = h.z*s; } else T.pan.setPosition(h.x*s, h.y*s, h.z*s); }
    var lv = 0; if (T.state === 'speaking' && T.an){ T.an.getFloatTimeDomainData(T.td); var e = 0; for (var i = 0; i < T.td.length; i++) e += T.td[i]*T.td[i]; lv = Math.min(1, Math.sqrt(e/T.td.length)*7); }
    T.lvl += (lv - T.lvl)*(lv > T.lvl ? 0.6 : 0.3); window.__gageTalk = T.who !== 'token' && T.lvl > 0.04 ? T.lvl : 0; }
  function talkOff(){ var T = A.talk; if (!T) return; A.talk = null; window.__gageTalk = 0;
    try { if (T.src) T.src.stop(); } catch (e) {} try { if (T.mic) T.mic.getTracks().forEach(function(t){ t.stop(); }); } catch (e) {} try { if (T.w) T.w.terminate(); } catch (e) {} try { T.ctx.close(); } catch (e) {} }
  /* the graphics chip's own time for each frame, where the browser offers a timer for it (the processor-side numbers cannot see it) */
  function gpuBegin(r){ var gl = r.getContext(); if (A.gpuExt === undefined){ try { A.gpuExt = gl.getExtension('EXT_disjoint_timer_query_webgl2') || null; } catch (e) { A.gpuExt = null; } A.gpuQ = []; }
    if (!A.gpuExt || A.gpuQ.length > 3) return null; var q = gl.createQuery(); gl.beginQuery(A.gpuExt.TIME_ELAPSED_EXT, q); return q; }
  function gpuEnd(r, q){ var gl = r.getContext(), X = A.gpuExt; if (!X) return; if (q){ gl.endQuery(X.TIME_ELAPSED_EXT); A.gpuQ.push(q); }
    while (A.gpuQ.length){ var h = A.gpuQ[0]; if (!gl.getQueryParameter(h, gl.QUERY_RESULT_AVAILABLE)) break; A.gpuQ.shift();
      if (!gl.getParameter(X.GPU_DISJOINT_EXT)){ var ms = gl.getQueryParameter(h, gl.QUERY_RESULT)/1e6; A.gpuMs = A.gpuMs ? A.gpuMs*0.9 + ms*0.1 : ms; } gl.deleteQuery(h); } }
  /* ------------------------------------------------------------------ each frame */
  var planes = null, _p = null, _q = null, _s = null, _qy = null, _Y = null;
  function draw(dt, t, dayAmt){
    if (!A.on) return false;
    if (!A.inXR){ A.chainDead = true; return true; }   // the page's own loop: let it rest while the headset has the picture
    var K = A.K, T = K.THREE, r = K.renderer, P = A.place, now = performance.now();
    if (!_p){ _p = new T.Vector3(); _q = new T.Quaternion(); _s = new T.Vector3(1, 1, 1); _qy = new T.Quaternion(); _Y = new T.Vector3(0, 1, 0); planes = [0, 1, 2, 3, 4, 5].map(function(){ return new T.Plane(); }); }
    input(Math.min(0.1, dt)); if (A.story) storyStep(now);
    var B0 = bounds(), S = scaleS(B0), YF = B0.oct ? B0.yb : YB;
    // fuse the still forest: watch for a second first, so anything in motion is left live
    if (!A.snap){ snapshot(); }
    else if ((!A.bake || A.rebake) && !A.grab && now - A.snapAt > 500 && now - A.lastBake > 4000){ if (A.rebake && A.bake){ unbake(); snapshot(); A.rebake = true; A.lastBake = now - 3000; } else { try { bake(); } catch (e) { console.error('[ar] bake', e); A.bake = {meshes:[], hidden:new Map(), mats:new Map(), n:0, tris:0, skipped:0, ms:0}; A.rebake = false; } } }
    else if (A.bake && now - A.lastCheck > 2500){ A.lastCheck = now; drift(); if (!A.grab && cropCheck()){ A.rebake = true; } if (A.rebake){ A.lastBake = Math.min(A.lastBake, now - 1000); } }
    // frame rate, and stepping the detail down if the headset cannot keep up
    voiceWatch(A.lastNow ? now - A.lastNow : 0);
    A.fpsN++; A.fpsT += A.lastNow ? (now - A.lastNow)/1000 : 0; A.lastNow = now;
    if (A.fpsT > 2){ A.fps = A.fpsN/A.fpsT; A.fpsN = 0; A.fpsT = 0;
      if (A.bake && !A.rebake && !A.grab && now - A.lastBake > 5000){ if (A.fps < 30) A.slow++; else A.slow = 0; if (A.slow >= 2 && A.tier < 2 && !FIX && !A.natOn){ A.tier++; A.slow = 0; A.snap = null; A.rebake = true; } } }
    if (A.card && now - A.card.at > 1000){ A.card.at = now; drawCard(); }
    // the page's own camera tricks stay out of it
    K.OCC.a.value.set(0, -999, 0); K.OCC.b.value.set(0, -999, 0);
    K.scene.background = null; r.toneMappingExposure = K.post.uniforms.expo.value;
    if (!A.dome){ A.dome = new T.Mesh(new T.SphereGeometry(1, 24, 12), new T.MeshBasicMaterial({color:0x000000, transparent:true, opacity:0, side:T.BackSide, depthWrite:false, fog:false})); A.dome.userData.arOwn = true; A.dome.frustumCulled = false; A.dome.name = 'ARDimmer'; }
    A.dim = walk() ? 0.1 + 0.4*(1 - Math.max(0, Math.min(1, dayAmt))) : 0.16 + 0.78*(1 - Math.max(0, Math.min(1, dayAmt)));   // (when you walk about, your room is dimmed at most halfway: you need to see where you step)   // your room dims as night falls (a dark see-through shell around you, behind the forest)
    if (!A.fog){ A.fog = new T.Fog(0xffffff, 1, 2); }   // atmosphere: the page's own haze color, laid across the depth of the table (the far side reads farther away)
    K.scene.fog = A.fog;
    for (var li = 0; li < A.save.lit.length; li++){ var lp = A.save.lit[li]; lp[0].visible = !!(A.natOn && A.natLamps !== false && lp[2] && lp[0].intensity > 0.001 && !(A.nbCur && A.nbCur[1])); }
    if (A.natOn){ A.shN = (A.shN | 0) + 1; if (A.shN % 2 === 0 && K.sun.castShadow){ K.sun.shadow.needsUpdate = true; K.renderer.shadowMap.needsUpdate = true; } natBench(now); if (A.lt && A.lt.gKey && A.nbCur && A.nbCur[2] === 1 && A.bake && !A.rebake) groundBake(); glowTick(); lampTick(); if (window.__vr && window.__vr.join) window.__vr.join(now); window.__btVR = !/[#&]arjoin=0/.test(location.hash); }   /* (page look: the sun's shadow map is redrawn every other frame) */
    // one light throws shadows over the whole table, refreshed now and then (the forest is still; only two small figures move)
    var sd = K.sunDir; K.sun.position.set(B0.cx + sd.x*90, sd.y*90, B0.cz + sd.z*90); K.sun.target.position.set(B0.cx, 0, B0.cz); K.sun.target.updateMatrixWorld();
    relightStep(now);
    // the square of ground that is shown
    planes[0].set(_p.set(1, 0, 0), -B0.x0); planes[1].set(_p.set(-1, 0, 0), B0.x1); planes[2].set(_p.set(0, 0, 1), -B0.z0); planes[3].set(_p.set(0, 0, -1), B0.z1); planes[4].set(_p.set(0, 1, 0), -YB); planes[5].set(_p.set(0, -1, 0), A.tops ? 500 : YTOP);
    if (B0.oct){ if (!A.octPl) A.octPl = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function(){ return new T.Plane(); });
      for (var oc = 0; oc < 8; oc++){ var nx = -OCT[oc][0], nz = -OCT[oc][1]; A.octPl[oc].set(_p.set(nx, 0, nz), B0.R - (nx*B0.cx + nz*B0.cz)); }   // eight straight edges around the camp
      if (!A.tiltN) A.tiltN = new T.Vector3(); A.tiltN.set(-B0.ta, 1, -B0.tb).normalize(); A.octPl[8].set(A.tiltN, -(A.tiltN.x*B0.cx + A.tiltN.y*B0.yb + A.tiltN.z*B0.cz) + 0.02*S); r.clippingPlanes = A.octPl; A.cutO.value.set(B0.cx, B0.cz, B0.R, 1); }   // (nothing is drawn more than 2 cm under your floor)
    else { r.clippingPlanes = planes; A.cutO.value.set(0, 0, 1e9, 0); }
    A.cutU.value.set(B0.x0, B0.x1, B0.z0, B0.z1);
    // the viewer as a giant: every eye's position times S, turned to the map; the view itself stays rigid
    r.setRenderTarget(A.rt); r.xr.enabled = true; r.xr.updateCamera(K.camera);
    var xc = r.xr.getCamera(), cams = [xc].concat(xc.cameras); _qy.setFromAxisAngle(_Y, -P.yaw);
    if (B0.oct){ A.tiltQ = A.tiltQ || new T.Quaternion(); A.tiltQ.setFromUnitVectors(_Y, A.tiltN); }   // your floor laid along the camp's ground
    for (var i = 0; i < cams.length; i++){ var c = cams[i]; c.matrixWorld.decompose(_p, _q, _s);
      _p.set(_p.x - P.x, _p.y - P.y, _p.z - P.z).applyQuaternion(_qy).multiplyScalar(S); if (B0.oct) _p.applyQuaternion(A.tiltQ); _p.x += B0.cx; _p.y += YF; _p.z += B0.cz; _q.premultiply(_qy); if (B0.oct) _q.premultiply(A.tiltQ);
      c.matrixWorld.compose(_p, _q, _s.set(1, 1, 1)); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      c.projectionMatrix.elements[14] *= S; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    xc.matrixWorld.decompose(K.camera.position, K.camera.quaternion, K.camera.scale); K.camera.updateMatrixWorld(true);
    if (A.veil) A.veil.position.copy(K.camera.position);
    if (A.dome){ A.dome.position.copy(K.camera.position); A.dome.scale.setScalar(6*S); A.dome.material.opacity = A.dim; }
    { var hz = K.post.uniforms.hazeCol && K.post.uniforms.hazeCol.value, dC = Math.hypot(K.camera.position.x - B0.cx, K.camera.position.y - YB, K.camera.position.z - B0.cz); if (hz) A.fog.color.copy(hz); if (walk()){ A.fog.near = 1.5*S; A.fog.far = A.fog.near + 22*S; } else { A.fog.near = Math.max(0, dC - B0.span*0.45); A.fog.far = A.fog.near + B0.span*1.6; } }   // (at life size the haze is light: the patch is only a few steps across)
    // the card stands at the far edge of the map, facing the viewer
    if (A.card){ var m = A.card.mesh; m.visible = A.cardOn; if (A.cardOn){ var w = (walk() ? 0.6 : 0.42)*S, back = P.size*0.5 + 0.06;
        if (walk()){ var cp = K.camera.position, far = Math.hypot(cp.x - m.position.x, cp.z - m.position.z); if (!A.cardSet || far > 2.4*S || far < 0.35*S){ var fw = new K.THREE.Vector3(); K.camera.getWorldDirection(fw); fw.y = 0; if (fw.lengthSq() < 0.01) fw.set(0, 0, -1); fw.normalize(); m.position.set(cp.x + fw.x*1.15*S, cp.y - 0.28*S, cp.z + fw.z*1.15*S); A.cardSet = true; } }   /* (5.26: in Into the Forest the card floats an arm and a bit in front of you and comes along when you walk off; it used to stand at the north edge of the patch, out of sight at 50 ft) */ else m.position.set(B0.cx, YB + (0.22 + 0.42*520/768/2)*S, B0.cz - back*S); m.scale.set(w, w, w);
        m.rotation.set(0, Math.atan2(K.camera.position.x - m.position.x, K.camera.position.z - m.position.z), 0); } }
    var tl = A.test || 0;
    A.save.grass.forEach(function(p){ if (tl >= 1){ if (p[0].count){ p[4] = p[0].count; p[0].count = 0; } } else if (p[4] != null){ p[0].count = p[4]; p[4] = null; } });
    if (A.bake) A.bake.meshes.forEach(function(m){ m.visible = tl < 2; });
    if (walk()){ faceViewer(S, B0, Math.min(0.1, dt), now); faceTok(S, B0, Math.min(0.1, dt), now); spiritHands(S, B0, YF, now, dayAmt); visitTick(Math.min(0.1, dt), now); talkTick(S); comeTick(S, now); A.lastS = S; cmdTick(S, now); }
    var gq = gpuBegin(r), td0 = performance.now();
    try { if (tl >= 3){ A.empty = A.empty || new T.Scene(); if (A.card) A.empty.add(A.card.mesh); r.render(A.empty, K.camera); K.scene.add(A.card.mesh); } else r.render(K.scene, K.camera);
      labels(S, B0, now); if (A.dome){ A.dome.visible = A.dim > 0.02; }
      if (A.domeScene && A.domeScene.children.some(function(o){ return o.visible; }) || (A.dome && A.dim > 0.02)){ A.domeScene = A.domeScene || new T.Scene(); if (A.dome && A.dome.parent !== A.domeScene) A.domeScene.add(A.dome); var ac = r.autoClear, cp = r.clippingPlanes; r.autoClear = false; r.clippingPlanes = []; r.render(A.domeScene, K.camera); r.autoClear = ac; r.clippingPlanes = cp; } }   // the room dimmer: drawn after the forest, unclipped, only where the forest left the view open
    finally { r.xr.enabled = false; faceRestore(); faceTokRestore(); }
    gpuEnd(r, gq); A.tDraw = performance.now() - td0;
    A.info = {calls:r.info.render.calls, tris:r.info.render.triangles};
    return true;
  }
  /* ------------------------------------------------------------------ MAX (7.5, Cam 12-22: 'I need to feel the ceiling of what this headset can do ... Create a vr headset version selectable from the main page called MAX.
     First let's stress test it and send the exact copy of the desktop version to work on the quest 3.')
     A full VR session (no passthrough). Nothing is fused, cut or simplified: the page draws its own whole picture (sun shadows, color, pencil lines, particles, stars, rays, finishing, edge smoothing) once for each eye,
     see MX in frame() in index.html. You stand at life size where the forest is; the sticks walk and turn.
       left stick   walk          right stick   left-right turns, up-down raises or lowers you
       A or X       next level (what is drawn; the card names it)        B or Y   the card on / off
       stick click  sharpness (the eye pictures at 100 / 85 / 70 / 55 % of the headset's own)        trigger   the other camp
     Every level's measured frame rate is kept in localStorage maxStats (read over USB). #maxlevel=N #maxres=0.7 start elsewhere. */
  var M = {on:false, session:null, level:0, res:1, hud:true, yaw:0, lift:0, pos:{x:0, z:0}, btn:{}, stats:{}};
  var MAXLV = [
    {n:'Desktop, exact', off:{}},
    {n:'Tuned: objects joined, mirrors every 3rd frame', off:{}, refl1:true},
    {n:'Tuned + no mirror passes', off:{refl:1}, refl1:true},
    {n:'Tuned + no pencil lines', off:{normals:1}, refl1:true},
    {n:'Tuned + no particles, stars, rays', off:{extras:1}, refl1:true},
    {n:'Tuned + sun shadows held', off:{shadows:1}, refl1:true},
    {n:'Tuned + no edge smoothing', off:{}, refl1:true, noAA:true},
    {n:'Color pass only (no finishing)', off:{post:1, normals:1, extras:1}, refl1:true}];
  var MAXRES = [1, 0.85, 0.7, 0.55];
  function maxLevel(n){ var K = M.K, L = MAXLV[n]; M.level = n; var B = K.BENCH; if (B){ ['shadows', 'refl', 'normals', 'extras', 'post'].forEach(function(k){ B.off[k] = !!L.off[k]; }); } M.fd = []; M.probeAt = performance.now() + 14000; M.probeN = 0; window.__maxLean = !!L.refl1; var jv = !!L.refl1; if (window.__btVR !== jv){ window.__btVR = jv; try { window.__btAll(false); } catch (e) {} }   /* (7.6: the report from Cam's headset: 5,029 draws a frame, 134 ms of processor, 10 frames a second. The tuned levels join what stands still, as Into the Forest does) */ M.fN = 0; M.fT = 0; M.cpu = 0; M.since = performance.now(); }
  function maxMed(){ var a = (M.fd || []).slice().sort(function(x, y){ return x - y; }); if (a.length < 5) return null; return {med:+a[a.length >> 1].toFixed(1), p90:+a[Math.floor(a.length*0.9)].toFixed(1), worst:Math.round(a[a.length - 1]), n:a.length}; }
  function maxNote(){ var k = M.level + '@' + M.res; if (!M.fps) return; M.stats[k] = {frame:maxMed(), level:MAXLV[M.level].n, res:M.res, eye:M.eyeW + 'x' + M.eyeH, fps:+M.fps.toFixed(1), cpu:+(M.cpu || 0).toFixed(1), gpu:A.gpuMs ? +A.gpuMs.toFixed(1) : null, calls:M.calls, tris:M.tris, secs:M.secShow, at:Date.now(), ver:VER};
    try { localStorage.setItem('maxStats', JSON.stringify(M.stats)); } catch (e) {} }
  var MAXSW = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [0, 0.7], [1, 0.7], [3, 0.7], [7, 0.7], [1, 0.55], [7, 0.55]];
  var MAXDIAG = [[1, 1], [1, 0.55], [7, 1], [7, 0.55], [5, 1], [3, 1], [6, 1], [4, 1]];   /* (7.8) the short measurement MAX takes by itself the first time each build is entered: full and half-area pictures tell pixels from geometry; then one thing off at a time */
  function maxReport(why){ try { maxNote(); var rep = {spikes:M.spikes || null, probes:M.probes || null, build:'max ' + VER, where:'max', deviceShort:(navigator.userAgent.match(/Quest[^;)]*|OculusBrowser\/[0-9.]+/g) || ['?']).join(' '), why:why, scale:M.S, stats:M.stats, err:M.err || null, errs:((window.__LOG && window.__LOG.err) || []).slice(-6).map(function(e){ return String(e.msg || e).slice(0, 240); })};
      fetch('/api/report', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({report:rep})}).then(function(r){ return r.json(); }).then(function(j){ M.code = j && j.code; try { maxHud(); } catch (e) {} }).catch(function(){}); } catch (e) {} }
  function maxSweep(now){ var W = M.sw; if (!W) return; var L = W.list || MAXSW; if (now - W.t < (W.step || 7000)) return; if (W.i >= 0) maxNote(); W.i++; W.t = now;
    if (W.i >= L.length){ var auto = W.auto; M.sw = null; M.res = 1; maxLevel(auto ? 1 : 0); M.autoRes = true; M.probeAt = 0; if (auto){ try { localStorage.setItem('maxDiag', VER); } catch (e) {} } maxReport(auto ? 'diag' : 'sweep'); return; } M.res = L[W.i][1]; maxLevel(L[W.i][0]); }
  M.setLevel = function(n){ maxNote(); maxLevel(n); }; M.setRes = function(x){ maxNote(); M.fd = []; M.res = x; M.fN = 0; M.fT = 0; M.since = performance.now(); }; M.sweep = function(){ M.stats = {}; M.sw = {i:-1, t:-1e9}; }; M.diag = function(){ M.sw = {i:-1, t:-1e9, list:MAXDIAG, step:5000, auto:true}; }; M.report = maxReport;
  /* (7.7) what the headset is really being asked to draw: one frame taken apart by pass and by kind of object, sent with the report. Cam's 7.6 run: 4,893 draws and 180 ms of processor a frame with the joiner on; the test rig shows 900 */
  function maxProbe(){ var K = M.K, r = K.renderer, T = K.THREE, R = r.render, log = [], out = {};
    try { r.render = function(sc, cam){ var c0 = r.info.render.calls, t0 = r.info.render.triangles, p0 = performance.now(); R.call(r, sc, cam); var rt = r.getRenderTarget(); if (log.length < 60) log.push([rt ? rt.width + 'x' + rt.height : 'screen', sc === K.scene ? (sc.overrideMaterial ? 'lines' : 'scene') : 'quad', r.info.render.calls - c0, r.info.render.triangles - t0, +(performance.now() - p0).toFixed(1)]); };
      M.probeLog = log; M.probing = true; } catch (e) { out.err = String(e); }
    return function(){ r.render = R; M.probing = false; var cat = {}, why = {}, names = {}, cam = K.camera, vis = function(o){ for (var p = o; p; p = p.parent) if (!p.visible) return false; return true; }, under = function(o, g){ for (var p = o; p; p = p.parent) if (p === g) return true; return false; };
      var fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), sp = new T.Sphere();
      K.scene.traverse(function(o){ if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !vis(o) || !(o.layers.mask & cam.layers.mask)) return; var g = o.geometry, m = o.material, k, tri = g ? ((g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0))/3)*(o.isInstancedMesh ? o.count : 1) : 0;
        var seen = true; if (o.frustumCulled && g){ if (!g.boundingSphere) g.computeBoundingSphere(); sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); seen = fr.intersectsSphere(sp); }
        if (o.userData.btBatch) k = 'joined'; else if (under(o, K.CH.token.group)) k = 'Token'; else if (under(o, K.CH.gage.group)) k = 'Gage'; else if (o.isInstancedMesh) k = 'instanced'; else if (o.isSkinnedMesh) k = 'skinned';
        else { k = 'loose'; var y = Array.isArray(m) ? 'several materials' : m.isShaderMaterial ? 'shader material' : m.transparent ? 'transparent' : o.layers.mask !== 1 ? 'layer ' + o.layers.mask : o.onBeforeRender !== T.Object3D.prototype.onBeforeRender ? 'has a hook' : (o.customDepthMaterial || o.customDistanceMaterial) ? 'own depth material' : m.userData && m.userData.occ ? 'occluder' : !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial) ? 'other material kind' : (!g.attributes.normal || g.attributes.tangent) ? 'no normals or has tangents' : (K.BT && K.BT.no && K.BT.no.has(o)) ? 'was parted (moves)' : 'could join, did not';
          var w = why[y] || (why[y] = [0, 0, 0]); w[0]++; if (seen) w[1]++; w[2] += tri;
          if (y === 'could join, did not' || y === 'was parted (moves)'){ var p = o; while (p.parent && p.parent !== K.scene) p = p.parent; var nk = (p.name || p.type) + '/' + (o.name || (g && g.type) || '?') + '/' + (m.name || m.type) + (m.map ? '+map' : ''); names[nk] = (names[nk] || 0) + 1; } }
        var c = cat[k] || (cat[k] = [0, 0, 0]); c[0]++; if (seen) c[1]++; c[2] += Math.round(tri); });
      var mats = {}; K.scene.traverse(function(o){ if (o.isMesh && !o.userData.btBatch && o.material && !Array.isArray(o.material)) mats[o.material.uuid] = 1; });
      out.passes = log; out.cat = cat; out.why = why; out.top = Object.keys(names).map(function(k){ return [names[k], k]; }).sort(function(a, b){ return b[0] - a[0]; }).slice(0, 30); out.materials = Object.keys(mats).length;
      out.joiner = K.BT ? {batches:K.BT.list.length, made:K.BT.made, ms:Math.round(K.BT.ms || 0), on:K.BT.on, vr:!!window.__btVR, pbr:!!window.__pbrDone} : null; out.level = M.level; out.res = M.res; out.fps = M.fps; out.cpu = M.cpu; out.calls = M.calls; out.tris = M.tris;
      out.events = ((window.__LOG && window.__LOG.ev) || []).filter(function(e){ return e.kind === 'batch' || e.kind === 'max'; }).slice(-12).map(function(e){ return String(e.msg).slice(0, 100); });
      (M.probes = M.probes || []).push(out); if (M.probes.length > 4) M.probes.shift(); return out; }; }
  function maxHud(){ var K = M.K, T = K.THREE; if (!M.card){ var c = document.createElement('canvas'); c.width = 640; c.height = 300; var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var m = new T.Mesh(new T.PlaneGeometry(1, 300/640), new T.MeshBasicMaterial({map:tex, transparent:true, depthTest:false, depthWrite:false, fog:false, toneMapped:false})); m.renderOrder = 999; m.frustumCulled = false; m.userData.arOwn = true; m.name = 'MaxCard'; M.card = {c:c, tex:tex, mesh:m, at:0}; K.scene.add(m); }
    var g = M.card.c.getContext('2d'), L = MAXLV[M.level]; g.clearRect(0, 0, 640, 300); g.fillStyle = 'rgba(24,20,17,0.82)'; g.fillRect(0, 0, 640, 300); g.fillStyle = '#efe6d6'; g.textBaseline = 'top';
    g.font = '700 30px system-ui, sans-serif'; g.fillText('MAX  ' + (M.fps ? M.fps.toFixed(0) + ' frames a second' : 'measuring'), 18, 14);
    g.font = '500 21px system-ui, sans-serif'; g.fillText('Level ' + M.level + ': ' + L.n, 18, 58);
    g.fillText('each eye ' + M.eyeW + ' x ' + M.eyeH + ' (' + Math.round(M.res*100) + '%)  \u00b7  ' + (M.calls || 0) + ' draws, ' + Math.round((M.tris || 0)/1000) + 'k triangles', 18, 88);
    g.fillText('processor ' + (M.cpu ? M.cpu.toFixed(1) : '?') + ' ms' + (A.gpuMs ? '  \u00b7  graphics chip ' + A.gpuMs.toFixed(1) + ' ms' : '') + (M.secShow ? '  \u00b7  ' + M.secShow : ''), 18, 118);
    g.fillStyle = '#c9bda8'; g.font = '500 18px system-ui, sans-serif';
    g.fillText('A / X  next level      B / Y  hide this card      stick click  sharpness', 18, 166); g.fillText('left stick  walk      right stick  turn, up / down      trigger  other camp', 18, 192);
    g.fillText('both grips  measure every level (about 100 seconds)' + (M.sw ? '   RUNNING ' + (M.sw.i + 1) + ' / ' + (M.sw.list || MAXSW).length : M.diagAt ? '   (measuring by itself in ' + Math.max(0, Math.round((M.diagAt - performance.now())/1000)) + ' s: stay a minute)' : ''), 18, 218); g.fillText('build ' + VER + (M.code ? '  \u00b7  results sent, code ' + M.code : '') + (M.err ? '  \u00b7  error: ' + M.err.slice(0, 48) : ''), 18, 252); M.card.tex.needsUpdate = true; }
  function maxInput(dt, head){ var S = M.S, src = M.session.inputSources, hy = M.yaw + head.yaw;
    var grips = 0; for (var gi = 0; gi < src.length; gi++){ var gg = src[gi].gamepad; if (gg && gg.buttons[1] && gg.buttons[1].pressed) grips++; } if (grips >= 2 && !M.sw && !M.gripWas) M.sweep(); M.gripWas = grips >= 2;
    for (var i = 0; i < src.length; i++){ var s = src[i], gp = s.gamepad; if (!gp) continue; var ax = gp.axes, x = ax[2] || 0, y = ax[3] || 0, h = s.handedness, bt = gp.buttons, dn = function(k){ return !!(bt[k] && bt[k].pressed); }, edge = function(k){ var id = h + k, p = dn(k), was = M.btn[id]; M.btn[id] = p; return p && !was; };
      if (Math.abs(x) < 0.15) x = 0; if (Math.abs(y) < 0.15) y = 0;
      if (h === 'left'){ var sp = 2.2*S*dt, fx = -Math.sin(hy), fz = -Math.cos(hy), rx = Math.cos(hy), rz = -Math.sin(hy); M.pos.x += (fx*-y + rx*x)*sp; M.pos.z += (fz*-y + rz*x)*sp; }
      else { if (Math.abs(x) > 0.6){ if (!M.flick){ M.flick = true; var d = (x > 0 ? -1 : 1)*Math.PI/6, c0 = Math.cos(M.yaw), s0 = Math.sin(M.yaw), hx = (c0*head.x + s0*head.z)*S, hz = (-s0*head.x + c0*head.z)*S; M.yaw += d; var c1 = Math.cos(M.yaw), s1 = Math.sin(M.yaw); M.pos.x += hx - (c1*head.x + s1*head.z)*S; M.pos.z += hz - (-s1*head.x + c1*head.z)*S; } } else if (Math.abs(x) < 0.3) M.flick = false;
        M.lift = Math.max(-1, Math.min(40, M.lift - y*2.5*S*dt)); }
      if (edge(4)){ maxNote(); maxLevel((M.level + 1) % MAXLV.length); }
      if (edge(5)) M.hud = !M.hud;
      if (edge(3)){ maxNote(); M.fd = []; M.autoRes = false; M.res = MAXRES[(MAXRES.indexOf(M.res) + 1) % MAXRES.length]; M.fN = 0; M.fT = 0; M.since = performance.now(); }
      if (edge(0)){ var tk = {x:2.2, z:-1.2}, far = Math.hypot(M.pos.x - tk.x, M.pos.z - tk.z) > Math.hypot(M.pos.x - WALK0.x, M.pos.z - WALK0.z) ? tk : WALK0; M.pos.x = far.x + 2.2; M.pos.z = far.z + 2.2; M.yaw = Math.PI/4; M.lift = 0; } } }
  function maxTick(time, f){
    if (!M.on || !f) return; var K = M.K, T = K.THREE, r = K.renderer, rt = r.getRenderTarget(), cs = r.xr.getCamera().cameras; if (!rt || !cs || !cs.length) return;
    var now = performance.now(), rdt = M.last ? (now - M.last)/1000 : 0, dt = Math.min(0.1, rdt); M.last = now;   // (dt moves you; rdt counts frames: 7.6 and before could not show less than 10 a second)
    if (!M.v){ M.v = new T.Vector3(); M.q = new T.Quaternion(); M.qy = new T.Quaternion(); M.Y = new T.Vector3(0, 1, 0); M.e = new T.Euler(0, 0, 0, 'YXZ'); M.hp = new T.Vector3(); M.hq = new T.Quaternion(); }
    var c0 = cs[0], c1 = cs[cs.length - 1], head = {x:(c0.position.x + c1.position.x)/2, y:(c0.position.y + c1.position.y)/2, z:(c0.position.z + c1.position.z)/2, yaw:M.e.setFromQuaternion(c0.quaternion).y};
    try { maxInput(dt, head); } catch (e) {} maxSweep(now);
    var S = M.S, oy = K.G(M.pos.x, M.pos.z) + M.lift; M.qy.setFromAxisAngle(M.Y, M.yaw);
    var place = function(p, out){ return out.set(p.x, p.y, p.z).applyQuaternion(M.qy).multiplyScalar(S).add(M.v.set(M.pos.x, oy, M.pos.z)); };
    var list = []; for (var i = 0; i < cs.length; i++){ (function(c){ var vp = c.viewport, P = c.projectionMatrix.clone(); P.elements[14] *= S; var PI = P.clone().invert(), pos = place(c.position, new T.Vector3()), q = M.qy.clone().multiply(c.quaternion);
        list.push({x:vp.x, y:vp.y, ow:vp.z, oh:vp.w, w:Math.max(8, Math.round(vp.z*M.res)), h:Math.max(8, Math.round(vp.w*M.res)), p5:P.elements[5], rt:rt,
          set:function(cam){ cam.position.copy(pos); cam.quaternion.copy(q); cam.scale.set(1, 1, 1); cam.projectionMatrix.copy(P); cam.projectionMatrixInverse.copy(PI); cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); }}); })(cs[i]); }
    var L = MAXLV[M.level]; M.fr = (M.fr | 0) + 1; list.reflOnce = !!L.refl1; list.reflSkip = !!L.refl1 && M.fr % 3 !== 0; list.noAA = !!L.noAA; M.eyeW = list[0].w; M.eyeH = list[0].h;
    place(head, M.hp); M.hq.copy(M.qy).multiply(c0.quaternion);
    M.marks = M.marks || {}; var mt = 0, fm = {}, ei = 0; list.mark = function(label){ var n = performance.now(); if (label.indexOf('eye') === 0){ ei = +label.slice(3); if (!ei) fm.logic = n - t0; } else if (mt){ M.marks[label] = (M.marks[label] || 0) + n - mt; fm[label + ei] = Math.round(n - mt); } mt = n; };
    list.end = function(cam){ cam.position.copy(M.hp); cam.quaternion.copy(M.hq); cam.updateMatrixWorld(true); rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height); r.setRenderTarget(rt); };
    K.camera.position.copy(M.hp); K.camera.quaternion.copy(M.hq); K.camera.updateMatrixWorld(true);   // the page's own logic sees where your head is
    K.FREE.on = true; K.DIR.on = false;
    if (M.card){ var m = M.card.mesh; m.visible = M.hud; if (M.hud){ M.v.set(0, -0.32, -1.25).applyQuaternion(M.e.set(0, M.yaw + head.yaw, 0) && M.q.setFromEuler(M.e)).multiplyScalar(S); m.position.copy(M.hp).add(M.v); m.quaternion.copy(M.q); m.scale.setScalar(0.62*S); } }
    var pd = null; if (!M.sw && M.probeAt && now > M.probeAt){ M.probeAt = M.probeN < 1 ? now + 30000 : 0; M.probeN++; try { pd = maxProbe(); } catch (e) {} }
    var t0 = performance.now(), mem0 = [r.info.programs ? r.info.programs.length : 0, r.info.memory.textures, r.info.memory.geometries];
    M.list = list; r.info.autoReset = false; r.info.reset(); var gq = gpuBegin(r);
    try { K.frame(); } catch (e) { if (!M.err){ M.err = String((e && e.message) || e); console.error('[max] frame', e); window.__ev && window.__ev('max', 'frame error: ' + M.err); } }
    if (pd){ try { pd(); } catch (e) { M.err = M.err || ('probe: ' + e); } if (!M.probeAt) maxReport('probe'); }
    gpuEnd(r, gq); r.info.autoReset = true; var all = performance.now() - t0;
    if (rdt > 0) (M.fd = M.fd || []).push(rdt*1000), M.fd.length > 500 && M.fd.shift(); if (fm.logic != null) M.marks.logic = (M.marks.logic || 0) + fm.logic;
    if (all > 350 || rdt > 0.5){ fm.logic = Math.round(fm.logic || 0); (M.spikes = M.spikes || []).push({at:Math.round((now - M.t0)/1000), ms:Math.round(all), gap:Math.round(rdt*1000), parts:fm, programs:(r.info.programs ? r.info.programs.length : 0) - mem0[0], textures:r.info.memory.textures - mem0[1], geometries:r.info.memory.geometries - mem0[2], batches:K.BT ? K.BT.list.length : null, pbr:!!window.__pbrDone, level:M.level, res:M.res}); if (M.spikes.length > 40) M.spikes.shift(); }
    if (M.diagAt && now > M.diagAt && !M.sw){ M.diagAt = 0; M.diag(); }
    if (M.autoRes && !M.sw && now - (M.resT || 0) > 4000){ M.resT = now; var md = maxMed(); if (md && md.n > 12 && md.med > 36 && M.res > 0.55){ maxNote(); M.res = MAXRES[Math.min(MAXRES.length - 1, MAXRES.indexOf(M.res) + 1)] || 0.55; M.fd = []; } }   // (once measured, the eye pictures step down in sharpness until the middle frame takes under 36 ms; the stick click takes it back into your hands) M.cpu = (M.cpu || all)*0.9 + all*0.1; M.calls = r.info.render.calls; M.tris = r.info.render.triangles;
    M.fN++; M.fT += rdt; if (M.fT > 1){ M.fps = M.fN/M.fT; var ks = Object.keys(M.marks).map(function(k){ return [k, M.marks[k]/M.fN]; }).sort(function(a, b){ return b[1] - a[1]; }); M.secShow = ks.slice(0, 3).map(function(k){ return k[0] + ' ' + k[1].toFixed(1); }).join(', '); M.marks = {}; M.fN = 0; M.fT = 0; try { maxHud(); } catch (e) {} if (now - M.since > 4000) maxNote(); }
  }
  function maxStart(){
    var K = window.__arKit; if (!K || A.on || A.session || M.on || M.session) return; if (btnM) btnM.disabled = true; clearTimeout(idle.timer);
    navigator.xr.requestSession('immersive-vr', {optionalFeatures:['local-floor']}).then(function(session){
      M.session = session; M.K = K; A.K = K; var r = K.renderer, hs = location.hash || '', num = function(re, d){ var m = re.exec(hs); return m ? +m[1] : d; };
      var ef = session.enabledFeatures, floorOK = ef ? Array.prototype.indexOf.call(ef, 'local-floor') >= 0 : true;
      M.S = upm(); M.res = Math.max(0.3, Math.min(1.5, num(/[#&]maxres=([0-9.]+)/, 1))); M.pos = {x:WALK0.x + 2.2, z:WALK0.z + 2.2}; M.yaw = Math.PI/4; M.lift = floorOK ? 0 : -1.6*M.S; M.btn = {}; M.last = 0; M.err = null; M.fps = 0; M.t0 = performance.now(); window.__maxT = M.t0; M.spikes = []; M.probes = []; M.autoRes = false; var dg = null; try { dg = localStorage.getItem('maxDiag'); } catch (e) {} M.diagAt = dg === VER ? 0 : M.t0 + 30000; if (dg === VER) M.autoRes = true;
      M.save = {free:K.FREE.on, dir:K.DIR.on, peek:K.PEEK.on, auto:r.xr.cameraAutoUpdate, draw:window.__arDraw, off:K.BENCH ? JSON.parse(JSON.stringify(K.BENCH.off)) : null, near:K.camera.near};
      r.xr.setReferenceSpaceType(floorOK ? 'local-floor' : 'local'); r.xr.cameraAutoUpdate = false; try { r.xr.setFramebufferScaleFactor(Math.max(0.5, Math.min(1.5, num(/[#&]maxfb=([0-9.]+)/, 1)))); } catch (e) {} (window.__glAttrs || []).forEach(function(a){ a.antialias = false; });   // (each eye arrives finished and already smoothed: the headset's own surface needs no multisampling)
      try { r.xr.setFoveation(0); } catch (e) {}
      session.addEventListener('end', maxStop);
      return r.xr.setSession(session).then(function(){
        try { session.updateRenderState({depthNear:K.camera.near/M.S, depthFar:K.camera.far/M.S}); } catch (e) {}   // the page's own near and far (its haze and lines read depth with them)
        K.FREE.on = true; K.DIR.on = false; K.PEEK.on = false; window.__arDraw = null; window.__maxOn = true; window.__maxEyes = function(){ return M.on ? M.list : null; };
        try { M.stats = JSON.parse(localStorage.getItem('maxStats') || '{}') || {}; } catch (e) { M.stats = {}; }
        M.on = true; maxLevel(Math.max(0, Math.min(MAXLV.length - 1, num(/[#&]maxlevel=([0-9]+)/, 1) | 0))); try { maxHud(); } catch (e) {}
        window.__ev && window.__ev('max', 'started, scale ' + M.S.toFixed(3) + ', floor ' + floorOK);
        r.setAnimationLoop(maxTick);
      });
    }).catch(function(e){ console.warn('[max] could not start', e); var em = String(e && (e.name ? e.name + ': ' : '') + (e && e.message || e)).slice(0, 120); if (M.session){ try { M.session.end(); } catch (x) {} } M.session = null; M.on = false; if (btnM){ btnM.disabled = false; btnM.innerHTML = 'MAX could not open<small>' + em + '</small>'; } window.__ev && window.__ev('max', 'could not start: ' + em); });
  }
  function maxStop(){
    var K = M.K; if (!K) return; var r = K.renderer, s = M.save; if (M.on) maxReport('left'); M.sw = null; M.on = false; window.__maxOn = false; window.__maxLean = false; window.__btVR = false; try { window.__btAll(false); } catch (e) {} window.__maxEyes = null; window.__maxP5 = 0;
    try { r.setAnimationLoop(null); } catch (e) {}
    if (M.card){ K.scene.remove(M.card.mesh); M.card.tex.dispose(); M.card.mesh.geometry.dispose(); M.card.mesh.material.dispose(); M.card = null; }
    if (s){ K.FREE.on = s.free; K.DIR.on = s.dir; K.PEEK.on = s.peek; r.xr.cameraAutoUpdate = s.auto; if (K.BENCH && s.off){ Object.keys(K.BENCH.off).forEach(function(k){ K.BENCH.off[k] = false; }); Object.keys(s.off).forEach(function(k){ K.BENCH.off[k] = s.off[k]; }); } }
    r.xr.enabled = false; K.camera.position.set(2.5, 1.9, -0.6); K.camera.quaternion.identity(); K.camera.scale.set(1, 1, 1); K.controls.target.set(0.15, 0.6, -5.2);
    try { r.setRenderTarget(null); r.setScissorTest(false); K.resize(); } catch (e) {}
    M.session = null; M.save = null; M.list = null; if (btnM){ btnM.disabled = false; labelButtons(); }
    if (idle.on){ window.__arDraw = idleDraw; } requestAnimationFrame(K.frame);
  }
  M.start = maxStart; M.stop = maxStop; M.levels = MAXLV; A.max = M;
  A.toggleTops = toggleTops; A.peekSet = peekSet; A.peekOff = peekOff; A.setTest = function(n){ A.test = n; };
  A.idle = idle; A.idleOn = idleOn; A.idleOff = idleOff;
  window.__ar = A;   // (for looking at it from the console)
})();

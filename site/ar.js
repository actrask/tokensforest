/* Token's Forest: the forest on a table (AR, "table mode"). Public site only; shown only in a headset browser.
   The whole map is drawn as a living model that sits on a real table, seen through the headset's passthrough cameras.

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
  var FORCE = /(?:^#|&)ar\b/.test(location.hash || ''), FIX = /(?:^#|&)arfix\b/.test(location.hash || '');   // #ar shows the button outside a headset (for testing); #arfix holds the detail level
  if (!navigator.xr || !(FORCE || /OculusBrowser|Quest/.test(navigator.userAgent))) return;

  var A = {on:false, session:null, K:null, inXR:false, frame:null, chainDead:false, save:null,
           place:null, placed:false, anchor:null, anchorWant:0, grab:null, card:null, cardOn:true,
           bake:null, snap:null, snapAt:0, bakedS:0, demoted:null, lastCheck:0, lastBake:0, tier:0,
           fpsN:0, fpsT:0, fps:0, slow:0, shadowT:-99, day:false, t0:0, btn:{}};
  var KEY = 'forestAR', VER = 6;
  var GAGE_M = 1.6002, VIS_R = 4.5, VIS_AT = 1.4;   // visit mode: Gage stands 5 ft 3 in (head top, not his hair), and that sets the whole world's scale; the patch of forest around you is 4.5 m in radius; you start 1.4 m from him   // (VER is shown on the button and the card, to tell which build a headset has loaded)
  // the part of the world shown: a square of ground, cut at the cliff's lip (or at the fence, until the cliff is found)
  var Z0 = -52, Z1 = 52, X1 = 52, YB = -1.6, YTOP = 8, MARGIN = 9, EARTH = [0.36, 0.30, 0.20], PATH = [0.50, 0.42, 0.29];   // (ground and path colors, linear)   // (YTOP: where the trees are cut when the treetops are off)
  var TIERS = [{rMin:0.0012, grass:1, shadowEvery:0.5}, {rMin:0.0025, grass:0.6, shadowEvery:2}, {rMin:0.004, grass:0.4, shadowEvery:1e9}];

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
  function upm(){ var c = A.K.CH.gage, ik = c && c.ik; return (ik && ik.Hc > 0.3 ? ik.Hc : 0.958)/GAGE_M; }   // world units per real meter, in visit mode
  function bounds(){
    if (A.mode === 'visit'){ if (!A.crop){ var V = A.visitC, R = VIS_R*upm(); A.crop = {x0:V.x - R, x1:V.x + R, z0:V.z - R, z1:V.z + R, cx:V.x, cz:V.z, span:2*R, R:R, yb:V.y, cave:full().cave}; } return A.crop; }
    if (!A.crop){ A.crop = cropNow(); A.crop.yb = YB; } return A.crop; }
  function inCircle(B, x, z, pad){ return !B.R || Math.hypot(x - B.cx, z - B.cz) <= B.R + (pad || 0); }
  /* visit mode: when the one you are visiting walks out of the patch, cut (a moment of only your room), then the patch is set around him again, in front of you */
  function followCheck(){
    var c = A.K.CH[A.who], tk = c && c.tok, B = A.crop; if (!tk || !B) return false;
    if (Math.hypot(tk.x - B.cx, tk.z - B.cz) < B.R*0.6) return false;
    A.visitC = {x:tk.x, z:tk.z, y:A.K.G(tk.x, tk.z)}; A.crop = null; A.placed = false; A.cutAt = performance.now(); return true;
  }
  /* visit mode: the other character, far off across the forest, is not drawn floating over your room */
  function othersOut(){
    var K = A.K, B = A.crop; if (!B || !B.R) return;
    ['token', 'gage'].forEach(function(id){ var c = K.CH[id], tk = c && c.tok; if (!c || !c.group || !tk) return;
      var out = !inCircle(B, tk.x, tk.z, 0.3), was = A.outMasks.has(id);
      if (out && !was){ var m = new Map(); c.group.traverse(function(o){ m.set(o, o.layers.mask); o.layers.set(31); }); A.outMasks.set(id, m); }
      else if (!out && was){ A.outMasks.get(id).forEach(function(mask, o){ o.layers.mask = mask; }); A.outMasks.delete(id); } });
  }
  function pickSpot(){
    var K = A.K, T = K.THREE, c = K.CH[A.who], tk = c && c.tok, S = upm(), out = {ang:tk ? tk.yaw : 0, d:VIS_AT}; if (!tk || !c.parts || !c.parts.Head) return out;
    K.scene.updateMatrixWorld(true);
    var head = c.parts.Head.getWorldPosition(new T.Vector3()), mine = new Set(), list = [], sph = new T.Sphere();
    c.group.traverse(function(o){ mine.add(o); });
    K.scene.traverse(function(o){ if (!(o.isMesh || o.isInstancedMesh) || mine.has(o) || o.userData.arOwn || !(o.layers.mask & 3) || !effVisible(o, K.scene)) return; var g = o.geometry; if (!g) return; if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (sph.radius < 15 && Math.hypot(sph.center.x - tk.x, sph.center.z - tk.z) < 4 + sph.radius) list.push(o); });
    var rc = new T.Raycaster(), from = new T.Vector3(), dir = new T.Vector3(), dists = [1.4, 1.1, 1.8, 0.9];
    for (var di = 0; di < dists.length; di++) for (var k = 0; k < 12; k++){
      var step = (k % 2 ? 1 : -1)*Math.ceil(k/2), ang = tk.yaw + step*Math.PI/6, d = dists[di]*S, ex = tk.x + Math.sin(ang)*d, ez = tk.z + Math.cos(ang)*d, gy = K.G(ex, ez);
      from.set(ex, gy + 1.55*S, ez); dir.copy(head).sub(from); var far = dir.length(); dir.normalize();
      rc.set(from, dir); rc.far = far - 0.12; if (rc.intersectObjects(list, false).length) continue;   // something between you and his face
      var blocked = false; for (var a = 0; a < 8 && !blocked; a++){ var aa = a*Math.PI/4; [0.25, 0.9, 1.5].forEach(function(hh){ if (blocked) return; from.set(ex, gy + hh*S, ez); dir.set(Math.sin(aa), 0, Math.cos(aa)); rc.set(from, dir); rc.far = 0.35*S; if (rc.intersectObjects(list, false).length) blocked = true; }); }
      if (blocked) continue;   // you would stand inside or against something
      from.set(ex, gy + 1.9*S, ez); dir.set(0, -1, 0); rc.set(from, dir); rc.far = 1.9*S - 0.2*S; if (rc.intersectObjects(list, false).length) continue;   // a table, a bed or a log where your feet would be
      out.ang = ang; out.d = dists[di]; return out; }
    return out;
  }
  function othersBack(){ if (!A.outMasks) return; A.outMasks.forEach(function(m){ m.forEach(function(mask, o){ o.layers.mask = mask; }); }); A.outMasks.clear(); }
  /* the round edge of the patch: drawn in each material's own shader (the renderer's clip planes only cut straight lines) */
  function circleCut(mt){
    var prev = mt.onBeforeCompile, key = mt.customProgramCacheKey;
    mt.onBeforeCompile = function(sh, rr){ if (prev) prev.call(this, sh, rr); sh.uniforms.arC = A.cutC;
      sh.vertexShader = 'varying vec3 arW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n arW = (modelMatrix*vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 arW; uniform vec4 arC;\n' + sh.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, function(x){ return x + ' { float arD = length(arW.xz - arC.xy); float arF = smoothstep(arC.z - arC.w, arC.z, arD); if (arF > fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233)))*43758.5453)) discard; }'; }); };
    mt.customProgramCacheKey = function(){ return (key ? key.call(this) : '') + '|arC'; };
  }
  function cropCheck(){   // someone has walked to the edge (or they are now close enough for a much tighter square): fit it again
    var B = A.crop, ps = whereAre(); if (!B || !ps.length) return false;
    var out = ps.some(function(p){ return p.x < B.x0 + 3 || p.x > B.x1 - 3 || p.z < B.z0 + 3 || p.z > B.z1 - 3; });
    var N = cropNow(); if (out || N.span < B.span*0.6 || N.cave !== B.cave){ A.crop = N; return true; } return false;
  }

  /* ------------------------------------------------------------------ the button */
  var btn = null, bar = null, fsb = null, vbtns = [];
  function showButton(xr){
    if (bar) return;
    var css = document.createElement('style');
    css.textContent = '#arBar{position:fixed;z-index:60;left:50%;top:12px;transform:translateX(-50%);display:flex;gap:10px;align-items:stretch}#arBar button{padding:10px 20px;border:0;border-radius:999px;background:rgba(30,25,22,.82);color:#efe6d6;font:700 15px/1.2 system-ui,sans-serif;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.3)}#arBar button:disabled{opacity:.6}#arBar small{display:block;font-weight:500;font-size:11px;opacity:.8;margin-top:2px}body.present.playing #arGo,body.cine #arGo,body.present.playing .arVisit,body.cine .arVisit{display:none}#arBar{flex-wrap:wrap;justify-content:center;max-width:96vw}body.present.playing #fsGo,body.cine #fsGo{opacity:.35}';
    document.head.appendChild(css);
    bar = document.createElement('div'); bar.id = 'arBar';
    bar.style.setProperty('visibility', 'visible', 'important');   // (the title card hides every other button on the page; these stay)
    fsb = document.createElement('button'); fsb.id = 'fsGo'; fsb.type = 'button'; fsb.textContent = 'Full screen';
    fsb.addEventListener('click', function(e){ e.stopPropagation(); var d = document; try { if (d.fullscreenElement) d.exitFullscreen(); else d.documentElement.requestFullscreen({navigationUI:'hide'}); } catch (x) {} });
    document.addEventListener('fullscreenchange', function(){ fsb.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
    bar.appendChild(fsb);
    if (xr){ btn = document.createElement('button'); btn.id = 'arGo'; btn.type = 'button';
      btn.innerHTML = 'Put the forest on your table<small>experimental (AR) \u00b7 build ' + VER + '</small>';
      btn.addEventListener('click', function(e){ e.stopPropagation(); start('table'); });
      bar.appendChild(btn);
      ['gage', 'token'].forEach(function(id){ var b = document.createElement('button'); b.className = 'arVisit'; b.type = 'button';
        b.innerHTML = 'Visit ' + (id === 'gage' ? 'Gage' : 'Token') + '<small>life size (AR)</small>';
        b.addEventListener('click', function(e){ e.stopPropagation(); start('visit', id); }); bar.appendChild(b); vbtns.push(b); }); }
    document.body.appendChild(bar);
  }
  function say(t){ if (btn){ btn.innerHTML = t; } }
  function busy(on){ if (btn) btn.disabled = on; vbtns.forEach(function(b){ b.disabled = on; }); }
  function whenBody(f){ if (document.body) f(); else document.addEventListener('DOMContentLoaded', f); }
  navigator.xr.isSessionSupported('immersive-ar').then(function(ok){ whenBody(function(){ showButton(!!ok); }); }).catch(function(){ whenBody(function(){ showButton(false); }); });

  /* ------------------------------------------------------------------ start / stop */
  function start(mode, who){
    var K = window.__arKit; if (!K || A.on || A.session) return;
    A.mode = mode === 'visit' ? 'visit' : 'table'; A.who = who || null;
    if (A.mode === 'visit'){ var tk0 = K.CH[who] && K.CH[who].tok; if (!tk0) return; A.visitC = {x:tk0.x, z:tk0.z, y:K.G(tk0.x, tk0.z)}; }
    busy(true);
    A.K = K; try { snapshot(); } catch (e) { A.snap = null; }   // a first look at what is where, so the still things can be fused on the very first headset frame
    navigator.xr.requestSession('immersive-ar', {requiredFeatures:['local-floor'], optionalFeatures:['anchors']}).then(function(session){
      A.K = K; A.session = session; var r = K.renderer, T = K.THREE;
      try { var F = window.__forest; if (F && F.on && F.on()) F.stop(); } catch (e) {}   // a day being told stops: the table shows the forest as it is now
      A.save = {free:K.FREE.on, dir:K.DIR.on, peek:K.PEEK.on, bg:K.scene.background, cs:r.outputColorSpace, tm:r.toneMapping, ex:r.toneMappingExposure,
                near:K.camera.near, far:K.camera.far, clip:r.clippingPlanes, auto:r.xr.cameraAutoUpdate, hour:window.__hour,
                sun:{l:K.sun.shadow.camera.left, r:K.sun.shadow.camera.right, t:K.sun.shadow.camera.top, b:K.sun.shadow.camera.bottom, nb:K.sun.shadow.normalBias, au:K.sun.shadow.autoUpdate},
                lights:[], mirrors:[], grass:[], cuts:[], lit:[], ground:[], sunCast:K.sun.castShadow};
      A.cutU = {value:new T.Vector4(-1e9, 1e9, -1e9, 1e9)}; A.cutC = {value:new T.Vector4(0, 0, 1e9, 1)}; A.outMasks = new Map();
      // the page's last pass (exposure, and the yellow-orange of sunlit ground pulled back) never runs in the headset: the same grade is done inside every material instead, as the renderer's "custom tone mapping"
      A.save.chunk = T.ShaderChunk.tonemapping_pars_fragment;
      T.ShaderChunk.tonemapping_pars_fragment = A.save.chunk.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
        'vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; float L = dot(color, vec3(0.299, 0.587, 0.114)); float warm = clamp((color.r - color.b)*2.4, 0.0, 1.0)*smoothstep(0.3, 0.75, L); color = mix(color, vec3(L), 0.14 + 0.34*warm); float gex = max(color.g - max(color.r, color.b), 0.0); color = mix(color, vec3(L)*vec3(0.92, 1.0, 0.86), clamp(gex*3.0, 0.0, 0.55)); color *= 1.0 - 0.25*clamp(gex*3.0, 0.0, 1.0); vec3 hi = max(color - 0.78, 0.0); color = min(color, vec3(0.78)) + hi/(1.0 + 3.5*hi); return clamp(color, 0.0, 1.0); }');
      r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.CustomToneMapping;   // the page shows its picture ungraded-linear with an exposure; so does the table
      r.xr.setReferenceSpaceType('local-floor'); r.xr.cameraAutoUpdate = false; try { r.xr.setFramebufferScaleFactor(0.75); } catch (e) {}   // (three quarters of the headset's full resolution: a phone-class chip)
      session.addEventListener('end', stop);
      return r.xr.setSession(session).then(function(){
        K.FREE.on = true; K.DIR.on = false; K.PEEK.on = false;
        K.camera.near = 0.05; K.camera.far = 30;   // real meters, for the headset
        var sc = K.sun.shadow.camera; sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.updateProjectionMatrix(); K.sun.shadow.normalBias = 0.11; K.sun.shadow.autoUpdate = false;
        if (K.WX_LEAVES && K.WX_LEAVES.mesh){ A.save.leaves = [K.WX_LEAVES.mesh, K.WX_LEAVES.mesh.layers.mask]; K.WX_LEAVES.mesh.layers.set(31); }   // no falling leaves on the table
        K.sun.castShadow = false;   // no shadows on the table (the soft-shadow lookup is the dearest thing in every pixel)
        K.scene.traverse(function(o){
          if (o.isLight && o !== K.sun && !o.isHemisphereLight && !o.isAmbientLight){ A.save.lit.push([o, o.visible]); o.visible = false; }   // one sun (or moon) and the sky light the table; the twenty small lights are left out
          if (o.isMesh && !o.isInstancedMesh && o.material && o.material.userData && o.material.userData.proc && o.geometry){ var gg = o.geometry; if (!gg.boundingSphere) gg.computeBoundingSphere(); if (gg.boundingSphere.radius > 20){ A.save.ground.push([o, o.layers.mask]); o.layers.set(31); } }   // the wide ground (240,000 triangles, a costly coat) is left out: a light sheet of the same shape stands in for it
          if (o.isLight && o !== K.sun && o.castShadow && o.shadow){ A.save.lights.push([o, o.shadow.autoUpdate]); o.shadow.autoUpdate = false; }   // only the sun (or moon) throws shadows on the table
          if (o.isMesh && o.material && o.material.uniforms && o.material.uniforms.tDiffuse){ A.save.mirrors.push([o, o.onBeforeRender]); o.onBeforeRender = function(){}; }   // the water keeps its last reflection: no mirror passes in the headset
          if (o.isInstancedMesh && o.count > 100 && !(K.WX_LEAVES && o === K.WX_LEAVES.mesh)){ A.save.grass.push([o, o.count]); }
          if (o.isMesh && o.material && o.material.isShaderMaterial && !o.userData.arOwn && o.geometry && !o.material.userData.arCut){   // a wide custom-shader surface (the creek's water) ignores the renderer's clip planes: cut it to the square in its own shader
            var gm = o.geometry; if (!gm.boundingSphere) gm.computeBoundingSphere(); var mm = o.material, re = /void\s+main\s*\(\s*\)\s*\{/;
            if (gm.boundingSphere.radius > 20 && re.test(mm.vertexShader) && re.test(mm.fragmentShader)){ A.save.cuts.push([mm, mm.vertexShader, mm.fragmentShader]); mm.userData.arCut = true; mm.uniforms.arB = A.cutU; mm.uniforms.arC = A.cutC;
              mm.vertexShader = 'varying vec3 arW;\n' + mm.vertexShader.replace(re, function(x){ return x + ' arW = (modelMatrix*vec4(position, 1.0)).xyz;'; });
              mm.fragmentShader = 'varying vec3 arW; uniform vec4 arB; uniform vec4 arC;\n' + mm.fragmentShader.replace(re, function(x){ return x + ' if (arW.x < arB.x || arW.x > arB.y || arW.z < arB.z || arW.z > arB.w || length(arW.xz - arC.xy) > arC.z) discard;'; }); mm.needsUpdate = true; } }
        });
        A.crop = null; A.demoted = new WeakSet(); A.drifts = new WeakMap(); A.lastNow = 0; A.tier = 1; A.fpsN = 0; A.fpsT = 0; A.fps = 0; A.slow = 0; A.bake = null; A.shadowT = -99; A.chainDead = false; A.placed = false; A.grab = null; A.anchor = null; A.day = false; A.tops = A.mode === 'visit'; A.cutAt = 0;
        A.t0 = performance.now(); loadPlace(); makeCard();
        A.on = true; window.__arDraw = draw;
        r.setAnimationLoop(tick);
      });
    }).catch(function(e){ console.warn('[ar] could not start', e); if (A.session){ try { A.session.end(); } catch (x) {} } A.session = null; busy(false); if (btn){ say('Could not open AR<small>' + String(e && e.message || e).slice(0, 80) + '</small>'); } });
  }
  function stop(){
    var K = A.K; if (!K) return; var r = K.renderer, s = A.save;
    A.on = false; window.__arDraw = null;
    try { r.setAnimationLoop(null); } catch (e) {}
    unbake(); othersBack();
    if (A.card){ K.scene.remove(A.card.mesh); A.card.tex.dispose(); A.card.mesh.geometry.dispose(); A.card.mesh.material.dispose(); A.card = null; }
    if (A.skirt){ K.scene.remove(A.skirt); A.skirt.geometry.dispose(); A.skirt.material.dispose(); A.skirt = null; }
    if (A.sheet){ K.scene.remove(A.sheet); A.sheet.geometry.dispose(); A.sheet.material.dispose(); A.sheet = null; }
    if (s){
      if (s.chunk) K.THREE.ShaderChunk.tonemapping_pars_fragment = s.chunk;
      K.FREE.on = s.free; K.DIR.on = s.dir; K.PEEK.on = s.peek; K.scene.background = s.bg;
      r.outputColorSpace = s.cs; r.toneMapping = s.tm; r.toneMappingExposure = s.ex; r.clippingPlanes = s.clip; r.xr.cameraAutoUpdate = s.auto; r.xr.enabled = false;
      K.camera.near = s.near; K.camera.far = s.far; window.__hour = s.hour;
      var sc = K.sun.shadow.camera; sc.left = s.sun.l; sc.right = s.sun.r; sc.top = s.sun.t; sc.bottom = s.sun.b; sc.updateProjectionMatrix(); K.sun.shadow.normalBias = s.sun.nb; K.sun.shadow.autoUpdate = s.sun.au; K.sun.shadow.needsUpdate = true;
      s.lights.forEach(function(p){ p[0].shadow.autoUpdate = p[1]; }); s.mirrors.forEach(function(p){ p[0].onBeforeRender = p[1]; }); s.grass.forEach(function(p){ if (p[2]){ p[0].instanceMatrix.array.set(p[2]); p[0].instanceMatrix.needsUpdate = true; if (p[3] && p[0].instanceColor){ p[0].instanceColor.array.set(p[3]); p[0].instanceColor.needsUpdate = true; } } p[0].count = p[1]; });
      if (s.leaves) s.leaves[0].layers.mask = s.leaves[1];
      K.sun.castShadow = s.sunCast; s.lit.forEach(function(p){ p[0].visible = p[1]; }); s.ground.forEach(function(p){ p[0].layers.mask = p[1]; });
      s.cuts.forEach(function(p){ p[0].vertexShader = p[1]; p[0].fragmentShader = p[2]; delete p[0].uniforms.arB; delete p[0].uniforms.arC; delete p[0].userData.arCut; p[0].needsUpdate = true; });
    }
    K.camera.position.set(2.5, 1.9, -0.6); K.camera.quaternion.identity(); K.camera.scale.set(1, 1, 1); K.controls.target.set(0.15, 0.6, -5.2);
    try { K.resize(); } catch (e) {}
    A.session = null; A.save = null; A.anchor = null; A.snap = null; A.err = 0;
    busy(false); say('Put the forest on your table<small>experimental (AR) \u00b7 build ' + VER + '</small>');
    if (A.chainDead){ A.chainDead = false; requestAnimationFrame(K.frame); }   // the page's own loop stopped while the headset had the picture: start it again
  }
  function tick(time, xrFrame){
    if (!A.on || !xrFrame) return;
    A.inXR = true; A.frame = xrFrame; A.rt = A.K.renderer.getRenderTarget(); var tk0 = performance.now(); A.tDraw = 0;
    try { A.K.frame(); } catch (e) { if (!A.err){ A.err = 1; console.error('[ar] frame', e); } } finally { A.inXR = false; A.frame = null; }
    var all = performance.now() - tk0; A.msAll = (A.msAll || all)*0.95 + all*0.05; A.msDraw = (A.msDraw || A.tDraw)*0.95 + A.tDraw*0.05;
  }

  /* ------------------------------------------------------------------ where the table is */
  function loadPlace(){ var p = null; try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    A.place = {x:0, y:0.45, z:-0.8, yaw:0, size:(p && p.size) || 1.0}; A.stored = p; A.anchorTried = false; }
  function savePlace(){ try { localStorage.setItem(KEY, JSON.stringify({size:A.place.size, uuid:A.stored && A.stored.uuid || null})); } catch (e) {} }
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
      if (a.requestPersistentHandle) a.requestPersistentHandle().then(function(uuid){ if (old && s.deletePersistentAnchor) s.deletePersistentAnchor(old).catch(function(){}); A.stored = {size:A.place.size, uuid:uuid}; savePlace(); }).catch(function(){});
    }).catch(function(){});
  }
  function yawOf(q){ return Math.atan2(2*(q.w*q.y + q.x*q.z), 1 - 2*(q.y*q.y + q.x*q.x)); }   // heading about the vertical
  function input(dt){
    var K = A.K, f = A.frame, s = A.session, ref = K.renderer.xr.getReferenceSpace(), P = A.place; if (!ref) return;
    // first frame with a head pose: set the map down in front of the viewer, at coffee-table height, until told otherwise
    if (!A.placed){ var vp = f.getViewerPose(ref); if (vp){ var o = vp.transform.orientation, hy = yawOf(o), hp = vp.transform.position;
        if (A.mode === 'visit'){   // he stands on your floor ahead of you; you are put at a clear spot around him with a free view of his face (in front of him when that is clear)
          var sp = pickSpot();
          P.x = hp.x - Math.sin(hy)*sp.d; P.z = hp.z - Math.cos(hy)*sp.d; P.y = 0; P.yaw = hy - sp.ang; A.placed = true; }
        else { P.x = hp.x - Math.sin(hy)*0.9; P.z = hp.z - Math.cos(hy)*0.9; P.y = Math.max(0.3, Math.min(0.45, hp.y - 0.5)); P.yaw = hy; A.placed = true; restoreAnchor(); } } }
    var hands = [], st = {rx:0, ry:0};
    for (var i = 0; i < s.inputSources.length; i++){ var src = s.inputSources[i], gp = src.gamepad; if (!gp || !src.gripSpace) continue;
      var pose = f.getPose(src.gripSpace, ref); var b = gp.buttons, ax = gp.axes;
      var h = {id:src.handedness, grip:!!(b[1] && b[1].pressed), pos:pose ? pose.transform.position : null, yaw:pose ? yawOf(pose.transform.orientation) : 0};
      if (ax.length >= 4){ if (Math.abs(ax[2]) > 0.25) st.rx += ax[2]; if (Math.abs(ax[3]) > 0.25) st.ry += ax[3]; }
      var k4 = 'a' + src.handedness, k5 = 'b' + src.handedness, p4 = !!(b[4] && b[4].pressed), p5 = !!(b[5] && b[5].pressed);
      var k0 = 't' + src.handedness, p0 = !!(b[0] && b[0].pressed);
      if (p4 && !A.btn[k4]) toggleDay(); if (p5 && !A.btn[k5]){ A.cardOn = !A.cardOn; } if (p0 && !A.btn[k0] && A.mode !== 'visit') toggleTops(); A.btn[k4] = p4; A.btn[k5] = p5; A.btn[k0] = p0;
      hands.push(h); }
    var held = hands.filter(function(h){ return h.grip && h.pos; });
    var mode = held.length >= 2 ? (A.mode === 'visit' ? 1 : 2) : held.length; if (A.mode === 'visit' && held.length > 1) held = held.slice(0, 1);   // (life size cannot be resized)
    if (mode !== (A.grab ? A.grab.mode : 0) || (A.grab && mode === 1 && A.grab.id !== held[0].id)){
      if (mode === 0 && A.mode === 'visit'){ A.grab = null; }
      else if (mode === 0){ A.grab = null; savePlace(); dropAnchor(); if (A.bake && (P.size > A.bakedSize*1.6 || P.size < A.bakedSize/1.6)) A.snap = null, A.rebake = true; }
      else if (mode === 1){ var c = held[0]; A.grab = {mode:1, id:c.id, p0:{x:c.pos.x, y:c.pos.y, z:c.pos.z}, y0:c.yaw, P0:{x:P.x, y:P.y, z:P.z, yaw:P.yaw, size:P.size}}; A.anchor = null; A.anchorWant++; }
      else { var a = held[0].pos, bb = held[1].pos; A.grab = {mode:2, m0:{x:(a.x + bb.x)/2, y:(a.y + bb.y)/2, z:(a.z + bb.z)/2}, a0:Math.atan2(bb.x - a.x, bb.z - a.z), d0:Math.max(0.05, Math.hypot(bb.x - a.x, bb.z - a.z, bb.y - a.y)), P0:{x:P.x, y:P.y, z:P.z, yaw:P.yaw, size:P.size}}; A.anchor = null; A.anchorWant++; }
    }
    var g = A.grab;
    if (g && g.mode === 1){ var c1 = held[0], d = c1.yaw - g.y0, cs = Math.cos(d), sn = Math.sin(d), ox = g.P0.x - g.p0.x, oz = g.P0.z - g.p0.z;
      P.x = c1.pos.x + ox*cs + oz*sn; P.z = c1.pos.z - ox*sn + oz*cs; P.y = A.mode === 'visit' ? 0 : g.P0.y + (c1.pos.y - g.p0.y); P.yaw = g.P0.yaw + d; }
    else if (g && g.mode === 2){ var a2 = held[0].pos, b2 = held[1].pos, mx = (a2.x + b2.x)/2, my = (a2.y + b2.y)/2, mz = (a2.z + b2.z)/2;
      var sc = Math.hypot(b2.x - a2.x, b2.z - a2.z, b2.y - a2.y)/g.d0, size = Math.max(0.3, Math.min(8, g.P0.size*sc)); sc = size/g.P0.size;
      var d2 = Math.atan2(b2.x - a2.x, b2.z - a2.z) - g.a0, c2 = Math.cos(d2), s2 = Math.sin(d2), ox2 = (g.P0.x - g.m0.x)*sc, oz2 = (g.P0.z - g.m0.z)*sc;
      P.x = mx + ox2*c2 + oz2*s2; P.z = mz - ox2*s2 + oz2*c2; P.y = my + (g.P0.y - g.m0.y)*sc; P.yaw = g.P0.yaw + d2; P.size = size; }
    else {
      if (A.anchor && A.anchor.anchorSpace){ var ap = null; try { ap = f.getPose(A.anchor.anchorSpace, ref); } catch (e) {} if (ap){ P.x = ap.transform.position.x; P.y = ap.transform.position.y; P.z = ap.transform.position.z; P.yaw = yawOf(ap.transform.orientation); } }
      if (A.mode === 'visit'){   // thumbstick: left-right walks the forest around him; up-down brings him nearer or farther
        if (st.rx) P.yaw -= st.rx*dt*0.9;
        if (st.ry){ var vp2 = f.getViewerPose(ref); if (vp2){ var hp2 = vp2.transform.position, dx = P.x - hp2.x, dz = P.z - hp2.z, dd = Math.hypot(dx, dz) || 1, mv = st.ry*dt*0.8; if (dd + mv > 0.5){ P.x += dx/dd*mv; P.z += dz/dd*mv; } } } }
      else if (st.rx || st.ry){ P.yaw -= st.rx*dt*1.2; P.y = Math.max(0, Math.min(2.2, P.y - st.ry*dt*0.3)); A.anchor = null; A.anchorWant++; A.nudge = performance.now(); }
      else if (A.nudge && performance.now() - A.nudge > 600){ A.nudge = 0; savePlace(); dropAnchor(); }
    }
  }
  function toggleTops(){ A.tops = !A.tops; sides(); }
  function sides(){ var T = A.K.THREE; if (A.bake) A.bake.meshes.forEach(function(m){ var want = A.tops ? m.userData.side : T.DoubleSide; if (m.material.side !== want){ m.material.side = want; m.material.needsUpdate = true; } }); }   // cut trunks are seen from inside too
  function toggleDay(){ A.day = !A.day; window.__hour = A.day ? 13.5 : A.save.hour; window.__lfhT = 0; A.shadowT = -99; }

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
    var K = A.K, T = K.THREE, B0 = bounds(), tier = TIERS[A.tier], S = A.mode === 'visit' ? upm() : B0.span/A.place.size, rMin = A.mode === 'visit' ? 0.01 : tier.rMin*S, t0 = performance.now();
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
      var off = !isLive && r < 20 && (c.x + r < B0.x0 || c.x - r > B0.x1 || c.z + r < B0.z0 || c.z - r > B0.z1 || !inCircle(B0, c.x, c.z, r));
      var veiled = !isLive && B0.cave && r < 20 && Math.hypot(c.x - K.CAVE.x, c.z - K.CAVE.z) < 9.5;
      var tiny = !isLive && !o.isInstancedMesh && r < rMin;
      if (!off && !isLive && !o.isInstancedMesh && r >= 20){ if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(o.matrixWorld); off = box.max.x < B0.x0 || box.min.x > B0.x1 || box.max.z < B0.z0 || box.min.z > B0.z1; }   // (a wide thing wholly off the square: the sea, the cliff)
      if (off || veiled || tiny){ hidden.set(o, o.layers.mask); skipped++; return; }
      if (o.isInstancedMesh || o.isSkinnedMesh || isLive || A.demoted.has(o) || r >= 60) return;   // (the tall trunks, some 23 across, are fused too: left out, they kept the page's bark texture)
      var m = o.material; if (!m || Array.isArray(m)) return;
      if (!(m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial)) return;
      if (m.map || m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.side === T.BackSide) return;
      if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b)*m.emissiveIntensity > 0.02) return;
      if (!g.attributes.normal || (g.morphAttributes && Object.keys(g.morphAttributes).length)) return;
      if (o.layers.mask & ~3) return;   // (hair, flames and see-through cloth have layers of their own)
      var was = A.snap && A.snap.get(o); if (!was || !same(was, o.matrixWorld.elements)) return;   // it moved while we watched: stays live
      var k = m.side === T.DoubleSide ? 1 : 0; nV[k] += g.attributes.position.count; nI[k] += g.index ? g.index.count : g.attributes.position.count;
      src.push(o);
    });
    var BARK = new T.Color(0x8a7560);
    var bk = [0, 1].map(function(k){ return nV[k] ? {pos:new Float32Array(nV[k]*3), nor:new Int16Array(nV[k]*3), col:new Uint16Array(nV[k]*3), idx:new Uint32Array(nI[k]), v:0, i:0} : null; });
    var nm = new T.Matrix3(), v = new T.Vector3(), n = new T.Vector3(), mats = new Map();
    src.forEach(function(o){
      var g = o.geometry, m = o.material, k = m.side === T.DoubleSide ? 1 : 0, b = bk[k], P = g.attributes.position, N = g.attributes.normal, C = m.vertexColors ? g.attributes.color : null, e = o.matrixWorld;
      nm.getNormalMatrix(e); var flip = e.determinant() < 0, cr = m.color.r, cg = m.color.g, cb = m.color.b, base = b.v, cnt = P.count;
      if (m.userData && m.userData.proc){ cr *= PATH[0]; cg *= PATH[1]; cb *= PATH[2]; }
      else if (o.name === 'Trunk' && o.parent && o.parent.name === 'Burrow'){ cr = BARK.r; cg = BARK.g; cb = BARK.b; }   // (the outside of Token's tree: on the page its bark texture darkens a pale base color to match the other trunks)   // (paths and pads: their true color is made in the page's ground shader, their base color is near white)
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
    var meshes = [], tris = 0;
    bk.forEach(function(b, k){ if (!b || !b.i) return;
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(b.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(b.nor, 3, true)); g.setAttribute('color', new T.BufferAttribute(b.col, 3, true));
      g.setIndex(new T.BufferAttribute(b.i === b.idx.length ? b.idx : b.idx.subarray(0, b.i), 1));
      var mt = new T.MeshLambertMaterial({vertexColors:true, side:k ? T.DoubleSide : T.FrontSide}); try { K.patchRim(mt, K.WORLD_MUL); } catch (e) {} circleCut(mt);
      var me = new T.Mesh(g, mt); me.frustumCulled = false; me.castShadow = me.receiveShadow = true; me.userData.arOwn = true; me.userData.side = mt.side; me.name = 'ARBake' + k; K.scene.add(me); meshes.push(me); tris += b.i/3; });
    hidden.forEach(function(mask, o){ o.layers.set(31); });   // out of every camera's sight, without touching .visible (the page switches that itself)
    A.save.grass.forEach(function(p){ var o = p[0], im = o.instanceMatrix, ic = o.instanceColor, a = im.array;
      if (!p[2]){ p[2] = a.slice(); p[3] = ic ? ic.array.slice() : null; } else { a.set(p[2]); if (ic && p[3]) ic.array.set(p[3]); }   // (the full set is kept and put back on leaving)
      var e = o.matrixWorld.elements, keep = 0, ci = ic ? ic.itemSize : 0, pad = 1.5;
      for (var i = 0; i < p[1]; i++){ var j = i*16, lx = a[j + 12], ly = a[j + 13], lz = a[j + 14], wx = e[0]*lx + e[4]*ly + e[8]*lz + e[12], wz = e[2]*lx + e[6]*ly + e[10]*lz + e[14];
        if (wx < B0.x0 - pad || wx > B0.x1 + pad || wz < B0.z0 - pad || wz > B0.z1 + pad || !inCircle(B0, wx, wz, 0.2)) continue;
        if (keep !== i){ a.copyWithin(keep*16, j, j + 16); if (ic) ic.array.copyWithin(keep*ci, i*ci, i*ci + ci); } keep++; }
      im.needsUpdate = true; if (ic) ic.needsUpdate = true; o.count = Math.max(0, Math.round(keep*(A.mode === 'visit' ? 1 : tier.grass))); });   // plants in clumps (instanced): only those standing on the square
    A.bake = {meshes:meshes, hidden:hidden, mats:mats, n:src.length, tris:Math.round(tris), skipped:skipped, ms:Math.round(performance.now() - t0)};
    A.bakedSize = A.place.size; A.lastBake = performance.now(); A.rebake = false; A.shadowT = -99; A.fpsN = 0; A.fpsT = 0; A.lastNow = 0;
    sides(); if (A.mode === 'visit'){ if (A.skirt){ K.scene.remove(A.skirt); A.skirt.geometry.dispose(); A.skirt.material.dispose(); A.skirt = null; } } else buildSkirt(B0); buildSheet(B0);
  }
  function drift(){   // has anything we fused since moved, appeared or gone? then it becomes live and the rest is fused again
    var B = A.bake, K = A.K, bad = 0; if (!B) return;
    B.mats.forEach(function(e, o){ if (!effVisible(o, K.scene) || !same(e, o.matrixWorld.elements)){ var n = (A.drifts.get(o) || 0) + 1; A.drifts.set(o, n); if (n >= 3) A.demoted.add(o); bad++; if (A.dbg) A.dbg.push([o.name, o.parent && o.parent.name, o.layers.mask, effVisible(o, K.scene), o.userData.srcName || '', (function(){ var d = 0; for (var i = 0; i < 16; i++) d = Math.max(d, Math.abs(e[i] - o.matrixWorld.elements[i])); return +d.toFixed(4); })(), o.geometry.boundingSphere ? +o.geometry.boundingSphere.radius.toFixed(2) : 0, +o.matrixWorld.elements[12].toFixed(1), +o.matrixWorld.elements[14].toFixed(1)]); } });
    if (bad){ A.rebake = true; }
  }
  /* the ground itself: a light sheet over the square, shaped by the page's own height function, a little darker and cooler down in the creek bed */
  function buildSheet(B0){
    var K = A.K, T = K.THREE; if (A.sheet){ K.scene.remove(A.sheet); A.sheet.geometry.dispose(); A.sheet.material.dispose(); A.sheet = null; }
    var n = A.mode === 'visit' ? 90 : Math.max(40, Math.min(150, Math.round(B0.span/0.32))), pos = new Float32Array((n + 1)*(n + 1)*3), col = new Float32Array((n + 1)*(n + 1)*3), idx = new Uint32Array(n*n*6), k = 0, q = 0;
    for (var j = 0; j <= n; j++) for (var i = 0; i <= n; i++){ var x = B0.x0 + (B0.x1 - B0.x0)*i/n, z = B0.z0 + (B0.z1 - B0.z0)*j/n, y = K.G(x, z);
      var h = Math.sin(x*12.9898 + z*78.233)*43758.5453; h = h - Math.floor(h); var v = 0.9 + 0.2*h, wet = Math.max(0, Math.min(1, (-0.35 - y)/0.5));
      pos[k] = x; pos[k + 1] = y - 0.03; pos[k + 2] = z; col[k] = EARTH[0]*v*(1 - 0.45*wet); col[k + 1] = EARTH[1]*v*(1 - 0.38*wet); col[k + 2] = EARTH[2]*v*(1 - 0.25*wet); k += 3; }
    for (var j2 = 0; j2 < n; j2++) for (var i2 = 0; i2 < n; i2++){ var a = j2*(n + 1) + i2, b = a + 1, c = a + n + 1, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); g.computeVertexNormals();
    var gm = new T.MeshLambertMaterial({vertexColors:true}); circleCut(gm); var m = new T.Mesh(g, gm); m.userData.arOwn = true; m.frustumCulled = false; m.name = 'ARGround'; K.scene.add(m); A.sheet = m;
  }
  /* the cut edge of the ground: a low wall of earth around the square, so the model reads as a slab and not as a floating sheet */
  function buildSkirt(B0){
    var K = A.K, T = K.THREE; if (A.skirt){ K.scene.remove(A.skirt); A.skirt.geometry.dispose(); A.skirt.material.dispose(); A.skirt = null; }
    var pts = [], e = 0.03, st = 0.5, x, z;
    for (x = B0.x0; x <= B0.x1; x += st) pts.push([x, B0.z0 + e]); for (z = B0.z0; z <= B0.z1; z += st) pts.push([B0.x1 - e, z]);
    for (x = B0.x1; x >= B0.x0; x -= st) pts.push([x, B0.z1 - e]); for (z = B0.z1; z >= B0.z0; z -= st) pts.push([B0.x0 + e, z]);
    var pos = [], idx = [];
    pts.forEach(function(p, i){ var px = Math.max(B0.x0 + e, Math.min(B0.x1 - e, p[0])), pz = Math.max(B0.z0 + e, Math.min(B0.z1 - e, p[1])), y = Math.max(YB + 0.02, K.G(px, pz) - 0.02); pos.push(px, y, pz, px, YB + 0.02, pz);
      if (i){ var a = (i - 1)*2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    var m = new T.Mesh(g, new T.MeshLambertMaterial({color:0x3b2d22, side:T.DoubleSide})); m.userData.arOwn = true; m.frustumCulled = false; m.name = 'ARSkirt'; K.scene.add(m); A.skirt = m;
  }

  /* ------------------------------------------------------------------ the card (controls + frame rate) */
  function makeCard(){
    var K = A.K, T = K.THREE, c = document.createElement('canvas'); c.width = 768; c.height = 432;
    var tex = new T.CanvasTexture(c); tex.colorSpace = T.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
    var mat = new T.ShaderMaterial({uniforms:{map:{value:tex}}, transparent:true, depthWrite:false, side:T.DoubleSide,
      vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
      fragmentShader:'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }'});
    var mesh = new T.Mesh(new T.PlaneGeometry(1, 432/768), mat); mesh.userData.arOwn = true; mesh.frustumCulled = false; mesh.renderOrder = 999; mesh.name = 'ARCard'; K.scene.add(mesh);
    A.card = {c:c, tex:tex, mesh:mesh, at:0}; drawCard();
  }
  function drawCard(){
    var C = A.card; if (!C) return; var g = C.c.getContext('2d'), W = C.c.width, H = C.c.height;
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(30,25,22,0.86)'; var r = 28; g.beginPath(); g.moveTo(r, 0); g.arcTo(W, 0, W, H, r); g.arcTo(W, H, 0, H, r); g.arcTo(0, H, 0, 0, r); g.arcTo(0, 0, W, 0, r); g.fill();
    var V = A.mode === 'visit', nm = A.who === 'gage' ? 'Gage' : 'Token';
    g.fillStyle = '#efe6d6'; g.font = '700 34px system-ui, sans-serif'; g.fillText(V ? 'With ' + nm + ', life size' : "Token's Forest, on your table", 34, 58); g.font = '500 21px system-ui, sans-serif'; g.fillStyle = 'rgba(239,230,214,0.6)'; g.fillText('build ' + VER, W - 120, 56); g.fillStyle = '#efe6d6';
    g.font = '500 25px system-ui, sans-serif'; var L = V ? [['Walk', 'the patch around him is yours to walk'], ['Hold one grip', 'move the forest, turn with your wrist'], ['Thumbstick', 'circle him, step nearer or back'], ['A or X', A.day ? 'back to the real hour' : 'daylight preview'], ['B or Y', 'hide this card']] : [['Hold one grip', 'move it, turn with your wrist'], ['Hold both grips', 'pull apart to resize'], ['Thumbstick', 'turn, raise or lower'], ['A or X', A.day ? 'back to the real hour' : 'daylight preview'], ['Trigger', A.tops ? 'cut the trees low' : 'show the treetops'], ['B or Y', 'hide this card']];
    L.forEach(function(l, i){ var y = 106 + i*42; g.fillStyle = '#e9b866'; g.fillText(l[0], 34, y); g.fillStyle = '#efe6d6'; g.fillText(l[1], 270, y); });
    g.font = '500 21px system-ui, sans-serif'; g.fillStyle = 'rgba(239,230,214,0.75)';
    var B = A.bake, P = A.place;
    g.fillText((A.fps ? Math.round(A.fps) + ' frames a second' : 'measuring') + ' · detail ' + ['full', 'normal', 'low'][A.tier] + ' · ' + (V ? 'Gage stands 5 ft 3 in' : (P ? Math.round(P.size*39.37) + ' in across' : '')) + (B ? '' : ' · preparing the forest…'), 34, H - 58);
    g.fillText('work each frame: ' + (A.msAll ? A.msAll.toFixed(1) : '?') + ' ms (drawing ' + (A.msDraw ? A.msDraw.toFixed(1) : '?') + ', the page ' + (A.msAll ? Math.max(0, A.msAll - A.msDraw).toFixed(1) : '?') + ')', 34, H - 26);
    C.tex.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ each frame */
  var planes = null, _p = null, _q = null, _s = null, _qy = null, _Y = null;
  function draw(dt, t, dayAmt){
    if (!A.on) return false;
    if (!A.inXR){ A.chainDead = true; return true; }   // the page's own loop: let it rest while the headset has the picture
    var K = A.K, T = K.THREE, r = K.renderer, P = A.place, now = performance.now();
    if (!_p){ _p = new T.Vector3(); _q = new T.Quaternion(); _s = new T.Vector3(1, 1, 1); _qy = new T.Quaternion(); _Y = new T.Vector3(0, 1, 0); planes = [0, 1, 2, 3, 4, 5].map(function(){ return new T.Plane(); }); }
    input(Math.min(0.1, dt));
    var V = A.mode === 'visit', B0 = bounds(), S = V ? upm() : B0.span/P.size;
    if (V) othersOut();
    // fuse the still forest: watch for a second first, so anything in motion is left live
    if (!A.snap){ snapshot(); }
    else if ((!A.bake || A.rebake) && !A.grab && now - A.snapAt > 500 && now - A.lastBake > 4000){ if (A.rebake && A.bake){ unbake(); snapshot(); A.rebake = true; A.lastBake = now - 3000; } else { try { bake(); } catch (e) { console.error('[ar] bake', e); A.bake = {meshes:[], hidden:new Map(), mats:new Map(), n:0, tris:0, skipped:0, ms:0}; A.rebake = false; } } }
    else if (A.bake && now - A.lastCheck > (V ? 800 : 2500)){ A.lastCheck = now; drift(); if (!A.grab && (V ? followCheck() : cropCheck())){ A.rebake = true; B0 = bounds(); } if (A.rebake){ A.lastBake = Math.min(A.lastBake, now - 1000); } }
    // frame rate, and stepping the detail down if the headset cannot keep up
    A.fpsN++; A.fpsT += A.lastNow ? (now - A.lastNow)/1000 : 0; A.lastNow = now;
    if (A.fpsT > 2){ A.fps = A.fpsN/A.fpsT; A.fpsN = 0; A.fpsT = 0;
      if (A.bake && !A.rebake && !A.grab && now - A.lastBake > 5000){ if (A.fps < 30) A.slow++; else A.slow = 0; if (A.slow >= 2 && A.tier < 2 && !FIX){ A.tier++; A.slow = 0; A.snap = null; A.rebake = true; } } }
    if (A.card && now - A.card.at > 1000){ A.card.at = now; drawCard(); }
    // the page's own camera tricks stay out of it
    K.OCC.a.value.set(0, -999, 0); K.OCC.b.value.set(0, -999, 0);
    K.scene.background = null; r.toneMappingExposure = K.post.uniforms.expo.value;
    for (var li = 0; li < A.save.lit.length; li++) A.save.lit[li][0].visible = false;
    // one light throws shadows over the whole table, refreshed now and then (the forest is still; only two small figures move)
    var sd = K.sunDir; K.sun.position.set(B0.cx + sd.x*90, sd.y*90, B0.cz + sd.z*90); K.sun.target.position.set(B0.cx, 0, B0.cz); K.sun.target.updateMatrixWorld();
    if (t - A.shadowT > TIERS[A.tier].shadowEvery || t < A.shadowT){ A.shadowT = t; K.sun.shadow.needsUpdate = true; }
    // the square of ground that is shown
    planes[0].set(_p.set(1, 0, 0), -B0.x0); planes[1].set(_p.set(-1, 0, 0), B0.x1); planes[2].set(_p.set(0, 0, 1), -B0.z0); planes[3].set(_p.set(0, 0, -1), B0.z1); planes[4].set(_p.set(0, 1, 0), -(V ? B0.yb - 3 : YB)); planes[5].set(_p.set(0, -1, 0), A.tops ? 500 : YTOP);
    r.clippingPlanes = planes; A.cutU.value.set(B0.x0, B0.x1, B0.z0, B0.z1); A.cutC.value.set(B0.cx, B0.cz, B0.R || 1e9, (B0.R || 0)*0.18);
    // the viewer as a giant: every eye's position times S, turned to the map; the view itself stays rigid
    r.setRenderTarget(A.rt); r.xr.enabled = true; r.xr.updateCamera(K.camera);
    var xc = r.xr.getCamera(), cams = [xc].concat(xc.cameras); _qy.setFromAxisAngle(_Y, -P.yaw);
    for (var i = 0; i < cams.length; i++){ var c = cams[i]; c.matrixWorld.decompose(_p, _q, _s);
      _p.set(_p.x - P.x, _p.y - P.y, _p.z - P.z).applyQuaternion(_qy).multiplyScalar(S); _p.x += B0.cx; _p.y += B0.yb; _p.z += B0.cz; _q.premultiply(_qy);
      c.matrixWorld.compose(_p, _q, _s.set(1, 1, 1)); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      c.projectionMatrix.elements[14] *= S; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    xc.matrixWorld.decompose(K.camera.position, K.camera.quaternion, K.camera.scale); K.camera.updateMatrixWorld(true);
    // the card stands at the far edge of the map, facing the viewer
    if (A.card){ var m = A.card.mesh; m.visible = A.cardOn; if (A.cardOn && V){ var w2 = 0.5*S, vx = K.camera.position.x - B0.cx, vz = K.camera.position.z - B0.cz, vd = Math.hypot(vx, vz) || 1;   // beside him, a little to your left, at eye height
        m.position.set(B0.cx - vz/vd*1.1*S, B0.yb + 1.35*S, B0.cz + vx/vd*1.1*S); m.scale.set(w2, w2, w2); }
      else if (A.cardOn){ var w = 0.42*S, back = P.size*0.5 + 0.06;
        m.position.set(B0.cx, YB + (0.22 + 0.42*432/768/2)*S, B0.cz - back*S); m.scale.set(w, w, w); }
      if (A.cardOn){
        m.rotation.set(0, Math.atan2(K.camera.position.x - m.position.x, K.camera.position.z - m.position.z), 0); } }
    if (V && (now - A.cutAt < 650 || !A.bake)){ A.empty = A.empty || new T.Scene(); var td1 = performance.now(); try { r.render(A.empty, K.camera); } finally { r.xr.enabled = false; } A.tDraw = performance.now() - td1; return true; }   // a cut: only your room for a moment, then the patch fades in around him
    var td0 = performance.now(); try { r.render(K.scene, K.camera); } finally { r.xr.enabled = false; } A.tDraw = performance.now() - td0;
    A.info = {calls:r.info.render.calls, tris:r.info.render.triangles};
    return true;
  }
  A.toggleDay = toggleDay; A.toggleTops = toggleTops; A.start = start;
  window.__ar = A;   // (for looking at it from the console)
})();

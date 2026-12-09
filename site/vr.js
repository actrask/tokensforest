/* Token's Forest, the Quest 3 version (vr.js). Started 12-08 from the page's own scene (Cam: "write the VR version of Token's Forest optimized and taking full advantage of effects
   with the quest 3. Start with the current iPad/desktop version"). The headset shell (session, controls, talking, Gage's day) is ar.js; everything about how the forest is DRAWN on a Quest 3 lives here:
   light surfaces carrying the page's colors and surface pictures, the painted ground, lamp light, sun shadows, halos, and the self-test that measures the headset. ar.js calls window.__vr. */
(function(){ 'use strict';
  var A = null, VER = '', Q3 = false;
  /* (5.26, Cam 12-07: the page look ran "well below 25fps" and he could not read the numbers) the headset finds the slow part itself. Once per build, a few seconds after the forest is ready,
     it runs six setups for four seconds each, keeps the richest one that holds 60 frames a second, writes every result into the log and sends it. #arbench runs it again. */
  /* (5.27) the first test (log 3XJEDR) showed the page's surface shaders are the cost: 21 fps with shadows and lamps off, 87 with plain surfaces. This round measures which part of them,
     and tries a first set of light surfaces: the same colors, pictures and lights, computed the cheap way. Columns: name, surfaces (0 page, 1 light), ground (0 page, 1 light, 2 hidden),
     environment light, page patches stripped, sun shadows, lamps, usable (0 = measuring only). */
  var NB = [['lamps and sun shadows', 1, 1, 1, 0, 1, 1, 1, 0], ['lamps and sun shadows (second reading)', 1, 1, 1, 0, 1, 1, 1, 0], ['lamps, no sun shadows', 1, 1, 1, 0, 0, 1, 1, 0], ['no lamps, no shadows (measuring only)', 1, 1, 1, 0, 0, 0, 0, 0]]   /* (6.1: no softening at the edges of the view: over USB, 0, 0.25 and 0.6 all gave 83-84 fps; the graphics chip is not the limit) */, NBKEY = 'forestVR2';
  /* (5.29) log PGR5EK: shadows are nearly free now, lamps are the cost (66 fps without, about 43 with): each lamp was worked out for every pixel of every leaf and blade, hidden ones too.
     Lamp light on the light surfaces is now worked out at the corners of each shape and blended across it; only the ground, where the pool of light shows, still does it per pixel. The real lamps are switched off for these surfaces. */
  var LAMP_U = null, LAMP_N = 6, LAMP_GLSL = 'uniform vec3 lampP[6]; uniform vec3 lampC[6]; uniform vec2 lampD[6];\n',
      LAMP_AT = 'float at = 1.0/max(pow(d, lampD[i].y), 0.01); if (lampD[i].x > 0.0){ float q = d/lampD[i].x; q = clamp(1.0 - q*q*q*q, 0.0, 1.0); at *= q*q; }';
  function lampU(){ if (!LAMP_U){ var T = A.K.THREE; var mk = function(C){ var a = []; for (var i = 0; i < LAMP_N; i++) a.push(new C()); return a; }; LAMP_U = {lampP:{value:mk(T.Vector3)}, lampC:{value:mk(T.Vector3)}, lampD:{value:mk(T.Vector2)}}; } return LAMP_U; }
  function lampIn(sh){ sh.vertexShader = LAMP_GLSL + 'varying vec3 vLamp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n { vLamp = vec3(0.0); vec3 nV = normalize(transformedNormal);\n for (int i = 0; i < 6; i++){ vec3 lv = (viewMatrix * vec4(lampP[i], 1.0)).xyz - mvPosition.xyz; float d = length(lv); float nl = dot(nV, lv/max(d, 1e-4));\n#ifdef DOUBLE_SIDED\n nl = abs(nl)*0.85;\n#else\n nl = max(nl, 0.0);\n#endif\n ' + LAMP_AT + ' vLamp += lampC[i]*(nl*at); } }');
    sh.fragmentShader = 'varying vec3 vLamp;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse += vLamp * diffuseColor.rgb * RECIPROCAL_PI;'); }
  /* (6.2, Cam: "the fire source light doesn't illuminate Gage or any of the geo objects around it except for the ground". Counted on the headset over USB: 561 of the 592 objects drawn, the characters among them,
     carry the page's plain surfaces, and the lamp light was only written into the 26 that carry its heavy ones. Now every plain surface takes it too, added after whatever the page itself writes into that surface, and taken out again on leaving. */
  var LC_IDS = new Map();
  function lampChain(m){ if (m.__lc) return; var P = A.K.THREE.Material.prototype, U = lampU(), ownO = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), ownK = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey'), prev = m.onBeforeCompile !== P.onBeforeCompile ? m.onBeforeCompile : null, pk = m.customProgramCacheKey;
    var ps = prev ? String(prev) : '', id = LC_IDS.get(ps); if (id == null) LC_IDS.set(ps, id = LC_IDS.size); m.__lc = [m.onBeforeCompile, pk, ownO, ownK];
    m.onBeforeCompile = function(sh, r){ if (prev) prev.call(m, sh, r); if (sh.vertexShader.indexOf('#include <project_vertex>') < 0 || sh.fragmentShader.indexOf('#include <lights_fragment_end>') < 0 || sh.vertexShader.indexOf('vLamp') >= 0) return;
      sh.uniforms.lampP = U.lampP; sh.uniforms.lampC = U.lampC; sh.uniforms.lampD = U.lampD; lampIn(sh); };
    m.customProgramCacheKey = function(){ return (ownK ? pk.call(m) : '') + '|vr-lamp6-' + id; }; m.needsUpdate = true; }
  function lampSweep(on){ var lt = A.lt; if (!lt) return; var ch = lt.chained || (lt.chained = new Set());
    if (!on){ ch.forEach(function(m){ var c = m.__lc; if (!c) return; if (c[2]) m.onBeforeCompile = c[0]; else delete m.onBeforeCompile; if (c[3]) m.customProgramCacheKey = c[1]; else delete m.customProgramCacheKey; m.__lc = null; m.needsUpdate = true; }); ch.clear(); return; }
    var lites = lt.lites || (lt.lites = new Set()); lt.map.forEach(function(L){ lites.add(L); });
    A.K.scene.traverse(function(o){ if (!o.isMesh || !o.material) return; var ms = Array.isArray(o.material) ? o.material : [o.material]; for (var i = 0; i < ms.length; i++){ var m = ms[i]; if (!m || m.__lc || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial) || m === lt.gmat || lites.has(m)) continue; lampChain(m); ch.add(m); } }); }
  function vrTick(now){ if (!A || !A.natOn || !A.lt) return; var on = !!(A.nbCur && A.nbCur[1]); if (on && now > (A.lsNext || 0)){ A.lsNext = now + 3000; lampSweep(true); } }
  function lampPatch(m, ground, src){ var U = lampU(), K = A.K, set = !ground && src && src.userData && src.userData.tri, T = set && K.PBRTEX && K.PBRTEX.get(set); m.onBeforeCompile = function(sh){ sh.uniforms.lampP = U.lampP; sh.uniforms.lampC = U.lampC; sh.uniforms.lampD = U.lampD;
      if (ground){ sh.uniforms.gTex = A.lt.gU.gTex; sh.uniforms.gO = A.lt.gU.gO; sh.uniforms.gS = A.lt.gU.gS;
        sh.vertexShader = 'varying vec2 vGW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vGW = (modelMatrix * vec4(transformed, 1.0)).xz;');
        sh.fragmentShader = LAMP_GLSL + 'uniform sampler2D gTex; uniform vec2 gO; uniform float gS; varying vec2 vGW;\n' + sh.fragmentShader.replace('#include <map_fragment>', '{ vec2 guv = (vGW - gO)/gS; diffuseColor.rgb *= texture2D(gTex, vec2(guv.x, 1.0 - guv.y)).rgb; }')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n for (int i = 0; i < 6; i++){ vec3 lv = (viewMatrix * vec4(lampP[i], 1.0)).xyz + vViewPosition; float d = length(lv); float nl = max(dot(normal, lv/max(d, 1e-4)), 0.0); ' + LAMP_AT + ' reflectedLight.directDiffuse += lampC[i]*(nl*at) * diffuseColor.rgb * RECIPROCAL_PI; }'); }
      else { lampIn(sh);
        if (T && T.map){   /* (6.0) the page's own surface picture for this material (bark, wood, rock, cloth, moss, metal), laid on from three sides as the page does: three lookups a pixel in place of the page's nine */
          sh.uniforms.tA = {value:T.map}; sh.uniforms.tS = {value:1/(src.userData.triScale || (K.TRI_SCALE && K.TRI_SCALE[set]) || 1)}; sh.uniforms.tC = {value:set === 'wood' ? 1.12 : 1.0};
          sh.vertexShader = 'attribute float gv; varying float vGv; varying vec3 vTriP; varying vec3 vTriN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n { vec4 tp = vec4(transformed, 1.0); vec3 tn = objectNormal;\n#ifdef USE_INSTANCING\n tp = instanceMatrix * tp; tn = mat3(instanceMatrix) * tn;\n#endif\n vGv = gv; vTriP = (modelMatrix * tp).xyz; vTriN = normalize(mat3(modelMatrix) * tn); }');
          sh.fragmentShader = 'uniform sampler2D tA; uniform float tS, tC; varying float vGv; varying vec3 vTriP; varying vec3 vTriN;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n { vec3 w = pow(abs(normalize(vTriN)), vec3(4.0)); w /= (w.x + w.y + w.z); vec3 p = vTriP*tS; vec2 a = p.zy, c = p.xy; if (vGv > 0.5){ a = a.yx; c = c.yx; } diffuseColor.rgb *= pow(texture2D(tA, a).rgb*w.x + texture2D(tA, p.xz).rgb*w.y + texture2D(tA, c).rgb*w.z, vec3(tC)) * (1.16 + 0.3*(tC - 1.0)); }'); } } };
    m.customProgramCacheKey = function(){ return ground ? 'vr-ground6' : (T && T.map ? 'vr-lite6-tri' : 'vr-lite6'); }; }
  function lampTick(){ if (!LAMP_U) return; var U = LAMP_U, n = 0, i, L = A.save.lit, on = A.natLamps !== false, B = A.crop, c = A.lampC || (A.lampC = []), v = A.lampV || (A.lampV = new A.K.THREE.Vector3()); c.length = 0;   /* (5.30, Cam: "the camp fire doesn't light Gage and the lamps on the ground aren't casting light": the three lights nearest the middle of the patch were picked once, lit or not. Now the six brightest lit ones on the patch, picked every frame, so a fire that is lit later, or a lamp carried in, counts at once) */
    if (on && B) for (i = 0; i < L.length; i++){ var l = L[i][0]; if (!l.isPointLight || !(l.intensity > 0.03) || !l.parent) continue; l.getWorldPosition(v); if (Math.hypot(v.x - B.cx, v.z - B.cz) > B.R + 2) continue; c.push([l.intensity, l, v.x, v.y, v.z]); }
    c.sort(function(a, b){ return b[0] - a[0]; });
    for (i = 0; i < c.length && n < LAMP_N; i++, n++){ var l2 = c[i][1]; U.lampP.value[n].set(c[i][2], c[i][3], c[i][4]); U.lampC.value[n].set(l2.color.r, l2.color.g, l2.color.b).multiplyScalar(l2.intensity); U.lampD.value[n].set(l2.distance || 0, l2.decay == null ? 2 : l2.decay); }
    for (; n < LAMP_N; n++) U.lampC.value[n].set(0, 0, 0); }
  /* (5.28) log VT6KTN: the page's ground is the big cost (15 fps with it, 62 with it hidden; light surfaces 22 with the page ground, 84 with a plain one). So the page's ground is painted once,
     from straight above, into a picture, and the headset's ground shows that picture: the same soil, paths and leaf litter for the price of one lookup. Painted again when the patch moves or changes size. */
  function groundBake(){ var K = A.K, T = K.THREE, r = K.renderer, B = A.crop, lt = A.lt; if (!B || !lt) return false; var key = B.cx.toFixed(2) + '|' + B.cz.toFixed(2) + '|' + B.R.toFixed(2); if (lt.gKey === key) return true;
    var t0 = performance.now(), N = Q3 ? 4096 : 2048, Rr = B.R + 0.6, LYR = 29, ms = [];
    K.scene.traverse(function(o){ if (!o.isMesh) return; var orig = lt.save.get(o) || o.material, arr = Array.isArray(orig) ? orig : [orig]; if (arr.some(function(m){ return m && m.userData && m.userData.proc; })) ms.push([o, o.material, o.layers.mask, o.visible, orig]); });
    if (!ms.length) return false;
    if (!lt.gRT){ lt.gRT = new T.WebGLRenderTarget(N, N, {depthBuffer:true, generateMipmaps:true, minFilter:T.LinearMipmapLinearFilter, magFilter:T.LinearFilter}); lt.gRT.texture.colorSpace = T.SRGBColorSpace; lt.gRT.texture.anisotropy = 4;
      lt.gU = {gTex:{value:lt.gRT.texture}, gO:{value:new T.Vector2()}, gS:{value:1}}; lt.gAmb = new T.AmbientLight(0xffffff, Math.PI); lt.gAmb.layers.set(LYR); lt.gCam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 400); lt.gCam.layers.set(LYR);
      lt.gmat = new T.MeshLambertMaterial({color:0xffffff}); lt.gmat.name = 'ground (painted)';
      lampPatch(lt.gmat, true); }
    var cam = lt.gCam; cam.left = -Rr; cam.right = Rr; cam.top = Rr; cam.bottom = -Rr; cam.position.set(B.cx, (B.yb || 0) + 120, B.cz); cam.up.set(0, 0, -1); cam.lookAt(B.cx, (B.yb || 0), B.cz); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    ms.forEach(function(x){ x[0].material = x[4]; x[0].visible = true; x[0].layers.enable(LYR); });
    var sv = {env:K.scene.environment, fog:K.scene.fog, bg:K.scene.background, om:K.scene.overrideMaterial, xe:r.xr.enabled, rt:r.getRenderTarget(), au:r.shadowMap.autoUpdate, cc:r.getClearColor(new T.Color()), ca:r.getClearAlpha()};
    K.scene.environment = null; K.scene.fog = null; K.scene.background = null; K.scene.overrideMaterial = null; K.scene.add(lt.gAmb); r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    try { r.setRenderTarget(lt.gRT); r.setClearColor(0x4a4034, 1); r.clear(); r.render(K.scene, cam); } catch (e) { console.error('[ar] ground paint', e); }
    r.setRenderTarget(sv.rt); r.setClearColor(sv.cc, sv.ca); r.xr.enabled = sv.xe; r.shadowMap.autoUpdate = sv.au; K.scene.remove(lt.gAmb); K.scene.environment = sv.env; K.scene.fog = sv.fog; K.scene.background = sv.bg; K.scene.overrideMaterial = sv.om;
    ms.forEach(function(x){ x[0].material = x[1]; x[0].visible = x[3]; x[0].layers.mask = x[2]; });
    lt.gU.gO.value.set(B.cx - Rr, B.cz - Rr); lt.gU.gS.value = Rr*2; lt.gKey = key; window.__ev && window.__ev('ar', 'ground painted ' + N + ' px, ' + ms.length + ' pieces, ' + Math.round(performance.now() - t0) + ' ms'); return true; }
  /* (5.28, Cam: "add a bloom effect to any source illumination keeping the intensity in mind") a soft halo at every lamp, lantern and fire on the patch, in the light's own color, larger and brighter the stronger the light is, flickering with it */
  function glowTick(){ var K = A.K, T = K.THREE, G = A.glow; if (!G){ var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.1, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.36)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      G = A.glow = {tex:new T.CanvasTexture(c), list:[], grp:new T.Group(), v:new T.Vector3()}; G.grp.name = 'ar glows'; K.scene.add(G.grp);
      A.save.lit.forEach(function(p){ var L = p[0]; if (!(L.isPointLight || L.isSpotLight)) return; var sp = new T.Sprite(new T.SpriteMaterial({map:G.tex, blending:T.AdditiveBlending, depthWrite:false, transparent:true, fog:false, toneMapped:false})); sp.layers.mask = K.camera.layers.mask; sp.renderOrder = 50; G.grp.add(sp); G.list.push([sp, p]); }); }
    var B = A.crop, S = 1; for (var i = 0; i < G.list.length; i++){ var sp = G.list[i][0], p = G.list[i][1], L = p[0], I = L.intensity, on = !!(B && I > 0.03 && L.parent); if (on){ L.getWorldPosition(G.v); on = Math.hypot(G.v.x - B.cx, G.v.z - B.cz) < B.R + 0.5; }
      sp.visible = on; if (!on) continue; var k = Math.sqrt(Math.min(I, 60)), sc = Math.min(2.2, 0.3 + 0.34*k), cp = K.camera.position, dx = cp.x - G.v.x, dy = cp.y - G.v.y, dz = cp.z - G.v.z, dl = Math.hypot(dx, dy, dz) || 1, off = Math.min(0.22, dl*0.4);   /* (5.30: the halo stands a hand in front of its source, toward you, so the lantern's own body does not hide its bright middle; and it is stronger, the post lantern showed none) */
      sp.position.set(G.v.x + dx/dl*off, G.v.y + dy/dl*off, G.v.z + dz/dl*off); sp.scale.set(sc, sc, 1); sp.material.color.copy(L.color); sp.material.opacity = Math.min(1, 0.42 + 0.22*k); } }
  function liteOf(m){ if (m.userData && m.userData.proc && A.lt.gmat && A.lt.gKey) return A.lt.gmat; var L = A.lt.map.get(m); if (L) return L; var T = A.K.THREE;
    L = new T.MeshLambertMaterial({color:m.color ? m.color.clone() : 0xffffff, map:m.map || null, vertexColors:m.vertexColors, side:m.side, transparent:m.transparent, opacity:m.opacity, alphaTest:m.alphaTest, alphaMap:m.alphaMap || null,
      emissive:m.emissive ? m.emissive.clone() : 0x000000, emissiveMap:m.emissiveMap || null, emissiveIntensity:m.emissiveIntensity, flatShading:m.flatShading, depthWrite:m.depthWrite, depthTest:m.depthTest, fog:m.fog, name:(m.name || '') + ' (light)'});
    L.visible = m.visible; lampPatch(L, false, m); A.lt.map.set(m, L); return L; }
  function liteSet(objOn, ground){ var K = A.K, lt = A.lt = A.lt || {map:new Map(), save:new Map(), gv:new Map(), std:new Set()};
    K.scene.traverse(function(o){ if (!o.isMesh || !o.material) return; var orig = lt.save.get(o) || o.material, arr = Array.isArray(orig), ms = arr ? orig : [orig], isG = false, ch = false;
      var out = ms.map(function(m){ if (!m || !m.isMeshStandardMaterial) return m; lt.std.add(m); var g = !!(m.userData && m.userData.proc); if (g) isG = true; var want = g ? ground === 1 : objOn; if (want){ ch = true; return liteOf(m); } return m; });
      if (ch){ if (!lt.save.has(o)) lt.save.set(o, orig); o.material = arr ? out : out[0]; } else if (lt.save.has(o)){ o.material = orig; lt.save.delete(o); }
      if (isG){ if (ground === 2){ if (!lt.gv.has(o)){ lt.gv.set(o, o.visible); o.visible = false; } } else if (lt.gv.has(o)){ o.visible = lt.gv.get(o); lt.gv.delete(o); } } });
    if (objOn || ground === 1){ if (!lt.amb){ lt.amb = new K.THREE.AmbientLight(0xffffff, 0.45); lt.amb.layers.mask = -1; } if (!lt.amb.parent) K.scene.add(lt.amb); } else if (lt.amb && lt.amb.parent) K.scene.remove(lt.amb); }   /* (the light surfaces take no environment light, so a plain fill stands in for it) */
  function stripSet(on){ var lt = A.lt, P = A.K.THREE.Material.prototype; if (!lt) return; lt.std.forEach(function(m){
      if (on && !m.__st){ m.__st = [m.onBeforeCompile, m.customProgramCacheKey]; m.onBeforeCompile = P.onBeforeCompile; m.customProgramCacheKey = function(){ return 'ar-strip'; }; m.needsUpdate = true; }
      else if (!on && m.__st){ m.onBeforeCompile = m.__st[0]; m.customProgramCacheKey = m.__st[1]; m.__st = null; m.needsUpdate = true; } }); }
  function nbApply(c){ var K = A.K, T = K.THREE; A.lt = A.lt || {map:new Map(), save:new Map(), gv:new Map(), std:new Set()}; if (c[2] === 1) groundBake();
    if (window.__btAll) window.__btAll(false);   /* (6.2: the page's joined objects are parted before surfaces are swapped, and join again by themselves) */
    liteSet(!!c[1], c[2]); lampSweep(!!c[1]); stripSet(!!c[4]);
    if (A.envSave === undefined) A.envSave = K.scene.environment; K.scene.environment = c[3] ? A.envSave : null;
    K.sun.castShadow = !!c[5]; if (c[5]) K.sun.shadow.needsUpdate = true; A.natLamps = !!c[6]; A.test = 0; A.nbCur = c; if (c[8] != null && !/[#&]arfov=/.test(location.hash)){ try { K.renderer.xr.setFoveation(c[8]); A.fov = c[8]; } catch (e) {} }
    var sh = K.sun.shadow; if (c[1] && !A.radSave){ A.radSave = [sh.radius]; Object.defineProperty(sh, 'radius', {get:function(){ return 1; }, set:function(v){ A.radSave[0] = v; }, configurable:true}); }   /* (light surfaces: the sun's and moon's shadows take the plain filter, a few lookups, in place of the page's soft-shadow search at night) */
    else if (!c[1] && A.radSave){ delete sh.radius; sh.radius = A.radSave[0]; A.radSave = null; } }
  function nbOff(){ try { if (A.radSave){ delete A.K.sun.shadow.radius; A.K.sun.shadow.radius = A.radSave[0]; A.radSave = null; } if (A.glow){ A.K.scene.remove(A.glow.grp); A.glow.list.forEach(function(x){ x[0].material.dispose(); }); A.glow.tex.dispose(); A.glow = null; } if (!A.lt) return; if (A.lt.gRT) A.lt.gRT.dispose(); liteSet(false, 0); stripSet(false); if (A.envSave !== undefined){ A.K.scene.environment = A.envSave; A.envSave = undefined; } A.lt.map.forEach(function(L){ L.dispose(); }); A.lt = null; } catch (e) {} }
  function natBench(now){ var nb = A.nb; if (!nb){ nb = A.nb = {i:-1, res:[], done:false}; var sv = null; try { sv = JSON.parse(localStorage.getItem(NBKEY) || 'null'); } catch (e) {}
      var fp = /[#&]arpick=(\d)/.exec(location.hash); if (fp && NB[+fp[1]]) nb.saved = {pick:+fp[1], fps:'not'};   /* (#arpick=0..7 uses one setup without measuring) */
      else if (sv && sv.v === VER && NB[sv.pick] && !/[#&]arbench/.test(location.hash)){ nb.saved = sv; } return; }
    if (A.lt && A.lt.amb){ if (A.lt.hemi === undefined){ A.lt.hemi = null; A.K.scene.traverse(function(o){ if (o.isHemisphereLight && !A.lt.hemi) A.lt.hemi = o; }); } if (A.lt.hemi){ A.lt.amb.intensity = 0.3*A.lt.hemi.intensity/1.25; A.lt.amb.color.copy(A.lt.hemi.color); } }   /* (the fill goes with the sky's own light through the day) */
    if (nb.done || !A.bake || A.rebake || A.grab || now - A.lastBake < 4000) return;
    if (nb.saved){ nbApply(NB[nb.saved.pick]); nb.done = true; A.nbMsg = 'Using: ' + NB[nb.saved.pick][0] + ' (' + nb.saved.fps + ' fps when measured)'; return; }
    if (nb.i < 0 || now - nb.t0 > (nb.i === 0 ? 11000 : 5500)){
      if (nb.i >= 0){ var fps = nb.n/Math.max(0.001, (now - nb.t1)/1000); nb.res.push([NB[nb.i][0], Math.round(fps), A.msAll ? +A.msAll.toFixed(1) : null]); window.__ev && window.__ev('ar', 'bench ' + NB[nb.i][0] + ': ' + Math.round(fps) + ' fps' + (A.msAll ? ', processor ' + A.msAll.toFixed(1) + ' ms' : '')); }
      nb.i++;
      if (nb.i >= NB.length){ var f = function(i){ return nb.res[i][1]; }, pick = f(0) >= 70 ? 0 : f(1) >= 70 ? 1 : f(2) >= 70 ? 2 : (f(1) > f(0) + 3 ? (f(2) > f(1) + 8 ? 2 : 1) : (f(2) > f(0) + 8 ? 2 : 0));   /* (the first that holds 70; if none does, shadows are given up only for a clear gain; lamps always stay) */
        nbApply(NB[pick]); nb.done = true; try { localStorage.setItem(NBKEY, JSON.stringify({v:VER, pick:pick, fps:nb.res[pick][1], res:nb.res})); } catch (e) {}
        window.__ev && window.__ev('ar', 'bench done: using ' + NB[pick][0] + ' at ' + nb.res[pick][1] + ' fps; ' + JSON.stringify(nb.res));
        A.nbMsg = 'Measured. Using: ' + NB[pick][0] + ', ' + nb.res[pick][1] + ' fps'; A.cardOn = true; A.cardSet = false;
        if (window.__sendLog) try { window.__sendLog(function(h){ var m = /<b[^>]*>([A-Z0-9]{4,8})<\/b>/.exec(String(h)); if (m) A.nbMsg += ' · log ' + m[1]; }); } catch (e) {}
        return; }
      nbApply(NB[nb.i]); nb.t0 = now; nb.t1 = 0; nb.n = 0; A.nbMsg = 'Measuring ' + (nb.i + 1) + ' of ' + NB.length + ': ' + NB[nb.i][0]; }
    else if (now - nb.t0 > (nb.i === 0 ? 8500 : 3000)){ if (!nb.t1) nb.t1 = now; else nb.n++; } }   /* (6.1: the first setup waits 8.5 s: over USB its reading of 27 fps turned out to be the ground being painted and shaders prepared, 70 ms a frame of processor)   /* (three seconds to settle: the first setup was measured while shaders were still being prepared) */

  window.__vr = {init:function(a, ver, q3){ A = a; VER = ver; Q3 = q3; LAMP_U = null; A.lsNext = 0; }, bench:natBench, off:function(){ lampSweep(false); nbOff(); }, glow:glowTick, lamps:lampTick, ground:groundBake, join:vrTick};
})();

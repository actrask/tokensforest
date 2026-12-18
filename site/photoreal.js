/* Token's Forest, public site: the camera button.
   Grabs the current frame straight from the 3D canvas (no UI), sends it to
   /api/photoreal, and shows the photoreal version with a before/after toggle. */
(function(){
  var ASPECTS = [['21:9',21/9],['16:9',16/9],['3:2',3/2],['4:3',4/3],['1:1',1],['3:4',3/4],['2:3',2/3],['9:16',9/16],['9:21',9/21]];
  var busy = false;

  var css = document.createElement('style');
  css.textContent =
    '#prShade{position:fixed;inset:0;z-index:50;background:rgba(12,10,8,.86);display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;padding:16px;box-sizing:border-box}' +
    '#prShade.on{display:flex}' +
    '#prFrame{position:relative;max-width:min(1200px,100%);max-height:calc(100dvh - 120px)}' +
    '#prFrame img{display:block;max-width:100%;max-height:calc(100dvh - 120px);border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.5)}' +
    '#prFrame.dev img{filter:grayscale(.6) brightness(.55) blur(1.5px)}' +
    '#prMsg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#f4ead8;font:600 15px/1.4 system-ui,sans-serif;text-align:center;padding:20px;text-shadow:0 1px 4px #000}' +
    '#prBar{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}' +
    '#prBar .btn{min-width:90px}' + '#prStyle{display:flex;gap:0;margin-right:10px} #prStyle .btn{min-width:84px;border-radius:0} #prStyle .btn:first-child{border-radius:999px 0 0 999px} #prStyle .btn:last-child{border-radius:0 999px 999px 0} #prStyle .btn.on{background:#f4ead8;color:#2a2420}' + '#prFrame img{cursor:pointer}' + '#prCount{color:#cbbfa8;font:13px system-ui,sans-serif;text-align:center;min-height:16px}' + '#prFrame .nav{position:absolute;top:50%;transform:translateY(-50%);color:#fff;font:600 30px system-ui;opacity:.55;pointer-events:none;text-shadow:0 1px 6px #000;padding:0 10px}' + '#prFrame .nav.l{left:0} #prFrame .nav.r{right:0}' +
    '#photoBtn{position:fixed;right:132px;bottom:16px;z-index:6;width:42px;height:42px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:opacity .6s}' +
    '#photoBtn svg{width:21px;height:21px;display:block}' +
    'body.cine #photoBtn{opacity:1;pointer-events:auto;z-index:31}' +   /* the camera stays up while a day is being watched: that is the best time to take a picture */
    '@media (max-width:640px){#photoBtn{right:120px;bottom:104px}}' +
    '#galleryBtn{position:fixed;z-index:6;width:42px;height:42px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:opacity .6s}' +
    '#galleryBtn svg{width:20px;height:20px;display:block}' +
    'body.cine #galleryBtn{opacity:0;pointer-events:none}' +
    '#prGal{position:fixed;inset:0;z-index:49;background:rgba(12,10,8,.92);display:none;flex-direction:column;padding:16px;box-sizing:border-box}' +
    '#prGal.on{display:flex} #prGal h3{color:#f4ead8;font:600 17px system-ui,sans-serif;margin:4px 4px 12px}' +
    '#prGrid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;align-content:start}' +
    '#prGrid figure{margin:0;cursor:pointer} #prGrid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;display:block;background:#222}' +
    '#prGrid figcaption{color:#cbbfa8;font:12px system-ui,sans-serif;margin-top:4px}' +
    '#prGalBar{display:flex;justify-content:center;padding-top:12px}';
  document.head.appendChild(css);

  function el(tag, attrs, html){ var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (html) e.innerHTML = html; return e; }
  var shade = el('div', {id:'prShade'});
  var frame = el('div', {id:'prFrame'}); var img = el('img', {alt:'Photo of the forest'}); var msg = el('div', {id:'prMsg'});
  frame.appendChild(img); frame.appendChild(msg);
  var navL = el('div', {'class':'nav l'}, '&#8249;'), navR = el('div', {'class':'nav r'}, '&#8250;'); frame.appendChild(navL); frame.appendChild(navR);
  var count = el('div', {id:'prCount'});
  var bar = el('div', {id:'prBar'});
  var bCompare = el('button', {'class':'btn light'}, 'Show original');
  var bSave = el('button', {'class':'btn light'}, 'Save');
  var bClose = el('button', {'class':'btn'}, 'Close');
  bar.appendChild(bCompare); bar.appendChild(bSave); bar.appendChild(bClose);
  shade.appendChild(frame); shade.appendChild(count); shade.appendChild(bar);

  var original = '', photo = '', showing = 'photo';
  var KEY = 'forestPhotos';
  function loadList(){ try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function saveList(l){ try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 300))); } catch (e) {} }
  function remember(p){ var l = loadList(); l.unshift(p); saveList(l); refreshGalleryBtn(); }
  var LIST = [], IDX = -1;
  function label(p){ if (!p) return ''; var d = new Date(p.at || Date.now()); return (p.who ? p.who.charAt(0).toUpperCase() + p.who.slice(1) + ' \u00b7 ' : '') + d.toLocaleDateString(undefined, {month:'short', day:'numeric'}) + ' ' + d.toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}); }
  function showAt(i){
    if (!LIST.length) return; IDX = (i + LIST.length) % LIST.length; var p = LIST[IDX];
    photo = p.url; original = p.original || ''; showing = 'photo'; bCompare.textContent = 'Show original';
    img.src = p.url; frame.classList.remove('dev'); msg.style.display = 'none'; setButtons();
    count.textContent = (LIST.length > 1 ? (IDX + 1) + ' / ' + LIST.length + '  \u00b7  ' : '') + label(p) + (LIST.length > 1 ? '  \u00b7  tap the photo for the next one' : '');
    navL.style.display = navR.style.display = LIST.length > 1 ? '' : 'none';
  }
  img.addEventListener('click', function(e){
    if (busy && !photo) return; if (LIST.length < 2) return;
    var r = img.getBoundingClientRect(); showAt(IDX + ((e.clientX - r.left) < r.width * 0.33 ? -1 : 1));
  });
  function absUrl(u){ return u && u.charAt(0) === '/' ? location.origin + u : u; }
  function fetchAll(){
    return fetch('/api/photos', {cache:'no-store'}).then(function(r){ return r.ok ? r.json() : {photos: []}; }).catch(function(){ return {photos: []}; })
      .then(function(j){
        var seen = {}, all = [];
        (j.photos || []).forEach(function(p){ p.url = absUrl(p.url); if (!seen[p.url]) { seen[p.url] = 1; all.push(p); } });
        loadList().forEach(function(p){ if (!seen[p.url]) { seen[p.url] = 1; all.push(p); } });
        all.sort(function(a, b){ return String(b.at || '').localeCompare(String(a.at || '')); });
        return all;
      });
  }
  function setButtons(){ bSave.style.display = photo ? '' : 'none'; bCompare.style.display = (photo && original) ? '' : 'none'; }
  bClose.onclick = function(){ shade.classList.remove('on'); var h = window.__forestCamera; if (h && h.onClose) { var f = h.onClose; h.onClose = null; f(); } };
  bCompare.onclick = function(){ showing = showing === 'photo' ? 'orig' : 'photo'; img.src = showing === 'photo' ? photo : original; bCompare.textContent = showing === 'photo' ? 'Show original' : 'Show photo'; };
  bSave.onclick = function(){
    fetch(photo).then(function(r){ return r.blob(); }).then(function(b){ var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'tokens-forest-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.jpg'; document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000); })
      .catch(function(){ window.open(photo, '_blank'); });
  };

  function txt(id){ var e = document.getElementById(id); return e ? (e.textContent || '').trim().slice(0, 160) : ''; }
  function adminHeaders(){ var h = {'Content-Type':'application/json'}; try { var k = localStorage.getItem('forestAdmin'); if (k) h['X-Forest-Admin'] = k; } catch (e) {} return h; }
/* (12-18, Cam, of a picture of Gage's empty camp that came back with Gage sawing and Token standing by: 'I wanted to see a rendering of the shot I pointed the camera at, not the perspective changed and of course not added characters'.)
     Who is really in the frame: a character counts when he is shown, in front of the lens, inside the picture's edges, and nothing stands between the lens and him (three points on him are tried: head, chest, feet; one clear line is enough).
     Sent with the frame as `seen`, so the picture is told only about those in it, or that nobody is. If this cannot be worked out it sends nothing and the picture is made the old way. */
  function seenNow(){ try { var K = window.__arKit; if (!K || !K.CH || !K.camera) return null; var T = K.THREE, cam = K.camera, out = [], ray = new T.Raycaster(), cp = new T.Vector3(); cam.getWorldPosition(cp);
      ['token', 'gage'].forEach(function(id){ var c = K.CH[id], g = c && c.group; if (!g) return; var vis = true; for (var o = g; o; o = o.parent) if (!o.visible) vis = false; if (!vis) return;
        var box = new T.Box3().setFromObject(g); if (box.isEmpty()) return; var lo = box.min.y, hi = box.max.y, cx = (box.min.x + box.max.x)/2, cz = (box.min.z + box.max.z)/2, ok = false;
        { var nt = new T.Vector3(cx, hi, cz).project(cam), nb = new T.Vector3(cx, lo, cz).project(cam); if (Math.abs(nt.y - nb.y) < 0.07) return; }   // smaller than about a thirtieth of the picture's height: too far off to be told about (the picture would make a feature of him)
        [0.85, 0.5, 0.12].forEach(function(f){ if (ok) return; var p = new T.Vector3(cx, lo + (hi - lo)*f, cz), n = p.clone().project(cam); if (n.z < -1 || n.z > 1 || Math.abs(n.x) > 1.02 || Math.abs(n.y) > 1.02) return;
          var d = p.distanceTo(cp); if (d > 90) return; ray.set(cp, p.clone().sub(cp).normalize()); ray.far = d - 0.25; ray.near = 0.05;
          var hits = ray.intersectObjects(K.scene.children, true).filter(function(h){ if (!h.object.visible || !h.object.isMesh) return false; var m = h.object.material; if (m && (m.transparent || m.visible === false || m.opacity < 0.6)) return false; for (var q = h.object; q; q = q.parent){ if (q === g) return false; if (!q.visible) return false; } return true; });
          if (!hits.length) ok = true; });
        if (ok) out.push(id); });
      return out; } catch (e) { return null; } }
  window.__seenNow = seenNow;
  function whoNow(){ var b = document.querySelector('#who button.on'); return b && b.dataset.w || ''; }

  var gal = el('div', {id:'prGal'}), galTitle = el('h3', {}, 'Your forest photos'), grid = el('div', {id:'prGrid'}), galBar = el('div', {id:'prGalBar'});
  var bGalClose = el('button', {'class':'btn'}, 'Close'); galBar.appendChild(bGalClose);
  gal.appendChild(galTitle); gal.appendChild(grid); gal.appendChild(galBar);
  bGalClose.onclick = function(){ gal.classList.remove('on'); };
  var galBtn;
  function refreshGalleryBtn(){}
  function openGallery(){
    grid.innerHTML = '<div style="color:#cbbfa8;font:14px system-ui">Loading photos\u2026</div>'; gal.classList.add('on');
    fetchAll().then(function(all){
      LIST = all; grid.innerHTML = '';
      galTitle.textContent = all.length ? 'Forest photos (' + all.length + ')' : 'No photos yet: tap the camera to take one';
      all.forEach(function(p, i){
        var f = el('figure'), im = el('img', {loading:'lazy', alt:'Forest photo'}), cap = el('figcaption');
        im.src = p.url; im.onerror = function(){ f.style.display = 'none'; };
        cap.textContent = label(p); f.appendChild(im); f.appendChild(cap);
        f.onclick = function(){ showAt(i); shade.classList.add('on'); };
        grid.appendChild(f);
      });
    });
  }

  // grab the canvas right after the page has drawn the next frame
  function grab(){
    return new Promise(function(res){
      requestAnimationFrame(function(){
        var c = document.getElementById('gl'); var w = c.width, h = c.height, s = Math.min(1, 1440 / Math.max(w, h));
        var o = document.createElement('canvas'); o.width = Math.round(w * s); o.height = Math.round(h * s);
        o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
        var r = w / h, best = ASPECTS[0]; ASPECTS.forEach(function(a){ if (Math.abs(Math.log(a[1] / r)) < Math.abs(Math.log(best[1] / r))) best = a; });
        res({data: o.toDataURL('image/jpeg', 0.9), aspect: best[0]});
      });
    });
  }

  var STYLE = 'stylized'; try { STYLE = localStorage.getItem('forestStyle') === 'realistic' ? 'realistic' : 'stylized'; } catch (e) {}
  var LAST = null, REDO = false;   // the last captured frame, so it can be re-developed in the other look
  function shoot(){
    if (busy) { shade.classList.add('on'); return; }
    grab().then(function(g){ LAST = {data: g.data, aspect: g.aspect, who: whoNow(), scene: txt('statusTxt'), clock: txt('clock'), seen: seenNow()}; develop(LAST); });
  }
  function develop(c){
    if (busy) return; busy = true; photo = ''; showing = 'photo'; bCompare.textContent = 'Show original'; setButtons(); count.textContent = ''; navL.style.display = navR.style.display = 'none';
    original = c.data; img.src = original; frame.classList.add('dev'); msg.textContent = 'Developing the ' + STYLE + ' photo\u2026 (about 30 seconds)'; msg.style.display = 'flex';
    shade.classList.add('on'); paintStyle();
    var style = STYLE;
    fetch('/api/photoreal', {method:'POST', headers: adminHeaders(), body: JSON.stringify({image: c.data, aspect: c.aspect, who: c.who, scene: c.scene, clock: c.clock, style: style, seen: c.seen || undefined})})
      .then(function(r){ return r.json().catch(function(){ return {error:'The photo did not develop.'}; }); })
      .then(function(j){
        if (j.url && j.url.charAt(0) === '/') j.url = location.origin + j.url;
        if (!j.url) throw new Error(j.error || 'The photo did not develop.');
        return new Promise(function(res, rej){ var p = new Image(); p.onload = function(){ res(j.url); }; p.onerror = function(){ rej(new Error('The photo did not load.')); }; p.src = j.url; });
      })
      .then(function(u){ photo = u; img.src = u; frame.classList.remove('dev'); msg.style.display = 'none'; setButtons();
        var p = {url: u, who: c.who, at: new Date().toISOString(), original: original, style: style, fresh: true}; remember({url: u, who: p.who, at: p.at});
        LIST = [p]; showAt(0);
        fetchAll().then(function(all){ LIST = [p].concat(all.filter(function(x){ return x.url !== u; })); if (IDX === 0 && photo === u) showAt(0); }); })
      .catch(function(e){ frame.classList.add('dev'); msg.textContent = e.message || 'The photo did not develop.'; msg.style.display = 'flex'; })
      .then(function(){ busy = false; var h = window.__forestCamera; if (h && h.onDone) { var f = h.onDone; h.onDone = null; f(!!photo); } if (REDO) { REDO = false; if (LAST && style !== STYLE) develop(LAST); } });
  }
  // Stylized | Realistic switch in the viewer: remembered for next time; flipping it on a fresh photo re-develops that same frame
  var sw = el('div', {id:'prStyle'}), sS = el('button', {'class':'btn light', 'data-s':'stylized'}, 'Stylized'), sR = el('button', {'class':'btn light', 'data-s':'realistic'}, 'Realistic');
  sw.appendChild(sS); sw.appendChild(sR);
  function paintStyle(){ sS.classList.toggle('on', STYLE === 'stylized'); sR.classList.toggle('on', STYLE === 'realistic'); }
  sw.addEventListener('click', function(e){
    var b = e.target.closest('[data-s]'); if (!b) return; var s2 = b.dataset.s; if (s2 === STYLE) return;
    STYLE = s2; try { localStorage.setItem('forestStyle', STYLE); } catch (err) {} paintStyle();
    if (busy) { if (LAST) REDO = true; return; }
    var cur = LIST[IDX];
    if (LAST && cur && cur.fresh && cur.style !== STYLE) develop(LAST);
  });

  // presentation mode takes photos through this: shoot(onDone(ok), onClose), close()
  window.__forestCamera = { shoot: function(done, closed){ if (busy) return false; window.__forestCamera.onDone = done; window.__forestCamera.onClose = closed; shoot(); return true; },
    close: function(){ bClose.onclick(); }, busy: function(){ return busy; } };
  function init(){
    document.body.appendChild(shade); bar.insertBefore(sw, bar.firstChild); paintStyle();
    var b = el('button', {'class':'btn', id:'photoBtn', title:'Photoreal photo of this view', 'aria-label':'Take a photoreal photo of this view'},
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>');
    b.addEventListener('click', function(e){ e.stopPropagation();   // during a telling, the narrator waits while the photo develops: he goes on when the photo is closed, or a few seconds after it appears
      var F = window.__forest, A = F && F.on && F.on() && F.audio && !F.audio.paused ? F.audio : null; if (!A) return shoot();
      A.pause(); var resumed = false, t = null; function go(){ if (resumed) return; resumed = true; clearTimeout(t); try { var pr = A.play(); if (pr && pr.catch) pr.catch(function(){}); } catch (x) {} }
      if (!window.__forestCamera.shoot(function(ok){ t = setTimeout(function(){ if (!resumed){ try { window.__forestCamera.close(); } catch (x) {} go(); } }, ok ? 6000 : 3000); }, go)) go(); });
    document.body.appendChild(b);
    document.body.appendChild(gal);
    galBtn = el('button', {'class':'btn', id:'galleryBtn', title:'Your photos', 'aria-label':'See your previous photos'},
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>');
    galBtn.addEventListener('click', function(e){ e.stopPropagation(); openGallery(); });
    document.body.appendChild(galBtn); refreshGalleryBtn();
    // sit just left of the Menu button, whatever its width
    function place(){ var m = document.getElementById('menuBtn'); if (!m) return; var r = m.getBoundingClientRect(); if (!r.width) return;
      var bot = (window.innerHeight - r.bottom + (r.height - 42) / 2) + 'px', right = window.innerWidth - r.left + 10;
      b.style.right = right + 'px'; b.style.bottom = bot; galBtn.style.right = (right + 52) + 'px'; galBtn.style.bottom = bot; }
    place(); window.addEventListener('resize', place); setInterval(place, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

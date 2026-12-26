/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Switches the patient picture between the real-time 3D bay (bay3d.js, loaded only when a case opens) and the flat drawing.
   Wraps whichever S.PatientView was defined before this file, so the flat drawing stays as the fallback. */
(function () {
  'use strict';
  const S = window.Sim, Flat = S.PatientView, V = '?v=20261226b', K = 'resussim.bay3d', KQ = 'resussim.bay3dQ';
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private browsing */ } };
  let ok = null, lib = null, live = null;
  function supported() {
    if (ok !== null) return ok;
    try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); ok = !!g && !!g.getExtension('EXT_color_buffer_float') && 'DecompressionStream' in window && 'ResizeObserver' in window && !(navigator.deviceMemory && navigator.deviceMemory <= 2); const l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { ok = false; }
    return ok;
  }
  const load = () => lib || (lib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'bay3d.js' + V; s.onload = () => (S.Bay3D ? res(S.Bay3D) : rej(new Error('3D file did not start'))); s.onerror = () => { lib = null; rej(new Error('3D file did not load')); }; document.head.append(s); }));
  const startTier = () => { const q = get(KQ, 'auto'); if (q !== 'auto') return +q; const small = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4; return small ? 1 : 2; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  class PatientView {
    constructor(el, eng, scn) {
      if (live) live.stop(); live = this;
      this.el = el; this.eng = eng; this.scn = scn; el.innerHTML = '<div class="b3-flat"></div><div class="b3" hidden></div>';
      this.fEl = el.firstChild; this.bEl = el.lastChild; this.flat = new Flat(this.fEl, eng, scn); this.on = false;
      if (supported()) { this.btn = document.createElement('button'); this.btn.className = 'b3-to3d'; this.btn.type = 'button'; this.btn.textContent = '3D view'; this.btn.onclick = () => { set(K, 'on'); this.start(true); }; this.fEl.after(this.btn); if (get(K, 'on') === 'on') this.start(); }
    }
    async start(asked) {
      if (this.on || this.starting) return; this.starting = true; if (this.btn) { this.btn.disabled = true; this.btn.textContent = 'Loading 3D…'; }
      try { const L = await load(); if (live !== this) return; this.build(L); } catch (e) { console.warn(e); this.back(asked ? 'The 3D view could not load. Showing the flat view.' : ''); }
      this.starting = false;
    }
    build(L) {
      const b = this.bEl; b.hidden = false; b.classList.add('b3-wait');
      b.innerHTML = `<div class="b3-host" role="img" aria-label="Patient in the bay, seen from the end of the bed"></div>
        <div class="b3-bar" role="group" aria-label="Camera"><button type="button" data-v="bed" aria-pressed="true">Bay</button><button type="button" data-v="face" aria-pressed="false">Face</button><button type="button" data-v="chest" aria-pressed="false">Chest</button><button type="button" data-v="legs" aria-pressed="false">Legs</button></div>
        <div class="b3-opt"><label><span class="b3-sr">3D graphics quality</span><select><option value="auto">Auto quality</option><option value="2">High</option><option value="1">Medium</option><option value="0">Low</option></select></label><button type="button" class="b3-2d">Flat view</button></div><ul class="b3-tags" aria-label="Attached to the patient"></ul><div class="b3-note" role="status" hidden></div>`;
      const q = b.querySelector('select'); q.value = get(KQ, 'auto');
      this.bay = new L.Bay(b.querySelector('.b3-host'), this.eng, this.scn, {
        tier: startTier(), auto: q.value === 'auto', paused: () => { const p = document.getElementById('stopwatch'); return !!p && p.classList.contains('paused'); },
        onReady: () => { b.classList.remove('b3-wait'); this.on = true; this.fEl.hidden = true; this.zoomBtn(); if (this.btn) this.btn.hidden = true; },
        onFail: (w) => this.back(w === 'slow' ? 'This device is struggling with 3D, so the flat view is back.' : 'The 3D view could not load. Showing the flat view.'),
        onLabels: (l) => { b.querySelector('.b3-tags').innerHTML = l.map((x) => `<li${x[0] === '!' ? ' class="hot"' : ''}>${esc(x.replace(/^! /, ''))}</li>`).join(''); },
      });
      b.querySelectorAll('.b3-bar button').forEach((x) => (x.onclick = () => { b.querySelectorAll('.b3-bar button').forEach((y) => y.setAttribute('aria-pressed', y === x)); this.bay.look(x.dataset.v); }));
      q.onchange = () => { set(KQ, q.value); this.bay.auto = q.value === 'auto'; this.bay.setTier(q.value === 'auto' ? startTier() : +q.value); };
      b.querySelector('.b3-2d').onclick = () => { set(K, 'off'); this.back(''); };
      b.querySelector('canvas').addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.back('The 3D view stopped, so the flat view is back.'); }, { once: true });
    }
    back(msg) { this.stop(); this.zoomBtn(); this.fEl.hidden = false; this.flat.sig = ''; this.flat.update(); this.bEl.hidden = true; if (this.btn) { this.btn.hidden = false; this.btn.disabled = false; this.btn.textContent = '3D view'; } if (msg) { const n = document.createElement('div'); n.className = 'b3-note'; n.setAttribute('role', 'status'); n.textContent = msg; this.el.append(n); setTimeout(() => n.remove(), 6000); } }
    // the "Zoom to patient" button belongs to the flat picture; the 3D bay has its own views
    setView(v) { if (this.flat.setView) this.flat.setView(v); this.zoomBtn(); }
    zoomBtn() { const z = document.getElementById('ptZoom'); if (z) z.style.display = this.on ? 'none' : ''; }
    stop() { this.on = false; if (this.bay) { this.bay.dispose(); this.bay = null; } }
    update() { if (!this.on) this.flat.update(); if (this.bay) { try { this.bay.update(); } catch (e) { console.warn(e); this.back('The 3D view stopped, so the flat view is back.'); } } }
  }
  S.PatientView = PatientView; S.PatientViewFlat = Flat;
})();

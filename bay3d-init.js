/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Switches the patient picture between the real-time 3D bay (bay3d.js, loaded only when a case opens) and the flat drawing.
   Wraps whichever S.PatientView was defined before this file, so the flat drawing stays as the fallback. */
(function () {
  'use strict';
  const S = window.Sim, Flat = S.PatientView, V = '?v=20261230f', K = 'resussim.bay3d', KQ = 'resussim.bay3dQ';
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private browsing */ } };
  let ok = null, lib = null, live = null;
  function supported() {
    if (ok !== null) return ok;
    try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); ok = !!g && !!g.getExtension('EXT_color_buffer_float') && 'DecompressionStream' in window && 'ResizeObserver' in window && !(navigator.deviceMemory && navigator.deviceMemory <= 2); const l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { ok = false; }
    return ok;
  }
  const load = () => lib || (lib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'bay3d.js' + V; s.onload = () => { if (!S.Bay3D) { rej(new Error('3D file did not start')); return; } const x = document.createElement('script'); x.src = 'bay3d-scenes.js' + V; x.onload = x.onerror = () => res(S.Bay3D); /* places and bleeding are extras: carry on without them */ document.head.append(x); }; s.onerror = () => { lib = null; rej(new Error('3D file did not load')); }; document.head.append(s); }));
  const startTier = () => { const q = get(KQ, 'auto'); if (q !== 'auto') return +q; const small = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4; return small ? 1 : 2; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // ---------------- the bay fills the screen; everything else is a bar along the bottom and panels that slide in ----------------
  const $ = (q, r) => (r || document).querySelector(q);
  const ic = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const DOCK = { // tab -> [icon, short name for phones]
    ga: [ic('<path d="M4 20V8h10v12zM7 8V4h4v4M14 12h3a3 3 0 0 1 3 3v5M7 12h4M7 16h4"/>'), 'Anaes'], mach: [ic('<path d="M4 20V8h10v12zM7 8V4h4v4M14 12h3a3 3 0 0 1 3 3v5M7 12h4M7 16h4"/>'), 'Machine'],
    exam: [ic('<path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v3a4 4 0 0 0 8 0v-3"/><circle cx="18" cy="11" r="2"/>'), 'Examine'], actions: [ic('<path d="M4 14c0-5 3-9 8-9s8 4 8 9c0 3-3 5-8 5s-8-2-8-5zM12 5V2M9 12h6"/>'), 'Airway'],
    inv: [ic('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>'), 'Tests'], fluids: [ic('<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/>'), 'Fluids'], drugs: [ic('<path d="M14 4l6 6M17 7l-9 9-4 1 1-4 9-9M9 9l3 3M4 20l1.500-1.500"/>'), 'Drugs'],
  };
  const Layout = {
    on: false, open: null, bay: null, moved: [],
    move(el, to, first) { if (!el || !to) return; const m = document.createComment(''); el.before(m); this.moved.push([el, m]); first ? to.prepend(el) : to.append(el); },
    enter() {
      if (this.on) return; this.on = true; const sim = $('#sim');
      const mk = (c, h) => { const d = document.createElement('div'); d.className = c; d.innerHTML = h || ''; return d; };
      this.dock = mk('bl-dock'); this.case = mk('bl-case', '<div class="bl-head"><h2>Case notes</h2><button type="button" class="bl-x" aria-label="Close case notes">✕</button></div><div class="bl-case-body"></div>'); this.case.id = 'blCase'; this.tip = mk('bl-tip'); this.tip.hidden = true;
      sim.append(this.case, this.dock, this.tip); const body = $('.bl-case-body', this.case);
      this.notes = document.createElement('button'); this.notes.type = 'button'; this.notes.className = 'bl-notes'; this.notes.innerHTML = ic('<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>') + '<span class="l">Case notes</span><span class="s">Notes</span>'; this.notes.setAttribute('aria-expanded', 'false'); this.notes.setAttribute('aria-controls', 'blCase'); this.notes.onclick = () => this.show(this.open === 'case' ? null : 'case');
      this.dock.append(this.notes); const nav = $('#ctlTabs'); this.move(nav, this.dock);
      nav.querySelectorAll('button').forEach((b) => { b.dataset.full = b.textContent; const d = DOCK[b.dataset.tab] || ['', b.textContent]; b.innerHTML = `${d[0]}<span class="l">${b.dataset.full}</span><span class="s">${d[1]}</span>`; });
      this.navClick = (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; const same = this.open === 'act' && this.tab === b.dataset.tab; this.tab = b.dataset.tab; this.show(same ? null : 'act', b.dataset.full); }; nav.addEventListener('click', this.navClick);
      [$('#stemCard'), $('#ptMeta'), $('#gaCheck'), $('#outCard'), $('#pumpsCard'), $('.log-card')].forEach((e) => this.move(e, body)); this.tags = document.createElement('div'); this.tags.className = 'card bl-tags'; this.tags.innerHTML = '<h3>On the patient</h3><ul></ul>'; $('#outCard').after(this.tags);
      const ctl = $('#sim .controls'); this.head = mk('bl-head', '<h2 id="blActT"></h2><button type="button" class="bl-x" aria-label="Close menu">✕</button>'); ctl.prepend(this.head); ctl.id = 'blAct';
      this.head.querySelector('button').onclick = () => this.show(null); this.case.querySelector('.bl-x').onclick = () => this.show(null);
      this.key = (e) => { if (e.key !== 'Escape' || !this.open || !$('#modal').hidden || !$('#briefing').hidden) return; if (e.target.id === 'tabSearch' && e.target.value) return; this.show(null); }; document.addEventListener('keydown', this.key);
      this.vit = (e) => { e.stopImmediatePropagation(); if (this.bay) this.bay.look('monitor'); }; $('#vitals').addEventListener('click', this.vit, true);
      sim.classList.add('bay'); const seen = () => document.documentElement.classList.toggle('bay-on', sim.classList.contains('active')); seen(); this.seen = new MutationObserver(seen); this.seen.observe(sim, { attributes: true, attributeFilter: ['class'] }); this.bar(); let rt = 0; this.rs = () => { this.bar(); this.inset(); clearTimeout(rt); rt = setTimeout(() => this.on && this.bay && !this.busy && (this.busy = true, this.sharp(), this.busy = false), 150); }; this.rs2 = () => { if (!this.busy) this.rs(); }; window.addEventListener('resize', this.rs2);
      this.sharp();
    },
    sharp() { // redraw the monitor canvases at their fixed size, with extra pixels so they stay crisp when you look closer
      const d = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio'); // it is the window's own property, so it must be put back, not deleted
      try { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 }); window.dispatchEvent(new Event('resize')); } finally { if (d) Object.defineProperty(window, 'devicePixelRatio', d); else delete window.devicePixelRatio; }
    },
    exit() {
      if (!this.on) return; this.show(null); $('#blAct').inert = false; $('#blAct').removeAttribute('id'); this.seen.disconnect(); this.on = false; const nav = $('#ctlTabs'), sim = $('#sim'); nav.removeEventListener('click', this.navClick); document.removeEventListener('keydown', this.key); window.removeEventListener('resize', this.rs2); $('#vitals').removeEventListener('click', this.vit, true);
      nav.querySelectorAll('button').forEach((b) => { b.textContent = b.dataset.full; b.removeAttribute('aria-expanded'); }); while (this.moved.length) { const [el, m] = this.moved.pop(); m.replaceWith(el); }
      [this.dock, this.case, this.tip, this.head].forEach((e) => e.remove()); sim.classList.remove('bay', 'bl-open-act', 'bl-open-case', 'bl-far', 'bl-kit'); document.documentElement.classList.remove('bay-on'); this.bay = null; window.dispatchEvent(new Event('resize'));
    },
    bar() { const h = $('#simBar').offsetHeight; if (h) $('#sim').style.setProperty('--tb', h + 'px'); },
    show(what, title) {
      const sim = $('#sim'), was = this.open; this.open = what; sim.classList.toggle('bl-open-act', what === 'act'); sim.classList.toggle('bl-open-case', what === 'case'); this.notes.setAttribute('aria-expanded', what === 'case'); if (title) $('#blActT').textContent = title;
      document.querySelectorAll('#ctlTabs button').forEach((b) => b.setAttribute('aria-expanded', what === 'act' && b.dataset.tab === this.tab));
      $('#blAct').inert = what !== 'act'; this.case.inert = what !== 'case';
      if (what === 'act') { $('#tabBody').scrollTop = 0; if (matchMedia('(pointer: fine)').matches) $('#blAct .bl-x').focus({ preventScroll: true }); } else if (!what && was) { const b = was === 'case' ? this.notes : $(`#ctlTabs [data-tab="${this.tab}"]`); if (b && sim.contains(document.activeElement)) b.focus({ preventScroll: true }); }
      this.inset();
    },
    openTab(t) { const b = $(`#ctlTabs [data-tab="${t}"]`); if (b && !b.hidden && !(this.open === 'act' && this.tab === t)) b.click(); },
    inset() { if (!this.bay) return; const w = innerWidth, phone = matchMedia('(max-width: 760px) and (min-height: 521px), (max-width: 520px), (max-width: 1000px) and (orientation: portrait)').matches; const el = this.open === 'act' ? $('#blAct') : this.open === 'case' ? this.case : null; const D = this.dock.offsetHeight; if (phone) this.bay.setInset({ b: el ? el.offsetHeight : D }); else this.bay.setInset({ b: D * 0.6, r: this.open === 'act' ? el.offsetWidth + 12 : 0, l: this.open === 'case' ? el.offsetWidth + 12 : 0 }); },
    // measured, so nothing sits on top of the readings, the targets or an alarm
    stack() { const st = $('#sim').style, V = $('#vitals'), vh = V.offsetHeight || 0, top = $('#simBar').offsetHeight; if (this.vh !== vh) { this.vh = vh; st.setProperty('--vh', vh + 'px'); } let b = top + vh; [$('.status-card'), ...document.querySelectorAll('.col-right > .cc-alarm')].forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && r.height && r.left > -100 && getComputedStyle(e).visibility !== 'hidden') b = Math.max(b, r.bottom); }); b = Math.round(b) + 8; if (this.at !== b) { this.at = b; document.documentElement.style.setProperty('--at', b + 'px'); } const sc = $('.status-card').offsetHeight; if (this.sc !== sc) { this.sc = sc; st.setProperty('--sc', sc + 'px'); } },
    // the dock is taller on phones with a home indicator: everything that sits above it follows its measured height
    foot() { const r = this.dock.getBoundingClientRect(); if (!r.height) return; const k = Math.round(innerHeight - r.top); if (this.dk !== k) { this.dk = k; $('#sim').style.setProperty('--dk', k + 'px'); document.documentElement.style.setProperty('--dk', k + 'px'); this.inset(); } },
    coach() { this.stack(); this.foot(); const h = $('.coach-hl'); if (h === this.lastHl) return; this.lastHl = h; if (h && this.case.contains(h)) this.show('case'); else if (h && h.matches('.monitor-wrap') && this.bay) this.bay.look('monitor'); else if (h && this.bay && this.bay.vn === 'monitor') this.bay.look('bed'); },
    // up close, a click on a trace reaches the real monitor canvas, so the CO₂ and arterial waveform guides still open
    trace(id, h) { const c = $(id === 'monitor' ? '#monitor' : '#gasMonitor'); if (!h || !c || !c.offsetParent && !c.getClientRects().length || h.v > 1 || h.v < 0) return false; const r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('click', { clientX: r.left + h.u * r.width, clientY: r.top + h.v * r.height })); return !$('#modal').hidden; },
    pick(id, h) {
      if (id === 'monitor' || id === 'machine') { const B = this.bay; if (B.vn === id && this.trace(id, h)) return; if (id === 'machine' && B.vn === 'machine') { this.openTab($('#ctlTabs [data-tab="ga"]').hidden ? $('#ctlTabs [data-tab="mach"]').hidden ? 'actions' : 'mach' : 'ga'); return; } B.look(B.vn === id ? 'bed' : id); return; }
      if (id === 'defib' && S.Menu) S.Menu.cur.actions = this.bay.scn.als ? 'als' : 'circ';
      this.openTab({ patient: 'exam', drugs: 'drugs', pumps: 'fluids', pocus: 'inv', defib: 'actions' }[id]);
    },
    hover(h, x, y) { const t = this.tip; $('.bay3d-canvas').style.cursor = h ? 'pointer' : ''; if (!h) { t.hidden = true; return; } const v = this.bay.vn, a = { patient: 'Examine', monitor: v === 'monitor' ? 'Step back' : 'Look closer', machine: v === 'machine' ? 'Settings' : 'Look closer', drugs: 'Open drugs', pumps: 'Open fluids', pocus: 'Open investigations', defib: 'Open procedures' }[h.id]; t.textContent = `${h.label}: ${a.toLowerCase()}`; t.hidden = false; t.style.left = Math.min(innerWidth - 230, x + 14) + 'px'; t.style.top = y + 16 + 'px'; },
  };
  S.BayLayout = Layout;
  class PatientView {
    constructor(el, eng, scn) {
      if (live) live.stop(); live = this;
      this.el = el; this.eng = eng; this.scn = scn; el.innerHTML = '<div class="b3-flat"></div><div class="b3" hidden></div>';
      this.fEl = el.firstChild; this.bEl = el.lastChild; this.flat = new Flat(this.fEl, eng, scn); this.on = false;
      if (supported()) { this.btn = document.createElement('button'); this.btn.className = 'b3-to3d'; this.btn.type = 'button'; this.btn.textContent = '3D view'; this.btn.onclick = () => { set(K, 'on'); this.start(true); }; this.fEl.after(this.btn); if (get(K, 'on') === 'on') { Layout.enter(); Layout.show(null); Layout.busy = true; Layout.sharp(); Layout.busy = false; this.start(); } else Layout.exit(); } else Layout.exit();
    }
    async start(asked) {
      if (this.on || this.starting) return; this.starting = true; Layout.enter(); if (this.btn) { this.btn.disabled = true; this.btn.textContent = 'Loading 3D…'; }
      try { const L = await load(); if (live !== this) return; this.build(L); } catch (e) { console.warn(e); this.back(asked ? 'The 3D view could not load. Showing the flat view.' : ''); }
      this.starting = false;
    }
    build(L) {
      const b = this.bEl; b.hidden = false; b.classList.add('b3-wait');
      b.innerHTML = `<div class="b3-host" role="img" aria-label="Patient in the bay, seen from the end of the bed"></div>
        <div class="b3-bar" role="group" aria-label="Camera"><button type="button" data-v="bed" aria-pressed="true">Bay</button><button type="button" data-v="face" aria-pressed="false">Face</button><button type="button" data-v="chest" aria-pressed="false">Chest</button><button type="button" data-v="legs" aria-pressed="false">Legs</button><button type="button" data-v="monitor" aria-pressed="false">Monitor</button><button type="button" data-v="machine" aria-pressed="false">Ventilator</button></div>
        <div class="b3-opt"><label><span class="b3-sr">3D graphics quality</span><select><option value="auto">Auto quality</option><option value="2">High</option><option value="1">Medium</option><option value="0">Low</option></select></label><button type="button" class="b3-2d">Flat view</button></div><div class="b3-note" role="status" hidden></div>`;
      Layout.bay = null; const mv = b.querySelector('[data-v=machine]'); mv.hidden = /^(home|community)$/.test(this.scn.setting || ''); b.querySelector('[data-v=monitor]').hidden = mv.hidden; if (/^(theatre|delivery|cathlab)$/.test(this.scn.setting || '')) mv.textContent = 'Machine';
      const q = b.querySelector('select'); q.value = get(KQ, 'auto');
      this.bay = new L.Bay(b.querySelector('.b3-host'), this.eng, this.scn, {
        tier: startTier(), auto: q.value === 'auto', paused: () => { const p = document.getElementById('stopwatch'); return !!p && p.classList.contains('paused'); },
        onReady: () => { this.tip3(b); b.classList.remove('b3-wait'); this.on = true; this.fEl.hidden = true; this.zoomBtn(); if (this.btn) this.btn.hidden = true; },
        onFail: (w) => this.back(w === 'slow' ? 'This device is struggling with 3D, so the flat view is back.' : 'The 3D view could not load. Showing the flat view.'),
        onLabels: (l) => { if (Layout.tags) Layout.tags.querySelector('ul').innerHTML = (l.length ? l : ['Nothing attached yet']).map((x) => `<li${x[0] === '!' ? ' class="hot"' : ''}>${esc(x.replace(/^! /, ''))}</li>`).join(''); },
        onView: (v) => { b.querySelectorAll('.b3-bar button').forEach((y) => y.setAttribute('aria-pressed', y.dataset.v === v)); document.getElementById('sim').classList.toggle('bl-far', v !== 'bed' && v !== 'monitor'); document.getElementById('sim').classList.toggle('bl-kit', v === 'monitor' || v === 'machine'); },
        onMove: () => { b.querySelectorAll('.b3-bar button').forEach((y) => y.setAttribute('aria-pressed', 'false')); const c = document.getElementById('sim').classList; c.add('bl-far'); c.remove('bl-kit'); /* the monitor may leave the picture: show the readings strip */ },
        onPick: (id, h) => Layout.pick(id, h), onHover: (h, x, y) => Layout.hover(h, x, y),
      });
      Layout.bay = this.bay; Layout.inset();
      b.querySelectorAll('.b3-bar button').forEach((x) => (x.onclick = () => this.bay.look(x.dataset.v)));
      q.onchange = () => { set(KQ, q.value); this.bay.auto = q.value === 'auto'; this.bay.setTier(q.value === 'auto' ? startTier() : +q.value); };
      b.querySelector('.b3-2d').onclick = () => { set(K, 'off'); this.back(''); };
      b.querySelector('canvas').addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.back('The 3D view stopped, so the flat view is back.'); }, { once: true });
    }
    // shown once per device
    tip3(b) { if (get('resussim.bay3dTip', '')) return; const n = b.querySelector('.b3-note'), touch = matchMedia('(pointer: coarse)').matches; if (!n) return; n.textContent = touch ? 'Drag to look around. Pinch to zoom, or slide two fingers to move. Tap Bay to go back.' : 'Drag to look around. Scroll to zoom, or hold Shift and drag to move. Click Bay to go back.'; const go = () => { if (!$('#briefing').hidden) { if (live === this) setTimeout(go, 500); return; } set('resussim.bay3dTip', '1'); n.hidden = false; setTimeout(() => { n.hidden = true; }, 7000); }; go(); }
    back(msg) { this.stop(); Layout.exit(); this.zoomBtn(); this.fEl.hidden = false; this.flat.sig = ''; this.flat.update(); this.bEl.hidden = true; if (this.btn) { this.btn.hidden = false; this.btn.disabled = false; this.btn.textContent = '3D view'; } if (msg) { const n = document.createElement('div'); n.className = 'b3-note'; n.setAttribute('role', 'status'); n.textContent = msg; this.el.append(n); setTimeout(() => n.remove(), 6000); } }
    // the "Zoom to patient" button belongs to the flat picture; the 3D bay has its own views
    setView(v) { if (this.flat.setView) this.flat.setView(v); this.zoomBtn(); }
    zoomBtn() { const z = document.getElementById('ptZoom'); if (z) z.style.display = this.on ? 'none' : ''; }
    stop() { this.on = false; if (this.bay) { this.bay.dispose(); this.bay = null; } }
    update() { if (Layout.on) Layout.coach(); if (!this.on) this.flat.update(); if (this.bay) { try { this.bay.update(); } catch (e) { console.warn(e); this.back('The 3D view stopped, so the flat view is back.'); } } }
  }
  S.PatientView = PatientView; S.PatientViewFlat = Flat;
})();

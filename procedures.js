/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Practical procedures: step-by-step minigames with hands-on moments (ultrasound-guided needle, video laryngoscopy,
 * landmark picking, reading waveforms and drain bottles) and a troubleshooting mode where a problem crops up mid-procedure.
 * Content lives in procedures-data.js (S.Proc.add). Routes: #procedures (hub) and #proc/<id>/<mode>[/<problemId>]. */
(function () {
  'use strict';
  const S = (window.Sim = window.Sim || {});
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('resussim.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('resussim.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const LV = { junior: 'Junior', senior: 'Senior', consultant: 'Consultant' };
  const LV_WHO = { junior: 'FY / CT1–2', senior: 'ST3+ / registrar', consultant: 'Consultant' };
  const level = () => { const v = store.get('level', 'senior'); return LV[v] ? v : 'senior'; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const FIELD_NAME = { EM: 'Emergency medicine', ICU: 'Critical care', Anaes: 'Anaesthesia' };

  const PR = (S.Proc = { list: [], refs: {}, FREE: 'proc-aline' });
  PR.add = (p) => { PR.list.push(p); };
  PR.ref = (o) => Object.assign(PR.refs, o);
  const byId = (id) => PR.list.find((p) => p.id === id);
  const Prog = () => S.Progress;
  PR.locked = (p) => { const P = Prog(); return !!(p && P && P.enabled && !P.user && p.id !== PR.FREE); };

  // ======================================================================
  // Screen
  // ======================================================================
  function ensureScreen() {
    let sec = $('#proc'); if (sec) return sec;
    sec = document.createElement('section'); sec.id = 'proc'; sec.className = 'screen';
    sec.innerHTML = `<div id="prHub" class="pr-hub"></div><div id="prRun" class="pr-run-wrap" hidden></div>`;
    const modal = $('#modal'); document.body.insertBefore(sec, modal || null);
    return sec;
  }
  function showScreen() {
    ensureScreen();
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'proc'));
  }

  // ======================================================================
  // Hub
  // ======================================================================
  const ICON = {
    airway: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 8c0 9 4 13 10 13s10-4 10-13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24 21v19" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M18 30h12M18 36h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="24" cy="42" r="3" fill="currentColor"/></svg>',
    cvc: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 38c8-4 12-12 14-22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24 16l4-8M24 16l8-3M24 16l7 3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="10" cy="38" r="3.4" fill="currentColor"/><path d="M34 30a6 6 0 1 0 0.1 0" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
    aline: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M4 30h8l4-14 6 24 5-16 4 6h13" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>',
    drain: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="28" y="24" width="14" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M28 34h14" stroke="currentColor" stroke-width="2"/><path d="M8 8c6 2 10 6 12 12s4 14 12 14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="35" cy="37" r="1.6" fill="currentColor"/></svg>',
    tap: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 40L26 22" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><rect x="24" y="8" width="16" height="10" rx="2" transform="rotate(45 32 13)" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M30 34c0 3 2 6 5 6s5-3 5-6c0-4-5-9-5-9s-5 5-5 9z" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  };
  function hist() {
    const out = {}; const P = Prog(); if (!P || !P.attempts) return out;
    try { (P.attempts() || []).filter((a) => a.kind === 'proc').forEach((a) => { const h = (out[a.sid] = out[a.sid] || { n: 0, wins: 0, tWins: 0 }); h.n++; if (a.outcome === 'win') { h.wins++; if (a.mode === 'trouble') h.tWins++; } }); } catch (e) { /* ignore */ }
    return out;
  }
  function renderHub() {
    const host = $('#prHub'); if (!host) return;
    $('#prRun').hidden = true; host.hidden = false;
    const lv = level(); const h = hist(); const P = Prog();
    const guest = !!(P && P.enabled && !P.user);
    host.innerHTML = `
      <header class="home-head pr-head">
        <a class="brand" href="#" aria-label="CrashCall home"><svg viewBox="0 0 38 38" width="38" height="38" aria-hidden="true"><rect width="38" height="38" rx="12" fill="var(--accent)"/><path d="M8 20h6l3-7 4 13 3-6h6" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span>CrashCall</span></a>
        <nav class="home-nav" aria-label="Procedures"><a class="pill" href="#">← Scenarios</a><button class="pill" data-prprog>My progress</button></nav>
      </header>
      <div class="pr-hero">
        <div>
          <p class="eyebrow">Procedures</p>
          <h1>Practise the procedure.<br>Then fix it when it goes wrong.</h1>
          <p>Work through each step in order, choose your kit, place the needle under ultrasound, get the view and read the monitor. <b>Practise the steps</b> runs the procedure cleanly. <b>Troubleshoot</b> throws in a problem part-way through, the way it happens on the shop floor.</p>
        </div>
        <div class="pr-grade">
          <p class="eyebrow">Your grade</p>
          <div class="seg grade-seg" role="radiogroup" aria-label="Grade">${Object.keys(LV).map((k) => `<button role="radio" aria-checked="${k === lv}" class="${k === lv ? 'on' : ''}" data-prlv="${k}">${LV[k]}<small>${LV_WHO[k]}</small></button>`).join('')}</div>
          <p class="muted small">${lv === 'junior' ? 'Upcoming steps are listed, hints are free and the ultrasound and laryngoscopy screens label what you are seeing.' : lv === 'senior' ? 'Upcoming steps are listed. Hints are counted in your debrief.' : 'Upcoming steps are hidden, there are no on-screen labels and troubleshooting runs bring two problems.'}</p>
        </div>
      </div>
      ${guest ? `<div class="guest-banner pr-guest"><span>👋 <b>Guest mode:</b> the arterial line is free to try. <a href="#" data-prsign>Sign in or create a free account</a> to unlock every procedure and save your results.</span></div>` : ''}
      <div class="pr-grid">${PR.list.map((p) => {
        const hh = h[p.id] || { n: 0, wins: 0, tWins: 0 }; const lock = PR.locked(p);
        return `<article class="pr-card ${p.tone || ''} ${lock ? 'locked' : ''}">
          <div class="pr-card-top"><span class="pr-ic">${ICON[p.icon] || ICON.cvc}</span><div class="pr-tags">${(p.fields || []).map((f) => `<span class="pr-chip">${esc(FIELD_NAME[f] || f)}</span>`).join('')}</div>${hh.wins ? `<span class="pr-done" title="Completed ${hh.wins}×">✓</span>` : hh.n ? '<span class="pr-done part" title="Attempted">✓</span>' : ''}</div>
          <h2>${esc(p.title)}</h2>
          <p class="pr-blurb">${esc(p.blurb)}</p>
          <p class="pr-meta">${p.stages.length} steps · ${p.problems.length} things that can go wrong${hh.n ? ` · played ${hh.n}×` : ''}</p>
          <div class="pr-card-btns"><button class="btn primary" data-prgo="${p.id}" data-mode="steps">${lock ? '🔒 ' : ''}Practise the steps</button><button class="btn" data-prgo="${p.id}" data-mode="trouble">${lock ? '🔒 ' : ''}Troubleshoot</button></div>
          <details class="pr-probs"><summary>Drill a specific problem</summary><div>${p.problems.map((q) => `<button class="btn sm" data-prgo="${p.id}" data-mode="trouble" data-prob="${q.id}">${esc(q.title)}</button>`).join('')}</div></details>
        </article>`;
      }).join('')}</div>
      <p class="muted small pr-foot">Educational use only. Steps reflect UK guidance (BTS, DAS, Association of Anaesthetists, NatSSIPs 2, MHRA) at the time of writing; always follow your local LocSSIP and supervision arrangements. References are listed in every debrief.</p>`;
    $$('[data-prlv]', host).forEach((b) => (b.onclick = () => { store.set('level', b.dataset.prlv); renderHub(); }));
    $$('[data-prgo]', host).forEach((b) => (b.onclick = () => { location.hash = `proc/${b.dataset.prgo}/${b.dataset.mode}${b.dataset.prob ? '/' + b.dataset.prob : ''}`; }));
    const ps = $('[data-prsign]', host); if (ps) ps.onclick = (ev) => { ev.preventDefault(); S.Account && S.Account.open(); };
    const pp = $('[data-prprog]', host); if (pp) pp.onclick = () => openProgress();
    window.scrollTo(0, 0);
  }
  function openProgress() {
    const P = Prog(); if (!S.ui) return;
    const at = P ? (P.attempts() || []).filter((a) => a.kind === 'proc').slice().reverse() : [];
    const name = (sid) => (byId(sid) || {}).title || sid;
    const out = { win: 'Competent', complete: 'Completed (mistakes)', ended: 'Ended early' };
    S.ui.openModal('My procedures', at.length ? `<table class="prog-table"><thead><tr><th>When</th><th>Procedure</th><th>Mode</th><th>Grade</th><th>Result</th><th>Time</th><th>Mistakes</th></tr></thead><tbody>${at.slice(0, 40).map((a) => `<tr><td>${new Date(a.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td><td>${esc(name(a.sid))}</td><td>${a.mode === 'trouble' ? 'Troubleshoot' : 'Steps'}</td><td>${LV[a.level] || ''}</td><td class="${a.outcome === 'win' ? 'ok' : 'miss'}">${out[a.outcome] || a.outcome}</td><td>${fmt(a.ms || 0)}</td><td>${a.errors || 0}${a.harms ? ` · <span class="miss">${a.harms} unsafe</span>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p>No procedures finished yet. Your results appear here after each debrief.</p>');
  }
  function lockPrompt(p) {
    if (!S.ui) return;
    const free = byId(PR.FREE);
    S.ui.openModal('Sign in to unlock', `<div class="lock-box"><p>🔒 <b>${esc(p.title)}</b> is available with a free CrashCall account. Signing in unlocks every procedure and scenario and saves your progress across devices.</p>
      <p><button class="btn primary" data-lsign>Sign in or create a free account</button></p>
      ${free ? `<p class="muted small">Without an account you can try:</p><div class="row-btns"><button class="btn sm" data-lfree>${esc(free.title)}</button></div>` : ''}</div>`);
    $('[data-lsign]').onclick = () => S.Account && S.Account.open();
    const f = $('[data-lfree]'); if (f) f.onclick = () => { S.ui.closeModal(); location.hash = 'proc/' + PR.FREE + '/steps'; };
  }

  // ======================================================================
  // Run
  // ======================================================================
  let R = null; // current run
  let cleanup = null; // stops the current stage's animation / listeners
  function stopStage() { if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } } cleanup = null; }

  function buildSeq(p, mode, probId) {
    const lv = level();
    let probs = [];
    if (mode === 'trouble') {
      if (probId) { const q = p.problems.find((x) => x.id === probId); if (q) probs = [q]; }
      if (!probs.length) {
        const pool = shuffle(p.problems);
        probs = [pool[0]];
        if (lv === 'consultant') { const a = pool[0]; const second = pool.find((q) => q !== a && q.after !== a.after && !q.exclusive && !a.exclusive && !(q.skip || []).includes(a.after) && !(a.skip || []).includes(q.after) && !(q.skip || []).some((x) => (a.skip || []).includes(x)) && !Object.keys(q.mod || {}).some((k) => (a.mod || {})[k])); if (second) probs.push(second); }
      }
    }
    const skip = new Set(probs.flatMap((q) => q.skip || []));
    const seq = [];
    const addProbs = (st) => probs.forEach((q) => { if (q.after === st.id) (q.stages || []).forEach((ps) => seq.push(Object.assign({}, ps, { prob: q.title, probId: q.id }))); });
    p.stages.forEach((st) => {
      if (skip.has(st.id)) { addProbs(st); return; }
      let s = st;
      probs.forEach((q) => { if (q.mod && q.mod[st.id]) s = Object.assign({}, s, q.mod[st.id], { modBy: q.id, modTitle: q.title }); });
      seq.push(Object.assign({}, s, { base: true }));
      addProbs(st);
    });
    // a problem anchored to no stage goes at the end
    probs.forEach((q) => { if (!p.stages.some((st) => st.id === q.after)) (q.stages || []).forEach((ps) => seq.push(Object.assign({}, ps, { prob: q.title, probId: q.id }))); });
    return { seq, probs };
  }

  async function start(id, mode, probId) {
    const p = byId(id);
    if (!p) { location.hash = 'procedures'; return; }
    const P = Prog();
    if (P && P.enabled && !P.user && p.id !== PR.FREE && P.ready) await P.ready;
    if (PR.locked(p)) { location.hash = 'procedures'; setTimeout(() => lockPrompt(p), 50); return; }
    leave();
    showScreen();
    mode = mode === 'trouble' ? 'trouble' : 'steps';
    const { seq, probs } = buildSeq(p, mode, probId);
    R = { p, mode, probs, seq, i: 0, lv: level(), t0: performance.now(), hints: 0, rec: seq.map((s) => ({ id: s.id, title: s.title, prob: s.prob || s.modTitle || null, errors: 0, harms: 0, notes: [], done: false })), vit: Object.assign({}, p.vitals || {}), finished: false, recorded: false };
    renderRun();
    gotoStage(0);
    tick();
  }
  function tick() {
    if (!R || R.finished) return;
    const c = $('#prClock'); if (c) c.textContent = fmt(performance.now() - R.t0);
    R.raf = setTimeout(tick, 250);
  }

  function renderRun() {
    $('#prHub').hidden = true;
    const host = $('#prRun'); host.hidden = false;
    const p = R.p;
    host.innerHTML = `
      <header class="topbar pr-top">
        <button class="btn ghost" id="prBack" title="Back to procedures">← Procedures</button>
        <div class="tb-title"><span class="tag pr-mode ${R.mode}">${R.mode === 'trouble' ? 'Troubleshoot' : 'Practise the steps'}</span><span class="tag lvl ${R.lv}">${LV[R.lv]}</span><span>${esc(p.title)}</span></div>
        <div class="tb-right"><div class="stopwatch" id="prClock">00:00</div><button class="btn hint" id="prHint"><svg class="ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M8.500 15A6 6 0 1 1 15.500 15c-.6.500-.9 1.200-.9 1.800H9.400c0-.600-.3-1.300-.9-1.800z"/></svg><span>Hint</span></button><button class="btn danger" id="prEnd">End</button></div>
      </header>
      <main class="pr-run">
        <section class="card pr-stage" id="prStage" aria-live="polite"></section>
        <aside class="pr-side">
          <div class="card pr-case"><h3>The patient</h3><p>${esc(p.stem)}</p><div class="pr-vitals" id="prVitals"></div></div>
          <div class="card pr-steps"><h3>Steps</h3><ol id="prSteps"></ol></div>
        </aside>
      </main>`;
    $('#prBack').onclick = () => { location.hash = 'procedures'; };
    $('#prEnd').onclick = () => { if (!R || R.finished) return; finish('ended'); };
    $('#prHint').onclick = () => hint();
    window.scrollTo(0, 0);
  }
  function renderVitals() {
    const el = $('#prVitals'); if (!el || !R) return;
    const v = R.vit; const items = [];
    const cls = (k, x) => (v.alarm && v.alarm.includes(k) ? 'alarm' : '');
    if (v.hr != null) items.push(['HR', v.hr, '/min', 'hr']);
    if (v.bp) items.push(['BP', v.bp, 'mmHg', 'bp']);
    if (v.spo2 != null) items.push(['SpO₂', Math.round(v.spo2), '%', 'spo2']);
    if (v.rr != null) items.push(['RR', v.rr, '/min', 'rr']);
    if (v.etco2 != null) items.push(['EtCO₂', v.etco2, 'kPa', 'etco2']);
    if (v.extra) v.extra.forEach((x) => items.push([x[0], x[1], x[2] || '', x[3] || '']));
    el.innerHTML = items.map(([k, val, u, key]) => `<div class="pr-vt ${key} ${cls(key)}"><span>${k}</span><b>${esc(val)}</b><small>${u}</small></div>`).join('');
  }
  function setVitals(v) { if (!R) return; if (v) R.vit = Object.assign({}, R.vit, v, v.alarm ? {} : { alarm: v.alarm || [] }); renderVitals(); }
  function renderSteps() {
    const el = $('#prSteps'); if (!el || !R) return;
    const lv = R.lv;
    el.innerHTML = R.seq.map((s, k) => {
      const r = R.rec[k]; const cur = k === R.i && !R.finished;
      if (s.prob && k > R.i) return '';
      if (!s.prob && k > R.i && lv === 'consultant') return '';
      const st = r.done ? (r.harms ? 'harm' : r.errors ? 'err' : 'ok') : cur ? 'cur' : 'todo';
      return `<li class="${st} ${s.prob || (s.modTitle && k <= R.i) ? 'prob' : ''}">${s.prob || (s.modTitle && k <= R.i) ? '<span class="pr-warn">⚠</span> ' : ''}${esc(s.title)}${r.done && (r.errors || r.harms) ? ` <small>${r.harms ? r.harms + ' unsafe' : ''}${r.harms && r.errors ? ', ' : ''}${r.errors ? r.errors + ' mistake' + (r.errors > 1 ? 's' : '') : ''}</small>` : ''}</li>`;
    }).join('') + (lv === 'consultant' && !R.finished ? '<li class="todo">…</li>' : '');
  }
  function gotoStage(k) {
    stopStage();
    R.i = k;
    if (k >= R.seq.length) { finish(); return; }
    const s = R.seq[k];
    if (s.vitals) setVitals(Object.assign({ alarm: [] }, s.vitals)); else renderVitals();
    renderSteps();
    renderStage(s, R.rec[k]);
  }

  // ---------- stage api ----------
  function mkApi(s, rec, host) {
    const fb = $('.pr-feedback', host);
    const api = {
      s, rec, host, lv: R.lv,
      say(kind, html) { const d = document.createElement('div'); d.className = 'pr-fb ' + kind; d.innerHTML = html; fb.prepend(d); while (fb.children.length > 4) fb.lastChild.remove(); },
      err(text, why) { rec.errors++; rec.notes.push({ k: 'err', t: text, why }); api.say('bad', `<b>${esc(text)}</b>${why ? `<span>${why}</span>` : ''}`); renderSteps(); },
      harm(text, why) { rec.harms++; rec.notes.push({ k: 'harm', t: text, why }); api.say('harm', `<b>⚠ Unsafe: ${esc(text)}</b>${why ? `<span>${why}</span>` : ''}`); renderSteps(); },
      good(text, why) { api.say('good', `<b>${esc(text)}</b>${why ? `<span>${why}</span>` : ''}`); },
      info(text) { api.say('info', text); },
      complete(teach) {
        if (rec.done) return; rec.done = true; renderSteps();
        const nx = $('.pr-next', host); nx.hidden = false;
        if (s.teach || teach) { const t = document.createElement('div'); t.className = 'pr-teach'; t.innerHTML = `<b>Key point</b> ${teach || s.teach}`; nx.prepend(t); }
        if (s.after && s.after.vitals) setVitals(Object.assign({ alarm: [] }, s.after.vitals));
        const b = $('[data-next]', nx); b.textContent = R.i === R.seq.length - 1 ? 'Finish and debrief →' : 'Next step →'; b.focus({ preventScroll: true });
        nx.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      },
      vitals: setVitals,
      hint: null, // set by the stage renderer
    };
    return api;
  }
  let curApi = null;
  function renderStage(s, rec) {
    const host = $('#prStage');
    const n = R.seq.filter((x) => !x.prob).length; const pos = R.seq.slice(0, R.i + 1).filter((x) => !x.prob).length;
    host.className = 'card pr-stage' + (s.prob ? ' is-prob' : '');
    host.innerHTML = `
      <div class="pr-kicker">${s.prob ? `<span class="pr-probtag">⚠ Problem: ${esc(s.prob)}</span>` : `Step ${pos} of ${n}`}</div>
      <h2>${esc(s.title)}</h2>
      ${s.prompt ? `<p class="pr-prompt">${s.prompt}</p>` : ''}
      <div class="pr-body"></div>
      <div class="pr-feedback"></div>
      <div class="pr-next" hidden><button class="btn primary big" data-next>Next step →</button></div>`;
    $('[data-next]', host).onclick = () => gotoStage(R.i + 1);
    const api = mkApi(s, rec, host); curApi = api;
    const fn = KINDS[s.kind] || KINDS.choose;
    const c = fn($('.pr-body', host), s, api);
    cleanup = typeof c === 'function' ? c : null;
    $('#prHint').disabled = !api.hint && !s.hint;
    host.scrollTop = 0;
    if (window.innerWidth < 900) host.scrollIntoView({ block: 'start' });
  }
  function hint() {
    if (!R || R.finished || !curApi) return;
    const s = R.seq[R.i]; const rec = R.rec[R.i];
    if (rec.done) return;
    let txt = null;
    if (curApi.hint) txt = curApi.hint();
    if (!txt && s.hint) txt = s.hint;
    if (!txt) return;
    if (R.lv !== 'junior') { R.hints++; rec.hinted = (rec.hinted || 0) + 1; }
    curApi.say('hintfb', '💡 ' + txt);
  }

  // ======================================================================
  // Stage kinds
  // ======================================================================
  const KINDS = {};
  const verdictWhy = (o) => (o.why ? o.why : '');

  // ---- info: a scene/situation to read, then continue ----
  KINDS.info = function (body, s, api) {
    body.innerHTML = `${s.visual ? '<div class="pr-visual"><canvas></canvas></div>' : ''}<div class="pr-info">${s.body || ''}</div>`;
    const stop = s.visual ? waveAnim($('canvas', body), s.visual) : null;
    api.complete();
    return stop;
  };

  // ---- choose: one answer; wrong answers explained, retry until right ----
  KINDS.choose = function (body, s, api) {
    const opts = s.fixed ? s.options.slice() : shuffle(s.options);
    body.innerHTML = `${s.visual ? '<div class="pr-visual"><canvas></canvas></div>' : ''}<div class="pr-opts">${opts.map((o, k) => `<button class="pr-opt" data-k="${k}">${o.t}</button>`).join('')}</div>`;
    const stop = s.visual ? waveAnim($('canvas', body), s.visual) : null;
    let tried = 0;
    $$('.pr-opt', body).forEach((b) => (b.onclick = () => {
      if (api.rec.done || b.disabled) return;
      const o = opts[+b.dataset.k];
      if (o.v === 'best' || o.v === 'ok') {
        b.classList.add('right'); $$('.pr-opt', body).forEach((x) => (x.disabled = true));
        api.good(o.v === 'best' ? 'Correct' : 'Acceptable', verdictWhy(o));
        if (o.vitals) api.vitals(o.vitals);
        api.complete(o.teach);
      } else {
        tried++; b.classList.add(o.v === 'harm' ? 'harmful' : 'wrong'); b.disabled = true;
        if (o.v === 'harm') api.harm(stripTags(o.t), verdictWhy(o)); else api.err(stripTags(o.t), verdictWhy(o));
        if (o.vitals) api.vitals(o.vitals);
      }
    }));
    api.hint = () => { const w = opts.map((o, k) => [o, k]).filter(([o, k]) => (o.v === 'wrong' || o.v === 'harm') && !$(`.pr-opt[data-k="${k}"]`, body).disabled); if (!w.length) return null; const [o, k] = w[0]; const b = $(`.pr-opt[data-k="${k}"]`, body); b.disabled = true; b.classList.add('struck'); return 'One wrong option has been crossed out.'; };
    return stop;
  };
  const stripTags = (h) => String(h).replace(/<[^>]+>/g, '');

  // ---- multi: pick everything needed; essentials missed and wrong picks explained ----
  KINDS.multi = function (body, s, api) {
    const opts = s.fixed ? s.options.slice() : shuffle(s.options);
    body.innerHTML = `${s.visual ? '<div class="pr-visual"><canvas></canvas></div>' : ''}<p class="muted small pr-multinote">Select ${s.selectNote || 'everything you need'}, then check.</p><div class="pr-tray">${opts.map((o, k) => `<button class="pr-item" data-k="${k}" aria-pressed="false">${o.t}</button>`).join('')}</div><div class="pr-actions"><button class="btn primary" data-check>Check</button></div>`;
    const stop = s.visual ? waveAnim($('canvas', body), s.visual) : null;
    $$('.pr-item', body).forEach((b) => (b.onclick = () => { if (api.rec.done) return; const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); }));
    $('[data-check]', body).onclick = () => {
      if (api.rec.done) return;
      const picked = new Set($$('.pr-item.on', body).map((b) => +b.dataset.k));
      const missed = [], wrong = [], harm = [];
      opts.forEach((o, k) => {
        const b = $(`.pr-item[data-k="${k}"]`, body); b.disabled = true;
        const on = picked.has(k), tag = (c, t) => { const x = document.createElement('span'); x.className = 'pr-tag ' + c; x.textContent = t; b.prepend(x); };
        b.classList.remove('on', 'pulse'); // the "ticked" look would hide the result
        if (o.v === 'best') tag(on ? 'ok' : 'miss', on ? '✓ Correct' : '○ Needed, not ticked'); else if (o.v === 'ok') { if (on) tag('mid', '✓ Fine, but not essential'); } else if (on) tag('bad', o.v === 'harm' ? '⚠ Harmful, shouldn’t be ticked' : '✗ Shouldn’t be ticked');
        if (o.v === 'best') { b.classList.add(on ? 'right' : 'missed'); if (!on) missed.push(o); }
        else if (o.v === 'ok') { b.classList.add(on ? 'neutral-on' : 'neutral'); }
        else if (on) { b.classList.add(o.v === 'harm' ? 'harmful' : 'wrong'); (o.v === 'harm' ? harm : wrong).push(o); }
        else b.classList.add('skipped');
        if (o.why && (on || o.v === 'best')) { const w = document.createElement('small'); w.className = 'why'; w.innerHTML = o.why; b.appendChild(w); }
      });
      $('[data-check]', body).hidden = true;
      const perMiss = s.missWeight || 1;
      missed.forEach((o) => { api.rec.errors += perMiss; api.rec.notes.push({ k: 'err', t: 'Missed: ' + stripTags(o.t), why: o.why }); });
      wrong.forEach((o) => { api.rec.errors++; api.rec.notes.push({ k: 'err', t: 'Not needed / wrong: ' + stripTags(o.t), why: o.why }); });
      harm.forEach((o) => { api.rec.harms++; api.rec.notes.push({ k: 'harm', t: stripTags(o.t), why: o.why }); });
      if (!missed.length && !wrong.length && !harm.length) api.good('All correct', s.allRight || '');
      else api.say(harm.length ? 'harm' : 'bad', `<b>${missed.length ? `${missed.length} essential${missed.length > 1 ? 's' : ''} missed` : ''}${missed.length && (wrong.length + harm.length) ? ' · ' : ''}${wrong.length + harm.length ? `${wrong.length + harm.length} wrong pick${wrong.length + harm.length > 1 ? 's' : ''}` : ''}</b><span>${wrong.length + harm.length ? `Shouldn’t be ticked: ${[...harm, ...wrong].map((o) => stripTags(o.t)).join('; ')}. ` : ''}${missed.length ? `Missed: ${missed.map((o) => stripTags(o.t)).join('; ')}. ` : ''}Each item is marked, with the reason underneath.</span>`);
      renderSteps();
      api.complete();
    };
    api.hint = () => { const m = opts.map((o, k) => [o, k]).find(([o, k]) => o.v === 'best' && !$(`.pr-item[data-k="${k}"]`, body).classList.contains('on')); if (!m) { const w = opts.map((o, k) => [o, k]).find(([o, k]) => (o.v === 'wrong' || o.v === 'harm') && $(`.pr-item[data-k="${k}"]`, body).classList.contains('on')); return w ? `Take another look at “${stripTags(w[0].t)}”.` : 'Your selection looks complete.'; } $(`.pr-item[data-k="${m[1]}"]`, body).classList.add('pulse'); return `You still need: ${stripTags(m[0].t)}.`; };
    return stop;
  };

  // ---- order: tap the steps in the right sequence ----
  KINDS.order = function (body, s, api) {
    const items = s.items.map((it, k) => Object.assign({ k }, typeof it === 'string' ? { t: it } : it));
    const pool = shuffle(items);
    let next = 0, wrongHere = 0;
    body.innerHTML = `<div class="pr-order"><div><p class="eyebrow">Choose the next step</p><div class="pr-pool">${pool.map((it) => `<button class="pr-step" data-k="${it.k}">${it.t}</button>`).join('')}</div></div><div><p class="eyebrow">Your sequence</p><ol class="pr-seq"></ol></div></div>`;
    const seqEl = $('.pr-seq', body);
    $$('.pr-step', body).forEach((b) => (b.onclick = () => {
      if (api.rec.done) return;
      const it = items[+b.dataset.k];
      if (it.k === next) {
        b.remove(); wrongHere = 0;
        const li = document.createElement('li'); li.innerHTML = `${it.t}${it.why ? `<small>${it.why}</small>` : ''}`; seqEl.appendChild(li);
        next++;
        if (it.vitals) api.vitals(it.vitals);
        if (next === items.length) { api.good('Sequence complete'); api.complete(); }
      } else {
        wrongHere++;
        b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
        const exp = items[next];
        const why = it.early || (it.k < next ? 'Already done.' : `Not yet — something has to happen first${R.lv === 'junior' || wrongHere >= 2 ? `: <i>${stripTags(exp.t)}</i>` : '.'}`);
        if (it.unsafeEarly || (it.unsafeBefore != null && next <= it.unsafeBefore)) api.harm(`${stripTags(it.t)} too early`, why); else api.err(`${stripTags(it.t)} out of order`, why);
      }
    }));
    api.hint = () => { const b = $(`.pr-step[data-k="${next}"]`, body); if (b) b.classList.add('pulse'); return `Next: ${stripTags(items[next].t)}`; };
  };

  // ---- pick: tap a spot on a drawing ----
  KINDS.pick = function (body, s, api) {
    body.innerHTML = `<div class="pr-pick">${s.svg}</div>${R.lv === 'junior' && s.legend ? `<p class="muted small">${s.legend}</p>` : ''}`;
    const svg = $('svg', body); svg.classList.add('pr-pick-svg');
    if (R.lv !== 'junior') $$('.jlabel', svg).forEach((n) => n.remove());
    const pt = (ev) => { const r = svg.getBoundingClientRect(); const vb = svg.viewBox.baseVal; return { x: vb.x + ((ev.clientX - r.left) / r.width) * vb.width, y: vb.y + ((ev.clientY - r.top) / r.height) * vb.height }; };
    const zoneAt = (p) => {
      for (const z of s.zones) {
        if (z.circle) { const [cx, cy, r] = z.circle; if ((p.x - cx) ** 2 + (p.y - cy) ** 2 <= r * r) return z; }
        else if (z.rect) { const [x, y, w, h] = z.rect; if (p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h) return z; }
        else if (z.poly && inPoly(p, z.poly)) return z;
      }
      return s.miss || { v: 'wrong', why: 'Not there.' };
    };
    const ns = 'http://www.w3.org/2000/svg';
    svg.addEventListener('click', (ev) => {
      if (api.rec.done) return;
      const p = pt(ev); const z = zoneAt(p);
      const m = document.createElementNS(ns, 'g'); m.setAttribute('class', 'pr-mark ' + (z.v === 'best' || z.v === 'ok' ? 'ok' : z.v));
      m.innerHTML = `<circle cx="${p.x}" cy="${p.y}" r="${s.markR || 9}"/><path d="M${p.x - 4} ${p.y}h8M${p.x} ${p.y - 4}v8"/>`; svg.appendChild(m);
      if (z.v === 'best' || z.v === 'ok') { api.good(z.label || (z.v === 'best' ? 'Good choice' : 'Acceptable'), z.why); if (s.reveal) $$('.reveal', svg).forEach((n) => n.classList.add('show')); api.complete(); }
      else if (z.v === 'harm') api.harm(z.label || 'Unsafe site', z.why); else api.err(z.label || 'Not the best place', z.why);
    });
    api.hint = () => s.hint || null;
  };
  function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (((yi > p.y) !== (yj > p.y)) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) c = !c; } return c; }

  // ---- canvas helpers ----
  function setupCanvas(cv, W, H) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.aspectRatio = W + ' / ' + H;
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return ctx;
  }
  function loop(fn) { let on = true, id = 0; const t0 = performance.now(); const f = (now) => { if (!on) return; fn((now - t0) / 1000); id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => { on = false; cancelAnimationFrame(id); }; }

  // ======================================================================
  // Ultrasound-guided needle (vascular access)
  // ======================================================================
  const PXCM = 60;
  function speckle(W, H, seed) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const img = x.createImageData(W, H); let r = seed || 7;
    const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < H; y += 2) for (let xx = 0; xx < W; xx += 2) {
      const depthFade = 1 - Math.min(0.55, y / H * 0.6);
      let g = (18 + rnd() * 52) * depthFade;
      if (y < 10) g = 140 + rnd() * 60; else if (y < 22) g = 40 + rnd() * 40;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = ((y + dy) * W + xx + dx) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = g; img.data[i + 3] = 255; }
    }
    x.putImageData(img, 0, 0); return c;
  }
  KINDS.us = function (body, s, api) {
    const W = 520, H = 360;
    const lv = R.lv; const cfg = s.us;
    const ves = cfg.vessels.map((v) => Object.assign({ comp: 1, punct: false, tent: 0, back: false }, v));
    const phase = cfg.phase || 'needle';
    body.innerHTML = `
      <div class="pr-us">
        <div class="pr-us-screen"><canvas></canvas><div class="pr-us-tag">${esc(cfg.label || 'Linear probe · transverse')}</div></div>
        <div class="pr-us-side">
          ${phase === 'needle' ? `<div class="pr-syringe" title="Syringe"><div class="pr-syr-barrel"><div class="pr-syr-fill"></div></div><span>${esc(cfg.flashLabel || 'Syringe (aspirating)')}</span></div>` : ''}
          <div class="pr-us-ctl">
            ${phase === 'identify' ? `<button class="btn" data-comp>Compress with the probe</button><p class="muted small">Tap the vessel you will cannulate.</p>` : `
            <label class="pr-range">Needle entry point <input type="range" min="40" max="480" value="${cfg.aimStart || 120}" data-aim aria-label="Needle entry point"></label>
            <div class="pr-hold"><button class="btn" data-adv>▼ Advance (hold)</button><button class="btn" data-wd>▲ Withdraw (hold)</button></div>
            <button class="btn primary" data-conf>Flashback — stop here</button>
            <p class="muted small pr-us-read"></p>`}
          </div>
        </div>
      </div>`;
    const cv = $('canvas', body); const ctx = setupCanvas(cv, W, H);
    const bg = speckle(W, H, 11 + (s.id || '').length);
    let comp = 0, compT = 0; // 0..1
    const st = { aim: cfg.aimStart || 120, depth: 0, adv: 0, passes: 0, lastShallow: true, redirectWarned: false, deepAim: null, conf: false };
    const tipY = () => 14 + st.depth;
    const ell = (v, t) => { const puls = v.kind === 'artery' ? 1 + 0.06 * Math.max(0, Math.sin(t * 7.5)) : 1 + 0.02 * Math.sin(t * 1.6); const cmp = v.kind === 'vein' ? 1 - 0.82 * comp : 1 - 0.08 * comp; return { cx: v.x, cy: v.y + (v.kind === 'vein' ? v.ry * 0.82 * comp * 0.5 : 0), rx: v.rx * puls * (v.kind === 'vein' ? 1 + 0.15 * comp : 1), ry: Math.max(2, v.ry * puls * cmp) }; };
    const qAt = (e, x, y) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2;
    const inside = (t) => { for (const v of ves) { const e = ell(v, t); if (qAt(e, st.aim, tipY()) < 1 && v.punct) return v; } return null; };
    let T = 0;
    function draw(t) {
      T = t;
      if (compT) { comp = clamp(comp + (compT > 0 ? 0.08 : -0.06), 0, 1); if (comp === 1 && compT > 0) compT = -1; if (comp === 0 && compT < 0) compT = 0; }
      ctx.drawImage(bg, 0, 0);
      // structures (tissue bands)
      (cfg.bands || []).forEach((b) => { ctx.fillStyle = b.c || 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.ellipse(b.x, b.y, b.rx, b.ry, b.rot || 0, 0, Math.PI * 2); ctx.fill(); });
      ves.forEach((v) => {
        const e = ell(v, t);
        // posterior acoustic enhancement
        const g = ctx.createLinearGradient(0, e.cy + e.ry, 0, e.cy + e.ry + 70); g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(e.cx - e.rx * 0.9, e.cy + e.ry, e.rx * 1.8, 70);
        ctx.save(); ctx.beginPath();
        // anterior wall dent when tenting
        if (v.tent > 0 && Math.abs(st.aim - e.cx) < e.rx) {
          const steps = 48; for (let i = 0; i <= steps; i++) { const a = Math.PI + (i / steps) * Math.PI; let x = e.cx + e.rx * Math.cos(a), y = e.cy + e.ry * Math.sin(a); const d = Math.abs(x - st.aim); if (d < 26) y += v.tent * (1 - d / 26); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          for (let i = 0; i <= steps; i++) { const a = (i / steps) * Math.PI; ctx.lineTo(e.cx + e.rx * Math.cos(a), e.cy + e.ry * Math.sin(a)); }
        } else ctx.ellipse(e.cx, e.cy, e.rx, e.ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgb(6,6,9)'; ctx.fill();
        ctx.lineWidth = v.kind === 'artery' ? 4 : 2; ctx.strokeStyle = v.kind === 'artery' ? 'rgba(235,235,235,.85)' : 'rgba(200,200,200,.6)'; ctx.stroke(); ctx.restore();
        if (lv === 'junior' && v.label && (phase !== 'identify' || cfg.labelInIdentify)) { ctx.fillStyle = 'rgba(255,230,120,.95)'; ctx.font = '600 13px system-ui'; ctx.fillText(v.label, e.cx - e.rx, e.cy - e.ry - 6); }
      });
      // depth scale
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '11px system-ui';
      for (let c = 1; c * PXCM < H; c++) { ctx.fillRect(W - 10, 14 + c * PXCM, 8, 2); ctx.fillText(c + '', W - 22, 18 + c * PXCM); }
      ctx.beginPath(); ctx.arc(14, 10, 4, 0, Math.PI * 2); ctx.fillStyle = '#7fd1ff'; ctx.fill(); // orientation marker
      if (phase === 'needle' && st.depth > 2) {
        // out-of-plane tip: bright dot with reverberation
        const y = tipY(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(st.aim, y, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)'; for (let k = 1; k < 4; k++) ctx.fillRect(st.aim - 3, y + 4 + k * 5, 6, 1.5);
      }
      if (phase === 'needle') {
        // needle entry marker at skin
        ctx.fillStyle = 'rgba(127,209,255,.9)'; ctx.beginPath(); ctx.moveTo(st.aim - 6, 0); ctx.lineTo(st.aim + 6, 0); ctx.lineTo(st.aim, 9); ctx.fill();
        step(t);
      }
    }
    // needle physics
    let lastT = 0;
    function step(t) {
      const dt = Math.min(0.05, t - lastT); lastT = t;
      if (!st.adv || st.conf) return;
      const prev = st.depth;
      st.depth = clamp(st.depth + st.adv * 70 * dt, 0, H - 30);
      if (st.depth > 12 && prev <= 12) { st.passes++; if (st.deepAim != null) st.deepAim = null; if (st.passes > (cfg.maxPasses || 3)) api.err(`Pass ${st.passes}`, 'Each extra pass raises the risk of arterial puncture, haematoma and (in the neck or chest) pneumothorax. After three unsuccessful passes, stop and ask a more experienced colleague.'); }
      const y = tipY();
      ves.forEach((v) => {
        const e = ell(v, t);
        if (Math.abs(st.aim - e.cx) > e.rx * 0.95) { v.tent = 0; return; }
        const top = e.cy - e.ry * Math.sqrt(Math.max(0, 1 - ((st.aim - e.cx) / e.rx) ** 2));
        const bot = e.cy + (e.cy - top);
        if (!v.punct) {
          if (st.adv > 0 && y >= top) { v.tent = clamp(y - top, 0, 30); if (v.tent > (v.kind === 'artery' ? 7 : (v.tentMax || 16))) { v.punct = true; v.tent = 0; if (v.kind === 'artery' && !v.target) api.info('Bright red, pulsatile flashback.'); } }
          else if (y < top) v.tent = 0;
          if (!v.punct && v.tent > 0) st.depth = Math.min(st.depth, top - 14 + v.tent);
        } else {
          if (y > bot + 3 && !v.back) { v.back = true; api.info('The flashback stopped — you may have gone through the back wall.'); }
          if (y < top - 2) { v.tent = 0; }
        }
      });
      updRead();
    }
    function updRead() {
      const v = inside(T); const fill = $('.pr-syr-fill', body); const rd = $('.pr-us-read', body);
      if (fill) { fill.className = 'pr-syr-fill' + (v ? (v.kind === 'artery' ? ' art' : ' ven') : ''); }
      if (rd) rd.textContent = `Depth ${(st.depth / PXCM).toFixed(1)} cm · pass ${Math.max(1, st.passes)}`;
    }
    const stopLoop = loop(draw);
    const cleanups = [stopLoop];
    if (phase === 'identify') {
      $('[data-comp]', body).onclick = () => { compT = 1; api.rec.compressed = true; };
      cv.addEventListener('click', (ev) => {
        if (api.rec.done) return;
        const r = cv.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * W, y = ((ev.clientY - r.top) / r.height) * H;
        let hit = null; ves.forEach((v) => { const e = ell(v, T); if (qAt(e, x, y) < 1.4) hit = v; });
        if (!hit) { api.err('That isn’t a vessel', 'Look for the black (anechoic) circles. Use Compress to tell vein from artery.'); return; }
        if (hit.target) { api.good(hit.okText || 'That’s the one', hit.why); api.complete(); }
        else if (hit.harmPick) api.harm(hit.pickText || 'Wrong vessel', hit.why); else api.err(hit.pickText || 'Wrong vessel', hit.why);
      });
      api.hint = () => cfg.hint || 'Veins are oval, thin-walled and squash flat when you press; arteries are round, thick-walled, pulsatile and stay open.';
    } else {
      const aim = $('[data-aim]', body);
      aim.oninput = () => {
        const nv = +aim.value;
        if (st.depth > 25 && !st.redirectWarned && Math.abs(nv - st.aim) > 6) { st.redirectWarned = true; api.err('Redirected with the needle deep', 'Withdraw to just under the skin before changing direction; sweeping the tip through tissue lacerates vessels and makes haematoma likely.'); }
        st.aim = nv; ves.forEach((v) => { if (!inside(T)) v.tent = 0; });
      };
      const hold = (btn, dir) => {
        const on = (ev) => { ev.preventDefault(); st.adv = dir; btn.classList.add('held'); };
        const off = () => { if (st.adv === dir) st.adv = 0; btn.classList.remove('held'); };
        btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off); btn.addEventListener('pointerleave', off); btn.addEventListener('pointercancel', off);
        btn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') on(e); }); btn.addEventListener('keyup', off);
      };
      hold($('[data-adv]', body), 1); hold($('[data-wd]', body), -1);
      const key = (e) => { if (api.rec.done || !$('#proc').classList.contains('active')) return; if (e.key === 'ArrowDown') { st.adv = 1; e.preventDefault(); } else if (e.key === 'ArrowUp') { st.adv = -1; e.preventDefault(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { aim.value = +aim.value + (e.key === 'ArrowLeft' ? -6 : 6); aim.oninput(); e.preventDefault(); } };
      const keyUp = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') st.adv = 0; };
      window.addEventListener('keydown', key); window.addEventListener('keyup', keyUp);
      cleanups.push(() => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', keyUp); });
      $('[data-conf]', body).onclick = () => {
        if (api.rec.done) return;
        const v = inside(T);
        if (!v) {
          const back = ves.find((x) => x.back && x.target);
          if (back) api.err('No flashback — through the back wall', 'Withdraw slowly while aspirating: the flashback returns as the tip comes back into the lumen.');
          else api.err('No flashback', 'The syringe is empty, so the tip is not in a vessel. Watch the tip on the screen and aim for the centre of the target.');
          return;
        }
        if (v.target) {
          const e = ell(v, T); const off = Math.abs(st.aim - e.cx) / e.rx;
          api.good(v.kind === 'artery' ? 'Pulsatile bright red flashback' : 'Dark, non-pulsatile flashback', off > 0.6 ? 'You are in, but near the edge of the vessel — a centred tip makes the wire more likely to pass.' : 'Tip centred in the lumen. Keep the needle still.');
          st.conf = true; $('[data-conf]', body).disabled = true; $$('[data-adv],[data-wd]', body).forEach((b) => (b.disabled = true)); aim.disabled = true;
          api.complete();
        } else {
          const nt = v.needleText || v.pickText || 'Needle in the wrong vessel'; if (cfg.wrongHarm) api.harm(nt, v.why); else api.err(nt, v.why);
          api.info('Withdraw the needle and apply firm pressure, then try again.');
        }
      };
      api.hint = () => { const t = ves.find((v) => v.target); return `Line the entry point up over the centre of the ${t.kind === 'artery' ? 'artery' : 'vein'} (the blue marker), then advance slowly. Expect the wall to dent (“tent”) before the needle pops in.`; };
    }
    return () => cleanups.forEach((f) => f());
  };

  // ======================================================================
  // Video laryngoscopy
  // ======================================================================
  KINDS.laryngo = function (body, s, api) {
    const W = 520, H = 380; const lv = R.lv; const cfg = Object.assign({}, s.lar || {}); let lastV = -1;
    const maxAtt = cfg.maxAttempts || 3;
    const st = { d: 0, lift: 0, elm: false, bougie: false, attempts: 1, soil: !!cfg.soil, suctioned: 0, t0: null, spo2: cfg.spo2Start || 99, harmed: false, done: false, warned92: false, abandon: 0 };
    body.innerHTML = `
      <div class="pr-lar">
        <div class="pr-lar-screen"><canvas></canvas><div class="pr-lar-hud"><span data-att></span><span data-cl></span></div></div>
        <div class="pr-lar-ctl">
          <label class="pr-range">Blade insertion <input type="range" min="0" max="100" value="0" data-d aria-label="Blade insertion depth"></label>
          <label class="pr-range">Lift along the handle <input type="range" min="0" max="100" value="0" data-l aria-label="Lift along the handle"></label>
          <div class="pr-lar-btns">
            <button class="btn" data-suc>Suction (Yankauer)</button>
            <button class="btn" data-elm aria-pressed="false">External laryngeal manipulation</button>
            <button class="btn" data-bg>Pass bougie</button>
            <button class="btn primary" data-tube>Pass tube</button>
            <button class="btn" data-ab>Abandon attempt &amp; reoxygenate</button>
          </div>
          <p class="muted small" data-msg></p>
        </div>
      </div>`;
    const cv = $('canvas', body); const ctx = setupCanvas(cv, W, H);
    const dI = $('[data-d]', body), lI = $('[data-l]', body), msg = $('[data-msg]', body);
    let warnedDeep = false, warnedTeeth = false;
    dI.oninput = () => { st.d = +dI.value; if (st.t0 == null) st.t0 = performance.now(); };
    lI.oninput = () => { st.lift = +lI.value; if (st.t0 == null) st.t0 = performance.now(); if (st.lift > 85 && st.d < 45 && !warnedTeeth) { warnedTeeth = true; api.err('Levered on the upper teeth', 'Lift up and away along the line of the handle with the blade tip in the vallecula. Rocking back on the teeth breaks incisors and doesn’t improve the view.'); } };
    const placement = () => { const d = st.d; if (d < 40) return 0; if (d < 55) return ((d - 40) / 15) * 0.7; if (d <= 74) return 1; if (d <= 82) return 0.75; return 0; };
    const exposure = () => { if (st.soil) return 0; const liftEff = clamp((st.lift - 25) / 55, 0, 1); let e = liftEff * placement(); if (placement() > 0) e += (st.elm ? 0.18 : 0); e -= cfg.grade3 ? (st.elm ? 0.73 : 0.65) : 0; return clamp(e, 0, 1); };
    const grade = () => { if (st.d < 30) return '—'; if (st.d > 82) return 'oes'; const e = exposure(); if (e >= 0.8) return '1'; if (e >= 0.6) return '2a'; if (e >= 0.4) return '2b'; if (e >= 0.2) return '3a'; return st.d >= 40 ? '3b' : '—'; };
    const CLTXT = { '1': 'Cormack–Lehane 1: full view of the cords', '2a': 'Cormack–Lehane 2a: partial view of the cords', '2b': 'Cormack–Lehane 2b: arytenoids only', '3a': 'Cormack–Lehane 3a: epiglottis, can be lifted', '3b': 'Cormack–Lehane 3b: epiglottis stuck to the posterior wall', oes: 'Too deep: that’s the oesophagus', '—': '' };
    function draw(t) {
      // SpO2 during apnoea
      if (st.t0 != null && !st.done) {
        const ap = (performance.now() - st.t0) / 1000;
        const start = cfg.desatStart != null ? cfg.desatStart : 50, rate = cfg.desatRate || 0.25;
        st.spo2 = clamp((st.spo2Base || cfg.spo2Start || 99) - Math.max(0, ap - start) * rate, 55, 100);
        if (Math.round(st.spo2) !== lastV) { lastV = Math.round(st.spo2); api.vitals({ spo2: st.spo2, alarm: st.spo2 < 90 ? ['spo2'] : [] }); }
        if (st.spo2 < 93 && !st.warned92) { st.warned92 = true; api.info(`SpO₂ ${Math.round(st.spo2)}% and falling.`); }
        if (st.spo2 < 88 && !st.harmed) { st.harmed = true; api.harm('Carried on while the patient desaturated', 'Set a limit before you start (e.g. stop at SpO₂ 93% or a falling trend): abandon, reoxygenate with a two-person facemask technique and optimise before another attempt.'); }
      }
      const g = grade(), e = exposure();
      // frame
      ctx.fillStyle = '#0a0d14'; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(18, 14, W - 36, H - 28, 26) : ctx.rect(18, 14, W - 36, H - 28); ctx.clip();
      const bgG = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 300); bgG.addColorStop(0, '#7a2c2a'); bgG.addColorStop(1, '#2a0d0d'); ctx.fillStyle = bgG; ctx.fillRect(0, 0, W, H);
      if (st.d < 30) {
        // tongue fills the view
        const tg = ctx.createLinearGradient(0, 0, 0, H); tg.addColorStop(0, '#c9706a'); tg.addColorStop(1, '#8d3f3d'); ctx.fillStyle = tg; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.arc((i * 97) % W, (i * 53 + st.d * 3) % H, 3 + (i % 4), 0, 6.3); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '600 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText(st.d < 5 ? 'Blade out of the mouth' : 'Tongue — keep advancing in the midline', W / 2, H / 2); ctx.textAlign = 'start';
      } else {
        const p = clamp((st.d - 30) / 45, 0, 1);
        const deep = st.d > 82;
        const sc = deep ? 1.35 : 0.62 + 0.5 * p;
        const oy = deep ? -60 : 186 + (1 - p) * 34 - st.lift * 0.25 * placement();
        ctx.save(); ctx.translate(W / 2, oy); ctx.scale(sc, sc);
        // posterior pharyngeal wall and oesophageal inlet
        const pw = ctx.createRadialGradient(0, 30, 20, 0, 30, 320); pw.addColorStop(0, '#9a4542'); pw.addColorStop(0.6, '#74302e'); pw.addColorStop(1, '#3e1413'); ctx.fillStyle = pw; ctx.fillRect(-420, -420, 840, 840);
        ctx.fillStyle = '#2a0808'; ctx.beginPath(); ctx.ellipse(0, 104, 46, 9, 0, 0, 6.3); ctx.fill();
        ctx.strokeStyle = 'rgba(255,200,190,.18)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 104, 50, 12, 0, 0, 6.3); ctx.stroke();
        // piriform fossae
        ctx.fillStyle = '#3a1010'; [-1, 1].forEach((sd) => { ctx.beginPath(); ctx.ellipse(sd * 88, 22, 22, 46, sd * 0.25, 0, 6.3); ctx.fill(); });
        // laryngeal inlet: aryepiglottic folds
        ctx.fillStyle = '#c0605a'; ctx.beginPath(); ctx.moveTo(-64, -72); ctx.bezierCurveTo(-78, -10, -58, 50, -30, 74); ctx.lineTo(30, 74); ctx.bezierCurveTo(58, 50, 78, -10, 64, -72); ctx.closePath(); ctx.fill();
        // vestibule
        ctx.fillStyle = '#7a2a2a'; ctx.beginPath(); ctx.moveTo(-48, -60); ctx.bezierCurveTo(-58, -6, -44, 44, -24, 62); ctx.lineTo(24, 62); ctx.bezierCurveTo(44, 44, 58, -6, 48, -60); ctx.closePath(); ctx.fill();
        // ventricular (false) folds
        ctx.fillStyle = '#d27a70'; [-1, 1].forEach((sd) => { ctx.beginPath(); ctx.moveTo(sd * 3, -46); ctx.lineTo(sd * 42, 48); ctx.lineTo(sd * 30, 54); ctx.lineTo(sd * 2, -38); ctx.closePath(); ctx.fill(); });
        // rima glottidis and trachea
        ctx.fillStyle = '#140303'; ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(-24, 50); ctx.lineTo(24, 50); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(190,110,100,.55)'; ctx.lineWidth = 2; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(0, 14 + k * 12, 8 + k * 4, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
        // true vocal cords
        ctx.fillStyle = '#f4ece4'; [-1, 1].forEach((sd) => { ctx.beginPath(); ctx.moveTo(sd * 1, -40); ctx.lineTo(sd * 26, 50); ctx.lineTo(sd * 19, 52); ctx.lineTo(0, -34); ctx.closePath(); ctx.fill(); });
        // arytenoids (corniculate and cuneiform bumps) and interarytenoid notch
        [-1, 1].forEach((sd) => { ctx.fillStyle = '#c96a62'; ctx.beginPath(); ctx.ellipse(sd * 24, 64, 15, 12, 0, 0, 6.3); ctx.fill(); ctx.fillStyle = '#d98078'; ctx.beginPath(); ctx.ellipse(sd * 40, 50, 9, 11, sd * 0.4, 0, 6.3); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(sd * 22, 60, 5, 3, 0, 0, 6.3); ctx.fill(); });
        ctx.fillStyle = '#5a1e1d'; ctx.beginPath(); ctx.ellipse(0, 74, 9, 5, 0, 0, 6.3); ctx.fill();
        if (!deep) {
          // tongue base and vallecula above the epiglottis
          const tg = ctx.createLinearGradient(0, -260, 0, -70); tg.addColorStop(0, '#b4554f'); tg.addColorStop(1, '#a04843'); ctx.fillStyle = tg;
          ctx.beginPath(); ctx.moveTo(-420, -420); ctx.lineTo(420, -420); ctx.lineTo(420, -120); ctx.bezierCurveTo(200, -100, 90, -66, 0, -66); ctx.bezierCurveTo(-90, -66, -200, -100, -420, -120); ctx.closePath();
          ctx.save(); ctx.shadowColor = 'rgba(40,5,5,.6)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6; ctx.fill(); ctx.restore();
          ctx.fillStyle = 'rgba(255,190,180,.18)'; for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.arc(-150 + ((i * 53) % 300), -230 + ((i * 37) % 150), 7 + (i % 3) * 3, 0, 6.3); ctx.fill(); }
          ctx.fillStyle = '#6e2826'; ctx.beginPath(); ctx.ellipse(0, -76, 70, 9, 0, 0, 6.3); ctx.fill(); // vallecula shadow
          // epiglottis: lifted out of the way as exposure improves
          const tip = -46 + (1 - e) * 140, mid = (-72 + tip) / 2;
          const eg = ctx.createLinearGradient(0, -72, 0, tip); eg.addColorStop(0, '#e9b2a6'); eg.addColorStop(1, '#f1c9bd');
          ctx.fillStyle = eg; ctx.beginPath(); ctx.moveTo(-66, -74); ctx.bezierCurveTo(-72, mid, -44, tip, 0, tip + 6); ctx.bezierCurveTo(44, tip, 72, mid, 66, -74); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(140,50,45,.45)'; ctx.lineWidth = 2.5; ctx.stroke();
          ctx.strokeStyle = 'rgba(200,80,80,.35)'; ctx.lineWidth = 1.2; [-18, 4, 22].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, -70); ctx.quadraticCurveTo(x * 1.3, mid, x * 0.6, tip - 4); ctx.stroke(); });
          // blade tip in the vallecula
          if (placement() >= 0.7) { const bg2 = ctx.createLinearGradient(0, -110, 0, -78); bg2.addColorStop(0, '#9aa3b2'); bg2.addColorStop(1, '#e6eaf1'); ctx.fillStyle = bg2; ctx.beginPath(); ctx.moveTo(-58, -300); ctx.lineTo(58, -300); ctx.lineTo(44, -82); ctx.quadraticCurveTo(0, -70, -44, -82); ctx.closePath(); ctx.fill(); }
        } else {
          ctx.fillStyle = '#9aa3b2'; ctx.beginPath(); ctx.moveTo(-58, -120); ctx.lineTo(58, -120); ctx.lineTo(40, 40); ctx.quadraticCurveTo(0, 54, -40, 40); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
        if (st.bougie) { ctx.strokeStyle = '#3d7bdc'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(W - 20, H - 10); ctx.quadraticCurveTo(W / 2 + 70, oy + 30 * sc, W / 2, oy + 10 * sc); ctx.stroke(); }
        // camera light falloff
        const vg = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 330); vg.addColorStop(0, 'rgba(255,240,230,.08)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      }
      if (st.soil) {
        ctx.fillStyle = 'rgba(120,95,30,.85)'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.62, 210, 120 - st.suctioned * 25, 0, 0, 6.3); ctx.fill();
        ctx.fillStyle = 'rgba(160,130,50,.7)'; for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.arc(W / 2 - 180 + (i * 37) % 360, H * 0.55 + ((i * 29) % 80), 6, 0, 6.3); ctx.fill(); }
      }
      ctx.restore();
      // HUD
      $('[data-att]', body).textContent = `Attempt ${st.attempts}${st.attempts > maxAtt ? ' (over limit)' : ` of ${maxAtt}`}`;
      $('[data-cl]', body).textContent = lv === 'consultant' ? '' : (CLTXT[g] || '');
      if (st.d > 82 && !warnedDeep && lv !== 'consultant') { warnedDeep = true; msg.textContent = 'Too deep — withdraw slowly until the epiglottis drops into view.'; }
    }
    const stop = loop(draw);
    $('[data-suc]', body).onclick = () => { if (!st.soil) { api.info('Nothing to suction.'); return; } st.suctioned++; if (st.suctioned >= 3) { st.soil = false; api.good('Airway cleared', 'Lead with the suction catheter and keep it in the left side of the mouth (SALAD), then advance the blade.'); } else msg.textContent = 'Keep suctioning…'; };
    const elmB = $('[data-elm]', body); elmB.onclick = () => { st.elm = !st.elm; elmB.setAttribute('aria-pressed', st.elm); elmB.classList.toggle('on', st.elm); };
    const failAttempt = (why) => {
      st.attempts++; st.bougie = false; st.d = 0; st.lift = 0; dI.value = 0; lI.value = 0;
      st.t0 = null; st.spo2Base = Math.max(st.spo2, 96); st.spo2 = st.spo2Base; st.warned92 = false;
      if (why) msg.textContent = why;
      if (st.attempts === maxAtt + 1) api.err('Fourth attempt', 'DAS 2025: no more than three attempts at laryngoscopy; a fourth only by a more experienced colleague. Call for help and consider declaring failed intubation and moving to Plan B.');
      if (st.attempts > maxAtt + 1) api.harm('Persistent attempts at intubation', 'Repeated laryngoscopy causes airway trauma and swelling and turns a difficult airway into a CICO. Declare failed intubation: Plan B (supraglottic airway).');
    };
    $('[data-ab]', body).onclick = () => {
      if (api.rec.done) return;
      if (cfg.expectAbandon && !st.abandon && st.spo2 < 94) { st.abandon = 1; api.good('Right call', 'Stopping the attempt to reoxygenate is the correct response to falling saturations.'); }
      else if (st.spo2 >= 94 && !cfg.expectAbandon) api.info('Attempt abandoned. Facemask ventilation between attempts.');
      failAttempt('Blade out. Two-person facemask ventilation with an oropharyngeal airway; SpO₂ recovering. Optimise position, kit and technique before the next attempt.');
      if (cfg.expectAbandon) { cfg.desatStart = 45; cfg.desatRate = 0.25; }
    };
    $('[data-bg]', body).onclick = () => {
      if (api.rec.done) return; const g = grade();
      if (g === '—') { api.info('Get a view first.'); return; }
      if (g === 'oes') { failAttempt(); api.err('Bougie into the oesophagus', 'No clicks, no hold-up: you were too deep, looking at the oesophagus.'); return; }
      if (g === '3b') { failAttempt(); api.err('Blind bougie with a 3b view', 'With the epiglottis stuck down a bougie is likely to go into the oesophagus. Improve the view first: blade in the vallecula, lift, external laryngeal manipulation, or change device.'); return; }
      st.bougie = true; api.good(g === '1' || g === '2a' ? 'Bougie through the cords' : 'Clicks on the tracheal rings and hold-up felt', g === '1' || g === '2a' ? 'Railroad the tube over the bougie, rotating 90° anticlockwise if it catches on the arytenoids.' : 'Bougie in the trachea. Keep the laryngoscope in, railroad the tube with a quarter turn anticlockwise.');
    };
    $('[data-tube]', body).onclick = () => {
      if (api.rec.done) return; const g = grade();
      if (st.soil) { failAttempt(); api.err('Tube passed through soiling', 'You couldn’t see the glottis through the vomit. Suction first: lead with the Yankauer.'); return; }
      if (g === '—') { api.info('Get a view first.'); return; }
      const ok = st.bougie || g === '1' || g === '2a';
      if (!ok) {
        if (g === 'oes' || g === '3b') { failAttempt(); api.err('Tube passed without seeing the cords', 'That attempt went into the oesophagus. Never pass a tube you have not seen go through the cords (or a bougie with clicks/hold-up).'); }
        else { failAttempt(); api.err(`Tube without a bougie at grade ${g}`, 'With only the arytenoids or epiglottis in view, use a bougie (and external laryngeal manipulation) rather than aiming the tube blind.'); }
        return;
      }
      st.done = true; api.vitals({ spo2: Math.max(st.spo2, 94) });
      api.good('Tube through the cords', st.attempts === 1 ? 'First-pass success.' : `Intubated on attempt ${st.attempts}.`);
      if (cfg.expectAbandon && !st.abandon && !st.harmed) api.err('Did not stop to reoxygenate', 'You were lucky this time. Abandon an attempt when saturations fall and reoxygenate first.');
      ['[data-d]', '[data-l]'].forEach((q) => ($(q, body).disabled = true)); $$('.pr-lar-btns button', body).forEach((b) => (b.disabled = true));
      api.rec.attempts = st.attempts;
      api.complete();
    };
    api.hint = () => {
      const g = grade();
      if (st.soil) return 'Suction first — you can’t see through vomit.';
      if (st.d < 50) return 'Advance the blade in the midline until the tip sits in the vallecula (just in front of the epiglottis).';
      if (st.d > 80) return 'You are too deep. Withdraw slowly.';
      if (st.lift < 60) return 'Lift up along the handle to bring the larynx into view.';
      if (g === '2b' || g === '3a') return cfg.grade3 ? 'Add external laryngeal manipulation, then pass a bougie and feel for clicks and hold-up.' : 'Try external laryngeal manipulation, or use a bougie.';
      return 'Pass the tube while you can see the cords.';
    };
    return stop;
  };

  // ======================================================================
  // Waveforms and bottles (for choose/info stages)
  // ======================================================================
  function waveAnim(cv, vis) {
    const W = 560, H = vis.h || 200; const ctx = setupCanvas(cv, W, H);
    const fn = WAVES[vis.type]; if (!fn) return null;
    return loop((t) => { ctx.clearRect(0, 0, W, H); fn(ctx, t, W, H, vis); });
  }
  const WAVES = {};
  function monitorBg(ctx, W, H, title, colour, rightText) {
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1; for (let x = 0; x < W; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = colour; ctx.font = '700 13px system-ui'; ctx.fillText(title, 10, 18);
    if (rightText) { ctx.font = '800 26px system-ui'; ctx.textAlign = 'right'; ctx.fillText(rightText, W - 12, 34); ctx.textAlign = 'start'; }
  }
  function sweep(ctx, W, H, t, span, yFn, colour, top, bottom) {
    // erase-bar sweep: x = position in current window
    const now = t % span; ctx.strokeStyle = colour; ctx.lineWidth = 2.2; ctx.beginPath();
    let pen = false;
    for (let x = 0; x < W - 70; x += 2) {
      const tx = (x / (W - 70)) * span; const gap = tx > now && tx < now + span * 0.04;
      if (gap) { pen = false; continue; }
      const tt = tx <= now ? t - (now - tx) : t - (now - tx) - span;
      const v = yFn(tt); if (v == null) { pen = false; continue; }
      const y = bottom - v * (bottom - top);
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // capnography: shape normal | none | decay | shark | cpr | low
  WAVES.capno = (ctx, t, W, H, v) => {
    const RR = v.rr || 14, T = 60 / RR;
    const shape = v.shape || 'normal';
    const peak = shape === 'low' ? 0.35 : shape === 'decay' ? 0.6 : 0.78;
    const yFn = (tt) => {
      if (shape === 'none') return 0.01;
      const b = Math.floor(tt / T), ph = (tt - b * T) / T;
      let amp = peak; if (shape === 'decay') amp = b < 0 ? 0 : peak * Math.exp(-b * 0.9); if (v.startAt != null && tt < v.startAt) return 0.01;
      if (shape === 'decay' && (v.startAt != null ? tt < v.startAt : false)) return 0.01;
      if (shape === 'cpr') { return 0.18 + 0.05 * Math.sin(tt * 2 * Math.PI * 1.8); }
      let y;
      if (ph < 0.08) y = 0;
      else if (ph < (shape === 'shark' ? 0.45 : 0.16)) { const k = (ph - 0.08) / ((shape === 'shark' ? 0.45 : 0.16) - 0.08); y = shape === 'shark' ? amp * (1 - Math.exp(-k * 2.2)) / (1 - Math.exp(-2.2)) * 0.9 : amp * (0.5 - 0.5 * Math.cos(k * Math.PI)); }
      else if (ph < 0.56) y = (shape === 'shark' ? amp * 0.9 : amp) + (ph - 0.16) * 0.1;
      else if (ph < 0.62) y = amp * (1 - (ph - 0.56) / 0.06);
      else y = 0;
      return Math.max(0.01, y);
    };
    const et = shape === 'none' ? '0.0' : shape === 'low' ? '2.1' : shape === 'decay' ? (t > (v.startAt || 0) + 3 * T ? '0.3' : '1.8') : shape === 'shark' ? '6.8' : shape === 'cpr' ? '1.9' : '5.1';
    monitorBg(ctx, W, H, 'CO₂  kPa', '#ffe066', et);
    ctx.fillStyle = 'rgba(255,224,102,.5)'; ctx.font = '11px system-ui'; ctx.fillText('8', W - 66, 46); ctx.fillText('0', W - 66, H - 14);
    sweep(ctx, W, H, t, v.span || 16, yFn, '#ffe066', 46, H - 16);
  };
  // arterial pressure with optional fast-flush test: damp optimal | under | over ; level offset in mmHg
  function abpBeat(ph) { // 0..1 normalised radial arterial pulse: sharp upstroke, systolic shoulder, dicrotic notch, diastolic run-off
    const ss = (x) => x * x * (3 - 2 * x);
    if (ph < 0.09) return Math.sin((ph / 0.09) * Math.PI / 2) ** 1.6;
    if (ph < 0.32) return 1 - 0.36 * ss((ph - 0.09) / 0.23);
    if (ph < 0.35) return 0.64 - 0.1 * ss((ph - 0.32) / 0.03);
    if (ph < 0.41) return 0.54 + 0.08 * Math.sin(((ph - 0.35) / 0.06) * Math.PI / 2);
    const k = 3.4, x = ph - 0.41;
    return 0.62 * (Math.exp(-k * x) - Math.exp(-k * 0.59)) / (1 - Math.exp(-k * 0.59));
  }
  WAVES.abp = (ctx, t, W, H, v) => {
    const HR = v.hr || 82, T = 60 / HR; const damp = v.damp || 'optimal';
    const sys = v.sys || 124, dia = v.dia || 68; const off = v.offset || 0;
    const flushEvery = v.flush ? 6 : 0;
    const raw = (tt) => {
      const ph = ((tt % T) + T) % T / T;
      let base = abpBeat(ph);
      return dia + (sys - dia) * base + off;
    };
    const yP = (tt) => {
      // fast flush: 0.6 s square to 300 mmHg then response
      if (flushEvery) { const k = ((tt % flushEvery) + flushEvery) % flushEvery; if (k < 0.6) return 250; if (k < 1.6) { const r = k - 0.6; const base = shape(tt); const amp = 250 - base; if (damp === 'optimal') return base + amp * Math.exp(-r * 22) * Math.cos(r * 2 * Math.PI * 14) * -0.6 - amp * Math.exp(-r * 30) * 0.2; if (damp === 'under') return base - amp * 0.55 * Math.exp(-r * 4) * Math.cos(r * 2 * Math.PI * 12); return base + amp * Math.exp(-r * 4.5); } }
      return shape(tt);
    };
    const shape = (tt) => {
      if (damp === 'optimal') return raw(tt);
      if (damp === 'under') { const ph = ((tt % T) + T) % T; const r = ph - 0.06; const ring = r > 0 ? 40 * Math.exp(-r * 9) * Math.sin(r * 2 * Math.PI * 9) : 0; return raw(tt) + ring - (r > 0 && r < 0.05 ? 0 : 6) * (1 - abpBeat(ph / T)); }
      // over-damped: simple low-pass of the beat
      let acc = 0, wsum = 0; for (let k = 0; k < 12; k++) { const w = Math.exp(-k * 0.32); acc += raw(tt - k * 0.02) * w; wsum += w; } const m = acc / wsum; const mean = (sys + 2 * dia) / 3 + off; return mean + (m - mean) * 0.45;
    };
    const lo = 30, hi = 210;
    const yFn = (tt) => (clamp(yP(tt), lo, hi) - lo) / (hi - lo);
    // numerics from displayed trace
    let mx = -1e9, mn = 1e9; for (let k = 0; k < 60; k++) { const tt = t - k * T / 60 - (flushEvery && ((t % flushEvery) < 2) ? 2 : 0); const y = damp === 'over' || damp === 'under' ? yP(tt) : raw(tt); mx = Math.max(mx, y); mn = Math.min(mn, y); }
    const s = Math.round(Math.min(mx, 240)), d = Math.round(mn), m = Math.round((s + 2 * d) / 3);
    monitorBg(ctx, W, H, 'ART  mmHg', '#ff5a5a', v.readout || `${s}/${d} (${m})`);
    ctx.fillStyle = 'rgba(255,90,90,.5)'; ctx.font = '11px system-ui'; [180, 120, 60].forEach((p) => { const y = H - 16 - ((p - lo) / (hi - lo)) * (H - 62); ctx.fillText(p, W - 66, y + 4); ctx.fillRect(W - 74, y, 6, 1); });
    sweep(ctx, W, H, t, v.span || 8, yFn, '#ff5a5a', 46, H - 16);
  };
  // ECG lead II with optional ventricular ectopics
  WAVES.ecg = (ctx, t, W, H, v) => {
    const HR = v.hr || 96, T = 60 / HR;
    const yFn = (tt) => {
      const b = Math.floor(tt / T), ph = (tt - b * T) / T;
      const ect = v.ectopics && (Math.abs(Math.sin(b * 12.9898) * 43758.5453) % 1) < v.ectopics;
      if (ect) { return 0.45 + 0.5 * Math.exp(-(((ph - 0.3) / 0.07) ** 2)) - 0.28 * Math.exp(-(((ph - 0.48) / 0.1) ** 2)); }
      return 0.45 + 0.06 * Math.exp(-(((ph - 0.12) / 0.03) ** 2)) + 0.42 * Math.exp(-(((ph - 0.3) / 0.012) ** 2)) - 0.1 * Math.exp(-(((ph - 0.33) / 0.012) ** 2)) + 0.1 * Math.exp(-(((ph - 0.58) / 0.06) ** 2));
    };
    monitorBg(ctx, W, H, 'ECG  II', '#46e07a', String(HR));
    sweep(ctx, W, H, t, v.span || 6, yFn, '#46e07a', 30, H - 10);
  };
  // underwater seal drain bottle: swing true/false, bubble none|cough|continuous, level (fluid in water seal)
  WAVES.bottle = (ctx, t, W, H, v) => {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface2') || '#eef2f9'; ctx.fillRect(0, 0, W, H);
    const bx = W / 2 - 90, by = 30, bw = 180, bh = H - 50;
    // tubing from top
    const swing = v.swing ? 14 * Math.sin(t * 2 * Math.PI / (v.rrT || 4)) : 0;
    ctx.strokeStyle = '#8aa3c7'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(20, 10); ctx.bezierCurveTo(120, 0, bx + 40, 0, bx + 60, by - 6); ctx.stroke();
    // bottle
    ctx.fillStyle = 'rgba(180,210,255,.18)'; ctx.strokeStyle = '#6b84ad'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 18) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
    const water = by + bh * 0.52; ctx.fillStyle = v.fluid === 'blood' ? 'rgba(170,40,40,.55)' : 'rgba(90,160,230,.45)'; ctx.fillRect(bx + 2, water, bw - 4, by + bh - water - 2);
    ctx.strokeStyle = '#33507d'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bx + 2, water); ctx.lineTo(bx + bw - 2, water); ctx.stroke(); ctx.setLineDash([]);
    // underwater tube
    const tx = bx + 60; const tubeBottom = water + (v.tubeDepth != null ? v.tubeDepth : 26);
    ctx.fillStyle = '#e8eef8'; ctx.strokeStyle = '#6b84ad'; ctx.lineWidth = 2; ctx.fillRect(tx - 7, by - 6, 14, tubeBottom - by + 6); ctx.strokeRect(tx - 7, by - 6, 14, tubeBottom - by + 6);
    // fluid column in tube (swing)
    const col = water - 2 - swing; ctx.fillStyle = 'rgba(90,160,230,.75)'; ctx.fillRect(tx - 5, Math.min(col, tubeBottom - 2), 10, tubeBottom - Math.min(col, tubeBottom - 2));
    // bubbles
    const bubbling = v.bubble === 'continuous' || (v.bubble === 'cough' && (t % 5) < 1.1);
    if (bubbling) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.strokeStyle = '#5a7fb5'; for (let i = 0; i < 9; i++) { const ph = (t * 1.6 + i / 9) % 1; const y = tubeBottom - ph * (tubeBottom - water); const x = tx + Math.sin(i * 2.1 + t * 5) * 9; ctx.beginPath(); ctx.arc(x, y, 3 + (i % 3), 0, 6.3); ctx.fill(); ctx.stroke(); } }
    // labels
    ctx.fillStyle = '#4b5673'; ctx.font = '600 12px system-ui'; ctx.fillText('From patient', 14, 30); ctx.fillText('Water-seal level', bx + bw + 10, water + 4);
    if (v.label) { ctx.font = '700 13px system-ui'; ctx.fillStyle = '#121a2e'; ctx.fillText(v.label, bx + bw + 10, by + 20); }
    if (v.caption) { ctx.font = '600 12px system-ui'; ctx.fillStyle = '#4b5673'; ctx.fillText(v.caption, bx + bw + 10, by + bh - 8); }
  };
  PR.WAVES = WAVES;

  // ======================================================================
  // Finish + debrief
  // ======================================================================
  function finish(outcome) {
    if (!R || R.finished) return;
    stopStage();
    R.finished = true; clearTimeout(R.raf);
    const ms = performance.now() - R.t0;
    const errors = R.rec.reduce((n, r) => n + r.errors, 0), harms = R.rec.reduce((n, r) => n + r.harms, 0);
    const allowed = R.lv === 'junior' ? 3 : R.lv === 'senior' ? 2 : 1;
    if (!outcome) outcome = harms === 0 && errors <= allowed ? 'win' : 'complete';
    R.outcome = outcome; R.ms = ms; R.errors = errors; R.harms = harms;
    record();
    renderSteps();
    renderDebrief();
  }
  function record() {
    if (!R || R.recorded) return; R.recorded = true;
    const P = Prog(); if (!P || !P.record) return;
    const done = R.rec.filter((r) => r.done);
    if (R.outcome === 'ended' && (R.ms < 8000 || !done.length)) return;
    R.saved = P.record({ sid: R.p.id, kind: 'proc', mode: R.mode, probs: R.probs.map((q) => q.id), level: R.lv, outcome: R.outcome, ms: Math.round(R.ms), hints: R.hints, harms: R.harms, errors: R.errors, crit: R.rec.map((r) => ({ t: (r.prob ? '⚠ ' : '') + r.title, d: r.done && !r.errors && !r.harms })), at: new Date().toISOString() });
  }
  function renderDebrief() {
    const host = $('#prStage'); const p = R.p;
    host.className = 'card pr-stage pr-debrief';
    const head = R.outcome === 'win' ? ['good', 'Competent', R.errors ? `Completed safely with ${R.errors} minor mistake${R.errors > 1 ? 's' : ''}.` : 'Every step right first time.'] : R.outcome === 'ended' ? ['warn', 'Ended early', 'You stopped before the end of the procedure.'] : R.harms ? ['bad', 'Unsafe step', `${R.harms} action${R.harms > 1 ? 's' : ''} could have harmed the patient. Review them below.`] : ['warn', 'Not yet competent', `${R.errors} mistakes — more than this grade allows (${R.lv === 'junior' ? 3 : R.lv === 'senior' ? 2 : 1}).`];
    const refKeys = [...new Set([...(p.refs || []), ...R.probs.flatMap((q) => q.refs || [])])];
    const notes = R.rec.flatMap((r) => r.notes.map((n) => Object.assign({ step: r.title, prob: r.prob }, n)));
    const teach = [...(p.keyPoints || []), ...R.probs.map((q) => q.teach).filter(Boolean)];
    host.innerHTML = `
      <div class="pr-result ${head[0]}"><div><p class="eyebrow">${R.mode === 'trouble' ? 'Troubleshooting run' : 'Practise the steps'} · ${LV[R.lv]}</p><h2>${head[1]}</h2><p>${head[2]}</p></div>
        <div class="pr-stats"><div><span>Time</span><b>${fmt(R.ms)}</b></div><div><span>Mistakes</span><b>${R.errors}</b></div><div><span>Unsafe</span><b>${R.harms}</b></div><div><span>Hints</span><b>${R.hints}</b></div></div></div>
      ${R.probs.length ? `<h3>What went wrong in this run</h3><ul class="pr-problist">${R.probs.map((q) => `<li><b>${esc(q.title)}</b> — ${q.summary || ''}</li>`).join('')}</ul>` : ''}
      <h3>Step by step</h3>
      <ol class="pr-review">${R.rec.map((r, k) => `<li class="${!r.done ? 'skip' : r.harms ? 'harm' : r.errors ? 'err' : 'ok'}"><div><b>${r.prob ? '⚠ ' : ''}${esc(r.title)}</b> <span class="muted small">${!r.done ? 'not reached' : r.harms ? 'unsafe' : r.errors ? r.errors + ' mistake' + (r.errors > 1 ? 's' : '') : '✓'}</span></div>${r.notes.length ? `<ul>${r.notes.map((n) => `<li class="${n.k}"><b>${esc(n.t)}</b>${n.why ? ` — ${n.why}` : ''}</li>`).join('')}</ul>` : ''}${R.seq[k].teach && r.done ? `<p class="small pr-rteach">${R.seq[k].teach}</p>` : ''}</li>`).join('')}</ol>
      ${teach.length ? `<h3>Key points</h3><ul class="pr-keys">${teach.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}
      ${refKeys.length ? `<h3>References</h3><ol class="pr-refs">${refKeys.map((k) => `<li>${PR.refs[k] || esc(k)}</li>`).join('')}</ol>` : ''}
      <p class="small pr-save" id="prSave"></p>
      <div class="pr-db-btns"><button class="btn primary" data-again>Run again</button>${p.problems.length ? '<button class="btn" data-trouble>Troubleshoot (random problem)</button>' : ''}<button class="btn" data-hub>All procedures</button></div>`;
    $('[data-again]', host).onclick = () => { const h = `proc/${p.id}/${R.mode}${R.mode === 'trouble' && R.probs.length === 1 && R.fixedProb ? '/' + R.probs[0].id : ''}`; if (location.hash.slice(1) === h) start(p.id, R.mode); else location.hash = h; };
    const tb = $('[data-trouble]', host); if (tb) tb.onclick = () => { const h = `proc/${p.id}/trouble`; if (location.hash.slice(1) === h) start(p.id, 'trouble'); else location.hash = h; };
    $('[data-hub]', host).onclick = () => { location.hash = 'procedures'; };
    $('#prHint').disabled = true; $('#prEnd').disabled = true;
    const sv = $('#prSave'); const P = Prog();
    if (R.saved && sv) R.saved.then((w) => { sv.innerHTML = w === 'cloud' ? `✓ Saved to your progress (${esc(P.user.name || P.user.email)}).` : 'Saved on this device.' + (P.enabled && !P.user ? ' Sign in to keep your progress across devices.' : ''); });
    host.scrollTop = 0; window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function leave() {
    if (R && !R.finished) { stopStage(); clearTimeout(R.raf); const ms = performance.now() - R.t0; R.finished = true; R.ms = ms; R.outcome = 'ended'; R.errors = R.rec.reduce((n, r) => n + r.errors, 0); R.harms = R.rec.reduce((n, r) => n + r.harms, 0); record(); }
    stopStage();
  }

  // ======================================================================
  // Routing + home teaser
  // ======================================================================
  PR.route = function (h) {
    if (!PR.list.length) return false;
    if (h === 'procedures') { leave(); R = null; showScreen(); renderHub(); return true; }
    const m = /^proc\/([\w-]+)\/(steps|trouble)(?:\/([\w-]+))?$/.exec(h);
    if (m) { start(m[1], m[2], m[3]).then(() => { if (R && m[3]) R.fixedProb = true; }); return true; }
    return false;
  };
  PR.leave = () => { leave(); R = null; $$('#proc').forEach((s) => s.classList.remove('active')); };
  PR.renderTeaser = function () {
    const el = document.getElementById('procTeaser'); if (!el || !PR.list.length) return;
    const h = hist();
    el.innerHTML = `<div class="pt-head"><div><h2>Practical procedures</h2><p>Step-by-step practice with hands-on moments, then troubleshoot the things that go wrong.</p></div><a class="cta-dark pt-all" href="#procedures">Open procedures →</a></div>
      <div class="pt-row">${PR.list.map((p) => `<a class="pt-tile ${p.tone || ''}" href="#proc/${p.id}/steps"><span class="pr-ic">${ICON[p.icon] || ''}</span><b>${esc(p.short || p.title)}</b>${PR.locked(p) ? '<small>🔒 Account</small>' : h[p.id] && h[p.id].wins ? '<small>✓ Done</small>' : p.id === PR.FREE ? '<small>Free to try</small>' : ''}</a>`).join('')}</div>`;
  };
  PR.state = () => R; // for testing
  PR.api = () => curApi;
  PR.finish = finish;
})();

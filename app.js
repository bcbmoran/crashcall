/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* UI controller: menu, simulation loop, stopwatch, controls, investigations, hints and debrief. */
(function () {
  const S = window.Sim;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const FIELD = { EM: 'Emergency medicine', ICU: 'Critical care', Anaes: 'Anaesthesia', Paeds: 'Paediatrics', Tutorial: 'Tutorial' };
  const SETTING = { ed: 'ED resus', icu: 'ICU', theatre: 'Theatre', ward: 'Ward', community: 'Community (no hospital kit)', home: 'Home birth (ambulance kit)', cathlab: 'Cardiac catheter lab', delivery: 'Delivery suite' };
  const SHOCKS = ['Hypovolaemic', 'Distributive', 'Cardiogenic', 'Obstructive', 'Other'];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('resussim.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('resussim.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  // Line icons for the case toolbar
  const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  S.soundIcon = (on) => { const b = $('#soundBtn'); if (!b) return; b.innerHTML = svg('<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500z"/>' + (on ? '<path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>' : '<path d="M16 9.500l5 5M21 9.500l-5 5"/>')) + `<span class="only-phone">Sound ${on ? 'on' : 'off'}</span>`; b.setAttribute('aria-label', on ? 'Sound on. Press to mute' : 'Sound off. Press to turn on'); };
  const pauseIcon = (paused) => { const b = $('#pauseBtn'); b.innerHTML = svg(paused ? '<path d="M7 5l12 7-12 7z" fill="currentColor"/>' : '<path d="M8 5v14M16 5v14" stroke-width="3.500"/>'); b.setAttribute('aria-label', paused ? 'Resume' : 'Pause'); };
  const fmt = (ms) => { const s = ms / 1000, m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
  const shockKey = (s) => (s.shock ? s.shock.split(' ')[0] : 'Other');
  // { sid: { n, wins } } from this user's attempts (account history when signed in, otherwise this device)
  function histMap() {
    const out = {}; const P0 = S.Progress; if (!P0 || !P0.attempts) return out;
    try { (P0.attempts() || []).forEach((a) => { const h = (out[a.sid] = out[a.sid] || { n: 0, wins: 0 }); h.n++; if (a.outcome === 'win') h.wins++; }); } catch (e) { /* ignore */ }
    return out;
  }

  // ---------------- theme ----------------
  const savedTheme = store.get('theme', null);
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;
  $('#themeBtn').onclick = () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const nx = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nx; store.set('theme', nx);
  };

  // ---------------- home ----------------
  const filt = { field: ['EM', 'ICU', 'Anaes', 'Paeds', 'Tutorial'].includes(store.get('libField', 'EM')) ? store.get('libField', 'EM') : 'EM', shock: 'All' };
  function chips(el, list, key) {
    el.innerHTML = ['All', ...list].map((x) => `<button class="chip ${filt[key] === x ? 'on' : ''}" data-v="${x}">${x === 'All' ? (key === 'field' ? 'All fields' : 'All types') : FIELD[x] || x}</button>`).join('');
    $$('.chip', el).forEach((b) => (b.onclick = () => { filt[key] = b.dataset.v; renderHome(); }));
  }
  const lib = { key: null, n: 12 };
  function renderHome() {
    if (S.Proc && S.Proc.renderTeaser) S.Proc.renderTeaser();
    // Library tabs: one field at a time (search still looks across every field)
    const TABS = [['Tutorial', 'Tutorials'], ['EM', FIELD.EM], ['ICU', FIELD.ICU], ['Anaes', FIELD.Anaes], ['Paeds', FIELD.Paeds]];
    const inField = (s, f) => (f === 'Tutorial' ? !!s.tutorial : !s.tutorial && s.field === f);
    const ft = $('#fieldChips');
    if (ft) {
      ft.innerHTML = TABS.map(([k, t]) => `<button class="ftab ${k}${filt.field === k ? ' on' : ''}" role="tab" aria-selected="${filt.field === k}" data-ft="${k}"><span class="dot"></span>${t}<span class="n">${S.SCENARIOS.filter((s) => inField(s, k)).length}</span></button>`).join('');
      $$('[data-ft]', ft).forEach((b) => (b.onclick = () => { filt.field = b.dataset.ft; store.set('libField', filt.field); renderHome(); }));
    }
    const best = store.get('best', {});
    const guest = P && P.enabled && !P.user;
    const si = $('#libSearch'), q = si ? si.value.trim().toLowerCase() : '';
    const words = q.split(/\s+/).filter(Boolean);
    // In blind mode only the stem and field are searchable, so titles and diagnoses stay hidden.
    const hay = (s) => (blindOn() && !s.tutorial ? [s.stem, FIELD[s.field]] : [s.title, s.stem, s.shock, s.category, FIELD[s.field], s.id]).join(' ').toLowerCase();
    let list = S.SCENARIOS.filter((s) => (q ? true : inField(s, filt.field)) && (filt.shock === 'All' || shockKey(s) === filt.shock) && words.every((w) => hay(s).includes(w)));
    // Library order: tutorials, then by field, then grouped by shock type / category, then difficulty
    const FORD = ['Tutorial', 'EM', 'ICU', 'Anaes', 'Paeds'];
    const grp = (s) => (s.tutorial ? '0' : s.shock ? '1' + shockKey(s) : '2' + (s.category || 'Other'));
    list = list.slice().sort((a, b) => (a.tutorial ? 0 : 1) - (b.tutorial ? 0 : 1) || FORD.indexOf(a.field) - FORD.indexOf(b.field) || grp(a).localeCompare(grp(b)) || String(a.category || '').localeCompare(String(b.category || '')) || (a.difficulty || 0) - (b.difficulty || 0) || a.title.localeCompare(b.title));
    const hist = histMap();
    // Guests: within each field, the free scenario first, then the ones that need an account.
    if (guest) { const fk = (s) => (s.tutorial ? -1 : FORD.indexOf(s.field)); const rank = (s) => (isLocked(s) ? 1 : 0); list = list.map((s, i) => [s, i]).sort((a, b) => fk(a[0]) - fk(b[0]) || rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]); }
    const cnt = $('#libCount'); if (cnt) cnt.textContent = q ? `${list.length} match${list.length === 1 ? '' : 'es'} across all fields` : `${(TABS.find((t) => t[0] === filt.field) || TABS[0])[1]} · ${list.length} scenario${list.length === 1 ? '' : 's'}`;
    const gb = $('#guestBanner'); if (gb) { gb.hidden = !guest; gb.innerHTML = guest ? `<span>👋 <b>Guest mode:</b> try the tutorial and one scenario from each field. <a href="#" data-gsign>Sign in or create a free account</a> to unlock all ${S.SCENARIOS.filter((s) => !s.tutorial).length} scenarios and save your progress.</span>` : ''; const a = gb.querySelector('[data-gsign]'); if (a) a.onclick = (ev) => { ev.preventDefault(); if (P) P.pending = null; S.Account && S.Account.open(); }; }
    let lastField = null;
    const head = (s) => { const f = s.tutorial ? 'Tutorial' : s.field; if (f === lastField || !q) return ''; lastField = f; return `<h3 class="lib-sec">${f === 'Tutorial' ? 'Tutorials' : FIELD[f]} <span class="muted small">${full.filter((x) => (x.tutorial ? 'Tutorial' : x.field) === f).length}</span></h3>`; };
    const badge = (s) => { const h = hist[s.id]; if (!h || s.tutorial) return ''; return h.wins ? `<span class="done-badge win" title="Stabilised ${h.wins} of ${h.n} attempt${h.n === 1 ? '' : 's'}">✓</span>` : `<span class="done-badge tried" title="Attempted ${h.n} time${h.n === 1 ? '' : 's'} — not yet stabilised">✓</span>`; };
    // Show a short first page of cards; "Show more" reveals the rest. A new tab or search starts from the top again.
    const page = matchMedia('(max-width: 640px)').matches ? 6 : 12, key = filt.field + '|' + q;
    if (lib.key !== key) { lib.key = key; lib.n = page; }
    const total = list.length, full = list; list = list.slice(0, lib.n);
    const more = $('#libMore'); if (more) { more.hidden = total <= lib.n; more.textContent = `Show ${Math.min(page * 2, total - lib.n)} more (${total - lib.n} left)`; more.onclick = () => { const i = lib.n; lib.n += page * 2; renderHome(); const c = $$('.scn')[i]; if (c) c.focus({ preventScroll: true }); }; }
    $('#scnGrid').innerHTML = list.map((s) => `${head(s)}<button class="scn${isLocked(s) ? ' locked' : ''}" data-id="${s.id}">${badge(s)}
        <div class="meta"><span class="tag ${s.field}">${FIELD[s.field]}</span><span>${blindOn() && !s.tutorial ? '' : esc(s.shock || s.category || '')}</span></div>
        <h3>${blindOn() && !s.tutorial ? 'Hidden case ' + caseCode(s.id).toUpperCase() : esc(s.title)}</h3><p>${esc(s.stem)}</p>
        <div class="meta"><span class="diff" title="Difficulty">${'●'.repeat(s.difficulty)}${'○'.repeat(3 - s.difficulty)}</span>${isLocked(s) ? '<span class="lock-tag">🔒 Sign in</span>' : P && P.enabled && !P.user && !s.tutorial ? '<span class="free-tag">Free to try</span>' : ''}${best[s.id] ? `<span>Best ${fmt(best[s.id])}</span>` : ''}</div></button>`).join('') || (q ? `<p class="muted">No scenarios match “${esc(q)}”.</p>` : '<p class="muted">No scenarios match these filters.</p>');
    $$('.scn').forEach((b) => (b.onclick = () => go(b.dataset.id)));
  }
  const blindOn = () => !!store.get('blind', false);
  const ls = $('#libSearch'); if (ls) { ls.oninput = () => renderHome(); ls.onkeydown = (ev) => { if (ev.key === 'Escape') { ls.value = ''; renderHome(); } }; }
  const caseCode = (id) => (S.SCENARIOS.findIndex((x) => x.id === id) * 7919 + 1013).toString(36);
  const fromCode = (c) => { const i = (parseInt(c, 36) - 1013) / 7919; return S.SCENARIOS[i] ? S.SCENARIOS[i].id : null; };
  // ---- grade-based difficulty ----
  const levelId = () => (S.LEVELS[store.get('level', 'senior')] ? store.get('level', 'senior') : 'senior');
  function renderLevels() {
    const seg = $('#levelSeg'); if (!seg) return;
    seg.innerHTML = Object.values(S.LEVELS).map((l) => `<button role="radio" aria-checked="${l.id === levelId()}" class="${l.id === levelId() ? 'on' : ''}" data-lv="${l.id}">${l.name}<small>${l.who}</small></button>`).join('');
    $('#levelBlurb').textContent = S.LEVELS[levelId()].blurb;
    $$('[data-lv]', seg).forEach((b) => (b.onclick = () => { store.set('level', b.dataset.lv); renderLevels(); }));
  }
  renderLevels();
  const bt = $('#blindToggle'); if (bt) { bt.checked = blindOn(); bt.onchange = () => { store.set('blind', bt.checked); renderHome(); }; }
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  // Random scenario pool: all / not tried yet / tried before (from this user's progress history)
  const randMode = () => store.get('randMode', 'all');
  function pool(list) {
    const h = histMap(), m = randMode();
    return m === 'new' ? list.filter((s) => !h[s.id]) : m === 'done' ? list.filter((s) => h[s.id]) : list;
  }
  function randomFrom(list, field) {
    const pl = playable(pool(list));
    if (!pl.length) { toast(randMode() === 'new' ? 'You have tried every scenario here — choose "All" or "Tried before".' : randMode() === 'done' ? 'You have not tried any scenarios here yet — choose "All" or "New to me".' : 'No scenarios available.', 'warn'); return; }
    go(pick(pl).id, field);
  }
  function renderRandMode() {
    const el = $('#randMode'); if (!el) return;
    const opts = [['all', 'All'], ['new', 'New to me'], ['done', 'Tried before']];
    el.innerHTML = opts.map(([k, t]) => `<button class="${randMode() === k ? 'on' : ''}" data-rm="${k}" role="radio" aria-checked="${randMode() === k}">${t}</button>`).join('');
    $$('[data-rm]', el).forEach((b) => (b.onclick = () => { store.set('randMode', b.dataset.rm); renderRandMode(); }));
  }
  renderRandMode();
  $('#randomAll').onclick = () => randomFrom(S.SCENARIOS.filter((s) => !s.tutorial));
  const tb = $('#tutBtn'); if (tb) tb.onclick = () => go('tutorial');
  const tg = $('#tutGaBtn'); if (tg) tg.onclick = () => go('tutorial-ga');
  $$('[data-field]').forEach((b) => (b.onclick = () => randomFrom(S.SCENARIOS.filter((s) => s.field === b.dataset.field && !s.tutorial), b.dataset.field)));
  function go(id, field) { const s = S.SCENARIOS.find((x) => x.id === id); location.hash = blindOn() && s && !s.tutorial ? 'case/' + caseCode(id) : 'play/' + id; state.fieldMode = field || null; }

  // ---------------- sim state ----------------
  const state = { scn: null, eng: null, mon: null, pv: null, running: false, paused: true, elapsed: 0, last: 0, acc: 0, uiT: 0, hints: 0, results: [], tab: 'exam', fieldMode: null, stopAnim: null, hintTimer: null };

  const P = S.Progress;
  const isLocked = (s) => !!(P && P.locked(s));
  const playable = (list) => list.filter((s) => !isLocked(s));
  function lockPrompt(scn) {
    if (P) P.pending = scn ? scn.id : null;
    const free = S.SCENARIOS.filter((s) => P && P.FREE.includes(s.id));
    openModal('Sign in to unlock', `<div class="lock-box"><p>🔒 ${scn && !blindOn() ? '<b>' + esc(scn.title) + '</b> is' : 'This scenario is'} available with a free CrashCall account. Signing in unlocks all ${S.SCENARIOS.filter((s) => !s.tutorial).length} scenarios and saves your progress across devices.</p>
      <p><button class="btn primary" data-lsign>Sign in or create a free account</button></p>
      <p class="muted small">Without an account you can try the tutorial and one scenario from each field:</p>
      <div class="row-btns">${free.map((s) => `<button class="btn sm" data-lfree="${s.id}">${FIELD[s.field]}${blindOn() ? '' : ': ' + esc(s.title)}</button>`).join('')}</div></div>`);
    $('[data-lsign]').onclick = () => S.Account && S.Account.open();
    $$('[data-lfree]').forEach((b) => (b.onclick = () => { if (P) P.pending = null; closeModal(); go(b.dataset.lfree); }));
  }
  async function start(id) {
    const scn = S.SCENARIOS.find((s) => s.id === id);
    if (!scn) { location.hash = ''; return; }
    if (P && !P.user && !scn.tutorial && !P.FREE.includes(scn.id)) await P.ready; // let a saved sign-in finish restoring first
    if (isLocked(scn)) { history.replaceState(null, '', location.pathname + location.search); route(); lockPrompt(scn); return; }
    closeModal();
    $('#home').classList.remove('active'); $('#sim').classList.add('active');
    window.scrollTo(0, 0);
    const gaMode = scn.ga ? (scn.tutorial ? 'routine' : store.get('gaMode', 'routine')) : undefined;
    const eng = new S.Engine(scn, { level: scn.tutorial ? 'senior' : levelId(), mode: gaMode });
    Object.assign(state, { scn, eng, running: true, paused: true, elapsed: 0, acc: 0, hints: 0, results: [], tab: 'exam', ended: false, blind: blindOn() && !scn.tutorial, nudgeT: 0 });
    const lvT = $('#scnLevel'); if (lvT) { lvT.textContent = scn.tutorial ? '' : eng.L.name; lvT.className = 'tag lvl ' + eng.level; lvT.hidden = !!scn.tutorial; }
    $('#scnTitle').textContent = state.blind ? 'Unknown case (blind mode)' : scn.title;
    $('#scnField').textContent = FIELD[scn.field]; $('#scnField').className = 'tag ' + scn.field;
    $('#stem').textContent = (scn.stemFor && scn.stemFor(eng.level)) || scn.stem;
    $('#stemTitle').textContent = state.blind ? 'Unknown case' : scn.title; setStem(false); setMore(false);
    $('#briefField').textContent = FIELD[scn.field] + (state.blind ? '' : scn.shock ? ' · ' + scn.shock : scn.category ? ' · ' + scn.category : '');
    $('#briefField').className = 'tag ' + scn.field;
    $('#briefTitle').textContent = state.blind ? 'Unknown case' : scn.title; $('#briefStem').textContent = ((scn.stemFor && scn.stemFor(eng.level)) || scn.stem) + (scn.tutorial ? '' : `\n\nGrade: ${eng.L.name} — ${eng.L.blurb}`);
    // Optional: which guideline the case tests (not in blind mode, where the case is meant to be unknown, or in tutorials)
    const bg = $('#briefGuide'), bgHTML = state.blind || scn.tutorial || !S.Guidelines ? '' : S.Guidelines.briefHTML(scn);
    if (bg) { bg.innerHTML = bgHTML; bg.hidden = !bgHTML; }
    const bm = $('#briefMode');
    if (bm) {
      bm.hidden = !scn.ga;
      if (scn.ga) {
        bm.innerHTML = `<span class="muted small">Mode</span><button class="btn sm ${gaMode === 'routine' ? 'primary' : ''}" data-gamode="routine">Routine — practise the steps</button><button class="btn sm ${gaMode === 'comp' ? 'primary' : ''}" data-gamode="comp">With complications</button>`;
        $$('[data-gamode]', bm).forEach((b) => (b.onclick = () => { if (b.dataset.gamode === gaMode) return; store.set('gaMode', b.dataset.gamode); start(id); }));
        $('#briefStem').textContent += '\n\n' + (gaMode === 'comp' ? (scn.briefComp || 'With complications: one problem will arise during each stage — induction, maintenance and emergence. Recognise it and manage it.') : (scn.briefHow || 'Routine mode: no complications — work through each step of the anaesthetic in order.'));
      }
    }
    $('#briefing').hidden = false;
    $('#log').innerHTML = '';
    $('#toasts').innerHTML = '';
    const gasMon = !!scn.ga || !!eng.mach; // theatre cases: separate anaesthetic gas / ventilator monitor
    $('#gasWrap').hidden = !gasMon;
    state.mon = new S.Monitor($('#monitor'), eng, { noCo2: gasMon });
    state.gmon = gasMon ? new S.Monitor($('#gasMonitor'), eng, { kind: 'gas' }) : null;
    state.mon.sound = store.get('sound', false);
    S.soundIcon(state.mon.sound);
    state.pv = new S.PatientView($('#patientView'), eng, scn); ptView();
    eng.on(onEvent);
    const gaTab = $('#ctlTabs [data-tab="ga"]'); if (gaTab) gaTab.hidden = !scn.ga;
    S.Menu.reset();
    const machTab = $('#ctlTabs [data-tab="mach"]'); if (machTab) machTab.hidden = !eng.mach;
    setTab(scn.ga ? 'ga' : 'exam', !scn.ga);
    state.coachI = null; renderCoach();
    renderPumps();
    updateUI(true);
    pauseIcon(false);
  }
  $('#startBtn').onclick = () => { $('#briefing').hidden = true; if (state.scn && state.scn.coach) { state.coachI = 0; renderCoach(); } state.paused = false; state.last = performance.now(); logLine(0, 'Scenario started — patient handed over.', 'info'); };

  function onEvent(ev) {
    if (ev.type === 'end') { logLine(ev.t, ev.text, ev.kind); setTimeout(() => finish(ev.outcome), 900); return; }
    logLine(ev.t, ev.text, ev.kind);
    if (ev.type === 'msg' && ev.kind !== 'act') announce(ev.text, ev.kind);
    // Re-render after the scenario has reacted to the event (the event is emitted before onEvent runs), so newly revealed options appear at once.
    if (['drug', 'inf', 'fluid', 'action', 'vent'].includes(ev.type)) setTimeout(() => { renderPumps(); if (!(document.activeElement && $('#tabBody').contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName))) renderTab(); }, 0);
  }
  function logLine(t, text, kind) {
    const li = document.createElement('li');
    li.className = kind || '';
    li.innerHTML = `<span class="t">${fmt(state.elapsed).slice(0, 5)}</span><span>${esc(text)}</span>`;
    const log = $('#log'); log.prepend(li);
  }
  function toast(text, kind) {
    const d = document.createElement('div'); d.className = 'toast ' + (kind || ''); d.textContent = text;
    const tb = [...document.querySelectorAll('.topbar')].find((x) => x.offsetParent); // sit just below the visible (sticky) top bar
    $('#toasts').style.top = (tb ? Math.max(0, tb.getBoundingClientRect().bottom) + 8 : 12) + 'px';
    $('#toasts').append(d);
    setTimeout(() => d.remove(), 4200);
    while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  }

  // Scenario announcements: big, centred cards (most recent on top), colour-coded by kind. Click to dismiss.
  function announce(text, kind) {
    const host = $('#announce'); if (!host) return toast(text, kind);
    const k = ['bad', 'warn', 'good'].includes(kind) ? kind : 'info';
    const label = { bad: '⚠ Alert', warn: '! Caution', good: '✓ Update', info: 'ℹ Update' }[k];
    const clean = String(text).replace(/^⚠\s*/, '');
    const d = document.createElement('div');
    d.className = 'ann ' + k; d.setAttribute('role', k === 'bad' ? 'alert' : 'status');
    d.innerHTML = `<div class="ann-k">${label}<button class="ann-x" aria-label="Dismiss">×</button></div><div class="ann-t">${esc(clean)}</div>`;
    d.querySelector('.ann-x').onclick = () => d.remove();
    host.prepend(d);
    const ms = Math.min(12000, Math.max(5000, clean.length * 65)) + (k === 'bad' ? 2000 : 0);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 300); }, ms);
    while (host.children.length > 3) host.lastChild.remove();
  }
  // ---------------- main loop ----------------
  function loop(now) {
    requestAnimationFrame(loop);
    if (!state.eng || !$('#sim').classList.contains('active')) { state.last = now; return; }
    const dt = Math.min(0.1, (now - state.last) / 1000);
    state.last = now;
    if (!state.paused) {
      if (!state.eng.outcome) state.elapsed += dt * 1000;
      state.acc += dt;
      while (state.acc >= 0.1) { state.eng.tick(0.1); state.acc -= 0.1; }
      state.mon.frame(dt);
      if (state.gmon) state.gmon.frame(dt);
    }
    state.uiT += dt;
    if (state.uiT > 0.25) { state.uiT = 0; updateUI(); }
  }
  requestAnimationFrame(loop);

  function updateUI(force) {
    const e = state.eng; if (!e) return;
    $('#stopwatch').textContent = fmt(state.elapsed);
    $('#stopwatch').classList.toggle('paused', state.paused);
    state.pv.update();
    renderVitals();
    const p = e.p;
    const fl = [];
    if (e.fluidIn.crystalloid) fl.push(`${e.fluidIn.crystalloid} mL crystalloid`);
    if (e.fluidIn.colloid) fl.push(`${e.fluidIn.colloid} mL colloid`);
    if (e.fluidIn.glucose) fl.push(`${e.fluidIn.glucose} mL glucose-containing`);
    if (e.fluidIn.hypertonic) fl.push(`${e.fluidIn.hypertonic} mL hypertonic saline`);
    if (e.fluidIn.rbc) fl.push(`${Math.round(e.fluidIn.rbc / 280)} RBC`);
    if (e.fluidIn.ffp) fl.push(`${Math.round(e.fluidIn.ffp / 270)} FFP`);
    $('#ptMeta').innerHTML = `${p.age < 0.05 ? 'Newborn' : p.age < 1 ? Math.round(p.age * 12) + ' months' : p.age < 2 && p.paed ? p.age + ' yr' : p.age} ${p.sex} · ${p.weight} kg · ${SETTING[state.scn.setting] || ''} · ${p.handBag ? `Tube in, hand-bagged, FiO₂ ${p.fio2.toFixed(2)}` : p.ventilated ? `Ventilated FiO₂ ${p.fio2.toFixed(2)}` : p.fio2 > 0.21 ? `O₂ FiO₂ ~${p.fio2.toFixed(2)}` : 'Room air'}${fl.length ? ' · In: ' + fl.join(', ') : ''}`;
    { const kr = p.paed && p.age >= 0.03 ? S.EWS.ranges(p.age) : null, el = $('#ageRng'), t = kr ? `<b>Normal, ${kr.name}:</b> HR ${kr.hr} · RR ${kr.rr} · systolic ${kr.sbp}` : ''; if (el.dataset.t !== t) { el.dataset.t = t; el.innerHTML = t; el.hidden = !t; } const n = p.paed ? 'PEWS' : 'NEWS2'; if ($('#ewsBtn').textContent !== n) { $('#ewsBtn').textContent = n; $('#ewsBtn').title = `Work out the ${n} score now`; } }
    const tg = e.targetStatus();
    $('#targets').innerHTML = e.L.showTargets || state.scn.tutorial ? tg.map((t) => `<span class="tgt ${t.ok ? 'ok' : 'no'}">${t.k}</span>`).join('') : '<span class="tgt">Consultant grade: targets hidden — stabilise to the standard you’d expect, then press ✋ Declare stable</span>';
    nudge(e);
    if (state.tab === 'mach' && e.mach && S.Theatre && !srch()) { state.machT = (state.machT || 0) + 1; if (state.machT % 4 === 0) { const lv = $('#tabBody .mach-live'); if (lv) lv.innerHTML = S.Theatre.liveHTML(e); } }
    if (state.tab === 'ga' && e.ga && S.GA && !srch()) { state.gaT = (state.gaT || 0) + 1; if (state.gaT % 4 === 0 || force) { const lv = $('#tabBody .ga-live'); if (lv) lv.innerHTML = S.GA.liveHTML(e, e.level); } }
    const cs = e.critStatus(), done = cs.filter((c) => c.done).length;
    $('#critCount').textContent = `Critical actions completed: ${done} / ${cs.length} (revealed in the debrief)`;
    const need = e.needStable();
    $('#stabBar').style.width = Math.min(100, (e.stableTime / need) * 100) + '%';
    coachTick();
    $('#stabTxt').textContent = e.stableTime > 0 ? `${Math.floor(e.stableTime)} / ${need} s stable` : 'Targets not yet held';
    if (!e.L.showTargets && !state.scn.tutorial) { $('#stabBar').style.width = '0%'; $('#stabTxt').textContent = 'Hidden at consultant grade'; }
    const fb = $('#finishBtn'); if (fb) { const n = e.canFinishEarly(); fb.hidden = !n; if (!n) { fb.dataset.sure = ''; } else fb.textContent = fb.dataset.sure ? `Sure? Finish with ${n} step${n > 1 ? 's' : ''} missed` : `Finish now (${n} step${n > 1 ? 's' : ''} not done)`; }
    const db = $('#declareBtn'); if (db) { db.hidden = e.L.showTargets || !!state.scn.tutorial; db.disabled = !!e.outcome; }
    const nowS = Math.floor(e.t); if (force || state.outT !== nowS) { state.outT = nowS; renderOutput(e); renderChecklist(e); const vr = $('#tabBody .vent-readouts'); if (vr && e.p.ventilated) vr.innerHTML = ventRO(e); const as = $('#airStat'); if (as) as.outerHTML = airStat(e); const nq = e.fluidQ.length, fr = $('#tabBody .fluid-running');
      if ((fr || nq !== state.fq) && (state.tab === 'fluids' || state.tab === 'all') && !(document.activeElement && $('#tabBody').contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName))) { if (nq !== state.fq) renderTab(); else fr.querySelectorAll('.dn .muted').forEach((m, i) => { const r = e.fluidQ[i]; if (r) m.firstChild.textContent = `${Math.round(r.left)} of ${r.ml} mL left · set ${Math.round(r.ml * 60 / r.dur)} mL/h${r.limited ? ' · limited by IV access' : ''}`; }); }
      state.fq = nq; }
  }
  function renderChecklist(e) {
    const card = $('#gaCheck'); if (!card) return;
    const on = !!(state.scn.ga && e.ga && S.GA && S.GA.checklistHTML);
    card.hidden = !on; if (!on) return;
    $('#gaCheckBody').innerHTML = S.GA.checklistHTML(e, e.level);
    $('#gaCheckNote').textContent = e.level === 'junior' || state.scn.tutorial ? 'ticks as you go' : 'ticked in the debrief';
  }
  // Live outputs: urine (needs a catheter), blood loss (only where it can be seen/measured), and fluid balance.
  function renderOutput(e) {
    const box = $('#outBody'); if (!box) return;
    const scn = state.scn, p = e.p, o = e.out || {};
    const card = $('#outCard'); card.hidden = !!(scn.ga || (scn.kit && scn.kit.fluids === false && !scn.longBone));
    const r = (x) => Math.round(x);
    let uo;
    if (e.hasCatheter()) {
      const rate = o.uoNow || 0, mlh = rate * p.weight, cls = rate < 0.5 ? 'bad' : rate < 1 ? 'warn' : 'ok';
      uo = `<div class="out-row"><span>Urine output</span><b class="${cls}">${r(mlh)} mL/h</b><span class="muted small">${rate.toFixed(1)} mL/kg/h · ${r(o.urine)} mL total</span></div>`;
    } else uo = `<div class="out-row"><span>Urine output</span><span class="muted small">Not measured — no catheter</span><button class="btn sm" id="outCath">Insert catheter</button></div>`;
    const vis = scn.bloodLoss || (scn.setting === 'theatre' ? 'visible' : 'concealed');
    const seen = vis === 'visible' || (vis === 'drain' && e.did('chest_drain'));
    let bl;
    if (o.blood < 5 && !(p.bleed > 0)) bl = `<div class="out-row"><span>Blood loss</span><span class="muted small">No active bleeding</span></div>`;
    else if (seen) { if (vis === 'drain' && o.drain0 == null) o.drain0 = o.blood; const shown = vis === 'drain' ? (scn.drainInitial || 0) + o.blood - o.drain0 : (scn.bloodLossStart || 0) + o.blood; bl = `<div class="out-row"><span>${vis === 'drain' ? 'Chest drain (blood)' : 'Measured blood loss'}</span><b class="${o.bleedNow > 100 ? 'bad' : o.bleedNow > 20 ? 'warn' : 'ok'}">${r(shown / 10) * 10} mL</b><span class="muted small">${o.bleedNow > 2 ? 'now ~' + r(o.bleedNow) + ' mL/min' : 'slowed'}${scn.bloodLossNote ? ' · ' + esc(scn.bloodLossNote) : ''}</span></div>`; }
    else bl = `<div class="out-row"><span>Blood loss</span><span class="muted small">${vis === 'drain' ? 'Into the chest — not measurable until a chest drain is in' : 'Concealed (internal) — not measurable; judge from HR, BP, CRT, lactate and Hb'}</span></div>`;
    const fin = ['crystalloid', 'colloid', 'glucose', 'hypertonic', 'rbc', 'ffp', 'plt', 'cryo'].reduce((s, k) => s + (e.fluidIn[k] || 0), 0);
    const fout = (e.hasCatheter() ? o.urine : 0) + (seen ? (vis === 'drain' ? (scn.drainInitial || 0) + o.blood - (o.drain0 || 0) : (scn.bloodLossStart || 0) + o.blood) : 0);
    const fb = `<div class="out-row"><span>Fluid in / measured out</span><b>${r(fin)} / ${r(fout)} mL</b><span class="muted small">balance ${fin - fout >= 0 ? '+' : ''}${r(fin - fout)} mL</span></div>`;
    box.innerHTML = uo + bl + fb + '<p class="muted small out-note">Time-compressed: each second of the scenario ≈ 1 minute of urine production.</p>';
    const c = $('#outCath'); if (c) c.onclick = () => { if (state.paused || e.outcome) { toast(e.outcome ? 'Scenario has ended.' : 'Press start / resume first.', 'warn'); return; } e.doAction('urinary_catheter'); renderOutput(e); };
  }

  // Junior grade: a senior nurse prompts the next outstanding critical action when you stall.
  function nudge(e) {
    const scn = state.scn, every = scn.nudgeBy ? scn.nudgeBy[e.level] || 0 : e.L.nudge;
    if (!every || state.paused || e.outcome || scn.tutorial) return;
    const t = e.t, lastAct = e.log.filter((x) => x.kind === 'act').reduce((m, x) => Math.max(m, x.t), 0);
    if (t - Math.max(lastAct, state.nudgeT || 0) < every) return;
    // don't prompt a step whose moment has passed (e.g. low flows once the patient is waking up)
    const next = e.critStatus().find((c) => !c.done && !c.lost && (!c.nudgePh || !e.ga || c.nudgePh.includes(e.ga.phase)));
    state.nudgeT = t;
    // the first prompt names the step; if it is still not done next time, the prompt also says how (the part in brackets)
    const again = next && state.nudged === next.text; state.nudged = next ? next.text : '';
    const plain = next ? next.nudge || (again ? next.text : next.text.replace(/\s*\(.*\)\s*$/, '')) : '';
    const who = scn.nudgeWho || 'Senior nurse';
    if (next && scn.nudgeWho) e.say(`${who}: "Next step? ${plain}."`, 'warn');
    else if (next) e.say(`Senior nurse: "Do you want to think about this — ${next.nudge || again ? plain : plain.toLowerCase()}?"`, 'warn');
    else if (!e.targetsMet()) e.say(`Senior nurse: "Everything's done — what physiological targets are we still missing? ${e.targetStatus().filter((x) => !x.ok).map((x) => x.k).join(', ')}"`, 'warn');
  }

  // ---------------- controls ----------------
  $$('#ctlTabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
  const fBtn = $('#finishBtn');
  if (fBtn) fBtn.onclick = () => { const e = state.eng; if (!e || e.outcome) return; if (state.paused) { toast('Press start / resume first.', 'warn'); return; } if (!fBtn.dataset.sure) { fBtn.dataset.sure = '1'; fBtn.textContent = 'Sure? Press again to finish'; return; } fBtn.dataset.sure = ''; e.finishEarly(); };
  const dBtn = $('#declareBtn');
  if (dBtn) dBtn.onclick = () => { const e = state.eng; if (!e || e.outcome) return; if (state.paused) { toast('Press start / resume first.', 'warn'); return; } e.declareStable(); };
  const srch = () => { const i = $('#tabSearch'); return i ? i.value.trim().toLowerCase() : ''; };
  const si = $('#tabSearch');
  if (si) {
    si.oninput = () => renderTab();
    si.onkeydown = (ev) => { if (ev.key === 'Escape') { si.value = ''; renderTab(); } };
  }
  const clearSearch = () => { if (si) si.value = ''; };
  // Search across every tab except Examine; the matching buttons work exactly as on their own tab.
  function searchHTML() {
    const sec = (name, html) => `<section class="srch-sec"><h3>${name}</h3>${html}</section>`;
    return sec('Airway &amp; procedures', actionsHTML(true)) + sec('Investigations', invHTML(true)) + sec('Fluids &amp; blood', fluidsHTML(true)) + sec('Drugs', drugsHTML(true)) + '<p class="muted srch-none" style="display:none">No matches — try another word (e.g. a drug, procedure or test).</p>';
  }
  function filterSearch(body, q) {
    const words = q.split(/\s+/).filter(Boolean);
    const hide = (el, h) => { el.style.display = h ? 'none' : ''; };
    $$('.als-bar, .results, .fluid-sum, .srch-sec > p, .grp > p', body).forEach((x) => hide(x, true));
    $$('.vent', body).forEach((x) => hide(x.closest('.grp'), true));
    const items = $$('.drug, [data-act], [data-fluid], [data-inv], [data-line]', body).filter((x) => !x.closest('.drug') || x.classList.contains('drug'));
    items.forEach((x) => {
      const g = x.closest('.grp'), h = g && $('h4', g);
      const hay = ((x.classList.contains('drug') ? ($('.dn', x) || x).textContent : x.textContent) + ' ' + (h ? h.textContent : '') + ' ' + (x.dataset.d || x.dataset.act || x.dataset.fluid || x.dataset.inv || (x.dataset.line ? 'cannula iv access gauge ' + x.dataset.line : '') || '')).toLowerCase();
      hide(x, !words.every((w) => hay.includes(w)));
    });
    $$('.grp', body).forEach((g) => { if (g.style.display === 'none') return; hide(g, !$$('.drug, [data-act], [data-fluid], [data-inv], [data-line]', g).some((x) => x.style.display !== 'none')); });
    let any = false;
    $$('.srch-sec', body).forEach((s) => { const v = $$('.grp', s).some((g) => g.style.display !== 'none'); hide(s, !v); any = any || v; });
    hide($('.srch-none', body), any);
  }
  function setTab(t, auto) { clearSearch(); state.tab = t; state.examPrompt = !!auto && t === 'exam'; $$('#ctlTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t)); renderTab(); }
  function renderTab() {
    const body = $('#tabBody'), e = state.eng; if (!e) return;
    const t = state.tab, q = srch();
    $$('#ctlTabs button').forEach((b) => b.classList.toggle('active', !q && b.dataset.tab === t));
    if (q) { body.innerHTML = searchHTML(); wireTab(body); filterSearch(body, q); return; }
    if (t === 'drugs') body.innerHTML = drugsHTML();
    else if (t === 'fluids') body.innerHTML = fluidsHTML();
    else if (t === 'actions') body.innerHTML = actionsHTML();
    else if (t === 'inv') body.innerHTML = invHTML();
    else if (t === 'exam') body.innerHTML = examHTML();
    else if (t === 'ga' && S.GA && e.ga) body.innerHTML = S.GA.panelHTML(e, e.level);
    else if (t === 'mach' && S.Theatre && e.mach) body.innerHTML = S.Theatre.panelHTML(e);
    wireTab(body);
    if (t === 'mach' && S.Theatre && e.mach) { S.Theatre.wire(body, e, () => { if (state.paused || e.outcome) { toast(e.outcome ? 'Scenario has ended.' : 'Press start / resume first.', 'warn'); return false; } return true; }, renderTab); if (S.Vent) S.Vent.wire(body, e, () => !(state.paused || e.outcome)); }
    if (t === 'ga' && S.GA && e.ga) S.GA.wire(body, e, () => { if (state.paused || e.outcome) { toast(e.outcome ? 'Scenario has ended.' : 'Press start / resume first.', 'warn'); return false; } return true; }, renderTab);
  }
  function fmtDose(d) { return d >= 1000 && d % 1000 === 0 ? d / 1000 + ' ' : String(d); }
  // Case actions still available, filed under a tab and section by menus.js. `show(e)` reveals one only after the step before it; `repeat` ones show a count.
  function caseActs(tab, sec) { const e = state.eng, scn = state.scn; return (scn.extraActions || []).filter((a) => { if (a.show && !a.show(e)) return false; const w = S.Menu.place(a.id, scn.kit); return w[0] === tab && w[1] === sec; }); }
  const actMark = (a) => { const e = state.eng; return a.repeat ? (e.count(a.id) ? ` (×${e.count(a.id)})` : '') : e.did(a.id) ? ' ✓' : ''; };
  const actBtn = (a) => `<button class="btn ${!a.repeat && state.eng.did(a.id) ? 'done' : ''}" data-act="${a.id}">${esc(a.name)}${actMark(a)}</button>`;
  function drugsHTML(all) {
    if (state.scn.kit && state.scn.kit.drugs === false) return `<p class="muted">${esc(state.scn.kit.note || 'No drugs are available in this setting.')}</p>`;
    const e = state.eng, parts = {}, theatre = !!state.scn.ga || state.scn.setting === 'theatre';
    const drugRow = (d) => {
      if (!d.cat) return `<div class="drug" data-d="${d.id}"><div class="dn">${esc(d.name)}</div><div class="ctl"><button class="btn sm ${!d.repeat && e.did(d.id) ? 'done' : ''}" data-act="${d.id}">Give${actMark(d)}</button></div></div>`;
        const rate = e.rate(d.id);
        const w = e.p.weight, un = d.bolus ? d.bolus.unit : '';
        const rnd = (v) => (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);
        const lab = (x) => (x >= 1000 && un === 'mcg' ? x / 1000 + ' mg' : x + ' ' + un);
        let bol = '';
        if (d.bolus && e.p.paed && d.pd) bol = d.pd.map((k) => { const x = rnd(Math.min(d.pdMax || Infinity, k * w)); return `<button class="btn sm" data-bolus="${d.id}" data-dose="${x}" title="${k} ${un}/kg">${k} ${un}/kg <span class="muted">(${lab(x)})</span></button>`; }).join('');
        else if (d.bolus && e.p.paed && d.pdAbs) bol = d.pdAbs.map((x) => `<button class="btn sm" data-bolus="${d.id}" data-dose="${x}">${lab(x)}</button>`).join('');
        else if (d.bolus) bol = d.bolus.doses.map((x) => `<button class="btn sm" data-bolus="${d.id}" data-dose="${x}">${lab(x)}</button>`).join('');
        const inf = d.inf ? `<span class="inf"><input type="number" min="0" max="${d.inf.max}" step="${d.inf.step}" value="${rate || d.inf.presets[0]}" data-infin="${d.id}" aria-label="${d.name} infusion rate"> ${d.inf.unit} <button class="btn sm" data-inf="${d.id}">${rate ? 'Update' : 'Infuse'}</button>${rate ? `<button class="btn sm danger" data-stop="${d.id}">Stop</button>` : ''}</span>` : '';
        return `<div class="drug ${rate ? 'running' : ''}" data-d="${d.id}"><div class="dn">${esc(d.name)} <button class="info" data-info="${d.id}" title="${esc(d.info || '')}" aria-label="Info">i</button>${e.total(d.id) ? `<span class="muted small">given ${+e.total(d.id).toFixed(2)} ${d.bolus ? d.bolus.unit : ''}</span>` : ''}</div><div class="ctl">${bol}${inf}</div><div class="infotext">${esc(d.info || '')}</div></div>`;
    };
    S.Menu.SECS.drugs.forEach(([k, n]) => {
      const M = S.Menu.DRUG, ord = Object.keys(M), ds = S.DRUGS.filter((d) => (M[d.id] || 'anti') === k).sort((a, b) => ord.indexOf(a.id) - ord.indexOf(b.id)), list = S.Menu.blend(ds, caseActs('drugs', k));
      if (list.length) parts[k] = { html: `<div class="grp"><h4>${esc(n)}</h4>${list.map(drugRow).join('')}</div>` };
    });
    if (theatre && !S.Menu.cur.drugs) S.Menu.cur.drugs = 'anaes';
    return S.Menu.wrap('drugs', parts, all);
  }
  function fluidsHTML(all) {
    if (state.scn.kit && state.scn.kit.fluids === false) return `<p class="muted">${esc(state.scn.kit.note || 'No IV fluids or blood are available in this setting.')}</p>`;
    const e = state.eng;
    const fl = S.FLUIDS.filter((f) => !!f.paed === !!e.p.paed);
    state.fdur = state.fdur || {};
    const opts = (sel) => S.FLUID_RATES.map((r) => `<option value="${r.dur}"${r.dur === sel ? ' selected' : ''}>${r.label}</option>`).join('');
    const vol = (f) => (f.perKg ? Math.round(f.perKg * e.p.weight) : f.ml);
    const row = (f) => { const d = state.fdur[f.id] || S.fluidDefaultDur(f, e.p.paed); const info = S.FLUID_INFO[f.sol || f.kind] || '';
      return `<div class="drug fluid-row" data-d="fluid ${f.kind} ${f.sol || ''} ${f.id}"><div class="dn">${esc(f.name)}${info ? ` <button class="info" data-info="f-${f.id}" title="${esc(info)}" aria-label="Info">i</button>` : ''}${f.perKg ? ` <span class="muted small">${vol(f)} mL</span>` : ''}</div><div class="ctl"><select data-fdur="${f.id}" aria-label="Speed for ${esc(f.name)}">${opts(d)}</select><button class="btn sm" data-fluid="${f.id}">Give</button></div>${info ? `<div class="infotext">${esc(info)}</div>` : ''}</div>`; };
    const grp = (title, list) => (list.length ? `<div class="grp"><h4>${title}</h4>${list.map(row).join('')}</div>` : '');
    const running = e.fluidQ.length ? `<div class="grp fluid-running"><h4>Running now</h4>${e.fluidQ.map((r) => `<div class="drug running"><div class="dn">${esc(r.name)} <span class="muted small">${Math.round(r.left)} of ${r.ml} mL left · set ${Math.round(r.ml * 60 / r.dur)} mL/h${r.limited ? ' · limited by IV access' : ''}${e.flags.ivDown || !e.lines.length ? ' · <b class="bad">not running — no working IV access</b>' : ''}</span></div><div class="ctl"><select data-frun="${r.n}" aria-label="Change speed">${opts(r.dur)}</select><button class="btn sm danger" data-fstop="${r.n}">Stop</button></div></div>`).join('')}</div>` : '';
    const sum = Object.entries({ crystalloid: 'crystalloid', colloid: 'colloid', glucose: 'glucose-containing', hypertonic: 'hypertonic saline' }).filter(([k]) => e.fluidIn[k]).map(([k, n]) => `${n} ${Math.round(e.fluidIn[k])} mL`);
    return `${e.p.paed ? `<p class="muted small">Weight ${e.p.weight} kg — volumes are calculated per kg.</p>` : ''}${running}
${S.Menu.wrap('fluids', { cryst: { html: grp('Crystalloids', fl.filter((f) => f.kind === 'crystalloid')) }, blood: { html: grp('Blood products', fl.filter((f) => ['rbc', 'ffp', 'plt', 'cryo'].includes(f.kind))) }, other: { html: grp('Glucose-containing / maintenance', fl.filter((f) => f.kind === 'glucose')) + grp('Colloids', fl.filter((f) => f.kind === 'colloid')) + grp('Hypertonic saline', fl.filter((f) => f.kind === 'hypertonic')) } }, all)}
      <div class="fluid-sum">Given so far: ${sum.length ? sum.join(' · ') + ' · ' : ''}red cells ${Math.round(e.fluidIn.rbc / 280)} u · FFP ${Math.round(e.fluidIn.ffp / 270)} u · platelets ${Math.round(e.fluidIn.plt / 250)} · cryo ${Math.round(e.fluidIn.cryo / 100)}<br>Tip: a passive leg raise (Airway &amp; procedures) tests fluid responsiveness without giving fluid.</div>
      <p class="muted small">Choose a speed for each bag, then Give. Scenario time is compressed (about 1 second per minute), so "over 1 h" runs for about a minute. Small or few cannulas limit how fast fluid can actually run; "stat" assumes a pressure bag or rapid infuser.</p>`;
  }

  function actionsHTML(all) {
    const e = state.eng, p = e.p, scn = state.scn;
    const kit = scn.kit || {};
    const ok = (a) => (!kit.actions || kit.actions.includes(a.id)) && (!a.setting || a.setting === scn.setting) && (!a.need || (a.need === 'ventilated' && p.ventilated) || (a.need === 'ownBreath' && ownBreath(e)) || (a.need === 'onO2' && ownBreath(e) && p.fio2 > 0.22) || (a.need === 'adjunct' && (p.opa || p.npa)) || (a.need === 'handBag' && p.handBag && e.canVent()) || (a.need === 'pregnant' && p.pregnant) || (a.need === 'obstetric' && (p.obstetric || p.pregnant)) || (a.need === 'als' && scn.als) || (a.need === 'longBone' && scn.longBone) || (a.need === 'splinted' && scn.longBone && !!e.flags.splinted));
    // The prompt about where the case has got to can give the next step away, so only juniors and tutorials see it.
    const stageT = scn.actionStage && (scn.tutorial || e.level === 'junior') ? scn.actionStage(e) : '', xstage = stageT ? `<p class="muted small xstage">${esc(stageT)}</p>` : '';
    const alsBar = scn.als && p.arrested ? `<div class="als-bar ${p.arrested ? 'on' : ''}">${p.arrested ? `CARDIAC ARREST · CPR ${e.flags.cpr ? 'IN PROGRESS' : 'NOT RUNNING'} · ${Math.floor(e.arrestT || 0)} s · shocks ${e.shocks || 0}` : 'Pulse present'}</div>` : '';
    const vent = p.handBag ? '' : p.ventilated ? `<div class="grp"><h4>Ventilator</h4>${ventHTML(e, !!scn.ga || !!e.mach)}${e.mach ? '<p class="small muted">FiO₂ is set on the anaesthetic machine (Anaesthetic machine tab).</p>' : ''}</div>` : '';
    const parts = {}, access = accessHTML(); let n = 0;
    S.Menu.SECS.actions.forEach(([k, name]) => {
      if (k === 'vent') { if (vent) parts.vent = { html: vent }; return; }
      const list = S.Menu.blend(S.ACTIONS.filter((a) => (S.Menu.ACTION[a.id] || 'care') === k && ok(a) && !O2PANEL.has(a.id)), caseActs('actions', k)); n += list.length;
      const html = (k === 'line' ? access : '') + (k === 'br' ? o2HTML() : '') + (k === 'air' ? adjunctHTML() : '') + (list.length ? `<div class="grp"><h4>${esc(name)}</h4><div class="act-grid">${list.map(actBtn).join('')}</div></div>` : '');
      if (html) parts[k] = { html };
    });
    if (!S.Menu.cur.actions && p.arrested && scn.als) S.Menu.cur.actions = 'als';
    return alsBar + airStat(e) + xstage + S.Menu.wrap('actions', parts, all, n <= 18 && !vent);
  }
  // breathing for themselves on a mask or cannulae: the only time the wall flowmeter is theirs to set
  const ownBreath = (e) => !e.p.ventilated && !e.p.assisted && !e.p.sga && !e.flags.cpap && e.scn.setting !== 'theatre' && !e.scn.ga && !e.mach && !/community|home/.test(e.scn.setting || '');
  // What is in the airway, who or what is breathing for the patient, and the oxygen: always at the top of Airway & procedures.
  function airStat(e) {
    const p = e.p, f = e.flags, scn = e.scn; if (scn.setting === 'community') return '';
    const nose = p.npa || e.did('ft_npa'), adj = e.did('airway_manoeuvre') || e.did('jaw_thrust_cpap');
    const air = p.ventilated ? (f.airway === 'fona' ? 'Front-of-neck tube' : 'Tracheal tube') : p.sga ? 'Supraglottic airway (i-gel)'
      : p.opa ? `Own airway + Guedel size ${p.opa}` : nose ? `Own airway + nasal airway${p.npa ? ' size ' + p.npa : ''}` : adj ? 'Own airway, opened by hand' : 'Own airway, no adjunct';
    const thea = scn.ga || e.mach, br = p.ventStopped ? 'Ventilator stopped' : p.handBag ? 'Hand-ventilated: bag on the tube' : p.ventilated ? (e.mach && e.mach.mode === 'bag' ? 'Hand-ventilated on the circuit' : `Ventilator: ${p.ventMode || 'VCV'}, RR ${p.ventRR}, PEEP ${p.peep}`) : p.sga && (p.assisted || !thea) ? (thea ? 'Hand-ventilated on the circuit' : 'Hand-ventilated: bag on the i-gel') : p.assisted ? (thea ? 'Hand-ventilated by facemask' : 'Bag-mask ventilation (2-person)') : p.arrested ? 'Not breathing, no ventilation' : f.cpap ? 'CPAP' : 'Unassisted';
    const pct = Math.round(p.fio2 * 100), own = ownBreath(e), d = own && S.O2DEV[p.o2dev];
    const ox = !own ? (p.fio2 <= 0.22 ? 'Room air (21%)' : `FiO₂ about ${pct}%`)
      : p.o2dev === 'o2_off' || p.fio2 <= 0.22 ? 'Room air (21%)'
      : `${d.name}${d.valves ? ` ${p.o2valve}% valve` : d.unit ? `, ${p.o2flow} ${d.unit}` : ''} — about ${pct}%`;
    const row = (k, v) => `<div><span>${k}</span><b>${esc(v)}</b></div>`;
    return `<div class="air-stat" id="airStat" aria-label="Airway and oxygen in use now">${row('Airway', air)}${row('Breathing', br)}${row('Oxygen', ox)}${p.noMonitor || p.arrested || thea ? '' : row('SpO₂', `${p.spo2}% (usual target 94–98%)`)}</div>`;
  }
  // ---- Oxygen: pick the device, then turn the flow up and down as you would at the wall ----
  // These ids are also actions, so they carry data-act and the ordinary action handler and the search still work.
  const O2PANEL = new Set(['o2_off', 'o2_nc', 'o2_mask', 'o2_venturi', 'o2_nrb', 'hfno', 'opa', 'npa', 'adjunct_out', 'airway_manoeuvre']);
  function o2HTML() {
    const e = state.eng, p = e.p, scn = state.scn, kit = scn.kit || {};
    if (!ownBreath(e) || p.noMonitor === 'community') return '';
    const allow = (id) => !kit.actions || kit.actions.includes(id) || id === 'o2_off';
    const ids = S.O2ORDER.filter(allow); if (ids.length < 2) return '';
    const d = S.O2DEV[p.o2dev] || S.O2DEV.o2_off, on = (id) => (id === p.o2dev ? ' on' : '');
    const badge = (x) => `<span class="o2b" style="background:${x.hex};color:${x.hex === '#dfe5ea' || x.hex === '#f2cf2a' ? '#1a2029' : '#fff'}">${x.badge}</span>`;
    const devs = ids.map((id) => { const x = S.O2DEV[id]; return `<button class="btn gauge${on(id)}" data-act="${id}" title="${esc(x.blurb)}">${badge(x)} ${esc(x.name)}</button>`; }).join('');
    let ctl = '';
    if (d.valves) ctl = `<div class="small muted">Venturi valve — each colour is a fixed percentage at its own flow:</div><div class="act-grid gauges">${d.valves.map(([pc, hex, col, fl]) => `<button class="btn gauge${pc === p.o2valve ? ' on' : ''}" data-o2valve="${pc}"><span class="o2b" style="background:${hex};color:${hex === '#dfe5ea' || hex === '#f2cf2a' ? '#1a2029' : '#fff'}">${pc}%</span> ${col}, ${fl} L/min</button>`).join('')}</div>`;
    else if (d.min != null) {
      ctl = `<label class="o2sl">Flow <output data-o2o="flow">${p.o2flow} ${d.unit}</output><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${p.o2flow}" data-o2="flow"></label>`;
      if (d.dial) ctl += `<label class="o2sl">Oxygen dial <output data-o2o="dial">FiO₂ ${(+p.o2dial).toFixed(2)}</output><input type="range" min="0.21" max="1" step="0.01" value="${p.o2dial}" data-o2="dial"></label>`;
    }
    const pct = Math.round(p.fio2 * 100), tgt = p.spo2 >= 94 && p.spo2 <= 98 ? 'ok' : p.spo2 > 98 ? 'hi' : 'lo';
    const rd = `<div class="o2rd"><div><span>Delivering</span><b>${p.o2dev === 'o2_off' ? 'Room air' : 'about ' + pct + '%'}</b></div><div><span>SpO₂ now</span><b class="o2${tgt}">${p.noMonitor ? '—' : p.spo2 + '%'}</b></div><div><span>Usual target</span><b>94–98%</b></div></div>`;
    return `<div class="grp o2grp"><h4>Oxygen</h4><div class="act-grid gauges">${devs}</div>${ctl}${rd}<p class="small muted">${esc(d.blurb)}</p></div>`;
  }
  // ---- Airway adjuncts: what is holding the tongue forward, shown like the cannulas ----
  function adjunctHTML() {
    const e = state.eng, p = e.p, scn = state.scn, kit = scn.kit || {};
    if (p.ventilated || p.sga || scn.ga || e.mach || (kit.actions && !kit.actions.includes('airway_manoeuvre'))) return '';
    const O = S.OPA, sizes = p.paed ? [0, 1, 2] : [2, 3, 4], npas = p.paed ? [5, 5.5, 6] : S.NPA;
    const ob = (z) => `<span class="o2b" style="background:${O[z][0]};color:${O[z][0] === '#f4f4ef' || O[z][0] === '#f2cf2a' ? '#1a2029' : '#fff'}">${z}</span>`;
    const cur = p.opa ? `<span class="cline">${ob(p.opa)} Guedel size ${p.opa} (${O[p.opa][1]})</span>`
      : p.npa ? `<span class="cline"><span class="o2b" style="background:#8fa3b5;color:#fff">NPA</span> Nasal airway size ${p.npa}</span>`
      : '<span class="muted small">No adjunct in</span>';
    const out = p.opa || p.npa ? `<div class="act-grid"><button class="btn" data-act="adjunct_out">Remove the adjunct</button></div>` : '';
    return `<div class="grp"><h4>Airway adjuncts</h4><div class="clines">${cur}</div>
      <div class="small muted">Oropharyngeal (Guedel) — sized incisors to the angle of the jaw, and only tolerated without a gag reflex:</div>
      <div class="act-grid gauges">${sizes.map((z) => `<button class="btn gauge${p.opa === z ? ' on' : ''}" data-opa="${z}">${ob(z)} Size ${z} (${O[z][1]})</button>`).join('')}</div>
      <div class="small muted">Nasopharyngeal — tolerated awake; avoid with a suspected base-of-skull fracture:</div>
      <div class="act-grid gauges">${npas.map((z) => `<button class="btn gauge${p.npa === z ? ' on' : ''}" data-npa="${z}">Size ${z}</button>`).join('')}</div>${out}</div>`;
  }
  // Vascular access: current lines as colour-coded badges, plus gauge choices for the next cannula (max 3 IV + 1 IO).
  function accessHTML() {
    const e = state.eng, p = e.p, scn = state.scn, kit = scn.kit || {};
    if (scn.ga || kit.fluids === false || (kit.actions && !kit.actions.includes('resite_iv'))) return '';
    const C = S.CANNULA, n = e.ivCount();
    const badge = (g) => `<span class="cbadge" style="background:${C[g].hex}${g === 22 || g === 'IO' ? ';color:#fff' : ''}">${g === 'IO' ? 'IO' : g + 'G'}</span>`;
    const cur = e.lines.length ? e.lines.map((l) => `<span class="cline">${badge(l.g)} ${esc(l.site)}</span>`).join('') : '<span class="muted small">No working access</span>';
    const gauges = p.paed ? [18, 20, 22, 24] : [14, 16, 18, 20, 22];
    const ord = ['1st', '2nd', '3rd'][n];
    const ivBtns = n < 3 ? `<div class="small muted">Site ${ord} cannula — choose gauge:</div><div class="act-grid gauges">${gauges.map((g) => `<button class="btn gauge" data-line="${g}" title="${g}G ${C[g].col}">${badge(g)} ${g}G ${C[g].col}</button>`).join('')}</div>` : '';
    const io = e.lines.some((l) => l.g === 'IO') ? '' : `<div class="act-grid"><button class="btn gauge" data-line="IO">${badge('IO')} Intraosseous needle (${p.paed ? 'proximal tibia' : 'humerus'})</button></div>`;
    return `<div class="grp"><h4>Vascular access</h4><div class="clines">${cur}</div>${ivBtns}${io}</div>`;
  }
  // ---------------- standard ventilator panel (ED, ICU and theatre all use this) ----------------
  // theatre = true: FiO₂ comes from the anaesthetic machine's fresh gas, so no FiO₂ control here.
  function ventHTML(e, theatre) {
    const p = e.p, ref = e.vtRef(), ibw = ref / 7, pc = p.ventMode === 'PCV';
    const vt = p.ventVt || Math.round(ref / 10) * 10, pin = p.pinsp || 16, ie = p.ventIE || '1:2';
    const sl = (k, lab, unit, min, max, step, val) => `<label>${lab} <output data-vo="${k}">${val}${unit}</output><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-vent="${k}"></label>`;
    const del = p.vtDel != null ? p.vtDel : vt;
    const ro = (k, v, cls) => `<div class="vent-rd ${cls || ''}"><span>${k}</span><b>${v}</b></div>`;
    return `<div class="vent-std">
      <div class="vent-modes seg"><button class="${pc ? '' : 'on'}" data-vmode="VCV">Volume control (VCV)</button><button class="${pc ? 'on' : ''}" data-vmode="PCV">Pressure control (PCV)</button></div>
      <div class="vent">
        ${theatre ? `<div class="small muted">FiO₂ ${p.fio2.toFixed(2)} — set by the O₂ in the fresh gas on the anaesthetic machine.</div>` : sl('fio2', 'FiO₂', '', 0.21, 1, 0.05, p.fio2.toFixed(2))}
        ${pc ? sl('pinsp', 'Pinsp above PEEP (cmH₂O)', '', 6, 35, 1, pin) : sl('ventVt', 'Tidal volume (mL)', '', Math.round(ibw * 4 / 10) * 10, Math.round(ibw * 12 / 10) * 10, 10, vt)}
        ${sl('ventRR', 'Rate (/min)', '', 6, 35, 1, p.ventRR)}
        ${sl('peep', 'PEEP (cmH₂O)', '', 0, 20, 1, p.peep)}
        <label>I:E <select data-vent-ie>${['1:1', '1:2', '1:3', '1:4'].map((x) => `<option ${x === ie ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      </div>
      <div class="vent-readouts">${ventRO(e)}</div>
      <p class="small muted">Lung-protective: Vt 6–8 mL/kg ideal body weight (≈ ${Math.round(ibw)} kg → ${Math.round(ibw * 6)}–${Math.round(ibw * 8)} mL), Pplat &lt; 30, PEEP 5+. Longer I:E (1:3–1:4) lets trapped gas out in bronchospasm.</p>
    </div>`;
  }
  function ventRO(e) {
    const p = e.p, ibw = e.vtRef() / 7, del = p.vtDel != null ? p.vtDel : (p.ventVt || e.vtRef());
    const ro = (k, v, cls) => `<div class="vent-rd ${cls || ''}"><span>${k}</span><b>${v}</b></div>`;
    return `${ro('Vt delivered', `${del} mL · ${(del / ibw).toFixed(1)} mL/kg`, del / ibw > 10 || del / ibw < 4 ? 'warn' : '')}
        ${ro('Minute volume', `${(p.mv != null ? p.mv : (p.ventRR * del) / 1000).toFixed(1)} L/min`)}
        ${ro('Ppeak', `${Math.round(p.paw)} cmH₂O`, p.paw > 35 ? 'warn' : '')}
        ${ro('Pplat', `${p.pplat != null ? p.pplat : '—'} cmH₂O`, p.pplat > 30 ? 'warn' : '')}
        ${ro('Total PEEP', `${Math.round(p.peep + p.autoPEEP)} cmH₂O${p.autoPEEP >= 1 ? ' (auto ' + Math.round(p.autoPEEP) + ')' : ''}`, p.autoPEEP >= 3 ? 'warn' : '')}
        ${ro('EtCO₂', `${(p.etco2 / 7.5).toFixed(1)} kPa`)}`;
  }
  function ventWire(body, e, guard) {
    $$('[data-vent]', body).forEach((r) => {
      const o = $(`[data-vo="${r.dataset.vent}"]`, body);
      r.oninput = () => { if (o) o.textContent = r.dataset.vent === 'fio2' ? (+r.value).toFixed(2) : r.value; };
      r.onchange = () => guard() && e.setVent(r.dataset.vent, +r.value);
    });
    $$('[data-vmode]', body).forEach((b) => (b.onclick = () => { if (!guard() || b.dataset.vmode === (e.p.ventMode || 'VCV')) return; e.setVent('ventMode', b.dataset.vmode); if (b.dataset.vmode === 'PCV' && !e.p.pinsp) e.p.pinsp = 16; renderTab(); }));
    const ie = $('[data-vent-ie]', body); if (ie) ie.onchange = () => guard() && e.setVent('ventIE', ie.value);
  }
  S.Vent = { html: ventHTML, wire: ventWire };
  function invHTML(all) {
    const scn = state.scn, inv = scn.inv || {};
    if (scn.kit && scn.kit.inv === false) return `<p class="muted">${esc(scn.kit.note || 'No investigations are available in this setting.')}</p>`;
    const b = (k, t, i) => `<button class="btn" data-inv="${k}"${i == null ? '' : ` data-i="${i}"`}>${t}</button>`;
    const base = { bed: [['gas', 'Blood gas (point-of-care, ~5 s)'], ['ecg', '12-lead ECG'], ['pocus', 'Point-of-care ultrasound']], lab: [['bloods', 'Lab bloods &amp; cultures (~20 s)']], img: [['cxr', 'Portable chest X-ray (~15 s)'], ...S.Menu.IMG.map(([k, n]) => ['ct', esc(n), k])] };
    const own = Object.fromEntries((scn.extraActions || []).map((a) => [a.id, a])); // stroke has its own CT angiogram action: it takes the standard one's place
    const res = `<div class="grp results"><h4>Results</h4>${state.results.length ? state.results.map((r, i) => `<button class="btn sm" data-res="${i}">${esc(r.name)} · ${r.at}</button>`).join('') : '<span class="muted small">No results yet.</span>'}</div>`;
    const parts = {}; S.Menu.SECS.inv.forEach(([k, n]) => { const list = k === 'img' ? base.img.map((x) => (x[2] && own[x[2]] ? own[x[2]] : { html: b(...x) })) : S.Menu.blend(base[k].map((x) => ({ id: x[0], html: b(...x) })), caseActs('inv', k)); parts[k] = { html: `<div class="grp"><h4>${esc(n)}${k === 'img' ? ' <span class="muted">· CT takes ~40 s</span>' : ''}</h4><div class="act-grid">${list.map((x) => x.html || actBtn(x)).join('')}</div></div>` }; });
    return res + S.Menu.wrap('inv', parts, all, true);
  }
  // Keep the ABCDE exam consistent with airway interventions made during the scenario
  // (scenario exam text is written for the patient as they arrive).
  function adjustExam(ex, e) {
    const p = e.p, f = e.flags, how = f.airway;
    if (!how) return ex;
    const kPa = (p.etco2 / 7.5).toFixed(1);
    const tube = how === 'ett' || how === 'fona';
    const already = (k, re) => re.test(ex[k] || '');
    if (tube) {
      if (f.tubeDisplaced) ex.A = 'Tube appears to have moved — no capnography trace, air leak and gurgling at the mouth, ventilator high/low-pressure alarms.';
      else if (!already('A', /tube|ETT|intubat|cric/i)) ex.A = how === 'fona' ? `Cricothyroidotomy (cuffed 6.0 tube) in situ, secured; capnography trace present (EtCO₂ ${kPa} kPa).` : `Cuffed tracheal tube in situ, ${p.paed ? Math.round((p.age || 4) / 2 + 12) : p.sex === 'F' ? 21 : 23} cm at the lips, secured; square-wave capnography trace (EtCO₂ ${kPa} kPa).`;
      if (!already('B', /ventilat/i)) {
        const selfVent = /\bRR\b|SpO|accessory|sentence|speak|talk|distress|PEF|tachypn|work of breathing|recession|tracheal tug|stridor|drool|nasal flar|grunt|head bob|tiring|exhaust/i;
        const keep = String(ex.B || '').split(/(?<=\.)\s+/).map((s) => s.replace(/\.$/, '').split(/,\s+/).filter((c) => c && !selfVent.test(c)).join(', ')).filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1) + '.');
        ex.B = `${p.handBag ? `Hand-ventilated with a bag through the tube: FiO₂ ${p.fio2.toFixed(2)}, about ${p.ventRR} breaths/min.` : `Ventilated: FiO₂ ${p.fio2.toFixed(2)}, RR ${p.ventRR}, PEEP ${p.peep}, peak pressure ${Math.round(p.paw || 20)} cmH₂O.`} SpO₂ ${p.spo2}%. ${keep.join(' ') || 'Bilateral chest expansion, equal air entry.'}`.trim();
      }
      const paralysed = f.paralysed && !(e.total('sugammadex') > 0);
      if (!already('D', /anaesthetis|sedat|paraly|GCS 3/i)) {
        const own = String(ex.D || '').split(/(?<=\.)\s+/).filter((x) => /pupil|fontanelle|glucose|BM\b/i.test(x)).map((x) => x.replace(/^.*?(?=(Left|Right|Pupil|Fontanelle|Glucose|BM))/i, ''));
        const pupils = own.length ? own.join(' ') : 'Pupils 3 mm, equal and reactive.';
        ex.D = paralysed
          ? `Anaesthetised and paralysed after RSI (${f.induction === 'rsi_ketamine' ? 'ketamine' : f.induction === 'rsi_propofol' ? 'propofol' : 'induction agent'} + rocuronium): GCS 3T (E1 VT M1) — not assessable. ${pupils} Any seizure activity would be masked by the neuromuscular blocker.`
          : `Intubated and sedated: GCS ${Math.min(p.gcs || 3, 8)}T. ${pupils}`;
      }
    } else if (how === 'sga') {
      if (!already('A', /i-gel|supraglottic|SGA/i)) ex.A = `i-gel in situ; capnography trace present (EtCO₂ ${kPa} kPa).`;
    } else if (how === 'bvm' && p.assisted && !p.ventilated && !already('A', /BVM|bag/i)) {
      ex.A = 'Airway supported: two-person bag-valve-mask with adjuncts, good chest rise.';
    }
    return ex;
  }
  // Consciousness for the readings strip, in the examination's own terms: a GCS where one was scored, otherwise the state described.
  function conscOf(text) {
    const d = String(text || ''), q = /GCS\s*(?:of\s*|~\s*)?(\d{1,2}T?)/i.exec(d); if (q) return { lab: 'GCS', val: q[1] };
    const W = [[/seizure|convuls|jerking/i, 'Seizing'], [/responds to pain|AVPU:? P\b/i, 'Pain only'], [/responds to voice|AVPU:? V\b/i, 'Voice'], [/unresponsive|unconscious/i, 'Unresponsive'], [/semi-conscious/i, 'Semi-conscious'], [/anaesthetised|under sevoflurane/i, 'Anaesthetised'], [/sedated/i, 'Sedated'], [/paralysed/i, 'Paralysed'], [/drowsy/i, 'Drowsy'], [/lethargic/i, 'Lethargic'], [/floppy/i, 'Floppy'], [/confused/i, 'Confused'], [/agitated/i, 'Agitated'], [/irritable/i, 'Irritable'], [/\bawake\b/i, 'Awake'], [/\balert\b/i, 'Alert']];
    const w = W.find((x) => x[0].test(d)); return w ? { lab: 'State', val: w[1] } : { lab: 'GCS', val: '–', none: true };
  }
  function examHTML() {
    if (state.examPrompt) return `<div class="exam"><p class="muted small">Start with an ABCDE assessment.</p><div class="row-end"><button class="btn primary" data-reexam>Examine patient (ABCDE)</button></div></div>`;
    const ex = adjustExam(state.scn.exam ? Object.assign({}, state.scn.exam(state.eng)) : {}, state.eng);
    if (!state.scn.ga && ex.C && !(state.scn.kit && state.scn.kit.fluids === false)) {
      const pp = state.eng.p, extra = [pp.cvc ? 'right internal jugular central venous catheter' : '', pp.artLine ? 'radial arterial line' : ''].filter(Boolean);
      ex.C = String(ex.C).trim() + ' IV access: ' + state.eng.lineText() + (extra.length ? '; also ' + extra.join(' and ') + ' in situ' : '') + '.';
    }
    state.eng.mark('exam');
    state.consc = Object.assign(conscOf(ex.D), { at: state.elapsed });
    return `<div class="exam"><p class="muted small">Examination findings now (${fmt(state.elapsed).slice(0, 5)}). Re-open this tab to re-examine.</p><dl>${['A', 'B', 'C', 'D', 'E'].map((k) => `<dt>${k}</dt><dd>${esc(ex[k] || '—')}</dd>`).join('')}</dl><div class="row-end"><button class="btn sm" data-reexam>Re-examine</button></div></div>`;
  }
  function wireTab(body) {
    const e = state.eng;
    const guard = () => { if (state.paused || e.outcome) { toast(e.outcome ? 'Scenario has ended.' : 'Press start / resume first.', 'warn'); return false; } return true; };
    $$('[data-bolus]', body).forEach((b) => (b.onclick = () => guard() && e.giveBolus(b.dataset.bolus, +b.dataset.dose)));
    $$('[data-inf]', body).forEach((b) => (b.onclick = () => { if (!guard()) return; const inp = $(`[data-infin="${b.dataset.inf}"]`, body); const d = S.drugById[b.dataset.inf]; const v = Math.max(0, Math.min(d.inf.max, +inp.value || 0)); e.setInfusion(d.id, v); }));
    $$('[data-stop]', body).forEach((b) => (b.onclick = () => guard() && e.setInfusion(b.dataset.stop, 0)));
    $$('[data-info]', body).forEach((b) => (b.onclick = () => b.closest('.drug').classList.toggle('show-info')));
    $$('[data-fdur]', body).forEach((x) => (x.onchange = () => { state.fdur = state.fdur || {}; state.fdur[x.dataset.fdur] = +x.value; }));
    $$('[data-fluid]', body).forEach((b) => (b.onclick = () => { if (!guard()) return; const sel = $(`[data-fdur="${b.dataset.fluid}"]`, body); e.giveFluid(b.dataset.fluid, sel ? +sel.value : undefined); }));
    $$('[data-frun]', body).forEach((x) => (x.onchange = () => e.setFluidDur(x.dataset.frun, +x.value)));
    $$('[data-fstop]', body).forEach((b) => (b.onclick = () => e.stopFluid(b.dataset.fstop)));
    $$('[data-msec]', body).forEach((x) => (x.onclick = () => { S.Menu.cur[x.dataset.mtab] = x.dataset.msec; renderTab(); body.scrollTop = 0; const y = $(`[data-msec="${x.dataset.msec}"]`, body); if (y) y.focus({ preventScroll: true }); }));
    $$('[data-act]', body).forEach((b) => (b.onclick = () => guard() && e.doAction(b.dataset.act)));
    $$('[data-line]', body).forEach((b) => (b.onclick = () => guard() && e.siteLine(b.dataset.line)));
    $$('[data-o2]', body).forEach((r) => {
      const o = $(`[data-o2o="${r.dataset.o2}"]`, body), d = S.O2DEV[e.p.o2dev] || {};
      r.oninput = () => { if (o) o.textContent = r.dataset.o2 === 'dial' ? 'FiO₂ ' + (+r.value).toFixed(2) : r.value + ' ' + d.unit; };
      r.onchange = () => { if (!guard()) { r.value = r.dataset.o2 === 'dial' ? e.p.o2dial : e.p.o2flow; return; } e.setO2(r.dataset.o2, +r.value); renderTab(); };
    });
    $$('[data-o2valve]', body).forEach((b) => (b.onclick = () => { if (!guard()) return; e.setO2('valve', +b.dataset.o2valve); renderTab(); }));
    $$('[data-opa]', body).forEach((b) => (b.onclick = () => guard() && e.doAction('opa', { size: +b.dataset.opa })));
    $$('[data-npa]', body).forEach((b) => (b.onclick = () => guard() && e.doAction('npa', { size: +b.dataset.npa })));
    ventWire(body, e, guard);
    $$('[data-inv]', body).forEach((b) => (b.onclick = () => guard() && requestInv(b.dataset.inv, b.dataset.i)));
    $$('[data-res]', body).forEach((b) => (b.onclick = () => showResult(state.results[+b.dataset.res])));
    const rx = $('[data-reexam]', body); if (rx) rx.onclick = () => { if (state.paused && !state.eng.outcome) { toast('Press start / resume first.', 'warn'); return; } state.examPrompt = false; renderTab(); };
  }
  function renderPumps() {
    const e = state.eng;
    const ids = Object.keys(e.pools).filter((k) => e.pools[k].rate > 0 && S.drugById[k]);
    $('#pumpsCard').hidden = !ids.length;
    $('#pumps').innerHTML = ids.map((id) => { const d = S.drugById[id]; return `<div class="pump"><span class="nm">${esc(d.name)}</span><input type="number" min="0" max="${d.inf.max}" step="${d.inf.step}" value="${e.rate(id)}" data-pin="${id}" aria-label="rate"> <span class="muted small">${d.inf.unit}</span><button class="btn sm" data-pset="${id}">Set</button><button class="btn sm danger" data-pstop="${id}">Stop</button></div>`; }).join('');
    $$('[data-pset]').forEach((b) => (b.onclick = () => { const v = +$(`[data-pin="${b.dataset.pset}"]`).value; const d = S.drugById[b.dataset.pset]; e.setInfusion(d.id, Math.max(0, Math.min(d.inf.max, v || 0))); }));
    $$('[data-pstop]').forEach((b) => (b.onclick = () => e.setInfusion(b.dataset.pstop, 0)));
  }

  // ---------------- investigations ----------------
  const val = (x, e) => (typeof x === 'function' ? x(e) : x);
  function addResult(r) { r.at = fmt(state.elapsed).slice(0, 5); state.results.push(r); if (state.tab === 'inv') renderTab(); }
  function requestInv(kind, idx) {
    const e = state.eng, inv = state.scn.inv || {};
    // Requests this case has no result for: a reply, not an invented finding. They don't count as having done the investigation.
    const at = kind === 'ct' ? S.Menu.scan(state.scn.id, idx) : -1, xr = idx === 'pxr' || idx === 'limb', nm = kind === 'ct' ? (S.Menu.IMG.find((x) => x[0] === idx) || ['', 'Scan'])[1] : '';
    if (kind === 'ct' && !xr && e.p.arrested) { e.say(`${nm}: not possible during cardiac arrest.`, 'warn'); return; }
    if (kind === 'ct' && at < 0) { e.say(`${nm} discussed with radiology: ${(inv.ct || []).length ? '“That won’t answer the main question here. What are you most worried about?”' : '“That won’t change what you do in the next few minutes. Treat first, then call us back if you still need it.”'}`, 'info'); return; }
    if (kind === 'pocus' && !(inv.pocus || []).length) { e.say('Point-of-care ultrasound: nothing that changes your plan at the moment.', 'info'); return; }
    if (kind === 'ct') idx = at;
    e.investigate(kind);
    if (kind === 'gas') {
      e.say('Blood gas sent to the analyser…');
      e.after(5, () => { const g = e.gas(); const extra = inv.gasExtra ? inv.gasExtra(e) : []; const r = { name: `${e.p.ventilated || e.p.artLine ? 'ABG' : 'VBG/ABG'}`, kind: 'gas', g, extra, fio2: e.p.fio2 }; addResult(r); toast('Blood gas result ready', 'good'); showResult(r); });
    } else if (kind === 'bloods') {
      e.say('Bloods (incl. cultures, group & save) sent to the lab — results in ~20 s.');
      e.after(20, () => { const rows = inv.bloods ? inv.bloods(e) : S.labs(e); const r = { name: 'Lab bloods', kind: 'labs', rows, extra: inv.extra || [] }; addResult(r); toast('Lab results are back', 'good'); });
    } else if (kind === 'ecg') {
      const raw = val(inv.ecg, e) || {};
      const spec = Object.assign({}, raw);
      spec.snap = S.Imaging.ecgSnapshot(e, spec);
      spec.desc = S.ecgReport(spec.snap.p, S.ecgMorph(spec.snap.p), raw.note ? 'Clinical correlation: ' + raw.note : '');
      spec.kind = 'ecg';
      const r = { name: '12-lead ECG', kind: 'img', spec, report: spec.desc }; addResult(r); showResult(r);
    } else if (kind === 'cxr') {
      e.say('Radiographer coming with the portable X-ray (~15 s).');
      e.after(15, () => { const c = val(inv.cxr, e) || { findings: [], report: 'Normal.' }; const spec = Object.assign({ kind: 'cxr' }, c); const r = { name: 'Chest X-ray', kind: 'img', spec, report: c.report }; addResult(r); toast('Chest X-ray available', 'good'); showResult(r); });
    } else if (kind === 'ct') {
      const c = (inv.ct || [])[+idx];
      e.say(`Transfer to CT for ${c.label} (~40 s).`, e.p.map < 65 ? 'warn' : 'info');
      e.after(40, () => { const spec = Object.assign({ kind: 'ct' }, c); const r = { name: c.label, kind: 'img', spec, report: typeof c.report === 'function' ? c.report(e) : c.report }; addResult(r); toast(`${c.label} reported`, 'good'); showResult(r); });
    } else if (kind === 'pocus') {
      const r = { name: 'POCUS', kind: 'pocus', views: (inv.pocus || []).map((v) => Object.assign({}, v, { report: typeof v.report === 'function' ? v.report(e) : v.report })) }; addResult(r); showResult(r);
    }
  }
  function flag(v, ref) {
    const n = parseFloat(String(v).replace(/[<>]/g, '')); if (isNaN(n) || !ref) return '';
    let m = /^([\d.]+)–([\d.]+)$/.exec(ref); if (m) return n < +m[1] ? 'lo' : n > +m[2] ? 'hi' : '';
    m = /^<([\d.]+)$/.exec(ref); if (m) return n >= +m[1] ? 'hi' : '';
    return '';
  }
  function showResult(r) {
    if (!r) return;
    if (r.kind === 'gas') {
      const g = r.g;
      const rows = [
        ['pH', g.ph.toFixed(2), '7.35–7.45'], ['pCO₂', g.pco2.toFixed(1) + ' kPa', '4.7–6.0'], ['pO₂', g.po2.toFixed(1) + ' kPa', '10.0–13.0'], ['HCO₃⁻', g.hco3.toFixed(1) + ' mmol/L', '22–26'],
        ['Base excess', g.be.toFixed(1), '-2–2'], ['Lactate', g.lactate.toFixed(1) + ' mmol/L', '0.5–2.0'], ['Na⁺', Math.round(g.na) + ' mmol/L', '135–145'], ['K⁺', g.k.toFixed(1) + ' mmol/L', '3.5–5.0'],
        ['Glucose', g.glucose.toFixed(1) + ' mmol/L', '4.0–7.8'], ['Hb', Math.round(g.hb) + ' g/L', '115–180'], ['SaO₂', g.sao2.toFixed(0) + '%', '94–100'], ['iCa²⁺', g.ica.toFixed(2) + ' mmol/L', '1.15–1.30'],
        ...r.extra,
      ];
      const fl = (v, ref) => { const n = parseFloat(v); const m = /^(-?[\d.]+)–(-?[\d.]+)$/.exec(ref || ''); return m && !isNaN(n) ? (n < +m[1] ? 'lo' : n > +m[2] ? 'hi' : '') : ''; };
      openModal(`Blood gas — taken at ${r.at} (FiO₂ ${r.fio2.toFixed(2)})`, `<table class="labs"><tr><th>Test</th><th>Result</th><th>Range</th></tr>${rows.map(([a, b, c]) => `<tr><td>${a}</td><td class="v ${fl(b, c)}">${b}</td><td class="muted">${c || ''}</td></tr>`).join('')}</table><p class="muted small">A-a gradient and P/F ratio can be calculated from pO₂ and FiO₂. Arterial values unless no arterial access (venous pO₂ not interpretable).</p>`);
    } else if (r.kind === 'labs') {
      const rows = r.rows;
      const html = `<div class="lab-cols"><table class="labs">${rows.map((x) => x.length === 1 ? `<tr class="sec"><td colspan="3">${x[0]}</td></tr>` : `<tr><td>${esc(x[0])}</td><td class="v ${flag(x[1], x[3])}">${esc(x[1])} <span class="muted">${esc(x[2] || '')}</span></td><td class="muted">${esc(x[3] || '')}</td></tr>`).join('')}</table>${r.extra.length ? `<table class="labs"><tr class="sec"><td colspan="2">Other results</td></tr>${r.extra.map((x) => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table>` : ''}</div>`;
      openModal(`Laboratory results — reported ${r.at}`, html);
    } else if (r.kind === 'img' || r.kind === 'pocus') {
      const title = r.kind === 'pocus' ? 'Point-of-care ultrasound' : r.name + ` — ${r.at}`;
      openModal(title, '<div class="res-host"></div>', () => resultView($('.res-host'), r, reportMode()));
    }
  }

  // Report access: junior/senior can choose to reveal the formal report; consultants interpret the image
  // themselves and see the reports only in the debrief.
  function reportMode() { return state.ended || (state.eng && state.eng.outcome) ? 'show' : state.eng && state.eng.level === 'consultant' && !state.scn.tutorial ? 'locked' : 'ask'; }
  function reportBlock(r, text, mode, label) {
    const h = `<h4>${esc(label || 'Report')}</h4>`;
    if (mode === 'show' || r.revealed) return h + `<p>${esc(text || '')}</p>`;
    if (mode === 'locked') return h + '<p class="muted">Consultant grade: interpret this yourself — the formal report is available in the debrief.</p>';
    return h + '<p class="muted small">Interpret it yourself first.</p><button class="btn sm" data-reveal>Show report</button>';
  }
  // Render a result (image/ECG/POCUS) with its report into an element; returns a cleanup function.
  function resultView(host, r, mode) {
    if (r.kind === 'img') {
      const note = r.spec.kind === 'ecg' ? 'ECG generated live from the simulated patient.' : 'The image is a representative, openly-licensed example of the finding — not the simulated patient. The report describes this patient.';
      const hidden = () => mode !== 'show' && !r.revealed;
      const draw = () => { host.querySelector('.rep-txt').innerHTML = reportBlock(r, r.report, mode); if (!hidden()) S.Imaging.revealCaption(host); const rb = host.querySelector('[data-reveal]'); if (rb) rb.onclick = () => { r.revealed = true; draw(); }; };
      host.innerHTML = `<div class="img-wrap"${r.spec.kind === 'ecg' ? ' style="grid-template-columns:1fr"' : ''}><div class="img-host"></div><div class="report"><div class="rep-txt"></div><p class="muted small">${note}</p></div></div>`;
      const stop = S.Imaging.mount(host.querySelector('.img-host'), r.spec, state.eng, { hideCaption: hidden() });
      draw();
      return stop;
    }
    const vs = r.views || [];
    if (!vs.length) { host.innerHTML = '<p>No views available.</p>'; return () => {}; }
    host.innerHTML = `<div class="view-tabs">${vs.map((v, i) => `<button class="btn sm ${i ? '' : 'on'}" data-view="${i}">${esc(v.label)}</button>`).join('')}</div><div class="img-wrap"><div class="img-host"></div><div class="report"><div class="rep-txt"></div><p class="muted small">Representative openly-licensed clip of the finding — not the simulated patient. The report describes this patient.</p></div></div>`;
    let stop = null, cur = 0;
    const hid = (v) => mode !== 'show' && !v.revealed;
    const draw = () => { const v = vs[cur]; host.querySelector('.rep-txt').innerHTML = reportBlock(v, v.report, mode, v.label); if (!hid(v)) S.Imaging.revealCaption(host); const rb = host.querySelector('[data-reveal]'); if (rb) rb.onclick = () => { v.revealed = true; draw(); }; };
    const show = (i) => { if (stop) stop(); cur = i; stop = S.Imaging.mount(host.querySelector('.img-host'), Object.assign({ kind: 'pocus' }, vs[i]), state.eng, { hideCaption: hid(vs[i]) }); draw(); $$('[data-view]', host).forEach((b) => b.classList.toggle('on', +b.dataset.view === i)); };
    $$('[data-view]', host).forEach((b) => (b.onclick = () => show(+b.dataset.view)));
    show(0);
    return () => { if (stop) stop(); };
  }

  // ---------------- modal ----------------
  function openModal(title, html, mount) {
    if (state.stopAnim) { state.stopAnim(); state.stopAnim = null; }
    $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html; $('#modal').hidden = false;
    document.documentElement.classList.toggle('modal-case', caseModal()); if (caseModal()) renderVitals();
    if (mount) { const s = mount(); if (typeof s === 'function') state.stopAnim = s; }
    $('#modalClose').focus();
  }
  function closeModal() {
    if (state.stopAnim) { state.stopAnim(); state.stopAnim = null; }
    if (state.hintTimer) { clearInterval(state.hintTimer); state.hintTimer = null; }
    $('#modal').hidden = true; document.documentElement.classList.remove('modal-case'); if (state.mon) renderVitals();
  }
  $('#modalClose').onclick = closeModal;
  $('#modal').onclick = (ev) => { if (ev.target.id === 'modal') closeModal(); };
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  // ---------------- early warning score ----------------
  function ewsNow() {
    const e = state.eng, p = e.p, it = (state.mon && state.mon.shown) || [], by = (l) => it.find((x) => x.lab === l), num = (x) => { const n = x ? parseInt(x.val, 10) : NaN; return isFinite(n) ? n : null; };
    const ex = adjustExam(state.scn.exam ? Object.assign({}, state.scn.exam(e)) : {}, e);
    return S.EWS.assess({ p, scn: state.scn, exam: ex, consc: conscOf(ex.D), spo2: num(by('SpO₂')), sbp: num(by('ABP') || by('NIBP')) });
  }
  $('#ewsBtn').onclick = () => {
    if (!state.eng) return; const r = ewsNow();
    openModal(r.kid ? 'PEWS and normal ranges' : 'NEWS2 score', `<div id="ewsHost" class="ews">${S.EWS.html(r)}</div>`, () => { let last = ''; const t = setInterval(() => { const h = $('#ewsHost'); if (!h || !state.eng || state.eng.outcome) return; const x = S.EWS.html(ewsNow()); if (x !== last) { last = x; h.innerHTML = x; } }, 1000); return () => clearInterval(t); });
  };

  // ---------------- hint ----------------
  $('#hintBtn').onclick = () => {
    if (!state.eng) return;
    state.hints++;
    state.eng.emit({ type: 'hint', text: 'Hint viewed', kind: 'warn' });
    const tabs = [['mech', 'Mechanism'], ['circ', 'Live circulation'], ['fs', 'Frank–Starling'], ['prof', 'Shock profiles']];
    openModal('Physiology hint', `<div class="view-tabs">${tabs.map(([k, l], i) => `<button class="btn sm ${i ? '' : 'on'}" data-ht="${k}">${l}</button>`).join('')}</div><div id="hintHost"></div><p class="muted small" id="hintNote"></p>`, () => {
      let cur = 'mech';
      const draw = () => {
        const e = state.eng, s = state.scn;
        const host = $('#hintHost'); if (!host) return;
        if (cur === 'mech') { host.innerHTML = S.Schematics.mechanism(s); $('#hintNote').textContent = 'Green boxes show where treatments act. Your use of hints is recorded in the debrief.'; }
        if (cur === 'circ') { host.innerHTML = S.Schematics.circulation(e, s); $('#hintNote').textContent = 'Live model of this patient: updates every second.'; }
        if (cur === 'fs') { host.innerHTML = S.Schematics.starling(e); $('#hintNote').textContent = 'The orange curve is this patient\'s current contractility; the dot is where they sit on it.'; }
        if (cur === 'prof') { host.innerHTML = S.Schematics.profiles(e, s); $('#hintNote').textContent = 'Classic haemodynamic patterns. Highlighted row = the shock type in this scenario.'; }
      };
      $$('[data-ht]').forEach((b) => (b.onclick = () => { cur = b.dataset.ht; $$('[data-ht]').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
      draw();
      state.hintTimer = setInterval(() => { if (cur === 'circ' || cur === 'fs' || cur === 'prof') draw(); }, 1000);
    });
  };

  // ---------------- patient picture: close on the patient, or the whole bay ----------------
  function ptView(next) {
    const cur = next || store.get('ptView', $('.patient-card').clientWidth < 600 ? 'patient' : 'bay');
    if (next) store.set('ptView', next);
    if (state.pv) state.pv.setView(cur);
    const b = $('#ptZoom'); b.textContent = cur === 'patient' ? 'Show equipment' : 'Zoom to patient'; b.onclick = () => ptView(cur === 'patient' ? 'bay' : 'patient');
  }
  // ---------------- top bar ----------------
  // Phones: the handover folds away once read, and the less-used buttons sit in a "more" menu.
  function setStem(open) { $('#stemCard').classList.toggle('open', open); $('#stemToggle').setAttribute('aria-expanded', open); }
  $('#stemToggle').onclick = () => setStem(!$('#stemCard').classList.contains('open'));
  function setMore(open) { $('#tbMore').classList.toggle('open', open); $('#moreBtn').setAttribute('aria-expanded', open); }
  $('#moreBtn').onclick = () => setMore(!$('#tbMore').classList.contains('open'));
  function setNav(open) { $('#homeNav').classList.toggle('open', open); const b = $('#navBtn'); b.setAttribute('aria-expanded', open); b.textContent = open ? 'Close' : 'Menu'; }
  $('#navBtn').onclick = () => setNav(!$('#homeNav').classList.contains('open'));
  document.addEventListener('click', (ev) => {
    if (!ev.target.isConnected) return; // the icon just pressed has been redrawn (sound on/off): keep the menu open
    if (!ev.target.closest('#moreBtn, #soundBtn, #coach')) setMore(false);
    if (!ev.target.closest('#navBtn')) setNav(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if ($('#tbMore').classList.contains('open')) { setMore(false); $('#moreBtn').focus(); }
    if ($('#homeNav').classList.contains('open')) { setNav(false); $('#navBtn').focus(); }
  });
  // Vital signs strip: appears under the top bar when the monitor has scrolled out of view.
  // It repeats exactly what the monitor is showing (including the last cuff pressure, '?' or no monitor), never the hidden true values.
  function renderVitals() {
    const el = $('#vitals'), m = state.mon; if (!el || !m) return;
    const off = m.c.getBoundingClientRect().bottom < $('#simBar').getBoundingClientRect().bottom + 40;
    const inCase = caseModal(), show = (off || inCase) && $('#briefing').hidden;
    if (el.hidden === show) el.hidden = !show;
    trend(); if (!show) return;
    const it = m.shown || [], by = (l) => it.find((x) => x.lab === l), T = state.trend.dir, p = state.eng.p;
    const co2 = by('EtCO₂') || ((state.gmon && state.gmon.shown) || []).find((x) => x.lab === 'EtCO₂');
    // The monitor flags EtCO₂ and respiratory rate as one tile; here the rate gets its own cell so the right number turns red.
    const rm = co2 && /RR (\d+)/.exec(co2.sub || ''), rrBad = rm && S.EWS.rrBad(p, +rm[1]), fico2 = co2 && /FiCO₂ ([\d.]+)/.exec(co2.sub || '');
    const c2 = co2 && rm ? { ...co2, alarm: co2.alarm && (!rrBad || !!(fico2 && +fico2[1] > 0.5)) } : co2;
    const cells = [['HR', by('HR')], ['BP', by('ABP') || by('NIBP')], ['SpO₂', by('SpO₂')], ['RR', rm ? { val: rm[1], col: co2.col, alarm: rrBad } : null], ['EtCO₂', c2]].filter((x) => x[1]);
    // second line: temperature, the oxygen being given, and consciousness as last examined (a bedside finding, so it is only as fresh as your last look)
    const g = state.consc, ago = g ? Math.max(0, Math.round((state.elapsed - g.at) / 1000)) : 0;
    const more = [['Temp', by('Temp')], ['FiO₂', { val: p.fio2 <= 0.215 ? 'Air' : p.fio2.toFixed(2), col: '#ffffff' }], [g ? g.lab : 'GCS', { val: g ? g.val : '–', col: '#ffffff', note: g && g.none ? 'not recorded' : g ? (ago < 10 ? 'now' : ago < 60 ? Math.floor(ago / 10) * 10 + ' s ago' : Math.floor(ago / 60) + ' min ago') : 'not examined' }]].filter((x) => x[1]);
    const kr = p.paed && p.age >= 0.03 ? S.EWS.ranges(p.age) : null, rg = kr ? { HR: kr.hr, BP: kr.sbp + ' sys', 'SpO₂': '≥ 95', RR: kr.rr } : {};
    const arrow = (l) => (T[l] ? `<i class="vt-t">${T[l] > 0 ? '▲' : '▼'}<span class="vt-sr"> ${T[l] > 0 ? 'rising' : 'falling'}</span></i>` : '');
    const cell = ([l, x]) => `<span class="vt${x.alarm ? ' al' : ''}${l === 'State' ? ' vt-w' : ''}" style="color:${x.col}"><small>${l}${arrow(l)}</small><b>${x.val}</b>${x.note ? `<em>${x.note}</em>` : ''}${rg[l] ? `<em class="vt-rg"><span class="vt-sr">normal </span>${rg[l]}</em>` : ''}</span>`;
    const html = `<span class="vt-row">${cells.length ? cells.map(cell).join('') : '<span class="vt-none">No monitor reading</span>'}</span><span class="vt-row vt-more">${more.map(cell).join('')}</span>`;
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
    if (inCase) document.documentElement.style.setProperty('--mt', Math.round(el.getBoundingClientRect().bottom) + 'px');
  }
  // a window opened during a live case: the readings stay on screen above it, because the clock is still running
  const caseModal = () => !$('#modal').hidden && !!state.eng && !state.eng.outcome && $('#sim').classList.contains('active');
  // direction of travel: the displayed value now against about 20 s ago; small wobbles are ignored
  const TREND = { HR: 6, BP: 6, 'SpO₂': 2, RR: 3, 'EtCO₂': 0.4, Temp: 0.3 };
  function trend() {
    const m = state.mon; if (!state.trend || state.trend.eng !== state.eng) { state.trend = { eng: state.eng, log: [], dir: {} }; state.consc = null; }
    const t = state.trend, now = state.elapsed / 1000; if (t.log.length && now - t.log[t.log.length - 1].at < 1) return;
    const it = [...((state.gmon && state.gmon.shown) || []), ...(m.shown || [])], v = { at: now }; it.forEach((x) => { const n = parseFloat(x.val); if (!isFinite(n)) return; if (x.lab === 'ABP') v.BP = n; else if (x.lab === 'NIBP') { if (v.BP == null) v.BP = n; } else if (x.lab in TREND) v[x.lab] = n; if (x.lab === 'EtCO₂') { const r = /RR (\d+)/.exec(x.sub || ''); if (r) v.RR = +r[1]; } });
    t.log.push(v); while (t.log.length > 1 && now - t.log[1].at >= 20) t.log.shift(); const a = t.log[0]; t.dir = {}; if (now - a.at < 8) return;
    for (const k in TREND) if (v[k] != null && a[k] != null && Math.abs(v[k] - a[k]) >= TREND[k]) t.dir[k] = v[k] > a[k] ? 1 : -1;
  }
  $('#vitals').onclick = () => window.scrollTo({ top: Math.max(0, $('.monitor-wrap').getBoundingClientRect().top + scrollY - $('#simBar').offsetHeight - 8), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  window.addEventListener('scroll', () => { if (state.mon && $('#sim').classList.contains('active')) renderVitals(); }, { passive: true });
  $('#pauseBtn').onclick = () => {
    if (!state.eng || state.eng.outcome || !$('#briefing').hidden) return;
    state.paused = !state.paused; state.last = performance.now();
    pauseIcon(state.paused);
    toast(state.paused ? 'Paused — stopwatch stopped.' : 'Resumed.', 'warn');
  };
  $('#soundBtn').onclick = () => { if (!state.mon) return; state.mon.sound = !state.mon.sound; store.set('sound', state.mon.sound); S.soundIcon(state.mon.sound); };
  $('#endBtn').onclick = () => { if (!state.eng) return; if (state.eng.outcome) { finish(state.eng.outcome); return; } state.eng.outcome = 'ended'; finish('ended'); };
  $('#backBtn').onclick = () => {
    const e = state.eng;
    if (e && !state.ended && !e.outcome && state.elapsed >= 5000 && !state.scn.tutorial) { e.outcome = 'ended'; finish('ended'); toast('Scenario ended early — your progress so far is saved. Press Menu again to leave.', 'good'); return; }
    location.hash = '';
  };
  window.addEventListener('pagehide', saveIncomplete);
  window.addEventListener('resize', () => { if (state.mon && $('#sim').classList.contains('active')) { state.mon.resize(); if (state.gmon) state.gmon.resize(); } });

  // ---------------- tutorial coach ----------------
  function renderCoach() {
    let box = $('#coach');
    const steps = state.scn && state.scn.coach;
    $$('.coach-hl').forEach((x) => x.classList.remove('coach-hl'));
    if (!steps || state.coachI == null || state.coachI >= steps.length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'coach'; box.className = 'coach'; box.setAttribute('role', 'status'); document.body.append(box); }
    const st = steps[state.coachI];
    const done = st.check ? !!st.check(state.eng) : true;
    const last = state.coachI === steps.length - 1;
    box.innerHTML = `<div class="coach-top"><b>Tutorial ${state.coachI + 1}/${steps.length}: ${esc(st.title)}</b><button class="btn ghost sm" id="coachHide">Hide</button></div><p>${esc(st.text)}</p><div class="coach-btns"><button class="btn sm" id="coachBack" ${state.coachI ? '' : 'disabled'}>Back</button>${st.check ? `<span class="muted small">${done ? '✓ Done' : 'Waiting for you…'}</span>` : ''}<button class="btn sm primary" id="coachNext">${last ? 'Close' : st.check && !done ? 'Skip step' : 'Next'}</button></div>`;
    const tgt = st.sel && $(st.sel); if (tgt) { tgt.classList.add('coach-hl'); setMore(!!tgt.closest('#tbMore')); }
    $('#coachHide').onclick = () => { state.coachI = null; renderCoach(); };
    $('#coachBack').onclick = () => { state.coachI = Math.max(0, state.coachI - 1); renderCoach(); };
    $('#coachNext').onclick = () => { state.coachI++; renderCoach(); };
  }
  function coachTick() {
    const steps = state.scn && state.scn.coach;
    if (!steps || state.coachI == null || state.coachI >= steps.length || state.coachWait) return;
    const st = steps[state.coachI];
    if (st.check && st.check(state.eng)) {
      state.coachWait = true;
      setTimeout(() => { state.coachWait = false; if (state.coachI != null && steps[state.coachI] === st) { state.coachI++; renderCoach(); } }, 1200);
    }
  }

  // Debrief: estimated blood loss (before arrival from the starting volume deficit + during the scenario), ATLS class, and the loss expected for this injury.
  function bloodLossHTML(e, s) {
    const o = e.out || {}, p = e.p;
    const bleeding = o.blood > 50 || /haemorrhag|hypovolaemic \(arrest\)/i.test(s.shock || '') || s.eblExpected;
    if (!bleeding) return e.hasCatheter() && o.urine > 0 ? `<p class="muted small">Urine output during the scenario: ${Math.round(o.urine)} mL.</p>` : '';
    const perKg = p.paed ? (p.weight < 10 ? 85 : 80) : (p.pregnant || p.obstetric) ? 100 : 70, bv = p.weight * perKg;
    const vol0 = (s.patient && s.patient.vol != null) ? s.patient.vol : 1;
    const before = s.bloodLossStart != null ? s.bloodLossStart : /haemorrhag|arrest/i.test(s.shock || '') ? Math.max(0, (1 - vol0) * bv) : 0;
    const during = o.blood || 0, total = before + during, pct = Math.round((100 * total) / bv);
    const cls = pct < 15 ? 'I' : pct < 30 ? 'II' : pct < 40 ? 'III' : 'IV';
    const r50 = (x) => Math.round(x / 50) * 50;
    const vis = s.bloodLoss || (s.setting === 'theatre' ? 'visible' : 'concealed');
    return `<h3>Blood loss</h3><ul class="ebl">
      <li>Estimated total: <b>${r50(total)} mL</b> (~${pct}% of a ${r50(bv)} mL blood volume — ATLS class ${cls})${before > 50 ? ` · about ${r50(before)} mL before arrival + ${r50(during)} mL during the scenario` : ''}.${vis === 'concealed' ? ' This bleeding was concealed and could not be measured during the case.' : ''}</li>
      ${s.eblExpected ? `<li>Typical for this condition: ${esc(s.eblExpected)}</li>` : ''}
      ${e.hasCatheter() ? `<li>Urine output during the scenario: ${Math.round(o.urine)} mL.</li>` : ''}
    </ul>`;
  }
  // ---------------- debrief ----------------
  function runRecord(outcome) {
    const e = state.eng, s = state.scn;
    const cs = e.allCritical().filter((c) => !c.skip || !c.skip(e)).map((c) => ({ t: c.text, d: !!c.check(e) }));
    return { sid: s.id, level: e.level, outcome, ms: Math.round(state.elapsed), hints: state.hints, harms: e.harms.length, blind: !!state.blind, crit: cs, at: new Date().toISOString() };
  }
  // A scenario left part-way through (Menu, browser back, another scenario, closing the tab) is still saved as "ended early"
  function saveIncomplete() {
    const e = state.eng, s = state.scn;
    if (!e || !s || s.tutorial || state.ended || e.outcome || state.elapsed < 5000 || !S.Progress) return false;
    e.outcome = 'ended'; state.ended = true; state.paused = true;
    S.Progress.record(runRecord('ended'));
    return true;
  }
  function finish(outcome) {
    const e = state.eng, s = state.scn; if (!e) return;
    state.coachI = null; renderCoach();
    state.paused = true; pauseIcon(true);
    const ms = state.elapsed;
    let newBest = false;
    if (outcome === 'win') { const best = store.get('best', {}); if (!best[s.id] || ms < best[s.id]) { best[s.id] = ms; store.set('best', best); newBest = true; } }
    const cs = e.allCritical().filter((c) => !c.skip || !c.skip(e)).map((c) => { const done = !!c.check(e); return { text: c.text, done, lost: done || !S.lostWhy ? '' : S.lostWhy(e, c) }; });
    const rec = runRecord(outcome);
    const saved = !s.tutorial && S.Progress ? S.Progress.record(rec) : null;
    const title = outcome === 'win' ? 'Patient stabilised' : outcome === 'arrest' ? 'Cardiac arrest — scenario failed' : outcome === 'complete' ? (e.critStatus().every((c) => c.done) ? 'Case complete — handed over to recovery' : s.ga ? 'Case complete — handed over (some steps missed)' : 'Patient stabilised — some required steps missed') : 'Scenario ended';
    const imgRes = state.results.filter((r) => r.kind === 'img' || r.kind === 'pocus');
    state.ended = true;
    const log = e.log.filter((x) => x.kind === 'act' || x.kind === 'good' || x.kind === 'bad' || x.type === 'inv' || x.type === 'hint');
    const tg = e.targetStatus(), need = e.needStable(), best = Math.min(need, Math.round(e.maxStable || 0));
    const tgtHTML = s.tutorial ? '' : `<h3>Physiological targets${e.L.showTargets ? '' : ' (hidden during the case)'}</h3><ul>${tg.map((t) => `<li class="${t.ok ? 'ok' : 'miss'}">${esc(t.k)} — ${t.ok ? 'met at the end' : 'not met at the end'}</li>`).join('')}</ul>
      <p class="muted small">Longest period with all critical actions done and every target held: ${best} s (${need} s needed to stabilise at this grade)${e.flags.declared ? ' · you declared the patient stable and handed over' : ''}${e.declareFails ? ` · ${e.declareFails} premature declaration${e.declareFails > 1 ? 's' : ''} (+30 s each)` : ''}.</p>`;
    const html = `<div class="debrief">
      <div class="banner ${outcome === 'win' ? 'win' : 'lose'}"><span>${title}${s.tutorial ? '' : ' · ' + e.L.name + ' grade'}</span><span>⏱ ${fmt(ms)}${newBest ? ' · new personal best' : ''}</span></div>
      <div class="stat-row"><div class="stat"><span class="muted small">Time</span><b>${fmt(ms)}</b></div><div class="stat"><span class="muted small">Critical actions</span><b>${cs.filter((c) => c.done).length}/${cs.length}</b></div><div class="stat"><span class="muted small">Harmful actions</span><b>${e.harms.length}</b></div><div class="stat"><span class="muted small">Hints used</span><b>${state.hints}</b></div><div class="stat"><span class="muted small">Final MAP / SpO₂</span><b>${Math.round(e.p.map)} / ${e.p.spo2}%</b></div></div>
      <div id="lbBox" class="lb-box"></div>
      ${saved ? '<p class="muted small" id="saveNote"></p>' : ''}
      ${outcome === 'win' && !s.tutorial && S.Cert ? `<div class="cert-box"><b>Certificate of completion</b><p class="small muted">Download a PDF certificate for this success (for your portfolio / CPD reflection). You can re-download it any time from My progress.</p>${S.Cert.formHTML('deb')}<button class="btn primary sm" data-cert-deb>Download certificate (PDF)</button></div>` : ''}
      <h3>Critical actions</h3><ul>${cs.map((c) => `<li class="${c.done ? 'ok' : 'miss'}">${esc(c.text)}${c.lost ? ` <span class="muted small">— missed: ${esc(c.lost)}</span>` : ''}</li>`).join('')}</ul>
      ${S.oxygenHTML ? S.oxygenHTML(s, e, outcome) : ''}
      ${tgtHTML}
      ${bloodLossHTML(e, s)}
      ${S.Capno ? S.Capno.debriefHTML(e) : ''}
      ${S.ABP ? S.ABP.debriefHTML(e) : ''}
      ${e.did('complication') ? `<h3>Second problem (consultant grade)</h3><p>${e.flags.compl === 'iv' ? 'The IV cannula tissued mid-resuscitation — infusions and boluses stopped reaching the patient. Watch pump alarms and the response to drugs; re-site access (IO if needed).' : e.flags.compl === 'tube' ? 'The tracheal tube displaced during a move — loss of capnography is a displaced tube until proven otherwise (DAS / AoA QRH 2-2 and 2-3).' : e.flags.compl === 'o2' ? 'The oxygen supply was disconnected — always re-check the delivery chain when saturations fall.' : esc(e.flags.complText || 'A scenario-specific complication occurred.')} ${e.flags.ivDown || e.flags.tubeDisplaced || e.flags.o2Off ? '<b>It was not resolved.</b>' : 'You resolved it.'}</p>` : ''}
      ${e.harms.length ? `<h3>Potential harm</h3><ul>${e.harms.map((h) => { const fx = (e.harmFx || []).find((x) => x.harm === h); return `<li class="harm">${esc(h)}${fx ? `<br><span class="muted small">Effect on the patient: ${esc(fx.fx)}</span>` : ''}</li>`; }).join('')}</ul>` : ''}
      ${imgRes.length ? `<h3>Investigation reports</h3><div class="db-res">${imgRes.map((r, i) => `<details data-dbres="${i}"><summary>${esc(r.name)} · ${r.at}</summary><div class="db-res-host"></div></details>`).join('')}</div>` : ''}
      <h3>Learning points</h3><ul>${(s.debrief.points || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${S.Guidelines.debriefHTML(s)}
      <details><summary>Timeline (${log.length} events)</summary><ol class="log">${log.map((x) => `<li class="${x.kind}"><span class="t">${Math.floor(x.t / 60)}:${String(Math.floor(x.t % 60)).padStart(2, '0')}</span><span>${esc(x.text)}</span></li>`).join('')}</ol><p class="muted small">Timeline shows simulator time.</p></details>
      ${S.Feedback && !s.tutorial ? `<details class="fb-box" id="fbBox"><summary>💬 Feedback on this scenario (optional)</summary>
        <p class="muted small">Tell me what to improve — realism, clinical accuracy, difficulty or anything that didn’t work. ${S.Progress && S.Progress.user ? 'Sent with your account name so I can follow up if needed.' : 'Sent anonymously.'} Please don’t include any patient information.</p>
        <div class="fb-stars" role="radiogroup" aria-label="Overall rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="fb-star" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}<span class="muted small">overall (optional)</span></div>
        <div class="fb-tags">${['Realism', 'Clinical accuracy', 'Too hard', 'Too easy', 'Bug / something broke', 'Other'].map((t) => `<label class="chip"><input type="checkbox" value="${t}"> ${t}</label>`).join('')}</div>
        <textarea id="fbText" maxlength="2000" rows="4" placeholder="Your feedback…"></textarea>
        <div class="row-end"><span class="muted small" id="fbMsg" role="status"></span><button class="btn primary" id="fbSend">Send feedback</button></div>
      </details>` : ''}
      <div class="row-end"><button class="btn" id="dbMenu">Menu</button><button class="btn" id="dbHint">Review physiology</button><button class="btn" id="dbNext">${state.fieldMode ? 'Next ' + FIELD[state.fieldMode] + ' scenario' : 'Random scenario'}</button><button class="btn primary" id="dbRetry">Retry</button></div></div>`;
    openModal((state.blind ? 'Debrief — it was: ' : 'Debrief: ') + s.title, html);
    const cdb = $('[data-cert-deb]'); if (cdb) cdb.onclick = () => S.Cert.download(rec, S.Cert.nameFrom(document, 'deb'));
    if (saved) saved.then((w) => { const n = $('#saveNote'); if (!n) return; const P = S.Progress; n.innerHTML = w === 'cloud' ? `✓ Saved to your progress (${esc(P.user.name || P.user.email)}). <a href="#" data-prog>View progress</a>` : `Saved on this device. ${P.enabled ? '<a href="#" data-acct>Sign in</a> to keep your progress across devices · ' : ''}<a href="#" data-prog>View progress</a>`; const a = n.querySelector('[data-acct]'); if (a) a.onclick = (ev) => { ev.preventDefault(); S.Account.open(); }; n.querySelector('[data-prog]').onclick = (ev) => { ev.preventDefault(); P.open(); }; });
    if (S.LB) S.LB.debrief($('#lbBox'), { scn: s, outcome, ms, hints: state.hints, harms: e.harms.length, blind: state.blind, level: e.level });
    $$('[data-dbres]').forEach((d) => d.addEventListener('toggle', () => { if (d.open && !d.dataset.mounted) { d.dataset.mounted = 1; const stop = resultView(d.querySelector('.db-res-host'), imgRes[+d.dataset.dbres], 'show'); const prev = state.stopAnim; state.stopAnim = () => { if (stop) stop(); if (prev) prev(); }; } }));
    $('#dbMenu').onclick = () => { closeModal(); location.hash = ''; };
    $('#dbRetry').onclick = () => { closeModal(); start(s.id); };
    $$('[data-capno-guide]').forEach((l) => (l.onclick = (ev) => { ev.preventDefault(); openModal('Capnography guide', S.Capno.guideHTML()); }));
    const fbB = $('#fbBox');
    if (fbB) {
      let rating = 0;
      $$('.fb-star', fbB).forEach((b) => (b.onclick = () => { rating = +b.dataset.star === rating ? 0 : +b.dataset.star; $$('.fb-star', fbB).forEach((x) => x.classList.toggle('on', +x.dataset.star <= rating)); }));
      $('#fbSend').onclick = async () => {
        const text = $('#fbText').value.trim(), tags = $$('.fb-tags input:checked', fbB).map((x) => x.value), m = $('#fbMsg');
        if (!text && !rating && !tags.length) { m.textContent = 'Add a rating, a topic or a comment first.'; return; }
        $('#fbSend').disabled = true; m.textContent = 'Sending…';
        try {
          await S.Feedback.send({ sid: s.id, level: e.level, outcome: outcome || '', ms: Math.round(ms), rating, tags, text: text.slice(0, 2000), v: (document.querySelector('script[src*="app.js"]') || {}).src ? (document.querySelector('script[src*="app.js"]').src.match(/v=([\w]+)/) || [])[1] || '' : '' });
          fbB.innerHTML = '<p class="ok-msg">✓ Thank you — your feedback has been sent.</p>';
        } catch (err) { console.warn(err); $('#fbSend').disabled = false; m.textContent = 'Couldn’t send just now — please try again.'; }
      };
    }
    $('#dbHint').onclick = () => { closeModal(); state.hints--; $('#hintBtn').click(); };
    $('#dbNext').onclick = () => { const pool = playable(S.SCENARIOS.filter((x) => (!state.fieldMode || x.field === state.fieldMode) && x.id !== s.id && !x.tutorial)); const f = state.fieldMode; closeModal(); if (!pool.length) { location.hash = ''; lockPrompt(null); return; } go(pick(pool).id, f); };
  }

  // ---------------- routing ----------------
  function route() {
    const h = location.hash.replace(/^#/, '');
    const isProc = h === 'procedures' || h.startsWith('proc/');
    if (S.Proc && !isProc) S.Proc.leave();
    if (isProc && S.Proc) {
      saveIncomplete(); closeModal(); state.paused = true; state.coachI = null; renderCoach();
      $('#sim').classList.remove('active'); $('#home').classList.remove('active');
      if (S.Proc.route(h)) return;
    }
    if (h.startsWith('play/') || h.startsWith('case/')) saveIncomplete();
    if (h.startsWith('play/')) start(h.slice(5));
    else if (h.startsWith('case/')) start(fromCode(h.slice(5)));
    else {
      saveIncomplete();
      closeModal();
      state.paused = true;
      state.coachI = null; renderCoach();
      $('#sim').classList.remove('active'); $('#home').classList.add('active');
      renderHome();
      if (h === 'library') document.getElementById('library').scrollIntoView();
    }
  }
  window.addEventListener('hashchange', route);
  route();
  if (S.LB) S.LB.init({ openModal, fmt, esc, store });
  const qrhOpen = (ids) => openModal('AoA Quick Reference Handbook', S.QRH.html(ids));
  const qh = $('#qrhHome'); if (qh) qh.onclick = () => qrhOpen([]);
  const rcukOpen = () => openModal('Resuscitation Council UK 2025 algorithms', S.RCUK.html(state.scn && state.scn.field));
  const rh = $('#rcukHome'); if (rh) rh.onclick = () => { openModal('Resuscitation Council UK 2025 algorithms', S.RCUK.html(null, { practise: true, blind: blindOn() })); $$('[data-practise]').forEach((b) => (b.onclick = () => { closeModal(); go(b.dataset.practise); })); };
  const rb = $('#rcukBtn'); if (rb) rb.onclick = () => { if (state.eng) state.eng.mark('rcuk'); rcukOpen(); };
  const qs = $('#qrhBtn'); if (qs) qs.onclick = () => { if (state.eng) state.eng.mark('qrh'); qrhOpen(state.scn && state.scn.qrh); };
  const lbb = $('#lbBtn'); if (lbb) { if (!(S.LB && S.LB.enabled())) lbb.hidden = true; lbb.onclick = () => S.LB && S.LB.show(); }
  S.app = state; // exposed for testing
  S.ui = { openModal, closeModal, toast: (t) => toast(t), go, renderHome };
  if (S.Progress) S.Progress.refreshUI();
})();

/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Monitor and ventilator sound (S.Audio).
   - Pulse tone: one beep per QRS, synchronised to the trace via the Web Audio clock; pitch falls as SpO₂ falls
     (variable-pitch tone, as on pulse oximeters).
   - Alarms: IEC 60601-1-8 style bursts — high priority (red) 10 pulses "3 + 2, 3 + 2"; medium (yellow) 3 pulses;
     low (cyan) 2 pulses. Each pulse has a fundamental plus harmonics so it is easy to localise, as the standard requires.
   - Two devices, each with its own pitch, alarm bar and "Alarm silence" button: patient monitor and ventilator /
     anaesthetic machine. Silence = 2-minute audio pause; the alarm stays on screen, re-sounds when the pause ends,
     and re-sounds at once if a new alarm starts. Every silence is recorded on the engine (e.alarmSilences) for the debrief.
   - Self-contained: loads after monitor.js, hooks S.Monitor.prototype.frame/beep, builds its own alarm bars and CSS.
     The existing 🔊/🔇 button (mon.sound) is the master switch for the pulse tone and the alarms. */
(function () {
  const S = (window.Sim = window.Sim || {});
  if (!S.Monitor) return;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const PAUSE_S = 120; // alarm audio pause (s of scenario time)

  // ---------- alarm patterns (IEC 60601-1-8 inspired) ----------
  // offsets of each pulse in a burst (s), pulse length (s), burst repeat interval (s)
  const PATTERN = {
    high: { at: [0, 0.22, 0.44, 0.9, 1.12, 1.9, 2.12, 2.34, 2.8, 3.02], len: 0.15, every: 5.5, gain: 0.16 },
    med: { at: [0, 0.3, 0.6], len: 0.2, every: 8, gain: 0.12 },
    low: { at: [0, 0.35], len: 0.2, every: 20, gain: 0.08 },
  };
  const RANK = { high: 3, med: 2, low: 1 };
  const DEV = {
    mon: { name: 'Patient monitor', pitch: { high: 880, med: 698, low: 523 } },
    vent: { name: 'Ventilator', pitch: { high: 988, med: 784, low: 587 } },
  };

  const A = (S.Audio = {
    ctx: null, out: null, wave: null, mon: null, eng: null, lastFrame: 0,
    dev: { mon: newDev(), vent: newDev() },
    get enabled() { return !!(this.mon && this.mon.sound); },
  });
  function newDev() { return { cond: {}, active: [], top: null, nextBurst: 0, pausedUntil: -1, pausedIds: null, bar: null }; }

  // ---------- audio context ----------
  function ctx() {
    try {
      if (!A.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        A.ctx = new AC();
        A.out = A.ctx.createGain(); A.out.gain.value = 0.9;
        const comp = A.ctx.createDynamicsCompressor(); A.out.connect(comp); comp.connect(A.ctx.destination);
        // alarm timbre: fundamental + 4 harmonics within ~15 dB
        const re = new Float32Array([0, 1, 0.55, 0.4, 0.3, 0.22]), im = new Float32Array(re.length);
        A.wave = A.ctx.createPeriodicWave(re, im);
      }
      if (A.ctx.state === 'suspended') A.ctx.resume();
      return A.ctx;
    } catch (e) { return null; }
  }
  // browsers only allow audio after a user gesture: unlock on the first click / key press
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { if (A.enabled) ctx(); }, { passive: true }));

  function tone(t0, freq, len, gain, kind) {
    const a = A.ctx, o = a.createOscillator(), g = a.createGain();
    if (kind === 'alarm') o.setPeriodicWave(A.wave); else o.type = 'sine';
    o.frequency.value = freq;
    const rise = kind === 'alarm' ? len * 0.15 : 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + rise);
    if (kind === 'alarm') g.gain.setValueAtTime(gain, t0 + len - rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(A.out); o.start(t0); o.stop(t0 + len + 0.02);
  }

  // ---------- pulse tone ----------
  function lowPerf(p) { return p.map < 40 || ['vf', 'asystole', 'pea'].includes(p.rhythm); }
  A.pulse = function (mon) {
    if (!mon.sound || !A.live()) return;
    const a = ctx(); if (!a || a.state !== 'running') return;
    const p = mon.eng.p, v = mon.gen.v, b = v[v.length - 1]; if (!b) return;
    // beats are generated ~0.3 s ahead of the sweep: schedule the tone for when the QRS reaches the screen
    const dly = clamp(b.q - mon.tm, 0, 0.6);
    // pitch falls ~0.6 semitone per 1% SpO₂ (≈830 Hz at 100%, ≈490 Hz at 85%, ≈290 Hz at 70%); fixed tone if no pleth
    const f = lowPerf(p) ? 520 : 830 * Math.pow(2, -(100 - clamp(p.spo2, 50, 100)) / 20);
    tone(a.currentTime + dly + 0.02, f, 0.09, b.type === 'pvc' ? 0.05 : 0.07, 'pulse');
  };

  // ---------- alarm conditions ----------
  // each returns [id, priority, text, onset delay (s)]
  function monitorAlarms(e) {
    const p = e.p, out = [];
    if (p.noMonitor || p.monitorOff) return out;
    const r = p.rhythm, lim = p.hrAlarm || [45, 140];
    if (r === 'asystole') out.push(['asys', 'high', 'ASYSTOLE', 0]);
    else if (r === 'vf') out.push(['vf', 'high', 'VFIB / VTACH', 0]);
    else if (r === 'vt') out.push(['vt', 'high', 'VTACH', 1]);
    else if (p.hr < Math.max(25, lim[0] * 0.75)) out.push(['xbrady', 'high', `EXTREME BRADY ${p.hr}`, 3]);
    else if (p.hr > lim[1] * 1.3) out.push(['xtachy', 'high', `EXTREME TACHY ${p.hr}`, 3]);
    else if (p.hr < lim[0]) out.push(['hrlo', 'med', `HR ${p.hr} < ${lim[0]}`, 5]);
    else if (p.hr > lim[1]) out.push(['hrhi', 'med', `HR ${p.hr} > ${lim[1]}`, 5]);
    if (lowPerf(p)) { if (!['vf', 'asystole'].includes(r)) out.push(['spnp', 'med', 'SpO₂ NON-PULSATILE', 5]); }
    else if (p.spo2 < 85) out.push(['desat', 'high', `DESAT ${p.spo2}`, 3]);
    else if (p.spo2 < 90) out.push(['splo', 'med', `SpO₂ ${p.spo2} < 90`, 6]);
    const mapLo = p.mapNormal ? Math.round(p.mapNormal * 0.75) : 60;
    if (!['vf', 'asystole'].includes(r)) {
      if (p.artLine) {
        if (p.map < Math.min(40, mapLo - 15)) out.push(['abpx', 'high', `ABP MEAN ${Math.round(p.map)}`, 3]);
        else if (p.map < mapLo) out.push(['abplo', 'med', `ABP MEAN ${Math.round(p.map)} < ${mapLo}`, 5]);
        else if (p.sbp > 180) out.push(['abphi', 'med', `ABP SYS ${Math.round(p.sbp)} > 180`, 5]);
      } else if (A.mon && A.mon.nibp && A.mon.nibp.m != null) {
        const nb = A.mon.nibp;
        if (nb.m < mapLo) out.push(['nibplo', 'med', `NBP MEAN ${nb.m} < ${mapLo}`, 0]);
        else if (nb.s > 180) out.push(['nibphi', 'med', `NBP SYS ${nb.s} > 180`, 0]);
      }
    }
    if (!p.arrested && !['vf', 'asystole'].includes(r)) {
      if (!p.ventilated && !(p.V > 0.05) && !p.assisted) out.push(['apnoea', 'high', 'APNOEA', 10]);
      else if (!p.ventilated && p.rr > 0 && p.rr < 6) out.push(['rrlo', 'med', `RESP ${p.rr} < 6`, 8]);
      else if (!p.ventilated && p.rr > (p.rrBase ? p.rrBase * 2 : 30)) out.push(['rrhi', 'med', `RESP ${p.rr} HIGH`, 8]);
    }
    if (p.temp > 38.5) out.push(['thi', 'low', `TEMP ${p.temp.toFixed(1)} HIGH`, 5]);
    else if (p.temp < 35) out.push(['tlo', 'low', `TEMP ${p.temp.toFixed(1)} LOW`, 5]);
    return out;
  }

  function hasVent(e) { return !!((e.p.ventilated && !e.p.handBag) || e.ga || e.mach); }
  function ventAlarms(e) {
    const p = e.p, out = [], f = e.flags || {};
    if (!hasVent(e)) return out;
    const g = e.ga || e.mach;
    if (g && !g.circuit && !p.ventilated) return out; // nothing on the circuit yet
    const mach = e.mach;
    if (mach && mach.cfg && mach.cfg.pipeline === 'o2' && !f.cylOpen && !f.portable) out.push(['o2supply', 'high', 'O₂ SUPPLY FAILURE', 0]);
    if (p.ventilated) {
      if (p.ventStopped) out.push(['vapnoea', 'high', 'APNOEA — NO VENTILATION', 5]);
      else if (p.tubeOK === false || f.tubeDisplaced) out.push(['leak', 'high', 'LOW Vte / DISCONNECT', 2]);
      else if (p.paw > 40) out.push(['pawx', 'high', `PRESSURE HIGH ${Math.round(p.paw)}`, 0]);
      else if (p.paw > 35) out.push(['pawhi', 'med', `Ppeak ${Math.round(p.paw)} > 35`, 2]);
      if (!p.ventStopped && p.tubeOK !== false && p.pplat > 30 && !(p.paw > 40)) out.push(['pplat', 'med', `Pplat ${p.pplat} > 30`, 3]);
      const mvLo = p.weight ? Math.max(0.3, p.weight * 0.05) : 3;
      if (!p.ventStopped && p.tubeOK !== false && p.mv != null && p.mv < mvLo) out.push(['mvlo', 'med', `MV ${p.mv.toFixed(1)} LOW`, 5]);
      if (!p.ventStopped && p.tubeOK !== false && !p.arrested && p.etco2 < 7.5) out.push(['co2lo', 'high', 'EtCO₂ LOW / NO CO₂', 5]);
    } else if (g && g.circuit && !p.arrested && !(p.V > 0.05)) out.push(['capap', 'high', 'APNOEA (CO₂)', 15]);
    if (g && g.circuit && p.fio2 < 0.21) out.push(['fio2x', 'high', `FiO₂ ${Math.round(p.fio2 * 100)}%`, 0]);
    else if (g && g.circuit && p.fio2 < 0.25) out.push(['fio2lo', 'med', `FiO₂ ${Math.round(p.fio2 * 100)}% LOW`, 3]);
    if (g && g.et != null && S.Theatre && g.agent && g.et / S.Theatre.macOf(g.agent, p.age) > 2) out.push(['machi', 'med', 'AGENT HIGH > 2 MAC', 5]);
    return out;
  }

  // apply onset delays and a short hold-off so alarms don't flicker
  function update(dev, list, t) {
    const seen = {};
    list.forEach(([id, pri, text, delay]) => {
      seen[id] = 1;
      const c = dev.cond[id] || (dev.cond[id] = { since: t });
      Object.assign(c, { pri, text, delay, last: t });
    });
    Object.keys(dev.cond).forEach((id) => { if (!seen[id] && t - dev.cond[id].last > 2) delete dev.cond[id]; });
    dev.active = Object.entries(dev.cond)
      .filter(([, c]) => t - c.since >= c.delay && t - c.last <= 2)
      .map(([id, c]) => ({ id, pri: c.pri, text: c.text }))
      .sort((a, b) => RANK[b.pri] - RANK[a.pri]);
    const ids = dev.active.map((a) => a.id);
    // audio pause ends when time is up, when everything clears, or when a new alarm starts
    if (dev.pausedUntil >= 0) {
      if (t >= dev.pausedUntil || !ids.length || ids.some((id) => !dev.pausedIds.includes(id))) {
        if (t >= dev.pausedUntil && ids.length && A.eng && A.eng.alarmSilences) {
          const last = A.eng.alarmSilences[A.eng.alarmSilences.length - 1]; if (last) last.stillActive = ids.slice();
        }
        dev.pausedUntil = -1; dev.pausedIds = null; dev.nextBurst = 0;
      }
    }
    const top = dev.active[0] ? dev.active[0].pri : null;
    if (top !== dev.top) { dev.top = top; dev.nextBurst = 0; } // priority changed: sound at once
  }

  function burst(key, pri, at) {
    const P = PATTERN[pri], f = DEV[key].pitch[pri];
    P.at.forEach((o) => tone(at + o, f, P.len, P.gain, 'alarm'));
  }

  A.live = function () {
    const e = A.eng;
    return !!(e && !e.outcome && performance.now() - A.lastFrame < 400 && !document.hidden);
  };

  function tick() {
    const e = A.eng; if (!e || !A.mon) return;
    if (!A.live()) { render(); return; }
    const t = e.t;
    update(A.dev.mon, monitorAlarms(e), t);
    update(A.dev.vent, ventAlarms(e), t);
    render();
    if (!A.enabled) return;
    const a = ctx(); if (!a || a.state !== 'running') return;
    ['mon', 'vent'].forEach((k) => {
      const d = A.dev[k];
      if (!d.top || d.pausedUntil >= 0) return;
      if (a.currentTime >= d.nextBurst - 0.05) {
        // stagger the two devices so their bursts don't land on top of each other
        const at = a.currentTime + 0.05 + (k === 'vent' && A.dev.mon.top ? 0.7 : 0);
        burst(k, d.top, at);
        d.nextBurst = at + PATTERN[d.top].every;
      }
    });
  }
  setInterval(tick, 100);

  // ---------- silence ----------
  A.silence = function (key) {
    const d = A.dev[key], e = A.eng; if (!e || !d.active.length) return;
    if (d.pausedUntil >= 0) { d.pausedUntil = -1; d.pausedIds = null; d.nextBurst = 0; render(); return; } // press again to un-pause
    d.pausedUntil = e.t + PAUSE_S; d.pausedIds = d.active.map((a) => a.id);
    (e.alarmSilences || (e.alarmSilences = [])).push({ t: Math.round(e.t), dev: key, alarms: d.active.map((a) => a.text) });
    render();
  };

  // ---------- alarm bars (DOM) ----------
  const css = `
  .cc-alarm { display:flex; align-items:center; gap:8px; min-height:30px; padding:3px 6px 3px 10px; margin-top:4px; border-radius:8px;
    background:#0b0f14; color:#9aa4b2; font:600 .8rem system-ui,sans-serif; border:1px solid #1d242d; }
  .cc-alarm .cc-dev { font-size:.75rem; letter-spacing:.04em; text-transform:uppercase; opacity:.75; white-space:nowrap; }
  .cc-alarm .cc-msg { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; letter-spacing:.02em; }
  .cc-alarm.high { background:#5a0b0b; color:#fff; border-color:#ff3b3b; }
  .cc-alarm.high.on { background:#c41616; }
  .cc-alarm.med { background:#4a3c00; color:#fff3b0; border-color:#e6c200; }
  .cc-alarm.low { background:#06323a; color:#bff6ff; border-color:#3ee6ff; }
  .cc-alarm button { font:600 .8rem system-ui,sans-serif; padding:4px 10px; border-radius:6px; border:1px solid #ffffff55;
    background:#00000055; color:inherit; cursor:pointer; white-space:nowrap; }
  .cc-alarm button:disabled { opacity:.35; cursor:default; }
  .cc-alarm.paused .cc-msg::after { content:'  (audio paused)'; font-weight:400; opacity:.8; }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function makeBar(key, after) {
    const el = document.createElement('div');
    el.className = 'cc-alarm'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = `<span class="cc-dev">${DEV[key].name}</span><span class="cc-msg">No alarms</span><button type="button" title="Pause alarm sound for 2 minutes">Silence alarm</button>`;
    el.querySelector('button').onclick = () => { ctx(); A.silence(key); };
    after.insertAdjacentElement('afterend', el);
    return el;
  }
  function buildBars() {
    ['mon', 'vent'].forEach((k) => { const d = A.dev[k]; if (d.bar) d.bar.remove(); d.bar = null; });
    const monWrap = A.mon.c.closest('.monitor-wrap'); if (!monWrap) return;
    A.dev.mon.bar = makeBar('mon', monWrap);
    const gasWrap = document.getElementById('gasWrap');
    A.dev.vent.bar = makeBar('vent', gasWrap && !gasWrap.hidden ? gasWrap : A.dev.mon.bar);
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
  function render() {
    const e = A.eng; if (!e) return;
    const on = Math.floor(performance.now() / 500) % 2 === 0;
    ['mon', 'vent'].forEach((k) => {
      const d = A.dev[k], bar = d.bar; if (!bar) return;
      if (k === 'vent') bar.hidden = !hasVent(e);
      const top = d.active[0], btn = bar.querySelector('button'), msg = bar.querySelector('.cc-msg');
      const paused = d.pausedUntil >= 0;
      bar.className = 'cc-alarm' + (top ? ' ' + top.pri : '') + (top && on ? ' on' : '') + (paused ? ' paused' : '');
      const txt = top ? top.text + (d.active.length > 1 ? `   +${d.active.length - 1}: ${d.active.slice(1).map((a) => a.text).join(' · ')}` : '') : 'No alarms';
      if (msg.textContent !== txt) msg.textContent = txt;
      btn.disabled = !top;
      const bt = paused ? `Silenced ${fmt(d.pausedUntil - e.t)}` : 'Silence alarm';
      if (btn.textContent !== bt) btn.textContent = bt;
      btn.title = paused ? 'Audio paused — press to restore the alarm sound now' : 'Pause alarm sound for 2 minutes (the alarm stays on screen)';
    });
  }

  // ---------- hooks into the monitor ----------
  function attach(mon) {
    if (mon.kind === 'gas') return;
    if (A.mon !== mon) {
      document.querySelectorAll('.cc-alarm').forEach((b) => b.remove()); // bars from the previous case: nothing updates them any more
      A.mon = mon; A.eng = mon.eng; A.dev = { mon: newDev(), vent: newDev() };
      mon.eng.alarmSilences = mon.eng.alarmSilences || [];
      // sound on by default the first time (the 🔊/🔇 button still remembers the user's choice)
      try {
        if (localStorage.getItem('resussim.sound') == null) {
          mon.sound = true; localStorage.setItem('resussim.sound', 'true');
          if (S.soundIcon) S.soundIcon(true);
        }
      } catch (err) { /* storage unavailable */ }
      const b = document.getElementById('soundBtn'); if (b) b.title = 'Sound: pulse tone and alarms';
      buildBars();
    }
    A.lastFrame = performance.now();
  }
  const P = S.Monitor.prototype, frame0 = P.frame;
  P.frame = function (dt) { attach(this); return frame0.call(this, dt); };
  P.beep = function () { if (this.kind !== 'gas') A.pulse(this); };
})();

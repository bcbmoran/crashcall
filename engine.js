/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Physiology engine.
 * A deliberately simple, transparent lumped model built for teaching:
 *   MAP = CO × SVR / 80 + small CVP term,   CO = HR × SV
 *   SV  = SVmax × Starling(preload × (1 − obstruction)) × contractility^0.75 × filling-time × afterload terms
 *   SaO2 = (1 − shunt) × end-capillary saturation + shunt × mixed venous saturation
 * A baroreflex "sympathetic tone" state provides compensation (HR, SVR, venous tone, contractility)
 * which is blunted by anaesthesia, sympathectomy, β-blockade, etc.
 */
(function () {
  const S = (window.Sim = window.Sim || {});
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  S.clamp = clamp;

  // Severinghaus O2 dissociation (PO2 in mmHg)
  function sev(po2) {
    if (po2 <= 0.5) return 0;
    return 1 / (23400 / (po2 * po2 * po2 + 150 * po2) + 1);
  }
  function invSev(s) {
    let lo = 0, hi = 700;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (sev(m) < s) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  S.sev = sev; S.invSev = invSev;
  // Steep Frank–Starling relation, normalised so Starling(1) = 1
  const starling = (p) => { p = Math.max(0, p); const k = 0.5; return ((1 + k) * p * p * p) / (p * p * p + k); };
  S.starling = starling;

  const FIXED_RHYTHMS = ['svt', 'chb', 'paced', 'vt'];
  const ARREST_RHYTHMS = ['vf', 'asystole', 'pea'];

  const DEFAULTS = {
    weight: 75, age: 50, sex: 'M',
    vol: 1, leak: 0, bleed: 0, vasoplegia: 1, venodil: 0, contract: 1, obstruct: 0,
    hrBase: 72, rhythm: 'sinus', fixedRate: 0, paceRate: 70, baro: 1, atropineResp: 1, catecholResp: 1,
    shunt: 0.03, peepRecruit: 0.5, deadspace: 0.12, bronchospasm: 0, airwayPatent: true, effort: 1, rrBase: 14,
    ventilated: false, assisted: false, sga: false, fio2: 0.21, o2dev: 'o2_off', o2flow: 0, o2valve: 28, o2dial: 1, opa: null, npa: null, peep: 5, ventRR: 14, autoPEEP: 0,
    vco2: 1, vo2: 1, temp: 37, tempRate: 0, hb: 140, k: 4.2, na: 139, glucose: 6, lactate: 1.0, lacGen: 0,
    extraAcid: 0, bicarb: 0, coag: 0, pulmOedema: 0, oedemaProne: 0.5, pregnant: false,
    artLine: false, cvc: false, gcs: 15, conscious: 'Alert',
    // paediatric scaling & misc (defaults = adult)
    paed: false, svScale: 1, svrScale: 1, ppScale: 1, mapNormal: 82, coRef: 5.6, hrGain: 65, mapArrest: 38, hrAlarm: [45, 140], stress: 0, arrested: false, monitorOff: false,
    ecg: { st: 0, tPeak: 1, qrsW: 1, p: 1 },
    look: {},
    // state
    sym: 0, map: 80, PAO2: 100, paco2: 40, sa: 0.98, ph: 7.4, hco3: 24,
  };

  // Grade-based difficulty. prog = speed of disease progression; tol = seconds of critical hypotension/hypoxia tolerated
  // before arrest; stable = seconds targets must be held; nudge = junior prompts; complication = consultant second problem.
  S.LEVELS = {
    junior: { id: 'junior', name: 'Junior trainee', who: 'FY / CT / ACCS / ST1–2', prog: 0.7, tol: 1.5, stable: 15, nudge: 40, complication: false, showTargets: true,
      blurb: 'Slower deterioration, more time before arrest, the nurse prompts you if you stall, targets visible.' },
    senior: { id: 'senior', name: 'Senior trainee', who: 'ST3+ / registrar', prog: 1, tol: 1, stable: 20, nudge: 0, complication: false, showTargets: true,
      blurb: 'Standard physiology and timings, no prompts.' },
    consultant: { id: 'consultant', name: 'Consultant', who: 'Consultant / post-CCT', prog: 1.35, tol: 0.7, stable: 30, nudge: 0, complication: true, showTargets: false,
      blurb: 'Faster deterioration, less margin, targets hidden — stabilise to the standard you would expect, then declare the patient stable and hand over (a premature declaration is penalised). A second problem will arise mid-case.' },
  };

  // ---- Physiological consequences of harmful actions ----
  // Every harm costs 30 s on the score, but where an action would really hurt the patient it also changes the
  // physiology here, so repeated or uncorrected errors can tip the patient into arrest. Each rule fires once per
  // distinct harm (harms are de-duplicated). Rules that a scenario already models itself are left out.
  const vtBurst = (e, secs, rate) => { const p = e.p; if (p.arrested || p.rhythm === 'vf') return; const prev = p.rhythm, pr = p.fixedRate; p.rhythm = 'vt'; p.fixedRate = rate || (p.paed ? 230 : 190); e.after(secs, (en) => { if (en.p.rhythm === 'vt' && !en.p.arrested) { en.p.rhythm = prev === 'vt' ? 'sinus' : prev; en.p.fixedRate = pr; } }); };
  S.HARM_FX = [
    [/crystalloid.*(haemorrhag|bleed|trauma|obstetric)|crystalloid in variceal|More than 10 mL\/kg crystalloid/i, (e) => { e.p.coag = Math.min(1.5, e.p.coag + 0.25); e.p.bleed *= 1.15; return 'dilutional coagulopathy — bleeding faster'; }],
    [/fluid.*(cardiogenic|pulmonary oedema|ARDS|leaky|neurogenic|fluid overload)|60 mL\/kg fluid/i, (e) => { e.p.pulmOedema = Math.min(1, e.p.pulmOedema + 0.18); return 'pulmonary oedema worsening — oxygenation falling'; }],
    [/Vasopressor used as a substitute/i, (e) => { e.p.lacHarm = (e.p.lacHarm || 0) + 0.0006; e.p.bleed *= 1.1; return 'peripheral vasoconstriction while still bleeding — lactate rising'; }],
    [/(CT|Transfer).*(hypotens|unstable|shocked|instability)/i, (e) => { e.after(15, (en) => { if (en.outcome) return; en.p.contract *= 0.92; en.p.lactate += 1; en.p.vol = Math.max(0.3, en.p.vol - 0.04); en.say('In the scanner, away from resuscitation, the patient deteriorates.', 'bad'); }); return 'the patient deteriorates during the transfer'; }],
    [/Waiting for a CXR before decompressing/i, (e) => { e.p.obstruct = Math.min(0.9, e.p.obstruct + 0.12); return 'tension worsening while waiting'; }],
    [/positive-pressure ventilation in acute RV failure/i, (e) => { e.p.obstruct = Math.min(0.9, e.p.obstruct + 0.2); e.anaesSuppress = Math.max(e.anaesSuppress, 0.65); return 'loss of sympathetic drive and raised intrathoracic pressure — the RV is failing'; }],
    [/Large IV adrenaline bolus in a child|Arrest-dose adrenaline in a child|IM adrenaline dose too high|Large adrenaline doses impair/i, (e) => { vtBurst(e, 20); e.p.contract *= 0.95; return 'ventricular tachycardia and myocardial strain'; }],
    [/Nitrate|Vasodilator in tamponade/i, (e) => { e.p.venodil = Math.min(0.6, e.p.venodil + 0.15); return 'venodilatation — preload and blood pressure falling'; }],
    [/Diuretic in preload-dependent/i, (e) => { e.p.vol = Math.max(0.4, e.p.vol - 0.1); return 'diuresis — the preload-dependent RV is filling less'; }],
    [/Over-transfusion/i, (e) => { e.p.bleed *= 1.3; return 'portal pressure up — re-bleeding'; }],
    [/DC cardioversion (of|for) sinus rhythm|Defibrillation of a non-shockable/i, (e) => { e.p.contract *= 0.94; return 'myocardial stunning from an unnecessary shock'; }],
    [/Propofol (RSI )?in (a hypovolaemic|severe asthma)/i, (e) => { e.anaesSuppress = Math.max(e.anaesSuppress, 0.75); e.p.vol = Math.max(0.4, e.p.vol - 0.05); return 'profound hypotension after propofol with gas trapping'; }],
    [/Repeated intubation attempts/i, (e) => { e.p.shunt = Math.min(0.5, e.p.shunt + 0.1); return 'airway trauma and oedema — oxygenation worsening'; }],
    [/Vasopressin is not recommended in LAST/i, (e) => { e.p.contract *= 0.9; return 'myocardial depression worsens'; }],
    [/Deepening anaesthesia in a hypotensive/i, (e) => { e.anaesSuppress = Math.min(0.9, e.anaesSuppress + 0.3); return 'deeper anaesthesia — blood pressure falls further'; }],
    [/Oxygen re-applied while the fire/i, (e) => { e.p.shunt = Math.min(0.6, e.p.shunt + 0.15); e.p.bronchospasm = Math.min(1, (e.p.bronchospasm || 0) + 0.3); return 'airway burn — bronchospasm and hypoxaemia'; }],
    [/Patient moved without portable oxygen/i, (e) => { const p = e.p, f0 = p.fio2; p.fio2 = 0.21; p.lastFio2 = 0.21; e.after(20, (en) => { en.p.fio2 = Math.max(en.p.fio2, f0); en.p.lastFio2 = en.p.fio2; }); return 'no oxygen during the move — desaturating'; }],
    [/Magnesium above 40 mg\/kg/i, (e) => { e.p.vasoplegia *= 0.85; e.p.effort = Math.max(0.2, e.p.effort * 0.7); e.p.hrBase -= 10; return 'magnesium toxicity — hypotension, bradycardia and weak respiratory effort'; }],
    [/More than two doses of benzodiazepine/i, (e) => { e.p.effort = Math.max(0.15, e.p.effort * 0.6); return 'respiratory depression'; }],
    [/Insulin (bolus|above 0\.1)/i, (e) => { e.p.k = Math.max(2.2, e.p.k - 0.7); e.p.glucose = Math.max(2, e.p.glucose * 0.8); return 'potassium and glucose falling quickly'; }],
    [/^Bicarbonate in DKA/i, (e) => { e.p.k = Math.max(2.2, e.p.k - 0.5); return 'potassium falling (intracellular shift)'; }],
    [/DC cardioversion in digoxin toxicity/i, (e) => { e.after(3, (en) => { if (!en.outcome) { en.p.rhythm = 'vf'; en.say('The shock has precipitated ventricular fibrillation!', 'bad'); } }); return 'refractory VF after cardioversion'; }],
    [/Amiodarone prolongs QT/i, (e) => { e.p.ecg.qtc = (e.p.ecg.qtc || 480) + 40; vtBurst(e, 15, 230); return 'QT lengthens — another run of torsades'; }],
    [/Catecholamine in electrical storm/i, (e) => { vtBurst(e, 25, 210); return 'VT recurs'; }],
    [/Antiplatelets in suspected aortic dissection|Thrombolysis in aortic dissection/i, (e) => { e.p.bleed += 0.0005; e.p.obstruct = Math.min(0.8, e.p.obstruct + 0.1); return 'the dissection bleeds into the pericardium'; }],
    [/MAP reduced by more than/i, (e) => { e.p.gcs = Math.min(e.p.gcs, 11); return 'cerebral hypoperfusion — conscious level falls'; }],
    [/Potassium added with K/i, (e) => { e.p.k += 0.8; return 'potassium rising'; }],
    [/Antibiotics not given within 1 hour/i, (e) => { e.p.vasoplegia *= 0.9; e.p.lacGen = (e.p.lacGen || 0) + 0.0004; return 'sepsis progressing'; }],
    [/Thrombolysis (before CT|with BP above)/i, (e) => { e.after(25, (en) => { if (en.outcome) return; en.p.gcs = Math.min(en.p.gcs, 8); en.say('Sudden headache, vomiting and falling GCS — haemorrhagic transformation.', 'bad'); }); return 'intracranial haemorrhage risk'; }],
    [/Incision\/suction of the bite/i, (e) => { e.p.bleed += 0.0003; return 'bleeding from the wound (venom coagulopathy)'; }],
    [/Abdominal thrusts in an infant/i, (e) => { e.p.bleed += 0.0003; return 'liver injury — internal bleeding'; }],
    [/Electrical cardioversion of stable AF of > 48 h/i, (e) => { e.after(20, (en) => { if (en.outcome) return; en.p.gcs = Math.min(en.p.gcs, 12); en.say('New right-sided weakness and slurred speech — embolic stroke.', 'bad'); }); return 'embolic stroke'; }],
    [/without sedation/i, (e) => { e.p.stress = Math.min(0.6, (e.p.stress || 0) + 0.3); e.after(30, (en) => { en.p.stress = Math.max(0, en.p.stress - 0.3); }); return 'pain and distress — catecholamine surge'; }],
    [/Chest compressions on a patient with a pulse/i, (e) => { e.p.contract *= 0.97; return 'rib fractures and myocardial contusion'; }],
  ];

  class Engine {
    constructor(scn, opts) {
      this.scn = scn;
      this.L = S.LEVELS[(opts && opts.level) || 'senior'] || S.LEVELS.senior;
      this.level = this.L.id;
      this.mode = (opts && opts.mode) || 'routine'; // routine-anaesthesia cases: 'routine' | 'comp'
      this.t = 0;
      this.log = [];
      this.done = {};
      this.pools = {};
      this.timers = [];
      this.fluidQ = [];
      this.harms = [];
      this.temps = [];
      this.fluidIn = { crystalloid: 0, colloid: 0, glucose: 0, hypertonic: 0, rbc: 0, ffp: 0, plt: 0, cryo: 0 };
      this.fluidSeq = 0;
      this.flags = {};
      this.outcome = null;
      this.stableTime = 0;
      this.lowMapTime = 0;
      this.lowSatTime = 0;
      this.anaesSuppress = 0; // 0..1 induction-related loss of sympathetic tone
      this.listeners = [];
      const pat = JSON.parse(JSON.stringify(scn.patient || {}));
      this.p = Object.assign({}, JSON.parse(JSON.stringify(DEFAULTS)), pat);
      this.p.ecg = Object.assign({}, DEFAULTS.ecg, pat.ecg || {});
      this.p.hbMass = this.p.hb * this.p.vol;
      this.p.lastFio2 = this.p.fio2;
      this.out = { blood: 0, urine: 0, bleedNow: 0, uoNow: null };
      this.initLines();
      if (scn.init) scn.init(this);
      if (S.Theatre && S.Theatre.applies(scn)) S.Theatre.setup(this);
      this.settle();
      if (scn.start) scn.start(this);
      if (this.L.complication && !scn.tutorial && !scn.ga && !this.noAutoComplication) this.after(70 + Math.random() * 50, (en) => en.complicate(), 'complication');
    }

    // ---- consultant level: a second, unannounced problem arises mid-case ----
    complicate() {
      if (this.outcome) return;
      const p = this.p, scn = this.scn;
      if (scn.complication && scn.complication(this) !== false) { this.mark('complication'); return; }
      const opts = [];
      if (Object.values(this.pools).some((pl) => pl.rate > 0) || this.fluidQ.length) opts.push('iv');
      if (p.ventilated && !p.arrested) opts.push('tube');
      if (!p.ventilated && !p.assisted && p.fio2 > 0.3 && !p.arrested && !this.flags.paralysed && p.gcs > 8) opts.push('o2');
      if (!opts.length) opts.push('iv');
      const k = opts[Math.floor(Math.random() * opts.length)];
      this.flags.compl = k; this.mark('complication');
      if (k === 'iv') {
        const lost = this.lines.shift();
        const nm = lost ? (lost.g === 'IO' ? 'IO needle' : `${lost.g}G (${S.CANNULA[lost.g].col}) cannula`) + ' in the ' + lost.site : 'cannula';
        if (this.lines.length) this.say(`Pump alarm: OCCLUSION — the ${nm} has tissued and has been removed. Fluids and infusions have been moved to the remaining ${this.lineText()} — consider siting another cannula.`, 'warn');
        else { this.flags.ivDown = true; this.say(`Pump alarm: OCCLUSION — the arm around the ${nm} is swollen. It has tissued and there is no other access: nothing is reaching the patient.`, 'bad'); }
      }
      if (k === 'tube') { this.flags.tubeDisplaced = true; p.tubeOK = false; this.flags.oesoT = this.t; this.say('Patient moved for a line/pad change — capnography trace lost and the ventilator is alarming.', 'bad'); }
      if (k === 'o2') { this.flags.o2Off = p.fio2; p.fio2 = 0.21; p.lastFio2 = 0.21; this.say('Patient pulled their oxygen mask off in agitation; the tubing has disconnected from the wall.', 'bad'); }
    }

    // -------- vascular access (peripheral cannulas, colour-coded by gauge; IO) --------
    initLines() {
      const p = this.p, scn = this.scn;
      const def = p.paed ? [p.weight < 10 ? 24 : 22] : [20];
      this.lines = (Array.isArray(p.lines) ? p.lines : def).map((g) => ({ g, site: '' }));
      this.lines.forEach((l, i) => (l.site = this.siteFor(l.g, i)));
      const noAccess = (scn.kit && scn.kit.fluids === false) || scn.tutorial || scn.ga || /^neo-/.test(scn.id || '');
      const shocked = p.bleed > 0 || /hypovol|septic|anaphyl|haemorrh/i.test(scn.shock || '');
      const has = (scn.critical || []).some((c) => /cannula|large-bore|vascular access|IV access|\bIO\b/i.test(c.text));
      this.autoCrit = [];
      if (!noAccess && shocked && !has) {
        if (p.paed) this.autoCrit.push({ id: 'access2', text: 'Two points of vascular access (IV or IO)', check: (e) => e.lines.length >= 2 });
        else this.autoCrit.push({ id: 'access2', text: 'Two large-bore cannulas (≥ 18G, or IO)', check: (e) => e.lines.filter((l) => l.g === 'IO' || l.g <= 18).length >= 2 });
      }
    }
    // Urine output (mL/kg/h) from renal perfusion: MAP and circulating volume; scenarios can override with scn.urine(e).
    uoRate() {
      const p = this.p;
      if (this.scn.urine) { const v = this.scn.urine(this); if (v != null) return Math.max(0, v); }
      if (p.arrested) return 0;
      const base = p.paed ? (p.weight < 10 ? 2 : 1.5) : 1;
      const perf = clamp((p.map - 50) / 25, 0, 1.4) * clamp((p.vol - 0.65) / 0.3, 0.15, 1.15);
      const diur = this.E('furosemide') > 0 ? 1 + Math.min(3, this.E('furosemide') * 7.5) : 1;
      return base * perf * diur;
    }
    hasCatheter() { return this.did('urinary_catheter') || !!this.p.catheter || this.scn.setting === 'icu'; }
    // Long-bone fracture (scn.longBone = { site, side, traction: bool, why, bleedCut, nv }): neurovascular checks and splinting.
    limbAction(id) {
      const lb = this.scn.longBone, f = this.flags, p = this.p;
      if (!lb) { this.say(id === 'nv_check' ? 'Distal pulses, sensation and capillary refill are normal in all four limbs.' : 'No long-bone fracture needs splinting.'); return; }
      if (id === 'nv_check') {
        (f.nvChecks = f.nvChecks || []).push(this.t); if (!f.splinted) f.nvPre = this.t; else f.nvPost = this.t; // nvPre: checked with no splint on
        this.say(`Neurovascular check, ${lb.side || 'injured'} leg${f.splinted ? ' (after splinting)' : ''}: ${lb.nv || 'foot warm, dorsalis pedis and posterior tibial pulses palpable, sensation and movement intact, CRT < 2 s.'}`, 'good');
        return;
      }
      if (id === 'splint_remove') {
        if (!f.splinted) return;
        p.bleed = f.preBleed == null ? p.bleed : Math.max(p.bleed, f.preBleed); f.pain = Math.min(1, (f.pain || 0) + 0.3); f.splinted = null; f.splintAt = null; f.nvPost = null;
        this.say(`Splint removed from the ${lb.site}: it is painful again and the thigh is swelling. Check and record pulses, sensation and movement, then re-apply it promptly.`, 'warn'); return;
      }
      if (f.splinted) { this.say(`The ${lb.site} is already splinted (${f.splinted === 'traction' ? 'traction splint' : 'rigid / vacuum splint'}). To change it, remove this splint first.`); return; }
      if (id === 'splint_traction' && !lb.traction) { this.say(lb.why || 'A traction splint is not appropriate for this injury — use a rigid / vacuum splint.', 'warn'); return; }
      const cut = (lb.bleedCut || 0.5) * (id === 'splint_rigid' && lb.traction ? 0.55 : 1);
      f.splinted = id === 'splint_traction' ? 'traction' : 'rigid'; f.splintAt = this.t; f.preBleed = p.bleed; f.nvPost = null;
      p.bleed *= 1 - cut; f.pain = Math.max(0, (f.pain == null ? 1 : f.pain) - 0.45);
      this.say(id === 'splint_traction' ? `Traction splint applied to the ${lb.site}: limb out to length, thigh compartment less tense — pain eases and bleeding into the thigh slows.` : `${lb.site.charAt(0).toUpperCase() + lb.site.slice(1)} splinted (vacuum / rigid splint${lb.traction ? '' : ', legs strapped together'}) — pain eases${lb.traction ? '; a traction splint would restore length better for a mid-shaft femur' : ''}.`, 'good');
      if (f.nvPre == null) this.say('Nurse: “We didn’t record the foot pulses and sensation before that went on. Shall we take the splint off, check, and re-apply it?”', 'warn');
    }
    allCritical() {
      const lb = this.scn.longBone && !(this.scn.critical || []).some((c) => /splint/i.test(c.text)) ? [
        { id: 'splint', text: 'Splint the long-bone fracture', check: (e) => !!e.flags.splinted },
        { id: 'nv', text: 'Neurovascular check before and after splinting', check: (e) => !!e.flags.splinted && e.flags.nvPre != null && e.flags.nvPost != null },
      ] : [];
      return (this.scn.critical || []).concat(this.autoCrit || [], lb);
    }
    siteFor(g, i) {
      if (g === 'IO') return this.p.paed ? 'proximal tibia' : 'proximal humerus';
      return ['left forearm', 'right forearm', 'left antecubital fossa', 'right antecubital fossa'][i] || 'hand';
    }
    nextSite(g) { const used = this.lines.map((l) => l.site); for (let i = 0; i < 5; i++) { const s = this.siteFor(g, i); if (!used.includes(s)) return s; } return 'hand'; }
    lineText() { return this.lines.length ? this.lines.map((l) => (l.g === 'IO' ? 'IO (' + l.site + ')' : `${l.g}G ${S.CANNULA[l.g].col} (${l.site})`)).join(' + ') : 'no working access'; }
    ivCount() { return this.lines.filter((l) => l.g !== 'IO').length; }
    siteLine(g) {
      if (this.outcome) return;
      if (g !== 'IO') g = +g;
      if (!S.CANNULA[g]) return;
      if (g === 'IO' ? this.lines.some((l) => l.g === 'IO') : this.ivCount() >= 3) { this.say(g === 'IO' ? 'An IO needle is already in place.' : 'Three cannulas are already in place — that is enough peripheral access.'); return; }
      const site = this.nextSite(g);
      this.lines.push({ g, site });
      this.mark('iv_line'); this.mark('iv_' + g);
      const c = S.CANNULA[g];
      this.emit({ type: 'action', id: 'iv_' + g, text: g === 'IO' ? `Intraosseous needle sited — ${site}` : `${g}G (${c.col}) cannula sited — ${site}`, kind: 'act' });
      if (this.flags.ivDown) { this.flags.ivDown = false; this.say('Fluids and infusions re-connected to the new line and running.', 'good'); }
      else if (g !== 'IO' && g >= 22 && !this.p.paed) this.say(`A ${g}G cannula is fine for drugs but too small for rapid fluid or blood.`);
      this.react({ type: 'action', id: 'iv_line', g });
    }
    // Relative fluid/blood flow from the cannulas in place: one 20G ≈ 0.55, two 18G ≈ 1.0, two 16G ≈ 1.5 (capped at 1.6).
    flowFactor() {
      if (!this.lines || !this.lines.length) return 0;
      if (this.scn.ga) return 1; // theatre cases model their own cannula in ga.js
      const cap = this.lines.reduce((a, l) => a + S.CANNULA[l.g].flow, 0);
      const ws = this.p.paed ? Math.max(0.1, Math.min(1, this.p.weight / 70)) : 1;
      return clamp(0.35 + 0.65 * cap / (200 * ws), 0.35, 1.6);
    }

    // -------- helpers for scenarios --------
    did(id) { return !!this.done[id]; }
    count(id) { return (this.done[id] || []).length; }
    firstTime(id) { return this.done[id] ? this.done[id][0] : null; }
    E(id) { return this.pools[id] ? this.pools[id].E : 0; }
    total(id) { return this.pools[id] ? this.pools[id].total : 0; }
    rate(id) { return this.pools[id] ? this.pools[id].rate : 0; }
    after(sec, fn, key) {
      if (key && this.timers.some((t) => t.key === key)) return;
      this.timers.push({ at: this.t + sec, fn, key });
    }
    say(text, kind = 'info') { this.emit({ type: 'msg', text, kind }); }
    // the bleep goes out first; a few seconds later the surgeons arrive and announce their plan
    surgeons(plan, kind) { this.say('Fast bleep sent: the surgeons are on their way.', 'info'); this.after(5, (e) => { if (!e.outcome) e.say(plan, kind || 'info'); }); }
    harm(text) {
      if (this.harms.includes(text)) return;
      this.harms.push(text); this.say('⚠ ' + text, 'bad');
      if (this.outcome) return;
      const rule = (S.HARM_FX || []).find(([re]) => re.test(text));
      if (rule) { const what = rule[1](this); if (what) { (this.harmFx = this.harmFx || []).push({ harm: text, fx: what }); this.say('↳ ' + what.charAt(0).toUpperCase() + what.slice(1) + '.', 'bad'); } }
    }
    temp(key, amount, sec) { this.temps = this.temps.filter((x) => x.key !== key); this.temps.push({ key, amount, until: this.t + sec }); }
    tempVal(key) { return this.temps.filter((x) => x.key === key && x.until > this.t).reduce((a, b) => a + b.amount, 0); }
    on(fn) { this.listeners.push(fn); }
    emit(ev) { ev.t = this.t; this.log.push(ev); this.listeners.forEach((f) => f(ev)); }
    mark(id) { (this.done[id] = this.done[id] || []).push(this.t); }
    pool(id) { return (this.pools[id] = this.pools[id] || { E: 0, depot: 0, rate: 0, total: 0, def: S.drugById[id] }); }

    // -------- interventions --------
    giveBolus(id, dose) {
      const d = S.drugById[id]; if (!d || !d.bolus || this.outcome) return;
      const pl = this.pool(id);
      const sc = this.p.paed && !/\/kg/.test(d.bolus.unit) ? 70 / this.p.weight : 1;
      const nonIV = /_im$|_neb$|_buccal$|^chlorpromazine$|^dexamethasone$|^prednisolone$/.test(id);
      if ((this.flags.ivDown || !this.lines.length) && !nonIV) { this.mark(id); this.emit({ type: 'drug', id, text: `${d.name} ${dose} ${d.bolus.unit} given — but the cannula has tissued`, kind: 'act' }); this.say('The drug went into the tissues — the cannula is not working.', 'bad'); return; }
      pl.depot += dose * d.bolus.E * sc; pl.total += dose;
      this.mark(id);
      this.emit({ type: 'drug', id, text: `${d.name} ${dose} ${d.bolus.unit} given`, kind: 'act' });
      this.react({ type: 'drug', id, dose });
    }
    setInfusion(id, rate) {
      const d = S.drugById[id]; if (!d || !d.inf || this.outcome) return;
      const pl = this.pool(id);
      const old = pl.rate; pl.rate = Math.max(0, rate);
      if (rate > 0) this.mark(id);
      this.emit({ type: 'inf', id, text: rate > 0 ? `${d.name} infusion ${old > 0 ? 'changed to' : 'started at'} ${rate} ${d.inf.unit}` : `${d.name} infusion stopped`, kind: 'act' });
      this.react({ type: 'inf', id, rate, old });
    }
    // Give a fluid over a chosen time. dur = minutes of (time-compressed) scenario time, ~1 s per minute, like urine output.
    giveFluid(id, dur) {
      const f = S.fluidById[id]; if (!f || this.outcome) return;
      const ml = f.perKg ? Math.round(f.perKg * this.p.weight) : f.ml;
      dur = +dur || S.fluidDefaultDur(f, this.p.paed);
      this.mark(id); this.mark('fluid_' + f.kind);
      if (f.kind === 'crystalloid' || f.kind === 'colloid') this.mark('fluid');
      this.fluidIn[f.kind] = (this.fluidIn[f.kind] || 0) + ml;
      const run = { n: ++this.fluidSeq, id, name: f.name, kind: f.kind, sol: f.sol || f.kind, ml, left: ml, dur, rate: ml / dur };
      this.fluidQ.push(run);
      const how = S.fluidRateLabel(dur, ml);
      this.emit({ type: 'fluid', id, text: `${f.name}${f.perKg ? ' (' + ml + ' mL)' : ''} — ${how}`, kind: 'act' });
      if (f.osmo) { const xa = (this.scn.extraActions || []).find((a) => /_hts$|_osmo$/.test(a.id)); if (xa && !this.did(xa.id)) this.doAction(xa.id); }
      this.react({ type: 'fluid', id, kind: f.kind, sol: run.sol, ml, dur, mlPerHour: Math.round(ml * 60 / dur) });
    }
    setFluidDur(n, dur) {
      const r = this.fluidQ.find((x) => x.n === +n); if (!r || this.outcome) return;
      r.dur = +dur; r.rate = r.ml / r.dur;
      this.emit({ type: 'fluid', id: r.id, text: `${r.name}: rate changed — ${S.fluidRateLabel(r.dur, r.ml)} (${Math.round(r.left)} mL left)`, kind: 'act' });
    }
    stopFluid(n) {
      const r = this.fluidQ.find((x) => x.n === +n); if (!r) return;
      this.fluidIn[r.kind] = Math.max(0, (this.fluidIn[r.kind] || 0) - Math.round(r.left));
      this.fluidQ = this.fluidQ.filter((x) => x !== r);
      this.emit({ type: 'fluid', id: r.id, text: `${r.name} stopped (${Math.round(r.ml - r.left)} of ${r.ml} mL given)`, kind: 'act' });
    }
    doAction(id, opts) {
      if (this.outcome) return;
      const a = S.actionById[id] || (this.scn.extraActions || []).find((x) => x.id === id) || { id, name: id };
      if (this.tubed === undefined) this.tubed = !!this.p.ventilated;
      this.mark(id);
      this.emit({ type: 'action', id, text: a.name, kind: 'act' });
      if (id === 'resite_iv') {
        if (this.flags.ivDown) { const g = this.p.paed ? (this.p.weight < 10 ? 24 : 22) : 16; this.lines.push({ g, site: this.nextSite(g) }); this.flags.ivDown = false; this.say(`New ${g}G (${S.CANNULA[g].col}) cannula sited in the ${this.lines[this.lines.length - 1].site}. Infusions and fluids re-connected and running.`, 'good'); }
        else this.say(`Access checked: ${this.lineText()} — flushing well, no need to re-site.`);
        return;
      }
      if (id === 'reposition_tube' && this.flags.tubeDisplaced) { this.flags.tubeDisplaced = false; this.p.tubeOK = true; this.flags.oesoT = null; this.say('Tube had slipped out to the cords — repositioned under direct vision, EtCO₂ trace back, tube re-secured.', 'good'); return; }
      if (this.flags.o2Off && ['o2_nc', 'o2_mask', 'o2_nrb', 'hfno', 'jaw_thrust_cpap', 'bvm', 'o2_off'].includes(id)) this.flags.o2Off = 0;
      if (['o2_nc', 'o2_mask', 'o2_nrb', 'o2_off'].includes(id)) this.flags.hfno = false; // changing device takes the high-flow nasal oxygen off
      const r = this.react({ type: 'action', id, opts });
      if (!r || !r.handled) this.defaultAction(id, opts);
      this.tubeCheck(); this.o2Track(0);
      if (this.mach) S.Theatre.onAction(this, id);
    }
    // A new tube is hand-ventilated with a bag until someone chooses to connect the ventilator. p.ventilated still means "tube in and ventilated";
    // p.handBag says how. Patients who start on a ventilator stay on it, and theatre cases use the anaesthetic machine.
    tubeCheck(dt) {
      const p = this.p, now = !!p.ventilated;
      if (this.tubed === undefined) this.tubed = now;
      if (now !== this.tubed) { this.tubed = now; p.handBag = now && !this.scn.ga && !this.mach && this.scn.setting !== 'theatre'; this.bagT = 0; }
      if (p.handBag && dt && !p.arrested && this.canVent() && (this.bagT += dt) >= 45 && !this.bagAsked) { this.bagAsked = true; this.say('Nurse: "I\'m still bagging by hand. Do you want to connect the ventilator?"', 'warn'); }
    }
    // ---- Oxygen delivery: a device plus a flow, exactly as it is set at the wall ----
    o2Device(id, flow) {
      const p = this.p, d = S.O2DEV[id]; if (!d) return;
      if (p.ventilated || p.assisted || this.flags.cpap) { this.say(this.flags.cpap ? 'The oxygen is coming from the CPAP circuit, not a mask.' : 'They are being ventilated, so the oxygen comes from the bag or the ventilator, not a mask.'); return; }
      p.o2dev = id; this.flags.hfno = id === 'hfno';
      if (d.valves) p.o2valve = flow || p.o2valve || d.def; else if (!d.fio2 && !d.dial) p.o2flow = 0; else p.o2flow = flow != null ? flow : d.def || 0;
      if (d.dial && !p.o2dial) p.o2dial = 1;
      this.o2Apply(true);
    }
    // works out the FiO₂ the chosen device and flow give, and says what has changed
    o2Apply(announce) {
      const p = this.p, d = S.O2DEV[p.o2dev]; if (!d || p.ventilated || p.assisted || this.flags.cpap) return;
      let f = 0.21, how = '';
      if (d.valves) { const v = d.valves.find((x) => x[0] === p.o2valve) || d.valves[0]; f = v[0] / 100; p.o2flow = v[3]; how = `${v[2]} valve, ${v[0]}% at ${v[3]} L/min`; }
      else if (d.dial) { f = clamp(p.o2dial, 0.21, 1); how = `${p.o2flow} ${d.unit}, FiO₂ ${f.toFixed(2)}`; }
      else if (d.fio2) { f = d.fio2(p.o2flow); how = `${p.o2flow} ${d.unit}`; }
      p.fio2 = clamp(f, 0.21, 1); p.lastFio2 = p.fio2;
      if (!announce) return;
      this.say(p.o2dev === 'o2_off' ? 'Oxygen off — breathing room air. Keep watching the SpO₂.' : `${d.name}: ${how} (about ${Math.round(p.fio2 * 100)}% oxygen).`, p.o2dev === 'o2_off' ? 'info' : 'good');
      if (d.low && p.o2flow < d.low) this.say(d.lowMsg, 'warn');
    }
    // the flowmeter, the Venturi valve and the HFNO oxygen dial
    setO2(k, v) {
      const p = this.p, d = S.O2DEV[p.o2dev]; if (!d) return;
      if (k === 'flow') p.o2flow = v; else if (k === 'valve') p.o2valve = v; else if (k === 'dial') p.o2dial = v;
      this.o2Apply(false);
      const d2 = S.O2DEV[p.o2dev], lab = k === 'valve' ? `Venturi ${v}% valve` : k === 'dial' ? `FiO₂ ${(+v).toFixed(2)}` : `${d2.name} ${v} ${d2.unit}`;
      this.emit({ type: 'vent', text: `Oxygen: ${lab} — about ${Math.round(p.fio2 * 100)}%`, kind: 'act' });
      if (k === 'flow' && d2.low && v < d2.low && !this.flags['low_' + p.o2dev]) { this.flags['low_' + p.o2dev] = true; this.say(d2.lowMsg, 'warn'); }
      this.react({ type: 'o2', dev: p.o2dev, key: k, value: v });
    }
    // Guedel or nasal airway. Both hold the tongue forward; a Guedel is only tolerated without a gag reflex.
    adjunct(id, opts) {
      const p = this.p, size = opts && opts.size;
      if (p.ventilated || p.sga) { this.say('The airway is already secured — an adjunct adds nothing.'); return; }
      this.mark('airway_manoeuvre'); // scenarios that look for an opened airway count either adjunct
      if (id === 'npa') {
        p.npa = size || (p.paed ? 5 : 6.5); p.opa = null;
        this.say(`Nasopharyngeal airway size ${p.npa} passed along the floor of the nose, lubricated — tolerated, and the breathing is quieter.`, 'good');
        return;
      }
      const gag = !p.arrested && p.gcs >= 9 && !this.flags.paralysed && !this.anaesSuppress;
      p.opa = size || (p.paed ? 2 : 3); p.npa = null;
      if (gag) { this.say('He gags and retches as it goes in, and spits it out — an oropharyngeal airway is only tolerated without a gag reflex. Use a nasopharyngeal airway instead.', 'bad'); this.harm('Oropharyngeal (Guedel) airway in a patient with an intact gag reflex — risk of vomiting and aspiration'); p.opa = null; return; }
      const want = p.paed ? (p.weight < 20 ? 1 : 2) : p.weight > 85 ? 4 : 3;
      if (p.opa > want) this.say(`Size ${p.opa} is on the large side: measured from the incisors to the angle of the jaw, size ${want} fits. Too long an airway can push the epiglottis down over the larynx.`, 'warn');
      else if (p.opa < want) this.say(`Size ${p.opa} is on the small side: measured from the incisors to the angle of the jaw, size ${want} fits. Too short an airway just pushes the tongue backwards.`, 'warn');
      else this.say(`Oropharyngeal (Guedel) airway size ${p.opa} inserted — a good fit, and the snoring stops.`, 'good');
    }
    // Oxygen: remembers the most given, and what happened to SpO₂ once a high concentration was turned down (used in the debrief)
    o2Track(dt) {
      const p = this.p, o = this.o2 || (this.o2 = { max: 0, over: 0, last: p.fio2, sat: p.spo2, down: null }); o.max = Math.max(o.max, p.fio2);
      if (p.arrested || this.mach || this.scn.ga || this.scn.setting === 'theatre') { o.last = p.fio2; o.sat = p.spo2; if (p.arrested) o.down = null; return; }
      if (p.fio2 < o.last - 0.04 && o.max >= 0.6 && o.sat >= 94 && !this.flags.o2Off) { if (!o.down) o.down = { from: o.last, sat: o.sat, t: this.t, min: 100 }; }
      else if (p.fio2 >= 0.6 && p.fio2 > o.last + 0.04) o.down = null; // turned back up
      if (o.down) o.down.min = Math.min(o.down.min, p.spo2);
      else if (dt && p.fio2 >= 0.6 && p.spo2 > 98) { o.over += dt; if (o.over >= 45 && !o.asked && this.L.id === 'junior' && !p.ventilated && !p.assisted && this.scn.id !== 'em-major-burns' && !this.scn.tutorial) { o.asked = true; this.say(`Nurse: "SpO₂ is ${p.spo2}% on high-flow oxygen. Do you want to turn it down?"`, 'info'); } }
      o.last = p.fio2; o.sat = p.spo2;
    }
    canVent() { const k = this.scn.kit; return !/community|home/.test(this.scn.setting || '') && !(k && k.actions && !k.actions.includes('vent_connect')); }
    vtRef() { const p = this.p; return 7 * (p.paed ? p.weight : Math.min(p.weight, p.sex === 'F' ? 60 : 70)); } // ~7 mL/kg ideal body weight
    setVent(k, v) {
      const p = this.p; p[k] = v;
      if (k === 'fio2') p.lastFio2 = v;
      const lab = { fio2: () => 'FiO₂ ' + v.toFixed(2), peep: () => 'PEEP ' + v + ' cmH₂O', ventRR: () => 'RR ' + v + '/min', ventVt: () => 'Vt ' + v + ' mL', pinsp: () => 'Pinsp ' + v + ' cmH₂O above PEEP', ventMode: () => 'mode ' + (v === 'PCV' ? 'pressure control (PCV)' : 'volume control (VCV)'), ventIE: () => 'I:E ' + v }[k];
      this.emit({ type: 'vent', text: `Ventilator: ${lab ? lab() : k + ' ' + v}`, kind: 'act' });
      if (k === 'ventVt' && v / (this.vtRef() / 7) > 10) this.say(`Vt ${v} mL is over 10 mL/kg ideal body weight — risk of volutrauma; aim for 6–8 mL/kg.`, 'warn');
      this.mark('vent_' + k);
      this.react({ type: 'vent', key: k, value: v });
    }
    investigate(id) {
      this.mark('inv_' + id);
      this.emit({ type: 'inv', id, text: `Requested: ${id.toUpperCase()}`, kind: 'inv' });
      this.react({ type: 'inv', id });
    }
    react(ev) {
      let r = null;
      const preRhythm = this.p.rhythm;
      if (this.scn.onEvent) r = this.scn.onEvent(this, ev) || null;
      if (r && r.msg && ev.type === 'action' && ev.id === 'theatre' && !r.harm) this.surgeons(r.msg, r.kind);
      else if (r && r.msg) this.say(r.msg, r.kind || 'info');
      if (r && r.harm) this.harm(r.harm);
      // generic harms
      if (ev.type === 'action' && ev.id === 'rsi_propofol' && this.p.map < 70 && !(r && r.noHarm)) this.harm('Propofol induction in a hypotensive/shocked patient — expect cardiovascular collapse');
      const p = this.p;
      if (ev.type === 'drug' && ev.id === 'adrenaline' && ev.dose >= 500 && !p.arrested && !(r && r.noHarm) && !this.scn.als) { this.harm('1 mg IV adrenaline given to a patient with a pulse'); this.after(6, (en) => { if (!en.outcome && en.p.contractEff < 1.6) { en.p.rhythm = en.scn.als ? 'vf' : 'vt'; en.p.fixedRate = 190; en.say('Ventricular tachycardia after the adrenaline bolus!', 'bad'); en.after(25, (e2) => { if (e2.p.rhythm === 'vt') { e2.p.rhythm = 'sinus'; e2.say('VT self-terminated.', 'warn'); } }); } }); }
      if (ev.type === 'drug' && (ev.id === 'labetalol' || ev.id === 'esmolol') && p.map < 65 && !(r && r.noHarm)) this.harm('β-blocker given to a hypotensive patient');
      if (ev.type === 'inf' && ev.id === 'gtn' && ev.rate > 0 && p.map < 65 && !(r && r.noHarm)) this.harm('Nitrate infusion in hypotension');
      if (ev.type === 'drug' && ev.id === 'adenosine' && preRhythm === 'sinus') this.harm('Adenosine given for sinus rhythm');
      return r;
    }

    defaultAction(id, opts) {
      const p = this.p;
      const msg = (t, k) => this.say(t, k || 'info');
      switch (id) {
        case 'o2_off': case 'o2_nc': case 'o2_mask': case 'o2_venturi': case 'o2_nrb': case 'hfno': this.o2Device(id); break;
        case 'airway_manoeuvre': msg(p.airwayPatent ? 'Head tilt–chin lift and jaw thrust: the airway opens and the noisy breathing settles.' : 'Head tilt–chin lift and jaw thrust performed.'); break;
        case 'opa': case 'npa': this.adjunct(id, opts); break;
        case 'adjunct_out':
          if (!p.opa && !p.npa) { msg('There is no adjunct in to remove.'); break; }
          msg(`${p.opa ? 'Oropharyngeal (Guedel) airway' : 'Nasopharyngeal airway'} removed.`); p.opa = null; p.npa = null; break;
        case 'bvm':
          if (p.ventilated && p.tubeOK !== false && !this.flags.tubeDisplaced && !this.flags.oesoT) { msg(p.handBag ? 'A tracheal tube is already in: the bag is attached to it.' : 'A tracheal tube is already in and connected to the ventilator, so the facemask is not needed.'); break; }
          if (p.sga && p.airwayPatent) { msg('The supraglottic airway is already in: the bag is attached to it, with good chest rise.'); break; }
          if (p.airwayPatent) { p.assisted = true; p.fio2 = 1; p.lastFio2 = 1; this.flags.airway = this.flags.airway || 'bvm'; msg('Two-person BVM ventilation with good chest rise.', 'good'); }
          else msg('Unable to ventilate — no chest rise despite optimal technique.', 'bad');
          break;
        case 'sga':
          if (p.airwayPatent) { p.sga = true; p.assisted = true; p.fio2 = 1; p.lastFio2 = 1; this.flags.airway = this.flags.airway || 'sga'; msg('i-gel inserted, ventilating with capnography trace.', 'good'); }
          else msg('SGA inserted but no capnography trace and no chest rise.', 'bad');
          break;
        case 'rsi_ketamine': case 'rsi_propofol': {
          if (p.ventilated) { msg('Patient is already intubated.'); break; }
          if (!p.airwayPatent && !this.flags.canIntubate) { msg('Grade 4 view — failed intubation. Declare failed intubation, oxygenate.', 'bad'); p.effort = 0; this.flags.paralysed = true; break; }
          p.ventilated = true; p.assisted = false; p.effort = 0; p.fio2 = 1; p.lastFio2 = 1; p.peep = 5; p.ventRR = 14;
          this.flags.paralysed = true; this.flags.airway = 'ett'; this.flags.induction = id;
          const prop = id === 'rsi_propofol';
          this.pool(prop ? '_propofol' : '_ketamine');
          const pl = this.pools[prop ? '_propofol' : '_ketamine'];
          pl.def = prop
            ? { eff: { svr: [-0.5, 0.3], ven: [-0.45, 0.3], contract: [-0.35, 0.3] }, half: 150, onset: 5, catechol: false }
            : { eff: { svr: [0.08, 0.3], hr: [8, 0.3], contract: [-0.08, 0.3], ven: [-0.1, 0.3] }, half: 200, onset: 5, catechol: false };
          pl.depot += 1;
          this.anaesSuppress = prop ? 0.7 : 0.35;
          msg(`${prop ? 'Propofol' : 'Ketamine'} + rocuronium given. Grade 1 view, tube passed, capnography confirmed. ${this.scn.setting === 'theatre' ? 'Ventilated FiO₂ 1.0, PEEP 5.' : 'Hand-ventilating with a bag on 100% O₂.'}`, 'good');
          break;
        }
        case 'fona':
          p.ventilated = true; p.airwayPatent = true; p.effort = 0; p.fio2 = 1; p.lastFio2 = 1; p.assisted = false; this.flags.airway = 'fona';
          msg('Scalpel–bougie–tube cricothyroidotomy performed. Cuffed 6.0 tube, capnography confirms placement.', 'good');
          break;
        case 'vent_connect': p.handBag = false; msg(`Ventilator connected: FiO₂ ${p.fio2.toFixed(2)}, RR ${p.ventRR}, PEEP ${p.peep}. Check the settings suit this patient.`, 'good'); break;
        case 'vent_disconnect':
          if (!p.ventilated) { msg('Patient is not ventilated.'); break; }
          p.autoPEEP = 0; msg((p.handBag ? 'Bag' : 'Ventilator') + ' disconnected for 30 s with chest compression — prolonged expiration heard.'); break;
        case 'needle_decompression': case 'thoracostomy':
          msg('No rush of air. You may have created a pneumothorax — SpO₂ dipping.', 'bad'); this.harm('Chest decompression without evidence of tension pneumothorax'); p.shunt = Math.min(0.5, p.shunt + 0.08); if (p.ventilated) p.obstruct = Math.min(0.5, p.obstruct + 0.08); break;
        case 'chest_drain': msg('Chest drain inserted — no air, but fresh blood in the tubing (intercostal vessel injury).', 'bad'); this.harm('Unindicated chest drain'); p.bleed += 0.0002; this.after(60, (en) => { en.p.bleed = Math.max(0, en.p.bleed - 0.0002); }); break;
        case 'pericardiocentesis': msg('No pericardial fluid — the needle provoked runs of ventricular ectopics.', 'bad'); this.harm('Pericardiocentesis without effusion'); p.contract *= 0.92; break;
        case 'art_line': {
          if (p.artLine) { msg('An arterial line is already in place.'); break; }
          p.artLine = true;
          // Not every line is perfect: at senior/consultant grade some traces are under- or overdamped until checked with a fast flush.
          const r = this.level === 'junior' || this.scn.tutorial ? 1 : Math.random();
          this.flags.abpDamp = this.flags.abpDamp0 = this.scn.abpDamp || (r < 0.15 ? 'over' : r < 0.27 ? 'under' : 'optimal');
          msg('Radial arterial line inserted and transduced — continuous invasive BP now displayed. Click the ABP trace for the waveform guide.'); break;
        }
        case 'art_flush':
          if (!p.artLine) { msg('There is no arterial line to flush.'); break; }
          this.flags.abpFlushT = this.t; this.flags.abpFlushed = true;
          msg('Fast-flush test: flush tab pulled and released — watch how the ABP trace returns to baseline (one or two small oscillations = optimal; many = underdamped; slow return, no oscillation = overdamped).'); break;
        case 'art_fix':
          if (!p.artLine) { msg('There is no arterial line in place.'); break; }
          if ((this.flags.abpDamp || 'optimal') === 'optimal') msg('Line checked: no air or clot, connections tight, pressure bag at 300 mmHg, transducer levelled at the phlebostatic axis and re-zeroed. No fault found.');
          else { const was = this.flags.abpDamp; this.flags.abpDamp = 'optimal'; this.flags.abpFixed = true; msg(was === 'over' ? 'Air bubble flushed out of the tubing, kinks removed, pressure bag re-inflated to 300 mmHg, wrist repositioned and re-zeroed — the trace is crisp again with a clear dicrotic notch.' : 'Extra extension tubing and three-way taps removed (shorter, stiffer line) — the resonance has gone and the overshooting systolic peaks have settled.', 'good'); }
          break;
        case 'cvc': p.cvc = true; msg('Right IJ central line inserted under US — CVP now displayed.'); break;
        case 'plr': this.temp('plr', 0.12, 45); msg('Passive leg raise performed — watch the response over the next minute.'); break;
        case 'pelvic_binder': p.look.binder = true; msg('Pelvic binder applied at the level of the greater trochanters.'); break;
        case 'vagal': msg('Modified Valsalva — no change in rhythm.'); break;
        case 'sync_dc': msg('Synchronised shock delivered — rhythm unchanged.'); if (p.rhythm === 'sinus') { this.harm('DC cardioversion for sinus rhythm'); this.anaesSuppress = Math.max(this.anaesSuppress, 0.3); } break;
        case 'pacing':
          if (p.hr < 60 || p.rhythm === 'chb') { p.rhythm = 'paced'; msg('Pacing with electrical and mechanical capture at 70/min (check femoral pulse).', 'good'); }
          else msg('Intrinsic rate exceeds pacing rate — no capture needed.');
          break;
        case 'warming': this.flags.warmed = true; p.tempRate = Math.max(p.tempRate, 0.002); msg('Forced-air warming and fluid warmer in use.'); break;
        case 'call_help': msg('Help is on the way.'); break;
        case 'mhp': this.flags.mhp = true; msg('Major haemorrhage protocol activated. MHP pack 1 (red cells + FFP) on its way.'); break;
        case 'theatre': this.surgeons('Surgical registrar: "I\'ve reviewed the patient and I can\'t find a surgical source of bleeding. Nothing for theatre at the moment."'); break;
        case 'endoscopy': msg('The endoscopist does not feel endoscopy is indicated at present.'); break;
        case 'cath_lab': msg('The cardiology registrar does not think this is an acute coronary occlusion.'); break;
        case 'icu_referral': msg('ICU registrar aware and coming to review.'); break;
        case 'source_control': msg('No obvious surgical source identified.'); break;
        case 'stop_trigger': msg('Drug infusions and suspected triggers stopped.'); break;
        case 'stop_surgery': msg('Surgeon pauses.'); break;
        case 'stop_insufflation': msg('Pneumoperitoneum released.'); break;
        case 'stop_volatile': msg('Volatile off, TIVA started, fresh gas flow maximal.'); break;
        case 'stop_la': msg('LA injection stopped.'); break;
        case 'active_cooling': p.tempRate = Math.min(p.tempRate, -0.004); msg('Active cooling started.'); break;
        case 'uterine_displacement': msg('Left uterine displacement applied.'); break;
        case 'bimanual': msg('Bimanual compression performed.'); break;
        case 'deepen_anaesthesia': msg('Anaesthesia deepened.'); break;
        case 'jaw_thrust_cpap': msg('Jaw thrust and CPAP with 100% oxygen via a tight-fitting facemask.'); if (!p.ventilated) { p.fio2 = 1; p.lastFio2 = 1; } break;
        case 'nv_check': case 'splint_traction': case 'splint_rigid': case 'splint_remove': this.limbAction(id); break;
        case 'urinary_catheter': msg(this.p.catheter || this.scn.setting === 'icu' ? 'A urinary catheter is already in — hourly urine output is being measured.' : 'Urinary catheter inserted with a urometer — hourly urine output now measured (see Ongoing output).'); break;
        case 'suction_tube': msg('Suction catheter passes freely — tube patent, minimal secretions.'); break;
        case 'isolate_equipment': msg('Hand-ventilating with a self-inflating bag directly on the tube: no change — the problem is not the machine or circuit.'); break;
        case 'reposition_tube': msg('Tube position checked — already at the correct depth.'); break;
        case 'replace_filter': msg('HME filter and catheter mount replaced — no change.'); break;
        case 'ngt': msg('Nasogastric tube passed; stomach decompressed.'); break;
        case 'pads_ap': msg(p.arrested ? 'Pads moved to antero-posterior position (left parasternal + left infrascapular).' : 'Pads repositioned antero-posteriorly.'); this.flags.padsAP = true; break;
        case 'cpr':
          if (!p.arrested && !this.flags.cpr && !(p.paed && p.hr < 60 && p.map < p.mapNormal * 0.8)) { msg('There is a palpable pulse — compressions are not indicated.', 'warn'); this.harm('Chest compressions on a patient with a pulse'); break; }
          if (!p.arrested && !this.flags.cpr) msg('HR < 60/min with poor perfusion in a child — treat as cardiac arrest: start compressions (RCUK PLS).', 'warn');
          this.flags.cpr = !this.flags.cpr; if (this.flags.cpr) this.mark('cpr_on');
          msg(this.flags.cpr ? (p.paed ? 'High-quality CPR started (15:2), compressions 100–120/min, one-third chest depth.' : 'High-quality CPR started: 100–120/min, 5–6 cm depth, minimal interruptions.') : 'Compressions paused.', this.flags.cpr ? 'good' : 'warn');
          break;
        case 'defib':
          this.cycT = 0;
          if (this.shockable()) { this.shocks = (this.shocks || 0) + 1; const n = this.shocks; const en = p.paed ? (n >= 5 ? `escalated towards 8 J/kg ≈ ${Math.min(360, Math.round(8 * p.weight))} J` : `4 J/kg ≈ ${Math.round(4 * p.weight)} J`) : n === 1 ? '150–200 J biphasic' : '150–360 J biphasic'; msg(`Shock ${n} delivered (${en}). Resume CPR immediately for 2 minutes.${!p.paed && n === 3 && !this.did('pads_ap') ? ' If VF persists, consider changing to antero-posterior pads.' : ''}`, 'good'); }
          else if (p.arrested) { msg('Non-shockable rhythm — shock not indicated.', 'bad'); this.harm('Defibrillation of a non-shockable rhythm'); }
          else { msg('Unsynchronised shock delivered to a patient with a pulse — it has induced VF!', 'bad'); this.harm('Unsynchronised shock to a patient with a pulse'); p.rhythm = 'vf'; }
          break;
        case 'rhythm_check':
          this.cycT = 0;
          if (p.arrested) msg(`Rhythm check: ${({ vf: 'ventricular fibrillation — SHOCKABLE', vt: 'pulseless VT — SHOCKABLE', pea: 'organised rhythm, no pulse (PEA) — non-shockable', asystole: 'asystole — non-shockable' })[p.rhythm] || p.rhythm}.${this.flags.cpr ? ' Compressions restart straight away.' : ''}`, 'warn');
          else msg(`Pulse present. Rhythm: ${p.rhythm === 'sinus' ? 'sinus' : p.rhythm}, HR ${p.hr}.`);
          break;
        default: msg('Done.');
      }
    }

    // -------- simulation --------
    effects() {
      const fx = { svr: 0, contract: 0, hr: 0, ven: 0, bronch: 0, vagal: 0, mast: 0 };
      const p = this.p;
      const acid = p.ph < 7.2 ? clamp(1 - (7.2 - p.ph) * 2.5, 0.3, 1) : 1;
      const cr = p.catecholResp * acid;
      for (const id in this.pools) {
        const pl = this.pools[id], d = pl.def; if (!d || pl.E < 1e-5) continue;
        for (const ch in d.eff) {
          const [emax, ec50] = d.eff[ch];
          let v = (emax * pl.E) / (pl.E + ec50);
          if (d.catechol && v > 0 && ch !== 'bronch' && ch !== 'mast') v *= cr;
          fx[ch] += v;
        }
      }
      fx.vagal *= p.atropineResp;
      fx.bronch = clamp(fx.bronch, -0.6, 0.95);
      return fx;
    }

    stepPools(dt) {
      for (const id in this.pools) {
        const pl = this.pools[id], d = pl.def; if (!d) continue;
        const ka = 1 / (d.onset || 5), ke = Math.LN2 / (d.half || 60);
        const absorbed = pl.depot * (1 - Math.exp(-ka * dt));
        pl.depot -= absorbed;
        const inf = d.inf && !this.flags.ivDown ? pl.rate * d.inf.E * (this.p.paed && !/\/kg/.test(d.inf.unit) ? 70 / this.p.weight : 1) : 0;
        pl.E += absorbed + (inf - pl.E) * (1 - Math.exp(-ke * dt));
        if (pl.E < 0) pl.E = 0;
      }
    }

    // a patient who arrives on oxygen starts on the device that gives the FiO₂ their handover quotes
    o2Init() {
      const p = this.p; if (p.ventilated || p.assisted || p.o2dev !== 'o2_off') return;
      const f = p.fio2;
      if (f <= 0.22) return;
      const pick = f >= 0.6 ? 'o2_nrb' : f >= 0.36 ? 'o2_mask' : 'o2_nc', d = S.O2DEV[pick];
      let best = d.def, err = 9;
      for (let x = d.min; x <= d.max; x += d.step) { const e2 = Math.abs(d.fio2(x) - f); if (e2 < err) { err = e2; best = x; } }
      if (Math.abs(best - d.def) <= 2 * d.step) best = d.def; // a mask that is running is running at its usual flow
      p.o2dev = pick; p.o2flow = best; // the scenario's own FiO₂ stands: a real mask varies with the patient's breathing
    }
    settle() { this.map0 = 0; for (let i = 0; i < 300; i++) this.haemo(0.1, true); this.map0 = this.p.map; this.o2Init(); }

    haemo(dt, settling) {
      const p = this.p;
      const fx = (this.fx = this.effects());
      // Sympathetic compensation (baroreflex), blunted by anaesthesia / sympathectomy
      const symT = p.baro * (1 - this.anaesSuppress) * clamp((p.mapNormal - p.map) / (p.mapNormal * 0.39), 0, 1);
      const kCO = 5.6 / p.coRef;
      p.sym += (symT - p.sym) * Math.min(1, dt / 4);
      const acid = p.ph < 7.15 ? clamp(1 - (7.15 - p.ph) * 1.5, 0.5, 1) : 1;

      const venTone = clamp(1 - p.venodil + fx.ven + 0.22 * p.sym, 0.3, 1.8);
      let preload = p.vol * venTone + this.tempVal('plr');
      if (p.ventilated) preload *= clamp(1 - 0.012 * p.peep - 0.035 * p.autoPEEP, 0.3, 1);
      if (p.pregnant && !this.did('uterine_displacement') && p.supine !== false) preload *= p.cavalComp || 1;
      p.preload = preload;
      const fill = preload * (1 - p.obstruct);
      const s = starling(fill);
      const contractEff = clamp(p.contract * Math.max(0.2, 1 + fx.contract) * acid * (1 + 0.15 * p.sym), 0.05, 2.5);
      p.contractEff = contractEff;

      // Heart rate
      let hr;
      const tempHR = (p.temp - 37) * 6;
      const sinusHR = p.hrBase + p.hrGain * p.sym + fx.hr + fx.vagal + tempHR + 40 * p.stress;
      if (p.rhythm === 'paced') hr = p.paceRate;
      else if (p.rhythm === 'chb') hr = p.fixedRate + 0.35 * Math.max(0, fx.hr) + 0.1 * fx.vagal;
      else if (p.rhythm === 'svt' || p.rhythm === 'vt') hr = p.fixedRate;
      else if (p.rhythm === 'af') hr = p.fixedRate ? p.fixedRate + 0.3 * fx.hr : sinusHR * 1.1;
      else if (ARREST_RHYTHMS.includes(p.rhythm)) hr = p.rhythm === 'pea' ? (p.peaRate || 40) : 0;
      else hr = sinusHR;
      if (['sinus', 'pea', 'junctional'].includes(p.rhythm) || p.rhythm === 'chb') hr *= p.chrono == null ? 1 : p.chrono; // SA/AV-node depression (e.g. LA toxicity)
      hr = clamp(hr, 0, p.paed ? 300 : 220);
      // Signs of illness that settle with treatment (scn.ill = { hr, rr, on(e) → 0..1 }): they change the rates the monitor shows, not cardiac output or gas exchange.
      const il = this.scn.ill;
      if (il) { const g = clamp(il.on(this) || 0, 0, 1); p.ill = settling || p.ill == null ? g : p.ill + (g - p.ill) * Math.min(1, dt / 10); }
      const hrC = hr;
      if (il && il.hr && p.rhythm === 'sinus' && hr > 0) hr = clamp(hr + il.hr * p.ill * (1 - 0.6 * clamp(this.anaesSuppress, 0, 1)), 20, 300);
      p.hrTrue = hr;
      p.memStab = clamp(this.E('calcium') * 1.6, 0, 0.85); // IV calcium stabilises the myocardial membrane (ECG)

      const hf0 = p.paed ? p.hrBase + 70 : 110, hfL = p.paed ? hf0 * 0.55 : 60;
      const hrFill = hrC > hf0 ? clamp(1 - (hrC - hf0) / (hf0 * 1.3), 0.35, 1) : hrC < hfL ? 1 + Math.min(0.3, (hfL - hrC) / 80) : 1;
      const svrRel = p.vasoplegia * (1 + 0.4 * p.sym) * Math.max(0.25, 1 + fx.svr) * (1 + 0.45 * p.stress);
      const afterload = 1 / (1 + (Math.max(0, svrRel - 1) * 0.35) / Math.min(1, contractEff));
      let sv = 78 * s * Math.pow(contractEff, 0.75) * hrFill * afterload * p.svScale;
      if (p.rhythm === 'af') sv *= 0.85;
      if (p.rhythm === 'vt') sv *= 0.6;
      if (ARREST_RHYTHMS.includes(p.rhythm)) sv = 0;
      const co = (hrC * sv) / 1000;
      const cvp = clamp(1 + 6 * preload + p.obstruct * 16 + Math.max(0, 1 - contractEff) * 6 + (p.ventilated ? p.peep * 0.4 : 0) + p.autoPEEP * 0.6 + (p.cvpExtra || 0), 0, 30);
      let map = (co * svrRel * 1100 * p.svrScale) / 80 + 0.3 * cvp;
      let pp = clamp((sv / p.svScale) * 0.6 * Math.pow(1 / svrRel, 0.25), 5, 90);
      // a hypertensive opening pulse pressure narrows again as the pressure comes under control
      const hi = this.map0 > p.mapNormal + 15 ? clamp((map - p.mapNormal) / (this.map0 - p.mapNormal), 0, 1) : 1; pp *= 1 + (p.ppScale - 1) * hi; if (p.ppScale > 1) pp = Math.min(pp, 115); // svrScale and ppScale set a case's opening BP to match its handover
      let coOut = co;
      if (p.arrested) {
        const cpr = this.flags.cpr;
        coOut = cpr ? 0.25 * p.coRef : 0;
        map = cpr ? p.mapNormal * 0.36 : 4;
        pp = cpr ? 30 : 0;
      }
      // smooth MAP slightly for stability
      p.map = settling ? map : p.map + (map - p.map) * Math.min(1, dt / 1.5);
      p.sv = hr > 0 ? (sv * hrC) / hr : sv; p.co = coOut; p.svr = svrRel * 1100 * p.svrScale; p.cvp = cvp; p.pp = pp; p.hr = Math.round(hr);
      p.sbp = p.map + (2 * pp) / 3; p.dbp = p.map - pp / 3;
      if (p.map < 8) { p.sbp = p.map; p.dbp = p.map; }

      // ---- Ventilation & oxygenation ----
      const bronchEff = clamp(p.bronchospasm * (1 - fx.bronch * (1 - (p.bronchRefractory || 0))), 0, 1); // bronchRefractory: share of bronchospasm that drugs cannot relieve
      p.bronchEff = bronchEff;
      const acidDrive = clamp((24 - p.hco3) / 14, 0, 1);
      let V;
      if (p.ventilated) {
        // Ventilator: VCV (set Vt) or PCV (set Pinsp above PEEP); the default settings reproduce the original model exactly.
        const vRef = this.vtRef(), rDyn = 16 + bronchEff * 28; // cmH₂O above PEEP needed to deliver vRef
        const pc = p.ventMode === 'PCV';
        const ieF = { '1:1': 1.6, '1:2': 1, '1:3': 0.7, '1:4': 0.55 }[p.ventIE || '1:2'] || 1;
        // PCV: delivered Vt falls as resistance (bronchospasm) or gas trapping rises; VCV: set Vt is delivered (pressures rise instead).
        const vtDel = pc ? clamp(vRef * Math.max(0, (p.pinsp || 16) - p.autoPEEP * 0.6) / rDyn, 0, vRef * 2.2) : (p.ventVt || vRef);
        p.vtDel = Math.round(vtDel * (p.tubeOK === false ? 0 : 1) * (1 - (p.ventObstruct || 0)));
        V = (p.ventRR / 14) * (vtDel / vRef) * (pc ? 1 : 1 - 0.6 * bronchEff) * (p.tubeOK === false ? 0 : 1) * (1 - (p.ventObstruct || 0));
        p.mv = Math.round(p.ventRR * p.vtDel / 100) / 10; // L/min
        const autoT = bronchEff * Math.max(0, p.ventRR - 8) * 1.1 * ieF * (vtDel / vRef);
        p.autoPEEP += (autoT - p.autoPEEP) * Math.min(1, dt / 25);
      } else {
        const consciousOK = p.arrested ? 0 : p.effort;
        V = consciousOK * (p.airwayPatent ? 1 : 0) * (1 - 0.2 * bronchEff) * (1 + 0.8 * acidDrive);
        if (p.assisted) V = Math.max(V, p.airwayPatent ? 0.9 * (1 - 0.5 * bronchEff) : 0);
        p.autoPEEP = 0;
      }
      p.V = V;
      const paco2T = clamp((40 * p.vco2) / Math.max(V, 0.05), 18, 150);
      p.paco2 += (paco2T - p.paco2) * Math.min(1, dt / (V < 0.1 ? 40 : 12));
      const fio2 = p.fio2;
      if (V >= 0.15) {
        const target = Math.max(0, fio2 * 713 - p.paco2 / 0.8);
        p.PAO2 += (target - p.PAO2) * Math.min(1, dt / 5);
      } else {
        const tau = p.lastFio2 > 0.8 ? 110 : 40;
        p.PAO2 += (25 - p.PAO2) * Math.min(1, dt / tau);
      }
      const recruit = p.ventilated ? 1 - p.peepRecruit * Math.min(p.peep, 15) / 15 * 0.7 : this.flags.hfno ? 0.9 : 1;
      const sh = clamp(p.shunt * recruit + p.pulmOedema * 0.4 + bronchEff * 0.25, 0, 0.75);
      const sc = sev(Math.max(0, p.PAO2 - 5));
      const sv_ = clamp(1 - (0.25 * p.vo2) / Math.max(0.2, (p.co * kCO) / 5.6) / (p.hb / 140), 0.08, 0.85);
      const sa = clamp((1 - sh) * sc + sh * sv_, 0, 1);
      p.sa = settling ? sa : p.sa + (sa - p.sa) * Math.min(1, dt / 3);
      p.svo2 = sv_;
      p.spo2 = Math.round(p.sa * 100);
      p.pao2 = invSev(p.sa);
      const coN = p.co * kCO;
      const ds = clamp(p.deadspace + (coN < 4 ? (4 - coN) * 0.12 : 0) + bronchEff * 0.2, 0, 0.98);
      p.etco2 = V < 0.05 || coN < 0.3 ? (coN < 0.3 && V >= 0.05 ? 1 : 0) : p.paco2 * (1 - ds);
      const rrMax = !p.paed ? 45 : p.age < 1 ? 75 : p.age < 5 ? 55 : 45; // small children can breathe faster than adults
      if (p.ventilated) p.rr = p.ventRR;
      else if (p.assisted) p.rr = 12;
      else p.rr = Math.round(p.effort > 0 ? clamp(p.rrBase * (1 + 0.9 * acidDrive) + (p.sa < 0.9 ? (0.9 - p.sa) * 60 : 0) + bronchEff * 10 + p.sym * 6, 4, rrMax) * Math.min(1, p.effort * 1.5) + (this.scn.ill && this.scn.ill.rr ? this.scn.ill.rr * (p.ill || 0) * Math.min(1, p.effort * 2) : 0) : 0);
      if (p.ventilated) {
        const vRef = this.vtRef(), sc = (p.vtDel || vRef) / vRef;
        p.paw = (p.ventMode === 'PCV' ? (p.pinsp || 16) + bronchEff * 6 : (16 + bronchEff * 28) * sc) + p.autoPEEP + p.peep + (p.pawExtra || 0) + 30 * (p.ventObstruct || 0) * (p.ventStopped ? 0 : 1);
        p.pplat = Math.round(p.peep + p.autoPEEP + 11 * sc * (1 + (p.pawExtra || 0) / 30));
      } else p.paw = 0;

      // ---- Acid–base ----
      p.hco3 = clamp(24 - (p.lactate - 1) - p.extraAcid + p.bicarb, 3, 40);
      p.ph = 6.1 + Math.log10(p.hco3 / (0.0307 * p.paco2));
      p.be = 0.93 * (p.hco3 - 24.4 + 14.8 * (p.ph - 7.4));
    }

    tick(dt) {
      if (this.outcome) return;
      const p = this.p;
      this.t += dt;
      this.stepPools(dt);
      if (S.Capno) S.Capno.track(this, dt);
      this.tubeCheck(dt); this.o2Track(dt);
      // timers
      const due = this.timers.filter((x) => x.at <= this.t);
      this.timers = this.timers.filter((x) => x.at > this.t);
      due.forEach((x) => x.fn(this));
      this.temps = this.temps.filter((x) => x.until > this.t);
      this.anaesSuppress *= Math.exp(-dt / 150);
      // fluids
      // Potassium chloride infusion: ~0.25 mmol/L per 20 mmol in 70 kg (time-compressed like fluids, 1 s ≈ 1 min)
      const kRate = this.rate('potassium');
      if (kRate > 0 && !this.flags.ivDown) {
        p.k += (kRate / 60) * 0.0125 * (70 / p.weight) * dt;
        if (kRate > 10 && !p.cvc && !this.flags.kPeriph) { this.flags.kPeriph = true; this.harm('Potassium > 10 mmol/h via a peripheral cannula (risk of phlebitis and arrhythmia) — use a central line'); }
        if (p.k > 5.5 && !this.flags.kHigh) { this.flags.kHigh = true; this.say('K⁺ now above 5.5 mmol/L — the potassium infusion should have been stopped.', 'warn'); }
      }
      // Each bag runs at its set rate, limited by what the cannulas can carry (a pressure bag / rapid infuser raises the limit).
      const ws = this.p.paed ? Math.max(0.15, Math.min(1, this.p.weight / 70)) : 1;
      const flowF = this.flowFactor() / Math.max(1, this.fluidQ.length / Math.max(1, this.lines.length));
      for (const f of this.fluidQ) {
        if (this.flags.ivDown || !this.lines.length) break;
        const cap = 80 * flowF * ws * (f.dur <= 5 ? 2 : 1);
        f.limited = f.rate > cap * 1.05; const ml = Math.min(f.left, Math.min(f.rate, cap) * dt); f.left -= ml;
        const bv = p.weight * 70, litre = p.weight * 13.3; // circulating volume; 'adult-litre equivalent'
        const sol = S.FLUID_SOL[f.sol] || S.FLUID_SOL[f.kind] || { vol: 1 };
        const dv = (ml / bv) * sol.vol;
        p.vol += dv * (f.kind === 'crystalloid' ? 0.85 : 1);
        if (f.kind === 'rbc') p.hbMass += (ml / bv) * 225;
        if (f.kind === 'ffp' || f.kind === 'cryo') p.coag = Math.max(0, p.coag - ml / litre);
        if (sol.cl) { p.cl = (p.cl || 104) + (ml / 1000) * sol.cl * 70 / p.weight; p.extraAcid += (ml / 1000) * sol.cl * 0.5 * 70 / p.weight; }
        if (sol.na) p.na += (ml / 1000) * sol.na / (0.6 * p.weight); // mmol/L change: sodium load (or free water, if negative) over total body water
        if (sol.glu) p.glucose += (ml / 1000) * sol.glu * 70 / p.weight;
        const eff = ml * Math.max(0.3, sol.vol);
        if (p.pulmOedema < 1 && p.contractEff < 0.75) p.pulmOedema += (eff / litre) * p.oedemaProne * (1 - p.contractEff) * 0.9;
        if (p.leak > 0) p.pulmOedema += (eff / litre) * 0.04 * p.leak * 10;
      }
      this.fluidQ = this.fluidQ.filter((f) => f.left > 0.1);
      // losses
      const bleed = this.L.prog * p.bleed * (1 + 0.6 * p.coag) * (p.map > 30 ? clamp(p.map / 70, 0.3, 1.3) : 0.2);
      p.vol -= bleed * dt;
      if (this.scn.longBone) { // fracture pain drives tachycardia; analgesia and splinting relieve it
        const f = this.flags; if (f.pain == null) { f.pain = 1; f.hr0 = p.hrBase; }
        const an = this.E('morphine') + this.E('fentanyl') + (this.E('ketamine') || 0);
        f.painNow = clamp(f.pain - Math.min(0.6, an * 6), 0, 1);
        p.hrBase = f.hr0 + (this.scn.longBone.painHr != null ? this.scn.longBone.painHr : 18) * f.painNow;
      }
      // running outputs (blood loss in mL; urine via catheter — 1 s of scenario ≈ 1 min of urine production)
      const bv0 = p.weight * 70;
      this.out.blood += bleed * dt * bv0;
      this.out.bleedNow = bleed * bv0 * 60; // mL/min
      const uo = this.uoRate();
      this.out.uoNow = this.out.uoNow == null ? uo : this.out.uoNow + (uo - this.out.uoNow) * Math.min(1, dt / 8);
      if (this.hasCatheter()) this.out.urine += (uo * p.weight / 60) * dt;
      p.hbMass -= bleed * dt * p.hb; // lose whole blood at current Hb
      if (p.leak > 0 && p.vol > 0.55) p.vol -= this.L.prog * p.leak * (p.vol - 0.55) * dt;
      p.vol = clamp(p.vol, 0.15, 1.6);
      p.hb = clamp(p.hbMass / p.vol, 20, 200);
      // pulmonary oedema dynamics
      if (p.preload > 1.1 && p.contractEff < 0.7) p.pulmOedema += 0.0015 * dt * (p.preload - 1.0) * (1 - p.contractEff) * p.oedemaProne * 2;
      else if (p.preload < 1.0 || p.contractEff > 0.8) p.pulmOedema -= 0.0015 * dt;
      p.pulmOedema = clamp(p.pulmOedema, 0, 1);
      // temperature
      p.temp += p.tempRate * dt;
      // scenario dynamics
      if (this.scn.tick) this.scn.tick(this, dt * this.L.prog);
      if (this.mach) S.Theatre.tick(this, dt);
      if (this.outcome) return;
      this.haemo(dt, false);
      // lactate. lacGen = production by a disease process still running (untreated sepsis, seizure, MH): while it runs, lactate cannot clear.
      const do2 = p.co * 1.34 * p.hb * p.sa;
      p.do2 = do2;
      const need = 680 * p.vo2 * (p.coRef / 5.6);
      if (do2 < need) p.lactate += ((need - do2) / need) * 0.09 * dt;
      else if (do2 > need * 1.25 && p.lacGen < 0.0003) p.lactate -= (p.lactate - 1) * 0.003 * dt;
      if (p.map < p.mapNormal * 0.67 && !p.arrested) p.lactate += 0.01 * dt;
      if (p.arrested) p.lactate += 0.02 * dt;
      p.lactate = clamp(p.lactate + this.L.prog * (p.lacGen + (p.lacHarm || 0)) * dt, 0.5, 25);

      // ---- outcome checks ----
      const arrestRhythm = ARREST_RHYTHMS.includes(p.rhythm) || (p.rhythm === 'vt' && p.pulseless);
      if (this.scn.als && this.alsTick(dt, arrestRhythm)) return;
      this.lowMapTime = p.map < p.mapArrest ? this.lowMapTime + dt : Math.max(0, this.lowMapTime - dt * 0.5);
      this.lowSatTime = p.sa < (this.scn.satArrest || 0.62) ? this.lowSatTime + dt : Math.max(0, this.lowSatTime - dt * 0.5);
      if (arrestRhythm || this.lowMapTime > 20 * this.L.tol || this.lowSatTime > 25 * this.L.tol || p.temp > 42.5) {
        if (!arrestRhythm) p.rhythm = p.sa < 0.62 ? 'asystole' : 'pea';
        this.outcome = 'arrest';
        this.haemo(0.1, true);
        this.emit({ type: 'end', outcome: 'arrest', text: 'Cardiac arrest — the patient has lost cardiac output.', kind: 'bad' });
        return;
      }
      const cs = this.critStatus(), phys = this.targetsMet() && !this.flags.ivDown && !this.flags.tubeDisplaced && !this.flags.o2Off;
      const nd = cs.filter((c) => c.done || c.lost).length; if (nd !== this.critN) { this.critN = nd; this.critT = this.t; } // when a step was last ticked off
      this.holdTime = phys ? (this.holdTime || 0) + dt : 0; // targets held, whatever steps are left
      if (this.level === 'junior') cs.forEach((c) => { if (c.lost && !(this.lostSaid = this.lostSaid || {})[c.text]) { this.lostSaid[c.text] = 1; this.say(`Senior nurse: “The chance for that step has gone (${c.lost}). Carry on: you can still finish the case, and we’ll go over it in the debrief.”`, 'warn'); } });
      if (cs.every((c) => c.done || c.lost) && phys) this.stableTime += dt;
      else this.stableTime = Math.max(0, this.stableTime - dt * 2);
      this.maxStable = Math.max(this.maxStable || 0, this.stableTime);
      if (this.stableTime >= this.needStable()) {
        this.finishAs(cs, 'Patient stabilised — scenario complete.');
      }
    }

    // ---- Advanced life support: arrest does not end the scenario; CPR/defib/drugs and treating the cause can achieve ROSC ----
    alsTick(dt, arrestRhythm) {
      const p = this.p, scn = this.scn;
      this.lowMapTime = p.map < p.mapArrest && !p.arrested ? this.lowMapTime + dt : Math.max(0, this.lowMapTime - dt * 0.5);
      this.lowSatTime = p.sa < (scn.satArrest || 0.62) && !p.arrested ? this.lowSatTime + dt : Math.max(0, this.lowSatTime - dt * 0.5);
      if (!p.arrested && (arrestRhythm || this.lowMapTime > 20 * this.L.tol || this.lowSatTime > 25 * this.L.tol)) {
        p.arrested = true; this.arrestT = 0; this.noCprT = 0; this.cycT = 0; this.flags.cpr = false;
        if (!arrestRhythm) p.rhythm = scn.arrestRhythm ? scn.arrestRhythm(this) : p.sa < 0.62 ? 'asystole' : 'pea';
        this.mark('arrest');
        this.emit({ type: 'msg', text: scn.arrestMsg || 'CARDIAC ARREST — no pulse. Start CPR, call for help and follow the ALS algorithm.', kind: 'bad' });
      }
      if (p.arrested) {
        this.arrestT += dt;
        if (!this.flags.cpr) this.noCprT += dt;
        else if (this.cycleOn() && (this.cycT = (this.cycT || 0) + dt) >= 120) { // the team keeps the 2-minute cycle; a check or a shock restarts it
          this.cycT = 0; const who = scn.setting === 'theatre' ? 'ODP' : 'Nurse';
          this.emit({ type: 'msg', text: `${who}: "That's 2 minutes of CPR. Shall we pause for a rhythm and pulse check, and swap compressors?"`, kind: 'warn' });
        }
        if (scn.rosc && scn.rosc(this)) {
          p.arrested = false; p.pulseless = false; p.rhythm = scn.roscRhythm || 'sinus'; this.flags.cpr = false;
          this.lowMapTime = 0; this.lowSatTime = 0; this.mark('rosc');
          for (const id in this.pools) { const pl = this.pools[id]; if (pl.def && pl.def.catechol && !pl.rate) { pl.E *= id === 'adrenaline' ? 0.08 : 0.3; pl.depot = 0; } }
          this.emit({ type: 'msg', text: 'ROSC — palpable pulse and rising EtCO₂. Stop compressions; start post-resuscitation care.', kind: 'good' });
        } else if (this.arrestT > (scn.arrestLimit || 300) || this.noCprT > (scn.noCprLimit || 30)) {
          this.outcome = 'arrest';
          this.emit({ type: 'end', outcome: 'arrest', text: this.noCprT > (scn.noCprLimit || 30) ? 'Resuscitation failed — prolonged interruption of chest compressions.' : 'Resuscitation unsuccessful.', kind: 'bad' });
          return true;
        }
        this.stableTime = 0;
        return true;
      }
      return false;
    }
    cycleOn() { const k = this.scn.kit; return !!this.scn.als && !this.scn.neo && !(k && k.actions && !k.actions.includes('rhythm_check')); }
    // Consultant grade: the player decides when the patient is ready to hand over.
    // Succeeds only if every critical action is done, the (hidden) targets are met now and have held for ≥ 5 s.
    // A win needs every step done. If some were missed for good, the case is complete but not a win.
    finishAs(cs, text) {
      const n = cs.filter((c) => !c.done).length; this.outcome = n ? 'complete' : 'win';
      this.emit({ type: 'end', outcome: this.outcome, text: n ? `Patient stabilised — case complete, with ${n} required step${n > 1 ? 's' : ''} missed.` : text, kind: n ? 'warn' : 'good' });
    }
    // Safety net: once the patient has been stable for long enough, the case can always be finished with steps outstanding.
    canFinishEarly() { if (this.outcome || this.scn.ga || this.scn.tutorial || (this.holdTime || 0) < this.needStable() || this.t - (this.critT || 0) < 45) return 0; /* stable, and no step ticked off for 45 s */ if (!this.L.showTargets && !this.declareFails) return 0; return this.critStatus().filter((c) => !c.done).length; }
    finishEarly() { if (!this.canFinishEarly()) return false; this.flags.finishedEarly = true; this.finishAs(this.critStatus(), ''); return true; }
    declareStable() {
      if (this.outcome) return null;
      const reasons = [];
      const cs = this.critStatus(); if (!cs.every((c) => c.done || c.lost)) reasons.push('essential management is still outstanding');
      if (!this.targetsMet()) reasons.push('the physiology is not yet at a safe target');
      else if (this.stableTime < 5) reasons.push('the improvement has not been sustained yet');
      if (this.flags.ivDown || this.flags.tubeDisplaced || this.flags.o2Off) reasons.push('there is an unresolved equipment problem');
      this.mark('declare_stable');
      if (!reasons.length) {
        this.flags.declared = true; this.finishAs(cs, 'Declared stable and handed over — the receiving team agrees the patient is stable.');
        return true;
      }
      this.declareFails = (this.declareFails || 0) + 1;
      this.say(`Receiving team: "I'm not happy to take this patient yet — ${reasons.join('; ')}."`, 'warn');
      this.harm(`Declared the patient stable prematurely (${this.declareFails === 1 ? '1st' : this.declareFails === 2 ? '2nd' : this.declareFails + 'th'} time)`);
      return false;
    }
    needStable() { const b = this.scn.stableFor || 20; return this.scn.tutorial ? b : Math.round(b * this.L.stable / 20); }
    shockable() { return ['vf', 'vt'].includes(this.p.rhythm) && this.p.arrested; }

    critStatus() {
      return this.allCritical().filter((c) => !c.skip || !c.skip(this)).map((c) => { const done = !!c.check(this); return { text: c.text, done, lost: done ? '' : S.lostWhy ? S.lostWhy(this, c) : '', id: c.id, nudgePh: c.nudgePh, nudge: c.nudge }; });
    }
    targetStatus() {
      const p = this.p, tg = Object.assign({ map: p.paed ? Math.round(p.mapNormal * 0.85) : 65, spo2: 94 }, this.scn.targets || {});
      const out = [];
      if (p.arrested) out.push({ k: 'Return of circulation', ok: false });
      if (tg.map != null) out.push({ k: `MAP ≥ ${tg.map}`, ok: p.map >= tg.map });
      if (tg.spo2Max != null) out.push({ k: `SpO₂ ≤ ${tg.spo2Max}%`, ok: p.spo2 <= tg.spo2Max });
      if (tg.etco2Min != null) out.push({ k: `EtCO₂ ≥ ${tg.etco2Min} kPa`, ok: p.etco2 / 7.5 >= tg.etco2Min });
      if (tg.gluMin != null) out.push({ k: `Glucose ≥ ${tg.gluMin}`, ok: p.glucose >= tg.gluMin });
      const mapMax = typeof tg.mapMax === 'function' ? tg.mapMax(this) : tg.mapMax;
      if (mapMax != null) out.push({ k: `MAP ≤ ${mapMax}`, ok: p.map <= mapMax });
      if (tg.spo2 != null) out.push({ k: `SpO₂ ≥ ${tg.spo2}%`, ok: p.spo2 >= tg.spo2 });
      if (tg.hrMax != null) out.push({ k: `HR ≤ ${tg.hrMax}`, ok: p.hr <= tg.hrMax });
      if (tg.hrMin != null) out.push({ k: `HR ≥ ${tg.hrMin}`, ok: p.hr >= tg.hrMin });
      if (tg.tempMax != null) out.push({ k: `Temp ≤ ${tg.tempMax}°C`, ok: p.temp <= tg.tempMax });
      if (tg.etco2Max != null) out.push({ k: `EtCO₂ ≤ ${tg.etco2Max} kPa`, ok: p.etco2 / 7.5 <= tg.etco2Max });
      if (tg.kMin != null) out.push({ k: `K⁺ ≥ ${tg.kMin}`, ok: p.k >= tg.kMin });
      if (tg.phMin != null) out.push({ k: `pH ≥ ${tg.phMin}`, ok: p.ph >= tg.phMin });
      if (tg.kMax != null) out.push({ k: `K⁺ ≤ ${tg.kMax}`, ok: p.k <= tg.kMax });
      return out;
    }
    targetsMet() { return this.targetStatus().every((x) => x.ok); }

    // Blood gas snapshot (UK units: kPa)
    gas() {
      const p = this.p;
      const kShift = (7.4 - p.ph) * 3 * 0.3;
      return {
        ph: p.ph, pco2: p.paco2 / 7.5, po2: p.pao2 / 7.5, hco3: p.hco3, be: p.be, lactate: p.lactate,
        k: p.k + kShift, na: p.na, glucose: p.glucose, hb: p.hb, sao2: p.sa * 100, fio2: p.ventilated || p.assisted ? p.fio2 : p.fio2,
        cl: p.cl || 104, ica: p.ica || 1.15,
      };
    }
  }
  S.Engine = Engine;
})();

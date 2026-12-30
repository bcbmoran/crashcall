/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Scenario library — part 10: course-coverage batch 1 (ALS and ATLS gaps).
 * Adult asystole from the start (hypoxic cause), maxillofacial airway trauma, open pneumothorax,
 * flail chest with pulmonary contusion, blunt splenic injury, and major trauma in late pregnancy. */
(function () {
  const S = window.Sim;
  const clamp = S.clamp;
  const { add, any, toward, oxygen, labs } = S.scnUtil;
  const bp = (e) => `${Math.round(e.p.sbp)}/${Math.round(e.p.dbp)}`;
  const ex = (o) => (e) => { const v = (x) => (typeof x === 'function' ? x(e) : x || ''); return { A: v(o.A) || 'Patent.', B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${v(o.B)}`, C: `HR ${e.p.hr}, BP ${bp(e)}. ${v(o.C)}`, D: v(o.D) || `GCS ${e.p.gcs}.`, E: v(o.E) || `T ${e.p.temp.toFixed(1)} °C.` }; };
  const R = 'Resuscitation Council UK 2025 Guidelines: ';
  const TRAUMA = 'NICE NG39: Major trauma — assessment and initial management (2016)';
  const MH = 'JPAC / BSH: Major haemorrhage guidance (2022)';
  const ATLS = 'American College of Surgeons: ATLS Student Course Manual, 11th edition (2025)';
  const crystalHarm = (e, ev, lim, txt) => (ev.type === 'fluid' && /^(crystalloid|colloid)$/.test(ev.kind) && (e.fluidIn.crystalloid + e.fluidIn.colloid) > (lim || 1000) ? { harm: txt || 'Large-volume crystalloid in traumatic haemorrhage — use blood products' } : null);
  const pressorHarm = (e, ev) => ((ev.type === 'inf' || ev.type === 'drug') && ['noradrenaline', 'metaraminol', 'phenylephrine', 'vasopressin'].includes(ev.id) && e.p.bleed > 0.0001 ? { harm: 'Vasopressor used as a substitute for blood products in haemorrhage' } : null);

  // =====================================================================
  // B1. Adult asystole from the start — hypoxic arrest (opioid toxicity)
  // =====================================================================
  add({
    id: 'em-asystole-hypoxia', title: 'Found unresponsive — asystolic arrest', field: 'EM', shock: 'Hypoxic (arrest)', difficulty: 2, setting: 'ed', als: true, arrestLimit: 480,
    stem: 'Pre-alert: 34-year-old man found unresponsive and not breathing on a hostel bathroom floor, with a needle and spoon beside him. Staff started CPR; paramedics have continued compressions and bag-mask ventilation for 10 minutes. The AED has advised "no shock" throughout. He arrives with CPR in progress — the monitor shows a flat line.',
    patient: { age: 34, sex: 'M', weight: 70, rhythm: 'asystole', effort: 0, gcs: 3, lactate: 8, temp: 35.6, shunt: 0.16, fio2: 0.21, look: {} },
    arrestRhythm: () => 'asystole',
    roscRhythm: 'sinus',
    arrestMsg: 'CARDIAC ARREST — asystole. Paramedics hand over; take over compressions and run the non-shockable side of the ALS algorithm.',
    extraActions: [
      { id: 'as_confirm', name: 'Confirm asystole: leads/pads attached, gain turned up, look for P waves (no pause > 5 s)', primary: true, show: (e) => e.p.arrested && !e.did('as_confirm') },
      { id: 'as_capno', name: 'Attach waveform capnography to the airway', show: (e) => !e.did('as_capno') },
      { id: 'as_naloxone', name: 'Naloxone 400 micrograms IV', },
      { id: 'as_temp', name: 'Temperature control: monitor core temperature and prevent fever (> 37.7 °C)', show: (e) => e.did('rosc') && !e.p.arrested },
    ],
    actionStage: (e) => {
      const f = e.flags, p = e.p;
      if (p.arrested) return f.oxy ? 'Airway and oxygen in place — keep CPR going, adrenaline every 3–5 min, rhythm check every 2 min.' : 'Hypoxia is the likely cause — the airway and oxygenation are the treatment.';
      if (e.did('rosc')) return p.ventilated ? 'Post-ROSC care: titrate oxygen (SpO₂ 94–98%), MAP ≥ 65, 12-lead ECG, temperature control, critical care.' : 'ROSC — he is apnoeic and GCS 3: secure the airway and ventilate.';
      return '';
    },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (p.arrested && !f.cprInit) { f.cprInit = true; f.cpr = true; e.mark('cpr_on'); e.say('Paramedic handover: "Ten minutes of CPR, no shocks, IO in the left humerus, no drugs yet." They continue compressions while you take over.', 'info'); }
      if (!p.arrested && e.did('rosc') && !f.post) {
        f.post = true; p.contract = 0.5; p.vasoplegia = 0.7; p.effort = 0; p.gcs = 3; p.shunt = 0.16;
        if (!p.ventilated) p.assisted = true;
      }
      if (f.post && !p.ventilated && !p.assisted) p.assisted = true; // team keep bagging after ROSC
    },
    rosc(e) {
      const f = e.flags;
      if (f.cpr && e.did('adrenaline') && f.oxy) { f.rw = (f.rw || 0) + 0.1; if (f.rw > 10) { e.p.fio2 = 1; return true; } }
      return false;
    },
    onEvent(e, ev) {
      const f = e.flags, p = e.p;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'as_confirm': return { handled: true, msg: 'Leads and pads connected, gain at maximum, viewed in two leads: no P waves, no QRS — true asystole. (P waves without QRS would be P-wave asystole: consider pacing.) Non-shockable — continue CPR.', kind: 'good' };
          case 'as_capno': f.capno = true; return { handled: true, msg: p.arrested ? 'Waveform capnography: low EtCO₂ (~1.5 kPa) with compressions. A sudden rise would suggest ROSC; if there is no trace, the airway is not in the trachea.' : 'Capnography trace present — use it to target normocapnia.', kind: 'good' };
          case 'as_naloxone':
            if (p.arrested) return { handled: true, msg: 'Naloxone has no proven role during cardiac arrest — it will not restart the heart. Concentrate on oxygenation, compressions and adrenaline (RCUK: standard ALS for opioid-associated arrest).', kind: 'warn' };
            return { handled: true, msg: p.ventilated ? 'He is intubated and ventilated, so naloxone is not needed now — and could cause acute withdrawal and agitation. Ventilate and transfer to critical care.' : 'Small naloxone dose given — no change; he is still GCS 3 after a hypoxic arrest. Secure the airway.', kind: 'warn' };
          case 'as_temp': f.temp = true; return { handled: true, msg: 'Core temperature probe in; plan to prevent fever (> 37.7 °C) for at least 72 h. He is 35.6 °C — mild hypothermia needs no active rewarming now.', kind: 'good' };
          case 'bvm': case 'sga':
            if (p.arrested) { f.oxy = true; p.assisted = true; p.fio2 = 1; p.lastFio2 = 1; e.flags.airway = ev.id; return { handled: true, msg: ev.id === 'sga' ? 'i-gel inserted — continuous compressions with ventilation at 10/min, 100% oxygen. Add waveform capnography.' : 'Two-person BVM with 100% oxygen, 30:2 — good chest rise. Consider an SGA so compressions can be continuous.', kind: 'good' }; }
            break;
          case 'rsi_ketamine': case 'rsi_propofol':
            if (p.arrested) { f.oxy = true; p.ventilated = true; p.effort = 0; p.fio2 = 1; p.lastFio2 = 1; p.ventRR = 10; e.flags.airway = 'ett'; return { handled: true, msg: 'Tracheal tube passed during compressions without drugs (he has no tone) — waveform capnography confirms. Ventilate at 10/min with 100% oxygen; compressions now continuous.', kind: 'good' }; }
            break;
          case 'pacing': if (p.arrested) return { handled: true, msg: 'There are no P waves — pacing is not indicated for asystole (only for P-wave asystole or severe bradycardia).', kind: 'warn' }; break;
          case 'icu_referral': if (p.arrested) return { handled: true, msg: 'ICU registrar is coming — they will need him after ROSC.' }; break;
        }
      }
      if (ev.type === 'drug' && ev.id === 'adrenaline' && p.arrested) {
        if (ev.dose < 1000) return { msg: 'In cardiac arrest the adult dose is 1 mg (1,000 micrograms) IV/IO.', kind: 'warn', noHarm: true };
        return { msg: 'Adrenaline 1 mg IO — non-shockable rhythm: give as soon as access is available, then every 3–5 min (every other cycle).', kind: 'good', noHarm: true };
      }
      if (ev.type === 'drug' && ev.id === 'amiodarone' && p.arrested) return { harm: 'Amiodarone given in asystole (it is only for shock-refractory VF/pVT)' };
      if (ev.type === 'drug' && ev.id === 'atropine' && p.arrested) return { msg: 'Atropine is no longer recommended for asystole or PEA.', kind: 'warn' };
      if (ev.type === 'inv' && ev.id === 'ecg' && !p.arrested && e.did('rosc')) f.ecgPost = true;
    },
    exam: (e) => ({
      A: e.p.ventilated ? `Tracheal tube in situ${e.flags.capno ? ', capnography trace' : ''}.` : e.flags.airway === 'sga' ? 'i-gel in situ.' : 'Unprotected airway; vomit in the mouth (suctioned).',
      B: e.p.arrested ? 'Apnoeic. Bilateral chest rise with ventilation; coarse crackles at the right base (aspiration).' : `RR ${e.p.rr} (${e.p.ventilated ? 'ventilated' : 'bagged'}), SpO₂ ${e.p.spo2}%. Crackles right base.`,
      C: e.p.arrested ? 'No central pulse. Humeral IO in situ.' : `HR ${e.p.hr}, BP ${bp(e)}. Cool peripheries.`,
      D: `GCS 3. Pupils ${e.p.arrested ? '5 mm, sluggish' : '2 mm, equal'}. Capillary glucose 6.1.`,
      E: `T ${e.p.temp.toFixed(1)} °C. Track marks in both antecubital fossae. No signs of trauma.`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Paracetamol / salicylate', 'Not detected'], ['CK', '640 U/L']] }), gas: true,
      ecg: (e) => (e.p.arrested ? { note: 'asystole.' } : { note: 'post-ROSC sinus tachycardia; no ST elevation — a primary coronary cause is unlikely.' }),
      cxr: (e) => (e.p.arrested ? { media: null, report: 'Not appropriate during the arrest.' } : { media: 'cxr_rll', report: 'Tracheal tube 4 cm above the carina. Right lower zone consolidation — likely aspiration.' }),
      ct: [{ label: 'CT head (post-ROSC)', media: null, report: (e) => (e.p.arrested ? 'He is in cardiac arrest — CT is not possible.' : 'No haemorrhage or mass. Early loss of grey–white differentiation cannot be excluded.') }],
      pocus: [{ label: 'Subcostal (during pulse check, < 10 s)', media: 'us_plax_poor', report: (e) => (e.p.arrested ? 'No cardiac activity. No pericardial effusion. RV not dilated.' : 'Moderately impaired LV contraction (post-arrest stunning).') }, { label: 'Lungs', media: 'us_sliding', report: 'Bilateral lung sliding — no pneumothorax.' }],
    },
    critical: [
      { text: 'Continuous high-quality CPR', check: (e) => e.did('cpr_on') },
      { text: 'Confirm asystole (leads, gain, P waves) without a long pause', check: (e) => e.did('as_confirm') },
      { text: 'Adrenaline 1 mg IV/IO as soon as possible', check: (e) => e.did('adrenaline') },
      { text: 'Airway and 100% oxygen during CPR (hypoxia is the cause)', check: (e) => !!e.flags.oxy },
      { text: 'Waveform capnography', check: (e) => e.did('as_capno') },
      { text: 'After ROSC: tracheal intubation and ventilation', check: (e) => e.did('rosc') && e.p.ventilated },
      { text: 'After ROSC: titrate oxygen to SpO₂ 94–98%', check: (e) => e.did('rosc') && e.p.ventilated && e.p.fio2 < 0.9 },
      { text: 'After ROSC: 12-lead ECG', check: (e) => !!e.flags.ecgPost },
      { text: 'Temperature control and critical care referral', check: (e) => e.did('as_temp') && e.did('icu_referral') },
    ],
    targets: { map: 65, spo2: 94, spo2Max: 98 },
    hint: { steps: [
      { t: 'Opioid toxicity → respiratory depression → apnoea', kind: 'cause', rx: 'Airway + 100% oxygen' },
      { t: 'Severe hypoxaemia → bradycardia → asystole', rx: 'CPR, adrenaline 1 mg ASAP (non-shockable)' },
      { t: 'The heart restarts only once oxygenated blood reaches the coronaries', rx: 'Ventilate, high-quality CPR, capnography' },
      { t: 'ROSC: post-arrest myocardial stunning, aspiration, hypoxic brain injury', rx: 'SpO₂ 94–98%, MAP ≥ 65, normocapnia, temperature control' },
      { t: 'Hypoxic brain injury', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Asystole is non-shockable: CPR 30:2, adrenaline 1 mg IV/IO as soon as possible, then every 3–5 min; rhythm check every 2 min. Do not shock — and if you cannot tell fine VF from asystole, continue CPR rather than shocking.',
        'Confirm asystole quickly (leads attached, gain up, two leads) and look for P waves: P-wave asystole may respond to pacing.',
        'In hypoxic arrest (drowning, asthma, airway obstruction, opioids) oxygenation is the treatment: ventilate with 100% oxygen, use an SGA or tracheal tube, and confirm with waveform capnography.',
        'Opioid-associated arrest: standard ALS. Naloxone is not part of the arrest algorithm; it can help in respiratory arrest with a pulse.',
        'Post-ROSC (RCUK 2025): SpO₂ 94–98% (avoid hyperoxia), normocapnia, MAP ≥ 65 mmHg, 12-lead ECG, prevent fever (> 37.7 °C) for at least 72 h, and critical care.',
        'Asystole after a prolonged, unwitnessed hypoxic arrest has a poor prognosis. Decisions to stop resuscitation are made by the team leader with the team, considering the cause, duration and any known wishes.',
      ],
      refs: [R + 'Adult advanced life support', R + 'Special circumstances (hypoxia; opioid toxicity)', R + 'Post-resuscitation care'],
    },
  });

  // =====================================================================
  // B2. Airway trauma — maxillofacial injury with airway haemorrhage
  // =====================================================================
  add({
    id: 'em-facial-trauma', title: 'Facial injuries with a bleeding airway', field: 'EM', shock: null, category: 'Airway', difficulty: 3, setting: 'ed',
    eblExpected: 'Midface (Le Fort) fractures can bleed 500 mL–1 L or more from the maxillary and ethmoidal vessels, much of it swallowed or aspirated.',
    bloodLoss: 'visible', bloodLossNote: 'pouring from the nose and mouth — some is swallowed',
    stem: 'Pre-alert: 28-year-old man struck repeatedly in the face with a baseball bat. GCS 12, gurgling noisy breathing, heavy bleeding from the nose and mouth, SpO₂ 95% on a non-rebreathe mask and falling. Collar on. He keeps trying to sit up and spit blood.',
    patient: { age: 28, sex: 'M', weight: 80, vol: 0.84, bleed: 0.0006, hb: 128, shunt: 0.16, effort: 0.85, fio2: 0.8, rrBase: 26, hrBase: 88, gcs: 12, lactate: 2.6, look: { collar: true, wound: true, sweaty: true, facialOedema: true } },
    extraActions: [
      { id: 'ft_suction', name: 'Suction the mouth and pharynx (two large-bore Yankauer suckers)', repeat: true, primary: true },
      { id: 'ft_sit', name: 'Let him sit up and lean forward (manual in-line stabilisation)', show: (e) => !e.p.ventilated && !e.flags.sit },
      { id: 'ft_npa', name: 'Insert a nasopharyngeal airway', show: (e) => !e.p.ventilated },
      { id: 'ft_plan', name: 'Airway plan before RSI: most experienced operator, MILS, VL + bougie, two suckers, cricothyroid membrane marked and scalpel set open (double set-up)', primary: true, show: (e) => !e.p.ventilated && !e.did('ft_plan') },
      { id: 'ft_pack', name: 'Control facial bleeding: nasal balloon tamponade + bite blocks', show: (e) => !e.flags.packed },
      { id: 'ft_maxfax', name: 'Refer to the maxillofacial surgeons' },
    ],
    actionStage: (e) => { const f = e.flags, p = e.p; if (!p.ventilated) return f.failed ? 'Failed intubation and he cannot be oxygenated — CICO.' : 'Blood is filling the airway. Keep it clear, then secure it definitively.'; if (!f.packed) return 'Airway secured — now stop the facial bleeding.'; return ''; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (!p.ventilated) {
        const since = e.t - (f.suctT == null ? -999 : f.suctT);
        const soil = since < 25 ? 0.0008 : (f.sit ? 0.0022 : 0.0045);
        f.soil = clamp((f.soil == null ? 0.2 : f.soil) + soil * dt, 0, 0.6);
        if (!f.failed) p.gcs = Math.max(7, 12 - Math.floor(e.t / 40));
        p.shunt = 0.08 + f.soil;
        p.effort = f.failed ? 0 : clamp(1 - f.soil * 0.9 - (12 - p.gcs) * 0.06, 0.25, 1);
      } else { p.shunt = toward(p.shunt, 0.1, 0.02, dt); }
      if (f.packed) p.bleed = toward(p.bleed, 0.00003, 0.08, dt);
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags, lv = e.level;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'ft_suction': f.suctT = e.t; f.soil = Math.max(0.05, (f.soil == null ? 0.2 : f.soil) - 0.15); return { handled: true, msg: p.ventilated ? 'Oropharynx suctioned around the tube — blood still trickling from the nose.' : 'Large clots and blood suctioned from the mouth and pharynx — breathing quieter, but it is filling again.', kind: 'good' };
          case 'ft_sit': f.sit = true; return { handled: true, msg: 'He sits forward with manual in-line stabilisation and spits blood out — the airway is easier to keep clear for now. This buys time; it is not a definitive airway.', kind: 'good' };
          case 'npa': case 'ft_npa': return { handled: true, harm: 'Nasopharyngeal airway with midface fractures — risk of passing through a skull-base fracture', msg: 'The NPA meets resistance and fresh blood pours from the nostril — removed.' };
          case 'ft_plan': return { handled: true, msg: 'Plan briefed: consultant at the head; MILS with the collar front open; VL with bougie, two suckers, ketamine + rocuronium; cricothyroid membrane marked; scalpel, bougie and size 6.0 tube open. Plan B if the view is poor: one more attempt then front of neck.', kind: 'good' };
          case 'ft_pack':
            if (!p.ventilated) return { handled: true, msg: 'Nasal packing in an unprotected, bleeding airway will push blood and clot into the pharynx — secure the airway first.', kind: 'warn' };
            f.packed = true; return { handled: true, msg: 'Bilateral nasal balloon catheters inflated, bite blocks inserted to splint the maxilla — bleeding slowing.', kind: 'good' };
          case 'ft_maxfax': return { handled: true, msg: 'Maxillofacial registrar: Le Fort II/III and bilateral mandibular fractures — will see in resus and plan theatre once the patient is stable.', kind: 'good' };
          case 'airway_manoeuvre': return { handled: true, msg: 'Jaw thrust (no head tilt, MILS) — limited benefit: the mandible is fractured on both sides. Avoid nasal adjuncts.', kind: 'info' };
          case 'bvm': if (!p.ventilated) return { handled: true, msg: 'No mask seal — the midface is mobile and blood pours around the mask. Bag-mask ventilation is ineffective.', kind: 'bad' }; break;
          case 'sga': if (!p.ventilated) return { handled: true, msg: 'An SGA will not seal over a disrupted, bleeding pharynx — no capnography trace. Removed.', kind: 'bad' }; break;
          case 'ngt': return { handled: true, harm: 'Nasogastric tube in a midface fracture — use the orogastric route', msg: 'Tube removed — pass an orogastric tube instead.' };
          case 'rsi_ketamine': case 'rsi_propofol': {
            if (p.ventilated) return null;
            const harm = !e.did('ft_plan') && lv !== 'junior' ? 'RSI in a predicted difficult, bleeding airway without a plan for failure (front of neck not prepared)' : null;
            if (lv === 'consultant' && !f.triedOnce) {
              f.triedOnce = true; f.failed = true; p.effort = 0; e.flags.paralysed = true; p.airwayPatent = false;
              return { handled: true, harm, msg: `${ev.id === 'rsi_ketamine' ? 'Ketamine' : 'Propofol'} + rocuronium. VL: the pharynx fills with blood faster than two suckers can clear it — no view of the cords. Second look with the bougie: grade 4. SpO₂ falling, and the mask will not seal: CAN'T INTUBATE, CAN'T OXYGENATE.`, kind: 'bad' };
            }
            return harm ? { harm } : null;
          }
          case 'fona': f.failed = false; p.airwayPatent = true; e.flags.paralysed = true; return null;
        }
      }
      if (ev.type === 'inv' && ev.id === 'ct' && !p.ventilated) return { harm: 'CT before securing an unstable, bleeding airway' };
      if (ev.type === 'drug' && ev.id === 'txa') return { msg: 'TXA 1 g IV (CRASH-2), then 1 g over 8 h.', kind: 'good' };
      return crystalHarm(e, ev, 1500);
    },
    exam: (e) => ({
      A: e.p.ventilated ? `${e.flags.airway === 'fona' ? 'Surgical cricothyroidotomy' : 'Tracheal tube'} in situ; capnography trace.${e.flags.packed ? ' Nasal balloons and bite blocks in.' : ' Blood welling up around the tube.'}` : 'Gurgling; blood and clot filling the mouth. Mobile midface; step deformity and mobility of the mandible on both sides. Trismus.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. Coarse crackles bilaterally (aspirated blood).`,
      C: `HR ${e.p.hr}, BP ${bp(e)}. ${e.flags.packed ? 'Facial bleeding slowing.' : 'Brisk bleeding from both nostrils and the mouth.'}`,
      D: e.p.ventilated ? 'Sedated and paralysed.' : `GCS ${e.p.gcs} (E3 V3 M6 → falling). Pupils equal; periorbital swelling makes them hard to see.`,
      E: 'Bilateral periorbital haematomas, dish-face deformity, CSF-tinged fluid from the nose (possible skull-base fracture). Scalp laceration.',
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Group & save', 'Sent'], ['Alcohol', '18 mmol/L']] }), gas: true, ecg: {},
      cxr: { media: null, report: 'Patchy bilateral airspace shadowing — aspirated blood. No pneumothorax.' },
      ct: [{ label: 'CT head, face and cervical spine', media: null, report: 'Le Fort II fracture on the left and Le Fort III on the right; bilateral mandibular body fractures; anterior skull-base fracture. Small frontal contusion; no extradural or subdural haematoma. Cervical spine: no fracture.' }],
      pocus: [{ label: 'eFAST', media: 'us_morison_neg', report: 'No free fluid; lung sliding both sides; no pericardial effusion.' }],
    },
    critical: [
      { text: 'Clear the airway with suction', check: (e) => e.did('ft_suction') },
      { text: 'Plan for failure before RSI (front of neck prepared)', check: (e) => e.did('ft_plan') },
      { text: 'Definitive airway (RSI with MILS, or front of neck access)', check: (e) => e.p.ventilated },
      { text: 'Tranexamic acid 1 g', check: (e) => e.did('txa') },
      { text: 'Control facial bleeding after the airway is secured (nasal tamponade, bite blocks)', check: (e) => !!e.flags.packed },
      { text: 'Maxillofacial referral', check: (e) => e.did('ft_maxfax') },
    ],
    targets: { map: 65, spo2: 94 },
    hint: { steps: [
      { t: 'Midface and bilateral mandibular fractures', kind: 'cause' },
      { t: 'Loss of the bony support of the tongue and pharynx + brisk bleeding', rx: 'Sit forward, suction' },
      { t: 'Blood is aspirated → shunt → hypoxaemia; GCS falling', rx: 'Early definitive airway (RSI with double set-up)' },
      { t: 'Mask ventilation and SGAs fail on a disrupted, bleeding face', rx: 'Front of neck access if CICO' },
      { t: 'Hypoxic arrest', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Maxillofacial trauma threatens the airway through bleeding, loss of bony support (bilateral mandible fractures let the tongue fall back) and swelling. A conscious patient may protect his own airway better sitting forward — allow it, with in-line stabilisation.',
        'Secure the airway early, before the GCS falls further: RSI by the most experienced operator, with MILS, video laryngoscope, bougie, two suckers, and the front of neck identified and the kit open (double set-up).',
        'Bag-mask ventilation and SGAs are unreliable with a mobile midface and heavy bleeding. If you cannot intubate or oxygenate, go straight to scalpel–bougie–tube cricothyroidotomy (DAS 2025).',
        'Avoid nasal airways and nasogastric tubes with midface fractures or signs of a skull-base fracture.',
        'Control bleeding once the airway is safe: nasal balloon tamponade, bite blocks, TXA; IR embolisation or theatre for refractory bleeding. Expect a cervical spine and brain injury in the same patient.',
      ],
      refs: [TRAUMA, 'Difficult Airway Society 2025: unanticipated difficult tracheal intubation in adults / CICO', 'Association of Anaesthetists: Safer prehospital anaesthesia (2026)', ATLS],
    },
  });

  // =====================================================================
  // B3. Open pneumothorax
  // =====================================================================
  add({
    id: 'em-open-ptx', title: 'Sucking chest wound', field: 'EM', shock: 'Obstructive', difficulty: 2, setting: 'ed',
    stem: '31-year-old farm worker fell from a trailer onto a metal fence post, which went into the right side of his chest; colleagues pulled him off it. A 4 cm wound in the right mid-axillary line bubbles and sucks with each breath. The paramedic is holding a gloved hand over it. He is breathless, sweaty and frightened.',
    patient: { age: 31, sex: 'M', weight: 78, vol: 0.86, bleed: 0.0002, shunt: 0.42, deadspace: 0.22, effort: 0.6, rrBase: 32, hrBase: 96, lactate: 2.4, look: { sweaty: true, wound: true } },
    extraActions: [
      { id: 'op_vent_seal', name: 'Cover the wound with a vented chest seal', primary: true, show: (e) => !e.flags.seal },
      { id: 'op_three', name: 'Cover the wound with an occlusive dressing taped on three sides', show: (e) => !e.flags.seal },
      { id: 'op_occlusive', name: 'Cover the wound with an occlusive dressing taped on all four sides (unvented)', show: (e) => !e.flags.seal },
      { id: 'op_burp', name: '"Burp" the seal — lift one edge to let air out', show: (e) => !!e.flags.seal && !e.did('chest_drain') },
      { id: 'op_drain_wound', name: 'Insert the chest drain through the wound', show: (e) => !e.did('chest_drain') && !e.did('op_drain_wound') },
    ],
    actionStage: (e) => { const f = e.flags; if (!f.seal) return 'Air is being sucked in through the wound rather than the trachea — cover it.'; if (!e.did('chest_drain')) return f.tension ? 'Signs of TENSION developing under the seal.' : 'Wound covered — the lung is still collapsed; needs a chest drain.'; return ''; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      const drain = e.did('chest_drain');
      if (!f.seal) { p.shunt = toward(p.shunt, drain ? 0.2 : Math.min(0.5, 0.42 + e.t * 0.0004), 0.05, dt); p.effort = 0.6; p.deadspace = 0.22; }
      else { p.effort = 1; p.deadspace = 0.13; p.shunt = toward(p.shunt, drain ? 0.05 : 0.18, 0.05, dt); }
      // A fully occluded wound over a leaking lung (or a clotted vent) lets tension build.
      if (f.seal && (f.seal === 'four' || f.clog) && !drain) { f.tension = true; p.obstruct = Math.min(0.75, p.obstruct + 0.006 * dt); p.shunt = Math.min(0.4, p.shunt + 0.002 * dt); }
      else p.obstruct = toward(p.obstruct, 0, 0.2, dt);
      if (drain || p.obstruct < 0.05) f.tension = false;
      p.look.trachea = p.obstruct > 0.3;
      p.cvpExtra = p.obstruct * 6;
      if (f.surg) p.bleed = toward(p.bleed, 0, 0.05, dt);
    },
    complication(e) {
      if (e.did('chest_drain') || e.flags.seal !== 'vent') return false;
      e.flags.clog = true; e.say('Increasingly breathless again, HR rising. The chest seal\'s valve is packed with clotted blood and no longer venting.', 'bad'); return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'op_vent_seal': f.seal = 'vent'; return { handled: true, msg: 'Skin wiped dry, vented chest seal applied at the end of expiration. The sucking noise stops; air escapes through the valve on expiration. Breathing easier.', kind: 'good' };
          case 'op_three': f.seal = 'three'; return { handled: true, msg: 'Occlusive dressing taped on three sides — it acts as a flutter valve. Works, but blood can glue the free edge down; a vented seal is more reliable.', kind: 'good' };
          case 'op_occlusive': f.seal = 'four'; return { handled: true, msg: 'Wound fully sealed. The sucking stops — but the injured lung is still leaking air into the chest with nowhere to go.', kind: 'warn' };
          case 'op_burp':
            p.obstruct = Math.max(0, p.obstruct - 0.5); f.clog = false;
            if (f.seal === 'four') f.seal = 'three';
            return { handled: true, msg: 'Edge of the seal lifted — a rush of air, then resealed. Haemodynamics improve. He needs a chest drain.', kind: 'good' };
          case 'op_drain_wound': return { handled: true, harm: 'Chest drain through the traumatic wound — insert it through a separate incision in the safe triangle', msg: 'The drain tracks into the chest wall muscle — removed. Use a fresh incision away from the wound.' };
          case 'chest_drain':
            f.tension = false;
            return { handled: true, msg: `Chest drain through a separate incision in the right safe triangle, on an underwater seal: air bubbling, 250 mL of blood, lung re-expanding.${f.seal ? '' : ' The wound is still open — air is still entering through it; cover it.'}`, kind: 'good' };
          case 'needle_decompression': case 'thoracostomy':
            if (p.obstruct > 0.15) { p.obstruct = 0.03; f.clog = false; if (f.seal === 'four') f.seal = 'three'; return { handled: true, msg: 'Rush of air — tension relieved. Follow with a chest drain.', kind: 'good' }; }
            break;
          case 'theatre': f.surg = true; return { handled: true, msg: 'Thoracic surgeon: "Our plan is to explore, debride and close the wound in theatre, with VATS if the air leak or bleeding persists."', kind: 'good' };
        }
      }
      if (ev.type === 'drug' && ev.id === 'antibiotics') return { msg: 'Prophylactic antibiotics (local trauma policy) for a contaminated penetrating chest wound with a drain — and check tetanus status.', kind: 'good' };
      if (ev.type === 'inv' && ev.id === 'cxr' && !f.seal) return { harm: 'Chest X-ray before covering an open pneumothorax' };
    },
    exam: (e) => ({
      A: 'Patent; speaking in short phrases.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${e.flags.seal ? (e.p.obstruct > 0.25 ? 'Right side hyper-resonant and silent, trachea shifted to the LEFT, seal bulging.' : `Wound covered (${e.flags.seal === 'vent' ? 'vented seal' : e.flags.seal === 'three' ? 'three-sided dressing' : 'fully occlusive dressing'}).`) : '4 cm wound in the right 5th intercostal space, mid-axillary line: air sucked in on inspiration, bubbling blood on expiration.'} ${e.did('chest_drain') ? 'Chest drain swinging and bubbling; air entry returning on the right.' : 'Reduced air entry on the right.'}`,
      C: `HR ${e.p.hr}, BP ${bp(e)}. ${e.p.cvp > 12 ? 'Distended neck veins.' : 'JVP not raised.'}`,
      D: 'GCS 15, anxious.', E: 'Rust and soil in the wound. Tetanus status unknown.',
    }),
    inv: {
      bloods: (e) => labs(e, {}), gas: true, ecg: {},
      cxr: (e) => (e.did('chest_drain') ? { media: null, report: 'Right chest drain in a good position; lung largely re-expanded; small residual apical pneumothorax and small haemothorax.' } : { media: 'cxr_ptx_right', report: 'Large right pneumothorax with lung collapse; surgical emphysema of the right chest wall. ' + (e.p.obstruct > 0.3 ? 'Mediastinal shift to the left — TENSION.' : 'No mediastinal shift.') }),
      ct: [{ label: 'CT chest (contrast)', media: null, report: 'Right pneumothorax (drain in situ if placed), small haemothorax, laceration of the right lower lobe with contusion. No great-vessel or diaphragm injury.' }],
      pocus: [
        { label: 'Right anterior chest', media: 'us_no_sliding', report: 'No lung sliding — pneumothorax.' },
        { label: 'Right lateral chest', media: 'us_lung_point', report: 'Lung point.' },
        { label: 'Subxiphoid', media: 'us_plax_normal', report: 'No pericardial effusion.' },
      ],
    },
    critical: [
      { text: 'High-flow oxygen', check: oxygen },
      { text: 'Cover the wound: vented chest seal (or three-sided dressing)', check: (e) => !!e.flags.seal },
      { text: 'Chest drain through a separate incision', check: (e) => e.did('chest_drain') },
      { text: 'Thoracic surgical referral (wound closure)', check: (e) => !!e.flags.surg },
    ],
    targets: { map: 65, spo2: 94 },
    hint: { obstruction: 'Unvented seal + lung leak → tension', steps: [
      { t: 'Chest wall defect wider than ~2/3 of the tracheal diameter', kind: 'cause', rx: 'Vented chest seal' },
      { t: 'On inspiration air enters the pleura through the wound (less resistance than the trachea)', rx: 'Cover the wound' },
      { t: 'Lung collapses → shunt and ineffective ventilation', rx: 'Chest drain remote from the wound' },
      { t: 'If the seal blocks and the lung leaks → tension pneumothorax', rx: 'Burp the seal / decompress' },
      { t: 'Hypoxaemia and obstructive shock', kind: 'end' },
    ] },
    debrief: {
      points: [
        'An open pneumothorax ("sucking chest wound") forms when the chest wall defect is about two-thirds of the tracheal diameter or more: air then follows the path of least resistance into the pleural space.',
        'Cover it with a vented chest seal. The traditional three-sided dressing works as a flutter valve but is less reliable; a fully occlusive, unvented dressing can convert it into a tension pneumothorax if the lung is leaking.',
        'If the patient deteriorates after the wound is sealed, "burp" the seal (lift an edge) or decompress, then place a chest drain.',
        'Insert the chest drain through a separate incision in the safe triangle — never through the wound — then arrange surgical debridement and closure. Give antibiotics and check tetanus status.',
      ],
      refs: [ATLS, TRAUMA, 'BTS Guideline for pleural disease (2023)'],
    },
  });

  // =====================================================================
  // B4. Flail chest with pulmonary contusion
  // =====================================================================
  add({
    id: 'em-flail-chest', title: 'Older driver with a flail chest', field: 'EM', shock: null, category: 'Respiratory', difficulty: 3, setting: 'ed',
    stem: '72-year-old man, driver in a 40 mph side-impact collision on the driver\'s side. Severe right chest pain, short of breath, SpO₂ 90% on 15 L. Paramedics noticed part of his right chest moving inwards when he breathes in. Ex-smoker; takes apixaban for AF.',
    stableFor: 40,
    patient: { age: 72, sex: 'M', weight: 82, peepRecruit: 0.9, vol: 0.92, bleed: 0.00015, shunt: 0.2, effort: 0.65, rrBase: 30, hrBase: 92, fio2: 0.8, lactate: 2.2, coag: 0.3, look: { sweaty: true } },
    extraActions: [
      { id: 'fc_block', name: 'Regional analgesia: serratus anterior or erector spinae plane catheter (anaesthetist)', show: (e) => !e.flags.blockAt },
      { id: 'fc_cpap', name: 'CPAP / non-invasive ventilation (alert, cooperative, pain controlled)', show: (e) => !e.p.ventilated && !e.flags.cpap },
      { id: 'fc_fix', name: 'Refer to thoracic surgeons for surgical rib fixation' },
    ],
    actionStage: (e) => { const f = e.flags, p = e.p; if (p.ventilated && !e.did('chest_drain')) return 'Positive-pressure ventilation with an occult pneumothorax — watch for tension.'; if ((f.painNow || 0) > 0.5) return 'He cannot breathe deeply or cough because of the pain.'; return ''; },
    init(e) { e.flags.cont = 0.24; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      // Pulmonary contusion evolves over the first hours (compressed here); excess fluid worsens it.
      f.cont = Math.min(0.4 + (f.overload || 0), f.cont + 0.0011 * dt);
      if (f.blockAt && e.t >= f.blockAt && !f.block) { f.block = true; e.say(`Anaesthetist has placed a right ${e.level === 'junior' ? 'serratus anterior plane' : 'erector spinae plane'} catheter with a levobupivacaine infusion (epidural avoided: apixaban). Pain much better — he can take a deep breath and cough.`, 'good'); }
      const an = e.E('morphine') + e.E('fentanyl') + e.E('ketamine');
      f.painNow = clamp(1 - Math.min(0.45, an * 6) - (f.block ? 0.5 : 0) - (e.did('paracetamol') ? 0.08 : 0), 0, 1);
      if (!p.ventilated) {
        p.shunt = f.cont + 0.16 * f.painNow - (f.cpap ? 0.17 : e.flags.hfno ? 0.13 : 0);
        p.effort = clamp((1 - 0.4 * f.painNow) * (f.tired ? 0.45 : 1), 0.2, 1);
        if (f.cpap) { p.fio2 = Math.max(p.fio2, 0.6); }
      } else {
        p.shunt = f.cont * 0.8;
        if (!e.did('chest_drain') && !f.decomp) { f.ptxT = (f.ptxT || 0) + dt; if (f.ptxT > 12) { p.obstruct = Math.min(0.7, p.obstruct + 0.005 * dt); if (!f.tSaid) { f.tSaid = true; e.say('Airway pressures climbing, SpO₂ and BP falling, right chest silent — the small pneumothorax is under tension with positive-pressure ventilation.', 'bad'); } } }
      }
      if (e.did('chest_drain') || f.decomp) p.obstruct = toward(p.obstruct, 0, 0.2, dt);
      p.look.trachea = p.obstruct > 0.3;
      p.hrBase = 82 + 18 * f.painNow;
    },
    complication(e) {
      if (e.p.ventilated) return false;
      e.flags.tired = true; e.say('He is tiring: RR 38 and shallow, drowsy, PaCO₂ rising despite treatment.', 'bad'); return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'fc_block':
            if (f.blockAt) return { handled: true, msg: 'The anaesthetist is already on the way.' };
            f.blockAt = e.t + 25; return { handled: true, msg: 'Anaesthetist bleeped for a regional block — coming with the ultrasound machine (~25 s). Keep titrating IV analgesia meanwhile.', kind: 'good' };
          case 'fc_cpap':
            if ((f.painNow == null ? 1 : f.painNow) > 0.55) return { handled: true, msg: 'He cannot tolerate the mask — he is in too much pain to breathe with it. Treat the pain first.', kind: 'warn' };
            f.cpap = true; return { handled: true, msg: 'CPAP 7.5 cmH₂O, FiO₂ 0.6 — recruiting collapsed lung and splinting the flail segment. Watch closely: a pneumothorax can become a tension under positive pressure.', kind: 'good' };
          case 'fc_fix': return { handled: true, msg: 'Thoracic surgeons will consider surgical stabilisation of the flail segment (ideally within 72 h) once the CT is reviewed.', kind: 'good' };
          case 'rsi_ketamine': case 'rsi_propofol':
            if (!p.ventilated) return { msg: e.did('chest_drain') ? 'Intubated and ventilated — internal pneumatic stabilisation of the flail segment. Use PEEP (8–10 cmH₂O) to recruit the contused lung; lung-protective tidal volumes.' : 'Intubated and ventilated (use PEEP 8–10 cmH₂O to recruit the contused lung). He has a small right pneumothorax — it needs a chest drain now that he is on positive pressure.', kind: e.did('chest_drain') ? 'good' : 'warn' };
            break;
          case 'chest_drain':
            f.drain = true; return { handled: true, msg: 'Right chest drain (safe triangle): air bubbling and 300 mL of blood — small haemopneumothorax drained.', kind: 'good' };
          case 'needle_decompression': case 'thoracostomy':
            if (p.obstruct > 0.15) { f.decomp = true; return { handled: true, msg: 'Rush of air — tension relieved. Follow with a chest drain.', kind: 'good' }; }
            break;
        }
      }
      if (ev.type === 'fluid' && /^(crystalloid|colloid)$/.test(ev.kind) && (e.fluidIn.crystalloid + e.fluidIn.colloid) > 1500 && !f.over) { f.over = true; f.overload = 0.06; return { harm: 'Excess IV fluid with pulmonary contusion (pulmonary oedema risk)' }; }
      if (ev.type === 'drug' && (ev.id === 'morphine' || ev.id === 'fentanyl')) return { msg: 'IV opioid titrated in small increments — watch for respiratory depression in an older man.', kind: 'info' };
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Intubated.' : 'Patent; speaking in short sentences.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${e.p.obstruct > 0.25 ? 'Right chest silent and hyper-resonant; trachea to the LEFT.' : `Right anterolateral segment moving paradoxically${e.p.ventilated ? ' (now splinted by positive pressure)' : ''}; crepitus; reduced air entry and crackles right base.`} ${e.flags.painNow > 0.5 ? 'Shallow, splinted breathing; weak cough.' : 'Breathing deeper with analgesia.'}`,
      C: `HR ${e.p.hr} (irregular, AF), BP ${bp(e)}.`,
      D: e.p.ventilated ? 'Sedated.' : `GCS ${e.flags.tired ? 13 : 15}. ${e.flags.painNow > 0.5 ? 'Pain 9/10.' : 'Pain 3/10.'}`,
      E: 'Seatbelt bruising over the right chest. No abdominal tenderness. Moving all limbs.',
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Apixaban level (anti-Xa)', '142 ng/mL'], ['Group & save', 'Sent']] }), gas: true, ecg: { note: 'AF, rate controlled.' },
      cxr: { media: null, report: 'Multiple displaced right rib fractures (4th–8th); patchy right mid/lower zone opacification (contusion). A small pneumothorax is easily missed on a supine film.' },
      ct: [{ label: 'CT chest/abdomen (trauma)', media: null, report: 'Right ribs 4–8 fractured anteriorly and posteriorly — flail segment. Right lung contusion (middle and lower lobes). Small anterior right pneumothorax and small haemothorax. No solid organ injury.' }],
      pocus: [{ label: 'Right anterior chest', media: 'us_lung_point', report: 'Lung point anteriorly — small pneumothorax.' }, { label: 'Right base', media: 'us_blines', report: 'B-lines and a small effusion — contusion and haemothorax.' }],
    },
    critical: [
      { text: 'High-flow oxygen', check: oxygen },
      { text: 'IV analgesia (opioid titrated) ± paracetamol', check: (e) => any(e, 'morphine', 'fentanyl', 'ketamine') },
      { text: 'Early regional analgesia (plane block catheter or epidural)', check: (e) => !!e.flags.block || e.p.ventilated },
      { text: 'CT chest to define the injuries', check: (e) => e.did('inv_ct') },
      { text: 'Respiratory support (CPAP/HFNO, or intubation if failing)', check: (e) => !!e.flags.cpap || e.did('hfno') || e.p.ventilated },
      { text: 'Chest drain before or with positive-pressure ventilation', check: (e) => e.did('chest_drain'), skip: (e) => !e.p.ventilated && !e.flags.cpap },
      { text: 'Critical care referral', check: (e) => e.did('icu_referral') },
    ],
    targets: { map: 65, spo2: 94 },
    hint: { steps: [
      { t: '≥ 3 adjacent ribs each broken in two places → flail segment', kind: 'cause' },
      { t: 'Pain → shallow breathing, poor cough → atelectasis', rx: 'Multimodal analgesia + early regional block' },
      { t: 'The underlying pulmonary contusion is the main cause of hypoxaemia — and worsens over hours', rx: 'CPAP/HFNO; avoid fluid overload' },
      { t: 'Positive pressure can turn an occult pneumothorax into a tension', rx: 'Chest drain before or with ventilation' },
      { t: 'Respiratory failure', rx: 'Intubate and ventilate', kind: 'end' },
    ] },
    debrief: {
      points: [
        'A flail segment (≥ 3 adjacent ribs each fractured in two places) moves paradoxically. The hypoxaemia comes mainly from the underlying pulmonary contusion and from pain-limited breathing, not from the flail movement itself.',
        'Older patients with multiple rib fractures do badly (pneumonia, respiratory failure). Give multimodal analgesia early and refer early for regional analgesia (erector spinae or serratus anterior catheter, paravertebral, or thoracic epidural if not anticoagulated).',
        'Oxygen, then CPAP or HFNO in an alert, cooperative patient with good analgesia. Intubate if he is tiring or hypoxaemia persists.',
        'Before (or with) positive-pressure ventilation, drain any pneumothorax — even a small one on CT can become a tension.',
        'Avoid fluid overload: it worsens pulmonary contusion. Refer to critical care and consider surgical rib fixation for flail chest (NICE IPG361).',
      ],
      refs: [TRAUMA, 'NICE IPG361: Insertion of metal rib reinforcements to stabilise a flail chest wall (2010)', 'BJA Education: Anaesthetic and surgical management of rib fractures (2020)', ATLS],
    },
  });

  // =====================================================================
  // B5. Blunt splenic injury (adult)
  // =====================================================================
  add({
    id: 'em-splenic', title: 'Left upper quadrant pain after a bike crash', field: 'EM', shock: 'Hypovolaemic (haemorrhagic)', difficulty: 2, setting: 'ed',
    eblExpected: 'A high-grade splenic laceration commonly produces a 1–2 L haemoperitoneum; FAST shows it as fluid in the left upper quadrant and Morison\'s pouch.',
    stem: '23-year-old mountain biker went over the handlebars and hit the left side of his chest and abdomen on a tree stump 90 minutes ago. Now left upper abdominal pain and left shoulder-tip pain. Pale and sweaty, HR 128, BP 92/60.',
    ill: { hr: 32, on: (e) => (0.95 - e.p.vol) / 0.27 }, // tachycardia of shock: settles as volume is replaced
    patient: { age: 23, sex: 'M', weight: 75, vol: 0.68, bleed: 0.0014, hb: 112, coag: 0.15, lactate: 3.6, hrBase: 78, rrBase: 22, look: { sweaty: true } },
    extraActions: [{ id: 'sp_ir', name: 'Interventional radiology: splenic artery embolisation' }],
    actionStage: (e) => (e.flags.ctrlAt && e.t < e.flags.ctrlAt ? 'Haemorrhage control under way — keep resuscitating with blood.' : ''),
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (f.ctrlAt && e.t >= f.ctrlAt && !f.ctrl) { f.ctrl = true; e.say(f.how === 'ir' ? 'IR: active extravasation from the splenic hilum — coiled; bleeding controlled, spleen preserved.' : 'Laparotomy: shattered lower pole of the spleen — splenectomy. Bleeding controlled.', 'good'); }
      if (f.ctrl) p.bleed = toward(p.bleed, 0, 0.1, dt);
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action' && ev.id === 'sp_ir') {
        if (f.ctrlAt) return { handled: true, msg: 'Haemorrhage control is already under way.' };
        if (p.map < 58) return { handled: true, msg: 'Interventional radiologist: "He is not responding to blood — he needs a laparotomy, not angiography."', kind: 'warn' };
        f.ctrlAt = e.t + 45; f.how = 'ir'; return { handled: true, msg: 'IR accept: he is responding to transfusion — to the angio suite with the trauma team (continue blood en route).', kind: 'good' };
      }
      if (ev.type === 'action' && ev.id === 'theatre') {
        if (f.ctrlAt) return { handled: true, msg: 'Haemorrhage control is already under way.' };
        f.ctrlAt = e.t + 40; f.how = 'lap'; return { handled: true, msg: 'General surgeon: "Our plan is a trauma laparotomy now. Straight to theatre, with the anaesthetist and blood with him."', kind: 'good' };
      }
      if (ev.type === 'inv' && ev.id === 'ct' && p.map < 60) return { harm: 'CT with haemodynamic instability — a non-responder needs theatre' };
      if (ev.type === 'inv' && ev.id === 'pocus') f.fast = true;
      if (ev.type === 'drug' && ev.id === 'txa') return { msg: 'TXA 1 g IV over 10 min (within 3 h of injury), then 1 g over 8 h.', kind: 'good' };
      return pressorHarm(e, ev) || crystalHarm(e, ev);
    },
    exam: ex({
      B: 'Tender left lower ribs; air entry equal.',
      C: (e) => `${e.p.map < 60 ? 'Cool, pale, CRT 4 s.' : 'Peripheries warming.'} Abdomen: left upper quadrant tenderness with guarding; mildly distended.`,
      D: 'GCS 15, anxious.', E: 'Abrasion and bruising over the left lower ribs and left upper quadrant (handlebar/stump imprint). No other injuries.',
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Group & crossmatch', 'O RhD positive — 4 units crossmatched']] }), gas: true, ecg: {},
      cxr: { media: null, report: 'Undisplaced fractures of left ribs 9 and 10. No pneumothorax.' },
      ct: [{ label: 'CT chest/abdomen/pelvis (contrast)', media: null, report: 'AAST grade IV splenic laceration involving the hilum with active arterial contrast extravasation; moderate haemoperitoneum. Left 9th–10th rib fractures. No other solid organ or hollow viscus injury.' }],
      pocus: [
        { label: 'FAST: LUQ (splenorenal)', media: 'us_fast_pos', report: 'Free fluid around the spleen and in the splenorenal recess.' },
        { label: 'FAST: RUQ (Morison\'s)', media: 'us_morison_neg', report: 'Thin rim of free fluid.' },
        { label: 'FAST: pelvis', media: 'us_pelvis_fluid', report: 'Free fluid behind the bladder.' },
        { label: 'eFAST: lungs', media: 'us_sliding', report: 'Lung sliding present both sides.' },
      ],
    },
    critical: [
      { text: 'FAST / eFAST', check: (e) => e.did('inv_pocus') },
      { text: 'Major haemorrhage protocol activated', check: (e) => e.did('mhp') },
      { text: 'Tranexamic acid 1 g', check: (e) => e.did('txa') },
      { text: 'Blood products: ≥ 2 units red cells + FFP', check: (e) => e.fluidIn.rbc >= 560 && e.fluidIn.ffp >= 270 },
      { text: 'Haemorrhage control (embolisation if responding, laparotomy if not)', check: (e) => !!e.flags.ctrlAt },
      { text: 'Bleeding controlled', check: (e) => !!e.flags.ctrl },
    ],
    targets: { map: 65, spo2: 94 },
    hint: { steps: [
      { t: 'Blunt left upper quadrant impact', kind: 'cause' },
      { t: 'Splenic laceration → haemoperitoneum (Kehr\'s sign: left shoulder-tip pain)', rx: 'FAST' },
      { t: 'Hypovolaemia → tachycardia → falling BP', rx: 'MHP, blood 1:1, TXA, limit crystalloid' },
      { t: 'Response to blood decides the route', rx: 'Responder: CT ± embolisation · Non-responder: laparotomy' },
      { t: 'Haemorrhagic shock', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Splenic injury: left upper quadrant pain, lower left rib fractures, left shoulder-tip pain (Kehr\'s sign) and haemodynamic instability. FAST finds free fluid quickly; a negative FAST does not exclude it.',
        'Resuscitate with blood products early (1:1 red cells:FFP), TXA within 3 h, and restrictive volume resuscitation (permissive hypotension) until bleeding is controlled.',
        'Response to resuscitation decides the next step: non-responders go to theatre for laparotomy; responders can have CT, and contrast extravasation is treated with angioembolisation (WSES). Never send an unstable patient to CT.',
        'After splenectomy (or major embolisation): pneumococcal, Hib/MenC, MenACWY and MenB vaccines, annual influenza vaccine and lifelong antibiotic advice (UKHSA Green Book, chapter 7).',
      ],
      refs: [TRAUMA, MH, 'WSES: Splenic trauma — classification and guidelines for adult and paediatric patients (2017)', 'UKHSA Green Book chapter 7: Immunisation of individuals with underlying medical conditions', 'CRASH-2 trial (Lancet 2010)'],
    },
  });

  // =====================================================================
  // B6. Major trauma in pregnancy — placental abruption
  // =====================================================================
  add({
    id: 'em-trauma-pregnancy', title: 'Pregnant woman injured in a car crash', field: 'EM', shock: 'Hypovolaemic (haemorrhagic)', difficulty: 3, setting: 'ed',
    eblExpected: 'Placental abruption after trauma: concealed retroplacental blood loss of 1–2 L or more. The increased blood volume of pregnancy hides early signs — tachycardia and hypotension appear late (≥ 30% loss).',
    stem: '29-year-old woman, 32 weeks pregnant, front-seat passenger in a 40 mph head-on collision. Lap belt across her abdomen. Brought in lying flat on a scoop with a collar on. Abdominal pain; she says the baby has hardly moved since the crash. HR 118, BP 84/48.',
    patient: { age: 29, sex: 'F', weight: 78, pregnant: true, cavalComp: 0.8, vol: 0.72, bleed: 0.0009, hb: 104, coag: 0.25, lactate: 2.8, hrBase: 90, rrBase: 20, look: { pregnant: true, collar: true, sweaty: true } },
    extraActions: [
      { id: 'tp_obs', name: 'Call the obstetric, obstetric anaesthetic and neonatal teams', primary: true, show: (e) => !e.did('tp_obs') },
      { id: 'tp_fetal', name: 'Fetal assessment: fetal heart on ultrasound / CTG' },
      { id: 'tp_antid', name: 'Kleihauer test and anti-D immunoglobulin (RhD negative)', show: (e) => !e.did('tp_antid') },
      { id: 'tp_cs', name: 'Category 1 caesarean section (abruption with fetal compromise)', primary: true, show: (e) => e.did('tp_obs') && !e.flags.delivered },
    ],
    actionStage: (e) => { const f = e.flags; if (!e.did('uterine_displacement')) return 'She is lying flat — the uterus is compressing the IVC.'; if (f.delivered) return 'Baby delivered — now prevent postpartum haemorrhage and correct coagulopathy.'; return ''; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (!e.did('uterine_displacement') && !f.delivered && e.t > 60 && !f.supHarm) { f.supHarm = true; e.harm('Pregnant trauma patient left supine — aortocaval compression (use manual uterine displacement or tilt)'); }
      if (f.csAt && e.t >= f.csAt && !f.delivered) {
        f.delivered = true; p.pregnant = false; p.cavalComp = 1; p.look.pregnant = false; p.vol = Math.min(1, p.vol + 0.05); p.bleed = 0.00035;
        e.say('Category 1 caesarean: baby girl delivered (Apgar 5 → 8 with neonatal support) to the neonatal unit. 1.2 L retroplacental clot — placental abruption. The uterus is boggy.', 'good');
      }
      if (f.delivered) p.bleed = toward(p.bleed, e.did('oxytocin') ? 0 : 0.00035, 0.05, dt);
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'tp_obs': return { handled: true, msg: 'Obstetric registrar, obstetric anaesthetist and neonatal team on their way; theatre and the neonatal unit alerted.', kind: 'good' };
          case 'tp_fetal': {
            if (f.delivered) return { handled: true, msg: 'Baby already delivered and with the neonatal team.' };
            const fhr = p.map < 55 ? 70 : p.map < 65 ? 90 : 105;
            return { handled: true, msg: `Fetal heart ${fhr}/min with ${fhr < 100 ? 'prolonged' : 'recurrent late'} decelerations; uterus tense and tender — fetal compromise from placental abruption. Maternal resuscitation is fetal resuscitation.`, kind: 'warn' };
          }
          case 'tp_antid': return { handled: true, msg: 'Kleihauer sent; anti-D immunoglobulin given IM (at least 500 IU after 20 weeks; further doses guided by the Kleihauer result) — within 72 h of the injury.', kind: 'good' };
          case 'tp_cs':
            if (f.csAt) return { handled: true, msg: 'Caesarean already under way.' };
            f.csAt = e.t + 35; return { handled: true, msg: 'Category 1 caesarean decided: to theatre with blood running and the major haemorrhage protocol active (the abruption is the source of bleeding — delivery stops it).', kind: 'good' };
          case 'uterine_displacement': return { handled: true, msg: 'Manual left uterine displacement (collar kept, spine aligned; or tilt the whole board 15–30°) — aortocaval compression relieved. BP rising.', kind: 'good' };
          case 'theatre': return { handled: true, msg: 'General surgeon: FAST shows no intraperitoneal fluid — the bleeding is from the placental bed. This needs the obstetricians (delivery).', kind: 'info' };
        }
      }
      if (ev.type === 'drug' && ev.id === 'txa') return { msg: 'TXA 1 g IV (CRASH-2) — give it in pregnancy as in any major trauma haemorrhage.', kind: 'good' };
      if (ev.type === 'drug' && ev.id === 'oxytocin' && !f.delivered) return { harm: 'Oxytocin before delivery' };
      if (ev.type === 'inv' && ev.id === 'ct' && p.map < 60) return { harm: 'CT with haemodynamic instability — resuscitate and deliver first' };
      return pressorHarm(e, ev) || crystalHarm(e, ev, 1500, 'Large-volume crystalloid in obstetric/trauma haemorrhage — use blood products');
    },
    exam: (e) => ({
      A: 'Patent; talking. Collar on.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. Chest clear. Seatbelt bruise over the left shoulder.`,
      C: `HR ${e.p.hr}, BP ${bp(e)}. ${e.flags.delivered ? 'Uterus boggy at the umbilicus.' : 'Uterus tense, tender and "woody", fundus 32 cm.'} Small amount of dark vaginal bleeding.`,
      D: 'GCS 15, frightened.', E: 'Lap-belt bruise across the lower abdomen. Pelvis stable. No limb injuries.',
    }),
    inv: {
      bloods: (e) => labs(e, { plt: 132, fib: (e2) => Math.max(0.8, 2.6 - e2.p.coag * 1.9).toFixed(1), extra: [['Group', 'O RhD NEGATIVE'], ['Kleihauer', 'Sent']] }), gas: true, ecg: {},
      cxr: { media: 'cxr_normal', report: 'No acute abnormality (abdomen shielded).' },
      ct: [{ label: 'CT trauma (whole body)', media: null, report: 'No maternal solid organ, pelvic or spinal injury. Retroplacental haematoma — placental abruption. (CT is not withheld in pregnancy when it is needed.)' }],
      pocus: [
        { label: 'FAST: RUQ / LUQ', media: 'us_morison_neg', report: 'No intraperitoneal free fluid.' },
        { label: 'Obstetric: fetal heart', media: null, report: (e) => (e.flags.delivered ? 'Uterus empty.' : `Fetal heart rate ${e.p.map < 60 ? 75 : 100}/min. Thickened, heterogeneous placenta (ultrasound often misses abruption).`) },
      ],
    },
    critical: [
      { text: 'Manual left uterine displacement or tilt', check: (e) => e.did('uterine_displacement') },
      { text: 'High-flow oxygen', check: oxygen },
      { text: 'Obstetric, anaesthetic and neonatal teams called early', check: (e) => e.did('tp_obs') },
      { text: 'Fetal assessment', check: (e) => e.did('tp_fetal') },
      { text: 'MHP and blood products', check: (e) => e.did('mhp') && e.fluidIn.rbc > 0 },
      { text: 'Tranexamic acid 1 g', check: (e) => e.did('txa') },
      { text: 'Delivery by category 1 caesarean', check: (e) => !!e.flags.delivered },
      { text: 'Uterotonic after delivery (oxytocin)', check: (e) => !!e.flags.delivered && e.did('oxytocin') },
      { text: 'Kleihauer and anti-D (RhD negative)', check: (e) => e.did('tp_antid') },
    ],
    targets: { map: 65, spo2: 94 },
    hint: { steps: [
      { t: 'Deceleration injury shears the placenta from the uterine wall', kind: 'cause', rx: 'Delivery (category 1 caesarean)' },
      { t: 'Concealed retroplacental haemorrhage (signs appear late in pregnancy)', rx: 'MHP, blood, TXA' },
      { t: 'Supine: the uterus compresses the IVC → ↓ preload', rx: 'Manual uterine displacement / tilt' },
      { t: 'Uteroplacental flow falls first → fetal compromise', rx: 'Resuscitate the mother; fetal monitoring' },
      { t: 'Maternal haemorrhagic shock, fetal death', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Treat the mother first: the best resuscitation for the fetus is resuscitating the mother. Use the same primary survey with pregnancy modifications.',
        'From about 20 weeks (fundus at the umbilicus) the uterus compresses the IVC when she is supine: manual left uterine displacement, or tilt the whole spinal board 15–30°. Large-bore access above the diaphragm.',
        'Pregnancy increases blood volume and HR, so shock appears late; fetal distress may be the first sign of maternal hypovolaemia. Activate the MHP early, give TXA, and avoid vasopressors as a substitute for blood (they reduce uteroplacental flow).',
        'Placental abruption: abdominal pain, a tense "woody" uterus, fetal compromise and often little visible bleeding. Delivery stops the bleeding; then expect PPH (uterotonics) and coagulopathy (fibrinogen).',
        'Involve obstetrics and neonatology early. Do not withhold necessary imaging. RhD-negative women need a Kleihauer test and anti-D within 72 h. Ask about domestic abuse when safe to do so.',
      ],
      refs: [TRAUMA, R + 'Special circumstances (cardiac arrest in pregnancy)', 'Faculty of Pre-Hospital Care: Pre-hospital care of the critically ill or injured pregnant patient (2025)', 'BCSH: Guideline for the use of anti-D immunoglobulin for the prevention of haemolytic disease of the fetus and newborn (2014)', MH],
    },
  });
})();

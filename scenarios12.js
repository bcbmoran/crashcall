/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Scenario library — part 12: course-coverage batch 3 (ALS and EPALS/APLS gaps).
 * Adult drowning with hypoxic arrest, a child with a severe head injury, and meningococcal sepsis with raised intracranial pressure. */
(function () {
  const S = window.Sim;
  const clamp = S.clamp;
  const { add, any, toward, labs } = S.scnUtil;
  const bp = (e) => `${Math.round(e.p.sbp)}/${Math.round(e.p.dbp)}`;
  const R = 'Resuscitation Council UK 2025 Guidelines: ';
  const APLS = 'APLS: Advanced Paediatric Life Support, 7th edn (ALSG, 2023)';

  // Same age-scaling as scenarios4.js
  function paed(weight, age, extra) {
    const hr0 = age < 5 ? 110 : age < 12 ? 95 : 82, mapN = age < 5 ? 60 : age < 12 ? 68 : 76;
    const svScale = weight / 70 * (72 / hr0) * 1.25, coRef = (hr0 * 78 * svScale) / 1000, svrScale = ((mapN - 2.5) * 80) / (coRef * 1100);
    return Object.assign({ paed: true, weight, age, svScale, svrScale, coRef, mapNormal: mapN, mapArrest: Math.round(mapN * 0.45), hrBase: hr0 - 12, hrGain: Math.round(hr0 * 0.5), hrAlarm: [Math.round(hr0 * 0.6), Math.round(hr0 * 1.45)], rrBase: age < 5 ? 30 : age < 12 ? 22 : 16 }, extra || {});
  }
  const mlkg = (e) => (e.fluidIn.crystalloid + e.fluidIn.colloid) / e.p.weight;
  const pLabs = (e, o) => labs(e, Object.assign({ cr: 32, egfr: '—' }, o));
  // A child's ventilator: the engine treats 14/min as normal minute ventilation, so a set rate of 20/min is made normal here.
  const childVent = (e) => { const p = e.p; if (p.ventilated && !e.flags.childVent) { e.flags.childVent = true; p.ventRR = 20; p.vco2 = 1.36; } };
  const osmoEvent = (ev, id) => (ev.type === 'action' && ev.id === id) || (ev.type === 'drug' && ev.id === 'mannitol');

  // =====================================================================
  // B13. Drowning (adult) — hypoxic arrest, then severe lung injury
  // =====================================================================
  add({
    id: 'em-drowning', title: 'Pulled from a reservoir', field: 'EM', shock: 'Hypoxic (arrest)', difficulty: 2, setting: 'ed', als: true, arrestLimit: 480,
    stem: 'Pre-alert: 24-year-old man pulled from a reservoir by a fire crew after about 6 minutes under the water. He had been swimming with friends; nobody saw him dive or hit his head. Bystanders gave compression-only CPR. The ambulance crew arrive with compressions in progress and a facemask held loosely in place. Cold, soaked, foam at the mouth. The monitor shows a slow, organised rhythm with no pulse.',
    patient: { age: 24, sex: 'M', weight: 76, rhythm: 'pea', peaRate: 34, effort: 0, gcs: 3, lactate: 9, temp: 32.4, shunt: 0.36, peepRecruit: 0.95, fio2: 0.21, k: 4.6, look: {} },
    arrestRhythm: () => 'pea',
    roscRhythm: 'sinus',
    arrestMsg: 'CARDIAC ARREST — PEA. Take over the resuscitation: non-shockable side of the ALS algorithm, and think about why he arrested.',
    extraActions: [
      { id: 'dr_vent5', name: 'Open the airway and give 5 initial ventilations with 100% oxygen', show: (e) => e.p.arrested && !e.flags.oxy },
      { id: 'dr_drain', name: 'Abdominal thrusts / head-down tilt to drain water from the lungs', show: (e) => !e.did('dr_drain') },
      { id: 'dr_dry', name: 'Remove wet clothes, dry the chest and skin, insulate', show: (e) => !e.did('dr_dry') },
      { id: 'dr_temp', name: 'Measure core temperature (oesophageal probe)', show: (e) => !e.did('dr_temp') },
      { id: 'dr_neck', name: 'Assess the risk of cervical spine injury', show: (e) => !e.did('dr_neck') },
    ],
    actionStage: (e) => {
      const p = e.p;
      if (p.arrested) return e.flags.oxy ? 'He is being oxygenated: continue CPR, give adrenaline and look for other reversible causes.' : 'This is a hypoxic arrest. Compressions alone circulate blood with no oxygen in it.';
      if (e.did('rosc')) return p.ventilated ? 'Post-ROSC: stiff, flooded lungs. Use PEEP and small tidal volumes, titrate oxygen, rewarm.' : 'ROSC, but he is GCS 3 with flooded lungs: secure the airway.';
      return '';
    },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (p.arrested && !f.cprInit) { f.cprInit = true; f.cpr = true; e.mark('cpr_on'); e.say('Paramedic: "About 6 minutes under, pulled out 10 minutes ago. No shocks advised. Humeral IO is in. He keeps foaming, so we have struggled to bag him."', 'info'); }
      if (!p.arrested && e.did('rosc') && !f.post) { f.post = true; p.contract = 0.62; p.vasoplegia = 0.8; p.effort = 0; p.gcs = 3; if (!p.ventilated) p.assisted = true; }
      if (f.post && !p.ventilated && !p.assisted) p.assisted = true; // the team keep bagging
      if (f.post) p.contract = toward(p.contract, 0.8, 0.004, dt);
      p.tempRate = p.temp >= 36 ? 0 : f.warmed ? 0.012 : f.dry ? 0.002 : -0.001;
    },
    rosc(e) {
      const f = e.flags;
      if (f.cpr && f.oxy && e.did('adrenaline')) { f.rw = (f.rw || 0) + 0.1; if (f.rw > 10) { e.p.fio2 = 1; return true; } }
      return false;
    },
    complication(e) {
      const p = e.p; if (!p.ventilated || p.arrested) return false;
      p.shunt = Math.min(0.5, p.shunt + 0.05); e.flags.froth = true;
      e.say('Pink froth is welling up the tracheal tube and SpO₂ is falling. Nurse: "Shall I keep disconnecting him to suction it?"', 'bad');
    },
    onEvent(e, ev) {
      const f = e.flags, p = e.p;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'dr_vent5': f.oxy = true; f.five = true; p.assisted = true; p.fio2 = 1; p.lastFio2 = 1; f.airway = f.airway || 'bvm'; return { handled: true, msg: 'Airway opened, two-person bag-mask with 100% oxygen: 5 ventilations with visible chest rise, through the foam. CPR continues at 30:2.', kind: 'good' };
          case 'bvm': case 'sga':
            if (p.arrested) { f.oxy = true; f.five = true; p.assisted = true; p.fio2 = 1; p.lastFio2 = 1; f.airway = ev.id; if (ev.id === 'sga') p.sga = true; return { handled: true, msg: ev.id === 'sga' ? 'i-gel in, with 5 initial ventilations on 100% oxygen. The lungs are stiff, so there is some leak: a tracheal tube may be needed.' : 'Two-person bag-mask with 100% oxygen: 5 initial ventilations, then 30:2. Good chest rise. Do not waste time suctioning foam.', kind: 'good' }; }
            break;
          case 'rsi_ketamine': case 'rsi_propofol':
            if (p.arrested) { f.oxy = true; f.five = true; p.ventilated = true; p.effort = 0; p.fio2 = 1; p.lastFio2 = 1; p.ventRR = 10; f.airway = 'ett'; return { handled: true, msg: 'Cuffed tracheal tube passed during compressions, no drugs needed. Waveform capnography confirms it. Ventilate at 10/min with 100% oxygen.', kind: 'good' }; }
            return { msg: 'The lungs are stiff and wet. Add PEEP and set a tidal volume of about 6 mL/kg.', kind: 'info', noHarm: p.map >= 65 };
          case 'dr_drain': return { handled: true, harm: 'Abdominal thrusts or head-down drainage after drowning (delays ventilation, causes regurgitation)', msg: 'Little water can be drained from the lungs. He regurgitates and time without ventilation is lost.' };
          case 'dr_dry': f.dry = true; return { handled: true, msg: 'Wet clothes off, chest dried (pads stick properly), blankets on. This slows further heat loss.', kind: 'good' };
          case 'warming': f.warmed = true; return { handled: true, msg: 'Forced-air warming and warmed fluids running. Rewarm steadily and avoid overshooting into fever.', kind: 'good' };
          case 'dr_temp': return { handled: true, msg: `Core temperature ${p.temp.toFixed(1)} °C. Above 30 °C, so adrenaline and shocks can be given, but between 30 and 34 °C the interval between adrenaline doses is doubled to 6–10 minutes.`, kind: 'good' };
          case 'dr_neck': return { handled: true, msg: 'No dive, no fall from height, no signs of injury. Cervical spine injury is uncommon in drowning without such a history. Handle him carefully, but do not let immobilisation delay ventilation.', kind: 'good' };
          case 'active_cooling': return { handled: true, harm: 'Active cooling in a patient who is already hypothermic' };
          case 'ngt': return { handled: true, msg: 'Nasogastric tube passed: 800 mL of reservoir water drained from the stomach. The abdomen is softer and he is easier to ventilate.', kind: 'good' };
          case 'suction_tube': if (f.froth) return { handled: true, msg: 'More froth appears straight away, and SpO₂ dips with each disconnection. It is alveolar fluid: PEEP treats it, repeated suction does not.', kind: 'warn' }; break;
          case 'icu_referral': if (p.arrested) return { handled: true, msg: 'ICU registrar is on the way down.' }; f.icu = true; return { handled: true, msg: 'ICU registrar: "We\'ll take him. Lung-protective ventilation, and we\'ll watch for worsening ARDS over the next day."', kind: 'good' };
        }
      }
      if (ev.type === 'drug' && ev.id === 'adrenaline' && p.arrested) {
        if (ev.dose < 1000) return { msg: 'In cardiac arrest the adult dose is 1 mg (1,000 micrograms) IV/IO.', kind: 'warn', noHarm: true };
        return { msg: 'Adrenaline 1 mg IO. He is colder than 34 °C, so repeat every 6–10 minutes rather than every 3–5.', kind: 'good', noHarm: true };
      }
      if (ev.type === 'drug' && ev.id === 'amiodarone' && p.arrested) return { harm: 'Amiodarone given in PEA (it is only for shock-refractory VF/pVT)' };
      if (ev.type === 'drug' && ev.id === 'furosemide') return { msg: 'This is fluid and surfactant loss in injured alveoli, not fluid overload. Diuretics do not help; he may be volume-deplete.', kind: 'warn' };
      if (ev.type === 'drug' && ev.id === 'antibiotics') return { msg: 'Routine prophylactic antibiotics are not recommended after drowning. Send samples and treat if infection develops, or if the water was heavily contaminated.', kind: 'warn' };
      if (ev.type === 'drug' && (ev.id === 'hydrocortisone' || ev.id === 'dexamethasone')) return { msg: 'Steroids have no proven benefit in drowning.', kind: 'warn' };
      if (ev.type === 'vent' && ev.key === 'peep' && ev.value >= 8) { f.peep = true; return { msg: 'Higher PEEP re-opens flooded alveoli. Watch the blood pressure as venous return falls.', kind: 'good' }; }
      if (ev.type === 'inv' && ev.id === 'ecg' && e.did('rosc') && !p.arrested) f.ecgPost = true;
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube in situ; frothy fluid in the tube.' : 'White foam at the mouth and nose. No foreign body.',
      B: e.p.arrested ? `Apnoeic. ${e.flags.oxy ? 'Chest rises with ventilation' : 'Poor chest rise: the mask is not sealed'}. Coarse crackles throughout.` : `RR ${e.p.rr} (${e.p.ventilated ? 'ventilated' : 'bagged'}), SpO₂ ${e.p.spo2}%. Widespread coarse crackles.`,
      C: e.p.arrested ? 'No central pulse. Humeral IO in situ.' : `HR ${e.p.hr}, BP ${bp(e)}. Cold peripheries, CRT 4 s.`,
      D: `GCS 3. Pupils 5 mm, sluggish. Capillary glucose ${e.p.glucose.toFixed(1)}.`,
      E: `T ${e.p.temp.toFixed(1)} °C. ${e.flags.dry ? 'Dried and covered.' : 'Soaking wet clothes.'} ${e.did('ngt') ? 'Abdomen soft.' : 'Abdomen distended (swallowed water and air).'} No sign of trauma.`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Ethanol', '68 mg/dL'], ['CK', '410 U/L']] }), gas: true,
      ecg: (e) => (e.p.arrested ? { note: 'slow organised rhythm, no pulse (PEA).' } : { note: 'sinus rhythm with no ST elevation. QTc normal: check it, because a long QT syndrome can present as drowning.' }),
      cxr: (e) => (e.p.arrested ? { media: null, report: 'Not appropriate during the arrest.' } : { media: 'cxr_ards', report: 'Bilateral diffuse airspace opacities consistent with aspiration of water and early ARDS.' }),
      ct: [{ label: 'CT head + C-spine (post-ROSC)', media: null, report: (e) => (e.p.arrested ? 'He is in cardiac arrest: CT is not possible.' : 'No haemorrhage. No cervical spine fracture. No established hypoxic change at this stage.') }],
      pocus: [{ label: 'Subcostal (during pulse check, < 10 s)', media: 'us_plax_poor', report: (e) => (e.p.arrested ? 'Weak, slow ventricular movement. No effusion, RV not dilated.' : 'Mildly to moderately impaired LV.') }, { label: 'Lungs', media: 'us_blines', report: 'Confluent B-lines in all zones, with lung sliding on both sides.' }],
    },
    critical: [
      { text: '5 initial ventilations with 100% oxygen (hypoxia is the cause)', check: (e) => !!e.flags.five },
      { text: 'Continue high-quality CPR', check: (e) => e.did('cpr_on') },
      { text: 'Adrenaline 1 mg IV/IO', check: (e) => e.did('adrenaline') },
      { text: 'Measure core temperature', check: (e) => e.did('dr_temp') },
      { text: 'Remove wet clothes, dry and actively rewarm', check: (e) => !!e.flags.dry && !!e.flags.warmed },
      { text: 'After ROSC: tracheal intubation and ventilation', check: (e) => e.did('rosc') && e.p.ventilated },
      { text: 'PEEP of at least 8 cmH₂O for flooded, collapsed lungs', check: (e) => e.p.ventilated && e.p.peep >= 8 },
      { text: 'Decompress the stomach (nasogastric tube)', check: (e) => e.did('ngt') },
      { text: 'After ROSC: critical care referral', check: (e) => !!e.flags.icu },
    ],
    targets: { map: 65, spo2: 94, spo2Max: 98 },
    hint: { steps: [
      { t: 'Submersion → laryngospasm and aspiration of water', kind: 'cause' },
      { t: 'Surfactant washout, alveolar flooding → shunt and severe hypoxaemia', rx: '5 ventilations, 100% oxygen' },
      { t: 'Hypoxic bradycardia → PEA → asystole', rx: 'CPR 30:2, adrenaline 1 mg' },
      { t: 'Cooling in the water → hypothermia', rx: 'Core temperature, dry, rewarm' },
      { t: 'After ROSC: stiff lungs, ARDS', rx: 'Tube, PEEP, 6 mL/kg tidal volume' },
      { t: 'Hypoxic brain injury', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Drowning causes a hypoxic arrest, so ventilation comes first: 5 initial ventilations with 100% oxygen where available, then standard CPR at 30:2. Compression-only CPR is not enough.',
        'Do not try to drain the lungs with abdominal thrusts or a head-down tilt, and do not stop ventilating to suction foam.',
        'The first rhythm is usually PEA or asystole. Dry the chest before attaching pads, and shock only VF or pulseless VT.',
        'Measure core temperature. Below 30 °C withhold adrenaline and give no more than three shocks; from 30 to 34 °C give adrenaline every 6–10 minutes. Submersion time is the strongest predictor of outcome. If the initial resuscitation fails, consider ECPR under your local protocol.',
        'After ROSC the problem is shunt. Use lung-protective ventilation with higher PEEP, and titrate oxygen to SpO₂ 94–98% once the reading is reliable. Swallowed water distends the stomach: pass a nasogastric tube.',
        'Look for a reason for the drowning (seizure, arrhythmia or long QT, alcohol, hypoglycaemia, trauma, self-harm). Consider cervical spine injury after diving, a fall or signs of trauma. Prophylactic antibiotics and steroids are not routine.',
      ],
      refs: [R + 'Special circumstances (drowning)', 'ERC Guidelines 2025: Special circumstances in resuscitation', 'Wilderness Medical Society Clinical Practice Guidelines for the Treatment and Prevention of Drowning: 2024 Update'],
    },
  });

  // =====================================================================
  // B14. Severe head injury in a child — extradural haematoma
  // =====================================================================
  add({
    id: 'paed-head-injury', title: 'Child who fell from a climbing frame', field: 'Paeds', shock: null, category: 'Neurotrauma', difficulty: 3, setting: 'ed',
    stem: '6-year-old girl (20 kg) fell about 2.5 metres from a climbing frame on to concrete 50 minutes ago. She was knocked out for a minute, then talked normally. She has vomited four times and is now drowsy, opening her eyes only to voice. You are in a district general hospital; the paediatric neurosurgical centre is 50 minutes away. Mum saw the fall and is with her.',
    patient: paed(20, 6, { sex: 'F', gcs: 12, effort: 1, shunt: 0.05, lactate: 1.6, glucose: 7.2, baro: 0.6, look: { collar: true, wound: true } }),
    extraActions: [
      { id: 'hi_osmo', name: 'Osmotherapy: 2.7% sodium chloride 3 mL/kg', show: (e) => !e.did('hi_osmo') },
      { id: 'hi_headup', name: 'Head up 30°, midline, nothing tight around the neck', show: (e) => !e.did('hi_headup') },
      { id: 'hi_neuro', name: 'Call the paediatric neurosurgeon' },
      { id: 'hi_transfer', name: 'Time-critical transfer with your own anaesthetic team' },
      { id: 'hi_safeguard', name: 'Safeguarding: check the history fits the injury', show: (e) => !e.did('hi_safeguard') },
    ],
    init(e) { e.p.icp = 19; },
    tick(e, dt) {
      const p = e.p, f = e.flags; childVent(e);
      const co2 = p.paco2 / 7.5;
      let d = 0.055 + (co2 > 5.6 ? (co2 - 5.6) * 0.04 : 0) + (p.sa < 0.92 ? 0.05 : 0) + (p.map < 58 ? 0.03 : 0) + (f.fitting ? 0.08 : 0);
      d -= (f.osmo ? 0.055 : 0) + (f.headUp ? 0.01 : 0) + (p.ventilated ? 0.01 : 0) + (co2 < 4.3 ? 0.02 : 0);
      p.icp = clamp(p.icp + d * dt, 14, 65);
      const g = p.ventilated ? 3 : f.fitting ? 3 : p.icp < 22 ? 12 : p.icp < 27 ? 10 : p.icp < 33 ? 8 : 5;
      if (g < 9 && p.gcs >= 9 && !p.ventilated && !f.fitting) e.say('Nurse: "She\'s only groaning now and her right pupil looks bigger than the left."', 'bad');
      p.gcs = g;
      p.vasoplegia = 1 + clamp((p.icp - 24) / 40, 0, 0.55); p.hrBase = p.icp > 32 ? 52 : 83; // Cushing response
      if (!p.ventilated) p.effort = f.fitting ? 0.5 : clamp(1.5 - p.icp / 45, 0.15, 1);
      p.vo2 = f.fitting ? 1.3 : 1; p.lacGen = f.fitting ? 0.001 : 0;
      if (p.icp > 50 && !f.cone) { f.cone = true; e.say('Both pupils are fixed and dilated: she is coning.', 'bad'); }
      if (f.cone) p.vasoplegia = 0.4;
    },
    complication(e) { const f = e.flags; f.fitting = true; e.say(e.p.ventilated ? 'Her heart rate and blood pressure jump and her eyelids are flickering: she is having a seizure under the muscle relaxant.' : 'She has started a generalised tonic–clonic seizure.', 'bad'); },
    onEvent(e, ev) {
      const f = e.flags, p = e.p;
      if (osmoEvent(ev, 'hi_osmo')) { const first = !f.osmo; f.osmo = true; return { handled: true, msg: first ? `${ev.id === 'mannitol' ? 'Mannitol given. Insert a urinary catheter and watch for hypotension from the diuresis' : '2.7% sodium chloride 3 mL/kg (60 mL) given'}. The right pupil is a little brisker. This buys time; it does not treat the clot.` : 'Osmotherapy repeated. Check the serum sodium.', kind: 'good' }; }
      if (ev.type === 'drug' && ['levetiracetam', 'lorazepam', 'midazolam', 'phenytoin'].includes(ev.id)) {
        if (f.fitting) { e.after(8, (en) => { en.flags.fitting = false; en.say('The seizure has stopped.', 'good'); }); return { msg: 'Seizure being treated. Seizures raise brain oxygen demand and intracranial pressure.', kind: 'good' }; }
        if ((ev.id === 'lorazepam' || ev.id === 'midazolam') && !p.ventilated) return { harm: 'Benzodiazepine given to a drowsy child with a head injury and no seizure (hypoventilation raises intracranial pressure)' };
        if (ev.id === 'levetiracetam' || ev.id === 'phenytoin') return { msg: 'Loading dose given. Follow the neurosurgical team\'s advice on seizure prophylaxis.', kind: 'info' };
      }
      if (ev.type === 'drug' && ev.id === 'txa') {
        const k = ev.dose / p.weight;
        if (k > 33) return { msg: 'NICE NG232: 15–30 mg/kg, to a maximum of 2 g.', kind: 'warn' };
        return { msg: 'Tranexamic acid given within 2 hours of injury: NICE NG232 advises 15–30 mg/kg (maximum 2 g) before imaging if GCS is 12 or less and there is no active extracranial bleeding.', kind: 'good' };
      }
      if (ev.type === 'drug' && (ev.id === 'dexamethasone' || ev.id === 'hydrocortisone')) return { harm: 'Steroids given for traumatic brain injury (they increase mortality: CRASH)' };
      if (ev.type === 'fluid' && ev.kind === 'glucose') return { harm: 'Hypotonic glucose fluid in a head injury (worsens cerebral oedema)' };
      if (ev.type === 'vent' && ev.key === 'ventRR' && ev.value >= 27) return { msg: 'Hyperventilation narrows cerebral vessels and causes ischaemia. Use it only briefly for active herniation; otherwise aim for PaCO₂ 4.5–5.3 kPa.', kind: 'warn' };
      if (ev.type === 'inv' && ev.id === 'ct' && p.gcs <= 8 && !p.ventilated) return { harm: 'CT with GCS 8 or less and an unprotected airway' };
      if (ev.type !== 'action') return;
      switch (ev.id) {
        case 'rsi_ketamine': return { msg: 'Jaw thrust and in-line stabilisation, 5.5 cuffed tube. Tape it, do not tie it. Keep her sedated and paralysed.', kind: 'info' };
        case 'rsi_propofol': return p.map >= 62 ? { msg: 'Propofol can drop the blood pressure, and one episode of hypotension worsens the outcome. Have a vasopressor ready.', kind: 'warn', noHarm: true } : undefined;
        case 'npa': return { handled: true, harm: 'Nasopharyngeal airway in a head injury with a possible base of skull fracture' };
        case 'hi_headup': f.headUp = true; return { handled: true, msg: 'Head up 30° and midline, collar swapped for blocks and tape. Venous drainage improves.', kind: 'good' };
        case 'hi_safeguard': return { handled: true, msg: 'Witnessed fall, consistent account, came straight in, no other injuries, not known to social care. No concerns at present. Documented and discussed with the paediatric consultant.', kind: 'good' };
        case 'hi_neuro': case 'theatre':
          if (!e.did('inv_ct')) return { handled: true, msg: 'Paediatric neurosurgeon: "I need the CT. Scan her now and link the images to us."' };
          f.neuro = true; return { handled: true, msg: 'Paediatric neurosurgeon: "That is a large right extradural. I accept her. She must come straight to theatre: do not wait for a bed."', kind: 'good' };
        case 'icu_referral': return { handled: true, msg: 'Paediatric retrieval team: "We can advise by phone, but don\'t wait for us. This is time-critical: your own team should transfer her."', kind: 'info' };
        case 'hi_transfer':
          if (!f.neuro) return { handled: true, msg: 'Transfer needs an accepting neurosurgeon first.', kind: 'warn' };
          if (!p.ventilated) return { handled: true, msg: 'She is not safe to travel with this conscious level and an unprotected airway.', kind: 'warn' };
          f.transfer = true; return { handled: true, msg: 'Anaesthetist, ODP, transfer kit, drugs and a time-critical ambulance are ready. Keep her targets steady until you leave.', kind: 'good' };
      }
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube taped in place. Cervical spine protected.' : e.p.gcs <= 8 ? 'Snoring, partly obstructed.' : 'Clear at present. Cervical spine immobilised.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. Chest clear and equal.`, C: `HR ${e.p.hr}, BP ${bp(e)}, CRT 2 s. Abdomen soft, pelvis and limbs normal: no other source of bleeding.`,
      D: `${e.p.ventilated ? 'Sedated and paralysed.' : `GCS ${e.p.gcs}.`} Right pupil ${e.p.icp > 33 ? '6 mm, fixed' : e.p.icp > 25 ? '5 mm, sluggish' : '4 mm, reactive'}; left 3 mm, reactive.${e.p.ventilated || e.p.gcs > 10 ? '' : ' Moving the left side less.'}${e.flags.fitting ? ' Seizure activity.' : ''} Glucose ${e.p.glucose.toFixed(1)} mmol/L.`,
      E: `T ${e.p.temp.toFixed(1)} °C. Boggy swelling above the right ear. No bruising elsewhere, no CSF leak.`,
    }),
    inv: {
      bloods: (e) => pLabs(e, { extra: [['Group & save', 'Sent']] }), gas: true, ecg: {}, cxr: { media: 'cxr_normal', report: 'Normal.' },
      ct: [{ label: 'CT head + C-spine', media: 'ct_edh_right', report: 'Right temporoparietal extradural haematoma, 2.4 cm deep, with 8 mm midline shift and early uncal herniation. Overlying skull fracture. Cervical spine normal.' }],
      pocus: [{ label: 'eFAST', media: 'us_morison_neg', report: 'Negative.' }],
    },
    critical: [
      { text: 'Tranexamic acid 15–30 mg/kg within 2 hours (GCS ≤ 12)', check: (e) => e.did('txa') },
      { text: 'RSI with neuroprotective technique as conscious level falls', check: (e) => e.p.ventilated },
      { text: 'CT head (and cervical spine) within 1 hour', check: (e) => e.did('inv_ct') },
      { text: 'Head up 30°, midline', check: (e) => !!e.flags.headUp },
      { text: 'Osmotherapy for signs of herniation', check: (e) => !!e.flags.osmo },
      { text: 'Discuss with the paediatric neurosurgeon', check: (e) => !!e.flags.neuro },
      { text: 'Time-critical transfer by the local team', check: (e) => !!e.flags.transfer },
      { text: 'Safeguarding considered and documented', check: (e) => e.did('hi_safeguard') },
    ],
    targets: { map: 65, spo2: 94, etco2Min: 3.8, etco2Max: 5.0 },
    hint: { steps: [
      { t: 'Skull fracture tears the middle meningeal artery → extradural haematoma', kind: 'cause', rx: 'Craniotomy' },
      { t: 'Lucid interval, then vomiting and a falling GCS', rx: 'TXA, CT within 1 hour' },
      { t: 'ICP rises: cerebral perfusion pressure = MAP − ICP', rx: 'Protect MAP, head up, 2.7% saline' },
      { t: 'Hypoxia and high CO₂ swell the brain further', rx: 'RSI, PaCO₂ 4.5–5.3 kPa' },
      { t: 'Uncal herniation: dilated pupil, hypertension, bradycardia', rx: 'Osmotherapy and immediate transfer' },
      { t: 'Coning', kind: 'end' },
    ] },
    debrief: {
      points: [
        'NICE NG232, under 16s: CT head within 1 hour for any single high-risk feature, including GCS below 14 on first assessment (below 15 under 1 year), GCS below 15 two hours after injury, suspected open, depressed or basal skull fracture, post-traumatic seizure, focal deficit or suspected non-accidental injury. With more than one lesser feature (loss of consciousness over 5 minutes, abnormal drowsiness, three or more vomits, dangerous mechanism, amnesia over 5 minutes), also scan within 1 hour.',
        'Give tranexamic acid 15–30 mg/kg (maximum 2 g) within 2 hours if GCS is 12 or less and active extracranial bleeding is not suspected. Do this before imaging.',
        'Intubate for GCS 8 or less, and consider it for a significantly falling GCS even if still above 8, especially before transfer. Avoid hypoxia and hypotension at induction.',
        'Before an ICP monitor is in place, CATS (2026) advises systolic BP at or above the 75th centile for age and never below 90 mmHg, PaCO₂ 4.5–5.3 kPa, SpO₂ at least 94%, temperature 36–37 °C and isotonic fluids.',
        'With signs of herniation give 2.7% sodium chloride 3 mL/kg. Hyperventilation is only a brief bridge.',
        'An expanding extradural is time-critical. The referring hospital\'s team usually makes the transfer, because waiting for a retrieval team delays surgery.',
        'Every injured child needs a safeguarding check: does the history fit the injury and the child\'s development?',
      ],
      refs: ['NICE NG232: Head injury — assessment and early management (2023)', 'CATS Clinical Guideline: Traumatic brain injury, version 7 (2026)', APLS],
    },
  });

  // =====================================================================
  // B15. Meningococcal sepsis with raised intracranial pressure
  // =====================================================================
  add({
    id: 'paed-meningococcal', title: 'Feverish child with a spreading rash', field: 'Paeds', shock: 'Distributive (septic)', difficulty: 3, setting: 'ed',
    stem: '4-year-old boy (16 kg), well yesterday. Fever, vomiting and leg pain since this morning. His father noticed a few purple spots an hour ago; they now cover his legs and trunk and do not fade under a glass. He is drowsy, with cold hands and feet.',
    qrh: [],
    ill: { hr: 22, rr: 8, on: (e) => { const t = e.firstTime('antibiotics'); return 0.6 * clamp((0.95 - e.p.vol) / 0.2, 0, 1) + (t != null && e.t - t > 40 ? 0 : 0.4); } },
    patient: paed(16, 4, { sex: 'M', vol: 0.74, leak: 0.001, contract: 0.76, vasoplegia: 1, coag: 0.6, lactate: 5.8, lacGen: 0.0015, temp: 39.6, glucose: 4.1, k: 3.4, shunt: 0.07, gcs: 12, look: { legs: { purpura: true } } }),
    extraActions: [
      { id: 'mc_lp', name: 'Lumbar puncture' },
      { id: 'mc_osmo', name: 'Osmotherapy: 2.7% sodium chloride 3 mL/kg', show: (e) => !e.did('mc_osmo') },
      { id: 'mc_headup', name: 'Head up 30°, midline', show: (e) => !e.did('mc_headup') },
      { id: 'mc_public', name: 'Notify the health protection team (contacts and prophylaxis)', show: (e) => !e.did('mc_public') },
    ],
    init(e) { e.p.icp = 15; },
    tick(e, dt) {
      const p = e.p, f = e.flags, t0 = e.firstTime('antibiotics'); childVent(e);
      if (t0 != null && e.t - t0 > 40) { p.leak = 0.00025; p.lacGen = 0; p.contract = toward(p.contract, 0.92, 0.004, dt); }
      else p.contract = Math.max(0.45, p.contract - 0.0005 * dt);
      const co2 = p.paco2 / 7.5, abx = t0 != null && e.t - t0 > 40;
      const d = (abx ? 0.02 : 0.06) + (co2 > 5.6 ? (co2 - 5.6) * 0.03 : 0) + (p.sa < 0.92 ? 0.04 : 0) - (f.osmo ? 0.06 : 0) - (f.headUp ? 0.01 : 0) - (p.ventilated ? 0.01 : 0);
      p.icp = clamp(p.icp + d * dt, 12, 60);
      if (p.icp > 20 && !f.icpSaid) { f.icpSaid = true; e.say('Nurse: "He isn\'t responding like he was, he\'s arching his back, and his pupils aren\'t equal."', 'bad'); }
      if (p.icp > 48 && !f.cone) { f.cone = true; e.say('Both pupils are fixed and dilated: he is coning.', 'bad'); }
      if (f.cone) p.vasoplegia = Math.min(p.vasoplegia, 0.4);
      p.gcs = p.ventilated ? 3 : p.icp > 30 ? 6 : p.icp > 20 ? 8 : p.map < 42 ? 9 : 12;
      if (!p.ventilated) p.effort = clamp(1.4 - p.icp / 45, 0.2, 1);
    },
    complication(e) {
      const p = e.p; e.flags.adrenal = true; p.catecholResp = 0.45; p.vasoplegia *= 0.85;
      e.say('His blood pressure is falling again and does not respond as you increase the vasoactive infusion. New bruising is spreading over his flanks.', 'bad');
    },
    onEvent(e, ev) {
      const f = e.flags, p = e.p;
      if (osmoEvent(ev, 'mc_osmo')) { const first = !f.osmo; f.osmo = true; return { handled: true, msg: first ? `${ev.id === 'mannitol' ? 'Mannitol given. It causes a diuresis, so replace the volume: hypertonic saline is usually preferred in shock' : '2.7% sodium chloride 3 mL/kg (48 mL) given'}. The pupils are more equal.` : 'Osmotherapy repeated. Check the serum sodium.', kind: 'good' }; }
      if (ev.type === 'drug') {
        if (ev.id === 'antibiotics') return { msg: 'Ceftriaxone 80 mg/kg IV (maximum 4 g) given. Do not mix it with calcium or calcium-containing fluid such as Hartmann\'s in the same line: flush between them.', kind: 'good' };
        if (ev.id === 'hydrocortisone') { if (f.adrenal) { f.adrenal = false; p.catecholResp = 1; } return { msg: 'NICE NG240: consider low-dose replacement steroid only for septic shock that is not responding to high-dose vasoactive drugs. Adrenal haemorrhage is one cause.', kind: any(e, 'adrenaline', 'noradrenaline') ? 'good' : 'warn' }; }
        if (ev.id === 'dexamethasone') return { msg: 'NICE NG240 does not recommend routine corticosteroids in meningococcal disease. (Dexamethasone has a place in suspected bacterial meningitis over 3 months of age.)', kind: 'warn' };
      }
      if (ev.type === 'fluid' && /^(ffp|plt|cryo)$/.test(ev.kind)) return { msg: 'Blood products treat active bleeding or cover procedures, guided by clotting tests. Do not chase the numbers alone.', kind: 'info' };
      if (ev.type === 'fluid' && ev.kind === 'glucose') return { harm: 'Hypotonic glucose fluid with raised intracranial pressure (worsens cerebral oedema)' };
      if (ev.type === 'fluid' && mlkg(e) > 60 && !any(e, 'adrenaline', 'noradrenaline')) return { harm: 'More than 60 mL/kg fluid without starting an inotrope/vasopressor (fluid overload)' };
      if (ev.type === 'fluid' && ev.id === 'cryst20') return { msg: 'Give 10 mL/kg at a time and reassess after each bolus.', kind: 'warn' };
      if (ev.type === 'inv' && ev.id === 'ct') return p.gcs <= 8 && !p.ventilated ? { harm: 'CT with GCS 8 or less and an unprotected airway' } : p.map < 50 ? { harm: 'Transferred to CT while shocked — resuscitate first' } : undefined;
      if (ev.type !== 'action') return;
      switch (ev.id) {
        case 'mc_lp': f.lp = true; p.icp += 6; return { handled: true, harm: 'Lumbar puncture despite shock, spreading purpura and raised intracranial pressure', msg: 'He deteriorates while curled up for the procedure.' };
        case 'mc_headup': f.headUp = true; return { handled: true, msg: 'Head up 30° and midline.', kind: 'good' };
        case 'mc_public': return { handled: true, msg: 'Health protection team informed on clinical suspicion, without waiting for results. They will arrange prophylaxis for close contacts. Staff need it only after splash exposure to his respiratory secretions.', kind: 'good' };
        case 'icu_referral': f.picu = true; return { handled: true, msg: 'Paediatric retrieval consultant: "We\'re on our way. Shock with raised ICP: early intubation, ketamine, keep the pressure up. Call back if the pupils change."', kind: 'good' };
        case 'rsi_ketamine': return { msg: 'Vasoactive infusion running and fluid ready before induction; 5.0 cuffed tube. Expect his blood pressure to fall.', kind: 'info' };
      }
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube secured.' : e.p.gcs <= 8 ? 'Snoring; needs support.' : 'Patent.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${mlkg(e) > 40 ? 'Fine basal crackles.' : 'Chest clear.'}`,
      C: `HR ${e.p.hr}, BP ${bp(e)}, CRT ${e.p.map < 51 || e.p.vol < 0.85 ? '5' : '2–3'} s. Cold to the elbows and knees. Liver edge ${mlkg(e) > 40 ? '3 cm' : '1 cm'}.`,
      D: `${e.p.ventilated ? 'Sedated and paralysed.' : `GCS ${e.p.gcs}.`} ${e.p.icp > 20 ? 'Left pupil 5 mm and sluggish, right 3 mm.' : 'Pupils equal and reactive.'} Mild neck stiffness. Glucose ${e.p.glucose.toFixed(1)} mmol/L.`,
      E: `T ${e.p.temp.toFixed(1)} °C. Non-blanching purpura over the legs and trunk, some areas joining together.`,
    }),
    inv: {
      bloods: (e) => pLabs(e, { wcc: 2.4, neut: 1.3, plt: 58, crp: 142, ca: 1.94, extra: [['Blood culture', 'Sent'], ['Meningococcal and pneumococcal PCR', 'Sent'], ['Magnesium', '0.68 mmol/L']] }), gas: true,
      ecg: {}, cxr: { media: 'cxr_normal', report: 'Normal.' },
      ct: [{ label: 'CT head', media: 'ct_head', report: 'No haemorrhage or mass. A normal CT does not exclude raised intracranial pressure.' }],
      pocus: [{ label: 'Cardiac (subcostal)', media: 'us_plax_normal', report: (e) => (e.p.contract < 0.8 ? 'Under-filled, with reduced contractility.' : 'Contractility improving.') }, { label: 'IVC', media: 'us_ivc_flat', report: (e) => (mlkg(e) > 40 ? 'No longer collapsing.' : 'Small and collapsing.') }],
    },
    critical: [
      { text: 'Bloods with culture, clotting and meningococcal PCR', check: (e) => e.did('inv_bloods') },
      { text: 'IV/IO ceftriaxone 80 mg/kg within 1 hour', check: (e) => e.did('antibiotics') },
      { text: 'Fluid boluses 10 mL/kg with reassessment (≥ 20 mL/kg)', check: (e) => mlkg(e) >= 19.9 },
      { text: 'Start adrenaline or noradrenaline infusion early', check: (e) => e.rate('adrenaline') > 0 || e.rate('noradrenaline') > 0 },
      { text: 'Early intubation with a cardiostable induction', check: (e) => e.p.ventilated },
      { text: 'Treat raised intracranial pressure (head up, osmotherapy)', check: (e) => !!e.flags.osmo && !!e.flags.headUp },
      { text: 'No lumbar puncture', check: (e) => !e.flags.lp },
      { text: 'Call the paediatric critical care / retrieval team', check: (e) => !!e.flags.picu },
      { text: 'Notify the health protection team', check: (e) => e.did('mc_public') },
    ],
    targets: { map: 55, spo2: 94, etco2Max: 5.0 },
    hint: { steps: [
      { t: 'Neisseria meningitidis in the blood: endotoxin release', kind: 'cause', rx: 'Ceftriaxone 80 mg/kg now' },
      { t: 'Capillary leak and myocardial depression → cold shock', rx: '10 mL/kg boluses, early adrenaline' },
      { t: 'Disseminated intravascular coagulation → purpura', rx: 'Products for bleeding, not numbers' },
      { t: 'Meningitis: brain swelling, raised ICP', rx: 'Head up, 2.7% saline, normal CO₂; no LP' },
      { t: 'Low blood pressure plus high ICP → brain ischaemia', rx: 'Early intubation, PICU' },
      { t: 'Refractory shock or coning', kind: 'end' },
    ] },
    debrief: {
      points: [
        'A non-blanching rash that is spreading, or any purpura, in an unwell child is meningococcal disease until proven otherwise. Leg pain, cold hands and feet and abnormal skin colour come early.',
        'NICE NG240: start IV ceftriaxone within 1 hour of arrival at hospital. Take culture and PCR first only if that causes no delay. Notify on suspicion.',
        'Give 10 mL/kg boluses and reassess each time. Start adrenaline (peripherally or IO if needed) for fluid-refractory shock, and involve PICU early. Persisting shock after 40 mL/kg usually means intubation.',
        'Shock and raised ICP can occur together. Restore the blood pressure first, because cerebral perfusion depends on it. Then head up, normal CO₂, and 2.7% or 3% sodium chloride 3 mL/kg for signs of herniation.',
        'Do not perform a lumbar puncture with shock, extensive or spreading purpura, a clotting problem or signs of raised ICP. PCR on blood can confirm the diagnosis.',
        'NICE NG240 does not recommend routine steroids in meningococcal disease. Consider low-dose hydrocortisone for shock that does not respond to high-dose vasoactive drugs.',
        'Check and correct glucose, potassium, calcium and magnesium. Keep ceftriaxone and calcium apart.',
      ],
      refs: ['NICE NG240: Meningitis (bacterial) and meningococcal disease — recognition, diagnosis and management (2024)', 'NICE NG254: Suspected sepsis in under 16s — recognition, diagnosis and early management (2025)', 'Meningitis Research Foundation: Management of meningococcal disease in children and young people (2018)', 'Surviving Sepsis Campaign International Guidelines for the management of sepsis and septic shock in children (2026), co-sponsored by ESICM', APLS],
    },
  });
})();

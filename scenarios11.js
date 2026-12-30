/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Scenario library — part 11: course-coverage batch 2 (trauma and RCUK peri-arrest gaps).
 * Blunt thoracic aortic injury, abdominal stab wound with evisceration, traumatic cervical cord injury,
 * crush injury with reperfusion hyperkalaemia, stable VT, and hypothermic cardiac arrest. */
(function () {
  const S = window.Sim;
  const clamp = S.clamp;
  const { add, any, toward, oxygen, labs } = S.scnUtil;
  const bp = (e) => `${Math.round(e.p.sbp)}/${Math.round(e.p.dbp)}`;
  const ex = (o) => (e) => { const v = (x) => (typeof x === 'function' ? x(e) : x || ''); return { A: v(o.A) || 'Patent.', B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${v(o.B)}`, C: `HR ${e.p.hr}, BP ${bp(e)}. ${v(o.C)}`, D: v(o.D) || `GCS ${e.p.gcs}.`, E: v(o.E) || `T ${e.p.temp.toFixed(1)} °C.` }; };
  const R = 'Resuscitation Council UK 2025 Guidelines: ';
  const TRAUMA = 'NICE NG39: Major trauma — assessment and initial management (2016)';
  const ATLS = 'American College of Surgeons: ATLS Student Course Manual, 11th edition (2025)';
  const MH = 'JPAC / BSH: Major haemorrhage guidance (2022)';
  const crystalHarm = (e, ev, lim, txt) => (ev.type === 'fluid' && /^(crystalloid|colloid)$/.test(ev.kind) && (e.fluidIn.crystalloid + e.fluidIn.colloid) > (lim || 1000) ? { harm: txt || 'Large-volume crystalloid in traumatic haemorrhage — use blood products' } : null);

  // =====================================================================
  // B7. Blunt thoracic aortic injury
  // =====================================================================
  add({
    id: 'em-blunt-aortic', title: 'Chest pain after a high-speed crash', field: 'EM', shock: null, category: 'Vascular', difficulty: 3, setting: 'ed',
    stem: '44-year-old woman, restrained driver in a 70 mph head-on collision; prolonged extrication. Interscapular and central chest pain out of proportion to her injuries, and she feels "like something tore". Agitated and in pain. HR 112, BP 168/94. Trauma CT is available now.',
    patient: { svrScale: 0.85, ppScale: 2.24, age: 44, sex: 'F', weight: 68, vol: 0.95, bleed: 0.00005, hrBase: 96, rrBase: 26, lactate: 2.2, effort: 0.85, fio2: 0.8, gcs: 15, look: { sweaty: true } },
    stableFor: 35,
    extraActions: [
      { id: 'ba_impulse', name: 'Impulse control: start an esmolol infusion titrated to heart rate < 90 and systolic < 110 (β-blocker first, then a vasodilator)', primary: true },
      { id: 'ba_cardiothoracic', name: 'Discuss urgently with the regional cardiothoracic / vascular team (TEVAR)' },
      { id: 'ba_analgesia_plan', name: 'Treat pain and agitation — they drive the blood pressure up', show: (e) => !e.did('ba_analgesia_plan') },
    ],
    actionStage: (e) => {
      const f = e.flags, p = e.p;
      if (!e.did('inv_ct')) return 'The mechanism and the pain pattern suggest an aortic injury — image her.';
      if (!f.impulse) return 'Every beat at this pressure stresses the torn aortic wall.';
      if (!f.surg) return 'Impulse control in place — now get her to definitive repair.';
      return '';
    },
    init(e) { e.flags.wall = 1; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      // Shear stress on the contained tear: driven by pressure and rate of rise (dP/dt ≈ HR).
      const shear = Math.max(0, (p.sbp - 120) / 40) + Math.max(0, (p.hr - 90) / 60);
      f.wall = clamp(f.wall - shear * 0.0032 * dt + (shear < 0.1 ? 0.0006 * dt : 0), 0, 1.2);
      if (f.wall < 0.55 && !f.warned) { f.warned = true; e.say('She becomes more distressed and the chest pain intensifies — the pressure needs to come down now.', 'bad'); }
      if (f.wall <= 0 && !f.rupture) {
        f.rupture = true; p.bleed = 0.02; p.vol = Math.min(p.vol, 0.5);
        e.say('Sudden collapse — free rupture of the aorta into the left chest.', 'bad');
      }
      if (f.rupture && !f.surg) p.bleed = 0.02;
      if (f.surg) p.bleed = toward(p.bleed, 0, 0.1, dt);
      // Pain and agitation keep driving pressure until treated.
      const an = e.E('morphine') + e.E('fentanyl');
      f.painNow = clamp(1 - Math.min(0.8, an * 7) - (e.did('ba_analgesia_plan') ? 0.25 : 0), 0, 1);
      // Once impulse control is established it is run as an infusion titrated to target, so the effect is sustained.
      const beta = clamp(e.E('esmolol') * 1.4 + e.E('labetalol') * 1.4 + e.E('metoprolol'), 0, 1);
      p.hrBase = f.impulse ? 82 : 92 + 24 * f.painNow - 26 * beta;
      const dilate = clamp(e.rate('gtn') / 60 + e.E('labetalol') * 0.6, 0, 1);
      p.vasoplegia = f.impulse ? 0.86 : 1.18 + 0.3 * f.painNow - 0.22 * beta - 0.2 * dilate;
    },
    complication(e) {
      if (e.flags.tbi) return false;
      e.flags.tbi = true;
      e.say('The CT report lands: she also has a traumatic subarachnoid haemorrhage and frontal contusions. The neurosurgeon wants the MAP kept above 80 for cerebral perfusion — the aorta wants it low.', 'warn');
      return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'ba_impulse': {
            const beta = e.E('esmolol') + e.E('labetalol') + e.E('metoprolol') > 0.05;
            if (!beta) return { handled: true, msg: 'The plan is right, but nothing has been given yet: start with a β-blocker (esmolol or labetalol) to control heart rate and dP/dt, then add a vasodilator if the systolic is still high. A vasodilator alone causes reflex tachycardia and more shear.', kind: 'warn' };
            f.impulse = true; return { handled: true, msg: 'Esmolol infusion running and titrated to target: heart rate below 90 and systolic 100–120, with an arterial line for beat-to-beat monitoring. Add a vasodilator if the systolic stays high.', kind: 'good' };
          }
          case 'ba_cardiothoracic':
            if (!e.did('inv_ct')) return { handled: true, msg: 'The cardiothoracic registrar wants the CT angiogram before accepting her.', kind: 'warn' };
            f.surgAt = e.t + 30; return { handled: true, msg: 'Regional vascular team accept: thoracic endovascular aortic repair (TEVAR) today. Keep the rate and pressure controlled during transfer.', kind: 'good' };
          case 'ba_analgesia_plan': return { handled: true, msg: 'Pain and agitation treated as part of blood-pressure control — IV opioid titrated, quiet resus bay, explanation given.', kind: 'good' };
        }
      }
      if (ev.type === 'drug' && ev.id === 'gtn') {
        const beta = e.E('esmolol') + e.E('labetalol') + e.E('metoprolol') > 0.05;
        if (!beta) return { harm: 'Vasodilator before β-blockade in aortic injury — reflex tachycardia increases aortic wall stress' };
      }
      if (ev.type === 'inf' && ev.id === 'gtn' && ev.rate > 0) {
        const beta = e.E('esmolol') + e.E('labetalol') + e.E('metoprolol') > 0.05;
        if (!beta) return { harm: 'Vasodilator before β-blockade in aortic injury — reflex tachycardia increases aortic wall stress' };
        return { msg: 'GTN infusion added after rate control — systolic falling towards target.', kind: 'good' };
      }
      if ((ev.type === 'drug' || ev.type === 'inf') && ['esmolol', 'labetalol', 'metoprolol'].includes(ev.id) && p.map > 65) return { msg: 'β-blocker given: heart rate and dP/dt falling — this is the first step of impulse control.', kind: 'good', noHarm: true };
      if (ev.type === 'action' && ev.id === 'theatre') { f.surgAt = e.t + 30; return { handled: true, msg: 'Vascular surgeon: "Our plan is transfer for aortic repair now."', kind: 'good' }; }
      if (ev.type === 'inv' && ev.id === 'ct') f.ct = true;
      return crystalHarm(e, ev, 500, 'More than 500 mL crystalloid in aortic injury — fluid raises the pressure across the tear');
    },
    exam: ex({
      B: (e) => 'Equal air entry; no pneumothorax. Seatbelt bruising across the chest.',
      C: (e) => `${e.flags.rupture ? 'Pale, thready pulse, dull left chest.' : 'Radial pulses equal; no radio-femoral delay.'} ${e.flags.impulse ? 'Rate and pressure controlled.' : 'Hypertensive and tachycardic.'}`,
      D: (e) => `GCS ${e.p.gcs}. ${(e.flags.painNow || 1) > 0.5 ? 'Severe interscapular pain, very distressed.' : 'More comfortable.'}`,
      E: 'Seatbelt mark across the chest and abdomen; bruised left knee (dashboard). No long-bone injury.',
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Group & crossmatch', '4 units crossmatched'], ['Troponin I (hs)', '38 ng/L']] }), gas: true,
      ecg: { note: 'sinus tachycardia; no ischaemic change.' },
      cxr: { media: null, report: 'Widened mediastinum, loss of the aortic knuckle contour, left apical cap and depression of the left main bronchus. No pneumothorax. (A normal chest X-ray does not exclude aortic injury.)' },
      ct: [{ label: 'CT angiogram chest/abdomen/pelvis', media: null, report: (e) => 'Blunt thoracic aortic injury at the isthmus just distal to the left subclavian: intimal flap with a contained pseudoaneurysm (grade III) and a mediastinal haematoma. No active free extravasation at present.' + (e.flags.tbi ? ' Head: traumatic subarachnoid blood and bifrontal contusions, no midline shift.' : '') }],
      pocus: [{ label: 'eFAST', media: 'us_morison_neg', report: 'No free intra-abdominal fluid; lung sliding both sides; no pericardial effusion.' }, { label: 'Parasternal long axis', media: 'us_plax_normal', report: 'Good LV function; no proximal aortic dissection flap seen (a normal transthoracic view does not exclude an isthmic injury).' }],
    },
    critical: [
      { text: 'High-flow oxygen and full trauma monitoring', check: oxygen },
      { text: 'Analgesia — pain drives the blood pressure', check: (e) => any(e, 'morphine', 'fentanyl') },
      { text: 'Arterial line for beat-to-beat pressure', check: (e) => e.did('art_line') },
      { text: 'CT angiogram', check: (e) => e.did('inv_ct') },
      { text: 'Impulse control: β-blocker first, then a vasodilator if needed', check: (e) => !!e.flags.impulse },
      { text: 'Urgent referral for endovascular repair', check: (e) => !!e.flags.surgAt },
    ],
    targets: { mapMax: (e) => (e.flags.tbi ? 100 : 80), hrMax: 100, map: 65 },
    hint: { steps: [
      { t: 'Rapid deceleration shears the aorta where the mobile arch meets the fixed descending aorta (isthmus)', kind: 'cause' },
      { t: 'The adventitia contains the tear — for now', rx: 'Everything you do protects that thin layer' },
      { t: 'Aortic wall stress rises with systolic pressure AND with dP/dt (rate of rise)', rx: 'β-blocker first: lowers both' },
      { t: 'A vasodilator alone → reflex tachycardia → more shear', rx: 'Vasodilator only after β-blockade' },
      { t: 'Free rupture into the left chest', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Suspect blunt thoracic aortic injury from the mechanism (rapid deceleration) and from interscapular or chest pain out of proportion to the visible injuries. Most patients who reach hospital have a contained tear at the isthmus.',
        'The chest X-ray signs (widened mediastinum, loss of the aortic knuckle, apical cap) are suggestive but neither sensitive nor specific — CT angiography is the test.',
        'ESC 2024: to reduce the risk of rupture, keep the mean BP at or below 80 mmHg, unless a brain or spinal cord injury needs it higher. Impulse control is the holding treatment: a short-acting β-blocker (esmolol) first to bring the heart rate below about 90 and reduce dP/dt, then a vasodilator if the systolic is still above roughly 100–120 mmHg. Giving a vasodilator first causes reflex tachycardia and raises wall stress.',
        'Use an arterial line, treat pain and agitation (they drive the pressure), and avoid large-volume fluid in a patient who is not bleeding elsewhere.',
        'Definitive management is usually endovascular repair (TEVAR), which is often deliberately delayed until other life-threatening injuries are managed — but only with the pressure controlled.',
        'Competing targets are common: a co-existing brain injury needs a higher MAP than the aorta would like. Set the target explicitly with the neurosurgeons and vascular team rather than drifting between the two.',
      ],
      refs: [TRAUMA, ATLS, 'ESC 2024 Guidelines for peripheral arterial and aortic diseases', 'BJA Education: Blunt thoracic aortic injury (2019)'],
    },
  });

  // =====================================================================
  // B8. Abdominal stab wound with evisceration
  // =====================================================================
  add({
    id: 'em-stab-abdomen', title: 'Abdominal stab wound with exposed bowel', field: 'EM', shock: 'Hypovolaemic (haemorrhagic)', difficulty: 2, setting: 'ed',
    eblExpected: 'A stab wound injuring a mesenteric or splenic vessel can bleed 1.5–2.5 L into the abdomen within the first hour.',
    bloodLoss: 'visible', bloodLossStart: 900,
    stem: '26-year-old man stabbed once in the left upper abdomen 20 minutes ago. A loop of small bowel is protruding through the wound. He is pale and frightened. HR 126, BP 88/54. Police are with him.',
    ill: { hr: 30, on: (e) => (0.95 - e.p.vol) / 0.25 }, // tachycardia of shock: settles as volume is replaced
    patient: { age: 26, sex: 'M', weight: 76, vol: 0.7, bleed: 0.0016, hb: 108, coag: 0.15, lactate: 4.1, hrBase: 80, rrBase: 26, look: { sweaty: true, wound: true } },
    extraActions: [
      { id: 'sa_cover', name: 'Cover the exposed bowel with warm saline-soaked gauze and an occlusive dressing', primary: true, show: (e) => !e.flags.covered },
      { id: 'sa_reduce', name: 'Push the bowel back into the abdomen', show: (e) => !e.flags.covered },
      { id: 'sa_probe', name: 'Probe the wound to see how deep it goes', show: (e) => !e.did('sa_probe') },
      { id: 'sa_tetanus', name: 'Tetanus status and prophylactic antibiotics' },
    ],
    actionStage: (e) => {
      const f = e.flags;
      if (!f.covered) return 'Exposed bowel: cover it, keep it warm and moist.';
      if (!f.lapAt) return 'Evisceration after a stab wound means laparotomy — he is bleeding.';
      return '';
    },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (f.lapAt && e.t >= f.lapAt && !f.lap) {
        f.lap = true;
        e.say('Laparotomy: a through-and-through small bowel injury and a bleeding mesenteric vessel — vessel ligated, bowel resected. Bleeding controlled.', 'good');
      }
      if (f.lap) p.bleed = toward(p.bleed, 0, 0.12, dt);
      if (!f.covered) p.tempRate = Math.min(p.tempRate, -0.0015);
      else p.tempRate = Math.max(p.tempRate, e.flags.warmed ? 0.002 : 0);
    },
    complication(e) {
      if (e.flags.second) return false;
      e.flags.second = true;
      e.p.bleed += 0.0008;
      e.say('He vomits and becomes more tachycardic; the dressing is soaking through. There is a second, smaller wound in the left flank that was hidden under his jacket.', 'bad');
      return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'sa_cover': f.covered = true; return { handled: true, msg: 'Bowel covered with warm saline-soaked gauze and a clear occlusive dressing, and he is kept warm. Do not push it back in.', kind: 'good' };
          case 'sa_reduce': return { handled: true, harm: 'Eviscerated bowel pushed back into the abdomen', msg: 'Reducing eviscerated bowel at the bedside contaminates the peritoneum and can strangulate or perforate the loop. Cover it and take him to theatre.' };
          case 'sa_probe': return { handled: true, harm: 'Blind probing of a penetrating abdominal wound', msg: 'Probing the wound can dislodge clot, cause further injury and tells you nothing reliable. Evisceration is already an indication for laparotomy.' };
          case 'sa_tetanus': return { handled: true, msg: 'Tetanus-prone wound: booster and immunoglobulin per policy; broad-spectrum antibiotics given before laparotomy.', kind: 'good' };
          case 'theatre':
            if (f.lapAt) return { handled: true, msg: 'The theatre team is already preparing.' };
            f.lapAt = e.t + 35; return { handled: true, msg: 'Trauma surgeon: "Our plan is a trauma laparotomy. To theatre now with the anaesthetist, and blood going with him."', kind: 'good' };
        }
      }
      if (ev.type === 'inv' && ev.id === 'ct') {
        if (p.map < 60) return { harm: 'CT in a haemodynamically unstable patient with evisceration — he needs a laparotomy' };
        return { msg: 'CT is not needed to make this decision: evisceration after penetrating trauma is an indication for laparotomy.', kind: 'warn' };
      }
      if (ev.type === 'drug' && ev.id === 'txa') return { msg: 'TXA 1 g IV over 10 min within 3 h of injury, then 1 g over 8 h (CRASH-2).', kind: 'good' };
      return crystalHarm(e, ev, 1000);
    },
    exam: ex({
      B: 'Equal air entry; no chest wound found on log roll.',
      C: (e) => `${e.p.map < 65 ? 'Cold, clammy, CRT 4 s.' : 'Peripheries warming.'} ${e.flags.covered ? 'Abdomen covered; dressing in place.' : '6 cm wound in the left upper quadrant with a loop of small bowel protruding.'} Abdomen tense and tender.`,
      D: 'GCS 15, very anxious.',
      E: (e) => `T ${e.p.temp.toFixed(1)} °C.${e.flags.second ? ' Second 2 cm wound in the left flank.' : ''} Log roll: no other wounds found initially.`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Group & crossmatch', 'O RhD positive — 6 units crossmatched'], ['β-hCG', 'N/A']] }), gas: true, ecg: {},
      cxr: { media: null, report: 'No pneumothorax or haemothorax; no free air under the diaphragm on this supine film (which does not exclude it).' },
      ct: [{ label: 'CT abdomen (contrast)', media: null, report: 'Not indicated here — evisceration after penetrating trauma mandates laparotomy; CT only delays surgery.' }],
      pocus: [
        { label: 'FAST: LUQ', media: 'us_fast_pos', report: 'Free fluid around the spleen.' },
        { label: 'FAST: pelvis', media: 'us_pelvis_fluid', report: 'Free fluid behind the bladder.' },
        { label: 'Subxiphoid', media: 'us_plax_normal', report: 'No pericardial effusion.' },
      ],
    },
    critical: [
      { text: 'High-flow oxygen', check: oxygen },
      { text: 'Cover the eviscerated bowel (warm, moist, occlusive) — do not reduce it', check: (e) => !!e.flags.covered },
      { text: 'Blood products rather than crystalloid (activate major haemorrhage)', check: (e) => e.did('mhp') || e.did('rbc') || e.did('rbc10') },
      { text: 'Tranexamic acid 1 g', check: (e) => e.did('txa') },
      { text: 'Immediate laparotomy', check: (e) => !!e.flags.lapAt },
      { text: 'Keep him warm (prevent the lethal triad)', check: (e) => e.did('warming') },
      { text: 'Antibiotics and tetanus prophylaxis', check: (e) => e.did('sa_tetanus') || e.did('antibiotics') },
    ],
    targets: { map: 60, spo2: 94 },
    hint: { steps: [
      { t: 'Penetrating abdominal injury with evisceration', kind: 'cause', rx: 'Cover; do not reduce' },
      { t: 'Vascular and hollow viscus injury → haemorrhage and contamination', rx: 'Blood products, TXA, antibiotics' },
      { t: 'Hypovolaemic shock with ongoing bleeding — no amount of fluid fixes a bleeding vessel', rx: 'Laparotomy without delay' },
      { t: 'Cold, acidotic, coagulopathic (lethal triad)', rx: 'Warm him, avoid crystalloid' },
      { t: 'Exsanguination', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Evisceration after penetrating abdominal trauma is an indication for laparotomy: no imaging is needed to make that decision, and a CT in an unstable patient only delays surgery.',
        'Cover exposed bowel with warm, saline-soaked gauze and an occlusive dressing. Do not push it back in: that contaminates the peritoneum and risks strangulating the loop.',
        'Do not probe penetrating wounds blindly — it dislodges clot and gives unreliable information.',
        'Resuscitate with blood products in a ratio-based protocol rather than crystalloid, give tranexamic acid within 3 hours, and accept a lower blood-pressure target until bleeding is controlled.',
        'Keep him warm: hypothermia, acidosis and coagulopathy reinforce each other.',
        'Always look for other wounds. A single visible injury does not mean a single injury — log roll and examine the back, flanks, axillae and perineum.',
      ],
      refs: [TRAUMA, ATLS, MH, 'CRASH-2 trial (Lancet 2010): tranexamic acid in trauma haemorrhage'],
    },
  });

  // =====================================================================
  // B9. Traumatic cervical cord injury (neurogenic shock in the ED)
  // =====================================================================
  add({
    id: 'em-cord-injury', title: 'Neck injury with weak arms and legs', field: 'EM', shock: 'Distributive (neurogenic)', difficulty: 3, setting: 'ed',
    stem: '52-year-old man dived into shallow water and struck his head. He cannot move his legs and has weak arms. Warm, dry peripheries. HR 46, BP 78/44. Breathing shallowly: "I can\'t get a deep breath."',
    patient: { baro: 0.06, svrScale: 2.12, ppScale: 0.49, age: 52, sex: 'M', weight: 80, vol: 0.98, vasoplegia: 0.45, hrBase: 52, rrBase: 22, effort: 0.55, shunt: 0.1, temp: 35.4, tempRate: -0.0015, lactate: 2.0, gcs: 15, look: { collar: true } },
    stableFor: 35,
    extraActions: [
      { id: 'ci_vc', name: 'Measure vital capacity at the bedside', repeat: true, primary: true },
      { id: 'ci_warm', name: 'Active warming (he is poikilothermic below the lesion)', show: (e) => !e.did('ci_warm') },
      { id: 'ci_spinal', name: 'Spinal team referral and MRI', },
      { id: 'ci_log', name: 'Full spinal immobilisation and careful log roll', show: (e) => !e.did('ci_log') },
    ],
    actionStage: (e) => {
      const f = e.flags, p = e.p;
      if (!p.ventilated && (f.vc || 1200) < 1000) return 'His vital capacity is falling — this is a ventilatory failure waiting to happen.';
      if (p.map < 85) return 'Cord perfusion depends on the MAP: the target is higher than usual.';
      return '';
    },
    init(e) { e.flags.vc = 1500; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      // Ascending oedema: vital capacity falls over the first hours (compressed).
      if (!p.ventilated) {
        f.vc = Math.max(550, f.vc - 2.6 * dt);
        p.effort = clamp(f.vc / 2200, 0.2, 0.9);
        p.shunt = clamp(0.1 + (1500 - f.vc) / 6000, 0.1, 0.3);
      } else { p.shunt = toward(p.shunt, 0.08, 0.03, dt); }
      // Unopposed vagal tone unless treated
      p.hrBase = f.chrono ? 76 : 52;
      if (e.did('ci_warm') || e.did('warming')) p.tempRate = Math.max(p.tempRate, 0.0025);
      else p.tempRate = Math.min(p.tempRate, -0.0012);
      if (p.temp < 34.5 && !f.coldSaid) { f.coldSaid = true; e.say('Core temperature is drifting down — he cannot vasoconstrict or shiver below the level of the lesion.', 'warn'); }
    },
    complication(e) {
      if (e.p.ventilated || e.flags.tired) return false;
      e.flags.tired = true; e.flags.vc = Math.min(e.flags.vc, 800);
      e.say('He can now only speak in single words and his cough is weak — the diaphragm is tiring.', 'bad');
      return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'ci_vc': {
            const vc = Math.round(f.vc);
            const perKg = (vc / p.weight).toFixed(0);
            return { handled: true, msg: `Vital capacity ${vc} mL (${perKg} mL/kg).${vc < 1000 ? ' Below 15 mL/kg and falling — plan elective intubation now, not as an emergency.' : ' Repeat it regularly: the trend matters more than any single value.'}`, kind: vc < 1000 ? 'warn' : 'info' };
          }
          case 'ci_warm': return { handled: true, msg: 'Forced-air warming and warmed fluids started.', kind: 'good' };
          case 'ci_log': return { handled: true, msg: 'Whole-spine precautions maintained: collar, blocks and tape, flat trolley, team log roll with manual in-line stabilisation.', kind: 'good' };
          case 'ci_spinal': return { handled: true, msg: 'Spinal injuries unit: send the CT, arrange urgent MRI, maintain MAP ≥ 85 mmHg for the first 7 days, and transfer once the airway is secured.', kind: 'good' };
          case 'pacing':
            if (p.hr < 55) { f.chrono = true; return { handled: true, msg: 'External pacing captures at 70/min — a reasonable bridge, though an antimuscarinic or an infusion is usually enough.', kind: 'good' }; }
            break;
          case 'rsi_ketamine': case 'rsi_propofol':
            if (!p.ventilated) return { msg: 'Intubation with manual in-line stabilisation (collar front opened), videolaryngoscope and a bougie. Remember suxamethonium is safe now but will be dangerous from about 48–72 hours after the injury (up-regulated receptors → hyperkalaemic arrest).', kind: 'good' };
            break;
        }
      }
      if (ev.type === 'drug' && ev.id === 'suxamethonium') return { msg: 'Within the first 48 hours suxamethonium is still safe. After about 48–72 hours it can cause a massive potassium rise and cardiac arrest — record that clearly in the notes.', kind: 'warn' };
      if (ev.type === 'drug' && (ev.id === 'atropine' || ev.id === 'glycopyrronium')) { e.flags.chrono = true; return { msg: 'Antimuscarinic given — heart rate improving. Expect repeated doses; consider an infusion or pacing if it recurs.', kind: 'good' }; }
      if ((ev.type === 'drug' || ev.type === 'inf') && ev.id === 'adrenaline' && ev.rate > 0) { e.flags.chrono = true; return { msg: 'Adrenaline infusion: useful here because it supports both rate and vascular tone.', kind: 'good' }; }
      if (ev.type === 'drug' && ev.id === 'dexamethasone') return { harm: 'High-dose steroids for acute spinal cord injury (no longer recommended — harm outweighs benefit)' };
      if (ev.type === 'fluid' && /^(crystalloid|colloid)$/.test(ev.kind) && (e.fluidIn.crystalloid + e.fluidIn.colloid) > 1500) return { harm: 'Repeated fluid boluses in neurogenic shock — this is vasoplegia, not hypovolaemia (pulmonary oedema risk)' };
      if (ev.type === 'inv' && ev.id === 'ct') e.flags.ct = true;
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube in situ.' : 'Patent; talking in short phrases.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. ${e.p.ventilated ? 'Ventilated.' : `Shallow, abdominal (diaphragmatic) breathing with paradoxical chest movement; weak cough. Vital capacity ${Math.round(e.flags.vc || 1500)} mL.`}`,
      C: `HR ${e.p.hr}, BP ${bp(e)}. Warm, dry, well-perfused peripheries despite the low blood pressure — no tachycardia.`,
      D: 'GCS 15. Power: 2/5 elbow flexion, 0/5 below; sensory level at C5. Priapism present. No perianal sensation.',
      E: `T ${e.p.temp.toFixed(1)} °C — cold peripherally below the lesion. Bruise and laceration over the forehead.`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Group & save', 'Sent']] }), gas: true,
      ecg: { note: 'sinus bradycardia.' },
      cxr: { media: null, report: 'Clear lung fields; small lung volumes. No pneumothorax.' },
      ct: [{ label: 'CT cervical spine and head', media: null, report: 'Burst fracture of C5 with retropulsion into the canal and significant canal compromise. No intracranial haemorrhage.' }],
      pocus: [{ label: 'IVC', media: 'us_ivc_full', report: 'IVC well filled and minimally collapsing — he is not hypovolaemic.' }, { label: 'Lungs', media: 'us_sliding', report: 'Lung sliding present; no B-lines.' }],
    },
    critical: [
      { text: 'Spinal immobilisation and careful log roll', check: (e) => e.did('ci_log') },
      { text: 'Measure and recheck vital capacity', check: (e) => (e.done['ci_vc'] || []).length >= 2 },
      { text: 'Elective intubation and ventilation before he tires', check: (e) => e.p.ventilated },
      { text: 'Treat the bradycardia (antimuscarinic, infusion or pacing)', check: (e) => !!e.flags.chrono },
      { text: 'Vasopressor to a MAP target of 85 mmHg (not endless fluid)', check: (e) => e.rate('noradrenaline') > 0 || e.rate('adrenaline') > 0 || e.did('metaraminol') },
      { text: 'Keep him warm', check: (e) => e.did('ci_warm') || e.did('warming') },
      { text: 'CT of the spine and spinal team referral', check: (e) => e.did('inv_ct') && e.did('ci_spinal') },
    ],
    targets: { map: 85, spo2: 94, hrMin: 55 },
    hint: { steps: [
      { t: 'High cervical cord injury (C5 burst fracture)', kind: 'cause' },
      { t: 'Loss of sympathetic outflow (T1–L2) → vasodilatation and unopposed vagal tone', rx: 'Vasopressor to MAP 85; antimuscarinic or pacing for the bradycardia' },
      { t: 'Warm, well-perfused and bradycardic — this is not hypovolaemia', rx: 'Fluid only to euvolaemia' },
      { t: 'Intercostal paralysis: diaphragm alone → falling vital capacity', rx: 'Serial VC; elective intubation' },
      { t: 'Poikilothermia below the lesion', rx: 'Active warming' },
      { t: 'Ventilatory failure and secondary cord injury', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Neurogenic shock is hypotension with bradycardia and warm, well-perfused peripheries after a cord injury above about T6. It is vasoplegia plus loss of cardiac sympathetic drive — not hypovolaemia. Give enough fluid to be euvolaemic, then use a vasopressor.',
        'Aim for a MAP of about 85 mmHg for the first week to maintain cord perfusion and limit secondary injury. Noradrenaline, or adrenaline if the rate also needs support, is a reasonable choice.',
        'Treat the bradycardia with an antimuscarinic (atropine or glycopyrronium); recurrent episodes may need an infusion or pacing. Bradycardia is often provoked by suctioning or turning.',
        'Respiratory failure is the real killer: intercostal paralysis leaves the diaphragm alone, the cough is weak and ascending cord oedema can worsen things over hours. Measure vital capacity serially — a falling trend, or below roughly 15 mL/kg, means intubate electively rather than as an emergency.',
        'Suxamethonium is safe in the first 48 hours but causes hyperkalaemic arrest from about 48–72 hours after denervation. Document this clearly.',
        'He is poikilothermic below the lesion: actively warm him. High-dose steroids are no longer recommended for acute traumatic cord injury.',
      ],
      refs: [TRAUMA, ATLS, 'MASCIP / BOA: Management of people with spinal cord injury in the acute setting', 'NICE NG41: Spinal injury — assessment and initial management (2016)'],
    },
  });

  // =====================================================================
  // B10. Crush injury with reperfusion hyperkalaemia
  // =====================================================================
  add({
    id: 'em-crush', title: 'Crushed under machinery for four hours', field: 'EM', shock: 'Hypovolaemic / metabolic', difficulty: 3, setting: 'ed', als: true, arrestLimit: 420,
    stem: 'A farm worker, 38, has been pinned under an overturned telehandler for four hours; both legs are trapped from mid-thigh down. The fire service can lift it in about a minute. He is talking, frightened, and his legs are numb. The pre-hospital team have a line in and have given 500 mL of saline.',
    patient: { age: 38, sex: 'M', weight: 85, vol: 0.78, k: 5.2, hrBase: 92, rrBase: 24, lactate: 4.5, temp: 35.2, extraAcid: 0.1, gcs: 15, look: { sweaty: true } },
    stableFor: 35,
    extraActions: [
      { id: 'cr_prefluid', name: 'Fluid loading BEFORE the weight is lifted', primary: true, show: (e) => !e.flags.released },
      { id: 'cr_release', name: 'Tell the fire service to lift the machine', primary: true, show: (e) => !e.flags.released },
      { id: 'cr_k', name: 'Send a blood gas for potassium now', repeat: true },
      { id: 'cr_fasciotomy', name: 'Refer for fasciotomy (compartment syndrome)', show: (e) => !!e.flags.released },
      { id: 'cr_renal', name: 'Refer to critical care / renal (rhabdomyolysis, possible dialysis)' },
    ],
    actionStage: (e) => {
      const f = e.flags, p = e.p;
      if (!f.released) return f.preload ? 'Fluid running — you can release the weight.' : 'Everything in the limb is waiting to wash into his circulation the moment the weight comes off.';
      if (p.k > 6) return 'Potassium is climbing — treat the ECG changes and shift the potassium.';
      return '';
    },
    init(e) { e.flags.comp = 0; },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (f.released) {
        const blunt = f.preload ? 0.42 : 1;
        const shift = (e.E('insulin_glucose') > 0.1 ? 0.0075 : 0) + (e.E('salbutamol_neb') > 0.1 ? 0.0045 : 0) + (e.E('bicarbonate') > 0.1 ? 0.0015 : 0);
        const dilute = (e.fluidIn.crystalloid + e.fluidIn.colloid) > 2000 ? 0.0016 : 0;
        f.washout = Math.max(0, (f.washout == null ? 1 : f.washout) - 0.0022 * dt);
        p.k = clamp(p.k + (0.028 * blunt * f.washout - shift - dilute) * dt, 3.2, 9.2);
        p.lactate = Math.min(14, p.lactate + 0.012 * blunt * f.washout * dt);
        p.extraAcid = Math.min(0.5, p.extraAcid + 0.0012 * blunt * f.washout * dt);
        // Myoglobinuria and third-spacing into the limbs
        p.vol = Math.max(0.5, p.vol - 0.00035 * dt);
        f.comp = Math.min(1, f.comp + 0.004 * dt);
        if (f.comp > 0.6 && !f.compSaid) { f.compSaid = true; e.say('Both legs are now tensely swollen with pain on passive stretch — compartment syndrome.', 'bad'); }
      }
      // ECG effects of potassium
      p.ecg = Object.assign({}, p.ecg, { tPeak: p.k > 6 ? 1.9 : p.k > 5.5 ? 1.4 : 1, qrsW: p.k > 7 ? 1.5 : p.k > 6.3 ? 1.2 : 1, p: p.k > 7 ? 0.2 : 1 });
      if (p.k > 6.5 && !f.kSaid) { f.kSaid = true; e.say('ECG: tall tented T waves and a broadening QRS — hyperkalaemia with ECG changes.', 'bad'); }
      // Calcium stabilises the myocardium rather than lowering K
      const prot = e.E('calcium') > 0.05;
      if (p.k > 8 && !prot && !p.arrested) { p.rhythm = 'vf'; e.say('The rhythm degenerates into ventricular fibrillation.', 'bad'); }
      if (f.fasc) f.comp = Math.max(0, f.comp - 0.01 * dt);
    },
    arrestRhythm: () => 'vf',
    roscRhythm: 'sinus',
    rosc(e) {
      const f = e.flags, p = e.p;
      if (f.cpr && e.did('calcium') && (e.did('insulin_glucose') || e.did('salbutamol_neb')) && p.k < 6.5) { f.rw = (f.rw || 0) + 0.1; if (f.rw > 4) return true; }
      return false;
    },
    complication(e) {
      if (!e.flags.released || e.flags.comp > 0.5) return false;
      e.flags.comp = 0.65;
      e.say('Both calves are now rock hard with severe pain on passive dorsiflexion, and the pedal pulses are hard to feel.', 'bad');
      return true;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'cr_prefluid':
            if ((e.fluidIn.crystalloid || 0) < 1000) return { handled: true, msg: 'Good plan — but get the fluid actually running first: aim for a litre or more of warmed crystalloid before the release, then 1–1.5 L/h afterwards.', kind: 'warn' };
            f.preload = true; return { handled: true, msg: 'Warmed crystalloid loading before release: this dilutes the washout, protects the kidneys from myoglobin and blunts the potassium surge.', kind: 'good' };
          case 'cr_release':
            if (f.released) return { handled: true, msg: 'The weight is already off.' };
            f.released = true; f.washout = 1; p.look.legs = { left: { bruise: true }, right: { bruise: true } };
            if (!f.preload) e.harm('Crush released without fluid loading first');
            return { handled: true, msg: f.preload ? 'The machine is lifted. Both legs are pale, pulseless and deeply bruised. Watch the monitor closely — potassium, acid and myoglobin are now reaching the circulation.' : 'The machine is lifted with no fluid loading. Within seconds the ECG changes and his blood pressure drops — the full reperfusion load has hit his circulation.', kind: f.preload ? 'warn' : 'bad' };
          case 'cr_k': return { handled: true, msg: `Gas: K⁺ ${p.k.toFixed(1)} mmol/L, pH ${p.ph.toFixed(2)}, lactate ${p.lactate.toFixed(1)}. ${p.k > 6 ? 'Treat now: calcium to protect the heart, then insulin–glucose and salbutamol to shift it.' : 'Keep rechecking every few minutes after release.'}`, kind: p.k > 6 ? 'warn' : 'info' };
          case 'cr_fasciotomy':
            if (f.comp < 0.4) return { handled: true, msg: 'The limbs are not yet tense — keep examining them; compartment syndrome usually declares itself after reperfusion.', kind: 'info' };
            f.fasc = true; return { handled: true, msg: 'Orthopaedic surgeons take him for bilateral lower-limb fasciotomies.', kind: 'good' };
          case 'cr_renal': return { handled: true, msg: 'Critical care and renal teams accept: forced diuresis guided by urine output, serial potassium and CK, and renal replacement therapy if potassium or acidosis cannot be controlled.', kind: 'good' };
          case 'urinary_catheter': f.cath = true; break;
        }
      }
      if (ev.type === 'drug' && ev.id === 'calcium') return { msg: 'Calcium given: it stabilises the myocardium against hyperkalaemia for 30–60 minutes but does not lower the potassium. Repeat if ECG changes persist.', kind: 'good' };
      if (ev.type === 'drug' && ev.id === 'insulin_glucose') return { msg: 'Insulin–glucose: shifts potassium into cells over 30–60 min. Monitor glucose for 6 hours.', kind: 'good' };
      if (ev.type === 'drug' && ev.id === 'salbutamol_neb') return { msg: 'Nebulised salbutamol adds a further shift; use with insulin–glucose rather than instead of it.', kind: 'good' };
      if (ev.type === 'inf' && ev.id === 'potassium' && ev.rate > 0) return { harm: 'Potassium infusion in crush injury' };
      if (ev.type === 'drug' && ev.id === 'suxamethonium') return { harm: 'Suxamethonium in crush injury (hyperkalaemic cardiac arrest)' };
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube in situ.' : 'Patent, talking.',
      B: `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%. Chest clear.`,
      C: e.p.arrested ? 'No output; CPR in progress.' : `HR ${e.p.hr}, BP ${bp(e)}. ${e.flags.released ? 'Both legs pale and pulseless, deeply bruised and swelling.' : 'Legs trapped under the machine; cannot be examined.'}`,
      D: 'GCS 15, in severe pain.',
      E: `T ${e.p.temp.toFixed(1)} °C. ${e.flags.cath ? 'Catheter: dark tea-coloured urine, 10 mL in the bag.' : 'No catheter yet.'}${e.flags.comp > 0.5 ? ' Calves tense, severe pain on passive stretch.' : ''}`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['CK', e.flags.released ? '48,200 U/L' : '6,400 U/L'], ['Myoglobin', 'Markedly raised'], ['Adjusted calcium', '1.92 mmol/L'], ['Phosphate', '2.3 mmol/L'], ['Urate', '0.62 mmol/L']] }), gas: true,
      ecg: (e) => ({ note: e.p.k > 6.5 ? 'tall tented T waves, flattened P waves and a broad QRS — hyperkalaemia.' : e.p.k > 5.5 ? 'peaked T waves.' : 'sinus rhythm.' }),
      cxr: { media: null, report: 'Clear lung fields; no injury seen.' },
      ct: [{ label: 'CT trauma series', media: null, report: 'No head, chest, abdominal or pelvic injury. Extensive muscle oedema in both thighs and calves.' }],
      pocus: [{ label: 'IVC', media: 'us_ivc_flat', report: 'IVC small and collapsing — intravascularly depleted.' }],
    },
    critical: [
      { text: 'Fluid loading before the weight is lifted', check: (e) => !!e.flags.preload },
      { text: 'Blood gas for potassium at and after release', check: (e) => (e.done['cr_k'] || []).length >= 2 || e.did('inv_gas') },
      { text: 'Calcium to protect the myocardium when ECG changes appear', check: (e) => e.did('calcium') },
      { text: 'Shift the potassium (insulin–glucose ± salbutamol)', check: (e) => e.did('insulin_glucose') || e.did('salbutamol_neb') },
      { text: 'Continued high-volume fluid and a urinary catheter (myoglobinuria)', check: (e) => e.did('urinary_catheter') && (e.fluidIn.crystalloid + e.fluidIn.colloid) >= 2000 },
      { text: 'Look for and treat compartment syndrome', check: (e) => !!e.flags.fasc, skip: (e) => (e.flags.comp || 0) < 0.4 },
      { text: 'Critical care / renal referral', check: (e) => e.did('cr_renal') || e.did('icu_referral') },
    ],
    targets: { map: 65, spo2: 94, kMax: 6.0 },
    hint: { steps: [
      { t: 'Prolonged compression → ischaemic muscle necrosis (rhabdomyolysis)', kind: 'cause' },
      { t: 'Potassium, myoglobin, phosphate and acid accumulate in the trapped limb', rx: 'Load with fluid BEFORE release' },
      { t: 'Release → washout into the circulation: hyperkalaemia, acidosis, hypovolaemia', rx: 'Calcium (protect) + insulin–glucose/salbutamol (shift)' },
      { t: 'Myoglobin precipitates in the tubules → acute kidney injury', rx: 'High-volume fluids, catheter, monitor output' },
      { t: 'Reperfusion swelling → compartment syndrome', rx: 'Fasciotomy' },
      { t: 'Hyperkalaemic cardiac arrest (VF)', kind: 'end' },
    ] },
    debrief: {
      points: [
        'Crush syndrome is the systemic effect of reperfusing ischaemic muscle: hyperkalaemia, metabolic acidosis, hypocalcaemia, hypovolaemia from third-spacing, and myoglobinuric acute kidney injury.',
        'The key intervention is before the release: get a large volume of warmed crystalloid running first, ideally a litre or more, then continue at roughly 1–1.5 L/h with careful monitoring. Releasing an unresuscitated patient can cause an immediate hyperkalaemic arrest.',
        'Treat hyperkalaemia in the usual order: calcium to stabilise the myocardium (it does not lower the potassium), then insulin–glucose and nebulised salbutamol to shift it, then removal by dialysis if it cannot be controlled.',
        'Catheterise and watch for tea-coloured urine: aim for a good urine output to limit myoglobin-induced tubular injury, and check CK and potassium repeatedly.',
        'Avoid suxamethonium and any potassium-containing load. Watch for compartment syndrome once the limb reperfuses — it needs fasciotomy.',
        'In hyperkalaemic arrest, continue ALS and give calcium with insulin–glucose; arrest from reversible hyperkalaemia warrants prolonged resuscitation and consideration of dialysis.',
      ],
      refs: [R + 'Special circumstances (electrolyte abnormalities; crush injury)', 'UK Kidney Association: Clinical practice guideline — treatment of acute hyperkalaemia in adults', TRAUMA, ATLS],
    },
  });

  // =====================================================================
  // B11. Stable (tolerated) ventricular tachycardia
  // =====================================================================
  // em-stable-vt: back in sinus rhythm (the opening BP scaling is for the VT, so it fades)
  const sinus = (e, how) => { const p = e.p; p.rhythm = 'sinus'; p.hrBase = 87; p.contract = 0.72; p.svrScale = Math.min(p.svrScale, 1.1); p.ppScale = 1.5; e.flags.conv = how; };
  add({
    id: 'em-stable-vt', title: 'Broad-complex tachycardia, no adverse features', field: 'EM', shock: 'Cardiogenic (arrhythmia)', difficulty: 2, setting: 'ed', als: true, arrestLimit: 420,
    stem: '63-year-old man with a previous anterior myocardial infarction (ejection fraction 35%). Palpitations and mild chest tightness for an hour. Monitor: regular broad-complex tachycardia at 168/min. He is alert, talking in full sentences, BP 112/70. This is the stable arm of the tachycardia algorithm.',
    patient: { svrScale: 1.62, ppScale: 3.22, age: 63, sex: 'M', weight: 88, rhythm: 'vt', fixedRate: 168, contract: 0.72, k: 3.4, hrBase: 76, rrBase: 20, lactate: 1.8, gcs: 15, look: {} },
    stableFor: 30,
    extraActions: [
      { id: 'vt_adverse', name: 'Assess for adverse features: shock, syncope, myocardial ischaemia, heart failure', primary: true },
      { id: 'vt_expert', name: 'Seek expert help (cardiology)' },
      { id: 'vt_pads', name: 'Attach defibrillator pads and prepare for synchronised cardioversion if he deteriorates' },
    ],
    actionStage: (e) => {
      const p = e.p, f = e.flags;
      if (p.rhythm !== 'vt') return '';
      if (f.adverse) return 'Adverse features now present — this has become the unstable arm of the algorithm.';
      return 'No adverse features: this is the drug arm of the algorithm, with pads on and expert help on the way.';
    },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      if (p.rhythm !== 'vt') { if (f.conv) { const k = Math.min(1, dt / 8); p.svrScale += (1 - p.svrScale) * k; p.ppScale += (1.3 - p.ppScale) * k; } return; }
      // Tolerated at first, but the longer it runs the worse the filling and the ischaemia.
      p.contract = Math.max(0.42, p.contract - 0.00055 * dt);
      if (!f.adverse && (p.map < 65 || p.sbp < 90 || e.t > 150)) { // systolic below 90 is an adverse feature (RCUK)
        f.adverse = true; f.svr0 = p.svrScale;
        e.say('He has become clammy and light-headed, with worsening chest pain — adverse features are now present. Move to synchronised cardioversion under sedation.', 'bad');
      }
      if (f.adverse) p.svrScale = Math.max(f.svr0 * 0.8, p.svrScale - f.svr0 * 0.01 * dt); // the pressure falls as he decompensates
      // Amiodarone converts after it has had time to work.
      if (f.amioAt && e.t >= f.amioAt && p.rhythm === 'vt') {
        sinus(e, 'amiodarone');
        e.say('Rhythm converts to sinus at 86/min with the amiodarone. He feels much better.', 'good');
      }
      if (p.map < 34) p.pulseless = true;
    },
    rosc(e) { const f = e.flags; if ((e.shocks || 0) >= 1 && f.cpr) { f.rw = (f.rw || 0) + 0.1; if (f.rw > 3) { e.p.rhythm = 'sinus'; e.p.hrBase = 88; return true; } } return false; },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'vt_adverse':
            f.assessed = true;
            return { handled: true, msg: f.adverse ? 'Adverse features PRESENT: clammy, light-headed, worsening ischaemic chest pain. Synchronised cardioversion under sedation is now the treatment.' : 'No adverse features: no shock, no syncope, no heart failure, and the chest tightness is mild with no new ischaemic ECG changes. Systolic 112. This is the stable arm — drug treatment with pads on standby.', kind: 'good' };
          case 'vt_expert': f.expert = true; return { handled: true, msg: 'Cardiology registrar: treat as VT given the history of infarction; amiodarone 300 mg over 20–60 minutes via a large vein, then 900 mg over 24 h. Correct the potassium and magnesium. Call back if he develops adverse features.', kind: 'good' };
          case 'vt_pads': f.pads = true; return { handled: true, msg: 'Defibrillator pads attached and the machine checked in synchronised mode, with sedation drawn up — ready if he deteriorates.', kind: 'good' };
          case 'sync_dc': {
            if (p.rhythm !== 'vt') return { handled: true, harm: p.rhythm === 'sinus' ? 'DC cardioversion for sinus rhythm' : undefined, msg: 'He is no longer in VT.' };
            if (!any(e, 'ketamine', 'midazolam', 'propofol')) e.harm('Synchronised cardioversion of a conscious patient without sedation');
            if (!f.adverse) { sinus(e, 'dc'); return { handled: true, msg: 'Shock delivered — he converts to sinus rhythm, but cardioverting a stable patient without trying drug treatment first exposes him to the risks of sedation unnecessarily. In the stable arm, drugs come first.', kind: 'warn', harm: 'Immediate cardioversion in a stable patient with no adverse features' }; }
            sinus(e, 'dc');
            return { handled: true, msg: 'Synchronised shock under sedation — sinus rhythm restored. Up to three attempts, then amiodarone 300 mg and a further shock.', kind: 'good' };
          }
          case 'defib':
            if (p.rhythm === 'vt' && !p.arrested) return { handled: true, harm: 'Unsynchronised shock to a patient with a pulse (risk of inducing VF)', msg: 'An unsynchronised shock on a perfusing rhythm can land on the T wave and cause VF. Use synchronised mode.' };
            break;
        }
      }
      if (ev.type === 'drug' && ev.id === 'amiodarone' && p.rhythm === 'vt') {
        if (ev.dose < 300) return { msg: 'For a stable broad-complex tachycardia the loading dose is 300 mg over 20–60 minutes, then 900 mg over 24 hours.', kind: 'warn' };
        f.amioAt = e.t + 45; f.amio = true;
        return { msg: 'Amiodarone 300 mg infusing over 20–60 minutes through a large vein (ideally central). Give it time to work and keep watching for adverse features.', kind: 'good' };
      }
      if (ev.type === 'drug' && ev.id === 'adenosine' && p.rhythm === 'vt') return { msg: 'No change. Adenosine is for regular narrow-complex tachycardia; if you are unsure whether a broad-complex tachycardia is VT or SVT with aberrancy, treat it as VT.', kind: 'warn' };
      if (ev.type === 'drug' && ['metoprolol', 'esmolol', 'labetalol'].includes(ev.id) && p.rhythm === 'vt') return { harm: 'IV calcium-channel blocker or β-blocker for broad-complex tachycardia (risk of haemodynamic collapse)' };
      if (ev.type === 'drug' && ev.id === 'magnesium') { f.mg = true; return { msg: 'Magnesium 2 g IV — reasonable here with a low potassium, and the treatment of choice for torsades.', kind: 'good' }; }
      if (ev.type === 'inf' && ev.id === 'potassium' && ev.rate > 0) { f.kFix = true; return { msg: 'Potassium replacement started — correcting K⁺ and Mg²⁺ makes the arrhythmia less likely to recur.', kind: 'good', noHarm: true }; }
    },
    exam: ex({
      B: 'Chest clear; no crackles.',
      C: (e) => (e.p.rhythm === 'vt' ? `Regular, rapid, low-volume pulse. ${e.flags.adverse ? 'Clammy and pale; CRT 3 s.' : 'Warm peripheries, CRT < 2 s.'} JVP not raised; cannon waves visible.` : 'Pulse regular and of good volume; warm and well perfused.'),
      D: (e) => (e.flags.adverse ? 'Light-headed; GCS 15.' : 'GCS 15, fully alert.'),
      E: 'No peripheral oedema. Previous PCI (no scar).',
    }),
    inv: {
      bloods: (e) => labs(e, { k: 3.4, extra: [['Magnesium', '0.62 mmol/L'], ['Troponin I (hs)', '46 ng/L'], ['TSH', '1.8 mU/L']] }), gas: true,
      ecg: (e) => ({ note: e.p.rhythm === 'vt' ? 'regular broad-complex tachycardia at 168/min: QRS 160 ms, extreme axis, concordance across the chest leads and occasional capture beats — monomorphic VT.' : 'sinus rhythm with old anterior Q waves; QTc 430 ms.' }),
      cxr: { media: null, report: 'Mild cardiomegaly; no pulmonary oedema.' },
      ct: [],
      pocus: [{ label: 'Parasternal long axis', media: 'us_plax_poor', report: 'Impaired LV function with an akinetic anterior wall; fast rate with poor filling.' }],
    },
    critical: [
      { text: 'Oxygen if hypoxaemic, IV access and monitoring', check: (e) => e.lines.length >= 1 },
      { text: 'Assess for adverse features', check: (e) => !!e.flags.assessed },
      { text: '12-lead ECG', check: (e) => e.did('inv_ecg') },
      { text: 'Defibrillator pads on and sedation ready', check: (e) => !!e.flags.pads },
      { text: 'Treat as VT: amiodarone 300 mg over 20–60 min (or cardioversion if adverse features appear)', check: (e) => !!e.flags.amio || e.flags.conv === 'dc' },
      { text: 'Correct potassium and magnesium', check: (e) => !!e.flags.kFix || !!e.flags.mg },
      { text: 'Expert (cardiology) help', check: (e) => !!e.flags.expert },
      { text: 'Sinus rhythm restored', check: (e) => e.p.rhythm !== 'vt' && !e.p.arrested },
    ],
    targets: { hrMax: 110, map: 65, spo2: 94 },
    hint: { steps: [
      { t: 'Scar-related re-entry around an old anterior infarct', kind: 'cause' },
      { t: 'Low potassium and magnesium make it more likely', rx: 'Correct K⁺ and Mg²⁺' },
      { t: 'VT at 168/min — tolerated for now, but filling and coronary perfusion are falling', rx: 'Assess for adverse features' },
      { t: 'No adverse features → the drug arm: amiodarone 300 mg, pads on standby', rx: 'Expert help' },
      { t: 'Adverse features → synchronised cardioversion under sedation', rx: 'Up to 3 shocks, then amiodarone' },
      { t: 'Pulseless VT', kind: 'end' },
    ] },
    debrief: {
      points: [
        'The RCUK tachycardia algorithm turns on one question: are there adverse features (shock, syncope, myocardial ischaemia, heart failure)? With none, you have time for drug treatment; with any of them, it is synchronised cardioversion under sedation.',
        'Treat a regular broad-complex tachycardia as VT unless you are confident it is something else — particularly with a history of structural heart disease or previous infarction. Amiodarone 300 mg over 20–60 minutes, then 900 mg over 24 hours.',
        'Attach pads and have sedation ready before you start drug treatment: stable can become unstable while you watch.',
        'Avoid adenosine for an irregular or broad-complex tachycardia you have not identified, and avoid IV calcium-channel blockers and β-blockers in broad-complex tachycardia — they can cause haemodynamic collapse.',
        'Correct potassium and magnesium: they make recurrence much less likely. Magnesium is the specific treatment for polymorphic VT (torsades).',
        'Use synchronised mode for cardioversion of a perfusing rhythm: an unsynchronised shock can land on the T wave and cause VF.',
      ],
      refs: [R + 'Adult tachycardia algorithm', R + 'Adult advanced life support', 'ESC 2022 Guidelines for the management of patients with ventricular arrhythmias'],
    },
  });

  // =====================================================================
  // B12. Hypothermic cardiac arrest
  // =====================================================================
  add({
    id: 'em-hypothermic-arrest', title: 'Cardiac arrest in severe hypothermia', field: 'EM', shock: 'Hypothermic (arrest)', difficulty: 3, setting: 'ed', als: true, arrestLimit: 900, noCprLimit: 45,
    stem: 'A 29-year-old hill walker was found in a gully after a night out in freezing rain. Mountain rescue brought her down flat and insulated; she arrested during the handover onto the trolley. The oesophageal probe reads 25.4 °C. CPR is in progress. The monitor shows VF. Nobody is warm until they are warm and dead.',
    patient: { age: 29, sex: 'F', weight: 62, rhythm: 'vf', temp: 25.4, tempRate: 0, hb: 148, k: 4.4, lactate: 5.5, gcs: 3, effort: 0, shunt: 0.1, look: {} },
    arrestRhythm: () => 'vf',
    roscRhythm: 'sinus',
    arrestMsg: 'CARDIAC ARREST in severe hypothermia — VF. Follow ALS, but modified: limit shocks and drugs until she is warmer, and rewarm actively. Prolonged resuscitation is appropriate.',
    extraActions: [
      { id: 'hy_temp', name: 'Measure core temperature (low-reading oesophageal probe)', primary: true },
      { id: 'hy_insulate', name: 'Remove wet clothing, dry and insulate; warm the room', show: (e) => !e.did('hy_insulate') },
      { id: 'hy_internal', name: 'Active internal rewarming: warmed IV fluid (40 °C) and warmed humidified oxygen', show: (e) => !e.flags.ecpr },
      { id: 'hy_ecpr', name: 'Refer for extracorporeal rewarming (ECMO / cardiopulmonary bypass)', primary: true, show: (e) => !e.flags.ecprAt },
      { id: 'hy_handling', name: 'Handle her gently and keep her horizontal', show: (e) => !e.did('hy_handling') },
    ],
    actionStage: (e) => {
      const p = e.p, f = e.flags;
      if (p.temp < 30) return `Core ${p.temp.toFixed(1)} °C: below 30 °C the heart will not restart. Limit shocks to three, withhold adrenaline, give one amiodarone 300 mg dose at most — rewarm.`;
      if (p.temp < 35) return `Core ${p.temp.toFixed(1)} °C: above 30 °C, so give adrenaline every 6–10 minutes and shock again.`;
      return '';
    },
    tick(e, dt) {
      const p = e.p, f = e.flags;
      const rate = f.ecpr ? 0.034 : f.internal ? 0.0055 : f.insulated ? 0.0016 : 0.0004;
      p.temp = Math.min(37, p.temp + rate * dt);
      if (p.temp >= 30 && !f.said30) { f.said30 = true; e.say('Core temperature is now above 30 °C — give adrenaline 1 mg (then every 6–10 minutes) and attempt defibrillation again.', 'good'); }
      if (p.temp >= 35 && !f.said35) { f.said35 = true; e.say('Core temperature above 35 °C — drug intervals and defibrillation can return to standard ALS.', 'info'); }
      if (f.ecprAt && e.t >= f.ecprAt && !f.ecpr) { f.ecpr = true; e.say('Cannulated for veno-arterial ECMO — rewarming at about 2 °C per hour with full circulatory support.', 'good'); }
    },
    rosc(e) {
      const p = e.p, f = e.flags;
      if (p.temp < 30) return false; // will not restart while this cold
      if (f.cpr && (e.shocks || 0) >= 1 && (p.temp > 32 ? e.did('adrenaline') : true)) { f.rw = (f.rw || 0) + 0.1 * (p.temp > 32 ? 1.4 : 0.7); if (f.rw > 6) return true; }
      return false;
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        switch (ev.id) {
          case 'hy_temp': return { handled: true, msg: `Low-reading oesophageal probe in the lower third of the oesophagus: core ${p.temp.toFixed(1)} °C. Tympanic and standard thermometers do not read this low and are unreliable here.`, kind: 'good' };
          case 'hy_insulate': f.insulated = true; return { handled: true, msg: 'Wet clothing cut off, patient dried and wrapped with insulation and a vapour barrier; room heated. This stops further cooling — it rewarms very slowly on its own.', kind: 'good' };
          case 'hy_internal': f.internal = true; return { handled: true, msg: 'Warmed IV fluid at 40 °C and warmed humidified oxygen. Rewarming perhaps 1 °C per hour — reasonable, but extracorporeal rewarming is far faster in a hypothermic arrest.', kind: 'good' };
          case 'hy_ecpr':
            if (f.ecprAt) return { handled: true, msg: 'The ECMO team is already on the way.' };
            f.ecprAt = e.t + 40; return { handled: true, msg: 'ECMO centre accepts: veno-arterial ECMO for rewarming in hypothermic arrest, which gives the best survival with good neurological outcome. Continue high-quality CPR until cannulation — mechanical compressions if transfer is needed.', kind: 'good' };
          case 'hy_handling': return { handled: true, msg: 'Gentle handling and kept horizontal: rough movement of a cold heart can provoke VF, and standing a hypothermic patient up risks rewarming collapse.', kind: 'good' };
          case 'defib':
            if (p.temp < 30 && (e.shocks || 0) >= 3) { f.coldErr = (f.coldErr || 0) + 1; return { handled: true, harm: 'More than three shocks below 30 °C (the heart will not respond until it is warmer)', msg: 'The myocardium is unresponsive to defibrillation at this temperature — rewarm first, then shock again above 30 °C.' }; }
            break;
          case 'active_cooling': return { handled: true, harm: 'Active cooling in a hypothermic patient', msg: 'She is already severely hypothermic.' };
        }
      }
      if (ev.type === 'drug' && ['adrenaline', 'amiodarone'].includes(ev.id)) {
        // RCUK 2025: below 30 °C withhold adrenaline; one 300 mg loading dose of amiodarone is allowed for a shockable rhythm
        if (p.temp < 30 && ev.id === 'amiodarone' && !f.amioCold) { f.amioCold = true; return { msg: 'Amiodarone 300 mg given as a single loading dose for VF. Give no more until the core temperature is above 30 °C.', kind: 'info', noHarm: true }; }
        if (p.temp < 30) { f.coldErr = (f.coldErr || 0) + 1; return ev.id === 'adrenaline'
          ? { harm: 'Adrenaline given below 30 °C (it accumulates in the cold)', msg: 'Below 30 °C adrenaline accumulates and may do more harm than good. Give 1 mg once the core temperature reaches 30 °C, then every 6–10 minutes until 35 °C.' }
          : { harm: 'Further amiodarone given below 30 °C (only one loading dose is advised)', msg: 'One 300 mg loading dose is the limit below 30 °C. Delay any more until the core temperature is above 30 °C.' }; }
        if (p.temp < 35) return { msg: ev.id === 'adrenaline' ? 'Adrenaline given — between 30 and 35 °C, repeat every 6–10 minutes, not every 3–5.' : 'Amiodarone given now that the core temperature is above 30 °C.', kind: 'good', noHarm: true };
        return { msg: 'Standard ALS dosing intervals now that she is above 35 °C.', kind: 'good', noHarm: true };
      }
      if (ev.type === 'action' && ev.id === 'warming') { e.flags.internal = true; return { handled: true, msg: 'Forced-air warming and a fluid warmer in use — add warmed humidified oxygen; consider extracorporeal rewarming in an arrest.', kind: 'good' }; }
    },
    exam: (e) => ({
      A: e.p.ventilated ? 'Tracheal tube in situ.' : 'Airway held open; being ventilated with warmed humidified oxygen.',
      B: e.p.arrested ? 'Apnoeic; equal chest rise with ventilation.' : `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%.`,
      C: e.p.arrested ? 'No palpable pulse (hard to feel in profound hypothermia — check for up to a minute alongside the monitor and ultrasound).' : `HR ${e.p.hr}, BP ${bp(e)}.`,
      D: 'GCS 3. Pupils fixed and dilated — unreliable as a prognostic sign while cold.',
      E: `Core temperature ${e.p.temp.toFixed(1)} °C${e.flags.insulated ? '; dried and insulated' : '; clothing still wet'}. Skin ice-cold, rigid limbs. No evidence of trauma.`,
    }),
    inv: {
      bloods: (e) => labs(e, { extra: [['Potassium', e.p.k.toFixed(1) + ' mmol/L (a K⁺ above about 12 suggests death before cooling)'], ['CK', '820 U/L'], ['Ethanol', 'Not detected']] }), gas: true,
      ecg: (e) => ({ note: e.p.arrested ? 'ventricular fibrillation.' : 'bradycardia with J (Osborn) waves and a long QT — classical of hypothermia.' }),
      cxr: { media: null, report: 'Clear lung fields; tracheal tube in a good position.' },
      ct: [{ label: 'CT head (after rewarming)', media: null, report: (e) => (e.p.arrested ? 'Not possible during the arrest.' : 'No haemorrhage; no established hypoxic change at this stage.') }],
      pocus: [{ label: 'Subcostal (during a pulse check)', media: 'us_plax_poor', report: (e) => (e.p.arrested ? 'No organised cardiac activity.' : 'Slow, poorly contractile heart — improving with rewarming.') }],
    },
    critical: [
      { text: 'High-quality CPR with minimal interruptions', check: (e) => e.did('cpr_on') },
      { text: 'Measure core temperature with a low-reading probe', check: (e) => e.did('hy_temp') },
      { text: 'Gentle handling, kept horizontal', check: (e) => e.did('hy_handling') },
      { text: 'Remove wet clothing, dry and insulate', check: (e) => !!e.flags.insulated },
      { text: 'Below 30 °C: no more than three shocks, no adrenaline and at most one amiodarone dose', check: (e) => (e.flags.coldErr || 0) === 0 },
      { text: 'Active rewarming (warmed fluids and gases)', check: (e) => !!e.flags.internal || !!e.flags.ecpr },
      { text: 'Refer for extracorporeal rewarming (ECMO/bypass)', check: (e) => !!e.flags.ecprAt },
      { text: 'Secure the airway and ventilate', check: (e) => e.p.ventilated || !!e.flags.airway },
    ],
    targets: { map: 60, spo2: 92 },
    hint: { steps: [
      { t: 'Severe hypothermia (core 25 °C) → cold, irritable myocardium', kind: 'cause' },
      { t: 'VF arrest; below 30 °C the heart is unlikely to respond to shocks or drugs', rx: 'Max 3 shocks, no adrenaline, one amiodarone dose at most, keep CPR going' },
      { t: 'Cold also protects the brain — prolonged resuscitation is justified', rx: 'Rewarm actively' },
      { t: 'Rewarming: insulation (slow) → warm fluids and gases (faster) → ECMO (fastest)', rx: 'ECMO/bypass is the treatment of choice in arrest' },
      { t: '30–35 °C: adrenaline every 6–10 min, shock again; above 35 °C: standard ALS', rx: 'ROSC' },
      { t: 'Irreversible arrest (only confirmed once rewarmed)', kind: 'end' },
    ] },
    debrief: {
      points: [
        'In hypothermic cardiac arrest the cold that caused the arrest also protects the brain, so full neurological recovery is possible after very long resuscitation. "Nobody is dead until they are warm and dead", unless there are injuries incompatible with life, an avalanche burial with an obstructed airway, or a potassium that indicates death preceded the cooling.',
        'Confirm the core temperature with a low-reading oesophageal probe; tympanic and standard thermometers are unreliable at these temperatures. Fixed, dilated pupils and apparent rigor mean nothing while the patient is cold.',
        'Below 30 °C: give no more than three shocks and withhold adrenaline, which accumulates in the cold and may do more harm than good. One 300 mg loading dose of amiodarone is allowed for a shockable rhythm (RCUK 2025). At 30 °C give adrenaline 1 mg, unless extracorporeal support is imminent, then repeat it every 6–10 minutes until 35 °C. Above 35 °C, use standard ALS.',
        'Handle the patient gently and keep them horizontal: rough movement can precipitate VF in a cold heart.',
        'Extracorporeal rewarming (ECMO or cardiopulmonary bypass) gives the best survival with good neurological outcome in hypothermic arrest; refer early and continue CPR, with a mechanical device if transfer is needed. Where it is not available, use warmed IV fluids, warmed humidified gases and lavage.',
        'Pulse and breathing checks may need up to a minute, supported by the monitor and ultrasound, because both can be very slow and hard to detect.',
      ],
      refs: [R + 'Special circumstances (hypothermia)', 'ERC Guidelines 2025: Special circumstances in resuscitation', 'Wilderness Medical Society practice guidelines for out-of-hospital evaluation and treatment of accidental hypothermia'],
    },
  });
})();

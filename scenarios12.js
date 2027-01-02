/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Scenario library — part 12: course-coverage batch 3 (gaps in the ALS, EPALS/APLS and ATLS topic lists). */
(function () {
  const S = window.Sim;
  const clamp = S.clamp;
  const { add, any, toward, oxygen, labs } = S.scnUtil;
  const bp = (e) => `${Math.round(e.p.sbp)}/${Math.round(e.p.dbp)}`;
  const R = 'Resuscitation Council UK 2025 Guidelines: ';
  const APLS = 'APLS: Advanced Paediatric Life Support, 7th edn (ALSG, 2023)';

  // Age-appropriate physiology (same as part 4; normal values per APLS).
  function paed(weight, age, extra) {
    const hr0 = age < 0.1 ? 140 : age < 1 ? 135 : age < 2 ? 125 : age < 5 ? 110 : age < 12 ? 95 : 82;
    const mapN = age < 0.1 ? 45 : age < 1 ? 52 : age < 2 ? 56 : age < 5 ? 60 : age < 12 ? 68 : 76;
    const svScale = weight / 70 * (72 / hr0) * 1.25;
    const coRef = (hr0 * 78 * svScale) / 1000;
    const svrScale = ((mapN - 2.5) * 80) / (coRef * 1100);
    return Object.assign({ paed: true, weight, age, svScale, svrScale, coRef, mapNormal: mapN, mapArrest: Math.round(mapN * 0.45), hrBase: hr0 - 12, hrGain: Math.round(hr0 * 0.5), hrAlarm: [Math.round(hr0 * 0.6), Math.round(hr0 * 1.45)], rrBase: age < 1 ? 40 : age < 5 ? 30 : age < 12 ? 22 : 16 }, extra || {});
  }
  const mlkg = (e) => (e.fluidIn.crystalloid + e.fluidIn.colloid) / e.p.weight;
  const resp = (e) => `RR ${e.p.rr}, SpO₂ ${e.p.spo2}%.`;
  const circ = (e) => `HR ${e.p.hr}, BP ${bp(e)}, CRT ${e.p.map < e.p.mapNormal * 0.85 || e.p.vol < 0.85 ? '4–5' : '2'} s.`;
  const pLabs = (e, o) => labs(e, Object.assign({ cr: 30, egfr: '—' }, o));

  // =====================================================================
  // C1. Infant gastroenteritis with hypovolaemic shock
  // =====================================================================
  add({
    id: 'paed-gastro', title: 'Infant with diarrhoea and vomiting', field: 'Paeds', shock: 'Hypovolaemic (dehydration)', difficulty: 1, setting: 'ed',
    stem: '10-month-old girl (7.5 kg today, 8.6 kg in clinic last week). Three days of watery diarrhoea and vomiting, refusing all feeds. Now drowsy, with sunken eyes, mottled skin and no wet nappy for 14 hours.',
    ill: { hr: 25, rr: 8, on: (e) => (0.95 - e.p.vol) / 0.27 },
    patient: paed(7.5, 0.83, { sex: 'F', vol: 0.68, na: 154, k: 3.1, glucose: 3.2, lactate: 4.2, extraAcid: 6, temp: 37.9, gcs: 12, look: {} }),
    extraActions: [
      { id: 'gs_plan', name: 'Rehydration plan: 0.9% saline + 5% glucose, maintenance plus deficit over 48 h, with sodium checks' },
      { id: 'gs_ors', name: 'Oral rehydration solution by mouth or nasogastric tube' },
      { id: 'gs_loperamide', name: 'Loperamide to slow the diarrhoea' },
      { id: 'gs_isolate', name: 'Isolate, and send a stool sample' },
    ],
    actionStage: (e) => (e.p.vol < 0.88 ? 'She is in shock: give a bolus, then reassess before the next one.' : !e.flags.plan ? 'Shock is improving. Now plan how to replace the rest of the deficit.' : ''),
    tick(e, dt) {
      const p = e.p;
      p.vol = Math.max(0.5, p.vol - 0.00022 * dt); // stool losses continue
      if (!e.flags.plan) p.glucose = Math.max(2, p.glucose - 0.0015 * dt); else p.glucose = toward(p.glucose, 5.5, 0.01, dt);
      p.gcs = p.vol > 0.88 ? 15 : p.vol > 0.78 ? 13 : 12;
      if (p.vol > 0.85) p.extraAcid = Math.max(1, p.extraAcid - 0.02 * dt);
    },
    onEvent(e, ev) {
      const p = e.p, f = e.flags;
      if (ev.type === 'action') {
        if (ev.id === 'gs_plan') {
          if (!any(e, 'inv_bloods', 'inv_gas')) return { handled: true, msg: 'You need her sodium and glucose first: they decide the fluid and the speed.', kind: 'warn' };
          if (p.vol < 0.84) return { handled: true, msg: 'She is still shocked. Correct that first with 10 mL/kg boluses, then plan the slower phase.', kind: 'warn' };
          f.plan = true; return { handled: true, msg: 'Plan started: 0.9% saline + 5% glucose, maintenance plus a 100 mL/kg deficit spread over 48 h because the sodium is 154. Aim for a fall of less than 0.5 mmol/L per hour, with frequent checks. Add potassium once she passes urine.', kind: 'good' };
        }
        if (ev.id === 'gs_ors') { f.ors = f.ors || (p.vol >= 0.84); return { handled: true, msg: p.vol < 0.84 ? 'She is drowsy and shocked, so oral fluid is not enough and could be aspirated. She needs IV or IO fluid now.' : 'Small, frequent amounts started alongside the IV fluid. This takes over as she tolerates it. Continue breast milk.', kind: p.vol < 0.84 ? 'warn' : 'good' }; }
        if (ev.id === 'gs_loperamide') return { handled: true, harm: 'Antidiarrhoeal drug given to a child with gastroenteritis', msg: 'NICE CG84: do not use antidiarrhoeal drugs in young children. They risk ileus and hide continuing losses.' };
        if (ev.id === 'gs_isolate') return { handled: true, msg: 'Side room, gloves and apron, stool sent for microbiology (she is unwell enough to need it).', kind: 'good' };
      }
      if (ev.type === 'fluid') {
        if (ev.kind === 'glucose') return { harm: 'Hypotonic fluid given quickly with a high sodium (risk of cerebral oedema)' };
        if (ev.kind === 'crystalloid' && mlkg(e) > 45) return { harm: 'More than 40 mL/kg of boluses without reassessment or senior help' };
        if (ev.kind === 'crystalloid') return { msg: `About ${Math.round(mlkg(e))} mL/kg given in total. Reassess heart rate, capillary refill and liver edge after each 10 mL/kg bolus.`, kind: 'good' };
      }
      if (ev.type === 'drug' && ev.id === 'glucose') { p.glucose += 3; return { msg: '10% glucose given. Recheck in 15 minutes.', kind: 'good' }; }
      if (ev.type === 'drug' && ev.id === 'antibiotics') return { msg: 'Not routine in gastroenteritis. Reasonable if you cannot exclude sepsis, so take cultures and review.', kind: 'info' };
    },
    exam: (e) => ({ A: 'Patent.', B: resp(e) + ' Deep breathing, clear chest.', C: circ(e) + (e.p.vol < 0.85 ? ' Cool, mottled, weak peripheral pulses. Skin feels doughy.' : ' Warmer, pulses stronger.'), D: `${e.p.gcs < 14 ? 'Drowsy but rouses, jittery when handled' : 'Alert, looking around'}. Anterior fontanelle ${e.p.vol < 0.85 ? 'sunken' : 'less sunken'}. Glucose ${e.p.glucose.toFixed(1)}.`, E: `T ${e.p.temp.toFixed(1)} °C. Abdomen soft, no mass. No rash. Dry mouth, no tears.` }),
    inv: { bloods: (e) => pLabs(e, { urea: 14.8, cr: 62 }), gas: true, ecg: {}, cxr: { media: 'cxr_normal', report: 'Normal.' }, ct: [], pocus: [{ label: 'IVC', media: null, report: (e) => (e.p.vol < 0.85 ? 'Small and collapsing.' : 'Better filled.') }] },
    critical: [
      { text: 'IV/IO isotonic crystalloid bolus 10 mL/kg, reassess and repeat if still shocked', check: (e) => mlkg(e) >= 9 },
      { text: 'Check sodium, potassium and glucose', check: (e) => any(e, 'inv_bloods', 'inv_gas') },
      { text: 'Slow rehydration over 48 h because the sodium is high', check: (e) => !!e.flags.plan },
      { text: 'Start oral rehydration solution once shock has resolved', check: (e) => !!e.flags.ors },
    ],
    targets: { map: 46, spo2: 94, gluMin: 3.5 },
    hint: { steps: [
      { t: 'Viral gastroenteritis: water lost faster than salt', kind: 'cause' },
      { t: 'About 13% of body weight lost: hypovolaemic shock', rx: '10 mL/kg boluses, reassess each time' },
      { t: 'High sodium draws water out of brain cells, which adapt', rx: 'Replace the deficit slowly, over 48 h' },
      { t: 'Poor intake: glucose and potassium fall', rx: 'Glucose in the fluid; potassium once passing urine' },
      { t: 'Cerebral oedema if corrected too fast, or arrest if shock is missed', kind: 'end' },
    ] },
    debrief: {
      points: [
        'NICE CG84 (bolus volume changed in October 2022): for shock in gastroenteritis give 10 mL/kg of isotonic crystalloid, reassess, and repeat if needed. Think about sepsis and ask for senior help if she does not respond.',
        'A recent weight is the best guide to fluid deficit: 8.6 kg to 7.5 kg is about 13%.',
        'Hypernatraemia: clues are jitteriness, doughy skin and drowsiness. Replace the deficit slowly with isotonic fluid, typically over 48 h, and aim for the sodium to fall by less than 0.5 mmol/L per hour.',
        'Start oral rehydration solution early, by nasogastric tube if needed. Do not give antidiarrhoeal drugs, and antibiotics are not routine.',
      ],
      refs: ['NICE CG84: Diarrhoea and vomiting caused by gastroenteritis in under 5s (2009, updated 2022)', 'NICE NG29: Intravenous fluid therapy in children and young people in hospital', APLS],
    },
  });
})();

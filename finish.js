/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Stops a case from locking when a required step can no longer be done.
   LOST: for each case, [which critical step (matched on its text), when its chance has gone, why]. Such a step is recorded as missed and no longer
   holds the case open: it ends as "complete, some steps missed" instead of a win. Steps that can be put right (such as a splint) are fixed in the engine instead.
   NEW SCENARIOS: any "never do X", "X before Y" or stage-only step needs a line here. Whatever is left is covered by finishEarly() in engine.js. */
(function () {
  'use strict';
  const S = (window.Sim = window.Sim || {});
  const no = (e, c) => !c.check(e); // an "avoid" step: lost as soon as it has been broken
  const rosc = (e, c) => e.did('rosc') && !e.p.arrested && !c.check(e), R = 'only possible during the arrest';
  const f = (fn, why) => [(e, c) => !c.check(e) && !!fn(e.flags, e), why];
  const D = 'it was done, and can’t be undone';
  S.LOST = {
    'paed-croup': [[/Minimal handling/, no, D]], 'paed-dka': [[/No insulin bolus/, no, D]], 'em-dka-adult': [[/No bicarbonate/, no, D]], 'em-dissection': [[/No antiplatelets/, no, D]], 'em-ugib-ulcer': [[/No tranexamic/, no, D]],
    'em-preexcited-af': [[/Avoid AV-nodal/, no, D]], 'paed-choking': [[/No abdominal thrusts/, no, D], [/alternate 5 back/, ...f((x) => x.clear, 'the airway was already clear')]], 'em-htn-emergency': [[/Controlled reduction/, no, 'the pressure fell too fast']],
    'em-hypothermic-arrest': [[/Below 30/, no, D], [/CPR/, rosc, R]], 'em-neutropenic-sepsis': [[/within 1 hour/, ...f((x, e) => x.late && e.did('antibiotics'), 'given late')]],
    'an-cico': [[/no more than 3 attempts/, ...f((x, e) => x.att > 4 || (x.att === 4 && !x.senior) || (e.p.ventilated && !x.att), 'too many attempts, or none made')], [/between intubation attempts/, ...f((x, e) => x.noOxyGap || x.declared || e.p.ventilated, 'the attempts were already over')],
      [/Declare failed/, ...f((x, e) => e.p.ventilated, 'the airway was already secured')], [/Plan B/, ...f((x, e) => x.sad > 3 || x.finalMask || e.p.ventilated, 'too many attempts, or the plan had moved on')], [/Plan C/, ...f((x, e) => e.p.ventilated, 'the airway was already secured')], [/Plan D/, ...f((x, e) => e.p.ventilated && !x.finalMask, 'the airway was already secured')]],
    'an-obs-failed-intubation': [[/Maximum 2/, ...f((x, e) => x.att > 3 || (x.att === 3 && !x.senior) || (e.p.ventilated && !x.sadOK && !x.att), 'too many attempts, or none made')], [/between attempts/, ...f((x, e) => x.noOxyGap || x.declared || (e.p.ventilated && !x.sadOK), 'the attempts were already over')],
      [/Declare failed|Release cricoid|Oxygenation via|Stop and think|Act on it/, ...f((x, e) => e.p.ventilated && !x.sadOK, 'the airway had been secured another way')]],
    'an-obs-arrest': [[/hysterotomy/, ...f((x) => x.pmcs, 'done after 5 minutes')], [/uterine displacement/, ...f((x) => x.pmcs, 'the baby had been delivered')], [/CPR|Adrenaline/, rosc, R]],
    'em-trauma-pregnancy': [[/uterine displacement/, ...f((x) => x.delivered, 'the baby had been delivered')]], 'an-obs-eclampsia': [[/Fluid restriction/, ...f((x, e) => e.fluidIn.crystalloid + e.fluidIn.colloid > 1000, 'more than 1 L was given')]],
    'em-facial-trauma': [[/before RSI/, ...f((x, e) => e.p.ventilated, 'the airway was already secured')]], 'em-crush': [[/before the weight/, ...f((x) => x.released, 'the machine had already been lifted')]],
    'em-choking-adult': [[/back blows/, ...f((x) => x.clear, 'the airway was already clear')]], 'em-stable-svt': [[/Adenosine/, ...f((x) => x.conv, 'already back in sinus rhythm')], [/Vagal/, ...f((x) => x.conv, 'already back in sinus rhythm')]],
    'em-stable-vt': [[/Treat as VT/, ...f((x, e) => e.p.rhythm !== 'vt', 'the rhythm had already changed')]], 'paed-status': [[/Second benzodiazepine/, ...f((x) => !x.seizing, 'the seizure had already stopped')]],
    'paed-nls': [[/Compressions/, ...f((x, e) => x.vent && !x.comp && e.p.hr >= 60, 'the heart rate had already recovered')]], 'neo-arni': [[/compressions/, ...f((x, e) => x.vent && e.p.hr >= 60, 'the heart rate had already recovered')]],
    'em-cathlab-vf': [[/stacked shocks/, rosc, R]], 'an-qrh-vf-arrest': [[/CPR|Defibrillate|Adrenaline/, rosc, R]], 'paed-vf': [[/CPR/, ...f((x, e) => e.did('rosc') && !e.p.arrested && !e.did('cpr_on'), R)], [/^Shock|3rd shock/, rosc, R]], 'em-pea-arrest': [[/CPR|Adrenaline/, rosc, R]],
    'paed-arrest': [[/Do not shock/, no, D], [/rescue breaths|CPR|Adrenaline/, rosc, R]], 'paed-bls-ward': [[/rescue breaths|compressions/, rosc, R]], 'em-asystole-hypoxia': [[/^Continuous|Confirm asystole|^Adrenaline/, rosc, R]], 'em-community-bls': [[/CPR/, rosc, R]],
    'em-drowning': [[/^5 initial|^Continue|^Adrenaline/, rosc, R]], 'paed-meningococcal': [[/No lumbar/, no, D]],
  };
  // ---- debrief: "Oxygen in this case" ----
  // WHY: adult cases where oxygen is a required step although SpO₂ starts at 94% or more on air
  const O2 = (who, extra) => ['SpO₂ was normal at the start, but oxygen is still a required step here.', `BTS (2017) starts ${who} on a reservoir mask at 15 L/min.`, 'In shock, SpO₂ can look normal while the tissues are short of oxygen (poor flow, low haemoglobin), and the probe is less reliable when the hands are cold.', ...(extra || []), 'Once there is a reliable reading, turn it down to keep SpO₂ 94–98%. That is good practice, and you still pass this step.'];
  const WHY = {
    'em-trauma-pregnancy': O2('everyone with major trauma or shock', ['In pregnancy the oxygen and the 94–98% target are the same (BTS). Hypoxaemia develops faster, so the Faculty of Pre-Hospital Care (2025) advises using oxygen liberally.', 'She does not need extra oxygen once she is stable on air: BTS warns it may harm the fetus if the mother is not hypoxaemic.']),
    'em-blunt-aortic': O2('everyone with major trauma'), 'em-stab-abdomen': O2('everyone with major trauma or shock'), 'em-flail-chest': O2('everyone with major trauma'),
    'em-anaphylaxis': O2('everyone with anaphylaxis'), 'em-massive-pe': O2('everyone in shock'),
    'em-major-burns': ['SpO₂ was normal at the start, but oxygen is still a required step here.', 'After smoke exposure, ignore a normal SpO₂: the probe cannot tell carbon monoxide-bound haemoglobin from oxygenated haemoglobin.', 'BTS (2017) advises 15 L/min by reservoir mask whatever the reading, and a carboxyhaemoglobin level. This is the exception: do not turn it down because SpO₂ looks high.'],
  };
  S.oxygenHTML = (scn, e, outcome) => {
    const why = WHY[scn.id], o = e.o2 || {}, co = scn.id === 'em-major-burns', p = e.p, li = []; if (scn.tutorial) return '';
    if (o.down && co) li.push(['miss', `You turned the oxygen down from about ${Math.round(o.down.from * 100)}%. With possible carbon monoxide poisoning it should stay at 15 L/min.`]);
    else if (o.down && outcome !== 'arrest' && e.t - o.down.t >= 10) li.push(o.down.min >= 94 ? ['ok', `Well done: you turned the oxygen down once SpO₂ was ${o.down.sat}%, and it stayed at ${o.down.min}% or above. ${p.paed ? 'That is good oxygen titration.' : 'That is how BTS advises titrating oxygen.'}`] : ['miss', `You turned the oxygen down, but SpO₂ then fell to ${o.down.min}%. Turn it back up a step if SpO₂ drops below 94%.`]);
    else if (!o.down && !co && !p.arrested && o.over >= 30 && p.fio2 >= 0.6 && p.spo2 > 98) li.push(['', `SpO₂ was ${p.spo2}% on about ${Math.round(p.fio2 * 100)}% oxygen at the end. It could have been turned down to keep SpO₂ 94–98%.`]);
    if (!why && !li.length) return '';
    return `<h3>Oxygen in this case</h3><ul>${li.map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}${(why || []).map((t) => `<li>${t}</li>`).join('')}</ul>`;
  };
  // why this step can no longer be done, or '' if it still can
  S.lostWhy = (e, c) => { const L = S.LOST[e.scn.id]; if (!L) return ''; for (const [re, fn, why] of L) if (re.test(c.text) && fn(e, c)) return why; return ''; };
})();

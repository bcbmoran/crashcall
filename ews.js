/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Early warning scores. NEWS2: Royal College of Physicians, 2017. PEWS: NHS England national PEWS charts (inpatient and emergency department), November 2026.
   A PEWS value that sits exactly on a line of the chart takes the more abnormal band. */
(function () {
  const S = window.Sim;
  // lo: [at or below → score], hi: [at or above → score]; most abnormal first
  const AGE = [
    { id: 'infant', name: '0–11 months', max: 1, rr: { lo: [[10, 4], [20, 2], [30, 1]], hi: [[70, 4], [60, 2], [50, 1]] }, hr: { lo: [[80, 4], [90, 2], [110, 1]], hi: [[180, 4], [170, 2], [150, 1]] }, sbp: { lo: [[50, 4], [60, 2], [70, 1]], hi: [[110, 4], [100, 2], [90, 1]] } },
    { id: 'toddler', name: '1–4 years', max: 5, rr: { lo: [[10, 4], [20, 2]], hi: [[60, 4], [50, 2], [40, 1]] }, hr: { lo: [[60, 4], [70, 2], [90, 1]], hi: [[170, 4], [150, 2], [140, 1]] }, sbp: { lo: [[50, 4], [60, 2], [80, 1]], hi: [[130, 4], [120, 2], [100, 1]] } },
    { id: 'child', name: '5–12 years', max: 13, rr: { lo: [[10, 4], [15, 2], [20, 1]], hi: [[50, 4], [40, 2], [25, 1]] }, hr: { lo: [[60, 4], [70, 2], [80, 1]], hi: [[160, 4], [140, 2], [120, 1]] }, sbp: { lo: [[70, 4], [80, 2], [90, 1]], hi: [[130, 4], [120, 2], [110, 1]] } },
    { id: 'teen', name: '13 years and over', max: 99, rr: { lo: [[10, 4], [15, 1]], hi: [[40, 4], [30, 2], [25, 1]] }, hr: { lo: [[50, 4], [60, 2], [70, 1]], hi: [[130, 4], [120, 2], [100, 1]] }, sbp: { lo: [[80, 4], [90, 2], [100, 1]], hi: [[140, 4], [130, 2], [120, 1]] } },
  ];
  const band = (age) => AGE.find((a) => age < a.max);
  const score = (b, v) => { for (const [x, s] of b.lo) if (v <= x) return s; for (const [x, s] of b.hi) if (v >= x) return s; return 0; };
  const rng = (b) => `${b.lo[b.lo.length - 1][0] + 1}–${b.hi[b.hi.length - 1][0] - 1}`;
  const ranges = (age) => { const a = band(age); return { name: a.name, hr: rng(a.hr), rr: rng(a.rr), sbp: rng(a.sbp) }; };

  // breathing-rate limits for turning the monitor's number red: adult 6–30, children by age (the PEWS band scoring 2 or more)
  const rrLim = (p) => { if (!p.paed || p.age < 0.03) return [6, 30]; const b = band(p.age).rr, lo = b.lo.filter((x) => x[1] >= 2).pop(), hi = b.hi.filter((x) => x[1] >= 2).pop(); return [lo[0], hi[0]]; };
  const rrBad = (p, rr) => { const [a, b] = rrLim(p); return p.paed && p.age >= 0.03 ? rr <= a || rr >= b : rr < a || rr > b; };

  // Respiratory distress, graded by the signs printed on the chart, from the examination as it stands now.
  function distress(text) {
    const t = String(text || '').replace(/\bno (?!air)[^.,;—]*/gi, '');
    const L = [[4, 'Severe', /\bsternal|supraclavicular|grunting|exhaust\w*|silent chest|tripod\w*|marked recession|severe recession|see-saw|complete obstruction|no air (?:entry|movement)|apnoeic|gasping|not breathing/i], [2, 'Moderate', /tracheal tug|intercostal|head bobbing|stridor|wheeze|snoring/i], [1, 'Mild', /nasal flaring|subcostal|mild recession|accessory/i]];
    for (const [s, n, re] of L) { const m = re.exec(t); if (m) return { s, n, why: m[0].toLowerCase() }; }
    return { s: 0, n: 'None', why: '' };
  }
  const crt = (text) => { const m = /CRT\s*(?:<|≤)?\s*(\d+)(?:\s*[–-]\s*(\d+))?/i.exec(String(text || '')); return m ? { v: +m[1], t: (m[2] ? m[1] + '–' + m[2] : m[1]) + ' s' } : null; };
  const avpu = (c, gcs) => { const n = parseInt(c.val, 10); if (c.lab === 'GCS' && isFinite(n)) return n >= 14 ? 'A' : n >= 9 ? 'V' : n > 3 ? 'P' : 'U'; const m = { 'Pain only': 'P', Voice: 'V', Drowsy: 'V', Lethargic: 'V', 'Semi-conscious': 'P', Unresponsive: 'U', Seizing: 'U', Floppy: 'P' }; if (c.none) return gcs >= 14 ? 'A' : gcs >= 9 ? 'V' : gcs > 3 ? 'P' : 'U'; return m[c.val] || 'A'; };
  const row = (n, v, s, normal, note) => ({ n, v, s, normal, note });
  const none = (n, normal) => row(n, 'No reading', null, normal);

  // o: { p, scn, exam, consc: {lab,val,none}, spo2, sbp } — spo2 / sbp are the monitor's readings, null when it can't read
  function assess(o) {
    const p = o.p, kid = !!p.paed, name = kid ? 'PEWS' : 'NEWS2', st = o.consc, out = { name, kid, rows: [] };
    if (kid && p.age < 0.03) out.na = 'PEWS isn’t used while a baby is being resuscitated at birth. Follow the newborn life support algorithm, which is led by breathing and heart rate.';
    else if (p.arrested) out.na = `This patient is in cardiac arrest, so ${name} doesn’t apply. Start CPR and call ${/community|home/.test(o.scn.setting) ? '999' : '2222'}.`;
    else if (p.ventilated || p.assisted || p.sga || /Anaesthetised|Sedated|Paralysed/.test(st.val)) out.na = `This patient is anaesthetised, sedated or having their breathing supported. ${name} is for patients breathing for themselves, so a score here would mislead. Use the monitor and the ventilator.`;
    else if (!kid && p.age < 16) out.na = 'NEWS2 isn’t used under 16.';
    else if (!kid && (p.pregnant || p.obstetric)) out.na = 'NEWS2 isn’t used in pregnancy beyond 20 weeks or soon after birth, because normal observations change. Use the maternity early warning score (MEWS).';
    if (kid && p.age >= 0.03) out.ranges = ranges(p.age);
    if (out.na) return out;
    const R = out.rows, hr = Math.round(p.hr), rr = Math.round(p.rr), t = +p.temp.toFixed(1), o2 = p.fio2 > 0.215;
    if (kid) {
      const a = band(p.age), d = distress(`${o.exam.A}. ${o.exam.B}`), c = crt(o.exam.C), pc = Math.round(p.fio2 * 100); out.band = a.name; out.bandId = a.id;
      R.push(row('Breathing rate', rr, score(a.rr, rr), rng(a.rr)), row('Work of breathing', d.n, d.s, 'None', d.why));
      R.push(o.spo2 == null ? none('SpO₂', '≥ 95%') : row('SpO₂', o.spo2 + '%', o.spo2 >= 95 ? 0 : o.spo2 >= 92 ? 1 : 4, '≥ 95%'));
      R.push(row('Oxygen', o2 ? pc + '%' : 'Air', !o2 ? 0 : pc >= 50 ? 4 : pc >= 30 ? 2 : 1, 'Air'), row('Heart rate', hr, score(a.hr, hr), rng(a.hr)));
      R.push(o.sbp == null ? none('Systolic BP', rng(a.sbp)) : row('Systolic BP', o.sbp, score(a.sbp, o.sbp), rng(a.sbp)));
      R.push(c ? row('Capillary refill', c.t, c.v >= 3 ? 2 : 0, '≤ 2 s') : none('Capillary refill', '≤ 2 s'));
      const A = avpu(st, p.gcs); out.extra = [['Consciousness', A === 'A' ? 'Alert' : { V: 'Voice (V)', P: 'Pain (P)', U: 'Unresponsive (U)' }[A]], ['Temperature', t.toFixed(1) + ' °C' + (t >= 38 ? ' — high' : t <= 36 ? ' — low' : '')]];
      out.total = R.reduce((x, r) => x + (r.s || 0), 0); const lv = out.total >= 13 ? 4 : out.total >= 9 ? 3 : out.total >= 5 ? 2 : out.total ? 1 : 0, la = A === 'V' ? 3 : A === 'A' ? 0 : 4; out.level = Math.max(lv, la); out.raised = la > lv;
      out.lab = ['No escalation from the score', 'Low', 'Medium', 'High', 'Emergency'][out.level];
      out.act = ['Carry on with routine observations.', 'Tell the nurse in charge and consider a medical review. Repeat observations within 60 minutes.', 'Medical review by an ST3 or above within 30 minutes. Monitor SpO₂ continuously.', 'Call for a rapid review now, to happen within 15 minutes, and discuss the plan with the consultant.', 'Call 2222 and say “paediatric medical emergency”. Immediate review.'][out.level];
      if (o.scn.setting === 'ed' && o.sbp != null) { const b = R.find((r) => r.n === 'Systolic BP').s; out.note = `Blood pressure isn’t scored on the first (triage) set in the emergency department, so the triage score would be ${out.total - b}. It is scored on every set after that.`; }
    } else {
      const s2 = (v) => (v <= 83 ? 3 : v <= 85 ? 2 : v <= 87 ? 1 : v <= 92 || !o2 ? 0 : v <= 94 ? 1 : v <= 96 ? 2 : 3);
      R.push(row('Breathing rate', rr, rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3, '12–20'));
      R.push(o.spo2 == null ? none('SpO₂', '≥ 96%') : row('SpO₂', o.spo2 + '%', o.spo2 <= 91 ? 3 : o.spo2 <= 93 ? 2 : o.spo2 <= 95 ? 1 : 0, '≥ 96%', 'scale 1'));
      R.push(row('Air or oxygen', o2 ? 'Oxygen' : 'Air', o2 ? 2 : 0, 'Air'));
      R.push(o.sbp == null ? none('Systolic BP', '111–219') : row('Systolic BP', o.sbp, o.sbp <= 90 ? 3 : o.sbp <= 100 ? 2 : o.sbp <= 110 ? 1 : o.sbp <= 219 ? 0 : 3, '111–219'));
      R.push(row('Pulse', hr, hr <= 40 ? 3 : hr <= 50 ? 1 : hr <= 90 ? 0 : hr <= 110 ? 1 : hr <= 130 ? 2 : 3, '51–90'));
      const g = parseInt(st.val, 10), alert = st.lab === 'GCS' && isFinite(g) ? g >= 15 : st.none ? p.gcs >= 15 : /Alert|Awake/.test(st.val);
      R.push(row('Consciousness', st.none ? (alert ? 'Alert' : 'GCS ' + p.gcs) : (st.lab === 'GCS' ? 'GCS ' : '') + st.val, alert ? 0 : 3, 'Alert', alert ? '' : 'new confusion or less than alert'));
      R.push(row('Temperature', t.toFixed(1) + ' °C', t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2, '36.1–38.0'));
      out.total = R.reduce((x, r) => x + (r.s || 0), 0); const red = R.some((r) => r.s === 3); out.level = out.total >= 7 ? 4 : out.total >= 5 ? 2 : red ? 2 : out.total ? 1 : 0;
      out.lab = out.total >= 7 ? 'High' : out.total >= 5 ? 'Medium' : red ? 'Low to medium: one observation scores 3' : out.total ? 'Low' : 'Low (0)';
      out.act = out.total >= 7 ? 'Emergency assessment by a team with critical care and airway skills. Monitor continuously.' : out.total >= 5 ? 'Urgent review by a clinician who can assess acutely ill patients. Observations at least hourly.' : red ? 'Urgent ward-based review to decide whether to escalate. Observations at least hourly.' : out.total ? 'Registered nurse decides whether to observe more often or escalate. Observations at least every 4 to 6 hours.' : 'Routine observations, at least every 12 hours.';
      if (o.spo2 != null && /COPD|hypercapn/i.test(o.scn.stem || '')) out.note = `SpO₂ is on scale 1. Scale 2 is only for patients a clinician has given an 88–92% target because of hypercapnic respiratory failure. On scale 2 this reading would score ${s2(o.spo2)}.`;
    }
    out.partial = R.some((r) => r.s == null); return out;
  }

  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function html(r) {
    const src = r.kid ? 'Bands and actions: NHS England national PEWS charts, November 2026. “Normal” here means the band that scores 0 for that age. Work of breathing and capillary refill come from the examination.' : 'Bands and actions: Royal College of Physicians, NEWS2 (2017).';
    const table = r.na ? `<p class="ews-na">${esc(r.na)}</p>` : `<div class="ews-top l${r.level}"><b class="ews-n">${r.partial ? '≥ ' : ''}${r.total}</b><div><strong>${esc(r.lab)}</strong><p>${esc(r.act)}</p></div></div>
      ${r.raised ? '<p class="ews-note">The number alone would sit lower. Reduced consciousness raises the level by itself on the PEWS chart, even though it adds no points.</p>' : ''}${r.partial ? '<p class="ews-note">The monitor or examination can’t give every reading, so the true score may be higher.</p>' : ''}
      <table class="ews-t"><thead><tr><th>Observation</th><th>Now</th><th>${r.kid ? 'Normal' : 'Scores 0'}</th><th>Score</th></tr></thead><tbody>${r.rows.map((x) => `<tr><th scope="row">${x.n}</th><td>${esc(x.v)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</td><td>${x.normal}</td><td><span class="ews-s s${x.s == null ? 'x' : x.s}">${x.s == null ? '–' : x.s}</span></td></tr>`).join('')}${(r.extra || []).map(([a, b]) => `<tr><th scope="row">${a}</th><td>${esc(b)}</td><td></td><td><small>not scored</small></td></tr>`).join('')}</tbody></table>${r.note ? `<p class="ews-note">${esc(r.note)}</p>` : ''}`;
    const ages = r.kid ? `<h3 class="ews-h">Normal observations by age</h3><table class="ews-t"><thead><tr><th>Age</th><th>Heart rate</th><th>Breathing rate</th><th>Systolic BP</th></tr></thead><tbody>${AGE.map((a) => `<tr class="${r.ranges && r.ranges.name === a.name ? 'me' : ''}"><th scope="row">${a.name}${r.ranges && r.ranges.name === a.name ? ' <small>this patient</small>' : ''}</th><td>${rng(a.hr)}</td><td>${rng(a.rr)}</td><td>${rng(a.sbp)}</td></tr>`).join('')}</tbody></table><p class="ews-note">All ages: SpO₂ 95% or more, capillary refill 2 seconds or less. The charts flag a temperature of 38 °C or more, or 36 °C or less.</p>` : '';
    return table + ages + `<p class="ews-src">${src} For training only.</p>`;
  }
  S.EWS = { AGE, rrBad, band, ranges, score, distress, crt, assess, html };
})();

/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Procedure content for procedures.js. Option verdicts: best (right), ok (acceptable), wrong (mistake), harm (unsafe).
 * Guidance checked December 2026: DAS 2025 (unanticipated difficult tracheal intubation), DAS/ICS/FICM/RCoA 2018 (critically ill adults),
 * Association of Anaesthetists Safe vascular access 2025, AAGBI arterial line sampling 2014, MHRA Drug Safety Update May 2023,
 * BTS Guideline for pleural disease and Clinical Statement on pleural procedures 2023, NPSA RRR003 (2008), epic3 (2014), NatSSIPs 2 (2023). */
(function () {
  'use strict';
  const S = (window.Sim = window.Sim || {});
  const PR = S.Proc; if (!PR) return;

  PR.ref({
    DAS25: 'Ahmad I, El-Boghdadly K, Iliff H, et al. Difficult Airway Society 2025 guidelines for management of unanticipated difficult tracheal intubation in adults. <i>Br J Anaesth</i> 2026;136(1):283–307.',
    ICU18: 'Higgs A, McGrath BA, Goddard C, et al. Guidelines for the management of tracheal intubation in critically ill adults (DAS, ICS, FICM, RCoA). <i>Br J Anaesth</i> 2018;120(2):323–352.',
    NAP4: 'Cook TM, Woodall N, Frerk C (eds). 4th National Audit Project of the Royal College of Anaesthetists and the Difficult Airway Society: major complications of airway management in the UK. RCoA, 2011.',
    CAPNO: 'Cook TM, Harrop-Griffiths W. Capnography prevents avoidable deaths. <i>BMJ</i> 2019;364:l439.',
    SVA25: 'Johnston AJ, Simpson MJ, McCormack V, et al. Association of Anaesthetists guidelines: safe vascular access 2025. <i>Anaesthesia</i> 2025;80(11):1381–1396.',
    EPIC3: 'Loveday HP, Wilson JA, Pratt RJ, et al. epic3: national evidence-based guidelines for preventing healthcare-associated infections in NHS hospitals in England. <i>J Hosp Infect</i> 2014;86(S1):S1–S70.',
    NATSSIPS: 'Centre for Perioperative Care. National Safety Standards for Invasive Procedures 2 (NatSSIPs 2). 2023.',
    NEVER: 'NHS England. Never Events policy and framework: retained foreign object post procedure (includes guidewires).',
    ALINE14: 'Cook TM, Gupta KJ, Hartle A. Arterial line blood sampling: preventing hypoglycaemic brain injury 2014 (AAGBI safety guideline). <i>Anaesthesia</i> 2014;69:380–385.',
    MHRA23: 'MHRA Drug Safety Update (May 2023). Glucose solutions: recommendations to minimise the risks associated with the accidental use of glucose solutions instead of saline solutions in arterial lines.',
    HSSIB: 'Health Services Safety Investigations Body. The use of an appropriate flush fluid with arterial lines (investigation report).',
    BTSP23: 'Asciak R, Bedawi EO, Bhatnagar R, et al. British Thoracic Society Clinical Statement on pleural procedures. <i>Thorax</i> 2023;78(Suppl 3):s43–s68.',
    BTSG23: 'Roberts ME, Rahman NM, Maskell NA, et al. British Thoracic Society Guideline for pleural disease. <i>Thorax</i> 2023;78(Suppl 3):s1–s42.',
    NPSA08: 'National Patient Safety Agency. Rapid Response Report NPSA/2008/RRR003: Risks of chest drain insertion. 2008.',
  });

  // ---------------------------------------------------------------- drawings
  const SVG_TRIANGLE = `<svg viewBox="0 0 520 420" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Right side of the chest, patient semi-recumbent with the arm above the head">
    <rect width="520" height="420" fill="var(--surface2)"/>
    <path d="M196 124 C168 84 150 44 146 0 L236 0 C238 40 252 78 276 108 Z" fill="#e3bba3" stroke="#b98d74" stroke-width="2"/>
    <path d="M120 420 C104 330 108 226 138 156 C158 114 198 98 240 102 L300 106 C352 112 404 142 424 204 C442 266 440 350 432 420 Z" fill="#f0cdb8" stroke="#b98d74" stroke-width="2"/>
    <g stroke="#d6ab92" stroke-width="2.5" fill="none" opacity=".9">${[142, 170, 198, 226, 254, 282, 310, 338, 366, 394].map((y) => `<path d="M${132 + (y > 200 ? 0 : 10)} ${y} C230 ${y + 16} 330 ${y + 16} 430 ${y - 8}"/>`).join('')}</g>
    <path d="M282 108 C300 160 318 206 336 250" stroke="#9c4a2a" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M226 112 C212 160 198 206 184 250" stroke="#7b3f8c" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M140 254 L432 254" stroke="#3b4b6b" stroke-width="2.5" stroke-dasharray="7 6"/>
    <circle cx="378" cy="246" r="7" fill="#c98b78"/>
    <path class="reveal" d="M254 132 L334 250 L186 250 Z" fill="rgba(46,160,90,.28)" stroke="#2e9d5a" stroke-width="2.5"/>
    <g class="jlabel" font-family="system-ui" font-size="13" font-weight="700"><text x="300" y="148" fill="#9c4a2a">Pectoralis major</text><text x="88" y="190" fill="#7b3f8c">Latissimus dorsi</text><text x="388" y="276" fill="#3b4b6b">Nipple line (5th ICS)</text><text x="262" y="96" fill="#5b4a3a">Axilla</text></g>
    <g font-family="system-ui" font-size="12" fill="var(--muted)"><text x="440" y="120">Anterior →</text><text x="20" y="120">← Posterior</text><text x="20" y="20">Head ↑ (arm above head)</text></g>
  </svg>`;
  const ZONES_TRIANGLE = [
    { circle: [252, 112, 24], v: 'harm', label: 'Too high, in the axilla', why: 'The apex of the axilla is close to the axillary artery and vein and the brachial plexus; the long thoracic nerve runs down its medial wall. Stay just below the axilla.' },
    { rect: [100, 258, 360, 170], v: 'harm', label: 'Below the 5th intercostal space', why: 'Too low: the diaphragm rises on expiration, so you risk the liver (right) or spleen (left). Stay at or above the nipple line.' },
    { poly: [[254, 128], [336, 252], [184, 252]], v: 'best', label: 'In the safe triangle', why: 'Bordered by the anterior border of latissimus dorsi, the lateral border of pectoralis major and a line at the level of the nipple (5th intercostal space), with the apex just below the axilla.' },
    { poly: [[282, 104], [460, 104], [460, 256], [336, 252]], v: 'wrong', label: 'Through pectoralis major', why: 'Medial to the lateral border of pectoralis major you go through more muscle (more pain, more bleeding) and towards the internal thoracic vessels and breast tissue.' },
    { poly: [[60, 104], [226, 112], [184, 252], [60, 256]], v: 'wrong', label: 'Behind latissimus dorsi', why: 'Posterior drains are uncomfortable to lie on and kink. They are only used for loculated collections under image guidance.' },
  ];

  const SVG_RIB = `<svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Close-up of an intercostal space between two ribs">
    <rect width="520" height="300" fill="#f4dccf"/>
    <g stroke="#d9a993" stroke-width="2">${Array.from({ length: 22 }, (_, i) => `<path d="M${30 + i * 22} 96 l20 108"/>`).join('')}</g>
    <rect x="40" y="40" width="440" height="56" rx="24" fill="#efe7d6" stroke="#bda98a" stroke-width="3"/>
    <rect x="40" y="204" width="440" height="56" rx="24" fill="#efe7d6" stroke="#bda98a" stroke-width="3"/>
    <circle cx="226" cy="104" r="8" fill="#3d6fd1"/><circle cx="252" cy="105" r="7" fill="#d43c3c"/><circle cx="276" cy="104" r="6" fill="#e2b93b"/>
    <g class="jlabel" font-family="system-ui" font-size="13" font-weight="700" fill="#5b4a3a"><text x="300" y="112">Vein · Artery · Nerve</text><text x="60" y="74">Rib above</text><text x="60" y="238">Rib below</text></g>
    <path class="reveal" d="M40 190 h440" stroke="#2e9d5a" stroke-width="3" stroke-dasharray="8 6"/>
    <g font-family="system-ui" font-size="12" fill="#5b4a3a"><text x="410" y="20">Skin surface view</text></g>
  </svg>`;
  const ZONES_RIB = [
    { rect: [40, 40, 440, 56], v: 'wrong', label: 'That’s the rib', why: 'You’ll hit bone. Walk off the top of the rib below.' },
    { rect: [40, 204, 440, 56], v: 'wrong', label: 'That’s the rib', why: 'You’ll hit bone. Go just over its upper border.' },
    { rect: [40, 96, 440, 38], v: 'harm', label: 'Just under the rib above', why: 'The intercostal vein, artery and nerve run in the groove on the underside of each rib. Injury causes haemothorax and intercostal neuralgia.' },
    { rect: [40, 134, 440, 44], v: 'ok', label: 'Middle of the space', why: 'Acceptable, but aim just above the rib below to stay as far as possible from the main neurovascular bundle.' },
    { rect: [40, 178, 440, 26], v: 'best', label: 'Just above the rib below', why: 'The neurovascular bundle is under the rib above, so passing just over the upper border of the rib below is safest.' },
  ];

  const SVG_LEVEL = `<svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Side view of a patient lying flat on a bed">
    <rect width="520" height="300" fill="var(--surface2)"/>
    <rect x="30" y="200" width="470" height="22" rx="6" fill="#9fb3d1"/><rect x="40" y="222" width="10" height="60" fill="#7a8fb0"/><rect x="480" y="222" width="10" height="60" fill="#7a8fb0"/>
    <circle cx="72" cy="168" r="28" fill="#f0cdb8" stroke="#b98d74" stroke-width="2"/>
    <path d="M98 160 C110 132 150 124 210 124 C270 124 320 130 360 142 L470 166 C484 170 486 196 470 198 L100 198 C94 190 94 172 98 160 Z" fill="#f0cdb8" stroke="#b98d74" stroke-width="2"/>
    <path d="M150 150 C200 160 250 162 300 158" stroke="#d6ab92" stroke-width="3" fill="none"/>
    <circle class="reveal" cx="215" cy="168" r="9" fill="#2e9d5a"/>
    <path class="reveal" d="M215 168 H500" stroke="#2e9d5a" stroke-width="2" stroke-dasharray="6 5"/>
    <g font-family="system-ui" font-size="12" fill="var(--muted)"><text x="40" y="30">Tap where the transducer should be levelled</text></g>
    <g class="jlabel" font-family="system-ui" font-size="12" font-weight="700" fill="#5b4a3a"><text x="190" y="116">Sternum</text><text x="140" y="246" fill="#3b4b6b">Mattress</text></g>
  </svg>`;
  const ZONES_LEVEL = [
    { circle: [215, 168, 18], v: 'best', label: 'Phlebostatic axis', why: '4th intercostal space in the mid-axillary line, level with the right atrium. Level the transducer here, then zero it to air.' },
    { circle: [215, 130, 16], v: 'wrong', label: 'Front of the chest', why: 'Too high: a transducer above the heart under-reads, by about 7.5 mmHg for every 10 cm.' },
    { rect: [30, 198, 470, 28], v: 'wrong', label: 'Level with the mattress', why: 'Too low: the transducer below the heart over-reads.' },
    { circle: [72, 168, 30], v: 'wrong', label: 'At the ear (tragus)', why: 'Some neurocritical care units level at the tragus to estimate cerebral perfusion pressure. For systemic blood pressure, use the phlebostatic axis.' },
  ];

  const SVG_WINDOWS = `<svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Four ultrasound windows down the left posterior chest">
    <rect width="520" height="300" fill="#0b0b0e"/>
    <rect x="0" y="0" width="520" height="40" fill="#5a5a5e"/>
    <g>${[[120, 140], [240, 260], [360, 380]].map(([a, b]) => `<rect x="${a}" y="40" width="${b - a}" height="260" fill="#000"/><path d="M${a} 44 Q${(a + b) / 2} 30 ${b} 44" stroke="#e8e8e8" stroke-width="4" fill="none"/>`).join('')}</g>
    <g fill="#9a9aa0" opacity=".9"><rect x="20" y="40" width="100" height="10"/>${[78, 126, 174, 222].map((y) => `<rect x="24" y="${y}" width="92" height="4" opacity=".6"/>`).join('')}</g>
    <rect x="140" y="40" width="100" height="16" fill="#050505"/><rect x="140" y="56" width="100" height="244" fill="#6b6b70" opacity=".8"/>
    <rect x="260" y="40" width="100" height="200" fill="#030303"/><path d="M262 210 Q300 170 312 232 L262 240 Z" fill="#7c7c82"/><path d="M260 262 Q310 240 360 258" stroke="#e8e8e8" stroke-width="5" fill="none"/><rect x="260" y="264" width="100" height="36" fill="#5d5d62"/>
    <rect x="380" y="40" width="120" height="28" fill="#030303"/><path d="M380 74 Q440 58 500 76" stroke="#ededed" stroke-width="5" fill="none"/><rect x="380" y="80" width="120" height="220" fill="#5d5d62"/>
    <g font-family="system-ui" font-size="12" font-weight="700" fill="#ffe680"><text x="44" y="292">A (upper)</text><text x="168" y="292">B</text><text x="290" y="226">C</text><text x="416" y="292">D (lower)</text></g>
    <g fill="#fff" font-family="system-ui" font-size="11">${[1, 2, 3, 4].map((c) => `<rect x="508" y="${40 + c * 56}" width="8" height="2"/><text x="494" y="${44 + c * 56}">${c}</text>`).join('')}</g>
    <g class="jlabel" font-family="system-ui" font-size="11" fill="#7fd1ff"><text x="24" y="66">air / A-lines</text><text x="144" y="72">thin rim</text><text x="266" y="64">effusion</text><text x="384" y="100">diaphragm</text></g>
  </svg>`;
  const ZONES_WINDOWS = [
    { rect: [20, 40, 100, 260], v: 'wrong', label: 'Aerated lung', why: 'Bright pleural line with A-line reverberations: there is no fluid in this window.' },
    { rect: [140, 40, 100, 260], v: 'wrong', label: 'Only a thin rim of fluid', why: 'Less than 1 cm of fluid over moving lung: little margin for error and a high risk of puncturing lung.' },
    { rect: [260, 40, 100, 260], v: 'best', label: 'Deep pocket, diaphragm well below', why: 'A deep anechoic pocket (over 3 cm) through the whole respiratory cycle, with the diaphragm and spleen clearly below: the safest window.' },
    { rect: [380, 40, 120, 260], v: 'harm', label: 'Diaphragm and spleen just below', why: 'Too low: the diaphragm moves up with expiration and the spleen sits right under it.' },
  ];

  const SVG_CXR = `<svg viewBox="0 0 400 420" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schematic chest X-ray with a right internal jugular line">
    <rect width="400" height="420" fill="#0c0c10"/>
    <path d="M40 90 C60 60 140 50 178 70 L176 380 C120 392 60 380 40 340 Z" fill="#2b2b33"/><path d="M360 90 C340 60 260 50 222 70 L224 380 C280 392 340 380 360 340 Z" fill="#2b2b33"/>
    <rect x="186" y="0" width="28" height="420" fill="#8b8b90" opacity=".55"/>
    <path d="M150 250 C140 300 150 350 200 370 C260 380 300 350 300 300 C300 250 260 230 210 232 Z" fill="#a6a6ab" opacity=".75"/>
    <path d="M176 70 L176 250" stroke="#b8b8bd" stroke-width="14" opacity=".45"/>
    <path d="M194 0 L194 186 L170 222 M206 186 L232 222 M194 186 L206 186 M206 0 L206 186" stroke="#060608" stroke-width="7" fill="none"/>
    <path d="M30 70 C90 82 150 82 186 74 M370 70 C310 82 250 82 214 74" stroke="#cfcfd4" stroke-width="7" fill="none"/>
    <path d="M120 0 C128 30 150 50 168 66 C174 72 176 88 176 112" stroke="#f2f2f2" stroke-width="3" fill="none" stroke-dasharray="1 0"/>
    <g class="jlabel" font-family="system-ui" font-size="12" font-weight="700" fill="#7fd1ff"><text x="212" y="182">Carina</text><text x="60" y="160">SVC</text><text x="70" y="310">Right atrium</text></g>
    <path class="reveal" d="M164 186 h26 v40 h-26 z" fill="rgba(46,160,90,.35)" stroke="#2e9d5a" stroke-width="2"/>
    <g font-family="system-ui" font-size="11" fill="#bbb"><text x="10" y="410">R</text><text x="382" y="410">L</text></g>
  </svg>`;
  const ZONES_CXR = [
    { rect: [158, 178, 40, 56], v: 'best', label: 'Lower SVC / cavo-atrial junction', why: 'At or just below the level of the carina, the tip sits in the lower SVC, parallel to the vessel wall. For upper-body lines aim for the lower SVC, cavo-atrial junction or high right atrium.' },
    { rect: [140, 236, 80, 120], v: 'wrong', label: 'Deep in the right atrium', why: 'Too deep for a short-term CVC: arrhythmias and, rarely, perforation and tamponade. Withdraw 2–3 cm and re-image.' },
    { rect: [158, 96, 40, 82], v: 'wrong', label: 'High in the SVC', why: 'Too high: the tip may abut the vessel wall, which raises the risk of thrombosis, malfunction and (with irritant drugs) erosion.' },
    { rect: [200, 96, 70, 50], v: 'wrong', label: 'Left brachiocephalic vein', why: 'From the right IJ the catheter should go straight down. A tip crossing to the left has gone up the wrong vein.' },
    { rect: [110, 0, 80, 96], v: 'wrong', label: 'In the neck', why: 'That’s still in the internal jugular vein — not central.' },
  ];

  const SVG_BAGS = `<svg viewBox="0 0 520 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Three 500 mL infusion bags">
    <rect width="520" height="260" fill="var(--surface2)"/>
    ${[['Sodium Chloride', '0.9% w/v', 'Intravenous infusion BP', 20], ['Glucose', '5% w/v', 'Intravenous infusion BP', 190], ['Compound Sodium', 'Lactate', '(Hartmann’s) Infusion BP', 360]].map(([a, b, c, x]) => `
      <g transform="translate(${x} 18)"><rect x="10" y="0" width="120" height="20" rx="6" fill="#d7e0ee"/><rect x="0" y="16" width="140" height="196" rx="18" fill="#f8fbff" stroke="#9fb3d1" stroke-width="2"/>
      <rect x="12" y="40" width="116" height="110" rx="6" fill="#fff" stroke="#c9d6ea"/><text x="70" y="64" text-anchor="middle" font-family="system-ui" font-weight="800" font-size="${a.length > 12 ? 12 : 14}" fill="#1f4fa8">${a}</text><text x="70" y="84" text-anchor="middle" font-family="system-ui" font-weight="800" font-size="16" fill="#1f4fa8">${b}</text><text x="70" y="104" text-anchor="middle" font-family="system-ui" font-size="9" fill="#5a6b8c">${c}</text><text x="70" y="136" text-anchor="middle" font-family="system-ui" font-weight="700" font-size="16" fill="#1f4fa8">500 mL</text>
      <rect x="62" y="212" width="16" height="22" fill="#c9d6ea"/></g>`).join('')}
  </svg>`;
  const ZONES_BAGS = [
    { rect: [20, 18, 140, 230], v: 'best', label: '0.9% sodium chloride', why: '0.9% sodium chloride is the recommended flush. Heparin isn’t needed. In a pressure bag at 300 mmHg the flush device delivers about 3 mL/h.' },
    { rect: [190, 18, 140, 230], v: 'harm', label: '5% glucose', why: 'A glucose flush contaminates every sample from the line: falsely high glucose → insulin → hypoglycaemic brain injury and death (NPSA 2008, AAGBI 2014, MHRA 2023, HSSIB). The bags look alike: read the label and check it with a second person.' },
    { rect: [360, 18, 140, 230], v: 'wrong', label: 'Hartmann’s', why: 'Not the standard flush fluid. Use 0.9% sodium chloride.' },
  ];

  // ---------------------------------------------------------------- ultrasound set-ups
  const US_NECK = {
    label: 'Right neck · linear probe · transverse',
    bands: [{ x: 210, y: 50, rx: 190, ry: 24, c: 'rgba(255,255,255,.08)' }, { x: 380, y: 150, rx: 50, ry: 40, c: 'rgba(255,255,255,.05)' }],
    vessels: [
      { x: 220, y: 110, rx: 58, ry: 40, kind: 'vein', target: true, label: 'IJV', okText: 'Internal jugular vein', why: 'Oval, thin-walled, lateral to the carotid and fully compressible. It gets bigger with head-down tilt or a Valsalva.', tentMax: 18 },
      { x: 335, y: 132, rx: 30, ry: 30, kind: 'artery', label: 'Carotid', pickText: 'That’s the carotid artery', needleText: 'Carotid puncture', why: 'Round, thick-walled and pulsatile, and it doesn’t compress. Withdraw, apply firm pressure for 5–10 minutes (not enough to stop flow) and check for a haematoma. Never dilate.' },
    ],
  };
  const US_WRIST = {
    label: 'Left wrist · linear probe · transverse',
    flashLabel: 'Flashback chamber',
    bands: [{ x: 140, y: 74, rx: 40, ry: 13, c: 'rgba(255,255,255,.22)' }, { x: 260, y: 250, rx: 290, ry: 10, c: 'rgba(255,255,255,.38)' }],
    vessels: [
      { x: 262, y: 90, rx: 14, ry: 14, kind: 'artery', target: true, label: 'Radial a.', okText: 'Radial artery', why: 'Round, pulsatile and hard to compress, with a small vein either side.' },
      { x: 232, y: 88, rx: 7, ry: 5, kind: 'vein', label: 'v.', pickText: 'That’s a vena comitans', needleText: 'Needle in a vena comitans', why: 'A small, compressible vein running alongside the artery.' },
      { x: 292, y: 92, rx: 7, ry: 5, kind: 'vein', label: 'v.', pickText: 'That’s a vena comitans', needleText: 'Needle in a vena comitans', why: 'A small, compressible vein running alongside the artery.' },
    ],
  };

  // =====================================================================
  // 1. RSI and tracheal intubation
  // =====================================================================
  const larPrompt = 'Rocuronium given; wait about 60 seconds for full relaxation. Advance the blade into the vallecula, lift along the handle and only pass the tube when you can see it go through the cords (or a bougie with clicks and hold-up). <span class="muted small">Use the sliders and buttons.</span>';
  PR.add({
    id: 'proc-rsi', title: 'Rapid sequence induction and tracheal intubation', short: 'RSI and intubation', icon: 'airway', tone: 'em', fields: ['EM', 'ICU', 'Anaes'],
    blurb: 'A critically ill, hypoxic and hypotensive patient in ED resus: plan, optimise, induce, intubate with a videolaryngoscope and confirm with capnography.',
    stem: 'Mrs Hughes, 64, 70 kg, severe community-acquired pneumonia. On high-flow nasal oxygen 60 L/min, FiO₂ 1.0, she is tiring. GCS 14. Airway: Mallampati 2, good mouth opening, normal neck movement. You lead the intubation in ED resus with an ODP and two nurses.',
    vitals: { hr: 118, bp: '96/58', spo2: 88, rr: 38, alarm: ['spo2'] },
    refs: ['DAS25', 'ICU18', 'NAP4', 'CAPNO'],
    keyPoints: [
      'Resuscitate before you intubate: positive-pressure preoxygenation, apnoeic oxygenation, fluids and a pressor ready.',
      'Halve the dose in shock (ketamine 0.5–1 mg/kg) and use rocuronium 1.2 mg/kg.',
      'Videolaryngoscopy first; no more than three attempts (a fourth only by a more experienced colleague).',
      'No trace = wrong place. A sustained capnography waveform is the only reliable confirmation.',
      'Expect trouble after the tube goes in: hypotension, desaturation and displacement.',
    ],
    stages: [
      { id: 'risk', kind: 'multi', title: 'Assess the risk', prompt: 'Which features make this a <b>physiologically difficult</b> intubation?', selectNote: 'every feature that applies',
        options: [
          { t: 'Hypoxaemia despite maximal oxygen (SpO₂ 88% on FiO₂ 1.0)', v: 'best', why: 'Little or no safe apnoea time: she will desaturate within seconds of induction.' },
          { t: 'Hypotension and tachycardia', v: 'best', why: 'Induction agents and positive-pressure ventilation both cut venous return: expect post-induction hypotension or arrest.' },
          { t: 'Very high respiratory drive (RR 38)', v: 'best', why: 'High CO₂ production and acidosis worsen quickly once she stops breathing; you will need to match her minute ventilation after intubation.' },
          { t: 'Aspiration risk', v: 'ok', why: 'True of every emergency intubation, which is why we do an RSI.' },
          { t: 'Mallampati 2', v: 'wrong', why: 'This airway looks anatomically straightforward. The danger here is physiological.' },
          { t: 'Age 64', v: 'wrong', why: 'Not in itself a predictor of a difficult intubation.' },
        ], teach: 'DAS 2025 asks you to plan for the physiologically difficult airway as well as the anatomically difficult one.' },
      { id: 'kit', kind: 'multi', title: 'Check the kit', prompt: 'Run the intubation checklist. Select everything that should be on the trolley and ready <b>before</b> induction.',
        options: [
          { t: 'Videolaryngoscope with a Macintosh-shaped blade, plus a direct laryngoscope as backup', v: 'best', why: 'DAS 2025: videolaryngoscopy first-line to maximise first-pass success.' },
          { t: 'Bougie', v: 'best' },
          { t: 'Cuffed tubes size 7.0 and 6.0, cuffs checked', v: 'best', why: 'A 7.0 suits most adult women; have a smaller size ready.' },
          { t: 'Waveform capnography connected to the circuit', v: 'best', why: 'Mandatory for every intubation in every location.' },
          { t: 'Suction on, Yankauer under the pillow', v: 'best' },
          { t: 'Second-generation supraglottic airway (size 4) for Plan B', v: 'best' },
          { t: 'Facemask, oro- and nasopharyngeal airways, bag or Waters circuit', v: 'best' },
          { t: 'Front-of-neck access kit: size 10 scalpel, bougie, 6.0 cuffed tube', v: 'best', why: 'Plan D must be within reach before you start.' },
          { t: 'Nasal cannula for apnoeic oxygenation', v: 'best' },
          { t: '10 mL syringe, tube tie and cuff manometer', v: 'best' },
          { t: 'Colorimetric CO₂ detector instead of waveform capnography', v: 'wrong', why: 'Not reliable enough. Waveform capnography is the standard.' },
          { t: 'Uncuffed tube', v: 'wrong', why: 'Adults need a cuffed tube to protect against aspiration and allow PEEP.' },
          { t: 'Magill forceps', v: 'ok', why: 'Handy for foreign bodies or nasal tubes; not essential here.' },
        ] },
      { id: 'optimise', kind: 'multi', title: 'Resuscitate before you intubate', prompt: 'She is hypoxic and hypotensive. What do you do <b>before</b> induction?',
        options: [
          { t: 'Preoxygenate with CPAP/NIV (PEEP 5–10 cmH₂O, FiO₂ 1.0) for 3 minutes, aiming for EtO₂ ≥ 85%', v: 'best', why: 'Positive pressure recruits lung that high-flow alone may not, which buys apnoea time.' },
          { t: 'Keep nasal oxygen running for apnoeic oxygenation', v: 'best' },
          { t: 'Sit her head-up 25–30° (ramped)', v: 'best', why: 'Improves functional residual capacity, preoxygenation and the view.' },
          { t: 'Fluid bolus running, metaraminol drawn up, two working cannulas', v: 'best' },
          { t: 'Brief the team: roles, Plans A–D and the SpO₂ at which you will stop', v: 'best', why: 'Verbalising the plan and stop points is central to DAS 2025 human-factors guidance.' },
          { t: 'Wait until SpO₂ reaches 100% before starting', v: 'wrong', why: 'Unrealistic with shunt from consolidation. Aim for the best achievable and EtO₂ ≥ 85%, then go.' },
          { t: 'Give IV midazolam so she tolerates the NIV mask', v: 'harm', why: 'Sedation before you are ready risks apnoea, aspiration and arrest in a tiring patient.' },
        ], after: { vitals: { spo2: 94, bp: '104/62', alarm: [] } } },
      { id: 'drugs', kind: 'choose', title: 'Choose the induction drugs', prompt: '70 kg, BP 104/62 after fluid. Which induction is most appropriate?',
        options: [
          { t: 'Ketamine 1 mg/kg (70 mg) + rocuronium 1.2 mg/kg (about 85 mg), metaraminol ready', v: 'best', why: 'Ketamine preserves sympathetic tone; reduce the dose in shock. High-dose rocuronium gives good intubating conditions in about 60 s and can be reversed with sugammadex 16 mg/kg.' },
          { t: 'Ketamine 1 mg/kg + suxamethonium 1.5 mg/kg', v: 'ok', why: 'Reasonable if there is no contraindication (hyperkalaemia, burns or immobility over 24–48 h, neuromuscular disease). Don’t count on her waking in time to rescue a failed airway.' },
          { t: 'Propofol 2.5 mg/kg + rocuronium 1.2 mg/kg', v: 'harm', why: 'Full-dose propofol in a hypotensive septic patient is likely to cause profound hypotension or cardiac arrest.' },
          { t: 'Midazolam 5 mg alone, no neuromuscular blocker', v: 'wrong', why: 'Poor intubating conditions, more attempts and more aspiration. Neuromuscular blockade improves first-pass success.' },
          { t: 'Thiopental 5 mg/kg + suxamethonium', v: 'wrong', why: 'Full-dose thiopental carries the same haemodynamic risk as full-dose propofol.' },
        ], teach: 'In shock, halve the dose and allow longer for it to work: circulation is slow and the brain gets a larger share of a reduced cardiac output.' },
      { id: 'laryngo', kind: 'laryngo', title: 'Laryngoscopy', prompt: larPrompt, vitals: { spo2: 97, bp: '98/60', alarm: [] }, lar: { maxAttempts: 3, spo2Start: 97, desatStart: 45, desatRate: 0.3 },
        teach: 'First-pass success matters most in the critically ill: each extra attempt raises the risk of desaturation, aspiration and arrest.' },
      { id: 'confirm', kind: 'choose', title: 'Confirm placement', prompt: 'Cuff up, ventilating. The capnograph shows this. What confirms tracheal placement?', visual: { type: 'capno', shape: 'normal', rr: 16 },
        options: [
          { t: 'A sustained capnography waveform over several breaths', v: 'best', why: 'The definitive check: a repeated waveform, not just a number.' },
          { t: 'Equal breath sounds on auscultation', v: 'wrong', why: 'Helps detect endobronchial intubation, but auscultation cannot exclude oesophageal placement — a lesson from NAP4.' },
          { t: 'Misting in the tube', v: 'wrong', why: 'Happens with oesophageal tubes too.' },
          { t: 'SpO₂ holding at 95%', v: 'wrong', why: 'Saturations can stay up for minutes after an oesophageal intubation.' },
        ], after: { vitals: { etco2: 6.1 } }, teach: 'No trace = wrong place. Even in cardiac arrest with good CPR you should see a (low) trace.' },
      { id: 'depth', kind: 'choose', title: 'Secure the tube', prompt: 'Choose the depth and cuff pressure for this 64-year-old woman.',
        options: [
          { t: 'About 20–22 cm at the teeth; cuff 20–30 cmH₂O on a manometer; tie secured without compressing the neck veins', v: 'best' },
          { t: '26 cm at the teeth; cuff inflated until the pilot balloon feels firm', v: 'wrong', why: 'Too deep for most women: risk of right main bronchus intubation. Feel is unreliable; high cuff pressures cause mucosal ischaemia.' },
          { t: '17 cm at the teeth; cuff 50 cmH₂O', v: 'wrong', why: 'Too shallow (the cuff may sit at the cords) and the pressure is too high.' },
        ] },
      { id: 'post', kind: 'multi', title: 'After intubation', prompt: 'Select what you do now.',
        options: [
          { t: 'Lung-protective ventilation: tidal volume 6 mL/kg ideal body weight, PEEP 8–10, FiO₂ titrated to the SpO₂ target', v: 'best' },
          { t: 'Respiratory rate set to match her pre-intubation minute ventilation, then check a blood gas', v: 'best', why: 'A low rate lets CO₂ and acidosis climb quickly.' },
          { t: 'Start sedation and analgesia infusions, watching the blood pressure', v: 'best' },
          { t: 'Orogastric tube', v: 'best' },
          { t: 'Chest X-ray for tube position, lines and pneumothorax', v: 'best' },
          { t: 'Document view, device, attempts, drugs and any difficulty', v: 'best' },
          { t: 'Ventilate at 10 mL/kg of actual body weight', v: 'wrong', why: 'Large tidal volumes injure lungs. Use ideal (predicted) body weight.' },
          { t: 'Rate 10/min to let her rest', v: 'wrong', why: 'Her pre-intubation minute ventilation was very high; a low rate causes dangerous acidosis.' },
        ], teach: 'The minutes after intubation are high-risk: hypotension, desaturation and tube displacement are common.' },
    ],
    problems: [
      { id: 'grade3', title: 'Grade 3 view', after: 'laryngo', refs: ['DAS25'],
        mod: { laryngo: { prompt: 'Rocuronium given. This larynx is anterior: even with the blade in the vallecula, all you can see is the epiglottis. Optimise the view and use your adjuncts. <span class="muted small">Use the sliders and buttons.</span>', lar: { grade3: true, maxAttempts: 3, spo2Start: 97, desatStart: 55, desatRate: 0.3 } } },
        summary: 'An anterior larynx gave a Cormack–Lehane 3a view. Optimise first: blade tip in the vallecula, lift, external laryngeal manipulation, then a bougie (feel for clicks and hold-up) and railroad the tube.',
        teach: 'With a poor view, optimise one thing at a time — position, blade, lift, external laryngeal manipulation, bougie — rather than repeating the same attempt.' },
      { id: 'desat', title: 'Desaturation during laryngoscopy', after: 'laryngo', refs: ['DAS25', 'ICU18'],
        mod: { laryngo: { vitals: { spo2: 93, alarm: [] }, prompt: 'Despite preoxygenation she only reached SpO₂ 93% before induction. Rocuronium given. Watch the saturations closely. <span class="muted small">Use the sliders and buttons.</span>', lar: { maxAttempts: 3, spo2Start: 93, desatStart: 4, desatRate: 0.9, expectAbandon: true } } },
        summary: 'Saturations fell fast during the first attempt. The right move is to abandon, reoxygenate with a two-person facemask technique and optimise before trying again.',
        teach: 'Agree a stop point before you start, and say it aloud. Abandoning to reoxygenate is not failure.' },
      { id: 'notrace', title: 'No capnography trace', after: 'laryngo', refs: ['NAP4', 'CAPNO', 'DAS25'],
        stages: [
          { id: 'nt1', kind: 'choose', title: 'Flat capnograph', prompt: 'You passed the tube and inflated the cuff. After five breaths the capnograph shows this. SpO₂ 93% and falling. A nurse says, “I can hear breath sounds on both sides.”', visual: { type: 'capno', shape: 'none' }, vitals: { spo2: 91, etco2: 0, alarm: ['spo2', 'etco2'] },
            options: [
              { t: 'Treat it as oesophageal: remove the tube, reoxygenate by facemask, then reattempt', v: 'best', why: 'No trace = wrong place.' },
              { t: 'A five-second check that the sampling line is connected; if still flat, take the tube out', v: 'ok', why: 'Reasonable if it is quick. Don’t let it delay removal.' },
              { t: 'Keep ventilating: breath sounds are equal, so the tube must be in', v: 'harm', why: 'Auscultation can be misleading. Deaths in NAP4 followed exactly this reasoning.' },
              { t: 'Get a chest X-ray to check the position', v: 'wrong', why: 'Too slow, and an X-ray can’t reliably show oesophageal placement.' },
              { t: 'Push the tube in a little further', v: 'harm', why: 'An oesophageal tube is still oesophageal 2 cm deeper.' },
            ], after: { vitals: { spo2: 97, etco2: null, alarm: [] } } },
          { id: 'nt2', kind: 'laryngo', title: 'Second attempt', prompt: 'SpO₂ back to 97% after facemask ventilation. Second attempt: watch the tube go through the cords this time.', lar: { maxAttempts: 3, spo2Start: 97, desatStart: 45, desatRate: 0.3 } },
        ],
        summary: 'Oesophageal intubation recognised from a flat capnogram despite “equal breath sounds”. Tube removed, patient reoxygenated, second attempt.',
        teach: 'No trace = wrong place. The only acceptable response to a flat trace is to assume the tube is in the oesophagus until proven otherwise.' },
      { id: 'mainstem', title: 'Endobronchial intubation', after: 'confirm', skip: ['depth'], refs: ['ICU18'],
        stages: [
          { id: 'ms1', kind: 'choose', title: 'Falling saturations after intubation', prompt: 'Two minutes later: SpO₂ 86%, peak airway pressure 38 cmH₂O, the left chest is barely moving and breath sounds are absent on the left. The tube is at 26 cm at the teeth. Capnography trace is normal.', vitals: { spo2: 86, alarm: ['spo2'] },
            options: [
              { t: 'Deflate the cuff, withdraw the tube to about 21 cm, reinflate and recheck', v: 'best', why: 'Right main bronchus intubation. Think DOPES (Displacement, Obstruction, Pneumothorax, Equipment, Stacking) — here the depth explains it.' },
              { t: 'Insert a left chest drain', v: 'wrong', why: 'Consider a pneumothorax, but the tube depth is the obvious cause. Reposition first, then reassess.' },
              { t: 'Nebulised salbutamol for bronchospasm', v: 'wrong', why: 'Unilateral absent breath sounds point to a mechanical cause.' },
              { t: 'Increase PEEP to 15 cmH₂O', v: 'wrong', why: 'More pressure into one lung raises the risk of barotrauma and hypotension.' },
            ], after: { vitals: { spo2: 95, alarm: [] } } },
        ],
        summary: 'Tube placed too deep (26 cm) into the right main bronchus. Recognised by unilateral air entry and high pressures; withdrawn to about 21 cm.',
        teach: 'Note the depth at the teeth when the cuff has just passed the cords, and recheck after every move.' },
      { id: 'hypotension', title: 'Post-intubation hypotension', after: 'confirm', refs: ['ICU18'],
        stages: [
          { id: 'hp1', kind: 'choose', title: 'Blood pressure falling', prompt: 'BP 68/40, HR 128. PEEP 10. Capnography normal, chest moving equally, airway pressures normal.', vitals: { bp: '68/40', hr: 128, alarm: ['bp'] },
            options: [
              { t: 'Metaraminol bolus and fluid, start noradrenaline, and check for causes (tension, auto-PEEP, tube problems)', v: 'best', why: 'Vasodilatation from the drugs and positive-pressure ventilation reducing venous return are the usual causes. Treat early.' },
              { t: 'Increase PEEP to 15 to improve oxygenation', v: 'harm', why: 'Higher intrathoracic pressure reduces venous return further.' },
              { t: 'Increase the sedation in case she is aware', v: 'wrong', why: 'Treat the blood pressure first.' },
              { t: 'Wait five minutes for the induction drugs to wear off', v: 'wrong', why: 'Peri-intubation cardiac arrest is often preceded by untreated hypotension.' },
            ], after: { vitals: { bp: '98/60', hr: 112, alarm: [] } } },
        ],
        summary: 'Hypotension after induction and positive-pressure ventilation, treated with a pressor and fluid while excluding tension and auto-PEEP.',
        teach: 'Have a pressor drawn up before induction and a plan for who gives it.' },
      { id: 'cico', title: 'Can’t intubate, can’t oxygenate', after: 'drugs', skip: ['laryngo', 'confirm', 'depth', 'post'], exclusive: true, refs: ['DAS25', 'NAP4'],
        stages: [
          { id: 'cc1', kind: 'choose', title: 'Failed intubation', prompt: 'Three attempts with the videolaryngoscope and a bougie: grade 4 view, blood and swelling. SpO₂ 84% and falling.', vitals: { spo2: 84, alarm: ['spo2'] },
            options: [
              { t: 'Declare failed intubation, call for help and insert a second-generation supraglottic airway (Plan B)', v: 'best' },
              { t: 'A fourth attempt by you with a direct laryngoscope', v: 'harm', why: 'DAS 2025: a fourth attempt only by a more experienced colleague. More attempts cause swelling and bleeding and turn a difficult airway into a CICO.' },
              { t: 'Keep trying with different blades until it works', v: 'harm', why: 'Persistent attempts are a recurring theme in airway deaths.' },
            ] },
          { id: 'cc2', kind: 'choose', title: 'Plan B and C fail', prompt: 'Three attempts with two sizes of supraglottic airway: no chest movement, no trace. Two-person facemask with oral and nasal airways: still no trace. SpO₂ 72%, HR 48.', vitals: { spo2: 72, hr: 48, alarm: ['spo2', 'hr'] },
            options: [
              { t: 'Declare “can’t intubate, can’t oxygenate” and perform scalpel–bougie–tube front-of-neck access', v: 'best' },
              { t: 'Try another supraglottic airway', v: 'wrong', why: 'Plan B has failed. Move on.' },
              { t: 'Give sugammadex and wait for her to breathe', v: 'wrong', why: 'Reversal may be considered earlier, but it doesn’t guarantee a patent airway and must not delay front-of-neck access once CICO is declared.' },
            ] },
          { id: 'cc3', kind: 'order', title: 'Scalpel–bougie–tube', prompt: 'Put the steps in order.',
            items: [
              'Say “CICO” aloud and keep 100% oxygen on the upper airway',
              'Extend the neck (pillow under the shoulders)',
              'Identify the cricothyroid membrane by laryngeal handshake (if impalpable: 8–10 cm vertical midline incision)',
              'Transverse stab incision through the cricothyroid membrane, sharp edge towards you',
              'Rotate the blade 90° so the sharp edge points towards the feet',
              'Slide the bougie tip along the blade into the trachea',
              'Railroad a lubricated 6.0 cuffed tube over the bougie, then remove the bougie',
              'Inflate the cuff, ventilate and confirm with waveform capnography',
            ], after: { vitals: { spo2: 92, hr: 104, etco2: 5.4, alarm: [] } } },
        ],
        summary: 'Failed intubation progressed through Plan B and C to CICO. Front-of-neck access with the scalpel–bougie–tube technique.',
        teach: 'Front-of-neck access is a recognised part of airway rescue, not a failure. Declare CICO out loud so the team moves with you.' },
    ],
  });

  // =====================================================================
  // 2. Central venous catheter
  // =====================================================================
  PR.add({
    id: 'proc-cvc', title: 'Central venous catheter (right internal jugular)', short: 'Central line', icon: 'cvc', tone: 'icu', fields: ['ICU', 'Anaes', 'EM'],
    blurb: 'Ultrasound-guided right IJ line in a patient with septic shock: asepsis, finding the vein, the needle, the Seldinger steps and the guidewire safety check.',
    stem: 'Mr Okafor, 71, 82 kg. Septic shock from a perforated diverticulum, on peripheral noradrenaline 0.15 mcg/kg/min after 2 L of fluid. You are placing a right internal jugular CVC in ICU. Platelets 165, INR 1.2. He is awake and has capacity.',
    vitals: { hr: 108, bp: '92/54', spo2: 95, rr: 22 },
    refs: ['SVA25', 'EPIC3', 'NATSSIPS', 'NEVER'],
    keyPoints: [
      'Real-time ultrasound for every central line, with a scout scan first (Safe vascular access 2025).',
      'Full sterile barrier precautions and 2% chlorhexidine in 70% alcohol (epic3).',
      'Confirm the wire is in the vein before you dilate. Never let go of the wire.',
      '“Wire out”: show the intact wire to a witness who says it back. A retained guidewire is a Never Event.',
      'A dilator or catheter ≥ 6 Fr in an artery stays in: call vascular surgery or interventional radiology.',
    ],
    stages: [
      { id: 'prep', kind: 'multi', title: 'Before you start', prompt: 'Your LocSSIP checklist. Select what you need to have done before you scrub.',
        options: [
          { t: 'Indication confirmed and consent taken (arterial puncture, pneumothorax, infection, thrombosis, bleeding)', v: 'best' },
          { t: 'Sign-in and time-out with your assistant, including the guidewire safety step', v: 'best', why: 'NatSSIPs 2 and Safe vascular access 2025 build guidewire retention prevention into the LocSSIP.' },
          { t: 'Ultrasound scout scan of both sides', v: 'best', why: 'Check the vein is patent, of good size and not overlying the carotid.' },
          { t: 'Allergies checked (chlorhexidine, lidocaine)', v: 'best' },
          { t: 'ECG monitoring on', v: 'best', why: 'You need to see wire-induced ectopics.' },
          { t: 'Give FFP and platelets first to correct INR 1.2 and platelets 165', v: 'wrong', why: 'Not needed. Routine correction isn’t required before an uncomplicated ultrasound-guided non-tunnelled CVC, and blood products carry their own risks.' },
        ] },
      { id: 'kit', kind: 'multi', title: 'Kit and asepsis', prompt: 'Select what you will use.',
        options: [
          { t: 'Full sterile barrier: hat, mask, sterile gown and gloves, full-body drape', v: 'best', why: 'Maximal sterile barrier precautions reduce catheter-related bloodstream infection (epic3).' },
          { t: '2% chlorhexidine in 70% alcohol, allowed to dry', v: 'best' },
          { t: 'Sterile probe cover and sterile gel', v: 'best' },
          { t: 'Triple-lumen CVC, 15–16 cm, lumens primed with saline', v: 'best' },
          { t: '1% lidocaine', v: 'best' },
          { t: 'A counted tray — the guidewire is an accountable item', v: 'best' },
          { t: 'Securement device or suture, and a transparent dressing', v: 'best' },
          { t: '20 cm catheter', v: 'wrong', why: 'Too long for a right IJ: the tip may end up deep in the right atrium. 20 cm lines are usually for the left side.' },
          { t: 'Povidone-iodine in water', v: 'wrong', why: 'Use 2% chlorhexidine in 70% alcohol unless the patient is allergic.' },
          { t: 'Sterile gloves and a small fenestrated drape only', v: 'wrong', why: 'Not enough: use full sterile barrier precautions.' },
        ] },
      { id: 'pos', kind: 'choose', title: 'Position the patient', prompt: 'How do you position him?',
        options: [
          { t: 'Slight head-down tilt (10–15°), head turned only a little to the left, ultrasound screen in your line of sight', v: 'best', why: 'Head-down fills the vein and lowers the risk of air embolism. Turning the head a long way makes the IJV overlie the carotid.' },
          { t: 'Sitting up at 45°', v: 'wrong', why: 'The vein collapses and the risk of air embolism goes up.' },
          { t: 'Head turned fully to the left', v: 'wrong', why: 'Increases carotid–IJV overlap.' },
          { t: 'Flat, with the screen behind you', v: 'wrong', why: 'You can’t watch the screen and the needle together.' },
        ] },
      { id: 'scan', kind: 'us', title: 'Scout scan: find the vein', prompt: 'Transverse view of the right side of the neck. Tap the vessel you will cannulate. Use <b>Compress</b> to check.', us: Object.assign({ phase: 'identify' }, US_NECK) },
      { id: 'needle', kind: 'us', title: 'Needle into the vein', prompt: 'Out-of-plane approach. Move the entry point over the centre of the vein, then hold <b>Advance</b>. Expect the wall to tent before the needle pops in. Stop when you get a dark flashback. <span class="muted small">Keyboard: ← → aim, ↓ advance, ↑ withdraw.</span>', us: Object.assign({ phase: 'needle', aimStart: 110 }, US_NECK),
        teach: 'Keep the tip in view at all times. If you lose it, stop advancing and find it before going on.' },
      { id: 'seldinger', kind: 'order', title: 'Seldinger technique', prompt: 'Put the steps in order.',
        items: [
          { t: 'Take off the syringe and check for dark, non-pulsatile blood at the hub' },
          { t: 'Advance the J-tip guidewire to about 15–18 cm, watching the ECG', why: 'Ectopics mean the wire is in the heart: pull back a few centimetres.' },
          { t: 'Remove the needle over the wire, keeping hold of the wire' },
          { t: 'Scan along the vein to confirm the wire is inside it', why: 'Confirm venous placement before dilating: the wire must be in the vein and must not have crossed into the artery.' },
          { t: 'Small skin nick alongside the wire, blade facing away from it' },
          { t: 'Dilate only to the depth of the vein with a gentle twist, then remove the dilator', early: 'Confirm the wire is in the vein before you dilate. Dilating an artery is a serious, avoidable injury.', unsafeBefore: 3 },
          { t: 'Thread the catheter until the wire comes out of the distal port; hold the wire there before advancing the catheter', why: 'Never let go of the wire.' },
          { t: 'Advance the catheter to about 13–15 cm at the skin and remove the guidewire' },
          { t: 'Say “wire out” and show the intact wire to your assistant, who confirms it aloud', why: 'Witnessed, verbalised wire removal is the key step that prevents a retained guidewire.' },
          { t: 'Aspirate and flush every lumen, then cap them' },
          { t: 'Secure the line and apply a transparent dressing' },
        ] },
      { id: 'tip', kind: 'pick', title: 'Check the chest X-ray', prompt: 'Your unit X-rays neck lines before use. Where should the catheter tip be? Tap the ideal position. (Then check for a pneumothorax.)', svg: SVG_CXR, zones: ZONES_CXR, reveal: true, miss: { v: 'wrong', label: 'Not in a central vein', why: 'Find the SVC: to the right of the trachea, above the right heart border.' }, hint: 'Find the carina. The ideal tip sits about level with it, to the right of the midline.' },
      { id: 'doc', kind: 'multi', title: 'Document and hand over', prompt: 'Before anyone uses the line:',
        options: [
          { t: 'Document the procedure, ultrasound use, number of passes and “guidewire removed intact, witnessed”', v: 'best' },
          { t: 'Record the depth at the skin', v: 'best' },
          { t: 'Label the line with the insertion date', v: 'best' },
          { t: 'Hand over that the line is ready and move the noradrenaline to it', v: 'best' },
          { t: 'Start using the line before you’ve aspirated from every lumen', v: 'harm', why: 'You need free aspiration of venous blood from every lumen before use.' },
        ] },
    ],
    problems: [
      { id: 'carotid', title: 'Carotid puncture', after: 'needle', refs: ['SVA25'],
        stages: [
          { id: 'ca1', kind: 'choose', title: 'Bright red, pulsatile blood', prompt: 'You take off the syringe: bright red blood pulses from the hub.', vitals: { hr: 112 },
            options: [
              { t: 'Remove the needle and apply firm pressure for 5–10 minutes (not occlusive); rescan, then try again more laterally', v: 'best' },
              { t: 'Pass the wire and dilate anyway — it might be venous', v: 'harm', why: 'Pulsatile bright red blood is arterial until proven otherwise. Dilating the carotid can cause a stroke or uncontrollable bleeding into the neck.' },
              { t: 'Leave the needle in and call vascular surgery', v: 'wrong', why: 'That plan is for a dilator or catheter ≥ 6 Fr in an artery. A needle comes out with pressure.' },
            ] },
          { id: 'ca2', kind: 'us', title: 'Second pass', prompt: 'Pressure held, no haematoma. Rescan and try again, aiming for the centre of the vein. <span class="muted small">Keyboard: ← → aim, ↓ advance, ↑ withdraw.</span>', us: Object.assign({ phase: 'needle', aimStart: 330 }, US_NECK) },
        ],
        summary: 'Carotid puncture with the needle: withdrawn, pressure applied and a second, more lateral pass under ultrasound.',
        teach: 'A needle in the artery comes out with pressure. A dilator or catheter in the artery stays put while you get help.' },
      { id: 'wire', title: 'The wire won’t advance', after: 'needle', refs: ['SVA25'],
        stages: [
          { id: 'wi1', kind: 'choose', title: 'Resistance at 4 cm', prompt: 'The guidewire stops at 4 cm and you feel resistance.',
            options: [
              { t: 'Stop. Don’t force it. Reattach the syringe, check you can still aspirate freely, flatten the needle slightly and try again; if it still won’t pass, remove needle and wire together', v: 'best' },
              { t: 'Pull the wire back out through the needle and push it in again', v: 'harm', why: 'Withdrawing a wire through the needle can shear it on the bevel and embolise the fragment. If it must come out, remove needle and wire together.' },
              { t: 'Push harder to get past the obstruction', v: 'harm', why: 'Forcing the wire can perforate the vessel or kink and knot the wire.' },
            ] },
        ],
        summary: 'Guidewire resistance at 4 cm: stopped, rechecked aspiration and needle angle, without pulling the wire back through the needle.',
        teach: 'A guidewire should pass with almost no resistance. If it doesn’t, something is wrong.' },
      { id: 'ectopics', title: 'Wire-induced ectopics', after: 'needle', refs: ['SVA25'],
        stages: [
          { id: 'ec1', kind: 'choose', title: 'Runs of ectopics', prompt: 'You advance the wire to 25 cm and the monitor shows this.', visual: { type: 'ecg', hr: 104, ectopics: 0.45 }, vitals: { hr: 124, alarm: ['hr'] },
            options: [
              { t: 'Withdraw the wire a few centimetres until the ectopics stop', v: 'best', why: 'The wire tip is irritating the right atrium or ventricle.' },
              { t: 'Give amiodarone 300 mg IV', v: 'wrong', why: 'Treat the cause: pull the wire back.' },
              { t: 'Keep advancing; the J tip is safe', v: 'wrong', why: 'Too much wire in the heart causes arrhythmias and can knot.' },
            ], after: { vitals: { hr: 106, alarm: [] } } },
        ],
        summary: 'The wire went too far into the heart and caused ectopics, which settled when it was pulled back.',
        teach: 'About 15–18 cm of wire is plenty from the right IJ.' },
      { id: 'artcath', title: 'Catheter in the carotid', after: 'seldinger', skip: ['tip'], exclusive: true, refs: ['SVA25'],
        stages: [
          { id: 'ac1', kind: 'choose', title: 'Pulsatile flow from the catheter', prompt: 'The catheter is in to 14 cm. Blood from the distal lumen is bright red and pulsatile, and transducing it shows this.', visual: { type: 'abp', damp: 'optimal', sys: 118, dia: 64, readout: '118/64 (82)' },
            options: [
              { t: 'Leave the catheter in, transduce it, tell a senior and get urgent vascular surgery or interventional radiology input', v: 'best', why: 'Safe vascular access 2025: an inadvertently placed arterial catheter or dilator ≥ 6 Fr should be left in place, with removal planned urgently with IR or vascular surgery.' },
              { t: 'Pull it out and press for 10 minutes', v: 'harm', why: 'A large-bore hole in the carotid can bleed into the neck, compress the airway or cause a stroke. Removal needs a controlled plan.' },
              { t: 'Use it anyway: it’s a central line', v: 'harm', why: 'Vasopressors injected into the carotid can cause a stroke.' },
            ] },
        ],
        summary: 'Catheter placed in the carotid. It was left in place and transduced while vascular surgery or IR were called.',
        teach: 'This is why you confirm the wire is in the vein before dilating.' },
      { id: 'lostwire', title: 'Where’s the guidewire?', after: 'seldinger', refs: ['NEVER', 'NATSSIPS', 'SVA25'],
        stages: [
          { id: 'lw1', kind: 'choose', title: 'The count doesn’t add up', prompt: 'At the end, your assistant says, “I can’t find the guidewire on the tray.” You don’t remember showing it to them.',
            options: [
              { t: 'Stop: don’t use the line. Search the tray, drapes and sharps bin; if it isn’t found, get an urgent chest X-ray and escalate', v: 'best' },
              { t: 'It must be in the sharps bin: finish the paperwork', v: 'wrong', why: 'Assume it’s retained until proven otherwise.' },
              { t: 'Start the noradrenaline through the line while you look', v: 'harm', why: 'Don’t use a line that may contain a guidewire.' },
            ] },
          { id: 'lw2', kind: 'info', title: 'Found', body: '<p>The wire is under the drape: intact, full length. Next time, show it and say “wire out” before anything else.</p><p class="muted small">If it had been retained: leave the line in place, don’t pull on anything, image it and call interventional radiology.</p>' },
        ],
        summary: 'The guidewire count failed. The line was not used until the wire was found intact.',
        teach: 'A retained guidewire is a Never Event. Show the intact wire to a witness, who says “wire out” back to you.' },
      { id: 'air', title: 'Air embolism', after: 'doc', refs: ['SVA25'],
        stages: [
          { id: 'ae1', kind: 'choose', title: 'Sudden collapse', prompt: 'Later, during an infusion change with him sitting up, a lumen is left open to air. He becomes suddenly breathless and confused: SpO₂ 82%, BP 70/40, and you hear a churning “mill-wheel” murmur.', vitals: { spo2: 82, bp: '70/40', hr: 128, alarm: ['spo2', 'bp', 'hr'] },
            options: [
              { t: 'Close the lumen, tilt head-down on his left side, give 100% oxygen, try to aspirate air from the catheter and call for help', v: 'best', why: 'Left lateral head-down positioning may trap air in the right ventricle away from the outflow tract.' },
              { t: 'Sit him upright to help his breathing', v: 'harm', why: 'Raises the risk of more air entering and of air reaching the brain.' },
              { t: 'Arrange a CT pulmonary angiogram first', v: 'wrong', why: 'Treat at the bedside first.' },
            ], after: { vitals: { spo2: 93, bp: '96/58', hr: 112, alarm: [] } } },
        ],
        summary: 'Venous air embolism through an open lumen. Lumen closed, left lateral head-down, 100% oxygen and aspiration through the catheter.',
        teach: 'Head-down for insertion, removal and any time a lumen might be open.' },
    ],
  });

  // =====================================================================
  // 3. Radial arterial line (free for guests)
  // =====================================================================
  PR.add({
    id: 'proc-aline', title: 'Radial arterial line', short: 'Arterial line', icon: 'aline', tone: 'an', fields: ['ICU', 'Anaes', 'EM'],
    blurb: 'Choose the right flush bag, find the radial artery on ultrasound, thread the cannula, level and zero the transducer, and read the fast-flush test.',
    stem: 'Mrs Patel, 58, 75 kg, in ICU with severe pancreatitis on noradrenaline. You need a radial arterial line for continuous blood pressure and frequent blood gases. You will use her left (non-dominant) wrist.',
    vitals: { hr: 102, bp: '96/58', spo2: 96, rr: 24 },
    refs: ['SVA25', 'ALINE14', 'MHRA23', 'HSSIB'],
    keyPoints: [
      'Flush with 0.9% sodium chloride only. A glucose flush can kill through falsely high glucose readings and insulin.',
      'Ultrasound improves first-pass success; examine the hand rather than relying on the modified Allen’s test.',
      'Label the line red and never inject drugs into it.',
      'Level the transducer at the phlebostatic axis (4th intercostal space, mid-axillary line) and zero to air.',
      'Check the trace with a fast-flush test before you believe the numbers.',
    ],
    stages: [
      { id: 'check', kind: 'multi', title: 'Before you start', prompt: 'Select what you do.',
        options: [
          { t: 'Examine the hand: radial and ulnar pulses, capillary refill, previous lines, fistulae or injury', v: 'best' },
          { t: 'Explain and get consent (or act in her best interests)', v: 'best' },
          { t: 'Time-out with your assistant', v: 'best' },
          { t: 'Ultrasound available', v: 'best', why: 'Ultrasound guidance improves first-pass success.' },
          { t: 'A modified Allen’s test is mandatory and reliably predicts ischaemia', v: 'wrong', why: 'It is a poor predictor of hand ischaemia. Examine the hand and check the ulnar pulse instead.' },
        ] },
      { id: 'flush', kind: 'pick', title: 'Prime the transducer set', prompt: 'Which bag goes in the pressure bag?', svg: SVG_BAGS, zones: ZONES_BAGS, markR: 12, hint: 'Read the labels carefully: the bags look almost identical.' },
      { id: 'kit', kind: 'multi', title: 'Kit', prompt: 'Select what you need.',
        options: [
          { t: '20G arterial cannula with an integrated guidewire', v: 'best' },
          { t: 'Transducer set primed with no air bubbles; pressure bag at 300 mmHg', v: 'best' },
          { t: '2% chlorhexidine in 70% alcohol, sterile gloves and drape', v: 'best' },
          { t: '1% lidocaine', v: 'best' },
          { t: 'Sterile probe cover and gel', v: 'best' },
          { t: 'Red “arterial” labels for the line and the three-way tap', v: 'best' },
          { t: 'Transparent dressing', v: 'best' },
          { t: '18G cannula', v: 'wrong', why: 'Bigger cannulas raise the risk of thrombosis and ischaemia and give no better trace.' },
          { t: 'Extension set with a drug injection port', v: 'harm', why: 'Drugs injected into an artery can cause severe distal ischaemia and tissue loss. Arterial lines must never have injection ports for drugs.' },
        ] },
      { id: 'pos', kind: 'choose', title: 'Position the wrist', prompt: 'How do you position the wrist?',
        options: [
          { t: 'Supported over a roll in moderate dorsiflexion (about 30–45°), thumb taped back', v: 'best' },
          { t: 'Flexed', v: 'wrong', why: 'Pushes the artery deeper and makes it harder to hit.' },
          { t: 'Hyperextended as far as possible', v: 'wrong', why: 'Overextension stretches and flattens the artery and can injure the median nerve.' },
        ] },
      { id: 'scan', kind: 'us', title: 'Find the radial artery', prompt: 'Transverse view of the wrist. Tap the radial artery. Use <b>Compress</b> to check.', us: Object.assign({ phase: 'identify' }, US_WRIST) },
      { id: 'needle', kind: 'us', title: 'Needle into the artery', prompt: 'Out-of-plane, shallow angle. Line up over the centre of the artery and hold <b>Advance</b>. Stop at pulsatile flashback. <span class="muted small">Keyboard: ← → aim, ↓ advance, ↑ withdraw.</span>', us: Object.assign({ phase: 'needle', aimStart: 160 }, US_WRIST),
        teach: 'Small, superficial target: go slowly. A tiny sideways error misses the artery completely.' },
      { id: 'thread', kind: 'order', title: 'Thread the cannula', prompt: 'Put the steps in order.',
        items: [
          'With flashback, flatten the angle and advance 1–2 mm so the cannula tip is also in the artery',
          'Advance the integrated guidewire: it should slide with no resistance',
          'Slide the cannula over the wire into the artery',
          'Remove the needle and wire, pressing on the artery just above the tip',
          'Connect the primed transducer line and look for a good waveform',
          'Secure with a transparent dressing and label it red as arterial',
        ] },
      { id: 'level', kind: 'pick', title: 'Level the transducer', prompt: 'She is lying flat. Where should the transducer be levelled?', svg: SVG_LEVEL, zones: ZONES_LEVEL, reveal: true, miss: { v: 'wrong', label: 'Not quite', why: 'Find the 4th intercostal space in the mid-axillary line: level with the right atrium.' } },
      { id: 'zero', kind: 'order', title: 'Zero the transducer', prompt: 'Put the steps in order.',
        items: [
          'Turn the three-way tap off to the patient and open the transducer to air',
          'Press zero on the monitor and wait for 0 mmHg',
          'Close it to air and open it to the patient',
          'Perform a fast-flush test',
        ] },
      { id: 'flushtest', kind: 'choose', title: 'Fast-flush test', prompt: 'You pull the flush tab for a second, then release. What does this show?', visual: { type: 'abp', damp: 'optimal', flush: true, sys: 102, dia: 58, readout: '102/58 (73)' },
        options: [
          { t: 'Optimally damped: one or two oscillations, then back to the waveform — the numbers are reliable', v: 'best' },
          { t: 'Under-damped: systolic overestimated', v: 'wrong', why: 'An under-damped system rings with many oscillations after the flush.' },
          { t: 'Over-damped: systolic underestimated', v: 'wrong', why: 'An over-damped system returns slowly with no oscillation, and the waveform looks flattened.' },
        ], teach: 'Damping changes the systolic and diastolic readings; the mean arterial pressure is the most robust number.' },
    ],
    problems: [
      { id: 'overdamped', title: 'Over-damped trace', after: 'zero', skip: ['flushtest'], refs: ['ALINE14'],
        stages: [
          { id: 'od1', kind: 'choose', title: 'Flattened trace', prompt: 'An hour later the nurse calls: the trace looks like this, reading about 88/72, while a cuff pressure is 118/62. A fast flush is shown.', visual: { type: 'abp', damp: 'over', flush: true, sys: 118, dia: 62, readout: '88/72 (77)' },
            options: [
              { t: 'Over-damped: check the wrist position, kinks, air bubbles or clot; aspirate and gently flush; check the bag is at 300 mmHg', v: 'best' },
              { t: 'Flush hard with a 10 mL syringe to clear the clot', v: 'harm', why: 'Forceful flushing can push clot or air backwards towards the brain or into the hand. Aspirate first, then flush gently.' },
              { t: 'Increase the noradrenaline for the low systolic', v: 'harm', why: 'Don’t treat a number from an over-damped trace. The cuff pressure is your check.' },
              { t: 'Under-damped: use shorter tubing', v: 'wrong', why: 'No ringing after the flush: this is over-damped.' },
            ] },
        ],
        summary: 'An over-damped trace (kink, bubble or clot) under-read the systolic. Fixed by finding the cause rather than chasing the number.',
        teach: 'Compare a suspicious trace with a cuff pressure before changing treatment.' },
      { id: 'underdamped', title: 'Under-damped trace', after: 'zero', skip: ['flushtest'], refs: ['ALINE14'],
        stages: [
          { id: 'ud1', kind: 'choose', title: 'Spiky trace', prompt: 'The trace reads 168/50 with a spiky peak; a cuff reads 126/64. A fast flush is shown.', visual: { type: 'abp', damp: 'under', flush: true, sys: 126, dia: 64, readout: '168/50 (89)' },
            options: [
              { t: 'Under-damped (resonance): systolic overestimated, diastolic underestimated; use the mean, remove small bubbles and use short, stiff tubing', v: 'best' },
              { t: 'She is hypertensive: reduce the noradrenaline', v: 'harm', why: 'The “hypertension” is artefact; the mean arterial pressure is the reliable number.' },
              { t: 'Over-damped: flush the line', v: 'wrong', why: 'Lots of oscillation after the flush means under-damped.' },
            ] },
        ],
        summary: 'An under-damped (resonant) system overestimated systolic pressure. Treatment was guided by the mean, not the peak.',
        teach: 'Long or compliant tubing, small bubbles and tachycardia all encourage resonance.' },
      { id: 'level', title: 'Transducer on the floor', after: 'flushtest', refs: ['ALINE14'],
        stages: [
          { id: 'lv1', kind: 'choose', title: 'Sudden rise in blood pressure', prompt: 'During a turn, the transducer falls from its holder and now hangs 30 cm below her heart. The monitor reads 146/88 (mean 108), up from 124/66 (mean 85).', vitals: { bp: '146/88 (art)' },
            options: [
              { t: 'Re-level the transducer at the phlebostatic axis: each 10 cm below the heart adds about 7.5 mmHg', v: 'best' },
              { t: 'Reduce the noradrenaline', v: 'harm', why: 'The pressure hasn’t changed; the transducer has. 30 cm too low adds about 22 mmHg.' },
              { t: 'Re-zero it where it hangs', v: 'wrong', why: 'Zeroing removes atmospheric pressure. It doesn’t correct for height: the transducer has to be level with the heart.' },
            ], after: { vitals: { bp: '124/66 (art)' } } },
        ],
        summary: 'A dropped transducer over-read the blood pressure by about 22 mmHg. Re-levelling fixed it.',
        teach: 'Re-level whenever the patient or the bed moves.' },
      { id: 'glucose', title: 'Unexpected hyperglycaemia', after: 'flushtest', refs: ['ALINE14', 'MHRA23', 'HSSIB'],
        stages: [
          { id: 'gl1', kind: 'choose', title: 'Glucose 31 mmol/L', prompt: 'Next morning a gas from the arterial line shows glucose 31 mmol/L. A finger-prick glucose is 3.4 mmol/L. The nurse asks whether to start insulin.', vitals: { extra: [['Glucose (line)', '31', 'mmol/L', 'bad']] },
            options: [
              { t: 'No insulin. Check the flush bag (suspect glucose), treat the low capillary glucose, change to 0.9% sodium chloride and report it', v: 'best', why: 'A glucose flush contaminates samples even after a generous discard.' },
              { t: 'Start an insulin infusion', v: 'harm', why: 'This exact sequence has caused hypoglycaemic brain injury and death.' },
              { t: 'Repeat the gas from the line after discarding more blood', v: 'wrong', why: 'Even a discard of five times the dead space doesn’t reliably prevent contamination (MHRA).' },
            ] },
        ],
        summary: 'A glucose flush bag gave a falsely high glucose. Insulin was withheld and the bag changed.',
        teach: 'If the arterial glucose doesn’t fit the patient, check the flush bag before treating.' },
      { id: 'ischaemia', title: 'Pale, cold hand', after: 'thread', refs: ['SVA25'],
        stages: [
          { id: 'is1', kind: 'choose', title: 'Ischaemic fingers', prompt: 'Ten minutes after insertion, her thumb and index finger are pale and cool with slow capillary refill. The trace is fine.',
            options: [
              { t: 'Remove the cannula, keep the hand warm, monitor closely and escalate to vascular surgery if it doesn’t recover quickly', v: 'best' },
              { t: 'Leave it: the waveform is good', v: 'harm', why: 'A good trace doesn’t mean the hand is perfused.' },
              { t: 'Flush the line harder to clear any clot', v: 'harm', why: 'Could push clot further into the hand.' },
            ] },
        ],
        summary: 'Hand ischaemia after radial cannulation: cannula removed and the hand monitored, with vascular review if needed.',
        teach: 'Check the hand after insertion and regularly afterwards.' },
      { id: 'nothread', title: 'Flashback but the wire won’t go', after: 'needle', refs: ['SVA25'],
        stages: [
          { id: 'nt1', kind: 'choose', title: 'Resistance after 1 cm', prompt: 'You had a good flashback, but the guidewire meets resistance after 1 cm and the flashback has stopped.',
            options: [
              { t: 'Withdraw the wire, then pull the needle back slowly until flashback returns (you may have gone through the back wall), then advance the wire again', v: 'best' },
              { t: 'Force the wire', v: 'harm', why: 'Risks dissection and spasm of the artery.' },
              { t: 'Keep re-stabbing at the same spot until it goes', v: 'wrong', why: 'Repeated passes cause spasm and haematoma. After a few attempts, change site or ask someone else.' },
            ] },
        ],
        summary: 'Back wall transfixed after flashback. Slow withdrawal until flashback returned, then the wire passed.',
        teach: 'If the wire won’t pass, go back to where the flashback was.' },
    ],
  });

  // =====================================================================
  // 4. Seldinger chest drain
  // =====================================================================
  PR.add({
    id: 'proc-drain', title: 'Seldinger chest drain (pneumothorax)', short: 'Chest drain', icon: 'drain', tone: 'pd', fields: ['EM', 'ICU'],
    blurb: 'A secondary spontaneous pneumothorax: confirm the side, pick the safe triangle, insert a 12 Fr Seldinger drain, read the bottle and look after the drain.',
    stem: 'Mr Clarke, 67, COPD, 72 kg. Sudden breathlessness: a right-sided pneumothorax with a 3 cm rim at the hilum on CXR. SpO₂ 89% on 28% Venturi. Secondary spontaneous pneumothorax with symptoms: he needs a chest drain.',
    vitals: { hr: 112, bp: '138/80', spo2: 89, rr: 30, alarm: ['spo2'] },
    refs: ['BTSP23', 'BTSG23', 'NPSA08', 'NATSSIPS'],
    keyPoints: [
      'Confirm the side on imaging at the bedside, and use ultrasound (NPSA 2008, BTS 2023).',
      'Safe triangle, just above the rib below.',
      'Dilate only to just beyond the depth of the pleura. Never use a trocar.',
      'Bottle below the chest and upright. Never clamp a bubbling drain.',
      'Suction isn’t routine.',
    ],
    stages: [
      { id: 'prep', kind: 'multi', title: 'Before you start', prompt: 'Select what you do before you scrub.',
        options: [
          { t: 'Confirm the side on imaging at the bedside and mark it', v: 'best', why: 'Wrong-side drains are a recognised error (NPSA 2008).' },
          { t: 'Thoracic ultrasound to check the site', v: 'best' },
          { t: 'Consent: pain, bleeding, infection, organ injury, dislodgement, failure', v: 'best' },
          { t: 'Time-out with an assistant (LocSSIP)', v: 'best' },
          { t: 'Give analgesia first', v: 'best', why: 'Chest drains hurt: IV analgesia beforehand plus generous local anaesthetic.' },
          { t: 'Check anticoagulants and clotting as indicated', v: 'best' },
          { t: 'Start without imaging because the breath sounds are clearly reduced on the right', v: 'harm', why: 'Clinical signs can mislead. Confirm on imaging.' },
        ] },
      { id: 'pos', kind: 'choose', title: 'Position', prompt: 'How do you position him?',
        options: [
          { t: 'Semi-recumbent at about 45°, right arm behind his head to open the axilla', v: 'best' },
          { t: 'Flat on his back, arms by his sides', v: 'wrong', why: 'The safe triangle is hard to reach and he will be more breathless.' },
          { t: 'Sitting forward over a table', v: 'wrong', why: 'That’s for a posterior pleural aspiration of fluid. For a safe-triangle drain, use semi-recumbent with the arm up.' },
        ] },
      { id: 'site', kind: 'pick', title: 'Choose the site', prompt: 'Tap where you will insert the drain.', svg: SVG_TRIANGLE, zones: ZONES_TRIANGLE, reveal: true, miss: { v: 'wrong', label: 'Not on the chest wall', why: 'Tap on the side of the chest.' }, legend: 'Pectoralis major (brown), latissimus dorsi (purple), nipple line (dashed).', hint: 'Between the lateral border of pectoralis major and the anterior border of latissimus dorsi, at or above the nipple line, just below the axilla.' },
      { id: 'rib', kind: 'pick', title: 'Where in the intercostal space?', prompt: 'A close-up of the space you have chosen. Tap where the needle should go.', svg: SVG_RIB, zones: ZONES_RIB, reveal: true, hint: 'The neurovascular bundle runs under each rib.' },
      { id: 'kit', kind: 'multi', title: 'Kit', prompt: 'Select what you need.',
        options: [
          { t: '12 Fr Seldinger drain kit (needle, J-wire, dilator, drain)', v: 'best' },
          { t: 'Underwater seal bottle filled with sterile water to the line', v: 'best' },
          { t: 'Sterile gown, gloves and drape; 2% chlorhexidine in 70% alcohol', v: 'best' },
          { t: '1% lidocaine, up to 3 mg/kg (about 21 mL for 72 kg)', v: 'best' },
          { t: 'Scalpel, suture and dressing', v: 'best' },
          { t: 'Trocar drain', v: 'harm', why: 'Trocars cause organ injury and should not be used.' },
          { t: 'Wall suction connected from the start', v: 'wrong', why: 'Suction isn’t routine; consider it later for a persistent air leak, with specialist advice.' },
          { t: 'A clamp to use routinely', v: 'wrong', why: 'Never clamp a bubbling drain.' },
        ] },
      { id: 'insert', kind: 'order', title: 'Insert the drain', prompt: 'Put the steps in order.',
        items: [
          { t: 'Local anaesthetic down to the pleura; aspirate air to confirm the pleural space and note the depth' },
          { t: 'Introducer needle just above the rib, aspirating until air comes back freely' },
          { t: 'Pass the guidewire through the needle' },
          { t: 'Remove the needle, keeping hold of the wire' },
          { t: 'Small skin incision alongside the wire' },
          { t: 'Dilate over the wire only to just beyond the depth of the pleura', why: 'Over-dilating risks injuring lung or organs. The dilator only needs to open the chest wall.' },
          { t: 'Pass the drain over the wire, aiming towards the apex for air' },
          { t: 'Remove the wire and stiffener; confirm the wire is out with your assistant' },
          { t: 'Connect to the underwater seal, bottle below chest level' },
          { t: 'Check for swinging and bubbling, then suture and dress securely' },
        ] },
      { id: 'bottle', kind: 'choose', title: 'Check the bottle', prompt: 'Ask him to cough. Here’s the bottle. What does it show?', visual: { type: 'bottle', swing: true, bubble: 'cough', h: 240 },
        options: [
          { t: 'Swinging with breathing and bubbling when he coughs: the drain is in the pleural space and draining air', v: 'best' },
          { t: 'The drain is blocked', v: 'wrong', why: 'A blocked drain doesn’t swing.' },
          { t: 'The bottle is overfilled', v: 'wrong', why: 'The tube sits about 2–3 cm under the water: that’s correct.' },
        ] },
      { id: 'after', kind: 'multi', title: 'Drain care', prompt: 'What happens now?',
        options: [
          { t: 'Chest X-ray to check the position and lung re-expansion', v: 'best' },
          { t: 'Keep the bottle upright and below the level of the chest at all times', v: 'best' },
          { t: 'Regular analgesia', v: 'best' },
          { t: 'Drain observations (swinging, bubbling, output) and documentation', v: 'best' },
          { t: 'Clamp the drain to move him to the ward', v: 'harm', why: 'Clamping a bubbling drain can cause a tension pneumothorax.' },
          { t: 'Put it on high suction', v: 'wrong', why: 'Suction isn’t routine.' },
        ] },
    ],
    problems: [
      { id: 'noair', title: 'Nothing aspirates', after: 'kit', refs: ['BTSP23'],
        stages: [
          { id: 'na1', kind: 'choose', title: 'No air at 4 cm', prompt: 'Your local anaesthetic needle is at 4 cm, and you can’t aspirate air.',
            options: [
              { t: 'Stop. Don’t go deeper or redirect blindly: recheck the site and depth on ultrasound and the imaging, and get senior help', v: 'best', why: 'Adherent lung, bullae or a misjudged site. In COPD, a large bulla can mimic a pneumothorax.' },
              { t: 'Keep advancing until something comes back', v: 'harm', why: 'You may enter lung, a bulla or, lower down, the liver.' },
              { t: 'Pass the wire anyway', v: 'harm', why: 'Without free air you can’t be sure you’re in the pleural space.' },
            ], after: { vitals: {} } },
          { id: 'na2', kind: 'info', title: 'Rescan', body: '<p>On ultrasound you were over a rib edge and lateral to the pneumothorax. One space higher and slightly more anterior, air aspirates freely at 3.5 cm.</p>' },
        ],
        summary: 'No air aspirated: stopped and rescanned rather than going deeper.',
        teach: 'If you can’t aspirate what you expect (air or fluid) with the local anaesthetic needle, don’t go on.' },
      { id: 'notswing', title: 'Drain not swinging', after: 'bottle', refs: ['BTSP23'],
        stages: [
          { id: 'ns1', kind: 'choose', title: 'Not swinging, not bubbling', prompt: 'Next morning the drain isn’t swinging or bubbling. He is comfortable, SpO₂ 95%.', visual: { type: 'bottle', swing: false, bubble: 'none', h: 240 },
            options: [
              { t: 'Check from patient to bottle (kinks, clamps, dressing, how far the drain has come out), then a chest X-ray: the lung may have re-expanded, or the drain may be blocked or displaced', v: 'best' },
              { t: 'Take the drain out: it’s done its job', v: 'wrong', why: 'Remove it only once an X-ray confirms re-expansion and bubbling has stopped.' },
              { t: 'Push the drain further in through the dressing', v: 'harm', why: 'Non-sterile, and you can’t know where it goes. Re-site if needed.' },
            ] },
        ],
        summary: 'A drain stopped swinging: checked systematically and X-rayed before deciding what to do.',
        teach: 'No swing means re-expanded lung, a blocked or kinked drain, or a drain that has come out of the pleura.' },
      { id: 'emphysema', title: 'Surgical emphysema', after: 'bottle', refs: ['BTSP23'],
        stages: [
          { id: 'se1', kind: 'choose', title: 'Swollen, crackling face and neck', prompt: 'Two hours later his face and neck are swollen and crackle to the touch. The drain is still bubbling heavily. SpO₂ 93%.', visual: { type: 'bottle', swing: true, bubble: 'continuous', h: 240 },
            options: [
              { t: 'Check the drain hasn’t slipped (side holes outside the chest), the connections and that it isn’t blocked; X-ray; get specialist advice about a bigger drain or suction; watch the airway', v: 'best' },
              { t: 'Clamp the drain to stop the air escaping', v: 'harm', why: 'Clamping with a large air leak risks a tension pneumothorax.' },
              { t: 'Remove the drain', v: 'harm', why: 'The air leak is still there.' },
            ] },
        ],
        summary: 'Surgical emphysema with a big air leak: checked the drain position and connections and got specialist input.',
        teach: 'Surgical emphysema is rarely dangerous in itself, but it signals a large leak or a malpositioned drain.' },
      { id: 'raised', title: 'Bottle lifted up', after: 'bottle', refs: ['BTSP23'],
        stages: [
          { id: 'rb1', kind: 'choose', title: 'Bottle on the bed', prompt: 'The bottle has been lifted onto the bed beside his chest so he can walk to the toilet. Water is running back up the tube.',
            options: [
              { t: 'Lower the bottle below the chest straight away and keep it upright; explain to him and the nurse', v: 'best', why: 'Above the chest, fluid can siphon back into the pleural space.' },
              { t: 'Clamp the drain while he walks', v: 'harm', why: 'Never clamp a bubbling drain.' },
              { t: 'Remove the drain', v: 'wrong', why: 'Not needed.' },
            ] },
        ],
        summary: 'Bottle lifted above the chest: lowered immediately.',
        teach: 'Teach the patient and the ward team: bottle low and upright.' },
      { id: 'clamped', title: 'Clamped for transfer', after: 'after', refs: ['BTSP23'],
        stages: [
          { id: 'cl1', kind: 'choose', title: 'Acutely breathless', prompt: 'On the ward he becomes acutely breathless: SpO₂ 82%, HR 128, BP 92/60, trachea deviated to the left. The drain was clamped for the transfer.', vitals: { spo2: 82, hr: 128, bp: '92/60', alarm: ['spo2', 'hr', 'bp'] },
            options: [
              { t: 'Unclamp the drain now and check it bubbles; high-flow oxygen; if he doesn’t improve, treat as tension and get senior help', v: 'best' },
              { t: 'Get a chest X-ray first', v: 'harm', why: 'Tension pneumothorax is a clinical diagnosis. Unclamp first.' },
              { t: 'Insert a second drain', v: 'wrong', why: 'Unclamp the one you have first.' },
            ], after: { vitals: { spo2: 93, hr: 108, bp: '128/76', alarm: [] } } },
        ],
        summary: 'A bubbling drain was clamped and he developed a tension pneumothorax. Unclamping fixed it.',
        teach: 'Never clamp a bubbling drain.' },
      { id: 'fellout', title: 'Drain falls out', after: 'after', refs: ['BTSP23'],
        stages: [
          { id: 'fo1', kind: 'choose', title: 'On the floor', prompt: 'The drain is on the floor, the wound is open and he’s more breathless.', vitals: { spo2: 90, alarm: ['spo2'] },
            options: [
              { t: 'Cover the wound with an occlusive dressing, give oxygen, check for re-accumulation (ultrasound or X-ray) and re-site through a fresh site if needed', v: 'best' },
              { t: 'Push the drain back in through the same hole', v: 'harm', why: 'It’s contaminated and you can’t control where it goes.' },
              { t: 'Watch and wait with no imaging', v: 'wrong', why: 'He is more breathless. Assess for a recurrent pneumothorax.' },
            ] },
        ],
        summary: 'Dislodged drain: wound sealed, reassessed, and re-sited through a clean site.',
        teach: 'Secure drains well: a good suture and dressing prevent most falls.' },
    ],
  });

  // =====================================================================
  // 5. Pleural aspiration
  // =====================================================================
  PR.add({
    id: 'proc-tap', title: 'Pleural aspiration (diagnostic and therapeutic)', short: 'Pleural aspiration', icon: 'tap', tone: 'tut', fields: ['EM', 'ICU'],
    blurb: 'A large unilateral effusion: scan, choose your window, aspirate safely, send the right samples and know when to stop.',
    stem: 'Mrs Evans, 74, 60 kg. Increasing breathlessness over three weeks. CXR: large left pleural effusion. Not on anticoagulants; platelets 280. She needs a diagnostic and therapeutic pleural aspiration.',
    vitals: { hr: 96, bp: '142/80', spo2: 92, rr: 26 },
    refs: ['BTSP23', 'BTSG23', 'NPSA08'],
    keyPoints: [
      'Ultrasound-guided by a trained operator, marked and done in the same position.',
      'Go just above the rib; never deep and low.',
      'Send pH in a blood-gas syringe, protein and LDH (with serum), microbiology and a large-volume cytology sample.',
      'Stop at 1.5 L, or sooner if she coughs or gets chest tightness.',
      'No vacuum bottles or wall suction.',
    ],
    stages: [
      { id: 'prep', kind: 'multi', title: 'Before you start', prompt: 'Select what you do.',
        options: [
          { t: 'Thoracic ultrasound by a trained operator, marking the site immediately before the procedure in the same position', v: 'best' },
          { t: 'Confirm the side: imaging, examination and the patient agree; time-out', v: 'best' },
          { t: 'Consent: pain, bleeding, infection, pneumothorax, vasovagal, re-expansion pulmonary oedema, failure', v: 'best' },
          { t: 'Check anticoagulants and clotting as indicated', v: 'best' },
          { t: 'Mark the site on the ward round and come back later', v: 'wrong', why: 'The skin mark moves relative to the fluid when she moves. Scan, mark and aspirate in the same position.' },
          { t: 'No scan needed for a large effusion: use the dullest spot', v: 'harm', why: 'Ultrasound guidance is the standard for pleural procedures (BTS 2023, NPSA 2008). Landmark techniques cause organ injury.' },
        ] },
      { id: 'pos', kind: 'choose', title: 'Position', prompt: 'How do you position her?',
        options: [
          { t: 'Sitting on the edge of the bed, leaning forward over a table with a pillow', v: 'best' },
          { t: 'Lying on her side, affected side up', v: 'ok', why: 'Fine if she can’t sit up: scan and mark in that position.' },
          { t: 'Lying flat on her back', v: 'wrong', why: 'The fluid sits posteriorly and you can’t reach it safely.' },
        ] },
      { id: 'window', kind: 'pick', title: 'Choose your window', prompt: 'Scanning down the left posterior chest (between the mid-scapular and posterior axillary lines). Tap the best intercostal window.', svg: SVG_WINDOWS, zones: ZONES_WINDOWS, hint: 'You want the deepest pocket of fluid with the diaphragm clearly below it.' },
      { id: 'kit', kind: 'multi', title: 'Kit', prompt: 'Select what you need.',
        options: [
          { t: '2% chlorhexidine in 70% alcohol, sterile gloves and drape', v: 'best' },
          { t: '1% lidocaine (up to 3 mg/kg)', v: 'best' },
          { t: 'Aspiration needle or catheter with a three-way tap', v: 'best' },
          { t: '50 mL syringe and a drainage bag', v: 'best' },
          { t: 'Sample pots: heparinised blood-gas syringe, plain tubes, blood culture bottles, cytology pot', v: 'best' },
          { t: 'Vacuum bottle or wall suction to drain faster', v: 'wrong', why: 'BTS 2023: use manual syringe aspiration or gravity drainage. Vacuum bottles and wall suction should not be used.' },
          { t: 'Chest drain kit', v: 'wrong', why: 'Not needed for an aspiration.' },
        ] },
      { id: 'do', kind: 'order', title: 'Aspirate', prompt: 'Put the steps in order.',
        items: [
          'Clean, drape and infiltrate local anaesthetic over the upper border of the rib',
          'Advance the local anaesthetic needle until pleural fluid is aspirated; note the depth',
          'Insert the aspiration needle or catheter just above the rib, aspirating until fluid returns',
          'Attach the three-way tap and take your samples first',
          'Aspirate in 50 mL cycles (or drain by gravity), watching her the whole time',
          'Remove the catheter and apply a dressing',
        ] },
      { id: 'samples', kind: 'multi', title: 'Send the samples', prompt: 'Which samples do you send?',
        options: [
          { t: 'pH in a heparinised blood-gas syringe on a blood-gas analyser', v: 'best', why: 'Not needed if the fluid is frank pus.' },
          { t: 'Protein and LDH, with serum protein and LDH', v: 'best', why: 'Light’s criteria.' },
          { t: 'Microscopy, Gram stain and culture (plain pot and blood culture bottles)', v: 'best' },
          { t: 'Cytology — as large a volume as you can', v: 'best' },
          { t: 'Glucose', v: 'ok', why: 'Useful (low in infection, rheumatoid and malignancy).' },
          { t: 'pH on litmus paper', v: 'wrong', why: 'Unreliable: use a blood-gas analyser.' },
          { t: 'Amylase on every sample', v: 'wrong', why: 'Only if pancreatitis or oesophageal rupture is suspected.' },
        ] },
      { id: 'volume', kind: 'choose', title: 'How much?', prompt: 'You’ve drained 1.2 L. She feels better but has started to cough and says her chest feels tight.',
        options: [
          { t: 'Stop now: cough and chest tightness are signs to stop, and never take more than 1.5 L at a time', v: 'best', why: 'Lowers the risk of re-expansion pulmonary oedema.' },
          { t: 'Carry on to dryness to save a repeat procedure', v: 'harm', why: 'Risk of re-expansion pulmonary oedema, which can be fatal.' },
          { t: 'Pause for two minutes, then go on to 2 L', v: 'wrong', why: 'Stop: 1.5 L is the maximum, and symptoms mean stop earlier.' },
        ] },
    ],
    problems: [
      { id: 'dry', title: 'Dry tap', after: 'kit', refs: ['BTSP23'],
        stages: [
          { id: 'dr1', kind: 'choose', title: 'Nothing comes back', prompt: 'With the local anaesthetic needle at 3 cm you aspirate nothing; at 4 cm, still nothing.',
            options: [
              { t: 'Stop and rescan: has she moved, is the fluid loculated, is the depth right? Don’t redirect blindly; get help if still unsuccessful', v: 'best' },
              { t: 'Go deeper and angle downwards to the bottom of the effusion', v: 'harm', why: 'Low and deep is where the diaphragm, spleen and (on the right) liver are.' },
              { t: 'Swap to a longer needle and try again at the same spot', v: 'wrong', why: 'Find out why first.' },
            ] },
          { id: 'dr2', kind: 'info', title: 'Rescan', body: '<p>She had slumped since the scan, so the mark had moved. Rescanned and re-marked: fluid aspirates at 2.5 cm.</p>' },
        ],
        summary: 'Dry tap: stopped and rescanned instead of going deeper.',
        teach: 'If you don’t get fluid where the scan says it should be, the scan or the position has changed.' },
      { id: 'vasovagal', title: 'Vasovagal reaction', after: 'do', refs: ['BTSP23'],
        stages: [
          { id: 'vv1', kind: 'choose', title: 'Pale and clammy', prompt: 'Part-way through she becomes pale and clammy: HR 42, BP 70/40.', vitals: { hr: 42, bp: '70/40', alarm: ['hr', 'bp'] },
            options: [
              { t: 'Stop, remove the needle, lie her flat with legs raised; atropine 500 micrograms IV if the bradycardia persists', v: 'best' },
              { t: 'Carry on: it’ll pass', v: 'harm', why: 'Stop the stimulus and treat.' },
              { t: 'Give a fluid bolus and carry on', v: 'wrong', why: 'Stop first.' },
            ], after: { vitals: { hr: 78, bp: '124/72', alarm: [] } } },
        ],
        summary: 'Vasovagal reaction: stopped, laid flat and recovered.',
        teach: 'Pleural procedures can cause vasovagal reactions; have atropine and a way to lie the patient flat.' },
      { id: 'air', title: 'Air in the syringe', after: 'do', refs: ['BTSP23'],
        stages: [
          { id: 'ai1', kind: 'choose', title: 'Bubbles and breathlessness', prompt: 'Halfway through, air bubbles appear in the syringe and she becomes more breathless.', vitals: { spo2: 89, alarm: ['spo2'] },
            options: [
              { t: 'Stop, remove the needle and assess for a pneumothorax with ultrasound or X-ray, then manage by size and symptoms', v: 'best' },
              { t: 'Keep going: tiny bubbles are normal', v: 'wrong', why: 'Air plus new breathlessness means pneumothorax until proven otherwise.' },
            ] },
        ],
        summary: 'Air aspirated with worsening breathlessness: stopped and assessed for a pneumothorax.',
        teach: 'A leaky connection can draw in air, but new symptoms need imaging.' },
      { id: 'pus', title: 'Turbid fluid', after: 'do', refs: ['BTSG23'],
        stages: [
          { id: 'pu1', kind: 'choose', title: 'Cloudy, foul-smelling fluid', prompt: 'The fluid is cloudy and smells foul. pH on the blood-gas analyser is 6.9. She has a temperature of 38.4 °C.',
            options: [
              { t: 'Suspect a complicated parapneumonic effusion or empyema: send cultures, start antibiotics, and arrange a chest drain with the respiratory team', v: 'best', why: 'pH below 7.2 in a suspected pleural infection is an indication for drainage.' },
              { t: 'Drain it to dryness and discharge her', v: 'harm', why: 'Infected pleural fluid needs a drain and antibiotics.' },
              { t: 'Repeat the pH on litmus paper', v: 'wrong', why: 'Unreliable.' },
            ] },
        ],
        summary: 'Turbid fluid with pH 6.9: pleural infection needing a drain and antibiotics.',
        teach: 'pH below 7.2 in suspected pleural infection means drainage.' },
      { id: 'blood', title: 'Blood-stained fluid', after: 'do', refs: ['BTSP23'],
        stages: [
          { id: 'bl1', kind: 'choose', title: 'Fresh blood', prompt: 'The fluid suddenly turns from straw-coloured to fresh blood, and her heart rate rises to 118.', vitals: { hr: 118, bp: '118/70', alarm: ['hr'] },
            options: [
              { t: 'Stop, remove the needle, monitor closely, check haemoglobin and the pleural fluid haematocrit, and get senior help; image for a haemothorax', v: 'best', why: 'Possible intercostal vessel injury.' },
              { t: 'Carry on: malignant effusions are often blood-stained', v: 'harm', why: 'A change to fresh blood with a rising heart rate suggests vessel injury.' },
            ] },
        ],
        summary: 'Sudden fresh blood with tachycardia: stopped and assessed for a haemothorax.',
        teach: 'Uniformly blood-stained fluid is common; a sudden change to fresh blood is not.' },
    ],
  });
})();

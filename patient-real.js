/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Realistic patient: 3D-rendered images of the person on the trolley (folder patients/), with live signs drawn on top.
   - Body images were rendered for CrashCall in Blender from the MakeHuman base mesh (assets released as CC0).
   - patient-data.js says which image each scenario uses and where the landmarks are (eyes, mouth, elbows, wrists, knees…).
   - Each body has a skin mask, so pallor, flushing, cyanosis, mottling and rashes only ever touch exposed skin.
   - Seen from above, face up, head on the left of the screen: the patient's LEFT side is at the TOP.
   If an image isn't available (for example offline and never opened before), patient.js falls back to the drawn patient. */
(function () {
  const S = (window.Sim = window.Sim || {});
  const D = S.PATIENT_DATA; if (!D) return;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const f1 = (v) => (+v).toFixed(1);
  const url = (n) => `patients/${n}.webp?v=${D.v}`;
  const BOX = D.box; // x, y, w, h of the picture in the 800 × 420 view
  const cache = {};
  const load = (n) => cache[n] || (cache[n] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(n); i.onerror = () => { delete cache[n]; no(new Error(n)); }; i.src = url(n); }));

  // Which picture: listed for the scenario, else the closest match for sex, age group and skin tone
  function choose(scn, W, tone, set, p) {
    if (D.use[scn.id]) return D.use[scn.id];
    const sx = W.grp === 'infant' ? 'm' : W.female ? 'f' : 'm', L = p.look || {};
    const wear = W.grp === 'infant' ? 'nappy' : set === 'theatre' && L.drapes !== false ? (p.pregnant || L.pregnant ? 'pdrape' : 'drape') : p.pregnant || L.pregnant ? 'preg' : 'gown';
    const all = Object.keys(D.lm).map((k) => k.split('-'));
    const pick = (w) => all.filter((a) => a[0] === W.grp && a[1] === sx && a[3] === w && a.length === 4).sort((a, b) => Math.abs(a[2] - tone) - Math.abs(b[2] - tone))[0];
    const r = pick(wear) || pick('gown'); return r ? r.join('-') : null;
  }

  function prepare(scn, W, tone, set, p) {
    const key = choose(scn, W, tone, set, p); if (!key || !D.lm[key]) return null;
    const [g, sx, t] = key.split('-'), head = `head-${g}-${sx}-${t}`;
    return { key, head: D.heads[head] ? head : null, lm: D.lm[key], tone: +t, grp: g, ready: Promise.all([load(key), load(key + '_m')].concat(D.heads[head] ? [load(head)] : [])) };
  }

  // The parts that stay put: picture, breathing chest, closed-eyes head, skin tints. Built once per case so nothing flickers.
  function baseSVG(R) {
    const m = R.lm, [x, y, w, h] = BOX, img = (n) => `<image href="${url(n)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
    const cx = (m.shL[0] + m.hipL[0]) / 2, rx = (m.hipL[0] - m.shL[0]) * 0.52, ry = Math.abs(m.shL[1] - 225) * 0.98;
    const hd = R.head && D.heads[R.head];
    return `<defs>
      <clipPath id="prBed"><rect x="152" y="${y}" width="508" height="${h}" rx="15"/></clipPath>
      <mask id="prSkin" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}">${img(R.key + '_m')}</mask>
      <radialGradient id="prChestG"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
      <mask id="prChest" maskUnits="userSpaceOnUse" x="${f1(cx - rx)}" y="${f1(225 - ry)}" width="${f1(rx * 2)}" height="${f1(ry * 2)}"><ellipse cx="${f1(cx)}" cy="225" rx="${f1(rx)}" ry="${f1(ry)}" fill="url(#prChestG)"/></mask>
      ${hd ? `<radialGradient id="prHeadG"><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="prHead" maskUnits="userSpaceOnUse" x="${hd[0]}" y="${hd[1]}" width="${hd[2]}" height="${hd[3]}"><ellipse cx="${f1(m.eyeL[0])}" cy="225" rx="${f1(m.headw * 0.5)}" ry="${f1(m.headw * 0.92)}" fill="url(#prHeadG)"/></mask>` : ''}
      <filter id="prB2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"/></filter><filter id="prB1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation=".8"/></filter><filter id="prB5" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
      <filter id="prSh" x="-20%" y="-20%" width="150%" height="160%"><feDropShadow dx="-1" dy="2.4" stdDeviation="1.6" flood-color="#141c28" flood-opacity=".38"/></filter>
      <radialGradient id="prLegG" gradientUnits="userSpaceOnUse" cx="${f1(m.kneeL[0] + 10)}" cy="225" r="${f1((m.toe - m.hipL[0]) * 0.62)}"><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></radialGradient>
      <mask id="prMott" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#prLegG)"/></mask>
    </defs>
    <g clip-path="url(#prBed)">${img(R.key)}
      <g mask="url(#prChest)"><g class="chest" style="transform-origin:${f1(cx)}px 225px">${img(R.key)}</g></g>
      ${hd ? `<g id="prClosed" mask="url(#prHead)" style="display:none"><image href="${url(R.head)}" x="${hd[0]}" y="${hd[1]}" width="${hd[2]}" height="${hd[3]}" preserveAspectRatio="none"/></g>` : ''}
      <g mask="url(#prSkin)" id="prTint"></g></g>`;
  }

  // Colour changes on exposed skin
  function tint(R, v) {
    const m = R.lm, [x, y, w, h] = BOX, dark = R.tone >= 3, o = [];
    const wash = (fill, op, mode) => { if (op > 0.01) o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${op.toFixed(3)}" style="mix-blend-mode:${mode}"/>`); };
    wash(dark ? '#8f8a84' : '#d9d3c2', v.pallor * (dark ? 0.55 : 0.6), 'color'); if (!dark) wash('#f3eee2', v.pallor * 0.22, 'normal');
    wash('#e2493c', v.flush * (dark ? 0.32 : 0.34), 'multiply');
    wash(dark ? '#5d6a85' : '#a3aecb', v.cyan * (dark ? 0.6 : 0.75), 'multiply'); wash('#8b93a8', v.cyan * 0.35, 'color');
    const spot = (px, py, rx, ry, fill, op) => { if (op > 0.02) o.push(`<ellipse cx="${f1(px)}" cy="${f1(py)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}" opacity="${op.toFixed(2)}" filter="url(#prB2)" style="mix-blend-mode:multiply"/>`); };
    // cyanosis is clearest in the lips and fingertips; cold, dusky feet when perfusion is poor
    const s = m.headw / 19;
    spot(m.mouth[0], m.mouth[1], 3.4 * s, 6.4 * s, '#666ea8', v.lips * 0.9); ['L', 'R'].forEach((k) => { spot(m['tip' + k][0], m['tip' + k][1], 11 * s, 9 * s, '#8089b3', v.lips * 0.6); spot(m['toe' + k][0] + 4, m['toe' + k][1], 22 * s, 15 * s, '#8790b0', Math.max(v.lips * 0.5, v.cool * 0.6)); });
    if (v.mottle) o.push(`<g mask="url(#prMott)"><rect x="${x}" y="${y}" width="${w}" height="${h}" filter="url(#${dark ? 'pvLivedoD' : 'pvLivedo'})" opacity="${(0.62 + v.mottle * 0.38).toFixed(2)}" style="mix-blend-mode:multiply"/></g>`);
    return o.join('') + v.skin;
  }

  // ---------- helpers for things placed on the body ----------
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
  const at = (p, r, inner, extra) => `<g transform="translate(${f1(p[0])} ${f1(p[1])}) rotate(${f1(r || 0)})"${extra || ''}>${inner}</g>`;
  const tube = (d, col, w, hi) => `<path d="${d}" stroke="#141c28" stroke-width="${w + 1}" opacity=".16" fill="none" transform="translate(-.8 2)" stroke-linecap="round"/><path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#fff" stroke-width="${Math.max(0.6, w * 0.28)}" opacity="${hi == null ? 0.55 : hi}" fill="none" stroke-linecap="round" transform="translate(0 ${-w * 0.2})"/>`;
  const label = (x, y, t, col) => `<text x="${f1(x)}" y="${f1(y)}" font-size="10" font-weight="700" text-anchor="middle" fill="${col || '#24344d'}" stroke="#fff" stroke-width="2.6" paint-order="stroke" stroke-linejoin="round">${t}</text>`;

  const SIDE = (scn) => { if (scn.drainSide) return scn.drainSide; const s = (scn.title + ' ' + scn.stem).toLowerCase(), m = /\b(left|right)\b[^.;]{0,28}\b(chest|thora|haemothorax|pneumothorax|subclavian|side of (his|her) chest)/.exec(s); return m && m[1] === 'right' ? 'R' : 'L'; };
  // Where an injury is, when the scenario just says "wound"
  const WOUND = { 'em-tbi': 'scalpR', 'paed-head-injury': 'scalpR', 'em-sdh-doac': 'scalpL', 'em-facial-trauma': 'face', 'em-stab-haemothorax': 'chestLatL', 'em-open-ptx': 'chestLatR', 'em-stab-tamponade': 'parasternalL', 'em-stab-abdomen': 'luq', 'em-pea-arrest': 'dressing', 'em-elderly-trauma': 'grazeL', 'paed-trauma': 'grazeL' };

  // Signs that sit on the skin (clipped to exposed skin by the mask)
  function skinSigns(R, eng, scn) {
    const m = R.lm, p = eng.p, L = p.look || {}, LG = L.legs || {}, o = [], dark = R.tone >= 3, s = m.headw / 19;
    const x0 = m.neck[0] - 4, x1 = m.toe - 8;
    if (L.urticaria) for (let i = 0; i < 95; i++) {
      const x = x0 + ((i * 67.3) % (x1 - x0)), y = 125 + ((i * 41.7) % 200), rx = (3.4 + (i % 4) * 1.7) * s, ry = (2.8 + (i % 3) * 1.4) * s;
      o.push(`<g transform="rotate(${(i * 37) % 90} ${f1(x)} ${f1(y)})"><ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx * 1.5)}" ry="${f1(ry * 1.5)}" fill="${dark ? '#6b2a22' : '#d8453a'}" opacity=".34" filter="url(#prB1)"/><ellipse cx="${f1(x - 0.5)}" cy="${f1(y - 0.5)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${dark ? '#b07a66' : '#f7cfc2'}" opacity=".62" filter="url(#prB1)"/></g>`);
    }
    if (LG.purpura) ['L', 'R'].forEach((k, j) => { for (let i = 0; i < 46; i++) { const t = ((i * 0.6180) % 1), a = m['hip' + k], b = m['ank' + k], q = lerp(a, b, 0.25 + t * 0.85), r = (0.7 + (i % 5) * 0.62) * s, yy = q[1] + (((i * 29 + j * 11) % 27) - 13) * 0.8; o.push(`<ellipse cx="${f1(q[0])}" cy="${f1(yy)}" rx="${f1(r * 1.5)}" ry="${f1(r * 1.1)}" transform="rotate(${(i * 53) % 180} ${f1(q[0])} ${f1(yy)})" fill="#7a2048" opacity=".3"/><ellipse cx="${f1(q[0])}" cy="${f1(yy)}" rx="${f1(r)}" ry="${f1(r * 0.75)}" fill="#4b0f2c" opacity=".82"/>`); } });
    [['left', 'L'], ['right', 'R']].forEach(([n, k]) => {
      const g = LG[n]; if (!g) return; const hip = m['hip' + k], kn = m['knee' + k], an = m['ank' + k];
      if (g.swollen) { const c = lerp(kn, an, 0.42); o.push(at(c, ang(kn, an), `<ellipse rx="${f1((an[0] - kn[0]) * 0.55)}" ry="${22 * s}" fill="#d2493c" opacity=".26" filter="url(#prB5)" style="mix-blend-mode:multiply"/>`)); }
      if (g.bruise) { const c = lerp(hip, kn, 0.72); o.push(at(c, ang(hip, kn), `<ellipse rx="22" ry="11" fill="#4c2a63" opacity=".42" filter="url(#prB5)"/><ellipse cx="7" cy="3" rx="11" ry="6" fill="#391d4f" opacity=".42" filter="url(#prB2)"/><ellipse cx="-14" cy="-4" rx="9" ry="6" fill="#8d7a2c" opacity=".28" filter="url(#prB2)"/>`)); }
      if (g.bite) { const c = lerp(kn, an, 0.93); o.push(at(c, ang(kn, an), `<ellipse rx="17" ry="12" fill="#5c2b63" opacity=".42" filter="url(#prB2)"/><circle cx="-2.4" cy="-1.600" r="1.1" fill="#36070d"/><circle cx="2.200" cy="1.600" r="1.1" fill="#36070d"/>`)); }
    });
    if (L.facialOedema) [m.eyeL, m.eyeR].forEach((e) => o.push(`<ellipse cx="${f1(e[0])}" cy="${f1(e[1])}" rx="${5.6 * s}" ry="${7 * s}" fill="${dark ? '#8a5040' : '#eda08e'}" opacity=".6" filter="url(#prB1)"/><path d="M${f1(e[0] + 0.4)} ${f1(e[1] - 4.2 * s)} q${1.6 * s} ${4.2 * s} 0 ${8.4 * s}" stroke="#4a2018" stroke-width=".8" fill="none" opacity=".75"/>`)), o.push(`<ellipse cx="${f1(m.mouth[0])}" cy="${f1(m.mouth[1])}" rx="${3.6 * s}" ry="${7 * s}" fill="#c4574f" opacity=".5" filter="url(#prB1)"/>`);
    if (L.redEye) o.push(`<ellipse cx="${f1(m.eyeR[0])}" cy="${f1(m.eyeR[1])}" rx="${2 * s}" ry="${3.4 * s}" fill="#d3262a" opacity=".55" filter="url(#prB1)"/>`);
    if (WOUND[scn.id] === 'face') o.push(`<ellipse cx="${f1(m.nose[0])}" cy="225" rx="${10 * s}" ry="${13 * s}" fill="#6a2a50" opacity=".38" filter="url(#prB2)"/><path d="M${f1(m.nose[0] + 1)} 223 C${f1(m.mouth[0])} 219 ${f1(m.mouth[0] + 6)} 214 ${f1(m.mouth[0] + 14)} 211 M${f1(m.nose[0] + 1)} 227 C${f1(m.mouth[0] + 2)} 230 ${f1(m.mouth[0] + 8)} 233 ${f1(m.mouth[0] + 15)} 239" stroke="#7d0c10" stroke-width="${3 * s}" fill="none" stroke-linecap="round" opacity=".88"/><ellipse cx="${f1(m.mouth[0])}" cy="225" rx="${3.4 * s}" ry="${7 * s}" fill="#7d0c10" opacity=".7" filter="url(#prB1)"/>`);
    if (WOUND[scn.id] === 'grazeL') o.push(at(lerp(m.elbL, m.wrL, 0.2), ang(m.elbL, m.wrL), `<ellipse rx="9" ry="4.500" fill="#a3201c" opacity=".45" filter="url(#prB1)"/><path d="M-7 -1.500 L6 -2.600 M-6 .8 L7 .2 M-4 2.800 L5 2.200" stroke="#6d0d0d" stroke-width=".8" opacity=".8"/>`));
    if (L.sweaty || (p.sym > 0.55 && !p.ventilated)) { // sheen and beads of sweat on the forehead and upper chest
      const fx = m.eyeL[0] - 8 * s; o.push(`<ellipse cx="${f1(fx)}" cy="225" rx="${4 * s}" ry="${9 * s}" fill="#fff" opacity=".26" filter="url(#prB2)"/>`);
      for (let i = 0; i < 26; i++) { const face = i < 15, x = face ? m.eyeL[0] - (3 + ((i * 7.3) % 10)) * s : m.neck[0] + 4 + ((i * 11.7) % 26), y = 225 + (((i * 17.9) % 27) - 13.5) * s * (face ? 1 : 2.4); o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${(0.45 + (i % 3) * 0.18) * s}" fill="#e6f4ff" opacity=".85"/><circle cx="${f1(x + 0.2)}" cy="${f1(y + 0.35)}" r="${0.4 * s}" fill="#4a2a1c" opacity=".25"/>`); }
    }
    return o.join('');
  }

  // Equipment, lines and dressings on the patient
  function overlay(R, eng, scn, set) {
    const m = R.lm, p = eng.p, L = p.look || {}, LG = L.legs || {}, o = [], add = (x) => o.push(x), s = m.headw / 19, key = R.key, kid = !!p.paed;
    const covered = /gown|preg/.test(key), draped = /drape/.test(key);
    const mx = m.mouth[0], nx = m.neck[0];
    // ---- limbs: injuries and splints
    [['left', 'L'], ['right', 'R']].forEach(([n, k]) => {
      const g = LG[n] || {}, hip = m['hip' + k], kn = m['knee' + k], an = m['ank' + k], th = ang(hip, kn);
      if (g.kneeDressing) add(at(kn, ang(hip, an), `<rect x="-21" y="-7" width="42" height="14" rx="3" fill="#f8f8f5" filter="url(#prSh)"/><rect x="-15" y="-4" width="30" height="8" rx="2" fill="#ece9e0"/>`));
      if (g.wound) {
        const c = lerp(hip, kn, 0.7), done = g.tourniquetIf && eng.did(g.tourniquetIf);
        if (!done) add(at(c, 0, `<path d="M-20 4 C-30 16 -14 30 8 26 C30 30 40 12 22 4 Z" fill="#7d0a0d" opacity=".82" filter="url(#prB1)"/><path d="M-10 10 C-4 18 12 20 20 12" stroke="#d8494a" stroke-width="1.600" opacity=".55" fill="none"/>`));
        add(at(c, th, `<path d="M-14 -4 C-6 -9 6 -8 14 -3 C10 3 -4 7 -14 -4Z" fill="#4a0507" stroke="#a3282a" stroke-width="1.600"/><path d="M-8 -3 C-2 -5 4 -4 9 -2" stroke="#c9504c" stroke-width="1.200" fill="none"/>`));
        if (done) add(at(lerp(hip, kn, 0.42), th, `<rect x="-6" y="-25" width="12" height="50" rx="3" fill="#17191d" filter="url(#prSh)"/><rect x="-4" y="-25" width="2" height="50" fill="#fff" opacity=".12"/><rect x="-10" y="-3" width="20" height="5" rx="2.500" fill="#d5502b"/>`));
      }
      const lbS = scn.longBone && (scn.longBone.side || 'left') === n ? eng.flags.splinted : null;
      if (lbS) {
        const len = Math.hypot(an[0] - hip[0], an[1] - hip[1]), a = ang(hip, an);
        if (lbS === 'traction') add(at(hip, a, `<g filter="url(#prSh)">${[-23, 23].map((y) => `<path d="M8 ${y} L${f1(len + 34)} ${y * 0.7}" stroke="#aab3bc" stroke-width="3.600"/><path d="M8 ${y - 0.8} L${f1(len + 34)} ${y * 0.7 - 0.8}" stroke="#fff" stroke-width="1" opacity=".7"/>`).join('')}<path d="M${f1(len + 34)} -17 V17" stroke="#78828c" stroke-width="4"/>${[0.14, 0.4, 0.66, 0.9].map((t) => `<rect x="${f1(len * t - 6)}" y="-24" width="12" height="48" rx="3" fill="#28578f"/><rect x="${f1(len * t - 6)}" y="-24" width="12" height="14" rx="3" fill="#fff" opacity=".13"/>`).join('')}<path d="M${f1(len + 4)} 0 H${f1(len + 34)}" stroke="#e8a81c" stroke-width="2.200"/></g>`) + label((hip[0] + an[0]) / 2, k === 'L' ? Math.min(hip[1], an[1]) - 28 : Math.max(hip[1], an[1]) + 36, 'traction splint'));
        else add(at(hip, a, `<path d="M22 -27 H${f1(len + 18)} V25 H22 Z" fill="#e88320" opacity=".42" stroke="#b85f0c" stroke-width="1.400" stroke-linejoin="round" filter="url(#prSh)"/>${[0.3, 0.55, 0.8].map((t) => `<rect x="${f1(len * t)}" y="-28" width="8" height="54" fill="#23262b" opacity=".85"/>`).join('')}`) + label((hip[0] + an[0]) / 2, k === 'L' ? hip[1] - 32 : hip[1] + 40, 'splinted'));
      }
    });
    if (LG.purpura) add(label(m.kneeL[0], 229, 'non-blanching rash', '#6d1f3d'));
    // ---- blood and wounds on the trunk or head
    const nip = (k) => m['nip' + k], stain = (x, y, r) => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${r * 1.3}" ry="${r}" fill="#7d0a0d" opacity=".72" filter="url(#prB2)"/><ellipse cx="${f1(x + 3)}" cy="${f1(y + 1)}" rx="${r * 0.8}" ry="${r * 0.6}" fill="#4d0407" opacity=".75" filter="url(#prB1)"/>`;
    const slit = (x, y, a) => at([x, y], a, '<path d="M-6 0 Q0 -3.400 6 0 Q0 3 -6 0Z" fill="#33030500" stroke="none"/><path d="M-6 0 Q0 -3 6 0 Q0 3 -6 0Z" fill="#350305" stroke="#a8302c" stroke-width="1"/>');
    const w = L.wound ? (L.wound === 'left-chest' ? 'none' : WOUND[scn.id] || 'chestLatL') : null;
    const latY = (k) => 225 + (k === 'L' ? -1 : 1) * Math.abs(m.shL[1] - 225) * 0.8;
    if (w === 'chestLatL' || w === 'chestLatR') { const k = w.slice(-1), x = nip(k)[0] + 14, y = latY(k); add(stain(x, y, 11) + slit(x, y, 12)); }
    if (w === 'parasternalL') add(stain(nip('L')[0] + 6, 215, 11) + slit(nip('L')[0] + 6, 215, 14));
    if (w === 'luq') add(stain(m.navel[0] - 22, 209, 14) + at([m.navel[0] - 20, 209], 0, '<path d="M-9 2 C-13 -8 -2 -12 2 -6 C7 -13 16 -7 11 1 C15 9 4 12 0 7 C-5 12 -12 9 -9 2Z" fill="#c9706a" stroke="#8c2f2f" stroke-width="1"/><path d="M-6 1 C-6 -5 0 -6 2 -2 C5 -7 10 -4 8 1" stroke="#f0b0a6" stroke-width="1.600" fill="none"/>'));
    if (w === 'dressing') add(`<rect x="${f1(m.navel[0] - 34)}" y="218" width="58" height="14" rx="2.500" fill="#f7f6f1" filter="url(#prSh)"/><path d="M${f1(m.navel[0] - 28)} 225 h46" stroke="#b04a40" stroke-width="2" opacity=".35"/>`);
    if (w === 'scalpL' || w === 'scalpR') { const y = 225 + (w === 'scalpL' ? -1 : 1) * m.headw * 0.62, x = m.eyeL[0] - 11 * s; add(`<ellipse cx="${f1(x - 5)}" cy="${f1(y)}" rx="${10 * s}" ry="${6 * s}" fill="#7d0a0d" opacity=".72" filter="url(#prB1)"/>` + slit(x, y, 30)); }
    // ---- pelvic binder
    if (L.binder || eng.did('pelvic_binder')) { const x = m.hipL[0] - 20, hw = Math.abs(m.hipL[1] - 225) + 25; add(`<g filter="url(#prSh)"><path d="M${f1(x)} ${f1(225 - hw)} Q${f1(x + 4)} 225 ${f1(x)} ${f1(225 + hw)} H${f1(x + 32)} Q${f1(x + 36)} 225 ${f1(x + 32)} ${f1(225 - hw)} Z" fill="#1d2026"/><path d="M${f1(x + 3)} ${f1(225 - hw)} Q${f1(x + 7)} 225 ${f1(x + 3)} ${f1(225 + hw)}" stroke="#fff" stroke-width="1.500" opacity=".16" fill="none"/><rect x="${f1(x + 5)}" y="211" width="26" height="28" rx="4" fill="#3c4350"/><path d="M${f1(x + 18)} 213 V237" stroke="#d8dde4" stroke-width="1.200" stroke-dasharray="3 2"/></g>` + label(x + 16, 225 - hw - 5, 'pelvic binder')); }
    // ---- ECG electrodes: red right arm, yellow left arm, green towards the left leg (UK colours)
    const eX = nx + 9, eY = Math.abs(m.shL[1] - 225) * 0.5;
    const ex = [[eX, 225 + eY, '#cf3038'], [eX, 225 - eY, '#e2b91e'], covered || draped ? null : [m.navel[0] - 6, 225 - Math.abs(m.shL[1] - 225) * 0.62, '#2f8f45']].filter(Boolean);
    // Under a gown the electrodes are hidden, so the leads run in at the neckline
    if (covered) ['#cf3038', '#e2b91e', '#2f8f45'].forEach((c, i) => { const x = nx + 9 * s, y = 225 - 9 + i * 4; add(`<path d="M${f1(x)} ${f1(y)} C ${f1(nx - 1)} ${f1(y - 16)}, ${f1(nx + 2 - i * 3)} ${158 - i * 4}, ${f1(nx - 24)} ${128 - i * 5} S 190 ${74 + i * 5}, 150 ${46 + i * 6}" stroke="${c}" stroke-width="1.500" fill="none" opacity=".92"/>`); });
    else ex.forEach(([x, y, c], i) => add(`<path d="M${f1(x)} ${f1(y)} C ${f1(x - 6)} ${f1(y - 24 - i * 5)}, ${f1(nx + 6 - i * 4)} ${150 - i * 5}, ${f1(nx - 24)} ${128 - i * 5} S 190 ${74 + i * 5}, 150 ${46 + i * 6}" stroke="${c}" stroke-width="1.500" fill="none" opacity=".92"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${6.4 * Math.min(1, s)}" fill="#f3f4f2" filter="url(#prSh)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${2.9 * Math.min(1, s)}" fill="${c}"/><circle cx="${f1(x - 0.8)}" cy="${f1(y - 0.9)}" r=".9" fill="#fff" opacity=".8"/>`));
    // ---- pulse oximeter on the right index finger
    if (!p.noMonitor) add(at(m.tipR, ang(m.handR, m.tipR), `<rect x="-8" y="-4.500" width="15" height="9" rx="3.500" fill="#e9edf1" filter="url(#prSh)"/><rect x="-3" y="-1.500" width="5" height="3" rx="1.500" fill="#e0413a" opacity=".85"/>`) + `<path d="M${f1(m.tipR[0] + 7)} ${f1(m.tipR[1])} C ${f1(m.tipR[0] + 60)} ${f1(m.tipR[1] + 24)}, 470 352, 520 366" stroke="#c9d1d9" stroke-width="2" fill="none"/>`);
    // ---- neck
    if (L.collar) add(`<g filter="url(#prSh)"><path d="M${f1(mx + 7 * s)} ${225 - 15 * s} C${f1(mx + 12 * s)} ${225 - 22 * s} ${f1(nx + 8 * s)} ${225 - 25 * s} ${f1(nx + 13 * s)} ${225 - 21 * s} C${f1(nx + 6 * s)} ${225 - 8 * s} ${f1(nx + 6 * s)} ${225 + 8 * s} ${f1(nx + 13 * s)} ${225 + 21 * s} C${f1(nx + 8 * s)} ${225 + 25 * s} ${f1(mx + 12 * s)} ${225 + 22 * s} ${f1(mx + 7 * s)} ${225 + 15 * s} C${f1(mx + 12 * s)} ${225 + 7 * s} ${f1(mx + 12 * s)} ${225 - 7 * s} ${f1(mx + 7 * s)} ${225 - 15 * s}Z" fill="#eef1f3"/><ellipse cx="${f1(nx + 1)}" cy="225" rx="${4 * s}" ry="${7 * s}" fill="#9a6a50"/><path d="M${f1(mx + 11 * s)} ${225 - 15 * s} C${f1(mx + 15 * s)} ${225 - 6 * s} ${f1(mx + 15 * s)} ${225 + 6 * s} ${f1(mx + 11 * s)} ${225 + 15 * s}" stroke="#aeb8c2" stroke-width="1" fill="none"/><path d="M${f1(nx - 3)} ${225 - 23 * s} l${9 * s} 0 M${f1(nx - 3)} ${225 + 23 * s} l${9 * s} 0" stroke="#2c6fb3" stroke-width="3"/></g>`);
    else if (p.cvp > 14) add(`<path d="M${f1(mx + 9)} ${225 + 10 * s} C${f1(nx - 2)} ${225 + 8 * s} ${f1(nx + 4)} ${225 + 9 * s} ${f1(nx + 10)} ${225 + 6 * s}" stroke="${R.tone >= 3 ? '#2b2438' : '#5a5f94'}" stroke-width="${3 * s}" fill="none" opacity=".5" filter="url(#prB1)"/>` + label(nx - 4, 225 + 54 * s, '↑ JVP'));
    if (p.cvc) add(at([nx + 1, 225 + 13 * s], 25, `<rect x="-7" y="-5" width="17" height="11" rx="2" fill="#dfeaf2" opacity=".6"/><rect x="-1" y="-2.500" width="9" height="5" rx="2" fill="#2f62bd" filter="url(#prSh)"/>`) + ['#93b4ef', '#e8e8e8', '#d98a8a'].map((c, i) => `<path d="M${f1(nx + 9)} ${f1(225 + 14 * s + i)} C ${f1(nx + 40)} ${330 + i * 5}, 560 ${372 + i * 4}, 700 ${330 + i * 5}" stroke="${c}" stroke-width="1.700" fill="none"/>`).join(''));
    // ---- airway and oxygen
    const byBag = p.handBag || (p.sga && !p.ventilated && set !== 'theatre'), vent = p.ventilated || p.sga, circ = `M${f1(mx + 3)} 225 C ${f1(mx + 26)} 222, ${f1(mx + 34)} 150, ${f1(mx - 6)} 118 S 170 96, 130 95`;
    if (vent) {
      if (byBag) { const x = mx + 10 * s; add(`<g filter="url(#prSh)"><rect x="${f1(x)}" y="221" width="${12 * s}" height="8" rx="2" fill="#dfe6ea"/><ellipse cx="${f1(x + 30 * s)}" cy="225" rx="${21 * s}" ry="${12 * s}" fill="#7fb7c9" opacity=".94"/></g>`); } // hand-ventilated: a bag, not the ventilator
      else add(tube(circ, '#a9c6e4', 8.5, 0.5) + `<path d="${circ}" stroke="#5f86b3" stroke-width="8.500" stroke-dasharray="1.200 3" fill="none" opacity=".45"/>`);
      add(`<path d="M${f1(mx - 1)} ${225 - 14 * s} Q${f1(mx + 2)} 225 ${f1(mx - 1)} ${225 + 14 * s}" stroke="#f4f4ef" stroke-width="${3.4 * s}" fill="none" opacity=".95"/>`);
      add(p.ventilated ? `<rect x="${f1(mx - 3)}" y="221.500" width="${14 * s}" height="7" rx="3" fill="#e7f1fb" stroke="#8fb0cf" stroke-width=".8" filter="url(#prSh)"/><rect x="${f1(mx + 9 * s)}" y="220" width="6" height="10" rx="2" fill="#3f8fd0"/>` + label(mx + 12, 225 + 25 * s, 'ETT') : `<rect x="${f1(mx - 3)}" y="219.500" width="${14 * s}" height="11" rx="4" fill="#5fb35a" filter="url(#prSh)"/>` + label(mx + 12, 225 + 25 * s, 'SGA'));
    } else if (p.assisted || p.fio2 >= 0.6) {
      const x = (m.nose[0] + mx) / 2 + 1, ry = 13.5 * s, rx = 13 * s, bag = p.assisted;
      add(`<path d="M${f1(x - 6)} ${225 - ry} C${f1(x - 18)} ${225 - m.headw - 2} ${f1(m.eyeL[0] - 4)} ${225 - m.headw - 1} ${f1(m.eyeL[0] - 10)} ${225 - m.headw + 1} M${f1(x - 6)} ${225 + ry} C${f1(x - 18)} ${225 + m.headw + 2} ${f1(m.eyeL[0] - 4)} ${225 + m.headw + 1} ${f1(m.eyeL[0] - 10)} ${225 + m.headw - 1}" stroke="#9fd3a8" stroke-width="1.600" fill="none"/>`);
      add(`<path d="M${f1(x - rx)} 225 C${f1(x - rx * 0.8)} ${225 - ry * 0.7} ${f1(x)} ${225 - ry * 1.1} ${f1(x + rx * 0.7)} ${225 - ry * 0.86} C${f1(x + rx * 1.05)} ${225 - ry * 0.4} ${f1(x + rx * 1.05)} ${225 + ry * 0.4} ${f1(x + rx * 0.7)} ${225 + ry * 0.86} C${f1(x)} ${225 + ry * 1.1} ${f1(x - rx * 0.8)} ${225 + ry * 0.7} ${f1(x - rx)} 225Z" fill="#d6efe6" fill-opacity=".42" stroke="#7fb8a6" stroke-width="1.100" filter="url(#prSh)"/><path d="M${f1(x - rx * 0.55)} ${225 - ry * 0.45} C${f1(x - 2)} ${225 - ry * 0.85} ${f1(x + rx * 0.35)} ${225 - ry * 0.8} ${f1(x + rx * 0.55)} ${225 - ry * 0.6}" stroke="#fff" stroke-width="1.800" fill="none" opacity=".85" stroke-linecap="round"/><ellipse cx="${f1(x + 2)}" cy="225" rx="${4.4 * s}" ry="${5 * s}" fill="#eaf7f2" fill-opacity=".7" stroke="#8dbfb0" stroke-width=".8"/>`);
      if (bag) add(`<g filter="url(#prSh)"><rect x="${f1(x + 4 * s)}" y="221" width="${12 * s}" height="8" rx="2" fill="#dfe6ea"/><ellipse cx="${f1(x + 34 * s)}" cy="225" rx="${21 * s}" ry="${12 * s}" fill="#7fb7c9" opacity=".94"/><ellipse cx="${f1(x + 30 * s)}" cy="220.500" rx="${13 * s}" ry="${3.4 * s}" fill="#fff" opacity=".35"/></g>` + label(x + 34 * s, 225 + 24 * s, 'BVM'));
      else add(`<g filter="url(#prSh)"><path d="M${f1(x + 5)} ${225 + ry * 0.4} C${f1(x + 18)} ${225 + ry} ${f1(x + 20)} ${225 + ry + 20} ${f1(x + 8)} ${225 + ry + 26} C${f1(x - 6)} ${225 + ry + 24} ${f1(x - 6)} ${225 + ry + 6} ${f1(x + 5)} ${225 + ry * 0.4}Z" fill="#e4f3ee" fill-opacity=".72" stroke="#8dbfb0" stroke-width=".9"/><path d="M${f1(x + 9)} ${225 + ry + 3} q3 10 -2 18" stroke="#fff" stroke-width="1.600" fill="none" opacity=".9"/></g>`);
      add(tube(`M${f1(x + 3)} 219 C ${f1(x + 26)} 200, ${f1(x + 22)} 140, ${f1(x - 26)} 118 S 120 120, 84 104`, '#cfe9d6', 2.8));
    } else if (eng.flags.hfno || p.fio2 > 0.21) {
      const hf = !!eng.flags.hfno, wd = hf ? 3.6 : 1.8, col = hf ? '#a9d3ea' : '#cfe9d6';
      add(`<path d="M${f1(m.nose[0] + 2)} ${225 - 3 * s} v${6 * s}" stroke="#fff" stroke-width="${wd + 1.2}" stroke-linecap="round"/>` + tube(`M${f1(m.nose[0] + 3)} ${225 - 5 * s} C ${f1(m.nose[0] + 2)} ${225 - 14 * s}, ${f1(m.eyeL[0] + 4)} ${225 - m.headw}, ${f1(m.eyeL[0] - 6)} ${225 - m.headw - 1}`, col, wd) + tube(`M${f1(m.nose[0] + 3)} ${225 + 5 * s} C ${f1(m.nose[0] + 2)} ${225 + 14 * s}, ${f1(m.eyeL[0] + 4)} ${225 + m.headw}, ${f1(m.eyeL[0] - 6)} ${225 + m.headw + 1}`, col, wd) + tube(`M${f1(m.eyeL[0] - 6)} ${225 - m.headw - 1} C ${f1(m.eyeL[0] - 10)} 150, 170 118, 88 106`, col, wd));
    }
    if (eng.did('fona')) add(`<g filter="url(#prSh)"><rect x="${f1(nx - 6)}" y="${225 - 11 * s}" width="8" height="${22 * s}" rx="3" fill="#f5f5f2"/><circle cx="${f1(nx - 2)}" cy="225" r="4" fill="#7fb7e0" stroke="#39688f"/></g>` + label(nx, 225 + 26 * s, 'front-of-neck airway', '#8c1f1f'));
    // ---- cannulas (ISO colours), each with a line to the drip stand
    const spots = { 'left forearm': ['L', 0.72, 'fa'], 'right forearm': ['R', 0.72, 'fa'], 'left antecubital fossa': ['L', 0.16, 'fa'], 'right antecubital fossa': ['R', 0.16, 'fa'], hand: ['L', 0.6, 'hd'] };
    (eng.lines || []).forEach((l) => {
      const C = S.CANNULA[l.g];
      if (l.g === 'IO') { const q = kid ? lerp(m.kneeR, m.ankR, 0.14) : [m.shL[0] + 7, m.shL[1] - 5]; const up = !kid; add(`<path d="M${f1(q[0] + 4)} ${f1(q[1])} C ${f1(q[0] + 50)} ${up ? 84 : 356}, 600 ${up ? 58 : 380}, 700 ${up ? 70 : 334}" stroke="#eef2f5" stroke-width="2.200" fill="none"/><circle cx="${f1(q[0])}" cy="${f1(q[1])}" r="6" fill="${C.hex}" stroke="#5a1a12" stroke-width=".8" filter="url(#prSh)"/><circle cx="${f1(q[0] - 1.5)}" cy="${f1(q[1] - 1.8)}" r="1.600" fill="#fff" opacity=".7"/>` + label(q[0], q[1] + (kid ? 19 : -10), 'IO', '#7a1f16')); return; }
      const [k, t, seg] = spots[l.site] || spots.hand, a = seg === 'hd' ? m['wr' + k] : m['elb' + k], b = seg === 'hd' ? m['hand' + k] : m['wr' + k], q = lerp(a, b, t), r = ang(a, b), up = k === 'L';
      add(`<path d="M${f1(q[0] + 9)} ${f1(q[1])} C ${f1(q[0] + 46)} ${up ? 122 : 340}, 590 ${up ? 78 : 384}, 700 ${up ? 72 : 332}" stroke="#141c28" stroke-width="2.400" opacity=".15" fill="none" transform="translate(0 2)"/><path d="M${f1(q[0] + 9)} ${f1(q[1])} C ${f1(q[0] + 46)} ${up ? 122 : 340}, 590 ${up ? 78 : 384}, 700 ${up ? 72 : 332}" stroke="#eef3f7" stroke-width="2.200" fill="none"/>`);
      add(at(q, r, `<rect x="-10" y="-6.500" width="22" height="13" rx="2.500" fill="#fff" fill-opacity=".45" stroke="#fff" stroke-opacity=".6" stroke-width=".6"/><path d="M-3 -3.500 h5 l2 1.200 h7 v4.600 h-7 l-2 1.200 h-5 z" fill="${C.hex}" stroke="#0004" stroke-width=".5" filter="url(#prSh)"/><rect x="-8" y="-.8" width="5" height="1.600" fill="#dfe6ec"/><path d="M-2 -1.800 h11" stroke="#fff" stroke-width=".8" opacity=".6"/>`));
    });
    if (eng.flags.ivDown) add(label(m.wrL[0] - 14, m.wrL[1] - 14, 'tissued', '#a32222'));
    if (p.artLine) { const q = lerp(m.elbR, m.wrR, 0.95); add(`<path d="M${f1(q[0] + 8)} ${f1(q[1])} C ${f1(q[0] + 50)} 350, 590 390, 700 338" stroke="#e58a8a" stroke-width="2" fill="none"/>` + at(q, ang(m.elbR, m.wrR), '<rect x="-10" y="-6.500" width="22" height="13" rx="2.500" fill="#fff" fill-opacity=".45"/><rect x="-4" y="-2.500" width="13" height="5" rx="2" fill="#d5242b" filter="url(#prSh)"/>') + label(q[0], q[1] + 20, 'art line', '#8c1f1f')); }
    // ---- chest: drain, decompression, CPR, pads
    const dk = SIDE(scn), dx = nip(dk)[0] + 16, dy = latY(dk);
    if (eng.did('chest_drain')) add(tube(dk === 'R' ? `M${dx} ${f1(dy)} C ${dx + 4} 320, ${dx + 40} 340, 372 372` : `M${dx} ${f1(dy)} C ${dx - 10} 96, 560 70, 610 220 S 430 372, 366 372`, '#b9393b', 4.6, 0.4) + `<rect x="${f1(dx - 8)}" y="${f1(dy - 6)}" width="17" height="12" rx="2.500" fill="#f7f7f3" filter="url(#prSh)"/>` + label(dx, dk === 'R' ? dy + 20 : dy - 12, 'chest drain'));
    if (eng.did('thoracostomy') || eng.did('needle_decompression')) add(at([dx + 8, dy], 0, '<ellipse rx="5" ry="3.200" fill="#4a0709" stroke="#a83a34" stroke-width="1.200"/>'));
    if (eng.did('pacing') || eng.did('sync_dc') || eng.did('defib')) add(`<g filter="url(#prSh)"><rect x="${f1(nx + 14)}" y="${f1(225 + eY * 0.45)}" width="26" height="22" rx="5" fill="#f4f5f3"/><rect x="${f1(nx + 18)}" y="${f1(225 + eY * 0.45 + 4)}" width="18" height="14" rx="3" fill="#d7dde1"/><rect x="${f1(nip('L')[0] + 12)}" y="${f1(latY('L') - 4)}" width="26" height="20" rx="5" fill="#f4f5f3"/><rect x="${f1(nip('L')[0] + 16)}" y="${f1(latY('L'))}" width="18" height="12" rx="3" fill="#d7dde1"/></g>`);
    if (eng.flags.cpr) { const x = nip('L')[0] + 4; add(`<g><g class="pr-cpr" style="transform-origin:${f1(x)}px 225px"><path d="M${f1(x - 6)} 352 C${f1(x - 9)} 305 ${f1(x - 10)} 268 ${f1(x - 9)} 240 L${f1(x + 9)} 240 C${f1(x + 10)} 268 ${f1(x + 11)} 305 ${f1(x + 10)} 352Z" fill="#2f5f9e" filter="url(#prSh)"/><path d="M${f1(x - 10)} 246 C${f1(x - 13)} 228 ${f1(x - 11)} 212 ${f1(x - 6)} 207 C${f1(x)} 204 ${f1(x + 7)} 205 ${f1(x + 10)} 210 C${f1(x + 13)} 222 ${f1(x + 12)} 236 ${f1(x + 9)} 246Z" fill="#7fa6d6" stroke="#4c74a6" stroke-width=".9" filter="url(#prSh)"/><path d="M${f1(x - 5)} 209 v13 M${f1(x)} 207 v14 M${f1(x + 5)} 208 v13" stroke="#4c74a6" stroke-width=".9"/></g></g>` + label(x + 34, 262, 'CPR', '#a00f0f')); }
    return o.join('');
  }
  // Once the page has settled, quietly save the pictures (about 1.5 MB in all) so every case looks right offline too
  if ('serviceWorker' in navigator && !(navigator.connection && navigator.connection.saveData)) window.addEventListener('load', () => setTimeout(async () => {
    if (!navigator.serviceWorker.controller) return;
    const all = Object.keys(D.lm).flatMap((k) => [k, k + '_m']).concat(Object.keys(D.heads));
    for (const n of all) { if (!navigator.onLine) return; try { await fetch(url(n)); } catch (e) { return; } }
  }, 6000));
  S.RealPatient = { prepare, baseSVG, tint, skinSigns, overlay };
})();

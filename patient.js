/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Top-down patient view with relevant equipment, drawn in SVG and updated live.
   Style: clean medical illustration — soft light from the head-end/top-left, thin same-hue outlines, gentle contact shadows.
   Clinical signs are drawn the way they look at the bedside: livedo (mottling) as a lacy violaceous net, cyanosis in the
   lips and nail beds as well as the skin, pallor as a grey-yellow wash, purpura as non-blanching spots of varying size.
   Skin tone varies between scenarios (scenario look.skin overrides). */
(function () {
  const S = (window.Sim = window.Sim || {});
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * clamp(t, 0, 1)).toString(16).padStart(2, '0')).join(''); };
  const hash = (s) => { let h = 7; for (let i = 0; i < (s || '').length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  const f1 = (v) => (+v).toFixed(1);

  // Base skin tones (light → dark). A scenario's look.skin wins; otherwise chosen from the scenario id so it is stable.
  const TONES = ['#f2cdb0', '#e5b490', '#c99068', '#9c6846', '#6f4630'];
  function toneIndex(eng) {
    const L = eng.p.look || {}, id = (eng.scn && eng.scn.id) || '';
    if (L.skin) { const v = hex(L.skin).reduce((a, b) => a + b, 0) / 3; return v > 205 ? 0 : v > 180 ? 1 : v > 150 ? 2 : v > 115 ? 3 : 4; }
    return [0, 1, 1, 2, 2, 3, 4, 0, 1, 3][hash(id) % 10];
  }
  function baseSkin(eng) { const L = eng.p.look || {}; return L.skin || TONES[toneIndex(eng)]; }
  function skinColour(eng) {
    const p = eng.p, L = p.look || {};
    let c = baseSkin(eng);
    const dark = toneIndex(eng) >= 3;
    // pallor: shock / anaemia — a grey-yellow wash (ashen on darker skin)
    const pallor = clamp((68 - p.map) / 35, 0, 1) * 0.6 + clamp((90 - p.hb) / 60, 0, 1) * 0.4;
    c = mix(c, dark ? mix(c, '#9a9088', 0.8) : '#eee3d6', pallor * (dark ? 0.55 : 0.6));
    const flush = typeof L.flush === 'function' ? L.flush(eng) : L.flush || 0;
    c = mix(c, dark ? '#8a3f36' : '#e8726a', flush * (dark ? 0.35 : 0.5));
    const cyan = clamp((92 - p.spo2) / 25, 0, 1);
    c = mix(c, dark ? mix(c, '#4c5677', 0.6) : '#8f9bc4', cyan * (dark ? 0.45 : 0.6));
    return c;
  }
  // lips and nail beds: where cyanosis shows first, on every skin tone
  function mucosa(eng, sk) {
    const p = eng.p, cyan = clamp((94 - p.spo2) / 22, 0, 1), pale = clamp((65 - p.map) / 30, 0, 1) * 0.5 + clamp((90 - p.hb) / 60, 0, 1) * 0.5;
    let m = mix(sk, '#b24a55', toneIndex(eng) >= 3 ? 0.35 : 0.55);
    m = mix(m, '#d9b8b4', pale * 0.6);
    return mix(m, '#5d64a8', cyan * 0.85);
  }

  // Who the patient is: sex (from the scenario, or guessed from the handover) and age group.
  function who(eng, scn) {
    const p = eng.p, st = (scn.stem || '').toLowerCase();
    let sex = scn.patient && scn.patient.sex;
    if (!sex) { const m = /\b(girl|daughter|woman|she|her|boy|son|man|he|his)\b/.exec(st); sex = m && /^(girl|daughter|woman|she|her)$/.test(m[1]) ? 'F' : 'M'; }
    const a = p.age == null ? 50 : p.age;
    const grp = a < 1.5 ? 'infant' : a < 8 ? 'young' : a < 16 ? 'older' : a >= 65 ? 'elderly' : 'adult';
    return { female: sex === 'F', grp, kid: grp === 'infant' || grp === 'young' || grp === 'older' };
  }
  // Smooth closed path through points (Catmull-Rom → cubic Bézier)
  function smooth(pts) {
    const n = pts.length, P = (i) => pts[(i + n) % n];
    let d = `M${P(0)[0].toFixed(1)} ${P(0)[1].toFixed(1)}`;
    for (let i = 0; i < n; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + 'Z';
  }
  // a limb outline from an axis of [x, y, halfWidth] points (rounded at both ends)
  function limbPath(ax, capEnd) {
    const top = ax.map(([x, y, w]) => [x, y - w]), bot = ax.slice().reverse().map(([x, y, w]) => [x, y + w]);
    const e = ax[ax.length - 1];
    return smooth(top.concat(capEnd ? [[e[0] + e[2] * 0.6, e[1]]] : []).concat(bot));
  }

  // livedo reticularis / mottling: lacy violaceous network, clipped to a limb
  function livedo(add, clipId, x, y, w, h, sev, dark) {
    add(`<g clip-path="url(#${clipId})"><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" filter="url(#${dark ? 'pvLivedoD' : 'pvLivedo'})" opacity="${(0.45 + sev * 0.5).toFixed(2)}"/></g>`);
  }

  // Both legs, seen from above with the feet towards the end of the bed. Top of the picture = patient's right.
  // Scenario options: look.legs = { right|left: { swollen, wound, tourniquetIf: '<action id>', bite, bruise, kneeDressing, shortRot }, oedema, purpura }
  function drawLegs(eng, W, add, c) {
    const p = eng.p, L = p.look || {}, LG = L.legs || {}, G = W.grp;
    const base = {
      infant: { sep: 22, kneeX: 496, kneeOut: 24, ankleX: 552, ankleOut: 12, w: [24, 22, 16, 16, 10], foot: 17, fw: 12, splay: 40 },
      young: { sep: 24, kneeX: 520, kneeOut: 4, ankleX: 598, ankleOut: 6, w: [25, 21, 15, 16, 9], foot: 21, fw: 13, splay: 28 },
      older: { sep: 27, kneeX: 540, kneeOut: 3, ankleX: 624, ankleOut: 5, w: [27, 23, 15, 17, 9], foot: 24, fw: 14, splay: 26 },
      adult: { sep: 29, kneeX: 545, kneeOut: 2, ankleX: 626, ankleOut: 5, w: [31, 27, 18, 20, 11], foot: 25, fw: 16, splay: 24 },
      elderly: { sep: 28, kneeX: 543, kneeOut: 2, ankleX: 624, ankleOut: 5, w: [27, 22, 17, 16, 10], foot: 25, fw: 15, splay: 30 },
    }[G];
    const cool = clamp((62 - p.map) / 25, 0, 1);
    const footCol = mix(c.sk, c.dark ? mix(c.sk, '#4d5470', 0.5) : '#9aa6c8', cool * 0.45);
    const mottle = c.mottled ? clamp((p.lactate - 2) / 6, 0.35, 1) : 0;
    [[-1, 'right'], [1, 'left']].forEach(([sd, name]) => {
      const o = Object.assign({}, LG[name] || {});
      const b = Object.assign({}, base); let [wH, wT, wK, wC, wA] = b.w;
      if (W.female && !W.kid) { wH += 1; wT += 1; wC -= 1; }
      if (LG.oedema) { wC += 3; wA += 6; }
      if (o.swollen) { wC += 6; wA += 6; wK += 2; }
      const lbS = eng.scn && eng.scn.longBone && (eng.scn.longBone.side || 'left') === name ? eng.flags.splinted : null;
      if (o.shortRot && lbS !== 'traction') { b.kneeX -= 10; b.ankleX -= 20; b.splay = 78; }
      const hipX = 424, hipY = 225 + sd * b.sep, kneeY = hipY + sd * b.kneeOut, ankY = 225 + sd * (b.sep + b.ankleOut);
      const lerp = (x0, y0, x1, y1, x) => y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      const thX = (hipX + b.kneeX) / 2, caX = b.kneeX + (b.ankleX - b.kneeX) * 0.32;
      // thigh tapers to the knee, calf bulges just below it, slim above the ankle
      const ax = [[hipX, hipY, wH], [thX, lerp(hipX, hipY, b.kneeX, kneeY, thX), wT], [b.kneeX - 8, lerp(hipX, hipY, b.kneeX, kneeY, b.kneeX - 8), wK + 1], [b.kneeX + 6, kneeY, wK],
        [caX, lerp(b.kneeX, kneeY, b.ankleX, ankY, caX), wC], [b.kneeX + (b.ankleX - b.kneeX) * 0.72, lerp(b.kneeX, kneeY, b.ankleX, ankY, b.kneeX + (b.ankleX - b.kneeX) * 0.72), wA * 1.18], [b.ankleX, ankY, wA]];
      const d = limbPath(ax, true), id = 'pvLeg' + name;
      add(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
      add(`<path d="${d}" fill="url(#pvLimb)" stroke="${c.skD}" stroke-width=".7" filter="url(#pvShS)"/>`);
      add(`<g clip-path="url(#${id})">`);
      // soft anatomy: quadriceps/patella highlight, tibial shin line, shadowed underside
      add(`<ellipse cx="${f1(thX - 6)}" cy="${f1(hipY - sd * wT * 0.18)}" rx="${f1((b.kneeX - hipX) * 0.38)}" ry="${f1(wT * 0.45)}" fill="${c.skL}" opacity="${c.dark ? 0.15 : 0.3}"/>`);
      add(`<ellipse cx="${b.kneeX}" cy="${f1(kneeY)}" rx="${G === 'infant' ? 6 : 9}" ry="${f1(wK * 0.62)}" fill="${c.skL}" opacity="${c.dark ? 0.18 : 0.35}"/><path d="M${b.kneeX - 9} ${f1(kneeY - wK * 0.55)} q9 ${f1(-wK * 0.2)} 18 0" stroke="${c.skD}" stroke-width=".7" fill="none" opacity=".35"/>`);
      add(`<path d="M${b.kneeX + 14} ${f1(kneeY - sd * 1)} L${b.ankleX - 8} ${f1(ankY - sd * 1)}" stroke="${c.skL}" stroke-width="2.2" opacity=".35" stroke-linecap="round"/>`);
      add(`<path d="${d}" fill="none" stroke="${c.skDD}" stroke-width="${f1(wT * 0.5)}" opacity=".10" transform="translate(0 ${sd * 3})"/>`);
      if (o.swollen) add(`<rect x="${b.kneeX - 10}" y="${ankY - 40}" width="${b.ankleX - b.kneeX + 20}" height="80" fill="${mix(c.sk, '#d86a5a', 0.3)}" opacity=".45"/><path d="M${caX - 10} ${f1(ankY - sd * (wC - 3))} q20 ${-sd * 2} 40 0" stroke="#ffffff" stroke-width="2" opacity=".35" fill="none"/>`);
      if (cool) add(`<rect x="${f1(caX)}" y="${ankY - 30}" width="${f1(b.ankleX - caX + 14)}" height="60" fill="${c.dark ? '#4d5470' : '#9aa6c8'}" opacity="${(cool * 0.32).toFixed(2)}"/>`);
      if (LG.purpura) for (let i = 0; i < 22; i++) { const x = hipX + 40 + ((i * 47 + (sd > 0 ? 19 : 0)) % (b.ankleX - hipX - 40)), y = lerp(hipX, hipY, b.ankleX, ankY, x) + (((i * 29) % 25) - 12) * 0.9, r = 1.2 + (i % 4) * 0.8; add(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r + 0.8)}" fill="#7a2742" opacity=".35"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#5e1430" opacity=".85"/>`); }
      if (LG.oedema) add(`<path d="M${b.ankleX - 30} ${ankY - sd * 3} q6 ${sd * 3} 12 0" stroke="${c.skDD}" stroke-width="1.2" fill="none" opacity=".5"/><path d="M${f1(caX + 10)} ${ankY - wA + 4} H${b.ankleX - 6}" stroke="#ffffff" stroke-width="2" opacity=".35"/>`);
      if (o.bruise) add(`<ellipse cx="${thX + 18}" cy="${hipY + sd * 4}" rx="22" ry="12" fill="#5b3d78" opacity=".38" filter="url(#pvSoft)"/><ellipse cx="${thX + 26}" cy="${hipY + sd * 6}" rx="12" ry="7" fill="#9c8a3a" opacity=".3" filter="url(#pvSoft)"/>`);
      if (o.kneeDressing) add(`<rect x="${b.kneeX - 24}" y="${kneeY - 6}" width="48" height="12" rx="3" fill="#fbfbfb" stroke="#c4ccd4"/><path d="M${b.kneeX - 18} ${kneeY} h36" stroke="#a7b0ba" stroke-width="1" stroke-dasharray="2 3"/>`);
      if (o.bite) add(`<ellipse cx="${b.ankleX - 8}" cy="${ankY}" rx="16" ry="${wA + 2}" fill="#7a3d6e" opacity=".3" filter="url(#pvSoft)"/><circle cx="${b.ankleX - 10}" cy="${ankY - 3}" r="1.8" fill="#4a0d14"/><circle cx="${b.ankleX - 4}" cy="${ankY + 3}" r="1.8" fill="#4a0d14"/>`);
      add(`</g>`);
      if (mottle) livedo(add, id, b.kneeX - 30 - mottle * 70, kneeY - 45, 60 + mottle * 150, 90, mottle, c.dark);
      if (o.wound) {
        const wx = thX + 18, wy = lerp(hipX, hipY, b.kneeX, kneeY, wx);
        const controlled = o.tourniquetIf && eng.did(o.tourniquetIf);
        add(`<path d="M${wx - 13} ${wy - 4} l6 3 5 -4 6 5 5 -3 5 4 -5 4 -6 -3 -5 4 -6 -4 -5 2z" fill="#5a0b0b" stroke="#a51d1d" stroke-width="1.5"/>`);
        if (!controlled) add(`<path d="M${wx} ${wy + sd * 6} q4 ${sd * 14} -2 ${sd * 26}" stroke="#a51d1d" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="${wx - 4}" cy="${wy + sd * 38}" rx="26" ry="9" fill="#8e1414" opacity=".75"/>`);
        if (controlled) add(`<rect x="${hipX + 18}" y="${hipY - wH - 4}" width="12" height="${2 * wH + 8}" rx="3" fill="#1d1f24"/><rect x="${hipX + 15}" y="${hipY + sd * (wH + 6) - 4}" width="18" height="8" rx="2" fill="#e04b2a"/>`);
      }
      // foot from above: heel at the ankle, toes towards the foot of the bed, big toe medial
      const fl = b.foot, fw = b.fw + (LG.oedema || o.swollen ? 3 : 0), nail = c.nail;
      const toes = [0, 1, 2, 3, 4].map((i) => {
        const y = (-sd) * fw * 0.62 + sd * (i === 0 ? 0 : fw * 0.24 + (i - 1) * fw * 0.29), r = i === 0 ? fw * 0.27 : fw * (0.17 - i * 0.012), x = fl - 1 - (i === 0 ? 0 : i * 2.2);
        return `<ellipse cx="${f1(x + r * 0.7)}" cy="${f1(y)}" rx="${f1(r * 1.3)}" ry="${f1(r)}" fill="${footCol}" stroke="${c.skD}" stroke-width=".5"/><ellipse cx="${f1(x + r * 1.25)}" cy="${f1(y)}" rx="${f1(r * 0.5)}" ry="${f1(r * 0.62)}" fill="${nail}" opacity=".85"/>`;
      }).join('');
      add(`<g transform="translate(${b.ankleX - 4} ${ankY}) rotate(${sd * b.splay})" filter="url(#pvShS)"><path d="M-2 ${-wA} C${f1(fl * 0.3)} ${-wA - 2} ${f1(fl * 0.55)} ${f1(-fw)} ${f1(fl - 2)} ${f1(-fw * 0.92)} C${fl + 2} ${f1(-fw * 0.6)} ${fl + 2} ${f1(fw * 0.6)} ${f1(fl - 2)} ${f1(fw * 0.92)} C${f1(fl * 0.55)} ${fw} ${f1(fl * 0.3)} ${wA + 2} -2 ${wA} Z" fill="${footCol}" stroke="${c.skD}" stroke-width=".7"/><path d="M${f1(fl * 0.15)} ${f1(-sd * wA * 0.1)} C${f1(fl * 0.45)} ${f1(-sd * fw * 0.25)} ${f1(fl * 0.68)} ${f1(-sd * fw * 0.45)} ${fl - 5} ${f1(-sd * fw * 0.55)}" stroke="${c.skL}" stroke-width="2" fill="none" opacity=".4"/>${toes}</g>`);
      if (lbS) { // splint over the fractured limb
        const y0 = hipY, y1 = ankY, wMax = wT + 4;
        if (lbS === 'traction') {
          [-1, 1].forEach((s) => add(`<path d="M${hipX + 6} ${(y0 + s * wMax).toFixed(1)} L${b.ankleX + 46} ${(y1 + s * (wA + 6)).toFixed(1)}" stroke="#8a939d" stroke-width="3.2" stroke-linecap="round"/>`));
          add(`<path d="M${b.ankleX + 46} ${y1 - wA - 6} V${y1 + wA + 6}" stroke="#5f6770" stroke-width="4" stroke-linecap="round"/><path d="M${b.ankleX + 6} ${y1} H${b.ankleX + 46}" stroke="#f2b01e" stroke-width="2"/>`);
          [0.12, 0.38, 0.62, 0.86].forEach((t) => { const x = hipX + 6 + (b.ankleX - hipX - 6) * t, y = y0 + (y1 - y0) * t; add(`<rect x="${(x - 5).toFixed(1)}" y="${(y - wMax).toFixed(1)}" width="10" height="${(2 * wMax).toFixed(1)}" rx="2" fill="#2f5d9a" opacity=".85"/>`); });
          add(`<text x="${(hipX + b.ankleX) / 2}" y="${(y0 + y1) / 2 + sd * (wMax + 14)}" font-size="9" fill="#2f5d9a" text-anchor="middle">traction splint</text>`);
        } else {
          add(`<path d="M${hipX + 30} ${y0 - wMax - 2} L${b.ankleX + 6} ${y1 - wA - 8} L${b.ankleX + 6} ${y1 + wA + 8} L${hipX + 30} ${y0 + wMax + 2} Z" fill="#f28a1e" opacity=".32" stroke="#c96a10" stroke-width="1.4"/>`);
          add(`<text x="${(hipX + b.ankleX) / 2}" y="${(y0 + y1) / 2 + sd * (wMax + 14)}" font-size="9" fill="#9a5310" text-anchor="middle">splinted</text>`);
        }
      }
    });
    if (c.mottled) add(`<text x="${base.kneeX + 6}" y="${225 + 4}" font-size="9" fill="#5b3f6c" text-anchor="middle" font-style="italic">mottled</text>`);
    if (LG.purpura) add(`<text x="${base.kneeX}" y="${225 + base.sep + base.kneeOut + base.w[2] + 16}" font-size="9" fill="#6d1f3d" text-anchor="middle" font-style="italic">non-blanching rash</text>`);
  }

  // one arm lying beside the body, palm down (drawn for the patient's right; the left is its mirror image)
  function armSVG(c, mottle, dark, idSuffix) {
    const ax = [[262, 150, 19], [284, 140, 19], [306, 135, 15.5], [328, 131, 12.5], [342, 129, 11.5], [362, 128, 12.5], [388, 128, 10.2], [408, 129, 7.6]];
    const d = limbPath(ax, false), id = 'pvArm' + idSuffix;
    let s = `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
    s += `<g filter="url(#pvShS)"><path d="${d}" fill="url(#pvLimb)" stroke="${c.skD}" stroke-width=".7"/>`;
    // hand (dorsum), fingers, thumb towards the body, nail beds
    const hand = `M404 121 C414 117 428 117 437 119.5 C441 121 443 125 443 130 C443 135 441 139 436 141 C428 143 416 143 406 138 Z`;
    s += `<path d="${hand}" fill="url(#pvSkin)" stroke="${c.skD}" stroke-width=".7"/>`;
    [[120.5, 19, 3.1], [126.5, 22, 3.3], [132.5, 21, 3.2], [138, 17, 2.8]].forEach(([y, len, w], i) => {
      const x0 = 437, x1 = x0 + len, yy = y + (i - 1.5) * 0.9;
      s += `<path d="M${x0} ${f1(y - w)} L${x1 - w} ${f1(yy - w * 0.9)} Q${x1 + w * 0.4} ${f1(yy)} ${x1 - w} ${f1(yy + w * 0.9)} L${x0} ${f1(y + w)} Z" fill="${c.sk}" stroke="${c.skD}" stroke-width=".55"/>`;
      s += `<path d="M${x0 + len * 0.45} ${f1(y - w * 0.8 + (yy - y) * 0.45)} v${f1(w * 1.6)} M${x0 + len * 0.75} ${f1(yy - w * 0.8)} v${f1(w * 1.5)}" stroke="${c.skD}" stroke-width=".45" opacity=".45"/>`;
      s += `<rect x="${f1(x1 - w * 2.2)}" y="${f1(yy - w * 0.62)}" width="${f1(w * 1.9)}" height="${f1(w * 1.24)}" rx="${f1(w * 0.6)}" fill="${c.nail}" opacity=".9"/>`;
    });
    s += `<path d="M414 139 C421 143 428 146 435 146.5 C439 146.8 440 143.2 437 142.2 C431 140.4 425 138 420 135 Z" fill="${c.sk}" stroke="${c.skD}" stroke-width=".55"/><rect x="432.5" y="142.6" width="4.6" height="3.2" rx="1.5" fill="${c.nail}" transform="rotate(8 435 144)"/>`;
    s += `<path d="M412 125 C420 123 428 123 434 124 M412 133 C420 134 428 134 434 133" stroke="${c.skL}" stroke-width="1.2" fill="none" opacity=".5"/></g>`;
    // elbow crease and the vein over the antecubital fossa / forearm (where cannulas go)
    s += `<path d="M338 122 q4 7 0 14" stroke="${c.skD}" stroke-width=".8" fill="none" opacity=".45"/><path d="M312 129 C336 126 360 125 404 126" stroke="${dark ? mix(c.sk, '#2a3550', 0.35) : '#8ea0c4'}" stroke-width="1.6" fill="none" opacity=".35"/>`;
    s += `<path d="${d}" fill="none" stroke="${c.skDD}" stroke-width="9" opacity=".08" transform="translate(0 3)" clip-path="url(#${id})"/>`;
    if (mottle) s += `<g clip-path="url(#${id})"><rect x="330" y="110" width="90" height="40" filter="url(#${dark ? 'pvLivedoD' : 'pvLivedo'})" opacity="${(0.4 + mottle * 0.45).toFixed(2)}"/></g>`;
    return s;
  }

  function build(eng, scn, real) {
    const p = eng.p, L = p.look || {}, set = scn.setting || 'ed';
    const sk = skinColour(eng), ti = toneIndex(eng), dark = ti >= 3;
    const W = who(eng, scn), F = W.female, G = W.grp;
    const sedated = p.ventilated || p.gcs < 9 || eng.flags.paralysed;
    const mottled = p.lactate > 4 || p.map < 55;
    const mottleSev = mottled ? clamp((p.lactate - 2) / 6, 0.35, 1) : 0;
    const parts = [];
    const add = (s) => parts.push(s);
    const seed = hash(scn.id || '');
    const vent = p.ventilated || p.sga;
    // ---------- palette ----------
    const skD = mix(sk, '#3a2016', 0.26), skDD = mix(sk, '#2a160e', 0.45), skL = mix(sk, '#fff6ee', dark ? 0.16 : 0.28);
    const lip = mucosa(eng, sk), nail = mix(mix(sk, '#f4d8d0', 0.55), '#7d86c2', clamp((92 - p.spo2) / 22, 0, 1) * 0.8);
    const hair = L.hair || (p.age >= 72 ? (F ? '#dcd8d3' : '#c4beb6') : p.age >= 55 ? (ti >= 3 ? '#6e6862' : '#8a8178') : ti >= 3 ? '#1d1714' : G === 'infant' ? '#9c7a52' : ['#3b2a1e', '#5a3c24', '#1f1915', '#7a5230', '#b88a4f'][seed % 5]);
    const iris = ti >= 2 ? '#4a2f1d' : ['#4a6b8a', '#5b4128', '#6a7a4a', '#3d2a1b'][(seed >> 3) % 4];
    const floor = set === 'theatre' ? '#e2e9ea' : set === 'icu' ? '#e8e6ee' : '#ebe8e2';
    const sheet = set === 'theatre' ? '#e6efef' : '#fbfcfd';
    // ---------- body proportions ----------
    const ps = p.paed ? clamp(0.5 + (p.weight || 20) / 110, 0.56, 1) : 1;
    const bodyT = `translate(${160 * (1 - ps)} ${225 * (1 - ps)}) scale(${ps})`;
    const torsoPts = F && !W.kid
      ? [[248, 206], [252, 186], [262, 168], [278, 155], [302, 154], [340, 158], [382, 164], [406, 170], [432, 164], [466, 161], [492, 178], [500, 206]]
      : W.kid ? [[248, 206], [254, 188], [262, 164], [280, 150], [304, 150], [344, 155], [386, 159], [414, 163], [446, 162], [476, 166], [494, 186], [498, 210]]
        : [[248, 206], [256, 184], [264, 158], [284, 145], [312, 148], [352, 152], [392, 158], [414, 163], [440, 160], [470, 164], [492, 184], [496, 210]];
    const torsoD = smooth(torsoPts.concat(torsoPts.slice().reverse().map(([x, y]) => [x, 450 - y])));
    add(`<defs>
      <filter id="pvSh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#1b2430" flood-opacity=".2"/></filter>
      <filter id="pvShS" x="-10%" y="-15%" width="120%" height="140%"><feDropShadow dx="0.5" dy="1.6" stdDeviation="1.6" flood-color="#1b2430" flood-opacity=".22"/></filter>
      <filter id="pvSoft"><feGaussianBlur stdDeviation="2.2"/></filter>
      <filter id="pvBlur6" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
      <filter id="pvLivedo" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="3" seed="${seed % 97}"/><feColorMatrix type="matrix" values="0 0 0 0 .5  0 0 0 0 .24  0 0 0 0 .52  1 0 0 0 0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 .1 .7 .1 0 0 0 0 0"/></feComponentTransfer><feGaussianBlur stdDeviation=".6"/></filter>
      <filter id="pvLivedoD" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="3" seed="${seed % 97}"/><feColorMatrix type="matrix" values="0 0 0 0 .2  0 0 0 0 .13  0 0 0 0 .2  1 0 0 0 0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 .1 .7 .1 0 0 0 0 0"/></feComponentTransfer><feGaussianBlur stdDeviation=".6"/></filter>
      <radialGradient id="pvSkin" cx="38%" cy="34%" r="75%"><stop offset="0" stop-color="${skL}"/><stop offset=".55" stop-color="${sk}"/><stop offset="1" stop-color="${skD}"/></radialGradient>
      <radialGradient id="pvTorso" cx="40%" cy="36%" r="70%"><stop offset="0" stop-color="${skL}"/><stop offset=".6" stop-color="${sk}"/><stop offset="1" stop-color="${mix(sk, skD, 0.8)}"/></radialGradient>
      <linearGradient id="pvLimb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(sk, skD, 0.6)}"/><stop offset=".3" stop-color="${skL}"/><stop offset=".62" stop-color="${sk}"/><stop offset="1" stop-color="${skD}"/></linearGradient>
      <linearGradient id="pvNeck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skD}"/><stop offset=".45" stop-color="${sk}"/><stop offset="1" stop-color="${skDD}"/></linearGradient>
      <radialGradient id="pvHair" cx="62%" cy="40%" r="80%"><stop offset="0" stop-color="${mix(hair, '#ffffff', 0.18)}"/><stop offset=".7" stop-color="${hair}"/><stop offset="1" stop-color="${mix(hair, '#000000', 0.35)}"/></radialGradient>
      <linearGradient id="pvSheet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(sheet, '#9aa6b4', 0.35)}"/><stop offset=".08" stop-color="${sheet}"/><stop offset=".92" stop-color="${mix(sheet, '#c8d0d8', 0.4)}"/><stop offset="1" stop-color="${mix(sheet, '#8f9aa6', 0.45)}"/></linearGradient>
      <linearGradient id="pvFrame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d0d7"/><stop offset=".5" stop-color="#a7b1bb"/><stop offset="1" stop-color="#7f8a96"/></linearGradient>
      <radialGradient id="pvPillow" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#ffffff"/><stop offset=".75" stop-color="#eef1f5"/><stop offset="1" stop-color="#d3d9e0"/></radialGradient>
      <linearGradient id="pvFloor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(floor, '#ffffff', 0.3)}"/><stop offset="1" stop-color="${mix(floor, '#000000', 0.05)}"/></linearGradient>
      <pattern id="pvTiles" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="#00000009" stroke-width="1"/></pattern>
      <pattern id="pvGown" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#d6e5f1"/><circle cx="4.5" cy="4.5" r="1.4" fill="#9db9d3" opacity=".7"/><circle cx="13.5" cy="13.5" r="1.4" fill="#9db9d3" opacity=".7"/></pattern>
      <pattern id="pvGownKid" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#fff3c4"/><path d="M9 3.5 l1.5 3 3.3 .3 -2.5 2.2 .8 3.2 -3.1 -1.8 -3.1 1.8 .8 -3.2 -2.5 -2.2 3.3 -.3z" fill="#f2b33d" opacity=".65"/></pattern>
      <linearGradient id="pvFold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity=".07"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
      <pattern id="pvStubble" width="2.6" height="2.6" patternUnits="userSpaceOnUse"><circle cx=".8" cy=".9" r=".42" fill="${mix(hair, '#000000', 0.3)}" opacity=".5"/><circle cx="2" cy="2.1" r=".36" fill="${mix(hair, '#000000', 0.3)}" opacity=".4"/></pattern>
      <clipPath id="pvHeadClip"><ellipse cx="200" cy="225" rx="37" ry="${G === 'infant' || G === 'young' ? 34 : 32}"/></clipPath>
      <clipPath id="pvTorsoClip"><path d="${torsoD}"/></clipPath>
    </defs>`);
    // ---------- floor, trolley, sheet ----------
    add(`<rect x="0" y="0" width="800" height="420" fill="url(#pvFloor)"/><rect x="0" y="0" width="800" height="420" fill="url(#pvTiles)"/>`);
    const bs = real ? 1 : p.paed ? clamp(ps * 1.02 + 0.04, 0.62, 1) : 1, bx0 = 140, bx1 = 140 + 532 * bs, by0 = 225 - 127 * Math.max(bs, 0.82), by1 = 225 + 127 * Math.max(bs, 0.82);
    add(`<ellipse cx="${(bx0 + bx1) / 2}" cy="${by1 + 4}" rx="${(bx1 - bx0) / 2}" ry="14" fill="#1b2430" opacity=".10" filter="url(#pvBlur6)"/>`);
    add(`<g filter="url(#pvSh)"><rect x="${bx0}" y="${by0}" width="${bx1 - bx0}" height="${by1 - by0}" rx="24" fill="url(#pvFrame)"/><rect x="${bx0 + 7}" y="${by0 + 7}" width="${bx1 - bx0 - 14}" height="${by1 - by0 - 14}" rx="19" fill="#5d7287"/></g>`);
    add(`<rect x="${bx0 + 12}" y="${by0 + 12}" width="${bx1 - bx0 - 24}" height="${by1 - by0 - 24}" rx="15" fill="url(#pvSheet)"/>`);
    // sheet creases
    [[0.28, 0.2], [0.55, -0.15], [0.78, 0.1]].forEach(([t, k]) => { const x = bx0 + (bx1 - bx0) * t; add(`<path d="M${f1(x)} ${by0 + 14} C${f1(x + 18 * k)} ${by0 + 60} ${f1(x - 14 * k)} ${by1 - 60} ${f1(x + 8 * k)} ${by1 - 14}" stroke="#8a97a6" stroke-width="5" opacity=".06" fill="none"/>`); });
    // head-end control bar and side rails (lowered)
    add(`<rect x="${bx0 - 10}" y="${by0 + 30}" width="10" height="${by1 - by0 - 60}" rx="4" fill="#7d8996"/><rect x="${bx0 - 8}" y="${225 - 18}" width="6" height="36" rx="2" fill="#2f6fb0"/>`);
    [by0 - 6, by1 + 6].forEach((y) => add(`<rect x="${bx0 + 100 * bs}" y="${y - 4}" width="${300 * bs}" height="8" rx="4" fill="#d3d9df" stroke="#8d97a1" stroke-width=".8"/><rect x="${bx0 + 112 * bs}" y="${y - 6}" width="8" height="12" rx="2" fill="#8d97a1"/><rect x="${bx0 + 388 * bs}" y="${y - 6}" width="8" height="12" rx="2" fill="#8d97a1"/>`));
    if (G === 'infant' && !real) add(`<rect x="${bx0 + 12}" y="${by0 + 12}" width="${bx1 - bx0 - 24}" height="${by1 - by0 - 24}" rx="15" fill="none" stroke="#bfe0f2" stroke-width="6" opacity=".55"/>`); // clear cot sides
    if (real) parts.push('<!--patient-->' + S.RealPatient.overlay(real, eng, scn, set)); // rendered patient: everything on the body comes from patient-real.js
    else {
    // ---------- body (scaled down for children) ----------
    add(`<g id="body" transform="${bodyT}">`);
    // contact shadow under the whole body
    add(`<path d="${torsoD}" fill="#1b2430" opacity=".14" filter="url(#pvBlur6)" transform="translate(2 5)"/><ellipse cx="530" cy="230" rx="110" ry="48" fill="#1b2430" opacity=".08" filter="url(#pvBlur6)"/>`);
    // pillow (moves with the head)
    add(`<g filter="url(#pvShS)"><path d="M156 168 C156 158 164 154 176 154 L232 156 C240 157 244 164 244 172 L244 278 C244 286 240 293 232 294 L176 296 C164 296 156 292 156 282 Z" fill="url(#pvPillow)"/><path d="M168 168 C184 178 186 272 168 282" stroke="#d9dee4" stroke-width="2" fill="none"/><ellipse cx="205" cy="225" rx="44" ry="40" fill="#b8c2cc" opacity=".25" filter="url(#pvSoft)"/></g>`);
    // arms (top arm drawn once, bottom arm is its mirror image about the body's midline)
    const C = { sk, skD, skDD, skL, nail, dark };
    add(`<g id="pvArmTop">${armSVG(C, mottleSev, dark, 'R')}</g><g transform="matrix(1 0 0 -1 0 450)">${armSVG(C, mottleSev, dark, 'L')}</g>`);
    // legs (visible: mottling, purpura, oedema, wounds, swelling, shortening/rotation)
    drawLegs(eng, W, add, { sk, skD, skDD, skL, mottled, nail, dark });
    if (L.urticaria) ['right', 'left'].forEach((nm, j) => { let w = ''; for (let i = 0; i < 12; i++) { const x = 440 + ((i * 67 + j * 31) % 170), y = 225 + (j ? 1 : -1) * (24 + ((i * 13) % 14)), r = 4 + (i % 3) * 2; w += `<ellipse cx="${x}" cy="${y}" rx="${r * 1.3}" ry="${r}" fill="${dark ? '#7a3a34' : '#e0675f'}" opacity=".35" stroke="${dark ? '#a8665c' : '#f6b8b2'}" stroke-width="1.4"/>`; } add(`<g clip-path="url(#pvLeg${nm})">${w}</g>`); });
    // torso (breathing)
    add(`<g class="chest" style="transform-origin:330px 225px">`);
    add(`<path d="${torsoD}" fill="url(#pvTorso)" stroke="${skD}" stroke-width=".8" filter="url(#pvShS)"/>`);
    add(`<g clip-path="url(#pvTorsoClip)">`);
    // anatomy: shoulders, clavicles, sternal line, pectorals, costal margins, umbilicus, flank shadow
    add(`<path d="M${f1(torsoPts[3][0] - 6)} ${torsoPts[3][1] + 4} C278 176 262 196 258 210 M${f1(torsoPts[3][0] - 6)} ${450 - torsoPts[3][1] - 4} C278 274 262 254 258 240" stroke="${skD}" stroke-width="1.6" fill="none" opacity=".32"/>`);
    add(`<path d="M262 213 C276 200 286 186 296 174 M262 237 C276 250 286 264 296 276" stroke="${skL}" stroke-width="2.2" fill="none" opacity=".55"/><path d="M262 213 C276 200 286 186 296 174 M262 237 C276 250 286 264 296 276" stroke="${skD}" stroke-width=".8" fill="none" opacity=".35" transform="translate(2 0)"/>`);
    add(`<path d="M270 225 H352" stroke="${skD}" stroke-width="1" opacity=".22"/><path d="M352 186 C372 196 382 212 384 225 C382 238 372 254 352 264" stroke="${skD}" stroke-width="1.4" fill="none" opacity=".25"/>`);
    add(`<path d="${torsoD}" fill="none" stroke="${skDD}" stroke-width="16" opacity=".09"/>`);
    if (L.urticaria) { const n = 30; for (let i = 0; i < n; i++) { const x = 258 + ((i * 53) % 178), y = 160 + ((i * 37) % 135), rx = 5 + (i % 3) * 2.5, ry = 4 + (i % 2) * 2.5; add(`<path d="M${x - rx} ${y} q${rx * 0.5} ${-ry * 1.2} ${rx} ${-ry * 0.3} q${rx * 0.9} ${-ry * 0.6} ${rx} ${ry * 0.5} q${-rx * 0.2} ${ry * 1.1} ${-rx} ${ry * 0.9} q${-rx * 0.9} ${ry * 0.2} ${-rx} ${-ry * 1.1}z" fill="${dark ? '#7a3a34' : '#e0675f'}" opacity=".38" stroke="${dark ? '#a8665c' : '#f6b8b2'}" stroke-width="1.6"/>`); } }
    const gowned = G !== 'infant' && (F && !W.kid || !(L.gown === false || set === 'theatre'));
    if (F && !W.kid && (G === 'adult' || G === 'elderly')) add(`<ellipse cx="${G === 'elderly' ? 334 : 328}" cy="${G === 'elderly' ? 186 : 190}" rx="28" ry="22" fill="${skD}" opacity=".13" filter="url(#pvSoft)"/><ellipse cx="${G === 'elderly' ? 334 : 328}" cy="${G === 'elderly' ? 264 : 260}" rx="28" ry="22" fill="${skD}" opacity=".13" filter="url(#pvSoft)"/>`);
    if (!gowned) {
      add(`<ellipse cx="318" cy="190" rx="30" ry="22" fill="${skL}" opacity=".3"/><ellipse cx="318" cy="260" rx="30" ry="22" fill="${skL}" opacity=".3"/><path d="M296 168 C320 176 336 188 340 206 M296 282 C320 274 336 262 340 244" stroke="${skD}" stroke-width="1" fill="none" opacity=".28"/>`);
      add(`<circle cx="334" cy="${G === 'infant' ? 192 : 186}" r="${G === 'infant' ? 2.2 : 3.2}" fill="${mix(skDD, '#7a3b33', 0.3)}" opacity=".55"/><circle cx="334" cy="${G === 'infant' ? 258 : 264}" r="${G === 'infant' ? 2.2 : 3.2}" fill="${mix(skDD, '#7a3b33', 0.3)}" opacity=".55"/><ellipse cx="418" cy="225" rx="2.6" ry="3.4" fill="${skDD}" opacity=".45"/>`);
      if (!F && (G === 'adult' || G === 'elderly')) for (let i = 0; i < 26; i++) { const x = 300 + ((i * 29) % 58), y = 200 + ((i * 17) % 50); add(`<path d="M${x} ${y} q1.5 -2.5 3 0" stroke="${mix(hair, '#000000', 0.15)}" stroke-width=".6" fill="none" opacity=".35"/>`); }
      if (G === 'elderly') add(`<path d="M300 176 C312 172 326 172 338 176 M296 186 C310 182 326 182 342 186 M300 274 C312 278 326 278 338 274 M296 264 C310 268 326 268 342 264" stroke="${skDD}" stroke-width="1" fill="none" opacity=".3"/>`);
    } else {
      const gp = W.kid ? 'url(#pvGownKid)' : 'url(#pvGown)', ge = W.kid ? '#e0b94e' : '#88a9c8';
      add(`<path d="M296 136 C316 196 316 254 296 314 L456 314 L456 136 Z" fill="${gp}"/><path d="M296 136 C316 196 316 254 296 314" stroke="${ge}" stroke-width="2.5" fill="none"/>`);
      add(`<path d="M330 140 C340 190 338 250 330 310 M372 140 C380 200 380 250 372 310 M414 140 C420 190 420 250 414 310" stroke="url(#pvFold)" stroke-width="14" fill="none"/><path d="M372 140 v170" stroke="${ge}" stroke-width="1" stroke-dasharray="3 5" opacity=".6"/>`);
      add(`<path d="M300 140 C318 196 318 254 300 310" stroke="#000" stroke-width="6" opacity=".05" fill="none" transform="translate(5 0)"/>`);
      if (F && !W.kid) add(`<path d="M306 168 C318 160 344 160 360 172 M306 282 C318 290 344 290 360 278" stroke="${mix('#88a9c8', '#000000', 0.15)}" stroke-width="1.4" fill="none" opacity=".6"/><path d="M314 200 C330 205 350 203 362 196 M314 250 C330 245 350 247 362 254" stroke="#ffffff" stroke-width="2" fill="none" opacity=".35"/>`);
    }
    if (mottleSev) add(`<rect x="300" y="140" width="160" height="170" filter="url(#${dark ? 'pvLivedoD' : 'pvLivedo'})" opacity="${(mottleSev * 0.35).toFixed(2)}"/>`);
    add(`</g>`);
    // ECG electrodes with lead wires running to the monitor
    [[275, 175, '#d9363e'], [275, 275, '#e8c22c'], [410, 280, '#3a9a4b']].forEach(([x, y, c]) => add(`<path d="M${x} ${y} C ${x - 20} ${y - 30}, 262 ${150 + (y - 175) * 0.1}, 248 ${132 + (y % 5)} S 190 ${70 + (y % 7) * 3}, 150 ${44 + (y % 5) * 5}" stroke="${c}" stroke-width="1.3" fill="none" opacity=".8"/><circle cx="${x}" cy="${y}" r="7.5" fill="#fdfdfd" stroke="#c3c8ce" filter="url(#pvShS)"/><circle cx="${x}" cy="${y}" r="3.6" fill="#eceff2"/><circle cx="${x}" cy="${y}" r="2.4" fill="${c}"/>`));
    if (L.wound) add(`<path d="M${L.wound === 'left-chest' ? '300 250' : '330 215'} l14 6" stroke="#6e1010" stroke-width="5" stroke-linecap="round"/><path d="M${L.wound === 'left-chest' ? '300 250' : '330 215'} l14 6" stroke="#b02a2a" stroke-width="2" stroke-linecap="round"/>`);
    if (eng.did('chest_drain')) add(`<path d="M330 290 C 340 330, 360 350, 380 375" stroke="#c9302c" stroke-width="5" fill="none" opacity=".8"/><rect x="322" y="282" width="18" height="12" rx="2" fill="#fff" opacity=".9" stroke="#ccc"/>`);
    if (eng.did('thoracostomy') || eng.did('needle_decompression')) add(`<circle cx="345" cy="285" r="5" fill="#a33"/>`);
    add(`</g>`);
    // pelvis: nappy (infant), gown hem, or a modesty sheet folded over the hips
    if (G === 'infant') add(`<path d="M424 172 C448 166 470 170 482 182 C488 204 488 246 482 268 C470 280 448 284 424 278 Z" fill="#fbfbfd" stroke="#c9d2dc" stroke-width="1.2" filter="url(#pvShS)"/><rect x="430" y="176" width="16" height="10" rx="3" fill="#9fd3f0"/><rect x="430" y="264" width="16" height="10" rx="3" fill="#9fd3f0"/><path d="M440 190 C452 210 452 240 440 260 M462 186 C470 210 470 240 462 264" stroke="#e1e6ec" stroke-width="2" fill="none"/>`);
    else {
      const gownedP = F && !W.kid || !(L.gown === false || set === 'theatre');
      if (gownedP) add(`<path d="M426 ${F && !W.kid ? 158 : 162} C452 156 478 158 496 166 C503 196 503 254 496 284 C478 292 452 294 426 ${F && !W.kid ? 292 : 288} Z" fill="${W.kid ? 'url(#pvGownKid)' : 'url(#pvGown)'}" filter="url(#pvShS)"/><path d="M496 166 C503 196 503 254 496 284" stroke="${W.kid ? '#e0b94e' : '#88a9c8'}" stroke-width="2.5" fill="none"/><path d="M450 160 C456 200 456 250 450 290" stroke="url(#pvFold)" stroke-width="12" fill="none"/>`);
      else add(`<path d="M428 150 C456 146 486 150 506 160 C512 196 512 254 506 290 C486 300 456 304 428 300 Z" fill="#f4f7fa" stroke="#cfd7df" stroke-width=".8" filter="url(#pvShS)"/><path d="M446 154 C452 200 452 250 446 296 M474 152 C482 200 482 250 474 298" stroke="url(#pvFold)" stroke-width="12" fill="none"/><path d="M506 160 C512 196 512 254 506 290" stroke="#bcc6d0" stroke-width="2" fill="none"/>`);
    }
    if (p.pregnant || L.pregnant) add(`<g filter="url(#pvSh)"><ellipse cx="455" cy="225" rx="64" ry="60" fill="url(#pvTorso)" stroke="${skD}" stroke-width=".8"/><ellipse cx="440" cy="208" rx="30" ry="24" fill="${skL}" opacity=".35"/><path d="M420 225 H496" stroke="${skDD}" stroke-width="1.5" opacity=".25"/><ellipse cx="452" cy="225" rx="3.6" ry="2.8" fill="${skDD}" opacity=".4"/></g>`);
    if (p.look.binder || eng.did('pelvic_binder')) add(`<rect x="425" y="165" width="34" height="120" rx="6" fill="#20232a" filter="url(#pvShS)"/><rect x="430" y="214" width="24" height="22" rx="3" fill="#3d424d"/><text x="442" y="230" fill="#fff" font-size="10" text-anchor="middle" transform="rotate(-90 442 230)">BINDER</text>`);
    if (set === 'theatre' && L.drapes !== false) add(`<rect x="300" y="150" width="355" height="150" rx="10" fill="#3f8c79" opacity=".95" filter="url(#pvSh)"/><path d="M320 170 C400 180 520 176 640 170 M320 280 C400 270 520 274 640 280" stroke="#2f6b5c" stroke-width="2" fill="none" opacity=".6"/><path d="M360 156 C366 200 366 250 360 296 M560 156 C566 200 566 250 560 296" stroke="url(#pvFold)" stroke-width="16" fill="none"/>${p.pregnant ? '<ellipse cx="455" cy="225" rx="64" ry="60" fill="#4a9a86" stroke="#2f6b5c"/>' : ''}<rect x="${L.surgField === 'lower' ? 480 : 380}" y="200" width="80" height="50" rx="6" fill="#d9a07f" stroke="#2f6b5c" stroke-width="4"/><text x="480" y="180" fill="#e9f5f1" font-size="11" text-anchor="middle">surgical drapes</text>`);
    // neck
    add(`<path d="M222 205 C234 204 244 203 254 200 L254 250 C244 247 234 246 222 245 Z" fill="${mix(sk, skD, 0.18)}"/><path d="M222 205 C234 204 244 203 254 200 L254 208 C244 210 234 211 222 211 Z M222 245 C234 246 244 247 254 250 L254 242 C244 240 234 239 222 239 Z" fill="${skDD}" opacity=".18"/>`);
    add(`<path d="M238 207 C246 216 247 234 238 243" stroke="${skL}" stroke-width="2" fill="none" opacity=".45"/><path d="M234 211 C240 220 240 230 234 239" stroke="${skDD}" stroke-width=".8" fill="none" opacity=".3"/>`);
    if (L.collar) add(`<path d="M238 200 C246 199 255 195 266 188 L266 262 C255 255 246 251 238 250 C242 236 242 214 238 200 Z" fill="#eef2f6" stroke="#8a99a8" stroke-width="1.5" filter="url(#pvShS)"/><rect x="246" y="215" width="12" height="20" rx="3" fill="#d3dbe3" stroke="#8a99a8"/><text x="252" y="196" font-size="8" text-anchor="middle" fill="#567">COLLAR</text>`);
    if (p.cvp > 14 && !L.collar) add(`<path d="M234 206 q10 -5 22 -2" stroke="${dark ? '#3c3f5e' : '#5a6aa3'}" stroke-width="3" fill="none" opacity=".8"/><text x="244" y="194" font-size="10" fill="#334" text-anchor="middle">↑JVP</text>`);
    // head (viewed from above, face up: crown towards the head of the bed, chin towards the chest)
    // Children have proportionally bigger heads; the head scales about the top of the neck.
    const hs = { infant: 1.42, young: 1.26, older: 1.1 }[G] || 1;
    const hry = G === 'infant' || G === 'young' ? 34 : 32;
    add(`<g transform="translate(226 225) scale(${hs}) translate(-226 -225)">`);
    const hairD = mix(hair, '#000000', 0.38), hairL = mix(hair, '#ffffff', 0.25);
    // long hair fanned out on the pillow (adult women, older girls)
    if (F && (G === 'adult' || G === 'older')) {
      add(`<path d="M202 196 C190 180 170 176 156 182 C144 192 144 212 147 225 C144 238 144 258 156 268 C170 274 190 270 202 254 Z" fill="url(#pvHair)" filter="url(#pvShS)"/>`);
      for (let i = 0; i < 9; i++) { const k = (i - 4) / 4, y0 = 225 + k * 26; add(`<path d="M196 ${f1(y0)} C180 ${f1(y0 + k * 12)} 162 ${f1(y0 + k * 22)} ${f1(150 + Math.abs(k) * 6)} ${f1(225 + k * 38)}" stroke="${i % 2 ? hairL : hairD}" stroke-width="${i % 2 ? 0.9 : 1.1}" fill="none" opacity=".5"/>`); }
    }
    // bunches (young girls)
    if (F && G === 'young') [[176, 182, -1], [176, 268, 1]].forEach(([x, y, d]) => add(`<ellipse cx="${x - 4}" cy="${y + d * 8}" rx="11" ry="15" transform="rotate(${d * 25} ${x - 4} ${y + d * 8})" fill="url(#pvHair)" stroke="${hairD}" stroke-width=".6"/><path d="M${x - 10} ${y + d * 4} q6 ${d * 10} 0 ${d * 18} M${x - 2} ${y + d * 4} q5 ${d * 10} 0 ${d * 18}" stroke="${hairD}" stroke-width=".7" fill="none" opacity=".55"/><circle cx="${x + 2}" cy="${y - d * 2}" r="4" fill="#d9467c"/>`));
    // ears (seen edge-on at the sides of the head)
    [-1, 1].forEach((s) => add(`<path d="M${190} ${225 + s * (hry - 4)} C188 ${225 + s * (hry + 6)} 200 ${225 + s * (hry + 9)} 208 ${225 + s * (hry + 3)} C210 ${225 + s * hry} 206 ${225 + s * (hry - 4)} 200 ${225 + s * (hry - 5)} Z" fill="${mix(sk, skD, 0.25)}" stroke="${skD}" stroke-width=".6" filter="url(#pvShS)"/><path d="M194 ${225 + s * (hry + 1)} q6 ${s * 5} 11 ${s * 1}" stroke="${skDD}" stroke-width=".7" fill="none" opacity=".45"/>`));
    add(`<ellipse cx="200" cy="225" rx="37" ry="${hry}" fill="url(#pvSkin)" stroke="${skD}" stroke-width=".8" filter="url(#pvShS)"/>`);
    add(`<g clip-path="url(#pvHeadClip)">`);
    // hair cap from the crown back to the hairline
    if (G === 'infant') add(`<path d="M158 196 C172 202 182 212 186 225 C182 238 172 248 158 254 Z" fill="url(#pvHair)" opacity=".4"/><path d="M170 204 q8 6 11 15 M168 225 q9 0 14 1 M170 246 q8 -6 11 -15" stroke="${hairD}" stroke-width=".7" fill="none" opacity=".45"/>`);
    else if (G === 'elderly' && !F) add(`<path d="M150 180 C176 186 190 200 192 225 C190 250 176 264 150 270 Z" fill="url(#pvHair)"/><ellipse cx="172" cy="225" rx="18" ry="22" fill="url(#pvSkin)" opacity=".95"/><ellipse cx="170" cy="216" rx="7" ry="9" fill="#ffffff" opacity=".22"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${156 + i * 2} ${198 + i} q14 -2 ${26 - i * 2} 4 M${156 + i * 2} ${252 - i} q14 2 ${26 - i * 2} -4" stroke="${hairL}" stroke-width=".6" fill="none" opacity=".6"/>`).join('')}`);
    else if (G === 'elderly' && F) { add(`<path d="M150 180 C178 186 194 200 196 225 C194 250 178 264 150 270 Z" fill="url(#pvHair)"/>`); for (let i = 0; i < 14; i++) { const k = (i - 6.5) / 6.5, y = 225 + k * 36; add(`<path d="M${f1(158 + Math.abs(k) * 6)} ${f1(y)} q10 ${f1(-3 - (i % 3))} 18 0 q8 ${f1(3 + (i % 2))} ${f1(14 - Math.abs(k) * 6)} 0" stroke="${i % 2 ? hairL : hairD}" stroke-width=".9" fill="none" opacity=".55"/>`); } }
    else {
      const deep = F ? 198 : W.kid ? 196 : 192; // women's hairline sits a little further forward
      add(`<path d="M150 180 C178 186 ${deep - 2} 200 ${deep} 225 C${deep - 2} 250 178 264 150 270 Z" fill="url(#pvHair)"/>`);
      for (let i = 0; i < 10; i++) { const k = (i - 4.5) / 4.5; add(`<path d="M${f1(156 + Math.abs(k) * 4)} ${f1(225 + k * 40)} C${f1(172)} ${f1(225 + k * 30)} ${f1(deep - 10)} ${f1(225 + k * 20)} ${f1(deep - 2 - Math.abs(k) * 6)} ${f1(225 + k * 14)}" stroke="${i % 2 ? hairL : hairD}" stroke-width=".7" fill="none" opacity=".45"/>`); }
      if (F) add(`<path d="M158 226 C172 224 184 223 ${deep - 1} 222" stroke="${mix(sk, skD, 0.4)}" stroke-width="1.3" fill="none" opacity=".7"/>`); // parting
      else if (W.kid) add(`<path d="M${deep} 206 c3 2 3 4 0 6 c4 3 4 5 0 8 c4 3 4 5 0 8 c4 3 4 5 0 8 c3 2 3 4 0 6" stroke="${hairD}" stroke-width=".8" fill="url(#pvHair)"/>`); // fringe
    }
    if (!F && G === 'adult') add(`<path d="M218 204 C232 206 242 216 242 225 C242 234 232 244 218 246 C224 238 227 231 227 225 C227 219 224 212 218 204 Z" fill="url(#pvStubble)"/><path d="M228 219 C232 218 234 221 234 225 C234 229 232 232 228 231" fill="url(#pvStubble)"/>`);
    // forehead highlight, cheek shading, jaw shadow under the chin
    add(`<ellipse cx="202" cy="216" rx="4" ry="9" fill="#ffffff" opacity="${dark ? 0.08 : 0.14}"/><ellipse cx="221" cy="203" rx="9" ry="7" fill="${skD}" opacity=".12"/><ellipse cx="221" cy="247" rx="9" ry="7" fill="${skD}" opacity=".12"/><ellipse cx="236" cy="225" rx="6" ry="20" fill="${skDD}" opacity=".18"/>`);
    add(`</g>`);
    if (G === 'elderly') add(`<path d="M225 215 C230 212 233 212 236 214 M225 235 C230 238 233 238 236 236" stroke="${skDD}" stroke-width=".8" fill="none" opacity=".45"/><path d="M206 200 l-3 -4 M210 199 l-1 -5 M206 250 l-3 4 M210 251 l-1 5" stroke="${skDD}" stroke-width=".7" opacity=".45"/><path d="M193 208 C195 216 195 234 193 242" stroke="${skDD}" stroke-width=".7" fill="none" opacity=".35"/>`);
    if (G === 'infant' || G === 'young') add(`<ellipse cx="221" cy="204" rx="7" ry="6" fill="#f07c7c" opacity=".2" filter="url(#pvSoft)"/><ellipse cx="221" cy="246" rx="7" ry="6" fill="#f07c7c" opacity=".2" filter="url(#pvSoft)"/>`);
    // brows
    const brow = mix(hair, '#000000', 0.15);
    add(`<path d="M203 201 C206 206 207 213 205 219 M203 249 C206 244 207 237 205 231" stroke="${brow}" stroke-width="1.7" stroke-linecap="round" fill="none" opacity=".75"/>`);
    // eyes (looking up at the ceiling): closed lids when sedated / GCS < 9
    const eye = (yc, s) => {
      const lidSh = `<ellipse cx="208.5" cy="${yc}" rx="4" ry="7.5" fill="${skDD}" opacity=".13"/>`;
      if (sedated) return `${lidSh}<path d="M209.6 ${yc - 5.8} C213 ${yc - 2.5} 213 ${yc + 2.5} 209.6 ${yc + 5.8}" stroke="${skDD}" stroke-width=".9" fill="none"/><path d="M211.2 ${yc - 4} l1.8 -.4 M212.2 ${yc - 1.4} l1.9 0 M212.2 ${yc + 1.4} l1.9 0 M211.2 ${yc + 4} l1.8 .4" stroke="#2a1d15" stroke-width=".5" opacity=".7"/>`;
      const red = L.redEye && s < 0;
      return `${lidSh}<path d="M209.3 ${yc - 6} C214.2 ${yc - 2.6} 214.2 ${yc + 2.6} 209.3 ${yc + 6} C206.9 ${yc + 2.8} 206.9 ${yc - 2.8} 209.3 ${yc - 6} Z" fill="${red ? '#f1aba4' : '#f3eee8'}"/>
        <circle cx="210.4" cy="${yc}" r="2.5" fill="${iris}"/><circle cx="210.5" cy="${yc}" r="1.05" fill="#0d0b0a"/><circle cx="209.8" cy="${yc - 0.9}" r=".55" fill="#fff" opacity=".9"/>
        ${red ? `<circle cx="210.4" cy="${yc}" r="2.7" fill="#dfe8ee" opacity=".45"/><path d="M208 ${yc - 3.5} l2 1.2 M208 ${yc + 3.5} l2 -1.2" stroke="#c4383a" stroke-width=".45"/>` : ''}
        <path d="M209.3 ${yc - 6} C206.9 ${yc - 2.8} 206.9 ${yc + 2.8} 209.3 ${yc + 6}" stroke="#2a1d15" stroke-width=".8" fill="none"/><path d="M209.3 ${yc - 6} C214.2 ${yc - 2.6} 214.2 ${yc + 2.6} 209.3 ${yc + 6}" stroke="${skDD}" stroke-width=".45" fill="none" opacity=".6"/>`;
    };
    add(eye(212.5, -1) + eye(237.5, 1));
    if (F && G !== 'infant' && !sedated) add(`<path d="M208 207.5 l-1.8 -1.2 M207.2 210 l-2 -.6 M207 212.5 l-2.1 0 M208 242.5 l-1.8 1.2 M207.2 240 l-2 .6 M207 237.5 l-2.1 0" stroke="#1d140e" stroke-width=".55" stroke-linecap="round" opacity=".8"/>`);
    // nose from above: a soft ridge with a rounded tip, lit from the head end, shadow on the far side
    add(`<path d="M213 222.6 C219 222 224 221.4 227.6 221.2 C230.4 221.6 231.6 223.2 231.6 225 C231.6 226.8 230.4 228.4 227.6 228.8 C224 228.6 219 228 213 227.4 Z" fill="${skD}" opacity=".16"/>`);
    add(`<path d="M213.5 225.8 C219 226.6 224 227.6 228 228.4" stroke="${skDD}" stroke-width="1.3" fill="none" opacity=".22" stroke-linecap="round"/><path d="M214 223.6 C219.5 223.2 224.5 223 229.4 223.4" stroke="${skL}" stroke-width="1.5" fill="none" opacity=".7" stroke-linecap="round"/><ellipse cx="229.6" cy="224.4" rx="1.6" ry="1.4" fill="${skL}" opacity=".55"/>`);
    add(`<path d="M229.4 220.6 C231.2 221 231.6 222 231.4 222.6" stroke="${skDD}" stroke-width=".7" fill="none" opacity=".55"/><path d="M229.4 229.4 C231.2 229 231.6 228 231.4 227.4" stroke="${skDD}" stroke-width=".7" fill="none" opacity=".55"/>`);
    // mouth: lips (where cyanosis is easiest to see), philtrum
    add(`<path d="M231.6 223.5 v3" stroke="${skD}" stroke-width=".8" opacity=".35"/><path d="M233 216.5 C235.6 219 236 222 235.8 225 C236 228 235.6 231 233 233.5 C232 230 232 220 233 216.5 Z" fill="${lip}"/><path d="M235.4 217.2 C238.4 220 238.6 230 235.4 232.8 C235.8 229 235.8 221 235.4 217.2 Z" fill="${mix(lip, '#000000', 0.12)}"/><path d="M234.4 217.5 C235.6 221 235.6 229 234.4 232.5" stroke="${mix(lip, '#000000', 0.45)}" stroke-width=".7" fill="none"/><path d="M233.5 219 C234 222 234 228 233.5 231" stroke="#ffffff" stroke-width=".7" fill="none" opacity=".35"/>`);
    if (L.sweaty || (p.sym > 0.55 && !p.ventilated)) { add(`<ellipse cx="194" cy="214" rx="6" ry="12" fill="#ffffff" opacity=".3"/><ellipse cx="194" cy="236" rx="5" ry="9" fill="#ffffff" opacity=".22"/>`); [[190, 208], [192, 241], [221, 199]].forEach(([x, y]) => add(`<ellipse cx="${x}" cy="${y}" rx="1.1" ry="1.5" fill="#e9f5ff" opacity=".8" stroke="#a9c8de" stroke-width=".35"/><circle cx="${x - 0.4}" cy="${y - 0.6}" r=".45" fill="#fff"/>`)); }
    if (L.facialOedema) add(`<ellipse cx="212" cy="212.5" rx="7" ry="10" fill="${mix(sk, '#e8726a', 0.4)}" opacity=".5" filter="url(#pvSoft)"/><ellipse cx="212" cy="237.5" rx="7" ry="10" fill="${mix(sk, '#e8726a', 0.4)}" opacity=".5" filter="url(#pvSoft)"/><path d="M233 214 C240 220 240 230 233 236" stroke="#c0565a" stroke-width="2.2" fill="none" opacity=".55"/>`);
    // airway devices
    if (p.ventilated) add(`<path d="M232 226 L 245 226" stroke="#e6f0ff" stroke-width="7"/><path d="M245 226 C 260 226, 250 100, 130 95" stroke="#7da7d9" stroke-width="9" fill="none" opacity=".9"/><text x="248" y="244" font-size="10" fill="#335">ETT</text>`);
    else if (p.sga) add(`<path d="M232 226 L 248 226" stroke="#7bc96f" stroke-width="9"/><path d="M248 226 C 260 226, 250 100, 130 95" stroke="#7da7d9" stroke-width="9" fill="none"/>`);
    else if (p.assisted) add(`<ellipse cx="224" cy="225" rx="18" ry="22" fill="#cfe8ff" opacity=".75" stroke="#79a"/><rect x="238" y="214" width="34" height="22" rx="8" fill="#ffc94d" opacity=".9"/><text x="255" y="212" font-size="10" fill="#335" text-anchor="middle">BVM</text>`);
    else if (eng.flags.hfno) add(`<path d="M226 214 q10 11 0 22" stroke="#bfe3ff" stroke-width="4" fill="none"/><path d="M226 214 C 190 170, 180 120, 120 90" stroke="#bfe3ff" stroke-width="7" fill="none"/>`);
    else if (p.fio2 >= 0.6) add(`<ellipse cx="224" cy="225" rx="17" ry="21" fill="#cfe8ff" opacity=".6" stroke="#8ab"/><ellipse cx="190" cy="255" rx="14" ry="10" fill="#d6f0d6" opacity=".7" stroke="#8b8"/><text x="190" y="280" font-size="9" fill="#456" text-anchor="middle">reservoir</text>`);
    else if (p.fio2 > 0.21) add(`<path d="M226 214 q10 11 0 22" stroke="#cfe8ff" stroke-width="3" fill="none"/>`);
    add(`</g>`); // end of head group
    if (eng.did('fona')) add(`<rect x="240" y="216" width="14" height="18" fill="#fff" stroke="#c33"/><text x="247" y="252" font-size="9" fill="#a22" text-anchor="middle">FONA</text>`);
    // lines
    // peripheral cannulas (ISO colour-coded hubs) and IO needle, each with a giving set to the drip stand
    const slots = { 'left forearm': [388, 316, 1], 'right forearm': [388, 124, -1], 'left antecubital fossa': [326, 314, 1], 'right antecubital fossa': [326, 126, -1], hand: [420, 312, 1] };
    (eng.lines || []).forEach((l) => {
      const C = S.CANNULA[l.g];
      if (l.g === 'IO') {
        const [x, y] = p.paed ? [566, 262] : [300, 110];
        add(`<path d="M${x + 6} ${y} C ${x + 60} ${y - 40}, 640 60, 700 70" stroke="#e5e5e5" stroke-width="2" fill="none"/><circle cx="${x}" cy="${y}" r="6" fill="${C.hex}" stroke="#7a1f16"/><text x="${x}" y="${y + (p.paed ? 18 : -10)}" font-size="9" fill="#7a1f16" text-anchor="middle">IO</text>`);
        return;
      }
      const [x, y, sd] = slots[l.site] || slots.hand;
      add(sd > 0 ? `<path d="M${x + 7} ${y + 4} C ${x + 30} ${y + 50}, 600 380, 700 330" stroke="#e5e5e5" stroke-width="2" fill="none"/>` : `<path d="M${x + 7} ${y} C ${x + 40} ${y - 50}, 600 50, 700 70" stroke="#e5e5e5" stroke-width="2" fill="none"/>`);
      add(`<rect x="${x}" y="${y - 2}" width="14" height="9" rx="2" fill="${C.hex}" stroke="rgba(0,0,0,.35)" stroke-width=".7"/><rect x="${x - 7}" y="${y + 1}" width="8" height="3" fill="#e8eef3"/><rect x="${x - 6}" y="${y - 4}" width="22" height="13" rx="2" fill="#ffffff" opacity=".35"/>`);
    });
    if (eng.flags.ivDown) add(`<text x="388" y="350" font-size="10" fill="#b33" text-anchor="middle">tissued</text>`);
    if (p.artLine) add(`<rect x="405" y="125" width="12" height="9" rx="2" fill="#e33"/><path d="M417 128 C 470 90, 600 60, 700 70" stroke="#ff8080" stroke-width="2" fill="none"/><text x="430" y="118" font-size="10" fill="#a22">art line</text>`);
    if (p.cvc) add(`<rect x="238" y="196" width="10" height="12" rx="2" fill="#4a7bd1"/><path d="M243 196 C 260 120, 600 40, 700 50" stroke="#93b4ef" stroke-width="2" fill="none"/>`);
    add(`</g>`); // end of body group — equipment below is drawn at full size
    }
    // Ventilator / anaesthetic machine
    if (vent || set === 'theatre' || set === 'icu') {
      const lab = set === 'theatre' ? 'Anaesthetic machine' : 'Ventilator';
      add(`<rect x="12" y="20" width="135" height="165" rx="10" fill="#2b3340"/><rect x="20" y="30" width="119" height="76" rx="4" fill="#06121f"/>`);
      // Standard ventilator screen — identical layout in ED, ICU and theatre
      const mono = (y, t, col) => add(`<text x="26" y="${y}" fill="${col || '#9fe39f'}" font-size="10" font-family="monospace">${t}</text>`);
      if (p.ventilated) {
        mono(44, `${p.ventMode === 'PCV' ? 'PCV' : 'VCV'}   FiO₂ ${p.fio2.toFixed(2)}`, '#bfe3ff');
        mono(58, `Vt ${p.vtDel != null ? p.vtDel : (p.ventVt || Math.round(eng.vtRef()))}  RR ${p.ventRR}`);
        mono(72, `PEEP ${p.peep}  Ppk ${Math.round(p.paw)}`, p.paw > 35 ? '#ff7070' : null);
        mono(86, p.paw > 35 ? 'HIGH PRESSURE' : p.autoPEEP > 6 ? `autoPEEP ${p.autoPEEP.toFixed(0)}` : `MV ${(p.mv != null ? p.mv : 0).toFixed(1)} L/min`, p.paw > 35 || p.autoPEEP > 6 ? '#ff7070' : '#9fe39f');
        mono(100, `I:E ${p.ventIE || '1:2'}`, '#6f8fae');
      } else if (vent) mono(66, p.sga ? 'SGA — bag/spont' : 'bag / spont', '#567');
      else mono(66, 'standby', '#567');
      add(`<text x="80" y="128" fill="#cdd6e0" font-size="11" text-anchor="middle">${lab}</text>`);
      if (set === 'theatre') {
        const G = eng.ga, dial = G ? G.dial : (eng.did('stop_volatile') ? 0 : p.ventilated ? 2 : 0), fgf = G ? G.fgf : 2;
        add(`<rect x="22" y="138" width="22" height="40" rx="4" fill="${dial > 0 ? '#e8c22a' : '#6b6b6b'}" stroke="#222"/><text x="33" y="162" fill="#222" font-size="9" text-anchor="middle">${dial > 0 ? dial.toFixed(1) : '0'}</text>`);
        add(`<rect x="52" y="140" width="10" height="36" rx="2" fill="#0d1620" stroke="#5c7080"/><rect x="53" y="${176 - Math.min(34, fgf * 3.4)}" width="8" height="${Math.min(34, fgf * 3.4)}" fill="#7fe0ff"/>`);
        add(`<text x="68" y="152" fill="#cdd6e0" font-size="9">sevo ${dial > 0 ? 'ON' : 'off'}</text><text x="68" y="166" fill="#cdd6e0" font-size="9">FGF ${fgf.toFixed(1)} L</text>`);
      }
    } else if (p.fio2 > 0.21) {
      add(`<rect x="40" y="40" width="44" height="120" rx="18" fill="#f2f2f2" stroke="#8a8"/><rect x="40" y="40" width="44" height="22" rx="10" fill="#fff" /><text x="62" y="178" fill="#555" font-size="11" text-anchor="middle">O₂</text>`);
    }
    // infusion pumps on pole
    const infs = Object.keys(eng.pools).filter((k) => eng.pools[k].rate > 0 && S.drugById[k]);
    add(`<ellipse cx="729" cy="404" rx="44" ry="7" fill="#1b2430" opacity=".12" filter="url(#pvSoft)"/><path d="M729 398 l-38 8 M729 398 l38 8 M729 398 l-20 -6 M729 398 l20 -6" stroke="#8b97a3" stroke-width="3" stroke-linecap="round"/><rect x="726" y="6" width="6" height="394" rx="3" fill="#b3bec8"/><rect x="726" y="6" width="2" height="394" fill="#ffffff" opacity=".5"/><path d="M729 8 l-22 -2 M729 8 l22 -2" stroke="#b3bec8" stroke-width="2.5" stroke-linecap="round"/>`);
    const nPumps = Math.max(2, infs.length);
    for (let i = 0; i < Math.min(nPumps, 7); i++) {
      const y = 22 + i * 48, id = infs[i];
      add(`<g filter="url(#pvShS)"><rect x="672" y="${y}" width="118" height="42" rx="7" fill="#eef1f4" stroke="#a3afbb"/><rect x="672" y="${y + 34}" width="118" height="8" rx="4" fill="#d5dce3"/></g><rect x="676" y="${y + 4}" width="4" height="34" rx="2" fill="${id ? '#3aa35b' : '#9aa6b2'}"/><rect x="683" y="${y + 5}" width="101" height="22" rx="3" fill="${id ? '#0d2a16' : '#1c2229'}"/><circle cx="776" cy="${y + 34}" r="2" fill="${id ? '#6be38a' : '#c7d0d8'}"/>`);
      if (id) {
        const d = S.drugById[id];
        add(`<text x="687" y="${y + 20}" fill="#7dff9a" font-size="10" font-family="monospace">${d.name.slice(0, 15)}</text><text x="687" y="${y + 37}" fill="#234" font-size="10" font-family="monospace">${eng.pools[id].rate} ${d.inf.unit}</text>`);
      } else add(`<text x="687" y="${y + 20}" fill="#4a5a6a" font-size="10" font-family="monospace">idle</text>`);
    }
    // fluids bags
    const bags = [];
    if (eng.fluidIn.crystalloid) bags.push(['#e8f3ff', `Crystalloid ${eng.fluidIn.crystalloid} mL`]);
    if (eng.fluidIn.colloid) bags.push(['#fff6d6', `Colloid ${eng.fluidIn.colloid} mL`]);
    if (eng.fluidIn.glucose) bags.push(['#eef7ee', `Glucose ${eng.fluidIn.glucose} mL`]);
    if (eng.fluidIn.rbc) bags.push(['#a3182a', `Red cells ×${Math.round(eng.fluidIn.rbc / 280)}`]);
    if (eng.fluidIn.ffp) bags.push(['#f1d36b', `FFP ×${Math.round(eng.fluidIn.ffp / 270)}`]);
    if (eng.fluidIn.plt) bags.push(['#f3e6a8', 'Platelets']);
    bags.forEach(([c, t], i) => add(`<rect x="${560 - i * 62}" y="352" width="54" height="56" rx="8" fill="${c}" stroke="#889"/><text x="${587 - i * 62}" y="404" font-size="8" text-anchor="middle" fill="${c === '#a3182a' ? '#fff' : '#234'}">${t}</text>`));
    // defib / pacer
    if (eng.flags.cpr && !real) add(`<g transform="${bodyT}"><ellipse cx="330" cy="225" rx="34" ry="20" fill="#f1c27d" stroke="#a0764a"/><ellipse cx="330" cy="225" rx="22" ry="12" fill="#e0ac69"><animate attributeName="rx" values="22;16;22" dur="0.55s" repeatCount="indefinite"/></ellipse><text x="330" y="265" font-size="12" font-weight="700" text-anchor="middle" fill="#b00">CPR</text></g>`);
    if (eng.did('pacing') || eng.did('sync_dc') || eng.did('defib')) { add(`<rect x="12" y="300" width="120" height="100" rx="10" fill="#f2c500"/><rect x="22" y="310" width="100" height="40" fill="#111"/><text x="72" y="335" fill="#4f4" font-size="11" text-anchor="middle">${p.rhythm === 'paced' ? 'PACING 70' : 'SYNC'}</text><text x="72" y="380" font-size="12" text-anchor="middle" fill="#222" font-weight="700">Defib</text>`); if (!real) add(`<g transform="${bodyT}"><rect x="290" y="196" width="24" height="34" rx="5" fill="#2b2f36" opacity=".8"/><rect x="392" y="250" width="24" height="34" rx="5" fill="#2b2f36" opacity=".8"/></g>`); }
    // chest drain bottle
    if (eng.did('chest_drain')) add(`<rect x="335" y="360" width="50" height="52" rx="6" fill="#ddeeff" stroke="#69a"/><rect x="340" y="${395 - (scn.drainBlood || 6)}" width="40" height="${(scn.drainBlood || 6) + 12}" fill="#c33" opacity=".6"/><text x="360" y="356" font-size="9" text-anchor="middle" fill="#345">UWSD</text>`);
    if (eng.did('inv_pocus')) add(`<rect x="160" y="350" width="80" height="60" rx="6" fill="#d8dde3" stroke="#889"/><rect x="168" y="356" width="64" height="34" fill="#111"/><path d="M200 358 l-20 30 h40 z" fill="#555"/><text x="200" y="403" font-size="9" text-anchor="middle" fill="#333">Ultrasound</text>`);
    if (eng.fluidIn.rbc >= 560 || eng.flags.mhp) add(`<rect x="250" y="362" width="70" height="46" rx="6" fill="#3b4a5c"/><text x="285" y="388" font-size="9" fill="#fff" text-anchor="middle">Rapid infuser</text>`);
    // breath label
    return parts.join('');
  }

  class PatientView {
    constructor(el, eng, scn) {
      this.el = el; this.eng = eng; this.scn = scn; this.sig = ''; this.lastRR = -1; this.real = null;
      // Use the rendered patient once its pictures have loaded; until then (or if they can't load) show the drawing.
      const R = S.RealPatient && S.RealPatient.prepare(scn, who(eng, scn), toneIndex(eng), scn.setting || 'ed', eng.p);
      if (R) R.ready.then(() => { this.real = R; this.base = false; this.sig = ''; this.update(); }).catch(() => { /* keep the drawing */ });
    }
    // 'patient' fills the picture with the trolley (default on phones); 'bay' also shows the ventilator, pumps and drains
    box() { return this.view === 'patient' ? '128 88 552 278' : '0 0 800 420'; }
    setView(v) { this.view = v; const s = this.el.querySelector('svg'); if (s) s.setAttribute('viewBox', this.box()); }
    // values for the live colour changes on the rendered patient
    signs() {
      const p = this.eng.p, L = p.look || {};
      const mottled = p.lactate > 4 || p.map < 55, flush = typeof L.flush === 'function' ? L.flush(this.eng) : L.flush || 0;
      return { pallor: clamp((68 - p.map) / 35, 0, 1) * 0.6 + clamp((90 - p.hb) / 60, 0, 1) * 0.4, flush, cyan: clamp((92 - p.spo2) / 25, 0, 1) * 0.8, lips: clamp((94 - p.spo2) / 20, 0, 1), cool: clamp((62 - p.map) / 25, 0, 1), mottle: mottled ? clamp((p.lactate - 2) / 6, 0.35, 1) : 0, skin: S.RealPatient.skinSigns(this.real, this.eng, this.scn) };
    }
    draw() {
      const attrs = `viewBox="${this.box()}"` + ' class="patient-svg" role="img" aria-label="Patient on trolley with equipment"';
      if (!this.real) { this.el.innerHTML = `<svg ${attrs}>${build(this.eng, this.scn)}</svg>`; return; }
      const [under, over] = build(this.eng, this.scn, this.real).split('<!--patient-->');
      if (!this.base) { this.el.innerHTML = `<svg ${attrs}><g data-l="under">${under}</g>${S.RealPatient.baseSVG(this.real)}<g data-l="over"></g></svg>`; this.base = true; this.lastRR = -1; }
      const p = this.eng.p, q = (s) => this.el.querySelector(s);
      q('[data-l="over"]').innerHTML = over;
      const t = S.RealPatient.tint(this.real, this.signs()); if (t !== this.tintHTML || !q('#prTint').childNodes.length) { this.tintHTML = t; q('#prTint').innerHTML = t; }
      const c = q('#prClosed'); if (c) c.style.display = p.ventilated || p.gcs < 9 || this.eng.flags.paralysed || p.arrested ? '' : 'none';
    }
    signature() {
      const p = this.eng.p;
      const pumps = Object.keys(this.eng.pools).map((k) => k + this.eng.pools[k].rate).join();
      return [skinColour(this.eng), p.handBag, p.ventilated, p.sga, p.assisted, p.fio2, p.artLine, p.cvc, p.rhythm === 'paced', pumps, JSON.stringify(this.eng.fluidIn), Object.keys(this.eng.done).length,
        JSON.stringify(this.eng.lines), this.eng.flags.ivDown, this.eng.flags.splinted, p.ventMode, p.vtDel, p.ventIE, this.eng.ga ? this.eng.ga.dial + '/' + this.eng.ga.fgf : '', p.gcs < 9, this.eng.flags.paralysed, Math.round(p.map / 4), Math.round(p.spo2 / 2), Math.round(p.lactate), p.spo2 < 88, p.lactate > 4 || p.map < 55, p.cvp > 14, p.sym > 0.55, p.ventRR, p.peep, Math.round(p.paw / 3), Math.round(p.autoPEEP), this.eng.flags.hfno, this.eng.flags.cpr, p.arrested].join('|');
    }
    update() {
      const sig = this.signature();
      if (sig !== this.sig) {
        this.sig = sig;
        if (!this.real) this.lastRR = -1;
        this.draw();
      }
      const rr = this.eng.p.rr;
      if (Math.abs(rr - this.lastRR) > 1) {
        this.lastRR = rr;
        const chest = this.el.querySelector('.chest');
        if (chest) {
          if (rr < 2) chest.style.animation = 'none';
          else { chest.style.animation = `breathe ${(60 / rr).toFixed(2)}s ease-in-out infinite`; }
        }
      }
    }
  }
  S.PatientView = PatientView;
})();

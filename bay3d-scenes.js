/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Places, bleeding and helping hands for the 3D bay. Loaded straight after bay3d.js.
   - PLACES: farmyard (em-crush), supermarket, bathroom, waiting room, ward dressing, theatre fire / smoke / power cut.
     Where the patient is on the ground, the ground is simply built at trolley height, so all the kit still fits.
   - BLEEDS: only bleeding that can really be seen. Concealed bleeding is left out on purpose: working it out is the learning point.
   - Hands that push the uterus to the left once left uterine displacement has been done. */
(function () {
  'use strict';
  const S = window.Sim, T = S.Bay3D.T, Bay = S.Bay3D.Bay, P = Bay.prototype;
  const { mat, glow, box, cyl, rod, tube, at, PY, PZ, TOP } = T, PI = Math.PI;
  const V = (x, y, z) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const GY = TOP - 0.024; // ground level when the patient is on the floor

  // ---------- pictures drawn in code (ground, tiles, signs) ----------
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
  const tex = (c, rx, ry) => { const t = new T.Canvas(c); t.colorSpace = T.SRGB; t.anisotropy = 8; t.mine = true; if (rx) { t.wrapS = t.wrapT = 1000; t.repeat.set(rx, ry || rx); } return t; };
  const pic = (w, h, c, o) => new T.Mesh(new T.Plane(w, h), new T.Physical({ map: tex(c), roughness: 0.6, ...o }));
  const lit = (w, h, c, k) => { const m = new T.Basic({ map: tex(c) }); m.color.setScalar(k || 1); return new T.Mesh(new T.Plane(w, h), m); };
  const put = (m, x, y, z, ry, rx) => { m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, 0); return m; };
  function ground(c, size, reps, o) { const m = new T.Mesh(new T.Plane(size, size), new T.Physical({ map: tex(c, reps), roughness: 0.95, ...o })); m.rotation.x = -PI / 2; m.receiveShadow = true; return m; }
  const speckle = (base, cols, n, r0, r1, seed) => canvas(1024, 1024, (x, w, h) => { const R = rnd(seed || 7); x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { x.globalAlpha = 0.25 + R() * 0.6; x.fillStyle = cols[(R() * cols.length) | 0]; const r = r0 + R() * R() * (r1 - r0), a = R() * w, b = R() * h; for (const dx of [0, w, -w]) for (const dy of [0, h, -h]) { if (a + dx < -r || a + dx > w + r || b + dy < -r || b + dy > h + r) continue; x.beginPath(); x.ellipse(a + dx, b + dy, r, r * (0.5 + 0.5 * ((i * 7) % 10) / 10), i, 0, 7); x.fill(); } } x.globalAlpha = 1; });
  const tiles = (n, a, b, grout, seed) => canvas(1024, 1024, (x, w) => { const R = rnd(seed || 5), s = w / n; x.fillStyle = grout; x.fillRect(0, 0, w, w); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); x.fillStyle = `rgba(0,0,0,${R() * 0.07})`; x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); } });
  const sign = (w, h, bg, fg, lines, font) => canvas(w, h, (x) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach((l, i) => { x.font = font || `bold ${Math.round(h / (lines.length + 1.1))}px Arial, sans-serif`; x.fillText(l, w / 2, h * (i + 1) / (lines.length + 1), w * 0.94); }); });
  const soft = canvas(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 63); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });

  // ---------- hide the hospital room and stand the patient on the ground ----------
  function outOfHospital(b, o) {
    const R = b.room.R; R.children.forEach((c) => { if (c !== b.room.lamp) c.visible = false; });
    b.room.lamp.children.forEach((c) => { c.visible = false; }); if (b.arm) { b.scene.remove(b.arm); b.arm.geometry.dispose(); b.arm = null; }
    b.fx.noMirror = true; b.roof = 3.5; b.fog = o.fog == null ? 0 : o.fog; b.scene.environmentIntensity = o.env || 0.7;
    const L = b.lamp; L.color.set(o.sun || '#fff4e4'); L.intensity = o.power || 14; L.angle = o.angle || 1.0; L.penumbra = 1; L.distance = 0; L.position.set(...(o.from || [-1.2, 4, 0.9])); L.target.position.set(0, GY, -0.2); L.shadow.camera.far = 9;
    const g = new T.Group(); g.position.y = GY; b.scene.add(g); return g;
  }
  const add = (g, batch) => { const m = batch.build(); g.add(m); return m; };

  // ---------- 1. farmyard, with an overturned telehandler on both thighs ----------
  function farm(b) {
    const g = outOfHospital(b, { sun: '#fff2dc', power: 20, env: 0.9, from: [-1.5, 4.4, 1.2] }), Y = '#d98f1e', DK = '#23272b';
    const paint = mat('plastic', Y, { roughness: 0.55, bump: 0.5 }), dark = mat('plastic', DK, { bump: 1 }), steel = mat('steel', '#6d6a64'), tyre = mat('plastic', '#191a1b', { bump: 1.4 }), wood = mat('plastic', '#a5814f', { roughness: 0.9, bump: 1.2 });
    g.add(ground(speckle('#6b5b47', ['#57493a', '#7d6d57', '#8b7f6d', '#4a3f33', '#a39a88', '#b89a55'], 16000, 0.6, 4.2, 11), 22, 11));
    // sky, hedges and a field
    const sky = new T.Mesh(new T.Sphere(10.5, 40, 24), new T.Basic({ side: T.Double, map: tex(canvas(2048, 1024, (x, w, h) => { let q = x.createLinearGradient(0, 0, 0, h / 2); q.addColorStop(0, '#8fa3b5'); q.addColorStop(0.6, '#b9c4cc'); q.addColorStop(1, '#dcdcd4'); x.fillStyle = q; x.fillRect(0, 0, w, h / 2 + 4); x.fillStyle = '#6f7a4a'; x.fillRect(0, h / 2, w, h / 2); const R = rnd(21); for (let k = 0; k < 3; k++) { x.fillStyle = ['#8c9a94', '#5d6d58', '#3f4d37'][k]; for (let i = 0; i < w; i += 10) { const t = 10 + 16 * k * 0.6 + R() * (12 + k * 12) + 10 * Math.sin(i * 0.011 * (k + 1)); x.beginPath(); x.ellipse(i, h / 2 + 4, 13, t, 0, 0, 7); x.fill(); } } })) }));
    sky.position.y = 1; g.add(sky);
    // barn
    const q = new T.Batch(), clad = mat('plastic', '#5f6f63', { roughness: 0.85 }), roof = mat('plastic', '#7a4b38', { roughness: 0.9 }), ribs = [];
    q.add(clad, box(6, 3, 0.2, 0.01), at(-4.2, 1.5, -5.6)).add(roof, box(6.6, 0.12, 2.6, 0.02), at(-4.2, 3.3, -6.2, 0.28)).add(dark, box(2.1, 2.4, 0.06, 0.01), at(-3.2, 1.2, -5.47)); for (let i = 0; i < 40; i++) ribs.push(at(-7.1 + i * 0.15, 1.5, -5.49)); q.inst(clad, box(0.05, 3, 0.05, 0.01), ribs);
    // straw bales
    [[-1.2, 0.35, -4.3, 0.1], [-0.2, 0.35, -4.5, -0.1], [-0.75, 1.02, -4.4, 0.05]].forEach((p) => q.add(mat('cloth', '#c2a154', { bump: 1.4 }), box(0.95, 0.66, 0.6, 0.06), at(p[0], p[1], p[2], 0, p[3])));
    // ambulance parked behind: the monitor arm and the oxygen come from it
    const ax = 1.35, az = -3.25, white = mat('plastic', '#eef1ee', { bump: 0.2 });
    q.add(white, box(4.7, 2.05, 1.9, 0.09), at(ax, 1.42, az)).add(white, box(1.3, 1.25, 1.8, 0.16), at(ax + 2.75, 0.98, az)).add(dark, box(4.6, 0.2, 1.8, 0.03), at(ax, 0.36, az)).add(mat('plastic', '#12171c', { roughness: 0.2, bump: 0.1 }), box(1.0, 0.5, 0.03, 0.03), at(ax + 0.9, 1.95, az + 0.955)).add(dark, box(0.012, 1.8, 0.02, 0), at(ax - 0.05, 1.4, az + 0.95)).add(dark, box(0.012, 1.8, 0.02, 0), at(ax + 1.75, 1.4, az + 0.95));
    [ax - 1.5, ax + 2.6].forEach((x) => q.add(tyre, cyl(0.36, 0.26, 32), at(x, 0.36, az + 0.86, PI / 2)).add(steel, cyl(0.2, 0.28, 24), at(x, 0.36, az + 0.86, PI / 2)));
    const bat = canvas(1024, 256, (x, w, h) => { const s = w / 10; for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#1c7a46' : '#dbe23c'; x.fillRect(i * s, j * h / 2, s, h / 2); } });
    g.add(put(pic(4.6, 0.62, bat, { roughness: 0.35 }), ax, 1.0, az + 0.956), put(pic(1.7, 0.3, sign(700, 124, '#eef1ee', '#1c7a46', ['AMBULANCE']), {}), ax - 1.2, 1.95, az + 0.957));
    b.fx.blue = []; [-1.6, 1.9].forEach((x) => { const m = new T.Mesh(box(0.5, 0.12, 0.2, 0.03), new T.Basic({ color: '#2f6bff' })); m.position.set(ax + x, 2.5, az + 0.75); g.add(m); b.fx.blue.push(m); });
    // cones and a red kit bag where the drug trolley would be
    [[1.75, 0.5], [-1.15, 1.25], [1.2, 1.5]].forEach(([x, z]) => q.add(mat('plastic', '#e2571e'), cyl(0.03, 0.5, 24, 0.14), at(x, 0.27, z)).add(mat('plastic', '#f4f4ef'), cyl(0.07, 0.1, 24, 0.093), at(x, 0.3, z)).add(mat('plastic', '#e2571e'), box(0.34, 0.03, 0.34, 0.01), at(x, 0.015, z)));
    q.add(mat('cloth', '#b02a24', { bump: 0.8 }), box(0.62, 0.34, 0.42, 0.07), at(-2.05, 0.17, -1.45)).add(mat('plastic', '#e8edd8'), box(0.63, 0.04, 0.43, 0.01), at(-2.05, 0.2, -1.45));
    add(g, q);
    // the machine, built the right way up (front = +x) and then laid on its side
    const body = new T.Group(), m = new T.Batch(), glass = mat(null, '#9fc0cc', { transparent: true, opacity: 0.32, roughness: 0.08, side: T.Double, depthWrite: false });
    m.add(dark, box(2.7, 0.42, 0.9, 0.05), at(-2.9, 0.72, 0)).add(paint, box(1.5, 0.5, 0.55, 0.08), at(-2.75, 1.18, 0.55)).add(paint, box(0.5, 0.75, 1.3, 0.09), at(-4.1, 0.95, 0)).add(paint, box(1.2, 0.22, 0.8, 0.05), at(-2.8, 1.0, -0.5)).add(paint, box(1.16, 0.07, 0.86, 0.03), at(-2.8, 2.22, -0.5));
    [[-3.34, -0.88], [-2.26, -0.88], [-3.34, -0.12], [-2.26, -0.12]].forEach(([x, z]) => m.add(dark, box(0.06, 1.2, 0.06, 0.01), at(x, 1.62, z)));
    m.add(glass, box(1.02, 1.05, 0.012, 0), at(-2.8, 1.65, -0.9)).add(glass, box(0.012, 1.05, 0.7, 0), at(-2.25, 1.65, -0.5)).add(mat('leather', '#22262b'), box(0.42, 0.5, 0.42, 0.06), at(-3.0, 1.35, -0.5));
    const lugs = []; [-3.65, -2.05].forEach((x) => [-0.84, 0.84].forEach((z) => { m.add(tyre, cyl(0.5, 0.36, 40), at(x, 0.5, z, PI / 2)).add(paint, cyl(0.27, 0.37, 28), at(x, 0.5, z, PI / 2)).add(dark, cyl(0.08, 0.39, 16), at(x, 0.5, z, PI / 2)); for (let i = 0; i < 18; i++) lugs.push(at(x + Math.cos(i / 18 * 2 * PI) * 0.5, 0.5 + Math.sin(i / 18 * 2 * PI) * 0.5, z + (i & 1 ? 0.09 : -0.09), 0, 0, i / 18 * 2 * PI)); })); m.inst(tyre, box(0.06, 0.07, 0.2, 0.01), lugs);
    body.rotation.x = PI / 2; body.position.set(0, 1.04, -1.2); const plain = () => { if (!b.dead) body.add(m.build()); };
    model(b, 'telehandler').then((d) => { if (b.dead) return; const t = build(d); t.scale.setScalar(2.7); t.rotation.y = PI; t.position.set(-2.55, 1.03, 0); body.add(t); b.g.r.shadowMap.needsUpdate = true; }).catch((e) => { console.warn('Telehandler:', e.message); plain(); });
    // boom and bucket: these are what pin him
    const boom = new T.Group(), k = new T.Batch(); // origin = rear pivot
    k.add(paint, box(2.5, 0.28, 0.3, 0.03), at(1.25, 0, 0)).add(steel, box(1.3, 0.21, 0.23, 0.02), at(2.85, 0, 0)).add(steel, rod([0.6, -0.02, 0.24], [2.3, -0.05, 0.2], 0.035)).add(dark, rod([0.3, -0.02, 0.24], [1.2, -0.03, 0.22], 0.055));
    add(boom, k); const bk = new T.Group(), u = new T.Batch(), rust = mat('steel', '#7d6a55');
    u.add(rust, box(0.94, 0.1, 0.5, 0.012), at(0, 0.035, 0)).add(rust, box(0.94, 0.12, 0.035, 0.01), at(0, 0.06, -0.24)).add(rust, box(0.035, 0.24, 0.5, 0.01), at(-0.46, 0.12, 0)).add(rust, box(0.035, 0.18, 0.5, 0.01), at(0.46, 0.09, 0)).add(steel, box(0.98, 0.05, 0.07, 0.01), at(0, 0.0, 0.26)).add(paint, box(0.12, 0.24, 0.36, 0.02), at(-0.54, 0.13, 0)).add(paint, box(0.96, 0.05, 0.06, 0.012), at(0, 0.13, -0.24)).add(paint, box(0.96, 0.02, 0.1, 0.006), at(0, 0.09, 0.02));
    add(bk, u); boom.add(bk); boom.position.set(-3.95, 0.92, 0);
    const rig = new T.Group(); rig.add(body, boom); g.add(rig);
    // timber blocks and rescue air bags that lift it
    const c = new T.Batch(); [[-0.72, 2], [0.72, 2]].forEach(([x, n]) => { for (let i = 0; i < n; i++) for (let j = -1; j < 2; j += 2) c.add(wood, box(i & 1 ? 0.09 : 0.42, 0.075, i & 1 ? 0.42 : 0.09, 0.008), at(x + (i & 1 ? j * 0.13 : 0), 0.04 + i * 0.076, i & 1 ? 0 : j * 0.13)); });
    const blocks = add(new T.Group(), c); rig.add(blocks);
    const bags = [-0.72, 0.72].map((x) => { const s = new T.Mesh(box(0.36, 0.1, 0.36, 0.045), mat('leather', '#1b1d20')); s.position.set(x, 0.2, 0); s.castShadow = true; rig.add(s); const y = new T.Mesh(box(0.3, 0.012, 0.05, 0.004), mat('plastic', '#e8d21d')); y.position.set(x, 0.252, 0); rig.add(y); return [s, y]; });
    b.fx.view = { bed: { az: 0.2, el: 0.8, d: 2.95, t: [0.16, 1.06, -0.45] }, legs: { az: 0.5, el: 0.62, d: 2.5, t: [0, 0.95, 0.1] } }; b.fx.clothes = ['#2d4258', '#263a4f']; b.fx.sheet = '#2d4258'; b.fx.pillow = '#3a3f38';
    let boots = null, h0 = 0.178, lift = b.eng.flags.released ? 1 : 0, back = lift; const pose = () => {
      const L = sm(0, 1, lift), R = sm(0, 1, back), h = h0 + 0.42 * L; // underside of the bucket
      const a = Math.atan2(h + 0.12 - 0.92, 3.42); boom.rotation.z = a; bk.position.set(3.95, 0, 0); bk.rotation.z = -a; bk.position.y = (h - 0.92 - Math.sin(a) * 3.95) / Math.cos(a);
      bags.forEach(([s, y]) => { s.scale.y = Math.max(0.6, (h0 - 0.155) * 10) + 3 * L; s.position.y = 0.155 + 0.05 * s.scale.y; y.position.y = s.position.y + 0.052 * s.scale.y; }); rig.position.x = -1.75 * R;
    }; pose();
    return { body(bd) { rig.position.z = PZ + bd.lm.hipL.z * 0.36 + bd.lm.knL.z * 0.64; h0 = 0.12; const zz = rig.position.z - PZ; [bd.src, bd.gP].forEach((a) => { for (let i = 0; a && i < a.length; i += 3) if (Math.abs(a[i + 2] - zz) < 0.26) h0 = Math.max(h0, a[i + 1] + 0.012); }); h0 = clamp(h0 - 0.06, 0.12, 0.18); pose(); if (boots) { b.P.remove(boots); } boots = new T.Group(); const w = new T.Batch(), gr = mat('leather', '#2f4632', { roughness: 0.5 }); ['L', 'R'].forEach((k) => { const n = bd.lm['kn' + k], a = bd.lm['an' + k], s = k === 'L' ? 1 : -1, t = n.clone().lerp(a, 0.3), e = a.clone().lerp(n, -0.02); w.add(gr, rod([t.x, t.y, t.z], [e.x, e.y, e.z], 0.072, 24)).add(gr, new T.Sphere(0.062, 24, 16), at(e.x + s * 0.02, e.y + 0.05, e.z + 0.045, 0.25, 0, -s * 0.35, [0.85, 2.1, 0.85])).add(mat('plastic', '#1c241d'), box(0.1, 0.26, 0.022, 0.01), at(e.x + s * 0.035, e.y + 0.06, e.z + 0.1, 0.2, 0, -s * 0.35)); }); boots.add(w.build()); b.P.add(boots); },
      step(dt) { const f = b.eng.flags; if (f.released && back < 1) { lift = Math.min(1, lift + (b.still ? 1 : dt / 3)); if (lift >= 1) back = Math.min(1, back + (b.still ? 1 : dt / 4)); pose(); b.g.r.shadowMap.needsUpdate = true; }
        b.fx.blue.forEach((x, i) => { const on = b.still || Math.sin(b.time * 5 + i * 2.6) > 0; x.material.color.setRGB(on ? 0.35 : 0.05, on ? 0.8 : 0.12, on ? 3.2 : 0.4); }); body.visible = !(b.cam.position.x < -1.35 && b.cam.position.z < 1.5 && b.cam.position.z > -1.4 && b.cam.position.y < GY + 2.2 && back < 0.5); } };
  }

  // ---------- 2. supermarket floor ----------
  function shop(b) {
    const g = outOfHospital(b, { sun: '#f4f8ff', power: 13, env: 0.7, from: [0.3, 4.2, 0.6] }), w = mat('plastic', '#e8ebed'), dk = mat('plastic', '#2b3138'), R = rnd(33), q = new T.Batch();
    g.add(ground(tiles(4, '#dcd9d0', '#d3d0c6', '#b9b5aa'), 16, 6.5, { roughness: 0.32 }));
    // shelves of (invented) groceries along the back and the left
    const boxes = [], bc = [], cans = [], cc = [], cols = ['#c8452f', '#e2b23a', '#3b7fb8', '#4f9a55', '#8a4f9e', '#e9e4d8', '#d97a35', '#2f5d73', '#b94a72'];
    const shelf = (X, Z, ry, len) => { const c = Math.cos(ry), s = Math.sin(ry), W = (x, y, z, a) => at(X + x * c + z * s, y, Z - x * s + z * c, 0, ry + (a || 0)); q.add(w, box(len, 2, 0.05, 0.01), W(0, 1, -0.22)).add(w, box(len, 0.12, 0.5, 0.01), W(0, 0.06, 0)); [-len / 2, 0, len / 2].forEach((x) => q.add(w, box(0.04, 2, 0.46, 0.008), W(x, 1, 0)));
      for (let i = 0; i < 4; i++) { const y = 0.14 + i * 0.47; q.add(w, box(len, 0.03, 0.46, 0.006), W(0, y, 0)).add(mat('plastic', i % 2 ? '#f2cf3a' : '#f7f7f4'), box(len, 0.045, 0.012, 0.002), W(0, y - 0.004, 0.236)); let x = -len / 2 + 0.08, col = 0, run = 0; while (x < len / 2 - 0.08) { if (run-- <= 0) { run = 3 + (R() * 5 | 0); col = (R() * cols.length) | 0; } if ((i + col) % 3 === 0) { cans.push(W(x, y + 0.085, 0.12)); cc.push(cols[col]); cans.push(W(x, y + 0.225, 0.12)); cc.push(cols[col]); x += 0.105; } else { const h = 0.7 + ((col * 7) % 5) * 0.13; const mm = W(x + 0.03, y + 0.016 + 0.15 * h, 0.1, (R() - 0.5) * 0.12); mm.multiply(at(0, 0, 0, 0, 0, 0, [1, h, 1])); boxes.push(mm); bc.push(cols[col]); x += 0.165; } } } };
    shelf(-0.6, -2.7, 0, 5.2); shelf(-2.75, 0.4, PI / 2, 4); q.inst(mat('plastic', '#ffffff', { bump: 0.2 }), box(0.14, 0.3, 0.2, 0.008), boxes, bc).inst(mat('plastic', '#ffffff', { roughness: 0.35, bump: 0.2 }), cyl(0.045, 0.135, 20), cans, cc);
    // checkout
    q.add(w, box(0.7, 0.82, 2.7, 0.04), at(1.75, 0.41, -0.5)).add(dk, box(0.5, 0.03, 1.8, 0.01), at(1.72, 0.835, -0.2)).add(mat('steel', '#c9d0d6'), box(0.72, 0.04, 0.12, 0.01), at(1.75, 0.835, -1.2)).add(dk, box(0.3, 0.24, 0.05, 0.02), at(1.75, 1.2, -1.55, -0.2, -0.5)).add(dk, rod([1.75, 0.82, -1.6], [1.75, 1.15, -1.58], 0.02)).add(w, rod([2.05, 0, -1.8], [2.05, 2.1, -1.8], 0.03));
    g.add(put(lit(0.62, 0.3, sign(512, 248, '#1f6f4a', '#ffffff', ['Checkout 4']), 1.3), 1.9, 2.0, -1.76, -0.25));
    [[0.0, 0.93, 0.35], [-0.12, 0.96, -0.1], [0.1, 0.9, -0.4]].forEach(([x, y, z], i) => q.add(mat('plastic', cols[i * 2]), box(0.12, 0.17, 0.09, 0.008), at(1.72 + x, y, z, 0, i)));
    // dropped shopping and basket
    const wire = mat('plastic', '#b8322c'), bx = -0.95, bz = 0.35; q.add(wire, box(0.03, 0.3, 0.46, 0.01), at(bx, 0.15, bz, 0, 0.5)).add(wire, box(0.24, 0.3, 0.02, 0.008), at(bx + 0.2, 0.15, bz + 0.13, 0, 0.5)).add(wire, box(0.24, 0.3, 0.02, 0.008), at(bx - 0.02, 0.15, bz - 0.27, 0, 0.5)).add(wire, box(0.24, 0.02, 0.46, 0.008), at(bx + 0.1, 0.012, bz - 0.06, 0, 0.5)).add(wire, box(0.24, 0.02, 0.46, 0.008), at(bx + 0.1, 0.3, bz - 0.06, 0, 0.5));
    [[-0.6, -0.1], [-0.72, 0.62], [-0.5, 0.33], [0.62, 0.55], [-0.86, -0.35]].forEach(([x, z]) => q.add(mat('leather', '#e07f1c'), new T.Sphere(0.038, 20, 14), at(x, 0.038, z)));
    q.add(mat('plastic', '#eef3f8'), box(0.09, 0.09, 0.2, 0.012), at(-0.62, 0.045, 0.1, 0, 0.9)).add(mat('plastic', '#3b7fb8'), box(0.092, 0.092, 0.06, 0.012), at(-0.62, 0.045, 0.1, 0, 0.9)).add(mat('plastic', '#c8452f', { roughness: 0.35 }), cyl(0.04, 0.11, 22), at(0.7, 0.04, 0.25, PI / 2, 0.6)).add(mat('cloth', '#b98849', { bump: 1.2 }), box(0.12, 0.09, 0.26, 0.04), at(-0.52, 0.045, 0.75, 0, -0.5));
    add(g, q);
    const phone = new T.Group(), pb = new T.Batch(); pb.add(dk, box(0.078, 0.01, 0.16, 0.005), at(0, 0.006, 0)); add(phone, pb); phone.add(put(lit(0.068, 0.145, canvas(136, 290, (x) => { x.fillStyle = '#12351f'; x.fillRect(0, 0, 136, 290); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 44px Arial'; x.fillText('999', 68, 90); x.font = '20px Arial'; x.fillText('On speaker', 68, 130); x.fillStyle = '#e23b33'; x.beginPath(); x.arc(68, 225, 26, 0, 7); x.fill(); }), 1.5), 0, 0.0125, 0, 0, -PI / 2)); phone.position.set(-0.45, 0, -0.62); phone.rotation.y = 0.5; phone.visible = false; g.add(phone);
    const aed = new T.Group(), a = new T.Batch(); a.add(mat('plastic', '#e9c21f'), box(0.3, 0.1, 0.26, 0.035), at(0, 0.05, 0)).add(dk, box(0.24, 0.012, 0.2, 0.01), at(0, 0.102, 0)).add(mat('plastic', '#eef1f3'), box(0.1, 0.012, 0.06, 0.004), at(-0.05, 0.108, -0.04)); add(aed, a); aed.add(put(pic(0.16, 0.06, sign(256, 96, '#1d8a4b', '#fff', ['AED']), {}), 0, 0.05, 0.1315)); const shock = new T.Mesh(cyl(0.022, 0.012, 24), new T.Basic({ color: '#ff7a1a' })); shock.position.set(0.05, 0.11, 0.04); aed.add(shock); aed.position.set(0.62, 0, -0.42); aed.rotation.y = -0.4; aed.visible = false; g.add(aed);
    let pads = null, wires = null; b.fx.sheet = '#34425a'; b.fx.pillow = '#4a3f36'; b.fx.view = { bed: { az: 0.12, el: 0.5, d: 2.75, t: [0.1, 1.05, -0.45] } };
    return { body() { if (pads) { b.P.remove(pads); pads = null; } }, step() { const f = b.eng.flags; phone.visible = !!f.called; aed.visible = !!f.aedHere; const ready = f.advise && b.eng.p.rhythm === 'vf' && b.eng.p.arrested; shock.material.color.setRGB(ready ? 2.4 + (b.still ? 0 : 1.2 * Math.sin(b.time * 6)) : 0.45, ready ? 0.8 : 0.16, 0.05);
      if (f.aedOn && !pads && b.body) { const bd = b.body, c = bd.lm.clavL.z, p = new T.Batch(); pads = new T.Group(); [[-0.085, 0.085], [0.135, 0.25]].forEach(([x, z], i) => { const s = bd.surf(x, c + z, 0.02), t = i ? -0.75 : 0.12; p.add(mat('plastic', '#f4f6f7'), box(0.095, 0.004, 0.125, 0.0015), at(s.x, s.y + 0.006, s.z, 0, 0, t)).add(mat('plastic', '#3f86c6'), box(0.06, 0.005, 0.08, 0.0015), at(s.x, s.y + 0.0075, s.z, 0, 0, t)).add(dk, tube([V(s.x, s.y + 0.01, s.z), V(s.x + 0.08, s.y + 0.04, s.z - 0.03), V(0.36, 0.03, s.z - 0.04 + i * 0.05), V(0.56, 0.05, -0.42 - PZ + i * 0.03)], 0.003, 40, 6)); }); pads.add(p.build()); b.P.add(pads); } } };
  }

  // ---------- 3. bathroom floor, home birth ----------
  function bathroom(b) {
    const g = outOfHospital(b, { sun: '#ffe9cc', power: 11, env: 0.6, from: [0.5, 3.2, 0.8] }), q = new T.Batch(), cer = mat('plastic', '#f4f5f3', { roughness: 0.18, bump: 0.05 }), ch = mat('steel', '#d5dadd');
    g.add(ground(tiles(8, '#8f9da3', '#9fabb0', '#d9dcda', 3), 10, 5, { roughness: 0.4 }));
    const wt = tiles(10, '#e6efee', '#e1ebea', '#c2cccb', 9), wall = (W, x, z, ry) => { const m = new T.Mesh(new T.Plane(W, 2.4), new T.Physical({ map: tex(wt, W / 1.3, 2.4 / 1.3), roughness: 0.28 })); m.position.set(x, 1.2, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m); };
    wall(5, 0, -1.95, 0); wall(5, -2.1, 0.4, PI / 2); wall(5, 2.1, 0.4, -PI / 2);
    // bath with a shower curtain, toilet, basin, radiator, mat and towels
    q.add(cer, box(1.75, 0.55, 0.06, 0.025), at(-0.95, 0.275, -1.12)).add(cer, box(1.75, 0.55, 0.06, 0.025), at(-0.95, 0.275, -1.86)).add(cer, box(0.07, 0.55, 0.74, 0.03), at(-1.8, 0.275, -1.49)).add(cer, box(0.07, 0.55, 0.74, 0.03), at(-0.1, 0.275, -1.49)).add(cer, box(1.7, 0.05, 0.7, 0.01), at(-0.95, 0.16, -1.49)).add(ch, rod([-1.68, 0.55, -1.49], [-1.68, 0.72, -1.49], 0.018)).add(ch, rod([-1.68, 0.71, -1.49], [-1.52, 0.69, -1.49], 0.015));
    q.add(cer, cyl(0.2, 0.07, 40), at(1.45, 0.41, -1.35, 0, 0, 0, [0.92, 1, 1.2])).add(cer, cyl(0.17, 0.38, 36, 0.11), at(1.45, 0.19, -1.4)).add(mat('plastic', '#f8f8f6', { roughness: 0.25 }), cyl(0.205, 0.025, 40), at(1.45, 0.455, -1.35, 0, 0, 0, [0.92, 1, 1.2])).add(cer, box(0.44, 0.38, 0.2, 0.03), at(1.45, 0.66, -1.8)).add(ch, cyl(0.025, 0.012, 20), at(1.45, 0.856, -1.8));
    q.add(cer, box(0.5, 0.15, 0.4, 0.06), at(0.45, 0.82, -1.7)).add(cer, cyl(0.09, 0.75, 28, 0.12), at(0.45, 0.37, -1.72)).add(ch, rod([0.45, 0.89, -1.84], [0.45, 1.02, -1.8], 0.014)).add(ch, rod([0.45, 1.02, -1.8], [0.45, 1.0, -1.68], 0.012));
    const fins = []; for (let i = 0; i < 14; i++) fins.push(at(2.03, 0.45, -0.4 + i * 0.07)); q.inst(mat('plastic', '#f2f2ee'), box(0.07, 0.58, 0.05, 0.02), fins);
    q.add(mat('cloth', '#5d7f8f', { bump: 1.6 }), box(0.95, 0.022, 0.7, 0.01), at(0.05, 0.006, -0.62)).add(mat('cloth', '#d8a7a0', { bump: 1.6 }), box(0.3, 0.09, 0.2, 0.04), at(0.75, 0.045, -0.75, 0, 0.6)).add(mat('cloth', '#f0ede4', { bump: 1.6 }), box(0.28, 0.07, 0.22, 0.03), at(0.73, 0.125, -0.74, 0, 0.45)).add(mat('cloth', '#2b6b4f', { bump: 0.8 }), box(0.46, 0.28, 0.3, 0.07), at(-0.75, 0.14, -0.55, 0, 0.35)).add(mat('plastic', '#e8edd8'), box(0.47, 0.035, 0.31, 0.01), at(-0.75, 0.17, -0.55, 0, 0.35));
    add(g, q); const mir = put(lit(0.55, 0.7, canvas(64, 80, (x) => { const s = x.createLinearGradient(0, 0, 64, 80); s.addColorStop(0, '#b9c9cc'); s.addColorStop(1, '#7f9296'); x.fillStyle = s; x.fillRect(0, 0, 64, 80); }), 0.8), 0.45, 1.5, -1.94); g.add(mir);
    const mo = new T.Group(), mb = new T.Batch(), W = 0.36, Hh = W / b.mon.aspect; mb.add(mat('plastic', '#2a313b'), box(W + 0.05, Hh + 0.06, 0.12, 0.02), at(0, Hh / 2 + 0.03, -0.065)).add(mat('plastic', '#e2571e'), box(0.2, 0.025, 0.05, 0.01), at(0, Hh + 0.1, -0.07)).add(mat('plastic', '#e2571e'), box(0.025, 0.05, 0.05, 0.008), at(-0.09, Hh + 0.075, -0.07)).add(mat('plastic', '#e2571e'), box(0.025, 0.05, 0.05, 0.008), at(0.09, Hh + 0.075, -0.07)); add(mo, mb); mo.add(put(new T.Mesh(new T.Plane(W, Hh), b.mon.mat), 0, Hh / 2 + 0.03, -0.002)); mo.position.set(0.56, 0, -1.02); mo.rotation.set(-0.12, -0.32, 0); g.add(mo);
    let probe = null; b.fx.bare = true; b.fx.pillow = '#d9c7b0'; b.fx.view = { bed: { az: 0.1, el: 0.6, d: 1.85, t: [0.14, 1.02, -0.72] } };
    return { body(bd) { if (probe) b.P.remove(probe); const w = bd.lm.wrR, e = w.clone().lerp(bd.lm.elR, 0.12), p = new T.Batch(false); probe = new T.Group(); p.add(mat('cloth', '#f3f4f2'), new T.Sphere(0.0145, 18, 12), at(e.x, e.y, e.z, 0, 0, 0, [1.15, 1.1, 0.8])).add(glow('#ff2a1c', 3), new T.Sphere(0.003, 8, 6), at(e.x, e.y + 0.0155, e.z)).add(mat('plastic', '#4b5560'), tube([V(e.x, e.y, e.z), V(e.x - 0.08, 0.014, e.z - 0.03), V(-0.24, 0.012, 0.02), V(0, 0.012, -0.16), V(0.3, 0.012, -0.12), V(0.5, 0.06, -0.12)], 0.0022, 70, 6)); probe.add(p.build()); b.P.add(probe); } };
  }

  // ---------- 4. waiting room (infant choking) ----------
  function waiting(b) {
    const g = outOfHospital(b, { sun: '#f6f9ff', power: 12, env: 0.65, from: [0.3, 3.6, 0.8] }), q = new T.Batch(), st = mat('steel', '#c9d0d6'), seat = mat('plastic', '#2f7f9c', { roughness: 0.5 });
    g.add(ground(speckle('#a9b1b3', ['#98a1a4', '#bcc3c4', '#8c979b', '#c9cdcb'], 5000, 1, 5, 3), 14, 6, { roughness: 0.45 })); q.add(mat('paint', '#cfd9da'), box(9, 2.6, 0.1, 0), at(0, 1.3, -2.35)).add(mat('paint', '#7da7b3'), box(9, 0.9, 0.02, 0), at(0, 0.45, -2.29));
    for (let i = 0; i < 6; i++) { const x = -1.9 + i * 0.56 + (i > 2 ? 0.35 : 0); q.add(seat, box(0.48, 0.045, 0.44, 0.02), at(x, 0.44, -1.95)).add(seat, box(0.48, 0.44, 0.04, 0.02), at(x, 0.7, -2.17, -0.12)); [-0.18, 0.18].forEach((d) => q.add(st, rod([x + d, 0, -1.8], [x + d, 0.42, -1.86], 0.012)).add(st, rod([x + d, 0, -2.14], [x + d, 0.42, -2.08], 0.012))); }
    // play mat, blocks and the buggy
    ['#e2b23a', '#4f9a55', '#c8452f', '#3b7fb8'].forEach((c, i) => q.add(mat('cloth', c, { bump: 0.9 }), box(0.56, 0.016, 0.56, 0.006), at(-0.28 + (i % 2) * 0.565, 0.0, -0.9 + (i >> 1) * 0.565))); [['#c8452f', -0.72, -0.2], ['#3b7fb8', -0.8, -0.1], ['#4f9a55', -0.74, 0.02]].forEach(([c, x, z], i) => q.add(mat('plastic', c), box(0.075, 0.075, 0.075, 0.008), at(x, 0.038, z, 0, i)));
    const bx = -0.95, bz = -1.15, fr = mat('plastic', '#2b3138'); [[-0.2, 0.25], [0.2, 0.25], [-0.2, -0.25], [0.2, -0.25]].forEach(([x, z]) => q.add(fr, cyl(0.09, 0.04, 28), at(bx + x, 0.09, bz + z, 0, 0, PI / 2))); [-0.18, 0.18].forEach((x) => q.add(fr, rod([bx + x, 0.09, bz + 0.25], [bx + x, 0.98, bz - 0.35], 0.013)).add(fr, rod([bx + x, 0.09, bz - 0.25], [bx + x, 0.55, bz + 0.1], 0.013))); q.add(fr, rod([bx - 0.18, 0.98, bz - 0.35], [bx + 0.18, 0.98, bz - 0.35], 0.016)).add(mat('cloth', '#6a4f86', { bump: 1 }), box(0.34, 0.06, 0.32, 0.03), at(bx, 0.42, bz + 0.04, -0.15)).add(mat('cloth', '#6a4f86', { bump: 1 }), box(0.34, 0.46, 0.05, 0.025), at(bx, 0.64, bz - 0.15, -0.4));
    add(g, q); g.add(put(pic(1.0, 0.3, sign(600, 180, '#1f5f9e', '#fff', ['Emergency Department', 'Waiting Room']), {}), -1.1, 1.75, -2.29)); b.fx.pillow = '#f1e2b8'; b.fx.view = { bed: { az: 0.08, el: 0.5, d: 2.5, t: [0.22, 1.16, -0.75] } }; return {};
  }

  // ---------- 5. ward: a window, a locker, a chair, and lunch for the patient who is choking ----------
  function ward(b) {
    const g = new T.Group(), q = new T.Batch(); b.scene.add(g); const w = mat('plastic', '#eef1f2'), wood = mat('plastic', '#b08a5c', { bump: 0.7 });
    g.add(put(lit(1.9, 0.72, canvas(512, 200, (x) => { const s = x.createLinearGradient(0, 0, 0, 200); s.addColorStop(0, '#9db8cf'); s.addColorStop(1, '#dfe6e6'); x.fillStyle = s; x.fillRect(0, 0, 512, 200); x.fillStyle = '#7f8f86'; for (let i = 0; i < 40; i++) { x.beginPath(); x.ellipse(i * 14, 196, 16, 20 + 14 * Math.sin(i * 1.3), 0, 0, 7); x.fill(); } }), 1.15), -0.1, 2.12, -2.19)); q.add(w, box(2.0, 0.05, 0.08, 0.01), at(-0.1, 2.5, -2.18)).add(w, box(2.0, 0.05, 0.12, 0.01), at(-0.1, 1.74, -2.16)); [-1.08, -0.42, 0.24, 0.88].forEach((x) => q.add(w, box(0.045, 0.76, 0.06, 0.01), at(x, 2.12, -2.18)));
    if (b.scn.id !== 'paed-nls') { q.add(wood, box(0.44, 0.72, 0.42, 0.015), at(0.98, 0.36, -1.88)).add(w, box(0.46, 0.03, 0.44, 0.01), at(0.98, 0.735, -1.88)).add(mat(null, '#bfe0ee', { transparent: true, opacity: 0.5, roughness: 0.08 }), cyl(0.055, 0.2, 24), at(0.88, 0.85, -1.85)).add(mat('plastic', '#3f86c6'), cyl(0.057, 0.02, 24), at(0.88, 0.955, -1.85)).add(mat('plastic', '#e8a13a'), box(0.15, 0.03, 0.11, 0.004), at(1.08, 0.766, -1.84, 0, 0.3)); }
    add(g, q); if (b.scn.id !== 'em-choking-adult') return {};
    const tb = new T.Group(), t = new T.Batch(), x = 0.82, z = -0.2; t.add(wood, box(0.42, 0.03, 0.72, 0.012), at(x, 1.0, z)).add(mat('steel', '#c9d0d6'), rod([x + 0.16, 0.06, z], [x + 0.16, 0.99, z], 0.022)).add(mat('plastic', '#8f9aa5'), box(0.5, 0.04, 0.05, 0.01), at(x - 0.05, 0.05, z - 0.25)).add(mat('plastic', '#8f9aa5'), box(0.5, 0.04, 0.05, 0.01), at(x - 0.05, 0.05, z + 0.25)).add(mat('plastic', '#8f9aa5'), box(0.05, 0.04, 0.55, 0.01), at(x + 0.16, 0.05, z));
    t.add(mat('plastic', '#d8dfe3'), box(0.32, 0.014, 0.44, 0.006), at(x - 0.02, 1.023, z)).add(mat('plastic', '#ffffff', { roughness: 0.2 }), cyl(0.115, 0.014, 40, 0.08), at(x - 0.03, 1.038, z + 0.04)).add(mat('cloth', '#a9683a', { bump: 1.5 }), box(0.08, 0.026, 0.06, 0.012), at(x - 0.06, 1.056, z + 0.02, 0, 0.4)).add(mat('cloth', '#e6cf86', { bump: 1 }), new T.Sphere(0.032, 16, 12), at(x + 0.01, 1.056, z + 0.03)).add(mat('plastic', '#5b9a45'), new T.Sphere(0.022, 14, 10), at(x - 0.03, 1.054, z + 0.095)).add(mat('plastic', '#e8eef2'), cyl(0.032, 0.09, 24, 0.026), at(x + 0.06, 1.075, z - 0.15)).add(mat('steel', '#d5dadd'), box(0.012, 0.004, 0.17, 0.001), at(x - 0.165, 1.034, z + 0.05)); add(tb, t); g.add(tb);
    return { step() { tb.visible = !(b.st && b.st.pads); } };
  }

  // ---------- 6. smoke and flames ----------
  function puffs(b, n, o) {
    const t = tex(soft), list = [], g = new T.Group(); b.scene.add(g); const geo = new T.Plane(1, 1);
    for (let i = 0; i < n; i++) { const m = new T.Mesh(geo, new T.Basic({ map: t, transparent: true, depthWrite: false, opacity: 0, color: o.color || '#8a8d90' })); if (o.glow) m.material.blending = 2; m.renderOrder = 5; m.frustumCulled = false; g.add(m); list.push({ m, k: i / n, r: Math.random() * 6.28, j: Math.random() }); }
    return { g, list, each(fn) { list.forEach((p) => { fn(p); p.m.quaternion.copy(b.cam.quaternion); if (p.spin) p.m.rotateZ(p.spin); }); } };
  }
  function fire(b) {
    const fl = puffs(b, 22, { glow: true, color: '#ff8a2a' }), sk = puffs(b, 14, { color: '#4d4a48' }), li = new T.PointLight('#ff8a35', 0, 3, 1.6); b.scene.add(li); let k = 1, s = 0.6;
    return { step(dt) { const f = b.eng.flags, tm = b.still ? 1.3 : b.time, bd = b.body, c = V(0.13, PY + 0.13, PZ + (bd ? bd.lm.clavL.z + 0.09 : 0.4)); if (f.drapesOff) c.set(0.85, 0.06, 0.1); const goal = f.fire ? (f.o2on ? 1 : 0.5) : 0; k += (goal - k) * Math.min(1, dt * 1.5); s += ((f.fire ? 0.6 : 0.12) - s) * Math.min(1, dt * 0.3); li.position.set(c.x, c.y + 0.25, c.z); li.intensity = k * (1.1 + (b.still ? 0 : 0.2 * Math.sin(tm * 17) + 0.16 * Math.sin(tm * 29))); fl.g.visible = k > 0.03;
      fl.each((p) => { const q = (p.k + tm * (0.9 + p.j * 0.5)) % 1; p.m.position.set(c.x + Math.sin(p.r * 3) * 0.13 * (1 - q * 0.6), c.y + q * (0.2 + 0.22 * p.j) * (0.4 + 0.6 * k), c.z + Math.cos(p.r * 5) * 0.08); const z = (0.12 - 0.085 * q) * (0.4 + 0.6 * k); p.m.scale.set(z * 0.75, z * 1.7, 1); p.m.material.opacity = k * 0.42 * Math.min(1, q * 6) * (1 - q); p.m.material.color.setRGB(2.4, 1.25 - 0.8 * q, 0.35 - 0.3 * q); });
      sk.each((p) => { const q = (p.k + tm * 0.13) % 1; p.m.position.set(c.x + Math.sin(p.r + q * 2) * (0.1 + q * 0.4), c.y + 0.25 + q * 1.5, c.z + Math.cos(p.r) * 0.15 - q * 0.2); p.m.scale.setScalar(0.25 + q * 0.95); p.spin = p.r + tm * 0.15; p.m.material.opacity = s * 0.5 * Math.min(1, q * 5) * (1 - q); }); } };
  }
  function smoke(b) {
    const sk = puffs(b, 30, { color: '#7c7f82' }); let s = 0; const g = new T.Group(); b.scene.add(g); const lamp = new T.Mesh(cyl(0.06, 0.08, 24), new T.Basic({ color: '#ff2a1c' })); lamp.position.set(-1.35, 2.35, -2.15); g.add(lamp); g.add(put(lit(0.62, 0.22, sign(512, 180, '#0f8a4c', '#fff', ['Fire exit  →']), 1.7), -1.75, 2.12, -2.18));
    return { step(dt) { const f = b.eng.flags, tm = b.still ? 2 : b.time, goal = f.evacuated ? 0 : clamp(0.12 + (f.smoke || 0) / 150, 0, 1); s += (goal - s) * Math.min(1, dt * 0.8); lamp.material.color.setRGB(f.evacuated ? 0.3 : 1.6 + (b.still ? 0 : 1.4 * Math.sin(tm * 5)), 0.1, 0.07);
      sk.each((p) => { const low = 2.5 - 1.5 * s; p.m.position.set(-2.4 + 4.8 * ((p.k * 7 + p.j + tm * 0.012) % 1), low + (2.65 - low) * p.j + 0.05 * Math.sin(tm * 0.4 + p.r), -2.05 + 0.95 * ((p.k * 3.7) % 1)); p.m.scale.setScalar(1.3 + 0.8 * p.j); p.spin = p.r + tm * 0.04; p.m.material.opacity = 0.62 * s * (0.5 + 0.5 * p.j); }); } };
  }
  function powerCut(b) {
    b.room.R.traverse((m) => { if (m.isMesh && m.material.isMeshBasicMaterial) m.visible = false; }); const e0 = b.scene.environmentIntensity, l0 = b.lamp.intensity, em = new T.PointLight('#bfe6c8', 0.5, 5, 1.6); em.position.set(-1.7, 2.2, -1.7); b.scene.add(em, put(lit(0.5, 0.19, sign(512, 190, '#0f8a4c', '#fff', ['Exit']), 1.5), -1.75, 2.12, -2.18)); let k = -1; const lights = []; b.scene.traverse((o) => { if (o.isDirectionalLight) lights.push([o, o.intensity]); });
    return { step(dt) { const on = b.eng.flags.light ? 1 : 0; k = k < 0 ? on : k + (on - k) * Math.min(1, dt * 3); b.scene.environmentIntensity = e0 * (0.2 + 0.08 * k); lights.forEach(([l, i]) => { l.intensity = i * 0.18; }); b.lamp.angle = 0.4; b.lamp.intensity = l0 * (0.05 + 0.75 * k); b.lamp.color.set('#eaf2ff'); } };
  }
  const PLACES = { 'em-crush': farm, 'em-community-bls': shop, 'neo-oh-nls': bathroom, 'paed-choking': waiting, 'an-qrh-fire': fire, 'an-qrh-evacuation': smoke, 'an-qrh-power-failure': powerCut };

  // ---------- bleeding that can be seen ----------
  /* from(body) -> start point; side: +1 = the patient's left (right of the screen); foot: also runs off the end of the table
     floor: how much of the loss ends up on the floor; start: mL already there; open(e): 0 = controlled, 1 = not */
  const lerp = (a, b, k) => a.clone().lerp(b, k);
  const BLEEDS = {
    'em-tca': { from: (b) => lerp(b.lm.hipL, b.lm.knL, 0.82), w: 0.05, floor: 0.9, start: 260, jet: true, open: (e) => (e.flags.haem ? 0 : 1) },
    'em-facial-trauma': { from: (b) => V(0.012, 0, b.mouth.z), extra: (b) => [[V(0.008, 0, b.nose.z + 0.012), V(0.02, 0, b.mouth.z)]], both: true, w: 0.04, pillow: 0.075, floor: 0.7, start: 90, open: (e) => (e.flags.packed ? 0 : 1) },
    'em-variceal-bleed': { from: (b) => V(0.014, 0, b.mouth.z), w: 0.05, pillow: 0.085, floor: 0.6, start: 160, open: () => 1 },
    'em-ugib-ulcer': { from: (b) => V(0.014, 0, b.mouth.z), w: 0.045, pillow: 0.075, floor: 0.5, start: 120, color: '#3d0608', open: () => 1 },
    'em-stab-abdomen': { from: (b) => V(0.075, 0, b.lm.clavL.z + 0.335), w: 0.042, floor: 0.6, start: 260, open: (e) => (e.flags.covered ? 0 : 1) },
    'an-pph': { from: (b) => V(0.0, 0, b.lm.hipL.z + 0.1), w: 0.075, floor: 0.6, start: 700, foot: true, open: () => 1 },
  };
  function heights(bd) { // the shape of the patient and mattress seen from above, so blood can run over it
    const C = 0.011, NX = 82, NZ = 200, X0 = -0.45, Z0 = -0.12, H = new Float32Array(NX * NZ).fill(0.012), drop = (a) => { for (let i = 0; i < a.length; i += 3) { const gx = Math.round((a[i] - X0) / C), gz = Math.round((a[i + 2] - Z0) / C); for (let u = -2; u < 3; u++) for (let v = -2; v < 3; v++) { const x = gx + u, z = gz + v; if (x < 0 || z < 0 || x >= NX || z >= NZ || u * u + v * v > 5) continue; const k = z * NX + x; if (a[i + 1] > H[k]) H[k] = a[i + 1]; } } };
    const pz = bd.lm.head.z * 0.62; for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) { const q = Math.max(Math.abs(X0 + x * C) / 0.25, Math.abs(Z0 + z * C - pz) / 0.17); if (q < 1) H[z * NX + x] = 0.09 * (1 - 0.45 * q * q * q) * (q > 0.9 ? 0.8 : 1); }
    drop(bd.geo.attributes.position.array); if (bd.gown && bd.gown.parent) drop(bd.gown.geometry.attributes.position.array);
    for (let n = 0; n < 3; n++) { const s = H.slice(); for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) { const k = z * NX + x; H[k] = Math.max(s[k] - 0.004, (s[k] * 2 + s[k - 1] + s[k + 1] + s[k - NX] + s[k + NX]) / 6); } }
    return (x, z) => { const a = clamp((x - X0) / C, 0, NX - 1.01), b = clamp((z - Z0) / C, 0, NZ - 1.01), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * NX + i; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + NX] * (1 - u) + H[k + NX + 1] * u) * v; };
  }
  const wet = (c) => new T.Physical({ color: c, roughness: 0.24, clearcoat: 0.45, clearcoatRoughness: 0.18, vertexColors: true, transparent: true, side: T.Double, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  const dry = (c) => new T.Physical({ color: c, roughness: 0.75, vertexColors: true, transparent: true, side: T.Double, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false });
  function mesh(pos, alpha, idx, m) { const g = new T.BufferGeometry(), c = []; alpha.forEach((a) => c.push(1, 1, 1, a)); g.setAttribute('position', new T.Attr(pos, 3)); g.setAttribute('color', new T.Attr(c, 4)); g.setIndex(idx); g.computeVertexNormals(); const n = g.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i) + n.getX(i) * 0.3; const o = new T.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; o.userData.n = idx.length; return o; }
  function ribbon(pts, wd, m) { // pts: [{p, side}] centre line with the direction that is "across"
    const K = 7, pos = [], al = [], idx = [], R = rnd(91); let j = 0; pts.forEach((q, i) => { j = j * 0.85 + (R() - 0.5) * 0.3; const f = i / (pts.length - 1), W = wd * (0.55 + 0.25 * Math.sin(i * 0.21) * 0.4 + 0.45 * Math.min(1, f * 3)) * (q.k || 1) * 0.5; for (let c = 0; c < K; c++) { const t = c / (K - 1) * 2 - 1, v = q.at(t * W + j * wd * 0.12, 0.003 + 0.0022 * (1 - t * t)); pos.push(v.x, v.y, v.z); al.push(Math.abs(t) > 0.9 ? 0 : 0.96); if (i && c) { const a = i * K + c; idx.push(a - K - 1, a - K, a - 1, a - 1, a - K, a); } } }); return mesh(pos, al, idx, m);
  }
  function blob(r, m, at, seed, st) { // grows from the middle: rings are drawn in order
    const A = 56, N = 26, pos = [], al = [], idx = [], R = rnd(seed), ph = [R() * 6, R() * 6, R() * 6, R() * 6]; for (let n = 0; n <= N; n++) for (let a = 0; a < A; a++) { const th = a / A * 2 * PI, q = n / N, w = 1 + q * (0.13 * Math.sin(2 * th + ph[0]) + 0.1 * Math.sin(3 * th + ph[1]) + 0.07 * Math.sin(5 * th + ph[2]) + 0.035 * Math.sin(9 * th + ph[3])), v = at(Math.cos(th) * r * q * w, Math.sin(th) * r * q * w * (st || 1), q); pos.push(v.x, v.y, v.z); al.push(n === N ? 0 : n === N - 1 ? 0.85 : 0.96); if (n) { const i = n * A + a, i2 = n * A + (a + 1) % A; idx.push(i - A, i2 - A, i, i, i2 - A, i2); } } const o = mesh(pos, al, idx, m); o.userData.ring = A * 6; o.userData.rings = N; return o;
  }
  class Bleed {
    constructor(b, cfg) { this.b = b; this.c = cfg; this.g = new T.Group(); this.fl = new T.Group(); b.P.add(this.g); b.scene.add(this.fl); this.seen = b.eng.out ? b.eng.out.blood : 0; this.vol = cfg.start + 0.35 * cfg.floor * this.seen; this.run = this.vol > 0 ? 1 : 0; this.on = 1; this.t = 0; this.color = cfg.color || '#6d060a'; this.wet = wet(this.color); this.dry = dry(cfg.color ? '#4a1512' : '#7d1014'); this.drops = []; this.ends = []; }
    build() {
      const { b, c } = this, bd = b.body; this.g.children.slice().forEach((m) => { this.g.remove(m); m.geometry.dispose(); }); this.fl.children.slice().forEach((m) => { this.fl.remove(m); m.geometry.dispose(); }); this.ribs = []; this.stains = []; this.ends = []; this.pools = [];
      const h = heights(bd), s = c.from(bd), E = 0.366, L = (y) => y - PY; this.src = V(s.x, h(s.x, s.z) + 0.01, s.z);
      const over = (x, z) => (o, l) => V(x, h(x, z + o) + l, z + o), side = (sg) => { const pts = [], x0 = Math.abs(s.x); let z = s.z; const n = Math.ceil((E - x0) / 0.009); for (let i = 0; i <= n; i++) { const x = sg * (x0 + (E - x0) * i / n); z += 0.0009 * Math.sin(i * 0.33) + 0.0006; pts.push({ at: over(sg > 0 && s.x < 0 ? x : x, z) }); }
        const y0 = h(sg * E, z), z1 = z; for (let i = 1; i <= 6; i++) { const a = i / 6 * PI / 2; pts.push({ k: 0.95 - i * 0.03, at: (o, l) => V(sg * (E + 0.046 * Math.sin(a) + l * Math.sin(a)), y0 - (y0 - L(TOP - 0.06)) * (1 - Math.cos(a)) + l * Math.cos(a), z1 + o) }); } for (let i = 1; i <= 16; i++) { const y = TOP - 0.06 - 0.155 * i / 16; pts.push({ k: 0.75 - i * 0.022, at: (o, l) => V(sg * (0.414 + l), L(y), z1 + o + 0.004 * Math.sin(i * 0.5)) }); } this.ribs.push(ribbon(pts, c.w, this.wet)); this.ends.push(V(sg * 0.417, TOP - 0.215, z1 + PZ)); const q = blob(c.w * 2.6, this.dry, (u, v) => { const x = sg * 0.3 + u * 0.8, zz = z1 + v; const o = Math.max(0, Math.abs(x) - E); return V(o ? sg * Math.min(0.409, E + 0.03 + o * 0.2) : x, o ? L(TOP - 0.03) - o : Math.min(0.03, h(x, zz)) + 0.0025, zz); }, 17 + sg, 1.5); this.stains.push(q); };
      side(1); if (c.both) side(-1);
      if (c.foot) { const pts = [], ze = 0.99 - PZ; for (let i = 0; i <= 90; i++) { const z = s.z + (ze - s.z) * i / 90, x = s.x + 0.012 * Math.sin(i * 0.12); pts.push({ k: 1.1, at: (o, l) => V(x + o, h(x + o, z) + l, z) }); } for (let i = 1; i <= 9; i++) { const a = i / 9; pts.push({ k: 0.9 - 0.3 * a, at: (o, l) => V(s.x + o, L(TOP - 0.02) - 0.11 * a, ze + 0.045 * Math.sin(Math.min(1, a * 2) * PI / 2) + l) }); } this.ribs.push(ribbon(pts, c.w * 1.3, this.wet)); this.ends.push(V(s.x, TOP - 0.13, 1.04)); this.stains.push(blob(0.085, this.dry, (u, v) => V(s.x + u, h(s.x + u, s.z + 0.07 + v) + 0.003, s.z + 0.07 + v), 77, 1.5)); }
      if (c.pillow) (c.both ? [1, -1] : [1]).forEach((sg) => this.stains.push(blob(c.pillow, this.dry, (u, v) => { const x = sg * 0.125 + u * 0.8, z = s.z + 0.01 + v; return V(x, Math.min(h(sg * 0.15, s.z) + 0.02, h(x, z)) + 0.003, z); }, 55 + sg, 1.1)));
      (c.extra ? c.extra(bd) : []).forEach(([p, q]) => { const pts = []; for (let i = 0; i <= 12; i++) { const m = p.clone().lerp(q, i / 12); pts.push({ at: (o, l) => V(m.x + o, h(m.x + o, m.z) + l, m.z) }); } this.ribs.push(ribbon(pts, c.w * 0.6, this.wet)); });
      this.g.add(...this.stains, ...this.ribs);
      this.ends.forEach((e, i) => { const f = blob(1, this.wet, (u, v, q) => V(u, 0.004 + 0.004 * (1 - Math.pow(q, 8)), v), 41 + i * 13, 1.2); f.userData.ringed = false; f.position.set(e.x + (Math.abs(e.x) > 0.1 ? Math.sign(e.x) * 0.26 : 0), 0.001 + i * 0.0006, e.z - (Math.abs(e.x) > 0.1 ? 0.12 : 0) + (c.foot && i === this.ends.length - 1 ? 0.06 : 0)); this.pools.push(f); this.fl.add(f); });
      if (this.wetDrop) this.wetDrop.dispose(); this.wetDrop = new T.Physical({ color: this.color, roughness: 0.12, clearcoat: 1 }); this.im = new T.Inst(new T.Sphere(0.0055, 10, 8), this.wetDrop, 60); this.im.frustumCulled = false; this.im.count = 0; this.fl.add(this.im); this.lines = this.ends.map((e) => { const m = new T.Mesh(cyl(0.0042, 1, 8, 0.0022), this.wetDrop); m.position.set(e.x, e.y / 2, e.z); m.scale.y = e.y; m.visible = false; this.fl.add(m); return m; });
      // small splashes round each pool
      const R = rnd(5), sp = []; this.ends.forEach((e) => { for (let i = 0; i < 16; i++) { const a = R() * 6.28, r = 0.1 + R() * 0.32; sp.push(at(e.x + Math.cos(a) * r + Math.sign(e.x) * 0.08, 0.003, e.z + Math.sin(a) * r, 0, a, 0, [1 + R(), 1, 0.6 + R() * 0.6])); } }); this.sp = new T.Inst(cyl(0.007, 0.002, 12), this.wetDrop, sp.length); sp.forEach((m, i) => this.sp.setMatrixAt(i, m)); this.sp.frustumCulled = false; this.fl.add(this.sp); this.M = at(0, 0, 0); this.size();
    }
    size() { const k = Math.sqrt(this.vol / 1000 / this.pools.length), r = clamp(0.05 + 0.42 * k, 0.05, 0.85); this.pools.forEach((p) => { p.scale.set(r, 1, r); }); this.sp.count = Math.round(this.sp.instanceMatrix.count * clamp(this.vol / 500, 0.2, 1)); this.ribs.forEach((m) => m.geometry.setDrawRange(0, Math.floor(m.userData.n * this.run / 36) * 36)); this.stains.forEach((m) => m.geometry.setDrawRange(0, m.userData.ring * Math.round(m.userData.rings * clamp(0.45 + this.vol / 900, 0.3, 1)))); }
    step(dt) {
      const { b, c } = this, e = b.eng, out = e.out || { blood: 0, bleedNow: 0 }, d = Math.max(0, out.blood - this.seen), open = c.open(e), now = open * (out.bleedNow || 0); this.seen = out.blood; if (!this.ribs || !b.body) return;
      const goal = now > 12 ? 1 : 0; this.on += (goal - this.on) * Math.min(1, dt * 0.9); if (this.on > 0.05) this.run = Math.min(1, this.run + dt / 4); this.vol += d * c.floor * open; if ((this.t += dt) > 0.25) { this.t = 0; this.size(); }
      this.flow = this.on > 0.06 && this.run >= 1 ? clamp(now / 260, 0.15, 1.6) : 0; this.wet.roughness = 0.24 + 0.3 * (1 - this.on); const still = b.still, F = this.flow;
      this.lines.forEach((l, i) => { l.visible = !still ? F > 0.6 : F > 0.1; const w = still ? 1 : 0.7 + 0.3 * Math.sin(b.time * 23 + i) * Math.sin(b.time * 9); l.scale.x = l.scale.z = clamp(F, 0.4, 1.3) * w; });
      if (!still) { this.acc = (this.acc || 0) + dt * F * 16; while (this.acc > 1) { this.acc--; const q = this.ends[(Math.random() * this.ends.length) | 0]; this.drops.push([q.x + (Math.random() - 0.5) * 0.02, q.y, q.z + (Math.random() - 0.5) * 0.035, 0, 0, 0, 0.7 + Math.random() * 0.7]); }
        if (c.jet && now > 12) { const p = b.st && b.st.cpr ? (b.cph || 0) % 1 : (b.time * (e.p.arrested ? 0.9 : 1.7)) % 1, k = p < 0.3 ? 1 : 0; this.ja = (this.ja || 0) + dt * 70 * k * this.on; while (this.ja > 1) { this.ja--; const s = Math.sin(p / 0.3 * PI) * (e.p.arrested && !(b.st && b.st.cpr) ? 0.55 : 1); this.drops.push([this.src.x, this.src.y + PY, this.src.z + PZ, 0.55 * s + Math.random() * 0.16, 1.5 * s + Math.random() * 0.3, 0.1 + (Math.random() - 0.4) * 0.25, 0.55 + Math.random() * 0.55]); } } }
      let n = 0; this.drops = this.drops.filter((q) => { q[4] -= 9.8 * dt; q[0] += q[3] * dt; q[1] += q[4] * dt; q[2] += q[5] * dt; return q[1] > 0.004 && !(Math.abs(q[0]) < 0.37 && q[4] < 0 && q[1] < PY + 0.02 && q[1] > PY - 0.1); }).slice(-60); this.drops.forEach((q) => { const v = Math.min(2.6, 1 + Math.abs(q[4]) * 0.45); this.M.makeScale(q[6], q[6] * v, q[6]); this.M.setPosition(q[0], q[1], q[2]); this.im.setMatrixAt(n++, this.M); }); this.im.count = n; this.im.instanceMatrix.needsUpdate = true;
    }
    dispose() { [this.wet, this.dry, this.wetDrop].forEach((m) => m && m.dispose()); }
  }
  // wider views so that the floor can be seen where it matters
  const SEE = { 'em-tca': { bed: { az: 0.36, el: 0.5, d: 3.35, t: [0.26, 0.9, -0.42] } }, 'an-pph': { bed: { az: 0.36, el: 0.5, d: 3.35, t: [0.26, 0.9, -0.42] } }, 'em-stab-abdomen': { bed: { az: 0.27, el: 0.45, d: 2.95, t: [0.2, 1.05, -0.55] } }, 'em-facial-trauma': { bed: { az: 0.3, el: 0.5, d: 2.35, t: [0.24, 1.1, -0.72] } }, 'em-variceal-bleed': { bed: { az: 0.3, el: 0.5, d: 2.35, t: [0.24, 1.1, -0.72] } }, 'em-ugib-ulcer': { bed: { az: 0.3, el: 0.5, d: 2.35, t: [0.24, 1.1, -0.72] } } };

  // ---------- hands that push the uterus to the left ----------
  async function adult(b) { if (b.g.adult) return b.g.adult; const a = await T.load(b.o.base || '', 'adultM0', { low: true, iris: '#5b4128' }); if (!a.quads) { const o = a.idx, l = new Uint32Array(o.length / 6 * 4); for (let c = 0, h = 0; c < o.length; c += 6) { l[h++] = o[c]; l[h++] = o[c + 1]; l[h++] = o[c + 2]; l[h++] = o[c + 5]; } a.quads = l; } return (b.g.adult = b.g.adult || a); }
  class Lud {
    constructor(b) { this.b = b; this.k = 0; this.g = new T.Group(); this.g.visible = false; b.P.add(this.g); adult(b).then((a) => { if (b.dead) return; const h = T.hands(a, 1); h.children.slice().forEach((m, i) => { const w = new T.Group(); m.position.set(0.075, 0.018 - i * 0.032, 0); w.add(m); w.scale.x = -1; w.rotation.set(0, i ? 0.22 : -0.22, 0.62); w.userData.z = i ? 0.085 : -0.075; this.g.add(w); }); this.place(); }).catch((e) => console.warn("Hands:", e.message)); }
    place() { const bd = this.b.body; if (!bd || !this.g.children.length) return; const c = bd.lm.clavL.z, z1 = bd.lm.hipL.z; let top = V(0, 0, 0); for (let i = 0; i < bd.src.length; i += 3) if (Math.abs(bd.src[i]) < 0.08 && bd.src[i + 2] > c + 0.55 * (z1 - c) && bd.src[i + 2] < z1 && bd.src[i + 1] > top.y) top.set(bd.src[i], bd.src[i + 1], bd.src[i + 2]); this.top = top; this.base = [bd.geo, bd.gown && bd.gown.geometry].filter(Boolean).map((g) => [g, g.attributes.position.array.slice()]); this.done = -1; this.warp(0); }
    warp(k) { if (!this.base || Math.abs(k - this.done) < 0.02) return; this.done = k; const t = this.top; this.base.forEach(([g, a]) => { const p = g.attributes.position; for (let i = 0; i < a.length; i += 3) { const dz = (a[i + 2] - t.z) / 0.24, w = Math.max(0, 1 - dz * dz) * sm(t.y * 0.45, t.y, a[i + 1]); if (w > 0) { p.array[i] = a[i] + 0.055 * k * w; p.array[i + 1] = a[i + 1] - 0.006 * k * w; } } p.needsUpdate = true; }); this.b.g.r.shadowMap.needsUpdate = true; }
    step(dt, on) { this.k += ((on ? 1 : 0) - this.k) * (this.b.still ? 1 : Math.min(1, dt * 2.2)); this.g.visible = this.k > 0.04 && !!this.top; if (!this.top) return; this.warp(Math.round(this.k * 12) / 12); const press = this.b.still ? 0 : 0.004 * Math.sin(this.b.time * 1.6), k = this.k, dr = this.b.kind === 'theatre' ? 0.03 : 0; this.g.children.forEach((w) => { const z = this.top.z + 0.07 + w.userData.z, x = -0.115 + 0.045 * k + press, y = this.b.body.surf(-0.115, z, 0.025).y; w.position.set(x - (1 - k) * 0.15, y + 0.02 + dr + (1 - k) * 0.2, z); }); }
  }

  // ---------- ready-made models (made with Meshy, coloured and shrunk by us; see models3d/) ----------
  const models = {};
  function model(b, name) {
    return models[name] || (models[name] = fetch((b.o.base || '') + 'models3d/' + name + '.bin?v=1').then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.arrayBuffer(); }).then((buf) => {
      const d = new DataView(buf); if (d.getUint32(0) !== 0x43434d31) throw new Error(name + ' is not a model'); const n = d.getUint32(4, true), t = d.getUint32(8, true), lo = [12, 16, 20].map((i) => d.getFloat32(i, true)), s = d.getFloat32(24, true); let o = 28;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), rw = new Float32Array(n * 2), lin = (c) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++, o += 2) pos[i * 3 + k] = lo[k] + d.getUint16(o, true) / 65535 * s;
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) nor[i * 3 + k] = d.getInt8(o++) / 127;
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) col[i * 3 + k] = lin(d.getUint8(o++));
      for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) rw[i * 2 + k] = d.getUint8(o++) / 255;
      o += o & 1; return { pos, nor, col, rw, idx: Array.from(new Uint16Array(buf, o, t * 3)) };
    }).catch((e) => { delete models[name]; throw e; }));
  }
  function build(m, paint) { // each bay gets its own copy, so it can be thrown away with the bay
    let col = m.col; if (paint) { const c = new T.Color(paint); col = m.col.slice(); for (let i = 0; i < m.rw.length; i += 2) if (Math.abs(m.rw[i] - 0.4) < 0.002) { const k = i / 2 * 3; col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; } } // 0.4 marks the painted cabinet of the trolley
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Attr(m.pos, 3)); g.setAttribute('normal', new T.Attr(m.nor, 3)); g.setAttribute('color', new T.Attr(col, 3)); g.setAttribute('aRW', new T.Attr(m.rw, 2)); g.setIndex(m.idx);
    const u = { value: 0 }, t = new T.Physical({ vertexColors: true, roughness: 1, side: T.Double });
    t.onBeforeCompile = (s) => { s.uniforms.uDip = u; s.vertexShader = 'attribute vec2 aRW;uniform float uDip;varying float vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aRW.x;transformed.y-=uDip*aRW.y;'); s.fragmentShader = 'varying float vR;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vR;'); };
    t.customProgramCacheKey = () => 'meshy1'; const o = new T.Mesh(g, t); o.castShadow = o.receiveShadow = true; o.dip = u; return o;
  }

  // ---------- better-looking kit: the drug trolley and the defibrillator; the plain ones stay if a file can't be fetched ----------
  function trolley(b) {
    b.room.R.children.forEach((old) => { const c = old.userData.trolley; if (!c) return; old.userData.trolley = null; model(b, 'trolley').then((d) => {
      const t = build(d, c), q = new T.Batch(); t.scale.setScalar(0.53); t.position.set(-2.05, 0.504, -1.45);
      q.add(mat('plastic', '#f0f2f4'), box(0.2, 0.1, 0.14, 0.01), at(-2.19, 1.05, -1.47)).add(mat('plastic', '#3f86c6'), box(0.16, 0.07, 0.12, 0.01), at(-1.93, 1.035, -1.38)); const g = new T.Group(); g.add(t, q.build()); old.parent.add(g); old.visible = false; b.g.r.shadowMap.needsUpdate = true;
    }).catch((e) => { old.userData.trolley = c; console.warn('Trolley:', e.message); }); });
  }
  function defib(b) { // the bay rebuilds its kit from time to time, so this is checked after each rebuild
    const s = b.k && b.k.screens && b.k.screens.defib, c = s && s.parent; if (!c || c.userData.mine) return; c.userData.mine = true;
    model(b, 'defib').then((d) => { if (b.dead || !c.parent) return; c.children.forEach((x) => { x.visible = x === s; });
      const t = build(d), q = new T.Batch(), dk = mat('plastic', '#23272b'), st = mat('steel', '#aab2b8'), w = []; t.scale.setScalar(0.2); t.position.set(0, 1.135, 0);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => w.push(at(x * 0.18, 0.045, z * 0.17, 0, 0, PI / 2)));
      q.add(dk, box(0.42, 0.03, 0.4, 0.01), at(0, 0.93, 0)).add(st, cyl(0.028, 0.85, 20), at(0, 0.5, 0)).add(dk, box(0.44, 0.05, 0.42, 0.02), at(0, 0.08, 0)).inst(dk, cyl(0.045, 0.025, 18), w); c.add(t, q.build());
      s.scale.set(0.67, 0.67, 1); s.position.set(-0.0385, 1.15, 0.0812); b.g.r.shadowMap.needsUpdate = true; }).catch((e) => console.warn('Defibrillator:', e.message));
  }

  // ---------- a team member doing chest compressions ----------
  class Cpr {
    constructor(b) { this.b = b; this.g = new T.Group(); this.g.visible = false; b.scene.add(this.g); model(b, 'clinician').then((m) => { if (b.dead) return; const o = this.m = build(m); o.scale.setScalar(0.905); this.g.add(o); const q = new T.Batch(); q.add(mat('plastic', '#3a4148'), box(0.5, 1, 0.42, 0.012), at(0, 0.5, 0)).add(mat('plastic', '#e8b400'), box(0.5, 0.02, 0.03, 0.004), at(0, 0.995, 0.2)); this.stool = q.build(); this.g.add(this.stool); }).catch((e) => { this.bad = true; console.warn('Team member:', e.message); }); }
    step() { // the bay's own floating pair of hands is hidden while the team member is there
      const b = this.b, h = b.hands, bd = b.body, on = !!(this.m && b.st && b.st.cpr && bd); if (on !== this.on) { this.on = on; this.g.visible = on; b.g.r.shadowMap.needsUpdate = true; } if (h) h.children.forEach((c) => { c.visible = !on; }); if (!on) return;
      const U = bd.U, K = U.uK.value, z = U.uChest.value.z + 0.02, y = bd.surf(0, z).y, side = b.fx.lud0() ? 1 : -1, top = y + PY; // patient's right, or left when someone is pushing the uterus
      const foot = Math.max(0, top - 0.81), sc = 0.905; this.g.rotation.y = side < 0 ? PI / 2 : -PI / 2; this.g.position.set(side * 0.232, 0, z + PZ); this.m.position.y = foot + 0.951 * sc; this.stool.visible = foot > 0.03; this.stool.scale.y = Math.max(0.01, foot); this.m.dip.value = 0.05 * K * U.uCpr.value / sc;
    }
  }

  // ---------- the second team member, at the head, squeezing the bag (facemask or supraglottic airway) ----------
  class Bagger {
    constructor(b) { this.b = b; this.g = new T.Group(); this.g.visible = false; b.scene.add(this.g); model(b, 'clinician').then((m) => { if (b.dead) return; const o = this.m = build(m); o.scale.setScalar(0.905); this.lean = new T.Group(); this.lean.add(o); o.position.y = 0.951 * 0.905; this.g.add(this.lean); }).catch((e) => console.warn('Team member:', e.message)); }
    step(on) {
      const b = this.b, bd = b.body; on = !!(on && this.m && bd); if (on !== this.on) { this.on = on; this.g.visible = on; b.g.r.shadowMap.needsUpdate = true; } if (!on) return;
      const u = bd.U.uK.value, m = bd.mouth, sga = b.st.sga || b.st.hb, a = 0.2, y = m.y + PY + (sga ? 0.15 : 0.125) * u, z = m.z + PZ, h = 0.806, f = 0.24; // h, f: height and reach of the hands when upright
      this.lean.rotation.x = a; const hy = h * Math.cos(a) - f * Math.sin(a), hz = h * Math.sin(a) + f * Math.cos(a); this.g.position.set(0.1 * u, y - hy, z - hz);
      this.m.dip.value = b.still ? 0 : 0.03 * Math.max(0, Math.sin(b.time * 2 * PI * 0.2)); // 12 breaths a minute
    }
  }

  // ---------- one of these per bay ----------
  class Fx {
    constructor(b) { this.b = b; b.fx = this; S.BayScenes.hookMirror(b.g.mirror); const id = b.scn.id, mk = PLACES[id] || (b.scn.setting === 'ward' ? ward : null); this.view = SEE[id] || null; this.place = mk ? mk(b) : null; if (BLEEDS[id]) this.bleed = new Bleed(b, BLEEDS[id]); if (b.W.preg) this.ludOk = true; if (b.room && b.room.R.visible && !b.fx.noMirror) trolley(b); }
    dress() { // after the kit has been rebuilt: clothes, cover and the pillow
      const b = this.b, k = b.k && b.k.patient; if (!k || k === this.dk) return; this.dk = k; const re = (m, c) => { const key = c + m.material.uuid; this.mats = this.mats || {}; const x = this.mats[key] || (this.mats[key] = m.material.clone()); x.color.set(c); x.userData = m.material.userData; m.material = x; };
      if (this.pillow && k.children[0]) re(k.children[0], this.pillow); if (this.sheet) k.children.forEach((m) => { if (m.isMesh && m.geometry.attributes.color && m.material.vertexColors) re(m, this.sheet); });
    }
    body() { const b = this.b, bd = b.body; if (this.clothes) { bd.U.uGown.value.set(this.clothes[0]); bd.U.uGown2.value.set(this.clothes[1]); } if (this.place && this.place.body) this.place.body(bd); if (this.bleed) this.bleed.build(); if (this.lud) this.lud.place(); }
    update() { const b = this.b; if (!b.body) return; if (b.body !== this.bd) { this.bd = b.body; this.body(); } const clad = !!(b.body.gown && b.body.gown.parent); if (this.bleed && clad !== this.clad) { this.clad = clad; this.bleed.build(); } this.dress(); const lg = b.eng.p.look && b.eng.p.look.legs; if (b.scn.id === 'em-crush' && b.eng.flags.released && !this.legs && lg) { this.legs = true; b.bodyKey = ''; } }
    lud0() { const b = this.b, e = b.eng; return !!(this.ludOk && e.p.pregnant && e.did('uterine_displacement') && !e.did('ob_lateral')); }
    cpr() { const b = this.b; if (!this.crew && b.st && b.st.cpr && b.body && !this.bare && !(this.place && b.fx.noMirror) && b.body.U.uK.value > 0.85) this.crew = new Cpr(b); if (this.crew) this.crew.step();
      const bag = !!(b.st && (b.st.bvm || b.st.hb || (b.st.sga && b.kind !== 'theatre')) && b.body && !(this.place && b.fx.noMirror) && b.body.U.uK.value > 0.85); if (bag && !this.bagger) this.bagger = new Bagger(b); if (this.bagger) this.bagger.step(bag); }
    step(dt) { const b = this.b; if (!b.body) return; if (b.body !== this.bd) this.update(); if (this.place && this.place.step) this.place.step(dt); if (this.bleed) this.bleed.step(dt); const on = this.lud0(); if (on && !this.lud) this.lud = new Lud(b); if (this.lud) this.lud.step(dt, on);
      const f = b.eng.flags, sz = f.seizing && !f.paralysed && !b.still; this.sz = (this.sz || 0) + ((sz ? 1 : 0) - (this.sz || 0)) * Math.min(1, dt * 3); if (this.sz > 0.01 || this.moved) { const t = b.time * 2 * PI * 3.2, a = this.sz * (0.75 + 0.25 * Math.sin(b.time * 2.1)); this.moved = this.sz > 0.01; b.P.position.set(0.0055 * a * Math.sin(t), PY + 0.004 * a * Math.abs(Math.sin(t + 0.6)), PZ + 0.004 * a * Math.sin(t * 0.98 + 1)); b.P.rotation.z = 0.007 * a * Math.sin(t + 0.4); } }
  }
  const { update, frame, look, dispose, kit } = P;
  const safe = (b, fn) => { try { fn(); } catch (e) { if (!b.fxErr) { b.fxErr = true; console.warn('3D scene:', e); } } }; // extras must never stop a case
  P.update = function () { if (!this.fx && !this.dead) safe(this, () => new Fx(this)); update.call(this); if (!this.dead && this.fx) safe(this, () => this.fx.update()); };
  P.kit = function () { if (this.fx && this.fx.bare && this.st) { this.st.nomon = true; this.st.lines = []; } kit.call(this); if (this.fx) safe(this, () => { this.fx.dress(); defib(this); }); };
  P.frame = function (dt) { const go = !(this.o.paused && this.o.paused()); if (this.fx) safe(this, () => { this.fx.step(go ? dt : 0); this.fx.cpr(); }); this.g.mirror.skip = !!(this.fx && this.fx.noMirror); frame.call(this, dt); };
  P.look = function (t) { look.call(this, t); const v = this.fx && this.fx.view && this.fx.view[t || 'bed']; if (v) { const a = this.goal, n = this.tall ? 1.18 : this.cam.aspect < 1.3 ? 1.1 : 1; a.az = v.az; a.el = v.el; a.d = Math.min(3.6, v.d * n); a.t.set(...v.t); if (this.tall) { a.t.x = 0; a.t.y += 0.12; } if (!this.loaded || this.still) this.view = { ...a, t: a.t.clone() }; } };
  P.dispose = function () { if (this.fx) safe(this, () => { this.fx.bleed && this.fx.bleed.dispose(); this.scene.traverse((m) => { if (m.isMesh && m.material.map && m.material.map.mine) { m.material.map.dispose(); m.material.dispose(); } }); }); this.g.mirror.skip = false; dispose.call(this); };
  P.sceneStep = function (dt) { if (this.fx) { this.fx.step(dt); this.fx.cpr(); } this.time += dt; }; // used by the picture tests
  S.BayScenes = { PLACES, BLEEDS, hookMirror(m) { if (m.hooked) return; m.hooked = true; const r = m.render; m.render = function () { if (!this.skip) return r.apply(this, arguments); }; } };
})();

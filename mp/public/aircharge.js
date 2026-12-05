/* =============================================================
   Elite Force — aircharge.js  (unnumbered: after camehra.js, before statue.js)

   BLAST'S G: THE AIR CHARGE (Jack, 2026-12-05; it replaced his frag).
   G puts the air projector in both hands; a click fires a pressurised
   sphere of swirling air dead straight down the aim (no drop). It bursts on
   the first surface or body it meets, or at the end of its range, into a
   localised shockwave:
   - enemies inside it are thrown back (off ledges too) for a little damage;
   - burst at your own feet it launches you about 5m up, and your fall
     starts again there (so landing at or above where you left is free);
   - fire pools inside it go out, and anyone burning stops burning;
   - it breaks no terrain, and nothing (smoke included) deflects it.

   The numbers are AIRC in robots.js, shared with the server. In a match
   the SERVER flies every charge and decides who is hurt and thrown
   (server.js 'aircharge', tickAirCharges, airBurst); this file draws them,
   predicts your own (so your launch has no lag), and slides you to where a
   throw put you. On the range it does everything itself: the targets take
   the damage (they are never pushed: the bots are left alone).

   Classic script: input.js calls fireAirCharge, loop.js updateAirCharges /
   airKnockOn / airKnockStep, session.js the socket handlers and
   airKnockTake / airKnockCancel / airReset - all at event or frame time.
   ============================================================= */

/* How it looks. `r` the sphere; `ringR` how wide the burst's ring grows (the
   real radius, so what you see is what throws); `slideMs` the throw's
   slide for 6m (shorter throws slide for less). */
const AIRV = { r: 0.2, trail: 10, burstMs: 520, dustN: 16, slideMs: 230, slideArc: 0.35, coreRegenMs: 260 };

/* ---------- the projector (Jack, 2026-12-05: "more detailed and cooler
   looking", from his reference picture) ----------
   SET ASIDE FOR 典狱长 (Jack, 2026-12-05): this model is to become his X,
   the radiation searchlight, restyled (amber glow, prison grey, a radiation
   cell for the tank; see PLAN-characters.md section 11). It is no longer on
   the WEAPONS page; it stays here, mounted on the AIRCHG slot, until he is
   built.
   G no longer puts it in your hands, so it is seen on the WEAPONS page; it
   is still built like a gun (mountGun) so the slot keeps a model. Points
   down -Z, the bore at y 0.03. From the back: a skeleton stock on struts; a
   sage-green receiver with window cut-outs, a lit status screen and two
   buttons; a finger-grooved grip; a rail with a carry ring; a black ribbed
   compressor with cyan light glowing between the ribs; a slotted collar;
   and a big brushed-steel bell, riveted at both ends, with triangular vents
   and a cluster of bleed holes, its dark lip at z -0.66. Under it all an
   olive pressure tank on steel bands with a gauge at each end and a
   braided hose up into the compressor. The next charge swirls in the
   bell's mouth. The model animates itself (onBeforeRender), so it moves on
   the WEAPONS page too: the charge turns and the cyan light breathes. */
const M_AIRBODY = () => dmatL('airbody2', [0.105, 0.125, 0.082], 0.05, 0.55, 2, 0.8);   // sage-green polymer
const M_AIRTANK = () => dmatL('airtank2', [0.085, 0.100, 0.045], 0.30, 0.50, 0, 0.9);   // olive bottle, a little worn
const M_AIRBELL = () => dmatL('airbell2', [0.25, 0.245, 0.235], 0.85, 0.36, 1, 1.0);    // brushed steel, worn
const M_AIRBIN  = () => { const m = dmatL('airbellin', [0.035, 0.036, 0.040], 0.55, 0.55, 1); m.side = THREE.BackSide; return m; };
const M_AIRRUB  = () => dmatL('airrub', [0.016, 0.017, 0.018], 0.0, 0.85, 2, 0.5);      // grip rubber, hose
const M_AIRGREY = () => dmatL('airgrey', [0.16, 0.165, 0.17], 0.6, 0.42, 1);            // grip frame, stock steel
const M_AIRHOSE = () => dmat('airhose2', 0x3a3e44, 0.55, 0.55);   // braided steel hose
const M_AIRGLOW = () => dmat('airglow2', 0x3fb8c8, 0.0, 0.3, { emissive: 0x3fe6f2, emissiveIntensity: 1.8 });   // teal
const M_AIRHOLE = () => dmat('airhole', 0x050506, 0.2, 0.9);
const AIR_VM = { core: null, vanes: null, needle: null, leds: [], coreK: 1, spin: 0 };
function airSwirl(r, opacity){
  /* The charge itself: a bright core, a soft shell, and three thin rings of
     air turning on different axes. Additive, so it reads as moving air and
     light, not as a solid ball. Used in the hand and in flight. */
  const g = new THREE.Group();
  const add = (geo, color, op, side) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op * opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, side: side || THREE.FrontSide, fog: true })); m.frustumCulled = false; g.add(m); return m; };
  g.userData.core = add(new THREE.SphereGeometry(r * 0.42, 14, 10), 0xe8fbff, 0.95);
  g.userData.shell = add(new THREE.SphereGeometry(r, 20, 14), 0x6fcfff, 0.22, THREE.BackSide);
  g.userData.haze = add(new THREE.SphereGeometry(r * 0.78, 16, 12), 0xaee8ff, 0.18);
  g.userData.rings = [];
  for (let i = 0; i < 3; i++){
    const ring = add(new THREE.TorusGeometry(r * (0.62 + i * 0.13), r * 0.06, 6, 28), i === 1 ? 0xcff4ff : 0x7fdcff, 0.55);
    ring.rotation.set(i * 1.1, i * 0.7, i * 0.4); g.userData.rings.push(ring);
  }
  return g;
}
function airSwirlSpin(g, dt, t){
  const R = g.userData.rings; if (!R) return;
  R[0].rotation.x += dt * 9; R[0].rotation.y += dt * 4;
  R[1].rotation.y += dt * 11; R[1].rotation.z += dt * 3;
  R[2].rotation.z += dt * 13; R[2].rotation.x -= dt * 5;
  const p = 1 + Math.sin(t * 23) * 0.06;
  g.userData.core.scale.setScalar(p); g.userData.haze.scale.setScalar(2 - p);
}
/* a rod between two points */
function airRod(g, m, a, b, r, sides){
  const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b), d = B.clone().sub(A);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), sides || 10), m);
  o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return dAdd(g, o);
}
/* something flat laid on a surface at `p`, facing out along `n` */
function airOnSurface(g, mesh, p, n){
  mesh.position.copy(p); mesh.lookAt(p.clone().add(n)); return dAdd(g, mesh);
}
/* the status screen's face: a dark green panel with readouts */
let AIR_SCREEN_TEX = null;
function airScreenTex(){
  if (AIR_SCREEN_TEX) return AIR_SCREEN_TEX;
  const c = document.createElement('canvas'); c.width = 256; c.height = 112; const x = c.getContext('2d');
  x.fillStyle = '#031a10'; x.fillRect(0, 0, 256, 112);
  x.strokeStyle = 'rgba(90,255,170,.55)'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 104);
  x.fillStyle = '#6dffb0'; x.font = '700 30px Consolas, monospace'; x.fillText('PSI 300', 16, 42);
  for (let i = 0; i < 6; i++){ x.fillStyle = i < 5 ? '#4dff9a' : 'rgba(77,255,154,.25)'; x.fillRect(16 + i * 30, 60, 24, 14); }
  x.fillStyle = '#7fe6ff'; x.font = '600 20px Consolas, monospace'; x.fillText('VORTEX RDY', 16, 100);
  AIR_SCREEN_TEX = new THREE.CanvasTexture(c); AIR_SCREEN_TEX.encoding = THREE.sRGBEncoding;
  return AIR_SCREEN_TEX;
}
function drawAirCharge(){
  const g = new THREE.Group(), body = M_AIRBODY(), tank = M_AIRTANK(), bell = M_AIRBELL(), st = M_STEEL(), dk = M_DARK(),
        rub = M_AIRRUB(), grey = M_AIRGREY(), hole = M_AIRHOLE(), glow = M_AIRGLOW();
  const CY = 0.03, first = !AIR_VM.core;
  const glows = [], anim = {};

  /* ---- the stock: a buffer tube, a skeleton frame on two struts, a butt plate ---- */
  dTube(g, st, 0.014, 0.17, 0, CY + 0.012, 0.185);
  dTube(g, dk, 0.017, 0.016, 0, CY + 0.012, 0.108);                                   // castle nut
  dBox(g, grey, 0.026, 0.016, 0.15, 0, CY + 0.040, 0.205);                             // top bar
  dBox(g, dk, 0.030, 0.012, 0.07, 0, CY + 0.052, 0.215);                               // cheek riser
  dProf(g, grey, [[-0.262, 0.095], [-0.284, 0.095], [-0.296, -0.090], [-0.258, -0.094], [-0.262, -0.040], [-0.250, 0.040]], 0.040, 0.004);   // butt frame
  dBox(g, M_PAD(), 0.044, 0.18, 0.014, 0, 0.000, 0.294);                                // butt pad
  for (let i = 0; i < 6; i++) dBox(g, rub, 0.046, 0.004, 0.016, 0, -0.07 + i * 0.03, 0.296);
  airRod(g, grey, [0.012, CY - 0.004, 0.120], [0.012, -0.070, 0.262], 0.0055);          // struts, both sides
  airRod(g, grey, [-0.012, CY - 0.004, 0.120], [-0.012, -0.070, 0.262], 0.0055);
  airRod(g, st, [0, -0.030, 0.150], [0, -0.030, 0.258], 0.006);                          // the lower brace
  dBox(g, dk, 0.012, 0.010, 0.028, 0, CY - 0.008, 0.150);                                // adjustment latch
  for (const s of [-1, 1]) { dScrew(g, s * 0.021, -0.070, 0.262); dScrew(g, s * 0.021, CY - 0.004, 0.120); }

  /* ---- the receiver: angular sage-green body, windows, a screen ---- */
  dProf(g, body, [[-0.105, -0.020], [0.100, -0.020], [0.100, 0.082], [0.075, 0.094], [-0.030, 0.094], [-0.070, 0.086], [-0.105, 0.062]], 0.092, 0.006);
  dProf(g, dk, [[-0.098, -0.026], [0.096, -0.026], [0.096, -0.018], [-0.098, -0.018]], 0.088, 0.002);   // the seam with the lower
  for (const s of [-1, 1]){
    const X = s * 0.0475;
    /* window cut-outs: a big triangle forward, a slot behind, a small trapezoid low */
    dProf(g, hole, [[0.020, 0.030], [0.088, 0.030], [0.088, 0.074]], 0.004, 0.0005, X, 0, 0);
    dProf(g, dk,   [[0.016, 0.026], [0.092, 0.026], [0.092, 0.080], [0.084, 0.080], [0.084, 0.034], [0.016, 0.034]], 0.005, 0.0005, X, 0, 0);
    dProf(g, hole, [[-0.090, 0.030], [-0.050, 0.030], [-0.056, 0.060], [-0.090, 0.050]], 0.004, 0.0005, X, 0, 0);
    dProf(g, hole, [[-0.020, -0.012], [0.040, -0.012], [0.034, 0.006], [-0.014, 0.006]], 0.004, 0.0005, X, 0, 0);
    for (const [z, y] of [[0.085, 0.080], [-0.085, 0.072], [0.085, -0.008], [-0.085, -0.008], [0.0, 0.010]]) dScrew(g, X + s * 0.001, y, z);
  }
  /* the status screen and two buttons, on the right as in Jack's picture */
  { const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.023), new THREE.MeshBasicMaterial({ map: airScreenTex(), toneMapped: false }));
    sc.rotation.y = Math.PI / 2; sc.position.set(0.0485, 0.066, -0.010); dAdd(g, sc);
    dBox(g, dk, 0.003, 0.029, 0.058, 0.0470, 0.066, -0.010);                             // bezel
    for (const z of [-0.052, -0.068]){ dBox(g, dk, 0.003, 0.014, 0.012, 0.0470, 0.066, z);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.009, 0.008), dmat('airbtn', 0x2bff7a, 0, 0.4, { emissive: 0x18c050, emissiveIntensity: 1.2 }));
      b.position.set(0.0490, 0.066, z); dAdd(g, b); glows.push(b); } }
  dDecal(g, 'AC-7 VORTEX  PRESS 300', -0.0486, 0.040, -0.012, 0.11, 0.009, -1);
  dDecal(g, 'AC-7 VORTEX  PRESS 300', 0.0486, 0.040, -0.012, 0.11, 0.009, 1);
  /* a charge light per charge on the left flank: cyan while it is in hand */
  const leds = [];
  for (let i = 0; i < AIRC.charges; i++){
    dBox(g, dk, 0.004, 0.012, 0.016, -0.0478, 0.066, 0.020 - i * 0.022);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.008, 0.012), new THREE.MeshBasicMaterial({ color: 0x7fe6ff }));
    led.position.set(-0.0500, 0.066, 0.020 - i * 0.022); dAdd(g, led); leds.push(led);
  }
  /* ---- the grip: finger grooves, a grey frame behind, a guard and trigger ---- */
  dProf(g, rub, [[-0.032, -0.018], [-0.078, -0.018], [-0.098, -0.050], [-0.118, -0.150], [-0.074, -0.160], [-0.070, -0.140],
                 [-0.062, -0.128], [-0.068, -0.112], [-0.060, -0.098], [-0.066, -0.082], [-0.056, -0.066], [-0.060, -0.050], [-0.044, -0.034]], 0.036, 0.005);
  dProf(g, grey, [[-0.080, -0.020], [-0.100, -0.050], [-0.122, -0.150], [-0.108, -0.152], [-0.090, -0.060], [-0.074, -0.026]], 0.040, 0.004);
  dBox(g, grey, 0.040, 0.010, 0.050, 0, -0.158, 0.100, -0.25);                           // the grip's base plate
  dProf(g, dk, [[0.012, -0.018], [-0.034, -0.022], [-0.034, -0.056], [0.004, -0.060], [0.020, -0.040]], 0.009, 0.0015);   // guard
  dBox(g, st, 0.006, 0.026, 0.007, 0, -0.036, 0.012, 0.3);                                // trigger
  dBox(g, st, 0.010, 0.010, 0.016, -0.046, 0.006, 0.040);                                 // safety

  /* ---- the rail and the carry ring ---- */
  dRail(g, dk, CY + 0.064, -0.230, 0.070, 0.024);
  dBox(g, dk, 0.020, 0.010, 0.050, 0, CY + 0.076, -0.040);                                // ring mount
  { const r = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0035, 10, 28), st); r.rotation.y = Math.PI / 2; r.position.set(0, CY + 0.101, -0.040); dAdd(g, r); }
  for (const z of [-0.022, -0.058]) dScrew(g, 0, CY + 0.0815, z, 'y', 0.003);
  { const tag = new THREE.Mesh(new THREE.BoxGeometry(0.0255, 0.008, 0.050), dmat('airhaz', 0xc8a020, 0.2, 0.5)); tag.position.set(0, CY + 0.070, -0.170); dAdd(g, tag); }
  dDecal(g, '! HIGH PRESSURE', -0.0130, CY + 0.070, -0.170, 0.046, 0.006, -1);

  /* ---- the compressor: a black core, ribs, cyan light between them ---- */
  dTube(g, dk, 0.050, 0.150, 0, CY, -0.175, 0.050, 32);
  const ribZ = [];
  for (let i = 0; i < 7; i++){ const z = -0.108 - i * 0.0215; ribZ.push(z);
    dTube(g, rub, 0.064, 0.011, 0, CY, z, 0.064, 36);
    dTube(g, dk, 0.0655, 0.004, 0, CY, z, 0.0655, 36); }
  for (let i = 0; i < 6; i++){
    const z = (ribZ[i] + ribZ[i + 1]) / 2;
    for (const c of [Math.PI, 0]){                                         // a band of light each side
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.0540, 0.0040, 6, 18, 1.1), glow);
      arc.rotation.z = c - 0.55; arc.position.set(0, CY, z); dAdd(g, arc); }
  }
  dTube(g, st, 0.056, 0.012, 0, CY, -0.096, 0.056, 32);                                   // ring to the receiver
  /* the slotted collar between the compressor and the bell */
  dTube(g, st, 0.059, 0.026, 0, CY, -0.262, 0.059, 36);
  for (let i = 0; i < 22; i++){ const a = i / 22 * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.004, 0.018), hole);
    s.position.set(Math.cos(a) * 0.0592, CY + Math.sin(a) * 0.0592, -0.262); s.rotation.z = a; dAdd(g, s); }
  dTube(g, dk, 0.061, 0.006, 0, CY, -0.247, 0.061, 36);
  dTube(g, dk, 0.061, 0.006, 0, CY, -0.277, 0.061, 36);

  /* ---- the bell: a flared horn of brushed steel ---- */
  const B0 = -0.280, BL = 0.360, R0 = 0.060, R1 = 0.132;
  const rAt = t => R0 + (R1 - R0) * (0.55 * t + 0.45 * t * t);   // a cone, flaring a little at the mouth                     // t 0 at the collar, 1 at the mouth
  { const pts = [], ptsIn = [];
    for (let i = 0; i <= 24; i++){ const t = i / 24; pts.push(new THREE.Vector2(rAt(t), t * BL)); ptsIn.push(new THREE.Vector2(rAt(t) - 0.0035, t * BL)); }
    const outer = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), bell);
    outer.rotation.x = -Math.PI / 2; outer.position.set(0, CY, B0); dAdd(g, outer);
    const inner = new THREE.Mesh(new THREE.LatheGeometry(ptsIn, 64), M_AIRBIN());
    inner.rotation.x = -Math.PI / 2; inner.position.set(0, CY, B0); dAdd(g, inner); }
  const onBell = (t, a, lift) => new THREE.Vector3(Math.cos(a) * (rAt(t) + (lift || 0)), CY + Math.sin(a) * (rAt(t) + (lift || 0)), B0 - t * BL);
  const bellN = a => new THREE.Vector3(Math.cos(a), Math.sin(a), 0.16).normalize();
  /* the lip: a heavy dark rim and a thin bright edge inside it */
  { const lip = new THREE.Mesh(new THREE.TorusGeometry(R1 + 0.002, 0.0075, 10, 64), dk); lip.position.set(0, CY, B0 - BL); dAdd(g, lip);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(R1 - 0.006, 0.0022, 6, 64), st); edge.position.set(0, CY, B0 - BL + 0.002); dAdd(g, edge); }
  /* a band of rivets near the mouth and another by the collar */
  { const rv = new THREE.SphereGeometry(0.0028, 6, 4);
    for (const [t, n] of [[0.93, 36], [0.05, 20]])
      for (let i = 0; i < n; i++){ const a = i / n * Math.PI * 2;
        const m = new THREE.Mesh(rv, st); m.position.copy(onBell(t, a, 0.0006)); dAdd(g, m); } }
  dTube(g, dk, R0 + 0.004, 0.012, 0, CY, B0 - 0.012, R0 + 0.006, 48);                    // the band at the bell's root
  /* triangular vents, three a side, and a cluster of bleed holes low on each side */
  { const tri = new THREE.Shape(); tri.moveTo(0, 0.011); tri.lineTo(-0.010, -0.007); tri.lineTo(0.010, -0.007); tri.closePath();
    const triG = new THREE.ShapeGeometry(tri), dot = new THREE.CircleGeometry(0.0032, 10);
    for (const side of [Math.PI, 0]){
      for (const [t, da, rot] of [[0.30, 0.0, 0], [0.55, 0.42, Math.PI / 2], [0.55, -0.42, -Math.PI / 2], [0.80, 0.0, Math.PI]]){
        const a = side + da, m = new THREE.Mesh(triG, hole);
        airOnSurface(g, m, onBell(t, a, 0.0008), bellN(a)); m.rotateZ(rot); }
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++){
        const t = 0.40 + c * 0.032, a = side + (side ? 0.95 : -0.95) + (r - 1.5) * 0.06;   // low on each side
        airOnSurface(g, new THREE.Mesh(dot, hole), onBell(t, a, 0.0008), bellN(a)); }
    } }
  /* the next charge, waiting in the mouth, and the cyan ring that holds it */
  { const c = airSwirl(0.075, 1); c.position.set(0, CY, B0 - BL + 0.05); dAdd(g, c); anim.core = c; }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(R1 - 0.012, 0.0035, 6, 64), glow); ring.position.set(0, CY, B0 - BL + 0.012); dAdd(g, ring); }

  /* ---- the pressure tank: olive, banded, a gauge at each end ---- */
  const TY = -0.075, TZ = -0.105, TL = 0.235, TR = 0.037;
  dTube(g, tank, TR, TL, 0, TY, TZ, TR, 28);
  for (const s of [-1, 1]){ const cap = new THREE.Mesh(new THREE.SphereGeometry(TR, 24, 14), tank);
    cap.scale.set(1, 1, 0.55); cap.position.set(0, TY, TZ + s * TL / 2); dAdd(g, cap); }
  for (const z of [TZ - 0.060, TZ + 0.060]){
    dTube(g, st, TR + 0.0025, 0.014, 0, TY, z, TR + 0.0025, 28);
    dBox(g, st, 0.012, 0.010, 0.020, -TR - 0.004, TY + 0.010, z);                       // the clamp's buckle
    dScrew(g, -TR - 0.0105, TY + 0.010, z);
    dBox(g, dk, 0.014, 0.030, 0.012, 0, TY + TR + 0.012, z); }                          // hanger up to the receiver
  dDecal(g, 'N2  300 BAR  DO NOT HEAT', -TR - 0.0008, TY - 0.004, TZ, 0.075, 0.007, -1);
  dDecal(g, 'N2  300 BAR  DO NOT HEAT', TR + 0.0008, TY - 0.004, TZ, 0.075, 0.007, 1);
  /* gauges: one on the tank's nose looking forward, one on the left by the valve */
  const gauge = (x, y, z, ry, r) => { const gg = new THREE.Group(); gg.position.set(x, y, z); gg.rotation.y = ry; dAdd(g, gg);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.008, 24), st); rim.rotation.x = Math.PI / 2; gg.add(rim);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 24), dmat('airface2', 0x0b1a1e, 0, 0.5)); face.position.z = 0.0042; gg.add(face);
    const arcG = new THREE.Mesh(new THREE.RingGeometry(r * 0.55, r * 0.72, 20, 1, -0.9, 3.6), glow); arcG.position.z = 0.0046; gg.add(arcG);
    const nd = new THREE.Group(); nd.position.z = 0.005; gg.add(nd);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.0016, r * 0.75, 0.0008), dmat('airneedle2', 0xff5a3c, 0, 0.5, { emissive: 0x802010 }));
    needle.position.y = r * 0.3; nd.add(needle);
    gg.children.forEach(o => o.frustumCulled = false); return nd; };
  gauge(0, TY, TZ - TL / 2 - TR * 0.55 - 0.002, Math.PI, 0.019);
  const needle = gauge(TR + 0.012, TY + 0.012, TZ + TL / 2 - 0.010, Math.PI / 2, 0.016);
  dTube(g, st, 0.007, 0.022, TR + 0.004, TY + 0.012, TZ + TL / 2 - 0.010);               // its stem
  dTube(g, st, 0.010, 0.026, 0, TY, TZ + TL / 2 + 0.030);                                 // valve on the tail
  { const kn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.010, 16), M_RED()); kn.rotation.x = Math.PI / 2; kn.position.set(0, TY, TZ + TL / 2 + 0.045); dAdd(g, kn); }
  /* the braided hose: tank tail, round the right side, up into the compressor */
  { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.022, TY + 0.030, TZ + TL / 2 - 0.020), new THREE.Vector3(0.050, TY + 0.040, TZ + TL / 2 - 0.040),
      new THREE.Vector3(0.062, TY + 0.036, -0.120), new THREE.Vector3(0.056, CY - 0.050, -0.200), new THREE.Vector3(0.040, CY - 0.034, -0.232)]);
    dAdd(g, new THREE.Mesh(new THREE.TubeGeometry(c, 48, 0.0068, 10, false), M_AIRHOSE()));
    const ringG = new THREE.TorusGeometry(0.0072, 0.0014, 4, 12);
    for (let i = 1; i < 40; i++){ const p = c.getPointAt(i / 40), tg = c.getTangentAt(i / 40);
      const m = new THREE.Mesh(ringG, M_AIRGREY()); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg); dAdd(g, m); }
    for (const t of [0, 1]){ const p = c.getPointAt(t), tg = c.getTangentAt(t);
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.020, 12), st); f.position.copy(p);
      f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tg); dAdd(g, f); } }

  /* ---- it lives: the charge turns, the light breathes ---- */
  let last = -1;
  anim.core.userData.core.onBeforeRender = () => {
    const now = performance.now() / 1000; if (now === last) return; const dt = last < 0 ? 0.016 : Math.min(0.1, now - last); last = now;
    airSwirlSpin(anim.core, dt, now);
    glow.emissiveIntensity = 1.6 + Math.sin(now * 3.1) * 0.4;
  };
  if (first){ AIR_VM.core = anim.core; AIR_VM.needle = needle; AIR_VM.leds = leds; AIR_VM.vanes = null; }
  return { g, grip: [0, -0.080, 0.075], fore: [0, TY - TR - 0.010, -0.170], mag: null, magAt: [0, -0.16, -0.10],
           aimTop: CY + 0.101,
           vm: { x: 0.15, y: -0.125, z: -0.47, adsZ: 0.1, rx: 0.03, ry: 0.07, rz: -0.03, viewFov: 0, motion: 0.6 } };
}
mountGun(AIRCHG, drawAirCharge());
/* both gloves on it when they load, as Salvo's launcher (salvo.js salvoGlove) */
function airGlove(b){
  const rOff = b.right.position.clone().sub(new THREE.Vector3().fromArray(PAC9_GRIP));
  const lOff = b.left.position.clone().sub(new THREE.Vector3().fromArray(PAC9_FORE));
  const r = VM_RIGS[AIRCHG]; if (!r || !r.right.parent) return;
  const parent = r.right.parent, right = b.right.clone(), left = b.left.clone();
  right.position.copy(r.grip).add(rOff);
  const foreBottom = r.fore.clone(); foreBottom.y += 0.01;
  left.position.copy(foreBottom).add(lOff);
  parent.remove(r.right); parent.remove(r.left); parent.add(right, left);
  r.grip = right.position.clone(); r.fore = left.position.clone(); r.right = right; r.left = left;
}
{ const _glove = gloveEveryGun;
  gloveEveryGun = function(b){ _glove(b); airGlove(b); };
  if (PAC9_BUILT) airGlove(PAC9_BUILT); }
/* the projector's own life: the charge in the mouth spins, shrinks to
   nothing when fired and swells back when another is in hand; the vanes
   whirl after a shot; the gauge reads the charges */
function airVmFrame(dt){
  if (!AIR_VM.core) return;
  const have = abilityCharges[AIRCHG] | 0, want = have > 0 ? 1 : 0;
  AIR_VM.coreK += (want - AIR_VM.coreK) * Math.min(1, dt * 1000 / AIRV.coreRegenMs * (want ? 1 : 4));
  AIR_VM.core.visible = AIR_VM.coreK > 0.03;
  AIR_VM.core.scale.setScalar(Math.max(0.001, AIR_VM.coreK));
  airSwirlSpin(AIR_VM.core, dt, performance.now() / 1000);
  AIR_VM.spin = Math.max(2, AIR_VM.spin - dt * 40);
  if (AIR_VM.vanes) AIR_VM.vanes.rotation.z += AIR_VM.spin * dt;
  AIR_VM.leds.forEach((l, i) => l.material.color.setHex(i < have ? 0x7fe6ff : 0x10262c));
  if (AIR_VM.needle){ const tgt = -1.9 + 3.0 * (have / AIRC.charges); AIR_VM.needle.rotation.z += ((-tgt) - AIR_VM.needle.rotation.z) * Math.min(1, dt * 6); }
}

/* ---------- charges in flight ----------
   Every charge on screen is one of these: yours (predicted here, and the
   only kind the range has) or someone else's in a match (from 'acfly').
   All of them stop on what they meet, so none is drawn through a wall;
   only yours (and the range's) BURST here. Someone else's burst is drawn
   when the server says where it happened ('acburst'). */
const airs = [];
let airSeq = 1;
const _airRay = new THREE.Raycaster();
const airDone = new Map();          // your charge id -> the time it burst here, so the server's burst is not drawn twice
function airDmgAt(d){ return d >= AIRC.radius ? 0 : d <= AIRC.full ? AIRC.dmg : Math.round(AIRC.dmg * (1 - (d - AIRC.full) / (AIRC.radius - AIRC.full))); }
function airMakeFlying(id, by, pos, dir, mine, show){
  const mesh = airSwirl(AIRV.r, 1); mesh.position.copy(show || pos); scene.add(mesh);
  const trail = [];
  for (let i = 0; i < AIRV.trail; i++){
    const m = new THREE.Mesh(new THREE.SphereGeometry(AIRV.r * (0.75 - i * 0.05), 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true,
      opacity: 0.16 * (1 - i / AIRV.trail), blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(mesh.position); m.frustumCulled = false; scene.add(m); trail.push(m);
  }
  const a = { id, by, mine, pos: pos.clone(), dir: dir.clone(), left: AIRC.range, mesh, trail, t: 0,
              off: show ? show.clone().sub(pos) : new THREE.Vector3(), stopped: false, hum: 0 };
  airs.push(a);
  return a;
}
function airDispose(a){
  scene.remove(a.mesh); a.mesh.traverse(o => { if (o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  for (const m of a.trail){ scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
}
/* G IS NOT AN EQUIP (Jack, 2026-12-05: "g is not a equip, it a straight
   away release"): pressing G releases a charge at once, down the crosshair,
   whatever is in your hands - like the zone on X. Blast's AGENTS.g is the
   string 'aircharge', so input.js sends G here through useAgentKey; the
   charges still live in abilityCharges[AIRCHG] (the slot is only a counter
   and the WEAPONS page's model now - it is never equipped). */
function airChargeKey(){
  if (gameState !== 'playing' || !me.alive || paused || (typeof playLoading !== 'undefined' && playLoading)) return;
  if ((typeof missileOn === 'function' && missileOn()) || (typeof camBotOn === 'function' && camBotOn())) return;
  abilityTick();
  if (abilityCharges[AIRCHG] <= 0){ Sfx.empty(); return; }
  if (!training('noCooldown')){ abilityCharges[AIRCHG]--; abilityRecharge[AIRCHG].push(performance.now() + AIRC.cdMs); }
  Sfx.shoot(WEAPONS[AIRCHG]);
  fireAirCharge();
  updateHUD();
}
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){ if (k === 'aircharge') return airChargeKey(); return _useAgentKey(k); }; }
/* the release itself (the charge is already spent) */
function fireAirCharge(){
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ')).normalize();
  /* it flies ON the aim line (the crosshair is where it goes at any range,
     as the bolts do); only its look starts low and right of the view, where
     the hand is, and joins the line over its first 0.15s */
  const o = camera.position.clone().addScaledVector(dir, 0.05);   // from the eye, so a wall at arm's length is not behind it
  const show = new THREE.Vector3(0.16, -0.2, -0.55).applyQuaternion(camera.quaternion).add(camera.position);
  const id = (airSeq = (airSeq + 1) & 0xffff) || 1;
  airMakeFlying(id, typeof myId !== 'undefined' ? myId : 'me', o, dir, true, show);
  AIR_VM.spin = 60;
  if (gameMode === 'mp' && socket) socket.emit('aircharge', { id, ox: o.x, oy: o.y, oz: o.z, dx: dir.x, dy: dir.y, dz: dir.z });
}
/* What a charge meets this step: the arena's meshes, a body (the range's
   targets, or the players drawn in a match - never the thrower), the floor. */
function airHitT(a, len){
  let best = Infinity;
  _airRay.set(a.pos, a.dir); _airRay.far = len + 0.1;
  const h = _airRay.intersectObjects(wallMeshes, false)[0]; if (h) best = h.distance;
  const r = AIRC.bodyR;
  if (gameMode !== 'mp'){
    for (const b of localBots){ if (!b.alive) continue;
      const rr = r * botS(b), by = botY(b), hb = segBoxHit(a.pos, a.dir, len + 0.1, { minx: b.x - rr, maxx: b.x + rr, miny: by, maxy: by + 1.8 * botS(b), minz: b.z - rr, maxz: b.z + rr });
      if (hb && hb.t > 0.02 && hb.t < best) best = hb.t; }
  } else {
    for (const [id, o] of others){ if (!o.alive || id === a.by || !o.mesh.visible) continue;
      const p = o.mesh.position, hb = segBoxHit(a.pos, a.dir, len + 0.1, { minx: p.x - r, maxx: p.x + r, miny: p.y, maxy: p.y + 1.8, minz: p.z - r, maxz: p.z + r });
      if (hb && hb.t > 0.02 && hb.t < best) best = hb.t; }
    if (a.by !== myId && me.alive){                         // someone else's: it stops on you too
      const hb = segBoxHit(a.pos, a.dir, len + 0.1, { minx: me.x - r, maxx: me.x + r, miny: me.feetY, maxy: me.feetY + 1.8, minz: me.z - r, maxz: me.z + r });
      if (hb && hb.t > 0.02 && hb.t < best) best = hb.t; }
  }
  if (a.dir.y < 0 && a.pos.y > 0) best = Math.min(best, a.pos.y / -a.dir.y);
  return best;
}
function updateAirCharges(dt){
  airVmFrame(dt);
  const now = performance.now();
  for (let i = airs.length - 1; i >= 0; i--){
    const a = airs[i]; a.t += dt;
    if (a.stopped){                                   // someone else's, waiting on the server's burst; gone if it never comes
      a.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 10));
      if (a.t - a.stoppedAt > 0.6){ airDispose(a); airs.splice(i, 1); }
      continue;
    }
    const step = Math.min(AIRC.speed * dt, a.left), hit = airHitT(a, step);
    if (hit <= step){
      a.pos.addScaledVector(a.dir, Math.max(0, hit - 0.06));
      if (a.mine || gameMode !== 'mp'){ airs.splice(i, 1); airDispose(a); airBurstHere(a.pos.x, a.pos.y, a.pos.z, a.id, true); continue; }
      a.stopped = true; a.stoppedAt = a.t; a.mesh.position.copy(a.pos); continue;
    }
    a.pos.addScaledVector(a.dir, step); a.left -= step;
    if (a.left <= 0){
      if (a.mine || gameMode !== 'mp'){ airs.splice(i, 1); airDispose(a); airBurstHere(a.pos.x, a.pos.y, a.pos.z, a.id, true); continue; }
      a.stopped = true; a.stoppedAt = a.t; continue;
    }
    /* drawn: from the bell onto the aim line over its first 0.15s */
    const k = Math.max(0, 1 - a.t / 0.15);
    a.mesh.position.copy(a.pos).addScaledVector(a.off, k * k);
    airSwirlSpin(a.mesh, dt, now / 1000 + a.id);
    a.mesh.rotation.z += dt * 6;
    for (let j = a.trail.length - 1; j > 0; j--) a.trail[j].position.lerp(a.trail[j - 1].position, Math.min(1, dt * 40));
    a.trail[0].position.lerp(a.mesh.position, Math.min(1, dt * 50));
    if ((a.hum -= dt) <= 0){ a.hum = 0.18; if (!a.mine) Sfx.airFly({ x: a.pos.x, z: a.pos.z }); }
  }
  updateAirBursts(dt); updateAirPuffs(dt);
  if (airDone.size > 40) for (const [k, t] of airDone) if (now - t > 5000) airDone.delete(k);
}

/* ---------- the burst ----------
   Drawn: a bright pop at the heart, a pale shell that swells to the real
   radius and is gone in half a second, a ring rolling out along the ground
   when it is near enough to it, and dust thrown out from the middle. */
const airBursts = [];
function airBurstFx(x, y, z){
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const mk = (geo, color, op, side) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: side || THREE.FrontSide,
    blending: THREE.AdditiveBlending, depthWrite: false })); m.frustumCulled = false; g.add(m); return m; };
  const pop = mk(new THREE.SphereGeometry(1, 16, 12), 0xf2fdff, 0.85);
  const shell = mk(new THREE.SphereGeometry(1, 28, 18), 0x7fd6ff, 0.28, THREE.BackSide);
  const front = mk(new THREE.SphereGeometry(1, 28, 18), 0xbfeeff, 0.10);
  const ground = (typeof fireFloor === 'function') ? fireFloor(x, z, y + 0.3) : 0;
  let ring = null;
  if (y - ground < 2.2){
    ring = mk(new THREE.RingGeometry(0.82, 1, 48, 1), 0xd8f6ff, 0.5, THREE.DoubleSide);
    ring.rotation.x = -Math.PI / 2; ring.position.y = ground - y + 0.06;
  }
  const dust = [];
  for (let i = 0; i < AIRV.dustN; i++){
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16 + Math.random() * 0.14, 8, 6), new THREE.MeshLambertMaterial({ color: 0x9c958a, transparent: true, opacity: 0.4, depthWrite: false }));
    const a = Math.random() * Math.PI * 2, up = (ring ? 0.15 : -0.6) + Math.random() * (ring ? 0.6 : 1.2);
    const v = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize().multiplyScalar(7 + Math.random() * 6);
    m.position.set(0, ring ? ground - y + 0.2 : 0, 0); m.frustumCulled = false; g.add(m); dust.push({ m, v });
  }
  airBursts.push({ g, pop, shell, front, ring, dust, t: 0 });
}
function updateAirBursts(dt){
  for (let i = airBursts.length - 1; i >= 0; i--){
    const b = airBursts[i]; b.t += dt;
    const T = AIRV.burstMs / 1000, k = Math.min(1, b.t / T), e = 1 - Math.pow(1 - k, 3), R = AIRC.radius;
    b.pop.scale.setScalar(0.25 + 0.9 * Math.min(1, b.t / 0.08)); b.pop.material.opacity = 0.85 * Math.max(0, 1 - b.t / 0.14);
    b.shell.scale.setScalar(0.3 + R * e); b.shell.material.opacity = 0.28 * (1 - k);
    b.front.scale.setScalar(0.3 + R * e * 0.98); b.front.material.opacity = 0.10 * (1 - k) * (1 - k);
    if (b.ring){ b.ring.scale.setScalar(0.4 + R * 1.15 * e); b.ring.material.opacity = 0.5 * (1 - k); }
    for (const d of b.dust){ d.m.position.addScaledVector(d.v, dt); d.v.multiplyScalar(Math.exp(-4.5 * dt)); d.v.y -= 2 * dt;
      d.m.scale.setScalar(1 + b.t * 3); d.m.material.opacity = 0.4 * Math.max(0, 1 - b.t / 0.9); }
    if (b.t > 0.95){ scene.remove(b.g); b.g.traverse(o => { if (o.isMesh){ o.geometry.dispose(); o.material.dispose(); } }); airBursts.splice(i, 1); }
  }
}
/* A burst seen here: yours (predicted) or the range's, or a match's from the
   server. `local` marks the first kind: it does the range's damage, and
   decides your own launch at once rather than a round trip later. */
function airBurstHere(x, y, z, id, local){
  if (local && gameMode === 'mp') airDone.set(id, performance.now());
  airBurstFx(x, y, z);
  Sfx.airBurst({ x, z });
  airNearShake(x, y, z);
  airLaunchMe(x, y, z);
  if (gameMode !== 'mp'){ airRangeHits(x, y, z); airDouseLocal(x, y, z); }
}
/* close to a burst the view jolts (a dip, the landing spring) */
function airNearShake(x, y, z){
  const d = Math.hypot(me.x - x, me.feetY + 1 - y, me.z - z);
  if (d < AIRC.radius * 2.2 && typeof landV !== 'undefined') landV -= 1.6 * (1 - d / (AIRC.radius * 2.2));
}
/* Your own launch. Inside AIRC.selfR of your body the burst throws you
   along the line from it to your middle: from under your feet, straight up
   at launchV (a 5m rise); from a wall at chest height, mostly back off it
   with a hop. Your vertical speed is REPLACED, not added to - falling into
   it stops the fall - and the fall's count restarts here (and fallFlags
   tells the server). A double jump is still yours after it. */
function airLaunchMe(x, y, z){
  if (!me.alive || myAgent !== 'blast') return;
  /* how far: to the NEAREST part of you (feet to head), not your middle -
     mid-jump the ground under you is your feet's distance away, and the
     middle put it out of reach at the top of a jump (Jack: "doesnt work
     when i jump"). Which way: from the burst to your middle. */
  const cx = me.x, cy = me.feetY + 0.9, cz = me.z, dx = cx - x, dy = cy - y, dz = cz - z;
  const near = Math.max(me.feetY, Math.min(me.feetY + 1.8, y)), d = Math.hypot(cx - x, near - y, cz - z);
  if (d >= AIRC.selfR) return;
  const k = d <= AIRC.selfFull ? 1 : 1 - (1 - AIRC.selfEdge) * (d - AIRC.selfFull) / (AIRC.selfR - AIRC.selfFull);
  /* above your middle it pushes from the nearest part of you instead, so a
     wall hit high up throws you back off it rather than mostly down */
  const ey = y > cy ? near - y : dy;
  const dm = Math.hypot(dx, ey, dz), n = dm > 0.05 ? { x: dx / dm, y: ey / dm, z: dz / dm } : { x: 0, y: 1, z: 0 };
  /* every angle: below your head it throws you UP (at least 0.3 of the
     launch, so a burst at eye height on a wall beside you is still a hop);
     over your head - a low ceiling, a slab above - it drives you DOWN,
     which off the ground is a slam back to the floor */
  if (y < me.feetY + 1.8){ me.vy = Math.max(me.vy, AIRC.launchV * k * Math.max(0.3, n.y)); me.onGround = false; me.jumped = true; me.jumpsUsed = 1; }   // one jump spent: Blast's double jump is still there
  else if (!me.onGround && y - me.feetY - 1.8 > 1.5 * Math.hypot(cx - x, cz - z)) me.vy = Math.min(me.vy, 0.5 * AIRC.launchV * k * Math.min(-0.3, n.y));   // half: a slam, not a spike
  /* (only when it is really OVER you: a wall hit above head height keeps
     your fall as it is and just throws you back off it) */
  /* the shove along the ground: a velocity of its own that dies away over
     pushMs (loop.js airPushT), so the ground's friction cannot eat it -
     a wall at your shoulder throws you back off it */
  const hz = Math.hypot(n.x, n.z);
  /* ON TOP of the speed you already have (Jack: "should not take away any
     acceleration"): moving fast and thrown the same way, you go faster;
     thrown sideways, you keep your run and drift; only a throw against
     your run slows it. loop.js eases toward airPushBase + the push. */
  if (hz > 0.05){
    airPushDir.set(n.x / hz, 0, n.z / hz); airPushV = AIRC.selfPush * k * hz; airPushT = AIRC.pushMs / 1000;
    /* OFF A WALL it deflects: all the speed you had, whichever way, is
       turned to point away from the wall and the push goes on top (Jack:
       "it deflects all the speed into the direction together with the
       speed it gives"). Run or dash into a wall, fire, and you come off it
       at your run plus the throw. A wall burst is one off the floor beside
       you; a burst on the floor keeps the add-to-your-run rule above. The
       dash, roll or slide that was carrying you ends: its speed is now
       the deflected base. */
    const wall = y > me.feetY + 0.25 && hz > 0.5;
    if (wall){
      const sp = Math.hypot(me.hv.x, me.hv.z);
      airPushBase.set(airPushDir.x * sp, 0, airPushDir.z * sp);
      me.hv.set(airPushBase.x, 0, airPushBase.z);
      if (typeof dashT !== 'undefined'){ dashT = 0; rollT = 0; slideT = 0; }
    } else airPushBase.set(me.hv.x, 0, me.hv.z);
  }
  me.fallPeak = me.feetY; me.acAt = performance.now();
  Sfx.airLaunch();
}
/* The range: its targets take the damage (cover stops it, as on the
   server); they are not pushed - the bots are left as they are. */
function airRangeHits(x, y, z){
  const o = new THREE.Vector3(x, y, z);
  for (const b of localBots){
    if (!b.alive) continue;
    const chest = new THREE.Vector3(b.x, botY(b) + 1.05 * botS(b), b.z), d = chest.distanceTo(o), dmg = airDmgAt(d);
    if (d >= AIRC.radius) continue;
    _airRay.set(o, chest.clone().sub(o).normalize()); _airRay.far = d;
    if (_airRay.intersectObjects(wallMeshes, false).length) continue;
    clearBurnFx(b); b.burnDps = 0; b.burnUntil = 0; b.inFire = false;   // a burning target stops burning
    if (!dmg) continue;
    b.hp -= dmg; hitmark('torso'); Sfx.hit('torso');
    if (b.hp <= 0 && b.alive){ b.alive = false; b.mesh.visible = false; extinguish(b);
      localKills++; creditKill(); updateHUD(); setTimeout(() => respawnLocalBot(b), 2000); }
  }
}
/* Fire it reaches goes out: on the range decided here, in a match by the
   server (its 'acburst' lists the pools). A hiss and a puff of steam. */
function airDouseAt(f){
  const p = f.g.position;
  Sfx.douse({ x: p.x, z: p.z });
  for (let i = 0; i < 5; i++) airSteam(p.x + (Math.random() - 0.5) * f.r, p.y + 0.2, p.z + (Math.random() - 0.5) * f.r);
  removeGroundFire(f);
}
function airDouseLocal(x, y, z){
  for (const f of groundFires.slice()){
    const p = f.g.position;
    if (Math.abs(p.y - y) > 2.6 || Math.hypot(p.x - x, p.z - z) > AIRC.radius + f.r * 0.5) continue;
    airDouseAt(f);
  }
}
const airPuffs = [];
function airSteam(x, y, z){
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshLambertMaterial({ color: 0xd8d8d4, transparent: true, opacity: 0.45, depthWrite: false }));
  m.position.set(x, y, z); scene.add(m);
  airPuffs.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.2, (Math.random() - 0.5) * 1.2), t: 0 });
}
function updateAirPuffs(dt){
  for (let i = airPuffs.length - 1; i >= 0; i--){
    const p = airPuffs[i]; p.t += dt;
    p.m.position.addScaledVector(p.v, dt); p.v.multiplyScalar(Math.exp(-1.5 * dt));
    p.m.scale.setScalar(1 + p.t * 2.5); p.m.material.opacity = 0.45 * Math.max(0, 1 - p.t / 1.4);
    if (p.t > 1.4){ scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); airPuffs.splice(i, 1); }
  }
}

/* ---------- a match: the server's word ---------- */
function onAcFly(d){
  if (!d || d.by === myId) return;
  airMakeFlying(d.id, d.by, new THREE.Vector3(d.x, d.y, d.z), new THREE.Vector3(d.dx, d.dy, d.dz), false, null);
  Sfx.shoot(WEAPONS[AIRCHG], { x: d.x, z: d.z });
}
function onAcBurst(d){
  if (!d) return;
  const i = airs.findIndex(a => a.id === d.id && a.by === d.by);
  if (i >= 0){ airDispose(airs[i]); airs.splice(i, 1); }
  /* the fire it put out, whoever's it was */
  for (const q of (d.out || [])){
    let best = null, bd = 0.8;
    for (const f of groundFires){ const p = f.g.position, e = Math.hypot(p.x - q[0], p.z - q[2]) + Math.abs(p.y - q[1]) * 0.5; if (e < bd){ bd = e; best = f; } }
    if (best) airDouseAt(best);
  }
  if (d.by === myId && airDone.has(d.id)) return;      // drawn already, the moment it burst here
  if (d.by === myId) airDone.set(d.id, performance.now());
  airBurstFx(d.x, d.y, d.z); Sfx.airBurst({ x: d.x, z: d.z }); airNearShake(d.x, d.y, d.z);
  if (d.by === myId) airLaunchMe(d.x, d.y, d.z);          // the server's burst came first (it met someone ours did not)
}

/* ---------- being thrown ----------
   The server has already moved you (and bumped `tp`); 'acknock' arrives
   just before the snapshot that carries it. Rather than snap 6m, you are
   slid there along a low arc, and only take the stamp when you arrive: until
   then the server ignores your position packets, so nothing fights it. */
let airKnock = null;
/* your own shove from your own burst (airLaunchMe), run by loop.js */
let airPushT = 0, airPushV = 0;
const airPushDir = new THREE.Vector3();
const airPushBase = new THREE.Vector3();   // your own velocity when the throw began: the push is added to it
function onAcKnock(d){
  if (!d) return;
  airKnock = { tp: d.tp, to: new THREE.Vector3(d.x, d.y, d.z), bx: d.bx, bz: d.bz, from: null, t: 0, T: 0, shock: !!d.shock };
}
/* ---- THE WALL SHOCK (Jack, 2026-12-05: "if the air charge deflects the
   opponent and the opponent hits a wall it will cause a 1s shock") ----
   The server decides it (airBurst: the throw was cut short by something
   solid) and holds you and refuses your actions for AIRC.shockMs from the
   hit. Here: no moving, jumping, shooting or abilities (loop.js, input.js
   ask airShocked()), the picture shakes and a pale flash fades. You can
   still look around. Starts when the slide ends at the wall. */
let airShockUntil = 0, airShockEl = null;
function airShocked(){ return performance.now() < airShockUntil; }
function airShockStart(){
  airShockUntil = performance.now() + AIRC.shockMs;
  me.hv.set(0, 0, 0); rollT = 0; dashT = 0; slideT = 0; airPushT = 0;
  if (typeof wantFire !== 'undefined'){ wantFire = false; semiQueued = false; }
  if (typeof landV !== 'undefined') landV -= 3.2;
  Sfx.airShock();
  if (!airShockEl){ airShockEl = document.createElement('div');
    airShockEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;opacity:0;transition:opacity 1s ease-out;' +
      'background:radial-gradient(ellipse at center, rgba(220,240,255,0.10) 0%, rgba(170,215,255,0.38) 70%, rgba(140,200,255,0.55) 100%)';
    document.body.appendChild(airShockEl); }
  airShockEl.style.transition = 'none'; airShockEl.style.opacity = '1';
  void airShockEl.offsetWidth;                       // restart the fade
  airShockEl.style.transition = 'opacity ' + (AIRC.shockMs / 1000) + 's ease-in'; airShockEl.style.opacity = '0';
}
/* the picture shakes, the camera does not (as mission.js does for 绿洲镇's blast) */
let airShakeSave = null;
function airShockShakeOn(){
  const left = airShockUntil - performance.now(); if (left <= 0) return;
  const a = 0.05 * Math.min(1, left / AIRC.shockMs + 0.25), t = performance.now() / 1000;
  airShakeSave = [camera.position.x, camera.position.y, camera.position.z, camera.rotation.x, camera.rotation.z];
  camera.position.x += Math.sin(t * 47) * a * 0.5; camera.position.y += Math.sin(t * 61 + 1) * a * 0.4; camera.position.z += Math.sin(t * 53 + 2) * a * 0.5;
  camera.rotation.x += Math.sin(t * 38 + 3) * a * 0.30; camera.rotation.z += Math.sin(t * 43) * a * 0.40;
}
function airShockShakeOff(){
  const S = airShakeSave; if (!S) return; airShakeSave = null;
  camera.position.set(S[0], S[1], S[2]); camera.rotation.x = S[3]; camera.rotation.z = S[4];
}
/* someone else shocked: a crackle of air round them where they hit the wall */
function onAcShock(d){
  if (!d || d.id === myId) return;
  const o = others.get(d.id); if (!o || !o.mesh) return;
  setTimeout(() => { const at = o.mesh.position; airSteam(at.x, at.y + 1.5, at.z); Sfx.douse({ x: at.x, z: at.z }); }, AIRC.shockSlideMs);
}
function airKnockTake(mine){
  if (!airKnock || mine.tp !== airKnock.tp || !me.alive) return false;
  if (!airKnock.from){
    airKnock.from = new THREE.Vector3(me.x, me.feetY, me.z);
    const dist = Math.hypot(airKnock.to.x - me.x, airKnock.to.z - me.z);
    if (dist > 12){ airKnock = null; return false; }      // that far is not a throw: take the snap
    airKnock.T = Math.max(0.08, AIRV.slideMs / 1000 * Math.min(1, dist / AIRC.knock));
    Sfx.airLaunch();
    if (typeof landV !== 'undefined') landV -= 2.2;
    rollT = 0; dashT = 0; slideT = 0;
    /* your run goes on under the throw (Jack: "same for them"): carried
       through the slide, wall-checked, and kept after it */
    airKnock.base = airKnock.shock ? { x: 0, z: 0, vy: 0 }                 // into a wall: no run carried on into it
                                   : { x: me.hv.x, z: me.hv.z, vy: me.onGround ? 0 : me.vy };
    airKnock.cx = 0; airKnock.cz = 0;
  }
  return true;
}
function airKnockOn(){ return !!(airKnock && airKnock.from); }
function airKnockStep(dt){
  const K = airKnock; K.t += dt;
  const k = Math.min(1, K.t / K.T), e = 1 - (1 - k) * (1 - k);
  const bx = K.from.x + (K.to.x - K.from.x) * e, bz = K.from.z + (K.to.z - K.from.z) * e;
  me.feetY = K.from.y + (K.to.y - K.from.y) * e + Math.sin(Math.PI * k) * AIRV.slideArc;
  /* the throw's path plus your own run, the run pushed out of walls like any move */
  me.x = bx + K.cx; me.z = bz + K.cz;
  const st = STANCE[me.stance];
  moveInSteps(K.base.x * dt, K.base.z * dt, st, true); wallPush(st, true);
  K.cx = me.x - bx; K.cz = me.z - bz;
  if (k >= 1){
    me.feetY = K.to.y;
    /* you keep your run PLUS what is left of the throw (as Blast's own,
       aircharge.js airLaunchMe): thrown with your run, faster; across it,
       you drift; only against it are you slowed. Then you fall from there. */
    const hx = K.to.x - K.from.x, hz = K.to.z - K.from.z, hd = Math.hypot(hx, hz) || 1;
    const left = 6 * Math.min(1, hd / AIRC.knock);   // (6 m/s: what was left of the old 17 push - opponents unchanged when Blast's own wall throw grew)
    me.hv.set(K.base.x + hx / hd * left, 0, K.base.z + hz / hd * left); me.vy = Math.max(0.5, K.base.vy); me.onGround = false; me.jumped = true; me.fallPeak = me.feetY;
    if (K.shock){ me.hv.set(0, 0, 0); airShockStart(); }                 // slammed into the wall: the shock starts now
    lastTp = K.tp; airKnock = null;
  }
}
function airKnockCancel(){ airKnock = null; }
/* a new round, the range, a fresh start: nothing left flying */
function airReset(){
  while (airs.length) airDispose(airs.pop());
  for (const b of airBursts) scene.remove(b.g);
  for (const p of airPuffs) scene.remove(p.m);
  airBursts.length = 0; airPuffs.length = 0; airKnock = null; airPushT = 0; airShockUntil = 0; airDone.clear(); AIR_VM.coreK = 1;
}

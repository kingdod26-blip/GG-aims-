/* =============================================================
   Crimson X — drawn.js  (after weapons.js, before session.js; unnumbered)

   EVERY MODEL IN THE GAME IS BUILT HERE, IN CODE. There are no model
   files: the five guns, the arms that hold them, and the operator
   everyone plays are all assembled here.

   The first cut was boxes and tubes and looked it. What changed:
   - a gun is a SILHOUETTE. Its side view is drawn as an outline and
     pushed out to a thickness with rounded edges (`dProf`), which is how
     a receiver, a stock or a curved magazine gets its real shape. Boxes
     can only ever make a gun out of bricks.
   - a hand has FINGERS, curled round what it holds.
   - a body is made of rounded parts: capsules for limbs, a turned
     (lathe) shell for the helmet, plates laid over a suit.

   Conventions the rest of the game relies on:
   - a gun is built pointing down -Z with +Y up, in the space of its
     weapon holder, sitting at the old model offset (0.02, -0.03, 0.05)
   - its front sight is on the centre line, because aiming lifts the gun
     until `aimTop` (the highest point on that line) meets the eye
   - a body faces +Z, stands 1.9m tall with its head at 1.70, and carries
     `userData = { la, ra, ll, rl, walk }` so the loop can swing its limbs

   These files are CLASSIC scripts sharing ONE global scope.
   ============================================================= */

/* ---- materials: made once, shared by everything drawn here ---- */
const DRAWN_MATS = {};
function dmat(key, color, metalness, roughness, extra){
  if (DRAWN_MATS[key]) return DRAWN_MATS[key];
  const m = new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness }, extra || {}));
  m.userData.envK = 0.85;
  /* Two personalities, like every other material: with no environment to
     reflect (LOOK: FLAT) metal renders black, so it is switched off there. */
  return (DRAWN_MATS[key] = lookTag(m, { metalness, roughness }, { metalness: 0, roughness }));
}
/* THE GUNS' FINISHES ARE THE PAC-9'S (2026-11-21). Jack: "improve on the
   model for other guns and refer to the rifle". Flat colours were most of
   why the drawn guns looked like toys next to it. Each finish is now a
   real one, with the PAC-9's own detail shader (pac9Detail, below: kind 0
   anodised scuffs, 1 turned steel, 2 polymer stipple), and the colours are
   LINEAR and dark the way the PAC-9's are - a black gun is black, and what
   makes it read is the sky sliding over it, not a grey base colour. */
function dmatL(key, rgb, metalness, roughness, kind, envK){
  if (DRAWN_MATS[key]) return DRAWN_MATS[key];
  const m = new THREE.MeshStandardMaterial({ metalness, roughness });
  m.color.setRGB(rgb[0], rgb[1], rgb[2]); m.userData.envK = envK == null ? 1.0 : envK;
  if (kind != null) pac9Detail(m, kind);
  return (DRAWN_MATS[key] = lookTag(m, { metalness, roughness }, { metalness: 0, roughness }));
}
const M_STEEL  = () => dmatL('steel', [0.085, 0.085, 0.088], 0.72, 0.46, 1);     // phosphated steel: barrels, pins, sights
const M_DARK   = () => dmatL('dark',  [0.030, 0.031, 0.034], 0.45, 0.40, 0);     // black anodised receivers
const M_POLY   = () => dmatL('poly',  [0.020, 0.021, 0.023], 0.00, 0.62, 2, 0.8);  // furniture
const M_POLY2  = () => dmatL('poly2', [0.036, 0.038, 0.041], 0.00, 0.58, 2, 0.8);  // a lighter grey polymer
const M_TAN    = () => dmatL('tan',   [0.105, 0.080, 0.050], 0.00, 0.62, 2, 0.8);  // the PAC-9 magazine's tan
const M_WOOD   = () => dmatL('wood',  [0.150, 0.075, 0.034], 0.00, 0.52, 2, 0.6);  // oiled walnut
const M_BRASS  = () => dmatL('brass', [0.539, 0.323, 0.0595], 1.00, 0.32, 1);
const M_RED    = () => dmat('red',    0xa01e30, 0.10, 0.48);
const M_GLASS  = () => dmat('glass',  0x10303c, 0.80, 0.08);
const M_SLEEVE = () => dmat('sleeve', 0x1a1d21, 0.00, 0.88);
const M_GLOVE  = () => dmat('glove',  0x0d0e10, 0.00, 0.72);
const M_PAD    = () => dmat('pad',    0x2c3037, 0.35, 0.50);

const dAdd = (g, o) => { o.frustumCulled = false; g.add(o); return o; };
function dBox(g, m, w, h, d, x, y, z, rx, rz){
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); if (rx) o.rotation.x = rx; if (rz) o.rotation.z = rz; return dAdd(g, o);
}
/* A cylinder lying along Z, which is the way a barrel points. */
function dTube(g, m, r, len, x, y, z, r2, sides){
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r2 || r, r, len, sides || 16), m);
  o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return dAdd(g, o);
}
/* A SILHOUETTE given thickness. `pts` is the side view as [forward, up]
   pairs, walked round its outline; it is extruded `thick` wide with its
   edges rounded by `bevel`. Forward is toward the muzzle, i.e. -Z. */
function dProf(g, m, pts, thick, bevel, x, y, z){
  const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
  const b = bevel == null ? 0.004 : bevel;
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, thick - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 });
  geo.translate(0, 0, -(thick - 2 * b) / 2);
  const o = new THREE.Mesh(geo, m); o.rotation.y = Math.PI / 2;      // the shape's x becomes -Z, its depth becomes X
  o.position.set(x || 0, y || 0, z || 0); return dAdd(g, o);
}

/* ---- the guns ----
   Each returns the group plus where the hands go and which part is the
   magazine, so the arms and the reload know the gun they are holding. */
function drawRifle(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), p2 = M_POLY2();
  // upper receiver, with the brass deflector hump
  dProf(g, dk, [[-0.13, 0.008], [0.12, 0.008], [0.12, 0.040], [0.02, 0.040], [-0.01, 0.046], [-0.05, 0.046], [-0.07, 0.040], [-0.13, 0.036]], 0.046, 0.005);
  // lower receiver: magazine well dropping at the front, trigger housing behind
  dProf(g, p2, [[-0.13, 0.010], [0.10, 0.010], [0.10, -0.034], [0.055, -0.040], [0.045, -0.018], [-0.02, -0.018], [-0.03, -0.030], [-0.075, -0.030], [-0.13, -0.006]], 0.042, 0.005);
  // free-float handguard, tapering to the muzzle end, with lightening slots
  dProf(g, p2, [[0.12, -0.022], [0.37, -0.016], [0.37, 0.036], [0.12, 0.040]], 0.044, 0.006);
  for (let i = 0; i < 5; i++){ dBox(g, po, 0.047, 0.012, 0.028, 0, 0.010, -0.155 - i * 0.043); dBox(g, po, 0.020, 0.012, 0.028, 0, -0.024, -0.155 - i * 0.043); }
  dTube(g, st, 0.0095, 0.19, 0, 0.012, -0.455);                    // barrel
  dTube(g, st, 0.013, 0.03, 0, 0.012, -0.40);                      // gas block
  dTube(g, dk, 0.0155, 0.060, 0, 0.012, -0.572, 0.013);            // muzzle brake
  for (let i = 0; i < 3; i++) dBox(g, po, 0.034, 0.006, 0.008, 0, 0.012, -0.556 - i * 0.014);
  for (let i = 0; i < 22; i++) dBox(g, dk, 0.020, 0.008, 0.012, 0, 0.049, 0.115 - i * 0.022);       // a top rail, as notches
  dProf(g, st, [[0.325, 0.046], [0.345, 0.046], [0.340, 0.078], [0.330, 0.078]], 0.007, 0.001);       // front sight, on the centre line
  dProf(g, st, [[-0.105, 0.046], [-0.070, 0.046], [-0.075, 0.074], [-0.100, 0.074]], 0.024, 0.002);   // rear sight housing
  dBox(g, po, 0.006, 0.014, 0.020, 0, 0.073, 0.0875);
  dBox(g, dk, 0.030, 0.012, 0.020, 0, 0.040, 0.122);               // charging handle
  dBox(g, st, 0.004, 0.018, 0.050, 0.0245, 0.020, 0.005);          // ejection port
  dTube(g, st, 0.012, 0.19, 0, 0.018, 0.215);                      // buffer tube
  // stock: a real profile, with the cut under it and a butt pad
  dProf(g, po, [[-0.19, 0.036], [-0.36, 0.034], [-0.375, -0.070], [-0.345, -0.074], [-0.30, -0.020], [-0.19, -0.004]], 0.038, 0.006);
  dBox(g, p2, 0.040, 0.108, 0.014, 0, -0.018, 0.375);
  // pistol grip, raked back, with a flared base
  dProf(g, po, [[-0.062, -0.026], [-0.100, -0.030], [-0.128, -0.120], [-0.086, -0.126], [-0.070, -0.060]], 0.032, 0.006);
  dProf(g, dk, [[-0.02, -0.018], [-0.062, -0.026], [-0.060, -0.054], [-0.030, -0.058], [-0.012, -0.040]], 0.006, 0.001);   // trigger guard
  dBox(g, st, 0.005, 0.022, 0.006, 0, -0.034, 0.040, 0.3);         // trigger
  // the magazine: curved, as a 30-round box is
  const mag = dProf(g, dk, [[0.092, -0.030], [0.050, -0.036], [0.030, -0.150], [0.036, -0.176], [0.080, -0.170], [0.090, -0.100]], 0.024, 0.004);
  return { g, grip: [0, -0.078, 0.094], fore: [0, -0.030, -0.245], mag, magAt: [0, -0.185, -0.055] };
}
/* ---- detail parts, the PAC-9's vocabulary (2026-11-21) ----
   What makes the PAC-9 read as a real gun is not its outline, it is the
   small things on it: a rail with its slots, screws in the rings, knurled
   rings on the knobs, markings stencilled on the side. These put the same
   things on the drawn guns. */
/* A Picatinny rail along Z: a base strip and a crossbar every 10mm. */
function dRail(g, m, y, z0, z1, w){
  w = w || 0.021;
  dBox(g, m, w, 0.004, z1 - z0, 0, y + 0.002, (z0 + z1) / 2);
  for (let z = z0 + 0.004; z < z1 - 0.002; z += 0.01) dBox(g, m, w, 0.0032, 0.0052, 0, y + 0.0055, z);
}
/* A screw head on a side face (axis X), or on a top face (axis Y). */
function dScrew(g, x, y, z, axis, r){
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.0022, r || 0.0022, 0.0012, 8), M_STEEL());
  if (axis !== 'y') o.rotation.z = Math.PI / 2;
  o.position.set(x, y, z); return dAdd(g, o);
}
/* Knurling: a run of thin rings round a tube lying along Z. */
function dKnurl(g, m, r, y, z0, z1, x){
  for (let z = z0; z <= z1 + 1e-6; z += 0.0032) dTube(g, m, r, 0.0016, x || 0, y, z, r, 14);
}
/* An upright cylinder (a turret, a knob), with knurled bands. */
function dKnob(g, m, r, h, x, y, z, axis){
  const grp = new THREE.Group(); grp.position.set(x, y, z);
  if (axis === 'x') grp.rotation.z = Math.PI / 2;
  const add = (rr, hh, yy) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, hh, 18), m); o.position.y = yy; grp.add(o); o.frustumCulled = false; };
  add(r, h, 0);
  for (let k = 0; k < 4; k++) add(r * 1.06, h * 0.08, -h * 0.3 + k * h * 0.2);
  add(r * 0.7, h * 0.12, h * 0.56);
  return dAdd(g, grp);
}
/* Stencilled markings: white text on a transparent plane, laid on a side
   face. side -1 is the gun's left, which is the side you see. */
const DECAL_TEX = {};
function dDecal(g, text, x, y, z, w, h, side){
  const key = text + '|' + w.toFixed(3) + '|' + h.toFixed(3);
  let t = DECAL_TEX[key];
  if (!t){
    const W = 512, H = Math.max(32, Math.round(W * h / w)), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x2 = c.getContext('2d'); x2.clearRect(0, 0, W, H);
    x2.fillStyle = 'rgba(218,214,204,0.92)'; x2.textBaseline = 'middle';
    let fs = H * 0.78; x2.font = '600 ' + fs + 'px "IBM Plex Mono", Consolas, monospace';
    while (x2.measureText(text).width > W * 0.96 && fs > 6){ fs -= 1; x2.font = '600 ' + fs + 'px "IBM Plex Mono", Consolas, monospace'; }
    x2.fillText(text, 2, H / 2);
    t = DECAL_TEX[key] = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  }
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.7, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  lookTag(m, { metalness: 0, roughness: 0.7 }, { metalness: 0, roughness: 0.7 });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2; o.position.set(x, y, z);
  return dAdd(g, o);
}
const M_WHITE = () => dmat('white', 0xd8d8cc, 0.0, 0.4, { emissive: new THREE.Color(0x30302a) });   // sight dots
const M_HULL  = () => dmat('hull', 0x7a1418, 0.0, 0.5);                                                 // shotgun shell hulls

function drawSniper(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), tn = M_TAN(), gl = M_GLASS();
  // one-piece chassis: fore-end, action bed, thumbhole grip and stock in a single outline
  dProf(g, tn, [[0.34, -0.030], [0.34, 0.006], [0.08, 0.010], [-0.10, 0.010], [-0.16, 0.034], [-0.44, 0.030], [-0.455, -0.090], [-0.42, -0.094],
               [-0.36, -0.040], [-0.24, -0.030], [-0.215, -0.120], [-0.170, -0.124], [-0.150, -0.050], [-0.06, -0.044], [0.02, -0.050]], 0.046, 0.007);
  // the fore-end's M-LOK slots, both sides, and a bipod stud under its nose
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) dBox(g, po, 0.002, 0.008, 0.024, sx * 0.0232, -0.012, -0.07 - i * 0.042);
  dBox(g, dk, 0.016, 0.010, 0.030, 0, -0.033, -0.31);
  dProf(g, dk, [[-0.12, 0.010], [0.12, 0.010], [0.12, 0.046], [-0.12, 0.046]], 0.036, 0.006);       // action
  dBox(g, st, 0.004, 0.016, 0.070, 0.0182, 0.032, -0.01);                                           // ejection port
  dBox(g, st, 0.010, 0.010, 0.060, 0.012, 0.032, -0.01);                                            // the bolt body seen in it
  dRail(g, dk, 0.046, -0.125, 0.125);                                                               // the scope base
  dTube(g, dk, 0.0135, 0.05, 0, 0.030, 0.145);                                                      // bolt shroud
  dTube(g, st, 0.0125, 0.50, 0, 0.030, -0.37, 0.0105);                                              // tapered heavy barrel
  for (let k = 0; k < 6; k++){ const a = k / 6 * Math.PI * 2;                                       // flutes cut along it
    dBox(g, dk, 0.0035, 0.0035, 0.20, Math.cos(a) * 0.0108, 0.030 + Math.sin(a) * 0.0108, -0.27); }
  dTube(g, dk, 0.020, 0.085, 0, 0.030, -0.655);                                                     // brake
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) dBox(g, po, 0.003, 0.012, 0.010, sx * 0.0195, 0.030, -0.63 - i * 0.022);   // its ports
  dTube(g, st, 0.0065, 0.003, 0, 0.030, -0.698);                                                    // the crown
  // scope: tube, bells, lenses, turrets
  dTube(g, dk, 0.0155, 0.30, 0, 0.094, -0.01);
  dTube(g, dk, 0.027, 0.085, 0, 0.094, -0.185, 0.0155); dTube(g, dk, 0.027, 0.03, 0, 0.094, -0.24);
  dKnurl(g, dk, 0.0282, 0.094, -0.250, -0.232);                                                     // the objective's grip ring
  dTube(g, dk, 0.0215, 0.075, 0, 0.094, 0.165, 0.0155);
  dKnurl(g, dk, 0.0228, 0.094, 0.150, 0.178);                                                       // the eyepiece's focus ring
  dTube(g, gl, 0.0245, 0.003, 0, 0.094, -0.2555); dTube(g, gl, 0.019, 0.003, 0, 0.094, 0.2035);
  /* (the open flip cap that stood up off the objective is gone - Jack,
     2026-11-22: "for the little cap for the sniper remove it") */
  dKnob(g, dk, 0.012, 0.024, 0, 0.122, -0.01);                                                      // elevation turret
  dKnob(g, dk, 0.012, 0.024, 0.028, 0.094, -0.01, 'x');                                             // windage
  dKnob(g, dk, 0.010, 0.018, -0.025, 0.094, -0.01, 'x');                                            // parallax, on the left
  dTube(g, dk, 0.019, 0.026, 0, 0.094, -0.01);                                                      // the saddle the turrets sit on
  for (const z of [-0.09, 0.07]){                                                                   // rings: a clamp on the rail, a cap over the tube
    dBox(g, st, 0.026, 0.020, 0.020, 0, 0.060, z); dBox(g, st, 0.018, 0.020, 0.020, 0, 0.074, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0172, 0.0032, 8, 24), st); ring.position.set(0, 0.094, z); dAdd(g, ring);
    for (const sx of [-1, 1]) { dScrew(g, sx * 0.0215, 0.094, z - 0.006); dScrew(g, sx * 0.0215, 0.094, z + 0.006); }
    dScrew(g, 0.0132, 0.058, z, 'x', 0.003);
  }
  dDecal(g, 'CX 5-25x56  FFP', -0.0157, 0.094, -0.07, 0.11, 0.0085, -1);
  { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.055, 10), st); h.rotation.z = Math.PI / 2 - 0.5; h.position.set(0.040, 0.020, 0.085); dAdd(g, h);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), st); k.position.set(0.064, 0.006, 0.085); dAdd(g, k); }   // bolt handle and knob
  dProf(g, po, [[-0.17, 0.034], [-0.33, 0.034], [-0.33, 0.058], [-0.18, 0.054]], 0.036, 0.005);     // cheek riser
  dKnob(g, dk, 0.006, 0.010, 0.022, 0.046, 0.25, 'x');                                              // and the knob that sets it
  dBox(g, po, 0.044, 0.118, 0.016, 0, -0.030, 0.455);                                               // butt pad
  for (let i = 0; i < 6; i++) dBox(g, dk, 0.045, 0.003, 0.017, 0, -0.080 + i * 0.019, 0.456);        // its ribs
  for (const z of [-0.28, 0.33]) dScrew(g, -0.0235, -0.020, z, 'x', 0.0055);                       // sling cups
  // trigger, guard, the magazine release
  dProf(g, dk, [[-0.062, -0.046], [-0.148, -0.052], [-0.146, -0.076], [-0.074, -0.078], [-0.058, -0.064]], 0.006, 0.001);
  dBox(g, st, 0.005, 0.022, 0.006, 0, -0.058, 0.110, 0.3);
  dBox(g, st, 0.010, 0.006, 0.014, 0, -0.050, 0.050);
  dDecal(g, 'CX-L44  .338 LM', -0.0236, -0.018, 0.02, 0.10, 0.009, -1);
  for (const sx of [-1, 1]) dBox(g, dk, 0.007, 0.13, 0.009, sx * 0.022, -0.075, -0.27, 1.25, 0);    // bipod legs, folded forward
  dBox(g, dk, 0.040, 0.012, 0.022, 0, -0.040, -0.31);                                               // and its head
  const mag = dProf(g, dk, [[0.05, -0.044], [-0.03, -0.044], [-0.035, -0.105], [0.045, -0.105]], 0.026, 0.004);
  return { g, grip: [0, -0.085, 0.19], fore: [0, -0.045, -0.20], mag, magAt: [0, -0.13, -0.008],
    /* Held like the PAC-9 (see its `vm`), set back by how much further
       behind the grip this gun's stock runs. */
    vm: { x: 0.098, y: -0.122, z: -0.44, adsZ: 0.10, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 } };
}
function drawShotgun(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), wd = M_WOOD(), po = M_POLY();
  dProf(g, dk, [[-0.10, -0.034], [0.13, -0.030], [0.13, 0.034], [-0.06, 0.034], [-0.10, 0.020]], 0.044, 0.006);   // receiver
  dBox(g, st, 0.004, 0.022, 0.085, 0.0235, 0.004, -0.02);                                           // ejection port
  dBox(g, st, 0.006, 0.014, 0.060, 0.0215, 0.006, -0.02);                                           // the bolt face in it
  dBox(g, po, 0.030, 0.004, 0.070, 0, -0.0345, 0.0);                                                // loading port, underneath
  dRail(g, dk, 0.034, -0.10, 0.075, 0.018);                                                         // receiver rail
  dScrew(g, 0.0222, -0.012, -0.08, 'x', 0.003); dScrew(g, 0.0222, -0.012, 0.06, 'x', 0.003);        // the trigger-group pins
  dScrew(g, -0.0222, -0.012, -0.08, 'x', 0.003); dScrew(g, -0.0222, -0.012, 0.06, 'x', 0.003);
  dTube(g, st, 0.0125, 0.50, 0, 0.018, -0.37);                                                      // barrel
  /* A ventilated heat shield over the top of the barrel: a half tube with
     rows of holes, the thing that says "tactical pump" at a glance. */
  { const hsm = dmatL('darkds', [0.030, 0.031, 0.034], 0.45, 0.40, 0); hsm.side = THREE.DoubleSide;
    /* the +z half of a cylinder, turned to lie along the barrel on top */
    const hs = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.28, 18, 1, true, -Math.PI / 2, Math.PI), hsm);
    hs.rotation.x = -Math.PI / 2; hs.position.set(0, 0.018, -0.30); dAdd(g, hs);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++){ const a = -0.9 + r * 0.9;
      dBox(g, po, 0.005, 0.0012, 0.014, Math.sin(a) * 0.0168, 0.018 + Math.cos(a) * 0.0168, -0.185 - i * 0.029, 0, -a); } }
  dTube(g, st, 0.0118, 0.40, 0, -0.014, -0.32);                                                     // tube magazine
  dTube(g, dk, 0.014, 0.02, 0, -0.014, -0.525);                                                     // its cap...
  { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0022, 6, 14), st); loop.position.set(0, -0.030, -0.528); dAdd(g, loop); }   // ...with a sling loop
  dBox(g, st, 0.012, 0.046, 0.014, 0, 0.002, -0.50);                                                // barrel clamp
  dScrew(g, 0.0062, 0.002, -0.50, 'x', 0.0025);
  /* Sights: just the bead at the muzzle, as it always had. A ghost ring
     and a protected post were tried (2026-11-21) and Jack had them taken
     off the next day: "make the aim flat like before" - you look straight
     down the receiver to the bead, with the red dot just over it. */
  /* Side saddle: six spare shells on the left of the receiver, red hulls
     and brass heads, standing up. */
  dBox(g, dk, 0.004, 0.040, 0.082, -0.0245, -0.002, -0.015);
  for (let i = 0; i < 6; i++){
    const z = -0.050 + i * 0.0138, sh = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.050, 12), M_HULL());
    sh.position.set(-0.0330, 0.002, z); dAdd(g, sh);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.010, 12), M_BRASS()); hd.position.set(-0.0330, -0.026, z); dAdd(g, hd);
  }
  dProf(g, wd, [[0.16, -0.040], [0.33, -0.036], [0.33, 0.004], [0.16, 0.004]], 0.048, 0.008);       // the pump...
  for (let i = 0; i < 6; i++) dBox(g, wd, 0.051, 0.030, 0.007, 0, -0.018, -0.175 - i * 0.026);      // ...and its ribs
  dBox(g, st, 0.006, 0.006, 0.150, 0.010, -0.006, -0.12);                                           // the action bar under it
  // stock and grip as one piece of wood
  dProf(g, wd, [[-0.09, 0.022], [-0.40, -0.002], [-0.415, -0.105], [-0.385, -0.110], [-0.23, -0.058], [-0.175, -0.112], [-0.135, -0.108], [-0.10, -0.034]], 0.038, 0.008);
  dBox(g, po, 0.040, 0.110, 0.014, 0, -0.054, 0.415);                                               // recoil pad
  for (let i = 0; i < 6; i++) dBox(g, dk, 0.041, 0.003, 0.015, 0, -0.100 + i * 0.019, 0.416);       // its ribs
  dProf(g, dk, [[0.00, -0.034], [-0.085, -0.036], [-0.082, -0.064], [-0.02, -0.066], [0.004, -0.05]], 0.006, 0.001);   // trigger guard
  dBox(g, st, 0.005, 0.022, 0.006, 0, -0.046, 0.040, 0.3);                                          // trigger
  dScrew(g, 0.0222, -0.026, 0.010, 'x', 0.0042);                                                    // the cross-bolt safety's button
  dDecal(g, 'CX-12  12 GA  3"', 0.0225, 0.014, -0.02, 0.085, 0.008, 1);
  const mag = dTube(g, M_RED(), 0.0095, 0.058, 0, -0.050, -0.02);                                   // the shell in your hand on a reload
  mag.visible = false;
  return { g, grip: [0, -0.070, 0.150], fore: [0, -0.045, -0.245], mag, magAt: [0, -0.060, -0.02], shell: true,
    /* Aimed, it sits where the old shotgun did (0.43m out), so the flat
       down-the-rib picture is the one it always was: the bead's top on the
       eye line, the red dot sitting on it. Given outright, because the
       centreline probe misses a bead 6mm thick. */
    aimTop: 0.044,
    vm: { adsPlain: true, x: 0.098, y: -0.11, z: -0.40, adsZ: -0.03, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 } };
}
/* ---- THE S12K (2026-11-28, rebuilt the same day) ----
   Jack's reference: a "Dragon's Breath" S12K render. A semi-automatic
   12-gauge on an AK action (the real gun is the Saiga-12K: gas-operated,
   rotating bolt, 430mm barrel, about 3.5kg, box magazines or a 12-30 round
   drum). The first build was too long, its stock a slab and its drum too
   far back (Jack's screenshots); this one is laid out to the render's own
   proportions over 0.92m: stock 20%, receiver 28%, handguard 24%, barrel
   and brake the rest, the drum under the middle at 15% of the length,
   the holographic sight over the receiver's front half.
   Forward is f = -z. The side you see is the left (-x). */
function s12Slot(g, m, x, y, z, len, h){                // an oval (stadium) slot laid on a side face
  const s = new THREE.Shape(), r = h / 2, a = len / 2 - r;
  s.moveTo(-a, -r); s.lineTo(a, -r); s.absarc(a, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-a, r); s.absarc(-a, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const o = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false, curveSegments: 6 }), m);
  o.rotation.y = Math.PI / 2; o.position.set(x, y, z); return dAdd(g, o);
}
function drawS12K(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), p2 = M_POLY2();
  const blk = dmatL('s12blk', [0.022, 0.022, 0.024], 0.55, 0.42, 0);                     // the receiver's black finish
  const rust = dmatL('s12rust', [0.26, 0.075, 0.034], 0.55, 0.48, 0);                    // the drum's cog: scuffed rust, bright
  const rustDk = dmatL('s12rustdk', [0.080, 0.028, 0.016], 0.45, 0.60, 0);              // the face plate behind it, darker, so the cog reads
  const laser = dmat('s12laser', 0x3a0604, 0.0, 0.35, { emissive: new THREE.Color(0xff2a14), emissiveIntensity: 1.6 });
  const holo = dmat('s12holo', 0x7a2018, 0.1, 0.05, { transparent: true, opacity: 0.14, depthWrite: false, emissive: new THREE.Color(0x401008) });
  const P = (m, pts, thick, bevel) => dProf(g, m, pts, thick, bevel);

  // ---- receiver (f -0.216 .. 0.042): stamped, a sloped rear, the dust cover on top ----
  P(blk, [[-0.216, -0.026], [0.042, -0.030], [0.042, 0.022], [-0.172, 0.022], [-0.204, 0.014], [-0.216, 0.004]], 0.046, 0.003);
  P(blk, [[-0.200, 0.020], [0.036, 0.020], [0.036, 0.034], [-0.168, 0.034], [-0.196, 0.028]], 0.048, 0.004);   // dust cover
  for (const sx of [-1, 1]) dBox(g, dk, 0.001, 0.0018, 0.23, sx * 0.0242, 0.020, 0.080);                        // its seam
  /* What you look down when aimed (2026-11-29): the eye sits over the back
     of the receiver, so the rail here is a lighter anodised grey whose teeth
     catch the light, numbered every slot like the PAC-9's, and the dust
     cover's rear latch shows behind it. */
  const railM = dmatL('s12rail', [0.060, 0.062, 0.066], 0.55, 0.38, 0);
  dRail(g, railM, 0.034, -0.034, 0.192);                                                 // rail on the dust cover
  { const num = dmat('s12num', 0xd8d8cc, 0.0, 0.5, { emissive: new THREE.Color(0x1a1a16) });
    for (let k = 0; k < 6; k++){ const z = 0.176 - k * 0.040;                          // the slot numbers, white ticks on the rail's side
      dBox(g, num, 0.0006, 0.0030, 0.0012, 0.0108, 0.0365, z); dBox(g, num, 0.0006, 0.0030, 0.0012, -0.0108, 0.0365, z); } }
  dBox(g, st, 0.012, 0.006, 0.006, 0, 0.026, 0.202);                                     // the dust cover's rear latch
  dBox(g, railM, 0.040, 0.004, 0.012, 0, 0.0325, 0.196);                                 // its lip
  /* a low folding rear sight: it sits 6cm from the eye when aimed, so a tall
     one filled the view under the holographic window */
  dBox(g, st, 0.020, 0.006, 0.018, 0, 0.0415, 0.150);                                    // rear sight on the rail, folded
  for (const sx of [-1, 1]) dBox(g, st, 0.0030, 0.006, 0.014, sx * 0.0078, 0.0465, 0.150);
  for (const sx of [-1, 1]){                                                             // rivets and pins
    for (const [y, z] of [[-0.020, 0.185], [-0.020, 0.165], [-0.020, -0.010], [-0.020, -0.028], [0.004, 0.120], [0.004, 0.090], [0.004, -0.030]])
      dScrew(g, sx * 0.0232, y, z, 'x', 0.0021);
  }
  dBox(g, dk, 0.003, 0.016, 0.076, 0.0235, 0.008, 0.060);                                // ejection port (right)
  dBox(g, st, 0.004, 0.010, 0.056, 0.0228, 0.008, 0.062);                                // the bolt carrier in it
  dKnob(g, st, 0.0050, 0.028, 0.036, 0.008, 0.012, 'x');                                 // charging handle at its front
  dBox(g, st, 0.0025, 0.007, 0.095, 0.0243, 0.012, 0.130, -0.04);                        // safety lever, under the dust cover
  dBox(g, st, 0.004, 0.014, 0.010, 0.0250, 0.006, 0.178);                                // its tab
  dDecal(g, 'S12K   12 GA   12x76', -0.0236, 0.006, 0.100, 0.115, 0.0080, -1);
  dDecal(g, "DRAGON'S BREATH  ·  CAL 12", -0.0236, -0.008, 0.100, 0.090, 0.0060, -1);
  { const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0012, 3), M_WHITE());   // the warning triangle
    tri.rotation.set(0, 0, Math.PI / 2); tri.position.set(-0.0236, -0.004, 0.030); dAdd(g, tri); }
  dDecal(g, 'N 26-0412', 0.0236, -0.018, 0.140, 0.045, 0.0055, 1);

  // ---- magazine well with its windows, release paddle, trigger guard, trigger ----
  P(blk, [[-0.062, -0.026], [0.034, -0.028], [0.030, -0.066], [-0.058, -0.062]], 0.044, 0.003);
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) dBox(g, dk, 0.002, 0.020, 0.018, sx * 0.0222, -0.046, 0.034 - k * 0.026);
  dBox(g, st, 0.014, 0.022, 0.005, 0, -0.050, 0.066, 0.25);                              // mag release paddle
  P(dk, [[-0.064, -0.026], [-0.066, -0.050], [-0.150, -0.052], [-0.156, -0.026], [-0.148, -0.026],
         [-0.143, -0.044], [-0.072, -0.043], [-0.072, -0.026]], 0.007, 0.001);           // the AK's flat guard
  dBox(g, st, 0.005, 0.020, 0.006, 0, -0.036, 0.108, 0.3);                               // trigger

  // ---- pistol grip: AK style, raked, stippled panels, a finger bump ----
  P(po, [[-0.148, -0.024], [-0.194, -0.024], [-0.224, -0.124], [-0.188, -0.132], [-0.170, -0.090], [-0.162, -0.074], [-0.158, -0.050]], 0.034, 0.005);
  for (const sx of [-1, 1]){ const pan = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.070, 0.024), p2);
    pan.material = blk; pan.position.set(sx * 0.0175, -0.074, 0.188); pan.rotation.x = -0.29; dAdd(g, pan); }
  dBox(g, p2, 0.035, 0.008, 0.040, 0, -0.130, 0.205, -0.29);                             // its base

  // ---- folding adapter, a short tube, the skeleton stock ----
  P(dk, [[-0.212, 0.022], [-0.236, 0.022], [-0.236, -0.016], [-0.212, -0.024]], 0.040, 0.003);
  dKnob(g, st, 0.0050, 0.046, 0, 0.000, 0.226);                                          // hinge pin
  dTube(g, st, 0.0140, 0.040, 0, 0.010, 0.255);                                          // buffer tube
  /* A solid body (Jack's screenshot read the first one as a bracket with a
     hole): the top runs straight back, the underside sweeps down from the
     tube to the toe, and only a slim window is cut low at the back, with
     the brace across it as in the render. */
  { const s = new THREE.Shape(), O = [[-0.262, 0.028], [-0.382, 0.033], [-0.398, 0.029], [-0.398, -0.090], [-0.386, -0.098],
      [-0.330, -0.052], [-0.292, -0.022], [-0.262, -0.012]];
    O.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    const h = new THREE.Path(), H = [[-0.346, -0.030], [-0.384, -0.030], [-0.384, -0.078]];
    H.forEach((p, i) => i ? h.lineTo(p[0], p[1]) : h.moveTo(p[0], p[1])); s.holes.push(h);
    const b = 0.005, th = 0.040;
    const geo = new THREE.ExtrudeGeometry(s, { depth: th - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 });
    geo.translate(0, 0, -(th - 2 * b) / 2);
    const o = new THREE.Mesh(geo, po); o.rotation.y = Math.PI / 2; dAdd(g, o); }
  P(p2, [[-0.284, 0.030], [-0.386, 0.033], [-0.386, 0.042], [-0.292, 0.038]], 0.034, 0.003);  // cheek riser
  dBox(g, p2, 0.012, 0.008, 0.050, 0, -0.008, 0.300);                                    // adjust lever under it
  dScrew(g, -0.0205, 0.012, 0.316, 'x', 0.004); dScrew(g, 0.0205, 0.012, 0.316, 'x', 0.004);   // the lock pin
  dBox(g, M_PAD(), 0.042, 0.128, 0.012, 0, -0.026, 0.404);                               // butt pad
  for (let k = 0; k < 8; k++) dBox(g, dk, 0.039, 0.0022, 0.003, 0, -0.082 + k * 0.016, 0.4105);   // its ribs, on the back face only
  { const cup = new THREE.Mesh(new THREE.TorusGeometry(0.0065, 0.0018, 6, 14), st);     // QD sling cup
    cup.rotation.y = Math.PI / 2; cup.position.set(-0.0205, -0.068, 0.370); dAdd(g, cup); }

  // ---- handguard (f 0.042 .. 0.262): two rows of oval slots, a side rail, the grip ----
  P(blk, [[0.042, -0.028], [0.262, -0.026], [0.266, -0.020], [0.266, 0.026], [0.262, 0.032], [0.042, 0.032]], 0.052, 0.004);
  dRail(g, dk, 0.032, -0.262, -0.042);                                                   // top rail, continuing
  for (const sx of [-1, 1]){
    for (let k = 0; k < 7; k++){ s12Slot(g, po, sx * 0.0262, 0.021, -0.066 - k * 0.029, 0.020, 0.0075);
                                 s12Slot(g, po, sx * 0.0262, -0.018, -0.066 - k * 0.029, 0.020, 0.0075); }
    dBox(g, dk, 0.004, 0.016, 0.170, sx * 0.0280, 0.0015, -0.152);                       // the side rail's base
    for (let z = -0.232; z < -0.072; z += 0.010) dBox(g, dk, 0.0035, 0.018, 0.0052, sx * 0.0305, 0.0015, z);
    dScrew(g, sx * 0.0302, 0.0015, -0.058, 'x', 0.0032); dScrew(g, sx * 0.0302, 0.0015, -0.247, 'x', 0.0032);
  }
  dBox(g, dk, 0.020, 0.006, 0.060, 0, -0.0295, -0.155);                                  // bottom rail for the grip
  dBox(g, dk, 0.028, 0.012, 0.034, 0, -0.037, -0.155);                                   // the grip's clamp
  dKnob(g, st, 0.0042, 0.006, 0.016, -0.037, -0.155, 'x');
  { const fg = new THREE.Mesh(new THREE.CylinderGeometry(0.0158, 0.0146, 0.086, 20), po);   // vertical grip
    fg.position.set(0, -0.085, -0.155); dAdd(g, fg);
    for (let k = 0; k < 8; k++){ const a = k / 8 * Math.PI * 2;                         // shallow flutes, not rings
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.060, 0.004), p2);
      f.position.set(Math.sin(a) * 0.0152, -0.088, -0.155 + Math.cos(a) * 0.0152); f.rotation.y = a; dAdd(g, f); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0164, 0.0150, 0.010, 20), p2); cap.position.set(0, -0.131, -0.155); dAdd(g, cap); }

  // ---- laser / light module on the top rail, its red emitter lit ----
  dBox(g, st, 0.024, 0.008, 0.044, 0, 0.0395, -0.150);                                  // clamp
  dBox(g, dk, 0.032, 0.024, 0.070, 0, 0.055, -0.172);                                    // body
  dBox(g, dk, 0.026, 0.018, 0.030, 0, 0.052, -0.120);                                    // the switch housing behind it
  dKnob(g, st, 0.0060, 0.010, 0, 0.069, -0.150);                                         // turret on top
  dKnob(g, st, 0.0045, 0.008, 0.019, 0.055, -0.160, 'x');                                // and on the side
  dTube(g, st, 0.0085, 0.010, 0.006, 0.056, -0.209);                                     // the emitter's bezel
  dTube(g, laser, 0.0062, 0.004, 0.006, 0.056, -0.2145);                                 // the laser, lit
  dTube(g, M_GLASS(), 0.0045, 0.004, -0.009, 0.056, -0.2085);                            // the IR window

  // ---- barrel, gas cylinder, AK front sight on the gas block, the brake ----
  dTube(g, st, 0.0125, 0.190, 0, 0.012, -0.355);                                         // barrel, f 0.26 .. 0.45
  dTube(g, st, 0.0105, 0.140, 0, -0.016, -0.330);                                        // gas cylinder under it
  dKnurl(g, dk, 0.0115, -0.016, -0.400, -0.388);                                         // its ribbed cap
  dBox(g, st, 0.026, 0.052, 0.034, 0, -0.002, -0.376);                                   // gas block
  P(st, [[0.358, 0.024], [0.394, 0.024], [0.384, 0.040], [0.368, 0.040]], 0.016, 0.002);   // front sight base, tapered
  for (const sx of [-1, 1]) dBox(g, st, 0.0026, 0.016, 0.010, sx * 0.0072, 0.047, -0.376);
  dBox(g, st, 0.0022, 0.014, 0.0026, 0, 0.046, -0.376);                                  // the post
  dTube(g, st, 0.0140, 0.012, 0, 0.012, -0.432);                                         // thread collar
  dKnurl(g, st, 0.0144, 0.012, -0.437, -0.428);
  dTube(g, dk, 0.0178, 0.080, 0, 0.012, -0.478, 0.0172);                                 // the brake
  for (let k = 0; k < 3; k++){ dBox(g, po, 0.0370, 0.014, 0.011, 0, 0.012, -0.458 - k * 0.019);   // its windows, through both sides
                               dBox(g, po, 0.012, 0.0365, 0.011, 0, 0.012, -0.458 - k * 0.019); }
  dTube(g, st, 0.0080, 0.003, 0, 0.012, -0.5185);                                        // the crown

  // ---- holographic sight, after the EOTech EXPS3 (97 x 58 x 73mm, a 30 x 23mm window) ----
  /* Jack, 2026-11-29: the first one was "just a square". A real holographic
     sight is a rounded tunnel, not a box: the hood is one arched piece with
     a landscape window through it, sitting on a lower body whose front
     holds the transverse battery and whose raised rear carries the buttons
     (left) and the windage/elevation screws (right), all on a QD mount.
     The hood here is that tunnel: an arched outline with a rounded window
     cut through, extruded along the gun. */
  const zc = 0.030;                                                      // centre of the sight along the gun
  const rRect = (s, x0, y0, x1, y1, r, tr) => {                          // a rounded rectangle; tr = the top corners' radius
    tr = tr == null ? r : tr;
    s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
    s.lineTo(x1, y1 - tr); s.quadraticCurveTo(x1, y1, x1 - tr, y1);
    s.lineTo(x0 + tr, y1); s.quadraticCurveTo(x0, y1, x0, y1 - tr);
    s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); };
  // the QD mount on the rail, its lever on the left
  dBox(g, dk, 0.030, 0.009, 0.092, 0, 0.0425, zc);
  for (const z of [zc - 0.030, zc + 0.030]) dBox(g, dk, 0.034, 0.006, 0.012, 0, 0.040, z);          // the clamp jaws
  dBox(g, st, 0.004, 0.008, 0.034, -0.0185, 0.041, zc - 0.006, 0.05);                              // QD lever
  dKnob(g, st, 0.0045, 0.006, -0.0180, 0.041, zc + 0.012, 'x');                                    // its pivot
  dKnob(g, st, 0.0050, 0.008, 0.0185, 0.041, zc - 0.010, 'x');                                     // the cross-bolt nut (right)
  // the lower body: front battery bay, a long middle, the raised rear for the buttons
  /* The rear stays BELOW the window (Jack, 2026-11-29: "the scope is half
     covered"): it is the part nearest the eye, so a rear raised to 84mm sat
     across the bottom half of a window that starts at 77mm. Its top is 72mm,
     level with the front, and slopes off at the back. */
  dProf(g, dk, [[-zc + 0.050, 0.047], [-zc + 0.050, 0.066], [-zc + 0.044, 0.072], [-zc - 0.040, 0.072],
                [-zc - 0.047, 0.066], [-zc - 0.047, 0.047]], 0.036, 0.004);
  dKnob(g, st, 0.0095, 0.006, 0.0195, 0.058, zc - 0.036, 'x');                                     // battery cap (right)
  for (const z of [zc + 0.020, zc + 0.034]){                                                       // the two buttons (left)
    dBox(g, p2, 0.003, 0.011, 0.011, -0.0195, 0.060, z);
    dBox(g, st, 0.0035, 0.0015, 0.006, -0.0198, 0.060, z); }
  for (const [y, z] of [[0.060, zc + 0.022], [0.060, zc + 0.036]]){ dScrew(g, 0.0182, y, z, 'x', 0.0032);   // windage and elevation (right)
    dBox(g, dk, 0.0012, 0.0045, 0.0008, 0.0190, y, z); }
  /* the back face, which is what you look down when aimed: an inset panel
     with the up/down and night-vision buttons, a seam, and the mount's lever
     end showing below (2026-11-29, so it is not a blank black block) */
  { const zb = zc + 0.0515;                                                              // just proud of the body's rounded back
    const pnl = dmatL('s12pnl', [0.075, 0.078, 0.084], 0.3, 0.55, 2);            // a grey panel, so it reads from behind
    dBox(g, pnl, 0.028, 0.017, 0.002, 0, 0.0585, zb);
    for (const [x, col] of [[-0.0075, p2], [0.0075, p2], [0, st]]){
      const b = new THREE.Mesh(new THREE.CylinderGeometry(x ? 0.0042 : 0.0026, x ? 0.0042 : 0.0026, 0.003, 16), col === st ? st : dk);
      b.rotation.x = Math.PI / 2; b.position.set(x, x ? 0.0590 : 0.0525, zb + 0.0015); dAdd(g, b); }
    for (const x of [-0.0075, 0.0075]) dBox(g, M_WHITE(), 0.0030, 0.0008, 0.0006, x, 0.0590, zb + 0.0032);   // the buttons' marks: -
    dBox(g, M_WHITE(), 0.0008, 0.0030, 0.0006, 0.0075, 0.0590, zb + 0.0032);                                 // and +
    for (const x of [-0.0125, 0.0125]) dBox(g, M_WHITE(), 0.0016, 0.0016, 0.0006, x, 0.0640, zb + 0.0012);    // two index dots
    dBox(g, dk, 0.036, 0.0012, 0.001, 0, 0.0675, zb + 0.0002);                                            // the seam under the hood
    dBox(g, st, 0.010, 0.006, 0.004, -0.010, 0.0430, zb + 0.004); }                                       // the lever's end
  dDecal(g, 'HWS  EXPS3', -0.0184, 0.0535, zc - 0.012, 0.034, 0.0055, -1);
  // the hood: an arched tunnel with the window through it
  { const s = new THREE.Shape();
    rRect(s, -0.0190, 0.0700, 0.0190, 0.1045, 0.002, 0.008);                                     // outside: square feet, round shoulders, thin walls (the PAC-9's look)
    const h = new THREE.Path(); rRect(h, -0.0163, 0.0765, 0.0163, 0.1005, 0.0030);               // the window, as big as the walls allow
    s.holes.push(h);
    const len = 0.056, b = 0.0016;
    const geo = new THREE.ExtrudeGeometry(s, { depth: len - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 10 });
    const hood = new THREE.Mesh(geo, dk); hood.position.set(0, 0, zc - 0.050 + b); dAdd(g, hood);
    /* the rear frame: a thicker rounded ring where the eye looks in */
    const r = new THREE.Shape(); rRect(r, -0.0196, 0.0695, 0.0196, 0.1052, 0.002, 0.009);
    const rh = new THREE.Path(); rRect(rh, -0.0166, 0.0762, 0.0166, 0.1008, 0.0032); r.holes.push(rh);
    const rg = new THREE.Mesh(new THREE.ExtrudeGeometry(r, { depth: 0.004, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2, curveSegments: 10 }), st);
    rg.position.set(0, 0, zc + 0.004); dAdd(g, rg);
    /* the front lip, and the hood's side ribs */
    const f = new THREE.Mesh(new THREE.ExtrudeGeometry(r, { depth: 0.003, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2, curveSegments: 10 }), dk);
    f.position.set(0, 0, zc - 0.052); dAdd(g, f);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) dBox(g, st, 0.0012, 0.020, 0.0022, sx * 0.0193, 0.086, zc - 0.036 + k * 0.010);
    /* the two panes: the front one coated (it glints copper), the rear clear */
    const glassF = dmat('s12glassF', 0x6a2a10, 0.6, 0.05, { transparent: true, opacity: 0.20, depthWrite: false, emissive: new THREE.Color(0x200804) });
    const glassR = dmat('s12glassR', 0x203038, 0.4, 0.05, { transparent: true, opacity: 0.10, depthWrite: false });
    dBox(g, glassF, 0.0326, 0.024, 0.0012, 0, 0.0885, zc - 0.046);
    dBox(g, glassR, 0.0330, 0.0245, 0.0012, 0, 0.0885, zc + 0.002);
    /* the reticle hanging in the window: the 68 MOA ring and its centre dot */
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0062, 0.00035, 6, 40), laser); ring.position.set(0, 0.0885, zc - 0.044); dAdd(g, ring);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0007, 8, 6), laser); dot.position.set(0, 0.0885, zc - 0.044); dAdd(g, dot); }

  // ---- the drum: 20 rounds, a rust-red face with its cog, seam bands ----
  /* Tilted (Jack, 2026-11-29: "tilt it a bit"): in the render the drum hangs
     from the magazine well leaning forward, its centre ahead of the well.
     `mag` pivots at the bottom of the well; `drumIn` keeps the parts' own
     coordinates. The reload only moves mag.position, so the tilt rides along. */
  /* The drum's axis stays square across the gun: turning it about the
     vertical (tried 2026-11-29) made it stick out sideways seen from the
     front, which no real drum does. It leans forward a little and is a
     little fatter than the receiver, as in the render. */
  const mag = new THREE.Group(); mag.position.set(0, -0.060, 0.010); mag.rotation.x = 0.12; g.add(mag);
  const drumIn = new THREE.Group(); drumIn.position.set(0, 0.060, -0.010); drumIn.scale.x = 1.10; mag.add(drumIn);
  dBox(drumIn, blk, 0.040, 0.030, 0.050, 0, -0.072, 0.010);                                 // the feed tower
  for (const sx of [-1, 1]) dBox(drumIn, dk, 0.002, 0.016, 0.030, sx * 0.0202, -0.074, 0.010);
  const C = [0, -0.152, 0.010], R = 0.070;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.060, 40), blk); body.rotation.z = Math.PI / 2; body.position.fromArray(C); dAdd(drumIn, body);
  for (const bx of [-0.016, 0.016]){ const band = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0008, 0.0022, 6, 40), dk);
    band.rotation.y = Math.PI / 2; band.position.set(bx, C[1], C[2]); dAdd(drumIn, band); }
  for (const sx of [-1, 1]){
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.002, 0.0035, 8, 40), blk); rim.rotation.y = Math.PI / 2; rim.position.set(sx * 0.030, C[1], C[2]); dAdd(drumIn, rim);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.005, R - 0.005, 0.004, 40), rustDk); face.rotation.z = Math.PI / 2; face.position.set(sx * 0.0315, C[1], C[2]); dAdd(drumIn, face);
    /* the cog stamped into the face, as bold as the render's: a raised disc
       with eight broad square teeth running out almost to the rim */
    const cog = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.006, 32), rust); cog.rotation.z = Math.PI / 2; cog.position.set(sx * 0.0350, C[1], C[2]); dAdd(drumIn, cog);
    for (let k = 0; k < 8; k++){ const a = k / 8 * Math.PI * 2 + Math.PI / 8;
      const tt = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.020, 0.017), rust);
      tt.position.set(sx * 0.0350, C[1] + Math.cos(a) * 0.050, C[2] + Math.sin(a) * 0.050); tt.rotation.x = -a; dAdd(drumIn, tt); }
    const ann = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0032, 6, 28), dk); ann.rotation.y = Math.PI / 2; ann.position.set(sx * 0.0385, C[1], C[2]); dAdd(drumIn, ann);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 24), rust); hub.rotation.z = Math.PI / 2; hub.position.set(sx * 0.0390, C[1], C[2]); dAdd(drumIn, hub);
    const ctr = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 18), dk); ctr.rotation.z = Math.PI / 2; ctr.position.set(sx * 0.0420, C[1], C[2]); dAdd(drumIn, ctr);
    dBox(drumIn, st, 0.003, 0.0035, 0.014, sx * 0.0440, C[1], C[2]);                         // the winding key's slot
  }
  dDecal(drumIn, '20 RD  ·  12 GA', -0.0338, C[1] + 0.060, C[2], 0.034, 0.0045, -1);

  return { g, grip: [0, -0.074, 0.185], fore: [0, -0.072, -0.155], mag, magAt: [0, -0.151, -0.001],
    /* aimed through the holographic window: its centre on the eye line */
    aimTop: 0.0885,
    vm: { x: 0.098, y: -0.118, z: -0.40, adsZ: 0.19, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 } };
}
/* ---- THE VEX-9 (2026-12-05) ----
   Jack's reference: a suppressed 9mm submachine gun on a range bench. Laid
   out to the photo's proportions over ~0.80m: a side-folding skeleton brace
   a third of the length, a flat-topped upper with a full-length rail, a
   short slotted handguard with a ribbed vertical grip, and a suppressor as
   long as the handguard. A micro red dot on a riser, flip-up irons folded
   flat front and back, and a smoked see-through 30-round stick with the
   brass showing. The selector carries its red fire mark. Forward is f = -z;
   the side you see is the left (-x). */
function drawVEX9(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), p2 = M_POLY2();
  const blk = dmatL('vxblk', [0.026, 0.027, 0.029], 0.50, 0.44, 0);                   // the receiver's worn black anodising
  const sup = dmatL('vxsup', [0.034, 0.034, 0.036], 0.35, 0.62, 1, 0.7);              // the can: a flat cerakote
  const P = (m, pts, thick, bevel) => dProf(g, m, pts, thick, bevel);
  const holed = (m, outline, holes, th, b) => {                                       // a profile with windows cut through it
    const s = new THREE.Shape(); outline.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    for (const H of holes){ const h = new THREE.Path();
      if (H.r){ h.absarc(H.c[0], H.c[1], H.r, 0, Math.PI * 2, true); }
      else H.forEach((p, i) => i ? h.lineTo(p[0], p[1]) : h.moveTo(p[0], p[1]));
      s.holes.push(h); }
    const geo = new THREE.ExtrudeGeometry(s, { depth: th - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, -(th - 2 * b) / 2);
    const o = new THREE.Mesh(geo, m); o.rotation.y = Math.PI / 2; return dAdd(g, o); };

  // ---- upper receiver (f -0.160 .. 0.078): flat top, a bevelled rear, the ejection port on the right ----
  P(blk, [[-0.160, -0.004], [0.078, -0.004], [0.078, 0.034], [-0.150, 0.034], [-0.160, 0.024]], 0.040, 0.004);
  dRail(g, dk, 0.034, -0.205, 0.152);                                                 // full-length top rail, receiver to handguard
  dBox(g, dk, 0.003, 0.018, 0.064, 0.0205, 0.016, -0.010);                            // ejection port (right)
  dBox(g, st, 0.004, 0.010, 0.050, 0.0198, 0.016, -0.010);                            // the bolt face in it
  dBox(g, st, 0.012, 0.005, 0.006, 0.0215, 0.022, 0.028);                             // forward assist nub behind it
  dBox(g, dk, 0.030, 0.012, 0.022, 0, 0.030, 0.150);                                  // charging handle at the back of the rail
  dBox(g, st, 0.040, 0.006, 0.010, 0, 0.030, 0.162);                                  // its T-bar
  for (const sx of [-1, 1]) dBox(g, dk, 0.001, 0.0016, 0.236, sx * 0.0202, 0.002, 0.041);   // the seam between upper and lower
  // ---- lower: magwell, trigger housing, the selector with its red mark ----
  P(blk, [[-0.112, -0.004], [0.078, -0.004], [0.076, -0.044], [0.024, -0.050], [0.020, -0.026], [-0.040, -0.026], [-0.060, -0.036], [-0.112, -0.022]], 0.038, 0.004);
  dScrew(g, -0.0195, -0.014, 0.090, 'x', 0.0030); dScrew(g, -0.0195, -0.014, -0.050, 'x', 0.0030);   // takedown pins
  dScrew(g, 0.0195, -0.014, 0.090, 'x', 0.0030); dScrew(g, 0.0195, -0.014, -0.050, 'x', 0.0030);
  { const sel = new THREE.Group(); sel.position.set(-0.0205, -0.012, 0.070); g.add(sel);   // ambidextrous selector, left side
    dKnob(sel, st, 0.0048, 0.003, 0, 0, 0, 'x');
    dBox(sel, st, 0.0026, 0.0045, 0.020, -0.0010, 0, -0.008, 0.35);
    dBox(g, M_RED(), 0.0008, 0.0030, 0.0030, -0.0204, -0.003, 0.080);                 // the red fire mark
    dBox(g, M_WHITE(), 0.0008, 0.0022, 0.0022, -0.0204, -0.020, 0.081); }              // and the white safe one
  dBox(g, st, 0.0030, 0.010, 0.016, -0.0205, -0.008, -0.002);                         // bolt catch
  dBox(g, dk, 0.0040, 0.008, 0.008, 0.0200, -0.030, -0.018);                          // mag release (right)
  dDecal(g, 'VEX-9   9x19', -0.0205, 0.016, 0.040, 0.070, 0.0072, -1);
  dDecal(g, 'CX ARMS  ·  SEMI / AUTO', -0.0192, -0.034, -0.002, 0.050, 0.0045, -1);
  dDecal(g, 'N 26-1205', 0.0205, -0.016, 0.030, 0.040, 0.0050, 1);
  // ---- trigger guard and trigger ----
  P(dk, [[-0.020, -0.026], [-0.022, -0.048], [-0.086, -0.050], [-0.092, -0.026], [-0.084, -0.026], [-0.080, -0.042], [-0.030, -0.041], [-0.028, -0.026]], 0.008, 0.0012);
  dBox(g, st, 0.005, 0.020, 0.006, 0, -0.034, 0.048, 0.32);
  // ---- pistol grip: raked, a stippled panel each side, a finger groove, a flat base ----
  P(po, [[-0.084, -0.024], [-0.124, -0.024], [-0.154, -0.122], [-0.112, -0.130], [-0.100, -0.080], [-0.094, -0.060], [-0.096, -0.046]], 0.032, 0.005);
  for (const sx of [-1, 1]){ const pan = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.060, 0.022), p2);
    pan.position.set(sx * 0.0165, -0.078, 0.121); pan.rotation.x = -0.30; dAdd(g, pan);
    for (let k = 0; k < 7; k++){ const dot = new THREE.Mesh(new THREE.BoxGeometry(0.0008, 0.0035, 0.018), po);   // stipple rows
      dot.position.set(sx * 0.0176, -0.056 - k * 0.0075, 0.114 + k * 0.0023); dot.rotation.x = -0.30; dAdd(g, dot); } }
  dBox(g, p2, 0.034, 0.007, 0.044, 0, -0.128, 0.134, -0.28);                          // its base

  // ---- side-folding brace: hinge block, a skeleton arm, the butt with its sling slot ----
  P(dk, [[-0.160, 0.030], [-0.186, 0.030], [-0.186, -0.020], [-0.160, -0.020]], 0.036, 0.003);   // hinge block
  dKnob(g, st, 0.0052, 0.044, 0, 0.004, 0.178);                                       // hinge pin, upright
  dBox(g, st, 0.004, 0.012, 0.010, 0.020, 0.010, 0.174);                              // the fold latch (right)
  holed(po, [[-0.186, 0.030], [-0.372, 0.034], [-0.392, 0.026], [-0.414, -0.098], [-0.402, -0.126], [-0.378, -0.126],
             [-0.366, -0.082], [-0.330, -0.046], [-0.240, -0.024], [-0.186, -0.018]],
        [ [[-0.206, 0.012], [-0.354, 0.016], [-0.358, -0.060], [-0.214, -0.006]],        // the skeleton's big opening: a top beam, a strut, the butt
          { c: [-0.382, 0.004], r: 0.0075 },                                             // the hole at the top of the butt
          [[-0.384, -0.086], [-0.396, -0.084], [-0.400, -0.112], [-0.388, -0.112]] ],    // the sling slot at its toe
        0.036, 0.004);
  P(M_POLY2(), [[-0.391, 0.027], [-0.413, -0.099], [-0.421, -0.097], [-0.399, 0.028]], 0.040, 0.002);   // rubber butt pad along its rake
  dBox(g, p2, 0.010, 0.006, 0.040, 0, -0.022, 0.300);                                 // adjust tab under the arm
  dScrew(g, -0.0185, 0.014, 0.355, 'x', 0.0035); dScrew(g, 0.0185, 0.014, 0.355, 'x', 0.0035);

  // ---- handguard (f 0.078 .. 0.208): slotted, a short side rail low at the front, the vertical grip ----
  P(blk, [[0.078, -0.024], [0.204, -0.024], [0.208, -0.018], [0.208, 0.030], [0.204, 0.034], [0.078, 0.034]], 0.044, 0.004);
  for (const sx of [-1, 1]){
    for (let k = 0; k < 3; k++) s12Slot(g, po, sx * 0.0222, 0.016, -0.100 - k * 0.032, 0.024, 0.0080);   // M-LOK slots, top row
    s12Slot(g, po, sx * 0.0222, -0.010, -0.100, 0.024, 0.0080);                                          // one below, at the back
    dBox(g, dk, 0.004, 0.016, 0.070, sx * 0.0240, -0.008, -0.160);                    // the side rail's base, low at the front
    for (let z = -0.191; z < -0.128; z += 0.010) dBox(g, dk, 0.0035, 0.018, 0.0052, sx * 0.0262, -0.008, z);
    dScrew(g, sx * 0.0222, 0.016, -0.196, 'x', 0.0028);
  }
  dBox(g, dk, 0.020, 0.006, 0.090, 0, -0.0265, -0.150);                               // bottom rail
  for (let z = -0.190; z < -0.108; z += 0.010) dBox(g, dk, 0.022, 0.004, 0.0052, 0, -0.0305, z);
  dBox(g, dk, 0.028, 0.012, 0.036, 0, -0.035, -0.140);                                // the grip's clamp
  dKnob(g, st, 0.0042, 0.006, 0.016, -0.035, -0.140, 'x');
  { const fg = new THREE.Mesh(new THREE.CylinderGeometry(0.0150, 0.0140, 0.074, 20), po);   // vertical grip, smooth upper
    fg.position.set(0, -0.077, -0.140); dAdd(g, fg);
    for (let k = 0; k < 5; k++){ const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0156, 0.0156, 0.0042, 20), p2);   // the ribbed lower third
      rib.position.set(0, -0.098 - k * 0.0062, -0.140); dAdd(g, rib); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0150, 0.0136, 0.008, 20), p2); cap.position.set(0, -0.128, -0.140); dAdd(g, cap); }
  // ---- folded flip-up irons, front and back ----
  P(st, [[0.150, 0.042], [0.190, 0.042], [0.190, 0.052], [0.158, 0.050]], 0.018, 0.002);   // front, lying forward
  dBox(g, dk, 0.022, 0.008, 0.026, 0, 0.0405, -0.176);                                // its base on the rail
  P(st, [[-0.142, 0.042], [-0.108, 0.042], [-0.112, 0.050], [-0.140, 0.051]], 0.020, 0.002);   // rear, lying back
  dBox(g, dk, 0.024, 0.008, 0.026, 0, 0.0405, 0.128);

  // ---- barrel nut, the suppressor's mount and the can ----
  dTube(g, st, 0.0105, 0.030, 0, 0.012, -0.220);                                      // the stub of barrel
  dTube(g, dk, 0.0160, 0.022, 0, 0.012, -0.232);                                      // the QD mount
  dKnurl(g, st, 0.0166, 0.012, -0.240, -0.226);
  dTube(g, sup, 0.0235, 0.176, 0, 0.012, -0.332, 0.0235, 28);                         // the can, f 0.244 .. 0.420
  dTube(g, sup, 0.0215, 0.008, 0, 0.012, -0.424, 0.0235, 28);                         // its rounded front
  dTube(g, sup, 0.0215, 0.008, 0, 0.012, -0.240, 0.0235, 28);                         // and back
  for (const z of [-0.252, -0.412]) dTube(g, dk, 0.0240, 0.003, 0, 0.012, z, 0.0210, 28);   // the end caps' seams
  dTube(g, M_POLY(), 0.0055, 0.002, 0, 0.012, -0.4285);                                // the bore at the muzzle
  dDecal(g, 'CX-S9  ·  9mm', -0.0237, 0.012, -0.330, 0.060, 0.0060, -1);

  // ---- micro red dot on a riser (a T-2 type): see-through tube, flip caps open ----
  const RD = { y: 0.072, z: 0.000, r: 0.0118 };
  dBox(g, dk, 0.026, 0.008, 0.050, 0, 0.0420, RD.z);                                  // riser base on the rail
  dBox(g, dk, 0.020, 0.016, 0.040, 0, 0.0540, RD.z);                                  // the riser
  for (const sx of [-1, 1]) dScrew(g, sx * 0.0132, 0.0420, RD.z, 'x', 0.0034);         // its cross-bolt nuts
  dBox(g, dk, 0.026, 0.008, 0.032, 0, 0.0610, RD.z);                                  // the sight's own base
  { const tm = dmatL('vxrdtube', [0.026, 0.027, 0.029], 0.50, 0.44, 0); tm.side = THREE.DoubleSide;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(RD.r + 0.0030, RD.r + 0.0030, 0.030, 28, 1, true), tm);
    tube.rotation.x = Math.PI / 2; tube.position.set(0, RD.y, RD.z); dAdd(g, tube);
    for (const dz of [-0.015, 0.015]){ const ring = new THREE.Mesh(new THREE.TorusGeometry(RD.r + 0.0018, 0.0016, 8, 28), blk);
      ring.position.set(0, RD.y, RD.z + dz); dAdd(g, ring); } }
  dKnob(g, dk, 0.0060, 0.010, 0, RD.y + RD.r + 0.0065, RD.z);                         // elevation turret
  dKnob(g, dk, 0.0060, 0.010, 0.0185, RD.y, RD.z, 'x');                               // windage, right
  dKnob(g, dk, 0.0068, 0.008, -0.0180, RD.y + 0.003, RD.z + 0.004, 'x');              // brightness knob, left
  for (const sx of [-1, 1]) dBox(g, dk, 0.004, 0.024, 0.026, sx * 0.0155, RD.y - 0.004, RD.z);   // the protective wings
  { const glassF = dmat('vxglassF', 0x5a1a2a, 0.6, 0.05, { transparent: true, opacity: 0.18, depthWrite: false, emissive: new THREE.Color(0x14040a) });
    const lf = new THREE.Mesh(new THREE.CircleGeometry(RD.r, 24), glassF); lf.position.set(0, RD.y, RD.z - 0.012); lf.rotation.y = Math.PI; dAdd(g, lf);
    const lens2 = lf.clone(); lens2.rotation.y = 0; dAdd(g, lens2); }
  dDecal(g, 'MRD-2  2 MOA', -0.0150, RD.y - 0.012, RD.z, 0.026, 0.0040, -1);

  // ---- the magazine: smoked translucent polymer, the brass stacked in it ----
  /* `mag` pivots at the top of the well, a little forward-raked like the
     photo's; the reload only moves its position. */
  const mag = new THREE.Group(); mag.position.set(0, -0.040, -0.048); mag.rotation.x = -0.10; g.add(mag);
  const smoke = dmat('vxmag', 0x1a1c1e, 0.10, 0.28, { transparent: true, opacity: 0.55, depthWrite: false });
  const L = 0.150, W = 0.022, D = 0.036;
  { const body = new THREE.Mesh(new THREE.BoxGeometry(W, L, D), smoke); body.position.set(0, -L / 2, 0); body.renderOrder = 2; dAdd(mag, body); }
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) dBox(mag, po, 0.0010, 0.0025, 0.032, sx * (W / 2 + 0.0004), -0.020 - k * 0.026, 0);   // the ribs along it
  dBox(mag, blk, W + 0.004, 0.012, D + 0.004, 0, -L - 0.004, 0.001);                  // floor plate
  dBox(mag, blk, W + 0.006, 0.004, D + 0.006, 0, -L - 0.010, 0.001);
  dBox(mag, blk, W + 0.001, 0.010, D + 0.001, 0, -0.004, 0);                          // the collar where it seats
  { const br = M_BRASS(), cu = dmatL('vxcu', [0.42, 0.17, 0.07], 1.0, 0.35, 1);       // 9mm rounds, staggered, nose forward
    for (let k = 0; k < 13; k++){ const y = -0.012 - k * 0.0105, x = (k % 2 ? 1 : -1) * 0.0040;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.019, 12), br); c.rotation.x = Math.PI / 2; c.position.set(x, y, 0.004); dAdd(mag, c);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.0048, 10, 8), cu); b.scale.set(1, 1, 1.5); b.position.set(x, y, -0.008); dAdd(mag, b); } }
  dDecal(mag, '30 RD  9mm', -(W / 2 + 0.0008), -L + 0.020, 0, 0.026, 0.0045, -1);

  return { g, grip: [0, -0.074, 0.118], fore: [0, -0.072, -0.140], mag, magAt: [0, -0.200, -0.060],
    /* aimed through the red dot's tube: its centre on the eye line */
    aimTop: RD.y,
    vm: { x: 0.098, y: -0.118, z: -0.40, adsZ: 0.15, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 } };
}
function drawPistol(heavy){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), p2 = M_POLY2();
  const L = heavy ? 0.125 : 0.110, sl = heavy ? st : dk;
  // slide: stepped down at the muzzle
  dProf(g, sl, [[-0.090, 0.006], [L, 0.006], [L, 0.030], [L - 0.012, 0.040], [-0.085, 0.040], [-0.090, 0.030]], 0.029, 0.004);
  for (let i = 0; i < 7; i++) dBox(g, po, 0.0305, 0.024, 0.0025, 0, 0.022, 0.048 + i * 0.006);     // rear serrations
  for (let i = 0; i < 5; i++) dBox(g, po, 0.0305, 0.016, 0.0022, 0, 0.022, -L + 0.026 + i * 0.006);   // front ones
  dBox(g, po, 0.004, 0.012, 0.040, 0.0152, 0.028, -0.02);                                           // ejection port
  dBox(g, st, 0.012, 0.006, 0.034, 0.004, 0.036, -0.020);                                           // the barrel hood showing through it
  dBox(g, st, 0.0016, 0.004, 0.022, 0.0152, 0.032, 0.010);                                          // extractor
  if (heavy) for (let i = 0; i < 3; i++) dBox(g, po, 0.012, 0.0016, 0.016, 0, 0.0403, -0.030 - i * 0.022);   // lightening cuts on top
  dTube(g, st, 0.0065, 0.012, 0, 0.022, -L - 0.004);                                                // barrel crown
  if (heavy){                                                                                       // a compensator, ported on top
    dProf(g, st, [[L, 0.006], [L + 0.030, 0.006], [L + 0.030, 0.034], [L, 0.036]], 0.029, 0.004);
    for (let i = 0; i < 3; i++) dBox(g, po, 0.012, 0.0016, 0.006, 0, 0.0345, -L - 0.006 - i * 0.008);
  }
  // frame, dust cover, beavertail and raked grip, in one outline
  dProf(g, po, [[L - 0.004, 0.004], [L - 0.004, -0.014], [0.030, -0.016], [0.018, -0.040], [-0.022, -0.034], [-0.052, -0.128], [-0.098, -0.120],
               [-0.082, -0.030], [-0.110, -0.004], [-0.098, 0.006]], 0.027, 0.005);
  for (let i = 0; i < 3; i++) dBox(g, p2, 0.0272, 0.0024, 0.006, 0, -0.0150, -0.050 - i * 0.012);  // rail slots under the dust cover
  if (heavy){ dBox(g, dk, 0.022, 0.014, 0.050, 0, -0.022, -0.080); dTube(g, M_GLASS(), 0.008, 0.004, 0, -0.022, -0.107); }   // rail and a light
  dProf(g, dk, [[0.030, -0.016], [0.034, -0.044], [-0.012, -0.050], [-0.022, -0.034]], 0.005, 0.001);                     // trigger guard
  dBox(g, st, 0.004, 0.018, 0.005, 0, -0.026, -0.006, 0.25);                                        // trigger
  dBox(g, dk, 0.003, 0.004, 0.040, -0.0148, 0.002, -0.004);                                         // slide stop, left side
  dBox(g, dk, 0.004, 0.006, 0.006, -0.0150, 0.006, 0.014);                                          // its paddle
  dBox(g, dk, 0.003, 0.004, 0.010, -0.0145, -0.004, -0.030);                                        // takedown lever
  dBox(g, dk, 0.004, 0.009, 0.009, -0.0145, -0.030, 0.026);                                         // magazine release
  dProf(g, st, [[L - 0.022, 0.040], [L - 0.012, 0.040], [L - 0.014, 0.050], [L - 0.020, 0.050]], 0.004, 0.0008);          // front sight
  dBox(g, M_WHITE(), 0.0022, 0.0022, 0.001, 0, 0.0462, -(L - 0.0215));                              // three-dot sights: the front
  dBox(g, st, 0.020, 0.010, 0.010, 0, 0.045, 0.078); dBox(g, po, 0.006, 0.010, 0.012, 0, 0.0452, 0.078);                  // rear sight, notched
  for (const sx of [-1, 1]) dBox(g, M_WHITE(), 0.0022, 0.0022, 0.001, sx * 0.0062, 0.0462, 0.0728);  // and the rear two
  // grip: stippled panels on both sides, a backstrap, a flared magwell
  for (const sx of [-1, 1]){
    dProf(g, p2, [[-0.030, -0.044], [-0.058, -0.112], [-0.088, -0.108], [-0.070, -0.040]], 0.002, 0.0004, sx * 0.0136, 0, 0);
  }
  dBox(g, p2, 0.022, 0.060, 0.006, 0, -0.072, 0.084, -0.38);                                        // backstrap
  dProf(g, dk, [[-0.050, -0.122], [-0.100, -0.116], [-0.102, -0.128], [-0.050, -0.134]], 0.030, 0.003);   // magwell flare
  dDecal(g, heavy ? 'CX-PX  10mm AUTO' : 'CX-P9  9x19', -0.0148, 0.022, -0.030, heavy ? 0.075 : 0.060, 0.0075, -1);
  const mag = dProf(g, dk, [[-0.058, -0.124], [-0.094, -0.118], [-0.100, -0.140], [-0.056, -0.146]], 0.024, 0.003);       // the floor plate you see
  return { g, grip: [0, -0.072, 0.066], fore: [-0.020, -0.088, 0.058], mag, magAt: [0, -0.150, 0.078], small: true,
    /* Held out toward arm's length with both hands in view, and through a
       gentler lens than the long guns (64, not 54): a pistol stretched as
       much as the PAC-9 filled the corner of the screen and pushed its own
       hands out of the frame. Aiming pushes it a little further out. */
    vm: { x: 0.07, y: -0.085, z: -0.38, adsZ: -0.06, rx: 0.02, ry: 0.05, rz: -0.02, viewFov: 64, motion: 0.6 } };
}

/* ---- the hand and arm ----
   Origin AT THE PALM, so moving the group moves the hand and the arm
   follows. Four fingers curled round whatever is held (each two short
   segments, bent), a thumb, a padded back of the hand with knuckle
   guards, a wrist strap, then a sleeve with a forearm guard running back
   toward the elbow. `curl` closes the fingers: 1 is a fist round a grip,
   less is a hand cupped under a fore-end. `side` mirrors the thumb. */
function drawArm(elbow, side, curl){
  const g = new THREE.Group(), e = new THREE.Vector3().fromArray(elbow).normalize(), gv = M_GLOVE(), c = curl == null ? 1 : curl;
  dBox(g, gv, 0.074, 0.030, 0.084, 0, 0, 0);                                             // palm
  dBox(g, M_PAD(), 0.066, 0.012, 0.060, 0, 0.020, 0.004);                                // padded back of the hand
  for (let i = 0; i < 4; i++) dBox(g, M_RED(), 0.013, 0.008, 0.016, -0.027 + i * 0.018, 0.027, -0.030);   // knuckle guards
  for (let i = 0; i < 4; i++){                                                           // fingers, curling down and back under the palm
    const f = new THREE.Group(); f.position.set(-0.027 + i * 0.018, -0.004, -0.042); f.rotation.x = -0.9 * c - 0.2; g.add(f);
    dBox(f, gv, 0.0155, 0.016, 0.040, 0, 0, -0.018);
    const t = new THREE.Group(); t.position.set(0, 0, -0.038); t.rotation.x = -1.25 * c - 0.15; f.add(t);
    dBox(t, gv, 0.0145, 0.015, 0.034, 0, 0, -0.015);
  }
  const th = new THREE.Group(); th.position.set(side * 0.040, 0, -0.006); th.rotation.set(-0.35, side * 0.55, side * -0.5); g.add(th);
  dBox(th, gv, 0.018, 0.018, 0.046, 0, 0, -0.020);                                        // thumb
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), e);
  const seg = (m, r0, r1, len, at) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 14), m); o.quaternion.copy(q); o.position.copy(e).multiplyScalar(at); return dAdd(g, o); };
  seg(gv, 0.033, 0.036, 0.05, 0.062);                                                     // wrist
  seg(M_RED(), 0.0365, 0.0375, 0.012, 0.092);                                             // strap
  seg(M_SLEEVE(), 0.036, 0.052, 0.44, 0.31);                                              // sleeve, widening to the elbow
  seg(M_PAD(), 0.041, 0.051, 0.20, 0.25).scale.set(1.03, 1, 1.03);                        // forearm guard
  return g;
}

/* Put a drawn gun, and two arms, in a weapon slot. The arm is built
   reaching along its own -Z with the palm down; `rot` turns the hand to
   suit what it holds without moving where the elbow is, because the elbow
   direction is given in the hand's own turned frame. */
const VM_RIGS = [];
function mountGun(slot, built){
  const holder = weaponHolders[slot];
  while (holder.children.length) holder.remove(holder.children[0]);
  const rig = new THREE.Group(); rig.position.set(0.02, -0.03, 0.05); rig.add(built.g); holder.add(rig);
  const right = drawArm([0.30, -0.34, 0.89], 1, 1); right.position.fromArray(built.grip); rig.add(right);
  const left = drawArm([-0.66, -0.30, 0.69], -1, built.small ? 1 : 0.5); left.position.fromArray(built.fore); rig.add(left);
  VM_RIGS[slot] = { left, right, mag: built.mag, shell: !!built.shell, grip: new THREE.Vector3().fromArray(built.grip),
    fore: new THREE.Vector3().fromArray(built.fore), magAt: new THREE.Vector3().fromArray(built.magAt),
    magHome: built.mag ? built.mag.position.clone() : null };
  WEAPONS[slot].aimTop = built.aimTop != null ? rig.position.y + built.aimTop : centrelineTop(built.g.parent, 0.03);
  /* Each drawn gun now carries a PAC-9-style pose and lens (2026-11-21). */
  if (built.vm) WEAPONS[slot].vm = built.vm;
}
[drawRifle(), drawSniper(), drawShotgun(), drawPistol(false), drawPistol(true), drawS12K(), drawVEX9()].forEach((b, i) => mountGun(i, b));
/* ---- THE PAC-9 (2026-11-21) ----
   Jack: "use that gun to replace the rifle". The rifle is now the PAC-9
   "Longshore" carbine from Saltline (Mini games/SALETINE), the browser FPS
   Claude Fable 5.2 built in one run for Felix Rieseberg (Anthropic). All
   credit for its design is that game's. Saltline builds it in code at
   start-up from about a thousand lines of hand-placed parts; what is here
   is that model's finished geometry, read out of the running game once and
   packed into assets/pac9.bin (~1MB, ~550KB gzipped): the receiver,
   handguard, holographic sight, a tan magazine with brass in it, the
   markings, and the two gloved hands posed on it.

   The file holds one mesh per finish. The finish is what makes it look
   real, so it is ported as it was: each is a dark base colour times a
   per-vertex tint (part colour plus a little noise), then a small shader
   that varies the roughness in object space - scuffs and smudges on the
   anodised aluminium, machining rings on the phosphated steel, stipple on
   the polymer - and bumps the normal by the same height, so a highlight
   breaks up as it slides along the gun the way it does on a real one.

   Until the file lands, slot 0 keeps the drawn rifle above, so the game
   never shows an empty hand. */
const PAC9 = { url: 'assets/pac9.bin', sightY: 0.069, muzzle: -0.531,
  /* Where the model sits in the rig: its bore on the gun's own axis and its
     muzzle at (0, 0, -0.55) in gun space, which is where the tracers leave
     from (muzzleWorld, effects.js) - so they still leave the barrel. */
  at: [0, 0.03, -0.069],
  /* Saltline draws its gun through a second camera at 54 degrees while the
     world uses 74, which is why the gun is large in the frame without the
     wide-angle stretch a gun close to an 80 degree lens gets. The same
     picture comes from one camera by scaling the gun's view-space x and y
     by tan(fov/2) / tan(viewFov/2) - see the viewmodel pose in loop.js. */
  vm: { x: 0.098, y: -0.122, z: -0.256, adsZ: 0.14, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 },
  /* The left hand's trip to the magazine, from where it holds the handguard
     to where it grips the magazine (Saltline's own two poses). */
  magTrip: [0.0015, -0.088, 0.1615] };

const PAC9_DETAIL_PARS = `
varying vec3 vObjP; varying vec3 vWNrm; varying vec3 vONrm; uniform float uKind;
float dh3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dh3(i), dh3(i + vec3(1,0,0)), f.x), mix(dh3(i + vec3(0,1,0)), dh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dh3(i + vec3(0,0,1)), dh3(i + vec3(1,0,1)), f.x), mix(dh3(i + vec3(0,1,1)), dh3(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 dBump(vec3 N, float h){ vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition); float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx); float det = dot(dpdx, r1); vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - g); }
`;
const PAC9_DETAIL_ROUGH = `
vec3 dP = vObjP;
float dSm = dn3(dP * 36.0), dSm2 = dn3(dP * 150.0 + 7.0), dFine = dn3(dP * 2400.0);
float dHt = 0.0, dR = 0.0;
if (uKind < 0.5) {                       // anodised aluminium: scuffs and smudges
  float scuff = smoothstep(0.70, 0.9, dn3(dP * vec3(420.0, 420.0, 26.0) + 3.0));
  float smudge = smoothstep(0.55, 0.8, dn3(dP * 55.0 + 11.0));
  dR = (dSm - 0.5) * 0.20 + (dSm2 - 0.5) * 0.10 + (dFine - 0.5) * 0.08 + scuff * 0.18 - smudge * 0.12;
  dHt = dFine * 0.000010 - scuff * 0.000015;
} else if (uKind < 1.5) {                // phosphated steel: turned rings and streaks along the bore
  float ring = sin(dP.z * 5200.0) * 0.5 + 0.5, streak = dn3(vec3(dP.z * 950.0, 1.0, 2.0));
  dR = (streak - 0.5) * 0.26 + (dSm - 0.5) * 0.14 + (dFine - 0.5) * 0.10;
  dHt = ring * 0.000014 + dFine * 0.000010;
} else {                                 // polymer and fabric: stipple
  float st = dn3(dP * 1500.0) * 0.6 + dn3(dP * 3100.0 + 5.0) * 0.4;
  dR = (dSm - 0.5) * 0.18 + (st - 0.5) * 0.14 - smoothstep(0.6, 0.85, dSm2) * 0.10;
  dHt = st * 0.000075;
}
roughnessFactor = clamp(roughnessFactor + dR, 0.10, 1.0);
`;
function pac9Detail(m, kind){
  m.extensions = { derivatives: true };            // dFdx under WebGL1; WebGL2 has it anyway
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uKind = { value: kind };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vWNrm; varying vec3 vONrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position; vONrm = normal; vWNrm = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PAC9_DETAIL_PARS)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + PAC9_DETAIL_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = dBump(normal, dHt);');
  };
  m.customProgramCacheKey = () => 'pac9-detail-' + kind;
  return m;
}
/* Colours are LINEAR, as Saltline gives them: three r128 takes a number
   straight as linear, so these go in with setRGB, not as hex. */
function pac9Mats(){
  const std = (name, rgb, roughness, metalness, kind, envK) => {
    const m = new THREE.MeshStandardMaterial({ roughness, metalness, vertexColors: true });
    m.color.setRGB(rgb[0], rgb[1], rgb[2]); m.name = name; m.userData.envK = envK;
    if (kind != null) pac9Detail(m, kind);
    return lookTag(m, { metalness, roughness }, { metalness: 0, roughness });
  };
  return {
    pac9_anodised:    std('pac9_anodised',    [0.0085, 0.009, 0.0105], 0.40, 0.45, 0, 1.0),
    pac9_phosphate:   std('pac9_phosphate',   [0.016, 0.016, 0.0165],  0.50, 0.70, 1, 1.0),
    pac9_polymer:     std('pac9_polymer',     [0.0125, 0.0128, 0.0135], 0.62, 0, 2, 0.8),
    pac9_polymer_tan: std('pac9_polymer_tan', [0.105, 0.08, 0.05],     0.62, 0, 2, 0.8),
    pac9_matte:       std('pac9_matte',       [1, 1, 1],               0.92, 0, null, 0.6),
    /* These two were textured on the GPU in Saltline and cannot be read
       back, so they are plain: woven fabric is rough and dark, brass is
       brass. The glove's own vertex tint still carries its panels. */
    /* The glove's tint is its real palette - tan leather palms, blue-grey
       fabric - and in Saltline it is multiplied by a woven texture as
       well; 0.4 of the base stands in for that texture's average. */
    glove_fabric:     std('glove_fabric',     [0.0067, 0.0074, 0.0093], 0.95, 0, 2, 0.7),
    brass:            std('brass',            [0.539, 0.323, 0.0595],  0.32, 1.0, 1, 1.0),
  };
}
/* The sight's glass: a coated window that reflects the sky, and the
   holographic reticle - a 65 MOA ring with four ticks - projected along the
   bore, so it stays on the target as your eye moves behind the glass, which
   is the point of a holographic sight. Saltline's shader, with one change:
   no centre dot. The game's own red dot (weapons.js) is fixed to the camera
   because that is where the shot goes, so it sits inside this ring. */
const PAC9_LENS = {
  /* The sky the glass reflects: this game's (litSkyTexture, linear), not
     Saltline's - zenith, horizon, and the sun where the sky's break is. */
  uniforms: { uBright: { value: 7 }, uSun: { value: new THREE.Vector3().fromArray(EDGE.sun).normalize() },
              uSunCol: { value: new THREE.Vector3(1, 0.78, 0.55) }, uZen: { value: new THREE.Vector3(0.55, 0.58, 0.60) },
              uHor: { value: new THREE.Vector3(0.34, 0.37, 0.39) }, uTilt: { value: 0.1 } },
  vertexShader: `
    varying vec3 vView, vFwd, vRight, vUp, vWPos, vWN; varying vec2 vUv;
    uniform float uTilt;
    void main(){
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz;
      vFwd = (modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz; vRight = (modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz; vUp = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
      vWN = normalize(mat3(modelMatrix) * normalize(vec3(0.0, -uTilt, 1.0)));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying vec3 vView, vFwd, vRight, vUp, vWPos, vWN; varying vec2 vUv;
    uniform float uBright; uniform vec3 uSun, uSunCol, uZen, uHor;
    void main(){
      vec3 d = normalize(vView), fw = normalize(vFwd);
      float k = max(dot(d, fw), 1e-3);
      vec2 a = vec2(dot(d, normalize(vRight)), dot(d, normalize(vUp))) / k;
      float r = length(a), px = max(fwidth(r), 1e-5);
      float ringW = max(0.00045, px * 0.6);
      float ring = 1.0 - smoothstep(ringW - px * 0.5, ringW + px, abs(r - 0.0128));
      float tick = (1.0 - smoothstep(0.0, px * 1.2 + 0.0004, min(abs(a.x), abs(a.y)))) * step(0.0128, r) * (1.0 - smoothstep(0.0165, 0.0175, r));
      float ret = clamp(ring * 0.8 + tick * 0.8, 0.0, 1.0);
      vec3 retCol = vec3(1.0, 0.11, 0.045) * ret * uBright;
      vec3 wv = normalize(vWPos - cameraPosition); vec3 n = normalize(vWN); if (dot(n, wv) > 0.0) n = -n;
      vec3 rf = reflect(wv, n);
      float fres = pow(1.0 - abs(dot(wv, n)), 3.0);
      vec3 sky = mix(uHor, uZen, clamp(rf.y * 1.4 + 0.2, 0.0, 1.0));
      float sd = max(dot(rf, uSun), 0.0);
      sky += uSunCol * (pow(sd, 6.0) * 0.6 + pow(sd, 90.0) * 6.0);
      float band = smoothstep(0.25, 0.5, vUv.x * 0.6 + vUv.y) * (1.0 - smoothstep(0.62, 0.95, vUv.x * 0.6 + vUv.y));
      vec3 coat = mix(vec3(0.30, 0.50, 0.95), vec3(1.0, 0.62, 0.28), clamp(fres * 2.2 + vUv.y * 0.75 - 0.15, 0.0, 1.0));
      vec2 e = abs(vUv - 0.5) * 2.0; float edge = smoothstep(0.90, 1.0, max(e.x, e.y));
      float refl = 0.12 + 0.60 * fres + 0.07 * band;
      vec2 eg = (vUv - vec2(0.5, 0.16)) * vec2(1.0, 1.6); retCol += vec3(1.0, 0.10, 0.04) * 0.20 * exp(-dot(eg, eg) * 60.0) * (1.0 - smoothstep(0.985, 0.9995, k));
      vec3 col = (sky * 1.5 + vec3(0.03, 0.035, 0.045)) * coat * refl * (1.0 - edge) + retCol;
      float alpha = clamp(0.20 + 0.32 * fres + 0.05 * band + 0.6 * edge, 0.0, 0.94);
      gl_FragColor = vec4(col, alpha);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }` };
function pac9Lens(){
  /* The window's outline in the sight's own plane, 4cm behind the hood's
     front edge, with UVs across its bounding box as Saltline had them. */
  const w = [[-0.01616, 0.05688], [-0.01616, 0.07728], [-0.01232, 0.08112], [0.01232, 0.08112], [0.01616, 0.07728], [0.01616, 0.05688]];
  const p = [], uv = [];
  for (const [x, y] of w){ p.push(x, y, -0.031); uv.push((x + 0.01616) / 0.03232, (y - 0.05688) / 0.02424); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([1, 0, 5, 5, 4, 3, 3, 2, 1, 1, 5, 3]);
  const m = new THREE.ShaderMaterial(Object.assign({ transparent: true, depthWrite: false, side: THREE.DoubleSide }, PAC9_LENS));
  m.extensions = { derivatives: true };
  const o = new THREE.Mesh(g, m); o.renderOrder = 5; o.frustumCulled = false;
  return o;
}
/* Unpack assets/pac9.bin: [u32 header length][header JSON][chunks], each
   mesh quantised - positions int16 across its own bounding box, normals
   int8, tints uint16 across their own range - and indexed. */
function pac9Build(buf){
  const dv = new DataView(buf), hn = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hn)));
  const base = 4 + hn + ((4 - ((4 + hn) % 4)) % 4);
  const mats = pac9Mats(), root = new THREE.Group(), groups = {};
  for (const part of head.parts){
    const nv = part.nv, g = new THREE.BufferGeometry();
    const qp = new Int16Array(buf, base + part.pos, nv * 3), pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv * 3; i++){ const k = i % 3; pos[i] = part.min[k] + (qp[i] + 32768) / 65535 * part.size[k]; }
    const qn = new Int8Array(buf, base + part.nrm, nv * 3), nrm = new Float32Array(nv * 3);
    for (let i = 0; i < nv * 3; i++) nrm[i] = qn[i] / 127;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    if (part.col >= 0){
      const qc = new Uint16Array(buf, base + part.col, nv * 3), col = new Float32Array(nv * 3);
      for (let i = 0; i < nv * 3; i++) col[i] = qc[i] / 65535 * part.cmax;
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (part.uv >= 0) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.slice(base + part.uv, base + part.uv + nv * 8)), 2));
    const ib = buf.slice(base + part.idx, base + part.idx + part.ni * (part.big ? 4 : 2));
    g.setIndex(new THREE.BufferAttribute(part.big ? new Uint32Array(ib) : new Uint16Array(ib), 1));
    g.computeBoundingSphere();
    let m;
    if (part.mapImg){                              // the stencilled markings, as a decal over the receiver
      const img = new Image(); img.src = part.mapImg;
      const t = new THREE.Texture(img); img.onload = () => { t.needsUpdate = true; };
      t.encoding = THREE.sRGBEncoding; t.flipY = part.flipY; t.anisotropy = 4;
      m = lookTag(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: part.rough, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { metalness: 0, roughness: part.rough }, { metalness: 0, roughness: part.rough });
    } else m = mats[part.mat];
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = false;
    /* Parts that move (the magazine, each hand) share a group, placed by the
       matrix the part was exported with; the rest sit at the origin. */
    if (part.role === 'gun') root.add(mesh);
    else {
      let grp = groups[part.role];
      if (!grp){ grp = groups[part.role] = new THREE.Group();
        new THREE.Matrix4().fromArray(part.matrix).decompose(grp.position, grp.quaternion, grp.scale); root.add(grp); }
      grp.add(mesh);
    }
  }
  const lens = pac9Lens(); root.add(lens);
  return { root, mag: groups.g5, right: groups.g9, left: groups.g10, lens };
}
let PAC9_BUILT = null;
function mountPac9(b){
  const holder = weaponHolders[0];
  while (holder.children.length) holder.remove(holder.children[0]);
  const rig = new THREE.Group(); rig.position.set(0.02, -0.03, 0.05); holder.add(rig);
  b.root.position.fromArray(PAC9.at); rig.add(b.root);
  const fore = b.left.position.clone();
  VM_RIGS[0] = { left: b.left, right: b.right, mag: b.mag, shell: false,
    grip: b.right.position.clone(), fore, magAt: fore.clone().add(new THREE.Vector3().fromArray(PAC9.magTrip)),
    magHome: b.mag.position.clone() };
  /* Aiming brings the sight's window centre, not the hood's top, to the eye. */
  WEAPONS[0].aimTop = rig.position.y + PAC9.at[1] + PAC9.sightY;
  WEAPONS[0].vm = PAC9.vm;
  PAC9_BUILT = b;
  gloveEveryGun(b);
  if (typeof lookSoon === 'function') lookSoon();     // give the new materials the current look
}
/* THE SAME HANDS ON EVERY GUN (2026-11-21). Jack: "the hand used for rifle
   and other gun is not the same tho?" - the rifle had Saltline's gloves and
   everything else the old drawn arms. Now every slot gets the gloves.
   Saltline posed them on the PAC-9, so they are placed on another gun by
   the same two points each gun already gives its arms (drawn.js):
   - the right hand keeps its offset from the PAC-9's grip (Saltline's
     `grip`, [0, -0.1, 0.073]) and goes the same distance from that gun's
     `grip`;
   - the left keeps its offset from the bottom of the PAC-9's handguard
     under where it holds it, and goes to the bottom of that gun's fore-end
     (its `fore`, which sat a centimetre under it for the old palm).
   Same orientation: every gun points down -Z. The reload's trip is the
   old one, measured from the new resting place, so armsFrame needs no
   change. Clones share the PAC-9's geometry and materials. */
const PAC9_GRIP = [0, -0.1, 0.073], PAC9_FORE = [0, -0.021, -0.236];
function gloveEveryGun(b){
  const rOff = b.right.position.clone().sub(new THREE.Vector3().fromArray(PAC9_GRIP));
  const lOff = b.left.position.clone().sub(new THREE.Vector3().fromArray(PAC9_FORE));
  for (let i = 1; i < GUN_N; i++){
    const r = VM_RIGS[i]; if (!r) continue;
    const parent = r.right.parent;
    const right = b.right.clone(), left = b.left.clone();
    right.position.copy(r.grip).add(rOff);
    const foreBottom = r.fore.clone(); foreBottom.y += 0.01;
    left.position.copy(foreBottom).add(lOff);
    parent.remove(r.right); parent.remove(r.left); parent.add(right, left);
    r.magAt = left.position.clone().add(r.magAt.clone().sub(r.fore));   // the same trip as before
    r.grip = right.position.clone(); r.fore = left.position.clone();
    r.right = right; r.left = left;
  }
  for (let i = GUN_N; i < weaponHolders.length; i++){
    const old = HOLD_ARMS[i]; if (!old || !old.parent) continue;
    const right = b.right.clone(); right.position.copy(old.position).add(rOff);
    old.parent.add(right); old.parent.remove(old); HOLD_ARMS[i] = right;
  }
  /* The sword and the grenade are held, not just near a hand (THE SWORD AND
     THE GRENADE, REDRAWN). Their grip point is where the old arm's palm was. */
  const at = new THREE.Vector3(0.03, -0.11, 0.14);
  if (typeof BLADE !== 'undefined' && BLADE >= 0) { holdInGlove(BLADE, b, rOff, at, buildSword(), true, [-0.15, 0, -0.4, 1.5]);
    /* held up in guard, the hand in the lower right, not off the bottom of the screen */
    /* Lower and leaning out to the right (Jack, 2026-11-22: "the sword is
       too up right ... a bit lower, as a whole and the angle too, its
       blocking the sight too much"): the hilt low at the right edge, the
       blade tilted toward the upper right, the middle of the view clear. */
    WEAPONS[BLADE].vm = { x: 0.3, y: -0.2, z: -0.5, adsZ: 0, rx: 0, ry: 0, rz: 0, viewFov: 0 }; }
  if (typeof GRENADE !== 'undefined' && GRENADE >= 0){
    const gr = buildFragGrenade();
    gr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), PAC9_GRIP_AXIS);   // fuze out of the top of the fist
    gr.position.copy(PAC9_GRIP_AXIS).multiplyScalar(0.012);
    holdInGlove(GRENADE, b, rOff, at, gr, false, [0, 0, 0]);
    WEAPONS[GRENADE].vm = { x: 0.13, y: 0.0, z: -0.32, adsZ: 0, rx: 0, ry: 0, rz: 0, viewFov: 0 };   // in the hand, in view
  }
  /* Silvars' sensor, held like the grenade: the puck in the fist, face out */
  if (typeof SENSOR !== 'undefined' && SENSOR >= 0){
    const sn = new THREE.Group();
    if (typeof makeSensorMesh === 'function'){
      /* the same sensor that goes on the wall (silvars.js), at 45% so it
         sits in the fist like the old puck did */
      const m = makeSensorMesh(); m.scale.setScalar(0.45); m.position.y = -0.012; m.traverse(o => { o.frustumCulled = false; }); sn.add(m);
    } else {
      const silver = opMat('rb_held_silver', 0x9aa1a9, 0.85, 0.32), crim = opMat('rb_held_crim', 0xc8102e, 0.3, 0.45);
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.025, 18), silver); sn.add(puck);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.004, 6, 20), crim); ring.rotation.x = Math.PI / 2; ring.position.y = 0.014; sn.add(ring);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3348 })); led.position.y = 0.016; sn.add(led);
    }
    sn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), PAC9_GRIP_AXIS);
    sn.position.copy(PAC9_GRIP_AXIS).multiplyScalar(0.01);
    holdInGlove(SENSOR, b, rOff, at, sn, false, [0, 0, 0]);
    WEAPONS[SENSOR].vm = { x: 0.13, y: 0.0, z: -0.32, adsZ: 0, rx: 0, ry: 0, rz: 0, viewFov: 0 };
  }
}
/* ---- THE SWORD AND THE GRENADE, REDRAWN (2026-11-22) ----
   Jack: "the sword is not held correctly, u need to go look up how a real
   sword is held" and "improve on the design of the grenade and the sword".

   HOW A SWORD IS HELD. The handshake grip: the handle runs diagonally
   across the palm and through the fist, the thumb and forefinger do the
   controlling, the other three fingers close round it, and the blade
   carries on in line with the forearm - raised a little in guard, never
   cocked at a right angle to the arm, the edge in line with the knuckles.
   The old blade lay flat along the view with the hand somewhere under its
   guard.

   So the sword is built in the HAND'S frame: the PAC-9 glove's fist is
   shaped round a pistol grip, whose line runs up and forward through it
   (PAC9_GRIP_AXIS). The sword's handle is put on exactly that line, so it
   passes through the closed fingers, guard at the top of the fist, pommel
   below the little finger. Then hand and sword are turned together about
   the grip, pitched forward until the blade stands about 30 degrees above
   the line of the forearm, which is a guard you can see past.

   The sword: a one-handed arming sword. A blade that tapers in width and
   thickness to its point, flattened-diamond in section with a fuller down
   each flat; a straight cross guard with turned finials; a leather grip
   with risers, steel ferrules at both ends; a wheel pommel.
   The grenade: a fragmentation grenade as soldiers carry them now - a
   smooth steel sphere, 64mm, in olive drab with its yellow band and
   stencil, the fuze on top, the spoon down the side under the fingers,
   the safety clip and the pull ring. The thrown one (effects.js) is the
   same model. */
const PAC9_GRIP_AXIS = new THREE.Vector3(0, 0.868, -0.496).normalize();
const M_BLADE  = () => dmatL('blade',  [0.55, 0.56, 0.58], 0.95, 0.16, 1, 1.2);   // polished steel
const M_GUARD  = () => dmatL('guard',  [0.05, 0.05, 0.055], 0.80, 0.38, 1);       // blackened steel
const M_LEATH  = () => dmatL('leath',  [0.045, 0.024, 0.012], 0.00, 0.72, 2, 0.5);
const M_OD     = () => dmatL('od',     [0.055, 0.065, 0.035], 0.20, 0.55, 2, 0.7); // olive drab paint
const M_YEL    = () => dmatL('yel',    [0.55, 0.42, 0.04], 0.10, 0.50, 2, 0.6);
/* The blade, along -Z from z0: width along Y (the edges), thickness along X
   (the flats). Flat-shaded, as a ground bevel is. */
function swordBladeGeo(len, w0, t0){
  const N = 14, ring = (s) => {
    const w = w0 * (s < 0.82 ? 1 - 0.22 * s : (1 - 0.22 * 0.82) * Math.sqrt(Math.max(0, (1 - s) / 0.18)));
    const t = t0 * (1 - 0.55 * s);
    return [[0, w], [t, w * 0.45], [t, -w * 0.45], [0, -w], [-t, -w * 0.45], [-t, w * 0.45]];
  };
  const pos = [];
  for (let i = 0; i < N; i++){
    const s0 = i / N, s1 = (i + 1) / N, A = ring(s0), B = ring(s1), z0 = -len * s0, z1 = -len * s1;
    for (let k = 0; k < 6; k++){ const k2 = (k + 1) % 6;
      const a = [A[k][0], A[k][1], z0], b = [A[k2][0], A[k2][1], z0], c = [B[k2][0], B[k2][1], z1], d = [B[k][0], B[k][1], z1];
      pos.push(...a, ...c, ...b, ...a, ...d, ...c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
/* THE LONGSWORD (2026-11-22, after the first-person longsword set Jack
   pointed at: "look at how they done the sword"). What that does, and the
   arming sword before it did not: a two-handed longsword - a long grip, a
   wide blade a metre long that runs off the top of the screen, a cross
   guard whose arms curve up toward the blade - held UPRIGHT at the right
   of the view, flat toward you, the hilt low with the hand just under the
   guard. Built along -Z with its origin where that upper hand grips:
   guard just above it, the grip running back past the second hand's place
   to the pommel. */
function buildSword(){
  const g = new THREE.Group(), bl = M_BLADE(), gd = M_GUARD(), lt = M_LEATH(), st = M_STEEL();
  /* the grip: 0.25m, a little waisted, leather over risers, ferrules */
  dTube(g, lt, 0.0158, 0.12, 0, 0, 0.025, 0.0148, 14);
  dTube(g, lt, 0.0148, 0.12, 0, 0, 0.145, 0.0162, 14);
  for (let i = 0; i < 7; i++) dTube(g, lt, 0.0168, 0.004, 0, 0, -0.025 + i * 0.033, 0.0168, 14);
  dTube(g, st, 0.0178, 0.014, 0, 0, -0.038, 0.0168, 14); dTube(g, st, 0.0168, 0.012, 0, 0, 0.212, 0.018, 14);
  /* the cross guard: a block over the blade's root, and two arms that
     sweep out and curve up toward the blade, flaring at their ends */
  dBox(g, gd, 0.028, 0.06, 0.022, 0, 0, -0.05);
  for (const sgn of [-1, 1]){
    const pts = [[0.028, -0.05], [0.065, -0.051], [0.098, -0.055], [0.124, -0.062], [0.14, -0.071]];   // [out along Y, along Z]: a gentle sweep
    for (let i = 0; i < pts.length - 1; i++){
      const a0 = new THREE.Vector3(0, sgn * pts[i][0], pts[i][1]), a1 = new THREE.Vector3(0, sgn * pts[i + 1][0], pts[i + 1][1]);
      const m = a0.clone().add(a1).multiplyScalar(0.5), len = a0.distanceTo(a1) + 0.004, th = 0.019 - i * 0.002;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(th, th, len), gd); seg.position.copy(m); seg.lookAt(a1); dAdd(g, seg);
    }
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.024), gd); tip.position.set(0, sgn * 0.143, -0.074); dAdd(g, tip);
  }
  /* the blade: a metre, wide at the guard, a long fuller each side */
  { const m = new THREE.Mesh(swordBladeGeo(0.98, 0.029, 0.0052), bl); m.position.z = -0.061; dAdd(g, m);
    for (const s of [-1, 1]){ const fl = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.011, 0.62), M_STEEL());
      fl.position.set(s * 0.0042, 0, -0.061 - 0.34); dAdd(g, fl); } }
  /* a scent-stopper pommel, and its peen */
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.026, 0.05, 16), gd); p.rotation.x = Math.PI / 2; p.position.set(0, 0, 0.244); dAdd(g, p);
    const q = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), gd); q.position.set(0, 0, 0.272); dAdd(g, q); }
  return g;
}
/* The frag grenade, fuze up (+Y), spoon on the +Z side, centred on its body. */
function buildFragGrenade(){
  const g = new THREE.Group(), od = M_OD(), st = M_STEEL();
  /* REDRAWN 2026-11-28 (Jack: "design ... the granade better"): the body
     now carries a pre-notched fragmentation sleeve, rows of raised squares
     over the whole shell (instanced, ~150 of them), which is what makes it
     read as a frag at any distance instead of a ball. Smooth where the
     yellow band, the seam and the base plug are. */
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.0295, 24, 18), od); core.scale.y = 1.04; dAdd(g, core);
  const BAND_Y = 0.0135, nubs = [];
  for (let lat = -64; lat <= 60; lat += 11) {
    const phi = lat * Math.PI / 180, y = Math.sin(phi) * 0.0305 * 1.04, rr = Math.cos(phi) * 0.0305;
    if (Math.abs(y - BAND_Y) < 0.0065 || Math.abs(y) < 0.002) continue;          // leave the band and the seam smooth
    const n = Math.max(6, Math.round(18 * Math.cos(phi))), off = (lat / 11) % 2 ? 0.5 : 0;
    for (let i = 0; i < n; i++) { const a = (i + off) / n * Math.PI * 2; nubs.push([Math.cos(a) * rr, y, Math.sin(a) * rr]); }
  }
  const nubGeo = new THREE.BoxGeometry(0.0072, 0.0072, 0.0032), inst = new THREE.InstancedMesh(nubGeo, od, nubs.length);
  const _o = new THREE.Object3D();
  nubs.forEach((p, i) => { _o.position.set(p[0], p[1], p[2]); _o.lookAt(p[0] * 2, p[1] * 2, p[2] * 2); _o.updateMatrix(); inst.setMatrixAt(i, _o.matrix); });
  dAdd(g, inst);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.0302, 0.0011, 6, 36), M_DARK()); seam.rotation.x = Math.PI / 2; dAdd(g, seam);   // where the two halves are joined
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0284, 0.0306, 0.009, 28, 1, true), M_YEL()); band.position.y = BAND_Y;   // the yellow band
  band.material.side = THREE.DoubleSide; dAdd(g, band);
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.0247, 0.0262, 0.0035, 28, 1, true), M_RED()); tag.position.y = BAND_Y + 0.0072;   // a crimson Elite Force tag above it
  tag.material.side = THREE.DoubleSide; dAdd(g, tag);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.004, 16), M_STEEL()); plug.position.y = -0.0305; dAdd(g, plug);   // the base plug
  /* the fuze: body, the striker housing, the spoon pivot */
  const fz = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.012, 0.022, 14), st); fz.position.y = 0.038; dAdd(g, fz);
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.0105, 0.008, 14), st); hd.position.y = 0.053; dAdd(g, hd);
  /* the spoon: from the fuze head over and down the +Z side, following the body */
  const sp = new THREE.Group(); dAdd(g, sp);
  const pts = [[0.0, 0.057, 0.004], [0.0, 0.058, 0.014], [0.0, 0.046, 0.026], [0.0, 0.03, 0.034], [0.0, 0.01, 0.0365], [0.0, -0.01, 0.0355], [0.0, -0.022, 0.031]];
  for (let i = 0; i < pts.length - 1; i++){
    const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), m = a.clone().add(b).multiplyScalar(0.5);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0022, a.distanceTo(b) + 0.002), st);
    seg.position.copy(m); seg.lookAt(b.clone().add(sp.position)); dAdd(sp, seg);
  }
  /* the pull ring through its pin, on the -X side of the fuze, and the clip */
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.03, 6), st); pin.rotation.z = Math.PI / 2; pin.position.set(-0.004, 0.044, 0.004); dAdd(g, pin);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0016, 6, 20), st); ring.position.set(-0.026, 0.044, 0.004); ring.rotation.y = Math.PI / 2; dAdd(g, ring);
  const clip = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0012, 5, 16, Math.PI), st); clip.position.set(0, 0.034, 0); clip.rotation.x = Math.PI / 2; dAdd(g, clip);
  /* stencilled */
  { const d = dDecal(g, 'GREN HAND FRAG', 0.0302, -0.004, 0, 0.034, 0.0055, 1); d.rotation.y = Math.PI / 2; }
  return g;
}
/* ASEED'S CROSSBOW (2026-11-28, Jack: "make the crossbow for aseed into a
   very good looking design like how the other gun was made"). It replaces
   the crossbow.fbx, and it is drawn the way the guns are: the PAC-9's
   finishes and detail shader, profiles given thickness, rails, screws,
   markings. A modern compound crossbow: polymer stock and pistol grip, an
   anodised receiver with a scope on its rail, a long flight deck with the
   bolt in its track, a riser carrying split limbs, cams at the tips, the
   string drawn back to the latch, a foot stirrup, a vertical foregrip, and
   crimson accents (cams, riser plates, nock and fletching). `kind` 'fire'
   loads a bolt with a glowing broadhead, 'smoke' one with a grey canister:
   the same bow throws both of Aseed's bolts. Gun space, -Z forward, built
   at full size and scaled where it is mounted. */
function drawCrossbow(kind){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), p2 = M_POLY2(), rd = M_RED();
  const cord = dmat('xbcord', 0x161613, 0.0, 0.8), carbon = dmatL('xbcarbon', [0.022, 0.022, 0.025], 0.25, 0.32, 2);
  // stock: butt, cheek riser and pad, the same shape language as the PAC-9's
  dProf(g, po, [[-0.16, 0.030], [-0.33, 0.034], [-0.362, 0.040], [-0.372, -0.074], [-0.336, -0.080], [-0.29, -0.032], [-0.20, -0.014], [-0.16, -0.012]], 0.040, 0.006);
  dProf(g, p2, [[-0.20, 0.032], [-0.31, 0.035], [-0.31, 0.056], [-0.215, 0.050]], 0.030, 0.004);
  dBox(g, p2, 0.044, 0.122, 0.016, 0, -0.020, 0.372);
  for (let i = 0; i < 4; i++) dBox(g, po, 0.046, 0.004, 0.017, 0, -0.065 + i * 0.03, 0.372);     // butt ribs
  dScrew(g, 0.0205, 0.0, 0.26); dScrew(g, -0.0205, 0.0, 0.26);
  // receiver, anodised, with the trigger box and a rail for the scope
  dProf(g, dk, [[-0.17, -0.014], [0.07, -0.014], [0.07, 0.034], [-0.02, 0.040], [-0.13, 0.040], [-0.17, 0.032]], 0.048, 0.005);
  dRail(g, dk, 0.040, -0.06, 0.13);
  for (const x of [0.0245, -0.0245]) { dScrew(g, x, 0.012, 0.11); dScrew(g, x, 0.012, -0.04); dScrew(g, x, -0.004, 0.03); }
  dBox(g, st, 0.050, 0.006, 0.030, 0, 0.030, -0.02);                                               // the latch over the trigger
  dBox(g, rd, 0.010, 0.010, 0.016, 0.026, 0.020, 0.03);                                             // safety, in red
  // pistol grip, trigger guard, trigger
  dProf(g, po, [[-0.060, -0.012], [-0.100, -0.016], [-0.128, -0.120], [-0.086, -0.126], [-0.070, -0.062]], 0.032, 0.006);
  dProf(g, dk, [[-0.018, -0.014], [-0.060, -0.018], [-0.058, -0.048], [-0.028, -0.052], [-0.010, -0.036]], 0.006, 0.001);
  dBox(g, st, 0.005, 0.022, 0.006, 0, -0.028, 0.040, 0.3);
  // the scope: tube, objective bell, eyepiece, turrets, two rings
  dTube(g, dk, 0.016, 0.17, 0, 0.080, 0.03);
  dTube(g, dk, 0.023, 0.045, 0, 0.080, -0.075, 0.017);
  dTube(g, dk, 0.020, 0.04, 0, 0.080, 0.135, 0.016);
  dTube(g, M_GLASS(), 0.020, 0.002, 0, 0.080, -0.098);
  dTube(g, rd, 0.0168, 0.004, 0, 0.080, 0.105);
  dKnurl(g, dk, 0.0205, 0.080, 0.118, 0.150);
  dKnob(g, dk, 0.010, 0.018, 0, 0.102, 0.03);
  dKnob(g, dk, 0.010, 0.018, 0.024, 0.080, 0.03, 'x');
  for (const z of [-0.02, 0.08]) { dBox(g, dk, 0.034, 0.028, 0.014, 0, 0.058, z); dScrew(g, 0.017, 0.066, z); dScrew(g, -0.017, 0.066, z); }
  // the flight deck out to the riser: polymer, lightened, with a steel track
  dProf(g, p2, [[0.07, -0.026], [0.50, -0.018], [0.50, 0.018], [0.07, 0.026]], 0.052, 0.005);
  for (let i = 0; i < 5; i++) dBox(g, po, 0.054, 0.012, 0.038, 0, -0.004, -(0.13 + i * 0.07));
  for (const x of [0.0065, -0.0065]) dBox(g, st, 0.004, 0.004, 0.46, x, 0.021, -0.28);
  dRail(g, dk, -0.022, -0.40, -0.30, 0.019);                                                        // an accessory rail under the deck
  // vertical foregrip
  dProf(g, po, [[0.205, -0.024], [0.245, -0.024], [0.240, -0.112], [0.210, -0.112]], 0.030, 0.006);
  dBox(g, dk, 0.032, 0.008, 0.034, 0, -0.114, -0.225);
  // riser, with crimson side plates, and the stirrup in front
  dBox(g, dk, 0.13, 0.072, 0.064, 0, 0.0, -0.492);
  for (const s of [1, -1]) { dBox(g, rd, 0.004, 0.050, 0.046, s * 0.066, 0, -0.492); dScrew(g, s * 0.068, 0.018, -0.492); }
  const stir = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.006, 8, 24, Math.PI), st);
  stir.rotation.x = -Math.PI / 2; stir.position.set(0, -0.004, -0.524); dAdd(g, stir);
  // split limbs swept back to the cams, the cams, the string to the latch
  /* Each limb is a real limb shape, not a plank: seen from above it tapers
     from 36mm at the pocket to 20mm at the tip and bends back toward the
     shooter along a curve, and there are two of them, split, above and
     below the string's plane. Built in the X/Z plane and given thickness
     in Y. */
  const camAt = [];
  const limbShape = s => {
    const P = [], n = 10, root = [s * 0.06, -0.495], tip = [s * 0.31, -0.405];
    const at = (t, side) => {                                    // a point along the curve, offset to one edge
      const x = root[0] + (tip[0] - root[0]) * t, z = root[1] + (tip[1] - root[1]) * t * t;
      const dx = tip[0] - root[0], dz = 2 * (tip[1] - root[1]) * t, l = Math.hypot(dx, dz) || 1;
      const w = (0.036 - 0.016 * t) / 2 * side;
      return [x - dz / l * w, z + dx / l * w];
    };
    for (let i = 0; i <= n; i++) P.push(at(i / n, 1));
    for (let i = n; i >= 0; i--) P.push(at(i / n, -1));
    const sh = new THREE.Shape(); P.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));   // turned +90 about X below: shape y becomes world Z
    return { sh, tip };
  };
  for (const s of [1, -1]) {
    const { sh, tip } = limbShape(s);
    for (const y of [0.0165, -0.0165]) {
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2, curveSegments: 4 });
      const limb = new THREE.Mesh(geo, po); limb.rotation.x = Math.PI / 2; limb.position.y = y + 0.004; dAdd(g, limb);   // depth runs down Y
    }
    dBox(g, dk, 0.055, 0.056, 0.052, s * 0.072, 0, -0.495);                                          // limb pocket
    dScrew(g, s * 0.072, 0.029, -0.495, 'y', 0.004);
    const tx = tip[0], tz = tip[1];
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.022, 24), st); cam.position.set(tx, 0, tz); dAdd(g, cam);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.003, 6, 24), dk); rim.rotation.x = Math.PI / 2; rim.position.set(tx, 0, tz); dAdd(g, rim);
    for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 10), dk);
      c.position.set(tx + Math.cos(k * 2.09) * 0.016, 0, tz + Math.sin(k * 2.09) * 0.016); dAdd(g, c); }       // lightening holes
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.046, 14), rd); hub.position.set(tx, 0, tz); dAdd(g, hub);
    camAt.push(new THREE.Vector3(tx - s * 0.024, 0.012, tz + 0.012));
  }
  const strand = (a, b, r) => { const m = a.clone().add(b).multiplyScalar(0.5), d = a.distanceTo(b);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 6), cord); o.position.copy(m);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return dAdd(g, o); };
  const latch = new THREE.Vector3(0, 0.024, -0.02);
  for (const c of camAt) strand(c, latch, 0.0018);
  strand(camAt[0].clone().setY(-0.012), camAt[1].clone().setY(-0.012), 0.0012);                    // the cables between the cams
  // the bolt in its track: carbon shaft, crimson nock and vanes, its head
  dTube(g, carbon, 0.0045, 0.45, 0, 0.026, -0.255);
  dTube(g, rd, 0.0058, 0.016, 0, 0.026, -0.03);
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3;
    const v = dBox(g, i ? rd : st, 0.0018, 0.013, 0.05, Math.sin(a) * 0.0095, 0.026 + Math.cos(a) * 0.0095, -0.075); v.rotation.z = -a; }
  if (kind === 'smoke'){
    dTube(g, dmat('xbcan', 0x8e959c, 0.2, 0.5), 0.011, 0.034, 0, 0.026, -0.497);
    dTube(g, rd, 0.0115, 0.006, 0, 0.026, -0.49);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), st); cap.rotation.x = -Math.PI / 2; cap.position.set(0, 0.026, -0.514); dAdd(g, cap);
  } else {
    const ember = new THREE.MeshStandardMaterial({ color: 0x2a0d04, emissive: 0xff5a14, emissiveIntensity: 1.7, roughness: 0.4 });
    lookTag(ember, { metalness: 0, roughness: 0.4 }, { metalness: 0, roughness: 0.4 });
    dTube(g, st, 0.0065, 0.016, 0, 0.026, -0.487);                                                  // ferrule
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.040, 3), ember);                      // a three-blade broadhead, glowing
    head.rotation.x = -Math.PI / 2; head.position.set(0, 0.026, -0.515); dAdd(g, head);
  }
  dDecal(g, 'XB-7  ELITE FORCE', -0.0255, 0.012, 0.02, 0.11, 0.011, -1);
  dDecal(g, 'XB-7  ELITE FORCE', 0.0255, 0.012, 0.02, 0.11, 0.011, 1);
  return { g, grip: [0, -0.078, 0.094], fore: [0, -0.06, -0.225] };
}
/* Aseed's two ability slots carry it in place of the old shapes (they were
   tagged `userData.drawn` for exactly this). Same place in the holder the
   crossbow.fbx sat, sized so it is about as long in the hand. */
(function mountCrossbow(){
  for (const [slot, kind] of [[XBOW, 'fire'], [SMOKE, 'smoke']]){
    const h = weaponHolders[slot];
    h.children.filter(c => c.userData.drawn).forEach(c => h.remove(c));
    const b = drawCrossbow(kind); b.g.scale.setScalar(0.74); b.g.position.set(0.02, -0.035, 0.01);
    b.g.userData.xbow = true; h.add(b.g);
  }
})();
/* Put a held thing in the PAC-9's right glove: the glove at its offset from
   the grip, the thing on the grip line (or at the grip, for a grenade), and
   the two turned together about the grip by `turn`. */
/* How far each hand on the sword is turned round the handle (right, left),
   radians: it sets where the forearm runs, and so where the elbow is. */
const BLADE_HAND_TURN = [0, -1.2];
function holdInGlove(slot, b, rOff, at, thing, alignAxis, turn){
  const holder = weaponHolders[slot];
  while (holder.children.length) holder.remove(holder.children[0]);
  const pivot = new THREE.Group(); pivot.position.copy(at); holder.add(pivot);
  /* For a blade the glove hangs from its own WRIST group at the same grip,
     so a cut can turn the blade further than the forearm (bladeSwingFrame). */
  const wrist = alignAxis ? new THREE.Group() : pivot;
  if (alignAxis){ wrist.position.copy(at); holder.add(wrist); }
  const glove = b.right.clone(); glove.position.copy(rOff);
  /* A blade's right glove sits in a group whose origin is the fist, so it
     can be turned round the handle it holds (BLADE_HAND_TURN) - which swings
     its forearm, and so its elbow, without letting go. */
  const rgrp = alignAxis ? new THREE.Group() : wrist;
  if (alignAxis){ wrist.add(rgrp); rgrp.quaternion.setFromAxisAngle(PAC9_GRIP_AXIS, BLADE_HAND_TURN[0]); }
  rgrp.add(glove);
  if (alignAxis) thing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), PAC9_GRIP_AXIS);
  /* turned on its own axis so the flat, not the edge, faces you: the camera
     looks at a held blade from above and to its left */
  if (alignAxis && turn[3]) thing.rotateOnAxis(new THREE.Vector3(0, 0, 1), turn[3]);
  pivot.add(thing);
  pivot.rotation.set(turn[0], turn[1], turn[2]);
  if (wrist !== pivot) wrist.rotation.set(turn[0], turn[1], turn[2]);
  HOLD_ARMS[slot] = glove;
  if (alignAxis){                          // a blade: remember how it rests, for the cuts (SWORD_CUTS)
    /* BOTH HANDS ON IT (Jack, 2026-11-22: "add in both hands for the
       swinging ... when using the sword"). A longsword is held in two: the
       left hand closes on the grip just below the right, toward the pommel.
       It is the right glove MIRRORED in x - the fist closes round the same
       grip line (PAC9_GRIP_AXIS has no x) - slid 0.115m down it. Like the right hand it hangs from the WRIST group, so its forearm
       follows only part of a cut (riding the pivot swung the sleeve up across
       the view); bladeSwingFrame puts its fist back on the grip every frame.
       (three.js flips the winding itself for a negative scale.) */
    /* Mirrored as a GROUP, not the glove on its own axis: the glove model
       carries its own rotation, so flipping its local x was no mirror image
       and the forearm pointed up out of the fist. The group reflects the
       whole right hand through the grip's plane; its origin is the fist. */
    const left = new THREE.Group(); left.scale.x = -1;
    const lg = b.right.clone(); lg.position.copy(rOff); left.add(lg);
    const leftFist = new THREE.Vector3();                                 // the group's origin IS the fist
    const leftGrip = PAC9_GRIP_AXIS.clone().multiplyScalar(-0.115);       // where it holds, in the pivot's frame
    left.position.copy(leftGrip);
    /* turned 70 degrees round the handle (the fist stays on it): its
       forearm then runs down and out to the left instead of up across the
       view (Jack: "the second hand should not be blocking the screen too
       much, it should be lower") */
    left.quaternion.setFromAxisAngle(PAC9_GRIP_AXIS, BLADE_HAND_TURN[1]);
    wrist.add(left);
    pivot.updateMatrix();
    const d0 = new THREE.Vector3(0, 0, -1).applyQuaternion(thing.quaternion).applyQuaternion(pivot.quaternion).normalize();
    const RIG = BLADE_RIGS[slot] = { pivot, wrist, base: pivot.quaternion.clone(), thingQ: thing.quaternion.clone(), d0, off: new THREE.Vector3(), q: pivot.quaternion.clone(), from: null, lastT: 0,
                  left, leftFist, leftGrip, at: at.clone(), rgrp };
    /* JOINTED ARMS (2026-11-22). Jack: "i want you to add elbow so it looks
       more logical, for example for the fifth hit ... a human would need to
       bend his elbow to swing like that". Before this: a wrist bend (taken
       out: "not the wrist"), then sleeves stretched off-screen (a cover, not
       an arm). Now each arm is hand - forearm - ELBOW - upper arm - shoulder,
       the elbow found every frame by two-bone IK (bladeArmsFrame).
       The research (longsword cutting mechanics): the wind-up is made with
       the elbows BENT and held out from the body, the sword by the shoulder
       or over the head; the cut EXTENDS both arms forward through the
       strike; the recovery bends them again. Two-bone IK gives exactly that
       from where the hands are: hands drawn in bend the elbows, hands driven
       out straighten them. The wrist does not bend: each hand is turned
       round the handle it holds so its own forearm points at its elbow. */
    RIG.arms = [jointedArm(holder, rgrp, glove, false, [0.21, -0.38, 0.14], [0.9, -0.8, 0.3]),
                      jointedArm(holder, left, lg, true, [-0.21, -0.38, 0.14], [-0.9, -0.8, 0.3])];
  }
}
/* The glove's long axis, measured on the model: from the fingertips at
   t -0.2 through the wrist (t 0.2, its narrowest) to the cuff at t 0.36. */
const GLOVE_C = new THREE.Vector3(0.036, 0.006, 0.002), GLOVE_V = new THREE.Vector3(0.452, 0.244, 0.858).normalize();
/* The PAC-9 glove is the hand AND the forearm (fist to cuff ~0.4m), so the
   forearm is the glove itself, rigid with the hand, and the ELBOW is at its
   cuff (t ARM.elbowT). */
const ARM = { elbowT: 0.40, upper: 0.33,                       // the elbow on the glove's axis; elbow to shoulder (m)
              tint: [5.0, 6.9, 9.0] };                        // the sleeve's own vertex tint, sampled off the glove
function jointedArm(holder, grp, glove, mirrored, shoulder, pole){
  const mat = glove.children[0].material;
  const tint = (geo) => { const n = geo.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(ARM.tint, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  const tube = (r0, r1) => tint(new THREE.CylinderGeometry(r1, r0, 1, 16, 1, true).translate(0, 0.5, 0));
  /* smaller than the cuff, so the joint reads as an elbow and not a ball
     (Jack: "the elbow should be a smaller") */
  const upper = new THREE.Mesh(tube(0.062, 0.072), mat);
  const elbow = new THREE.Mesh(tint(new THREE.SphereGeometry(0.064, 16, 12)), mat);
  for (const m of [upper, elbow]){ m.frustumCulled = false; holder.add(m); }
  /* fist to elbow: the fist is the hand group's origin; where is it on the glove's axis? */
  glove.updateMatrix();
  const fl = new THREE.Vector3().applyMatrix4(glove.matrix.clone().invert());
  const reach = ARM.elbowT - fl.sub(GLOVE_C).dot(GLOVE_V);
  /* the glove's long axis in the hand group's frame (before the turn round
     the handle): the group is mirrored for the left hand */
  const a = GLOVE_V.clone().applyQuaternion(glove.quaternion); if (mirrored) a.x = -a.x;
  return { grp, glove, a, upper, elbow, reach, th: null,
           shoulder: new THREE.Vector3().fromArray(shoulder), pole: new THREE.Vector3().fromArray(pole).normalize() };
}
const _aF = new THREE.Vector3(), _aS = new THREE.Vector3(), _aE = new THREE.Vector3(), _aW = new THREE.Vector3(), _aU = new THREE.Vector3(),
      _aP = new THREE.Vector3(), _aD = new THREE.Vector3(), _aQ = new THREE.Quaternion(), _aY = new THREE.Vector3(0, 1, 0), _aK = new THREE.Vector3();
/* Where a segment a->b (world) leaves the view, as a share of it: an arm
   tube is cut there (a little past the edge), so nothing runs right by the
   lens - an upper arm reaching the shoulder beside the camera filled the
   corner as a flat dark slab. */
const _cV = new THREE.Vector3(), _cInv = new THREE.Matrix4();     // the camera's inverse, refreshed each frame by bladeArmsFrame
function armInView(p){
  /* a tube's surface is ~0.09 off its centre line: stopping the centre
     0.22m out keeps the whole tube clear of the near plane (0.05), which
     otherwise slices it into a flat dark slab */
  _cV.copy(p).applyMatrix4(_cInv); if (_cV.z > -0.22) return false;
  const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect;
  return Math.abs(_cV.x / -_cV.z) < tx * 1.25 && Math.abs(_cV.y / -_cV.z) < ty * 1.25;
}
function armClip(a, b, out){
  if (!armInView(a)) return 0;
  let t = 1;
  for (let i = 1; i <= 24; i++){ out.copy(a).lerp(b, i / 24); if (!armInView(out)){ t = i / 24; break; } }
  out.copy(a).lerp(b, t); return t;
}
const _cB = new THREE.Vector3();
/* a tube mesh from a to b (holder-local) */
function armSpan(m, a, b){
  _aD.copy(b).sub(a); const L = _aD.length() || 1e-4;
  m.position.copy(a); m.quaternion.setFromUnitVectors(_aY, _aD.divideScalar(L)); m.scale.set(1, L, 1);
}
/* Every frame with the blade out, after the viewmodel is placed. */
function bladeArmsFrame(){
  const R = bladeRig(); if (!R || !R.arms) return;
  const k = PAC9_GRIP_AXIS;
  camera.updateWorldMatrix(true, false); _cInv.copy(camera.matrixWorld).invert();   // (matrixWorldInverse is only refreshed at render)
  /* THE ARMS ARE FOR THE CHARGED ATTACK ONLY. Jack, after the jointed
     arms: "be like the original swing before all this, dont show too much
     arm" - "only for the swing not for the charge". So for rest and the
     five cuts the sword is held by the plain right glove (no elbow, no
     upper arm, the hand not turned on the grip), and while a charge is held
     and through the stab both hands are on it with jointed arms. */
  const both = chargeFrom > 0 || (swingT > 0 && swingCut === HEAVY.cut);
  R.left.visible = both;
  if (!both){
    for (const u of R.arms){
      u.elbow.visible = u.upper.visible = false; u.th = null;
      u.grp.quaternion.setFromAxisAngle(PAC9_GRIP_AXIS, BLADE_HAND_TURN[u.grp === R.left ? 1 : 0]);
    }
    return;
  }
  for (const u of R.arms){
    u.grp.updateWorldMatrix(true, false);
    const h = u.upper.parent;
    u.grp.getWorldPosition(_aF);                                          // the fist, on the grip
    _aS.copy(u.shoulder); camera.localToWorld(_aS);
    _aP.copy(u.pole).applyQuaternion(camera.getWorldQuaternion(_aQ));
    /* two-bone IK: the elbow where the forearm (fist to elbow) and the upper
       arm meet, pushed out and down along the pole */
    _aU.copy(_aS).sub(_aF); const d = _aU.length(); _aU.divideScalar(d || 1);
    const L1 = u.reach, L2 = ARM.upper, dd = Math.min(d, L1 + L2 - 1e-4);
    const along = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd), up = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    _aP.addScaledVector(_aU, -_aP.dot(_aU)).normalize();
    _aE.copy(_aF).addScaledVector(_aU, along).addScaledVector(_aP, up);
    /* turn the hand round the handle so its forearm points at the elbow:
       the angle that best aligns the glove's axis, about the grip, with the
       fist-to-elbow line (both in the frame the hand group turns in) */
    _aD.copy(_aE).sub(_aF).normalize().applyQuaternion(u.grp.parent.getWorldQuaternion(_aQ).invert());
    const ka = k.dot(u.a);
    _aK.copy(u.a).addScaledVector(k, -ka);                                // a, across the grip
    _aW.crossVectors(k, u.a);
    const want = Math.atan2(_aW.dot(_aD), _aK.dot(_aD));
    if (u.th === null) u.th = want;
    else { let dth = want - u.th; dth -= Math.round(dth / (2 * Math.PI)) * 2 * Math.PI; u.th += dth * 0.5; }
    u.grp.quaternion.setFromAxisAngle(k, u.th);
    u.glove.updateWorldMatrix(true, false);
    /* the elbow is where the forearm - the glove - actually ends, now it
       points (as near as a turn round the handle can) at the IK elbow */
    _aE.copy(GLOVE_C).addScaledVector(GLOVE_V, ARM.elbowT); u.glove.localToWorld(_aE);
    const elbowSeen = armInView(_aE);
    u.elbow.visible = u.upper.visible = elbowSeen;
    if (elbowSeen){ armClip(_aE, _aS, _cB); h.worldToLocal(_aE); h.worldToLocal(_cB); armSpan(u.upper, _aE, _cB); u.elbow.position.copy(_aE); }
  }
}
/* THE FIVE CUTS (2026-11-22). Jack: "its the animation of the 5 swinging of
   the sword, i want you to make the swing like the video". The video's
   attacks, frame by frame: from the upright guard the sword is drawn back
   (over the right shoulder, or down to one side), then CUTS - a fast arc
   right through the view, both arms extending with it, the blade passing
   out of the frame in about a fifth of a second - holds a beat in the
   follow-through, and comes back up to the guard. Four different lines of
   cut, and here a fifth for the finisher:
     1  forehand diagonal: over the right shoulder, down to the lower left
     2  horizontal: from the left, flat across to the right
     3  rising: from low left up across to the upper right
     4  backhand diagonal: over the left shoulder, down to the lower right
     5  the finisher: raised high overhead, straight down the middle
   Each key is [time 0..1, hand offset (view space, metres), blade
   direction]. The hand moves the whole hold; the blade turns about the
   grip as a wrist does. A cut chained before the last one finished starts
   from wherever that one had got to. */
/* One rig per held blade, by weapon slot: the sword's, and TxF's ARC BLADES
   (2026-11-29, Jack: "just refer to how the other blade was made") - both
   held in the glove the same way and cut with the same keys. bladeRig() is
   the one in your hand. */
const BLADE_RIGS = {};
function bladeRig(){ return (typeof currentWeapon !== 'undefined' && BLADE_RIGS[currentWeapon]) || null; }
/* EDGE FIRST, IN FRONT (2026-11-22). Jack: "it should be sideways and not
   like ur wacking it using the body, i am slicing with the blade not the
   metal, and the swinging should be swinging infront not at the side".
   The keys used to give only where the point aimed, and the roll fell
   wherever the shortest turn left it - so most cuts led with the FLAT. Now
   every key is a whole orientation: the blade along its direction and the
   EDGE turned into the way the blade is travelling there (bladeKeyQuats),
   so the cut slices. And the strikes pass through the middle of the view,
   arms out in front, not out at the right where the sword rests. */
const SWORD_CUTS = [
  /* 1 forehand diagonal: up over the right shoulder, down across to the lower left */
  [[0.20, [-0.08, 0.32, 0.04], [0.40, 0.85, 0.35]], [0.32, [-0.20, 0.24, -0.10], [0.55, 0.70, -0.45]],
   [0.44, [-0.32, 0.10, -0.14], [-0.80, -0.30, -0.50]], [0.62, [-0.42, -0.02, -0.06], [-0.85, -0.50, -0.15]]],
  /* 2 horizontal: from the left, flat across to the right */
  [[0.20, [-0.46, 0.16, 0.02], [-0.90, 0.15, 0.40]], [0.32, [-0.36, 0.16, -0.12], [-0.80, 0.12, -0.58]],
   [0.44, [-0.16, 0.16, -0.14], [0.80, 0.10, -0.58]], [0.62, [-0.02, 0.12, -0.04], [0.92, 0.05, 0.30]]],
  /* 3 rising: from low left up across to the upper right. The hands finish
     LOW and to the right (Jack: "the 3 attack is still blocking the screen":
     they used to rise to the middle with the left arm lying across the
     view); the blade still sweeps up through it. */
  [[0.20, [-0.44, -0.04, 0.02], [-0.75, -0.55, 0.35]], [0.32, [-0.34, 0.02, -0.12], [-0.75, -0.35, -0.55]],
   [0.44, [-0.10, 0.06, -0.14], [0.70, 0.55, -0.45]], [0.62, [0.02, 0.08, -0.04], [0.50, 0.84, 0.20]]],
  /* 4 backhand diagonal: up over the left shoulder, down across to the lower right */
  [[0.20, [-0.44, 0.32, 0.04], [-0.50, 0.80, 0.33]], [0.32, [-0.36, 0.24, -0.10], [-0.55, 0.70, -0.45]],
   [0.44, [-0.22, 0.10, -0.14], [0.80, -0.30, -0.50]], [0.62, [-0.10, -0.02, -0.06], [0.85, -0.50, -0.15]]],
  /* 5 the finisher: raised high overhead, straight down the middle */
  [[0.24, [-0.30, 0.36, 0.06], [0.06, 0.55, 0.83]], [0.36, [-0.30, 0.30, -0.10], [0.06, 0.95, -0.30]],
   [0.48, [-0.30, 0.14, -0.18], [-0.08, -0.35, -0.93]], [0.68, [-0.32, 0.06, -0.10], [-0.30, -0.70, -0.65]]],
  /* 6 the CHARGED STAB (right-click, HEAVY in weapons.js; Jack: "the
     charge attack for the sword should be a stab", then "charge at the
     left side and stab"). Its first key is the pose the charge draws into:
     the hilt pulled back on the LEFT, the point ON the crosshair (every
     key here is 'aim': "when charging the sword should be pointing to the
     aim"). The release drives the hand forward and in
     along that line, arm out, holds at full extension, and recovers. The
     point is aimed a little across the view rather than dead down it, or
     the blade foreshortens to a stub; its line still runs into the dot. */
  [[0.04, [-0.40, 0.0, 0.02], 'aim'], [0.14, [-0.34, 0.08, -0.20], 'aim'],
   [0.24, [-0.30, 0.12, -0.38], 'aim'], [0.55, [-0.30, 0.10, -0.32], 'aim']],
];
const _cutI = new THREE.Quaternion(), _cutQ = new THREE.Quaternion(), _cutA = new THREE.Vector3(), _cutB = new THREE.Vector3();
const _kM = new THREE.Matrix4(), _kF = new THREE.Vector3(), _kZ = new THREE.Vector3();
/* Each key of a cut as a whole pivot orientation. The sword's own frame:
   blade along -Z, edges along Y, flats facing X. The edge is set to the way
   the blade is moving at that key (from the keys either side; the wind-up
   key already faces the way the cut will go). ALWAYS the same edge: picking
   whichever edge needed less roll put opposite edges on two keys of one
   strike, and the blade rolled flat-first through the middle of it. */
function bladeKeyQuats(R, K){
  if (!R.kq) R.kq = new Map();
  if (R.kq.has(K)) return R.kq.get(K);
  const inv = R.thingQ.clone().invert(), out = [];
  let prevE = new THREE.Vector3(0, 1, 0).applyQuaternion(R.thingQ).applyQuaternion(R.base);
  /* A key's direction may be 'aim': the blade laid along the line from
     where the hand is at that key to a point 8m down the crosshair (the
     charge and the stab, Jack: "when charging the sword should be pointing
     to the aim"). The hand's place in view space is the blade's resting
     pose plus its grip point plus the key's offset. */
  const vm = WEAPONS[currentWeapon].vm || WEAPONS[BLADE].vm || { x: 0, y: 0, z: 0 };
  const dirs = K.map(k => k[2] === 'aim'
    ? new THREE.Vector3(-(vm.x + R.at.x + k[1][0]), -(vm.y + R.at.y + k[1][1]), -8 - (vm.z + R.at.z + k[1][2])).normalize()
    : new THREE.Vector3(...k[2]).normalize());
  for (let i = 0; i < K.length; i++){
    const d = dirs[i].clone();
    const a = i === 0 ? d.clone() : dirs[i - 1].clone();
    const b = dirs[Math.min(K.length - 1, i + 1)].clone();
    if (i === K.length - 1) b.copy(d);
    const e = b.sub(a); e.addScaledVector(d, -e.dot(d));
    if (K[i][2] === 'aim' || e.lengthSq() < 1e-6) e.copy(prevE).addScaledVector(d, -prevE.dot(d));   // a thrust: keep the blade's roll
    e.normalize();
    prevE = e.clone();
    _kZ.copy(d).negate(); _kF.crossVectors(e, _kZ);
    _kM.makeBasis(_kF, e, _kZ);
    out.push(new THREE.Quaternion().setFromRotationMatrix(_kM).multiply(inv));
  }
  R.kq.set(K, out); return out;
}
/* Called every frame while the blade is out: returns the hand's offset to
   add to the gun's position, and turns the blade's pivot. */
function bladeSwingFrame(swingT, cut, charge){
  const R = bladeRig(); if (!R) return null;
  const p = 1 - swingT;
  if (swingT > R.lastT + 0.05) R.from = { off: R.off.clone(), q: R.q.clone() };   // a new cut began
  R.lastT = swingT;
  if (swingT <= 0 && charge > 0){
    /* charging: drawn back into the charged cut's first key, eased, with a
       tremble once it is full */
    const K = SWORD_CUTS[SWORD_CUTS.length - 1], q0 = bladeKeyQuats(R, K)[0];
    const e = 1 - Math.pow(1 - Math.min(1, charge * 1.6), 3);
    R.off.set(0, 0, 0).lerp(_cutA.fromArray(K[0][1]), e);
    if (charge >= 1){ const n = performance.now() * 0.05; R.off.x += Math.sin(n * 1.7) * 0.004; R.off.y += Math.sin(n * 2.3) * 0.004; }
    R.q.copy(R.base).slerp(q0, e); R.from = null;
  }
  else if (swingT <= 0){ R.off.set(0, 0, 0); R.q.copy(R.base); R.from = null; }
  else {
    const K = Array.isArray(cut) ? cut : SWORD_CUTS[Math.max(0, Math.min(SWORD_CUTS.length - 1, cut | 0))], KQ = bladeKeyQuats(R, K);
    const keys = [[0, R.from ? R.from.off.toArray() : [0, 0, 0], R.from ? R.from.q : R.base],
                  ...K.map((k, j) => [k[0], k[1], KQ[j]]), [1, [0, 0, 0], R.base]];
    let i = 0; while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], t0 = Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0])));
    const t = t0 * t0 * (3 - 2 * t0);
    R.off.fromArray(a[1]).lerp(_cutA.fromArray(b[1]), t);
    R.q.copy(a[2]).slerp(b[2], t);
  }
  R.pivot.quaternion.copy(R.q);
  /* the forearm follows a third of the turn; the wrist bends the rest, as
     a real one does, so a downward cut does not swing the sleeve up across
     the view */
  /* ...of the SWING only, not the edge's roll: a sleeve twisted round
     with the blade reads as a broken arm */
  _cutQ.setFromUnitVectors(R.d0, _cutA.set(0, 0, -1).applyQuaternion(R.thingQ).applyQuaternion(R.q).normalize());
  if (R.wrist !== R.pivot) R.wrist.quaternion.copy(_cutI.identity().slerp(_cutQ, 0.35)).multiply(R.wristBase || R.base);   // wristBase: a blade whose rest is rolled (ARC BLADES) keeps the hand unrolled
  /* the left hand's fist back on the grip: the grip point turned with the
     blade, taken into the wrist's frame (both groups share one origin) */
  if (R.left) R.left.position.copy(R.leftGrip).applyQuaternion(R.pivot.quaternion)
                .applyQuaternion(_cutI.copy(R.wrist.quaternion).invert()).sub(R.leftFist);
  return R.off;
}

const pac9Ready = fetch(PAC9.url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
  .then(buf => mountPac9(pac9Build(buf)))
  .catch(e => console.warn('[pac9] kept the drawn rifle: ' + e));   // the loading screen waits on it (session.js)

/* The abilities and the blade keep their own drawn shapes (weapons.js);
   they just get a hand to be held in. */
const HOLD_ARMS = [];
for (let i = GUN_N; i < weaponHolders.length; i++){
  const right = drawArm([0.30, -0.34, 0.89], 1, 1); right.position.set(0.03, -0.11, 0.14); weaponHolders[i].add(right);
  HOLD_ARMS[i] = right;
}

/* The reload, as the left hand sees it: off the fore-end, down to the
   magazine, out with it, back up with a fresh one, home. The timing is a
   share of whatever the reload actually takes, so a faster reload (Blast's
   zone) is the same motion done quicker. A pump gun feeds shells one at a
   time, so its hand makes the trip three times instead. The right hand
   lifts a hair with it, as a wrist does while the other hand is working.
   Called each frame. */
const _armA = new THREE.Vector3(), _armB = new THREE.Vector3();
function armsFrame(){
  const r = VM_RIGS[currentWeapon]; if (!r) return;
  let p = -1;
  if (reloading) p = Math.min(1, (performance.now() - reloadStart) / reloadMsNow(curW()));
  if (p < 0 || p >= 1){ r.left.position.copy(r.fore); r.right.position.copy(r.grip);
    if (r.mag){ r.mag.position.copy(r.magHome); r.mag.visible = !r.shell; } return; }
  const ease = (t) => t * t * (3 - 2 * t), seg = (a, b) => ease(Math.max(0, Math.min(1, (p - a) / (b - a))));
  const down = _armB.copy(r.magAt); down.y -= 0.16; down.z += 0.03;
  r.right.position.copy(r.grip); r.right.position.y += Math.sin(p * Math.PI) * 0.006;
  if (r.shell){                                           // three shells, each: reach down, come up, push in
    const q = (p * 3) % 1, k = q < 0.5 ? ease(q * 2) : ease(2 - q * 2);
    r.left.position.copy(r.fore).lerp(down, k);
    r.mag.visible = q < 0.5; r.mag.position.copy(r.left.position); r.mag.position.y += 0.03;
    return;
  }
  const a = seg(0.00, 0.18), b = seg(0.18, 0.38), c = seg(0.62, 0.82), d = seg(0.82, 1.00);
  _armA.copy(r.fore).lerp(r.magAt, a).lerp(down, b).lerp(r.magAt, c).lerp(r.fore, d);
  r.left.position.copy(_armA);
  /* The magazine goes where the hand takes it between gripping it and
     seating the new one, and is out of sight at the bottom of the trip. */
  if (r.mag){
    const held = p > 0.18 && p < 0.82;
    r.mag.position.copy(r.magHome); if (held) r.mag.position.y += (_armA.y - r.magAt.y);
    r.mag.visible = !(p > 0.40 && p < 0.60);
  }
}

/* ---- the operator ----
   The body everyone plays: plates over a dark suit, a helmet with a lit
   visor in the player's colour, a rifle held across the chest in both
   hands. Faces +Z.
   Limbs are CAPSULES (a cylinder with a ball at each end), so a joint is
   round from every side instead of a box corner. The helmet is turned on a
   lathe from a profile. Legs are groups pivoted at the hip, which is all
   the loop needs to make it walk. The ARMS are deliberately not handed to
   the loop: it swings whatever it is given, and arms holding a rifle do
   not swing. */
const OP_MATS = {};
function opMat(key, color, metalness, roughness, extra){
  if (OP_MATS[key]) return OP_MATS[key];
  const m = rimPatch(new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness }, extra || {})));
  m.userData.envK = 0.9;
  return (OP_MATS[key] = lookTag(m, { metalness, roughness }, { metalness: 0, roughness }));
}
const OP_GEO = {};
const opGeo = (key, make) => OP_GEO[key] || (OP_GEO[key] = make());
/* THE AGENTS' LOOKS (2026-11-27, from Jack's character sheets in
   `Crinsome x/Pictures/character design`). One body, three outfits:
   ASEED: a grey hood with a crimson mask, a plaid poncho over
     maroon sleeves, a tattered crimson-and-grey cape, a bandolier, crimson
     armour on the forearms (with spines) and the shins, olive camo trousers.
   BLAST: a black ballistic helmet with a four-lens night-vision unit
     (red lenses), olive ear cups, an olive scarf over the face, dark camo,
     a black plate carrier with two red grenades, a big black pack.
   SILVARS: no helmet - grey hair and a face - a charcoal hooded jacket
     with the hood down, a brown vest hung with radios and green screens,
     wrist screens, knee pads, a brown pack with antennas and cable.
   No `look` (the range's targets) keeps the original plated operator. */
const OP_LOOKS = {
  base:    { suit: 0x16181c, legs: 0x16181c, plate: 0x3d444d, dark: 0x22262b, arm: 0x3d444d },
  aseed:   { suit: 0x1c1d20, legs: 0x1a1f17, plate: 0x3a141a, dark: 0x121314, arm: 0x2a1014, sleeve: 0x2e0d12 },
  blast:   { suit: 0x191a15, legs: 0x181913, plate: 0x0d0e0f, dark: 0x0b0c0d, arm: 0x191a15 },
  silvars: { suit: 0x15161a, legs: 0x1c1a17, plate: 0x2a2119, dark: 0x111110, arm: 0x15161a },
  /* SALVO: placeholder colours (scorched brown, an ember-red plate) until
     Jack draws his sheet */
  salvo:   { suit: 0x1e1a16, legs: 0x221d17, plate: 0x5a1e0c, dark: 0x120f0d, arm: 0x3a1a0c },
  /* TxF, the hidden agent: the danger sign worn as a suit - black, with
     hazard-yellow plates, a closed helmet with an amber visor, a jet pack
     and a laser emitter on the right shoulder */
  txf:     { suit: 0x0f1012, legs: 0x121316, plate: 0xc78a00, dark: 0x0a0a0b, arm: 0x16171a },
  /* 德穆兰 (Jack's sheets 德穆兰.jpg / 德穆兰3D.jpg): a blue-grey collared field
     shirt, a dark grey plate carrier with a scuffed steel front plate and
     twin mag pouches, dark cargo trousers, knee pads, worn boots; a short
     silver-white bob with bangs, no helmet */
  /* HAAVK'S SOLDIERS (mission mode stage 5): corporate security, not an
     army - grey urban kit, blue-grey plates, a closed helmet with Haavk's
     blue visor band and a logo patch (fan wikis describe Haavk's gear as
     grey, partly blue, urban or honeycomb camo, often with the company
     logo; Jack has no sheet for them yet). Rifleman, gunner (heavier plate,
     a light machine gun), medic (white crosses, a medical pack). */
  haavk_r: { suit: 0x3b4046, legs: 0x33373c, plate: 0x2b394a, dark: 0x16191d, arm: 0x3b4046 },
  haavk_g: { suit: 0x3b4046, legs: 0x33373c, plate: 0x24303e, dark: 0x16191d, arm: 0x3b4046 },
  haavk_m: { suit: 0x3e4349, legs: 0x33373c, plate: 0x2b394a, dark: 0x16191d, arm: 0x3e4349 },
  /* 曼巴 MAMBA (Jack's picture mamba.webp, 2026-12-22): bare to the waist,
     lean and muscular, a black satin durag, a grey knit scarf over nose and
     mouth, layered steel chains with a carabiner, fingerless gloves, smoke
     canisters and a drop holster, worn grey cargos over high laced boots.
     The picture is black and white: the colours are chosen. suit and arm
     are his skin. */
  /* 深蓝 SINEVA (2026-12-25, from Jack's `shen lan` pictures): a huge man in a
     padded navy suit; an olive helmet with a jaw guard and a clear visor
     pushed up; a high collar; a carrier with the chest module he punches, a
     harmonica in its pocket, six pouches; two canisters on his back; steel
     thigh and shin plates, big knee pads. */
  sineva: { suit: 0x1a2233, legs: 0x171d2b, plate: 0x3b402b, dark: 0x14171b, arm: 0x1a2233 },
  mamba: { suit: 0x3a2318, legs: 0x35363a, plate: 0x1c1d20, dark: 0x101113, arm: 0x3a2318 },
  /* 典狱长 WARDEN (Jack's pictures warden.jpg / warden 3D.jpg, 2026-12-25): a
     lean older man, no helmet, dark greying hair slicked back off a side part,
     long sideburns; black uniform with a high collar, a black plate carrier
     with his G.T.I. patch, riveted steel shoulders, elbows and forearms, dark
     red leather gloves, a baton, a cuff ring, a drop holster. */
  warden: { suit: 0x141517, legs: 0x151617, plate: 0x141517, dark: 0x0e0f10, arm: 0x141517 },
  /* 加尼耶 GARNIER (Jack's pictures; garnierBody and its two beside it, above makeOperator) */
  garnier: { suit: 0x171b21, legs: 0x14161a, plate: 0x2b3036, dark: 0x0f1012, arm: 0x171b21 },
  /* 哈姆克 (Jack's sheets Hamuke.jpg / Hamuke3D.jpg; 绿洲镇 mission stage 2):
     a black leather hood, black goggles, a red mesh mask, a black poncho
     daubed with red paint and a white stripe across the chest, a red shirt
     with a torn hem, bare dark forearms, black gloves with red knuckles,
     a belt with a gold chain, worn dark cargo trousers and boots */
  hamke: { suit: 0x5e171c, legs: 0x1f2023, plate: 0x1c1d20, dark: 0x111214, arm: 0x3a2620 },
  desmoulins: { suit: 0x26303b, legs: 0x14171b, plate: 0x3a3e44, dark: 0x1a1c20, arm: 0x26303b },   // darker than the sheet's daylight: under the menu's spotlight the light greys washed to white
  /* CAMEHRA (2026-12-04, the second hidden agent; Jack: "just a person"):
     no armour at all - a navy bomber jacket open over a grey tee, jeans,
     trainers, a cap worn backwards, headphones round his neck, a camera on
     a strap and a camera bag with his camera bot clipped on top. No sheet
     from Jack yet; built from that brief. */
  camehra: { suit: 0x121826, legs: 0x18233a, plate: 0x3b3f45, dark: 0x111214, arm: 0x121826 },   // dark on purpose: the menu's spotlight lifts everything (see desmoulins)
  /* 信标 BEACON (Jack's sheets 信标.jpg / 信标 模型.jpg): a worn charcoal field
     jacket worn open over a grey-and-black panelled suit with silver
     chevrons and a black turtleneck; a black chest rig with three pouches,
     a Haavk ID badge on a lanyard, a radio pack on his back, fingerless
     gloves, an orange screen on his left wrist, his spike launcher on the
     right forearm, smoke canisters on the belt, a drop holster on the right
     thigh and a magazine panel on the left, navy trousers with grey panels
     and silver chevrons at the bottom of the thigh, black boots. Messy black hair, no helmet. */
  beacon:  { suit: 0x111214, legs: 0x10131b, plate: 0x272b31, dark: 0x0b0c0d, arm: 0x111214 },   // built 2026-12-25 with his own kit (ghost.js)
  /* 影 KAGE (Jack's sheets Kage.jpg / Kage tripo sheet.jpg; 2026-12-07 he
     took the hook kit): all black with red-pink glow. A faceted hood over a
     helmet, dark ear cups over the hood, glowing red goggles, a faceted black
     mask; a high collar lit red at the front; a black plate carrier with a
     red light bar, three mag pouches and a grenade; red marks on the
     shoulders; a black pack; elbow pads and forearm guards; a drop holster
     on the right thigh, a pocket on the left; knee pads, worn black boots. */
  kage:    { suit: 0x101013, legs: 0x121219, plate: 0x16171a, dark: 0x0c0c0e, arm: 0x101013 },   // dark on purpose: the menu's spotlight lifts everything   // dark on purpose: the menu's spotlight lifts everything (see desmoulins)
};
/* ---- THE SCULPTED BODY (Jack, 2026-12-05: "it looks like a childs work make
   it look more hard core more realistic and sharper"; he chose a body built in
   code over a downloaded model, so every agent's look stays).
   What made the old figure read as a toy: square boxes, limbs that were the
   same tube from end to end with a ball at each joint, a barrel for a chest,
   flat colour. Now:
   - opRBox: every box has ROUNDED edges, its normals taken from the rounding
     itself (exact, no seams), optionally bent round the body like a plate;
   - opLoft: a torso lofted through cross-sections - hips, waist, chest,
     shoulders, neck - a slightly squared ellipse, not a cylinder;
   - limbs lofted with a muscle swell and rounded ends (opLimb, used by cap);
   - fists in gloves, boots with a toe, a heel, a tread and laces;
   - a plate carrier with bent plates, edge binding, cummerbund, MOLLE rows,
     pouch flaps, a padded collar and shoulder pads;
   - cloth carries a woven normal map with creases, plates and kit a worn
     colour map (canvas, made once).
   - opMerge at the end: every piece that shares a material (and moves with
     the same part) becomes ONE mesh. The old figure was ~100 draw calls; this
     one is ~12-20, so five of them cost less than before, not more. */
function opRBoxGeo(w, h, d, r, bend, cuts){
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const sg = cuts || (Math.max(w, h, d) > 0.06 ? 4 : 2), g = new THREE.BoxGeometry(w, h, d, sg, sg, sg);
  const p = g.attributes.position, n = g.attributes.normal, ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++){
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-ix, Math.min(ix, v.x)), Math.max(-iy, Math.min(iy, v.y)), Math.max(-iz, Math.min(iz, v.z)));
    v.sub(c); if (v.lengthSq() < 1e-12) v.fromBufferAttribute(n, i); v.normalize();
    const px = c.x + v.x * r, py = c.y + v.y * r, pz = c.z + v.z * r;
    if (bend){ const k = bend * px * px; p.setXYZ(i, px, py, pz - k); const t = -2 * bend * px; v.x -= v.z * t; v.normalize(); }
    else p.setXYZ(i, px, py, pz);
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/* rings: [y, rx, rz, cz] from bottom to top; p > 2 squares the section off */
function opLoftGeo(rings, seg, p, vScale){
  seg = seg || 22; p = p || 2;
  const pos = [], uv = [], idx = [], e = 2 / p;
  rings.forEach(([y, rx, rz, cz]) => { for (let j = 0; j <= seg; j++){
    const t = -Math.PI / 2 + j / seg * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * rx, y, (cz || 0) + Math.sign(sn) * Math.pow(Math.abs(sn), e) * rz);
    uv.push(j / seg * 2, y * (vScale || 3)); } });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++){
    const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;                                  // weld the seam's normals
  for (let i = 0; i < rings.length; i++){ const a = i * (seg + 1), b = a + seg;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
/* a limb hanging from 0 down to -len: rounded ends, a swell of muscle peaking at 'at' */
function opLimbGeo(rt, rb, len, bulge, at, flat){
  const rings = [], f = flat || 0.9;
  for (const a of [1.45, 1.2, 0.85, 0.45]) rings.push([-len - Math.sin(a) * rb * 0.9, Math.cos(a) * rb, Math.cos(a) * rb * f]);
  for (let i = 10; i >= 0; i--){ const t = i / 10, sw = Math.exp(-Math.pow((t - at) / 0.28, 2));
    const r = (rt + (rb - rt) * t) * (1 + bulge * sw); rings.push([-t * len, r, r * f, bulge * sw * r * 0.25]); }
  for (const a of [0.45, 0.85, 1.2, 1.45]) rings.push([Math.sin(a) * rt * 0.9, Math.cos(a) * rt, Math.cos(a) * rt * f]);
  return opLoftGeo(rings, 16);
}
/* cloth: a twill weave with creases, as a normal map; kit: a worn colour map */
let OP_TEX = null;
function opTextures(){
  if (OP_TEX) return OP_TEX;
  const N = 256, H = new Float32Array(N * N), rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
    const tw = Math.sin((x + y) * 0.9) * 0.5 + 0.5, cr = Math.sin(y * 0.11 + Math.sin(x * 0.05) * 2.2) * 0.5 + Math.sin(x * 0.07 + y * 0.03) * 0.35;
    H[y * N + x] = tw * 0.35 + cr * 0.9 + rnd(x, y) * 0.15; }
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
    const h = (xx, yy) => H[((yy + N) % N) * N + ((xx + N) % N)], dx = (h(x + 1, y) - h(x - 1, y)) * 1.6, dy = (h(x, y + 1) - h(x, y - 1)) * 1.6, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 4;
    im.data[o] = (-dx / l * 0.5 + 0.5) * 255; im.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0);
  const cloth = new THREE.CanvasTexture(cv); cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.repeat.set(5, 5); cloth.anisotropy = 4;
  const wv = document.createElement('canvas'); wv.width = wv.height = 256; const w = wv.getContext('2d');
  w.fillStyle = '#e6e6e6'; w.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++){ const v = 170 + Math.random() * 85; w.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)'; w.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 5, 2 + Math.random() * 5); }
  w.strokeStyle = 'rgba(255,255,255,0.35)'; w.lineWidth = 1;
  for (let i = 0; i < 60; i++){ const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * 6.28, l = 6 + Math.random() * 26; w.beginPath(); w.moveTo(x, y); w.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); w.stroke(); }
  for (let i = 0; i < 40; i++){ const x = Math.random() * 256, y = Math.random() * 256, r = 8 + Math.random() * 30, s = w.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, 'rgba(90,85,78,0.28)'); s.addColorStop(1, 'rgba(90,85,78,0)'); w.fillStyle = s; w.fillRect(x - r, y - r, r * 2, r * 2); }
  const worn = new THREE.CanvasTexture(wv); worn.wrapS = worn.wrapT = THREE.RepeatWrapping; worn.repeat.set(2, 2); worn.encoding = THREE.sRGBEncoding;
  return (OP_TEX = { cloth, worn });
}
/* one mesh per material per moving part: 'parts' are the groups that move on
   their own (the legs, the rifle); anything under 'skip' is left alone */
function opMerge(root, parts, skip){
  root.updateMatrixWorld(true);
  const owner = o => { for (let q = o.parent; q; q = q.parent){ if (skip.includes(q)) return null; if (parts.includes(q) || q === root) return q; } return null; };
  const bins = new Map(), inv = new THREE.Matrix4(), m = new THREE.Matrix4();
  root.traverse(o => { if (!o.isMesh || skip.includes(o) || o.userData.keep) return; const c = owner(o); if (!c) return;
    const k = c.uuid + '|' + o.material.uuid; if (!bins.has(k)) bins.set(k, { c, mat: o.material, list: [] }); bins.get(k).list.push(o); });
  for (const { c, mat, list } of bins.values()){
    if (list.length < 2) continue;
    inv.copy(c.matrixWorld).invert();
    const pos = [], nor = [], uvs = [];
    for (const o of list){
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      m.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(m);
      const P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv;
      for (let i = 0; i < P.count; i++){ pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Nn ? Nn.getX(i) : 0, Nn ? Nn.getY(i) : 1, Nn ? Nn.getZ(i) : 0); uvs.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
      if (m.determinant() < 0){                                   // a mirrored part: turn each triangle back round
        const sw = (arr, n, from) => { for (let i = from; i < arr.length; i += 3 * n) for (let a = 0; a < n; a++){ const t = arr[i + n + a]; arr[i + n + a] = arr[i + 2 * n + a]; arr[i + 2 * n + a] = t; } };
        sw(pos, 3, pos.length - P.count * 3); sw(nor, 3, nor.length - P.count * 3); sw(uvs, 2, uvs.length - P.count * 2); }
      g.dispose(); o.parent.remove(o);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = pos.length / 9 > 60; c.add(mesh);
  }
}
/* 典狱长's patch: G.T.I. over WARDEN, stitched on black */
let WD_PATCH = null;
function wdPatchTex(){
  if (WD_PATCH) return WD_PATCH;
  const c = document.createElement('canvas'); c.width = 256; c.height = 132; const x = c.getContext('2d');
  x.fillStyle = '#17181a'; x.fillRect(0, 0, 256, 132); x.strokeStyle = '#6d6f70'; x.lineWidth = 5; x.strokeRect(6, 6, 244, 120);
  x.fillStyle = '#b4b5b2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 60px "IBM Plex Sans", Arial, sans-serif'; x.fillText('G.T.I.', 128, 48); x.font = '700 34px "IBM Plex Sans", Arial, sans-serif'; x.fillText('WARDEN', 128, 98);
  WD_PATCH = new THREE.CanvasTexture(c); WD_PATCH.encoding = THREE.sRGBEncoding; WD_PATCH.anisotropy = 4; return WD_PATCH;
}
/* ---- 埃米尔·加尼耶 GARNIER (Jack's pictures, engineer garnier/) ----
   A lean, hard-faced engineer: dark hair slicked back and greying at the
   temples, pale eyes, no helmet; a dark work coat to the knee, open over a
   black vest, split behind; a black harness with two glowing coil tubes on
   its shoulder straps, cabled to a gunmetal pack; jointed metal braces on
   his arms; strapped trousers and laced boots. k carries makeOperator's own
   part helpers. Functions, so they are here before setHeroLook runs. */
function garnMats(cloth, worn){
  return { skin: opMat('ga_skin', 0x8d6d5b, 0.0, 0.62), skinD: opMat('ga_skind', 0x5c4238, 0.0, 0.75), hair: opMat('ga_hair', 0x15120f, 0.1, 0.5), grey: opMat('ga_grey', 0x2a2826, 0.05, 0.6),
    white: opMat('ga_eye', 0xb9b6ae, 0.0, 0.4), iris: opMat('ga_iris', 0x6f8da3, 0.0, 0.25), pupil: opMat('ga_pupil', 0x050607, 0.0, 0.2), beard: opMat('ga_beard', 0x745a4c, 0.0, 0.85),
    coat: opMat('ga_coat', 0x171b21, 0.0, 0.88, Object.assign({ side: THREE.DoubleSide }, cloth)), coatD: opMat('ga_coatd', 0x101317, 0.0, 0.9, cloth), vest: opMat('ga_vest', 0x0b0c0e, 0.0, 0.85, cloth),
    strap: opMat('ga_strap', 0x090a0b, 0.0, 0.8, cloth), gun: opMat('ga_gun', 0x2b3036, 0.65, 0.42, worn), gunD: opMat('ga_gund', 0x15181b, 0.55, 0.5, worn), steel: opMat('ga_steel', 0x7b828a, 0.88, 0.3),
    hose: opMat('ga_hose', 0x0a0b0c, 0.1, 0.6), glass: opMat('ga_glass', 0x07131f, 0.6, 0.1, { transparent: true, opacity: 0.55 }), copper: opMat('ga_copper', 0x9a5a30, 0.9, 0.35),
    blue: opMat('ga_blue', 0x07243c, 0.2, 0.25, { emissive: new THREE.Color(0x35b4ff), emissiveIntensity: 1.7 }), glove: opMat('ga_glove', 0x1c1410, 0.0, 0.7) };
}
/* an open shell of cloth: rings [y, rx, rz, cz], from angle a0 to a1 (0 is his front, + toward his left) */
function garnWrap(rings, a0, a1, n){
  const pos = [], uv = [], idx = [], e = 2 / 2.35;
  for (const [y, rx, rz, cz] of rings) for (let j = 0; j <= n; j++){ const a = a0 + (a1 - a0) * j / n, s = Math.sin(a), c = Math.cos(a);
    pos.push(Math.sign(s) * Math.pow(Math.abs(s), e) * rx, y, (cz || 0) + Math.sign(c) * Math.pow(Math.abs(c), e) * rz); uv.push(j / n * 2, y * 3); }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++){ const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
/* a strap through points, its flat side facing away from the body's middle; a hose is a plain tube */
function garnStrap(p, m, pts, w, t){
  const V = pts.map(q => new THREE.Vector3(q[0], q[1], q[2])), M = new THREE.Matrix4();
  for (let i = 0; i < V.length - 1; i++){ const a = V[i], b = V[i + 1], y = b.clone().sub(a), len = y.length(); y.normalize(); const mid = a.clone().add(b).multiplyScalar(0.5);
    const z = pts[i][3] ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(mid.x * 0.6, 0, mid.z); z.addScaledVector(y, -z.dot(y)).normalize(); const x = y.clone().cross(z);
    const o = new THREE.Mesh(opRBoxGeo(w, len + t * 1.2, t, t * 0.35, 0), m); o.position.copy(mid); o.quaternion.setFromRotationMatrix(M.makeBasis(x, y, z)); p.add(o); }
}
function garnHose(p, m, pts, r){ const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], q[2]))), 22, r, 8), m); p.add(o); return o; }
/* where the front of the open coat is at (x, y): the trunk's rings, a coat's thickness out */
const GARN_COAT = [[0.955, 0.196, 0.146, -0.004], [1.04, 0.188, 0.138, 0], [1.12, 0.186, 0.135, 0.002], [1.20, 0.198, 0.142, 0.006], [1.30, 0.224, 0.153, 0.010], [1.40, 0.250, 0.166, 0.012], [1.48, 0.256, 0.164, 0.008], [1.53, 0.244, 0.153, 0], [1.568, 0.192, 0.130, -0.006], [1.592, 0.118, 0.100, -0.004]];
function garnFront(x, y, back){
  const R = GARN_COAT; let i = 0; while (i < R.length - 2 && y > R[i + 1][0]) i++;
  const a = R[i], b = R[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))), m = j => a[j] + (b[j] - a[j]) * k, d = m(2) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / m(1)), 2.35)), 1 / 2.35);
  return back ? m(3) - d : m(3) + d;
}
function garnierBody(g, k){
  const { P, B, RB, C, S, M, acc, rubber, metalB } = k, H = Math.PI / 2, F = garnFront;
  /* --- the head: long and lean, cheekbones, a hard jaw, deep-set pale eyes --- */
  P(g, M.skin, opGeo('gahead', () => opLoftGeo([[1.572, 0.018, 0.022, 0.066], [1.580, 0.036, 0.040, 0.056], [1.598, 0.051, 0.063, 0.040], [1.628, 0.064, 0.085, 0.022], [1.655, 0.074, 0.096, 0.012], [1.682, 0.083, 0.102, 0.007], [1.705, 0.084, 0.103, 0.005], [1.740, 0.085, 0.105, 0.002], [1.775, 0.081, 0.099, -0.002], [1.805, 0.064, 0.080, -0.006], [1.825, 0.030, 0.040, -0.008]], 26, 2.2)), 0, 0, 0);
  P(g, M.beard, opGeo('gabeard', () => garnWrap([[1.5735, 0.023, 0.027, 0.0655], [1.581, 0.0385, 0.0425, 0.0555], [1.598, 0.0522, 0.0642, 0.040], [1.615, 0.0602, 0.0772, 0.0300]], -1.45, 1.45, 22)), 0, 0, 0).material.side = THREE.DoubleSide;   // a day's stubble along the jaw
  P(g, M.skin, S(0.020), 0, 1.592, 0.0895).scale.set(1.05, 0.75, 0.75);                                          // the chin
  P(g, M.skin, RB(0.017, 0.050, 0.020, 0.007), 0, 1.700, 0.112, -0.22); P(g, M.skin, RB(0.026, 0.018, 0.024, 0.008), 0, 1.676, 0.116);      // the nose
  P(g, M.skinD, RB(0.044, 0.0045, 0.008, 0.002), 0, 1.6375, 0.1075); P(g, M.skin, RB(0.036, 0.009, 0.010, 0.004), 0, 1.6300, 0.1065);          // a thin mouth
  for (const s of [-1, 1]){
    P(g, M.skinD, RB(0.030, 0.015, 0.008, 0.004), s * 0.036, 1.7135, 0.0985).rotation.y = s * 0.28;          // the socket
    P(g, M.white, S(0.0105), s * 0.036, 1.7125, 0.0985).scale.set(1.25, 0.56, 0.6); P(g, M.iris, S(0.0052), s * 0.0355, 1.7125, 0.1036).scale.set(1, 1, 0.5); P(g, M.pupil, S(0.0024), s * 0.0355, 1.7125, 0.1062).scale.set(1, 1, 0.4);
    P(g, M.skin, RB(0.032, 0.0065, 0.012, 0.0025), s * 0.037, 1.7195, 0.0995, 0, s * -0.12).rotation.y = s * 0.28;   // the lid, narrowed
    P(g, M.hair, RB(0.040, 0.0080, 0.010, 0.003), s * 0.039, 1.7325, 0.1035, 0, s * 0.16).rotation.y = s * 0.30;     // the brow, low at the nose
    P(g, M.skin, S(0.022), s * 0.087, 1.695, -0.006).scale.set(0.38, 1.25, 0.75); P(g, M.skinD, S(0.011), s * 0.094, 1.695, -0.002).scale.set(0.35, 1.2, 0.8);
    P(g, M.grey, opGeo('gatemple' + s, () => garnWrap([[1.708, 0.0870, 0.106, 0.004], [1.725, 0.0890, 0.108, 0.002], [1.745, 0.0890, 0.109, 0.000], [1.775, 0.0860, 0.106, -0.003], [1.800, 0.0740, 0.093, -0.006]], s * 1.08, s * 2.05, 10)), 0, 0, 0).material.side = THREE.DoubleSide;   // grey at the temples
    P(g, M.grey, RB(0.006, 0.042, 0.020, 0.002), s * 0.0835, 1.694, 0.026);                                      // a sideburn
    P(g, M.skinD, RB(0.0022, 0.022, 0.004, 0.001), s * 0.0125, 1.7405, 0.1055, 0, s * 0.12);                       // the frown
  }
  /* the hair: slicked straight back in ridges, off a high hairline, close at the back */
  P(g, M.hair, opGeo('gahair', () => garnWrap([[1.650, 0.070, 0.090, -0.010], [1.685, 0.0850, 0.108, -0.004], [1.735, 0.0900, 0.112, -0.004], [1.775, 0.0870, 0.110, -0.006], [1.806, 0.0740, 0.094, -0.010], [1.830, 0.0400, 0.056, -0.012], [1.837, 0.001, 0.001, -0.012]], 1.95, Math.PI * 2 - 1.95, 24)), 0, 0, 0).material.side = THREE.DoubleSide;
  P(g, M.hair, opGeo('gacrown', () => { const o = new THREE.SphereGeometry(0.098, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42); o.scale(0.905, 0.98, 1.14); o.rotateX(-0.20); return o; }), 0, 1.7465, -0.004);
  for (let i = -5; i <= 5; i++){ const a = Math.abs(i) / 5, x = i * 0.0135, d = a * a;                                  // swept back in locks, higher in the middle
    garnHose(g, M.hair, [[x * 0.94, 1.778 - d * 0.004, 0.092 - d * 0.030], [x * 1.04, 1.826 - d * 0.034, 0.058 - d * 0.018], [x * 1.12, 1.841 - d * 0.048, -0.012], [x * 1.08, 1.808 - d * 0.036, -0.080], [x * 0.80, 1.735, -0.111 + d * 0.014]], 0.0098); }
  /* --- the vest: high collar, a zip, panels; under the open coat --- */
  P(g, M.vest, opGeo('gavest', () => garnWrap(GARN_COAT.slice(1, 9).map(r => [r[0], r[1] - 0.013, r[2] - 0.010, r[3]]), -0.75, 0.75, 14)), 0, 0, 0).material.side = THREE.DoubleSide;
  P(g, M.vest, opGeo('gacollar', () => opLoftGeo([[1.545, 0.092, 0.086, 0.004], [1.575, 0.078, 0.078, 0.006], [1.610, 0.072, 0.074, 0.010], [1.614, 0.066, 0.068, 0.010]], 20)), 0, 0, 0);
  P(g, M.steel, RB(0.006, 0.40, 0.005, 0.002), 0, 1.30, F(0, 1.3) - 0.008, -0.03); P(g, M.steel, RB(0.010, 0.022, 0.006, 0.002), 0, 1.505, F(0, 1.505) - 0.007);
  for (const y of [1.15, 1.225]) P(g, M.coatD, RB(0.15, 0.006, 0.006, 0.002), 0, y, F(0, y) - 0.009);
  /* --- the coat: shoulders to hips, open at the front, lapels, a turned collar; its skirts hang from the legs (garnierLeg) --- */
  P(g, M.coat, opGeo('gacoat', () => garnWrap(GARN_COAT, 0.46, Math.PI * 2 - 0.46, 34)), 0, 0, 0);
  for (const s of [-1, 1]){
    const at = (x, y, d) => [s * x, y, F(s * x, y) + (d || 0.006)];
    garnStrap(g, M.coatD, [at(0.104, 0.97), at(0.100, 1.10), at(0.106, 1.22)], 0.020, 0.010);                 // the bound front edge
    const lap = P(g, M.coat, RB(0.066, 0.215, 0.012, 0.005), s * 0.112, 1.355, F(s * 0.112, 1.355) + 0.010, -0.07, s * -0.17); lap.rotation.y = s * 0.42;     // the lapel, folded back
    const lp2 = P(g, M.coat, RB(0.074, 0.070, 0.012, 0.005), s * 0.112, 1.482, F(s * 0.112, 1.482) + 0.010, -0.25, s * 0.35); lp2.rotation.y = s * 0.40;       // its notch
    P(g, M.coat, RB(0.062, 0.050, 0.018, 0.007), s * 0.078, 1.578, 0.066, -0.35, s * 0.55).rotation.y = s * 0.75;                                              // the collar's points
    for (let i = 0; i < 3; i++) P(g, metalB, C(0.0085, 0.0085, 0.006), s * 0.128, 1.205 - i * 0.075, F(s * 0.128, 1.205 - i * 0.075) + 0.006, H);                // buttons
    P(g, M.coatD, RB(0.060, 0.010, 0.17, 0.004), s * 0.190, 1.572, -0.004, 0, s * -0.42);                      // a seam over the shoulder
  }
  P(g, M.coat, opGeo('gacolb', () => garnWrap([[1.560, 0.112, 0.100, -0.006], [1.605, 0.100, 0.094, -0.010], [1.612, 0.108, 0.102, -0.012], [1.575, 0.126, 0.114, -0.010]], 0.85, Math.PI * 2 - 0.85, 22)), 0, 0, 0);   // the collar round the back
  /* the chest pocket on his left, two pens and a screwdriver in it */
  { const x = 0.158, y = 1.375, z = F(x, y), q = new THREE.Group(); q.position.set(x, y, z + 0.006); q.rotation.set(-0.05, 0.62, 0); g.add(q);
    P(q, M.coat, RB(0.070, 0.080, 0.012, 0.004), 0, 0, 0); P(q, M.coatD, RB(0.074, 0.014, 0.014, 0.004), 0, 0.036, 0.001);
    for (const [dx, m] of [[-0.018, M.steel], [-0.004, M.blue], [0.014, M.gun]]) { P(q, m, C(0.0036, 0.0036, 0.040), dx, 0.052, 0.002); P(q, M.steel, RB(0.0022, 0.022, 0.003, 0.0008), dx, 0.042, 0.0095); } }
  P(g, acc, RB(0.046, 0.016, 0.006, 0.002), -0.160, 1.405, F(-0.160, 1.405) + 0.005).rotation.y = -0.62;           // the player's colour, a tab on the other side
  /* --- the harness: an X across the chest to a buckle, a wide belt with pouches, a second belt lower --- */
  for (const s of [-1, 1]){
    const at = (x, y, d) => [s * x, y, F(s * x, y) + (d || 0.016)];
    garnStrap(g, M.strap, [[s * 0.128, 1.556, -0.085], [s * 0.130, 1.594, -0.030], [s * 0.128, 1.592, 0.035], [s * 0.122, 1.556, 0.108], at(0.106, 1.50), at(0.092, 1.42, 0.018), at(0.066, 1.352, 0.020)], 0.040, 0.011);
    P(g, M.steel, opGeo('garing', () => new THREE.TorusGeometry(0.017, 0.004, 6, 16)), s * 0.066, 1.342, F(0.066, 1.342) + 0.020); garnStrap(g, M.strap, [at(0, 1.342, 0.018), at(0.055, 1.342, 0.018)], 0.034, 0.010);   // the ring and the strap across
    garnStrap(g, M.strap, [at(0.072, 1.330, 0.018), at(0.105, 1.265, 0.014), at(0.140, 1.185), at(0.186, 1.130, 0.020)], 0.032, 0.010);
    garnStrap(g, M.strap, [[s * 0.110, 1.55, F(s * 0.110, 1.55, 1) - 0.012], [s * 0.060, 1.42, F(s * 0.06, 1.42, 1) - 0.012], [s * 0.110, 1.24, F(s * 0.11, 1.24, 1) - 0.012]], 0.036, 0.010);
    P(g, M.steel, RB(0.046, 0.022, 0.010, 0.003), s * 0.096, 1.445, F(s * 0.096, 1.445) + 0.024, 0, s * -0.25);   // the slide buckles
    /* the coil tube on each strap: a glass cell lit blue, capped, copper turns round it, its cable over the shoulder */
    const t = new THREE.Group(); t.position.set(s * 0.136, 1.594, 0.098); t.rotation.set(-0.80, 0, s * -0.10); t.scale.setScalar(1.35); g.add(t);
    P(t, M.blue, C(0.0110, 0.0110, 0.088), 0, 0, 0); for (const y of [-0.050, 0.050]){ P(t, M.gun, C(0.0205, 0.0205, 0.020), 0, y, 0); P(t, M.steel, C(0.0215, 0.0215, 0.004), 0, y * 0.82, 0); }
    for (let i = 0; i < 7; i++) P(t, M.copper, opGeo('gacoil', () => { const o = new THREE.TorusGeometry(0.0150, 0.0022, 5, 16); o.rotateX(Math.PI / 2); return o; }), 0, -0.033 + i * 0.011, 0);
    P(t, M.gunD, RB(0.012, 0.112, 0.008, 0.003), 0, 0, -0.018);
    garnHose(g, M.hose, [[s * 0.139, 1.640, 0.050], [s * 0.150, 1.652, 0.010], [s * 0.156, 1.634, -0.070], [s * 0.128, 1.575, -0.175], [s * 0.105, 1.500, -0.225]], 0.0075);
  }
  P(g, M.gun, RB(0.062, 0.050, 0.016, 0.006), 0, 1.342, F(0, 1.335) + 0.026); P(g, M.steel, RB(0.040, 0.026, 0.008, 0.004), 0, 1.342, F(0, 1.335) + 0.035); P(g, M.blue, RB(0.022, 0.004, 0.004, 0.001), 0, 1.342, F(0, 1.335) + 0.0400);
  P(g, M.strap, opGeo('gabelt', () => opLoftGeo([[1.088, 0.196, 0.146, 0.002], [1.092, 0.202, 0.152, 0.002], [1.138, 0.202, 0.152, 0.002], [1.142, 0.196, 0.146, 0.002]], 30, 2.35)), 0, 0, 0);
  P(g, M.gunD, opGeo('gabelt2', () => opLoftGeo([[1.004, 0.198, 0.148, 0], [1.007, 0.203, 0.153, 0], [1.035, 0.202, 0.152, 0], [1.038, 0.197, 0.147, 0]], 30, 2.35)), 0, 0, 0);
  P(g, M.gun, RB(0.070, 0.052, 0.014, 0.006), 0, 1.115, 0.160); P(g, M.strap, RB(0.044, 0.026, 0.010, 0.004), 0, 1.115, 0.166);
  P(g, M.steel, RB(0.052, 0.036, 0.010, 0.005), 0, 1.021, 0.157); P(g, M.gunD, RB(0.034, 0.019, 0.008, 0.003), 0, 1.021, 0.161); P(g, M.steel, RB(0.028, 0.004, 0.006, 0.0015), 0.004, 1.021, 0.166);
  for (const s of [-1, 1]){
    const q = new THREE.Group(); q.position.set(s * 0.122, 1.098, F(s * 0.122, 1.098) + 0.034); q.rotation.y = s * 0.46; g.add(q);                              // the pouches
    P(q, M.strap, RB(0.078, 0.098, 0.044, 0.010), 0, 0, 0); P(q, M.coatD, RB(0.082, 0.038, 0.048, 0.008), 0, 0.034, 0.001); P(q, M.steel, RB(0.018, 0.012, 0.006, 0.003), 0, 0.018, 0.026); P(q, M.strap, RB(0.014, 0.10, 0.004, 0.0015), 0, 0, 0.0235);
    const w = P(g, M.gun, RB(0.026, 0.120, 0.012, 0.004), s * 0.212, 0.985, 0.020, 0.1); w.rotation.y = H;                                                      // a tool hung at each hip
    P(g, s > 0 ? M.steel : M.copper, C(0.007, 0.005, 0.085), s * 0.214, 0.905, 0.016, 0.1);
  }
  /* --- the pack: a gunmetal frame, a coil cell upright on his left, electronics boxes, a canister across the bottom --- */
  { const b = new THREE.Group(); b.position.set(0, 1.335, F(0, 1.36, 1) - 0.030); g.add(b);
    P(b, M.gunD, RB(0.270, 0.400, 0.034, 0.012), 0, 0, 0); for (const s of [-1, 1]) P(b, M.gun, RB(0.022, 0.430, 0.048, 0.008), s * 0.138, 0, -0.012);
    for (const y of [-0.195, 0.05, 0.195]) P(b, M.gun, RB(0.290, 0.020, 0.044, 0.006), 0, y, -0.014);
    P(b, M.glass, C(0.043, 0.043, 0.190), 0.070, 0.090, -0.070).userData.keep = true; P(b, M.blue, C(0.024, 0.024, 0.180), 0.070, 0.090, -0.070);                  // +x: his left
    for (const y of [-0.014, 0.194]) { P(b, M.gun, C(0.050, 0.050, 0.030), 0.070, y, -0.070); P(b, M.steel, C(0.052, 0.052, 0.006), 0.070, y, -0.070); }
    for (let i = 0; i < 9; i++) P(b, M.copper, opGeo('gapcoil', () => { const o = new THREE.TorusGeometry(0.0335, 0.0035, 6, 22); o.rotateX(Math.PI / 2); return o; }), 0.070, 0.014 + i * 0.019, -0.070);
    P(b, M.steel, C(0.012, 0.012, 0.030), 0.070, 0.222, -0.070); P(b, M.gun, RB(0.020, 0.21, 0.020, 0.005), 0.070, 0.090, -0.122);
    P(b, M.gun, RB(0.108, 0.120, 0.074, 0.010), -0.066, 0.122, -0.052); P(b, M.gunD, RB(0.088, 0.070, 0.008, 0.003), -0.066, 0.132, -0.090);                      // the boxes
    for (let i = 0; i < 4; i++) P(b, M.gun, RB(0.074, 0.005, 0.006, 0.0015), -0.066, 0.110 + i * 0.014, -0.0945);
    P(b, M.blue, RB(0.040, 0.005, 0.004, 0.001), -0.080, 0.078, -0.0900); P(b, M.copper, C(0.004, 0.004, 0.004), -0.030, 0.078, -0.0900, H);
    P(b, M.gun, RB(0.096, 0.092, 0.060, 0.010), -0.070, -0.004, -0.046); for (let i = 0; i < 3; i++) P(b, M.steel, C(0.0075, 0.0075, 0.010), -0.100 + i * 0.030, 0.012, -0.080, H);
    P(b, M.gunD, RB(0.074, 0.030, 0.006, 0.002), -0.070, -0.026, -0.0780);
    P(b, M.gun, C(0.050, 0.050, 0.230), 0, -0.125, -0.066, 0, H);                                                                                               // the canister
    for (const x of [-0.118, 0.118]) { P(b, M.gunD, C(0.053, 0.053, 0.018), x, -0.125, -0.066, 0, H); P(b, M.steel, C(0.016, 0.016, 0.016), x * 1.10, -0.125, -0.066, 0, H); }
    for (const x of [-0.055, 0.055]) P(b, M.strap, C(0.0520, 0.0520, 0.020), x, -0.125, -0.066, 0, H); P(b, M.blue, RB(0.060, 0.006, 0.004, 0.001), 0, -0.118, -0.1165);
    garnHose(b, M.hose, [[0.134, -0.125, -0.070], [0.172, -0.090, -0.074], [0.165, 0.000, -0.064], [0.112, 0.000, -0.070]], 0.0085);
    garnHose(b, M.hose, [[-0.134, -0.125, -0.070], [-0.176, -0.080, -0.070], [-0.172, 0.060, -0.060], [-0.118, 0.105, -0.056]], 0.0085);
    garnHose(b, M.hose, [[-0.040, 0.180, -0.056], [-0.030, 0.232, -0.066], [0.040, 0.244, -0.074], [0.070, 0.232, -0.070]], 0.0060);
    P(b, M.gunD, C(0.0035, 0.0045, 0.230), -0.122, 0.290, -0.030); P(b, M.gun, C(0.008, 0.008, 0.020), -0.122, 0.190, -0.030); }
}
/* a leg: straps round the thigh, a knee plate, a high laced boot, and his half of the coat's skirt */
function garnierLeg(p, sx, k){
  const { P, B, RB, C, S, cap, M, legs, dark, rubber, webbing } = k, H = Math.PI / 2;
  cap(p, legs, 0.088, 0.066, 0.40, 0, 0, 0, 0, 0, 0.11, 0.28); P(p, legs, S(0.067), 0, -0.415, 0.004).scale.set(1, 1.1, 0.96);
  P(p, legs, opGeo('gashin', () => opLoftGeo([[-0.640, 0.060, 0.064, -0.004], [-0.625, 0.074, 0.077, -0.006], [-0.590, 0.071, 0.075, -0.008], [-0.52, 0.068, 0.073, -0.008], [-0.42, 0.066, 0.066, 0]], 20)), 0, 0, 0);
  const fold = opGeo('mmcrease', () => { const o = new THREE.TorusGeometry(0.86, 0.20, 6, 16); o.rotateX(Math.PI / 2); o.scale(1, 0.62, 1); return o; });
  for (const [y, r, tx, tz] of [[-0.350, 0.071, -0.2, 0.18], [-0.465, 0.069, -0.18, -0.2], [-0.575, 0.073, 0.2, 0.18], [-0.612, 0.075, -0.2, 0.1]]) P(p, legs, fold, 0, y, -0.002, tx, tz * sx).scale.setScalar(r);
  for (const [y, r] of [[-0.215, 0.0850], [-0.290, 0.0775]]){                                          // two straps round the thigh, buckled in front
    P(p, M.strap, opGeo('gats' + y, () => opLoftGeo([[y - 0.013, r - 0.003, (r - 0.003) * 0.94, 0.002], [y - 0.010, r + 0.002, (r + 0.002) * 0.94, 0.002], [y + 0.010, r + 0.003, (r + 0.003) * 0.94, 0.002], [y + 0.013, r - 0.002, (r - 0.002) * 0.94, 0.002]], 20)), 0, 0, 0);
    P(p, M.steel, RB(0.026, 0.024, 0.008, 0.003), sx * 0.020, y, r * 0.94 + 0.004); P(p, M.strap, RB(0.010, 0.030, 0.010, 0.002), sx * 0.020, y, r * 0.94 + 0.005); }
  P(p, M.strap, RB(0.018, 0.12, 0.007, 0.002), sx * 0.075, -0.250, 0.030).rotation.y = sx * 0.9;
  { const q = new THREE.Group(); q.position.set(sx * 0.020, -0.405, 0.062); q.rotation.y = sx * 0.12; p.add(q);  // the knee: a shaped pad, ribs, its straps
    P(q, M.gunD, RB(0.092, 0.120, 0.026, 0.012, 3), 0, 0, 0); P(q, rubber, RB(0.070, 0.056, 0.020, 0.009, 3), 0, 0.004, 0.012); for (let i = 0; i < 2; i++) P(q, rubber, RB(0.064, 0.010, 0.014, 0.004), 0, -0.042 + i * 0.090, 0.008); }
  for (const y of [-0.370, -0.445]) P(p, rubber, opGeo('gakn' + y, () => opLoftGeo([[y - 0.007, 0.0715, 0.0700, 0], [y + 0.007, 0.0715, 0.0700, 0]], 18)), 0, 0, 0);
  /* the boot */
  P(p, dark, opGeo('gashaft', () => opLoftGeo([[-0.845, 0.058, 0.068, 0.004], [-0.79, 0.055, 0.062, 0], [-0.73, 0.056, 0.061, -0.002], [-0.66, 0.062, 0.066, -0.005], [-0.628, 0.066, 0.070, -0.006], [-0.622, 0.060, 0.064, -0.006]], 20)), 0, 0, 0);
  P(p, webbing, opGeo('gacuff', () => opLoftGeo([[-0.640, 0.0665, 0.0705, -0.006], [-0.620, 0.0675, 0.0715, -0.006]], 20)), 0, 0, 0);
  P(p, dark, RB(0.100, 0.076, 0.250, 0.034), 0, -0.835, 0.045); P(p, dark, RB(0.090, 0.050, 0.100, 0.022), 0, -0.797, 0.080).rotation.x = 0.42; P(p, M.gunD, S(0.050), 0, -0.836, 0.122).scale.set(1.0, 0.80, 1.0);
  P(p, rubber, RB(0.110, 0.034, 0.274, 0.012), 0, -0.868, 0.045); P(p, rubber, RB(0.104, 0.026, 0.080, 0.008), 0, -0.862, -0.050); for (let i = 0; i < 7; i++) P(p, rubber, RB(0.112, 0.010, 0.014, 0.003), 0, -0.884, -0.075 + i * 0.041);
  P(p, M.vest, RB(0.034, 0.165, 0.012, 0.005), 0, -0.725, 0.058);
  for (let i = 0; i < 8; i++){ const y = -0.655 - i * 0.0195, z = 0.0640 - (i < 5 ? i * 0.0010 : 0) + (i > 5 ? (i - 5) * 0.012 : 0); for (const s of [-1, 1]){ P(p, M.strap, RB(0.046, 0.0050, 0.0050, 0.0018), 0, y, z, 0, s * 0.36); P(p, M.steel, C(0.0030, 0.0030, 0.003), s * 0.023, y, z - 0.001, H); } }
  P(p, M.strap, opGeo('gabs', () => opLoftGeo([[-0.780, 0.0590, 0.0665, 0.001], [-0.762, 0.0590, 0.0655, 0.001]], 18)), 0, 0, 0); P(p, M.steel, RB(0.008, 0.022, 0.020, 0.003), sx * 0.0600, -0.771, 0.012);
  /* the skirt: from the open front round his side to the split behind, down to the knee, moving with the leg. Ring middles are the body's, not the leg's. */
  { const q = new THREE.Group(); q.position.x = -sx * 0.098; p.add(q);
    const R = [[0.105, 0.190, 0.140, -0.004], [0.06, 0.200, 0.150, -0.005], [-0.06, 0.212, 0.160, -0.008], [-0.20, 0.222, 0.170, -0.010], [-0.34, 0.234, 0.182, -0.012], [-0.425, 0.242, 0.190, -0.014]];
    P(q, M.coat, opGeo('gaskirt' + sx, () => garnWrap(R, sx * 0.62, sx * 3.10, 20)), 0, 0, 0);
    P(q, M.coatD, opGeo('gahem' + sx, () => garnWrap([[-0.428, 0.2445, 0.1925, -0.014], [-0.408, 0.2425, 0.1905, -0.014]], sx * 0.62, sx * 3.10, 20)), 0, 0, 0).material.side = THREE.DoubleSide;
    const e = (a, r) => { const s = Math.sin(a), c = Math.cos(a), n = 2 / 2.35; return [Math.sign(s) * Math.pow(Math.abs(s), n) * (r[1] + 0.002), r[0], r[3] + Math.sign(c) * Math.pow(Math.abs(c), n) * (r[2] + 0.002)]; };
    garnStrap(q, M.coatD, R.slice(1).map(r => e(sx * 0.65, r)), 0.020, 0.008); garnStrap(q, M.coatD, R.slice(2).map(r => e(sx * 3.05, r)), 0.016, 0.007);
    const c = e(sx * 1.10, R[2]), k2 = new THREE.Group(); k2.position.set(c[0], -0.105, c[2]); k2.rotation.set(0, sx * 0.98, 0); q.add(k2);                      // the big pocket
    P(k2, M.coat, RB(0.120, 0.135, 0.022, 0.008), 0, 0, 0.004); P(k2, M.coat, RB(0.128, 0.044, 0.026, 0.006), 0, 0.056, 0.006); P(k2, M.coatD, RB(0.126, 0.003, 0.024, 0.001), 0, 0.034, 0.007); P(k2, k.metalB, C(0.008, 0.008, 0.006), 0, 0.046, 0.021, H);
    for (const s of [-1, 1]) P(k2, M.coatD, RB(0.003, 0.118, 0.022, 0.001), s * 0.050, -0.010, 0.006); }
  return p;
}
/* the arms: a jointed metal brace on each, elbow hinge, straps, cuffs, knuckle guards */
function garnierArms(g, rf, lf, k){
  const { P, RB, C, S, M, rubber } = k, H = Math.PI / 2;
  for (const [f, s, x, rx, rz] of [[rf, 1, 0.262, 0.25, 0.10], [lf, -1, -0.262, -0.55, -0.12]]){
    const u = new THREE.Group(); u.position.set(x, 1.49, 0); u.rotation.set(rx, 0, rz); g.add(u);
    for (const y of [-0.075, -0.185]){ const r = y > -0.1 ? 0.069 : 0.061; P(u, M.strap, C(r, r, 0.022), 0, y, 0.004); P(u, M.steel, RB(0.024, 0.026, 0.010, 0.003), s * 0.012, y, r + 0.004); }
    P(u, M.gun, RB(0.014, 0.185, 0.034, 0.005), s * 0.071, -0.145, 0.002); P(u, M.steel, RB(0.008, 0.130, 0.012, 0.003), s * 0.079, -0.135, 0.002); P(u, M.blue, RB(0.004, 0.050, 0.004, 0.001), s * 0.0840, -0.110, 0.002);
    P(u, M.gun, RB(0.034, 0.050, 0.074, 0.012), s * 0.066, -0.045, 0.002, 0, s * 0.25);                          // the plate at the shoulder
    P(u, M.gunD, C(0.028, 0.028, 0.026), s * 0.064, -0.262, 0.002, 0, H); P(u, M.steel, C(0.013, 0.013, 0.034), s * 0.066, -0.262, 0.002, 0, H);   // the hinge
    for (let i = 0; i < 5; i++){ const a = i / 5 * Math.PI * 2; P(u, M.steel, C(0.003, 0.003, 0.030), s * 0.065, -0.262 + Math.cos(a) * 0.020, 0.002 + Math.sin(a) * 0.020, 0, H); }
    P(f, M.gun, RB(0.014, 0.160, 0.028, 0.005), s * 0.056, -0.095, 0.004); P(f, M.steel, RB(0.008, 0.110, 0.010, 0.002), s * 0.0630, -0.100, 0.004); P(f, M.gunD, S(0.056), 0, 0.002, -0.022).scale.set(0.95, 1.05, 0.85);
    P(f, M.strap, C(0.0560, 0.0550, 0.020), 0, -0.080, 0.002); P(f, M.strap, C(0.0510, 0.0500, 0.020), 0, -0.155, 0.002); for (const y of [-0.080, -0.155]) P(f, M.steel, RB(0.022, 0.022, 0.008, 0.003), 0, y, y > -0.1 ? 0.057 : 0.052);
    P(f, M.coat, C(0.0470, 0.0530, 0.050), 0, -0.200, 0); P(f, M.coatD, C(0.0540, 0.0540, 0.008), 0, -0.222, 0);                                  // the coat's cuff
    P(f, M.strap, C(0.0440, 0.0440, 0.020), 0, -0.238, 0); P(f, M.steel, RB(0.016, 0.014, 0.006, 0.002), 0, -0.238, 0.043);
    for (let i = 0; i < 4; i++) P(f, M.gunD, RB(0.0170, 0.020, 0.013, 0.005), -0.028 + i * 0.019, -0.308, 0.034); P(f, rubber, RB(0.066, 0.034, 0.010, 0.004), 0, -0.278, 0.030);
  }
}
function makeOperator(accent, look){
  const L = OP_LOOKS[look] ? look : 'base', K = OP_LOOKS[L];
  const g = new THREE.Group();
  let gaKit = null;                                // 加尼耶's part kit
  let txThrust = null;                             // TxF's jet flame
  const TX = opTextures(), cloth = { normalMap: TX.cloth, normalScale: new THREE.Vector2(0.55, 0.55) }, worn = { map: TX.worn };
  const suit = L === 'mamba' ? opMat('mm_skin', K.suit, 0.0, 0.52) : opMat('suit' + L, K.suit, 0.0, 0.86, cloth), plate = opMat('plate' + L, K.plate, L === 'base' ? 0.50 : 0.25, L === 'base' ? 0.42 : 0.6, worn),
        dark = opMat('pdark' + L, K.dark, L === 'base' ? 0.45 : 0.2, L === 'base' ? 0.48 : 0.7, worn);
  const legs = opMat('legs' + L, K.legs, 0.0, 0.9, cloth), arm = L === 'mamba' ? suit : opMat('arm' + L, K.arm, L === 'base' ? 0.5 : 0.1, 0.7, L === 'base' ? worn : cloth);
  const webbing = opMat('web' + L, new THREE.Color(K.dark).multiplyScalar(1.25).getHex(), 0.0, 0.92, cloth), rubber = opMat('oprubber', 0x0c0c0d, 0.0, 0.95), metalB = opMat('opbuckle', 0x2c2e31, 0.7, 0.4);
  const acc = opMat('acc' + accent, accent, 0.25, 0.42), vis = opMat('vis' + accent, 0x06080a, 0.8, 0.10, { emissive: new THREE.Color(accent), emissiveIntensity: 1.1, side: THREE.DoubleSide });
  const P = (parent, m, geo, x, y, z, rx, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; if (rz) o.rotation.z = rz; parent.add(o); return o; };
  const B = (w, h, d) => opGeo('b' + w + '_' + h + '_' + d, () => opRBoxGeo(w, h, d, Math.min(w, h, d) * 0.3, 0));   // every box has rounded edges
  const RB = (w, h, d, r, bend) => opGeo('rb' + [w, h, d, r, bend].join('_'), () => opRBoxGeo(w, h, d, r, bend || 0));
  /* 深蓝's boxes: a thin strip needs fewer cuts than a big plate */
  const RL = (w, h, d, r, bend) => opGeo('rl' + [w, h, d, r, bend].join('_'), () => opRBoxGeo(w, h, d, r, bend || 0, bend || [w, h, d].sort((a, b) => a - b)[1] > 0.05 ? 0 : 2));
  const C = (r0, r1, h) => opGeo('c' + r0 + '_' + r1 + '_' + h, () => new THREE.CylinderGeometry(r0, r1, h, 14));
  const S = (r) => opGeo('s' + r, () => new THREE.SphereGeometry(r, 14, 10));
  /* A limb segment hanging from (x, y, z): top radius, bottom radius, length. */
  const cap = (parent, m, rt, rb, len, x, y, z, rx, rz, bulge, at) => { const s = new THREE.Group(); s.position.set(x, y, z); if (rx) s.rotation.x = rx; if (rz) s.rotation.z = rz; parent.add(s);
    const bu = bulge == null ? 0.1 : bulge, pk = at == null ? 0.3 : at;
    P(s, m, opGeo('limb' + [rt, rb, len, bu, pk].join('_'), () => opLimbGeo(rt, rb, len, bu, pk)), 0, 0, 0); return s; };
  /* a gloved fist: the back of the hand, four knuckles, a thumb across */
  const glove = (parent, m, y) => { const h = new THREE.Group(); h.position.y = y; parent.add(h);
    P(h, m, RB(0.078, 0.07, 0.05, 0.018), 0, 0.012, 0); P(h, rubber, RB(0.07, 0.02, 0.012, 0.005), 0, 0.03, 0.026);
    for (let i = 0; i < 4; i++) P(h, m, RB(0.019, 0.05, 0.046, 0.009), -0.028 + i * 0.019, -0.038, 0.006);
    P(h, m, RB(0.024, 0.055, 0.024, 0.011), 0.045, -0.01, 0.022).rotation.z = 0.5;
    P(h, m, opGeo('cuff', () => opLoftGeo([[0.04, 0.042, 0.032], [0.075, 0.046, 0.036]], 14)), 0, 0, 0); return h; };

  // ---- trunk
  const civ = L === 'camehra';                     // a plain person: no carrier, no pouches
  let hand = dark;                                 // gloves; Camehra's are bare hands
  /* the trunk, lofted: trousers from the crotch to the waist, then the shirt through the chest to the neck */
  P(g, legs, opGeo('trunkLow', () => opLoftGeo([[0.80, 0.10, 0.08, 0], [0.84, 0.15, 0.11, 0], [0.90, 0.168, 0.12, -0.005], [0.96, 0.172, 0.122, -0.006], [1.04, 0.164, 0.116, 0]], 24, 2.3)), 0, 0, 0);
  P(g, suit, opGeo('trunkUp', () => opLoftGeo([[1.0, 0.163, 0.115, 0], [1.10, 0.16, 0.112, 0.002], [1.20, 0.175, 0.12, 0.006], [1.30, 0.202, 0.132, 0.01], [1.40, 0.228, 0.146, 0.012],
    [1.48, 0.236, 0.145, 0.008], [1.53, 0.226, 0.135, 0.0], [1.565, 0.175, 0.112, -0.006], [1.59, 0.105, 0.085, -0.002], [1.615, 0.066, 0.068, 0.004]], 26, 2.4)), 0, 0, 0);
  /* the belt: a padded band, a cobra buckle, keepers */
  P(g, dark, opGeo('belt', () => opLoftGeo([[0.985, 0.176, 0.128, 0], [1.035, 0.176, 0.128, 0]], 26, 2.3)), 0, 0, 0);
  P(g, metalB, RB(0.05, 0.034, 0.014, 0.006), 0, 1.01, 0.13); P(g, rubber, RB(0.03, 0.012, 0.016, 0.004), 0, 1.01, 0.136);
  for (const sx of [-1, 1]) P(g, webbing, RB(0.014, 0.056, 0.01, 0.003), sx * 0.11, 1.01, 0.112).rotation.y = sx * 0.6;
  const rigOnly = L === 'beacon' || L === 'mamba' || L === 'garnier' || L === 'sineva';   // 曼巴: nothing on his chest but the chains; 信标: a chest rig, no plate carrier
  if (!civ && !rigOnly) for (const sx of [-1, 1]){ P(g, dark, B(0.07, 0.11, 0.05), sx * 0.155, 0.95, 0.07); P(g, dark, B(0.06, 0.09, 0.05), sx * 0.09, 0.955, 0.125); }   // pouches
  if (!civ && !rigOnly){
  // a plate carrier: front and back plates, shoulder straps, magazine pouches
  /* plates bent round the body, each in a bound carrier a size up */
  P(g, plate, RB(0.29, 0.30, 0.03, 0.012, 0.9), 0, 1.39, 0.158).rotation.x = -0.06;
  P(g, webbing, RB(0.31, 0.32, 0.024, 0.012, 0.9), 0, 1.39, 0.146).rotation.x = -0.06;
  P(g, plate, RB(0.29, 0.32, 0.03, 0.012, -0.9), 0, 1.385, -0.158).rotation.x = 0.05;
  P(g, webbing, RB(0.31, 0.34, 0.024, 0.012, -0.9), 0, 1.385, -0.146).rotation.x = 0.05;
  for (const sx of [-1, 1]){
    P(g, webbing, RB(0.075, 0.045, 0.31, 0.014), sx * 0.12, 1.548, 0);                     // padded shoulder straps
    P(g, webbing, RB(0.045, 0.17, 0.2, 0.012), sx * 0.222, 1.31, 0);                       // the cummerbund
    for (let r = 0; r < 3; r++) P(g, dark, RB(0.048, 0.008, 0.16, 0.003), sx * 0.224, 1.25 + r * 0.05, 0);   // its MOLLE rows
    P(g, metalB, RB(0.02, 0.03, 0.012, 0.004), sx * 0.1, 1.5, 0.176);                      // the strap buckles
  }
  /* the padded collar behind the neck, the drag handle */
  P(g, webbing, opGeo('collar', () => new THREE.TorusGeometry(0.105, 0.026, 8, 18, Math.PI)), 0, 1.565, -0.015, -Math.PI / 2 + 0.25);
  P(g, webbing, RB(0.09, 0.03, 0.03, 0.01), 0, 1.53, -0.19);
  /* three rifle magazine pouches with flaps, and the mags' tops showing */
  for (let i = -1; i <= 1; i++){
    P(g, webbing, RB(0.076, 0.11, 0.042, 0.01), i * 0.086, 1.265, 0.18);
    P(g, dark, RB(0.078, 0.034, 0.046, 0.008), i * 0.086, 1.315, 0.182);
    P(g, metalB, RB(0.02, 0.012, 0.006, 0.003), i * 0.086, 1.3, 0.206);
  }
  for (let r = 0; r < 3; r++) P(g, dark, RB(0.27, 0.007, 0.006, 0.002), 0, 1.34 + r * 0.04, 0.176);   // MOLLE across the plate
  P(g, acc, B(0.11, 0.024, 0.008), -0.085, 1.485, 0.176);                                 // the player's colour, on the chest
  }
  if (L !== 'warden') P(g, suit, opGeo('neck', () => opLoftGeo([[1.56, 0.064, 0.064, 0.0], [1.61, 0.058, 0.06, 0.004], [1.66, 0.056, 0.058, 0.01]], 16)), 0, 0, 0.005);   // neck

  // ---- head and kit, per agent. The head stays inside the head hitbox, a sphere of 0.19 at 1.70.
  if (L === 'aseed') {
    const crim = opMat('tq_mask', 0x8a1520, 0.35, 0.45), hood = opMat('tq_hood', 0x232428, 0.0, 0.95),
          cape = opMat('tq_cape', 0x2a0a10, 0.0, 0.95, { side: THREE.DoubleSide }), capeG = opMat('tq_capeg', 0x26272b, 0.0, 0.95, { side: THREE.DoubleSide }),
          brass = opMat('tq_brass', 0xa8843e, 0.8, 0.35), shell = opMat('tq_shell', 0x8a1520, 0.3, 0.5);
    P(g, dark, S(0.135), 0, 1.70, 0);                                                        // the balaclava under the hood
    // the mask: a crimson shell over the face, eye slits, a ribbed snout
    P(g, crim, opGeo('tqmask', () => new THREE.CylinderGeometry(0.142, 0.118, 0.17, 20, 1, true, -1.0, 2.0)), 0, 1.68, 0.012).scale.set(1, 1, 1.12);
    for (const sx of [-1, 1]) P(g, dark, B(0.05, 0.014, 0.02), sx * 0.045, 1.725, 0.152);
    P(g, crim, B(0.07, 0.06, 0.05), 0, 1.635, 0.14);
    for (let i = 0; i < 3; i++) P(g, dark, B(0.05, 0.006, 0.01), 0, 1.618 + i * 0.016, 0.166);
    // the hood: a dome turned on a lathe, open across the face
    P(g, hood, opGeo('tqhood', () => new THREE.LatheGeometry([[0.001, 0.2], [0.09, 0.19], [0.15, 0.15], [0.18, 0.08], [0.185, 0.0], [0.175, -0.08], [0.16, -0.13]]
      .map(p => new THREE.Vector2(p[0], p[1])), 20, 0.85, Math.PI * 2 - 1.7)), 0, 1.70, -0.01).material.side = THREE.DoubleSide;
    // the poncho over the shoulders, and the sleeves under it
    const poncho = opMat('tq_poncho', 0x18191c, 0.0, 0.97, Object.assign({ side: THREE.DoubleSide }, cloth));   // draped close over the shoulders, not a stiff cone
    P(g, poncho, opGeo('tqponcho2', () => opLoftGeo([[1.30, 0.305, 0.195, 0], [1.40, 0.30, 0.19, 0], [1.48, 0.282, 0.18, 0], [1.54, 0.248, 0.165, -0.004],
      [1.585, 0.18, 0.135, -0.004], [1.62, 0.105, 0.098, 0.002]], 24, 2.2)), 0, 0, 0);
    // the bandolier across the chest, with its row of shells
    const band = new THREE.Group(); band.position.set(0, 1.36, 0.185); band.rotation.z = 0.75; g.add(band);
    P(band, dark, B(0.045, 0.52, 0.012), 0, 0, 0);
    for (let i = 0; i < 7; i++){ P(band, shell, B(0.016, 0.03, 0.016), 0, -0.18 + i * 0.05, 0.012); P(band, brass, B(0.017, 0.008, 0.017), 0, -0.196 + i * 0.05, 0.012); }
    // the cape: torn strips hanging from the shoulders, crimson and grey
    const capeLen = [0.95, 0.80, 1.02, 0.88, 0.98, 0.78, 0.92, 0.85];
    capeLen.forEach((len, i) => {
      const a = -1.25 + i * (2.5 / (capeLen.length - 1));
      const strip = P(g, i % 3 === 1 ? capeG : cape, opGeo('tqstrip' + len, () => { const p = new THREE.PlaneGeometry(0.13, len); p.translate(0, -len / 2, 0); return p; }),
        Math.sin(a) * 0.26, 1.50, -Math.cos(a) * 0.2 - 0.02);
      strip.rotation.y = -a; strip.rotation.x = 0.08;
    });
  } else if (L === 'blast') {
    const olive = opMat('bl_olive', 0x2a2c1d, 0.0, 0.92), red = opMat('bl_red', 0x9a141c, 0.3, 0.45),
          lens = opMat('bl_lens', 0x1a0306, 0.6, 0.2, { emissive: new THREE.Color(0xff1e2e), emissiveIntensity: 1.3 });
    const helm = opGeo('helm', () => new THREE.LatheGeometry([[0.001, 0.165], [0.070, 0.158], [0.118, 0.128], [0.146, 0.080], [0.154, 0.020], [0.150, -0.040], [0.138, -0.085], [0.120, -0.100]]
      .map(p => new THREE.Vector2(p[0], p[1])), 22));
    P(g, dark, helm, 0, 1.745, 0).scale.set(1, 0.82, 1.10);                                 // the helmet, high cut
    P(g, olive, S(0.122), 0, 1.68, 0.005);                                                   // the scarf up over the face
    P(g, olive, opGeo('blscarf', () => new THREE.CylinderGeometry(0.13, 0.15, 0.12, 16)), 0, 1.60, 0.01);
    for (const sx of [-1, 1]) P(g, olive, C(0.05, 0.05, 0.05), sx * 0.15, 1.69, 0, 0, Math.PI / 2);   // ear cups
    // the night-vision unit: a mount on the brow, four tubes with red lenses
    P(g, dark, B(0.08, 0.05, 0.05), 0, 1.80, 0.15);
    P(g, dark, B(0.26, 0.04, 0.05), 0, 1.745, 0.175);
    for (const x of [-0.09, -0.032, 0.032, 0.09]){
      P(g, dark, C(0.026, 0.026, 0.07), x, 1.735, 0.21, Math.PI / 2);
      P(g, lens, C(0.021, 0.021, 0.006), x, 1.735, 0.247, Math.PI / 2);
    }
    P(g, red, B(0.16, 0.006, 0.01), 0, 1.80, 0.13);                                         // the red stripe on the shell
    for (const x of [-0.05, 0.03]) { P(g, red, C(0.022, 0.022, 0.09), x, 1.31, 0.2); P(g, dark, C(0.024, 0.024, 0.015), x, 1.36, 0.2); }   // two red grenades
    P(g, dark, B(0.32, 0.38, 0.16), 0, 1.33, -0.25);                                        // the big pack
    P(g, dark, C(0.012, 0.012, 0.3), 0.14, 1.62, -0.26);                                    // its antenna
  } else if (L === 'silvars') {
    const skin = opMat('sv_skin', 0x9c745d, 0.0, 0.75), hair = opMat('sv_hair', 0x6a6660, 0.0, 0.85),
          screen = opMat('sv_screen', 0x0a1410, 0.4, 0.3, { emissive: new THREE.Color(0x48e0a0), emissiveIntensity: 0.9 }),
          brown = opMat('sv_brown', 0x2b231b, 0.0, 0.9), gaiter = opMat('sv_gaiter', 0x2f2a22, 0.0, 0.95);
    P(g, skin, S(0.118), 0, 1.69, 0.01).scale.set(0.95, 1.08, 1.0);                          // the head
    P(g, hair, opGeo('svhair', () => new THREE.SphereGeometry(0.128, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), 0, 1.71, -0.005).scale.set(1, 1.05, 1.08);
    P(g, hair, B(0.17, 0.045, 0.06), 0.01, 1.80, 0.07).rotation.x = -0.4;                   // the swept fringe
    for (const sx of [-1, 1]) P(g, dark, B(0.035, 0.012, 0.01), sx * 0.04, 1.71, 0.118);   // brows and eyes, in shadow
    P(g, gaiter, opGeo('svgaiter', () => new THREE.CylinderGeometry(0.085, 0.10, 0.11, 14)), 0, 1.59, 0.01);
    P(g, suit, opGeo('svhood', () => new THREE.TorusGeometry(0.11, 0.05, 8, 16)), 0, 1.585, -0.04, Math.PI / 2 - 0.3);   // the hood, down
    // radios and screens across the vest, and one on each wrist (below)
    P(g, dark, B(0.11, 0.07, 0.04), -0.02, 1.47, 0.19); P(g, screen, B(0.08, 0.045, 0.004), -0.02, 1.47, 0.212);
    P(g, dark, B(0.05, 0.07, 0.04), 0.09, 1.47, 0.19); P(g, screen, B(0.035, 0.04, 0.004), 0.09, 1.47, 0.212);
    P(g, dark, B(0.035, 0.1, 0.03), -0.12, 1.49, 0.19); P(g, dark, C(0.004, 0.004, 0.12), -0.13, 1.58, 0.19);
    // the pack: brown, with a radio, two antennas and a loop of cable
    P(g, brown, B(0.3, 0.36, 0.14), 0, 1.36, -0.24);
    P(g, dark, B(0.06, 0.09, 0.04), 0.07, 1.42, -0.32);
    P(g, dark, C(0.005, 0.006, 0.42), 0.12, 1.66, -0.24); P(g, dark, C(0.005, 0.006, 0.3), -0.12, 1.6, -0.26);
    P(g, dark, opGeo('svcable', () => new THREE.TorusGeometry(0.1, 0.006, 4, 16)), 0, 1.32, -0.315);
  } else if (L === 'desmoulins') {
    const skin = opMat('dm_skin', 0xb98f78, 0.0, 0.72), hair = opMat('dm_hair', 0xa9aebb, 0.05, 0.62),
          eye = opMat('dm_eye', 0x2a1838, 0.3, 0.3, { emissive: new THREE.Color(0x6a3a9a), emissiveIntensity: 0.4 }),
          collar = opMat('dm_collar', 0x34404c, 0.0, 0.85), steel = opMat('dm_steel', 0x6f757d, 0.85, 0.36), strap = opMat('dm_strap', 0x1a1c20, 0.0, 0.9);
    P(g, skin, S(0.112), 0, 1.69, 0.012).scale.set(0.92, 1.08, 0.98);                       // the head
    /* the bob: a cap over the crown, longer at the sides to the jaw, a fringe of bangs */
    P(g, hair, opGeo('dmcap', () => new THREE.SphereGeometry(0.124, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42)), 0, 1.712, -0.012).scale.set(1.04, 1.0, 1.08);   // the crown only: the face stays open
    P(g, hair, opGeo('dmbob', () => new THREE.CylinderGeometry(0.128, 0.118, 0.14, 18, 1, true, Math.PI * 0.25, Math.PI * 1.5)), 0, 1.645, -0.006).scale.set(1.06, 1, 1.1);
    for (let i = -2; i <= 2; i++){ const b = P(g, hair, B(0.034, 0.075, 0.02), i * 0.034, 1.74, 0.112); b.rotation.x = -0.25; b.rotation.z = i * 0.06; }   // the bangs
    for (const sx of [-1, 1]){ P(g, eye, B(0.03, 0.012, 0.01), sx * 0.038, 1.703, 0.113); P(g, hair, B(0.034, 0.008, 0.01), sx * 0.038, 1.722, 0.111); }   // violet eyes, pale brows
    /* the shirt's collar, open at the throat */
    for (const sx of [-1, 1]){ const c = P(g, collar, B(0.07, 0.05, 0.1), sx * 0.055, 1.575, 0.03); c.rotation.z = sx * 0.35; }
    /* the steel front plate, scuffed, over the carrier; twin mag pouches under it; shoulder pads */
    P(g, steel, B(0.27, 0.2, 0.012), 0, 1.43, 0.177).rotation.x = -0.06;
    for (const x of [-0.05, 0.05]){ P(g, strap, B(0.075, 0.12, 0.045), x, 1.275, 0.195); P(g, dark, B(0.06, 0.03, 0.03), x, 1.345, 0.2); }
    for (const sx of [-1, 1]){ const pad = P(g, dark, B(0.11, 0.035, 0.13), sx * 0.2, 1.555, 0); pad.rotation.z = sx * -0.35; }
    /* the duty belt's drop-leg holster on the right thigh */
    P(g, strap, B(0.07, 0.17, 0.05), 0.13, 0.82, 0.04); P(g, dark, B(0.05, 0.08, 0.04), 0.13, 0.9, 0.06);
  } else if (L === 'hamke') {
    const hood = opMat('hk_hood', 0x161719, 0.0, 0.8, { side: THREE.DoubleSide }), red = opMat('hk_red', 0x9a1c24, 0.0, 0.8),
          mask = opMat('hk_mask', 0x6e161d, 0.1, 0.7, { side: THREE.DoubleSide }), lens = opMat('hk_lens', 0x07080a, 0.9, 0.08),
          white = opMat('hk_white', 0xcfcac2, 0.0, 0.85), gold = opMat('hk_gold', 0xb08a2e, 0.85, 0.35),
          cape = opMat('hk_cape', 0x1e1f22, 0.0, 0.9, { side: THREE.DoubleSide });
    P(g, dark, S(0.132), 0, 1.70, 0);                                                        // the head under the hood
    /* the red mask over the nose and mouth, a seam down its middle */
    P(g, mask, opGeo('hkmask', () => new THREE.CylinderGeometry(0.138, 0.112, 0.12, 20, 1, true, -1.05, 2.1)), 0, 1.652, 0.006).scale.set(1, 1, 1.12);
    P(g, red, B(0.008, 0.1, 0.012), 0, 1.65, 0.152);
    /* the goggles: a strap round the hood and two dark lenses */
    P(g, dark, opGeo('hkstrap', () => new THREE.CylinderGeometry(0.152, 0.152, 0.03, 22, 1, true)), 0, 1.738, -0.004).scale.set(1, 1, 1.08);
    for (const sx of [-1, 1]){ const l = P(g, lens, B(0.085, 0.05, 0.03), sx * 0.05, 1.738, 0.148); l.rotation.y = sx * 0.28; }
    P(g, dark, B(0.03, 0.03, 0.03), 0, 1.738, 0.155);                                       // the bridge
    /* the hood: a dome turned on a lathe, open across the face, its strap at the back */
    P(g, hood, opGeo('hkhood', () => new THREE.LatheGeometry([[0.001, 0.205], [0.095, 0.195], [0.155, 0.155], [0.185, 0.08], [0.19, 0.0], [0.18, -0.08], [0.165, -0.14]]
      .map(p => new THREE.Vector2(p[0], p[1])), 22, 0.8, Math.PI * 2 - 1.6)), 0, 1.70, -0.012);
    P(g, dark, B(0.07, 0.02, 0.012), 0, 1.70, -0.198);
    /* the poncho over the shoulders: black, a red edge, red paint and a white stripe on the chest */
    /* a short cape over the shoulders to mid-chest: round on top, hanging almost straight */
    const tilt = -0.2, PZ = 0.78, front = y => (0.255 + (1.605 - y) * 0.38) * PZ + 0.004;   // its front face at height y
    P(g, cape, opGeo('hkponcho', () => new THREE.CylinderGeometry(0.255, 0.345, 0.25, 24, 1, false)), 0, 1.48, 0).scale.set(1.25, 1, PZ);
    P(g, cape, opGeo('hkyoke', () => new THREE.SphereGeometry(0.255, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.32)), 0, 1.545, 0).scale.set(1.25, 0.55, PZ);   // rounded over the shoulders
    P(g, red, opGeo('hkedge', () => new THREE.CylinderGeometry(0.348, 0.348, 0.02, 24, 1, true)), 0, 1.36, 0).scale.set(1.25, 1, PZ);
    for (const sx of [-1, 1]){ const w = P(g, white, B(0.11, 0.026, 0.01), sx * 0.08, 1.49, front(1.49)); w.rotation.x = tilt; }
    /* red paint daubed over it, running in drips */
    for (const [x, y, w, h] of [[-0.14, 1.56, 0.08, 0.03], [0.13, 1.55, 0.07, 0.03], [0.0, 1.575, 0.1, 0.02], [-0.04, 1.43, 0.016, 0.07], [0.05, 1.42, 0.012, 0.08], [-0.2, 1.42, 0.014, 0.06], [0.19, 1.43, 0.016, 0.07], [-0.1, 1.45, 0.01, 0.05], [0.11, 1.46, 0.012, 0.05]]){
      const r = P(g, red, B(w, h, 0.008), x, y, front(y)); r.rotation.x = tilt; }
    for (const [x, y, w, h] of [[0, 1.5, 0.04, 0.16], [0, 1.53, 0.2, 0.035], [-0.07, 1.45, 0.012, 0.07], [0.08, 1.44, 0.012, 0.08]]){ const r = P(g, red, B(w, h, 0.008), x, y, -front(y)); r.rotation.x = -tilt; }   // and the mark on the back
    for (const sx of [-1, 1]) P(g, red, B(0.05, 0.035, 0.012), sx * 0.115, 1.585, -0.13);   // the shoulder straps' red tabs
    /* the small pack on his back, the gold chain at his right hip */
    P(g, dark, B(0.2, 0.14, 0.09), 0, 1.25, -0.2);
    for (let i = 0; i < 5; i++){ const c = P(g, gold, opGeo('hkchain', () => new THREE.TorusGeometry(0.012, 0.0035, 4, 8)), 0.15 - i * 0.012, 0.975 - Math.sin(i / 4 * Math.PI) * 0.035, 0.14 - i * 0.008); c.rotation.y = i % 2 ? 1.57 : 0; }
    /* the red shirt's torn hem, under the belt's line */
    for (let i = 0; i < 9; i++){ const a = -1.3 + i * 0.32; const t = P(g, opMat('hk_shirt', 0x5e171c, 0.0, 0.9), B(0.06, 0.04 + (i % 3) * 0.02, 0.01), Math.sin(a) * 0.17, 0.93, Math.cos(a) * 0.14); t.rotation.y = a; }
  } else if (L === 'camehra') {
    const skin = opMat('cm_skin', 0xb88466, 0.0, 0.72), hair = opMat('cm_hair', 0x1c1612, 0.0, 0.8),
          tee = opMat('cm_tee', 0x4a4e55, 0.0, 0.92), rib = opMat('cm_rib', 0x0d1018, 0.0, 0.95),
          capM = opMat('cm_cap', 0x1d1e21, 0.0, 0.8), black = opMat('cm_black', 0x0e0f11, 0.35, 0.45),
          metal = opMat('cm_metal', 0x9aa0a6, 0.85, 0.3), glass = opMat('cm_glass', 0x0a0c10, 0.9, 0.08),
          brass = opMat('cm_brass', 0xb48b3c, 0.8, 0.35), bag = opMat('cm_bag', 0x1f2124, 0.0, 0.85),
          rec = opMat('cm_rec', 0x300606, 0.2, 0.4, { emissive: new THREE.Color(0xff2a20), emissiveIntensity: 1.4 });
    hand = skin;
    /* the head: face, ears, short dark hair, brows, eyes, nose, stubble */
    P(g, skin, S(0.114), 0, 1.69, 0.012).scale.set(0.93, 1.08, 1.0);
    for (const sx of [-1, 1]) P(g, skin, S(0.026), sx * 0.108, 1.69, 0.0).scale.set(0.5, 1, 0.8);   // ears
    P(g, hair, opGeo('cmhair', () => new THREE.SphereGeometry(0.121, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), 0, 1.70, 0.004).scale.set(1, 0.95, 1.06);
    for (const sx of [-1, 1]){ P(g, hair, B(0.036, 0.009, 0.01), sx * 0.04, 1.722, 0.112); P(g, black, B(0.024, 0.011, 0.008), sx * 0.04, 1.704, 0.113); }   // brows, eyes
    P(g, skin, B(0.022, 0.04, 0.03), 0, 1.677, 0.118);                                      // the nose
    P(g, opMat('cm_stub', 0x6e5446, 0.0, 0.9), opGeo('cmjaw', () => new THREE.CylinderGeometry(0.104, 0.07, 0.07, 16, 1, true, -1.2, 2.4)), 0, 1.625, 0.008).scale.set(1, 1, 1.08);   // stubble
    /* a cap worn backwards: crown, panel seams, the button, the brim over the neck, the strap */
    P(g, capM, opGeo('cmcap', () => new THREE.SphereGeometry(0.126, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45)), 0, 1.722, 0.0).scale.set(1.02, 0.9, 1.08);
    P(g, capM, C(0.126, 0.128, 0.02), 0, 1.735, 0).scale.set(1.02, 1, 1.08);
    P(g, rib, S(0.012), 0, 1.836, 0);
    const brim = P(g, capM, B(0.17, 0.012, 0.1), 0, 1.748, -0.17); brim.rotation.x = -0.12;
    P(g, black, B(0.05, 0.022, 0.006), 0, 1.718, -0.134);                                   // the snapback strap
    P(g, rec, S(0.007), 0, 1.80, 0.105);                                                    // a red dot on the front panel
    /* headphones round the neck: the band and two cups */
    P(g, black, opGeo('cmband', () => new THREE.TorusGeometry(0.095, 0.009, 6, 18, Math.PI)), 0, 1.565, -0.01, -Math.PI / 2 + 0.25);
    for (const sx of [-1, 1]){ const c = P(g, black, C(0.04, 0.04, 0.03), sx * 0.085, 1.555, 0.07, 0, Math.PI / 2); c.rotation.y = sx * 0.5; }
    /* the jacket: open over the tee, the collar up, zip edges, a ribbed hem, a sleeve pocket, a chest pocket */
    P(g, tee, B(0.13, 0.36, 0.02), 0, 1.33, 0.158).rotation.x = -0.04;                      // the tee in the open front
    P(g, tee, opGeo('cmneck', () => new THREE.CylinderGeometry(0.07, 0.075, 0.03, 16, 1, true)), 0, 1.585, 0.01);
    for (const sx of [-1, 1]){
      P(g, black, B(0.008, 0.36, 0.012), sx * 0.068, 1.33, 0.166).rotation.x = -0.04;         // the zip's two halves
      const col = P(g, rib, B(0.08, 0.06, 0.03), sx * 0.075, 1.585, 0.06); col.rotation.z = sx * 0.3; col.rotation.y = sx * -0.5;   // collar
    }
    P(g, rib, opGeo('cmhem', () => new THREE.CylinderGeometry(0.182, 0.176, 0.06, 20, 1, true)), 0, 1.06, 0).scale.set(1.08, 1, 0.84);
    P(g, suit, B(0.07, 0.07, 0.01), 0.12, 1.42, 0.168);                                     // the chest pocket
    P(g, metal, B(0.05, 0.006, 0.012), 0.12, 1.452, 0.173);
    P(g, brass, B(0.03, 0.035, 0.012), 0, 1.01, 0.145);                                     // the belt buckle
    /* the camera on its neck strap, hanging on his chest above the gun */
    for (const [x0, y0] of [[0.115, 1.56], [-0.125, 1.56]]){
      const x1 = -0.065, y1 = 1.40, len = Math.hypot(x1 - x0, y1 - y0);
      const st = P(g, black, B(0.022, len, 0.008), (x0 + x1) / 2, (y0 + y1) / 2, 0.19); st.rotation.z = Math.atan2(x0 - x1, y1 - y0);
    }
    const camG = new THREE.Group(); camG.position.set(-0.065, 1.36, 0.215); camG.rotation.y = 0.1; g.add(camG);
    P(camG, black, B(0.13, 0.085, 0.06), 0, 0, 0);                                         // the body
    P(camG, black, B(0.045, 0.095, 0.07), 0.05, -0.004, 0.004);                             // the grip
    P(camG, black, B(0.05, 0.03, 0.04), -0.01, 0.055, -0.004);                              // the prism hump
    P(camG, metal, C(0.012, 0.012, 0.012), 0.035, 0.05, 0);                                  // a dial
    P(camG, black, C(0.03, 0.033, 0.07), -0.012, 0, 0.065, Math.PI / 2);                    // the lens
    P(camG, metal, C(0.034, 0.034, 0.008), -0.012, 0, 0.05, Math.PI / 2);                   // its focus ring
    P(camG, glass, C(0.024, 0.024, 0.004), -0.012, 0, 0.1, Math.PI / 2);
    P(camG, rec, S(0.006), 0.045, 0.03, 0.032);
    /* the camera bag on his back, a tripod strapped down its side, and the camera bot clipped on top */
    P(g, bag, B(0.26, 0.30, 0.12), 0, 1.33, -0.22);
    P(g, bag, B(0.2, 0.12, 0.04), 0, 1.25, -0.295);                                         // the front pocket
    P(g, metal, B(0.16, 0.006, 0.006), 0, 1.31, -0.316);                                    // its zip
    for (const sx of [-1, 1]) P(g, black, B(0.03, 0.34, 0.012), sx * 0.09, 1.38, -0.155);   // the straps
    for (let i = 0; i < 3; i++) P(g, opMat('cm_tripod', 0x34383e, 0.6, 0.45), C(0.007, 0.005, 0.42), 0.15 + (i - 1) * 0.012, 1.3, -0.22 + (i - 1) * 0.012);   // the tripod's legs
    P(g, black, C(0.02, 0.02, 0.04), 0.15, 1.53, -0.22);                                    // its head
    const bot = new THREE.Group(); bot.position.set(0, 1.505, -0.22); g.add(bot);
    P(bot, black, B(0.09, 0.035, 0.12), 0, 0, 0);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]){
      const arm = P(bot, black, B(0.012, 0.01, 0.1), ax * 0.055, 0.005, az * 0.065); arm.rotation.y = ax * az * 0.8;
      P(bot, metal, C(0.012, 0.012, 0.016), ax * 0.085, 0.014, az * 0.1);
      P(bot, opMat('cm_prop', 0x26282c, 0.1, 0.6, { transparent: true, opacity: 0.75 }), C(0.045, 0.045, 0.003), ax * 0.085, 0.024, az * 0.1);
    }
    P(bot, black, S(0.02), 0, -0.024, 0.045); P(bot, glass, S(0.012), 0, -0.026, 0.06);    // its gimbal camera
  } else if (L === 'beacon') {
    const skin = opMat('bc_skin', 0x8a6a5a, 0.0, 0.78), hair = opMat('bc_hair', 0x0e0d0d, 0.0, 0.85),
          under = opMat('bc_under', 0x4a3836, 0.0, 0.9), black = opMat('bc_black', 0x0b0b0c, 0.0, 0.9),
          grey = opMat('bc_grey', 0x272b31, 0.1, 0.8, cloth), silver = opMat('bc_silver', 0xa9adb2, 0.85, 0.3),
          jacket = opMat('bc_jacket', 0x131416, 0.0, 0.93, Object.assign({ side: THREE.DoubleSide }, cloth)),
          brass = opMat('bc_zip', 0x8a7448, 0.8, 0.4), white = opMat('bc_card', 0xd9dbd8, 0.0, 0.6),
          blue = opMat('bc_blue', 0x2f5f9a, 0.2, 0.5), metal = opMat('bc_metal', 0x6a7078, 0.8, 0.35);
    /* the head: a gaunt face, dark under the eyes, short messy black hair */
    P(g, skin, S(0.112), 0, 1.69, 0.012).scale.set(0.88, 1.12, 0.98);
    for (const sx of [-1, 1]) P(g, skin, S(0.025), sx * 0.102, 1.69, 0.0).scale.set(0.5, 1.05, 0.8);   // ears
    for (const sx of [-1, 1]){
      P(g, hair, B(0.034, 0.008, 0.01), sx * 0.038, 1.727, 0.108);                          // brows, low and straight
      P(g, black, B(0.022, 0.01, 0.008), sx * 0.038, 1.708, 0.109);                         // eyes
      P(g, under, B(0.03, 0.014, 0.006), sx * 0.038, 1.693, 0.108);                         // the dark under them
      P(g, under, B(0.012, 0.05, 0.012), sx * 0.07, 1.65, 0.085).rotation.z = sx * 0.15;   // hollow cheeks
    }
    P(g, skin, B(0.022, 0.045, 0.03), 0, 1.675, 0.115);                                     // the nose
    P(g, under, B(0.04, 0.006, 0.006), 0, 1.632, 0.106);                                    // the mouth
    P(g, hair, opGeo('bchair', () => new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42)), 0, 1.712, -0.006).scale.set(0.95, 1.0, 1.06);
    /* tufts: short, lying close to the head, the front pushed up and to one side, ragged at the crown */
    for (const [x, y, z, rx, ry, rz, l] of [[-0.06, 1.79, 0.085, -0.45, 0.3, 0.35, 0.07], [-0.01, 1.8, 0.09, -0.55, 0.0, 0.1, 0.075], [0.045, 1.795, 0.085, -0.5, -0.2, -0.3, 0.065],
      [-0.09, 1.775, 0.03, 0.0, 0.0, 0.9, 0.06], [0.09, 1.78, 0.02, 0.0, 0.0, -0.85, 0.06], [-0.03, 1.818, 0.0, -0.2, 0.4, 0.3, 0.07], [0.035, 1.815, -0.035, 0.3, -0.3, -0.3, 0.07],
      [-0.06, 1.795, -0.07, 0.75, 0.2, 0.4, 0.06], [0.06, 1.79, -0.075, 0.8, -0.2, -0.4, 0.06], [0.0, 1.77, -0.105, 1.2, 0, 0, 0.06]]){
      const t = P(g, hair, opGeo('bctuft' + l, () => new THREE.ConeGeometry(0.02, l, 5)), x, y, z); t.rotation.set(rx, ry, rz); t.scale.set(1.6, 1, 0.55); }
    for (const sx of [-1, 1]) P(g, hair, B(0.01, 0.035, 0.07), sx * 0.104, 1.74, 0.01);    // the sides, short
    /* the turtleneck under it all */
    P(g, black, opGeo('bctneck', () => new THREE.CylinderGeometry(0.066, 0.072, 0.08, 16)), 0, 1.6, 0.004);
    /* the suit in the open front: grey panels, a black yoke, silver chevrons */
    P(g, grey, B(0.17, 0.36, 0.02), 0, 1.34, 0.158).rotation.x = -0.04;
    P(g, black, B(0.17, 0.05, 0.022), 0, 1.5, 0.16);
    for (const sx of [-1, 1]){ const c = P(g, silver, B(0.06, 0.008, 0.004), sx * 0.035, 1.475, 0.171); c.rotation.z = sx * -0.5; }
    P(g, silver, B(0.04, 0.008, 0.004), 0, 1.462, 0.171);
    /* the jacket: two open fronts, a stand collar, the zip, flap pockets at the hips, a hem */
    for (const sx of [-1, 1]){
      const f = P(g, jacket, B(0.1, 0.52, 0.03), sx * 0.13, 1.29, 0.155); f.rotation.x = -0.03; f.rotation.y = sx * -0.25;
      P(g, brass, B(0.006, 0.48, 0.006), sx * 0.085, 1.29, 0.17);                          // the zip's halves
      const col = P(g, jacket, B(0.09, 0.08, 0.03), sx * 0.08, 1.6, 0.05); col.rotation.z = sx * 0.2; col.rotation.y = sx * -0.55;   // stand collar, up
      P(g, jacket, B(0.1, 0.09, 0.025), sx * 0.15, 1.1, 0.16).rotation.y = sx * -0.3;      // the hip pocket
      P(g, jacket, B(0.104, 0.03, 0.03), sx * 0.15, 1.15, 0.165).rotation.y = sx * -0.3;   // its flap
    }
    P(g, jacket, opGeo('bcback', () => new THREE.CylinderGeometry(0.205, 0.215, 0.5, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76)), 0, 1.3, 0).scale.set(1.08, 1, 0.9);   // its back
    P(g, jacket, opGeo('bccollarb', () => new THREE.TorusGeometry(0.1, 0.03, 8, 18, Math.PI)), 0, 1.585, -0.01, -Math.PI / 2 + 0.1);
    P(g, jacket, opGeo('bchem', () => new THREE.CylinderGeometry(0.212, 0.22, 0.08, 20, 1, true)), 0, 1.03, 0).scale.set(1.08, 1, 0.86);
    /* the chest rig: harness straps over the shoulders, a band, three pouches with flaps */
    for (const sx of [-1, 1]){
      P(g, black, B(0.035, 0.3, 0.012), sx * 0.07, 1.46, 0.168).rotation.z = sx * 0.12;
      P(g, black, RB(0.035, 0.03, 0.3, 0.008), sx * 0.09, 1.56, 0);
      P(g, black, B(0.035, 0.3, 0.012), sx * 0.08, 1.4, -0.175);
      P(g, metal, B(0.02, 0.015, 0.008), sx * 0.075, 1.46, 0.176);
    }
    P(g, black, B(0.3, 0.035, 0.012), 0, 1.3, -0.182);                                      // the back strap
    for (let i = -1; i <= 1; i++){
      P(g, black, RB(0.058, 0.1, 0.045, 0.01), i * 0.062, 1.27, 0.19);
      P(g, black, RB(0.06, 0.03, 0.048, 0.008), i * 0.062, 1.315, 0.192);
      P(g, metal, B(0.014, 0.012, 0.004), i * 0.062, 1.3, 0.216);
    }
    /* the ID badge on its lanyard: HAAVK, his cover */
    for (const sx of [-1, 1]){ const s = P(g, black, B(0.006, 0.17, 0.004), sx * 0.03, 1.49, 0.172); s.rotation.z = sx * -0.18; }
    P(g, metal, B(0.012, 0.016, 0.006), 0, 1.4, 0.176);
    P(g, white, B(0.05, 0.07, 0.004), 0, 1.36, 0.178); P(g, blue, B(0.05, 0.014, 0.005), 0, 1.385, 0.179);
    P(g, opMat('bc_photo', 0x5a4f4a, 0.0, 0.8), B(0.016, 0.02, 0.005), 0, 1.355, 0.179);
    /* two smoke canisters on the belt at his left side, each in a loop with its lever showing */
    { const can = opMat('bc_can', 0x3c4249, 0.35, 0.55), wb = opMat('bc_canband', 0xd4d8dc, 0.05, 0.6);
      for (const [x, z] of [[-0.186, 0.062], [-0.204, -0.012]]){
        P(g, can, C(0.026, 0.026, 0.105), x, 0.968, z); P(g, wb, C(0.0268, 0.0268, 0.012), x, 0.998, z);
        P(g, black, C(0.0285, 0.0285, 0.026), x, 0.955, z); P(g, metal, C(0.010, 0.012, 0.022), x, 1.031, z);
        P(g, metal, B(0.010, 0.066, 0.005), x - 0.027, 1.006, z); P(g, metal, opGeo('bcring', () => new THREE.TorusGeometry(0.011, 0.002, 5, 14)), x + 0.012, 1.036, z + 0.012);
      } }
    /* the belt's buckle */
    P(g, metal, RB(0.06, 0.036, 0.016, 0.005), 0, 1.01, 0.14);
    /* the radio pack on his back: the set, an antenna, a coiled cable up to the collar */
    P(g, black, RB(0.15, 0.2, 0.06, 0.012), 0, 1.38, -0.215);
    P(g, metal, B(0.1, 0.014, 0.004), 0, 1.44, -0.247); P(g, opMat('bc_led', 0x101010, 0.2, 0.4, { emissive: new THREE.Color(0x40ff60), emissiveIntensity: 1.2 }), S(0.006), 0.05, 1.45, -0.247);
    P(g, black, C(0.008, 0.008, 0.06), 0.05, 1.5, -0.215); P(g, black, C(0.003, 0.004, 0.3), 0.05, 1.67, -0.215);
    for (let i = 0; i < 7; i++) P(g, black, opGeo('bccoil', () => new THREE.TorusGeometry(0.014, 0.0035, 4, 10)), -0.055 + i * 0.002, 1.47 + i * 0.016, -0.215 + i * 0.022, Math.PI / 2 - 0.6);
  } else if (L === 'garnier') {
    gaKit = { P, B, RB, C, S, cap, M: garnMats(cloth, worn), acc, rubber, metalB, legs, dark, webbing }; hand = gaKit.M.glove;
    garnierBody(g, gaKit);
  } else if (L === 'mamba') {
    const satin = opMat('mm_durag', 0x131418, 0.15, 0.30), knit = opMat('mm_knit', 0x4b4d50, 0.0, 0.97, Object.assign({ side: THREE.DoubleSide }, cloth)),
          chain = opMat('mm_chain', 0xb9bdc3, 0.95, 0.26), white = opMat('mm_eye', 0xc9c4ba, 0.0, 0.4), iris = opMat('mm_iris', 0x140b07, 0.0, 0.25),
          shade = opMat('mm_shade', 0x21130d, 0.0, 0.7), can = opMat('mm_can', 0x4a4f48, 0.45, 0.5), canD = opMat('mm_cand', 0x1b1d1c, 0.4, 0.5), band = opMat('mm_band', 0xa9c07a, 0.1, 0.6);
    /* where the front of his chest is at (x, y): the trunk's own rings, above */
    const RG = [[1.0, 0.163, 0.115, 0], [1.10, 0.16, 0.112, 0.002], [1.20, 0.175, 0.12, 0.006], [1.30, 0.202, 0.132, 0.01], [1.40, 0.228, 0.146, 0.012], [1.48, 0.236, 0.145, 0.008], [1.53, 0.226, 0.135, 0], [1.565, 0.175, 0.112, -0.006], [1.59, 0.105, 0.085, -0.002]];
    const front = (x, y) => { let i = 0; while (i < RG.length - 2 && y > RG[i + 1][0]) i++; const a = RG[i], b = RG[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))), m = j => a[j] + (b[j] - a[j]) * k;
      return m(3) + m(2) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / m(1)), 2.4)), 1 / 2.4); };
    /* the muscle: chest, a six-pack, obliques, collar bones, shoulder blades, the line down the middle */
    const mus = (x, y, r, sx, sy, sz, rz) => { const o = P(g, suit, S(r), x, y, front(x, y) - r * sz * 0.55, 0, rz || 0); o.scale.set(sx, sy, sz); return o; };
    for (const s of [-1, 1]){
      mus(s * 0.083, 1.415, 0.075, 1.12, 0.78, 0.42, s * 0.18);
      for (let i = 0; i < 3; i++) mus(s * 0.034, 1.285 - i * 0.062, 0.034, 0.92, 0.80, 0.44, 0);
      for (let i = 0; i < 3; i++) mus(s * (0.128 - i * 0.012), 1.285 - i * 0.055, 0.034, 0.62, 1.1, 0.4, s * -0.55);
      const cb = P(g, suit, opGeo('mmcollar', () => opLimbGeo(0.011, 0.009, 0.13, 0.2, 0.4)), s * 0.03, 1.545, front(s * 0.05, 1.54) - 0.004, 0, s * 1.38); cb.rotation.y = s * 0.12;
      const sb = P(g, suit, S(0.09), s * 0.095, 1.425, -0.108); sb.scale.set(1.0, 1.2, 0.30);
      const tz = P(g, suit, S(0.07), s * 0.150, 1.535, -0.012); tz.scale.set(1.75, 0.58, 0.95); tz.rotation.z = s * -0.30;   // neck to shoulder, one slope
      P(g, shade, S(0.0075), s * 0.105, 1.378, front(0.105, 1.378) + 0.010).scale.set(1, 0.9, 0.4);
    }
    P(g, shade, S(0.0075), 0, 1.115, front(0, 1.115)).scale.set(0.8, 1.2, 0.35);                      // the navel
    /* the head: ears, eyes and brows between the durag and the scarf */
    P(g, suit, S(0.112), 0, 1.69, 0.012).scale.set(0.93, 1.1, 1.0);
    for (const s of [-1, 1]){
      P(g, suit, S(0.026), s * 0.106, 1.695, -0.004).scale.set(0.42, 1.15, 0.75); P(g, shade, S(0.012), s * 0.114, 1.695, 0.002).scale.set(0.4, 1.2, 0.8);
      const e = P(g, white, S(0.0135), s * 0.037, 1.722, 0.107); e.scale.set(1.2, 0.55, 0.5); P(g, iris, S(0.0068), s * 0.036, 1.722, 0.1135).scale.set(1, 1, 0.5);
      P(g, suit, RB(0.036, 0.008, 0.012, 0.003), s * 0.037, 1.7315, 0.108).rotation.z = s * -0.08;    // the lid, half down
      P(g, iris, RB(0.040, 0.0075, 0.010, 0.003), s * 0.039, 1.744, 0.107).rotation.z = s * -0.12;
    }
    P(g, suit, S(0.017), 0, 1.704, 0.122).scale.set(0.75, 1.2, 0.7);                                   // the bridge of the nose
    /* the durag: a satin cap with a centre seam, its band round the brow, the knot and tails behind */
    P(g, satin, opGeo('mmdurag', () => new THREE.SphereGeometry(0.1085, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.47)), 0, 1.733, 0.006).scale.set(1.0, 0.98, 1.10);
    P(g, satin, opGeo('mmseam', () => new THREE.TorusGeometry(0.109, 0.0020, 4, 22, Math.PI)), 0, 1.733, 0.006, 0, 0).rotation.y = Math.PI / 2;
    P(g, satin, opGeo('mmband', () => opLoftGeo([[1.737, 0.105, 0.115, 0.007], [1.742, 0.1105, 0.1205, 0.007], [1.764, 0.1095, 0.1195, 0.006], [1.768, 0.106, 0.116, 0.006]], 24)), 0, 0, 0);
    P(g, satin, S(0.018), 0, 1.742, -0.117).scale.set(1.2, 0.8, 0.7);
    for (const s of [-1, 1]) P(g, satin, RB(0.030, 0.17, 0.006, 0.003), s * 0.016, 1.655, -0.125, 0.06, s * 0.10);
    /* the scarf: up over the nose, bunched in folds round the neck */
    P(g, knit, opGeo('mmscarf', () => opLoftGeo([[1.535, 0.098, 0.092, 0.012], [1.552, 0.122, 0.116, 0.014], [1.578, 0.126, 0.122, 0.014], [1.598, 0.112, 0.110, 0.012], [1.622, 0.110, 0.114, 0.012], [1.655, 0.110, 0.122, 0.012], [1.690, 0.110, 0.127, 0.010], [1.706, 0.108, 0.125, 0.008], [1.708, 0.100, 0.112, 0.008]], 26)), 0, 0, 0);
    for (const [y, rx, rz, tx, tz, r] of [[1.562, 0.118, 0.114, 0.10, 0.05, 0.013], [1.588, 0.112, 0.110, -0.08, -0.07, 0.012], [1.612, 0.106, 0.110, 0.12, 0.06, 0.009], [1.640, 0.106, 0.115, -0.05, 0.08, 0.007], [1.668, 0.107, 0.121, 0.06, -0.05, 0.006], [1.698, 0.106, 0.122, 0.0, 0.0, 0.0055]]){
      const f = P(g, knit, opGeo('mmfold' + y, () => { const o = new THREE.TorusGeometry(1, r / rx, 5, 22); o.rotateX(Math.PI / 2); o.scale(rx, rx, rz); return o; }), 0, y, 0.011, tx, tz); f.castShadow = false; }
    /* the chains: real links, each turned a quarter from the last, lying on the chest */
    const hung = (low, wide, n, R, r, long) => { const link = opGeo('mmlink' + R + long, () => { const o = new THREE.TorusGeometry(R, r, 4, 8); o.scale(1, long, 1); return o; }), up = new THREE.Vector3(0, 1, 0), at = u => { const a = Math.abs(u), x = Math.sign(u) * wide * Math.pow(a, 0.75), y = low + (1.556 - low) * Math.pow(a, 1.7); return new THREE.Vector3(x, y, Math.max(front(x, y), 0.085) + 0.013); };
      for (let i = 0; i < n; i++){ const u = -1 + (i + 0.5) / n * 2, o = P(g, chain, link, 0, 0, 0); o.position.copy(at(u)); o.quaternion.setFromUnitVectors(up, at(u + 0.02).sub(at(u - 0.02)).normalize()); o.rotateY(i % 2 ? 0.95 : -0.55); } };
    hung(1.468, 0.080, 26, 0.0062, 0.0021, 1.25);
    hung(1.405, 0.092, 24, 0.0098, 0.0026, 1.5);
    hung(1.372, 0.098, 26, 0.0098, 0.0026, 1.5);
    hung(1.338, 0.104, 28, 0.0098, 0.0026, 1.5);
    /* the pendant: a shackle and a big carabiner with its gate */
    { const z = front(0, 1.30) + 0.016;
      P(g, chain, opGeo('mmshackle', () => { const o = new THREE.TorusGeometry(0.0155, 0.0042, 7, 18); o.scale(1, 1.25, 1); return o; }), 0, 1.322, z);
      P(g, chain, C(0.0062, 0.0062, 0.030), 0, 1.304, z + 0.001, 0, Math.PI / 2);
      P(g, chain, opGeo('mmbiner', () => { const c = new THREE.CatmullRomCurve3([[0, 0.044], [0.013, 0.034], [0.017, 0.0], [0.021, -0.028], [0.012, -0.046], [-0.006, -0.048], [-0.019, -0.034], [-0.017, 0.0], [-0.012, 0.034]].map(p => new THREE.Vector3(p[0], p[1], 0)), true); return new THREE.TubeGeometry(c, 28, 0.0046, 6, true); }), 0, 1.262, front(0, 1.26) + 0.014);
      P(g, chain, C(0.0062, 0.0062, 0.026), 0.0175, 1.262, front(0, 1.26) + 0.014); }
    /* the belt's D-rings; three smoke canisters on his right hip (his G), slung from a carabiner */
    for (const s of [-1, 1]) P(g, chain, opGeo('mmdring', () => new THREE.TorusGeometry(0.014, 0.003, 6, 14)), s * 0.030, 1.008, 0.137);
    P(g, webbing, RB(0.030, 0.075, 0.010, 0.004), -0.128, 0.975, 0.105).rotation.y = -0.7;
    P(g, chain, opGeo('mmhook', () => { const o = new THREE.TorusGeometry(0.013, 0.003, 6, 16); o.scale(1, 1.6, 1); return o; }), -0.137, 0.945, 0.118).rotation.y = -0.7;
    for (const [x, y, z, m] of [[-0.196, 0.945, -0.005, canD], [-0.176, 0.868, 0.070, can], [-0.122, 0.860, 0.122, can]]){
      P(g, m, C(0.0265, 0.0265, 0.098), x, y, z); P(g, band, C(0.0270, 0.0270, 0.012), x, y - 0.018, z);
      for (const e of [-0.047, 0.047]) P(g, dark, C(0.0278, 0.0278, 0.007), x, y + e, z);
      P(g, chain, C(0.010, 0.012, 0.022), x, y + 0.060, z); P(g, chain, RB(0.010, 0.060, 0.004, 0.0015), x + 0.012, y + 0.044, z + 0.026);
      P(g, webbing, RB(0.012, 0.10, 0.006, 0.002), x * 0.94, y + 0.095, z * 0.95);
    }
  } else if (L === 'sineva') {
    /* 深蓝: a very big man in a padded navy suit (Jack's two pictures) */
    const olive = SVM.olive(), oliveD = SVM.oliveD(), steel = SVM.steel(), silver = SVM.silver(), glow = SVM.glow(), glass = SVM.glass(), skin = SVM.skin(),
          strap = opMat('sv_strap', 0x2f3222, 0.0, 0.92, cloth), knit = opMat('sv_knit', 0x141a2c, 0.0, 0.97, cloth), pipe = opMat('sv_pipe', 0x23262a, 0.1, 0.75), white = opMat('mm_eye', 0xc9c4ba, 0.0, 0.4),
          iris = opMat('sv_iris', 0x3f74a8, 0.1, 0.25), brow = opMat('sv_brow', 0x2a1c12, 0.0, 0.9), shell = opMat('sv_shell', 0x3f4530, 0.18, 0.52, Object.assign({ side: THREE.DoubleSide }, worn)), brass = opMat('sv_brass', 0xb08a3a, 0.8, 0.35), edge = opMat('sv_edge', 0x0a2038, 0.2, 0.3, { emissive: new THREE.Color(0x3fa0ff), emissiveIntensity: 1.3 });
    const Q = (m, geo, x, y, z, rx, ry, rz) => { const o = P(g, m, geo, x, y, z, rx, rz); if (ry) o.rotation.y = ry; return o; };
    /* the padded suit over the trunk, quilted at the waist */
    P(g, suit, opGeo('svtrunk', () => opLoftGeo([[0.93, 0.176, 0.130, 0], [1.02, 0.182, 0.136, 0], [1.12, 0.190, 0.140, 0.002], [1.22, 0.205, 0.146, 0.005], [1.32, 0.226, 0.153, 0.008], [1.42, 0.248, 0.160, 0.008], [1.49, 0.252, 0.156, 0.004], [1.54, 0.232, 0.144, 0], [1.58, 0.172, 0.124, 0], [1.61, 0.110, 0.100, 0]], 30, 2.5)), 0, 0, 0);
    /* the plate carrier: a shaped front plate, its bound edge, the cummerbund with olive webbing, the back plate */
    Q(pipe, RL(0.335, 0.300, 0.030, 0.012, 0.9), 0, 1.385, 0.160, -0.05); Q(suit, RL(0.315, 0.280, 0.036, 0.014, 0.9), 0, 1.385, 0.166, -0.05); Q(pipe, RL(0.33, 0.35, 0.03, 0.012, -0.9), 0, 1.38, -0.158, 0.04);
    for (const s of [-1, 1]){ Q(suit, RL(0.05, 0.20, 0.24, 0.014), s * 0.222, 1.27, 0); for (let i = 0; i < 3; i++) Q(strap, RL(0.054, 0.024, 0.236, 0.006), s * 0.223, 1.205 + i * 0.058, 0);
      Q(strap, RL(0.066, 0.040, 0.30, 0.014), s * 0.132, 1.572, -0.010, 0, 0, s * -0.22); for (const z of [-0.06, 0.0, 0.06]) Q(oliveD, RL(0.070, 0.044, 0.010, 0.004), s * 0.132, 1.574, z, 0, 0, s * -0.22);   // the shoulder straps, ribbed
      Q(strap, RL(0.046, 0.105, 0.016, 0.005), s * 0.122, 1.525, 0.166, -0.22, 0, s * 0.10); Q(metalB, RL(0.052, 0.030, 0.014, 0.004), s * 0.119, 1.490, 0.182, -0.15, 0, s * 0.10); Q(rubber, RL(0.030, 0.012, 0.018, 0.003), s * 0.119, 1.490, 0.184, -0.15); }
    for (let i = 0; i < 3; i++) Q(strap, RL(0.062, 0.020, 0.008, 0.003), -0.098, 1.452 - i * 0.034, 0.186, -0.04, -0.18);                   // molle by the module
    /* the chest module he punches: a square case, a dark dial, ten blue lights, the silver shield */
    { const m = new THREE.Group(); m.position.set(0, 1.412, 0.197); m.rotation.x = -0.05; g.add(m); const A = (mat, geo, x, y, z, rx, rz) => P(m, mat, geo, x, y, z, rx, rz);
      A(oliveD, RL(0.122, 0.122, 0.030, 0.012), 0, 0, -0.004); A(olive, RL(0.114, 0.114, 0.034, 0.012), 0, 0, 0); A(dark, opGeo('svdial', () => new THREE.CylinderGeometry(0.047, 0.049, 0.010, 32)), 0, 0, 0.018, Math.PI / 2); A(SVM.dark(), opGeo('svbtn', () => new THREE.CylinderGeometry(0.032, 0.034, 0.010, 28)), 0, 0, 0.023, Math.PI / 2);
      A(silver, svEmblem(), 0, 0, 0.028).scale.set(0.038, 0.040, 0.020);
      for (let i = 0; i < 10; i++){ const a = i / 10 * Math.PI * 2; A(glow, S(0.0030), Math.sin(a) * 0.0405, Math.cos(a) * 0.0405, 0.0235); }
      for (const x of [-1, 1]) for (const y of [-1, 1]) A(silver, C(0.0040, 0.0040, 0.004), x * 0.047, y * 0.047, 0.018, Math.PI / 2); A(acc, RL(0.034, 0.005, 0.006, 0.002), 0, -0.0535, 0.016); }
    /* the harmonica in its pocket, on his left (+x) */
    Q(suit, RL(0.056, 0.062, 0.026, 0.008), 0.098, 1.392, 0.186, -0.04, 0.2); Q(pipe, RL(0.058, 0.007, 0.028, 0.003), 0.098, 1.421, 0.186, -0.04, 0.2);
    { const h = new THREE.Group(); h.position.set(0.102, 1.440, 0.187); h.rotation.set(-0.04, 0.2, -0.22); g.add(h); P(h, silver, RL(0.025, 0.078, 0.007, 0.003), 0, 0, 0.005); P(h, silver, RL(0.025, 0.078, 0.007, 0.003), 0, 0, -0.005); P(h, brass, RL(0.027, 0.080, 0.005, 0.002), 0.001, 0, 0); for (let i = 0; i < 6; i++) P(h, dark, RL(0.004, 0.006, 0.004, 0.001), 0.0135, -0.004 + i * 0.008 , 0); }
    /* six magazine pouches round the belly */
    Q(strap, opGeo('svband', () => opLoftGeo([[1.225, 0.217, 0.160, 0.006], [1.262, 0.220, 0.163, 0.006]], 30, 2.5)), 0, 0, 0);
    for (let i = 0; i < 6; i++){ const a = (i - 2.5) * 0.44, x = Math.sin(a) * 0.205, z = Math.pow(Math.cos(a), 0.55) * 0.172; const p = new THREE.Group(); p.position.set(x, 1.190, z + 0.014); p.rotation.y = a * 0.85; g.add(p);
      P(p, strap, RL(0.078, 0.150, 0.044, 0.012), 0, -0.010, 0); P(p, olive, RL(0.052, 0.090, 0.050, 0.010), 0, 0.022, 0); P(p, strap, RL(0.074, 0.026, 0.050, 0.009), 0, 0.058, 0); P(p, oliveD, RL(0.018, 0.022, 0.054, 0.004), 0, -0.030, 0); }
    /* belt and groin flap */
    Q(strap, opGeo('svbelt', () => opLoftGeo([[1.015, 0.188, 0.142, 0], [1.058, 0.189, 0.143, 0]], 28, 2.4)), 0, 0, 0); Q(metalB, RL(0.056, 0.036, 0.014, 0.005), 0, 1.037, 0.146);
    { const s = new THREE.Shape(); s.moveTo(-0.085, 0.09); s.lineTo(0.085, 0.09); s.lineTo(0.074, -0.03); s.lineTo(0.036, -0.10); s.lineTo(-0.036, -0.10); s.lineTo(-0.074, -0.03); s.lineTo(-0.085, 0.09);
      const geo = (k, bv) => opGeo('svflap' + k, () => new THREE.ExtrudeGeometry(s, { depth: 0.010, bevelEnabled: true, bevelThickness: 0.004, bevelSize: bv, bevelSegments: 2 }));
      Q(pipe, geo(1, 0.008), 0, 0.925, 0.138, 0.05); Q(suit, geo(0, 0.002), 0, 0.925, 0.143, 0.05); Q(strap, RL(0.140, 0.020, 0.008, 0.003), 0, 0.990, 0.159, 0.05); Q(strap, RL(0.112, 0.020, 0.008, 0.003), 0, 0.940, 0.157, 0.05); }
    /* the collar: high, padded, open in front with a folded flap */
    Q(suit, opGeo('svcollar', () => opLoftGeo([[-0.050, 0.150, 0.138, 0.0], [-0.020, 0.164, 0.156, 0.0], [0.015, 0.160, 0.156, 0.000], [0.038, 0.153, 0.150, -0.002], [0.046, 0.144, 0.141, -0.002], [0.036, 0.133, 0.130, 0], [-0.020, 0.112, 0.110, 0]], 28)), 0, 1.590, 0.002, 0.30);
    Q(suit, RL(0.176, 0.070, 0.026, 0.012, 1.6), 0, 1.545, 0.158, -0.10); Q(pipe, RL(0.180, 0.007, 0.028, 0.003, 1.6), 0, 1.579, 0.155, -0.10);
    /* the head: knit balaclava, the eyes in its window */
    P(g, knit, S(0.112), 0, 1.69, 0.008).scale.set(0.95, 1.12, 1.02); Q(knit, RL(0.110, 0.080, 0.050, 0.022, 3), 0, 1.655, 0.092); P(g, knit, S(0.018), 0, 1.683, 0.112).scale.set(0.8, 1.1, 0.7);
    P(g, skin, opGeo('svface', () => new THREE.SphereGeometry(0.1135, 20, 6, Math.PI * 0.24, Math.PI * 0.52, Math.PI * 0.405, Math.PI * 0.125)), 0, 1.700, 0.010); P(g, skin, S(0.014), 0, 1.708, 0.119).scale.set(0.75, 1.3, 0.7);
    for (const s of [-1, 1]){ P(g, white, S(0.0125), s * 0.036, 1.715, 0.110).scale.set(1.25, 0.55, 0.5); P(g, iris, S(0.0060), s * 0.035, 1.715, 0.1160).scale.set(1, 1, 0.5); P(g, rubber, S(0.0028), s * 0.035, 1.715, 0.1188);
      Q(skin, RL(0.036, 0.007, 0.012, 0.003), s * 0.037, 1.7235, 0.112, 0, s * 0.25, s * 0.10); Q(brow, RL(0.040, 0.0075, 0.008, 0.003), s * 0.037, 1.7335, 0.1165, 0, s * 0.28, s * 0.16); }
    /* the helmet: a dome, the sides and back wrapped down round the ears, panel lines */
    P(g, shell, opGeo('svdome', () => opLoftGeo([[1.738, 0.139, 0.153, 0], [1.745, 0.143, 0.157, 0], [1.775, 0.142, 0.156, -0.002], [1.805, 0.134, 0.147, -0.004], [1.835, 0.117, 0.129, -0.006], [1.860, 0.088, 0.098, -0.008], [1.876, 0.048, 0.054, -0.009], [1.881, 0.004, 0.004, -0.009]], 32)), 0, 0, 0);
    P(g, shell, opGeo('svside', () => { const o = new THREE.CylinderGeometry(0.1425, 0.128, 0.130, 30, 2, true, 0.86, Math.PI * 2 - 1.72); o.scale(1, 1, 1.095); return o; }), 0, 1.677, 0);
    Q(oliveD, RL(0.180, 0.014, 0.030, 0.006, 2.2), 0, 1.744, 0.142); Q(oliveD, RL(0.150, 0.045, 0.022, 0.010, -2.2), 0, 1.632, -0.136, 0.12);
    for (const s of [-1, 1]) Q(oliveD, opGeo('svline', () => { const o = new THREE.TorusGeometry(0.149, 0.0016, 4, 26, Math.PI * 0.86); o.rotateY(Math.PI / 2); return o; }), s * 0.048, 1.730, -0.004, -0.22).scale.set(1, 0.98, 1);
    { const m = new THREE.Group(); m.position.set(0, 1.792, 0.146); m.rotation.x = -0.34; g.add(m);                        // the night-vision mount
      P(m, oliveD, RL(0.062, 0.050, 0.014, 0.006), 0, 0, 0); P(m, dark, RL(0.030, 0.030, 0.012, 0.004), 0, 0.002, 0.006); for (const s of [-1, 1]){ P(m, oliveD, RL(0.026, 0.016, 0.012, 0.004), s * 0.036, 0.012, -0.004, 0, s * -0.6); P(m, silver, C(0.0034, 0.0034, 0.004), s * 0.042, 0.016, 0.004, Math.PI / 2); } }
    Q(dark, RL(0.040, 0.016, 0.010, 0.003), 0.058, 1.757, 0.144, -0.1, 0.4); Q(glow, S(0.0052), 0.050, 1.758, 0.153); Q(glow, S(0.0032), -0.046, 1.756, 0.153);
    /* each side: the rail with its ribs and cables, the visor's pivot, a six-sided ear cup, the jaw guard down to the chin */
    const hex = opGeo('svhex', () => { const o = new THREE.CylinderGeometry(0.040, 0.046, 0.030, 6); o.rotateZ(Math.PI / 2); return o; });
    for (const s of [-1, 1]){
      Q(dark, RL(0.018, 0.026, 0.110, 0.006), s * 0.145, 1.752, -0.036, 0.06); for (let i = 0; i < 6; i++) Q(rubber, RL(0.022, 0.018, 0.005, 0.002), s * 0.146, 1.754, -0.006 - i * 0.012, 0.06); Q(dark, RL(0.022, 0.034, 0.038, 0.007), s * 0.142, 1.758, -0.098);
      Q(dark, C(0.019, 0.019, 0.022), s * 0.148, 1.752, 0.030, 0, 0, Math.PI / 2); Q(silver, C(0.008, 0.008, 0.026), s * 0.149, 1.752, 0.030, 0, 0, Math.PI / 2);
      Q(shell, hex, s * 0.150, 1.690, -0.008, 0.26).scale.set(s, 1.02, 1.0); Q(oliveD, RL(0.012, 0.034, 0.038, 0.005), s * 0.165, 1.692, -0.008, 0.26); for (let i = 0; i < 3; i++) Q(dark, RL(0.008, 0.004, 0.024, 0.001), s * 0.170, 1.684 + i * 0.008, -0.008, 0.26);
      Q(dark, C(0.017, 0.017, 0.022), s * 0.150, 1.655, 0.020, 0, 0, Math.PI / 2);
      for (const k of [0, 1]) Q(rubber, opGeo('svwire' + k, () => { const o = new THREE.TorusGeometry(0.036 - k * 0.010, 0.0036, 5, 14, Math.PI); o.rotateY(Math.PI / 2); return o; }), s * 0.140, 1.715, -0.088, 1.5);
      Q(shell, RL(0.024, 0.052, 0.094, 0.009), s * 0.116, 1.628, 0.062, 0.38, s * -0.42); Q(oliveD, RL(0.010, 0.028, 0.048, 0.004), s * 0.129, 1.632, 0.064, 0.38, s * -0.42); for (let i = 0; i < 4; i++) Q(dark, RL(0.008, 0.018, 0.004, 0.001), s * 0.1335 - s * i * 0.0045, 1.636 - i * 0.004, 0.050 + i * 0.010, 0.38, s * -0.42);
      Q(shell, RL(0.056, 0.040, 0.024, 0.009), s * 0.064, 1.603, 0.128, 0.12, s * 0.75, s * -0.12); for (let i = 0; i < 3; i++) Q(dark, RL(0.024, 0.004, 0.006, 0.001), s * 0.069, 1.594 + i * 0.008, 0.138, 0.12, s * 0.75); }
    Q(shell, RL(0.062, 0.048, 0.030, 0.011), 0, 1.592, 0.150, 0.14); Q(oliveD, RL(0.036, 0.020, 0.012, 0.004), 0, 1.602, 0.165, 0.14); for (let i = 0; i < 3; i++) Q(dark, RL(0.030, 0.0036, 0.008, 0.001), 0, 1.578 + i * 0.007, 0.164, 0.14);
    /* the visor, pushed up on its dark hoop: clear, its lower edge lit blue */
    Q(dark, opGeo('svhoop', () => { const o = new THREE.TorusGeometry(0.150, 0.0085, 6, 32, Math.PI); o.scale(1, 0.92, 1.4); return o; }), 0, 1.752, 0.030, 0.12);
    P(g, glass, opGeo('svvisor', () => new THREE.SphereGeometry(0.182, 26, 8, Math.PI * 0.13, Math.PI * 0.74, Math.PI * 0.25, Math.PI * 0.21)), 0, 1.752, 0.006, 0.02);
    P(g, edge, opGeo('svvedge', () => { const o = new THREE.TorusGeometry(0.1805, 0.0022, 5, 40, Math.PI * 0.74); o.rotateX(Math.PI / 2); o.rotateY(-Math.PI * 0.13); return o; }), 0, 1.775, 0.006, 0.02);
    for (const s of [-1, 1]) Q(edge, RL(0.003, 0.082, 0.003, 0.001), s * 0.153, 1.808, 0.066, -0.50, 0, s * 0.34);
    /* the back: a plate with an olive frame, two panels, two canisters with bands, a hose */
    Q(oliveD, RL(0.290, 0.370, 0.022, 0.014), 0, 1.36, -0.182, 0.03); Q(steel, RL(0.250, 0.330, 0.034, 0.014), 0, 1.355, -0.190, 0.03); Q(steel, RL(0.092, 0.096, 0.016, 0.008), 0.056, 1.445, -0.210, 0.03); Q(steel, RL(0.092, 0.120, 0.016, 0.008), 0.056, 1.275, -0.207, 0.03); Q(olive, RL(0.290, 0.030, 0.034, 0.010), 0, 1.540, -0.186, 0.03);
    for (const [x, h] of [[-0.082, 0.26], [0.0, 0.20]]){ Q(olive, opGeo('svcan' + h, () => new THREE.LatheGeometry([[0.001, h / 2], [0.028, h / 2 - 0.004], [0.037, h / 2 - 0.018], [0.037, -h / 2 + 0.018], [0.028, -h / 2 + 0.004], [0.001, -h / 2]].map(p => new THREE.Vector2(p[0], -p[1])), 20)), x, 1.39, -0.243).material.side = THREE.DoubleSide;
      for (const y of [-0.075, 0.065]) Q(dark, C(0.040, 0.040, 0.020), x, 1.39 + y, -0.243); Q(dark, C(0.014, 0.017, 0.024), x, 1.39 + h / 2 + 0.008, -0.243); }
    Q(rubber, opGeo('svhose', () => { const o = new THREE.TorusGeometry(0.045, 0.0075, 6, 18, Math.PI); return o; }), -0.040, 1.265, -0.243, 0, 0, Math.PI); Q(dark, opGeo('svbar', () => new THREE.TorusGeometry(0.075, 0.007, 6, 18, Math.PI)), -0.040, 1.505, -0.243);
    for (const s of [-1, 1]) for (const y of [1.28, 1.46]) Q(dark, RL(0.018, 0.050, 0.030, 0.006), s * 0.146, y, -0.176);
    hand = oliveD;
  } else if (L === 'warden') {
    const skin = opMat('wd_skin', 0x8f6a56, 0.0, 0.62), stub = opMat('wd_stub', 0x775545, 0.0, 0.85), stub2 = opMat('wd_stub2', 0x835f4d, 0.0, 0.8), line = opMat('wd_line', 0x5d3f34, 0.0, 0.9), lip = opMat('wd_lip', 0x74463c, 0.0, 0.7),
          hair = opMat('wd_hair', 0x1b1816, 0.15, 0.48, { side: THREE.DoubleSide }), grey = opMat('wd_grey', 0x55524e, 0.2, 0.45), white = opMat('wd_eye', 0xb9b3a8, 0.0, 0.4), iris = opMat('wd_iris', 0x1d130c, 0.0, 0.25),
          pack = opMat('wd_pack', 0x1c1814, 0.0, 0.92, cloth), patch = opMat('wd_patch', 0xffffff, 0.0, 0.85, { map: wdPatchTex() }), strapM = opMat('wd_strap', 0x17181a, 0.0, 0.9, cloth),
          collarM = opMat('wd_collar', K.suit, 0.0, 0.9, Object.assign({ side: THREE.DoubleSide }, cloth)), ribbed = opMat('wd_grip', 0x0d0d0e, 0.1, 0.6), ringM = opMat('wd_ring', 0x9a9ea4, 0.95, 0.22), mag = opMat('wd_mag', 0x26282c, 0.5, 0.45);
    hand = opMat('wd_glove', 0x4a0c12, 0.05, 0.45);                                          // dark red leather
    /* the head, lofted: a lean face, a long jaw, a high forehead */
    const HR = [[1.572, 0.022, 0.024, 0.062], [1.580, 0.044, 0.050, 0.046], [1.600, 0.064, 0.082, 0.026], [1.632, 0.079, 0.098, 0.013], [1.668, 0.0875, 0.106, 0.007], [1.705, 0.092, 0.110, 0.004], [1.745, 0.0935, 0.112, 0.000], [1.780, 0.086, 0.106, -0.003], [1.806, 0.066, 0.086, -0.005], [1.824, 0.036, 0.050, -0.006], [1.830, 0.006, 0.008, -0.006]];
    const hr = y => { let i = 0; while (i < HR.length - 2 && y > HR[i + 1][0]) i++; const a = HR[i], b = HR[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * k); };
    const face = (x, y) => { const [rx, rz, cz] = hr(y); return cz + rz * Math.sqrt(Math.max(0, 1 - Math.pow(x / rx, 2))); };   // the front of the face at (x, y)
    P(g, skin, opGeo('wdhead', () => opLoftGeo(HR, 30, 2.15)), 0, 0, 0);
    P(g, skin, opGeo('wdneck', () => opLoftGeo([[1.555, 0.067, 0.067, 0.003], [1.60, 0.061, 0.063, 0.006], [1.65, 0.060, 0.062, 0.008]], 18)), 0, 0, 0.005);
    P(g, stub, opGeo('wdstub', () => opLoftGeo([[1.575, 0.034, 0.038, 0.056], [1.582, 0.0485, 0.056, 0.0435], [1.600, 0.0655, 0.084, 0.0255], [1.624, 0.0775, 0.0975, 0.0155]], 30, 2.15)), 0, 0, 0);
    P(g, stub2, opGeo('wdstub2', () => opLoftGeo([[1.616, 0.0725, 0.0912, 0.0190], [1.624, 0.0768, 0.0962, 0.0155], [1.633, 0.0800, 0.0988, 0.0129]], 30, 2.15)), 0, 0, 0);   // thinner toward the cheeks
    for (const s of [-1, 1]){
      P(g, skin, S(0.024), s * 0.0945, 1.690, -0.008).scale.set(0.42, 1.25, 0.8); P(g, line, S(0.011), s * 0.1025, 1.690, -0.004).scale.set(0.35, 1.2, 0.8);   // ears
      P(g, white, S(0.0125), s * 0.034, 1.7105, face(0.034, 1.71) - 0.0045).scale.set(1.25, 0.55, 0.5); P(g, iris, S(0.0062), s * 0.034, 1.7105, face(0.034, 1.71) + 0.0005).scale.set(1, 1, 0.5);
      P(g, skin, RB(0.038, 0.009, 0.013, 0.004), s * 0.035, 1.7195, face(0.035, 1.72) - 0.001).rotation.z = s * 0.06;                        // the lid, heavy
      P(g, line, RB(0.030, 0.0035, 0.008, 0.0015), s * 0.034, 1.7015, face(0.034, 1.70) - 0.001).rotation.z = s * 0.10;                       // the line under the eye
      P(g, hair, RB(0.040, 0.0080, 0.010, 0.003), s * 0.037, 1.7330, face(0.037, 1.733) - 0.0005).rotation.z = s * 0.13;                     // brows
      P(g, line, RB(0.0035, 0.036, 0.006, 0.0015), s * 0.0325, 1.6490, face(0.0325, 1.649) - 0.001).rotation.z = s * 0.38;                     // nose to mouth
      { const o = P(g, hair, RB(0.008, 0.074, 0.025, 0.003), s * 0.0868, 1.690, 0.020); o.rotation.y = s * -0.25; }                              // long sideburns
    }
    P(g, skin, opGeo('wdnose', () => opLoftGeo([[1.658, 0.0145, 0.016, 0.118], [1.664, 0.0165, 0.021, 0.119], [1.674, 0.0125, 0.0185, 0.118], [1.694, 0.0085, 0.013, 0.115], [1.716, 0.0085, 0.010, 0.110], [1.728, 0.010, 0.006, 0.108]], 14)), 0, 0, 0);
    P(g, lip, RB(0.040, 0.0085, 0.010, 0.0035), 0, 1.6325, face(0, 1.632) - 0.0015); P(g, line, RB(0.044, 0.0022, 0.0105, 0.0008), 0, 1.6345, face(0, 1.634) - 0.001);   // a flat, shut mouth
    for (const [y, w] of [[1.752, 0.060], [1.762, 0.048]]) P(g, line, RB(w, 0.0016, 0.004, 0.0006, 3.2), 0, y, face(0, y) - 0.0008);   // the forehead's lines
    P(g, line, RB(0.002, 0.012, 0.004, 0.0008), -0.006, 1.734, face(0, 1.734) - 0.001);
    /* the hair: slicked back off a side part, over the ears, down to the collar; combed into the shell */
    P(g, hair, opGeo('wdhair', () => {
      const n = 96, rows = 12, pos = [], uv = [], idx = [], K2 = [[0, 1.772], [0.42, 1.778], [0.75, 1.766], [1.02, 1.742], [1.18, 1.716], [1.42, 1.712], [1.75, 1.700], [2.1, 1.640], [2.6, 1.612], [Math.PI, 1.606]];
      const low = a => { a = Math.abs(a); let i = 0; while (i < K2.length - 2 && a > K2[i + 1][0]) i++; const p = K2[i], q = K2[i + 1], k = (a - p[0]) / (q[0] - p[0]); return p[1] + (q[1] - p[1]) * k; };
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= n; j++){
        const a = (j / n * 2 - 1) * Math.PI, v = i / rows, y0 = low(a), y = y0 + (1.829 - y0) * Math.pow(v, 0.8), [rx, rz, cz] = hr(Math.min(1.826, Math.max(1.66, y)));
        const front = Math.max(0, Math.cos(a)), sweep = Math.max(0, Math.sin(a - 0.1));                                  // fuller over the brow, on the side it is combed to
        const comb = Math.sin(a * 30 + v * 5 * Math.sign(a + 0.45)) * 0.0011 + Math.sin(a * 13 + 1) * 0.0010, part = -0.006 * Math.exp(-Math.pow((a + 0.45) / 0.07, 2)) * Math.min(1, 2 - v * 1.2);
        const th = Math.min(1, v * 7 + 0.25) * (0.0085 + 0.007 * front * Math.sin(Math.PI * Math.min(1, v + 0.15)) + 0.004 * sweep * front) + comb + part;
        pos.push(Math.sin(a) * (rx + th), y + (v > 0.4 ? 0.0095 * (v - 0.4) / 0.6 : 0), cz + Math.cos(a) * (rz + th)); uv.push(j / n, v); }
      for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++){ const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx); o.computeVertexNormals(); return o; }), 0, 0, 0);
    /* locks lying back over it, some of them grey */
    for (const [x, m, l] of [[-0.052, hair, 1], [-0.034, grey, 0.9], [-0.012, hair, 1], [0.006, hair, 1], [0.022, grey, 1], [0.040, hair, 0.95], [0.056, hair, 0.85], [0.066, grey, 0.7]])
      P(g, m, opGeo('wdlock' + x, () => { const pts = []; for (let i = 0; i <= 6; i++){ const u = i / 6, z = 0.108 * Math.sqrt(1 - Math.pow(x / 0.088, 2)) - 0.004 - u * 0.150 * l, xx = x * (1 + 0.18 * u) + (x > -0.045 ? 0.010 * Math.sin(u * 3) : 0), k = Math.max(0, 1 - Math.pow(xx / 0.100, 2) - Math.pow((z + 0.004) / 0.124, 2)); pts.push(new THREE.Vector3(xx, 1.745 + 0.0965 * Math.pow(k, 0.46), z)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0030, 5, false); }), 0, 0, 0);
    /* the high collar standing open, its front edges turned out */
    P(g, collarM, opGeo('wdcollar', () => { const o = new THREE.CylinderGeometry(0.108, 0.124, 0.100, 26, 2, true, 0.62, Math.PI * 2 - 1.24); return o; }), 0, 1.600, -0.004).scale.set(1, 1, 0.98);
    P(g, collarM, opGeo('wdcollar2', () => new THREE.TorusGeometry(0.108, 0.0045, 6, 30, Math.PI * 2 - 1.24)), 0, 1.650, -0.004, Math.PI / 2).rotation.z = Math.PI / 2 + 0.62;
    for (const s of [-1, 1]){ const c = P(g, collarM, RB(0.058, 0.094, 0.009, 0.003), s * 0.090, 1.588, 0.094); c.rotation.set(-0.10, s * 0.95, s * -0.16); }
    P(g, strapM, RB(0.075, 0.050, 0.006, 0.002, -4), 0, 1.612, -0.128);                      // the velcro tab behind
    /* the front of the carrier: his patch, three mags standing in their pouches, pens */
    P(g, patch, opGeo('wdpatchg', () => new THREE.PlaneGeometry(0.112, 0.058)), 0.000, 1.443, 0.1802).rotation.x = -0.06;
    P(g, strapM, RB(0.120, 0.066, 0.005, 0.002), 0.000, 1.443, 0.1765).rotation.x = -0.06;
    for (const [i, rz] of [[-1, 0.10], [0, 0.10], [1, 0.12]]){ P(g, mag, RB(0.052, 0.050, 0.020, 0.004), i * 0.086 + 0.004, 1.350, 0.178, 0, rz); P(g, dark, RB(0.054, 0.010, 0.022, 0.003), i * 0.086 + 0.001, 1.374, 0.178, 0, rz); }
    for (let i = 0; i < 3; i++) P(g, i ? metalB : dark, C(0.0042, 0.0042, 0.080), 0.072 + i * 0.013, 1.310, 0.212);
    /* his right: a tall pouch with its flap. His left: the radio in its pouch */
    P(g, webbing, RB(0.062, 0.125, 0.060, 0.012), -0.165, 1.235, 0.135).rotation.y = -0.6; P(g, dark, RB(0.066, 0.046, 0.064, 0.010), -0.166, 1.285, 0.136).rotation.y = -0.6; P(g, metalB, RB(0.016, 0.020, 0.006, 0.002), -0.185, 1.258, 0.166).rotation.y = -0.6;
    P(g, webbing, RB(0.058, 0.090, 0.046, 0.010), 0.170, 1.225, 0.130).rotation.y = 0.6; P(g, ribbed, RB(0.046, 0.110, 0.032, 0.007), 0.170, 1.295, 0.130).rotation.y = 0.6;
    P(g, metalB, C(0.007, 0.007, 0.016), 0.160, 1.357, 0.138); P(g, ribbed, C(0.0045, 0.0060, 0.150), 0.183, 1.425, 0.120); P(g, strapM, RB(0.060, 0.012, 0.048, 0.004), 0.170, 1.268, 0.131).rotation.y = 0.6;
    /* two speaker mics: one clipped on the left strap, one on the chest, a coiled cord down to the radio */
    for (const [x, y, z, rx, k] of [[0.118, 1.552, 0.108, -0.75, 1.0], [0.078, 1.455, 0.188, -0.06, 0.85]]){
      const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.x = rx; m.rotation.z = -0.08; m.scale.setScalar(k); g.add(m);
      P(m, ribbed, RB(0.044, 0.064, 0.024, 0.008), 0, 0, 0); for (let i = 0; i < 5; i++) P(m, metalB, RB(0.028, 0.0026, 0.003, 0.001), 0, 0.016 - i * 0.0062, 0.0125);
      P(m, metalB, RB(0.014, 0.008, 0.010, 0.002), 0.010, 0.034, 0); P(m, ribbed, C(0.006, 0.006, 0.016), 0, -0.038, 0); }
    P(g, ribbed, opGeo('wdcoil', () => { const c = new THREE.CatmullRomCurve3([[0.116, 1.522, 0.142], [0.126, 1.470, 0.180], [0.146, 1.410, 0.178], [0.158, 1.362, 0.146]].map(p => new THREE.Vector3(p[0], p[1], p[2]))), pts = [];
      for (let i = 0; i <= 150; i++){ const u = i / 150, p = c.getPointAt(u), a = u * Math.PI * 2 * 15; pts.push(new THREE.Vector3(p.x + Math.cos(a) * 0.0055, p.y, p.z + Math.sin(a) * 0.0055)); }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 150, 0.0018, 4, false); }), 0, 0, 0);
    for (const s of [-1, 1]){ P(g, strapM, RB(0.084, 0.022, 0.150, 0.009), s * 0.12, 1.572, -0.015); P(g, strapM, RB(0.056, 0.085, 0.014, 0.004), s * 0.108, 1.520, 0.158).rotation.x = -0.42; }   // the shoulder pads and their pull straps
    /* the pack: small, brown-black, a flap with a buckle, webbing across it */
    P(g, pack, RB(0.185, 0.290, 0.085, 0.022), 0, 1.350, -0.215); P(g, pack, RB(0.150, 0.150, 0.040, 0.014), 0, 1.275, -0.262);
    P(g, pack, opGeo('wdflap', () => { const s = new THREE.Shape(); s.moveTo(-0.080, 0.070); s.lineTo(0.080, 0.070); s.lineTo(0.050, -0.070); s.lineTo(-0.050, -0.070); s.closePath(); const o = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }); o.rotateY(Math.PI); return o; }), 0, 1.425, -0.258, -0.05);
    P(g, strapM, RB(0.024, 0.130, 0.006, 0.002), 0, 1.350, -0.286); P(g, metalB, RB(0.034, 0.032, 0.012, 0.004), 0, 1.352, -0.291);
    for (let i = 0; i < 3; i++) P(g, strapM, RB(0.150, 0.013, 0.006, 0.002), 0, 1.232 + i * 0.030, -0.284);
    for (const s of [-1, 1]) P(g, strapM, RB(0.030, 0.150, 0.010, 0.004), s * 0.095, 1.500, -0.178).rotation.z = s * 0.25;
    /* the duty belt: two big pouches behind, the steel cuff ring at his right, the baton at his left */
    for (const s of [-1, 1]){ P(g, webbing, RB(0.075, 0.095, 0.046, 0.010), s * 0.108, 0.990, -0.138).rotation.y = s * -0.35; P(g, dark, RB(0.079, 0.040, 0.050, 0.009), s * 0.108, 1.022, -0.139).rotation.y = s * -0.35; }
    P(g, ringM, opGeo('wdring', () => new THREE.TorusGeometry(0.034, 0.0065, 10, 36)), -0.100, 0.985, 0.166, -0.10).rotation.y = -0.35;
    P(g, metalB, RB(0.016, 0.034, 0.014, 0.004), -0.100, 1.022, 0.158); P(g, ringM, S(0.0095), -0.066, 0.985, 0.179); for (let i = 0; i < 9; i++){ const a = i / 9 * Math.PI * 2; P(g, metalB, opGeo('wdrivets', () => new THREE.SphereGeometry(0.0026, 7, 5)), -0.100 + Math.cos(a) * 0.034 * 0.94, 0.985 + Math.sin(a) * 0.034, 0.1725 + Math.cos(a) * 0.012); }
    { const b = new THREE.Group(); b.position.set(0.222, 1.030, 0.055); b.rotation.set(-0.06, 0, 0.07); g.add(b);
      P(b, ribbed, C(0.0165, 0.0165, 0.175), 0, 0.030, 0); for (let i = 0; i < 9; i++) P(b, rubber, opGeo('wdrib', () => new THREE.TorusGeometry(0.0168, 0.0030, 5, 14)), 0, 0.100 - i * 0.0175, 0, Math.PI / 2);
      P(b, metalB, C(0.0200, 0.0200, 0.012), 0, -0.062, 0); P(b, ribbed, C(0.0145, 0.0135, 0.330), 0, -0.230, 0); P(b, ribbed, S(0.0145), 0, -0.395, 0); P(b, ribbed, S(0.0175), 0, 0.118, 0);
      P(b, metalB, opGeo('wdholder', () => new THREE.TorusGeometry(0.024, 0.0050, 6, 18)), -0.006, -0.022, 0, Math.PI / 2); }
  } else if (L === 'kage') {
    const glow = opMat('kg_glow', 0x200008, 0.2, 0.25, { emissive: new THREE.Color(0xff1a3c), emissiveIntensity: 1.8 }),
          hoodM = opMat('kg_hood', 0x141418, 0.0, 0.92, { side: THREE.DoubleSide, flatShading: true }),
          facet = opMat('kg_mask', 0x0d0d10, 0.35, 0.45, { flatShading: true, side: THREE.DoubleSide }),
          cup = opMat('kg_cup', 0x161813, 0.1, 0.7), steel = opMat('kg_steel', 0x3a3d42, 0.7, 0.4),
          gren = opMat('kg_gren', 0x23261f, 0.3, 0.6);
    /* the head: a helmet under the hood, the faceted mask, the goggles lit red */
    P(g, dark, S(0.128), 0, 1.71, -0.005);
    P(g, facet, opGeo('kgmask', () => new THREE.CylinderGeometry(0.138, 0.112, 0.15, 7, 1, true, -1.05, 2.1)), 0, 1.655, 0.012).scale.set(1, 1, 1.12);
    P(g, facet, opGeo('kgsnout', () => new THREE.ConeGeometry(0.05, 0.07, 4)), 0, 1.62, 0.142, Math.PI / 2 + 0.25).rotation.y = Math.PI / 4;   // the mask's pointed snout
    for (const sx of [-1, 1]) P(g, facet, B(0.012, 0.05, 0.03), sx * 0.03, 1.615, 0.15).rotation.z = sx * 0.4;   // its vents
    P(g, dark, opGeo('kggogframe', () => new THREE.CylinderGeometry(0.142, 0.142, 0.05, 16, 1, true, -0.95, 1.9)), 0, 1.722, 0.0).scale.set(1, 1, 1.1);
    for (const sx of [-1, 1]){ const l = P(g, glow, B(0.07, 0.032, 0.012), sx * 0.046, 1.722, 0.152); l.rotation.y = sx * 0.32; l.rotation.z = sx * -0.08; }   // the lenses
    P(g, dark, B(0.018, 0.026, 0.016), 0, 1.718, 0.158);                                    // the bridge between them
    /* the hood: faceted, peaked over the brow, open across the face, deep round the neck */
    P(g, hoodM, opGeo('kghood', () => new THREE.LatheGeometry([[0.001, 0.215], [0.08, 0.205], [0.145, 0.165], [0.178, 0.09], [0.19, 0.0], [0.182, -0.08], [0.17, -0.14], [0.19, -0.2]]
      .map(p => new THREE.Vector2(p[0], p[1])), 9, 0.95, Math.PI * 2 - 1.9)), 0, 1.705, -0.012);
    /* ear cups over the hood, the band over the top */
    for (const sx of [-1, 1]){ P(g, cup, RB(0.05, 0.085, 0.07, 0.02), sx * 0.19, 1.71, -0.005); P(g, dark, C(0.024, 0.024, 0.012), sx * 0.217, 1.71, -0.005, 0, Math.PI / 2); }
    P(g, dark, opGeo('kgband', () => new THREE.TorusGeometry(0.2, 0.011, 5, 18, Math.PI)), 0, 1.71, -0.005);   // side to side over the crown
    /* the high collar, lit red down its front edges */
    P(g, hoodM, opGeo('kgcollar', () => new THREE.CylinderGeometry(0.1, 0.13, 0.13, 9, 1, true, Math.PI * 0.18, Math.PI * 1.64)), 0, 1.585, -0.005);
    for (const sx of [-1, 1]){ const c = P(g, glow, B(0.008, 0.11, 0.008), sx * 0.05, 1.575, 0.118); c.rotation.z = sx * -0.35; }
    /* on the carrier: the red light bar, a radio on the left strap, a grenade by the pouches, a light stick pack */
    P(g, glow, B(0.1, 0.016, 0.006), 0.04, 1.445, 0.184);                                 // under the player's colour strip
    P(g, dark, RB(0.04, 0.07, 0.03, 0.008), 0.11, 1.44, 0.19); P(g, dark, C(0.004, 0.004, 0.08), 0.12, 1.51, 0.19);
    P(g, gren, opGeo('kggren', () => new THREE.SphereGeometry(0.03, 10, 8)), -0.18, 1.255, 0.2).scale.set(1, 1.25, 1);
    P(g, steel, C(0.012, 0.014, 0.025), -0.18, 1.3, 0.2); P(g, steel, B(0.006, 0.03, 0.008), -0.165, 1.29, 0.21);
    for (let i = 0; i < 3; i++) P(g, glow, C(0.007, 0.007, 0.05), 0.17 + i * 0.016, 1.27, 0.2);   // three red light sticks
    /* red marks on the shoulders */
    for (const sx of [-1, 1]){ const m = P(g, glow, B(0.01, 0.025, 0.05), sx * 0.31, 1.47, 0.02); m.rotation.z = sx * 0.4; }
    /* the pack: a body, a front panel with MOLLE, a top handle, side straps */
    P(g, dark, RB(0.24, 0.32, 0.1, 0.03), 0, 1.33, -0.24);
    P(g, opMat('kg_pack2', 0x15161a, 0.0, 0.9, cloth), RB(0.18, 0.16, 0.035, 0.012), 0, 1.27, -0.3);
    for (let r = 0; r < 3; r++) P(g, dark, B(0.16, 0.007, 0.006), 0, 1.22 + r * 0.04, -0.319);
    P(g, dark, RB(0.2, 0.08, 0.03, 0.012), 0, 1.44, -0.3);                                 // the lid flap
    P(g, dark, opGeo('kghandle', () => new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI)), 0, 1.49, -0.24);
    for (const sx of [-1, 1]) P(g, metalB, B(0.02, 0.03, 0.012), sx * 0.06, 1.4, -0.318);
  } else if (L === 'txf') {
    const yel = opMat('tx_yel', 0xc78a00, 0.25, 0.5), glow = opMat('tx_glow', 0x1a0e00, 0.3, 0.2, { emissive: new THREE.Color(0xffb300), emissiveIntensity: 1.6, side: THREE.DoubleSide }),
          steel = opMat('tx_steel', 0x6b7078, 0.85, 0.35);
    /* a closed helmet: the shell, a T-visor across the eyes and down the face */
    const helm = opGeo('txhelm', () => new THREE.LatheGeometry([[0.001, 0.17], [0.075, 0.162], [0.124, 0.13], [0.15, 0.08], [0.156, 0.01], [0.15, -0.06], [0.13, -0.11], [0.1, -0.13]]
      .map(p => new THREE.Vector2(p[0], p[1])), 24));
    P(g, dark, helm, 0, 1.71, 0).scale.set(1, 1, 1.08);
    P(g, glow, opGeo('txvisor', () => new THREE.CylinderGeometry(0.159, 0.157, 0.034, 24, 1, true, -0.9, 1.8)), 0, 1.725, 0).scale.set(1, 1, 1.08);
    P(g, glow, B(0.026, 0.07, 0.012), 0, 1.675, 0.163);
    for (const sx of [-1, 1]) P(g, yel, B(0.012, 0.13, 0.05), sx * 0.155, 1.74, -0.02);    // yellow fins on the shell
    P(g, yel, B(0.03, 0.02, 0.22), 0, 1.885, -0.02);                                        // and a crest
    /* the danger sign on the brow and, big, on the chest plate */
    const triGeo = opGeo('txtri', () => new THREE.CylinderGeometry(0.05, 0.05, 0.01, 3));
    const brow = P(g, glow, triGeo, 0, 1.80, 0.13, Math.PI / 2); brow.scale.set(0.45, 1, 0.45); brow.rotation.y = Math.PI;
    const chest = P(g, dark, triGeo, 0, 1.40, 0.177, Math.PI / 2); chest.scale.set(1.4, 1, 1.4); chest.rotation.y = Math.PI;
    P(g, yel, B(0.008, 0.035, 0.006), 0, 1.408, 0.184); P(g, yel, B(0.008, 0.008, 0.006), 0, 1.375, 0.184);   // its "!"
    for (let i = 0; i < 5; i++) P(g, dark, B(0.018, 0.06, 0.006), -0.12 + i * 0.06, 1.262, 0.181, 0, 0.6);   // chevrons along the plate's foot
    /* the jet pack: a spine plate, two thruster cans, nozzles that glow */
    P(g, dark, B(0.24, 0.36, 0.08), 0, 1.38, -0.22);
    P(g, yel, B(0.245, 0.04, 0.085), 0, 1.50, -0.22);
    for (const sx of [-1, 1]){
      P(g, steel, C(0.06, 0.06, 0.34), sx * 0.085, 1.36, -0.29);
      P(g, dark, C(0.064, 0.064, 0.03), sx * 0.085, 1.52, -0.29);
      P(g, dark, C(0.05, 0.068, 0.07), sx * 0.085, 1.16, -0.29);                              // the nozzle
      P(g, glow, C(0.048, 0.048, 0.006), sx * 0.085, 1.123, -0.29);
    }
    /* the laser emitter on the right shoulder, pointing where he looks */
    P(g, dark, B(0.09, 0.07, 0.07), 0.25, 1.62, -0.03);
    P(g, dark, B(0.07, 0.065, 0.22), 0.25, 1.66, 0.06);
    P(g, yel, B(0.072, 0.02, 0.05), 0.25, 1.66, 0.0);
    P(g, steel, C(0.018, 0.018, 0.1), 0.25, 1.665, 0.21, Math.PI / 2);
    P(g, glow, C(0.014, 0.014, 0.006), 0.25, 1.665, 0.262, Math.PI / 2);
    /* the flame under the pack, only while he flies (txf.js thrustFrame) */
    txThrust = new THREE.Group(); g.add(txThrust); txThrust.visible = false;
    const fMat = new THREE.MeshBasicMaterial({ color: 0xffb35a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    const cMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const sx of [-1, 1]){
      const f = new THREE.Mesh(opGeo('txflame', () => { const c = new THREE.ConeGeometry(0.05, 0.55, 12, 1, true); c.translate(0, -0.275, 0); return c; }), fMat); f.position.set(sx * 0.085, 1.12, -0.29); txThrust.add(f);
      const c = new THREE.Mesh(opGeo('txcore', () => { const c = new THREE.ConeGeometry(0.025, 0.22, 10); c.translate(0, -0.11, 0); return c; }), cMat); c.position.set(sx * 0.085, 1.12, -0.29); txThrust.add(c);
    }
  } else if (L.startsWith('haavk')) {
    const blue = opMat('hv_blue', 0x08121c, 0.4, 0.25, { emissive: new THREE.Color(0x3aa0ff), emissiveIntensity: 1.2, side: THREE.DoubleSide }),
          shellM = opMat('hv_shell', 0x2a2e33, 0.35, 0.5), logo = opMat('hv_logo', 0x2f6fb8, 0.2, 0.5), white = opMat('hv_white', 0xd8dcdf, 0.0, 0.7),
          red = opMat('hv_red', 0xa31620, 0.1, 0.6), grey = opMat('hv_grey', 0x50565d, 0.1, 0.85);
    /* the helmet: a closed shell, a jaw guard, Haavk's blue band across the eyes */
    const helm = opGeo('hvhelm', () => new THREE.LatheGeometry([[0.001, 0.168], [0.072, 0.16], [0.12, 0.13], [0.148, 0.082], [0.156, 0.015], [0.152, -0.05], [0.136, -0.1], [0.11, -0.125]]
      .map(p => new THREE.Vector2(p[0], p[1])), 24));
    P(g, shellM, helm, 0, 1.715, 0).scale.set(1, 1, 1.09);
    P(g, blue, opGeo('hvband', () => new THREE.CylinderGeometry(0.159, 0.157, 0.04, 24, 1, true, -1.0, 2.0)), 0, 1.722, 0).scale.set(1, 1, 1.09);
    P(g, dark, opGeo('hvjaw', () => new THREE.CylinderGeometry(0.156, 0.128, 0.085, 22, 1, true, -1.1, 2.2)), 0, 1.645, 0).scale.set(1, 1, 1.09);
    for (let i = 0; i < 3; i++) P(g, grey, B(0.07, 0.008, 0.01), 0, 1.625 + i * 0.018, 0.16);   // the jaw's vents
    for (const sx of [-1, 1]){ P(g, dark, C(0.044, 0.044, 0.03), sx * 0.158, 1.70, 0, 0, Math.PI / 2); P(g, blue, C(0.014, 0.014, 0.034), sx * 0.159, 1.70, 0, 0, Math.PI / 2); }   // comms, a blue light each side
    P(g, dark, B(0.05, 0.035, 0.05), 0, 1.80, 0.13);                                        // the brow mount
    P(g, dark, B(0.03, 0.018, 0.24), 0, 1.882, -0.01);                                      // the crest rail
    /* the company on the shoulder and the chest: a blue patch with a white bar */
    for (const sx of [-1, 1]){ P(g, logo, B(0.01, 0.07, 0.07), sx * 0.338, 1.47, 0); P(g, white, B(0.012, 0.012, 0.05), sx * 0.34, 1.47, 0); }
    P(g, logo, B(0.08, 0.035, 0.006), 0.07, 1.49, 0.178); P(g, white, B(0.05, 0.008, 0.007), 0.07, 1.49, 0.181);
    /* the plate carrier's cummerbund and a radio */
    for (const sx of [-1, 1]) P(g, plate, B(0.05, 0.18, 0.22), sx * 0.2, 1.33, 0);
    P(g, dark, B(0.05, 0.11, 0.035), -0.15, 1.52, 0.16); P(g, dark, C(0.006, 0.006, 0.16), -0.16, 1.64, 0.15);
    if (L === 'haavk_g'){                                                                   // the gunner: heavier plate, shoulder guards, an ammo pack
      P(g, plate, B(0.32, 0.12, 0.05), 0, 1.20, 0.17);                                       // a groin-to-belly plate
      for (const sx of [-1, 1]){ const sp = P(g, plate, B(0.13, 0.05, 0.16), sx * 0.24, 1.565, 0); sp.rotation.z = sx * -0.4; }
      P(g, dark, B(0.3, 0.3, 0.15), 0, 1.33, -0.24); P(g, grey, B(0.31, 0.04, 0.155), 0, 1.40, -0.24);
      P(g, dark, opGeo('hvbelt', () => new THREE.TorusGeometry(0.16, 0.014, 6, 16, Math.PI)), 0.05, 1.22, -0.06, 0, 1.2);   // the feed belt to the gun
    } else if (L === 'haavk_m'){                                                            // the medic: white crosses, a medical pack, pouches
      const cross = (x, y, z, sc, ry) => { const c = new THREE.Group(); c.position.set(x, y, z); if (ry) c.rotation.y = ry; c.scale.setScalar(sc); g.add(c);
        P(c, white, B(0.09, 0.09, 0.006), 0, 0, 0); P(c, red, B(0.065, 0.02, 0.008), 0, 0, 0.001); P(c, red, B(0.02, 0.065, 0.008), 0, 0, 0.001); };
      P(g, grey, B(0.3, 0.34, 0.15), 0, 1.34, -0.245); cross(0, 1.36, -0.322, 1.2, Math.PI);   // the pack, a cross on its back
      cross(0, 1.80, 0.12, 0.5);                                                             // and on the helmet's brow
      P(g, white, C(0.062, 0.062, 0.07), -0.278, 1.377, 0.068, -0.55, -0.12);                // the armband, round the left upper arm (its pose below)
      P(g, red, B(0.012, 0.04, 0.012), -0.338, 1.38, 0.07); P(g, red, B(0.012, 0.012, 0.04), -0.338, 1.38, 0.07);
      for (const x of [-0.07, 0.07]){ P(g, white, B(0.075, 0.09, 0.04), x, 1.27, 0.19); P(g, red, B(0.03, 0.008, 0.005), x, 1.29, 0.211); }
    } else P(g, dark, B(0.26, 0.30, 0.11), 0, 1.36, -0.22);                                // the rifleman's assault pack
  } else {
    const shell = opGeo('helm', () => new THREE.LatheGeometry([[0.001, 0.165], [0.070, 0.158], [0.118, 0.128], [0.146, 0.080], [0.154, 0.020], [0.150, -0.040], [0.138, -0.085], [0.120, -0.100]]
      .map(p => new THREE.Vector2(p[0], p[1])), 22));
    P(g, plate, shell, 0, 1.715, 0).scale.set(1, 1, 1.10);
    P(g, suit, S(0.118), 0, 1.69, 0.012);                                                   // the face, in shadow
    /* The visor and jaw are open arcs wrapped round the FRONT of the shell.
       A cylinder's arc starts on its +Z side, so an arc from -0.95 to +0.95
       radians is centred on the face. */
    P(g, vis, opGeo('visor', () => new THREE.CylinderGeometry(0.158, 0.156, 0.074, 22, 1, true, -0.95, 1.9)), 0, 1.722, 0).scale.set(1, 1, 1.10);
    P(g, dark, opGeo('jaw', () => new THREE.CylinderGeometry(0.157, 0.132, 0.080, 22, 1, true, -1.05, 2.1)), 0, 1.645, 0).scale.set(1, 1, 1.10);
    dark.side = THREE.DoubleSide;
    for (const sx of [-1, 1]){ P(g, dark, C(0.046, 0.046, 0.034), sx * 0.158, 1.705, 0, 0, Math.PI / 2); P(g, acc, C(0.018, 0.018, 0.038), sx * 0.160, 1.705, 0, 0, Math.PI / 2); }   // comms
    P(g, dark, B(0.030, 0.020, 0.26), 0, 1.878, -0.010);                                    // crest rail
    P(g, dark, B(0.010, 0.11, 0.010), 0.13, 1.90, -0.07);                                   // antenna
    P(g, dark, B(0.26, 0.30, 0.10), 0, 1.36, -0.215); P(g, plate, C(0.045, 0.045, 0.24), 0.085, 1.40, -0.275);   // pack and canister
  }

  // ---- legs: pivoted at the hip
  const legArmour = L === 'aseed' ? plate : L === 'base' ? plate : null;
  const pad = L === 'base' ? plate : opMat('kneepad' + L, 0x1a1b1d, 0.2, 0.6);
  /* 曼巴's legs: loose worn cargos bunched over high boots, a big pocket on
     each thigh, the drop holster on his left (+x is his left) */
  const mambaLeg = (p, sx) => { const lace = opMat('mm_lace', 0xc4c0b6, 0.0, 0.85), fold = opGeo('mmcrease', () => { const o = new THREE.TorusGeometry(0.86, 0.20, 6, 16); o.rotateX(Math.PI / 2); o.scale(1, 0.62, 1); return o; }), chain = opMat('mm_chain', 0xb9bdc3, 0.95, 0.26);
    cap(p, legs, 0.094, 0.079, 0.40, 0, 0, 0, 0, 0, 0.08, 0.3);                            // the thigh, loose
    P(p, legs, S(0.080), 0, -0.415, 0.004).scale.set(1, 1.1, 0.96);
    P(p, legs, opGeo('mmshin', () => opLoftGeo([[-0.712, 0.060, 0.064, 0], [-0.708, 0.078, 0.080, 0], [-0.688, 0.090, 0.092, -0.002], [-0.655, 0.086, 0.088, -0.004], [-0.60, 0.081, 0.084, -0.006], [-0.52, 0.080, 0.083, -0.006], [-0.42, 0.078, 0.077, 0]], 20)), 0, 0, 0);
    for (const [y, r, tx, tz] of [[-0.10, 0.092, 0.25, 0.2], [-0.355, 0.079, -0.2, 0.18], [-0.395, 0.080, 0.22, -0.15], [-0.455, 0.080, -0.18, -0.2], [-0.595, 0.082, 0.2, 0.18], [-0.638, 0.086, -0.22, 0.12], [-0.678, 0.089, 0.1, -0.16]])
      P(p, legs, fold, 0, y, -0.002, tx, tz * sx).scale.setScalar(r);                      // the creases
    { const k = new THREE.Group(); k.position.set(sx * 0.093, -0.255, 0.004); k.rotation.z = sx * 0.03; p.add(k);   // the pocket: a full bellows, its flap and buttons
      P(k, legs, RB(0.048, 0.175, 0.128, 0.018), 0, 0, 0); P(k, legs, RB(0.054, 0.052, 0.136, 0.012), sx * 0.002, 0.075, 0);
      P(k, legs, RB(0.052, 0.150, 0.014, 0.006), sx * 0.003, -0.018, 0); P(k, dark, RB(0.055, 0.003, 0.130, 0.001), sx * 0.002, 0.049, 0);
      for (const z of [-0.042, 0.042]) P(k, metalB, C(0.005, 0.005, 0.004), sx * 0.030, 0.062, z, 0, Math.PI / 2); }
    if (sx > 0){ const h = new THREE.Group(); h.position.set(0.108, -0.005, 0.052); h.rotation.set(0.06, 0.25, -0.05); p.add(h);   // the holster and the pistol in it
      P(h, dark, RB(0.044, 0.165, 0.072, 0.012), 0, -0.010, 0); P(h, rubber, RB(0.048, 0.022, 0.076, 0.006), 0, -0.052, 0); P(h, rubber, RB(0.048, 0.022, 0.076, 0.006), 0, 0.022, 0);
      P(h, webbing, RB(0.030, 0.13, 0.010, 0.004), -0.014, 0.105, -0.026);
      P(h, M_DARK(), RB(0.028, 0.045, 0.060, 0.006), 0.002, 0.088, 0.004); P(h, M_POLY(), RB(0.027, 0.046, 0.088, 0.010), 0.002, 0.104, -0.044, 0.5);
      for (let i = 0; i < 4; i++) P(h, metalB, C(0.003, 0.003, 0.0035), 0.0225, 0.045 - i * 0.034, i % 2 ? 0.026 : -0.026, 0, Math.PI / 2);
      for (let i = 0; i < 9; i++) P(h, rubber, opGeo('mmcoil', () => { const o = new THREE.TorusGeometry(0.0085, 0.0024, 5, 10); o.rotateX(Math.PI / 2); return o; }), 0.020 - Math.sin(i / 8 * Math.PI) * -0.012, 0.085 - i * 0.012, -0.055);   // the coiled lanyard
    }
    /* the boots: high shafts, light laces criss-crossed to the top, stitched toe caps, thick soles */
    P(p, dark, opGeo('mmshaft', () => opLoftGeo([[-0.845, 0.060, 0.070, 0.004], [-0.79, 0.057, 0.063, 0], [-0.73, 0.056, 0.061, -0.002], [-0.67, 0.059, 0.063, -0.004]], 20)), 0, 0, 0);
    P(p, dark, RB(0.104, 0.078, 0.252, 0.034), 0, -0.835, 0.045); P(p, dark, RB(0.092, 0.050, 0.100, 0.022), 0, -0.797, 0.080).rotation.x = 0.42;
    P(p, opMat('mm_toe', 0x17181b, 0.15, 0.38), S(0.052), 0, -0.835, 0.122).scale.set(1.0, 0.82, 1.0);
    P(p, rubber, RB(0.114, 0.034, 0.276, 0.012), 0, -0.868, 0.045); P(p, rubber, RB(0.106, 0.026, 0.080, 0.008), 0, -0.862, -0.050);
    for (let i = 0; i < 7; i++) P(p, rubber, RB(0.116, 0.010, 0.014, 0.003), 0, -0.884, -0.075 + i * 0.041);
    P(p, opMat('mm_tongue', 0x0b0b0c, 0.0, 0.8), RB(0.036, 0.13, 0.012, 0.005), 0, -0.755, 0.060);
    for (let i = 0; i < 6; i++){ const y = -0.705 - i * 0.019, z = 0.066 + (i > 3 ? (i - 3) * 0.010 : 0);
      for (const s of [-1, 1]){ P(p, lace, RB(0.046, 0.0045, 0.0045, 0.0018), 0, y, z, 0, s * 0.36); P(p, chain, C(0.0032, 0.0032, 0.003), s * 0.023, y, z - 0.001, Math.PI / 2); } }
    for (const s of [-1, 1]){ P(p, lace, opGeo('mmbow', () => { const o = new THREE.TorusGeometry(0.014, 0.0022, 5, 14); o.scale(1.5, 0.8, 1); return o; }), s * 0.020, -0.712, 0.071, 0, s * 0.5); P(p, lace, RB(0.0045, 0.045, 0.0045, 0.0018), s * 0.012, -0.738, 0.074, 0, s * 0.35); }
    return p; };
  /* 深蓝's legs: padded trousers, a thigh plate with an olive pocket, two straps, big knee pads, steel shins, heavy boots; the holster on his right (-x) */
  const sinevaLeg = (p, sx) => { const olive = SVM.olive(), oliveD = SVM.oliveD(), steel = SVM.steel(), boot = SVM.boot(), strap = opMat('sv_strap', 0x2f3222, 0.0, 0.92, cloth), silver = SVM.silver();
    cap(p, legs, 0.110, 0.088, 0.40, 0, 0, 0, 0, 0, 0.08, 0.3); P(p, legs, S(0.088), 0, -0.415, 0).scale.set(1, 1.1, 0.98);
    const fold = opGeo('mmcrease', () => { const o = new THREE.TorusGeometry(0.86, 0.20, 6, 16); o.rotateX(Math.PI / 2); o.scale(1, 0.62, 1); return o; });
    P(p, legs, opGeo('svshinc', () => opLoftGeo([[-0.655, 0.060, 0.066, 0], [-0.645, 0.078, 0.082, 0], [-0.605, 0.086, 0.090, -0.004], [-0.54, 0.086, 0.092, -0.008], [-0.42, 0.084, 0.084, 0]], 20)), 0, 0, 0);
    for (const [y, r, tx, tz] of [[-0.325, 0.088, -0.14, 0.14], [-0.525, 0.083, 0.14, -0.10], [-0.565, 0.084, -0.10, 0.14], [-0.612, 0.083, 0.12, 0.08]]) P(p, legs, fold, 0, y, -0.003, tx, tz * sx).scale.setScalar(r);
    P(p, steel, RL(0.026, 0.30, 0.150, 0.012), sx * 0.104, -0.185, -0.004, 0, sx * -0.03); P(p, olive, RL(0.034, 0.130, 0.094, 0.012), sx * 0.122, -0.185, 0.000); P(p, oliveD, RL(0.040, 0.044, 0.100, 0.009), sx * 0.122, -0.137, 0.000);
    for (const y of [-0.175, -0.255]){ P(p, strap, opGeo('svth' + y, () => { const r = y < -0.2 ? 0.103 : 0.110; return opLoftGeo([[-0.014, r, r * 0.93, 0], [0.014, r + 0.002, r * 0.94, 0]], 22); }), 0, y, 0.002, 0, sx * -0.10); P(p, dark, RL(0.036, 0.034, 0.016, 0.005), sx * 0.030, y - 0.003, 0.100, 0, sx * -0.10); P(p, rubber, RL(0.014, 0.024, 0.020, 0.003), sx * 0.030, y - 0.003, 0.101, 0, sx * -0.10); }
    if (sx < 0){ const h = new THREE.Group(); h.position.set(-0.150, -0.110, 0.030); h.rotation.set(0.05, 0, -0.05); p.add(h);
      P(h, dark, RL(0.040, 0.175, 0.068, 0.012), 0, 0, 0); P(h, rubber, RL(0.044, 0.018, 0.072, 0.005), 0, -0.045, 0); P(h, rubber, RL(0.044, 0.018, 0.072, 0.005), 0, 0.030, 0); P(h, M_DARK(), RL(0.027, 0.040, 0.058, 0.006), 0, 0.100, 0.002); P(h, M_POLY(), RL(0.026, 0.044, 0.080, 0.010), 0, 0.112, -0.040, 0.5); P(h, strap, RL(0.012, 0.150, 0.040, 0.005), 0.026, 0.060, 0); }
    /* the knee pad: a deep cup, a raised face with ribs, side bosses and straps */
    P(p, dark, RL(0.150, 0.190, 0.060, 0.028, 2.4), 0, -0.420, 0.066); P(p, oliveD, RL(0.126, 0.166, 0.050, 0.024, 2.4), 0, -0.420, 0.084); P(p, olive, RL(0.094, 0.100, 0.040, 0.018, 2.4), 0, -0.436, 0.098); for (let i = 0; i < 3; i++) P(p, dark, RL(0.070, 0.006, 0.030, 0.002, 2.4), 0, -0.366 - i * 0.011, 0.100);
    for (const s of [-1, 1]) P(p, oliveD, C(0.030, 0.030, 0.016), s * 0.086, -0.415, 0.006, 0, Math.PI / 2); for (const y of [-0.362, -0.478]) P(p, strap, opGeo('svks', () => opLoftGeo([[-0.011, 0.090, 0.092, 0], [0.011, 0.091, 0.093, 0]], 18)), 0, y, 0);
    /* shin plates and the mechanical ankle */
    P(p, steel, RL(0.118, 0.165, 0.040, 0.014, 2.6), 0, -0.690, 0.070, 0.03); P(p, steel, RL(0.112, 0.155, 0.034, 0.012, -2.6), 0, -0.690, -0.072); P(p, dark, RL(0.012, 0.150, 0.012, 0.003), 0, -0.675, 0.084, 0.03); for (const s of [-1, 1]) for (const y of [-0.612, -0.738]) P(p, silver, S(0.0045), s * 0.040, y, 0.078);
    for (const s of [-1, 1]){ P(p, dark, RL(0.014, 0.150, 0.052, 0.005), s * 0.068, -0.675, -0.002); P(p, oliveD, C(0.026, 0.026, 0.018), s * 0.064, -0.778, -0.006, 0, Math.PI / 2); P(p, silver, C(0.010, 0.010, 0.022), s * 0.065, -0.778, -0.006, 0, Math.PI / 2); }
    /* the boot: shaft, instep plate, toe cap, a deep lugged sole */
    P(p, boot, opGeo('svbsh', () => opLoftGeo([[-0.85, 0.064, 0.076, 0], [-0.80, 0.062, 0.070, 0], [-0.74, 0.060, 0.066, 0]], 20)), 0, 0, 0); P(p, boot, RL(0.122, 0.074, 0.280, 0.032), 0, -0.832, 0.050); P(p, boot, RL(0.108, 0.030, 0.100, 0.013), 0, -0.788, 0.082, 0.45); P(p, strap, RL(0.112, 0.018, 0.034, 0.006), 0, -0.777, 0.072, 0.45); P(p, oliveD, RL(0.114, 0.050, 0.078, 0.022), 0, -0.838, 0.156); P(p, boot, RL(0.112, 0.050, 0.060, 0.016), 0, -0.825, -0.075);
    P(p, rubber, RL(0.132, 0.034, 0.304, 0.012), 0, -0.866, 0.050); for (let i = 0; i < 7; i++) P(p, rubber, RL(0.134, 0.012, 0.018, 0.003), 0, -0.882, -0.082 + i * 0.044);
    return p; };
  const leg = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.098, 0.88, 0); g.add(p);
    if (L === 'mamba') return mambaLeg(p, sx);
    if (L === 'sineva') return sinevaLeg(p, sx);
    if (L === 'garnier') return garnierLeg(p, sx, gaKit);
    cap(p, legs, 0.088, 0.062, 0.40, 0, 0, 0, 0, 0, 0.12, 0.25);                          // thigh
    if (L === 'base') P(p, plate, B(0.12, 0.22, 0.045), sx * 0.012, -0.19, 0.070).rotation.x = -0.05;       // thigh plate
    else if (!civ) P(p, legs, B(0.07, 0.12, 0.05), sx * 0.08, -0.22, 0.02);               // cargo pocket
    if (L === 'beacon'){                                                                  // 信标: grey side panels, silver chevrons at the shins, a drop holster
      const gr = opMat('bc_grey', 0x272b31, 0.1, 0.8, cloth), sv = opMat('bc_silver', 0xa9adb2, 0.85, 0.3);
      P(p, gr, RB(0.03, 0.30, 0.12, 0.012), sx * 0.075, -0.17, 0);
      P(p, gr, B(0.1, 0.12, 0.03), 0, -0.6, 0.05);
      for (const y of [-0.315, -0.345]) for (const s of [-1, 1]){ const cv = P(p, sv, RB(0.006, 0.014, 0.062, 0.002), sx * 0.082, y, s * 0.024 + 0.008); cv.rotation.x = s * 0.6; }   // two chevrons at the bottom of the thigh
      if (sx > 0){ P(p, dark, B(0.05, 0.18, 0.06), 0.1, -0.2, 0.02); P(p, rubber, B(0.035, 0.07, 0.04), 0.1, -0.08, 0.01);
        P(p, dark, opGeo('bcleg', () => new THREE.TorusGeometry(0.085, 0.01, 4, 16)), 0, -0.22, 0, Math.PI / 2); }
      else {                                                                              // the left thigh: a hard panel with two magazines, on a strap with its buckle
        const mt = opMat('bc_metal', 0x6a7078, 0.8, 0.35);
        P(p, dark, RB(0.024, 0.19, 0.11, 0.008), -0.098, -0.17, 0.01);
        for (const z of [-0.018, 0.038]){ P(p, rubber, RB(0.026, 0.11, 0.042, 0.006), -0.118, -0.17, z); P(p, dark, RB(0.03, 0.034, 0.046, 0.006), -0.119, -0.128, z); P(p, mt, RB(0.004, 0.010, 0.014, 0.001), -0.1355, -0.140, z); }
        for (const y of [-0.12, -0.235]) P(p, dark, opGeo('bcleg', () => new THREE.TorusGeometry(0.085, 0.01, 4, 16)), 0, y, 0, Math.PI / 2);
        P(p, mt, RB(0.036, 0.024, 0.010, 0.003), -0.02, -0.12, 0.092); P(p, rubber, RB(0.018, 0.010, 0.012, 0.002), -0.02, -0.12, 0.093);
      }
    } else if (L === 'kage'){                                                             // 影: a drop holster on the right thigh, a flat pocket on the left
      if (sx > 0){ P(p, dark, RB(0.05, 0.2, 0.07, 0.012), 0.1, -0.2, 0.01); P(p, rubber, RB(0.035, 0.07, 0.045, 0.008), 0.1, -0.07, 0.0);
        for (const y of [-0.15, -0.27]) P(p, dark, opGeo('kgleg' + y, () => new THREE.TorusGeometry(0.084, 0.009, 4, 16)), 0, y, 0, Math.PI / 2);
        P(p, opMat('kg_glow', 0x200008, 0.2, 0.25, { emissive: new THREE.Color(0xff1a3c), emissiveIntensity: 1.8 }), S(0.006), 0.128, -0.24, 0.03); }
      else { P(p, legs, RB(0.012, 0.15, 0.11, 0.004), -0.088, -0.22, 0.0); P(p, dark, opGeo('kgleg', () => new THREE.TorusGeometry(0.084, 0.008, 4, 16)), 0, -0.3, 0, Math.PI / 2); }
    } else if (L === 'warden'){                                                           // 典狱长: the pistol in a drop holster on his right thigh, two straps; a big flapped pocket on the left
      const st = opMat('wd_strap', 0x17181a, 0.0, 0.9, cloth), band = y => { const o = P(p, st, opGeo('wdband' + y, () => opLoftGeo([[y - 0.012, 0.0905, 0.083, 0.004], [y + 0.012, 0.0925, 0.085, 0.004]], 22)), 0, 0, 0); return o; };
      if (sx < 0){
        P(p, dark, RB(0.020, 0.190, 0.105, 0.008), -0.094, -0.165, 0.012);                  // the leg plate
        P(p, rubber, RB(0.040, 0.165, 0.062, 0.012), -0.116, -0.170, 0.014); P(p, dark, RB(0.044, 0.050, 0.068, 0.010), -0.116, -0.115, 0.014);
        P(p, rubber, RB(0.030, 0.085, 0.040, 0.008), -0.116, -0.055, -0.006).rotation.x = 0.22; P(p, metalB, RB(0.022, 0.024, 0.090, 0.005), -0.116, -0.082, 0.020);
        P(p, st, RB(0.012, 0.130, 0.032, 0.003), -0.098, -0.030, 0.010);                       // up to the belt
        for (const y of [-0.145, -0.225]){ band(y); P(p, metalB, RB(0.034, 0.024, 0.012, 0.004), -0.025, y, 0.090); }
      } else { P(p, legs, RB(0.022, 0.155, 0.125, 0.008), 0.090, -0.235, 0.002); P(p, legs, RB(0.027, 0.042, 0.130, 0.007), 0.092, -0.170, 0.002); }
      for (const [y, r] of [[-0.475, 0.0725], [-0.365, 0.0765]]) P(p, st, opGeo('wdknee' + y, () => opLoftGeo([[y - 0.010, r, r * 0.95, 0], [y + 0.010, r, r * 0.95, 0]], 20)), 0, 0, 0);
    } else if (!civ) P(p, dark, B(0.07, 0.13, 0.05), sx * 0.085, -0.16, 0);                      // holster / pouch
    else { P(p, opMat('cm_seam', 0x2a3a58, 0.0, 0.9), B(0.006, 0.38, 0.006), sx * 0.086, -0.2, 0.0);   // jeans: the outseam, a back pocket
           P(p, legs, B(0.08, 0.08, 0.01), 0, -0.07, -0.08); }
    if (civ) P(p, legs, S(0.06), 0, -0.415, 0.01).scale.set(1, 1.1, 0.9);                 // knee
    else { P(p, pad, RB(0.105, 0.13, 0.045, 0.02, 2.5), 0, -0.415, 0.06); P(p, rubber, RB(0.11, 0.016, 0.02, 0.006), 0, -0.39, 0.05); P(p, rubber, RB(0.11, 0.016, 0.02, 0.006), 0, -0.45, 0.05); }   // knee pad and its straps
    cap(p, legs, 0.062, 0.046, 0.36, 0, -0.42, 0, 0, 0, 0.16, 0.3);                       // shin, the calf swelling behind
    if (legArmour) P(p, legArmour, B(0.10, 0.25, 0.045), 0, -0.59, 0.045);                // greave (Aseed's crimson ones)
    if (civ){                                                                             // Camehra: trainers, white soles and laces
      const upper = opMat('cm_shoe', 0x1a1b1e, 0.0, 0.8), white = opMat('cm_sole', 0xb9b6ae, 0.0, 0.7);
      P(p, upper, B(0.1, 0.075, 0.24), 0, -0.84, 0.040); P(p, upper, B(0.096, 0.05, 0.09), 0, -0.795, -0.035);
      P(p, white, B(0.108, 0.032, 0.262), 0, -0.866, 0.045);
      P(p, white, B(0.104, 0.02, 0.05), 0, -0.84, 0.15);                                    // the toe cap
      for (let i = 0; i < 3; i++) P(p, white, B(0.05, 0.006, 0.01), 0, -0.81 + i * 0.012, 0.09 - i * 0.03);   // laces
      P(p, white, B(0.004, 0.03, 0.12), sx * 0.052, -0.835, 0.04);                          // the side stripe
    } else {
    /* a combat boot: the shaft, the foot with a toe and a heel, a rubber sole with a tread, laces */
    P(p, dark, opGeo('bootShaft', () => opLoftGeo([[-0.83, 0.06, 0.066, 0], [-0.75, 0.056, 0.06, 0], [-0.68, 0.054, 0.058, 0]], 16)), 0, 0, 0);
    P(p, dark, RB(0.1, 0.075, 0.25, 0.034), 0, -0.835, 0.045);
    P(p, dark, RB(0.094, 0.05, 0.09, 0.022), 0, -0.80, 0.11).rotation.x = 0.35;
    P(p, rubber, RB(0.108, 0.03, 0.27, 0.012), 0, -0.868, 0.045);
    for (let i = 0; i < 6; i++) P(p, rubber, RB(0.104, 0.008, 0.012, 0.003), 0, -0.885, -0.07 + i * 0.045);
    for (let i = 0; i < 5; i++) P(p, webbing, RB(0.05, 0.006, 0.008, 0.002), 0, -0.70 - i * 0.022, 0.056 + i * 0.004);
    }
    return p; };
  const ll = leg(-1), rl = leg(1);

  // ---- arms: posed on a rifle held across the chest, muzzle low and to the body's left
  const upper = L === 'aseed' ? opMat('tq_sleeve', OP_LOOKS.aseed.sleeve, 0, 0.85) : suit;
  if (L === 'base') for (const sx of [-1, 1]){ P(g, plate, S(0.090), sx * 0.262, 1.515, 0).scale.set(1.08, 0.86, 1.12); P(g, acc, B(0.010, 0.05, 0.11), sx * 0.356, 1.50, 0); }   // pauldrons
  else if (L === 'mamba') for (const sx of [-1, 1]) P(g, suit, S(0.072), sx * 0.246, 1.490, 0).scale.set(0.95, 1.08, 1.02);   // his own shoulder
  else for (const sx of [-1, 1]) P(g, upper, S(0.082), sx * 0.252, 1.505, 0).scale.set(0.95, 0.85, 1.05);   // the deltoid, in cloth
  const aw = L === 'sineva' ? 1.30 : 1, fz = L === 'sineva' ? 0.052 : 0;                 // 深蓝: thicker arms, held clear of his pouches
  const ru = cap(g, upper, 0.06 * aw, 0.046 * aw, 0.27, 0.262 * (aw > 1 ? 1.06 : 1), 1.49, 0, 0.25, 0.10, 0.14, 0.35);              // right upper arm, down and a little back
  const rf = cap(g, arm, 0.052 * aw, 0.036 * aw, 0.25, 0.235, 1.235, -0.065 + fz, -1.20, -0.42, 0.14, 0.2); glove(rf, hand, -0.29);   // forearm forward to the grip
  const lu = cap(g, upper, 0.06 * aw, 0.046 * aw, 0.27, -0.262 * (aw > 1 ? 1.06 : 1), 1.49, 0, -0.55, -0.12, 0.14, 0.35);           // left upper arm, reaching forward
  const lf = cap(g, arm, 0.052 * aw, 0.036 * aw, 0.25, -0.232, 1.262, 0.142 + fz, -1.30, 0.62, 0.14, 0.2); glove(lf, hand, -0.29);    // and across to the fore-end
  if (L === 'aseed') for (const f of [rf, lf]) {                                          // crimson vambraces with spines
    P(f, plate, C(0.056, 0.05, 0.16), 0, -0.15, 0);
    for (let i = 0; i < 3; i++) P(f, plate, opGeo('tqspine', () => new THREE.ConeGeometry(0.015, 0.06, 5)), 0.05, -0.09 - i * 0.045, 0, 0, -1.2);
  }
  if (L === 'txf') {                                                                      // hazard bands on the forearms
    const yel = opMat('tx_yel', 0xc78a00, 0.25, 0.5);
    for (const f of [rf, lf]) { P(f, yel, C(0.054, 0.05, 0.05), 0, -0.12, 0); P(f, dark, C(0.055, 0.051, 0.012), 0, -0.12, 0); }
  }
  if (civ) for (const f of [rf, lf]){ const r = opMat('cm_rib', 0x0d1018, 0.0, 0.95); P(f, r, C(0.047, 0.045, 0.04), 0, -0.225, 0); P(f, opMat('cm_watch', 0x0e0f11, 0.35, 0.45), C(0.042, 0.042, 0.018), 0, -0.255, 0); }   // Camehra: ribbed cuffs, a watch
  if (L === 'beacon'){                                                                   // fingerless gloves; a screen on the left wrist, the spike launcher on the right
    const skin = opMat('bc_skin', 0x8a6a5a, 0.0, 0.78), scr = opMat('bc_screen', 0x1a0b00, 0.4, 0.3, { emissive: new THREE.Color(0xff8a1e), emissiveIntensity: 1.3 });
    for (const f of [rf, lf]) for (let i = 0; i < 4; i++) P(f, skin, RB(0.016, 0.03, 0.04, 0.007), -0.028 + i * 0.019, -0.355, 0.006);
    P(lf, dark, B(0.075, 0.08, 0.03), 0, -0.2, 0.045); P(lf, scr, B(0.055, 0.055, 0.004), 0, -0.2, 0.061);
    /* the spike launcher along the outside of the right forearm (ghost.js drawSpikeLauncher, simplified): a stepped box, two rows of points, a gas cell, straps */
    const mt = opMat('bc_metal', 0x6a7078, 0.8, 0.35), L0 = new THREE.Group(); L0.position.set(0.058, -0.185, 0); rf.add(L0);
    P(L0, dark, RB(0.036, 0.20, 0.080, 0.008), 0, 0, 0); P(L0, rubber, RB(0.012, 0.13, 0.056, 0.004), 0.021, 0.012, 0); P(L0, rubber, RB(0.034, 0.018, 0.074, 0.004), 0, -0.106, 0);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++){ P(L0, mt, C(0.0062, 0.0062, 0.020), -0.008 + r * 0.016, -0.120, -0.027 + i * 0.018); P(L0, mt, opGeo('bcspike', () => new THREE.ConeGeometry(0.004, 0.028, 6)), -0.008 + r * 0.016, -0.143, -0.027 + i * 0.018, Math.PI); }
    P(L0, mt, C(0.011, 0.011, 0.11), 0.004, 0.01, -0.052); for (const y of [-0.03, 0.05]) P(L0, dark, C(0.0125, 0.0125, 0.012), 0.004, y, -0.052);
    for (const z of [-0.009, 0.009]) P(L0, scr, RB(0.004, 0.016, 0.012, 0.001), 0.028, 0.05, z);
    for (const y of [-0.125, -0.245]) P(rf, dark, opGeo('bcarmstrap', () => new THREE.TorusGeometry(0.050, 0.007, 6, 20)), 0, y, 0, Math.PI / 2);
  }
  if (L === 'mamba'){                                                                    // 曼巴: fingerless gloves, knuckle guards, wrist straps, one in the player's colour
    P(g, suit, S(0.047), 0.262, 1.385, -0.020).scale.set(0.95, 1.6, 0.9); P(g, suit, S(0.047), -0.268, 1.395, 0.062).scale.set(0.95, 1.6, 0.9);   // the biceps
    for (const f of [rf, lf]){
      for (let i = 0; i < 4; i++){ P(f, suit, RB(0.016, 0.034, 0.040, 0.007), -0.028 + i * 0.019, -0.357, 0.006); P(f, rubber, RB(0.0165, 0.018, 0.014, 0.005), -0.028 + i * 0.019, -0.308, 0.034); }
      P(f, suit, RB(0.020, 0.026, 0.022, 0.009), 0.062, -0.330, 0.022).rotation.z = 0.5;
      P(f, rubber, RB(0.066, 0.034, 0.012, 0.005), 0, -0.278, 0.031);
      P(f, dark, C(0.043, 0.042, 0.040), 0, -0.232, 0); P(f, webbing, C(0.0445, 0.0445, 0.018), 0, -0.232, 0); P(f, acc, RB(0.028, 0.019, 0.010, 0.003), 0, -0.232, 0.042); }
  }
  if (L === 'sineva'){                                                                   // 深蓝: padded shoulders with piping, patch and band; elbow pads; the plate on the forearm; fingerless gloves
    const olive = SVM.olive(), oliveD = SVM.oliveD(), steel = SVM.steel(), skin = SVM.skin(), strap = opMat('sv_strap', 0x2f3222, 0.0, 0.92, cloth), pipe = opMat('sv_pipe', 0x23262a, 0.1, 0.75);
    for (const [u, s] of [[ru, 1], [lu, -1]]){
      P(u, suit, opGeo('svpaul', () => opLimbGeo(0.093, 0.088, 0.150, 0.03, 0.4, 1.0)), s * 0.004, 0.012, 0); P(u, pipe, opGeo('svpip', () => opLoftGeo([[-0.007, 0.090, 0.090, 0], [0, 0.0935, 0.0935, 0], [0.007, 0.090, 0.090, 0]], 20)), s * 0.004, -0.156, 0);
      P(u, strap, opGeo('svarmb', () => opLoftGeo([[-0.020, 0.0915, 0.0915, 0.001], [0.020, 0.0935, 0.0935, 0.001]], 20)), s * 0.004, -0.112, 0); P(u, rubber, RL(0.012, 0.038, 0.062, 0.004), s * 0.095, -0.112, 0.004); P(u, rubber, RL(0.014, 0.060, 0.068, 0.005), s * 0.093, -0.036, 0); P(u, acc, RL(0.014, 0.010, 0.050, 0.003), s * 0.095, -0.078, 0); }
    for (const f of [rf, lf]){
      P(f, pipe, RL(0.112, 0.130, 0.050, 0.022, -2), 0, 0.000, -0.044, 0.25); P(f, steel, RL(0.082, 0.096, 0.040, 0.018, -2), 0, 0.000, -0.062, 0.25);
      for (const y of [-0.105, -0.195]) P(f, strap, C(0.066, 0.063, 0.024), 0, y, 0); P(f, dark, RL(0.066, 0.108, 0.018, 0.007), 0, -0.150, 0.062); P(f, steel, RL(0.040, 0.076, 0.012, 0.004), 0, -0.150, 0.070); P(f, SVM.glow(), RL(0.004, 0.050, 0.004, 0.001), 0.026, -0.150, 0.072);
      P(f, oliveD, C(0.055, 0.052, 0.046), 0, -0.236, 0); P(f, olive, RL(0.086, 0.060, 0.056, 0.018), 0, -0.281, 0); P(f, rubber, RL(0.080, 0.028, 0.020, 0.008), 0, -0.310, 0.030);
      for (let i = 0; i < 4; i++) P(f, skin, RL(0.0175, 0.030, 0.042, 0.007), -0.028 + i * 0.019, -0.356, 0.006); P(f, skin, RL(0.022, 0.028, 0.024, 0.009), 0.060, -0.328, 0.022, 0, 0.5); }
  }
  if (L === 'garnier') garnierArms(g, rf, lf, gaKit);
  if (L === 'kage') for (const f of [rf, lf]){                                            // 影: elbow pads, ribbed forearm guards
    P(f, opMat('kneepad' + L, 0x1a1b1d, 0.2, 0.6), S(0.058), 0, -0.01, -0.02).scale.set(1, 1.1, 0.9);
    P(f, dark, C(0.055, 0.05, 0.13), 0, -0.14, 0);
    for (let i = 0; i < 3; i++) P(f, rubber, C(0.057, 0.057, 0.008), 0, -0.09 - i * 0.04, 0);
  }
  if (L === 'warden'){                                                                   // 典狱长: riveted shoulder and arm plates, domed elbows, bright forearm guards, red gloves
    const st = opMat('wd_steel', 0x2b2e33, 0.75, 0.42, { map: TX.worn, side: THREE.DoubleSide }), br = opMat('wd_bright', 0x74797f, 0.88, 0.30, { map: TX.worn, side: THREE.DoubleSide }), rv = opMat('wd_ring', 0x9a9ea4, 0.95, 0.22),
          sp = opMat('wd_strap', 0x17181a, 0.0, 0.9, cloth), patch = opMat('wd_patch', 0xffffff, 0.0, 0.85, { map: wdPatchTex() }), red = opMat('wd_glove', 0x4a0c12, 0.05, 0.45);
    const shell = (r0, r1, h, arc, rows) => opGeo(['wdshell', r0, r1, h, arc].join('_'), () => new THREE.CylinderGeometry(r0, r1, h, 16, rows || 1, true, -arc / 2, arc));   // an open plate, its middle toward +z
    for (const [u, f, s] of [[ru, rf, 1], [lu, lf, -1]]){
      const out = new THREE.Group(); out.rotation.y = s * Math.PI / 2; u.add(out);              // +z of this is out from the body
      { const o = P(out, st, opGeo('wdcap', () => new THREE.SphereGeometry(0.094, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.42)), 0, 0.004, 0.002); o.scale.set(1.0, 0.86, 0.95); o.rotation.x = 0.75; }
      P(out, st, shell(0.088, 0.080, 0.095, 2.5), 0, -0.058, 0.000); P(out, st, shell(0.074, 0.068, 0.070, 2.3), 0, -0.150, 0.000);
      P(out, br, shell(0.0895, 0.0895, 0.006, 2.5), 0, -0.012, 0.000); P(out, br, shell(0.0812, 0.0806, 0.005, 2.5), 0, -0.104, 0.000); P(out, br, shell(0.0690, 0.0686, 0.004, 2.3), 0, -0.184, 0.000);   // the worn, bright edges
      for (const a of [-1.08, 1.08]) for (const [y, r] of [[-0.024, 0.0872], [-0.092, 0.0815], [-0.128, 0.0730], [-0.174, 0.0695]]) P(out, rv, opGeo('wdrivet', () => new THREE.SphereGeometry(0.0036, 7, 5)), Math.sin(a) * r, y, Math.cos(a) * r);
      P(out, sp, RB(0.080, 0.048, 0.006, 0.002, 4), 0, -0.052, 0.0872); P(out, patch, opGeo('wdpatchs', () => { const o = new THREE.PlaneGeometry(0.074, 0.040, 8, 1), p = o.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -4 * p.getX(i) * p.getX(i)); o.computeVertexNormals(); return o; }), 0, -0.052, 0.0910);
      P(u, sp, C(0.0665, 0.0655, 0.030), 0, -0.150, 0.004); P(out, metalB, RB(0.030, 0.026, 0.010, 0.003), 0, -0.150, 0.0745);   // the strap round the arm
      { const e = P(f, br, S(0.052), 0, 0.004, -0.024); e.scale.set(0.95, 1.12, 0.72); P(f, st, S(0.058), 0, 0.004, -0.016).scale.set(1.0, 1.2, 0.66); P(f, sp, C(0.0575, 0.0560, 0.018), 0, -0.052, 0); }
      const fo = new THREE.Group(); fo.rotation.y = s * 0.95; f.add(fo);                         // outside and on top of the forearm
      P(fo, br, shell(0.0605, 0.0490, 0.150, 2.5), 0, -0.150, 0.002); P(fo, st, shell(0.0618, 0.0612, 0.008, 2.5), 0, -0.078, 0.002); P(fo, st, shell(0.0502, 0.0497, 0.008, 2.5), 0, -0.222, 0.002);
      P(fo, st, RB(0.016, 0.130, 0.008, 0.003), 0, -0.150, 0.0560).rotation.x = 0.076;            // its raised spine
      for (const a of [-1.05, 1.05]) for (const [y, r] of [[-0.092, 0.0605], [-0.150, 0.0560], [-0.208, 0.0515]]) P(fo, rv, opGeo('wdrivet', () => new THREE.SphereGeometry(0.0036, 7, 5)), Math.sin(a) * r, y, 0.002 + Math.cos(a) * r);
      P(f, red, C(0.0430, 0.0465, 0.040), 0, -0.248, 0); P(f, rubber, C(0.0440, 0.0440, 0.006), 0, -0.262, 0);
      for (let i = 0; i < 4; i++) P(f, red, S(0.0125), -0.028 + i * 0.019, -0.303, 0.030).scale.set(0.85, 1.0, 0.8);   // the knuckles
    }
  }
  if (L === 'hamke') for (const f of [rf, lf]) P(f, opMat('hk_red', 0x9a1c24, 0.0, 0.8), B(0.072, 0.025, 0.06), 0, -0.31, 0.012);   // 哈姆克's red knuckles
  if (L === 'silvars') {                                                                  // a screen on each wrist
    const scr = opMat('sv_screen', 0x0a1410, 0.4, 0.3, { emissive: new THREE.Color(0x48e0a0), emissiveIntensity: 0.9 });
    for (const f of [rf, lf]) { P(f, dark, B(0.07, 0.07, 0.02), 0, -0.18, 0.045); P(f, scr, B(0.05, 0.05, 0.004), 0, -0.18, 0.056); }
  }
  const rifle = new THREE.Group(); rifle.position.set(0.045, 1.185, 0.215 + fz); rifle.rotation.set(0.10, 1.12, 0.10); g.add(rifle);
  P(rifle, M_DARK(), B(0.045, 0.070, 0.30), 0, 0, 0); P(rifle, M_POLY2(), B(0.042, 0.050, 0.22), 0, 0.004, 0.25);
  P(rifle, M_STEEL(), C(0.010, 0.010, 0.17), 0, 0.010, 0.44, Math.PI / 2); P(rifle, M_DARK(), C(0.016, 0.016, 0.05), 0, 0.010, 0.54, Math.PI / 2);
  P(rifle, M_POLY(), B(0.038, 0.085, 0.17), 0, -0.012, -0.24); P(rifle, M_DARK(), B(0.024, 0.13, 0.055), 0, -0.095, 0.045, 0.16);
  P(rifle, M_POLY(), B(0.032, 0.09, 0.04), 0, -0.075, -0.07, -0.3); P(rifle, M_DARK(), B(0.020, 0.012, 0.36), 0, 0.042, 0.10);
  if (L === 'haavk_g'){                                       // a light machine gun: long barrel, box magazine, bipod, carry handle
    P(rifle, M_STEEL(), C(0.013, 0.013, 0.3), 0, 0.010, 0.62, Math.PI / 2); P(rifle, M_DARK(), C(0.02, 0.02, 0.06), 0, 0.010, 0.78, Math.PI / 2);
    P(rifle, M_POLY2(), B(0.07, 0.11, 0.1), -0.03, -0.075, 0.07); P(rifle, M_DARK(), B(0.072, 0.012, 0.102), -0.03, -0.012, 0.07);
    for (const sx of [-1, 1]){ const leg = P(rifle, M_DARK(), C(0.006, 0.006, 0.2), sx * 0.02, -0.06, 0.6, 0.35); leg.rotation.z = sx * 0.12; }
    P(rifle, M_DARK(), B(0.016, 0.04, 0.1), 0, 0.07, 0.05);
  }

  /* One mesh per material per moving part (opMerge, above): ~100 draw calls
     down to ~15, and only merged meshes of any size cast a shadow. */
  opMerge(g, [ll, rl, rifle], txThrust ? [txThrust] : []);
  const still = new THREE.Group();                 // what the loop swings in place of the arms
  g.userData = { la: still, ra: still, ll, rl, walk: 0, look: L, thrust: txThrust, rifle };   // rifle: mission.js swaps it for TxF's weapons on the boss
  return g;
}
/* What the rest of the game calls for a body. Players take the brand
   crimson unless they are given a colour, and wear their agent's outfit;
   practice targets are amber and keep the plain plated operator, so a
   target is never mistaken for a person. */
newPlayerMesh = function(color, look){ return makeOperator(typeof color === 'number' ? color : BRAND, look); };
newBotMesh = function(){ return makeOperator(0xd08a1e); };
/* And the one on the podium at the menu, in whoever you have picked. */
function setHeroLook(look){
  const at = hero ? hero.rotation.y : 0;
  scene.remove(hero); hero = makeOperator(BRAND, look); hero.position.set(0, 0.26, 32); hero.rotation.y = at;   // on the podium's deck
  hero.visible = heroGroup[1] ? heroGroup[1].visible : true;
  scene.add(hero); heroGroup[0] = hero; spot.target = hero; scene.add(spot.target);
}
setHeroLook(myAgent);

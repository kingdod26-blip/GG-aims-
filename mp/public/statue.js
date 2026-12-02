/* =============================================================
   Elite Force — statue.js  (unnumbered: after txf.js, before hud.js)

   THE TRAINING STATUE (Jack, 2026-12-02; PLAN-training-statue.md). A stone
   soldier in armour, three times a player's size, on the control block in
   the middle of the walled capacitor yard (`works`, the `control` box at
   -62, 0, top 4.5). PRACTICE RANGE ONLY.

   - 1000 HP; hit zones the same as a range bot's, scaled with it.
   - Everything counts: it rides in `localBots` as one more target, so every
     damage path on the range (guns, blade, bolts, grenades, fire, Salvo,
     Silvars' robots, TxF) already reaches it. Those paths place a target
     with `botY(b)` / `botS(b)` / `botHitZone(o, dir, b)` (weapons.js), which
     are the old numbers for a bot (base 0, scale 1).
   - Its `hp` is a setter: every `b.hp -= n` on it lands in statueDamage,
     which counts the hit, pops the number and, at 0, sets `alive` false
     BEFORE the caller's own `hp <= 0 && alive` kill branch runs, so no bot
     kill code ever touches it. `x` / `z` ignore writes (knockback).
   - A board over it: HP bar, damage numbers, DPS, total, hits, time to kill.
   - Broken: it crumbles to rubble and rebuilds 3 s later. No hits for 5 s:
     full HP and the counters start over.
   The range bots themselves are untouched (Jack's rule).
   ============================================================= */
const STATUE = { x: -62, z: 0, top: 4.5, ped: 0.6, s: 3, hpMax: 1000, rebuildMs: 3000, idleMs: 5000, map: 'works' };
const ST = {
  b: null,                 // the localBots entry
  root: null, model: null, ped: null, board: null, boardTex: null, boardCtx: null,
  col: null, pedCol: null,
  hp: STATUE.hpMax, total: 0, hits: 0, first: 0, last: 0, ttk: 0, brokeAt: 0,
  pops: [], rubble: [], dust: [], boardAt: 0, dirty: true,
};

/* ---------- materials ---------- */
function statueStoneTex(){
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#8d8a83'; g.fillRect(0, 0, 256, 256);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++){ const v = 110 + rnd() * 50 | 0, a = 0.08 + rnd() * 0.12;
    g.fillStyle = `rgba(${v},${v - 3},${v - 8},${a})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3); }
  for (let i = 0; i < 60; i++){ g.strokeStyle = `rgba(60,58,54,${0.05 + rnd() * 0.08})`; g.lineWidth = 0.6 + rnd();
    g.beginPath(); let x = rnd() * 256, y = rnd() * 256; g.moveTo(x, y);
    for (let k = 0; k < 4; k++){ x += (rnd() - 0.5) * 30; y += rnd() * 18; g.lineTo(x, y); } g.stroke(); }   // fine weathering cracks
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
  return t;
}
let _statueMats = null;
function statueMats(){
  if (_statueMats) return _statueMats;
  const tex = statueStoneTex();
  const m = (col, rough) => new THREE.MeshStandardMaterial({ color: col, map: tex, roughness: rough, metalness: 0 });
  _statueMats = { stone: m(0xb9b5ac, 0.93), dark: m(0x8e8b84, 0.95), worn: m(0xcfcac0, 0.9), base: m(0x9a978f, 0.96) };
  return _statueMats;
}

/* ---------- the model, in a player's units (1.8 m), scaled 3x by its root ---------- */
function statueModel(){
  const M = statueMats(), g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z);
    if (rx || ry || rz) o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  const cyl = (r0, r1, h, mat, x, y, z, rx, ry, rz, n) => add(new THREE.CylinderGeometry(r0, r1, h, n || 14), mat, x, y, z, rx, ry, rz);
  const sph = (r, mat, x, y, z, sx, sy, sz) => { const o = add(new THREE.SphereGeometry(r, 18, 12), mat, x, y, z); o.scale.set(sx || 1, sy || 1, sz || 1); return o; };
  /* a limb between two points, tapering r0 -> r1 */
  const limb = (a, b, r0, r1, mat) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
    const o = add(new THREE.CylinderGeometry(r1, r0, L, 12), mat, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return o; };
  /* legs: boots, greaves, knee cops, thigh plates (a firm, wide stance) */
  for (const s of [-1, 1]){
    const fx = s * 0.15;
    box(0.15, 0.1, 0.3, M.dark, fx, 0.05, -0.04);                        // boot sole
    box(0.13, 0.12, 0.2, M.stone, fx, 0.14, -0.01);                      // boot
    cyl(0.075, 0.065, 0.36, M.stone, fx, 0.38, 0);                       // greave
    box(0.1, 0.32, 0.03, M.worn, fx, 0.39, -0.07);                       // greave's front plate
    sph(0.07, M.worn, fx, 0.6, -0.04, 1, 1, 0.8);                        // knee cop
    cyl(0.095, 0.08, 0.34, M.stone, fx, 0.79, 0.0);                      // thigh
    box(0.14, 0.2, 0.04, M.worn, fx, 0.83, -0.08, -0.08, 0, 0);          // thigh plate
  }
  /* hips: belt, buckle, tassets, pouches */
  box(0.42, 0.14, 0.24, M.stone, 0, 1.0, 0);
  box(0.44, 0.05, 0.26, M.dark, 0, 1.07, 0);                             // belt
  box(0.07, 0.06, 0.02, M.worn, 0, 1.07, -0.135);                        // buckle
  for (const s of [-1, 1]){ box(0.15, 0.16, 0.03, M.worn, s * 0.12, 0.96, -0.13, -0.12, 0, s * 0.06);   // tassets
                            box(0.08, 0.09, 0.06, M.dark, s * 0.2, 1.02, 0.08); }                       // pouches
  /* torso: a breastplate swelling over the chest, a plastron, a backplate, a gorget */
  const chest = cyl(0.2, 0.17, 0.42, M.stone, 0, 1.3, 0, 0, 0, 0, 16); chest.scale.set(1.15, 1, 0.75);
  const plate = sph(0.2, M.worn, 0, 1.33, -0.05, 1.1, 1.15, 0.55);       // the breastplate's swell
  box(0.05, 0.28, 0.02, M.dark, 0, 1.3, -0.16);                          // its centre ridge
  for (let i = 0; i < 3; i++) box(0.3 - i * 0.03, 0.025, 0.02, M.dark, 0, 1.17 + i * 0.05, -0.145);   // fauld lames
  box(0.32, 0.34, 0.12, M.dark, 0, 1.33, 0.16);                          // backpack
  box(0.24, 0.08, 0.1, M.stone, 0, 1.53, 0.17);                          // its bedroll
  cyl(0.085, 0.1, 0.07, M.worn, 0, 1.53, 0);                             // gorget
  /* pauldrons, layered */
  for (const s of [-1, 1]){
    sph(0.12, M.worn, s * 0.25, 1.5, 0, 1.1, 0.75, 1);
    sph(0.11, M.stone, s * 0.28, 1.44, 0, 1.05, 0.55, 0.95);
    sph(0.1, M.worn, s * 0.3, 1.39, 0, 1, 0.4, 0.9);
  }
  /* head: a helmet with a brim, a visor slit, cheek guards, a crest ridge */
  cyl(0.055, 0.06, 0.07, M.stone, 0, 1.6, 0);                            // neck
  sph(0.11, M.stone, 0, 1.71, 0, 1, 1.05, 1.05);                         // head
  const helm = sph(0.13, M.worn, 0, 1.75, 0.01, 1, 0.95, 1.08); helm.scale.y = 0.9;
  cyl(0.15, 0.15, 0.02, M.worn, 0, 1.7, 0.02, 0, 0, 0, 20);             // brim
  box(0.17, 0.03, 0.02, M.dark, 0, 1.72, -0.125);                        // visor slit
  box(0.18, 0.05, 0.02, M.worn, 0, 1.68, -0.12);                         // visor
  for (const s of [-1, 1]) box(0.03, 0.09, 0.1, M.worn, s * 0.11, 1.65, -0.04);   // cheek guards
  box(0.025, 0.05, 0.24, M.worn, 0, 1.87, 0.01);                         // crest ridge
  /* arms at port arms: right hand on the grip at the hip, left hand at the
     left shoulder on the handguard, the rifle across the body */
  const R = { sh: [0.3, 1.4, 0], el: [0.3, 1.13, -0.1], ha: [0.12, 1.06, -0.2] };
  const L = { sh: [-0.3, 1.4, 0], el: [-0.33, 1.2, -0.17], ha: [-0.14, 1.42, -0.24] };
  for (const A of [R, L]){
    limb(A.sh, A.el, 0.065, 0.058, M.stone);                             // upper arm
    sph(0.06, M.worn, A.el[0], A.el[1], A.el[2]);                        // elbow cop
    limb(A.el, A.ha, 0.058, 0.05, M.worn);                               // vambrace
    sph(0.055, M.stone, A.ha[0], A.ha[1], A.ha[2], 1, 0.9, 1.1);         // gauntlet
  }
  /* the rifle, from the right hand up to the left */
  const gr = new THREE.Group(); g.add(gr);
  const a = new THREE.Vector3(...R.ha), b = new THREE.Vector3(...L.ha), mid = a.clone().add(b).multiplyScalar(0.5);
  gr.position.copy(mid); gr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  gr.position.z -= 0.06;
  const ga = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; gr.add(o); return o; };
  ga(new THREE.BoxGeometry(0.06, 0.3, 0.07), M.dark, 0, -0.02, 0);      // receiver
  ga(new THREE.BoxGeometry(0.05, 0.22, 0.05), M.stone, 0, 0.2, 0);      // handguard
  ga(new THREE.CylinderGeometry(0.013, 0.013, 0.22, 8), M.dark, 0, 0.42, 0);   // barrel
  ga(new THREE.CylinderGeometry(0.02, 0.018, 0.05, 8), M.dark, 0, 0.54, 0);    // muzzle
  ga(new THREE.BoxGeometry(0.05, 0.2, 0.08), M.stone, 0, -0.27, 0.02);  // stock
  ga(new THREE.BoxGeometry(0.04, 0.1, 0.05), M.dark, 0, -0.02, -0.07);  // magazine
  ga(new THREE.BoxGeometry(0.03, 0.12, 0.03), M.dark, 0, 0.0, 0.05);    // sight rail
  g.rotation.y = Math.PI;                                                 // faces south, toward the yard's main gate
  return g;
}
/* the pedestal, in world metres, standing on the control block */
function statuePedestal(){
  const M = statueMats(), g = new THREE.Group(), H = STATUE.ped;
  const add = (w, h, d, mat, y) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(3.2, 0.18, 2.6, M.dark, 0.09);
  add(2.9, H - 0.3, 2.3, M.base, 0.18 + (H - 0.3) / 2);
  add(3.0, 0.12, 2.4, M.worn, H - 0.06);
  /* a plaque on the south face */
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
  x.fillStyle = '#6f6c66'; x.fillRect(0, 0, 512, 96); x.strokeStyle = '#4c4a46'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 84);
  x.fillStyle = '#e8e3d8'; x.font = '700 42px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('TRAINING  ·  训练', 256, 50);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.34), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), roughness: 0.9 }));
  p.position.set(0, 0.18 + (H - 0.3) / 2, 1.151); g.add(p);
  return g;
}

/* ---------- the board over its head ---------- */
function statueBoardMake(){
  const c = document.createElement('canvas'); c.width = 512; c.height = 220;
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(6.4, 2.75, 1); sp.renderOrder = 960;
  ST.boardCtx = c.getContext('2d'); ST.boardTex = tex; return sp;
}
function statueBoardDraw(now){
  const g = ST.boardCtx; if (!g) return;
  const W = 512, H = 220; g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(8,12,18,0.78)'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
  g.fillStyle = '#e8ecef'; g.font = '700 26px "Barlow Condensed", Arial'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('TRAINING STATUE', 18, 26);
  const f = Math.max(0, ST.hp / STATUE.hpMax), alive = ST.b && ST.b.alive;
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(18, 48, W - 36, 30);
  g.fillStyle = !alive ? '#5a5f66' : f > 0.5 ? '#27ff9e' : f > 0.25 ? '#ffb648' : '#ff4d4d'; g.fillRect(18, 48, (W - 36) * f, 30);
  g.fillStyle = '#0b1016'; g.font = '700 22px "Barlow Condensed", Arial'; g.textAlign = 'center';
  g.fillText(alive ? `${Math.ceil(ST.hp)} / ${STATUE.hpMax}` : 'REBUILDING…', W / 2, 64);
  const span = ST.first ? Math.max(0.25, ((alive ? ST.last : ST.brokeAt) - ST.first) / 1000) : 0;
  const dps = span ? ST.total / span : 0;
  const cell = (label, val, x) => { g.textAlign = 'left'; g.fillStyle = 'rgba(232,236,239,0.6)'; g.font = '600 18px "Barlow Condensed", Arial'; g.fillText(label, x, 108);
    g.fillStyle = '#ffffff'; g.font = '700 34px "Barlow Condensed", Arial'; g.fillText(val, x, 142); };
  cell('DPS', dps ? dps.toFixed(0) : '–', 18);
  cell('TOTAL', ST.total ? String(Math.round(ST.total)) : '–', 140);
  cell('HITS', ST.hits ? String(ST.hits) : '–', 272);
  cell('TIME TO KILL', ST.ttk ? (ST.ttk / 1000).toFixed(2) + 's' : '–', 360);
  g.fillStyle = 'rgba(232,236,239,0.45)'; g.font = '600 16px "Barlow Condensed", Arial'; g.textAlign = 'left';
  g.fillText('Resets after 5 s without a hit · practice only', 18, 196);
  ST.boardTex.needsUpdate = true;
}

/* ---------- damage numbers ---------- */
function statuePop(n, now){
  /* hits inside 70 ms (a shotgun's pellets, burn and laser ticks) fold into one number */
  const last = ST.pops[ST.pops.length - 1];
  if (last && now - last.t0 < 70){ last.n += n; statuePopDraw(last); return; }
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, depthTest: false, fog: false }));
  sp.scale.set(1.6, 0.8, 1); sp.renderOrder = 961;
  const top = STATUE.top + STATUE.ped, k = STATUE.s;
  sp.position.set(STATUE.x + (Math.random() - 0.5) * 1.6, top + (0.9 + Math.random() * 0.8) * k, STATUE.z + (Math.random() - 0.5) * 1.2);
  scene.add(sp);
  const p = { sp, c, n, t0: now, y0: sp.position.y }; ST.pops.push(p); statuePopDraw(p);
}
function statuePopDraw(p){
  const g = p.c.getContext('2d'); g.clearRect(0, 0, 128, 64);
  const big = p.n >= 50;
  g.font = `800 ${big ? 46 : 38}px "Barlow Condensed", Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(String(Math.round(p.n)), 64, 34);
  g.fillStyle = big ? '#ffd24a' : '#ffffff'; g.fillText(String(Math.round(p.n)), 64, 34);
  p.sp.material.map.needsUpdate = true;
}

/* ---------- the target itself ---------- */
function statueDamage(d){
  if (!ST.b || !ST.b.alive || !(d > 0)) return;
  const now = performance.now();
  if (!ST.first) ST.first = now;
  ST.last = now; ST.hits++; ST.total += Math.min(d, ST.hp); ST.hp -= d;
  statuePop(d, now); ST.dirty = true;
  if (ST.hp <= 0){ ST.hp = 0; statueBreak(now); }
}
function statueEntry(){
  const b = { statue: true, mesh: ST.root, alive: true, y: STATUE.top + STATUE.ped, s: STATUE.s };
  Object.defineProperty(b, 'hp', { get: () => ST.hp, set: v => statueDamage(ST.hp - v), enumerable: true });
  Object.defineProperty(b, 'x', { get: () => STATUE.x, set: () => {}, enumerable: true });   // nothing moves a statue
  Object.defineProperty(b, 'z', { get: () => STATUE.z, set: () => {}, enumerable: true });
  return b;
}
function statueReset(keepTtk){
  ST.hp = STATUE.hpMax; ST.total = 0; ST.hits = 0; ST.first = 0; ST.last = 0;
  if (!keepTtk) ST.ttk = 0; ST.dirty = true;
}
function statueBuild(){
  if (ST.root) return;
  ST.root = new THREE.Group();
  ST.ped = statuePedestal(); ST.ped.position.set(STATUE.x, STATUE.top, STATUE.z); ST.root.userData.ped = ST.ped;
  ST.model = statueModel();
  ST.root.add(ST.model); ST.root.position.set(STATUE.x, STATUE.top + STATUE.ped, STATUE.z); ST.root.scale.setScalar(STATUE.s);
  ST.board = statueBoardMake(); ST.board.position.set(STATUE.x, STATUE.top + STATUE.ped + 1.95 * STATUE.s + 1.7, STATUE.z);
}
/* On the range only, on the map it was placed on. Called at the end of spawnLocalBots. */
function statueAdd(){
  if (gameMode === 'mp' || !currentMap || currentMap.id !== STATUE.map) { statueRemove(); return; }
  statueBuild();
  if (!ST.root.parent) scene.add(ST.root);
  if (!ST.ped.parent) scene.add(ST.ped);
  if (!ST.board.parent) scene.add(ST.board);
  if (!wallMeshes.includes(ST.ped)) ST.ped.traverse(o => { if (o.isMesh && !wallMeshes.includes(o)) wallMeshes.push(o); });
  const H = STATUE.top, P = STATUE.ped, S = STATUE.s;
  /* collision: the pedestal, and the body (a player's 0.8 m box, scaled) */
  for (const c of [ST.pedCol, ST.col]){ const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); }
  ST.pedCol = { minx: STATUE.x - 1.6, maxx: STATUE.x + 1.6, minz: STATUE.z - 1.3, maxz: STATUE.z + 1.3, miny: H, maxy: H + P, statue: true };
  ST.col = { minx: STATUE.x - 0.33 * S, maxx: STATUE.x + 0.33 * S, minz: STATUE.z - 0.25 * S, maxz: STATUE.z + 0.25 * S, miny: H + P, maxy: H + P + 1.9 * S, statue: true };
  colliders.push(ST.pedCol, ST.col);
  statueRubbleClear(); ST.model.visible = true;
  statueReset(false);
  ST.b = statueEntry();
  if (!localBots.includes(ST.b)) localBots.push(ST.b);
  statueBoardDraw(performance.now());
}
function statueRemove(){
  if (!ST.root) return;
  for (const o of [ST.root, ST.ped, ST.board]) if (o && o.parent) o.parent.remove(o);
  ST.ped.traverse(o => { const i = wallMeshes.indexOf(o); if (i >= 0) wallMeshes.splice(i, 1); });
  for (const c of [ST.pedCol, ST.col]){ const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); }
  if (ST.b){ const i = localBots.indexOf(ST.b); if (i >= 0) localBots.splice(i, 1); ST.b = null; }
  for (const p of ST.pops){ scene.remove(p.sp); p.sp.material.map.dispose(); p.sp.material.dispose(); } ST.pops.length = 0;
  statueRubbleClear();
}

/* ---------- crumbling, and building back ---------- */
function statueBreak(now){
  const b = ST.b; b.alive = false;
  if (typeof extinguish === 'function') extinguish(b);
  ST.ttk = now - ST.first; ST.brokeAt = now;
  /* rubble from the statue's own pieces: a stone block where each one was */
  ST.root.updateMatrixWorld(true);
  const M = statueMats(), wp = new THREE.Vector3(), floorY = STATUE.top + STATUE.ped;
  const parts = []; ST.model.traverse(o => { if (o.isMesh) parts.push(o); });
  for (const o of parts){
    o.getWorldPosition(wp);
    const n = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++){
      const sz = 0.18 + Math.random() * 0.32;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), Math.random() < 0.5 ? M.stone : M.dark);
      m.position.copy(wp).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4));
      m.castShadow = true; scene.add(m);
      const out = new THREE.Vector3(m.position.x - STATUE.x, 0, m.position.z - STATUE.z).normalize();
      ST.rubble.push({ m, home: m.position.clone(), v: new THREE.Vector3(out.x * (1 + Math.random() * 3), 1 + Math.random() * 3, out.z * (1 + Math.random() * 3)),
        spin: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3), r: sz, floor: floorY, rest: null });
    }
  }
  ST.model.visible = false;
  for (let i = 0; i < 14; i++) statueDust(STATUE.x + (Math.random() - 0.5) * 2.5, floorY + Math.random() * 4, STATUE.z + (Math.random() - 0.5) * 2.5, now);
  if (typeof Sfx !== 'undefined' && Sfx.land) Sfx.land();
  ST.dirty = true;
}
function statueDust(x, y, z, now){
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xb8b2a6, transparent: true, opacity: 0.45, depthWrite: false }));
  sp.position.set(x, y, z); const s0 = 1 + Math.random() * 1.5; sp.scale.set(s0, s0, 1); scene.add(sp);
  ST.dust.push({ sp, t0: now, s0 });
}
function statueRubbleClear(){
  for (const r of ST.rubble){ scene.remove(r.m); r.m.geometry.dispose(); } ST.rubble.length = 0;
  for (const d of ST.dust){ scene.remove(d.sp); d.sp.material.dispose(); } ST.dust.length = 0;
}
function statueRebuild(){
  statueRubbleClear(); ST.model.visible = true;
  statueReset(true); ST.b.alive = true; ST.dirty = true;
}

/* ---------- every frame on the range (loop.js) ---------- */
function statueFrame(dt){
  if (!ST.b || !ST.root || !ST.root.parent) return;
  const now = performance.now();
  /* idle: no hit for 5 s and it is whole again */
  if (ST.b.alive && ST.first && now - ST.last > STATUE.idleMs) statueReset(true);
  /* broken: the rubble falls, then at 2.4 s flies back to where it was */
  if (!ST.b.alive){
    const t = now - ST.brokeAt, back = STATUE.rebuildMs - 600;
    for (const r of ST.rubble){
      if (t < back){
        if (!r.rest){ r.v.y -= 14 * dt; r.m.position.addScaledVector(r.v, dt);
          r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
          const onBlock = Math.abs(r.m.position.x - STATUE.x) < 5.5 && Math.abs(r.m.position.z - STATUE.z) < 4;
          const fy = (onBlock ? STATUE.top : 0) + r.r * 0.6;
          if (r.m.position.y <= fy){ r.m.position.y = fy; if (Math.abs(r.v.y) < 2) r.rest = r.m.position.clone(); else { r.v.y *= -0.3; r.v.x *= 0.5; r.v.z *= 0.5; } } }
        if (!r.from) r.from = null;
      } else {
        if (!r.from) r.from = r.m.position.clone();
        const k = Math.min(1, (t - back) / 600), e = k * k * (3 - 2 * k);
        r.m.position.lerpVectors(r.from, r.home, e); r.m.rotation.x *= 0.9; r.m.rotation.y *= 0.9; r.m.rotation.z *= 0.9;
      }
    }
    if (t >= STATUE.rebuildMs) statueRebuild();
  }
  for (let i = ST.dust.length - 1; i >= 0; i--){ const d = ST.dust[i], k = (now - d.t0) / 1400;
    if (k >= 1){ scene.remove(d.sp); d.sp.material.dispose(); ST.dust.splice(i, 1); continue; }
    d.sp.position.y += dt * 0.6; const s = d.s0 * (1 + k * 1.5); d.sp.scale.set(s, s, 1); d.sp.material.opacity = 0.45 * (1 - k); }
  /* the numbers rise and fade */
  for (let i = ST.pops.length - 1; i >= 0; i--){ const p = ST.pops[i], k = (now - p.t0) / 900;
    if (k >= 1){ scene.remove(p.sp); p.sp.material.map.dispose(); p.sp.material.dispose(); ST.pops.splice(i, 1); continue; }
    p.sp.position.y = p.y0 + k * 1.6; p.sp.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4; }
  /* the board, ~10 times a second while something changes */
  if ((ST.dirty || ST.first) && now - ST.boardAt > 100){ ST.boardAt = now; ST.dirty = false; statueBoardDraw(now); }
}

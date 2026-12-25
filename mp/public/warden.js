/* =============================================================
   Elite Force — warden.js  (unnumbered: after mamba.js, before statue.js)

   典狱长 WARDEN (Jack's design, 2026-12-02; PLAN-characters.md section 11;
   built 2026-12-25). His look is drawn.js OP_LOOKS.warden; his numbers are
   robots.js WARDEN, shared with the server.

   - Passive, IRON GRIP: less damage from blades and close fire, a little less
     from everything else; whoever his gun or blade hits is slowed for 1s.
   - V, SHOCK COLLAR: bends a little toward an enemy near its line. The first it
     meets wears it: 30 damage, 40% slower for 3s. Where it breaks it shocks
     whoever is close, for less.
   - G, ENHANCE: 4s of +30% speed, damage, resistance and fire rate.
   - X, THE RADIATION SEARCHLIGHT: comes out lit, for up to 8s; X again (or any
     other weapon) puts it away. A cone 40m long, 8m wide at its end: enemies in
     it show through walls, and burn if the light really reaches them.

   In a match the server owns the cooldowns, the collar's flight, every point
   of damage and who is slowed. What the light SHOWS is worked out here, from
   your own aim. On the range it all runs here; the targets take the damage
   and are never moved or slowed (the bots are left alone).
   ============================================================= */
const WD_ME = () => typeof myAgent !== 'undefined' && myAgent === 'warden';
const WD_AMBER = 0xffa62e, WD_SHOCK = 0x7fd4ff;
const wd = {
  collarAt: 0, rageUntil: 0, rageAt: 0,        // ready-again times, performance.now ms
  lightOn: false, lightUntil: 0, lightAt: 0, back: 0, burnAt: 0,
  slows: [], shockUntil: 0, burnUntil: 0,      // done to me
  collars: [], worn: [], fx: [], beams: new Map(), rages: new Map(), seq: 1,
};
const wdFree = () => typeof training === 'function' && training('noCooldown');
const wdReady = () => gameState === 'playing' && me.alive && !paused && mbLive() && !bcDazed() && !(typeof ghPlucking === 'function' && ghPlucking()) && !(typeof airShocked === 'function' && airShocked());
function wdRage(){ return WD_ME() && performance.now() < wd.rageUntil; }
function wdDmgMul(){ return wdRage() ? WARDEN.rage.mul : 1; }
function wdRateMul(w){ return wdRage() && !w.melee && !w.ability ? WARDEN.rage.mul : 1; }     // guns only
function wdTakeMul(){ return WD_ME() ? WARDEN.grip.mul * (wdRage() ? WARDEN.rage.takeMul : 1) : 1; }   // the range's falls
/* my speed: the strongest slow on me, and Enhance */
function wdSpeedMul(){
  const now = performance.now(); let k = 1;
  for (let i = wd.slows.length - 1; i >= 0; i--){ const s = wd.slows[i]; if (s.until <= now) wd.slows.splice(i, 1); else k = Math.min(k, s.k); }
  return k * (wdRage() ? WARDEN.rage.mul : 1);
}
function wdLightReady(){ return wdFree() || performance.now() >= wd.lightAt; }
function wdCure(){ wd.slows.length = 0; wd.shockUntil = wd.burnUntil = 0; wd.rageUntil = 0; }
function wdClearField(){
  for (const c of wd.collars) wdDrop(c.mesh); wd.collars.length = 0;
  for (const c of wd.worn) wdDrop(c.mesh); wd.worn.length = 0;
  for (const f of wd.fx) wdDrop(f.g); wd.fx.length = 0;
  for (const b of wd.beams.values()) wdDrop(b.g); wd.beams.clear();
  for (const r of wd.rages.values()) wdDrop(r.g); wd.rages.clear();
}
function wdReset(){
  wdCure(); wdClearField(); wd.lightOn = false; wd.collarAt = wd.rageAt = wd.lightAt = 0; wdScreen();
}
function wdDrop(g){ if (g.parent) g.parent.remove(g); g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.material && o.material.userData.own) o.material.dispose(); }); }
const wdMat = (color, opacity, extra) => { const m = new THREE.MeshBasicMaterial(Object.assign({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }, extra || {})); m.userData.own = true; return m; };

/* ---------- the keys ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'wcollar') return wdCollarKey();
    if (k === 'wrage') return wdRageKey();
    if (k === 'wlight') return wdLightKey();
    return _useAgentKey(k); }; }

/* ================= V: THE SHOCK COLLAR ================= */
function wdCollarKey(){
  if (!wdReady()) return;
  const now = performance.now(), C = WARDEN.collar;
  if (!wdFree() && now < wd.collarAt){ Sfx.empty(); return; }
  if (!wdFree()) wd.collarAt = now + C.cdMs;
  const d = bcAim(), o = camera.position.clone().addScaledVector(d, 0.05), id = (wd.seq = (wd.seq + 1) & 0xffff) || 1;
  const show = new THREE.Vector3(-0.22, -0.2, -0.5).applyQuaternion(camera.quaternion).add(camera.position);   // it leaves the left hand
  wdCollarFly(id, 'me', o, d, show); gunKick = Math.max(gunKick, 0.7); Sfx.collarThrow();
  if (gameMode === 'mp' && socket) socket.emit('wcollar', { id, ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z });
  updateHUD();
}
/* The collar: two steel halves on a hinge, a black lining, a lock box with a
   light and two electrodes on the inside. */
const M_WDSTEEL = () => dmatL('wdsteel', [0.30, 0.31, 0.33], 0.9, 0.32, 1), M_WDARC = () => dmat('wdarc', 0x1a3a48, 0.0, 0.3, { emissive: WD_SHOCK, emissiveIntensity: 2.2 });
function makeCollarMesh(){
  const g = new THREE.Group(), st = M_WDSTEEL(), dk = M_DARK(), arc = M_WDARC(), R = 0.088;
  const ring = (m, r, tube, a0, len, sy) => { const geo = new THREE.TorusGeometry(r, tube, 10, 40, len); geo.scale(1, 1, sy); const o = new THREE.Mesh(geo, m); o.rotation.z = a0; g.add(o); return o; };
  const box = (m, w, h, d, x, y, z, rz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rz) o.rotation.z = rz; g.add(o); return o; };
  ring(st, R, 0.0085, 0.16, Math.PI - 0.26, 2.0); ring(st, R, 0.0085, Math.PI + 0.10, Math.PI - 0.26, 2.0);    // the two halves
  ring(dk, R - 0.0075, 0.006, 0, Math.PI * 2, 2.1);                                                            // the lining
  for (const s of [-1, 1]) ring(arc, R + 0.004, 0.0022, 0, Math.PI * 2, 1).position.z = s * 0.0125;             // a live wire round each edge
  { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.042, 14), dk); h.rotation.x = Math.PI / 2; h.position.set(-R - 0.004, 0, 0); g.add(h); }   // the hinge
  box(dk, 0.030, 0.044, 0.040, R + 0.008, 0, 0); box(st, 0.004, 0.030, 0.026, R + 0.0245, 0, 0); box(arc, 0.003, 0.008, 0.012, R + 0.0268, 0.006, 0);   // the lock box, its plate and light
  for (const a of [0.9, Math.PI - 0.9, Math.PI + 0.9, -0.9]){ const x = Math.cos(a), y = Math.sin(a), b = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 10), dk); b.position.set(x * (R + 0.008), y * (R + 0.008), 0); b.rotation.z = a - Math.PI / 2; g.add(b); }   // rivets
  for (const s of [-1, 1]) box(arc, 0.010, 0.005, 0.005, R - 0.017, s * 0.009, 0);                             // the electrodes
  return g;
}
function wdCollarFly(id, by, pos, dir, show){
  const mesh = makeCollarMesh(); mesh.position.copy(show || pos); scene.add(mesh);
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.03, 8, 28), wdMat(WD_SHOCK, 0.22)); mesh.add(glow); mesh.scale.setScalar(1.35);
  wd.collars.push({ id, by, mesh, pos: pos.clone(), dir: dir.clone(), off: show ? show.clone().sub(pos) : new THREE.Vector3(), left: WARDEN.collar.range, t: 0 });
}
function wdCollarsFrame(dt){
  const C = WARDEN.collar;
  for (let i = wd.collars.length - 1; i >= 0; i--){
    const c = wd.collars[i], step = Math.min(C.speed * dt, c.left); c.t += dt; c.off.multiplyScalar(Math.exp(-dt * 14));
    if (c.stopped){ if (c.t > c.stopped + 0.6){ wdDrop(c.mesh); wd.collars.splice(i, 1); } continue; }   // waiting on the server's word
    if (gameMode !== 'mp') wardenSteer(c.pos, c.dir, localBots.filter(b => b.alive && wdOpen(c.pos, b)).map(b => ({ x: b.x, y: botY(b) + 1.08 * botS(b), z: b.z })), dt);   // in a match the server steers it ('wcturn')
    _bcRay.set(c.pos, c.dir); _bcRay.far = step + 0.1;
    const w = _bcRay.intersectObjects(wallMeshes, false)[0]; let best = w ? w.distance : Infinity, hit = null;
    if (c.dir.y < 0) best = Math.min(best, c.pos.y / -c.dir.y);
    if (gameMode !== 'mp') for (const b of localBots){ if (!b.alive) continue;
      const r = C.bodyR * botS(b), y = botY(b), h = segBoxHit(c.pos, c.dir, step + 0.1, { minx: b.x - r, maxx: b.x + r, miny: y, maxy: y + 1.8 * botS(b), minz: b.z - r, maxz: b.z + r });
      if (h && h.t < best){ best = h.t; hit = b; } }
    const go = Math.min(step, Math.max(0, best)); c.pos.addScaledVector(c.dir, go); c.left -= go;
    c.mesh.position.copy(c.pos).add(c.off); c.mesh.rotation.set(Math.PI / 2 - 0.25, 0, c.t * 26);          // it spins flat, like a discus
    if (best > step && c.left > 0) continue;
    if (best > step) hit = null;
    if (gameMode === 'mp'){ c.stopped = c.t; continue; }
    wdDrop(c.mesh); wd.collars.splice(i, 1); wdBreakFx(c.pos); Sfx.collarHit({ x: c.pos.x, z: c.pos.z }, true);
    const from = c.pos.clone().addScaledVector(c.dir, -0.1); from.y = Math.max(0.1, from.y);
    const near = localBots.filter(b => { if (!b.alive || b === hit) return false; const s = botS(b), y = botY(b);
      return Math.hypot(b.x - from.x, Math.max(y + 0.2, Math.min(y + 1.7 * s, from.y)) - from.y, b.z - from.z) <= C.shock.radius && wdOpen(from, b); });
    if (hit){ wdWear(hit.mesh, botS(hit)); wdRangeHurt(hit, C.dmg); }
    for (const b of near) wdRangeHurt(b, C.shock.dmg);
  }
}
/* nothing solid between a point and a target's chest (the range) */
function wdOpen(from, b){
  const v = new THREE.Vector3(b.x, botY(b) + 1.08 * botS(b), b.z).sub(from), l = v.length(); if (l < 0.05) return true;
  _bcRay.set(from, v.divideScalar(l)); _bcRay.far = l - 0.05; return !_bcRay.intersectObjects(wallMeshes, false)[0];
}
/* the server bent it: put it on the new line where it already is along it, eased so it does not jump */
function onWcTurn(d){
  if (!d) return;
  const c = wd.collars.find(q => q.id === d.id && (d.by === myId ? q.by === 'me' : q.by === d.by)); if (!c || c.stopped) return;
  const at = new THREE.Vector3(d.x, d.y, d.z), was = c.pos.clone(); c.dir.set(d.dx, d.dy, d.dz).normalize();
  c.pos.copy(at).addScaledVector(c.dir, Math.max(0, was.clone().sub(at).dot(c.dir))); c.off.add(was.sub(c.pos));
}
/* it breaks: a burst of arcs, a bubble and a ring as wide as the shock really is */
function wdBreakFx(at){
  wdSparkFx(at, 1.2); const g = new THREE.Group(), r = WARDEN.collar.shock.radius; g.position.copy(at);
  const pos = []; for (let i = 0; i < 14; i++){ const a = i / 14 * Math.PI * 2 + Math.random() * 0.3, e = (Math.random() - 0.35) * 0.9; let p = new THREE.Vector3();
    for (let k = 1; k <= 6; k++){ const q = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(k / 6); if (k < 6) q.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.16)); pos.push(p.x, p.y, p.z, q.x, q.y, q.z); p = q; } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lm = new THREE.LineBasicMaterial({ color: 0xc4ecff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }); lm.userData.own = true; g.add(new THREE.LineSegments(geo, lm));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), wdMat(WD_SHOCK, 0.16)), ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 48), wdMat(0xc4ecff, 0.16)); ring.rotation.x = Math.PI / 2; g.add(ball, ring);
  g.scale.setScalar(0.1); scene.add(g); wd.fx.push({ g, t: 0, ms: 380, r, mats: [lm, ball.material, ring.material] });
}
/* the server flew it to its end */
function onWcEnd(d){
  if (!d) return;
  const mine = d.by === myId, i = wd.collars.findIndex(c => c.id === d.id && (mine ? c.by === 'me' : c.by === d.by));
  if (i >= 0){ wdDrop(wd.collars[i].mesh); wd.collars.splice(i, 1); }
  const at = new THREE.Vector3(d.x, d.y, d.z); wdBreakFx(at); Sfx.collarHit({ x: d.x, z: d.z }, true);
  const o = d.t && others.get(d.t); if (o && o.mesh) wdWear(o.mesh, 1);
}
/* locked round a neck, sparking, until the slow ends */
function wdWear(parent, s){
  for (let i = wd.worn.length - 1; i >= 0; i--) if (wd.worn[i].parent === parent){ wdDrop(wd.worn[i].mesh); wd.worn.splice(i, 1); }
  const m = makeCollarMesh(); m.rotation.x = Math.PI / 2; m.position.set(0, 1.575, 0.005); m.scale.setScalar(1.12);
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.035, 8, 28), wdMat(WD_SHOCK, 0.3)); m.add(glow); parent.add(m);
  wd.worn.push({ parent, mesh: m, glow, until: performance.now() + WARDEN.collar.slowMs, spark: 0 });
}
function wdWornFrame(){
  const now = performance.now();
  for (let i = wd.worn.length - 1; i >= 0; i--){
    const c = wd.worn[i];
    if (now >= c.until || !c.parent.visible || !c.parent.parent){ wdDrop(c.mesh); wd.worn.splice(i, 1); continue; }
    c.glow.material.opacity = 0.12 + Math.random() * 0.35;
    if (now >= c.spark){ c.spark = now + 220; wdSparkFx(c.mesh.getWorldPosition(new THREE.Vector3()), 0.45); }
  }
}
/* jagged arcs thrown out from a point, gone in a fifth of a second */
function wdSparkFx(at, size){
  const g = new THREE.Group(); g.position.copy(at); const pos = [];
  for (let i = 0; i < 9; i++){
    const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), p = new THREE.Vector3();
    for (let k = 0; k < 4; k++){ pos.push(p.x, p.y, p.z); p.addScaledVector(d, 0.10 * size).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.11 * size)); pos.push(p.x, p.y, p.z); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lm = new THREE.LineBasicMaterial({ color: 0xd8f3ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }); lm.userData.own = true;
  g.add(new THREE.LineSegments(geo, lm)); const pop = new THREE.Mesh(new THREE.SphereGeometry(0.16 * size, 12, 8), wdMat(WD_SHOCK, 0.6)); g.add(pop);
  scene.add(g); wd.fx.push({ g, t: 0, ms: 200, mats: [lm, pop.material] });
}
function wdFxFrame(dt){
  for (let i = wd.fx.length - 1; i >= 0; i--){ const f = wd.fx[i]; f.t += dt * 1000; const k = f.t / f.ms;
    if (k >= 1){ wdDrop(f.g); wd.fx.splice(i, 1); continue; }
    if (f.r){ f.g.scale.setScalar(f.r * (0.1 + 0.9 * (1 - Math.pow(1 - k, 3)))); f.mats[0].opacity = 1 - k; f.mats[1].opacity = 0.16 * (1 - k); f.mats[2].opacity = 0.8 * (1 - k); continue; }   // the break: out to the shock's real reach
    f.g.scale.setScalar(0.7 + k * 0.8); f.mats[0].opacity = 1 - k; f.mats[1].opacity = 0.6 * (1 - k); }
}
/* the range: damage to a target, as every other ability does it */
function wdRangeHurt(b, dmg){
  b.hp -= dmg * wdDmgMul(); hitmark('torso'); Sfx.hit('torso');
  if (b.hp <= 0 && b.alive){ b.alive = false; b.mesh.visible = false; extinguish(b); localKills++; creditKill(); updateHUD(); setTimeout(() => respawnLocalBot(b), 2000); }
}

/* ================= G: ENHANCE ================= */
function wdRageKey(){
  if (!wdReady()) return;
  const now = performance.now(), R = WARDEN.rage;
  if (now < wd.rageUntil || (!wdFree() && now < wd.rageAt)){ Sfx.empty(); return; }
  wd.rageUntil = now + R.ms; wd.rageAt = wd.rageUntil + R.cdMs; Sfx.enhance(); landV -= 0.4;
  if (gameMode === 'mp' && socket) socket.emit('wrage');
  updateHUD();
}
/* on someone else: a dark red ring at the feet and a band of heat rising off him */
function onWRageFx(d){
  if (!d || d.id === myId) return;
  const old = wd.rages.get(d.id); if (old) wdDrop(old.g);
  const g = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40), wdMat(0xff2a1c, 0.7)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  const bands = [0, 1, 2].map(i => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.44, 0.34, 26, 1, true), wdMat(0xff3a20, 0.2)); m.userData.k = i / 3; g.add(m); return m; });
  scene.add(g); wd.rages.set(d.id, { g, ring, bands, until: performance.now() + d.ms });
  const o = others.get(d.id); if (o) Sfx.enhance({ x: o.mesh.position.x, z: o.mesh.position.z });
}
function wdRagesFrame(){
  const now = performance.now();
  for (const [id, r] of wd.rages){
    const o = others.get(id); if (now >= r.until || !o || !o.mesh.visible){ wdDrop(r.g); wd.rages.delete(id); continue; }
    r.g.position.copy(o.mesh.position); const f = Math.min(1, (r.until - now) / 400);
    r.ring.material.opacity = (0.5 + 0.2 * Math.sin(now / 70)) * f;
    for (const b of r.bands){ const k = (now / 900 + b.userData.k) % 1; b.position.y = 0.1 + k * 1.7; b.material.opacity = 0.24 * Math.sin(k * Math.PI) * f; }
  }
}

/* ================= X: THE RADIATION SEARCHLIGHT ================= */
function wdLightKey(){
  if (currentWeapon === SEARCH){ wdLightOff(); return; }               // X again: put it away
  if (!wdReady()) return;
  if (!wdLightReady()){ Sfx.empty(); return; }
  if (medOn() || plating()){ Sfx.empty(); return; }
  const was = currentWeapon, now = performance.now(); wd.lightAt = 0; abilityTick(); switchWeapon(SEARCH);
  if (currentWeapon !== SEARCH) return;
  wd.back = was; wd.lightOn = true; wd.lightUntil = now + WARDEN.light.ms; wd.burnAt = now + WARDEN.light.tickMs / 2; aiming = false; Sfx.lampOn();
  if (gameMode === 'mp' && socket) socket.emit('wlight');
  updateHUD();
}
function wdLightOff(){
  if (wd.lightOn){ wd.lightOn = false; wd.lightAt = performance.now() + WARDEN.light.cdMs; Sfx.lampOff(); if (gameMode === 'mp' && socket) socket.emit('wlightoff'); }
  abilityTick();
  if (currentWeapon === SEARCH) switchWeapon(canEquip(wd.back) && !abilitySpent(wd.back) && !WEAPONS[wd.back].ability ? wd.back : fallbackWeapon());
  updateHUD();
}
/* is this body in my light? Through walls and all (Jack, 2026-12-25: cover
   saves you from the burn, not from being seen). Held a moment, so the edge of
   the cone does not flicker. */
function wdLit(o, x, y, z, s){
  if (!wd.lightOn) return false;
  const now = performance.now(), d = bcAim();
  if (wardenCone(camera.position, d, x, y + 1.08 * (s || 1), z) || wardenCone(camera.position, d, x, y + 1.65 * (s || 1), z)) o.wdSeen = now + 250;
  return (o.wdSeen || 0) > now;
}
function wdLightFrame(){
  if (!wd.lightOn){ if (currentWeapon === SEARCH) wdLightOff(); return; }
  const now = performance.now(), L = WARDEN.light;
  if (currentWeapon !== SEARCH || !me.alive || now >= wd.lightUntil || gameState !== 'playing'){ wdLightOff(); return; }
  if (gameMode === 'mp' || now < wd.burnAt) return;
  wd.burnAt += L.tickMs; const o = camera.position, d = bcAim();
  for (const b of localBots){ if (!b.alive) continue;
    const s = botS(b), y = botY(b);
    for (const h of [1.08, 1.65]){ const q = new THREE.Vector3(b.x, y + h * s, b.z); if (!wardenCone(o, d, q.x, q.y, q.z)) continue;
      const v = q.sub(o), len = v.length(); _bcRay.set(o, v.divideScalar(len)); _bcRay.far = len - 0.05;
      if (_bcRay.intersectObjects(wallMeshes, false)[0]) continue;
      wdRangeHurt(b, L.dps * L.tickMs / 1000); break; } }
}
/* the beam: two cones of amber light, bright at the lamp and gone at 40m, and
   a pool of light on whatever its middle meets */
let wdBeamGeo = null;
function wdBeamMake(){
  if (!wdBeamGeo){
    wdBeamGeo = [1, 0.45].map(k => { const L = WARDEN.light, n = 40, rows = 10, pos = [], col = [], idx = [];
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= n; j++){ const t = i / rows, a = j / n * Math.PI * 2, r = (0.10 + (L.endW / 2 - 0.10) * t) * k, b = Math.pow(1 - t, 1.6);
        pos.push(Math.cos(a) * r, Math.sin(a) * r, -t * L.range); col.push(b, b, b); }
      for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++){ const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.userData.shared = true; return g; });
    wdBeamGeo.push(new THREE.CircleGeometry(1, 40)); const c = [], p = wdBeamGeo[2].attributes.position; for (let i = 0; i < p.count; i++){ const v = i ? 0 : 1; c.push(v, v, v); }
    wdBeamGeo[2].setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); wdBeamGeo[2].userData.shared = true;
  }
  const g = new THREE.Group(), cone = new THREE.Group(), mats = [wdMat(WD_AMBER, 0.16, { vertexColors: true }), wdMat(0xffd890, 0.20, { vertexColors: true }), wdMat(WD_AMBER, 0.5, { vertexColors: true })];
  for (let i = 0; i < 2; i++){ const m = new THREE.Mesh(wdBeamGeo[i], mats[i]); m.frustumCulled = false; cone.add(m); }
  const pool = new THREE.Mesh(wdBeamGeo[2], mats[2]); pool.frustumCulled = false; g.add(cone, pool); scene.add(g);
  return { g, cone, pool, mats, t: Math.random() * 9 };
}
const _wdQ = new THREE.Quaternion(), _wdF = new THREE.Vector3(0, 0, -1), _wdZ = new THREE.Vector3(0, 0, 1);
function wdBeamPlace(b, from, eye, dir, own){
  b.cone.position.copy(from); b.cone.quaternion.copy(_wdQ.setFromUnitVectors(_wdF, dir));
  const f = 0.93 + 0.07 * Math.sin(performance.now() / 31);
  b.mats[0].opacity = (own ? 0.11 : 0.18) * f; b.mats[1].opacity = (own ? 0.10 : 0.24) * f;
  _bcRay.set(eye, dir); _bcRay.far = WARDEN.light.range;
  const h = _bcRay.intersectObjects(wallMeshes, false)[0]; let t = h ? h.distance : Infinity, n = h && h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null;
  if (dir.y < -1e-3 && eye.y / -dir.y < t){ t = eye.y / -dir.y; n = new THREE.Vector3(0, 1, 0); }
  b.pool.visible = !!n && t < WARDEN.light.range; if (!b.pool.visible) return;
  if (n.dot(dir) > 0) n.negate();
  b.pool.position.copy(eye).addScaledVector(dir, t).addScaledVector(n, 0.03); b.pool.quaternion.setFromUnitVectors(_wdZ, n);
  b.pool.scale.setScalar(Math.max(0.35, t / WARDEN.light.range * WARDEN.light.endW / 2 * 1.15)); b.mats[2].opacity = 0.55 * f * (1 - t / WARDEN.light.range * 0.7);
}
function onWBeam(d){
  if (!d || d.id === myId) return;
  const b = wd.beams.get(d.id);
  if (d.off){ if (b){ wdDrop(b.g); wd.beams.delete(d.id); } return; }
  const now = performance.now();
  if (b){ b.want = d.p; b.at = now; } else { const n = wdBeamMake(); n.pitch = n.want = d.p; n.at = now; wd.beams.set(d.id, n); const o = others.get(d.id); if (o) Sfx.lampOn({ x: o.mesh.position.x, z: o.mesh.position.z }); }
}
function wdBeamsFrame(dt){
  /* mine, from the lamp in my hands */
  let b = wd.beams.get('me');
  if (wd.lightOn && gameState === 'playing'){ if (!b){ b = wdBeamMake(); wd.beams.set('me', b); } wdBeamPlace(b, muzzleWorld().clone(), camera.position, bcAim(), true); }
  else if (b){ wdDrop(b.g); wd.beams.delete('me'); }
  for (const [id, q] of wd.beams){ if (id === 'me') continue;
    const o = others.get(id); if (!o || !o.mesh.visible || performance.now() - q.at > 1000){ wdDrop(q.g); wd.beams.delete(id); continue; }
    q.pitch += (q.want - q.pitch) * Math.min(1, dt * 14);
    const yaw = o.mesh.rotation.y - Math.PI, cp = Math.cos(q.pitch), dir = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(q.pitch), -Math.cos(yaw) * cp), eye = o.mesh.position.clone(); eye.y += [1.6, 1.0, 0.55][o.tst || 0];
    wdBeamPlace(q, eye.clone().addScaledVector(dir, 0.75).add(new THREE.Vector3(0, -0.3, 0)), eye, dir, false); }
}

/* ---------- what is done to me ---------- */
function onWSlow(d){ if (d) wd.slows.push({ k: d.k, until: performance.now() + d.ms }); }
function onWShock(d){ if (!d) return; const now = performance.now(); wd.shockUntil = now + d.ms; wd.slows.push({ k: WARDEN.collar.slowMul, until: now + d.ms }); landV -= 0.6; Sfx.shocked(); toast(t('warden.shocked')); }
function onWBurn(d){ if (d){ if (performance.now() > wd.burnUntil) Sfx.geiger(); wd.burnUntil = performance.now() + d.ms; } }
/* four sheets, as mamba.js's: the shock, the burn, my own Enhance, and the lamp's glow */
function wdScreen(){
  const now = performance.now(), live = gameState === 'playing' && me.alive, ease = (until, ms) => live ? Math.max(0, Math.min(1, (until - now) / ms)) : 0;
  mbShow(mbSheet('wshock', 'background:radial-gradient(ellipse at center, transparent 40%, rgba(110,205,255,.60) 100%);'), ease(wd.shockUntil, 400) * (0.35 + 0.65 * Math.random()));
  mbShow(mbSheet('wburn', 'background:radial-gradient(ellipse at center, rgba(255,190,60,.10) 30%, rgba(255,150,20,.62) 100%);'), ease(wd.burnUntil, 300) * (0.8 + 0.2 * Math.sin(now / 45)));
  mbShow(mbSheet('wrage', 'background:radial-gradient(ellipse at center, transparent 50%, rgba(190,20,14,.50) 100%);'), ease(wd.rageUntil, 450) * (0.82 + 0.18 * Math.sin(now / 110)));
}
/* the shock's jolts: the camera is put back after the frame is drawn (mamba.js) */
let wdJolt = null;
{ const _on = airShockShakeOn, _off = airShockShakeOff;
  airShockShakeOn = function(){ _on(); const now = performance.now(), k = me.alive ? Math.max(0, Math.min(1, (wd.shockUntil - now) / 600)) : 0; if (k <= 0) return;
    wdJolt = [camera.position.x, camera.position.y]; const s = Math.sin(now / 90) > 0.2 ? 1 : 0.25;
    camera.position.x += (Math.random() - 0.5) * 0.035 * k * s; camera.position.y += (Math.random() - 0.5) * 0.035 * k * s; };
  airShockShakeOff = function(){ if (wdJolt){ camera.position.x = wdJolt[0]; camera.position.y = wdJolt[1]; wdJolt = null; } _off(); };
}

/* ---------- the server's word ---------- */
function onWarden(d){
  if (!d) return;
  const now = performance.now(); wd.collarAt = now + d.collar; wd.rageUntil = now + d.rage; wd.rageAt = now + d.rageAt;
  if (d.light > 0) wd.lightUntil = now + d.light;
  else if (d.lightAt > 0){ wd.lightAt = now + d.lightAt; if (wd.lightOn){ wd.lightOn = false; Sfx.lampOff(); } }   // it ran out, or was refused
  else if (!wd.lightOn) wd.lightAt = 0;                                                                         // (lit here, not yet there: it is on its way)
}

/* ---------- every frame (loop.js) ---------- */
function updateWarden(dt){
  if (!me.alive && (wd.slows.length || wd.shockUntil || wd.burnUntil || wd.rageUntil)) wdCure();
  if (WD_ME()) wdLightFrame(); else if (wd.lightOn) wd.lightOn = false;
  wdCollarsFrame(dt); wdWornFrame(); wdFxFrame(dt); wdRagesFrame(); wdBeamsFrame(dt); wdScreen();
  if (WD_ME()) wdGunFrame();
}

/* ================= THE SEARCHLIGHT, DRAWN =================
   The Air Charge projector (drawn from Jack's reference picture, 2026-12-05),
   restyled as he agreed: dark gunmetal with worn orange-yellow edges, amber
   light in place of the teal, an open bell with a glowing core, a lead-grey
   radiation cell with hazard bands, a trefoil and a window for the tank, a
   thick power cable for the hose, stencilled G.T.I. Points down -Z, the bore
   at y 0.03. */
const M_SLBODY = () => dmatL('slbody', [0.060, 0.063, 0.068], 0.55, 0.48, 2, 0.9);
const M_SLTANK = () => dmatL('sltank', [0.150, 0.155, 0.165], 0.55, 0.55, 0, 0.9);
const M_SLBELL = () => dmatL('slbell', [0.105, 0.108, 0.115], 0.80, 0.40, 1, 1.0);
const M_SLBIN  = () => { const m = dmatL('slbellin', [0.30, 0.25, 0.16], 0.90, 0.28, 1); m.side = THREE.BackSide; return m; };   // the reflector
const M_SLRUB  = () => dmatL('slrub', [0.016, 0.017, 0.018], 0.0, 0.85, 2, 0.5);
const M_SLGREY = () => dmatL('slgrey', [0.11, 0.115, 0.12], 0.6, 0.42, 1);
const M_SLHOSE = () => dmat('slhose', 0x141517, 0.1, 0.7);
const M_SLHAZ  = () => dmat('slhaz', 0xc99410, 0.2, 0.5);
const M_SLEDGE = () => dmatL('sledge', [0.62, 0.30, 0.03], 0.35, 0.55, 1);
const M_SLGLOW = () => dmat('slglow', 0xc87818, 0.0, 0.3, { emissive: 0xffa01e, emissiveIntensity: 1.5 });
const M_SLHOLE = () => dmat('slhole', 0x050506, 0.2, 0.9);
const SL_VM = { core: null, needle: null, leds: [], on: false };
function slCore(r){                                                       // a hot heart in two shells of light
  const g = new THREE.Group(), add = (geo, color, op, side) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: side || THREE.FrontSide })); m.frustumCulled = false; g.add(m); return m; };
  g.userData.core = add(new THREE.SphereGeometry(r * 0.55, 18, 12), 0xfff0c8, 0.95); g.userData.haze = add(new THREE.SphereGeometry(r * 0.85, 18, 12), 0xffb43c, 0.45); g.userData.shell = add(new THREE.SphereGeometry(r * 1.25, 20, 14), 0xff8a14, 0.22, THREE.BackSide);
  return g;
}
function slCoreBreathe(g, t, on){ const p = (on ? 1.15 : 0.82) + Math.sin(t * (on ? 27 : 3.1)) * 0.05; g.userData.core.scale.setScalar(p); g.userData.haze.scale.setScalar(on ? 2.3 - p : p); g.userData.shell.material.opacity = on ? 0.4 : 0.16; }
let SL_SCREEN = null;
function slScreenTex(){
  if (SL_SCREEN) return SL_SCREEN;
  const c = document.createElement('canvas'); c.width = 256; c.height = 112; const x = c.getContext('2d');
  x.fillStyle = '#1a0e02'; x.fillRect(0, 0, 256, 112); x.strokeStyle = 'rgba(255,180,70,.6)'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 104);
  x.fillStyle = '#ffc060'; x.font = '700 30px Consolas, monospace'; x.fillText('RAD ' + WARDEN.light.range + 'M', 16, 42);
  for (let i = 0; i < 6; i++){ x.fillStyle = i < 5 ? '#ffa52e' : 'rgba(255,165,46,.25)'; x.fillRect(16 + i * 30, 60, 24, 14); }
  x.fillStyle = '#ffe2a8'; x.font = '600 20px Consolas, monospace'; x.fillText('LAMP READY', 16, 100);
  SL_SCREEN = new THREE.CanvasTexture(c); SL_SCREEN.encoding = THREE.sRGBEncoding; return SL_SCREEN;
}
/* a rod between two points */
function slRod(g, m, a, b, r, sides){
  const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b), d = B.clone().sub(A);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), sides || 10), m);
  o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return dAdd(g, o);
}
/* something flat laid on a surface at `p`, facing out along `n` */
function slOnSurface(g, mesh, p, n){
  mesh.position.copy(p); mesh.lookAt(p.clone().add(n)); return dAdd(g, mesh);
}
function drawSearchlight(){
  const g = new THREE.Group(), body = M_SLBODY(), tank = M_SLTANK(), bell = M_SLBELL(), st = M_STEEL(), dk = M_DARK(),
        rub = M_SLRUB(), grey = M_SLGREY(), hole = M_SLHOLE(), glow = M_SLGLOW();
  const CY = 0.03, first = !SL_VM.core;
  const glows = [], anim = {};

  /* ---- the stock: a buffer tube, a skeleton frame on two struts, a butt plate ---- */
  dTube(g, st, 0.014, 0.17, 0, CY + 0.012, 0.185);
  dTube(g, dk, 0.017, 0.016, 0, CY + 0.012, 0.108);                                   // castle nut
  dBox(g, grey, 0.026, 0.016, 0.15, 0, CY + 0.040, 0.205);                             // top bar
  dBox(g, dk, 0.030, 0.012, 0.07, 0, CY + 0.052, 0.215);                               // cheek riser
  dProf(g, grey, [[-0.262, 0.095], [-0.284, 0.095], [-0.296, -0.090], [-0.258, -0.094], [-0.262, -0.040], [-0.250, 0.040]], 0.040, 0.004);   // butt frame
  dBox(g, M_PAD(), 0.044, 0.18, 0.014, 0, 0.000, 0.294);                                // butt pad
  for (let i = 0; i < 6; i++) dBox(g, rub, 0.046, 0.004, 0.016, 0, -0.07 + i * 0.03, 0.296);
  slRod(g, grey, [0.012, CY - 0.004, 0.120], [0.012, -0.070, 0.262], 0.0055);          // struts, both sides
  slRod(g, grey, [-0.012, CY - 0.004, 0.120], [-0.012, -0.070, 0.262], 0.0055);
  slRod(g, st, [0, -0.030, 0.150], [0, -0.030, 0.258], 0.006);                          // the lower brace
  dBox(g, dk, 0.012, 0.010, 0.028, 0, CY - 0.008, 0.150);                                // adjustment latch
  for (const s of [-1, 1]) { dScrew(g, s * 0.021, -0.070, 0.262); dScrew(g, s * 0.021, CY - 0.004, 0.120); }

  /* ---- the receiver: angular gunmetal body, windows, a screen ---- */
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
  { const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.023), new THREE.MeshBasicMaterial({ map: slScreenTex(), toneMapped: false }));
    sc.rotation.y = Math.PI / 2; sc.position.set(0.0485, 0.066, -0.010); dAdd(g, sc);
    dBox(g, dk, 0.003, 0.029, 0.058, 0.0470, 0.066, -0.010);                             // bezel
    for (const z of [-0.052, -0.068]){ dBox(g, dk, 0.003, 0.014, 0.012, 0.0470, 0.066, z);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.009, 0.008), dmat('slbtn', 0xffb43c, 0, 0.4, { emissive: 0xd07a10, emissiveIntensity: 1.2 }));
      b.position.set(0.0490, 0.066, z); dAdd(g, b); glows.push(b); } }
  dDecal(g, 'G.T.I.  RS-40  NO. 0417', -0.0486, 0.040, -0.012, 0.11, 0.009, -1);
  dDecal(g, 'G.T.I.  RS-40  NO. 0417', 0.0486, 0.040, -0.012, 0.11, 0.009, 1);
  /* three lights on the left flank: how much of the 8s is left */
  const leds = [];
  for (let i = 0; i < 3; i++){
    dBox(g, dk, 0.004, 0.012, 0.016, -0.0478, 0.066, 0.020 - i * 0.022);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.008, 0.012), new THREE.MeshBasicMaterial({ color: 0xffb43c }));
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
  { const tag = new THREE.Mesh(new THREE.BoxGeometry(0.0255, 0.008, 0.050), M_SLHAZ()); tag.position.set(0, CY + 0.070, -0.170); dAdd(g, tag); }
  dDecal(g, '! RADIATION', -0.0130, CY + 0.070, -0.170, 0.046, 0.006, -1);

  /* ---- the compressor: a black core, ribs, amber light between them ---- */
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
    const inner = new THREE.Mesh(new THREE.LatheGeometry(ptsIn, 64), M_SLBIN());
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
        slOnSurface(g, m, onBell(t, a, 0.0008), bellN(a)); m.rotateZ(rot); }
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++){
        const t = 0.40 + c * 0.032, a = side + (side ? 0.95 : -0.95) + (r - 1.5) * 0.06;   // low on each side
        slOnSurface(g, new THREE.Mesh(dot, hole), onBell(t, a, 0.0008), bellN(a)); }
    } }
  /* the glowing core inside the open mouth, on its cage, and the amber ring at the lip */
  { const c = slCore(0.058); c.position.set(0, CY, B0 - BL + 0.105); dAdd(g, c); anim.core = c;
    for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2 + 0.26;                       // the cage that holds it
      slRod(g, dk, [Math.cos(a) * 0.030, CY + Math.sin(a) * 0.030, B0 - 0.09], [Math.cos(a) * 0.066, CY + Math.sin(a) * 0.066, B0 - BL + 0.10], 0.0035, 8); }
    for (const [q, z] of [[0.066, B0 - BL + 0.10], [0.046, B0 - 0.19]]){ const o = new THREE.Mesh(new THREE.TorusGeometry(q, 0.0036, 8, 36), dk); o.position.set(0, CY, z); dAdd(g, o); } }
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
  /* a radiation cell: hazard bands at both ends, a trefoil on each flank, a
     small window on the glow inside, and its stencil */
  for (const z of [TZ - 0.094, TZ + 0.094]){
    dTube(g, M_SLHAZ(), TR + 0.0012, 0.030, 0, TY, z, TR + 0.0012, 36);
    for (let i = 0; i < 9; i++){ const a = i / 9 * Math.PI * 2, b = new THREE.Mesh(new THREE.CylinderGeometry(TR + 0.0020, TR + 0.0020, 0.030, 5, 1, true, a, 0.35), hole);
      b.rotation.x = Math.PI / 2; b.position.set(0, TY, z); dAdd(g, b); } }
  for (const s of [-1, 1]){
    const put = (geo, m, lift) => { const o = new THREE.Mesh(geo, m); o.position.set(s * (TR + lift), TY + 0.002, TZ + 0.022); o.rotation.y = s * Math.PI / 2; dAdd(g, o); };
    put(new THREE.CircleGeometry(0.0190, 32), hole, 0.0022); put(new THREE.CircleGeometry(0.0175, 32), M_SLHAZ(), 0.0028);
    for (let i = 0; i < 3; i++) put(new THREE.RingGeometry(0.0052, 0.0145, 12, 1, Math.PI / 6 + i * Math.PI * 2 / 3 + Math.PI / 3, Math.PI / 3), hole, 0.0034);
    put(new THREE.CircleGeometry(0.0032, 16), hole, 0.0034);
    dBox(g, dk, 0.004, 0.022, 0.040, s * (TR + 0.0005), TY + 0.002, TZ - 0.026); dBox(g, glow, 0.004, 0.014, 0.031, s * (TR + 0.0014), TY + 0.002, TZ - 0.026);
    for (const z of [-0.007, -0.045]) dScrew(g, s * (TR + 0.0028), TY + 0.002, TZ + z, 'x', 0.0022);
    dDecal(g, 'RADIATION CELL  DO NOT OPEN', s * (TR - 0.0055), TY + 0.0215, TZ, 0.075, 0.006, s);
  }
  /* gauges: one on the tank's nose looking forward, one on the left by the valve */
  const gauge = (x, y, z, ry, r) => { const gg = new THREE.Group(); gg.position.set(x, y, z); gg.rotation.y = ry; dAdd(g, gg);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.008, 24), st); rim.rotation.x = Math.PI / 2; gg.add(rim);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 24), dmat('slface', 0x1c1206, 0, 0.5)); face.position.z = 0.0042; gg.add(face);
    const arcG = new THREE.Mesh(new THREE.RingGeometry(r * 0.55, r * 0.72, 20, 1, -0.9, 3.6), glow); arcG.position.z = 0.0046; gg.add(arcG);
    const nd = new THREE.Group(); nd.position.z = 0.005; gg.add(nd);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.0016, r * 0.75, 0.0008), dmat('slneedle', 0xff5a3c, 0, 0.5, { emissive: 0x802010 }));
    needle.position.y = r * 0.3; nd.add(needle);
    gg.children.forEach(o => o.frustumCulled = false); return nd; };
  gauge(0, TY, TZ - TL / 2 - TR * 0.55 - 0.002, Math.PI, 0.019);
  const needle = gauge(TR + 0.012, TY + 0.012, TZ + TL / 2 - 0.010, Math.PI / 2, 0.016);
  dTube(g, st, 0.007, 0.022, TR + 0.004, TY + 0.012, TZ + TL / 2 - 0.010);               // its stem
  dTube(g, st, 0.010, 0.026, 0, TY, TZ + TL / 2 + 0.030);                                 // valve on the tail
  { const kn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.010, 16), M_RED()); kn.rotation.x = Math.PI / 2; kn.position.set(0, TY, TZ + TL / 2 + 0.045); dAdd(g, kn); }
  /* the thick power cable: cell's tail, round the right side, up into the compressor */
  { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.022, TY + 0.030, TZ + TL / 2 - 0.020), new THREE.Vector3(0.050, TY + 0.040, TZ + TL / 2 - 0.040),
      new THREE.Vector3(0.062, TY + 0.036, -0.120), new THREE.Vector3(0.056, CY - 0.050, -0.200), new THREE.Vector3(0.040, CY - 0.034, -0.232)]);
    dAdd(g, new THREE.Mesh(new THREE.TubeGeometry(c, 48, 0.0115, 12, false), M_SLHOSE()));
    const ringG = new THREE.TorusGeometry(0.0118, 0.0016, 5, 14);
    for (let i = 1; i < 18; i++){ const p = c.getPointAt(i / 18), tg = c.getTangentAt(i / 18);
      const m = new THREE.Mesh(ringG, M_SLGREY()); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg); dAdd(g, m); }
    for (const t of [0, 1]){ const p = c.getPointAt(t), tg = c.getTangentAt(t);
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.0150, 0.0150, 0.024, 14), st); f.position.copy(p);
      f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tg); dAdd(g, f); } }

  /* the worn orange-yellow edges: the receiver, the grip frame, the bell's lip */
  const edge = M_SLEDGE();
  for (const x of [-0.0455, 0.0455]){
    slRod(g, edge, [x, 0.0925, 0.030], [x, 0.0925, -0.074], 0.0022, 6); slRod(g, edge, [x, 0.0925, 0.030], [x, 0.0855, 0.070], 0.0022, 6); slRod(g, edge, [x, 0.0925, -0.074], [x, 0.0810, -0.099], 0.0022, 6);
    slRod(g, edge, [x, -0.0190, 0.104], [x, -0.0190, -0.099], 0.0020, 6); slRod(g, edge, [x, -0.0180, -0.104], [x, 0.0790, -0.104], 0.0020, 6);
  }
  { const o = new THREE.Mesh(new THREE.TorusGeometry(R1 + 0.0075, 0.0030, 6, 64), edge); o.position.set(0, CY, B0 - BL + 0.004); dAdd(g, o); }
  for (const z of [-0.247, -0.277]) dTube(g, edge, 0.0618, 0.0025, 0, CY, z, 0.0618, 36);

  /* ---- it lives: the core and the light breathe (warden.js wdGunFrame says how bright) ---- */
  anim.core.userData.core.onBeforeRender = () => {
    const now = performance.now() / 1000, on = SL_VM.on;
    glow.emissiveIntensity = (on ? 2.6 : 1.3) + Math.sin(now * (on ? 21 : 3.1)) * 0.35;
    slCoreBreathe(anim.core, now, on);
  };
  if (first){ SL_VM.core = anim.core; SL_VM.needle = needle; SL_VM.leds = leds; }
  return { g, grip: [0, -0.080, 0.075], fore: [0, TY - TR - 0.010, -0.170], mag: null, magAt: [0, -0.16, -0.10],
           aimTop: CY + 0.101,
           vm: { x: 0.15, y: -0.125, z: -0.47, adsZ: 0.1, rx: 0.03, ry: 0.07, rz: -0.03, viewFov: 0, motion: 0.6 } };
}
mountGun(SEARCH, drawSearchlight());
/* both gloves on it when they load (as mamba.js stingGlove) */
function searchGlove(b){
  const r = VM_RIGS[SEARCH]; if (!r || !r.right.parent) return;
  const rOff = b.right.position.clone().sub(new THREE.Vector3().fromArray(PAC9_GRIP)), lOff = b.left.position.clone().sub(new THREE.Vector3().fromArray(PAC9_FORE));
  const parent = r.right.parent, right = b.right.clone(), left = b.left.clone(), fore = r.fore.clone(); fore.y += 0.01;
  right.position.copy(r.grip).add(rOff); left.position.copy(fore).add(lOff);
  parent.remove(r.right); parent.remove(r.left); parent.add(right, left);
  r.grip = right.position.clone(); r.fore = left.position.clone(); r.right = right; r.left = left;
}
{ const _glove = gloveEveryGun;
  gloveEveryGun = function(b){ _glove(b); searchGlove(b); };
  if (PAC9_BUILT) searchGlove(PAC9_BUILT); }
function wdGunFrame(){                                                  // the lights and the needle run down with the 8 seconds
  SL_VM.on = wd.lightOn; if (!SL_VM.core) return;
  const k = wd.lightOn ? Math.max(0, (wd.lightUntil - performance.now()) / WARDEN.light.ms) : 1;
  SL_VM.leds.forEach((l, i) => l.material.color.setHex(k > i / 3 ? 0xffb43c : 0x2a1a06));
  if (SL_VM.needle) SL_VM.needle.rotation.z = 1.9 - 3.0 * k;
}

/* =============================================================
   Elite Force — mamba.js  (unnumbered: after beacon.js, before statue.js)

   曼巴 MAMBA (Jack's design, 2026-12-10; PLAN-characters.md section 12;
   built 2026-12-22). His look is drawn.js OP_LOOKS.mamba; his numbers are
   robots.js MAMBA, shared with the server.

   - Passive, STICKY GLOVES: in the air, hold Shift by a wall to hang on it,
     2s in all until he lands. Space leaps off the wall.
   - V, BOOSTER BOOTS: the next jump is 2.5x higher, any way he moves;
     off a wall he hangs on it goes the way he looks.
     2 stored, each back 6s after its jump. Landing no lower than he left is free.
   - G, GIDDY SMOKE: a canister thrown like the grenade; a 5m cloud for 10s.
     Opponents in it are giddy, and for 2s after. It does nothing to him.
   - X, THE STING GUN: 3 heal darts and 3 poison darts, each back 20s after
     its shot. X takes it out, X again swaps. F puts the loaded dart in
     himself (B with LOOK WITH: ARROW KEYS, where F fires).

   GIDDY: the view sways and rolls, the aim drifts, the edges blur; the
   controls work as always. BLIND (a poison dart to the head): nearly black
   and heavily blurred for 3s, clearing over the rest of 10s.

   In a match the server owns the charges, the darts, the poison, the
   healing and the smoke. On the range it all runs here; the targets take
   the poison's damage and are never moved (the bots are left alone).
   ============================================================= */
const MB_ME = () => typeof myAgent !== 'undefined' && myAgent === 'mamba';
const MB_COL = { heal: 0x4fe08a, poison: 0xb14cff }, MB_SMOKE = 0x8c9c7c;
const mb = {
  kind: 'poison',                     // the loaded dart
  darts: { heal: [], poison: [] },    // when each spent dart comes back (performance.now ms)
  smokeQ: [], boostQ: [],
  armed: false,                       // V pressed: the next jump is the boosted one
  leap: false,                        // boosted off a wall, still in the air
  boostY: null,                       // in the boosted jump: the height it began at
  hang: null, hangLeft: MAMBA.hang.ms / 1000, hangFlagUntil: 0,
  giddyUntil: 0, slowUntil: 0, shakeUntil: 0, poisonUntil: 0, rushUntil: 0, healUntil: 0, blindAt: 0, blindUntil: 0,
  self: null, heal: null,             // the range's own ticks: { left, next }
  cans: [], clouds: [], fx: [], sick: new Map(),   // sick: range target -> its poison
};
const mbFree = () => typeof training === 'function' && training('noCooldown');
const mbLive = () => gameMode !== 'mp' || !matchState || matchState.phase === 'live';
const mbReady = () => gameState === 'playing' && me.alive && !paused && mbLive() && !bcDazed() && !(typeof ghPlucking === 'function' && ghPlucking()) && !(typeof airShocked === 'function' && airShocked());
function mbHave(q, n){ const now = performance.now(); for (let i = q.length - 1; i >= 0; i--) if (q[i] <= now) q.splice(i, 1); return n - q.length; }
function mbDarts(kind){ return mbFree() ? MAMBA.sting.darts : mbHave(mb.darts[kind], MAMBA.sting.darts); }
function mbGiddy(){ return performance.now() < mb.giddyUntil; }
/* his own poison in him: speed, jump and aim (MAMBA.sting.self) until it runs out */
function mbRush(){ return performance.now() < mb.rushUntil; }
function mbJumpMul(){ return mbRush() ? MAMBA.sting.self.jumpMul : 1; }
function mbSlowMul(){ return (performance.now() < mb.slowUntil ? MAMBA.sting.poison.slowMul : 1) * (mbRush() ? MAMBA.sting.self.speedMul : 1); }
function mbCure(){                    // every effect off: dead, or a new round
  mb.giddyUntil = mb.slowUntil = mb.shakeUntil = mb.poisonUntil = mb.rushUntil = mb.healUntil = mb.blindAt = mb.blindUntil = 0;
  mb.self = null; mb.heal = null; mb.hang = null; mb.boostY = null; mb.leap = false; mb.armed = false;
}
function mbClearField(){
  for (const c of mb.cans) scene.remove(c.mesh); mb.cans.length = 0;
  while (mb.clouds.length) mbCloudDrop(0);
  for (const f of mb.fx) mbFxDrop(f); mb.fx.length = 0;
  mb.sick.clear();
}
function mbReset(){
  mbCure(); mbClearField();
  mb.darts.heal.length = 0; mb.darts.poison.length = 0; mb.smokeQ.length = 0; mb.boostQ.length = 0; mb.kind = 'poison'; mb.hangLeft = MAMBA.hang.ms / 1000;
  mbScreen();
}

/* ---------- the keys ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'mboost') return mbBoostKey();
    if (k === 'msmoke') return mbSmokeKey();
    if (k === 'sting') return mbStingKey();
    return _useAgentKey(k); }; }
addEventListener('keydown', e => {
  if (!MB_ME() || e.repeat || typingInField(e.target) || e.code !== (SETTINGS.lookKeys ? 'KeyB' : 'KeyF')) return;
  if (gameState === 'playing' && !playLoading && curW().kind === 'sting') mbInject();
});

/* ================= PASSIVE: STICKY GLOVES ================= */
/* the nearest wall beside him with something for the hands: { nx, nz } out of it */
function mbWall(){
  let best = null, bd = me.radius + MAMBA.hang.reach;
  for (const c of colliders){
    if (c.miny > me.feetY + 0.9 || c.maxy < me.feetY + 1.3) continue;
    const dx = me.x - Math.max(c.minx, Math.min(me.x, c.maxx)), dz = me.z - Math.max(c.minz, Math.min(me.z, c.maxz)), d = Math.hypot(dx, dz);
    if (d < bd && d > 1e-4){ bd = d; best = { nx: dx / d, nz: dz / d }; }
  }
  return best;
}
function mbHanging(){ return !!mb.hang || performance.now() < mb.hangFlagUntil; }
/* loop.js movePlayer: true while he hangs (the frame is his) */
function mbHangStep(dt){
  if (!MB_ME()) return false;
  if (me.onGround){ mb.hangLeft = MAMBA.hang.ms / 1000; mb.hang = null; return false; }
  const can = me.alive && (keys['ShiftLeft'] || keys['ShiftRight']) && me.stance === 'stand' && mb.hangLeft > 0
    && rollT <= 0 && dashT <= 0 && airPushT <= 0 && !medOn() && !bcDazed() && !(typeof airShocked === 'function' && airShocked());
  const w = can && (mb.hang || me.vy < 2) ? mbWall() : null;      // not on the way up: a sprinting jump past a wall stays a jump
  if (!w){ mb.hang = null; return false; }
  if (!mb.hang){ Sfx.cling(); landV -= 0.25; }
  mb.hang = w; mb.hangLeft -= dt; mb.hangFlagUntil = performance.now() + 150;
  me.hv.set(0, 0, 0); me.vy = 0; me.fallPeak = me.feetY; mb.leap = false;
  if (jumpPressed){
    jumpPressed = false; mb.hang = null;
    me.jumped = true; me.jumpsUsed = Math.max(1, me.jumpsUsed || 0);
    if (!mbJumped(w)){
      /* off the wall: the way he looks if that is away from it, else straight out */
      let x = -Math.sin(me.yaw), z = -Math.cos(me.yaw);
      if (x * w.nx + z * w.nz < 0.2){ x = w.nx; z = w.nz; }
      const J = mbJumpMul(); me.hv.set(x * MAMBA.hang.leapOut * J, 0, z * MAMBA.hang.leapOut * J); me.vy = MAMBA.hang.leapUp * J; Sfx.step(true);
    }
    return false;                                                  // this frame already moves
  }
  return true;
}

/* ================= V: BOOSTER BOOTS ================= */
function mbBoostKey(){
  if (!mbReady()) return;
  if (mb.armed){ mb.armed = false; Sfx.swap(); return; }           // V again: not this jump after all
  if (!mbFree() && mbHave(mb.boostQ, MAMBA.boost.charges) <= 0){ Sfx.empty(); return; }
  mb.armed = true; Sfx.boostArm();
}
/* a jump has just left the ground or the wall (loop.js): true if it was the boosted one */
function mbJumped(wall){
  if (!mb.armed || !MB_ME()) return false;
  const B = MAMBA.boost, now = performance.now();
  mb.armed = false; if (!mbFree()) mb.boostQ.push(now + B.cdMs);
  const rise = B.rise * mbJumpMul();
  me.vy = rise;      // off the ground only the height: his run and the movement keys pick the way, as in any jump
  if (wall){           // off a wall he hangs on: the way he looks (Jack, 2026-12-22); looking into the wall, up along it
    const d = bcAim(), into = Math.min(0, d.x * wall.nx + d.z * wall.nz);
    me.hv.set((d.x - into * wall.nx) * rise, 0, (d.z - into * wall.nz) * rise);
    me.vy = into < 0 ? Math.max(B.minUp, Math.sqrt(Math.max(0, rise * rise - me.hv.lengthSq()))) : Math.max(B.minUp, d.y * rise);
    mb.leap = true;
  }
  mb.boostY = me.feetY;
  if (gameMode === 'mp' && socket) socket.emit('mboost');
  mbBoostFx({ x: me.x, y: me.feetY, z: me.z }, null);
  return true;
}
/* a boosted leap off a wall: the keys only nudge it, or W would brake it */
function mbLeaping(){ return mb.leap && !me.onGround; }
/* the landing (loop.js): the fall counts from no higher than where the boost began */
function mbFallPeak(peak){
  const y = mb.boostY; mb.boostY = null; mb.leap = false;
  return y === null ? peak : Math.min(peak, y);
}

/* ================= G: GIDDY SMOKE ================= */
function mbSmokeKey(){
  if (!mbReady()) return;
  const S = MAMBA.smoke;
  if (!mbFree() && mbHave(mb.smokeQ, S.charges) <= 0){ Sfx.empty(); return; }
  if (!mbFree()) mb.smokeQ.push(performance.now() + S.cdMs);
  const look = bcAim(), o = camera.position.clone().addScaledVector(look, 0.5); o.y -= 0.15;
  const v = look.clone().multiplyScalar(17); v.y += 3.5; v.x += me.hv.x * 0.5; v.z += me.hv.z * 0.5;   // as the frag is thrown
  gunKick = Math.max(gunKick, 0.8); Sfx.swap();
  if (gameMode === 'mp'){ if (socket) socket.emit('msmoke', { ox: o.x, oy: o.y, oz: o.z, vx: v.x, vy: v.y, vz: v.z }); return; }
  const mesh = makeGiddyCanMesh(); mesh.position.copy(o); scene.add(mesh);
  mb.cans.push({ mesh, pos: o, vel: v, at: performance.now() });
}
/* The canister on his hip, as in Jack's picture: a grey tube with a band and
   a ribbed collar, a lever and a ring. In flight 1.6x, like the frag. */
function makeGiddyCanMesh(){
  const g = new THREE.Group(), body = dmat('mbcan', 0x4a4f48, 0.45, 0.5), dk = M_DARK(), st = M_STEEL(), band = dmat('mbband', 0xa9c07a, 0.1, 0.6);
  const cyl = (m, r, h, y, r2) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2 || r, r, h, 18), m); o.position.y = y; g.add(o); return o; };
  cyl(body, 0.032, 0.115, 0); cyl(dk, 0.0335, 0.008, -0.055); cyl(dk, 0.0335, 0.008, 0.055);
  cyl(band, 0.0326, 0.016, 0.022); cyl(band, 0.0326, 0.005, 0.004);
  for (let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2, h = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 8), dk);
    h.position.set(Math.cos(a) * 0.022, 0.0605, Math.sin(a) * 0.022); g.add(h); }                     // the vents on top
  cyl(st, 0.013, 0.026, 0.072, 0.011);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.085, 0.004), st); lever.position.set(0.034, 0.045, 0); lever.rotation.z = -0.08; g.add(lever);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.004, 0.011), st); top.position.set(0.017, 0.087, 0); g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.002, 6, 16), st); ring.position.set(-0.022, 0.076, 0); g.add(ring);
  g.scale.setScalar(1.6);
  return g;
}
function mbCansFrame(dt){                                             // the range's canisters: the bounce of beacon.js bcBombsFrame
  for (let i = mb.cans.length - 1; i >= 0; i--){
    const g = mb.cans[i];
    if (performance.now() - g.at >= MAMBA.smoke.fuseMs){ mbCloud({ x: g.pos.x, y: Math.max(0, g.pos.y - 0.08), z: g.pos.z, by: 'me' }); scene.remove(g.mesh); mb.cans.splice(i, 1); continue; }
    g.vel.y -= GREN.gravity * dt;
    const step = g.vel.clone().multiplyScalar(dt), dist = step.length();
    if (dist > 1e-5){
      const dir = step.clone().divideScalar(dist);
      _bcRay.set(g.pos, dir); _bcRay.far = dist + 0.08;
      const hit = _bcRay.intersectObjects(wallMeshes, false)[0], body = grenadeBodyHit(g.pos, dir, dist + 0.08);
      if (body && (!hit || body.t < hit.distance)){
        g.pos.addScaledVector(dir, Math.max(0, body.t - 0.08));
        if (body.axis === 0) g.vel.x = -g.vel.x; else if (body.axis === 1) g.vel.y = -g.vel.y; else g.vel.z = -g.vel.z;
        g.vel.multiplyScalar(GREN.bodyBounce);
      } else if (hit && hit.face){
        g.pos.addScaledVector(dir, Math.max(0, hit.distance - 0.08));
        g.vel.reflect(hit.face.normal.clone().transformDirection(hit.object.matrixWorld)).multiplyScalar(GREN.bounce);
      } else g.pos.add(step);
    }
    if (g.pos.y < 0.08){ g.pos.y = 0.08;
      if (g.vel.y < 0){ g.vel.y = -g.vel.y * GREN.bounce; g.vel.x *= GREN.friction; g.vel.z *= GREN.friction; }
      if (Math.abs(g.vel.y) < 0.6) g.vel.y = 0; }
    g.mesh.position.copy(g.pos); g.mesh.rotation.x += dt * 9; g.mesh.rotation.z += dt * 5;
  }
}
/* the cloud: his own, 5m across, so Aseed's smoke (effects.js) is untouched */
let mbPuffGeo = null;
function mbCloud(d){
  if (!d) return;
  if (!mbPuffGeo) mbPuffGeo = new THREE.SphereGeometry(1, 10, 8);
  Sfx.hiss({ x: d.x, z: d.z });
  while (mb.clouds.length >= 8) mbCloudDrop(0);
  const S = MAMBA.smoke, g = new THREE.Group(), puffs = []; g.position.set(d.x, d.y || 0, d.z);
  const mats = [0, 1, 2].map(i => new THREE.MeshLambertMaterial({ color: new THREE.Color(MB_SMOKE).offsetHSL(0, 0, (i - 1) * 0.06), transparent: true, opacity: 0, depthWrite: false }));
  for (let i = 0; i < 24; i++){
    const m = new THREE.Mesh(mbPuffGeo, mats[i % 3]), a = i * 2.39996, r = (S.radius - 0.75) * Math.sqrt((i + 0.5) / 24), s = 0.7 + Math.random() * 0.35;
    m.scale.setScalar(s); m.position.set(Math.cos(a) * r, 0.4 + (i % 4) * 0.55 + Math.random() * 0.25, Math.sin(a) * r);
    m.userData = { y: m.position.y, a, r, w: (Math.random() - 0.5) * 0.5 }; g.add(m); puffs.push(m);
  }
  scene.add(g);
  mb.clouds.push({ g, puffs, mats, x: d.x, y: d.y || 0, z: d.z, by: d.by, born: performance.now(), t: Math.random() * 10 });
}
function mbCloudDrop(i){ const c = mb.clouds[i]; scene.remove(c.g); c.mats.forEach(m => m.dispose()); mb.clouds.splice(i, 1); }
function mbCloudsFrame(dt){
  const S = MAMBA.smoke, now = performance.now(), cp = camera.position; let veil = 0;
  for (let i = mb.clouds.length - 1; i >= 0; i--){
    const c = mb.clouds[i], left = c.born + S.ms - now;
    if (left <= 0){ mbCloudDrop(i); continue; }
    c.t += dt;
    const grow = Math.min(1, (now - c.born) / 700), fade = Math.min(1, left / 1200) * grow, d = Math.hypot(cp.x - c.x, cp.z - c.z);
    const own = c.by === 'me' || c.by === myId, inside = d < S.radius && cp.y > c.y - 0.3 && cp.y < c.y + S.top;
    c.g.scale.setScalar(0.4 + 0.6 * grow);
    for (const m of c.mats) m.opacity = (inside ? (own ? 0.05 : 0.2) : 0.42) * fade;
    for (const p of c.puffs){ const u = p.userData, a = u.a + c.t * u.w * 0.5;                        // it turns on itself, slowly
      p.position.set(Math.cos(a) * u.r, u.y + Math.sin(c.t * 0.9 + u.a) * 0.1, Math.sin(a) * u.r); }
    if (inside) veil = Math.max(veil, Math.min(1, (1 - d / S.radius) * 3) * fade * (own ? 0.18 : 0.93));   // his own does not blind him
  }
  mb.veil = (mb.veil || 0) + (veil - (mb.veil || 0)) * Math.min(1, dt * 10);
}
function onMGiddy(d){ mb.giddyUntil = Math.max(mb.giddyUntil, performance.now() + ((d && d.ms) || MAMBA.smoke.lingerMs)); }

/* ================= X: THE STING GUN ================= */
function mbStingKey(){
  if (!mbReady() && gameMode === 'mp' && matchState && matchState.phase === 'live') return;
  if (currentWeapon !== STING){
    if (mbDarts(mb.kind) <= 0) mb.kind = mb.kind === 'heal' ? 'poison' : 'heal';                       // take it out with something in it
    abilityTick(); switchWeapon(STING);
  } else { mb.kind = mb.kind === 'heal' ? 'poison' : 'heal'; gunKick = Math.max(gunKick, 0.25); Sfx.dartSwap(); abilityTick(); }
  updateHUD();
}
/* one dart of the loaded kind gone; false if there was none */
function mbSpend(){
  if (mbDarts(mb.kind) <= 0){ Sfx.empty(); if (abilitySpent(STING)) switchWeapon(fallbackWeapon()); return false; }
  if (!mbFree()) mb.darts[mb.kind].push(performance.now() + MAMBA.sting.cdMs);
  return true;
}
function mbAfter(){ abilityTick(); updateHUD(); dropSpentAbility(); }
/* input.js shoot(), at its fire rate */
function mbFire(){
  if (!mbReady() || !mbSpend()) return;
  const S = MAMBA.sting, kind = mb.kind, w = WEAPONS[STING], o = camera.position.clone(), dir = bcAim(), sp = currentCone(w, ads);
  dir.x += (Math.random() - 0.5) * sp; dir.y += (Math.random() - 0.5) * sp; dir.z += (Math.random() - 0.5) * sp; dir.normalize();
  const list = wallMeshes.slice(); if (gameMode === 'mp') for (const ot of others.values()) if (ot.mesh.visible) list.push(ot.mesh);
  _bcRay.set(o, dir); _bcRay.far = S.range;
  const wall = _bcRay.intersectObjects(list, true)[0]; let t = wall ? wall.distance : S.range;
  if (dir.y < -1e-4) t = Math.min(t, -o.y / dir.y);
  let hit = null, zone = null;
  if (gameMode !== 'mp') for (const b of localBots){ if (!b.alive) continue; const z = botHitZone(o, dir, b); if (z && z.t < t){ t = z.t; hit = b; zone = z.zone; } }
  mbDartFx(muzzleWorld().clone().lerp(o.clone().addScaledVector(dir, 0.4), ads), o.clone().addScaledVector(dir, t), kind, true);
  gunKick = 1; Sfx.sting();
  if (gameMode === 'mp'){ if (socket) socket.emit('mdart', { k: kind, ox: o.x, oy: o.y, oz: o.z, dx: dir.x, dy: dir.y, dz: dir.z }); }
  else if (hit && kind === 'poison'){ hitmark(zone); Sfx.hit(zone); mb.sick.set(hit, { hp: hit.hp, left: S.poison.ticks, next: performance.now() + S.poison.everyMs }); }
  me.pitch = Math.min(me.pitch + w.recoil, Math.PI / 2 - 0.05);
  mbAfter();
}
function mbInject(){
  const now = performance.now(), S = MAMBA.sting, kind = mb.kind;
  if (!mbReady() || now - lastShot < S.gapMs || medOn() || plating() || !mbSpend()) return;
  lastShot = now; gunKick = 0.7; Sfx.inject();
  if (gameMode === 'mp'){ if (socket) socket.emit('minject', { k: kind }); }
  else if (kind === 'heal'){ me.hp = Math.max(me.hp, Math.min(maxHp(), me.hp + S.heal.now)); mb.heal = { left: S.heal.ticks, next: now + S.heal.everyMs }; onMHeal({ ms: S.heal.ticks * S.heal.everyMs }); }
  else { mb.self = { left: S.self.ticks, next: now + S.self.everyMs }; onMPoison({ ms: S.self.ticks * S.self.everyMs, self: 1 }); }
  mbAfter();
}
function onMHeal(d){ mb.healUntil = performance.now() + ((d && d.ms) || 4000); Sfx.dartHeal(); }
function onMPoison(d){
  if (!d) return;
  const now = performance.now(); mb.poisonUntil = now + d.ms;
  if (d.self){ mb.rushUntil = now + d.ms; toast(t('mamba.rush')); return; }   // his own: the damage, and the rush
  mb.slowUntil = mb.shakeUntil = now + d.ms; mb.giddyUntil = Math.max(mb.giddyUntil, now + d.ms);
  if (d.blind){ mb.blindAt = now; mb.blindUntil = now + d.blind; Sfx.ring(1800); }
}
/* the range's ticks: the targets' poison, and his own dart */
function mbRangeTicks(){
  const now = performance.now(), S = MAMBA.sting;
  for (const [b, p] of mb.sick){
    if (!b.alive || !localBots.includes(b)){ mb.sick.delete(b); continue; }
    if (b.hp < p.hp) b.hp -= (p.hp - b.hp) * (S.hurtMul - 1);           // hit since the last frame: harder, as in a match
    if (now >= p.next){ p.next += S.poison.everyMs; b.hp -= S.poison.per; if (--p.left <= 0) mb.sick.delete(b); }
    p.hp = b.hp;
    if (b.hp <= 0){ mb.sick.delete(b); b.alive = false; b.mesh.visible = false; extinguish(b);
      localKills++; creditKill(); updateHUD(); setTimeout(() => respawnLocalBot(b), 2000); }
  }
  if (mb.heal && now >= mb.heal.next){ me.hp = Math.max(me.hp, Math.min(maxHp(), me.hp + S.heal.per)); mb.heal.next += S.heal.everyMs; if (--mb.heal.left <= 0) mb.heal = null; updateHUD(); }
  if (mb.self && now >= mb.self.next){
    mb.self.next += S.self.everyMs; me.hp -= S.self.per; if (--mb.self.left <= 0) mb.self = null;
    fallHurtAt = now;                                                  // the range fills you up again after (loop.js rangeRegen)
    if (me.hp <= 0){ mbCure(); me.hp = maxHp(); fallHurtAt = 0; toast(t('mamba.dose')); }              // no death on the range
    updateHUD();
  }
}

/* ---------- what everyone sees ---------- */
function mbFxDrop(f){ scene.remove(f.g); f.g.traverse(o => { if (o.geometry && o.geometry !== mbPuffGeo) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
/* a dart's streak from the barrel, and a puff of its colour where it stops */
function mbDartFx(from, to, kind, streak){
  if (!mbPuffGeo) mbPuffGeo = new THREE.SphereGeometry(1, 10, 8);
  const g = new THREE.Group(), col = MB_COL[kind] || MB_COL.poison, L = from.distanceTo(to), f = { g, t: 0, ms: 420, kind: 'dart' };
  if (streak && L > 0.3){
    f.line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
    f.line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    f.from = from; f.to = to; f.len = L; g.add(f.line);
  }
  f.puff = new THREE.Mesh(mbPuffGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false }));
  f.puff.position.copy(to); g.add(f.puff); f.puff.scale.setScalar(0.03); scene.add(g); mb.fx.push(f);
}
function onMDartFx(d){
  if (!d) return;
  const from = new THREE.Vector3(d.ox, d.oy, d.oz), to = new THREE.Vector3(d.x, d.y, d.z), mine = d.id === myId;
  if (!mine){ from.y -= 0.18; mbDartFx(from, to, d.k, true); Sfx.sting({ x: d.ox, z: d.oz }); }
  else if (d.hit && d.k === 'heal'){ hitmark(null); toast(t('mamba.healed')); }
}
/* the boots: a ring of dust and a jet under each foot */
function mbBoostFx(at, sound){
  const g = new THREE.Group(); g.position.set(at.x, at.y, at.z);
  const add = (geo, color, op) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide })); g.add(m); return m; };
  const ring = add(new THREE.RingGeometry(0.75, 1, 40), 0xd9dde2, 0.6); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
  const jets = [-0.12, 0.12].map(x => { const c = add(new THREE.ConeGeometry(0.09, 0.8, 12, 1, true), 0xbfe6ff, 0.8); c.position.set(x, 0.4, 0); return c; });
  scene.add(g); mb.fx.push({ g, t: 0, ms: 480, kind: 'boost', ring, jets }); Sfx.boots(sound);
}
function onMBoostFx(d){ if (d && d.id !== myId) mbBoostFx(d, { x: d.x, z: d.z }); }
function mbFxFrame(dt){
  for (let i = mb.fx.length - 1; i >= 0; i--){
    const f = mb.fx[i]; f.t += dt * 1000; const k = Math.min(1, f.t / f.ms);
    if (f.kind === 'dart'){
      if (f.line){ const a = Math.min(1, f.t / 110), z0 = Math.max(0, a - 0.35), len = Math.max(0.01, (a - z0) * f.len);   // it flies: a short bright length crossing the gap
        f.line.scale.y = len; f.line.position.lerpVectors(f.from, f.to, (a + z0) / 2); f.line.material.opacity = 0.85 * (1 - k); }
      f.puff.scale.setScalar(0.03 + 0.22 * k); f.puff.material.opacity = 0.7 * (1 - k);
    } else { f.ring.scale.setScalar(0.3 + 1.5 * k); f.ring.material.opacity = 0.6 * (1 - k);
      for (const j of f.jets){ j.scale.set(1 + k, 1 - k * 0.7, 1 + k); j.material.opacity = 0.8 * (1 - k); } }
    if (k >= 1){ mbFxDrop(f); mb.fx.splice(i, 1); }
  }
}

/* ---------- what it does to the screen ----------
   Four sheets over the picture and under the HUD: the smoke's veil, the
   blurred edges, the blindness, and a tint of the dart in you. */
const mbEls = {};
function mbSheet(id, css){
  if (!mbEls[id]){ const e = mbEls[id] = document.createElement('div');
    e.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:8;display:none;' + css; document.body.appendChild(e); }
  return mbEls[id];
}
function mbShow(e, k){ const on = k > 0.005; if (e._on !== on){ e._on = on; e.style.display = on ? 'block' : 'none'; } if (on) e.style.opacity = k.toFixed(3); }
function mbScreen(){
  const now = performance.now(), live = gameState === 'playing' && me.alive, ring = 'radial-gradient(ellipse at center, transparent 32%, #000 78%)';
  const ease = (until, ms) => live ? Math.max(0, Math.min(1, (until - now) / ms)) : 0;
  mbShow(mbSheet('veil', 'background:#7f8d70;'), gameState === 'playing' ? (mb.veil || 0) : 0);
  mbShow(mbSheet('edge', 'backdrop-filter:blur(9px);-webkit-backdrop-filter:blur(9px);-webkit-mask-image:' + ring + ';mask-image:' + ring + ';'), ease(mb.giddyUntil, 500));
  mbShow(mbSheet('sick', 'background:radial-gradient(ellipse at center, transparent 45%, rgba(130,40,190,.55) 100%);'), ease(mb.poisonUntil, 600) * (0.75 + 0.25 * Math.sin(now / 160)));
  mbShow(mbSheet('mend', 'background:radial-gradient(ellipse at center, transparent 55%, rgba(60,220,130,.45) 100%);'), ease(mb.healUntil, 900) * 0.8);
  /* blind: nearly black and out of focus for darkMs, then a slow clearing */
  const b = mbSheet('blind', '');
  if (live && now < mb.blindUntil){
    const D = MAMBA.sting.darkMs, el = now - mb.blindAt, all = mb.blindUntil - mb.blindAt, k = el < D ? 1 : 1 - (el - D) / (all - D), px = Math.round(22 * k * 2) / 2;
    b.style.background = 'rgba(0,0,0,' + (0.96 * k * (2 - k)).toFixed(3) + ')';
    if (b._px !== px){ b._px = px; b.style.backdropFilter = b.style.webkitBackdropFilter = 'blur(' + px + 'px)'; }
    mbShow(b, 1);
  } else mbShow(b, 0);
}
/* the picture sways, rolls and shakes; the camera itself is put back after
   the frame is drawn (as beacon.js), so nothing of it stays */
let mbSwaySave = null;
{ const _on = airShockShakeOn, _off = airShockShakeOff;
  airShockShakeOn = function(){
    _on();
    const now = performance.now(), t = now / 1000, g = me.alive ? Math.max(0, Math.min(1, (mb.giddyUntil - now) / 700)) : 0, s = me.alive ? Math.max(0, Math.min(1, (mb.shakeUntil - now) / 700)) : 0;
    if (g <= 0 && s <= 0) return;
    mbSwaySave = [camera.position.x, camera.position.y, camera.rotation.z];
    camera.rotation.z += (Math.sin(t * 1.25) * 0.13 + Math.sin(t * 2.1 + 1) * 0.05) * g + Math.sin(t * 41) * 0.008 * s;
    camera.position.x += Math.sin(t * 1.6) * 0.05 * g + Math.sin(t * 47) * 0.012 * s;
    camera.position.y += Math.sin(t * 1.9 + 2) * 0.05 * g + Math.sin(t * 53 + 1) * 0.012 * s;
  };
  airShockShakeOff = function(){
    const S = mbSwaySave; if (S){ mbSwaySave = null; camera.position.x = S[0]; camera.position.y = S[1]; camera.rotation.z = S[2]; }
    _off();
  };
}

/* ---------- the server's word ---------- */
function onMamba(d){
  if (!d) return;
  const now = performance.now(), q = a => (a || []).map(ms => now + ms);
  mb.boostQ = q(d.boostQ); mb.smokeQ = q(d.smokeQ); mb.darts.heal = q(d.healQ); mb.darts.poison = q(d.poisonQ);
}

/* ---------- every frame (loop.js) ---------- */
function updateMamba(dt){
  if (!me.alive && (mb.giddyUntil || mb.poisonUntil || mb.blindUntil || mb.armed || mb.hang)) mbCure();
  if (mbGiddy() && me.alive && gameState === 'playing'){                // the aim drifts by itself, slowly
    const t = performance.now() / 1000, l = Math.PI / 2 - 0.05;
    me.yaw += (Math.sin(t * 1.3) * 0.22 + Math.sin(t * 2.9 + 1) * 0.12) * dt;
    me.pitch = Math.max(-l, Math.min(l, me.pitch + (Math.sin(t * 1.7 + 2) * 0.14 + Math.sin(t * 3.3) * 0.06) * dt));
  }
  if (gameMode !== 'mp'){ mbCansFrame(dt); mbRangeTicks(); }
  mbCloudsFrame(dt); mbFxFrame(dt); mbScreen();
  if (MB_ME()) mbGunFrame();
}

/* ================= THE STING GUN, DRAWN =================
   A slim dart rifle: a skeleton stock, a gas bottle under the barrel, a
   scope, and on the left flank the rack of three glass darts, filled with
   the colour of what is loaded. */
const STING_VM = { darts: null };
const M_STLIQ  = () => dmat('stliq', MB_COL.poison, 0.0, 0.25, { emissive: MB_COL.poison, emissiveIntensity: 0.9 });
const M_STVIAL = () => dmat('stvial', 0xcfe4ea, 0.1, 0.06, { transparent: true, opacity: 0.35 });
const M_STBODY = () => dmatL('stbody', [0.075, 0.080, 0.070], 0.15, 0.55, 2);
const M_STGAS  = () => dmatL('stgas', [0.30, 0.31, 0.32], 0.9, 0.34, 1);
function drawStingGun(){
  const g = new THREE.Group(), st = M_STEEL(), dk = M_DARK(), po = M_POLY(), body = M_STBODY(), gas = M_STGAS(), gl = M_GLASS(), Y = 0.030;
  /* stock: an open frame, a cheek riser, a pad */
  dProf(g, body, [[-0.150, 0.044], [-0.400, 0.040], [-0.418, 0.030], [-0.418, 0.014], [-0.300, 0.014], [-0.150, 0.010]], 0.030, 0.005);
  dProf(g, body, [[-0.385, 0.018], [-0.418, 0.018], [-0.424, -0.085], [-0.392, -0.088]], 0.030, 0.005);
  dProf(g, body, [[-0.200, 0.012], [-0.230, 0.012], [-0.395, -0.062], [-0.392, -0.084]], 0.020, 0.004);
  dProf(g, po, [[-0.215, 0.044], [-0.360, 0.042], [-0.352, 0.062], [-0.228, 0.062]], 0.034, 0.006);
  dBox(g, M_PAD(), 0.036, 0.132, 0.014, 0, -0.022, 0.428); for (let i = 0; i < 6; i++) dBox(g, dk, 0.037, 0.003, 0.015, 0, -0.075 + i * 0.021, 0.429);
  /* receiver, its bolt and port, the pins */
  dProf(g, body, [[0.130, -0.016], [0.130, 0.044], [0.100, 0.054], [-0.120, 0.054], [-0.156, 0.044], [-0.156, -0.012], [-0.060, -0.024]], 0.042, 0.006);
  dBox(g, st, 0.004, 0.014, 0.062, 0.0205, 0.036, -0.030);
  { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.046, 12), st); h.rotation.z = Math.PI / 2 - 0.45; h.position.set(0.036, 0.028, 0.070); dAdd(g, h);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 16, 12), dk); k.position.set(0.058, 0.017, 0.070); dAdd(g, k); }
  for (const z of [-0.110, 0.020, 0.120]) for (const s of [-1, 1]) dScrew(g, s * 0.0212, 0.000, z, 'x', 0.003);
  /* grip, guard, trigger */
  dProf(g, po, [[-0.068, -0.014], [-0.124, -0.014], [-0.140, -0.050], [-0.166, -0.132], [-0.122, -0.142], [-0.112, -0.118], [-0.104, -0.094], [-0.094, -0.066], [-0.078, -0.044]], 0.034, 0.006);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) dBox(g, dk, 0.002, 0.003, 0.028, s * 0.0172, -0.050 - i * 0.015, 0.118 + i * 0.005, 0.28);
  dProf(g, dk, [[-0.004, -0.020], [-0.074, -0.020], [-0.078, -0.050], [-0.014, -0.054], [0.002, -0.040], [-0.004, -0.036], [-0.016, -0.048], [-0.070, -0.045], [-0.068, -0.026], [-0.004, -0.026]], 0.008, 0.001);
  dBox(g, st, 0.005, 0.022, 0.006, 0, -0.032, 0.046, 0.3);
  /* barrel, a ported shroud, the muzzle */
  dTube(g, st, 0.0085, 0.420, 0, Y, -0.335); dTube(g, dk, 0.0155, 0.200, 0, Y, -0.225, 0.0145, 24);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++){ const a = Math.PI / 4 + r * Math.PI / 2; dBox(g, st, 0.004, 0.004, 0.015, Math.cos(a) * 0.0138, Y + Math.sin(a) * 0.0138, -0.150 - i * 0.028, 0, a); }
  dTube(g, dk, 0.0135, 0.052, 0, Y, -0.522, 0.0125, 24); dTube(g, st, 0.0142, 0.004, 0, Y, -0.500); dTube(g, M_POLY2(), 0.0062, 0.002, 0, Y, -0.5485);
  /* the gas bottle under it, its bands, valve and gauge */
  dTube(g, gas, 0.0205, 0.190, 0, -0.018, -0.215, 0.0205, 28);
  for (const s of [-1, 1]){ const c = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 24, 12), gas); c.scale.z = 0.6; c.position.set(0, -0.018, -0.215 + s * 0.095); dAdd(g, c); }
  for (const z of [-0.145, -0.285]){ dTube(g, dk, 0.0222, 0.012, 0, -0.018, z, 0.0222, 28); dBox(g, dk, 0.010, 0.020, 0.012, 0, 0.012, z); }
  dDecal(g, 'CO2  60 BAR', -0.0209, -0.016, -0.215, 0.062, 0.008, -1); dDecal(g, 'CO2  60 BAR', 0.0209, -0.016, -0.215, 0.062, 0.008, 1);
  dTube(g, st, 0.007, 0.024, 0, -0.018, -0.108); dKnob(g, dk, 0.009, 0.012, -0.018, -0.018, -0.108, 'x');
  dProf(g, po, [[0.255, -0.040], [0.175, -0.040], [0.170, -0.052], [0.260, -0.052]], 0.034, 0.005);                 // the hand rest under the bottle
  /* the scope: tube, bells, lenses, turrets, two rings on the rail */
  dRail(g, dk, 0.054, -0.105, 0.110);
  const SY = 0.098;
  dTube(g, dk, 0.0135, 0.240, 0, SY, 0.000, 0.0135, 24); dTube(g, dk, 0.0235, 0.066, 0, SY, -0.140, 0.0135, 28); dTube(g, dk, 0.0235, 0.026, 0, SY, -0.184, 0.0235, 28);
  dTube(g, dk, 0.0190, 0.056, 0, SY, 0.134, 0.0135, 28); dKnurl(g, dk, 0.0200, SY, 0.124, 0.146);
  dTube(g, gl, 0.0212, 0.003, 0, SY, -0.1965); dTube(g, gl, 0.0165, 0.003, 0, SY, 0.1625);
  dTube(g, dk, 0.0170, 0.024, 0, SY, -0.004, 0.0170, 24); dKnob(g, dk, 0.0100, 0.020, 0, SY + 0.024, -0.004); dKnob(g, dk, 0.0100, 0.020, 0.024, SY, -0.004, 'x');
  for (const z of [-0.075, 0.068]){ dBox(g, st, 0.022, 0.026, 0.016, 0, SY - 0.024, z);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.0150, 0.0028, 8, 24), st); r.position.set(0, SY, z); dAdd(g, r); dScrew(g, 0.0112, SY - 0.024, z, 'x', 0.003); }
  /* the rack: three glass darts on the left flank, a red tuft on each */
  dBox(g, dk, 0.008, 0.054, 0.012, -0.0240, 0.020, -0.070); dBox(g, dk, 0.008, 0.054, 0.012, -0.0240, 0.020, 0.024);
  const darts = [];
  for (let i = 0; i < 3; i++){
    const d = new THREE.Group(); d.position.set(-0.0310, 0.037 - i * 0.0175, -0.022); dAdd(g, d);
    dTube(d, M_STLIQ(), 0.0046, 0.046, 0, 0, -0.004); dTube(d, M_STVIAL(), 0.0062, 0.060, 0, 0, 0, 0.0062, 18);
    dTube(d, st, 0.0066, 0.008, 0, 0, -0.032); dTube(d, st, 0.0012, 0.028, 0, 0, -0.050, 0.0006, 8);
    dTube(d, st, 0.0066, 0.006, 0, 0, 0.032); dTube(d, M_RED(), 0.0040, 0.022, 0, 0, 0.046, 0.0075, 12);
    darts.push(d);
  }
  dDecal(g, 'MB-6  STING', 0.0214, 0.012, -0.045, 0.085, 0.010, 1);
  if (!STING_VM.darts) STING_VM.darts = darts;                          // the first one built is the one in his hands
  return { g, grip: [0, -0.078, 0.118], fore: [0, -0.056, -0.215], mag: null, magAt: [0, -0.13, 0],
           aimTop: SY + 0.02, vm: { x: 0.105, y: -0.128, z: -0.40, adsZ: 0.10, rx: 0.034, ry: 0.085, rz: -0.03, viewFov: 54, motion: 0.6 } };
}
mountGun(STING, drawStingGun());
/* both gloves on it when they load (aircharge.js airGlove) */
function stingGlove(b){
  const r = VM_RIGS[STING]; if (!r || !r.right.parent) return;
  const rOff = b.right.position.clone().sub(new THREE.Vector3().fromArray(PAC9_GRIP)), lOff = b.left.position.clone().sub(new THREE.Vector3().fromArray(PAC9_FORE));
  const parent = r.right.parent, right = b.right.clone(), left = b.left.clone(), fore = r.fore.clone(); fore.y += 0.01;
  right.position.copy(r.grip).add(rOff); left.position.copy(fore).add(lOff);
  parent.remove(r.right); parent.remove(r.left); parent.add(right, left);
  r.grip = right.position.clone(); r.fore = left.position.clone(); r.right = right; r.left = left;
}
{ const _glove = gloveEveryGun;
  gloveEveryGun = function(b){ _glove(b); stingGlove(b); };
  if (PAC9_BUILT) stingGlove(PAC9_BUILT); }
function mbGunFrame(){                                                  // the rack shows what is loaded and how many are left
  const n = mbDarts(mb.kind), m = M_STLIQ(), c = MB_COL[mb.kind];
  if (mb._col !== c){ mb._col = c; m.color.setHex(c); m.emissive.setHex(c); }
  if (STING_VM.darts) STING_VM.darts.forEach((d, i) => { d.visible = i < n; });
}

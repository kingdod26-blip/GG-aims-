/* =============================================================
   Elite Force — sineva.js  (unnumbered: after mamba.js, before statue.js)

   SINEVA 深蓝 (Jack's design; PLAN-characters.md section 6; built
   2026-12-25). His look is drawn.js OP_LOOKS.sineva; his numbers and the
   wall's boxes are robots.js SINEVA, shared with the server.

   - Passive, ATHLETE: walks and sprints 15% faster, jumps 30% higher, the
     sights come up 40% faster.
   - V, CHEST SHIELD: he punches the button on his chest (0.6s, no shooting)
     and 50 points of shield take damage before his health until shot off.
   - G, WALL GEAR: a tap throws it, and where it lands it sets into a wall
     3m x 1.5m, in two halves that break apart. Held, he carries it in
     front of him and charges: a click hits whoever is in the way.
   - X, RAGE: 30s of +75 HP and 30% less damage. The right button is close
     combat (tap: gun strike, held: aim, as always) and C is a kick; from a
     jump both are harder. He sees who hits him. Then 2s winded.

   In a match the server owns the shields, the wall, the blows and every
   timer; this file asks, draws and moves him. On the range it all runs
   here; the targets take the damage and are never moved.
   ============================================================= */
const SV_ME = () => typeof myAgent !== 'undefined' && myAgent === 'sineva';
const SV_BLUE = 0x3fa0ff, SV_RED = 0xff3a2a;
const sva = {
  sh: 0, shAt: 0, pressFrom: 0, pressUntil: 0,     // the chest shield, when V is back, the punch
  wallQ: [], gAt: 0,                               // when each spent gear comes back; G went down
  ch: null,                                        // charging: { until, hp }
  bashAt: 0, hitAt: 0, blow: null,                 // the last bash, the last blow, the blow being drawn { k, at }
  rageUntil: 0, rageAt: 0, windUntil: 0,
  rDown: 0,                                        // the right button in the rage: down since
  sense: new Map(),                                // who hit him -> until when he sees them
  walls: new Map(), cans: [], fx: [], flash: 0, wallSeq: 0,
};
const svFree = () => typeof training === 'function' && training('noCooldown');
const svHeld = () => (typeof bcDazed === 'function' && bcDazed()) || (typeof airShocked === 'function' && airShocked());
const svLive = () => gameMode !== 'mp' || !matchState || matchState.phase === 'live';
const svReady = () => SV_ME() && gameState === 'playing' && me.alive && !paused && svLive() && !svHeld();
const svPressing = () => performance.now() < sva.pressUntil;
const svCharging = () => !!sva.ch && SV_ME() && me.alive;
const svRaging = () => performance.now() < sva.rageUntil;
const svWinded = () => { const n = performance.now(); return n >= sva.rageUntil && n < sva.windUntil; };
const svHands = () => SV_ME() && me.alive && (svPressing() || !!sva.ch);      // both hands busy: the gun is put away (loop.js)
function svHave(){ const n = performance.now(); for (let i = sva.wallQ.length - 1; i >= 0; i--) if (sva.wallQ[i] <= n) sva.wallQ.splice(i, 1); return SINEVA.wall.charges - sva.wallQ.length; }

/* ---------- what loop.js asks ---------- */
function svSpeed(spd){
  if (!SV_ME()) return spd;
  if (sva.ch){ const C = SINEVA.charge, fast = keys['ShiftLeft'] || keys['ShiftRight'];
    return (svRaging() ? (fast ? C.both : C.rage) : fast ? C.fast : C.speed) * mbSlowMul() * (typeof ghSlowMul === 'function' ? ghSlowMul() : 1) * (typeof wdSpeedMul === 'function' ? wdSpeedMul() : 1); }
  if (medOn()) return spd;
  return spd * SINEVA.athlete.speedMul * (svWinded() ? SINEVA.rage.windMul : 1);
}
const svJumpMul = () => SV_ME() ? SINEVA.athlete.jumpMul : 1;
const svAimRate = () => SV_ME() ? SINEVA.athlete.aimRate : 10;
function svSees(id){ return (sva.sense.get(id) || 0) > performance.now(); }

/* ---------- clean slates ---------- */
function svCure(){                      // dead, or a new round
  sva.sh = 0; sva.pressUntil = 0; sva.ch = null; sva.rageUntil = 0; sva.windUntil = 0; sva.gAt = 0; sva.rDown = 0; sva.shakeUntil = 0; sva.blow = null; sva.sense.clear();
}
function svClearField(){
  svOnWalls([]);
  for (const c of sva.cans) scene.remove(c.mesh); sva.cans.length = 0;
  for (const f of sva.fx) svFxDrop(f); sva.fx.length = 0;
}
function svReset(){ svCure(); svClearField(); sva.wallQ.length = 0; sva.shAt = 0; sva.rageAt = 0; svScreen(); svHud(); svVmFrame(); }

/* ---------- from the server ---------- */
function onSineva(d){
  if (!d) return;
  const now = performance.now(), was = sva.sh, had = !!sva.ch, chHp = had ? sva.ch.hp : 0;
  sva.sh = d.sh || 0; sva.shAt = now + (d.shIn || 0);
  if (d.press > 0){ if (!svPressing()) svPunchStart(); sva.pressUntil = now + d.press; }
  sva.wallQ = (d.wallQ || []).map(ms => now + ms);
  if (d.ch > 0){ if (!had) svChargeStart(); sva.ch = { until: now + d.ch, hp: d.chHp }; }
  else if (had) svChargeEnd();
  if (d.rage > 0){ if (!svRaging()) svRageStart(); sva.rageUntil = now + d.rage; sva.windUntil = sva.rageUntil + SINEVA.rage.windMs; }
  else if (svRaging()){ sva.rageUntil = now; sva.windUntil = now + SINEVA.rage.windMs; }
  sva.rageAt = now + (d.rageIn || 0);
  if (me.alive) svShieldMoved(was);
  if (had && sva.ch && sva.ch.hp < chHp) Sfx.svGuard();
}
function svShieldMoved(was){
  if (sva.sh > was + 0.5){ sva.flash = 1; Sfx.svShieldUp(); }
  else if (sva.sh < was - 0.01){ sva.flash = sva.sh > 0 ? 0.6 : 1; sva.sh > 0 ? Sfx.svShieldHit() : Sfx.svShieldBreak(); }
}
function onSSense(d){ if (d && d.id) sva.sense.set(d.id, performance.now() + SINEVA.rage.senseMs); }
/* someone else's punch, roar, blow, or a shot stopped by the shield he charges behind */
function onSPunch(d){ const o = d && others.get(d.id); if (!o) return; Sfx.svPunch({ x: o.tx, z: o.tz }); o.svB = { k: 'press', at: performance.now() }; }
function onSRoar(d){ const o = d && others.get(d.id); if (o) Sfx.svRoar({ x: o.tx, z: o.tz }); }
function onSGuard(d){
  const o = d && others.get(d.id); if (!o) return;
  const at = { x: o.tx, z: o.tz }; Sfx.svGuard(at);
  if (o.svGuard) o.svGuard.userData.hit = 1;
  if (d.broke) svShards(new THREE.Vector3(o.tx, (o.ty || 0) + 1, o.tz), 10, 0x3b402b);
}
function onSBlow(d){
  if (!d) return;
  const bash = d.k === 'bash' && d.hit;
  if (bash && Number.isFinite(d.x)) svImpact(d.x, d.y, d.z, d.yaw || 0);
  if (bash && d.t === myId) svShake(650, 1);                 // it was me
  if (d.id === myId){ if (d.hit) svLanded(d.k); return; }
  const o = others.get(d.id); if (!o) return;
  o.svB = { k: d.k, at: performance.now() };
  Sfx[bash ? 'svBashHit' : d.hit ? 'svBlowHit' : 'svSwing']({ x: o.tx, z: o.tz });
}

/* ---------- the keys ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'sshield') return svShieldKey();
    if (k === 'swall'){ if (!svReady()) return; if (svPressing() || sva.ch) return; sva.gAt = performance.now(); return; }   // a tap or a hold: let go, or svKeysFrame, says which
    if (k === 'srage') return svRageKey();
    return _useAgentKey(k); }; }
addEventListener('keyup', e => {
  if (e.code !== 'KeyG' || !SV_ME()) return;
  if (sva.gAt){ sva.gAt = 0; svThrow(); }
  else if (sva.ch){ if (gameMode === 'mp'){ if (socket) socket.emit('scharge', { off: 1 }); } else svChargeEnd(); }
});
const svHandsFree = () => gameState === 'playing' && me.alive && !paused && !playLoading && !supplyOpen();
{ const _down = btnDown, _up = btnUp;
  btnDown = function(b){
    if (SV_ME() && svHandsFree()){
      if (sva.ch){ if (b === 0) svBash(); return; }
      if (b === 0 && svPressing()) return;
      if (b === 2 && svRaging() && !svPressing()){          // close combat: a tap strikes, held aims
        sva.rDown = performance.now(); return; }
    }
    _down(b);
  };
  btnUp = function(b){
    if (b === 2 && sva.rDown){ sva.rDown = 0; svBlow(false); return; }
    _up(b);
  };
  sva.aimNow = () => _down(2); }
/* nothing is fired with both hands busy; on the range his own rounds wear his own wall, so he can see it break */
{ const _shoot = shoot;
  shoot = function(){
    if (svHands()) return;
    const was = lastShot; _shoot();
    if (gameMode === 'mp' || !SV_ME() || lastShot === was || !sva.walls.size) return;
    const w = curW(); if (w.ability) return;
    const o = camera.position, d = bcAim(); _bcRay.set(o, d); _bcRay.far = w.melee ? w.reach : w.range;
    const h = _bcRay.intersectObjects(wallMeshes, false)[0], u = h && h.object.userData;
    if (u && u.svWall) svLocalHurt(u.svWall, u.svHalf, (w.melee ? w.combo[0] : w.dmg) * (w.pellets || 1));
  }; }
/* C in the rage is the kick (Jack, 2026-12-25); true: input.js leaves the crouch and slide alone. He stands up for it */
function svKickKey(again){
  if (!SV_ME() || !svRaging() || !me.alive) return false;
  if (!again && svHandsFree()){ me.stance = 'stand'; svBlow(true); }
  return true;
}
function svKeysFrame(now){
  const R = SINEVA.rage;
  if (sva.gAt && (!me.alive || paused || svHeld())) sva.gAt = 0;
  if (sva.gAt && now - sva.gAt >= SINEVA.wall.holdMs){ sva.gAt = 0; if (keys['KeyG']) svChargeKey(); }
  if (sva.rDown && now - sva.rDown >= R.tapMs){ sva.rDown = 0; if (me.alive && !sva.ch) sva.aimNow(); }
}

/* ================= V: THE CHEST SHIELD ================= */
function svShieldKey(){
  if (!svReady() || svPressing() || sva.ch) return;
  if (sva.sh > 0 || (performance.now() < sva.shAt && !svFree())){ Sfx.empty(); return; }
  if (gameMode === 'mp'){ if (socket) socket.emit('sshield'); return; }
  svPunchStart(); sva.pressUntil = performance.now() + SINEVA.shield.pressMs; sva.pressLocal = true;
}
function svPunchStart(){ sva.pressFrom = performance.now(); aiming = false; if (chargeFrom) chargeFrom = 0; Sfx.svPunch(); }

/* ================= G: THE WALL GEAR ================= */
function svThrow(){
  if (!svReady() || svPressing() || sva.ch) return;
  if (!svFree() && svHave() <= 0){ Sfx.empty(); return; }
  const look = bcAim(), o = camera.position.clone().addScaledVector(look, 0.5); o.y -= 0.2;
  const v = look.clone().multiplyScalar(SINEVA.wall.speed); v.y += 3; v.x += me.hv.x * 0.5; v.z += me.hv.z * 0.5;
  gunKick = Math.max(gunKick, 0.8); Sfx.svThrow();
  if (gameMode === 'mp'){ if (socket) socket.emit('swall', { ox: o.x, oy: o.y, oz: o.z, vx: v.x, vy: v.y, vz: v.z }); return; }
  if (!svFree()) sva.wallQ.push(performance.now() + SINEVA.wall.cdMs);
  const mesh = makeSvGear(); mesh.position.copy(o); scene.add(mesh);
  sva.cans.push({ mesh, pos: o, vel: v, yaw: me.yaw, at: performance.now() });
}
/* the range's thrown gear: it sets on the first top it meets; off a side it drops straight down */
function svCansFrame(dt){
  for (let i = sva.cans.length - 1; i >= 0; i--){
    const g = sva.cans[i]; g.vel.y -= GREN.gravity * dt;
    const step = g.vel.clone().multiplyScalar(dt), dist = step.length(); let set = performance.now() - g.at > SINEVA.wall.fuseMs;
    if (dist > 1e-5){
      const dir = step.clone().divideScalar(dist); _bcRay.set(g.pos, dir); _bcRay.far = dist + 0.08;
      const hit = _bcRay.intersectObjects(wallMeshes, false)[0];
      if (hit && hit.face){
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        g.pos.addScaledVector(dir, Math.max(0, hit.distance - 0.08));
        if (n.y > 0.6) set = true; else { g.pos.addScaledVector(n, 0.2); g.vel.set(0, Math.min(0, g.vel.y), 0); }
      } else g.pos.add(step);
    }
    if (g.pos.y < 0.08){ g.pos.y = 0; set = true; }
    g.mesh.position.copy(g.pos); g.mesh.rotation.x += dt * 9;
    if (!set) continue;
    scene.remove(g.mesh); sva.cans.splice(i, 1);
    let y = 0; for (const c of colliders) if (c.maxy <= g.pos.y + 0.15 && c.maxy > y && touches(c, g.pos.x, g.pos.z, FOOT_R)) y = c.maxy;
    const list = svWallList(); while (list.length >= SINEVA.wall.up) list.shift();
    list.push({ id: --sva.wallSeq, by: 'me', x: g.pos.x, y, z: g.pos.z, yaw: g.yaw, hp: [SINEVA.wall.half, SINEVA.wall.half] });
    svOnWalls(list);
  }
}
const svWallList = () => [...sva.walls.values()].map(w => ({ id: w.id, by: w.by, x: w.x, y: w.y, z: w.z, yaw: w.yaw, hp: w.hp.slice() }));
/* the walls standing now: new ones go up, halves that broke come down */
function svOnWalls(list){
  const keep = new Map((list || []).map(w => [w.id, w]));
  for (const [id, w] of sva.walls) if (!keep.has(id)){ svHalfDown(w, 0, w.hp[0] > 0); svHalfDown(w, 1, w.hp[1] > 0); scene.remove(w.g); sva.walls.delete(id); }
  for (const d of keep.values()){
    let w = sva.walls.get(d.id);
    if (!w){ w = svWallUp(d); sva.walls.set(d.id, w); }
    for (const h of [0, 1]){ const hp = d.hp[h]; if (hp <= 0) svHalfDown(w, h); else svHalfHp(w, h, hp); }
  }
}
function svWallUp(d){
  const g = new THREE.Group(); g.position.set(d.x, d.y, d.z); g.rotation.y = d.yaw; scene.add(g);
  const w = { id: d.id, by: d.by, x: d.x, y: d.y, z: d.z, yaw: d.yaw, hp: d.hp.slice(), g, at: performance.now(), until: performance.now() + SINEVA.wall.ms, half: [], rects: sinevaWallRects(d.x, d.y, d.z, d.yaw), solid: [] };
  const W = SINEVA.wall;
  for (const h of [0, 1]){
    if (d.hp[h] <= 0){ w.rects[h] = []; w.half.push(null); w.solid.push(null); continue; }
    const m = makeSvWallHalf(h ? 1 : -1); g.add(m); w.half.push(m);
    /* what rounds and rays meet: one plain box */
    const s = new THREE.Mesh(opGeo('svsolid', () => new THREE.BoxGeometry(W.w / 2, W.h, W.thick)), opMat('sv_solid', 0x000000, 0, 1)); s.visible = false;
    s.position.set((h ? 1 : -1) * W.w / 4, W.h / 2, 0); s.userData = { svWall: d.id, svHalf: h, keep: true }; g.add(s); w.solid.push(s);
    for (const r of w.rects[h]) colliders.push(r); wallMeshes.push(s);
  }
  g.updateMatrixWorld(true);
  Sfx.svWallSet({ x: d.x, z: d.z }); svDust(d.x, d.y, d.z, d.yaw);
  return w;
}
function svHalfHp(w, h, hp){
  if (!w.half[h]) return;
  if (hp < w.hp[h]){ w.half[h].userData.hit = 1; Sfx.svWallHit({ x: w.x, z: w.z }); }
  w.hp[h] = hp; const k = hp / SINEVA.wall.half, u = w.half[h].userData;
  u.cracks.material.opacity = Math.max(0, Math.min(0.9, (0.85 - k) * 1.3)); u.cracks.visible = k < 0.85;
  u.glow.color.setHex(0x05080c); u.glow.emissive.setHex(k > 0.6 ? SV_BLUE : k > 0.3 ? 0xffa02e : SV_RED);
}
function svHalfDown(w, h, quiet){
  const m = w.half[h]; if (!m) return;
  for (const r of w.rects[h]){ const i = colliders.indexOf(r); if (i >= 0) colliders.splice(i, 1); }
  const i = wallMeshes.indexOf(w.solid[h]); if (i >= 0) wallMeshes.splice(i, 1);
  w.rects[h] = []; w.hp[h] = 0; w.g.remove(m); w.g.remove(w.solid[h]); w.half[h] = null; w.solid[h] = null;
  m.userData.glow.dispose(); m.userData.cracks.material.dispose();
  if (gameState !== 'playing') return;
  const p = new THREE.Vector3((h ? 1 : -1) * SINEVA.wall.w / 4, SINEVA.wall.h / 2, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), w.yaw).add(w.g.position);
  if (quiet) Sfx.svThrow({ x: w.x, z: w.z }); else Sfx.svWallBreak({ x: w.x, z: w.z });      // folded away, or shot down
  svShards(p, quiet ? 5 : 16, 0x3b402b);
}
function onSWallHit(d){ const w = d && sva.walls.get(d.id); if (w) svHalfHp(w, d.half, d.hp); }
function svLocalHurt(id, h, dmg){
  const list = svWallList(), w = list.find(q => q.id === id); if (!w) return;
  w.hp[h] = Math.max(0, w.hp[h] - dmg); svOnWalls(list.filter(q => q.hp[0] > 0 || q.hp[1] > 0));
}
function svWallsFrame(dt){
  const now = performance.now();
  for (const w of [...sva.walls.values()]){
    const k = Math.min(1, (now - w.at) / 380), up = k >= 1 ? 1 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 5), left = w.until - now;
    w.half.forEach((m, h) => { if (!m) return;
      m.scale.set(Math.max(0.12, Math.min(1, k * 1.9)), Math.max(0.05, up), 1);            // it folds out to both sides and up
      const u = m.userData; u.hit = Math.max(0, (u.hit || 0) - dt * 5);
      u.glow.emissiveIntensity = (left < 6000 && Math.sin(now / 90) < 0 ? 0.2 : 1.5) + u.hit * 3; });
    if (gameMode !== 'mp' && left <= 0) svOnWalls(svWallList().filter(q => q.id !== w.id));
  }
}

/* ---- held: the shield in front of him ---- */
function svChargeKey(){
  if (!svReady() || svPressing() || sva.ch) return;
  if (!svFree() && svHave() <= 0){ Sfx.empty(); return; }
  if (gameMode === 'mp'){ if (socket) socket.emit('scharge'); return; }
  if (!svFree()) sva.wallQ.push(performance.now() + SINEVA.wall.cdMs);
  svChargeStart(); sva.ch = { until: performance.now() + SINEVA.charge.ms, hp: SINEVA.charge.hp };
}
function svChargeStart(){ aiming = false; wantFire = false; semiQueued = false; if (chargeFrom) chargeFrom = 0; me.stance = 'stand'; slideT = 0; Sfx.svChargeUp();
  if (gameMode === 'mp' && !keys['KeyG'] && socket) socket.emit('scharge', { off: 1 }); }        // let go before the answer came
function svChargeEnd(){ if (!sva.ch) return; const broke = sva.ch.hp <= 0; sva.ch = null; broke ? Sfx.svWallBreak() : Sfx.svThrow(); }
function svBash(){
  const now = performance.now(), C = SINEVA.charge;
  if (now - sva.bashAt < C.gapMs || !svReady()) return;
  sva.bashAt = now; Sfx.svSwing();
  if (gameMode === 'mp'){ if (socket) socket.emit('sbash'); return; }
  if (svLocalBlow(C, C.ahead + C.reach)){ svLanded('bash'); svImpact(sva.at.x, sva.at.y, sva.at.z, me.yaw); svChargeEnd(); }
}

/* ================= X: RAGE ================= */
function svRageKey(){
  if (!svReady() || svRaging()) return;
  const now = performance.now(), R = SINEVA.rage;
  if (now < sva.rageAt && !svFree()){ Sfx.empty(); return; }
  if (gameMode === 'mp'){ if (socket) socket.emit('srage'); return; }
  svRageStart(); sva.rageUntil = now + R.ms; sva.windUntil = sva.rageUntil + R.windMs; sva.rageAt = svFree() ? sva.windUntil : sva.rageUntil + R.cdMs;
  me.hp += R.hp;
}
function svRageStart(){ Sfx.svRoar(); landV -= 1.2; }
/* the gun strike and the kick; harder from a jump */
function svBlow(kick){
  const now = performance.now(), R = SINEVA.rage;
  if (!svReady() || !svRaging() || sva.ch || svPressing() || medOn() || now - sva.hitAt < R.gapMs) return;
  const air = !me.onGround, k = air ? (kick ? 'airKick' : 'airStrike') : kick ? 'kick' : 'strike';
  sva.hitAt = now; sva.blow = { k, at: now }; aiming = false; Sfx.svSwing();
  if (gameMode === 'mp'){ if (socket) socket.emit('sstrike', { kick: kick ? 1 : 0, air: air ? 1 : 0 }); return; }
  if (svLocalBlow(R[k], R.reach)) svLanded(k);
}
function svLanded(k){ const bash = k === 'bash'; Sfx[bash ? 'svBashHit' : 'svBlowHit'](); if (bash) svShake(320, 0.5); landV -= bash ? 3 : /kick/i.test(k) ? 1.6 : 0.9; gunKick = Math.max(gunKick, 0.6); }
/* the range: the nearest target in front takes the damage, and stays where it is */
function svLocalBlow(B, reach){
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), o = new THREE.Vector3(me.x, me.feetY + 1.25, me.z); let best = null, bd = reach;
  for (const b of localBots){ if (!b.alive) continue;
    const s = botS(b), dx = b.x - me.x, dz = b.z - me.z, flat = Math.max(0, Math.hypot(dx, dz) - (s - 1) * 0.45), dy = botY(b) + 1.0 * s - o.y;
    if (flat > bd || dy > 1.9 * s || dy < -(B.drop || 1.9) || (flat > 0.5 && (dx * fx + dz * fz) / Math.hypot(dx, dz) < SINEVA.rage.arc)) continue;
    const d = new THREE.Vector3(dx, dy, dz), L = d.length(); if (L > 0.1){ _bcRay.set(o, d.divideScalar(L)); _bcRay.far = L; if (_bcRay.intersectObjects(wallMeshes, false).length) continue; }
    best = b; bd = flat; }
  if (!best) return false;
  sva.at = { x: best.x, y: botY(best) + 1.1 * botS(best), z: best.z };
  best.hp -= B.dmg; hitmark('torso');
  if (best.hp <= 0 && best.alive){ best.alive = false; best.mesh.visible = false; extinguish(best); localKills++; creditKill(); setTimeout(() => respawnLocalBot(best), 2000); }
  return true;
}

/* ================= THE FRAME ================= */
function updateSineva(dt){
  const now = performance.now();
  svCansFrame(dt); svWallsFrame(dt); svFxFrame(dt); svOthersFrame(dt, now);
  if (SV_ME()){
    if (!me.alive && (sva.ch || sva.sh || sva.rageUntil || sva.pressUntil)) svCure();
    svKeysFrame(now);
    if (sva.ch){ me.stance = 'stand'; slideT = 0; aiming = false; }
    if (gameMode !== 'mp'){
      if (sva.pressLocal && now >= sva.pressUntil){ sva.pressLocal = false; if (me.alive && sva.pressUntil){ const was = sva.sh; sva.sh = SINEVA.shield.hp; svShieldMoved(was); } }
      if (sva.ch && now >= sva.ch.until) svChargeEnd();
    } else if (sva.ch && now >= sva.ch.until + 400) sva.ch = null;                   // the server's word got lost
  }
  sva.flash = Math.max(0, sva.flash - dt * 2.2);
  svScreen(); svHud(); svVmFrame();
}
function svScreen(){
  const now = performance.now(), live = SV_ME() && gameState === 'playing' && me.alive;
  mbShow(mbSheet('svsh', 'background:radial-gradient(ellipse at center, transparent 58%, rgba(60,150,255,.42) 100%);'), live ? Math.min(1, (sva.sh > 0 ? 0.28 + 0.05 * Math.sin(now / 420) : 0) + sva.flash) : 0);
  const left = sva.rageUntil - now;
  mbShow(mbSheet('svrage', 'background:radial-gradient(ellipse at center, transparent 50%, rgba(210,30,14,.50) 100%);'), live && left > 0 ? Math.min(1, left / 700) * (0.72 + 0.20 * Math.pow(Math.max(0, Math.sin(now / 210)), 3)) : 0);
  mbShow(mbSheet('svwind', 'background:radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,.6) 100%);'), live && svWinded() ? Math.min(1, (sva.windUntil - now) / 500) * (0.75 + 0.25 * Math.sin(now / 130)) : 0);
  const on = live && left > 0; if (on !== document.body.classList.contains('svrage')) document.body.classList.toggle('svrage', on);
}
/* the blue bar over his health, and the front shield's while he charges */
let svHudSig = '';
function svHud(){
  const on = SV_ME() && gameState === 'playing' && me.alive, a = on && sva.sh > 0 ? Math.ceil(sva.sh) : 0, b = on && sva.ch ? Math.ceil(sva.ch.hp) : 0, sig = a + '|' + b;
  if (sig === svHudSig) return; svHudSig = sig;
  for (const [id, v, max] of [['svRow', a, SINEVA.shield.hp], ['svChRow', b, SINEVA.charge.hp]]){
    const row = document.getElementById(id); if (!row) continue;
    row.style.display = v > 0 ? '' : 'none'; if (!v) continue;
    document.getElementById(id + 'Num').textContent = v; document.getElementById(id + 'Fill').style.width = Math.min(100, v / max * 100) + '%';
  }
}

/* ---------- what others see on him ---------- */
function svOthersFrame(dt, now){
  for (const o of others.values()){
    if (o.agent !== 'sineva') continue;
    const f = o.alive ? o.svF || 0 : 0, at = { x: o.tx, z: o.tz };
    if ((f & 1) && !o.svHull){ o.svHull = makeSvHull(SV_BLUE); o.mesh.add(o.svHull); Sfx.svShieldUp(at); }
    else if (!(f & 1) && o.svHull){ o.mesh.remove(o.svHull); o.svHull = null; if (o.alive){ Sfx.svShieldBreak(at); svShards(new THREE.Vector3(o.tx, (o.ty || 0) + 1.2, o.tz), 12, SV_BLUE, true); } }
    if ((f & 2) && !o.svRage){ o.svRage = makeSvHull(SV_RED); o.svRage.scale.setScalar(1.03); o.mesh.add(o.svRage); }
    else if (!(f & 2) && o.svRage){ o.mesh.remove(o.svRage); o.svRage = null; }
    if ((f & 4) && !o.svGuard){ o.svGuard = makeSvShield(); o.svGuard.position.set(0, 0.42, SINEVA.charge.ahead - 0.12); o.svGuard.rotation.y = Math.PI; o.mesh.add(o.svGuard); Sfx.svChargeUp(at); }
    else if (!(f & 4) && o.svGuard){ o.mesh.remove(o.svGuard); o.svGuard = null; }
    if (o.svHull) svHullFrame(o.svHull, now, 0.34); if (o.svRage) svHullFrame(o.svRage, now, 0.22);
  }
}
/* loop.js, after a player's walk is drawn: his blow on top of it */
function svPose(o){
  const B = o.svB; if (!B) return;
  const ms = B.k === 'press' ? 600 : 380, k = (performance.now() - B.at) / ms, m = o.mesh, u = m.userData;
  if (k >= 1){ o.svB = null; m.rotation.z = 0; return; }
  const e = Math.sin(Math.PI * Math.min(1, k * 1.0));
  if (/kick/i.test(B.k)){ if (u.ll) u.ll.rotation.x = -1.55 * e; m.rotation.x -= 0.22 * e; }
  else if (B.k === 'press') m.rotation.z = 0.07 * e;
  else { m.rotation.x += 0.26 * e; m.rotation.z = -0.16 * e; }
}
/* loop.js, after the gun is placed: the gun strike turns it across and drives it forward */
function svGunPose(){
  const B = sva.blow; if (!B || !SV_ME()) return;
  const k = (performance.now() - B.at) / 340; if (k >= 1 || /kick/i.test(B.k)) return;
  const e = k < 0.35 ? Math.sin(k / 0.35 * Math.PI / 2) : Math.cos((k - 0.35) / 0.65 * Math.PI / 2);
  gun.position.x -= 0.20 * e; gun.position.y += 0.07 * e; gun.position.z -= 0.24 * e;
  gun.rotation.y += 1.05 * e; gun.rotation.z += 0.42 * e;
}

/* ================= WHAT IT LOOKS LIKE ================= */
const SVM = {
  olive: () => opMat('sv_olive', 0x3b402b, 0.18, 0.62, { map: opTextures().worn }), oliveD: () => opMat('sv_olived', 0x24281b, 0.2, 0.6, { map: opTextures().worn }),
  steel: () => opMat('sv_steel', 0x545c66, 0.8, 0.38, { map: opTextures().worn }), dark: () => opMat('sv_dark', 0x14171b, 0.4, 0.55), rub: () => opMat('oprubber', 0x0c0c0d, 0.0, 0.95),
  silver: () => opMat('sv_silver', 0xb9bfc7, 0.9, 0.28), navy: () => opMat('sv_navy', 0x141a26, 0.0, 0.88, { normalMap: opTextures().cloth }),
  glass: () => opMat('sv_glass', 0x9cc8f0, 0.1, 0.06, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  glow: () => opMat('sv_glow', 0x05080c, 0.2, 0.3, { emissive: new THREE.Color(SV_BLUE), emissiveIntensity: 1.6 }),
  skin: () => opMat('sv_skinf', 0xb98f78, 0.0, 0.7), boot: () => opMat('sv_boot', 0x2b2618, 0.05, 0.75, { map: opTextures().worn }),
};
const svAdd = (p, m, geo, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; };
const svBox = (w, h, d, r, bend) => opGeo('svb' + [w, h, d, r, bend].join('_'), () => opRBoxGeo(w, h, d, r || Math.min(w, h, d) * 0.22, bend || 0));
const svCyl = (a, b, h, n) => opGeo('svc' + [a, b, h, n].join('_'), () => new THREE.CylinderGeometry(a, b, h, n || 16));
/* the silver shield he wears on his chest, about 1 high, facing +z */
const svEmblem = () => opGeo('svemblem', () => { const s = new THREE.Shape(); s.moveTo(0, 0.5); s.quadraticCurveTo(0.22, 0.38, 0.42, 0.38); s.quadraticCurveTo(0.44, -0.2, 0, -0.5); s.quadraticCurveTo(-0.44, -0.2, -0.42, 0.38); s.quadraticCurveTo(-0.22, 0.38, 0, 0.5);
  const h = new THREE.Path(); h.moveTo(0, 0.30); h.lineTo(-0.24, 0.24); h.quadraticCurveTo(-0.24, -0.12, 0, -0.30); h.quadraticCurveTo(0.24, -0.12, 0.24, 0.24); h.lineTo(0, 0.30); s.holes.push(h);
  return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 6 }); });
let svCrackTex = null;
function svCracks(){
  if (svCrackTex) return svCrackTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = '#000'; g.lineCap = 'round';
  for (const [x0, y0] of [[80, 90], [175, 60], [140, 180], [60, 200]]) for (let r = 0; r < 8; r++){ let x = x0, y = y0, a = r / 8 * 6.28 + Math.random() * 0.5; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < 5; i++){ a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * 15; y += Math.sin(a) * 15; g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 26; i++){ g.fillStyle = 'rgba(0,0,0,.85)'; g.beginPath(); g.arc(20 + Math.random() * 216, 20 + Math.random() * 216, 2 + Math.random() * 5, 0, 6.3); g.fill(); }
  return (svCrackTex = new THREE.CanvasTexture(c));
}
/* half of the wall: s = -1 left, 1 right. -z is the side the enemy sees */
function makeSvWallHalf(s){
  const g = new THREE.Group(), O = SVM.olive(), OD = SVM.oliveD(), ST = SVM.steel(), D = SVM.dark(), RU = SVM.rub(), SI = SVM.silver(), W = SINEVA.wall.w / 2, X = x => s * x;
  const glow = SVM.glow().clone(); if (SVM.glow().onBeforeCompile) glow.onBeforeCompile = SVM.glow().onBeforeCompile;
  /* the frame: a foot rail with teeth, two posts, a top rail with rubber on it */
  svAdd(g, D, svBox(W - 0.02, 0.09, 0.24, 0.018), X(W / 2), 0.045, 0); for (let i = 0; i < 6; i++) svAdd(g, ST, svBox(0.05, 0.05, 0.28, 0.01), X(0.14 + i * 0.245), 0.03, 0);
  for (const x of [0.045, W - 0.045]) svAdd(g, ST, svBox(0.075, 1.38, 0.115, 0.016), X(x), 0.76, 0);
  svAdd(g, ST, svBox(W - 0.02, 0.07, 0.125, 0.018), X(W / 2), 1.46, 0); svAdd(g, RU, svBox(W - 0.2, 0.022, 0.09, 0.008), X(W / 2), 1.492, 0);
  /* armour: two big plates in front, each with raised ribs, bolts and a bevelled inner face; thinner sheets behind */
  for (const [y, h] of [[0.42, 0.60], [1.09, 0.62]]){
    svAdd(g, O, svBox(W - 0.17, h, 0.062, 0.016), X(W / 2), y, -0.042); svAdd(g, OD, svBox(W - 0.17, h, 0.03, 0.01), X(W / 2), y, 0.032);
    svAdd(g, OD, svBox(W - 0.42, h - 0.24, 0.02, 0.008), X(W / 2), y, -0.078);
    for (const x of [0.17, W - 0.17]) for (const dy of [-1, 1]){ svAdd(g, D, svCyl(0.021, 0.021, 0.012, 6), X(x), y + dy * (h / 2 - 0.07), -0.077, Math.PI / 2); svAdd(g, SI, svCyl(0.011, 0.011, 0.016, 10), X(x), y + dy * (h / 2 - 0.07), -0.078, Math.PI / 2); }
    for (const x of [0.33, W - 0.33]) svAdd(g, O, svBox(0.04, h - 0.1, 0.035, 0.01), X(x), y, -0.08);
  }
  svAdd(g, SI, svEmblem(), X(W / 2), 0.44, -0.098, 0, Math.PI, 0).scale.set(0.24, 0.24, 0.12);
  /* the sight slit: a hood, blue glass */
  svAdd(g, D, svBox(0.52, 0.12, 0.05, 0.014), X(W / 2), 1.23, -0.078); svAdd(g, glow, svBox(0.44, 0.03, 0.012, 0.005), X(W / 2), 1.23, -0.103); svAdd(g, D, svBox(0.52, 0.12, 0.03, 0.01), X(W / 2), 1.23, 0.05); svAdd(g, SVM.glass(), svBox(0.44, 0.06, 0.012, 0.004), X(W / 2), 1.23, 0.068);
  /* the light between the plates, front and back: its colour is what is left of this half */
  for (const z of [-0.055, 0.052]){ svAdd(g, D, svBox(W - 0.17, 0.05, 0.03, 0.008), X(W / 2), 0.752, z); svAdd(g, glow, svBox(W - 0.27, 0.016, 0.012, 0.004), X(W / 2), 0.752, z + Math.sign(z) * 0.015); }
  /* behind: braces to the floor, a piston on each, the cable and the handle it is carried by */
  for (const x of [0.32, W - 0.32]){
    svAdd(g, ST, svBox(0.045, 1.02, 0.035, 0.01), X(x), 0.51, 0.235, 0.36); svAdd(g, D, svBox(0.13, 0.025, 0.12, 0.008), X(x), 0.014, 0.42);
    svAdd(g, D, svCyl(0.021, 0.021, 0.34), X(x), 0.45, 0.17, 1.0); svAdd(g, SI, svCyl(0.011, 0.011, 0.30), X(x), 0.34, 0.31, 1.0);
    svAdd(g, D, svBox(0.07, 0.06, 0.06, 0.012), X(x), 0.98, 0.065);
  }
  svAdd(g, RU, opGeo('svhandle', () => new THREE.TorusGeometry(0.075, 0.013, 8, 16, Math.PI)), X(W / 2), 1.03, 0.055, 0, 0, Math.PI).scale.set(1.3, 0.8, 1);
  svAdd(g, RU, opGeo('svcable', () => new THREE.TorusGeometry(0.2, 0.008, 6, 20, Math.PI)), X(W / 2), 0.62, 0.055, 0, 0, Math.PI);
  /* hazard bars at the outer foot */
  for (let i = 0; i < 4; i++) svAdd(g, i % 2 ? D : opMat('sv_warn', 0xb38a1c, 0.1, 0.6), svBox(0.028, 0.075, 0.01, 0.003), X(W - 0.12 - i * 0.034), 0.17, -0.078, 0, 0, s * 0.35);
  opMerge(g, [], []);
  const cracks = new THREE.Mesh(opGeo('svcrack', () => new THREE.PlaneGeometry(SINEVA.wall.w / 2 - 0.1, 1.36)), new THREE.MeshBasicMaterial({ map: svCracks(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  cracks.position.set(X(W / 2), 0.75, -0.112); cracks.visible = false; g.add(cracks);
  g.userData = { glow, cracks, hit: 0 };
  return g;
}
/* the same gear held as a shield: about 0.95 x 1.25, its front to -z, its foot at 0 */
function makeSvShield(){
  const g = new THREE.Group(), O = SVM.olive(), OD = SVM.oliveD(), ST = SVM.steel(), D = SVM.dark(), RU = SVM.rub(), SI = SVM.silver(), G = SVM.glow();
  svAdd(g, O, svBox(0.84, 0.62, 0.05, 0.02, 0.55), 0, 0.34, 0.01, 0, Math.PI, 0); svAdd(g, OD, svBox(0.92, 1.22, 0.035, 0.016, 0.5), 0, 0.625, 0.045, 0, Math.PI, 0);
  for (const s of [-1, 1]){ svAdd(g, O, svBox(0.17, 0.50, 0.05, 0.018), s * 0.335, 0.94, 0.045, 0, s * 0.18, 0); svAdd(g, ST, svBox(0.05, 1.20, 0.08, 0.016), s * 0.465, 0.625, 0.10, 0, s * 0.25, 0); svAdd(g, G, svBox(0.012, 0.95, 0.012, 0.004), s * 0.462, 0.64, 0.052, 0, s * 0.25, 0); }
  svAdd(g, O, svBox(0.52, 0.12, 0.05, 0.016), 0, 1.13, 0.012); svAdd(g, D, svBox(0.50, 0.28, 0.03, 0.012), 0, 0.925, 0.012); svAdd(g, SVM.glass(), svBox(0.42, 0.20, 0.045, 0.01), 0, 0.925, 0.005); svAdd(g, G, svBox(0.42, 0.008, 0.012, 0.003), 0, 0.812, -0.010);
  svAdd(g, SI, svEmblem(), 0, 0.42, -0.028, 0, Math.PI, 0).scale.set(0.26, 0.26, 0.14);
  for (const s of [-1, 1]) for (const y of [0.10, 0.57]){ svAdd(g, D, svCyl(0.02, 0.02, 0.014, 6), s * 0.33, y, 0.01, Math.PI / 2); svAdd(g, SI, svCyl(0.010, 0.010, 0.018, 10), s * 0.33, y, 0.008, Math.PI / 2); }
  svAdd(g, RU, svBox(0.86, 0.04, 0.09, 0.012), 0, 0.02, 0.05); svAdd(g, ST, svBox(0.62, 0.05, 0.08, 0.014), 0, 1.225, 0.05);
  /* behind: the grip, the arm loop, the folded braces */
  svAdd(g, RU, svCyl(0.017, 0.017, 0.17), 0.12, 0.70, 0.135); for (const y of [0.615, 0.785]) svAdd(g, D, svBox(0.03, 0.025, 0.09, 0.006), 0.12, y, 0.095);
  svAdd(g, D, opGeo('svloop', () => new THREE.TorusGeometry(0.075, 0.014, 6, 16, Math.PI)), -0.16, 0.66, 0.090, Math.PI / 2, 0, 0).scale.set(1, 1, 3);
  for (const s of [-1, 1]) svAdd(g, ST, svBox(0.03, 0.9, 0.025, 0.007), s * 0.30, 0.6, 0.118);
  svAdd(g, D, svBox(0.16, 0.10, 0.04, 0.01), 0, 0.42, 0.085); svAdd(g, G, svBox(0.10, 0.012, 0.01, 0.003), 0, 0.44, 0.108);
  opMerge(g, [], []); return g;
}
/* folded and thrown: a slab with a handle, straps and a lamp */
function makeSvGear(){
  const g = new THREE.Group(), O = SVM.olive(), OD = SVM.oliveD(), ST = SVM.steel(), D = SVM.dark(), G = SVM.glow();
  for (const [y, m] of [[-0.036, O], [0, OD], [0.036, O]]) svAdd(g, m, svBox(0.42, 0.03, 0.28, 0.01), 0, y, 0);
  for (const s of [-1, 1]){ svAdd(g, ST, svBox(0.03, 0.115, 0.29, 0.008), s * 0.20, 0, 0); svAdd(g, D, svBox(0.035, 0.12, 0.295, 0.006), s * 0.10, 0, 0); }
  svAdd(g, D, opGeo('svgrip', () => new THREE.TorusGeometry(0.06, 0.010, 6, 14, Math.PI)), 0, 0, 0.14, Math.PI / 2, 0, 0);
  svAdd(g, G, svBox(0.12, 0.012, 0.012, 0.003), 0, 0.02, -0.142); svAdd(g, SVM.silver(), svEmblem(), 0, 0.052, 0, -Math.PI / 2, 0, 0).scale.set(0.13, 0.13, 0.06);
  opMerge(g, [], []); return g;
}
/* the shimmer round a body: cells of light on a loose shell, drifting up */
let svHexTex = null;
function svHexes(){
  if (svHexTex) return svHexTex;
  const c = document.createElement('canvas'); c.width = 192; c.height = 222; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 192, 222); g.strokeStyle = '#fff';
  const r = 37, w = 64, h = 55.5;
  for (let j = -1; j < 6; j++) for (let i = -1; i < 5; i++){ const x = i * w + (j % 2 ? w / 2 : 0), y = j * h; g.globalAlpha = 0.85; g.lineWidth = 2.6; g.beginPath(); for (let k = 0; k < 7; k++){ const a = Math.PI / 6 + k * Math.PI / 3; g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } g.stroke(); }
  svHexTex = new THREE.CanvasTexture(c); svHexTex.wrapS = svHexTex.wrapT = THREE.RepeatWrapping; svHexTex.repeat.set(1.6, 1.0); return svHexTex;
}
function makeSvHull(col){
  const t = svHexes().clone(); t.needsUpdate = true;
  const geo = opGeo('svhull', () => opLoftGeo([[0.04, 0.17, 0.19, 0.02], [0.4, 0.23, 0.19, 0], [0.85, 0.27, 0.22, 0], [1.15, 0.33, 0.29, 0.02], [1.42, 0.37, 0.30, 0.02], [1.56, 0.28, 0.24, 0], [1.68, 0.20, 0.20, 0], [1.85, 0.17, 0.18, 0], [1.94, 0.06, 0.07, 0]], 22, 2.1, 1));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, map: t, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = 5; m.castShadow = false; return m;
}
function svHullFrame(m, now, k){ m.material.map.offset.y = -(now / 5200) % 1; m.material.opacity = k * (0.75 + 0.25 * Math.sin(now / 260)); }

/* ---------- first person: the punch, the shield, the boot ---------- */
const SVV = { g: null, arm: null, shield: null, boot: null, shimmer: 0 };
function svVmBuild(){
  if (SVV.g) return SVV;
  const N = SVM.navy(), O = SVM.olive(), OD = SVM.oliveD(), D = SVM.dark(), RU = SVM.rub(), SK = SVM.skin(), B = SVM.boot(), ST = SVM.steel(), G = SVM.glow();
  const g = SVV.g = new THREE.Group(); g.visible = false; camera.add(g);
  /* a forearm lying along -z, fist at the origin: padded sleeve, olive straps, the device plate, a fingerless glove */
  const arm = () => { const a = new THREE.Group();
    const sl = svAdd(a, N, opGeo('svsleeve', () => opLimbGeo(0.058, 0.044, 0.30, 0.12, 0.3)), 0, 0, 0.36, -Math.PI / 2, 0, 0); sl.rotation.x = Math.PI / 2;
    for (const z of [0.12, 0.25]) svAdd(a, O, svCyl(0.055, 0.052, 0.030, 18), 0, 0, z, Math.PI / 2); svAdd(a, D, svBox(0.066, 0.020, 0.11, 0.007), 0, 0.050, 0.185); svAdd(a, G, svBox(0.034, 0.006, 0.05, 0.002), 0, 0.061, 0.185);
    svAdd(a, OD, svCyl(0.043, 0.041, 0.05, 18), 0, 0, 0.065, Math.PI / 2); svAdd(a, OD, svBox(0.088, 0.062, 0.078, 0.022), 0, 0, 0.005);
    svAdd(a, RU, svBox(0.082, 0.022, 0.030, 0.008), 0, 0.026, -0.036);
    for (let i = 0; i < 4; i++){ const x = -0.031 + i * 0.0207; svAdd(a, OD, svBox(0.020, 0.050, 0.030, 0.008), x, 0.002, -0.044); svAdd(a, SK, svBox(0.0185, 0.022, 0.036, 0.008), x, -0.026, -0.026); }
    svAdd(a, SK, svBox(0.024, 0.024, 0.052, 0.010), 0.040, -0.018, -0.018, 0, 0.5, 0); opMerge(a, [], []); return a; };
  SVV.arm = arm(); g.add(SVV.arm);
  SVV.shield = new THREE.Group(); const sh = makeSvShield(); SVV.shield.add(sh); const a2 = arm(); a2.position.set(0.12, 0.70, 0.20); a2.rotation.set(0.15, 0.35, 0.2); SVV.shield.add(a2); const a3 = arm(); a3.position.set(-0.16, 0.66, 0.17); a3.rotation.set(0.2, -0.45, -0.3); SVV.shield.add(a3); g.add(SVV.shield);
  /* the boot, sole first: the foot along +y, the leg back along +z */
  const b = SVV.boot = new THREE.Group();
  svAdd(b, N, opGeo('svshin', () => opLimbGeo(0.092, 0.068, 0.44, 0.12, 0.3)), 0, 0, 0.60, Math.PI / 2, 0, 0); svAdd(b, ST, svBox(0.10, 0.04, 0.27, 0.014), 0, 0.075, 0.33); svAdd(b, D, svBox(0.02, 0.012, 0.24, 0.004), 0, 0.097, 0.33);
  svAdd(b, OD, svBox(0.135, 0.06, 0.15, 0.024), 0, 0.085, 0.56);
  svAdd(b, B, opGeo('svshaft', () => new THREE.CylinderGeometry(0.075, 0.070, 0.16, 20)), 0, 0, 0.14, Math.PI / 2); svAdd(b, B, svBox(0.12, 0.27, 0.085, 0.034), 0, 0.055, 0.045); svAdd(b, RU, svBox(0.13, 0.29, 0.036, 0.014), 0, 0.055, 0.0);
  for (let i = 0; i < 7; i++) svAdd(b, RU, svBox(0.126, 0.020, 0.018, 0.005), 0, -0.065 + i * 0.041, -0.022); for (let i = 0; i < 4; i++) svAdd(b, D, svBox(0.07, 0.008, 0.008, 0.002), 0, 0.074 - i * 0.004, 0.10 + i * 0.024);
  opMerge(b, [], []); g.add(b);
  g.traverse(o => { if (o.isMesh){ o.castShadow = false; o.frustumCulled = false; } });
  return SVV;
}
function svVmFrame(){
  const now = performance.now(), on = SV_ME() && gameState === 'playing' && me.alive && !specOn, press = on && svPressing(), kick = on && sva.blow && /kick/i.test(sva.blow.k) && now - sva.blow.at < 420;
  if (!on || !(press || sva.ch || kick)){ if (SVV.g) SVV.g.visible = false; SVV.rise = 0; return; }
  svVmBuild(); SVV.g.visible = true; SVV.arm.visible = press && !sva.ch; SVV.shield.visible = !!sva.ch; SVV.boot.visible = !!kick;
  if (press){                                                    // out to the side, then hard into the chest, and held there a beat
    const k = Math.min(1, (now - sva.pressFrom) / SINEVA.shield.pressMs), a = k < 0.4 ? Math.sin(k / 0.4 * Math.PI / 2) : 1, b = k < 0.4 ? 0 : k < 0.58 ? Math.pow((k - 0.4) / 0.18, 2) : 1, out = k > 0.82 ? (k - 0.82) / 0.18 : 0;
    SVV.arm.position.set(-0.46 + 0.10 * a + 0.30 * b, -0.62 + 0.40 * a - 0.13 * b - 0.4 * out, -0.52 + 0.10 * b); SVV.arm.rotation.set(0.25, -0.25 - 2.05 * b, 0.35 * b);
    if (k >= 0.58 && !SVV.thump){ SVV.thump = true; landV -= 1.0; } if (k < 0.5) SVV.thump = false;
  }
  if (sva.ch){                                                   // low in the view: he looks over the top of it
    SVV.rise = Math.min(1, (SVV.rise || 0) + 0.09); const e = 1 - Math.pow(1 - SVV.rise, 3), t = now / 1000, run = Math.min(1, me.hv.length() / 11), b = (now - sva.bashAt) / 320, j = b < 1 ? Math.sin(Math.PI * b) : 0;
    SVV.shield.position.set(Math.sin(t * 9) * 0.012 * run, -1.42 - 0.7 * (1 - e) + Math.abs(Math.sin(t * 9)) * 0.016 * run + 0.12 * j, -0.74 - 0.30 * j); SVV.shield.rotation.set(-0.06 - 0.25 * j, 0, Math.sin(t * 9) * 0.01 * run);
  }
  if (kick){ const k = (now - sva.blow.at) / 420, e = k < 0.4 ? Math.sin(k / 0.4 * Math.PI / 2) : Math.cos((k - 0.4) / 0.6 * Math.PI / 2);
    SVV.boot.position.set(0.10, -0.95 + 0.68 * e, -0.45 - 0.55 * e); SVV.boot.rotation.set(-0.95 + 0.72 * e, 0.10, 0.08); }
}

/* ---------- bits that fly ---------- */
function svFxDrop(f){ scene.remove(f.g); f.g.traverse(o => { if (o.material && o.userData.own) o.material.dispose(); }); }
function svShards(p, n, col, light){
  const g = new THREE.Group(), bits = [], mat = light ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }) : SVM.olive();
  const geo = light ? opGeo('svhexbit', () => new THREE.CircleGeometry(0.06, 6)) : svBox(0.16, 0.12, 0.035, 0.008);
  for (let i = 0; i < n; i++){ const m = new THREE.Mesh(geo, mat); m.userData.own = !!light; const a = Math.random() * 6.28, r = Math.random();
    m.position.copy(p).add(new THREE.Vector3(Math.cos(a) * r * 0.45, (Math.random() - 0.5) * 0.9, Math.sin(a) * r * 0.45)); m.scale.setScalar(0.5 + Math.random()); g.add(m);
    bits.push({ m, v: new THREE.Vector3(Math.cos(a) * (1 + 2 * r), 1 + Math.random() * 2.6, Math.sin(a) * (1 + 2 * r)), s: (Math.random() - 0.5) * 14 }); }
  scene.add(g); sva.fx.push({ g, t: 0, ms: light ? 650 : 1300, bits, mat: light ? mat : null, floor: Math.max(0, p.y - 0.75) });
}
/* the shield slams into someone: two shock rings along the blow, sparks thrown on past them, dust off the ground */
function svImpact(x, y, z, yaw){
  const p = new THREE.Vector3(x, y, z), fx = -Math.sin(yaw), fz = -Math.cos(yaw), own = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const add = (ms, mat, op, floor, fill) => { const g = new THREE.Group(), bits = []; mat.opacity = op; fill((geo, v, grow, s) => { const m = new THREE.Mesh(geo, mat); m.userData.own = true; m.position.copy(p); g.add(m); bits.push({ m, v, grow, s: s || 0 }); return m; });
    scene.add(g); sva.fx.push({ g, t: 0, ms, bits, mat, op, floor }); };
  const glow = own(0xbfe0ff, 0.9); glow.blending = THREE.AdditiveBlending;
  add(380, glow, 0.9, -99, put => { const ring = opGeo('svring', () => new THREE.RingGeometry(0.72, 1, 40));
    put(ring, new THREE.Vector3(fx * 2, 0, fz * 2), 2.6).rotation.y = yaw; put(ring, new THREE.Vector3(fx * 6, 0, fz * 6), 1.5).rotation.y = yaw; put(opGeo('svflash', () => new THREE.CircleGeometry(1, 28)), new THREE.Vector3(), 0.9).rotation.y = yaw; });
  const spark = own(0xffd9a0, 1); spark.blending = THREE.AdditiveBlending;
  add(620, spark, 1, y - 1.1, put => { for (let i = 0; i < 26; i++){ const a = Math.random() * 6.28, r = 1 + Math.random() * 3.5, f = 4 + Math.random() * 7;
    put(svBox(0.10, 0.018, 0.018, 0.004), new THREE.Vector3(fx * f + Math.cos(a) * r, 1 + Math.random() * 3.2, fz * f + Math.sin(a) * r), 0, 20).rotation.y = yaw + Math.PI / 2; } });
  add(900, own(0x8f8a7c, 0.45), 0.45, y - 1.1, put => { for (let i = 0; i < 16; i++){ const a = i / 16 * 6.28, m = put(opGeo('svpuff', () => new THREE.SphereGeometry(1, 8, 6)), new THREE.Vector3(Math.cos(a) * 2.4 + fx * 2, 0.35, Math.sin(a) * 2.4 + fz * 2), 0.6); m.position.y = y - 1.0; m.scale.setScalar(0.1); } });
}
/* the picture shakes, the aim does not (put back after each frame is drawn, as the air shock does) */
function svShake(ms, k){ const now = performance.now(); sva.shakeUntil = now + ms; sva.shakeMs = ms; sva.shakeK = k; }
{ const _on = airShockShakeOn, _off = airShockShakeOff; let save = null;
  airShockShakeOn = function(){ _on();
    const left = (sva.shakeUntil || 0) - performance.now(); if (left <= 0 || !me.alive) return;
    const e = left / sva.shakeMs, a = 0.16 * sva.shakeK * e * e, t = performance.now() / 1000;
    save = [camera.position.x, camera.position.y, camera.position.z, camera.rotation.x, camera.rotation.z];
    camera.position.x += Math.sin(t * 71) * a * 0.5; camera.position.y += Math.sin(t * 83 + 1) * a * 0.6; camera.position.z += Math.sin(t * 77 + 2) * a * 0.5;
    camera.rotation.x += Math.sin(t * 58 + 3) * a * 0.35; camera.rotation.z += Math.sin(t * 64) * a * 0.55; };
  airShockShakeOff = function(){ if (save){ const S = save; save = null; camera.position.set(S[0], S[1], S[2]); camera.rotation.x = S[3]; camera.rotation.z = S[4]; } _off(); }; }
function svDust(x, y, z, yaw){
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x8f8a7c, transparent: true, opacity: 0.4, depthWrite: false }), bits = [];
  for (let i = 0; i < 12; i++){ const m = new THREE.Mesh(opGeo('svpuff', () => new THREE.SphereGeometry(1, 8, 6)), mat), d = (i / 11 - 0.5) * SINEVA.wall.w, s = i % 2 ? 1 : -1; m.userData.own = true;
    m.position.set(x + Math.cos(yaw) * d, y + 0.08, z - Math.sin(yaw) * d); m.scale.setScalar(0.10); g.add(m); bits.push({ m, v: new THREE.Vector3(-Math.sin(yaw) * s * 0.9, 0.35, -Math.cos(yaw) * s * 0.9), grow: 0.5 }); }
  scene.add(g); sva.fx.push({ g, t: 0, ms: 700, bits, mat, op: 0.4, floor: -9, light: true });
}
function svFxFrame(dt){
  for (let i = sva.fx.length - 1; i >= 0; i--){
    const f = sva.fx[i]; f.t += dt * 1000; const k = Math.min(1, f.t / f.ms);
    for (const b of f.bits){
      if (b.grow) b.m.scale.setScalar(0.10 + b.grow * k); else { b.v.y -= 9 * dt; b.m.rotation.x += b.s * dt; b.m.rotation.y += b.s * 0.7 * dt; }
      b.m.position.addScaledVector(b.v, dt); if (b.m.position.y < f.floor + 0.03){ b.m.position.y = f.floor + 0.03; b.v.set(b.v.x * 0.5, 0, b.v.z * 0.5); b.s *= 0.5; }
      if (!f.mat && k > 0.75) b.m.scale.multiplyScalar(Math.max(0.01, 1 - dt * 8));
    }
    if (f.mat) f.mat.opacity = (f.op || 0.85) * (1 - k);
    if (k >= 1){ svFxDrop(f); sva.fx.splice(i, 1); }
  }
}

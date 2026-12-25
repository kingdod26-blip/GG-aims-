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

/* ---------- the charge ----------
   (The projector that stood on this slot is 典狱长's searchlight now:
   warden.js drawSearchlight, 2026-12-25. G puts nothing in the hands.) */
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
   charges still live in abilityCharges[AIRCHG] (the slot is only a counter:
   it is never equipped). */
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
  airBursts.length = 0; airPuffs.length = 0; airKnock = null; airPushT = 0; airShockUntil = 0; airDone.clear();
}

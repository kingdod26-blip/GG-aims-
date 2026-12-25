/* =============================================================
   Elite Force — garnier.js  (unnumbered: after mamba.js, before statue.js)

   埃米尔·加尼耶 GARNIER, 德穆兰's engineer (Jack's design, 2026-12-01;
   PLAN-characters.md section 10; built 2026-12-25). His look is drawn.js
   OP_LOOKS.garnier; his numbers and his machines' rules are robots.js GARN,
   shared with the server.

   - Passive, MECHANIC: his machines mend 10 HP a second while he is within
     10m of them.
   - V, FLARE: goes up over the spot he looks at, hangs 12m over it for 15s
     and scans every 3s: enemies under it within 25m show through walls 2s.
     It can be shot down. 2 charges, 45s each.
   - G, EMP MINE: set on a surface in reach. An enemy close to it sets it
     off: 30 damage, no abilities for 5s, and enemy robots and devices
     within 6m are off as long. 2 charges, 40s each.
   - X, THE 战车: put down in front of him and driven from his tablet while
     he stands still. X again looks up from the tablet, and back into it.
     WASD drives, the mouse aims the turret, left click the machine gun,
     right click the grenade launcher (3 rounds). 400 HP, 30s.

   All four things he puts out are robots (silvars.js robotGfx), so shots,
   blasts and the range already know them. In a match the server runs them;
   on the range localRobotWorld below gives robots.js the same few extras.
   ============================================================= */
const GN_ME = () => typeof myAgent !== 'undefined' && myAgent === 'garnier';
const GN_BLUE = 0x3aa8ff;
const gn = {
  flareQ: [], mineQ: [], tankAt: 0,    // when each spent charge, and the 战车, come back (performance.now ms)
  drive: false, wantAt: 0,             // looking through the tablet; X pressed and the 战车 not here yet
  yaw: 0, pitch: 0, mg: false, glUntil: 0, gl: false, sendAcc: 0,
  cam: null, aim: null,                // the tablet's camera and what its crosshair is on
  empUntil: 0, empMs: 1,               // an EMP mine got you: no abilities
  fx: [], body: null, hadTank: false,
};
function gnEmped(){ return performance.now() < gn.empUntil; }
const gnMine = r => r.owner === 'me' || r.owner === myId;
/* my 战车 as drawn, or null */
function gnTank(){ for (const r of robotGfx.values()) if (r.kind === 't' && gnMine(r)) return r; return null; }
function gnDriving(){ return gn.drive; }
const gnReady = () => bcReady() && !gnEmped();
function gnHave(q, n){ return cdFree() ? n : bcHave(q, n, performance.now()); }
function gnReset(){
  gnDriveOff(true);
  gn.flareQ = []; gn.mineQ = []; gn.tankAt = 0; gn.wantAt = 0; gn.empUntil = 0; gn.hadTank = false;
  for (const f of gn.fx) gnFxDrop(f); gn.fx.length = 0;
  gnHud(); gnEmpHud();
}
{ const _silvReset = silvReset; silvReset = function(){ _silvReset(); gnReset(); }; }   // quitting to the menu (session.js)

/* ---------- the keys ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'gflare') return gnFlareKey();
    if (k === 'gemp') return gnMineKey();
    if (k === 'gtank') return gnTankKey();
    return _useAgentKey(k); }; }
function gnFlareKey(){
  if (!gnReady()) return;
  const S = GARN.flare;
  if (gnHave(gn.flareQ, S.charges) <= 0){ Sfx.empty(); return; }
  if (!cdFree()) gn.flareQ.push(performance.now() + S.cdMs);
  const d = bcAim(), e = camera.position; gunKick = Math.max(gunKick, 0.9);
  if (gameMode === 'mp'){ if (socket) socket.emit('gflare', { dx: d.x, dy: d.y, dz: d.z }); return; }
  const at = flareSpot(robotGeo(currentMap), e.x, e.y, e.z, d.x, d.y, d.z), sx = e.x + d.x * 0.4, sy = e.y - 0.1, sz = e.z + d.z * 0.4;
  localRobots.push(makeRobot('flare', 'me', sx, sy, sz, { sx, sy, sz, gx: at.x, gy: at.y, gz: at.z }));
  onRobotFx({ k: 'gflare', x: sx, y: sy, z: sz });
}
function gnMineKey(){
  if (!gnReady()) return;
  const S = GARN.emp, d = bcAim(), e = camera.position;
  if (gnHave(gn.mineQ, S.charges) <= 0){ Sfx.empty(); return; }
  const at = empSpot(robotGeo(currentMap), e.x, e.y, e.z, d.x, d.y, d.z);
  if (!at){ Sfx.empty(); toast(t('garnier.far')); return; }
  if (!cdFree()) gn.mineQ.push(performance.now() + S.cdMs);
  gunKick = Math.max(gunKick, 0.5); Sfx.empSet();
  if (gameMode === 'mp'){ if (socket) socket.emit('gmine', { dx: d.x, dy: d.y, dz: d.z }); return; }
  const mine = localRobots.filter(r => r.kind === 'emp');
  while (mine.length >= S.maxOut) localRobots.splice(localRobots.indexOf(mine.shift()), 1);
  localRobots.push(makeRobot('emp', 'me', at.x, at.y, at.z, { nx: at.nx, ny: at.ny, nz: at.nz }));
}
/* X: the 战车 out and the tablet up; then X lowers and raises the tablet */
function gnTankKey(){
  if (gn.drive){ gnDriveOff(); return; }
  if (!gnReady()) return;
  if (!me.onGround || me.ladder){ Sfx.empty(); return; }              // he stands still for it, so not in mid-air
  if (gnTank()){ gnDriveOn(); return; }
  const now = performance.now();
  if (now < gn.tankAt && !cdFree()){ Sfx.empty(); return; }
  if (gameMode === 'mp'){ if (socket){ socket.emit('gtank'); gn.wantAt = now; } return; }
  const at = tankSpot(robotGeo(currentMap), me.x, me.feetY, me.z, me.yaw);
  if (!at){ Sfx.empty(); toast(t('garnier.noroom')); return; }
  localRobots.push(makeRobot('tank', 'me', at.x, at.y, at.z, { yaw: me.yaw }));
  onRobotFx({ k: 'gtank', x: at.x, y: at.y, z: at.z }); gn.wantAt = now;
}
function gnDriveOn(){
  const r = gnTank(); if (!r || !me.alive) return;
  gn.drive = true; gn.wantAt = 0; gn.yaw = r.gw ? r.gw.a : r.yaw; gn.pitch = -0.12; gn.mg = gn.gl = false; gn.glUntil = 0; gn.sendAcc = 1;
  aiming = false; wantFire = false; semiQueued = false; if (medOn()){ medAuto = false; medKey(false); }
  document.body.classList.add('gntablet'); gnSelf(true); Sfx.tablet(true);
}
function gnDriveOff(quiet){
  if (!gn.drive) return;
  gn.drive = false; gn.mg = gn.gl = false; gn.cam = null;
  document.body.classList.remove('gntablet'); gnSelf(false); if (!quiet) Sfx.tablet(false);
  if (gameMode === 'mp'){ if (socket) socket.emit('gdrive', null); }
  else for (const r of localRobots) if (r.kind === 'tank') r.cmd = null;
}
/* input.js, while he drives: which keys still do what they always do */
const GN_KEYS = new Set(['KeyX', 'KeyM', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);
function gnKeyTaken(e){
  if (!gn.drive) return false;
  if (SETTINGS.lookKeys && !e.repeat){ if (e.code === 'KeyF') gnBtn(0, true); if (e.code === 'Slash'){ e.preventDefault(); gnBtn(2, true); } }
  return !GN_KEYS.has(e.code);
}
function gnLook(dx, dy){
  const s = 0.0022 * (SETTINGS.sens || 1);
  gn.yaw -= dx * s; gn.pitch = Math.max(-0.95, Math.min(0.6, gn.pitch - dy * s));
}
function gnBtn(button, down){
  if (button === 0) gn.mg = down && gn.drive;
  if (button === 2){
    gn.gl = down && gn.drive;
    if (gn.gl){ const r = gnTank(); if (r && r.gw && r.gw.b <= 0) Sfx.empty(); else gn.glUntil = performance.now() + 250; }   // a quick click is not lost between two sends
  }
}

/* ---------- the tablet's view ----------
   Behind and over the turret, pulled in by walls. Its line of sight starts at
   the 战车, so nothing behind the machine is ever under the crosshair. */
function gnCamera(){
  if (!gn.drive) return false;
  const r = gnTank(); if (!r) return false;
  const G = robotGeo(currentMap), d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(gn.pitch, gn.yaw, 0, 'YXZ'));
  const up = robotRay(G, r.x, r.y + 0.9, r.z, 0, 1, 0, 0.9, 'all'), py = r.y + 0.9 + (up ? Math.max(0, up.t - 0.25) : 0.65);
  const h = robotRay(G, r.x, py, r.z, -d.x, -d.y, -d.z, 4.2, 'all'); let back = h ? Math.max(0.3, h.t - 0.25) : 3.9;
  if (d.y > 1e-3) back = Math.min(back, Math.max(0.3, (py - 0.25) / d.y));
  camera.position.set(r.x - d.x * back, py - d.y * back, r.z - d.z * back);
  camera.rotation.order = 'YXZ'; camera.rotation.set(gn.pitch, gn.yaw, 0);
  let far = GARN.tank.mg.range; const w = robotRay(G, r.x, py, r.z, d.x, d.y, d.z, far, 'ray'); if (w) far = w.t;
  if (d.y < -1e-4) far = Math.min(far, -py / d.y);
  const o = new THREE.Vector3(r.x, py, r.z), b = missileBodyHit(o, d, far); if (b) far = Math.max(1.2, b.t);
  gn.aim = o.addScaledVector(d, far);
  return true;
}
/* loop.js asks missileCamera whether something else has the camera */
{ const _missileCamera = missileCamera; missileCamera = function(){ return gnCamera() || _missileCamera(); }; }
function gnDriveFrame(dt){
  const r = gnTank(), now = performance.now();
  if (r) gn.hadTank = true;
  else if (gn.hadTank){ gn.hadTank = false; if (gameMode === 'mp' ? !matchState || matchState.phase === 'live' : gameState === 'playing') toast(t('garnier.lost')); }
  if (gn.wantAt){ if (r) gnDriveOn(); else if (now - gn.wantAt > 1500) gn.wantAt = 0; }
  if (!gn.drive) return;
  if (!r || !me.alive || gameState !== 'playing' || gnEmped() || bcDazed()){ gnDriveOff(); return; }
  if (SETTINGS.lookKeys){                                            // LOOK WITH: ARROW KEYS turns the turret too
    const k = c => keys[c] ? 1 : 0, m = (SETTINGS.sens || 1) * dt;
    gn.yaw += ((k('ArrowLeft') || k('Home')) - (k('ArrowRight') || k('End'))) * KEYLOOK.yaw * m;
    gn.pitch = Math.max(-0.95, Math.min(0.6, gn.pitch + ((k('ArrowUp') || k('PageUp')) - (k('ArrowDown') || k('PageDown'))) * KEYLOOK.pitch * m));
  }
  if (!gn.aim) return;
  const p = c => keys[c] ? 1 : 0, on = pointerLocked || SETTINGS.lookKeys;
  const cmd = { t: p('KeyW') - p('KeyS'), s: p('KeyA') - p('KeyD'), x: +gn.aim.x.toFixed(2), y: +gn.aim.y.toFixed(2), z: +gn.aim.z.toFixed(2),
                m: on && gn.mg ? 1 : 0, g: on && (gn.gl || now < gn.glUntil) ? 1 : 0 };
  if (cmd.t < 0) cmd.s = -cmd.s;                                      // backing up, A still swings its tail to the left, as a car's
  if (gameMode === 'mp'){
    gn.sendAcc += dt; if (gn.sendAcc >= 0.045 && socket){ gn.sendAcc = 0; socket.emit('gdrive', cmd); }
  } else for (const q of localRobots) if (q.kind === 'tank') q.cmd = { at: now, th: cmd.t, st: cmd.s, ax: cmd.x, ay: cmd.y, az: cmd.z, mg: !!cmd.m, gl: !!cmd.g };
}

/* ---------- the tablet, in his hands ----------
   Everyone sees him hold it instead of the rifle while he drives; he sees
   himself through the 战车's camera, standing where he left himself. */
function gnHold(mesh, on){
  const u = mesh.userData; if (!u || !u.rifle || !!u.gnTab === on && (!u.gnTab || u.gnTab.visible === on)) return;
  if (on && !u.gnTab){ u.gnTab = makeTabletMesh(); u.gnTab.position.set(0.02, 1.215, 0.33); u.gnTab.rotation.set(-0.62, 0.42, 0.05, 'YXZ'); mesh.add(u.gnTab); }
  if (u.gnTab) u.gnTab.visible = on;
  u.rifle.visible = !on;
}
function gnSelf(on){
  if (on && !gn.body){ gn.body = makeOperator(BRAND, 'garnier'); gnHold(gn.body, true); }
  if (!gn.body) return;
  if (on){ gn.body.position.set(me.x, me.feetY, me.z); gn.body.rotation.y = me.yaw + Math.PI; scene.add(gn.body); } else scene.remove(gn.body);
}
function gnTabletFrame(){
  if (gn.drive && gn.body) gn.body.position.set(me.x, me.feetY, me.z);
  if (gameMode !== 'mp') return;
  const at = new Set(); for (const r of robotGfx.values()) if (r.kind === 't' && r.gw && r.gw.c) at.add(r.owner);
  for (const o of others.values()) if (o.agent === 'garnier' && (at.has(o.id) || o.mesh.userData.gnTab)) gnHold(o.mesh, at.has(o.id));
}

/* ---------- the server's word ---------- */
function onGarn(d){
  if (!d) return;
  const now = performance.now(), q = a => (a || []).map(ms => now + ms);
  gn.flareQ = q(d.flareQ); gn.mineQ = q(d.mineQ); gn.tankAt = d.tank > 0 ? now + d.tank : 0;
  if (d.no){ gn.wantAt = 0; Sfx.empty(); toast(t('garnier.noroom')); }
}
function gnMark(list, ms){ const until = performance.now() + (ms || GARN.flare.showMs); for (const e of list) if (e) txf.seen.set(e, until); if (list.length) Sfx.lock(); }
function onGMark(d){ if (d) gnMark((d.ids || []).map(id => others.get(id)).filter(Boolean), d.ms); }
/* an EMP mine got you: what runs now stops, and G, X and V wait (input.js) */
function onGEmped(d){
  const now = performance.now(), ms = (d && d.ms) || GARN.emp.offMs;
  gn.empUntil = now + ms; gn.empMs = ms;
  if (zoneUntil > now) zoneUntil = now;
  if (focusUntil > now) focusUntil = now;
  if (dm.threatUntil > now) dm.threatUntil = now;
  if (dm.showUntil > now) dm.showUntil = now;
  gnDriveOff(); Sfx.ring(900);
}

/* ---------- the range: what robots.js asks of the room ---------- */
{ const _world = localRobotWorld;
  localRobotWorld = function(now){
    const W = _world(now), gone = W.gone;
    W.mark = (o, ids, ms) => gnMark(ids, ms);                        // a target's id is the target itself
    W.emp = () => {};                                                // the targets have no abilities
    W.round = (r, o, d, maxT, dmg) => {
      const from = new THREE.Vector3(o[0], o[1], o[2]), dir = new THREE.Vector3(d[0], d[1], d[2]); let tt = maxT, hit = null;
      for (const b of localBots){ if (!b.alive) continue; const z = botHitZone(from, dir, b); if (z && z.t < tt){ tt = z.t; hit = b; } }
      if (hit) W.hurt(r, { ref: hit }, dmg, 'tank');
      return tt;
    };
    W.blast = (r, cfg) => localBlast(r.x, r.y, r.z, cfg);
    W.gone = (r, why) => {
      if (!GARN[r.kind]) return gone(r, why);
      if (r.kind === 'tank') gn.tankAt = cdFree() ? 0 : performance.now() + GARN.tank.cdMs;
      if (r.why !== 'boom') onRobotFx({ k: r.why === 'expired' ? 'expire' : 'die', kind: r.kind, x: r.x, y: r.y, z: r.z });
    };
    return W;
  }; }

/* ================= DRAWING THEM ================= */
{ const _onRobots = onRobots;
  onRobots = function(list){
    /* made here first, so silvars.js finds them already made */
    for (const w of (list || [])) if ('feth'.includes(w.k) && !robotGfx.has(w.i)){
      const mesh = w.k === 'f' ? makeFlareMesh() : w.k === 'e' ? makeEmpMineMesh() : w.k === 't' ? makeTankMesh() : makeTankShellMesh();
      mesh.position.set(w.x, w.y, w.z); mesh.rotation.y = w.w;
      if (w.k === 'e') mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(w.n[0], w.n[1], w.n[2]));
      scene.add(mesh);
      robotGfx.set(w.i, { mesh, kind: w.k, garn: true, x: w.x, y: w.y, z: w.z, yaw: w.w, ta: w.a || 0, tq: w.q || 0, run: 0, born: performance.now(), hp: w.h });
    }
    _onRobots(list);
    for (const w of (list || [])){ const r = robotGfx.get(w.i); if (r){ if (r.garn) r.gw = w; r.em = !!w.em; } }
  }; }
const gnTurn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
/* silvars.js updateRobotGfx: one of his, already moved toward where it is */
function gnGfx(r, m, dt){
  const u = m.userData, w = r.gw || {}, now = performance.now(), T = now / 1000, k = 1 - Math.exp(-16 * dt);
  m.position.set(r.x, r.y, r.z);
  if (r.kind === 'e'){
    const live = w.r && !r.em, b = live ? 0.55 + 0.45 * Math.sin(T * 5) : Math.sin(T * 16) > 0 ? 1 : 0.1;
    u.glow.opacity = live ? 0.35 + 0.45 * b : 0.12; u.ring.rotation.z += dt * (live ? 1.6 : 0.3); u.led.color.setHex(live ? GN_BLUE : 0xffa030); u.led.opacity = b;
    updateTrapMark(r); return;
  }
  if (r.kind === 'h'){ m.rotation.set(0, r.yaw, 0); u.spin.rotation.z += dt * 20; u.glow.material.opacity = 0.6 + Math.random() * 0.3; return; }
  if (r.kind === 'f'){
    const up = now - r.born < GARN.flare.riseMs, f = 0.85 + 0.15 * Math.sin(T * 37) * Math.sin(T * 23);
    u.halo.scale.setScalar((up ? 1.6 : 3.4) * f); u.core.scale.setScalar(f); u.chute.visible = !up;
    u.chute.scale.setScalar(Math.min(1, Math.max(0.05, (now - r.born - GARN.flare.riseMs) / 350)));
    u.swing.rotation.x = up ? 0 : Math.sin(T * 1.1) * 0.12; u.swing.rotation.z = up ? 0 : Math.sin(T * 0.8 + 1) * 0.12;
    if (!up){ u.beam.visible = true; u.beam.material.opacity = 0.045 + 0.015 * f; }
    if (now > (r.puffAt || 0)){ r.puffAt = now + (up ? 35 : 160); gnPuff(r.x, r.y - 0.05, r.z, 0xb9c4cf, up ? 0.12 : 0.09, up ? 0.5 : 0.35, 900); }
    return;
  }
  /* the 战车: tracks, wheels, turret, recoil, the damage it shows */
  m.rotation.set(0, r.yaw, 0);
  const v = r.em ? 0 : w.v || 0; r.run += v * dt; gnTracks(u, r.run);
  r.ta = gnTurn(r.ta, w.a || 0, k); r.tq += ((w.q || 0) - r.tq) * k;
  u.turret.rotation.y = r.ta - r.yaw; u.gun.rotation.x = r.tq;
  r.dv = (r.dv || 0) + (v - (r.dv || 0)) * Math.min(1, dt * 5); u.hull.rotation.x = Math.max(-0.05, Math.min(0.05, (v - r.dv) * 0.012));
  u.hull.position.y = Math.abs(v) > 0.3 ? Math.sin(r.run * 9) * 0.004 : 0;
  r.kick = Math.max(0, (r.kick || 0) - dt * 14); u.mg.position.z = u.mg.userData.z + r.kick * 0.03; if (r.kick > 0) u.spin.rotation.z += dt * 40;
  r.lkick = Math.max(0, (r.lkick || 0) - dt * 4); u.gl.position.z = u.gl.userData.z + r.lkick * 0.07;
  u.flash.visible = r.kick > 0.55; if (u.flash.visible) u.flash.scale.setScalar(0.7 + Math.random() * 0.6);
  const f = w.h / GARN.tank.hp; u.lamp.opacity = r.em ? (Math.random() > 0.8 ? 0.5 : 0.05) : 0.75 + 0.25 * Math.sin(T * 3);
  if (f < 0.5 && now > (r.puffAt || 0)){ r.puffAt = now + 60 + f * 400; gnPuff(r.x + (Math.random() - 0.5) * 0.4, r.y + 0.85, r.z + (Math.random() - 0.5) * 0.4, f < 0.25 ? 0x1b1b1d : 0x55585c, 0.16, 1.0, 1100); }
  if (now > (r.humAt || 0)){ r.humAt = now + 130; if (!r.em) Sfx.tankRun({ x: r.x, z: r.z }, Math.min(1, Math.abs(v) / GARN.tank.speed)); }
}
/* anything an EMP mine has switched off: blue sparks crawling over it */
{ const _updateRobotGfx = updateRobotGfx;
  updateRobotGfx = function(dt){
    _updateRobotGfx(dt);
    const now = performance.now();
    for (const r of robotGfx.values()) if (r.em && now > (r.arcAt || 0)){ r.arcAt = now + 70;
      const s = r.kind === 't' ? 0.6 : 0.3; gnArc(r.x, r.y + (r.kind === 't' ? 0.6 : r.kind === 'g' ? 0.6 : 0.1), r.z, s, 120); }
  }; }

/* ---------- effects ---------- */
let gnGlowTex = null;
function gnGlow(){
  if (gnGlowTex) return gnGlowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  return (gnGlowTex = new THREE.CanvasTexture(c));
}
const gnSprite = (color, op, add) => new THREE.Sprite(new THREE.SpriteMaterial({ map: gnGlow(), color, transparent: true, opacity: op, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
function gnFxAdd(g, ms, step){ scene.add(g); gn.fx.push({ g, t: 0, ms, step }); if (gn.fx.length > 90) gnFxDrop(gn.fx.shift()); step(0); }
function gnFxDrop(f){ scene.remove(f.g); f.g.traverse(o => { if (o.geometry && !o.isSprite) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
function gnFxFrame(dt){
  for (let i = gn.fx.length - 1; i >= 0; i--){ const f = gn.fx[i]; f.t += dt * 1000; const k = Math.min(1, f.t / f.ms); f.step(k); if (k >= 1){ gnFxDrop(f); gn.fx.splice(i, 1); } }
}
function gnPuff(x, y, z, color, s, op, ms){
  const p = gnSprite(color, op), vx = (Math.random() - 0.5) * 0.3, vz = (Math.random() - 0.5) * 0.3;
  gnFxAdd(p, ms, k => { p.position.set(x + vx * k, y + 0.7 * k, z + vz * k); p.scale.setScalar(s * (1 + 3.2 * k)); p.material.opacity = op * (1 - k); });
}
function gnArc(x, y, z, s, ms){
  const pts = [], a = Math.random() * 6.28, b = a + 1 + Math.random() * 2;
  for (let i = 0; i <= 6; i++){ const q = a + (b - a) * i / 6, r = s * (0.8 + Math.random() * 0.45); pts.push(Math.cos(q) * r, (Math.random() - 0.5) * s, Math.sin(q) * r); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending })); l.position.set(x, y, z);
  gnFxAdd(l, ms, k => { l.material.opacity = 1 - k; });
}
function gnRing(x, y, z, r0, r1, color, op, ms){
  const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z);
  gnFxAdd(m, ms, k => { const e = 1 - (1 - k) * (1 - k); m.scale.setScalar(r0 + (r1 - r0) * e); m.material.opacity = op * (1 - k); });
}
function gnEmpBlast(d){
  const R = GARN.emp.radius, s = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: 0x4db4ff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  s.position.set(d.x, d.y, d.z); gnFxAdd(s, 420, k => { s.scale.setScalar(0.3 + (R - 0.3) * (1 - Math.pow(1 - k, 3))); s.material.opacity = 0.3 * (1 - k); });
  gnRing(d.x, d.y + 0.05, d.z, 0.3, R, 0x9fd8ff, 0.9, 520); gnRing(d.x, d.y + 0.05, d.z, 0.1, R * 0.7, GN_BLUE, 0.7, 700);
  const f = gnSprite(0xd8f0ff, 1, true); f.position.set(d.x, d.y + 0.2, d.z); gnFxAdd(f, 260, k => { f.scale.setScalar(1.5 + 3 * k); f.material.opacity = 1 - k; });
  for (let i = 0; i < 12; i++) gnArc(d.x, d.y + 0.3 + Math.random() * 0.8, d.z, 0.6 + Math.random() * (R * 0.6), 220 + Math.random() * 260);
  Sfx.empBoom({ x: d.x, z: d.z });
}
{ const _onRobotFx = onRobotFx;
  onRobotFx = function(d){
    if (!d) return;
    const at = { x: d.x, z: d.z };
    switch (d.k){
      case 'gflare': Sfx.flareUp(at); gnPuff(d.x, d.y, d.z, 0xffd9b0, 0.3, 0.8, 350); return;
      case 'gscan': { const floor = robotRay(robotGeo(currentMap), d.x, d.y - 0.3, d.z, 0, -1, 0, 60, 'ray'), y = floor ? d.y - 0.3 - floor.t : 0;
        gnRing(d.x, Math.max(0, y) + 0.12, d.z, 1, GARN.flare.radius, GN_BLUE, 0.55, 1100); gnRing(d.x, d.y, d.z, 0.3, 3, 0xffffff, 0.7, 500); Sfx.flarePing(at); return; }
      case 'gemp': gnEmpBlast(d); return;
      case 'gram': gnPuff(d.x, d.y, d.z, 0xc9c2b5, 0.4, 0.7, 450); Sfx.ram(at); return;
      case 'gtank': gnRing(d.x, d.y + 0.05, d.z, 0.4, 2.2, GN_BLUE, 0.8, 600); for (let i = 0; i < 7; i++) gnPuff(d.x + Math.cos(i) * 0.7, d.y + 0.15, d.z + Math.sin(i) * 0.7, 0x8d9094, 0.35, 0.5, 800); Sfx.tankOut(at); return;
      case 'gmg': { const o = new THREE.Vector3(d.x, d.y, d.z), e = new THREE.Vector3(d.ex, d.ey, d.ez).sub(o), len = e.length() || 0.01, r = robotGfx.get(d.id);
        addTracer(o, e.divideScalar(len), len); if (r) r.kick = 1; Sfx.tankMg(at); return; }
      case 'ggl': { const r = robotGfx.get(d.id); if (r) r.lkick = 1; gnPuff(d.x, d.y, d.z, 0xd9d4c8, 0.3, 0.8, 500); Sfx.tankGl(at); return; }
      case 'die': if (d.kind === 'tank'){ boom(d.x, d.y || 0, d.z, 1.15); for (let i = 0; i < 5; i++) gnArc(d.x, (d.y || 0) + 0.6, d.z, 0.8, 300); return; }
        if (d.kind === 'flare' || d.kind === 'emp'){ gnPuff(d.x, d.y, d.z, d.kind === 'flare' ? 0xffd9b0 : 0x9fd8ff, 0.4, 0.9, 400); Sfx.hookHit(at); return; }
    }
    return _onRobotFx(d);
  }; }

/* ---------- on screen ---------- */
(function gnStyle(){
  const s = document.createElement('style');
  s.textContent = `
body.gntablet::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:30;border:22px solid #14171b;border-left-width:58px;border-right-width:58px;border-radius:44px;
  box-shadow:0 0 0 60px #14171b, inset 0 0 0 2px rgba(90,190,255,.35), inset 0 0 120px rgba(6,22,38,.75);
  background:repeating-linear-gradient(0deg,rgba(120,200,255,.035) 0 1px,transparent 1px 4px);}
#gnHud{position:fixed;inset:0;z-index:31;pointer-events:none;display:none;color:#bfe4ff;font:600 13px/1.3 "IBM Plex Mono",Consolas,monospace;letter-spacing:.06em;text-shadow:0 1px 3px #000;}
#gnHud .gt{position:absolute;left:50%;top:40px;transform:translateX(-50%);width:300px;text-align:center;}
#gnHud .gt b{font-size:17px;color:#fff;} #gnHud .gt i{display:block;height:7px;margin:6px 0 4px;background:rgba(10,20,30,.7);border:1px solid rgba(120,200,255,.45);}
#gnHud .gt u{display:block;height:100%;background:#3aa8ff;} #gnHud.low .gt u{background:#ff5a4a;}
#gnHud .gt em{font-style:normal;display:flex;justify-content:space-between;}
#gnHud .gg{position:absolute;left:50%;top:calc(50% + 46px);transform:translateX(-50%);display:flex;gap:6px;}
#gnHud .gg s{width:9px;height:18px;border-radius:5px 5px 2px 2px;border:1px solid #bfe4ff;background:transparent;} #gnHud .gg s.on{background:#ffb347;border-color:#ffb347;} #gnHud .gg.wait s.on{opacity:.4;}
#gnHud .gk{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);white-space:nowrap;font-size:12px;opacity:.85;}
#gnHud .off{position:absolute;left:50%;top:40%;transform:translateX(-50%);font-size:24px;color:#ff7a6a;}
#gnEmp{position:fixed;inset:0;z-index:9;pointer-events:none;display:none;box-shadow:inset 0 0 140px rgba(40,150,255,.55);background:repeating-linear-gradient(0deg,rgba(120,200,255,.06) 0 2px,transparent 2px 5px);}
#gnEmp b{position:absolute;left:50%;top:24%;transform:translateX(-50%);font:700 18px "IBM Plex Mono",Consolas,monospace;color:#9fd8ff;letter-spacing:.1em;text-shadow:0 0 12px #2a90ff;}`;
  document.head.appendChild(s);
})();
let gnHudEl = null, gnEmpEl = null;
function gnHud(){
  const r = gn.drive ? gnTank() : null, w = r && r.gw;
  if (!w){ if (gnHudEl) gnHudEl.style.display = 'none'; return; }
  if (!gnHudEl){ gnHudEl = document.createElement('div'); gnHudEl.id = 'gnHud'; document.body.appendChild(gnHudEl);
    gnHudEl.innerHTML = '<div class="gt"><b></b><i><u></u></i><em><span></span><span></span></em></div><div class="gg"><s></s><s></s><s></s></div><div class="gk"></div><div class="off"></div>'; }
  const el = gnHudEl, q = s => el.querySelector(s), set = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  el.style.display = 'block'; el.classList.toggle('low', w.h <= GARN.tank.hp * 0.3);
  set(q('b'), t('ab.gtank')); q('u').style.width = Math.max(0, w.h / GARN.tank.hp * 100).toFixed(1) + '%';
  const sp = el.querySelectorAll('.gt em span'); set(sp[0], w.h + ' HP' + (gnMending(r) ? ' +' : '')); set(sp[1], Math.ceil(w.e) + 's');
  el.querySelectorAll('.gg s').forEach((s, i) => s.classList.toggle('on', i < w.b)); q('.gg').classList.toggle('wait', w.g > 0);
  set(q('.gk'), t('garnier.keys')); set(q('.off'), r.em ? t('garnier.nosignal') : '');
}
const gnMending = r => r.gw.h < GARN.tank.hp && Math.hypot(me.x - r.x, me.feetY - r.y, me.z - r.z) <= GARN.fix.range;
/* between rounds (session.js fieldclear): his things are gone, but nobody destroyed them */
function gnFieldClear(){ gnDriveOff(true); gn.empUntil = 0; gn.hadTank = false; gn.wantAt = 0; }
function gnEmpHud(){
  if (!me.alive) gn.empUntil = 0;                                     // it does not follow you into the next life
  const left = gn.empUntil - performance.now(), on = left > 0 && me.alive && gameState === 'playing';
  if (!on){ if (gnEmpEl) gnEmpEl.style.display = 'none'; return; }
  if (!gnEmpEl){ gnEmpEl = document.createElement('div'); gnEmpEl.id = 'gnEmp'; gnEmpEl.innerHTML = '<b></b>'; document.body.appendChild(gnEmpEl); }
  gnEmpEl.style.display = 'block'; gnEmpEl.style.opacity = (Math.min(1, left / 500) * (0.75 + 0.25 * Math.random())).toFixed(2);
  const s = t('garnier.emped') + ' · ' + Math.ceil(left / 1000) + 's', b = gnEmpEl.firstChild; if (b.textContent !== s) b.textContent = s;
}
/* the tiles beside the health bar (hud.js cdState) */
function gnTile(kind, now){
  if (kind === 'gtank'){
    const r = gnTank(); if (r && r.gw) return { live: true, txt: Math.ceil(r.gw.e) + 's', remain: 0, total: 1, have: 1, max: 1 };
    const remain = cdFree() ? 0 : Math.max(0, gn.tankAt - now); return { remain, total: GARN.tank.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  const S = kind === 'gflare' ? GARN.flare : GARN.emp, q = kind === 'gflare' ? gn.flareQ : gn.mineQ, have = gnHave(q, S.charges);
  return { remain: !cdFree() && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: S.cdMs, have, max: S.charges };
}
/* every frame (loop.js) */
function updateGarnier(dt){ gnDriveFrame(dt); gnTabletFrame(); gnFxFrame(dt); gnHud(); gnEmpHud(); }
/* ================= THE MODELS =================
   Haavk's work: gunmetal and slate, thin blue light. All face -Z. */
function gnMats(){
  if (gnMats.m) return gnMats.m;
  const TX = opTextures(), worn = { map: TX.worn };
  return (gnMats.m = {
    hull: opMat('gn_hull', 0x3b444d, 0.45, 0.52, worn), plate: opMat('gn_plate', 0x272d34, 0.5, 0.5, worn), dark: opMat('gn_dark', 0x14171a, 0.4, 0.6),
    steel: opMat('gn_steel', 0x767e87, 0.85, 0.34), rub: opMat('gn_rub', 0x0e0f10, 0.0, 0.92), amber: opMat('gn_amber', 0xb8862a, 0.1, 0.55),
    blue: opMat('gn_blue', 0x0a2a44, 0.2, 0.25, { emissive: new THREE.Color(GN_BLUE), emissiveIntensity: 1.7 }),
    glass: opMat('gn_glass', 0x071019, 0.8, 0.08), copper: opMat('gn_copper', 0xa0592c, 0.9, 0.35),
  });
}
/* a small part-placing kit for one group */
function gnKit(){
  const add = (p, geo, mat, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; };
  const R = (w, h, d, r) => rgeo('gn_r' + [w, h, d, r].join('_'), () => opRBoxGeo(w, h, d, r == null ? Math.min(w, h, d) * 0.2 : r));
  const C = (a, b, h, n) => rgeo('gn_c' + [a, b, h, n].join('_'), () => new THREE.CylinderGeometry(a, b, h, n || 18));
  /* a side view [forward, up] extruded across X */
  const prof = (key, pts, thick, bevel) => rgeo('gn_p' + key, () => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    const g = new THREE.ExtrudeGeometry(s, { depth: thick - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(thick - 2 * bevel) / 2); g.rotateY(Math.PI / 2); return g; });
  return { add, R, C, prof };
}
/* THE 战车: a low tracked hull with a wedge nose, sloped side skirts, a turret
   with the machine gun on its left cheek and the revolving launcher on its
   right, twin blue coil cells on the back like the ones he wears, a camera
   mast, and Haavk's blue light bars. 1.5m long, 1m wide. */
const GN_CLEATS = 34;
function gnTrackAt(s){                         // a point on the track's loop, s in 0..1: { y, z, a }
  const L = 0.50, r = 0.155, per = 4 * L + 2 * Math.PI * r; let d = ((s % 1) + 1) % 1 * per;
  if (d < 2 * L) return { y: 2 * r, z: L - d, a: 0 };
  d -= 2 * L; if (d < Math.PI * r){ const q = d / r; return { y: r + Math.cos(q) * r, z: -L - Math.sin(q) * r, a: q }; }
  d -= Math.PI * r; if (d < 2 * L) return { y: 0, z: -L + d, a: Math.PI };
  d -= 2 * L; const q = d / r; return { y: r - Math.cos(q) * r, z: L + Math.sin(q) * r, a: Math.PI + q };
}
const _gnM = new THREE.Matrix4(), _gnE = new THREE.Euler(), _gnQ = new THREE.Quaternion(), _gnV = new THREE.Vector3(), _gnS = new THREE.Vector3(1, 1, 1);
function gnTracks(u, run){
  if (u.run === run) return; u.run = run;
  const per = 4 * 0.50 + 2 * Math.PI * 0.155;
  for (let i = 0; i < GN_CLEATS; i++){ const p = gnTrackAt(i / GN_CLEATS + run / per);
    _gnM.compose(_gnV.set(0, p.y + 0.012, p.z), _gnQ.setFromEuler(_gnE.set(-p.a, 0, 0)), _gnS); for (const c of u.cleats) c.setMatrixAt(i, _gnM); }
  for (const c of u.cleats) c.instanceMatrix.needsUpdate = true;
  for (const w of u.wheels) w.rotation.x = -run / w.userData.r;
}
function makeTankMesh(){
  const M = gnMats(), { add, R, C, prof } = gnKit(), g = new THREE.Group(), hull = new THREE.Group(); g.add(hull);
  const wheels = [], cleats = [], H = Math.PI / 2;
  /* the hull: a wedge nose, a flat deck, a stepped tail, a belly plate */
  add(hull, prof('hull', [[0.70, 0.30], [0.60, 0.46], [0.30, 0.60], [-0.56, 0.62], [-0.70, 0.52], [-0.70, 0.24], [-0.58, 0.14], [0.52, 0.14]], 0.60, 0.018), M.hull, 0, 0, 0);
  add(hull, R(0.50, 0.03, 0.92, 0.01), M.plate, 0, 0.128, 0.02);
  add(hull, prof('glacis', [[0.665, 0.345], [0.585, 0.475], [0.315, 0.60], [0.325, 0.622], [0.605, 0.492], [0.690, 0.355]], 0.46, 0.006), M.plate, 0, 0.004, -0.004);   // the applique plate on the nose
  for (const s of [-1, 1]){
    for (const [y, z] of [[0.375, -0.664], [0.470, -0.600], [0.590, -0.345]]) add(hull, C(0.011, 0.011, 0.012, 8), M.steel, s * 0.195, y + 0.012, z, -0.9);      // its bolts
    /* fenders and sloped skirts over the tracks, their panel lines, a light bar along each */
    add(hull, R(0.22, 0.03, 1.38, 0.012), M.hull, s * 0.385, 0.405, 0);
    add(hull, R(0.20, 0.028, 0.16, 0.012), M.hull, s * 0.385, 0.375, -0.735, 0.55); add(hull, R(0.20, 0.028, 0.14, 0.012), M.hull, s * 0.385, 0.378, 0.728, -0.55);
    for (let i = 0; i < 4; i++) add(hull, R(0.022, 0.150, 0.300, 0.008), i % 2 ? M.plate : M.hull, s * 0.487, 0.325, -0.465 + i * 0.31, 0, 0, s * 0.10);
    for (let i = 0; i < 4; i++) for (const k of [-0.11, 0.11]) add(hull, C(0.008, 0.008, 0.01, 6), M.steel, s * 0.503, 0.365, -0.465 + i * 0.31 + k, 0, 0, H);
    add(hull, R(0.010, 0.014, 0.80, 0.004), M.blue, s * 0.305, 0.505, 0.02);
    /* headlamps in guards, the tow hooks */
    add(hull, C(0.036, 0.030, 0.05, 16), M.dark, s * 0.235, 0.455, -0.640, H); add(hull, C(0.027, 0.027, 0.012, 16), M.blue, s * 0.235, 0.455, -0.668, H);
    add(hull, rgeo('gn_guard', () => new THREE.TorusGeometry(0.043, 0.005, 6, 18)), M.steel, s * 0.235, 0.455, -0.674);
    for (const z of [-0.715, 0.715]) add(hull, rgeo('gn_hook', () => new THREE.TorusGeometry(0.026, 0.008, 6, 14)), M.steel, s * 0.17, 0.235, z, 0, H);
    /* the running gear: drive sprocket, idler, three road wheels, a return roller */
    const x = s * 0.385;
    add(hull, R(0.05, 0.13, 1.00, 0.02), M.dark, s * 0.315, 0.175, 0);
    for (const [z, y, r, k] of [[-0.50, 0.167, 0.125, 1], [0.50, 0.167, 0.125, 1], [-0.25, 0.112, 0.088, 0], [0, 0.112, 0.088, 0], [0.25, 0.112, 0.088, 0]]){
      const w = new THREE.Group(); w.position.set(x, y, z); w.userData.r = r; hull.add(w); wheels.push(w);
      add(w, C(r, r, 0.13, 22), M.rub, 0, 0, 0, 0, 0, H); add(w, C(r * 0.74, r * 0.74, 0.142, 18), M.plate, 0, 0, 0, 0, 0, H); add(w, C(r * 0.26, r * 0.26, 0.160, 10), M.steel, 0, 0, 0, 0, 0, H);
      for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2; add(w, C(r * 0.075, r * 0.075, 0.150, 6), M.steel, 0, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 0, 0, H); }
      if (k) for (let i = 0; i < 12; i++){ const a = i / 12 * Math.PI * 2; add(w, R(0.045, 0.03, 0.022, 0.005), M.steel, 0, Math.cos(a) * (r + 0.008), Math.sin(a) * (r + 0.008), a); }
    }
    add(hull, C(0.035, 0.035, 0.11, 12), M.rub, x, 0.262, 0.0, 0, 0, H);
    const c = new THREE.InstancedMesh(rgeo('gn_cleat', () => { const b = opRBoxGeo(0.180, 0.026, 0.066, 0.007), t2 = new THREE.BoxGeometry(0.180, 0.016, 0.018); t2.translate(0, 0.018, 0);
      const A = b.toNonIndexed(), B = t2.toNonIndexed(), q = new THREE.BufferGeometry(); for (const [n, k2] of [['position', 3], ['normal', 3], ['uv', 2]]) q.setAttribute(n, new THREE.Float32BufferAttribute([...A.attributes[n].array, ...B.attributes[n].array], k2)); return q; }), M.rub, GN_CLEATS);
    c.position.set(x, 0, 0); c.frustumCulled = false; c.userData.keep = true; hull.add(c); cleats.push(c);
  }
  /* the back deck: louvres, the twin coil cells, a jerrycan, a tool roll, exhausts */
  for (let i = 0; i < 6; i++) add(hull, R(0.30, 0.012, 0.022, 0.003), M.dark, 0, 0.632, 0.50 + i * 0.030, 0.5);
  for (const s of [-1, 1]){
    add(hull, C(0.046, 0.046, 0.26, 18), M.glass, s * 0.075, 0.44, 0.735, 0, 0, 0); add(hull, C(0.030, 0.030, 0.23, 14), M.blue, s * 0.075, 0.44, 0.735);
    for (const y of [0.315, 0.565]) add(hull, C(0.053, 0.053, 0.026, 18), M.plate, s * 0.075, y, 0.735);
    for (let i = 0; i < 6; i++) add(hull, rgeo('gn_coil', () => { const o = new THREE.TorusGeometry(0.0475, 0.0045, 6, 20); o.rotateX(Math.PI / 2); return o; }), M.copper, s * 0.075, 0.345 + i * 0.038, 0.735);
    add(hull, C(0.022, 0.022, 0.16, 12), M.steel, s * 0.225, 0.50, 0.700, 0.5); add(hull, C(0.016, 0.016, 0.012, 12), M.dark, s * 0.225, 0.572, 0.741, 0.5);
  }
  /* the turret ring and the turret */
  add(hull, C(0.27, 0.29, 0.035, 32), M.plate, 0, 0.632, 0); add(hull, C(0.255, 0.255, 0.02, 32), M.steel, 0, 0.655, 0);
  const turret = new THREE.Group(); turret.position.set(0, 0.66, 0); g.add(turret);
  add(turret, prof('tur', [[0.29, 0.06], [0.20, 0.26], [-0.12, 0.31], [-0.34, 0.27], [-0.38, 0.10], [-0.30, 0.02], [0.24, 0.02]], 0.34, 0.016), M.hull, 0, 0, 0);
  for (const s of [-1, 1]){
    add(turret, prof('cheek', [[0.24, 0.05], [0.16, 0.225], [-0.14, 0.265], [-0.28, 0.22], [-0.28, 0.06]], 0.05, 0.012), M.plate, s * 0.192, 0, 0);
    add(turret, R(0.008, 0.012, 0.22, 0.003), M.blue, s * 0.219, 0.165, 0.07);
    for (let i = 0; i < 3; i++) add(turret, C(0.020, 0.020, 0.085, 12), M.dark, s * 0.225, 0.235, 0.12 + i * 0.05, 0, 0, s * -0.7);     // smoke-pot tubes
  }
  add(turret, R(0.20, 0.10, 0.12, 0.015), M.plate, 0, 0.165, 0.395); for (let i = 0; i < 3; i++) add(turret, R(0.17, 0.008, 0.01, 0.002), M.dark, 0, 0.135 + i * 0.028, 0.456);    // the ammunition bustle
  /* the camera mast: what he sees through */
  add(turret, C(0.012, 0.016, 0.10, 10), M.steel, 0, 0.345, 0.10); add(turret, R(0.13, 0.075, 0.085, 0.016), M.dark, 0, 0.405, 0.08);
  add(turret, C(0.024, 0.024, 0.012, 18), M.glass, -0.030, 0.408, 0.034, H); add(turret, C(0.015, 0.015, 0.014, 14), M.blue, 0.032, 0.412, 0.034, H); add(turret, R(0.14, 0.008, 0.05, 0.003), M.plate, 0, 0.447, 0.062);
  add(turret, C(0.003, 0.005, 0.52, 6), M.dark, 0.13, 0.52, 0.27, 0.12); add(turret, C(0.008, 0.008, 0.02, 8), M.amber, 0.13, 0.775, 0.30);
  const lamp = new THREE.MeshBasicMaterial({ color: GN_BLUE, transparent: true, opacity: 1 }); const lm = add(turret, rgeo('gn_lamp', () => new THREE.SphereGeometry(0.018, 12, 8)), lamp, -0.12, 0.312, 0.22); lm.userData.keep = true; add(turret, C(0.022, 0.026, 0.02, 12), M.dark, -0.12, 0.296, 0.22);
  /* the guns, on one trunnion at the height the rules fire from (GARN.tank.pivot) */
  const gun = new THREE.Group(); gun.position.set(0, GARN.tank.pivot - 0.66, 0); turret.add(gun);
  add(gun, C(0.058, 0.058, 0.36, 20), M.steel, 0, -0.08, -0.215, 0, 0, H); add(gun, R(0.20, 0.13, 0.12, 0.02), M.plate, 0, -0.08, -0.255);
  const mg = new THREE.Group(); mg.userData.z = -0.30; mg.position.set(-0.052, -0.075, -0.30); gun.add(mg);
  add(mg, R(0.062, 0.082, 0.20, 0.010), M.dark, 0, 0, 0.0); const spin = new THREE.Group(); spin.position.z = -0.26; mg.add(spin);
  for (let i = 0; i < 4; i++){ const a = i / 4 * Math.PI * 2; add(spin, C(0.0085, 0.0085, 0.34, 10), M.steel, Math.cos(a) * 0.020, Math.sin(a) * 0.020, 0, H); }
  add(spin, C(0.034, 0.034, 0.022, 16), M.dark, 0, 0, -0.14, H); add(spin, C(0.034, 0.034, 0.022, 16), M.dark, 0, 0, 0.02, H);
  const flash = gnSprite(0xffd890, 0.95, true); flash.position.set(-0.052, -0.075, -0.80); flash.visible = false; flash.scale.setScalar(0.4); gun.add(flash);
  const gl = new THREE.Group(); gl.userData.z = -0.31; gl.position.set(0.066, -0.078, -0.31); gun.add(gl);
  add(gl, C(0.052, 0.052, 0.10, 18), M.dark, 0, 0, 0.0, H); for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2; add(gl, C(0.0165, 0.0165, 0.108, 10), M.amber, Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0, H); }
  add(gl, C(0.027, 0.027, 0.20, 16), M.plate, 0, 0.030, -0.145, H); add(gl, C(0.031, 0.031, 0.028, 16), M.dark, 0, 0.030, -0.24, H); add(gl, C(0.020, 0.020, 0.004, 14), M.rub, 0, 0.030, -0.256, H);
  opMerge(g, [hull, turret, gun, mg, spin, gl, ...wheels], [flash]);
  /* the stencils go on last: each is its own small texture */
  dDecal(hull, 'HAAVK  EG-01', -0.309, 0.555, 0.10, 0.26, 0.034, -1); dDecal(hull, 'HAAVK  EG-01', 0.309, 0.555, 0.10, 0.26, 0.034, 1);
  g.userData = { kind: 'tank', hull, turret, gun, mg, spin, gl, flash, lamp, wheels, cleats, run: null };
  gnTracks(g.userData, 0);
  return g;
}
/* THE EMP MINE: a low armoured puck on three claws, a copper coil turning
   under a glass ring, a blue heart, a status lamp. +Y is out of the surface. */
function makeEmpMineMesh(){
  const M = gnMats(), { add, R, C } = gnKit(), g = new THREE.Group(), H = Math.PI / 2;
  add(g, C(0.128, 0.142, 0.016, 24), M.dark, 0, 0.008, 0); add(g, C(0.108, 0.128, 0.030, 24), M.hull, 0, 0.030, 0); add(g, C(0.1095, 0.1095, 0.007, 24), M.blue, 0, 0.047, 0);
  add(g, C(0.100, 0.106, 0.010, 24), M.plate, 0, 0.055, 0);
  for (let i = 0; i < 3; i++){ const a = i / 3 * Math.PI * 2 + 0.5, x = Math.cos(a), z = Math.sin(a);
    add(g, R(0.070, 0.016, 0.030, 0.005), M.plate, x * 0.145, 0.022, z * 0.145, 0, -a); add(g, C(0.004, 0.011, 0.036, 8), M.steel, x * 0.172, 0.012, z * 0.172); add(g, C(0.008, 0.008, 0.01, 8), M.steel, x * 0.135, 0.032, z * 0.135);
    add(g, R(0.022, 0.030, 0.012, 0.003), M.dark, Math.cos(a + 1.05) * 0.112, 0.034, Math.sin(a + 1.05) * 0.112, 0, H - a - 1.05); }
  const ring = new THREE.Group(); ring.rotation.x = -H; ring.position.y = 0.070; g.add(ring);
  add(ring, rgeo('gn_eco', () => new THREE.TorusGeometry(0.062, 0.010, 10, 36)), M.dark, 0, 0, 0);
  for (let i = 0; i < 20; i++){ const a = i / 20 * Math.PI * 2; add(ring, rgeo('gn_ecw', () => new THREE.TorusGeometry(0.0125, 0.0030, 5, 10)), M.copper, Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0, H, a, 0); }
  add(g, C(0.030, 0.036, 0.024, 16), M.plate, 0, 0.068, 0); add(g, rgeo('gn_eh', () => new THREE.SphereGeometry(0.024, 18, 10, 0, Math.PI * 2, 0, H)), M.blue, 0, 0.080, 0);
  const led = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true }); const l = add(g, C(0.006, 0.006, 0.005, 10), led, 0.086, 0.0625, 0); l.userData.keep = true;
  opMerge(g, [ring], []);
  const halo = gnSprite(GN_BLUE, 0.4, true); halo.position.y = 0.09; halo.scale.setScalar(0.34); g.add(halo);
  g.userData = { kind: 'emp', ring, led, glow: halo.material };
  return g;
}
/* THE FLARE: a burning star under a small canopy, on four lines, swaying; a
   faint cone of its light reaching down */
function makeFlareMesh(){
  const M = gnMats(), { add, C } = gnKit(), g = new THREE.Group(), swing = new THREE.Group(); g.add(swing);
  add(swing, C(0.036, 0.036, 0.15, 16), M.plate, 0, 0.09, 0); add(swing, C(0.038, 0.038, 0.012, 16), M.blue, 0, 0.13, 0); add(swing, C(0.040, 0.032, 0.022, 16), M.dark, 0, 0.012, 0);
  opMerge(swing, [], []);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshBasicMaterial({ color: 0xf2faff })); core.position.y = -0.05; swing.add(core);
  const halo = gnSprite(0xbfe2ff, 0.95, true); halo.position.y = -0.05; swing.add(halo);
  const chute = new THREE.Group(); chute.position.y = 0.16; swing.add(chute);
  const can = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), new THREE.MeshStandardMaterial({ color: 0xc9d2da, roughness: 0.9, side: THREE.DoubleSide, flatShading: true, emissive: 0x4a6a84, emissiveIntensity: 0.6 }));
  can.scale.y = 0.75; can.position.y = 0.52; chute.add(can);
  const pts = []; for (let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2; pts.push(0, 0, 0, Math.cos(a) * 0.405, 0.60, Math.sin(a) * 0.405); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); chute.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8c98a3 })));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(6, 12, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfe2ff, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = -6.1; beam.visible = false; g.add(beam);
  g.userData = { kind: 'flare', swing, core, halo, chute, beam };
  return g;
}
/* the launcher's round in the air */
function makeTankShellMesh(){
  const M = gnMats(), { add, C } = gnKit(), g = new THREE.Group(), spin = new THREE.Group(); g.add(spin); const H = Math.PI / 2;
  add(spin, C(0.032, 0.032, 0.075, 14), M.steel, 0, 0, 0.02, H); add(spin, rgeo('gn_shn', () => new THREE.SphereGeometry(0.032, 14, 10)), M.amber, 0, 0, -0.018); add(spin, C(0.034, 0.034, 0.010, 14), M.copper, 0, 0, 0.045, H);
  const glow = gnSprite(0xffb060, 0.8, true); glow.scale.setScalar(0.3); glow.position.z = 0.09; g.add(glow);
  g.userData = { kind: 'shell', spin, glow };
  return g;
}
/* HIS TABLET (ÉMILE GARNIER.jpg): a thick grey case with rubber corners, two
   grips, a row of keys, and the 战车 in blue lines on its screen */
let gnTabTex = null;
function gnTabletTex(){
  if (gnTabTex) return gnTabTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = '#04121d'; g.fillRect(0, 0, 256, 160); g.strokeStyle = 'rgba(70,180,255,.22)'; g.lineWidth = 1;
  for (let x = 0; x < 256; x += 16){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 160); g.stroke(); } for (let y = 0; y < 160; y += 16){ g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.strokeStyle = '#5fd0ff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(38, 104); g.lineTo(58, 82); g.lineTo(150, 78); g.lineTo(166, 96); g.lineTo(160, 112); g.lineTo(50, 114); g.closePath(); g.stroke();
  g.beginPath(); g.moveTo(80, 80); g.lineTo(88, 58); g.lineTo(126, 56); g.lineTo(134, 79); g.moveTo(88, 66); g.lineTo(44, 60); g.moveTo(108, 56); g.lineTo(112, 38); g.stroke();
  for (let i = 0; i < 5; i++){ g.beginPath(); g.arc(58 + i * 23, 118, 9, 0, 7); g.stroke(); }
  g.fillStyle = '#5fd0ff'; g.font = '600 13px Consolas,monospace'; g.fillText('EG-01', 184, 30); for (let i = 0; i < 6; i++) g.fillRect(184, 44 + i * 14, 20 + (i * 23) % 40, 5);
  g.fillStyle = '#ffb347'; g.fillRect(184, 132, 52, 8);
  gnTabTex = new THREE.CanvasTexture(c); gnTabTex.encoding = THREE.sRGBEncoding; return gnTabTex;
}
function makeTabletMesh(){                     // lying flat, screen up (+Y), its top edge away from him (+Z, the way a body faces)
  const M = gnMats(), { add, R, C } = gnKit(), g = new THREE.Group();
  add(g, R(0.300, 0.030, 0.200, 0.010), M.hull, 0, 0, 0); add(g, R(0.262, 0.006, 0.164, 0.002), M.dark, 0, 0.0155, 0.004);
  for (const s of [-1, 1]){ for (const z of [-1, 1]) add(g, R(0.046, 0.040, 0.046, 0.012), M.rub, s * 0.134, 0, z * 0.084); add(g, R(0.020, 0.036, 0.110, 0.008), M.plate, s * 0.156, 0, 0); }
  for (let i = 0; i < 5; i++) add(g, R(0.016, 0.005, 0.008, 0.002), i === 2 ? M.blue : M.steel, 0.05 - i * 0.025, 0.0175, -0.084);
  add(g, C(0.004, 0.005, 0.09, 8), M.dark, 0.120, 0.010, 0.140, Math.PI / 2);
  opMerge(g, [], []);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.138), new THREE.MeshBasicMaterial({ map: gnTabletTex() })); scr.rotation.set(-Math.PI / 2, 0, Math.PI); scr.position.set(0, 0.0195, 0.010); g.add(scr);
  return g;
}

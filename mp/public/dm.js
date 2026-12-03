/* =============================================================
   Elite Force — dm.js  (unnumbered: after txf.js, before statue.js)

   德穆兰 (young), Haavk's senior manager (Jack, 2026-12-01; PLAN-characters.md
   section 9; built 2026-12-03). Her numbers are robots.js DMS, shared with
   the server. Her look is drawn.js OP_LOOKS.desmoulins.

   - Passive, DANGER SENSE: the server tells her (`danger`) who within 80m
     can see her and has his crosshair on her; the screen edge on that side
     lights, deeper when he aims down sights. (The range's targets never aim.)
   - V, THREAT DISPLAY: 20s, 40s from activation. Enemies she can see (not
     through walls or smoke) are bracketed in red; her aim is steadier
     (currentCone x DMS.threat.coneMul) and she moves faster while aiming.
     V again while it runs steps the zoom: 2x, 4x, off.
   - G, SEEKER BOMB CAR: a robot (robots.js stepCar), 2 charges, 60s each.
   - X, STRIKE CALL: a pulse shows everyone within 80m for 8s (the same marks
     as TxF's pulse, `txf.seen`); X again sends a missile (robots.js
     stepStrike) at the shown one nearest her aim. Two of them.
   In a match the server owns every rule; on the range the same code runs
   locally through silvars.js' local robot world.
   ============================================================= */
const dm = {
  threatUntil: 0, threatReadyAt: 0, zoomI: 0, zoomCur: 1, lastFrame: 0,
  seenList: [],                   // a match: who the pulse showed (for the X labels)
  carQ: [],                       // ms timestamps when each spent car charge comes back
  strikeReadyAt: 0, showUntil: 0, left: 0,
  localSeen: [],                  // the range: who the pulse showed
  danger: [], dangerAt: 0,
  marks: new Map(),               // entity -> bracket group (threat display)
};
const DM_ME = () => typeof myAgent !== 'undefined' && myAgent === 'desmoulins';
function dmThreatOn(){ return DM_ME() && performance.now() < dm.threatUntil; }
function dmZoom(){ return dm.zoomCur || 1; }        // eased toward the step V picked (dmFrame), not a jump (Jack, 2026-12-03)
function dmConeMul(){ return dmThreatOn() ? DMS.threat.coneMul : 1; }
function dmAdsMoveMul(){ return dmThreatOn() ? DMS.threat.adsMoveMul : 1; }
function dmReset(){
  dm.threatUntil = 0; dm.threatReadyAt = 0; dm.zoomI = 0; dm.carQ = []; dm.strikeReadyAt = 0; dm.showUntil = 0; dm.left = 0;
  dm.localSeen = []; dm.seenList = []; dm.danger = []; dm.zoomCur = 1; dmMarksClear(); dmXClear();
}
const dmFree = () => typeof training === 'function' && training('noCooldown');

/* ---------- the keys ---------- */
function dmThreatKey(){
  const now = performance.now();
  if (dmThreatOn()){ dm.zoomI = (dm.zoomI + 1) % DMS.threat.zooms.length; Sfx.swap(); return; }   // 2x, 4x, off
  if (now < dm.threatReadyAt && !dmFree()){ Sfx.empty(); return; }
  dm.threatUntil = now + DMS.threat.ms; dm.threatReadyAt = now + DMS.threat.cdMs; dm.zoomI = 0;
  Sfx.ping();
}
function dmCarHave(now){ dm.carQ = dm.carQ.filter(t => t > now); return DMS.car.charges - dm.carQ.length; }
function dmCarKey(){
  const now = performance.now();
  if (dmCarHave(now) <= 0 && !dmFree()){ Sfx.empty(); return; }
  Sfx.launch && Sfx.launch();
  if (gameMode === 'mp'){ if (socket) socket.emit('dmcar'); return; }
  if (!dmFree()) dm.carQ.push(now + DMS.car.cdMs);
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  localRobots.push(makeRobot('car', 'me', me.x + fx * 0.9, 0, me.z + fz * 0.9, { yaw: me.yaw, state: 'run', rdx: fx, rdz: fz, ran: 0, fuse: 0 }));
}
function dmStrikeKey(){
  const now = performance.now(), S = DMS.strike;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
  if (now < dm.showUntil && dm.left > 0){                         // the second press: a missile at the one aimed at
    if (gameMode === 'mp'){ if (socket) socket.emit('dmstrike', { dx: dir.x, dy: dir.y, dz: dir.z }); return; }
    const eye = camera.position;
    let best = null, bc = S.pickCos;
    for (const b of dm.localSeen){
      if (!b.alive) continue;
      const v = new THREE.Vector3(b.x - eye.x, botY(b) + 1.1 * botS(b) - eye.y, b.z - eye.z).normalize(), c = v.dot(dir);
      if (c > bc){ bc = c; best = b; }
    }
    if (!best){ toast(t('dm.nomark')); Sfx.empty(); return; }
    for (let k = 0; k < S.perCall; k++){
      const a = k * 2.1, off = k ? S.spread : 0;
      localRobots.push(makeRobot('strike', 'me', best.x + Math.cos(a) * off, botY(best) + S.startH + k * S.stagger, best.z + Math.sin(a) * off,
        { target: best, lx: best.x, ly: botY(best) + 1.1, lz: best.z, pitch: -Math.PI / 2 }));
    }
    Sfx.txfLaunch ? Sfx.txfLaunch() : Sfx.launch();
    dm.left--; if (dm.left <= 0){ dm.showUntil = now; dm.strikeReadyAt = now + (dmFree() ? 0 : S.cdMs); }
    return;
  }
  if (now < dm.strikeReadyAt && !dmFree()){ Sfx.empty(); return; }
  if (gameMode === 'mp'){ if (socket) socket.emit('dmpulse'); return; }
  /* the range: the same pulse, on the targets */
  const until = now + S.showMs;
  dm.showUntil = until; dm.left = S.missiles; dm.strikeReadyAt = dmFree() ? 0 : until + S.cdMs;
  dm.localSeen = localBots.filter(b => b.alive && Math.hypot(b.x - me.x, b.z - me.z, botY(b) - me.feetY) <= S.range);
  for (const b of dm.localSeen) txf.seen.set(b, until);
  dmPulseFx({ x: me.x, y: me.feetY + 1.2, z: me.z, r: S.range, by: 'me' });
}
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'threat') return dmThreatKey();
    if (k === 'car') return dmCarKey();
    if (k === 'strike') return dmStrikeKey();
    return _useAgentKey(k);
  }; }

/* ---------- from the server ---------- */
function onDmTimers(d){
  if (!d) return;
  const now = performance.now();
  dm.carQ = (d.carQ || []).map(ms => now + ms);
  dm.strikeReadyAt = now + (d.strike || 0); dm.showUntil = now + (d.show || 0); dm.left = d.left || 0;
}
function onDmSeen(d){
  const until = performance.now() + ((d && d.until) || DMS.strike.showMs);
  dm.seenList = [];
  for (const id of (d && d.ids) || []){ const o = others.get(id); if (o){ txf.seen.set(o, until); dm.seenList.push(o); } }
}
function onDanger(list){ dm.danger = Array.isArray(list) ? list : []; dm.dangerAt = performance.now(); }
function dmPulseFx(d){ if (typeof onPulseFx === 'function') onPulseFx(d); Sfx.pulse ? Sfx.pulse() : Sfx.ping(); }

/* ---------- the passive: the edges of the screen ---------- */
let dmEdge = null;
function dmEdgeEl(){
  if (dmEdge) return dmEdge;
  dmEdge = document.createElement('div'); dmEdge.id = 'dmDanger';
  dmEdge.innerHTML = '<i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i>';
  document.body.appendChild(dmEdge);
  return dmEdge;
}
function dmDangerFrame(now){
  const el = dmEdgeEl(), lvl = { t: 0, b: 0, l: 0, r: 0 };
  const live = DM_ME() && gameState === 'playing' && me.alive && now - dm.dangerAt < 450;
  if (live){
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    for (const e of dm.danger){
      const dx = e.x - me.x, dz = e.z - me.z, f = dx * fx + dz * fz, s = dx * rx + dz * rz;
      const side = Math.abs(f) >= Math.abs(s) ? (f > 0 ? 't' : 'b') : (s > 0 ? 'r' : 'l');
      lvl[side] = Math.max(lvl[side], e.ad ? 1 : 0.55);      // aiming down sights: deeper
    }
  }
  for (const k of ['t', 'b', 'l', 'r']){ const c = el.querySelector('.' + k), v = lvl[k].toFixed(2);
    if (c._v !== v){ c._v = v; c.style.opacity = v; } }
}

/* ---------- V: the brackets round whoever she can see ---------- */
const _dmRay = new THREE.Raycaster();
function dmBracket(){
  const g = new THREE.Group(), w = 0.42, h = 1.9, k = 0.22, pts = [];
  for (const sx of [-1, 1]) for (const sy of [0, 1]){
    const x = sx * w, y = sy * h, dx = -sx * k, dy = sy ? -k : k;
    pts.push(x, y, 0, x + dx, y, 0, x, y, 0, x, y + dy, 0);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xff2d4a, transparent: true, opacity: 0.95, depthTest: true }));
  g.add(line);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0xff2d4a, transparent: true, opacity: 0.9 }));
  tag.position.set(0, h + 0.22, 0); tag.rotation.z = Math.PI / 4; g.add(tag);
  return g;
}
function dmMarksClear(){ for (const [e, g] of dm.marks){ if (g.parent) g.parent.remove(g); } dm.marks.clear(); }
function dmInSmoke(a, b){
  if (typeof smokes === 'undefined') return false;
  for (const sm of smokes){
    const c = new THREE.Vector3(sm.x, sm.y + 1.2, sm.z), ab = b.clone().sub(a), L = ab.length() || 1;
    const t = Math.max(0, Math.min(L, c.clone().sub(a).dot(ab) / L));
    if (a.clone().addScaledVector(ab, t / L).distanceTo(c) < (SMOKEFX.radius || 3)) return true;
  }
  return false;
}
function dmThreatFrame(now){
  if (!dmThreatOn() || gameState !== 'playing'){ if (dm.marks.size) dmMarksClear(); return; }
  const eye = camera.position, list = gameMode === 'mp' ? [...others.values()].filter(o => o.alive && o.mesh && o.mesh.visible)
                                                       : localBots.filter(b => b.alive && b.mesh && !b.statue);
  const keep = new Set();
  for (const e of list){
    const p = e.mesh.position, chest = new THREE.Vector3(p.x, p.y + 1.1, p.z), d = chest.distanceTo(eye);
    if (d > 150) continue;
    _dmRay.set(eye, chest.clone().sub(eye).normalize()); _dmRay.far = d - 0.4;
    if (_dmRay.intersectObjects(wallMeshes, false).length || dmInSmoke(eye.clone(), chest)) continue;
    keep.add(e);
    let g = dm.marks.get(e);
    if (!g){ g = dmBracket(); dm.marks.set(e, g); scene.add(g); }
    g.position.set(p.x, p.y, p.z); g.lookAt(eye.x, p.y, eye.z);
    g.children[1].position.y = 1.9 + 0.22 + Math.sin(now / 200) * 0.04;
  }
  for (const [e, g] of dm.marks) if (!keep.has(e)){ scene.remove(g); dm.marks.delete(e); }
}
/* ---------- X: a label on everyone the pulse showed ----------
   A crimson X over the head, seen through walls, for as long as they show
   (Jack, 2026-12-03: "a label on the person itself like x so i know its
   located"), so she knows whom she can call a strike on. */
const dmX = new Map();               // entity -> sprite
let dmXTex = null;
function dmXTexture(){
  if (dmXTex) return dmXTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 26; g.lineCap = 'round';
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); g.stroke();
  g.strokeStyle = '#ff2d4a'; g.lineWidth = 16;
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); g.stroke();
  g.strokeStyle = 'rgba(255,45,74,.55)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
  return (dmXTex = new THREE.CanvasTexture(c));
}
function dmXClear(){ for (const [, s] of dmX){ if (s.parent) s.parent.remove(s); s.material.dispose(); } dmX.clear(); }
function dmXFrame(now){
  const on = DM_ME() && gameState === 'playing' && now < dm.showUntil;
  const list = on ? (gameMode === 'mp' ? dm.seenList : dm.localSeen).filter(e => e.alive && e.mesh) : [];
  const keep = new Set(list);
  for (const e of list){
    let sp = dmX.get(e);
    if (!sp){ sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dmXTexture(), transparent: true, depthTest: false, depthWrite: false, fog: false }));
      sp.renderOrder = 970; scene.add(sp); dmX.set(e, sp); }
    const p = e.mesh.position, d = camera.position.distanceTo(p), k = Math.max(0.6, d * 0.035);   // stays readable far away
    sp.position.set(p.x, p.y + (e.statue ? 11 : 2.35), p.z); sp.scale.set(k, k, 1);
    sp.material.opacity = 0.75 + 0.25 * Math.sin(now / 160);
  }
  for (const [e, sp] of dmX) if (!keep.has(e)){ scene.remove(sp); sp.material.dispose(); dmX.delete(e); }
}
/* the whole kit's per-frame (loop.js) */
function dmFrame(){
  const now = performance.now(), dt = Math.min(0.1, (now - (dm.lastFrame || now)) / 1000); dm.lastFrame = now;
  /* the zoom eases in and out over about a third of a second */
  const want = dmThreatOn() ? DMS.threat.zooms[dm.zoomI] : 1;
  dm.zoomCur += (want - dm.zoomCur) * Math.min(1, dt * 7);
  if (Math.abs(want - dm.zoomCur) < 0.004) dm.zoomCur = want;
  dmDangerFrame(now);
  dmThreatFrame(now);
  dmXFrame(now);
  document.body.classList.toggle('dmthreat', dmThreatOn() && gameState === 'playing');
}

/* ---------- the models ---------- */
/* The seeker bomb car (寻敌爆破车): a low four-wheeled RC chassis in Haavk
   grey and blue, a slab of charge strapped on top with a red arming light,
   a whip antenna, headlights. Faces -Z, sits on the ground. */
function makeCarMesh(){
  const g = new THREE.Group(), M = (c, m, r, e) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, emissive: e || 0 });
  const grey = M(0x3a3f46, 0.6, 0.45), dark = M(0x15171a, 0.3, 0.7), blue = M(0x2f6fb3, 0.5, 0.4), tyre = M(0x0c0c0d, 0, 0.95),
        charge = M(0x4a4a3a, 0.1, 0.85), tape = M(0xc9a53a, 0.1, 0.7);
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(0.42, 0.1, 0.62), grey, 0, 0.14, 0);                  // the chassis
  add(new THREE.BoxGeometry(0.36, 0.08, 0.2), blue, 0, 0.2, -0.2);                // the nose cowl, Haavk blue
  add(new THREE.BoxGeometry(0.44, 0.04, 0.06), dark, 0, 0.12, -0.33);             // the bumper
  const charge0 = add(new THREE.BoxGeometry(0.3, 0.12, 0.3), charge, 0, 0.25, 0.06);   // the charge
  for (const z of [-0.04, 0.16]) add(new THREE.BoxGeometry(0.32, 0.125, 0.03), tape, 0, 0.25, z);   // its straps
  const led = add(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2030 }), 0.08, 0.33, 0.06);
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 6), dark, -0.14, 0.42, 0.22);   // the antenna
  for (const x of [-0.12, 0.12]) add(new THREE.BoxGeometry(0.06, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: 0xdfeaff }), x, 0.17, -0.311);   // headlights
  const wheels = [];
  for (const sx of [-1, 1]) for (const z of [-0.2, 0.2]){
    const w = add(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 14), tyre, sx * 0.24, 0.09, z); w.rotation.z = Math.PI / 2; wheels.push(w);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.075, 8), grey, sx * 0.24, 0.09, z).rotation.z = Math.PI / 2;
  }
  g.userData = { wheels, led, charge: charge0 };
  return g;
}
/* The strike missile: a slim white body with a red nose band, four fins,
   and a flame at the tail. Nose along -Z, like Salvo's, so the same pose code flies it. */
function makeStrikeMesh(){
  const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.4, roughness: 0.4 }),
        red = new THREE.MeshStandardMaterial({ color: 0xb5121f, metalness: 0.3, roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.5, roughness: 0.5 });
  const add = (geo, mat, x, y, z, rx) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); if (rx) o.rotation.x = rx; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.11, 0.11, 1.3, 16), body, 0, 0, 0, Math.PI / 2);
  add(new THREE.ConeGeometry(0.11, 0.35, 16), red, 0, 0, -0.82, -Math.PI / 2);
  add(new THREE.CylinderGeometry(0.112, 0.112, 0.08, 16), red, 0, 0, -0.5, Math.PI / 2);
  for (let i = 0; i < 4; i++){ const f = add(new THREE.BoxGeometry(0.02, 0.22, 0.26), dark, 0, 0, 0.55); f.rotation.z = i * Math.PI / 2; f.translateY(0.15); }
  const flame = add(new THREE.ConeGeometry(0.09, 0.6, 12), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0.98, Math.PI / 2);
  g.userData = { flame };
  return g;
}
/* the car's look each frame: wheels turning with its speed, the light blinking faster once armed */
function dmCarGfx(r, m, sp, dt){
  const u = m.userData; if (!u.wheels) return;
  for (const w of u.wheels) w.rotation.x += sp * dt / 0.09;
  const rate = r.fuse ? 18 : 4;
  u.led.material.color.setHex(Math.sin(performance.now() / 1000 * rate) > 0 ? 0xff2030 : 0x3a0508);
}
/* her robots' sounds and blasts */
{ const _onRobotFx = onRobotFx;
  onRobotFx = function(d){
    if (d && d.k === 'dmboom'){ boom(d.x, Math.max(0, d.y - 0.2), d.z, d.kind === 'strike' ? 1.1 : 0.8); return; }
    if (d && d.k === 'carlock'){ Sfx.lock({ x: d.x, z: d.z }); return; }
    return _onRobotFx(d);
  }; }

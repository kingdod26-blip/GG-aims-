/* =============================================================
   Elite Force — dm.js  (unnumbered: after txf.js, before statue.js)

   德穆兰 (young), Haavk's senior manager (Jack, 2026-12-01; PLAN-characters.md
   section 9; built 2026-12-03). Her numbers are robots.js DMS, shared with
   the server. Her look is drawn.js OP_LOOKS.desmoulins.

   - Passive, DANGER SENSE: the server tells her (`danger`) who within 80m
     can see her and has his crosshair on her; the screen edge on that side
     lights, deeper when he aims down sights. (The range's targets never aim.)
   - V, THREAT DISPLAY: 20s, 40s from activation. Enemies she can see (not
     through walls or smoke) are bracketed in blue; her aim is steadier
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
  spotted: new Map(),             // entity -> when she last saw it (the bracket holds DMS.threat.holdMs)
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
  if (dmCarHave(now) <= 0 && !dmFree()){ Sfx.empty(); return false; }
  Sfx.launch && Sfx.launch();
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
  dmThrowAnim();                                    // her arm comes over: she throws it (Jack, 2026-12-03)
  if (!dmFree()) dm.carQ.push(now + DMS.car.cdMs);   // in a match too, until the server's timers say otherwise
  if (gameMode === 'mp'){ if (socket) socket.emit('dmcar', { dx: dir.x, dy: dir.y, dz: dir.z }); return true; }
  const C = DMS.car, fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  localRobots.push(makeRobot('car', 'me', me.x + fx * 0.6, me.feetY + me.eyeH - 0.3, me.z + fz * 0.6, { yaw: me.yaw, state: 'run', rdx: fx, rdz: fz, ran: 0, fuse: 0,
    air: true, vx: dir.x * C.throwV, vy: dir.y * C.throwV + C.throwUp, vz: dir.z * C.throwV }));
  return true;
}
/* G: the car into her hand (G again puts it away). The click throws it
   (input.js shoot, kind 'bombcar'). */
function dmCarEquip(){
  if (currentWeapon === BOMBCAR){ switchWeapon(fallbackWeapon()); return; }
  switchWeapon(BOMBCAR);                             // refused, with the empty click, while both are out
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
    if (k === 'car') return dmCarEquip();
    if (k === 'strike') return dmStrikeKey();
    return _useAgentKey(k);
  }; }

/* The throw: the held weapon dips and comes back, the swing of an arm
   lobbing something, using the same kick the grenade throw uses. */
function dmThrowAnim(){
  if (typeof gunKick !== 'undefined') gunKick = Math.max(gunKick, 0.8);
  if (typeof swingT !== 'undefined' && curW().melee) swingT = 1;
  Sfx.swap();
}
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
function dmPulseFx(d){ if (typeof onPulseFx === 'function' && d) onPulseFx(Object.assign({}, d, { color: MARK_DM })); Sfx.pulse ? Sfx.pulse() : Sfx.ping(); }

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
/* ONE SIZE ON SCREEN (Jack, 2026-12-03: "the label for detection should be
   constantly as big"): the bracket is built round its own middle and scaled
   every frame by distance (and by the V zoom's field of view), so it is as
   big on screen at 60m as at 6m - the size a person is at DM_BR_REF metres
   through the normal 80 degree view. */
const DM_BR_REF = 10, DM_BR_MID = 0.95;
const _dmFwd = new THREE.Vector3();
function dmBracket(){
  const g = new THREE.Group(), w = 0.42, h = 1.9, k = 0.22, pts = [];
  for (const sx of [-1, 1]) for (const sy of [0, 1]){
    const x = sx * w, y = sy * h - DM_BR_MID, dx = -sx * k, dy = sy ? -k : k;
    pts.push(x, y, 0, x + dx, y, 0, x, y, 0, x, y + dy, 0);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: MARK_DM, transparent: true, opacity: 0.95, depthTest: false, fog: false }));
  g.add(line);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ color: MARK_DM, transparent: true, opacity: 0.9, depthTest: false, fog: false }));
  tag.position.set(0, h - DM_BR_MID + 0.22, 0); tag.rotation.z = Math.PI / 4; g.add(tag);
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
  if (typeof gh !== 'undefined') for (const sm of gh.clouds){          // 信标's
    const c = new THREE.Vector3(sm.x, sm.y + 1.2, sm.z), ab = b.clone().sub(a), L = ab.length() || 1;
    const t = Math.max(0, Math.min(L, c.clone().sub(a).dot(ab) / L));
    const q = a.clone().addScaledVector(ab, t / L); if (Math.hypot(q.x - c.x, q.z - c.z) < GHOST.smoke.radius - 0.5 && q.y < sm.y + GHOST.smoke.top) return true;
  }
  return false;
}
function dmThreatFrame(now){
  if (!dmThreatOn() || gameState !== 'playing'){ if (dm.marks.size) dmMarksClear(); dm.spotted.clear(); return; }
  const eye = camera.position, list = gameMode === 'mp' ? [...others.values()].filter(o => o.alive && o.mesh && o.mesh.visible)
                                                       : localBots.filter(b => b.alive && b.mesh && !b.statue);
  /* SPOTTED STAYS SPOTTED (Jack, 2026-12-03: "right after detection it
     should be able to last for a while and visible through walls and
     objects"): spotting someone needs a clear line, as before, but the
     bracket then follows them for DMS.threat.holdMs after she last saw
     them, through walls and smoke (it draws over everything), dimmer while
     they are out of sight. */
  const keep = new Set(), HOLD = DMS.threat.holdMs;
  for (const e of list){
    const p = e.mesh.position, chest = new THREE.Vector3(p.x, p.y + 1.1, p.z), d = chest.distanceTo(eye);
    let seen = false;
    if (d <= 150){
      _dmRay.set(eye, chest.clone().sub(eye).normalize()); _dmRay.far = d - 0.4;
      seen = !_dmRay.intersectObjects(wallMeshes, false).length && !dmInSmoke(eye.clone(), chest);
    }
    if (seen) dm.spotted.set(e, now);
    const at = dm.spotted.get(e);
    if (!seen && !(at && now - at < HOLD)) continue;
    keep.add(e);
    let g = dm.marks.get(e);
    if (!g){ g = dmBracket(); dm.marks.set(e, g); scene.add(g); }
    const op = seen ? 1 : 0.55;
    g.children[0].material.opacity = 0.95 * op; g.children[1].material.opacity = 0.9 * op;
    g.position.set(p.x, p.y + DM_BR_MID, p.z); g.lookAt(eye.x, p.y + DM_BR_MID, eye.z);
    /* depth along the view, not straight-line distance: that is what the
       perspective divides by, so the bracket is the same height anywhere on screen */
    const depth = chest.clone().sub(eye).dot(camera.getWorldDirection(_dmFwd));
    g.visible = depth > 0.3;
    g.scale.setScalar((Math.max(0.3, depth) * Math.tan(camera.fov * Math.PI / 360)) / (DM_BR_REF * Math.tan(40 * Math.PI / 180)));
    g.children[1].position.y = 1.9 - DM_BR_MID + 0.22 + Math.sin(now / 200) * 0.04;
  }
  for (const [e, g] of dm.marks) if (!keep.has(e)){ scene.remove(g); dm.marks.delete(e); }
  for (const [e, at] of dm.spotted) if (!e.alive || now - at >= HOLD) dm.spotted.delete(e);
}
/* ---------- X: a label on everyone the pulse showed ----------
   A blue X over the head, seen through walls, for as long as they show
   (Jack, 2026-12-03: "a label on the person itself like x so i know its
   located"), so she knows whom she can call a strike on. */
const dmX = new Map();               // entity -> sprite
let dmXTex = null;
function dmXTexture(){
  if (dmXTex) return dmXTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 26; g.lineCap = 'round';
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); g.stroke();
  g.strokeStyle = '#3aa8ff'; g.lineWidth = 16;                    // blue (Jack, 2026-12-03)
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); g.stroke();
  g.strokeStyle = 'rgba(58,168,255,.55)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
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
  document.body.classList.toggle('dmagent', DM_ME());               // her detection tags in blue (style.css)
}

/* ---------- the models ---------- */
/* The seeker bomb car (寻敌爆破车), from Jack's picture (2026-12-03): a
   rugged orange body slung between two big wheels, each a hub with a ring
   of rounded grey lugs set at a slight twist (like a mecanum wheel); on the
   front a dark panel with a camera lens and red lights, a sensor block on
   top with its own red lamp, red marker lights down the sides, a black skid
   plate underneath, grab bars at the ends. The axle runs along X; it drives
   toward -Z. About 0.8m across. */
function makeCarMesh(){
  const g = new THREE.Group();
  const M = (c, m, r, e, ei) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, emissive: e || 0, emissiveIntensity: ei || 1 });
  const orange = M(0xb8501a, 0.12, 0.62), orange2 = M(0x9a4316, 0.12, 0.66), dark = M(0x18191c, 0.35, 0.6), black = M(0x0d0e10, 0.2, 0.8),
        lug = M(0x25282c, 0.3, 0.6), hubm = M(0x2a2c30, 0.6, 0.4), red = M(0x400406, 0.2, 0.4, 0xff1e2e, 1.6),
        lens = M(0x05070a, 0.9, 0.08), lensRing = M(0x3a3d42, 0.8, 0.3);
  const add = (parent, geo, mat, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z);
    if (rx || ry || rz) o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = true; parent.add(o); return o; };
  const R = 0.23, H = R;                                  // wheel radius; the axle's height
  const body = new THREE.Group(); body.position.y = H; g.add(body);
  /* the body: a rounded orange block along the axle, a darker band, a skid plate */
  add(body, new THREE.CylinderGeometry(0.15, 0.15, 0.5, 18), orange, 0, 0, 0, 0, 0, Math.PI / 2).scale.set(1, 1, 1.05);
  add(body, new THREE.BoxGeometry(0.5, 0.2, 0.26), orange, 0, 0.02, 0);
  add(body, new THREE.BoxGeometry(0.52, 0.04, 0.27), orange2, 0, 0.115, 0);
  add(body, new THREE.BoxGeometry(0.46, 0.06, 0.24), black, 0, -0.12, 0);              // the skid plate
  for (const z of [-0.06, 0.06]) add(body, new THREE.BoxGeometry(0.48, 0.012, 0.01), black, 0, -0.04, z + (z < 0 ? -0.07 : 0.07));   // panel seams
  /* the front: a dark panel, the camera, two red eyes */
  add(body, new THREE.BoxGeometry(0.2, 0.15, 0.03), dark, 0, 0.01, -0.145);
  add(body, new THREE.CylinderGeometry(0.045, 0.045, 0.03, 18), lensRing, 0, 0.0, -0.165, Math.PI / 2);
  add(body, new THREE.CylinderGeometry(0.03, 0.03, 0.032, 18), lens, 0, 0.0, -0.168, Math.PI / 2);
  const leds = [];
  for (const x of [-0.07, 0.07]) leds.push(add(body, new THREE.BoxGeometry(0.03, 0.02, 0.012), red, x, 0.05, -0.162));
  for (const x of [-0.17, 0.17]) leds.push(add(body, new THREE.BoxGeometry(0.035, 0.03, 0.012), red, x, 0.0, -0.137));
  /* the sensor block on top, with its lamp */
  add(body, new THREE.BoxGeometry(0.13, 0.05, 0.1), dark, 0, 0.165, -0.04);
  const top = add(body, new THREE.BoxGeometry(0.05, 0.025, 0.04), red, 0, 0.198, -0.06); leds.push(top);
  /* red marker lights down the sides, grab bars at the ends */
  for (const z of [-0.08, 0.08]) leds.push(add(body, new THREE.BoxGeometry(0.02, 0.025, 0.04), red, 0.24, 0.04, z), add(body, new THREE.BoxGeometry(0.02, 0.025, 0.04), red, -0.24, 0.04, z));
  for (const sx of [-1, 1]) add(body, new THREE.BoxGeometry(0.02, 0.12, 0.02), black, sx * 0.2, -0.02, -0.15);
  /* the wheels: a dark hub, and ten rounded rollers round it set at 45
     degrees across the rim, with gaps between (a mecanum wheel, as in the picture) */
  const wheels = [], ax = new THREE.Vector3(0, 1, 0);
  for (const sx of [-1, 1]){
    const w = new THREE.Group(); w.position.set(sx * 0.33, H, 0); g.add(w); wheels.push(w);
    add(w, new THREE.CylinderGeometry(0.12, 0.12, 0.13, 20), hubm, 0, 0, 0, 0, 0, Math.PI / 2);
    add(w, new THREE.CylinderGeometry(0.05, 0.05, 0.15, 12), black, 0, 0, 0, 0, 0, Math.PI / 2);
    for (const side of [-1, 1]) add(w, new THREE.CylinderGeometry(0.13, 0.13, 0.012, 20), dark, side * 0.065, 0, 0, 0, 0, Math.PI / 2);   // the side plates
    const dir = new THREE.Vector3(sx * Math.SQRT1_2, 0, Math.SQRT1_2), q = new THREE.Quaternion().setFromUnitVectors(ax, dir);
    for (let i = 0; i < 10; i++){
      const arm = new THREE.Group(); arm.rotation.x = i / 10 * Math.PI * 2; w.add(arm);
      const l = new THREE.Group(); l.position.set(0, R - 0.045, 0); l.quaternion.copy(q); arm.add(l);
      add(l, new THREE.CylinderGeometry(0.042, 0.042, 0.1, 12), lug, 0, 0, 0);
      for (const e of [-0.05, 0.05]) add(l, new THREE.SphereGeometry(0.042, 12, 8), lug, 0, e, 0);   // rounded ends
      add(l, new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6), hubm, 0, 0, 0);                    // the roller's pin
    }
  }
  g.userData = { wheels, leds, body, R };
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
  for (const w of u.wheels) w.rotation.x -= sp * dt / u.R;                 // rolling forward (-Z)
  u.body.rotation.x = -Math.min(0.15, sp * 0.02);                         // the body tips back under drive
  const rate = r.fuse ? 18 : 3, on = Math.sin(performance.now() / 1000 * rate * Math.PI) > -0.2;
  for (const l of u.leds) l.material.emissiveIntensity = on ? (r.fuse ? 2.6 : 1.6) : 0.15;   // faster, brighter once armed
}
/* her robots' sounds and blasts */
{ const _onRobotFx = onRobotFx;
  onRobotFx = function(d){
    if (d && d.k === 'dmboom'){ boom(d.x, Math.max(0, d.y - 0.2), d.z, d.kind === 'strike' ? 1.1 : 0.8); return; }
    if (d && d.k === 'carlock'){ Sfx.lock({ x: d.x, z: d.z }); return; }
    if (d && d.k === 'carland'){ Sfx.land ? Sfx.land() : Sfx.step && Sfx.step(); return; }
    return _onRobotFx(d);
  }; }

/* ---------- G: the bomb car held in her hand (Jack, 2026-12-03) ----------
   "it should be equipped than thrown out": G puts the car in her right
   glove, front away from her, the click throws it. A small car, so held
   at a fifth of its size on the road it sits on the palm, clear of the sleeve. Until the
   gloves load it floats where the hand will be. */
const DM_HELD_S = 0.2;
function dmHeldCar(){
  const m = makeCarMesh(); m.scale.setScalar(DM_HELD_S);
  m.traverse(o => { o.castShadow = false; });
  return m;
}
(function buildCarHeld(){
  const m = dmHeldCar(); m.position.set(0, -0.06, -0.3);
  weaponHolders[BOMBCAR].add(m);
})();
function dmGlove(b){
  const rOff = b.right.position.clone().sub(new THREE.Vector3().fromArray(PAC9_GRIP));
  const car = dmHeldCar();
  car.position.set(0, 0.018, -0.03); car.rotation.y = 0.25;   // on the palm, turned a little so you see its side
  holdInGlove(BOMBCAR, b, rOff, new THREE.Vector3(0.03, -0.11, 0.14), car, false, [0, 0, 0]);
  WEAPONS[BOMBCAR].vm = { x: 0.13, y: -0.02, z: -0.36, adsZ: 0, rx: 0, ry: 0, rz: 0, viewFov: 0 };
}
{ const _glove = gloveEveryGun;
  gloveEveryGun = function(b){ _glove(b); dmGlove(b); };
  if (typeof PAC9_BUILT !== 'undefined' && PAC9_BUILT) dmGlove(PAC9_BUILT); }

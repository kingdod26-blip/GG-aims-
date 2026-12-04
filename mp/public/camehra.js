/* =============================================================
   Elite Force — camehra.js  (unnumbered: after dm.js, before hud.js)

   CAMEHRA, the second hidden agent (2026-12-04, Jack). Typing his name in
   the CALLSIGN box unlocks him the way TxF's code does (txf.js watches the
   box for both and the menu takes his look). He is just a person - a plain
   human, no armour (drawn.js OP_LOOKS.camehra) - with bought guns like
   anyone, no V and no G.

   X: THE CAMERA BOT. A free-flying camera for filming the game: your body
   stays where it stands and the view flies. It moves like Salvo's missile
   (robots.js SALVO.missile): cruise 22 m/s, Shift boosts to 55, and speed
   changes at the missile's 40 m/s2, so it eases in and out. Mouse looks
   (lightly smoothed), WASD flies along the view, Space rises, C sinks, the
   wheel zooms (30-100 degrees), T switches SNAP STOP (no easing: it stops
   dead when you let go), X again brings you back. It passes through
   walls. While it flies the HUD is gone and the picture goes to top
   quality (resolution, shadows, bloom, no frame cap), stepping back down
   by itself if the frame rate falls below 50.

   The range only (Jack chose it, 2026-12-04): in a match X says so and
   nothing flies - a camera through walls would be a scouting tool. Nothing
   here touches the server.

   Classic script: input.js and loop.js call camBotOn / camBotLook /
   camBotZoom / camBotCamera / camBotFov at EVENT and FRAME time only,
   after every script has loaded.
   ============================================================= */

/* The numbers. Speed and acceleration are Salvo's missile's, read from it,
   so the two cannot drift apart. */
const CAM = {
  speed: SALVO.missile.speed,                              // 22 m/s cruise
  fast: SALVO.missile.speed * SALVO.missile.boost,         // 55 m/s with Shift
  acc: SALVO.missile.boostAcc,                             // 40 m/s2 either way
  lookRate: 14,          // how fast the view catches the mouse (1/s): steady, not laggy
  roll: 0.08,            // bank into a sideways move at full speed (rad)
  fov: 80, fovMin: 30, fovMax: 100, fovStep: 5, fovRate: 8,
  prSuper: 1.5,          // render scale while filming: at least this, up to the screen's own (max 2)
  prMax: 2, prStep: 0.25,
  minFps: 50,            // below this for half a second, the scale steps down
  hintMs: 4000,
  ceil: 400, edge: 1000, // how far it may go
};

/* ---------- the name in the CALLSIGN box ---------- */
/* Spaces and case do not matter. Not a secret like TxF's code: the agent is
   shown by this name, so there is nothing to hide. */
function camNameOk(s){ return typeof s === 'string' && s.replace(/\s+/g, '').toLowerCase() === 'camehra'; }
function camUnlocked(){ const el = document.getElementById('nameInput'); return !!el && camNameOk(el.value); }

/* ---------- the camera bot ---------- */
const cam = { on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), want: new THREE.Vector3(),
              yaw: 0, pitch: 0, ty: 0, tp: 0, roll: 0, fov: CAM.fov, tfov: CAM.fov,
              pr: 1, dtAvg: 1 / 60, slow: 0, hintT: 0,
              snap: (() => { try { return localStorage.getItem('cx.camsnap') === '1'; } catch (e) { return false; } })() };
const _camE = new THREE.Euler(0, 0, 0, 'YXZ'), _camF = new THREE.Vector3(), _camR = new THREE.Vector3(), _camD = new THREE.Vector3();

function camBotOn(){ return cam.on; }
/* `fixed`: one of the placed cameras (G) to look through; none: the bot */
function camBotStart(fixed){
  if (gameState !== 'playing' || !me.alive || paused) return;
  if (gameMode === 'mp'){ toast(t('cam.rangeonly')); Sfx.empty(); return; }
  cam.on = true; cam.mode = fixed ? 'fixed' : 'bot'; cam.fixed = fixed || null;
  camTeleOff();
  if (fixed){
    cam.pos.copy(fixed.eye); cam.vel.set(0, 0, 0);
    cam.yaw = cam.ty = fixed.yaw; cam.pitch = cam.tp = fixed.pitch; cam.roll = 0;
    fixed.g.visible = false;                                  // you are inside it
  } else {
  cam.pos.copy(camera.position); cam.vel.set(0, 0, 0);       // it lifts off from your eyes
  cam.yaw = cam.ty = me.yaw; cam.pitch = cam.tp = me.pitch; cam.roll = 0;
  }
  cam.fov = cam.tfov = CAM.fov;
  aiming = false; ads = 0;
  camQualityUp();
  document.body.classList.add('cambot');
  camHint(true);
  Sfx.swap();
}
function camBotEnd(){
  if (!cam.on) return;
  cam.on = false;
  if (cam.fixed){ cam.fixed.yaw = cam.ty; cam.fixed.pitch = cam.tp; cam.fixed.g.visible = true; }   // it keeps looking where you left it
  cam.mode = null; cam.fixed = null;
  document.body.classList.remove('cambot');
  camHint(false);
  applySettings();                                           // your own graphics settings, exactly as saved
  Sfx.swap();
}
/* X (and only X) - through useAgentKey like every instant ability */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'cambot') return cam.on ? camBotEnd() : camBotStart();
    if (k === 'camplace') return camPlaceKey();
    if (k === 'camtele') return camTeleKey(true);
    return _useAgentKey(k); }; }

/* The mouse sets where the view is going; camBotCamera eases it there.
   Zoomed in, the same mouse move turns it less, as a long lens should. */
function camBotLook(dx, dy){
  const s = 0.0022 * (SETTINGS.sens || 1) * (cam.tfov / CAM.fov);
  cam.ty -= dx * s;
  cam.tp = Math.max(-1.55, Math.min(1.55, cam.tp - dy * s));
}
function camBotZoom(dir){ cam.tfov = Math.max(CAM.fovMin, Math.min(CAM.fovMax, cam.tfov + dir * CAM.fovStep)); }
function camBotFov(){ return cam.fov; }

/* loop.js, every frame in play: flies the bot and puts the camera on it.
   Returns true while it has the camera (the gun is hidden then). */
function camBotCamera(dt){
  camehraFrame(dt);
  if (!cam.on) return false;
  if (myAgent !== 'camehra' || !me.alive || gameState !== 'playing' || gameMode === 'mp'){ camBotEnd(); return false; }
  if (!paused){ if (cam.mode === 'bot') camStep(dt); else camLookStep(dt); }
  camera.position.copy(cam.pos);
  camera.rotation.order = 'YXZ'; camera.rotation.set(cam.pitch, cam.yaw, cam.roll);
  camQualityFrame(dt);
  return true;
}
/* a placed camera only turns and zooms */
function camLookStep(dt){
  const k = 1 - Math.exp(-CAM.lookRate * dt);
  cam.yaw += (cam.ty - cam.yaw) * k;
  cam.pitch += (cam.tp - cam.pitch) * k;
  cam.fov += (cam.tfov - cam.fov) * (1 - Math.exp(-CAM.fovRate * dt));
  if (cam.fixed) camAimHead(cam.fixed, cam.yaw, cam.pitch);
}
function camStep(dt){
  const k = 1 - Math.exp(-CAM.lookRate * dt);
  cam.yaw += (cam.ty - cam.yaw) * k;
  cam.pitch += (cam.tp - cam.pitch) * k;
  _camE.set(cam.pitch, cam.yaw, 0);
  _camF.set(0, 0, -1).applyEuler(_camE);                      // forward is where you look, up and down too
  _camR.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  const w = cam.want.set(0, 0, 0);
  if (keys['KeyW']) w.add(_camF); if (keys['KeyS']) w.sub(_camF);
  if (keys['KeyD']) w.add(_camR); if (keys['KeyA']) w.sub(_camR);
  if (keys['Space']) w.y += 1; if (keys['KeyC']) w.y -= 1;
  if (w.lengthSq() > 0) w.normalize().multiplyScalar(keys['ShiftLeft'] || keys['ShiftRight'] ? CAM.fast : CAM.speed);
  /* the missile's acceleration, as a vector: speeding up, slowing down and
     turning all change the velocity at 40 m/s2 at most. SNAP mode (T, Jack
     2026-12-05: "sudden stop"): no easing at all - it goes the moment a key
     is down and stops dead the moment it is let go. */
  if (cam.snap) cam.vel.copy(w);
  _camD.subVectors(w, cam.vel);
  const most = CAM.acc * dt;
  if (_camD.length() > most) _camD.setLength(most);
  cam.vel.add(_camD);
  cam.pos.addScaledVector(cam.vel, dt);
  cam.pos.y = Math.max(0.3, Math.min(CAM.ceil, cam.pos.y));
  cam.pos.x = Math.max(-CAM.edge, Math.min(CAM.edge, cam.pos.x));
  cam.pos.z = Math.max(-CAM.edge, Math.min(CAM.edge, cam.pos.z));
  const bank = -cam.vel.dot(_camR) / CAM.fast * CAM.roll;    // a slight bank into a sideways move
  cam.roll += (bank - cam.roll) * (1 - Math.exp(-4 * dt));
  cam.fov += (cam.tfov - cam.fov) * (1 - Math.exp(-CAM.fovRate * dt));
}

/* ---------- the picture ---------- */
function camSetPr(pr){
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  if (composer){ if (composer.setPixelRatio) composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
  if (gradePass) gradePass.uniforms.uPx.value.set(1 / Math.max(1, innerWidth * pr), 1 / Math.max(1, innerHeight * pr));
}
/* Top quality for as long as it flies, never saved: the render scale up to
   the screen's own pixels (at least 1.5x, which smooths every edge on a 1x
   screen), 2048 shadows if shadows are on (switching them ON would
   recompile every material: a hitch, so it is left alone), bloom on. */
function camQualityUp(){
  const base = renderer.getPixelRatio();
  cam.base = base;
  cam.pr = Math.max(base, Math.min(CAM.prMax, Math.max(devicePixelRatio || 1, CAM.prSuper)));
  camSetPr(cam.pr);
  if (renderer.shadowMap.enabled && sun.shadow.mapSize.x < 2048){
    sun.shadow.mapSize.set(2048, 2048);
    if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  if (bloomPass) bloomPass.enabled = true;
  cam.dtAvg = 1 / 60; cam.slow = 0;
}
/* Keeps the frame rate up: half a second under CAM.minFps and the scale
   drops a step, down to where your own setting had it. A resize puts your
   own scale back (applySettings), so the bot's is re-applied. */
function camQualityFrame(dt){
  if (Math.abs(renderer.getPixelRatio() - cam.pr) > 0.01) camSetPr(cam.pr);
  cam.dtAvg += (dt - cam.dtAvg) * 0.1;
  if (cam.dtAvg > 1 / CAM.minFps) cam.slow += dt; else cam.slow = Math.max(0, cam.slow - dt);
  if (cam.slow > 0.5 && cam.pr > cam.base + 0.01){
    cam.pr = Math.max(cam.base, cam.pr - CAM.prStep); camSetPr(cam.pr);
    cam.slow = 0; cam.dtAvg = 1 / 60;
  }
}

/* T while it flies: snap stop on or off, remembered (cx.camsnap) */
addEventListener('keydown', e => {
  if (e.code !== 'KeyT' || e.repeat || cam.mode !== 'bot' || paused || (typeof typingInField === 'function' && typingInField(e.target))) return;
  cam.snap = !cam.snap;
  if (cam.snap) cam.vel.set(0, 0, 0);
  try { localStorage.setItem('cx.camsnap', cam.snap ? '1' : '0'); } catch (err) {}
  camHint(true, t(cam.snap ? 'cam.snap.on' : 'cam.snap.off'));
  Sfx.swap();
});

/* Q / E while looking through a placed camera: the previous / next one
   (Jack: "i should be able to switch with qe when i enter it") */
function camSwitch(dir){
  if (cam.mode !== 'fixed' || !cam.fixed || camList.length < 2) return;
  const cur = cam.fixed;
  cur.yaw = cam.ty; cur.pitch = cam.tp; cur.g.visible = true;       // it keeps looking where you left it
  const nx = camList[(camList.indexOf(cur) + dir + camList.length) % camList.length];
  cam.fixed = nx; nx.g.visible = false;
  cam.pos.copy(nx.eye); cam.vel.set(0, 0, 0);
  cam.yaw = cam.ty = nx.yaw; cam.pitch = cam.tp = nx.pitch; cam.roll = 0;
  cam.fov = cam.tfov = CAM.fov;
  camHint(true);
  Sfx.swap();
}
addEventListener('keydown', e => {
  if ((e.code !== 'KeyQ' && e.code !== 'KeyE') || e.repeat || cam.mode !== 'fixed' || paused || (typeof typingInField === 'function' && typingInField(e.target))) return;
  camSwitch(e.code === 'KeyE' ? 1 : -1);
});

/* ---------- the key hint (the only thing on screen, for a few seconds) ---------- */
function camHint(on, msg){
  let el = document.getElementById('camHint');
  if (!el){ el = document.createElement('div'); el.id = 'camHint'; document.body.appendChild(el); }
  clearTimeout(cam.hintT);
  if (!on){ el.className = ''; return; }
  el.innerHTML = msg || (cam.mode === 'fixed' ? t('cam.fixhint').replace('{n}', camList.indexOf(cam.fixed) + 1).replace('{m}', camList.length)
                                             : t('cam.hint') + ' &nbsp;·&nbsp; ' + t(cam.snap ? 'cam.snap.on' : 'cam.snap.off'));
  el.className = 'on';
  cam.hintT = setTimeout(() => el.classList.add('fade'), CAM.hintMs);
}

/* =================== G: PLACED CAMERAS (2026-12-05) ===================
   Jack: "his g allow me to place a camera, and the quality of the camera is
   just like the drone", placed up to 10m away, and "you need to have your
   crosshair aimed at it to press g to view again". So G does one of two
   things: aimed at one of your cameras (any distance, nothing in between)
   it looks through it; otherwise it sticks a new one on the wall, floor or
   ceiling you aim at, within CAMP.range. Up to CAMP.max; a new one past
   that takes the oldest away. Looking through one is the bot's view without
   the flying: the mouse turns it, the wheel zooms, G (or X) comes back.
   Range only, like the rest of his kit. */
const CAMP = { range: 10, max: 3, aimR: 0.35, viewRange: 120, off: 0.06, hitR: 0.11 };
const camList = [];
const _cpR = new THREE.Raycaster(), _cpO = new THREE.Vector3(), _cpD = new THREE.Vector3(), _cpQ = new THREE.Quaternion(), _cpM = new THREE.Matrix4();
function camViewRay(){
  _cpO.copy(camera.position);
  _cpD.set(0, 0, -1).applyEuler(_camE.set(me.pitch, me.yaw, 0));
}
/* the nearest of your cameras the crosshair is on, with no wall before it */
function camAimed(){
  camViewRay();
  let best = null, bt = Infinity;
  for (const c of camList){
    const v = c.pos.clone().sub(_cpO), tt = v.dot(_cpD);
    if (tt <= 0 || tt > CAMP.viewRange) continue;
    const miss = v.addScaledVector(_cpD, -tt).length();
    if (miss > CAMP.aimR + tt * 0.004 || tt >= bt) continue;      // a little wider far off, so a small thing stays aimable
    best = c; bt = tt;
  }
  if (!best) return null;
  _cpR.set(_cpO, _cpD); _cpR.far = bt - 0.3;
  if (_cpR.intersectObjects(wallMeshes, false).length) return null;   // a wall in the way
  return best;
}
function camPlaceKey(){
  if (gameState !== 'playing' || !me.alive || paused) return;
  if (gameMode === 'mp'){ toast(t('cam.rangeonly')); Sfx.empty(); return; }
  if (cam.on){ if (cam.mode === 'fixed') camBotEnd(); return; }     // G again: back to your body
  const aimed = camAimed();
  if (aimed){ camBotStart(aimed); return; }
  /* place: the first surface within 10m (the floor counts) */
  camViewRay();
  _cpR.set(_cpO, _cpD); _cpR.far = CAMP.range;
  const hit = _cpR.intersectObjects(wallMeshes, false)[0];
  let p = null, n = null, dist = CAMP.range;
  if (hit){ p = hit.point.clone(); dist = hit.distance; n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : _cpD.clone().negate(); }
  if (_cpD.y < -1e-4){ const tt = -_cpO.y / _cpD.y; if (tt < dist){ p = _cpO.clone().addScaledVector(_cpD, tt); n = new THREE.Vector3(0, 1, 0); } }
  if (!p){ toast(t('camp.far')); Sfx.empty(); return; }
  if (n.dot(_cpD) > 0) n.negate();                               // face the side you stand on
  camAdd(p, n);
}
function camAdd(p, n){
  if (camList.length >= CAMP.max){ const old = camList.shift(); scene.remove(old.g); }
  const g = makeCamMesh();
  g.position.copy(p).addScaledVector(n, 0.005);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);   // the mount's foot on the surface
  scene.add(g);
  /* it starts looking out from where it stands: the way you faced, turned
     away from the wall it is on, level */
  let yaw = me.yaw + Math.PI, pitch = 0;                          // back toward you
  if (n.y > 0.6) yaw = me.yaw;                                    // on the floor: the way you were looking
  else if (n.y < -0.6){ yaw = me.yaw; pitch = -0.5; }             // on a ceiling: down into the room
  else yaw = Math.atan2(-n.x, -n.z);                              // on a wall: straight out of it (a yaw looks along (-sin, -cos))
  const c = { g, pos: p.clone(), eye: p.clone().addScaledVector(n, 0.16), yaw, pitch, n: n.clone() };
  camList.push(c);
  camAimHead(c, yaw, pitch);
  Sfx.swap();
}
function camClearAll(){ for (const c of camList) scene.remove(c.g); camList.length = 0; }
/* A camera can be shot off its mount (Jack: "the camera should also be able
   to be destroyed"). Nothing about firing changes: every shot already draws
   a tracer down its own line, stopped at the first wall, so the tracer is
   read here and a camera that line passes through (CAMP.hitR) breaks. */
function camShotLine(o, dir, len){
  if (!camList.length || gameMode === 'mp') return;
  let best = -1, bt = Infinity;
  for (let i = 0; i < camList.length; i++){
    const c = camList[i];
    _cvTmp.copy(c.pos).addScaledVector(c.n, 0.06).sub(o);         // the camera body's middle
    const tt = _cvTmp.dot(dir);
    if (tt <= 0 || tt > len + 0.25 || tt >= bt) continue;
    if (_cvTmp.addScaledVector(dir, -tt).length() > CAMP.hitR) continue;
    best = i; bt = tt;
  }
  if (best >= 0) camBreak(best);
}
function camBreak(i){
  const c = camList[i];
  if (cam.fixed === c) camBotEnd();
  camList.splice(i, 1);
  scene.remove(c.g);
  camDebris(c.pos.clone().addScaledVector(c.n, 0.06), c.n);
  if (typeof hitmark === 'function') hitmark('torso');
  Sfx.hit();
  if (cam.mode === 'fixed') camHint(true);
}
{ const _addTracer = addTracer;
  addTracer = function(o, dir, len, from){
    const r = _addTracer(o, dir, len, from);
    if (myAgent === 'camehra') camShotLine(o, dir, len);
    return r; }; }
/* the break: a flash and a handful of pieces that fall and fade */
const camBits = [];
function camDebris(p, n){
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 1, depthWrite: false }));
  flash.position.copy(p); scene.add(flash);
  camBits.push({ m: flash, v: null, life: 0.12, t: 0, flash: true });
  for (let k = 0; k < 9; k++){
    const big = k < 3;
    const m = new THREE.Mesh(new THREE.BoxGeometry(big ? 0.035 : 0.018, big ? 0.025 : 0.012, big ? 0.03 : 0.016),
      k === 3 ? CAM_MATS.glass : k === 4 ? CAM_MATS.metal : CAM_MATS.body);
    m.position.copy(p);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    const v = n.clone().multiplyScalar(1.2 + Math.random() * 1.6)
      .add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(2.2));
    scene.add(m);
    camBits.push({ m, v, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18), life: 1.4 + Math.random() * 0.6, t: 0 });
  }
}
function camBitsFrame(dt){
  for (let i = camBits.length - 1; i >= 0; i--){
    const b = camBits[i]; b.t += dt;
    if (b.flash){ const k = b.t / b.life; b.m.scale.setScalar(1 + k * 2.5); b.m.material.opacity = Math.max(0, 1 - k); }
    else {
      b.v.y -= 9.8 * dt;
      b.m.position.addScaledVector(b.v, dt);
      if (b.m.position.y < 0.01){ b.m.position.y = 0.01; b.v.multiplyScalar(0.35); b.v.y = Math.abs(b.v.y) * 0.3; b.spin.multiplyScalar(0.5); }
      b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt; b.m.rotation.z += b.spin.z * dt;
    }
    if (b.t >= b.life){
      scene.remove(b.m); b.m.geometry.dispose(); if (b.flash) b.m.material.dispose();
      camBits.splice(i, 1);
    }
  }
}
/* the head turns to look where its view looks (world yaw/pitch into the mount's frame) */
function camAimHead(c, yaw, pitch){
  const head = c.g.userData.head; if (!head) return;
  _cpQ.setFromEuler(_camE.set(pitch, yaw, 0));                     // the view, in the world
  c.g.updateMatrixWorld();
  head.quaternion.copy(c.g.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(_cpQ));
}
/* A small action camera on a ball mount: a base plate, a stalk, the body
   (dark grey, ribbed grip), a lens looking along -Z, a hood, a REC light
   that blinks. About 9cm. */
let CAM_MATS = null;
function makeCamMesh(){
  if (!CAM_MATS) CAM_MATS = {
    body: new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.3, roughness: 0.5 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8d939a, metalness: 0.85, roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.9, roughness: 0.05 }),
    rec: new THREE.MeshBasicMaterial({ color: 0xff2a20 }),
  };
  const M = CAM_MATS, g = new THREE.Group();
  const add = (parent, geo, m, x, y, z, rx) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; parent.add(o); return o; };
  add(g, new THREE.CylinderGeometry(0.035, 0.04, 0.01, 16), M.metal, 0, 0.005, 0);          // the base plate
  add(g, new THREE.CylinderGeometry(0.008, 0.01, 0.08, 8), M.metal, 0, 0.05, 0);            // the stalk
  add(g, new THREE.SphereGeometry(0.014, 10, 8), M.metal, 0, 0.095, 0);                     // the ball joint
  const head = new THREE.Group(); head.position.set(0, 0.16, 0); g.add(head);
  add(head, new THREE.BoxGeometry(0.07, 0.05, 0.05), M.body, 0, 0, 0.005);
  for (let i = 0; i < 4; i++) add(head, new THREE.BoxGeometry(0.072, 0.004, 0.04), M.metal, 0, -0.018 + i * 0.012, 0.005);   // grip ribs
  add(head, new THREE.CylinderGeometry(0.019, 0.021, 0.024, 16), M.body, 0.012, 0, -0.03, Math.PI / 2);   // the lens barrel
  add(head, new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16), M.metal, 0.012, 0, -0.041, Math.PI / 2);
  add(head, new THREE.CylinderGeometry(0.014, 0.014, 0.003, 16), M.glass, 0.012, 0, -0.045, Math.PI / 2);
  const rec = add(head, new THREE.SphereGeometry(0.005, 8, 6), M.rec, -0.024, 0.016, -0.021);
  /* the stalk reaches the head from below: keep the head's centre over it */
  head.position.y = 0.12;
  g.userData = { head, rec };
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/* =================== V: ZOOM, HOLD TO TELEPORT (2026-12-05) ===================
   Jack: "his v ability just allow him to zoom in and hold to teleport
   there", the marker "small but clear". Press V: the view zooms CAMV.zoom x
   and a small marker shows where you would land (TxF's landing rules,
   teleAimPoint, which never puts you inside anything). Keep holding and the
   ring round it fills; full at CAMV.holdMs and you are there. Let go early:
   it was only a zoom. Then CAMV.cdMs before the next teleport (the zoom
   itself is always yours). Range only. */
const CAMV = { zoom: 3, tapMs: 220, holdMs: 1000, cdMs: 8000, rate: 10, markPx: 11 };
const camv = { held: false, t0: 0, readyAt: 0, k: 1, mark: null, ok: false, zoomOn: false, shown: false };
function camVZoom(){ return camv.k; }
function camTeleKey(down){
  if (down){
    if (gameState !== 'playing' || !me.alive || paused || cam.on) return;
    if (gameMode === 'mp'){ toast(t('cam.rangeonly')); Sfx.empty(); return; }
    camv.held = true; camv.t0 = performance.now(); camv.shown = false;   // the marker waits until it is a HOLD
  } else camTeleOff();
}
function camTeleOff(){ camv.held = false; camv.shown = false; if (camv.mark) scene.remove(camv.mark); }
/* let go: a short press (under CAMV.tapMs) was a TAP and turns the zoom on
   or off; a longer one was a teleport hold, let go too early */
addEventListener('keyup', e => {
  if (e.code !== 'KeyV' || !camv.held) return;
  const tap = !camv.shown;                                            // it never became a hold
  camTeleOff();
  if (tap){ camv.zoomOn = !camv.zoomOn; Sfx.swap(); }
});
const camTeleFree = () => training('noCooldown');
/* A small, clear marker: a white ring with a dark edge, a red dot in the
   middle, and a thin ring that fills as you hold. Drawn over everything and
   kept the same size on screen whatever the distance. */
function makeTeleMarkSmall(){
  const g = new THREE.Group();
  const mk = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const edge = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.45, 40), mk(0x000000, 0.55));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.42, 40), mk(0xffffff, 0.95));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), mk(0xff3b30, 1));
  const fillM = mk(0xff3b30, 0.95);
  const fill = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.55, 40, 1, Math.PI / 2, 0.001), fillM);
  for (const o of [edge, ring, dot, fill]){ o.renderOrder = 970; o.frustumCulled = false; g.add(o); }
  g.userData = { ring, dot, fill, ringM: ring.material, dotM: dot.material };
  return g;
}
const _cvTmp = new THREE.Vector3();
function camTeleFrame(dt, now){
  if (myAgent !== 'camehra' || gameMode === 'mp' || !me.alive || gameState !== 'playing' || cam.on) camv.zoomOn = false;
  const want = camv.zoomOn ? CAMV.zoom : 1;
  camv.k += (want - camv.k) * (1 - Math.exp(-CAMV.rate * dt));
  if (Math.abs(camv.k - want) < 0.002) camv.k = want;
  camBitsFrame(dt);
  if (!camv.held) return;
  if (!camv.shown){                                                   // still a tap?
    if (now - camv.t0 < CAMV.tapMs) return;                            // camv.t0: when V went down
    camv.shown = true; camv.t0 = now;                                  // a hold: the marker comes up and the fill starts
    if (!camv.mark) camv.mark = makeTeleMarkSmall();
    scene.add(camv.mark);
  }
  const a = teleAimPoint(), ready = now >= camv.readyAt || camTeleFree();
  camv.ok = a.ok && ready;
  const m = camv.mark, U = m.userData;
  /* the marker sits where the crosshair meets the world (a wall, a floor,
     or the air at full range), which is what a zoomed eye sees; the landing
     itself is TxF's rule for that aim, right under or in front of it */
  camViewRay();
  _cpR.set(_cpO, _cpD); _cpR.far = TXF.tele.range;
  const hit = _cpR.intersectObjects(wallMeshes, false)[0];
  let aimD = hit ? hit.distance : TXF.tele.range;
  if (_cpD.y < -1e-4) aimD = Math.min(aimD, -_cpO.y / _cpD.y);
  m.position.copy(_cpO).addScaledVector(_cpD, Math.max(0.5, aimD - 0.05));
  m.quaternion.copy(camera.quaternion);                               // it faces you
  const d = camera.position.distanceTo(m.position);
  /* the same size on screen at any distance or zoom: the white ring's
     radius (0.42 in the mesh) is CAMV.markPx pixels */
  const worldR = d * Math.tan(camera.fov * Math.PI / 360) * CAMV.markPx / (innerHeight / 2);
  m.scale.setScalar(Math.max(0.001, worldR / 0.42));
  U.ringM.color.setHex(camv.ok ? 0xffffff : 0x8a8a8a);
  U.dotM.color.setHex(camv.ok ? 0xff3b30 : 0x6a6a6a);
  const p = camv.ok ? Math.min(1, (now - camv.t0) / CAMV.holdMs) : 0;
  if (!camv.ok) camv.t0 = now;                                        // nothing counts while it cannot go
  U.fill.geometry.dispose();
  U.fill.geometry = new THREE.RingGeometry(0.47, 0.55, 40, 1, Math.PI / 2, -Math.max(0.001, p * Math.PI * 2));
  if (p >= 1){
    const from = { x: me.x, y: me.feetY, z: me.z };
    teleportMe(a.feet);
    onTeleFx({ id: 'me', a: from, b: { x: a.feet.x, y: a.feet.y, z: a.feet.z } });
    if (!camTeleFree()) camv.readyAt = now + CAMV.cdMs;
    camTeleOff();
  }
}

/* ---------- every frame in play (from camBotCamera) ---------- */
function camehraFrame(dt){
  const now = performance.now();
  const mine = myAgent === 'camehra';
  if (!mine || !me.alive || gameState !== 'playing' || gameMode === 'mp'){
    if (camv.held) camTeleOff();
    if (mine && !me.alive) txf.flying = false;
  }
  camTeleFrame(dt, now);
  /* the REC lights blink */
  const on = (now % 1000) < 500;
  for (const c of camList) if (c.g.userData.rec) c.g.userData.rec.visible = on;
}
/* a new range or a match: the cameras do not follow you there */
function camehraReset(){ camBotEnd(); camTeleOff(); camv.k = 1; camv.zoomOn = false; camv.readyAt = 0; camClearAll(); txf.flying = false; }

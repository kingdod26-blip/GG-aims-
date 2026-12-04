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
function camBotStart(){
  if (gameState !== 'playing' || !me.alive || paused) return;
  if (gameMode === 'mp'){ toast(t('cam.rangeonly')); Sfx.empty(); return; }
  cam.on = true;
  cam.pos.copy(camera.position); cam.vel.set(0, 0, 0);       // it lifts off from your eyes
  cam.yaw = cam.ty = me.yaw; cam.pitch = cam.tp = me.pitch; cam.roll = 0;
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
  document.body.classList.remove('cambot');
  camHint(false);
  applySettings();                                           // your own graphics settings, exactly as saved
  Sfx.swap();
}
/* X (and only X) - through useAgentKey like every instant ability */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){ if (k === 'cambot') return cam.on ? camBotEnd() : camBotStart(); return _useAgentKey(k); }; }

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
  if (!cam.on) return false;
  if (myAgent !== 'camehra' || !me.alive || gameState !== 'playing' || gameMode === 'mp'){ camBotEnd(); return false; }
  if (!paused) camStep(dt);
  camera.position.copy(cam.pos);
  camera.rotation.order = 'YXZ'; camera.rotation.set(cam.pitch, cam.yaw, cam.roll);
  camQualityFrame(dt);
  return true;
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
  if (e.code !== 'KeyT' || e.repeat || !cam.on || paused || (typeof typingInField === 'function' && typingInField(e.target))) return;
  cam.snap = !cam.snap;
  if (cam.snap) cam.vel.set(0, 0, 0);
  try { localStorage.setItem('cx.camsnap', cam.snap ? '1' : '0'); } catch (err) {}
  camHint(true, t(cam.snap ? 'cam.snap.on' : 'cam.snap.off'));
  Sfx.swap();
});

/* ---------- the key hint (the only thing on screen, for a few seconds) ---------- */
function camHint(on, msg){
  let el = document.getElementById('camHint');
  if (!el){ el = document.createElement('div'); el.id = 'camHint'; document.body.appendChild(el); }
  clearTimeout(cam.hintT);
  if (!on){ el.className = ''; return; }
  el.innerHTML = msg || (t('cam.hint') + ' &nbsp;·&nbsp; ' + t(cam.snap ? 'cam.snap.on' : 'cam.snap.off'));
  el.className = 'on';
  cam.hintT = setTimeout(() => el.classList.add('fade'), CAM.hintMs);
}

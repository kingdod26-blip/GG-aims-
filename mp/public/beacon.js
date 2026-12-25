/* =============================================================
   Elite Force — beacon.js  (unnumbered: after aircharge.js, before statue.js)

   信标 (BEACON), Jack's design (2026-11-28; PLAN-characters.md section 5;
   built 2026-12-06). G.T.I.'s spy, lent to 银翼, undercover as a Haavk
   engineer at the Power Station. His look is drawn.js OP_LOOKS.beacon; his
   numbers are robots.js BEACON, shared with the server.

   - Passive, THE SLIDE (D-Wolf style): C while sprinting. input.js
     startSlide and loop.js run it (slideOn(), BEACON.slide): sprint +25%,
     about 5m, the speed fades with no hard stop, the gun is up at once,
     Space during it (or just after) keeps the speed in the air, longer
     downhill. ~1s between slides.
   - V, THE GRAPPLING HOOK from the wrist launcher, 2 charges, 12s each,
     30m. On an enemy: pulled toward you and staggered 0.5s (no shooting).
     On anything else: HOLD V to hang on the rope and swing: the rope keeps
     its length, W/S swing you on and back, holding A or D circles the hook,
     and only HOLDING RIGHT-CLICK reels you in (Space on the ground jumps, with
     a jumpSpeed push toward the hook; up to 4s); let go to fly off with your speed.
     No aiming on the rope. A miss costs nothing.
   - G, THE STUN BOMB: thrown, 1.5s fuse, 6m, walls block it, 30 damage;
     2.5s of daze for everyone caught, him too: half speed, no sprint, jump
     or abilities, a blurred shaky aim, ringing ears. 1 charge, 25s.
   - X, THE BEACON: X plants it at your feet. Tap X to go back to it (5s
     between), hold X to take it back. It stays after a teleport. It does
     not save you: it goes when you die. 60 HP, enemies can shoot it, and
     it breaks if you go more than 40m from it; then X plants a new one.

   In a match the server owns the charges, the hook's reach, the pull, the
   bomb, the daze and the beacon (a robot: robots.js stepBeacon). The slide
   and the swing are your own movement (the server bounds their speed).
   On the range it all runs here; the targets are hurt by the bomb and
   marked by the hook, never moved (the bots are left alone).
   ============================================================= */
const BC_ME = () => typeof myAgent !== 'undefined' && myAgent === 'kage';   // the kit is 影 KAGE's now (Jack, 2026-12-07: swapped with 信标's planned one)
const BC_AMBER = 0xffa23a, BC_CABLE = 0x23262b;
const bc = {
  hookQ: [], stunQ: [],               // when each spent charge comes back (performance.now ms)
  recallAt: 0,                        // the next teleport may go at
  swing: null,                        // on the rope: { a: anchor, len, t }
  ropes: new Map(),                   // id ('me' or a player) -> rope being drawn
  dazeUntil: 0, dazeMs: 1, staggerUntil: 0,
  pull: null,                         // a match: being pulled by an enemy's hook (a forced move, slid)
  xDownAt: 0, xHeld: false,           // X: tap to go back, hold to take it back
  bombs: [],                          // the range's stun bombs in flight
  fx: [],                             // flashes, rings and columns fading out
  ropeFlagUntil: 0,
};
const bcFree = () => typeof training === 'function' && training('noCooldown');
function bcDazed(){ return performance.now() < bc.dazeUntil; }
function bcSwinging(){ return !!bc.swing; }
function bcRopeFlag(){ return !!bc.swing || performance.now() < bc.ropeFlagUntil; }
function bcHave(q, n, now){ for (let i = q.length - 1; i >= 0; i--) if (q[i] <= now) q.splice(i, 1); return n - q.length; }
/* my beacon, as drawn (silvars.js robotGfx: the range's and the match's alike) */
function bcMine(){ for (const r of robotGfx.values()) if (r.kind === 'b' && (r.owner === 'me' || r.owner === myId)) return r; return null; }
function bcReset(){
  bcSwingEnd(false);
  for (const id of [...bc.ropes.keys()]) bcRopeDrop(id);
  for (const b of bc.bombs) scene.remove(b.mesh); bc.bombs.length = 0;
  for (const f of bc.fx) scene.remove(f.g); bc.fx.length = 0;
  bc.hookQ = []; bc.stunQ = []; bc.recallAt = 0; bc.dazeUntil = 0; bc.staggerUntil = 0; bc.pull = null; bc.xHeld = false; bc.uses = 0; bc.plantAt = 0; bc.wasOut = false;
  for (let i = localRobots.length - 1; i >= 0; i--) if (localRobots[i].kind === 'beacon') localRobots.splice(i, 1);
  bcBlur(0); bcLabel(null);
}

/* ---------- the keys (through useAgentKey, like every instant ability) ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'bhook') return bcHookKey();
    if (k === 'bstun') return bcStunKey();
    if (k === 'beacon') return bcXDown();
    return _useAgentKey(k); }; }
/* the right button, held: the rope's reel (bcSwingStep) */
addEventListener('mousedown', e => { if (e.button === 2) bc.rmb = true; });
addEventListener('mouseup', e => { if (e.button === 2) bc.rmb = false; });
addEventListener('blur', () => { bc.rmb = false; });
addEventListener('keyup', e => {
  if (!BC_ME()) return;
  if (e.code === 'KeyV' && bc.swing && !bc.swing.recall) bcSwingEnd(true);
  if (e.code === 'KeyX' && bc.xHeld) bcXUp();
});
const bcLive = () => gameMode !== 'mp' || !matchState || matchState.phase === 'live';   // the server takes his keys in a live round only
const bcReady = () => gameState === 'playing' && me.alive && !paused && !bcDazed() && bcLive() && !(typeof airShocked === 'function' && airShocked());

/* ================= V: THE GRAPPLING HOOK ================= */
const _bcRay = new THREE.Raycaster(), _bcV = new THREE.Vector3(), _bcW = new THREE.Vector3();
function bcAim(){ return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ')); }
/* the first thing the aim meets within the hook's reach: a body (an enemy
   in a match, a target on the range) or a surface; null for nothing */
function bcHookTrace(){
  const o = camera.position.clone(), d = bcAim(), R = BEACON.hook.range;
  let best = null;
  const body = (x, y0, h, z, r, who) => {          // a body as a column of spheres
    for (let y = y0 + 0.3; y <= y0 + h - 0.15; y += 0.3){
      const lx = x - o.x, ly = y - o.y, lz = z - o.z, tca = lx * d.x + ly * d.y + lz * d.z;
      const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
      if (tca <= 0 || d2 > r * r) continue;
      const t = tca - Math.sqrt(r * r - d2);
      if (t < R && (!best || t < best.t)) best = { t, who, at: o.clone().addScaledVector(d, t) };
    }
  };
  if (gameMode === 'mp'){ for (const ot of others.values()) if (ot.alive && ot.mesh.visible && !(typeof isMate === 'function' && isMate(ot))){
    const p = ot.mesh.position; body(p.x, p.y, [1.8, 1.15, 0.7][ot.tst | 0] || 1.8, p.z, 0.42, ot); } }
  else for (const b of localBots) if (b.alive) body(b.x, botY(b), 1.8 * botS(b), b.z, 0.42 * botS(b), b);
  _bcRay.set(o, d); _bcRay.far = R;
  const w = _bcRay.intersectObjects(wallMeshes, false)[0];
  let wt = w ? w.distance : Infinity;
  if (d.y < -1e-4){ const tf = -o.y / d.y; if (tf < wt && tf < R) wt = tf; }
  /* a ceiling: the face it hit looks down (2026-12-07, for "no drop at all") */
  const ceil = !!(w && wt === w.distance && w.face && w.face.normal.clone().transformDirection(w.object.matrixWorld).y < -0.7);
  if (wt < Infinity && (!best || wt < best.t)) return { t: wt, surf: true, ceil, at: o.clone().addScaledVector(d, wt) };
  return best;
}
function bcHookKey(){
  if (!bcReady()) { if (bcDazed()) Sfx.empty(); return; }
  const now = performance.now(), H = BEACON.hook;
  if (bcHave(bc.hookQ, H.charges, now) <= 0 && !bcFree()){ Sfx.empty(); return; }
  if (bc.swing) bcSwingEnd(true);
  const hit = bcHookTrace();
  Sfx.hookFire();
  if (!hit){                                         // a miss: the line goes out and comes back, nothing spent
    bcRopeShoot('me', camera.position.clone().addScaledVector(bcAim(), H.range), { miss: true });
    return;
  }
  if (!bcFree()) bc.hookQ.push(now + H.cdMs);
  if (hit.surf){
    bcRopeShoot('me', hit.at, { swing: true });
    /* MOMENTUM (Jack, 2026-12-07: "sliding and using the v should make me pull
       faster, basically similar to blast, the momentum builds up"): the speed
       you hook with (a slide's 20 m/s, a fall, a swing) is kept by the swing,
       easing back to its own cap (then, the same day: the pull itself only
       shortens the rope and adds no speed). The slide ends: the rope has you now. */
    bc.swing = { a: hit.at.clone(), len: Math.max(1.5, hit.at.distanceTo(bcBodyPoint())), t: 0, carry: Math.hypot(me.hv.x, me.hv.z, me.vy), ceil: !!hit.ceil };
    if (typeof slideT !== 'undefined') slideT = 0;
    if (me.onGround) me.vy = Math.max(me.vy, 5.5);    // the yank takes you off your feet
    me.onGround = false; aiming = false;
    if (gameMode === 'mp' && socket) socket.emit('bhook', { x: hit.at.x, y: hit.at.y, z: hit.at.z });
    return;
  }
  /* a body: in a match the server pulls and staggers them; on the range a
     target is only marked (the bots are left alone) */
  bcRopeShoot('me', hit.at, { body: hit.who });
  if (gameMode === 'mp'){ if (socket) socket.emit('bhook', { id: hit.who.id }); }
  else { hitmark('torso'); Sfx.hookHit(null, true); }
}
/* the point the rope pulls on: his chest */
function bcBodyPoint(){ return new THREE.Vector3(me.x, me.feetY + 1.25, me.z); }

/* ---------- on the rope: a pendulum (loop.js movePlayer hands over) ---------- */
function bcSwingStep(dt){
  const S = bc.swing, H = BEACON.hook;
  if (!me.alive || gameState !== 'playing' || bcDazed() || (typeof airShocked === 'function' && airShocked())){ bcSwingEnd(false); return; }
  S.t += dt;
  if (S.t * 1000 >= H.swingMs){ bcSwingEnd(true); return; }
  const near = S.recall ? 0.45 : H.near;              // the recall goes all the way to the beacon
  aiming = false;                                    // hip fire only on the rope
  me.stance = 'stand';
  const v = _bcV.set(me.hv.x, me.vy, me.hv.z);
  /* THE RECALL: a straight hard pull to the beacon (Jack: "pull you back
     not teleport"); drift across the line dies away, gravity at a quarter */
  const P0 = bcBodyPoint(), to = _bcW.copy(S.a).sub(P0), d = to.length();
  if (S.recall){                                     // there, or stuck against something on the way: stop
    if (d <= near){ bcSwingEnd(false); me.hv.multiplyScalar(0.25); me.vy = Math.min(me.vy, 0); if (typeof landV !== 'undefined') landV -= 1.5; return; }
    S.stuck = (S.lastD !== undefined && S.lastD - d < 0.03) ? (S.stuck || 0) + dt : 0; S.lastD = d;
    if (S.stuck > 0.4){ bcSwingEnd(false); return; }
  }
  let P;
  /* RIGHT-CLICK: STRAIGHT TO THE HOOK (Jack, 2026-12-07: "when pulling just
     go in one direction i dont want to get pulled down, directly pulled to the
     point of v"): the recall's straight pull, with no gravity at all - drift
     across the line dies away. Let go and you swing from where you are. */
  /* BACK (Jack, 2026-12-07: "you might have missed out the direct right click
     pull", then "Yes, bring it back"): right-click with NO movement key held
     is the straight pull again - no gravity, drift across the line dies fast,
     right to the hook. Hold any of W/A/S/D and it is the plain swing (no
     pull). (In between it was a reel inside the swing; that is gone.) */
  const straight = !S.recall && bc.rmb && !(keys['KeyW'] || keys['KeyA'] || keys['KeyS'] || keys['KeyD']);
  if (straight) S.len = Math.max(near, d);
  /* SLIDE MOMENTUM INTO THE PULL (Jack, 2026-12-07, "Yes, bring both back"):
     the straight pull runs at pullSpeed (17) - unless you hooked carrying more
     (a slide's 20 m/s): then it starts at that speed + carryAdd and builds by
     buildAcc while you hold, up to fastMax (26). A standing pull stays 17. */
  let ps = H.pullSpeed;
  if (straight){
    if (!S.ps) S.ps = Math.max(H.pullSpeed, Math.min(H.fastMax, (S.carry || 0) + H.carryAdd));
    else if (S.ps > H.pullSpeed) S.ps = Math.min(H.fastMax, S.ps + H.buildAcc * dt);
    S.carry = 0; ps = S.ps;
    S.fast = Math.max(S.fast || H.maxSpeed, ps + 0.5);
  } else if (!S.recall && S.ps){ S.carry = S.ps; S.ps = 0; }    // let go of right-click: the built speed waits for the next press
  if (S.recall || straight){
  if (d > near){
    to.divideScalar(d);
    if (S.recall) v.y -= GRAV * H.pullGrav * dt;     // the recall sags a little; the right-click pull none
    const along = v.dot(to);
    const across = v.clone().addScaledVector(to, -along).multiplyScalar(Math.exp(-(straight ? H.pullDamp * 4 : H.pullDamp) * dt));   // the right-click pull kills sideways and falling drift fast: one direction, to the hook
    v.copy(across).addScaledVector(to, along + Math.max(0, Math.min(ps - along, H.pullAcc * dt)));
    const fwd = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)), rgt = new THREE.Vector3(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
    const mv = new THREE.Vector3();
    if (keys['KeyW']) mv.add(fwd); if (keys['KeyS']) mv.sub(fwd); if (keys['KeyD']) mv.add(rgt); if (keys['KeyA']) mv.sub(rgt);
    if (mv.lengthSq() > 0) v.addScaledVector(mv.normalize(), H.steer * dt);
    if (v.dot(to) * dt > d - near) v.addScaledVector(to, (d - near) / dt - v.dot(to));   // never past the hook
    if (!S.reelAt || performance.now() - S.reelAt > 110){ S.reelAt = performance.now(); Sfx.reel(); }
  } else v.set(0, 0, 0);                             // at the hook: hang there
  P = P0.clone().addScaledVector(v, dt);
  } else {
    /* THE SWING WITH A PULL (Jack, 2026-12-06: "pull hard and consistent
       throughout", then "the v should still swing also"): the line reels in
       at a steady `reel` speed while right-click is held (2026-12-07), and the rope is a
       pendulum - full gravity, and whatever carries you round the hook is
       kept - so you are hauled in AND swing round it. WASD steers a little.
       Once it is short (`near`) you swing on the short line. */
    /* HOOKED ON A CEILING (Jack, 2026-12-07: "if the v is shot on the ceiling,
       the top, no drop at all"; chose: hold your height): no gravity, and any
       rise or fall dies away, so you stay at the height you hooked from; WASD
       still move you round under it, right-click still draws you up the rope. */
    if (S.ceil) v.y *= Math.exp(-6 * dt);
    else v.y -= GRAV * dt;                           // the swing's gravity, pulling in or not (2026-12-07)
    /* Space on the ground (Jack, 2026-12-07: "i should be able to jump and
       it should help me increase the pull by a bit"): a normal jump, and
       you come in along the rope at `jumpSpeed` (16 m/s) - you push off the
       way the line is already hauling you. In the air it does nothing. */
    if (jumpPressed){
      jumpPressed = false;
      if (me.onGround && d > near){
        v.y = Math.max(v.y, JUMP_V);
        const u = to.clone().divideScalar(d);         // above the reel's own speed, or the rope just takes it back
        v.addScaledVector(u, Math.max(0, H.jumpSpeed - v.dot(u)));   // 16 m/s along the rope (back to its first strength, 2026-12-07)
        me.onGround = false; me.jumped = true; me.jumpsUsed = 1;
        Sfx.step(false);
      }
    }
    const fwd = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)), rgt = new THREE.Vector3(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
    const mv = new THREE.Vector3();
    /* CIRCLING THE HOOK (Jack, 2026-12-07: "when i hook on the wall i can
       swing a circle around it"): hold A or D and you go round the hook at
       `orbit` speed, holding your height (gravity is cancelled while you
       circle), A to your left, D to your right. The way round is fixed when
       you press the key, so it does not flip as you come round the far side
       of the hook. W/S still swing you on and back. */
    const side = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
    const rx = P0.x - S.a.x, rz = P0.z - S.a.z, rh = Math.hypot(rx, rz);
    if (side && rh > 0.6){
      if (S.orbitKey !== side){                       // which way round: the tangent nearest your left / right now
        S.orbitKey = side;
        S.orbitSgn = ((rz * rgt.x - rx * rgt.z) * side >= 0) ? 1 : -1;
      }
      const tx = S.orbitSgn * rz / rh, tz = -S.orbitSgn * rx / rh;
      const vt = v.x * tx + v.z * tz, dv = Math.max(-H.orbitAcc * dt, Math.min(H.orbitAcc * dt, H.orbit - vt));
      v.x += tx * dv; v.z += tz * dv;
      v.y = (v.y + (S.ceil ? 0 : GRAV * dt)) * Math.exp(-6 * dt);  // hold your height
    } else {
      S.orbitKey = 0;
      if (keys['KeyD']) mv.add(rgt); if (keys['KeyA']) mv.sub(rgt);
    }
    if (keys['KeyW']) mv.add(fwd); if (keys['KeyS']) mv.sub(fwd);
    /* STEERING THE SWING (Jack, 2026-12-07: "if i press left key, a when
       swinging on the wall i would swing more to the left"): WASD pushes you
       round the hook that way, about 3x the old "a little" (swingSteer). Only
       the part across the rope counts - along it the line has its say. */
    if (mv.lengthSq() > 0){
      mv.normalize();
      if (d > 1e-4){ const u = to.clone().divideScalar(d); mv.addScaledVector(u, -mv.dot(u)); }
      if (S.ceil) mv.y = 0;                           // on a ceiling: steering never takes you down
      v.addScaledVector(mv, H.swingSteer * dt);
    }
    /* MORE SWING, LESS PULL (Jack, 2026-12-07): the rope keeps its length and
       you swing on it, WASD steering (A left, D right, W on, S back); it only
       reels you in toward the hook while SPACE is held. */
    /* RIGHT-CLICK REELS (Jack, 2026-12-07: you cannot aim on the rope, so the
       right button does the pull, not Space): hold it to reel in, let go to swing. */
    S.len = Math.max(near, Math.min(S.len || d, d + 0.01));   // the swing keeps its length
    /* the speed cap: the swing's own, or the speed you hooked with (a slide's
       20 m/s) easing back down to it - you keep the momentum you brought */
    /* STRONGER AND FASTER (Jack, 2026-12-10: "make the swing for kage v
       stronger and faster"): the swing's own cap is swingMax (24, was the
       18 of maxSpeed), under the 26 server.js allows on the rope */
    if (S.fast === undefined) S.fast = Math.max(H.swingMax, Math.min(H.fastMax, S.carry || 0));
    S.fast = Math.max(H.swingMax, S.fast - 4 * dt);
    P = P0.clone().addScaledVector(v, dt);
    const n = P.clone().sub(S.a), dist = n.length();
    if (dist > S.len && dist > 1e-4){
      const dy = P.y - S.a.y, hx = P.x - S.a.x, hz = P.z - S.a.z, hh = Math.hypot(hx, hz);
      if (S.orbitKey && Math.abs(dy) < S.len * 0.98 && hh > 1e-4){   // circling: the rope takes you in, not up - your height stays
        const k = Math.sqrt(S.len * S.len - dy * dy) / hh; P.x = S.a.x + hx * k; P.z = S.a.z + hz * k;
      } else P.copy(S.a).addScaledVector(n.divideScalar(dist), S.len);
      v.copy(P).sub(P0).divideScalar(dt);
    }
    if (!S.reelAt || performance.now() - S.reelAt > 110){ S.reelAt = performance.now(); Sfx.reel(); }
  }
  const cap = S.recall ? H.maxSpeed : Math.min(H.fastMax, S.fast || H.maxSpeed);   // server.js vetMove allows fastMax while he is on the rope
  { const disp = P.clone().sub(P0); if (disp.length() > cap * dt) P.copy(P0).add(disp.setLength(cap * dt)); }   // the move too, not just the speed
  if (v.length() > cap) v.setLength(cap);
  /* move: sideways through the same wall push as walking, up and down against floors and slabs */
  const st = STANCE[me.stance];
  /* moveInSteps only pushes off walls BETWEEN its steps, and a frame's
     move is often one step - so push after it too, or every frame creeps
     into the wall until the push comes out the far side (Jack: "it would
     glitch through the wall"). Speed into a wall is lost: you slide along it. */
  const x0 = me.x, z0 = me.z, wantX = P.x - me.x, wantZ = P.z - me.z;
  moveInSteps(wantX, wantZ, st, false); wallPush(st, false);
  if (dt > 0 && (Math.abs(me.x - x0 - wantX) > 1e-3 || Math.abs(me.z - z0 - wantZ) > 1e-3)){ v.x = (me.x - x0) / dt; v.z = (me.z - z0) / dt; }
  const feet0 = me.feetY;
  let feet = P.y - 1.25, ground = 0;
  for (const c of colliders) if (c.maxy <= Math.max(feet, feet0) + STEP_UP && touches(c, me.x, me.z, FOOT_R)) ground = Math.max(ground, c.maxy);
  for (const c of colliders){                        // head into a slab: stop under it
    if (c.miny < feet0 + st.body - 0.05 || !touches(c, me.x, me.z, me.radius * 0.8)) continue;
    if (feet + st.body > c.miny){ feet = c.miny - st.body; if (v.y > 0) v.y = 0; }
  }
  if (feet <= ground){ feet = ground; if (v.y < 0) v.y = 0; me.onGround = true; me.jumpsUsed = 0; }
  else me.onGround = false;
  me.feetY = feet;
  wallPush(st, false);                               // and again at the new height
  me.hv.set(v.x, 0, v.z); me.vy = v.y;
  me.fallPeak = me.feetY;                            // the fall counts from where you let go
}
function bcSwingEnd(fly){
  if (!bc.swing) return;
  const S0 = bc.swing;
  bc.swing = null;
  bcRopeRetract('me');
  bc.ropeFlagUntil = performance.now() + 200;
  if (fly){                                         // off you go, with your speed
    me.onGround = false; me.jumped = true; me.fallPeak = me.feetY;
    if (me.hv.length() > 4) Sfx.airLaunch && Sfx.airLaunch();
  }
  if (gameMode === 'mp' && socket && !S0.recall) socket.emit('bhookoff');
}

/* ---------- the rope as drawn: a cable from the wrist, a three-pronged hook ---------- */
let BC_MATS = null;
function bcMats(){
  if (BC_MATS) return BC_MATS;
  return (BC_MATS = {
    cable: new THREE.MeshStandardMaterial({ color: BC_CABLE, metalness: 0.7, roughness: 0.45 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8d949c, metalness: 0.9, roughness: 0.28 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x17191c, metalness: 0.4, roughness: 0.55 }),
    amber: new THREE.MeshStandardMaterial({ color: 0x2a1500, emissive: new THREE.Color(BC_AMBER), emissiveIntensity: 1.6, roughness: 0.4 }),
    grey: new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.55, roughness: 0.45 }),
    white: new THREE.MeshStandardMaterial({ color: 0xd8d6cf, metalness: 0.1, roughness: 0.6 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xc7a017, metalness: 0.2, roughness: 0.5 }),
  });
}
function bcHookHead(){
  const M = bcMats(), g = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8), M.steel); shank.rotation.x = Math.PI / 2; g.add(shank);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12), M.steel); eye.position.z = 0.09; g.add(eye);
  for (let i = 0; i < 3; i++){                       // three prongs, curved back
    const a = i / 3 * Math.PI * 2, arm = new THREE.Group(); arm.rotation.z = a; g.add(arm);
    const p = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 10, Math.PI * 0.75), M.steel);
    p.rotation.y = Math.PI / 2; p.position.set(0, 0.045, -0.07); arm.add(p);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 6), M.steel); tip.position.set(0, 0.09, -0.04); tip.rotation.x = -2.2; arm.add(tip);
  }
  return g;
}
function bcRopeMake(){
  const M = bcMats(), g = new THREE.Group();
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 6, 1, true), M.cable); line.frustumCulled = false;
  const head = bcHookHead();
  g.add(line); g.add(head); scene.add(g);
  return { g, line, head };
}
/* where a rope starts: my left wrist (the launcher, low left in view), or another player's */
function bcRopeFrom(id){
  if (id === 'me') return camera.localToWorld(new THREE.Vector3(-0.2, -0.2, -0.32));
  const o = others.get(id); if (!o || !o.mesh) return null;
  return o.mesh.localToWorld(new THREE.Vector3(-0.26, 1.2, 0.18));
}
function bcRopeShoot(id, to, opt){
  bcRopeDrop(id);
  const R = bcRopeMake();
  if (opt && opt.tether) R.head.visible = false;    // the recall: the plain cable to the beacon, no hook, no glow
  bc.ropes.set(id, Object.assign(R, { to: to.clone(), t: 0, out: 0, back: false, opt: opt || {} }));
}
function bcRopeRetract(id){ const r = bc.ropes.get(id); if (r && !r.back){ r.back = true; r.bt = 0; } }
function bcRopeDrop(id){ const r = bc.ropes.get(id); if (!r) return; scene.remove(r.g); r.line.geometry.dispose(); bc.ropes.delete(id); }
const _bcUp = new THREE.Vector3(0, 1, 0), _bcQ = new THREE.Quaternion();
function bcRopesFrame(dt){
  for (const [id, r] of bc.ropes){
    const from = bcRopeFrom(id); if (!from){ bcRopeDrop(id); continue; }
    r.t += dt;
    if (r.opt.body && r.opt.body.mesh && r.opt.body.mesh.position)             // stuck in a body: follow it
      r.to.set(r.opt.body.mesh.position.x, r.opt.body.mesh.position.y + 1.2, r.opt.body.mesh.position.z);
    else if (r.opt.body && r.opt.body.x !== undefined) r.to.set(r.opt.body.x, botY(r.opt.body) + 1.2 * botS(r.opt.body), r.opt.body.z);
    const full = from.distanceTo(r.to);
    if (!r.back){
      r.out = Math.min(full, r.out + 380 * dt);                                  // the line pays out at ~380 m/s
      if (r.out >= full && !r.hit){ r.hit = true;
        if (r.opt.miss) bcRopeRetract(id);
        else if (r.opt.swing && id === 'me') Sfx.hookHit(null, false);
        else if (r.opt.swing) Sfx.hookHit({ x: r.to.x, z: r.to.z }, false);
        if (r.opt.body && id === 'me') Sfx.hookHit(null, true);
        if (r.opt.body) r.holdUntil = r.t + 0.32;                                 // the pull, then it lets go
      }
      if (r.holdUntil && r.t > r.holdUntil) bcRopeRetract(id);
      if (!r.opt.swing && !r.opt.body && !r.opt.miss && r.t > 4.6) bcRopeRetract(id);
      if (r.opt.swing && id !== 'me' && r.t > (r.opt.life || BEACON.hook.swingMs / 1000 + 0.3)) bcRopeRetract(id);
    } else {
      r.bt += dt; r.out = Math.max(0, Math.min(r.out, full) - 260 * dt);
      if (r.out <= 0.05){ bcRopeDrop(id); continue; }
    }
    const len = Math.min(r.out, full), dir = _bcV.copy(r.to).sub(from);
    const dl = dir.length() || 1; dir.divideScalar(dl);
    const tip = from.clone().addScaledVector(dir, len);
    r.line.position.copy(from).addScaledVector(dir, len / 2);
    r.line.quaternion.setFromUnitVectors(_bcUp, dir); r.line.scale.set(1, Math.max(0.001, len), 1);
    r.head.position.copy(tip); r.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().negate());
  }
}

/* ---------- being hooked (a match): pulled, slid there, staggered ---------- */
function onBHooked(d){
  if (!d) return;
  const now = performance.now();
  bc.staggerUntil = now + (d.ms || BEACON.hook.stunMs);
  bc.pull = { tp: d.tp, to: { x: d.x, y: d.y, z: d.z } };
  if (bc.swing) bcSwingEnd(false);
  rollT = 0; dashT = 0; slideT = 0;
  if (typeof wantFire !== 'undefined'){ wantFire = false; semiQueued = false; }
  if (typeof landV !== 'undefined') landV -= 2.6;
  Sfx.hookHit(null, true);
}
{ const _take = airKnockTake, _on = airKnockOn, _step = airKnockStep, _cancel = airKnockCancel, _shocked = airShocked;
  airKnockTake = function(mine){
    const P = bc.pull;
    if (P && mine.tp === P.tp && me.alive){
      if (!P.from){ P.from = new THREE.Vector3(me.x, me.feetY, me.z); P.t = 0;
        if (Math.hypot(P.to.x - me.x, P.to.z - me.z) > 8){ bc.pull = null; return _take(mine); } }   // that far is not a pull: snap
      return true;
    }
    return _take(mine);
  };
  airKnockOn = function(){ return !!(bc.pull && bc.pull.from) || _on(); };
  airKnockStep = function(dt){
    const P = bc.pull;
    if (!(P && P.from)) return _step(dt);
    P.t += dt;
    const k = Math.min(1, P.t / 0.16), e = 1 - (1 - k) * (1 - k);
    me.x = P.from.x + (P.to.x - P.from.x) * e; me.z = P.from.z + (P.to.z - P.from.z) * e;
    me.feetY = P.from.y + (P.to.y - P.from.y) * e;
    me.hv.set(0, 0, 0); me.vy = 0;
    if (k >= 1){ lastTp = P.tp; bc.pull = null; }
  };
  airKnockCancel = function(){ bc.pull = null; _cancel(); };
  airShocked = function(){ return performance.now() < bc.staggerUntil || _shocked(); };
}

/* ================= G: THE STUN BOMB ================= */
function bcStunKey(){
  if (!bcReady()) { if (bcDazed()) Sfx.empty(); return; }
  const now = performance.now(), S = BEACON.stun;
  if (bcHave(bc.stunQ, S.charges, now) <= 0 && !bcFree()){ Sfx.empty(); return; }
  if (!bcFree()) bc.stunQ.push(now + S.cdMs);
  const look = bcAim();
  const o = camera.position.clone().addScaledVector(look, 0.5); o.y -= 0.15;
  const v = look.clone().multiplyScalar(17); v.y += 3.5;
  v.x += me.hv.x * 0.5; v.z += me.hv.z * 0.5;          // a throw carries some of your run
  if (typeof gunKick !== 'undefined') gunKick = Math.max(gunKick, 0.8);
  Sfx.swap();
  if (gameMode === 'mp'){ if (socket) socket.emit('bstun', { ox: o.x, oy: o.y, oz: o.z, vx: v.x, vy: v.y, vz: v.z }); return; }
  const mesh = makeStunBombMesh(); mesh.position.copy(o); scene.add(mesh);
  bc.bombs.push({ mesh, pos: o, vel: v, at: now });
}
/* An M84-style flashbang: a dark perforated steel tube, a grey fuze and
   spoon on top, a pull ring, a white band and stencil. ~1.6x real size
   in flight so it can be followed, like the frag. */
function makeStunBombMesh(){
  const M = bcMats(), g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 14), M.dark); g.add(body);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++){       // the vent holes
    const a = i / 6 * Math.PI * 2 + row * 0.5, h = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6), M.steel);
    h.position.set(Math.cos(a) * 0.03, -0.03 + row * 0.03, Math.sin(a) * 0.03); h.rotation.z = Math.PI / 2; h.rotation.y = -a; g.add(h);
  }
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.0305, 0.014, 14), M.white); band.position.y = 0.042; g.add(band);
  const fuze = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.03, 10), M.grey); fuze.position.y = 0.07; g.add(fuze);
  const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.006), M.grey); spoon.position.set(0.026, 0.04, 0); spoon.rotation.z = -0.12; g.add(spoon);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 6, 12), M.steel); ring.position.set(-0.026, 0.085, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 14), M.yellow); cap.position.y = -0.057; g.add(cap);
  g.scale.setScalar(1.6);
  return g;
}
function bcBombsFrame(dt){
  const now = performance.now();
  for (let i = bc.bombs.length - 1; i >= 0; i--){
    const g = bc.bombs[i];
    if (now - g.at >= BEACON.stun.fuseMs){ bcStunLocal(g.pos); scene.remove(g.mesh); bc.bombs.splice(i, 1); continue; }
    g.vel.y -= GREN.gravity * dt;
    const step = g.vel.clone().multiplyScalar(dt), dist = step.length();
    if (dist > 1e-5){
      const dirv = step.clone().divideScalar(dist);
      _bcRay.set(g.pos, dirv); _bcRay.far = dist + 0.08;
      const hit = _bcRay.intersectObjects(wallMeshes, false)[0];
      const body = grenadeBodyHit(g.pos, dirv, dist + 0.08);
      if (body && (!hit || body.t < hit.distance)){
        g.pos.addScaledVector(dirv, Math.max(0, body.t - 0.08));
        if (body.axis === 0) g.vel.x = -g.vel.x; else if (body.axis === 1) g.vel.y = -g.vel.y; else g.vel.z = -g.vel.z;
        g.vel.multiplyScalar(GREN.bodyBounce);
      } else if (hit && hit.face){
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        g.pos.addScaledVector(step, Math.max(0, (hit.distance - 0.08) / dist));
        g.vel.reflect(n).multiplyScalar(GREN.bounce);
      } else g.pos.add(step);
    }
    if (g.pos.y < 0.08){
      g.pos.y = 0.08;
      if (g.vel.y < 0){ g.vel.y = -g.vel.y * GREN.bounce; g.vel.x *= GREN.friction; g.vel.z *= GREN.friction; }
      if (Math.abs(g.vel.y) < 0.6) g.vel.y = 0;
    }
    g.mesh.position.copy(g.pos);
    g.mesh.rotation.x += dt * 9; g.mesh.rotation.z += dt * 5;
  }
}
/* the range: the targets take the damage (never moved), and you are dazed if it can see you */
function bcStunLocal(p){
  const S = BEACON.stun;
  onBStunFx({ x: p.x, y: p.y, z: p.z, r: S.radius });
  const seen = (x, y, z) => {
    const to = new THREE.Vector3(x, y, z), d = to.distanceTo(p); if (d >= S.radius) return false;
    _bcRay.set(p, to.sub(p).normalize()); _bcRay.far = d;
    return !_bcRay.intersectObjects(wallMeshes, false).length;
  };
  for (const b of localBots){
    if (!b.alive || !seen(b.x, botY(b) + 1.6 * botS(b), b.z)) continue;
    b.hp -= S.dmg; hitmark('torso'); Sfx.hit('torso');
    if (b.hp <= 0 && b.alive){ b.alive = false; b.mesh.visible = false; extinguish(b);
      localKills++; creditKill(); updateHUD(); setTimeout(() => respawnLocalBot(b), 2000); }
  }
  if (me.alive && seen(me.x, me.feetY + STANCE[me.stance].eye, me.z)) onBDaze({ ms: S.dazeMs, x: p.x, z: p.z });
}
/* the bang, wherever it went off: a white flash that swells, a ring along
   the ground at the real radius, sparks, a hanging puff of smoke */
function onBStunFx(d){
  if (!d) return;
  const g = new THREE.Group(); g.position.set(d.x, d.y || 0, d.z);
  const flashM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), flashM); flash.position.y = 0.2; g.add(flash);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), ringM); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06 - (d.y || 0) + Math.max(0, (d.y || 0) - 0.3); g.add(ring);
  const puffM = new THREE.MeshLambertMaterial({ color: 0xbfc3c8, transparent: true, opacity: 0.5, depthWrite: false });
  const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), puffM); puff.position.y = 0.4; g.add(puff);
  const sparks = [];
  for (let i = 0; i < 14; i++){
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.18), new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, depthWrite: false }));
    const a = Math.random() * Math.PI * 2, up = Math.random() * 0.9;
    s.userData.v = new THREE.Vector3(Math.cos(a) * (6 + Math.random() * 6), 3 + up * 7, Math.sin(a) * (6 + Math.random() * 6));
    s.position.y = 0.2; g.add(s); sparks.push(s);
  }
  scene.add(g);
  bc.fx.push({ g, kind: 'stun', t: 0, ms: 1400, flash, ring, puff, sparks, r: d.r || BEACON.stun.radius });
  Sfx.stunBang(gameMode === 'mp' || Math.hypot(d.x - me.x, d.z - me.z) > 1 ? { x: d.x, z: d.z } : null);
}
/* dazed (by anyone's bomb, his own included) */
function onBDaze(d){
  const ms = (d && d.ms) || BEACON.stun.dazeMs, now = performance.now();
  bc.dazeUntil = now + ms; bc.dazeMs = ms;
  if (bc.swing) bcSwingEnd(false);
  me.sprinting = false;
  if (d && d.soft) return;               // 深蓝's blows: stunned, but no white flash and no ringing
  Sfx.ring(ms);
  bcFlash();
}
let bcFlashEl = null;
function bcFlash(){
  if (!bcFlashEl){ bcFlashEl = document.createElement('div');
    bcFlashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:41;opacity:0;background:radial-gradient(ellipse at center, rgba(255,255,255,0.96) 0%, rgba(236,242,255,0.82) 60%, rgba(210,220,235,0.7) 100%)';
    document.body.appendChild(bcFlashEl); }
  bcFlashEl.style.transition = 'none'; bcFlashEl.style.opacity = '1';
  void bcFlashEl.offsetWidth;
  bcFlashEl.style.transition = 'opacity ' + (bc.dazeMs / 1000 * 0.8).toFixed(2) + 's ease-in'; bcFlashEl.style.opacity = '0';
}
let bcBlurPx = -1;
function bcBlur(px){
  px = Math.round(px * 4) / 4;
  if (px === bcBlurPx || !renderer || !renderer.domElement) return;
  bcBlurPx = px; renderer.domElement.style.filter = px > 0 ? 'blur(' + px + 'px)' : '';
}
/* the aim wanders while dazed: a slow drift on the real aim, and the picture shakes */
let bcShakeSave = null;
{ const _on = airShockShakeOn, _off = airShockShakeOff;
  airShockShakeOn = function(){
    _on();
    const left = bc.dazeUntil - performance.now(); if (left <= 0) return;
    const k = Math.min(1, left / bc.dazeMs + 0.2), a = 0.035 * k, t = performance.now() / 1000;
    bcShakeSave = [camera.position.x, camera.position.y, camera.position.z, camera.rotation.x, camera.rotation.z];
    camera.position.x += Math.sin(t * 31) * a * 0.4; camera.position.y += Math.sin(t * 43 + 1) * a * 0.3;
    camera.rotation.x += Math.sin(t * 27 + 2) * a * 0.5; camera.rotation.z += Math.sin(t * 19) * a * 0.6;
  };
  airShockShakeOff = function(){
    const S = bcShakeSave;
    if (S){ bcShakeSave = null; camera.position.set(S[0], S[1], S[2]); camera.rotation.x = S[3]; camera.rotation.z = S[4]; }
    _off();
  };
}
function bcDazeFrame(dt){
  const left = bc.dazeUntil - performance.now();
  if (left <= 0){ bcBlur(0); return; }
  const k = Math.min(1, left / bc.dazeMs + 0.15), t = performance.now() / 1000;
  bcBlur(3.2 * k);
  if (me.alive && gameState === 'playing'){       // the aim itself wanders a little
    me.yaw += Math.sin(t * 2.3) * 0.32 * k * dt + Math.sin(t * 5.1) * 0.12 * k * dt;
    me.pitch += Math.sin(t * 1.9 + 1) * 0.22 * k * dt;
  }
}

/* ================= X: THE BEACON ================= */
function bcXDown(){
  if (gameState !== 'playing' || !me.alive || paused) return;
  if (bcDazed() || !bcLive()){ Sfx.empty(); return; }
  const mine = bcMine();
  if (!mine){ bcPlant(); return; }                 // none out: X plants it
  bc.xHeld = true; bc.xDownAt = performance.now(); bc.xPicked = false;
}
function bcXUp(){
  bc.xHeld = false;
  if (bc.xPicked) return;
  if (performance.now() - bc.xDownAt < BEACON.beacon.holdMs) bcRecall();   // a tap: go back to it
}
function bcXFrame(){
  if (!bc.xHeld) return;
  if (!keys['KeyX']){ bcXUp(); return; }
  if (!bc.xPicked && performance.now() - bc.xDownAt >= BEACON.beacon.holdMs){ bc.xPicked = true; bcPick(); }
}
function bcPlant(){
  /* a beacon lasts BEACON.beacon.lifeMs, and the next one waits cdMs after
     the last one went, however it went (Jack, 2026-12-07) */
  if (performance.now() < (bc.plantAt || 0) && !bcFree()){ Sfx.empty(); return; }
  bc.plantedAt = performance.now();
  if (gameMode === 'mp'){ if (socket) socket.emit('bplant'); }
  else {
    for (let i = localRobots.length - 1; i >= 0; i--) if (localRobots[i].kind === 'beacon') localRobots.splice(i, 1);
    let ground = 0;
    for (const c of colliders) if (c.maxy <= me.feetY + 0.2 && touches(c, me.x, me.z, FOOT_R)) ground = Math.max(ground, c.maxy);
    localRobots.push(makeRobot('beacon', 'me', me.x, ground, me.z, { yaw: me.yaw }));
  }
  bc.uses = 0;                                       // a new beacon: two recalls in it
  Sfx.beaconPlant();
}
function bcRecall(){
  const now = performance.now(), r = bcMine();
  if (!r) return;
  if (now < bc.recallAt && !bcFree()){ Sfx.empty(); return; }
  if (!bcFree()) bc.recallAt = now + BEACON.beacon.gapMs;
  if (bc.swing) bcSwingEnd(false);
  /* Not a teleport (Jack, 2026-12-06: "pull you back not teleport you
     back"): the beacon hauls you to it on a line, the V pull's physics
     (bcSwingStep) aimed at the beacon, through the air and round nothing:
     something solid in the way stops you there. */
  const to = { x: r.tx, y: r.ty || 0, z: r.tz };
  bc.swing = { a: new THREE.Vector3(to.x, to.y + 1.25, to.z), t: 0, recall: true };
  bcRopeShoot('me', new THREE.Vector3(to.x, to.y + 0.55, to.z), { swing: true, tether: true });
  if (me.onGround) me.vy = Math.max(me.vy, 4);
  me.onGround = false; aiming = false;
  /* two recalls a beacon (Jack, 2026-12-07); the second uses it up, and X plants a new one */
  bc.uses = (bc.uses || 0) + 1;
  const spent = bc.uses >= BEACON.beacon.recalls;
  if (spent){ bc.hadBeacon = false; toast(t('beacon.spent')); }
  if (gameMode === 'mp'){ if (socket) socket.emit('brecall'); return; }
  if (spent) for (let i = localRobots.length - 1; i >= 0; i--) if (localRobots[i].kind === 'beacon') localRobots.splice(i, 1);
  onBRecallFx({ id: 'me', a: { x: me.x, y: me.feetY, z: me.z }, b: to });
}
function bcPick(){
  if (!bcMine()) return;
  bc.hadBeacon = false;
  if (gameMode === 'mp'){ if (socket) socket.emit('bpick'); }
  else for (let i = localRobots.length - 1; i >= 0; i--) if (localRobots[i].kind === 'beacon') localRobots.splice(i, 1);
  Sfx.beaconPick();
}
/* a recall seen by everyone else: no light, just the rope from the beacon
   to him while it hauls him in (Jack, 2026-12-07: "no light effect just rope
   pull"); his own rope is drawn by bcRecall */
function onBRecallFx(d){
  if (!d) return;
  const mine = d.id === myId || d.id === 'me';
  if (!mine){
    const life = Math.hypot(d.b.x - d.a.x, (d.b.y || 0) - (d.a.y || 0), d.b.z - d.a.z) / BEACON.hook.pullSpeed + 0.35;
    bcRopeShoot(d.id, new THREE.Vector3(d.b.x, (d.b.y || 0) + 0.55, d.b.z), { swing: true, tether: true, life });
  }
  Sfx.beaconRecall(mine ? null : { x: d.b.x, z: d.b.z });
}
/* The beacon itself: a folding tripod spiked into the ground, a hexagonal
   body in Haavk-grey with a G.T.I.-style amber light band, a rotating lamp
   on top under a clear cap, a whip antenna with a blinking tip. ~0.6m. */
function makeBeaconMesh(){
  const M = bcMats(), g = new THREE.Group();
  for (let i = 0; i < 3; i++){
    const a = i / 3 * Math.PI * 2, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.36, 6), M.grey);
    leg.position.set(Math.cos(a) * 0.12, 0.14, Math.sin(a) * 0.12); leg.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55); g.add(leg);
    const foot = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 6), M.steel); foot.position.set(Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22); foot.rotation.x = Math.PI; g.add(foot);
  }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.06, 6), M.dark); base.position.y = 0.3; g.add(base);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.2, 6), M.grey); body.position.y = 0.43; g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0705, 0.0705, 0.024, 6), M.amber); band.position.y = 0.46; g.add(band);
  for (let i = 0; i < 6; i++){                              // panel screws
    const a = i / 6 * Math.PI * 2 + Math.PI / 6, s = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.004, 6), M.steel);
    s.position.set(Math.cos(a) * 0.069, 0.39, Math.sin(a) * 0.069); s.rotation.z = Math.PI / 2; s.rotation.y = -a; g.add(s);
  }
  const lampM = new THREE.MeshStandardMaterial({ color: 0x2a1500, emissive: new THREE.Color(BC_AMBER), emissiveIntensity: 2.2, roughness: 0.3 });
  const lamp = new THREE.Group(); lamp.position.y = 0.56; g.add(lamp);
  const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), lampM); lamp.add(lb);
  const refl = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.045, 0.05), M.steel); refl.position.x = 0.012; lamp.add(refl);
  const capM = new THREE.MeshStandardMaterial({ color: 0xffcf8a, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), capM); cap.position.y = 0.55; g.add(cap);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.32, 5), M.dark); ant.position.set(-0.045, 0.66, 0.02); g.add(ant);
  const tipM = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), tipM); tip.position.set(-0.045, 0.825, 0.02); g.add(tip);
  /* a soft glow on the ground under it, so it can be found */
  const glowM = new THREE.MeshBasicMaterial({ color: BC_AMBER, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), glowM); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; g.add(glow);
  g.userData = { lamp, tip, glowM, lampM };
  return g;
}
/* each frame, from silvars.js updateRobotGfx */
function bcBeaconGfx(r, m, dt){
  m.position.set(r.x, r.y, r.z); m.rotation.y = r.yaw || 0;
  const u = m.userData, t = performance.now() / 1000;
  if (u.lamp) u.lamp.rotation.y += dt * 5;
  if (u.tip) u.tip.visible = (t % 1) < 0.15;
  if (u.glowM) u.glowM.opacity = 0.16 + Math.sin(t * 3) * 0.06;
}
{ const _fx = onRobotFx;
  onRobotFx = function(d){
    if (d && d.kind === 'beacon'){
      if (d.k === 'bpick') return;                   // picked up: it is simply gone
      bcBreakFx(d.x, d.y || 0, d.z);                 // shot, left behind or its owner died
      return;
    }
    return _fx(d);
  };
}
function bcBreakFx(x, y, z){
  const g = new THREE.Group(); g.position.set(x, y + 0.4, z);
  const M = bcMats(), bits = [];
  for (let i = 0; i < 10; i++){
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.03 + Math.random() * 0.04, 0.02 + Math.random() * 0.03, 0.03), i % 3 ? M.grey : i % 2 ? M.dark : M.amber);
    b.userData.v = new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4); g.add(b); bits.push(b);
  }
  const flashM = new THREE.MeshBasicMaterial({ color: BC_AMBER, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), flashM); g.add(flash);
  scene.add(g); bc.fx.push({ g, kind: 'break', t: 0, ms: 1200, bits, flash, base: y });
  Sfx.hit && Sfx.hit('torso');
}
/* where it is and how far, over it, for him alone: red past 3/4 of the leash */
let bcLabelEl = null;
function bcLabel(r){
  if (!r){ if (bcLabelEl) bcLabelEl.style.display = 'none'; return; }
  if (!bcLabelEl){ bcLabelEl = document.createElement('div'); bcLabelEl.id = 'bcLabel'; document.body.appendChild(bcLabelEl); }
  const p = new THREE.Vector3(r.x, (r.y || 0) + 1.0, r.z), d = Math.hypot(r.x - me.x, (r.y || 0) - me.feetY, r.z - me.z);
  p.project(camera);
  if (p.z > 1 || document.body.classList.contains('cambot')){ bcLabelEl.style.display = 'none'; return; }
  bcLabelEl.style.display = '';
  bcLabelEl.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; bcLabelEl.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px';
  bcLabelEl.className = d > BEACON.beacon.leash * 0.75 ? 'far' : '';
  bcLabelEl.textContent = Math.round(d) + 'm';
}

/* ---------- the match: what the server says ---------- */
function onBeaconTimers(d){
  if (!d) return;
  const now = performance.now();
  bc.hookQ = (d.hookQ || []).map(ms => now + ms);
  bc.stunQ = (d.stunQ || []).map(ms => now + ms);
  bc.recallAt = now + (d.recall || 0);
  if (d.uses !== undefined) bc.uses = d.uses;
  if (d.plant !== undefined) bc.plantAt = now + d.plant;
}
function onBHookFx(d){
  if (!d || d.id === myId) return;
  const body = d.t ? (d.t === myId ? null : others.get(d.t)) : null;
  bcRopeShoot(d.id, new THREE.Vector3(d.x, d.y, d.z), d.swing ? { swing: true } : body ? { body } : {});
  const o = others.get(d.id); if (o && o.mesh) Sfx.hookFire({ x: o.mesh.position.x, z: o.mesh.position.z });
}
function onBHookOff(d){ if (d) bcRopeRetract(d.id); }
function onBGone(d){
  if (!d) return;
  if (d.plant !== undefined) bc.plantAt = performance.now() + d.plant;
  if (d.why === 'leash') toast(t('beacon.lost'));
  else if (d.why === 'expired') toast(t('beacon.expired'));
}

/* ---------- every frame (loop.js) ---------- */
function updateBeacon(dt){
  bcRopesFrame(dt);
  bcBombsFrame(dt);
  bcDazeFrame(dt);
  if (BC_ME()){
    bcXFrame();
    const mine = bcMine();
    bcLabel(mine && me.alive && gameState === 'playing' ? mine : null);
    /* the range has no server to break it when you go too far: robots.js stepBeacon does, here too */
    if (!mine && bc.hadBeacon && gameMode !== 'mp' && me.alive)
      toast(t(performance.now() - (bc.plantedAt || 0) >= BEACON.beacon.lifeMs - 200 ? 'beacon.expired' : 'beacon.lost'));
    bc.hadBeacon = !!mine;
    /* it went (used up, picked up, expired, broken): the cooldown starts now */
    if (bc.wasOut && !mine) bc.plantAt = Math.max(bc.plantAt || 0, performance.now() + BEACON.beacon.cdMs);
    bc.wasOut = !!mine;
  } else bcLabel(null);
  for (let i = bc.fx.length - 1; i >= 0; i--){
    const f = bc.fx[i]; f.t += dt * 1000;
    const k = Math.min(1, f.t / f.ms);
    if (f.kind === 'stun'){
      const kf = Math.min(1, f.t / 220);
      f.flash.scale.setScalar(0.3 + 2.4 * kf); f.flash.material.opacity = 1 - kf;
      f.ring.scale.setScalar(Math.max(0.01, f.r * Math.min(1, f.t / 260))); f.ring.material.opacity = 0.7 * (1 - k);
      f.puff.scale.setScalar(0.5 + 1.8 * k); f.puff.material.opacity = 0.45 * (1 - k); f.puff.position.y += dt * 0.4;
      for (const s of f.sparks){ s.userData.v.y -= 18 * dt; s.position.addScaledVector(s.userData.v, dt); s.lookAt(s.position.clone().add(s.userData.v)); s.material.opacity = Math.max(0, 1 - f.t / 500); }
    } else if (f.kind === 'break'){
      f.flash.scale.setScalar(1 + k * 2); f.flash.material.opacity = 0.9 * Math.max(0, 1 - f.t / 250);
      for (const b of f.bits){ b.userData.v.y -= 14 * dt; b.position.addScaledVector(b.userData.v, dt);
        if (f.g.position.y + b.position.y < f.base + 0.02){ b.position.y = f.base + 0.02 - f.g.position.y; b.userData.v.multiplyScalar(0.3); }
        b.rotation.x += dt * 8; b.rotation.y += dt * 6; }
    }
    if (k >= 1){ scene.remove(f.g); f.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== bcMats().grey && o.material !== bcMats().dark && o.material !== bcMats().amber) o.material.dispose && o.material.dispose(); }); bc.fx.splice(i, 1); }
  }
}

/* =============================================================
   Elite Force — ghost.js  (unnumbered: after mamba.js, before statue.js)

   信标 BEACON (Jack's design; PLAN-characters.md section 5; built
   2026-12-25). His look is drawn.js OP_LOOKS.beacon; his numbers are
   robots.js GHOST, shared with the server. (BEACON and beacon.js are 影
   KAGE's kit: the two swapped on 2026-12-07.)

   - Passive, SOUNDPROOF: his footsteps carry about 3m, not 11 (loop.js).
   - V, SMOKE: a plain screen that blocks sight. 2 stored, 30s each.
   - G, INVISIBILITY: 3s, then 20s. Nothing of him past 5m, a faint shimmer
     closer. Firing, throwing or another ability ends it; damage does not.
   - X, SPIKE BURST: a 25 degree cone, 15m. 15 damage and SPIKED: 30% slower,
     no sights, a shaking aim, 10 HP a second for 20s, never the last HP.
     2 stored, 30s each.
   SPIKED players hold H for 3s to pull them out: a slow walk, no shooting.

   In a match the server owns the charges, who is unseen, who is spiked and
   the bleeding. On the range it runs here; the targets bleed and are never
   moved (the bots are left alone).
   ============================================================= */
const GH_ME = () => typeof myAgent !== 'undefined' && myAgent === 'beacon';
const gh = {
  smokeQ: [], spikeQ: [], cloakUntil: 0, cloakAt: 0, cloakShot: 0,
  spikedUntil: 0, pluckAt: 0, shakeX: 0, shakeY: 0, lastSpike: 0,
  cans: [], clouds: [], shots: [], bleed: new Map(), stuck: new Map(), veil: 0, arm: 0, armUntil: 0,
};
const ghReady = () => gameState === 'playing' && me.alive && !paused && mbLive() && !bcDazed() && !ghPlucking() && !(typeof airShocked === 'function' && airShocked());
function ghCloaked(){ return performance.now() < gh.cloakUntil; }
function ghSpiked(){ return performance.now() < gh.spikedUntil; }
function ghPlucking(){ return !!gh.pluckAt; }
function ghSlowMul(){ return ghSpiked() ? GHOST.spike.slowMul * (ghPlucking() ? GHOST.spike.pluckMul : 1) : 1; }
function ghCure(){                              // dead, or a new round
  gh.cloakUntil = 0; ghFree(false);
}
function ghFree(sound){ gh.spikedUntil = 0; gh.pluckAt = 0; if (sound) Sfx.spikeOut(); }
function ghClearField(){
  for (const c of gh.cans) scene.remove(c.mesh); gh.cans.length = 0;
  while (gh.clouds.length) ghCloudDrop(0);
  while (gh.shots.length) ghShotDrop(0);
  for (const m of [...gh.stuck.keys()]) ghUnstick(m);
  gh.bleed.clear();
}
function ghReset(){
  ghCure(); ghClearField(); gh.smokeQ.length = 0; gh.spikeQ.length = 0; gh.cloakAt = 0; gh.armUntil = 0; gh.veil = 0; ghScreen();
}

/* ---------- the keys ---------- */
{ const _useAgentKey = useAgentKey;
  useAgentKey = function(k){
    if (k === 'gsmoke') return ghSmokeKey();
    if (k === 'gcloak') return ghCloakKey();
    if (k === 'gspikes') return ghSpikeKey();
    return _useAgentKey(k); }; }
/* H (input.js), before the mission's use key: true while there are spikes to pull */
function ghKey(down){
  if (down && ghSpiked() && gameState === 'playing' && me.alive && !paused){
    if (!gh.pluckAt){ gh.pluckAt = performance.now(); aiming = false; chargeFrom = 0; Sfx.pluck(); if (gameMode === 'mp' && socket) socket.emit('gpluck', { on: 1 }); }
    return true;
  }
  if (!down && gh.pluckAt){ gh.pluckAt = 0; if (gameMode === 'mp' && socket) socket.emit('gpluck', { on: 0 }); }
  return false;
}

/* ================= V: SMOKE ================= */
function ghSmokeKey(){
  if (!ghReady()) return;
  const S = GHOST.smoke;
  if (!mbFree() && mbHave(gh.smokeQ, S.charges) <= 0){ Sfx.empty(); return; }
  if (!mbFree()) gh.smokeQ.push(performance.now() + S.cdMs);
  ghShow();
  const look = bcAim(), o = camera.position.clone().addScaledVector(look, 0.5); o.y -= 0.15;
  const v = look.clone().multiplyScalar(17); v.y += 3.5; v.x += me.hv.x * 0.5; v.z += me.hv.z * 0.5;   // as the frag is thrown
  gunKick = Math.max(gunKick, 0.8); Sfx.swap();
  if (gameMode === 'mp'){ if (socket) socket.emit('gsmoke', { ox: o.x, oy: o.y, oz: o.z, vx: v.x, vy: v.y, vz: v.z }); return; }
  const mesh = makeSmokeCanMesh(); mesh.position.copy(o); scene.add(mesh);
  gh.cans.push({ mesh, pos: o, vel: v, at: performance.now() });
}
/* a fat matt grey can: a white band, ribs, vents in the top, a lever and a ring */
function makeSmokeCanMesh(){
  const g = new THREE.Group(), body = dmat('ghcan', 0x3c4249, 0.35, 0.55), dk = M_DARK(), st = M_STEEL(), band = dmat('ghband', 0xd4d8dc, 0.05, 0.6);
  const cyl = (m, r, h, y, r2) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2 || r, r, h, 20), m); o.position.y = y; g.add(o); return o; };
  cyl(body, 0.034, 0.120, 0); cyl(dk, 0.0355, 0.007, -0.058); cyl(dk, 0.0355, 0.007, 0.058);
  cyl(band, 0.0346, 0.014, 0.034); for (let i = 0; i < 4; i++) cyl(dk, 0.0348, 0.003, -0.006 - i * 0.012);
  for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2, h = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 8), dk); h.position.set(Math.cos(a) * 0.023, 0.0625, Math.sin(a) * 0.023); g.add(h); }
  cyl(st, 0.014, 0.024, 0.073, 0.012);
  const box = (w, h, d, x, y, rz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), st); o.position.set(x, y, 0); if (rz) o.rotation.z = rz; g.add(o); };
  box(0.012, 0.088, 0.004, 0.036, 0.044, -0.07); box(0.036, 0.004, 0.012, 0.018, 0.0865);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.002, 6, 18), st); ring.position.set(-0.023, 0.077, 0); g.add(ring);
  g.scale.setScalar(1.6);
  return g;
}
function ghCansFrame(dt){                       // the range's canisters: the bounce of mamba.js mbCansFrame
  for (let i = gh.cans.length - 1; i >= 0; i--){
    const g = gh.cans[i];
    if (performance.now() - g.at >= GHOST.smoke.fuseMs){ ghCloud({ x: g.pos.x, y: Math.max(0, g.pos.y - 0.08), z: g.pos.z }); scene.remove(g.mesh); gh.cans.splice(i, 1); continue; }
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
/* the cloud: thick enough that nobody sees through it, him included */
const GH_PUFFS = 40;
let ghPuffGeo = null;
function ghCloud(d){
  if (!d) return;
  if (!ghPuffGeo) ghPuffGeo = new THREE.SphereGeometry(1, 12, 9);
  Sfx.hiss({ x: d.x, z: d.z });
  while (gh.clouds.length >= 6) ghCloudDrop(0);
  const S = GHOST.smoke, g = new THREE.Group(), puffs = []; g.position.set(d.x, d.y || 0, d.z);
  const mats = [0, 1, 2].map(i => new THREE.MeshLambertMaterial({ color: new THREE.Color(0xb4b8bc).offsetHSL(0, 0, (i - 1) * 0.05), transparent: true, opacity: 0, depthWrite: false }));
  for (let i = 0; i < GH_PUFFS; i++){
    const m = new THREE.Mesh(ghPuffGeo, mats[i % 3]), a = i * 2.39996, r = (S.radius - 1.25) * Math.sqrt((i + 0.5) / GH_PUFFS), s = 1.2 + Math.random() * 0.4;
    m.scale.setScalar(s); m.position.set(Math.cos(a) * r, 0.6 + (i % 3) * 0.85 + Math.random() * 0.3, Math.sin(a) * r);
    m.userData = { y: m.position.y, a, r, w: (Math.random() - 0.5) * 0.35 }; g.add(m); puffs.push(m);
  }
  scene.add(g);
  gh.clouds.push({ g, puffs, mats, x: d.x, y: d.y || 0, z: d.z, born: performance.now(), t: Math.random() * 10 });
}
function ghCloudDrop(i){ const c = gh.clouds[i]; scene.remove(c.g); c.mats.forEach(m => m.dispose()); gh.clouds.splice(i, 1); }
function ghCloudsFrame(dt){
  const S = GHOST.smoke, now = performance.now(), cp = camera.position; let veil = 0;
  for (let i = gh.clouds.length - 1; i >= 0; i--){
    const c = gh.clouds[i], left = c.born + S.ms - now;
    if (left <= 0){ ghCloudDrop(i); continue; }
    c.t += dt;
    const grow = Math.min(1, (now - c.born) / 800), fade = Math.min(1, left / 1500) * grow, d = Math.hypot(cp.x - c.x, cp.z - c.z);
    const inside = d < S.radius && cp.y > c.y - 0.3 && cp.y < c.y + S.top;
    c.g.scale.setScalar(0.35 + 0.65 * grow);
    for (const m of c.mats) m.opacity = (inside ? 0.25 : 0.6) * fade;
    for (const p of c.puffs){ const u = p.userData, a = u.a + c.t * u.w * 0.5;
      p.position.set(Math.cos(a) * u.r, u.y + Math.sin(c.t * 0.8 + u.a) * 0.12, Math.sin(a) * u.r); }
    if (inside) veil = Math.max(veil, Math.min(1, (1 - d / S.radius) * 4) * fade * 0.93);
  }
  gh.veil += (veil - gh.veil) * Math.min(1, dt * 10);
}

/* ================= G: INVISIBILITY ================= */
function ghCloakKey(){
  if (!ghReady() || ghCloaked()) return;
  const now = performance.now(), C = GHOST.cloak;
  if (!mbFree() && now < gh.cloakAt){ Sfx.empty(); return; }
  gh.cloakUntil = now + C.ms; gh.cloakAt = gh.cloakUntil + C.cdMs; gh.cloakShot = lastShot; Sfx.cloakIn();
  if (gameMode === 'mp' && socket) socket.emit('gcloak');
}
/* seen again: a shot, a throw, another ability (the server ends it itself in a match) */
function ghShow(){
  if (!ghCloaked()) return;
  gh.cloakUntil = 0; gh.cloakAt = performance.now() + GHOST.cloak.cdMs; Sfx.cloakOut();
}
/* the shimmer: clear in the middle, a broken bright edge that crawls */
let ghShimmer = null;
function ghShimmerMat(){
  return ghShimmer || (ghShimmer = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: `uniform float t; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec3 p = position + normal * 0.006 * sin(position.y * 38.0 + t * 7.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float t; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float e = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
        float w = 0.55 + 0.45 * sin(vP.y * 26.0 + t * 6.0 + sin(vP.x * 21.0 - t * 4.0) * 1.7);
        gl_FragColor = vec4(0.78, 0.86, 0.92, e * w * 0.24 + 0.012); }`,
  }));
}
/* another player's body in the shimmer, or back in his own clothes */
function ghDress(o, on){
  if (on && o.ghMesh !== o.mesh){
    const m = ghShimmerMat(); o.ghSwap = []; o.ghMesh = o.mesh;
    o.mesh.traverse(q => { if (q.isMesh && q.renderOrder !== 900){ o.ghSwap.push([q, q.material, q.castShadow]); q.material = m; q.castShadow = false; } });   // 900: a see-through mark (effects.js makeMarkFx)
  } else if (!on && o.ghMesh){ for (const [q, mat, sh] of o.ghSwap){ q.material = mat; q.castShadow = sh; } o.ghMesh = o.ghSwap = null; }
}
/* can this screen draw him at all? his team always; anyone else only up close */
function ghSeen(o){
  if (!o.cloak || (typeof isMate === 'function' && isMate(o))) return true;
  const p = o.mesh.position, c = camera.position;
  return Math.hypot(p.x - c.x, p.y + 1.1 - c.y, p.z - c.z) <= GHOST.cloak.nearM;
}
function ghOthersFrame(now){
  if (ghShimmer) ghShimmer.uniforms.t.value = (now / 1000) % 1000;
  if (gameMode !== 'mp') return;
  for (const o of others.values()){
    if (!o.cloak && !o.ghMesh) continue;
    ghDress(o, !!(o.cloak && o.alive)); o.mesh.visible = !!o.alive && ghSeen(o);
  }
}

/* ================= X: SPIKE BURST ================= */
function ghSpikeKey(){
  if (!ghReady()) return;
  const S = GHOST.spike, now = performance.now();
  if (now - gh.lastSpike < S.gapMs) return;
  if (!mbFree() && mbHave(gh.spikeQ, S.charges) <= 0){ Sfx.empty(); return; }
  if (!mbFree()) gh.spikeQ.push(now + S.cdMs);
  gh.lastSpike = now; gh.armUntil = now + 620; ghShow();
  const o = camera.position.clone(), d = bcAim();
  Sfx.spikeFire(); ghShot(o.clone().addScaledVector(d, 0.45).add(new THREE.Vector3(Math.cos(me.yaw) * 0.16, -0.14, -Math.sin(me.yaw) * 0.16)), d);
  if (gameMode === 'mp'){ if (socket) socket.emit('gspike', { ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z }); return; }
  let any = false;
  for (const b of localBots){
    if (!b.alive) continue;
    const H = 1.8 * botS(b), at = [0.62, 0.9, 0.25].map(k => new THREE.Vector3(b.x, botY(b) + H * k, b.z)).find(q => spikeCone(o, d, q.x, q.y, q.z, 0.3) && ghOpen(o, q));
    if (!at) continue;
    any = true; b.hp -= S.dmg; gh.bleed.set(b, { left: S.ticks, next: now + S.everyMs });
    if (b.hp <= 0) ghDown(b); else ghStick(b.mesh);
  }
  if (any){ hitmark('torso'); Sfx.hit('torso'); updateHUD(); }
}
function ghOpen(o, q){
  const v = q.clone().sub(o), L = v.length(); if (L < 0.05) return true;
  _bcRay.set(o, v.divideScalar(L)); _bcRay.far = L - 0.05;
  return !_bcRay.intersectObjects(wallMeshes, false).length;
}
function ghDown(b){
  gh.bleed.delete(b); ghUnstick(b.mesh); b.alive = false; b.mesh.visible = false; extinguish(b);
  localKills++; creditKill(); updateHUD(); setTimeout(() => respawnLocalBot(b), 2000);
}
function ghRangeTicks(now){                     // the targets' bleeding: never the last HP
  const S = GHOST.spike;
  for (const [b, k] of gh.bleed){
    if (!b.alive || !localBots.includes(b)){ gh.bleed.delete(b); ghUnstick(b.mesh); continue; }
    if (now < k.next) continue;
    k.next += S.everyMs; if (b.hp > 1) b.hp = Math.max(1, b.hp - S.per);
    if (--k.left <= 0){ gh.bleed.delete(b); ghUnstick(b.mesh); }
  }
}
/* the burst everyone sees: thin steel spikes across the cone, that stay
   where they land for a few seconds */
let ghSpikeGeo = null;
const M_GHSPIKE = () => dmat('ghspike', 0x8d949b, 0.9, 0.28);
function ghGeo(){
  if (!ghSpikeGeo){ ghSpikeGeo = new THREE.ConeGeometry(0.0075, 0.17, 6); ghSpikeGeo.rotateX(Math.PI / 2); }   // the point along +Z
  return ghSpikeGeo;
}
function ghShot(from, dir){
  const S = GHOST.spike, g = new THREE.Group(), list = [], half = S.half * Math.PI / 180;
  const right = new THREE.Vector3(-dir.z, 0, dir.x); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
  const up = new THREE.Vector3().crossVectors(right, dir);
  while (gh.shots.length >= 6) ghShotDrop(0);
  for (let i = 0; i < 18; i++){
    const a = i * 2.39996, r = Math.tan(half * Math.sqrt((i + 0.5) / 18)), d = dir.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    _bcRay.set(from, d); _bcRay.far = S.range;
    const w = _bcRay.intersectObjects(wallMeshes, false)[0]; let L = w ? w.distance : S.range, stays = !!w;
    if (d.y < -1e-4 && -from.y / d.y < L){ L = -from.y / d.y; stays = true; }
    const m = new THREE.Mesh(ghGeo(), M_GHSPIKE()); m.position.copy(from); m.lookAt(from.clone().add(d)); g.add(m); list.push({ m, d, L: Math.max(0, L - 0.04), stays });
  }
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  flash.position.copy(from); g.add(flash);
  scene.add(g); gh.shots.push({ g, list, flash, from, t: 0 });
}
function ghShotDrop(i){ const s = gh.shots[i]; scene.remove(s.g); s.flash.geometry.dispose(); s.flash.material.dispose(); gh.shots.splice(i, 1); }
function ghShotsFrame(dt){
  for (let i = gh.shots.length - 1; i >= 0; i--){
    const s = gh.shots[i]; s.t += dt;
    if (s.t > 4){ ghShotDrop(i); continue; }
    s.flash.visible = s.t < 0.09; s.flash.scale.setScalar(1 + s.t * 14);
    const far = s.t * 85;
    for (const p of s.list){ p.m.position.copy(s.from).addScaledVector(p.d, Math.min(far, p.L)); if (far >= p.L && !p.stays) p.m.visible = false; }
    if (s.t > 3.4) for (const p of s.list) p.m.scale.setScalar(Math.max(0.01, (4 - s.t) / 0.6));
  }
}
/* spikes standing in a body, all round it, until they are out */
function ghStick(mesh){
  if (!mesh || gh.stuck.has(mesh)) return;
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++){
    const a = i * 2.39996, y = 0.75 + (i % 5) * 0.17, m = new THREE.Mesh(ghGeo(), M_GHSPIKE());
    m.position.set(Math.cos(a) * 0.22, y, Math.sin(a) * 0.18); m.lookAt(0, y - 0.05, 0); g.add(m);
  }
  mesh.add(g); gh.stuck.set(mesh, g);
}
function ghUnstick(mesh){ const g = gh.stuck.get(mesh); if (g){ mesh.remove(g); gh.stuck.delete(mesh); } }

/* ---------- the server's word ---------- */
function onGhost(d){
  if (!d) return;
  const now = performance.now(), q = a => (a || []).map(ms => now + ms), was = ghCloaked();
  gh.smokeQ = q(d.smokeQ); gh.spikeQ = q(d.spikeQ); gh.cloakUntil = d.on > 0 ? now + d.on : 0; gh.cloakAt = now + (d.at || 0);
  if (was && !(d.on > 0)) Sfx.cloakOut();
}
function onGSpiked(d){ gh.spikedUntil = performance.now() + ((d && d.ms) || GHOST.spike.ticks * GHOST.spike.everyMs); gh.pluckAt = 0; Sfx.spiked(); }
function onGSpikeFx(d){
  if (!d) return;
  const mine = d.id === myId, hits = d.hits || [];
  if (!mine){ ghShot(new THREE.Vector3(d.ox, d.oy - 0.15, d.oz), new THREE.Vector3(d.dx, d.dy, d.dz)); Sfx.spikeFire({ x: d.ox, z: d.oz }); }
  else if (hits.length){ hitmark('torso'); Sfx.hit('torso'); }
  for (const id of hits){ const o = others.get(id); if (o) ghStick(o.mesh); }
}
function onGFree(d){
  if (!d) return;
  if (d.id === myId){ ghFree(!!d.out); return; }
  const o = others.get(d.id); if (o) ghUnstick(o.mesh);
}

/* ---------- what it does to the screen ---------- */
let ghLabel = null;
function ghScreen(){
  const now = performance.now(), live = gameState === 'playing' && me.alive, ring = 'radial-gradient(ellipse at center, transparent 38%, #000 82%)';
  mbShow(mbSheet('gsmoke', 'background:#a9adb1;'), gameState === 'playing' ? gh.veil : 0);
  const c = live && ghCloaked() ? Math.min(1, (gh.cloakUntil - now) / 250) : 0;
  mbShow(mbSheet('gcloak', 'backdrop-filter:blur(5px) saturate(.45) brightness(1.12);-webkit-backdrop-filter:blur(5px) saturate(.45) brightness(1.12);background:rgba(190,215,235,.10);-webkit-mask-image:' + ring + ';mask-image:' + ring + ';'), c * (0.88 + 0.12 * Math.sin(now / 90)));
  const s = live && ghSpiked();
  mbShow(mbSheet('gspiked', 'background:radial-gradient(ellipse at center, transparent 48%, rgba(170,18,18,.6) 100%);'), s ? 0.7 + 0.3 * Math.sin(now / 170) : 0);
  if (!ghLabel){
    ghLabel = document.createElement('div');
    ghLabel.style.cssText = 'position:fixed;left:50%;top:64%;transform:translateX(-50%);pointer-events:none;z-index:9;display:none;text-align:center;font:600 14px "IBM Plex Mono",Consolas,monospace;letter-spacing:.08em;color:#ffe3df;text-shadow:0 1px 4px #000';
    ghLabel.innerHTML = '<span></span><div style="width:220px;height:5px;margin:8px auto 0;background:rgba(0,0,0,.55)"><i style="display:block;height:100%;width:0;background:#ff5a48"></i></div>';
    document.body.appendChild(ghLabel);
  }
  if (ghLabel._on !== s){ ghLabel._on = s; ghLabel.style.display = s ? 'block' : 'none'; }
  if (s){
    const text = t(ghPlucking() ? 'ghost.pulling' : 'ghost.spiked'), w = ghPlucking() ? Math.min(100, Math.round((now - gh.pluckAt) / GHOST.spike.pluckMs * 100)) : 0;
    if (ghLabel._t !== text){ ghLabel._t = text; ghLabel.firstChild.textContent = text; }
    if (ghLabel._w !== w){ ghLabel._w = w; ghLabel.lastChild.firstChild.style.width = w + '%'; }
  }
}

/* ---------- every frame (loop.js) ---------- */
function updateGhost(dt){
  const now = performance.now();
  if (!me.alive && (gh.cloakUntil || gh.spikedUntil || gh.pluckAt)) ghCure();
  if (gh.pluckAt){
    wantFire = false; semiQueued = false; aiming = false;                 // both hands are busy
    if (!keys['KeyH'] || !ghSpiked()) ghKey(false);
  }
  if (gh.spikedUntil && !ghSpiked()) ghFree(false);
  /* the aim shakes: a wobble about the true aim, so it leaves nothing behind */
  const s = ghSpiked() && gameState === 'playing' ? now / 1000 : 0;
  const sx = s ? Math.sin(s * 11) * 0.0075 + Math.sin(s * 23 + 1) * 0.004 : 0, sy = s ? Math.sin(s * 13 + 2) * 0.006 + Math.sin(s * 27) * 0.003 : 0, l = Math.PI / 2 - 0.05;
  if (sx || sy || gh.shakeX || gh.shakeY){ me.yaw += sx - gh.shakeX; me.pitch = Math.max(-l, Math.min(l, me.pitch + sy - gh.shakeY)); gh.shakeX = sx; gh.shakeY = sy; }
  if (gameMode !== 'mp'){
    if (ghCloaked() && (lastShot !== gh.cloakShot || chargeFrom)) ghShow();   // a match's server sees the shot itself
    ghCansFrame(dt); ghRangeTicks(now);
  }
  for (const m of [...gh.stuck.keys()]) if (gameMode === 'mp' && ![...others.values()].some(o => o.mesh === m && o.alive)) ghUnstick(m);
  ghOthersFrame(now); ghCloudsFrame(dt); ghShotsFrame(dt); ghArmFrame(dt, now); ghScreen();
}

/* ================= THE SPIKE LAUNCHER =================
   A flat box strapped along the back of the right forearm: two rows of
   barrels with the points showing, a gas cell, a cable, and an orange
   charge light like the screen on his other wrist. */
let ghArm = null;
const M_GHLED = () => dmat('ghled', 0x2a1200, 0.2, 0.4, { emissive: 0xff8a1e, emissiveIntensity: 1.4 });
function drawSpikeLauncher(){
  const g = new THREE.Group(), dk = M_DARK(), st = M_STEEL(), po = M_POLY(), led = M_GHLED(), sp = M_GHSPIKE();
  /* the housing: a stepped body, its top plate, side ribs */
  dProf(g, po, [[0.115, -0.018], [0.125, -0.006], [0.125, 0.020], [0.100, 0.030], [-0.070, 0.030], [-0.110, 0.016], [-0.120, -0.018]], 0.086, 0.005);
  dProf(g, dk, [[0.092, 0.029], [0.080, 0.037], [-0.055, 0.037], [-0.072, 0.029]], 0.062, 0.003);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) dBox(g, dk, 0.004, 0.024, 0.010, s * 0.0435, 0.004, -0.070 + i * 0.026);
  for (const s of [-1, 1]) for (const z of [-0.075, 0.050]) dScrew(g, s * 0.024, 0.0375, z, 'y', 0.0032);
  /* the barrels: two rows of four, a spike's point in each */
  dBox(g, dk, 0.078, 0.036, 0.016, 0, 0.004, -0.124);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++){
    const x = -0.027 + i * 0.018, y = -0.004 + r * 0.017;
    dTube(g, st, 0.0068, 0.024, x, y, -0.138, 0.0068, 14); dTube(g, dk, 0.0052, 0.0252, x, y, -0.138, 0.0052, 12);
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.0034, 0.026, 8), sp); p.rotation.x = -Math.PI / 2; p.position.set(x, y, -0.158); dAdd(g, p);
  }
  /* the gas cell on the outside, its clamps, the cable back to the housing */
  dTube(g, st, 0.0115, 0.120, 0.055, 0.006, -0.010, 0.0115, 22); dTube(g, dk, 0.0125, 0.012, 0.055, 0.006, -0.055, 0.0125, 22); dTube(g, dk, 0.0125, 0.012, 0.055, 0.006, 0.035, 0.0125, 22);
  dTube(g, dk, 0.007, 0.018, 0.055, 0.006, 0.058);
  { const c = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0032, 8, 20, Math.PI), dk); c.rotation.x = Math.PI / 2; c.position.set(0.035, 0.006, 0.066); dAdd(g, c); }
  /* the charge light: two bars, one a charge; the maker's plate */
  dBox(g, dk, 0.040, 0.004, 0.026, 0, 0.0385, 0.022);
  const leds = [-1, 1].map(s => dBox(g, led, 0.013, 0.003, 0.016, s * 0.009, 0.0405, 0.022));
  dDecal(g, 'SB-8  SPIKE', -0.0462, 0.022, -0.005, 0.070, 0.008, -1);
  /* two straps and buckles round the arm */
  for (const z of [-0.062, 0.062]){
    const b = new THREE.Mesh(new THREE.TorusGeometry(0.053, 0.0045, 8, 30), po); b.scale.set(1, 1, 2.6); b.position.set(0, -0.056, z); dAdd(g, b);
    dBox(g, st, 0.020, 0.005, 0.020, 0, -0.110, z);
  }
  g.userData.leds = leds;
  return g;
}
/* his own view: the forearm comes up with the launcher on it as it fires */
function ghArmFrame(dt, now){
  const want = GH_ME() && now < gh.armUntil && me.alive && gameState === 'playing' ? 1 : 0;
  gh.arm += (want - gh.arm) * Math.min(1, dt * (want ? 26 : 11));
  if (!ghArm){ if (!want) return;
    ghArm = new THREE.Group(); const l = drawSpikeLauncher(), a = drawArm([0, -0.05, 1], 1, 1); l.position.set(0, 0.058, 0.23); a.position.set(0, 0, 0); ghArm.add(a, l); ghArm.userData.leds = l.userData.leds;
    ghArm.traverse(o => { o.renderOrder = 1001; o.castShadow = false; }); camera.add(ghArm); }
  const k = gh.arm; ghArm.visible = k > 0.02; if (!ghArm.visible) return;
  const kick = Math.max(0, 1 - (now - gh.lastSpike) / 160);
  ghArm.position.set(0.21 + (1 - k) * 0.12, -0.17 - (1 - k) * 0.26, -0.52 + kick * 0.06);
  ghArm.rotation.set(0.05 + kick * 0.12 - (1 - k) * 0.5, 0.16, 0);
  const have = mbFree() ? GHOST.spike.charges : mbHave(gh.spikeQ, GHOST.spike.charges);
  ghArm.userData.leds.forEach((o, i) => { o.visible = i < have; });
}

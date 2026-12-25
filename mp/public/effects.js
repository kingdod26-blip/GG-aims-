/* =============================================================
   Crimson X — effects.js  (8 of 10 in load order)

   Fire pools, smoke clouds, through-wall marks, arrows and burn FX.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after input.js and before hud.js, and anything it
   references at load time must already have run. Function declarations
   hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- Ground fire: the pool an arrow leaves where it lands ----
   Solid, unlit discs plus a few tongues — NOT additive, which is invisible
   against a bright floor, and no point light, which would blow the ground out
   to a white disc. This is the fire you actually see; a person only burns for
   WEAPONS[XBOW].burnMs, but the pool stays for GFIRE.ms. */
/* radius is 3x the original 1.45. tongueCount/tongueScale follow it, or a
   wide pool is just a flat orange disc with a few specks on it. */
/* top/graceMs mirror the server's FIRE block — standing in a pool burns you.
   Keep radius and ms in step with the server or the fire you see won't be
   the fire that hurts. */
/* Mirrors the server's BOUNCE: a reflected bolt is spent, keeping little of
   its speed and only a short time to run. */
const BOUNCE = { keep:0.55, lifeS:1.1 };

const GFIRE = { ms:9000, radius:4.35, baseRadius:1.45, max:14, fadeMs:1200,
                top:1.0, graceMs:1200, dps:18,     // dps must match the server's FIRE.dps
                lingerDps:6, lingerMs:5000 };      // still alight after stepping out
const groundFires = [];
/* `opt` (Salvo's incendiary): { r, ms, dps, lingerDps, lingerMs } - a bigger,
   hotter, longer pool. Aseed's pools pass nothing and are as they were. */
/* All fire comes straight down (Jack, 2026-12-03: "this apply to all fire").
   Wherever it starts - an incendiary bursting on a wall, a bolt in someone
   jumping - it falls plumb onto the first top below it, the floor or a crate,
   and only burns once it has landed. The server does the same (dropFire). */
const FIRE_FALL = { g: 20, minDrop: 0.4 };
function fireFloor(x, z, y){
  let top = 0;
  for(const c of colliders)
    if(x > c.minx && x < c.maxx && z > c.minz && z < c.maxz && c.maxy <= y + 0.05 && c.maxy > top) top = c.maxy;
  return top;
}
/* the burning blob on its way down: a hot core, a glow, a streak above it */
function makeFireDrop(){
  const g = new THREE.Group(), add = (geo, color, opacity, y)=>{
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent:true, opacity, depthWrite:false, blending:THREE.AdditiveBlending }));
    m.position.y = y; g.add(m); return m; };
  add(new THREE.SphereGeometry(0.16, 10, 8), 0xfff0b0, 0.95, 0);
  add(new THREE.SphereGeometry(0.34, 12, 8), 0xff6a14, 0.45, 0);
  add(new THREE.ConeGeometry(0.22, 1.4, 10, 1, true), 0xff5a10, 0.4, 0.75);
  add(new THREE.ConeGeometry(0.1, 0.8, 8, 1, true), 0xffd080, 0.7, 0.45);
  return g;
}
/* `from`: the height it started at, when the server has already found where
   it lands (`y`). Without it, `y` is where it started and it finds the top. */
function spawnGroundFire(x, y, z, opt, from){
  if(from === undefined){ from = y || 0; y = fireFloor(x, z, from + 0.1); }
  y = y || 0;
  const drop = from - y, fallMs = drop > FIRE_FALL.minDrop ? Math.sqrt(2 * drop / FIRE_FALL.g) * 1000 : 0;
  while(groundFires.length >= GFIRE.max) removeGroundFire(groundFires[0]);
  const FR = (opt && opt.r) || GFIRE.radius;
  const g = new THREE.Group(); g.position.set(x, y, z);   // on the top it fell onto
  const flat = (r, color, opacity, y)=>{
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24),
      new THREE.MeshBasicMaterial({ color, transparent:true, opacity, depthWrite:false }));
    m.rotation.x = -Math.PI/2; m.position.y = y; g.add(m); return m;
  };
  const disc  = flat(FR,      0xff4a08, 0.55, 0.02);   // outer pool
  const inner = flat(FR*0.55, 0xffb020, 0.75, 0.03);   // hot centre
  const grow  = FR/GFIRE.baseRadius;
  const count = Math.max(7, Math.round(7*grow));       // keep the pool populated
  const ts    = Math.sqrt(grow);                       // flames grow, but slower
  const tongues = [];
  for(let i=0;i<count;i++){
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.17*ts, 0.62*ts, 6),
      new THREE.MeshBasicMaterial({ color:i%2?0xff8a12:0xff3d05, transparent:true, opacity:0.8, depthWrite:false }));
    // golden-angle spread so they scatter instead of forming a visible ring
    const ang = i*2.39996, r = FR*Math.sqrt((i+0.5)/count)*0.85;
    m.position.set(Math.cos(ang)*r, 0.31*ts, Math.sin(ang)*r);
    g.add(m); tongues.push(m);
  }
  scene.add(g);
  const now = performance.now();
  const f = { g, disc, inner, tongues, until:now+fallMs+((opt && opt.ms) || GFIRE.ms), t:Math.random()*10, landAt: now + fallMs,
              r: FR, dps: (opt && opt.dps) || GFIRE.dps, lingerDps: (opt && opt.lingerDps) || GFIRE.lingerDps, lingerMs: (opt && opt.lingerMs) || GFIRE.lingerMs };
  if(fallMs){
    g.visible = false;
    f.drop = makeFireDrop(); f.drop.position.set(x, from, z); f.from = from; scene.add(f.drop);
  } else Sfx.ignite({ x, z });            // heard from where it lands, in a match or on the range
  groundFires.push(f);
  return f;
}
function removeFireDrop(f){
  if(!f.drop) return;
  scene.remove(f.drop);
  f.drop.traverse(o=>{ if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  f.drop = null;
}
function removeGroundFire(f){
  removeFireDrop(f);
  scene.remove(f.g);
  f.g.traverse(o=>{ if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  const i = groundFires.indexOf(f); if(i>=0) groundFires.splice(i,1);
}
function clearGroundFires(){ while(groundFires.length) removeGroundFire(groundFires[0]); }
function updateGroundFires(dt){
  const now = performance.now();
  for(let i=groundFires.length-1;i>=0;i--){
    const f = groundFires[i], left = f.until-now;
    if(left <= 0){ removeGroundFire(f); continue; }
    if(f.drop){                                        // still falling, plumb
      if(now < f.landAt){
        const t = (now - (f.landAt - Math.sqrt(2 * (f.from - f.g.position.y) / FIRE_FALL.g) * 1000)) / 1000;
        f.drop.position.y = Math.max(f.g.position.y, f.from - 0.5 * FIRE_FALL.g * t * t);
        f.drop.rotation.y += dt * 9;
        continue;
      }
      removeFireDrop(f); f.g.visible = true;
      Sfx.ignite({ x: f.g.position.x, z: f.g.position.z });
    }
    f.t += dt*7;
    const fade = Math.min(1, left/GFIRE.fadeMs);       // ease out at the end
    f.tongues.forEach((m,k)=>{
      const sc = 0.7+Math.sin(f.t+k*1.9)*0.3;
      m.scale.set(sc, 1+Math.sin(f.t*1.4+k)*0.45, sc);
      m.material.opacity = (0.55+Math.sin(f.t*1.7+k)*0.25)*fade;
    });
    f.disc.material.opacity  = (0.45+Math.sin(f.t*0.9)*0.12)*fade;
    f.inner.material.opacity = (0.65+Math.sin(f.t*1.2)*0.15)*fade;
  }
}

/* ---- Smoke cloud: the smoke bolt's payload ----
   Deliberately cheap. The expensive way to do smoke is hundreds of large
   transparent sprites, and the cost lands exactly when you stand inside it —
   the screen fills with overlapping transparent layers. This is a couple of
   dozen low-opacity spheres instead, no particle system and no lights, and
   they thin out as the camera gets close so being inside is cheaper than
   looking at it from outside.
   Anyone who walks in is MARKED for markMs: the thrower sees them through
   walls, and the timer renews for as long as they stay in the cloud. */
const SMOKEFX = { ms:10000, radius:5.5, puffs:22, fadeMs:1500, markMs:4000, top:3.4 };
const smokes = [];
function spawnSmoke(x, y, z, byId){
  Sfx.hiss({ x, z });
  while(smokes.length >= 8) removeSmoke(smokes[0]);
  const g = new THREE.Group(); g.position.set(x, y||0, z);   // sits where the bolt stopped
  const puffs = [];
  for(let i=0;i<SMOKEFX.puffs;i++){
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.25+Math.random()*0.75, 8, 8),
      new THREE.MeshLambertMaterial({ color:0x9aa0a8, transparent:true, opacity:0.0, depthWrite:false }));
    // golden angle, packed low and wide so it reads as a ground cloud
    const ang = i*2.39996, r = SMOKEFX.radius*Math.sqrt((i+0.5)/SMOKEFX.puffs)*0.8;
    m.position.set(Math.cos(ang)*r, 0.5+Math.random()*1.9, Math.sin(ang)*r);
    m.userData.baseY = m.position.y;
    m.userData.spin = (Math.random()-0.5)*0.5;
    g.add(m); puffs.push(m);
  }
  scene.add(g);
  const sm = { g, puffs, x, y:y||0, z, by:byId||null, born:performance.now(),
               until:performance.now()+SMOKEFX.ms, t:Math.random()*10 };
  smokes.push(sm);
  return sm;
}
function removeSmoke(sm){
  scene.remove(sm.g);
  sm.g.traverse(o=>{ if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  const i = smokes.indexOf(sm); if(i>=0) smokes.splice(i,1);
}
function clearSmoke(){ while(smokes.length) removeSmoke(smokes[0]); }
/* Is this point inside any cloud? Height matters, so someone on top of a
   crate above the smoke is not tagged. Returns the cloud, or null. */
/* Is this point standing in a fire pool? Mirrors smokeAt, including the
   height check so someone up on a crate is clear of it. */
function fireAt(x, y, z){
  for(const f of groundFires){
    if(f.drop) continue;                          // not landed yet
    const fy = f.g.position.y;                    // a pool can sit on a crate
    if(y < fy - 0.6 || y > fy + GFIRE.top) continue;
    if(Math.hypot(x-f.g.position.x, z-f.g.position.z) <= (f.r || GFIRE.radius)) return f;
  }
  return null;
}
function smokeAt(x, y, z){
  for(const sm of smokes){
    const sy = sm.y || 0;                         // a cloud can sit on a crate
    if(y < sy - 0.6 || y > sy + SMOKEFX.top) continue;
    if(Math.hypot(x-sm.x, z-sm.z) <= SMOKEFX.radius) return sm;
  }
  return null;
}
function updateSmoke(dt){
  const now = performance.now();
  for(let i=smokes.length-1;i>=0;i--){
    const sm = smokes[i], left = sm.until-now;
    if(left <= 0){ removeSmoke(sm); continue; }
    sm.t += dt;
    const grow = Math.min(1, (now-sm.born)/900);                  // billow out
    const fade = Math.min(1, left/SMOKEFX.fadeMs) * grow;
    // thin the cloud out when the camera is inside it: fill rate is the only
    // real cost here, and that is when it bites
    const d = Math.hypot(camera.position.x-sm.x, camera.position.z-sm.z);
    const near = Math.max(0.35, Math.min(1, (d-1.5)/(SMOKEFX.radius*0.8)));
    sm.g.scale.setScalar(0.55+0.45*grow);
    sm.puffs.forEach((m,k)=>{
      m.position.y = m.userData.baseY + Math.sin(sm.t*0.6+k)*0.12;
      m.rotation.y += m.userData.spin*dt;
      m.material.opacity = 0.24*fade*near;
    });
  }
  updateSmokeVeil();      // runs with no clouds too, so it can ease back out
}

/* ---- Standing inside the smoke ----
   From the inside the puffs give you nothing: you are inside those spheres,
   which are front-face only and so cull to nothing, and they are thinned down
   near the camera anyway to save fill rate. Rather than fight that with more
   geometry, draw a flat veil across the view — ONE camera-attached quad.
   Deliberately not a blur: backdrop-filter or a blur pass re-reads the whole
   framebuffer every frame, which is the exact cost we are avoiding, and a
   blur hides people worse because movement still reads through it.
   It sits at z=-1 so your own weapon (at ~0.55) stays in front of it, and at
   renderOrder 850 so detection silhouettes (900) still show through — your
   passive keeps working in smoke. */
let smokeVeil = null;
function ensureSmokeVeil(){
  if(smokeVeil) return smokeVeil;
  smokeVeil = new THREE.Mesh(new THREE.PlaneGeometry(1,1),
    new THREE.MeshBasicMaterial({ color:0x9aa0a8, transparent:true, opacity:0,
      depthTest:false, depthWrite:false }));
  smokeVeil.position.z = -1;
  smokeVeil.renderOrder = 850;
  smokeVeil.frustumCulled = false;
  smokeVeil.visible = false;
  camera.add(smokeVeil);
  return smokeVeil;
}
function updateSmokeVeil(){
  const v = ensureSmokeVeil(), mat = v.material;
  // 0 at the edge of a cloud, 1 dead centre; the deepest cloud wins
  let depth = 0;
  for(const sm of smokes){
    const sy = sm.y || 0;
    if(camera.position.y < sy - 0.6 || camera.position.y > sy + SMOKEFX.top) continue;
    const d = Math.hypot(camera.position.x - sm.x, camera.position.z - sm.z);
    if(d < SMOKEFX.radius) depth = Math.max(depth, 1 - d/SMOKEFX.radius);
  }
  const target = Math.min(1, depth*1.6) * 0.94;   // near-opaque before the centre
  mat.opacity += (target - mat.opacity) * 0.18;   // ease, so walking in isn't a snap
  if(mat.opacity < 0.004) mat.opacity = 0;
  v.visible = mat.opacity > 0;
  if(!v.visible) return;
  // fill the frustum at whatever FOV we are on (ADS and sprint both move it)
  const h = 2 * Math.tan(camera.fov * Math.PI/360);
  v.scale.set(h * camera.aspect * 1.15, h * 1.15, 1);
}

/* ---- Marked opponents: drawn through walls, for the thrower only ----
   depthTest:false is what puts the silhouette over the geometry; renderOrder
   keeps it behind your own viewmodel (switchWeapon pushes that to 1000). */
const MARK_SMOKE = 0x27ff9e;     // you tagged them by walking them through smoke
const MARK_LAMP  = 0xffe23a;     // in 典狱长's searchlight, walls or no walls (warden.js wdLit)
const MARK_HEARD = 0xffd15a;     // your passive heard them open fire
const MARK_FELT = 0xff2222;      // 深蓝 in his rage: they just hit him (sineva.js)
const MARK_FOCUS = 0xff8a3d;     // Aseed's G: within 40m, or fired within 80m, while it runs
/* Does Aseed's focus show this one? Enemies only, while it runs. */
function focusSees(o, x, z){
  if(!focusOn()) return false;
  if(o.id != null && (focusHeard.get(o.id) || 0) > performance.now()) return true;
  return Math.hypot(x - me.x, z - me.z) <= FOCUS.sight;
}
/* Shared, for the tracer's reason: a mark made and disposed per tag let its
   shader program be deleted and recompiled the next time anyone was tagged. */
const MARK_MAT = {}, MARK_GEO = {};
function makeMarkFx(parent, color){
  const c = color||MARK_SMOKE;
  const mat = MARK_MAT[c] || (MARK_MAT[c] = new THREE.MeshBasicMaterial({ color: c, transparent:true,
    opacity:0.5, depthTest:false, depthWrite:false }));
  if (!MARK_GEO.body){ MARK_GEO.body = new THREE.CylinderGeometry(0.4,0.4,1.45,10); MARK_GEO.head = new THREE.SphereGeometry(0.29,10,10); }
  const g = new THREE.Group();
  const body = new THREE.Mesh(MARK_GEO.body, mat);
  body.position.y = 0.82;
  const head = new THREE.Mesh(MARK_GEO.head, mat);
  head.position.y = 1.76;
  g.add(body); g.add(head);
  g.traverse(o=>{ o.renderOrder = 900; o.frustumCulled = false; });
  parent.add(g);
  return g;
}
function clearMark(e){
  if(!e.mark) return;
  e.mesh.remove(e.mark);          // the parts are shared (makeMarkFx): nothing to dispose
  e.mark = null;
}
/* One place decides who is lit up: local bots are tested against the clouds
   here, networked players arrive already marked by the server. */
/* The passive reveals PEOPLE who make a noise, and nothing else. It used to
   also draw fire pools and smoke clouds through walls, on the reading that
   those stand in for "traps" — but traps are not in the game yet, so that was
   inventing a feature. Kept as a no-op rather than deleted so the call sites
   stay honest about where it would go back in. */
function revealHazards(on){ /* intentionally does nothing: no traps yet */ }
function updateMarks(){
  const now = performance.now();
  for(const b of localBots){
    // stationary targets, so a pool landing on one keeps burning it
    const pool = b.alive && fireAt(b.x, botY(b), b.z);
    if(pool){
      if(!b.burnUntil) b.burnNext = now + 1000;
      b.burnUntil = now + GFIRE.graceMs;               // renews while it stands in it
      b.burnDps = Math.max(b.burnDps||0, pool.dps || GFIRE.dps);   // a pool never slows a fiercer burn
      if(!b.fire) b.fire = makeBurnFx(b.mesh);
      b.inFire = pool;
    } else if(b.inFire){
      // walked out still alight, at the lower lingering rate
      const was = b.inFire; b.inFire = false;
      if(b.burnDps === (was.dps || GFIRE.dps)) b.burnDps = was.lingerDps || GFIRE.lingerDps;
      const until = now + (was.lingerMs || GFIRE.lingerMs);
      if((b.burnUntil||0) < until) b.burnUntil = until;
      if(!b.burnNext || b.burnNext > now + 1000) b.burnNext = now + 1000;
    }
    if(b.alive && smokeAt(b.x, 0, b.z)) b.markedUntil = now + SMOKEFX.markMs;
    /* Silvars' Linked Sight marks a target too, in its own colour */
    const smokedB = b.alive && (b.markedUntil||0) > now, linkedB = b.alive && isLinked(b);
    const focusB = b.alive && focusSees(b, b.x, b.z);
    const litB = b.alive && typeof wdLit === 'function' && wdLit(b, b.x, botY(b), b.z, botS(b));
    const wantB = litB ? MARK_LAMP : smokedB ? MARK_SMOKE : focusB ? MARK_FOCUS : linkedB ? MARK_LINK : null;
    if(wantB && (!b.mark || b.markColor !== wantB)){ clearMark(b); b.mark = makeMarkFx(b.mesh, wantB); b.markColor = wantB; }
    else if(!wantB && b.mark){ clearMark(b); b.markColor = null; }
  }
  for(const o of others.values()){
    // two ways to see someone through a wall: you smoked them, or your passive
    // heard them shoot. Smoke wins the colour if both are true.
    const smoked = o.mesh.visible && o.markedBy && o.markedBy === myId;
    const heard  = o.mesh.visible && detectTarget === o.id;
    const linked = o.mesh.visible && isLinked(o);           // Silvars: his team sees them
    const focus  = o.mesh.visible && !isMate(o) && focusSees(o, o.mesh.position.x, o.mesh.position.z);   // Aseed's G
    const felt   = o.mesh.visible && typeof svSees === 'function' && svSees(o.id);
    const lamp   = o.mesh.visible && !isMate(o) && typeof wdLit === 'function' && wdLit(o, o.mesh.position.x, o.mesh.position.y, o.mesh.position.z);   // 典狱长's X
    const want   = felt ? MARK_FELT : lamp ? MARK_LAMP : smoked ? MARK_SMOKE : heard ? MARK_HEARD : focus ? MARK_FOCUS : linked ? MARK_LINK : null;
    if(want && (!o.mark || o.markColor !== want)){
      clearMark(o); o.mark = makeMarkFx(o.mesh, want); o.markColor = want;
    } else if(!want && o.mark){ clearMark(o); o.markColor = null; }
    // someone who is alight should look it — the server tells us who is
    const lit = o.mesh.visible && o.tburn;
    if(lit && !o.fire) o.fire = makeBurnFx(o.mesh);
    else if(!lit && o.fire) clearBurnFx(o);
    if(o.fire) updateBurnFx(o.fire, 1/60);
  }
}

/* ===================== FLAMING ARROWS (crossbow) =====================
   Real projectiles, not hitscan. In target practice the client simulates
   them; in multiplayer the server does, and we just render what it sends. */
const arrows = [];                 // locally simulated (target practice)
const arrowGfx = new Map();        // id -> mesh, for server-driven arrows
/* A bolt is simulated on the camera axis so it lands on the crosshair, but
   that is not where a crossbow is. The next bolt WE fire is drawn starting
   at the barrel and slides onto its true path over BOLT_SHOW seconds — long
   enough to read as leaving the weapon, short enough that by the time the
   bolt matters it is exactly where the server says. Only our own bolts need
   this: everyone else's already look right from across the arena. */
const BOLT_SHOW = 0.18;
const arrowOwn = new Map();        // arrow id -> its launch offset, if ours
let ownBolt = null;                // { off: Vector3, at: ms } awaiting its arrow
function noteOwnBolt(off){ ownBolt = { off, at: performance.now() }; }
/* Claim the first unseen arrow that appears right after we fired. */
function boltVisualOffset(id, pos){
  let e = arrowOwn.get(id);
  if(!e){
    if(ownBolt && performance.now() - ownBolt.at < 400 && pos.distanceTo(
         camera.position) < 12){
      e = { off: ownBolt.off, at: ownBolt.at }; ownBolt = null;
    } else { e = { off: null }; }
    arrowOwn.set(id, e);
  }
  if(!e.off) return null;
  const k = 1 - (performance.now() - e.at) / 1000 / BOLT_SHOW;
  return k > 0 ? e.off.clone().multiplyScalar(k) : null;
}
/* A BOLT IS BUILT FROM SHARED PARTS, AND CARRIES NO LIGHT.
   It used to carry a PointLight. Adding a light to the scene changes the
   scene's light count, and three recompiles EVERY material when that
   changes - so each crossbow bolt recompiled the whole lit arena on the way
   out and again when it landed: 16 shader programs per bolt, counted, where
   a rifle round costs none now. The glow it gave the walls was "subtle"
   by its own comment; the drawn flame is what anyone sees.
   The geometry and materials are made once and shared by every bolt, for
   the tracer's reason: a material made and disposed per bolt lets its
   shader program be deleted and recompiled. Smoke bolts get their own
   shared set rather than recolouring the fire one, which with shared
   materials would turn every burning bolt grey. */
const ARROW_GEO = {}, ARROW_MAT = {};
function arrowParts(){
  if (ARROW_GEO.shaft) return;
  const keepG = g => (g.userData.keep = true, g), keepM = m => (m.userData.keep = true, m);
  ARROW_GEO.shaft = keepG(new THREE.CylinderGeometry(0.035,0.035,0.75,6));
  ARROW_GEO.head  = keepG(new THREE.ConeGeometry(0.075,0.22,8));
  ARROW_GEO.flame = keepG(new THREE.SphereGeometry(0.3,10,10));
  ARROW_GEO.core  = keepG(new THREE.SphereGeometry(0.15,10,10));
  ARROW_GEO.trail = [0,1,2,3].map(i => keepG(new THREE.SphereGeometry(0.2-i*0.04,8,8)));
  const set = (flame, core, trailA, trailB) => ({
    shaft: keepM(new THREE.MeshBasicMaterial({color:0x2a2018})),
    head:  keepM(new THREE.MeshBasicMaterial({color:0xffd9a0})),
    flame: keepM(new THREE.MeshBasicMaterial({color:flame, transparent:true, opacity:0.8, depthWrite:false})),
    core:  keepM(new THREE.MeshBasicMaterial({color:core})),
    trail: [0,1,2,3].map(i => keepM(new THREE.MeshBasicMaterial({color:i<2?trailA:trailB, transparent:true, opacity:0.55-i*0.11, depthWrite:false}))),
  });
  ARROW_MAT.fire  = set(0xff5a05, 0xffe9a0, 0xff7a16, 0xcf3a06);
  ARROW_MAT.smoke = set(0x8d939b, 0xd7dbe0, 0x7c828a, 0x7c828a);
}
function makeArrowMesh(){
  arrowParts();
  const M = ARROW_MAT.fire, g=new THREE.Group();
  const shaft=new THREE.Mesh(ARROW_GEO.shaft, M.shaft);
  shaft.rotation.x=Math.PI/2; g.add(shaft);
  const head=new THREE.Mesh(ARROW_GEO.head, M.head);
  head.rotation.x=-Math.PI/2; head.position.z=-0.45; g.add(head);
  // Flame built from SOLID layers, not additive — additive orange is invisible
  // against a bright sky/floor, which is why the fire couldn't be seen.
  const flame=new THREE.Mesh(ARROW_GEO.flame, M.flame);
  flame.position.z=-0.18; g.add(flame);
  const core=new THREE.Mesh(ARROW_GEO.core, M.core);
  core.position.z=-0.2; g.add(core);
  // a short trail of shrinking embers so it reads as a streak in flight
  const trail=[];
  for(let i=0;i<4;i++){
    const t=new THREE.Mesh(ARROW_GEO.trail[i], M.trail[i]);
    t.position.z = 0.18 + i*0.22; g.add(t); trail.push(t);
  }
  g.userData={flame,core,trail};
  return g;
}
function aimArrow(mesh,vel){ const p=mesh.position;
  mesh.lookAt(p.x+vel.x, p.y+vel.y, p.z+vel.z); }      // model points -Z
function flickerArrow(mesh,t){ const u=mesh.userData; if(!u||!u.flame) return;
  const f=0.85+Math.sin(t*0.04)*0.18;
  u.flame.scale.setScalar(f);
  if(u.core) u.core.scale.setScalar(0.9+Math.sin(t*0.07)*0.15);
  if(u.trail) u.trail.forEach((s,i)=> s.scale.setScalar(0.8+Math.sin(t*0.05+i)*0.22)); }
/* Flames that engulf a burning target: several solid tongues of fire up the
   body plus a light, so it's unmistakable even against a bright background. */
function makeBurnFx(parent){
  const g=new THREE.Group();
  const tongues=[];
  for(let i=0;i<6;i++){
    const m=new THREE.Mesh(new THREE.ConeGeometry(0.13,0.44,6),
      new THREE.MeshBasicMaterial({ color:i%2?0xff8a12:0xff3d05, transparent:true, opacity:0.8, depthWrite:false }));
    const ang=(i/6)*Math.PI*2;
    // kept around the torso/legs so the head stays clear for headshots
    m.position.set(Math.cos(ang)*0.22, 0.5+(i%3)*0.27, Math.sin(ang)*0.22);
    g.add(m); tongues.push(m);
  }
  // no point light here: without tone mapping it just blows the ground out
  // to a white disc. The flame meshes themselves read fine on their own.
  g.userData={tongues, t:Math.random()*10};
  parent.add(g);
  return g;
}
function updateBurnFx(fx,dt){
  const u=fx.userData; if(!u||!u.tongues) return;
  u.t+=dt*9;
  u.tongues.forEach((m,i)=>{
    const f=0.75+Math.sin(u.t+i*1.7)*0.35;
    m.scale.set(f,1.1+Math.sin(u.t*1.3+i)*0.4,f);
    m.material.opacity=0.6+Math.sin(u.t*1.6+i)*0.28;
  });
}
/* A smoke bolt is the same mesh as a fire bolt, just cold: grey canister, no
   flame colour, no light. Every arrow builds its own materials, so tinting one
   never touches another. Used by the local sim AND by server-driven arrows —
   without the latter, smoke bolts arrived looking like they were on fire. */
function tintSmokeBolt(mesh){
  const u = mesh.userData; if(!u || !u.flame) return;
  /* Swap to the shared smoke set; recolouring would recolour every bolt. */
  arrowParts(); const S = ARROW_MAT.smoke;
  u.flame.material = S.flame; u.core.material = S.core;
  u.trail.forEach((t,i)=> t.material = S.trail[i]);
}
/* `vis` is where the barrel is relative to the bolt's true path. The bolt
   is SIMULATED on the aim line so it goes where the crosshair points; the
   mesh starts at the muzzle and slides onto that line over BOLT_SHOW, so it
   still looks like it leaves the crossbow. Server-driven arrows get the same
   treatment in session.js; this is the practice range's copy. */
function placeArrow(a){
  a.mesh.position.copy(a.pos);
  if(!a.vis) return;
  const k = 1 - (performance.now() - a.visAt) / 1000 / BOLT_SHOW;
  if(k > 0) a.mesh.position.addScaledVector(a.vis, k); else a.vis = null;
}
function spawnLocalArrow(origin,dir,w,ric,vis){
  const mesh=makeArrowMesh(); scene.add(mesh);
  if(w.kind==='smoke') tintSmokeBolt(mesh);
  const a={ mesh, pos:origin.clone(), vel:dir.clone().multiplyScalar(w.speed),
            bounces: ric?1:0, life:5, w,       // damage is picked at impact, by zone
            vis: vis ? vis.clone() : null, visAt: performance.now() };
  placeArrow(a); aimArrow(mesh,a.vel); arrows.push(a); return a;
}
function removeArrow(a){ scene.remove(a.mesh); const i=arrows.indexOf(a); if(i>=0) arrows.splice(i,1); }
/* Step locally-simulated arrows: gravity, wall bounce, target hits. */
const _aray = new THREE.Raycaster();
function updateArrows(dt){
  const t=performance.now();
  for(let i=arrows.length-1;i>=0;i--){
    const a=arrows[i];
    // out of time mid-air: fizzle onto the ground beneath rather than vanish
    a.life-=dt;
    if(a.life<=0){
      if(a.w.kind==='smoke') spawnSmoke(a.pos.x, 0, a.pos.z, myId);
      else spawnGroundFire(a.pos.x, a.pos.y, a.pos.z);   // falls onto what is under it
      removeArrow(a); continue;
    }
    a.vel.y -= 9*dt;                                  // slight drop
    const step=a.vel.clone().multiplyScalar(dt);
    const dist=step.length();
    const dir=step.clone().normalize();
    // walls first
    _aray.set(a.pos, dir); _aray.far=dist;
    const hit=_aray.intersectObjects(wallMeshes,false)[0];
    // the floor, as a distance along this step (it was never tested before —
    // arrows simply fell through and expired, leaving nothing behind)
    let floorT = Infinity;
    if(step.y < 0 && a.pos.y > 0.02) floorT = ((a.pos.y-0.02)/(-step.y))*dist;
    // targets (local bots)
    let bestT=Infinity, bestBot=null, head=false;
    for(const b of localBots){ if(!b.alive) continue;
      // bots stand, so stance 0; the head matches HITBOX, as the guns' does —
      // it was r0.34 here against the fitted r0.19 and would have handed out
      // head hits for centre mass now that the head is worth more
      const hd=HITBOX.head[0];
      const bs=botS(b), by=botY(b);
      const body=raySphere(a.pos,dir,b.x,by+1.05*bs,b.z,0.6*bs), hh=raySphere(a.pos,dir,b.x,by+hd[0]*bs,b.z,hd[1]*bs);
      // a head hit wins outright; it overlaps the body sphere by 14cm and
      // nearest-entry would give that band to the bigger one
      const tt=Math.min(hh,body), hs=hh<Infinity;
      if(tt<bestT){bestT=tt;bestBot=b;head=hs;} }
    // what this bolt leaves behind where it lands
    const payload = (px,py,pz)=> a.w.kind==='smoke' ? spawnSmoke(px,py,pz,myId) : spawnGroundFire(px,py,pz);
    if(bestBot && bestT<=dist && bestT<=floorT && (!hit || bestT<hit.distance)){
      if(a.w.kind==='smoke') payload(bestBot.x, 0, bestBot.z);   // no damage, just cover
      else igniteLocalBot(bestBot, head ? a.w.headDmg : a.w.bodyDmg, a.w, head);
      removeArrow(a); continue;
    }
    if(hit && hit.distance<=floorT){
      if(a.bounces>0 && hit.face){                    // RICOCHET: reflect once
        a.bounces--;
        const n=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        a.vel.reflect(n).multiplyScalar(BOUNCE.keep);
        a.life = Math.min(a.life, BOUNCE.lifeS);      // spent after the bank
        a.pos.copy(hit.point).addScaledVector(n,0.06);
        placeArrow(a); aimArrow(a.mesh,a.vel);
        Sfx.hit();
        continue;
      }
      /* Only a TOP face holds a bolt. A wall, the side of a crate or the roof
         stops it dead and it falls straight down from there — nothing hangs
         in mid-air. */
      const n2 = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
      if(!(n2 && n2.y > 0.5)){
        a.pos.copy(hit.point).addScaledVector(dir, -0.08);
        a.vel.set(0,0,0);                     // gravity takes it from here
        placeArrow(a); aimArrow(a.mesh, new THREE.Vector3(0,-1,0));
        continue;
      }
      payload(hit.point.x, Math.max(0, hit.point.y), hit.point.z);   // landed on top
      removeArrow(a); continue;
    }
    if(floorT <= dist){                               // reached the floor
      const fx = a.pos.x + dir.x*floorT, fz = a.pos.z + dir.z*floorT;
      // the floor is this test rather than a collider box, so it needs its
      // own ricochet branch or a banked shot dies on the ground
      if(a.bounces > 0){
        a.bounces--;
        a.pos.set(fx, 0.02, fz);
        a.vel.y = Math.abs(a.vel.y)*BOUNCE.keep;
        a.vel.x *= BOUNCE.keep; a.vel.z *= BOUNCE.keep;
        a.life = Math.min(a.life, BOUNCE.lifeS);
        placeArrow(a); aimArrow(a.mesh,a.vel);
        Sfx.hit();
        continue;
      }
      payload(fx, 0, fz);
      removeArrow(a); continue;
    }
    a.pos.add(step); placeArrow(a); aimArrow(a.mesh,a.vel); flickerArrow(a.mesh,t);
  }
  // burn damage on local targets
  for(const b of localBots){
    if(!b.alive || !b.burnUntil) continue;
    if(t>b.burnUntil){ extinguish(b); continue; }
    if(b.fire) updateBurnFx(b.fire, dt);              // flicker the flames
    if(t>=(b.burnNext||0)){
      b.burnNext=t+1000; b.hp-=b.burnDps||6;
      if(b.hp<=0 && b.alive){ b.alive=false; b.mesh.visible=false; extinguish(b);
        localKills++; creditKill(); updateHUD(); setTimeout(()=>respawnLocalBot(b),2000); }
    }
  }
  updateGroundFires(dt);
  updateSmoke(dt);
  updateMarks();
}
/* Kill the flames AND drop the reference. Without this a bot that dies while
   burning keeps the fx group parented to its mesh, and respawnLocalBot makes
   that mesh visible again — so it comes back permanently on fire. */
function clearBurnFx(e){
  if(!e.fire) return;
  e.mesh.remove(e.fire);
  e.fire.traverse(o=>{ if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  e.fire = null;
}
function extinguish(b){
  clearMark(b);
  clearBurnFx(b);
  b.burnDps = 0; b.burnUntil = 0; b.inFire = false;
}
function igniteLocalBot(b,dmg,w,head){
  b.hp-=dmg; hitmark(head ? 'head' : 'torso'); Sfx.hit(head ? 'head' : 'torso');
  spawnGroundFire(b.x, botY(b), b.z);                 // the pool it leaves underfoot
  b.burnUntil=performance.now()+w.burnMs; b.burnNext=performance.now()+1000; b.burnDps=w.burnDps;
  if(!b.fire) b.fire = makeBurnFx(b.mesh);            // visible flames on the target
  if(b.hp<=0 && b.alive){ b.alive=false; b.mesh.visible=false; extinguish(b);
    localKills++; creditKill(); updateHUD(); setTimeout(()=>respawnLocalBot(b),2000); }
}

const MAX_TRACERS = 48;   // hard cap so a stuck frame can never grow this unbounded
/* Where the viewmodel's barrel actually is, in world space. The gun group is
   a child of the camera and the bob/sway/recoil code writes gun.position
   every frame, so this follows the weapon as it moves — which is the point:
   a tracer drawn from the camera leaves your face, and worse, stays put while
   the gun bobs around it. updateMatrixWorld because a shot can land between
   renders, when the group's world matrix is a frame stale. */
const _muzzle = new THREE.Vector3();
function muzzleWorld(){
  gun.updateMatrixWorld();
  return _muzzle.set(0, 0, -0.55).applyMatrix4(gun.matrixWorld);
}
/* The shot itself still starts at the CAMERA — that is what the crosshair
   points at and what the server tests — but the line is drawn from the
   muzzle to the far end of that same ray, so it leaves the barrel and
   converges on where you are aiming. */
/* TRACERS ARE POOLED, AND THAT IS WHAT STOPPED THE TRIGGER LAGGING.
   Every shot used to build a Line with a new geometry and a new material,
   and throw both away 60ms later. A rifle round lives 60ms and they are
   95ms apart, so for a moment between shots NO tracer material existed -
   and when the last material using a shader program is disposed, three
   deletes the program. The next shot compiled it again. Counted with the
   GL calls hooked: 20 rifle rounds, 20 shader programs compiled and 20
   deleted; idle, none. A compile is one of the slowest things a browser
   does on the main thread, slower still on Windows where every shader is
   translated to Direct3D first, and it landed on every trigger pull.
   Now MAX_TRACERS lines are built once, each with its own material (they
   fade one by one, so they cannot share one), and are only ever re-aimed
   and hidden. Nothing is created per shot, so there is nothing to compile,
   allocate or collect. */
const tracerPool = [];
function addTracer(o,dir,len,from){
  // retire the oldest if we somehow hit the cap (e.g. held trigger + 8-pellet shotgun)
  if(tracers.length >= MAX_TRACERS) disposeTracer(tracers.shift());
  let line = tracerPool.pop();
  if(!line){
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    line = new THREE.Line(geo, new THREE.LineBasicMaterial({color:0xffee88,transparent:true,opacity:0.9}));
    line.frustumCulled = false;            // two points that move every shot: a stale bounding sphere would cull it
    scene.add(line);
  }
  const s = from || o, p = line.geometry.attributes.position;
  p.setXYZ(0, s.x, s.y, s.z);
  p.setXYZ(1, o.x + dir.x*len, o.y + dir.y*len, o.z + dir.z*len);
  p.needsUpdate = true;
  line.material.opacity = 0.9; line.visible = true;
  tracers.push({line,life:0.06}); }
/* Back to the pool, not disposed: see above. */
function disposeTracer(t){ if(!t) return; t.line.visible = false; tracerPool.push(t.line); }
/* The pool makes every shot after the first free; this makes the first one
   free too - by drawing a tracer and the muzzle flash on the first frame of
   play, through the NORMAL render path, where nobody can see them.
   It has to be the normal path. renderer.compile() was tried first and
   built the WRONG program: it compiles for drawing straight to the screen,
   while the game draws the scene into the post-processing chain's target,
   which changes the program's key (tone mapping, output encoding) - so the
   first real shot compiled the tracer all over again. A zero-length tracer,
   pushed as a live one, renders for a frame and then goes back to the pool
   by the ordinary route. Never culled: at this point the camera has not
   reached your spawn yet. */
function warmTracers(){
  if (tracerPool.length || tracers.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({color:0xffee88,transparent:true,opacity:0.9}));
  line.frustumCulled = false; scene.add(line);
  const f = new THREE.Vector3(0, 0, -2).applyQuaternion(camera.quaternion).add(camera.position);
  const p = geo.attributes.position; p.setXYZ(0, f.x, f.y, f.z); p.setXYZ(1, f.x, f.y, f.z);   // zero length: draws nothing
  tracers.push({ line, life: 0.02 });
}


/* ---- Grenades and explosions ----
   GREN must agree with GRENADE in server.js: a match's grenades fly on the
   server and arrive in the snapshot, the range's fly here. Either way the
   explosion is drawn and heard by boom().

   Damage is full inside `full`, falling linearly to nothing at `radius`, and
   a wall between the blast and your chest stops it — a grenade on the far
   side of a crate is not a grenade that hits you. The thrower is never hurt
   by their own, the same rule as fire pools and smoke. */
const GREN = { fuseMs:2000, gravity:14, bounce:0.22, bodyBounce:0.12, bodyR:0.45,
               friction:0.62, radius:5.5, full:1.5, dmg:90 };
const grenades = [];
const _gray = new THREE.Raycaster();
function makeGrenadeMesh(){
  /* The same frag grenade as the one in your hand (drawn.js), half again
     its real 64mm so it can be followed in the air. Visual only: the
     bounce and the blast use GREN, not the mesh. */
  if (typeof buildFragGrenade === 'function'){ const m = buildFragGrenade(); m.scale.setScalar(1.6); return m; }
  const g = new THREE.Group();
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.075,12,10), new THREE.MeshLambertMaterial({color:0x3a4a33}));
  egg.scale.set(1,1.25,1); g.add(egg);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.03,0.04,8), new THREE.MeshLambertMaterial({color:0x8e959c}));
  cap.position.y = 0.105; g.add(cap);
  return g;
}
/* `opt`: Salvo's throws. { incen:true } bursts into a big fire pool on its
   first impact; { cfg, fuseMs } is his frag (1s fuse). Blast's passes nothing. */
function spawnLocalGrenade(o, v, opt){
  const mesh = (opt && opt.incen && typeof makeIncenMesh === 'function') ? makeIncenMesh() : makeGrenadeMesh();
  if(opt && opt.incen) mesh.scale.setScalar(1.6);
  mesh.position.copy(o); scene.add(mesh);
  grenades.push({ mesh, pos:o.clone(), vel:v.clone(), at:performance.now(), incen: !!(opt && opt.incen),
                  cfg: (opt && opt.cfg) || null, fuseMs: (opt && opt.fuseMs) || (opt && opt.incen ? SALVO.incen.maxFuseMs : GREN.fuseMs) });
}
function burstIncen(g, i){
  const P = SALVO.incen.pool;
  spawnGroundFire(g.pos.x, Math.max(0, g.pos.y - 0.08), g.pos.z, { r:P.radius, ms:P.ms, dps:P.dps, lingerDps:P.lingerDps, lingerMs:P.lingerMs });
  scene.remove(g.mesh); grenades.splice(i, 1);
}
function grenadeDamage(d){
  if(d >= GREN.radius) return 0;
  if(d <= GREN.full) return GREN.dmg;
  return Math.round(GREN.dmg * (1 - (d - GREN.full) / (GREN.radius - GREN.full)));
}
/* Segment vs axis-aligned box, slab method, mirroring rayBoxHit on the
   server so a grenade behaves the same on the range as it does in a match. */
function segBoxHit(o, dir, far, r){
  let tmin=0, tmax=far, axis=-1;
  const slab=[[o.x,dir.x,r.minx,r.maxx],[o.y,dir.y,r.miny,r.maxy],[o.z,dir.z,r.minz,r.maxz]];
  for(let i=0;i<3;i++){
    const p=slab[i][0], d=slab[i][1], lo=slab[i][2], hi=slab[i][3];
    if(Math.abs(d)<1e-9){ if(p<lo||p>hi) return null; continue; }
    let t1=(lo-p)/d, t2=(hi-p)/d; if(t1>t2){ const t=t1; t1=t2; t2=t; }
    if(t1>tmin){ tmin=t1; axis=i; }
    if(t2<tmax) tmax=t2;
    if(tmin>tmax) return null;
  }
  return tmax<0 ? null : { t:tmin, axis };
}
/* A body stops a grenade -- this is the half that made one look as though it
   passed straight through someone. Bots stand in for players here, as the
   same box the server uses, and a body keeps only GREN.bodyBounce so the
   frag drops at their feet rather than skipping off them. */
function grenadeBodyHit(pos, dir, far){
  let best=null;
  for(const b of localBots){
    if(!b.alive) continue;
    const r=GREN.bodyR*botS(b), by=botY(b);
    const h=segBoxHit(pos, dir, far, { minx:b.x-r, maxx:b.x+r, miny:by, maxy:by+1.8*botS(b), minz:b.z-r, maxz:b.z+r });
    if(h && h.t>0.02 && (!best || h.t<best.t)) best=h;
  }
  return best;
}
function updateGrenades(dt){
  const now = performance.now();
  for(let i = grenades.length - 1; i >= 0; i--){
    const g = grenades[i];
    if(now - g.at >= g.fuseMs){
      if(g.incen){ burstIncen(g, i); continue; }
      const C = g.cfg || GREN;
      boom(g.pos.x, g.pos.y, g.pos.z, C.fx);
      for(const b of localBots){
        if(!b.alive) continue;
        const chest = new THREE.Vector3(b.x, botY(b) + 1.05 * botS(b), b.z);
        const d = chest.distanceTo(g.pos);
        const dmg = g.cfg ? blastDamage(C, d) : grenadeDamage(d); if(!dmg) continue;
        const dir = chest.clone().sub(g.pos).normalize();
        _gray.set(g.pos, dir); _gray.far = d;
        if(_gray.intersectObjects(wallMeshes, false).length) continue;      // cover took it
        b.hp -= dmg; hitmark(dmg >= C.dmg ? 'head' : 'torso'); Sfx.hit(dmg >= C.dmg ? 'head' : 'torso');
        if(b.hp <= 0 && b.alive){ b.alive=false; b.mesh.visible=false; extinguish(b);
          localKills++; creditKill(); updateHUD(); setTimeout(()=>respawnLocalBot(b),2000); }
      }
      scene.remove(g.mesh); grenades.splice(i, 1); continue;
    }
    g.vel.y -= GREN.gravity * dt;
    const step = g.vel.clone().multiplyScalar(dt), dist = step.length();
    if(dist > 1e-5){
      const dirv = step.clone().divideScalar(dist);
      _gray.set(g.pos, dirv); _gray.far = dist + 0.08;
      const hit = _gray.intersectObjects(wallMeshes, false)[0];
      const body = grenadeBodyHit(g.pos, dirv, dist + 0.08);
      if(g.incen && ((body && (!hit || body.t < hit.distance)) || hit)){   // the incendiary bursts on what it hits
        g.pos.addScaledVector(dirv, Math.max(0, (body && (!hit || body.t < hit.distance) ? body.t : hit.distance) - 0.08));
        burstIncen(g, i); continue;
      }
      if(body && (!hit || body.t < hit.distance)){
        g.pos.addScaledVector(dirv, Math.max(0, body.t - 0.08));
        if(body.axis===0) g.vel.x=-g.vel.x; else if(body.axis===1) g.vel.y=-g.vel.y; else g.vel.z=-g.vel.z;
        g.vel.multiplyScalar(GREN.bodyBounce);
      } else if(hit && hit.face){
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        g.pos.addScaledVector(step, Math.max(0, (hit.distance - 0.08) / dist));
        g.vel.reflect(n).multiplyScalar(GREN.bounce);
      } else g.pos.add(step);
    }
    if(g.pos.y < 0.08){                               // the floor is not a collider box
      if(g.incen){ g.pos.y = 0.08; burstIncen(g, i); continue; }
      g.pos.y = 0.08;
      if(g.vel.y < 0){ g.vel.y = -g.vel.y * GREN.bounce; g.vel.x *= GREN.friction; g.vel.z *= GREN.friction; }
      if(Math.abs(g.vel.y) < 0.6) g.vel.y = 0;
    }
    g.mesh.position.copy(g.pos);
    g.mesh.rotation.x += dt * 9; g.mesh.rotation.z += dt * 5;           // tumbling
  }
}
function clearGrenades(){ while(grenades.length){ scene.remove(grenades[0].mesh); grenades.shift(); } }
/* The blast itself: a hot flash that swells and fades, a darker puff that
   hangs a moment longer, and the sound, placed where it went off. */
const booms = [];
function boom(x, y, z, fx){   // fx: size scale for a wider blast (Salvo's frag), 1 by default
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12),
    new THREE.MeshBasicMaterial({ color:0xffb347, transparent:true, opacity:0.9, depthWrite:false }));
  const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10),
    new THREE.MeshLambertMaterial({ color:0x3a3330, transparent:true, opacity:0.55, depthWrite:false }));
  flash.position.set(x, y + 0.3, z); puff.position.set(x, y + 0.5, z);
  scene.add(flash); scene.add(puff);
  booms.push({ flash, puff, t:0, s: fx || 1 });
  Sfx.boom({ x, z });
}
function updateBooms(dt){
  for(let i = booms.length - 1; i >= 0; i--){
    const b = booms[i]; b.t += dt;
    const f = Math.min(1, b.t / 0.28), p = Math.min(1, b.t / 1.1);
    b.flash.scale.setScalar((0.4 + 3.6 * f) * b.s); b.flash.material.opacity = 0.9 * (1 - f);
    b.puff.scale.setScalar((0.8 + 2.6 * p) * b.s);  b.puff.material.opacity = 0.55 * (1 - p);
    b.puff.position.y += dt * 0.6;
    if(p >= 1){ for(const m of [b.flash, b.puff]){ scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
                booms.splice(i, 1); }
  }
}

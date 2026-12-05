/* =============================================================
   Crimson X — world.js  (3 of 10 in load order)

   The arena: procedural + photoscanned materials, floor, walls, ceiling, signage.

   WHERE THE ARENA COMES FROM: the numbers all live in maps.js, which the
   SERVER reads too. This file only turns one of those map definitions into
   geometry, through `buildArena(map)` — which can run again, so the arena
   is swappable at runtime rather than welded in place at page load. The
   server names the map in its `welcome`, and `ensureMap()` rebuilds if it is
   not the one already standing.

   Three things a rebuild has to get right, all of them learned here:
   materials are CACHED by name (a rebuild must not re-download the
   photoscans), geometry that is thrown away is DISPOSED, and `colliders` /
   `wallMeshes` are emptied in place rather than reassigned — other files
   hold a reference to those same two arrays.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after maps.js and core.js and before models.js, and
   anything it references at load time must already have run. Function
   declarations hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- Procedural textures (no asset files needed) ---- */
function canvasTex(draw, w=128, h=128, rx=1, ry=1){
  const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry); return t; }
function speckle(g,w,h,n,alpha){ for(let i=0;i<n;i++){ g.fillStyle=`rgba(${Math.random()<0.5?0:255},${Math.random()<0.5?0:255},${Math.random()<0.5?0:255},${alpha})`;
  g.fillRect(Math.random()*w, Math.random()*h, 1.5, 1.5); } }
const floorTex = canvasTex((g,w,h)=>{ g.fillStyle='#94947f'; g.fillRect(0,0,w,h); speckle(g,w,h,500,0.05);
  g.strokeStyle='rgba(60,60,50,0.35)'; g.lineWidth=2; g.strokeRect(1,1,w-2,h-2); }, 128,128, 30,30);
const crateTex = canvasTex((g,w,h)=>{ g.fillStyle='#8a6b45'; g.fillRect(0,0,w,h);
  for(let i=0;i<4;i++){ g.fillStyle=i%2?'#82653f':'#8f7049'; g.fillRect(0,i*h/4,w,h/4);
    g.strokeStyle='rgba(40,25,10,0.5)'; g.lineWidth=2; g.strokeRect(0,i*h/4,w,h/4); }
  g.strokeStyle='rgba(30,20,8,0.7)'; g.lineWidth=5; g.strokeRect(2,2,w-4,h-4);
  g.strokeStyle='rgba(255,220,160,0.12)'; g.beginPath(); g.moveTo(0,0); g.lineTo(w,h); g.moveTo(w,0); g.lineTo(0,h); g.stroke(); }, 128,128, 1,1);
const wallTex = canvasTex((g,w,h)=>{ g.fillStyle='#5a6472'; g.fillRect(0,0,w,h); speckle(g,w,h,400,0.05);
  g.strokeStyle='rgba(25,30,38,0.5)'; g.lineWidth=2;
  for(let y=0;y<h;y+=32) for(let x=0;x<w;x+=64) g.strokeRect(x+((y/32)%2)*32-32, y, 64, 32); }, 128,128, 10,2);
const blockTex = canvasTex((g,w,h)=>{ g.fillStyle='#6b7280'; g.fillRect(0,0,w,h); speckle(g,w,h,350,0.06);
  g.strokeStyle='rgba(30,34,42,0.5)'; g.lineWidth=3; g.strokeRect(3,3,w-6,h-6);
  g.fillStyle='rgba(255,209,90,0.55)'; g.fillRect(0,h-10,w,4); }, 128,128, 2,1);
const pillarTex = canvasTex((g,w,h)=>{ g.fillStyle='#707a88'; g.fillRect(0,0,w,h); speckle(g,w,h,300,0.05);
  g.strokeStyle='rgba(35,40,50,0.6)'; g.lineWidth=2;
  g.strokeRect(6,6,w-12,h-12); g.strokeRect(14,14,w-28,h-28);
  g.fillStyle='rgba(20,24,30,0.5)'; [16,w-20].forEach(x=>[16,h-20].forEach(y=>g.fillRect(x,y,5,5))); }, 128,128, 1,1);
/* Photoscanned PBR materials (Poly Haven, CC0): color + normal + roughness maps */
const texLoader = new THREE.TextureLoader();
function pbr(prefix, rx, ry, extra={}){
  const d=texLoader.load(`assets/${prefix}_diff.jpg`), n=texLoader.load(`assets/${prefix}_nor_gl.jpg`), r=texLoader.load(`assets/${prefix}_rough.jpg`);
  [d,n,r].forEach(t=>{ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry); });
  d.encoding = THREE.sRGBEncoding;
  return new THREE.MeshStandardMaterial(Object.assign({ map:d, normalMap:n, roughnessMap:r }, extra));
}

/* ---- Materials by NAME, built once and kept ----
   Boxes in maps.js name their material ('crate', 'block', 'pillar', 'wall')
   instead of carrying a hex colour the client used to look a material up by.
   The cache matters on a rebuild: pbr() starts three texture downloads per
   call, so building the arena twice without it would fetch every photoscan
   again. Textures tile by WORLD metre (see `texRepeat`), so a map of a
   different size keeps the same grain rather than stretching it. */
const MAT_CACHE = {};
/* Every arena material is STANDARD now, including the two that were Lambert.
   Lambert cannot see `scene.environment` at all — no envMap, no specular — so
   with the graded look on, the painted blocks and pillars were the only
   things in the room that stayed flat, which read as a bug rather than a
   style. The cost is a slightly heavier shader on a handful of boxes.
   `lookTag` carries each material's two personalities: the graded figures
   (real roughness, some metal on the painted steel) and the flat ones, which
   are the old values with metalness pinned at 0. */
function arenaMat(name){
  if (MAT_CACHE[name]) return MAT_CACHE[name];
  let m;
  switch (name) {
    case 'crate':  m = lookTag(pbr('crate', 1, 1),                          // real worn wood planks
                     { metalness:0,    roughness:0.82 }, { metalness:0, roughness:1 }); break;
    case 'block':  m = lookTag(new THREE.MeshStandardMaterial({ map: blockTex, roughness:0.95, metalness:0 }),
                     { metalness:0.35, roughness:0.55 }, { metalness:0, roughness:0.95 }); break;
    case 'pillar': m = lookTag(new THREE.MeshStandardMaterial({ map: pillarTex, roughness:0.95, metalness:0 }),
                     { metalness:0.25, roughness:0.62 }, { metalness:0, roughness:0.95 }); break;
    case 'wall':   m = lookTag(pbr('wall', 12, 1.2),                        // real scanned concrete
                     { metalness:0,    roughness:0.88 }, { metalness:0, roughness:1 }); break;
    /* The power station's kinds. Only the FLAT look reads these: it draws
       every box as a plain box and has no plant to put on it, so concrete
       is the wall's concrete and everything else is one of the two painted
       steels. The lit arena builds each kind properly (LIT_DRAW). */
    case 'plinth': case 'firewall':                    m = arenaMat('wall');   break;
    case 'transformer': case 'switch': case 'machine': m = arenaMat('pillar'); break;
    case 'hidden': case 'column':                      m = arenaMat('block');  break;
    default:       m = new THREE.MeshLambertMaterial({ color: 0x8a8f99 });
  }
  return (MAT_CACHE[name] = m);
}

/* ---- The arena ----
   ARENA and WH are read by loop.js (the position clamp) and session.js (bot
   placement), so they stay globals — but they are `let`, because a map may
   be a different size. Both are rewritten by buildArena.
   `colliders` and `wallMeshes` are emptied in place and never reassigned:
   effects.js, input.js, loop.js and session.js all hold this same array. */
let ARENA = 60;
let WH = 8;
let currentMap = null;
const colliders = [], wallMeshes = [];
const arenaParts = [];            // everything buildArena made, so it can be undone
let floor = null, ceiling = null;
let resupplyRing = null;

/* `userData.flat` marks the ORIGINAL arena: what LOOK: FLAT draws, and what
   every ray is tested against in either look. `userData.lit` (lighting.js)
   marks its lit twin, which is only ever looked at. arenaVis() shows one
   set or the other; anything carrying neither flag is in both. */
function addBox(x,y,z,w,h,d,matName){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), arenaMat(matName));
  m.position.set(x,y,z); m.castShadow=m.receiveShadow=true; scene.add(m);
  m.userData.flat = true;
  wallMeshes.push(m); arenaParts.push(m);
  colliders.push({minx:x-w/2,minz:z-d/2,maxx:x+w/2,maxz:z+d/2,miny:y-h/2,maxy:y+h/2}); return m; }

/* GLASS stops a player and not a shot. So it is a COLLIDER (the movement
   tests, leaning, spawning) and deliberately NOT in `wallMeshes`, which is
   what every bullet, bolt and grenade on this side is tested against; the
   server leaves it out of its ray list the same way (arenaOf). One mesh,
   drawn in both looks (no `flat` / `lit` tag), unlit and faint, and it casts
   no shadow: light goes through a window. */
function addGlass(b){
  const mat = MAT_CACHE.glass || (MAT_CACHE.glass = new THREE.MeshBasicMaterial({
    color: 0xa9cfe2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  const y = boxY(b) + b.h / 2;
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
  m.position.set(b.x, y, b.z); m.renderOrder = 2;
  scene.add(m); arenaParts.push(m);
  colliders.push({ minx: b.x - b.w/2, minz: b.z - b.d/2, maxx: b.x + b.w/2, maxz: b.z + b.d/2,
                   miny: boxY(b), maxy: boxY(b) + b.h, glass: true });
  return m;
}

/* A HANDRAIL stops a player, not a shot (MOVE_ONLY, maps.js): a collider,
   not in `wallMeshes`. In the flat look a thin steel bar; the lit arena
   draws the real posts and rails (LIT_DRAW.handrail). */
function addRail(b){
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.08, b.d), arenaMat('pillar'));
  m.position.set(b.x, boxY(b) + b.h - 0.04, b.z); m.userData.flat = true;
  scene.add(m); arenaParts.push(m);
  colliders.push({ minx: b.x - b.w/2, minz: b.z - b.d/2, maxx: b.x + b.w/2, maxz: b.z + b.d/2,
                   miny: boxY(b), maxy: boxY(b) + b.h, glass: true });
  return m;
}

/* Tiling in world metres, so the photoscans look the same on any map size.
   Foundry is 120m across and was authored at 16 repeats, hence 7.5m a tile. */
function texRepeat(metres, metresPerTile){ return metres / metresPerTile; }

/* Throw the current arena away. Geometry is per-build so it is disposed;
   MATERIALS are cached and shared, so they are deliberately left alone —
   except a sign's, which owns a canvas texture built for that one sign. */
function clearArena(){
  for (const o of arenaParts) {
    scene.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.userData.ownMaterial && o.material) {
      /* All three maps, not just the colour: the floor and roof are
         photoscans built per map, and their normal and roughness textures
         were left on the GPU by every rebuild. The lit floor shares these
         with the flat one, so each is disposed twice, which is harmless. */
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (o.material[k]) o.material[k].dispose();
      o.material.dispose();
    }
  }
  arenaParts.length = 0;
  colliders.length = 0;
  wallMeshes.length = 0;
  floor = ceiling = resupplyRing = null;
}

/* Build one map's geometry. Safe to call again: it clears first. */
function buildArena(map){
  clearArena();
  currentMap = map;
  ARENA = map.arena; WH = map.wallH;
  const span = ARENA * 2;

  /* Floor. Photoscanned concrete; metalness stays 0 because there is no
     environment map to reflect (see the Gotchas in CLAUDE.md). */
  floor = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
    lookTag(pbr('floor', texRepeat(span, 7.5), texRepeat(span, 7.5), { roughness:0.9, metalness:0.0 }),
      { metalness:0.08, roughness:0.62 }, { metalness:0, roughness:0.9 }));
  floor.rotation.x=-Math.PI/2; floor.receiveShadow=true;
  floor.userData.ownMaterial = true;      // its repeat is map-sized, so not cacheable
  floor.userData.flat = true;
  scene.add(floor); arenaParts.push(floor);

  /* Perimeter: four 2m-thick walls on the boundary, built from the SAME
     mapWallRects() the server builds its collision from rather than from four
     addBox calls carrying their own numbers. Those two agreed everywhere
     except the CORNERS — the server's walls ran a metre past each end and the
     client's stopped dead — so there was a metre of wall at each corner that
     stopped a bullet on one side and not the other. Deriving the mesh from
     the rect means the box you see is the box that is tested, by
     construction. These ARE colliders, unlike the roof. */
  for (const w of mapWallRects(map)) {
    addBox((w.minx + w.maxx)/2, (w.miny + w.maxy)/2, (w.minz + w.maxz)/2,
           w.maxx - w.minx, w.maxy - w.miny, w.maxz - w.minz, 'wall');
  }

  /* Roof. castShadow is deliberately left OFF — a shadow-casting lid between
     the key light and the arena would drop the whole room into black. It is the
     walls and crates that cast, not the ceiling. */
  /* OUTDOORS the lid is still here and still stops a bullet — it is just
     not a ceiling any more, so it is invisible and sits at `roofY`, over
     the top of the cooling towers rather than at the height of the site
     fence. See mapRoofY. */
  ceiling = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
    pbr('wall', texRepeat(span, 6), texRepeat(span, 6), { roughness:0.95, metalness:0.0, color:0x6a7079 }));
  ceiling.rotation.x = Math.PI/2; ceiling.position.y = mapRoofY(map);
  if (map.sky) ceiling.visible = false;
  ceiling.userData.ownMaterial = true;
  ceiling.userData.flat = true;
  scene.add(ceiling); arenaParts.push(ceiling);
  // arrows and bullets have to stop at the roof like anything else; it is in
  // wallMeshes (3D raycasts only) but NOT in colliders, which is 2D movement
  wallMeshes.push(ceiling);

  /* Ceiling lamps: unlit geometry, not lights. They read as the source of the
     room's light without adding a single real light to the scene — which is the
     point, because with no tone mapping a grid of point lights would burn the
     floor to white. */
  const L = map.sky ? null : map.lamps;        // the sky is not a row of light fittings
  if (L) {
    const lampMat = MAT_CACHE.lamp || (MAT_CACHE.lamp = new THREE.MeshBasicMaterial({ color:0xffe8cc }));
    const lampGeo = new THREE.PlaneGeometry(L.w, L.d);
    for(let gx=-L.reach; gx<=L.reach; gx++) for(let gz=-L.reach; gz<=L.reach; gz++){
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.rotation.x = Math.PI/2;
      lamp.position.set(gx*L.spacing, WH-0.06, gz*L.spacing);
      lamp.userData.flat = true;
      scene.add(lamp); arenaParts.push(lamp);
    }
  }

  /* Cover. A box spans boxY(b)..boxY(b)+h (maps.js), so its centre is half
     its height above its base: the floor for nearly everything, an upper
     floor's level for a slab or a tread. */
  for (const b of map.boxes){
    if (b.mat === 'glass'){ addGlass(b); continue; }
    if (b.mat === 'handrail'){ addRail(b); continue; }
    /* a channel's water (2026-11-30): stops a player, draws nothing here, and
       is not in wallMeshes, so the client's shots go over it as the server's do */
    /* 绿洲镇's rubble (cz 2): out of every test until the blast (mission.js collapseApply); the lit arena draws it */
    if (b.cz === 2){ colliders.push({ minx: b.x - b.w/2, minz: b.z - b.d/2, maxx: b.x + b.w/2, maxz: b.z + b.d/2, miny: -60, maxy: -59, cz2: { miny: boxY(b), maxy: boxY(b) + b.h } }); continue; }
    if (b.mat === 'water'){ colliders.push({ minx: b.x - b.w/2, minz: b.z - b.d/2, maxx: b.x + b.w/2, maxz: b.z + b.d/2, miny: boxY(b), maxy: boxY(b) + b.h, glass: true }); continue; }
    addBox(b.x, boxY(b) + b.h/2, b.z, b.w, b.h, b.d, b.mat);
  }

  /* Resupply marker: a ring on the floor around the centre crate, so the
     pickup is somewhere you can see rather than a secret radius. Unlit and
     flat, like the fire pools. */
  const rs = map.resupply || { x:0, z:0 };
  resupplyRing = new THREE.Mesh(new THREE.RingGeometry(4.5, 5.0, 48),
    new THREE.MeshBasicMaterial({ color:0x27ff9e, transparent:true, opacity:0.35,
      side:THREE.DoubleSide, depthWrite:false }));
  /* `y` lifts the ring onto a deck. The power station's resupply is the
     walkway round the reactor, 2.4m up, and a ring drawn on the floor there
     would be inside the shield. The server's test is 2D and unchanged. */
  resupplyRing.rotation.x = -Math.PI/2; resupplyRing.position.set(rs.x, (rs.y || 0) + 0.03, rs.z);
  resupplyRing.userData.ownMaterial = true;
  scene.add(resupplyRing); arenaParts.push(resupplyRing);

  /* The roofs that are not the roof. Drawn as a plain slab in the flat look
     (the lit arena gives them glazing), and pushed into `wallMeshes` so a
     shot stops at one - which is the same list, and the same reason, as the
     ceiling three blocks up. They are deliberately NOT in `colliders`: walk
     under a roof, not on it. */
  for (const r of mapRoofRects(map)) {
    const rw = r.maxx - r.minx, rd = r.maxz - r.minz;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.6, rd), arenaMat('block'));
    slab.position.set((r.minx + r.maxx)/2, r.miny + 0.3, (r.minz + r.maxz)/2);
    slab.userData.flat = true;
    scene.add(slab); arenaParts.push(slab); wallMeshes.push(slab);
  }

  for (const s of (map.signs || [])) addSign(s);
  /* The lit twin of everything above (lighting.js). It is handed the flat
     floor and roof materials so it can reuse their textures, which already
     carry this map's tiling. */
  litBuildArena(map, floor.material, ceiling.material);
  /* A rebuild makes fresh meshes, which default to visible — so a map
     change from the menu would drop the arena back in behind the panels
     unless this has the last word. */
  arenaVis();
  /* The look and the post chain depend on WHICH map is up: an outdoor one
     takes a brighter, further fog and a differently aimed bloom. Until now
     nothing re-applied them on a map change, only on a settings click.
     Guarded, because this also runs before core.js has finished at boot. */
  if (typeof applySettings === 'function') applySettings();
  if (typeof missionBuild === 'function') missionBuild(map);   // 绿洲镇's fuses, vault door and drive (mission.js)
}

/* Which arena is on screen: none at the menu, otherwise the flat one or the
   lit one according to LOOK. Hidden is not the same as gone — a hidden mesh
   is still ray-tested, which is exactly what the flat boxes are for while
   the lit ones are drawn. */
function arenaVis(){
  const lit = !!SETTINGS.look && LIT_OK;
  for (const o of arenaParts) {
    const u = o.userData;
    o.visible = !menuBackdropOn && (u.lit ? lit : u.flat ? !lit : true);
    /* 绿洲镇's collapse (mission.js): what falls (cz 1) is shown until the
       blast, the rubble (cz 2) only after it; czHide is a piece in the hole */
    if (u.cz) o.visible = o.visible && ((u.cz === 2) === (typeof CZ !== 'undefined' && CZ.on));
    if (u.czHide) o.visible = false;
  }
}

/* The server names the map it is simulating; only rebuild when it differs
   from what is already standing, because a rebuild costs every box's
   geometry. Target practice never connects, so it keeps the default. */
function ensureMap(id){
  const m = mapById(id);
  if (currentMap && currentMap.id === m.id) return false;
  buildArena(m);
  return true;
}


/* ---- The menu's own set ----
   The menu used to be staged in the ARENA: you stood in the map you were
   about to play, which made the backdrop busy, lit it like a warehouse and
   meant the screen changed character every time the map did. This is a
   small studio built for the one job — a lit backdrop, a floor pad to stand
   the operator on and two strip lights to edge him — and it swaps in for the
   arena whenever a menu is up.

   Everything here is UNLIT (MeshBasic) except the floor pad, which is
   Lambert so the spotlight's shadow actually lands on it. No new lights:
   with no tone mapping, another real light in here would blow the floor out
   the way the ceiling lamps would in the arena. The glow is painted into
   the textures instead. */
const menuSet = new THREE.Group();
menuSet.position.set(0, 0, 32);              // the podium's own spot
/* THE ARMOURY (Jack's lobby mockup, 2026-12-01): the operator stands on a
   steel podium in a dim warehouse armoury - stacked military crates and
   shelving down the left, steel columns and pipes, red work lamps glowing in
   the haze at the back, yellow lane lines on a concrete floor, a spotlight
   from above with dust drifting through it.
   The rule from the old studio still holds: everything is UNLIT (MeshBasic)
   except the floor, so the shading is painted per face and per depth - a box
   gets a light top, a mid face toward the camera and a dark side - and the
   far end of the room is darker by hand rather than by fog. The operator
   stays the brightest thing in frame. */
(function buildMenuSet(){
  const BASIC = (opt) => new THREE.MeshBasicMaterial(Object.assign({ fog: false }, opt));
  /* a box with a painted face per side: [right, left, top, bottom, front, back] */
  const shadeBox = (w, h, d, map, k, x, y, z, ry) => {
    const f = [0.55, 0.42, 0.95, 0.2, 0.75, 0.4].map(s => BASIC({ map, color: new THREE.Color(s * k, s * k, s * k) }));
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), f);
    m.position.set(x, y, z); if (ry) m.rotation.y = ry; menuSet.add(m); return m;
  };
  const flat = (w, h, color, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), BASIC({ color })); m.position.set(x, y, z); if (ry) m.rotation.y = ry; menuSet.add(m); return m; };
  const glowTex = canvasTex((g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, 128, 128, 1, 1);
  const glow = (x, y, z, s, color, op) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.set(x, y, z); m.scale.set(s, s, 1); menuSet.add(m); return m;
  };

  /* --- the floor: dark poured concrete, joints, stains, a sheen under the
     podium, and two yellow lane lines running away into the room --- */
  const floorT = canvasTex((g, w, h) => {
    g.fillStyle = '#121315'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++){ const v = Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},0.10)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    for (let i = 0; i < 40; i++){ const r = 20 + Math.random() * 90, x = Math.random() * w, y = Math.random() * h;
      const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(0,0,0,0.35)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3;
    for (let i = 0; i <= 8; i++){ const t = i * w / 8; g.beginPath(); g.moveTo(t, 0); g.lineTo(t, h); g.stroke(); g.beginPath(); g.moveTo(0, t); g.lineTo(w, t); g.stroke(); }
    /* the pool of light under the podium, painted in, and the far end falling to black */
    const pool = g.createRadialGradient(w / 2, h * 0.62, 10, w / 2, h * 0.62, w * 0.34);
    pool.addColorStop(0, 'rgba(150,150,160,0.32)'); pool.addColorStop(0.5, 'rgba(120,80,30,0.10)'); pool.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = pool; g.fillRect(0, 0, w, h);
    const far = g.createLinearGradient(0, 0, 0, h); far.addColorStop(0, 'rgba(0,0,0,0.85)'); far.addColorStop(0.55, 'rgba(0,0,0,0)'); g.fillStyle = far; g.fillRect(0, 0, w, h);
    /* the lane lines: worn yellow paint, converging toward the back */
    g.strokeStyle = 'rgba(200,150,30,0.55)'; g.lineWidth = 9; g.setLineDash([]);
    for (const s of [-1, 1]){ g.beginPath(); g.moveTo(w / 2 + s * w * 0.13, h); g.lineTo(w / 2 + s * w * 0.11, h * 0.0); g.stroke(); }
    for (let i = 0; i < 300; i++){ g.fillStyle = 'rgba(18,19,21,0.9)'; g.fillRect(w / 2 + (Math.random() < 0.5 ? -1 : 1) * w * 0.12 - 6 + Math.random() * 12, Math.random() * h, 4 + Math.random() * 6, 2 + Math.random() * 4); }
  }, 1024, 1024, 1, 1);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ map: floorT, color: 0x5a5a5e }));   // kept dark: the spotlight lifts it
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.012, -10); floor.receiveShadow = true; menuSet.add(floor);

  /* --- the back of the room: a corrugated wall, a big roller-door opening
     glowing red, pipes and conduit --- */
  const wallT = canvasTex((g, w, h) => {
    g.fillStyle = '#0d0e11'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16){ g.fillStyle = (x / 16) % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.25)'; g.fillRect(x, 0, 8, h); }
    g.fillStyle = 'rgba(0,0,0,0.5)'; for (let y = 0; y < h; y += 128) g.fillRect(0, y, w, 4);
    const low = g.createLinearGradient(0, h, 0, h * 0.4); low.addColorStop(0, 'rgba(170,100,30,0.30)'); low.addColorStop(1, 'rgba(170,100,30,0)'); g.fillStyle = low; g.fillRect(0, 0, w, h);
  }, 512, 512, 4, 1);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), BASIC({ map: wallT }));
  wall.position.set(0, 7, -24); menuSet.add(wall);
  /* side walls and a roof, so the room is closed: without them the sky of
     whatever map is loaded showed through above and beside the set */
  for (const s of [-1, 1]){ const sw = new THREE.Mesh(new THREE.PlaneGeometry(34, 14), BASIC({ map: wallT, color: 0x9a9a9a }));
    sw.rotation.y = -s * Math.PI / 2; sw.position.set(s * 11, 7, -8); menuSet.add(sw); }
  { const roof = new THREE.Mesh(new THREE.PlaneGeometry(24, 36), BASIC({ color: 0x07080a }));
    roof.rotation.x = Math.PI / 2; roof.position.set(0, 12, -8); menuSet.add(roof); }
  /* the roller door at the back, open onto warm light (amber since the 2026-12-05 restyle; it was red) */
  const doorT = canvasTex((g, w, h) => {
    const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, '#3a2a16'); r.addColorStop(0.6, '#1c150d'); r.addColorStop(1, '#0d0a07');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.5)'; for (let y = 0; y < h * 0.82; y += 10) g.fillRect(0, y, w, 5);   // the shutter nearly down (Jack's picture), light under it
    const hot = g.createRadialGradient(w / 2, h, 0, w / 2, h, w * 0.7); hot.addColorStop(0, 'rgba(255,170,80,0.35)'); hot.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = hot; g.fillRect(0, 0, w, h);
  }, 256, 256, 1, 1);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(7, 6), BASIC({ map: doorT })); door.position.set(1.5, 3, -23.9); menuSet.add(door);
  shadeBox(7.6, 0.4, 0.4, null, 0.12, 1.5, 6.2, -23.8); shadeBox(0.4, 6.2, 0.4, null, 0.12, -2.3, 3.1, -23.8); shadeBox(0.4, 6.2, 0.4, null, 0.12, 5.3, 3.1, -23.8);
  glow(1.5, 0.6, -23, 7, 0xff9a36, 0.22);
  /* high windows in both side walls and the back, daylight coming in grey (Jack's picture, 2026-12-05) */
  const winT = canvasTex((g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#d8d4c8'); r.addColorStop(1, '#9c978a'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(20,18,15,0.9)'; for (let x = 0; x <= w; x += w / 4) g.fillRect(x - 3, 0, 6, h); for (let y = 0; y <= h; y += h / 3) g.fillRect(0, y - 3, w, 6);
    for (let i = 0; i < 160; i++){ g.fillStyle = 'rgba(40,36,30,' + (Math.random() * 0.25) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 6, 6); }
  }, 128, 96, 1, 1);
  for (const s of [-1, 1]) for (const z of [-4, -12, -20]){
    const k = 1 - Math.min(0.6, -z / 30), win = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), BASIC({ map: winT, color: new THREE.Color(0.85 * k, 0.83 * k, 0.78 * k) }));
    win.rotation.y = -s * Math.PI / 2; win.position.set(s * 10.95, 8.2, z); menuSet.add(win);
    glow(s * 10.4, 8.2, z, 4.5, 0xd8d0c0, 0.12 * k); }
  for (const x of [-7, 7]){ const win = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.2), BASIC({ map: winT, color: 0x8a867c })); win.position.set(x, 8.6, -23.9); menuSet.add(win); }

  /* --- steel columns down both sides, each with an amber caged work lamp --- */
  const steelT = canvasTex((g, w, h) => { g.fillStyle = '#1b1d21'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++){ g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 6); }
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(w * 0.45, 0, w * 0.1, h); }, 64, 256, 1, 3);
  const columns = [[-6.5, -5], [6.5, -5], [-7.2, -13], [7.2, -13], [-7.8, -21], [7.8, -21]];
  for (const [x, z] of columns){
    const k = 1 - Math.min(0.75, -z / 28);
    shadeBox(0.55, 12, 0.55, steelT, k, x, 6, z);
    shadeBox(0.9, 0.12, 0.7, null, 0.2 * k, x, 0.06, z);                    // the base plate
    flat(0.16, 0.3, 0xffc070, x + Math.sign(-x) * 0.32, 3.4, z + 0.2);       // the lamp
    glow(x + Math.sign(-x) * 0.4, 3.4, z + 0.3, 3.2, 0xffa040, 0.6);
    glow(x + Math.sign(-x) * 1.2, 2.2, z + 0.3, 6, 0xb06a20, 0.18);          // its light on the haze
  }
  /* --- the roof: trusses and pipes running overhead, a lamp or two --- */
  for (const z of [-3, -9, -15, -21]){
    shadeBox(17, 0.35, 0.3, null, 0.14, 0, 10.5, z);
    for (let i = -7; i <= 7; i += 1.75) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), BASIC({ color: 0x15161a })); d.position.set(i, 9.9, z); d.rotation.z = (i * 2) % 2 ? 0.6 : -0.6; menuSet.add(d); }
    shadeBox(17, 0.25, 0.25, null, 0.12, 0, 9.2, z);
  }
  for (const [x, y] of [[-4.5, 8.4], [-4.0, 8.0], [5.2, 8.6]]){
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 30, 10), BASIC({ color: 0x1a1b1f })); p.rotation.x = Math.PI / 2; p.position.set(x, y, -10); menuSet.add(p); }
  for (const z of [-8, -16]){ flat(1.4, 0.06, 0xffd8a8, -0.5, 9.0, z); glow(-0.5, 8.9, z, 4, 0xffc890, 0.25); }

  /* --- crates and shelving down the left, more shelving and barrels on the right --- */
  const crateT = (base) => canvasTex((g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++){ g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);                       // the frame
    g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 2; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(w * 0.1, h * 0.45, w * 0.12, h * 0.1); g.fillRect(w * 0.78, h * 0.45, w * 0.12, h * 0.1);   // latches
    g.fillStyle = 'rgba(220,215,200,0.22)'; g.font = 'bold 22px monospace'; g.fillText('HV-' + (100 + Math.floor(Math.random() * 900)), w * 0.3, h * 0.3);
  }, 256, 256, 1, 1);
  const olive = crateT('#3b3e33'), grey = crateT('#3c3f43'), dk = crateT('#2a2c2e');
  const crate = (w, h, d, x, y, z, ry) => { const k = 1 - Math.min(0.7, -z / 26); return shadeBox(w, h, d, [olive, grey, dk][Math.floor(Math.random() * 3)], k, x, y + h / 2, z, ry); };
  /* the left: a pile by the front, stacks along the wall */
  crate(1.4, 0.8, 1.0, -4.6, 0, -2.5, 0.2); crate(1.2, 0.7, 0.9, -4.5, 0.8, -2.6, 0.05); crate(1.0, 0.6, 0.8, -3.5, 0, -1.8, -0.3);
  crate(1.6, 0.9, 1.1, -6.0, 0, -6.5, 0); crate(1.6, 0.9, 1.1, -6.0, 0.9, -6.5, 0.04); crate(1.4, 0.8, 1.0, -5.9, 1.8, -6.4, -0.05);
  crate(1.3, 0.8, 1.0, -4.4, 0, -7.2, 0.15);
  crate(1.8, 1.0, 1.2, -6.6, 0, -10, 0); crate(1.8, 1.0, 1.2, -6.6, 1.0, -10, 0); crate(1.5, 0.9, 1.1, -6.5, 2.0, -10.1, 0.08);
  /* shelving: two bays on the left, one on the right, loaded with cases */
  const shelving = (x, z, len, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry || 0; menuSet.add(g);
    const k = 1 - Math.min(0.7, -z / 26), up = BASIC({ color: new THREE.Color(0.10 * k, 0.11 * k, 0.13 * k) }), beam = BASIC({ color: new THREE.Color(0.22 * k, 0.06 * k, 0.05 * k) });
    for (let i = 0; i <= 2; i++) for (const s of [-0.5, 0.5]){ const u = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.2, 0.08), up); u.position.set(-len / 2 + i * len / 2, 2.1, s); g.add(u); }
    for (const y of [0.15, 1.5, 2.85, 4.1]){ const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 1.05), beam); b.position.set(0, y, 0); g.add(b);
      if (y < 4){ for (let c = -len / 2 + 0.5; c < len / 2 - 0.3; c += 0.75 + Math.random() * 0.3){
        if (Math.random() < 0.2) continue;
        const ch = 0.5 + Math.random() * 0.55, box = new THREE.Mesh(new THREE.BoxGeometry(0.6, ch, 0.8), [olive, grey, dk].map(t => BASIC({ map: t, color: new THREE.Color(0.6 * k, 0.6 * k, 0.6 * k) }))[Math.floor(Math.random() * 3)]);
        box.position.set(c, y + 0.05 + ch / 2, 0); g.add(box); } } }
  };
  shelving(-8.6, -14.5, 4.5, Math.PI / 2); shelving(-8.6, -19.5, 4.5, Math.PI / 2); shelving(8.8, -16, 5, Math.PI / 2);
  /* the right: drums, a second, empty podium in the back, a work bench */
  const drumM = (k) => BASIC({ color: new THREE.Color(0.16 * k, 0.17 * k, 0.15 * k) });
  for (const [x, z] of [[5.0, -6.5], [5.6, -6.9], [5.2, -7.6]]){ const k = 1 - Math.min(0.7, -z / 26); const d = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 16), drumM(k)); d.position.set(x, 0.475, z); menuSet.add(d);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 0.05, 16), BASIC({ color: 0x401010 })); band.position.set(x, 0.7, z); menuSet.add(band); }
  /* (the spare platform that stood behind, back right, is gone: Jack, 2026-12-03, "remove the platform behind") */
  shadeBox(2.4, 0.9, 0.9, dk, 0.7, 4.2, 0.45, -3.2, -0.25);                 // a work bench, front right
  shadeBox(0.5, 0.35, 0.4, grey, 0.8, 4.0, 1.07, -3.2, -0.25);

  /* --- the haze: soft amber at the back, a cold spotlight cone from above,
     and dust turning slowly through it --- */
  for (const [x, y, z, s, c, o] of [[0, 3, -18, 26, 0x7a4a18, 0.35], [-6, 4, -12, 14, 0x6a3c12, 0.25], [6, 4, -12, 14, 0x6a3c12, 0.22], [0, 1, -6, 12, 0x2c1e10, 0.25]])
    glow(x, y, z, s, c, o);
  { const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 2.1, 9.5, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xbfc8d8, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.position.set(0, 4.75, 0); menuSet.add(cone);
    glow(0, 9.3, 0, 1.6, 0xffffff, 0.6); }
  { const n = 260, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){ pos[i * 3] = (Math.random() - 0.5) * 9; pos[i * 3 + 1] = Math.random() * 8; pos[i * 3 + 2] = -Math.random() * 10 + 2; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe8d4b4, size: 0.035, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
    menuSet.add(dust); menuSet.userData.dust = dust; }
  /* smoke rolling off the podium's sides, as in Jack's picture: soft grey, NORMAL blending so it veils rather than glows */
  { const smokeM = (o) => new THREE.SpriteMaterial({ map: glowTex, color: 0x8a8274, transparent: true, opacity: o, depthWrite: false, fog: false });
    const puffs = [];
    for (const [x, y, z, s, o] of [[-2.1, 0.5, 0.4, 2.8, 0.34], [-2.8, 1.0, -0.3, 3.6, 0.22], [2.1, 0.5, 0.4, 2.8, 0.34], [2.9, 1.0, -0.2, 3.8, 0.22], [-1.5, 0.3, 1.3, 2.0, 0.24], [1.6, 0.3, 1.3, 2.0, 0.24]]){
      const m = new THREE.Sprite(smokeM(o)); m.position.set(x, y, z); m.scale.set(s, s * 0.7, 1); m.userData.base = [x, y, s, o]; menuSet.add(m); puffs.push(m); }
    menuSet.userData.smoke = puffs; }
})();
/* the dust drifts (loop.js calls this while the menu is up) */
function menuSetTick(dt){
  const d = menuSet.userData.dust; if (!d || !menuSet.visible) return;
  const p = d.geometry.attributes.position, a = p.array, t = performance.now() / 1000;
  for (let i = 0; i < a.length; i += 3){
    a[i + 1] += dt * (0.05 + 0.03 * Math.sin(i + t));
    a[i] += dt * 0.04 * Math.sin(t * 0.3 + i);
    if (a[i + 1] > 8) a[i + 1] = 0;
  }
  p.needsUpdate = true;
  for (const [i, m] of (menuSet.userData.smoke || []).entries()){ const [x, y, s, o] = m.userData.base, k = Math.sin(t * 0.4 + i * 1.7);
    m.position.x = x + 0.15 * k; m.position.y = y + 0.08 * Math.sin(t * 0.3 + i); m.scale.set(s * (1 + 0.08 * k), s * 0.7 * (1 + 0.08 * k), 1); m.material.opacity = o * (0.85 + 0.15 * k); }
}
scene.add(menuSet);

/* Which world is on screen. The menu's set and the arena are never both up:
   buildArena() has to honour this too, or changing map from the menu puts
   the arena back on screen behind the panels. */
let menuBackdropOn = true;
function setMenuBackdrop(on){
  menuBackdropOn = on;
  menuSet.visible = on;
  arenaVis();
  litLights();        // the studio and the arena light their figures differently (lighting.js)
  /* Walking into the arena: whatever is left of the light bake has to be
     done before the first frame of it, not finished behind your back. */
  if (!on) litBakeFinishNow();
}

/* ---- Health potions ----
   Five a round, scattered, each gone once anybody takes it. The server owns
   where they are and whether they are still there; this only draws them.
   A floor ring like the resupply marker so it reads at a distance, plus a
   small bobbing vial so it is obvious what it is. Unlit and depthWrite off,
   matching the other pickups.
   Not part of the arena: they survive a map rebuild, since the server places
   them per round and nothing about them is map geometry. */
const potionFX = [];
function makePotion(){
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 28),
    new THREE.MeshBasicMaterial({ color:0xff5a7a, transparent:true, opacity:0.45,
      side:THREE.DoubleSide, depthWrite:false }));
  ring.rotation.x = -Math.PI/2; ring.position.y = 0.03; g.add(ring);
  const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 10),
    new THREE.MeshBasicMaterial({ color:0xff3d63, transparent:true, opacity:0.92 }));
  vial.position.y = 0.75; g.add(vial);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 8),
    new THREE.MeshBasicMaterial({ color:0xeaf0f5 }));
  cap.position.y = 1.02; g.add(cap);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.01),
    new THREE.MeshBasicMaterial({ color:0xffffff }));
  cross.position.set(0, 0.76, 0.2); g.add(cross);
  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.01),
    new THREE.MeshBasicMaterial({ color:0xffffff }));
  cross2.position.set(0, 0.76, 0.2); g.add(cross2);
  g.traverse(o => { o.renderOrder = 860; });
  g.visible = false; scene.add(g);
  return g;
}
/* Server says where. Reuses the meshes rather than rebuilding each round. */
function setPotions(at){
  while (potionFX.length < at.length) potionFX.push(makePotion());
  potionFX.forEach((g, i) => {
    if (i < at.length) { g.position.set(at[i].x, 0, at[i].z); g.userData.live = true; }
    else { g.visible = false; g.userData.live = false; }
  });
  if (!at.length) potionFX.forEach(g => { g.visible = false; g.userData.live = false; });
}
/* One bit per potion: still there, or taken for the round. */
function updatePotions(mask){
  potionFX.forEach((g, i) => { g.visible = !!g.userData.live && !!(mask & (1 << i)); });
}
/* A slow bob and spin, so they catch the eye across the arena. */
function animatePotions(t){
  for (const g of potionFX) {
    if (!g.visible) continue;
    g.rotation.y = t * 0.8;
    g.children[1].position.y = 0.75 + Math.sin(t * 2 + g.position.x) * 0.07;
  }
}

/* Three states, because the crate holds two prizes on different timers.
   Bright green: cash still there. Dimmer green: cash gone but the ammo is
   up. Grey: the ammo is on its 30s cooldown and there is nothing to come
   for. */
function setResupplyState(cashTaken, ammoIn){
  if(!resupplyRing) return;
  const ready = !ammoIn;
  resupplyRing.material.color.setHex(ready ? 0x27ff9e : 0x5a636e);
  resupplyRing.material.opacity = !ready ? 0.14 : (cashTaken ? 0.26 : 0.4);
}
function setResupplyClaimed(taken){ setResupplyState(taken, 0); }   // older callers

/* ---- Range signage (canvas-drawn planes on the walls) ----
   A map's `signs` entry names the artwork and says where to hang it; the
   drawing and the panel size live here, with the rest of the look. */
function signMesh(draw, w, h, cw=512, ch=256){
  const c=document.createElement('canvas'); c.width=cw; c.height=ch; draw(c.getContext('2d'),cw,ch);
  const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding;
  return new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshLambertMaterial({ map:t }));
}
const SIGN_ART = {
  rules: { w:7, h:3.5, draw:(g,w,h)=>{
    g.fillStyle='#1c1e22'; g.fillRect(0,0,w,h);
    g.strokeStyle='#3a3e46'; g.lineWidth=10; g.strokeRect(5,5,w-10,h-10);
    g.fillStyle='#f2f4f6'; g.font='bold 52px Arial'; g.fillText('LIVE FIRE RANGE', 30, 70);
    g.font='26px Arial'; g.fillStyle='#c9ced6';
    ['• KEEP FIREARMS POINTED DOWNRANGE','• FINGER OFF TRIGGER UNTIL READY','• KNOW YOUR TARGET AND BEYOND']
      .forEach((s,i)=> g.fillText(s, 34, 125+i*42));
  }},
  dist: { w:4, h:2, draw:(g,w,h)=>{
    g.fillStyle='#4a4f58'; g.fillRect(0,0,w,h);
    g.strokeStyle='#2a2d33'; g.lineWidth=14; g.strokeRect(7,7,w-14,h-14);
    g.fillStyle='#f2f4f6'; g.font='bold 150px Arial'; g.textAlign='center'; g.fillText('10M', w/2, h/2+55);
  }},
  b2: { w:3, h:1.5, transparent:true, draw:(g,w,h)=>{
    g.clearRect(0,0,w,h); g.fillStyle='#d9b23a'; g.font='bold 170px Arial'; g.textAlign='center'; g.fillText('B-2 →', w/2, h/2+60);
  }},

  /* ---- The power station's ---- */
  /* The end window: a wall of small panes in a steel grid, daylight behind
     it. It is drawn unlit and bright, so the bloom makes it glare the way a
     window at the end of a dark hall does. */
  window: { w:44, h:8, cw:1024, ch:256, glow:true, draw:(g,w,h)=>{
    const sky=g.createLinearGradient(0,0,0,h); sky.addColorStop(0,'#f4f8ff'); sky.addColorStop(0.7,'#cfdcec'); sky.addColorStop(1,'#93a6ba');
    g.fillStyle=sky; g.fillRect(0,0,w,h);
    for(let i=0;i<260;i++){ g.fillStyle=`rgba(40,52,66,${Math.random()*0.22})`; g.fillRect(((Math.random()*44)|0)*w/44, ((Math.random()*10)|0)*h/10, w/44, h/10); }   // dirty and replaced panes
    g.fillStyle='#0c0e11'; for(let i=0;i<=44;i++) g.fillRect(i*w/44-1,0,2,h); for(let j=0;j<=10;j++) g.fillRect(0,j*h/10-1,w,2);
    for(let i=0;i<=44;i+=4) g.fillRect(i*w/44-4,0,8,h); g.fillRect(0,0,w,6); g.fillRect(0,h-6,w,6); g.fillRect(0,h/2-3,w,6);
  }},
  unit1: unitBoard(1), unit2: unitBoard(2),
  /* The sign every substation fence carries. */
  hv: { w:1.5, h:1.5, cw:256, ch:256, draw:(g,w,h)=>{
    g.fillStyle='#14161a'; g.fillRect(0,0,w,h);
    g.fillStyle='#d2a51f'; g.fillRect(8,8,w-16,h-16);
    g.fillStyle='#14161a'; g.beginPath(); g.moveTo(w/2,26); g.lineTo(w-52,150); g.lineTo(52,150); g.closePath(); g.fill();
    g.fillStyle='#d2a51f'; g.beginPath();                                    // the bolt
    g.moveTo(w/2+10,52); g.lineTo(w/2-20,104); g.lineTo(w/2-2,104); g.lineTo(w/2-14,140); g.lineTo(w/2+22,90); g.lineTo(w/2+4,90); g.closePath(); g.fill();
    g.fillStyle='#14161a'; g.textAlign='center'; g.font='bold 34px Arial'; g.fillText('DANGER', w/2, 192);
    g.font='bold 21px Arial'; g.fillText('HIGH VOLTAGE', w/2, 222);
  }},
  /* The control room, seen from the hall floor as a band of lit windows high
     on the wall. `glow` draws it unlit, at its own brightness: a window is a
     light, not something the hall's lamps shine on. */
  control: { w:18, h:2.8, cw:1024, ch:160, glow:true, draw:(g,w,h)=>{
    g.fillStyle='#07080a'; g.fillRect(0,0,w,h);
    const bays=6, bw=(w-20)/bays;
    for(let i=0;i<bays;i++){ const x=10+i*bw+5, ww=bw-10;
      const room=g.createLinearGradient(0,14,0,h-14);
      room.addColorStop(0,'#7b6a4a'); room.addColorStop(0.55,'#4f4634'); room.addColorStop(1,'#1c1a16');
      g.fillStyle=room; g.fillRect(x,14,ww,h-28);
      g.fillStyle='rgba(255,236,190,0.55)'; g.fillRect(x+ww*0.12,18,ww*0.76,5);            // a strip light in the ceiling
      for(let m=0;m<3;m++){ const mx=x+ww*(0.12+m*0.28), my=h*0.42;                         // monitors on the desk
        g.fillStyle='#08090b'; g.fillRect(mx-2,my-2,ww*0.22+4,30+4);
        g.fillStyle = (i+m)%3===0 ? '#2fc7a0' : (i+m)%3===1 ? '#3aa0d8' : '#c9a23a'; g.fillRect(mx,my,ww*0.22,30);
        g.fillStyle='rgba(0,0,0,0.35)'; for(let r=0;r<4;r++) g.fillRect(mx+3,my+4+r*7,ww*0.22-6-(r*9%17),2); }
      g.fillStyle='#0b0c0e'; g.fillRect(x,h-14-34,ww,34);                                   // the desk, in silhouette
      g.fillStyle='rgba(255,255,255,0.05)'; g.fillRect(x,14,ww*0.35,h-28);                  // a reflection in the glass
    }
    g.fillStyle='#101216'; for(let i=0;i<=bays;i++) g.fillRect(10+i*bw-5,0,10,h);          // mullions
    g.fillRect(0,0,w,14); g.fillRect(0,h-14,w,14);
  }},
  /* The mimic board: the station's single-line diagram, lit. Generators on
     the left, their transformers, a double busbar, feeders out to the four
     yard transformers. A closed breaker is red and an open one green, which
     is the convention, and the reverse of what anyone expects. */
  mimic: { w:14, h:3.5, cw:1024, ch:256, glow:true, draw:(g,w,h)=>{
    g.fillStyle='#090b0e'; g.fillRect(0,0,w,h);
    g.strokeStyle='#2a2f37'; g.lineWidth=6; g.strokeRect(3,3,w-6,h-6);
    g.fillStyle='#8a94a2'; g.font='bold 15px Arial'; g.fillText('STATION SINGLE-LINE DIAGRAM  ·  220 / 15.75 kV', 22, 28);
    const line=(x0,y0,x1,y1,c,lw)=>{ g.strokeStyle=c; g.lineWidth=lw||3; g.beginPath(); g.moveTo(x0,y0); g.lineTo(x1,y1); g.stroke(); };
    const brk=(x,y,closed)=>{ g.fillStyle=closed?'#ff3b30':'#30e070'; g.fillRect(x-7,y-7,14,14); };
    const B1=96, B2=126;                                                       // the two busbars
    line(250,B1,w-40,B1,'#e8a020',5); line(250,B2,w-40,B2,'#e8a020',5);
    g.fillStyle='#e8a020'; g.font='bold 12px Arial'; g.fillText('BUS A', w-88, B1-9); g.fillText('BUS B', w-88, B2+20);
    [[70,'G1',B1],[190,'G2',B2]].forEach(([y,name,bus],i)=>{                   // generator, its transformer, onto a bus
      const gy = i ? 200 : 62;
      g.strokeStyle='#dfe6ee'; g.lineWidth=3; g.beginPath(); g.arc(60,gy,20,0,7); g.stroke();
      g.fillStyle='#dfe6ee'; g.font='bold 16px Arial'; g.fillText(name,49,gy+6);
      line(80,gy,128,gy,'#dfe6ee'); g.beginPath(); g.arc(142,gy,14,0,7); g.stroke(); g.beginPath(); g.arc(160,gy,14,0,7); g.stroke();
      line(174,gy,214,gy,'#dfe6ee'); brk(214,gy,true); line(221,gy,268+i*26,gy,'#dfe6ee'); line(268+i*26,gy,268+i*26,bus,'#dfe6ee');
    });
    for(let i=0;i<4;i++){ const x=380+i*150, up=i%2===0, y=up?40:212;         // four feeders to the yard
      line(x,up?B1:B2,x,y+(up?34:-34),'#dfe6ee'); brk(x,up?B1-28:B2+28,i!==2);
      g.strokeStyle='#dfe6ee'; g.lineWidth=3; g.beginPath(); g.arc(x,y+(up?22:-22),12,0,7); g.stroke(); g.beginPath(); g.arc(x,y+(up?6:-6),12,0,7); g.stroke();
      g.fillStyle='#8a94a2'; g.font='bold 13px Arial'; g.fillText('TX-'+(i+1), x+20, y+(up?12:-4));
      g.fillStyle='#3aa0d8'; g.font='12px Arial'; g.fillText(i===2?'0 MW':(48+i*7)+' MW', x+20, y+(up?28:12));
    }
    line(330,B1,330,B2,'#dfe6ee'); brk(330,(B1+B2)/2,true);                    // bus coupler
  }},
};
/* A unit's name board, hung on the end wall behind its machine. */
function unitBoard(n){
  return { w:10, h:2.5, cw:1024, ch:256, draw:(g,w,h)=>{
    g.fillStyle='#14171b'; g.fillRect(0,0,w,h);
    g.strokeStyle='#2c313a'; g.lineWidth=10; g.strokeRect(5,5,w-10,h-10);
    g.fillStyle='#c0263c'; g.fillRect(34,40,14,h-80);
    g.fillStyle='#f0f3f6'; g.font='bold 150px Arial'; g.fillText('UNIT '+n, 70, 178);
    g.fillStyle='#aeb6c0'; g.font='bold 30px Arial'; g.fillText('TURBINE-GENERATOR SET', 600, 100);
    g.font='26px Arial'; g.fillStyle='#8a94a2';
    g.fillText('220 MW  ·  3000 RPM', 600, 146); g.fillText('15.75 kV  ·  50 Hz', 600, 184);
  }};
}
function addSign(s){
  const art = SIGN_ART[s.kind]; if (!art) return;
  const m = signMesh(art.draw, art.w, art.h, art.cw, art.ch);
  if (art.glow) {                                  // self-lit: swap the lit material for an unlit one on the same picture
    const lit = m.material; m.material = new THREE.MeshBasicMaterial({ map: lit.map, fog: false }); lit.dispose();
  }
  m.position.set(s.x, s.y, s.z);
  m.rotation.y = (s.ry || 0) * Math.PI / 180;
  if (art.transparent) m.material.transparent = true;
  m.userData.ownMaterial = true;          // its canvas texture is this sign's alone
  scene.add(m); arenaParts.push(m);
}

/* Stand the default arena up at load, so the menu has a world behind it and
   target practice is playable without ever talking to a server. */
buildArena(mapById(DEFAULT_MAP));

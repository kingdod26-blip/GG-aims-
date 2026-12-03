/* =============================================================
   Elite Force — mission.js  (unnumbered: after pages.js, before loop.js)

   THE MISSION on 绿洲镇 (maps.js `oasis`, `map.mission`): switch on the
   three fuse boxes round the town (hold H, 5s; anyone can switch one off
   again with 3s until all three are on), which powers the vault door in
   the cistern; take 哈姆克's drive from the vault (press H) and carry it to
   the drain shaft off the qanat (2026-12-03). Reaching it wins the round. The carrier is shown to
   everyone and moves a little slower; die and the drive drops where you
   fell. Everything resets each round.

   In a match the SERVER owns all of it (server.js THE MISSION): this side
   asks (mUse / mDone / mStop / mGrab) and draws what it is told in
   'mission'. On the practice range there is no server, so the same rules
   run here, locally, and the drive getting out ends nothing but itself.

   Nothing runs at load but definitions. buildArena calls missionBuild,
   loop() calls missionFrame, the H key calls missionKey.
   ============================================================= */
const MISSION_C = { onMs: 5000, offMs: 3000, reach: 1.7, reachY: 1.5, grab: 1.6, slow: 0.85 };   // keep onMs/offMs/reach in step with server.js MISSION
const MS = {
  on: false,              // this map has a mission
  st: null,               // { f: [0/1 x3], v: 0/1, d: { by, x, y, z, home } }
  hold: null,             // { i, t0, need, on }  the hold in progress
  parts: [],              // meshes this module owns (removed on a rebuild)
  door: null, doorCol: null, doorY0: 0, doorOpenT: 0,
  fuseLamps: [], courtLamps: [], drive: null, beacon: null,
};
/* Only MISSION mode has the mission (Jack, 2026-12-03): a duel room on the
   same map has no fuses, drive or extract (its vault door just stays shut).
   The practice range keeps it, to try it out. */
function missionActive(){ return MS.on && (gameMode !== 'mp' || (typeof roomMode !== 'undefined' && roomMode === 'mission')); }
function missionCarrierId(){ return missionActive() && MS.st && MS.st.d && MS.st.d.by; }
function missionCarrying(){ return !!(missionActive() && MS.st && MS.st.d && MS.st.d.by && MS.st.d.by === missionMyId()); }
function missionMyId(){ return gameMode === 'mp' ? (typeof myId !== 'undefined' ? myId : null) : 'me'; }

/* ---- the world's mission pieces, made with the arena ---- */
function missionBuild(map){
  for (const m of MS.parts){ scene.remove(m); if (m.geometry) m.geometry.dispose(); }
  MS.parts.length = 0; MS.fuseLamps.length = 0; MS.courtLamps.length = 0;
  MS.hold = null; MS.door = null; MS.doorCol = null;
  const M = map.mission; MS.on = !!M;
  missionHud();
  if (!M) { MS.st = null; return; }
  const add = (m) => { scene.add(m); MS.parts.push(m); return m; };
  if (M.type === 'data'){ dataBuild(map, add); return; }              // the Power Station's data run (below)
  /* the vault door: a steel slab with hazard stripes on both faces. It is a
     wall to shots on this side too while it is shut (wallMeshes). */
  const db = map.boxes.find(b => b.mat === 'vaultdoor');
  if (db){
    const g = new THREE.BoxGeometry(db.w, db.h, db.d);
    const steel = new THREE.MeshStandardMaterial({ color: 0x5a6066, roughness: 0.45, metalness: 0.8 });
    MS.door = add(new THREE.Mesh(g, steel));
    MS.door.position.set(db.x, boxY(db) + db.h / 2, db.z); MS.doorY0 = MS.door.position.y;
    const band = new THREE.Mesh(new THREE.BoxGeometry(db.w + 0.02, 0.25, db.d), new THREE.MeshStandardMaterial({ color: 0xc9a020, roughness: 0.6 }));
    band.position.y = 0.6 - db.h / 2; MS.door.add(band);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 20), steel);
    wheel.rotation.y = Math.PI / 2; wheel.position.set(-db.w / 2 - 0.05, 0.1, 0); MS.door.add(wheel);
    wallMeshes.push(MS.door);
    MS.doorCol = colliders.find(c => Math.abs(c.minx - (db.x - db.w / 2)) < 1e-3 && Math.abs(c.minz - (db.z - db.d / 2)) < 1e-3
                                 && Math.abs(c.miny - boxY(db)) < 1e-3 && Math.abs(c.maxy - (boxY(db) + db.h)) < 1e-3) || null;
    if (MS.doorCol) MS.doorCol.shut = { miny: MS.doorCol.miny, maxy: MS.doorCol.maxy };
  }
  /* a lamp on top of each fuse box, red until it is switched on */
  const lampG = new THREE.SphereGeometry(0.09, 10, 8);
  for (const f of M.fuses){
    const l = add(new THREE.Mesh(lampG, new THREE.MeshBasicMaterial({ color: 0xff3020 })));
    l.position.set(f.x, f.y + 1.48, f.z); MS.fuseLamps.push(l);
  }
  /* the three lamps over the lab stair in the clinic's courtyard */
  const fl = (map.props || []).find(p => p.kind === 'fuselamps');
  if (fl) for (let i = 0; i < 3; i++){
    const l = add(new THREE.Mesh(lampG, new THREE.MeshBasicMaterial({ color: 0x401010 })));
    l.position.set(fl.x + 0.14, fl.y, fl.z + (i - 1) * 0.4); MS.courtLamps.push(l);
  }
  /* the drive: a hard case with a green light, and a beam over it once it
     has left the vault so everyone can see where it is */
  const drive = new THREE.Group();
  const caseM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.24), new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.4, metalness: 0.6 }));
  caseM.position.y = 0.045; drive.add(caseM);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.03), new THREE.MeshBasicMaterial({ color: 0x40ff80 }));
  led.position.set(0.12, 0.095, 0.08); drive.add(led);
  MS.drive = add(drive);
  MS.beacon = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 40, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })));
  MS.beacon.renderOrder = 3;
  missionLocalReset();
}
/* The range's own copy of the rules (a match takes the server's). */
function missionLocalReset(){
  const M = currentMap && currentMap.mission; if (!M) return;
  if (M.type === 'data'){ dataLocalReset(); return; }
  MS.st = { f: M.fuses.map(() => 0), v: 0, d: { by: null, x: M.drive.x, y: M.drive.y, z: M.drive.z, home: 1 } };
  MS.hold = null; MS.doorOpenT = 0;
  missionApplyDoor();
}
/* What the server says is true. */
function missionFromServer(st){
  if (!MS.on || !st) return;
  if (st.t === 'data'){ dataFromServer(st); return; }
  const before = MS.st;
  MS.st = { f: st.f, v: st.v, d: st.d };
  if (st.fuse) toast((st.on ? 'FUSE ' : 'FUSE OFF ') + st.fuse + '  ·  ' + st.by);
  if (st.v && !(before && before.v)) { toast('THE VAULT IS OPEN'); MS.doorOpenT = 0.001; }
  if (st.took) toast(st.took + ' HAS THE DRIVE');
  if (st.dropped) toast(st.dropped + ' DROPPED THE DRIVE');
  if (st.won) toast(st.won + ' GOT THE DRIVE OUT');
  if (MS.hold && MS.st.f[MS.hold.i] === (MS.hold.on ? 1 : 0)) MS.hold = null;   // someone beat you to it
  missionApplyDoor();
}
function missionApplyDoor(){
  if (!MS.doorCol) return;
  const open = !!(MS.st && MS.st.v);
  if (open){ MS.doorCol.miny = -60; MS.doorCol.maxy = -59; }
  else if (MS.doorCol.shut){ MS.doorCol.miny = MS.doorCol.shut.miny; MS.doorCol.maxy = MS.doorCol.shut.maxy; }
  if (MS.door){
    const i = wallMeshes.indexOf(MS.door);
    if (open && i >= 0) wallMeshes.splice(i, 1);
    if (!open && i < 0) wallMeshes.push(MS.door);
    if (!open){ MS.door.position.y = MS.doorY0; MS.doorOpenT = 0; }
    else if (!MS.doorOpenT) MS.doorOpenT = 0.001;
  }
}

/* ---- the H key ---- */
function missionNearFuse(){
  const M = currentMap.mission;
  for (let i = 0; i < M.fuses.length; i++){
    const f = M.fuses[i];
    if (Math.hypot(me.x - f.x, me.z - f.z) <= MISSION_C.reach && Math.abs(me.feetY - f.y) <= MISSION_C.reachY) return i;
  }
  return -1;
}
function missionNearDrive(){
  const d = MS.st && MS.st.d; if (!d || d.by) return false;
  if (d.home && !MS.st.v) return false;
  return Math.hypot(me.x - d.x, me.z - d.z) <= MISSION_C.grab && Math.abs(me.feetY - d.y) <= 2.0;
}
let missionPhase = 'waiting';                    // the match's phase, from each snapshot (session.js)
function missionPhaseSet(ph){ missionPhase = ph; }
function missionLive(){ return gameMode !== 'mp' || missionPhase === 'live'; }
function missionKey(down){
  if (!missionActive() || !MS.st || gameState !== 'playing' || !me.alive) return;
  if (MS.st.t === 'data'){ dataKey(down); return; }
  if (!down){ missionStop(); return; }
  if (!missionLive()) { toast('THE MISSION STARTS WITH THE ROUND'); return; }
  if (missionNearDrive()){
    if (gameMode === 'mp'){ if (socket) socket.emit('mGrab'); }
    else { MS.st.d.by = 'me'; MS.st.d.home = 0; toast('YOU HAVE THE DRIVE  ·  GET IT DOWN THE DRAIN (QANAT)'); }
    Sfx.swap(); return;
  }
  const i = missionNearFuse();
  if (i < 0 || MS.st.v) return;
  const on = !MS.st.f[i];
  MS.hold = { i, t0: performance.now(), need: on ? MISSION_C.onMs : MISSION_C.offMs, on };
  if (gameMode === 'mp' && socket) socket.emit('mUse', { i });
}
function missionStop(){
  if (!MS.hold) return;
  MS.hold = null;
  if (gameMode === 'mp' && socket) socket.emit('mStop');
}

/* ---- every frame ---- */
function missionFrame(dt){
  /* a duel room hides every mission piece and keeps the vault shut */
  const act = missionActive();
  if (act !== MS.wasActive){
    MS.wasActive = act;
    for (const m of MS.parts) if (m !== MS.door) m.visible = act;
    MS.hold = null; missionHud();
    if (!act) missionLocalReset();
  }
  if (!act || !MS.st) return;
  /* the range keeps its own copy: going from a match to the range starts it fresh */
  if (MS.mode !== gameMode){ MS.mode = gameMode; if (gameMode !== 'mp') missionLocalReset(); }
  if (MS.st.t === 'data'){ dataFrame(dt); return; }
  const st = MS.st, now = performance.now();
  /* the hold: let go, walk off or die and it is called off */
  if (MS.hold){
    const h = MS.hold, f = currentMap.mission.fuses[h.i];
    const stillHere = Math.hypot(me.x - f.x, me.z - f.z) <= MISSION_C.reach + 0.2 && me.alive && keys['KeyH'];
    if (!stillHere) missionStop();
    else if (now - h.t0 >= h.need){
      MS.hold = null;
      if (gameMode === 'mp'){ if (socket) socket.emit('mDone', { i: h.i }); }
      else {
        st.f[h.i] = h.on ? 1 : 0; Sfx.swap();
        toast((h.on ? 'FUSE ' : 'FUSE OFF ') + (h.i + 1));
        if (st.f.every(v => v)){ st.v = 1; toast('THE VAULT IS OPEN'); missionApplyDoor(); }
      }
    }
  }
  /* the range: the carrier is you, and the drive falls where you die */
  if (gameMode !== 'mp' && st.d.by === 'me'){
    if (!me.alive){ Object.assign(st.d, { by: null, x: me.x, y: me.feetY, z: me.z }); }
    const W = currentMap.mission.win;
    if (me.x >= W.x0 && me.x <= W.x1 && me.z >= W.z0 && me.z <= W.z1 && me.feetY < 1.5){
      toast('DRIVE EXTRACTED'); Sfx.swap();
      missionLocalReset();
    }
  }
  /* the lamps */
  st.f.forEach((v, i) => { if (MS.fuseLamps[i]) MS.fuseLamps[i].material.color.setHex(v ? 0x40ff70 : (Math.sin(now / 250) > 0 ? 0xff3020 : 0x701008)); });
  st.f.forEach((v, i) => { if (MS.courtLamps[i]) MS.courtLamps[i].material.color.setHex(v ? 0x40ff70 : 0x401010); });
  /* the door slides up into the wall over a second and a half */
  if (MS.door && MS.doorOpenT){
    MS.doorOpenT = Math.min(1, MS.doorOpenT + dt / 1.5);
    MS.door.position.y = MS.doorY0 + MS.doorOpenT * 4.05;
  }
  /* the drive: on its pedestal, on the ground, or with whoever has it */
  const d = st.d;
  let cx = d.x, cy = d.y, cz = d.z, carried = false;
  if (d.by){
    carried = true;
    if (d.by === missionMyId()){ cx = me.x; cy = me.feetY; cz = me.z; }
    else { const o = (typeof others !== 'undefined') && others.get(d.by);
           if (o && o.mesh){ cx = o.mesh.position.x; cy = o.mesh.position.y; cz = o.mesh.position.z; } }
  }
  if (MS.drive){ MS.drive.visible = !carried; MS.drive.position.set(cx, cy, cz); MS.drive.rotation.y = now / 1400; }
  if (MS.beacon){
    MS.beacon.visible = !d.home && !(d.by && d.by === missionMyId());   // not over your own head
    MS.beacon.position.set(cx, cy + 20, cz);
    MS.beacon.material.opacity = 0.16 + 0.08 * Math.sin(now / 300);
  }
  missionHudFrame(now);
}

/* ---- the HUD: a status line and the hold prompt ---- */
function missionHud(){
  const s = document.getElementById('mStatus'), p = document.getElementById('mPrompt');
  if (s) s.style.display = missionActive() ? '' : 'none';
  if (p) p.style.display = 'none';
}
function missionHudFrame(now){
  const s = document.getElementById('mStatus'), p = document.getElementById('mPrompt'), bar = document.getElementById('mBar'), txt = document.getElementById('mText');
  if (!s || !p) return;
  const st = MS.st, on = st.f.filter(v => v).length;
  const dots = st.f.map(v => v ? '●' : '○').join(' ');
  const d = st.d, mine = d.by && d.by === missionMyId();
  let who = '';
  if (d.by && !mine){ const meta = (typeof lastMeta !== 'undefined' && lastMeta) ? lastMeta.players.find(q => q.id === d.by) : null; who = meta ? meta.name : 'SOMEONE'; }
  s.textContent = 'FUSES ' + dots + '  ·  ' + (st.v ? 'VAULT OPEN' : 'VAULT LOCKED') + '  ·  ' +
    (mine ? 'YOU HAVE THE DRIVE → THE DRAIN (QANAT)' : d.by ? 'DRIVE: ' + who : d.home ? 'DRIVE IN THE VAULT' : 'DRIVE DROPPED');
  void on;
  /* the prompt: what H does here */
  let msg = '', prog = -1;
  if (gameState === 'playing' && me.alive){
    if (MS.hold){ prog = Math.min(1, (now - MS.hold.t0) / MS.hold.need); msg = (MS.hold.on ? 'SWITCHING ON FUSE ' : 'SWITCHING OFF FUSE ') + (MS.hold.i + 1); }
    else if (missionNearDrive()) msg = '[H] TAKE THE DRIVE';
    else if (!st.v){ const i = missionNearFuse(); if (i >= 0) msg = st.f[i] ? '[H] HOLD 3s · SWITCH OFF FUSE ' + (i + 1) : '[H] HOLD 5s · SWITCH ON FUSE ' + (i + 1); }
  }
  p.style.display = msg ? '' : 'none';
  if (msg){ txt.textContent = msg; bar.style.width = (prog < 0 ? 0 : prog * 100) + '%'; bar.parentNode.style.display = prog < 0 ? 'none' : ''; }
}

/* =============================================================
   THE DATA RUN (the Power Station, 2026-12-03; server.js THE DATA RUN,
   PLAN-power-station-mission.md stage 2). Take the mission at the east
   control room; collect five pieces of data round the site (three quick
   grabs, two 30s downloads - hold H, let go and it keeps what it has);
   bring all five back and hold H to copy them. Your TEAM holds the data;
   if all of you go down it drops, and another team can take it over.
   In a match the server owns it (dTake / dGrab / dUse / dStop); on the
   range the same rules run here, your team being you.
   ============================================================= */
const DATA_C = { dlMs: 30000, copyMs: 10000, reach: 1.9, reachY: 1.5, dropGrab: 1.7 };   // keep in step with server.js DATA (a little inside its reach)
const DS = { start: null, sites: [], drop: null, beams: [], t: 0 };
const dataMine = () => gameMode === 'mp' ? (typeof myTeam !== 'undefined' ? myTeam : null) : 'me';
function dataBuild(map, add){
  const M = map.mission; DS.sites = []; DS.beams = [];
  const metal = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.45, metalness: 0.7 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.7, metalness: 0.1 });
  const tan = new THREE.MeshStandardMaterial({ color: 0x8a7a58, roughness: 0.8, metalness: 0.05 });
  const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
  /* a field laptop: base, keys, a screen tipped back and lit */
  const laptop = (col) => { const g = new THREE.Group();
    g.add(box(0.36, 0.025, 0.25, metal, 0, 0.0125, 0));
    g.add(box(0.32, 0.004, 0.14, plastic, 0, 0.027, 0.03));
    const lid = new THREE.Group(); lid.position.set(0, 0.025, -0.12); lid.rotation.x = -0.32;
    lid.add(box(0.36, 0.24, 0.015, metal, 0, 0.12, 0)); const scr = box(0.32, 0.2, 0.002, glow(col), 0, 0.125, 0.009); lid.add(scr); g.add(lid);
    g.userData.screen = scr; return g; };
  /* a rugged data case: tan shell, black latches, a status LED */
  const dcase = () => { const g = new THREE.Group();
    g.add(box(0.42, 0.14, 0.3, tan, 0, 0.07, 0));
    for (const x of [-0.12, 0.12]) g.add(box(0.05, 0.05, 0.02, metal, x, 0.1, 0.155));
    g.add(box(0.12, 0.02, 0.03, metal, 0, 0.15, 0));
    const led = box(0.025, 0.012, 0.025, glow(0x40e0ff), 0.16, 0.146, 0.1); g.add(led); g.userData.led = led; return g; };
  /* a data module clipped to a kiosk's face: a black box, cable, LEDs */
  const module = () => { const g = new THREE.Group();
    g.add(box(0.26, 0.18, 0.08, metal, 0, 0, 0.04));
    const led = box(0.03, 0.015, 0.01, glow(0x40e0ff), 0.08, 0.05, 0.085); g.add(led); g.userData.led = led;
    g.add(box(0.03, 0.4, 0.03, plastic, -0.08, -0.28, 0.02)); return g; };
  /* the uplink on the tower's rim: a case with a small dish on a mast */
  const uplink = () => { const g = dcase();
    const mast = box(0.03, 0.6, 0.03, metal, -0.12, 0.44, 0); g.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, 0.9), new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.5, side: THREE.DoubleSide }));
    dish.position.set(-0.12, 0.76, 0.04); dish.rotation.x = -1.1; g.add(dish); return g; };
  const s0 = M.start;
  DS.start = add(laptop(0x2ad8ff)); DS.start.position.set(s0.x, s0.y + (s0.vy || 0), s0.z); DS.start.rotation.y = Math.PI / 2;
  for (const s of M.sites){
    const o = add(s.id === 'kiosk' ? module() : s.id === 'tower' ? uplink() : s.kind === 'dl' ? laptop(0x2ad8ff) : dcase());
    o.position.set(s.x, s.y + (s.vy || 0), s.z); o.rotation.y = s.ry || 0;
    if (s.id === 'kiosk'){ o.position.x -= 0.1; }
    DS.sites.push(o);
    /* a thin beam over each place, for the team that has the mission */
    const beam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 30, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x40d8ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, fog: false })));
    beam.position.set(s.x, s.y + 15, s.z); beam.renderOrder = 3; DS.beams.push(beam);
  }
  DS.drop = add(dcase()); DS.drop.scale.setScalar(1.3); DS.drop.visible = false;
  DS.dropBeam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 40, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })));
  DS.dropBeam.renderOrder = 3; DS.dropBeam.visible = false;
  missionLocalReset();
}
function dataLocalReset(){
  const M = currentMap.mission;
  MS.st = { t: 'data', team: null, g: M.sites.map(() => 0), p: M.sites.map(() => 0), h: [], c: 0, done: 0, dr: null };
  MS.hold = null;
}
function dataFromServer(st){
  const before = MS.st, mine = dataMine();
  if (MS.hold){                                                   // keep a hold the server is still timing
    const h = MS.hold, base = h.i === -2 ? st.c : st.p[h.i];
    if ((h.i >= 0 && st.g[h.i]) || st.done || st.team !== mine) MS.hold = null; else h.base = base;
  }
  MS.st = st;
  const teamName = (t) => t === mine ? 'YOUR TEAM' : 'TEAM ' + String(t || '').toUpperCase();
  const site = (i) => currentMap.mission.sites[i].name;
  if (st.took) toast(teamName(st.took) + ' TOOK THE MISSION');
  if (st.got != null) toast('DATA: ' + site(st.got) + '  ·  ' + st.h.length + '/' + st.g.length);
  if (st.dropped) toast(teamName(st.dropped) + ' DROPPED THE DATA');
  if (st.recovered) toast(teamName(st.recovered) + ' HAS THE DATA NOW');
  if (st.freed) toast('THE MISSION IS FREE AGAIN');
  if (st.copied) toast('THE DATA IS COPIED  ·  ' + st.copied);
  void before;
}
/* where you are: which place H does something at, and what */
function dataHere(){
  const st = MS.st, M = currentMap.mission, mine = dataMine();
  const at = (q, r) => Math.hypot(me.x - q.x, me.z - q.z) <= (r || DATA_C.reach) && Math.abs(me.feetY - q.y) <= DATA_C.reachY;
  if (st.done) return null;
  if (st.dr && !st.team && at(st.dr, DATA_C.dropGrab)) return { k: 'recover' };
  if (at(M.start)){
    if (!st.team && !st.dr) return { k: 'take' };
    if (st.team === mine && st.h.length === st.g.length) return { k: 'copy', i: -2 };
    if (st.team === mine) return { k: 'need' };
  }
  if (st.team !== mine) return null;
  for (let i = 0; i < M.sites.length; i++){
    const s = M.sites[i]; if (st.g[i] || !at(s)) continue;
    return { k: s.kind === 'dl' ? 'dl' : 'grab', i };
  }
  return null;
}
function dataKey(down){
  const st = MS.st, mp = gameMode === 'mp';
  if (!down){ if (MS.hold){ dataLocalHoldEnd(); MS.hold = null; if (mp && socket) socket.emit('dStop'); } return; }
  if (!missionLive()){ toast('THE MISSION STARTS WITH THE ROUND'); return; }
  const h = dataHere(); if (!h) return;
  if (h.k === 'take'){ if (mp){ if (socket) socket.emit('dTake'); } else { st.team = 'me'; toast('YOU TOOK THE MISSION'); } Sfx.swap(); return; }
  if (h.k === 'recover'){ if (mp){ if (socket) socket.emit('dGrab', { i: -1 }); } else { st.team = 'me'; st.dr = null; } Sfx.swap(); return; }
  if (h.k === 'need'){ toast('BRING ALL FIVE PIECES OF DATA HERE'); return; }
  if (h.k === 'grab'){
    if (mp){ if (socket) socket.emit('dGrab', { i: h.i }); }
    else { st.g[h.i] = 1; st.h.push(h.i); toast('DATA: ' + currentMap.mission.sites[h.i].name + '  ·  ' + st.h.length + '/' + st.g.length); }
    Sfx.swap(); return;
  }
  /* a hold: a download, or the copy */
  const need = h.k === 'copy' ? DATA_C.copyMs : DATA_C.dlMs, base = h.k === 'copy' ? st.c : st.p[h.i];
  MS.hold = { i: h.i, t0: performance.now(), base, need, data: true };
  if (mp && socket) socket.emit('dUse', { i: h.i });
}
/* the range keeps what a let-go hold had */
function dataLocalHoldEnd(){
  if (gameMode === 'mp' || !MS.hold) return;
  const h = MS.hold, v = Math.min(h.need, h.base + performance.now() - h.t0);
  if (h.i === -2) MS.st.c = v; else MS.st.p[h.i] = v;
}
function dataFrame(dt){
  const st = MS.st, M = currentMap.mission, now = performance.now(), mine = dataMine(), mp = gameMode === 'mp';
  /* a hold: walk off, die or let go and it ends; on the range it finishes here */
  if (MS.hold){
    const h = MS.hold, q = h.i === -2 ? M.start : M.sites[h.i];
    const still = me.alive && keys['KeyH'] && Math.hypot(me.x - q.x, me.z - q.z) <= DATA_C.reach + 0.3;
    if (!still){ dataLocalHoldEnd(); MS.hold = null; if (mp && socket) socket.emit('dStop'); }
    else if (!mp && h.base + now - h.t0 >= h.need){
      MS.hold = null;
      if (h.i === -2){ toast('THE DATA IS COPIED'); Sfx.swap(); dataLocalReset(); }
      else { st.p[h.i] = DATA_C.dlMs; st.g[h.i] = 1; st.h.push(h.i); toast('DATA: ' + M.sites[h.i].name + '  ·  ' + st.h.length + '/' + st.g.length); Sfx.swap(); }
    }
  }
  /* the pieces in the world */
  const blink = Math.sin(now / 180) > 0, ours = st.team && st.team === mine;
  DS.sites.forEach((o, i) => {
    o.visible = !st.g[i];
    if (o.userData.led) o.userData.led.material.color.setHex(blink ? 0x40e0ff : 0x0a3040);
    if (o.userData.screen) o.userData.screen.material.color.setHex(MS.hold && MS.hold.i === i ? (blink ? 0x60ff90 : 0x208040) : 0x2ad8ff);
    const b = DS.beams[i]; b.visible = !!ours && !st.g[i]; b.material.opacity = 0.12 + 0.06 * Math.sin(now / 300 + i);
  });
  if (DS.start && DS.start.userData.screen) DS.start.userData.screen.material.color.setHex(st.done ? 0x60ff90 : st.team ? (ours ? 0x2ad8ff : 0xff5040) : (blink ? 0x2ad8ff : 0x10506a));
  if (DS.drop){ DS.drop.visible = !!st.dr; DS.dropBeam.visible = !!st.dr;
    if (st.dr){ DS.drop.position.set(st.dr.x, st.dr.y, st.dr.z); DS.drop.rotation.y = now / 1400;
      DS.dropBeam.position.set(st.dr.x, st.dr.y + 20, st.dr.z); DS.dropBeam.material.opacity = 0.16 + 0.08 * Math.sin(now / 300); } }
  dataHud(now);
}
function dataHud(now){
  const s = document.getElementById('mStatus'), p = document.getElementById('mPrompt'), bar = document.getElementById('mBar'), txt = document.getElementById('mText');
  if (!s || !p) return;
  const st = MS.st, mine = dataMine(), n = st.h.length, all = st.g.length;
  const dots = st.g.map(v => v ? '●' : '○').join(' ');
  const who = !st.team ? (st.dr ? 'DATA DROPPED  ·  PICK IT UP TO TAKE OVER' : 'MISSION OPEN  ·  TAKE IT IN THE EAST CONTROL ROOM')
            : st.team === mine ? (n === all ? 'ALL DATA  ·  COPY IT IN THE EAST CONTROL ROOM' : 'YOUR TEAM HAS THE MISSION')
            : 'TEAM ' + String(st.team).toUpperCase() + ' HAS THE MISSION';
  s.textContent = 'DATA ' + dots + '  ' + n + '/' + all + '  ·  ' + who;
  let msg = '', prog = -1;
  if (gameState === 'playing' && me.alive){
    if (MS.hold){ const h = MS.hold, v = Math.min(1, (h.base + now - h.t0) / h.need), left = Math.max(0, Math.ceil((h.need - h.base - (now - h.t0)) / 1000));
      prog = v; msg = (h.i === -2 ? 'COPYING THE DATA  ' : 'DOWNLOADING  ') + left + 's'; }
    else { const h = dataHere();
      if (h) msg = h.k === 'take' ? '[H] TAKE THE MISSION' : h.k === 'recover' ? '[H] PICK UP THE DATA' : h.k === 'need' ? 'DATA ' + n + '/' + all + '  ·  BRING ALL FIVE'
               : h.k === 'grab' ? '[H] TAKE THE DATA' : h.k === 'copy' ? '[H] HOLD ' + Math.ceil((DATA_C.copyMs - st.c) / 1000) + 's · COPY THE DATA'
               : '[H] HOLD ' + Math.ceil((DATA_C.dlMs - st.p[h.i]) / 1000) + 's · DOWNLOAD'; }
  }
  p.style.display = msg ? '' : 'none';
  if (msg){ txt.textContent = msg; bar.style.width = (prog < 0 ? 0 : prog * 100) + '%'; bar.parentNode.style.display = prog < 0 ? 'none' : ''; }
}


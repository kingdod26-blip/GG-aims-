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
function missionCarrying(){ return !!(missionActive() && MS.st && MS.st.d.by && MS.st.d.by === missionMyId()); }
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
  MS.st = { f: M.fuses.map(() => 0), v: 0, d: { by: null, x: M.drive.x, y: M.drive.y, z: M.drive.z, home: 1 } };
  MS.hold = null; MS.doorOpenT = 0;
  missionApplyDoor();
}
/* What the server says is true. */
function missionFromServer(st){
  if (!MS.on || !st) return;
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

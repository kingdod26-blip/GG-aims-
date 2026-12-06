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

   Nothing runs at load but definitions and one missionBuild for the arena
   world.js built before this file loaded (end of file). buildArena calls missionBuild,
   loop() calls missionFrame, the H key calls missionKey.
   ============================================================= */
const MISSION_C = { onMs: 5000, offMs: 3000, reach: 1.7, reachY: 1.5, grab: 1.6, slow: 0.85 };   // keep onMs/offMs/reach in step with server.js MISSION
const MS = {
  on: false,              // this map has a mission
  st: null,               // { f: [0/1 x3], v: 0/1, d: { by, x, y, z, home } }
  hold: null,             // { i, t0, need, on }  the hold in progress
  parts: [],              // meshes this module owns (removed on a rebuild)
  doors: [], doorOpenT: 0,      // the vault's door and the lab stair's (each { mesh, col, y0, dy, lab }): the fuses open both
  fuseLamps: [], courtLamps: [], drive: null, beacon: null,
  loot: [],               // 绿洲镇's lab loot, one mesh a piece (map.mission.loot; st.l says where each is)
  keep: new Set(),         // parts that are the map's own (the shutters, the generator's top, the tunnel gate): shown in every mode
};
/* Only MISSION mode has the mission (Jack, 2026-12-03): a duel room on the
   same map has no fuses, drive or extract (its vault door just stays shut).
   The practice range keeps it, to try it out. */
function missionActive(){ return MS.on && (gameMode !== 'mp' || (typeof roomMode !== 'undefined' && roomMode === 'mission')); }
/* is the flue's hatch shut? (its ladder is out of use while it is) */
function missionFlueShut(){ return MS.doors.some(D => D.flue && D.col && D.col.miny > -59); }
function missionCarrierId(){ return missionActive() && MS.st && MS.st.d && MS.st.d.by; }
function missionCarrying(){ return !!(missionActive() && MS.st && MS.st.d && MS.st.d.by && MS.st.d.by === missionMyId()); }
function missionMyId(){ return gameMode === 'mp' ? (typeof myId !== 'undefined' ? myId : null) : 'me'; }

/* =============================================================
   THE MISSION, PRESENTED (2026-12-04). Jack: "the mission you should also
   look at the details saltline build it" - and, picking from what Saltline
   has: the radio voice, the opening location card, the objective panel and
   the debrief screen; "the debrief screen should also give the option to
   quit to menu, and also there should be nothing on the screen or map about
   the mission unless the player took it".
   - TAKEN: the Power Station's data run is taken at the east control room
     (your team holds it: `st.team`); 绿洲镇 has no take point, so you take
     it by starting on it - a fuse hold, or picking the drive up. Until then
     no objective panel, no mission radio or toasts, no mission marks on
     either map, no drive/data beacons; the run's own things (the timer, the
     ways out of the Power Station, the lockdown and TxF) stay for everyone.
     Once taken it stays taken for the run, so a dropped drive or data is
     still shown to you. A new run (or the range's reset) clears it.
   - RADIO: one line at a time from CONTROL, typed in at the lower left and
     spoken (Voice, hud.js), queued so lines never talk over each other.
   - LOCATION CARD: the place, then your side, typed in at the lower left as
     a run starts (and as you enter the range), once the loading screen has
     lifted.
   - OBJECTIVE PANEL: what to do now in words, pips for the progress, and
     the old status line's details under it; under the corner map.
   - DEBRIEF: when you get out, go down, or the run ends (with every team's
     result), and on the range when the drive is out or the data copied.
     REDEPLOY / WATCH THE RUN and QUIT TO MENU. It frees the mouse; the
     buttons take it back.
   ============================================================= */
const MPR = { took: false, q: [], radioEl: null, radioUntil: 0, cardEl: null, objEl: null, debEl: null, debKey: '', t0: 0,
              introPending: false, wasAlive: true, res: null, objKey: '' };
const RADIO = {
  intro: 'Control. You are on the ground. Keep your head down.',
  fuse: {
    took: 'Control. You are on it. Three fuse boxes round the town power the lab door in this courtyard. Switch them all on.',
    on: (n, all) => n >= all ? 'All three fuses are live.' : 'Fuse on. ' + n + ' of ' + all + '.',
    off: 'A fuse just went dark. Someone else wants that vault.',
    vault: 'Power is on. The lab door and the vault are open. Down the stair in the courtyard, take the drive. Anything else you carry out of that lab pays.',
    mine: 'You have the drive. Get it down the drain off the qanat.',
    theirs: (who) => who + ' has the drive. Take it off them.',
    dropped: 'The drive is on the ground. Pick it up.',
    out: (who) => who + ' got the drive out.',
  },
  /* 绿洲镇 stage 2: the lockdown and 哈姆克 (to everyone in the run: it shuts the lab on all of you) */
  blast: {
    warn: 'Control. Something is wrong under the lab: the engine in the power plant is running away. It goes in a minute. Get out of the lab and off the town over it, now.',
    gone: 'The engine blew. The lab is gone, and the town over it. The drain is buried with it. Hold where you are.',
  },
  hamke: {
    locked: 'Lockdown. Every door in the lab just sealed, the drain too. 哈姆克 is out of his office, in the cistern. You have to put him down.',
    down: '哈姆克 is down. Out cold, not dead. The doors are opening, and the vault with them.',
    reset: 'The lab has gone quiet. 哈姆克 is back behind his door. The way in is open again.',
  },
  /* 绿洲镇 stage 5: 哈姆克 on the minaret, his key, the road gate (to everyone still in) */
  minaret: {
    wake: 'Control. 哈姆克 is up. He is on the minaret with a rifle, and the door at its foot is bricked up. Keep moving, keep under cover, and shoot him off it. His key opens the road gate.',
    fell: '哈姆克 is off the minaret. He came down hard. His key is on him: whoever takes it can open the road gate.',
    mine: 'You have the key. The road gate, east, where the road meets the wall. Go.',
    theirs: (who) => who + ' has 哈姆克\'s key. They are going for the road gate.',
    dropped: 'The key is on the ground again. Take it.',
  },
  data: {
    took: 'Control. The job is yours. Five pieces of data round the site, then copy them here in the east control room.',
    got: (n, all) => n >= all ? 'That is all five. Back to the east control room and copy them.' : 'Got it. ' + n + ' of ' + all + '.',
    dropped: 'You lost the data. It is on the floor where you fell.',
    lost: 'Another team has your data now. Take it back.',
    back: 'You have the data back.',
    copied: 'Copy done. Something is waking in the turbine hall. Get out.',
    out: 'Your team is out with the data. Good work.',
  },
};
function missionTaken(){
  if (!missionActive() || !MS.st) return false;
  if (MS.st.t === 'data' && !MPR.took){ const mine = dataMine(); if (mine && MS.st.team === mine) missionTook(); }
  if (MS.st.tk && !MPR.took){ const me_ = gameMode === 'mp' ? ((typeof myTeam !== 'undefined' && myTeam) || myId) : 'me'; if (MS.st.tk.includes(me_)) missionTook(); }   // 绿洲镇: taken at the clinic
  return MPR.took;
}
function missionTook(){
  if (MPR.took) return; MPR.took = true;
  const M = currentMap && currentMap.mission;
  radio(M && M.type === 'data' ? RADIO.data.took : RADIO.fuse.took);
}
function missionUntake(){ MPR.took = false; MPR.q.length = 0; MPR.objKey = ''; }
/* ---- the radio ---- */
function radio(line){
  if (!line || !missionActive()) return;
  if (MPR.q[MPR.q.length - 1] === line) return;
  MPR.q.push(line); if (MPR.q.length > 4) MPR.q.shift();
}
function radioFrame(now){
  if (!MPR.radioEl){
    const el = MPR.radioEl = document.createElement('div'); el.id = 'mRadio';
    el.innerHTML = '<span class="mr-who">CONTROL</span><span class="mr-t"></span>'; document.body.appendChild(el);
  }
  const el = MPR.radioEl;
  if (now < MPR.radioUntil) return;
  if (el.classList.contains('on')){ el.classList.remove('on'); MPR.radioUntil = now + 450; return; }
  if (!MPR.q.length || (typeof playLoading !== 'undefined' && playLoading)) return;
  const line = MPR.q.shift(), tx = el.querySelector('.mr-t');
  tx.textContent = line; tx.style.setProperty('--n', line.length);
  void el.offsetWidth; el.classList.add('on');
  MPR.radioUntil = now + Math.max(3800, 1400 + line.length * 62);
  if (typeof Voice !== 'undefined') Voice.say(line, { rate: 1.02, pitch: 0.95, volume: 0.85 });
}
function radioClear(){ MPR.q.length = 0; MPR.radioUntil = 0; if (MPR.radioEl) MPR.radioEl.classList.remove('on'); }
/* ---- the location card ---- */
function missionIntro(){ MPR.introPending = true; MPR.t0 = performance.now(); MPR.wasAlive = true; }
function locCard(){
  if (!MPR.cardEl){
    const el = MPR.cardEl = document.createElement('div'); el.id = 'mLoc';
    el.innerHTML = '<i></i><b></b><span></span>'; document.body.appendChild(el);
  }
  const el = MPR.cardEl, map = currentMap || {};
  let side = 'TARGET PRACTICE  —  SOLO';
  if (gameMode === 'mp'){
    const mine = typeof myTeam !== 'undefined' ? myTeam : null;
    const n = (typeof lastMeta !== 'undefined' && lastMeta && mine) ? lastMeta.players.filter(q => q.team === mine).length : 1;
    side = 'ELITE FORCE  —  TEAM ' + String(mine || '?').toUpperCase() + '  ·  ' + Math.max(1, n) + (n > 1 ? ' OPERATORS' : ' OPERATOR');
  }
  const title = String(map.name || 'UNKNOWN') + '  ·  AHSARAH  ·  2026';
  el.querySelector('b').textContent = title; el.querySelector('b').style.setProperty('--n', title.length);
  el.querySelector('span').textContent = side;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(MPR.cardT); MPR.cardT = setTimeout(() => el.classList.remove('on'), 5200);
}
/* ---- the objective panel ---- */
function objectiveFrame(){
  if (!MPR.objEl){
    const el = MPR.objEl = document.createElement('div'); el.id = 'mObj';
    el.innerHTML = '<div class="mo-k">OBJECTIVE</div><div class="mo-t"></div><div class="mo-p"></div><div class="mo-s"></div>'; document.body.appendChild(el);
  }
  const el = MPR.objEl, show = (missionTaken() || !!(MS.st && MS.st.cz && MS.st.t !== 'data')) && gameState === 'playing';   // after the blast it is everyone's
  el.style.display = show ? '' : 'none';
  if (!show) return;
  const mp = document.getElementById('mapPanel');           // sit under the corner map, whatever size it is
  if (mp){ const top = mp.offsetTop + mp.offsetHeight + 12; if (MPR.objTop !== top){ MPR.objTop = top; el.style.top = top + 'px'; } }
  const st = MS.st, o = objectiveNow(st);
  const key = o.t + '|' + o.done + '/' + o.all + '|' + o.sub;
  if (key === MPR.objKey) return; MPR.objKey = key;
  el.querySelector('.mo-t').textContent = o.t;
  el.querySelector('.mo-p').innerHTML = o.all ? Array.from({ length: o.all }, (_, i) => '<i class="' + (i < o.done ? 'on' : '') + '"></i>').join('') + '<b>' + o.done + '/' + o.all + '</b><span>' + esc(o.what) + '</span>' : '';
  el.querySelector('.mo-s').textContent = o.sub;
}
function objectiveNow(st){
  const mine = missionMyId();
  if (st.t === 'data'){
    const team = dataMine(), n = st.h.length, all = st.g.length, ours = st.team === team;
    let t;
    if (st.gone) t = 'The data is gone';
    else if (st.done) t = ours ? 'Get out with the data' : 'Get out alive';
    else if (!ours) t = st.dr ? 'Pick up the dropped data' : 'Take the data back';
    else if (n === all) t = 'Copy the data in the east control room';
    else t = n ? 'Find the remaining ' + (all - n) + ' pieces of data' : 'Find the five pieces of data';
    const k = st.k, kTxt = !k ? '' : k.gone ? 'KEYCARD GONE' : k.t ? (k.t === team ? 'YOU HAVE THE KEYCARD → THE CITY GATE' : 'TEAM ' + String(k.t).toUpperCase() + ' HAS THE KEYCARD') : 'KEYCARD ON THE FLOOR';
    const al = runAllies(), aTxt = al.length ? 'ALLY ' + al.map(q => String(q).toUpperCase()).join(', ') : '';
    return { t, done: n, all, what: 'DATA', sub: [kTxt, aTxt].filter(Boolean).join('  ·  ') };
  }
  const on = st.f.filter(v => v).length, all = st.f.length, d = st.d, carrying = d.by && d.by === mine;
  let t, who = '';
  if (d.by && !carrying){ const meta = (typeof lastMeta !== 'undefined' && lastMeta) ? lastMeta.players.find(q => q.id === d.by) : null; who = meta ? meta.name : 'SOMEONE'; }
  if (st.cz) return minaretObjective(st, all);
  if (st.lk === 1) t = 'Put 哈姆克 down in the cistern';
  else if (carrying) t = 'Get the drive down the drain off the qanat';
  else if (d.by) t = 'Take the drive off ' + who;
  else if (!d.home) t = 'Pick up the dropped drive';
  else if (st.v) t = 'Take the drive from the vault';
  else t = on ? 'Switch on the remaining ' + (all - on) + (all - on > 1 ? ' fuses' : ' fuse') : 'Switch on the three fuse boxes';
  const n = missionLootMine();
  return { t, done: st.v ? all : on, all, what: 'FUSES', sub: (st.lk === 1 ? 'LOCKDOWN  ·  EVERY DOOR SHUT' : st.v ? 'LAB DOOR AND VAULT OPEN' : 'LAB DOOR LOCKED') + (n ? '  ·  CARRYING ' + n + ' LOOT' : '') };
}
/* ---- the debrief ---- */
function debriefOn(){ return !!(MPR.debEl && MPR.debEl.style.display !== 'none'); }
function debriefHide(){ if (MPR.debEl) MPR.debEl.style.display = 'none'; MPR.debKey = ''; }
function debriefShow(kind){
  if (MPR.debKey === kind) return; MPR.debKey = kind;
  if (!MPR.debEl){
    const el = MPR.debEl = document.createElement('div'); el.id = 'mDeb'; el.style.display = 'none';
    el.innerHTML = '<div class="md-card"><div class="md-k"></div><h2 class="md-h"></h2><div class="md-rating"><span>RATING</span><b></b></div>'
      + '<dl class="md-stats"></dl><div class="md-res"></div><div class="md-act"><button class="md-btn md-pri" type="button"></button><button class="md-btn md-quit" type="button">QUIT TO MENU</button></div></div>';
    document.body.appendChild(el);
    el.querySelector('.md-quit').onclick = () => { Sfx.swap(); debriefHide(); quitToMenu(); };
    el.querySelector('.md-pri').onclick = () => {
      Sfx.swap(); const k = MPR.debKey; debriefHide();
      if (gameMode !== 'mp' && (k === 'drive' || k === 'copied')){ MS.mode = null; startPlay('bots'); return; }   // the range: a fresh go (MS.mode = null re-runs the intro)
      if (k === 'out') MPR.debKey = 'out-seen';                    // watching: don't put it back up
      if (me.alive) lockPointer();
    };
  }
  const el = MPR.debEl, M = currentMap && currentMap.mission, st = MS.st || {}, mp = gameMode === 'mp';
  const mine = typeof myTeam !== 'undefined' ? myTeam : null;
  const secs = Math.max(0, Math.round((performance.now() - MPR.t0) / 1000)), clock = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
  const meMeta = mp && typeof lastMeta !== 'undefined' && lastMeta ? lastMeta.players.find(q => q.id === myId) : null;
  const kills = mp ? (meMeta && meMeta.kills) || 0 : localKills;
  const data = st.t === 'data', objDone = data ? !!(st.done && st.team === dataMine()) : kind === 'drive' || RN.out === 'drain';
  const objTxt = !MPR.took && !objDone ? 'NOT TAKEN' : data ? (st.h ? st.h.length : 0) + '/' + (st.g ? st.g.length : 5) + (st.done && st.team === dataMine() ? '  ·  COPIED' : '')
               : (objDone ? 'DRIVE OUT' : (st.f ? st.f.filter(v => v).length : 0) + '/3 FUSES');
  const outHow = RN.out ? (RUN_HOW[RN.out] || RN.out) : '';
  let head, rating, pri;
  if (kind === 'drive'){ head = 'The drive is out'; rating = 'CLEAN'; pri = 'REDEPLOY'; }
  else if (kind === 'copied'){ head = 'The data is copied'; rating = 'CLEAN'; pri = 'REDEPLOY'; }
  else if (kind === 'out'){ head = 'You got out'; rating = objDone ? 'CLEAN' : 'OUT ALIVE'; pri = 'WATCH THE RUN'; }
  else if (kind === 'down'){ head = 'Signal lost'; rating = 'DOWN'; pri = 'WATCH THE RUN'; }
  else { const top = (MPR.res || [])[0];                     // the same results the table shows
         head = !top || !top.score ? 'Nobody got out' : top.team === mine ? (top.win ? 'Your team wins' : 'Your team tops the run') : 'Team ' + String(top.team).toUpperCase() + (top.win ? ' wins' : ' tops the run');
         rating = RN.out ? (objDone ? 'CLEAN' : 'OUT ALIVE') : me.alive ? 'STAYED IN' : 'DOWN'; pri = 'REDEPLOY'; }
  el.querySelector('.md-k').textContent = String((currentMap && currentMap.name) || '') + '  ·  DEBRIEF';
  el.querySelector('.md-h').textContent = head;
  const rb = el.querySelector('.md-rating b'); rb.textContent = rating; rb.className = rating === 'DOWN' || rating === 'STAYED IN' ? 'bad' : '';
  const row = (k, v) => '<div><dt>' + k + '</dt><dd>' + esc(String(v)) + '</dd></div>';
  const res = MPR.res || [], myRow = res.find(r => r.team === mine);
  const lootN = !data && st.l ? st.l.filter(L => L.by && L.by === missionMyId()).length : 0;
  el.querySelector('.md-stats').innerHTML = row('TIME', clock) + row('KILLS', kills) + row('OBJECTIVE', objTxt) + (lootN ? row('LOOT', lootN) : '')
    + (outHow ? row('WAY OUT', outHow) : '') + (myRow ? row('SCORE', myRow.score) : '');
  const n = (M && M.sites) ? M.sites.length : 0;
  el.querySelector('.md-res').innerHTML = kind === 'over' && res.length ? '<table>' + res.map((r, i) => '<tr class="' + (r.team === mine ? 'me' : '') + '"><td>' + (i + 1) + '</td><td>TEAM ' + esc(String(r.team).toUpperCase())
      + (r.team === mine ? ' (YOU)' : '') + '<small>' + esc((r.names || []).join(', ')) + '</small></td><td>' + (r.out ? esc(r.out.toUpperCase()) : 'STAYED IN') + '</td><td>' + (n ? 'DATA ' + r.data + '/' + n : [r.drive ? 'DRIVE' : '', r.key ? 'KEY' : '', r.cbeat ? 'CISTERN WON' : '', r.beat ? '哈姆克 BEATEN' : '', r.loot ? 'LOOT ' + r.loot : ''].filter(Boolean).join(' · ') || '—')
      + '</td><td class="sc">' + r.score + (r.win ? ' <em>' + (r.ally ? 'ALLY WIN' : 'WIN') + '</em>' : '') + '</td></tr>').join('') + '</table>' : '';
  el.querySelector('.md-pri').textContent = pri;
  el.style.display = '';
  radioClear();
  try { document.exitPointerLock(); } catch (e) {}
}
function presentFrame(now){
  if (MPR.introPending && gameState === 'playing' && !(typeof playLoading !== 'undefined' && playLoading)){
    MPR.introPending = false; MPR.t0 = now; locCard(); radio(RADIO.intro);
  }
  /* going down in a live run */
  if (gameMode === 'mp' && missionPhase === 'live'){
    if (MPR.wasAlive && !me.alive && !RN.out) debriefShow('down');
    MPR.wasAlive = me.alive;
  } else MPR.wasAlive = me.alive;
  if (gameMode === 'mp' && RN.out && missionPhase === 'live' && MPR.debKey !== 'out' && MPR.debKey !== 'out-seen') debriefShow('out');
  radioFrame(now);
  objectiveFrame();
}

/* ---- the world's mission pieces, made with the arena ---- */
function missionBuild(map){
  hdoorBuild(map);                                                    // the H doors stand in every mode
  /* a new arena: the collapse's lists hold the old one's colliders and meshes (stage 3) */
  if (typeof CZ !== 'undefined'){ collapseFxClear(); Object.assign(CZ, { on: false, saved: [], added: [], walls: [], vis: [], hid: [], cols: [], shake: 0, tremor: 0 }); }
  for (const m of MS.parts){ scene.remove(m); if (m.geometry) m.geometry.dispose(); }
  MS.parts.length = 0; MS.fuseLamps.length = 0; MS.courtLamps.length = 0; MS.keep.clear();
  if (typeof worksReset === 'function'){ worksReset(); WK.doors = []; WK.lid = []; WK.covers = []; WK.cols = []; WK.tgate = null; WK.tcol = null; RN.st = null; RN.out = null; runResults(null); }
  MS.hold = null; MS.doors = []; MS.take = null;
  const M = map.mission; MS.on = !!M;
  missionHud();
  if (!M) { MS.st = null; return; }
  const add = (m) => { scene.add(m); MS.parts.push(m); return m; };
  const keep = (m) => { add(m); MS.keep.add(m); return m; };
  if (M.type === 'data'){ worksBuild(map, add, keep); dataBuild(map, add); return; }   // the Power Station's data run, the lockdown and TxF (below)
  minaretBuild(map, add, keep);                                   // stage 5: the road gate's leaves, 哈姆克's key, the laser
  /* the doors the fuses open: the vault's (slides up into the wall) and,
     since 2026-12-04, the lab stair's in the clinic courtyard (sinks into
     the ground). Steel slabs with a hazard band; walls to shots while shut
     (wallMeshes), and their colliders lifted out of every test when open. */
  const steel = new THREE.MeshStandardMaterial({ color: 0x5a6066, roughness: 0.45, metalness: 0.8 });
  const hazard = new THREE.MeshStandardMaterial({ color: 0xc9a020, roughness: 0.6 });
  for (const db of map.boxes.filter(b => b.mat === 'vaultdoor' || b.mat === 'labdoor' || b.mat === 'flueseal' || b.mat === 'cistdoor')){
    const cist = db.mat === 'cistdoor', lab = db.mat === 'labdoor', flue = db.mat === 'flueseal', mesh = add(new THREE.Mesh(new THREE.BoxGeometry(db.w, db.h, db.d), steel));
    mesh.position.set(db.x, boxY(db) + db.h / 2, db.z);
    if (flue){                                            // the flue's hatch: a chequered steel plate, a hazard border, a lifting ring
      mesh.geometry.dispose(); mesh.geometry = new THREE.BoxGeometry(db.w, 0.08, db.d); mesh.position.y = boxY(db) + db.h - 0.04;   // drawn as the plate (the collider is the thicker box)
      const top = 0.04, chq = new THREE.MeshStandardMaterial({ color: 0x6c7075, roughness: 0.55, metalness: 0.75 });
      for (const [w, d, x, z] of [[db.w, 0.12, 0, -db.d / 2 + 0.06], [db.w, 0.12, 0, db.d / 2 - 0.06], [0.12, db.d - 0.24, -db.w / 2 + 0.06, 0], [0.12, db.d - 0.24, db.w / 2 - 0.06, 0]]){
        const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), hazard); e.position.set(x, top + 0.006, z); mesh.add(e); }
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++){
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.01, 0.04), chq);
        s.position.set(-db.w / 2 + 0.3 + i * (db.w - 0.6) / 5, top + 0.005, -db.d / 2 + 0.3 + j * (db.d - 0.6) / 5); s.rotation.y = (i + j) % 2 ? 0.785 : -0.785; mesh.add(s);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 14), steel); ring.rotation.x = Math.PI / 2; ring.position.set(0, top + 0.02, db.d / 2 - 0.35); mesh.add(ring);
      wallMeshes.push(mesh);
      const col = colliders.find(c => Math.abs(c.minx - (db.x - db.w / 2)) < 1e-3 && Math.abs(c.minz - (db.z - db.d / 2)) < 1e-3
                                   && Math.abs(c.miny - boxY(db)) < 1e-3 && Math.abs(c.maxy - (boxY(db) + db.h)) < 1e-3) || null;
      if (col) col.shut = { miny: col.miny, maxy: col.maxy };
      /* opens by sliding off south along the alley, and stays there, lifted onto the ground */
      MS.doors.push({ mesh, col, y0: mesh.position.y, z0: db.z, dz: db.d + 0.1, dy: 0.02, flue: true });
      MS.keep.add(mesh);
      continue;
    }
    if (cist){   /* the cistern's shutter (2026-12-07): a ribbed steel slab with hazard chevrons at its foot, dropping from the lintel */
      for (let k = 0; k < 7; k++){ const rib = new THREE.Mesh(new THREE.BoxGeometry(db.w + 0.04, 0.06, db.d), steel); rib.position.y = -db.h / 2 + 0.5 + k * (db.h - 0.8) / 6; mesh.add(rib); }
      const n = Math.max(2, Math.round(db.d / 0.5));
      for (let k = 0; k < n; k++){ const c = new THREE.Mesh(new THREE.BoxGeometry(db.w + 0.03, 0.3, db.d / n * 0.5), hazard); c.position.set(0, -db.h / 2 + 0.2, -db.d / 2 + (k + 0.5) * db.d / n); c.rotation.x = 0.6; mesh.add(c); }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(db.w + 0.06, 0.08, db.d), new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.6 })); foot.position.y = -db.h / 2 + 0.04; mesh.add(foot);
    } else if (lab){
      const band = new THREE.Mesh(new THREE.BoxGeometry(db.w, 0.22, db.d + 0.02), hazard); band.position.y = 0.55 - db.h / 2; mesh.add(band);
      for (const x of [-db.w / 4, db.w / 4]){ const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, db.h - 0.3, db.d + 0.04), steel); rib.position.x = x; mesh.add(rib); }
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, db.d + 0.08), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5, metalness: 0.6 }));
      lock.position.set(db.w / 2 - 0.3, 0.05, 0); mesh.add(lock);
    } else {
      const band = new THREE.Mesh(new THREE.BoxGeometry(db.w + 0.02, 0.25, db.d), hazard); band.position.y = 0.6 - db.h / 2; mesh.add(band);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 20), steel);
      wheel.rotation.y = Math.PI / 2; wheel.position.set(-db.w / 2 - 0.05, 0.1, 0); mesh.add(wheel);
    }
    wallMeshes.push(mesh);
    const col = colliders.find(c => Math.abs(c.minx - (db.x - db.w / 2)) < 1e-3 && Math.abs(c.minz - (db.z - db.d / 2)) < 1e-3
                                 && Math.abs(c.miny - boxY(db)) < 1e-3 && Math.abs(c.maxy - (boxY(db) + db.h)) < 1e-3) || null;
    if (col) col.shut = { miny: col.miny, maxy: col.maxy };
    MS.doors.push({ mesh, col, y0: mesh.position.y, dy: lab ? -(db.h + 0.05) : 4.05, lab, cist });
    MS.keep.add(mesh);                                    // the doors stand in every mode (a duel keeps the vault shut, the lab open)
  }
  /* the take point (2026-12-04): a laptop on the clinic's consulting desk */
  if (M.take){
    const g = new THREE.Group(), mt = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.45, metalness: 0.7 });
    const b = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    b(0.36, 0.025, 0.25, mt, 0, 0.0125, 0);
    const lid = new THREE.Group(); lid.position.set(0, 0.025, -0.12); lid.rotation.x = -0.32; g.add(lid);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.015), mt); lb.position.y = 0.12; lid.add(lb);
    const scr = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.002), new THREE.MeshBasicMaterial({ color: 0x2ad8ff })); scr.position.set(0, 0.125, 0.009); lid.add(scr);
    g.position.set(M.take.x, M.take.y + (M.take.vy || 0), M.take.z); g.rotation.y = Math.PI; g.userData.screen = scr;
    MS.take = add(g);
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
    if (fl.ax === 'x') l.position.set(fl.x + (i - 1) * 0.4, fl.y, fl.z - 0.14); else l.position.set(fl.x + 0.14, fl.y, fl.z + (i - 1) * 0.4);
    MS.courtLamps.push(l);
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
  /* the lab loot (stage 1): boxed 静息片, 脑机 parts, test records */
  MS.loot = [];
  const lm = (c, r, mt) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt || 0 });
  for (const L of (M.loot || [])){
    const g = new THREE.Group(), b = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    if (L.kind === 'pills'){                            // a carton of 静息片: white, a blue band, a red cross label
      b(0.5, 0.3, 0.36, lm(0xd9d6cc, 0.8), 0, 0.15, 0); b(0.505, 0.06, 0.365, lm(0x2f5fa8, 0.6), 0, 0.2, 0);
      b(0.12, 0.12, 0.01, new THREE.MeshBasicMaterial({ color: 0xc83a3a }), 0.12, 0.13, 0.185);
    } else if (L.kind === 'parts'){                     // a 脑机 part: a dark module with a lit port, a headband beside it
      b(0.34, 0.1, 0.24, lm(0x24282d, 0.45, 0.6), 0, 0.05, 0);
      b(0.05, 0.02, 0.05, new THREE.MeshBasicMaterial({ color: 0x40e0ff }), 0.11, 0.11, 0.07);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 16, Math.PI * 1.3), lm(0x8a9099, 0.35, 0.8)); band.rotation.x = -Math.PI / 2; band.position.set(-0.05, 0.12, 0); g.add(band);
    } else {                                            // test records: a buff folder with papers in it and a red tab
      b(0.32, 0.03, 0.24, lm(0xc9a66b, 0.9), 0, 0.015, 0); b(0.3, 0.012, 0.22, lm(0xf1eee6, 0.9), 0.01, 0.036, 0.004);
      b(0.05, 0.034, 0.03, lm(0xb83232, 0.7), -0.12, 0.017, 0.12);
    }
    g.position.set(L.x, L.y, L.z); g.rotation.y = (L.x * 7 + L.z * 3) % 6.28;
    MS.loot.push(add(g));
  }
  missionLocalReset();
}
/* The range's own copy of the rules (a match takes the server's). */
/* Quitting to the menu (2026-12-04, Jack: "for target practice everything
   should be reset and not memorised once i quit to menu"). The range keeps
   its own copy of the mission, and it was only reset when the MODE changed,
   so quitting and pressing PREPARE again found the fuses, the take, the
   doors and the drive as you left them. Now quitting wipes it all, and
   MS.mode = null makes the next go start fresh with its intro, as REDEPLOY
   does. A match's state is the server's, so only the screen is cleared. */
function missionQuit(){
  MS.hold = null;
  if (MS.st && gameMode !== 'mp' && currentMap && currentMap.mission) missionLocalReset();
  MS.mode = null;
  worksReset(); runHudReset(); runResults(null); radioClear(); debriefHide(); missionUntake(); hamkeUndark(); collapseApply(false);
  if (MPR.objEl) MPR.objEl.style.display = 'none';
  missionHud();
}
function missionLocalReset(){
  const M = currentMap && currentMap.mission; if (!M) return;
  if (M.type === 'data'){ dataLocalReset(); return; }
  MS.st = { f: M.fuses.map(() => 0), v: 0, tk: [], d: { by: null, x: M.drive.x, y: M.drive.y, z: M.drive.z, home: 1 },
            l: (M.loot || []).map(L => ({ by: null, x: L.x, y: L.y, z: L.z, g: 0 })), lk: 0, hk: null, mn: 0, k: null, ro: 0 };   // the range has no lockdown (哈姆克 is the server's)
  MS.hold = null; for (const D of MS.doors) D.t = 0; missionUntake();
  collapseApply(false);
  missionApplyDoor();
}
/* What the server says is true. */
function missionFromServer(st){
  if (!MS.on || !st) return;
  if (st.t === 'data'){ dataFromServer(st); return; }
  const before = MS.st;
  MS.st = { f: st.f, v: st.v, d: st.d, tk: st.tk || [], l: st.l || [], lk: st.lk || 0, hk: st.hk || null, cz: st.cz || 0, mn: st.mn || 0, k: st.k || null, ro: st.ro || 0 };
  minaretFromServer(st, before);                            // stage 5: 哈姆克 on the minaret, his key, the road gate
  /* told only once you have taken the mission (MPR, above) */
  const told = missionTaken();
  if (st.fuse && told) radio(st.on ? RADIO.fuse.on(st.f.filter(v => v).length, st.f.length) : RADIO.fuse.off);
  if (st.v && !(before && before.v)) { if (told) radio(RADIO.fuse.vault); }
  if (st.took && told) radio(st.d && st.d.by === missionMyId() ? RADIO.fuse.mine : RADIO.fuse.theirs(st.took));
  if (st.dropped && told) radio(RADIO.fuse.dropped);
  if (st.won && told && !(st.d && st.d.by === missionMyId())) radio(RADIO.fuse.out(st.won));
  if (st.locked){ radio(RADIO.hamke.locked); toast('LOCKDOWN  ·  哈姆克 IS IN THE CISTERN'); Sfx.alarm(); }
  if (st.hamkeDown){ radio(RADIO.hamke.down); toast('哈姆克 IS DOWN  ·  THE DOORS ARE OPEN'); Sfx.swap(); }
  if (st.lkReset) radio(RADIO.hamke.reset);
  collapseApply(!!MS.st.cz, !!st.blast);                    // stage 3: the town over the lab falls (and, live, the blast)
  if (MS.hold && MS.st.f[MS.hold.i] === (MS.hold.on ? 1 : 0)) MS.hold = null;   // someone beat you to it
  missionApplyDoor();
}
function missionApplyDoor(){
  const act = missionActive(), fused = !!(MS.st && MS.st.v), locked = !!(MS.st && MS.st.lk === 1);   // the lockdown slams every one of them
  for (const D of MS.doors){
    if (CZ.on){   // stage 3: buried with the lab
      if (D.col){ D.col.miny = -60; D.col.maxy = -59; }
      const i = wallMeshes.indexOf(D.mesh); if (i >= 0) wallMeshes.splice(i, 1);
      D.mesh.visible = false; continue;
    }
    const out = !!(MS.st && MS.st.d && !MS.st.d.home);   // the drive has left the vault: the flue's hatch opens
    const open = D.cist ? !(act && locked)                                          // the cistern's own doors: open, except while 哈姆克's lockdown is on
               : act ? (!locked && (D.flue ? out : fused)) : (D.lab || D.flue);   // no mission (a duel room): the lab and the flue are open, the vault shut
    if (D.col){ if (open){ D.col.miny = -60; D.col.maxy = -59; } else if (D.col.shut){ D.col.miny = D.col.shut.miny; D.col.maxy = D.col.shut.maxy; } }
    const i = wallMeshes.indexOf(D.mesh);
    if (open && i >= 0) wallMeshes.splice(i, 1);
    if (!open && i < 0) wallMeshes.push(D.mesh);
    if (D.cist && open && !D.slammed){ D.mesh.position.y = D.y0 + D.dy; D.t = 1; D.mesh.visible = true; continue; }   // up in the lintel from the start; it only moves for a lockdown
    if (!open){ if (D.cist && !D.slammed){ D.slammed = true; if (typeof Sfx !== 'undefined' && Sfx.alarm) Sfx.alarm(); } D.mesh.position.y = D.y0; if (D.flue) D.mesh.position.z = D.z0; D.t = 0; D.mesh.visible = true; }
    else if (!act){ D.mesh.position.y = D.y0 + D.dy; if (D.flue) D.mesh.position.z = D.z0 + D.dz; D.t = 1; D.mesh.visible = !!D.flue; }
    else if (!D.t) D.t = 0.001;
  }
  hdoorSync();
}

/* =============================================================
   THE H DOORS (2026-12-04; server.js HDOOR). Boxes of mat 'hdoor':
   绿洲镇's airlock onto the atrium and the clinic's front door. H beside
   one opens it or shuts it, in any mode, for anyone; the server owns the
   state in a room, the range keeps its own. Shut, the leaf is a wall to
   bodies and shots; open, it has slid (sx, sz) into the wall beside it
   and its collider is out of every test. The lockdown leaves them alone.
   ============================================================= */
const HD = { list: [], prompted: false };
const HDOOR_C = { reach: 1.9, reachY: 1.6, body: 0.45, ms: 0.6 };
function hdoorBuild(map){
  for (const D of HD.list){
    for (const G of [D.group, D.frame]){ scene.remove(G); G.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const i = wallMeshes.indexOf(D.mesh); if (i >= 0) wallMeshes.splice(i, 1);
  }
  HD.list = [];
  const C = map.mission && map.mission.collapse;
  const M = (c, r, m, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m }, o || {}));
  const steel = M(0x3a3f44, 0.45, 0.8), glass = M(0x9fc4d0, 0.08, 0.2, { transparent: true, opacity: 0.42 }), dark = M(0x1c1f22, 0.7, 0.2);
  for (const db of map.boxes.filter(b => b.mat === 'hdoor')){
    const lab = db.look === 'lab', alongZ = db.d > db.w, L = alongZ ? db.d : db.w, t = alongZ ? db.w : db.d, h = db.h;
    const g = new THREE.Group(), leaf = new THREE.Group(); g.add(leaf);
    const b = (w, hh, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x, y, z); leaf.add(o); return o; };
    const body = b(L, h, t, lab ? M(0x5d6a72, 0.35, 0.7) : M(0x7d8388, 0.62, 0.25), 0, 0, 0);
    if (lab){                                      // the airlock: a stainless leaf, a vision panel, a hazard kick band, a rubber seal on the leading edge
      b(L - 0.5, 0.62, t + 0.008, glass, 0, 1.62 - h / 2, 0);
      for (const y of [1.3, 1.94]) b(L - 0.46, 0.03, t + 0.016, steel, 0, y - h / 2, 0);
      b(L, 0.16, t + 0.008, M(0xc9a020, 0.6, 0.1), 0, 0.13 - h / 2, 0);
      b(0.04, h, t + 0.01, dark, -L / 2 + 0.02, 0, 0);
      for (const s of [-1, 1]) b(0.04, 0.5, 0.05, steel, L / 2 - 0.18, 1.05 - h / 2, s * (t / 2 + 0.035));
    } else {                                       // the clinic: a grey steel door, two pressed panels, a small window, push plate and pull handle
      for (const [y0, y1] of [[0.25, 1.05], [1.25, 1.85]]) for (const s of [-1, 1]) b(L - 0.5, y1 - y0, 0.01, M(0x727980, 0.65, 0.25), 0, (y0 + y1) / 2 - h / 2, s * (t / 2 + 0.004));
      b(0.5, 0.5, t + 0.008, glass, 0, 2.25 - h / 2, 0);
      b(L - 0.1, 0.22, t + 0.006, M(0xa8adb2, 0.35, 0.8), 0, 0.12 - h / 2, 0);
      for (const s of [-1, 1]){ b(0.1, 0.3, 0.01, M(0xa8adb2, 0.35, 0.8), -L / 2 + 0.2, 1.15 - h / 2, s * (t / 2 + 0.006));
                                b(0.03, 0.3, 0.05, steel, -L / 2 + 0.2, 1.05 - h / 2, s * (t / 2 + 0.035)); }
      b(L, 0.04, t + 0.01, dark, 0, h / 2 - 0.02, 0);
    }
    if (alongZ) leaf.rotation.y = Math.PI / 2;
    g.position.set(db.x, boxY(db) + h / 2, db.z);
    scene.add(g);
    /* the frame round the opening, which stays put: dark steel jambs and a
       head proud of both faces of the wall, so the doorway reads as one;
       the lab's carries a lamp over it, red shut and green open */
    const fr = new THREE.Group(), fm = M(0x2a2e33, 0.5, 0.6), wd = (db.wt || 0.24) + 0.06, f = (w, hh, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x, y, z); fr.add(o); return o; };
    for (const sg of [-1, 1]) f(0.09, h + 0.09, wd, fm, sg * (L / 2 + 0.045), 0.045, 0);
    f(L + 0.18, 0.09, wd, fm, 0, h / 2 + 0.045, 0);
    let lamp = null;
    if (lab){ lamp = []; for (const sg of [-1, 1]){ const q = f(0.3, 0.09, 0.05, new THREE.MeshBasicMaterial({ color: 0xff3020 }), 0, h / 2 + 0.16, sg * (wd / 2 + 0.01)); lamp.push(q); }
              f(L + 0.18, 0.16, 0.01, M(0xc9a020, 0.6, 0.1), 0, h / 2 + 0.4, wd / 2 + 0.005); f(L + 0.18, 0.16, 0.01, M(0xc9a020, 0.6, 0.1), 0, h / 2 + 0.4, -wd / 2 - 0.005); }
    if (alongZ) fr.rotation.y = Math.PI / 2;
    fr.position.copy(g.position); scene.add(fr);
    const col = colliders.find(c => Math.abs(c.minx - (db.x - db.w / 2)) < 1e-3 && Math.abs(c.minz - (db.z - db.d / 2)) < 1e-3
                                 && Math.abs(c.miny - boxY(db)) < 1e-3 && Math.abs(c.maxy - (boxY(db) + db.h)) < 1e-3) || null;
    if (col) col.shut = { miny: col.miny, maxy: col.maxy };
    body.userData.hdoor = true; wallMeshes.push(body);                  // the leaf's body is the wall shots stop on
    HD.list.push({ db, mesh: body, group: g, frame: fr, lamp, col, open: false, t: 0, x0: db.x, z0: db.z,
                   hole: !!C && collapseIn(C, db.x, boxY(db) + h / 2, db.z) });
  }
}
/* the collider and the shot wall follow the state (not while buried with the lab: the collapse owns those) */
function hdoorSync(){
  for (const D of HD.list){
    if (D.hole && CZ.on) continue;
    if (D.col){ if (D.open){ D.col.miny = -60; D.col.maxy = -59; } else if (D.col.shut){ D.col.miny = D.col.shut.miny; D.col.maxy = D.col.shut.maxy; } }
    const i = wallMeshes.indexOf(D.mesh);
    if (D.open && i >= 0) wallMeshes.splice(i, 1);
    if (!D.open && i < 0) wallMeshes.push(D.mesh);
  }
}
function hdoorApply(arr){
  let moved = false;
  HD.list.forEach((D, i) => { const o = !!(arr && arr[i]); if (o !== D.open){ D.open = o; moved = true; } });
  if (moved){ hdoorSync(); if (typeof Sfx !== 'undefined' && Sfx.swap) Sfx.swap(); }
}
function hdoorNear(){
  if (!HD.list.length || gameState !== 'playing' || !me.alive) return -1;
  let best = -1, bd = HDOOR_C.reach;
  HD.list.forEach((D, i) => {
    const b = D.db, dx = Math.max(0, Math.abs(me.x - b.x) - b.w / 2), dz = Math.max(0, Math.abs(me.z - b.z) - b.d / 2), d = Math.hypot(dx, dz);
    if (d <= bd && Math.abs(me.feetY - boxY(b)) <= HDOOR_C.reachY && !(D.hole && CZ.on)){ bd = d; best = i; }
  });
  return best;
}
function hdoorPrompt(){ const i = hdoorNear(); return i < 0 ? '' : HD.list[i].open ? '[H] SHUT THE DOOR' : '[H] OPEN THE DOOR'; }
function hdoorKey(){
  const i = hdoorNear(); if (i < 0) return false;
  if (gameMode === 'mp'){ if (socket) socket.emit('hDoor', { i }); return true; }
  const D = HD.list[i], b = D.db, r = HDOOR_C.body;
  if (D.open && Math.abs(me.x - b.x) < b.w / 2 + r && Math.abs(me.z - b.z) < b.d / 2 + r) return true;   // it will not shut on you
  hdoorApply(HD.list.map((q, k) => k === i ? !q.open : q.open));
  return true;
}
function hdoorFrame(dt){
  for (const D of HD.list){
    D.group.visible = D.frame.visible = !(D.hole && CZ.on);
    if (D.lamp) for (const q of D.lamp) q.material.color.setHex(D.open ? 0x40ff70 : 0xff3020);
    const want = D.open ? 1 : 0; if (D.t === want) continue;
    D.t = want > D.t ? Math.min(1, D.t + dt / HDOOR_C.ms) : Math.max(0, D.t - dt / HDOOR_C.ms);
    const k = D.t * D.t * (3 - 2 * D.t);
    D.group.position.x = D.x0 + (D.db.sx || 0) * k; D.group.position.z = D.z0 + (D.db.sz || 0) * k;
  }
  /* off a mission (a duel room, the range) the prompt is ours to show */
  if (missionActive() && MS.st) { HD.prompted = false; return; }
  const p = document.getElementById('mPrompt'), txt = document.getElementById('mText'); if (!p || !txt) return;
  const msg = hdoorPrompt();
  if (msg){ txt.textContent = msg; p.style.display = ''; const bw = document.getElementById('mBarWrap'); if (bw) bw.style.display = 'none'; HD.prompted = true; }
  else if (HD.prompted){ p.style.display = 'none'; HD.prompted = false; }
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
function missionNearTake(){
  const T = currentMap.mission && currentMap.mission.take; if (!T) return false;
  return Math.hypot(me.x - T.x, me.z - T.z) <= MISSION_C.reach + 0.2 && Math.abs(me.feetY - T.y) <= MISSION_C.reachY;
}
function missionNearDrive(){
  const d = MS.st && MS.st.d; if (!d || d.by) return false;
  if (d.home && !MS.st.v) return false;
  return Math.hypot(me.x - d.x, me.z - d.z) <= MISSION_C.grab && Math.abs(me.feetY - d.y) <= 2.0;
}
/* the piece of lab loot at hand, or -1 */
function missionNearLoot(){
  const l = MS.st && MS.st.l; if (!l) return -1;
  let best = -1, bd = MISSION_C.grab;
  l.forEach((L, i) => { if (L.g || L.by) return; const d = Math.hypot(me.x - L.x, me.z - L.z); if (d <= bd && Math.abs(me.feetY - L.y) <= 2.0){ bd = d; best = i; } });
  return best;
}
function missionLootMine(){ const id = missionMyId(); return MS.st && MS.st.l ? MS.st.l.filter(L => L.by && L.by === id).length : 0; }
let missionPhase = 'waiting';                    // the match's phase, from each snapshot (session.js)
function missionPhaseSet(ph){
  if (ph !== missionPhase && (ph === 'intermission' || ph === 'waiting')){ missionUntake(); radioClear(); if (MPR.debKey !== 'over') debriefHide(); MPR.res = null; }   // a new run: nothing taken yet
  missionPhase = ph;
}
/* THE WEAPON STATIONS (2026-12-04; server.js SHOP, works.js SHOPS). In a
   mission room on a map that has them the shop opens only standing at one
   (SHOP_C a little inside the server's reach); the range keeps its rack. */
const SHOP_C = { reach: 1.5, reachY: 1.4 };
function shopOnly(){
  const M = typeof currentMap !== 'undefined' && currentMap && currentMap.mission;
  return !!(gameMode === 'mp' && typeof roomMode !== 'undefined' && roomMode === 'mission' && M && M.shops && M.shops.length);
}
function shopHere(){
  const M = typeof currentMap !== 'undefined' && currentMap && currentMap.mission;
  if (!M || !M.shops || !missionActive() || gameState !== 'playing' || !me.alive) return null;
  return M.shops.find(s => Math.hypot(me.x - s.x, me.z - s.z) <= SHOP_C.reach && Math.abs(me.feetY - (s.y || 0)) <= SHOP_C.reachY) || null;
}
function shopPrompt(){ return shopHere() ? '[TAB] WEAPON STATION' + (gameMode === 'mp' ? '  ·  $' + myMoney : '') : ''; }
function shopFrame(){ if (armoryOpen && shopOnly() && !shopHere()) toggleArmory(false); }   // walked away from it
function missionLive(){ return gameMode !== 'mp' || missionPhase === 'live'; }
function missionKey(down){
  if (down && hdoorKey()) return;                                     // an H door beside you comes first, in any mode
  if (!missionActive() || !MS.st || gameState !== 'playing' || !me.alive) return;
  if (MS.st.t === 'data'){ dataKey(down); return; }
  if (!down){ missionStop(); return; }
  if (!missionLive()) { toast('THE MISSION STARTS WITH THE ROUND'); return; }
  if (minaretNearKey()){ if (gameMode === 'mp' && socket) socket.emit('mKey'); Sfx.swap(); return; }   // stage 5: 哈姆克's key
  /* 绿洲镇's mission is taken at the clinic first (2026-12-04); until then H does nothing else */
  if (!missionTaken()){
    if (!missionNearTake()) return;
    if (gameMode === 'mp'){ if (socket) socket.emit('mTake'); } else { MS.st.tk.push('me'); missionTook(); }
    Sfx.swap(); return;
  }
  if (missionNearDrive()){
    if (gameMode === 'mp'){ if (socket) socket.emit('mGrab'); }
    else { MS.st.d.by = 'me'; MS.st.d.home = 0; radio(RADIO.fuse.mine); }
    Sfx.swap(); return;
  }
  const li = missionNearLoot();
  if (li >= 0){
    if (gameMode === 'mp'){ if (socket) socket.emit('mLoot', { i: li }); }
    else MS.st.l[li].by = 'me';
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
  hdoorFrame(dt);
  /* a duel room hides every mission piece and keeps the vault shut */
  const act = missionActive();
  if (act !== MS.wasActive){
    MS.wasActive = act;
    for (const m of MS.parts) if (!MS.keep.has(m)) m.visible = act;
    missionApplyDoor();
    MS.hold = null; missionHud();
    if (!act){ hamkeUndark(); missionLocalReset(); worksReset(); runHudReset(); runResults(null); radioClear(); debriefHide(); if (MPR.objEl) MPR.objEl.style.display = 'none'; }
  }
  if (!act || !MS.st) return;
  /* the range keeps its own copy: going from a match to the range starts it fresh */
  if (MS.mode !== gameMode){ MS.mode = gameMode; if (gameMode !== 'mp'){ missionLocalReset(); missionIntro(); } }
  presentFrame(performance.now());
  shopFrame();
  if (MS.st.t === 'data'){ dataFrame(dt); return; }
  const st = MS.st, now = performance.now();
  runHudFrame(now);     // EXTRACTED, not ELIMINATED, once you are down the drain (it ran only in the data run's frame)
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
        radio(h.on ? RADIO.fuse.on(st.f.filter(v => v).length, st.f.length) : RADIO.fuse.off);
        if (st.f.every(v => v)){ st.v = 1; radio(RADIO.fuse.vault); missionApplyDoor(); }
      }
    }
  }
  /* the range: your loot falls round you when you die */
  if (gameMode !== 'mp' && !me.alive && st.l) st.l.forEach((L, k) => { if (L.by === 'me' && !L.g){ const a = k * 2.1; Object.assign(L, { by: null, x: me.x + Math.cos(a) * 0.35, y: me.feetY, z: me.z + Math.sin(a) * 0.35 }); } });
  /* the loot: where it lies; not drawn while someone carries it or once it is out */
  if (st.l) st.l.forEach((L, i) => { const g = MS.loot[i]; if (!g) return; g.visible = !L.g && !L.by; if (g.visible) g.position.set(L.x, L.y, L.z); });
  /* the range: the carrier is you, and the drive falls where you die */
  if (gameMode !== 'mp' && st.d.by === 'me'){
    if (!me.alive){ Object.assign(st.d, { by: null, x: me.x, y: me.feetY, z: me.z }); }
    const W = currentMap.mission.win;
    if (me.x >= W.x0 && me.x <= W.x1 && me.z >= W.z0 && me.z <= W.z1 && me.feetY < 1.5){
      Sfx.swap(); debriefShow('drive');           // the debrief reads the state, so before the reset
      missionLocalReset();
    }
  }
  /* the lamps */
  st.f.forEach((v, i) => { if (MS.fuseLamps[i]) MS.fuseLamps[i].material.color.setHex(v ? 0x40ff70 : (Math.sin(now / 250) > 0 ? 0xff3020 : 0x701008)); });
  st.f.forEach((v, i) => { if (MS.courtLamps[i]) MS.courtLamps[i].material.color.setHex(v ? 0x40ff70 : 0x401010); });
  if (MS.take) MS.take.userData.screen.material.color.setHex(missionTaken() ? 0x60ff90 : (Math.sin(now / 180) > 0 ? 0x2ad8ff : 0x10506a));
  /* the doors move over a second and a half: the vault's up, the lab's down into the ground */
  for (const D of MS.doors) if (D.t && D.t < 1){
    D.t = Math.min(1, D.t + dt / 1.5);
    if (D.cist && D.t >= 1) D.slammed = false;          // back up in the lintel: ready to slam again
    if (D.flue){ D.mesh.position.y = D.y0 + Math.min(1, D.t * 4) * D.dy; D.mesh.position.z = D.z0 + D.t * D.dz; }   // lifted out, then slid off
    else D.mesh.position.y = D.y0 + D.t * D.dy;
    if (D.t >= 1 && D.lab) D.mesh.visible = false;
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
  if (MS.drive){ MS.drive.visible = !carried && !st.cz; MS.drive.position.set(cx, cy, cz); MS.drive.rotation.y = now / 1400; }
  if (MS.beacon){
    MS.beacon.visible = !st.cz && !d.home && !(d.by && d.by === missionMyId()) && missionTaken();   // not over your own head; only once you took it
    MS.beacon.position.set(cx, cy + 20, cz);
    MS.beacon.material.opacity = 0.16 + 0.08 * Math.sin(now / 300);
  }
  hamkeFrame(dt, now);
  minaretFrame(dt, now);
  collapseFrame(dt, now);
  missionHudFrame(now);
}
/* 绿洲镇 stage 2: 哈姆克's bar while he is up, and the cistern dark and
   thick with smoke while the lockdown is on and you are in it - the haze
   closes in to about 11m (the fog the arena already has, pulled in and
   darkened, then given back as it was), with a dark edge round the view */
const HK_DARK = new THREE.Color(0x0b0c0e);
function hamkeUndark(){
  const S = MS.fogSave; MS.dark = 0;
  if (S){ scene.fog.color.setHex(S.c); scene.background.setHex(S.bg); scene.fog.near = S.n; scene.fog.far = S.f; MS.fogSave = null; }
  if (MS.darkEl) MS.darkEl.style.opacity = 0;
}
function hamkeFrame(dt, now){
  const st = MS.st, hk = st.hk, M = currentMap.mission, C = M && M.cistern;
  if (hk){ const o = (typeof others !== 'undefined') && others.get(hk.id); bossBar({ name: st.mn === 1 ? '哈姆克  ·  ON THE MINARET' : '哈姆克', max: hk.max, w: null, ch: 0 }, o, now); }
  else if (RN.bar && !(st.bs)) bossBar(null);
  const inside = st.lk === 1 && !!C && gameState === 'playing' && me.x > C.x0 && me.x < C.x1 && me.z > C.z0 && me.z < C.z1 && me.feetY < C.y1;
  MS.dark = Math.max(0, Math.min(1, (MS.dark || 0) + (inside ? dt / 1.2 : -dt / 1.5)));
  const k = MS.dark, F = scene.fog;
  if (k > 0 && !MS.fogSave) MS.fogSave = { c: F.color.getHex(), bg: scene.background.getHex(), n: F.near, f: F.far };
  if (MS.fogSave){
    const S = MS.fogSave;
    F.near = S.n + (1.2 - S.n) * k; F.far = S.f + (11 - S.f) * k;
    F.color.setHex(S.c).lerp(HK_DARK, k); scene.background.setHex(S.bg).lerp(HK_DARK, k);
    if (k === 0) MS.fogSave = null;
  }
  if (!MS.darkEl){
    if (!k) return;
    const el = MS.darkEl = document.createElement('div'); el.id = 'hkDark';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;background:radial-gradient(ellipse at center,rgba(0,0,0,.25) 30%,rgba(0,0,0,.85) 100%);opacity:0';
    document.body.appendChild(el);
  }
  MS.darkEl.style.opacity = k;
}

/* =============================================================
   哈姆克 ON THE MINARET, HIS KEY, THE ROAD GATE (绿洲镇 stage 5,
   PLAN-oasis-mission.md §5; server.js minaretTick / minaretFall /
   roadTick). After the blast he snipes from the minaret's balcony.
   - His aim: the server says who he has in his sights and for how long
     (hk.aim, hk.am). A red laser runs from his scope to them and a glint
     shows at his scope; the one he aims at hears a lock tone, sees the edge
     of the screen go red and is told to move. Then the shot is the game's
     own (soldierShot): tracer, impact, hurt - nothing here.
   - Beaten, he falls (hamkeFell): his figure topples off the balcony to
     where the server put him and lies there.
   - His key: an old iron key on a red tag, turning over where it lies under
     a red beam; H takes it (mKey). Your team's (or your ally's): a green
     pad and beam mark the road gate.
   - The road gate's two timber leaves swing open outward the first time a
     key holder reaches it (ro).
   ============================================================= */
const MN = { leaves: [], key: null, keyBeam: null, pad: null, laser: null, glint: null, body: null, fall: null, aimEnd: 0, aimAt: 0, toneAt: 0, edgeEl: null, open: 0 };
function minaretBuild(map, add, keep){
  Object.assign(MN, { leaves: [], key: null, keyBeam: null, pad: null, laser: null, glint: null, body: null, fall: null, aimEnd: 0, aimAt: 0, open: 0 });
  const M = map.mission, Rd = M && M.road;
  if (Rd){
    /* the leaves: vertical boards with gaps, three iron straps, nail heads, a drop bar's brackets */
    const D = Rd.door, w = (D.z1 - D.z0) / 2, h = D.h - 0.32, th = 0.12;
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9 }), wood2 = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.92 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.6, metalness: 0.7 });
    for (const side of [-1, 1]){
      const g = new THREE.Group(), z = side < 0 ? D.z0 : D.z1, dir = -side;   // the north leaf runs south from its hinge, the south one north
      const nb = 9, bw = w / nb;
      for (let i = 0; i < nb; i++){
        const b = new THREE.Mesh(new THREE.BoxGeometry(th, h - (i % 3) * 0.04, bw - 0.03), i % 2 ? wood : wood2);
        b.position.set(0, (h - (i % 3) * 0.04) / 2, dir * (i + 0.5) * bw); g.add(b);
      }
      for (const y of [0.5, h / 2, h - 0.5]){
        for (const sx of [-1, 1]){
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, w - 0.1), iron); st.position.set(sx * (th / 2 + 0.01), y, dir * w / 2); g.add(st);
          for (let k = 0; k < 6; k++){ const n = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.04), iron); n.position.set(sx * (th / 2 + 0.025), y, dir * (0.2 + k * (w - 0.4) / 5)); g.add(n); }
        }
      }
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.16), iron); br.position.set(-th / 2 - 0.04, 1.4, dir * (w - 0.25)); g.add(br);
      g.position.set(D.x + th / 2 + 0.02, 0, z); g.userData = { side };
      keep(g); MN.leaves.push(g);                        // in every room: the gate stands shut in a duel too
    }
    /* the drop bar across the inside, lifted off when it opens */
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2 * w - 0.4), wood2); bar.position.set(D.x - 0.06, 1.4, (D.z0 + D.z1) / 2);
    keep(bar); MN.bar = bar;
    /* the way out, for a key holder: a green pad and beam */
    const pm = new THREE.MeshBasicMaterial({ color: 0x3dff8a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const pad = new THREE.Group(), pw = Rd.x1 - Rd.x0, pd = Rd.z1 - Rd.z0;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), pm); pl.rotation.x = -Math.PI / 2; pl.position.y = 0.03; pad.add(pl);
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(pw, 0.02, pd)), new THREE.LineBasicMaterial({ color: 0x3dff8a, fog: false })); ed.position.y = 0.04; pad.add(ed);
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 40, 10, 1, true), pm.clone()); bm.position.y = 20; bm.renderOrder = 3; pad.add(bm);
    pad.position.set((Rd.x0 + Rd.x1) / 2, 0, (Rd.z0 + Rd.z1) / 2); pad.visible = false; pad.userData = { pl: pm, bm: bm.material };
    add(pad); MN.pad = pad;
  }
  if (M && M.minaret){
    /* 哈姆克's key: a big old iron key (bow, shank, bit), a brass collar, a red tag on a cord */
    const key = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.45, metalness: 0.85, emissive: new THREE.Color(0x240600), emissiveIntensity: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.9 });
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 8, 18), iron); bow.position.x = -0.13; key.add(bow);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 8), iron); sh.rotation.z = Math.PI / 2; sh.position.x = 0.03; key.add(sh);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 10), brass); col.rotation.z = Math.PI / 2; col.position.x = -0.06; key.add(col);
    for (const [x, y, hh] of [[0.11, -0.03, 0.05], [0.085, -0.025, 0.04], [0.125, -0.02, 0.03]]){ const b = new THREE.Mesh(new THREE.BoxGeometry(0.018, hh, 0.012), iron); b.position.set(x, y, 0); key.add(b); }
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.09, 4), new THREE.MeshBasicMaterial({ color: 0x8a1010 })); cord.position.set(-0.2, -0.04, 0); cord.rotation.z = 0.6; key.add(cord);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.006), new THREE.MeshStandardMaterial({ color: 0xb01c26, roughness: 0.7, emissive: new THREE.Color(0x3a0004), emissiveIntensity: 0.8 })); tag.position.set(-0.23, -0.1, 0); key.add(tag);
    key.scale.setScalar(1.8); key.visible = false;
    MN.key = add(key);
    MN.keyBeam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 40, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })));
    MN.keyBeam.renderOrder = 3; MN.keyBeam.visible = false;
    /* the laser: a thin red rod, and a hot glint at his scope */
    MN.laser = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff2414, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    MN.laser.renderOrder = 4; MN.laser.visible = false;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,190,170,0.9)'); gr.addColorStop(0.45, 'rgba(255,40,20,0.35)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    cx.fillStyle = 'rgba(255,220,200,0.8)'; cx.fillRect(2, 31, 60, 2); cx.fillRect(31, 2, 2, 60);
    MN.glint = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: false })));
    MN.glint.renderOrder = 5; MN.glint.visible = false; MN.glint.scale.setScalar(0.05);
  }
}
function minaretMine(t){ const mine = typeof myTeam !== 'undefined' ? myTeam : null; return !!t && (t === mine || runAllied(t)); }
function minaretFromServer(st, before){
  const told = true, myid = missionMyId();
  const hk = st.hk;
  if (hk && hk.aim){ if (!(before && before.hk && before.hk.aim === hk.aim)) MN.aimAt = performance.now(); MN.aimEnd = performance.now() + (hk.am || 0); }
  else MN.aimEnd = 0;
  if (st.minaret && told){ radio(RADIO.minaret.wake); toast('哈姆克 IS ON THE MINARET  ·  SNIPER  ·  KEEP MOVING'); Sfx.siren(); }
  if (st.aim && st.aim === myid){ toast('哈姆克 HAS YOU IN HIS SIGHTS  ·  MOVE'); Sfx.lock(); }
  if (st.hamkeFell){ minaretFall(st.hamkeFell); radio(RADIO.minaret.fell); toast('哈姆克 IS DOWN  ·  HIS KEY OPENS THE ROAD GATE'); }
  if (st.keyBy){ if (minaretMine(st.team)) radio(RADIO.minaret.mine); else radio(RADIO.minaret.theirs(st.keyBy)); }
  if (st.keyDropped && st.k && !st.k.t) radio(RADIO.minaret.dropped);
  if (st.roadOpen){ toast('THE ROAD GATE IS OPEN'); const D = currentMap.mission.road; if (D) Sfx.slam({ x: D.x1, z: (D.z0 + D.z1) / 2 }); }
  if (!st.cz || !st.mn){ if (MN.body){ scene.remove(MN.body); MN.body = null; } MN.fall = null; }   // a new run
  if (!st.ro) MN.open = 0;
}
function minaretObjective(st, all){
  const k = st.k, sub = 'THE LAB IS GONE';
  if (st.mn === 1) return { t: 'Shoot 哈姆克 off the minaret', done: 0, all: 0, what: '', sub: sub + '  ·  HE IS A SNIPER  ·  KEEP MOVING, KEEP IN COVER' };
  if (st.mn === 2 && k && !k.g){
    if (minaretMine(k.t)) return { t: 'Get out through the road gate', done: 0, all: 0, what: '', sub: 'YOUR TEAM HAS 哈姆克\'S KEY  ·  EAST, WHERE THE ROAD MEETS THE WALL' };
    if (k.t) return { t: 'Take 哈姆克\'s key off team ' + String(k.t).toUpperCase(), done: 0, all: 0, what: '', sub: 'THEY ARE GOING FOR THE ROAD GATE' };
    return { t: 'Take 哈姆克\'s key where he fell', done: 0, all: 0, what: '', sub: 'IT OPENS THE ROAD GATE' };
  }
  if (st.mn === 2) return { t: 'Stay alive', done: 0, all: 0, what: '', sub: 'THE KEY HAS GONE OUT THROUGH THE ROAD GATE' };
  void all;
  return { t: 'Stay off the crater. The lab is gone', done: 0, all: 0, what: '', sub: 'THE ENGINE BLEW  ·  THE LAB AND THE DRAIN ARE BURIED' };
}
function minaretNearKey(){
  const k = MS.st && MS.st.k; if (!k || k.t || k.g || !me.alive) return false;
  return Math.hypot(me.x - k.x, me.z - k.z) <= MISSION_C.grab && Math.abs(me.feetY - k.y) <= 2.0;
}
/* his fall: from the balcony out and down to where he lies, turning over */
function minaretFall(F){
  if (MN.body){ scene.remove(MN.body); MN.body = null; }
  const b = newPlayerMesh(0xb01c26, 'hamke'); scene.add(b); MS.parts.push(b);
  b.position.set(F.fx, F.fy, F.fz); b.rotation.order = 'YXZ'; b.rotation.y = F.yaw || 0;
  MN.body = b; MN.fall = { t: 0, F };
}
function minaretFrame(dt, now){
  const st = MS.st; if (!st || !MN.laser) return;
  /* the fall: an arc out and down over HAMKE.sn.fallMs, toppling forward, then lying there */
  if (MN.fall && MN.body){
    const f = MN.fall, F = f.F; f.t = Math.min(1, f.t + dt / 1.4);
    const t = f.t, y = F.fy + (F.y - F.fy) * t * t + 2.2 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t);
    MN.body.position.set(F.fx + (F.x - F.fx) * Math.min(1, t * 1.3), Math.max(F.y, y), F.fz + (F.z - F.fz) * Math.min(1, t * 1.3));
    MN.body.rotation.x = -Math.PI / 2 * Math.min(1, t * 1.15);
    if (t >= 1){ MN.fall = null; Sfx.slam({ x: F.x, z: F.z }); }
  }
  /* the key: where it lies; a beam over it */
  const k = st.k, lying = !!(k && !k.t && !k.g && st.cz);
  MN.key.visible = lying; MN.keyBeam.visible = lying;
  if (lying){ MN.key.position.set(k.x, k.y + 0.8 + 0.06 * Math.sin(now / 400), k.z); MN.key.rotation.y = now / 700;
    MN.keyBeam.position.set(k.x, k.y + 20, k.z); MN.keyBeam.material.opacity = 0.16 + 0.08 * Math.sin(now / 300); }
  /* the way out, for the key's team and its allies */
  if (MN.pad){ const on = !!(k && !k.g && minaretMine(k.t) && st.cz && gameState === 'playing'); MN.pad.visible = on;
    if (on){ MN.pad.userData.pl.opacity = 0.14 + 0.08 * Math.sin(now / 260); MN.pad.userData.bm.opacity = 0.16 + 0.08 * Math.sin(now / 300); } }
  /* the leaves: swung out once it is open (closed again for a new run) */
  const want = st.ro ? 1 : 0;
  MN.open = want ? Math.min(1, MN.open + dt / 2.4) : 0;
  const e = MN.open * MN.open * (3 - 2 * MN.open);
  for (const g of MN.leaves) g.rotation.y = g.userData.side < 0 ? e * 1.75 : -e * 1.75;
  if (MN.bar) MN.bar.visible = MN.open < 0.05;
  /* the aim: a laser from his scope to whoever he has, a glint at the scope */
  const hk = st.hk, o = hk && hk.aim && (typeof others !== 'undefined') && others.get(hk.id), aiming = !!(o && o.mesh && MN.aimEnd > now - 200 && gameState === 'playing');
  MN.laser.visible = aiming; MN.glint.visible = !!(o && o.mesh && st.mn === 1);
  if (o && o.mesh){ const p = o.mesh.position; MN.glint.position.set(p.x - Math.sin(o.mesh.rotation.y) * 0.35, p.y + 1.48, p.z - Math.cos(o.mesh.rotation.y) * 0.35);
    MN.glint.scale.setScalar(aiming ? 0.045 + 0.02 * Math.sin(now / 70) : 0.022 + 0.01 * Math.sin(now / 500)); }
  let onMe = false;
  if (aiming){
    const p = o.mesh.position, a = new THREE.Vector3(p.x, p.y + 1.48, p.z), mine = hk.aim === missionMyId();
    let b;
    if (mine){ onMe = true; b = new THREE.Vector3(me.x, me.feetY + 1.15, me.z); }
    else { const q = others.get(hk.aim); b = q && q.mesh ? q.mesh.position.clone().setY(q.mesh.position.y + 1.15) : null; }
    if (!b){ MN.laser.visible = false; }
    else {
      const d = b.clone().sub(a), L = d.length();
      MN.laser.position.copy(a).addScaledVector(d, 0.5); MN.laser.scale.set(1, L, 1);
      MN.laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      const left = Math.max(0, MN.aimEnd - now), pulse = left < 600 ? (Math.sin(now / 40) > 0 ? 1 : 0.4) : 1;
      MN.laser.material.opacity = (0.45 + 0.4 * (1 - left / 1600)) * pulse;
      if (mine && now >= MN.toneAt){ MN.toneAt = now + (left < 600 ? 160 : 420); Sfx.beep(); }
    }
  }
  /* the edge of the screen red while he has you */
  if (!MN.edgeEl){
    if (!onMe) return;
    const el = MN.edgeEl = document.createElement('div'); el.id = 'mnSights';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;background:radial-gradient(ellipse at center,rgba(255,0,0,0) 50%,rgba(220,20,10,.5) 100%);opacity:0;transition:opacity .12s';
    el.innerHTML = '<div style="position:absolute;top:30%;width:100%;text-align:center;font:700 20px \'Barlow Condensed\',\'Segoe UI\',sans-serif;letter-spacing:4px;color:#ff4a2a;text-shadow:0 1px 4px #000">SNIPER  ·  MOVE</div>';
    document.body.appendChild(el);
  }
  MN.edgeEl.style.opacity = onMe ? (0.6 + 0.4 * Math.sin(now / 90)) : 0;
}

/* =============================================================
   THE BLAST AND THE COLLAPSE (绿洲镇 stage 3, PLAN-oasis-mission.md §4;
   server.js collapseSet / blastStart). At 15:00 the engine in the power
   plant blows and the lab, and the town over it, falls into rubble.
   - collapseApply(on): cuts the colliders that reach into the hole
     (collapseCut, maps.js: the same pieces the server keeps), brings in
     the rubble's (cz2, world.js), takes what falls out of wallMeshes,
     hides the lit meshes that fall (LIT_CZ.gone) and shows the heap
     (LIT_CZ.come). Everything is put back as it was when it goes off.
   - the blast itself (blastFx): a flash, a fireball out of the ground
     over the power plant, slabs thrown, a dust cloud over the crater, the
     sound heard across the town, the ground shaking by how far you are;
     then smoke and dust rising off the heap for the rest of the run.
   - the minute before: tremors, and an alarm every second in the last ten.
   The shake moves only the picture: the camera is put back after the
   frame is drawn, so nothing about aiming or firing changes.
   ============================================================= */
const CZ = { on: false, saved: [], added: [], walls: [], vis: [], hid: [], fx: [], cols: [], shake: 0, tremor: 0, beepAt: 0, flashEl: null, smokeAt: 0, puffTex: null, camSave: null };
function collapseApply(on, live){
  const C = currentMap && currentMap.mission && currentMap.mission.collapse;
  on = !!on && !!C;
  if (on === CZ.on) return;
  CZ.on = on;
  if (on){
    for (const c of colliders.slice()){
      if (c.cz2){ c.miny = c.cz2.miny; c.maxy = c.cz2.maxy; continue; }
      if (c.miny < -50) continue;
      const parts = collapseCut(C, c); if (!parts) continue;
      CZ.saved.push([c, { minx: c.minx, maxx: c.maxx, minz: c.minz, maxz: c.maxz, miny: c.miny, maxy: c.maxy }]);
      if (!parts.length){ c.miny = -60; c.maxy = -59; continue; }
      Object.assign(c, parts[0]);
      for (const q of parts.slice(1)){ if (c.glass) q.glass = true; colliders.push(q); CZ.added.push(q); }
    }
    for (let i = wallMeshes.length - 1; i >= 0; i--){
      const m = wallMeshes[i], hgt = (m.geometry && m.geometry.parameters && m.geometry.parameters.height) || 0;
      if (MS.parts.includes(m)) continue;                           // the mission's own doors: missionApplyDoor
      if (collapseIn(C, m.position.x, m.position.y + hgt / 2, m.position.z)){ CZ.walls.push(m); wallMeshes.splice(i, 1); }
    }
    /* the lit meshes that fall and the heap carry userData.cz (arenaVis,
       world.js, shows them by CZ.on); the meshes the lit arena does not
       merge (glass) get czHide, and the mission's own pieces (fuse lamps,
       the clinic's laptop) that stood in the hole are hidden here */
    for (const m of arenaParts){
      if (m.userData.lit || m.userData.cz) continue;
      const hgt = (m.geometry && m.geometry.parameters && m.geometry.parameters.height) || 0;
      if (collapseIn(C, m.position.x, m.position.y + hgt / 2, m.position.z)){ m.userData.czHide = true; CZ.hid.push(m); }
    }
    for (const m of MS.parts){
      if (!m.visible || m === MS.drive || (MS.loot || []).includes(m)) continue;
      const hgt = (m.geometry && m.geometry.parameters && m.geometry.parameters.height) || 0;
      if (collapseIn(C, m.position.x, m.position.y + hgt / 2, m.position.z)){ CZ.vis.push([m, true]); m.visible = false; }
    }
    arenaVis();
    if (live) blastFx(C);
    else collapseSmokeStart(C);
  } else {
    for (const [c, was] of CZ.saved) Object.assign(c, was);
    for (const q of CZ.added){ const i = colliders.indexOf(q); if (i >= 0) colliders.splice(i, 1); }
    for (const c of colliders) if (c.cz2){ c.miny = -60; c.maxy = -59; }
    for (const m of CZ.walls) if (!wallMeshes.includes(m)) wallMeshes.push(m);
    for (const [m, v] of CZ.vis) m.visible = v;
    for (const m of CZ.hid) delete m.userData.czHide;
    CZ.saved = []; CZ.added = []; CZ.walls = []; CZ.vis = []; CZ.hid = [];
    arenaVis();
    collapseFxClear();
    CZ.tremor = 0; CZ.shake = 0;
  }
  missionApplyDoor();
}
/* a soft round puff, drawn once */
function czPuffTex(){
  if (CZ.puffTex) return CZ.puffTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (CZ.puffTex = new THREE.CanvasTexture(c));
}
/* one sprite of smoke, dust or fire: grows from s0 to s1, rises, fades in then out over life */
function czPuff(x, y, z, o){
  const mat = new THREE.SpriteMaterial({ map: czPuffTex(), color: o.color, transparent: true, opacity: 0, depthWrite: false, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !o.add });
  const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.setScalar(o.s0);
  sp.material.rotation = Math.random() * 6.28;
  scene.add(sp);
  CZ.fx.push({ sp, t: 0, life: o.life, s0: o.s0, s1: o.s1, a: o.a, vy: o.vy || 0, vx: o.vx || 0, vz: o.vz || 0, fade: o.fade || 0.15 });
}
/* a slab thrown by the blast: flies, tumbles, and is gone where it lands */
function czChunk(x, y, z, vx, vy, vz, size){
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.6, size * 0.8), litMaterial(Math.random() < 0.5 ? 'rubbleconc' : 'rubbleburnt'));
  m.position.set(x, y, z); scene.add(m);
  CZ.fx.push({ chunk: m, t: 0, life: 4, vx, vy, vz, spin: [Math.random() * 8, Math.random() * 8] });
}
function collapseFxClear(){
  for (const e of CZ.fx){ const o = e.sp || e.chunk; scene.remove(o); if (e.chunk) o.geometry.dispose(); else o.material.dispose(); }
  CZ.fx.length = 0;
  if (CZ.flashEl) CZ.flashEl.style.opacity = 0;
}
/* the smoke columns that rise off the heap after it (and the embers' glow) */
function collapseSmokeStart(C){ CZ.smokeAt = performance.now(); CZ.cols = [[C.blast.x, C.blast.z, 1.6]]; const L = C.lab;
  for (let k = 0; k < 4; k++) CZ.cols.push([L.x0 + (0.15 + Math.random() * 0.7) * (L.x1 - L.x0), L.z0 + (0.15 + Math.random() * 0.7) * (L.z1 - L.z0), 0.7]); }
function blastFx(C){
  const B = C.blast, L = C.lab, heap = (currentMap.props || []).find(p => p.kind === 'rubble');
  const hy = (x, z) => heap ? rubbleHeightAt(heap, x, z) : 9;
  /* the flash */
  if (!CZ.flashEl){ const el = CZ.flashEl = document.createElement('div'); el.id = 'czFlash';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:6;background:#fff3d6;opacity:0;transition:opacity 1.6s ease-out'; document.body.appendChild(el); }
  const d = Math.hypot(me.x - B.x, me.z - B.z);
  CZ.flashEl.style.transition = 'none'; CZ.flashEl.style.opacity = Math.max(0.25, 0.85 - d / 300);
  requestAnimationFrame(() => { CZ.flashEl.style.transition = 'opacity 1.6s ease-out'; CZ.flashEl.style.opacity = 0; });
  /* the sound: the blast where you are, then the town coming down */
  Sfx.bigBoom(null);
  setTimeout(() => Sfx.boom({ x: me.x, z: me.z }), 350);
  setTimeout(() => Sfx.slam({ x: me.x, z: me.z }), 900);
  setTimeout(() => Sfx.boom({ x: me.x, z: me.z }), 1500);
  /* the fireball out of the ground over the power plant */
  const top = hy(B.x, B.z);
  for (let k = 0; k < 14; k++) czPuff(B.x + (Math.random() - 0.5) * 6, top + Math.random() * 4, B.z + (Math.random() - 0.5) * 6,
    { color: k < 8 ? 0xffa040 : 0xff6a20, add: true, s0: 2, s1: 14 + Math.random() * 10, a: 1, life: 1.6 + Math.random() * 1.2, vy: 6 + Math.random() * 8, fade: 0.05 });
  for (let k = 0; k < 18; k++) czPuff(B.x + (Math.random() - 0.5) * 8, top + 2 + Math.random() * 6, B.z + (Math.random() - 0.5) * 8,
    { color: 0x2a2420, s0: 4, s1: 22 + Math.random() * 14, a: 0.85, life: 9 + Math.random() * 6, vy: 3 + Math.random() * 3 });
  /* thrown slabs */
  for (let k = 0; k < 46; k++){ const a = Math.random() * 6.28, sp = 5 + Math.random() * 14;
    czChunk(B.x + Math.cos(a), top + 1, B.z + Math.sin(a), Math.cos(a) * sp, 9 + Math.random() * 16, Math.sin(a) * sp, 0.3 + Math.random() * 0.8); }
  /* the dust as the ground falls in, all over the hole */
  for (let k = 0; k < 70; k++){ const x = L.x0 + Math.random() * (L.x1 - L.x0), z = L.z0 + Math.random() * (L.z1 - L.z0);
    czPuff(x, hy(x, z) + 1 + Math.random() * 4, z, { color: 0xb59c7c, s0: 5, s1: 16 + Math.random() * 12, a: 0.75, life: 12 + Math.random() * 10, vy: 0.6 + Math.random() * 1.6,
      vx: (x - (L.x0 + L.x1) / 2) * 0.05, vz: (z - (L.z0 + L.z1) / 2) * 0.05, fade: 0.08 }); }
  CZ.shake = Math.max(0.12, 1 - d / 220);
  CZ.tremor = 0;
  collapseSmokeStart(C);
  radio(RADIO.blast.gone);
  toast('15:00  ·  THE ENGINE BLEW  ·  THE LAB IS GONE');
}
function collapseFrame(dt, now){
  const C = currentMap.mission && currentMap.mission.collapse; if (!C) return;
  /* the last ten seconds: an alarm a second, the tremor building */
  const left = RN.endAt ? RN.endAt - now : 0;
  if (!CZ.on && RN.st && RN.st.left && left > 0 && left <= 10000 && missionPhase === 'live' && now >= CZ.beepAt){ CZ.beepAt = now + 1000; Sfx.alarm(); CZ.tremor = Math.max(CZ.tremor, 1 + (10000 - left) / 3000); }
  /* the shake: a big one at the blast that dies away, the tremor before it comes and goes */
  CZ.shake = Math.max(0, CZ.shake - dt * 0.33);
  if (CZ.tremor > 0 && !CZ.on) CZ.tremor = Math.max(0, CZ.tremor - dt * 0.12);
  /* the fire, smoke and dust */
  for (let i = CZ.fx.length - 1; i >= 0; i--){
    const e = CZ.fx[i]; e.t += dt;
    if (e.chunk){
      e.vy -= 18 * dt; e.chunk.position.x += e.vx * dt; e.chunk.position.y += e.vy * dt; e.chunk.position.z += e.vz * dt;
      e.chunk.rotation.x += e.spin[0] * dt; e.chunk.rotation.z += e.spin[1] * dt;
      if (e.t > e.life || e.chunk.position.y < 0){ scene.remove(e.chunk); e.chunk.geometry.dispose(); CZ.fx.splice(i, 1); }
      continue;
    }
    const k = e.t / e.life;
    if (k >= 1){ scene.remove(e.sp); e.sp.material.dispose(); CZ.fx.splice(i, 1); continue; }
    e.sp.scale.setScalar(e.s0 + (e.s1 - e.s0) * (1 - (1 - k) * (1 - k)));
    e.sp.position.x += e.vx * dt; e.sp.position.y += e.vy * dt; e.sp.position.z += e.vz * dt;
    e.vy *= Math.max(0, 1 - dt * 0.4);
    e.sp.material.opacity = e.a * Math.min(1, k / e.fade) * (1 - k);
  }
  /* the columns off the heap, thinning over a few minutes */
  if (CZ.on && CZ.cols.length && CZ.fx.length < 260){
    const age = (now - CZ.smokeAt) / 1000, rate = Math.max(0.25, 1 - age / 240);
    const heap = (currentMap.props || []).find(p => p.kind === 'rubble');
    for (const [x, z, w] of CZ.cols) if (Math.random() < dt * 5 * w * rate){
      const y = heap ? rubbleHeightAt(heap, x, z) : 9;
      czPuff(x + (Math.random() - 0.5) * 2 * w, y + 0.5, z + (Math.random() - 0.5) * 2 * w,
        { color: w > 1 ? 0x2b2723 : 0x8d7d68, s0: 1.5 * w, s1: (7 + Math.random() * 6) * w, a: w > 1 ? 0.7 : 0.45, life: 9 + Math.random() * 5, vy: 2.2 + Math.random() * 1.5, vx: 0.5, vz: 0.2, fade: 0.1 });
      if (w > 1 && Math.random() < 0.3) czPuff(x + (Math.random() - 0.5) * 2, y + 0.2, z + (Math.random() - 0.5) * 2,
        { color: 0xff7a2a, add: true, s0: 0.8, s1: 2.5, a: 0.8, life: 0.9, vy: 1.6, fade: 0.1 });
    }
  }
}
/* loop.js: just before and after the frame is drawn - the picture shakes, the camera does not */
function collapseShakeOn(){
  const a = CZ.shake * CZ.shake * 0.35 + (CZ.tremor > 0 ? 0.012 * Math.min(4, CZ.tremor) : 0);
  if (a < 0.002 || !missionActive()) return;
  const t = performance.now() / 1000;
  CZ.camSave = [camera.position.x, camera.position.y, camera.position.z, camera.rotation.x, camera.rotation.z];
  camera.position.x += Math.sin(t * 47) * a * 0.6; camera.position.y += Math.sin(t * 61 + 1) * a * 0.5; camera.position.z += Math.sin(t * 53 + 2) * a * 0.6;
  camera.rotation.x += Math.sin(t * 38 + 3) * a * 0.04; camera.rotation.z += Math.sin(t * 43) * a * 0.05;
}
function collapseShakeOff(){
  const S = CZ.camSave; if (!S) return; CZ.camSave = null;
  camera.position.set(S[0], S[1], S[2]); camera.rotation.x = S[3]; camera.rotation.z = S[4];
}

/* ---- the HUD: a status line and the hold prompt ---- */
function missionHud(){
  const s = document.getElementById('mStatus'), p = document.getElementById('mPrompt');
  if (s) s.style.display = 'none';                // the objective panel says it now (MPR)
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
    if ((msg = hdoorPrompt())) {}
    else if (minaretNearKey()) msg = '[H] TAKE 哈姆克\'S KEY';
    else if (!missionTaken()){ if (missionNearTake()) msg = '[H] TAKE THE MISSION'; }
    else if (MS.hold){ prog = Math.min(1, (now - MS.hold.t0) / MS.hold.need); msg = (MS.hold.on ? 'SWITCHING ON FUSE ' : 'SWITCHING OFF FUSE ') + (MS.hold.i + 1); }
    else if (missionNearDrive()) msg = '[H] TAKE THE DRIVE';
    else if (missionNearLoot() >= 0) msg = '[H] TAKE ' + ((currentMap.mission.loot[missionNearLoot()] || {}).name || 'IT');
    else if (!st.v){ const i = missionNearFuse(); if (i >= 0) msg = st.f[i] ? '[H] HOLD 3s · SWITCH OFF FUSE ' + (i + 1) : '[H] HOLD 5s · SWITCH ON FUSE ' + (i + 1); }
    if (!msg) msg = shopPrompt();
  }
  p.style.display = msg ? '' : 'none';
  if (msg){ txt.textContent = msg; bar.style.width = (prog < 0 ? 0 : prog * 100) + '%'; bar.parentNode.style.display = prog < 0 ? 'none' : ''; }
}

/* =============================================================
   THE DATA RUN (the Power Station, 2026-12-03; server.js THE DATA RUN,
   PLAN-power-station-mission.md stage 2). Take the mission at the east
   control room; collect five pieces of data round the site (three quick
   grabs, two 20s downloads (office, cooling tower; 30s until 2026-12-04) - hold H, let go and it keeps what it has);
   bring all five back and hold H to copy them. Your TEAM holds the data;
   if all of you go down it drops, and another team can take it over.
   In a match the server owns it (dTake / dGrab / dUse / dStop); on the
   range the same rules run here, your team being you.
   ============================================================= */
const DATA_C = { dlMs: 20000, copyMs: 10000, reach: 1.9, reachY: 1.5, dropGrab: 1.7 };   // keep in step with server.js DATA (a little inside its reach)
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
  MS.hold = null; missionUntake();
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
  /* the mission's own news only once your team has taken it (MPR, above) */
  const told = missionTaken();
  if (st.got != null && told && st.team === mine) radio(RADIO.data.got(st.h.length, st.g.length) + '  ' + site(st.got) + '.');
  if (st.dropped && told) radio(st.dropped === mine ? RADIO.data.dropped : teamName(st.dropped) + ' dropped the data.');
  if (st.recovered && told) radio(st.recovered === mine ? RADIO.data.back : RADIO.data.lost);
  if (st.copied && told) radio(st.team === mine ? RADIO.data.copied : teamName(st.team) + ' copied the data.');
  if (st.left && told) radio(st.left === mine ? RADIO.data.out : teamName(st.left) + ' got out with the data.');
  if (st.locked) toast('LOCKDOWN  ·  TxF IS LOOSE IN THE TURBINE HALL');
  if (st.opening) toast('THE SHUTTERS ARE GOING UP');
  if (st.bossDown) toast('TxF IS DOWN  ·  HE DROPPED HIS KEYCARD');
  if (st.primeDown) toast('TxF IS DOWN  ·  NOTHING IS HUNTING YOU NOW  ·  GET OUT');
  if (st.bs && st.bs.up > 0) WK.riseEnd = performance.now() + st.bs.up;   // the generator's top opens while he rises (in his prime too)
  if (st.keyBy) toast(teamName(st.keyBy) + ' HAS THE KEYCARD  ·  THE CITY GATE IS OPEN TO ' + (st.keyBy === mine ? 'YOU' : 'THEM'));
  if (st.keyDropped) toast(teamName(st.keyDropped) + ' DROPPED THE KEYCARD');
  if (st.bossW && BOSS_W[st.bossW]) toast('TxF  ·  ' + BOSS_W[st.bossW]);
  worksFromServer(st);
  void before;
}
/* where you are: which place H does something at, and what */
function dataHere(){
  const st = MS.st, M = currentMap.mission, mine = dataMine();
  const at = (q, r) => Math.hypot(me.x - q.x, me.z - q.z) <= (r || DATA_C.reach) && Math.abs(me.feetY - q.y) <= DATA_C.reachY;
  if (st.k && !st.k.t && !st.k.gone && at(st.k, DATA_C.dropGrab)) return { k: 'key' };   // TxF's keycard: any team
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
  if (down && allyOpen()){ if (allyNear() && socket) socket.emit('ally'); return; }   // CONNECT, on the site plan
  if (!down){ if (MS.hold){ dataLocalHoldEnd(); MS.hold = null; if (mp && socket) socket.emit('dStop'); } return; }
  if (!missionLive()){ toast('THE MISSION STARTS WITH THE ROUND'); return; }
  const h = dataHere(); if (!h) return;
  if (h.k === 'take'){ if (mp){ if (socket) socket.emit('dTake'); } else { st.team = 'me'; missionTook(); } Sfx.swap(); return; }
  if (h.k === 'key'){ if (mp && socket) socket.emit('dGrab', { i: -3 }); Sfx.swap(); return; }
  if (h.k === 'recover'){ if (mp){ if (socket) socket.emit('dGrab', { i: -1 }); } else { st.team = 'me'; st.dr = null; } Sfx.swap(); return; }
  if (h.k === 'need'){ toast('BRING ALL FIVE PIECES OF DATA HERE'); return; }
  if (h.k === 'grab'){
    if (mp){ if (socket) socket.emit('dGrab', { i: h.i }); }
    else { st.g[h.i] = 1; st.h.push(h.i); radio(RADIO.data.got(st.h.length, st.g.length)); }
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
      if (h.i === -2){ toast('IN A MATCH THIS RELEASES TxF'); Sfx.swap(); st.done = 1; debriefShow('copied'); dataLocalReset(); }
      else { st.p[h.i] = DATA_C.dlMs; st.g[h.i] = 1; st.h.push(h.i); radio(RADIO.data.got(st.h.length, st.g.length)); Sfx.swap(); }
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
  if (DS.drop){ DS.drop.visible = !!st.dr; DS.dropBeam.visible = !!st.dr && missionTaken();
    if (st.dr){ DS.drop.position.set(st.dr.x, st.dr.y, st.dr.z); DS.drop.rotation.y = now / 1400;
      DS.dropBeam.position.set(st.dr.x, st.dr.y + 20, st.dr.z); DS.dropBeam.material.opacity = 0.16 + 0.08 * Math.sin(now / 300); } }
  dataHud(now);
  worksFrame(dt);
}
function dataHud(now){
  const s = document.getElementById('mStatus'), p = document.getElementById('mPrompt'), bar = document.getElementById('mBar'), txt = document.getElementById('mText');
  if (!s || !p) return;
  const st = MS.st, mine = dataMine(), n = st.h.length, all = st.g.length;
  const dots = st.g.map(v => v ? '●' : '○').join(' ');
  const who = !st.team ? (st.dr ? 'DATA DROPPED  ·  PICK IT UP TO TAKE OVER' : 'MISSION OPEN  ·  TAKE IT IN THE EAST CONTROL ROOM')
            : st.done ? (st.team === mine ? 'DATA COPIED  ·  GET OUT WITH IT' : 'TEAM ' + String(st.team).toUpperCase() + ' COPIED THE DATA')
            : st.team === mine ? (n === all ? 'ALL DATA  ·  COPY IT IN THE EAST CONTROL ROOM' : 'YOUR TEAM HAS THE MISSION')
            : 'TEAM ' + String(st.team).toUpperCase() + ' HAS THE MISSION';
  const k = st.k, kTxt = !k ? '' : k.gone ? '  ·  KEYCARD GONE' : k.t ? (k.t === mine ? '  ·  YOU HAVE THE KEYCARD → THE CITY GATE' : runAllied(k.t) ? '  ·  YOUR ALLY HAS THE KEYCARD → THE CITY GATE' : '  ·  TEAM ' + String(k.t).toUpperCase() + ' HAS THE KEYCARD') : '  ·  KEYCARD ON THE FLOOR';
  const al = runAllies(), aTxt = al.length ? '  ·  ALLY ' + al.map(t => String(t).toUpperCase()).join(', ') : '';
  const hv = gameMode === 'mp' && typeof others !== 'undefined' ? [...others.values()].filter(o => o.team === 'haavk' && o.alive).length : 0;
  s.textContent = (st.gone ? 'DATA GONE (OUT WITH ITS TEAM)' : 'DATA ' + dots + '  ' + n + '/' + all + '  ·  ' + who) + kTxt + aTxt + (hv ? '  ·  HAAVK ' + hv : '');
  let msg = '', prog = -1;
  if (gameState === 'playing' && me.alive){
    if (MS.hold){ const h = MS.hold, v = Math.min(1, (h.base + now - h.t0) / h.need), left = Math.max(0, Math.ceil((h.need - h.base - (now - h.t0)) / 1000));
      prog = v; msg = (h.i === -2 ? 'COPYING THE DATA  ' : 'DOWNLOADING  ') + left + 's'; }
    else if (allyOpen()) msg = '';                 // the site plan covers the prompt: CONNECT is shown on the plan (allyLine)
    else { const h = dataHere();
      if (h) msg = h.k === 'take' ? '[H] TAKE THE MISSION' : h.k === 'recover' ? '[H] PICK UP THE DATA' : h.k === 'need' ? 'DATA ' + n + '/' + all + '  ·  BRING ALL FIVE'
               : h.k === 'key' ? '[H] TAKE THE KEYCARD' : h.k === 'grab' ? '[H] TAKE THE DATA' : h.k === 'copy' ? '[H] HOLD ' + Math.ceil((DATA_C.copyMs - st.c) / 1000) + 's · COPY THE DATA'
               : '[H] HOLD ' + Math.ceil((DATA_C.dlMs - st.p[h.i]) / 1000) + 's · DOWNLOAD';
      if (!msg) msg = shopPrompt(); }
  }
  p.style.display = msg ? '' : 'none';
  if (msg){ txt.textContent = msg; bar.style.width = (prog < 0 ? 0 : prog * 100) + '%'; bar.parentNode.style.display = prog < 0 ? 'none' : ''; }
  allyLine();
}

/* =============================================================
   THE RUN, THE LOCKDOWN AND TxF (Jack, 2026-12-03; server.js THE RUN,
   THE LOCKDOWN, TxF THE BOSS; PLAN-power-station-mission.md stage 4).
   - The run: one 15-minute run a match, scored. Get out by the CITY GATE
     (TxF's keycard only) or the EXIT TUNNEL behind the west cooling tower
     (one team, then its gate drops). At 15:00 TxF wakes and kills everyone
     still inside. 'run' carries it all; this draws the timer, the ways out,
     what you are told when you try one, and the results.
   - The lockdown: the copy releases TxF. The four blast shutters slam (and
     drop as walls here too), the rooflights are covered, red beacons turn,
     the siren wails, and the generator's top opens for him to rise out.
     Beaten, he drops the keycard and the shutters grind up over 4s.
   - The shutters, the generator's top and the tunnel gate are the map's own
     and stay in every mode (raised, shut, open); only their moving belongs
     to the mission. Everything else here is mission mode only.
   ============================================================= */
const WK = { doors: [], lid: [], lidGlow: null, covers: [], beacons: [], tgate: null, tcol: null, exits: [], key: null, keyBeam: null,
             drop: 0, lid0: 0, lk: 0, openEnd: 0, cols: [], colsOn: false, tShut: 0, sirenAt: 0, alarmAt: 0, wasLk: 0 };
const RN = { st: null, endAt: 0, out: null, res: null, resEl: null, tint: null, bar: null, warn: null, eliShown: '' };
const BOSS_W = { arc: 'ARC BLADES', mg: 'MINIGUN', msl: 'MISSILE LAUNCHER', inf: 'INFERNO' };
const RUN_HOW = { gate: 'THE CITY GATE', tunnel: 'THE EXIT TUNNEL', drain: 'THE DRAIN', road: 'THE ROAD GATE' };
function wkHazardTex(){
  if (WK.haz) return WK.haz;
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#d9a400'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#121212';
  for (let x = -32; x < 160; x += 32){ g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 48, 0); g.lineTo(x + 32, 0); g.closePath(); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return (WK.haz = t);
}
/* the pieces: `keep` ones are the map's (every mode), `add` ones the mission's */
function worksBuild(map, add, keep){
  const M = map.mission;
  WK.doors = []; WK.lid = []; WK.covers = []; WK.beacons = []; WK.exits = []; WK.cols = []; WK.colsOn = false;
  WK.drop = 0; WK.lid0 = 0; WK.lk = 0; WK.openEnd = 0; WK.tShut = 0; WK.wasLk = 0; WK.tgate = null; WK.tcol = null;
  if (!M.doors || !M.hall) return;
  const std = (c, r, m, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m }, o || {}));
  const steel = std(0x5d636a, 0.5, 0.75), dark = std(0x2a2e33, 0.6, 0.7), ribM = std(0x737a82, 0.42, 0.8);
  const haz = (len) => { const t = wkHazardTex().clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(len / 1.1)), 1); return std(0xffffff, 0.7, 0.1, { map: t }); };
  const B = (w, h, d, m, x, y, z, par) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (par) par.add(o); return o; };
  /* THE BLAST SHUTTERS: a ribbed steel curtain 8m tall on each doorway's
     outer face, raised into the headbox (lighting.js draws the rails and
     the headbox). Local frame: x along the wall, y up, z out of the hall. */
  for (const d of M.doors){
    const Wd = d.side === 'W', N = d.side === 'N';
    const a0 = Wd ? d.z0 : d.x0, a1 = Wd ? d.z1 : d.x1, len = a1 - a0, mid = (a0 + a1) / 2;
    const outF = Wd ? d.x0 : N ? d.z0 : d.z1;
    const g = new THREE.Group();
    B(len, 7.88, 0.16, steel, 0, 0.12 + 3.94, 0.14, g);                                   // the curtain
    for (let y = 0.55; y < 7.9; y += 0.7){ B(len, 0.07, 0.05, ribM, 0, y, 0.245, g); B(len, 0.07, 0.04, ribM, 0, y, 0.04, g); }   // its slats, both faces
    B(len + 0.02, 0.14, 0.36, dark, 0, 0.07, 0.15, g);                                     // the bottom bar
    B(len, 0.5, 0.006, haz(len), 0, 0.45, 0.255, g); B(len, 0.5, 0.006, haz(len), 0, 0.45, 0.035, g);   // hazard bands
    for (const s of [-1, 1]) B(0.08, 7.9, 0.2, dark, s * (len / 2 - 0.04), 3.95, 0.14, g);  // edge shoes in the rails
    g.rotation.y = Wd ? -Math.PI / 2 : N ? Math.PI : 0;
    g.position.set(Wd ? outF : mid, 8.05, Wd ? mid : outF);
    keep(g); WK.doors.push(g);
    WK.cols.push({ minx: d.x0, maxx: d.x1, minz: d.z0, maxz: d.z1, miny: 0, maxy: d.y1 });
    /* a red beacon over the doorway inside, turning while the hall is locked */
    const inF = Wd ? d.x1 : N ? d.z1 : d.z0, sIn = Wd || N ? 1 : -1;
    const bc = new THREE.Group(); bc.position.set(Wd ? inF + sIn * 0.25 : mid, d.y1 + 0.6, Wd ? mid : inF + sIn * 0.25);
    B(0.3, 0.12, 0.3, dark, 0, -0.06, 0, bc);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.26, 14), new THREE.MeshBasicMaterial({ color: 0x400808 })); lamp.position.y = 0.13; bc.add(lamp);
    const fan = new THREE.Group(); fan.position.y = 0.13; bc.add(fan);
    const beamM = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const s of [-1, 1]){ const p = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 16, 1, true), beamM); p.rotation.z = s * Math.PI / 2; p.position.x = s * 2.5; fan.add(p); }
    bc.userData = { lamp, fan, beamM }; add(bc); WK.beacons.push(bc);
  }
  /* THE GENERATOR'S TOP: the exciter's cap in two halves (the flange, the
     dome, the yellow eye) on hinges at its rim; they swing open when TxF
     comes out. lighting.js draws the exciter under it. */
  if (M.gen){
    const G = M.gen, y0 = G.top + 2.9, R = 1.25;
    const capM = std(0x6b7078, 0.38, 0.85, { side: THREE.DoubleSide }), eyeM = std(0x3a2a00, 0.4, 0.2, { emissive: new THREE.Color(0xffb300), emissiveIntensity: 1.4 });
    for (const s of [1, -1]){
      const hinge = new THREE.Group(); hinge.position.set(G.x + s * R, y0, G.z);
      const t0 = s > 0 ? 0 : Math.PI;
      const half = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.set(-s * R, y, 0); hinge.add(o); return o; };
      half(new THREE.CylinderGeometry(R, R, 0.15, 24, 1, false, t0, Math.PI), capM, 0.075);
      half(new THREE.CylinderGeometry(0.55, 1.0, 0.5, 24, 1, false, t0, Math.PI), capM, 0.4);
      half(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 12, 1, false, t0, Math.PI), eyeM, 0.8);
      const cut = B(0.02, 0.15, R * 2, dark, -s * R, 0.075, 0, hinge); void cut;             // the cut faces, seen when open
      B(0.02, 0.5, 1.55, dark, -s * R, 0.4, 0, hinge);
      for (let k = -2; k <= 2; k++) B(0.06, 0.06, 0.16, dark, -s * 0.02, 0.1, k * 0.42, hinge);   // the hinge knuckles
      hinge.userData.s = s; keep(hinge); WK.lid.push(hinge);
    }
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24), new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(G.x, y0 - 0.25, G.z); add(glow); WK.lidGlow = glow;
  }
  /* THE ROOFLIGHT COVERS: a steel plate slides over every rooflight strip
     on the hall's roof (the glass you can stand on), so the hall goes dark */
  const H = M.hall, coverM = std(0x3b4047, 0.55, 0.7);
  for (const b of map.boxes){
    if (b.mat !== 'glass' || boxY(b) < H.y1 - 1 || b.x < H.x0 - 2 || b.x > H.x1 + 2 || b.z < H.z0 - 2 || b.z > H.z1 + 2) continue;
    const c = new THREE.Group(); c.position.set(b.x - b.w / 2, boxY(b) + b.h + 0.05, b.z);
    B(b.w, 0.08, b.d, coverM, b.w / 2, 0, 0, c);
    for (let z = -b.d / 2 + 1; z < b.d / 2; z += 2) B(b.w, 0.05, 0.08, dark, b.w / 2, 0.06, z, c);
    c.scale.x = 0.001; c.visible = false; add(c); WK.covers.push(c);
  }
  /* THE EXIT TUNNEL'S GATE: a steel grille that drops across the mouth once
     the team that took the tunnel is out (or down) */
  if (M.tunnel && M.tunnel.door){
    const D = M.tunnel.door, w = D.x1 - D.x0, h = D.y1, g = new THREE.Group();
    g.position.set((D.x0 + D.x1) / 2, h, (D.z0 + D.z1) / 2);
    for (let x = -w / 2 + 0.12; x < w / 2; x += 0.24) B(0.05, h, 0.05, steel, x, -h / 2, 0, g);
    for (const y of [0.9, 2.0, 3.1]) B(w, 0.08, 0.1, dark, 0, -y, 0, g);
    B(w, 0.3, 0.12, haz(w), 0, -h + 0.15, 0, g);
    g.scale.y = 0.001; g.visible = false; keep(g); WK.tgate = g;
    WK.tcol = { minx: D.x0, maxx: D.x1, minz: D.z0, maxz: D.z1, miny: 0, maxy: h };
  }
  /* the ways out: a zone on the ground and a beam over it */
  const exit = (Z) => {
    const g = new THREE.Group(), w = Z.x1 - Z.x0, d = Z.z1 - Z.z0;
    const m = new THREE.MeshBasicMaterial({ color: 0x3dff8a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.03; g.add(pad);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, d)), new THREE.LineBasicMaterial({ color: 0x3dff8a, fog: false }));
    edge.position.y = 0.04; g.add(edge);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 40, 10, 1, true), m.clone()); beam.position.y = 20; beam.renderOrder = 3; g.add(beam);
    g.position.set((Z.x0 + Z.x1) / 2, 0, (Z.z0 + Z.z1) / 2); g.userData = { pad: m, beam: beam.material, edge: edge.material };
    add(g); WK.exits.push(g); return g;
  };
  if (M.gate) exit(M.gate).userData.kind = 'gate';
  if (M.tunnel) exit(M.tunnel).userData.kind = 'tunnel';
  /* TxF's keycard: a yellow card with a chip and a black stripe, floating
     and turning where it fell, under a yellow beam */
  const key = new THREE.Group();
  B(0.34, 0.22, 0.014, std(0xffc400, 0.35, 0.3, { emissive: new THREE.Color(0x5a3c00), emissiveIntensity: 0.8 }), 0, 0, 0, key);
  B(0.34, 0.04, 0.016, std(0x111111, 0.6, 0.2), 0, 0.06, 0, key);
  B(0.06, 0.05, 0.018, std(0xc8a040, 0.3, 0.9), -0.1, -0.03, 0, key);
  B(0.1, 0.03, 0.017, new THREE.MeshBasicMaterial({ color: 0xff3a20 }), 0.08, -0.05, 0, key);
  WK.key = add(key); key.visible = false;
  WK.keyBeam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 40, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })));
  WK.keyBeam.renderOrder = 3; WK.keyBeam.visible = false;
}
/* back to how the map stands: shutters up, the top shut, the gate up */
function worksReset(){
  WK.lk = 0; WK.openEnd = 0; WK.drop = 0; WK.lid0 = 0; WK.tShut = 0; WK.wasLk = 0;
  worksCols(false); worksTunnelCol(false);
  worksPlace();
  lockTint(0); bossBar(null);
}
function worksCols(on){
  if (on === WK.colsOn) return; WK.colsOn = on;
  for (const c of WK.cols){ const i = colliders.indexOf(c); if (on && i < 0) colliders.push(c); if (!on && i >= 0) colliders.splice(i, 1); }
  for (const g of WK.doors){ const i = wallMeshes.indexOf(g); if (on && i < 0) wallMeshes.push(g); if (!on && i >= 0) wallMeshes.splice(i, 1); }
}
function worksTunnelCol(on){
  if (!WK.tcol) return;
  const i = colliders.indexOf(WK.tcol); if (on && i < 0) colliders.push(WK.tcol); if (!on && i >= 0) colliders.splice(i, 1);
  if (WK.tgate){ const j = wallMeshes.indexOf(WK.tgate); if (on && j < 0) wallMeshes.push(WK.tgate); if (!on && j >= 0) wallMeshes.splice(j, 1); }
}
function worksPlace(){
  for (const g of WK.doors) g.position.y = 8.05 * (1 - WK.drop);
  for (const h of WK.lid) h.rotation.z = -h.userData.s * 1.9 * WK.lid0;
  if (WK.lidGlow) WK.lidGlow.material.opacity = 0.7 * WK.lid0;
  for (const c of WK.covers){ c.scale.x = Math.max(0.001, WK.drop); c.visible = WK.drop > 0.01; }
  if (WK.tgate){ WK.tgate.scale.y = Math.max(0.001, WK.tShut); WK.tgate.visible = WK.tShut > 0.01; }
}
/* what the server says about the lock and the boss (dataFromServer) */
function worksFromServer(st){
  const lk = st.lk || 0, now = performance.now();
  if (lk === 2) WK.openEnd = now + (st.lo || 0);
  if (lk && !WK.lk){ WK.sirenAt = 0; }
  WK.lk = lk;
  worksCols(lk !== 0);
}
function worksFrame(dt){
  const st = MS.st, now = performance.now(), M = currentMap.mission;
  if (!M.doors) return;
  /* the shutters: slam in 0.6s, grind up over what is left of the 4s */
  if (WK.lk === 1){ const was = WK.drop; WK.drop = Math.min(1, WK.drop + dt / 0.6);
    if (was < 1 && WK.drop >= 1){ for (const g of WK.doors) Sfx.slam({ x: g.position.x, z: g.position.z }); } }
  else if (WK.lk === 2) WK.drop = Math.max(0, Math.min(WK.drop, (WK.openEnd - now) / 4000));
  else WK.drop = Math.max(0, WK.drop - dt / 1.2);
  /* the top opens as he comes out, and shuts once it is over */
  const rising = now < (WK.riseEnd || 0) + 1500;
  WK.lid0 = (WK.lk || rising) ? Math.min(1, WK.lid0 + dt / 1.2) : Math.max(0, WK.lid0 - dt / 2);
  /* the tunnel gate */
  const R = RN.st, shut = !!(R && R.shut);
  WK.tShut = shut ? Math.min(1, WK.tShut + dt / 0.5) : 0;
  worksTunnelCol(shut);
  worksPlace();
  /* the beacons turn and the siren wails while the hall is locked */
  const alarm = WK.lk === 1;
  for (const b of WK.beacons){ const u = b.userData; u.fan.rotation.y += dt * 4.2; u.beamM.opacity = alarm ? 0.16 : 0;
    u.lamp.material.color.setHex(alarm ? (Math.sin(now / 120) > 0 ? 0xff2a14 : 0xa01008) : 0x400808); }
  const H = M.hall, inside = me.x > H.x0 && me.x < H.x1 && me.z > H.z0 && me.z < H.z1 && me.feetY < H.y1 - 0.5;
  if (alarm && now >= WK.sirenAt){ WK.sirenAt = now + 1250; Sfx.siren(inside ? null : { x: M.gen.x, z: M.gen.z }); }
  lockTint(alarm && inside && me.alive ? 0.5 + 0.25 * Math.sin(now / 160) : 0);
  /* the ways out: the tunnel goes red once it is not yours to take */
  const mine = dataMine();
  for (const g of WK.exits){ const u = g.userData;
    const red = u.kind === 'tunnel' && R && (R.shut || (R.tunnel && R.tunnel !== mine));
    const gateNo = u.kind === 'gate' && !(st.k && st.k.t && (st.k.t === mine || runAllied(st.k.t)) && !st.k.gone);
    const col = red ? 0xff4a4a : gateNo ? 0xffb020 : 0x3dff8a;
    u.pad.color.setHex(col); u.beam.color.setHex(col); u.edge.color.setHex(col);
    u.pad.opacity = 0.14 + 0.06 * Math.sin(now / 300); u.beam.opacity = 0.12 + 0.05 * Math.sin(now / 300); }
  /* the keycard on the floor */
  const k = st.k, onFloor = !!(k && !k.t && !k.gone);
  if (WK.key){ WK.key.visible = onFloor; WK.keyBeam.visible = onFloor;
    if (onFloor){ WK.key.position.set(k.x, k.y + 0.9 + 0.06 * Math.sin(now / 400), k.z); WK.key.rotation.y = now / 700;
      WK.keyBeam.position.set(k.x, k.y + 20, k.z); WK.keyBeam.material.opacity = 0.16 + 0.08 * Math.sin(now / 300); } }
  bossFrame(now);
  runHudFrame(now);
}

/* ---- TxF on the field: his weapon in hand, a glow, his bar ---- */
function bossDress(o){
  const ud = o.mesh.userData; if (ud.bossKit) return ud.bossKit;
  if (ud.rifle) ud.rifle.visible = false;
  const hold = new THREE.Group();
  if (ud.rifle){ hold.position.copy(ud.rifle.position); hold.rotation.copy(ud.rifle.rotation); } else hold.position.set(0.045, 1.185, 0.215);
  /* the guns at the right hip, pointing where he faces (the body's rifle is
     held across the chest, which turned them out to his side); the blades
     keep the rifle's pose, held up */
  const hip = new THREE.Group(); hip.position.set(0.24, 1.08, 0.12); hip.scale.setScalar(1.3);
  const kit = {};
  const src = { arc: typeof TXF_ARC_BUILT !== 'undefined' && TXF_ARC_BUILT, mg: typeof TXF_MG_BUILT !== 'undefined' && TXF_MG_BUILT,
                msl: typeof TXF_ML_BUILT !== 'undefined' && TXF_ML_BUILT, inf: typeof TXF_INF_BUILT !== 'undefined' && TXF_INF_BUILT };
  for (const w in src){
    if (!src[w] || !src[w].g) continue;
    const turn = new THREE.Group(); turn.rotation.y = Math.PI;                 // the guns are built muzzle to -Z; the body's rifle points +Z
    const c = src[w].g.clone(true); c.position.set(0, 0, 0); c.traverse(q => { q.renderOrder = 0; q.castShadow = false; }); turn.add(c);   // the viewmodel's draw order is for your own hands only
    if (w === 'arc'){ turn.rotation.set(-1.1, Math.PI, 0); turn.position.set(0, 0.05, 0.05); }   // the blades held up, edge out
    turn.visible = false; (w === 'arc' ? hold : hip).add(turn); kit[w] = turn;
  }
  /* a hot core in the chest and the launcher's charge glow */
  const aura = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  aura.position.set(0, 1.25, 0); o.mesh.add(aura); kit.aura = aura;
  const charge = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff5a10, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  charge.position.set(0, 0, 0.75); hip.add(charge); kit.charge = charge;
  o.mesh.add(hold, hip); ud.bossKit = kit; return kit;
}
function bossFrame(now){
  const bs = MS.st && MS.st.bs;
  if (!bs){ bossBar(null); return; }
  const o = (typeof others !== 'undefined') && others.get(bs.id);
  if (o && o.mesh){
    const kit = bossDress(o);
    for (const w of ['arc', 'mg', 'msl', 'inf']) if (kit[w]) kit[w].visible = bs.w === w;
    kit.aura.material.opacity = bs.up > 0 ? 0.3 : 0.03 + 0.02 * Math.sin(now / 200);   // a hot glow while he rises, faint after
    const ch = bs.ch > 0 ? 1 - Math.min(1, bs.ch / 3000) : 0;
    kit.charge.material.opacity = ch ? 0.4 + 0.5 * ch : 0; kit.charge.scale.setScalar(0.5 + 1.6 * ch);
  }
  bossBar(bs, o, now);
}
function bossBar(bs, o, now){
  if (!RN.bar){
    if (!bs) return;
    const el = document.createElement('div'); el.id = 'bossBar';
    el.style.cssText = 'position:fixed;top:132px;left:50%;transform:translateX(-50%);width:min(520px,80vw);z-index:6;pointer-events:none;font:700 13px "Barlow Condensed","Segoe UI",sans-serif;letter-spacing:2px;color:#ffd27a;text-align:center;text-shadow:0 1px 3px #000';
    el.innerHTML = '<div id="bossName">TxF</div><div style="height:9px;margin-top:3px;background:rgba(10,8,4,.75);border:1px solid rgba(255,179,0,.55)"><div id="bossHp" style="height:100%;width:100%;background:linear-gradient(90deg,#ff7a00,#ffc400)"></div></div><div id="bossWarn" style="margin-top:6px;color:#ff4a2a;font-size:18px;display:none">MISSILE INCOMING · TAKE COVER</div>';
    document.body.appendChild(el); RN.bar = el;
  }
  const show = !!bs && gameState === 'playing';
  RN.bar.style.display = show ? '' : 'none';
  if (!show) return;
  const hp = o && o.hp != null ? o.hp : bs.max;
  RN.bar.querySelector('#bossHp').style.width = Math.max(0, Math.min(100, hp / bs.max * 100)) + '%';
  RN.bar.querySelector('#bossName').textContent = (bs.name || 'TxF') + '  ·  ' + (bs.pr ? 'IN HIS PRIME  ·  ' : '') + (BOSS_W[bs.w] ? BOSS_W[bs.w] + '  ·  ' : '') + Math.max(0, Math.round(hp)) + ' / ' + bs.max;
  const warn = RN.bar.querySelector('#bossWarn'), ch = bs.ch > 0;
  warn.style.display = ch ? '' : 'none';
  if (ch){ warn.style.opacity = Math.sin(now / 90) > 0 ? 1 : 0.35; if (now >= WK.alarmAt){ WK.alarmAt = now + 380; Sfx.alarm(); } }
}
/* the red of the lockdown round the edge of the screen, inside the hall */
function lockTint(v){
  if (!RN.tint){
    if (!v) return;
    const el = document.createElement('div'); el.id = 'lockTint';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;background:radial-gradient(ellipse at center,rgba(255,0,0,0) 45%,rgba(200,10,0,.55) 100%);opacity:0;transition:opacity .15s';
    document.body.appendChild(el); RN.tint = el;
  }
  RN.tint.style.opacity = v;
}

/* ---- the run: what the server says ---- */
function runFromServer(d){
  if (!d) return;
  const before = RN.st; RN.st = d;
  RN.endAt = d.left ? performance.now() + d.left : 0;
  const mine = typeof myTeam !== 'undefined' ? myTeam : null, teamName = (t) => t === mine ? 'YOUR TEAM' : 'TEAM ' + String(t || '').toUpperCase();
  const mineOut = (d.out || []).find(q => q.id === myId);
  RN.out = mineOut ? mineOut.how : null;
  if (d.go){ toast('THE RUN IS ON  ·  GET OUT'); runResults(null); missionUntake(); missionIntro(); }
  if (d.gotOut) toast((d.team === mine ? '' : teamName(d.team) + ' · ') + String(d.gotOut).toUpperCase() + ' GOT OUT BY ' + (RUN_HOW[d.how] || 'THE ' + String(d.how).toUpperCase()));
  if (d.shutNow) toast('THE EXIT TUNNEL IS CLOSED');
  if (d.nag === 'gate') toast('THE CITY GATE ONLY OPENS FOR TxF\'S KEYCARD');
  if (d.nag === 'road') toast(MS.st && MS.st.mn === 2 ? 'THE ROAD GATE ONLY OPENS FOR 哈姆克\'S KEY' : 'THE ROAD GATE IS LOCKED  ·  哈姆克 HAS THE KEY');
  if (d.nag === 'tunnel') toast(!d.topen && !(d.tunnel) ? 'THE EXIT TUNNEL OPENS AT 5:00' : d.shut ? 'THE EXIT TUNNEL IS CLOSED' : 'ANOTHER TEAM HAS THE EXIT TUNNEL');
  if (d.tunnelOpen){ toast('5:00  ·  THE EXIT TUNNEL IS OPEN  ·  BEHIND THE WEST COOLING TOWER  ·  ONE TEAM'); Sfx.swap(); }
  if (d.ask){ if (d.ask.to === mine) toast(teamName(d.ask.from) + ' WANTS TO CONNECT  ·  M, THEN H NEAR THEM'); else if (d.ask.from === mine) toast('ASKED ' + teamName(d.ask.to) + ' TO CONNECT'); }
  if (d.allied){ const [a, b] = d.allied; toast(a === mine || b === mine ? 'CONNECTED  ·  ' + teamName(a === mine ? b : a) + ' IS YOUR ALLY' : teamName(a) + ' AND ' + teamName(b) + ' ARE ALLIES'); Sfx.swap(); }
  if (d.wake && d.prime){ toast('15:00  ·  TxF IN HIS PRIME  ·  HE IS HUNTING THE WHOLE SITE  ·  GET OUT'); Sfx.alarm(); }
  else if (d.wake) toast('15:00  ·  TxF WOKE UP');
  else if (d.timeUp) toast('TIME IS UP');
  if (d.warn){ radio(RADIO.blast.warn); toast('1:00  ·  THE ENGINE UNDER THE LAB IS RUNNING AWAY  ·  GET OFF THE TOWN OVER THE LAB'); Sfx.alarm(); CZ.tremor = 1; }
  if (d.end || d.res) runResults(d.res);
  if (!d.res && before && before.res) runResults(null);
}
/* the banner (hud.js updateMatchUI hands mission rooms here) */
function runBanner(m, secs){
  const R = RN.st;
  if (m.phase === 'waiting') return { big: 'STARTING', sub: '' };
  if (m.phase === 'intermission') return { big: 'THE RUN STARTS IN ' + secs, sub: 'TAB TO BUY  ·  GET OUT ALIVE  ·  15 MINUTES' };
  if (m.phase === 'live'){
    const left = RN.endAt ? Math.max(0, RN.endAt - performance.now()) : (R ? R.left : 0);
    if (R && R.prime) return { big: '', sub: 'TxF IS HUNTING  ·  GET OUT', cls: 'lose' };   // past 15:00: he is out in his prime
    if (R && R.bl){ const mn = MS.st && MS.st.mn;   // 绿洲镇 past 15:00 (stages 3 and 5)
      return { big: '', sub: mn === 1 ? '哈姆克 IS ON THE MINARET  ·  SHOOT HIM OFF IT' : mn === 2 ? 'TAKE 哈姆克\'S KEY  ·  THE ROAD GATE' : 'THE LAB IS GONE  ·  HOLD WHERE YOU ARE', cls: 'lose' }; }
    const s = Math.ceil(left / 1000), mm = Math.floor(s / 60), ss = String(s % 60).padStart(2, '0');
    return { big: '', sub: 'RUN  ' + mm + ':' + ss + (s <= 60 ? (currentMap && currentMap.mission && currentMap.mission.collapse ? '  ·  THE ENGINE BLOWS AT 0:00' : '  ·  TxF WAKES AT 0:00') : s <= 300 && R && R.topen ? '  ·  TUNNEL OPEN' : ''), cls: s <= 60 ? 'lose' : '' };
  }
  if (m.phase === 'over'){
    const res = (R && R.res) || [], top = res[0], mine = typeof myTeam !== 'undefined' ? myTeam : null;
    const big = !top || !top.score ? 'NOBODY GOT OUT' : top.team === mine ? (top.win ? 'YOUR TEAM WINS' : 'YOUR TEAM TOPS THE RUN') : 'TEAM ' + String(top.team).toUpperCase() + (top.win ? ' WINS' : ' TOPS THE RUN');
    return { big, sub: 'NEXT RUN IN ' + secs, cls: top && top.team === mine && top.score ? 'win' : 'lose' };
  }
  return { big: '', sub: '' };
}
/* the results: every team, best score first - in the debrief now (MPR) */
function runResults(res){
  MPR.res = res || null;
  if (res && missionActive()) debriefShow('over');
  else if (!res && MPR.debKey === 'over') debriefHide();
}
/* who is out, who is watching: the ELIMINATED card says which */
function runHudFrame(now){
  void now;
  const el = document.getElementById('respawn'); if (!el || gameMode !== 'mp') return;
  const h = el.querySelector('h1'), p = document.getElementById('respawnMsg');
  const want = RN.out ? 'out' : 'dead';
  if (RN.eliShown === want + RN.out) return; RN.eliShown = want + RN.out;
  if (RN.out){ h.textContent = 'EXTRACTED'; p.textContent = 'you got out by ' + (RUN_HOW[RN.out] || RN.out).toLowerCase() + '  ·  watching the rest of the run'; }
  else { h.textContent = t('hud.eliminated'); p.textContent = 'watching until the run ends'; }
}
function runHudReset(){
  RN.eliShown = '';
  const el = document.getElementById('respawn'); if (!el) return;
  el.querySelector('h1').textContent = t('hud.eliminated'); document.getElementById('respawnMsg').textContent = t('hud.watching');
}
/* world.js builds the first arena at load (buildArena(DEFAULT_MAP)), before
   this file exists, so its missionBuild call found nothing and the Power
   Station's mission pieces were never made until the map changed. Build
   them now for the arena already standing. */
if (typeof currentMap !== 'undefined' && currentMap) missionBuild(currentMap);
/* Put on a team spawn (server.js respawnAll), face the way it faces: the
   client keeps its own yaw through a forced move, which left you staring
   at the wall behind the gate. */
function missionSpawnFace(){
  const M = missionActive() && currentMap && currentMap.mission; if (!M || !M.spawns) return;
  for (const S of M.spawns) if (S.at.some(a => Math.hypot(a[0] - me.x, a[1] - me.z) < 0.3)){ me.yaw = S.ry || 0; me.pitch = 0; return; }
}

/* =============================================================
   CONNECT (stage 3, PLAN-power-station-mission.md): two teams close to each
   other can become ALLIES. Open the site plan (M) next to a player of the
   other team and press H; when one of them does the same, you are allied for
   the run: no damage between you, each on the other's map, the keycard's
   city gate opens for both, and if one team wins, the other shares it (if
   it got out too). The server decides all of it ('ally', 'run').
   ============================================================= */
const ALLY_C = { range: 7.5 };                     // a little inside the server's 8m
function runAllies(){
  const R = RN.st, mine = typeof myTeam !== 'undefined' ? myTeam : null;
  if (!R || !R.allies || !mine) return [];
  return R.allies.filter(p => p[0] === mine || p[1] === mine).map(p => p[0] === mine ? p[1] : p[0]);
}
function runAllied(t){ return !!t && runAllies().includes(t); }
/* the site plan is open, in a live mission run */
function allyOpen(){
  const big = document.getElementById('bigmap');
  return gameMode === 'mp' && missionPhase === 'live' && !!big && !big.classList.contains('hidden') && me.alive;
}
/* the team of the nearest other player in reach that you could connect with */
function allyNear(){
  const mine = typeof myTeam !== 'undefined' ? myTeam : null; if (!mine || typeof others === 'undefined') return null;
  let best = null, bd = ALLY_C.range;
  for (const o of others.values()){
    if (!o.alive || !o.team || o.team === mine || o.team === 'haavk' || o.team === 'boss' || runAllied(o.team)) continue;
    const d = Math.hypot((o.bx != null ? o.bx : o.tx) - me.x, (o.bz != null ? o.bz : o.tz) - me.z);
    if (d < bd){ bd = d; best = o.team; }
  }
  return best;
}
/* a Haavk medic patches someone up: a small green cross rises off them */
function npcHealFx(d){
  const o = d && typeof others !== 'undefined' && others.get(d.id); if (!o || !o.mesh) return;
  const m = new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.02), m), new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), m));
  g.position.set(o.mesh.position.x, o.mesh.position.y + 2.1, o.mesh.position.z); scene.add(g);
  const t0 = performance.now();
  const step = () => { const k = (performance.now() - t0) / 800;
    if (k >= 1){ scene.remove(g); g.children[0].geometry.dispose(); g.children[1].geometry.dispose(); m.dispose(); return; }
    g.position.y += 0.012; g.lookAt(camera.position); m.opacity = 0.9 * (1 - k); requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
/* CONNECT on the site plan: a line under the plan, which is also a button */
function allyLine(){
  const foot = document.getElementById('bigmapFoot'); if (!foot) return;
  let el = document.getElementById('allyLine');
  if (!el){ el = document.createElement('button'); el.id = 'allyLine'; el.type = 'button';
    el.style.cssText = 'display:none;margin:8px auto 0;padding:7px 14px;font:700 13px "Barlow Condensed","Segoe UI",sans-serif;letter-spacing:3px;color:#fff;background:rgba(40,140,90,.85);border:1px solid #3dff8a;border-radius:3px;cursor:pointer';
    el.onclick = () => { if (allyOpen() && allyNear() && socket) socket.emit('ally'); };
    foot.appendChild(el); }
  const a = allyOpen() ? allyNear() : null, mine = typeof myTeam !== 'undefined' ? myTeam : null;
  const al = runAllies();
  const txt = a ? '[H] CONNECT WITH TEAM ' + String(a).toUpperCase() : (allyOpen() && mine ? (al.length ? 'ALLIED WITH TEAM ' + al.map(t => String(t).toUpperCase()).join(', ') : 'GET WITHIN 8M OF ANOTHER TEAM TO CONNECT') : '');
  if (el.textContent !== txt) el.textContent = txt;
  el.style.display = txt ? 'block' : 'none';
  el.style.background = a ? 'rgba(40,140,90,.85)' : 'rgba(20,26,32,.75)'; el.style.borderColor = a ? '#3dff8a' : 'rgba(255,255,255,.2)';
}

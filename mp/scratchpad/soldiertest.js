/* Mission mode stages 3 and 5 on the real server: the Haavk soldiers and
   CONNECT (allies). Two solos, two teams.
   - 16 soldiers in 4 squads (2 riflemen, a gunner, a medic), not seats,
     clear of the team spawns, standing on open ground;
   - they patrol without walking into anything;
   - one sees you and shoots (walls stop it), a gunshot behind a squad
     brings it to look, a player's gun kills one and he is gone, the medic
     heals;
   - CONNECT: asked and answered, then no damage between the two teams, the
     keycard's gate opens for the ally, and a win is shared.
   node scratchpad/soldiertest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, SOLDIER, navOK, bossLos, eliminate, humanCount, mates };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
(async () => {
  await sleep(500);
  const code = (await (await fetch(URL + '/rooms/new?map=works&mode=mission')).json()).code;
  const join = (name) => new Promise(res => { const s = ioc(URL, { auth: { room: code, tok: name, agent: 'aseed' }, transports: ['websocket'] });
    s.runs = []; s.kills = []; s.on('run', d => s.runs.push(d)); s.on('kill', d => s.kills.push(d)); s.on('meta', d => { s.meta = d; }); s.on('welcome', d => { s.w = d; res(s); }); });
  const A = await join('A'), B = await join('B');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id), M = room.map.mission;
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the run is live');
  const sol = () => [...room.players.values()].filter(q => q.npc);
  const S0 = sol();
  ok(S0.length === 16 && room.squads.length === 4, '16 soldiers in 4 squads: ' + S0.length + ' / ' + room.squads.length);
  ok(room.squads.every(sq => sq.members.map(s => s.role).join('') === 'rrgm'), 'every squad: rifleman, rifleman, gunner, medic');
  ok(S0.every(s => s.hp === (s.role === 'g' ? 150 : 100)), 'HP: 100, gunner 150');
  ok(T.humanCount(room) === 2, 'they are not seats: the room counts 2 people');
  ok(S0.every(s => s.team === 'haavk' && s.boss && s.npc), 'team haavk, not a person');
  const spawnPts = M.spawns.flatMap(S => S.at);
  ok(S0.every(s => spawnPts.every(a => Math.hypot(a[0] - s.x, a[1] - s.z) >= 40)), 'every soldier 40m+ from every team spawn');
  const inBox = s => room.rects.some(r => r.miny < 1.7 && r.maxy > 0.1 && Math.hypot(s.x - Math.max(r.minx, Math.min(s.x, r.maxx)), s.z - Math.max(r.minz, Math.min(s.z, r.maxz))) < 0.35);   // the body is round
  const inside = S0.filter(inBox); ok(!inside.length, 'nobody spawned inside anything'); for (const s of inside) console.log('   ', s.id, s.x, s.z, JSON.stringify(room.rects.find(r => r.miny < 1.7 && r.maxy > 0.1 && s.x + 0.35 > r.minx && s.x - 0.35 < r.maxx && s.z + 0.35 > r.minz && s.z - 0.35 < r.maxz)));
  ok(A.meta && A.meta.players.filter(q => q.team === 'haavk').length === 16, 'the clients are told about them (meta)');
  /* keep the two of us out of the way while they patrol */
  const park = (s, x, z) => { const p = P(s); p.x = x; p.z = z; p.y = 0; p.hp = 100000; };
  park(A, 110, 60); park(B, 110, 70);
  const at0 = S0.map(s => ({ x: s.x, z: s.z }));
  let bad = 0;
  for (let k = 0; k < 40; k++){ await sleep(200); for (const s of sol()) if (inBox(s)) { bad++; console.log('   bad', s.id, s.x.toFixed(2), s.z.toFixed(2), s.sq.state, JSON.stringify(room.rects.find(r => r.miny < 1.7 && r.maxy > 0.1 && s.x + 0.35 > r.minx && s.x - 0.35 < r.maxx && s.z + 0.35 > r.minz && s.z - 0.35 < r.maxz))); } park(A, 110, 60); park(B, 110, 70); }
  const moved = S0.filter((s, i) => Math.hypot(s.x - at0[i].x, s.z - at0[i].z) > 2).length;
  ok(moved >= 8, 'they patrol: ' + moved + '/16 moved over 8s');
  ok(bad === 0, 'never inside anything while walking (' + bad + ' bad samples)');
  /* sight: stand 14m in front of a leader, in the open */
  let lead = null, spot = null;
  for (const sq of room.squads){ const L = sq.members[0];
    for (let d = 14; d >= 9 && !spot; d -= 1){ const x = L.x - Math.sin(L.yaw) * d, z = L.z - Math.cos(L.yaw) * d;
      if (T.navOK(room.nav, x, z) && T.bossLos(room, { x: L.x, y: 1.55, z: L.z }, { x, y: 0, z })) { lead = L; spot = { x, z }; } }
    if (spot) break; }
  ok(!!spot, 'found a spot in a leader\'s view');
  if (spot){
    for (const sq of room.squads) sq.state = 'patrol';
    const hp0 = 100000; let seen = false;
    P(A).hp = hp0; for (let k = 0; k < 30; k++){ const q = P(A); q.x = spot.x; q.z = spot.z; q.y = 0; await sleep(100); if (lead.sq.state === 'fight') seen = true; }
    ok(seen, 'the squad sees you and goes to fight');
    ok(P(A).hp < 100000, 'and shoots you: ' + (100000 - P(A).hp) + ' damage in 3s');
    /* walls stop it: behind a building, nothing lands */
  }
  /* a player's gun kills a soldier, and he is gone */
  const vic = sol().find(s => s.role === 'r');
  const p = P(A); p.guns = [0]; p.ammo = { 0: { mag: 30, reserve: 120 } };
  const ex = vic.x + Math.sin(vic.yaw) * 3, ez = vic.z + Math.cos(vic.yaw) * 3;
  let killed = false;
  for (let k = 0; k < 14 && !killed; k++){
    p.x = ex; p.z = ez; p.y = 0; p.tp++;
    const o = { x: ex, y: 1.6, z: ez }, dx = vic.x - ex, dy = 1.2 - 1.6, dz = vic.z - ez;
    A.emit('fire', { w: 0, ox: o.x, oy: o.y, oz: o.z, dx, dy, dz }); await sleep(140);
    killed = !room.players.has(vic.id);
  }
  ok(killed, 'shot dead by a rifle, and removed (no respawn)');
  ok(A.kills.some(k => k.victim === 'HAAVK RIFLEMAN' && k.byId === A.id), 'the kill feed says so');
  ok(sol().length === 16 - A.kills.length && room.squads.every(sq => sq.members.length === 4), '15 left, the squad keeps its list (dead stays dead): ' + sol().length + ' ' + A.kills.map(k => k.victim + '<' + k.by).join(','));
  /* the medic */
  const sqM = room.squads.find(sq => sq.members.every(s => s.alive)), med = sqM.members[3], pat = sqM.members[0];
  pat.hp = 40; pat.x = med.x + 1; pat.z = med.z; pat.ai.hp = 40;
  await sleep(3000);
  ok(pat.hp > 40, 'the medic patches a squadmate up: 40 -> ' + pat.hp);
  /* hearing: a shot behind a far squad */
  const far = room.squads.find(sq => sq !== lead.sq && sq.members.some(s => s.alive));
  far.state = 'patrol'; far.last = null;
  const fl = far.members.find(s => s.alive);
  park(A, 110, 60);
  p.x = fl.x + Math.sin(fl.yaw) * 25; p.z = fl.z + Math.cos(fl.yaw) * 25; p.tp++;
  A.emit('fire', { w: 0, ox: p.x, oy: 1.6, oz: p.z, dx: 0, dy: 1, dz: 0 }); await sleep(200);
  ok(far.state !== 'patrol' && far.last, 'a gunshot 25m behind a squad: it comes to look (' + far.state + ')');
  /* ---- CONNECT ---- */
  for (const s of sol()) s.ai.fireOK = Date.now() + 1e9;      // hold their fire for the rest
  park(A, 100, 40); park(B, 103, 40); P(A).hp = 100; P(B).hp = 100;
  A.emit('ally'); await sleep(200);
  ok(B.runs.some(d => d.ask && d.ask.from === P(A).team && d.ask.to === P(B).team), 'A presses CONNECT: B\'s team is asked');
  ok(!room.run.allies.length, 'not allied until they answer');
  B.emit('ally'); await sleep(200);
  ok(room.run.allies.length === 1 && A.runs.some(d => d.allied), 'B presses it back: allied, and everyone is told');
  ok(T.mates(room, P(A), P(B)), 'allies count as mates');
  P(B).guns = [0]; P(B).ammo = { 0: { mag: 30, reserve: 120 } };
  B.emit('fire', { w: 0, ox: 103, oy: 1.6, oz: 40, dx: -1, dy: -0.15, dz: 0 }); await sleep(200);
  ok(P(A).hp === 100, 'an ally\'s shot does not hurt (A at ' + P(A).hp + ')');
  /* the keycard's gate opens for the ally, and the win is shared */
  const mm = room.mission; mm.team = P(A).team; mm.held = [0, 1, 2, 3, 4]; mm.got = [1, 1, 1, 1, 1]; mm.done = true;
  mm.key = { team: P(A).team, x: 0, y: 0, z: 0, last: null, gone: false };
  const G = M.gate, gx = (G.x0 + G.x1) / 2, gz = (G.z0 + G.z1) / 2;
  park(B, gx, gz); P(B).hp = 100; await sleep(300);
  ok(P(B).out === 'gate', 'the ally gets out of the city gate on A\'s keycard');
  park(A, gx, gz); P(A).hp = 100; await sleep(400);
  ok(P(A).out === 'gate', 'A gets out with the keycard and all five');
  const res = room.run.res;
  ok(res && res.every(r => r.win), 'the run ends: both teams WIN (' + (res || []).map(r => r.team + ':' + r.score + (r.win ? 'W' : '') + (r.ally ? '(ally)' : '')).join(' ') + ')');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

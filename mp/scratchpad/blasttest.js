/* 绿洲镇 stage 3 on the real server: the blast at 15:00 and the collapse.
   Runs server.js in this process (as missiontest does), joins three
   clients and checks: the rubble is out of every test before; a minute
   out the warning goes; at 15:00 whoever is on the town over the lab dies,
   whoever is on the square's terrace and in the lower town lives; the rubble
   comes in, a box across the crater's lip keeps only its outside piece, the
   doors, the drive, the fuses and the drain are gone with the lab, the lab's
   loot is buried. Then stage 5: 哈姆克 wakes on the minaret (its foot door
   bricked up), lays his laser on someone in sight and fires; beaten, he
   falls and his key lies where he lands; without it the road gate takes
   nobody, with it the key's team goes out there (the way out, the key,
   its loot); the run ends when everyone is out or dead; the next run puts
   it all back exactly.
   node scratchpad/blasttest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') +
  '\n;module.exports.__t = { rooms, floorUnder, BLAST, HAMKE, SCORE, eliminate, bossLos };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

(async () => {
  await sleep(500);
  const code = (await (await fetch(`http://localhost:${process.env.PORT}/rooms/new?map=oasis&mode=mission`)).json()).code;
  const join = (name, tok) => new Promise(res => {
    const s = ioc(`http://localhost:${process.env.PORT}`, { auth: { room: code, tok, agent: 'aseed', name }, transports: ['websocket'] });
    s.runs = []; s.kills = []; s.last = null;
    s.on('mission', d => { s.last = d; }); s.on('run', d => s.runs.push(d)); s.on('kill', d => s.kills.push(d));
    s.on('welcome', () => res(s)); s.emit('hello', { name });
  });
  const A = await join('Alpha', 'tA'), B = await join('Bravo', 'tB'), C = await join('Charlie', 'tC');
  await sleep(300);
  const room = T.rooms.get(code), M = room.map.mission, Z = M.collapse;
  ok(!!Z && !!Z.lab && !!Z.keep && Z.tunnel.length >= 3, 'the map carries the collapse');
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the run is live');
  const rubbleIdx = room.map.boxes.map((b, i) => b.cz === 2 ? i : -1).filter(i => i >= 0);
  ok(rubbleIdx.length > 100 && rubbleIdx.every(i => room.rects[i].miny < -50), rubbleIdx.length + ' rubble cells, all out of every test before the blast');
  const n0 = room.rects.length, r0 = room.rayBoxes.length;
  /* a town-ground slab across the crater's west lip */
  const lip = room.rects.findIndex((r, i) => room.map.boxes[i] && room.map.boxes[i].mat === 'townground' && r.minx < Z.lab.x0 - 1 && r.maxx > Z.lab.x0 + 1 && r.minz > Z.lab.z0 && r.maxz < Z.lab.z1);
  ok(lip >= 0, 'a town-ground slab crosses the lip');
  const lipWas = Object.assign({}, room.rects[lip]);
  const cx = (Z.lab.x0 + Z.lab.x1) / 2, cz = (Z.lab.z0 + Z.lab.z1) / 2;
  const town = Z.keep.y;
  ok(T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20) >= town - 0.05, 'before: the town stands over the lab (' + T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20).toFixed(2) + ')');
  const pa = room.players.get(A.id), pb = room.players.get(B.id), pc = room.players.get(C.id);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; };
  /* Alpha on the town over the lab, Bravo on the square's terrace, Charlie in the lower town */
  const ax = Z.lab.x0 + 3, az = Z.lab.z1 - 3; put(pa, ax, T.floorUnder(room, ax, az, 20), az);
  const bx = (Z.keep.x0 + Z.keep.x1) / 2 - 4, bz = (Z.keep.z0 + Z.keep.z1) / 2 + 3; put(pb, bx, T.floorUnder(room, bx, bz, 30), bz);
  ok(pb.y > town + 2, 'Bravo is up on the terrace (' + pb.y.toFixed(2) + ')');
  const sp = M.spawns[2].at[0]; put(pc, sp[0], 0, sp[1]);
  /* loot: one piece carried by Charlie out of the hole, the rest still in the lab */
  room.mission.loot[0].by = pc.id;
  /* a minute out: the warning */
  room.run.end = Date.now() + T.BLAST.warnMs - 500; await sleep(300);
  ok(C.runs.some(d => d.warn), 'a minute out: the warning goes to everyone');
  /* 15:00 */
  room.run.end = Date.now() - 1; await sleep(400);
  ok(!!room.run.blast, 'at 15:00 the engine blows');
  ok(!pa.alive && A.kills.some(k => k.by === 'THE BLAST' && k.victim === pa.name), 'Alpha, on the town over the lab, dies in it');
  ok(pb.alive, 'Bravo, on the terrace, lives (the square and the minaret stand)');
  ok(pc.alive, 'Charlie, in the lower town, lives');
  ok(room.match.phase === 'live', 'the run goes on after it');
  ok(room.mission.cz === 1 && C.last && C.last.cz === 1 && C.last.blast, 'the state says the lab is gone, and the blast went');
  ok(rubbleIdx.every(i => room.rects[i].miny === 0), 'the rubble is in');
  const fc = T.floorUnder(room, cx, (Z.lab.z0 + Z.keep.z0) / 2, 20);
  ok(fc > 6.5 && fc < town, 'the crater: the heap at ' + fc.toFixed(2) + ' where the town stood at ' + town);
  ok(Math.abs(T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20) - town) > 0.25, 'where Alpha stood is heap now (' + T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20).toFixed(2) + ')');
  ok(Math.abs(T.floorUnder(room, bx, bz, 30) - pb.y) < 0.05, 'the terrace is still under Bravo');
  const L = room.rects[lip];
  ok(Math.abs(L.maxx - Z.lab.x0) < 1e-6 && L.minx === lipWas.minx && L.miny === lipWas.miny, 'the slab across the lip keeps only its outside piece');
  ok(room.rects.length > n0 && room.rayBoxes.length > r0, 'cut pieces added: ' + (room.rects.length - n0) + ' rects, ' + (room.rayBoxes.length - r0) + ' ray boxes');
  ok(room.mission.doors.every(r => r.miny < -50 || collapseOut(r)), 'the lab door and the vault went with the lab');
  function collapseOut(r){ return r.maxx <= Z.lab.x0 || r.minx >= Z.lab.x1 || r.maxz <= Z.lab.z0 || r.minz >= Z.lab.z1; }
  ok(room.mission.loot.slice(1).every(L => L.gone) && !room.mission.loot[0].gone && room.mission.loot[0].by === pc.id, 'the lab loot is buried; what Charlie carries out is still his');
  /* nothing in the lab can be used */
  const D = room.mission.drive; put(pc, D.x, D.y, D.z + 0.5); C.emit('mGrab'); await sleep(150);
  ok(!D.by, 'the drive cannot be taken');
  const F = M.fuses[2]; put(pc, F.x, F.y, F.z - 0.8); C.emit('mUse', { i: 2 }); await sleep(150);
  ok(!pc.mUse, 'a fuse cannot be switched');
  ok(!room.hamke, '哈姆克 is not in the cistern');
  /* stage 5: 哈姆克 on the minaret */
  const Mn = M.minaret, S = T.HAMKE.sn;
  ok(!!Mn && !!M.road, 'the map carries the minaret and the road gate');
  const fy = Mn.y - 20, fx = Mn.x - Mn.half + 0.2, fz = Mn.z + 1.1;
  ok(room.rects.some(r => fx > r.minx && fx < r.maxx && fz > r.minz && fz < r.maxz && r.miny <= fy + 0.5 && r.maxy >= fy + 2), 'the foot door of the minaret is bricked up');
  room.run.blast = Date.now() - S.wakeMs - 1; await sleep(300);
  const h = room.hamke;
  ok(h && h.alive && h.hamke && Math.abs(h.y - Mn.y) < 0.01 && C.last && C.last.mn === 1, '哈姆克 wakes on the balcony of the minaret (' + (h ? h.y.toFixed(1) : '-') + ')');
  ok(h && Math.abs(Math.max(Math.abs(h.x - Mn.x), Math.abs(h.z - Mn.z)) - Mn.ring) < 0.01, 'he walks the balcony path');
  ok(h && h.maxHp === Math.min(T.HAMKE.mnHp.hpCap, T.HAMKE.mnHp.hp0 + T.HAMKE.mnHp.hpPer * 2) && h.maxHp === 500, 'HP on the minaret for the two still in (500): ' + (h && h.maxHp));
  /* Charlie somewhere he can be seen from the balcony */
  let spot = null;
  for (let r = 40; r <= 80 && !spot; r += 5) for (let a = 0; a < 32 && !spot; a++){
    const x = Mn.x + Math.cos(a / 32 * 2 * Math.PI) * r, z = Mn.z + Math.sin(a / 32 * 2 * Math.PI) * r, y = T.floorUnder(room, x, z, 30);
    if (Math.abs(x) > 100 || Math.abs(z) > 70) continue;
    const L = Mn.ring, dx = x - Mn.x, dz = z - Mn.z, k = L / Math.max(Math.abs(dx), Math.abs(dz));
    if (T.bossLos(room, { x: Mn.x + dx * k, y: Mn.y + 1.45, z: Mn.z + dz * k }, { x, y, z })) spot = { x, y, z };
  }
  ok(!!spot, 'a spot in his sight: ' + (spot ? spot.x.toFixed(1) + ', ' + spot.z.toFixed(1) + ' at ' + spot.y.toFixed(1) : 'none'));
  pb.hp = 100000; pc.hp = 100000; put(pc, spot.x, spot.y, spot.z); pc.vx = pc.vz = 0;
  const shots = []; C.on('shot', d => { if (d.by === h.id) shots.push(d); });
  h.ai.fireOK = 0; h.ai.duckUntil = 0; h.ai.lookAt = 0;
  let aimed = false;
  for (let i = 0; i < 80 && !aimed; i++){ await sleep(50); aimed = !!(C.last && C.last.hk && C.last.hk.aim === pc.id); }
  ok(aimed && C.last.hk.am > S.aimMs - 400 && h.st === 0, 'he stands and lays his laser on Charlie (the state says who and how long)');
  await sleep(S.aimMs + 300);
  ok(shots.length === 1, 'one round after the aim: ' + shots.length);
  ok(pc.hp < 100000, 'it hits Charlie standing still: ' + (100000 - pc.hp) + ' damage');
  ok(h.st === 1 && !h.ai.aim, 'then he ducks behind the parapet');
  /* beaten: he falls, the key where he lands */
  h.lastHitBy = C.id; h.lastHitAt = Date.now(); const cash = pc.money;
  T.eliminate(room, h, true); await sleep(200);
  const K = room.mission.key;
  ok(!room.hamke && room.mission.mn === 2 && C.last.hamkeFell, '哈姆克 falls off the minaret');
  ok(pc.money > cash, 'Charlie is paid for him');
  ok(room.mission.beatBy === pc.team, 'the team of Charlie is marked as the one that beat him');
  ok(K && !K.team && Math.hypot(K.x - Mn.x, K.z - Mn.z) > Mn.ring + 1 && K.y < Mn.y - 15, 'his key lies where he landed (' + K.x.toFixed(1) + ', ' + K.y.toFixed(1) + ', ' + K.z.toFixed(1) + ')');
  pc.hp = 100; pb.hp = 100;
  /* the road gate: shut to Bravo without the key */
  const Rd = M.road, rx = (Rd.x0 + Rd.x1) / 2, rz = (Rd.z0 + Rd.z1) / 2;
  put(pb, rx, 0, rz); await sleep(300);
  ok(!pb.out && pb.alive, 'without the key the road gate takes nobody');
  /* Charlie takes the key: too far first, then at it */
  put(pc, K.x + 4, K.y, K.z); C.emit('mKey'); await sleep(150);
  ok(!K.team, 'the key cannot be taken from 4m');
  put(pc, K.x + 0.5, K.y, K.z); C.emit('mKey'); await sleep(150);
  ok(K.team === pc.team && C.last.k && C.last.k.t === pc.team, 'Charlie takes the key');
  put(pc, rx, 0, rz); await sleep(300);
  const RC = room.run.teams[pc.team];
  ok(pc.out === 'road' && RC && RC.key && room.mission.roadOpen, 'with it, out through the road gate (the gate opens)');
  ok(RC && RC.beat && RC.score === T.SCORE.road + T.SCORE.key + T.SCORE.hamke + T.SCORE.loot, 'scored the road, the key, beating 哈姆克 and the loot he carried: ' + (RC && RC.score));
  ok(room.match.phase === 'live', 'the run goes on while Bravo is in');
  pb.hp = 0; T.eliminate(room, pb, true); await sleep(300);
  ok(room.match.phase === 'over' && C.runs.some(d => d.end === 'all'), 'everyone out or dead: the run ends');
  /* the next run: all of it back */
  room.match.until = 0; await sleep(400);
  ok(room.match.phase === 'intermission', 'the next buy window');
  ok(room.mission.cz === 0 || !room.mission.cz, 'the lab is back');
  ok(!room.mission.mn && !room.mission.key && !room.mission.roadOpen && !room.hamke, 'no 哈姆克 on the minaret, no key, the road gate shut');
  ok(rubbleIdx.every(i => room.rects[i].miny < -50), 'the rubble is out again');
  ok(room.rects.length === n0 && room.rayBoxes.length === r0, 'the cut pieces are gone');
  const L2 = room.rects[lip]; ok(['minx', 'maxx', 'minz', 'maxz', 'miny', 'maxy'].every(k => L2[k] === lipWas[k]), 'the slab across the lip is whole again');
  ok(room.mission.doors.every(r => r.maxy > 3), 'the lab door and the vault are shut again');
  ok(T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20) >= town - 0.05, 'the town stands over the lab again');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

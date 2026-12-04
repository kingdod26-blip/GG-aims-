/* 绿洲镇 stage 3 on the real server: the blast at 15:00 and the collapse.
   Runs server.js in this process (as missiontest does), joins three
   clients and checks: the rubble is out of every test before; a minute
   out the warning goes; at 15:00 whoever is on the town over the lab dies,
   whoever is on the square's terrace and in the lower town lives; the rubble
   comes in, a box across the crater's lip keeps only its outside piece, the
   doors, the drive, the fuses and the drain are gone with the lab, the lab's
   loot is buried; the run ends BLAST.endMs later; the next run puts it all
   back exactly.
   node scratchpad/blasttest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') +
  '\n;module.exports.__t = { rooms, floorUnder, BLAST, lineClear: typeof lineClear === "function" ? lineClear : null };\n';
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
  ok(room.match.phase === 'live', 'the run goes on after it (for now, BLAST.endMs)');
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
  /* the run ends BLAST.endMs after it */
  room.run.blast = Date.now() - T.BLAST.endMs - 1; await sleep(300);
  ok(room.match.phase === 'over' && C.runs.some(d => d.end === 'blast'), 'the run ends after the blast');
  /* the next run: all of it back */
  room.match.until = 0; await sleep(400);
  ok(room.match.phase === 'intermission', 'the next buy window');
  ok(room.mission.cz === 0 || !room.mission.cz, 'the lab is back');
  ok(rubbleIdx.every(i => room.rects[i].miny < -50), 'the rubble is out again');
  ok(room.rects.length === n0 && room.rayBoxes.length === r0, 'the cut pieces are gone');
  const L2 = room.rects[lip]; ok(['minx', 'maxx', 'minz', 'maxz', 'miny', 'maxy'].every(k => L2[k] === lipWas[k]), 'the slab across the lip is whole again');
  ok(room.mission.doors.every(r => r.maxy > 3), 'the lab door and the vault are shut again');
  ok(T.floorUnder(room, Z.lab.x0 + 3, Z.lab.z1 - 3, 20) >= town - 0.05, 'the town stands over the lab again');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

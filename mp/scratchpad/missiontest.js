/* 绿洲镇's mission on the real server, end to end.
   Runs server.js in this process (so the test can reach its rooms and put
   players where it wants them), joins two socket clients, and plays the
   mission through: fuse holds (short hold refused, full hold accepted, a
   switch-off, a fourth hold after the vault is open refused), the vault
   door's collision lifting, the drive refused while the vault is shut and
   taken once it is open, dropped where its carrier dies, picked up by the
   other player, and carried into the win zone - which must end the round
   for the carrier with the other player still standing.
   node scratchpad/missiontest.js */
process.env.PORT = process.env.PORT || '8297';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') +
  '\n;module.exports.__t = { rooms, MATCH, missionNear, floorUnder, eliminate };\n';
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
    s.last = null; s.on('mission', d => { s.last = d; }); s.on('welcome', () => res(s));
    s.emit('hello', { name });
  });
  const A = await join('Alpha', 'tA'), B = await join('Bravo', 'tB'), C = await join('Charlie', 'tC');   // three, so one death does not end the round
  await sleep(300);
  const room = T.rooms.get(code); ok(!!room && room.map.id === 'oasis', 'room on oasis');
  /* skip the buy window: wait for the server to make the round live */
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'round is live');
  /* (stage 1) each team on its own spawn, facing the way it faces */
  { const SPS = room.map.mission.spawns, used = new Set();
    for (const q of [...room.players.values()].filter(q => !q.npc)){ const k = SPS.findIndex(S => S.at.some(a => Math.hypot(a[0] - q.x, a[1] - q.z) < 0.01)); if (k >= 0) used.add(k); }
    ok(SPS.length === 3 && used.size === 3, 'three teams on the three spawns: ' + [...used].map(k => SPS[k].name).join(', ')); }
  ok(!!room.mission && room.mission.fuses.join('') === '000', 'mission reset: fuses off');
  const pa = room.players.get(A.id), pb = room.players.get(B.id);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; };
  const F = room.map.mission.fuses;
  const D = room.map.mission.drive, W = room.map.mission.win, SP = room.map.spawn, TK = room.map.mission.take;
  const doors = room.mission.doors, door = doors[0];
  ok(doors.length === 2 && doors.every(r => r.maxy > 3), 'both doors (vault, lab stair) are shut');
  /* (2026-12-04) the mission is taken at the clinic: before that a fuse hold is refused */
  put(pa, F[0].x, F[0].y, F[0].z - 0.8); A.emit('mUse', { i: 0 }); await sleep(5050); A.emit('mDone', { i: 0 }); await sleep(150);
  ok(room.mission.fuses[0] === 0, 'a fuse hold before taking the mission is refused');
  put(pa, TK.x + 6, TK.y, TK.z); A.emit('mTake'); await sleep(150);
  ok(!room.mission.tk.length, 'taking it from 6m away is refused');
  for (const [S, p] of [[A, pa], [B, pb], [C, room.players.get(C.id)]]){ put(p, TK.x, TK.y, TK.z - 1.3); S.emit('mTake'); await sleep(150); }
  ok(room.mission.tk.length >= 1 && room.mission.tk.includes(pa.team || pa.id) && room.mission.tk.includes(pb.team || pb.id), 'taken at the clinic: ' + room.mission.tk.join(','));
  ok(B.last && Array.isArray(B.last.tk), 'the state carries who took it');
  /* the drive is behind the door */
  put(pa, D.x, 0, D.z + 0.9); A.emit('mGrab'); await sleep(150);
  ok(!room.mission.drive.by, 'drive refused while the vault is shut');
  /* a short hold is refused */
  put(pa, F[0].x, F[0].y, F[0].z - 0.8); A.emit('mUse', { i: 0 }); await sleep(1000); A.emit('mDone', { i: 0 }); await sleep(150);
  ok(room.mission.fuses[0] === 0, 'a 1s hold does not switch fuse 1 on');
  /* a full hold works */
  A.emit('mUse', { i: 0 }); await sleep(5050); A.emit('mDone', { i: 0 }); await sleep(150);
  ok(room.mission.fuses[0] === 1, 'a 5s hold switches fuse 1 on');
  ok(B.last && B.last.f[0] === 1 && B.last.fuse === 1, 'the other player is told');
  /* B switches it off again (3s) */
  put(pb, F[0].x, F[0].y, F[0].z - 0.8); B.emit('mUse', { i: 0 }); await sleep(3050); B.emit('mDone', { i: 0 }); await sleep(150);
  ok(room.mission.fuses[0] === 0, 'a 3s hold switches it off again');
  /* holding from too far away is refused */
  put(pa, F[1].x + 6, F[1].y, F[1].z); A.emit('mUse', { i: 1 }); await sleep(5050); A.emit('mDone', { i: 1 }); await sleep(150);
  ok(room.mission.fuses[1] === 0, 'a hold from 6m away does nothing');
  /* all three on */
  for (const i of [0, 1, 2]){ put(pa, F[i].x, F[i].y, F[i].z - 0.8); A.emit('mUse', { i }); await sleep(5050); A.emit('mDone', { i }); await sleep(150); }
  ok(room.mission.fuses.join('') === '111' && room.mission.vault, 'three fuses on: the vault opens');
  ok(doors.every(r => r.maxy < 0), 'both doors are open');
  ok(room.mission.flue.length === 1 && room.mission.flue[0].maxy > 3, 'the flue hatch stays shut with the vault open');
  put(pb, F[2].x, F[2].y, F[2].z - 0.8); B.emit('mUse', { i: 2 }); await sleep(3050); B.emit('mDone', { i: 2 }); await sleep(150);
  ok(room.mission.fuses[2] === 1, 'once open, a fuse cannot be switched off');
  /* (stage 1) the lab loot: A picks up two pieces, B one */
  const LT = room.map.mission.loot;
  ok(LT.length === 9 && room.mission.loot.every(L => !L.by && !L.gone), 'nine pieces of loot, all in place');
  put(pa, LT[0].x + 3, LT[0].y, LT[0].z); A.emit('mLoot', { i: 0 }); await sleep(150);
  ok(!room.mission.loot[0].by, 'loot from 3m away is refused');
  for (const i of [0, 3]){ put(pa, LT[i].x + 0.8, LT[i].y, LT[i].z); A.emit('mLoot', { i }); await sleep(150); }
  ok(room.mission.loot[0].by === A.id && room.mission.loot[3].by === A.id, 'Alpha carries two pieces');
  put(pb, LT[0].x + 0.8, LT[0].y, LT[0].z); B.emit('mLoot', { i: 0 }); await sleep(150);
  ok(room.mission.loot[0].by === A.id, 'a carried piece cannot be taken');
  put(pb, LT[6].x + 0.8, LT[6].y, LT[6].z); B.emit('mLoot', { i: 6 }); await sleep(150);
  ok(room.mission.loot[6].by === B.id && B.last && Array.isArray(B.last.l), 'Bravo carries one; the state carries the loot');
  /* (stage 2) the lockdown: Bravo walks into the cistern; every door shuts and 哈姆克 comes out */
  { const M = room.map.mission, h0 = () => room.hamke, at = [-18.5, 4];
    const fl = (x, z) => T.floorUnder(room, x, z, 1);
    pb.hp = 100000;                                                    // he shoots back; keep Bravo (and the loot) standing through it
    put(pb, at[0], fl(...at), at[1]); await sleep(200);
    ok(room.mission.lk === 1 && h0() && h0().alive && h0().maxHp === 500, 'into the cistern: lockdown, 哈姆克 out with 500 HP (one player down there)');
    ok(doors.every(r => r.maxy > 3) && room.mission.flue[0].maxy > 3, 'the lockdown shuts the lab door, the vault and the flue');
    ok(B.last && B.last.lk === 1 && B.last.hk && B.last.hk.id === h0().id, 'everyone is told, with 哈姆克 in the state');
    put(pa, D.x, 0, D.z + 0.9); A.emit('mGrab'); await sleep(150);
    ok(!room.mission.drive.by, 'the drive is refused during the lockdown');
    await sleep(3000);
    const C2 = M.cistern, h = h0();
    ok(h.x > C2.x0 && h.x < C2.x1 && h.z > C2.z0 && h.z < C2.z1 && h.y < 1, '哈姆克 stays in the cistern: ' + h.x.toFixed(1) + ', ' + h.z.toFixed(1));
    ok(room.smokes.length >= 2, 'the cistern fills with smoke: ' + room.smokes.length + ' clouds');
    /* through his own smoke he misses a lot (HAMKE.smokeMul): the first hit can take well over 3s */
    let hitMs = 3000; for (; pb.hp >= 100000 && hitMs < 20000; hitMs += 100) await sleep(100);
    ok(pb.hp < 100000, 'he shoots at Bravo and hits: ' + Math.round(100000 - pb.hp) + ' damage by ' + hitMs / 1000 + 's');
    /* everyone on the lower level gone: he goes back, the doors go back */
    put(pb, LT[6].x + 0.8, LT[6].y, LT[6].z); await sleep(6600);
    ok(room.mission.lk === 0 && !h0() && doors.every(r => r.maxy < 0), 'nobody left down there: 哈姆克 goes back in, the lab and vault open again');
    put(pb, at[0], fl(...at), at[1]); await sleep(200);
    ok(room.mission.lk === 1 && h0() && h0().alive, 'the next one in starts it again');
    /* beaten */
    const hk = h0(); hk.lastHitBy = B.id; hk.lastHitAt = Date.now(); const cash = pb.money;
    T.eliminate(room, hk, true); await sleep(150);
    ok(room.mission.lk === 2 && !h0() && !room.players.has(hk.id), '哈姆克 down: knocked out, off the field');
    ok(doors.every(r => r.maxy < 0) && room.mission.flue[0].maxy > 3, 'the lab door and the vault open; the flue waits for the drive');
    ok(pb.money === cash + 300 && B.last && B.last.hamkeDown === 1, 'Bravo is paid for him, everyone is told');
    put(pb, at[0] + 1, fl(at[0] + 1, at[1]), at[1]); await sleep(300);
    ok(room.mission.lk === 2 && !h0(), 'once beaten it never locks again this run');
    pb.hp = 100; put(pb, LT[6].x + 0.8, LT[6].y, LT[6].z); }
  /* the health potion at a weapon station */
  { const S0 = room.map.mission.shops[0], flasks = []; B.on('flasks', d => flasks.push(d));
    pb.money = 200; put(pb, S0.x + 5, S0.y, S0.z); B.emit('buyFlask'); await sleep(150);
    ok(!pb.flasks, 'a potion is refused away from a weapon station');
    put(pb, S0.x, S0.y, S0.z); for (let i = 0; i < 3; i++){ B.emit('buyFlask'); await sleep(120); }
    ok(pb.flasks === 2 && pb.money === 0, 'two bought at the station for $100 each, a third refused (carry 2)');
    pb.hp = 30; B.emit('drink'); await sleep(150);
    ok(pb.hp === 90 && pb.flasks === 1, 'B drinks one: 30 -> 90 (heals 60)');
    B.emit('drink'); await sleep(150);
    ok(pb.hp === 90 && pb.flasks === 1, 'a second drink straight after is refused (1.5s)');
    await sleep(1500); B.emit('drink'); await sleep(150);
    ok(pb.hp === 100 && pb.flasks === 0, 'the next tops up to full, not past it');
    ok(flasks.length >= 4 && flasks[flasks.length - 1].n === 0, 'Bravo is told each time');
    pb.hp = 100; put(pb, LT[6].x + 0.8, LT[6].y, LT[6].z); }
  /* A takes the drive */
  put(pa, D.x, 0, D.z + 0.9); A.emit('mGrab'); await sleep(150);
  ok(room.mission.drive.by === A.id, 'Alpha has the drive');
  ok(room.mission.flue[0].maxy < 0, 'taking the drive opens the flue hatch');
  /* A dies on the road: the drive drops there */
  put(pa, SP.x, 0, SP.z); T.eliminate(room, pa, true); await sleep(150);
  ok(!room.mission.drive.by && Math.abs(room.mission.drive.x - SP.x) < 0.01 && Math.abs(room.mission.drive.z - SP.z) < 0.01, 'the drive drops where Alpha fell');
  ok([0, 3].every(i => !room.mission.loot[i].by && Math.hypot(room.mission.loot[i].x - SP.x, room.mission.loot[i].z - SP.z) < 0.5), "Alpha's loot drops round where Alpha fell");
  /* B picks it up and walks into the win zone, with Alpha down - so make Alpha alive again to prove the drive wins it, not the kill */
  pa.alive = true; pa.hp = 100; put(pa, 0, 0, 80);
  put(pb, SP.x + 0.5, 0, SP.z + 0.4); B.emit('mGrab'); await sleep(150);
  ok(room.mission.drive.by === B.id, 'Bravo picks it up');
  const winsBefore = pb.wins || 0;
  /* the old road extract no longer wins */
  put(pb, 135 - 21, 0, 9 - 2); await sleep(300);
  ok((pb.wins || 0) === winsBefore && room.match.phase === 'live', 'standing on the old road extract does not win');
  /* stopped by the drain's collar, a body is 0.4 off it: that is inside the win zone */
  put(pb, (W.x0 + W.x1) / 2, 0, W.z0 + 0.35); await sleep(300);
  const rt = room.run && room.run.teams[pb.team];
  ok(pb.out === 'drain' && room.match.phase === 'over' && rt && rt.win && (pb.wins || 0) === winsBefore + 1, 'carrying it down the drain gets Bravo out with the WIN and ends the run, with Alpha still standing');
  ok(rt && rt.loot === 1 && rt.score === 300 + 200 + 40 + 150 && room.mission.loot[6].gone, "Bravo's score: drain 300 + drive 200 + one piece of loot 40 + 哈姆克 beaten in the cistern 150 = " + (rt && rt.score));
  room.match.until = 0; await sleep(200);
  ok(room.mission.fuses.join('') === '000' && !room.mission.drive.by && room.mission.drive.home && room.mission.loot.every(L => !L.by && !L.gone), 'the mission (loot too) resets for the next run');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  A.close(); B.close(); C.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

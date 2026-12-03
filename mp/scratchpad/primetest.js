/* The tunnel's last 5 minutes and TxF in his prime at 15:00 (Jack,
   2026-12-03), on the real server. Three solos, three teams.
   - the tunnel's gate is down (a wall) and refuses you until 5:00 is left,
     then opens, takes one team, and shuts;
   - the hall fight still on at 15:00: the shutters go up and that TxF is
     in his prime (2000 HP), hunting outside the hall with the laser; the
     run goes on; beaten, he drops nothing;
   - beaten in the hall before 15:00: he comes back in his prime anyway.
   node scratchpad/primetest.js */
process.env.PORT = process.env.PORT || '8297';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, eliminate, lockStart, RUN };\n';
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
    s.runs = []; s.ms = []; s.beams = 0; s.on('run', d => s.runs.push(d)); s.on('mission', d => s.ms.push(d)); s.on('lasers', l => { if (l.length) s.beams++; }); s.on('welcome', d => { s.w = d; res(s); }); });
  const A = await join('A'), B = await join('B'), C = await join('C');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id), M = room.map.mission, R = () => room.run;
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the run is live');
  const hold = () => { for (const q of room.players.values()) if (q.npc) q.ai.fireOK = Date.now() + 1e9; };
  hold();
  const put = (s, x, z, y) => { const p = P(s); p.x = x; p.z = z; p.y = y || 0; p.hp = 100000; p.tp++; p.moveAt = 0; };
  /* ---- the tunnel ---- */
  const D = M.tunnel.door, Z = M.tunnel, zx = (Z.x0 + Z.x1) / 2, zz = (Z.z0 + Z.z1) / 2;
  ok(R().shutRect && room.rects.includes(R().shutRect) && room.rayBoxes.includes(R().shutRect), 'start: the tunnel gate is down (blocks bodies and shots)');
  put(A, zx, zz); await sleep(300);
  ok(!P(A).out && A.runs.some(d => d.nag === 'tunnel' && !d.topen), 'in the tunnel before 5:00 left: refused, "opens at 5:00"');
  put(A, 0, 100);
  R().end = Date.now() + T.RUN.tunnelMs - 500; await sleep(300);
  ok(R().tunnelOpen && !R().shutRect && A.runs.some(d => d.tunnelOpen), '5:00 left: the gate goes up and everyone is told');
  put(A, zx, zz); await sleep(300);
  ok(P(A).out === 'tunnel', 'A gets out by the tunnel');
  await sleep(200);
  ok(R().tunnelShut && R().shutRect && room.rects.includes(R().shutRect), 'A\'s team all out: the gate shuts again');
  put(B, zx, zz); await sleep(300);
  ok(!P(B).out, 'B cannot use it after');
  /* ---- the hall fight still on at 15:00 ---- */
  room.mission.done = true;
  const H = M.hall;
  put(B, 60, 30); put(C, -60, 60);                      // B in the hall, C out on the site
  T.lockStart(room, Date.now()); hold();
  ok(room.mission.lock && room.boss && !room.boss.prime, 'the hall is locked and TxF is up (the hall boss)');
  await sleep(500);
  R().end = Date.now() - 1; await sleep(300);
  const b = room.boss;
  ok(R().prime && b && b.prime && b.hp === 2000 && b.maxHp === 2000, 'at 15:00 the same TxF is in his prime: 2000 HP');
  ok(room.mission.lock && room.mission.lock.open, 'the shutters are going up');
  ok(B.runs.some(d => d.wake && d.prime), 'everyone is told');
  ok(room.match.phase === 'live' && !P(B).out && P(B).alive, 'the run goes on (no instant kill)');
  put(B, 0, 100);                                        // only C and B are outside the hall now
  const c0 = P(C).hp; let hunted = false;
  for (let k = 0; k < 60 && !hunted; k++){ const p = P(C); p.y = 0; await sleep(200); hunted = p.hp < c0 || Math.hypot(b.x - p.x, b.z - p.z) < 25 && (b.x < H.x0 || b.z > H.z1); }
  ok(hunted, 'he comes out of the hall after C, on the open site (' + b.x.toFixed(0) + ',' + b.z.toFixed(0) + ', C took ' + (c0 - P(C).hp) + ')');
  let lased = false;
  for (let k = 0; k < 40 && !lased; k++){ await sleep(200); lased = C.beams > 0; }
  ok(lased, 'his V laser is back');
  b.hp = 1; T.eliminate(room, b, false); await sleep(200);
  ok(!room.boss && A.ms.some(d => d.primeDown), 'beaten in his prime: he is gone');
  ok(!room.mission.key, 'and he drops nothing');
  /* ---- second run: beaten in the hall first, he comes back ---- */
  for (const s of [B, C]) { const p = P(s); p.hp = 0; T.eliminate(room, p, true); }
  for (let i = 0; i < 100 && !(room.match.phase === 'live' && room.run && !room.run.prime && room.run.end); i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live' && !R().prime, 'next run');
  hold();
  put(A, 60, 30); room.mission.done = true; T.lockStart(room, Date.now()); hold();
  await sleep(200); const b1 = room.boss; b1.hp = 1; T.eliminate(room, b1, false); await sleep(200);
  ok(!room.boss && room.mission.key, 'TxF beaten in the hall: keycard on the floor');
  R().end = Date.now() - 1; await sleep(300);
  ok(room.boss && room.boss.prime && room.boss.hp === 2000, 'at 15:00 he comes back in his prime anyway');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

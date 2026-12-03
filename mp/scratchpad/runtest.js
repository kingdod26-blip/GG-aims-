/* Mission mode's RUN on the real server (Jack, 2026-12-03): three teams of
   one or two, a solo start, team spawns, the data run's copy locking the
   hall and releasing TxF, the boss fighting, his keycard, the city gate and
   the one-team exit tunnel, scores, and the 15-minute end.
   node scratchpad/runtest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, DATA, BOSS, RUN, eliminate };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
T.DATA.dlMs = 600; T.DATA.copyMs = 400; T.BOSS.riseMs = 600; T.BOSS.openMs = 600;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
(async () => {
  await sleep(500);
  const code = (await (await fetch(URL + '/rooms/new?map=works&mode=mission')).json()).code;
  const join = (name, party) => new Promise(res => { const s = ioc(URL, { auth: { room: code, tok: name, agent: 'aseed', party }, transports: ['websocket'] });
    s.runs = []; s.last = null; s.on('mission', d => { s.last = d; }); s.on('run', d => s.runs.push(d));
    s.on('welcome', d => { s.w = d; res(s); }); s.on('full', () => { s.full = true; res(s); }); });
  /* one player is enough to start */
  const A = await join('A');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id), M = room.map.mission;
  ok(room.match.phase === 'intermission', 'one player: the run starts (prep) with nobody else - ' + room.match.phase);
  /* teams: each solo its own team up to three, then seats on solo teams, then full */
  const B = await join('B'), C = await join('C'), D = await join('D'), E = await join('E'), F = await join('F'), G = await join('G');
  await sleep(300);
  ok([A, B, C, D, E, F].map(s => s.w && s.w.team).join() === 't1,t2,t3,t1,t2,t3', 'teams: ' + [A, B, C, D, E, F].map(s => s.w && s.w.team).join());
  ok(G.full === true, 'a seventh is turned away (three teams of two)');
  for (const s of [D, E, F, G]) s.close();
  await sleep(300);
  /* the run goes live; each team at its own spawn */
  room.match.until = 0; await sleep(200);
  ok(room.match.phase === 'live' && room.run.end > Date.now() + 14 * 60000, 'live, with 15 minutes on the clock');
  const sp = s => M.spawns.findIndex(S => S.at.some(a => Math.hypot(a[0] - P(s).x, a[1] - P(s).z) < 0.1));
  ok(sp(A) === 0 && sp(B) === 1 && sp(C) === 2, 'spawns: t1 main gate, t2 service gate, t3 behind the tower (' + [sp(A), sp(B), sp(C)].join() + ')');
  const put = (s, q, dz, dx) => { const p = P(s); p.x = q.x + (dx || 0); p.y = q.y || 0; p.z = q.z + (dz || 0); };
  /* the gate without the keycard does nothing */
  put(B, M.gate, 0, 0); P(B).x = (M.gate.x0 + M.gate.x1) / 2; P(B).z = (M.gate.z0 + M.gate.z1) / 2; await sleep(150);
  ok(!P(B).out && P(B).alive, 'the city gate is shut to a team with no keycard');
  put(B, { x: 0, y: 0, z: 30 });
  /* A takes and finishes the data run */
  put(A, M.start, 0.8); A.emit('dTake'); await sleep(120);
  for (let i = 0; i < M.sites.length; i++) {
    const s = M.sites[i]; put(A, s);
    if (s.kind === 'grab') { A.emit('dGrab', { i }); await sleep(100); }
    else { A.emit('dUse', { i }); await sleep(800); }
  }
  ok(room.mission.held.length === 5, 'A has all five: ' + room.mission.held.length);
  /* C stands in the north doorway when the copy finishes; B inside the hall */
  const nd = M.doors.find(d => d.side === 'N');
  P(C).x = (nd.x0 + nd.x1) / 2; P(C).z = (nd.z0 + nd.z1) / 2; P(C).y = 0;
  put(B, { x: 30, y: 0, z: 20 });
  put(A, M.start, 0.8); A.emit('dUse', { i: -2 }); await sleep(700);
  const L = room.mission.lock;
  ok(!!L && L.rects.length === 4 && L.covers.length > 0, 'the copy locks the hall: 4 shutters, ' + (L ? L.covers.length : 0) + ' rooflight covers');
  ok(!P(C).alive, 'C, in a doorway as it slammed, is crushed');
  const boss = room.boss;
  ok(!!boss && boss.maxHp === 600 && boss.agent === 'txf', 'TxF rises: ' + (boss && boss.maxHp) + ' HP for 2 inside (500 + 100)');
  const shutRay = room.rayBoxes.includes(L.rects[0]) && room.rects.includes(L.rects[0]);
  ok(shutRay, 'the shutters stop bodies and shots');
  /* he fights: B close to him loses health */
  await sleep(700);                                   // risen
  put(B, { x: boss.x + 2, y: 0, z: boss.z }); P(B).y = boss.y; const hp0 = P(B).hp;
  await sleep(2500);
  ok(P(B).hp < hp0 || !P(B).alive, 'TxF hurts whoever is near (B ' + hp0 + ' -> ' + P(B).hp + ')');
  /* his weapon goes by his HP */
  boss.hp = boss.maxHp * 0.5; await sleep(150);
  ok(boss.ai.w === 'mg', 'at half HP he takes the minigun');
  boss.hp = boss.maxHp * 0.2; await sleep(150);
  ok(boss.ai.w === 'inf', 'at a fifth, under 3 inside: INFERNO');
  /* three inside: the missile launcher - a 3s charge, then TxF's missile */
  const D2 = await join('D2'); await sleep(200);
  P(D2).alive = true; P(D2).hp = 100; put(D2, { x: 40, y: 0, z: -20 });
  if (!P(C).alive) { P(C).alive = true; P(C).hp = 100; } put(C, { x: 70, y: 0, z: 20 });
  if (!P(B).alive) { P(B).alive = true; P(B).hp = 100; }
  for (const s of [B, C, D2]) P(s).y = 0;
  boss.ai.mslAt = 0; T.BOSS.msl.chargeMs = 400; await sleep(150);
  ok(boss.ai.w === 'msl' && boss.ai.fireAt > 0, 'three inside at a fifth: the launcher, charging');
  await sleep(500);
  ok(room.txfMissiles.some(x => x.by === boss.id) || boss.ai.mslAt > Date.now(), 'the charge ends in a missile');
  D2.close(); await sleep(150);
  /* beaten: the keycard falls, the shutters go up */
  T.eliminate(room, boss, true); await sleep(100);
  ok(!room.boss && !room.players.has(boss.id) && room.mission.key && !room.mission.key.team, 'TxF down: gone from the room, the keycard on the floor');
  await sleep(800);
  ok(!room.mission.lock && !room.rects.includes(L.rects[0]), 'the shutters are up again');
  /* B (another team) takes the keycard and leaves by the city gate */
  if (!P(B).alive) { P(B).alive = true; P(B).hp = 100; }
  put(B, room.mission.key, 0.4); B.emit('dGrab', { i: -3 }); await sleep(120);
  ok(room.mission.key.team === 't2', 'B (team t2) has the keycard');
  P(B).x = (M.gate.x0 + M.gate.x1) / 2; P(B).z = (M.gate.z0 + M.gate.z1) / 2; P(B).y = 0; await sleep(150);
  ok(P(B).out === 'gate' && room.run.teams.t2 && room.run.teams.t2.score === 300 && !room.run.teams.t2.win, 'B out through the city gate: keycard, no data = 300, not a win');
  /* A (the data) takes the tunnel; C's team cannot follow */
  const TZ = M.tunnel;
  ok(!room.run.tunnelOpen && room.rects.includes(room.run.shutRect), 'before 5:00 left: the tunnel gate is down');
  room.run.end = Date.now() + T.RUN.tunnelMs - 500; await sleep(150);
  ok(room.run.tunnelOpen && !room.rects.includes(room.run.shutRect), 'at 5:00 left: the tunnel gate opens');
  room.run.end = Date.now() + 10 * 60000;
  P(A).x = (TZ.x0 + TZ.x1) / 2; P(A).z = (TZ.z0 + TZ.z1) / 2; P(A).y = 0; await sleep(150);
  ok(P(A).out === 'tunnel' && room.run.teams.t1.score === 100 + 5 * 40, 'A out through the tunnel with five data = ' + (room.run.teams.t1 && room.run.teams.t1.score));
  ok(room.run.tunnelShut && room.rects.includes(room.run.shutRect), 'A\'s team has nobody left inside: the tunnel gate drops');
  /* everyone out or down: the results */
  await sleep(200);
  ok(room.match.phase === 'over' && room.run.res && room.run.res[0].team === 't1', 'everyone out or down: results, t1 first (' + (room.run.res || []).map(r => r.team + ' ' + r.score).join(', ') + ')');
  ok(A.runs.some(r => r.res), 'the clients are sent the results');
  /* the next run, and time running out */
  room.match.until = 0; await sleep(150);
  ok(room.match.phase === 'intermission' && !room.run.tunnelShut && !room.run.tunnelOpen && room.rects.includes(room.run.shutRect), 'a new run: prep, the tunnel gate down again until 5:00');
  room.match.until = 0; await sleep(150);
  room.run.end = Date.now(); await sleep(150);
  const bs = [...room.players.values()].find(p => p.boss && !p.npc);
  ok(room.match.phase === 'live' && room.run.prime && bs && bs.prime && bs.hp === T.BOSS.prime.hp && A.runs.some(r => r.prime), 'at 15:00 TxF comes out in his prime (2000 HP), the run goes on');
  for (const s of [A, B, C]) s.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

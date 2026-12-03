/* The Power Station's data run (mission mode, stage 2) on the real server.
   Five solos make three teams (t1 A+C, t2 B+D, t3 E). Plays it through:
   nothing before the mission is taken; A takes it and no one else can;
   another team cannot collect; grabs; a download paused and resumed by a
   teammate; one holder a site; the team wiped -> the data drops; another
   team picks it up and takes over; the last download; the copy locks the
   hall and releases TxF (runtest.js plays the rest). The holds are
   shortened for the test.
   node scratchpad/datatest.js */
process.env.PORT = process.env.PORT || '8299';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, DATA, eliminate };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
T.DATA.dlMs = 2000; T.DATA.copyMs = 1000;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
(async () => {
  await sleep(500);
  const code = (await (await fetch(URL + '/rooms/new?map=works&mode=mission')).json()).code;
  const join = (name) => new Promise(res => { const s = ioc(URL, { auth: { room: code, tok: name, agent: 'aseed' }, transports: ['websocket'] });
    s.last = null; s.on('mission', d => { s.last = d; }); s.on('welcome', d => { s.w = d; res(s); }); });
  /* join order A, B, E, C, D: three teams first, then C and D take the seats beside A and B */
  const A = await join('A'), B = await join('B'), E = await join('E'), C = await join('C'), D = await join('D');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id), M = room.map.mission;
  ok([A, B, C, D, E].map(s => s.w.team).join() === 't1,t2,t1,t2,t3', 'teams: ' + [A, B, C, D, E].map(s => s.w.team).join());
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live' && room.mission && room.mission.type === 'data' && !room.mission.team, 'live: the data run is open, nobody has it');
  const put = (s, q, dz) => { const p = P(s); p.x = q.x; p.y = q.y; p.z = q.z + (dz || 0); };
  const site = id => M.sites.findIndex(s => s.id === id);
  /* nothing can be collected before the mission is taken */
  put(A, M.sites[site('boiler')]); A.emit('dGrab', { i: site('boiler') }); await sleep(150);
  ok(!room.mission.got[site('boiler')], 'a grab before the mission is taken does nothing');
  /* A takes it at the control room; B cannot */
  put(A, M.start, 0.8); A.emit('dTake'); await sleep(150);
  ok(room.mission.team === 't1' && B.last && B.last.took === 't1', 'A takes the mission for team t1, and everyone is told');
  put(B, M.start, -0.8); B.emit('dTake'); await sleep(150);
  ok(room.mission.team === 't1', 'B cannot take it while t1 has it');
  put(B, M.sites[site('hall')]); B.emit('dGrab', { i: site('hall') }); await sleep(150);
  ok(!room.mission.got[site('hall')], 'another team cannot collect');
  put(B, { x: 0, y: 0, z: 100 });
  /* grabs */
  for (const id of ['boiler', 'hall', 'kiosk']){ put(A, M.sites[site(id)]); A.emit('dGrab', { i: site(id) }); await sleep(150); }
  ok(room.mission.held.length === 3, 'three quick grabs: ' + room.mission.held.length + '/5');
  put(A, M.sites[site('boiler')], 6); A.emit('dGrab', { i: site('boiler') }); await sleep(100);
  /* a download: A holds 1s and lets go, C (same team) finishes it */
  const off = site('office');
  put(A, M.sites[off]); A.emit('dUse', { i: off }); await sleep(1000); A.emit('dStop'); await sleep(150);
  ok(room.mission.prog[off] >= 900 && !room.mission.got[off], 'let go after 1s: the download keeps ' + room.mission.prog[off] + 'ms');
  put(C, M.sites[off], 0.3); A.emit('dUse', { i: off }); await sleep(100); C.emit('dUse', { i: off }); await sleep(100);
  ok(!P(C).dUse, 'one holder at a time at each place');
  A.emit('dStop'); await sleep(100); C.emit('dUse', { i: off }); await sleep(1300);
  ok(room.mission.got[off] === 1 && room.mission.held.length === 4, 'the teammate finishes it: 4/5');
  /* walking off ends a hold */
  const tw = site('tower');
  put(A, M.sites[tw]); A.emit('dUse', { i: tw }); await sleep(400); put(A, M.sites[tw], 8); await sleep(200);
  ok(!P(A).dUse && room.mission.prog[tw] > 0 && !room.mission.got[tw], 'walking off pauses it (' + room.mission.prog[tw] + 'ms kept)');
  /* t1 is wiped: the data drops where the last of them was */
  put(C, { x: 10, y: 0, z: 60 });
  T.eliminate(room, P(A), true); await sleep(150);
  ok(room.mission.team === 't1' && !room.mission.drop, 'one of t1 down: t1 still holds the data');
  T.eliminate(room, P(C), true); await sleep(200);
  ok(!room.mission.team && room.mission.drop && Math.abs(room.mission.drop.x - 10) < 0.5 && Math.abs(room.mission.drop.z - 60) < 0.5, 'both down: the data drops where C fell');
  ok(room.match.phase === 'live', 'the round goes on: two teams still stand');
  /* B (t2) picks it up and takes over */
  put(B, room.mission.drop, 0.5); B.emit('dGrab', { i: -1 }); await sleep(150);
  ok(room.mission.team === 't2' && room.mission.held.length === 4 && !room.mission.drop, 'B picks up the data: t2 has the mission, with all 4 pieces');
  /* the copy is refused before all five */
  put(B, M.start, 0.8); B.emit('dUse', { i: -2 }); await sleep(150);
  ok(!P(B).dUse, 'the copy is refused with 4/5');
  put(B, M.sites[tw]); B.emit('dUse', { i: tw }); await sleep(2000);
  ok(room.mission.got[tw] === 1 && room.mission.held.length === 5, 'B finishes the tower download (it kept A\'s progress): 5/5');
  put(B, M.start, 0.8); B.emit('dUse', { i: -2 }); await sleep(1400);
  ok(room.mission.done && room.mission.lock && room.boss && room.match.phase === 'live', 'the copy (stage 4) locks the hall and releases TxF; the run goes on');
  for (const s of [A, B, C, D, E]) s.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

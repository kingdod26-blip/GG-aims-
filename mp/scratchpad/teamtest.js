/* Mission mode's teams (2026-12-03), on the real server: a duel room has no
   mission; a mission room pairs solo players (always two teams), keeps a
   party together, takes 8, protects teammates, and gives a round to the
   whole team. node scratchpad/teamtest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') +
  '\n;module.exports.__t = { rooms, mates, txfHurt, eliminate, capOf };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
const newRoom = async q => (await (await fetch(URL + '/rooms/new?' + q)).json()).code;
const join = (code, name, extra) => new Promise(res => {
  const s = ioc(URL, { auth: Object.assign({ room: code, tok: name, agent: 'aseed' }, extra || {}), transports: ['websocket'] });
  s.on('welcome', d => { s.w = d; res(s); });
});
(async () => {
  await sleep(500);
  /* a duel room on 绿洲镇: no mission */
  const dc = await newRoom('map=oasis');
  const d1 = await join(dc, 'D1'), d2 = await join(dc, 'D2'); await sleep(300);
  const dr = T.rooms.get(dc);
  ok(dr.mode === 'duel' && d1.w.mode === 'duel', 'a room made without a mode is a duel');
  for (let i = 0; i < 80 && dr.match.phase !== 'live'; i++){ dr.match.until = 0; await sleep(100); }
  ok(dr.match.phase === 'live' && dr.mission === null, 'a live duel on 绿洲镇 has no mission');
  ok(T.capOf(dr) === 5, 'a duel room holds 5');
  d1.close(); d2.close();

  /* a mission room: three solos */
  const mc = await newRoom('map=oasis&mode=mission');
  const a = await join(mc, 'A'), b = await join(mc, 'B'), c = await join(mc, 'C'); await sleep(300);
  const mr = T.rooms.get(mc), P = id => mr.players.get(id);
  ok(mr.mode === 'mission' && a.w.mode === 'mission' && T.capOf(mr) === 8 && a.w.maxPlayers === 8, 'a mission room holds 8 and says so');
  ok(a.w.team === 't1' && b.w.team === 't2' && c.w.team === 't1', 'solos: first two on different teams, the third pairs with the first (' + [a.w.team, b.w.team, c.w.team] + ')');
  ok(T.mates(mr, P(a.id), P(c.id)) && !T.mates(mr, P(a.id), P(b.id)), 'mates() knows who is on whose team');
  for (let i = 0; i < 80 && mr.match.phase !== 'live'; i++){ mr.match.until = 0; await sleep(100); }
  ok(mr.match.phase === 'live' && !!mr.mission, 'a live mission room runs the mission');
  const pa = P(a.id), pb = P(b.id), pc = P(c.id);
  T.txfHurt(mr, pc, 40, pa, pa, false);
  ok(pc.hp === 100, 'a teammate\'s damage does nothing');
  T.txfHurt(mr, pb, 40, pa, pa, false);
  ok(pb.hp === 60, 'an enemy\'s damage lands');
  /* A goes down: team t1 still has C, so the round goes on */
  T.eliminate(mr, pa, true); await sleep(250);
  ok(mr.match.phase === 'live', 'one of a team down: the round goes on while the teammate stands');
  /* B goes down: team t1 (C, and A who is down) takes it */
  T.eliminate(mr, pb, true); await sleep(250);
  ok(mr.match.roundWinner && (pa.wins || 0) === 1 && (pc.wins || 0) === 1 && (pb.wins || 0) === 0, 'the last team standing wins the round, both of them');
  a.close(); b.close(); c.close();

  /* a party keeps together, and a lone player does not take its seat */
  const pc2 = await newRoom('map=works&mode=mission');
  const x1 = await join(pc2, 'X1', { party: 'QWERT' }), s1 = await join(pc2, 'S1'), x2 = await join(pc2, 'X2', { party: 'QWERT' });
  ok(x1.w.team === x2.w.team && s1.w.team !== x1.w.team, 'a party is one team; the solo gets its own (' + [x1.w.team, s1.w.team, x2.w.team] + ')');
  const s2 = await join(pc2, 'S2');
  ok(s2.w.team === s1.w.team, 'the next solo pairs with the lone one');
  x1.close(); s1.close(); x2.close(); s2.close();

  /* quick play keeps to the mode */
  const q1 = await join(null, 'Q1', { mode: 'mission' }); await sleep(100);
  const q2 = await join(null, 'Q2', { mode: 'duel' }); await sleep(100);
  ok(q1.w.mode === 'mission' && q2.w.mode === 'duel' && q1.w.room !== q2.w.room, 'quick play puts you in a room of the mode you picked');
  q1.close(); q2.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

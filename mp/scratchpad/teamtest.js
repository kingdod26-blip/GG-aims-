/* Mission mode's teams (2026-12-03), on the real server: a duel room has no
   mission; a mission room has three teams at most of one or two (each solo
   a team of their own while there is room, then a solo's spare seat), keeps
   a party together, takes 6, protects teammates, and runs until everyone
   is out or down (Jack, 2026-12-03: no waiting for opponents).
   node scratchpad/teamtest.js */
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

  /* a mission room: four solos */
  const mc = await newRoom('map=oasis&mode=mission');
  const a = await join(mc, 'A'), b = await join(mc, 'B'), c = await join(mc, 'C'), d = await join(mc, 'D'); await sleep(300);
  const mr = T.rooms.get(mc), P = id => mr.players.get(id);
  ok(mr.mode === 'mission' && a.w.mode === 'mission' && T.capOf(mr) === 6 && a.w.maxPlayers === 6, 'a mission room holds 6 and says so');
  ok([a, b, c, d].map(s => s.w.team).join() === 't1,t2,t3,t1', 'solos: a team each up to three, the fourth takes a seat (' + [a, b, c, d].map(s => s.w.team) + ')');
  ok(T.mates(mr, P(a.id), P(d.id)) && !T.mates(mr, P(a.id), P(b.id)), 'mates() knows who is on whose team');
  for (let i = 0; i < 80 && mr.match.phase !== 'live'; i++){ mr.match.until = 0; await sleep(100); }
  ok(mr.match.phase === 'live' && !!mr.mission, 'a live mission room runs the mission');
  const pa = P(a.id), pb = P(b.id), pc = P(c.id), pd = P(d.id);
  T.txfHurt(mr, pd, 40, pa, pa, false);
  ok(pd.hp === 100, 'a teammate\'s damage does nothing');
  T.txfHurt(mr, pb, 40, pa, pa, false);
  ok(pb.hp === 60, 'an enemy\'s damage lands');
  /* one team left standing does not end it: the run goes on until everyone is out or down */
  T.eliminate(mr, pb, true); T.eliminate(mr, pc, true); await sleep(250);
  ok(mr.match.phase === 'live', 'one team left standing: the run goes on');
  T.eliminate(mr, pa, true); T.eliminate(mr, pd, true); await sleep(250);
  ok(mr.match.phase === 'over', 'everyone down: the run ends');
  a.close(); b.close(); c.close(); d.close();

  /* a party keeps together, and a lone player does not take its seat */
  const pc2 = await newRoom('map=works&mode=mission');
  const x1 = await join(pc2, 'X1', { party: 'QWERT' }), s1 = await join(pc2, 'S1'), x2 = await join(pc2, 'X2', { party: 'QWERT' });
  ok(x1.w.team === x2.w.team && s1.w.team !== x1.w.team, 'a party is one team; the solo gets its own (' + [x1.w.team, s1.w.team, x2.w.team] + ')');
  const s2 = await join(pc2, 'S2'), s3 = await join(pc2, 'S3');
  ok(s2.w.team !== s1.w.team && s2.w.team !== x1.w.team && s3.w.team === s1.w.team, 'the next solo gets the third team, the one after a solo\'s seat (' + [s2.w.team, s3.w.team] + ')');
  x1.close(); s1.close(); x2.close(); s2.close(); s3.close();

  /* quick play keeps to the mode */
  const q1 = await join(null, 'Q1', { mode: 'mission' }); await sleep(100);
  const q2 = await join(null, 'Q2', { mode: 'duel' }); await sleep(100);
  ok(q1.w.mode === 'mission' && q2.w.mode === 'duel' && q1.w.room !== q2.w.room, 'quick play puts you in a room of the mode you picked');
  q1.close(); q2.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

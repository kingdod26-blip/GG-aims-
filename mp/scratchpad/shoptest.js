/* Weapon stations in mission mode (2026-12-04): a run starts on $200; on a
   map with stations you buy only standing at one, live or not; a soldier
   pays its killer $100, TxF $300; a duel room still shuts the shop mid-round.
   node scratchpad/shoptest.js */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, eliminate, hitBy, LOOT, PRICES };\n';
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
    s.loot = []; s.on('loot', d => s.loot.push(d)); s.on('bought', d => { s.bought = d; }); s.on('welcome', d => { s.w = d; res(s); }); });
  const A = await join('A'), B = await join('B');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id), M = room.map.mission;
  ok(M.shops && M.shops.length === 3, 'the Power Station has 3 weapon stations');
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the run is live');
  ok(P(A).money === 200 && P(B).money === 200, 'every run starts on $200');
  const put = (s, x, z) => { const p = P(s); p.x = x; p.y = 0; p.z = z; };
  /* away from a station: refused */
  put(A, 0, 70); A.emit('buy', { slot: 3 }); await sleep(150);
  ok(!P(A).guns.includes(3) && P(A).money === 200, 'buying away from a station is refused');
  /* at a station, during the live run: bought */
  const S = M.shops[0]; put(A, S.x, S.z); A.emit('buy', { slot: 0 }); await sleep(150);
  ok(P(A).guns.includes(0) && P(A).money === 200 - T.PRICES[0], 'at a station, mid-run: bought the rifle ($' + P(A).money + ' left)');
  /* too expensive */
  A.emit('buy', { slot: 1 }); await sleep(150);
  ok(!P(A).guns.includes(1), 'cannot buy what you cannot afford');
  /* the other two stations work too */
  for (const k of [1, 2]){ const Q = M.shops[k]; put(B, Q.x, Q.z); const want = k === 1 ? 3 : 2; P(B).money = 200; B.emit('buy', { slot: want }); await sleep(150);
    ok(P(B).guns.includes(want), 'station ' + (k + 1) + ' (' + Q.name + ') sells'); }
  /* loot: a soldier pays its killer */
  const sol = [...room.players.values()].find(q => q.npc);
  ok(!!sol, 'Haavk soldiers are out');
  if (sol){ const m0 = P(A).money; T.hitBy(sol, A.id); T.eliminate(room, sol, false); await sleep(150);
    ok(P(A).money === m0 + T.LOOT.soldier && A.loot.length === 1, 'a soldier pays $' + T.LOOT.soldier + ' to its killer'); }
  /* a boss: fake one */
  const boss = { id: 'boss:test', boss: true, prime: true, alive: true, hp: 10, x: 0, z: 0 };
  room.players.set(boss.id, boss); room.boss = boss;
  { const m0 = P(B).money; T.hitBy(boss, B.id); T.eliminate(room, boss, false); await sleep(150);
    ok(P(B).money === m0 + T.LOOT.boss, 'TxF pays $' + T.LOOT.boss + ' to whoever downed him'); }
  /* no credit without a hit */
  const sol2 = [...room.players.values()].find(q => q.npc && q.alive);
  if (sol2){ const ma = P(A).money, mb = P(B).money; sol2.lastHitBy = null; T.eliminate(room, sol2, false); await sleep(100);
    ok(P(A).money === ma && P(B).money === mb, 'a soldier nobody hit pays nobody'); }
  A.close(); B.close();
  /* a duel room: still shut mid-round, wherever you stand */
  const dcode = (await (await fetch(URL + '/rooms/new?map=works')).json()).code;
  const dj = (name) => new Promise(res => { const s = ioc(URL, { auth: { room: dcode, tok: name, agent: 'aseed' }, transports: ['websocket'] }); s.on('welcome', d => res(s)); });
  const X = await dj('X'), Y = await dj('Y'); await sleep(300);
  const droom = T.rooms.get(dcode);
  for (let i = 0; i < 80 && droom.match.phase !== 'live'; i++){ droom.match.until = 0; await sleep(100); }
  const px = droom.players.get(X.id); px.money = 500; X.emit('buy', { slot: 0 }); await sleep(150);
  ok(droom.match.phase === 'live' && !px.guns.includes(0), 'a duel round: the shop stays shut');
  X.close(); Y.close();
  /* 绿洲镇: two stations, the same rule */
  const ocode = (await (await fetch(URL + '/rooms/new?map=oasis&mode=mission')).json()).code;
  const oj = (name) => new Promise(res => { const s = ioc(URL, { auth: { room: ocode, tok: name, agent: 'aseed' }, transports: ['websocket'] }); s.on('welcome', d => res(s)); });
  const O1 = await oj('O1'), O2 = await oj('O2'); await sleep(300);
  const oroom = T.rooms.get(ocode), OM = oroom.map.mission;
  ok(OM.shops && OM.shops.length === 3, '绿洲镇 has 3 weapon stations');
  for (let i = 0; i < 80 && oroom.match.phase !== 'live'; i++){ oroom.match.until = 0; await sleep(100); }
  const op = oroom.players.get(O1.id);
  op.x = 0; op.z = 0; op.y = 0; O1.emit('buy', { slot: 3 }); await sleep(150);
  ok(!op.guns.includes(3), '绿洲镇: refused away from a station');
  for (const [k, slot] of [[0, 3], [1, 2]]){ const Q = OM.shops[k]; op.x = Q.x; op.z = Q.z; op.y = Q.y; op.money = 200; O1.emit('buy', { slot }); await sleep(150);
    ok(op.guns.includes(slot), '绿洲镇 station ' + Q.name + ' sells'); }
  { const Q = OM.shops[2]; op.guns = []; op.money = 200;
    op.x = Q.x; op.z = Q.z; op.y = 0; O1.emit('buy', { slot: 3 }); await sleep(150);
    ok(Q.y > 10 && !op.guns.includes(3), '绿洲镇 THE SOUK: refused from the ground under it');
    op.y = Q.y; O1.emit('buy', { slot: 3 }); await sleep(150);
    ok(op.guns.includes(3), '绿洲镇 station ' + Q.name + ' sells on the town level'); }
  O1.close(); O2.close();
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();

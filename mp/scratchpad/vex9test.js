/* The VEX-9 (2026-12-05): slot 6, bought like any main, 18 a hit at ~920 rpm;
   the rifle hits for 25. Server in-process, as shoptest.js.
   node scratchpad/vex9test.js */
process.env.PORT = process.env.PORT || '8297';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, PRICES, GUNS, MAIN_SLOTS };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
(async () => {
  await sleep(500);
  ok(T.GUNS[6] && T.GUNS[6].name === 'VEX-9' && T.GUNS[6].dmg === 18 && T.GUNS[6].fireRate === 65, 'GUNS[6] is the VEX-9: 18 a hit, 65ms');
  ok(T.GUNS[0].dmg === 25, 'the rifle hits for 25');
  ok(T.PRICES[6] === 200 && T.MAIN_SLOTS.includes(6), 'VEX-9 costs $200 and is a main');
  const code = (await (await fetch(URL + '/rooms/new?map=works')).json()).code;
  const join = (name) => new Promise(res => { const s = ioc(URL, { auth: { room: code, tok: name, agent: 'aseed' }, transports: ['websocket'] });
    s.on('welcome', d => { s.w = d; res(s); }); });
  const A = await join('A'), B = await join('B');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id);
  A.emit('buy', { slot: 6 }); A.emit('buy', { slot: 0 }); await sleep(200);
  ok(P(A).guns.includes(6), 'A bought the VEX-9 (' + JSON.stringify(P(A).guns) + ')');
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the round is live');
  if (!P(A).guns.includes(6)) P(A).guns.push(6);
  if (!P(A).guns.includes(0)) P(A).guns.push(0);
  const put = (s, x, z) => { const p = P(s); p.x = x; p.y = 0; p.z = z; p.hist = []; p.vx = 0; p.vz = 0; };
  /* an open stretch: no box between the two of them below head height */
  let X = 0, Z = 0;
  find: for (let x = -100; x <= 100; x += 4) for (let z = -100; z <= 100; z += 4){
    if (!room.rayBoxes.some(r => r.minx < x + 1.5 && r.maxx > x - 1.5 && r.minz < z + 1.5 && r.maxz > z - 11.5 && r.miny < 2.2)){ X = x; Z = z; break find; } }
  put(A, X, Z); put(B, X, Z - 10);
  const shot = (w) => { const dy = 1.15 - 1.6, L = Math.hypot(dy, 10); A.emit('fire', { w, ox: X, oy: 1.6, oz: Z, dx: 0, dy: dy / L, dz: -10 / L }); };
  P(B).hp = 100; shot(6); await sleep(200);
  ok(P(B).hp === 82, 'one VEX-9 round to the body: 100 -> ' + P(B).hp);
  P(B).hp = 100; await sleep(100); for (let i = 0; i < 10; i++) shot(6); await sleep(200);
  ok(P(B).hp === 82, 'ten at once land one (rate limit): ' + P(B).hp);
  P(B).hp = 100; await sleep(100); for (let i = 0; i < 3; i++){ shot(6); await sleep(70); } await sleep(150);
  ok(P(B).hp === 46, 'three spaced 70ms apart all land: ' + P(B).hp);
  P(B).hp = 100; await sleep(200); shot(0); await sleep(200);
  ok(P(B).hp === 75, 'one rifle round: 100 -> ' + P(B).hp);
  console.log(fails ? fails + ' failed' : 'all passed');
  A.close(); B.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

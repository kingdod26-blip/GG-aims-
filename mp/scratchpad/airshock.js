/* The Air Charge's wall shock (2026-12-05): a player thrown INTO a wall is
   shocked for AIRC.shockMs (+ shockSlideMs for the slide): their shots are
   refused and their position held; thrown in the open, nothing. Server
   in-process, as shoptest.js.   node scratchpad/airshock.js */
process.env.PORT = process.env.PORT || '8296';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, AIRC };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t, A = T.AIRC;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const URL = `http://localhost:${process.env.PORT}`;
(async () => {
  await sleep(500);
  const code = (await (await fetch(URL + '/rooms/new?map=works')).json()).code;
  const join = (name, agent) => new Promise(res => { const s = ioc(URL, { auth: { room: code, tok: name, agent }, transports: ['websocket'] });
    s.kn = []; s.sh = []; s.on('acknock', d => s.kn.push(d)); s.on('acshock', d => s.sh.push(d)); s.on('welcome', d => { s.w = d; res(s); }); });
  const B = await join('B', 'blast'), V = await join('V', 'aseed');
  await sleep(300);
  const room = T.rooms.get(code), P = s => room.players.get(s.id);
  V.emit('buy', { slot: 0 }); await sleep(150);
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the round is live');
  if (!P(V).guns.includes(0)) P(V).guns.push(0);
  const put = (s, x, z) => { const p = P(s); p.x = x; p.y = 0; p.z = z; p.hist = []; p.vx = 0; p.vz = 0; };
  /* a solid wall face with open ground in front of it: find a box side */
  const solid = room.rayBoxes.filter(r => r.miny <= 0.1 && r.maxy > 3 && (r.maxx - r.minx) > 6);
  let W = null;
  for (const r of solid){ const z = r.minz - 2.0, x = (r.minx + r.maxx) / 2;
    if (!room.rayBoxes.some(o => o !== r && o.minx < x + 2 && o.maxx > x - 2 && o.minz < z + 1.5 && o.maxz > z - 8 && o.miny < 2.2)){ W = { x, z, face: r.minz }; break; } }
  ok(!!W, 'found a wall to throw against ' + JSON.stringify(W));
  /* V stands 2m off the wall, B 3m in front of V fires at V's chest: the throw (6m) runs into the wall */
  put(V, W.x, W.z); put(B, W.x, W.z - 3);
  B.emit('aircharge', { id: 1, ox: W.x, oy: 1.5, oz: W.z - 3 + 0.4, dx: 0, dy: 0, dz: 1 });
  await sleep(400);
  const k = V.kn[0];
  ok(k && k.shock === 1, 'thrown into the wall: shocked ' + JSON.stringify(k));
  ok(B.sh.length === 1 && B.sh[0].id === V.id, 'the room is told (acshock)');
  ok(k && k.z < W.face && k.z > W.face - 1, 'stopped at the wall face ' + (k && k.z) + ' / ' + W.face);
  const hp0 = P(B).hp;
  const fireAt = () => { const o = { x: P(V).x, y: 1.6, z: P(V).z }, dz = P(B).z - o.z, dy = 1.15 - 1.6, L = Math.hypot(dz, dy);
    V.emit('fire', { w: 0, ox: o.x, oy: o.y, oz: o.z, dx: 0, dy: dy / L, dz: dz / L }); };
  fireAt(); await sleep(150);
  ok(P(B).hp === hp0, 'a shot while shocked is refused');
  const hold = { x: P(V).x, z: P(V).z };
  V.emit('state', { x: hold.x, z: hold.z - 3, y: 0, yaw: 0, pitch: 0, st: 0, tp: k.tp }); await sleep(100);
  ok(Math.hypot(P(V).x - hold.x, P(V).z - hold.z) < 0.05, 'a move while shocked is held');
  await sleep(A.shockMs + A.shockSlideMs);
  fireAt(); await sleep(150);
  ok(P(B).hp === hp0 - 25, 'after the shock the shot lands (' + hp0 + ' -> ' + P(B).hp + ')');
  /* in the open: no shock */
  P(V).hp = 100; P(B).hp = 100; V.kn.length = 0; B.sh.length = 0;
  let X = 0, Z = 0;
  find: for (let x = -100; x <= 100; x += 4) for (let z = -100; z <= 100; z += 4)
    if (!room.rayBoxes.some(r => r.minx < x + 3 && r.maxx > x - 3 && r.minz < z + 12 && r.maxz > z - 6 && r.miny < 2.2)){ X = x; Z = z; break find; }
  put(V, X, Z); put(B, X, Z - 3);
  await sleep(A.cdMs + 200);
  B.emit('aircharge', { id: 2, ox: X, oy: 1.5, oz: Z - 3 + 0.4, dx: 0, dy: 0, dz: 1 });
  await sleep(400);
  ok(V.kn[0] && V.kn[0].shock === 0 && B.sh.length === 0, 'thrown in the open: no shock ' + JSON.stringify(V.kn[0]));
  console.log(fails ? fails + ' failed' : 'all passed');
  B.close(); V.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

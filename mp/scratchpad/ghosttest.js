/* 信标 BEACON on the real server (robots.js GHOST). One part per run, each on
   its own port, so they can go side by side:
     node scratchpad/ghosttest.js smoke|cloak|spike|pluck|clear|mission */
const PART = process.argv[2] || 'smoke', PARTS = ['smoke', 'cloak', 'spike', 'pluck', 'clear', 'mission'];
process.env.PORT = String(8330 + PARTS.indexOf(PART));
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const log = console.log; console.log = () => {};
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, GHOST, ghostHid, robotWorld, encodeSnapshot, soldierSees, HEAD_B, PLAYER_B };\n', file);
const T = m.exports.__t, G = T.GHOST, { io } = require('socket.io-client'), URL = 'http://localhost:' + process.env.PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { log((c ? 'ok   ' : 'FAIL ') + PART + ': ' + msg); if (!c) fails++; };
(async () => {
  await sleep(300);
  const mission = PART === 'mission', code = (await (await fetch(URL + '/rooms/new' + (mission ? '?map=works&mode=mission' : ''))).json()).code;
  const join = (n, agent) => new Promise(res => { const s = io(URL, { auth: { room: code, tok: n + Date.now(), agent }, transports: ['websocket'] }); s.got = {};
    for (const e of ['ghost', 'gspiked', 'gspikefx', 'gsmokefx', 'gfree', 'impact', 'kill', 'hurt', 'fieldclear']) s.on(e, d => (s.got[e] = s.got[e] || []).push(d));
    s.on('welcome', () => res(s)); });
  const A = await join('A', 'beacon'), B = await join('B', 'blast'), room = T.rooms.get(code), P = s => room.players.get(s.id), n = (s, e) => (s.got[e] || []).length;
  for (let i = 0; i < 100 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live' && P(A).agent === 'beacon', 'the round is live, and he is ' + P(A).agent); await sleep(200);
  const clear = (x, z, r) => !room.rects.some(q => q.maxy > 0.05 && x + r > q.minx && x - r < q.maxx && z + r > q.minz && z - r < q.maxz);
  let L = null; for (let x = -50; x < 50 && !L; x += 2) for (let z = -50; z < 50 && !L; z += 2){ let g = true; for (let k = -4; k <= 18 && g; k++) g = clear(x, z - k, 2); if (g) L = { x, z }; }
  ok(!!L, 'found an open lane'); if (!L) process.exit(1);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; p.vx = p.vz = 0; p.lo = 0; p.st = 0; p.stateAt = 0; if (p.hist) p.hist.length = 0; };
  const a = P(A), b = P(B); put(a, L.x, 0, L.z); put(b, L.x, 0, L.z - 10); a.armor = b.armor = 0; await sleep(150);
  const burst = (x = 0, y = 1.6 , z = -1) => A.emit('gspike', { ox: a.x, oy: 1.6, oz: a.z, dx: x, dy: y - 1.6, dz: z });
  const reload = () => { a.gSpikes.length = 0; };
  const eye = d => ({ x: a.x + d, y: 1.1, z: a.z });
  const flag = p => { const buf = T.encodeSnapshot(room, Date.now()), i = [...room.players.values()].indexOf(p), row = buf.subarray(T.HEAD_B + i * T.PLAYER_B, T.HEAD_B + (i + 1) * T.PLAYER_B); return row; };

  if (PART === 'smoke'){
    const lob = () => A.emit('gsmoke', { ox: a.x, oy: 1.5, oz: a.z, vx: 0, vy: 0, vz: 0 });
    lob(); await sleep(150); ok(room.grenades.some(g => g.plain), 'the canister is in the air'); await sleep(1300);
    ok(n(B, 'gsmokefx') === 1 && B.got.gsmokefx[0].y < 0.1, 'it opens on the ground, for everyone');
    lob(); await sleep(150); lob(); await sleep(150); ok(a.gSmokes.length === 2, 'two charges, a third is refused'); ok(b.hp === 100 && !b.markedBy, 'no damage, no mark');
    const q = A.got.ghost[A.got.ghost.length - 1].smokeQ; ok(q.length === 2 && Math.min(...q) > 25000 && Math.max(...q) <= 30000, 'each back after 30s');
    B.emit('gsmoke', { ox: b.x, oy: 1.5, oz: b.z, vx: 0, vy: 0, vz: 0 }); await sleep(150); ok(!b.gSmokes.length, 'nobody else has it');
  }
  if (PART === 'cloak'){
    const r0 = Buffer.from(flag(a)); A.emit('gcloak'); await sleep(120); const t0 = Date.now(), r1 = flag(a);
    ok(a.gCloakUntil > t0 && [...r1].some((v, i) => (v ^ r0[i]) === 8), 'unseen, and the snapshot says so (bit 3)');
    ok(T.ghostHid(a, eye(6)) && !T.ghostHid(a, eye(4)), 'hidden at 6m, not at 4m');
    const W = T.robotWorld(room, Date.now()); ok(!W.enemies(b.id).includes(a) && W.enemies(b.id, true).includes(a), 'no machine picks him, a blast still reaches him');
    a.hp = 60; await sleep(300); ok(a.gCloakUntil > Date.now(), 'losing health does not show him'); a.hp = 100;
    await sleep(2800); ok(!(a.gCloakUntil > Date.now()), 'seen again after 3s'); A.emit('gcloak'); await sleep(120); ok(!(a.gCloakUntil > Date.now()), 'refused while it cools');
    const at = a.gCloakAt - t0; ok(at > 22500 && at < 23300, '20s after it ended (' + (at / 1000).toFixed(1) + 's from the press)');
    for (const [name, go] of [['a shot', () => A.emit('fire', { slot: 0, ox: a.x, oy: 1.6, oz: a.z, dx: 1, dy: 0, dz: 0 })], ['a smoke', () => A.emit('gsmoke', { ox: a.x, oy: 1.5, oz: a.z, vx: 0, vy: 0, vz: 0 })], ['spikes', () => burst()], ['a blade swing', () => A.emit('melee', {})]]){
      a.gCloakAt = 0; a.gCloakUntil = 0; A.emit('gcloak'); await sleep(120); const on = a.gCloakUntil > Date.now(), k = Date.now(); go(); await sleep(120);
      ok(on && !(a.gCloakUntil > Date.now()) && Math.abs(a.gCloakAt - k - 20000) < 200, name + ' shows him, and the 20s start there'); }
    a.gCloakAt = 0; A.emit('gcloak'); await sleep(100); A.emit('drink'); A.emit('medkit', { on: true }); await sleep(120); ok(a.gCloakUntil > Date.now(), 'a drink or a med kit does not');
  }
  if (PART === 'spike'){
    b.hp = 100; burst(); await sleep(200); ok(b.hp === 85 && n(B, 'gspiked') === 1 && B.got.gspiked[0].ms === 20000, '15 damage and spiked for 20s (hp ' + b.hp + ')');
    await sleep(3000); ok(b.hp === 55, '3s in: 30 bled (hp ' + b.hp + ')'); b.armor = 50; await sleep(1000); ok(b.hp === 45 && b.armor === 50, 'armour does not stop the bleeding (hp ' + b.hp + ')'); b.armor = 0;
    burst(); await sleep(200); ok(b.hp === 30 && b.gSpike.left === 20, 'a second burst starts the 20s again, it does not add up'); await sleep(1100); ok(b.hp === 20, 'still 10 a second (hp ' + b.hp + ')');
    await sleep(3000); ok(b.hp === 1 && b.alive, 'bleeding stops at 1 HP (hp ' + b.hp + ')'); burst(); await sleep(150); ok(a.gSpikes.length === 2 && b.alive, 'two charges, a third is refused');
    const miss = async (msg, x, z, want, dx = 0) => { reload(); b.gSpike = null; b.hp = 100; put(b, x, 0, z); await sleep(120); burst(dx); await sleep(180); ok((b.hp === 85) === want, msg + ' (hp ' + b.hp + ')'); };
    await miss('14.5m: hit', L.x, L.z - 14.5, true); await miss('16m: out of reach', L.x, L.z - 16, false);
    await miss('10 degrees off at 10m: hit', L.x + 1.76, L.z - 10, true); await miss('20 degrees off at 10m: missed', L.x + 3.64, L.z - 10, false); await miss('behind him: missed', L.x, L.z + 3, false);
    const wall = { minx: L.x - 3, maxx: L.x + 3, miny: 0, maxy: 3, minz: L.z - 5.2, maxz: L.z - 5 }; const box = Object.assign({}, room.rayBoxes[0], wall); room.rayBoxes = room.rayBoxes.concat([box]);
    await miss('a wall between: nothing', L.x, L.z - 10, false); room.rayBoxes = room.rayBoxes.filter(q => q !== box); await miss('the wall gone: hit', L.x, L.z - 10, true);
    reload(); b.gSpike = null; b.hp = 12; const k0 = a.kills; burst(); await sleep(200); ok(!b.alive && a.kills === k0 + 1, 'the burst itself can kill, and it is his');
  }
  if (PART === 'pluck'){
    b.hp = 100; burst(); await sleep(150); B.emit('gpluck', { on: 1 }); await sleep(1500); ok(!!b.gSpike, 'still in after 1.5s'); B.emit('gpluck', { on: 0 }); await sleep(1700); ok(!!b.gSpike, 'let go: nothing');
    B.emit('gpluck', { on: 1 }); await sleep(200); const ammo = n(A, 'impact'); put(a, L.x, 0, L.z); B.emit('fire', { slot: 0, ox: b.x, oy: 1.6, oz: b.z, dx: 0, dy: 0, dz: 1 }); await sleep(200); ok(a.hp === 100 && n(A, 'impact') === ammo, 'no shooting while pulling');
    b.hp -= 5; await sleep(1500); ok(!!b.gSpike, 'being hurt does not reset it, and it is not early'); await sleep(1400); ok(!b.gSpike && n(B, 'gfree') === 1 && B.got.gfree[0].out === 1, 'out after 3s');
    const h = b.hp; await sleep(1500); ok(b.hp === h, 'the bleeding has stopped'); A.emit('gpluck', { on: 1 }); await sleep(100); ok(!a.gPluckAt, 'nothing to pull, nothing starts');
  }
  if (PART === 'clear'){
    b.hp = 100; burst(); A.emit('gcloak'); await sleep(200); ok(!!b.gSpike && a.gCloakUntil > Date.now(), 'spiked, and he is unseen');
    b.hp = 10; reload(); a.gCloakUntil = 0; burst(); await sleep(200); ok(!b.alive && !b.gSpike, 'dead: the spikes are gone');
    a.gSpike = { by: b.id, left: 20, next: Date.now() + 99999 }; a.gCloakUntil = Date.now() + 99999; const f = n(A, 'fieldclear');
    for (let i = 0; i < 120 && !(room.match.phase === 'live' && b.alive); i++){ room.match.until = 0; await sleep(100); }
    ok(b.alive && !a.gSpike && !(a.gCloakUntil > Date.now()) && n(A, 'fieldclear') > f, 'a new round: the survivor is clear too');
  }
  if (PART === 'mission'){
    const mates = a.team && a.team === b.team; const s = [...room.players.values()].find(p => p.npc && p.alive);
    ok(!!s, 'there is a Haavk soldier'); if (s){ put(s, L.x, 0, L.z - 8); s.hp = 100; s.armor = 0; const home = s.x; burst(); await sleep(120); ok(s.hp === 85 && !!s.gSpike, 'a soldier takes it and bleeds (hp ' + s.hp + ')');
      a.gCloakAt = 0; put(s, a.x, 0, a.z - 12); s.yaw = Math.PI; const seen = T.soldierSees(room, s, a); s.yaw = 0; const seen2 = T.soldierSees(room, s, a); A.emit('gcloak'); await sleep(100); put(s, a.x, 0, a.z - 12); s.yaw = Math.PI; const h1 = T.soldierSees(room, s, a); s.yaw = 0; const h2 = T.soldierSees(room, s, a);
      ok((seen || seen2) && !h1 && !h2, 'a soldier 12m off sees him, and not while he is unseen'); }
    log('note mission: A and B are ' + (mates ? 'mates' : 'opponents')); a.team = b.team = a.team || 'x'; put(b, L.x, 0, L.z - 6); b.hp = 100; b.gSpike = null; B.got.gspiked = []; reload(); burst(); await sleep(200); ok(!b.gSpike && !n(B, 'gspiked') && !A.got.gspikefx[A.got.gspikefx.length - 1].hits.includes(b.id), 'a teammate in the cone is spared (hits ' + A.got.gspikefx[A.got.gspikefx.length - 1].hits.length + ', team ' + a.team + '/' + b.team + ', hp ' + b.hp + ')');
  }
  log((fails ? 'FAILED ' + fails : 'all ok') + '  ' + PART); process.exit(fails ? 1 : 0);
})();

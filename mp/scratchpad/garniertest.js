/* 加尼耶 GARNIER on the real server (robots.js GARN). One part per run, each
   on its own port, so they can go side by side:
     node scratchpad/garniertest.js flare|mine|drive|guns|life|mission */
const PART = process.argv[2] || 'flare', PARTS = ['flare', 'mine', 'drive', 'guns', 'life', 'mission'];
process.env.PORT = String(8320 + PARTS.indexOf(PART));
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const log = console.log; console.log = () => {};
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, GARN, ROBOTS, robotOnRay, shootRobot, empPlayer };\n', file);
const T = m.exports.__t, G = T.GARN, { io } = require('socket.io-client'), URL = 'http://localhost:' + process.env.PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { log((c ? 'ok   ' : 'FAIL ') + PART + ': ' + msg); if (!c) fails++; };
(async () => {
  await sleep(300);
  const mission = PART === 'mission', code = (await (await fetch(URL + '/rooms/new' + (mission ? '?map=works&mode=mission' : ''))).json()).code;
  const join = (n, agent) => new Promise(res => { const s = io(URL, { auth: { room: code, tok: n + Date.now(), agent }, transports: ['websocket'] }); s.got = {};
    for (const e of ['garn', 'gmark', 'gemped', 'robotfx', 'kill', 'zone', 'boom']) s.on(e, d => (s.got[e] = s.got[e] || []).push(d));
    s.on('robots', l => { s.robots = l; }); s.on('welcome', () => res(s)); });
  const A = await join('A', 'garnier'), B = await join('B', 'blast'), room = T.rooms.get(code), P = s => room.players.get(s.id);
  const n = (s, e, f) => (s.got[e] || []).filter(f || (() => true)).length, last = (s, e) => (s.got[e] || [])[(s.got[e] || []).length - 1], bots = k => room.robots.filter(r => r.kind === k);
  for (let i = 0; i < 100 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  room.match.until = Date.now() + 9e5;
  ok(room.match.phase === 'live', 'the round is live, and he is ' + P(A).agent); await sleep(200);
  /* an open lane, 26m long and 6m wide, nothing over it */
  const clear = (x, z, r) => !room.rects.some(q => q.maxy > 0.05 && x + r > q.minx && x - r < q.maxx && z + r > q.minz && z - r < q.maxz);
  let L = null; for (let x = -60; x < 60 && !L; x += 2) for (let z = -50; z < 60 && !L; z += 2){ let g = true; for (let k = -4; k <= 22 && g; k += 2) g = clear(x, z - k, 3); if (g) L = { x, z }; }
  ok(!!L, 'found an open lane'); if (!L) process.exit(1);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; p.vx = p.vz = 0; p.lo = 0; p.st = 0; p.yaw = 0; p.stateAt = 0; if (p.hist) p.hist.length = 0; };
  const a = P(A), b = P(B); put(a, L.x, 0, L.z); put(b, L.x, 0, L.z - 18); await sleep(150);
  const aim = (s, ev, p, x, y, z) => s.emit(ev, { dx: x - p.x, dy: y - 1.7, dz: z - p.z });
  let drv = null; const drive = c => { clearInterval(drv); drv = c && setInterval(() => A.emit('gdrive', typeof c === 'function' ? c() : c), 45); };

  if (PART === 'flare'){
    b.hp = 100; aim(A, 'gflare', a, L.x, 0.1, L.z - 12); await sleep(1400);
    const f = bots('flare')[0]; ok(f && Math.abs(f.y - 12) < 0.6 && Math.hypot(f.x - L.x, f.z - L.z + 12) < 1, 'hangs 12m over the spot (' + (f && f.y.toFixed(1)) + ')');
    ok(n(A, 'gmark') === 1 && last(A, 'gmark').ids[0] === B.id && last(A, 'gmark').ms === 2000, 'marks him to Garnier for 2s'); ok(!n(B, 'gmark'), 'and tells nobody else');
    ok(A.robots.some(w => w.k === 'f'), 'on the wire'); const t0 = Date.now();
    while (n(A, 'gmark') < 2 && Date.now() - t0 < 4000) await sleep(20); ok(Math.abs(Date.now() - t0 - 2550) < 700, 'again 3s later');
    put(b, L.x + 40, 0, L.z - 12); const k = n(A, 'gmark'); await sleep(3300); ok(n(A, 'gmark') === k, '40m off: not seen');
    put(b, L.x, 0, L.z - 18); aim(A, 'gflare', a, L.x, 0.1, L.z - 6); await sleep(200); aim(A, 'gflare', a, L.x, 0.1, L.z - 6); await sleep(200);
    ok(a.gFlares.length === 2 && bots('flare').length === 2 && last(A, 'garn').flareQ.length === 2, 'two charges, a third is refused');
    await sleep(900); const g = bots('flare')[1], dir = { x: g.x - b.x, y: g.y - 1.7, z: g.z - b.z }, len = Math.hypot(dir.x, dir.y, dir.z); for (const q of 'xyz') dir[q] /= len;
    const h = T.robotOnRay(room, B.id, { x: b.x, y: 1.7, z: b.z }, dir, 100); ok(h && h.r === g, 'an enemy can aim at it'); T.shootRobot(room, g, 24, b, g.x, g.y, g.z); await sleep(150);
    ok(!bots('flare').includes(g) && n(A, 'robotfx', d => d.k === 'die' && d.kind === 'flare') === 1, 'one rifle round brings it down');
    ok(T.robotOnRay(room, A.id, { x: f.x, y: 1, z: f.z }, { x: 0, y: 1, z: 0 }, 100) === null || !T.robotOnRay(room, A.id, { x: f.x, y: 1, z: f.z }, { x: 0, y: 1, z: 0 }, 100), 'his own shots pass it');
    while (f.alive && Date.now() - t0 < 17500) await sleep(100); ok(!f.alive && Math.abs(Date.now() - t0 - 15000 + 500) < 900, 'gone after its 15s (' + ((Date.now() - t0 + 1400) / 1000).toFixed(1) + 's from the throw)');
  }
  if (PART === 'mine'){
    aim(A, 'gmine', a, L.x, 0, L.z - 12); await sleep(150); ok(!bots('emp').length && !a.gMines.length, 'out of reach: nothing set, no charge spent');
    aim(A, 'gmine', a, L.x, 0, L.z - 1.2); await sleep(400); const e = bots('emp')[0]; ok(e && e.y < 0.1, 'set on the floor');
    put(b, L.x, 0, L.z - 2); b.hp = 100; b.armor = 0; await sleep(300); ok(b.hp === 100, 'not armed for its first second'); await sleep(700);
    ok(b.hp === 70 && n(B, 'gemped') === 1 && last(B, 'gemped').ms === 5000, 'then it goes off: 30 damage, 5s (hp ' + b.hp + ')'); ok(!bots('emp').length && n(A, 'robotfx', d => d.k === 'gemp') === 1, 'and is used up');
    ok(a.hp === 100 && !n(A, 'gemped'), 'nothing to him, standing beside it'); const t0 = Date.now();
    b.zoneReadyAt = 0; B.emit('zone'); await sleep(150); ok(!(b.zoneUntil > Date.now()), 'his X is refused');
    /* the machines round it */
    put(b, L.x + 20, 0, L.z - 18); const st = (o, kind, x, z, ex) => { const r = T.ROBOTS.makeRobot(kind, o, x, 0, z, ex || {}); room.robots.push(r); return r; };
    const his = st(B.id, 'sensor', L.x + 3, L.z - 1.2, { nx: 0, ny: 1, nz: 0 }), mine = st(A.id, 'sensor', L.x - 3, L.z - 1.2, { nx: 0, ny: 1, nz: 0 }), far = st(B.id, 'sensor', L.x, L.z - 9, { nx: 0, ny: 1, nz: 0 });
    aim(A, 'gmine', a, L.x, 0, L.z - 1.2); await sleep(1300); put(b, L.x, 0, L.z - 3.2); await sleep(200);
    ok(his.empUntil > Date.now() && !mine.empUntil && !far.empUntil, 'an enemy sensor 3m off is off; his own, and one 8m off, are not'); ok(A.robots.find(w => w.i === his.id).em === 1, 'and everyone sees it is');
    aim(A, 'gmine', a, L.x, 0, L.z - 1.2); await sleep(150); ok(a.gMines.length === 2 && !bots('emp').length, 'two charges, a third is refused');
    while (Date.now() < b.empUntil + 100) await sleep(50); B.emit('zone'); await sleep(150); ok(b.zoneUntil > Date.now(), 'abilities are back after 5s');
    T.empPlayer(room, b, 5000, Date.now()); ok(!(b.zoneUntil > Date.now()), 'and an EMP ends one that is running');
    { const now = Date.now(); b.gCloakUntil = now + 3000; b.wRageUntil = now + 4000; b.wLightOn = true; b.wLightUntil = now + 8000; T.empPlayer(room, b, 100, now);
      ok(!(b.gCloakUntil > now) && !(b.wRageUntil > now) && !b.wLightOn, "so are 信标's invisibility and 典狱长's Enhance and searchlight"); }
    a.gMines = []; put(b, L.x + 20, 0, L.z - 18); aim(A, 'gmine', a, L.x, 0, L.z - 1.2); await sleep(1300); b.hp = 100; b.armor = 0; b.gCloakUntil = Date.now() + 9000; put(b, L.x, 0, L.z - 2.5); await sleep(300);
    ok(b.hp === 100 && bots('emp').length === 1, '信标 unseen does not set a mine off'); b.gCloakUntil = 0; await sleep(200); ok(b.hp === 70, 'seen again, he does');
    a.gMines = []; for (const dx of [-1, 0]) { put(b, L.x + 20, 0, L.z - 18); aim(A, 'gmine', a, L.x + dx, 0, L.z - 1.2); await sleep(120); } a.gMines = []; const old = bots('emp')[0]; aim(A, 'gmine', a, L.x + 1, 0, L.z - 1.2); await sleep(150);
    ok(bots('emp').length === 2 && !bots('emp').includes(old), 'two out at once: a third takes the oldest away');
    const w = room.rects.find(q => q.miny < 0.1 && q.maxy > 2.5 && q.maxx - q.minx > 3 && q.maxz - q.minz > 0.1 && clear((q.minx + q.maxx) / 2, q.maxz + 1.6, 1));
    if (w) { put(a, (w.minx + w.maxx) / 2, 0, w.maxz + 1.5); a.gMines = []; A.emit('gmine', { dx: 0, dy: 0, dz: -1 }); await sleep(150); const q = bots('emp').pop(); ok(q && q.nz > 0.9 && q.y > 1.5, 'and it goes on a wall'); }
  }
  if (PART === 'drive'){
    A.emit('gtank'); await sleep(200); const t = bots('tank')[0]; ok(t && Math.abs(L.z - t.z - 1.7) < 0.4 && t.hp === 400, 'put down in front of him, 400 HP'); ok(last(A, 'garn').tank === -1, 'his timer says it is out');
    A.emit('gtank'); await sleep(100); ok(bots('tank').length === 1, 'one at a time'); put(b, L.x + 2.4, 0, L.z - 18);
    const w = () => A.robots.find(q => q.k === 't'); ok(w().c === 0, 'nobody at the tablet yet');
    const ahead = { t: 1, s: 0, x: L.x, y: 1, z: L.z - 60, m: 0, g: 0 }; drive(ahead); await sleep(1000); const z1 = t.z; await sleep(500); const v = (z1 - t.z) / 0.5;
    ok(Math.abs(v - 8) < 1.2, 'drives at 8 m/s (' + v.toFixed(1) + ')'); ok(w().c === 1, 'and he is shown at his tablet');
    drive(null); await sleep(1300); const z2 = t.z; await sleep(200); ok(Math.abs(t.z - z2) < 0.05 && w().c === 0, 'no word from the tablet: it stops');
    const y0 = t.yaw; drive({ ...ahead, t: 0, s: 1 }); await sleep(500); drive(null); ok(t.yaw - y0 > 0.6, 'A turns it left on the spot'); A.emit('gdrive', { t: NaN, s: 'x', x: 1 / 0, y: 0, z: 0 }); A.emit('gdrive', { t: 99, s: -99, x: 0, y: 0, z: 0 }); await sleep(60); ok(!t.cmd || Math.abs(t.cmd.th) <= 1, 'bad input is clamped or dropped');
    /* the ram */
    A.emit('gdrive', null); await sleep(600); t.x = L.x; t.z = L.z - 2; t.yaw = 0; t.speed = 0; b.hp = 100; b.armor = 0; put(b, L.x, 0, L.z - 8); drive(ahead); await sleep(1100); drive(null); A.emit('gdrive', null);
    ok(b.hp === 70 && n(A, 'robotfx', d => d.k === 'gram') === 1, 'ramming does 30, once (hp ' + b.hp + ')');
    /* a wall stops it: into the nearest one along x */
    const wall = room.rects.find(q => q.miny < 0.1 && q.maxy > 1.2 && q.maxx - q.minx > 3 && q.maxz - q.minz > 0.3 && [2, 4, 6].every(d => clear((q.minx + q.maxx) / 2, q.maxz + d, 1.2)));
    if (wall){ t.x = (wall.minx + wall.maxx) / 2; t.z = wall.maxz + 5; t.yaw = 0; t.speed = 0; t.y = 0; drive({ ...ahead, x: t.x, z: t.z - 50 }); await sleep(1500); drive(null); ok(t.z > wall.maxz + 0.6 && t.z < wall.maxz + 1.1, 'a wall stops it (' + (t.z - wall.maxz).toFixed(2) + 'm from its middle)'); } else log('     no wall to try');
    /* off, by an EMP */
    t.x = L.x; t.z = L.z - 2; t.speed = 0; t.empUntil = Date.now() + 1500; const zz = t.z; drive(ahead); await sleep(600); ok(Math.abs(t.z - zz) < 0.01 && w().em === 1, 'switched off by an EMP it does not move'); drive(null);
  }
  if (PART === 'guns'){
    A.emit('gtank'); await sleep(200); const t = bots('tank')[0]; put(b, L.x, 0, L.z - 14); b.hp = 1000; b.armor = 0; await sleep(300);
    const on = (g, mg) => ({ t: 0, s: 0, x: b.x, y: 1.1, z: b.z, m: mg, g });
    drive(on(0, 0)); await sleep(400); const h0 = b.hp; drive(on(0, 1)); await sleep(2000); drive(null); await sleep(700); const shots = n(A, 'robotfx', d => d.k === 'gmg'), dmg = h0 - b.hp;
    ok(shots >= 15 && shots <= 21, 'about 8 rounds a second (' + shots + ' in 2s)'); ok(dmg % 15 === 0 && dmg >= 15 * shots * 0.8 && dmg <= 15 * shots, '15 each, on target (' + dmg + ')');
    const q = n(A, 'robotfx', d => d.k === 'gmg'); await sleep(500); ok(n(A, 'robotfx', d => d.k === 'gmg') === q, 'it holds its fire without him');
    ok(a.hp === 100, 'none of it to him');
    b.hp = 1000; drive(on(1, 0)); await sleep(700); ok(b.hp < 950 && b.hp >= 940, 'a grenade on him: up to 60 (' + (1000 - b.hp).toFixed(0) + ')'); await sleep(4500); ok(n(A, 'robotfx', d => d.k === 'ggl') === 3 && t.shells === 0, 'three rounds, then empty'); drive(null);
    /* his gun and an enemy robot */
    const s = T.ROBOTS.makeRobot('drone', B.id, L.x, 1.2, L.z - 9, {}); s.hp = s.maxHp; room.robots.push(s); put(b, L.x + 20, 0, L.z - 18); s.empUntil = Date.now() + 9000; const sh = s.hp; drive({ t: 0, s: 0, x: s.x, y: robotY(s), z: s.z, m: 1, g: 0 }); await sleep(900); drive(null); ok(s.hp < sh || !s.alive, 'it shoots enemy robots');
    function robotY(r){ return T.ROBOTS.robotCenterY ? T.ROBOTS.robotCenterY(r) : r.y; }
    await sleep(600); const k = a.kills; b.hp = 10; b.armor = 0; put(b, L.x, 0, L.z - 14); await sleep(150); drive(on(0, 1)); await sleep(700); drive(null); ok(a.kills === k + 1 && last(A, 'kill').byId === A.id, 'a kill with it is his');
  }
  if (PART === 'life'){
    put(b, L.x + 25, 0, L.z - 18); A.emit('gtank'); await sleep(200); let t = bots('tank')[0]; const t0 = Date.now();
    t.hp = 300; await sleep(2000); ok(t.hp > 316 && t.hp < 324, 'near him it mends 10 a second (' + t.hp.toFixed(0) + ')'); put(a, L.x, 0, L.z + 12); await sleep(100); const h = t.hp; await sleep(700); ok(t.hp === h, 'not from 12m or more'); put(a, L.x, 0, L.z);
    const from = { x: L.x, y: 0.4, z: L.z - 15 }; const hit = T.robotOnRay(room, B.id, from, { x: 0, y: 0, z: 1 }, 60); ok(hit && hit.r === t && Math.abs(hit.t - (15 - 1.7 - 0.75)) < 0.4, 'an enemy round meets its hull');
    while (t.alive && Date.now() - t0 < 32000) await sleep(50); const life = (Date.now() - t0) / 1000; ok(Math.abs(life - 29.9) < 0.8, 'gone after 30s (' + life.toFixed(1) + ')'); await sleep(100);
    const c = last(A, 'garn').tank; ok(c > 119000 && c <= 120000, 'then 120s to wait'); A.emit('gtank'); await sleep(150); ok(!bots('tank').length, 'refused until then');
    a.tankReadyAt = 0; A.emit('gtank'); await sleep(200); t = bots('tank')[0]; T.shootRobot(room, t, 500, b, t.x, 0.5, t.z); await sleep(150); ok(!bots('tank').length && a.tankReadyAt > Date.now() + 119000 && n(B, 'robotfx', d => d.k === 'die' && d.kind === 'tank') === 1, 'shot to pieces: the same wait');
    a.tankReadyAt = 0; a.agent = 'blast'; A.emit('gtank'); A.emit('gflare', { dx: 0, dy: 0, dz: -1 }); A.emit('gmine', { dx: 0, dy: -1, dz: -0.3 }); await sleep(150); ok(!room.robots.length, 'nobody else can use any of it'); a.agent = 'garnier';
    const box = room.rects.find(q => q.miny < 0.1 && q.maxy > 2.5); a.gFlares = []; A.emit('gflare', {}); A.emit('gflare', null); A.emit('gmine', null); A.emit('gdrive', null); await sleep(100); ok(!a.gFlares.length, 'empty messages do nothing');
  }
  if (mission){
    b.team = a.team; put(b, L.x, 0, L.z - 3); aim(A, 'gmine', a, L.x, 0, L.z - 1.2); await sleep(1500); ok(bots('emp').length === 1 && b.hp === 100, 'a teammate does not set it off');
    const s = [...room.players.values()].find(q => q.npc); ok(!!s, 'a soldier to try'); const hp = s.hp, ar = s.armor || 0; let at = { x: L.x, z: L.z - 12 };
    const hold = setInterval(() => { put(s, at.x, 0, at.z); a.hp = b.hp = 100; a.alive = b.alive = true; }, 15); put(b, L.x + 3, 0, L.z + 3); await sleep(200); aim(A, 'gflare', a, L.x, 0.1, L.z - 10); await sleep(1300);
    ok(n(A, 'gmark') >= 1 && A.got.gmark.some(d => d.ids.includes(s.id)), 'the flare marks soldiers'); ok(!A.got.gmark.some(d => d.ids.includes(B.id)), 'and not teammates');
    at = { x: L.x, z: L.z - 2.4 }; await sleep(300); clearInterval(hold); ok(!bots('emp').length && hp + ar - s.hp - (s.armor || 0) > 0, 'a soldier sets the mine off and is hurt (' + (hp + ar - s.hp - (s.armor || 0)) + ')'); ok(!s.empUntil, 'only hurt');
  }
  drive(null); log((fails ? fails + ' FAILED' : 'all good') + ' - ' + PART); process.exit(fails ? 1 : 0);
})().catch(e => { log('CRASH ' + PART, e); process.exit(2); });

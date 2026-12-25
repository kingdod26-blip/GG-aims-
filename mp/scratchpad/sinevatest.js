/* SINEVA 深蓝 on the real server (robots.js SINEVA). One part per run, each on
   its own port, so they can go side by side:
     node scratchpad/sinevatest.js shield|wall|charge|rage|blows|mission|cross */
const PART = process.argv[2] || 'shield', PARTS = ['shield', 'wall', 'charge', 'rage', 'blows', 'mission', 'cross'];
process.env.PORT = String(8360 + PARTS.indexOf(PART));
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)).concat((process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean));
const log = console.log; console.log = () => {};
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, SINEVA, soak, blastAt, dropFire, soldierShot, svWallSet, svWallAt, robotWorld, ROBOTS, hitBy, eliminate, groundAt, GUNS };\n', file);
const T = m.exports.__t, S = T.SINEVA, { io } = require('socket.io-client'), URL = 'http://localhost:' + process.env.PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { log((c ? 'ok   ' : 'FAIL ') + PART + ': ' + msg); if (!c) fails++; };
const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;
(async () => {
  await sleep(300);
  const mission = PART === 'mission', code = (await (await fetch(URL + '/rooms/new' + (mission ? '?map=works&mode=mission' : ''))).json()).code;
  const join = (n, agent) => new Promise(res => { const s = io(URL, { auth: { room: code, tok: n + Date.now(), agent }, transports: ['websocket'] }); s.got = {};
    for (const e of ['sineva', 'swalls', 'swallhit', 'sguard', 'sblow', 'ssense', 'spunch', 'sroar', 'daze', 'acknock', 'impact', 'hurt', 'kill', 'fell', 'snapshot']) s.on(e, d => (s.got[e] = s.got[e] || []).push(d));
    s.on('welcome', () => res(s)); });
  const A = await join('A', 'sineva'), B = await join('B', 'blast'), room = T.rooms.get(code), P = s => room.players.get(s.id), n = (s, e) => (s.got[e] || []).length, last = (s, e) => (s.got[e] || []).slice(-1)[0];
  for (let i = 0; i < 100 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live' && P(A).agent === 'sineva', 'the round is live, and he is ' + P(A).agent); await sleep(200);
  const clear = (x, z, r) => !room.rects.some(q => q.maxy > 0.05 && x + r > q.minx && x - r < q.maxx && z + r > q.minz && z - r < q.maxz);
  let L = null; for (let x = -50; x < 50 && !L; x += 2) for (let z = -50; z < 50 && !L; z += 2){ let g = true; for (let k = -6; k <= 14 && g; k++) g = clear(x, z - k, 3); if (g) L = { x, z }; }
  ok(!!L, 'found an open lane'); if (!L) process.exit(1);
  const put = (p, x, y, z, yaw) => { p.x = x; p.y = y; p.z = z; p.vx = p.vz = 0; p.lo = 0; p.st = 0; p.stateAt = 0; if (yaw !== undefined) p.yaw = yaw; if (p.hist) p.hist.length = 0; };
  const a = P(A), b = P(B); put(a, L.x, 0, L.z, 0); put(b, L.x, 0, L.z - 10, Math.PI); b.guns = [0]; a.guns = [0]; await sleep(150);
  /* one rifle round from s at a point */
  const G = T.GUNS[0], shot = async (s, x, y, z) => { const p = P(s), oy = 1.6; if (p.ammo && p.ammo[0]) p.ammo[0].mag = 30; p.volleyAt = 0; s.emit('fire', { w: 0, ox: p.x, oy, oz: p.z, dx: x - p.x, dy: y - oy, dz: z - p.z }); await sleep(80); };
  const lob = (s, vx = 0, vz = -3) => { const p = P(s); s.emit('swall', { ox: p.x, oy: 1.4, oz: p.z, vx, vy: 1, vz }); };

  if (PART === 'shield'){
    A.emit('sshield'); await sleep(300); ok(a.svSh === 0 && n(B, 'spunch') === 1, 'half way through the punch: no shield yet, others see it');
    await shot(A, b.x, 1.1, b.z); ok(b.hp === 100, 'he cannot shoot during it');
    await sleep(500); ok(a.svSh === 50, 'then 50 points'); await shot(A, b.x, 1.1, b.z); ok(b.hp < 100, 'and he can shoot again');
    a.hp = 100; a.armor = 100; ok(T.soak(a, 30) === 0 && a.svSh === 20 && a.armor === 100, 'it takes damage before the armor'); a.armor = 0;
    ok(near(T.soak(a, 50), 30, .01) && a.svSh === 0, 'what is over goes through'); ok(near(a.svShAt - Date.now(), 30000, 200), '30s from when it broke');
    A.emit('sshield'); await sleep(800); ok(a.svSh === 0, 'refused until then'); a.svShAt = 0; A.emit('sshield'); await sleep(800); ok(a.svSh === 50, 'then again');
    a.burnUntil = Date.now() + 1500; a.burnRate = 12; a.burnNext = Date.now(); a.burnBy = B.id; await sleep(300); ok(a.svSh === 38 && a.hp === 100, 'burning eats the shield first'); a.burnUntil = 0;
    await sleep(600); ok(a.svSh === 38, 'it does not run out by itself');
    a.hp = 100; await shot(B, a.x, 1.1, a.z); ok(near(a.svSh + a.hp, 138 - G.dmg, 12), 'a real rifle round takes from it (' + a.svSh + ' + ' + a.hp + ')');
    T.eliminate(room, a, true); ok(a.svSh === 0, 'gone when he dies');
  }
  if (PART === 'wall'){
    lob(A); await sleep(120); ok(room.grenades.some(g => g.wallGear), 'the gear is in the air'); await sleep(1100);
    ok(room.walls.length === 1 && last(B, 'swalls').length === 1, 'it sets where it lands'); const w = room.walls[0]; ok(w.y === 0 && w.hp[0] === 225 && w.hp[1] === 225 && w.z < a.z - 1, 'on the ground, ' + (a.z - w.z).toFixed(1) + 'm ahead, two halves of 225');
    const rs = w.rects.flat(), wide = Math.max(...rs.map(r => r.maxx)) - Math.min(...rs.map(r => r.minx)); ok(near(wide, 3, .01) && rs[0].maxy === 1.5, wide.toFixed(2) + 'm wide, ' + rs[0].maxy + 'm high, facing him');
    put(a, L.x + .7, 0, L.z, 0); put(b, L.x + .7, 0, L.z - 10, Math.PI); a.hp = 100; await shot(B, a.x, 1.1, a.z); ok(a.hp === 100 && w.hp[1] === 225 - G.dmg && w.hp[0] === 225, 'a round at him stops in the right half (' + w.hp + ')');
    b.hp = 100; await shot(A, b.x, 0.3, b.z); ok(w.hp[1] === 225 - G.dmg && b.hp === 100, 'his own stop in it too, and do it no harm');
    { const e = { x: a.x, y: 1.6, z: a.z }; b.volleyAt = 0; b.ammo[0].mag = 30; B.emit('fire', { w: 0, ox: b.x, oy: 2.2, oz: b.z, dx: 0, dy: -0.5, dz: a.z - b.z }); await sleep(80); ok(a.hp < 100, 'over the top of it he can be hit'); }
    a.hp = 100; for (let i = 0; i < 12 && w.hp[1] > 0; i++) await shot(B, a.x, 1.1, a.z); ok(w.hp[1] === 0 && w.hp[0] === 225 && w.rects[1].length === 0, 'the right half breaks alone'); a.hp = 100; await shot(B, a.x, 1.1, a.z); ok(a.hp < 100, 'and lets shots through there');
    put(a, L.x - .7, 0, L.z, 0); a.hp = 100; put(b, L.x - .7, 0, L.z - 10); const h0 = w.hp[0]; T.blastAt(room, w.x - .7, 0.2, w.z - 1, B.id, { radius: 5.5, full: 1.5, dmg: 90 }, Date.now(), 'x'); ok(a.hp === 100 && h0 - w.hp[0] === 180, 'a blast: he is covered, the wall takes double (' + (h0 - w.hp[0]) + ')');
    T.blastAt(room, w.x - .7, 0.2, w.z - 1, B.id, { radius: 5.5, full: 1.5, dmg: 90 }, Date.now(), 'x'); ok(room.walls.length === 0 && !room.rects.some(r => r.sw) && !room.rayBoxes.some(r => r.sw), 'both halves gone: nothing left in the world');
    lob(A); await sleep(1300); const w2 = room.walls[0]; ok(!!w2 && a.svShots.length === 2, 'the second charge'); lob(A); await sleep(1300); ok(room.walls.length === 1, 'a third is refused');
    a.svShots = []; lob(A, 3); await sleep(1300); lob(A, -3); await sleep(1300); ok(room.walls.length === 2 && !room.walls.includes(w2), 'at most two up: the oldest goes');
    const w3 = room.walls[0], f0 = w3.hp[0]; T.dropFire(room, w3.x, 0, w3.z, B.id, Date.now()); await sleep(2300); const pf = room.fires.length; ok(!w3.hp[0] || f0 - w3.hp[0] >= 22, pf + ' pool: fire eats it (' + (f0 - w3.hp[0]) + ' in about 2s)'); room.fires.length = 0;
    /* solid: he cannot walk through */
    for (const q of room.walls.slice()) q.until = 0; await sleep(100); ok(room.walls.length === 0, 'and it goes when its time is up');
    put(a, L.x, 0, L.z, Math.PI / 4); a.svShots = []; lob(A, 0, 0.01); await sleep(900); const w5 = room.walls[0]; ok(w5 && w5.rects[0].length === 6, 'at an angle: a row of small boxes');
    /* across it: from in front to behind along its facing */
    const nx = -Math.sin(w5.yaw), nz = -Math.cos(w5.yaw); let gap = 0; for (let d = -1.45; d <= 1.45; d += .05){ const px = w5.x + Math.cos(w5.yaw) * d, pz = w5.z - Math.sin(w5.yaw) * d; let hit = false; for (let k = -.4; k <= .4 && !hit; k += .01) hit = T.svWallAt(room, px + nx * k, pz + nz * k, 0); if (!hit) gap++; } ok(!gap, 'with no gaps in it');
    put(b, w5.x + nx * 1.2, 0, w5.z + nz * 1.2); b.moveAt = 0; for (let i = 0; i < 20; i++){ B.emit('state', { x: b.x - nx * .12, y: 0, z: b.z - nz * .12, yaw: 0, pitch: 0, st: 0, fl: 0, tp: b.tp }); await sleep(33); }
    const side = (b.x - w5.x) * nx + (b.z - w5.z) * nz; ok(side > 0.3, 'nobody walks through it (stopped ' + side.toFixed(2) + 'm in front)');
  }
  if (PART === 'cross'){                                                     // 典狱长's collar and light, 信标's spikes, against his wall and shield
    const aim = (p, q, y) => { const dx = q.x - p.x, dy = y - 1.5, dz = q.z - p.z, d = Math.hypot(dx, dy, dz); return { ox: p.x, oy: 1.5, oz: p.z, dx: dx / d, dy: dy / d, dz: dz / d }; };
    const face = (p, pitch) => { p.pitch = pitch; }, reset = () => { a.hp = b.hp = 100; a.svCh = null; a.svShots = []; a.gSpike = null; b.wLightAt = 0; b.gSpikes = []; room.collars.length = 0; for (const k of Object.keys(b)) if (/^wCollar/.test(k)) b[k] = Array.isArray(b[k]) ? [] : 0; };
    const collar = async () => { B.emit('wcollar', aim(b, a, 1.1)); await sleep(900); }, light = async () => { b.wLightUntil = Date.now() + 5000; b.wLightOn = true; b.wBurnAt = Date.now(); await sleep(700); b.wLightOn = false; }, spikes = async () => { B.emit('gspike', aim(b, a, 1.1)); await sleep(150); };
    put(a, L.x, 0, L.z, 0); put(b, L.x, 0, L.z - 5, Math.PI); face(b, -0.05);
    b.agent = 'warden'; reset(); await collar(); ok(a.hp < 100, 'open: the collar hurts him (' + a.hp + ')'); reset(); await light(); ok(a.hp < 100, 'and the light (' + a.hp.toFixed(1) + ')');
    reset(); A.emit('scharge'); await sleep(80); await collar(); ok(a.hp === 100 && a.svCh && a.svCh.hp < 225, 'behind the shield the collar stops in it'); const h0 = a.svCh && a.svCh.hp; await light(); ok(a.hp === 100 && a.svCh.hp < h0, 'and the light too');
    b.agent = 'beacon'; reset(); await spikes(); ok(a.hp < 100 && !!a.gSpike, 'open: spikes hit and bleed'); reset(); A.emit('scharge'); await sleep(80); await spikes(); ok(a.hp === 100 && !a.gSpike && a.svCh.hp < 225, 'behind the shield: neither');
    b.agent = 'garnier'; reset(); const W = () => T.robotWorld(room, Date.now()), mine = { owner: B.id, kind: 'emp', x: L.x, y: 0.3, z: L.z - 5 }, round = () => W().round(mine, [L.x, 1.1, L.z - 5], [0, 0, 1], 40, 9);
    a.svSh = 50; a.svRageUntil = Date.now() + 5000; A.emit('scharge'); await sleep(80); ok(!!a.svCh, 'shield, rage and charge all on'); W().emp(a, 5000, mine);
    ok(!a.svCh && !a.svSh && !a.svRageUntil && a.svShAt > Date.now() + 29000 && a.svRageAt > Date.now() + 80000, 'the EMP mine ends all three, their cooldowns start'); a.svShots = []; A.emit('scharge'); await sleep(80); ok(!a.svCh, 'and he cannot use them'); a.empUntil = 0; a.svShAt = 0;
    round(); ok(a.hp < 100, 'open: the tank hits him'); const wall = { by: A.id, owner: A.id, x: L.x, y: 0, z: L.z - 2.5, yaw: 0, team: a.team }; a.hp = 100;
    T.svWallSet(room, wall, Date.now()); const wt = round(); ok(a.hp === 100 && wt < 3 && room.walls[0].hp[0] + room.walls[0].hp[1] < 450, 'his wall stops its rounds and is worn by them (' + wt.toFixed(1) + 'm)');
    W().emp(a, 5000, mine); ok(!(a.empUntil > Date.now()), 'and the EMP'); room.walls[0].until = 0; await sleep(120); ok(!room.walls.length, 'gone when its time is up');
    reset(); T.svWallSet(room, { by: A.id, owner: A.id, x: L.x, y: 0, z: L.z - 2.5, yaw: 0, team: a.team }, Date.now()); a.st = 1; const w = room.walls[0]; ok(!!w, 'a wall between them, he crouches');
    await spikes(); ok(a.hp === 100 && !a.gSpike, 'the wall stops the spikes'); b.agent = 'warden'; reset(); await collar(); ok(a.hp === 100, 'and the collar'); ok(w.hp[0] + w.hp[1] < 450, 'which wears it (' + w.hp.map(v => Math.round(v)) + ')');
  }
  if (PART === 'charge'){
    A.emit('scharge'); await sleep(100); ok(a.svCh && a.svCh.hp === 225 && a.svShots.length === 1, 'behind a 225 shield, one charge used');
    a.hp = 100; await shot(B, a.x, 1.1, a.z); ok(a.hp === 100 && a.svCh.hp < 225 && n(B, 'sguard') === 1, 'a shot from the front stops in it (' + a.svCh.hp + ')'); 
    await shot(A, b.x, 1.1, b.z); ok(b.hp === 100, 'he cannot shoot');
    put(b, L.x, 0, L.z + 5, 0); await shot(B, a.x, 1.1, a.z); ok(a.hp < 100, 'one from behind hits him'); a.hp = 100; put(b, L.x + 5, 0, L.z, Math.PI / 2); await shot(B, a.x, 1.1, a.z); ok(a.hp < 100, 'and one from the side'); a.hp = 100;
    a.svCh.hp = 10; put(b, L.x, 0, L.z - 10, Math.PI); await shot(B, a.x, 1.1, a.z); ok(!a.svCh && near(a.hp, 110 - G.dmg, 12), 'when it breaks the charge is over, the rest goes through (hp ' + a.hp + ')'); a.hp = 100;
    A.emit('scharge'); await sleep(80); ok(!!a.svCh, 'the second charge'); put(b, L.x, 0, L.z - 5, Math.PI); A.emit('sbash'); await sleep(80); ok(b.hp === 100 && !!a.svCh, 'a click at 5m: nothing, and he runs on'); await sleep(650);
    put(b, L.x, 0, L.z - 3, Math.PI); A.emit('sbash'); await sleep(80); ok(b.hp === 65 && !a.svCh, 'at 3m: 35 damage, and the charge ends'); ok(near(b.z, L.z - 10, .1) && n(B, 'acknock') === 1, 'thrown 7m (' + (L.z - 3 - b.z).toFixed(1) + ')'); { const e = last(B, 'sblow'); ok(e.t === B.id && near(e.z, L.z - 3, .1) && near(e.yaw, 0, .01), 'everyone is told who it hit and where'); } ok(last(B, 'daze').ms === 1000 && last(B, 'daze').soft === 1, 'stunned 1s');
    A.emit('scharge'); await sleep(80); ok(!a.svCh, 'a third is refused'); a.svShots = []; A.emit('scharge'); await sleep(80); A.emit('scharge', { off: 1 }); await sleep(80); ok(!a.svCh, 'let go: it ends'); a.svShots = []; A.emit('scharge'); await sleep(4150); ok(!a.svCh, 'and by itself after 4s');
    /* as fast as he goes, the server lets it stand */
    a.svShots = []; put(a, L.x, 0, L.z + 5, 0); a.moveAt = 0; A.emit('scharge'); let z = L.z + 5; const t0 = Date.now(); let tl = t0; while (Date.now() - t0 < 900){ await sleep(33); const now = Date.now(); z -= S.charge.both * (now - tl) / 1000; tl = now; A.emit('state', { x: L.x, y: 0, z, yaw: 0, pitch: 0, st: 0, fl: 0, tp: a.tp }); } await sleep(100); ok(near(a.z, z, .5), '17 m/s is accepted (' + (L.z + 5 - a.z).toFixed(1) + 'm in 0.9s)');
  }
  if (PART === 'rage'){
    A.emit('srage'); await sleep(80); ok(a.hp === 175 && n(B, 'sroar') === 1, '+75 HP'); const r = last(A, 'sineva'); ok(near(r.rage, 30000, 300) && near(r.rageIn, 120000, 300), '30s, then 90s');
    ok(near(T.soak(a, 50), 35, .01), '30% less damage'); T.hitBy(a, B.id); await sleep(60); ok(n(A, 'ssense') >= 1 && last(A, 'ssense').id === B.id, 'he feels who hit him');
    a.svSh = 50; ok(T.soak(a, 50) === 0 && near(a.svSh, 15, .01), 'rage first, then the chest shield'); a.svSh = 0;
    A.emit('srage'); await sleep(60); ok(a.hp === 175, 'not twice'); await shot(A, b.x, 1.1, b.z); ok(b.hp < 100, 'guns still fire');
    a.svRageUntil = Date.now(); await sleep(120); ok(a.hp === 100 && !a.svRageUntil, 'over: the extra HP goes'); ok(near(T.soak(a, 50), 50, .01), 'and the damage is normal');
    A.emit('srage'); await sleep(60); ok(a.hp === 100, 'on cooldown'); a.hp = 40; a.svRageAt = 0; A.emit('srage'); await sleep(60); ok(a.hp === 115, 'at 40 HP it gives 115'); a.svRageUntil = Date.now(); await sleep(120); ok(a.hp === 100, 'back to 100');
  }
  if (PART === 'blows'){
    const blow = async (d, y = 0) => { b.hp = 100; b.dazeUntil = 0; put(a, L.x, y, L.z, 0); put(b, L.x, y, L.z - 1.8, Math.PI); a.svHitAt = 0; B.got.daze = []; A.emit('sstrike', d); await sleep(70); return { dmg: 100 - b.hp, go: L.z - 1.8 - b.z, ms: (last(B, 'daze') || {}).ms }; };
    let r = await blow({}); ok(r.dmg === 0, 'no blows without the rage'); A.emit('srage'); await sleep(80);
    const is = (r, d, g, ms, name) => ok(r.dmg === d && near(r.go, g, .06) && r.ms === ms, `${name}: ${r.dmg} damage, ${r.go.toFixed(1)}m, ${r.ms}ms`);
    is(await blow({}), 25, 1, 300, 'gun strike'); is(await blow({ kick: 1 }), 30, 2, 600, 'kick'); is(await blow({ air: 1 }), 25, 1, 300, 'flying from the ground is just a strike');
    is(await blow({ air: 1 }, 1), 40, 1.5, 300, 'flying strike'); is(await blow({ kick: 1, air: 1 }, 1), 50, 4, 1000, 'flying kick');
    put(b, L.x, 0, L.z - 2.6); b.hp = 100; a.svHitAt = 0; put(a, L.x, 0, L.z, 0); A.emit('sstrike', {}); await sleep(70); ok(b.hp === 100, 'not at 2.6m'); put(b, L.x, 0, L.z + 1.5); a.svHitAt = 0; A.emit('sstrike', {}); await sleep(70); ok(b.hp === 100, 'nor behind him');
    put(b, L.x, 0, L.z - 1.8); a.svHitAt = 0; A.emit('sstrike', {}); A.emit('sstrike', {}); await sleep(90); ok(b.hp === 75, 'two at once count as one');
    /* a wall behind them stops the throw */
    b.hp = 100; const box = { minx: L.x - 2, maxx: L.x + 2, minz: L.z - 4.2, maxz: L.z - 4, miny: 0, maxy: 3 }; room.rects.push(box); room.rayBoxes.push(box); r = await blow({ kick: 1, air: 1 }, 0.5); ok(r.go < 1.8 && r.go > 1.2, 'thrown at a wall they stop at it (' + r.go.toFixed(1) + 'm)');
    const box2 = { minx: L.x - 2, maxx: L.x + 2, minz: L.z - 1.1, maxz: L.z - 1, miny: 0, maxy: 3 }; room.rects.push(box2); room.rayBoxes.push(box2); r = await blow({}); ok(r.dmg === 0, 'and no blow goes through one');
    for (const l of [room.rects, room.rayBoxes]) for (const q of [box, box2]) l.splice(l.indexOf(q), 1);
    b.hp = 20; put(b, L.x, 0, L.z - 1.8); a.svHitAt = 0; const k = a.kills; A.emit('sstrike', {}); await sleep(80); ok(a.kills === k + 1 && last(A, 'kill').byId === A.id, 'a kill with it is his');
  }
  if (mission){
    A.emit('srage'); await sleep(80); b.team = a.team; b.hp = 100; put(b, L.x, 0, L.z - 1.8); a.svHitAt = 0; A.emit('sstrike', {}); await sleep(80); ok(b.hp === 100, 'a teammate is not hit'); put(b, L.x + 4, 0, L.z + 5);
    const s = [...room.players.values()].find(q => q.npc); ok(!!s, 'a soldier to try'); if (s){ s.hp = 100; s.x = L.x; s.z = L.z - 1.8; a.svHitAt = 0; put(a, L.x, 0, L.z, 0); if (s.hist) s.hist.length = 0; const x0 = s.tp; A.emit('sstrike', { kick: 1 }); await sleep(60); ok(s.hp === 70 && s.tp === x0 && !s.dazeUntil, 'the soldier takes 30 and nothing else (hp ' + s.hp + ')');
      a.svRageUntil = 0; a.hp = 100; T.svWallSet(room, { x: L.x, y: 0.1, z: L.z - 2, yaw: 0, by: A.id }, Date.now()); const w = room.walls[0], h = w.hp[0] + w.hp[1]; s.x = L.x; s.z = L.z - 8; const t0 = a.hp; for (let i = 0; i < 6; i++) T.soldierShot(room, { ...s, y: 0 }, { ...a, y: -0.5 }, { spread: 0, range: 90, dmg: 14, w: 0 }); ok(w.hp[0] + w.hp[1] < h && a.hp === t0, "soldiers' shots stop in the wall (" + (h - w.hp[0] - w.hp[1]) + ')');
      T.blastAt(room, w.x, 0.2, w.z - 1, B.id, { radius: 5.5, full: 1.5, dmg: 90 }, Date.now(), 'x'); const h2 = w.hp[0]; ok(h2 > 100, "a teammate's blast does it no harm"); }
  }
  ok(!n(A, 'fell') && !n(B, 'fell'), 'nobody fell');
  log((fails ? fails + ' FAILED' : 'all good') + ' - ' + PART); process.exit(fails ? 1 : 0);
})().catch(e => { log('CRASH ' + PART, e); process.exit(2); });

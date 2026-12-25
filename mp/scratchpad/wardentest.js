/* 典狱长 WARDEN on the real server (robots.js WARDEN). One part per run, each
   under 30s, on its own port, so they can go side by side:
     node scratchpad/wardentest.js grip|collar|rage|light|mission */
const PART = process.argv[2] || 'grip', PARTS = ['grip', 'collar', 'rage', 'light', 'mission'];
process.env.PORT = String(8330 + PARTS.indexOf(PART));
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const log = console.log; console.log = () => {};
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, WARDEN, GUNS, soak, shootRobot, ROBOTS };\n', file);
const T = m.exports.__t, W = T.WARDEN, { io } = require('socket.io-client'), URL = 'http://localhost:' + process.env.PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms)), near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6);
let fails = 0; const ok = (c, msg) => { log((c ? 'ok   ' : 'FAIL ') + PART + ': ' + msg); if (!c) fails++; };
(async () => {
  await sleep(300);
  const mission = PART === 'mission', code = (await (await fetch(URL + '/rooms/new' + (mission ? '?map=works&mode=mission' : ''))).json()).code;
  const join = (n, agent) => new Promise(res => { const s = io(URL, { auth: { room: code, tok: n + Date.now(), agent }, transports: ['websocket'] }); s.got = {};
    for (const e of ['warden', 'wcfly', 'wcend', 'wslow', 'wshock', 'wburn', 'wragefx', 'wbeam', 'impact', 'kill', 'hurt']) s.on(e, d => (s.got[e] = s.got[e] || []).push(d));
    s.on('welcome', () => res(s)); });
  const A = await join('A', 'warden'), B = await join('B', 'blast'), room = T.rooms.get(code), P = s => room.players.get(s.id), n = (s, e) => (s.got[e] || []).length, last = (s, e) => s.got[e][s.got[e].length - 1];
  for (let i = 0; i < 100 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the round is live, and he is ' + P(A).agent); await sleep(200);
  const clear = (x, z, r) => !room.rects.some(q => q.maxy > 0.05 && x + r > q.minx && x - r < q.maxx && z + r > q.minz && z - r < q.maxz);
  let L = null; for (let x = -50; x < 50 && !L; x += 2) for (let z = -50; z < 50 && !L; z += 2){ let g = true; for (let k = -4; k <= 14 && g; k++) g = clear(x, z - k, 2.5); if (g) L = { x, z }; }
  ok(!!L, 'found an open lane'); if (!L) process.exit(1);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; p.vx = p.vz = 0; p.lo = 0; p.st = 0; p.stateAt = 0; if (p.hist) p.hist.length = 0; };
  const a = P(A), b = P(B); put(a, L.x, 0, L.z); put(b, L.x, 0, L.z - 10); a.yaw = a.pitch = 0; a.armor = b.armor = 0; for (const q of [a, b]) if (!q.guns.includes(0)) q.guns.push(0); await sleep(150);
  const aim = (o, t, y) => ({ ox: o.x, oy: 1.7, oz: o.z, dx: t.x - o.x, dy: (t.y || 0) + y - 1.7, dz: t.z - o.z });
  const shot = (S, o, t) => { const q = aim(o, t, 1.1), l = Math.hypot(q.dx, q.dy, q.dz); S.emit('fire', { ox: q.ox, oy: q.oy, oz: q.oz, dx: q.dx / l, dy: q.dy / l, dz: q.dz / l, w: 0, m: 1 }); };
  const wall = (z0, z1, top) => { const q = { minx: L.x - 6, maxx: L.x + 6, minz: z0, maxz: z1, miny: 0, maxy: top }; room.rayBoxes.push(q); return () => room.rayBoxes.splice(room.rayBoxes.indexOf(q), 1); };

  if (PART === 'grip'){
    ok(near(T.soak(a, 100, false, b), 90), 'a shot from 10m: 90 of 100'); put(b, L.x, 0, L.z - 5); ok(near(T.soak(a, 100, false, b), 70), 'from 5m: 70');
    put(b, L.x, 0, L.z - 9); ok(near(T.soak(a, 100, false, b, true), 70), 'a blade: 70'); ok(near(T.soak(a, 100), 90), 'poison, fire and the rest: 90'); ok(near(T.soak(b, 100, false, a), 100), 'and he deals no more than anyone');
    put(b, L.x, 0, L.z - 10); a.hp = b.hp = 100; shot(B, b, a); await sleep(250); const d1 = 100 - a.hp; b.hp = 100; shot(A, a, b); await sleep(250); const d2 = 100 - b.hp;
    ok(d1 > 0 && d2 > 0 && near(d1 / d2, 0.9, 0.02), 'real shots, 10m: he loses ' + d1.toFixed(1) + ', deals ' + d2.toFixed(1));
    ok(n(B, 'wslow') === 1 && B.got.wslow[0].k === 0.8 && B.got.wslow[0].ms === 1000, 'whoever he shoots is 20% slower for 1s'); ok(!n(A, 'wslow'), 'nobody else slows him');
    put(b, L.x, 0, L.z - 1.6); a.hp = b.hp = 1000; await sleep(700); A.emit('melee', { ox: a.x, oy: 1.6, oz: a.z, dx: 0, dy: 0, dz: -1, step: 0 }); await sleep(300); ok(b.hp < 1000 && n(B, 'wslow') === 2, 'his blade slows too (' + (1000 - b.hp) + ')');
    B.emit('melee', { ox: b.x, oy: 1.6, oz: b.z, dx: 0, dy: 0, dz: 1, step: 0 }); await sleep(300); ok(near((1000 - a.hp) / (1000 - b.hp), 0.7, 0.02), 'the same cut on him: ' + (1000 - a.hp).toFixed(1));
    put(a, L.x + 1, 0, L.z); a.hp = 100; a.burnUntil = Date.now() + 1200; a.burnRate = 10; a.burnNext = Date.now(); a.burnBy = B.id; await sleep(500); ok(near((100 - a.hp) % 9, 0, 1e-6) && a.hp < 100, 'a burn of 10 does 9 (' + (100 - a.hp) + ')');
  }
  if (PART === 'collar'){
    const thr = (y, t = b) => A.emit('wcollar', Object.assign({ id: 7 }, aim(a, t, y))); b.hp = 100; thr(1.1); await sleep(60); ok(n(B, 'wcfly') === 1 && !n(A, 'wcfly'), 'others see it fly'); ok(b.hp === 100, 'it takes time to get there'); await sleep(500);
    ok(b.hp === 70 && last(A, 'wcend').t === B.id && last(A, 'wcend').id === 7, 'it bites: 30 (hp ' + b.hp + ')'); ok(n(B, 'wshock') === 1 && B.got.wshock[0].ms === 3000, 'slowed and shocked for 3s'); ok(!n(B, 'wslow'), 'and not by the grip as well');
    ok(near(last(A, 'warden').collar, 20000, 300), '20s cooldown'); thr(1.1); await sleep(500); ok(b.hp === 70 && n(B, 'wcfly') === 1, 'refused until then');
    a.wCollarAt = 0; const un = wall(L.z - 6, L.z - 5, 4); thr(1.1); await sleep(600); ok(b.hp === 70 && last(A, 'wcend').t === null && near(last(A, 'wcend').z, L.z - 5, 0.1), 'a wall stops it'); un();
    a.wCollarAt = 0; A.emit('wcollar', { id: 8, ox: a.x, oy: 1.7, oz: a.z, dx: 0, dy: 1, dz: 0 }); await sleep(1500); ok(last(A, 'wcend').id === 8 && !room.collars.length, 'thrown at the sky it is gone after 40m');
    /* tracking: a little, not a lot */
    const at = (x, z) => ({ x: L.x + x, y: 0, z: L.z + z }), go = async (x, z, t) => { put(b, L.x + x, 0, L.z + z); b.hp = 100; a.wCollarAt = 0; await sleep(80); thr(1.1, t); await sleep(700); return 100 - b.hp; };
    ok(await go(1.3, -10, at(0, -10)) === 30, 'aimed 1.3m wide at 10m: it bends onto him'); ok(await go(3.5, -10, at(0, -10)) === 0, 'aimed 3.5m wide: it does not');
    /* the shock where it breaks */
    const un2 = wall(L.z - 9, L.z - 8, 4); ok(await go(2.2, -7.6, at(0, -8)) === 15 && last(B, 'wshock').ms === 1500, 'breaks on a wall 2.2m from him: 15, slowed 1.5s'); 
    ok(await go(-3.2, -7.6, at(0, -8)) === 0, '3.2m from him: nothing'); ok(await go(0, -10, at(0, -8)) === 0, 'behind that wall: nothing'); un2(); put(b, L.x, 0, L.z - 10); await sleep(80);
    a.wCollarAt = 0; b.hp = 20; const k = a.kills; thr(1.1); await sleep(600); ok(!b.alive && a.kills === k + 1 && last(A, 'kill').byId === A.id, 'it can kill, and the kill is his');
  }
  if (PART === 'rage'){
    A.emit('wrage'); const t0 = Date.now(); await sleep(150); ok(n(B, 'wragefx') === 1, 'others see it'); ok(near(T.soak(b, 100, false, a), 130), 'he deals 130 of 100');
    ok(near(T.soak(a, 100, false, b), 63), 'takes 63 of 100 from far'); put(b, L.x, 0, L.z - 4); ok(near(T.soak(a, 100, false, b), 49), 'and 49 up close'); put(b, L.x, 0, L.z - 10);
    { const r = { alive: true, hp: 1000, type: 'dog', shield: 0 }; let got = null; const f = T.ROBOTS.damageRobot; T.ROBOTS.damageRobot = (q, d) => { got = d; }; T.shootRobot(room, r, 50, a, 0, 0, 0); T.ROBOTS.damageRobot = f; ok(near(got, 65), 'robots he hits take 65 of 50'); }
    /* the server must accept 1.3x the fire rate, and no more than it used to without */
    const G = T.GUNS[0], burst = async () => { b.hp = 1e6; a.volleyAt = 0; const c0 = n(A, 'impact'); const gap = G.fireRate / 1.3; let next = Date.now(); for (let i = 0; i < 10; i++){ shot(A, a, b); next += gap; await sleep(Math.max(0, next - Date.now())); } await sleep(200); return n(A, 'impact') - c0; };
    const got = await burst(); ok(got >= 9, 'fires 1.3x as fast: ' + got + ' of 10 counted');
    ok(near(last(A, 'warden').rageAt, 34000, 300), 'back 30s after it ends'); await sleep(Math.max(0, t0 + 4200 - Date.now())); ok(near(T.soak(b, 100, false, a), 100) && near(T.soak(a, 100, false, b), 90), 'over after 4s');
    A.emit('wrage'); await sleep(200); ok(n(B, 'wragefx') === 1 && a.wRageUntil < Date.now(), 'refused while it recharges');
  }
  if (PART === 'light'){
    b.hp = 1000; const C = T.ROBOTS.wardenCone, o = { x: 0, y: 1.7, z: 0 }, d = { x: 0, y: 0, z: -1 };
    ok(C(o, d, 4.3, 1.7, -40) && !C(o, d, 4.6, 1.7, -40) && C(o, d, 1.3, 1.7, -10) && !C(o, d, 1.6, 1.7, -10) && !C(o, d, 0, 1.7, -40.5) && !C(o, d, 0, 1.7, 1), 'the cone: 40m long, 8m wide at its end (and 0.4m of body)');
    A.emit('wlight'); const t0 = Date.now(); await sleep(2100); const h1 = 1000 - b.hp; ok(near(h1, 30, 7.6), '2s in the light: ' + h1); ok(n(B, 'wburn') >= 3, 'he feels it'); ok(n(B, 'wbeam') >= 10, 'others see the beam (' + n(B, 'wbeam') + ')'); ok(!n(B, 'wslow'), 'it does not slow');
    const un = wall(L.z - 6, L.z - 5, 4); await sleep(100); const h2 = b.hp; await sleep(1100); ok(b.hp === h2, 'behind a wall: no burn'); un();
    const low = wall(L.z - 6, L.z - 5, 1.45); await sleep(1100); ok(b.hp < h2, 'only his head over it: burned'); low();
    put(b, L.x + 2, 0, L.z - 10); await sleep(60); const h3 = b.hp; await sleep(1100); ok(b.hp === h3, '2m to the side at 10m: outside'); put(b, L.x, 0, L.z - 10);
    while (Date.now() - t0 < 8300) await sleep(50); ok(!a.wLightOn && last(B, 'wbeam').off === 1 && near(last(A, 'warden').lightAt, 45000, 400), 'out after 8s, back 45s later'); const h4 = b.hp; await sleep(700); ok(b.hp === h4, 'and no more burn');
    A.emit('wlight'); await sleep(200); ok(!a.wLightOn, 'refused while it cools'); a.wLightAt = 0; A.emit('wlight'); await sleep(900); A.emit('wlightoff'); await sleep(150); ok(!a.wLightOn && near(last(A, 'warden').lightAt, 45000, 400), 'put away early: the 45s start then');
    a.wLightAt = 0; b.hp = 5; const k = a.kills; A.emit('wlight'); await sleep(700); ok(!b.alive && a.kills === k + 1, 'it can kill, and the kill is his');
  }
  if (mission){
    b.team = a.team; a.hp = b.hp = 100; A.emit('wcollar', Object.assign({ id: 1 }, aim(a, b, 1.1))); A.emit('wlight'); await sleep(1300); ok(b.hp === 100 && !n(B, 'wshock') && !n(B, 'wburn'), 'the collar and the light do nothing to a teammate');
    const s = [...room.players.values()].find(q => q.npc); ok(!!s, 'a soldier to try'); put(b, L.x + 4, 0, L.z + 3); a.wCollarAt = 0; s.armor = 0; const hp = s.hp = 500, hold = setInterval(() => { put(s, L.x, 0, L.z - 10); put(a, L.x, 0, L.z); a.yaw = a.pitch = 0; a.hp = b.hp = 100; }, 20);
    await sleep(1100); const h = hp - s.hp; ok(h >= 7.5, 'the light burns the soldier (' + h + ')'); A.emit('wlightoff'); await sleep(200); const h1 = s.hp; A.emit('wcollar', Object.assign({ id: 2 }, aim(a, { x: L.x, z: L.z - 10 }, 1.1))); await sleep(600); ok(h1 - s.hp === 30, 'the collar takes 30 (' + (h1 - s.hp) + ')');
    ok(!s.shockUntil && !s.dazeUntil && s.alive, 'and nothing else touches him'); clearInterval(hold);
  }
  log((fails ? fails + ' FAILED' : 'all good') + ' - ' + PART); process.exit(fails ? 1 : 0);
})().catch(e => { log('CRASH ' + PART, e); process.exit(2); });

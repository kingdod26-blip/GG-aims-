/* 曼巴 MAMBA on the real server (robots.js MAMBA). One part per run, each
   about 25s or less, on its own port, so they can go side by side:
     node scratchpad/mambatest.js poison|self|smoke|jump|mission|hurt */
const PART = process.argv[2] || 'poison', PARTS = ['poison', 'self', 'smoke', 'jump', 'mission', 'hurt'];
process.env.PORT = String(8310 + PARTS.indexOf(PART));
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const log = console.log; console.log = () => {};
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, MAMBA, BODY_H, soak, poisonMul };\n', file);
const T = m.exports.__t, M = T.MAMBA, { io } = require('socket.io-client'), URL = 'http://localhost:' + process.env.PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { log((c ? 'ok   ' : 'FAIL ') + PART + ': ' + msg); if (!c) fails++; };
(async () => {
  await sleep(300);
  const mission = PART === 'mission', code = (await (await fetch(URL + '/rooms/new' + (mission ? '?map=works&mode=mission' : ''))).json()).code;
  const join = (n, agent) => new Promise(res => { const s = io(URL, { auth: { room: code, tok: n + Date.now(), agent }, transports: ['websocket'] }); s.got = {};
    for (const e of ['mamba', 'mpoison', 'mheal', 'mgiddy', 'mdartfx', 'msmokefx', 'mboostfx', 'impact', 'kill', 'fell']) s.on(e, d => (s.got[e] = s.got[e] || []).push(d));
    s.on('welcome', () => res(s)); });
  const A = await join('A', 'mamba'), B = await join('B', 'blast'), room = T.rooms.get(code), P = s => room.players.get(s.id), n = (s, e) => (s.got[e] || []).length;
  for (let i = 0; i < 100 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the round is live, and he is ' + P(A).agent); await sleep(200);
  /* an open 14m lane for the two of them */
  const clear = (x, z, r) => !room.rects.some(q => q.maxy > 0.05 && x + r > q.minx && x - r < q.maxx && z + r > q.minz && z - r < q.maxz);
  let L = null; for (let x = -50; x < 50 && !L; x += 2) for (let z = -50; z < 50 && !L; z += 2){ let g = true; for (let k = -4; k <= 14 && g; k++) g = clear(x, z - k, 2); if (g) L = { x, z }; }
  ok(!!L, 'found an open lane'); if (!L) process.exit(1);
  const put = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; p.vx = p.vz = 0; p.lo = 0; p.st = 0; p.stateAt = 0; if (p.hist) p.hist.length = 0; };
  const a = P(A), b = P(B); put(a, L.x, 0, L.z); put(b, L.x, 0, L.z - 10); await sleep(150);
  const dart = (k, y, t = b) => { const o = { x: a.x, y: 1.7, z: a.z }; A.emit('mdart', { k, ox: o.x, oy: o.y, oz: o.z, dx: t.x - o.x, dy: (t.y || 0) + y - o.y, dz: t.z - o.z }); };

  if (PART === 'poison'){
    b.hp = 100; dart('poison', 1.1); await sleep(300);
    ok(b.hp === 100 && n(B, 'mpoison') === 1 && B.got.mpoison[0].ms === 8000 && !B.got.mpoison[0].blind, 'body hit: poisoned 8s, not blinded');
    await sleep(2900); ok(b.hp === 70, '3s in: 30 gone (hp ' + b.hp + ')');
    await sleep(6000); ok(b.hp === 20, 'after 9s: 80 in all (hp ' + b.hp + ')');
    b.hp = 100; dart('poison', 1.7); await sleep(300); ok(B.got.mpoison[1] && B.got.mpoison[1].blind === 10000, 'head hit: blinded 10s');
    b.hp = 15; const k0 = a.kills; await sleep(2300); ok(!b.alive || n(A, 'kill') === 1, 'poison can kill'); ok(a.kills === k0 + 1 && A.got.kill[0].byId === A.id, 'and the kill is his');
  }
  if (PART === 'self'){
    a.hp = 50; A.emit('minject', { k: 'heal' }); await sleep(250); ok(a.hp === 80 && n(A, 'mheal') === 1, 'heal dart: +30 at once (hp ' + a.hp + ')');
    await sleep(4300); ok(a.hp === 100, 'then +20 over 4s (hp ' + a.hp + ')');
    A.emit('minject', { k: 'heal' }); await sleep(200); ok(a.hp === 100, 'never over full health');
    A.emit('minject', { k: 'poison' }); await sleep(100); ok(a.mDarts.poison.length === 0, 'the gun has to cycle between darts');
    await sleep(900); a.mHeal = null; A.emit('minject', { k: 'poison' }); await sleep(4400); ok(a.hp === 70, 'his own poison: 15 every 2s (hp ' + a.hp + ')');
    await sleep(4400); ok(a.hp === 40, '60 in all (hp ' + a.hp + ')'); ok(A.got.mpoison[0].self === 1 && !A.got.mpoison[0].blind, 'only the damage');
    const h0 = b.hp = 50; dart('heal', 1.1); await sleep(300); ok(b.hp === h0 && !n(B, 'mheal'), 'a heal dart does nothing to an opponent');
    ok(a.mDarts.heal.length === 3, 'three heal darts gone'); await sleep(900); a.hp = 40; A.emit('minject', { k: 'heal' }); await sleep(300); ok(a.hp === 40, 'a fourth is refused');
    const back = Math.min(...A.got.mamba[A.got.mamba.length - 1].healQ); ok(back > 2000 && back < 8000, 'the first comes back 20s after its shot (' + Math.round(back / 100) / 10 + 's left)');
    a.mDarts.heal[0] = Date.now() - M.sting.cdMs - 1; A.emit('minject', { k: 'heal' }); await sleep(300); ok(a.hp === 70, 'and can be used again then');
  }
  if (PART === 'smoke'){
    const lob = () => A.emit('msmoke', { ox: a.x, oy: 1.5, oz: a.z, vx: 0, vy: 0, vz: 0 });
    lob(); await sleep(150); ok(room.grenades.some(g => g.giddy), 'the canister is in the air'); await sleep(1500);
    ok(room.giddy.length === 1 && n(B, 'msmokefx') === 1, 'it opens'); const c = room.giddy[0], t0 = Date.now(); ok(c.y < 0.1, 'on the ground');
    put(b, c.x + 2.7, 0, c.z); await sleep(500); ok(!n(B, 'mgiddy'), '2.7m from the middle: nothing');
    put(b, c.x + 2.3, 0, c.z); await sleep(1100); const g1 = n(B, 'mgiddy'); ok(g1 >= 3 && B.got.mgiddy[0].ms === 2000, 'inside: giddy, renewed while there (' + g1 + ')');
    put(a, c.x, 0, c.z); await sleep(500); ok(!n(A, 'mgiddy'), 'it does nothing to him');
    put(b, c.x + 6, 0, c.z); await sleep(400); const g2 = n(B, 'mgiddy'); await sleep(700); ok(n(B, 'mgiddy') === g2, 'outside: no more, 2s left to run');
    lob(); await sleep(150); lob(); await sleep(150); ok(a.mSmokes.length === 1, 'one charge, a second is refused'); ok(b.hp === 100, 'no damage');
    while (Date.now() - t0 < 10500) await sleep(100); ok(!room.giddy.includes(c), 'gone after 10s');
  }
  if (PART === 'jump'){
    const st = (x, y, z, fl) => A.emit('state', { x, y, z, yaw: 0, pitch: 0, st: 0, fl: fl || 0 });
    /* a jump with the game's own gravity from height y0, down to the floor under him */
    const jump = async (vy, y0, boost) => { put(a, L.x, y0, L.z); a.fallPeak = y0; a.moveAt = 0; let y = y0, top = y0; if (boost) A.emit('mboost');
      while (y > 0 || vy > 0){ y = Math.max(0, y + vy * 0.033 - 12 * 0.033 * 0.033); vy -= 24 * 0.033; top = Math.max(top, y); st(L.x, y, L.z); await sleep(33); if (y <= 0) break; }
      for (let i = 0; i < 6; i++){ st(L.x, 0, L.z); await sleep(33); } await sleep(150); return top; };
    const top = await jump(M.boost.rise, 0, true); ok(Math.abs(top - 2.5 * 10.5 * 10.5 / 48) < 0.25, 'the boosted jump tops out at ' + top.toFixed(2) + 'm, 2.5x a jump'); ok(!n(A, 'fell'), 'and lands free');
    ok(n(B, 'mboostfx') === 1 && a.mBoosts.length === 1, 'others see it; one of two charges used');
    A.got.fell = []; await jump(M.boost.rise, 0, true); ok(!n(A, 'fell') && a.mBoosts.length === 2, 'the second charge works straight after');
    a.hp = 100; const t2 = await jump(M.boost.rise, 0, true); ok(n(A, 'fell') === 1, 'refused while it recharges: a ' + t2.toFixed(1) + 'm fall counts as one (' + (A.got.fell || []).map(f => f.dmg) + ')');
    { const back = Math.min(...A.got.mamba[A.got.mamba.length - 1].boostQ); await sleep(Math.max(0, a.mBoosts[0] + 6050 - Date.now())); A.got.fell = []; await jump(M.boost.rise, 0, true); ok(!n(A, 'fell') && back <= 6000, 'the first is back 6s after its jump'); }
    a.mBoosts = []; a.hp = 100; A.got.fell = []; await jump(M.boost.rise, 7, true);
    ok(n(A, 'fell') === 1 && A.got.fell[0].h < 7.6 && A.got.fell[0].h > 6.4, 'from 7m up, landing lower: only those 7m count (' + JSON.stringify(A.got.fell) + ')');
    /* the long leap: as fast as he goes, the server lets it stand */
    a.mBoosts = []; put(a, L.x, 0, L.z + 3); a.moveAt = 0; let z = L.z + 3, y = 0, vy = M.boost.rise; A.emit('mboost');
    for (let i = 0; i < 17; i++){ z -= 9 * 0.033; y = Math.max(0, y + vy * 0.033); vy -= 24 * 0.033; st(L.x, y, z); await sleep(33); }
    ok(Math.abs(a.z - z) < 0.6, 'boosting while running, ' + (L.z + 3 - z).toFixed(1) + 'm is accepted');
  }
  if (PART === 'hurt'){
    /* a real shot from B, before and after A is poisoned */
    b.owned && (b.owned[0] = true); b.w = 0;
    ok(T.soak(b, 50) === 50, 'not poisoned: a 50 hit is 50');
    b.hp = 100; b.armor = 0; dart('poison', 1.1); await sleep(300); ok(b.mPoison && Math.abs(T.soak(b, 50) - 60) < 1e-9, 'hit by the dart: a 50 hit is 60');
    b.armor = 100; ok(T.soak(b, 50) === 0 && Math.abs(b.armor - 40) < 1e-9, 'armor takes the 60 too'); b.armor = 0;
    await sleep(1000); ok(b.hp === 90, 'the poison itself is still 10 a second');
    b.burnUntil = Date.now() + 1500; b.burnRate = 5; b.burnNext = Date.now(); b.burnBy = A.id; const p0 = b.mPoison.left, h0 = b.hp; await sleep(700); const poi = (p0 - (b.mPoison ? b.mPoison.left : 0)) * 10, burn = h0 - b.hp - poi;
    ok(burn > 0 && Math.abs(burn / 6 - Math.round(burn / 6)) < 1e-6, 'a burn of 5 does 6 (' + burn.toFixed(1) + ')');
    b.hp = 1000; await sleep(7200); ok(!b.mPoison && T.poisonMul(b) === 1, 'back to normal after 8s');
    a.hp = 100; A.emit('minject', { k: 'poison' }); await sleep(300); ok(Math.abs(T.soak(a, 50) - 60) < 1e-9, 'injected himself: the same'); 
    ok(T.poisonMul({ npc: true, mPoison: {} }) === 1, 'soldiers are left out');
  }
  if (mission){
    b.team = a.team; a.hp = b.hp = 100; dart('poison', 1.1); await sleep(300); ok(!n(B, 'mpoison') && !b.mPoison, 'poison passes a teammate');
    b.hp = 40; await sleep(900); dart('heal', 1.1); await sleep(300); ok(b.hp === 70 && n(B, 'mheal') === 1, 'a heal dart heals him: +30 (hp ' + b.hp + ')');
    await sleep(4300); ok(b.hp === 90, 'then +20 (hp ' + b.hp + ')');
    const s = [...room.players.values()].find(q => q.npc); ok(!!s, 'a soldier to try'); put(b, L.x + 4, 0, L.z + 3);
    const hp = s.hp, hold = setInterval(() => { put(s, L.x, 0, L.z - 10); a.hp = b.hp = 100; }, 20); await sleep(150); dart('poison', 1.1, s); await sleep(300); ok(!!s.mPoison, 'poisoned');
    await sleep(2900); ok(hp - s.hp === 30, 'the soldier loses 10 a second (' + (hp - s.hp) + ' in 3s)'); ok(!s.shockUntil && !s.dazeUntil && !s.giddyTold, 'and nothing else touches him');
    room.giddy.push({ x: s.x, y: 0, z: s.z, by: A.id, until: Date.now() + 5000 }); await sleep(600); ok(!s.giddyTold, 'nor does the smoke'); clearInterval(hold);
  }
  log((fails ? fails + ' FAILED' : 'all good') + ' - ' + PART); process.exit(fails ? 1 : 0);
})().catch(e => { log('CRASH ' + PART, e); process.exit(2); });

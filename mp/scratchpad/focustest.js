/* Aseed's G (focus) and the med kit (T), on the real server (2026-12-05).
   Checks: focus answers with its 4s and 29s; a second ask on cooldown is
   refused; a shot within 80m during focus is pushed to him (fHeard), one at
   100m is not; a kill during focus makes G ready and gives +30 HP over 100;
   the extra goes when the 4s end; the med kit heals ~10/s, waits 3s after a
   hit, stops at full and when let go; the potion heals 60.
   node scratchpad/focustest.js */
process.env.PORT = process.env.PORT || '8297';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') +
  '\n;module.exports.__t = { rooms, eliminate, noiseMade, FOCUS, MEDKIT, FLASK };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

(async () => {
  await sleep(500);
  const code = (await (await fetch(`http://localhost:${process.env.PORT}/rooms/new`)).json()).code;
  const join = (name, tok, agent) => new Promise(res => {
    const s = ioc(`http://localhost:${process.env.PORT}`, { auth: { room: code, tok, agent, name }, transports: ['websocket'] });
    s.focus = []; s.heard = [];
    s.on('focus', d => s.focus.push(d)); s.on('fHeard', d => s.heard.push(d));
    s.on('welcome', () => res(s)); s.emit('hello', { name });
  });
  const A = await join('Aseed', 'fA', 'aseed'), B = await join('Bravo', 'fB', 'blast'), C = await join('Charlie', 'fC', 'blast');
  await sleep(300);
  const room = T.rooms.get(code);
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  ok(room.match.phase === 'live', 'the round is live');
  const pa = room.players.get(A.id), pb = room.players.get(B.id), pc = room.players.get(C.id);
  pa.x = 0; pa.z = 0; pb.x = 30; pb.z = 0; pc.x = 100; pc.z = 0;

  A.emit('focus'); await sleep(200);
  const f0 = A.focus.pop();
  ok(f0 && f0.ms === 4000 && f0.readyIn === 29000, 'focus runs 4s, ready again 25s after it ends (' + JSON.stringify(f0) + ')');
  A.emit('focus'); await sleep(150);
  const f1 = A.focus.pop();
  ok(f1 && f1.ms > 3000 && f1.readyIn > 28000 && pa.focusReadyAt - Date.now() > 28000, 'a second ask is refused, timers unchanged');
  B.emit('focus'); await sleep(150);
  ok(B.focus.length === 1 && B.focus[0].ms === 0 && !(pb.focusUntil > Date.now()), 'Blast cannot use it');

  T.noiseMade(room, B.id, Date.now()); T.noiseMade(room, C.id, Date.now()); await sleep(150);
  ok(A.heard.some(h => h.id === B.id), 'a shot at 30m during focus is pushed to him');
  ok(!A.heard.some(h => h.id === C.id), 'a shot at 100m is not');

  /* the med kit (before the kills: they end the round) */
  pa.hp = 50; pa.hurtAt = 0; pa.medLastHp = 50;
  A.emit('medkit', { on: true }); await sleep(1050);
  ok(pa.hp > 58 && pa.hp < 63, 'med kit: ~10 HP in a second (' + pa.hp.toFixed(1) + ')');
  pa.hp -= 20; const hit = pa.hp; await sleep(1500);
  ok(Math.abs(pa.hp - hit) < 0.01, 'a hit: no healing for the next 1.5s (' + pa.hp.toFixed(1) + ')');
  await sleep(2000);
  ok(pa.hp > hit + 3, 'healing again after 3s (' + pa.hp.toFixed(1) + ')');
  A.emit('medkit', { on: false }); await sleep(100); const off = pa.hp; await sleep(600);
  ok(pa.hp === off, 'let go: it stops');
  pa.hp = 98; A.emit('medkit', { on: true }); await sleep(600);
  ok(pa.hp === 100, 'it stops at full (' + pa.hp + ')');
  A.emit('medkit', { on: false });
  pa.focusUntil = Date.now() + 3000;   /* the med kit checks took longer than 4s */
  pa.hp = 100; pb.lastHitBy = A.id; pb.lastHitAt = Date.now();
  T.eliminate(room, pb, true); await sleep(150);
  const fk = A.focus.pop();
  ok(fk && fk.kill === 1 && fk.readyIn === 0, 'a kill during focus: G ready at once');
  ok(Math.round(pa.hp) === 130 && fk.hp === 130, 'and +30 HP, over 100 (' + pa.hp + ')');
  pa.focusUntil = Date.now() - 1; await sleep(150);
  ok(pa.hp === 100, 'the extra goes when focus ends (' + pa.hp + ')');

  /* a kill outside focus pays nothing */
  pc.alive = true; pc.hp = 100; pc.lastHitBy = A.id; pc.lastHitAt = Date.now(); A.focus.length = 0;
  T.eliminate(room, pc, true); await sleep(150);
  ok(A.focus.length === 0 && pa.hp === 100, 'a kill outside focus changes nothing');

  ok(T.FLASK.heal === 60 && T.FLASK.price === 100, 'the potion heals 60 for $100');

  console.log(fails ? fails + ' FAILED' : 'all ok');
  process.exit(fails ? 1 : 0);
})();

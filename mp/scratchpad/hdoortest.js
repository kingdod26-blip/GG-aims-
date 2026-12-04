/* THE H DOORS on the real server (2026-12-04; server.js HDOOR): 绿洲镇's
   airlock and the clinic's front door. Checks: both are found and shut;
   shut, a shot and a body stop at them; H from too far does nothing; H
   beside one opens it for the whole room (and the shot and the body pass);
   it will not shut on someone standing in it; the lockdown's door list
   leaves them out; a new run shuts them; a duel room has them too.
   node scratchpad/hdoortest.js */
process.env.PORT = process.env.PORT || '8299';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, bossLos, resolveBody, missionReset };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

(async () => {
  await sleep(500);
  for (const mode of ['mission', 'duel']){
    const code = (await (await fetch(`http://localhost:${process.env.PORT}/rooms/new?map=oasis&mode=${mode}`)).json()).code;
    const join = (name, tok) => new Promise(res => {
      const s = ioc(`http://localhost:${process.env.PORT}`, { auth: { room: code, tok: tok + mode, agent: 'aseed', name }, transports: ['websocket'] });
      s.hd = null; s.on('hdoors', d => { s.hd = d; });
      s.on('welcome', () => res(s)); s.emit('hello', { name });
    });
    const A = await join('Alpha', 'hA'), B = await join('Bravo', 'hB');
    await sleep(400);
    const room = T.rooms.get(code), H = room.hdoors;
    console.log('-- ' + mode + ' room');
    ok(H && H.length === 2 && H.every(D => !D.open && D.r.miny > -50), 'two H doors, both shut');
    ok(B.hd && B.hd.length === 2 && B.hd.every(v => v === 0), 'a joiner is told they are shut');
    const pa = room.players.get(A.id), pb = room.players.get(B.id);
    for (const [k, D] of H.entries()){
      const b = D.b, along = b.w > b.d, n = along ? { x: 0, z: 1 } : { x: 1, z: 0 }, y0 = b.y || 0;
      const one = { x: b.x - n.x * 1.2, y: y0 + 1.5, z: b.z - n.z * 1.2 }, two = { x: b.x + n.x * 1.2, y: y0, z: b.z + n.z * 1.2 };
      const name = k === 0 ? 'the airlock' : 'the clinic door';
      ok(!T.bossLos(room, one, two), name + ': shut, a shot through it stops');
      const pos = { x: b.x + n.x * 0.1, z: b.z + n.z * 0.1 }; T.resolveBody(room, pos, y0, 0);
      ok(Math.hypot(pos.x - b.x, pos.z - b.z) > 0.4, name + ': shut, a body is pushed out of the doorway');
      Object.assign(pa, { x: b.x - n.x * 5, y: y0, z: b.z - n.z * 5, alive: true });
      A.emit('hDoor', { i: k }); await sleep(250);
      ok(!D.open, name + ': H from 5m does nothing');
      Object.assign(pa, { x: one.x, y: y0, z: one.z });
      A.emit('hDoor', { i: k }); await sleep(250);
      ok(D.open && D.r.miny < -50, name + ': H beside it opens it');
      ok(B.hd && B.hd[k] === 1, name + ': the whole room is told');
      ok(T.bossLos(room, one, two), name + ': open, the shot goes through');
      const pos2 = { x: b.x, z: b.z }; T.resolveBody(room, pos2, y0, 0);
      ok(Math.hypot(pos2.x - b.x, pos2.z - b.z) < 0.05, name + ': open, a body stands in the doorway');
      Object.assign(pb, { x: b.x, y: y0, z: b.z, alive: true });
      A.emit('hDoor', { i: k }); await sleep(250);
      ok(D.open, name + ': it will not shut on Bravo standing in it');
      Object.assign(pb, { x: b.x + 30, y: 0, z: b.z + 30 });
      A.emit('hDoor', { i: k }); await sleep(250);
      ok(!D.open && D.r.miny > -50 && B.hd[k] === 0, name + ': Bravo out of the way, H shuts it');
      A.emit('hDoor', { i: k }); await sleep(250);
    }
    if (mode === 'mission'){
      ok(!(room.mission.doors || []).some(r => H.some(D => D.r === r)), 'the lockdown\'s door list leaves them out');
      T.missionReset(room); await sleep(250);
      ok(H.every(D => !D.open && D.r.miny > -50) && B.hd.every(v => v === 0), 'a new run shuts them again');
    }
    A.close(); B.close(); await sleep(300);
  }
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();

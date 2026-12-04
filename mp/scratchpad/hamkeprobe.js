/* how hard 哈姆克 hits: one player standing in the cistern for 20s (node scratchpad/hamkeprobe.js) */
process.env.PORT = process.env.PORT || '8298';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, floorUnder, HAMKE };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const T = m.exports.__t;
const { io: ioc } = require(path.join(__dirname, '..', 'node_modules', 'socket.io-client'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await sleep(400);
  const code = (await (await fetch(`http://localhost:${process.env.PORT}/rooms/new?map=oasis&mode=mission`)).json()).code;
  const s = await new Promise(res => { const s = ioc(`http://localhost:${process.env.PORT}`, { auth: { room: code, tok: 'p1', agent: 'aseed', name: 'P' }, transports: ['websocket'] }); s.on('welcome', () => res(s)); });
  let shots = 0; s.on('shot', d => { if (String(d.by).startsWith('hamke')) shots++; });
  const room = T.rooms.get(code);
  for (let i = 0; i < 80 && room.match.phase !== 'live'; i++){ room.match.until = 0; await sleep(100); }
  const p = room.players.get(s.id);
  for (const [x, z] of (process.argv[2] ? [process.argv.slice(2).map(Number)] : [[-18.5, 4], [-26, -8.5]])) {
    const dbg = setInterval(() => { const h = room.hamke; if (h && process.env.DBG) console.log("dbg", h.x.toFixed(1), h.z.toFixed(1), h.y.toFixed(2), JSON.stringify(h.ai.goal), h.ai.vis); }, 2000);
    p.hp = 1e6; p.alive = true; p.x = x; p.z = z; p.y = T.floorUnder(room, x, z, 1); shots = 0;
    await sleep(20000);
    clearInterval(dbg); console.log(`at ${x},${z}: ${1e6 - p.hp} damage in 20s, ${shots} rounds, ${(room.smokes||[]).length} smoke clouds, him at ${room.hamke.x.toFixed(1)},${room.hamke.z.toFixed(1)}`);
  }
  process.exit(0);
})();

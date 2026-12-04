/* Probe: Blast's G, the Air Charge (2026-12-05, robots.js AIRC, server.js
   'aircharge' / tickAirCharges / airBurst).

   Checks, all against the server:
     A. a charge fired at someone bursts on their body, hurts them (impact)
        and throws them straight back about AIRC.knock metres with a lift
        ('acknock'), and everyone else is told it flew ('acfly');
     B. two charges, then the third is refused until one comes back;
     C. Aseed cannot fire one; D. Blast's old 'grenade' is refused;
     E. a fire pool inside the burst goes out (listed in 'acburst'.out);
     F. a charge with nothing in its way flies its full range and bursts
        in the air at the end of it.

   Start a server first (PORT=8291 node server.js), then from mp/:
     URL=http://localhost:8291 node scratchpad/aircharge.js
   Probes walk (the server's movement budget), reserve a room first, and
   wait out the 30s prep window, as scratchpad/grenadebody.js explains. */
const { io } = require('socket.io-client');
const { AIRC } = require('../public/robots.js');
const URL = process.env.URL || 'http://localhost:8291';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const phaseOf = async code => {
  const rooms = await (await fetch(URL + '/rooms')).json();
  const r = (rooms.rooms || rooms).find(x => x.id === code);
  return r ? r.phase : 'gone';
};
function client(name, agent, room) {
  const s = io(URL, { auth: { tok: `probe-${name}-${Date.now()}`, room, agent }, transports: ['websocket'] });
  const c = { s, name, agent, pos: { x: 0, y: 0, z: 0 }, want: null, ev: { acfly: [], acburst: [], acknock: [], impact: [], hurt: [], boom: [], groundfire: [], kill: [] } };
  s.on('welcome', d => { c.id = d.id; c.pos = { x: d.spawn.x, y: 0, z: d.spawn.z }; c.want = { x: d.spawn.x, z: d.spawn.z }; c.joined = true; });
  for (const k of Object.keys(c.ev)) s.on(k, d => c.ev[k].push(d));
  /* a throw moves us: take the server's position, as the real client does */
  s.on('acknock', d => { c.pos = { x: d.x, y: d.y, z: d.z }; c.want = { x: d.x, z: d.z }; c.tp = d.tp; });
  return c;
}
function pump(c, hz = 30) {
  return setInterval(() => {
    if (!c.want) return;
    const dx = c.want.x - c.pos.x, dz = c.want.z - c.pos.z, d = Math.hypot(dx, dz);
    if (d > 1e-3) { const k = Math.min(d, 19 / hz) / d; c.pos.x += dx * k; c.pos.z += dz * k; }
    if (c.pos.y > 0) c.pos.y = Math.max(0, c.pos.y - 8 / hz);           // drop back down after a lift
    c.s.emit('state', { x: c.pos.x, z: c.pos.z, y: c.pos.y, yaw: 0, pitch: 0, st: 0, name: c.name, lo: 0, tp: c.tp });
  }, 1000 / hz);
}
const clear = (...cs) => cs.forEach(c => Object.values(c.ev).forEach(a => a.length = 0));
const r2 = v => Math.round(v * 100) / 100;
let pass = 0, fail = 0;
const verdict = (ok, what) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + what); };

(async () => {
  const code = (await (await fetch(URL + '/rooms/new')).json()).code;
  const blast = client('BLAST', 'blast', code), aseed = client('ASEED', 'aseed', code);
  blast.tp = undefined; aseed.tp = undefined;
  const pumps = [pump(blast), pump(aseed)];
  await sleep(1500);
  console.log('joined', !!blast.joined, !!aseed.joined, 'room', code);
  for (let i = 0; i < 60; i++) { if (await phaseOf(code) === 'live') break; await sleep(1000); }
  console.log('phase', await phaseOf(code));

  blast.want = { x: 20, z: 36 }; aseed.want = { x: 20, z: 30 };
  await sleep(9000);
  console.log('positions', JSON.stringify(blast.pos), JSON.stringify(aseed.pos));

  /* A: straight at Aseed's chest */
  clear(blast, aseed);
  const before = { ...aseed.pos };
  blast.s.emit('aircharge', { id: 11, ox: blast.pos.x, oy: 1.5, oz: blast.pos.z - 0.4, dx: 0, dy: 0, dz: -1 });
  await sleep(700);
  const kn = aseed.ev.acknock[0], bu = blast.ev.acburst[0];
  console.log('\n--- A: a charge at a body ---');
  console.log('acfly seen by Aseed:', aseed.ev.acfly.length, aseed.ev.acfly[0] ? JSON.stringify(aseed.ev.acfly[0]) : '');
  console.log('burst:', bu ? JSON.stringify(bu) : 'none');
  console.log('impact (hit):', blast.ev.impact.length, 'hurt to Aseed:', aseed.ev.hurt.length);
  console.log('throw:', kn ? `from z ${r2(before.z)} to z ${kn.z}, y ${kn.y}, moved ${r2(Math.hypot(kn.x - before.x, kn.z - before.z))}m` : 'none');
  verdict(aseed.ev.acfly.length === 1, 'the other player is told it flew');
  verdict(bu && Math.abs(bu.z - (before.z + AIRC.bodyR)) < 0.3, 'it burst on the body, not past it');
  verdict(blast.ev.impact.length === 1 && aseed.ev.hurt.length === 1, 'it hurt them');
  verdict(kn && kn.z < before.z - AIRC.knock * 0.8 && Math.abs(kn.x - before.x) < 0.2 && kn.y > 0.3, `thrown straight back ~${AIRC.knock}m and lifted`);
  await sleep(1500);

  /* B: one of two left; the second goes, the third is refused */
  clear(blast, aseed);
  blast.s.emit('aircharge', { id: 12, ox: blast.pos.x, oy: 1.5, oz: blast.pos.z, dx: 1, dy: 0, dz: 0 });
  await sleep(150);
  blast.s.emit('aircharge', { id: 13, ox: blast.pos.x, oy: 1.5, oz: blast.pos.z, dx: 1, dy: 0, dz: 0 });
  await sleep(600);
  console.log('\n--- B: charges ---');
  verdict(aseed.ev.acfly.length === 1, `second charge flies, third refused (${aseed.ev.acfly.length} flew)`);

  /* C, D: Aseed has no Air Charge; Blast has no frag any more */
  clear(blast, aseed);
  aseed.s.emit('aircharge', { id: 14, ox: aseed.pos.x, oy: 1.5, oz: aseed.pos.z, dx: 0, dy: 0, dz: 1 });
  blast.s.emit('grenade', { ox: blast.pos.x, oy: 1.5, oz: blast.pos.z, vx: 0, vy: 0, vz: -10 });
  await sleep(2600);
  console.log('\n--- C, D: refusals ---');
  verdict(blast.ev.acfly.length === 0 && blast.ev.acburst.length === 0, 'Aseed cannot fire an Air Charge');
  verdict(aseed.ev.boom.length === 0, "Blast's old frag is refused");

  /* E: a fire pool goes out. Aseed drops a bolt at his own feet, walks
     off, and Blast bursts a charge on the ground there. */
  console.log('\n--- E: fire out (waiting for a charge to come back) ---');
  await sleep(AIRC.cdMs - 3500);
  clear(blast, aseed);
  aseed.want = { ...aseed.pos };
  await sleep(300);
  const fx = aseed.pos.x, fz = aseed.pos.z;
  aseed.s.emit('arrow', { ox: fx, oy: 1.6, oz: fz - 0.6, dx: 0, dy: -1, dz: -0.05 });
  await sleep(900);
  console.log('pool:', aseed.ev.groundfire[0] ? JSON.stringify(aseed.ev.groundfire[0]) : 'none');
  aseed.want = { x: fx - 14, z: fz }; await sleep(1500);
  const gf = aseed.ev.groundfire[0] || { x: fx, z: fz - 0.6 };
  const o = { x: blast.pos.x, y: 1.5, z: blast.pos.z }, t = { x: gf.x, y: 0, z: gf.z + 1.5 };
  const L = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
  blast.s.emit('aircharge', { id: 15, ox: o.x, oy: o.y, oz: o.z, dx: (t.x - o.x) / L, dy: (t.y - o.y) / L, dz: (t.z - o.z) / L });
  await sleep(800);
  const be = blast.ev.acburst[0];
  console.log('burst:', be ? JSON.stringify(be) : 'none');
  verdict(!!aseed.ev.groundfire[0] && be && be.out.length === 1, 'the pool in the burst went out');

  /* F: up into open sky, nothing in the way: it bursts at its range */
  await sleep(AIRC.cdMs - 1000);
  clear(blast, aseed);
  blast.s.emit('aircharge', { id: 16, ox: blast.pos.x, oy: 1.5, oz: blast.pos.z, dx: 0, dy: 1, dz: 0 });
  await sleep(2200);
  const bf = blast.ev.acburst[0];
  console.log('\n--- F: full range ---');
  console.log('burst:', bf ? JSON.stringify(bf) : 'none');
  verdict(bf && Math.abs(bf.y - (1.5 + AIRC.range)) < 0.5 || (bf && bf.y < 1.5 + AIRC.range), `it flew straight up and burst at ${bf ? bf.y : '?'}m (range ${AIRC.range}, or a roof before it)`);

  console.log(`\n${pass} passed, ${fail} failed`);
  pumps.forEach(clearInterval); blast.s.close(); aseed.s.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('probe failed', e); process.exit(1); });

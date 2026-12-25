/* ============================================================================
   CRIMSON X — Multiplayer server (authoritative-ish).
   - Serves the client from /public
   - Holds ONE shared world of connected players. No bots: multiplayer is
     round-based duelling, and target practice is simulated on the client.
   - Players own their own movement (sent to the server); the server owns all
     damage, deaths, the round/match state machine and the scoreboard.
   Run:  npm install  &&  npm start
   ============================================================================ */
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();

/* The client can now be served from somewhere else entirely — a static host
   that never sleeps, so the menu is up in a second while this box wakes. That
   makes every call cross-origin, which the browser blocks unless we say
   otherwise.

   ALLOW_ORIGINS (comma-separated env var) is the allowlist. Unset, any origin
   is accepted: there is nothing to protect with an origin check here — no
   cookies, no browser-held session, and the socket's `auth.tok` is sent
   explicitly by the client rather than attached by the browser, so a hostile
   page gains nothing it could not get by opening the game itself. Set it once
   you know your static host's URL and want the game embedded nowhere else. */
const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || '')
  .split(',').map(s => s.trim()).filter(Boolean);
const originAllowed = o => !ALLOW_ORIGINS.length || ALLOW_ORIGINS.includes(o);

app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && originAllowed(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');             // or a cache serves one origin's header to all
  }
  next();
});
/* Still serves the client itself, so `npm start` and the Render box on their
   own are unchanged — the static host is an addition, not a replacement. */
app.use(express.static(path.join(__dirname, 'public')));
/* The lobby reads these before joining anything, so they must work without a
   socket. Listing is the room browser; /rooms/new reserves a fresh code. */
app.get('/rooms', (_req, res) => res.json({ rooms: roomList(), max: MATCH.maxPlayers,
  maps: MAP_IDS.map(id => ({ id, name: MAPS[id].name, blurb: MAPS[id].blurb })) }));
app.get('/rooms/new', (req, res) => {
  if (rooms.size >= MAX_ROOMS)
    return res.status(503).json({ error: 'the server is full, try again shortly' });
  const ip = req.ip || (req.socket && req.socket.remoteAddress) || '?';
  if (!mayCreateRoom(ip))
    return res.status(429).json({ error: 'too many rooms too quickly' });
  const code = newRoomCode();
  if (!code) return res.status(503).json({ error: 'could not allocate a code' });
  /* The creator picks the arena. An unknown id falls back to the default
     rather than refusing, because the alternative is a dead Create button
     when an older client asks for a map this server has not got. */
  const map = mapById(req.query.map), mode = modeOf(req.query.mode);
  rooms.set(code, makeRoom(code, 60000, map.id, mode));   // held a minute, so it survives the trip
  console.log(`[*] room ${code} created on ${map.id}, ${mode} (${rooms.size} room(s))`);
  res.json({ code, map: map.id, mode });
});
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: (o, cb) => cb(null, originAllowed(o)) },
});

const PORT = process.env.PORT || 8200;

/* ------------------------------- Arenas ----------------------------------
   The arena is DATA, in one place: public/maps.js, which the browser loads
   as a script and this file requires. It used to be written out twice — a
   LAYOUT here as [x,z,w,d,h] and another in world.js as [x,z,w,h,d], the
   same boxes in a different argument order — with nothing but a note in
   CLAUDE.md keeping them equal. Get one height wrong and the cover you can
   see is not the cover that stops a bullet.

   EVERY ROOM HAS ITS OWN. These lists used to be module-level constants, so
   one arena served the whole server and every room played it. They live on
   the room now and every helper that tests geometry takes the room — miss
   one and that room is playing a map while the physics answers for another,
   which is invisible until someone walks through a wall that is not there.

   Heights matter: obstacles used to be treated as infinitely tall for
   line-of-sight, so you could not shoot over a crate — and standing ON one
   put your own muzzle inside a collider, which zeroed the wall distance and
   made every shot you took miss. Movement and spawn checks are still
   deliberately 2D (they only ever run at ground level). */
const { MAPS, MAP_IDS, DEFAULT_MAP, mapById, boxY,
        mapRects, mapWallRects, mapCeilingRect, mapRoofRects, mapRoofY, mapInBounds, collapseIn, collapseCut } = require('./public/maps.js');
/* What a room gets when nobody asks for a map. The env var is a way to make
   a whole server default to something other than foundry. */
const DEFAULT_MAP_ID = mapById(process.env.MAP || DEFAULT_MAP).id;
/* Silvars' sensor, drone and dog: the same file the browser runs on the
   practice range (public/robots.js), so there is one copy of the rules. */
const ROBOTS = require('./public/robots.js');
const { SILV } = ROBOTS;
/* A room's collision, built once when the room is made. `rects` is cover
   plus the four perimeter walls, and drives movement and line of sight;
   `rayBoxes` adds the roof, for anything that flies.

   The roof is deliberately kept OUT of `rects`: that list also feeds the 2D
   tests (resolve2D, insideWall, lineClear), and a box spanning the whole
   arena there would shove every player sideways out of the map. */
function arenaOf(map) {
  const rects = mapRects(map).concat(mapWallRects(map));
  /* 绿洲镇's rubble (cz 2) is only there after the blast (collapseSet) */
  map.boxes.forEach((b, i) => { if (b.cz === 2) { const r = rects[i]; r.cz2 = { miny: r.miny, maxy: r.maxy }; r.miny = -60; r.maxy = -59; } });
  /* GLASS (mat 'glass', maps.js) stops a player and not a shot, so it is in
     `rects` and left out of `rayBoxes`. */
  return { map, arena: map.arena, wallH: map.wallH, roofY: mapRoofY(map), robotG: ROBOTS.robotGeo(map),
           resupply: { x: map.resupply.x, z: map.resupply.z },
           /* A roof stops a bullet but not a player, so it is in the ray
              list and NOT in `rects`, exactly like the ceiling. */
           rects, rayBoxes: rects.filter(r => !r.glass).concat(mapRoofRects(map), [mapCeilingRect(map)]) };
}

/* ------------------------------- Geometry --------------------------------- */
// 2D segment (from → to) vs axis-aligned rectangle. Returns nearest hit
// distance along the segment (world units) or Infinity if no hit.
function segRectDist(fx, fz, tx, tz, r) {
  const dx = tx - fx, dz = tz - fz;
  let tmin = 0, tmax = 1;
  // slab test on X then Z
  for (const [p, d, lo, hi] of [[fx, dx, r.minx, r.maxx], [fz, dz, r.minz, r.maxz]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return Infinity; }
    else {
      let t1 = (lo - p) / d, t2 = (hi - p) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  const len = Math.hypot(dx, dz);
  return tmin * len;
}
// Is the straight line between two XZ points unobstructed by any wall?
function lineClear(room, fx, fz, tx, tz) {
  for (const r of room.rects) if (segRectDist(fx, fz, tx, tz, r) < Infinity) return false;
  return true;
}
// Push a circle (radius) out of any rectangle it overlaps, then clamp to arena.
/* ------------------------- Movement validation ----------------------------
   The server used to store whatever x/y/z a client sent. Nothing asked
   whether you could have travelled that far in that time, whether a wall was
   in the way, or whether you were inside the geometry — so a modified client
   could teleport across the map, run at any speed, walk through walls or
   hover. Movement is still simulated on the client (that has not changed),
   but what it reports is now checked before it is believed.

   Three checks, in order:
     1. Speed. The fastest legitimate movement is a dodge roll, ROLL_SPEED.
        SLACK is for network jitter and batched packets after a stall; a step
        longer than that is clamped back along its own direction rather than
        rejected, so a laggy player slides to where they claim instead of
        rubber-banding to a stop.
     2. Height. Feet stay between the floor and head-room under the ceiling,
        and cannot climb faster than a jump.
     3. Geometry. Pushed out of any box their body actually intersects.
        This MIRRORS the client's own pass, including the rule that skips a
        box you are standing on top of (maxy <= feet + 0.05) — get that wrong
        and anyone on a crate is shoved off it every tick. */
const MOVE = {
  maxSpeed: 20,        // ROLL.speed, the fastest the client can legitimately go
  burst: 2.0,          // metres of unspent credit, for jitter and batched packets
  maxRise: 21,         // vertical, a jump plus slack; Blast's Air Charge launch leaves at 18.3 m/s (robots.js AIRC.launchV)
  radius: 0.4,         // me.radius on the client
};
const BODY_H = [1.8, 1.15, 0.7];        // stand / crouch / prone, matching STANCE

/* Push out of boxes the body is actually inside. Height-aware on purpose:
   resolve2D below is 2D and would shove a player off the crate they are
   standing on. */
function resolveBody(room, pos, feetY, st) {
  const top = feetY + (BODY_H[st] || BODY_H[0]), r = MOVE.radius;
  for (const c of room.rects) {
    if (c.miny > top || c.maxy <= feetY + 0.05) continue;    // above us, or underfoot
    const cx = Math.max(c.minx, Math.min(pos.x, c.maxx));
    const cz = Math.max(c.minz, Math.min(pos.z, c.maxz));
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d < r && d > 1e-4) { const p = r - d; pos.x += dx/d*p; pos.z += dz/d*p; }
    else if (d === 0) pos.x += r;
  }
  const b = room.arena - 1.2;
  pos.x = Math.max(-b, Math.min(b, pos.x));
  pos.z = Math.max(-b, Math.min(b, pos.z));
}

/* Returns the position the server is willing to believe. */
function vetMove(room, p, nx, ny, nz, now) {
  const dt = Math.min(Math.max((now - (p.moveAt || now)) / 1000, 0.016), 0.5);
  p.moveAt = now;

  /* A budget, not a per-packet limit. Distance accrues at the top legal
     speed and a little goes unspent, so a client whose packets batch up
     after a stall can catch up — but the SUSTAINED rate can never exceed
     maxSpeed, which a flat per-packet allowance with slack in it would
     happily permit forever. */
  /* Blast's own Air Charge throws him ON TOP of his run (airBurst grants
     `moveBonus` metres for a moment), so the cap is raised by it until then */
  const bonus = p.moveBonusUntil > now ? p.moveBonus : 0;
  /* 影 on his rope builds speed up to BEACON.hook.fastMax (2026-12-07, the pull's momentum) */
  const rate = p.hookFastUntil > now ? Math.max(MOVE.maxSpeed, BEACON.hook.fastMax) : MOVE.maxSpeed;
  p.moveBudget = Math.min((p.moveBudget || 0) + rate * dt, MOVE.burst + bonus + (rate - MOVE.maxSpeed) * 0.25);
  if (p.shockUntil > now) p.moveBudget = 0;          // shocked against a wall by an Air Charge: held where they hit it
  let dx = nx - p.x, dz = nz - p.z;
  const step = Math.hypot(dx, dz);
  if (step > p.moveBudget && step > 1e-6) {     // too far: slide, don't jump
    const k = p.moveBudget / step;
    dx *= k; dz *= k;
    p.moveBudget = 0;
    p.warps = (p.warps || 0) + 1;               // for anyone watching the logs
  } else {
    p.moveBudget -= step;
  }
  const pos = { x: p.x + dx, z: p.z + dz };

  let y = typeof ny === 'number' ? ny : (p.y || 0);
  const rise = y - (p.y || 0), maxRise = Math.max(MOVE.maxRise, p.hookFastUntil > now ? BEACON.hook.fastMax + 1 : 0) * dt;
  if (Math.abs(rise) > maxRise) y = (p.y || 0) + Math.sign(rise) * maxRise;
  /* Under the lid of the world, not under the wall height: an upper floor
     puts feet at 8.7m on a map whose walls are 11, and a jump from there
     was being pulled back down to 9.1 here while the client stood higher. */
  y = Math.max(0, Math.min(y, room.roofY - 1.9));

  resolveBody(room, pos, y, p.st || 0);
  return { x: pos.x, y, z: pos.z };
}

/* The highest top at (x, z) that is at or below `y`: the floor, or a crate,
   or an upper floor's slab. */
function floorUnder(room, x, z, y) {
  let g = 0;
  for (const r of room.rects)
    if (x > r.minx && x < r.maxx && z > r.minz && z < r.maxz && r.maxy <= y + 0.05 && r.maxy > g) g = r.maxy;
  return g;
}

/* Who last hurt a player, for crediting a fall. */
function hitBy(t, byId, quiet) { if (byId && t.id !== byId) { t.lastHitBy = byId; t.lastHitAt = Date.now(); if (!quiet) svFelt(t, byId); } }   // quiet: a burn or poison tick, not a new hit
/* The highest top a body standing at (x, z) can be on: anything under its
   feet circle, as the client's own ground test does (touches / FOOT_R). */
function groundAt(room, x, z, y) {
  let g = 0; const R = FALL.footR;
  for (const r of room.rects) {
    if (r.maxy > y + 0.05 || r.maxy <= g) continue;
    const cx = Math.max(r.minx, Math.min(x, r.maxx)), cz = Math.max(r.minz, Math.min(z, r.maxz));
    if (Math.hypot(x - cx, z - cz) <= R) g = r.maxy;
  }
  return g;
}
/* One accepted position: off the ground, keep the highest point; back on
   it, the drop is that peak minus here. `fl` bits from the client: 1 on a
   ladder or mantling, 2 Blast dashing or just double-jumped, 4 a landing
   roll queued (Aseed). 1 and 2 restart the count from where you are. */
function trackFall(room, p, fl, now) {
  const y = p.y || 0;
  if (!p.alive || room.match.phase !== 'live' || (fl & 3) || p.fallPeak === undefined || p.agent === 'txf') { p.fallPeak = y; p.fallRoll = false; return; }
  const ground = groundAt(room, p.x, p.z, y);
  if (y > ground + FALL.air) { if (y > p.fallPeak) p.fallPeak = y; if (fl & 4) p.fallRoll = true; return; }
  if (p.boostY !== undefined) {                                // 曼巴's boosted jump: free down to where it began (Jack, 2026-12-22)
    p.fallPeak = Math.min(p.fallPeak, p.boostY);
    if (now - p.boostAt > 300) p.boostY = undefined;            // landed (the first packets are still the take-off)
  }
  const drop = p.fallPeak - y, rolled = p.fallRoll || !!(fl & 4);
  p.fallPeak = y; p.fallRoll = false;
  if (drop <= FALL.safe) return;
  let dmg = (drop - FALL.safe) * FALL.perM;
  if (rolled && p.agent === 'aseed') dmg *= FALL.rollMul;
  if (p.zoneUntil > Date.now()) dmg *= FALL.zoneMul;           // Blast's zone: 90% less
  if (svRaging(p, Date.now())) dmg *= SINEVA.rage.take;        // SINEVA's rage: 30% less, falls too
  dmg = Math.round(dmg * wardenTake(p)); if (dmg <= 0) return;
  p.hp -= dmg;
  io.to(p.id).emit('fell', { dmg, h: +drop.toFixed(1) });
  if (p.hp <= 0 && p.alive) {
    const room_ = room, players = room_.players;
    const k = (p.lastHitBy && now - (p.lastHitAt || 0) < FALL.creditMs) ? players.get(p.lastHitBy) : null;
    eliminate(room_, p, true); p.deaths++;
    if (k) k.kills++;
    io.to(room_.id).emit('kill', { by: k ? k.name : 'the fall', byId: k ? k.id : null, victim: p.name, head: false, via: 'fall' });
  }
}
function resolve2D(room, pos, radius) {
  for (const r of room.rects) {
    const cx = Math.max(r.minx, Math.min(pos.x, r.maxx));
    const cz = Math.max(r.minz, Math.min(pos.z, r.maxz));
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d < radius && d > 1e-4) { const p = radius - d; pos.x += dx/d*p; pos.z += dz/d*p; }
    else if (d === 0) pos.x += radius;
  }
  const b = room.arena - 1.2;
  pos.x = Math.max(-b, Math.min(b, pos.x));
  pos.z = Math.max(-b, Math.min(b, pos.z));
}
// Ray (origin o, unit dir) vs a vertical sphere at (cx,cy,cz). Returns t>0 or Infinity.
function raySphere(o, dir, cx, cy, cz, radius) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox*dir.x + oy*dir.y + oz*dir.z;
  const c = ox*ox + oy*oy + oz*oz - radius*radius;
  const disc = b*b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : Infinity;
}
/* Ray (origin o, UNIT dir) vs a box. Returns the 3D distance to the nearest
   entry face, plus which axis it was, or null. Same units as raySphere, so the
   two can be compared directly — the old 2D test returned a horizontal
   distance, which silently under-reported every angled shot.
   A ray starting inside the box returns 0 on purpose; callers that fire from
   on top of a crate sit just above it, not inside it. */
function rayBoxHit(o, dir, r) {
  let tmin = 0, tmax = Infinity, axis = -1, sign = 1;
  const slabs = [[o.x, dir.x, r.minx, r.maxx], [o.y, dir.y, r.miny, r.maxy], [o.z, dir.z, r.minz, r.maxz]];
  for (let i = 0; i < 3; i++) {
    const [p, d, lo, hi] = slabs[i];
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    let t1 = (lo - p) / d, t2 = (hi - p) / d, sg = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sg = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sign = sg; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return { t: tmin, axis, sign };
}
// 2D segment vs rectangle that also reports which face was hit, so arrows can
// bounce off it. Returns { t (0..1), nx, nz } or null.
function segRectHit(fx, fz, tx, tz, r) {
  const dx = tx - fx, dz = tz - fz;
  let tmin = 0, tmax = 1, axis = -1, sign = 1;
  const slabs = [[fx, dx, r.minx, r.maxx], [fz, dz, r.minz, r.maxz]];
  for (let i = 0; i < 2; i++) {
    const [p, d, lo, hi] = slabs[i];
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    let t1 = (lo - p) / d, t2 = (hi - p) / d, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (axis < 0) return null;
  return { t: tmin, nx: axis === 0 ? sign : 0, nz: axis === 1 ? sign : 0 };
}

const rand = (a, b) => a + Math.random()*(b-a);
function randomSpawn(room) {
  const A = room.arena;
  let x, z, t = 0;
  do { x = rand(-(A-6), A-6); z = rand(-(A-6), A-6); t++; }
  while ((insideWall(room, x, z) || !mapInBounds(room.map, x, z, 2)) && t < 200);   // inside the outline (绿洲镇)
  return { x, z };
}
function insideWall(room, x, z) {
  for (const r of room.rects) if (x > r.minx-1 && x < r.maxx+1 && z > r.minz-1 && z < r.maxz+1) return true;
  return false;
}

/* --------------------------------- State ---------------------------------- */
/* ---- Rooms ----------------------------------------------------------------
   This server used to BE one match: players, match, fires, smokes and arrows
   were module-level globals, so five people filled the whole game. They now
   live on a room, and the server runs as many rooms as it has players for.
   Rooms never interact, which is what makes this scale — the per-tick cost is
   driven by players-per-room (everyone's position goes to everyone in it), so
   small rooms stay cheap however many you run. */
const rooms = new Map();          // roomId -> room
/* /rooms/new is unauthenticated and every reserved room sits in memory for a
   minute, so without a ceiling a loop against that endpoint allocates rooms
   as fast as the network allows. Both limits are needed: the cap bounds the
   damage, the per-IP throttle stops one visitor reaching it. */
const MAX_ROOMS = 200;
const NEWROOM = { perMinute: 6, seen: new Map() };   // ip -> { n, resetAt }
function mayCreateRoom(ip) {
  const now = Date.now();
  let e = NEWROOM.seen.get(ip);
  if (!e || now >= e.resetAt) { e = { n: 0, resetAt: now + 60000 }; NEWROOM.seen.set(ip, e); }
  if (NEWROOM.seen.size > 5000)                      // never let the ledger itself grow
    for (const [k, v] of NEWROOM.seen) if (now >= v.resetAt) NEWROOM.seen.delete(k);
  return ++e.n <= NEWROOM.perMinute;
}
function makeRoom(id, holdMs, mapId, mode) {
  /* The arena is fixed when the room is made and never changes under the
     people in it: the client builds geometry from the id in `welcome`, and
     swapping it mid-match would leave everyone standing in cover that is no
     longer there. */
  const room = { id, ...arenaOf(mapById(mapId || DEFAULT_MAP_ID)), mode: modeOf(mode),
    players: new Map(),           // socket.id -> player
    parked: new Map(),            // token -> { wins, money, guns, name, at }
    walls: [],                    // SINEVA's, set in the ground (svWallSet)
    smokes: [], giddy: [], fires: [], arrows: [], grenades: [], blasts: [], txfMissiles: [], airCharges: [], collars: [],   // txfMissiles: TxF's 100m missiles in flight   // blasts: Salvo's shells and bomblets, each waiting for its moment
    robots: [],                   // Silvars' sensors, drones and dogs (robots.js)
    /* A room made by the Create button has nobody in it yet. Without a hold
       the very next tick would retire it before its creator's socket even
       connected, and their code would be dead on arrival. */
    holdUntil: Date.now() + (holdMs || 0),
    match: { phase: 'waiting', round: 0, until: 0,
             roundWinner: null, matchWinner: null, resupplyBy: null } };
  /* 绿洲镇's lab stair door only matters to the mission: a duel room has it open from the start */
  if (room.mode !== 'mission') room.map.boxes.forEach((b, i) => { if ((b.mat === 'labdoor' || b.mat === 'flueseal' || b.mat === 'cistdoor') && room.rects[i]){ room.rects[i].miny = -60; room.rects[i].maxy = -59; } });
  hdoorsReset(room);
  return room;
}
/* Lowest free number, not an ever-climbing counter. With a counter, leaving
   an empty server and coming back put you in "r2", then "r3" — the room you
   had just left having been retired behind you. Numbers are a label people
   read, so they should start at 1 whenever 1 is free. */
function nextRoomId() {
  for (let n = 1; ; n++) { const id = 'r' + n; if (!rooms.has(id)) return id; }
}
/* Five letters, no digits, and no I or O so nobody mistypes a 1 or a 0. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newRoomCode() {
  for (let tries = 0; tries < 500; tries++) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_LETTERS[Math.floor(Math.random()*CODE_LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
  return null;                    // 24^5 codes, so only if something is very wrong
}
/* Which room a connection belongs in, in priority order:

   1. The room holding your parked score, if you are coming back from a drop.
      parked is per-room now, so without this a reconnecting player could be
      dropped into a DIFFERENT room and their held score stranded in the old
      one until it expired.
   2. The room your code names — that is how friends land together. A code
      for a room that does not exist is a typo or a dead link, so it returns
      'nosuch' rather than quietly creating an empty room under that name;
      codes are handed out by /rooms/new, not invented by whoever types one.
   3. Any room that already has people in it and space for one more, so the
      population concentrates instead of scattering one-per-room.
   4. Failing that, a brand new room. Note this skips rooms that are empty but
      still holding parked scores: those belong to whoever is mid-reload, and
      a stranger joining one would sit in someone else's half-finished match. */
function roomFor(code, tok, mode, mapId) {
  mode = modeOf(mode);
  const map = mapId && MAPS[mapId] ? mapById(mapId).id : DEFAULT_MAP_ID;
  /* The room you were sent to comes first (2026-12-07, Jack: "when i choose
     oasis town and enter the game its the power station map"): a seat held
     from an earlier game used to win over it, so quitting a 发电站 mission
     and picking 绿洲镇 put you straight back in the old room. A held seat
     still comes back when its own room is the one asked for (the welcome
     reads parked by tok), or on a quick join of the same mode and map. */
  if (code) {
    const r = rooms.get(code);
    if (!r) return 'nosuch';
    return seatsFor(r) ? r : null;
  }
  if (tok) for (const r of rooms.values())
    if (r.parked.has(tok) && r.mode === mode && r.map.id === map && seatsFor(r)) return r;
  for (const r of rooms.values())
    if (humanCount(r) && r.mode === mode && r.map.id === map && seatsFor(r)) return r;   // quick play keeps to the mode and the map you picked
  if (rooms.size >= MAX_ROOMS) return null;          // at capacity: turned away
  const r = makeRoom(nextRoomId(), 0, map, mode);    // on the map you picked
  rooms.set(r.id, r);
  return r;
}
/* What the lobby shows before you commit to joining anything. */
function roomList() {
  return [...rooms.values()]
    .map(r => ({ id: r.id, players: humanCount(r), max: capOf(r), mode: r.mode,
                 phase: r.match.phase, round: r.match.round,
                 map: r.map.id, mapName: r.map.name,
                 named: !/^r[0-9]+$/.test(r.id) }))
    .sort((a, b) => b.players - a.players || (a.id < b.id ? -1 : 1));
}
/* A match used to be thrown away the moment the room dipped below two, and
   with it everyone's round wins, because resetEconomy() zeroes them. One
   backgrounded browser tab is enough to cause that: Chrome throttles it,
   socket.io times the heartbeat out, and the score you just earned is gone.
   A drop now PAUSES the match instead, and a player who comes back inside the
   grace window reclaims their own score from here. Keyed by a token the client
   keeps in localStorage, not by socket id (new on every reconnect) and not by
   name (two tabs are both "Player"). */
function sweepParked(room, now) {
  for (const [tok, v] of room.parked) if (now - v.at > MATCH.rejoinMs) room.parked.delete(tok);
}
// Crossbow ability tuning (must match the client's WEAPONS entry)
// burnMs is how long a PERSON burns. The fire left on the ground is a
// client-side visual with its own (longer) lifetime — see GFIRE in the client.
/* A bolt is worth 90 to the head and 50 to the body. It was a flat 90
   wherever it landed, which made a two-charge ability a guaranteed near-kill
   for pointing it at someone. The gun multipliers are deliberately NOT
   reused: ×2.5/×1.0/×0.65 off a 90 head gives 36 on the torso and 23 on a
   limb, which guts a 30s cooldown. The bolt has two hitboxes anyway, body
   and head — no arms or legs — so it carries its own two numbers.
   The burn rides on top of either, so head is effectively 150 and body 110.
   Keep in step with the client's CROSSBOW entry in public/weapons.js. */
const XBOW = { headDmg: 90, bodyDmg: 50, burnDps: 12, burnMs: 5000, charges: 2, cooldownMs: 30000, speed: 62 };
/* ---- Agents ----
   Picked on the client's menu and sent ONCE, in the socket handshake
   (auth.agent); anything later is ignored, so you cannot swap mid-match.
   Every ability handler checks it, so a patched client cannot throw an
   Aseed bolt as Blast or a grenade as Aseed. Must match AGENTS in
   public/weapons.js. */
const AGENT_IDS = ['aseed', 'blast', 'silvars', 'salvo', 'txf', 'desmoulins', 'camehra', 'kage', 'mamba', 'warden', 'beacon', 'garnier', 'sineva'];   // kage: 影, with the hook kit that was 信标's (2026-12-07)   // beacon: 信标 (2026-12-06, beacon.js)   // camehra: the second hidden agent (camehra.js), a plain agent to the server
/* TxF, the hidden agent (robots.js TXF): only with the secret code, and one
   per room. 500 HP, so every "back to full" goes through maxHpOf. */
const TXF = ROBOTS.TXF;
const maxHpOf = p => (p && p.maxHp) || ((p && p.agent === 'txf') ? TXF.hp : 100);
const agentOf = a => AGENT_IDS.includes(a) ? a : 'aseed';
/* Salvo's passive (robots.js SALVO): fire and explosions do blastMul of
   their damage to him. Used by every blast, every burn tick and the drone's
   dive - the things that are fire or explosion - and nothing else. */
const SALVO = ROBOTS.SALVO;
const AIRC = ROBOTS.AIRC;         // Blast's G, the Air Charge (2026-12-05)
const DMS = ROBOTS.DMS;            // 德穆兰 (2026-12-03)
const GHOST = ROBOTS.GHOST;        // 信标 (2026-12-25): quiet steps, plain smoke, invisibility, spike burst
const GARN = ROBOTS.GARN;          // 加尼耶 (2026-12-25): flare, EMP mine, 战车
const MAMBA = ROBOTS.MAMBA;        // 曼巴 (2026-12-22): wall hang, boosted jump, giddy smoke, sting gun
const SINEVA = ROBOTS.SINEVA;      // SINEVA 深蓝 (2026-12-25): chest shield, wall gear, rage
const WARDEN = ROBOTS.WARDEN;      // 典狱长 (2026-12-25): iron grip, shock collar, Enhance, radiation searchlight
const BEACON = ROBOTS.BEACON;      // 信标 (2026-12-06): slide, hook, stun bomb, beacon
const blastMul = t => (t && t.agent === 'salvo') ? SALVO.blastMul : 1;
/* Blast's frag grenade: lobbed, bounces, goes off fuseMs after the throw.
   Full damage inside `full`, linear to nothing at `radius`, and blocked by
   geometry between the blast and the target's chest. The thrower is never
   hurt by their own. Must match GREN in public/effects.js. */
/* `bounce` is what it keeps off geometry. It was 0.42, which sent a frag
   skipping back out of the room it was thrown into; at 0.22 it stays near
   where it lands. `bodyBounce` is the same number for a PERSON, lower again
   because flesh absorbs: a grenade thrown at someone now drops at their
   feet instead of flying through them, which it used to do -- bodies were
   not in the collision test at all. `bodyR` is the half-width of the box
   that stands in for a player (see bodyBoxes). */
const GRENADE = { charges: 2, cooldownMs: 30000, fuseMs: 2000, gravity: 14, bounce: 0.22,
                  bodyBounce: 0.12, bodyR: 0.45,
                  friction: 0.62, radius: 5.5, full: 1.5, dmg: 90, maxSpeed: 26 };
/* Blast's zone: 25s of buffs, then 90s before it can be used again. Only
   the regen lives here — sprint, aim speed and spread are client feel, and
   the server's movement check already bounds sprint. */
const ZONE = { ms: 25000, cdMs: 90000, regen: 10, reloadMul: 0.6 };
/* ASEED'S G, FOCUS (Jack, 2026-12-05): 4s of sharper senses. The client does
   the feel (spread x0.5, faster ADS, +20% speed, enemies within 40m outlined);
   the server owns the timers, the kill reward and the "heard" pushes: anyone
   firing within hearMs' 80m is sent to him. A kill while it runs makes G ready
   at once and gives +30 HP, which may go over 100 up to overCap; anything over
   max is taken off when the 4s end (or shot off first). Cooldown counts from
   the END of the 4s. Keep in step with FOCUS in public/weapons.js. */
const FOCUS = { ms: 4000, cdMs: 25000, hear: 80, killHp: 30, overCap: 130 };
/* THE MED KIT (Jack, 2026-12-05): every agent, every mode. Hold T to heal
   rate HP a second up to max; nothing heals for waitMs after the last hit.
   Unlimited. The client slows you and keeps the gun down while it is held. */
const MEDKIT = { rate: 10, waitMs: 3000 };
/* FALL DAMAGE (Jack, 2026-11-27). Drops up to `safe` are free - a jump peaks
   at 2.3m and Blast's double jump at 4.1m, so normal movement never hurts -
   then `perM` a metre (halved to 5, Jack 2026-12-05), so about 25m is lethal from full. Aseed's landing roll
   (V in the air) takes `rollMul` of it. Ladders, mantles, Blast's air dash
   and his double jump restart the count (the client says which, in `fl`). A fall death goes to
   whoever last hurt you inside `creditMs`. Must match FALL in loop.js. */
const FALL = { safe: 5, perM: 5, rollMul: 0.5, zoneMul: 0.1, creditMs: 5000, air: 0.12, footR: 0.3 };   // zoneMul: Blast in his zone takes 10% (2026-12-02)
// Smoke bolt: no damage. Anyone standing in the cloud is tagged for markMs,
// and the tag renews every tick they stay in it. Must match the client's
// SMOKEFX radius/top/markMs or the cloud you see won't match the one that tags.
const SMOKE = { charges: 2, cooldownMs: 30000, speed: 52, ms: 10000,
                radius: 5.5, top: 3.4, markMs: 4000 };

// Ground fire was a client-only visual; the server now tracks the pools too,
// because standing in one has to actually hurt. radius/ms MUST match the
// client's GFIRE or the fire you see won't be the fire that burns you.
// top: feet height above which you are clear of it (on a crate, say).
// graceMs: how long the burn lingers after you step out.
// dps is deliberately higher than XBOW.burnDps: a direct hit already lands 50-90
// up front, whereas a pool only hurts you for as long as you choose to stand
// in it. Keep in step with the client's GFIRE.dps.
// lingerDps/lingerMs: you walk out of a pool still alight, but burning at a
// lower rate than the fire itself. graceMs only covers gaps between ticks
// while you are still standing in it.
const FIRE = { radius: 4.35, ms: 9000, top: 1.0, graceMs: 1200, dps: 18,
               lingerDps: 6, lingerMs: 5000 };

// Blade melee (must match the client's BLADE entry)
const MELEE = { combo: [22,22,28,28,70], windowMs: 1600, rateMs: 320, reach: 3.4, arc: 0.5,
  /* the charged cut: timed HERE, from 'meleeCharge' to the 'melee' that
     carries heavy - keep in step with HEAVY in public/weapons.js. `slack`
     forgives jitter between the two packets; `maxHoldMs` lets a hold go
     stale (a charge is not a cut banked for later). */
  heavy: { minMs: 250, fullMs: 1100, min: 35, max: 85, reachAdd: 0.6, slack: 60, maxHoldMs: 15000,
           speedFrom: 2, speedTo: 13, speedGain: 0.5 } };   // the stab hits harder the faster you are moving (the server's own measure of it)
let arrowSeq = 0;
/* ----------------------------- Match format ------------------------------
   Multiplayer is round-based and has no bots. Kill the opposition to take a
   round; first to MATCH.winsNeeded rounds takes the match, then everything
   resets and it runs again. Death inside a round is elimination — you sit it
   out until the next one, which is what makes a round worth winning. */
/* prepMs is the buy window, and it is the same before round 1 as it is
   between rounds — it is all "prep" to the player, so one number. */
const MATCH = { winsNeeded: 3, prepMs: 30000, endMs: 7000, minPlayers: 2, rejoinMs: 60000,
                maxPlayers: 5 };
/* THE TWO MODES (Jack, 2026-12-03). DUEL is the round-based duel above and
   has NO mission pieces (no fuses, vault, drive or extract). MISSION is
   played in TEAMS OF TWO: a party plays as one team, solo players are paired
   (so there are always at least two teams), teammates cannot hurt each
   other, a round is a TEAM's (the last team standing, or the mission done),
   and the map's mission runs. PLAN-power-station-mission.md. */
const MODES = ['duel', 'mission'];
const modeOf = m => MODES.includes(m) ? m : 'duel';
/* Jack, 2026-12-03 (after stage 2): THREE teams at most, each of ONE or
   TWO players, and a run starts with one player. */
const TEAM = { size: 2, maxTeams: 3, maxPlayers: 6 };
const capOf = room => room.mode === 'mission' ? TEAM.maxPlayers : MATCH.maxPlayers;
/* the people in a room: TxF the boss (stage 4) rides in `players` so every
   weapon can hit him, but he is never a seat, a team or a spawn */
const humansOf = room => [...room.players.values()].filter(q => !q.boss);
const humanCount = room => humansOf(room).length;   // not TxF, not the Haavk soldiers (both ride in `players` with `boss`)
const teamCount = room => new Set(humansOf(room).map(q => q.team).filter(Boolean)).size;
/* room for `n` more (a party of n), in a mission room as a team of its own
   (or, for one, a seat on a solo's team) */
function seatsFor(room, n) {
  n = n || 1;
  if (humanCount(room) + n > capOf(room)) return false;
  if (room.mode !== 'mission') return true;
  return n > 1 ? teamCount(room) < TEAM.maxTeams : teamFor(room, null) !== null;
}
/* teammates: two different players on one team, in a mission room */
/* TxF and the Haavk soldiers are one side; two teams that CONNECTED (stage 3)
   are allies and count as mates too: no damage either way */
const sideOf = t => t === 'boss' ? 'haavk' : t;
const mates = (room, a, b) => !!(room && room.mode === 'mission' && a && b && a !== b && a.id !== b.id && a.team && b.team
  && (sideOf(a.team) === sideOf(b.team) || allied(room, a.team, b.team)));
const allied = (room, a, b) => !!(room && room.run && room.run.allies && a && b && a !== b && room.run.allies.some(x => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a)));
/* a team for someone joining a mission room: their party's team if a
   partner is already in; otherwise a solo team with a seat, but only while
   that still leaves two teams; otherwise a new team */
function teamFor(room, party) {
  const ps = humansOf(room);
  if (party) { const mate = ps.find(q => q.party === party && q.team); if (mate && ps.filter(q => q.team === mate.team).length < TEAM.size) return mate.team; }
  const teams = new Map(); for (const q of ps) if (q.team) teams.set(q.team, (teams.get(q.team) || []).concat(q));
  if (teams.size < TEAM.maxTeams) for (let n = 1; ; n++) if (!teams.has('t' + n)) return 't' + n;   // a team of your own while there is room for one
  if (!party) for (const [t, m] of teams) if (m.length < TEAM.size && m.every(q => !q.party)) return t;   // else a solo's spare seat
  return null;                                                                                        // no team for you here
}
const teamsOf = list => new Set(list.map(q => q.team || q.id));
/* Round starts must not drop two people in sight of each other. SPAWN_APART
   is the minimum separation; the picker also prefers spawns with geometry
   between them, so nobody can be shot before they have moved. */
const SPAWN_APART = 22;
/* Economy. You carry one MAIN (rifle / sniper / shotgun) and one SIDE (either
   pistol) — buying within a category replaces what you had there, no refund,
   so money is worth saving. The crossbow, smoke and blade are always yours and
   cost nothing. Money resets per MATCH, never between rounds.
   Slots match the client's WEAPONS: 0 rifle, 1 sniper, 2 shotgun, 3 pistol,
   4 pistol X. */
const ECON = { start: 200, win: 200, loss: 100 };
/* Mission mode (2026-12-04, Jack): every run starts on ECON.start ($200) and
   buys only at a WEAPON STATION (map.mission.shops, works.js SHOPS) - "add
   loot from bots and boss": a Haavk soldier pays its killer `soldier`, TxF
   `boss` (whoever hit them last, within `creditMs`). A map with no stations
   (绿洲镇 for now) keeps the old buy window. `reach` is from the spot in
   front of a station's face. */
const SHOP = { reach: 1.6, reachY: 1.5 };
const LOOT = { soldier: 100, boss: 300, creditMs: 10000 };
/* A HEALTH POTION bought at a weapon station (Jack, 2026-12-04: "add a
   health potion that can be brought in the weapons machine"). Carried, not
   drunk on the spot: B drinks one, in a live run, when you are hurt, no more
   often than gapMs. Mission rooms on a map with stations only. Keep price,
   heal and max in step with FLASK_C in public/hud.js. */
const FLASK = { price: 100, heal: 60, max: 2, gapMs: 1500 };
/* ARMOR (Jack, 2026-12-06): PLATES of 25 bought in the shop at $2 a point
   ($50), up to 4 carried; F puts one on, which takes 1 s; worn armor stops at
   100. Worn armor takes ALL the damage of a hit first, then health does.
   Guns, blades, blasts, abilities, TxF, Haavk and 哈姆克 hit it; falls and
   burning go straight to health. Die and the armor and plates are gone; live
   through the round and you keep them. Keep in step with hud.js ARMOR_C. */
const ARMOR = { max: 100, step: 25, perPoint: 2, carry: 4, putMs: 1000 };
/* the part of a hit the armor does NOT take: call it with the damage, take the result off hp */
/* 曼巴's poison in someone: every hit on them lands harder (MAMBA.sting.hurtMul) */
function poisonMul(t) { return t.mPoison && !(t.npc || t.boss || t.hamke) ? MAMBA.sting.hurtMul : 1; }
/* 典狱长 (robots.js WARDEN): what he deals while Enhanced, and what he takes.
   `by` is given for a direct hit only (a shot, a blade, a bite): it decides
   whether the hit was close. */
const wardenOut = by => by && by.agent === 'warden' && by.wRageUntil > Date.now() ? WARDEN.rage.mul : 1;
function wardenTake(t, by, melee) {
  if (t.agent !== 'warden') return 1;
  const G = WARDEN.grip, near = by && by !== t && (melee || Math.hypot(by.x - t.x, (by.y || 0) - (t.y || 0), by.z - t.z) <= G.near);
  return (near ? G.nearMul : G.mul) * (t.wRageUntil > Date.now() ? WARDEN.rage.takeMul : 1);
}
function soak(t, dmg, asIs, by, melee) {
  if (!asIs) dmg *= poisonMul(t);
  dmg *= wardenOut(by) * wardenTake(t, by, melee);
  dmg = svTake(t, dmg);                                        // SINEVA: his rage, then the chest shield, before armor
  if (!(t.armor > 0) || !(dmg > 0)) return dmg;
  const a = Math.min(t.armor, dmg);
  t.armor -= a;
  io.to(t.id).emit('armor', { a: Math.round(t.armor), n: t.plates || 0, hit: Math.round(a) });
  return dmg - a;
}
function armorOff(p) { p.plateAt = 0; if (p.armor || p.plates) { p.armor = 0; p.plates = 0; io.to(p.id).emit('armor', { a: 0, n: 0 }); } }
/* Pistol X out-damages the Pistol (40 vs 30) at the same rate class, so at a
   matched price there was never a reason to buy the Pistol. It costs double. */
const PRICES = [150, 300, 150, 50, 100, 250, 200];   // slot 5: the S12K, 6: the VEX-9
/* What each gun actually does. This used to come from the CLIENT — the fire
   handler read d.dmg and d.range off the packet — so three lines in a browser
   console bought you a 99999-damage rifle with 400m of reach that shot
   through the map. The client now says only WHICH weapon it fired; every
   number comes from here.

   Must stay in step with WEAPONS in public/weapons.js. Index is the shop
   slot, the same one PRICES uses.
   pellets is how many 'fire' events one trigger pull is allowed to send
   (the shotgun sends one per pellet), and fireRate is the gap between pulls
   in ms — together they are the rate limit, because nothing stopped a
   patched client firing a sniper a hundred times a second. */
const GUNS = [
  { name:'RIFLE',    dmg:25,  range:240, fireRate:95,   pellets:1, magMax:30, reserveMax:120, reloadMs:1600 },
  { name:'SNIPER',   dmg:110, range:400, fireRate:1200, pellets:1, magMax:5,  reserveMax:25,  reloadMs:2400 },
  { name:'SHOTGUN',  dmg:12,  range:60,  fireRate:900,  pellets:8, magMax:6,  reserveMax:36,  reloadMs:2200 },
  { name:'PISTOL',   dmg:30,  range:180, fireRate:200,  pellets:1, magMax:12, reserveMax:60,  reloadMs:1200 },
  { name:'PISTOL X', dmg:40,  range:180, fireRate:170,  pellets:1, magMax:10, reserveMax:50,  reloadMs:1100 },
  { name:'S12K',     dmg:9,   range:45,  fireRate:200,  pellets:8, magMax:20, reserveMax:60,  reloadMs:3000 },   // semi-auto, 20-round drum
  { name:'VEX-9',    dmg:18,  range:140, fireRate:65,   pellets:1, magMax:30, reserveMax:150, reloadMs:1700 },   // suppressed 9mm SMG (2026-12-05)
];
/* Ammunition was counted only in the browser, so a patched client simply
   never ran out. The server keeps the real magazines; the client keeps its
   own copy for the HUD and is corrected after every shot it fires. */
function ammoOf(p, slot) {
  if (!p.ammo) p.ammo = {};
  if (!p.ammo[slot]) p.ammo[slot] = { mag: GUNS[slot].magMax, reserve: GUNS[slot].reserveMax };
  return p.ammo[slot];
}
function fillAmmo(p, slot) {
  if (!p.ammo) p.ammo = {};
  p.ammo[slot] = { mag: GUNS[slot].magMax, reserve: GUNS[slot].reserveMax };
}
/* A reload started earlier may have finished by now. Resolved lazily so
   there is nothing to tick. */
function settleReload(p, now) {
  if (!p.reloadAt || now < p.reloadAt) return;
  const slot = p.reloadSlot, g = GUNS[slot];
  p.reloadAt = 0;
  if (!g) return;
  const a = ammoOf(p, slot);
  const take = Math.min(g.magMax - a.mag, a.reserve);
  a.mag += take; a.reserve -= take;
}
function sendAmmo(p, slot) {
  const a = ammoOf(p, slot);
  io.to(p.id).emit('ammo', { slot, mag: a.mag, reserve: a.reserve });
}
/* Network jitter means a burst never arrives on an exact cadence, so allow a
   shot a little early rather than eating legitimate ones. */
const RATE_SLACK = 0.75;
/* Passive detection. Everyone has it, nobody equips it. When an opponent
   makes a noise — firing a gun, loosing a bolt — it picks them out through
   walls for revealMs, then sleeps for cooldownMs. The same window also lights
   up hazards on the client: fire pools and smoke clouds stand in for traps
   until there are real ones. */
const DETECT = { revealMs: 4000, cooldownMs: 30000, range: 40 };
/* A bounced bolt is spent: it keeps BOUNCE.keep of its speed and no more
   than BOUNCE.lifeS to run, so banking one round a corner is a short, close
   shot rather than a second full-length flight. */
const BOUNCE = { keep: 0.55, lifeS: 1.1 };
/* Hitting an underside is not a landing and not a bounce: the bolt stops
   dead against the surface and drops straight down from the point of
   contact, rather than skipping along the roof. */
const MAIN_SLOTS = [0, 1, 2, 5, 6];       // 5: the S12K
const SIDE_SLOTS = [3, 4];
const MAX_MAIN = 2, MAX_SIDE = 1;        // what you can carry at once
/* Hit zones, in the usual shooter convention: the head hurts most, the torso
   is the baseline, arms and legs hurt less. Each zone is a sphere per stance,
   [height above the feet, radius]; stance order is stand / crouch / prone, so
   crouching and going prone still shrink you.
   The arms sphere deliberately WRAPS the torso — that is how a shot near the
   edge of the silhouette reads as an arm while one through the middle reads
   as the torso. hitZone drops arms whenever the torso was also hit.
   KEEP IN SYNC with the client's copy in weapons.js. */
/* [height above the feet, radius] per stance: stand / crouch / prone.
   head and body are EXACTLY the old two-box model, and the head-vs-body
   boundary is still decided between those two alone, so nothing that used to
   connect reads differently.
   core is the torso proper, sitting INSIDE body. A body hit is then split:
   inside the core it is a torso hit, in the ring between core and body it is
   an arm. That ring is where the model's arms actually are — the visible
   figure is only about 0.41 wide, so a 0.55 "arms" sphere outside body would
   have sat in empty air and never been hit, which is exactly what happened. */
const HITBOX = {
  /* head now matches the model: its head box is 0.26x0.28 at 1.68 with a
     helmet on top, so the head occupies y1.54-1.87 and is 0.15 half-wide.
     The old sphere was r0.30 at 1.70 — reaching 14cm down into the chest,
     13cm of empty air above the helmet, and twice as wide as the head. */
  head:  [[1.70,0.19],[1.22,0.18],[0.55,0.22]],
  body:  [[1.05,0.55],[0.70,0.50],[0.32,0.45]],
  /* shoulders and upper arms: the torso sphere stops at y1.60, but the arm
     boxes run to 1.75, so without this the upper arms were a dead zone that
     swallowed shots entirely. */
  upper: [[1.45,0.45],[1.00,0.40],[0.32,0.45]],
  legs:  [[0.32,0.34],[0.18,0.28],[0.20,0.34]],
};
/* How far off the target's centre line a body hit has to be to count as an
   arm. Measured as the perpendicular distance from the shot line to their
   vertical axis, NOT a second sphere: a sphere small enough to exclude the
   arms also excludes the upper chest, so central shots at shoulder height
   would have scored as arm hits. The model's torso is 0.5 wide and its arms
   sit between 0.27 and 0.41 out, so 0.26 separates them cleanly. */
const CORE_R = [0.26, 0.26, 0.30];
/* Resupply point: the big crate dead centre of the map. Walk into it and
   your ammo is topped up (the client owns ammo, so it does that bit); in a
   match it also pays cash, but only ONCE per player per round, or standing
   on it would be an income stream. radius covers standing against the crate
   or on top of it — the crate itself is 6x6. */
/* The crate holds two separate prizes. The cash is ONE per round for the
   whole room. The ammo used to top anyone up, any time they walked in, which
   made the middle of the map a free refill station — it is now one player
   every ammoMs, shared, and only while a round is live. Outside a live round
   it is free: the buy window already hands you a full magazine with a gun. */
/* WHERE it is comes from the room's map (room.resupply); these are the
   numbers that are the same wherever it stands. */
const RESUPPLY = { radius: 5.0, cash: 100, ammoMs: 30000 };
/* Health potions. Five scattered each round, each one gone for the round
   once anybody takes it.

   heals is PER PLAYER, not per room: your first potion of the round gives
   40, your second 30, and so on. Room-wide falloff would punish the second
   player for the first one's pickup; per-player is what stops one person
   hoovering up all five and topping back to full each time. The last value
   repeats if somehow all five go to one player.

   apart keeps them from clustering, and they stay clear of the resupply
   crate so the middle of the map isn't the answer to everything. */
const POTION = { n: 5, radius: 1.7, apart: 20, clearOfCrate: 12,
                 heals: [40, 30, 20, 15, 10] };
function placePotions(room) {
  const out = [];
  for (let i = 0; i < POTION.n; i++) {
    let best = null, bestNearest = -1;
    for (let tries = 0; tries < 160; tries++) {
      const c = randomSpawn(room);
      if (Math.hypot(c.x - room.resupply.x, c.z - room.resupply.z) < POTION.clearOfCrate) continue;
      let nearest = Infinity;
      for (const o of out) nearest = Math.min(nearest, Math.hypot(c.x - o.x, c.z - o.z));
      if (nearest >= POTION.apart) { best = c; break; }      // good enough, take it
      if (nearest > bestNearest) { bestNearest = nearest; best = c; }
    }
    out.push({ x: best.x, z: best.z, taken: false });
  }
  room.potions = out;
  io.to(room.id).emit('potions', { at: out.map(p => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })) });
}
/* Which are still there, as one byte — the positions only change at the
   start of a round, so they ride in their own event rather than the tick. */
function potionMask(room) {
  let m = 0;
  (room.potions || []).forEach((p, i) => { if (!p.taken) m |= (1 << i); });
  return m;
}
/* ============================ THE MISSION ==================================
   绿洲镇 (maps.js `oasis`, `map.mission`): three fuse boxes round the town,
   the vault door that opens when all three are live, 哈姆克's drive in the
   vault, and the win zone at the drain off the qanat. Carry the drive to it
   and the round is yours outright. All of it is the server's: the client
   only asks ("I started holding H on fuse 2", "I held it long enough",
   "pick the drive up") and is told what is true in a 'mission' event,
   sent whenever something changes - nothing rides in the snapshot.

   - A fuse is switched ON by holding H for onMs and OFF by holding for
     offMs. Anyone may switch one off again until all three are on; then
     the vault opens and stays open for the rest of the round.
   - The hold is timed HERE (mUse starts it, mDone claims it), with slack,
     as the sword's charge is: a client cannot claim a hold it did not make.
   - The drive is picked up by pressing H at it. Its carrier is shown to
     everyone and moves a little slower (the client's speed, MISSION_C.slow).
     Die and it drops where you fell; anyone can take it from there.
   - Everything resets at every round start and every buy window. */
/* THE H DOORS (2026-12-04, Jack: "a working door whereby i press h to
   open"): boxes of mat 'hdoor' (绿洲镇's airlock and the clinic's front
   door). Anyone presses H beside one to open it or shut it, in any mode.
   Shut, the box stops bodies and shots like any wall; open, its rect is
   lifted out of every test. The server owns the state; the lockdown does
   not touch them. A door will not shut on a body standing in it. */
const HDOOR = { reach: 2.0, reachY: 1.6, body: 0.45 };
function hdoorsReset(room){
  if (!room.hdoors){
    room.hdoors = [];
    room.map.boxes.forEach((b, i) => { if (b.mat === 'hdoor' && room.rects[i]) room.hdoors.push({ r: room.rects[i], b, shut: { miny: room.rects[i].miny, maxy: room.rects[i].maxy }, open: false }); });
  }
  for (const D of room.hdoors){ D.open = false; D.r.miny = D.shut.miny; D.r.maxy = D.shut.maxy; }
}
function hdoorsState(room){ return (room.hdoors || []).map(D => D.open ? 1 : 0); }
function hdoorsSend(room){ if (room.hdoors && room.hdoors.length) io.to(room.id).emit('hdoors', hdoorsState(room)); }
function hdoorNear(D, p){
  const b = D.b, dx = Math.max(0, Math.abs(p.x - b.x) - b.w / 2), dz = Math.max(0, Math.abs(p.z - b.z) - b.d / 2);
  return Math.hypot(dx, dz) <= HDOOR.reach && Math.abs((p.y || 0) - (b.y || 0)) <= HDOOR.reachY;
}
function hdoorBlocked(room, D){
  const r = D.shut, b = D.b;
  for (const q of room.players.values()){
    if (!q.alive) continue;
    if (q.x > b.x - b.w / 2 - HDOOR.body && q.x < b.x + b.w / 2 + HDOOR.body && q.z > b.z - b.d / 2 - HDOOR.body && q.z < b.z + b.d / 2 + HDOOR.body
        && (q.y || 0) < r.maxy && (q.y || 0) + 1.8 > r.miny) return true;
  }
  return false;
}
const MISSION = { onMs: 5000, offMs: 3000, slackMs: 150, reach: 1.9, reachY: 1.6, grab: 1.8 };
function missionReset(room) {
  collapseSet(room, false);                                            // 绿洲镇: the ground back up, the rubble out (stage 3)
  hdoorsReset(room); hdoorsSend(room);                                // the H doors: every one shut again (after the collapse gives the lab back)
  /* the doors the fuses open: the vault's and (2026-12-04) the lab stair's.
     Without a mission (a duel room) the lab is simply open and the vault shut. */
  const doors = [];
  room.map.boxes.forEach((b, i) => { if ((b.mat === 'vaultdoor' || b.mat === 'labdoor' || b.mat === 'flueseal' || b.mat === 'cistdoor') && room.rects[i]) doors.push({ r: room.rects[i], lab: b.mat === 'labdoor', flue: b.mat === 'flueseal', cist: b.mat === 'cistdoor' }); });
  for (const D of doors){ if (D.r.closed) Object.assign(D.r, D.r.closed); else D.r.closed = { miny: D.r.miny, maxy: D.r.maxy }; }
  const M = room.mode === 'mission' && room.map.mission;
  if (!M) { for (const D of doors) if (D.lab || D.flue || D.cist){ D.r.miny = -60; D.r.maxy = -59; } room.mission = null; return; }   // duel has no mission pieces
  if (M.type === 'data') { dataReset(room); return; }                 // the Power Station's data run
  hamkeRemove(room);                                                    // 哈姆克 back in his office (stage 2)
  room.mission = { lk: 0, lkEmpty: 0, fogAt: 0, loot: (M.loot || []).map(L => ({ by: null, x: L.x, y: L.y, z: L.z, gone: false })), fuses: M.fuses.map(() => 0), vault: false, doors: doors.filter(D => !D.flue && !D.cist).map(D => D.r), flue: doors.filter(D => D.flue).map(D => D.r), cdoors: doors.filter(D => D.cist).map(D => D.r), tk: [],   // tk: the teams that took it at the clinic; flue: the hatch the drive opens
                   drive: { by: null, x: M.drive.x, y: M.drive.y, z: M.drive.z, home: true } };
  hamkeOpen(room.mission.cdoors);                                      // the cistern's own doors stand open until the lockdown
  for (const p of room.players.values()) p.mUse = null;
  missionSend(room);
}
function missionState(room){
  const m = room.mission; if (!m) return null;
  if (m.type === 'data') return dataState(room);
  return { f: m.fuses.slice(), v: m.vault ? 1 : 0, tk: m.tk.slice(),
           d: { by: m.drive.by, x: +m.drive.x.toFixed(2), y: +m.drive.y.toFixed(2), z: +m.drive.z.toFixed(2), home: m.drive.home ? 1 : 0 },
           l: (m.loot || []).map(L => ({ by: L.by, x: +L.x.toFixed(2), y: +L.y.toFixed(2), z: +L.z.toFixed(2), g: L.gone ? 1 : 0 })),
           lk: m.lk || 0, cz: m.cz || 0, hk: room.hamke && room.hamke.alive ? hamkeHk(room) : null,
           mn: m.mn || 0, ro: m.roadOpen ? 1 : 0,                                                   // stage 5: 哈姆克 on the minaret (1) or fallen (2); the road gate open
           k: m.key ? { t: m.key.team, x: +m.key.x.toFixed(2), y: +m.key.y.toFixed(2), z: +m.key.z.toFixed(2), g: m.key.gone ? 1 : 0 } : null };   // stage 2: the lockdown (1 on, 2 he is beaten) and 哈姆克
}
function missionSend(room, extra){ const st = missionState(room); if (st) io.to(room.id).emit('mission', Object.assign(st, extra || {})); }
function missionNear(room, p, i){
  const f = room.map.mission.fuses[i]; if (!f) return false;
  return Math.hypot(p.x - f.x, p.z - f.z) <= MISSION.reach && Math.abs((p.y || 0) - f.y) <= MISSION.reachY;
}
function missionOpenVault(room){
  const m = room.mission; if (m.vault) return;
  m.vault = true;
  for (const r of m.doors){ r.miny = -60; r.maxy = -59; }     // out of every test, rays and bodies alike
}
/* Has this player's team taken the mission at the clinic? (a map without a take point needs none) */
/* Is p at a weapon station? (mission rooms on a map that has them) */
function shopStations(room){ const M = room.mode === 'mission' && room.map.mission; return M && M.shops && M.shops.length ? M.shops : null; }
function shopNear(room, p){
  const S = shopStations(room); if (!S) return false;
  return S.some(s => Math.hypot(p.x - s.x, p.z - s.z) <= SHOP.reach && Math.abs((p.y || 0) - (s.y || 0)) <= SHOP.reachY);
}
/* A soldier or TxF down: their loot goes to whoever hit them last. */
function lootPay(room, e, amt){
  const k = e.lastHitBy && Date.now() - (e.lastHitAt || 0) < LOOT.creditMs ? room.players.get(e.lastHitBy) : null;
  if (!k || k.npc || k.boss || !amt) return;
  k.money = (k.money || 0) + amt;
  io.to(k.id).emit('loot', { amt, money: k.money, from: e.npc ? 'soldier' : e.hamke ? 'hamke' : 'boss' });
  sendMeta(room, false);
}
function missionTookBy(room, p){
  const m = room.mission; if (!room.map.mission.take) return true;
  return m.tk.includes(p.team || p.id);
}
/* The drive falls where its carrier fell. Called BEFORE the body is moved. */
function missionDrop(room, p){
  const m = room.mission; if (!m) return;
  /* the loot they carried falls round them */
  if (m.loot){ let k = 0, any = false;
    for (const L of m.loot) if (!L.gone && L.by === p.id){
      const a = k++ * 2.1, x = p.x + Math.cos(a) * 0.35, z = p.z + Math.sin(a) * 0.35;
      Object.assign(L, { by: null, x, z, y: floorUnder(room, x, z, (p.y || 0) + 0.3) }); any = true; }
    if (any && m.drive.by !== p.id) missionSend(room, { lootDrop: p.name }); }
  if (!m.drive || m.drive.by !== p.id) return;
  const y = floorUnder(room, p.x, p.z, (p.y || 0) + 0.3);
  Object.assign(m.drive, { by: null, x: p.x, y, z: p.z, home: false });
  missionSend(room, { dropped: p.name });
}
/* 绿洲镇's loot: count what these players carry for their team, and take it off the field */
function lootBank(room, R, ids){
  const m = room.mission; if (!m || !m.loot) return;
  for (const L of m.loot) if (!L.gone && L.by && ids.includes(L.by)){ L.gone = true; R.loot = (R.loot || 0) + 1; }
}
/* The carrier reached the drain: the round is theirs. */
function missionCheckWin(room){
  const m = room.mission, W = room.map.mission && room.map.mission.win;
  if (!m || !W || !m.drive || !m.drive.by || room.match.phase !== 'live' || room.match.forceWinner || m.lk === 1 || m.cz) return;   // ... and the collapse buries it (stage 3)   // the lockdown shuts the drain too
  const p = room.players.get(m.drive.by); if (!p || !p.alive) return;
  if (p.x >= W.x0 && p.x <= W.x1 && p.z >= W.z0 && p.z <= W.z1 && (p.y || 0) < 1.5){
    room.match.forceWinner = p.id;
    missionSend(room, { won: p.name });
  }
}
/* THE DATA RUN (the Power Station, 2026-12-03; PLAN-power-station-mission.md
   stage 2). map.mission = { type: 'data', start, sites }.
   - Take the mission at `start` (press H): only that TEAM can collect.
   - Five sites. `grab`: press H. `dl`: hold H for DATA.dlMs; let go (or be
     moved off, or die) and it pauses, keeping what it has. One holder a site.
   - The data is the TEAM's. If every member of the team is down (or gone)
     it drops where the last of them was; another team picks it up (H) and
     the mission is theirs. A team wiped with nothing collected just frees
     the mission for whoever takes it next.
   - With all five, back at `start`: hold H for DATA.copyMs to copy it. For
     now (stage 2) the copy wins the round for the team; stage 4 makes it
     release TxF instead.
   - The server times every hold (dUse starts it, the tick finishes it);
     the client only shows it. Everything resets each round. */
const DATA = { dlMs: 20000, copyMs: 10000, reach: 2.0, reachY: 1.6, dropGrab: 1.8 };
function dataReset(room) {
  const M = room.map.mission;
  lockClear(room); bossRemove(room);
  room.mission = { type: 'data', team: null, got: M.sites.map(() => 0), prog: M.sites.map(() => 0), held: [],
                   drop: null, copy: 0, done: false, last: null, gone: false,
                   key: null,       // TxF's keycard (stage 4): { team, x, y, z, last, gone }
                   lock: null };    // the hall's lockdown: { rects, covers, open }
  for (const p of room.players.values()) p.dUse = null;
  soldiersSpawn(room, Date.now());                    // stage 5: four fresh squads every run
  missionSend(room);
}
function dataState(room) {
  const m = room.mission;
  const k = m.key, L = m.lock, b = room.boss && room.boss.alive ? room.boss : null, now = Date.now();
  return { t: 'data', team: m.team, g: m.got.slice(), p: m.prog.map(v => Math.round(v)), h: m.held.slice(), c: Math.round(m.copy), done: m.done ? 1 : 0,
           gone: m.gone ? 1 : 0,
           dr: m.drop ? { x: +m.drop.x.toFixed(2), y: +m.drop.y.toFixed(2), z: +m.drop.z.toFixed(2) } : null,
           k: k ? { t: k.team, gone: k.gone ? 1 : 0, x: +k.x.toFixed(2), y: +k.y.toFixed(2), z: +k.z.toFixed(2) } : null,
           lk: L ? (L.open ? 2 : 1) : 0, lo: L && L.open ? Math.max(0, L.open - now) : 0,
           bs: b ? { id: b.id, max: b.maxHp, pr: b.prime ? 1 : 0, w: b.ai.w, ch: Math.max(0, (b.ai.fireAt || 0) - now), up: Math.max(0, b.ai.born + BOSS.riseMs - now) } : null };
}
const dataAt = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) <= (r || DATA.reach) && Math.abs((p.y || 0) - q.y) <= DATA.reachY;
/* what a hold is on: a site index, or -2 for the copy at the start */
const dataSpot = (room, i) => i === -2 ? room.map.mission.start : room.map.mission.sites[i];
function dataHoldEnd(room, p, now) {             // let go: the site keeps what it has
  const m = room.mission, u = p.dUse; p.dUse = null;
  if (!m || !u) return;
  const add = Math.max(0, now - u.at);
  if (u.i === -2) m.copy = Math.min(DATA.copyMs, m.copy + add); else m.prog[u.i] = Math.min(DATA.dlMs, m.prog[u.i] + add);
  missionSend(room);
}
function dataTick(room, now) {
  const m = room.mission; if (!m || m.type !== 'data' || room.match.phase !== 'live') return;
  /* holds: finish them, or end them if the holder can no longer hold */
  for (const p of room.players.values()) {
    const u = p.dUse; if (!u) continue;
    if (!p.alive || p.team !== m.team || !dataAt(p, dataSpot(room, u.i))) { dataHoldEnd(room, p, now); continue; }
    const need = u.i === -2 ? DATA.copyMs : DATA.dlMs, have = (u.i === -2 ? m.copy : m.prog[u.i]) + (now - u.at);
    if (have < need) continue;
    p.dUse = null;
    if (u.i === -2) {
      m.copy = DATA.copyMs; m.done = true;
      missionSend(room, { copied: p.name });
      lockStart(room, now);                                  // stage 4: the copy releases TxF and the hall locks
    } else {
      m.prog[u.i] = DATA.dlMs; m.got[u.i] = 1; m.held.push(u.i);
      missionSend(room, { got: u.i, by: p.name });
    }
  }
  /* the team's data: where its last standing member is, and dropped when none is */
  if (m.team && !m.gone) {
    const up = [...room.players.values()].filter(q => q.alive && !q.boss && q.team === m.team);
    if (up.length) m.last = { x: up[0].x, y: up[0].y || 0, z: up[0].z };
    else if (humansOf(room).some(q => q.team === m.team && q.out)) { m.gone = true; missionSend(room, { left: m.team }); }   // they got out with it
    else {
      const was = m.team; m.team = null;
      if (m.held.length && m.last) {
        m.drop = { x: m.last.x, y: floorUnder(room, m.last.x, m.last.z, m.last.y + 0.3), z: m.last.z };
        missionSend(room, { dropped: was });
      } else missionSend(room, { freed: was });
    }
  }
}
/* ===================== THE RUN (Jack, 2026-12-03) =====================
   Mission mode is one 15-minute RUN a match, scored, not rounds: three
   teams at most (each one or two), it starts with one player, nobody waits
   for an opponent, and the goal is to GET OUT.
   - The CITY GATE (the main gate): only a team holding TxF's keycard.
   - The EXIT TUNNEL behind the west cooling tower: no keycard needed, but
     ONE team only; when that team has nobody left inside, its gate drops.
   - At 15:00 TxF wakes and kills everyone still inside (on 绿洲镇, with no
     TxF, time simply runs out).
   - Score a team when it gets out: the way out, the keycard, each piece of
     data it carries (and on 绿洲镇 哈姆克's drive). Keycard + all five data
     out of the gate is the WIN; the best score heads the results.
   Getting out takes you off the field: you watch the rest (alive false,
   p.out says how). The server owns all of it; 'run' tells the clients. */
const RUN = { ms: 15 * 60000, endMs: 15000,
              tunnelMs: 5 * 60000 };   // the exit tunnel opens with 5:00 left (Jack, 2026-12-03), then shuts after one team
const ALLY = { range: 8, askMs: 20000 };
const SCORE = { tunnel: 100, gate: 200, road: 150, drain: 300, key: 100, hamke: 100, cistern: 150, data: 40, drive: 200, ally: 150, loot: 40 };   // loot: each piece of 绿洲镇's lab loot got out
function runReset(room) {
  if (room.run) tunnelDoor(room, false);
  room.run = { end: 0, teams: {}, tunnel: null, tunnelShut: false, tunnelOpen: false, shutRect: null, over: false, res: null, allies: [], asks: {}, prime: false };
  tunnelDoor(room, true);                                  // the tunnel's gate is down until the last 5 minutes
}
/* the exit tunnel's gate: down (a wall to bodies and shots) or up */
function tunnelDoor(room, shut) {
  const R = room.run, M = room.map.mission, D = M && M.tunnel && M.tunnel.door;
  if (!R || !D) return;
  if (R.shutRect) { for (const list of [room.rects, room.rayBoxes]) { const i = list.indexOf(R.shutRect); if (i >= 0) list.splice(i, 1); } R.shutRect = null; }
  if (shut) { R.shutRect = { minx: D.x0, maxx: D.x1, minz: D.z0, maxz: D.z1, miny: 0, maxy: D.y1 }; room.rects.push(R.shutRect); room.rayBoxes.push(R.shutRect); }
}
function runState(room) {
  const R = room.run, now = Date.now();
  return { left: R.end ? Math.max(0, R.end - now) : 0, tunnel: R.tunnel, shut: (R.tunnelShut || !R.tunnelOpen) ? 1 : 0, topen: R.tunnelOpen ? 1 : 0, prime: R.prime ? 1 : 0, bl: R.blast ? 1 : 0, teams: R.teams, allies: R.allies,
           out: humansOf(room).filter(q => q.out).map(q => ({ id: q.id, how: q.out })), res: R.res };
}
function runSend(room, extra) {
  if (room.mode !== 'mission' || !room.run) return;
  io.to(room.id).emit('run', Object.assign(runState(room), extra || {}));
}
function runScore(room, R) {
  const M = room.map.mission, n = M && M.sites ? M.sites.length : 0;
  R.score = (SCORE[R.out] || 0) + (R.key ? SCORE.key : 0) + R.data * SCORE.data + (R.drive ? SCORE.drive : 0) + (R.loot || 0) * SCORE.loot + (R.beat ? SCORE.hamke : 0) + (R.cbeat ? SCORE.cistern : 0);   // beat: 哈姆克 brought down off the minaret (+100); cbeat: beaten in the cistern (+150) (2026-12-05, Jack)
  R.win = !!((R.key && n && R.data >= n && R.out === 'gate') || R.drive);
}
const OUT_RANK = { tunnel: 1, gate: 2, road: 2, drain: 3 };
function extractPlayer(room, p, how, now) {
  const m = room.mission;
  if (p.dUse) dataHoldEnd(room, p, now);
  p.out = how; p.alive = false; p.laserOn = false; p.fly = false; p.burnUntil = 0; p.burnRate = 0; p.inFire = false; mambaClear(p); svClear(p);
  const R = room.run.teams[p.team] || (room.run.teams[p.team] = { out: null, data: 0, key: false, drive: false, loot: 0, names: [], score: 0, win: false });
  if (!R.out || OUT_RANK[how] > OUT_RANK[R.out]) R.out = how;
  lootBank(room, R, [p.id]);                                // 绿洲镇: the loot they carry out
  if (m && m.type === 'data' && m.team === p.team && !m.gone) R.data = Math.max(R.data, m.held.length);
  if (m && m.key && m.key.team === p.team && !m.key.gone) R.key = true;   // the keycard, or (绿洲镇) 哈姆克's key
  if (how === 'drain') R.drive = true;
  if (m && m.beatBy && m.beatBy === p.team) R.beat = true;           // 绿洲镇 stage 5: they beat 哈姆克 on the minaret
  if (m && m.cbeatBy && m.cbeatBy === p.team) R.cbeat = true;         // 绿洲镇: they beat him in the cistern
  R.names.push(p.name); runScore(room, R);
  runSend(room, { gotOut: p.name, how, team: p.team });
}
const inZone = (Z, p) => p.x >= Z.x0 && p.x <= Z.x1 && p.z >= Z.z0 && p.z <= Z.z1 && (p.y || 0) < 1.6;
function extractTick(room, now) {
  const M = room.map.mission, m = room.mission, R = room.run;
  if (!M || !m || m.type !== 'data' || !R) return;
  /* 5:00 left: the tunnel's gate goes up */
  if (M.tunnel && !R.tunnelOpen && !R.tunnelShut && R.end && R.end - now <= RUN.tunnelMs) {
    R.tunnelOpen = true; tunnelDoor(room, false); runSend(room, { tunnelOpen: 1 });
  }
  for (const p of humansOf(room)) {
    if (!p.alive || p.out) continue;
    if (M.gate && inZone(M.gate, p)) {
      if (m.key && !m.key.gone && (m.key.team === p.team || allied(room, m.key.team, p.team))) extractPlayer(room, p, 'gate', now);   // the keycard's team, and its allies
      else if (now - (p.nagAt || 0) > 4000) { p.nagAt = now; io.to(p.id).emit('run', Object.assign(runState(room), { nag: 'gate' })); }
    } else if (M.tunnel && inZone(M.tunnel, p)) {
      if (R.tunnelOpen && !R.tunnelShut && (!R.tunnel || R.tunnel === p.team)) { R.tunnel = p.team; extractPlayer(room, p, 'tunnel', now); }
      else if (now - (p.nagAt || 0) > 4000) { p.nagAt = now; io.to(p.id).emit('run', Object.assign(runState(room), { nag: 'tunnel' })); }
    }
  }
  /* the tunnel's team has nobody left inside: its gate comes down */
  if (R.tunnel && !R.tunnelShut && !humansOf(room).some(q => q.team === R.tunnel && q.alive && !q.out)) {
    R.tunnelShut = true; tunnelDoor(room, true);
    runSend(room, { shutNow: 1 });
  }
}
/* the keycard goes with its team, drops where the last of them fell when
   they are wiped, and is gone (with them) once they are out */
function keyTick(room, now) {
  const m = room.mission, k = m && m.key;
  if (!k || !k.team || k.gone) return;
  const up = humansOf(room).filter(q => q.alive && q.team === k.team);
  if (up.length) { k.last = { x: up[0].x, y: up[0].y || 0, z: up[0].z }; return; }
  if (humansOf(room).some(q => q.team === k.team && q.out)) { k.gone = true; missionSend(room); return; }
  const was = k.team, L = k.last || k;
  Object.assign(k, { team: null, x: L.x, y: floorUnder(room, L.x, L.z, (L.y || 0) + 0.3), z: L.z });
  missionSend(room, { keyDropped: was });
}
function runTimeUp(room, now) {
  const M = room.map.mission, wakes = !!(M && M.type === 'data');
  for (const p of humansOf(room)) if (p.alive && !p.out) {
    p.hp = 0; eliminate(room, p, true); p.deaths++;
    io.to(room.id).emit('kill', { by: wakes ? 'TxF' : 'time', byId: null, victim: p.name, head: false });
  }
  runSend(room, { wake: wakes ? 1 : 0, timeUp: 1 });
}
function runEnd(room, now, why) {
  const R = room.run, m = room.match;
  if (!R || R.over) return;
  R.over = true;
  const list = Object.entries(R.teams).map(([t, r]) => Object.assign({ team: t }, r));
  for (const t of new Set(humansOf(room).map(q => q.team).filter(Boolean)))
    if (!R.teams[t]) list.push({ team: t, out: null, data: 0, key: false, drive: false, loot: 0, names: [], score: 0, win: false });
  /* stage 3: allies of a team that WON share the win, if they got out too */
  for (const r of list) if (!r.win && r.out && list.some(w => w.win && w.team !== r.team && allied(room, w.team, r.team))) { r.win = true; r.ally = true; r.score += SCORE.ally; }
  list.sort((a, b) => b.score - a.score || (b.win ? 1 : 0) - (a.win ? 1 : 0) || b.data - a.data);   // a tie: the win, then the data
  R.res = list;
  const top = list[0] && list[0].score > 0 ? list[0] : null;
  for (const p of humansOf(room)) if (top && p.team === top.team) p.wins = (p.wins || 0) + 1;
  m.phase = 'over'; m.until = now + RUN.endMs; m.roundWinner = null; m.matchWinner = null;
  clearField(room); douseAll(room); lockClear(room); bossRemove(room); hamkeRemove(room);
  runSend(room, { end: why || 'all' });
}
/* The mission room's whole flow (tickRoom calls this instead of the duel's):
   waiting -> the buy window (prep) -> the run (live) -> results (over) -> again. */
function runFlow(room, now, dt) {
  const m = room.match;
  if (!room.run) runReset(room);
  if (!humanCount(room)) {
    if (m.phase !== 'waiting') { m.phase = 'waiting'; m.round = 0; m.until = 0; lockClear(room); bossRemove(room); hamkeRemove(room); soldiersRemove(room); runReset(room); }
    return;
  }
  if (m.phase === 'waiting' || m.phase === 'paused' || (m.phase === 'over' && now >= m.until)) {
    room.parked.clear(); resetEconomy(room);
    m.round = 0; m.roundWinner = null; m.matchWinner = null;
    runReset(room); openBuyWindow(room, now, MATCH.prepMs); runSend(room);
    return;
  }
  if (m.phase === 'intermission') {
    if (now >= m.until) { startRound(room, 1, false); room.run.end = now + RUN.ms; runSend(room, { go: 1 }); }
    return;
  }
  if (m.phase !== 'live') return;
  missionCheckWin(room);                                   // 绿洲镇: the drive down the drain
  if (m.forceWinner) {
    const p = room.players.get(m.forceWinner); m.forceWinner = null;
    if (p && !p.out) extractPlayer(room, p, 'drain', now);
    /* the drive's team leaves together: their loot counts too (until stage 2 opens the drain to everyone) */
    if (p && p.team && room.run.teams[p.team]){ const R = room.run.teams[p.team]; lootBank(room, R, humansOf(room).filter(q => q.team === p.team && q.alive && !q.out).map(q => q.id)); runScore(room, R); }
    runEnd(room, now, 'drive'); return;
  }
  dataTick(room, now); keyTick(room, now); lockTick(room, now); bossTick(room, now, dt); hamkeTick(room, now, dt); minaretTick(room, now, dt); soldiersTick(room, now, dt); extractTick(room, now); roadTick(room, now);
  const M = room.map.mission, R = room.run;
  /* 绿洲镇 (stage 3): the warning a minute out, then the blast at 15:00 */
  if (M && M.collapse && R.end && !R.blast) {
    if (!R.warned && R.end - now <= BLAST.warnMs) { R.warned = 1; runSend(room, { warn: 1 }); }
    if (now >= R.end) blastStart(room, now);
  }
  /* (stage 5) after it the run goes on: 哈姆克 on the minaret, his key, the road gate. It ends when everyone is out
     or dead, or (a backstop, my call) BLAST.capMs after the blast, when whoever is still inside dies as at 15:00 */
  if (R.blast && now >= R.blast + BLAST.capMs) { runTimeUp(room, now); runEnd(room, now, 'time'); return; }
  if (R.end && now >= R.end && !R.prime && !R.blast) {
    if (M && M.type === 'data' && M.gen) primeStart(room, now);   // the Power Station: TxF in his prime hunts the site
    else { runTimeUp(room, now); runEnd(room, now, 'time'); return; }
  }
  if (!humansOf(room).some(p => p.alive && !p.out)) runEnd(room, now, 'all');
}

/* =================== THE LOCKDOWN (stage 4, the plan) ===================
   The copy releases TxF: the four blast shutters slam (under a second;
   anyone in a doorway is crushed), the rooflights are covered, nobody gets
   in or out, and he fights everyone inside. Beaten, he drops the keycard
   and the shutters grind back up over BOSS.openMs. The shutters are rects
   added to `rects` (bodies) and `rayBoxes` (shots), so nothing passes. */
function hallInside(room, p) {
  const H = room.map.mission.hall;
  return p.x > H.x0 && p.x < H.x1 && p.z > H.z0 && p.z < H.z1 && (p.y || 0) < H.y1 - 0.5;
}
function lockStart(room, now) {
  const M = room.map.mission, m = room.mission;
  if (!M.doors || !M.hall || m.lock || (room.run && room.run.prime)) return;   // after 15:00 he is already out
  const H = M.hall;
  const rects = M.doors.map(d => ({ minx: d.x0, maxx: d.x1, minz: d.z0, maxz: d.z1, miny: 0, maxy: d.y1 }));
  /* the rooflight glass only (by box, not by rect: the roof's handrails are
     shots-pass rects too); the same boxes mission.js covers */
  const covers = room.map.boxes.filter(b => b.mat === 'glass' && boxY(b) >= H.y1 - 1 && b.x >= H.x0 - 2 && b.x <= H.x1 + 2 && b.z >= H.z0 - 2 && b.z <= H.z1 + 2)
    .map(b => ({ minx: b.x - b.w / 2, maxx: b.x + b.w / 2, minz: b.z - b.d / 2, maxz: b.z + b.d / 2, miny: boxY(b), maxy: boxY(b) + b.h + 0.13 }));
  for (const p of humansOf(room)) {
    if (!p.alive || p.out) continue;
    if (rects.some(r => p.x + 0.4 > r.minx && p.x - 0.4 < r.maxx && p.z + 0.4 > r.minz && p.z - 0.4 < r.maxz && (p.y || 0) < r.maxy)) {
      p.hp = 0; eliminate(room, p, true); p.deaths++;
      io.to(room.id).emit('kill', { by: 'a blast shutter', byId: null, victim: p.name, head: false });
    }
  }
  room.rects.push(...rects); room.rayBoxes.push(...rects, ...covers);
  m.lock = { at: now, rects, covers, open: 0 };
  bossSpawn(room, now, humansOf(room).filter(p => p.alive && !p.out && hallInside(room, p)).length);
  missionSend(room, { locked: 1 });
}
function lockOpen(room, now) {
  const L = room.mission && room.mission.lock; if (!L || L.open) return;
  L.open = now + BOSS.openMs;
  missionSend(room, { opening: 1 });
}
function lockTick(room, now) {
  const L = room.mission && room.mission.lock;
  if (L && L.open && now >= L.open) { lockClear(room); missionSend(room, { opened: 1 }); }
}
function lockClear(room) {
  const L = room.mission && room.mission.lock; if (!L) return;
  const gone = new Set([...L.rects, ...L.covers]);
  for (const list of [room.rects, room.rayBoxes]) for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i])) list.splice(i, 1);
  room.mission.lock = null;
}

/* ===================== TxF, THE BOSS (stage 4, the plan) =====================
   He rides in `players` (id 'boss:<room>', `boss: true`, team 'boss'), so
   every gun, blade, bolt, blast and fire already hits him and nothing about
   gunfire changes; he is left out of seats, teams, spawns, the resupply and
   the potions. HP: +100 a player inside when the hall locks, 500 for one,
   1000 at most. He rises out of the centre generator and flies.
   His weapon goes by his HP: ARC BLADES to 2/3, then the MINIGUN to 1/3,
   then the MISSILE LAUNCHER with 3+ inside (a 3s charge, glowing, an alarm
   and a warning, then TxF's 75m missile; cover blocks it), else INFERNO.
   The pulse every 25s (40 to everyone inside), and a teleport to whoever he
   has lost sight of. His blades, minigun and inferno hit softer than the
   playable TxF's (`mul`, fewer rounds): a boss two players can beat. */
/* TxF IN HIS PRIME (Jack, 2026-12-03): at 15:00 he comes out at full power -
   the playable TxF's damage, his V laser back, 2000 HP - and hunts the whole
   site, not just the hall. He comes back even if he was beaten in the hall;
   if that fight is still on, the shutters go up and it is him. The run goes
   on until everyone is dead or out. Beaten, he drops nothing. */
function primeStart(room, now) {
  const R = room.run; R.prime = true;
  const m = room.mission;
  if (m && m.lock) lockOpen(room, now);
  let b = room.boss;
  if (!b || !b.alive) { bossSpawn(room, now, 1); b = room.boss; }
  b.prime = true; b.maxHp = b.hp = BOSS.prime.hp;
  b.ai.mslAt = Math.max(b.ai.mslAt, now + BOSS.riseMs + 2000);
  sendMeta(room, true);
  runSend(room, { wake: 1, prime: 1 });
  missionSend(room, { prime: 1 });
}
const BOSS = { riseMs: 3500, openMs: 4000, rise: 4.5, speed: 6, fast: 10, hp0: 400, hpPer: 100, hpCap: 1000,
  arc: { mul: 0.6, windMs: 380, gapMs: 700, reach: 6.5, want: 2.5, burstR: 4, burstCdMs: 9000 },
  mg: { dmg: 9, rateMs: 90, spinMs: 650, burstMs: 2600, restMs: 1500, spread: 0.045, range: 150, want: 15 },
  inf: { mul: 0.5, gapMs: 950, want: 8 },
  msl: { chargeMs: 3000, gapMs: 8000, want: 24 },
  pulse: { firstMs: 8000, gapMs: 25000 },
  tele: { lostMs: 3500, cdMs: 9000, stuckMs: 2500 },
  prime: { hp: 2000, y1: 40 },
  mgPrime: { dmg: 20, rateMs: 50, spinMs: 400, burstMs: 3000, restMs: 1000, spread: 0.05, range: 300, want: 15 } };   // the playable TxF's minigun
function bossSpawn(room, now, n) {
  bossRemove(room);
  const G = room.map.mission.gen, hp = Math.min(BOSS.hpCap, BOSS.hp0 + BOSS.hpPer * Math.max(1, n));
  const b = { id: 'boss:' + room.id, boss: true, agent: 'txf', name: 'TxF', team: 'boss', color: 0xffb300,
    x: G.x, y: G.top - 1.6, z: G.z, yaw: 0, pitch: 0, st: 0, hp, maxHp: hp, alive: true, fly: true,
    kills: 0, deaths: 0, wins: 0, money: 0, guns: [], ammo: {}, tp: 0, rl: 0, lo: 0, vx: 0, vz: 0, hist: [],
    detectReadyAt: 0, detectUntil: 0, detectTarget: null, teamSeen: new Map(), linked: new Map(),
    burnUntil: 0, burnRate: 0, markedUntil: 0, markedBy: null, potions: 0,
    ai: { born: now, w: 'arc', step: 0, swingAt: 0, hitAt: 0, burstAt: 0, mgOn: 0, mgAt: 0, restUntil: 0, infAt: 0,
          mslAt: now + BOSS.riseMs + 2000, fireAt: 0, pulseAt: now + BOSS.riseMs + BOSS.pulse.firstMs, seenAt: now, teleAt: 0 } };
  b.slot = freeSlot(room);
  room.players.set(b.id, b); room.boss = b;
  sendMeta(room, true);
}
function bossRemove(room) {
  const b = room.boss; if (!b) return;
  room.players.delete(b.id); room.boss = null;
  for (let i = room.txfMissiles.length - 1; i >= 0; i--) if (room.txfMissiles[i].by === b.id) room.txfMissiles.splice(i, 1);
}
/* a spot on the hall floor near (x, z) where a body fits: the keycard lands
   where a player can reach it, never inside a machine he died over */
function bossFloorSpot(room, x, z) {
  const H = room.map.mission.hall;
  for (let r = 0; r <= 14; r += 1) for (let k = 0; k < (r ? 16 : 1); k++) {
    const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (px < H.x0 + 1 || px > H.x1 - 1 || pz < H.z0 + 1 || pz > H.z1 - 1) continue;
    if (teleClear(room, px, 0, pz)) return { x: px, y: 0, z: pz };
  }
  return { x, y: floorUnder(room, x, z, 30), z };
}
function bossDown(room, b) {
  b.alive = false; b.hp = 0; b.fly = false; b.laserOn = false;
  const m = room.mission;
  if (b.prime) { room.players.delete(b.id); room.boss = null; missionSend(room, { primeDown: 1 }); return; }   // in his prime: no keycard, nothing new

  if (m && m.type === 'data') { const s = bossFloorSpot(room, b.x, b.z); m.key = { team: null, x: s.x, y: s.y, z: s.z, last: null, gone: false }; }
  room.players.delete(b.id); room.boss = null;
  lockOpen(room, Date.now());
  missionSend(room, { bossDown: 1 });
}
/* nothing a BODY bumps into (glass and rails too) between o and t's chest */
function bossWalk(room, o, t) {
  const ty = (t.y || 0) + 1.1, dx = t.x - o.x, dy = ty - o.y, dz = t.z - o.z, d = Math.hypot(dx, dy, dz) || 1, dir = { x: dx / d, y: dy / d, z: dz / d };
  for (const r of room.rects) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < d - 0.3) return false; }
  return true;
}
function bossLos(room, o, t) {
  const ty = (t.y || 0) + 1.1, dx = t.x - o.x, dy = ty - o.y, dz = t.z - o.z, d = Math.hypot(dx, dy, dz) || 1, dir = { x: dx / d, y: dy / d, z: dz / d };
  for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < d - 0.3) return false; }
  return true;
}
/* one minigun round: at the target's chest with spread, the nearest body
   or wall along it */
function bossShot(room, b, t, G) {
  const o = { x: b.x, y: b.y + 1.5, z: b.z };
  const s = G.spread, aim = normalize(t.x - o.x, (t.y || 0) + 1.1 - o.y, t.z - o.z);
  const dir = normalize(aim.x + (Math.random() - 0.5) * 2 * s, aim.y + (Math.random() - 0.5) * 2 * s, aim.z + (Math.random() - 0.5) * 2 * s);
  let far = G.range;
  for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < far) far = h.t; }
  let best = null;
  for (const q of room.players.values()) {
    if (!q.alive || q.boss) continue;
    const z = hitZone(o, dir, aimX(q), aimZ(q), q.y || 0, q.st || 0);
    if (z && z.t < far && (!best || z.t < best.t)) best = { t: z.t, ref: q, zone: z.zone, mult: z.mult };
  }
  io.to(room.id).emit('shot', { ox: o.x, oy: o.y, oz: o.z, dx: dir.x, dy: dir.y, dz: dir.z, len: best ? best.t : far, w: 'mg', f: 1, by: b.id });
  if (!best) { svWallShot(room, b, o, dir, far, G.dmg); return; }
  io.to(room.id).emit('impact', { x: o.x + dir.x * best.t, y: o.y + dir.y * best.t, z: o.z + dir.z * best.t, head: best.zone === 'head', zone: best.zone, by: b.id });
  txfHurt(room, best.ref, G.dmg * best.mult, b, { x: b.x, z: b.z }, best.zone === 'head');
}
function bossTick(room, now, dt) {
  const b = room.boss; if (!b || !b.alive) return;
  const P = !!b.prime, M = room.map.mission, G = M.gen, A = b.ai;
  const H = P ? { x0: -room.arena + 1.5, x1: room.arena - 1.5, z0: -room.arena + 1.5, z1: room.arena - 1.5, y1: BOSS.prime.y1 } : M.hall;   // in his prime: the whole site
  /* rising out of the generator */
  const up = now - A.born;
  if (up < BOSS.riseMs) { b.laserOn = false; b.x = G.x; b.z = G.z; b.y = G.top - 1.6 + (BOSS.rise + 1.6) * Math.min(1, up / BOSS.riseMs); b.vx = 0; b.vz = 0; return; }
  const f = b.hp / b.maxHp;
  const targets = humansOf(room).filter(p => p.alive && !p.out && (P || hallInside(room, p)));
  const w = f > 2 / 3 ? 'arc' : f > 1 / 3 ? 'mg' : (targets.length >= 3 ? 'msl' : 'inf');
  if (w !== A.w) { A.w = w; A.mgOn = 0; A.fireAt = 0; A.hitAt = 0; missionSend(room, { bossW: w }); }
  const eye = { x: b.x, y: b.y + 1.5, z: b.z };
  /* the pulse: everyone inside, every 25s */
  if (now >= A.pulseAt && targets.length) {
    A.pulseAt = now + BOSS.pulse.gapMs;
    io.to(room.id).emit('pulsefx', { x: b.x, y: b.y + 1.2, z: b.z, r: TXF.pulse.radius, by: b.id });
    for (const t of targets) { io.to(t.id).emit('pulsed', { x: b.x, z: b.z, ms: TXF.pulse.showMs }); txfHurt(room, t, TXF.pulse.dmg, b, { x: b.x, z: b.z }); }
  }
  /* nobody inside: hover over the generator */
  if (!targets.length) { b.vx = 0; b.vz = 0; b.laserOn = false; return; }
  /* the target: the nearest he can see, else the nearest */
  let tgt = null, td = Infinity, seen = false;
  for (const t of targets) {
    const d = Math.hypot(t.x - b.x, (t.y || 0) - b.y, t.z - b.z), v = !ghostHid(t, eye) && bossLos(room, eye, t);
    if ((v && !seen) || (v === seen && d < td)) { tgt = t; td = d; seen = v; }
  }
  if (seen) A.seenAt = now;
  /* in his prime the V laser is back: on him whenever he can see you and it is not cooling off (tickLasers heats it) */
  b.laserOn = P && seen && td <= TXF.laser.range && now >= (b.overheatUntil || 0);
  const dx = tgt.x - b.x, dz = tgt.z - b.z, hd = Math.hypot(dx, dz) || 1;
  b.yaw = Math.atan2(-dx, -dz); b.pitch = Math.atan2((tgt.y || 0) + 1.1 - eye.y, hd);
  /* lost them: teleport to somewhere he can see them from */
  /* lost them, or stuck where he can see them but not reach them (behind
     the control room's glass, say): teleport to somewhere he can see them from */
  if ((A.stuck || (!seen && now - A.seenAt > BOSS.tele.lostMs)) && now >= A.teleAt) {
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 6;
      const x = tgt.x + Math.cos(a) * r, z = tgt.z + Math.sin(a) * r, y = Math.min(H.y1 - 3.5, (tgt.y || 0) + 1.5);
      if (x < H.x0 + 1.5 || x > H.x1 - 1.5 || z < H.z0 + 1.5 || z > H.z1 - 1.5 || !teleClear(room, x, y, z)) continue;
      if (!bossLos(room, { x, y: y + 1.5, z }, tgt)) continue;
      if (A.stuck && !bossWalk(room, { x, y: y + 1, z }, tgt)) continue;   // stuck: a spot with nothing (glass included) between him and them
      const from = { x: b.x, y: b.y, z: b.z };
      b.x = x; b.y = y; b.z = z; b.tp = (b.tp || 0) + 1; b.hist.length = 0;
      io.to(room.id).emit('telefx', { id: b.id, a: from, b: { x, y, z }, fly: 1 });
      A.teleAt = now + BOSS.tele.cdMs; A.seenAt = now; A.stuck = false; A.stuckAt = 0;
      return;
    }
  }
  /* move: to his weapon's distance from the target, flying, never through anything */
  const want = BOSS[w].want, charging = A.fireAt && now < A.fireAt;
  let vx = 0, vy = 0, vz = 0;
  if (!charging) {
    let gx = tgt.x - dx / hd * want, gz = tgt.z - dz / hd * want;
    let gy = w === 'arc' ? (tgt.y || 0) : (tgt.y || 0) + 3;
    gx = Math.max(H.x0 + 1.5, Math.min(H.x1 - 1.5, gx)); gz = Math.max(H.z0 + 1.5, Math.min(H.z1 - 1.5, gz)); gy = Math.max(0, Math.min(H.y1 - 3.5, gy));
    const ex = gx - b.x, ey = gy - b.y, ez = gz - b.z, el = Math.hypot(ex, ey, ez);
    if (el > 0.3) { const sp = Math.min(el / dt, el > 20 ? BOSS.fast : BOSS.speed); vx = ex / el * sp; vy = ey / el * sp; vz = ez / el * sp; }
  }
  const ox = b.x, oz = b.z;
  for (const [k, v] of [['x', vx], ['z', vz], ['y', vy]]) {
    if (!v) continue;
    const n = { x: b.x, y: b.y, z: b.z }; n[k] += v * dt;
    if (teleClear(room, n.x, Math.max(0, n.y), n.z)) b[k] = k === 'y' ? Math.max(0, n.y) : n[k];
  }
  b.vx = (b.x - ox) / dt; b.vz = (b.z - oz) / dt;
  /* trying to close in and getting nowhere for 2.5s counts as lost */
  const far = Math.hypot(dx, dz) > BOSS[w].want + 2, moved = Math.hypot(b.x - ox, b.z - oz) > 0.02;
  if (far && !moved && !charging) { if (!A.stuckAt) A.stuckAt = now; else if (now - A.stuckAt > BOSS.tele.stuckMs) A.stuck = true; }
  else { A.stuckAt = 0; A.stuck = false; }
  /* fight */
  if (w === 'arc') {
    const C = TXF.arc.combo, Ab = BOSS.arc;
    if (A.hitAt && now >= A.hitAt) {                   // the swing lands
      const S = C[A.step - 1]; A.hitAt = 0;
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      const hit = targets.map(t => ({ t, d: Math.hypot(t.x - eye.x, (t.y || 0) + 1.1 - eye.y, t.z - eye.z) }))
        .filter(h => h.d <= Ab.reach && h.d > 1e-3 && ((h.t.x - eye.x) * fx + (h.t.z - eye.z) * fz) / Math.max(1e-3, Math.hypot(h.t.x - eye.x, h.t.z - eye.z)) >= S.arc && bossLos(room, eye, h.t))
        .sort((p, q) => p.d - q.d);
      for (const h of (S.cleave ? hit : hit.slice(0, 1))) {
        io.to(room.id).emit('impact', { x: h.t.x, y: (h.t.y || 0) + 1.1, z: h.t.z, head: S.k === 3, zone: S.k === 3 ? 'head' : 'torso', by: b.id });
        txfHurt(room, h.t, Math.round(S.dmg * (P ? 1 : Ab.mul)), b, { x: b.x, z: b.z });
      }
    }
    if (!A.hitAt && seen && td <= Ab.reach + 0.5 && now >= A.swingAt) {
      A.step = (A.step % C.length) + 1;
      A.swingAt = now + C[A.step - 1].ms + Ab.gapMs; A.hitAt = now + Ab.windMs;
      io.to(room.id).emit('arcslashfx', { by: b.id, x: b.x, z: b.z, s: A.step });
    }
    const near = targets.filter(t => Math.hypot(t.x - b.x, (t.y || 0) - b.y, t.z - b.z) <= Ab.burstR);
    if (near.length >= 2 && now >= A.burstAt) {        // crowded: the shockwave
      A.burstAt = now + Ab.burstCdMs;
      const o = { x: b.x, y: b.y + 1.1, z: b.z };
      io.to(room.id).emit('arcburstfx', { x: o.x, y: o.y, z: o.z, r: Ab.burstR, by: b.id });
      for (const t of near) {
        if (!bossLos(room, o, t)) continue;
        io.to(room.id).emit('impact', { x: t.x, y: (t.y || 0) + 1.1, z: t.z, head: false, zone: 'torso', by: b.id });
        txfHurt(room, t, Math.round(TXF.arc.burstDmg * (P ? 1 : Ab.mul)), b, { x: b.x, z: b.z });
      }
    }
  } else if (w === 'mg') {
    const Mg = P ? BOSS.mgPrime : BOSS.mg;
    if (now < A.restUntil || !seen || td > Mg.range) A.mgOn = 0;
    else {
      if (!A.mgOn) { A.mgOn = now; A.mgAt = now + Mg.spinMs; }
      if (now - A.mgOn > Mg.spinMs + Mg.burstMs) { A.mgOn = 0; A.restUntil = now + Mg.restMs; }
      else for (let k = 0; k < 3 && now >= A.mgAt; k++) { A.mgAt += Mg.rateMs; bossShot(room, b, tgt, Mg); }
    }
  } else if (w === 'inf') {
    const F = TXF.inferno;
    if (seen && td <= F.range && now >= A.infAt) {
      A.infAt = now + BOSS.inf.gapMs;
      const dir = normalize(tgt.x - eye.x, (tgt.y || 0) + 1.1 - eye.y, tgt.z - eye.z);
      io.to(room.id).emit('infernofx', { x: eye.x, y: eye.y, z: eye.z, dx: dir.x, dy: dir.y, dz: dir.z, by: b.id });
      for (const t of targets) {
        const cx = aimX(t), cy = (t.y || 0) + 1.0, cz = aimZ(t), vx2 = cx - eye.x, vy2 = cy - eye.y, vz2 = cz - eye.z, dist = Math.hypot(vx2, vy2, vz2);
        if (dist > F.range || dist < 1e-3) continue;
        if ((vx2 * dir.x + vy2 * dir.y + vz2 * dir.z) / dist < Math.cos(F.cone * 1.4)) continue;
        if (!bossLos(room, eye, t)) continue;
        const dmg = Math.round((dist <= F.full ? F.dmg : F.dmg * (1 - (dist - F.full) / (F.range - F.full))) * (P ? 1 : BOSS.inf.mul) * blastMul(t));
        if (dmg <= 0) continue;
        t.burnUntil = now + F.burnMs; t.burnNext = now + 1000; t.burnBy = b.id; t.burnRate = Math.max(t.burnRate || 0, F.burnDps);
        io.to(room.id).emit('impact', { x: cx, y: cy, z: cz, head: false, zone: 'torso', fire: true, by: b.id });
        txfHurt(room, t, dmg, b, { x: b.x, z: b.z });
      }
    }
  } else if (w === 'msl') {
    const Ms = BOSS.msl, TM = TXF.missile;
    if (A.fireAt && now >= A.fireAt) {                 // the charge is done: fire at where they are now
      A.fireAt = 0; A.mslAt = now + Ms.gapMs;
      const dir = normalize(tgt.x - eye.x, (tgt.y || 0) + 0.9 - eye.y, tgt.z - eye.z);
      room.txfMissiles.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: b.id, tm: true,
        x: eye.x + dir.x, y: eye.y + dir.y, z: eye.z + dir.z, vx: dir.x * TM.speed, vy: dir.y * TM.speed, vz: dir.z * TM.speed, born: now });
      io.to(room.id).emit('txflaunch', { x: eye.x, z: eye.z, by: b.id });
      missionSend(room);
    } else if (!A.fireAt && seen && now >= A.mslAt) {
      A.fireAt = now + Ms.chargeMs;
      missionSend(room, { charge: 1 });
    }
  }
}

/* ============ 绿洲镇: THE BLAST AND THE COLLAPSE (PLAN-oasis-mission.md stage 3) ============
   Jack (2026-12-04): at 15:00 the engine in the power plant blows; the lab
   and the ground over it crash down into rubble; everyone in it or on top
   of it dies; the lab and the drain can no longer be reached.
   - map.mission.collapse (scratchpad/oasis.js): `lab` the hole, `keep` the
     square's terrace and the minaret (they stand: stage 4 puts 哈姆克 up
     there), `tunnel` the qanat's runs, `blast` where it goes off.
   - collapseSet cuts every rect that reaches into the hole (collapseCut,
     maps.js: the piece outside stays, so a house on the lip keeps its
     standing half) and brings the rubble in (cz 2 boxes, kept out of every
     test until now by arenaOf). Off again at every mission reset.
   - BLAST.warnMs before: a radio warning and the ground shaking; the
     clients count the last BLAST.countMs down.
   - After it (stage 5) 哈姆克 snipes from the minaret and his key opens
     the road gate; the run ends when everyone is out or dead, or at the
     latest BLAST.capMs after the blast (whoever is still in dies then). */
const BLAST = { warnMs: 60000, countMs: 10000, capMs: 5 * 60000 };
function collapseSet(room, on) {
  const C = room.map.mission && room.map.mission.collapse; if (!C) return;
  const st = room.cz || (room.cz = { on: false, saved: [], added: [] });
  if (!!on === st.on) return;
  st.on = !!on;
  if (on) {
    const n = room.rects.length;
    for (let i = 0; i < n; i++) {
      const r = room.rects[i];
      if (r.cz2) { r.miny = r.cz2.miny; r.maxy = r.cz2.maxy; continue; }   // the rubble comes in
      if (r.miny < -50) continue;                                            // an open door: out of every test already
      const parts = collapseCut(C, r); if (!parts) continue;
      st.saved.push([r, { minx: r.minx, maxx: r.maxx, minz: r.minz, maxz: r.maxz, miny: r.miny, maxy: r.maxy }]);
      if (!parts.length) { r.miny = -60; r.maxy = -59; continue; }
      Object.assign(r, parts[0]);
      for (const q of parts.slice(1)) {
        if (r.glass) q.glass = true;
        room.rects.push(q); if (!r.glass) room.rayBoxes.push(q);
        st.added.push(q);
      }
    }
  } else {
    for (const [r, was] of st.saved) Object.assign(r, was);
    for (const q of st.added) for (const list of [room.rects, room.rayBoxes]) { const i = list.indexOf(q); if (i >= 0) list.splice(i, 1); }
    st.saved = []; st.added = [];
    for (const r of room.rects) if (r.cz2) { r.miny = -60; r.maxy = -59; }
  }
}
/* the blast: everyone in the hole (or on what stood over it) and in the
   qanat dies, the lab's loot and the drive are buried, the ground falls */
function blastStart(room, now) {
  const C = room.map.mission.collapse, m = room.mission, R = room.run;
  R.blast = now;
  hamkeRemove(room);
  for (const p of humansOf(room)) {
    if (!p.alive || p.out) continue;
    const y = p.y || 0;
    const inTunnel = C.tunnel.some(t => p.x > t.x0 && p.x < t.x1 && p.z > t.z0 && p.z < t.z1 && y < t.y1);
    if (!collapseIn(C, p.x, y, p.z) && !inTunnel) continue;
    p.hp = 0; eliminate(room, p, true); p.deaths++;
    io.to(room.id).emit('kill', { by: 'THE BLAST', byId: null, victim: p.name, head: false });
  }
  if (m && !m.type) {
    m.cz = 1;
    for (const L of m.loot || []) if (!L.gone && !L.by && collapseIn(C, L.x, L.y, L.z)) L.gone = true;
    const d = m.drive;
    if (d && d.by) { const p = room.players.get(d.by); if (p) missionDrop(room, p); }
    for (const p of room.players.values()) p.mUse = null;
  }
  collapseSet(room, true);
  missionSend(room, { blast: 1 });
  runSend(room, { blast: 1 });
}

/* ========= 绿洲镇: THE LOCKDOWN AND 哈姆克 (PLAN-oasis-mission.md stage 2) =========
   Jack (2026-12-04): the first team into the CISTERN, the lower level's big
   room (2026-12-05: not the store or the power plant), starts a lockdown. Every way
   in and out shuts - the lab door, the vault, the flue hatch - and the drain
   takes nobody. 哈姆克 comes out of his office (the vault) onto the
   cistern's walkway, the vault shut behind him, and the cistern goes dark
   and full of smoke. Only when he is beaten do the doors open again (the
   vault with the drive too). He is knocked out, not killed (he wakes at
   15:00: stage 4).
   - He rides in `players` like TxF (`boss: true`, team 'boss'), so every
     weapon already hits him and nothing about gunfire changes. `hamke: true`
     tells him apart. His rifle is the soldiers' ray-cast round (soldierShot):
     walls stop it, cover works; through smoke he is far less accurate.
   - HP: HAMKE.hp0 + hpPer for each player on the lower level when it locks.
   - Nobody left on the lower level for HAMKE.emptyMs (all down) and he goes
     back in: the doors return to how they were, and the next team in
     starts it again. Once he is beaten it never locks again that run. */
const HAMKE = { hp0: 300, hpPer: 200, hpCap: 900,
  mnHp: { hp0: 200, hpPer: 150, hpCap: 650 },                       // on the minaret: 350 / 500 / 650 for 1 / 2 / 3+ (2026-12-05, Jack: lower)
  lowY: 3, step: 0.38,
  gun: { dmg: 9, w: 0, rateMs: 120, burst: [4, 7], rest: [700, 1300], spread: 0.045, range: 60 },
  smokeMul: 2.5, react: [500, 900], walk: 3.2, run: 5.0, moveMs: [1800, 3500], want: [7, 14],
  smokeMs: [9000, 14000], fogMs: 2500, emptyMs: 6000, lookMs: 250 };
const hamkeLow = (room, p) => { const L = room.map.mission.lower; return !!L && (p.y || 0) < HAMKE.lowY && L.some(r => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1); };
/* the BIG ROOM: only walking into the cistern itself starts the lockdown (Jack, 2026-12-05:
   "its only when i enter the big room than the mission start not when i got to that flour") */
const hamkeInCistern = (room, p) => { const C = room.map.mission.cistern; return !!C && (p.y || 0) < HAMKE.lowY && p.x > C.x0 && p.x < C.x1 && p.z > C.z0 && p.z < C.z1; };
const hamkeShut = list => { for (const r of list || []) if (r.closed) Object.assign(r, r.closed); };
const hamkeOpen = list => { for (const r of list || []) { r.miny = -60; r.maxy = -59; } };
/* the doors back as they were before the lockdown: the lab and the vault open (the fuses), the flue with the drive out */
function hamkeDoors(room) {
  const m = room.mission;
  if (m.vault) hamkeOpen(m.doors);
  if (!m.drive.home) hamkeOpen(m.flue);
  hamkeOpen(m.cdoors);                                                 // the cistern's doors go back up
}
function hamkeRemove(room) {
  const h = room.hamke; if (!h) return;
  room.players.delete(h.id); room.hamke = null;
  sendMeta(room, true);
}
function hamkeLock(room, now, n) {
  const m = room.mission, M = room.map.mission, S = M.hamke;
  m.lk = 1; m.lkEmpty = 0; m.fogAt = now;
  hamkeShut(m.doors); hamkeShut(m.flue); hamkeShut(m.cdoors);      // the cistern's own doors slam behind you (2026-12-07)
  hamkeMake(room, S.x, floorUnder(room, S.x, S.z, 2), S.z, n, now);
  missionSend(room, { locked: 1 });
}
/* 哈姆克 onto the field: HP for n players, his AI state fresh */
function hamkeMake(room, x, y, z, n, now, H) {
  hamkeRemove(room);
  H = H || HAMKE;                                                    // the minaret passes its own HP rule (HAMKE.mnHp)
  const hp = Math.min(H.hpCap, H.hp0 + H.hpPer * Math.max(1, n));
  const h = { id: 'hamke:' + room.id, boss: true, hamke: true, agent: 'hamke', name: '哈姆克', team: 'boss', color: 0xb01c26,
    x, y, z, yaw: Math.PI / 2, pitch: 0, st: 0, hp, maxHp: hp, alive: true, fly: false,
    kills: 0, deaths: 0, wins: 0, money: 0, guns: [], ammo: {}, tp: 0, rl: 0, lo: 0, vx: 0, vz: 0, hist: [],
    detectReadyAt: 0, detectUntil: 0, detectTarget: null, teamSeen: new Map(), linked: new Map(),
    burnUntil: 0, burnRate: 0, markedUntil: 0, markedBy: null, potions: 0,
    ai: { tgt: null, vis: false, lookAt: now, fireOK: now + 1200, shotAt: 0, left: 0, restUntil: 0, goal: null, moveAt: 0, smokeAt: now + 4000 } };
  h.slot = freeSlot(room); room.players.set(h.id, h); room.hamke = h;
  sendMeta(room, true);
  return h;
}
/* beaten (eliminate): knocked out - off the field until 15:00 - and every door opens */
function hamkeDown(room, h) {
  h.alive = false; h.hp = 0;
  hamkeRemove(room);
  const m = room.mission; if (!m) return;
  const k = h.lastHitBy && Date.now() - (h.lastHitAt || 0) < LOOT.creditMs ? room.players.get(h.lastHitBy) : null;
  const by = k && !k.npc && !k.boss ? k.team : null;                 // the team whose player hit him last
  if (m.mn === 1) {
    m.beatBy = by;                                                    // +SCORE.hamke for that team when it gets out
    minaretFall(room, h); return;
  }
  m.cbeatBy = by;                                                     // +SCORE.cistern (150) for that team when it gets out
  m.lk = 2; hamkeDoors(room);
  missionSend(room, { hamkeDown: 1 });
}
/* a spot in the cistern a body fits, between r0 and r1 from (x, z) */
function hamkeSpot(room, x, z, r0, r1, sees) {
  const C = room.map.mission.cistern;
  let any = null;
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2, r = rnd(r0, r1), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (px < C.x0 + 1 || px > C.x1 - 1 || pz < C.z0 + 1 || pz > C.z1 - 1) continue;
    const py = floorUnder(room, px, pz, 1);
    if (!teleClear(room, px, py + HAMKE.step, pz)) continue;
    if (!sees || bossLos(room, { x: px, y: py + 1.55, z: pz }, sees)) return { x: px, z: pz };   // hunting: a spot he can see them from
    any = any || { x: px, z: pz };
  }
  return any;
}
function hamkeTick(room, now, dt) {
  const m = room.mission, M = room.map.mission;
  if (!m || m.type === 'data' || !M || !M.lower || !M.hamke || room.match.phase !== 'live' || m.cz) return;   // the lower level is buried (stage 3)
  const down = humansOf(room).filter(p => p.alive && !p.out && hamkeLow(room, p));
  if (!m.lk) { if (down.some(p => hamkeInCistern(room, p))) hamkeLock(room, now, down.length); return; }   // the store and the power plant do not set it off; HP still counts everyone down there
  if (m.lk !== 1) return;
  /* nobody left down there: he goes back in, the doors go back */
  if (!down.length) {
    if (!m.lkEmpty) m.lkEmpty = now;
    else if (now - m.lkEmpty > HAMKE.emptyMs) { hamkeRemove(room); m.lk = 0; m.lkEmpty = 0; hamkeDoors(room); missionSend(room, { lkReset: 1 }); }
    return;
  }
  m.lkEmpty = 0;
  const C = M.cistern, h = room.hamke;
  /* the cistern full of smoke: a fresh cloud every fogMs somewhere in it */
  if (now >= m.fogAt) {
    m.fogAt = now + HAMKE.fogMs;
    const x = rnd(C.x0 + 3, C.x1 - 3), z = rnd(C.z0 + 3, C.z1 - 3);
    dropSmoke(room, x, floorUnder(room, x, z, 1), z, h ? h.id : null, now);
  }
  if (!h || !h.alive) return;
  const A = h.ai, eye = { x: h.x, y: h.y + 1.55, z: h.z };
  /* look: the nearest he can see, a few times a second; a moment to react to someone new */
  if (now >= A.lookAt) {
    A.lookAt = now + HAMKE.lookMs;
    let best = null, bd = Infinity;
    for (const t of down) { const d = Math.hypot(t.x - h.x, t.z - h.z); if (d < bd && d <= HAMKE.gun.range && !ghostHid(t, eye) && bossLos(room, eye, t)) { best = t; bd = d; } }
    if (best) { if (!A.vis || A.tgt !== best.id) A.fireOK = Math.max(A.fireOK, now + rnd(...HAMKE.react)); A.tgt = best.id; A.vis = true; }
    else A.vis = false;
  }
  const t = A.vis ? room.players.get(A.tgt) : null;
  if (t && (!t.alive || t.out)) A.vis = false;
  const near = A.vis ? t : down.reduce((a, q) => !a || Math.hypot(q.x - h.x, q.z - h.z) < Math.hypot(a.x - h.x, a.z - h.z) ? q : a, null);
  /* move: to a spot his distance from them, a new one every few seconds; smoke at his feet now and then */
  if (!A.goal || now >= A.moveAt || Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 0.4) {
    A.goal = near ? hamkeSpot(room, near.x, near.z, ...HAMKE.want, near) : hamkeSpot(room, h.x, h.z, 2, 6);
    A.moveAt = now + (A.vis ? rnd(...HAMKE.moveMs) : 1200);          // lost them: look again soon
  }
  const ox = h.x, oz = h.z;
  if (A.goal) {
    const dx = A.goal.x - h.x, dz = A.goal.z - h.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const k = Math.min(d, (A.vis ? HAMKE.walk : HAMKE.run) * dt) / d, fy = h.y + 0.45;
      const fits = (x, z) => { const y = floorUnder(room, x, z, fy); return y <= fy && teleClear(room, x, y + HAMKE.step, z) ? y : null; };   // a step (the walkway's edge) is no wall
      let y;
      if ((y = fits(h.x + dx * k, h.z + dz * k)) != null) { h.x += dx * k; h.z += dz * k; h.y = y; }
      else if ((y = fits(h.x + dx * k, h.z)) != null) { h.x += dx * k; h.y = y; }
      else if ((y = fits(h.x, h.z + dz * k)) != null) { h.z += dz * k; h.y = y; }
      else A.goal = null;
    }
  }
  h.vx = (h.x - ox) / dt; h.vz = (h.z - oz) / dt;
  if (near) { const dx = near.x - h.x, dz = near.z - h.z; h.yaw = Math.atan2(-dx, -dz); h.pitch = Math.atan2((near.y || 0) + 1.1 - eye.y, Math.hypot(dx, dz) || 1); }
  if (near && now >= A.smokeAt) { A.smokeAt = now + rnd(...HAMKE.smokeMs); dropSmoke(room, h.x, h.y, h.z, h.id, now); }
  /* fire, in bursts; far less sure of a target standing in smoke */
  if (A.vis && t && now >= A.fireOK && now >= A.restUntil && now >= A.shotAt) {
    const G = HAMKE.gun, smoked = room.smokes.some(s => now < s.until && Math.hypot(s.x - t.x, s.z - t.z) < SMOKE.radius);
    if (!A.left) A.left = Math.round(rnd(...G.burst));
    soldierShot(room, h, t, smoked ? Object.assign({}, G, { spread: G.spread * HAMKE.smokeMul }) : G);
    A.shotAt = now + G.rateMs;
    if (--A.left <= 0) { A.left = 0; A.restUntil = now + rnd(...G.rest); }
  }
}

/* ======= 绿洲镇: 哈姆克 ON THE MINARET (PLAN-oasis-mission.md stage 5) =======
   Jack: after 15:00 哈姆克 wakes and climbs the minaret with a sniper rifle
   and shoots everyone in sight; there is no way up (its foot door is
   bricked up); shoot him off it. Beaten, he falls, and his key opens the
   road gate. The run ends when everyone is out or dead.
   - HAMKE.sn.wakeMs after the blast he is on the balcony, HP as in the
     cistern but for everyone still in (HAMKE.hp0 + hpPer each, hpCap).
   - He walks the balcony (a square path `ring` out from the minaret's
     middle) to the side that faces whoever he wants, stands, and lays a red
     laser on them for aimMs (the client shows it and warns the target);
     still in sight at the end, he fires one round: soldierShot with the
     game's sniper numbers (GUNS[1]: 110), nothing about gunfire changed.
     Then he ducks behind the parapet (st 1) for gapMs.
   - Moving spoils his aim (soldierShot adds the target's speed to the
     spread), cover stops him, and the parapet hides anyone close under the
     minaret's foot (he cannot see down past about 39 degrees).
   - Beaten (eliminate -> hamkeDown): he falls from the side he stood on to
     the ground below and lies there; his key (m.key, keyTick carries it)
     is where he lands: H picks it up (mKey). The road gate takes the key's
     team and its allies out (roadTick: 'road', SCORE.road + the key). */
HAMKE.sn = { dmg: 110, w: 1, spread: 0.004, range: 220, aimMs: 1600, gap: [2200, 3400], wakeMs: 8000, firstMs: 3000, lookMs: 300, walk: 1.4, fallMs: 1400 };
/* the balcony walk: u (metres round the square path from its north-west
   corner, clockwise seen from above) to a point */
function minaretAt(Mn, u) {
  const L = Mn.ring, P = 8 * L; u = ((u % P) + P) % P;
  if (u < 2 * L) return { x: Mn.x - L + u, z: Mn.z - L };
  if (u < 4 * L) return { x: Mn.x + L, z: Mn.z - L + (u - 2 * L) };
  if (u < 6 * L) return { x: Mn.x + L - (u - 4 * L), z: Mn.z + L };
  return { x: Mn.x - L, z: Mn.z + L - (u - 6 * L) };
}
/* the spot on that path facing (x, z) */
function minaretFacing(Mn, x, z) {
  const L = Mn.ring, dx = x - Mn.x, dz = z - Mn.z, k = L / (Math.max(Math.abs(dx), Math.abs(dz)) || 1);
  const px = dx * k, pz = dz * k, c = L - 0.6;                     // kept off the corners a little
  if (Math.abs(dz) >= Math.abs(dx)) return dz < 0 ? Math.max(-c, Math.min(c, px)) + L : 4 * L + L - Math.max(-c, Math.min(c, px));
  return dx > 0 ? 2 * L + L + Math.max(-c, Math.min(c, pz)) : 6 * L + L - Math.max(-c, Math.min(c, pz));
}
function hamkeHk(room) {
  const h = room.hamke, A = h.ai, now = Date.now();
  const o = { id: h.id, max: h.maxHp };
  if (A && A.aim) { o.aim = A.tgt; o.am = Math.max(0, Math.round(A.aim + HAMKE.sn.aimMs - now)); }
  return o;
}
function minaretWake(room, now) {
  const m = room.mission, Mn = room.map.mission.minaret;
  const n = humansOf(room).filter(p => p.alive && !p.out).length;
  const u = minaretFacing(Mn, 0, 0), at = minaretAt(Mn, u);
  const h = hamkeMake(room, at.x, Mn.y, at.z, n, now, HAMKE.mnHp);
  Object.assign(h.ai, { u, aim: 0, fireOK: now + HAMKE.sn.firstMs, duckUntil: 0 });
  h.st = 1; m.mn = 1;
  missionSend(room, { minaret: 1 });
}
function minaretTick(room, now, dt) {
  const m = room.mission, M = room.map.mission, R = room.run;
  if (!m || m.type || !M || !M.minaret || !m.cz || !R || !R.blast || room.match.phase !== 'live') return;
  if (!m.mn) { if (now >= R.blast + HAMKE.sn.wakeMs) minaretWake(room, now); return; }
  const h = room.hamke; if (m.mn !== 1 || !h || !h.alive) return;
  const Mn = M.minaret, A = h.ai, S = HAMKE.sn, eye = { x: h.x, y: h.y + SOLDIER.eye - 0.1, z: h.z };
  const live = humansOf(room).filter(p => p.alive && !p.out);
  const t = A.tgt ? room.players.get(A.tgt) : null;
  /* aiming: still in sight at the end, he fires; lost, he lets it go */
  if (A.aim) {
    if (!t || !t.alive || t.out || ghostHid(t, eye) || !bossLos(room, eye, t)) { A.aim = 0; A.tgt = null; missionSend(room); }
    else {
      const dx = t.x - h.x, dz = t.z - h.z; h.yaw = Math.atan2(-dx, -dz); h.pitch = Math.atan2((t.y || 0) + 1.1 - eye.y, Math.hypot(dx, dz) || 1);
      if (now >= A.aim + S.aimMs) {
        soldierShot(room, h, t, S);
        A.aim = 0; A.duckUntil = now + rnd(...S.gap); h.st = 1;
        missionSend(room, { snipe: 1 });
      }
    }
    h.vx = h.vz = 0; return;
  }
  if (now < A.duckUntil) { h.vx = h.vz = 0; return; }
  /* look: the nearest he can see from where he stands */
  if (now >= A.lookAt) {
    A.lookAt = now + S.lookMs;
    let best = null, bd = Infinity;
    for (const q of live) { const d = Math.hypot(q.x - h.x, q.z - h.z); if (d < bd && d <= S.range && !ghostHid(q, eye) && bossLos(room, eye, q)) { best = q; bd = d; } }
    A.vis = !!best; if (best) A.tgt = best.id;
    /* nobody in sight: walk round to face the nearest */
    const near = best || live.reduce((a, q) => !a || Math.hypot(q.x - Mn.x, q.z - Mn.z) < Math.hypot(a.x - Mn.x, a.z - Mn.z) ? q : a, null);
    A.goalU = near ? minaretFacing(Mn, near.x, near.z) : A.u;
  }
  if (A.vis && now >= A.fireOK) {
    const q = room.players.get(A.tgt);
    if (q && q.alive && !q.out) { A.aim = now; h.st = 0; missionSend(room, { aim: q.id }); return; }
  }
  /* walk the balcony, crouched */
  if (A.goalU == null) A.goalU = A.u;
  const P = 8 * Mn.ring; let du = ((A.goalU - A.u) % P + P) % P; if (du > P / 2) du -= P;
  const step = Math.sign(du) * Math.min(Math.abs(du), S.walk * dt), ox = h.x, oz = h.z;
  A.u += step; const at = minaretAt(Mn, A.u); h.x = at.x; h.z = at.z; h.y = Mn.y; h.st = 1;
  h.vx = (h.x - ox) / dt; h.vz = (h.z - oz) / dt;
  if (Math.abs(step) > 1e-4) h.yaw = Math.atan2(-(h.x - ox), -(h.z - oz));
}
/* beaten on the minaret: he falls outward from his side and lies where he
   lands; his key with him */
function minaretFall(room, h) {
  const m = room.mission, Mn = room.map.mission.minaret;
  const dx = h.x - Mn.x, dz = h.z - Mn.z, ax = Math.abs(dx) >= Math.abs(dz);
  const nx = ax ? Math.sign(dx) : 0, nz = ax ? 0 : Math.sign(dz), out = Mn.ring + 2.4;
  const x = ax ? Mn.x + nx * out : h.x, z = ax ? h.z : Mn.z + nz * out;
  const y = floorUnder(room, x, z, Mn.y - 1);
  m.mn = 2;
  m.key = { team: null, x, y, z, last: null, gone: false };
  missionSend(room, { hamkeFell: { fx: +h.x.toFixed(2), fy: +h.y.toFixed(2), fz: +h.z.toFixed(2), x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), yaw: +h.yaw.toFixed(3) } });
}
/* the road gate: 哈姆克's key's team (and its allies) get out there; anyone else is told */
function roadTick(room, now) {
  const M = room.map.mission, m = room.mission;
  if (!M || !M.road || !m || m.type || room.match.phase !== 'live') return;
  for (const p of humansOf(room)) {
    if (!p.alive || p.out || !inZone(M.road, p)) continue;
    const k = m.key;
    if (k && !k.gone && k.team && (k.team === p.team || allied(room, k.team, p.team))) {
      if (!m.roadOpen) { m.roadOpen = 1; missionSend(room, { roadOpen: p.name }); }
      extractPlayer(room, p, 'road', now);
    } else if (now - (p.nagAt || 0) > 4000) { p.nagAt = now; io.to(p.id).emit('run', Object.assign(runState(room), { nag: 'road' })); }
  }
}

/* ================ THE HAAVK SOLDIERS (stage 5, the plan) ================
   Mission mode only, on the Power Station (Jack, 2026-12-02 and "continue
   on the next two stage", 2026-12-03). A new kind, NOT the range's bots
   (those are untouched): FOUR SQUADS OF FOUR roam the whole site - two
   riflemen (100 HP), a gunner (150 HP, a heavier gun), a medic who keeps
   the squad patched up. No respawn: dead is gone, for the run.
   - They ride in `players` like TxF (`boss: true` = not a person: no seat,
     team, spawn, resupply or potion; `npc: true` tells them from him), so
     every weapon already hits them and nothing about gunfire changes. Their
     team is 'haavk', on TxF's side (`sideOf`): they never hurt him or each
     other, and he never hurts them.
   - They walk on a 1m grid of the ground floor (`navBuild`, from the map's
     own collision) with A*; a squad's leader walks the path and the rest
     follow his trail at SOLDIER.spacing, so nobody walks through anything.
   - They see (a cone ahead on patrol, all round once alert, LOS through the
     map), hear gunfire, and feel being hit. They take a moment to react,
     fire in bursts with real spread (the shot is ray-cast like TxF's
     minigun: walls stop it, cover works), chase the last place they saw
     you, search, and go back to patrolling. */
const SOLDIER = {
  squads: 4, roles: ['r', 'r', 'g', 'm'],
  role: {
    r: { name: 'HAAVK RIFLEMAN', hp: 100, dmg: 7, w: 0, rateMs: 130, burst: [3, 4],  rest: [800, 1400],  spread: 0.05,  range: 70 },
    g: { name: 'HAAVK GUNNER',   hp: 150, dmg: 6, w: 0, rateMs: 90,  burst: [6, 10], rest: [1500, 2200], spread: 0.065, range: 75 },
    m: { name: 'HAAVK MEDIC',    hp: 100, dmg: 9, w: 3, rateMs: 350, burst: [2, 3],  rest: [900, 1400],  spread: 0.055, range: 45 },
  },
  walk: 2.3, run: 4.6, sight: 55, fovCos: 0.5, near: 6, hear: 38, react: [800, 1300], lookMs: 250,
  lostMs: 6000, searchMs: 20000, spacing: 2.4, moveSpread: 0.006, eye: 1.55,
  heal: { amt: 20, gapMs: 2500, reach: 5 }, clearSpawn: 45, goal: [25, 80], wait: [1500, 5000],
};
const SOLDIER_COLOR = 0x4a8fd0;
const rnd = (a, b) => a + Math.random() * (b - a);
/* ---- the ground they can walk: a 1m grid, built once a room ---- */
function navBuild(room) {
  if (room.nav) return room.nav;
  const A = room.arena - 1.5, C = 1, n = Math.ceil(2 * A / C), o = -A, R = 0.45;
  const block = new Uint8Array(n * n);
  for (const r of room.rects) {
    if (r.miny > 1.8 || r.maxy < 0.1) continue;               // a slab overhead, or paint
    const i0 = Math.max(0, Math.ceil((r.minx - R - o) / C - 0.5)), i1 = Math.min(n - 1, Math.floor((r.maxx + R - o) / C - 0.5));
    const j0 = Math.max(0, Math.ceil((r.minz - R - o) / C - 0.5)), j1 = Math.min(n - 1, Math.floor((r.maxz + R - o) / C - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) block[j * n + i] = 1;
  }
  /* the boxes beside each open cell, for the body test when they step (a
     cell's centre being clear does not mean all of it is) */
  const near = new Map(), E = 0.5;
  for (const r of room.rects) {
    if (r.miny > 1.8 || r.maxy < 0.1) continue;
    const i0 = Math.max(0, Math.floor((r.minx - E - o) / C)), i1 = Math.min(n - 1, Math.floor((r.maxx + E - o) / C));
    const j0 = Math.max(0, Math.floor((r.minz - E - o) / C)), j1 = Math.min(n - 1, Math.floor((r.maxz + E - o) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * n + i; if (!block[c]) (near.get(c) || near.set(c, []).get(c)).push(r); }
  }
  const nav = { n, o, C, block, near, comp: new Uint8Array(n * n) };
  /* the ground that joins up with the yard (the resupply): goals come from it only */
  const s = navCell(nav, room.resupply.x + 6, room.resupply.z + 6), q = [navNearestFree(nav, s)];
  if (q[0] >= 0) { nav.comp[q[0]] = 1; for (let k = 0; k < q.length; k++) { const c = q[k], i = c % n, j = (c / n) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const d = b * n + a; if (!block[d] && !nav.comp[d]) { nav.comp[d] = 1; q.push(d); } } } }
  nav.free = q.filter(c => c >= 0);
  room.nav = nav; return nav;
}
const navCell = (N, x, z) => { const i = Math.floor((x - N.o) / N.C), j = Math.floor((z - N.o) / N.C); return (i < 0 || j < 0 || i >= N.n || j >= N.n) ? -1 : j * N.n + i; };
const navX = (N, c) => N.o + ((c % N.n) + 0.5) * N.C, navZ = (N, c) => N.o + (((c / N.n) | 0) + 0.5) * N.C;
const navOK = (N, x, z) => { const c = navCell(N, x, z); return c >= 0 && !N.block[c] && !!N.comp[c]; };
/* room for a soldier's body (r 0.4) standing at (x, z) */
const navBodyN = (N, x, z) => navBody(N, x, z);
function navBody(N, x, z) {
  const c = navCell(N, x, z); if (c < 0 || N.block[c] || !N.comp[c]) return false;
  for (const r of (N.near.get(c) || [])) { const cx = Math.max(r.minx, Math.min(x, r.maxx)), cz = Math.max(r.minz, Math.min(z, r.maxz)); if ((x - cx) ** 2 + (z - cz) ** 2 < 0.16) return false; }
  return true;
}
function navNearestFree(N, c) {
  if (c < 0) return -1;
  if (!N.block[c] && (!N.comp || N.comp[c] || !N.free)) return c;
  const i0 = c % N.n, j0 = (c / N.n) | 0;
  for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= N.n || j >= N.n) continue;
    const d = j * N.n + i; if (!N.block[d] && (!N.free || N.comp[d])) return d;
  }
  return -1;
}
/* A* over the grid (8 ways, no cutting corners), then pulled straight where
   the ground between allows: a list of points to walk */
function navPath(N, x0, z0, x1, z1) {
  const s = navNearestFree(N, navCell(N, x0, z0)), t = navNearestFree(N, navCell(N, x1, z1));
  if (s < 0 || t < 0) return null;
  const n = N.n, size = n * n;
  if (!N.g || N.g.length !== size) { N.g = new Float32Array(size); N.from = new Int32Array(size); N.seen = new Uint32Array(size); N.shut = new Uint32Array(size); N.stamp = 0; }
  const g = N.g, from = N.from, seen = N.seen, shut = N.shut, stamp = ++N.stamp, ti = t % n, tj = (t / n) | 0;
  const h = c => { const dx = Math.abs(c % n - ti), dz = Math.abs(((c / n) | 0) - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  const heap = [], f = [];
  const push = (c, v) => { heap.push(c); f.push(v); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (f[p] <= f[k]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; [f[p], f[k]] = [f[k], f[p]]; k = p; } };
  const pop = () => { const top = heap[0], lc = heap.pop(), lf = f.pop(); if (heap.length) { heap[0] = lc; f[0] = lf; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && f[a] < f[m]) m = a; if (b < heap.length && f[b] < f[m]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; [f[m], f[k]] = [f[k], f[m]]; k = m; } } return top; };
  g[s] = 0; from[s] = -1; seen[s] = stamp; push(s, h(s));
  let found = false, budget = 60000;
  while (heap.length && budget-- > 0) {
    const c = pop(); if (c === t) { found = true; break; }
    if (shut[c] === stamp) continue; shut[c] = stamp;      // a stale copy in the heap
    const i = c % n, j = (c / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const d = b * n + a; if (N.block[d]) continue;
      if (di && dj && (N.block[j * n + a] || N.block[b * n + i])) continue;   // no squeezing past a corner
      const ng = g[c] + (di && dj ? 1.414 : 1);
      if (seen[d] === stamp && ng >= g[d]) continue;
      seen[d] = stamp; g[d] = ng; from[d] = c; push(d, ng + h(d));
    }
  }
  if (!found) return null;
  const cells = []; for (let c = t; c >= 0; c = from[c]) cells.push(c); cells.reverse();
  /* pull it straight: from each point, the farthest one ahead you can walk to in a line */
  const pts = [{ x: navX(N, cells[0]), z: navZ(N, cells[0]) }];
  let k = 0;
  while (k < cells.length - 1) {
    let best = k + 1;
    for (let m = Math.min(cells.length - 1, k + 40); m > k + 1; m--) if (navLine(N, navX(N, cells[k]), navZ(N, cells[k]), navX(N, cells[m]), navZ(N, cells[m]))) { best = m; break; }
    pts.push({ x: navX(N, cells[best]), z: navZ(N, cells[best]) }); k = best;
  }
  return pts;
}
function navLine(N, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), steps = Math.ceil(d / 0.35);
  for (let s = 1; s <= steps; s++) { const k = s / steps, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k;
    for (const [ox, oz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (!navOK(N, x + ox, z + oz)) return false; }
  return true;
}
/* a reachable spot round (x, z) between r0 and r1 away, or anywhere free */
function navSpot(N, x, z, r0, r1, keepOff) {
  for (let k = 0; k < 60; k++) {
    let c;
    if (x == null) c = N.free[(Math.random() * N.free.length) | 0];
    else { const a = Math.random() * Math.PI * 2, r = rnd(r0, r1); c = navCell(N, x + Math.cos(a) * r, z + Math.sin(a) * r); }
    if (c < 0 || N.block[c] || !N.comp[c]) continue;
    const px = navX(N, c), pz = navZ(N, c);
    if (!navBody(N, px, pz)) continue;
    if (keepOff && keepOff.some(q => Math.hypot(q[0] - px, q[1] - pz) < SOLDIER.clearSpawn)) continue;
    return { x: px, z: pz };
  }
  return null;
}
const soldiersOf = room => [...room.players.values()].filter(q => q.npc);
function soldiersRemove(room) {
  let any = false;
  for (const q of soldiersOf(room)) { room.players.delete(q.id); any = true; }
  room.squads = [];
  if (any) sendMeta(room, true);
}
function soldiersSpawn(room, now) {
  soldiersRemove(room);
  const M = room.map.mission; if (room.mode !== 'mission' || !M || M.type !== 'data') return;
  const N = navBuild(room), A = room.arena - 6;
  const keepOff = []; for (const S of (M.spawns || [])) for (const at of S.at) keepOff.push(at);
  /* one squad in each quarter of the site, well clear of every team's spawn */
  const quads = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let k = 0; k < SOLDIER.squads; k++) {
    const [sx, sz] = quads[k % 4];
    let at = null;
    for (let t = 0; t < 40 && !at; t++) { const p = navSpot(N, sx * rnd(15, A), sz * rnd(15, A), 0, 1, keepOff); if (p) at = p; }
    if (!at) at = navSpot(N, null, null, 0, 0, keepOff); if (!at) continue;
    const sq = { k, home: { sx, sz }, members: [], trail: [{ x: at.x, z: at.z }], path: null, pi: 0, state: 'patrol', last: null, seenAt: 0, searchEnd: 0, waitUntil: now + rnd(...SOLDIER.wait) };
    SOLDIER.roles.forEach((role, i) => {
      const R = SOLDIER.role[role], pos = i === 0 ? at : (navSpot(N, at.x, at.z, 1.2, 3) || at);
      const s = { id: 'npc:' + room.id + ':' + k + i, boss: true, npc: true, agent: 'haavk_' + role, name: R.name, team: 'haavk', color: SOLDIER_COLOR,
        x: pos.x, y: 0, z: pos.z, yaw: Math.random() * Math.PI * 2, pitch: 0, st: 0, hp: R.hp, maxHp: R.hp, alive: true, fly: false,
        kills: 0, deaths: 0, wins: 0, money: 0, guns: [], ammo: {}, tp: 0, rl: 0, lo: 0, vx: 0, vz: 0, hist: [],
        detectReadyAt: 0, detectUntil: 0, detectTarget: null, teamSeen: new Map(), linked: new Map(),
        burnUntil: 0, burnRate: 0, markedUntil: 0, markedBy: null, potions: 0,
        role, sq, ai: { tgt: null, vis: false, lookAt: now + Math.random() * SOLDIER.lookMs, fireOK: 0, shotAt: 0, left: 0, restUntil: 0, healAt: 0, hp: R.hp } };
      s.slot = freeSlot(room); room.players.set(s.id, s); sq.members.push(s);
    });
    room.squads.push(sq);
  }
  sendMeta(room, true);
}
function soldierDown(room, s) {
  s.alive = false; s.hp = 0;
  room.players.delete(s.id);
  sendMeta(room, true);
}
/* a gunshot: every squad within earshot comes to look */
function soldiersHear(room, src, now) {
  if (!room.squads || !room.squads.length || !src || src.npc || src.boss) return;
  for (const sq of room.squads) {
    if (!sq.members.some(s => s.alive && Math.hypot(s.x - src.x, s.z - src.z) <= SOLDIER.hear)) continue;
    soldiersAlert(sq, src, now);
  }
}
function soldiersAlert(sq, at, now) {
  sq.last = { x: at.x, z: at.z }; sq.path = null;
  if (sq.state !== 'fight') sq.state = 'search';
  sq.searchEnd = now + SOLDIER.searchMs;
}
/* a step toward (x, z), sliding along a blocked axis; true if it moved */
function soldierStep(N, s, x, z, sp, dt) {
  const navBody = (N, x, z) => navBodyN(N, x, z) && !(s.svRoom && svWallAt(s.svRoom, x, z, 0.35));   // SINEVA's wall is solid to them too
  const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 0.05) return false;
  const k = Math.min(d, sp * dt) / d, nx = s.x + dx * k, nz = s.z + dz * k;
  if (navBody(N, nx, nz)) { s.x = nx; s.z = nz; }
  else if (navBody(N, nx, s.z)) s.x = nx;
  else if (navBody(N, s.x, nz)) s.z = nz;
  else return false;
  s.yaw = Math.atan2(-dx, -dz);
  return true;
}
/* one round: at the target's chest with spread (more if they are moving), the nearest body or wall along it */
function soldierShot(room, s, t, R) {
  const o = { x: s.x, y: (s.y || 0) + SOLDIER.eye - 0.1, z: s.z };
  const sp = R.spread + Math.min(0.03, SOLDIER.moveSpread * Math.hypot(t.vx || 0, t.vz || 0)) + (t.st === 2 ? 0.01 : 0);
  const aim = normalize(aimX(t) - o.x, (t.y || 0) + (t.st === 2 ? 0.35 : t.st === 1 ? 0.8 : 1.15) - o.y, aimZ(t) - o.z);
  const dir = normalize(aim.x + (Math.random() - 0.5) * 2 * sp, aim.y + (Math.random() - 0.5) * 2 * sp, aim.z + (Math.random() - 0.5) * 2 * sp);
  let far = R.range;
  for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < far) far = h.t; }
  let best = null;
  for (const q of room.players.values()) {
    if (!q.alive || q.boss) continue;
    const z = hitZone(o, dir, aimX(q), aimZ(q), q.y || 0, q.st || 0);
    if (z && z.t < far && (!best || z.t < best.t)) best = { t: z.t, ref: q, zone: z.zone, mult: z.mult };
  }
  io.to(room.id).emit('shot', { ox: o.x, oy: o.y, oz: o.z, dx: dir.x, dy: dir.y, dz: dir.z, len: best ? best.t : far, w: R.w, f: 1, by: s.id });
  if (!best) { svWallShot(room, s, o, dir, far, R.dmg); return; }
  io.to(room.id).emit('impact', { x: o.x + dir.x * best.t, y: o.y + dir.y * best.t, z: o.z + dir.z * best.t, head: best.zone === 'head', zone: best.zone, by: s.id });
  txfHurt(room, best.ref, R.dmg * best.mult, s, { x: s.x, z: s.z }, best.zone === 'head');
}
/* can s see t (in range, in the cone unless alert or close, nothing in the way)? */
function soldierSees(room, s, t, alert) {
  const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz);
  if (d > SOLDIER.sight || ghostHid(t, { x: s.x, y: (s.y || 0) + SOLDIER.eye, z: s.z })) return false;
  if (!alert && d > SOLDIER.near && (-Math.sin(s.yaw) * dx - Math.cos(s.yaw) * dz) / (d || 1) < SOLDIER.fovCos) return false;
  return bossLos(room, { x: s.x, y: (s.y || 0) + SOLDIER.eye, z: s.z }, t);
}
function soldiersTick(room, now, dt) {
  if (!room.squads || !room.squads.length || room.match.phase !== 'live') return;
  const N = room.nav; if (!N) return;
  const targets = humansOf(room).filter(p => p.alive && !p.out);
  for (const sq of room.squads) {
    const up = sq.members.filter(s => s.alive); if (!up.length) continue;
    for (const s of up) s.svRoom = room.walls.length ? room : null;
    const lead = up[0], alert = sq.state !== 'patrol';
    /* look (each soldier a few times a second), and feel being hit */
    let anySees = false;
    for (const s of up) {
      const A = s.ai;
      if (s.hp < A.hp && s.lastHitBy) { const by = room.players.get(s.lastHitBy); if (by && !by.boss) { soldiersAlert(sq, by, now); if (!A.tgt) A.tgt = by.id; } }
      A.hp = s.hp;
      if (now >= A.lookAt) {
        A.lookAt = now + SOLDIER.lookMs;
        let best = null, bd = Infinity;
        for (const t of targets) { const d = Math.hypot(t.x - s.x, t.z - s.z); if (d < bd && soldierSees(room, s, t, alert || A.tgt)) { best = t; bd = d; } }
        if (best) { if (!A.vis || A.tgt !== best.id) A.fireOK = Math.max(A.fireOK, now + rnd(...SOLDIER.react)); A.tgt = best.id; A.vis = true; }
        else A.vis = false;
      }
      const t = A.vis && room.players.get(A.tgt);
      if (t && t.alive && !t.out) { anySees = true; sq.last = { x: t.x, z: t.z }; sq.seenAt = now; }
      else A.vis = false;
    }
    if (anySees) { if (sq.state !== 'fight') sq.path = null; sq.state = 'fight'; sq.searchEnd = now + SOLDIER.searchMs; }
    else if (sq.state === 'fight' && now - sq.seenAt > SOLDIER.lostMs) { sq.state = 'search'; sq.path = null; }
    if (sq.state === 'search' && now >= sq.searchEnd) { sq.state = 'patrol'; sq.path = null; sq.last = null; for (const s of up) { s.ai.tgt = null; s.ai.vis = false; } }
    /* the leader: shoot what he sees; else walk (patrol), or run to where they were last seen */
    const leadShoots = lead.ai.vis;
    if (!leadShoots) {
      const fast = sq.state !== 'patrol';
      if (!sq.path) {
        let goal = null;
        if (sq.last && fast) goal = Math.hypot(sq.last.x - lead.x, sq.last.z - lead.z) > 3 ? sq.last : null;
        else if (!fast && now >= sq.waitUntil) {
          const homeX = sq.home.sx * rnd(10, room.arena - 10), homeZ = sq.home.sz * rnd(10, room.arena - 10);
          goal = Math.random() < 0.7 ? navSpot(N, homeX, homeZ, 0, 12) : navSpot(N, lead.x, lead.z, ...SOLDIER.goal);
        }
        if (goal) { sq.path = navPath(N, lead.x, lead.z, goal.x, goal.z); sq.pi = 1; if (!sq.path) sq.waitUntil = now + 1000; }
        else if (fast && sq.last && sq.state === 'search') {               // got there: look round, then try somewhere near
          lead.yaw += dt * 1.2;
          if (now >= (sq.lookRound || 0)) { sq.lookRound = now + 3500; const p = navSpot(N, sq.last.x, sq.last.z, 6, 18); if (p) sq.last = p; }
        }
      }
      if (sq.path) {
        const P = sq.path[sq.pi];
        if (!P) { sq.path = null; sq.waitUntil = now + rnd(...SOLDIER.wait); }
        else {
          const moved = soldierStep(N, lead, P.x, P.z, fast ? SOLDIER.run : SOLDIER.walk, dt);
          if (Math.hypot(P.x - lead.x, P.z - lead.z) < 0.3) sq.pi++;
          if (!moved) { sq.stuck = (sq.stuck || 0) + dt; if (sq.stuck > 1.5) { sq.path = null; sq.stuck = 0; sq.waitUntil = now + 800; } } else sq.stuck = 0;
        }
      }
    }
    /* the trail the rest follow */
    const T = sq.trail, tl = T[T.length - 1];
    if (!tl || Math.hypot(lead.x - tl.x, lead.z - tl.z) > 0.4) { T.push({ x: lead.x, z: lead.z }); if (T.length > 60) T.shift(); }
    for (let i = 1; i < up.length; i++) {
      const s = up[i]; if (s.ai.vis) continue;                       // shooting: holds where he is
      let want = i * SOLDIER.spacing, k = T.length - 1, q = T[k];
      while (k > 0 && want > 0) { const a = T[k], b = T[k - 1], seg = Math.hypot(a.x - b.x, a.z - b.z); if (seg >= want) { const f = want / seg; q = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }; want = 0; break; } want -= seg; k--; q = b; }
      const d = Math.hypot(q.x - s.x, q.z - s.z);
      if (d > 0.3) soldierStep(N, s, q.x, q.z, Math.min(SOLDIER.run * 1.15, d / dt), dt);
      else if (sq.last && sq.state !== 'patrol') s.yaw = Math.atan2(-(sq.last.x - s.x), -(sq.last.z - s.z));
    }
    /* fire, in bursts; the medic patches the squad up */
    for (const s of up) {
      const A = s.ai, R = SOLDIER.role[s.role], t = A.vis && room.players.get(A.tgt);
      s.vx = 0; s.vz = 0;
      if (s.role === 'm' && now >= A.healAt) {
        const hurt = up.filter(q => q.hp < q.maxHp && Math.hypot(q.x - s.x, q.z - s.z) <= SOLDIER.heal.reach).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (hurt) { A.healAt = now + SOLDIER.heal.gapMs; hurt.hp = Math.min(hurt.maxHp, hurt.hp + SOLDIER.heal.amt); io.to(room.id).emit('npcheal', { id: hurt.id }); }
      }
      if (!t) { A.left = 0; continue; }
      s.yaw = Math.atan2(-(t.x - s.x), -(t.z - s.z));
      if (now < A.fireOK || now < A.restUntil || now < A.shotAt) continue;
      if (Math.hypot(t.x - s.x, t.z - s.z) > R.range) continue;
      if (!A.left) A.left = Math.round(rnd(R.burst[0], R.burst[1] + 0.99) - 0.49);
      soldierShot(room, s, t, R); A.shotAt = now + R.rateMs;
      if (--A.left <= 0) { A.left = 0; A.restUntil = now + rnd(...R.rest); }
    }
  }
}

const MULT = { head:2.5, torso:1.0, arms:0.65, legs:0.65 };
/* Nearest zone the ray enters, or null. */
function hitZone(o, dir, cx, cz, baseY, st) {
  const s = Math.max(0, Math.min(2, st | 0));
  const reach = k => { const [dy, r] = HITBOX[k][s]; return raySphere(o, dir, cx, baseY + dy, cz, r); };
  /* The head sphere now hugs the model, so a hit on it really is a hit on
     the head and it simply wins. That was not safe when the sphere was r0.30
     and reached down into the chest — back then it had to lose to a nearer
     body entry, or every upper-chest shot became a headshot. */
  const th = reach('head');
  if (th < Infinity) return { t: th, zone: 'head', mult: MULT.head };
  const tb = Math.min(reach('body'), reach('upper'));
  if (tb < Infinity) {
    // A body hit, split by how central it is. The entry point stays the
    // body's, so the impact marker lands where it always did.
    const hd = Math.hypot(dir.x, dir.z);
    const lateral = hd < 1e-6
      ? Math.hypot(o.x - cx, o.z - cz)                       // straight up or down
      : Math.abs((cx - o.x) * (dir.z / hd) - (cz - o.z) * (dir.x / hd));
    const central = lateral <= CORE_R[s];
    return { t: tb, zone: central ? 'torso' : 'arms',
             mult: central ? MULT.torso : MULT.arms };
  }
  const tl = reach('legs');
  if (tl < Infinity) return { t: tl, zone: 'legs', mult: MULT.legs };
  return null;
}
/* Guns are held as an ORDERED list: the first you buy is position 1, the
   second position 2, and the number keys pick by position rather than by
   weapon. Buying past the limit drops the oldest of that category. */

/* Pick n spawns that are far apart and, where the arena allows, out of each
   other's line of sight. Scored rather than rejected outright: with five
   players in one room a perfect no-sightline set may not exist, so we take
   the best of a bounded search instead of looping forever. */
function spreadSpawns(room, n) {
  const chosen = [];
  for (let i = 0; i < n; i++) {
    let best = null, bestScore = -Infinity;
    for (let tries = 0; tries < 120; tries++) {
      const c = randomSpawn(room);
      if (!chosen.length) { best = c; break; }
      let nearest = Infinity, blocked = 0;
      for (const o of chosen) {
        const d = Math.hypot(c.x - o.x, c.z - o.z);
        if (d < nearest) nearest = d;
        if (!lineClear(room, c.x, c.z, o.x, o.z)) blocked++;   // something in the way
      }
      if (nearest < SPAWN_APART) continue;               // never spawn on top of someone
      const hidden = blocked === chosen.length;
      const score = (hidden ? 1000 : 0) + Math.min(nearest, 70);
      if (score > bestScore) { bestScore = score; best = c; }
      if (hidden && nearest > 30) break;                 // good enough
    }
    chosen.push(best || randomSpawn(room));
  }
  return chosen;
}
function respawnAll(room) {
  const players = room.players;
  const spots = spreadSpawns(room, humanCount(room));
  /* a mission run on a map with team spawns (the Power Station): each team
     at its own spawn, side by side, in the order the teams came in */
  const TS = room.mode === 'mission' && room.map.mission && room.map.mission.spawns;
  const teamIx = new Map(), seat = new Map();
  if (TS) for (const p of players.values()) if (!p.boss && p.team && !teamIx.has(p.team)) teamIx.set(p.team, teamIx.size % TS.length);
  let i = 0;
  for (const p of players.values()) {
    if (p.boss) continue;                                   // TxF is never respawned: he rises when the hall locks
    let s = spots[i++] || randomSpawn(room);
    if (TS && p.team) { const S = TS[teamIx.get(p.team)], k = seat.get(p.team) || 0; seat.set(p.team, k + 1);
      const at = S.at[k % S.at.length]; s = { x: at[0], z: at[1] }; p.yaw = S.ry || 0; }
    p.out = null;
    p.x = s.x; p.z = s.z; p.y = 0; p.hp = maxHpOf(p); p.alive = true; p.laserOn = false; p.fly = false;
    p.infMag = TXF.inferno.mag; p.infReloadAt = 0;
    p.tp = (p.tp || 0) + 1;        // force the client to accept this position
    p.burnUntil = 0; p.burnRate = 0; p.inFire = false; mambaClear(p); svClear(p, true);
    p.markedUntil = 0; p.markedBy = null; p.rl = 0; p.st = 0; p.diedAt = 0;
    p.lo = 0; p.vx = 0; p.vz = 0; p.stateAt = 0; p.moveAt = 0;   // a teleport is not travel
    p.fallPeak = undefined; p.lastHitBy = null;                    // nor is it a fall
    if (p.hist) p.hist.length = 0;                  // and nothing to rewind onto
  }
}
function clearField(room) {        // no fire, smoke or arrows carried between rounds
  room.arrows.length = 0; room.smokes.length = 0; room.giddy.length = 0; room.fires.length = 0; room.grenades.length = 0; room.txfMissiles.length = 0; room.airCharges.length = 0; room.collars.length = 0;
  svWallsClear(room);
  /* Robots do not carry between rounds either. A dog cleared away by the
     round ending was not DESTROYED, so its 70s does not start: it is ready
     for the next round. */
  for (const r of room.robots) if (r.kind === 'dog' || r.kind === 'drone') { const o = room.players.get(r.owner);
    if (o) { if (r.kind === 'dog') o.dogReadyAt = 0; else o.droneReadyAt = 0; } }
  room.robots.length = 0;
  for (const p of room.players.values()) if (p.linked) p.linked.clear();
  io.to(room.id).emit('fieldclear');
  io.to(room.id).emit('robots', []);
}
/* Put every player out. The round ending used to leave the field alight: the
   award branch set the phase to 'intermission' without clearing anything, and
   neither scorch() nor burnTick() looks at the phase, so last round's pools
   kept burning right through the 30s buy window — enough to take the round
   WINNER from 100 to 46 while they shopped. */
function douseAll(room) {
  for (const p of room.players.values()) {
    p.burnUntil = 0; p.burnRate = 0; p.burnNext = 0; p.inFire = false; mambaClear(p);
    p.markedUntil = 0; p.markedBy = null;
  }
}
function openBuyWindow(room, now, ms) {    // intermission doubles as the shop
  room.match.phase = 'intermission'; room.match.until = now + ms;
  clearField(room); respawnAll(room); resetDetection(room); resetResupply(room);
  for (const p of room.players.values()) p.potions = 0;
  placePotions(room);                      // visible while you shop, live at the bell
  missionReset(room);
}
function resetEconomy(room) {
  for (const p of room.players.values()) {
    p.wins = 0; p.money = ECON.start; p.guns = []; p.ammo = {}; p.reloadAt = 0;
    if (p.flasks) { p.flasks = 0; io.to(p.id).emit('flasks', { n: 0 }); }   // the run's potions go with its money
    armorOff(p);                                                                // and its armor
  }
}
/* Somebody just made a noise. Anyone close enough whose passive is off
   cooldown picks them out, and their own passive then sleeps for 30s. Called
   from every handler that represents a bang: gunfire, the crossbow and the
   smoke bolt. It is hearing, so it has a range — the arena is 120x120 and
   map-wide detection meant a shot fired in the far corner lit you up. Out of
   earshot nothing happens at all, cooldown included. */
function noiseMade(room, byId, now) {
  const players = room.players;
  const src = players.get(byId); if (!src) return;
  soldiersHear(room, src, now);                      // the Haavk squads come to look (stage 5)
  for (const p of players.values()) {
    if (p.id === byId || !p.alive) continue;
    if (p.agent !== 'aseed') continue;                // hearing is Aseed's passive
    if (p.focusUntil > now && (!p.team || p.team !== src.team) && Math.hypot(p.x - src.x, p.z - src.z) <= FOCUS.hear)
      io.to(p.id).emit('fHeard', { id: byId });       // his G: every shot within 80m shows
    if (now < p.detectReadyAt) continue;             // still recharging
    if (Math.hypot(p.x - src.x, p.z - src.z) > DETECT.range) continue;   // too far to hear
    p.detectUntil = now + DETECT.revealMs;
    p.detectTarget = byId;
    p.detectReadyAt = now + DETECT.cooldownMs;
  }
}
/* Being eliminated moves you to a spawn point rather than leaving your body
   where it fell. You sit the round out there — same place you'd start a round
   or a match from. Bots have no spawn to go to, so they stay put. */
function eliminate(room, e, isPlayer) {
  focusKill(room, e);                                // Aseed's G: a kill resets it and heals
  if (e.hamke) { lootPay(room, e, LOOT.boss); hamkeDown(room, e); return; }    // 哈姆克 beaten in the cistern (绿洲镇 stage 2): knocked out
  if (e.npc) { lootPay(room, e, LOOT.soldier); soldierDown(room, e); return; }  // a Haavk soldier: gone for the run (stage 5)
  if (e.boss) { lootPay(room, e, LOOT.boss); bossDown(room, e); return; }        // TxF beaten (stage 4)
  if (isPlayer) missionDrop(room, e);          // the drive falls where they fell
  e.alive = false; e.hp = 0; e.laserOn = false; e.fly = false; armorOff(e);   // armor goes with you
  e.diedAt = Date.now();        // who went down last decides a mutual kill
  e.burnUntil = 0; e.burnRate = 0; e.inFire = false; mambaClear(e); svClear(e);
  e.markedUntil = 0; e.markedBy = null; e.rl = 0;
  if (isPlayer) { const s = randomSpawn(room); e.x = s.x; e.z = s.z; e.y = 0; e.st = 0;
                  e.tp = (e.tp || 0) + 1; e.moveAt = 0; }
}
/* Aseed's G rewards the kill: whoever last hit the fallen (in the last 10s)
   gets G back at once and +30 HP, over 100 if need be, to FOCUS.overCap. */
function focusKill(room, e) {
  const k = e && e.lastHitBy && room.players.get(e.lastHitBy), now = Date.now();
  if (!k || k === e || !k.alive || k.agent !== 'aseed' || !(k.focusUntil > now)) return;
  if (now - (e.lastHitAt || 0) > 10000) return;
  k.focusReadyAt = now;
  k.hp = Math.min(FOCUS.overCap, k.hp + FOCUS.killHp);
  if (k.hp > maxHpOf(k)) k.focusOver = true;     // taken off again when the 4s end
  io.to(k.id).emit('focus', { ms: k.focusUntil - now, readyIn: 0, kill: 1, hp: k.hp });
}
/* Payloads land where the bolt actually stopped, height included. These used
   to be x/z only, so a bolt that stuck in the top of a crate put its fire on
   the floor underneath. */
/* ...and ALL fire comes straight down (Jack, 2026-12-03): an incendiary that
   bursts on a wall or a ceiling, a bolt in someone mid-jump, falls plumb onto
   the first top under it and only burns once it lands. FIRE_FALL matches the
   client's (effects.js), which draws the fall. */
const FIRE_FALL = { g: 20, minDrop: 0.4 };
function dropFire(room, x, y, z, byId, now, pool) {
  const P = pool || FIRE, from = y || 0, fy = floorUnder(room, x, z, from + 0.1), drop = from - fy;
  const fallMs = drop > FIRE_FALL.minDrop ? Math.sqrt(2 * drop / FIRE_FALL.g) * 1000 : 0;
  room.fires.push({ x, y: fy, z, by: byId, at: now + fallMs, until: now + fallMs + P.ms, r: P.radius, dps: P.dps, lingerDps: P.lingerDps, lingerMs: P.lingerMs });
  io.to(room.id).emit('groundfire', pool ? { x, y: fy, z, from, r: P.radius, ms: P.ms } : { x, y: fy, z, from });
}
function dropSmoke(room, x, y, z, byId, now) {
  room.smokes.push({ x, y, z, by: byId, until: now + SMOKE.ms });
  io.to(room.id).emit('smoke', { x, y, z, by: byId });
}
/* The cash is ONE prize per round, not one each: first player to reach the
   crate takes it and nobody else can that round. Ammo is separate and still
   tops up for everyone, every time they walk in. */
function resetResupply(room) {
  room.match.resupplyBy = null;
  room.match.ammoAt = 0;                  // the ammo is there again next round
  for (const p of room.players.values()) p.inResupply = false;
}
function resetDetection(room) {
  for (const p of room.players.values()) { p.detectReadyAt = 0; p.detectUntil = 0; p.detectTarget = null;
    p.linkUntil = 0; p.linkReadyAt = 0; if (p.teamSeen) p.teamSeen.clear(); }   // Silvars' Linked Sight too
}
function startRound(room, n, resetWins) {
  if (resetWins) resetEconomy(room);
  const match = room.match;
  match.round = n; match.phase = 'live';
  match.roundWinner = null; match.matchWinner = null; match.until = 0;
  clearField(room); respawnAll(room); resetDetection(room); resetResupply(room);
  for (const p of room.players.values()) p.potions = 0;   // falloff is per round
  match.forceWinner = null; missionReset(room);
  /* No placePotions here: openBuyWindow always runs first and has already
     put the set out. Doing it again at the bell MOVED every potion the
     instant the round went live, so the positions clients had been shown
     were stale. */
}

const COLORS = [0x27ff9e, 0x3ad0ff, 0xffd15a, 0xff7ac2, 0xb08bff, 0x8affc1, 0xff9a5a];

/* ======================= The snapshot on the wire ==========================
   The snapshot goes to everyone in the room every tick, so it is the whole
   bandwidth bill. As JSON it spelled out a field name and a decimal number
   for every value — "hp":100 is nine characters to carry one byte, and a
   20-character socket id rode along per player per tick.

   It is two messages now instead of one:

   'meta'     — JSON, sent only when it CHANGES. Socket ids, names, colours,
                money, wins, kills and owned guns. None of that changes at
                20Hz, so none of it belongs in the hot path. It also hands the
                client the slot->id mapping everything below depends on.
   'snapshot' — a packed binary frame, every tick, carrying only what moves.
                Players are identified by a one-byte SLOT, not their id.

   Layout (little-endian). Both sides must agree exactly; the version byte is
   there so a stale client fails loudly instead of misreading every field.

   HEADER  12 bytes
     u8  version              u8  phase index (PHASES below)
     u8  round                u16 endsIn ms
     i8  roundWinner slot     i8  matchWinner slot
     u8  flags: bit0 the round's cash is gone
     u8  ammo cooldown, whole seconds left (0 = ready)
     u8  potions still on the map, one bit each (positions come in 'potions')
     u8  player count         u8  arrow count
   PLAYER  22 bytes each
     u8  slot                 u8  flags: bit0 alive, bit1 burning, bit2 flying (TxF)
     u8  stance               u16 hp
     i16 x*100  i16 y*100  i16 z*100      (centimetres; the arena is +-60m)
     u16 yaw    (0..65535 across a full turn)
     u8  roll   (0..255 across 0..1)
     u8  tp     (low byte; the client only tests it for CHANGE)
     i8  lean   (centimetres out of cover, -60..60)
     i8  markedBy slot        i8  detectTarget slot
     u16 detectUntil ms       u16 detectReady ms
   ARROW   15 bytes each (grenades too)
     u16 id
     i16 x,y,z *100           i16 vx,vy,vz *100
     (players' flags: bit4 SINEVA's chest shield, bit5 his rage, bit6 charging; bolts' bit7 his wall gear)
     u8  flags: bit0 smoke bolt, bit1 grenade, bit2 incendiary, bit3 TxF missile, bit4 信标's stun bomb
   ========================================================================= */
const SNAP_VERSION = 5;          // 2 lean, 3 ammo timer, 4 potions, 5 hp u16 (TxF's 500)
const PHASES = ['waiting', 'intermission', 'live', 'over', 'paused'];
const HEAD_B = 12, PLAYER_B = 22, ARROW_B = 15;
const i16 = v => Math.max(-32768, Math.min(32767, Math.round(v * 100)));
const u16 = v => Math.max(0, Math.min(65535, Math.round(v)));

function freeSlot(room) {
  const used = new Set([...room.players.values()].map(p => p.slot));
  for (let i = 0; ; i++) if (!used.has(i)) return i;
}
/* Everything that does NOT change every tick. Emitted only when it differs
   from last time — in practice on a join, a buy, a kill or a round ending. */
function metaOf(room) {
  return { players: [...room.players.values()].map(p => ({
    slot: p.slot, id: p.id, name: p.name, color: p.color, agent: p.agent,
    money: p.money, wins: p.wins || 0, kills: p.kills, guns: p.guns, team: p.team || null })) };
}
function sendMeta(room, force) {
  const meta = metaOf(room);
  const sig = JSON.stringify(meta);
  if (!force && sig === room.metaSig) return;
  room.metaSig = sig;
  io.to(room.id).emit('meta', meta);
}
function encodeSnapshot(room, now) {
  // grenades ride in the arrow section with flag bit1 - no layout change
  const ps = [...room.players.values()], as = room.arrows.concat(room.grenades, room.txfMissiles);
  const slotOf = id => { const p = room.players.get(id); return p ? p.slot : -1; };
  const buf = Buffer.allocUnsafe(HEAD_B + ps.length*PLAYER_B + as.length*ARROW_B);
  const m = room.match;
  let o = 0;
  buf.writeUInt8(SNAP_VERSION, o++);
  buf.writeUInt8(Math.max(0, PHASES.indexOf(m.phase)), o++);
  buf.writeUInt8(Math.min(255, m.round), o++);
  buf.writeUInt16LE(u16(m.until ? Math.max(0, m.until - now) : 0), o); o += 2;
  buf.writeInt8(m.roundWinner ? slotOf(m.roundWinner) : -1, o++);
  buf.writeInt8(m.matchWinner ? slotOf(m.matchWinner) : -1, o++);
  buf.writeUInt8(m.resupplyBy ? 1 : 0, o++);
  buf.writeUInt8(Math.max(0, Math.min(255, Math.ceil(((m.ammoAt || 0) - now) / 1000))), o++);
  buf.writeUInt8(potionMask(room), o++);
  buf.writeUInt8(ps.length, o++);
  buf.writeUInt8(as.length, o++);
  for (const p of ps) {
    buf.writeUInt8(p.slot, o++);
    buf.writeUInt8((p.alive ? 1 : 0) | (p.burnUntil > now ? 2 : 0) | (p.fly ? 4 : 0) | (p.gCloakUntil > now ? 8 : 0) | (p.svSh > 0 ? 16 : 0) | (p.svRageUntil > now ? 32 : 0) | (p.svCh ? 64 : 0), o++);   // bit3: 信标 unseen
    buf.writeUInt8(p.st || 0, o++);
    buf.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(p.hp))), o); o += 2;
    buf.writeInt16LE(i16(p.x), o); o += 2;
    buf.writeInt16LE(i16(p.y || 0), o); o += 2;
    buf.writeInt16LE(i16(p.z), o); o += 2;
    let yaw = (p.yaw || 0) % (Math.PI*2); if (yaw < 0) yaw += Math.PI*2;
    buf.writeUInt16LE(u16(yaw / (Math.PI*2) * 65535), o); o += 2;
    buf.writeUInt8(Math.round(Math.max(0, Math.min(1, p.rl || 0)) * 255), o++);
    buf.writeUInt8((p.tp || 0) & 0xff, o++);
    buf.writeInt8(Math.max(-60, Math.min(60, Math.round((p.lo || 0) * 100))), o++);
    buf.writeInt8((p.markedUntil > now && p.markedBy) ? slotOf(p.markedBy) : -1, o++);
    buf.writeInt8(p.detectTarget ? slotOf(p.detectTarget) : -1, o++);
    buf.writeUInt16LE(u16(Math.max(0, p.detectUntil - now)), o); o += 2;
    buf.writeUInt16LE(u16(Math.max(0, p.detectReadyAt - now)), o); o += 2;
  }
  for (const a of as) {
    buf.writeUInt16LE(a.id & 0xffff, o); o += 2;
    buf.writeInt16LE(i16(a.x), o); o += 2;
    buf.writeInt16LE(i16(a.y), o); o += 2;
    buf.writeInt16LE(i16(a.z), o); o += 2;
    buf.writeInt16LE(i16(a.vx), o); o += 2;
    buf.writeInt16LE(i16(a.vy), o); o += 2;
    buf.writeInt16LE(i16(a.vz), o); o += 2;
    buf.writeUInt8((a.smoke ? 1 : 0) | (a.grenade ? 2 : 0) | (a.incen ? 4 : 0) | (a.tm ? 8 : 0) | (a.stun ? 16 : 0) | (a.giddy ? 32 : 0) | (a.plain ? 64 : 0) | (a.wallGear ? 128 : 0), o++);
  }
  return buf;
}

/* ------------------------------ Networking -------------------------------- */
/* ------------------------------- Parties ---------------------------------
   THE MULTIPLAYER LOBBY (Jack, 2026-12-03; PLAN-multiplayer-lobby.md). A
   party is you and one friend, in the lobby, before any room: its own
   socket.io namespace, `/party`, so a party socket is never a player and the
   room code above never sees it.
   - Everyone who opens the lobby gets a party of their own, with a code.
     A friend joins it by that code (or a ?party= link); two is the cap.
   - QUICK PLAY: each member presses READY; when all are ready the party
     SEARCHES: every second it looks for a room with people in it and seats
     for the whole party, and after PARTY.searchMs with none it opens a new
     room. Then everyone is told the room (`pgo`) and connects to it as
     usual (auth.room), so the room code is untouched.
   - Create room / join a room / pick one from the list: the party goes too
     (`pgoto`).
   - A member leaving puts the other back to solo; the code keeps working. */
const PARTY = { max: 2, searchMs: 15000, tickMs: 1000 };
const parties = new Map();            // code -> { code, members: Map(sid -> m), searching, since, timer }
function newPartyCode() {
  for (let tries = 0; tries < 500; tries++) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_LETTERS[Math.floor(Math.random()*CODE_LETTERS.length)];
    if (!parties.has(c) && !rooms.has(c)) return c;
  }
  return null;
}
const pio = io.of('/party');
function partyView(p) {
  const lead = p.members.keys().next().value;          // the first member is the leader: they set mode and map (Jack, 2026-12-03)
  return { code: p.code, max: PARTY.max, searching: !!p.searching, since: p.since || 0, now: Date.now(), leader: lead, mode: p.mode || 'duel', map: p.map || DEFAULT_MAP_ID,
           members: [...p.members.values()].map(m => ({ id: m.sid, name: m.name, agent: m.agent, ready: !!m.ready })) };
}
function partySend(p) { pio.to('p:' + p.code).emit('party', partyView(p)); }
function partyStop(p) { if (p.timer) clearInterval(p.timer); p.timer = null; p.searching = false; p.since = 0; }
function partyGo(p, roomId) {
  partyStop(p);
  for (const m of p.members.values()) m.ready = false;
  pio.to('p:' + p.code).emit('pgo', { room: roomId });
  partySend(p);
}
/* A room for the whole party: people in it, and a seat for everyone. */
function partyRoom(p) {
  const n = p.members.size;
  let best = null;
  for (const r of rooms.values())
    if (humanCount(r) && seatsFor(r, n) && r.mode === modeOf(p.mode) && r.map.id === (p.map || DEFAULT_MAP_ID) && (!best || r.players.size > best.players.size)) best = r;   // on the map the leader picked
  return best;
}
function partySearch(p) {
  partyStop(p);
  p.searching = true; p.since = Date.now();
  const look = () => {
    if (!parties.has(p.code) || !p.searching) return partyStop(p);
    const r = partyRoom(p);
    if (r) return partyGo(p, r.id);
    if (Date.now() - p.since >= PARTY.searchMs) {          // nobody playing: open a room and wait in it
      if (rooms.size >= MAX_ROOMS) { partyStop(p); pio.to('p:' + p.code).emit('perr', { msg: 'The server is full, try again shortly.' }); return partySend(p); }
      const code = newRoomCode(); if (!code) return;
      rooms.set(code, makeRoom(code, 60000, mapById(p.map || DEFAULT_MAP_ID).id, p.mode));
      console.log(`[*] party ${p.code}: no open room, made ${code}`);
      return partyGo(p, code);
    }
  };
  p.timer = setInterval(look, PARTY.tickMs);
  partySend(p);
  look();
}
pio.on('connection', (s) => {
  let party = null;
  const me = { sid: s.id, name: 'Player', agent: 'aseed', ready: false };
  const clean = (v, n) => String(v || '').replace(/[^\w一-鿿 \-]/g, '').slice(0, n);
  const leave = () => {
    if (!party) return;
    const p = party; party = null;
    p.members.delete(s.id); s.leave('p:' + p.code);
    if (!p.members.size) { partyStop(p); parties.delete(p.code); return; }
    partyStop(p); for (const m of p.members.values()) m.ready = false;   // back to solo: nobody is left half-ready
    partySend(p);
  };
  const enter = (p) => { party = p; me.ready = false; p.members.set(s.id, me); s.join('p:' + p.code); partySend(p); };
  const own = () => { const code = newPartyCode(); if (!code) return; const p = { code, members: new Map(), searching: false, mode: 'duel', map: me.map || DEFAULT_MAP_ID };
    parties.set(code, p); enter(p); };
  s.on('hello', (d) => {
    me.name = clean(d && d.name, 16) || 'Player'; me.agent = clean(d && d.agent, 12) || 'aseed';
    if (d && d.map && MAPS[d.map]) me.map = d.map;
    const want = d && String(d.join || '').toUpperCase();
    const p = want && parties.get(want);
    if (p && p.members.size < PARTY.max && !p.searching) enter(p);
    else { if (want) s.emit('perr', { msg: p ? 'That party is full.' : 'No party "' + want + '".' }); own(); }
  });
  s.on('pinfo', (d) => { me.name = clean(d && d.name, 16) || me.name; me.agent = clean(d && d.agent, 12) || me.agent; if (party) partySend(party); });
  s.on('pjoin', (code) => {
    const p = parties.get(String(code || '').toUpperCase());
    if (!p) return s.emit('perr', { msg: 'No party "' + String(code || '').toUpperCase() + '".' });
    if (p === party) return;
    if (p.members.size >= PARTY.max) return s.emit('perr', { msg: 'That party is full.' });
    if (p.searching) return s.emit('perr', { msg: 'That party is already searching.' });
    leave(); enter(p);
  });
  s.on('pleave', () => { leave(); own(); });
  /* the leader sets the mode and the map; the friend sees them */
  s.on('psettings', (d) => {
    if (!party || party.searching || party.members.keys().next().value !== s.id) return;
    if (d && d.map && MAPS[d.map]) party.map = d.map;
    if (d && MODES.includes(d.mode)) party.mode = d.mode;
    partySend(party);
  });
  s.on('pready', (on) => {
    if (!party || party.searching) return;
    me.ready = !!on;
    if ([...party.members.values()].every(m => m.ready)) partySearch(party);
    else partySend(party);
  });
  s.on('pcancel', () => {
    if (!party) return;
    partyStop(party); for (const m of party.members.values()) m.ready = false;
    partySend(party);
  });
  /* the party goes to a room someone picked: created, typed or chosen from the list */
  s.on('pgoto', (code) => {
    if (!party) return;
    const id = String(code || '');
    const r = rooms.get(id);
    if (!r) return s.emit('perr', { msg: 'No room "' + id + '".' });
    if (!seatsFor(r, party.members.size)) return s.emit('perr', { msg: 'Room ' + id + ' has no seats for your party.' });
    partyGo(party, id);
  });
  s.on('disconnect', leave);
});

/* Actions a player SHOCKED by an Air Charge (thrown into a wall) cannot take
   for that second: every shot, swing and ability. Movement is held in vetMove. */
const SHOCK_BLOCK = new Set(['fire', 'melee', 'meleeCharge', 'arrow', 'smokebolt', 'aircharge', 'arcburst', 'arcslash', 'barrage', 'dmcar', 'dmpulse',
  'dmstrike', 'dog', 'drone', 'focus', 'incen', 'inferno', 'laser', 'missile', 'mg', 'pulse', 'sensor', 'txfmsl', 'zone', 'medkit', 'drink', 'tele', 'mboom',
  'bhook', 'bstun', 'bplant', 'brecall', 'mboost', 'msmoke', 'mdart', 'minject', 'wcollar', 'wrage', 'wlight', 'gsmoke', 'gcloak', 'gspike', 'gflare', 'gmine', 'gtank', 'gdrive',
  'sshield', 'swall', 'scharge', 'sbash', 'srage', 'sstrike']);
/* Dazed by 信标's stun bomb: no abilities (the gun still fires, with a
   shaky aim the client draws; sprint and jump are the client's to refuse). */
const DAZE_BLOCK = new Set([...SHOCK_BLOCK].filter(k => !['fire', 'melee', 'meleeCharge', 'medkit', 'drink', 'mboom'].includes(k)));
/* 信标 (2026-12-25): what gives him away while he is unseen (every shot, throw
   and ability; not a medkit, a drink or going unseen itself), and what a
   player pulling spikes out has no hand free for. */
const REVEALS = new Set([...SHOCK_BLOCK].filter(k => !['medkit', 'drink', 'gcloak'].includes(k)));
const PLUCK_BLOCK = new Set([...SHOCK_BLOCK].filter(k => !['medkit', 'drink'].includes(k)));
io.on('connection', (socket) => {
  /* Pick a room first: everything below reads its state through these three
     locals, so the handlers stay room-scoped without threading it through by
     hand. A code joins friends; without one you get the first room with
     space, so the room is only ever "full" when you asked for that one. */
  const auth = socket.handshake.auth || {};
  const code = auth.room || null, tok = auth.tok || null;
  const room = roomFor(code, tok, auth.mode, auth.map);
  if (room === 'nosuch') {
    socket.emit('nosuchroom', { code });
    console.log(`[!] refused: no room "${code}"`);
    setTimeout(() => socket.disconnect(true), 150);
    return;
  }
  if (!room) {
    const full = code && rooms.get(code), cap = full ? capOf(full) : MATCH.maxPlayers;
    socket.emit('full', { max: cap, code });
    console.log(`[!] refused: room "${code}" is full (${cap}/${cap})`);
    setTimeout(() => socket.disconnect(true), 150);   // let the message land first
    return;
  }
  socket.join(room.id);
  const players = room.players, match = room.match, parked = room.parked;
  socket.use((packet, next) => {                   // shocked: the actions wait (SHOCK_BLOCK)
    const p = players.get(socket.id);
    if (p && p.shockUntil > Date.now() && SHOCK_BLOCK.has(packet[0])) return;
    if (p && p.dazeUntil > Date.now() && DAZE_BLOCK.has(packet[0])) return;   // 信标's stun bomb
    if (p && p.empUntil > Date.now() && DAZE_BLOCK.has(packet[0])) return;    // 加尼耶's EMP mine
    if (p && p.gPluckAt && PLUCK_BLOCK.has(packet[0])) return;                // both hands on the spikes
    if (p && p.gCloakUntil > Date.now() && REVEALS.has(packet[0])) { ghostShow(p, Date.now()); sendGhost(p, Date.now()); }
    next();
  });
  const s = randomSpawn(room);
  /* Did this browser leave an unfinished match behind a moment ago? Give it
     back rather than starting them at nothing — a reload mid-match should not
     cost you the rounds you already won. */
  const saved = tok ? parked.get(tok) : null;
  if (saved && Date.now() - saved.at > MATCH.rejoinMs) { parked.delete(tok); }
  const back = (saved && Date.now() - saved.at <= MATCH.rejoinMs) ? saved : null;
  if (back) parked.delete(tok);
  /* TxF only with the code, and only one per room: anyone else asking for
     it is given Aseed and told why. */
  let agentId = agentOf(auth.agent), txfNo = null;
  if (agentId === 'txf') {
    if (!ROBOTS.txfCodeOk(auth.txf)) txfNo = 'code';
    else if ([...players.values()].some(q => q.agent === 'txf')) txfNo = 'taken';
    if (txfNo) agentId = 'aseed';
  }
  const player = {
    id: socket.id, tok, x: s.x, z: s.z, y: 0, yaw: 0, pitch: 0, st: 0,
    /* Joining mid-round used to drop you into it alive at full health, so a
       latecomer could win a round they were not in at the start — and, with
       three or more in the room, reloading the page was a free heal. Sit the
       round out instead; respawnAll() brings you in at the next one. */
    hp: agentId === 'txf' ? TXF.hp : 100, alive: match.phase !== 'live', kills: 0, deaths: 0, wins: back ? back.wins : 0, tp: 0,
    agent: agentId,                    // locked for this connection
    teleShots: [], pulseReadyAt: 0, laserOn: false, heat: 0, overheatUntil: 0, fly: false,   // TxF
    mslShots: [], mgHeat: 0, mgAt: 0, mgHotUntil: 0,                                        // TxF's own weapons
    infMag: TXF.inferno.mag, infAt: 0, infReloadAt: 0, arcAt: 0, arcBurstAt: 0,
    gshots: [], acShots: [], zoneUntil: 0, zoneReadyAt: 0,   // acShots: Blast's Air Charge, a send time per charge out
    sensorShots: [], droneReadyAt: 0, dogReadyAt: 0, linked: new Map(),   // Silvars
    ishots: [], barrageReadyAt: 0, missileReadyAt: 0,                    // Salvo
    carShots: [], strikeReadyAt: 0, strikeUntil: 0, strikeLeft: 0, strikeSeen: new Set(), dangerAt: 0, ads: false,   // 德穆兰
    hookShots: [], stunShots: [], bRecallAt: 0, bPlantAt: 0, dazeUntil: 0,   // 信标
    svSh: 0, svPressUntil: 0, svShAt: 0, svShots: [], svCh: null, svBashAt: 0, svRageUntil: 0, svRageAt: 0, svHitAt: 0,   // SINEVA
    gSmokes: [], gSpikes: [], gCloakUntil: 0, gCloakAt: 0, gSpike: null, gPluckAt: 0,   // 信标; the last two are on whoever he spiked
    gFlares: [], gMines: [], tankReadyAt: 0, empUntil: 0,          // 加尼耶
    mSmokes: [], mDarts: { heal: [], poison: [] }, mDartAt: 0, mBoosts: [],   // 曼巴: a send time per charge out
    wCollarAt: 0, wRageUntil: 0, wRageAt: 0, wLightUntil: 0, wLightAt: 0, wLightOn: false, wBurnAt: 0, wBeamAt: 0,   // 典狱长: ...At is when each is ready again
    teamSeen: new Map(), linkUntil: 0, linkReadyAt: 0,
    money: back ? back.money : ECON.start,
    guns: back ? back.guns : [],       // owned WEAPONS slots, in purchase order
    detectReadyAt: 0, detectUntil: 0, detectTarget: null,
    color: COLORS[players.size % COLORS.length],
    name: 'Player-' + socket.id.slice(0, 4),
  };
  if (back) player.name = back.name;
  if (agentId === 'txf') player.name = 'TxF';
  /* MISSION: the party you came with (its code) and your team */
  player.party = String(auth.party || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || null;
  if (room.mode === 'mission') player.team = teamFor(room, player.party);
  if (room.mode === 'mission' && !player.team) {                 // three teams already, and no seat on one
    socket.emit('full', { max: capOf(room), code: room.id });
    setTimeout(() => socket.disconnect(true), 150);
    return;
  }
  player.slot = freeSlot(room);        // one byte stands in for the socket id
  players.set(socket.id, player);
  /* Everything that never changes goes out ONCE, here, instead of riding in
     every snapshot 30 times a second. */
  socket.emit('welcome', { id: socket.id, spawn: s, color: player.color,
    arena: room.arena, map: room.map.id, mapName: room.map.name,
    room: room.id, mode: room.mode, team: player.team || null,
    prices: PRICES, mainSlots: MAIN_SLOTS, sideSlots: SIDE_SLOTS,
    resupply: { x: room.resupply.x, z: room.resupply.z,
                radius: RESUPPLY.radius, cash: RESUPPLY.cash },
    maxMain: MAX_MAIN, maxSide: MAX_SIDE, maxPlayers: capOf(room),
    winsNeeded: MATCH.winsNeeded });
  sendMeta(room, true);                // the roster, before any frame refers to it
  if (txfNo) socket.emit('txfno', { why: txfNo });
  if (agentId === 'txf') { socket.to(room.id).emit('txfjoin', {}); sendTxfTimers(player, Date.now()); }
  if (room.walls.length) socket.emit('swalls', svWallList(room));
  if (room.mission) socket.emit('mission', missionState(room));
  if (room.hdoors && room.hdoors.length) socket.emit('hdoors', hdoorsState(room));
  if (room.potions) socket.emit('potions',
    { at: room.potions.map(p => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })) });
  if (back) console.log(`[~] ${player.name} rejoined with ${player.wins} round win(s)`);
  console.log(`[+] ${player.name} joined ${room.id} (${humanCount(room)}/${capOf(room)}${player.team ? ', team ' + player.team : ''}, ${rooms.size} room(s))`);

  /* Our own round-trip measurement. socket.io has a heartbeat but does not
     hand us the number, and lag compensation is only as good as this. */
  socket.on('pong2', t => {
    const rtt = Date.now() - t;
    if (rtt < 0 || rtt > 2000) return;
    /* The MINIMUM of recent samples, not an average. Latency has a floor —
       the real network time — and everything else only ever ADDS to it. A
       backgrounded browser tab is the worst offender: Chrome throttles its
       timers, so the reply can come back a second late and an averaged RTT
       would climb to something absurd. Lag compensation rewinds by that
       number, so an inflated one rewinds every target metres into the past
       and the shooter stops hitting anything. Playing in two tabs did
       exactly this. */
    (player.rttSamples || (player.rttSamples = [])).push(rtt);
    if (player.rttSamples.length > 8) player.rttSamples.shift();
    player.rtt = Math.min(...player.rttSamples);
  });

  // Client owns its movement; it streams position/orientation here.
  socket.on('state', (d) => {
    const p = players.get(socket.id); if (!p) return;
    /* Your name is not part of being alive. The whole packet used to be
       dropped while you were down, so anyone sitting a round out — eliminated,
       or joining midway — stayed "Player-a1b2" on the scoreboard until they
       next respawned. */
    /* The secret code must never become anyone's name, and TxF is always TxF. */
    if (typeof d.name === 'string') p.name = (p.agent === 'txf' || ROBOTS.txfCodeOk(d.name)) ? 'TxF' : d.name.slice(0, 16);
    if (p.agent === 'txf' && typeof d.fly === 'number') p.fly = !!d.fly;
    if (!p.alive) return;
    /* Ignore position until the client has acknowledged the last forced move.
       Packets already in flight carry the OLD position and would otherwise
       overwrite the spawn we just put them at — which is how a player parked
       on the resupply circle during prep still collected the cash a moment
       after the round started and teleported them away. */
    const settled = (d.tp === undefined) || (d.tp === p.tp);
    if (settled) {
      /* Velocity between packets. Positions arrive every ~33ms, so by the
         time a shot is tested the newest one is already up to a frame old —
         at a sprint that is a third of a metre. The client covers the same
         gap by extrapolating; this lets the server do the same, so the two
         agree about where someone is RIGHT NOW. */
      const at = Date.now(), gap = (at - (p.stateAt || 0)) / 1000;
      if (p.stateAt && gap > 0.005 && gap < 0.5 && typeof d.x === 'number') {
        const vx = (d.x - p.x) / gap, vz = (d.z - p.z) / gap;
        /* Anything faster than a dodge roll is not travel, it is a jump: a
           respawn, a forced move, or a packet arriving late after a stall.
           Trusting it would fling the hitbox tens of metres on the next
           extrapolated shot, so treat it as a standing start instead. */
        p.vx = Math.hypot(vx, vz) > 30 ? 0 : vx;
        p.vz = Math.hypot(vx, vz) > 30 ? 0 : vz;
      } else if (!p.stateAt) { p.vx = 0; p.vz = 0; }
      p.stateAt = at;
      /* What they claim, checked before it is believed. vetMove does the
         height and the geometry too, so x/y/z all come back from it. */
      if (typeof d.x === 'number' && typeof d.z === 'number') {
        const v = vetMove(room, p, d.x, typeof d.y === 'number' ? d.y : (p.y || 0), d.z, at);
        p.x = v.x; p.y = v.y; p.z = v.z;
        trackFall(room, p, d.fl | 0, at);
      }
    }
    if (typeof d.yaw === 'number') p.yaw = d.yaw;
    if (typeof d.pitch === 'number') p.pitch = d.pitch;
    p.ads = !!d.ad;                                   // aiming down sights: 德穆兰's danger sense reads it
    if (typeof d.st === 'number') p.st = Math.max(0, Math.min(2, d.st|0));   // 0 stand 1 crouch 2 prone
    // roll progress 0..1, relayed so everyone sees the same somersault
    if (typeof d.rl === 'number') p.rl = Math.max(0, Math.min(1, d.rl));
    // How far they are leaning out of cover; the client has already clamped
    // it against walls, we only guard the range.
    if (typeof d.lo === 'number') p.lo = Math.max(-0.6, Math.min(0.6, d.lo));
  });

  // Authoritative hit detection when a player fires.
  socket.on('fire', (d) => {
    if (match.phase !== 'live') return;      // only during a live round
    const p = players.get(socket.id); if (!p || !p.alive) return;
    /* Which gun — and nothing else about it — comes from the client. They
       must actually own it: p.guns is server-side, set by the buy handler. */
    const slot = d && (d.w | 0);
    const gun = GUNS[slot];
    if (!gun || !p.guns.includes(slot) || p.agent === 'txf') return;      // not a gun, or not theirs
    if (svBusy(p, Date.now())) return;                    // SINEVA punching his button, or both hands on the shield

    /* Rate limit. A trigger pull may send up to gun.pellets packets; the next
       pull cannot start until fireRate has passed. */
    const nowMs = Date.now();
    if (p.volleySlot !== slot || nowMs - (p.volleyAt || 0) >= gun.fireRate * RATE_SLACK / wardenOut(p)) {
      p.volleyAt = nowMs; p.volleySlot = slot; p.volleyShots = 0;
    }
    if (++p.volleyShots > gun.pellets) return;       // firing faster than the gun can

    /* One trigger pull costs one round, however many pellets it throws. */
    settleReload(p, nowMs);
    const clip = ammoOf(p, slot);
    if (p.volleyShots === 1) {
      if (p.reloadAt || clip.mag <= 0) { sendAmmo(p, slot); return; }   // empty, or mid-reload
      clip.mag--;
      sendAmmo(p, slot);
    }

    noiseMade(room, p.id, Date.now());       // a bang: anyone listening picks it up
    const o = { x: d.ox, y: d.oy, z: d.oz };
    const dir = normalize(d.dx, d.dy, d.dz);
    const range = gun.range, dmg = gun.dmg;
    // broadcast a tracer so others see the shot
    /* `w` is the gun and `f` marks the first packet of a trigger pull, so the
       listener plays the right report once — a shotgun sends eight of these
       per shot, one per pellet, and eight overlapping blasts is just noise. */
    socket.to(room.id).emit('shot', { ox:o.x, oy:o.y, oz:o.z, dx:dir.x, dy:dir.y, dz:dir.z, len: range,
                                     w: slot, f: p.volleyShots === 1 ? 1 : 0 });

    // nearest wall blocks the bullet — in 3D, so shots pass over low cover
    let wall = Infinity;
    for (const r of room.rayBoxes) {
      const h = rayBoxHit(o, dir, r);
      if (h && h.t < wall) wall = h.t;
    }

    let best = { t: Math.min(wall, range), target: null, head: false, zone: null, mult: 1 };
    // baseY lets us model targets standing on crates (players send their feet height)
    const consider = (cx, cz, baseY, st, hitApply) => {
      const z = hitZone(o, dir, cx, cz, baseY, st);
      if (z && z.t < best.t)
        best = { t: z.t, target: hitApply, head: z.zone === 'head', zone: z.zone, mult: z.mult };
    };
    const when = Date.now() - rewindFor(p);
    for (const other of players.values()) {
      if (!other.alive || other.id === p.id || mates(room, p, other)) continue;   // a teammate's body does not take your shot
      const h = stateAt(other, when);          // where the shooter SAW them
      consider(h.x, h.z, h.y, h.st, { kind:'player', ref:other });
    }

    /* Silvars' robots stop a round too: someone else's sensor, drone or dog
       in the line of fire takes it if it is nearer than any player. */
    const rHit = robotOnRay(room, p.id, o, dir, best.t);
    if (rHit) { shootRobot(room, rHit.r, dmg, p, o.x + dir.x*rHit.t, o.y + dir.y*rHit.t, o.z + dir.z*rHit.t); return; }
    if (best.target) {
      const dealt = dmg * best.mult;
      const tgt = best.target.ref;
      tgt.hp -= soak(tgt, svFront(room, tgt, dealt, p), false, p); hitBy(tgt, p.id); wardenGrip(p, tgt, nowMs);
      /* `by` says whose hit this was. The event goes to the whole room, and
         the client used to flash a hit marker on EVERY one of them — so you
         got a marker for other people's fights, and for being shot yourself.
         `hurt` goes to the victim alone and carries where it came from, which
         is what turns "the screen went red" into "from over there". */
      io.to(room.id).emit('impact', { x: o.x + dir.x*best.t, y: o.y + dir.y*best.t, z: o.z + dir.z*best.t,
                          head: best.head, zone: best.zone, by: p.id });
      if (best.target.kind === 'player') io.to(tgt.id).emit('hurt', { x: p.x, z: p.z });
      if (tgt.hp <= 0 && tgt.alive) {
        eliminate(room, tgt, best.target.kind === 'player');
        p.kills++;
        if (best.target.kind === 'player') tgt.deaths++;   // eliminated for this round
        io.to(room.id).emit('kill', { by: p.name, byId: p.id, victim: best.target.kind === 'bot' ? 'a bot' : tgt.name, head: best.head });
      }
    } else svWallShot(room, p, o, dir, best.t, dmg);        // SINEVA's wall took it
  });

  // ---- Smoke bolt: same flight as an arrow, leaves a tagging cloud ----
  socket.on('smokebolt', (d) => {
    if (match.phase !== 'live') return;      // only during a live round
    const p = players.get(socket.id); if (!p || !p.alive || p.agent !== 'aseed') return;
    noiseMade(room, p.id, Date.now());       // a bang: anyone listening picks it up
    const now = Date.now();
    p.smokeShots = (p.smokeShots || []).filter(t => now - t < SMOKE.cooldownMs);
    if (p.smokeShots.length >= SMOKE.charges) return;
    p.smokeShots.push(now);
    const dir = normalize(d.dx, d.dy, d.dz);
    room.arrows.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, smoke: true,
      x: d.ox, y: d.oy, z: d.oz,
      vx: dir.x*SMOKE.speed, vy: dir.y*SMOKE.speed, vz: dir.z*SMOKE.speed,
      bounces: d.ric ? 1 : 0, life: 5 });     // smoke banks off a wall too
  });

  /* ---- Buy a gun. One main and one side, never mid-round, money checked
     here so a patched client cannot hand itself a sniper. ---- */
  socket.on('buy', (d) => {
    const p = players.get(socket.id); if (!p || p.agent === 'txf') return;   // TxF carries his own weapons only
    /* a mission room on a map with weapon stations buys only at one, live or
       not (Jack, 2026-12-04); everywhere else the shop shuts during a round */
    if (shopStations(room)) { if (!p.alive || match.phase === 'over' || !shopNear(room, p)) return; }
    else if (match.phase === 'live') return;
    const slot = d && d.slot | 0;
    if (!(slot >= 0 && slot < PRICES.length)) return;
    if (p.guns.includes(slot)) return;               // already carrying that one
    // Nobody is here yet, so the range is a sandbox: try anything, free.
    const sandbox = (match.phase === 'waiting');
    const price = sandbox ? 0 : PRICES[slot];
    if (p.money < price) return;
    const isMain = MAIN_SLOTS.includes(slot);
    const held = p.guns.filter(g => MAIN_SLOTS.includes(g) === isMain);
    const cap = isMain ? MAX_MAIN : MAX_SIDE;
    while (held.length >= cap) {                     // drop the oldest of its kind
      const drop = held.shift();
      p.guns.splice(p.guns.indexOf(drop), 1);
    }
    p.money -= price;
    p.guns.push(slot);                               // newest goes on the end
    fillAmmo(p, slot);                               // you paid for it, it comes loaded
    const bag = ammoOf(p, slot);
    socket.emit('bought', { slot, money: p.money, guns: p.guns.slice(),
                            mag: bag.mag, reserve: bag.reserve });
  });

  /* armor plates: one a click, $50 (25 x $2), 4 carried at most. Sold where
     guns are: the duel shop between rounds, a mission room's weapon stations. */
  socket.on('buyArmor', () => {
    const p = players.get(socket.id); if (!p || p.agent === 'txf') return;
    if (shopStations(room)) { if (!p.alive || match.phase === 'over' || !shopNear(room, p)) return; }
    else if (match.phase === 'live') return;
    if ((p.plates || 0) >= ARMOR.carry) return;
    const price = match.phase === 'waiting' ? 0 : ARMOR.step * ARMOR.perPoint;
    if (p.money < price) return;
    p.money -= price; p.plates = (p.plates || 0) + 1;
    socket.emit('armor', { a: Math.round(p.armor || 0), n: p.plates, money: p.money, bought: 1 });
  });
  /* F: put a plate on. It takes ARMOR.putMs; dying first loses it (armorOff clears plateAt). */
  socket.on('plate', () => {
    const p = players.get(socket.id); if (!p || !p.alive || p.agent === 'txf' || !(p.plates > 0) || p.plateAt) return;
    if ((p.armor || 0) >= ARMOR.max) return;
    const at = p.plateAt = Date.now();
    setTimeout(() => {
      if (p.plateAt !== at || !p.alive || !(p.plates > 0)) return;
      p.plateAt = 0; p.plates--; p.armor = Math.min(ARMOR.max, (p.armor || 0) + ARMOR.step);
      io.to(p.id).emit('armor', { a: Math.round(p.armor), n: p.plates, on: 1 });
    }, ARMOR.putMs);
  });

  /* the health potion: buy one at a weapon station, drink it with B */
  socket.on('buyFlask', () => {
    const p = players.get(socket.id); if (!p || p.agent === 'txf') return;
    if (!shopStations(room) || !p.alive || match.phase === 'over' || !shopNear(room, p)) return;
    const price = match.phase === 'waiting' ? 0 : FLASK.price;
    if ((p.flasks || 0) >= FLASK.max || p.money < price) return;
    p.money -= price; p.flasks = (p.flasks || 0) + 1;
    socket.emit('flasks', { n: p.flasks, money: p.money });
  });
  socket.on('drink', () => {
    const p = players.get(socket.id); if (!p || !p.alive || !p.flasks || match.phase !== 'live') return;
    const now = Date.now(), max = maxHpOf(p);
    if (p.hp >= max || now < (p.drinkAt || 0)) return;
    p.drinkAt = now + FLASK.gapMs; p.flasks--;
    const heal = Math.min(FLASK.heal, max - p.hp); p.hp += heal;
    socket.emit('flasks', { n: p.flasks, money: p.money, heal, hp: p.hp });
  });

  // ---- Blade: the charged cut starts here; 'melee' with heavy ends it ----
  socket.on('meleeCharge', (d) => {
    const p = players.get(socket.id); if (!p || !p.alive) return;
    p.chargeAt = (d && d.off) ? 0 : Date.now();
  });
  // ---- Blade: five-hit melee combo, validated server-side ----
  socket.on('melee', (d) => {
    { const q = players.get(socket.id); if (q && q.agent === 'txf') return; }   // TxF has no blade
    if (match.phase !== 'live') return;      // only during a live round
    const p = players.get(socket.id); if (!p || !p.alive) return;
    const now = Date.now();
    if (now - (p.lastMelee || 0) < MELEE.rateMs) return;      // rate limit
    if (svBusy(p, now)) return;
    p.lastMelee = now;
    if (now > (p.comboUntil || 0)) p.comboStep = 0;           // chain timed out
    /* a charged cut: how hard is how long the SERVER saw it held */
    let heavyDmg = 0, reach = MELEE.reach;
    if (d && d.heavy){
      const H = MELEE.heavy, held = now - (p.chargeAt || 0);
      p.chargeAt = 0;
      if (held + H.slack < H.minMs || held > H.maxHoldMs) return;          // no charge it could be
      const k = Math.min(1, Math.max(0, (held - H.minMs) / (H.fullMs - H.minMs)));
      const v = Math.min(H.speedTo, Math.hypot(p.vx || 0, p.vz || 0));
      const sMul = 1 + H.speedGain * Math.max(0, (v - H.speedFrom) / (H.speedTo - H.speedFrom));
      heavyDmg = Math.round((H.min + (H.max - H.min) * k) * sMul); reach += H.reachAdd * k;
      p.comboStep = 0;
    }
    const dir = normalize(d.dx, d.dy, d.dz);
    const ox = d.ox, oy = d.oy, oz = d.oz;
    // nearest target inside the reach cone
    let best = null, bestD = Infinity;
    const tryT = (cx, cy, cz, ref) => {
      const vx = cx-ox, vy = cy-oy, vz = cz-oz;
      const dist = Math.hypot(vx, vy, vz);
      if (dist > reach) return;
      if ((vx*dir.x + vy*dir.y + vz*dir.z)/(dist||1) < MELEE.arc) return;
      /* The blade used to check distance and angle only, so with 3.4m of
         reach you could stab someone standing on the far side of a wall.
         Gunfire has always tested geometry; melee now does the same, in 3D
         so it still works across low cover you are standing on. The t > 0.1
         guard keeps a swing from being blocked by the crate you are pressed
         against, whose box can contain the swing's own origin. */
      const to = { x: vx/dist, y: vy/dist, z: vz/dist };
      const from = { x: ox, y: oy, z: oz };
      for (const r of room.rayBoxes) {
        const h = rayBoxHit(from, to, r);
        if (h && h.t > 0.1 && h.t < dist) return;        // wall in the way
      }
      if (dist < bestD) { bestD = dist; best = ref; }
    };
    const mWhen = now - rewindFor(p);
    for (const pl of players.values()) {
      if (!pl.alive || pl.id === p.id || mates(room, p, pl)) continue;
      const h = stateAt(pl, mWhen);
      tryT(h.x, h.y + 1.1, h.z, { kind:'player', ref:pl });
    }
    for (const r of room.robots) if (!spares(r, p.id) && r.alive)
      tryT(r.x, ROBOTS.robotCenterY(r), r.z, { kind:'robot', ref:r });
    if (best && best.kind === 'robot') {
      shootRobot(room, best.ref, heavyDmg || MELEE.combo[Math.min(p.comboStep || 0, MELEE.combo.length-1)], p, best.ref.x, ROBOTS.robotCenterY(best.ref), best.ref.z);
      p.comboStep = heavyDmg ? 0 : ((p.comboStep || 0) + 1) % MELEE.combo.length;
      p.comboUntil = heavyDmg ? 0 : now + MELEE.windowMs;
      return;
    }

    /* every swing moves the chain on, hit or miss: the five cuts are yours
       to throw anywhere (a charged cut starts it again) */
    if (!best) {
      svWallShot(room, p, { x: ox, y: oy, z: oz }, dir, reach, heavyDmg || MELEE.combo[Math.min(p.comboStep || 0, MELEE.combo.length-1)]);   // the blade cuts at SINEVA's wall
      p.comboStep = heavyDmg ? 0 : ((p.comboStep || 0) + 1) % MELEE.combo.length;
      p.comboUntil = heavyDmg ? 0 : now + MELEE.windowMs;
      return;
    }
    const step = Math.min(p.comboStep || 0, MELEE.combo.length-1);
    const t = best.ref, isPlayer = best.kind === 'player';
    t.hp -= soak(t, svFront(room, t, heavyDmg || MELEE.combo[step], p), false, p, true); hitBy(t, p.id); wardenGrip(p, t, now);
    io.to(room.id).emit('impact', { x:t.x, y:(t.y||0)+1.1, z:t.z, head:false, by: p.id });
    if (isPlayer) io.to(t.id).emit('hurt', { x: p.x, z: p.z });
    p.comboStep = heavyDmg ? 0 : (step + 1) % MELEE.combo.length;
    p.comboUntil = heavyDmg ? 0 : now + MELEE.windowMs;
    if (t.hp <= 0 && t.alive) {
      eliminate(room, t, isPlayer); p.kills++;
      if (isPlayer) t.deaths++;
      io.to(room.id).emit('kill', { by: p.name, byId: p.id, victim: isPlayer ? t.name : 'a bot', head: heavyDmg ? heavyDmg >= MELEE.heavy.max : step === MELEE.combo.length-1 });
    }
  });

  /* ---- Blast's G: the Air Charge (Jack, 2026-12-05; robots.js AIRC) ----
     It replaced his frag, so 'grenade' is refused for everyone now (Salvo's
     frag is 'incen'). Charges are the server's, like every ability's; the
     charge leaves from where Blast IS and along a unit direction, and the
     server flies it (tickAirCharges). Everyone else is told it left
     ('acfly') so they can draw it; the thrower draws their own already. */
  socket.on('aircharge', (d) => {
    if (match.phase !== 'live' || !d) return;
    const p = players.get(socket.id); if (!p || !p.alive || p.agent !== 'blast') return;
    const now = Date.now();
    p.acShots = p.acShots.filter(t => now - t < AIRC.cdMs);
    if (p.acShots.length >= AIRC.charges) return;
    const dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || 0);
    if (!dir || !isFinite(dir.x + dir.y + dir.z) || Math.hypot(dir.x, dir.y, dir.z) < 0.5) return;
    p.acShots.push(now);
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    const c = { id: (d.id | 0) & 0xffff, by: socket.id, x: ox, y: oy, z: oz, dx: dir.x, dy: dir.y, dz: dir.z, left: AIRC.range };
    room.airCharges.push(c);
    socket.to(room.id).emit('acfly', { id: c.id, by: c.by, x: +ox.toFixed(2), y: +oy.toFixed(2), z: +oz.toFixed(2), dx: +dir.x.toFixed(4), dy: +dir.y.toFixed(4), dz: +dir.z.toFixed(4) });
    noiseMade(room, p.id, now);
  });

  /* ---- 信标 (Beacon): V hook, G stun bomb, X beacon (robots.js BEACON) ----
     The slide and the swing are client movement (vetMove bounds them: both
     stay under MOVE.maxSpeed). Here: the charges, the hook's reach and line
     of sight, the pull on an enemy, the bomb, the beacon and the recall. */
  const beaconOK = p => p && p.alive && p.agent === 'kage' && match.phase === 'live';
  const sendBeacon = (p, now) => socket.emit('beacon', {
    hookQ: p.hookShots.map(t => t + BEACON.hook.cdMs - now).filter(ms => ms > 0),
    stunQ: p.stunShots.map(t => t + BEACON.stun.cdMs - now).filter(ms => ms > 0),
    recall: Math.max(0, p.bRecallAt - now),
    plant: Math.max(0, (p.bPlantAt || 0) - now),
    uses: (room.robots.find(r => r.owner === p.id && r.kind === 'beacon' && r.alive) || {}).uses || 0 });
  /* d: { id } an enemy, or { x, y, z } a point on a surface */
  socket.on('bhook', (d) => {
    const p = players.get(socket.id); if (!beaconOK(p) || !d) return;
    const now = Date.now(), H = BEACON.hook;
    p.hookShots = p.hookShots.filter(t => now - t < H.cdMs);
    if (p.hookShots.length >= H.charges) { sendBeacon(p, now); return; }
    const eye = { x: p.x, y: (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0], z: p.z };
    const clear = (tx, ty, tz) => {                       // nothing solid between his eye and there
      const dx = tx - eye.x, dy = ty - eye.y, dz = tz - eye.z, L = Math.hypot(dx, dy, dz);
      if (L < 1e-3) return true;
      const dir = { x: dx / L, y: dy / L, z: dz / L };
      for (const r of room.rayBoxes) { const h = rayBoxHit(eye, dir, r); if (h && h.t > 0.05 && h.t < L - 0.25) return false; }
      return true;
    };
    if (typeof d.id === 'string') {
      const t = players.get(d.id);
      if (!t || !t.alive || t === p || mates(room, p, t)) { sendBeacon(p, now); return; }
      const cy = ROBOTS.robotChestY(t);
      if (Math.hypot(t.x - eye.x, cy - eye.y, t.z - eye.z) > H.range + 1.5 || !clear(t.x, cy, t.z)) { sendBeacon(p, now); return; }
      p.hookShots.push(now);
      /* pulled toward him along the ground, never closer than `near`, and
         staggered: no moving, shooting or abilities for stunMs */
      const hx = p.x - t.x, hz = p.z - t.z, h = Math.hypot(hx, hz) || 1, move = Math.max(0, Math.min(H.pull, h - H.near));
      const pos = { x: t.x + hx / h * move, z: t.z + hz / h * move };
      if (lineClear(room, t.x, t.z, pos.x, pos.z)) {
        resolveBody(room, pos, t.y || 0, t.st || 0);
        t.x = pos.x; t.z = pos.z; t.tp = (t.tp || 0) + 1; t.moveAt = 0; t.vx = 0; t.vz = 0; t.stateAt = 0;
        if (t.hist) t.hist.length = 0;
      }
      t.shockUntil = Math.max(t.shockUntil || 0, now + H.stunMs);
      io.to(t.id).emit('bhooked', { by: p.id, tp: t.tp, x: +t.x.toFixed(2), y: +(t.y || 0).toFixed(2), z: +t.z.toFixed(2), ms: H.stunMs });
      io.to(room.id).emit('bhookfx', { id: p.id, t: t.id, x: +t.x.toFixed(2), y: +cy.toFixed(2), z: +t.z.toFixed(2) });
      io.to(room.id).emit('impact', { x: t.x, y: cy, z: t.z, head: false, zone: 'torso', by: p.id });
    } else {
      const x = +d.x, y = +d.y, z = +d.z;
      if (![x, y, z].every(isFinite) || Math.hypot(x - eye.x, y - eye.y, z - eye.z) > H.range + 1.5) { sendBeacon(p, now); return; }
      p.hookShots.push(now);
      p.hookFastUntil = now + H.swingMs + 1500;          // on the rope (and a beat after): the pull's built speed is allowed
      io.to(room.id).emit('bhookfx', { id: p.id, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), swing: 1 });
    }
    sendBeacon(p, now);
  });
  socket.on('bhookoff', () => { const p = players.get(socket.id); if (p && p.agent === 'kage'){ p.hookFastUntil = Math.min(p.hookFastUntil || 0, Date.now() + 1500); socket.to(room.id).emit('bhookoff', { id: p.id }); } });   // the fast allowance runs out a beat after he lets go
  /* G: thrown like a grenade (it bounces like one) and goes off on its fuse */
  socket.on('bstun', (d) => {
    const p = players.get(socket.id); if (!beaconOK(p) || !d) return;
    const now = Date.now(), S = BEACON.stun;
    p.stunShots = p.stunShots.filter(t => now - t < S.cdMs);
    if (p.stunShots.length >= S.charges) { sendBeacon(p, now); return; }
    p.stunShots.push(now);
    let vx = +d.vx || 0, vy = +d.vy || 0, vz = +d.vz || 0;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > S.maxSpeed) { const k = S.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    room.grenades.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, grenade: true, stun: true,
      x: ox, y: oy, z: oz, vx, vy, vz, fuseAt: now + S.fuseMs });
    sendBeacon(p, now);
  });
  /* X: plant (a new one takes the old one's place), go back, take it back */
  const myBeacon = () => room.robots.find(r => r.owner === socket.id && r.kind === 'beacon' && r.alive);
  socket.on('bplant', () => {
    const p = players.get(socket.id); if (!beaconOK(p)) return;
    if (Date.now() < (p.bPlantAt || 0)) { sendBeacon(p, Date.now()); return; }   // the cooldown after the last one went
    for (let i = room.robots.length - 1; i >= 0; i--) if (room.robots[i].owner === p.id && room.robots[i].kind === 'beacon') room.robots.splice(i, 1);
    room.robots.push(ROBOTS.makeRobot('beacon', p.id, p.x, Math.max(0, floorUnder(room, p.x, p.z, (p.y || 0) + 0.2)), p.z, { yaw: p.yaw || 0 }));
    sendBeacon(p, Date.now());
  });
  socket.on('brecall', () => {
    const p = players.get(socket.id); if (!beaconOK(p)) return;
    const now = Date.now(), r = myBeacon();
    if (!r || now < p.bRecallAt || r.empUntil > now) { sendBeacon(p, now); return; }   // empUntil: switched off by an EMP mine
    p.bRecallAt = now + BEACON.beacon.gapMs;
    /* not a teleport (Jack, 2026-12-06): the client is pulled there through
       the air like the hook's swing, as movement vetMove bounds; this only
       times it and shows it */
    p.fallPeak = undefined;
    io.to(room.id).emit('brecallfx', { id: p.id, a: { x: p.x, y: p.y || 0, z: p.z }, b: { x: r.x, y: r.y || 0, z: r.z } });
    r.uses = (r.uses || 0) + 1;                            // two recalls a beacon (Jack, 2026-12-07), then it is used up
    if (r.uses >= BEACON.beacon.recalls) {
      room.robots.splice(room.robots.indexOf(r), 1);
      io.to(room.id).emit('robotfx', { k: 'bpick', id: r.id, kind: 'beacon', x: r.x, y: r.y, z: r.z });
      p.bPlantAt = now + BEACON.beacon.cdMs;
    }
    sendBeacon(p, now);
  });
  socket.on('bpick', () => {
    const p = players.get(socket.id); if (!p || p.agent !== 'kage') return;
    const r = myBeacon(); if (!r) return;
    room.robots.splice(room.robots.indexOf(r), 1);
    io.to(room.id).emit('robotfx', { k: 'bpick', id: r.id, kind: 'beacon', x: r.x, y: r.y, z: r.z });
    p.bPlantAt = Date.now() + BEACON.beacon.cdMs;
    sendBeacon(p, Date.now());
  });

  /* ---- SINEVA: V chest shield, G wall gear (thrown, or held in front and
     charged with), X rage ----
     The charge's speed and the double tap are the client's (vetMove bounds
     the one, the gap below the other); the shields, the wall, the blows and
     every timer are here. */
  const svOK = p => p && p.alive && p.agent === 'sineva' && match.phase === 'live';
  socket.on('sshield', () => {
    const p = players.get(socket.id); if (!svOK(p)) return;
    const now = Date.now();
    if (!(p.svSh > 0) && !p.svPressUntil && !p.svCh && now >= p.svShAt) { p.svPressUntil = now + SINEVA.shield.pressMs; socket.to(room.id).emit('spunch', { id: p.id }); }
    svSend(p, now);
  });
  /* one of the two gear charges, if there is one */
  const takeGear = (p, now) => {
    p.svShots = p.svShots.filter(t => now - t < SINEVA.wall.cdMs);
    if (p.svShots.length >= SINEVA.wall.charges || svBusy(p, now)) return false;
    p.svShots.push(now); return true;
  };
  socket.on('swall', (d) => {
    const p = players.get(socket.id); if (!svOK(p) || !d) return;
    const now = Date.now(), W = SINEVA.wall;
    if (!takeGear(p, now)) { svSend(p, now); return; }
    let vx = +d.vx || 0, vy = +d.vy || 0, vz = +d.vz || 0;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > W.maxSpeed) { const k = W.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.4;
    room.grenades.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, grenade: true, wallGear: true, yaw: p.yaw || 0,
      x: ox, y: oy, z: oz, vx, vy, vz, fuseAt: now + W.fuseMs });
    svSend(p, now);
  });
  socket.on('scharge', (d) => {
    const p = players.get(socket.id); if (!p || p.agent !== 'sineva') return;
    const now = Date.now();
    if (d && d.off) p.svCh = null;
    else if (svOK(p) && takeGear(p, now)) p.svCh = { until: now + SINEVA.charge.ms, hp: SINEVA.charge.hp };
    svSend(p, now);
  });
  socket.on('sbash', () => {
    const p = players.get(socket.id); if (!svOK(p) || !p.svCh) return;
    const now = Date.now(), C = SINEVA.charge;
    if (now - p.svHitAt < C.gapMs * RATE_SLACK) return;
    p.svHitAt = now;
    if (svBlow(room, p, C, C.ahead + C.reach, SINEVA.rage.arc, now, 'bash')) { p.svCh = null; svSend(p, now); }
  });
  socket.on('srage', () => {
    const p = players.get(socket.id); if (!svOK(p)) return;
    const now = Date.now(), R = SINEVA.rage;
    if (now >= p.svRageAt && !svRaging(p, now)) {
      p.svRageUntil = now + R.ms; p.svRageAt = p.svRageUntil + R.cdMs; p.hp += R.hp;
      noiseMade(room, p.id, now); socket.to(room.id).emit('sroar', { id: p.id });
    }
    svSend(p, now);
  });
  socket.on('sstrike', (d) => {
    const p = players.get(socket.id), now = Date.now(); if (!svOK(p) || !svRaging(p, now) || svBusy(p, now)) return;
    const R = SINEVA.rage; if (now - p.svHitAt < R.gapMs * RATE_SLACK) return;
    p.svHitAt = now;
    const kick = !!(d && d.kick), air = !!(d && d.air) && (p.y || 0) - groundAt(room, p.x, p.z, p.y || 0) > 0.05;
    const kind = air ? (kick ? 'airKick' : 'airStrike') : kick ? 'kick' : 'strike';
    svBlow(room, p, R[kind], R.reach, R.arc, now, kind);
  });
  /* ---- 信标 (Beacon): V smoke, G invisibility, X spike burst ----
     His quiet steps are the listener's client. Here: the charges, the
     canister, who the spikes reach; ghostTick runs the bleeding and the
     plucking. A shot, a throw or an ability ends the invisibility in the
     packet guard above (REVEALS). */
  const ghostOK = p => p && p.alive && p.agent === 'beacon' && match.phase === 'live';
  socket.on('gsmoke', (d) => {
    const p = players.get(socket.id); if (!ghostOK(p) || !d) return;
    const now = Date.now(), S = GHOST.smoke;
    p.gSmokes = p.gSmokes.filter(t => now - t < S.cdMs);
    let vx = +d.vx || 0, vy = +d.vy || 0, vz = +d.vz || 0;
    if (p.gSmokes.length >= S.charges || ![vx, vy, vz].every(Number.isFinite)) { sendGhost(p, now); return; }
    p.gSmokes.push(now);
    const sp = Math.hypot(vx, vy, vz);
    if (sp > S.maxSpeed) { const k = S.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    room.grenades.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, grenade: true, plain: true,
      x: ox, y: oy, z: oz, vx, vy, vz, fuseAt: now + S.fuseMs });
    sendGhost(p, now);
  });
  socket.on('gcloak', () => {
    const p = players.get(socket.id); if (!ghostOK(p)) return;
    const now = Date.now(), C = GHOST.cloak;
    if (now >= p.gCloakAt && !(p.gCloakUntil > now)) { p.gCloakUntil = now + C.ms; p.gCloakAt = p.gCloakUntil + C.cdMs; }
    sendGhost(p, now);
  });
  socket.on('gspike', (d) => {
    const p = players.get(socket.id); if (!ghostOK(p) || !d) return;
    const now = Date.now(), S = GHOST.spike;
    if (![d.ox, d.oy, d.oz, d.dx, d.dy, d.dz].every(Number.isFinite) || !Math.hypot(d.dx, d.dy, d.dz)) return;
    p.gSpikes = p.gSpikes.filter(t => now - t < S.cdMs);
    if (p.gSpikes.length >= S.charges || (p.gSpikes.length && now - p.gSpikes[p.gSpikes.length - 1] < S.gapMs * RATE_SLACK)) { sendGhost(p, now); return; }
    p.gSpikes.push(now);
    let ox = d.ox, oy = d.oy, oz = d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.6;
    const o = { x: ox, y: oy, z: oz }, dir = normalize(d.dx, d.dy, d.dz), when = now - rewindFor(p), hits = [];
    noiseMade(room, p.id, now);
    for (const t of [...players.values()]) {
      if (!t.alive || t.id === p.id || mates(room, p, t)) continue;
      const h = stateAt(t, when), H = BODY_H[h.st | 0] || BODY_H[0];
      /* the chest, the head, the legs: any one of them in the cone and in the open */
      const at = [0.62, 0.9, 0.25].map(k => ({ x: h.x, y: h.y + H * k, z: h.z })).find(q => ROBOTS.spikeCone(o, dir, q.x, q.y, q.z, 0.3) && ghostOpen(room, o, q));
      if (!at) continue;
      hits.push(t.id);
      io.to(room.id).emit('impact', { x: at.x, y: at.y, z: at.z, head: false, zone: 'torso', by: p.id });
      if (!svGuards(t, p)) {                 // stuck in the shield SINEVA charges behind, they do not bleed him
      t.gSpike = { by: p.id, left: S.ticks, next: now + S.everyMs }; t.gPluckAt = 0;   // a second burst starts it again, it does not add up
      if (!(t.npc || t.boss || t.hamke)) io.to(t.id).emit('gspiked', { ms: S.ticks * S.everyMs }); }
      txfHurt(room, t, S.dmg, p, { x: p.x, z: p.z }, false);
    }
    for (const r of room.robots.slice()) {
      if (!r.alive || spares(r, p.id) || mates(room, p, players.get(r.owner))) continue;
      const q = { x: r.x, y: ROBOTS.robotCenterY(r), z: r.z };
      if (ROBOTS.spikeCone(o, dir, q.x, q.y, q.z, 0.25) && ghostOpen(room, o, q)) shootRobot(room, r, S.dmg, p, q.x, q.y, q.z);
    }
    io.to(room.id).emit('gspikefx', { id: p.id, ox: +o.x.toFixed(2), oy: +o.y.toFixed(2), oz: +o.z.toFixed(2),
      dx: +dir.x.toFixed(3), dy: +dir.y.toFixed(3), dz: +dir.z.toFixed(3), hits });
    sendGhost(p, now);
  });
  /* H, held by whoever is spiked: only they can (ghostTick counts the 3s) */
  socket.on('gpluck', (d) => {
    const p = players.get(socket.id); if (!p || !p.alive || !p.gSpike) return;
    if (d && d.on) { if (!p.gPluckAt) p.gPluckAt = Date.now(); } else p.gPluckAt = 0;
  });

  /* ---- 曼巴 (Mamba): V boosted jump, G giddy smoke, X sting gun ----
     The wall hang and the jump are client movement (vetMove bounds them).
     Here: the charges and cooldowns, the canister, the dart's line, and what
     a dart does (mambaHeal, mambaPoison; mambaTick runs them). */
  const mambaOK = p => p && p.alive && p.agent === 'mamba' && match.phase === 'live';
  const sendMamba = (p, now) => socket.emit('mamba', {
    boostQ: p.mBoosts.map(t => t + MAMBA.boost.cdMs - now).filter(ms => ms > 0),
    smokeQ: p.mSmokes.map(t => t + MAMBA.smoke.cdMs - now).filter(ms => ms > 0),
    healQ: p.mDarts.heal.map(t => t + MAMBA.sting.cdMs - now).filter(ms => ms > 0),
    poisonQ: p.mDarts.poison.map(t => t + MAMBA.sting.cdMs - now).filter(ms => ms > 0) });
  /* the boosted jump left the ground (or the wall): its cooldown, and the
     height below which a landing hurts again (trackFall) */
  socket.on('mboost', () => {
    const p = players.get(socket.id); if (!mambaOK(p)) return;
    const now = Date.now();
    p.mBoosts = p.mBoosts.filter(t => now - t < MAMBA.boost.cdMs - 250);       // a little early is the network, not a cheat
    if (p.mBoosts.length < MAMBA.boost.charges) { p.mBoosts.push(now); p.boostAt = now; p.boostY = p.y || 0;
      socket.to(room.id).emit('mboostfx', { id: p.id, x: +p.x.toFixed(2), y: +(p.y || 0).toFixed(2), z: +p.z.toFixed(2) }); }
    sendMamba(p, now);
  });
  socket.on('msmoke', (d) => {
    const p = players.get(socket.id); if (!mambaOK(p) || !d) return;
    const now = Date.now(), S = MAMBA.smoke;
    p.mSmokes = p.mSmokes.filter(t => now - t < S.cdMs);
    if (p.mSmokes.length >= S.charges) { sendMamba(p, now); return; }
    p.mSmokes.push(now);
    let vx = +d.vx || 0, vy = +d.vy || 0, vz = +d.vz || 0;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > S.maxSpeed) { const k = S.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    room.grenades.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, grenade: true, giddy: true,
      x: ox, y: oy, z: oz, vx, vy, vz, fuseAt: now + S.fuseMs });
    sendMamba(p, now);
  });
  /* one dart of a kind, if one is in hand and the gun has cycled */
  const takeDart = (p, kind, now) => {
    const S = MAMBA.sting; p.mDarts[kind] = p.mDarts[kind].filter(t => now - t < S.cdMs);
    if (p.mDarts[kind].length >= S.darts || now - p.mDartAt < S.gapMs * RATE_SLACK) return false;
    p.mDarts[kind].push(now); p.mDartAt = now; return true;
  };
  const dartKind = d => d && d.k === 'heal' ? 'heal' : 'poison';
  socket.on('mdart', (d) => {
    const p = players.get(socket.id); if (!mambaOK(p) || !d) return;
    const now = Date.now(), kind = dartKind(d), S = MAMBA.sting;
    if (![d.ox, d.oy, d.oz, d.dx, d.dy, d.dz].every(Number.isFinite) || !Math.hypot(d.dx, d.dy, d.dz)) return;
    if (!takeDart(p, kind, now)) { sendMamba(p, now); return; }
    let ox = d.ox, oy = d.oy, oz = d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.6;
    const o = { x: ox, y: oy, z: oz }, dir = normalize(d.dx, d.dy, d.dz);
    noiseMade(room, p.id, now);
    let best = { t: S.range, who: null, zone: null };
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < best.t) best.t = h.t; }
    const when = now - rewindFor(p);
    for (const other of players.values()) {
      if (!other.alive || other.id === p.id) continue;
      /* a poison dart passes a teammate like any shot of yours; a heal dart is for them */
      if (kind === 'poison' && mates(room, p, other)) continue;
      const h = stateAt(other, when), z = hitZone(o, dir, h.x, h.z, h.y, h.st);
      if (z && z.t < best.t) best = { t: z.t, who: other, zone: z.zone };
    }
    const rHit = robotOnRay(room, p.id, o, dir, best.t);        // a machine stops the dart and feels nothing
    if (rHit) best = { t: rHit.t, who: null, zone: null };
    const at = { x: o.x + dir.x * best.t, y: o.y + dir.y * best.t, z: o.z + dir.z * best.t };
    io.to(room.id).emit('mdartfx', { id: p.id, k: kind, ox: +o.x.toFixed(2), oy: +o.y.toFixed(2), oz: +o.z.toFixed(2),
      x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2), hit: best.who && (kind === 'poison' || mates(room, p, best.who)) ? 1 : 0 });
    if (best.who && kind === 'heal') { if (mates(room, p, best.who)) mambaHeal(best.who, now); }
    else if (best.who) {
      const t = best.who;
      io.to(room.id).emit('impact', { ...at, head: best.zone === 'head', zone: best.zone, by: p.id });
      io.to(t.id).emit('hurt', { x: p.x, z: p.z });
      mambaPoison(t, p.id, best.zone === 'head', now);
    }
    sendMamba(p, now);
  });
  /* F (B with the arrow keys): the loaded dart into himself */
  socket.on('minject', (d) => {
    const p = players.get(socket.id); if (!mambaOK(p)) return;
    const now = Date.now(), kind = dartKind(d);
    if (!takeDart(p, kind, now)) { sendMamba(p, now); return; }
    if (kind === 'heal') mambaHeal(p, now); else mambaPoison(p, p.id, false, now);
    sendMamba(p, now);
  });

  /* ---- 典狱长 (Warden): V shock collar, G Enhance, X searchlight ----
     The passive is in soak and wardenGrip. Here: the cooldowns and the
     throw; wardenTick flies the collar and runs the light. */
  const wardenOK = p => p && p.alive && p.agent === 'warden' && match.phase === 'live';
  socket.on('wcollar', (d) => {
    const p = players.get(socket.id); if (!wardenOK(p) || !d) return;
    const now = Date.now();
    if (now < p.wCollarAt - 250) { sendWarden(p, now); return; }
    if (![d.ox, d.oy, d.oz, d.dx, d.dy, d.dz].every(Number.isFinite) || !(Math.hypot(d.dx, d.dy, d.dz) > 0.5)) return;
    p.wCollarAt = now + WARDEN.collar.cdMs;
    const dir = normalize(d.dx, d.dy, d.dz); let ox = d.ox, oy = d.oy, oz = d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    const c = { id: (d.id | 0) & 0xffff, by: p.id, x: ox, y: oy, z: oz, dx: dir.x, dy: dir.y, dz: dir.z, left: WARDEN.collar.range };
    room.collars.push(c);
    socket.to(room.id).emit('wcfly', { id: c.id, by: c.by, x: +ox.toFixed(2), y: +oy.toFixed(2), z: +oz.toFixed(2), dx: +dir.x.toFixed(4), dy: +dir.y.toFixed(4), dz: +dir.z.toFixed(4) });
    sendWarden(p, now);
  });
  socket.on('wrage', () => {
    const p = players.get(socket.id); if (!wardenOK(p)) return;
    const now = Date.now(), R = WARDEN.rage;
    if (now >= p.wRageAt - 250) { p.wRageUntil = now + R.ms; p.wRageAt = p.wRageUntil + R.cdMs; socket.to(room.id).emit('wragefx', { id: p.id, ms: R.ms }); }
    sendWarden(p, now);
  });
  socket.on('wlight', () => {
    const p = players.get(socket.id); if (!wardenOK(p)) return;
    const now = Date.now();
    if (!p.wLightOn && now >= p.wLightAt - 250) { p.wLightOn = true; p.wLightUntil = now + WARDEN.light.ms; p.wBurnAt = now + WARDEN.light.tickMs / 2; p.wBeamAt = 0; }
    sendWarden(p, now);
  });
  socket.on('wlightoff', () => { const p = players.get(socket.id); if (p && p.wLightOn) { wardenLightOff(room, p, Date.now()); sendWarden(p, Date.now()); } });
  /* ---- 加尼耶 GARNIER: V flare, G EMP mine, X the 战车 (robots.js GARN) ----
     All three are robots in the room; here: whether he may, and his timers. */
  const garnOK = p => p && p.alive && p.agent === 'garnier' && match.phase === 'live';
  const garnAim = (p, d) => ({ ey: (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0], dir: normalize(+d.dx || 0, +d.dy || 0, +d.dz || 0) });
  socket.on('gflare', (d) => {
    const p = players.get(socket.id); if (!garnOK(p) || !d || !Math.hypot(+d.dx || 0, +d.dy || 0, +d.dz || 0)) return;
    const now = Date.now(), S = GARN.flare;
    p.gFlares = p.gFlares.filter(t => now - t < S.cdMs);
    if (p.gFlares.length >= S.charges) return sendGarn(room, p, now);
    p.gFlares.push(now);
    const { ey, dir } = garnAim(p, d), at = ROBOTS.flareSpot(room.robotG, p.x, ey, p.z, dir.x, dir.y, dir.z), sx = p.x + dir.x * 0.4, sz = p.z + dir.z * 0.4, sy = ey - 0.1;
    room.robots.push(ROBOTS.makeRobot('flare', p.id, sx, sy, sz, { sx, sy, sz, gx: at.x, gy: at.y, gz: at.z }));
    io.to(room.id).emit('robotfx', { k: 'gflare', by: p.id, x: +sx.toFixed(2), y: +sy.toFixed(2), z: +sz.toFixed(2) });
    noiseMade(room, p.id, now);
    sendGarn(room, p, now);
  });
  socket.on('gmine', (d) => {
    const p = players.get(socket.id); if (!garnOK(p) || !d || !Math.hypot(+d.dx || 0, +d.dy || 0, +d.dz || 0)) return;
    const now = Date.now(), S = GARN.emp;
    p.gMines = p.gMines.filter(t => now - t < S.cdMs);
    const { ey, dir } = garnAim(p, d), at = ROBOTS.empSpot(room.robotG, p.x, ey, p.z, dir.x, dir.y, dir.z);
    if (p.gMines.length >= S.charges || !at) return sendGarn(room, p, now);
    p.gMines.push(now);
    const mine = room.robots.filter(r => r.owner === p.id && r.kind === 'emp');       // two out at once: a third takes the oldest away
    while (mine.length >= S.maxOut) room.robots.splice(room.robots.indexOf(mine.shift()), 1);
    room.robots.push(ROBOTS.makeRobot('emp', p.id, at.x, at.y, at.z, { nx: at.nx, ny: at.ny, nz: at.nz }));
    sendGarn(room, p, now);
  });
  const myTank = () => room.robots.find(r => r.owner === socket.id && r.kind === 'tank' && r.alive);
  socket.on('gtank', () => {
    const p = players.get(socket.id); if (!garnOK(p)) return;
    const now = Date.now();
    if (now < p.tankReadyAt || myTank()) return sendGarn(room, p, now);
    const at = ROBOTS.tankSpot(room.robotG, p.x, p.y || 0, p.z, p.yaw || 0);
    if (!at) return sendGarn(room, p, now, 1);                                          // no room for it there
    room.robots.push(ROBOTS.makeRobot('tank', p.id, at.x, at.y, at.z, { yaw: p.yaw || 0 }));
    io.to(room.id).emit('robotfx', { k: 'gtank', x: at.x, y: at.y, z: at.z });
    sendGarn(room, p, now);
  });
  /* the tablet, about 20 times a second while he drives; null when he looks up from it */
  socket.on('gdrive', (d) => {
    const p = players.get(socket.id), r = myTank(); if (!garnOK(p) || !r) return;
    if (!d) { r.cmd = null; return; }
    const n = v => Number.isFinite(+v) ? Math.max(-1, Math.min(1, +v)) : 0;
    if (![d.x, d.y, d.z].every(Number.isFinite)) return;
    r.cmd = { at: Date.now(), th: n(d.t), st: n(d.s), ax: d.x, ay: d.y, az: d.z, mg: !!d.m, gl: !!d.g };
  });

  /* ---- Salvo: G incendiary (or frag), V barrage, X missile ----
     The same server-side charges and cooldowns as everyone else's, and the
     same caps on where things may start from. */
  socket.on('incen', (d) => {
    if (match.phase !== 'live') return;
    const p = players.get(socket.id); if (!p || !p.alive || p.agent !== 'salvo') return;
    const now = Date.now(), I = SALVO.incen;
    p.ishots = p.ishots.filter(t => now - t < I.cdMs);
    if (p.ishots.length >= I.charges) { sendSalvoTimers(p, now); return; }
    p.ishots.push(now);
    let vx = +d.vx || 0, vy = +d.vy || 0, vz = +d.vz || 0;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > GRENADE.maxSpeed) { const k = GRENADE.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.2)) oy = (p.y || 0) + 1.5;
    const frag = !!d.frag;
    room.grenades.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, grenade: true, incen: !frag,
      cfg: frag ? SALVO.frag : null, x: ox, y: oy, z: oz, vx, vy, vz, fuseAt: now + (frag ? I.fragFuseMs : I.maxFuseMs) });
    sendSalvoTimers(p, now);
  });
  /* V: aimed and pressed on the client; here it is checked (range, cooldown)
     and the shells are laid out, each on its own moment. Everyone is told,
     so the circle and the whistle reach the people under it. */
  socket.on('barrage', (d) => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now(), B = SALVO.barrage;
    const x = +d.x, y = Math.max(0, Math.min(30, +d.y || 0)), z = +d.z;
    if (p.agent !== 'salvo' || !p.alive || match.phase !== 'live' || now < p.barrageReadyAt
        || !isFinite(x) || !isFinite(z) || Math.hypot(x - p.x, z - p.z) > B.range + 2
        || !ROBOTS.openSky(room.skyRects || (room.skyRects = room.rects.concat(mapRoofRects(room.map))), x, y, z)) { sendSalvoTimers(p, now); return; }
    p.barrageReadyAt = now + B.cdMs;
    const shells = ROBOTS.barrageLayout(room.skyRects, x, z);   // [dx, dz, ms from now, y], so every client sees each round fall
    for (const [dx, dz, dt, sy] of shells)
      room.blasts.push({ at: now + dt, x: x + dx, y: sy, z: z + dz, by: socket.id, cfg: B.blast, name: 'a barrage' });
    io.to(room.id).emit('barrage', { x, y, z, by: socket.id, ms: B.warnMs, span: B.spanMs, r: B.radius, shells });
    sendSalvoTimers(p, now);
  });
  /* X: the missile is a robot (robots.js) so shots can bring it down. The
     owner flies it and reports where it is ('mpos', checked against its top
     speed) and where it hit ('mboom'). */
  socket.on('missile', (d) => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now(), M = SALVO.missile;
    if (p.agent !== 'salvo' || !p.alive || match.phase !== 'live' || now < p.missileReadyAt
        || room.robots.some(r => r.owner === p.id && r.kind === 'missile')) { socket.emit('missile', { no: 1 }); sendSalvoTimers(p, now); return; }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    if (!(Math.hypot(ox - p.x, oz - p.z) < 1.5)) { ox = p.x; oz = p.z; }
    if (!(oy > (p.y || 0) - 0.2 && oy < (p.y || 0) + 2.6)) oy = (p.y || 0) + 1.8;
    const r = ROBOTS.makeRobot('missile', p.id, ox, oy, oz, { yaw: +d.yaw || 0, pitch: +d.pitch || 0, state: 'follow', movedAt: now });
    room.robots.push(r);
    p.missileReadyAt = now + M.lifeMs + M.cdMs;          // re-set to cdMs from when it is gone
    socket.emit('missile', { id: r.id });
  });
  const ownMissile = (id) => room.robots.find(r => r.id === (id | 0) && r.owner === socket.id && r.kind === 'missile' && r.alive);
  socket.on('mpos', (d) => {
    const r = ownMissile(d && d.i); if (!r) return;
    const now = Date.now(), x = +d.x, y = +d.y, z = +d.z;
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return;
    const most = SALVO.missile.speed * SALVO.missile.boost * Math.max(0.05, (now - r.movedAt) / 1000) * 1.6 + 1.5;
    if (Math.hypot(x - r.x, y - r.y, z - r.z) > most) return;   // faster than it can fly: ignored
    r.x = x; r.y = y; r.z = z; r.yaw = +d.w || 0; r.pitch = +d.q || 0; r.movedAt = now;
  });
  socket.on('mboom', (d) => {
    const r = ownMissile(d && d.i); if (!r) return;
    const now = Date.now(); let x = +d.x, y = +d.y, z = +d.z;
    if (!isFinite(x) || Math.hypot(x - r.x, y - r.y, z - r.z) > 6) { x = r.x; y = r.y; z = r.z; }
    r.alive = false; r.why = 'boom'; r.x = x; r.y = y; r.z = z;
    missileBlast(room, x, Math.max(0, y), z, socket.id, now);
  });

  /* ---- TxF: V laser (held), G teleport, X pulse ----
     The laser is resolved every tick in tickRoom from where he looks; these
     only switch it on and off. */
  const txfOK = p => p && p.alive && p.agent === 'txf' && match.phase === 'live';
  socket.on('laser', (d) => {
    const p = players.get(socket.id); if (!p || p.agent !== 'txf') return;
    const now = Date.now();
    p.laserOn = !!(d && d.on) && txfOK(p) && now >= (p.overheatUntil || 0);
    if (p.laserOn) p.laserAcc = 0;
    sendTxfTimers(p, now);
  });
  socket.on('tele', (d) => {
    const p = players.get(socket.id); if (!p || !d) return;
    const now = Date.now(), T = TXF.tele;
    p.teleShots = (p.teleShots || []).filter(t => now - t < T.cdMs);
    const x = +d.x, y = +d.y, z = +d.z;
    const ok = txfOK(p) && p.teleShots.length < T.charges && isFinite(x) && isFinite(y) && isFinite(z)
      && Math.hypot(x - p.x, y - (p.y || 0), z - p.z) <= T.range + 2 && teleClear(room, x, y, z);
    if (!ok) { socket.emit('teleno', {}); sendTxfTimers(p, now); return; }
    p.teleShots.push(now);
    const from = { x: p.x, y: p.y || 0, z: p.z };
    p.x = x; p.y = Math.max(0, Math.min(y, room.roofY - 1.9)); p.z = z;
    p.tp = (p.tp || 0) + 1; p.moveAt = 0; p.vx = 0; p.vz = 0; p.stateAt = 0; p.fallPeak = undefined;
    if (p.hist) p.hist.length = 0;
    if (p.y > groundAt(room, p.x, p.z, p.y) + 0.3) p.fly = true;
    io.to(room.id).emit('telefx', { id: p.id, a: from, b: { x: p.x, y: p.y, z: p.z }, fly: p.fly ? 1 : 0 });
    sendTxfTimers(p, now);
  });
  /* TxF's minigun: one packet per round, from the client's trigger. The
     server keeps the rate, the spin, the heat and the hit test. */
  socket.on('mg', (d) => {
    const p = players.get(socket.id); if (!txfOK(p) || !d) return;
    const now = Date.now(), M = TXF.mg;
    if (now < (p.mgHotUntil || 0)) return;
    const idle = now - (p.mgAt || 0);
    if (idle < M.rateMs * 0.75) return;                        // faster than it can turn
    if (idle > M.rateMs * 3) p.mgHeat = Math.max(0, (p.mgHeat || 0) - idle / M.coolMs);   // it cooled while idle
    p.mgAt = now;
    p.mgHeat = (p.mgHeat || 0) + M.rateMs / M.heatMs;
    if (p.mgHeat >= 1) { p.mgHeat = 0; p.mgHotUntil = now + M.coolMs; sendTxfTimers(p, now); }
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0];
    if (!(Math.hypot(ox - p.x, oy - eye, oz - p.z) < 2.5)) { ox = p.x; oy = eye; oz = p.z; }
    const o = { x: ox, y: oy, z: oz }, dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
    noiseMade(room, p.id, now);
    socket.to(room.id).emit('shot', { ox: o.x, oy: o.y, oz: o.z, dx: dir.x, dy: dir.y, dz: dir.z, len: M.range, w: 'mg', f: 1 });
    let far = M.range;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < far) far = h.t; }
    let best = null;
    const when = now - rewindFor(p);
    for (const t of players.values()) {
      if (!t.alive || t.id === p.id) continue;
      const h = stateAt(t, when), z = hitZone(o, dir, h.x, h.z, h.y, h.st);
      if (z && z.t < far && (!best || z.t < best.t)) best = { t: z.t, ref: t, zone: z.zone, mult: z.mult };
    }
    const rHit = robotOnRay(room, p.id, o, dir, best ? best.t : far);
    if (rHit) { shootRobot(room, rHit.r, M.dmg, p, o.x + dir.x*rHit.t, o.y + dir.y*rHit.t, o.z + dir.z*rHit.t); return; }
    if (!best) { svWallShot(room, p, o, dir, far, M.dmg); return; }
    const t = best.ref, dmg = M.dmg * best.mult;
    io.to(room.id).emit('impact', { x: o.x + dir.x*best.t, y: o.y + dir.y*best.t, z: o.z + dir.z*best.t, head: best.zone === 'head', zone: best.zone, by: p.id });
    txfHurt(room, t, dmg, p, { x: p.x, z: p.z }, best.zone === 'head');
  });
  /* TxF's INFERNO: a cone of fire from his eye. Everyone inside the cone and
     the range, with nothing solid between, is hurt by distance and set
     burning. The server keeps the rate, the magazine and the reload. */
  socket.on('inferno', (d) => {
    const p = players.get(socket.id); if (!txfOK(p) || !d) return;
    const now = Date.now(), F = TXF.inferno;
    if (p.infReloadAt && now >= p.infReloadAt) { p.infMag = F.mag; p.infReloadAt = 0; }
    if (p.infReloadAt || p.infMag <= 0 || now - (p.infAt || 0) < F.rateMs * 0.75) { sendTxfTimers(p, now); return; }
    p.infAt = now; p.infMag--;
    if (p.infMag <= 0) p.infReloadAt = now + F.reloadMs;
    const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0];
    const o = { x: p.x, y: eye, z: p.z }, dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
    noiseMade(room, p.id, now);
    svWallShot(room, p, o, dir, F.range, F.dmg, 'fire');     // SINEVA's wall burns
    io.to(room.id).emit('infernofx', { x: o.x, y: o.y, z: o.z, dx: dir.x, dy: dir.y, dz: dir.z, by: p.id });
    for (const t of players.values()) {
      if (!t.alive || t.id === p.id) continue;
      /* The cone is tested against the body's legs, chest AND head, and the
         one nearest the aim wins (Jack, 2026-12-03: aimed at the head it
         missed - at close range the head sits outside a cone round the
         chest). */
      const cx = aimX(t), cz = aimZ(t), bh = [1.8, 1.2, 0.7][t.st | 0];
      let cy = 0, vx = 0, vy = 0, vz = 0, dist = 0, cos = -2;
      for (const k of [0.3, 0.6, 0.9]){ const py = (t.y || 0) + bh * k, ax = cx - o.x, ay = py - o.y, az = cz - o.z, dd = Math.hypot(ax, ay, az);
        if (dd < 1e-3) continue; const c = (ax * dir.x + ay * dir.y + az * dir.z) / dd;
        if (c > cos){ cos = c; cy = py; vx = ax; vy = ay; vz = az; dist = dd; } }
      if (dist > F.range || dist < 1e-3) continue;
      if (cos < Math.cos(F.cone)) continue;
      const to = { x: vx / dist, y: vy / dist, z: vz / dist };
      let blocked = false;
      for (const r of room.rayBoxes) { const h = rayBoxHit(o, to, r); if (h && h.t > 0.05 && h.t < dist) { blocked = true; break; } }
      if (blocked) continue;
      const dmg = Math.round((dist <= F.full ? F.dmg : F.dmg * (1 - (dist - F.full) / (F.range - F.full))) * blastMul(t));
      if (dmg <= 0) continue;
      t.burnUntil = now + F.burnMs; t.burnNext = now + 1000; t.burnBy = p.id; t.burnRate = Math.max(t.burnRate || 0, F.burnDps);
      io.to(room.id).emit('impact', { x: cx, y: cy, z: cz, head: false, zone: 'torso', fire: true, by: p.id });
      txfHurt(room, t, dmg, p, { x: p.x, z: p.z });
    }
    sendTxfTimers(p, now);
  });
  socket.on('infreload', () => {
    const p = players.get(socket.id); if (!p || p.agent !== 'txf') return;
    const now = Date.now();
    if (!p.infReloadAt && p.infMag < TXF.inferno.mag) p.infReloadAt = now + TXF.inferno.reloadMs;
    sendTxfTimers(p, now);
  });
  /* TxF's ARC BLADES: a slash (the sword's reach test, through walls never),
     and the lightning burst round him */
  socket.on('arcslash', (d) => {
    const p = players.get(socket.id); if (!txfOK(p) || !d) return;
    const now = Date.now(), A = TXF.arc, C = A.combo;
    /* The SERVER walks the combo: which swing this is comes from its own
       clock, never the client. Each swing must wait out the one before. */
    const prev = p.arcStep || 0;
    if (prev && now - (p.arcAt || 0) < C[prev - 1].ms * 0.75) return;
    const step = (prev && now - (p.arcAt || 0) <= A.windowMs) ? (prev % C.length) + 1 : 1;
    p.arcAt = now; p.arcStep = step;
    const S = C[step - 1];
    const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0];
    const o = { x: p.x, y: eye, z: p.z }, dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
    io.to(room.id).emit('arcslashfx', { by: p.id, x: p.x, z: p.z, s: step });
    const hits = [];
    let best = null, bestD = Infinity;
    for (const t of players.values()) {
      if (!t.alive || t.id === p.id) continue;
      const h = stateAt(t, now - rewindFor(p));
      const vx = h.x - o.x, vy = (h.y || 0) + 1.1 - o.y, vz = h.z - o.z, dist = Math.hypot(vx, vy, vz);
      if (dist > S.reach || dist < 1e-3) continue;
      if ((vx * dir.x + vy * dir.y + vz * dir.z) / dist < S.arc) continue;
      const to = { x: vx / dist, y: vy / dist, z: vz / dist };
      let blocked = false;
      for (const r of room.rayBoxes) { const hh = rayBoxHit(o, to, r); if (hh && hh.t > 0.1 && hh.t < dist) { blocked = true; break; } }
      if (blocked) continue;
      hits.push(t);
      if (dist < bestD) { bestD = dist; best = t; }
    }
    for (const t of (S.cleave ? hits : best ? [best] : [])) {
      io.to(room.id).emit('impact', { x: t.x, y: (t.y || 0) + 1.1, z: t.z, head: S.k === 3, zone: S.k === 3 ? 'head' : 'torso', by: p.id });
      txfHurt(room, t, S.dmg, p, { x: p.x, z: p.z });
    }
  });
  socket.on('arcburst', (d) => {
    const p = players.get(socket.id); if (!txfOK(p)) return;
    const now = Date.now(), A = TXF.arc;
    if (now < (p.arcBurstAt || 0)) { sendTxfTimers(p, now); return; }
    p.arcBurstAt = now + A.burstCdMs;
    /* THE STAB (Jack, 2026-12-03: "the stab should also do damage"): the
       nearest target in front of the blades, within reach, takes stabDmg
       before the shockwave goes out. */
    if (d && Number.isFinite(+d.dx)) {
      const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0], so = { x: p.x, y: eye, z: p.z }, dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
      let best = null, bestD = Infinity;
      for (const t of players.values()) {
        if (!t.alive || t.id === p.id) continue;
        const h = stateAt(t, now - rewindFor(p));
        /* aimed at the legs, chest or head: the nearest of the three to the aim */
        const bh = [1.8, 1.2, 0.7][t.st | 0];
        let vx = 0, vy = 0, vz = 0, dist = 0, cs = -2;
        for (const k of [0.3, 0.6, 0.9]){ const ax = h.x - so.x, ay = (h.y || 0) + bh * k - so.y, az = h.z - so.z, dd = Math.hypot(ax, ay, az);
          if (dd < 1e-3) continue; const c = (ax * dir.x + ay * dir.y + az * dir.z) / dd; if (c > cs){ cs = c; vx = ax; vy = ay; vz = az; dist = dd; } }
        if (dist > A.reach || dist < 1e-3) continue;
        if (cs < A.stabCos) continue;
        const to = { x: vx / dist, y: vy / dist, z: vz / dist };
        let blocked = false;
        for (const r of room.rayBoxes) { const hh = rayBoxHit(so, to, r); if (hh && hh.t > 0.1 && hh.t < dist) { blocked = true; break; } }
        if (!blocked && dist < bestD) { bestD = dist; best = t; }
      }
      if (best) {
        io.to(room.id).emit('impact', { x: best.x, y: (best.y || 0) + 1.1, z: best.z, head: false, zone: 'torso', by: p.id });
        txfHurt(room, best, A.stabDmg, p, { x: p.x, z: p.z });
      }
    }
    const o = { x: p.x, y: (p.y || 0) + 1.1, z: p.z };
    io.to(room.id).emit('arcburstfx', { x: o.x, y: o.y, z: o.z, r: A.burstR, by: p.id });
    for (const t of players.values()) {
      if (!t.alive || t.id === p.id) continue;
      const cx = aimX(t), cy = (t.y || 0) + 1.1, cz = aimZ(t);
      const vx = cx - o.x, vy = cy - o.y, vz = cz - o.z, dist = Math.hypot(vx, vy, vz);
      if (dist > A.burstR) continue;
      let blocked = false;
      if (dist > 0.2) { const to = { x: vx / dist, y: vy / dist, z: vz / dist };
        for (const r of room.rayBoxes) { const h = rayBoxHit(o, to, r); if (h && h.t > 0.05 && h.t < dist) { blocked = true; break; } } }
      if (blocked) continue;
      io.to(room.id).emit('impact', { x: cx, y: cy, z: cz, head: false, zone: 'torso', by: p.id });
      txfHurt(room, t, A.burstDmg, p, { x: p.x, z: p.z });
      /* the shockwave throws them back (Jack, 2026-11-29): up to A.knock
         metres straight away from TxF, stopping short of any wall */
      if (t.alive && dist > 0.05) {
        const hd = Math.hypot(vx, vz) || 1, hx = vx / hd, hz = vz / hd, k = { x: hx, y: 0, z: hz }, from = { x: t.x, y: (t.y || 0) + 0.9, z: t.z };
        let go = A.knock;
        for (const r of room.rayBoxes) { const h = rayBoxHit(from, k, r); if (h && h.t > 0 && h.t - 0.5 < go) go = Math.max(0, h.t - 0.5); }
        if (go > 0.2) { t.x += hx * go; t.z += hz * go; t.tp = (t.tp || 0) + 1; t.moveAt = 0; t.vx = 0; t.vz = 0; t.stateAt = 0; if (t.hist) t.hist.length = 0; }
      }
    }
    sendTxfTimers(p, now);
  });
  /* 德穆兰 (2026-12-03; robots.js DMS, the client dm.js) */
  const dmOK = p => p && p.alive && p.agent === 'desmoulins' && match.phase === 'live';
  /* G: the seeker bomb car, two charges, each back 60s after it is used */
  socket.on('dmcar', (d) => {   // d: her aim, {dx, dy, dz}
    const p = players.get(socket.id); if (!dmOK(p)) return;
    const now = Date.now(), C = DMS.car;
    p.carShots = p.carShots.filter(t => now - t < C.cdMs);
    if (p.carShots.length >= C.charges) return sendDmTimers(p, now);
    p.carShots.push(now);
    const yaw = p.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const dir = d ? normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1) : { x: fx, y: 0, z: fz }, eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0] - 0.3;
    /* thrown: out of her hand along her aim, with a little lift */
    room.robots.push(ROBOTS.makeRobot('car', p.id, p.x + fx * 0.6, eye, p.z + fz * 0.6, { yaw, state: 'run', rdx: fx, rdz: fz, ran: 0, fuse: 0,
      air: true, vx: dir.x * C.throwV, vy: dir.y * C.throwV + C.throwUp, vz: dir.z * C.throwV }));
    sendDmTimers(p, now);
  });
  /* X, the first press: the pulse. Everyone within range is shown to her for showMs */
  socket.on('dmpulse', () => {
    const p = players.get(socket.id); if (!dmOK(p)) return;
    const now = Date.now(), S = DMS.strike;
    if (now < p.strikeReadyAt || now < p.strikeUntil) return sendDmTimers(p, now);
    p.strikeUntil = now + S.showMs; p.strikeLeft = S.missiles; p.strikeReadyAt = p.strikeUntil + S.cdMs;   // 60s after the 8s, unless both go first
    p.strikeSeen = new Set();
    const ey = (p.y || 0) + 1.2;
    for (const t of players.values()) {
      if (t.id === p.id || !t.alive) continue;
      if (Math.hypot(t.x - p.x, (t.y || 0) - (p.y || 0), t.z - p.z) <= S.range) p.strikeSeen.add(t.id);
    }
    io.to(room.id).emit('dmpulsefx', { x: p.x, y: ey, z: p.z, r: S.range, by: p.id });
    socket.emit('dmseen', { ids: [...p.strikeSeen], until: S.showMs });
    sendDmTimers(p, now);
  });
  /* X again while they show: a missile at the shown enemy nearest the aim */
  socket.on('dmstrike', (d) => {
    const p = players.get(socket.id); if (!dmOK(p) || !d) return;
    const now = Date.now(), S = DMS.strike;
    if (now >= p.strikeUntil || p.strikeLeft <= 0) return sendDmTimers(p, now);
    const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0], dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
    let best = null, bc = S.pickCos;
    for (const id of p.strikeSeen) {
      const t = players.get(id); if (!t || !t.alive) continue;
      const vx = t.x - p.x, vy = (t.y || 0) + 1.1 - eye, vz = t.z - p.z, dd = Math.hypot(vx, vy, vz) || 1;
      const c = (vx * dir.x + vy * dir.y + vz * dir.z) / dd;
      if (c > bc) { bc = c; best = t; }
    }
    if (!best) return socket.emit('dmmiss');
    for (let k = 0; k < S.perCall; k++) {             // three bombs a call, each a little higher so they fall one after another
      const a = k * 2.1, off = k ? S.spread : 0;
      room.robots.push(ROBOTS.makeRobot('strike', p.id, best.x + Math.cos(a) * off, (best.y || 0) + S.startH + k * S.stagger, best.z + Math.sin(a) * off,
        { target: best.id, lx: best.x, ly: (best.y || 0) + 1.1, lz: best.z, pitch: -Math.PI / 2 }));
    }
    p.strikeLeft--;
    if (p.strikeLeft <= 0) { p.strikeUntil = now; p.strikeReadyAt = now + S.cdMs; }
    sendDmTimers(p, now);
  });
  /* TxF's missile: flies straight on the server; a 100m blast where it hits */
  socket.on('txfmsl', (d) => {
    const p = players.get(socket.id); if (!txfOK(p) || !d) return;
    const now = Date.now(), M = TXF.missile;
    p.mslShots = (p.mslShots || []).filter(t => now - t < M.cdMs);
    if (p.mslShots.length >= M.charges) { sendTxfTimers(p, now); return; }
    p.mslShots.push(now);
    let ox = +d.ox, oy = +d.oy, oz = +d.oz;
    const eye = (p.y || 0) + 1.7;
    if (!(Math.hypot(ox - p.x, oy - eye, oz - p.z) < 2.5)) { ox = p.x; oy = eye; oz = p.z; }
    const dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || -1);
    room.txfMissiles.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id, tm: true,
      x: ox, y: oy, z: oz, vx: dir.x * M.speed, vy: dir.y * M.speed, vz: dir.z * M.speed, born: now });
    io.to(room.id).emit('txflaunch', { x: ox, z: oz, by: socket.id });
    sendTxfTimers(p, now);
  });
  socket.on('pulse', () => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now(), P = TXF.pulse;
    if (!txfOK(p) || now < (p.pulseReadyAt || 0)) { sendTxfTimers(p, now); return; }
    p.pulseReadyAt = now + P.cdMs;
    const seen = [];
    io.to(room.id).emit('pulsefx', { x: p.x, y: (p.y || 0) + 1.2, z: p.z, r: P.radius, by: p.id });
    for (const t of players.values()) {
      if (!t.alive || t.id === p.id) continue;
      if (Math.hypot(t.x - p.x, (t.y || 0) - (p.y || 0), t.z - p.z) > P.radius) continue;
      seen.push(t.id);
      io.to(t.id).emit('pulsed', { x: p.x, z: p.z, ms: P.showMs });
      txfHurt(room, t, P.dmg, p, { x: p.x, z: p.z });
    }
    socket.emit('pulse', { ids: seen, ms: P.showMs });
    sendTxfTimers(p, now);
  });

  /* Blast's X. Always answers, so the client's timers come from here: the
     zone's duration and when it is next ready, or a refusal saying when. */
  socket.on('zone', () => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now();
    if (p.agent !== 'blast' || !p.alive || match.phase !== 'live' || now < p.zoneReadyAt) {
      socket.emit('zone', { ms: Math.max(0, p.zoneUntil - now), readyIn: Math.max(0, p.zoneReadyAt - now) });
      return;
    }
    p.zoneUntil = now + ZONE.ms;
    p.zoneReadyAt = p.zoneUntil + ZONE.cdMs;
    socket.emit('zone', { ms: ZONE.ms, readyIn: ZONE.ms + ZONE.cdMs });
  });

  /* Aseed's G. Answers like the zone: how long it runs, when it is next ready. */
  socket.on('focus', () => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now();
    if (p.agent !== 'aseed' || !p.alive || match.phase !== 'live' || now < (p.focusReadyAt || 0)) {
      socket.emit('focus', { ms: Math.max(0, (p.focusUntil || 0) - now), readyIn: Math.max(0, (p.focusReadyAt || 0) - now) });
      return;
    }
    p.focusUntil = now + FOCUS.ms;
    p.focusReadyAt = p.focusUntil + FOCUS.cdMs;
    socket.emit('focus', { ms: FOCUS.ms, readyIn: FOCUS.ms + FOCUS.cdMs });
  });
  /* The med kit: T held or let go. The tick does the healing. */
  socket.on('medkit', (d) => {
    const p = players.get(socket.id); if (!p) return;
    p.medOn = !!(d && d.on) && p.alive;
  });

  /* ---- Silvars: V sensor, G drone, X dog ----
     Every request is answered with the three timers (ms from now), like the
     zone, so the client's tiles come from here rather than from guessing. */
  const silvTimers = (p, now) => {
    const has = k => room.robots.some(r => r.owner === p.id && r.kind === k);
    socket.emit('silv', { sensorQ: sensorQueue(p, now), drone: has('drone') ? -1 : Math.max(0, p.droneReadyAt - now),
                          dog: has('dog') ? -1 : Math.max(0, p.dogReadyAt - now), droneOut: has('drone') ? 1 : 0 });
  };
  const silvOK = p => p && p.alive && p.agent === 'silvars' && match.phase === 'live';
  socket.on('sensor', (d) => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now();
    if (!silvOK(p) || !d) return silvTimers(p, now);
    p.sensorShots = (p.sensorShots || []).filter(t => now - t < SILV.sensor.cdMs);
    if (p.sensorShots.length >= SILV.sensor.charges) return silvTimers(p, now);     // both are recharging
    /* By hand: the point is re-found here from their eye along the direction
       they sent, within reach, on a surface - so a client cannot stick one
       inside a wall or across the map. */
    const ey = (p.y || 0) + 1.6;
    const dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || 0);
    const h = ROBOTS.robotRay(room.robotG, p.x, ey, p.z, dir.x, dir.y, dir.z, SILV.sensor.reach, 'ray');
    const t = h ? h.t : (dir.y < -0.2 ? -ey / dir.y : Infinity);        // the floor counts as a surface
    if (!(t <= SILV.sensor.reach)) return silvTimers(p, now);
    const n = h ? h : { nx: 0, ny: 1, nz: 0 };
    /* up to two out at once: a third takes the oldest away */
    const mine = room.robots.filter(r => r.owner === p.id && r.kind === 'sensor');
    while (mine.length >= SILV.sensor.maxOut) room.robots.splice(room.robots.indexOf(mine.shift()), 1);
    const k = SILV.sensor.r * 0.5;
    room.robots.push(ROBOTS.makeRobot('sensor', p.id,
      p.x + dir.x * t + n.nx * k, ey + dir.y * t + n.ny * k, p.z + dir.z * t + n.nz * k,
      { nx: n.nx, ny: n.ny, nz: n.nz, readyAt: 0 }));
    p.sensorShots.push(now);
    silvTimers(p, now);
  });
  socket.on('drone', () => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now();
    if (!silvOK(p) || now < p.droneReadyAt || room.robots.some(r => r.owner === p.id && r.kind === 'drone')) return silvTimers(p, now);
    const ey = (p.y || 0) + 1.6;
    room.robots.push(ROBOTS.makeRobot('drone', p.id, p.x, ey + 0.6, p.z, { yaw: p.yaw || 0, state: 'follow' }));
    p.droneReadyAt = Infinity;                                 // the 40s starts when it is GONE (Jack, 2026-11-27)
    silvTimers(p, now);
  });
  /* G or X again, while that robot is out: send it to guard the spot aimed
     at, within SILV.order.range; at your own feet, call it back. */
  socket.on('order', (d) => {
    const p = players.get(socket.id); if (!p || !silvOK(p) || !d) return;
    const kind = d.k === 'dog' ? 'dog' : 'drone';
    const r = room.robots.find(q => q.owner === p.id && q.kind === kind && q.alive); if (!r) return;
    const dir = normalize(+d.dx || 0, +d.dy || 0, +d.dz || 0);
    const pt = ROBOTS.robotOrderPoint(room.robotG, p.x, (p.y || 0) + 1.6, p.z, dir.x, dir.y, dir.z, p.y || 0);
    r.guard = pt; r.path = null; if (r.state === 'run') r.state = 'idle';
    socket.emit('robotfx', { k: 'order', kind, x: pt ? pt.x : p.x, y: pt ? pt.y : (p.y || 0), z: pt ? pt.z : p.z, back: pt ? 0 : 1 });
  });
  socket.on('dog', () => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now();
    if (!silvOK(p) || now < p.dogReadyAt || room.robots.some(r => r.owner === p.id && r.kind === 'dog')) return silvTimers(p, now);
    const fx = -Math.sin(p.yaw || 0), fz = -Math.cos(p.yaw || 0);
    room.robots.push(ROBOTS.makeRobot('dog', p.id, p.x + fx * 0.8, 0, p.z + fz * 0.8,
      { yaw: p.yaw || 0, state: 'run', rdx: fx, rdz: fz, ran: 0 }));
    p.dogReadyAt = Infinity;                                   // until it is destroyed
    silvTimers(p, now);
  });
  socket.on('silvq', () => { const p = players.get(socket.id); if (p) silvTimers(p, Date.now()); });

  socket.on('arrow', (d) => {
    if (match.phase !== 'live') return;      // only during a live round
    const p = players.get(socket.id); if (!p || !p.alive || p.agent !== 'aseed') return;
    noiseMade(room, p.id, Date.now());       // a bang: anyone listening picks it up
    // enforce the 2-charge / 30s budget here too, so it can't be spammed
    const now = Date.now();
    p.shots = (p.shots || []).filter(t => now - t < XBOW.cooldownMs);
    if (p.shots.length >= XBOW.charges) return;
    p.shots.push(now);
    const dir = normalize(d.dx, d.dy, d.dz);
    room.arrows.push({ id: (arrowSeq = (arrowSeq + 1) & 0xffff), by: socket.id,
      x: d.ox, y: d.oy, z: d.oz,
      vx: dir.x*XBOW.speed, vy: dir.y*XBOW.speed, vz: dir.z*XBOW.speed,
      bounces: d.ric ? 1 : 0, life: 5 });
  });

  /* The client asks; the server decides when it finishes. */
  /* THE MISSION's asks. mUse: "I started holding H on fuse i". mDone: "I
     held it" - true only if the hold the server timed is long enough and
     you are still at the box. mStop: you let go. mGrab: the drive. */
  const missionOK = p => p && p.alive && room.mission && match.phase === 'live';
  socket.on('mUse', (d) => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.fuses) return;
    const i = (d && d.i) | 0, m = room.mission;
    if (i < 0 || i >= m.fuses.length || m.vault || m.cz || !missionNear(room, p, i) || !missionTookBy(room, p)) return;
    p.mUse = { i, at: Date.now(), on: !m.fuses[i] };
  });
  socket.on('mStop', () => { const p = players.get(socket.id); if (p) p.mUse = null; });
  /* mTake (2026-12-04): take 绿洲镇's mission at the clinic's consulting
     desk. Any number of teams may take it; it is a race for the vault. */
  socket.on('mTake', () => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.fuses) return;
    const T = room.map.mission.take, m = room.mission, who = p.team || p.id;
    if (!T || m.tk.includes(who) || Math.hypot(p.x - T.x, p.z - T.z) > MISSION.reach || Math.abs((p.y || 0) - T.y) > MISSION.reachY) return;
    m.tk.push(who);
    missionSend(room, { taken: who, by: p.name });
  });
  socket.on('mDone', (d) => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.fuses) return;
    const u = p.mUse, m = room.mission; p.mUse = null;
    if (!u || !d || (d.i | 0) !== u.i || m.vault || !missionNear(room, p, u.i)) { socket.emit('mission', missionState(room)); return; }
    if (!!m.fuses[u.i] === u.on) { socket.emit('mission', missionState(room)); return; }      // someone changed it while you held
    if (Date.now() - u.at < (u.on ? MISSION.onMs : MISSION.offMs) - MISSION.slackMs) { socket.emit('mission', missionState(room)); return; }
    m.fuses[u.i] = u.on ? 1 : 0;
    if (m.fuses.every(f => f)) missionOpenVault(room);
    missionSend(room, { by: p.name, fuse: u.i + 1, on: u.on ? 1 : 0 });
  });
  socket.on('mGrab', () => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.fuses) return;
    const dr = room.mission.drive;
    if (dr.by || Math.hypot(p.x - dr.x, p.z - dr.z) > MISSION.grab || Math.abs((p.y || 0) - dr.y) > 2.2) return;
    if (dr.home && !room.mission.vault) return;                      // behind a locked door
    if (room.mission.lk === 1 || room.mission.cz) return;            // the lockdown: the vault is shut behind 哈姆克; the collapse buries the drive
    if (!missionTookBy(room, p)) return;                             // take the mission at the clinic first
    Object.assign(dr, { by: p.id, home: false });
    for (const r of room.mission.flue || []){ r.miny = -60; r.maxy = -59; }   // the flue's hatch opens with the drive out of the vault
    missionSend(room, { took: p.name });
  });
  /* hDoor {i}: open or shut an H door (any mode, anyone alive beside it) */
  socket.on('hDoor', (d) => {
    const p = players.get(socket.id); if (!p || !p.alive || !room.hdoors) return;
    const D = room.hdoors[(d && d.i) | 0]; if (!D || !hdoorNear(D, p)) return;
    const C = room.map.mission && room.map.mission.collapse;
    if (room.cz && room.cz.on && C && collapseCut(C, Object.assign({}, D.r, D.shut))) return;   // buried with the lab (stage 3)
    if (D.open){ if (hdoorBlocked(room, D)) return; D.open = false; D.r.miny = D.shut.miny; D.r.maxy = D.shut.maxy; }
    else { D.open = true; D.r.miny = -60; D.r.maxy = -59; }
    hdoorsSend(room);
  });
  /* mKey (绿洲镇 stage 5): pick up 哈姆克's key where he fell (or where its team dropped it) */
  socket.on('mKey', () => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.fuses) return;
    const k = room.mission.key;
    if (!k || k.team || k.gone || !p.team) return;
    if (Math.hypot(p.x - k.x, p.z - k.z) > MISSION.grab || Math.abs((p.y || 0) - k.y) > 2.2) return;
    k.team = p.team; k.last = null;
    missionSend(room, { keyBy: p.name, team: p.team });
  });
  /* mLoot {i} (绿洲镇 stage 1): pick up a piece of lab loot */
  socket.on('mLoot', (d) => {
    const p = players.get(socket.id); if (!missionOK(p) || !room.mission.loot) return;
    const L = room.mission.loot[(d && d.i) | 0];
    if (!L || L.gone || L.by || !missionTookBy(room, p)) return;
    if (Math.hypot(p.x - L.x, p.z - L.z) > MISSION.grab || Math.abs((p.y || 0) - L.y) > 2.2) return;
    L.by = p.id;
    missionSend(room, { loot: p.name });
  });
  /* THE DATA RUN's asks (the Power Station). dTake: take the mission at the
     control room. dGrab {i}: a quick site, or i = -1 the dropped data. dUse
     {i}: start holding at a download site, or i = -2 the copy. dStop: let go. */
  const dataOK = p => missionOK(p) && room.mission.type === 'data' && p.team;
  /* CONNECT (stage 3): two teams close to each other become allies. One
     presses Connect near a player of the other team; that team is asked,
     and when one of them presses it back (within ALLY.askMs) they are
     allied for the rest of the run: no damage between them, each on the
     other's map, the keycard's gate opens for both, and a win is shared. */
  socket.on('ally', () => {
    const p = players.get(socket.id), R = room.run;
    if (!p || !p.alive || p.out || !p.team || room.mode !== 'mission' || !R || match.phase !== 'live') return;
    const now = Date.now();
    const near = humansOf(room).filter(q => q.alive && !q.out && q.team && q.team !== p.team && !allied(room, p.team, q.team)
      && Math.hypot(q.x - p.x, q.z - p.z) <= ALLY.range && Math.abs((q.y || 0) - (p.y || 0)) < 3)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!near) return;
    const them = near.team, back = R.asks[them + '>' + p.team];
    if (back && now - back < ALLY.askMs) {
      R.allies.push([p.team, them]); delete R.asks[them + '>' + p.team]; delete R.asks[p.team + '>' + them];
      runSend(room, { allied: [p.team, them] });
      return;
    }
    const was = R.asks[p.team + '>' + them];
    R.asks[p.team + '>' + them] = now;
    if (!was || now - was > 3000) for (const q of humansOf(room)) if (q.team === them || q.team === p.team) io.to(q.id).emit('run', Object.assign(runState(room), { ask: { from: p.team, to: them, by: p.name } }));
  });
  socket.on('dTake', () => {
    const p = players.get(socket.id); if (!dataOK(p)) return;
    const m = room.mission;
    if (m.team || m.drop || m.gone || !dataAt(p, room.map.mission.start)) return;
    m.team = p.team; m.last = { x: p.x, y: p.y || 0, z: p.z };
    missionSend(room, { took: p.team, by: p.name });
  });
  socket.on('dGrab', (d) => {
    const p = players.get(socket.id); if (!dataOK(p)) return;
    const m = room.mission, i = d && d.i | 0;
    if (i === -3) {                                                    // TxF's keycard: any team may take it
      const k = m.key;
      if (!k || k.team || k.gone || !dataAt(p, k, DATA.dropGrab)) return;
      k.team = p.team; k.last = { x: p.x, y: p.y || 0, z: p.z };
      missionSend(room, { keyBy: p.team, by: p.name });
      return;
    }
    if (i === -1) {                                                    // the dropped data: the mission is yours now
      if (!m.drop || m.team || !dataAt(p, m.drop, DATA.dropGrab)) return;
      m.drop = null; m.team = p.team; m.last = { x: p.x, y: p.y || 0, z: p.z };
      missionSend(room, { recovered: p.team, by: p.name });
      return;
    }
    const s = room.map.mission.sites[i];
    if (!s || s.kind !== 'grab' || m.got[i] || p.team !== m.team || !dataAt(p, s)) return;
    m.got[i] = 1; m.held.push(i);
    missionSend(room, { got: i, by: p.name });
  });
  socket.on('dUse', (d) => {
    const p = players.get(socket.id); if (!dataOK(p)) return;
    const m = room.mission, i = d && d.i | 0, now = Date.now();
    if (p.team !== m.team || p.dUse || m.done || m.gone) return;
    if (i === -2) { if (m.held.length < m.got.length || !dataAt(p, room.map.mission.start)) return; }
    else { const s = room.map.mission.sites[i]; if (!s || s.kind !== 'dl' || m.got[i] || !dataAt(p, s)) return; }
    for (const q of players.values()) if (q.dUse && q.dUse.i === i) return;   // one at a time at each place
    p.dUse = { i, at: now };
    missionSend(room, { holding: i, by: p.name });
  });
  socket.on('dStop', () => { const p = players.get(socket.id); if (p && p.dUse) dataHoldEnd(room, p, Date.now()); });
  socket.on('reload', (d) => {
    const p = players.get(socket.id); if (!p || !p.alive) return;
    const slot = d && (d.w | 0), g = GUNS[slot];
    if (!g || !p.guns.includes(slot)) return;
    const now = Date.now();
    settleReload(p, now);
    if (p.reloadAt) return;                       // already reloading
    const a = ammoOf(p, slot);
    if (a.mag >= g.magMax || a.reserve <= 0) return;
    /* The zone reloads faster. The client shortens its own HUD copy by the
       same ZONE.reloadMul, but this is the clock that decides when you can
       fire again -- leave it out and the bar finishes early while the gun is
       still refused. */
    const rms = g.reloadMs * (p.zoneUntil > now ? ZONE.reloadMul : 1);
    p.reloadAt = now + rms; p.reloadSlot = slot;
  });

  socket.on('disconnect', () => {
    const p = players.get(socket.id);
    /* Hold their score for a minute in case this was a reload or a throttled
       background tab rather than someone actually leaving. Nothing is held
       once the match itself is over or has not started. */
    if (p && p.tok && match.phase !== 'waiting')
      parked.set(p.tok, { wins: p.wins || 0, money: p.money, guns: p.guns,
                          name: p.name, at: Date.now() });
    if (p) missionDrop(room, p);
    if (p && p.dUse) dataHoldEnd(room, p, Date.now());
    players.delete(socket.id);
    for (let i = room.robots.length - 1; i >= 0; i--) if (room.robots[i].owner === socket.id) room.robots.splice(i, 1);
    console.log(`[-] ${player.name} left ${room.id} (${humanCount(room)} online)`);
  });
});
function normalize(x, y, z) { const l = Math.hypot(x, y, z) || 1; return { x:x/l, y:y/l, z:z/l }; }
/* Where a player's BODY is, which is not always where their feet are: leaning
   slides them up to 0.45m sideways. Every aim test goes through these, so a
   peeking player can be shot at where they actually appear. The right vector
   matches the client's: rgt = (cos yaw, -sin yaw). */
function aimX(p) { return p.x + Math.cos(p.yaw || 0) * (p.lo || 0); }
function aimZ(p) { return p.z - Math.sin(p.yaw || 0) * (p.lo || 0); }

/* ---------------------------- Lag compensation ----------------------------
   Shots were tested against where each player had LAST REPORTED being, but
   the shooter was aiming at where their own screen drew them, and those are
   not the same place. The client predicts a remote player forward from their
   measured velocity, while the server's copy is already one packet plus one
   network trip old — so against a sprinting target the two disagreed by
   half a metre or more and perfectly-aimed shots passed straight through.

   So each player's recent positions are kept, and a shot is tested against
   where everyone WAS at the moment the shooter saw them. Working that moment
   out: the client draws a target extrapolated to (its last snapshot + age +
   1/REMOTE_EASE), the shot then takes one trip to reach us, so what they saw
   sits REWIND_LEAD ms after a full round trip ago. The client's forward
   prediction is why we give some of the rewind back rather than rewinding by
   the whole round trip.

   Capped at 200ms: beyond that someone on a bad line would be shooting at
   ghosts, and their victims would die behind cover they reached ages ago. */
const LAGCOMP = { historyMs: 500, maxRewindMs: 200, lead: 45 };
function recordHistory(room, now) {
  for (const p of room.players.values()) {
    (p.hist || (p.hist = [])).push({ t: now, x: p.x, y: p.y || 0, z: p.z,
                                     yaw: p.yaw || 0, lo: p.lo || 0, st: p.st || 0 });
    while (p.hist.length > 1 && now - p.hist[0].t > LAGCOMP.historyMs) p.hist.shift();
  }
}
/* How far back this shooter's view of the world is. */
function rewindFor(p) {
  return Math.max(0, Math.min(LAGCOMP.maxRewindMs, (p.rtt || 0) - LAGCOMP.lead));
}
/* Where a player was at time t, interpolated between the two samples either
   side of it. Falls back to the present when we have nothing that old. */
function stateAt(p, t) {
  const h = p.hist;
  if (!h || !h.length) return { x: aimX(p), z: aimZ(p), y: p.y || 0, st: p.st || 0 };
  /* Asking for "now" or later means no rewind is wanted, so use the LIVE
     position rather than the newest sample. History is only written once a
     tick, so that sample can be 50ms stale — at a hard strafe that is over
     half a metre, and it would make a fast connection aim worse than a slow
     one, which is exactly backwards. */
  if (t >= h[h.length-1].t) {
    /* No rewind wanted, so carry the last packet forward to the instant
       asked for, capped so a dropped packet cannot fling a hitbox across the
       room. This is the mirror of the client's own prediction. */
    const ahead = Math.min(Math.max(0, (t - (p.stateAt || t)) / 1000), 0.06);
    let ex = (p.vx || 0) * ahead, ez = (p.vz || 0) * ahead;
    const far = Math.hypot(ex, ez);          // never guess further than half a metre
    if (far > 0.5) { ex *= 0.5/far; ez *= 0.5/far; }
    return { x: aimX(p) + ex, z: aimZ(p) + ez, y: p.y || 0, st: p.st || 0 };
  }
  for (let i = h.length - 1; i > 0; i--) {
    const b = h[i], a = h[i-1];
    if (t >= a.t && t <= b.t) {
      const k = (b.t - a.t) ? (t - a.t) / (b.t - a.t) : 0;
      const x = a.x + (b.x - a.x)*k, z = a.z + (b.z - a.z)*k, y = a.y + (b.y - a.y)*k;
      const yaw = a.yaw, lo = a.lo + (b.lo - a.lo)*k;
      return { x: x + Math.cos(yaw)*lo, z: z - Math.sin(yaw)*lo, y, st: a.st };
    }
  }
  const o = h[0];
  return { x: o.x + Math.cos(o.yaw)*o.lo, z: o.z - Math.sin(o.yaw)*o.lo, y: o.y, st: o.st };
}

/* A live player's body, as a box, for a grenade to bounce off. Boxes rather
   than spheres so the same rayBoxHit that handles cover handles a chest,
   and the same lean-aware aimX/aimZ the shot tests use, so what stops a
   frag is where the player actually is. The THROWER is skipped: their own
   body sits around the spawn point and would swat every throw out of the
   air as it left their hand. */
function bodyBoxes(room, exceptId) {
  const out = [], r = GRENADE.bodyR;
  for (const p of room.players.values()) {
    if (!p.alive || p.id === exceptId) continue;
    const x = aimX(p), z = aimZ(p), feet = p.y || 0;
    out.push({ minx: x-r, maxx: x+r, minz: z-r, maxz: z+r,
               miny: feet, maxy: feet + (BODY_H[p.st | 0] || BODY_H[0]) });
  }
  return out;
}

/* ---- 加尼耶 ---- his charges and the 战车: ms until each is back, -1 while
   it is out; `no` when there was no room to put it down */
function sendGarn(room, p, now, no) {
  const q = (a, cd) => a.map(t => t + cd - now).filter(ms => ms > 0);
  io.to(p.id).emit('garn', { flareQ: q(p.gFlares, GARN.flare.cdMs), mineQ: q(p.gMines, GARN.emp.cdMs),
    tank: room.robots.some(r => r.owner === p.id && r.kind === 'tank' && r.alive) ? -1 : Math.max(0, p.tankReadyAt - now), no: no ? 1 : 0 });
}
/* An EMP mine on a player: no abilities for `ms` (the gate at the top of the
   connection), and the ones running stop. The gun and movement are untouched.
   Soldiers and bosses only take its damage. */
function empPlayer(room, t, ms, now) {
  if (t.npc || t.boss || t.hamke) return;
  t.empUntil = now + ms; t.laserOn = false;
  if (t.zoneUntil > now) t.zoneUntil = now;
  if (t.focusUntil > now) t.focusUntil = now;
  if (t.strikeUntil > now) t.strikeUntil = now;
  if (t.gCloakUntil > now) { ghostShow(t, now); sendGhost(t, now); }                    // 信标 is seen again
  if (t.wRageUntil > now || t.wLightOn) {                                                // 典狱长's Enhance and searchlight
    if (t.wRageUntil > now) { t.wRageUntil = now; t.wRageAt = now + WARDEN.rage.cdMs; }
    if (t.wLightOn) wardenLightOff(room, t, now);
    sendWarden(t, now);
  }
  if (t.agent === 'sineva') {                                                             // SINEVA's shields and rage
    if (t.svSh > 0) t.svShAt = now + SINEVA.shield.cdMs;
    if (t.svRageUntil > now) t.svRageAt = now + SINEVA.rage.cdMs;
    svClear(t);
  }
  io.to(t.id).emit('gemped', { ms });
}
/* ---- 曼巴 ---- what his darts and smoke leave on a player. Soldiers and
   bosses take the poison's damage and nothing else (Jack, 2026-12-22). */
/* ======================= SINEVA 深蓝 (robots.js SINEVA) ======================= */
const svRaging = (p, now) => !!p && p.agent === 'sineva' && p.svRageUntil > now;
const svBusy = (p, now) => p.agent === 'sineva' && (!!p.svCh || p.svPressUntil > now);
/* dead, out or a new round: nothing on him any more. `fresh` (a new round) gives the charges back too */
function svClear(p, fresh) {
  if (p.agent !== 'sineva') return;
  if (p.svRageUntil && p.hp > maxHpOf(p)) p.hp = maxHpOf(p);
  p.svSh = 0; p.svPressUntil = 0; p.svCh = null; p.svRageUntil = 0;
  if (fresh) { p.svShAt = 0; p.svShots = []; p.svRageAt = 0; }
  svSend(p, Date.now());
}
/* his HUD: everything as ms left */
function svSend(p, now) {
  io.to(p.id).emit('sineva', {
    sh: Math.round(p.svSh * 10) / 10, shIn: Math.max(0, p.svShAt - now), press: Math.max(0, p.svPressUntil - now),
    wallQ: p.svShots.map(t => t + SINEVA.wall.cdMs - now).filter(ms => ms > 0),
    ch: p.svCh ? Math.max(1, p.svCh.until - now) : 0, chHp: p.svCh ? Math.round(p.svCh.hp) : 0,
    rage: Math.max(0, p.svRageUntil - now), rageIn: Math.max(0, p.svRageAt - now) });
}
/* what a hit leaves after his rage and his chest shield: call it with any damage, everyone else gets it back unchanged */
function svTake(t, dmg) {
  if (t.agent !== 'sineva' || !(dmg > 0)) return dmg;
  const now = Date.now();
  if (svRaging(t, now)) dmg *= SINEVA.rage.take;
  if (!(t.svSh > 0)) return dmg;
  const a = Math.min(t.svSh, dmg); t.svSh -= a;
  if (t.svSh < 0.01) { t.svSh = 0; t.svShAt = now + SINEVA.shield.cdMs; }
  svSend(t, now);
  return dmg - a;
}
/* a hit from `from` {x, z}: the shield he charges behind takes it if it comes from the front; what is left goes on to him */
const svGuards = (t, from) => { if (!t.svCh) return false; const dx = from.x - t.x, dz = from.z - t.z, d = Math.hypot(dx, dz);
  return !(d > 1e-3 && (-Math.sin(t.yaw || 0) * dx - Math.cos(t.yaw || 0) * dz) / d < SINEVA.charge.frontCos); };
function svFront(room, t, dmg, from) {
  if (!(dmg > 0) || !svGuards(t, from)) return dmg;
  const c = t.svCh, a = Math.min(c.hp, dmg); c.hp -= a;
  io.to(room.id).emit('sguard', { id: t.id, broke: c.hp <= 0 ? 1 : 0 });
  if (c.hp <= 0) t.svCh = null;
  svSend(t, Date.now());
  return dmg - a;
}
/* in his rage he feels who hit him */
function svFelt(t, byId) { if (svRaging(t, Date.now())) io.to(t.id).emit('ssense', { id: byId }); }

/* ---- the wall ---- */
const svWallList = room => room.walls.map(w => ({ id: w.id, by: w.by, x: +w.x.toFixed(2), y: +w.y.toFixed(2), z: +w.z.toFixed(2), yaw: +w.yaw.toFixed(3), hp: w.hp.map(h => Math.ceil(h)) }));
const svWallsSend = room => io.to(room.id).emit('swalls', svWallList(room));
function svHalfOff(room, w, i) {
  for (const r of w.rects[i]) for (const list of [room.rects, room.rayBoxes]) { const k = list.indexOf(r); if (k >= 0) list.splice(k, 1); }
  w.rects[i] = [];
}
function svWallOff(room, w) { svHalfOff(room, w, 0); svHalfOff(room, w, 1); const k = room.walls.indexOf(w); if (k >= 0) room.walls.splice(k, 1); }
function svWallsClear(room) { if (!room.walls.length) return; for (const w of room.walls.slice()) svWallOff(room, w); svWallsSend(room); }
let svWallSeq = 0;
function svWallSet(room, g, now) {
  const W = SINEVA.wall, mine = room.walls.filter(w => w.by === g.by);
  if (mine.length >= W.up) svWallOff(room, mine[0]);                    // a third: the oldest goes
  const w = { id: ++svWallSeq, by: g.by, x: g.x, y: groundAt(room, g.x, g.z, g.y + 0.1), z: g.z, yaw: g.yaw, hp: [W.half, W.half], until: now + W.ms };
  w.rects = ROBOTS.sinevaWallRects(w.x, w.y, w.z, w.yaw);
  w.rects.forEach((list, half) => { for (const r of list) { r.sw = w; r.half = half; room.rects.push(r); room.rayBoxes.push(r); } });
  room.walls.push(w); noiseMade(room, g.by, now);
  svWallsSend(room);
}
function svWallHurt(room, w, half, dmg, by) {
  if (!(dmg > 0) || !(w.hp[half] > 0)) return;
  const owner = room.players.get(w.by);
  if (by && (by.id === w.by || (owner && mates(room, by, owner)))) return;   // his own side's fire stops at it and does it no harm
  w.hp[half] -= dmg;
  if (w.hp[half] > 0) { io.to(room.id).emit('swallhit', { id: w.id, half, hp: Math.ceil(w.hp[half]) }); return; }
  w.hp[half] = 0; svHalfOff(room, w, half);
  if (w.hp[0] <= 0 && w.hp[1] <= 0) svWallOff(room, w);
  svWallsSend(room);
}
/* a shot that stopped `far` metres out (or went toward the body `at`): if a wall of his is what stopped it, it takes the damage */
function svWallShot(room, by, o, dir, far, dmg, kind, at) {
  if (!room.walls.length) return false;
  if (at) { const dx = aimX(at) - o.x, dy = (at.y || 0) + 1.1 - o.y, dz = aimZ(at) - o.z; far = Math.hypot(dx, dy, dz) || 1; dir = { x: dx / far, y: dy / far, z: dz / far }; }
  let t = Infinity, hit = null;
  for (const w of room.walls) for (const list of w.rects) for (const r of list) { const h = rayBoxHit(o, dir, r); if (h && h.t < t && h.t <= far + 0.02) { t = h.t; hit = r; } }
  if (!hit) return false;
  svWallHurt(room, hit.sw, hit.half, dmg * (kind === 'fire' ? 2 : 1), by);
  return true;
}
/* how far along a ray the first of his walls is, if it is nearer than `far` */
function svWallT(room, o, dir, far) {
  let t = Infinity;
  for (const w of room.walls) for (const list of w.rects) for (const r of list) { const h = rayBoxHit(o, dir, r); if (h && h.t < t && h.t < far) t = h.t; }
  return t;
}
function svWallBetween(room, a, b) {
  if (!room.walls.length) return false;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, dir = { x: dx / d, y: dy / d, z: dz / d };
  for (const w of room.walls) for (const list of w.rects) for (const r of list) { const h = rayBoxHit(a, dir, r); if (h && h.t > 0.05 && h.t < d) return true; }
  return false;
}
/* the halves within `R` of a blast, and how far each is from it */
function svWallsNear(room, o, R) {
  const out = [];
  for (const wall of room.walls) wall.rects.forEach((list, half) => {
    let d = Infinity;
    for (const r of list) d = Math.min(d, Math.hypot(o.x - Math.max(r.minx, Math.min(o.x, r.maxx)), o.y - Math.max(r.miny, Math.min(o.y, r.maxy)), o.z - Math.max(r.minz, Math.min(o.z, r.maxz))));
    if (d < R) out.push({ wall, half, d });
  });
  return out;
}
function svWallAt(room, x, z, pad) {
  for (const w of room.walls) if (w.y < 1.2) for (const list of w.rects) for (const r of list) if (x > r.minx - pad && x < r.maxx + pad && z > r.minz - pad && z < r.maxz + pad) return true;
  return false;
}

/* ---- his blows: the bash behind the shield, the gun strike and the kick ---- */
/* thrown `dist` metres along (hx, hz), stopping short of anything solid; the client slides them there (aircharge.js) */
function svKnock(room, t, hx, hz, dist, now) {
  const feet = t.y || 0, k = { x: hx, y: 0, z: hz }; let go = dist;
  for (const hgt of [0.45, 1.4]) { const from = { x: t.x, y: feet + hgt, z: t.z };
    for (const r of room.rayBoxes) { const h = rayBoxHit(from, k, r); if (h && h.t >= 0 && h.t - 0.5 < go) go = Math.max(0, h.t - 0.5); } }
  if (go < 0.05) return;
  const pos = { x: t.x + hx * go, z: t.z + hz * go };
  resolveBody(room, pos, feet, t.st || 0);
  t.x = pos.x; t.z = pos.z;
  t.tp = (t.tp || 0) + 1; t.moveAt = 0; t.vx = 0; t.vz = 0; t.stateAt = 0; if (t.hist) t.hist.length = 0;
  t.moveBonus = 8; t.moveBonusUntil = now + 1200; t.moveBudget = (t.moveBudget || 0) + 4;
  io.to(t.id).emit('acknock', { tp: t.tp, x: +pos.x.toFixed(2), y: +feet.toFixed(2), z: +pos.z.toFixed(2), bx: +(t.x - hx).toFixed(2), bz: +(t.z - hz).toFixed(2), shock: 0 });
}
/* one blow by p at whoever is nearest in front of him; true if it landed */
function svBlow(room, p, B, reach, arc, now, kind) {
  const o = { x: p.x, y: (p.y || 0) + 1.25, z: p.z }, dir = { x: -Math.sin(p.yaw || 0), z: -Math.cos(p.yaw || 0) }, when = now - rewindFor(p);
  let best = null, bd = Infinity;
  const tryT = (x, y, z, ref, robot) => {
    const dx = x - o.x, dy = y - o.y, dz = z - o.z, flat = Math.hypot(dx, dz), d = Math.hypot(dx, dy, dz) || 1;
    if (flat > reach || dy > 1.9 || dy < -(B.drop || 1.9) || flat >= bd) return;
    if (flat > 0.5 && (dx * dir.x + dz * dir.z) / flat < arc) return;
    const to = { x: dx / d, y: dy / d, z: dz / d };
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, to, r); if (h && h.t > 0.1 && h.t < d) return; }
    bd = flat; best = { ref, robot };
  };
  for (const t of room.players.values()) { if (!t.alive || t.id === p.id || mates(room, p, t)) continue; const h = stateAt(t, when); tryT(h.x, h.y + (t.st === 2 ? 0.35 : 1.0), h.z, t, false); }
  for (const r of room.robots) if (!spares(r, p.id) && r.alive) tryT(r.x, ROBOTS.robotCenterY(r), r.z, r, true);
  const at = best && best.ref;                                          // t: who, and where the blow met them
  io.to(room.id).emit('sblow', Object.assign({ id: p.id, k: kind, hit: best ? 1 : 0 }, at ? { t: best.robot ? undefined : at.id, x: +at.x.toFixed(2), y: +(best.robot ? ROBOTS.robotCenterY(at) : (at.y || 0) + 1.1).toFixed(2), z: +at.z.toFixed(2), yaw: +(p.yaw || 0).toFixed(3) } : {}));
  if (!best) { svWallShot(room, p, o, { x: dir.x, y: 0, z: dir.z }, reach, B.dmg); return false; }
  if (best.robot) { shootRobot(room, best.ref, B.dmg, p, best.ref.x, ROBOTS.robotCenterY(best.ref), best.ref.z); return true; }
  const t = best.ref;
  t.hp -= soak(t, svFront(room, t, B.dmg, p), false, p, true); hitBy(t, p.id);
  io.to(room.id).emit('impact', { x: t.x, y: (t.y || 0) + 1.1, z: t.z, head: false, zone: 'torso', by: p.id });
  io.to(t.id).emit('hurt', { x: p.x, z: p.z });
  if (t.hp <= 0 && t.alive) {
    eliminate(room, t, true); p.kills++; t.deaths++;
    io.to(room.id).emit('kill', { by: p.name, byId: p.id, victim: t.name, head: false });
    return true;
  }
  if (t.npc || t.boss || t.hamke) return true;                          // soldiers and bosses: the damage only
  let hx = t.x - p.x, hz = t.z - p.z; const d = Math.hypot(hx, hz);
  if (d < 0.05) { hx = dir.x; hz = dir.z; } else { hx /= d; hz /= d; }
  t.dazeUntil = Math.max(t.dazeUntil || 0, now + B.stunMs);
  io.to(t.id).emit('daze', { ms: B.stunMs, x: p.x, z: p.z, soft: 1 });  // soft: no white flash
  svKnock(room, t, hx, hz, B.knock, now);
  return true;
}
function svTick(room, now, dt) {
  for (const p of room.players.values()) {
    if (p.agent !== 'sineva' || !p.alive) continue;
    if (p.svPressUntil && now >= p.svPressUntil) { p.svPressUntil = 0; p.svSh = SINEVA.shield.hp; svSend(p, now); }
    if (p.svCh && (now >= p.svCh.until || room.match.phase !== 'live')) { p.svCh = null; svSend(p, now); }
    if (p.svRageUntil && now >= p.svRageUntil) { p.svRageUntil = 0; if (p.hp > maxHpOf(p)) p.hp = maxHpOf(p); svSend(p, now); }
  }
  if (!room.walls.length) return;
  for (const w of room.walls.slice()) {
    if (now >= w.until) { svWallOff(room, w); svWallsSend(room); continue; }
    /* fire at its foot eats it, twice a second */
    if (now < (w.burnAt || 0)) continue; w.burnAt = now + 500;
    for (const half of [0, 1]) if (w.hp[half] > 0) {
      const s = half ? 1 : -1, cx = w.x + Math.cos(w.yaw) * s * SINEVA.wall.w / 4, cz = w.z - Math.sin(w.yaw) * s * SINEVA.wall.w / 4;
      const f = room.fires.find(f => f.at <= now && Math.abs((f.y || 0) - w.y) < 1.2 && Math.hypot(f.x - cx, f.z - cz) < (f.r || FIRE.radius));
      if (f) svWallHurt(room, w, half, SINEVA.wall.fireDps / 2, room.players.get(f.by));
    }
  }
}

function mambaClear(p) { ghostClear(p); p.empUntil = 0; p.mPoison = null; p.mHeal = null; p.giddyTold = 0; p.boostY = undefined; p.wRageUntil = 0; p.wLightUntil = 0; }   // and 典狱长's: Enhance ends, the light goes off on the next tick
function mambaHeal(t, now) {
  const H = MAMBA.sting.heal, max = maxHpOf(t);
  if (t.hp < max) t.hp = Math.min(max, t.hp + H.now);
  t.mHeal = { left: H.ticks, next: now + H.everyMs };
  io.to(t.id).emit('mheal', { ms: H.ticks * H.everyMs });
}
function mambaPoison(t, byId, head, now) {
  const self = t.id === byId, P = self ? MAMBA.sting.self : MAMBA.sting.poison;
  t.mPoison = { by: byId, per: P.per, left: P.ticks, every: P.everyMs, next: now + P.everyMs };
  if (!(t.npc || t.boss || t.hamke))
    io.to(t.id).emit('mpoison', { ms: P.ticks * P.everyMs, self: self ? 1 : 0, blind: head && !self ? MAMBA.sting.blindMs : 0 });
}
function mambaTick(room, now) {
  const players = room.players, S = MAMBA.smoke;
  for (let i = room.giddy.length - 1; i >= 0; i--) if (room.giddy[i].until <= now) room.giddy.splice(i, 1);
  if (room.match.phase !== 'live') return;
  for (const t of players.values()) {
    if (!t.alive) continue;
    const H = t.mHeal;
    if (H && now >= H.next) {
      const max = maxHpOf(t); if (t.hp < max) t.hp = Math.min(max, t.hp + MAMBA.sting.heal.per);
      H.next += MAMBA.sting.heal.everyMs; if (--H.left <= 0) t.mHeal = null;
    }
    if (!(t.npc || t.boss || t.hamke)) for (const c of room.giddy) {
      const y = t.y || 0, by = players.get(c.by);
      if (c.by === t.id || mates(room, by, t) || y < c.y - 1.5 || y > c.y + S.top || Math.hypot(t.x - c.x, t.z - c.z) > S.radius) continue;
      if (now - (t.giddyTold || 0) >= 250) { t.giddyTold = now; io.to(t.id).emit('mgiddy', { ms: S.lingerMs }); }   // renewed while they stand in it
      break;
    }
    const P = t.mPoison;
    if (P && now >= P.next) {
      P.next += P.every; if (--P.left <= 0) t.mPoison = null;
      t.hp -= soak(t, P.per, true); hitBy(t, P.by, true);
      if (t.hp <= 0 && t.alive) {
        const killer = players.get(P.by), own = P.by === t.id;
        eliminate(room, t, true); t.deaths++;
        if (killer && !own) killer.kills++;
        io.to(room.id).emit('kill', { by: killer ? killer.name : 'poison', byId: own ? null : P.by, victim: t.name, head: false });
      }
    }
  }
}
/* ---- 信标 (2026-12-25) ---- */
function sendGhost(p, now) {
  const q = (a, cd) => a.map(t => t + cd - now).filter(ms => ms > 0);
  io.to(p.id).emit('ghost', { on: Math.max(0, p.gCloakUntil - now), at: Math.max(0, p.gCloakAt - now),
    smokeQ: q(p.gSmokes, GHOST.smoke.cdMs), spikeQ: q(p.gSpikes, GHOST.spike.cdMs) });
}
/* seen again before the 3s were up: the cooldown runs from here */
function ghostShow(p, now) { if (p.gCloakUntil > now) { p.gCloakUntil = 0; p.gCloakAt = now + GHOST.cloak.cdMs; } }
function ghostClear(p) { ghostShow(p, Date.now()); p.gSpike = null; p.gPluckAt = 0; }
/* unseen, for a soldier, a boss or a machine looking from `eye` */
function ghostHid(t, eye) {
  return t.gCloakUntil > Date.now() && Math.hypot(t.x - eye.x, (t.y || 0) + 1.1 - eye.y, t.z - eye.z) > GHOST.cloak.nearM;
}
/* nothing solid between the launcher and the point */
function ghostOpen(room, o, q) {
  const d = Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z); if (d < 0.05) return true;
  const dir = { x: (q.x - o.x) / d, y: (q.y - o.y) / d, z: (q.z - o.z) / d };
  for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < d - 0.05) return false; }
  return true;
}
function ghostTick(room, now) {
  if (room.match.phase !== 'live') return;
  for (const t of room.players.values()) {
    const K = t.gSpike; if (!t.alive || !K) continue;
    const out = t.gPluckAt && now - t.gPluckAt >= GHOST.spike.pluckMs;
    if (!out && now >= K.next) {
      K.next += GHOST.spike.everyMs; K.left--;
      if (t.hp > 1) { t.hp = Math.max(1, t.hp - GHOST.spike.per); hitBy(t, K.by); }   // straight to health, and never the last of it
    }
    if (out || K.left <= 0) { t.gSpike = null; t.gPluckAt = 0; io.to(room.id).emit('gfree', { id: t.id, out: out ? 1 : 0 }); }
  }
}
/* the canister opens where it lies */
function smokeOpen(room, g) {
  io.to(room.id).emit('gsmokefx', { x: +g.x.toFixed(2), y: +Math.max(0, g.y - 0.08).toFixed(2), z: +g.z.toFixed(2) });
}
/* ---- 典狱长 ---- */
function sendWarden(p, now) {
  io.to(p.id).emit('warden', { collar: Math.max(0, p.wCollarAt - now), rage: Math.max(0, p.wRageUntil - now), rageAt: Math.max(0, p.wRageAt - now),
    light: p.wLightOn ? Math.max(0, p.wLightUntil - now) : 0, lightAt: p.wLightOn ? 0 : Math.max(0, p.wLightAt - now) });
}
/* only people are slowed: soldiers and bosses take damage and nothing else */
const wardenSlow = (t, S) => { if (!(t.npc || t.boss || t.hamke)) io.to(t.id).emit('wslow', { k: S.slowMul, ms: S.slowMs }); };
/* Iron Grip: his gun or blade hit someone (told a few times a second at most) */
function wardenGrip(p, t, now) {
  if (p.agent !== 'warden' || !t.alive || t.hp <= 0 || now - (t.wGripAt || 0) < 100) return;
  t.wGripAt = now; wardenSlow(t, WARDEN.grip);
}
function wardenLightOff(room, p, now) {
  p.wLightOn = false; p.wLightUntil = 0; p.wLightAt = now + WARDEN.light.cdMs;
  io.to(room.id).emit('wbeam', { id: p.id, off: 1 });
}
function wardenHurt(room, t, dmg, p, at, now) {
  t.hp -= soak(t, svFront(room, t, dmg, p), false, p); hitBy(t, p.id);
  io.to(t.id).emit('hurt', { x: p.x, z: p.z });
  io.to(room.id).emit('impact', { x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2), head: false, zone: 'torso', by: p.id });
  if (t.hp <= 0 && t.alive) {
    eliminate(room, t, true); p.kills++; t.deaths++;
    io.to(room.id).emit('kill', { by: p.name, byId: p.id, victim: t.name, head: false });
  }
}
function wardenTick(room, now, dt) {
  const players = room.players, C = WARDEN.collar, L = WARDEN.light;
  /* the collar: no gravity, bending a little toward an enemy it could reach; a
     wall, a machine or the floor stops it, a teammate lets it by, the first
     enemy wears it. Where it breaks it shocks the enemies around it. */
  for (let i = room.collars.length - 1; i >= 0; i--) {
    const c = room.collars[i], p = players.get(c.by), step = Math.min(C.speed * dt, c.left), o = { x: c.x, y: c.y, z: c.z }, dir = { x: c.dx, y: c.dy, z: c.dz };
    if (!p || room.match.phase !== 'live') { room.collars.splice(i, 1); continue; }
    const seen = []; for (const t of players.values()) { if (!t.alive || t === p || mates(room, p, t) || ghostHid(t, o)) continue;   // it cannot follow 信标 unseen
      const q = { x: aimX(t), y: (t.y || 0) + (BODY_H[t.st | 0] || BODY_H[0]) * 0.6, z: aimZ(t) }; if (wardenClear(room, o, q)) seen.push(q); }
    if (ROBOTS.wardenSteer(o, dir, seen, dt)) { c.dx = dir.x; c.dy = dir.y; c.dz = dir.z;
      if (now >= (c.toldAt || 0)) { c.toldAt = now + 50; io.to(room.id).emit('wcturn', { id: c.id, by: c.by, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), dx: +dir.x.toFixed(4), dy: +dir.y.toFixed(4), dz: +dir.z.toFixed(4) }); } }
    let best = Infinity, who = null, onWall = false;       // onWall: SINEVA's
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < best) { best = h.t; onWall = !!r.sw; } }
    const rHit = robotOnRay(room, c.by, o, dir, Math.min(best, step)); if (rHit) { best = rHit.t; onWall = false; }
    if (dir.y < 0) best = Math.min(best, o.y / -dir.y);
    for (const t of players.values()) {
      if (!t.alive || t === p || mates(room, p, t)) continue;
      const x = aimX(t), z = aimZ(t), y = t.y || 0, h = rayBoxHit(o, dir, { minx: x - C.bodyR, maxx: x + C.bodyR, minz: z - C.bodyR, maxz: z + C.bodyR, miny: y, maxy: y + (BODY_H[t.st | 0] || BODY_H[0]) });
      if (h && h.t < best) { best = h.t; who = t; onWall = false; }
    }
    if (onWall && best <= step) svWallShot(room, p, o, dir, best, C.dmg);
    const end = best <= step, go = end ? Math.max(0, best) : step;
    c.x += dir.x * go; c.y += dir.y * go; c.z += dir.z * go; c.left -= go;
    if (!end && c.left > 0) continue;
    room.collars.splice(i, 1); if (!end) who = null;
    io.to(room.id).emit('wcend', { id: c.id, by: c.by, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), t: who ? who.id : null });
    /* the shock: everyone near who is not behind something, a step back from what it hit */
    const S = C.shock, b = { x: c.x - dir.x * 0.1, y: Math.max(0.1, c.y - dir.y * 0.1), z: c.z - dir.z * 0.1 };
    const near = [...players.values()].filter(t => { if (!t.alive || t === p || t === who || mates(room, p, t)) return false;
      const y = t.y || 0, h = BODY_H[t.st | 0] || BODY_H[0], q = { x: aimX(t), y: Math.max(y + 0.2, Math.min(y + h - 0.1, b.y)), z: aimZ(t) };
      return Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z) <= S.radius && (wardenClear(room, b, q) || wardenClear(room, b, { x: q.x, y: y + h - 0.15, z: q.z })); });
    if (who) near.unshift(who);
    for (const t of near) {
      if (!(t.npc || t.boss || t.hamke)) io.to(t.id).emit('wshock', { ms: t === who ? C.slowMs : S.slowMs });
      wardenHurt(room, t, t === who ? C.dmg : S.dmg, p, t === who ? c : { x: aimX(t), y: (t.y || 0) + 1.1, z: aimZ(t) }, now);
    }
  }
  for (const p of players.values()) {
    if (!p.wLightOn) continue;
    if (!p.alive || room.match.phase !== 'live' || now >= p.wLightUntil) { wardenLightOff(room, p, now); sendWarden(p, now); continue; }
    if (now >= p.wBeamAt) { p.wBeamAt = now + 100; io.to(room.id).emit('wbeam', { id: p.id, p: +(p.pitch || 0).toFixed(3) }); }   // the snapshot carries no pitch
    if (now < p.wBurnAt) continue;
    p.wBurnAt += L.tickMs;
    const cp = Math.cos(p.pitch || 0), o = { x: aimX(p), y: (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0], z: aimZ(p) },
          d = { x: -Math.sin(p.yaw || 0) * cp, y: Math.sin(p.pitch || 0), z: -Math.cos(p.yaw || 0) * cp };
    for (const t of players.values()) {
      if (!t.alive || t === p || mates(room, p, t)) continue;
      const x = aimX(t), z = aimZ(t), top = BODY_H[t.st | 0] || BODY_H[0];
      /* lit if the light reaches the chest or the head */
      const at = [top * 0.6, top - 0.15].map(h => ({ x, y: (t.y || 0) + h, z })).find(q => ROBOTS.wardenCone(o, d, q.x, q.y, q.z) && wardenClear(room, o, q));
      if (!at) continue;
      if (!(t.npc || t.boss || t.hamke)) io.to(t.id).emit('wburn', { ms: L.tickMs + 250 });
      wardenHurt(room, t, L.dps * L.tickMs / 1000, p, at, now);
    }
  }
}
function wardenClear(room, o, q) {
  const dx = q.x - o.x, dy = q.y - o.y, dz = q.z - o.z, len = Math.hypot(dx, dy, dz) || 1, dir = { x: dx / len, y: dy / len, z: dz / len };
  for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < len) return false; }
  return true;
}
/* the canister opens where it lies */
function giddyOpen(room, g, now) {
  const y = Math.max(0, g.y - 0.08);
  room.giddy.push({ x: g.x, y, z: g.z, by: g.by, until: now + MAMBA.smoke.ms });
  io.to(room.id).emit('msmokefx', { x: +g.x.toFixed(2), y: +y.toFixed(2), z: +g.z.toFixed(2), by: g.by });
}

/* A grenade going off. Damage to every live player but the thrower inside
   the radius, unless geometry stands between the blast and their chest. The
   blast is a noise, so Aseeds within earshot hear who threw it. */
/* 信标's stun bomb going off: everyone inside BEACON.stun.radius with nothing
   solid between the bomb and their head is DAZED for dazeMs (the thrower
   too); enemies also take dmg. Dazed: half speed, no sprint, jump or
   abilities (DAZE_BLOCK), a shaky blurred aim (the client). */
function stunBurst(room, g, now) {
  const S = BEACON.stun, players = room.players, thrower = players.get(g.by);
  const o = { x: g.x, y: g.y + 0.2, z: g.z };
  io.to(room.id).emit('bstunfx', { x: +g.x.toFixed(2), y: +g.y.toFixed(2), z: +g.z.toFixed(2), r: S.radius });
  noiseMade(room, g.by, now);
  if (room.match.phase !== 'live') return;
  for (const t of players.values()) {
    if (!t.alive) continue;
    const hx = aimX(t), hz = aimZ(t), hy = (t.y || 0) + (BODY_H[t.st | 0] || BODY_H[0]) - 0.2;
    const dx = hx - o.x, dy = hy - o.y, dz = hz - o.z, d = Math.hypot(dx, dy, dz);
    if (d >= S.radius) continue;
    const dir = { x: dx / d, y: dy / d, z: dz / d };
    let blocked = false;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < d) { blocked = true; break; } }
    if (blocked) continue;
    t.dazeUntil = now + S.dazeMs;
    io.to(t.id).emit('daze', { ms: S.dazeMs, x: g.x, z: g.z });
    if (t.id === g.by || mates(room, thrower, t)) continue;            // he is dazed by his own, never hurt by it
    t.hp -= soak(t, svFront(room, t, S.dmg, g)); hitBy(t, g.by);
    io.to(t.id).emit('hurt', { x: g.x, z: g.z });
    io.to(room.id).emit('impact', { x: hx, y: hy, z: hz, head: false, zone: 'torso', by: g.by });
    if (t.hp <= 0 && t.alive) {
      eliminate(room, t, true);
      if (thrower) thrower.kills++;
      t.deaths++;
      io.to(room.id).emit('kill', { by: thrower ? thrower.name : 'a stun bomb', byId: g.by, victim: t.name, head: false });
    }
  }
}
function explodeGrenade(room, g, now) {
  blastAt(room, g.x, g.y, g.z, g.by, g.cfg || GRENADE, now, 'a grenade');
}
/* Any explosion: Blast's frag, Salvo's frag, his shells and his missile.
   `cfg` is { radius, full, dmg }. Every live player but the thrower inside
   the radius is hurt unless geometry stands between the blast and their
   chest; robots too (Silvars' drone, dog and sensors; Salvo's missile). The
   blast is a noise, so Aseeds within earshot hear who set it off. Salvo
   takes blastMul of it. */
function blastAt(room, x, y, z, byId, cfg, now, name) {
  const players = room.players, match = room.match;
  io.to(room.id).emit('boom', cfg && cfg.fx ? { x, y, z, fx: cfg.fx } : { x, y, z });   // fx: a bigger blast draws bigger
  noiseMade(room, byId, now);
  if (match.phase !== 'live') return;
  const thrower = players.get(byId);
  const o = { x, y: y + 0.25, z };
  const fall = d => d <= cfg.full ? cfg.dmg : Math.round(cfg.dmg * (1 - (d - cfg.full) / (cfg.radius - cfg.full)));
  const walls = svWallsNear(room, o, cfg.radius);             // SINEVA's, hurt after everyone behind them was covered
  for (const r of room.robots.slice()) {
    if (spares(r, byId) || !r.alive) continue;
    const ry = ROBOTS.robotCenterY(r), d = Math.hypot(r.x - o.x, ry - o.y, r.z - o.z);
    if (d >= cfg.radius || !ROBOTS.robotLos(room.robotG, o.x, o.y, o.z, r.x, ry, r.z) || svWallBetween(room, o, { x: r.x, y: ry, z: r.z })) continue;
    const dmg = fall(d);
    if (dmg > 0) shootRobot(room, r, dmg, thrower, r.x, ry, r.z);
  }
  for (const t of players.values()) {
    if (!t.alive || t.id === byId || mates(room, players.get(byId), t)) continue;
    const cx = aimX(t), cy = (t.y || 0) + 1.0, cz = aimZ(t);
    const dx = cx - o.x, dy = cy - o.y, dz = cz - o.z, d = Math.hypot(dx, dy, dz);
    if (d >= cfg.radius) continue;
    const dir = { x: dx/d, y: dy/d, z: dz/d };
    let blocked = false;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < d) { blocked = true; break; } }
    if (blocked) continue;                              // cover took it
    const full = fall(d), dmg = Math.round(full * blastMul(t));
    if (dmg <= 0) continue;
    t.hp -= soak(t, svFront(room, t, dmg, o)); hitBy(t, byId);
    io.to(t.id).emit('hurt', { x, z });
    io.to(room.id).emit('impact', { x: cx, y: cy, z: cz, head: full >= cfg.dmg, by: byId,
                                    zone: full >= cfg.dmg ? 'head' : 'torso' });
    if (t.hp <= 0 && t.alive) {
      eliminate(room, t, true);
      if (thrower) thrower.kills++;
      t.deaths++;
      io.to(room.id).emit('kill', { by: thrower ? thrower.name : name, byId, victim: t.name, head: false });
    }
  }
  for (const w of walls) svWallHurt(room, w.wall, w.half, fall(w.d) * SINEVA.wall.blastMul, thrower);
}
/* ---- Blast's Air Charge in flight (robots.js AIRC) ----
   Straight, no gravity, AIRC.speed; it bursts on the first box (rayBoxes:
   cover, walls, roofs - glass and rails let it through, as they let shots
   through), the first body that is not the thrower's, the floor, or at the
   end of its range. Nothing slows or turns it: smoke is not a wall here. */
function tickAirCharges(room, now, dt) {
  const list = room.airCharges;
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i], step = Math.min(AIRC.speed * dt, c.left);
    const o = { x: c.x, y: c.y, z: c.z }, dir = { x: c.dx, y: c.dy, z: c.dz };
    let best = Infinity;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < best) best = h.t; }
    for (const r of bodyBoxes(room, c.by)) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.02 && h.t < best) best = h.t; }
    if (dir.y < 0 && o.y > 0) best = Math.min(best, o.y / -dir.y);                 // the floor is not a box
    if (best <= step) {
      const k = Math.max(0, best - 0.06);
      list.splice(i, 1);
      airBurst(room, c.x + dir.x * k, Math.max(0.05, c.y + dir.y * k), c.z + dir.z * k, c.by, c.id, now);
      continue;
    }
    c.x += dir.x * step; c.y += dir.y * step; c.z += dir.z * step; c.left -= step;
    if (c.left <= 0) { list.splice(i, 1); airBurst(room, c.x, c.y, c.z, c.by, c.id, now); }
  }
}
/* The burst. Enemies (not the thrower, not a mission teammate) inside the
   radius with no cover between are hurt a little and THROWN: straight away
   from the burst, up to AIRC.knock at the heart and knockEdge of it at the
   edge, stopped half a metre short of any wall (tested at knee and chest
   height, so a step does not stop it and a crate does), and lifted. Like
   every server-forced move it bumps `tp`; the victim's client is told
   first ('acknock') so it can slide there rather than snap. Their fall
   counts from where they land in the air, and is credited to the thrower
   (hitBy), so a push off a roof is a kill. Every fire pool it reaches goes
   out, and anyone burning inside it stops burning. The thrower's own
   launch is their client's (movement is), but their fall restarts here. */
function airBurst(room, x, y, z, byId, id, now) {
  const players = room.players, A = AIRC, thrower = players.get(byId);
  const o = { x, y, z };
  const knocked = [];
  for (const r of room.robots.slice()) {
    if (spares(r, byId) || !r.alive) continue;
    const ry = ROBOTS.robotCenterY(r), d = Math.hypot(r.x - x, ry - y, r.z - z);
    if (d >= A.radius || !ROBOTS.robotLos(room.robotG, x, y, z, r.x, ry, r.z)) continue;
    const dmg = airDmg(d); if (dmg > 0) shootRobot(room, r, dmg, thrower, r.x, ry, r.z);
  }
  if (room.match.phase === 'live') for (const t of players.values()) {
    if (!t.alive) continue;
    const feet = t.y || 0, cx = aimX(t), cy = feet + 0.9, cz = aimZ(t);
    const dx = cx - x, dy = cy - y, dz = cz - z, d = Math.hypot(dx, dy, dz);
    if (t.id === byId) { const ny = Math.max(feet, Math.min(feet + 1.8, y)); if (Math.hypot(t.x - x, ny - y, t.z - z) < A.selfR){ t.fallPeak = undefined; t.moveBonus = A.selfPush * A.pushMs / 1000 * 1.3; t.moveBonusUntil = now + 1500; t.moveBudget = (t.moveBudget || 0) + t.moveBonus; } continue; }   // nearest part of him, as aircharge.js airLaunchMe
    if (d >= A.radius || mates(room, thrower, t)) continue;
    if (d > 0.05) {
      const to = { x: dx / d, y: dy / d, z: dz / d };
      let blocked = false;
      for (const r of room.rayBoxes) { const h = rayBoxHit(o, to, r); if (h && h.t > 0.05 && h.t < d) { blocked = true; break; } }
      if (blocked) continue;                                  // cover took it
    }
    if (t.burnUntil > now) { t.burnUntil = 0; t.burnRate = 0; }
    const dmg = airDmg(d);
    if (dmg > 0) {
      t.hp -= soak(t, svFront(room, t, dmg, o)); hitBy(t, byId);
      io.to(t.id).emit('hurt', { x, z });
      io.to(room.id).emit('impact', { x: cx, y: cy, z: cz, head: false, zone: 'torso', by: byId });
    } else hitBy(t, byId);                                    // a push with no damage still owns the fall
    if (t.hp <= 0) {
      eliminate(room, t, true);
      if (thrower) thrower.kills++;
      t.deaths++;
      io.to(room.id).emit('kill', { by: thrower ? thrower.name : 'an air charge', byId, victim: t.name, head: false });
      continue;
    }
    /* the throw: away from the burst along the ground, however it was hit */
    let hx = cx - x, hz = cz - z, hd = Math.hypot(hx, hz);
    if (hd < 0.05) { const yaw = thrower ? (thrower.yaw || 0) : 0; hx = -Math.sin(yaw); hz = -Math.cos(yaw); hd = 1; }
    hx /= hd; hz /= hd;
    const near = Math.max(0, Math.min(1, (d - A.full) / (A.radius - A.full)));
    let go = A.knock * (1 - near * (1 - A.knockEdge));
    const full = go, k = { x: hx, y: 0, z: hz };
    for (const hgt of [0.45, 1.4]) {
      const from = { x: t.x, y: feet + hgt, z: t.z };
      for (const r of room.rayBoxes) { const h = rayBoxHit(from, k, r); if (h && h.t >= 0 && h.t - 0.5 < go) go = Math.max(0, h.t - 0.5); }
    }
    let lift = A.lift * (go / A.knock);
    { const up = { x: 0, y: 1, z: 0 }, head = { x: t.x + hx * go, y: feet + 1.8, z: t.z + hz * go };
      for (const r of room.rayBoxes) { const h = rayBoxHit(head, up, r); if (h && h.t >= 0 && h.t - 0.1 < lift) lift = Math.max(0, h.t - 0.1); } }
    /* thrown INTO A WALL (Jack, 2026-12-05): the throw was cut short by
       something solid, so they are SHOCKED for AIRC.shockMs from when they
       hit it - no moving, jumping, shooting or abilities (shockBlock below,
       vetMove holds them), their screen shakes (aircharge.js) */
    const walled = go < full - 0.05;
    if (walled) t.shockUntil = now + A.shockSlideMs + A.shockMs;
    if (go < 0.05 && lift < 0.05 && !walled) continue;
    const pos = { x: t.x + hx * go, z: t.z + hz * go }, ny = Math.min(feet + lift, room.roofY - 1.9);
    resolveBody(room, pos, ny, t.st || 0);
    t.x = pos.x; t.z = pos.z; t.y = ny;
    t.tp = (t.tp || 0) + 1; t.moveAt = 0; t.vx = 0; t.vz = 0; t.stateAt = 0; if (t.hist) t.hist.length = 0;
    t.fallPeak = Math.max(t.fallPeak === undefined ? ny : t.fallPeak, ny);
    /* their run carries on through the throw and after it (aircharge.js
       airKnockStep), so the budget has room for it for a moment */
    t.moveBonus = A.knock + 6 + 6; t.moveBonusUntil = now + 1500; t.moveBudget = (t.moveBudget || 0) + 6;
    io.to(t.id).emit('acknock', { tp: t.tp, x: +pos.x.toFixed(2), y: +ny.toFixed(2), z: +pos.z.toFixed(2), bx: +x.toFixed(2), bz: +z.toFixed(2), shock: walled ? 1 : 0 });
    if (walled) io.to(room.id).emit('acshock', { id: t.id, ms: A.shockSlideMs + A.shockMs });
    knocked.push(t.id);
  }
  for (const w of svWallsNear(room, o, A.radius)) svWallHurt(room, w.wall, w.half, airDmg(w.d) * SINEVA.wall.blastMul, thrower);
  /* the fire it reaches goes out: pools whose edge is inside the shockwave, at about its height */
  const out = [];
  for (let i = room.fires.length - 1; i >= 0; i--) {
    const f = room.fires[i];
    if (Math.abs((f.y || 0) - y) > 2.6 || Math.hypot(f.x - x, f.z - z) > A.radius + (f.r || FIRE.radius) * 0.5) continue;
    out.push([+f.x.toFixed(2), +(f.y || 0).toFixed(2), +f.z.toFixed(2)]);
    room.fires.splice(i, 1);
  }
  io.to(room.id).emit('acburst', { id, by: byId, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), out, kn: knocked });
  noiseMade(room, byId, now);
}
/* Full inside AIRC.full, linear to nothing at AIRC.radius. */
function airDmg(d) {
  if (d >= AIRC.radius) return 0;
  if (d <= AIRC.full) return AIRC.dmg;
  return Math.round(AIRC.dmg * (1 - (d - AIRC.full) / (AIRC.radius - AIRC.full)));
}
/* Salvo's missile going off: the warhead, then its bomblets a moment later,
   spread around it. */
function missileBlast(room, x, y, z, byId, now) {
  const M = SALVO.missile;
  blastAt(room, x, y, z, byId, M.blast, now, 'a missile');
  for (let k = 0; k < M.bomblets; k++) {
    const a = (k / M.bomblets) * Math.PI * 2 + Math.random() * 0.6, r = M.spread * (0.6 + Math.random() * 0.4);
    room.blasts.push({ at: now + M.bombletMs + k * 60, x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r, by: byId, cfg: M.bomb, name: 'a missile' });
  }
}

/* Arrow impact: big direct hit, then it burns for 9s. */
function igniteTarget(room, hit, byId, now) {
  const players = room.players;
  const t = hit.ref, isPlayer = hit.kind === 'player';
  const head = !!hit.head;
  /* the bolt itself; its burn is not blocked, except by the shield SINEVA charges behind: it sticks in that */
  const from = players.get(byId), dealt = head ? XBOW.headDmg : XBOW.bodyDmg, left = from ? svFront(room, t, dealt, from) : dealt;
  t.hp -= soak(t, left, false, from); hitBy(t, byId);
  if (left > 0) t.burnUntil = now + XBOW.burnMs; t.burnNext = now + 1000; t.burnBy = byId;
  t.burnRate = XBOW.burnDps;
  const shooter = players.get(byId);
  io.to(room.id).emit('impact', { x:t.x, y:(t.y||0)+1.1, z:t.z, head, fire:true, by: byId });
  if (shooter && isPlayer) io.to(t.id).emit('hurt', { x: shooter.x, z: shooter.z });
  dropFire(room, t.x, t.y || 0, t.z, byId, now);   // pool at their feet
  if (t.hp <= 0 && t.alive) {
    eliminate(room, t, isPlayer);
    if (shooter) shooter.kills++;
    if (isPlayer) t.deaths++;
    io.to(room.id).emit('kill', { by: shooter ? shooter.name : 'fire', byId: byId, victim: isPlayer ? t.name : 'a bot', head });
  }
}

/* ======================= Silvars' robots, in a room ======================
   The rules are in public/robots.js; this is the room they live in. */
/* Your own drone and dog ignore your fire; your own SENSORS do not, so you
   can take one down yourself (Jack, 2026-11-27). */
const spares = (r, id) => r.owner === id && r.kind !== 'sensor';
/* The nearest robot a shot can hit along a ray, before `maxT`. */
function robotOnRay(room, shooterId, o, dir, maxT) {
  let best = null;
  for (const r of room.robots) {
    if (!r.alive || spares(r, shooterId)) continue;
    const t = ROBOTS.robotHitT(r, o.x, o.y, o.z, dir.x, dir.y, dir.z);
    if (t < maxT && (!best || t < best.t)) best = { r, t };
  }
  return best;
}
/* Damage to a robot from a player. A destroyed one is taken off on the next
   robot tick, which is where its cooldown and its wreck are handled. */
function shootRobot(room, r, dmg, by, x, y, z) {
  io.to(room.id).emit('impact', { x, y, z, head: false, zone: 'torso', by: by ? by.id : null, robot: 1 });
  ROBOTS.damageRobot(r, dmg * wardenOut(by));
}
/* Salvo's timers, for his HUD: ms until the barrage and the missile are back. */
/* 德穆兰's timers: the car's spent charges, the strike's window and cooldown */
function sendDmTimers(p, now) {
  const sock = io.sockets.sockets.get(p.id); if (!sock) return;
  sock.emit('dm', { carQ: (p.carShots || []).map(t => t + DMS.car.cdMs - now).filter(ms => ms > 0),
                    strike: Math.max(0, p.strikeReadyAt - now), show: Math.max(0, p.strikeUntil - now), left: p.strikeLeft || 0 });
}
/* Her passive: who is aiming at her. Anyone within range, with a clear
   line to her, whose aim ray passes within aimR of her body (chest or head).
   Sent to her alone, a few times a second; where they stand is all the
   client needs to light the right edge. */
function dangerTick(room, now) {
  const D = DMS.danger;
  for (const p of room.players.values()) {
    if (p.agent !== 'desmoulins' || !p.alive || now - (p.dangerAt || 0) < D.tickMs) continue;
    p.dangerAt = now;
    const list = [];
    for (const t of room.players.values()) {
      if (t.id === p.id || !t.alive) continue;
      const ey = (t.y || 0) + [1.7, 1.05, 0.6][t.st | 0];
      if (Math.hypot(t.x - p.x, ey - (p.y || 0), t.z - p.z) > D.range) continue;
      const cp = Math.cos(t.pitch || 0), dx = -Math.sin(t.yaw || 0) * cp, dy = Math.sin(t.pitch || 0), dz = -Math.cos(t.yaw || 0) * cp;
      /* aimed within aimR of her chest or head, AND a clear 3D line from his
         eye to that point. (This was lineClear: a flat 2D test against every
         box on the map, whatever its height, so any crate, kerb or low wall
         between them hid him and the passive almost never lit. Jack,
         2026-12-03: "i dont think it works".) */
      let near = false;
      for (const hy of [1.1, 1.6]) {
        const vx = p.x - t.x, vy = (p.y || 0) + hy - ey, vz = p.z - t.z, along = vx * dx + vy * dy + vz * dz;
        if (along <= 0) continue;
        const miss = Math.hypot(vx - dx * along, vy - dy * along, vz - dz * along);
        if (miss <= D.aimR && ROBOTS.robotLos(room.robotG, t.x, ey, t.z, p.x, (p.y || 0) + hy, p.z)) { near = true; break; }
      }
      if (!near) continue;
      list.push({ x: +t.x.toFixed(1), z: +t.z.toFixed(1), ad: t.ads ? 1 : 0 });
    }
    const sock = io.sockets.sockets.get(p.id); if (sock) sock.volatile.emit('danger', list);
  }
}
function sendSalvoTimers(p, now) {
  const sock = io.sockets.sockets.get(p.id); if (!sock) return;
  sock.emit('salvo', { incQ: (p.ishots || []).map(t => t + SALVO.incen.cdMs - now).filter(ms => ms > 0),
                       barrage: Math.max(0, p.barrageReadyAt - now), missile: Math.max(0, p.missileReadyAt - now) });
}
/* TxF's timers, for his HUD: heat (0..1), ms of overheat left, the
   teleport's spent charges, and ms until the pulse is back. */
function sendTxfTimers(p, now) {
  const sock = io.sockets.sockets.get(p.id); if (!sock) return;
  sock.emit('txf', { heat: +(p.heat || 0).toFixed(3), hot: Math.max(0, (p.overheatUntil || 0) - now), on: p.laserOn ? 1 : 0,
                     teleQ: (p.teleShots || []).map(t => t + TXF.tele.cdMs - now).filter(ms => ms > 0),
                     pulse: Math.max(0, (p.pulseReadyAt || 0) - now),
                     mslQ: (p.mslShots || []).map(t => t + TXF.missile.cdMs - now).filter(ms => ms > 0),
                     mgHot: Math.max(0, (p.mgHotUntil || 0) - now),
                     infMag: (p.infReloadAt && now >= p.infReloadAt) ? TXF.inferno.mag : (p.infMag | 0),
                     infReload: Math.max(0, (p.infReloadAt || 0) - now),
                     arcBurst: Math.max(0, (p.arcBurstAt || 0) - now) });
}
/* TxF's missiles in flight: straight, no gravity; the first wall, body or
   the floor sets them off. A 100m blast through blastAt (walls block it,
   the thrower is spared), and everyone is told so they see the wave. */
function tickTxfMissiles(room, now, dt) {
  const list = room.txfMissiles, M = TXF.missile;
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    const sx = m.vx * dt, sy = m.vy * dt, sz = m.vz * dt, len = Math.hypot(sx, sy, sz);
    const dir = { x: sx / len, y: sy / len, z: sz / len }, o = { x: m.x, y: m.y, z: m.z };
    let hit = len;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.01 && h.t < hit) hit = h.t; }
    for (const t of room.players.values()) {
      if (!t.alive || t.id === m.by) continue;
      const tx = aimX(t), tz = aimZ(t), ty = t.y || 0, top = ty + (BODY_H[t.st | 0] || 1.8);
      const h = rayBoxHit(o, dir, { minx: tx - 0.45, maxx: tx + 0.45, miny: ty, maxy: top, minz: tz - 0.45, maxz: tz + 0.45 });
      if (h && h.t < hit) hit = h.t;
    }
    if (dir.y < -1e-6) { const tf = -o.y / dir.y; if (tf >= 0 && tf < hit) hit = tf; }
    const gone = now - m.born > M.lifeMs;
    if (hit < len || gone) {
      const k = Math.max(0, hit - 0.25);
      const x = o.x + dir.x * k, y = Math.max(0, o.y + dir.y * k), z = o.z + dir.z * k;
      list.splice(i, 1);
      io.to(room.id).emit('txfboom', { x, y, z, r: M.blast.radius });
      blastAt(room, x, y, z, m.by, M.blast, now, 'a missile');
      continue;
    }
    m.x += sx; m.y += sy; m.z += sz;
  }
}
/* Damage from TxF to a player: the same bookkeeping as a gunshot. */
function txfHurt(room, t, dmg, by, from, head) {
  if (!t.alive || room.match.phase !== 'live' || dmg <= 0 || mates(room, by, t)) return;
  t.hp -= soak(t, svFront(room, t, dmg, from), false, by); hitBy(t, by.id);
  io.to(t.id).emit('hurt', { x: from.x, z: from.z });
  if (t.hp <= 0 && t.alive) {
    eliminate(room, t, true);
    by.kills++; t.deaths++;
    io.to(room.id).emit('kill', { by: by.name, byId: by.id, victim: t.name, head: !!head });
  }
}
/* Is there room for a body standing at (x, y, z)? Inside the map, under the
   lid, and no box between the feet and the head within the body's radius. */
function teleClear(room, x, y, z) {
  const b = room.arena - 1.2;
  if (Math.abs(x) > b || Math.abs(z) > b || y < -0.05 || y > room.roofY - 1.9) return false;
  const r = MOVE.radius - 0.05, top = y + BODY_H[0];
  for (const c of room.rects) {
    if (c.miny >= top || c.maxy <= y + 0.05) continue;
    const cx = Math.max(c.minx, Math.min(x, c.maxx)), cz = Math.max(c.minz, Math.min(z, c.maxz));
    if (Math.hypot(x - cx, z - cz) < r) return false;
  }
  return true;
}
/* One tick of TxF's laser: heat, then the beam from his eye down where he
   looks, stopped by the first wall, robot or body. Everyone is sent the
   beams so they can see them. */
function tickLasers(room, now, dt) {
  const beams = [];
  for (const p of room.players.values()) {
    if (p.agent !== 'txf') continue;
    const L = TXF.laser, firing = p.laserOn && p.alive && room.match.phase === 'live';
    if (firing) {
      p.heat = Math.min(1, (p.heat || 0) + dt * 1000 / L.heatMs);
      if (p.heat >= 1) { p.laserOn = false; p.overheatUntil = now + L.coolMs; sendTxfTimers(p, now); }
    } else if (now >= (p.overheatUntil || 0)) {
      p.heat = Math.max(0, (p.heat || 0) - dt * 1000 / L.coolMs);
    } else p.heat = (p.overheatUntil - now) / L.coolMs;        // cooling off an overheat
    if (!firing) continue;
    const eye = (p.y || 0) + [1.7, 1.05, 0.6][p.st | 0];
    const cp = Math.cos(p.pitch || 0);
    const o = { x: p.x, y: eye, z: p.z };
    const dir = { x: -Math.sin(p.yaw || 0) * cp, y: Math.sin(p.pitch || 0), z: -Math.cos(p.yaw || 0) * cp };
    let far = L.range;
    for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t > 0.05 && h.t < far) far = h.t; }
    if (dir.y < -1e-4) far = Math.min(far, -o.y / dir.y);
    let best = null;
    for (const t of room.players.values()) {
      if (!t.alive || t.id === p.id) continue;
      const z = hitZone(o, dir, aimX(t), aimZ(t), t.y || 0, t.st || 0);
      if (z && z.t < far && (!best || z.t < best.t)) best = { t: z.t, ref: t };
    }
    const dmg = L.dps * dt;
    const rHit = robotOnRay(room, p.id, o, dir, best ? best.t : far);
    if (rHit) { far = rHit.t; shootRobot(room, rHit.r, Math.ceil(dmg), p, o.x + dir.x*far, o.y + dir.y*far, o.z + dir.z*far); }
    else if (best) {
      far = best.t;
      p.laserAcc = (p.laserAcc || 0) + dmg;                 // whole points, carried tick to tick
      const whole = Math.floor(p.laserAcc); p.laserAcc -= whole;
      if (whole > 0) {
        io.to(room.id).emit('impact', { x: o.x + dir.x*far, y: o.y + dir.y*far, z: o.z + dir.z*far, head: false, zone: 'torso', by: p.id, laser: 1 });
        txfHurt(room, best.ref, whole, p, { x: p.x, z: p.z });
      }
    } else if (room.walls.length) {
      p.laserAcc = (p.laserAcc || 0) + dmg; const whole = Math.floor(p.laserAcc); p.laserAcc -= whole;
      if (whole > 0) svWallShot(room, p, o, dir, far, whole);
    }
    beams.push({ id: p.id, ox: +o.x.toFixed(2), oy: +o.y.toFixed(2), oz: +o.z.toFixed(2),
                 ex: +(o.x + dir.x*far).toFixed(2), ey: +(o.y + dir.y*far).toFixed(2), ez: +(o.z + dir.z*far).toFixed(2) });
  }
  if (beams.length || room.hadBeams) io.to(room.id).emit('lasers', beams);
  room.hadBeams = beams.length > 0;
}
/* The sensor's spent charges, as ms until each comes back. */
function sensorQueue(p, now) {
  return (p.sensorShots || []).map(t => t + SILV.sensor.cdMs - now).filter(ms => ms > 0);
}
function sendSilvTimers(room, owner, now, except) {
  const sock = io.sockets.sockets.get(owner.id); if (!sock) return;
  const has = k => room.robots.some(q => q !== except && q.alive && q.owner === owner.id && q.kind === k);
  sock.emit('silv', { sensorQ: sensorQueue(owner, now), drone: has('drone') ? -1 : Math.max(0, owner.droneReadyAt - now),
                      dog: has('dog') ? -1 : Math.max(0, owner.dogReadyAt - now), droneOut: has('drone') ? 1 : 0 });
}
/* What robots.js needs from a room. Everything a robot does is credited to
   its owner: the damage, the hit marker, the kill. Kills by a robot clear
   no cooldowns (Jack: "there is no kill cooldown"). */
function robotWorld(room, now) {
  const players = room.players;
  return {
    G: room.robotG, now,
    owner: id => players.get(id) || null,
    enemies: (id, all) => [...players.values()].filter(q => q.id !== id && !mates(room, players.get(id), q) && (all || !(q.gCloakUntil > now))),   // no machine sees 信标 unseen; a blast (all) still hurts him
    /* what the team knows (for the robots' hunting), and what Silvars is
       SHOWN: the second opens a 2s window only when it is off cooldown */
    known: id => { const p = players.get(id); return p ? p.teamSeen : new Map(); },
    reveal: (id, tid) => {
      const p = players.get(id); if (!p) return;
      p.teamSeen.set(tid, now + SILV.linkMs);
      if (now >= p.linkUntil) {
        if (now < p.linkReadyAt) return;                      // spent: 20s before it lights anyone again
        p.linkUntil = now + SILV.linkMs; p.linkReadyAt = p.linkUntil + SILV.linkCdMs;
      }
      p.linked.set(tid, p.linkUntil);
    },
    hurt: (r, t, dmg, how) => {
      if (!t.alive || room.match.phase !== 'live') return;
      const owner = players.get(r.owner);
      if (mates(room, owner, t)) return;
      if (how === 'drone' || how === 'car' || how === 'strike') dmg = Math.round(dmg * blastMul(t));   // the dive is a blast: Salvo shrugs most of it off
      if (how !== 'bite' && svWallShot(room, owner, { x: r.x, y: ROBOTS.robotCenterY(r), z: r.z }, null, 0, dmg, null, t)) return;   // SINEVA's wall is in the way
      t.hp -= soak(t, svFront(room, t, dmg, r), false, how === 'drone' || how === 'car' || how === 'strike' ? null : r); hitBy(t, r.owner);
      io.to(t.id).emit('hurt', { x: r.x, z: r.z });
      io.to(room.id).emit('impact', { x: t.x, y: ROBOTS.robotChestY(t), z: t.z, head: false, zone: 'torso', by: r.owner });
      if (t.hp <= 0 && t.alive) {
        eliminate(room, t, true);
        if (owner) owner.kills++;
        t.deaths++;
        io.to(room.id).emit('kill', { by: owner ? owner.name : 'a robot', byId: r.owner, victim: t.name,
                                      head: false, via: how });
      }
    },
    fx: (k, d) => io.to(room.id).emit('robotfx', Object.assign({ k }, d)),
    /* 加尼耶's machines: his flare's marks, the mine's EMP, the 战车's rounds and shells */
    mark: (id, ids, ms) => io.to(id).emit('gmark', { ids, ms }),
    emp: (t, ms, r) => { if (!svWallBetween(room, r, { x: t.x, y: ROBOTS.robotChestY(t), z: t.z })) empPlayer(room, t, ms, now); },
    round: (r, o, d, maxT, dmg) => {
      const owner = players.get(r.owner), from = { x: o[0], y: o[1], z: o[2] }, dir = { x: d[0], y: d[1], z: d[2] }, when = now - rewindFor(owner);
      let t = maxT, who = null;
      for (const q of players.values()) {
        if (!q.alive || q.id === r.owner || mates(room, owner, q)) continue;
        const h = stateAt(q, when), z = hitZone(from, dir, h.x, h.z, h.y, h.st);
        if (z && z.t < t) { t = z.t; who = q; }
      }
      const rHit = robotOnRay(room, r.owner, from, dir, t);
      const wallT = svWallT(room, from, dir, rHit ? rHit.t : t);       // SINEVA's wall stops it
      if (wallT < Infinity) { svWallShot(room, owner, from, dir, wallT, dmg); return wallT; }
      if (rHit) { shootRobot(room, rHit.r, dmg, owner, from.x + dir.x * rHit.t, from.y + dir.y * rHit.t, from.z + dir.z * rHit.t); return rHit.t; }
      if (who) robotWorld(room, now).hurt(r, who, dmg, 'tank');
      return t;
    },
    blast: (r, cfg) => blastAt(room, r.x, r.y, r.z, r.owner, cfg, now, 'a grenade'),
    gone: (r, why) => {
      const owner = players.get(r.owner);
      if (ROBOTS.GARN[r.kind]) {                        // 加尼耶's: the 战车's cooldown runs from here
        if (r.kind === 'tank' && owner) { owner.tankReadyAt = now + GARN.tank.cdMs; sendGarn(room, owner, now); }
        if (why !== 'boom') io.to(room.id).emit('robotfx', { k: why === 'expired' ? 'expire' : 'die', id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
        return;
      }
      if (r.kind === 'beacon') {                        // 信标's beacon: shot down, left behind (leash) or he died
        io.to(room.id).emit('robotfx', { k: 'die', id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
        if (owner) { owner.bPlantAt = now + BEACON.beacon.cdMs; io.to(owner.id).emit('bgone', { why, plant: BEACON.beacon.cdMs }); }
        return;
      }
      if (r.kind === 'missile') {
        if (owner) { owner.missileReadyAt = now + SALVO.missile.cdMs; sendSalvoTimers(owner, now); }
        // out of fuel, or its pilot died: it comes down where it is
        if (why === 'expired' || why === 'owner') missileBlast(room, r.x, r.y, r.z, r.owner, now);
        else if (why === 'destroyed') io.to(room.id).emit('robotfx', { k: 'die', id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
        return;                                          // 'boom': it already went off where it hit
      }
      if (r.kind === 'dog' && owner) owner.dogReadyAt = now + SILV.dog.cdMs;   // 70s from when it is gone
      if (r.kind === 'drone' && owner) owner.droneReadyAt = now + SILV.drone.cdMs;   // and the drone's 40s
      if (why === 'expired') io.to(room.id).emit('robotfx', { k: 'expire', id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
      else if (why !== 'crash') io.to(room.id).emit('robotfx', { k: 'die', id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
      if (owner) sendSilvTimers(room, owner, now, r);
    },
  };
}
/* One tick of every robot, then Linked Sight from Silvars' own eyes, then
   what goes on the wire: the robots to the room, and to each Silvars his
   own list of who the team can see, with their health. */
function tickRobots(room, now, dt) {
  const players = room.players;
  if (room.match.phase !== 'live' && room.robots.length) room.robots.length = 0;
  if (room.robots.length) ROBOTS.stepRobots(robotWorld(room, now), room.robots, dt);
  if (room.match.phase === 'live') dangerTick(room, now);           // 德穆兰's passive
  for (const p of players.values()) {
    if (p.agent !== 'silvars') continue;
    if (p.alive && room.match.phase === 'live') {
      const fx = -Math.sin(p.yaw || 0), fz = -Math.cos(p.yaw || 0), ey = (p.y || 0) + 1.6;
      for (const e of players.values()) {
        if (e === p || !e.alive) continue;
        const dx = e.x - p.x, dz = e.z - p.z, h = Math.hypot(dx, dz);
        if (h > SILV.sight || (h > 1.5 && (dx * fx + dz * fz) / h < SILV.ownCos)) continue;
        // his own eyes tell his robots, but never light anyone up for him
        if (ROBOTS.robotLos(room.robotG, p.x, ey, p.z, e.x, ROBOTS.robotChestY(e), e.z)) p.teamSeen.set(e.id, now + SILV.linkMs);
      }
    }
    const list = [];
    for (const [id, until] of p.linked) {
      const e = players.get(id);
      if (until <= now || !e || !e.alive || !p.alive) { p.linked.delete(id); continue; }
      list.push({ id, hp: Math.max(0, Math.round(e.hp)), ms: until - now });
    }
    /* the list, plus when it is ready again; every tick while someone is lit,
       otherwise four times a second so the HUD's countdown stays right */
    if (list.length || p.linkedSent || now - (p.linkSentAt || 0) > 250) {
      io.to(p.id).emit('linked', { l: list, r: Math.max(0, p.linkReadyAt - now), u: Math.max(0, p.linkUntil - now) });
      p.linkSentAt = now;
    }
    p.linkedSent = list.length > 0;
  }
  if (room.robots.length || room.robotsSent) io.to(room.id).emit('robots', room.robots.map(r => ROBOTS.robotWire(r, now)));
  room.robotsSent = room.robots.length > 0;
}

/* ------------------------------- Game loop -------------------------------- */
/* 20Hz, not 30. The tick drives hit detection, burn damage and arrow flight,
   all of which resolve the same at either rate — arrows step 3.1m instead of
   2.0m, and the ray test is continuous along the step, so nothing tunnels.
   What it buys is a third off every client's bandwidth. The client predicts
   remote players from their measured velocity, so the longer gap between
   updates barely shows; see REMOTE_EASE / REMOTE_PREDICT. */
const TICK = 1000 / 20;
let lastPing = 0;
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  for (const room of rooms.values()) tickRoom(room, now, dt);
  if (now - lastPing > 1000) { lastPing = now; io.emit('ping2', now); }
  /* Retire a room once it is empty AND holds no parked scores — a player
     mid-reload still has 60s to come back to theirs. */
  for (const [id, r] of rooms)
    if (!r.players.size && !r.parked.size && now > (r.holdUntil || 0)) rooms.delete(id);
}, TICK);

/* One room's world for one tick. The locals keep the body below reading the
   way it did when there was only ever one match. */
function tickRoom(room, now, dt) {
  const { players, match, fires, smokes, arrows, parked } = room;

  /* ---- Match flow: waiting -> live -> intermission -> ... -> over ---- */
  const livePlayers = [...players.values()];
  const standing = livePlayers.filter(p => p.alive);
  const team = room.mode === 'mission';
  /* enough to play: two players in a duel, two TEAMS in a mission */
  const enough = livePlayers.length >= MATCH.minPlayers && (!team || teamsOf(livePlayers).size >= 2);
  sweepParked(room, now);
  if (team) runFlow(room, now, dt);                  // a mission room: the RUN, not rounds (Jack, 2026-12-03)
  else if (match.phase === 'waiting') {
    if (enough) {
      // straight into a buy window, not into a round — you start with money
      // and no gun, so you need a chance to spend it before round 1
      resetEconomy(room);
      match.round = 0; match.roundWinner = null; match.matchWinner = null;
      openBuyWindow(room, now, MATCH.prepMs);
    }
  } else if (match.phase === 'paused') {
    /* Held open for a minute after a drop. Whoever is still here keeps their
       rounds and their money; coming back resumes the SAME match at a buy
       window rather than starting a new one. */
    if (enough) openBuyWindow(room, now, MATCH.prepMs);
    else if (now >= match.until) {                 // nobody came back: let it go
      parked.clear();
      match.phase = 'waiting'; match.round = 0;
      match.roundWinner = null; match.matchWinner = null;
      respawnAll(room);
    }
  } else if (!enough) {
    /* Don't tear a match down over a dropped connection. A reload, or Chrome
       throttling a background tab until its heartbeat times out, used to be
       enough to wipe every player's round wins. */
    if (match.phase === 'over') {                  // already finished: nothing to save
      match.phase = 'waiting'; match.round = 0;
      match.roundWinner = null; match.matchWinner = null;
      respawnAll(room);
    } else {
      match.phase = 'paused'; match.until = now + MATCH.rejoinMs;
      match.roundWinner = null; match.matchWinner = null;
      respawnAll(room);                            // free roam while we wait
    }
  } else if (match.phase === 'live') {
    missionCheckWin(room);
    dataTick(room, now);
    if ((team ? teamsOf(standing).size <= 1 : standing.length <= 1) || match.forceWinner) {
      /* Normally the one left standing. If NOBODY is standing it is a mutual
         kill — you shot them while on fire and the burn finished you in the
         same tick — and the round goes to whoever went down last rather than
         being thrown away as a draw. They did outlive the other. */
      /* The drive got out: that ends the round for its carrier, however
         many are still standing. */
      let w = match.forceWinner ? (players.get(match.forceWinner) || null) : (standing[0] || null);
      match.forceWinner = null;
      if (!w && livePlayers.length) {
        w = livePlayers.reduce((a, b) => (b.diedAt || 0) > (a.diedAt || 0) ? b : a);
        if (!w.diedAt) w = null;                   // nobody actually died: a real draw
      }
      /* in a mission the round is the TEAM's: both of them win it */
      const won = q => !!w && (q === w || mates(room, q, w));
      for (const p of players.values()) if (won(p)) p.wins = (p.wins || 0) + 1;
      // payday: the round winner banks more, but losing still pays
      for (const p of players.values()) p.money += (won(p) ? ECON.win : ECON.loss);
      /* Losing costs you the guns as well as the round: the winner carries
         their loadout into the next round, everyone else buys again out of
         the payout. On a genuine draw nobody lost, so nobody is stripped. */
      if (w) for (const p of players.values()) if (!won(p)) { p.guns = []; p.ammo = {}; p.reloadAt = 0; }
      clearField(room); douseAll(room);  // the round is over, so is the fire
      /* A new buy window begins here — this branch sets the phase inline
         rather than going through openBuyWindow, so anything that belongs
         to the start of a round has to be done in BOTH places. */
      for (const q of players.values()) q.potions = 0;
      placePotions(room);
      missionReset(room);
      match.roundWinner = w ? w.id : null;
      if (w && w.wins >= MATCH.winsNeeded) {
        match.phase = 'over'; match.matchWinner = w.id; match.until = now + MATCH.endMs;
      } else {
        match.phase = 'intermission'; match.until = now + MATCH.prepMs;
      }
    }
  } else if (now >= match.until) {
    if (match.phase === 'intermission') startRound(room, match.round + 1, false);
    else {                                         // match over -> run it again
      /* Held scores belong to the match that just finished. Without this a
         player who dropped in its closing seconds rejoined the NEXT match
         carrying their old money, guns and round wins. */
      parked.clear();
      resetEconomy(room);
      match.round = 0; match.roundWinner = null; match.matchWinner = null;
      openBuyWindow(room, now, MATCH.prepMs);
    }
  }

  // ---- Flaming arrows: fly, bounce off geometry, ignite what they hit ----
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    a.life -= dt;
    if (a.life <= 0) {
      // A bolt that runs out of time mid-air used to vanish leaving nothing -
      // which is where a floor ricochet ended up, since it skips upward and
      // the post-bounce life cap expires before it comes back down. It fizzles
      // onto the ground beneath instead.
      (a.smoke ? dropSmoke : dropFire)(room, a.x, a.smoke ? 0 : a.y, a.z, a.by, now);   // fire falls onto what is under it
      arrows.splice(i, 1); continue;
    }
    a.vy -= 9 * dt;                                     // slight drop
    if (a.falling) {               // stopped against something: just drop
      a.y += a.vy*dt;
      /* It lands on whatever is under it, not on the ground through it: a
         bolt stopped by a wall on an upper floor drops onto that floor. */
      const under = floorUnder(room, a.x, a.z, a.y - a.vy*dt);
      if (a.y <= under) { (a.smoke ? dropSmoke : dropFire)(room, a.x, under, a.z, a.by, now); arrows.splice(i, 1); }
      continue;
    }
    const nx = a.x + a.vx*dt, ny = a.y + a.vy*dt, nz = a.z + a.vz*dt;
    // 3D step, not horizontal: raySphere and rayBoxHit both report true 3D
    // distances, so measuring the step in XZ only made every angled shot
    // compare two different scales.
    const stepLen = Math.hypot(nx-a.x, ny-a.y, nz-a.z) || 1e-6;

    // nearest target along this step (players never cause a bounce)
    const dirx = (nx-a.x)/stepLen, diry = (ny-a.y)/stepLen, dirz = (nz-a.z)/stepLen;
    const o = { x:a.x, y:a.y, z:a.z }, dir = { x:dirx, y:diry, z:dirz };
    let hitT = Infinity, victim = null;
    /* Which sphere the bolt met is now kept rather than collapsed away — the
       two tests were always here, `Math.min` just threw the answer out.
       The head comes from HITBOX, the same one the guns use. It used to be
       r0.34, nearly double the fitted r0.19, reaching 14cm into the chest and
       well above the helmet; harmless while damage was flat, but the moment a
       head is worth 40 more it would pay out for centre-mass hits. */
    const tryHit = (cx, cz, baseY, st, ref) => {
      const box = [[1.05,0.60,1.70],[0.70,0.55,1.10],[0.32,0.50,0.50]][st] || [1.05,0.60,1.70];
      const hd = HITBOX.head[st] || HITBOX.head[0];
      const b1 = raySphere(o, dir, cx, baseY+box[0], cz, box[1]);
      const h1 = raySphere(o, dir, cx, baseY+hd[0], cz, hd[1]);
      const t = Math.min(b1, h1);
      if (t < hitT && t <= stepLen) { hitT = t; ref.head = h1 < Infinity; victim = ref; }
    };
    for (const pl of players.values())
      if (pl.alive && pl.id !== a.by && !mates(room, players.get(a.by), pl)) tryHit(aimX(pl), aimZ(pl), pl.y||0, pl.st||0, { kind:'player', ref:pl });
    /* someone else's robot in the bolt's path takes it, if nothing is nearer */
    let robotT = Infinity, robotV = null;
    for (const r of room.robots) {
      if (spares(r, a.by) || !r.alive) continue;
      const t = ROBOTS.robotHitT(r, o.x, o.y, o.z, dir.x, dir.y, dir.z);
      if (t <= stepLen && t < robotT) { robotT = t; robotV = r; }
    }
    if (robotV && robotT < hitT) {
      let wallBefore = false;
      for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t < robotT) { wallBefore = true; break; } }
      if (!wallBefore) {
        if (!a.smoke) shootRobot(room, robotV, XBOW.bodyDmg, players.get(a.by), robotV.x, ROBOTS.robotCenterY(robotV), robotV.z);
        (a.smoke ? dropSmoke : dropFire)(room, robotV.x, robotV.kind === 'dog' ? 0 : floorUnder(room, robotV.x, robotV.z, robotV.y), robotV.z, a.by, now);
        arrows.splice(i, 1); continue;
      }
    }

    // nearest wall along this step, height-aware
    let wallT = Infinity, wn = null;
    for (const r of room.rayBoxes) {
      const h = rayBoxHit(o, dir, r);
      if (h && h.t < wallT && h.t <= stepLen) { wallT = h.t; wn = h; }
    }

    // where this bolt's payload lands
    const drop = (px, py, pz) => a.smoke ? dropSmoke(room, px, py, pz, a.by, now)
                                         : dropFire(room, px, py, pz, a.by, now);
    if (victim && hitT <= wallT) {                      // hit someone
      if (a.smoke) drop(victim.ref.x, victim.ref.y || 0, victim.ref.z);   // cover, not damage
      else igniteTarget(room, victim, a.by, now);
      arrows.splice(i, 1); continue;
    }
    if (wn && wallT <= stepLen) {
      if (a.bounces > 0) {                              // RICOCHET: reflect once
        a.bounces--;
        a.x += dirx*wallT*0.98; a.z += dirz*wallT*0.98; a.y += diry*wallT*0.98;
        if (wn.axis === 0) a.vx = -a.vx; else if (wn.axis === 1) a.vy = -a.vy; else a.vz = -a.vz;
        a.vx *= BOUNCE.keep; a.vy *= BOUNCE.keep; a.vz *= BOUNCE.keep;
        a.life = Math.min(a.life, BOUNCE.lifeS);        // and it doesn't fly far after
        continue;
      }
      /* Only a TOP face holds a bolt. Hit a wall, the side of a crate or the
         roof and it stops dead against the surface and falls straight down
         from the point of contact — nothing hangs in mid-air on a wall or
         dangles from the ceiling. It lands, and drops its payload, wherever
         it comes to rest. */
      if (!(wn.axis === 1 && diry < 0)) {
        const back = Math.max(0, wallT - 0.08);   // just shy of the surface
        a.x += dirx*back; a.y += diry*back; a.z += dirz*back;
        a.vx = 0; a.vy = 0; a.vz = 0;             // gravity takes it from here
        /* ...and from here it only falls. Without this it re-ran the wall
           test every tick, and a bolt fired point-blank — muzzle inside the
           crate you are pressed against — collided at t=0 forever: frozen at
           the launch point for its whole 5s life, then dropping its pool at
           your feet. Dropping straight down is what a blocked bolt is meant
           to do anyway, so stop testing geometry once it is stopped. */
        a.falling = true;
        continue;
      }
      drop(a.x + dirx*wallT, Math.max(0, a.y + diry*wallT), a.z + dirz*wallT);
      arrows.splice(i, 1); continue;                    // landed on top
    }
    a.x = nx; a.y = ny; a.z = nz;
    /* The floor is not one of the collider boxes - it is this y<0 test - so
       the ricochet branch above never saw it, and a banked shot died on the
       ground instead of skipping off it. */
    if (a.y < 0) {
      if (a.bounces > 0) {
        a.bounces--;
        a.y = 0.02;                                   // back above the floor
        a.vy = Math.abs(a.vy) * BOUNCE.keep;
        a.vx *= BOUNCE.keep; a.vz *= BOUNCE.keep;
        a.life = Math.min(a.life, BOUNCE.lifeS);
      } else { drop(a.x, 0, a.z); arrows.splice(i, 1); }
    }
  }

  // ---- Grenades: fly, bounce, and go off on the fuse ----
  const grens = room.grenades;
  for (let i = grens.length - 1; i >= 0; i--) {
    const g = grens[i];
    if (now >= g.fuseAt) {
      if (g.incen) dropFire(room, g.x, g.y, g.z, g.by, now, SALVO.incen.pool);   // never landed: it bursts where it is
      else if (g.wallGear) svWallSet(room, g, now);                                // SINEVA's wall: never landed
      else if (g.giddy) giddyOpen(room, g, now);                                   // 曼巴's giddy smoke
      else if (g.plain) smokeOpen(room, g);                                        // 信标's plain smoke
      else if (g.stun) stunBurst(room, g, now);                                    // 信标's stun bomb
      else explodeGrenade(room, g, now);
      grens.splice(i, 1); continue;
    }
    g.vy -= GRENADE.gravity * dt;
    const sx = g.vx*dt, sy = g.vy*dt, sz = g.vz*dt, len = Math.hypot(sx, sy, sz);
    if (len > 1e-6) {
      const dir = { x: sx/len, y: sy/len, z: sz/len }, o = { x: g.x, y: g.y, z: g.z };
      let best = null, onBody = false;
      for (const r of room.rayBoxes) { const h = rayBoxHit(o, dir, r); if (h && h.t <= len + 0.08 && (!best || h.t < best.t)) best = h; }
      /* Bodies too. `h.t > 0.02` matters: rayBoxHit returns t=0 with axis -1
         when the origin is already INSIDE a box, and a resting grenade under
         someone's feet would then flip its velocity every tick. */
      for (const r of bodyBoxes(room, g.by)) {
        const h = rayBoxHit(o, dir, r);
        if (h && h.t > 0.02 && h.t <= len + 0.08 && (!best || h.t < best.t)) { best = h; onBody = true; }
      }
      if (best) {
        const k = Math.max(0, best.t - 0.08);
        g.x += dir.x*k; g.y += dir.y*k; g.z += dir.z*k;
        if (g.incen) { g.fuseAt = now; continue; }      // the incendiary bursts on what it hits
        if (g.wallGear) {                               // SINEVA's gear sets on top of things; off a side it drops straight down
          if (best.axis === 1 && g.vy < 0 && !onBody) { svWallSet(room, g, now); grens.splice(i, 1); continue; }
          if (best.axis !== 1) { g.x -= dir.x * 0.2; g.z -= dir.z * 0.2; }
          g.vx = 0; g.vz = 0; if (g.vy > 0) g.vy = 0; if (onBody) g.y -= Math.min(0.1, g.y); continue;
        }
        if (best.axis === 0) g.vx = -g.vx; else if (best.axis === 1) g.vy = -g.vy; else g.vz = -g.vz;
        const keep = onBody ? GRENADE.bodyBounce : GRENADE.bounce;
        g.vx *= keep; g.vy *= keep; g.vz *= keep;
      } else { g.x += sx; g.y += sy; g.z += sz; }
    }
    if (g.y < 0.08) {                                   // the floor is not a collider box
      g.y = 0.08;
      if (g.incen) { g.y = 0; g.fuseAt = now; continue; }
      if (g.wallGear) { g.y = 0; svWallSet(room, g, now); grens.splice(i, 1); continue; }
      if (g.vy < 0) { g.vy = -g.vy * GRENADE.bounce; g.vx *= GRENADE.friction; g.vz *= GRENADE.friction; }
      if (Math.abs(g.vy) < 0.6) g.vy = 0;
    }
  }

  // ---- Salvo's shells and bomblets, each on its own moment ----
  for (let i = room.blasts.length - 1; i >= 0; i--) {
    const b = room.blasts[i]; if (now < b.at) continue;
    room.blasts.splice(i, 1);
    blastAt(room, b.x, b.y, b.z, b.by, b.cfg, now, b.name);
  }

  // ---- TxF's laser and missiles ----
  tickAirCharges(room, now, dt);   // Blast's Air Charges
  tickLasers(room, now, dt);
  tickTxfMissiles(room, now, dt);

  // ---- Blast's zone: regenerate while it runs ----
  for (const pl of players.values())
    if (pl.alive && pl.zoneUntil > now && pl.hp < 100) pl.hp = Math.min(100, pl.hp + ZONE.regen * dt);

  // ---- Aseed's focus ends: HP over max goes; the med kit heals ----
  for (const pl of players.values()) {
    if (pl.boss || pl.npc) continue;
    const max = maxHpOf(pl);
    if (pl.focusOver && !(pl.focusUntil > now)) { pl.focusOver = false; if (pl.hp > max) pl.hp = max; }
    if (pl.hp < (pl.medLastHp == null ? pl.hp : pl.medLastHp)) pl.hurtAt = now;   // any drop is a hit
    if (pl.medOn && pl.alive && match.phase === 'live' && pl.hp < max && now - (pl.hurtAt || 0) >= MEDKIT.waitMs)
      pl.hp = Math.min(max, pl.hp + MEDKIT.rate * dt);
    if (!pl.alive) pl.medOn = false;
    pl.medLastHp = pl.hp;
  }

  // ---- Smoke clouds: expire, and tag whoever is standing in one ----
  for (let i = smokes.length - 1; i >= 0; i--) if (smokes[i].until <= now) smokes.splice(i, 1);
  for (const pl of players.values()) {
    if (!pl.alive) { pl.markedUntil = 0; pl.markedBy = null; continue; }
    for (const sm of smokes) {
      if (sm.by === pl.id) continue;                    // your own smoke won't tag you
      const sy = sm.y || 0;                            // clouds can sit on crates now
      if ((pl.y || 0) < sy - 0.6 || (pl.y || 0) > sy + SMOKE.top) continue;
      if (Math.hypot(pl.x - sm.x, pl.z - sm.z) > SMOKE.radius) continue;
      pl.markedUntil = now + SMOKE.markMs;              // renews while they stay in
      pl.markedBy = sm.by;
      break;
    }
    if (pl.markedUntil && pl.markedUntil <= now) { pl.markedUntil = 0; pl.markedBy = null; }
  }

  // ---- Ground fire: expire pools, and set light to anyone standing in one ----
  for (let i = fires.length - 1; i >= 0; i--) if (fires[i].until <= now) fires.splice(i, 1);
  const standingInFire = (e, id, y) => {
    for (const f of fires) {
      if (f.by === id) continue;                       // your own pool won't burn you
      if (f.at > now) continue;                        // still falling
      const fy = f.y || 0;                             // pools can sit on crates now
      if ((y || 0) < fy - 0.6 || (y || 0) > fy + FIRE.top) continue;
      if (Math.hypot(e.x - f.x, e.z - f.z) > (f.r || FIRE.radius)) continue;
      return f;
    }
    return null;
  };
  const scorch = (e, id, y) => {
    if (!e.alive) { e.inFire = false; return; }
    const f = standingInFire(e, id, y);
    if (f) {
      if (!e.burnUntil) e.burnNext = now + 1000;       // first tick a second from now
      e.burnUntil = now + FIRE.graceMs;                // renews while they stand in it
      e.burnBy = f.by;
      // never let walking into a pool slow an existing, fiercer burn
      e.burnRate = Math.max(e.burnRate || 0, f.dps || FIRE.dps);
      e.inFire = f;
    } else if (e.inFire) {
      // Just stepped out: they walk away still alight, but at the lower
      // lingering rate. A fiercer burn from a direct hit keeps precedence.
      const was = e.inFire; e.inFire = false;
      if (e.burnRate === (was.dps || FIRE.dps)) e.burnRate = was.lingerDps || FIRE.lingerDps;
      const until = now + (was.lingerMs || FIRE.lingerMs);
      if (e.burnUntil < until) e.burnUntil = until;
      if (!e.burnNext || e.burnNext > now + 1000) e.burnNext = now + 1000;
    }
  };
  for (const pl of players.values()) scorch(pl, pl.id, pl.y);

  // ---- Passive detection: let expired reveals lapse ----
  for (const p of players.values()) {
    if (p.detectUntil && now >= p.detectUntil) { p.detectUntil = 0; p.detectTarget = null; }
  }

  // ---- Resupply crate: top up ammo, and pay out once a round ----
  for (const pl of players.values()) {
    if (!pl.alive || pl.boss) continue;
    const near = Math.hypot(pl.x - room.resupply.x, pl.z - room.resupply.z) <= RESUPPLY.radius;
    if (!near) { pl.inResupply = false; continue; }
    if (pl.inResupply) continue;                 // already standing in it
    pl.inResupply = true;
    let paid = 0, ammo = true, waitS = 0;
    if (match.phase === 'live') {
      if (!match.resupplyBy) {
        match.resupplyBy = pl.id;                // the cash is one per round
        paid = RESUPPLY.cash; pl.money += paid;
        io.to(room.id).emit('claimed', { name: pl.name, cash: paid });
      }
      if (now >= (match.ammoAt || 0)) {          // and the ammo one per 30s
        match.ammoAt = now + RESUPPLY.ammoMs;
        io.to(room.id).emit('ammotaken', { name: pl.name, secs: RESUPPLY.ammoMs/1000 });
      } else { ammo = false; waitS = Math.ceil((match.ammoAt - now) / 1000); }
    }
    if (ammo) for (const g of pl.guns) fillAmmo(pl, g);     // the server's copy too
    io.to(pl.id).emit('resupply', { cash: paid, ammo, in: waitS,
      ammoNow: ammo ? pl.guns.map(g => ({ slot: g, mag: ammoOf(pl, g).mag,
                                          reserve: ammoOf(pl, g).reserve })) : [] });
  }

  /* ---- Health potions: one use each, and your own falloff ---- */
  if (match.phase === 'live') for (const pl of players.values()) {
    if (!pl.alive || pl.boss || pl.hp >= maxHpOf(pl)) continue;          // no point walking over one at full
    for (const pot of (room.potions || [])) {
      if (pot.taken) continue;
      if (Math.hypot(pl.x - pot.x, pl.z - pot.z) > POTION.radius) continue;
      const nth = Math.min(pl.potions || 0, POTION.heals.length - 1);
      const heal = POTION.heals[nth];
      pot.taken = true;
      pl.potions = (pl.potions || 0) + 1;
      pl.hp = Math.min(maxHpOf(pl), pl.hp + heal);
      io.to(pl.id).emit('healed', { heal, hp: pl.hp, nth: pl.potions, left: potionMask(room) });
      io.to(room.id).emit('potiongone', { name: pl.name });
      break;                                           // one per tick, not the whole set
    }
  }

  // ---- Burn damage over time ----
  const burnTick = (e, isPlayer) => {
    if (!e.burnUntil || !e.alive) return;
    if (now > e.burnUntil) { e.burnUntil = 0; e.burnRate = 0; return; }
    if (now < (e.burnNext || 0)) return;
    e.burnNext = now + 1000;
    if (isPlayer && mates(room, players.get(e.burnBy), e)) { e.burnUntil = 0; e.burnRate = 0; return; }   // a teammate's fire does not burn you
    e.hp -= svTake(e, (e.burnRate || XBOW.burnDps) * blastMul(e) * poisonMul(e) * wardenTake(e)); hitBy(e, e.burnBy, true);
    if (e.hp <= 0 && e.alive) {
      eliminate(room, e, isPlayer);
      const killer = players.get(e.burnBy);
      if (killer) killer.kills++;
      if (isPlayer) e.deaths++;
      io.to(room.id).emit('kill', { by: killer ? killer.name : 'fire', byId: e.burnBy, victim: isPlayer ? e.name : 'a bot', head:false });
    }
  };
  for (const pl of players.values()) burnTick(pl, true);
  svTick(room, now, dt);                  // SINEVA: his shields, charge, rage and walls
  ghostTick(room, now);                   // 信标: the spikes' bleeding, and pulling them out
  mambaTick(room, now);                   // 曼巴: poison, healing, giddy smoke
  wardenTick(room, now, dt);              // 典狱长: collars in flight, the searchlight


  tickRobots(room, now, dt);              // Silvars' sensor, drone and dog

  // broadcast a snapshot of the whole world
  recordHistory(room, now);               // for rewinding shots onto past positions
  sendMeta(room, false);                  // only when names, money or score move
  io.to(room.id).emit('snapshot', encodeSnapshot(room, now));
}

server.listen(PORT, () => console.log(`Elite Force MP server on http://localhost:${PORT}`));

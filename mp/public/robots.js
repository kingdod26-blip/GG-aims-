/* =============================================================
   Crimson X — robots.js  (unnumbered: loads right after maps.js)

   SILVARS' ROBOTS: the sensor (V), the drone (G) and the dog (X).
   Designed 2026-11-27 with Jack (PLAN-characters.md); the drone and dog
   look and behave after Saltline's Gull and Hound, Crimson X's own
   versions, silver with crimson trim.

   Like maps.js this file is pure logic: no THREE, no document. The
   server REQUIRES it and runs it for every room; the browser loads it
   and runs the very same code on the practice range. One copy of the
   rules, so the range cannot teach you a robot the match does not have.

   Everything that touches the world goes through a small adapter `W`
   that each side builds (server.js `robotWorld`, session.js
   `localRobotWorld`):
     W.G                 robotGeo(map): collision for flying, rays, the
                         dog's ground grid
     W.now               ms
     W.owner(id)         { x, y, z, yaw, alive } or null
     W.enemies(ownerId)  [{ id, x, y, z, st, alive }]   who it may hurt
     W.known(ownerId)    Map id -> until: Linked Sight, what the team sees
     W.reveal(ownerId, id)          put someone in Linked Sight
     W.hurt(robot, target, dmg, how)   damage, credited to the owner
     W.fx(kind, data)    something to see or hear (shots, beeps, crashes)
     W.gone(robot, why)  a robot has been removed ('destroyed' / 'crash' / 'owner')
   ============================================================= */

const SILV = {
  /* Linked Sight: an enemy seen by Silvars or any of his robots is shown
     to him, with a health bar over the head, for `linkMs`. */
  linkMs: 2000,
  /* Only his ROBOTS light someone up for him, never his own eyes; and once
     they have, Linked Sight is spent for `linkCdMs` (Jack, 2026-11-27). The
     robots still share what they (and he) see with each other, cooldown or
     not: that is how the drone knows whom to hunt. */
  linkCdMs: 20000,
  sight: 45,               // how far a robot (or Silvars) can see someone
  coneCos: Math.cos(100 * Math.PI / 180),   // robots: a 200-degree cone, as Saltline's
  ownCos: Math.cos(50 * Math.PI / 180),     // Silvars himself: what is on his screen, roughly
  /* V. Placed by hand on a surface (within `reach`), it sits proud of it
     and is visible to everyone. It scans only when someone walks into its
     radius, then needs `rescanMs` before it can trigger again; placing a
     new one is on `cdMs`, per charge (Jack, 2026-11-27: two of them).
     Any damage destroys it. */
  /* Two charges, each back 30s after it is used, like the grenade's; two
     can be out at once, and placing a third takes the oldest away. */
  sensor: { charges: 2, maxOut: 2, cdMs: 30000, rescanMs: 30000, radius: 8, reach: 2.6, hp: 1, r: 0.16 },
  /* G. One drone at a time, 60 HP. It hunts what the team can see; once it
     has had its own eyes on someone for `lockMs` it dives, hits for `dmg`
     and is destroyed by the crash. The cooldown starts when it is SENT. */
  drone: { lifeMs: 20000, cdMs: 40000, hp: 60, dmg: 40, lockMs: 1000, speed: 9, diveSpeed: 22, diveMs: 2200,
           lockRange: 22, standOff: 9, alt: 3.2, hitR: 0.95, r: 0.5, follow: 2.6 },
  /* X. The dog, 200 HP, until it is destroyed; then `cdMs`. It stays within
     `leash` of Silvars. Released, it RUNS `runDist` the way he faces and
     pounces on anyone it meets; after that it follows, shoots (`gunDmg`
     every `gunMs` out to `gunRange`, with a `teleMs` warning first) and
     bites anyone who comes close. Speed is sprint speed: Saltline's Hound
     runs 4.5, slower than our walk, which could never keep up. */
  /* ORDERS (Jack, 2026-11-27): pressing X (dog) or G (drone) again while it
     is out sends it to the spot you aim at, up to `orderRange` from you, to
     GUARD it: it stays there and fights anyone who comes near (the dog
     within `guardLeash` of the spot). An order at your own feet (within
     `recallR`) calls it back; so does walking more than `orderRange` from
     the spot. */
  order: { range: 20, recallR: 3 },
  /* The dog is 50 HP behind a 40 shield (Jack, 2026-11-28). The shield takes
     every hit first, and a hit bigger than what is left of it (a sniper
     round) only breaks the shield: nothing carries through, so no single
     shot kills the dog. */
  dog: { lifeMs: 120000, cdMs: 70000, hp: 50, shield: 40, leash: 15, guardLeash: 8, speed: 8.4, gunDmg: 10, gunMs: 500, gunRange: 20,
         spread: 0.045, teleMs: 400, bite: 25, biteRange: 2.1, biteMs: 1200, lunge: 0.28,
         runDist: 10, runSpeed: 9.5, pounceR: 3.5, r: 0.5, eye: 0.75, follow: 2.4 },
};

/* SALVO (Jack, 2026-11-28; PLAN-characters.md section 4): the fire-and-
   explosives agent, after Delta Force's Uluru. Lives here, not in server.js
   or the client, because both sides need the same numbers and this is the
   one file both load.
   - passive: `blastMul` of all fire and explosive damage reaches him.
   - G: the composite incendiary. Bursts on its first impact into a fire pool
     stronger than Aseed's (`pool`); right-click makes it a frag with a 1s fuse.
   - V: a shell barrage, aimed and pressed: `warnMs` of warning, then
     `shells` shells at random in `radius` over `spanMs`, up to `dmg` each.
   - X: a missile he flies through its own camera for up to `lifeMs`; on
     impact `dmg`, then `bomblets` smaller blasts around it. It is a robot
     (kind 'missile') so the gun code that hits Silvars' drone hits it too:
     `hp` is a few rifle hits. */
const SALVO = {
  blastMul: 0.25,
  incen: { charges: 2, cdMs: 30000, speed: 17, fragFuseMs: 1000, maxFuseMs: 4000,
           pool: { radius: 5.5, ms: 12000, dps: 26, lingerDps: 8, lingerMs: 6000 } },
  frag: { radius: 8, full: 2, dmg: 90, fx: 1.45 },   // wider than Blast's (5.5); fx scales the explosion to match
  barrage: { range: 100, cdMs: 50000,   // range 60 -> 100m with the binoculars (Jack, 2026-11-30)
             warnMs: 2000, spanMs: 3000, shells: 6, radius: 10,
             blast: { radius: 4.5, full: 1.2, dmg: 60 } },
  missile: { cdMs: 60000, lifeMs: 8000, speed: 22, boost: 2.5, boostAcc: 40, turn: 2.2,   // boost: W while flying it, up to speed x boost hp: 40, r: 0.4,
             blast: { radius: 4.5, full: 1.2, dmg: 75 },
             bomblets: 4, spread: 2.6, bombletMs: 350, bomb: { radius: 2.8, full: 0.6, dmg: 25 } },
};
/* Damage from a blast at distance d: full inside `full`, linear to nothing
   at `radius`. Shared so the range and the match cannot disagree. */
/* V needs OPEN SKY over where it lands (Jack, 2026-11-29: "v should not be
   able to be used indoors"): false if any box or roof is overhead at (x, z)
   - a roof, an upper floor, a gallery, a pipe rack. `rects` as maps.js
   makes them (mapRects + mapRoofRects). */
function openSky(rects, x, y, z){
  for (const r of rects)
    if (x > r.minx && x < r.maxx && z > r.minz && z < r.maxz && r.miny > y + 0.3) return false;
  return true;
}
/* Where V's shells land (Jack, 2026-12-02: "summons the barrage in that
   area ... the landing should be straight down"): spread over the whole
   circle, one per slice of it so they never bunch, and each one drops
   straight down onto whatever is under its own spot - the ground, a crate,
   a roof - not onto the height of the point you aimed at. Returns
   [dx, dz, ms from now, y] per shell. `rects` as for openSky. */
function barrageLayout(rects, x, z){
  const B = SALVO.barrage, out = [], off = Math.random() * Math.PI * 2;
  for (let k = 0; k < B.shells; k++){
    const a = off + (k + 0.15 + Math.random() * 0.7) / B.shells * Math.PI * 2;
    const r = B.radius * Math.sqrt(0.08 + 0.92 * Math.random());
    const dx = Math.cos(a) * r, dz = Math.sin(a) * r, px = x + dx, pz = z + dz;
    let y = 0;
    for (const q of rects) if (px > q.minx && px < q.maxx && pz > q.minz && pz < q.maxz && q.maxy > y) y = q.maxy;
    out.push([+dx.toFixed(2), +dz.toFixed(2), Math.round(B.warnMs + (B.shells > 1 ? k / (B.shells - 1) : 0) * B.spanMs), +y.toFixed(2)]);
  }
  /* the order they fall in is shuffled, so the barrage does not walk round the circle */
  for (let i = out.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); const t = out[i][2]; out[i][2] = out[j][2]; out[j][2] = t; }
  return out;
}
function blastDamage(cfg, d){
  if (d >= cfg.radius) return 0;
  if (d <= cfg.full) return cfg.dmg;
  return Math.round(cfg.dmg * (1 - (d - cfg.full) / (cfg.radius - cfg.full)));
}

/* TxF, THE HIDDEN AGENT (Jack, 2026-11-28; PLAN-characters.md section 7).
   Summoned only by a secret code in the CALLSIGN box, typed every time.
   One per room. Numbers shared by the server and the range, like SALVO.
   - passive: flies (double-tap Space), `hp` 500, no fall damage.
   - V: a laser held down the crosshair: `dps` to `range`, walls stop it,
     `heatMs` of firing then an overheat that takes `coolMs` to clear.
   - G: teleport, aimed and pressed, up to `range`; 2 charges.
   - X: a pulse: everyone within `radius` takes `dmg` and is shown to him
     through walls for `showMs`. */
const TXF = {
  hp: 500,
  fly: { speed: 12, fast: 18, up: 8, accel: 10 },
  laser: { dps: 300, range: 120, heatMs: 4000, coolMs: 6000, tickMs: 50 },
  tele: { range: 200, charges: 2, cdMs: 8000 },
  pulse: { radius: 200, dmg: 40, showMs: 8000, cdMs: 25000 },
  /* HIS OWN WEAPONS (Jack, 2026-11-28): TxF carries no normal gun and no
     blade. 1 the minigun: spins up, then 20 a round at 20 a second; no
     magazine, it overheats after heatMs of firing and takes coolMs.
     2 the missile: 200 at the centre falling to nothing at 75m, walls
     block it, he is immune to his own; 3 charges, 20s each. */
  mg: { dmg: 20, rateMs: 50, spinMs: 400, heatMs: 6000, coolMs: 3000, range: 300, spread: 0.05, adsSpread: 0.012, recoil: 0.0035 },
  /* 3 INFERNO (Jack's HP210 picture): a fire shotgun. One cone of fire a
     shot: `dmg` inside `full`, falling to nothing at `range`, inside a cone
     of `cone` radians each side; walls block it. It sets the target burning
     at `burnDps` for `burnMs`. `rateMs` between shots, `mag` then `reloadMs`. */
  inferno: { dmg: 120, full: 7, range: 20, cone: 0.22, burnDps: 8, burnMs: 4000, rateMs: 200, mag: 20, reloadMs: 2500 },   // 300 RPM semi-auto, 20m, 20 a magazine (Jack)
  /* F ARC BLADES (Jack's picture): twin energy blades. Left-click slashes
     for `dmg` within `reach` (the sword's arc and pace); right-click lets
     the lightning out in a `burstR` burst round him for `burstDmg`, then
     `burstCdMs`. Walls block the burst. */
  arc: { dmg: 50, reach: 7, arc: 0.55,   // reach 3.5 -> 5 with the longer blades, then 6, then 7 (Jack, 2026-11-29)
          rateMs: 360, burstR: 4, burstDmg: 80, burstCdMs: 8000,
          stabDmg: 80, stabCos: 0.8,    // the right-click's stab itself: 80 to the one target in front, within `reach` (Jack, 2026-12-03), then the shockwave
          stabLunge: 0.12,              // the stab steps you forward this many seconds at dash speed (~2.4m) (Jack, 2026-12-09)
          /* THE THREE-HIT COMBO (Jack's storyboard, 2026-11-29). Left-click walks
             the chain; stop for windowMs and it starts again. `ms` is how long
             that swing takes before the next may start; `arc` the cosine of
             its half-width (smaller is wider); `lunge` a step forward in s at
             dash speed; `cleave` hits everyone in the arc, not just the
             nearest. No swing explodes: the blast is the right-click's alone. */
          combo: [
            /* any two swings kill a 100 HP player (Jack, 2026-11-29); no step on 01 */
            /* the order Jack set on 2026-12-02 ("312"): Overhead first, then Cross
               Cut, then Pivot Sweep. `k` is the swing's own key (its look, trail,
               sound and name), so the order is only this list's. */
            { id: 'overhead', k: 3, dmg: 100, reach: 7,   arc: 0.60, ms: 560 },               // Overhead Finisher: 12 o'clock down to 6
            { id: 'cross',    k: 1, dmg: 55,  reach: 7,   arc: 0.30, ms: 300 },               // Cross Cut: fast, flat across the body, right to left
            { id: 'sweep',    k: 2, dmg: 65,  reach: 7,   arc: -0.05, ms: 380, cleave: true }, // Pivot Sweep: low left up to high right, through all in front
          ],
          windowMs: 1200,
          knock: 3 },                          // the right-click shockwave throws everyone it hits this far back
  missile: { charges: 3, cdMs: 20000, speed: 45, lifeMs: 6000, r: 0.35,
             blast: { radius: 75, full: 6, dmg: 200 } },   // 75m (Jack: 75% of the first 100m)
};
/* 德穆兰 (young), Haavk's senior manager (Jack, 2026-12-01; PLAN-characters.md
   section 9; built 2026-12-03, dm.js). Shared by the server and the range.
   - danger: her passive. Anyone within `range` who can see her and has his
     crosshair within `aimR` of her body lights that side of her screen.
   - threat (V): 20s of threat display; 40s from activation; steadier aim
     (`coneMul`) and faster while aiming (`adsMoveMul`); V again steps the
     zoom 2x, 4x, off.
   - car (G): the seeker bomb car, 2 charges, 60s each. Thrown, it drives to
     the nearest enemy it can see, locks within `lockR`, and blows up
     `fuseMs` later. Low HP: it can be shot.
   - strike (X): a pulse reveals everyone within `range` for `showMs`; while
     they show, X sends a missile at the one aimed at (2 of them). Each drops
     from `startH` above and homes in. 60s after the second, or when the 8s
     run out. */
const DMS = {
  danger: { range: 80, aimR: 0.8, tickMs: 150 },
  threat: { ms: 20000, cdMs: 40000, coneMul: 0.6, adsMoveMul: 1.25, zooms: [1, 2, 4], holdMs: 5000 },   // holdMs: a spotted bracket stays this long out of sight
  car: { charges: 2, cdMs: 60000, hp: 20, speed: 7, seek: 40, lockR: 1.0, fuseMs: 400, lifeMs: 12000, roam: 12,   // fuse 1000 -> 400 (Jack, 2026-12-05: explode faster)
         scale: 0.6,                              // drawn and hit at 60% (Jack, 2026-12-05: smaller), ~0.36m across
         throwV: 11, throwUp: 3, gravity: 18,     // she THROWS it (Jack, 2026-12-03): out along her aim, an arc, then it drives
         blast: { radius: 3, full: 1.2, dmg: 35 } },
  strike: { range: 80, showMs: 8000, missiles: 2, cdMs: 60000, pickCos: Math.cos(14 * Math.PI / 180), hp: 30,
            speed: 32, startH: 45, lifeMs: 4000, blast: { radius: 3, full: 1, dmg: 40 },
            /* each call drops `perCall` bombs, a beat apart and a little spread (Jack, 2026-12-03: "each call drops 3", 40 each) */
            perCall: 3, stagger: 5, spread: 1.2 },
};
/* The code is never written down anywhere in the game: only a hash of it.
   Spaces, emoji variation marks and letter case do not matter, and the
   danger sign may go first or last. */
const TXF_HASHES = ['2dq6mkd6ga0', 'ktk1gcs6zc'];
function txfHash(str){
  let h1 = 0xdeadbeef ^ 0x7f1, h2 = 0x41c6ce57 ^ 0x7f1;
  for (let i = 0, ch; i < str.length; i++){ ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
function txfCodeOk(s){
  if (typeof s !== 'string' || s.length > 32) return false;
  const n = s.normalize('NFC').replace(/[\s️︎]/g, '').toLowerCase();
  return TXF_HASHES.includes(txfHash(n));
}

/* ---------------------------------------------------------------
   Geometry. Built once per map and cached, on either side.
   `move` stops a flying body (glass and rails too), `ray` stops a shot
   or a look (glass and rails let them through, the roof does not).
   --------------------------------------------------------------- */
const ROBOT_GEO = {};
function robotGeo(map){
  if (ROBOT_GEO[map.id]) return ROBOT_GEO[map.id];
  /* the browser has maps.js's functions as globals; Node asks for them */
  const M = (typeof mapRects !== 'undefined')
    ? { mapRects, mapWallRects, mapRoofRects, mapCeilingRect, mapRoofY } : require('./maps.js');
  const move = M.mapRects(map).concat(M.mapWallRects(map));
  const ray = move.filter(r => !r.glass).concat(M.mapRoofRects(map), [M.mapCeilingRect(map)]);
  const a = map.arena + 2;
  const G = { id: map.id, arena: map.arena, move, ray, all: move.concat(M.mapRoofRects(map), [M.mapCeilingRect(map)]),
              roofY: M.mapRoofY(map), stamp: 1 };
  /* a coarse 2D bucket grid over both lists, so a ray only tests the boxes
     in the cells it passes through rather than all two thousand */
  const CELL = 8, N = Math.ceil(2 * a / CELL);
  G.cell = CELL; G.n = N; G.o = -a;
  const buckets = list => {
    const b = Array.from({ length: N * N }, () => []);
    list.forEach((r, i) => {
      const x0 = Math.max(0, Math.floor((r.minx - G.o) / CELL)), x1 = Math.min(N - 1, Math.floor((r.maxx - G.o) / CELL));
      const z0 = Math.max(0, Math.floor((r.minz - G.o) / CELL)), z1 = Math.min(N - 1, Math.floor((r.maxz - G.o) / CELL));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) b[z * N + x].push(i);
    });
    return b;
  };
  G.rayB = buckets(G.ray); G.allB = buckets(G.all);
  G.rayMark = new Uint32Array(G.ray.length); G.allMark = new Uint32Array(G.all.length);
  /* The dog's ground: a grid of cells a body 0.4m round can stand in at
     floor level. Anything that reaches below 0.85m and above 0.3m blocks
     (a stair's first tread does not; a slab overhead does not). */
  const GC = 0.75, GN = Math.ceil(2 * a / GC), R = 0.4;
  const grid = new Uint8Array(GN * GN);
  for (const r of move) {
    if (r.miny > 0.85 || r.maxy < 0.3) continue;
    const x0 = Math.max(0, Math.floor((r.minx - R - G.o) / GC)), x1 = Math.min(GN - 1, Math.floor((r.maxx + R - G.o) / GC));
    const z0 = Math.max(0, Math.floor((r.minz - R - G.o) / GC)), z1 = Math.min(GN - 1, Math.floor((r.maxz + R - G.o) / GC));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) grid[z * GN + x] = 1;
  }
  G.gc = GC; G.gn = GN; G.grid = grid;
  return (ROBOT_GEO[map.id] = G);
}

/* slab test: entry t along a ray, the face's axis, or null */
function robotRayBox(ox, oy, oz, dx, dy, dz, r){
  let t0 = -Infinity, t1 = Infinity, axis = -1;
  const P = [ox, oy, oz], D = [dx, dy, dz], MN = [r.minx, r.miny, r.minz], MX = [r.maxx, r.maxy, r.maxz];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-9) { if (P[k] < MN[k] || P[k] > MX[k]) return null; continue; }
    let a = (MN[k] - P[k]) / D[k], b = (MX[k] - P[k]) / D[k];
    if (a > b) { const s = a; a = b; b = s; }
    if (a > t0) { t0 = a; axis = k; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (t1 < 0) return null;
  return { t: Math.max(0, t0), axis, inside: t0 < 0 };
}
/* Nearest hit along o + dir*t for t in (0, maxT], against `which` ('ray'
   or 'all'). Returns { t, axis, nx, ny, nz } or null. */
function robotRay(G, ox, oy, oz, dx, dy, dz, maxT, which){
  const list = which === 'all' ? G.all : G.ray, B = which === 'all' ? G.allB : G.rayB;
  const mark = which === 'all' ? G.allMark : G.rayMark;
  const stamp = (G.stamp = (G.stamp + 1) >>> 0) || (G.stamp = 1);
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  const cx0 = Math.max(0, Math.floor((Math.min(ox, ex) - G.o) / G.cell)), cx1 = Math.min(G.n - 1, Math.floor((Math.max(ox, ex) - G.o) / G.cell));
  const cz0 = Math.max(0, Math.floor((Math.min(oz, ez) - G.o) / G.cell)), cz1 = Math.min(G.n - 1, Math.floor((Math.max(oz, ez) - G.o) / G.cell));
  let best = null;
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
    for (const i of B[cz * G.n + cx]) {
      if (mark[i] === stamp) continue; mark[i] = stamp;
      const h = robotRayBox(ox, oy, oz, dx, dy, dz, list[i]);
      if (!h || h.inside || h.t > maxT || h.t < 1e-4) continue;
      if (!best || h.t < best.t) best = h;
    }
  }
  if (!best) return null;
  const s = [dx, dy, dz][best.axis] > 0 ? -1 : 1;
  best.nx = best.axis === 0 ? s : 0; best.ny = best.axis === 1 ? s : 0; best.nz = best.axis === 2 ? s : 0;
  return best;
}
/* Can a look (or a shot) get from a to b? */
function robotLos(G, ax, ay, az, bx, by, bz){
  const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
  if (d < 0.05) return true;
  const h = robotRay(G, ax, ay, az, dx / d, dy / d, dz / d, d - 0.05, 'ray');
  return !h;
}
/* A target's chest, and whether it is still a target. */
const robotChestY = e => (e.y || 0) + ([1.1, 0.75, 0.35][e.st | 0] || 1.1);
const robotBodyTop = e => (e.y || 0) + ([1.8, 1.15, 0.7][e.st | 0] || 1.8);

/* ---------------------------------------------------------------
   The dog's ground: A* on the grid, then string-pulled.
   --------------------------------------------------------------- */
function gridCell(G, x, z){ return [Math.floor((x - G.o) / G.gc), Math.floor((z - G.o) / G.gc)]; }
function gridFree(G, cx, cz){ return cx >= 0 && cz >= 0 && cx < G.gn && cz < G.gn && !G.grid[cz * G.gn + cx]; }
function gridNearestFree(G, cx, cz, maxR){
  if (gridFree(G, cx, cz)) return [cx, cz];
  for (let r = 1; r <= (maxR || 6); r++)
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      if (gridFree(G, cx + dx, cz + dz)) return [cx + dx, cz + dz];
    }
  return null;
}
function gridLine(G, ax, az, bx, bz){        // every cell on the way is free (a supercover walk)
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (G.gc * 0.4)) + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = gridCell(G, ax + (bx - ax) * t, az + (bz - az) * t);
    if (!gridFree(G, c[0], c[1])) return false;
  }
  return true;
}
function gridPath(G, sx, sz, gx, gz, maxNodes){
  const s = gridNearestFree(G, ...gridCell(G, sx, sz), 3), g = gridNearestFree(G, ...gridCell(G, gx, gz), 8);
  if (!s || !g) return null;
  const N = G.gn, start = s[1] * N + s[0], goal = g[1] * N + g[0];
  if (start === goal) return [[gx, gz]];
  const open = [], came = new Map(), gs = new Map([[start, 0]]), closed = new Set();
  const hx = i => { const x = i % N, z = (i / N) | 0; return Math.hypot(x - g[0], z - g[1]); };
  const push = (i, f) => { open.push([f, i]); let k = open.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (open[p][0] <= open[k][0]) break; [open[p], open[k]] = [open[k], open[p]]; k = p; } };
  const pop = () => { const top = open[0], last = open.pop();
    if (open.length) { open[0] = last; let k = 0;
      for (;;) { const l = 2 * k + 1, r = l + 1; let m = k;
        if (l < open.length && open[l][0] < open[m][0]) m = l;
        if (r < open.length && open[r][0] < open[m][0]) m = r;
        if (m === k) break; [open[m], open[k]] = [open[k], open[m]]; k = m; } }
    return top; };
  push(start, hx(start));
  let n = 0, found = false;
  while (open.length && n++ < (maxNodes || 5000)) {
    const [, cur] = pop();
    if (cur === goal) { found = true; break; }
    if (closed.has(cur)) continue; closed.add(cur);
    const cx = cur % N, cz = (cur / N) | 0, gc = gs.get(cur);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (!gridFree(G, nx, nz)) continue;
      if (dx && dz && (!gridFree(G, cx + dx, cz) || !gridFree(G, cx, cz + dz))) continue;   // no corner cutting
      const ni = nz * N + nx, ng = gc + (dx && dz ? 1.4142 : 1);
      if (ng < (gs.has(ni) ? gs.get(ni) : Infinity)) { gs.set(ni, ng); came.set(ni, cur); push(ni, ng + hx(ni)); }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let c = goal; c !== undefined && c !== start; c = came.get(c)) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => [G.o + ((c % N) + 0.5) * G.gc, G.o + (((c / N) | 0) + 0.5) * G.gc]);
  pts[pts.length - 1] = [gx, gz];
  // string-pull: from each kept point, skip ahead to the furthest one in a straight free line
  const out = []; let from = [sx, sz], i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !gridLine(G, from[0], from[1], pts[j][0], pts[j][1])) j--;
    out.push(pts[j]); from = pts[j]; i = j + 1;
  }
  return out;
}

/* ---------------------------------------------------------------
   Making and breaking robots
   --------------------------------------------------------------- */
let robotSeq = 0;
function makeRobot(kind, owner, x, y, z, extra){
  const S = SILV[kind] || SALVO[kind] || DMS[kind] || BEACON[kind] || GARN[kind];
  return Object.assign({ id: (robotSeq = (robotSeq + 1) & 0xffff), kind, owner, x, y, z, vx: 0, vy: 0, vz: 0,
                         yaw: 0, hp: S.hp, maxHp: S.hp, shield: S.shield || 0, state: 'idle', t: 0, lock: 0, alive: true }, extra || {});
}
/* Is this robot hit by a ray? Returns t or Infinity. */
function robotHitT(r, ox, oy, oz, dx, dy, dz){
  if (GARN_KIND[r.kind]) return garnHitT(r, ox, oy, oz, dx, dy, dz);
  const c = r.kind === 'dog' ? [r.x, (r.y || 0) + 0.55, r.z, 0.55]
          : r.kind === 'drone' ? [r.x, r.y, r.z, 0.55]
          : r.kind === 'missile' ? [r.x, r.y, r.z, SALVO.missile.r + 0.15]
          : r.kind === 'car' ? [r.x, (r.y || 0) + 0.22 * DMS.car.scale, r.z, 0.36 * DMS.car.scale]
          : r.kind === 'strike' ? [r.x, r.y, r.z, 0.4]
          : r.kind === 'beacon' ? [r.x, (r.y || 0) + 0.3, r.z, BEACON.beacon.r]
          : [r.x, r.y, r.z, 0.22];
  const lx = c[0] - ox, ly = c[1] - oy, lz = c[2] - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > c[3] * c[3]) return Infinity;
  const t = tca - Math.sqrt(c[3] * c[3] - d2);
  return t >= 0 ? t : (tca >= 0 ? 0 : Infinity);
}
function robotCenterY(r){ return r.kind === 'tank' ? (r.y || 0) + 0.55 : r.kind === 'beacon' ? (r.y || 0) + 0.3 : r.kind === 'dog' ? (r.y || 0) + 0.55 : r.kind === 'car' ? (r.y || 0) + 0.22 * DMS.car.scale : r.y; }
/* Damage to a robot. Returns true when that destroyed it. */
function damageRobot(r, dmg){
  if (!r.alive) return false;
  if (r.shield > 0) { r.shield = Math.max(0, r.shield - dmg); return false; }   // the shield eats the whole hit
  r.hp -= dmg;
  if (r.hp <= 0) { r.hp = 0; r.alive = false; r.why = 'destroyed'; return true; }
  return false;
}

/* ---------------------------------------------------------------
   Seeing
   --------------------------------------------------------------- */
function robotSees(W, r, e, eyeY, fwdX, fwdZ, cos){
  const ey = robotChestY(e), dx = e.x - r.x, dz = e.z - r.z, dy = ey - eyeY, d = Math.hypot(dx, dy, dz);
  if (d > SILV.sight) return false;
  // within 6m it notices you whichever way it faces
  if (fwdX !== undefined && d > 6) { const h = Math.hypot(dx, dz) || 1; if ((dx * fwdX + dz * fwdZ) / h < cos) return false; }
  return robotLos(W.G, r.x, eyeY, r.z, e.x, ey, e.z) || robotLos(W.G, r.x, eyeY, r.z, e.x, robotBodyTop(e) - 0.15, e.z);
}
/* The live enemy this robot should be after: one IT can see first, then the
   nearest the team can see (Linked Sight). */
function robotPick(W, r, enemies, eyeY, maxFromOwner, owner){
  const known = W.known(r.owner);
  let best = null, bestD = Infinity;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (maxFromOwner && owner && Math.hypot(e.x - owner.x, e.z - owner.z) > maxFromOwner) continue;
    const own = r.seen && r.seen.has(e.id);
    const kn = own || (known.get(e.id) || 0) > W.now;
    if (!kn) continue;
    const d = Math.hypot(e.x - r.x, (e.y || 0) - (r.y || 0), e.z - r.z) - (own ? 1000 : 0);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

/* ---------------------------------------------------------------
   One tick for every robot in `list` (removes the dead).
   --------------------------------------------------------------- */
function stepRobots(W, list, dt){
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    const owner = W.owner(r.owner);
    if (!owner || !owner.alive) { r.alive = false; r.why = 'owner'; }
    if (r.alive && r.empUntil > W.now) r.t += dt * 1000;            // 加尼耶's EMP mine: switched off, its time still runs
    else if (r.alive) {
      const enemies = W.enemies(r.owner);
      if (GARN_KIND[r.kind]) stepGarn(W, r, owner, enemies, dt, list);   // 加尼耶's machines (GARN, below)
      else if (r.kind === 'sensor') stepSensor(W, r, enemies);
      else if (r.kind === 'drone') stepDrone(W, r, owner, enemies, dt);
      else if (r.kind === 'dog') stepDog(W, r, owner, enemies, dt);
      /* Salvo's missile is flown by its owner (the client sends where it is);
         here it only ages, and runs out of fuel at lifeMs */
      else if (r.kind === 'missile'){ r.t += dt * 1000; if (r.t >= SALVO.missile.lifeMs){ r.alive = false; r.why = 'expired'; } }
      else if (r.kind === 'car') stepCar(W, r, enemies, dt);
      else if (r.kind === 'strike') stepStrike(W, r, enemies, dt);
      else if (r.kind === 'beacon') stepBeacon(r, owner, dt);   // 信标's X (beacon.js)
    }
    if (!r.alive) { list.splice(i, 1); W.gone(r, r.why || 'destroyed'); }
  }
}

function stepSensor(W, r, enemies){
  if (W.now < (r.readyAt || 0)) return;
  const R = SILV.sensor.radius;
  let hit = false;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (Math.hypot(e.x - r.x, robotChestY(e) - r.y, e.z - r.z) > R) continue;
    if (!robotLos(W.G, r.x + r.nx * 0.2, r.y + r.ny * 0.2, r.z + r.nz * 0.2, e.x, robotChestY(e), e.z)) continue;
    W.reveal(r.owner, e.id); hit = true;
  }
  if (hit) {
    r.readyAt = W.now + SILV.sensor.rescanMs; r.pinged = W.now;
    W.fx('beep', { x: r.x, y: r.y, z: r.z, id: r.id });
  }
}

/* Fly toward (gx, gy, gz) at up to `spd`, never through anything solid. */
function droneFly(W, r, gx, gy, gz, spd, dt){
  const dx = gx - r.x, dy = gy - r.y, dz = gz - r.z, d = Math.hypot(dx, dy, dz);
  const want = Math.min(spd, d * 2.2);
  const tx = d > 0.01 ? dx / d * want : 0, ty = d > 0.01 ? dy / d * want : 0, tz = d > 0.01 ? dz / d * want : 0;
  const k = 1 - Math.exp(-6 * dt);                      // eases in and out, like the Gull
  r.vx += (tx - r.vx) * k; r.vy += (ty - r.vy) * k; r.vz += (tz - r.vz) * k;
  const sx = r.vx * dt, sy = r.vy * dt, sz = r.vz * dt, len = Math.hypot(sx, sy, sz);
  if (len < 1e-5) return true;
  const h = robotRay(W.G, r.x, r.y, r.z, sx / len, sy / len, sz / len, len + SILV.drone.r, 'all');
  if (!h) { r.x += sx; r.y += sy; r.z += sz; r.stuck = 0; return true; }
  // blocked: slide along the face it met, and lift over it if that is what is in the way
  if (h.axis !== 0) r.x += sx; if (h.axis !== 1) r.y += sy; if (h.axis !== 2) r.z += sz;
  if (h.axis === 0) r.vx = 0; else if (h.axis === 1) r.vy = 0; else r.vz = 0;
  r.stuck = (r.stuck || 0) + dt;
  if (r.stuck > 0.4 && !robotRay(W.G, r.x, r.y, r.z, 0, 1, 0, 1.2, 'all')) r.y += Math.min(4, spd) * dt;
  return false;
}

function stepDrone(W, r, owner, enemies, dt){
  const D = SILV.drone;
  r.t += dt * 1000;
  /* It lasts 20s (Jack, 2026-11-27), then powers down - unless it is already
     diving, which it finishes. The 40s starts when it is gone. */
  if (r.t >= D.lifeMs && r.state !== 'dive') { r.alive = false; r.why = 'expired'; return; }
  // what its own camera sees (the cone is about the way it is heading)
  const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
  r.seen = new Set();
  for (const e of enemies) if (e.alive && robotSees(W, r, e, r.y, fx, fz, SILV.coneCos)) { r.seen.add(e.id); W.reveal(r.owner, e.id); }

  if (r.state === 'dive') {
    const e = enemies.find(q => q.id === r.target && q.alive);
    if (e) { r.ax = e.x; r.ay = robotChestY(e); r.az = e.z; }
    const dx = r.ax - r.x, dy = r.ay - r.y, dz = r.az - r.z, d = Math.hypot(dx, dy, dz) || 1;
    r.vx = dx / d * D.diveSpeed; r.vy = dy / d * D.diveSpeed; r.vz = dz / d * D.diveSpeed;
    r.yaw = Math.atan2(-dx, -dz);
    const step = D.diveSpeed * dt;
    // reaching them is the hit; meeting a wall first is a crash with nothing to show for it
    const h = robotRay(W.G, r.x, r.y, r.z, dx / d, dy / d, dz / d, Math.min(step, d), 'all');
    if (e && d <= D.hitR + step && (!h || h.t >= d - D.hitR)) {
      W.hurt(r, e, D.dmg, 'drone');
      W.fx('crash', { x: e.x, y: robotChestY(e), z: e.z, id: r.id, hit: 1 });
      r.alive = false; r.why = 'crash'; return;
    }
    if (h || W.now - r.diveAt > D.diveMs || r.y < 0.2) {
      const t = h ? h.t : step;
      W.fx('crash', { x: r.x + dx / d * t, y: r.y + dy / d * t, z: r.z + dz / d * t, id: r.id, hit: 0 });
      r.alive = false; r.why = 'crash'; return;
    }
    r.x += dx / d * step; r.y += dy / d * step; r.z += dz / d * step;
    return;
  }

  guardCheck(r, owner);
  const e = robotPick(W, r, enemies, r.y);
  if (!e && r.guard) {
    /* guarding: hover over the spot, turning slowly to watch round it */
    r.state = 'guard'; r.lock = 0; r.target = null;
    droneFly(W, r, r.guard.x, (r.guard.y || 0) + D.alt + Math.sin(r.t / 600) * 0.15, r.guard.z, D.speed, dt);
    r.yaw += dt * 0.6;
    return;
  }
  if (!e) {
    /* Nothing to hunt: it hangs BEHIND Silvars, over his right shoulder
       (Jack, 2026-11-27, after trying an orbit: "just make it stay behind
       me"), and looks the way HE is looking rather than back at him. */
    r.state = 'follow'; r.lock = 0; r.target = null;
    const ox = owner.x + Math.cos(owner.yaw) * 1.2 + Math.sin(owner.yaw) * D.follow;
    const oz = owner.z - Math.sin(owner.yaw) * 1.2 + Math.cos(owner.yaw) * D.follow;
    droneFly(W, r, ox, (owner.y || 0) + D.alt - 0.6 + Math.sin(r.t / 600) * 0.15, oz, D.speed, dt);
    const tyaw = owner.yaw;
    r.yaw += Math.atan2(Math.sin(tyaw - r.yaw), Math.cos(tyaw - r.yaw)) * Math.min(1, dt * 3);
    return;
  }
  r.target = e.id;
  const dx = e.x - r.x, dz = e.z - r.z, hd = Math.hypot(dx, dz) || 1;
  const tyaw = Math.atan2(-dx, -dz);
  r.yaw += Math.atan2(Math.sin(tyaw - r.yaw), Math.cos(tyaw - r.yaw)) * Math.min(1, dt * 6);
  const ownEyes = r.seen.has(e.id);
  const dist = Math.hypot(dx, robotChestY(e) - r.y, dz);
  if (ownEyes && dist <= D.lockRange) {
    // the lock: a full second of its own eyes on them, and they can see and hear it coming
    if (r.state !== 'lock') { r.state = 'lock'; r.lock = 0; W.fx('lock', { x: r.x, y: r.y, z: r.z, id: r.id }); }
    r.lock += dt * 1000;
    droneFly(W, r, r.x, Math.max(r.y, robotChestY(e) + 1.2), r.z, D.speed * 0.4, dt);   // hold position while it locks
    if (r.lock >= D.lockMs) { r.state = 'dive'; r.diveAt = W.now; r.ax = e.x; r.ay = robotChestY(e); r.az = e.z; W.fx('dive', { x: r.x, y: r.y, z: r.z, id: r.id }); }
    return;
  }
  // hunting: close in to a stand-off above them, the lock starts again from nothing
  r.state = 'hunt'; r.lock = 0;
  const k = Math.max(0, hd - D.standOff) / hd;
  droneFly(W, r, r.x + dx * k, Math.max((e.y || 0) + D.alt, robotChestY(e) + 1.6), r.z + dz * k, D.speed, dt);
}

function dogMoveTo(W, r, gx, gz, spd, dt){
  const G = W.G;
  if (!r.path || Math.hypot(gx - (r.pgx || 1e9), gz - (r.pgz || 1e9)) > 1.5 || W.now - (r.planAt || 0) > 1200) {
    r.path = gridLine(G, r.x, r.z, gx, gz) ? [[gx, gz]] : gridPath(G, r.x, r.z, gx, gz, 4000);
    r.pgx = gx; r.pgz = gz; r.planAt = W.now;
  }
  if (!r.path || !r.path.length) { r.speed = 0; return false; }
  const p = r.path[0], dx = p[0] - r.x, dz = p[1] - r.z, d = Math.hypot(dx, dz);
  if (d < 0.25) { r.path.shift(); if (!r.path.length) { r.speed = 0; return true; } return false; }
  const step = Math.min(d, spd * dt);
  const nx = r.x + dx / d * step, nz = r.z + dz / d * step;
  const c = gridCell(G, nx, nz);
  if (!gridFree(G, c[0], c[1]) && gridFree(G, ...gridCell(G, r.x, r.z))) { r.path = null; r.speed = 0; return false; }
  r.x = nx; r.z = nz; r.speed = step / dt;
  const tyaw = Math.atan2(-dx, -dz);
  r.yaw += Math.atan2(Math.sin(tyaw - r.yaw), Math.cos(tyaw - r.yaw)) * Math.min(1, dt * 8);
  return false;
}
function dogFace(r, x, z, dt){
  const tyaw = Math.atan2(-(x - r.x), -(z - r.z));
  r.yaw += Math.atan2(Math.sin(tyaw - r.yaw), Math.cos(tyaw - r.yaw)) * Math.min(1, dt * 7);
  return Math.abs(Math.atan2(Math.sin(tyaw - r.yaw), Math.cos(tyaw - r.yaw)));
}
function dogBite(W, r, e){
  r.biteAt = W.now; r.lungeT = SILV.dog.lunge;
  W.hurt(r, e, SILV.dog.bite, 'bite');
  W.fx('bite', { x: e.x, y: robotChestY(e), z: e.z, id: r.id });
}

function stepDog(W, r, owner, enemies, dt){
  const S = SILV.dog;
  r.t += dt * 1000;
  r.y = 0;
  /* It lasts 120s, then powers down and is gone; the 70s starts then, the
     same as if it had been destroyed (Jack, 2026-11-27). */
  if (r.t >= S.lifeMs) { r.alive = false; r.why = 'expired'; return; }
  if (r.lungeT > 0) r.lungeT = Math.max(0, r.lungeT - dt);
  const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw), eye = S.eye;
  r.seen = new Set();
  for (const e of enemies) if (e.alive && robotSees(W, r, e, eye, fx, fz, SILV.coneCos)) { r.seen.add(e.id); W.reveal(r.owner, e.id); }

  /* Released: run the way Silvars faced, and pounce on anyone met */
  if (r.state === 'run') {
    for (const e of enemies) {
      if (!e.alive || !r.seen.has(e.id)) continue;
      if (Math.hypot(e.x - r.x, e.z - r.z) <= S.pounceR) { dogBite(W, r, e); r.state = 'idle'; r.path = null; return; }
    }
    const step = S.runSpeed * dt;
    const nx = r.x + r.rdx * step, nz = r.z + r.rdz * step;
    const c = gridCell(W.G, nx, nz);
    r.ran += step;
    if (!gridFree(W.G, c[0], c[1]) || r.ran >= S.runDist) { r.state = 'idle'; r.speed = 0; r.path = null; return; }
    r.x = nx; r.z = nz; r.speed = S.runSpeed;
    return;
  }

  guardCheck(r, owner);
  const anchor = r.guard || owner, leash = r.guard ? S.guardLeash : S.leash;
  const leashOK = (x, z) => Math.hypot(x - anchor.x, z - anchor.z) <= leash;
  const e = robotPick(W, r, enemies, eye, leash + S.gunRange, anchor);
  if (!e && r.guard) {
    /* guarding: go to the spot and hold it, watching away from where he is */
    r.state = 'guard'; r.aimFrom = 0;
    if (Math.hypot(r.x - r.guard.x, r.z - r.guard.z) > 0.8) dogMoveTo(W, r, r.guard.x, r.guard.z, S.speed, dt);
    else { r.speed = 0; dogFace(r, r.x + (r.x - owner.x), r.z + (r.z - owner.z), dt); }
    return;
  }
  if (!e) {
    /* Heel: it stays NEAR Silvars, on whichever side it already is, and only
       moves when he gets more than a few metres away - turning on the spot
       does not send it running round behind him (Jack, 2026-11-27). */
    r.state = 'follow'; r.aimFrom = 0;
    const od = Math.hypot(r.x - owner.x, r.z - owner.z);
    if (od > S.follow + 2 || r.heeling) {
      r.heeling = true;
      const k = od > 0.01 ? S.follow / od : 0;
      const bx = owner.x + (r.x - owner.x) * k, bz = owner.z + (r.z - owner.z) * k;   // the near point on its own side
      if (dogMoveTo(W, r, bx, bz, od > 7 ? S.speed : S.speed * 0.6, dt) || od <= S.follow + 0.3) r.heeling = false;
    } else {
      r.speed = 0;
      dogFace(r, r.x + (r.x - owner.x), r.z + (r.z - owner.z), dt);   // facing outward, on watch
    }
    return;
  }
  r.state = 'engage'; r.target = e.id;
  const dx = e.x - r.x, dz = e.z - r.z, d = Math.hypot(dx, dz);
  const own = r.seen.has(e.id);
  // close: bite
  if (d <= S.biteRange && Math.abs((e.y || 0) - r.y) < 1.2) {
    r.speed = 0; dogFace(r, e.x, e.z, dt);
    if (W.now - (r.biteAt || 0) >= S.biteMs) dogBite(W, r, e);
    return;
  }
  // in sight and in range: plant and shoot, after a short warning
  if (own && d <= S.gunRange) {
    r.speed = 0;
    const off = dogFace(r, e.x, e.z, dt);
    if (!r.aimFrom) { r.aimFrom = W.now; W.fx('dogtele', { x: r.x, y: eye, z: r.z, id: r.id }); }
    // close the gap to bite range if the target is near and the leash allows
    if (d < 6 && leashOK(e.x, e.z)) { dogMoveTo(W, r, e.x, e.z, S.speed, dt); }
    if (off < 0.25 && W.now - r.aimFrom >= S.teleMs && W.now - (r.shotAt || 0) >= S.gunMs) {
      r.shotAt = W.now;
      const ox = r.x - Math.sin(r.yaw) * 0.45, oz = r.z - Math.cos(r.yaw) * 0.45, oy = eye + 0.1;
      const tx = e.x, ty = robotChestY(e), tz = e.z;
      let ddx = tx - ox, ddy = ty - oy, ddz = tz - oz; const L = Math.hypot(ddx, ddy, ddz) || 1;
      ddx = ddx / L + (Math.random() * 2 - 1) * S.spread; ddy = ddy / L + (Math.random() * 2 - 1) * S.spread * 0.6; ddz = ddz / L + (Math.random() * 2 - 1) * S.spread;
      const n = Math.hypot(ddx, ddy, ddz); ddx /= n; ddy /= n; ddz /= n;
      // does the round meet their body (a column 0.35 round) before a wall?
      const wall = robotRay(W.G, ox, oy, oz, ddx, ddy, ddz, S.gunRange + 2, 'ray');
      const lx = tx - ox, lz = tz - oz, along = lx * ddx + (ty - oy) * ddy + lz * ddz;
      const px = ox + ddx * along, py = oy + ddy * along, pz = oz + ddz * along;
      const miss = Math.hypot(px - tx, pz - tz), hitBody = along > 0 && miss < 0.36 && py > (e.y || 0) && py < robotBodyTop(e);
      const landed = hitBody && (!wall || wall.t > along);
      const endT = landed ? along : (wall ? wall.t : S.gunRange);
      W.fx('dogshot', { x: ox, y: oy, z: oz, ex: ox + ddx * endT, ey: oy + ddy * endT, ez: oz + ddz * endT, id: r.id, hit: landed ? 1 : 0 });
      if (landed) W.hurt(r, e, S.gunDmg, 'dog');
    }
    return;
  }
  // otherwise hunt toward them, but never past the leash
  r.aimFrom = 0;
  let gx = e.x, gz = e.z;
  const od = Math.hypot(gx - anchor.x, gz - anchor.z);
  if (od > leash) { gx = anchor.x + (gx - anchor.x) / od * leash; gz = anchor.z + (gz - anchor.z) / od * leash; }
  dogMoveTo(W, r, gx, gz, S.speed, dt);
}

/* A guard order lapses when Silvars is more than the order range from the
   spot: the robot comes back to him. */
/* ---------------------------------------------------------------
   德穆兰's seeker bomb car and her strike missiles (DMS)
   --------------------------------------------------------------- */
function dmBlast(W, r, x, y, z, cfg, how){
  W.fx('dmboom', { x, y, z, r: cfg.radius, id: r.id, kind: r.kind });
  for (const e of W.enemies(r.owner, true)) {              // true: 信标 unseen is still hurt by it
    if (!e.alive) continue;
    const ey = robotChestY(e), d = Math.hypot(e.x - x, ey - y, e.z - z);
    const dmg = blastDamage(cfg, d); if (!dmg) continue;
    if (d > 0.6 && !robotLos(W.G, x, y + 0.2, z, e.x, ey, e.z)) continue;    // cover takes it
    W.hurt(r, e, dmg, how);
  }
  r.alive = false; r.why = 'boom';
}
/* The car drives on the ground grid: the dog's path-finding when there is a
   path, and straight at it (turning off a little round anything in the way)
   when there is not. A failed plan is not retried for a second. */
function carSteer(W, r, gx, gz, spd, dt){
  if (W.now - (r.noPath || -1e9) > 1000) {
    const before = r.speed; dogMoveTo(W, r, gx, gz, spd, dt);
    if (r.speed > 0) return;
    if (!r.path) r.noPath = W.now;
  }
  const G = W.G, dx = gx - r.x, dz = gz - r.z, d = Math.hypot(dx, dz) || 1, step = Math.min(d, spd * dt);
  for (const a of [0, 0.6, -0.6, 1.2, -1.2]) {
    const c = Math.cos(a), sn = Math.sin(a), ux = (dx * c - dz * sn) / d, uz = (dx * sn + dz * c) / d;
    const nx = r.x + ux * step, nz = r.z + uz * step;
    if (gridFree(G, ...gridCell(G, nx, nz))) { r.x = nx; r.z = nz; r.speed = step / dt; r.yaw = Math.atan2(-ux, -uz); return; }
  }
  r.speed = 0;
}
/* In the air after the throw: it flies, a wall stops it, and it lands on
   the ground or on whatever top it comes down on. */
function carFly(W, r, dt){
  const S = DMS.car;
  r.vy -= S.gravity * dt;
  const sx = r.vx * dt, sy = r.vy * dt, sz = r.vz * dt, d = Math.hypot(sx, sy, sz);
  if (d > 1e-5) {
    const h = robotRay(W.G, r.x, r.y + 0.2, r.z, sx / d, sy / d, sz / d, d + 0.25, 'ray');
    if (h) {
      if (h.ny > 0.5) { r.x += sx / d * h.t; r.z += sz / d * h.t; r.y = Math.max(0, r.y + sy / d * h.t); r.air = false; r.vx = r.vz = r.vy = 0; W.fx('carland', { x: r.x, y: r.y, z: r.z }); return; }
      r.vx = r.vz = 0;                                    // it hit a wall: it drops down that face
      r.y += sy; return;
    }
  }
  r.x += sx; r.y += sy; r.z += sz;
  if (r.y <= 0) { r.y = 0; r.air = false; r.vx = r.vz = r.vy = 0; W.fx('carland', { x: r.x, y: 0, z: r.z }); }
}
function stepCar(W, r, enemies, dt){
  const S = DMS.car;
  r.t += dt * 1000;
  if (r.air) { carFly(W, r, dt); if (r.air) return; }
  const raised = r.y > 0.05;                            // landed on a top: it cannot drive off it, it waits there
  if (r.t >= S.lifeMs) return dmBlast(W, r, r.x, r.y + 0.3, r.z, S.blast, 'car');       // out of charge: it goes off where it stands
  if (r.fuse > 0) { r.fuse -= dt * 1000; r.speed = 0; if (r.fuse <= 0) dmBlast(W, r, r.x, r.y + 0.3, r.z, S.blast, 'car'); return; }
  /* it hunts the nearest enemy within reach */
  let best = null, bd = S.seek;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - r.x, e.z - r.z); if (d < bd) { bd = d; best = e; }
  }
  if (best) {
    r.state = 'hunt';
    if (bd <= S.lockR + (raised ? 1.5 : 0)) { r.fuse = S.fuseMs; r.state = 'lock'; W.fx('carlock', { id: r.id, x: r.x, y: r.y + 0.3, z: r.z }); return; }
    if (!raised) carSteer(W, r, best.x, best.z, S.speed, dt); else r.speed = 0;
    return;
  }
  /* nobody near: it runs on the way it was thrown for a moment, then waits */
  r.state = 'run';
  r.ranT = (r.ranT || 0) + dt;
  if (!raised && r.ranT < S.roam / S.speed) carSteer(W, r, r.x + r.rdx * 3, r.z + r.rdz * 3, S.speed * 0.8, dt);
  else r.speed = 0;
}
function stepStrike(W, r, enemies, dt){
  const S = DMS.strike;
  r.t += dt * 1000;
  const e = enemies.find(q => q.id === r.target && q.alive);
  if (e) { r.lx = e.x; r.ly = robotChestY(e); r.lz = e.z; }
  const tx = r.lx, ty = r.ly, tz = r.lz;
  const dx = tx - r.x, dy = ty - r.y, dz = tz - r.z, d = Math.hypot(dx, dy, dz) || 1;
  const step = S.speed * dt;
  if (d <= Math.max(0.7, step) || r.t >= S.lifeMs) return dmBlast(W, r, tx, ty, tz, S.blast, 'strike');
  const ux = dx / d, uy = dy / d, uz = dz / d;
  /* cover overhead stops it: it goes off where it hits */
  const h = robotRay(W.G, r.x, r.y, r.z, ux, uy, uz, step + 0.3, 'ray');
  if (h) return dmBlast(W, r, r.x + ux * h.t, r.y + uy * h.t, r.z + uz * h.t, S.blast, 'strike');
  r.x += ux * step; r.y += uy * step; r.z += uz * step;
  r.yaw = Math.atan2(-ux, -uz); r.pitch = Math.asin(Math.max(-1, Math.min(1, uy)));
}
function guardCheck(r, owner){
  if (r.guard && Math.hypot(r.guard.x - owner.x, r.guard.z - owner.z) > SILV.order.range) { r.guard = null; r.path = null; }
}
/* Where an order sends a robot: what the look meets within range (a wall, a
   crate, the floor), or the end of the range along it. Returns { x, y, z }
   (y the floor under it), or null for "come back" (aimed at your own feet). */
function robotOrderPoint(G, ex, ey, ez, dx, dy, dz, feetY){
  const R = SILV.order.range;
  const h = robotRay(G, ex, ey, ez, dx, dy, dz, R, 'ray');
  let t = h ? h.t : (dy < -0.05 ? Math.min(R, (ey - (feetY || 0)) / -dy) : R);
  // stop just short of a wall so the spot is in front of it, not inside it
  if (h && h.axis !== 1) t = Math.max(0, t - 0.6);
  const x = ex + dx * t, z = ez + dz * t;
  if (Math.hypot(x - ex, z - ez) <= SILV.order.recallR) return null;
  return { x, y: h && h.axis === 1 && dy < 0 ? ey + dy * t : (feetY || 0), z };
}

/* What goes on the wire for each robot, and back. Short keys: this is
   sent to the room every tick while any robot is out. */
const ROBOT_STATES = ['idle', 'follow', 'hunt', 'lock', 'dive', 'run', 'engage', 'guard'];
function robotWire(r, now){
  if (GARN_KIND[r.kind]) return garnWire(r, now);
  return { em: r.empUntil > now ? 1 : undefined, i: r.id, k: r.kind === 'dog' ? 'g' : r.kind === 'drone' ? 'd' : r.kind === 'missile' ? 'm' : r.kind === 'car' ? 'c' : r.kind === 'strike' ? 'x' : r.kind === 'beacon' ? 'b' : 's', o: r.owner,
           x: +r.x.toFixed(2), y: +(r.y || 0).toFixed(2), z: +r.z.toFixed(2), w: +(r.yaw || 0).toFixed(2),
           h: Math.round(r.hp), sh: r.shield ? Math.round(r.shield) : undefined, s: Math.max(0, ROBOT_STATES.indexOf(r.state)),
           l: r.kind === 'drone' ? +Math.min(1, (r.lock || 0) / SILV.drone.lockMs).toFixed(2) : 0,
           q: r.kind === 'missile' || r.kind === 'strike' ? +(r.pitch || 0).toFixed(2) : undefined,
           f: r.kind === 'car' && r.fuse > 0 ? 1 : undefined,
           n: r.kind === 'sensor' ? [+r.nx.toFixed(2), +r.ny.toFixed(2), +r.nz.toFixed(2)] : undefined,
           p: r.kind === 'sensor' ? Math.max(0, Math.round(((r.readyAt || 0) - now) / 1000)) : undefined,
           v: r.kind === 'dog' ? +(r.speed || 0).toFixed(1) : undefined,
           u: r.kind === 'dog' && r.lungeT > 0 ? 1 : undefined,
           e: r.kind === 'dog' || r.kind === 'drone' ? Math.max(0, Math.round((SILV[r.kind].lifeMs - r.t) / 1000)) : undefined };
}

/* 埃米尔·加尼耶 GARNIER, 德穆兰's engineer (Jack, PLAN-characters.md section
   10; built 2026-12-25). The client side is garnier.js, the server's is under
   "加尼耶" in server.js. His machines are robots like Silvars': kinds 'flare',
   'emp' (the mine), 'tank' (the 战车) and 'shell' (its grenade in the air),
   the keys below.
   - fix (passive): his machines mend `rate` HP a second while he is within
     `range` of them.
   - flare (V): goes up over the spot he aims at, up to `range` away, and hangs
     `hangH` over it (lower under a roof) for `lifeMs`. Every `scanMs` it shows
     him every enemy below within `radius`, through walls, for `showMs`.
   - emp (G): set down by hand within `reach`. Live after `armMs`; an enemy
     within `trigR` that it has a clear line to sets it off. Every enemy within
     `radius` with nothing solid between takes `dmg` and has no abilities for
     `offMs`; enemy robots and devices within `radius` are off for as long.
     Soldiers and bosses take the damage and nothing else.
   - tank (X): he drives it from his tablet, standing still. `mg` a round every
     gapMs; `gl` the launcher, `shells` rounds in all; `ram` to anyone it drives
     into. Its cooldown runs from when it is gone.
   Jack's numbers are the plan's; hp of the flare, trigR, armMs, the reaches,
   the tank's size and handling, and the shell's flight and radius are not. */
const GARN = {
  fix:   { rate: 10, range: 10 },
  flare: { hp: 20, charges: 2, cdMs: 45000, range: 60, hangH: 12, riseMs: 900, lifeMs: 15000, scanMs: 3000, radius: 25, showMs: 2000, r: 0.45 },
  emp:   { hp: 1, charges: 2, maxOut: 2, cdMs: 40000, reach: 2.6, armMs: 1000, trigR: 3, radius: 6, dmg: 30, offMs: 5000, r: 0.22 },
  tank:  { hp: 400, lifeMs: 30000, cdMs: 120000, speed: 8, back: 5, acc: 14, turn: 2.2, hw: 0.5, hl: 0.75, hullH: 0.72, h: 1.08, step: 0.36, grav: 24,
           pivot: 0.90, aimRate: 6, up: 0.75, down: 0.45, staleMs: 500,
           mg: { dmg: 15, gapMs: 125, range: 90, spread: 0.018 }, gl: { shells: 3, gapMs: 1500 }, ram: { dmg: 30, speed: 3, againMs: 1000, reach: 0.4 } },
  shell: { hp: 1, speed: 30, grav: 14, lifeMs: 5000, blast: { radius: 3.5, full: 1, dmg: 60 } },
};
const GARN_KIND = { flare: 'f', emp: 'e', tank: 't', shell: 'h' };
/* what an EMP mine cannot switch off: a round already on its way */
const EMP_SAFE = new Set(['missile', 'strike', 'shell']);
/* where a flare hangs for an aim: over the spot he looks at, under any roof */
function flareSpot(G, ox, oy, oz, dx, dy, dz){
  const S = GARN.flare, h = robotRay(G, ox, oy, oz, dx, dy, dz, S.range, 'ray'), lim = G.arena - 1;
  let t = h ? h.t : S.range; if (dy < -1e-4) t = Math.min(t, -oy / dy);
  if (!h || Math.abs(h.ny) < 0.5) t = Math.max(0, t - 0.5); else if (h.ny < 0) t = Math.max(0, t - 0.2);
  const x = Math.max(-lim, Math.min(lim, ox + dx * t)), z = Math.max(-lim, Math.min(lim, oz + dz * t)), y0 = Math.max(0.05, oy + dy * t + (h && h.ny > 0.5 ? 0.05 : 0));
  const down = robotRay(G, x, y0, z, 0, -1, 0, y0, 'ray'), base = Math.max(0, y0 - (down ? down.t : y0)) + 0.05;
  const up = robotRay(G, x, base, z, 0, 1, 0, S.hangH + 0.6, 'ray');
  return { x, y: base + (up ? Math.max(0.6, up.t - 0.6) : S.hangH), z };
}
/* where an EMP mine goes for an aim: the surface within reach, or null */
function empSpot(G, ox, oy, oz, dx, dy, dz){
  const S = GARN.emp, h = robotRay(G, ox, oy, oz, dx, dy, dz, S.reach, 'ray');
  let t = h ? h.t : Infinity, n = h || { nx: 0, ny: 1, nz: 0 };
  if (dy < -1e-4 && -oy / dy < t) { t = -oy / dy; n = { nx: 0, ny: 1, nz: 0 }; }
  if (!(t <= S.reach)) return null;
  return { x: ox + dx * t + n.nx * 0.02, y: oy + dy * t + n.ny * 0.02, z: oz + dz * t + n.nz * 0.02, nx: n.nx, ny: n.ny, nz: n.nz };
}
function stepGarn(W, r, owner, enemies, dt, list){
  if (r.kind !== 'shell' && r.hp < r.maxHp && Math.hypot(owner.x - r.x, (owner.y || 0) - (r.y || 0), owner.z - r.z) <= GARN.fix.range)
    r.hp = Math.min(r.maxHp, r.hp + GARN.fix.rate * dt);
  if (r.kind === 'flare') stepFlare(W, r, enemies, dt);
  else if (r.kind === 'emp') stepEmp(W, r, enemies, dt, list);
  else if (r.kind === 'tank') stepTank(W, r, enemies, dt, list);
  else stepShell(W, r, W.enemies(r.owner, true), dt);                  // a body stops it, seen or not
}
/* made with { sx, sy, sz } (his hand) and { gx, gy, gz } (flareSpot) */
function stepFlare(W, r, enemies, dt){
  const S = GARN.flare; r.t += dt * 1000;
  const k = Math.min(1, r.t / S.riseMs), e = 1 - (1 - k) * (1 - k);
  r.x = r.sx + (r.gx - r.sx) * e; r.y = r.sy + (r.gy - r.sy) * e; r.z = r.sz + (r.gz - r.sz) * e;
  if (k < 1) return;
  const up = r.t - S.riseMs;
  if (up >= S.lifeMs) { r.alive = false; r.why = 'expired'; return; }
  if (up < (r.scans || 0) * S.scanMs) return;
  r.scans = (r.scans || 0) + 1;
  const ids = enemies.filter(q => q.alive && (q.y || 0) < r.y && Math.hypot(q.x - r.x, q.z - r.z) <= S.radius).map(q => q.id);
  W.fx('gscan', { id: r.id, x: r.x, y: r.y, z: r.z });
  if (ids.length) W.mark(r.owner, ids, S.showMs);
}
function stepEmp(W, r, enemies, dt, list){
  const S = GARN.emp; r.t += dt * 1000;
  if (r.t < S.armMs) return;
  const ox = r.x + r.nx * 0.2, oy = r.y + r.ny * 0.2, oz = r.z + r.nz * 0.2;
  const near = (e, R) => e.alive && Math.hypot(e.x - ox, robotChestY(e) - oy, e.z - oz) <= R && robotLos(W.G, ox, oy, oz, e.x, robotChestY(e), e.z);
  /* "near" is measured on the ground: his chest is a metre over a mine on the floor */
  if (!enemies.some(e => Math.hypot(e.x - ox, e.z - oz) <= S.trigR && near(e, S.trigR + 1.2))) return;
  r.alive = false; r.why = 'boom';
  W.fx('gemp', { x: ox, y: oy, z: oz });
  const all = W.enemies(r.owner, true), foes = new Set(all.map(e => e.id));   // 信标 unseen does not set it off, but it hurts him
  for (const e of all) if (near(e, S.radius)) { W.emp(e, S.offMs, r); W.hurt(r, e, S.dmg, 'emp'); }
  for (const q of list) if (q.alive && foes.has(q.owner) && !EMP_SAFE.has(q.kind) && Math.hypot(q.x - ox, robotCenterY(q) - oy, q.z - oz) <= S.radius) q.empUntil = W.now + S.offMs;
}
/* ---------- the 战车 ----------
   Its body is two circles of `hw` along its length against the boxes round it;
   anything up to `step` high is driven onto, and it falls off edges. */
function tankBoxes(G, x, z, fn){
  const c = v => Math.max(0, Math.min(G.n - 1, Math.floor((v - G.o) / G.cell)));
  const x0 = c(x - 2), x1 = c(x + 2), z0 = c(z - 2), z1 = c(z + 2);
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (const i of G.allB[cz * G.n + cx]) fn(G.all[i]);
}
/* the push out of everything solid at (x, y, z, yaw): { x, z, hit } */
function tankPush(G, x, y, z, yaw){
  const S = GARN.tank, R = S.hw, k = S.hl - S.hw, fx = -Math.sin(yaw), fz = -Math.cos(yaw); let hit = false;
  for (const s of [1, -1]) {
    const cx = x + fx * k * s, cz = z + fz * k * s; let bx = 0, bz = 0, deep = 0;
    tankBoxes(G, cx, cz, b => {
      if (b.miny >= y + S.h || b.maxy <= y + S.step) return;
      const dx = cx - Math.max(b.minx, Math.min(cx, b.maxx)), dz = cz - Math.max(b.minz, Math.min(cz, b.maxz)), d = Math.hypot(dx, dz);
      if (d >= R - 1e-4) return;
      let px, pz, dp;
      if (d > 1e-6) { dp = R - d; px = dx / d * dp; pz = dz / d * dp; }
      else {                                                       // its middle is inside: out by the nearest face
        const o = [[b.minx - cx - R, 0], [b.maxx - cx + R, 0], [0, b.minz - cz - R], [0, b.maxz - cz + R]].sort((p, q) => Math.hypot(...p) - Math.hypot(...q))[0];
        px = o[0]; pz = o[1]; dp = Math.hypot(px, pz);
      }
      if (dp > deep) { deep = dp; bx = px; bz = pz; }
    });
    if (deep > 0) { x += bx; z += bz; hit = true; }
  }
  return { x, z, hit };
}
/* the highest top it can stand on at (x, z) from height y */
function tankGround(G, x, y, z){
  const S = GARN.tank, R = S.hw * 0.7; let g = 0;
  tankBoxes(G, x, z, b => { if (b.maxy <= y + S.step && b.maxy > g && x + R > b.minx && x - R < b.maxx && z + R > b.minz && z - R < b.maxz) g = b.maxy; });
  return g;
}
/* somewhere in front of him with room for it, that he can see: { x, y, z } or null */
function tankSpot(G, x, y, z, yaw){
  for (const d of [1.7, 1.4]) for (const a of [0, 0.5, -0.5, 1, -1]) {
    const px = x - Math.sin(yaw + a) * d, pz = z - Math.cos(yaw + a) * d, py = tankGround(G, px, y, pz);
    if (Math.abs(px) > G.arena - 1 || Math.abs(pz) > G.arena - 1 || py < y - 0.6 || tankPush(G, px, py, pz, yaw).hit) continue;
    if (robotLos(G, x, y + 0.9, z, px, py + 0.9, pz)) return { x: px, y: py, z: pz };
  }
  return null;
}
/* its body, for a shot or a ram: the hull and the turret, in its own frame */
const TANK_BOX = [{ minx: -GARN.tank.hw, maxx: GARN.tank.hw, miny: 0.02, maxy: GARN.tank.hullH, minz: -GARN.tank.hl, maxz: GARN.tank.hl },
                  { minx: -0.32, maxx: 0.32, miny: GARN.tank.hullH, maxy: GARN.tank.h, minz: -0.38, maxz: 0.38 }];
function tankHitT(r, ox, oy, oz, dx, dy, dz){
  const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0), px = ox - r.x, pz = oz - r.z;
  let t = Infinity;
  for (const b of TANK_BOX) { const h = robotRayBox(px * c - pz * s, oy - (r.y || 0), px * s + pz * c, dx * c - dz * s, dy, dx * s + dz * c, b); if (h && h.t < t) t = h.t; }
  return t;
}
function garnHitT(r, ox, oy, oz, dx, dy, dz){
  if (r.kind === 'shell') return Infinity;                          // too small and quick to shoot down
  if (r.kind === 'tank') return tankHitT(r, ox, oy, oz, dx, dy, dz);
  const R = GARN[r.kind].r, lx = r.x - ox, ly = r.y - oy, lz = r.z - oz, tca = lx * dx + ly * dy + lz * dz, d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > R * R) return Infinity;
  const t = tca - Math.sqrt(R * R - d2);
  return t >= 0 ? t : (tca >= 0 ? 0 : Infinity);
}
const angStep = (a, b, m) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-m, Math.min(m, d)); };
/* r.cmd, from the tablet: { at, th, st (+ left), ax, ay, az, mg, gl }. Without
   one for `staleMs` it stops where it is and holds its fire. */
function stepTank(W, r, enemies, dt, list){
  const S = GARN.tank, G = W.G;
  r.t += dt * 1000;
  if (r.t >= S.lifeMs) { r.alive = false; r.why = 'expired'; return; }
  const c = r.cmd && W.now - r.cmd.at <= S.staleMs ? r.cmd : null; r.ctl = !!c;
  /* the tracks */
  const th = c ? c.th : 0, want = th > 0 ? th * S.speed : th * S.back, dv = S.acc * dt * (th ? 1 : 1.6);
  r.speed = (r.speed || 0) + Math.max(-dv, Math.min(dv, want - (r.speed || 0)));
  const x0 = r.x, z0 = r.z, yaw0 = r.yaw, yaw = r.yaw + (c ? c.st : 0) * S.turn * dt;
  let x = r.x - Math.sin(yaw) * r.speed * dt, z = r.z - Math.cos(yaw) * r.speed * dt, p = null;
  for (let i = 0; i < 5; i++) { p = tankPush(G, x, r.y, z, yaw); x = p.x; z = p.z; if (!p.hit) break; }
  const lim = G.arena - S.hl; x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
  if (tankPush(G, x, r.y, z, yaw).hit) { x = x0; z = z0; r.yaw = tankPush(G, x0, r.y, z0, yaw).hit ? yaw0 : yaw; r.speed = 0; }   // wedged: it stays where it was
  else r.yaw = yaw;
  r.x = x; r.z = z;
  const real = (-(x - x0) * Math.sin(r.yaw) - (z - z0) * Math.cos(r.yaw)) / Math.max(dt, 1e-4);
  if (Math.abs(real) < Math.abs(r.speed) - 1) r.speed = real;       // a wall takes the speed out of it
  const g = tankGround(G, r.x, r.y, r.z);
  if (g >= r.y) { r.y = g; r.vy = 0; }
  else { r.vy -= S.grav * dt; r.y = Math.max(g, r.y + r.vy * dt); if (r.y === g) r.vy = 0; }
  /* the ram */
  r.rams = r.rams || new Map();
  if (Math.abs(r.speed) > S.ram.speed) for (const e of W.enemies(r.owner, true)) {
    if (!e.alive || (e.y || 0) > r.y + 1 || robotBodyTop(e) < r.y || W.now < (r.rams.get(e.id) || 0)) continue;
    const dx = e.x - r.x, dz = e.z - r.z, side = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw), fore = -(dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw));
    if (Math.abs(side) > S.hw + S.ram.reach || Math.abs(fore) > S.hl + S.ram.reach || fore * r.speed < 0) continue;
    r.rams.set(e.id, W.now + S.ram.againMs);
    W.fx('gram', { x: e.x, y: (e.y || 0) + 0.7, z: e.z }); W.hurt(r, e, S.ram.dmg, 'ram');
  }
  /* the turret follows the tablet's crosshair */
  if (r.tyaw === undefined) { r.tyaw = r.yaw; r.tpitch = 0; r.shells = S.gl.shells; }
  const py = r.y + S.pivot;
  if (c) {
    const dx = c.ax - r.x, dy = c.ay - py, dz = c.az - r.z, h = Math.hypot(dx, dz);
    if (h > 0.3) { r.tyaw = angStep(r.tyaw, Math.atan2(-dx, -dz), S.aimRate * dt); r.tpitch = angStep(r.tpitch, Math.max(-S.down, Math.min(S.up, Math.atan2(dy, h))), S.aimRate * dt); }
  }
  const dir = p2 => { const cp = Math.cos(p2); return [-Math.sin(r.tyaw) * cp, Math.sin(p2), -Math.cos(r.tyaw) * cp]; };
  const mouth = (d, len, side) => { const ox = r.x + Math.cos(r.tyaw) * side, oz = r.z - Math.sin(r.tyaw) * side;
    const hit = robotRay(G, ox, py, oz, d[0], d[1], d[2], len, 'ray'), k = hit ? Math.max(0, hit.t - 0.05) : len; return [ox + d[0] * k, py + d[1] * k, oz + d[2] * k]; };
  /* the machine gun: a round every gapMs, however long a tick is */
  r.mgAcc = Math.min(c && c.mg ? 8 : 1, (r.mgAcc === undefined ? 1 : r.mgAcc) + dt * 1000 / S.mg.gapMs);
  while (c && c.mg && r.mgAcc >= 1) {
    r.mgAcc -= 1;
    const d = dir(r.tpitch).map(v => v + (Math.random() - 0.5) * S.mg.spread), L = Math.hypot(...d); d[0] /= L; d[1] /= L; d[2] /= L;
    const o = [r.x, py, r.z], w = robotRay(G, ...o, ...d, S.mg.range, 'ray'); let t = w ? w.t : S.mg.range;
    if (d[1] < -1e-4) t = Math.min(t, -py / d[1]);
    t = W.round(r, o, d, t, S.mg.dmg);
    const m = mouth(d, 0.75, 0);
    W.fx('gmg', { id: r.id, x: +m[0].toFixed(2), y: +m[1].toFixed(2), z: +m[2].toFixed(2), ex: +(o[0] + d[0] * t).toFixed(2), ey: +(o[1] + d[1] * t).toFixed(2), ez: +(o[2] + d[2] * t).toFixed(2) });
    if (!r.alive) return;
  }
  /* the launcher: lobbed so it lands where the crosshair is */
  if (c && c.gl && r.shells > 0 && W.now >= (r.glAt || 0)) {
    r.shells--; r.glAt = W.now + S.gl.gapMs;
    const V = GARN.shell, h = Math.max(0.5, Math.hypot(c.ax - r.x, c.az - r.z)), dy = c.ay - py, v2 = V.speed * V.speed, q = v2 * v2 - V.grav * (V.grav * h * h + 2 * dy * v2);
    const d = dir(q > 0 ? Math.atan((v2 - Math.sqrt(q)) / (V.grav * h)) : Math.PI / 4), m = mouth(d, 0.5, 0.2);
    list.push(makeRobot('shell', r.owner, m[0], m[1], m[2], { vx: d[0] * V.speed, vy: d[1] * V.speed, vz: d[2] * V.speed, yaw: r.tyaw }));
    W.fx('ggl', { id: r.id, x: m[0], y: m[1], z: m[2] });
  }
}
function stepShell(W, r, enemies, dt){
  const S = GARN.shell; r.t += dt * 1000; r.vy -= S.grav * dt;
  const sx = r.vx * dt, sy = r.vy * dt, sz = r.vz * dt, d = Math.hypot(sx, sy, sz) || 1e-6, ux = sx / d, uy = sy / d, uz = sz / d;
  const h = robotRay(W.G, r.x, r.y, r.z, ux, uy, uz, d, 'all'); let t = h ? Math.max(0, h.t - 0.05) : Infinity;
  if (uy < 0 && r.y + sy <= 0.05) t = Math.min(t, Math.max(0, (r.y - 0.05) / -uy));
  for (const e of enemies) {                                         // a body stops it
    if (!e.alive) continue;
    const b = robotRayBox(r.x, r.y, r.z, ux, uy, uz, { minx: e.x - 0.4, maxx: e.x + 0.4, miny: e.y || 0, maxy: robotBodyTop(e), minz: e.z - 0.4, maxz: e.z + 0.4 });
    if (b && b.t <= d) t = Math.min(t, b.t);
  }
  if (t <= d || r.t >= S.lifeMs) {
    const k = Math.min(t, d); r.x += ux * k; r.y += uy * k; r.z += uz * k; r.alive = false; r.why = 'boom';
    return W.blast(r, S.blast);
  }
  r.x += sx; r.y += sy; r.z += sz;
}
function garnWire(r, now){
  const w = { i: r.id, k: GARN_KIND[r.kind], o: r.owner, x: +r.x.toFixed(2), y: +(r.y || 0).toFixed(2), z: +r.z.toFixed(2), w: +(r.yaw || 0).toFixed(3), h: Math.ceil(r.hp), s: 0,
              em: r.empUntil > now ? 1 : undefined };
  if (r.kind === 'tank') { w.a = +(r.tyaw === undefined ? r.yaw : r.tyaw).toFixed(3); w.q = +(r.tpitch || 0).toFixed(3); w.v = +(r.speed || 0).toFixed(1); w.c = r.ctl ? 1 : 0;
    w.e = Math.max(0, +((GARN.tank.lifeMs - r.t) / 1000).toFixed(1)); w.b = r.shells === undefined ? GARN.tank.gl.shells : r.shells; w.g = Math.max(0, Math.round((r.glAt || 0) - now)); }
  if (r.kind === 'emp') { w.n = [+r.nx.toFixed(2), +r.ny.toFixed(2), +r.nz.toFixed(2)]; w.r = r.t >= GARN.emp.armMs ? 1 : 0; }
  if (r.kind === 'flare') w.e = Math.max(0, +((GARN.flare.riseMs + GARN.flare.lifeMs - r.t) / 1000).toFixed(1));
  return w;
}

/* BLAST'S G: THE AIR CHARGE (Jack, 2026-12-05; it replaces his frag).
   A pressurised sphere of swirling air that flies dead straight (no drop)
   and bursts on the first surface or body it meets, or at `range`, into a
   shockwave. Mostly a push: `dmg` inside `full`, linear to nothing at
   `radius`; enemies inside `radius` are thrown up to `knock` metres
   straight away from it (less further out, never through a wall) and
   lifted `lift`, so they go off ledges. It breaks no terrain and puts out
   every fire pool it reaches. Burst near your own body (`selfR`) it throws
   YOU: `launchV` straight up at the heart of it (a 7m rise against GRAV 24)
   and a shove of `selfPush` m/s away from it that dies away over `pushMs`
   (a wall beside you bounces you back off it), and your fall restarts
   there. Jack, 2026-12-05: "increase the bounce" - was a 5m rise, 2.6m
   reach and a 7 m/s nudge the ground friction ate at once. Smoke stops
   nothing here, so nothing deflects it. The server (server.js 'aircharge')
   and the client (aircharge.js) both read these numbers. */
const AIRC = { charges: 2, cdMs: 15000, speed: 44, range: 60, radius: 4, full: 0.8, dmg: 25,
               knock: 6, knockEdge: 0.4, lift: 0.7, selfR: 4, selfFull: 2.0, selfEdge: 0.7, launchV: 18.3, selfPush: 17, pushMs: 450, shockMs: 1000, shockSlideMs: 250,
               bodyR: 0.45 };

/* BEACON (信标), Jack's design (PLAN-characters.md section 5; built
   2026-12-06). The server (server.js) and the client (beacon.js) both read
   these numbers.
   - slide: his passive, D-Wolf style. C while sprinting: `speed` (sprint
     quick, shaped like Aseed's roll: `speed` easing out to `floor` of it over
     `dur`, about 7m in 0.6s, then a sprint; Space during it
     or within `jumpWinMs` of its end keeps the speed in the air. `downMul`
     less friction while the slide is going downhill. `cdMs` between slides.
   - hook (V): `charges` x `cdMs`, reach `range`. On an enemy: pulled
     `pull` metres toward him (never closer than `near`), staggered
     `stunMs` (no shooting, no moving). On anything else: hold V to hang on
     the rope and swing, up to `swingMs`; Space reels in at `reel`; let go
     to fly off with your speed (capped at `maxSpeed`, under the server's
     MOVE.maxSpeed 20). No aiming while you swing.
   - stun (G): thrown like a grenade, goes off after `fuseMs`; everyone in
     `radius` with nothing solid in between is dazed for `dazeMs` (him too)
     and enemies take `dmg`. Dazed: `slowMul` speed, no sprint, jump or
     abilities, a shaky blurred aim. `charges` x `cdMs`.
   - beacon (X): a robot with `hp`. X plants it at your feet; tap X to go
     back to it (`gapMs` between); hold X (`holdMs`) to take it back. It
     breaks if you get more than `leash` away, and goes when you die. */
const BEACON = {
  slide: { dur: 0.6, speed: 20, floor: 0.42, downMul: 0.35, cdMs: 1000, jumpWinMs: 150 },   // quick, built like Aseed's roll (ROLL): ~7m in 0.6s (Jack, 2026-12-07)
  hook:  { charges: 2, cdMs: 12000, range: 30, pull: 3.2, near: 1.6, stunMs: 500, swingMs: 4000, fastMax: 26, carryAdd: 3, buildAcc: 4, jumpSpeed: 16, pullSpeed: 17, pullAcc: 70, pullGrav: 0.25, pullDamp: 4, maxSpeed: 18, swingMax: 24, steer: 7, swingSteer: 42, orbit: 20, orbitAcc: 65, flyMs: 260, jumpPull: 4 },   // V: a pendulum reeled in at `reel` the whole hold; the recall: a straight pull at pullSpeed
  stun:  { charges: 1, cdMs: 25000, fuseMs: 1500, radius: 6, dmg: 30, dazeMs: 2500, slowMul: 0.5, maxSpeed: 22 },
  beacon: { hp: 60, leash: 40, gapMs: 5000, holdMs: 450, r: 0.3, recalls: 2, lifeMs: 30000, cdMs: 15000 },   // recalls: each beacon pulls you back twice, then it is used up; it lasts lifeMs, and the next one waits cdMs after it goes (Jack, 2026-12-07)
};
function stepBeacon(r, owner, dt){
  r.t += dt * 1000;
  if (r.t >= BEACON.beacon.lifeMs) { r.alive = false; r.why = 'expired'; return; }
  if (Math.hypot(owner.x - r.x, (owner.y || 0) - (r.y || 0), owner.z - r.z) > BEACON.beacon.leash) { r.alive = false; r.why = 'leash'; }
}

/* 曼巴 MAMBA (Jack, PLAN-characters.md section 12; built 2026-12-22). The
   client side is mamba.js, the server's is under "曼巴" in server.js.
   - hang (passive): in the air, hold Shift by a wall: hang up to `ms`.
     Space leaps off it (`leapUp` up, `leapOut` away from the wall).
   - boost (V): the next jump. `rise` = sqrt(2.5) x a jump's 10.5 m/s, which
     is 2.5 times the height. Only the height: he goes any way he moves.
     Off a wall the same speed goes along the look, at least `minUp` up.
     `cdMs` runs from the jump.
   - smoke (G): thrown like the grenade; opens after `fuseMs` into a cloud
     `radius` across the middle (5m wide) for `ms`. Opponents in it are giddy,
     and for `lingerMs` after.
   - sting (X): `darts` of each kind, each back `cdMs` after its shot.
     heal: `now`, then `per` a second x `ticks`. poison: `per` a second x
     `ticks`, slowed to `slowMul`, giddy, shaking; a head hit blinds
     `blindMs` (`darkMs` of it nearly black). self: his own poison.
     A second poison dart starts the count again, it does not add up. */
const MAMBA = {
  hang:  { ms: 2000, reach: 0.35, leapUp: 9.5, leapOut: 7 },
  boost: { charges: 2, cdMs: 6000, rise: 16.6, minUp: 7 },
  smoke: { charges: 1, cdMs: 20000, fuseMs: 1300, radius: 2.5, top: 3, ms: 10000, lingerMs: 2000, maxSpeed: 26 },
  /* hurtMul: anyone with his poison in them, himself too, takes this much more
     from every hit, blast and burn (Jack, 2026-12-22); not from the poison
     itself or a fall. Not soldiers or bosses. */
  sting: { hurtMul: 1.2, darts: 3, cdMs: 20000, gapMs: 900, range: 200, blindMs: 10000, darkMs: 3000,
           heal:   { now: 30, per: 5, ticks: 4, everyMs: 1000 },
           poison: { per: 10, ticks: 8, everyMs: 1000, slowMul: 0.6 },
           /* and what it gives him while it runs (Jack, 2026-12-22): faster, a jump
              1.4x as high (jumpMul is its speed, sqrt 1.4), the sights up twice as fast */
           self:   { per: 15, ticks: 4, everyMs: 2000, speedMul: 1.3, jumpMul: 1.183, aimRate: 20 } },
};

/* SINEVA 深蓝 (Jack, PLAN-characters.md section 6; built 2026-12-25). The
   client side is sineva.js, the server's is under "SINEVA" in server.js.
   - athlete (passive): walk and sprint x `speedMul`, a jump 30% higher
     (`jumpMul` is its speed, sqrt 1.3), sights up at `aimRate` (10 is normal).
   - shield (V): `pressMs` to punch the button, then `hp` points that take
     damage before his health, until shot off; `cdMs` from when it breaks.
   - wall (G, a tap): thrown, it sets where it lands into two halves of `half`
     HP, `w` x `h` metres, facing him, for `ms`; at most `up` of his at once.
     Fire (`fireDps` a second from a pool) and blasts (x `blastMul`) eat it faster.
   - charge (G, held `holdMs`): one of the same charges. He runs behind a
     shield of `hp` that takes what comes from the front (`frontCos`).
     A click hits: `reach` in front of the shield (`ahead` of him).
   - rage (X): +`hp`, damage taken x `take`, close combat on the right button,
     and he feels who hits him (`senseMs`). Then `windMs` at x `windMul`.
   Soldiers and bosses take the damage only: never thrown or stunned. */
const SINEVA = {
  athlete: { speedMul: 1.15, jumpMul: 1.14, aimRate: 14 },
  shield:  { hp: 50, pressMs: 600, cdMs: 30000 },
  wall:    { charges: 2, cdMs: 35000, up: 2, w: 3, h: 1.5, thick: 0.16, half: 225, ms: 60000,
             fireDps: 45, blastMul: 2, speed: 13, maxSpeed: 24, fuseMs: 6000, holdMs: 250 },
  charge:  { ms: 4000, speed: 11, fast: 13, rage: 15, both: 17, hp: 225, frontCos: 0.5, ahead: 0.7,
             dmg: 35, knock: 4, stunMs: 1000, reach: 2.5, gapMs: 600 },
  rage:    { ms: 30000, hp: 75, take: 0.7, cdMs: 90000, windMs: 2000, windMul: 0.6, senseMs: 1000,
             reach: 2.2, arc: 0.6, tapMs: 180, doubleMs: 220, gapMs: 550,
             strike:    { dmg: 25, knock: 1,   stunMs: 300 },
             kick:      { dmg: 30, knock: 2,   stunMs: 600 },
             airStrike: { drop: 3.4, dmg: 40, knock: 1.5, stunMs: 300 },
             airKick:   { drop: 3.4, dmg: 50, knock: 4,   stunMs: 1000 } },
};
/* The wall as boxes, the same on both sides: [left half, right half], each a
   list of upright boxes. Boxes here cannot turn, so a wall standing at an
   angle is a row of small ones. `yaw` is the way he faced when he threw it. */
function sinevaWallRects(x, y, z, yaw){
  const W = SINEVA.wall, ax = Math.cos(yaw), az = -Math.sin(yaw), half = W.w / 2;
  const square = Math.min(Math.abs(ax), Math.abs(az)) < 0.04, n = square ? 1 : 6, len = half / n;
  const ex = Math.abs(ax) * len / 2 + Math.abs(az) * W.thick / 2, ez = Math.abs(az) * len / 2 + Math.abs(ax) * W.thick / 2;
  return [-1, 1].map(s => Array.from({ length: n }, (_, i) => {
    const d = s * (i + 0.5) * len, cx = x + ax * d, cz = z + az * d;
    return { minx: cx - ex, maxx: cx + ex, minz: cz - ez, maxz: cz + ez, miny: y, maxy: y + W.h };
  }));
}

/* 信标 BEACON (Jack, PLAN-characters.md section 5; built 2026-12-25 with the
   kit that was 影's plan). The code calls his kit GHOST, because BEACON is
   影's kit up there. The client side is ghost.js, the server's is under
   "信标" in server.js.
   - stepRef (passive): how far his footsteps carry (everyone else's is 11).
   - smoke (V): thrown like the grenade; opens after `fuseMs` into a plain
     screen `radius` round and `top` high for `ms`. It marks nobody.
   - cloak (G): `ms` of invisibility, a faint shimmer inside `nearM`. Any shot,
     throw or ability ends it, damage does not. `cdMs` runs from its end.
   - spike (X): everyone within `range` and `half` degrees of the aim (a 25
     degree cone) with nothing solid between takes `dmg` and is SPIKED for
     ticks x everyMs: slowMul speed, no sights, a shaking aim, and `per` HP a
     tick straight off health, never below 1. Holding H for pluckMs pulls them
     out; pluckMul is the walk meanwhile. Soldiers and bosses only bleed. */
const GHOST = {
  stepRef: 3,
  smoke: { charges: 2, cdMs: 30000, fuseMs: 1000, radius: 5, top: 3.4, ms: 12000, maxSpeed: 26 },
  cloak: { ms: 3000, cdMs: 20000, nearM: 5 },
  spike: { charges: 2, cdMs: 30000, gapMs: 500, range: 15, half: 12.5, dmg: 15, slowMul: 0.7,
           per: 10, ticks: 20, everyMs: 1000, pluckMs: 3000, pluckMul: 0.55 },
};
/* is a body `r` wide, seen from o along the unit aim d, inside the spikes' cone? */
function spikeCone(o, d, x, y, z, r) {
  const S = GHOST.spike, vx = x - o.x, vy = y - o.y, vz = z - o.z, L = Math.hypot(vx, vy, vz);
  if (L > S.range + r) return false;
  if (L <= r) return true;
  return Math.acos(Math.max(-1, Math.min(1, (vx * d.x + vy * d.y + vz * d.z) / L))) <= S.half * Math.PI / 180 + Math.asin(r / L);
}

/* 典狱长 WARDEN (Jack, PLAN-characters.md section 11; built 2026-12-25). The
   client side is warden.js, the server's is under "典狱长" in server.js.
   - grip (passive): blades, and anything fired from within `near` metres, do
     nearMul of their damage to him; everything else does mul (falls, fire and
     poison too). Whoever his gun or blade hits is slowed to slowMul for slowMs.
   - collar (V): bends a little toward an enemy near its line (Jack, 2026-12-25:
     within track.deg of it and track.range ahead, at most track.turn degrees a
     second); the first enemy it meets takes `dmg` and is slowed to slowMul for
     slowMs. Wherever it breaks, on a body, a wall or at the end of its reach,
     it shocks enemies within shock.radius. The cooldown runs from the throw.
   - rage (G, Enhance): for `ms` his speed, damage and fire rate are x mul and
     he takes takeMul of what gets through the grip. Cooldown from its end.
   - light (X): a cone `range` long and `endW` wide at its end, on for up to
     `ms`. Enemies in it show through walls; those the light really reaches
     (nothing solid between) lose dps. Cooldown from when it goes off.
   Soldiers and bosses take the damage and are never slowed. */
const WARDEN = {
  grip:   { near: 6, nearMul: 0.7, mul: 0.9, slowMul: 0.8, slowMs: 1000 },
  collar: { cdMs: 20000, dmg: 30, slowMul: 0.6, slowMs: 3000, speed: 32, range: 40, bodyR: 0.55,
            track: { deg: 15, range: 16, turn: 45 }, shock: { radius: 2.5, dmg: 15, slowMs: 1500 } },
  rage:   { ms: 4000, cdMs: 30000, mul: 1.3, takeMul: 0.7 },
  light:  { range: 40, endW: 8, ms: 8000, cdMs: 45000, dps: 15, tickMs: 500, bodyR: 0.4 },
};
/* the collar's tracking, one step: turns the unit vector d (at o) toward the
   nearest to its line of `points` ({x,y,z}, chests), and says if it did */
function wardenSteer(o, d, points, dt) {
  const T = WARDEN.collar.track; let best = Math.cos(T.deg * Math.PI / 180), to = null;
  for (const p of points) { const x = p.x - o.x, y = p.y - o.y, z = p.z - o.z, l = Math.hypot(x, y, z); if (l < 0.3 || l > T.range) continue;
    const c = (x * d.x + y * d.y + z * d.z) / l; if (c > best) { best = c; to = { x: x / l, y: y / l, z: z / l }; } }
  if (!to || best > 0.99999) return false;
  const a = Math.acos(Math.min(1, best)), k = Math.min(1, T.turn * Math.PI / 180 * dt / a), s = Math.sin(a), u = Math.sin((1 - k) * a) / s, v = Math.sin(k * a) / s;
  d.x = d.x * u + to.x * v; d.y = d.y * u + to.y * v; d.z = d.z * u + to.z * v; return true;
}
/* is the point (x, y, z) in the searchlight's cone from o along the unit d? */
function wardenCone(o, d, x, y, z) {
  const L = WARDEN.light, vx = x - o.x, vy = y - o.y, vz = z - o.z, a = vx * d.x + vy * d.y + vz * d.z;
  if (a <= 0 || a > L.range) return false;
  return Math.hypot(vx - d.x * a, vy - d.y * a, vz - d.z * a) <= a / L.range * L.endW / 2 + L.bodyR;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SILV, SALVO, AIRC, TXF, DMS, BEACON, MAMBA, SINEVA, sinevaWallRects, WARDEN, wardenCone, wardenSteer, GHOST, spikeCone, txfCodeOk, blastDamage, openSky, barrageLayout, robotGeo, robotRay, robotLos, makeRobot, stepRobots, damageRobot, robotHitT, robotOrderPoint,
                     robotCenterY, robotWire, ROBOT_STATES, robotChestY };
  Object.assign(module.exports, { GARN, flareSpot, empSpot, tankSpot, robotRayBox });
}

/* =====================================================================
   绿洲镇 (OASIS TOWN) — the map generator.  node scratchpad/oasis.js

   Built from Jack's own map (Elite force/story/oasis Town and Lab.html,
   2026-11-29): the old town on its mound, 哈姆克's lab inside it on two
   levels, the oasis and palm grove west, the lower town south, the truck
   depot and the militia checkpoint east, dunes and ruins round the rim.

   THE DATUM IS NOT JACK'S. His page puts the lab's first level at 0 and
   digs below the plain; the engine has no floor under y = 0, so nothing
   can be dug. Everything is lifted instead: the plain is 0, the lower lab
   level (the cistern, the store, the power plant, the vault) stands ON the
   plain inside the mound, the upper level is over it at 6.5, and the town
   is on the mound's top at 10.6. A real old desert town stands on exactly
   this kind of mound (a tell, each town built on the ruins of the last),
   so the lift is also the look.

   THE MOUND IS SOLID, AND THE LAB IS WHAT IS LEFT OUT OF IT. It is cut
   into horizontal bands at every height where something starts or stops,
   and each band is filled with the fewest boxes that leave every room,
   stairwell and slot empty (`rectsMinus`). The faces those boxes show are
   the lab's walls, floors and ceilings, so they are painted by height:
   old cut stone below the upper level, the lab's own walls and floor
   above it. The mound's outside is a retaining wall of its own, and the
   town and the tier walk on a thin skin over the fill.

   Writes the `oasis` entry of MAPS in public/maps.js, between its own
   comment and THE WORKS (which works.js owns and rewrites).
   ===================================================================== */
const fs = require('fs');
const path = require('path').join(__dirname, '..', 'public', 'maps.js');

const A = 150;                              // half-extent: a 300m site
const out = [], P = [], CL = [], GROUND = [], PAINT = [];
const r4 = (v) => +v.toFixed(4);
const note = (t) => out.push({ note: t });
/* A box placed by its faces. Raised when y0 > 0. */
const ob = (x0, x1, z0, z1, y0, y1, mat, extra) => {
  if (x1 - x0 < 0.005 || z1 - z0 < 0.005 || y1 - y0 < 0.005) return null;
  const o = { x: r4((x0 + x1) / 2), z: r4((z0 + z1) / 2), w: r4(x1 - x0), d: r4(z1 - z0), h: r4(y1 - y0), mat };
  if (y0 > 0.0005) o.y = r4(y0);
  if (extra) Object.assign(o, extra);
  out.push(o); return o;
};
/* by centre and size, standing on y0 */
const cb = (x, z, w, d, y0, h, mat, extra) => ob(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y0 + h, mat, extra);

/* A rectangle minus some holes, as few boxes as a grid merge gives
   (the same function works.js has). */
function rectsMinus(R, holes){
  holes = holes.filter(h => h.x1 > R.x0 && h.x0 < R.x1 && h.z1 > R.z0 && h.z0 < R.z1);
  const cut = (k0, k1, lo, hi) => [...new Set([lo, hi, ...holes.flatMap(h => [h[k0], h[k1]])])]
    .filter(v => v >= lo && v <= hi).sort((a, b) => a - b);
  const xs = cut('x0', 'x1', R.x0, R.x1), zs = cut('z0', 'z1', R.z0, R.z1);
  const solid = (x, z) => !holes.some(h => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
  const strips = [];
  for (let j = 0; j < zs.length - 1; j++){
    const cz = (zs[j] + zs[j + 1]) / 2; let run = null;
    for (let i = 0; i < xs.length - 1; i++){
      const on = solid((xs[i] + xs[i + 1]) / 2, cz);
      if (on && !run) run = { x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] };
      else if (on) run.x1 = xs[i + 1];
      if ((!on || i === xs.length - 2) && run){ strips.push(run); run = null; }
    }
  }
  const merged = [];
  for (const s of strips){
    const m = merged.find(q => q.x0 === s.x0 && q.x1 === s.x1 && q.z1 === s.z0);
    if (m) m.z1 = s.z1; else merged.push(Object.assign({}, s));
  }
  return merged;
}
const R = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 });
const V = (x0, x1, z0, z1, y0, y1) => ({ x0, x1, z0, z1, y0, y1 });

/* ---------------------------------------------------------------------
   HEIGHTS
   --------------------------------------------------------------------- */
const L2_H = 4, CH_H = 6;                   // the lower level's rooms; the cistern
const F1 = 6.5, H1 = 3.4, HA = 6.8;         // the upper level's floor, its rooms, the atrium
const SLAB = 10.5, TOWN = 10.6;             // the top of the fill; the town's ground
const TIERF = 5.25, TIER = 5.35;            // the tier's fill; the tier's ground
const TERR = F1 + HA + 0.6;                 // the square's terrace, over the atrium (13.9)

/* The mound: a platform for the old town on a tier that runs round it. */
const PLAT = R(-44, 44, -32, 32), RIMW = 0.6;
const TIERR = R(-50, 50, -38, 40);
const PIN = R(PLAT.x0 + RIMW, PLAT.x1 - RIMW, PLAT.z0 + RIMW, PLAT.z1 - RIMW);
const TIN = R(TIERR.x0 + RIMW, TIERR.x1 - RIMW, TIERR.z0 + RIMW, TIERR.z1 - RIMW);

/* ---------------------------------------------------------------------
   THE UPPER LAB LEVEL: Jack's grid, 34 x 23 cells of 2m, x -34..34,
   z -23..23. Letters as on his page.
   --------------------------------------------------------------------- */
const MAP = [
  '..........BBBBBBBBBB..KKKKKKKK....',
  '..........BBBBBBBBBB..KKKKKKKK....',
  '..........BBBBBBBBBB..KKKKKKKK....',
  '..........BBBBBBBBBB..KKKKKKKK....',
  '..........BBBBBBBBBB..KKKKKKKK....',
  '..........BBBBBBBBBBccKKKKKKKK....',
  'LLLLLLL...BBBBBBBBBB..KKKKKKKK....',
  'LLLLLLL.......cc..................',
  'LLLLLLL.SSSS.HHHHHHHH...CCCCCCCCCC',
  'LLLLLLL.SSSS.HHHHHHHH...CCCCCCCCCC',
  'LLLLLLLcSSSSDHHHHHHHHcccCCCCCCCCCC',
  'LLLLLLLcSSSSDHHHHHHHHcccCCCCCCCCCC',
  'LLLLLLL.SSSS.HHHHHHHH...CCCCCCCCCC',
  'LLLLLLL......HHHHHHHH...CCCCCCCCCC',
  'LLLLLLL......HHHHHHHH...CCCCCCCCCC',
  'LLLLLLL......HHHHHHHH...CCCCCCCCCC',
  '..cc............cc................',
  'IIIIIIII..VVVVVVVVVV..OOOOOOOOWWWW',
  'IIIIIIII..VVVVVVVVVV..OOOOOOOOWWWW',
  'IIIIIIII..VVVVVVVVVVccOOOOOOOOWWWW',
  'IIIIIIII..VVVVVVVVVVccOOOOOOOOWWWW',
  'IIIIIIII..VVVVVVVVVV..OOOOOOOOWWWW',
  'IIIIIIII..VVVVVVVVVV..OOOOOOOOWWWW'
];
const ROWS = MAP.length, COLS = MAP[0].length, T = 2;
const id = (c, r) => (r < 0 || r >= ROWS || c < 0 || c >= COLS) ? '.' : MAP[r][c];
const cx0 = (c) => 2 * c - 34, cz0 = (r) => 2 * r - 23;          // a cell's west / north edge
/* each room's extent, from its cells */
const ROOM = {};
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
  const k = id(c, r); if (k === '.' || k === 'c') continue;
  const q = ROOM[k] || (ROOM[k] = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
  q.x0 = Math.min(q.x0, cx0(c)); q.x1 = Math.max(q.x1, cx0(c) + T); q.z0 = Math.min(q.z0, cz0(r)); q.z1 = Math.max(q.z1, cz0(r) + T);
}
const ATR = ROOM.H;                                                   // the atrium: x -8..8, z -7..9

/* THE LOWER LEVEL (Jack's L2, on the plain now) */
const CH = R(-20, 20, -14, 16), ST = R(-34, -20, -8, 4), PP = R(-34, -20, 11, 23), VA = R(20, 32, 12, 22);
/* the qanat leaves the store's west wall and runs out under the tier */
const QZ = [-4, -2], QH = 2.3;

/* The stairwells that join the levels. */
const LIFT = R(-30, -24, -5, 1), LIFTC = { x: -27, z: -2, half: 3, core: 1 };   // a stair wound round the cargo lift
const ROCK = R(-34, -32, 12.6, 21.6);                                 // the rock stair, incinerator -> power plant
const CLSTAIR = R(-34, -32, -5.4, 1);                                 // the clinic's back stair, town -> loading bay
const FLUE = R(-24, -22, 15, 17);                                     // the flue: a ladder up into the souk

/* ---------------------------------------------------------------------
   STAIRS ON THE MOUND
   A flight is solid (earth under every tread). `run(k)` gives the k-th
   tread's footprint, low end first. Risers <= 0.18, goings 0.29.
   --------------------------------------------------------------------- */
const RISE = 0.18, GO = 0.29;
const nRisers = (dy) => Math.ceil(dy / RISE - 1e-9);
/* along 'x' or 'z', from `s` (the low end) going `dir` (+1/-1), across a0..a1 */
function flight(axis, dir, s, a0, a1, yBase, yLow, yHigh, mat, cheeks){
  const n = nRisers(yHigh - yLow), rise = (yHigh - yLow) / n, sd = axis + (dir > 0 ? '+' : '-');
  const foot = [];
  for (let k = 1; k <= n; k++){
    const u0 = s + dir * (k - 1) * GO, u1 = s + dir * k * GO, lo = Math.min(u0, u1), hi = Math.max(u0, u1);
    foot.push([lo, hi, yLow + k * rise]);
    /* `sd`: the way the stair climbs, so the drawer knows which face is the
       riser (desert.js litTread) */
    if (axis === 'x') ob(lo, hi, a0, a1, yBase, yLow + k * rise, mat || 'stonestep', { sd });
    else ob(a0, a1, lo, hi, yBase, yLow + k * rise, mat || 'stonestep', { sd });
  }
  /* cheek walls on open sides, 0.35 thick, 0.9 over the treads: one box a
     tread (it was one every five, a sawtooth of 0.9m blocks), drawn as one
     sloping wall with a coping (desert.js `cheek`, `rs` = the rise) */
  if (cheeks) for (const side of cheeks){
    const c0 = side < 0 ? a0 - 0.35 : a1, c1 = side < 0 ? a0 : a1 + 0.35;
    for (const [lo, hi, top] of foot){
      if (axis === 'x') ob(lo, hi, c0, c1, yBase, top + 0.9, 'cheek', { sd, rs: r4(rise) }); else ob(c0, c1, lo, hi, yBase, top + 0.9, 'cheek', { sd, rs: r4(rise) });
    }
  }
  return { n, len: n * GO, end: s + dir * n * GO };
}
const runLen = (dy) => nRisers(dy) * GO;

/* The mound's ways up. Each is a flight from the plain to the tier,
   standing out on the plain, and a flight from the tier to the town cut
   into the platform as a slot (the platform's edge is 9m from the lab,
   and a flight is 8.7m, so the slots never reach a room). */
const GL = runLen(TIER), SL = runLen(TOWN - TIER);
const WAYS = [
  /* the grand stair, from the oasis up into the souk (5m wide) */
  { side: 'W', a0: 19.5, a1: 24.5 },
  /* the cart stair from the lower town, two flights turning on the tier */
  { side: 'S', a0: 13, a1: 16 },
  /* the stepped alleys from the depot side */
  { side: 'E', a0: -11.25, a1: -9.25 }, { side: 'E', a0: 19.75, a1: 21.75 },
  /* the north stair, from the dunes */
  { side: 'N', a0: -5, a1: -2 },
];
const SLOTS = [], GAPS_T = [], GAPS_P = [];
for (const w of WAYS){
  if (w.side === 'W'){
    flight('x', +1, TIERR.x0 - GL, w.a0, w.a1, 0, 0, TIER, null, [-1, 1]);
    flight('x', +1, PLAT.x0, w.a0, w.a1, TIERF, TIER, TOWN);
    SLOTS.push(R(PLAT.x0, PLAT.x0 + SL, w.a0, w.a1)); GAPS_T.push(R(TIERR.x0, TIN.x0, w.a0, w.a1)); GAPS_P.push(R(PLAT.x0, PIN.x0, w.a0, w.a1));
  } else if (w.side === 'E'){
    flight('x', -1, TIERR.x1 + GL, w.a0, w.a1, 0, 0, TIER, null, [-1, 1]);
    flight('x', -1, PLAT.x1, w.a0, w.a1, TIERF, TIER, TOWN);
    SLOTS.push(R(PLAT.x1 - SL, PLAT.x1, w.a0, w.a1)); GAPS_T.push(R(TIN.x1, TIERR.x1, w.a0, w.a1)); GAPS_P.push(R(PIN.x1, PLAT.x1, w.a0, w.a1));
  } else if (w.side === 'S'){
    flight('z', -1, TIERR.z1 + GL, w.a0, w.a1, 0, 0, TIER, null, [-1, 1]);
    flight('z', -1, PLAT.z1, w.a0, w.a1, TIERF, TIER, TOWN);
    SLOTS.push(R(w.a0, w.a1, PLAT.z1 - SL, PLAT.z1)); GAPS_T.push(R(w.a0, w.a1, TIN.z1, TIERR.z1)); GAPS_P.push(R(w.a0, w.a1, PIN.z1, PLAT.z1));
  } else {
    flight('z', +1, TIERR.z0 - GL, w.a0, w.a1, 0, 0, TIER, null, [-1, 1]);
    flight('z', +1, PLAT.z0, w.a0, w.a1, TIERF, TIER, TOWN);
    SLOTS.push(R(w.a0, w.a1, PLAT.z0, PLAT.z0 + SL)); GAPS_T.push(R(w.a0, w.a1, TIERR.z0, TIN.z0)); GAPS_P.push(R(w.a0, w.a1, PLAT.z0, PIN.z0));
  }
}

/* ---------------------------------------------------------------------
   THE VOIDS: everything inside the mound that is air.
   --------------------------------------------------------------------- */
const VOIDS = [];
/* the lower level */
VOIDS.push(V(CH.x0, CH.x1, CH.z0, CH.z1, 0, CH_H));
for (const q of [ST, PP, VA]) VOIDS.push(V(q.x0, q.x1, q.z0, q.z1, 0, L2_H));
VOIDS.push(V(TIERR.x0, ST.x0, QZ[0], QZ[1], 0, QH));                   // the qanat, inside the mound
/* the stairwells between the levels */
VOIDS.push(V(LIFT.x0, LIFT.x1, LIFT.z0, LIFT.z1, 0, F1));
VOIDS.push(V(ROCK.x0, ROCK.x1, ROCK.z0, ROCK.z1, 0, F1));
/* the upper level, a cell at a time (merged by row) */
for (let r = 0; r < ROWS; r++){
  let c = 0;
  while (c < COLS){
    const k = id(c, r); if (k === '.'){ c++; continue; }
    const top = k === 'H' ? F1 + HA : F1 + H1;
    let e = c; while (e + 1 < COLS && id(e + 1, r) !== '.' && ((id(e + 1, r) === 'H') === (k === 'H'))) e++;
    VOIDS.push(V(cx0(c), cx0(e) + T, cz0(r), cz0(r) + T, F1, top));
    c = e + 1;
  }
}
/* holes up through the town */
VOIDS.push(V(CLSTAIR.x0, CLSTAIR.x1, CLSTAIR.z0, CLSTAIR.z1, F1, TOWN + 0.01));
VOIDS.push(V(FLUE.x0, FLUE.x1, FLUE.z0, FLUE.z1, F1, TOWN + 0.01));
/* the stair slots, cut into the platform from the tier up */
for (const s of SLOTS) VOIDS.push(V(s.x0, s.x1, s.z0, s.z1, TIERF, TOWN + 0.01));

/* ---------------------------------------------------------------------
   THE FILL, band by band
   --------------------------------------------------------------------- */
note('THE MOUND: fill, retaining walls, the tier and the town skin');
const LABR = R(-34, 34, -23, 23);
const fillMat = (y0) => y0 < F1 - 0.6 ? 'rock' : y0 < F1 ? 'labslab' : 'labwall';
{
  const ys = new Set([0, TIERF, F1 - 0.5, SLAB, QH, L2_H, CH_H, F1, F1 + H1, F1 + HA]);
  for (const v of VOIDS){ if (v.y0 < SLAB) ys.add(Math.max(0, v.y0)); if (v.y1 < SLAB) ys.add(v.y1); }
  const Y = [...ys].filter(y => y >= 0 && y <= SLAB).sort((a, b) => a - b);
  for (let i = 0; i < Y.length - 1; i++){
    const y0 = Y[i], y1 = Y[i + 1], ym = (y0 + y1) / 2;
    const holes = VOIDS.filter(v => v.y0 < ym && v.y1 > ym);
    /* below the tier's top the fill runs out to the tier's rim; above it,
       to the platform's */
    const region = ym < TIERF ? TIN : PIN;
    /* inside the lab's footprint the faces are the lab's; outside, plain rock */
    const lab = holes.concat([Object.assign({}, LABR)]);
    for (const q of rectsMinus(region, lab)) ob(q.x0, q.x1, q.z0, q.z1, y0, y1, 'rock');
    for (const q of rectsMinus(LABR, holes)) ob(q.x0, q.x1, q.z0, q.z1, y0, y1, fillMat(y0));
  }
}
/* The platform's retaining wall, from the tier to a parapet 1m over the
   town, open where a stair comes through. The rim BELOW the tier is fill
   (the tier's own region covers it). */
const rimRing = (O, I) => [R(O.x0, O.x1, O.z0, I.z0), R(O.x0, O.x1, I.z1, O.z1), R(O.x0, I.x0, I.z0, I.z1), R(I.x1, O.x1, I.z0, I.z1)];
for (const q of rimRing(PLAT, PIN)) for (const s of rectsMinus(q, GAPS_P)) ob(s.x0, s.x1, s.z0, s.z1, TIERF, TOWN + 1.0, 'retain');
for (const q of rimRing(TIERR, TIN)) for (const s of rectsMinus(q, GAPS_T)) ob(s.x0, s.x1, s.z0, s.z1, 0, TIER + 0.9, 'retain');
/* the qanat's mouth through the tier's wall */
// (the qanat void starts at the tier's outer edge; its rim is cut below)
/* The tier's ground: a skin over the ring between the two walls, and over
   the rim gaps where the stairs arrive. */
for (const s of rectsMinus(TIN, [PLAT])) ob(s.x0, s.x1, s.z0, s.z1, TIERF, TIER, 'tierground');
for (const g of GAPS_T) ob(g.x0, g.x1, g.z0, g.z1, TIERF, TIER, 'tierground');

/* ---------------------------------------------------------------------
   THE SQUARE'S TERRACE, over the atrium
   --------------------------------------------------------------------- */
const TER = R(-12, 12, -9, 11);
const TERRISE = TERR - TOWN, TL = runLen(TERRISE);
const TER_WAYS = [
  { side: 'N', a0: -6, a1: -3 }, { side: 'S', a0: -1.5, a1: 1.5 },
  { side: 'W', a0: 0, a1: 3 }, { side: 'E', a0: 4, a1: 7 },
];
/* the town's ground: everything on the platform but the holes and the
   atrium; the terrace stands on it */
const ATRX = R(ATR.x0 - 0.3, ATR.x1 + 0.3, ATR.z0 - 0.3, ATR.z1 + 0.3);         // the atrium and its lining
for (const s of rectsMinus(PIN, SLOTS.concat([CLSTAIR, FLUE, ATRX]))) ob(s.x0, s.x1, s.z0, s.z1, SLAB, TOWN, 'townground');
for (const g of GAPS_P) ob(g.x0, g.x1, g.z0, g.z1, SLAB, TOWN, 'townground');
note("THE SQUARE'S TERRACE, over the atrium, and its four stairs");
for (const s of rectsMinus(TER, [ATRX])) ob(s.x0, s.x1, s.z0, s.z1, TOWN, TERR - 0.1, 'retain');
/* the atrium's upper walls are the lab's own panels, not the terrace's stone */
for (const s of rectsMinus(ATRX, [ATR])) ob(s.x0, s.x1, s.z0, s.z1, SLAB, TERR - 0.1, 'labwall');
ob(ATR.x0, ATR.x1, ATR.z0, ATR.z1, F1 + HA, TERR - 0.1, 'labwall');               // the atrium's roof
const MINA = R(7, 12, -9, -4);                                                     // the minaret's footprint, on the terrace's corner
ob(TER.x0, TER.x1, TER.z0, TER.z1, TERR - 0.1, TERR, 'paving');                    // the square's paving
{
  const gaps = [];
  for (const w of TER_WAYS){
    if (w.side === 'N'){ flight('z', +1, TER.z0 - TL, w.a0, w.a1, TOWN, TOWN, TERR, null, [-1, 1]); gaps.push(R(w.a0, w.a1, TER.z0, TER.z0 + 0.4)); }
    if (w.side === 'S'){ flight('z', -1, TER.z1 + TL, w.a0, w.a1, TOWN, TOWN, TERR, null, [-1, 1]); gaps.push(R(w.a0, w.a1, TER.z1 - 0.4, TER.z1)); }
    if (w.side === 'W'){ flight('x', +1, TER.x0 - TL, w.a0, w.a1, TOWN, TOWN, TERR, null, [-1, 1]); gaps.push(R(TER.x0, TER.x0 + 0.4, w.a0, w.a1)); }
    if (w.side === 'E'){ flight('x', -1, TER.x1 + TL, w.a0, w.a1, TOWN, TOWN, TERR, null, [-1, 1]); gaps.push(R(TER.x1 - 0.4, TER.x1, w.a0, w.a1)); }
  }
  /* a low wall round the terrace's edge, open at each stair */
  const ring = rimRing(TER, R(TER.x0 + 0.4, TER.x1 - 0.4, TER.z0 + 0.4, TER.z1 - 0.4));
  for (const q of ring) for (const s of rectsMinus(q, gaps.concat([MINA]))) ob(s.x0, s.x1, s.z0, s.z1, TERR, TERR + 0.8, 'retain');
}

/* ---------------------------------------------------------------------
   A SQUARE SPIRAL STAIR, wound round a solid core.
   Treads round the ring between the core and the shaft, a landing at
   each corner, risers <= 0.19. `start` is the side the bottom flight is
   on (0 S going east, 1 E going north, 2 N going west, 3 W going south).
   Returns the footprint of the top tread.
   --------------------------------------------------------------------- */
function spiral(cx, cz, half, core, y0, y1, start, mat, coreTop){
  const W = half - core, n = Math.ceil((y1 - y0) / 0.19 - 1e-9), rise = (y1 - y0) / n;
  const nS = Math.max(1, Math.round(2 * core / 0.3)), gs = 2 * core / nS;
  /* the ring as a loop of footprints, counter-clockwise seen from above,
     starting at the south-west corner */
  const loop = [];
  const corner = (sx, sz) => loop.push(R(cx + (sx < 0 ? -half : core), cx + (sx < 0 ? -core : half), cz + (sz < 0 ? -half : core), cz + (sz < 0 ? -core : half)));
  corner(-1, 1);
  for (let i = 0; i < nS; i++) loop.push(R(cx - core + i * gs, cx - core + (i + 1) * gs, cz + core, cz + half));      // south side, going east
  corner(1, 1);
  for (let i = 0; i < nS; i++) loop.push(R(cx + core, cx + half, cz + core - (i + 1) * gs, cz + core - i * gs));      // east side, going north
  corner(1, -1);
  for (let i = 0; i < nS; i++) loop.push(R(cx + core - (i + 1) * gs, cx + core - i * gs, cz - half, cz - core));      // north side, going west
  corner(-1, -1);
  for (let i = 0; i < nS; i++) loop.push(R(cx - half, cx - core, cz - core + i * gs, cz - core + (i + 1) * gs));      // west side, going south
  const off = start * (nS + 1);
  let last = null;
  const mid = (q) => [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2];
  for (let k = 1; k <= n; k++){
    const i = (off + k - 1) % loop.length, f = loop[i], top = y0 + k * rise;
    const [ax, az] = mid(f), [bx, bz] = mid(loop[(i + 1) % loop.length]), sd = Math.abs(bx - ax) > Math.abs(bz - az) ? (bx > ax ? 'x+' : 'x-') : (bz > az ? 'z+' : 'z-');
    ob(f.x0, f.x1, f.z0, f.z1, Math.max(y0, top - 0.2), top, mat || 'steptread', { sd });
    last = f;
  }
  ob(cx - core, cx + core, cz - core, cz + core, y0, coreTop || y1, mat === 'stonestep' ? 'minaret' : 'liftshaft');   // the core
  return { last, idx: (off + n - 1) % loop.length, loop };
}
/* Rails round a stairwell's edge on the floor above, open where the top
   tread meets the floor. */
function wellRails(H, last, y){
  const t = 0.06, gaps = [R(last.x0 - 0.01, last.x1 + 0.01, last.z0 - 0.1, last.z1 + 0.1)];
  const sides = [R(H.x0, H.x1, H.z0 - t, H.z0), R(H.x0, H.x1, H.z1, H.z1 + t), R(H.x0 - t, H.x0, H.z0, H.z1), R(H.x1, H.x1 + t, H.z0, H.z1)];
  for (const s of sides) for (const q of rectsMinus(s, gaps.map(g => R(g.x0 - t, g.x1 + t, g.z0 - t, g.z1 + t)))) ob(q.x0, q.x1, q.z0, q.z1, y, y + 1.1, 'handrail');
}

/* ---------------------------------------------------------------------
   THE LOWER LEVEL: the cistern, the store, the power plant, the vault
   --------------------------------------------------------------------- */
note('THE LOWER LEVEL: the old cistern and what 哈姆克 keeps in it');
/* walls where two rooms meet, with their doors */
const wallX = (x, z0, z1, y0, y1, mat, doors) => {
  for (const s of rectsMinus(R(x - 0.2, x + 0.2, z0, z1), (doors || []).map(d => R(x - 0.3, x + 0.3, d[0], d[1])))) ob(s.x0, s.x1, s.z0, s.z1, y0, y1, mat);
};
wallX(CH.x0, ST.z0, ST.z1, 0, L2_H, 'rock', [[-6, -2]]);              // store | cistern
wallX(CH.x0, PP.z0, CH.z1, 0, L2_H, 'rock', [[12.5, 15.5]]);          // power plant | cistern
wallX(CH.x1, VA.z0, CH.z1, 0, L2_H, 'rock', [[13, 15.2]]);            // cistern | vault
/* the vault's steel door, filling that gap: shut until all three fuses are
   live (the server lifts its collision out; mission.js slides it up) */
ob(CH.x1 - 0.2, CH.x1 + 0.2, 13, 15.2, 0, L2_H, 'vaultdoor');
/* the cistern's own doors (Jack, 2026-12-07: "the moment i enter the big room,
   there would be a door that shut behind me and all other entrance would be
   shut too"): steel shutters in the store and power-plant doorways, open until
   哈姆克's lockdown, then down until he is beaten (server.js hamkeShut/Open;
   mission.js drops them) */
ob(CH.x0 - 0.2, CH.x0 + 0.2, -6, -2, 0, L2_H, 'cistdoor');
ob(CH.x0 - 0.2, CH.x0 + 0.2, 12.5, 15.5, 0, L2_H, 'cistdoor');
/* the cistern's columns, 5m apart, and its raised walkway on the south */
for (let x = -15; x <= 15; x += 5) for (let z = -9; z <= 11; z += 5){
  if (z === 11 && Math.abs(x) <= 15) continue;                        // the walkway runs here
  cb(x, z, 1.0, 1.0, 0, CH_H, 'cistcol');
}
ob(CH.x0 + 0.2, CH.x1 - 0.2, 12.6, CH.z1, 0, 0.34, 'stonestep');     // the walkway: one step up, out of the water
for (let x = -15; x <= 15; x += 5) cb(x, 11.6, 1.0, 1.0, 0, CH_H, 'cistcol');   // its column line
/* 哈姆克's stock, stacked among the columns */
for (const [x, z] of [[-12.5, -11.5], [-7.5, -6.5], [-2.5, -11.5], [2.5, -1.5], [7.5, -11.5], [12.5, -6.5], [-12.5, 3.5], [7.5, 3.5], [-2.5, 8.5], [12.5, 8.5]])
  cb(x, z, 1.2, 1.0, 0, 1.35, 'palletload');
for (const [x, z] of [[-7.5, 3.5], [2.5, -6.5], [12.5, -1.5]]) cb(x, z, 1.22, 1.22, 0, 1.08, 'drums4');
GROUND.push({ k: 'water', x0: CH.x0, z0: CH.z0, x1: CH.x1, z1: 12.6 });
P.push({ kind: 'water', x0: CH.x0, x1: CH.x1, z0: CH.z0, z1: 12.6, y: 0.12 });

/* the store: the lift stair lands here; a packing line; the cart track */
const LIFTSP = spiral(LIFTC.x, LIFTC.z, LIFTC.half, LIFTC.core, 0, F1, 0, 'steptread', F1 + H1);
ob(ST.x0 + 0.5, ST.x0 + 6.5, 2.2, 3.4, 0, 0.9, 'packline');          // the packing line along the south wall
cb(-21.6, 2.8, 1.2, 1.0, 0, 1.35, 'palletload'); cb(-23.0, 2.8, 1.2, 1.0, 0, 1.35, 'palletload');
cb(-32.4, -7.0, 1.2, 1.0, 0, 0.86, 'pallets');
cb(-31.2, -3, 1.4, 1.0, 0, 1.0, 'railcart');                          // the rail cart, at the qanat's mouth

/* the power plant: three generators, one bank of switchboards per fuse */
{ /* the rock stair: foot at the south end, rising north to the incinerator */
  const n = Math.ceil(F1 / 0.19 - 1e-9), rise = F1 / n, g = (ROCK.z1 - ROCK.z0) / n;
  for (let k = 1; k <= n; k++) ob(ROCK.x0, ROCK.x1, ROCK.z1 - k * g, ROCK.z1 - (k - 1) * g, 0, k * rise, 'stonestep', { sd: 'z-' });
}
for (let i = 0; i < 3; i++){
  cb(-24.5, 13 + i * 3.6, 2.2, 2.6, 0, 1.9, 'genset2');
  cb(-29 + i * 3.2, 22.6, 2.4, 0.6, 0, 2.2, 'switchbank', { bank: i, f: 'z-' });
}

/* 哈姆克's vault: office, ledgers, cash, crates, and the drive */
cb(26, 20.6, 2.4, 1.0, 0, 0.76, 'desk'); cb(26, 19.6, 0.6, 0.6, 0, 1.0, 'chair');
cb(31.2, 16, 0.6, 2.4, 0, 2.0, 'cabinet'); cb(31.2, 13.4, 0.6, 1.6, 0, 2.0, 'cabinet');
cb(22.2, 20.8, 1.2, 1.0, 0, 1.35, 'palletload'); cb(23.6, 20.8, 1.2, 1.0, 0, 1.35, 'palletload');
cb(26, 16.5, 0.8, 0.8, 0, 1.05, 'pedestal');                           // the drive stands on this

/* the qanat: inside the mound it is a void; out on the plain it is a
   tunnel under a low spoil bank, winding to the well in the grove */
note('THE QANAT, to the well in the palm grove');
{ /* two runs: west out of the tier (z -4..-2), then south (x -60..-58)
     into the drain chamber. Walls 0.5, a roof under a spoil bank, 2.6m over
     the plain: a ridge a player can climb. (2026-12-04, Jack: "the tunnel
     should end at the exit point": the third run west to the well in the
     grove, its mouth and the lifting frame are gone.) */
  const top = QH + 0.3, w = (x0, x1, z0, z1) => ob(x0, x1, z0, z1, 0, top, 'qanatwall');
  w(-58, TIERR.x0, -4.5, -4);                 // run 1, north wall (open at the turn)
  w(-60.5, TIERR.x0, -2, -1.5);               // run 1, south wall
  w(-60.5, -60, -14.5, -2);                   // the turn, west wall, down to the chamber
  w(-58, -57.5, -21, -4.5);                   // the turn, east wall, straight on to the drain's end
  ob(-60, TIERR.x0, -4, -2, QH, top, 'spoil'); ob(-60, -58, -21, -4, QH, top, 'spoil');
  /* THE DRAIN (2026-12-03, Jack: "remake the tunnel to link to underground
     drain, jump in the hole to the drain to extract"). The turn's south end
     runs straight on into an old storm drain, x -60..-58, z -21..-14 (it
     was a wider chamber off to one side until 2026-12-04, Jack: "the drain
     ... slanted and not straight"). In its
     floor is the drain shaft: a brick collar round a hole. The collar's
     footprint is one `water` box (MOVE_ONLY: stops a player, not a shot,
     draws nothing; the `drain` prop draws it), so nobody stands on the hole.
     Carrying 哈姆克's drive up to it is the jump: MISSION.win is the shaft
     and the 0.75m round it that a body stopped at its collar stands in. */
  w(-60.5, -57.5, -21.5, -21);                // the drain's end wall
  w(-60.5, -60, -21, -14.5);                  // the drain, west wall
}
const DRAIN = { x0: -59.7, x1: -58.3, z0: -19.5, z1: -17.5 };
ob(DRAIN.x0, DRAIN.x1, DRAIN.z0, DRAIN.z1, 0, QH, 'water');
P.push({ kind: 'drain', x0: DRAIN.x0, x1: DRAIN.x1, z0: DRAIN.z0, z1: DRAIN.z1, y: 0.42 });
P.push({ kind: 'houselamp', x: -59, z: -15.2, y: QH, drop: 0.25 });
PAINT.push({ k: 'text', x: -59, z: -15.6, s: 1.1, t: 'EXTRACT' });
P.push({ kind: 'wallsign', t: 'drain', f: 'S', x0: -59.7, x1: -58.3, z: -21, y0: 0.9, y1: 1.9, board: true });   // on the chamber's back wall (FAC is not made yet here)
/* THE BANK (2026-12-04, Jack: "the whole tunnel should be covered and not
   revealed ... right now i can still see the tunnel from outside"). The
   tunnel's brick walls stood 2.6m over the plain. Now a sand bank is heaped
   over all of it, from the tier's wall: flat 3.0 over the tunnel, falling
   to the plain over 6m (1 - smoothstep). Underneath, walkable like a dune:
   `hidden` tiers of 0.3 (marked `dune`, out of the bake) round the tunnel,
   each out to where the bank's surface is at its top, and a slab over the
   tunnel's roof; the `berm` prop draws the bank from the same numbers
   (BERM.rects, .top, .skirt), with the same square-cornered distance. */
/* rects: the tunnel's two runs (hollow), then the corner between the
   turn and the tier's wall, filled solid so the bank is one whole (Jack,
   same day: "cover this part behind the tunnel so its a whole") */
const BERM = { rects: [[-60.5, TIERR.x0, -4.5, -1.5], [-60.5, -57.5, -21.5, -1.5], [-57.5, TIERR.x0, -21.5, -4.5]], top: 3.0, flat: 0.3, skirt: 6, east: TIERR.x0 };
{
  const H = BERM.top, foot = BERM.rects.map(r => R(r[0], r[1], r[2], r[3]));
  const hAt = d => d <= BERM.flat ? H : (t => t >= 1 ? 0 : H * (1 - t * t * (3 - 2 * t)))((d - BERM.flat) / BERM.skirt);
  for (let k = 1; k * 0.3 < H - 0.15; k++){
    let a = BERM.flat, b = BERM.flat + BERM.skirt;                    // how far out the surface is still at 0.3k
    for (let i = 0; i < 40; i++){ const m = (a + b) / 2; if (hAt(m) >= 0.3 * k) a = m; else b = m; }
    const e = foot.map(f => R(f.x0 - a, Math.min(BERM.east, f.x1 + a), f.z0 - a, f.z1 + a));
    e.forEach((r, i) => { for (const q of rectsMinus(r, foot.concat(e.slice(0, i)))) ob(q.x0, q.x1, q.z0, q.z1, 0, 0.3 * k, 'hidden', { dune: 1 }); });
  }
  const T = QH + 0.3;                                                   // the tunnel's roof
  ob(foot[0].x0, foot[0].x1, foot[0].z0, foot[0].z1, T, H - 0.1, 'hidden', { dune: 1 });
  for (const q of rectsMinus(foot[1], [foot[0]])) ob(q.x0, q.x1, q.z0, q.z1, T, H - 0.1, 'hidden', { dune: 1 });
  ob(foot[2].x0, foot[2].x1, foot[2].z0, foot[2].z1, 0, H - 0.1, 'hidden', { dune: 1 });   // the corner, solid
  P.push({ kind: 'berm', rects: BERM.rects.map(r => r.slice()), top: H, flat: BERM.flat, skirt: BERM.skirt, east: BERM.east });   // rects/east moved to the client's frame by hand where P is shifted (shiftObj does not walk arrays)
}
/* the qanat cut through the tier's retaining wall */
// (rimRing above runs the whole wall; the opening is cut here)
{
  const cut = R(TIERR.x0, TIN.x0, QZ[0], QZ[1]);
  for (let i = out.length - 1; i >= 0; i--){
    const o = out[i]; if (o.note || o.mat !== 'retain' || (o.y || 0) > 0.01) continue;
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
    if (x1 <= cut.x0 || x0 >= cut.x1 || z1 <= cut.z0 || z0 >= cut.z1) continue;
    out.splice(i, 1);
    for (const s of rectsMinus(R(x0, x1, z0, z1), [cut])) ob(s.x0, s.x1, s.z0, s.z1, 0, o.h, 'retain');
    ob(cut.x0, cut.x1, cut.z0, cut.z1, QH, o.h, 'retain');            // the lintel over the mouth
  }
}

/* ---------------------------------------------------------------------
   THE UPPER LEVEL: walls between rooms, and what is in each room
   --------------------------------------------------------------------- */
note("THE UPPER LEVEL: 哈姆克's 脑机 lab");
{
  /* A wall on a cell edge where two DIFFERENT rooms meet and neither is a
     corridor or the airlock; open where a corridor or the airlock meets a
     room. An edge against '.' is the fill's face already. */
  const DOOR = new Set(['29,19,1,0']);                                 // control room <-> fabrication
  const segs = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    const a = id(c, r);
    for (const [dc, dr] of [[1, 0], [0, 1]]){
      const b = id(c + dc, r + dr);
      if (a === b || a === '.' || b === '.') continue;
      if ('cD'.includes(a) || 'cD'.includes(b)) continue;
      if (DOOR.has(`${c},${r},${dc},${dr}`)) continue;
      const tall = a === 'H' || b === 'H';
      if (dc) segs.push({ v: true, k: cx0(c) + T, a0: cz0(r), a1: cz0(r) + T, tall });
      else    segs.push({ v: false, k: cz0(r) + T, a0: cx0(c), a1: cx0(c) + T, tall });
    }
  }
  /* merge runs on one line */
  segs.sort((p, q) => (p.v - q.v) || (p.k - q.k) || (p.a0 - q.a0));
  const runs = [];
  for (const s of segs){
    const l = runs[runs.length - 1];
    if (l && l.v === s.v && l.k === s.k && l.tall === s.tall && Math.abs(l.a1 - s.a0) < 1e-6) l.a1 = s.a1; else runs.push(Object.assign({}, s));
  }
  for (const w of runs){
    const y1 = F1 + (w.tall ? HA : H1);
    if (w.v) ob(w.k - 0.12, w.k + 0.12, w.a0, w.a1, F1, y1, 'labwall'); else ob(w.a0, w.a1, w.k - 0.12, w.k + 0.12, F1, y1, 'labwall');
  }
}
/* the airlock (x -10..-8, z -3..1): one door onto the atrium that H
   opens and shuts (2026-12-04, Jack: "remove what you build for that and
   just replace it with a working door whereby i press h to open"). The
   security end stays open. The leaf ('hdoor') slides north into the wall;
   server.js HDOOR owns whether it is open. */
ob(-8.24, -8, -3, -1.8, F1, F1 + HA, 'labwall'); ob(-8.24, -8, -0.2, 1, F1, F1 + HA, 'labwall'); ob(-8.24, -8, -1.8, -0.2, F1 + 2.4, F1 + HA, 'labwall');   // its face on the atrium's line, clear of the gallery
ob(-8.16, -8.08, -1.8, -0.2, F1, F1 + 2.4, 'hdoor', { sx: 0, sz: -1.65, look: 'lab', wt: 0.24 });

/* A-01 loading bay: the clinic's back stair down the west wall, the
   cargo lift with its stair, pallets of 静息片 waiting */
{ /* the clinic stair climbs north: its foot is at z 1, its head at z -5.4 */
  const n = nRisers(TOWN - F1), rise = (TOWN - F1) / n, g = (CLSTAIR.z1 - CLSTAIR.z0) / n;
  for (let k = 1; k <= n; k++) ob(CLSTAIR.x0, CLSTAIR.x1, CLSTAIR.z1 - k * g, CLSTAIR.z1 - (k - 1) * g, F1, F1 + k * rise, 'stonestep', { sd: 'z-' });
}
for (const [x, z] of [[-30.5, -9.6], [-29, -9.6], [-27.5, -9.6], [-22.4, 6.8], [-22.4, 5.4], [-23.8, 7.9]]) cb(x, z, 1.2, 1.0, F1, 1.35, 'palletload');
cb(-21.6, -9.4, 1.2, 1.0, F1, 0.86, 'pallets');
/* rails round the lift stair's well, open where its top tread meets the floor.
   (2026-12-04, Jack: "remove the ladder blocking my way") The gap was only
   the top tread's 0.29m, and the cell past it is a whole lap lower, so the
   head had no way off: a grating landing now runs on from the top tread to
   the core's corner, and the south rail is open across all of it. */
{
  const last = LIFTSP.last, LX1 = LIFTC.x + LIFTC.core;
  ob(last.x1, LX1, last.z0, last.z1, F1 - 0.15, F1, 'grating');
  wellRails(LIFT, R(last.x0, LX1, last.z0, last.z1), F1);
  ob(LX1 - 0.06, LX1, last.z0, last.z1, F1, F1 + 1.1, 'handrail');   // across the landing's open end, over the stair below
}

/* A-02 security: the scanner arch, the badge desk, lockers */
const SEC = ROOM.S;
cb(SEC.x1 - 1.0, -4.6, 0.3, 0.3, F1, 2.6, 'scanpost'); cb(SEC.x1 - 1.0, -1.4, 0.3, 0.3, F1, 2.6, 'scanpost');
cb(SEC.x0 + 1.6, SEC.z0 + 0.8, 2.4, 0.8, F1, 1.0, 'counter');
for (let i = 0; i < 4; i++) cb(SEC.x0 + 0.9 + i * 0.75, SEC.z1 - 0.4, 0.7, 0.55, F1, 2.0, 'cabinet');

/* B-01 the atrium: the column that holds the stolen copy, a gallery round
   the walls at 3.4m on two stairs, consoles round the column */
const AX = (ATR.x0 + ATR.x1) / 2, AZ = (ATR.z0 + ATR.z1) / 2;
{
  /* the column, as a staircase of boxes (a round thing), 5m tall */
  const Rc = 1.8, N = 9;
  for (let i = 0; i < N; i++){
    const t = Math.asin(Math.sqrt((i + 0.5) / N)), w = 2 * Rc * Math.cos(t), d = 2 * Rc * Math.sin(t);
    cb(AX, AZ, w, d, F1, 5.0, i === 0 ? 'prototype' : 'hidden', i === 0 ? { r: Rc, n: N } : null);
  }
  for (let i = 0; i < 4; i++){
    const a = i * Math.PI / 2 + Math.PI / 4, px = AX + Math.cos(a) * 4.4, pz = AZ + Math.sin(a) * 4.4;
    cb(px, pz, 1.0, 1.0, F1, 1.1, 'console');
  }
  /* the gallery, 1.5m wide round all four walls, at 3.4m */
  const GY = F1 + H1, GW = 1.5, x0 = ATR.x0, x1 = ATR.x1, z0 = ATR.z0, z1 = ATR.z1;
  ob(x0, x1, z0, z0 + GW, GY - 0.15, GY, 'grating');
  ob(x0, x1, z1 - GW, z1, GY - 0.15, GY, 'grating');
  ob(x0, x0 + GW, z0 + GW, z1 - GW, GY - 0.15, GY, 'grating');
  ob(x1 - GW, x1, z0 + GW, z1 - GW, GY - 0.15, GY, 'grating');
  /* two stairs: the north-east one along the east wall, the south-west
     along the west wall, each arriving at a gap in the gallery's rail */
  const n = Math.ceil(H1 / 0.19), rise = H1 / n, g = 0.25;
  for (let k = 1; k < n; k++){           // NE: beside the east gallery, rising north to the north gallery's edge
    const za = z0 + GW + (n - 1 - k) * g;
    ob(x1 - GW - 1.2, x1 - GW, za, za + g, Math.max(F1, F1 + k * rise - 0.15), F1 + k * rise, 'steptread', { sd: 'z-' });
  }
  for (let k = 1; k < n; k++){           // SW: beside the west gallery, rising south to the south gallery's edge
    const zb = z1 - GW - (n - 1 - k) * g;
    ob(x0 + GW, x0 + GW + 1.2, zb - g, zb, Math.max(F1, F1 + k * rise - 0.15), F1 + k * rise, 'steptread', { sd: 'z+' });
  }
  /* steel stringers and a handrail each side, so the open treads hang on
     something (desert.js labstringers; drawn only, on the treads' edges) */
  P.push({ kind: 'labstringers', x0: x1 - GW - 1.2, x1: x1 - GW, za: r4(z0 + GW + (n - 1) * g), zb: r4(z0 + GW), y0: F1, y1: r4(F1 + (n - 1) * rise), rail: 0 });
  P.push({ kind: 'labstringers', x0: x0 + GW, x1: x0 + GW + 1.2, za: r4(z1 - GW - (n - 1) * g), zb: r4(z1 - GW), y0: F1, y1: r4(F1 + (n - 1) * rise), rail: 1 });
  /* the stairs arrive ONTO the gallery's inner edge: the NE flight's top
     is at the north gallery's edge (z0 + GW), the SW's at the south's.
     Rails on the gallery's open edges, with a gap at each stair head. */
  const railX = (xa, xb, z) => ob(xa, xb, z - 0.03, z + 0.03, GY, GY + 1.1, 'handrail');
  const railZ = (x, za, zb) => ob(x - 0.03, x + 0.03, za, zb, GY, GY + 1.1, 'handrail');
  railX(x0 + GW, x1 - GW - 1.2, z0 + GW);                              // north edge, gap over the NE stair
  railX(x0 + GW + 1.2, x1 - GW, z1 - GW);                              // south edge, gap over the SW stair
  railZ(x0 + GW, z0 + GW + 0.03, z1 - GW - 0.03); railZ(x1 - GW, z0 + GW + 0.03, z1 - GW - 0.03);
}

/* B-02 synthesis: two blenders feed the press, the blister line, drums
   of feedstock, benches */
const SYN = ROOM.B;
cb(SYN.x0 + 4, SYN.z0 + 3, 2.2, 2.2, F1, 2.6, 'blender'); cb(SYN.x0 + 7.5, SYN.z0 + 3, 2.2, 2.2, F1, 2.6, 'blender');
cb(SYN.x0 + 11.5, SYN.z0 + 3.2, 3.0, 2.0, F1, 2.0, 'pillpress');
ob(SYN.x0 + 13.4, SYN.x1 - 1.0, SYN.z0 + 2.6, SYN.z0 + 3.8, F1, F1 + 1.0, 'blisterline');
for (const z of [SYN.z0 + 7.5, SYN.z0 + 10.5]) for (const x of [SYN.x0 + 5, SYN.x0 + 13]) cb(x, z, 5.0, 1.2, F1, 0.95, 'labbench');
for (let i = 0; i < 6; i++) cb(SYN.x0 + 0.5 + (i % 2) * 0.62, SYN.z0 + 6 + Math.floor(i / 2) * 0.7, 0.6, 0.6, F1, 0.92, 'drum');

/* B-03 cold storage: racks of boxed 静息片 and reagent */
const COLD = ROOM.K;
for (let i = 0; i < 4; i++) cb(COLD.x0 + 2.5 + i * 3.6, COLD.z0 + 7.5, 1.1, 8.0, F1, 2.6, 'coldrack');
for (let i = 0; i < 3; i++) cb(COLD.x0 + 3 + i * 4.5, COLD.z0 + 1.2, 1.6, 1.6, F1, 2.2, 'freezer', { f: 'z+' });

/* C-01 the test ward: eight glass cells, each with a bed, a headset and
   a monitor; the operating table in the middle (the plan's theatre) */
const WARD = ROOM.C;
{
  const cw = 4, cd = 3.4;
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++){
    const x0 = WARD.x0 + 2 + i * cw, x1 = x0 + cw, zw = side < 0 ? WARD.z0 : WARD.z1, zf = zw - side * cd;
    const zlo = Math.min(zw, zf), zhi = Math.max(zw, zf);
    if (i > 0) ob(x0 - 0.07, x0 + 0.07, zlo, zhi, F1, F1 + H1, 'labwall');
    if (i === 3) ob(x1 - 0.07, x1 + 0.07, zlo, zhi, F1, F1 + H1, 'labwall');
    /* (2026-12-04, Jack: "this part should be a wall", both rows) the
       cell's front is wall, not glass, with its door (1.2m) in it */
    ob(x0 + 0.07, x0 + 1.2, zf - 0.07, zf + 0.07, F1, F1 + H1, 'labwall');
    ob(x0 + 2.4, x1 - 0.07, zf - 0.07, zf + 0.07, F1, F1 + H1, 'labwall');
    ob(x0 + 1.2, x0 + 2.4, zf - 0.07, zf + 0.07, F1 + 2.3, F1 + H1, 'labwall');   // over the door
    cb((x0 + x1) / 2, (zw + zf) / 2 - side * 0.3, 2.0, 0.9, F1, 0.7, 'bed', { f: 'x+' });          // f: the head end
    cb(x1 - 0.5, zw - side * 0.4, 0.5, 0.5, F1, 1.5, 'vitals', { f: zf > zw ? 'z+' : 'z-' });     // f: the screen, toward the bed
  }
  cb(WARD.x0 + 10, (WARD.z0 + WARD.z1) / 2, 2.2, 0.9, F1, 0.95, 'optable', { f: 'x+' });
  cb(WARD.x0 + 12, (WARD.z0 + WARD.z1) / 2 - 0.2, 0.8, 0.8, F1, 1.6, 'surgrig', { f: 'x-' });
}

/* D-01 server core: sixteen racks round the data core */
const SRV = ROOM.V;
for (const z of [SRV.z0 + 2.4, SRV.z1 - 2.4]) for (let k = 0; k < 8; k++){
  const x = SRV.x0 + 2 + k * 2.2 + (k > 3 ? 0.8 : 0);
  cb(x, z, 1.0, 1.2, F1, 2.2, 'serverrack', { f: z < (SRV.z0 + SRV.z1) / 2 ? 'z+' : 'z-' });   // fronts face the core
}
cb((SRV.x0 + SRV.x1) / 2, (SRV.z0 + SRV.z1) / 2, 2.0, 2.0, F1, 1.6, 'datacore');

/* D-02 control room: an arc of consoles, the wall screens, the holo table */
const CTL = ROOM.O;
for (let i = 0; i < 5; i++){
  const a = Math.PI * (0.18 + i * 0.16), px = (CTL.x0 + CTL.x1) / 2 + Math.cos(a) * 5, pz = CTL.z1 - 1.6 - Math.sin(a) * 3.6;
  cb(px, pz, 1.8, 0.9, F1, 1.0, 'console');
}
cb((CTL.x0 + CTL.x1) / 2, CTL.z0 + 2.6, 2.4, 2.4, F1, 1.0, 'holotable');
ob(CTL.x0 + 2, CTL.x1 - 2, CTL.z1 - 0.3, CTL.z1 - 0.12, F1 + 0.9, F1 + 3.0, 'wallscreen', { f: 'z-' });

/* D-03 fabrication: benches building copies, bins of failed units */
const FAB = ROOM.W;
cb(FAB.x0 + 3.5, FAB.z0 + 0.9, 4.0, 1.0, F1, 0.95, 'labbench');   // along the north wall: it stood across the control room's doorway (2026-12-04, Jack)
cb(FAB.x1 - 0.8, FAB.z0 + 2.5, 1.0, 2.4, F1, 1.6, 'testrig', { f: 'x-' });
for (const z of [FAB.z1 - 1.0, FAB.z1 - 2.0]) cb(FAB.x1 - 0.8, z, 0.7, 0.8, F1, 1.0, 'scrapbin');

/* E-01 the incinerator: the furnace, its flue (a ladder up into the
   souk), the rock stair down to the power plant */
const INC = ROOM.I;
cb(-28, 21, 7.0, 3.0, F1, 3.0, 'furnace', { f: 'z-' });
for (let i = 0; i < 4; i++) cb(INC.x1 - 1.0 - (i % 2) * 0.65, INC.z1 - 0.8 - Math.floor(i / 2) * 0.7, 0.6, 0.6, F1, 0.92, 'drum');
P.push({ kind: 'ladder', x: (FLUE.x0 + FLUE.x1) / 2, z: FLUE.z1 - 0.55, nx: 0, nz: -1, y0: F1, y1: TOWN, ex: 0, ez: 1.6, seal: 'flue', rail: -0.3 });   // stiles stop under the hatch   // under the flue hatch: no use while it is shut
/* a rail round the rock stair's well, open at its head (the north end) */
ob(ROCK.x1, ROCK.x1 + 0.06, ROCK.z0 + 1.2, ROCK.z1, F1, F1 + 1.1, 'handrail');
ob(ROCK.x0, ROCK.x1, ROCK.z1, ROCK.z1 + 0.06, F1, F1 + 1.1, 'handrail');

/* light in every room: panels under each ceiling */
const labLights = (q, y, holes) => P.push({ kind: 'ceilinglights', x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, levels: [y - 0.02], holes: holes || [], extra: [] });
for (const k of ['L', 'S', 'B', 'K', 'C', 'V', 'O', 'W', 'I']) labLights(ROOM[k], F1 + H1, k === 'L' ? [[LIFT.x0, LIFT.x1, LIFT.z0, LIFT.z1], [CLSTAIR.x0, CLSTAIR.x1, CLSTAIR.z0, CLSTAIR.z1]] : k === 'I' ? [[FLUE.x0, FLUE.x1, FLUE.z0, FLUE.z1]] : []);
labLights(ATR, F1 + HA);
for (const q of [ST, PP, VA]) labLights(q, L2_H, q === ST ? [[LIFT.x0, LIFT.x1, LIFT.z0, LIFT.z1]] : q === PP ? [[ROCK.x0, ROCK.x1, ROCK.z0, ROCK.z1]] : []);
P.push({ kind: 'worklamps', pts: [[-15, -11.5], [-5, -1.5], [5, 8.5], [15, -6.5], [0, 13.5], [-15, 8.5], [10, -11.5]], y: CH_H - 0.6 });

/* ---------------------------------------------------------------------
   THE TOWN ON THE MOUND
   --------------------------------------------------------------------- */
note('THE OLD TOWN, on the mound');
const T0 = TOWN;
/* A solid mud-brick house: walkable flat roof with a parapet. `stair`
   puts an outside stair up one face: [face, a0] (along that face, from a0). */
const HOUSE = [];
function house(x0, x1, z0, z1, storeys, opt){
  opt = opt || {};
  const h = storeys === 2 ? 6.4 : 3.4, top = T0 + h;
  ob(x0, x1, z0, z1, T0, top, 'mud');
  HOUSE.push({ x0, x1, z0, z1, top });
  /* the parapet round the roof, 0.8 high, open where a stair arrives */
  const gaps = [];
  /* a two-storey roof is reached by a ladder up the face (a flight to
     6.4m is longer than the house); a one-storey roof by a stair */
  if (opt.stair && storeys === 2){
    const [face, a0] = opt.stair, a = a0 + 0.8;
    const L = { S: [a, z1 + 0.5, 0, -1, 0, -1.2], N: [a, z0 - 0.5, 0, 1, 0, 1.2], E: [x1 + 0.5, a, -1, 0, -1.2, 0], W: [x0 - 0.5, a, 1, 0, 1.2, 0] }[face];
    P.push({ kind: 'ladder', x: L[0], z: L[1], nx: -L[2], nz: -L[3], y0: T0, y1: top, ex: L[4], ez: L[5] });
    const gx = face === 'E' ? R(x1 - 0.3, x1, a - 0.6, a + 0.6) : face === 'W' ? R(x0, x0 + 0.3, a - 0.6, a + 0.6) : face === 'S' ? R(a - 0.6, a + 0.6, z1 - 0.3, z1) : R(a - 0.6, a + 0.6, z0, z0 + 0.3);
    gaps.push(gx);
  } else if (opt.stair){
    const [face, a0] = opt.stair, n = nRisers(h), len = n * GO;
    if (face === 'S'){ flight('x', +1, a0, z1, z1 + 1.1, T0, T0, top, 'mudstep'); gaps.push(R(a0 + len - 1.1, a0 + len, z1 - 0.3, z1)); }
    if (face === 'N'){ flight('x', +1, a0, z0 - 1.1, z0, T0, T0, top, 'mudstep'); gaps.push(R(a0 + len - 1.1, a0 + len, z0, z0 + 0.3)); }
    if (face === 'E'){ flight('z', +1, a0, x1, x1 + 1.1, T0, T0, top, 'mudstep'); gaps.push(R(x1 - 0.3, x1, a0 + len - 1.1, a0 + len)); }
    if (face === 'W'){ flight('z', +1, a0, x0 - 1.1, x0, T0, T0, top, 'mudstep'); gaps.push(R(x0, x0 + 0.3, a0 + len - 1.1, a0 + len)); }
  }
  if (opt.bridges) for (const b of opt.bridges) gaps.push(b);
  for (const q of rimRing(R(x0, x1, z0, z1), R(x0 + 0.3, x1 - 0.3, z0 + 0.3, z1 - 0.3)))
    for (const s of rectsMinus(q, gaps)) { const o = ob(s.x0, s.x1, s.z0, s.z1, top, top + 0.8, 'mud'); if (o) PARAPETS.add(o); }
  if (opt.wind) cb(opt.wind[0], opt.wind[1], 1.4, 1.4, top, 3.2, 'windcatcher');
  if (opt.dress !== false) DRESS.push([x0, x1, z0, z1, h, opt.door || 'S']);
}
/* solid houses are dressed at the end, once every sabat is known */
const DRESS = [];
/* ---- REAL HOUSES (2026-12-03, Jack: "think about ... weather the
   buildings and all is build logically") ----
   Most of the town's houses were solid blocks with a roof on top. Half of
   them are real houses now: mud walls 0.4 thick, a street door, windows,
   a room on each storey, a ladder up through a hatch in each ceiling (the
   last one onto the roof), and the furniture a family keeps. The rest stay
   solid but get what a house shows outside: a door, shutters, timber
   lintels and the ends of the roof beams. */
const PARAPETS = new Set();       // the plank code cuts these, and only these
const SABATS = [];                // rooms over alleys: no window may open into one
const FAC = [];                   // outside dressing, written out as props
/* a piece of dressing on a face. `plane` is the face's outer coordinate,
   a0..a1 along it (x on N/S faces, z on E/W), y0..y1 its height */
function fac(t, face, plane, a0, a1, y0, y1, extra){
  const p = (face === 'N' || face === 'S') ? { kind: 'fac', t, f: face, x0: r4(a0), x1: r4(a1), z: r4(plane), y0: r4(y0), y1: r4(y1) }
                                           : { kind: 'fac', t, f: face, z0: r4(a0), z1: r4(a1), x: r4(plane), y0: r4(y0), y1: r4(y1) };
  if (extra) Object.assign(p, extra);
  FAC.push(p);
}
/* is this rectangle of a face all solid wall, with nothing already hung on it? */
function onWall(face, plane, a0, a1, y0, y1){
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++){
    const a = a0 + (a1 - a0) * (0.02 + 0.96 * i / 4), y = y0 + (y1 - y0) * (0.05 + 0.9 * j / 2);
    const ok = out.some(o => {
      if (o.note) return false; const oy = o.y || 0; if (y < oy || y > oy + o.h) return false;
      if (face === 'N' || face === 'S'){ const fz = face === 'N' ? o.z - o.d / 2 : o.z + o.d / 2; return Math.abs(fz - plane) < 0.01 && a >= o.x - o.w / 2 && a <= o.x + o.w / 2; }
      const fx = face === 'W' ? o.x - o.w / 2 : o.x + o.w / 2; return Math.abs(fx - plane) < 0.01 && a >= o.z - o.d / 2 && a <= o.z + o.d / 2;
    });
    if (!ok) return false;
  }
  return !FAC.some(q => q.f === face && (face === 'N' || face === 'S' ? Math.abs(q.z - plane) < 0.01 && q.x1 > a0 - 0.1 && q.x0 < a1 + 0.1 : Math.abs(q.x - plane) < 0.01 && q.z1 > a0 - 0.1 && q.z0 < a1 + 0.1)
                     && q.t !== 'viga' && q.y1 + 0.15 > y0 && q.y0 - 0.15 < y1);
}
/* a poster or a board on a wall (drawn by desert.js `wallsign`) */
function wallsign(t, face, plane, a0, a1, y0, y1, extra){
  const p = (face === 'N' || face === 'S') ? { kind: 'wallsign', t, f: face, x0: r4(a0), x1: r4(a1), z: r4(plane), y0: r4(y0), y1: r4(y1) }
                                           : { kind: 'wallsign', t, f: face, z0: r4(a0), z1: r4(a1), x: r4(plane), y0: r4(y0), y1: r4(y1) };
  if (extra) Object.assign(p, extra);
  FAC.push(p); return p;
}
let POSTERS = 0;
const poster = (face, plane, a0, y0) => { if (!onWall(face, plane, a0, a0 + 0.56, y0, y0 + 0.75)) return false; wallsign('jxp', face, plane, a0, a0 + 0.56, y0, y0 + 0.75); POSTERS++; return true; };
/* the four faces of a footprint: outer plane and the span along it */
const faces4 = (x0, x1, z0, z1) => ({ N: [z0, x0, x1], S: [z1, x0, x1], W: [x0, z0, z1], E: [x1, z0, z1] });
/* window centres along a span: one on a short face, two on a long one */
const winAlong = (a0, a1) => { const L = a1 - a0; return L < 2.6 ? [] : L < 6 ? [(a0 + a1) / 2] : [a0 + L * 0.28, a0 + L * 0.72]; };
const touchesSabat = (face, plane, a0, a1, y0, y1) => SABATS.some(s => {
  if (y1 <= s.y0 || y0 >= s.y1) return false;
  if (face === 'N') return Math.abs(s.z1 - plane) < 0.05 && a1 > s.x0 && a0 < s.x1;
  if (face === 'S') return Math.abs(s.z0 - plane) < 0.05 && a1 > s.x0 && a0 < s.x1;
  if (face === 'W') return Math.abs(s.x1 - plane) < 0.05 && a1 > s.z0 && a0 < s.z1;
  return Math.abs(s.x0 - plane) < 0.05 && a1 > s.z0 && a0 < s.z1;
});
/* the outside of a solid house: a door on one face, shutters on the rest,
   beam ends under the roof */
function dressSolid(x0, x1, z0, z1, h, door, base){
  base = base == null ? T0 : base;
  const F = faces4(x0, x1, z0, z1), levels = h > 5 ? [0, 3.25] : [0];
  for (const f of ['N', 'S', 'W', 'E']){
    const [pl, a0, a1] = F[f];
    let ws = winAlong(a0 + 0.4, a1 - 0.4);
    let wantPoster = false;
    if (f === door){
      const m = (a0 + a1) / 2;
      fac('door', f, pl, m - 0.55, m + 0.55, base, base + 2.1, { c: ((Math.round(x0 * 3 + z0 * 7) % 3) + 3) % 3 });
      ws = ws.filter(c => Math.abs(c - m) > 1.2);
      /* 哈姆克's 静息片 is on the walls of every other house, by the door */
      if (Math.abs(Math.round(x0 * 5 + z0 * 3)) % 2 === 0){ ws = ws.filter(c => c > m); wantPoster = m - 1.45; }
    }
    for (const lv of levels) for (const c of ws){
      if (touchesSabat(f, pl, c - 0.45, c + 0.45, base + lv + 1.2, base + lv + 2.1)) continue;
      fac('shut', f, pl, c - 0.4, c + 0.4, base + lv + 1.2, base + lv + 2.1);
    }
    fac('viga', f, pl, a0, a1, base + h - 0.5, base + h - 0.5);
    if (wantPoster !== false) poster(f, pl, wantPoster, base + 1.05);
  }
}
/* A hollow house. `door` is the face the street door is in; the ladders
   stand against the opposite wall. opt.doorAt moves the door along its
   face (the souk's doors sit in the gaps between the stalls). */
function hollowHouse(x0, x1, z0, z1, storeys, door, opt){
  opt = opt || {};
  const t = 0.4, h = storeys === 2 ? 6.4 : 3.4, top = T0 + h, FL = 3.0, FLT = 3.25;
  HOUSE.push({ x0, x1, z0, z1, top, hollow: true, door, doorAt: opt.doorAt });
  const lw = { N: 'S', S: 'N', E: 'W', W: 'E' }[door];
  const alongX = lw === 'N' || lw === 'S';
  const lo = alongX ? x0 + t : z0 + t, hi = alongX ? x1 - t : z1 - t;
  const D = (alongX ? z1 - z0 : x1 - x0) - 2 * t;
  const n = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[lw];
  const wallIn = { N: z0 + t, S: z1 - t, W: x0 + t, E: x1 - t }[lw];
  const at = (a, c) => alongX ? [a, wallIn + n[1] * c] : [wallIn + n[0] * c, a];
  const RC = (a0, a1, c0, c1) => { const [ax, az] = at(a0, c0), [bx, bz] = at(a1, c1); return R(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)); };
  /* the ladders: the roof's at the lo end; a two-storey house's first one
     at the hi end (so the upper floor is solid under the second) */
  const roofA = lo + 0.9, floorA = hi - 0.9;
  const ladA = storeys === 2 ? [floorA, roofA] : [roofA];
  /* the openings, per face, in (along, height above T0) */
  const F = faces4(x0, x1, z0, z1), ops = { N: [], S: [], W: [], E: [] };
  const dA = opt.doorAt != null ? opt.doorAt : (F[door][1] + F[door][2]) / 2;
  ops[door].push(R(dA - 0.55, dA + 0.55, 0, 2.2));
  const levels = storeys === 2 ? [0, FLT] : [0];
  for (const f of ['N', 'S', 'W', 'E']){
    const [pl, a0, a1] = F[f];
    for (let li = 0; li < levels.length; li++){
      const lv = levels[li];
      for (const c of winAlong(a0 + t, a1 - t)){
        if (f === door && li === 0 && Math.abs(c - dA) < 1.3) continue;
        if (f === lw && ladA.some(a => Math.abs(c - a) < 1.3)) continue;
        if (touchesSabat(f, pl, c - 0.45, c + 0.45, T0 + lv + 1.2, T0 + lv + 2.1)) continue;
        if (opt.noWin && opt.noWin.includes(f)) continue;
        ops[f].push(R(c - 0.4, c + 0.4, lv + 1.2, lv + 2.1));
      }
    }
  }
  /* the walls: N and S run the full length, W and E between them */
  const span = { N: [x0, x1], S: [x0, x1], W: [z0 + t, z1 - t], E: [z0 + t, z1 - t] };
  const thick = { N: [z0, z0 + t], S: [z1 - t, z1], W: [x0, x0 + t], E: [x1 - t, x1] };
  for (const f of ['N', 'S', 'W', 'E']){
    const [c0, c1] = thick[f];
    for (const r of rectsMinus(R(span[f][0], span[f][1], 0, h - 0.3), ops[f])){
      if (f === 'N' || f === 'S') ob(r.x0, r.x1, c0, c1, T0 + r.z0, T0 + r.z1, 'mud'); else ob(c0, c1, r.x0, r.x1, T0 + r.z0, T0 + r.z1, 'mud');
    }
    /* timber lintels over every opening, outside; the beam ends under the roof */
    const pl = F[f][0];
    for (const o of ops[f]) fac('lintel', f, pl, o.x0, o.x1, T0 + o.z1, T0 + o.z1 + 0.14);
    for (const o of ops[f]) if (o.z0 > 0.5) fac('sill', f, pl, o.x0, o.x1, T0 + o.z0, T0 + o.z0);
    fac('viga', f, pl, F[f][1], F[f][2], top - 0.55, top - 0.55);
  }
  /* the open door leaf, flat against the inside wall beside the doorway */
  {
    const [pl] = F[door], inside = { N: pl + t, S: pl - t, W: pl + t, E: pl - t }[door];
    fac('leaf', door, inside, dA + 0.6, dA + 1.6, T0, T0 + 2.15, { c: ((Math.round(x0 * 3 + z0 * 7) % 3) + 3) % 3 });
  }
  /* floors, hatches, ladders */
  const inner = R(x0 + t, x1 - t, z0 + t, z1 - t);
  const hatchF = RC(floorA - 0.6, floorA + 0.6, 0, 1.2), hatchR = RC(roofA - 0.6, roofA + 0.6, 0, 1.2);
  if (storeys === 2) for (const q of rectsMinus(inner, [hatchF])) ob(q.x0, q.x1, q.z0, q.z1, T0 + FL, T0 + FLT, 'plank');
  for (const q of rectsMinus(R(x0, x1, z0, z1), [hatchR])) ob(q.x0, q.x1, q.z0, q.z1, top - 0.3, top, 'mud');
  const ladder = (a, y0, y1) => { const [lx, lz] = at(a, 0.5); P.push({ kind: 'ladder', x: r4(lx), z: r4(lz), nx: n[0], nz: n[1], y0: r4(y0), y1: r4(y1), ex: r4(n[0] * 1.4), ez: r4(n[1] * 1.4) }); };
  if (storeys === 2){ ladder(floorA, T0, T0 + FLT); ladder(roofA, T0 + FLT, top); } else ladder(roofA, T0, top);
  /* the parapet */
  for (const q of rimRing(R(x0, x1, z0, z1), R(x0 + 0.3, x1 - 0.3, z0 + 0.3, z1 - 0.3)))
    for (const s of rectsMinus(q, opt.gaps || [])) { const o = ob(s.x0, s.x1, s.z0, s.z1, top, top + 0.8, 'mud'); if (o) PARAPETS.add(o); }
  if (opt.wind) cb(opt.wind[0], opt.wind[1], 1.4, 1.4, top, 3.2, 'windcatcher');
  /* what is in the rooms: a mattress at the end away from that storey's
     ladder, a low table on a rug in the middle, a chest and water jars
     along the door wall, a bulb on a cord */
  const am = (lo + hi) / 2;
  const room = (y, ladEnd) => {
    const free = ladEnd === 'lo' ? 'hi' : 'lo';
    const mA = free === 'hi' ? [hi - 1.95, hi - 0.05] : [lo + 0.05, lo + 1.95];
    let q = RC(mA[0], mA[1], 2.4, 3.3); ob(q.x0, q.x1, q.z0, q.z1, y, y + 0.28, 'mattress');
    q = RC(am - 0.5, am + 0.5, D / 2 + 0.2, D / 2 + 0.9); if (D >= 5) ob(q.x0, q.x1, q.z0, q.z1, y, y + 0.4, 'lowtable');
    q = RC(am - 1.3, am + 1.3, D / 2 - 0.4, D / 2 + 1.5); P.push({ kind: 'rug', x0: r4(q.x0), x1: r4(q.x1), z0: r4(q.z0), z1: r4(q.z1), y: r4(y + 0.01), seed: Math.round(Math.abs(q.x0 * 13 + q.z0 * 7)) % 97 });
    const cA = ladEnd === 'lo' ? [lo + 0.1, lo + 1.1] : [hi - 1.1, hi - 0.1], jA = free === 'hi' ? [hi - 1.0, hi - 0.1] : [lo + 0.1, lo + 1.0];
    q = RC(cA[0], cA[1], D - 0.5, D); ob(q.x0, q.x1, q.z0, q.z1, y, y + 0.6, 'chest');
    q = RC(jA[0], jA[1], D - 0.5, D); ob(q.x0, q.x1, q.z0, q.z1, y, y + 0.8, 'jars');
    const [cx, cz] = at(am, D / 2);
    P.push({ kind: 'houselamp', x: r4(cx), z: r4(cz), y: r4(storeys === 2 && y === T0 ? T0 + FL : top - 0.3), drop: 0.7 });
  };
  if (storeys === 2){ room(T0, 'hi'); room(T0 + FLT, 'lo'); } else room(T0, 'lo');
}

/* a plank across an alley from one roof to another, and its parapet gaps */
const PLANKS = new Set();
const plank = (x0, x1, z0, z1, y) => { const o = ob(x0, x1, z0, z1, y - 0.12, y, 'plank'); PLANKS.add(o); return o; };
/* a room built over an alley (a sabat): the alley runs through under it */
const sabat = (x0, x1, z0, z1) => { SABATS.push({ x0, x1, z0, z1, y0: T0 + 3.0, y1: T0 + 6.4 }); return ob(x0, x1, z0, z1, T0 + 3.0, T0 + 6.4, 'mud'); };

/* 哈姆克's clinic: new concrete bolted onto an old house. Front door north
   onto the street along the edge, side door east to the west plaza, and
   the walled back courtyard where the stair goes down. */
note("哈姆克's clinic and its back courtyard");
const CLN = R(-40, -18, -27, -13), CLH = 4.4;
{
  const t = 0.35, top = T0 + CLH;
  const ops = [
    { f: 'N', a0: -31, a1: -28.6, y1: 2.8 }, { f: 'E', a0: -21.5, a1: -19.5, y1: 2.6 },
    { f: 'S', a0: -33.6, a1: -31.6, y1: 2.6 },                                            // out to the courtyard
    { f: 'N', a0: -38, a1: -33, y0: 1.0, y1: 2.6, glass: true }, { f: 'N', a0: -26, a1: -20, y0: 1.0, y1: 2.6, glass: true },
  ];
  const span = { N: [CLN.x0, CLN.x1], S: [CLN.x0, CLN.x1], W: [CLN.z0 + t, CLN.z1 - t], E: [CLN.z0 + t, CLN.z1 - t] };
  const thick = { N: [CLN.z0, CLN.z0 + t], S: [CLN.z1 - t, CLN.z1], W: [CLN.x0, CLN.x0 + t], E: [CLN.x1 - t, CLN.x1] };
  for (const f of ['N', 'S', 'W', 'E']){
    const my = ops.filter(o => o.f === f), [c0, c1] = thick[f];
    for (const r of rectsMinus(R(span[f][0], span[f][1], 0, CLH - 0.3), my.map(o => R(o.a0, o.a1, o.y0 || 0, o.y1)))){
      if (f === 'N' || f === 'S') ob(r.x0, r.x1, c0, c1, T0 + r.z0, T0 + r.z1, 'plaster'); else ob(c0, c1, r.x0, r.x1, T0 + r.z0, T0 + r.z1, 'plaster');
    }
    for (const o of my) if (o.glass){ const m = (c0 + c1) / 2; ob(o.a0, o.a1, m - 0.03, m + 0.03, T0 + o.y0, T0 + o.y1, 'glass'); }
  }
  ob(CLN.x0, CLN.x1, CLN.z0, CLN.z1, top - 0.3, top, 'plaster');
  /* inside: the queue's benches, the consulting desk, the shelf of
     "repaired" headsets, an examination couch */
  for (let i = 0; i < 3; i++) cb(-37.5 + i * 2.6, -25.6, 2.0, 0.5, T0, 0.45, 'bench');
  cb(-24, -18, 2.4, 1.0, T0, 1.0, 'counter'); cb(-24, -16.6, 0.6, 0.6, T0, 1.0, 'chair');
  cb(-28, -13.65, 4.0, 0.6, T0, 1.8, 'headsetshelf');                 // on the back wall: it stood 0.15m behind the front door
  /* the front door: a leaf H opens and shuts, sliding east into the wall (2026-12-04, Jack) */
  ob(-31, -28.6, -26.865, -26.785, T0, T0 + 2.8, 'hdoor', { sx: 2.45, sz: 0, wt: 0.35 });
  cb(-36.5, -16.2, 2.0, 0.9, T0, 0.7, 'bed');
  P.push({ kind: 'ceilinglights', x0: CLN.x0 + t, x1: CLN.x1 - t, z0: CLN.z0 + t, z1: CLN.z1 - t, levels: [top - 0.32], holes: [], extra: [] });
  P.push({ kind: 'clinicsign', x: -29.8, z: CLN.z0 - 0.02, y: T0 + 3.0, face: 'N' });
}
/* the back courtyard is a sealed house (2026-12-04, Jack: "this whole room
   should be sealed and disguised as a normal house"): mud walls to a flat
   roof, no gate - the only way in is the clinic's back door. Outside it is
   any house in the street: a (shut, painted) door, shutters, beam ends, a
   parapet, a ladder up to the roof. Inside, the stair head with its three
   fuse lamps over it. */
{
  const CY = R(-38, -26, -13, 1.4), wt = 0.4, wh = 3.3, RT = T0 + wh + 0.3;
  ob(CY.x0, CY.x0 + wt, CY.z0, CY.z1 - wt, T0, T0 + wh, 'mud');
  ob(CY.x0, CY.x1, CY.z1 - wt, CY.z1, T0, T0 + wh, 'mud');
  ob(CY.x1 - wt, CY.x1, CY.z0, CY.z1 - wt, T0, T0 + wh, 'mud');                                   // the old gate, walled up
  ob(CY.x0, CY.x1, CY.z0, CY.z1, T0 + wh, RT, 'mud');                                              // the roof
  /* a parapet on the three street sides, open where the ladder arrives (z -6.8..-5.2) */
  ob(CY.x0, CY.x0 + 0.3, CY.z0, -6.8, RT, RT + 0.4, 'mud'); ob(CY.x0, CY.x0 + 0.3, -5.2, CY.z1 - 0.3, RT, RT + 0.4, 'mud');
  ob(CY.x0, CY.x1, CY.z1 - 0.3, CY.z1, RT, RT + 0.4, 'mud');
  ob(CY.x1 - 0.3, CY.x1, CY.z0, CY.z1 - 0.3, RT, RT + 0.4, 'mud');
  P.push({ kind: 'ladder', x: CY.x0 - 0.5, z: -6, nx: -1, nz: 0, y0: T0, y1: RT, ex: 1.4, ez: 0 });
  fac('door', 'E', CY.x1, -5.05, -3.95, T0, T0 + 2.1, { c: 1 });
  for (const z of [-10, -0.6]) fac('shut', 'E', CY.x1, z - 0.4, z + 0.4, T0 + 1.2, T0 + 2.1);
  for (const x of [-34.8, -29.2]) fac('shut', 'S', CY.z1, x - 0.4, x + 0.4, T0 + 1.2, T0 + 2.1);
  for (const z of [-10, -1.5]) fac('shut', 'W', CY.x0, z - 0.4, z + 0.4, T0 + 1.2, T0 + 2.1);
  fac('viga', 'E', CY.x1, CY.z0, CY.z1, RT - 0.5, RT - 0.5); fac('viga', 'S', CY.z1, CY.x0, CY.x1, RT - 0.5, RT - 0.5); fac('viga', 'W', CY.x0, CY.z0, CY.z1, RT - 0.5, RT - 0.5);
  P.push({ kind: 'ceilinglights', x0: CY.x0 + wt, x1: CY.x1 - wt, z0: CY.z0 + 0.4, z1: CY.z1 - wt, levels: [T0 + wh - 0.02], holes: [], extra: [] });
  cb(-29.5, 0.75, 2.0, 0.5, T0, 0.45, 'bench');                                                   // a bench by the south wall
  P.push({ kind: 'rug', x0: -30.6, x1: -27.6, z0: -10.5, z1: -7.5, y: T0 + 0.01, seed: 7 });
  /* the stair head (2026-12-04, Jack: "there is no roof and no door for the
     fuse to open so basically i could just walk in"): a small mud-brick
     stair-house over the whole hole - walls up to a roof, the roof, and in
     its north face a steel door (`labdoor`) that the three fuses open, the
     same as the vault (server.js missionOpenVault, mission.js MS.doors).
     The door sinks into the ground when it opens; the fuse lamps sit on
     the lintel over it. */
  const SH = 2.6, DH = 2.3, zN = CLSTAIR.z0 - 0.25;
  ob(CLSTAIR.x1, CLSTAIR.x1 + 0.3, zN, CLSTAIR.z1, T0, T0 + SH, 'mud');
  ob(CLSTAIR.x0 - 0.3, CLSTAIR.x0, zN, CLSTAIR.z1, T0, T0 + SH, 'mud');
  ob(CLSTAIR.x0, CLSTAIR.x1, zN, CLSTAIR.z0, T0 + DH, T0 + SH, 'mud');                      // the lintel
  ob(CLSTAIR.x0, CLSTAIR.x1, zN + 0.04, CLSTAIR.z0 - 0.04, T0, T0 + DH, 'labdoor');          // the door, inside the reveal
  ob(CLSTAIR.x0 - 0.42, CLSTAIR.x1 + 0.42, zN - 0.12, CLSTAIR.z1, T0 + SH, T0 + SH + 0.25, 'mud');      // the roof, a 0.12 eave
  P.push({ kind: 'fuselamps', x: (CLSTAIR.x0 + CLSTAIR.x1) / 2, z: zN - 0.02, y: T0 + (DH + SH) / 2, ax: 'x' });
  /* (the 2026-12-03 ladder up the clinic's back wall is gone: that wall is
     inside the house now; the clinic roof is a 0.8m climb from the house's) */
}

/* the souk: a covered lane west to east from the grand stair, stalls on
   both sides, shops behind them; the flue
   comes up as a chimney in the back alley */
note('THE SOUK');
const SOUK = { z0: 19.5, z1: 24.5 };
{
  /* the shops north of the lane (z 13..19), split by the back alley at x -25..-21 */
  /* shops, open onto the lane through doors in the gaps between the stalls */
  hollowHouse(-44 + 0.6, -36, 13, 19, 2, 'S', { doorAt: -40 });
  hollowHouse(-34, -25, 13, 19, 2, 'S', { doorAt: -30 });
  hollowHouse(-21, -14, 13, 19, 1, 'S', { doorAt: -18, wind: [-15.4, 16] });
  /* the shops south of the lane (z 25..31.4), with the back courtyard in the middle */
  hollowHouse(-44 + 0.6, -32, 25, 31.4, 2, 'N', { doorAt: -40 });
  hollowHouse(-22, -14, 25, 31.4, 1, 'N', { doorAt: -20 });
  ob(-32, -22, 31, 31.4, T0, T0 + 2.9, 'mud');                       // the courtyard's back wall
  /* stalls along the lane */
  for (let x = -32; x <= -16; x += 4){
    cb(x, SOUK.z0 + 0.6, 2.6, 1.0, T0, 1.0, 'stall');
    if (x !== -28) cb(x + 2, SOUK.z1 - 0.6, 2.6, 1.0, T0, 1.0, 'stall');
  }
  P.push({ kind: 'awnings', x0: -43.4, x1: -14, z0: SOUK.z0 - 0.4, z1: SOUK.z1 + 0.4, y: T0 + 3.6 });
  /* the chimney over the flue: a squat stack, open to the alley on its south */
  ob(FLUE.x0 - 0.3, FLUE.x0, FLUE.z0, FLUE.z1, T0, T0 + 1.6, 'mud');
  ob(FLUE.x1, FLUE.x1 + 0.3, FLUE.z0, FLUE.z1, T0, T0 + 1.6, 'mud');
  ob(FLUE.x0 - 0.3, FLUE.x1 + 0.3, FLUE.z0 - 0.3, FLUE.z0, T0, T0 + 1.6, 'mud');
  P.push({ kind: 'chimneycap', x: (FLUE.x0 + FLUE.x1) / 2, z: (FLUE.z0 + FLUE.z1) / 2, y: T0 + 1.6 });
  /* (2026-12-04, Jack: "this should be sealed and opened after the drive is
     taken") a steel hatch over the flue's mouth, flush with the alley. Shut,
     it is ground you walk over and the ladder under it is out of use
     (mission.js missionFlueShut); when the drive is taken from the vault it
     slides off south onto the alley (server.js mGrab, mission.js MS.doors). */
  ob(FLUE.x0, FLUE.x1, FLUE.z0, FLUE.z1, T0 - 0.25, T0 + 0.06, 'flueseal');
}

/* the square: a dry fountain, palms in planters, café tables; the minaret
   on the terrace's north-east corner */
note('THE SQUARE AND THE MINARET');
{
  const Rf = 1.6, N = 9;
  for (let i = 0; i < N; i++){
    const t = Math.asin(Math.sqrt((i + 0.5) / N)), w = 2 * Rf * Math.cos(t), d = 2 * Rf * Math.sin(t);
    cb(-4, 5, w, d, TERR, 0.7, i === 0 ? 'fountain' : 'hidden', i === 0 ? { r: Rf, n: N } : null);
  }
  for (const [x, z] of [[-9.5, -6.5], [-9.5, 8.5], [3.5, 8.5], [-2, -6.5]]){ cb(x, z, 1.2, 1.2, TERR, 0.7, 'planter'); P.push({ kind: 'palm', x, z, y: TERR + 0.7, h: 5.5, seed: Math.round(x * 7 + z * 3) }); }
  for (const [x, z] of [[-7, 1], [-5.5, -2.5], [0.5, 2]]) cb(x, z, 0.8, 0.8, TERR, 0.75, 'cafetable');
}
{
  /* 5 x 5m, walls 0.4, a square spiral round a 1.2m core to a balcony 20m
     over the square. The door at its foot faces west; the door at the top
     opens onto the balcony on the same side. */
  const MX = 9.5, MZ = -6.5, MH = 20, top = TERR + MH, t = 0.4, half = 2.5;
  const sp = spiral(MX, MZ, half - t, 0.6, TERR, top, 0, 'stonestep');
  /* the walls, with a door at the foot (west, where the bottom flight starts)
     and one at the top where the last tread is */
  const lt = sp.last, topDoor = R(lt.x0, lt.x1, lt.z0, lt.z1);
  const doorFoot = { f: 'W', a0: MZ + 0.4, a1: MZ + 1.9, y0: 0, y1: 2.4 };
  const doorTop = (lt.x0 <= MX - half + t + 0.01) ? { f: 'W', a0: lt.z0, a1: lt.z1 } : (lt.x1 >= MX + half - t - 0.01) ? { f: 'E', a0: lt.z0, a1: lt.z1 } : (lt.z0 <= MZ - half + t + 0.01) ? { f: 'N', a0: lt.x0, a1: lt.x1 } : { f: 'S', a0: lt.x0, a1: lt.x1 };
  doorTop.y0 = MH; doorTop.y1 = MH + 2.4;
  void topDoor;
  const B = R(MX - half, MX + half, MZ - half, MZ + half), ops = [doorFoot, doorTop], H = MH + 4.5;
  const span = { N: [B.x0, B.x1], S: [B.x0, B.x1], W: [B.z0 + t, B.z1 - t], E: [B.z0 + t, B.z1 - t] };
  const thick = { N: [B.z0, B.z0 + t], S: [B.z1 - t, B.z1], W: [B.x0, B.x0 + t], E: [B.x1 - t, B.x1] };
  for (const f of ['N', 'S', 'W', 'E']){
    const my = ops.filter(o => o.f === f), [c0, c1] = thick[f];
    for (const r of rectsMinus(R(span[f][0], span[f][1], 0, H), my.map(o => R(o.a0, o.a1, o.y0, o.y1)))){
      if (f === 'N' || f === 'S') ob(r.x0, r.x1, c0, c1, TERR + r.z0, TERR + r.z1, 'minaret'); else ob(c0, c1, r.x0, r.x1, TERR + r.z0, TERR + r.z1, 'minaret');
    }
  }
  ob(B.x0, B.x1, B.z0, B.z1, TERR + H, TERR + H + 0.3, 'minaret');
  /* (stage 5, Jack: "there is no way up the minaret, its entrance is
     sealed") the foot door bricked up in mud, set 10cm back in its reveal */
  ob(B.x0 + 0.1, B.x0 + t, doorFoot.a0, doorFoot.a1, TERR, TERR + doorFoot.y1, 'mud');
  /* the balcony: a ring 1.3m wide at the top tread's height, a 1.05m stone
     parapet round its outer edge */
  const BO = R(B.x0 - 1.3, B.x1 + 1.3, B.z0 - 1.3, B.z1 + 1.3);
  for (const q of rimRing(BO, B)) ob(q.x0, q.x1, q.z0, q.z1, top - 0.35, top, 'minaret');
  for (const q of rimRing(BO, R(BO.x0 + 0.25, BO.x1 - 0.25, BO.z0 + 0.25, BO.z1 - 0.25))) ob(q.x0, q.x1, q.z0, q.z1, top, top + 1.05, 'minaret');
  P.push({ kind: 'minarettop', x: MX, z: MZ, y: TERR + H + 0.3, half, top, ring: half + 0.8 });   // top, ring: the balcony's floor and the line 哈姆克 walks (stage 5)
}

/* the old town: blocks of houses with alleys between, rooms built over
   some alleys, planks across others, wind-catchers on the roofs; fuse 1 in
   the alley north-east of the square */
note('THE OLD TOWN: houses, alleys, roofs');
{
  /* east of the square: three columns of blocks */
  const XS = [[19.4, 26], [28.5, 34.5], [37, 43.4]];   // 19.4: the street beside the square stays 1.5m clear past its east stair
  const ZS = [[-31.4, -21.5], [-19, -11.5], [-9, -1], [1.5, 9.5], [12, 19.5], [22, 31.4]];
  let s = 0;
  const two = (i, j) => (i + j) % 3 !== 1;
  /* rooms over alleys: tunnels through the town (first, so no window opens into one) */
  sabat(26, 28.5, -8, -2); sabat(34.5, 37, 2.5, 8.5); sabat(28.5, 34.5, 19.5, 22);
  /* every other house is a real one, its door on the west (the street or
     an alley), its ladders up the east wall */
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length; j++){
    const [x0, x1] = XS[i], [z0, z1] = ZS[j];
    s++;
    const opt = {};
    if (s % 5 === 2) opt.wind = [x1 - 1.4, z1 - 1.4];
    if ((i + j) % 2 === 0){ hollowHouse(x0, x1, z0, z1, two(i, j) ? 2 : 1, 'W', opt); continue; }
    if (s % 3 === 1) opt.stair = ['W', z0 + 0.6];
    opt.door = j === ZS.length - 1 ? 'N' : 'S';
    house(x0, x1, z0, z1, two(i, j) ? 2 : 1, opt);
  }
  /* planks across the north-south alleys, roof to roof, wherever both
     houses are two storeys (the parapets are cut for them below) */
  for (let i = 0; i < XS.length - 1; i++) for (let j = 0; j < ZS.length; j += 2){
    if (!two(i, j) || !two(i + 1, j) || (i === 0 && j === 2)) continue;   // (i 0, j 2: a sabat is there)
    const zm = (ZS[j][0] + ZS[j][1]) / 2 + 1.5;
    plank(XS[i][1], XS[i + 1][0], zm - 0.6, zm + 0.6, T0 + 6.4);
  }
  /* (2026-12-03) more of the roofs joined up: planks across the
     east-west alleys wherever the houses either side are the same height,
     and across the north-south alleys between one-storey roofs too. With
     the ladders inside the real houses, most of the roofs are one route. */
  const busy = (x0, x1, z0, z1) => SABATS.some(q => x1 > q.x0 && x0 < q.x1 && z1 > q.z0 && z0 < q.z1);
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length - 1; j++){
    if (two(i, j) !== two(i, j + 1)) continue;
    const xm = (XS[i][0] + XS[i][1]) / 2 - 0.8;
    if (busy(xm - 0.6, xm + 0.6, ZS[j][1], ZS[j + 1][0])) continue;
    plank(xm - 0.6, xm + 0.6, ZS[j][1], ZS[j + 1][0], T0 + (two(i, j) ? 6.4 : 3.4));
  }
  for (let i = 0; i < XS.length - 1; i++) for (let j = 1; j < ZS.length; j += 2){
    if (two(i, j) !== two(i + 1, j)) continue;
    const zm = (ZS[j][0] + ZS[j][1]) / 2 + 1.0;
    if (busy(XS[i][1], XS[i + 1][0], zm - 0.6, zm + 0.6)) continue;
    plank(XS[i][1], XS[i + 1][0], zm - 0.6, zm + 0.6, T0 + (two(i, j) ? 6.4 : 3.4));
  }
  /* north of the square and west of the old town */
  hollowHouse(-16, -7.5, -31.4, -21, 2, 'S');
  house(-16, -7.5, -18.5, -12.5, 1, { door: 'N' });
  hollowHouse(0, 10, -31.4, -21, 2, 'S', { wind: [8.5, -29.5] });
  house(0, 10, -18.5, -12.5, 1, { stair: ['S', 0.5], door: 'N' });
  /* south of the square */
  hollowHouse(-12, -2, 18, 31.4, 2, 'N');
  house(2, 11, 18, 31.4, 2, { wind: [9.5, 29.5], door: 'N' });
  /* the clinic's street wall and the edge round the west plaza */
}
/* parapet gaps where the planks land: cut the parapets they cross */
{
  for (let i = out.length - 1; i >= 0; i--){
    const o = out[i]; if (o.note || !PLANKS.has(o)) continue;
    const ex = o.w > o.d ? 0.35 : 0, ez = o.w > o.d ? 0 : 0.35;              // reach past the plank's ends, onto both roofs
    const px0 = o.x - o.w / 2 - ex, px1 = o.x + o.w / 2 + ex, pz0 = o.z - o.d / 2 - ez, pz1 = o.z + o.d / 2 + ez;
    const ytop = o.y + o.h;
    for (let j = out.length - 1; j >= 0; j--){
      const q = out[j]; if (q.note || !PARAPETS.has(q) || Math.abs(q.y - ytop) > 0.01) continue;
      const x0 = q.x - q.w / 2, x1 = q.x + q.w / 2, z0 = q.z - q.d / 2, z1 = q.z + q.d / 2;
      if (x1 <= px0 || x0 >= px1 || z1 <= pz0 || z0 >= pz1) continue;
      out.splice(j, 1); if (j < i) i--;
      for (const s of rectsMinus(R(x0, x1, z0, z1), [R(px0, px1, pz0, pz1)])){ const n = ob(s.x0, s.x1, s.z0, s.z1, q.y, q.y + q.h, 'mud'); if (n) PARAPETS.add(n); }
    }
  }
}
/* the platform edge north of the clinic and west of the souk is open
   street; the rim's parapet guards it */

/* ---------------------------------------------------------------------
   THE PLAIN
   --------------------------------------------------------------------- */
note('THE LOWER TOWN, south of the mound');
const LT = { z0: 48, z1: 80 };
const ROAD_Z = 64;
/* A courtyard house: a compound wall 2.4 (climbable) round a yard and a
   one-storey block of rooms (3.4, its roof up a ladder from the yard) along
   the street. `street` is the side the street is on. The passage runs
   through the block from the street door to the yard; on a wide plot a
   real room opens off the yard on each side of it, with a window on the
   street (2026-12-03: they were solid, and the passage an empty 8m² box). */
const LOWER = [];
function courtHouse2(x0, x1, z0, z1, street, ladder){
  const t = 0.35, wh = 2.4, rh = 3.4, rb = Math.min(4.2, (z1 - z0) * 0.45);
  const N = street === 'N';
  const rz0 = N ? z0 : z1 - rb, rz1 = N ? z0 + rb : z1;          // the rooms block
  const yz0 = N ? rz1 : z0, yz1 = N ? z1 : rz0;                   // the yard
  const dc = [(x0 + x1) / 2 - 1.1, (x0 + x1) / 2 + 1.1];
  /* the compound: back wall and the yard's side walls. (2026-12-04, Jack:
     "the top of some house at the bottom town there is no roof, add them")
     The yard is roofed now: its walls run up to the rooms' roof line and one
     flat roof covers the whole plot, with a hatch where the ladder comes up.
     Two small windows in the back wall light it. */
  const yh = rh - 0.3, bF = N ? 'S' : 'N', bPlane = N ? z1 : z0;
  const bOps = [0.3, 0.7].map(f => { const m = x0 + (x1 - x0) * f; return R(m - 0.4, m + 0.4, 1.5, 2.3); });
  for (const r of rectsMinus(R(x0, x1, 0, yh), bOps)) ob(r.x0, r.x1, N ? z1 - t : z0, N ? z1 : z0 + t, r.z0, r.z1, 'mud');
  for (const o of bOps){ fac('lintel', bF, bPlane, o.x0, o.x1, o.z1, o.z1 + 0.14); fac('sill', bF, bPlane, o.x0, o.x1, o.z0, o.z0); }
  ob(x0, x0 + t, N ? yz0 : yz0 + t, N ? yz1 - t : yz1, 0, yh, 'mud'); ob(x1 - t, x1, N ? yz0 : yz0 + t, N ? yz1 - t : yz1, 0, yh, 'mud');
  {
    const hatch = ladder != null ? [R(ladder - 0.6, ladder + 0.6, N ? rz1 : rz0 - 1.2, N ? rz1 + 1.2 : rz0)] : [];
    for (const r of rectsMinus(R(x0, x1, yz0, yz1), hatch)) ob(r.x0, r.x1, r.z0, r.z1, yh, rh, 'mud');   // the yard's roof
    P.push({ kind: 'houselamp', x: r4((x0 + x1) / 2), z: r4((yz0 + yz1) / 2), y: yh, drop: 0.5 });
  }
  const wide = (x1 - x0) >= 10;
  const streetZ = N ? [rz0, rz0 + t] : [rz1 - t, rz1], yardZ = N ? [rz1 - t, rz1] : [rz0, rz0 + t];
  const sPlane = N ? rz0 : rz1, yPlane = N ? rz1 : rz0, sF = N ? 'N' : 'S', yF = N ? 'S' : 'N';
  if (!wide){
    /* a narrow plot: solid rooms either side of the passage, as before */
    ob(x0 + t, dc[0], rz0, rz1, 0, rh, 'mud'); ob(dc[1], x1 - t, rz0, rz1, 0, rh, 'mud');
    ob(dc[0], dc[1], rz0, rz1, 2.4, rh, 'mud');
    ob(x0, x0 + t, rz0, rz1, 0, rh, 'mud'); ob(x1 - t, x1, rz0, rz1, 0, rh, 'mud');
    fac('door', sF, sPlane, x0 + 0.6, x0 + 1.5, 0, 2.0, { c: 1 });
  } else {
    const rooms = [[x0 + t, dc[0] - t], [dc[1] + t, x1 - t]];
    /* street wall: the passage and a window to each room */
    const sOps = [R(dc[0], dc[1], 0, 2.4)], yOps = [R(dc[0], dc[1], 0, 2.4)], yDoor = [];
    for (const [a0, a1] of rooms){
      const m = (a0 + a1) / 2; sOps.push(R(m - 0.4, m + 0.4, 1.2, 2.1));
      let d = m; if (ladder != null && Math.abs(d - ladder) < 1.3) d = ladder < m ? Math.min(a1 - 0.7, ladder + 1.4) : Math.max(a0 + 0.7, ladder - 1.4);
      yOps.push(R(d - 0.5, d + 0.5, 0, 2.1)); yDoor.push(d);
    }
    for (const r of rectsMinus(R(x0, x1, 0, rh - 0.3), sOps)) ob(r.x0, r.x1, streetZ[0], streetZ[1], r.z0, r.z1, 'mud');
    for (const r of rectsMinus(R(x0 + t, x1 - t, 0, rh - 0.3), yOps)) ob(r.x0, r.x1, yardZ[0], yardZ[1], r.z0, r.z1, 'mud');
    const iz0 = N ? rz0 + t : rz0 + t, iz1 = N ? rz1 - t : rz1 - t;
    ob(x0, x0 + t, rz0 + (N ? t : 0), rz1 - (N ? 0 : t), 0, rh - 0.3, 'mud'); ob(x1 - t, x1, rz0 + (N ? t : 0), rz1 - (N ? 0 : t), 0, rh - 0.3, 'mud');
    /* the partitions either side of the passage */
    ob(dc[0] - t, dc[0], iz0, iz1, 0, rh - 0.3, 'mud'); ob(dc[1], dc[1] + t, iz0, iz1, 0, rh - 0.3, 'mud');
    ob(x0, x1, rz0, rz1, rh - 0.3, rh, 'mud');                            // the roof
    for (const o of sOps) fac('lintel', sF, sPlane, o.x0, o.x1, o.z1, o.z1 + 0.14);
    for (const o of sOps) if (o.z0 > 0.5) fac('sill', sF, sPlane, o.x0, o.x1, o.z0, o.z0);
    for (const o of yOps) fac('lintel', yF, yPlane, o.x0, o.x1, o.z1, o.z1 + 0.14);
    /* each room: a mattress along the end wall, a low table on a rug,
       water jars in the corner by the yard, a bulb */
    rooms.forEach(([a0, a1], k) => {
      const endX = k === 0 ? a0 : a1, sgn = k === 0 ? 1 : -1;
      const sIn = N ? iz0 : iz1, zz = (c0, c1) => N ? [sIn + c0, sIn + c1] : [sIn - c1, sIn - c0];
      let [qa, qb] = zz(0.05, 1.95); ob(Math.min(endX, endX + sgn * 0.9), Math.max(endX, endX + sgn * 0.9), qa, qb, 0, 0.28, 'mattress');
      const m = (a0 + a1) / 2 + sgn * 0.4, zm = (iz0 + iz1) / 2;
      ob(m - 0.45, m + 0.45, zm - 0.3, zm + 0.3, 0, 0.4, 'lowtable');
      P.push({ kind: 'rug', x0: r4(m - 1.0), x1: r4(m + 1.0), z0: r4(zm - 0.8), z1: r4(zm + 0.8), y: 0.01, seed: Math.round(Math.abs(m * 11)) % 97 });
      const yIn = N ? iz1 : iz0, jz = N ? [yIn - 0.5, yIn] : [yIn, yIn + 0.5];
      /* in the corner by the partition, or the end wall if the yard door is there */
      let jx = k === 0 ? [dc[0] - t - 0.95, dc[0] - t - 0.05] : [dc[1] + t + 0.05, dc[1] + t + 0.95];
      if (yDoor[k] + 0.6 > jx[0] && yDoor[k] - 0.6 < jx[1]) jx = k === 0 ? [a0 + 0.05, a0 + 0.95] : [a1 - 0.95, a1 - 0.05];
      ob(jx[0], jx[1], jz[0], jz[1], 0, 0.8, 'jars');
      P.push({ kind: 'houselamp', x: r4((a0 + a1) / 2), z: r4(zm), y: rh - 0.3, drop: 0.6 });
    });
    /* the passage: a bench along one side, a lamp */
    ob(dc[0], dc[0] + 0.45, (rz0 + rz1) / 2 - 0.9, (rz0 + rz1) / 2 + 0.9, 0, 0.45, 'bench');
    P.push({ kind: 'houselamp', x: r4((dc[0] + dc[1]) / 2), z: r4((rz0 + rz1) / 2), y: rh - 0.3, drop: 0.4 });
  }
  fac('viga', sF, sPlane, x0, x1, rh - 0.55, rh - 0.55);
  LOWER.push({ x0, x1, face: sF, plane: sPlane });
  /* the yard: a water jar, a washing line between the walls, a crate */
  {
    const yi0 = yz0 + (N ? 0 : t), yi1 = yz1 - (N ? t : 0);
    const jx = ladder != null && ladder < (x0 + x1) / 2 ? x1 - t - 0.6 : x0 + t + 0.6, jz = N ? yi1 - 0.6 : yi0 + 0.6;
    cb(jx, jz, 0.9, 0.9, 0, 0.8, 'jars');
    P.push({ kind: 'washline', x0: r4(x0 + t), x1: r4(x1 - t), z: r4((yi0 + yi1) / 2), y: 2.1, seed: Math.round(Math.abs(x0 * 5)) % 50 });
  }
  if (ladder != null){
    const lz = N ? rz1 + 0.55 : rz0 - 0.55;
    P.push({ kind: 'ladder', x: ladder, z: lz, nx: 0, nz: N ? 1 : -1, y0: 0, y1: rh, ex: 0, ez: N ? -1.2 : 1.2 });
  }
}
const courtHouse = (x0, x1, z0, z1, door, ladder) => courtHouse2(x0, x1, z0, z1, 'N', ladder);
const courtHouseS = (x0, x1, z0, z1, ladder) => courtHouse2(x0, x1, z0, z1, 'S', ladder);
for (const [x0, x1, lad] of [[-42, -30, -32], [-27, -15, -17], [-12, 1, -2], [20, 31, 22], [34, 45, 43], [47, 53, 49]]) courtHouseS(x0, x1, 49.5, 60.5, lad);
for (const [x0, x1, lad] of [[-42, -31, -40], [-28, -16, -26], [-13, -1, -3], [2, 13, 11], [16, 28, 18], [31, 43, 41], [46, 53, 48]]) courtHouse(x0, x1, 67.5, 79, null, lad);
/* the small square, where the cart stair comes down: the transformer hut
   and fuse 3 */
cb(9, 52.5, 3.0, 2.5, 0, 2.6, 'transformerhut');
P.push({ kind: 'polelines', pts: [[9, 52.5], [9, 46], [25, 46], [52, 46], [58, 30]] });
/* a generator humming in a side yard, satellite dishes and roof tanks */
cb(-21, 76, 1.1, 2.4, 0, 1.45, 'gen');
for (const [x, z] of [[-36, 69.6], [-24, 58.4], [24, 69.6], [42, 58.4]]) cb(x, z, 1.2, 1.2, 3.4, 1.1, 'rooftank');
GROUND.push({ k: 'road', x0: -46, z0: ROAD_Z, x1: 58, z1: ROAD_Z, w: 6 });

note('THE ROAD IN, THE TRUCK DEPOT, THE CHECKPOINT');
GROUND.push({ k: 'road', x0: 58, z0: 9, x1: 147, z1: 9, w: 7 });
GROUND.push({ k: 'road', x0: 58, z0: 5.5, x1: 58, z1: 67, w: 7 });
/* the depot: a walled yard, gate west onto the road */
{
  const D = R(66, 96, 30, 62), wt = 0.4, wh = 3.0;
  ob(D.x0, D.x1, D.z0, D.z0 + wt, 0, wh, 'blockwall'); ob(D.x0, D.x1, D.z1 - wt, D.z1, 0, wh, 'blockwall');
  ob(D.x1 - wt, D.x1, D.z0 + wt, D.z1 - wt, 0, wh, 'blockwall');
  ob(D.x0, D.x0 + wt, D.z0 + wt, 40, 0, wh, 'blockwall'); ob(D.x0, D.x0 + wt, 48, D.z1 - wt, 0, wh, 'blockwall');   // the gate, z 40..48
  /* trucks, containers, fuel tanks, tyres, drums; the repair shed */
  cb(73, 35, 2.6, 7.5, 0, 3.1, 'truck'); cb(78, 35, 2.6, 7.5, 0, 3.1, 'truck');
  cb(90, 36, 2.44, 6.06, 0, 2.6, 'container'); cb(90, 43, 2.44, 6.06, 0, 2.6, 'container'); cb(90, 43, 2.44, 6.06, 2.6, 2.6, 'container');
  cb(73, 57, 6.5, 2.6, 0, 2.6, 'fueltank'); cb(73, 53.5, 6.5, 2.6, 0, 2.6, 'fueltank');
  for (const [x, z] of [[82, 56], [83.3, 57.8], [80.6, 58.2]]) cb(x, z, 1.1, 1.1, 0, 1.2, 'tyres');
  cb(84, 46, 1.22, 1.22, 0, 1.08, 'drums4'); cb(85.5, 47.4, 0.6, 0.6, 0, 0.92, 'drum');
  /* the repair shed: open front, a pit painted in its floor */
  const SH = R(84, 95.6, 49, 61.6), sh = 5.0;
  ob(SH.x0, SH.x1, SH.z1 - 0.3, SH.z1, 0, sh, 'blockwall'); ob(SH.x1 - 0.3, SH.x1, SH.z0 + 0.3, SH.z1 - 0.3, 0, sh, 'blockwall');
  ob(SH.x0, SH.x1, SH.z0, SH.z0 + 0.3, 0, sh, 'blockwall');
  ob(SH.x0, SH.x1, SH.z0, SH.z1, sh, sh + 0.25, 'tinroof');
  cb(88.5, 55.3, 2.6, 7.5, 0, 3.1, 'truck');
  PAINT.push({ k: 'hatch', x: 92.4, z: 55.3, w: 1.4, d: 6.0 });
  P.push({ kind: 'ceilinglights', x0: SH.x0 + 0.3, x1: SH.x1 - 0.3, z0: SH.z0 + 0.3, z1: SH.z1 - 0.3, levels: [sh - 0.02], holes: [], extra: [] });
}
/* the checkpoint on the road in: staggered T-walls, sandbags, a boom gate,
   the guard hut and the militia's barracks, a pickup with a mounted gun.
   The win zone is the road just past it, toward the east edge.
   (2026-12-03: the hut was a plain block; the T-walls were slabs. A T-wall
   is a wide foot and a thin wall, so it is two boxes: what you see stops you.) */
const twall = (x, z, w, d) => {
  const thinX = w < d, t = 0.36;
  cb(x, z, w, d, 0, 0.5, 'twallbase');
  if (thinX) cb(x, z, t, d, 0.5, 3.1, 'twall'); else cb(x, z, w, t, 0.5, 3.1, 'twall');
};
/* a box placed only where nothing already stands (prints what it hit) */
const place = (mat, x, z, w, d, y0, h, extra) => {
  const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2;
  const hit = out.find(o => !o.note && Math.abs(o.x - x) < (o.w + w) / 2 - 1e-3 && Math.abs(o.z - z) < (o.d + d) / 2 - 1e-3 && (o.y || 0) < y0 + h - 1e-3 && (o.y || 0) + o.h > y0 + 1e-3);
  if (hit){ console.log('  refused', mat, x, z, '- hits', hit.mat, hit.x, hit.z); return null; }
  return ob(X0, X1, Z0, Z1, y0, y0 + h, mat, extra);
};
/* a small hollow building on the plain: walls, openings [face, a0, a1, y0, y1], a roof */
function plainHut(B, h, t, wallMat, roofMat, ops){
  const span = { N: [B.x0, B.x1], S: [B.x0, B.x1], W: [B.z0 + t, B.z1 - t], E: [B.z0 + t, B.z1 - t] };
  const thick = { N: [B.z0, B.z0 + t], S: [B.z1 - t, B.z1], W: [B.x0, B.x0 + t], E: [B.x1 - t, B.x1] };
  const pl = { N: B.z0, S: B.z1, W: B.x0, E: B.x1 };
  for (const f of ['N', 'S', 'W', 'E']){
    const my = ops.filter(o => o[0] === f).map(o => R(o[1], o[2], o[3], o[4])), [c0, c1] = thick[f];
    for (const r of rectsMinus(R(span[f][0], span[f][1], 0, h), my))
      if (f === 'N' || f === 'S') ob(r.x0, r.x1, c0, c1, r.z0, r.z1, wallMat); else ob(c0, c1, r.x0, r.x1, r.z0, r.z1, wallMat);
    for (const o of my) fac('lintel', f, pl[f], o.x0, o.x1, o.z1, o.z1 + 0.12);
    for (const o of my) if (o.z0 > 0.5) fac('sill', f, pl[f], o.x0, o.x1, o.z0, o.z0);
  }
  ob(B.x0 - 0.15, B.x1 + 0.15, B.z0 - 0.15, B.z1 + 0.15, h, h + 0.18, roofMat);
}
{
  twall(100, 3.2, 1.2, 4.0); twall(100, 14.8, 1.2, 4.0);
  twall(108, 6.6, 1.2, 4.0); twall(108, 11.4, 1.2, 2.0);
  twall(116, 3.6, 1.2, 4.0); twall(116, 14.4, 1.2, 4.0);
  for (const [x, z, w, d] of [[104, 1.5, 4, 0.9], [104, 16.5, 4, 0.9], [112, 1.8, 3, 0.9], [112, 16.2, 3, 0.9]]) cb(x, z, w, d, 0, 1.1, 'sandbags');
  /* the guard hut: a block-built box with a window on the road, a desk and a radio */
  plainHut(R(102.2, 104.8, 17.1, 19.7), 2.6, 0.2, 'blockwall', 'tinroof', [['N', 102.6, 103.6, 0, 2.1], ['N', 103.9, 104.5, 1.0, 1.9], ['E', 17.6, 19.2, 1.0, 1.9], ['W', 17.6, 19.2, 1.0, 1.9]]);
  cb(103.8, 18.9, 1.2, 0.6, 0, 0.75, 'desk'); cb(102.85, 18.9, 0.5, 0.5, 0, 0.95, 'chair');
  P.push({ kind: 'radio', x: 104.1, z: 18.95, y: 0.75 });
  P.push({ kind: 'houselamp', x: 103.5, z: 18.4, y: 2.6, drop: 0.35 });
  /* the barracks: a rendered block east of the hut, bunks and lockers
     inside, a sandbagged post on its roof up a ladder on the west wall */
  const BK = R(117, 127, 19, 24.6), bh = 3.0;
  plainHut(BK, bh, 0.25, 'blockwall', 'blockwall', [['N', 118.6, 119.8, 0, 2.2], ['N', 121.6, 122.6, 1.1, 2.0], ['N', 124.6, 125.6, 1.1, 2.0],
                                                ['E', 20.8, 21.8, 1.1, 2.0], ['S', 120.4, 121.4, 1.1, 2.0], ['S', 124, 125, 1.1, 2.0]]);
  for (const q of rimRing(R(BK.x0 - 0.15, BK.x1 + 0.15, BK.z0 - 0.15, BK.z1 + 0.15), R(BK.x0 + 0.55, BK.x1 - 0.25, BK.z0 + 0.25, BK.z1 - 0.25)))
    for (const s2 of rectsMinus(q, [R(BK.x0 - 0.15, BK.x0 + 0.55, 21.2, 22.4)])) ob(s2.x0, s2.x1, s2.z0, s2.z1, bh + 0.18, bh + 1.1, 'sandbags');
  P.push({ kind: 'ladder', x: BK.x0 - 0.5, z: 21.8, nx: -1, nz: 0, y0: 0, y1: bh + 0.18, ex: 1.4, ez: 0 });
  for (const x of [118.3, 120.1]) cb(x, 23.35, 0.9, 1.9, 0, 0.6, 'bed');
  cb(126.1, 23.25, 0.9, 1.9, 0, 0.6, 'bed');
  for (let i = 0; i < 3; i++) cb(126.45, 20.0 + i * 0.5, 0.45, 0.45, 0, 1.8, 'locker');
  cb(122.5, 22.2, 1.6, 0.9, 0, 0.75, 'table');
  P.push({ kind: 'houselamp', x: 122, z: 21.8, y: bh, drop: 0.5 });
  P.push({ kind: 'flag', x: 126.6, z: 24.2, y: bh + 1.1, h: 3.2 });
  cb(110.5, 19.2, 2.0, 5.2, 0, 2.2, 'pickup', { ry: 1.5708, fw: 2.0, fd: 5.2 });
  /* the pickup turned across: its collision is the turned footprint */
  out[out.length - 1].w = 5.2; out[out.length - 1].d = 2.0;
  P.push({ kind: 'boomgate', x: 112, z: 5.6, len: 6.8, y: 1.0 });
  P.push({ kind: 'banners', pts: [[100, 3.2, 1.2, 4.0], [116, 14.4, 1.2, 4.0]] });
  /* (the extract moved to the drain under the qanat, 2026-12-03; the
     checkpoint keeps its cover) a container, jersey barriers, a sandbag
     nest, drums */
  place('container', 134, -7.5, 6.06, 2.44, 0, 2.6);
  for (const x of [125, 127.2, 129.4]) place('barrier', x, -1.5, 2.0, 0.62, 0, 0.82);
  for (const [x, z, w, d] of [[139.5, 19.0, 3.0, 0.9], [138.4, 21.0, 0.9, 3.1], [140.6, 21.0, 0.9, 3.1]]) place('sandbags', x, z, w, d, 0, 1.1);
  place('drums4', 131.5, 19.5, 1.22, 1.22, 0, 1.08); place('drum', 133, 20.4, 0.6, 0.6, 0, 0.92);
  place('palletload', 143.0, -2.0, 1.2, 1.0, 0, 1.35); place('pallets', 143.0, -0.6, 1.2, 1.0, 0, 0.86);
}
/* (2026-12-03) the open sand between the town and the checkpoint was
   half of the map with nothing to stand behind: a burnt-out truck, the
   ruined walls of old fields and pens, palm clumps round a dry well,
   pallets and drums dropped off the road. The north corners get the same. */
note('COVER ON THE OPEN SAND');
{
  place('wreck', 70, -6, 2.6, 7.5, 0, 2.6);
  place('car', 92.5, 23.5, 4.5, 1.85, 0, 1.45, { ry: 1.5708, fw: 1.85, fd: 4.5 });
  for (const [x0, x1, z0, z1, h] of [
    [78, 84, -16.6, -16, 1.3], [83.4, 84, -16, -11, 1.1], [64, 69, -0.3, 0.3, 1.2], [62, 68, -22.3, -21.7, 1.25], [90, 95, -22.3, -21.7, 1.1],
    [94.4, 95, -21.7, -17, 1.0], [56, 62, -44.3, -43.7, 1.3], [74, 80, -46, -45.4, 1.2], [86, 86.6, -34, -28, 1.15],
    [76, 81, 21.4, 22, 1.2], [-48, -42, -44.3, -43.7, 1.25], [-42.6, -42, -43.7, -39, 1.1], [-40, -35, -54.3, -53.7, 1.2]])
    place('ruinwall', (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, h);
  /* palm clumps, each round a dry well */
  for (const [cx, cz] of [[88, -4], [68, -41], [-45, -50]]){
    place('wellhead', cx, cz, 1.6, 1.6, 0, 0.9);
    let k = 0;
    for (const [dx, dz, ph] of [[-2.2, -1.4, 8.5], [2.0, -1.8, 10], [1.4, 2.2, 7.5], [-1.8, 2.0, 9]]){
      if (place('palmtrunk', cx + dx, cz + dz, 0.5, 0.5, 0, 4.0)) P.push({ kind: 'palm', x: cx + dx, z: cz + dz, y: 0, h: ph, seed: 300 + Math.round(cx) + k++ });
    }
  }
  place('pallets', 76, 1.6, 1.2, 1.0, 0, 0.86); place('palletload', 77.3, 1.6, 1.2, 1.0, 0, 1.35); place('palletload', 76.6, 2.7, 1.2, 1.0, 0, 1.35);
  place('drums4', 92, 16, 1.22, 1.22, 0, 1.08); place('drum', 93.4, 16.8, 0.6, 0.6, 0, 0.92);
  for (const x of [80.5, 82.7, 84.9]) place('barrier', x, 17, 2.0, 0.62, 0, 0.82);
  place('sacks', 71, -11, 1.2, 1.0, 0, 1.2); place('drums4', 73.2, -10.4, 1.22, 1.22, 0, 1.08);
  place('palletload', 60, -32, 1.2, 1.0, 0, 1.35); place('pallets', 61.4, -32, 1.2, 1.0, 0, 0.86);
  place('cart', -37, -47, 1.6, 3.2, 0, 1.3); place('sacks', -35, -45.5, 1.2, 1.0, 0, 1.2);
}

note('THE OASIS AND THE PALM GROVE, west of the mound');
/* (2026-11-30, Jack: "make it smaller") the grove is the strip between the
   mound and the west wall now, x -104..-52; the pool sits in its north half,
   clear of the qanat's mouth. */
const POOL = { x: -86, z: -36, rx: 14, rz: 10 };
GROUND.unshift({ k: 'sand', x0: -A, z0: -A, x1: A, z1: A });
{
  /* the pool: a stone rim with steps into it; the water is painted on the
     floor and drawn as a surface 0.3 over it */
  const N = 36;
  for (let i = 0; i < N; i++){
    const a = i / N * Math.PI * 2, x = POOL.x + Math.cos(a) * (POOL.rx + 0.4), z = POOL.z + Math.sin(a) * (POOL.rz + 0.4);
    if (i % 9 === 0) continue;                                            // four sets of steps down to the water
    cb(x, z, 1.3, 1.3, 0, 0.45, 'poolrim');
  }
  GROUND.push({ k: 'pool', x: POOL.x, z: POOL.z, rx: POOL.rx, rz: POOL.rz });
  P.push({ kind: 'water', x: POOL.x, z: POOL.z, rx: POOL.rx, rz: POOL.rz, y: 0.28 });
  P.push({ kind: 'reeds', x: POOL.x, z: POOL.z, rx: POOL.rx, rz: POOL.rz, seed: 5 });
  /* the irrigation channel, south out of the pool, and two branches */
  GROUND.push({ k: 'channel', x0: POOL.x, z0: POOL.z + POOL.rz, x1: POOL.x, z1: 50, w: 0.9 });
  GROUND.push({ k: 'channel', x0: -102, z0: 20, x1: -56, z1: 20, w: 0.7 });
  GROUND.push({ k: 'channel', x0: -102, z0: 42, x1: -56, z1: 42, w: 0.7 });
  GROUND.push({ k: 'grove', x0: -104, z0: -60, x1: -52, z1: 54 });
  /* the pump house, hollow, beside the channel */
  const PH = R(-83, -76, 26, 32), pd0 = -80.6, pd1 = -78.4;
  ob(PH.x0, PH.x1, PH.z0, PH.z0 + 0.35, 0, 3.0, 'mud'); ob(PH.x0, PH.x0 + 0.35, PH.z0 + 0.35, PH.z1, 0, 3.0, 'mud');
  ob(PH.x1 - 0.35, PH.x1, PH.z0 + 0.35, PH.z1, 0, 3.0, 'mud');
  ob(PH.x0 + 0.35, pd0, PH.z1 - 0.35, PH.z1, 0, 3.0, 'mud'); ob(pd1, PH.x1 - 0.35, PH.z1 - 0.35, PH.z1, 0, 3.0, 'mud');
  ob(pd0, pd1, PH.z1 - 0.35, PH.z1, 2.3, 3.0, 'mud');
  ob(PH.x0, PH.x1, PH.z0, PH.z1, 3.0, 3.25, 'tinroof');
  cb(-79.5, 28.6, 1.4, 2.2, 0, 1.2, 'dieselpump');
  /* garden walls between the plots */
  for (const [x0, x1, z0, z1] of [[-102, -92, 30, 30.5], [-74, -62, 34, 34.5], [-100, -90, -54, -53.5], [-66, -65.5, 6, 18],
                                  [-98, -97.5, -10, 6], [-58, -57.5, 27, 36], [-74, -64, 48, 48.5]])
    ob(x0, x1, z0, z1, 0, 1.15, 'mud');
  /* the palms: rows through the grove, kept off the pool, the walls, the
     pump house, the channels and the qanat */
  const clear = (x, z) => {
    if (((x - POOL.x) / (POOL.rx + 3)) ** 2 + ((z - POOL.z) / (POOL.rz + 3)) ** 2 < 1) return false;
    for (const o of out){ if (o.note) continue;
      if (Math.abs(o.x - x) < o.w / 2 + 1.4 && Math.abs(o.z - z) < o.d / 2 + 1.4 && (o.y || 0) < 3) return false; }
    if (Math.abs(x - POOL.x) < 1.6 && z > POOL.z) return false;          // the channel
    if (Math.abs(z - 20) < 1.4 || Math.abs(z - 42) < 1.4) return false;
    return true;
  };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let palms = 0;
  for (let x = -100; x <= -56; x += 6.5) for (let z = -56; z <= 51; z += 6.5){
    const px = x + (rnd() - 0.5) * 2.2, pz = z + (rnd() - 0.5) * 2.2;
    if (!clear(px, pz)) continue;
    cb(px, pz, 0.5, 0.5, 0, 4.0, 'palmtrunk');
    P.push({ kind: 'palm', x: r4(px), z: r4(pz), y: 0, h: 7 + rnd() * 4, seed: palms + 1 });
    palms++;
  }
}

note('ROCKS on the open sand inside (cover)');
/* Jack (2026-11-30): "the ruins can be there but it doesnt have to be in
   the map" - and then (2026-12-01): "completely exclude the ruins outside".
   Nothing stands out past the wall now: the ruins and the rocks that lay in
   the sand beyond it are gone. Only these rocks, inside, remain. */
{
  /* and a few rocks for cover on the open sand inside */
  for (const [x, z, s] of [[64, -30, 1.8], [84, -36, 2.0], [74, 18, 1.6], [123, -6, 1.4], [-70, 46, 1.4]])
    cb(x, z, s * 1.6, s * 1.2, 0, s, 'boulder');
}

/* ---------------------------------------------------------------------
   THE MARKET QUARTER, north of the mound (2026-11-30, Jack: "add a market
   above the main town"). Down the north stair from the old town and you
   are in it: a little plaza with the town well, then the market street
   running east-west with stalls down both sides under cloth, a caravanserai
   (a walled court with arcade rooms round it) to the west, a block of shops
   and a covered market hall to the east, and the old watchtower in the
   north-east corner. All at ground level; the flat roofs are reached by
   ladders, as in the old town.
   --------------------------------------------------------------------- */
note('THE MARKET QUARTER, north of the mound');
const MK = { z0: -86, street: [-58, -52] };
/* a flat-roofed block on the ground: walls of mud, a parapet, and (opt) a ladder */
function gblock(x0, x1, z0, z1, h, opt){
  opt = opt || {};
  ob(x0, x1, z0, z1, 0, h, opt.mat || 'mud');
  const gaps = [];
  if (opt.ladder){
    const [face, a] = opt.ladder;
    const L = { S: [a, z1 + 0.5, 0, 1, 0, -1.2], N: [a, z0 - 0.5, 0, -1, 0, 1.2], E: [x1 + 0.5, a, 1, 0, -1.2, 0], W: [x0 - 0.5, a, -1, 0, 1.2, 0] }[face];
    P.push({ kind: 'ladder', x: L[0], z: L[1], nx: L[2], nz: L[3], y0: 0, y1: h, ex: L[4], ez: L[5] });
    gaps.push(face === 'E' ? R(x1 - 0.3, x1, a - 0.6, a + 0.6) : face === 'W' ? R(x0, x0 + 0.3, a - 0.6, a + 0.6) : face === 'S' ? R(a - 0.6, a + 0.6, z1 - 0.3, z1) : R(a - 0.6, a + 0.6, z0, z0 + 0.3));
  }
  for (const q of rimRing(R(x0, x1, z0, z1), R(x0 + 0.3, x1 - 0.3, z0 + 0.3, z1 - 0.3)))
    for (const s2 of rectsMinus(q, gaps)) ob(s2.x0, s2.x1, s2.z0, s2.z1, h, h + 0.8, opt.mat || 'mud');
  if (opt.wind) cb(opt.wind[0], opt.wind[1], 1.4, 1.4, h, 3.0, 'windcatcher');
  DRESS.push([x0, x1, z0, z1, h, opt.door || 'S', 0]);
}
{
  /* the plaza at the foot of the north stair, and the town well */
  const Rw = 1.3, Nw = 9;
  for (let i = 0; i < Nw; i++){
    const t = Math.asin(Math.sqrt((i + 0.5) / Nw)), w = 2 * Rw * Math.cos(t), d = 2 * Rw * Math.sin(t);
    cb(-10, -46, w, d, 0, 0.85, i === 0 ? 'fountain' : 'hidden', i === 0 ? { r: Rw, n: Nw } : null);
  }
  P.push({ kind: 'wellframe', x: -10, z: -46, y: 0.85 });
  GROUND.push({ k: 'paving', x0: -14, z0: -52, x1: 8, z1: -40 });
  GROUND.push({ k: 'paving', x0: -34, z0: MK.street[0], x1: 46, z1: MK.street[1] });

  /* THE CARAVANSERAI: x -32..-8, z -84..-60. An outer wall 4.4 high, the
     gate on the street side (south) and one east; inside, arcade rooms along
     the north and west walls (their roof is the walk round the top, by a
     stair in the court), the court with its trough and the traders' stock. */
  const K = R(-32, -8, -84, -60), kh = 4.4, kt = 0.6;
  ob(K.x0, K.x1, K.z0, K.z0 + kt, 0, kh, 'mud');                                   // north wall
  ob(K.x0, -22, K.z1 - kt, K.z1, 0, kh, 'mud'); ob(-18, K.x1, K.z1 - kt, K.z1, 0, kh, 'mud');   // south wall, gate x -22..-18
  ob(-22, -18, K.z1 - kt, K.z1, 3.2, kh, 'mud');                                    // the gate's lintel
  ob(K.x0, K.x0 + kt, K.z0 + kt, K.z1 - kt, 0, kh, 'mud');                          // west wall
  ob(K.x1 - kt, K.x1, K.z0 + kt, -73, 0, kh, 'mud'); ob(K.x1 - kt, K.x1, -70, K.z1 - kt, 0, kh, 'mud');   // east wall, door z -73..-70
  ob(K.x1 - kt, K.x1, -73, -70, 2.6, kh, 'mud');
  /* the arcade rooms: solid blocks along the north and west sides, with
     arched openings drawn on (the rooms are the walls' depth: 4m) */
  ob(K.x0 + kt, K.x1 - kt, K.z0 + kt, K.z0 + 4.6, 0, kh, 'mud');                    // north range
  ob(K.x0 + kt, K.x0 + 4.6, K.z0 + 4.6, K.z1 - kt, 0, kh, 'mud');                   // west range
  P.push({ kind: 'arcade', x0: K.x0 + 4.6, x1: K.x1 - kt, z: K.z0 + 4.6, face: 'S', h: 3.2 });
  P.push({ kind: 'arcade', z0: K.z0 + 4.6, z1: K.z1 - kt, x: K.x0 + 4.6, face: 'E', h: 3.2 });
  /* a stair up onto the ranges' roof, along the north range's front */
  flight('x', -1, K.x1 - kt - 1.6, K.z0 + 4.6, K.z0 + 5.8, 0, 0, kh, 'mudstep');
  /* A SECOND FLOOR AND A ROOF (Jack, 2026-12-07: "this room should have a
     second flour and a roof"; chose a floor over the whole court, the court's
     stair up through a stairwell, a ladder through a roof hatch). The court is
     roofed at the top walk's height, so the walk and the new floor are one
     level (kh); a storey of walls with windows stands on the outer wall, and
     a flat roof with a parapet over all of it. */
  const CT = R(K.x0 + 4.6, K.x1 - kt, K.z0 + 4.6, K.z1 - kt);                       // the court
  const SW = R(K.x1 - kt - 1.6 - nRisers(kh) * GO, K.x1 - kt - 1.6, K.z0 + 4.6, K.z0 + 5.8);   // the stair's well
  for (const q of rectsMinus(CT, [SW])) ob(q.x0, q.x1, q.z0, q.z1, kh - 0.3, kh, 'mud');      // the new floor
  ob(SW.x0, SW.x1, SW.z1, SW.z1 + 0.06, kh, kh + 1.0, 'handrail');                 // rails round the well: its long side
  ob(SW.x1, SW.x1 + 0.06, SW.z0, SW.z1 + 0.06, kh, kh + 1.0, 'handrail');          // and its low end
  const s2 = 3.4, top2 = kh + s2;                                                    // the storey; its ceiling (7.8)
  /* the storey's outer walls, with windows: solid below the sill and above
     the head, piers between the openings (1.2m wide, every ~4m) */
  const sill = kh + 1.0, head = kh + 2.2;
  const wallRun = (horiz, c0, c1, f0, f1) => {                                        // a wall along x (horiz) or z
    const len = c1 - c0, nW = Math.max(1, Math.floor(len / 4)), gaps = [];
    for (let i = 0; i < nW; i++){ const m = c0 + (i + 0.5) * len / nW; gaps.push([m - 0.6, m + 0.6]); }
    const box = (a0, a1, y0, y1) => horiz ? ob(a0, a1, f0, f1, y0, y1, 'mud') : ob(f0, f1, a0, a1, y0, y1, 'mud');
    box(c0, c1, kh, sill); box(c0, c1, head, top2);
    let a = c0; for (const [g0, g1] of gaps){ box(a, g0, sill, head); a = g1; } box(a, c1, sill, head);
  };
  wallRun(true, K.x0, K.x1, K.z0, K.z0 + kt);                                       // north
  wallRun(true, K.x0, K.x1, K.z1 - kt, K.z1);                                       // south
  wallRun(false, K.z0 + kt, K.z1 - kt, K.x0, K.x0 + kt);                            // west
  wallRun(false, K.z0 + kt, K.z1 - kt, K.x1 - kt, K.x1);                            // east
  /* the roof: a slab over the lot, a hatch over the ladder, a parapet round it */
  const LP = { x: -18, z0: -72.6, z1: -72 };                                         // the pier the ladder stands on
  ob(LP.x - 0.6, LP.x + 0.6, LP.z0, LP.z1, kh, top2, 'mud');
  const HATCH = R(LP.x - 0.6, LP.x + 0.6, LP.z1, LP.z1 + 1.0);
  for (const q of rectsMinus(R(K.x0 + kt, K.x1 - kt, K.z0 + kt, K.z1 - kt), [HATCH])) ob(q.x0, q.x1, q.z0, q.z1, top2, top2 + 0.3, 'mud');
  ob(K.x0, K.x1, K.z0, K.z0 + kt, top2, top2 + 0.3, 'mud'); ob(K.x0, K.x1, K.z1 - kt, K.z1, top2, top2 + 0.3, 'mud');
  ob(K.x0, K.x0 + kt, K.z0 + kt, K.z1 - kt, top2, top2 + 0.3, 'mud'); ob(K.x1 - kt, K.x1, K.z0 + kt, K.z1 - kt, top2, top2 + 0.3, 'mud');
  for (const q of rimRing(R(K.x0, K.x1, K.z0, K.z1), R(K.x0 + 0.3, K.x1 - 0.3, K.z0 + 0.3, K.z1 - 0.3)))
    ob(q.x0, q.x1, q.z0, q.z1, top2 + 0.3, top2 + 1.1, 'mud');
  P.push({ kind: 'ladder', x: LP.x, z: LP.z1 + 0.5, nx: 0, nz: 1, y0: kh, y1: top2 + 0.3, ex: 0, ez: -1.2 });
  /* lights under both ceilings */
  P.push({ kind: 'ceilinglights', x0: CT.x0, x1: CT.x1, z0: CT.z0, z1: CT.z1, levels: [kh - 0.32], holes: [[SW.x0, SW.x1, SW.z0, SW.z1]], extra: [] });
  P.push({ kind: 'ceilinglights', x0: K.x0 + kt, x1: K.x1 - kt, z0: K.z0 + kt, z1: K.z1 - kt, levels: [top2 - 0.02], holes: [[HATCH.x0, HATCH.x1, HATCH.z0, HATCH.z1]], extra: [] });
  /* the upper floor: the traders' store - sacks, crates, a table */
  for (const [x, z] of [[-29.5, -81.5], [-28.2, -81.5], [-29.5, -63], [-11, -81.8], [-11, -62.6], [-12.3, -62.6]]) cb(x, z, 1.2, 1.0, kh, 1.2, 'sacks');
  for (const [x, z] of [[-24, -64], [-14, -66]]) cb(x, z, 1.2, 1.0, kh, 1.35, 'palletload');
  cb(-22, -76, 1.22, 1.22, kh, 1.08, 'drums4');
  /* the court: a trough, sacks and crates, a cart */
  cb(-20, -70, 4.0, 1.2, 0, 0.8, 'trough');
  for (const [x, z] of [[-24.5, -66], [-23.2, -66], [-14, -76.5], [-12.6, -76.5]]) cb(x, z, 1.2, 1.0, 0, 1.2, 'sacks');
  cb(-13.5, -64.5, 1.22, 1.22, 0, 1.08, 'drums4');
  cb(-16, -73, 1.6, 3.2, 0, 1.3, 'cart');
  GROUND.push({ k: 'paving', x0: K.x0 + 4.6, z0: K.z0 + 4.6, x1: K.x1 - kt, z1: K.z1 - kt });

  /* a block of shops between the caravanserai and the cross street, split
     by an alley; roofs up a ladder */
  gblock(-4, 6, -84, -76, 3.4, { ladder: ['S', -2.5], wind: [4.5, -82.5] });
  gblock(-4, 6, -73, -62, 3.4, { ladder: ['N', 4.5], door: 'W' });

  /* THE COVERED MARKET HALL: x 16..38, z -84..-62. Walls 5m, three
     openings (the street, the cross street, the north lane), rows of stalls
     inside under a roof you can stand on (a ladder up the outside). */
  const HL = R(16, 38, -84, -62), hh = 5.0, ht = 0.4;
  ob(HL.x0, HL.x1, HL.z0, HL.z0 + ht, 0, hh, 'mud');                                // north
  ob(HL.x0, 25, HL.z1 - ht, HL.z1, 0, hh, 'mud'); ob(29, HL.x1, HL.z1 - ht, HL.z1, 0, hh, 'mud');   // south, door x 25..29
  ob(25, 29, HL.z1 - ht, HL.z1, 3.0, hh, 'mud');
  ob(HL.x0, HL.x0 + ht, HL.z0 + ht, -75, 0, hh, 'mud'); ob(HL.x0, HL.x0 + ht, -71, HL.z1 - ht, 0, hh, 'mud');   // west, door z -75..-71
  ob(HL.x0, HL.x0 + ht, -75, -71, 3.0, hh, 'mud');
  ob(HL.x1 - ht, HL.x1, HL.z0 + ht, HL.z1 - ht, 0, hh, 'mud');                      // east
  for (const q of rectsMinus(R(HL.x0, HL.x1, HL.z0, HL.z1), [])) ob(q.x0, q.x1, q.z0, q.z1, hh, hh + 0.3, 'mud');   // the roof
  for (const q of rimRing(R(HL.x0, HL.x1, HL.z0, HL.z1), R(HL.x0 + 0.3, HL.x1 - 0.3, HL.z0 + 0.3, HL.z1 - 0.3)))
    for (const s2 of rectsMinus(q, [R(HL.x1 - 0.3, HL.x1, -66, -64.8)])) ob(s2.x0, s2.x1, s2.z0, s2.z1, hh + 0.3, hh + 1.1, 'mud');
  P.push({ kind: 'ladder', x: HL.x1 + 0.5, z: -65.4, nx: 1, nz: 0, y0: 0, y1: hh + 0.3, ex: -1.2, ez: 0 });
  /* inside: two long rows of stalls and the goods on them */
  for (let x = 19; x <= 35; x += 4){ cb(x, -78, 2.8, 1.0, 0, 1.0, 'stall'); cb(x, -69, 2.8, 1.0, 0, 1.0, 'stall'); }
  for (const [x, z] of [[18.6, -82.2], [36.2, -82.2], [36.2, -64.6]]) cb(x, z, 1.2, 1.0, 0, 1.2, 'sacks');
  P.push({ kind: 'ceilinglights', x0: HL.x0 + ht, x1: HL.x1 - ht, z0: HL.z0 + ht, z1: HL.z1 - ht, levels: [hh - 0.02], holes: [], extra: [] });
  GROUND.push({ k: 'paving', x0: HL.x0 + ht, z0: HL.z0 + ht, x1: HL.x1 - ht, z1: HL.z1 - ht });

  /* the old watchtower, in the north-east corner: hollow, a ladder inside
     to a platform at 8m behind a broken parapet */
  const W = R(40, 46, -84, -78), t = 0.6, h = 9;
  ob(W.x0, W.x1, W.z0, W.z0 + t, 0, h, 'ruin');
  ob(W.x0, W.x0 + t, W.z0 + t, W.z1, 0, h - 0.2, 'ruin');
  ob(W.x1 - t, W.x1, W.z0 + t, W.z1, 0, h - 0.6, 'ruin');
  ob(W.x0 + t, 42.2, W.z1 - t, W.z1, 0, h - 0.4, 'ruin'); ob(43.8, W.x1 - t, W.z1 - t, W.z1, 0, h - 0.4, 'ruin');
  ob(42.2, 43.8, W.z1 - t, W.z1, 2.3, h - 0.4, 'ruin');
  for (const q of rectsMinus(R(W.x0 + t, W.x1 - t, W.z0 + t, W.z1 - t), [R(W.x0 + t, 41.9, -81.8, -80.2)])) ob(q.x0, q.x1, q.z0, q.z1, 7.7, 8, 'plank');
  P.push({ kind: 'ladder', x: 41.1, z: -81, nx: 1, nz: 0, y0: 0, y1: 8, ex: 1.4, ez: 0 });

  /* the market street: stalls along both sides under cloth, carts and
     goods in between, the cross street left clear */
  let k = 0;
  for (let x = -31; x <= 43; x += 4.2){
    if (x > 6 && x < 15) continue;                                                // the cross street
    k++;
    cb(x, MK.street[0] + 0.6, 2.8, 1.0, 0, 1.0, 'stall');
    if (x < -14 || x > 15) cb(x + 1.4, MK.street[1] - 0.6, 2.8, 1.0, 0, 1.0, 'stall');   // not in front of the plaza
  }
  P.push({ kind: 'awnings', x0: -33, x1: 6, z0: MK.street[0] - 0.4, z1: MK.street[0] + 2.4, y: 3.4 });
  P.push({ kind: 'awnings', x0: 15, x1: 45, z0: MK.street[0] - 0.4, z1: MK.street[0] + 2.4, y: 3.4 });
  P.push({ kind: 'awnings', x0: 15, x1: 45, z0: MK.street[1] - 2.4, z1: MK.street[1] + 0.4, y: 3.4 });
  P.push({ kind: 'awnings', x0: -33, x1: -14, z0: MK.street[1] - 2.4, z1: MK.street[1] + 0.4, y: 3.4 });
  for (const [x, z, ry] of [[-26, -55, 0.2], [24, -55.2, -0.15], [40, -54.6, 0.1]]) cb(x, z, 1.6, 3.2, 0, 1.3, 'cart', { ry: 1.5708 + ry, fw: 1.6, fd: 3.2 });
  /* the turned carts: their collision is the turned footprint's box */
  for (const o of out) if (o.mat === 'cart' && o.ry){ const c = Math.abs(Math.cos(o.ry)), sn = Math.abs(Math.sin(o.ry)); const w = o.fw * c + o.fd * sn, d = o.fw * sn + o.fd * c; o.w = r4(w); o.d = r4(d); }

  /* south of the street, east of the plaza: two rows of shops facing it */
  gblock(16, 29, -50, -41, 3.4, { ladder: ['W', -45], door: 'N' });
  gblock(33, 45, -50, -41, 3.4, { wind: [43.5, -48.5], door: 'N' });
  /* and west of the plaza: a tent market, cloth on poles over sacks and crates */
  for (const [x, z] of [[-30, -46], [-22, -46], [-30, -42], [-22, -42]]){
    cb(x, z, 2.6, 1.0, 0, 1.0, 'stall'); cb(x + 3, z, 1.2, 1.0, 0, 1.2, 'sacks');
  }
  P.push({ kind: 'awnings', x0: -33, x1: -17, z0: -48, z1: -40, y: 3.2 });
}

/* the outsides of the solid houses, and every piece of dressing as a prop */
for (const d of DRESS) dressSolid(d[0], d[1], d[2], d[3], d[4], d[5], d[6]);
/* STAGE 3 DRESSING (2026-12-03): 哈姆克's 静息片 on the walls, boards over
   the souk's shops, the clinic's front */
note('STAGE 3 DRESSING: posters, shop boards, the clinic front');
{
  /* the lower town: a poster on every other street front */
  LOWER.forEach((L, i) => { if (i % 2) return; for (let a = L.x0 + 0.5; a < L.x1 - 1; a += 0.35) if (poster(L.face, L.plane, a, 1.0)) break; });
  /* the souk: a painted board over every shop door */
  for (const [x, face, plane, t] of [[-40, 'S', 19, 'shopcloth'], [-30, 'S', 19, 'shoptea'], [-18, 'S', 19, 'shopspice'], [-40, 'N', 25, 'shopbread'], [-20, 'N', 25, 'shoptools']])
    wallsign(t, face, plane, x - 0.7, x + 0.7, T0 + 2.45, T0 + 2.93, { board: 1 });
  /* the market's shops get boards too */
  for (const [x, face, plane, t] of [[22.5, 'N', -50, 'shopspice'], [39, 'N', -50, 'shopcloth'], [1, 'S', -76, 'shopbread']])
    wallsign(t, face, plane, x - 0.7, x + 0.7, 2.45, 2.93, { board: 1 });
  /* the clinic: a canopy over the front door, the waiting bench outside,
     its notice board and two posters flanking the door */
  P.push({ kind: 'canopy2', x0: -31.4, x1: -28.2, z0: -28.3, z1: -27.0, y: T0 + 2.9 });
  place('bench', -35, -27.3, 2.0, 0.5, T0, 0.45);
  poster('N', -27, -32.75, T0 + 1.1); poster('N', -27, -27.95, T0 + 1.1);
  if (onWall('E', -18, -25.6, -24.6, T0 + 0.9, T0 + 2.15)) wallsign('clinicboard', 'E', -18, -25.6, -24.6, T0 + 0.9, T0 + 2.15, { board: 1 });
  /* and in the souk lane and the plaza, on the courtyard wall and the chimney */
  poster('N', 31, -29.5, T0 + 1.0); poster('N', 31, -25.2, T0 + 1.0);
  console.log('  posters:', POSTERS);
}
/* check: the ground outside every real house's door is open and level */
for (const H of HOUSE) if (H.hollow){
  const dA = H.doorAt != null ? H.doorAt : (H.door === 'N' || H.door === 'S' ? (H.x0 + H.x1) / 2 : (H.z0 + H.z1) / 2);
  const [px, pz] = { N: [dA, H.z0 - 0.7], S: [dA, H.z1 + 0.7], W: [H.x0 - 0.7, dA], E: [H.x1 + 0.7, dA] }[H.door];
  const here = out.filter(o => !o.note && Math.abs(o.x - px) < o.w / 2 + 0.3 && Math.abs(o.z - pz) < o.d / 2 + 0.3);
  const block = here.filter(o => (o.y || 0) < T0 + 1.8 && (o.y || 0) + o.h > T0 + 0.36);
  const floor = here.filter(o => Math.abs((o.y || 0) + o.h - T0) < 0.05).length;
  if (block.length || !floor) console.log('  DOOR?', H.x0, H.z0, H.door, 'blocked by', block.map(o => o.mat + '@' + o.x + ',' + o.z + ' y' + (o.y || 0) + '+' + o.h).join(' '), floor ? '' : 'no floor at T0');
}
for (const f of FAC) P.push(f);

/* THE WEAPON STATIONS (2026-12-04, Jack's two screenshots; the Power
   Station has three, works.js SHOPS): the depot yard against its north
   wall, tucked into the line of the containers, and the caravanserai's
   court, south-east corner. Drawn by lighting.js (armss faces +z, armsn -z);
   in mission mode the shop opens only at one (MISSION.shops). A third (Jack:
   "one more here") up in the souk's back courtyard, the south-east corner
   by 哈姆克's clinic poster, on the town level (y TOWN). */
const SHOPS = [
  { x0: 87.3, x1: 88.7, z0: 30.4, z1: 31.3, mat: 'armss', name: 'THE DEPOT' },
  { x0: -10.0, x1: -8.6, z0: -61.5, z1: -60.6, mat: 'armsn', name: 'THE CARAVANSERAI' },
  { x0: -23.4, x1: -22.0, z0: 30.1, z1: 31.0, y: TOWN, mat: 'armsn', name: 'THE SOUK' },
];
for (const S of SHOPS) ob(S.x0, S.x1, S.z0, S.z1, S.y || 0, (S.y || 0) + 2.2, S.mat);

/* ---------------------------------------------------------------------
   THE MISSION'S PLACES (the game reads these in stage 2: the fuses, the
   lab door, the drive, the win zone)
   --------------------------------------------------------------------- */
const MISSION = {
  fuses: [
    { id: 1, x: -2.5, z: 0.5, y: TERR, face: 'N' },                     // the square's terrace, in the open between the fountain and the café tables (Jack, 2026-12-07: "move fuse 1 to here"; it was in the old town's alley north-east of the square)
    { id: 2, x: -9.3, z: -79.22, y: 0, face: 'S' },                     // the caravanserai's court, on the north range's front, straight across from its weapon station (Jack, 2026-12-07)
    { id: 3, x: 9, z: 51.07, y: 0, face: 'N' },                         // the transformer hut in the lower town
  ],
  door: { x0: CLSTAIR.x0, x1: CLSTAIR.x1, z: CLSTAIR.z0, y: TOWN },    // the lab door, the clinic courtyard
  take: { x: -24, z: -18, y: TOWN, vy: 1.0, name: 'THE CLINIC' },     // take the mission: a laptop on the consulting desk (2026-12-04)
  shops: SHOPS.map(S => ({ x: +((S.x0 + S.x1) / 2).toFixed(2), z: +(S.mat === 'armss' ? S.z1 + 0.75 : S.z0 - 0.75).toFixed(2), y: S.y || 0, ry: S.mat === 'armss' ? 0 : Math.PI, name: S.name })),
  vault: { x: 20, z0: 13, z1: 15.2, y: 0 },                            // the vault's steel door
  drive: { x: 26, z: 16.5, y: 1.05 },
  win: { x0: DRAIN.x0 - 0.75, x1: DRAIN.x1 + 0.75, z0: DRAIN.z0 - 0.75, z1: DRAIN.z1 + 0.75 },   // the drain shaft under the qanat
  /* (2026-12-04, PLAN-oasis-mission.md stage 1, Jack: "the entrance, and
     the lake behind" + the lower town) a spawn for each of up to three
     teams, two seats each, facing into the town. `at` is moved to the
     client's frame by hand below (shiftObj does not walk arrays). */
  spawns: [
    { name: 'THE ROAD GATE', ry: Math.PI / 2, at: [[128, 7.8], [128, 10.2]] },
    { name: 'THE LAKE', ry: -Math.PI / 2, at: [[-69, -37.2], [-69, -34.8]] },
    { name: 'THE LOWER TOWN', ry: 0, at: [[13.3, 50], [15.7, 50]] },
  ],
  /* (stage 1, Jack: lab loot, yes) loot in the lab, picked up with H and
     carried out for score; it drops where its carrier falls. 静息片 stock
     in the aisles of cold storage, 脑机 parts on the fabrication bench,
     test records on the beds of the ward's first three cells. */
  loot: [],
  /* (stage 2, Jack: the lockdown) the first team on the lower level shuts
     every way in and out, and 哈姆克 comes out of the vault into the
     cistern. `lower` is moved to the client's frame by hand below. */
  lower: [CH, ST, PP].map(r => ({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 })),
  cistern: { x0: CH.x0, x1: CH.x1, z0: CH.z0, z1: CH.z1, y1: CH_H },
  hamke: { x: CH.x1 - 1.6, z: 14.1 },                                   // on the walkway, in front of his vault door
};
for (let i = 0; i < 3; i++) MISSION.loot.push({ kind: 'pills', x: COLD.x0 + 4.3 + i * 3.6, z: COLD.z0 + 5.0, y: F1, name: '静息片 STOCK' });
for (let i = 0; i < 3; i++) MISSION.loot.push({ kind: 'parts', x: FAB.x0 + 2.3 + i * 1.2, z: FAB.z0 + 0.9, y: F1 + 0.95, name: '脑机 PARTS' });
for (let i = 0; i < 3; i++) MISSION.loot.push({ kind: 'records', x: WARD.x0 + 4 + i * 4, z: WARD.z0 + 2.0, y: F1 + 0.7, name: 'TEST RECORDS' });
for (const f of MISSION.fuses) cb(f.x, f.z, 0.6, 0.35, f.y, 1.4, 'fusebox', { fuse: f.id });
/* (stage 5) where 哈姆克 snipes from after 15:00: the minaret's balcony */
{ const mt = P.find(q => q.kind === 'minarettop'); MISSION.minaret = { x: mt.x, z: mt.z, y: mt.top, ring: mt.ring, half: mt.half }; }

/* ---------------------------------------------------------------------
   THE COLLAPSE (PLAN-oasis-mission.md stage 3, Jack: "at 15:00 the engine
   in the power plant explodes ... the lab and the ground over it crash
   down into rubble; everyone in it or on top of it dies; the lab and the
   drain can no longer be reached").
   - `lab` is the hole the lab fills (LABR): at the blast everything in it
     goes, at any height, the town over it included. The game cuts boxes
     that cross its edge (maps.js `collapseCut`), so half a house is left
     standing on the crater's lip.
   - `keep`: the square's terrace and the minaret stand (stage 4 puts
     哈姆克 up there), as an island on the heap: anything over it above the
     town's ground stays.
   - `tunnel`: the qanat caves in with the lab (it is only reached from the
     lab, so nobody is left in it alive).
   - The RUBBLE: 2m cells of fill from the floor, `cz: 2` (there only after
     the blast), heights quantised to 0.3 so most steps can be walked or
     hopped; the `rubble` prop draws the heap from the same heights.
     It falls from the lip (TOWN - 0.3) to about 7.6 in the middle, and
     banks up round the terrace to 11.5, one climb below its top.
   --------------------------------------------------------------------- */
{
  const CELL = 2, NX = Math.round((LABR.x1 - LABR.x0) / CELL), NZ = Math.round((LABR.z1 - LABR.z0) / CELL);
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x, z, w) => {                       // smooth value noise, wavelength w
    const u = x / w, v = z / w, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv - 0.5;
  };
  const smooth = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t));
  const heights = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++){
    const x = LABR.x0 + (i + 0.5) * CELL, z = LABR.z0 + (j + 0.5) * CELL;
    const d = Math.min(x - LABR.x0, LABR.x1 - x, z - LABR.z0, LABR.z1 - z);        // in from the lip
    const dt = Math.hypot(Math.max(TER.x0 - x, 0, x - TER.x1), Math.max(TER.z0 - z, 0, z - TER.z1));   // out from the terrace
    let h = TOWN - 0.3 - 2.7 * smooth(d / 14) + vnoise(x, z, 9) * 0.9;
    h = Math.max(h, TOWN + 0.9 - 3.4 * smooth(dt / 9));                         // the heap banked round the terrace
    if (dt === 0) h = TOWN;                                                     // under the terrace: solid to its foot
    h = Math.min(TOWN - 0.3, Math.round(h / 0.3) * 0.3);
    if (dt < 2.5 && dt > 0) h = Math.max(h, TOWN + 0.9);                        // the climb onto the island
    heights.push(+h.toFixed(2));
  }
  /* boxes: runs of equal height along x */
  for (let j = 0; j < NZ; j++){
    let i = 0;
    while (i < NX){
      const h = heights[j * NX + i]; let k = i + 1;
      while (k < NX && heights[j * NX + k] === h) k++;
      ob(LABR.x0 + i * CELL, LABR.x0 + k * CELL, LABR.z0 + j * CELL, LABR.z0 + (j + 1) * CELL, 0, h, 'rubblefill', { cz: 2 });
      i = k;
    }
  }
  P.push({ kind: 'rubble', cz: 2, x0: LABR.x0, z0: LABR.z0, x1: LABR.x1, z1: LABR.z1, cell: CELL, nx: NX, nz: NZ, h: heights,
           keep: { x0: TER.x0, x1: TER.x1, z0: TER.z0, z1: TER.z1 }, blast: { x: (PP.x0 + PP.x1) / 2, z: (PP.z0 + PP.z1) / 2 } });
  MISSION.collapse = {
    lab: { x0: LABR.x0, x1: LABR.x1, z0: LABR.z0, z1: LABR.z1 },
    keep: { x0: TER.x0, x1: TER.x1, z0: TER.z0, z1: TER.z1, y: TOWN },
    tunnel: BERM.rects.map(r => ({ x0: r[0], x1: r[1], z0: r[2], z1: r[3], y1: QH + 0.3 })).concat([{ x0: TIERR.x0, x1: ST.x0, z0: QZ[0], z1: QZ[1], y1: QH }]),   // and its run inside the mound
    blast: { x: (PP.x0 + PP.x1) / 2, z: (PP.z0 + PP.z1) / 2, y: 2 },        // the power plant's middle, among the gensets
  };
}

/* ---------------------------------------------------------------------
   THE OUTLINE (2026-11-30, Jack: "make it smaller, it doesnt have to be a
   square"; 2026-12-04, Jack: "make it the shape of a stadium, just the
   shape", sized to hold everything, the new ground as desert cover).
   The playable ground is a STADIUM: two straights joined by half circles,
   long axis east-west, the smallest one that holds every box with 1.8m to
   spare (centre x 13, z -4 here; radius 85, straights 100m; outside, about
   270 x 170m). The town's old stepped bands (BANDS) are kept only to tell
   the new ground from the old. A crumbling mud wall runs round it: 11m of
   collision like the site's own wall, drawn by the `stadium` prop as a
   broken 2.6-3.6m wall on the curve itself. Its collision is `hidden`
   boxes: the straights are one box each, the curves 1m strips (rows where
   the wall runs north-south, columns where it runs east-west), each with
   its inner face on the curve at the strip's middle, so the drawn wall and
   what stops you agree to within half a metre at the 45-degree points and
   much less elsewhere. Spawns and the range's targets are kept inside
   (`stadium`, maps.js mapInBounds); `bounds` is the same shape in 1m rows
   for the floor and the plans.
   --------------------------------------------------------------------- */
note('THE OUTLINE: a stadium, a mud wall round it');
const BANDS = [
  [-34, 46, -86, -60], [-104, 46, -60, -50], [-104, 100, -50, -12], [-104, 146, -12, 28],
  [-104, 100, 28, 54], [-52, 100, 54, 66], [-52, 62, 66, 90],
];
const SDM = { x: 13, z: -4, c: 50, r: 85, t: 1.2 };
const stD = (x, z) => Math.hypot(Math.max(0, Math.abs(x - SDM.x) - SDM.c), z - SDM.z);   // distance from the stadium's spine
const inBands = (x, z, m) => BANDS.some(b => x > b[0] - m && x < b[1] + m && z > b[2] - m && z < b[3] + m);

note('THE NEW GROUND: dunes, rocks, ruined walls, scrub, wrecks');
/* (2026-12-04, Jack chose "Desert cover") Everything between the old bands
   and the stadium wall. Seeded, so a regenerate gives the same ground. A
   piece goes down only clear of the wall (5m), of the old ground's edge
   (2m) and of every other box (3m), so nothing closes a way through. */
{
  let seed = 4021; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clearOf = (x, z, w, d, m) => !out.some(o => !o.note && Math.abs(o.x - x) < (o.w + w) / 2 + m && Math.abs(o.z - z) < (o.d + d) / 2 + m && (o.y || 0) < 3);
  const fits = (x, z, w, d) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]){ const px = x + sx * w / 2, pz = z + sz * d / 2;
      if (stD(px, pz) > SDM.r - 4 || inBands(px, pz, 2)) return false; }
    return clearOf(x, z, w, d, 3);
  };
  /* a dune: a low drift, walkable. Three tiers of 0.3 (under STEP_UP),
     each two crossed `hidden` boxes (marked `dune`, so the bake ignores
     them) inside the ellipse at that height; the `dune` prop draws the
     smooth mound over them, height H(1 - q), q the ellipse's own radius
     squared, never below a tier's top */
  const dune = (x, z, rx, rz) => {
    if (!fits(x, z, rx * 2, rz * 2)) return false;
    const H = 1.0;
    for (let k = 1; k <= 3; k++){
      const sc = Math.sqrt(1 - 0.3 * k / H);                              // every tier under the drawn mound: feet sink at most 0.3 into the sand, never stand on air
      ob(x - 0.92 * sc * rx, x + 0.92 * sc * rx, z - 0.4 * sc * rz, z + 0.4 * sc * rz, 0, 0.3 * k, 'hidden', { dune: 1 });
      ob(x - 0.4 * sc * rx, x + 0.4 * sc * rx, z - 0.92 * sc * rz, z + 0.92 * sc * rz, 0, 0.3 * k, 'hidden', { dune: 1 });
    }
    P.push({ kind: 'dune', x: r4(x), z: r4(z), rx: r4(rx), rz: r4(rz), h: H, seed: Math.round(rnd() * 999) });
    return true;
  };
  const scrub = (x, z) => P.push({ kind: 'scrub', x: r4(x), z: r4(z), s: r4(0.8 + rnd() * 0.7), seed: Math.round(rnd() * 999) });
  const count = { dune: 0, rocks: 0, ruin: 0, wreck: 0, scrub: 0, palms: 0 };
  /* two palm clumps round dry wells, one at each end */
  for (const [cx, cz] of [[-110, -14], [118, -40]]){
    if (!fits(cx, cz, 7, 7)) { console.log('  palm clump refused', cx, cz); continue; }
    ob(cx - 0.8, cx + 0.8, cz - 0.8, cz + 0.8, 0, 0.9, 'wellhead');
    let k = 0;
    for (const [dx, dz, ph] of [[-2.2, -1.4, 8.5], [2.0, -1.8, 10], [1.4, 2.2, 7.5], [-1.8, 2.0, 9]]){
      cb(cx + dx, cz + dz, 0.5, 0.5, 0, 4.0, 'palmtrunk'); P.push({ kind: 'palm', x: r4(cx + dx), z: r4(cz + dz), y: 0, h: ph, seed: 400 + Math.round(Math.abs(cx)) + k++ });
    }
    count.palms++;
  }
  const G0 = 6;
  for (let gx = SDM.x - SDM.c - SDM.r; gx <= SDM.x + SDM.c + SDM.r; gx += G0) for (let gz = SDM.z - SDM.r; gz <= SDM.z + SDM.r; gz += G0){
    const x = gx + (rnd() - 0.5) * 6, z = gz + (rnd() - 0.5) * 6, t = rnd();
    if (stD(x, z) > SDM.r - 6 || inBands(x, z, 3)) continue;
    if (t < 0.24){ if (dune(x, z, 3.5 + rnd() * 3, 2.5 + rnd() * 2)) count.dune++; }
    else if (t < 0.5){
      /* rocks: a big one and one or two smaller beside it */
      const sz = 1.4 + rnd() * 0.9;
      if (fits(x, z, sz * 1.6 + 3, sz * 1.2 + 3)){
        cb(x, z, sz * 1.6, sz * 1.2, 0, sz, 'boulder');
        const s2 = 0.8 + rnd() * 0.5; cb(x + sz * 0.8 + s2 * 0.9, z + (rnd() - 0.5) * 1.2, s2 * 1.6, s2 * 1.2, 0, s2, 'boulder');
        if (rnd() < 0.5){ const s3 = 0.6 + rnd() * 0.3; cb(x - sz * 0.8 - s3 * 0.9, z + (rnd() - 0.5), s3 * 1.6, s3 * 1.2, 0, s3, 'boulder'); }
        count.rocks++;
      }
    } else if (t < 0.74){
      /* a ruined corner of an old pen: two walls in an L, broken short */
      const L1 = 4 + rnd() * 3, L2 = 3 + rnd() * 2.5, th = 0.6, h = 1.1 + rnd() * 0.3, sx = rnd() < 0.5 ? 1 : -1, sz = rnd() < 0.5 ? 1 : -1;
      if (fits(x + sx * L1 / 2, z + sz * L2 / 2, L1 + 1, L2 + 1)){
        ob(Math.min(x, x + sx * L1), Math.max(x, x + sx * L1), sz > 0 ? z : z - th, sz > 0 ? z + th : z, 0, h, 'ruinwall');
        const zz0 = sz > 0 ? z + th : z - L2, zz1 = sz > 0 ? z + L2 : z - th;
        ob(sx > 0 ? x : x - th, sx > 0 ? x + th : x, Math.min(zz0, zz1), Math.max(zz0, zz1), 0, h - 0.15, 'ruinwall');
        count.ruin++;
      }
    } else if (t < 0.84){
      /* a burnt-out truck or a car left in the sand */
      if (rnd() < 0.5){ if (fits(x, z, 2.6, 7.5)){ ob(x - 1.3, x + 1.3, z - 3.75, z + 3.75, 0, 2.6, 'wreck'); count.wreck++; } }
      else if (fits(x, z, 4.5, 1.85)){ ob(x - 2.25, x + 2.25, z - 0.925, z + 0.925, 0, 1.45, 'car', { ry: 1.5708, fw: 1.85, fd: 4.5 }); count.wreck++; }
    }
    /* scrub everywhere on the new ground, round whatever stands there */
    for (let k = 0, n = Math.floor(rnd() * 2.2); k < n; k++){
      const sx = x + (rnd() - 0.5) * 9, sz = z + (rnd() - 0.5) * 9;
      if (stD(sx, sz) < SDM.r - 2 && !inBands(sx, sz, 1) && clearOf(sx, sz, 0.4, 0.4, 0.3)){ scrub(sx, sz); count.scrub++; }
    }
  }
  console.log('  new ground:', JSON.stringify(count));
}

/* the wall: hidden collision, drawn by the `stadium` prop */
{
  const { x: X, z: Z, c, r, t } = SDM, H = 11, wall = [];
  const put = (x0, x1, z0, z1) => { wall.push({ x0, x1, z0, z1 }); ob(r4(x0), r4(x1), r4(z0), r4(z1), 0, H, 'hidden'); };
  put(X - c, X + c, Z - r - t, Z - r);                    // the north straight
  put(X - c, X + c, Z + r, Z + r + t);                    // the south straight
  const lim = r * Math.sin(Math.PI * 47 / 180);           // rows to 47 degrees, columns from 43: they overlap at the joint
  for (const sgn of [1, -1]){
    const ex = X + sgn * c;
    /* rows: the wall running north-south */
    for (let za = -Math.ceil(lim); za < Math.ceil(lim); za++){
      const zb = za + 1, zm = za + 0.5, zn = Math.min(Math.abs(za), Math.abs(zb));
      const xin = Math.sqrt(r * r - zm * zm), xout = Math.sqrt((r + t) * (r + t) - zn * zn);
      if (sgn > 0) put(ex + xin, ex + xout, Z + za, Z + zb); else put(ex - xout, ex - xin, Z + za, Z + zb);
    }
    /* columns: the wall running east-west, north and south of the spine */
    const cl = r * Math.cos(Math.PI * 43 / 180);
    for (let xa = 0; xa < Math.ceil(cl); xa++){
      const xb = xa + 1, xm = xa + 0.5;
      const zin = Math.sqrt(r * r - xm * xm), zout = Math.sqrt((r + t) * (r + t) - xa * xa);
      const X0 = sgn > 0 ? ex + xa : ex - xb, X1 = sgn > 0 ? ex + xb : ex - xa;
      put(X0, X1, Z - zout, Z - zin); put(X0, X1, Z + zin, Z + zout);
    }
  }
  P.push({ kind: 'stadium', x: X, z: Z, c, r, t, seed: 7 });
  /* nothing may stand in the wall: drop anything that would */
  for (let i = out.length - 1; i >= 0; i--){
    const o = out[i]; if (o.note || o.mat === 'hidden') continue;
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
    if (wall.some(q => x1 > q.x0 && x0 < q.x1 && z1 > q.z0 && z0 < q.z1)) { console.log('  in the wall, dropped:', o.mat, o.x, o.z); out.splice(i, 1); }
  }
  console.log('  stadium wall:', wall.length, 'boxes');
}

/* ---------------------------------------------------------------------
   THE ROAD GATE (PLAN-oasis-mission.md stage 5, Jack: "take his key to
   open the road gate (the entrance) and escape through it"). Where the
   road meets the wall on the east curve: two mud towers either side, a
   lintel over, two timber leaves (drawn by mission.js, which swings them
   open). The wall's own 1m strips stay as the shut gate behind a hidden
   box on the leaves' line; nobody walks through it: a team with 哈姆克's
   key (or its allies) is taken out in `road`, in front of the leaves.
   The `stadium` prop leaves its wall out between the towers (`gate`).
   --------------------------------------------------------------------- */
note('THE ROAD GATE');
{
  const { x: X, z: Z, c, r, t } = SDM, ex = X + c, G0 = 5, G1 = 13, TW = 1.8, TH = 6.2;
  const xin = z => ex + Math.sqrt(r * r - (z - Z) * (z - Z));
  const DXP = r4(Math.min(xin(G0), xin(G1)) - 0.25);                        // the leaves' line, in front of every strip
  const XO = r4(xin(G0 - TW) + t + 0.5);                                    // the towers' backs, past the wall's outer face
  ob(DXP, XO - 0.5, G0, G1, 0, 11, 'hidden');                               // the shut gate
  ob(DXP - 0.7, XO, G0 - TW, G0, 0, TH, 'mud');                             // the north tower
  ob(DXP - 0.7, XO, G1, G1 + TW, 0, TH, 'mud');                             // the south tower
  ob(DXP - 0.35, DXP + 0.9, G0, G1, 4.7, 5.6, 'mud');                       // the lintel
  P.find(q => q.kind === 'stadium').gate = { z0: G0 - TW, z1: G1 + TW };
  P.push({ kind: 'roadgate', x: DXP, x1: XO, z0: G0, z1: G1, tw: TW, th: TH, y: 4.7 });
  MISSION.road = { x0: r4(DXP - 5), x1: DXP, z0: G0, z1: G1, door: { x: DXP, z0: G0, z1: G1, h: 4.7 } };
}

/* ---------------------------------------------------------------------
   THE SHIFT. The outline is not centred on 0 (it runs x -104..146), and the
   arena is a square about 0, so everything moves by (DX, DZ) to centre it
   and the arena shrinks to fit: 128 rather than 150.
   --------------------------------------------------------------------- */
const DX = -21, DZ = -2, AREN = 146;   // 146: the stadium runs x -144..128 here
const shiftObj = (o) => {
  if (Array.isArray(o)) return o;
  for (const k of Object.keys(o)){
    const v = o[k];
    if (typeof v === 'number'){ if (k === 'x' || k === 'x0' || k === 'x1') o[k] = r4(v + DX); else if (k === 'z' || k === 'z0' || k === 'z1' || k === 'za' || k === 'zb') o[k] = r4(v + DZ); }   // za/zb: the lab stair's stringers (left 2m off their treads until 2026-12-04)
    else if (k === 'holes' && Array.isArray(v)) v.forEach(h => { h[0] = r4(h[0] + DX); h[1] = r4(h[1] + DX); h[2] = r4(h[2] + DZ); h[3] = r4(h[3] + DZ); });
    else if (k === 'pts' && Array.isArray(v)) v.forEach(q => { if (Array.isArray(q)){ q[0] = r4(q[0] + DX); q[1] = r4(q[1] + DZ); } });
    else if (k === 'path' && Array.isArray(v)) v.forEach(q => { q[0] = r4(q[0] + DX); q[2] = r4(q[2] + DZ); });
    else if (v && typeof v === 'object') shiftObj(v);
  }
  return o;
};
for (const o of out) if (!o.note) shiftObj(o);
P.forEach(shiftObj); for (const q of P) if (q.kind === 'berm'){ q.rects = q.rects.map(r => [r4(r[0] + DX), r4(r[1] + DX), r4(r[2] + DZ), r4(r[3] + DZ)]); q.east = r4(q.east + DX); } GROUND.forEach(shiftObj); PAINT.forEach(shiftObj); MISSION.fuses.forEach(shiftObj); MISSION.shops.forEach(shiftObj); MISSION.loot.forEach(shiftObj); shiftObj(MISSION);
for (const S of MISSION.spawns) S.at = S.at.map(a => [r4(a[0] + DX), r4(a[1] + DZ)]);
MISSION.collapse.tunnel.forEach(shiftObj);   // the collapse's qanat runs, the same way
MISSION.lower.forEach(shiftObj);   // shiftObj does not walk into arrays of objects: the fuses were left in the generator's frame, 21m off their boxes
/* the sand covers the arena, not the old square */
GROUND[0] = { k: 'sand', x0: -AREN, z0: -AREN, x1: AREN, z1: AREN };
/* the stadium in the client's frame, and the same shape in 1m rows for the
   floor and the plans */
const STADIUM = { x: SDM.x + DX, z: SDM.z + DZ, c: SDM.c, r: SDM.r };
const BOUNDS = [];
for (let za = -SDM.r; za < SDM.r; za++){
  const zn = Math.max(Math.abs(za), Math.abs(za + 1)), hw = SDM.c + Math.sqrt(Math.max(0, SDM.r * SDM.r - zn * zn));
  BOUNDS.push([r4(STADIUM.x - hw), r4(STADIUM.x + hw), STADIUM.z + za, STADIUM.z + za + 1]);
}
const RESUPPLY = { x: 12 + DX, z: 56 + DZ }, SPAWN = { x: 14.5 + DX, z: 50 + DZ };
/* the map's layers (2026-12-04, Jack: "when i am underground the map should
   show me that level only"): the lab is under the mound's platform, on two
   levels; hud.js planLevel / planShow read this */
const LAYERS = { area: [PLAT.x0 + DX, PLAT.x1 + DX, PLAT.z0 + DZ, PLAT.z1 + DZ], top: TOWN,
                 levels: [{ y: 0, name: 'LAB · LOWER LEVEL' }, { y: F1, name: 'LAB · UPPER LEVEL' }] };

/* ---------------------------------------------------------------------
   WRITE IT
   --------------------------------------------------------------------- */
/* Merge boxes stacked one on another with the same footprint and the same
   material (the mound's bands make a lot of them): fewer boxes, and no
   hidden faces between them for the bake to light. */
{
  let merged = 0, again = true;
  while (again){
    again = false;
    const byFoot = new Map();
    out.forEach((o, i) => { if (o.note || o.ry) return; const k = [o.x, o.z, o.w, o.d, o.mat].join('|'); if (!byFoot.has(k)) byFoot.set(k, []); byFoot.get(k).push(i); });
    const dead = new Set();
    for (const ids of byFoot.values()){
      if (ids.length < 2) continue;
      ids.sort((a, b) => (out[a].y || 0) - (out[b].y || 0));
      for (let n = 0; n < ids.length - 1; n++){
        const A = out[ids[n]], B = out[ids[n + 1]];
        if (dead.has(ids[n]) || Object.keys(A).length !== Object.keys(B).length) continue;
        if (Math.abs((A.y || 0) + A.h - (B.y || 0)) < 1e-4){
          B.h = r4(B.h + A.h); if (A.y) B.y = A.y; else delete B.y; dead.add(ids[n]); merged++; again = true;
        }
      }
    }
    for (let i = out.length - 1; i >= 0; i--) if (dead.has(i)) out.splice(i, 1);
  }
  console.log('merged', merged, 'stacked boxes');
}
const fmt = (v) => typeof v === 'string' ? `'${v}'` : String(v);
const lines = out.map(o => o.note ? `      // ${o.note}` :
  '      { ' + Object.keys(o).map(k => `${k}: ${fmt(o[k])}`).join(', ') + ' },');
const js = (v) => JSON.stringify(v).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'");
const body = `  /* OASIS TOWN (绿洲镇) — 哈姆克's lab under an old desert town.
     GENERATED by scratchpad/oasis.js from Jack's own map: edit that and run
     it, never this. The plain is 0; the lab's lower level stands on it inside
     the mound, the upper level is at ${F1}, the town on top at ${TOWN}. */
  oasis: {
    id: 'oasis', climbMax: 4.25,   // climb walls and roofs up to 4m, and over a roof's parapet (4.1m), here (Jack, 2026-12-07)
    name: 'OASIS TOWN',
    blurb: "A desert town on its mound, and 哈姆克's lab inside it.",
    arena: ${AREN},
    wallH: 11,
    sky: true,
    skyY: 52,
    roofY: 80,
    gain: 1.0,
    look: 'desert',
    lamps: { spacing: 30, reach: 5, w: 30, d: 30, show: false,
             rgb: [0.86, 0.90, 1.00], refl: [1.6, 1.8, 2.2] },
    resupply: ${js(RESUPPLY)},
    /* the playable ground: a stadium (spine x +- c at z, radius r); spawns
       and the range's targets stay inside it (mapInBounds, maps.js).
       \`bounds\` is the same shape in 1m rows, for the floor and the plans */
    stadium: ${js(STADIUM)},
    layers: ${js(LAYERS)},
    bounds: ${js(BOUNDS)},
    spawn: ${js(SPAWN)},
    mission: ${js(MISSION)},
    boxes: [
${lines.join('\n')}
    ],
    props: [
${P.map(p => '      ' + js(p) + ',').join('\n')}
    ],
    paint: [
${PAINT.map(p => '      ' + js(p) + ',').join('\n')}
    ],
    ground: [
${GROUND.map(p => '      ' + js(p) + ',').join('\n')}
    ],
    signs: [],
  },

`;
let src = fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const w = src.indexOf('  /* THE WORKS');
if (w < 0){ console.error('maps.js: cannot find THE WORKS'); process.exit(1); }
const a = src.indexOf('  /* OASIS TOWN');
const start = a >= 0 && a < w ? a : w;
fs.writeFileSync(path, src.slice(0, start) + body + src.slice(w));
console.log('oasis built:', out.filter(o => !o.note).length, 'boxes,', P.length, 'props');

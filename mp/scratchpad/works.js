/* Build the combined map by READING the three that already exist and
   placing them, rather than re-typing their layouts. The hall and the
   substation keep their exact dimensions and their exact contents; what is
   new is the ground between them and the plant on it. */
const fs = require('fs');
const path = require('path').join(__dirname, '..', 'public', 'maps.js');
/* The three it is built from live beside this file, not in the game's own
   map table: `works` is the only map the game ships now. */
const M = require('./retired-maps.js');

const HALL_DX = 56;     // the turbine hall, east
const SUB_DX = -62;     // the substation compound, west
const A = 120;          // half-extent: a 240m site

const out = [];
const BUILT = [];                    // every building()'s footprint (THE WET GROUND keeps puddles out of them)
const P_LATE = [];                   // props written before P exists (the hall's cooling-water runs), added to P with BOILERS
const GROUND_MORE = [];              // ground zones added by later sections (the generator room's chequer plate)
const PAINT_EXTRA_LATE = [];         // paint added by later sections (the substation room's keep-clear boxes)
const note = (t) => out.push({ note: t });
const box = (x, z, w, d, h, mat, extra) =>
  out.push(Object.assign({ x: +x.toFixed(2), z: +z.toFixed(2), w: +w.toFixed(3), d: +d.toFixed(3), h, mat }, extra || {}));

/* ---- boxes placed by their FACES, and rectangles with holes in them ----
   (moved up from the offices so every building can use them) */
const r4 = (v) => +v.toFixed(4);
const ob = (x0, x1, z0, z1, y0, y1, mat) => {
  if (x1 - x0 < 0.005 || z1 - z0 < 0.005 || y1 - y0 < 0.005) return;
  const o = { x: r4((x0 + x1) / 2), z: r4((z0 + z1) / 2), w: r4(x1 - x0), d: r4(z1 - z0), h: r4(y1 - y0), mat };
  if (y0 > 0.0005) o.y = r4(y0);
  out.push(o);
};

/* A rectangle minus some holes, as few boxes as a grid merge gives. */
function rectsMinus(R, holes){
  const cut = (k0, k1, lo, hi) => [...new Set([lo, hi, ...holes.flatMap(h => [h[k0], h[k1]])])]
    .filter(v => v >= lo && v <= hi).sort((a, b) => a - b);
  const xs = cut('x0', 'x1', R.x0, R.x1), zs = cut('z0', 'z1', R.z0, R.z1);
  const solid = (x, z) => !holes.some(h => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
  let strips = [];
  for (let j = 0; j < zs.length - 1; j++){
    const cz = (zs[j] + zs[j + 1]) / 2; let run = null;
    for (let i = 0; i < xs.length - 1; i++){
      const on = solid((xs[i] + xs[i + 1]) / 2, cz);
      if (on && !run) run = { x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] };
      else if (on) run.x1 = xs[i + 1];
      if ((!on || i === xs.length - 2) && run){ strips.push(run); run = null; }
    }
  }
  const merged = [];                                   // stack strips with the same x span
  for (const s of strips){
    const m = merged.find(q => q.x0 === s.x0 && q.x1 === s.x1 && q.z1 === s.z0);
    if (m) m.z1 = s.z1; else merged.push(Object.assign({}, s));
  }
  return merged;
}


/* A HOLLOW BUILDING: four walls with openings, and a roof slab on them.
   B = { x0, x1, z0, z1, t (wall), h (top of roof), rt (roof thickness) }.
   An opening is { face: 'N'|'S'|'W'|'E', a0, a1 (along the face), y0, y1,
   glass? }. North and south walls run the full length; west and east run
   between them, so the corners butt. Each wall is the face's rectangle
   (along x height) less its openings, cut by rectsMinus; a glazed opening
   gets a pane in the middle of the wall. */
function building(B, openings, wallMat, roofMat){
  BUILT.push([B.x0, B.x1, B.z0, B.z1]);
  const t = B.t, top = B.h - B.rt;
  const span = { N: [B.x0, B.x1], S: [B.x0, B.x1], W: [B.z0 + t, B.z1 - t], E: [B.z0 + t, B.z1 - t] };
  const thick = { N: [B.z0, B.z0 + t], S: [B.z1 - t, B.z1], W: [B.x0, B.x0 + t], E: [B.x1 - t, B.x1] };
  for (const f of ['N', 'S', 'W', 'E']){
    const ops = openings.filter(o => o.face === f), [c0, c1] = thick[f];
    const put = (a0, a1, y0, y1, mat, pane) => {
      const m = (c0 + c1) / 2, u0 = pane ? m - 0.03 : c0, u1 = pane ? m + 0.03 : c1;
      if (f === 'N' || f === 'S') ob(a0, a1, u0, u1, y0, y1, mat); else ob(u0, u1, a0, a1, y0, y1, mat);
    };
    for (const r of rectsMinus({ x0: span[f][0], x1: span[f][1], z0: 0, z1: top },
                               ops.map(o => ({ x0: o.a0, x1: o.a1, z0: o.y0, z1: o.y1 }))))
      put(r.x0, r.x1, r.z0, r.z1, wallMat);
    for (const o of ops) if (o.glass) put(o.a0, o.a1, o.y0, o.y1, 'glass', true);
  }
  ob(B.x0, B.x1, B.z0, B.z1, top, B.h, roofMat);
}
/* A straight steel stair, `dir` +1 / -1 along z, from yFrom to yTo:
   risers no taller than 0.19, goings of 0.25 (an industrial stair is
   steeper than an office one). Returns where it arrives. */
function steelStair(xa, xb, zStart, dir, yFrom, yTo){
  const n = Math.ceil((yTo - yFrom) / 0.19 - 1e-9), rise = (yTo - yFrom) / n, G = 0.25;
  for (let k = 1; k < n; k++){
    const top = yFrom + k * rise, za = zStart + dir * (k - 1) * G, zb = za + dir * G;
    ob(xa, xb, Math.min(za, zb), Math.max(za, zb), Math.max(yFrom, top - 0.15), top, 'steptread');
  }
  return zStart + dir * (n - 1) * G;
}
/* A handrail (1.1m, movement only: shots go through a rail). */
const rail = (x0, x1, z0, z1, y) => ob(x0, x1, z0, z1, y, y + 1.1, 'handrail');

/* ---- a circle as a staircase, the same formula lighting.js draws from -- */
function drum(x, z, R, h, mat, extra, N) {
  N = N || 9;
  for (let i = 0; i < N; i++) {
    const th = Math.asin(Math.sqrt((i + 0.5) / N));
    box(x, z, 2 * R * Math.cos(th), 2 * R * Math.sin(th), h,
        i === 0 ? mat : 'hidden', i === 0 ? Object.assign({ r: R, n: N }, extra || {}) : null);
  }
}
const RT = 7.3, YT = 26, AA = 19.6;
const shellR = (y) => RT * Math.sqrt(1 + ((y - YT) / AA) ** 2);
function coolingTower(x, z) {
  drum(x, z, 13.0, 2.6, 'mass');
  drum(x, z, +shellR(5.6).toFixed(2), 5.6, 'hidden');
}

/* ===================================================================== */
/* 1. THE TURBINE HALL, verbatim, inside a building                      */
/* ===================================================================== */
note('THE TURBINE HALL — the whole of the `powerstation` map, moved east and\n' +
     '      given walls and a roof instead of being the world. Its boxes are\n' +
     '      copied, not re-typed: reactor bay, both units, the column rows,\n' +
     '      the control rooms, all at the dimensions they already had.');
/* (2026-11-23, the indoors brief) the hall's condensers and cooling-water
   pumps are their own kinds now, drawn as what they are (lighting.js). */
/* (2026-11-30) the switch-cabinet rows along the end walls ("the small
   kiosks") are motor control centres now: switchgear lineups with their
   fronts turned into the hall (`mcce` faces east, `mccw` west). */
const hallKind = (b) => b.mat === 'switch' && b.w === 1.6 && b.d === 16 ? (b.x + HALL_DX < 56 ? 'mcce' : 'mccw')
  : b.mat !== 'machine' ? b.mat : (b.w === 6 && b.d === 14) ? 'condenser' : (b.w === 3.4 && b.d === 3) ? 'pumpset' : b.mat;
/* THE FEEDWATER TANKS STAND ON A PLATFORM now (2026-11-30, the plan's
   "leftovers"): a real deaerator stands high, on its own structure. Every
   box of each drum is lifted onto a 3.2m plinth (THE HALL'S LEFTOVERS). */
const FW_TANKS = [[12, -18], [12, 18], [100, -18], [100, 18]], FW_UP = 3.2;
for (const b of M.MAPS.powerstation.boxes) {
  if (b.mat === 'control') continue;
  if (b.mat === 'column' && b.x + HALL_DX === 82 && b.z === 0) continue;   // (2026-11-30) it stood dead in front of the east control room's glass                                 // both control blocks are rooms now (THE CONTROL ROOM; THE EAST CONTROL ROOM)
  if (b.mat === 'step' && b.w === 6 && b.d === 1.2) continue;        // and the block steps against them led nowhere
  if (b.mat === 'tower' || (b.mat === 'step' && b.w === 10 && b.d === 3)) continue;   // the corner blocks: electrical rooms now
  if (b.mat === 'step' && b.z === 0 && Math.abs(Math.abs(b.x + HALL_DX - 56) - 12) < 1.5) continue;   // the centre deck's block steps: real stairs now (THE CENTRE GENERATOR)
  const fw = FW_TANKS.some(([tx, tz]) => tx === b.x + HALL_DX && tz === b.z);
  box(b.x + HALL_DX, b.z, b.w, b.d, b.h, hallKind(b),
      Object.assign(b.r != null ? { r: b.r, n: b.n } : {}, fw ? { y: FW_UP } : {}));
}

/* THE CENTRE GENERATOR (2026-11-23, Jack's photograph of a vertical
   generator): the bay's centre machine is a vertical generator now - a
   ribbed stator drum on the round concrete plinth, an upper bracket on four
   columns with its arms over the drum, the exciter on top, air coolers on
   its flanks. The plinth (r11, 2.4m) gets the photograph's yellow ring rail
   and two proper stairs, west and east, in place of the old block steps. */
{
  const GX = 56, GZ = 0, D = 2.4;
  const n = Math.ceil(D / 0.19), rise = D / n, G = 0.3, edge = 10.69;           // the plinth's face on the axis
  for (const sx of [-1, 1]) for (let k = 1; k < n; k++){
    const a = GX + sx * (edge + (n - k) * G), b = GX + sx * (edge + (n - 1 - k) * G);
    ob(Math.min(a, b), Math.max(a, b), GZ - 1.4, GZ + 1.4, 0, k * rise, 'step');
  }
  const RR = 10.45, GAP = 1.65, POST = 0.6;                                      // the ring rail, open at the stairs
  for (let k = 0, N = Math.ceil(2 * Math.PI * RR / POST); k < N; k++){
    const a = k / N * Math.PI * 2, d = Math.min(Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)))) * RR;
    if (d < GAP) continue;
    const px = GX + RR * Math.cos(a), pz = GZ + RR * Math.sin(a);
    ob(px - 0.04, px + 0.04, pz - 0.04, pz + 0.04, D, D + 1.1, 'ringrail');
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1])                            // the bracket's four columns
    ob(GX + sx * 3.3 - 0.25, GX + sx * 3.3 + 0.25, GZ + sz * 3.3 - 0.25, GZ + sz * 3.3 + 0.25, D, 8.0, 'hidden');
  for (const sz of [-1, 1])                                                       // an air cooler on each flank
    ob(GX - 1.1, GX + 1.1, Math.min(sz * 2.9, sz * 4.3), Math.max(sz * 2.9, sz * 4.3), D, 5.4, 'gencooler');
}

/* Its shell. The original's perimeter was derived from `arena`; here it is
   cladding with doors left between the segments. Interior x -3..115, z -59..59. */
const HW = 1.5, HX0 = -3, HX1 = 115, HZ0 = -59, HZ1 = 59, HH = 16;
/* Walls as FROM/TO spans, not centre-and-width. Doing the arithmetic in my
   head gave the hall an 80m west wall across its own doorway and the
   compound a north wall of negative width. */
const wallN = (z, x0, x1, h, mat) => { if (x1 - x0 > 0.01) box((x0 + x1) / 2, z, x1 - x0, HW, h, mat); };
const wallE = (x, z0, z1, h, mat) => { if (z1 - z0 > 0.01) box(x, (z0 + z1) / 2, HW, z1 - z0, h, mat); };
note('and the shell round it: cladding, 16m, with the doors left out');
/* The side walls run the FULL length and the end walls BUTT between them,
   rather than both running long and crossing at the corners. Two boxes of
   the same height overlapping by 1.5x1.5m each draw their own top over that
   square, and two coplanar faces at one depth flicker - on top of every
   corner of every building. Butting them means no shared volume at all. */
// west face, two doors onto the yard that joins it to the substation
wallE(HX0 - HW / 2, HZ0 - HW, -20, HH, 'cladding');
wallE(HX0 - HW / 2, -14, 14, HH, 'cladding');
wallE(HX0 - HW / 2, 20, HZ1 + HW, HH, 'cladding');
// east face, solid onto the service road
wallE(HX1 + HW / 2, HZ0 - HW, HZ1 + HW, HH, 'cladding');
// north face, a door toward the boiler house — between the two side walls
wallN(HZ0 - HW / 2, HX0, 46, HH, 'cladding');
wallN(HZ0 - HW / 2, 54, HX1, HH, 'cladding');
// south face, a door toward the quay
wallN(HZ1 + HW / 2, HX0, 20, HH, 'cladding');
wallN(HZ1 + HW / 2, 28, HX1, HH, 'cladding');
/* THE LOCKDOWN SHUTTERS (Jack, 2026-12-03; PLAN-power-station-mission.md):
   each of the four doors is 8m tall now, with the wall closed above it (a
   lintel), and its blast shutter hangs RAISED in front of that lintel on
   guide rails, out of reach (8m up), so it is drawn only (`blastdoors`).
   Shut, it will drop to the ground; that is the mission's to build. */
const HALL_DOORS = [{ side: 'W', a0: -20, a1: -14 }, { side: 'W', a0: 14, a1: 20 }, { side: 'N', a0: 46, a1: 54 }, { side: 'S', a0: 20, a1: 28 }];
const DOOR_H = 8;
for (const d of HALL_DOORS){
  if (d.side === 'W') ob(HX0 - HW, HX0, d.a0, d.a1, DOOR_H, HH, 'cladding');
  else if (d.side === 'N') ob(d.a0, d.a1, HZ0 - HW, HZ0, DOOR_H, HH, 'cladding');
  else ob(d.a0, d.a1, HZ1, HZ1 + HW, DOOR_H, HH, 'cladding');
}
P_LATE.push({ kind: 'blastdoors', doors: HALL_DOORS, h: DOOR_H, top: HH, wx: [HX0 - HW, HX0], nz: [HZ0 - HW, HZ0], sz: [HZ1, HZ1 + HW] });

/* THE TURBINE HALL, FITTED OUT (2026-11-23). Jack's brief for the indoors
   ("multiple levels of elevated metal walkways, staircases, platforms,
   railings, and maintenance bridges", "Upper Catwalks: elevated walkways
   overlooking the main turbine hall") and his reference picture (decks
   edged in yellow rail, cooling-water pipes from the pumps to the
   condensers, blue generators):
   - a CATWALK along each long wall at 6.4m, a steel stair down at each end,
     and two BRIDGES across the hall (x 20 and x 92) joining them: a second
     level over the whole floor;
   - yellow RAILS round both turbine operating decks, open at their stairs;
   - COOLING WATER: from each pump a pipe rises to 9m, runs over to its
     condenser and drops into it - the risers and drops are collision, the
     runs are out of reach. */
{
  const CY = 6.4, CT = 0.2;                                        // catwalk deck top, thickness
  for (const s of [1, -1]){
    const z0 = s > 0 ? HZ1 - 2 : -HZ1, z1 = z0 + 2;                // against the wall's inner face
    ob(9.5, 103, z0, z1, CY - CT, CY, 'grating');
    const ze = s > 0 ? z0 : z1;                                    // the open edge
    /* The stairs (2026-11-23, Jack: they were "hidden behind the wall or
       directly fit to the wall" - they ran on along the walk into the corner
       towers). Now two flights per catwalk come straight off its open edge
       and down into the hall, square to the walk, where you can see them
       and reach them: x 24 (by the west bridge) and x 86.5 (by the east). */
    const SX = [[24, 25.6], [86.4, 88]];
    const cuts = [9.5, 19, 21, ...SX.flat(), 91, 93, s > 0 ? 101 : 103];   // rail: open at the bridges and the stair heads
    for (let i = 0; i + 1 < cuts.length; i += 2) rail(cuts[i], cuts[i + 1], ze - 0.03, ze + 0.03, CY);
    for (const [xa, xb] of SX){
      const nn = Math.ceil(CY / 0.19 - 1e-9);
      steelStair(xa, xb, ze - s * (nn - 1) * 0.25, s, 0, CY);                     // foot out in the hall, head at the walk's edge
      P_LATE.push({ kind: 'stringers', x0: xa, x1: xb, za: ze - s * (nn - 1) * 0.25, zb: ze, y: CY });
    }
  }
  for (const bx of [20, 92]){                                       // the bridges, wall to wall
    ob(bx - 1, bx + 1, -HZ1 + 2, HZ1 - 2, CY - CT, CY, 'grating');
    rail(bx - 1.03, bx - 0.97, -HZ1 + 2, HZ1 - 2, CY);
    if (bx === 92){ rail(bx + 0.97, bx + 1.03, -HZ1 + 2, -6, CY); rail(bx + 0.97, bx + 1.03, 6, HZ1 - 2, CY); }   // the east control room's wall stands here (THE EAST CONTROL ROOM)
    else rail(bx + 0.97, bx + 1.03, -HZ1 + 2, HZ1 - 2, CY);
  }
  // rails round the two turbine decks (x 43..69), open where their stairs come up (z +-30..+-36)
  for (const s of [1, -1]){
    const zc = 33 * s, za = zc - 14, zb = zc + 14, y = 3.2;
    rail(43, 69, za, za + 0.06, y); rail(43, 69, zb - 0.06, zb, y);
    for (const x of [43, 68.94]){ rail(x, x + 0.06, za + 0.06, zc - 3, y); rail(x, x + 0.06, zc + 3, zb - 0.06, y); }
  }
  // cooling water: pump riser, a run at 9m, a drop into the condenser's end
  for (const [px, pz, cx, cz] of [[35, -14, 35.5, -27.2], [35, 14, 35.5, 27.2], [77, -14, 76.5, -27.2], [77, 14, 76.5, 27.2]]){
    ob(px - 0.35, px + 0.35, pz - 0.35, pz + 0.35, 1.2, 9.4, 'cwpipe');
    ob(cx - 0.35, cx + 0.35, cz - 0.35, cz + 0.35, 2.6, 9.4, 'cwpipe');
  }
  P_LATE.push({ kind: 'cwruns', runs: [[35, -14, 35.5, -27.2], [35, 14, 35.5, 27.2], [77, -14, 76.5, -27.2], [77, 14, 76.5, 27.2]], y: 9 });
}

/* (2026-11-30) THE CONTROL ROOM that stood here (x 6..22, z -6..6, the shift
   office and the control room over it, under the x 20 bridge) is gone:
   Jack, "the office at around E5 remove that completely". The east control
   room at level two is the hall's control room now. */

/* THE HALL OFFICE, LEVEL TWO (2026-11-23). Jack: "the office should be at
   the bottom right of the room looking from the map ... at level two". On
   the plan (north up) that is the hall's south-east corner: the office
   stands on the corner block there (x 103..113, z 47..57), its floor at the
   catwalk's 6.4m, raised on a concrete base over the block. A landing off
   the end of the south catwalk leads to its door in the west wall; it is
   glazed north and west, over the turbines and down the hall. */
{
  const X0 = 103, X1 = 113, Z0 = 47, Z1 = 57, F = 6.4, T = 0.3, TOP = 9.4, SILL = 7.3, HEAD = 8.9;
  ob(X0, X1, Z0, Z1, 4.4, F, 'core');                                              // the base, on the corner block (4.4 high)
  ob(X0, X1, Z0, Z1, TOP, TOP + 0.2, 'shedroof');
  const band = (axis, t0, t1, a0, a1) => {                                         // a window band: sill, glass, head
    const B = (p0, p1, y0, y1, mat, u0, u1) => axis === 'x' ? ob(p0, p1, u0, u1, y0, y1, mat) : ob(u0, u1, p0, p1, y0, y1, mat);
    B(a0, a1, F, SILL, 'shedwall', t0, t1); B(a0, a1, HEAD, TOP, 'shedwall', t0, t1);
    B(a0, a1, SILL, HEAD, 'glass', (t0 + t1) / 2 - 0.03, (t0 + t1) / 2 + 0.03);
  };
  band('x', Z0, Z0 + T, X0, X1);                                                   // north: over the turbines
  band('z', X0, X0 + T, Z0 + T, 55.0);                                             // west: down the hall
  ob(X0, X0 + T, 55.0, 55.3, F, TOP, 'shedwall'); ob(X0, X0 + T, 56.7, Z1 - T, F, TOP, 'shedwall');
  ob(X0, X0 + T, 55.3, 56.7, F + 2.2, TOP, 'shedwall');                            // over the door
  ob(X1 - T, X1, Z0 + T, Z1 - T, F, TOP, 'shedwall');                              // east
  ob(X0, X1, Z1 - T, Z1, F, TOP, 'shedwall');                                      // south, over the stair
  // the landing off the catwalk's end, and its rails
  ob(101, X0, 55.0, Z1, F - 0.2, F, 'grating');
  rail(100.97, 101.03, 55.0, Z1, F); rail(101.03, X0, 54.97, 55.03, F);
  // inside: two desks with their chairs, the manager's desk, a small meeting table, filing, a plant
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  for (const z of [49.4, 52.4]){ ob(105.0, 107.8, z - 0.7, z + 0.7, F, F + 0.75, 'desk'); ob(105.0, 107.8, z - 0.025, z + 0.025, F + 0.75, F + 1.2, 'screen');
    for (const [x, n] of [[105.8, 1], [107.0, 1]]) { ob(x - 0.27, x + 0.27, z - 1.25, z - 0.71, F, F + 0.95, 'chairn'); ob(x - 0.27, x + 0.27, z + 0.71, z + 1.25, F, F + 0.95, 'chair'); } }
  ob(109.8, 112.4, 47.7, 49.0, F, F + 0.75, 'desk'); ob(110.8, 111.35, 49.05, 49.6, F, F + 0.95, 'chair');   // the manager's desk, by the north glass
  ob(109.6, 111.6, 52.6, 54.0, F, F + 0.75, 'desk');                                // meeting table
  for (const x of [110.0, 111.2]){ ob(x - 0.25, x + 0.25, 52.05, 52.55, F, F + 0.95, 'chairn'); ob(x - 0.25, x + 0.25, 54.05, 54.55, F, F + 0.95, 'chair'); }
  for (const x of [110.6, 111.2, 111.8]) ob(x - 0.28, x + 0.28, iz1 - 0.6, iz1, F, F + 1.32, 'cabinet');
  ob(ix0 + 0.1, ix0 + 0.6, iz0 + 0.1, iz0 + 0.6, F, F + 1.25, 'plant');
  P_LATE.push({ kind: 'ceilinglights', x0: ix0, x1: ix1, z0: iz0, z1: iz1, levels: [TOP - 0.05], holes: [], extra: [] });
}

/* THE MAINTENANCE WORKSHOP (2026-11-23, the indoors brief, room 5: "a
   realistic repair area containing workbenches, toolboxes, spare machinery
   parts, welding equipment, storage cabinets, and industrial equipment").
   In the hall, as Jack wants the rooms: an enclosed shop in its north-east
   corner (top right on the plan), x 88..109, z -44..-27, 4.5m. A roll-up
   door west onto the hall floor, a door north, windows west. Benches with
   a pegboard of tools along the north wall, red tool chests, a pillar
   drill, a welding bay behind screens with its set and gas bottles, a
   spare turbine rotor on stands in the middle, spares on pallets, tall
   storage cabinets along the south wall. */
{
  const WS = { x0: 88, x1: 109, z0: -44, z1: -27, t: 0.3, h: 4.5, rt: 0.3 };
  building(WS, [
    { face: 'W', a0: -37.5, a1: -33.5, y0: 0, y1: 3.6 },                              // roll-up door to the hall
    { face: 'N', a0: 99, a1: 101, y0: 0, y1: 2.4 },
    { face: 'W', a0: -43, a1: -39, y0: 1.1, y1: 2.2, glass: true }, { face: 'W', a0: -32, a1: -28, y0: 1.1, y1: 2.2, glass: true },
  ], 'shedwall', 'shedroof');
  const iz0 = WS.z0 + WS.t, iz1 = WS.z1 - WS.t, ix1 = WS.x1 - WS.t;
  ob(89.0, 91.6, iz0, iz0 + 0.8, 0, 0.92, 'workbench'); ob(92.0, 94.6, iz0, iz0 + 0.8, 0, 0.92, 'workbench');
  ob(95.2, 95.9, iz0, iz0 + 0.6, 0, 1.1, 'toolchest'); ob(96.0, 96.7, iz0, iz0 + 0.6, 0, 1.1, 'toolchest');
  ob(97.3, 97.9, iz0, iz0 + 0.7, 0, 1.8, 'drillpress');
  // the welding bay, east end, screened off
  ob(101.97, 102.03, iz0, -39.4, 0, 1.9, 'weldscreen'); ob(102.03, 105.2, -37.03, -36.97, 0, 1.9, 'weldscreen');
  ob(106.0, 107.0, iz0, iz0 + 0.6, 0, 0.9, 'welder');
  ob(104.4, 106.6, -41.2, -40.2, 0, 0.85, 'workbench');
  box(108.0, -38.6, 0.8, 1.3, 1.9, 'gascage');                                       // (kit() is defined later in the file: plain boxes here)
  // the spare rotor on its stands, spares on pallets
  ob(91.5, 98.5, -35.4, -34.0, 0, 1.5, 'rotor');
  box(99.2, -30.6, 1.2, 1.0, 1.35, 'palletload'); box(101.0, -30.4, 1.2, 1.0, 0.86, 'pallets'); box(91.4, -28.7, 1.22, 1.22, 1.08, 'drums4'); box(96.8, -31.2, 0.5, 0.9, 1.0, 'toolcart');
  for (let i = 0; i < 5; i++) ob(103.0 + i * 0.82, 103.8 + i * 0.82, iz1 - 0.6, iz1, 0, 1.9, 'cabinet');   // tall storage cabinets
  PAINT_EXTRA_LATE.push({ k: 'keep', x: 95, z: -34.7, w: 8.4, d: 2.8 });
  P_LATE.push({ kind: 'ceilinglights', x0: WS.x0 + WS.t, x1: ix1, z0: iz0, z1: iz1, levels: [WS.h - WS.rt - 0.05], holes: [], extra: [] });
  P_LATE.push({ kind: 'pegboard', x0: 89.0, x1: 94.6, z: iz0 + 0.01, y0: 1.2, y1: 2.4 });
}

/* THE STORE (2026-11-23, the indoors brief, room 8: "industrial storage
   rooms containing metal containers, barrels, crates, spare equipment, and
   maintenance supplies"). In the hall's north-west corner (top left on the
   plan), x 3..28, z -43.5..-28, 5m: a roll-up door south toward the control
   room, a door east onto the hall. Pallet racking along the back wall and
   down the middle (aisles between, 4.2m - cover nobody climbs), a 20ft
   container, drums, an IBC, gas bottles, spare motors and cable drums,
   shelving of maintenance supplies along the east wall. */
{
  const ST = { x0: 3, x1: 28, z0: -43.5, z1: -28, t: 0.3, h: 5, rt: 0.3 };
  building(ST, [
    { face: 'S', a0: 11.5, a1: 16.5, y0: 0, y1: 4 },                                  // roll-up door
    { face: 'E', a0: -33, a1: -31, y0: 0, y1: 2.4 },
  ], 'shedwall', 'shedroof');
  const ix0 = ST.x0 + ST.t, ix1 = ST.x1 - ST.t, iz0 = ST.z0 + ST.t, iz1 = ST.z1 - ST.t;
  ob(ix0 + 0.4, ix0 + 6.4, iz0, iz0 + 1.1, 0, 4.2, 'racking'); ob(ix0 + 6.6, ix0 + 12.6, iz0, iz0 + 1.1, 0, 4.2, 'racking');   // back wall
  ob(ix0 + 2.5, ix0 + 8.5, -37.4, -36.3, 0, 4.2, 'racking'); ob(ix0 + 8.7, ix0 + 14.7, -37.4, -36.3, 0, 4.2, 'racking');     // the middle row
  ob(18.6, 24.7, -31.6, -29.16, 0, 2.6, 'container');                               // a 20ft container
  box(21.0, -40.2, 1.22, 1.22, 1.08, 'drums4'); box(22.4, -40.3, 1.22, 1.22, 1.08, 'drums4'); box(21.6, -38.8, 0.6, 0.6, 0.92, 'drum');
  box(24.6, -40.4, 1.0, 1.2, 1.16, 'ibc'); box(24.6, -42.6, 1.3, 0.8, 1.9, 'gascage');
  box(7.0, -31.0, 1.6, 1.7, 1.2, 'pumpset'); box(9.6, -30.8, 1.0, 1.6, 1.6, 'reel'); box(11.0, -30.9, 1.0, 1.6, 1.6, 'reel');
  box(17.0, -33.6, 1.2, 1.0, 1.35, 'palletload'); box(15.4, -33.4, 1.2, 1.0, 0.86, 'pallets'); box(5.2, -33.4, 0.5, 0.9, 1.0, 'toolcart');
  for (const z of [-42.1, -40.0, -37.9, -35.8]) ob(ix1 - 0.6, ix1, z, z + 2.0, 0, 2.0, 'shelving');   // supplies, east wall
  P_LATE.push({ kind: 'ceilinglights', x0: ix0, x1: ix1, z0: iz0, z1: iz1, levels: [ST.h - ST.rt - 0.05], holes: [], extra: [] });
}

/* THE HALL'S LEFTOVERS (2026-11-30, PLAN-new-map.md C): the pieces of the
   old arena map that were never given a job.
   - THE FOUR CORNER BLOCKS (10 x 10 x 4.4 concrete with a block step in
     front) are ELECTRICAL ROOMS: unit switchrooms, walled, a door facing
     the hall, switchgear along the back wall, an auxiliary transformer,
     a panel, cable trays dropping to it all. The south-east one still
     carries the level-two office on its roof.
   - THE FEEDWATER TANKS stand on a 3.2m plinth each (they are lifted in
     the copy loop), with a railed walkway round the drum and a steel stair
     down toward the middle of the hall. */
{
  const ROOMS = [[-1, 9, -57, -47, 'S'], [-1, 9, 47, 57, 'N'], [103, 113, -57, -47, 'S'], [103, 113, 47, 57, 'N']];
  for (const [x0, x1, z0, z1, door] of ROOMS){
    const R = { x0, x1, z0, z1, t: 0.3, h: 4.4, rt: 0.3 }, dx = x0 < 50 ? x0 + 3 : x1 - 5.4;
    building(R, [{ face: door, a0: dx, a1: dx + 2.4, y0: 0, y1: 2.5 }], 'shedwall', 'shedroof');
    const ix0 = x0 + 0.3, ix1 = x1 - 0.3, iz0 = z0 + 0.3, iz1 = z1 - 0.3, back = door === 'S' ? 'n' : 's';
    /* switchgear along the back wall, its fronts toward the door */
    const bz0 = door === 'S' ? iz0 : iz1 - 1.0, bz1 = bz0 + 1.0;
    for (let i = 0; i < 4; i++) ob(ix0 + 0.4 + i * 2.15, ix0 + 2.45 + i * 2.15, bz0, bz1, 0, 2.2, back === 'n' ? 'mvpanels' : 'mvpanel');
    /* the auxiliary transformer in the corner away from the door, a panel by the door */
    const tx0 = x0 < 50 ? ix1 - 3.2 : ix0 + 0.2, tz0 = door === 'S' ? iz0 + 2.4 : iz1 - 5.6;
    ob(tx0, tx0 + 3.0, tz0, tz0 + 3.2, 0, 2.4, 'drytx');
    const pz0 = door === 'S' ? iz1 - 0.6 : iz0, px0 = x0 < 50 ? dx + 2.8 : dx - 1.6;
    ob(px0, px0 + 1.2, pz0, pz0 + 0.6, 0, 2.0, 'switch');
    P_LATE.push({ kind: 'subroom', x0: ix0, x1: ix1, z0: iz0, z1: iz1, h: R.h - R.rt,
                  drops: [[ix0 + 1.4, (bz0 + bz1) / 2], [ix0 + 3.5, (bz0 + bz1) / 2], [ix0 + 5.7, (bz0 + bz1) / 2], [ix0 + 7.9, (bz0 + bz1) / 2], [tx0 + 1.5, tz0 + 1.6]] });
    P_LATE.push({ kind: 'ceilinglights', x0: ix0, x1: ix1, z0: iz0, z1: iz1, levels: [R.h - R.rt - 0.05], holes: [], extra: [] });
    PAINT_EXTRA_LATE.push({ k: 'keep', x: tx0 + 1.5, z: tz0 + 1.6, w: 3.8, d: 4.0 });
  }
  /* the tanks' plinths: 9 x 9 x 3.2, a rail round the edge, a stair toward the middle */
  for (const [tx, tz] of FW_TANKS){
    ob(tx - 4.5, tx + 4.5, tz - 4.5, tz + 4.5, 0, FW_UP, 'deck');
    const s = tz < 0 ? 1 : -1, edge = tz + s * 4.5, sx0 = tx + 2.6, sx1 = tx + 4.0;   // the stair: off the plinth's hall-side edge, toward z = 0
    const n = Math.ceil(FW_UP / 0.19 - 1e-9), run = (n - 1) * 0.25;
    steelStair(sx0, sx1, edge + s * run, -s, 0, FW_UP);
    P_LATE.push({ kind: 'stringers', x0: sx0, x1: sx1, za: edge + s * run, zb: edge, y: FW_UP });
    const e = 0.06, X0 = tx - 4.5, X1 = tx + 4.5, Z0 = tz - 4.5, Z1 = tz + 4.5;
    const far = s > 0 ? [Z0, Z0 + e] : [Z1 - e, Z1], near = s > 0 ? [Z1 - e, Z1] : [Z0, Z0 + e];
    rail(X0, X1, far[0], far[1], FW_UP);                                              // the far edge, whole
    rail(X0, sx0, near[0], near[1], FW_UP); rail(sx1, X1, near[0], near[1], FW_UP);    // the hall side, open at the stair head
    rail(X0, X0 + e, Z0 + e, Z1 - e, FW_UP); rail(X1 - e, X1, Z0 + e, Z1 - e, FW_UP);
  }
}

/* THE EAST CONTROL ROOM, LEVEL TWO (2026-11-29, Jack, PLAN-new-map.md C9):
   the old ground-floor `control` block at the east end of the hall (x 90..106,
   z -6..6) is gone; in its place an elevated glass-fronted control booth at
   the catwalk's 6.4m, entered straight off the x 92 bridge and looking down
   the hall over the centre generator and both turbines - the booth in the
   indoor turbine-hall art. It spans from the bridge to the hall's east wall
   on steel columns; under it, two lineups of switchgear (cover on the floor,
   where the old block was). */
{
  const X0 = 93, X1 = 115, Z0 = -6, Z1 = 6, F = 6.4, T = 0.3, TOP = 9.6, SILL = 7.3, HEAD = 9.0;
  ob(X0, X1, Z0, Z1, F - 0.2, F, 'slab');                                          // the floor, flush with the bridge
  ob(X0, X1, Z0, Z1, TOP, TOP + 0.2, 'shedroof');
  const band = (axis, t0, t1, a0, a1) => {                                         // sill, glass, head
    const B = (p0, p1, y0, y1, mat, u0, u1) => axis === 'x' ? ob(p0, p1, u0, u1, y0, y1, mat) : ob(u0, u1, p0, p1, y0, y1, mat);
    B(a0, a1, F, SILL, 'shedwall', t0, t1); B(a0, a1, HEAD, TOP, 'shedwall', t0, t1);
    B(a0, a1, SILL, HEAD, 'glass', (t0 + t1) / 2 - 0.03, (t0 + t1) / 2 + 0.03);
  };
  band('z', X0, X0 + T, Z0 + T, -1.1); band('z', X0, X0 + T, 1.1, Z1 - T);         // west: down the hall, a door in the middle onto the bridge
  ob(X0, X0 + T, -1.1, 1.1, F + 2.3, TOP, 'shedwall');                             // over the door
  band('x', Z0, Z0 + T, X0, X1); band('x', Z1 - T, Z1, X0, X1);                    // north and south: glazed too
  /* the columns that carry it, and the switchgear under it */
  for (const x of [93.6, 104, 114.4]) for (const z of [-5.4, 5.4]) ob(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, F - 0.2, 'column');
  for (const z of [-3.6, 2.4]) for (let i = 0; i < 4; i++) ob(97 + i * 3.6, 100.4 + i * 3.6, z, z + 1.2, 0, 2.2, z < 0 ? 'mvpanels' : 'mvpanel');
  /* inside: consoles along the west glass facing down the hall, the shift
     supervisor's desk behind them, a wall of screens on the hall's east
     wall, chairs, filing, a plant */
  const ix0 = X0 + T, ix1 = X1, iz0 = Z0 + T, iz1 = Z1 - T;
  ob(ix0 + 0.5, ix0 + 1.4, iz0 + 0.6, -1.6, F, F + 0.8, 'console'); ob(ix0 + 0.5, ix0 + 1.4, 1.6, iz1 - 0.6, F, F + 0.8, 'console');
  for (const z of [-4.2, -2.6, 2.6, 4.2]) ob(ix0 + 1.75, ix0 + 2.3, z - 0.27, z + 0.27, F, F + 0.95, 'chaire');
  ob(99.0, 101.8, -1.2, 1.2, F, F + 0.75, 'desk'); ob(102.1, 102.65, -0.27, 0.27, F, F + 0.95, 'chaire');
  ob(ix1 - 0.35, ix1 - 0.05, -4.5, 4.5, F, F + 2.7, 'screenwall');
  for (const z of [-5.0, -4.45]) ob(112.3, 112.85, z - 0.27, z + 0.27, F, F + 1.32, 'cabinet');
  ob(ix1 - 0.8, ix1 - 0.3, iz1 - 0.6, iz1 - 0.1, F, F + 1.25, 'plant');
  P_LATE.push({ kind: 'ceilinglights', x0: ix0, x1: ix1 - 0.4, z0: iz0, z1: iz1, levels: [TOP - 0.05], holes: [], extra: [] });
}

/* THE COOLING WATER, INSIDE THE HALL (2026-11-30, PLAN-new-map.md A4). The
   loop as it really runs: river water comes in at the intake, is pumped
   across the road into the hall (the SUPPLY main, entering the south wall
   at x 52.5, 9.4m up) and down both sides of the hall into all four
   condensers; the warmed water leaves each condenser by a riser into the
   RETURN mains along the outer column lines, which gather on the north wall
   and leave the hall at its north-west corner on a pipe rack for the
   cooling towers. Everything overhead runs at 9.4m - out of reach from the
   catwalks (they are 1m clear of it) - and the drops into the condensers
   are collision. */
{
  /* (2026-11-30, Jack, from the east control room: "i need to see the full
     view of the engine") the east side's mains run at 12.6, above the
     booth's window head: from its floor at 6.4 the eye is at 8.1 and the
     line down the hall to the generator passes well under them. */
  const Y = 9.4, YE = 12.6, D = 38.8, R = 27.0;
  for (const [x, z] of [[33.4, D], [33.4, -D], [33.4, R], [33.4, -R]]) ob(x - 0.35, x + 0.35, z - 0.35, z + 0.35, 2.6, Y, 'cwpipe');
  for (const [x, z] of [[78.6, D], [78.6, -D], [78.6, R], [78.6, -R]]) ob(x - 0.35, x + 0.35, z - 0.35, z + 0.35, 2.6, YE, 'cwpipe');
  P_LATE.push({ kind: 'cwmains', y: Y, r: 0.45, runs: [
    // supply: in through the south wall, along it, down both sides to the far condensers
    [52.5, 59.6, 52.5, 55.5], [31.5, 55.5, 80.5, 55.5], [31.5, 55.5, 31.5, -D], [80.5, 55.5, 80.5, -D, YE],
    [31.5, D, 33.4, D], [31.5, -D, 33.4, -D], [80.5, D, 78.6, D, YE], [80.5, -D, 78.6, -D, YE],
    // return: risers to the outer mains, the north wall header, out at the north-west corner
    [33.4, R, 28.6, R], [33.4, -R, 28.6, -R], [78.6, R, 83.4, R, YE], [78.6, -R, 83.4, -R, YE],
    [28.6, R, 28.6, -55.5], [83.4, R, 83.4, -55.5, YE],
    // the north header rides higher, 11.2: it crosses the x 20 bridge, and a jump from the bridge reaches 10.5
    [83.4, -55.5, 1.4, -55.5, 11.2], [1.4, -55.5, 1.4, -60.6, 11.2],
    // and the cooled water coming back from the towers' pump house on the same rack, into the
    // supply main: it rides over the return header at 12.2
    [2.6, -60.6, 2.6, -54.4, 12.2], [2.6, -54.4, 31.5, -54.4, 12.2], [31.5, -54.4, 31.5, -D],
  ], risers: [[28.6, -55.5, Y, 11.2], [83.4, -55.5, 11.2, YE], [80.5, 55.5, Y, YE], [31.5, -54.4, Y, 12.2], [2.6, -60.6, 11.2, 12.2]] });
}

/* ===================================================================== */
/* 2. THE SWITCHYARD                                                     */
/* ===================================================================== */
/* It began as the `substation` map moved west - three walled lanes and four
   corner towers - and Jack sent a photograph of a real HV yard and asked for
   that instead: rows of white porcelain on galvanised racks, lattice
   transmission towers, portal gantries with the lines swept between them,
   grey kiosks, red fire cabinets, all on a concrete apron.

   The layout still has to be a place to fight, so the plant is arranged the
   way a yard actually is AND the way a map wants: four bays running
   north-south with aisles between them, which gives long lanes along the
   bays and chest-high cover across them. The old lane walls are gone; the
   bays do that job now and look like what they are.

   Everything a player can touch is a box. The porcelain above the racks, the
   crossarms and every conductor are overhead and drawn only. */
note('THE SWITCHYARD: four bays of HV plant, transmission towers at the\n' +
     '      corners, portal gantries over the top. This was the substation\n' +
     '      map; Jack sent a photograph of a real yard and asked for that.');
const SUBX = SUB_DX;
box(SUBX, 0, 11, 8, 4.5, 'control');                         // the control building
box(SUBX, -4.6, 11, 1.2, 3.0, 'step');                       // and its stair
box(SUBX, -5.8, 11, 1.2, 1.5, 'step');
for (const bx of [SUBX - 30, SUBX - 15, SUBX + 15, SUBX + 30])   // four bays of capacitor racks
  for (const bz of [-34, -22, -10, 10, 22, 34])
    box(bx, bz, 7.2, 3.2, 2.2, 'capbank');
for (const bx of [SUBX - 22.5, SUBX + 22.5])                 // breakers in the aisles between them
  for (const bz of [-28, -16, 16, 28]) box(bx, bz, 3.4, 3.0, 2.4, 'gear');
for (const k of [[SUBX - 8, -40], [SUBX + 8, -40], [SUBX - 8, 40],
                 [SUBX + 8, 40], [SUBX - 38, 0], [SUBX + 38, 0]])
  box(k[0], k[1], 4.0, 2.6, 2.6, 'kiosk');                   // marshalling kiosks
for (const f of [[SUBX - 15, 0], [SUBX + 15, 0], [SUBX - 30, -42], [SUBX + 30, 42]])
  box(f[0], f[1], 1.2, 0.9, 1.5, 'firebox');
for (const tx of [SUBX - 38, SUBX + 38]) for (const tz of [-40, 40])
  box(tx, tz, 4.2, 4.2, 26, 'hvtower');                      // the transmission towers
for (const gx of [SUBX - 40, SUBX + 40]) for (const gz of [-24, 24])
  box(gx, gz, 1.6, 1.6, 12, 'lattice');                      // the gantry legs

const SX0 = SUB_DX - 42, SX1 = SUB_DX + 42, SZ0 = -46, SZ1 = 46, SWH = 5, SW = 1.4;
const subN = (z, x0, x1) => { if (x1 - x0 > 0.01) box((x0 + x1) / 2, z, x1 - x0, SW, SWH, 'firewall'); };
const subE = (x, z0, z1) => { if (z1 - z0 > 0.01) box(x, (z0 + z1) / 2, SW, z1 - z0, SWH, 'firewall'); };
note('with a compound wall and its gates — the gates are on the centre lines\n' +
     '      of the compound, not of the map, which is where that arithmetic\n' +
     '      went wrong the first time');
subE(SX0 - SW / 2, SZ0 - SW, SZ1 + SW);                      // west, solid, full length
subE(SX1 + SW / 2, SZ0 - SW, -8);                            // east, the main gate onto the yard
subE(SX1 + SW / 2, 8, SZ1 + SW);
subN(SZ0 - SW / 2, SX0, SUB_DX - 6);                         // north, a gate, butting between them
subN(SZ0 - SW / 2, SUB_DX + 6, SX1);
subN(SZ1 + SW / 2, SX0, SUB_DX - 6);                         // south, a gate
subN(SZ1 + SW / 2, SUB_DX + 6, SX1);

/* ===================================================================== */
/* 3. THE SITE AROUND THEM                                               */
/* ===================================================================== */
note('THE COOLING TOWERS, north-west, where there is room for two of them');
coolingTower(-74, -90);
coolingTower(-24, -90);

note('THE BOILER HOUSE, against the hall\'s north wall: a hollow steel hall');
/* Jack: "i wanted there to be a indoor at the boiler house too". What a
   real one is inside: a tall steel-framed shed round the boilers, with steel
   grating galleries at each working level, straight steel stairs between
   them, handrails round the open middle, and the fans and mills on the
   ground. The galleries sit where the facade's floor bands and window
   bands always said they were: 7.6, 14 and 21, windows 1.8-2.4m above each.
   Doors: a 5.5m roll-up door south (toward the hall's north door), a door
   onto the pipe rack from the first gallery (west), a ground door and the
   flue duct east, to the stack. */
const BH = { x0: 29, x1: 83, z0: -96, z1: -68, t: 0.5, h: 28, rt: 0.4 };
const BOILERS = [];                 // the boilers' props, added to P once it exists
const BGAL = [7.6, 14, 21];
const BAND = [[9.4, 11.6], [16.4, 18.6], [23.4, 25.2]];
/* The stack moved 8m south (z -96 -> -88), onto the line of a door in the
   boiler house's east wall, so a corridor and the flue duct run straight
   into it. Jack: "i want to be able to go inside the stack from the
   boiler house". */
const STK = { x: 96, z: -88, ro: 3, ri: 2.5, h: 68 };
const LINK = { z0: -89.5, z1: -86.5 };                        // the ground corridor and the flue duct, 3m wide
const bOps = [
  { face: 'S', a0: 50, a1: 55.5, y0: 0, y1: 5 },                         // the roll-up door
  { face: 'W', a0: -85.2, a1: -82.6, y0: BGAL[0], y1: 11.6 },            // onto the pipe rack
  { face: 'E', a0: LINK.z0, a1: LINK.z1, y0: 0, y1: 3.5 },               // to the stack, on the ground
  { face: 'E', a0: LINK.z0, a1: LINK.z1, y0: BGAL[1], y1: 17.5 },        // and through the access gallery to the stack
  { face: 'W', a0: -81.0, a1: -77.5, y0: BGAL[1], y1: 17.0 },            // (2026-11-30) the coal conveyor gallery arrives here (THE COAL)
];
for (const [y0, y1] of BAND){
  bOps.push({ face: 'N', a0: BH.x0 + 1, a1: BH.x1 - 1, y0, y1, glass: true });
  bOps.push({ face: 'S', a0: BH.x0 + 1, a1: BH.x1 - 1, y0, y1, glass: true });
  /* the ends' bands stop either side of a door that reaches into them */
  const W = y0 === 9.4 ? [[BH.z0 + 1, -85.2], [-82.6, BH.z1 - 1]] : y0 === 16.4 ? [[BH.z0 + 1, -81.0], [-77.5, BH.z1 - 1]] : [[BH.z0 + 1, BH.z1 - 1]];
  const E = y0 === 16.4 ? [[BH.z0 + 1, LINK.z0], [LINK.z1, BH.z1 - 1]] : [[BH.z0 + 1, BH.z1 - 1]];
  for (const [a0, a1] of W) bOps.push({ face: 'W', a0, a1, y0, y1, glass: true });
  for (const [a0, a1] of E) bOps.push({ face: 'E', a0, a1, y0, y1, glass: true });
}
building(BH, bOps, 'bwall', 'boilerroof');
{
  const ix0 = BH.x0 + BH.t, ix1 = BH.x1 - BH.t, iz0 = BH.z0 + BH.t, iz1 = BH.z1 - BH.t;
  /* THE TWO BOILERS (2026-11-22). They were two solid 11 x 14 x 24 m
     blocks. Jack: "the main issue is the two big blocks that doesnt resemble
     or do anything nor can i go inside". A utility boiler is a furnace: a
     tall box of water-wall tubes, clad outside in aluminium lagging and held
     by buckstays - steel bands round it every few metres - with the burners
     on its front wall, the steam drum across the top and the downcomers
     down its corners. Each is now hollow, with the furnace's access door at
     the foot of the side facing the walkway between them: inside, tube
     walls, burner throats glowing on the front wall, the superheater platens
     hanging under the roof, an ash hopper floor - the furnace as it is
     during an outage. Collision is its walls and roof (`boilerwall`, drawn
     by the `boiler` prop). */
  for (const [bx0, bx1, face] of [[36, 47, 'E'], [52, 63, 'W']]){
    const B = { x0: bx0, x1: bx1, z0: -89, z1: -75, t: 0.4, h: 24, rt: 0.6 }, door = { face, a0: -83.2, a1: -80.8, y0: 0, y1: 2.4 };
    building(B, [door], 'boilerwall', 'boilerwall');
    BOILERS.push({ kind: 'boiler', x0: bx0, x1: bx1, z0: -89, z1: -75, h: 24, t: 0.4, rt: 0.6, door });   // props are gathered later (P)
  }
  /* The open middle round them, either side of a walkway bridge between. */
  const voidA = { x0: 33.5, x1: 48.5, z0: -92.5, z1: -71.5 }, voidB = { x0: 50.5, x1: 66, z0: -92.5, z1: -71.5 };
  /* Stairs up the west end, two flights side by side (A west, B east). */
  const A = [ix0, 31.3], Bs = [31.7, 33.5];
  const a0end = steelStair(A[0], A[1], -95, 1, 0, BGAL[0]);              // ground -> 7.6, arriving at -85.25
  const b1end = steelStair(Bs[0], Bs[1], a0end, -1, BGAL[0], BGAL[1]);   // 7.6 -> 14, back to -93.5
  const a2end = steelStair(A[0], A[1], b1end, 1, BGAL[1], BGAL[2]);      // 14 -> 21, out to -84.5
  const stairHole = [
    { x0: A[0], x1: A[1], z0: -95, z1: a0end },
    { x0: Bs[0], x1: Bs[1], z0: b1end, z1: a0end },
    { x0: A[0], x1: A[1], z0: b1end, z1: a2end },
  ];
  /* (2026-11-30, PLAN-new-map.md D11-12) THE BOILERS' FRONT PLATFORMS: at
     every gallery level a grating platform runs from the gallery out across
     the void to each boiler's front (south) wall, railed on its sides and
     along the boiler, where the burners stand out of the casing - so the
     burners are seen close to and cannot be walked into. A caged ladder
     joins each boiler's platforms, up through a hole at the next level.
     And a ladder in the north-east corner goes from the floor up through
     the first gallery. */
  const PF = [[37, 46], [53, 62]], PZ0 = -74.1, PZ1 = -71.5, LADX = (p, i) => i === 1 ? p[0] + 1.0 : p[1] - 1.0;   // the two flights are offset, so each lands on a floor
  const ladHole = (p, i) => ({ x0: LADX(p, i) - 0.55, x1: LADX(p, i) + 0.55, z0: -72.9, z1: PZ1 });
  const NE_HOLE = { x0: 80.4, x1: 81.6, z0: iz0, z1: -94.3 };
  BGAL.forEach((L, i) => {
    for (const r of rectsMinus({ x0: ix0, x1: ix1, z0: iz0, z1: iz1 }, [voidA, voidB, stairHole[i]].concat(i === 0 ? [NE_HOLE] : [])))
      ob(r.x0, r.x1, r.z0, r.z1, L - 0.2, L, 'grating');
    /* Rails round the open middle, standing just inside its edge - open
       where a boiler's platform leaves the south gallery. */
    for (const v of [voidA, voidB]){
      const pf = PF.find(p => p[0] >= v.x0 && p[1] <= v.x1);
      rail(v.x0, v.x1, v.z0, v.z0 + 0.1, L - 0.2);
      rail(v.x0, pf[0], v.z1 - 0.1, v.z1, L - 0.2); rail(pf[1], v.x1, v.z1 - 0.1, v.z1, L - 0.2);
      rail(v.x0, v.x0 + 0.1, v.z0 + 0.1, v.z1 - 0.1, L - 0.2);
      rail(v.x1 - 0.1, v.x1, v.z0 + 0.1, v.z1 - 0.1, L - 0.2);
    }
    for (const p of PF){
      const holes = i > 0 ? [ladHole(p, i)] : [];
      for (const r of rectsMinus({ x0: p[0], x1: p[1], z0: PZ0, z1: PZ1 }, holes)) ob(r.x0, r.x1, r.z0, r.z1, L - 0.2, L, 'grating');
      rail(p[0], p[1], PZ0, PZ0 + 0.1, L);                                          // along the boiler, clear of the burners
      rail(p[0], p[0] + 0.1, PZ0 + 0.1, PZ1, L); rail(p[1] - 0.1, p[1], PZ0 + 0.1, PZ1, L);
      if (i > 0){ const h = ladHole(p, i);                                               // round the ladder's hole, open toward the gallery
        rail(h.x0 - 0.1, h.x0, h.z0, PZ1, L); rail(h.x1, h.x1 + 0.1, h.z0, PZ1, L); rail(h.x0, h.x1, h.z0 - 0.1, h.z0, L); }
    }
  });
  rail(NE_HOLE.x0 - 0.1, NE_HOLE.x0, iz0, NE_HOLE.z1, BGAL[0]); rail(NE_HOLE.x1, NE_HOLE.x1 + 0.1, iz0, NE_HOLE.z1, BGAL[0]);
  BOILERS.push({ kind: 'ladder', x: 81.0, z: iz0 + 0.5, nx: 0, nz: 1, y0: 0, y1: BGAL[0], ex: 0, ez: 1.2 });
  for (const p of PF) for (let i = 0; i < 2; i++)
    BOILERS.push({ kind: 'ladder', x: LADX(p, i + 1), z: -72.2, nx: 0, nz: 1, y0: BGAL[i], y1: BGAL[i + 1], ex: 0, ez: 1.0 });
  /* the boilers' main steam leads come down through the south galleries
     (litBoiler draws them): collision where you can reach them */
  for (const bx of [41.5, 57.5]) for (const sg of [-1, 1])
    ob(bx + sg * 2.2 - 0.4, bx + sg * 2.2 + 0.4, -70.9, -70.1, 10.4, 26.0, 'hidden');
  /* Rails round each stairwell on the floor it comes up through, open on
     the side you step off. Flight A arrives at its north end, B at its south. */
  rail(A[1], A[1] + 0.1, -95, a0end, BGAL[0]);     rail(A[0], A[1], -95.1, -95, BGAL[0]);
  rail(Bs[0] - 0.1, Bs[0], b1end, a0end, BGAL[1]); rail(Bs[0], Bs[1], a0end, a0end + 0.1, BGAL[1]);
  rail(A[1], A[1] + 0.1, b1end, a2end, BGAL[2]);   rail(A[0], A[1], b1end - 0.1, b1end, BGAL[2]);
  /* The ground floor: induced-draught fans and the coal mills, east, and
     the burner feed in front of each boiler. */
  /* (2026-11-30, D11: the plain `machine` boxes become the equipment they
     stood for) two forced-draught fans - scroll housings with their motors -
     and two vertical coal mills on the east side, their pulverised-fuel
     pipes rising to 12.3m and running across to the burner fronts; the
     burner feed header in front of each boiler. */
  ob(70, 76, -93, -88.5, 0, 3.2, 'fan');
  ob(70, 76, -76, -71, 0, 3.2, 'fan');
  ob(77, 81, -84, -79, 0, 4.5, 'coalmill');
  ob(77, 81, -78.5, -73.5, 0, 4.5, 'coalmill');
  ob(37, 46, -73.4, -72.2, 0, 1.2, 'feeder');
  ob(53, 62, -73.4, -72.2, 0, 1.2, 'feeder');
  /* the mills' fuel pipes: up through the first gallery (collision where a
     player on it can touch them), then out of reach to the burners */
  for (const z of [-81.5, -76.0]) ob(78.6, 79.4, z - 0.4, z + 0.4, BGAL[0], 12.0, 'pfpipe');
  BOILERS.push({ kind: 'pfpipes', y: 12.3, mills: [[79, -81.5], [79, -76.0]], burners: [[41.5, -74.6], [57.5, -74.6]], top: 4.5 });
  /* (2026-11-22) and the rest of what stands on a boiler house floor: the
     boiler feed pumps along the north wall, their control panel, the local
     instrument racks, a cable drum and a hose by the walkway. */
  for (const x of [39, 44.5, 54.5, 60]) ob(x - 1.4, x + 1.4, -94.2, -92.4, 0, 1.7, 'pumpset');
  ob(49, 51, -95.4, -94.6, 0, 2.2, 'switch');
  ob(47.6, 48.4, -91, -90, 0, 1.9, 'switch'); ob(50.6, 51.4, -91, -90, 0, 1.9, 'switch');
  /* On the galleries: the rotary air heater on the second, a fan on the third. */
  ob(70, 78, -80, -74, BGAL[1], BGAL[1] + 3, 'airheater');
  ob(72, 76, -94, -91, BGAL[2], BGAL[2] + 2.2, 'fan');
  /* the boiler house, lit (D11: "it reads nearly black"): high-bays under
     the roof over the whole house, and work lamps under every gallery round
     the walls, so each level reads as a lit floor */
  BOILERS.push({ kind: 'highbay', x0: 36, x1: 78, z0: -90, z1: -74, y: BH.h - BH.rt - 0.3, step: 7 });
  for (const L of [BGAL[1], BGAL[2]]){
    BOILERS.push({ kind: 'highbay', x0: 36, x1: 78, z0: -94, z1: -94, y: L - 0.25, step: 7, short: true });
    BOILERS.push({ kind: 'highbay', x0: 36, x1: 78, z0: -70, z1: -70, y: L - 0.25, step: 7, short: true });
  }
  BOILERS.push({ kind: 'highbay', x0: 36, x1: 78, z0: -94, z1: -94, y: BGAL[0] - 0.25, step: 7, short: true });
  BOILERS.push({ kind: 'highbay', x0: 36, x1: 78, z0: -70, z1: -70, y: BGAL[0] - 0.25, step: 7, short: true });
  /* the overhead: the flue ducts from the boilers' tops to the east wall
     (out to the filter house, A2) and the steam pipes on their hangers, all
     above the top gallery's reach (25.1m) */
  BOILERS.push({ kind: 'bhoverhead', x0: BH.x0 + BH.t, x1: BH.x1 - BH.t, z0: BH.z0 + BH.t, z1: BH.z1 - BH.t, roof: BH.h - BH.rt,
                 boilers: [[36, 47], [52, 63]], duct: { z0: -95.5, z1: -91.5, y0: 25.4, y1: 27.4 } });
  /* the walls (D11): bay numbers on the columns, safety signs, fire points */
  BOILERS.push({ kind: 'bhwalls', x0: BH.x0 + BH.t, x1: BH.x1 - BH.t, z0: BH.z0 + BH.t, z1: BH.z1 - BH.t, levels: [0].concat(BGAL) });
}

note('THE LINK TO THE STACK: a corridor on the ground, the flue duct at 14m');
ob(BH.x1, 93.15, LINK.z0 - 0.3, LINK.z0, 0, 3.5, 'shedwall');
ob(BH.x1, 93.15, LINK.z1, LINK.z1 + 0.3, 0, 3.5, 'shedwall');
ob(BH.x1, 93.15, LINK.z0 - 0.3, LINK.z1 + 0.3, 3.5, 3.8, 'shedroof');
/* The flue duct: you walk in it, from the second gallery into the stack. */
ob(BH.x1, 93.15, LINK.z0 - 0.3, LINK.z1 + 0.3, 13.8, 14, 'grating');
ob(BH.x1, 93.15, LINK.z0 - 0.3, LINK.z0, 14, 17.5, 'duct');
ob(BH.x1, 93.15, LINK.z1, LINK.z1 + 0.3, 14, 17.5, 'duct');
ob(BH.x1, 93.15, LINK.z0 - 0.3, LINK.z1 + 0.3, 17.5, 17.8, 'duct');
ob(93.15, 93.7, -88.75, -87.25, 13.8, 14, 'grating');                    // over the stack's wall
ob(93.7, 96.6, -88.75, -87.25, 13.8, 14, 'grating');                    // the landing inside

note('THE STACK: hollow, a door at its foot and the flue opening at 14m');
/* A round wall can only be AXIS-ALIGNED BOXES here, so it is 36 of them,
   each the bounding box of one 10-degree piece of the ring (r 2.5..3). They
   overlap inward by at most a quarter metre at the diagonals, which the
   body's 0.4m never reaches. The four west pieces (160..200 degrees) leave
   the two doorways out. */
for (let i = 0; i < 36; i++){
  const a0 = i * 10 * Math.PI / 180, a1 = (i + 1) * 10 * Math.PI / 180, mid = i * 10 + 5;
  const xs = [], zs = [];
  for (const r of [STK.ri, STK.ro]) for (const a of [a0, a1]){ xs.push(STK.x + r * Math.cos(a)); zs.push(STK.z + r * Math.sin(a)); }
  const ys = (mid > 160 && mid < 200) ? [[3.8, 13.8], [17.8, STK.h]] : [[0, STK.h]];
  for (const [y0, y1] of ys) ob(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), y0, y1, 'stackwall');
}

note('THE SWITCHYARD, south-west: seven portals, a bay of gear under each span, fenced');
/* (2026-11-22) Jack: "why does this look so empty, where are the wires on
   top". It was fourteen lattice legs holding nothing - the conductors over
   them were the `busbars` that also ran on across the site and were taken
   out. Rebuilt as a working outdoor yard:
   - each pair of legs (north row z 78, south row z 94) is a PORTAL: a
     lattice beam across at 12.3-13m, an earth peak on every leg;
   - three phase conductors (z 82 / 86 / 90) run the length of the yard on
     insulator strings under the beams, an earth wire along each row;
   - under every span a BAY: disconnector, three-pole breaker, current
     transformers, each phase dropped from the bus and jumpered through;
   - the line comes IN at the east end from the HV compound's corner tower
     (-24, 40) onto an entry beam along the north row, and goes OUT at the
     west end to a terminal tower outside the wall and on west on pylons;
   - a palisade fence (stops a player, not a shot: MOVE_ONLY), gates to the
     road, the laydown yard and the HV strip, danger signs, two floodlight
     masts, kiosks, cable trench covers.
   Everything overhead is drawn by the `switchyard` prop and is not
   collision. What stands on the ground is a box. */
const SY = { xs: [-110, -96, -82, -68, -54, -40, -26], zN: 78, zS: 94, ph: [82, 86, 90],
             fence: { x0: -114.5, x1: -21.5, z0: 75, z1: 97 },
             gates: { N: [[-112.8, -108.8], [-63, -59]], S: [[-30.5, -26.5]], W: [], E: [[84, 88]] } };
for (const z of [SY.zN, SY.zS]) for (const x of SY.xs) box(x, z, 1.4, 1.4, 13, 'lattice');
for (let i = 0; i < SY.xs.length - 1; i++){
  const xc = (SY.xs[i] + SY.xs[i + 1]) / 2;
  box(xc, 86, 2.2, 8.6, 2.4, 'breaker');                                   // three poles along z, one per phase
  for (const z of SY.ph){ box(xc - 4.2, z, 0.5, 0.5, 2.6, 'hviso'); box(xc + 4.2, z, 0.5, 0.5, 2.6, 'hvct'); }
}
box(-89, 76.45, 2.4, 1.1, 2.2, 'kiosk'); box(-47, 76.45, 2.4, 1.1, 2.2, 'kiosk');
box(-113.2, 95.6, 0.6, 0.6, 16, 'mast'); box(-22.8, 76.4, 0.6, 0.6, 16, 'mast');
{ const F = SY.fence, FH = 2.6, t = 0.05, runs = (a0, a1, gs) => {
    const o = []; let a = a0; for (const [g0, g1] of gs.slice().sort((p, q) => p[0] - q[0])){ o.push([a, g0]); a = g1; } o.push([a, a1]); return o; };
  SY.runs = [];
  for (const [a, b] of runs(F.x0, F.x1, SY.gates.N)){ ob(a, b, F.z0 - t, F.z0 + t, 0, FH, 'palisade'); SY.runs.push([a, F.z0, b, F.z0]); }
  for (const [a, b] of runs(F.x0, F.x1, SY.gates.S)){ ob(a, b, F.z1 - t, F.z1 + t, 0, FH, 'palisade'); SY.runs.push([a, F.z1, b, F.z1]); }
  for (const [a, b] of runs(F.z0 + t, F.z1 - t, SY.gates.W)){ ob(F.x0 - t, F.x0 + t, a, b, 0, FH, 'palisade'); SY.runs.push([F.x0, a, F.x0, b]); }
  for (const [a, b] of runs(F.z0 + t, F.z1 - t, SY.gates.E)){ ob(F.x1 - t, F.x1 + t, a, b, 0, FH, 'palisade'); SY.runs.push([F.x1, a, F.x1, b]); }
  SY.fh = FH;
}
BOILERS.push({ kind: 'switchyard', xs: SY.xs, zN: SY.zN, zS: SY.zS, ph: SY.ph, fh: SY.fh, runs: SY.runs,
  kiosks: [[-89, 77.0], [-47, 77.0]],
  /* in from the compound's north-east corner tower, onto a beam along the
     north row between the last two portals; out from the west portal to a
     terminal tower 40m beyond the wall (lighting.js draws that tower and
     the pylons after it in the far world from these same numbers) */
  entry: { tx: -24, tz: 40, th: 26, xs: [-37, -33, -29], x0: -40, x1: -26 },
  exit: { x: -150, z: 86, y: 17.6, peak: 21.5 } });

/* (2026-11-30) the oil tanks are in their own compound now (THE OIL COMPOUND) */

note('THE QUAY, south-east: the intake house and the screens');
/* Jack: "the three buildings behind the office i want those to have
   indoors too". The intake house (the pumps that draw cooling water) and
   two workshops, now hollow: clad walls on a concrete base, a door facing
   the office, a high window band, and what each would hold. */
building({ x0: 25, x1: 55, z0: 99, z1: 109, t: 0.3, h: 4, rt: 0.3 }, [
  { face: 'N', a0: 38, a1: 40.4, y0: 0, y1: 2.6 },
  { face: 'E', a0: 102, a1: 104.4, y0: 0, y1: 2.6 },
  { face: 'N', a0: 26, a1: 37, y0: 2.8, y1: 3.4, glass: true }, { face: 'N', a0: 41.4, a1: 54, y0: 2.8, y1: 3.4, glass: true },
  { face: 'S', a0: 26, a1: 54, y0: 2.8, y1: 3.4, glass: true },
], 'shedwall', 'intakeroof');
for (const x of [30, 36, 44, 50]) ob(x - 1.2, x + 1.2, 104.6, 106.2, 0, 1.4, 'machine');   // the pumps
ob(27, 53, 107.2, 108.4, 0, 1.2, 'pipe');                                                  // and their header
building({ x0: 71, x1: 85, z0: 99.5, z1: 108.5, t: 0.3, h: 5, rt: 0.3 }, [
  { face: 'N', a0: 75, a1: 79, y0: 0, y1: 3.6 },
  { face: 'N', a0: 72, a1: 74, y0: 2.4, y1: 3.6, glass: true }, { face: 'N', a0: 80, a1: 84, y0: 2.4, y1: 3.6, glass: true },
  { face: 'S', a0: 72, a1: 84, y0: 2.6, y1: 3.8, glass: true },
], 'shedwall', 'shedroof');
ob(71.3, 72.3, 101, 108.2, 0, 2.4, 'machine');                                             // racking along the west wall
ob(78, 83, 106.6, 108.2, 0, 0.9, 'desk');                                                  // the workbench
ob(80, 81.2, 102, 103.2, 0, 1.2, 'crate'); ob(81.4, 82.6, 102, 103.2, 0, 1.2, 'crate');
box(10, 108, 8, 5, 2.2, 'gear');

note('The step-up transformers, between the hall and the compound, round the\n' +
     '      resupply — the one piece of ground every route crosses');
box(-14, -11, 7, 5.5, 3.2, 'transformer');
box(-14, 11, 7, 5.5, 3.2, 'transformer');
/* No blast wall of their own: the switchyard's east wall stands right
   behind them and is the blast wall. There used to be one at x -24, placed
   when that ground was open yard - once the compound sat over it, it stood
   4.7m INSIDE the switchyard behind its main gate and ran straight through
   a kiosk. The probe found it as a ledge beside a cabinet. */

/* Cover on ground that is ACTUALLY open. This list was written for the
   first outdoor layout, before the switchyard and the boiler house moved
   onto that ground, and it was never revisited - so pipe bridges ran
   through the compound walls, through capacitor racks, through a
   transmission tower and through the corner of the boiler house, and two
   stood inside the turbine hall. Eleven boxes interpenetrating, found by
   testing every pair of drawn boxes for overlap rather than by looking.
   Every one of these is checked against everything else on the site. */
note('and cover on the open ground, so it is crossable - checked against\n' +
     '      everything else, because the first list ran through half the site');
for (const [x, z, w, d, h] of [
  [-12, -35, 3, 12, 2.6], [-12, 35, 3, 12, 2.6],   // the yard between hall and switchyard
  /* (2026-11-30) the pipe at (8, -75) is gone: the coal transfer tower stands there */
  [-62, -56, 16, 3, 2.2],                           // outside the switchyard's north gate
  [-60, 60, 7, 7, 3.0], [20, 70, 16, 3, 2.2],       // south, toward the quay
  [-50, -112, 16, 3, 2.2], [0, -112, 16, 3, 2.2],   // the north fence line
]) box(x, z, w, d, h, 'pipe');

/* STAGE 4 (2026-11-16): pipe racks from the boiler house into the cooling
   towers, as every aerial reference has them. The pipes are props at 7m,
   out of reach; the LEGS stand on the ground, so they are real boxes
   (mat 'column': footing plus steel, already known to the floor shader,
   the minimap and the flat look). Each leg was placed clear of the basins
   (18m+ from a tower's centre against a 13m basin) and of every box. */
note('pipe racks into the towers: legs are collision, the pipes overhead');
const RACK_Z = -84, RACK_Y = 6.6;
for (const x of [-56, -48, -42, -6, 2, 10, 18, 26])
  for (const dz of [-1.2, 1.2]) box(x, RACK_Z + dz, 0.45, 0.45, RACK_Y, 'column');
/* STANDING ON THE PIPES (2026-11-21). Jack: "i want to be able to climb the
   ladders and stand on the pips". Each rack gets a walking surface the
   width of its frame, from the beams (6.6) to the crowns of the pipes
   (7.6 - the biggest lagged line stands 12cm proud of it), stopping where
   the pipes enter the tower shells and, for the east rack, at the boiler
   house wall - where a door on the first gallery opens onto it. Drawn by
   the rack itself, so the box is `pipewalk`, which draws nothing. */
ob(-65.6, -32.4, RACK_Z - 1.4, RACK_Z + 1.4, RACK_Y, RACK_Y + 1.0, 'pipewalk');
ob(-15.6, 29, RACK_Z - 1.4, RACK_Z + 1.4, RACK_Y, RACK_Y + 1.0, 'pipewalk');
/* And the two pipe bridges over the north road: three lagged lines at
   9.5m, crowns at 9.82, truss under them - from the boiler house wall to
   the hall's. */
for (const bx of [40, 66]) ob(bx - 1.45, bx + 1.45, -68, -60.5, 8.75, 9.82, 'pipewalk');

note('a workshop or two');
/* Jack (2026-11-21): "for that one small room beside the cooling towers i
   want that to be indoors". It is the cooling water's dosing house - what
   stands next to a real tower: dosing pumps, chemical tanks in a bund, a
   panel, a bench. Hollow now, the same way as the quay buildings: a door
   north toward the towers, a door east toward the site, a high window
   band, the same 14 x 12 x 7 footprint it always had. */
building({ x0: -107, x1: -93, z0: -66, z1: -54, t: 0.3, h: 7, rt: 0.3 }, [
  { face: 'N', a0: -102, a1: -98, y0: 0, y1: 3.6 },
  { face: 'E', a0: -61.2, a1: -58.8, y0: 0, y1: 2.6 },
  { face: 'N', a0: -106, a1: -103, y0: 4.4, y1: 5.6, glass: true }, { face: 'N', a0: -97, a1: -94, y0: 4.4, y1: 5.6, glass: true },
  { face: 'S', a0: -106, a1: -94, y0: 4.4, y1: 5.6, glass: true },
  { face: 'W', a0: -64, a1: -56, y0: 4.4, y1: 5.6, glass: true },
], 'shedwall', 'shedroof');
ob(-106.7, -102.4, -56.6, -54.3, 0, 0.45, 'concrete');                                       // the bund...
ob(-106.4, -104.6, -56.2, -54.6, 0.45, 2.6, 'machine'); ob(-104.3, -102.7, -56.2, -54.6, 0.45, 2.6, 'machine');   // ...and its two tanks
for (const x of [-99.5, -96.5]) ob(x - 0.7, x + 0.7, -56, -54.6, 0, 1.2, 'machine');        // the dosing pumps
ob(-100.6, -95.4, -54.9, -54.3, 1.2, 1.8, 'pipe');                                           // and their header, sitting on the pumps (it floated 0.4m above them)
ob(-106.7, -105.9, -63.5, -59, 0, 2.2, 'switch');                                            // the panel, on the west wall
/* (2026-12-04, Jack) the bench and the crate are gone: a weapon station
   stands in the north-east corner instead (THE WEAPON STATIONS, below) */
/* The tall workshop: a mezzanine store at 3.2m, up a ladder. */
building({ x0: 93, x1: 107, z0: 94, z1: 106, t: 0.3, h: 7, rt: 0.3 }, [
  { face: 'N', a0: 98, a1: 102, y0: 0, y1: 4.5 },
  { face: 'N', a0: 94, a1: 97, y0: 4.6, y1: 5.8, glass: true }, { face: 'N', a0: 103, a1: 106, y0: 4.6, y1: 5.8, glass: true },
  { face: 'S', a0: 94, a1: 106, y0: 4.6, y1: 5.8, glass: true },
], 'shedwall', 'shedroof');
ob(93.3, 100, 101, 105.7, 3.0, 3.2, 'grating');                                            // the mezzanine
rail(93.3, 96, 100.9, 101, 3.2); rail(97, 100, 100.9, 101, 3.2);                           // with a gap at the ladder
rail(100, 100.1, 100.9, 105.7, 3.2);
ob(94, 95.2, 103, 104.2, 3.2, 4.4, 'crate'); ob(95.6, 96.8, 103.5, 104.7, 3.2, 4.4, 'crate');
ob(103, 106.6, 103.4, 105.6, 0, 0.9, 'desk');                                               // workbench
ob(101, 102.2, 96, 97.2, 0, 1.2, 'crate'); ob(104, 106.6, 96.5, 98.5, 0, 1.6, 'machine');   // a lathe

/* ===================================================================== */
/* THE OFFICES: a real three-storey office block (2026-11-21)            */
/* ===================================================================== */
/* Jack: "a real indoor office, whereby it has three levels". Built to the
   numbers real ones are built to: a 12m-deep plan (window to window 12-15m
   is the usual range), floor to floor 3.9m with a 0.3m slab (3.6m clear,
   a little over the usual 2.75-3m, because there is no suspended ceiling
   here to hide the services in), a ribbon of glazing over a 0.9m sill, two
   switch-back escape stairs, one at each end, with 22 risers of 0.177m and
   0.28m treads a storey, a central lift and toilet core, a double-height
   lobby facing the road, glass meeting rooms and open-plan desks.

   WHERE: south of the hall, between the two busbar rows (z 78 and z 94,
   11m up, the whole width of the site) - so the block is 12m deep and the
   roof can stand higher than the conductors without touching them.

   Every box is placed by its FACES (ob), not its centre: the edges are
   what has to butt, and a centre rounded to 2 places moved them 5mm. */
note('THE OFFICES, south of the hall: three storeys, two stairs, a lobby');
const OX0 = 55, OX1 = 95, OZ0 = 80, OZ1 = 92, OT = 0.3;          // footprint, wall thickness
const FF = 3.9, SLAB = 0.3, STH = FF - SLAB;                      // floor to floor, slab, storey wall
const LV = [0, FF, 2 * FF], ROOFY = 3 * FF;                       // floor levels; top of the roof slab
const RISE = FF / 22, GOING = 0.28;
const SILL = 0.9, HEAD = 3.3, DOORH = 2.7, GT = 0.06;             // window band, door head, glass
/* The roof first, so the plan draws everything inside over it. */
ob(OX0, OX1, OZ0, OZ1, ROOFY - SLAB, ROOFY, 'roofslab');
ob(OX0, OX1, OZ0, OZ0 + OT, ROOFY, ROOFY + 0.9, 'parapet');
ob(OX0, OX1, OZ1 - OT, OZ1, ROOFY, ROOFY + 0.9, 'parapet');
ob(OX0, OX0 + OT, OZ0 + OT, OZ1 - OT, ROOFY, ROOFY + 0.9, 'parapet');
ob(OX1 - OT, OX1, OZ0 + OT, OZ1 - OT, ROOFY, ROOFY + 0.9, 'parapet');

/* A facade, one storey of it. `along` is 'x' (north and south faces) or
   'z' (the ends); t0..t1 is the wall's thickness across it. A window run
   is a sill, a head, mullions every 3m or so and glass between them, set
   in the middle of the wall. A door is just its head. */
function facade(along, t0, t1, a0, a1, kind, L){
  const B = (p0, p1, y0, y1, mat, u0, u1) => along === 'x'
    ? ob(p0, p1, u0 != null ? u0 : t0, u1 != null ? u1 : t1, y0, y1, mat)
    : ob(u0 != null ? u0 : t0, u1 != null ? u1 : t1, p0, p1, y0, y1, mat);
  if (kind === 'solid'){ B(a0, a1, L, L + STH, 'facade'); return; }
  if (kind === 'door'){ B(a0, a1, L + DOORH, L + STH, 'facade'); return; }
  B(a0, a1, L, L + SILL, 'facade');
  B(a0, a1, L + HEAD, L + STH, 'facade');
  const MW = 0.3, n = Math.max(1, Math.ceil((a1 - a0) / 3)), pw = (a1 - a0 - (n - 1) * MW) / n, mid = (t0 + t1) / 2;
  for (let i = 0; i < n; i++){
    const p0 = a0 + i * (pw + MW), p1 = p0 + pw;
    B(p0, p1, L + SILL, L + HEAD, 'glass', mid - GT / 2, mid + GT / 2);
    if (i < n - 1) B(p1, p1 + MW, L + SILL, L + HEAD, 'facade');
  }
}
const W = 'win', S = 'solid';
const NORTH = (s) => [[55, 55.6, S], [55.6, 72.7, W], [72.7, 73, S], [73, 77, s === 0 ? 'door' : W],
                      [77, 77.3, S], [77.3, 94.4, W], [94.4, 95, S]];               // the entrance, facing the road
const SOUTH = (s) => [[55, 59.55, S], [59.55, 72, W], [72, 80, S], [80, 81.9, s === 0 ? 'door' : W],
                      [81.9, 82.2, S], [82.2, 90.45, W], [90.45, 95, S]];           // a back door beside the core
const ENDS  = () => [[OZ0 + OT, 85, W], [85, OZ1 - OT, S]];                         // stairs behind the solid half

/* A switch-back stair core. `X(u0, u1)` maps the core's own across-axis
   (0 at the end wall, 4 at its inner wall) to world x, so one function
   builds both ends. Flight A climbs south from the landing, the half
   landing turns you, flight B climbs north back to the next floor. */
const CZN = 85, CZL = 86.85, CZM = CZL + 10 * GOING;   // north wall, landing edge, half landing edge (89.65)
function stairCore(X){
  const part = (u0, u1, z0, z1, y0, y1, mat) => { const [a, b] = X(u0, u1); ob(a, b, z0, z1, y0, y1, mat); };
  part(1.85, 2.15, CZL, CZM, 0, ROOFY - SLAB, 'core');                   // the wall between the flights, full height
  LV.forEach((L, s) => {
    part(0, 2.3, CZN, CZN + 0.25, L, L + STH, 'core');                   // north wall, with its door
    part(3.9, 4.25, CZN, CZN + 0.25, L, L + STH, 'core');
    part(2.3, 3.9, CZN, CZN + 0.25, L + 2.4, L + STH, 'core');
    part(4.0, 4.25, CZN + 0.25, OZ1 - OT, L, L + STH, 'core');           // inner wall
    if (s === LV.length - 1){                                            // top floor: no flight up, a rail over the drop
      part(0, 1.85, CZL - 0.1, CZL, L, L + 1.1, 'rail');
      return;
    }
    for (let k = 1; k <= 10; k++){                                       // flight A
      const top = L + k * RISE, z0 = CZL + (k - 1) * GOING;
      part(0, 1.85, z0, z0 + GOING, Math.max(L, top - 0.2), top, 'tread');
    }
    part(0, 4.0, CZM, OZ1 - OT, L + 11 * RISE - SLAB, L + 11 * RISE, 'slab');   // half landing
    for (let j = 1; j <= 10; j++){                                       // flight B
      const top = L + (11 + j) * RISE, z1 = CZM - (j - 1) * GOING;
      part(2.15, 4.0, z1 - GOING, z1, top - 0.2, top, 'tread');
    }
  });
}
stairCore((u0, u1) => [OX0 + OT + u0, OX0 + OT + u1]);                    // west
stairCore((u0, u1) => [OX1 - OT - u1, OX1 - OT - u0]);                    // east, mirrored

/* The lift and the toilets: one closed core against the back wall. */
ob(72, 80, 88.4, OZ1 - OT, 0, ROOFY - SLAB, 'core');

/* A cluster of four desks with a screen down the middle: knee-high cover,
   and the screen is a raised box standing on the desks. */
const desks = (cx, cz, L) => {
  ob(cx - 1.6, cx + 1.6, cz - 0.8, cz + 0.8, L, L + 0.75, 'desk');
  ob(cx - 1.6, cx + 1.6, cz - 0.025, cz + 0.025, L + 0.75, L + 1.25, 'screen');
};
/* A glass meeting room in the east bay, against the back wall. */
const meeting = (L) => {
  ob(82.2, 82.26, 87, OZ1 - OT, L, L + STH, 'glass');                    // west side
  ob(82.26, 83.0, 87, 87.06, L, L + STH, 'glass');                        // front, either side of the door
  ob(84.2, 90.45, 87, 87.06, L, L + STH, 'glass');
  ob(83.0, 84.2, 87, 87.06, L + 2.4, L + STH, 'glass');                   // over the door
  ob(84.2, 88.6, 88.6, 90.2, L, L + 0.75, 'desk');                         // the table
};

/* The desk clusters on each floor (2026-11-30: the first floor's west bay is
   drawing desks and managers' offices, the top floor's a training room). */
const OFFICE_CLUSTERS = (s) => s === 0 ? [[62.4, 83.2], [66.2, 83.2], [84.0, 83.0], [87.8, 83.0]] : [[84.0, 83.0], [87.8, 83.0]];   // (2026-12-03) the ground floor's back two went for the server room
LV.forEach((L, s) => {
  for (const [a0, a1, k] of NORTH(s)) facade('x', OZ0, OZ0 + OT, a0, a1, k, L);
  for (const [a0, a1, k] of SOUTH(s)) facade('x', OZ1 - OT, OZ1, a0, a1, k, L);
  for (const [a0, a1, k] of ENDS())  { facade('z', OX0, OX0 + OT, a0, a1, k, L); facade('z', OX1 - OT, OX1, a0, a1, k, L); }
  if (s > 0){
    /* The floor: the whole footprint less the two stairwells, the core and
       (on the first floor) the void over the lobby. */
    const holes = [
      { x0: OX0 + OT, x1: OX0 + OT + 4, z0: CZL, z1: OZ1 - OT },
      { x0: OX1 - OT - 4, x1: OX1 - OT, z0: CZL, z1: OZ1 - OT },
      { x0: 72, x1: 80, z0: 88.4, z1: OZ1 - OT },
    ];
    if (s === 1) holes.push({ x0: 68, x1: 82, z0: OZ0 + OT, z1: 84.5 });
    for (const r of rectsMinus({ x0: OX0, x1: OX1, z0: OZ0, z1: OZ1 }, holes)) ob(r.x0, r.x1, r.z0, r.z1, L - SLAB, L, 'slab');
  }
  meeting(L);
  for (const [cx, cz] of OFFICE_CLUSTERS(s)) desks(cx, cz, L);
  if (s === 0){                                                          // the lobby: reception and seats
    ob(73, 77, 85.6, 86.4, 0, 1.1, 'counter');
    ob(69, 71.4, 81.4, 82, 0, 0.45, 'bench');
    ob(78.6, 81, 81.4, 82, 0, 0.45, 'bench');
  }
  if (s === 1){                                                          // a glass balustrade round the void
    ob(68, 82, 84.5, 84.56, L, L + 1.1, 'glass');
    ob(67.94, 68, OZ0 + OT, 84.5, L, L + 1.1, 'glass');
    ob(82, 82.06, OZ0 + OT, 84.5, L, L + 1.1, 'glass');
  }
  /* (2026-11-30, PLAN-new-map.md D13: "not like how an office would look
     in a power station") each floor gets what a station's admin block has:
     GROUND - the lobby: speed gates either side of reception;
     FIRST - engineering: drawing desks and plan chests, glass managers'
     offices along the back; TOP - a training room in the west bay and a
     break room with lockers and a kitchenette over the lobby. */
  if (s === 0){
    for (const x of [68.4, 69.65, 70.9, 72.15, 77.85, 79.1, 80.35, 81.6]) ob(x - 0.125, x + 0.125, 84.6, 86.0, 0, 1.0, 'turnstile');
    ob(80.0, 80.5, 89.3, 90.9, 0, 1.9, 'pperack');
  }
  if (s === 1){
    for (const x of [61.4, 64.0, 66.6]) ob(x - 0.8, x + 0.8, 81.7, 82.7, L, L + 1.0, 'drawdesk');
    for (const x of [61.4, 64.0]) ob(x - 0.65, x + 0.65, 83.65, 84.55, L, L + 0.9, 'planchest');
    /* two glass offices against the back wall, doors on the front */
    const FZ = 87.2;
    ob(59.55, 61.0, FZ, FZ + 0.06, L, L + STH, 'glass'); ob(62.0, 65.2, FZ, FZ + 0.06, L, L + STH, 'glass'); ob(66.2, 68.2, FZ, FZ + 0.06, L, L + STH, 'glass');
    for (const x0 of [61.0, 65.2]) ob(x0, x0 + 1.0, FZ, FZ + 0.06, L + 2.4, L + STH, 'glass');
    ob(63.97, 64.03, FZ + 0.06, OZ1 - OT, L, L + STH, 'glass'); ob(68.14, 68.2, FZ + 0.06, OZ1 - OT, L, L + STH, 'glass');
    for (const cx of [61.8, 66.1]){ ob(cx - 0.8, cx + 0.8, 89.9, 90.7, L, L + 0.75, 'desk'); ob(cx - 0.27, cx + 0.27, 90.8, 91.34, L, L + 0.95, 'chairn'); }
    for (const x of [63.6, 67.8]) ob(x - 0.25, x + 0.25, 87.4, 87.95, L, L + 1.32, 'cabinet');
  }
  if (s === 2){
    for (const x of [61.6, 63.9, 66.2]){ ob(x - 0.35, x + 0.35, 85.4, 89.0, L, L + 0.75, 'desk');
      for (const z of [85.9, 87.2, 88.5]) ob(x + 0.38, x + 0.92, z - 0.27, z + 0.27, L, L + 0.95, 'chaire'); }
    ob(72.4, 79.6, 87.75, 88.4, L, L + 0.92, 'kitchen');
    for (const x of [70.5, 74.0, 77.5]){ ob(x - 0.6, x + 0.6, 82.0, 83.2, L, L + 0.75, 'table');
      for (const [dz, k] of [[-0.95, 'chairn'], [0.95, 'chair']]) ob(x - 0.27, x + 0.27, 82.6 + dz - 0.27, 82.6 + dz + 0.27, L, L + 0.95, k); }
    for (let i = 0; i < 6; i++) ob(68.4 + i * 0.5, 68.9 + i * 0.5, 85.8, 86.3, L, L + 1.9, 'locker');
  }
});
/* THE SERVER ROOM (2026-12-03, PLAN-power-station-mission.md: "a server
   room on the ground floor by the lobby"). The back of the west bay,
   x 59.55..68, z 86.2..91.7, walled off from the desks with a door onto the
   lobby: two rows of racks facing a cold aisle that runs from the door, the
   cooling unit in the corner, and the terminal where the office's data is
   downloaded (MISSION.sites, the 30s hold). */
const SRV = { x0: OX0 + OT + 4.25, x1: 68, z0: 86.2, z1: OZ1 - OT, door: [87.6, 88.8] };
{
  const W = 0.25, H = STH;
  ob(SRV.x0, SRV.x1, SRV.z0, SRV.z0 + W, 0, H, 'core');                                   // north wall, to the desks
  ob(SRV.x1 - W, SRV.x1, SRV.z0 + W, SRV.door[0], 0, H, 'core');                          // east wall, to the lobby: the door,
  ob(SRV.x1 - W, SRV.x1, SRV.door[0], SRV.door[1], DOORH, H, 'core');
  ob(SRV.x1 - W, SRV.x1, SRV.door[1], 89.2, 0, H, 'core');
  ob(SRV.x1 - W, SRV.x1, 89.2, 90.6, 0, 1.0, 'core'); ob(SRV.x1 - W, SRV.x1, 89.2, 90.6, 2.2, H, 'core');   // a vision panel
  ob(SRV.x1 - 0.155, SRV.x1 - 0.095, 89.2, 90.6, 1.0, 2.2, 'glass');
  ob(SRV.x1 - W, SRV.x1, 90.6, SRV.z1, 0, H, 'core');
  for (let i = 0; i < 9; i++){ const x = 60.2 + i * 0.6;
    ob(x, x + 0.6, 87.45, 88.35, 0, 2.1, 'srack');                                        // row A, fronts to the aisle (south)
    ob(x, x + 0.6, 89.55, 90.45, 0, 2.1, 'srackn'); }                                     // row B, fronts north
  ob(60.2, 65.6, 87.6, 88.2, 2.75, 2.8, 'srtray'); ob(60.2, 65.6, 89.7, 90.3, 2.75, 2.8, 'srtray');
  ob(66.3, 67.65, 90.3, 91.6, 0, 2.0, 'crac');
  ob(66.2, 67.6, 86.55, 87.25, 0, 0.75, 'desk'); ob(66.45, 67.35, 86.62, 86.67, 0.75, 1.2, 'screen');   // the terminal
}
/* DRESSING THE OFFICES (2026-11-23, the Saltline list): what an open-plan
   floor actually holds besides desks - a chair at every place, the meeting
   table's chairs, filing cabinets, a printer and a water cooler by the
   core, plants. Placed by `place`, which refuses anything that would stand
   in another box at a shared height and says so. */
let PLACED = 0, REFUSED = 0;
function place(kind, x0, x1, z0, z1, y0, h){
  for (const o of out){
    if (o.note) continue;
    const oy = o.y || 0;
    if (x1 > o.x - o.w / 2 + 0.01 && x0 < o.x + o.w / 2 - 0.01 && z1 > o.z - o.d / 2 + 0.01 && z0 < o.z + o.d / 2 - 0.01 &&
        y0 < oy + o.h - 0.01 && oy < y0 + h - 0.01){
      console.log(`  office refused: ${kind} at ${((x0 + x1) / 2).toFixed(1)},${((z0 + z1) / 2).toFixed(1)} y${y0} hits ${o.mat} at ${o.x},${o.z}`); REFUSED++; return false; }
  }
  ob(x0, x1, z0, z1, y0, y0 + h, kind); PLACED++; return true;
}
const sq = (kind, x, z, w, d, y0, h) => place(kind, x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, h);
LV.forEach((L, s) => {
  const clusters = OFFICE_CLUSTERS(s);
  /* 'chairn' has its back to the north (-z): the chairs on a desk's north side face south, into it */
  for (const [cx, cz] of clusters) for (const dx of [-0.8, 0.8]) for (const dz of [-1.15, 1.15]) sq(dz < 0 ? 'chairn' : 'chair', cx + dx, cz + dz, 0.55, 0.55, L, 0.95);
  for (const x of [85.0, 86.4, 87.8]) for (const z of [88.12, 90.66]) sq(z < 89 ? 'chairn' : 'chair', x, z, 0.5, 0.5, L, 0.95);   // the meeting table
  for (const z of [81.0, 81.55]) sq('cabinet', 59.95, z, 0.5, 0.55, L, 1.32);                                  // filing, west bay
  for (const z of [81.0, 81.55]) sq('cabinet', 90.7, z, 0.5, 0.55, L, 1.32);                                   // and east
  sq('printer', 71.0, 89.9, 0.7, 0.55, L, 1.0);                                                               // by the core
  sq('cooler', 80.55, 88.9, 0.36, 0.36, L, 1.15);
  for (const [x, z] of [[56.0, 80.95], [94.0, 80.95], [69.0, 91.2], [82.6, 86.5]]) sq('plant', x, z, 0.5, 0.5, L, 1.25);
});
console.log(`  office dressing: ${PLACED} placed, ${REFUSED} refused`);

/* ===================================================================== */
const P = M.MAPS.powerstation.props.map(p => {
  const q = Object.assign({}, p);
  if (q.x != null) q.x += HALL_DX;
  if (q.kind === 'reactor') Object.assign(q, { rail: 10.45, gap: 1.65 });       // THE CENTRE GENERATOR
  if (q.kind === 'crane' || q.kind === 'truss' || q.kind === 'tray') {
    q.x0 = HX0; q.x1 = HX1; q.z0 = HZ0; q.z1 = HZ1; q.h = HH;
    if (q.kind === 'truss') q.x = (HX0 + HX1) / 2;
  }
  return q;
});
P.push({ kind: 'hallroof', x0: HX0 - HW, x1: HX1 + HW, z0: HZ0 - HW, z1: HZ1 + HW, y: HH });
P.push(...BOILERS, ...P_LATE);                 // the two furnaces (THE TWO BOILERS), and the switchyard's overhead (THE SWITCHYARD)
/* The hall's own light (2026-11-22): high-bay lamps every 12m under the
   roof, where the crane leaves room. Until now the hall had no fittings at
   all and was lit, unseen, by the sky through a roof the bake could not
   see; now its roof is solid to the light but for the rooflights, and
   these light it (lighting.js litPanelLights). */
P.push({ kind: 'highbay', x0: HX0 + 6, x1: HX1 - 6, z0: HZ0 + 6, z1: HZ1 - 6, y: HH - 1.2, step: 12 });
P.push({ kind: 'coolingtower', x: -74, z: -90, basin: 13, basinH: 2.6, beam: +shellR(5.6).toFixed(2), n: 9, y0: 5.6, y1: 33, rt: RT, yt: YT, a: AA ,
         door: { a: 0, half: 0.95 },
         rim: { y: 33.5, half: 0.7, rail: 1.1, gateA: +Math.atan2(-0.93, -0.36).toFixed(4), gate: 0.75 } });
P.push({ kind: 'coolingtower', x: -24, z: -90, basin: 13, basinH: 2.6, beam: +shellR(5.6).toFixed(2), n: 9, y0: 5.6, y1: 33, rt: RT, yt: YT, a: AA ,
         door: { a: 0, half: 0.95 },
         rim: { y: 33.5, half: 0.7, rail: 1.1, gateA: +Math.atan2(-0.93, -0.36).toFixed(4), gate: 0.75 } });
/* The stack, hollow (see THE STACK above): its wall is drawn as a ring
   with the two west doorways left out, matching the 36 boxes. */
P.push({ kind: 'stack', x: STK.x, z: STK.z, r: STK.ro, ri: STK.ri, h: STK.h, n: 9,
         doors: [[160, 200, 0, 3.8], [160, 200, 13.8, 17.8]] });
/* Overhead plant (stage 4). The rack pipes run INTO the tower shells at 7m,
   where the shell's radius is 10.15 - so from x -15.8 / -32.2 / -65.8 at
   z -84. Two pipe bridges carry steam over the north road from the boiler
   house into the hall at 9.5m; a flue duct joins the boiler house to the
   stack at 16-20m. None of it is reachable and none of it is a floor. */
P.push({ kind: 'piperack', x0: -61, x1: -37, px0: -65.8, px1: -32.2, z: RACK_Z, y: RACK_Y, legs: [-56, -48, -42] });
P.push({ kind: 'piperack', x0: -11, x1: 29, px0: -15.8, px1: 29, z: RACK_Z, y: RACK_Y, legs: [-6, 2, 10, 18, 26] });
P.push({ kind: 'pipebridge', x: 40, z0: -68, z1: -60, y: 9.5, rise: 25 });
P.push({ kind: 'pipebridge', x: 66, z0: -68, z1: -60, y: 9.5, rise: 25 });   // between the boiler house's columns (62.75, 69.5); at 68 its risers grazed one
/* The offices' ceiling lights: under the first-floor slab, the second, and
   the roof. Kept out of both stairwells and the core; the lowest also
   skips the void over the lobby (the panels there are the next ceiling up). */
P.push({ kind: 'ceilinglights', x0: OX0 + OT, x1: OX1 - OT, z0: OZ0 + OT, z1: OZ1 - OT,
         levels: [LV[1] - SLAB, LV[2] - SLAB, ROOFY - SLAB],
         holes: [[OX0 + OT, OX0 + OT + 4.25, CZN, OZ1], [OX1 - OT - 4.25, OX1 - OT, CZN, OZ1], [72, 80, 88.4, OZ1]],
         extra: [[[68, 82, OZ0, 84.5]]] });
/* THE MISSION'S PLACES (2026-12-03, PLAN-power-station-mission.md; mission
   mode only). Take the mission and copy the data at the shift supervisor's
   desk in the east control room; five pieces of data round the site, two of
   them a 30s download (hold H), three a quick grab (press H). Each place is
   where you stand to use it (x, y = the floor, z); `vy` is how high the
   thing itself sits above that floor, `ry` which way it faces. */
/* THE EXIT TUNNEL (Jack, 2026-12-03: mission mode). Behind the west cooling
   tower, against the north boundary: a concrete culvert portal whose tunnel
   runs on under the wall and out of the site. A team with no keycard leaves
   this way; ONE team only, then its steel gate comes down. The floor cannot
   go below 0, so the portal is a box structure against the wall and its
   interior reads as the tunnel going on (the `exittunnel` prop draws the
   dark, the ribs, the lamps and the EXIT sign). */
const XT = { x0: -77.6, x1: -70.4, z0: -119, z1: -107, wt: 0.6, h: 3.4, top: 4.4 };
ob(XT.x0, XT.x0 + XT.wt, XT.z0, XT.z1, 0, XT.top, 'tunnelwall');
ob(XT.x1 - XT.wt, XT.x1, XT.z0, XT.z1, 0, XT.top, 'tunnelwall');
ob(XT.x0 + XT.wt, XT.x1 - XT.wt, XT.z0, XT.z1 - 0.4, XT.h, XT.h + 0.5, 'tunnelroof');
ob(XT.x0 + XT.wt, XT.x1 - XT.wt, XT.z1 - 0.4, XT.z1, XT.h, XT.top, 'tunnelwall');         // the headwall over the mouth
ob(XT.x0 - 2.0, XT.x0, XT.z1 - 0.4, XT.z1, 0, 1.6, 'tunnelwall');                          // wing walls
ob(XT.x1, XT.x1 + 2.0, XT.z1 - 0.4, XT.z1, 0, 1.6, 'tunnelwall');
P.push({ kind: 'exittunnel', x0: XT.x0 + XT.wt, x1: XT.x1 - XT.wt, z0: XT.z0, z1: XT.z1, h: XT.h, top: XT.top });
/* THE WEAPON STATIONS (2026-12-04, Jack: "for the mission mode, there would
   be ... station for the player to buy weapons, three for power station ...
   all weapon machine should be at the corner"). Where his screenshots show:
   the tall workshop by the main gate (north-west corner), the substation
   room (south-east corner, where a switchgear panel stood) and the dosing
   house by the cooling towers (north-east corner, where the bench and a
   crate stood). A 1.4 x 0.9 x 2.2 cabinet, its back to a wall: `armss`
   faces +z, `armsn` faces -z (lighting.js draws them). In mission mode the
   shop opens only at one of these (MISSION.shops). */
const SHOPS = [
  { x0: 93.3, x1: 94.7, z0: 94.3, z1: 95.2, mat: 'armss', name: 'TALL WORKSHOP' },
  { x0: -27.7, x1: -26.3, z0: 62.8, z1: 63.7, mat: 'armsn', name: 'SUBSTATION ROOM' },
  { x0: -94.7, x1: -93.3, z0: -65.7, z1: -64.8, mat: 'armss', name: 'DOSING HOUSE' },
];
for (const S of SHOPS) ob(S.x0, S.x1, S.z0, S.z1, 0, 2.2, S.mat);
const TOWER_SITE_A = Math.atan2(-0.93, -0.36) + Math.PI / 2;   // a quarter of the way round the west tower's rim from where the ladder arrives
const MISSION = {
  type: 'data',
  start: { x: 100.4, y: 6.4, z: 0, vy: 0.75, name: 'EAST CONTROL ROOM' },
  /* where you stand to buy: 0.75m in front of each station's face */
  shops: SHOPS.map(S => ({ x: +((S.x0 + S.x1) / 2).toFixed(2), z: +(S.mat === 'armss' ? S.z1 + 0.75 : S.z0 - 0.75).toFixed(2), y: 0, ry: S.mat === 'armss' ? 0 : Math.PI, name: S.name })),
  sites: [
    { id: 'boiler', kind: 'grab', x: 49.5, y: 21, z: -82, vy: 0, ry: 0, name: 'BOILER HOUSE, 21M' },
    { id: 'office', kind: 'dl',   x: 66.9, y: 0, z: 86.95, vy: 0.75, ry: 0, name: 'OFFICE SERVER ROOM' },
    { id: 'tower',  kind: 'dl',   x: +(-74 + Math.cos(TOWER_SITE_A) * shellR(33)).toFixed(2), y: 33.5, z: +(-90 + Math.sin(TOWER_SITE_A) * shellR(33)).toFixed(2), vy: 0, ry: +(-TOWER_SITE_A).toFixed(3), name: 'WEST COOLING TOWER, TOP' },
    { id: 'hall',   kind: 'grab', x: 111.1, y: 6.4, z: 48.85, vy: 0.75, ry: 0, name: 'HALL OFFICE, LEVEL TWO' },
    { id: 'kiosk',  kind: 'grab', x: -97.85, y: 0, z: 0, vy: 1.2, ry: Math.PI / 2, name: 'SWITCHYARD KIOSK' },
  ],
  /* THE RUN (Jack, 2026-12-03): three teams at most, one spawn each - the
     main (east) gate, the service (south) gate, behind the east cooling
     tower - two spots a spawn, `ry` the way they face. Ways out: the CITY
     GATE (the main gate; needs the keycard) and the EXIT TUNNEL (one team). */
  spawns: [
    { name: 'MAIN GATE', ry: Math.PI / 2, at: [[104, 64.2], [104, 66.4]] },
    { name: 'SERVICE GATE', ry: 0, at: [[-13.2, 97], [-10.8, 97]] },
    { name: 'BEHIND THE EAST COOLING TOWER', ry: Math.PI, at: [[-25.2, -110], [-22.8, -110]] },
  ],
  gate: { x0: 110.6, x1: 113.7, z0: 61.6, z1: 68.4, name: 'CITY GATE' },
  tunnel: { x0: XT.x0 + XT.wt + 0.2, x1: XT.x1 - XT.wt - 0.2, z0: XT.z0 + 0.2, z1: XT.z0 + 6, name: 'EXIT TUNNEL',
            door: { x0: XT.x0 + XT.wt, x1: XT.x1 - XT.wt, z0: XT.z1 - 0.4, z1: XT.z1, y1: XT.h } },
  /* THE LOCKDOWN (stage 4): the turbine hall's inside, its four doors (the
     shutters' rects when shut), and the centre generator TxF rises out of */
  hall: { x0: HX0, x1: HX1, z0: HZ0, z1: HZ1, y1: HH },
  doors: HALL_DOORS.map(d => d.side === 'W' ? { x0: HX0 - HW, x1: HX0, z0: d.a0, z1: d.a1, y1: DOOR_H, side: 'W' }
                          : d.side === 'N' ? { x0: d.a0, x1: d.a1, z0: HZ0 - HW, z1: HZ0, y1: DOOR_H, side: 'N' }
                          : { x0: d.a0, x1: d.a1, z0: HZ1, z1: HZ1 + HW, y1: DOOR_H, side: 'S' }),
  gen: { x: 56, z: 0, top: 7 },
};
/* LADDERS (2026-11-21). A ladder is a climb line: where your feet go as
   you climb (x, z, or `path` [[x, y, z], ...] for one that follows a
   curve), from y0 to y1; `n` points out from the wall, toward where you
   hang; `e` is the step you take off the top onto the floor there. The
   two on the cooling towers are drawn by the towers themselves
   (`draw: false`); the rest draw their own rails and rungs. */
const LAD = (o) => P.push(Object.assign({ kind: 'ladder' }, o));
for (const x of [-48, 10])                                              // up a rack leg to the pipes
  LAD({ x, z: RACK_Z + 1.2 + 0.225 + 0.5, nx: 0, nz: 1, y0: 0, y1: RACK_Y + 1.0, ex: 0, ez: -1.0 });
for (const bx of [40, 66])                                              // up the hall wall, beside a pipe bridge
  LAD({ x: bx + 2.3, z: -61.0, nx: 0, nz: -1, y0: 0, y1: 9.82, ex: -1.6, ez: 0 });
LAD({ x: STK.x + STK.ri - 0.55, z: STK.z, nx: -1, nz: 0, y0: 0, y1: 14, ex: -1.6, ez: 0 });   // inside the stack
LAD({ x: 96.5, z: 100.5, nx: 0, nz: -1, y0: 0, y1: 3.2, ex: 0, ez: 1.2, free: true });     // the workshop mezzanine
/* The cooling towers' caged ladders, now climbable: from the basin rim
   (2.6) up the ring beam and the shell to the lip, to a grating landing
   inside it. The climb line is 0.75m off the shell, inside the cage. */
const TLX = -0.36, TLZ = -0.93;   // the back of each tower, toward the north wall (Jack, 2026-12-03: "move the ladder behind"; it was on the face toward the site)
for (const [tx, tz] of [[-74, -90], [-24, -90]]){
  const at = (y, off) => { const r = (y < 5.6 ? shellR(5.6) : shellR(y)) + off; return [+(tx + TLX * r).toFixed(3), +y.toFixed(3), +(tz + TLZ * r).toFixed(3)]; };
  const path = [];
  for (let y = 2.6; y < 33.5; y += 1.5) path.push(at(y, 0.75));
  path.push(at(33.5, 0.75));
  LAD({ path, nx: TLX, nz: TLZ, y0: 2.6, y1: 33.5, ex: -1.1 * TLX, ez: -1.1 * TLZ, draw: false });
}
/* THE TOWER TOPS (2026-11-22). Jack: "make the full top of the tower and
   not just a little platform ... like how the top of a real cooling tower
   would look like". A real natural-draught shell ends in a thickened
   stiffening ring, and on it runs an inspection gallery the whole way
   round - grating, a railing on both edges - which is how anyone gets to
   the aviation lights and the lightning rods on the rim. The caged ladder
   arrives through a gate in its outer rail. Inside the rail the shell is
   empty all the way down to the cooling deck.

   Collision: the deck is 72 boxes ('ringdeck', drawn by the tower), each
   the bounding box of a 5-degree sector of the annulus, so the walkable
   ring is a hair wider than the drawn one at the diagonals and never
   narrower. The rails are posts ('ringrail', movement only, like every
   handrail: shots go through) every 0.6m, which leaves gaps of 0.52 - too
   narrow for a 0.8m body - so the rail is continuous to a player. */
/* THE SHELL IS SOLID NOW, AND HAS A WAY OUT (2026-11-22). Jack: "the
   cooling tower i can just go through it, make it solid and at the bottom
   i want to be able to come out if i drop inside". Above the ring beam
   (5.6) the shell had no collision at all: you could walk off the cooling
   deck straight through it, and shots went through the whole tower. It is
   bands of boxes now, each band a ring of sector bounding boxes between the
   shell's inner face (at its narrowest in the band) and its outer face:
   72 to the ring in the two bands you can reach from the deck, 36 above,
   where only a shot or a fall touches it. A real shell has access doors at
   its foot; this one has a doorway on the east side at deck level, onto a
   grating platform outside, and a steel stair down to the basin rim. */
const TOWER_DOOR = { a: 0, half: 0.95, h: 2.28 };     // east; half-width in metres; to the first shell course
function towerShell(tx, tz){
  const segTop = 5.6 + (33 - 5.6) / 12;
  const bands = [[5.6, segTop, 72, true], [segTop, 10.6, 72, false], [10.6, 14, 36], [14, 17.5, 36], [17.5, 21, 36],
                 [21, 24.5, 36], [24.5, 28, 36], [28, 33.2, 36]];
  for (const [ya, yb, n, door] of bands){
    const rin = Math.min(shellR(ya), shellR(yb), ya < YT && yb > YT ? shellR(YT) : 1e9) - 0.27, rout = Math.max(shellR(ya), shellR(yb));
    for (let i = 0; i < n; i++){
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, ac = (a0 + a1) / 2;
      if (door && Math.abs(Math.atan2(Math.sin(ac - TOWER_DOOR.a), Math.cos(ac - TOWER_DOOR.a))) * rin < TOWER_DOOR.half + Math.PI / n * rin) continue;
      const xs = [], zs = [];
      for (const r of [rin, rout]) for (const a of [a0, a1]){ xs.push(r * Math.cos(a)); zs.push(r * Math.sin(a)); }
      ob(tx + Math.min(...xs), tx + Math.max(...xs), tz + Math.min(...zs), tz + Math.max(...zs), ya, yb, 'towerwall');
    }
  }
  ob(tx - 1.05, tx + 1.05, tz - 1.05, tz + 1.05, 5.6, 8.2, 'towerwall');              // the riser in the middle of the deck
  /* outside the doorway: a grating landing, railed, and a stair down to the basin rim */
  const px0 = tx + shellR(5.6) - 0.15, px1 = tx + 12.4;
  ob(px0, px1, tz - 1.2, tz + 1.2, 5.4, 5.6, 'grating');
  rail(px1 - 0.1, px1, tz - 1.2, tz + 1.2, 5.6); rail(px0 + 0.4, px1 - 0.1, tz + 1.1, tz + 1.2, 5.6);
  const sx0 = tx + 10.9, sx1 = tx + 11.9, run = (Math.ceil(3 / 0.19 - 1e-9) - 1) * 0.25;
  steelStair(sx0, sx1, tz - 1.2 - run, 1, 2.6, 5.6);
  rail(sx1, sx1 + 0.1, tz - 1.2 - run, tz - 1.2, 2.6 + 1.6);
}
towerShell(-74, -90); towerShell(-24, -90);
const RIM = { y0: 33.3, y1: 33.5, half: 0.7, n: 72, post: 0.6, gate: 0.75, rail: 1.1 };
const RIM_R = shellR(33), RIM_GATE = Math.atan2(TLZ, TLX);
for (const [tx, tz] of [[-74, -90], [-24, -90]]){
  const r0 = RIM_R - RIM.half, r1 = RIM_R + RIM.half;
  for (let i = 0; i < RIM.n; i++){
    const a0 = i / RIM.n * Math.PI * 2, a1 = (i + 1) / RIM.n * Math.PI * 2;
    const xs = [], zs = [];
    for (const r of [r0, r1]) for (const a of [a0, a1]){ xs.push(r * Math.cos(a)); zs.push(r * Math.sin(a)); }
    ob(tx + Math.min(...xs), tx + Math.max(...xs), tz + Math.min(...zs), tz + Math.max(...zs), RIM.y0, RIM.y1, 'ringdeck');
  }
  for (const [r, gate] of [[r0 + 0.06, false], [r1 - 0.06, true]]){
    const n = Math.ceil(2 * Math.PI * r / RIM.post);
    for (let k = 0; k < n; k++){
      const a = k / n * Math.PI * 2, d = Math.abs(Math.atan2(Math.sin(a - RIM_GATE), Math.cos(a - RIM_GATE))) * r;
      if (gate && d < RIM.gate) continue;
      const px = tx + r * Math.cos(a), pz = tz + r * Math.sin(a);
      ob(px - 0.04, px + 0.04, pz - 0.04, pz + 0.04, RIM.y1, RIM.y1 + RIM.rail, 'ringrail');
    }
  }
}
/* Light panels in the new interiors, under each roof and gallery. */
P.push({ kind: 'ceilinglights', x0: BH.x0 + BH.t, x1: BH.x1 - BH.t, z0: BH.z0 + BH.t, z1: BH.z1 - BH.t,
         levels: [BGAL[0] - 0.2, BGAL[1] - 0.2, BGAL[2] - 0.2, BH.h - BH.rt],
         holes: [[33.5, 48.5, -92.5, -71.5], [50.5, 66, -92.5, -71.5], [29.5, 33.5, -95.5, -68.5]], extra: [] });
for (const b of [[25.3, 54.7, 99.3, 108.7, 3.7], [71.3, 84.7, 99.8, 108.2, 4.7], [93.3, 106.7, 94.3, 105.7, 6.7], [-106.7, -93.3, -65.7, -54.3, 6.7]])
  P.push({ kind: 'ceilinglights', x0: b[0], x1: b[1], z0: b[2], z1: b[3], levels: [b[4]], holes: [], extra: [] });
/* (2026-11-22) Two `busbars` runs used to be pushed here, at z 78 and 94:
   three conductors on insulators 11.4m up, the full width of the site. They
   came from the old hall, where they hung inside it; out here they crossed
   the offices and connected nothing at either end. Jack: "the pips
   connected beside the office is just hanging there, its not logical".
   Gone. The drawer stays in lighting.js. */
/* The yard's two gantries, with the lines swept from one to the other. */
P.push({ kind: 'gantry', z: -24, y: 12, x0: SUB_DX - 40, x1: SUB_DX + 40, to: 24, sag: 3.0 });
P.push({ kind: 'gantry', z:  24, y: 12, x0: SUB_DX - 40, x1: SUB_DX + 40 });

/* ===================================================================== */
/* CLUTTER AND WEAR (2026-11-22)                                         */
/* ===================================================================== */
/* Jack, after the Saltline comparison: "Yes, start it" - the clutter and
   wear pass. Saltline's port carries 7.7 loose objects per 100 m2, about
   half of them turned off the grid; the works carried 0.4 and none. So:
   the things people bring to a power station and leave, in the places
   they would leave them, in clusters that tell you what happens there -
   a contractors' laydown yard, a drum store by the dosing house, loading
   at the boiler house doors, cable drums in the HV yard, tool carts and
   stock along the hall's walls.

   `kit(kind, x, z, ry)` places one: its collision is the turned
   footprint's bounding box, and it REFUSES to go where anything already
   stands (any box, at any height it would share), printing what it hit -
   so a cluster can be written by eye and the generator keeps it honest.
   `CL` is what has no collision: cones, cable runs, hoses, signs, and the
   oil stains painted into the ground. */
const KIT = {           // footprint across (x), along (z), height
  drum: [0.6, 0.6, 0.92], drums4: [1.22, 1.22, 1.08], ibc: [1.0, 1.2, 1.16], barrier: [2.0, 0.62, 0.82],
  pallets: [1.2, 1.0, 0.86], palletload: [1.2, 1.0, 1.35], gascage: [1.3, 0.8, 1.9], reel: [1.0, 1.6, 1.6],
  skip: [1.8, 3.7, 1.5], van: [2.0, 5.2, 2.45], forklift: [1.2, 2.4, 2.15], toolcart: [0.5, 0.9, 1.0],
  bin: [0.62, 0.72, 1.08], gen: [1.1, 2.4, 1.45], cabin: [2.5, 6.0, 2.65], lighttower: [1.2, 2.0, 1.4],
  scaffold: [1.3, 5.0, 4.2],
  car: [1.85, 4.5, 1.45],                     // (2026-11-30) the office car park
};
const CL = [];
let KIT_PLACED = 0, KIT_REFUSED = 0;
function kit(kind, x, z, ry, h){
  ry = ry || 0;
  const [fw, fd, hh] = KIT[kind], H = h || hh, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const w = fw * c + fd * s, d = fw * s + fd * c;
  for (const o of out){
    if (o.note || o.mat === 'ringrail') continue;
    const oy = o.y || 0;
    if (Math.abs(o.x - x) < (o.w + w) / 2 - 0.01 && Math.abs(o.z - z) < (o.d + d) / 2 - 0.01 && oy < H - 0.01 && oy + o.h > 0.01){
      console.log(`  clutter refused: ${kind} at ${x.toFixed(1)},${z.toFixed(1)} hits ${o.mat} at ${o.x},${o.z}`); KIT_REFUSED++; return false; }
  }
  const o = { x: r4(x), z: r4(z), w: r4(w), d: r4(d), h: r4(H), mat: kind };
  if (ry) Object.assign(o, { ry: r4(ry), fw, fd });
  out.push(o); KIT_PLACED++; return true;
}
const rowOf = (kind, x, z, dx, dz, n, jit, seed) => {
  let r = seed || 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) kit(kind, x + dx * i + (rnd() - 0.5) * jit, z + dz * i + (rnd() - 0.5) * jit, (rnd() - 0.5) * 0.3);
};
const cone = (x, z) => CL.push({ k: 'cone', x: r4(x), z: r4(z) });
const oil = (x, z, r) => CL.push({ k: 'oil', x: r4(x), z: r4(z), r: r || 1.2 });
const cable = (...pts) => CL.push({ k: 'cable', pts: pts.map(p => [r4(p[0]), r4(p[1])]) });
const sign = (t, x, z, ry, post, y) => CL.push(Object.assign({ k: 'sign', t, x: r4(x), z: r4(z), ry: r4(ry), post: !!post }, y != null ? { y } : {}));

note('THE GENERATOR ROOM, south of the hall across the road');
/* (2026-11-23, the indoors brief, room 3: "a room containing massive
   cylindrical generators, electrical cables, cooling pipes, ventilation
   equipment, and metal flooring"). A 40 x 22m clad house, 12m to the roof,
   across the south road from the hall's south door: a roll-up door facing
   the hall, side doors east and west, a band of high windows. Inside, two
   standby generator sets (blue drums on plinths, 4m - cover nobody climbs),
   their exciter cabinet, a mezzanine along the back wall at 4m on a steel
   stair with the switchgear under it, cooling water dropping into the
   generators from a main at 9m, a ventilation duct and cable trays up in
   the roof, high-bay lights, chequer-plate floor. */
const GR = { x0: 10, x1: 50, z0: 74, z1: 96, t: 0.3, h: 12, rt: 0.4 };
building(GR, [
  { face: 'N', a0: 26, a1: 31, y0: 0, y1: 5 },                                   // the roll-up door, facing the hall
  { face: 'W', a0: 83, a1: 86, y0: 0, y1: 2.6 }, { face: 'E', a0: 83, a1: 86, y0: 0, y1: 2.6 },
  { face: 'N', a0: 12, a1: 24, y0: 7, y1: 9, glass: true }, { face: 'N', a0: 33, a1: 48, y0: 7, y1: 9, glass: true },
  { face: 'S', a0: 12, a1: 48, y0: 7, y1: 9, glass: true },
], 'shedwall', 'shedroof');
box(22, 80, 14, 3.6, 4.0, 'genset'); box(38, 80, 14, 3.6, 4.0, 'genset');
box(12.3, 80, 2.4, 3.0, 2.2, 'switch');                                           // the exciter / control cubicle
ob(12, 48, GR.z1 - GR.t - 3.7, GR.z1 - GR.t, 3.8, 4.0, 'grating');                // the mezzanine (z 92..95.7)
const GRM = GR.z1 - GR.t - 3.7;
steelStair(46.0, 47.6, GRM - 5.5, 1, 0, 4.0);
rail(12, 46.0, GRM - 0.03, GRM + 0.03, 4.0); rail(47.6, 48, GRM - 0.03, GRM + 0.03, 4.0);
rail(11.97, 12.03, GRM + 0.03, GR.z1 - GR.t, 4.0);
for (const x of [14.2, 17.4, 20.6, 23.8, 27.0, 30.2, 33.4, 36.6, 39.8]) box(x + 1.5, GR.z1 - GR.t - 0.85, 3.0, 1.6, 2.2, 'switch');   // switchgear under it
ob(28.05, 28.75, 79.65, 80.35, 4.0, 9.4, 'cwpipe'); ob(44.05, 44.75, 79.65, 80.35, 4.0, 9.4, 'cwpipe');   // cooling water into each set
P.push({ kind: 'cwruns', runs: [[28.4, 80, 49.6, 80], [44.4, 80, 49.6, 80.0001]], y: 9 });
P.push({ kind: 'genroom', x0: GR.x0 + GR.t, x1: GR.x1 - GR.t, z0: GR.z0 + GR.t, z1: GR.z1 - GR.t, h: GR.h - GR.rt });
P.push({ kind: 'highbay', x0: 16, x1: 44, z0: 78, z1: 90, y: 11.2, step: 12 });
GROUND_MORE.push({ k: 'plate', x0: GR.x0 + GR.t, z0: GR.z0 + GR.t, x1: GR.x1 - GR.t, z1: GR.z1 - GR.t });

note('THE SUBSTATION ROOM, between the HV compound and the switchyard road');
/* (2026-11-23, the indoors brief, room 4: "a technical area filled with
   transformers, switchgear cabinets, electrical control panels, insulated
   cables, and warning signs"). A closed 26 x 13 x 7m house on the strip
   between the HV compound's north wall and the switchyard road, where an
   indoor substation would stand: a transformer door and a personnel door
   onto the road, a door east. Inside: two transformers in bays split by a
   blast wall, a line of switchgear along the back, a free-standing control
   panel island, cable trays overhead with cables dropping to the gear,
   cables on the floor, keep-clear hatching, DANGER signs. */
const SR = { x0: -52, x1: -26, z0: 51, z1: 64, t: 0.3, h: 7, rt: 0.3 };
building(SR, [
  { face: 'S', a0: -48.5, a1: -44, y0: 0, y1: 4 },                               // the transformer door
  { face: 'S', a0: -34, a1: -31.5, y0: 0, y1: 2.5 },                             // personnel door
  { face: 'E', a0: 56, a1: 58.5, y0: 0, y1: 2.5 },
], 'shedwall', 'shedroof');
box(-47.6, 54.0, 5.5, 4.2, 2.8, 'drytx'); box(-37.4, 54.0, 5.5, 4.2, 2.8, 'drytx');   // green tanks in bund trays (Jack's photograph)
box(-42.5, 53.9, 0.5, 4.6, 3.6, 'firewall');                                      // the blast wall between the bays
for (const x of [-42.2, -39.5, -36.8]) box(x, SR.z1 - SR.t - 0.8, 2.6, 1.6, 2.2, 'mvpanel');  // switchgear along the back, clear of both doors (the fourth, in the south-east corner, is a weapon station since 2026-12-04)
GROUND_MORE.push({ k: 'epoxy', x0: -43.6, z0: 60.2, x1: -26.3, z1: 61.9 });         // the blue walkway in front of it
box(-30.5, 57.5, 1.2, 6, 2.0, 'switch');                                         // the control panel island
P.push({ kind: 'subroom', x0: SR.x0 + SR.t, x1: SR.x1 - SR.t, z0: SR.z0 + SR.t, z1: SR.z1 - SR.t, h: SR.h - SR.rt,
         drops: [[-47.6, 54.0], [-37.4, 54.0], [-42.2, 62.9], [-39.5, 62.9], [-36.8, 62.9], [-30.5, 57.5]] });
P.push({ kind: 'ceilinglights', x0: SR.x0 + SR.t, x1: SR.x1 - SR.t, z0: SR.z0 + SR.t, z1: SR.z1 - SR.t, levels: [SR.h - SR.rt - 0.05], holes: [], extra: [] });
PAINT_EXTRA_LATE.push({ k: 'keep', x: -47.6, z: 54.0, w: 7.0, d: 5.4 }, { k: 'keep', x: -37.4, z: 54.0, w: 7.0, d: 5.4 });

note('THE SERVICE TUNNELS, behind the boiler house');
/* (2026-11-23, the indoors brief, room 6: "narrow concrete corridors
   containing large pipes, electrical cable trays, ventilation fans,
   drainage channels, emergency lighting, and maintenance doors"). The
   floor of this game cannot go below 0, so the tunnels are cut-and-cover
   culverts at ground level on the empty strip behind the boiler house: two
   long 3.2m-wide corridors offset by a junction room, so no single line
   runs the length of them. Open portals at both ends and a door from the
   junction room south toward the boiler house. Big lagged pipes along one
   wall narrow each corridor to about 2.2m; cable trays, fans, emergency
   lights, maintenance doors and the drain are drawn (`tunnel` prop). */
{
  const TA = { x0: 24, x1: 66, z0: -111.4, z1: -107.0, t: 0.4, h: 3.4, rt: 0.3 };
  const TJ = { x0: 66, x1: 74, z0: -113.5, z1: -103.5, t: 0.4, h: 3.8, rt: 0.3 };
  const TB = { x0: 74, x1: 112, z0: -107.6, z1: -103.6, t: 0.4, h: 3.4, rt: 0.3 };
  const inner = (B) => [B.z0 + B.t, B.z1 - B.t];
  const [a0, a1] = inner(TA), [b0, b1] = inner(TB);
  /* (2026-11-30) the portals run up to the corridor's roof: a 0.2m lintel
     left over each one stood alone over the opening (the data check found
     four "floating" wall pieces at 2.9m) */
  const TOPA = TA.h - TA.rt, TOPB = TB.h - TB.rt;
  building(TA, [{ face: 'W', a0, a1, y0: 0, y1: TOPA }, { face: 'E', a0, a1, y0: 0, y1: TOPA }], 'tunnelwall', 'tunnelroof');
  building(TJ, [{ face: 'W', a0, a1, y0: 0, y1: TOPA }, { face: 'E', a0: b0, a1: b1, y0: 0, y1: TOPB }, { face: 'S', a0: 68.5, a1: 71.5, y0: 0, y1: 2.6 }], 'tunnelwall', 'tunnelroof');
  building(TB, [{ face: 'W', a0: b0, a1: b1, y0: 0, y1: TOPB }, { face: 'E', a0: b0, a1: b1, y0: 0, y1: TOPB }], 'tunnelwall', 'tunnelroof');
  // the pipes along the north wall of each corridor (collision: they are what narrows it)
  ob(TA.x0 + 0.2, TA.x1 - 0.2, a0, a0 + 1.0, 0, 1.35, 'tpipe');
  ob(TB.x0 + 0.2, TB.x1 - 0.2, b0, b0 + 1.0, 0, 1.35, 'tpipe');
  // the junction: a valve manifold on the north wall, a pump skid
  ob(67.2, 72.8, TJ.z0 + TJ.t, TJ.z0 + TJ.t + 1.4, 0, 1.8, 'tpipe');
  ob(71.6, 73.2, -106.2, -104.5, 0, 1.2, 'pumpset');
  P.push({ kind: 'tunnel', segs: [[TA.x0, TA.x1, a0, a1, TA.h - TA.rt], [TB.x0, TB.x1, b0, b1, TB.h - TB.rt], [TJ.x0 + TJ.t, TJ.x1 - TJ.t, TJ.z0 + TJ.t, TJ.z1 - TJ.t, TJ.h - TJ.rt]] });
  PAINT_EXTRA_LATE.push({ k: 'trench', x0: TA.x0 + 0.5, z0: a1 - 0.45, x1: TA.x1 - 0.5, z1: a1 - 0.45, w: 0.35 },
                        { k: 'trench', x0: TB.x0 + 0.5, z0: b1 - 0.45, x1: TB.x1 - 0.5, z1: b1 - 0.45, w: 0.35 });
}

/* ===================================================================== */
/* THE WORKING PLANT (2026-11-30, PLAN-new-map.md A and B)               */
/* ===================================================================== */
/* Until now the site had the machines but not the chain that joins them:
   coal mills with no coal, a boiler piped straight into its stack, a water
   intake on dry land, cooling-water pipes from the wrong building and oil
   tanks standing loose by the HV yard. Each link is built here as it runs
   on a real coal station, and every new structure is real cover. */

/* A straight steel stair along x, `dir` +1 / -1, from yFrom to yTo, its
   treads `G` deep (steelStair is the same along z). Returns where it ends. */
function stairX(x0, zA, zB, dir, yFrom, yTo, G, mat){
  const n = Math.ceil((yTo - yFrom) / 0.19 - 1e-9), rise = (yTo - yFrom) / n;
  for (let k = 1; k < n; k++){
    const top = yFrom + k * rise, xa = x0 + dir * (k - 1) * G, xb = xa + dir * G;
    ob(Math.min(xa, xb), Math.max(xa, xb), zA, zB, Math.max(yFrom, top - 0.15), top, mat || 'steptread');
  }
  return x0 + dir * (n - 1) * G;
}
/* How far a drum's collision (the `drum` staircase) reaches along x at a
   distance dz from its centre - so a channel can stop just short of it. */
function drumEdge(R, N, dz){
  let best = 0;
  for (let i = 0; i < N; i++){ const th = Math.asin(Math.sqrt((i + 0.5) / N));
    if (R * Math.sin(th) > Math.abs(dz)) best = Math.max(best, R * Math.cos(th)); }
  return best;
}

note('THE COAL YARD, north of the boiler house: two stockpiles, a stacker-reclaimer, the conveyor up into the boiler house');
/* A1. The boilers had mills and no coal. The yard is on the old pipe-and-
   drum yard's gravel (x -8..22): two stockpiles either side of a rail track,
   the stacker-reclaimer on the track, a yard belt beside it, a cross belt
   under the pipe rack to a TRANSFER TOWER, and from the tower's top floor a
   covered conveyor GALLERY climbs to the boiler house's second gallery (14m)
   - walkable: its stair runs beside the belt, so it is a new route in.
   A stockpile is three tiers of coal, each a box (climbable from tier to
   tier: 1.6m each), drawn with its sides raked in by less than a body's
   radius, so what you see is what you stand on. */
{
  const pile = (x0, x1, z0, z1) => {
    for (let t = 0; t < 3; t++){ const i = t * 2.4; ob(x0 + i, x1 - i, z0 + i, z1 - i, t * 1.6, (t + 1) * 1.6, 'coal'); }
  };
  pile(-7, 4.5, -108, -90); pile(11.5, 21.5, -108, -90);
  ob(5.6, 8.4, -101, -95, 0, 3.0, 'reclaimer');                                     // the stacker-reclaimer's undercarriage, on its rails
  ob(5.9, 8.1, -99.1, -96.9, 3.0, 8.4, 'hidden');                                     // its turret and cab (drawn by the stacker prop)
  P.push({ kind: 'stacker', x: 7, z: -98, rail: [-109, -89], y: 3.0, boom: { len: 13, a: Math.PI + 0.12, y: 8.5 }, tail: 6.5 });
  /* the belts: along the yard, across under the rack, into the tower */
  ob(9, 10.2, -108, -88.6, 0, 1.1, 'conveyor'); ob(9, 15.4, -88.6, -87.4, 0, 1.1, 'conveyor'); ob(14.2, 15.4, -87.4, -82, 0, 1.1, 'conveyor');
  /* THE TRANSFER TOWER (x 11..20, z -82..-74, 11m): the yard belt comes in
     at the foot through the north wall onto a crusher; a switch-back stair
     climbs to the top floor (7.6), where the gallery leaves through the east
     wall. Door west, toward the yard. */
  const TT = { x0: 11, x1: 20, z0: -82, z1: -74, t: 0.3, h: 11, rt: 0.3 };
  building(TT, [
    { face: 'W', a0: -81.0, a1: -78.6, y0: 0, y1: 2.5 },
    { face: 'N', a0: 14.2, a1: 15.4, y0: 0, y1: 1.5 },
    { face: 'E', a0: -81.0, a1: -77.5, y0: 7.6, y1: 10.6 },
    { face: 'S', a0: 12, a1: 19, y0: 8.6, y1: 9.8, glass: true }, { face: 'W', a0: -77.5, a1: -75, y0: 8.6, y1: 9.8, glass: true },
  ], 'shedwall', 'shedroof');
  ob(13.8, 15.8, -81.7, -79.6, 0, 2.4, 'machine');                                  // the crusher at the belt's head
  const f1 = stairX(12.9, -75.7, -74.5, 1, 0, 3.8, 0.25);                           // flight 1, east, to the landing
  ob(f1, 19.7, -76.9, -74.3, 3.6, 3.8, 'grating');                                   // the landing
  stairX(f1, -76.9, -75.7, -1, 3.8, 7.6, 0.25);                                      // flight 2, back west to the top floor
  for (const r of rectsMinus({ x0: 11.3, x1: 19.7, z0: -81.7, z1: -74.3 }, [{ x0: 12.9, x1: 19.7, z0: -76.9, z1: -74.3 }]))
    ob(r.x0, r.x1, r.z0, r.z1, 7.4, 7.6, 'grating');
  rail(12.9, 19.7, -77.0, -76.9, 7.6); rail(12.8, 12.9, -75.7, -74.3, 7.6);          // round the stairwell, open where flight 2 arrives
  ob(11.6, 13.4, -81.4, -79.8, 7.6, 9.4, 'machine');                                 // the drive head of the gallery belt
  P.push({ kind: 'ceilinglights', x0: 11.3, x1: 19.7, z0: -81.7, z1: -74.3, levels: [7.35, TT.h - TT.rt - 0.05], holes: [[12.9, 19.7, -76.9, -74.3]], extra: [] });
  /* THE CONVEYOR GALLERY: from the tower's top floor (7.6, x 20) up to the
     boiler house's door at 14 (x 29). A steel stair the whole way on its
     south side, the belt on its north side behind a kerb, clad walls and a
     roof - every piece a box at its tread's height (`galleryc` draws
     nothing; the `conveyorgallery` prop draws the sloping skin). */
  const GX0 = 20, GX1 = 29, GY0 = 7.6, GY1 = 14, n = Math.ceil((GY1 - GY0) / 0.19 - 1e-9), rise = (GY1 - GY0) / n, G = (GX1 - GX0) / (n - 1);
  for (let k = 1; k < n; k++){
    const top = GY0 + k * rise, xa = GX0 + (k - 1) * G, xb = xa + G;
    ob(xa, xb, -79.6, -77.5, top - 0.15, top, 'steptread');                          // the walkway
    ob(xa, xb, -81.0, -79.6, top - 0.15, top + 0.9, 'galleryc');                     // the belt and its frame
    ob(xa, xb, -81.3, -81.0, top - 0.6, top + 2.6, 'galleryc');                      // the walls
    ob(xa, xb, -77.5, -77.2, top - 0.6, top + 2.6, 'galleryc');
    ob(xa, xb, -81.3, -77.2, top + 2.6, top + 2.8, 'galleryc');                      // the roof
  }
  P.push({ kind: 'conveyorgallery', x0: GX0, x1: GX1, y0: GY0, y1: GY1, z0: -81.3, z1: -77.2, wz: -79.6 });
  ob(29.6, 31.4, -81.0, -79.6, BGAL[1], BGAL[1] + 2.4, 'machine');                   // the bunker chute it tips into, inside the boiler house
  GROUND_MORE.push({ k: 'coaldust', x0: -9, z0: -110, x1: 23, z1: -86 });
  PAINT_EXTRA_LATE.push({ k: 'text', x: 7, z: -110.6, s: 1.4, t: 'COAL YARD' });
  BUILT.push([-9, 23, -110, -86]);
}

note('THE FLUE GAS PATH: boiler house -> filter house (precipitator) -> ID fans -> stack');
/* A2. The boiler was piped straight into its stack. The gas leaves the
   boiler house's east wall high up (25.4..27.4), crosses north of the stack
   to the FILTER HOUSE (an electrostatic precipitator: a 14 x 22m casing on
   steel legs, collecting hoppers under it), drops out of its south end into
   the ID FAN HOUSE (two fans), and the fans push it along a duct at 4m into
   the stack's base. The old walkable duct from the boiler house to the
   stack at 14m stays as what it can honestly be: an enclosed access gallery
   to the stack's platform. */
{
  const E = { x0: 101, x1: 115, z0: -100, z1: -78, y0: 6, y1: 27.4 };
  ob(E.x0, E.x1, E.z0, E.z1, E.y0, E.y1, 'esp');
  for (const x of [101.5, 108, 114.5]) for (const z of [-99.5, -89, -78.5]) ob(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, E.y0, 'column');
  /* six hoppers under the casing: each two stepped boxes (collision) that
     the `esp` prop draws as a pyramid between them */
  for (const hx of [104.5, 111.5]) for (const hz of [-96.3, -89, -81.7]){
    ob(hx - 2.3, hx + 2.3, hz - 2.3, hz + 2.3, 4.0, E.y0, 'hidden');
    ob(hx - 1.2, hx + 1.2, hz - 1.2, hz + 1.2, 2.6, 4.0, 'hidden');
  }
  P.push({ kind: 'esp', x0: E.x0, x1: E.x1, z0: E.z0, z1: E.z1, y0: E.y0, y1: E.y1, hoppers: [[104.5, -96.3], [104.5, -89], [104.5, -81.7], [111.5, -96.3], [111.5, -89], [111.5, -81.7]] });
  ob(83, 101, -95.5, -91.5, 25.4, 27.4, 'flueduct');                                 // boiler house to filter house
  /* THE ID FAN HOUSE, south of the filter house: the gas drops into it from
     the casing's south end; two fans inside; the duct to the stack leaves
     its west wall at 4m */
  const FH = { x0: 101, x1: 113, z0: -77, z1: -69.5, t: 0.3, h: 8, rt: 0.3 };
  building(FH, [
    { face: 'S', a0: 105.8, a1: 108.2, y0: 0, y1: 2.8 }, { face: 'W', a0: -75.5, a1: -73.5, y0: 0, y1: 2.4 },
    { face: 'E', a0: -76, a1: -70.5, y0: 5.0, y1: 6.4, glass: true },
  ], 'shedwall', 'shedroof');
  ob(101.8, 105.8, -76.2, -72.6, 0, 4.2, 'fan'); ob(108.2, 112.2, -76.2, -72.6, 0, 4.2, 'fan');
  P.push({ kind: 'ceilinglights', x0: FH.x0 + 0.3, x1: FH.x1 - 0.3, z0: FH.z0 + 0.3, z1: FH.z1 - 0.3, levels: [FH.h - FH.rt - 0.05], holes: [], extra: [] });
  ob(104, 110, -78, -74, FH.h, FH.h + 5, 'flueduct');                               // out of the casing, down onto the fans
  ob(97.5, 101, -75.5, -72.5, 4.0, 7.5, 'flueduct');                                // and from the fans into the stack
  ob(94.5, 97.5, -85, -72.5, 4.0, 7.5, 'flueduct');
  sign('ear', 107.0, -69.48, 0, false, 1.6); sign('hv', 101.0 - 0.02, -71.0, -Math.PI / 2, false, 1.6);
}

note('THE COOLING WATER, OUTSIDE: the rack from the hall to the towers, the ponds, the pump house');
/* A4. The pipes to the towers came from the boiler house; the loop goes
   through the CONDENSERS. Hot water leaves the hall at its north-west
   corner (11.2m), on a new rack north across the road, then west along
   z -81.6 into the east tower above its cooling deck (the rack between the
   towers already carries it on to the west one). Cooled water runs out of
   each tower's basin down an open channel into the COOLING-WATER PUMP HOUSE
   between the towers, and is pumped back up onto the rack to the hall. */
{
  const Y = 11.2;
  for (const z of [-70.5, -76.5]) for (const x of [0.8, 3.2]) ob(x - 0.225, x + 0.225, z - 0.225, z + 0.225, 0, Y - 0.5, 'column');
  for (const x of [2, -4.5, -11.5]) ob(x - 0.225, x + 0.225, -81.825, -81.375, 0, Y - 0.5, 'column');
  P.push({ kind: 'cwrack', y: Y, legs: [[2, -70.5, 'x'], [2, -76.5, 'x'], [2, -81.6, 'z'], [-4.5, -81.6, 'z'], [-11.5, -81.6, 'z']],
           pipes: [ [[1.4, -60.5], [1.4, -81.6], [-19.4, -81.6]], [[2.6, -60.5], [2.6, -81.0], [-19.4, -81.0]] ] });
  /* the ponds' channels and the pump house */
  const PH = { x0: -55, x1: -43, z0: -105, z1: -95, t: 0.3, h: 6, rt: 0.3 }, CZ0 = -101, CZ1 = -99;
  building(PH, [
    { face: 'W', a0: CZ0 - 0.3, a1: CZ1 + 0.3, y0: 0, y1: 1.2 }, { face: 'E', a0: CZ0 - 0.3, a1: CZ1 + 0.3, y0: 0, y1: 1.2 },   // the channels run in under the walls
    { face: 'S', a0: -50, a1: -48, y0: 0, y1: 2.5 },
    { face: 'S', a0: -54, a1: -51, y0: 4.0, y1: 5.2, glass: true }, { face: 'S', a0: -47, a1: -44, y0: 4.0, y1: 5.2, glass: true },
  ], 'shedwall', 'shedroof');
  const chan = (x0, x1, door) => {
    ob(x0, x1, CZ0 - 0.3, CZ0, 0, 0.9, 'kerb'); ob(x0, x1, CZ1, CZ1 + 0.3, 0, 0.9, 'kerb');
    ob(x0, x1, CZ0, CZ1, 0, 8.0, 'water');                                         // the water: nobody walks in it (8m: no ledge on top to climb onto)
    rail(x0, x1, CZ0 - 0.2, CZ0 - 0.1, 0.9); rail(x0, x1, CZ1 + 0.1, CZ1 + 0.2, 0.9);
  };
  const wE = -74 + drumEdge(13, 9, 8.7) + 0.3, eW = -24 - drumEdge(13, 9, 8.7) - 0.3;   // just clear of each basin's collision
  chan(wE, PH.x0, 'W'); chan(PH.x1, eW, 'E');
  /* inside: the channels meet in the sump, two vertical pumps over it */
  chan(PH.x0 + 0.3, PH.x1 - 0.3);
  ob(-53.2, -50.6, -98.2, -96.6, 0, 1.6, 'pumpset'); ob(-47.4, -44.8, -98.2, -96.6, 0, 1.6, 'pumpset');
  ob(-55 + 0.3, -54.3, -97.6, -95.6, 0, 2.0, 'switch');
  P.push({ kind: 'ceilinglights', x0: PH.x0 + 0.3, x1: PH.x1 - 0.3, z0: PH.z0 + 0.3, z1: PH.z1 - 0.3, levels: [PH.h - PH.rt - 0.05], holes: [], extra: [] });
  for (const x of [-51.5, -46.5]) ob(x - 0.35, x + 0.35, -94.75, -94.05, 0, 8.3, 'cwpipe');   // the risers, outside the south wall
  P.push({ kind: 'cwmains', y: 8.0, r: 0.32, runs: [[-51.5, -94.4, -51.5, -86.6], [-46.5, -94.4, -46.5, -86.6]], risers: [], drops: [[-51.5, -86.6, 7.25], [-46.5, -86.6, 7.25]] });
  P.push({ kind: 'channel', segs: [[wE, PH.x0, CZ0, CZ1], [PH.x0 + 0.3, PH.x1 - 0.3, CZ0, CZ1], [PH.x1, eW, CZ0, CZ1]], y: 0.55, basins: [[-74, -90, 13], [-24, -90, 13]] });
  BUILT.push([wE - 1, eW + 1, PH.z0, PH.z1]);
}

note('THE RIVER INTAKE: a channel along the south boundary, the intake house on its bank');
/* A3. The intake house and its screens stood on dry ground. The river runs
   past outside the south boundary (litFarWorld draws it); an intake channel
   comes in through a culvert under the wall and runs west along the
   boundary to the intake house, with band screens across it and the pumps'
   suction pipes dropping into it. A rail along the bank; the water is not
   walkable. */
{
  const CX0 = 20, CX1 = 119, CZ0 = 111.5, CZ1 = 119;
  ob(CX0, CX1, CZ0 - 0.3, CZ0, 0, 0.9, 'kerb'); ob(CX0 - 0.3, CX0, CZ0 - 0.3, CZ1, 0, 0.9, 'kerb');
  ob(CX0, CX1, CZ0, CZ1, 0, 8.0, 'water');
  rail(CX0 - 0.3, CX1, CZ0 - 0.2, CZ0 - 0.1, 0.9); rail(CX0 - 0.2, CX0 - 0.1, CZ0 - 0.1, CZ1, 0.9);
  for (const x of [30, 36, 44, 50]) ob(x - 0.3, x + 0.3, 109, CZ0 - 0.3, 2.5, 3.1, 'suction');   // the pumps' suction pipes, over the walkway
  P.push({ kind: 'channel', segs: [[CX0, CX1, CZ0, CZ1]], y: 0.55, screens: [24, 58, 62], suction: [30, 36, 44, 50], culvert: [100, 116], wallZ: 119 });
  BUILT.push([CX0 - 1, CX1, CZ0 - 1, CZ1]);
}

note('THE OIL COMPOUND, south-west: three tanks in their bunds, a pump house, the pipeline');
/* A5. The fuel-oil tanks (boiler light-up oil) get their own fenced
   compound south of the switchyard: each tank in its own bund wall (1.2m:
   cover you can climb), a header on supports round the bunds to a pump
   house, and the pipeline leaving it. A gate east, onto the laydown yard. */
{
  const TANKS = [-102, -84, -66], TZ = 108;
  for (const tx of TANKS){
    drum(tx, TZ, 6.0, 10.0, 'oiltank');
    const x0 = tx - 7.5, x1 = tx + 7.5, z0 = TZ - 7.5, z1 = TZ + 7.5, t = 0.35;
    ob(x0, x1, z0, z0 + t, 0, 1.2, 'bund'); ob(x0, x1, z1 - t, z1, 0, 1.2, 'bund');
    ob(x0, x0 + t, z0 + t, z1 - t, 0, 1.2, 'bund'); ob(x1 - t, x1, z0 + t, z1 - t, 0, 1.2, 'bund');
    ob(tx - 0.17, tx + 0.17, 99.6, TZ - 5.9, 1.25, 1.6, 'oilpipe');                 // its outlet, over the bund wall to the header
  }
  ob(-102.2, -53.4, 99.25, 99.6, 1.25, 1.6, 'oilpipe');                              // the header, on supports
  for (let x = -100; x <= -55; x += 6) ob(x - 0.1, x + 0.1, 99.325, 99.525, 0, 1.25, 'oilpipe');
  ob(-53.75, -53.4, 99.6, 104, 1.25, 1.6, 'oilpipe');                                 // into the pump house
  const OP = { x0: -57, x1: -52, z0: 104, z1: 110, t: 0.3, h: 3.6, rt: 0.3 };
  building(OP, [
    { face: 'N', a0: -53.8, a1: -53.35, y0: 1.2, y1: 1.7 }, { face: 'E', a0: 106.8, a1: 107.2, y0: 1.2, y1: 1.7 },
    { face: 'S', a0: -55.6, a1: -53.6, y0: 0, y1: 2.4 }, { face: 'W', a0: 105.5, a1: 108.5, y0: 2.2, y1: 3.0, glass: true },
  ], 'shedwall', 'shedroof');
  ob(-56.4, -54.2, 104.8, 106.0, 0, 1.2, 'pumpset'); ob(-56.4, -54.2, 107.6, 108.8, 0, 1.2, 'pumpset');
  ob(-52, -50.6, 106.85, 107.15, 1.25, 1.6, 'oilpipe');                                // the pipeline out, to where it goes underground
  P.push({ kind: 'ceilinglights', x0: OP.x0 + 0.3, x1: OP.x1 - 0.3, z0: OP.z0 + 0.3, z1: OP.z1 - 0.3, levels: [OP.h - OP.rt - 0.05], holes: [], extra: [] });
  P.push({ kind: 'oilline', x: -50.6, z: 107, y: 1.42, marker: [-50.3, 106.2] });
  /* the compound fence: west, north and east, the boundary wall to the south; a gate east */
  const F = { x0: -115, x1: -50, z0: 98.4, z1: 119 }, t = 0.05, FH = 2.6;
  ob(F.x0, F.x1, F.z0 - t, F.z0 + t, 0, FH, 'palisade');
  ob(F.x0 - t, F.x0 + t, F.z0 + t, F.z1, 0, FH, 'palisade');
  ob(F.x1 - t, F.x1 + t, F.z0 + t, 102, 0, FH, 'palisade'); ob(F.x1 - t, F.x1 + t, 106, F.z1, 0, FH, 'palisade');
  P.push({ kind: 'fence', runs: [[F.x0, F.z0, F.x1, F.z0], [F.x0, F.z0, F.x0, F.z1], [F.x1, F.z0, F.x1, 102], [F.x1, 106, F.x1, F.z1]], h: FH });
  sign('nosmk', -49.92, 100.4, Math.PI / 2, false, 1.4); sign('chem', -49.92, 108.0, Math.PI / 2, false, 1.4);
  for (const tx of TANKS) sign('nosmk', tx, TZ - 7.5 - 0.02, Math.PI, false, 0.2);
  GROUND_MORE.push({ k: 'gravel', x0: -115, z0: 98.4, x1: -50, z1: 119 });
  BUILT.push([F.x0, F.x1, F.z0, F.z1]);
  PAINT_EXTRA_LATE.push({ k: 'text', x: -84, z: 99.9, s: 1.2, t: 'OIL COMPOUND' });
}

note('THE GATES: the main gate east (H7) and the service gate south (D8); both stay shut');
/* B6. The map ends at the fence, so neither gate opens - they are drawn in
   the boundary (litBoundary leaves their gap, the collision wall stays).
   MAIN GATE, where the south road meets the east fence: sliding gates, a
   lifting barrier across the road, a security hut with a window on the
   road, the POWER OI sign, lights and a CCTV pole. SERVICE GATE, south, by
   the laydown yard: a plain gate, a barrier, a weighbridge in the road, a
   small hut, the road painted in. */
const GATES = [{ side: 'E', a0: 61.3, a1: 68.7 }, { side: 'S', a0: -16.4, a1: -7.6 }];
{
  // main gate
  ob(113.92, 114.08, 61.9, 68.1, 0.85, 1.0, 'barrierarm'); ob(113.75, 114.25, 60.75, 61.25, 0, 1.2, 'barrierpost');
  const HUT = { x0: 110.5, x1: 115, z0: 69.4, z1: 73.4, t: 0.2, h: 3.0, rt: 0.2 };
  building(HUT, [
    { face: 'W', a0: 70.6, a1: 71.6, y0: 0, y1: 2.2 },
    { face: 'N', a0: 111, a1: 114.5, y0: 1.0, y1: 2.2, glass: true }, { face: 'E', a0: 70, a1: 72.8, y0: 1.0, y1: 2.2, glass: true },
  ], 'hutwall', 'shedroof');
  ob(111.0, 114.6, 69.6, 70.3, 0, 0.8, 'desk'); ob(112.2, 112.75, 70.7, 71.25, 0, 0.95, 'chairn');
  ob(114.45, 114.8, 71.3, 73.0, 0.8, 1.9, 'screenwall'); ob(110.7, 111.25, 72.6, 73.2, 0, 1.32, 'cabinet');
  P.push({ kind: 'ceilinglights', x0: 110.7, x1: 114.8, z0: 69.6, z1: 73.2, levels: [2.75], holes: [], extra: [] });
  ob(106.6, 109.6, 69.65, 70.05, 0, 2.6, 'brandsign');
  box(117.8, 70.2, 0.3, 0.3, 6.5, 'lamppost'); box(117.8, 59.4, 0.3, 0.3, 6.5, 'lamppost');
  box(117.8, 73.6, 0.25, 0.25, 7.0, 'cctv');
  // service gate
  ob(-15.0, -9.0, 116.42, 116.58, 0.85, 1.0, 'barrierarm'); ob(-16.05, -15.55, 116.25, 116.75, 0, 1.2, 'barrierpost');
  ob(-14.4, -9.6, 103, 112, 0, 0.25, 'weighbridge');
  const SH = { x0: -7.6, x1: -4.6, z0: 113.4, z1: 117, t: 0.2, h: 2.8, rt: 0.2 };
  building(SH, [{ face: 'W', a0: 114.4, a1: 115.4, y0: 0, y1: 2.2 }, { face: 'W', a0: 115.7, a1: 116.6, y0: 1.0, y1: 2.0, glass: true },
                { face: 'N', a0: -7.2, a1: -5.0, y0: 1.0, y1: 2.0, glass: true }], 'hutwall', 'shedroof');
  ob(-5.6, -4.85, 113.7, 115.4, 0, 0.8, 'desk'); ob(-6.45, -5.9, 114.3, 114.85, 0, 0.95, 'chaire');
  P.push({ kind: 'ceilinglights', x0: -7.4, x1: -4.8, z0: 113.6, z1: 116.8, levels: [2.55], holes: [], extra: [] });
  box(-17.6, 117.2, 0.25, 0.25, 7.0, 'cctv'); box(-6.0, 118.2, 0.3, 0.3, 6.5, 'lamppost');
  P.push({ kind: 'gates', gates: [{ side: 'E', a0: 61.3, a1: 68.7, kind: 'sliding' }, { side: 'S', a0: -16.4, a1: -7.6, kind: 'plain' }], D: A - 1 });
  sign('slow', 116.4, 69.2, -Math.PI / 2, true); sign('ppe', 110.48, 72.4, -Math.PI / 2, false, 1.3);
  sign('site', -16.4, 114.6, Math.PI / 2, true);
  PAINT_EXTRA_LATE.push({ k: 'text', x: 106, z: 65, s: 1.5, t: 'STOP', plan: false }, { k: 'text', x: 100, z: 70.6, s: 1.2, t: 'MAIN GATE' }, { k: 'zebra', x: 112.4, z: 65, horiz: true, w: 6 },
    { k: 'text', x: -12, z: 100.5, s: 1.3, t: 'WEIGHBRIDGE', plan: false }, { k: 'arrow', x: -10.6, z: 114, a: Math.PI / 2 }, { k: 'arrow', x: -13.4, z: 98.5, a: -Math.PI / 2 },
    { k: 'text', x: -12, z: 117.4, s: 1.0, t: 'STOP', plan: false }, { k: 'text', x: -1, z: 116, s: 1.0, t: 'SERVICE GATE' });
  GROUND_MORE.push({ k: 'road', x0: -12, z0: 97.5, x1: -12, z1: 119, w: 5.4 });
}

note('THE OFFICE GROUNDS: the car park, planters and trees, flagpoles, the entrance canopy, roof plant');
/* B7 and D13 outside. Between the south road and the offices: a car park
   either side of the entrance path, with planters and trees along the
   front of the building, three flagpoles, a canopy over the entrance on
   two columns, the POWER OI monolith by the path; on the roof, air
   handlers behind a plant screen. */
{
  const bays = [];
  for (const [x0, x1] of [[56, 71.5], [78.5, 94]]) for (let x = x0; x + 2.5 <= x1 + 0.01; x += 2.5) bays.push(x);
  PAINT_EXTRA_LATE.push({ k: 'bays', x0: 56, x1: 71.5, z0: 72.6, z1: 77.8, w: 2.5 }, { k: 'bays', x0: 78.5, x1: 94, z0: 72.6, z1: 77.8, w: 2.5 });
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  bays.forEach((x, i) => { if (rnd() < 0.62) kit('car', x + 1.25 + (rnd() - 0.5) * 0.2, 75.4, (rnd() - 0.5) * 0.06); });
  for (const x of [56.6, 60.2, 63.8, 67.4, 82.6, 86.2, 89.8, 93.4]) ob(x - 0.6, x + 0.6, 78.3, 79.5, 0, 0.55, 'planterbox');
  for (const x of [58.4, 65.6, 84.4, 91.6]) ob(x - 0.2, x + 0.2, 78.7, 79.1, 0, 4.2, 'tree');
  for (const x of [69.4, 70.4, 71.4]) ob(x - 0.08, x + 0.08, 78.82, 78.98, 0, 9.0, 'flagpole');
  ob(72.3, 77.7, 77.4, 80, 3.1, 3.35, 'canopy');
  for (const x of [72.55, 77.45]) ob(x - 0.125, x + 0.125, 77.525, 77.775, 0, 3.1, 'canopycol');
  ob(78.6, 80.8, 69.6, 69.95, 0, 1.6, 'brandsign');
  for (const [x0, z0] of [[58.5, 84.6], [62.4, 84.6], [86.2, 84.6]]) ob(x0, x0 + 3.2, z0, z0 + 2.2, ROOFY, ROOFY + 1.5, 'aircon');
  ob(57.8, 66.4, 83.9, 84.1, ROOFY, ROOFY + 2.0, 'plantscreen'); ob(85.6, 90.0, 83.9, 84.1, ROOFY, ROOFY + 2.0, 'plantscreen');
  P.push({ kind: 'officebrand', x0: OX0, x1: OX1, z0: OZ0, z1: OZ1, roof: ROOFY, parapet: ROOFY + 0.9, levels: LV, sill: SILL, head: HEAD, storey: STH,
           flags: [69.4, 70.4, 71.4], flagZ: 78.9, flagH: 9.0, logoWall: { x0: 72.4, x1: 79.6, z: 88.39, y0: 0.6, y1: 3.4 },
           letters: { x0: 61, x1: 89, z: OZ0 - 0.05, y0: ROOFY + 1.0, y1: ROOFY + 2.6 },
           /* boards inside, [material, centre x, foot y, centre z, w, h, facing x, facing z] */
           boards: [['board_lti', 77.6, 1.3, 88.4, 1.1, 0.7, 0, -1], ['board_notice', 57.6, 1.2, 84.98, 2.0, 1.2, 0, -1],
                    ['drawing', 56.5, LV[1] + 1.0, 84.98, 2.2, 1.5, 0, -1], ['drawing', 63.97 + 0.04, LV[1] + 1.1, 89.4, 1.8, 1.25, 1, 0],
                    ['plantscreen', 72.0, LV[1] + 1.2, 90.0, 2.4, 1.3, -1, 0], ['board_ptw', 80.0, LV[1] + 1.1, 90.2, 2.2, 1.4, 1, 0],
                    ['trainscreen', 59.55, LV[2] + 0.9, 87.2, 3.0, 1.7, 1, 0], ['board_notice', 72.0, LV[2] + 1.2, 90.0, 2.0, 1.2, -1, 0],
                    ['plantscreen', 82.2, LV[2] + 1.3, 89.4, 2.0, 1.1, 1, 0]] });
  GROUND_MORE.push({ k: 'grass', x0: 55.6, z0: 78.1, x1: 72.4, z1: 79.7 }, { k: 'grass', x0: 77.6, z0: 78.1, x1: 94.4, z1: 79.7 });
  BUILT.push([55, 95, 72, 80]);
}

note('THE ROOFS: plant, vents, gutters and downpipes; a ladder up to the generator room roof');
/* D14. The hall, boiler house and generator room roofs were flat and bare.
   On the hall's deck (16.6), air handlers and roof fans between the
   rooflights - real boxes, cover up there; on the generator room's roof
   (12m), the same, a rail round its edge and a caged ladder up its west
   wall; gutters and downpipes on all three (drawn: they sit inside the
   0.4m a body keeps off a wall). */
{
  const DECK = HH + 0.6;
  for (const [x0, z0, w, d] of [[9.2, -40, 4.6, 2.6], [9.2, 30, 4.6, 2.6], [45.2, -12, 4.6, 2.6], [57.6, 18, 4.6, 2.6], [81.2, -30, 4.6, 2.6], [93.6, 36, 4.6, 2.6]])
    ob(x0, x0 + w, z0, z0 + d, DECK, DECK + 1.7, 'aircon');
  for (const [x, z] of [[1, -12], [24, 12], [36, -44], [48, 44], [60, -40], [72, 6], [84, 40], [108, -10], [108, 24]])
    ob(x - 0.6, x + 0.6, z - 0.6, z + 0.6, DECK, DECK + 1.1, 'roofvent');
  const GT = GR.h;
  ob(16, 21.2, 80, 83, GT, GT + 1.7, 'aircon'); ob(36, 41.2, 86, 89, GT, GT + 1.7, 'aircon');
  for (const [x, z] of [[26, 80], [30, 90], [44, 80]]) ob(x - 0.6, x + 0.6, z - 0.6, z + 0.6, GT, GT + 1.1, 'roofvent');
  const e = 0.3, LZ = 90;
  rail(GR.x0 + e, GR.x1 - e, GR.z0 + e, GR.z0 + e + 0.1, GT); rail(GR.x0 + e, GR.x1 - e, GR.z1 - e - 0.1, GR.z1 - e, GT);
  rail(GR.x0 + e, GR.x0 + e + 0.1, GR.z0 + e + 0.1, LZ - 0.8, GT); rail(GR.x0 + e, GR.x0 + e + 0.1, LZ + 0.8, GR.z1 - e - 0.1, GT);
  rail(GR.x1 - e - 0.1, GR.x1 - e, GR.z0 + e + 0.1, GR.z1 - e - 0.1, GT);
  LAD({ x: GR.x0 - 0.5, z: LZ, nx: -1, nz: 0, y0: 0, y1: GT, ex: 1.6, ez: 0 });
  P.push({ kind: 'roofdetail', roofs: [
    { x0: HX0 - HW, x1: HX1 + HW, z0: HZ0 - HW, z1: HZ1 + HW, y: HH + 0.6, down: 24 },
    { x0: BH.x0, x1: BH.x1, z0: BH.z0, z1: BH.z1, y: BH.h, down: 13.5 },
    { x0: GR.x0, x1: GR.x1, z0: GR.z0, z1: GR.z1, y: GR.h, down: 10 },
  ], skip: [[LZ - 1, LZ + 1, 'W', 2], [-41, -39, 'W', 0], [39, 41, 'S', 0], [-90.5, -85.5, 'E', 1], [-96, -91, 'E', 1]] });
}

note('CLUTTER AND WEAR: the things people bring to a site and leave (kit)');
/* 1. THE LAYDOWN YARD, south-west: a contractors' compound on the open
   ground below the tank farm - cabin, skip, cable drums waiting to go in,
   barriers, a generator feeding a lighting tower, the van they came in. */
/* The site office (2026-11-22, Jack: "the building u added at bottom left
   i want it to be indoors"): a 32ft steel cabin, hollow - a door and a
   window toward the yard, a window behind, and inside what a site office
   holds: desks along the back wall, a plan chest, lockers, a kettle bench. */
building({ x0: -41.6, x1: -38.4, z0: 104.4, z1: 114.2, t: 0.12, h: 2.75, rt: 0.15 }, [
  { face: 'E', a0: 108.1, a1: 109.1, y0: 0, y1: 2.15 },
  { face: 'E', a0: 105.2, a1: 107.4, y0: 1.0, y1: 1.9, glass: true }, { face: 'E', a0: 110.2, a1: 113.4, y0: 1.0, y1: 1.9, glass: true },
  { face: 'W', a0: 106, a1: 112.6, y0: 1.0, y1: 1.9, glass: true },
  { face: 'N', a0: -40.8, a1: -39.2, y0: 1.0, y1: 1.9, glass: true },
], 'shedwall', 'shedroof');
ob(-41.48, -40.7, 105.2, 108.2, 0, 0.75, 'desk'); ob(-41.48, -40.7, 110.4, 113.4, 0, 0.75, 'desk');
ob(-41.48, -40.9, 108.8, 109.6, 0, 1.0, 'carcass');                                              // plan chest
ob(-39.2, -38.52, 113.3, 114.08, 0, 1.9, 'machine'); ob(-39.2, -38.52, 112.4, 113.2, 0, 1.9, 'machine');   // lockers
ob(-39.0, -38.52, 104.55, 105.8, 0, 0.9, 'desk');                                                // the kettle bench
P.push({ kind: 'ceilinglights', x0: -41.48, x1: -38.52, z0: 104.52, z1: 114.08, levels: [2.55], holes: [], extra: [] });
kit('bin', -37.6, 105.4, 0.1); kit('bin', -36.8, 105.5, -0.08);
kit('skip', -28.5, 111.5, 0.12);
kit('reel', -21, 100, 0.08); kit('reel', -18.6, 100.4, -0.06); kit('reel', -16.2, 100.1, 0.1);
kit('pallets', -46, 100.5, 0.06); kit('pallets', -44.4, 101.6, -0.25, 1.15); kit('palletload', -34.5, 100.4, 0.1);
kit('drums4', -32.6, 100.2, -0.12);
rowOf('barrier', -48, 98.6, 2.15, 0, 5, 0.12, 7);              // outside the switchyard fence (z 97)
kit('gen', -24.5, 104.5, 1.62); kit('lighttower', -21.8, 108.4, 0.4);
kit('van', -21.5, 114.6, 0.1);                 // (off the service gate's road)
kit('gascage', -45.8, 114.2, 0);
cable([-24.5, 103.2], [-23.2, 104.8], [-22.4, 107.4]); cable([-24.5, 105.6], [-30, 106.4], [-36.5, 110.2], [-38.3, 110.2]);
for (const [x, z] of [[-30.8, 109], [-26.4, 109.4], [-31, 114.2], [-26.2, 114.4], [-16.2, 104.6], [-16.0, 111.6]]) cone(x, z);
oil(-12, 108.6, 1.4); oil(-24.5, 104.6, 0.9); oil(-32.6, 100.2, 1.0); oil(-29, 111.5, 1.6);
/* the switchyard fence: DANGER signs facing out beside every gate, and along it */
for (const x of [-114.9 + 4.6, -65.4, -56.6, -88, -36]) sign('hv', x, 74.92, Math.PI, false, 1.5);
for (const z of [81.6, 90.4]) sign('hv', -21.42, z, Math.PI / 2, false, 1.5);
for (const x of [-33, -24, -70, -100]) sign('hv', x, 97.08, 0, false, 1.5);
sign('hv', -114.58, 86, -Math.PI / 2, false, 1.5);
/* More signs (2026-11-23, the Saltline list): the muster point, hearing
   protection at the plant doors, fire exits, site speed on the roads. */
sign('ear', 32.6, 73.92, Math.PI, false, 1.6); sign('hv', 24.4, 73.92, Math.PI, false, 1.6);   // the generator room's door
cable([13.5, 81.6], [16, 83.2], [27, 83.4], [30, 82.2]); cable([13.5, 78.4], [15, 77], [31, 76.8], [33, 77.9]);
sign('hv', -50.25, 64.08, 0, false, 1.6); sign('hv', -29.6, 64.08, 0, false, 1.6); sign('hv', -25.92, 59.6, Math.PI / 2, false, 1.6);   // the substation room's doors (the first one beside the transformer door, not in it: Jack, 2026-12-03, "the poster is floating")
sign('hv', -42.5, 51.32, 0, false, 2.2);                                          // inside, over the bays
cable([-44.6, 56.6], [-44.2, 59.5], [-40.5, 60.4], [-33, 60.2], [-31.3, 58.8]); cable([-36.5, 56.4], [-36.2, 60.8], [-34.6, 61.6]);
sign('assembly', 84, 72, Math.PI, true); sign('assembly', -8.6, -40, -Math.PI / 2, true);
sign('ear', -4.52, -21.6, -Math.PI / 2, false, 1.6); sign('ear', -4.52, 21.6, -Math.PI / 2, false, 1.6);
sign('ear', 47.4, -67.98, 0, false, 1.6);
sign('exit', 83.2, 92.02, 0, false, 1.5); sign('exit', 29.6, 60.52, 0, false, 1.6);
sign('slow', 8, 61.0, -Math.PI / 2, true); sign('slow', -100, 73.8, Math.PI / 2, true); sign('slow', 30, -59.6, -Math.PI / 2, true);
sign('site', -50.9, 98.5, Math.PI, true); sign('ppe', -38.38, 107.8, Math.PI / 2, false, 1.25);   // between the window (to 107.4) and the door (from 108.1)

/* 2. THE DOSING HOUSE: its chemical store outside the east door - totes,
   a pallet of drums, the gas cage - kept clear of the door itself. */
kit('ibc', -90.6, -65.4, 0.05); kit('ibc', -90.6, -67, -0.04); kit('drums4', -88.6, -65.9, 0.1);
kit('gascage', -91.4, -52.4, 0);
oil(-89.6, -66.2, 1.1);
sign('chem', -92.98, -63.4, Math.PI / 2, false, 1.4); sign('nosmk', -92.98, -56.6, Math.PI / 2, false, 1.4);

/* 3. THE PIPE AND DRUM YARD, north, between the towers and the boiler
   house: cable drums, a skip, stacked pallets, a van, barriers along the
   road edge. */
/* (2026-11-30) the drum yard's ground is the coal yard now (THE COAL YARD):
   what is left of it is the barrier line along the road and a skip and a
   front loader's worth of clutter at the yard's edge */
rowOf('barrier', -6, -79.2, 2.15, 0, 4, 0.15, 11);
kit('reel', 23.0, -88.6, 0.1);
for (const [x, z] of [[5.2, -88.6], [8.2, -88.9]]) cone(x, z);
oil(7, -88.6, 1.4);

/* 4. THE BOILER HOUSE DOORS: loading on the apron by the south roll-up
   door, drums and a tote by the west door. */
kit('forklift', 44.6, -66.8, Math.PI / 2 + 0.08); kit('palletload', 57.6, -66.9, 0.05); kit('drums4', 59.9, -66.95, -0.06);
kit('pallets', 40.8, -66.95, 0.1);
kit('ibc', 26.4, -88.4, 0.06); kit('drum', 26.6, -79.4, 0); kit('drum', 25.9, -78.7, 0); kit('drum', 26.9, -78.4, 0);
oil(44.6, -66.6, 1.2); oil(26.4, -79, 0.9);
sign('fork', 57.6, -67.98, 0, false, 1.6);

/* 5. THE HV YARD strip between the switchyard and the hall: cable drums
   waiting for the next job, a barrier line. */
kit('reel', -8.2, -52.6, 0.08); kit('reel', -8.1, -50.2, -0.1); kit('reel', -8.4, 52.4, 0.12);
kit('barrier', -8.4, -56.4, Math.PI / 2 + 0.06);
sign('hv', -12.6, -0.2, -Math.PI / 2, true);
oil(-8.2, -51, 1.0);

/* 6. THE QUAY AND THE WORKSHOPS: a drum store by the intake house, bins and
   pallets at the workshops. */
kit('drums4', 21.2, 100.6, 0.12); kit('ibc', 22.8, 103.2, -0.08); kit('drum', 21.3, 102.6, 0);
kit('pallets', 69.6, 97.2, 0.15); kit('bin', 86.4, 97, 0.1); kit('bin', 87.2, 97.1, -0.1);
kit('toolcart', 91, 96.6, 0.4);
oil(21.4, 101.2, 1.1); oil(73, 97.6, 0.8);

/* 7. THE TURBINE HALL, along its walls: tool carts, stock on pallets,
   drums, a cable drum, cones round a job. */
/* (the stock that stood in the hall's north-west corner is in the storage room now) */
kit('palletload', 14.2, 44.2, -0.06); kit('toolcart', 10.6, 41.6, -0.3); kit('reel', 17, 44.6, 0.1);
/* (the stock and tool cart that stood in the hall's north-east corner are in the maintenance workshop now) */
kit('drums4', 105, 34, -0.08); kit('ibc', 105.1, 31.4, 0.06);
oil(105, 34, 0.9);
sign('ppe', 44.5, -58.98, 0, false, 1.6);      // beside the north door (x 48-54), on the wall - not in the doorway

/* 8. THE BOILER HOUSE FLOOR, east side: drums, a tote, a tool cart. */
kit('drums4', 78.2, -92, 0.06); kit('ibc', 78.4, -89.4, -0.05); kit('pallets', 79.8, -71.3, 0.12);
oil(78.2, -91.4, 0.9);

/* 9. THE MAP'S SHAPE (2026-11-23, the last of the Saltline list): the long
   open roads and the yard between the switchyard and the hall were sight
   lines with nothing on them. Cover that belongs on a working site, set
   along and partly on them: vans parked half on the road, skips, cable
   drums, pallets, barriers, and scaffold towers against the buildings
   (4.2m: a wall to break a line, too tall to climb). */
// the south road (z 65)
kit('van', 60, 63.4, Math.PI / 2 + 0.03); kit('van', 35, 70.4, Math.PI / 2 - 0.05);
kit('skip', 100, 70.7, Math.PI / 2 + 0.08); kit('reel', 8, 70.4, 0.1); kit('reel', 9.7, 70.6, -0.15);
rowOf('barrier', 86, 66.8, 0, 0, 1, 0.1, 3); kit('barrier', 88.2, 66.6, 0.12);
// the north road (z -64)
kit('van', 70, -65.4, Math.PI / 2 + 0.04); kit('skip', 8, -62.6, Math.PI / 2 - 0.06);
kit('palletload', 100, -62.4, 0.2); kit('pallets', 101.6, -62.6, -0.1);
// the switchyard road (z 70) and the towers road (z -70)
kit('van', -36, 68.6, Math.PI / 2 - 0.03); kit('skip', -92, 71.6, Math.PI / 2 + 0.05);
kit('skip', -50, -68.6, Math.PI / 2 + 0.04); kit('reel', -82, -71.8, 0.08); kit('reel', -80.4, -71.9, -0.1); kit('reel', -83.6, -71.8, 0.2);
// the west road (x -112.5)
kit('van', -111.0, -14, 0.05); kit('reel', -110.6, 30, 0.1); kit('reel', -110.7, 31.8, -0.12); kit('palletload', -114.2, 46, 0.15);
// the yard between the switchyard and the hall
kit('van', -8.5, -36, 0.08); kit('skip', -18.2, -50, 0.1); kit('reel', -10.4, 40, 0.05); kit('reel', -10.2, 42.0, -0.1);
kit('palletload', -8.5, 46, 0.12); kit('pallets', -8.2, 47.8, -0.06); kit('drums4', -10.4, 26, 0.2);
rowOf('barrier', -9.6, -24, 0, 2.15, 3, 0.15, 13);
// scaffold towers against the walls
kit('scaffold', -5.25, -38, 0); kit('scaffold', -5.25, 38, 0); kit('scaffold', 28.3, -84, 0); kit('scaffold', 95.7, 86, 0);
console.log(`  clutter: ${KIT_PLACED} placed, ${KIT_REFUSED} refused, ${CL.length} loose items`);
/* LAMP POSTS (2026-11-23, the Saltline list: "lights in the world"):
   post-top lanterns along every road, 6.5m, one about every 30m, on the
   side with room. Each is a thin collision box (`lamppost`) and a light in
   the bake (litPanelLights), as are the switchyard's floodlight masts. A
   post that would stand in anything is refused and named. */
{
  let placed = 0, refused = 0;
  const post = (x, z) => {
    for (const o of out){ if (o.note) continue;
      if (Math.abs(o.x - x) < o.w / 2 + 0.35 && Math.abs(o.z - z) < o.d / 2 + 0.35 && (o.y || 0) < 6.5){
        console.log(`  lamp post refused at ${x},${z}: ${o.mat} at ${o.x},${o.z}`); refused++; return; } }
    box(x, z, 0.3, 0.3, 6.5, 'lamppost'); placed++;
  };
  for (const x of [-8, 22, 52, 82, 110]) post(x, 69.3);          // the south road (z 65), quay side
  for (const x of [-8, 18, 92, 110]) post(x, -67.7);             // the north road (z -64), boiler house side
  for (const x of [-105, -80, -50, -26]) post(x, 73.9);          // the switchyard road (z 70)
  for (const x of [-100, -66, -36]) post(x, -73.8);              // the towers road (z -70)
  for (const z of [-58, -28, 2, 32, 60]) post(-116.2, z);        // the west road (x -112.5)
  console.log(`  lamp posts: ${placed} placed, ${refused} refused`);
}
/* THE WET GROUND (2026-11-23, the Saltline list): puddles where rain
   stands - out in the open, never in a building, never against anything
   (0.8m clear of every box on the ground), not on the grass. Painted into
   the ground texture (litGroundTexture): a dark damp margin and a sheen of
   the overcast in the middle. */
{
  let r = 20231123; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const indoor = BUILT.concat([[HX0 - HW, HX1 + HW, HZ0 - HW, HZ1 + HW], [OX0, OX1, OZ0, OZ1], [-5, 5, 74, 113], [-109, 27, -113, -74]]);
  const ground = out.filter(o => !o.note && (o.y || 0) < 0.3);
  let n = 0;
  for (let tries = 0; tries < 6000 && n < 46; tries++){
    const x = -112 + rnd() * 224, z = -112 + rnd() * 224, rr = 0.6 + rnd() * 1.6;
    if (indoor.some(q => x > q[0] - rr && x < q[1] + rr && z > q[2] - rr && z < q[3] + rr)) continue;
    if (ground.some(o => Math.abs(x - o.x) < o.w / 2 + rr + 0.8 && Math.abs(z - o.z) < o.d / 2 + rr + 0.8)) continue;
    if (Math.hypot(x + 74, z + 90) < 16 || Math.hypot(x + 24, z + 90) < 16) continue;   // the tower basins
    CL.push({ k: 'puddle', x: r4(x), z: r4(z), r: r4(rr), e: r4(0.45 + rnd() * 0.5), a: r4(rnd() * Math.PI) }); n++;
  }
  console.log(`  puddles: ${n}`);
}
P.push({ kind: 'clutter', items: CL });

/* ===================================================================== */
/* ON THE HALL ROOF (2026-11-22)                                          */
/* ===================================================================== */
/* Jack: "i want to be able to stand on the roof". The turbine hall's roof
   was a `roofRect` only - it stopped a bullet and not a player - so there
   was nothing up there to stand on. It is a deck now: the slab as
   `hallroof` boxes (drawn by the hallroof prop, so they draw nothing) and
   the rooflight strips as GLASS, which you can stand on, which a shot goes
   through and which daylight still comes through (glass is MOVE_ONLY, out
   of the bake's occluders). A rail runs round the edge, 16.6m up, with a
   gap where each ladder arrives; two caged ladders come up the outside,
   one on the west wall by the HV yard, one on the south wall by the road. */
note('THE HALL ROOF: a deck you can stand on, a rail round it, two ladders up');
{
  const rx0 = HX0 - HW, rx1 = HX1 + HW, rz0 = HZ0 - HW, rz1 = HZ1 + HW, y0 = HH + 0.05, y1 = HH + 0.6;
  const strips = []; for (let x = rx0 + 8; x < rx1 - 6; x += 12) strips.push(x);     // the rooflights hallroof draws
  let x = rx0;
  for (const sx of strips){
    ob(x, sx, rz0, rz1, y0, y1, 'hallroof');
    ob(sx, sx + 5, rz0, rz0 + 3, y0, y1, 'hallroof'); ob(sx, sx + 5, rz1 - 3, rz1, y0, y1, 'hallroof');
    ob(sx, sx + 5, rz0 + 3, rz1 - 3, y1 - 0.1, y1, 'glass');                     // the glazing, flush with the deck
    x = sx + 5;
  }
  ob(x, rx1, rz0, rz1, y0, y1, 'hallroof');
  /* the ladders: [x, z, outward normal, step onto the roof] */
  const LW = { x: rx0 - 0.5, z: -40 }, LS = { x: 40, z: rz1 + 0.5 };
  LAD({ x: LW.x, z: LW.z, nx: -1, nz: 0, y0: 0, y1: y1, ex: 1.6, ez: 0 });
  LAD({ x: LS.x, z: LS.z, nx: 0, nz: 1, y0: 0, y1: y1, ex: 0, ez: -1.6 });
  /* the rail round the edge, 0.3m in, open 1.6m where each ladder arrives */
  const e = 0.3, gap = 0.8;
  rail(rx0 + e, rx1 - e, rz0 + e, rz0 + e + 0.1, y1);                                           // north
  rail(rx0 + e, LS.x - gap, rz1 - e - 0.1, rz1 - e, y1); rail(LS.x + gap, rx1 - e, rz1 - e - 0.1, rz1 - e, y1);   // south, the ladder's gap
  rail(rx0 + e, rx0 + e + 0.1, rz0 + e + 0.1, LW.z - gap, y1); rail(rx0 + e, rx0 + e + 0.1, LW.z + gap, rz1 - e - 0.1, y1);   // west, the gap
  rail(rx1 - e - 0.1, rx1 - e, rz0 + e + 0.1, rz1 - e - 0.1, y1);                               // east
}

/* ROAD AND YARD MARKINGS (2026-11-23, the Saltline list): zebra crossings
   where people cross to a door, SLOW and lane arrows on the roads, and
   yellow keep-clear boxes in front of the doors that open onto the yard. */
const PAINT_MORE = [...PAINT_EXTRA_LATE,
  { k: 'zebra', x: 75, z: 65, horiz: true, w: 6 }, { k: 'zebra', x: 24, z: 65, horiz: true, w: 6 },
  { k: 'zebra', x: 51, z: -64, horiz: true, w: 6 }, { k: 'zebra', x: -61, z: 70, horiz: true, w: 6 },
  { k: 'text', x: 96, z: 65, s: 1.6, t: 'SLOW' }, { k: 'text', x: 4, z: -64, s: 1.6, t: 'SLOW' },
  { k: 'text', x: -88, z: 70, s: 1.6, t: 'SLOW' }, { k: 'text', x: -112.5, z: -24, s: 1.6, t: 'SLOW' },
  { k: 'arrow', x: 40, z: 66.5, a: 0 }, { k: 'arrow', x: 60, z: 63.5, a: Math.PI },
  { k: 'arrow', x: 18, z: -62.5, a: 0 }, { k: 'arrow', x: 34, z: -65.5, a: Math.PI },
  { k: 'arrow', x: -80, z: 71.5, a: 0 }, { k: 'arrow', x: -40, z: 68.5, a: Math.PI },
  { k: 'arrow', x: -111, z: -44, a: Math.PI / 2 }, { k: 'arrow', x: -114, z: 30, a: -Math.PI / 2 },
  { k: 'keep', x: -7, z: -17, w: 5, d: 6 }, { k: 'keep', x: -7, z: 17, w: 5, d: 6 },
  { k: 'keep', x: -61, z: 74, w: 4, d: 1.9 },
];
/* ---------------------------------------------------------------- emit -- */
const lines = [];
for (const o of out) {
  if (o.note) { lines.push('\n' + o.note.split('\n').map(l => '      // ' + l.trim()).join('\n')); continue; }
  /* `y` is a raised box's base (an upper floor, a stair tread): left off
     for anything on the floor, so the existing lines are unchanged. */
  const ex = (o.r != null ? `, r: ${o.r}, n: ${o.n}` : '') + (o.y ? `, y: ${+o.y.toFixed(3)}` : '');
  /* a turned box (the clutter kit): its angle and the footprint it was turned from */
  const exr = o.ry ? `, ry: ${o.ry}, fw: ${o.fw}, fd: ${o.fd}` : '';
  lines.push(`      { x: ${String(o.x).padStart(7)}, z: ${String(o.z).padStart(7)}, w: ${String(o.w).padStart(7)}, ` +
             `d: ${String(o.d).padStart(7)}, h: ${String(o.h).padStart(4)}, mat: ${("'" + o.mat + "'").padEnd(13)}${ex}${exr} },`);
}

const body = `  /* THE WORKS — all three maps on one site.

     Jack: "combind the three map ... as big as u can and as big as u want
     as big as you need". So: 240 metres square, with the turbine hall and
     the substation at the exact dimensions they already had, and the plant
     that joins them filling the ground between.

     NOTHING HERE IS RE-TYPED. The hall's boxes are \`powerstation\`'s, moved
     ${HALL_DX}m east; the compound's are \`substation\`'s, moved ${-SUB_DX}m west. The
     generator reads the other two maps and places them, so the reactor bay,
     both turbine units, the column rows, the three lanes and the corner
     towers are exactly what they are in the maps they came from, and they
     cannot drift from them by being copied badly.

     WHAT CHANGED to make them fit together:
       - The hall's perimeter was derived from its own \`arena\`. Here it is
         cladding with doors left between the segments, and a \`roofRect\` -
         a roof stops a bullet and not a player, which is the whole trick.
       - The substation never needed a roof. It was always an outdoor shape,
         so it becomes the walled compound it always looked like.
       - The crane, the roof trusses and the cable trays take \`x0/x1/z0/z1\`
         now. Drawn to the arena, as they were, a crane on this map would
         have spanned the cooling towers.

     THE YARD between the two is the only ground every route crosses, so the
     step-up transformers and the resupply are in it.

     OPEN SKY, as \`station\`: see that map for what \`sky\`, \`skyY\` and
     \`roofY\` each do. \`roofY\` is 80 here, over the stack. */
  works: {
    id: 'works',
    name: 'POWER STATION',
    blurb: 'The whole site. Turbine hall, switchyard, cooling towers, the stack.',
    arena: ${A},
    wallH: 11,
    sky: true,
    skyY: 52,
    roofY: 80,
    gain: 1.0,
    /* The sky, as the bake sees it: 9 by 9 panels of 30m at 52m, which is
       continuous over a site this wide. */
    lamps: { spacing: 30, reach: 4, w: 30, d: 30, show: false,
             rgb: [0.74, 0.84, 1.00], refl: [1.5, 1.8, 2.3] },
    resupply: { x: -14, z: 0 },
    /* The hall's roof. Bullets only - see mapRoofRects. */
    roofRects: [
      { minx: ${HX0 - HW}, maxx: ${HX1 + HW}, minz: ${HZ0 - HW}, maxz: ${HZ1 + HW}, y: ${HH} },
    ],
    boxes: [
${lines.join('\n')}
    ],
    props: ${JSON.stringify(P, null, 6).replace(/\n/g, '\n    ').replace(/"(\w+)":/g, '$1:').replace(/"/g, "'")},
    paint: [
      { k: 'walk',  x0: -14, z0: -116, x1: -14, z1: 116, w: 3.2 },
      { k: 'hatch', x: -14, z: -11, w: 8.6, d: 7.1 }, { k: 'hatch', x: -14, z: 11, w: 8.6, d: 7.1 },
      { k: 'hatch', x: -74, z: -90, w: 27.4, d: 27.4 },
      { k: 'hatch', x: -24, z: -90, w: 27.4, d: 27.4 },
      { k: 'text',  x: -14, z: 24, s: 2.6, t: 'HV YARD' },
      { k: 'text',  x: -62, z: 52, s: 2.6, t: 'SWITCHYARD' },
      { k: 'walk',  x0: -62, z0: -44, x1: -62, z1: 44, w: 3.0 },
      { k: 'hatch', x: -100, z: -40, w: 5.6, d: 5.6 }, { k: 'hatch', x: -24, z: -40, w: 5.6, d: 5.6 },
      { k: 'hatch', x: -100, z:  40, w: 5.6, d: 5.6 }, { k: 'hatch', x: -24, z:  40, w: 5.6, d: 5.6 },
      { k: 'text',  x: 56, z: 72, s: 2.6, t: 'TURBINE HALL' },
      { k: 'walk',  x0: 25, z0: -27, x1: 25, z1: 55, w: 2.4 }, { k: 'walk', x0: 86.4, z0: -26.5, x1: 86.4, z1: 55, w: 2.4 },   // stop short of the store and the workshop
${PAINT_MORE.map(q => '      ' + JSON.stringify(q).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'") + ',').join('\n')}
    ],
    /* WHAT THE GROUND IS MADE OF (stage 3, 2026-11-16), from Jack's aerial
       references: asphalt roads with kerbs and lines, gravel under the HV
       plant, grass round the towers and along the boundary; everything not
       listed stays concrete hardstanding. Painted into the floor only
       (lighting.js litGroundTexture) - no collision, no gameplay. Zones are
       x0/z0/x1/z1 rectangles; a road is a centreline with a width, and every
       road edge was checked against the collision footprints: none runs
       under anything, kerbs included (checked in code; closest is the south
       road's kerb, 0.15m off a pipe bridge).
       Drawn in this order: grass, gravel, then roads over both. */
    ground: [
      { k: 'grass',  x0: -120, z0: -120, x1: 120, z1: -113 },
      { k: 'grass',  x0: -120, z0:  113, x1: 120, z1:  120 },
      { k: 'grass',  x0: -120, z0: -120, x1: -116, z1: 120 },
      { k: 'grass',  x0: -109, z0: -113, x1:  27, z1:  -74 },
      /* (2026-11-22) the verge east of the laydown yard was grass from
         -19; the yard's van and generator stand on it, so it is concrete
         hardstanding now from -19 to -5, and the yard's drum store north of
         the towers gets a gravel pad of its own. */
      { k: 'grass',  x0:   -5, z0:   74, x1:   5, z1:  113 },
      { k: 'gravel', x0: -104, z0:  -46, x1: -20, z1:   46 },
      { k: 'gravel', x0: -115.5, z0: 74, x1: -20, z1:  113 },
      { k: 'gravel', x0:   -9, z0: -108, x1:  23, z1:  -82 },
      { k: 'road', x0: -24, z0: -64,  x1: 117, z1: -64,  w: 6 },
      { k: 'road', x0: -24, z0: 65, x1: 117, z1: 65, w: 6 },
      { k: 'road', x0: -112.5, z0: -73, x1: -112.5, z1: 73, w: 6 },
      { k: 'road', x0: -115.5, z0: -70, x1: -14, z1: -70, w: 6 },
      { k: 'road', x0: -115.5, z0:  70, x1: -14, z1:  70, w: 6 },
      /* The offices: stone tiles inside on the ground floor, and a paved
         path from the south road's kerb up to the door. */
      { k: 'floor',  x0: 55.3, z0: 80.3, x1: 94.7, z1: 91.7 },
      { k: 'paving', x0: 72.5, z0: 68.35, x1: 77.5, z1: 80 },
${GROUND_MORE.map(q => '      ' + JSON.stringify(q).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'") + ',').join('\n')}
    ],
    signs: [],
    mission: ${JSON.stringify(MISSION).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'")},
  },

`;

/* Replace the whole of `works` in maps.js, between its own comment and the
   close of MAPS. It is the only entry there, so there is no next map to
   anchor on any more. */
let src = fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');   // git may hand it back with CRLF
const a = src.indexOf('  /* THE WORKS');
const b = src.indexOf('\n};\n\nconst DEFAULT_MAP');
if (a < 0 || b < a) { console.error('maps.js: cannot find where `works` starts and MAPS ends'); process.exit(1); }
fs.writeFileSync(path, src.slice(0, a) + body.replace(/\n+$/, '\n') + src.slice(b + 1));
console.log('works built:', out.filter(o => !o.note).length, 'boxes,', P.length, 'props');

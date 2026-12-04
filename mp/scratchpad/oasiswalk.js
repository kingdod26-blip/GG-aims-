/* Can every part of 绿洲镇 be walked to? A 0.5m grid of standable
   surfaces (a top with 1.8m of headroom over it), joined where a step is
   no more than 0.36 (a stair), a climb no more than 2.7 (a mantle), a
   drop no more than 5 (no fall damage), and by every ladder. Then a flood
   from the open sand, and a report on the places that matter. */
const M = require('../public/maps.js');
const map = M.MAPS.oasis, B = map.boxes.filter(b => b.cz !== 2);
const A = map.arena, C = 0.5, N = Math.round(2 * A / C);
const B4 = new Map(), key4 = (i, j) => i * 100000 + j;
for (let n = 0; n < B.length; n++){ const b = B[n];
  for (let i = Math.floor((b.x - b.w / 2 + A) / 4); i <= Math.floor((b.x + b.w / 2 + A) / 4); i++)
    for (let j = Math.floor((b.z - b.d / 2 + A) / 4); j <= Math.floor((b.z + b.d / 2 + A) / 4); j++){
      const k = key4(i, j); if (!B4.has(k)) B4.set(k, []); B4.get(k).push(n); } }
const at = (x, z) => (B4.get(key4(Math.floor((x + A) / 4), Math.floor((z + A) / 4))) || []).filter(n => { const b = B[n]; return Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - z) < b.d / 2; });
const S = [];            // S[cell] = [heights]
const cellOf = (x, z) => Math.floor((x + A) / C) * N + Math.floor((z + A) / C);
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++){
  const x = -A + (i + 0.5) * C, z = -A + (j + 0.5) * C, here = at(x, z);
  const hs = [0, ...here.map(n => (B[n].y || 0) + B[n].h)];
  const ok = hs.filter(h => !here.some(n => { const y0 = B[n].y || 0, y1 = y0 + B[n].h; return y0 < h + 1.8 && y1 > h + 0.01; }));
  S[i * N + j] = [...new Set(ok.map(h => +h.toFixed(3)))];
}
const id = (c, h) => c + ':' + h;
const seen = new Set(), q = [];
const DX = -21, DZ = -2;   // the map was centred on its outline (oasis.js THE SHIFT); targets below are in the old frame
const start = cellOf(80 + DX, -30 + DZ); for (const h of S[start]) if (h === 0){ seen.add(id(start, 0)); q.push([start, 0]); }
const ladders = M.mapLadders(map);
while (q.length){
  const [c, h] = q.pop(); const i = Math.floor(c / N), j = c % N;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){
    const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
    const cc = ii * N + jj;
    for (const h2 of S[cc]){ const dh = h2 - h;
      if (dh > 2.71 || dh < -5.01) continue;
      const k = id(cc, h2); if (seen.has(k)) continue; seen.add(k); q.push([cc, h2]); }
  }
  /* ladders: from the foot (or the top) to the other end */
  for (const L of ladders){
    const fc = cellOf(L.x, L.z), tc = cellOf(L.x + L.ex, L.z + L.ez);
    if (c === fc && Math.abs(h - L.y0) < 0.4){ for (const h2 of S[tc]) if (Math.abs(h2 - L.y1) < 0.4 && !seen.has(id(tc, h2))){ seen.add(id(tc, h2)); q.push([tc, h2]); } }
    if (c === tc && Math.abs(h - L.y1) < 0.4){ for (const h2 of S[fc]) if (Math.abs(h2 - L.y0) < 0.4 && !seen.has(id(fc, h2))){ seen.add(id(fc, h2)); q.push([fc, h2]); } }
  }
}
const reach = (x, z, h) => { x += DX; z += DZ; const c = cellOf(x, z); return S[c].some(s => Math.abs(s - h) < 0.05 && seen.has(id(c, s))); };
const has = (x, z, h) => S[cellOf(x + DX, z + DZ)].some(s => Math.abs(s - h) < 0.05);
const T = [
  ['town: the square street', 14, 0, 10.6], ['town: clinic inside', -30, -20, 10.6], ['town: clinic courtyard', -30, -8, 10.6],
  ['town: souk lane', -25, 22, 10.6], ['town: souk back courtyard', -27, 28, 10.6], ['terrace (the square)', -6, 0, 13.9],
  ['minaret balcony (must be NO: its door is bricked up)', 9.5, -10.0, 33.9], ['road gate, in front of the leaves', 143, 9, 0], ['minaret stair, inside (must be NO)', 9.5, -6.5, 13.9], ['old town alley (fuse 1)', 31, -10.25, 10.6],
  ['lab L1: loading bay', -27, -9, 6.5], ['lab L1: atrium', 0, -5, 6.5], ['lab L1: atrium gallery', 0, -6.5, 9.9],
  ['lab L1: control room', 18, 15, 6.5], ['lab L1: test ward', 17, 1, 6.5], ['lab L1: incinerator', -22, 13, 6.5],
  ['lab L1: synthesis', -4, -14, 6.5], ['lab L1: cold store', 18, -14, 6.5], ['lab L1: server core', -10, 17, 6.5], ['lab L1: fabrication', 31, 17, 6.5],
  ['lab L2: store', -22, -6, 0], ['lab L2: cistern', 0, 0, 0], ['lab L2: power plant', -27, 18, 0], ['lab L2: vault', 26, 14, 0],
  ['qanat: the turn', -59, -9, 0], ['outside the wall (must be NO)', -70, 84, 0],
  ['tier, north', 0, -35, 5.35], ['tier, west', -47, 0, 5.35], ['watchtower top', 43, -80.5, 8], ['market plaza', -6, -50, 0], ['market street', 20, -55, 0], ['caravanserai court', -18, -68, 0], ['caravanserai roof walk', -28, -82, 4.4], ['market hall inside', 27, -74, 0], ['market hall roof', 30, -80, 5.3], ['market shops roof', 1, -80, 3.4], ['tent market', -26, -44, 0],
  ['lower town square', 12, 56, 0], ['old town roof (2-storey)', 22, -26, 17], ['old town roof (1-storey)', 31, -26, 14], ['clinic roof', -30, -20, 15], ['lower town roof', -36, 69.6, 3.4], ['depot yard', 80, 46, 0], ['checkpoint (old extract)', 135, 9, 0], ['drain, at the collar (win zone)', -59, -17.0, 0], ['drain chamber, by the grate', -59.5, -15, 0], ['grove', -90, 30, 0], ['checkpoint road', 110, 9, 0],
];
for (const [n, x, z, h] of T) console.log((reach(x, z, h) ? 'ok  ' : has(x, z, h) ? 'NO  ' : 'none') + ' ' + n + `  (${x}, ${z}, ${h})  surfaces here: ${S[cellOf(x + DX, z + DZ)].join(',')}`);

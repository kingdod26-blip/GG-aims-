/* =============================================================
   Elite Force — desert.js  (unnumbered: loads right after lighting.js)

   THE DESERT LOOK, for 绿洲镇 (maps.js `oasis`, `look: 'desert'`).
   lighting.js lit one kind of outdoors: an overcast English site. A desert
   town in the late afternoon is the opposite in every way that shows: a
   clear deep-blue sky, a low hard sun in the west throwing long shadows
   down the alleys, warm sand and mud brick, and haze the colour of dust
   rather than rain. Everything here is reached through hooks in
   lighting.js (`litSkyLook`, `litSetSun`, the sky dome, the boundary, the
   far world, the ground), so the power station is untouched.

   Definitions only at load, as lighting.js: the tables it adds to
   (LIT_DRAW, LIT_PROP, LIT_KIT_MATS) already exist, and nothing here runs
   until a map is built.
   ============================================================= */

/* The look's numbers, read by lighting.js wherever an outdoor map used to
   read LIT's overcast ones. */
const LIT_DESERT = {
  fogSky: 0xc9b89c,                 // dust haze, = the sky's horizon stop
  skyFogNear: 40, skyFogFar: 480,
  skyExposure: 0.92, skyWarm: 0.85, skySat: 1.08, skyContrast: 0.30,
  skyGain: 0.30,                    // the sky's share of the bake; the sun adds the rest
  slab: 0xc9ad80,                   // the plain under the sand paint
  /* Toward the sun: low in the west, a little south. 21 degrees up, so a
     wall throws a shadow two and a half times its height. */
  sun: [-0.86, 0.36, 0.18],
  sunRatio: 1.6,                    // the sun's light on a surface facing it, against the open sky's
  sunRGB: [1.0, 0.80, 0.58],
};

/* ---------------------------------------------------------------------
   THE SKY: clear, deep overhead, paling to a dusty horizon, the sun low in
   the west with a wide warm glow round it.
   --------------------------------------------------------------------- */
function litDesertSkyTexture(){
  const c = litCanvas(1024, 512, (g, w, h) => {
    const H = h * 0.5;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.00, '#3f6fa8');                // zenith
    sky.addColorStop(0.45, '#6f97c2');
    sky.addColorStop(0.78, '#a9bccb');
    sky.addColorStop(0.93, '#c7bea9');
    sky.addColorStop(1.00, '#c9b89c');                // the horizon, = LIT_DESERT.fogSky
    g.fillStyle = sky; g.fillRect(0, 0, w, H);
    g.fillStyle = '#b9a383'; g.fillRect(0, H, w, H);  // below the horizon: the plain, seen through haze
    const sd = LIT_DESERT.sun, su = (Math.atan2(sd[2], -sd[0]) / (Math.PI * 2) + 1) % 1, sx = su * w;
    const el = Math.asin(sd[1] / Math.hypot(sd[0], sd[1], sd[2])), sy = H * (1 - el / (Math.PI / 2));
    const glow = (x, y, r, flat, rgba) => {
      for (const xx of [x, x - w, x + w]){
        const gr = g.createRadialGradient(xx, y, 0, xx, y, r);
        gr.addColorStop(0, rgba); gr.addColorStop(1, rgba.replace(/[\d.]+\)$/, '0)'));
        g.save(); g.translate(xx, y); g.scale(1, flat); g.translate(-xx, -y);
        g.fillStyle = gr; g.fillRect(xx - r, y - r, r * 2, r * 2); g.restore();
      }
    };
    glow(sx, sy, 260, 0.55, 'rgba(255,214,160,0.38)');   // the warm half of the sky round the sun
    glow(sx, sy, 90, 0.9, 'rgba(255,236,200,0.60)');
    glow(sx, sy, 18, 1.0, 'rgba(255,252,236,1.0)');      // the disc
    /* a few high streaks of cloud, thin and warm-lit */
    const rnd = litRand(77);
    for (let k = 0; k < 40; k++){
      const x = rnd() * w, y = H * (0.25 + rnd() * 0.5), r = 40 + rnd() * 120;
      glow(x, y, r, 0.08 + rnd() * 0.08, 'rgba(240,228,214,' + (0.05 + rnd() * 0.10).toFixed(3) + ')');
    }
    const band = g.createLinearGradient(0, H * 0.86, 0, H);
    band.addColorStop(0, 'rgba(201,184,156,0)'); band.addColorStop(1, 'rgba(201,184,156,0.9)');
    g.fillStyle = band; g.fillRect(0, H * 0.86, w, H * 0.14);
  });
  const t = litTexOf(c, true); t.wrapS = THREE.RepeatWrapping; return t;
}

/* ---------------------------------------------------------------------
   SURFACES: canvas textures for the town's materials
   --------------------------------------------------------------------- */
/* Coursed blocks: `bw` x `bh` pixels, staggered, with joint colour, per-
   block tint and wear. Used for the retaining walls, the minaret, the old
   stone of the cistern and the qanat, the depot's block walls. */
function litBlockWork(o){
  return litCanvas(512, 512, (g, w, h) => {
    const rnd = litRand(o.seed || 1);
    g.fillStyle = o.joint; g.fillRect(0, 0, w, h);
    for (let y = 0, row = 0; y < h; y += o.bh, row++){
      const off = (row % 2) * o.bw / 2;
      for (let x = -off; x < w; x += o.bw){
        const v = (rnd() - 0.5) * o.vary;
        g.fillStyle = litShade(o.base, v);
        g.fillRect(x + o.gap, y + o.gap, o.bw - o.gap * 2, o.bh - o.gap * 2);
        for (let i = 0; i < 18; i++){                                 // pitting
          g.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.12).toFixed(3) + ')';
          g.fillRect(x + rnd() * o.bw, y + rnd() * o.bh, 1 + rnd() * 3, 1 + rnd() * 2);
        }
      }
    }
    litWeather(g, w, h, rnd, o.stain || 0.18);
  });
}
/* Mud plaster over brick: a warm render with cracks, patches fallen away
   to show the courses behind, and a darker damp line at the foot. */
function litMudTexture(base, seed){
  return litCanvas(512, 512, (g, w, h) => {
    const rnd = litRand(seed || 3);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++){
      const t = rnd(); g.fillStyle = t < 0.5 ? 'rgba(90,60,30,' + (rnd() * 0.10).toFixed(3) + ')' : 'rgba(255,240,210,' + (rnd() * 0.10).toFixed(3) + ')';
      const r = 4 + rnd() * 30; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 7; i++){                                      // fallen render, bricks showing
      const x = rnd() * w, y = rnd() * h, pw = 30 + rnd() * 70, ph = 20 + rnd() * 40;
      g.save(); g.beginPath(); g.ellipse(x, y, pw / 2, ph / 2, rnd(), 0, 7); g.clip();
      g.fillStyle = litShade(base, -0.18); g.fillRect(x - pw, y - ph, pw * 2, ph * 2);
      g.fillStyle = 'rgba(70,45,25,0.5)';
      for (let yy = y - ph; yy < y + ph; yy += 12) g.fillRect(x - pw, yy, pw * 2, 2);
      for (let yy = y - ph, r = 0; yy < y + ph; yy += 12, r++) for (let xx = x - pw + (r % 2) * 14; xx < x + pw; xx += 28) g.fillRect(xx, yy, 2, 12);
      g.restore();
    }
    g.strokeStyle = 'rgba(60,40,20,0.45)'; g.lineWidth = 1;          // cracks
    for (let i = 0; i < 14; i++){
      let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 8; s++){ x += (rnd() - 0.5) * 30; y += rnd() * 22; g.lineTo(x, y); }
      g.stroke();
    }
    litWeather(g, w, h, rnd, 0.14);
  });
}
/* Packed earth with flagstones worn into it: the town's lanes and squares. */
function litEarthTexture(base, flags, seed){
  return litCanvas(512, 512, (g, w, h) => {
    const rnd = litRand(seed || 5);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++){ g.fillStyle = rnd() < 0.5 ? 'rgba(80,58,34,0.14)' : 'rgba(250,236,208,0.12)'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
    if (flags) for (let i = 0; i < 26; i++){
      const x = rnd() * w, y = rnd() * h, s = 30 + rnd() * 50;
      g.fillStyle = litShade(flags, (rnd() - 0.5) * 0.16);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + rnd() * 8); g.lineTo(x + s - rnd() * 8, y + s * 0.8); g.lineTo(x - rnd() * 6, y + s * 0.7); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(70,52,32,0.4)'; g.stroke();
    }
    litWeather(g, w, h, rnd, 0.10);
  });
}
/* Clean lab panels: pale painted boards on a 1.2m module with a dado. */
function litLabPanelTexture(){
  return litCanvas(512, 512, (g, w, h) => {
    const rnd = litRand(9);
    g.fillStyle = '#d4d8d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,70,72,0.35)';
    for (let x = 0; x <= w; x += 128) g.fillRect(x, 0, 2, h);
    g.fillStyle = '#6b7a7c'; g.fillRect(0, h - 70, w, 70);                // the dado band
    g.fillStyle = '#2f8a87'; g.fillRect(0, h - 76, w, 6);                 // a teal line over it
    for (let i = 0; i < 600; i++){ g.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.05).toFixed(3) + ')'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    for (let i = 0; i < 6; i++){ const x = rnd() * w; g.fillStyle = 'rgba(80,70,50,0.10)'; g.fillRect(x, h - 140 - rnd() * 100, 3 + rnd() * 6, 80 + rnd() * 120); }
  });
}
/* Lab floor: sealed concrete, square joints, scuffing along the walk lines. */
function litLabFloorTexture(){
  return litCanvas(512, 512, (g, w, h) => {
    const rnd = litRand(13);
    g.fillStyle = '#8f9897'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++){ g.fillStyle = rnd() < 0.5 ? 'rgba(40,46,46,0.10)' : 'rgba(230,236,236,0.10)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.fillStyle = 'rgba(40,44,44,0.45)';
    for (let x = 0; x <= w; x += 256) g.fillRect(x, 0, 2, h);
    for (let y = 0; y <= h; y += 256) g.fillRect(0, y, w, 2);
  });
}
function litShade(hex, v){
  const n = parseInt(hex.slice(1), 16), f = (c) => Math.max(0, Math.min(255, Math.round(c * (1 + v))));
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
/* Streaks down from the top and dust at the foot: everything out here
   weathers the same way. */
function litWeather(g, w, h, rnd, k){
  for (let i = 0; i < 24; i++){
    const x = rnd() * w, ww = 4 + rnd() * 20, hh = h * (0.2 + rnd() * 0.6);
    const gr = g.createLinearGradient(0, 0, 0, hh);
    gr.addColorStop(0, 'rgba(60,40,25,' + (k * rnd()).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(60,40,25,0)');
    g.fillStyle = gr; g.fillRect(x, 0, ww, hh);
  }
  const ft = g.createLinearGradient(0, h * 0.8, 0, h);
  ft.addColorStop(0, 'rgba(200,170,120,0)'); ft.addColorStop(1, 'rgba(200,170,120,' + (k * 1.2).toFixed(3) + ')');
  g.fillStyle = ft; g.fillRect(0, h * 0.8, w, h * 0.2);
}
/* The textured materials. Each is made once and cached by lighting.js's
   litMaterial (LIT_MATS), which calls this first. */
function litDesertMaterial(name){
  const tex = (c) => litTexOf(c, true);
  const mk = (canvas, rough, envK, extra) => {
    /* NOT CX_PLAINTOP: the town's lanes, roofs and the tier are box tops,
       and a top drawn as the texture's average colour was a flat beige
       floor across the whole town */
    return litPatch(new THREE.MeshStandardMaterial(Object.assign({ map: tex(canvas), roughness: rough, metalness: 0 }, extra || {})), 'cover', envK);
  };
  switch (name){
    case 'mud':        return mk(litMudTexture('#b98f62', 3), 0.95, 0.05);
    case 'ruin':       return mk(litMudTexture('#a98861', 21), 0.97, 0.04);
    case 'mudstep':    return mk(litMudTexture('#a88257', 31), 0.95, 0.05);
    case 'plaster':    return mk(litMudTexture('#e3ddd0', 41), 0.85, 0.12);
    case 'retain':     return mk(litBlockWork({ base: '#c2a179', joint: '#8a6f4f', bw: 96, bh: 40, gap: 2, vary: 0.16, seed: 7 }), 0.92, 0.06);
    case 'minaret':    return mk(litBlockWork({ base: '#d9c39c', joint: '#9c8664', bw: 64, bh: 32, gap: 1.5, vary: 0.10, seed: 8, stain: 0.12 }), 0.88, 0.08);
    case 'stonestep':  return mk(litBlockWork({ base: '#bea07a', joint: '#7c6448', bw: 128, bh: 64, gap: 2, vary: 0.14, seed: 15 }), 0.9, 0.06);
    case 'rock':       return mk(litBlockWork({ base: '#9b8468', joint: '#5f4e3b', bw: 128, bh: 56, gap: 3, vary: 0.22, seed: 11, stain: 0.3 }), 0.98, 0.04);
    case 'cistcol':    return mk(litBlockWork({ base: '#a58d6c', joint: '#66533d', bw: 160, bh: 48, gap: 2, vary: 0.18, seed: 12, stain: 0.35 }), 0.96, 0.05);
    case 'qanatwall':  return mk(litBlockWork({ base: '#a08566', joint: '#6a553e', bw: 110, bh: 46, gap: 2, vary: 0.2, seed: 16, stain: 0.3 }), 0.97, 0.04);
    case 'blockwall':  return mk(litBlockWork({ base: '#b3ab9c', joint: '#7d766b', bw: 128, bh: 64, gap: 2, vary: 0.08, seed: 17, stain: 0.2 }), 0.92, 0.08);
    case 'townground': return mk(litEarthTexture('#bf9f72', '#cdb38b', 5), 0.96, 0.04);
    case 'tierground': return mk(litEarthTexture('#c6a67a', null, 6), 0.98, 0.03);
    case 'spoil':      return mk(litEarthTexture('#c8aa7f', null, 18), 0.98, 0.03);
    case 'paving':     return mk(litEarthTexture('#cbb28c', '#ddc8a4', 19), 0.9, 0.06);
    case 'labwall':    return mk(litLabPanelTexture(), 0.7, 0.25);
    case 'labslab':    return mk(litLabFloorTexture(), 0.6, 0.35);
  }
  return null;
}
/* Plain paints for the rest, in the clutter kit's table:
   [colour, roughness, metalness, envK, round]. */
Object.assign(LIT_KIT_MATS, {
  liftshaft: [0x4d5a5e, 0.5, 0.5, 0.6, 0], plank: [0x6b5034, 0.9, 0, 0.1, 0], windcatcher: [0xb08860, 0.95, 0, 0.05, 0],
  palmtrunk: [0x5c4630, 0.95, 0, 0.05, 1], frond: [0x4f6b2f, 0.8, 0, 0.15, 0], frondDry: [0x8a7a45, 0.85, 0, 0.1, 0],
  planter: [0xb59a72, 0.9, 0, 0.05, 0], cafetable: [0x3a3d40, 0.5, 0.5, 0.5, 0], stall: [0x6e5236, 0.9, 0, 0.1, 0],
  awningA: [0x9b3b2a, 0.9, 0, 0.05, 0], awningB: [0xc9a54e, 0.9, 0, 0.05, 0], awningC: [0x2f5d6b, 0.9, 0, 0.05, 0],
  labbench: [0xd9dddc, 0.4, 0.1, 0.5, 0], packline: [0x7b8790, 0.45, 0.5, 0.6, 0], railcart: [0x5a4a3a, 0.6, 0.6, 0.4, 0],
  genset2: [0x3b5e3a, 0.5, 0.35, 0.5, 0], switchbank: [0x8d9497, 0.45, 0.45, 0.6, 0], pedestal: [0x24282c, 0.35, 0.6, 0.8, 0],
  spraydoor: [0xb8c4c6, 0.3, 0.6, 0.8, 0], scanpost: [0x2b3034, 0.35, 0.6, 0.8, 0], blender: [0xb4bcc0, 0.25, 0.85, 1.0, 1],
  pillpress: [0x6f7c84, 0.35, 0.7, 0.8, 0], blisterline: [0x9aa4a8, 0.3, 0.6, 0.8, 0], coldrack: [0xb7c4cc, 0.35, 0.6, 0.7, 0],
  freezer: [0xe4e8ea, 0.3, 0.2, 0.6, 0], bed: [0xbfc6c8, 0.5, 0.3, 0.5, 0], vitals: [0x2e3438, 0.4, 0.3, 0.6, 0],
  optable: [0x8e999e, 0.3, 0.7, 0.9, 0], surgrig: [0x3d4448, 0.35, 0.6, 0.8, 0], serverrack: [0x15181c, 0.45, 0.6, 0.6, 0],
  datacore: [0x1f3a52, 0.25, 0.7, 1.0, 0], holotable: [0x1d2328, 0.35, 0.6, 0.8, 0], wallscreen: [0x0b1a24, 0.2, 0.3, 1.2, 0],
  testrig: [0x434a4f, 0.4, 0.5, 0.6, 0], scrapbin: [0x3c4a3a, 0.7, 0.3, 0.3, 0], furnace: [0x3a3430, 0.6, 0.7, 0.4, 0],
  headsetshelf: [0x7a6a58, 0.7, 0.1, 0.2, 0], transformerhut: [0x9e978a, 0.9, 0.1, 0.1, 0], rooftank: [0x2c2c2e, 0.6, 0.1, 0.2, 1],
  truck: [0x6d6352, 0.6, 0.3, 0.4, 0], fueltank: [0x9a9c94, 0.45, 0.5, 0.6, 0], tyres: [0x161616, 0.9, 0, 0.1, 1],
  guardhut: [0x7f7a6c, 0.8, 0.2, 0.2, 0], pickup: [0xb9ad92, 0.4, 0.3, 0.7, 0], dieselpump: [0x5a6b42, 0.5, 0.4, 0.5, 0],
  fusebox: [0x8a8f86, 0.5, 0.5, 0.6, 0], twall: [0xa39b8c, 0.95, 0, 0.05, 0], sandbags: [0xa48b62, 0.98, 0, 0.03, 0],
  poolrim: [0xbfa57e, 0.9, 0, 0.05, 0], tinroof: [0x8a8478, 0.5, 0.6, 0.6, 0], console: [0x2a3036, 0.45, 0.5, 0.6, 0],
  wood: [0x6b5034, 0.9, 0, 0.1, 1], trough: [0xa9906c, 0.9, 0, 0.05, 0], sacks: [0xb49a6e, 0.98, 0, 0.03, 0], cart: [0x6b5034, 0.85, 0, 0.1, 0], greencross: [0x1f8a46, 0.5, 0, 0.3, 0], bulb: [0xffe6b0, 0.3, 0, 0.3, 1],
});
/* Tessellation for the town's big plain surfaces (lighting.js's plain-box
   draw reads this): the mound's fill, its walls and skins, the houses. At
   the cover's 0.75m a 40m slab of fill is thousands of quads, and every
   vertex is a point the bake has to light - the first cut of this map took
   28s to bake. Metres per quad. */
const LIT_SEG_BIG = { rock: 4, retain: 2.5, townground: 4, tierground: 4, labwall: 2.5, labslab: 4, spoil: 3, qanatwall: 3,
                      mud: 1.6, ruin: 2, stonestep: 2, mudstep: 2, minaret: 2, plaster: 2, blockwall: 2.5, cistcol: 2 };
/* What is drawn special rather than as a plain box. */
Object.assign(LIT_DRAW, {
  /* the column that holds the stolen copy: a steel drum on a dark plinth,
     a glowing band where the copy sits, cables up into the ceiling */
  prototype(G, b){
    const N = b.n || 9;
    litDrumPrism(G('steel'),  b.x, b.z, b.r, N, 0, 0.6, { tile: 2 });
    litDrumPrism(G('vessel'), b.x, b.z, b.r, N, 0.6, 2.2, { tile: 2 });
    litDrumPrism(G('screenglow'), b.x, b.z, b.r + 0.005, N, 2.2, 2.6, { tile: 2 });
    litDrumPrism(G('vessel'), b.x, b.z, b.r, N, 2.6, b.h, { tile: 2, top: true, seg: 2 });
    for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2, cx = b.x + Math.cos(a) * 0.9, cz = b.z + Math.sin(a) * 0.9;
      litCyl(G('cable'), cx, b.h, cz, cx * 0.6 + b.x * 0.4, 6.8, cz * 0.6 + b.z * 0.4, 0.07, 0.07, 6, 1, false, false); }
  },
  /* the dry fountain: a stone basin, a dark dry floor, a column in the middle */
  fountain(G, b){
    const N = b.n || 9;
    litDrumPrism(G('minaret'), b.x, b.z, b.r, N, 0, b.h, { tile: 1.5, top: true, seg: 2 });
    litCyl(G('rock'), b.x, b.h, b.z, b.x, b.h + 0.01, b.z, b.r - 0.25, b.r - 0.25, 24, 1, false, true);
    litCyl(G('minaret'), b.x, b.h, b.z, b.x, b.h + 1.1, b.z, 0.2, 0.16, 10, 1, false, true);
    litCyl(G('minaret'), b.x, b.h + 1.1, b.z, b.x, b.h + 1.2, b.z, 0.5, 0.45, 14, 1, true, true);
  },
  palmtrunk(G, b){ /* drawn by the palm prop over it; the box is its collision */ },
  /* stair treads: plain blocks, no bevel (a bevelled tread is four times
     the triangles and the bake lights every one of them) */
  stonestep(G, b, x0, z0, x1, z1){ litBox(G('stonestep'), x0, 0, z0, x1, b.h, z1, { seg: 3, tile: 2 }); },
  mudstep(G, b, x0, z0, x1, z1){ litBox(G('mudstep'), x0, 0, z0, x1, b.h, z1, { seg: 3, tile: 2 }); },
  windcatcher(G, b, x0, z0, x1, z1){
    litBox(G('mud'), x0, 0, z0, x1, b.h, z1, { bevel: 0.04, seg: 1, tile: 3 });
    for (const [ax, az, bx2, bz] of [[x0 - 0.01, z0 + 0.25, x0 - 0.01, z1 - 0.25], [x1 + 0.01, z0 + 0.25, x1 + 0.01, z1 - 0.25]])
      for (let y = b.h - 1.6; y < b.h - 0.3; y += 0.35) litBox(G('vitals'), Math.min(ax, bx2) - 0.02, y, az, Math.max(ax, bx2) + 0.02, y + 0.12, bz, { noTop: true });
  },
  fusebox(G, b, x0, z0, x1, z1){
    litBox(G('fusebox'), x0, 0.6, z0, x1, b.h, z1, { bevel: 0.02, tile: 1 });
    litBox(G('steel'), (x0 + x1) / 2 - 0.05, 0, (z0 + z1) / 2 - 0.05, (x0 + x1) / 2 + 0.05, 0.6, (z0 + z1) / 2 + 0.05, {});
    litBox(G('hazard'), x0 - 0.005, b.h - 0.25, z0 - 0.005, x1 + 0.005, b.h - 0.12, z1 + 0.005, { noTop: true });
  },
  hidden(){},
  /* the outline's wall (oasis.js THE OUTLINE): its collision is 11m like
     the site's, drawn as a crumbling mud wall 2.6-3.6 high, broken at the
     top. Above that it is air you cannot pass, as the old wall always was. */
  edgewall(G, b, x0, z0, x1, z1){
    const g = G('ruin'), along = (x1 - x0) >= (z1 - z0), L = along ? x1 - x0 : z1 - z0;
    let seed = Math.abs(Math.round(b.x * 13 + b.z * 7)) + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let a = 0; a < L - 1e-6; ){
      const step = Math.min(L - a, 1.5 + rnd() * 2), h = 2.6 + rnd() * 1.0;
      if (along) litBox(g, x0 + a, 0, z0, x0 + a + step, h, z1, { seg: 2, tile: 3 });
      else litBox(g, x0, 0, z0 + a, x1, h, z0 + a + step, { seg: 2, tile: 3 });
      a += step;
    }
  },
  vaultdoor(){ /* drawn by mission.js, which slides it open */ },
});
/* The props this map adds. */
Object.assign(LIT_PROP, {
  /* A date palm: a slightly bent trunk with leaf scars, a crown of fronds
     drooping out and down, a few dead ones hanging under them, and date
     clusters. Everything over the 4m collision box is out of reach. */
  palm(G, p){
    const rnd = litRand(p.seed || 1), h = p.h, lean = (rnd() - 0.5) * 0.6, lz = (rnd() - 0.5) * 0.6;
    const pts = []; for (let i = 0; i <= 4; i++){ const t = i / 4; pts.push([p.x + lean * t * t, p.y + h * t, p.z + lz * t * t]); }
    for (let i = 0; i < 4; i++){
      const a = pts[i], c = pts[i + 1], r0 = 0.24 - i * 0.018, r1 = 0.24 - (i + 1) * 0.018;
      litCyl(G('palmtrunk'), a[0], a[1], a[2], c[0], c[1], c[2], r0, r1, 6, 1, false, false);
    }
    const top = pts[4];
    for (let k = 0; k < 14; k++){
      const az = k / 14 * Math.PI * 2 + rnd() * 0.3, dry = k > 10, len = 2.6 + rnd() * 1.2, droop = dry ? -2.2 : -0.6 - rnd() * 0.8;
      const dx = Math.cos(az), dz = Math.sin(az), ex = top[0] + dx * len, ey = top[1] + droop, ez = top[2] + dz * len;
      const mx = top[0] + dx * len * 0.5, my = top[1] + 0.45 + droop * 0.2, mz = top[2] + dz * len * 0.5;
      /* the frond: two quads, a thin rib to the tip, wide in the middle */
      const g = G(dry ? 'frondDry' : 'frond'), px = -dz * 0.45, pz = dx * 0.45;
      litDQuad(g, [top[0], top[1], top[2]], [mx + px, my, mz + pz], [ex, ey, ez], [mx - px, my, mz - pz]);
    }
    for (let k = 0; k < 3; k++){ const a = rnd() * 6.28; litCyl(G('palmtrunk'), top[0] + Math.cos(a) * 0.3, top[1] - 0.2, top[2] + Math.sin(a) * 0.3, top[0] + Math.cos(a) * 0.45, top[1] - 1.0, top[2] + Math.sin(a) * 0.45, 0.16, 0.08, 6, 1, true, true); }
  },
  /* Still water: the pool (an ellipse) or the cistern (a rectangle), a
     surface a little over the floor you wade on. */
  water(G, p){
    const g = G('poolwater');
    if (p.rx){
      const N = 48, c = [p.x, p.y, p.z];
      for (let i = 0; i < N; i++){
        const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
        litDTri(g, c, [p.x + Math.cos(a1) * p.rx, p.y, p.z + Math.sin(a1) * p.rz], [p.x + Math.cos(a0) * p.rx, p.y, p.z + Math.sin(a0) * p.rz]);
      }
    } else litGrid(g, p.x0, p.y, p.z0, 0,0,1, 1,0,0, p.z1 - p.z0, p.x1 - p.x0, 0,1,0, 99, 99, 4, 4);
  },
  reeds(G, p){
    const rnd = litRand(p.seed || 1), g = G('frond');
    for (let i = 0; i < 140; i++){
      const a = rnd() * Math.PI * 2, rr = 0.85 + rnd() * 0.25, x = p.x + Math.cos(a) * p.rx * rr, z = p.z + Math.sin(a) * p.rz * rr, h = 0.7 + rnd() * 0.9;
      litCyl(g, x, 0, z, x + (rnd() - 0.5) * 0.3, h, z + (rnd() - 0.5) * 0.3, 0.025, 0.005, 4, 1, false, false);
    }
  },
  /* the souk's awnings: strips of cloth across the lane, sagging a little,
     in three faded colours */
  awnings(G, p){
    const rnd = litRand(23); let i = 0;
    for (let x = p.x0; x < p.x1 - 0.5; x += 3.2, i++){
      const g = G(['awningA', 'awningB', 'awningC'][i % 3]), x1 = Math.min(p.x1, x + 3.0), sag = 0.25 + rnd() * 0.2;
      const zm = (p.z0 + p.z1) / 2;
      litDQuad(g, [x, p.y, p.z0], [x1, p.y, p.z0], [x1, p.y - sag, zm], [x, p.y - sag, zm]);
      litDQuad(g, [x, p.y - sag, zm], [x1, p.y - sag, zm], [x1, p.y, p.z1], [x, p.y, p.z1]);
    }
  },
  /* the minaret's lantern and dome over its roof */
  minarettop(G, p){
    const h = p.half - 0.6;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) litBox(G('minaret'), p.x + sx * h - 0.2, p.y, p.z + sz * h - 0.2, p.x + sx * h + 0.2, p.y + 2.2, p.z + sz * h + 0.2, {});
    litBox(G('minaret'), p.x - h - 0.4, p.y + 2.2, p.z - h - 0.4, p.x + h + 0.4, p.y + 2.6, p.z + h + 0.4, {});
    litCyl(G('minaret'), p.x, p.y + 2.6, p.z, p.x, p.y + 4.4, p.z, h + 0.2, 0.25, 16, 1, false, true);
    litCyl(G('brasskit'), p.x, p.y + 4.4, p.z, p.x, p.y + 6.0, p.z, 0.06, 0.03, 6, 1, false, true);
  },
  /* the old well's lifting frame: two posts, a beam, a wheel, a rope */
  wellframe(G, p){
    const g = G('wood');
    litCyl(g, p.x, 0, p.z - 1.8, p.x, p.y + 1.6, p.z - 1.6, 0.09, 0.08, 6, 1, false, true);
    litCyl(g, p.x, 0, p.z + 1.8, p.x, p.y + 1.6, p.z + 1.6, 0.09, 0.08, 6, 1, false, true);
    litCyl(g, p.x, p.y + 1.55, p.z - 1.7, p.x, p.y + 1.55, p.z + 1.7, 0.08, 0.08, 6, 1, true, true);
    litCyl(g, p.x - 0.06, p.y + 1.25, p.z, p.x + 0.06, p.y + 1.25, p.z, 0.32, 0.32, 12, 1, true, true);
    litCyl(G('cable'), p.x, p.y + 0.95, p.z, p.x, 0.6, p.z, 0.015, 0.015, 4, 1, false, false);
  },
  /* the checkpoint's striped boom gate, raised */
  boomgate(G, p){
    litBox(G('steel'), p.x - 0.2, 0, p.z - 0.2, p.x + 0.2, p.y + 0.2, p.z + 0.2, {});
    const L = p.len, a = 1.25, ex = p.x, ey = p.y + Math.sin(a) * L, ez = p.z + Math.cos(a) * L;
    for (let i = 0; i < 8; i++){ const t0 = i / 8, t1 = (i + 1) / 8;
      litCyl(G(i % 2 ? 'white' : 'vanstripe'), p.x, p.y + (ey - p.y) * t0, p.z + (ez - p.z) * t0, p.x, p.y + (ey - p.y) * t1, p.z + (ez - p.z) * t1, 0.07, 0.07, 6, 1, i === 0, i === 7); }
    void ex;
  },
  /* the cistern's work lamps, hung on cables (they are lights in the bake too) */
  worklamps(G, p){
    for (const [x, z] of p.pts){
      litCyl(G('cable'), x, 5.99, z, x, p.y + 0.15, z, 0.012, 0.012, 4, 1, false, false);
      litCyl(G('steel'), x, p.y + 0.15, z, x, p.y, z, 0.05, 0.22, 10, 1, false, true);
      litCyl(G('lamp'), x, p.y - 0.01, z, x, p.y, z, 0.2, 0.2, 10, 1, true, false);
    }
  },
  /* the clinic's sign: a white board with the green cross */
  clinicsign(G, p){
    litBox(G('white'), p.x - 1.4, p.y, p.z - 0.12, p.x + 1.4, p.y + 0.8, p.z, {});
    litBox(G('greencross'), p.x - 0.12, p.y + 0.12, p.z - 0.14, p.x + 0.12, p.y + 0.68, p.z - 0.12, {});
    litBox(G('greencross'), p.x - 0.28, p.y + 0.28, p.z - 0.14, p.x + 0.28, p.y + 0.52, p.z - 0.12, {});
  },
  /* three lamps over the lab door, one per fuse (dark until stage 2) */
  fuselamps(G, p){ for (let i = 0; i < 3; i++) litCyl(G('vitals'), p.x, p.y, p.z + (i - 1) * 0.4, p.x + 0.12, p.y, p.z + (i - 1) * 0.4, 0.11, 0.11, 10, 1, true, true); },
  /* the caravanserai's arcade: a row of dark arched openings on a range's
     face (the rooms behind are the range's solid depth) */
  arcade(G, p){
    const g = G('vitals'), along = p.face === 'S' || p.face === 'N', a0 = along ? p.x0 : p.z0, a1 = along ? p.x1 : p.z1;
    for (let a = a0 + 1.0; a + 1.6 <= a1 - 0.6; a += 3.0){
      const w = 1.6, top = p.h - 0.4;
      const pts = [];
      for (let i = 0; i <= 8; i++){ const t = Math.PI * i / 8; pts.push([a + w / 2 - Math.cos(t) * w / 2, top - 0.8 + Math.sin(t) * 0.8]); }
      for (let i = 0; i < 8; i++){
        const [u0, v0] = pts[i], [u1, v1] = pts[i + 1];
        const P0 = along ? [u0, 0, p.z + 0.01] : [p.x + 0.01, 0, u0], P1 = along ? [u1, 0, p.z + 0.01] : [p.x + 0.01, 0, u1];
        litDQuad(g, [P0[0], 0, P0[2]], [P1[0], 0, P1[2]], [P1[0], v1, P1[2]], [P0[0], v0, P0[2]]);
      }
    }
  },
  chimneycap(G, p){ litBox(G('rock'), p.x - 1.3, p.y, p.z - 1.3, p.x + 1.3, p.y + 0.12, p.z - 1.0, {}); },
});
/* the cistern's lamps in the bake (lighting.js litPanelLights asks this) */
function litDesertLights(p, out){
  if (p.kind === 'worklamps') for (const [x, z] of p.pts) out.push(x, p.y - 0.02, z, 0.25, 0.25, LIT.worklampL * 0.8);
}
/* Two triangle helpers on litGeo's arrays: positions, normals, uvs, indices. */
function litDTri(g, a, b, c){
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const i0 = g.p.length / 3;
  for (const q of [a, b, c]){ g.p.push(q[0], q[1], q[2]); g.n.push(nx, ny, nz); g.uv.push(q[0] * 0.25, q[2] * 0.25); }
  g.i.push(i0, i0 + 1, i0 + 2);
}
function litDQuad(g, a, b, c, d){ litDTri(g, a, b, c); litDTri(g, a, c, d); litDTri(g, a, c, b); litDTri(g, a, d, c); }

/* ---------------------------------------------------------------------
   THE GROUND (lighting.js litGroundTexture calls this before its own kinds)
   --------------------------------------------------------------------- */
function litDesertGround(g, of, X, Z, k, rnd){
  for (const q of of('sand')){
    const x0 = X(q.x0), z0 = Z(q.z0), w = (q.x1 - q.x0) * k, d = (q.z1 - q.z0) * k;
    g.fillStyle = '#c4a678'; g.fillRect(x0, z0, w, d);
    for (let i = 0, n = Math.ceil(w * d / 1600); i < n; i++){            // drifts and darker grit
      const x = x0 + rnd() * w, z = z0 + rnd() * d, r = 10 + rnd() * 60, t = rnd();
      const col = t < 0.5 ? 'rgba(176,142,98,' : 'rgba(222,196,152,';
      const gr = g.createRadialGradient(x, z, 0, x, z, r);
      gr.addColorStop(0, col + (0.2 + rnd() * 0.3).toFixed(2) + ')'); gr.addColorStop(1, col + '0)');
      g.save(); g.translate(x, z); g.scale(1, 0.35 + rnd() * 0.4); g.translate(-x, -z);
      g.fillStyle = gr; g.fillRect(x - r, z - r, r * 2, r * 2); g.restore();
    }
    for (let i = 0, n = Math.ceil(w * d / 5); i < n; i++){ g.fillStyle = rnd() < 0.5 ? 'rgba(120,96,64,0.25)' : 'rgba(236,216,180,0.22)'; g.fillRect(x0 + rnd() * w, z0 + rnd() * d, 1, 1); }
  }
  for (const q of of('grove')){
    const x0 = X(q.x0), z0 = Z(q.z0), w = (q.x1 - q.x0) * k, d = (q.z1 - q.z0) * k;
    for (let i = 0, n = Math.ceil(w * d / 500); i < n; i++){                // patchy irrigated ground, dark earth and dry grass
      const x = x0 + rnd() * w, z = z0 + rnd() * d, r = 6 + rnd() * 26, t = rnd();
      const col = t < 0.35 ? 'rgba(98,84,54,' : t < 0.75 ? 'rgba(112,118,66,' : 'rgba(150,138,86,';
      const gr = g.createRadialGradient(x, z, 0, x, z, r);
      gr.addColorStop(0, col + (0.35 + rnd() * 0.35).toFixed(2) + ')'); gr.addColorStop(1, col + '0)');
      g.fillStyle = gr; g.fillRect(x - r, z - r, r * 2, r * 2);
    }
  }
  for (const q of of('pool')){
    g.save(); g.translate(X(q.x), Z(q.z)); g.scale(q.rx * k, q.rz * k);
    g.fillStyle = '#5a5a40'; g.beginPath(); g.arc(0, 0, 1.08, 0, 7); g.fill();             // the wet margin
    g.fillStyle = '#2f4a48'; g.beginPath(); g.arc(0, 0, 1.0, 0, 7); g.fill();               // the bed seen through the water
    g.restore();
  }
  for (const q of of('water')){
    const x0 = X(q.x0), z0 = Z(q.z0), w = (q.x1 - q.x0) * k, d = (q.z1 - q.z0) * k;
    g.fillStyle = '#3e4a42'; g.fillRect(x0, z0, w, d);
    for (let i = 0, n = Math.ceil(w * d / 40); i < n; i++){ g.fillStyle = 'rgba(20,28,26,0.25)'; g.fillRect(x0 + rnd() * w, z0 + rnd() * d, 2, 2); }
  }
  for (const q of of('channel')){
    const horiz = Math.abs(q.x1 - q.x0) > Math.abs(q.z1 - q.z0), h = q.w / 2;
    const r = horiz ? [Math.min(q.x0, q.x1), q.z0 - h, Math.max(q.x0, q.x1), q.z0 + h] : [q.x0 - h, Math.min(q.z0, q.z1), q.x0 + h, Math.max(q.z0, q.z1)];
    g.fillStyle = '#7d6a4a'; g.fillRect(X(r[0]) - 2, Z(r[1]) - 2, (r[2] - r[0]) * k + 4, (r[3] - r[1]) * k + 4);
    g.fillStyle = '#3d5452'; g.fillRect(X(r[0]), Z(r[1]), (r[2] - r[0]) * k, (r[3] - r[1]) * k);
  }
}

/* ---------------------------------------------------------------------
   THE EDGE: a crumbling mud wall round the site, dunes over it, and
   beyond, more desert - ridges of dunes, flat-topped mesas, a far town,
   a line of telegraph poles along the road. One unlit vertex-coloured
   mesh, as the power station's far world is.
   --------------------------------------------------------------------- */
function litDesertBoundary(D){
  const g = litGeo(), rnd = litRand(41), H = 3.0;
  const sides = [[-D, -D, 1, 0, 0, 1], [D, D, -1, 0, 0, -1], [-D, D, 0, -1, 1, 0], [D, -D, 0, 1, -1, 0]];
  for (const [ox, oz, ux, uz, nx, nz] of sides){
    for (let t = 0; t < 2 * D; t += 4){
      const hh = H * (0.7 + rnd() * 0.45), x = ox + ux * t, z = oz + uz * t;
      const x0 = Math.min(x, x + ux * 4), x1 = Math.max(x, x + ux * 4), z0 = Math.min(z, z + uz * 4), z1 = Math.max(z, z + uz * 4);
      litBox(g, x0 - Math.abs(nx) * 0.6, 0, z0 - Math.abs(nz) * 0.6, x1 + Math.abs(nx) * 0.6, hh, z1 + Math.abs(nz) * 0.6, { seg: 2, tile: 3 });
    }
  }
  litAdd(new THREE.Mesh(litGeoDone(g), litMaterial('ruin')), true);
}
function litDesertFar(map){
  const P = [], C = [], I = [];
  const push = (x, y, z, c) => { P.push(x, y, z); C.push(c[0], c[1], c[2]); return P.length / 3 - 1; };
  const sun = new THREE.Vector3().fromArray(LIT_DESERT.sun).normalize();
  const shade = (base, n) => { const l = 0.55 + 0.6 * Math.max(0, n.dot(sun)); return [base[0] * l, base[1] * l, base[2] * l]; };
  const rnd = litRand(59);
  /* dunes: rings of ridges, each a strip of triangles with its crest
     wandering in height, lit on the sun side and shaded on the other */
  const ring = (r0, r1, h, base, n, ph) => {
    const seg = 160, rows = [];
    for (let j = 0; j <= 2; j++){
      const row = [];
      for (let i = 0; i <= seg; i++){
        const a = i / seg * Math.PI * 2, rr = j === 0 ? r0 : j === 1 ? (r0 + r1) / 2 : r1;
        const crest = j === 1 ? h * (0.55 + 0.45 * Math.sin(a * n + ph) * Math.sin(a * (n + 3) + ph * 2)) : 0;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const nrm = new THREE.Vector3(Math.cos(a) * (j === 0 ? -1 : 1) * 0.5, 1, Math.sin(a) * (j === 0 ? -1 : 1) * 0.5).normalize();
        row.push(push(x, crest - 0.2, z, shade(base, nrm)));
      }
      rows.push(row);
    }
    for (let j = 0; j < 2; j++) for (let i = 0; i < seg; i++){ const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i], d = rows[j + 1][i + 1]; I.push(a, c, b, b, c, d); }
  };
  ring(152, 200, 9, [0.80, 0.66, 0.46], 7, 0.3);
  ring(190, 260, 16, [0.78, 0.63, 0.44], 5, 1.7);
  ring(250, 340, 24, [0.74, 0.60, 0.43], 4, 2.9);
  /* the far plain under all of it */
  { const a = push(-460, -0.3, -460, [0.72, 0.6, 0.44]), b = push(460, -0.3, -460, [0.72, 0.6, 0.44]), c = push(460, -0.3, 460, [0.72, 0.6, 0.44]), d = push(-460, -0.3, 460, [0.72, 0.6, 0.44]); I.push(a, c, b, a, d, c); }
  /* mesas: flat-topped rock, banded, on the horizon */
  for (let k = 0; k < 7; k++){
    const a = rnd() * Math.PI * 2, r = 360 + rnd() * 70, cx = Math.cos(a) * r, cz = Math.sin(a) * r, R = 18 + rnd() * 28, Hh = 22 + rnd() * 30, N = 10;
    const top = [], bot = [];
    for (let i = 0; i <= N; i++){
      const t = i / N * Math.PI * 2, rr = R * (0.8 + 0.25 * Math.sin(t * 3 + k));
      const n = new THREE.Vector3(Math.cos(t), 0.15, Math.sin(t));
      bot.push(push(cx + Math.cos(t) * rr * 1.3, 0, cz + Math.sin(t) * rr * 1.3, shade([0.62, 0.45, 0.34], n)));
      top.push(push(cx + Math.cos(t) * rr, Hh, cz + Math.sin(t) * rr, shade([0.70, 0.52, 0.38], n)));
    }
    for (let i = 0; i < N; i++) I.push(bot[i], top[i], bot[i + 1], bot[i + 1], top[i], top[i + 1]);
    const c = push(cx, Hh, cz, [0.78, 0.6, 0.44]); for (let i = 0; i < N; i++) I.push(c, top[i + 1], top[i]);
  }
  /* a far town to the north-east: low boxes and one tower */
  const boxAt = (x, z, w, d, h, col) => {
    const v = [[x - w, 0, z - d], [x + w, 0, z - d], [x + w, 0, z + d], [x - w, 0, z + d], [x - w, h, z - d], [x + w, h, z - d], [x + w, h, z + d], [x - w, h, z + d]];
    const lit = [shade(col, new THREE.Vector3(0, 0, -1)), shade(col, new THREE.Vector3(1, 0, 0)), shade(col, new THREE.Vector3(0, 0, 1)), shade(col, new THREE.Vector3(-1, 0, 0)), shade(col, new THREE.Vector3(0, 1, 0))];
    const faces = [[0, 1, 5, 4, 0], [1, 2, 6, 5, 1], [2, 3, 7, 6, 2], [3, 0, 4, 7, 3], [4, 5, 6, 7, 4]];
    for (const f of faces){ const c = lit[f[4]]; const ids = f.slice(0, 4).map(q => push(v[q][0], v[q][1], v[q][2], c)); I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]); }
  };
  for (let k = 0; k < 40; k++){ const a = -0.8 + rnd() * 0.5, r = 300 + rnd() * 40; boxAt(Math.cos(a) * r, Math.sin(a) * r, 3 + rnd() * 5, 3 + rnd() * 5, 4 + rnd() * 8, [0.78, 0.66, 0.5]); }
  boxAt(Math.cos(-0.55) * 318, Math.sin(-0.55) * 318, 2.2, 2.2, 34, [0.82, 0.72, 0.56]);
  /* telegraph poles along the road east */
  for (let x = 160; x < 440; x += 26) boxAt(x, 16, 0.18, 0.18, 8, [0.32, 0.26, 0.2]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setIndex(I);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  m.userData.ownMaterial = true;
  litAdd(m, false); m.receiveShadow = false;
  void map;
}

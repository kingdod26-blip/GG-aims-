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
/* packed dates: rows of glossy ovals over a dark gap, each with a highlight */
function litDatesTexture(cols, gap){
  return litCanvas(128, 128, (g, w, h) => {
    const rnd = litRand(cols.length * 97 + gap.length);
    g.fillStyle = gap; g.fillRect(0, 0, w, h);
    for (let y = -6, row = 0; y < h + 12; y += 11, row++) for (let x = (row % 2) * 7 - 7; x < w + 14; x += 14){
      const cx = x + (rnd() - 0.5) * 3, cy = y + (rnd() - 0.5) * 3;
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.beginPath(); g.ellipse(cx, cy, 6, 7.5, (rnd() - 0.5) * 0.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,240,210,0.35)'; g.beginPath(); g.ellipse(cx - 2, cy - 3, 1.6, 2.4, -0.4, 0, Math.PI * 2); g.fill();
    }
  });
}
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
    /* the date bunches: packed fruit, ripe (red-brown) and khalal (yellow) */
    case 'dates':      return mk(litDatesTexture(['#45190b', '#52200d', '#3a1508', '#5e2810'], '#200b05'), 0.45, 0.2);
    case 'datesY':     return mk(litDatesTexture(['#a87c1c', '#b48622', '#9a7016', '#bd922c'], '#4e390c'), 0.5, 0.15);
    case 'datestalk':  return mk(litMudTexture('#d69a3c', 33), 0.8, 0.05);
    case 'mudstep':    return mk(litMudTexture('#a88257', 31), 0.95, 0.05);
    case 'plaster':    return mk(litMudTexture('#e3ddd0', 41), 0.85, 0.12);
    case 'retain':     return mk(litBlockWork({ base: '#c2a179', joint: '#8a6f4f', bw: 96, bh: 40, gap: 2, vary: 0.16, seed: 7 }), 0.92, 0.06);
    case 'minaret':    return mk(litBlockWork({ base: '#d9c39c', joint: '#9c8664', bw: 64, bh: 32, gap: 1.5, vary: 0.10, seed: 8, stain: 0.12 }), 0.88, 0.08);
    case 'cheek':      return litDesertMaterial('retain');
    case 'stonenose':  return mk(litBlockWork({ base: '#d8c19a', joint: '#a08a66', bw: 256, bh: 512, gap: 1, vary: 0.06, seed: 16, stain: 0.08 }), 0.85, 0.08);
    case 'mudnose':    return mk(litMudTexture('#c6a679', 32), 0.92, 0.06);
    case 'stonestep':  return mk(litBlockWork({ base: '#bea07a', joint: '#7c6448', bw: 128, bh: 64, gap: 2, vary: 0.14, seed: 15 }), 0.9, 0.06);
    case 'rock':       return mk(litBlockWork({ base: '#9b8468', joint: '#5f4e3b', bw: 128, bh: 56, gap: 3, vary: 0.22, seed: 11, stain: 0.3 }), 0.98, 0.04);
    case 'cistcol':    return mk(litBlockWork({ base: '#a58d6c', joint: '#66533d', bw: 160, bh: 48, gap: 2, vary: 0.18, seed: 12, stain: 0.35 }), 0.96, 0.05);
    case 'qanatwall':  return mk(litBlockWork({ base: '#a08566', joint: '#6a553e', bw: 110, bh: 46, gap: 2, vary: 0.2, seed: 16, stain: 0.3 }), 0.97, 0.04);
    case 'blockwall':  return mk(litBlockWork({ base: '#b3ab9c', joint: '#7d766b', bw: 128, bh: 64, gap: 2, vary: 0.08, seed: 17, stain: 0.2 }), 0.92, 0.08);
    case 'townground': return mk(litEarthTexture('#bf9f72', '#cdb38b', 5), 0.96, 0.04);
    case 'tierground': return mk(litEarthTexture('#c6a67a', null, 6), 0.98, 0.03);
    case 'spoil':      return mk(litEarthTexture('#c8aa7f', null, 18), 0.98, 0.03);
    case 'dunesand':   return mk(litEarthTexture('#4a3b28', '#524230', 23), 0.98, 0.03);
    case 'paving':     return mk(litEarthTexture('#cbb28c', '#ddc8a4', 19), 0.9, 0.06);
    case 'labwall':    return mk(litLabPanelTexture(), 0.7, 0.25);
    case 'labslab':    return mk(litLabFloorTexture(), 0.6, 0.35);
    /* the collapse's heap (stage 3): broken fill and dust, the concrete of
       the lab's shell, and the embers round where the engine blew */
    case 'rubble':     return mk(litEarthTexture('#6f6152', '#7d6c5a', 29), 0.98, 0.03);
    case 'rubbleconc': return mk(litEarthTexture('#85817a', null, 37), 0.95, 0.04);
    case 'ember':      return new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.05, 0.22) });
  }
  return null;
}
/* Plain paints for the rest, in the clutter kit's table:
   [colour, roughness, metalness, envK, round]. */
Object.assign(LIT_KIT_MATS, {
  liftshaft: [0x4d5a5e, 0.5, 0.5, 0.6, 0], rubbleburnt: [0x2c2521, 0.98, 0, 0.03, 0], rebar: [0x4b3326, 0.7, 0.55, 0.3, 1], plank: [0x6b5034, 0.9, 0, 0.1, 0], windcatcher: [0xb08860, 0.95, 0, 0.05, 0],
  palmtrunk: [0x5c4630, 0.95, 0, 0.05, 1], frond: [0x4f6b2f, 0.8, 0, 0.15, 0], frondDry: [0x8a7a45, 0.85, 0, 0.1, 0],
  scrubG: [0x4e5a33, 0.9, 0, 0.08, 0], scrubD: [0x8a7a48, 0.92, 0, 0.06, 0], scrubTwig: [0x5b4630, 0.95, 0, 0.04, 0],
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
                      mud: 1.6, ruin: 2, stonestep: 2, mudstep: 2, cheek: 2.5, minaret: 2, plaster: 2, blockwall: 2.5, cistcol: 2 };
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
  stonestep(G, b, x0, z0, x1, z1){ litTread(G, b, x0, z0, x1, z1, 'stonestep', 'stonestep', 'stonenose', 2); },
  mudstep(G, b, x0, z0, x1, z1){ litTread(G, b, x0, z0, x1, z1, 'mudstep', 'mudstep', 'mudnose', 2); },
  /* a cheek wall beside a flight: one box a tread, drawn as a piece of one
     sloping wall (its top falls `rs` toward the stair's foot) with a coping */
  cheek(G, b, x0, z0, x1, z1){ litCheek(G, b, x0, z0, x1, z1); },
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
  cistdoor(){ /* the cistern's shutters: drawn by mission.js, which drops them for the lockdown */ },
  labdoor(){ /* the lab stair's door: drawn by mission.js, which sinks it open */ },
  hdoor(){ /* an H door's leaf: drawn by mission.js (THE H DOORS), which slides it open */ },
  flueseal(){ /* the flue's hatch: drawn by mission.js, which slides it off once the drive is taken */ },
});
/* Lab stair treads (they carry `sd`; the power station's have none and keep
   their old drawer): steel with a chequer top and a yellow nosing. */
{ const old = LIT_DRAW.steptread;
  LIT_DRAW.steptread = function(G, b, x0, z0, x1, z1){
    if (!b.sd) return old(G, b, x0, z0, x1, z1);
    litTread(G, b, x0, z0, x1, z1, 'galv', 'grating', 'yellow', 1);
  };
}
/* ---------------------------------------------------------------------
   STAIRS THAT READ AS STAIRS (2026-12-04, Jack: the stairs on 绿洲镇
   "looks wrong", all of them). Every tread is its own collision box, and
   litBox textured each one from its own corner, so the side of a flight
   was a jumble of bricks that restarted every 29cm and a riser was a
   random slice of a block. Now the sides are textured in WORLD space (u
   along the face, v = height), so a flight's side is one wall; the riser
   gets a lighter nosing band and the top a nosing strip, so each step's
   edge reads. `sd` ('x+' ...) is the way the stair climbs: the riser is
   the face looking the other way. Nothing here changes a collision box.
   --------------------------------------------------------------------- */
function litTread(G, b, x0, z0, x1, z1, mSide, mTop, mNose, tile){
  const h = b.h, y = b.y || 0, sd = b.sd || '', t = tile, s = 2;
  const gS = G(mSide), gT = G(mTop), gN = G(mNose);
  const NOSE = Math.min(0.05, h * 0.4), LIP = 0.05;
  const dx = x1 - x0, dz = z1 - z0;
  /* the top, with a nosing strip along the riser's edge */
  const lip = { 'x+': [x0, x0 + LIP, z0, z1], 'x-': [x1 - LIP, x1, z0, z1], 'z+': [x0, x1, z0, z0 + LIP], 'z-': [x0, x1, z1 - LIP, z1] }[sd];
  const rest = { 'x+': [x0 + LIP, x1, z0, z1], 'x-': [x0, x1 - LIP, z0, z1], 'z+': [x0, x1, z0 + LIP, z1], 'z-': [x0, x1, z0, z1 - LIP] }[sd] || [x0, x1, z0, z1];
  const top = (g, q) => litGrid(g, q[0], h, q[2], 0, 0, 1, 1, 0, 0, q[3] - q[2], q[1] - q[0], 0, 1, 0, s, s, t, t, q[2], q[0]);
  top(gT, rest); if (lip) top(gN, lip);
  /* the four sides, world-anchored; the riser face splits into body + nose */
  const face = (f, y0, y1, g) => {
    const H = y1 - y0; if (H <= 0) return;
    if (f === 'x+') litGrid(g, x1, y0, z1, 0, 0, -1, 0, 1, 0, dz, H, 1, 0, 0, s, s, t, t, -z1, y + y0);
    if (f === 'x-') litGrid(g, x0, y0, z0, 0, 0, 1, 0, 1, 0, dz, H, -1, 0, 0, s, s, t, t, z0, y + y0);
    if (f === 'z+') litGrid(g, x0, y0, z1, 1, 0, 0, 0, 1, 0, dx, H, 0, 0, 1, s, s, t, t, x0, y + y0);
    if (f === 'z-') litGrid(g, x1, y0, z0, -1, 0, 0, 0, 1, 0, dx, H, 0, 0, -1, s, s, t, t, -x1, y + y0);
  };
  const riser = { 'x+': 'x-', 'x-': 'x+', 'z+': 'z-', 'z-': 'z+' }[sd];
  for (const f of ['x+', 'x-', 'z+', 'z-']){
    if (f === riser){ face(f, 0, h - NOSE, gS); face(f, h - NOSE, h, gN); }
    else face(f, 0, h, gS);
  }
}
/* one triangle with its own uvs, wound to face `n` */
function litTriUV(g, a, b, c, n, ua, ub, uc){
  const i0 = g.p.length / 3;
  g.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  g.n.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  g.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
  if (cx * n[0] + cy * n[1] + cz * n[2] > 0) g.i.push(i0, i0 + 1, i0 + 2); else g.i.push(i0, i0 + 2, i0 + 1);
}
function litCheek(G, b, x0, z0, x1, z1){
  const g = G('cheek'), gc = G('stonenose'), h = b.h, y = b.y || 0, rs = b.rs || 0, sd = b.sd || 'x+', t = 2.5, s = 2.5;
  const ax = sd[0] === 'x', up = sd[1] === '+';
  /* along: a (the climb axis) from a0 to a1; across: c0..c1 */
  const a0 = ax ? x0 : z0, a1 = ax ? x1 : z1, c0 = ax ? z0 : x0, c1 = ax ? z1 : x1;
  const hLo = h - rs, hA0 = up ? hLo : h, hA1 = up ? h : hLo;      // the top's height at a0 and a1
  const P = (a, yy, c) => ax ? [a, yy, c] : [c, yy, a];
  const U = (a, yy) => [a / t, (y + yy) / t];
  const CAP = 0.06;
  /* the two long sides: a rectangle to the low top, a triangle over it */
  for (const [c, sgn] of [[c0, -1], [c1, 1]]){
    const n = ax ? [0, 0, sgn] : [sgn, 0, 0];
    const lo = Math.min(hA0, hA1) - CAP;
    litTriUV(g, P(a0, 0, c), P(a1, 0, c), P(a1, lo, c), n, U(a0, 0), U(a1, 0), U(a1, lo));
    litTriUV(g, P(a0, 0, c), P(a1, lo, c), P(a0, lo, c), n, U(a0, 0), U(a1, lo), U(a0, lo));
    litTriUV(g, P(a0, lo, c), P(a1, lo, c), P(a1, hA1 - CAP, c), n, U(a0, lo), U(a1, lo), U(a1, hA1 - CAP));
    litTriUV(g, P(a0, lo, c), P(a1, hA1 - CAP, c), P(a0, hA0 - CAP, c), n, U(a0, lo), U(a1, hA1 - CAP), U(a0, hA0 - CAP));
    /* the coping's edge */
    litTriUV(gc, P(a0, hA0 - CAP, c), P(a1, hA1 - CAP, c), P(a1, hA1, c), n, U(a0, hA0 - CAP), U(a1, hA1 - CAP), U(a1, hA1));
    litTriUV(gc, P(a0, hA0 - CAP, c), P(a1, hA1, c), P(a0, hA0, c), n, U(a0, hA0 - CAP), U(a1, hA1), U(a0, hA0));
  }
  /* the sloping top (the coping) */
  const L = Math.hypot(a1 - a0, hA1 - hA0), ny = (a1 - a0) / L, na = -(hA1 - hA0) / L, n = ax ? [na, ny, 0] : [0, ny, na];
  litTriUV(gc, P(a0, hA0, c0), P(a1, hA1, c0), P(a1, hA1, c1), n, [c0 / t, 0], [c0 / t, L / t], [c1 / t, L / t]);
  litTriUV(gc, P(a0, hA0, c0), P(a1, hA1, c1), P(a0, hA0, c1), n, [c0 / t, 0], [c1 / t, L / t], [c1 / t, 0]);
  /* the two ends */
  for (const [a, hh, sgn] of [[a0, hA0, -1], [a1, hA1, 1]]){
    const n2 = ax ? [sgn, 0, 0] : [0, 0, sgn];
    litTriUV(g, P(a, 0, c0), P(a, 0, c1), P(a, hh, c1), n2, [c0 / t, y / t], [c1 / t, y / t], [c1 / t, (y + hh) / t]);
    litTriUV(g, P(a, 0, c0), P(a, hh, c1), P(a, hh, c0), n2, [c0 / t, y / t], [c1 / t, (y + hh) / t], [c0 / t, (y + hh) / t]);
  }
}
/* The props this map adds. */
Object.assign(LIT_PROP, {
  /* the atrium's open stairs: a steel channel under each end of the treads,
     a yellow handrail over it on posts (x0/x1 the flight's sides, za the
     foot, zb the head, y0..y1 the floor to the top tread) */
  /* the atrium stairs' stringers: a steel channel under each end of the
     treads (2026-12-04, Jack: "put them on the steps"). Its top runs
     through the back corner of every tread, so each tread sits on it;
     the handrail stays outside on the open side. */
  labstringers(G, p){
    const dy = p.y1 - p.y0, dz = p.zb - p.za, D = 0.26, W = 0.07;
    for (const [xa, xb] of [[p.x0, p.x0 + W], [p.x1 - W, p.x1]]){
      const A = (x, dd) => [x, p.y0 - dd, p.za], B = (x, dd) => [x, p.y1 - dd, p.zb];
      litDQuad(G('steel'), A(xa, 0), B(xa, 0), B(xa, D), A(xa, D));          // the two faces
      litDQuad(G('steel'), A(xb, 0), B(xb, 0), B(xb, D), A(xb, D));
      litDQuad(G('steel'), A(xa, D), B(xa, D), B(xb, D), A(xb, D));          // the underside
      litDQuad(G('steel'), B(xa, 0), B(xb, 0), B(xb, D), B(xa, D));          // the head, under the gallery
    }
    const x = p.rail ? p.x1 + 0.05 : p.x0 - 0.05;                           // the rail only on the open side, not under the gallery
    litCyl(G('yellow'), x, p.y0 + 1.0, p.za, x, p.y1 + 1.0, p.zb, 0.025, 0.025, 6, 2, true, true);
    for (let i = 0; i <= 4; i++){ const f = i / 4, z = p.za + dz * f, y = p.y0 + dy * f;
      litCyl(G('yellow'), x, y, z, x, y + 1.0, z, 0.02, 0.02, 6, 1, false, true); }
  },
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
    /* date bunches (2026-12-04, Jack): most palms carry two to four under
       the crown. A yellow-orange stalk arches out and down from among the
       frond bases; the bunch hangs from it, a tapering mass of dates (a
       packed-fruit texture) with loose strands and single dates below.
       Some are still yellow (khalal), most ripe and red-brown. All of it is
       above 3m, out of reach, so none of it is collision. */
    const nb = rnd() < 0.2 ? 0 : 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < nb; k++){
      const a = k / nb * Math.PI * 2 + rnd() * 0.8, ca = Math.cos(a), sa = Math.sin(a), yel = rnd() < 0.3;
      const s0 = [top[0] + ca * 0.18, top[1] - 0.15, top[2] + sa * 0.18], s1 = [top[0] + ca * 0.55, top[1] - 0.05, top[2] + sa * 0.55];
      const s2 = [top[0] + ca * 0.75, top[1] - 0.45, top[2] + sa * 0.75];
      litCyl(G('datestalk'), s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], 0.045, 0.04, 5, 1, false, false);
      litCyl(G('datestalk'), s1[0], s1[1], s1[2], s2[0], s2[1], s2[2], 0.04, 0.035, 5, 1, false, true);
      const L = 0.65 + rnd() * 0.35, g = G(yel ? 'datesY' : 'dates');
      litCyl(g, s2[0], s2[1] + 0.05, s2[2], s2[0] + ca * 0.05, s2[1] - L * 0.45, s2[2] + sa * 0.05, 0.12, 0.24, 8, 0.5, true, false);
      litCyl(g, s2[0] + ca * 0.05, s2[1] - L * 0.45, s2[2] + sa * 0.05, s2[0] + ca * 0.08, s2[1] - L, s2[2] + sa * 0.08, 0.24, 0.07, 8, 0.5, false, true);
      for (let j = 0; j < 5; j++){                                     // loose strands with a date or two on each
        const b2 = j / 5 * Math.PI * 2 + rnd(), r = 0.12 + rnd() * 0.08, ex = s2[0] + Math.cos(b2) * r, ez = s2[2] + Math.sin(b2) * r, ey = s2[1] - L - 0.05 - rnd() * 0.25;
        litCyl(G('datestalk'), s2[0] + Math.cos(b2) * 0.1, s2[1] - L * 0.6, s2[2] + Math.sin(b2) * 0.1, ex, ey, ez, 0.006, 0.005, 3, 1, false, false);
        for (let q = 0; q < 2; q++){ const t = 0.55 + q * 0.4, dx = s2[0] + (ex - s2[0]) * t, dy = s2[1] - L * 0.6 + (ey - s2[1] + L * 0.6) * t, dz = s2[2] + (ez - s2[2]) * t;
          litCyl(g, dx, dy + 0.022, dz, dx, dy - 0.022, dz, 0.016, 0.016, 5, 0.5, true, true); }
      }
    }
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
  /* reeds round the pool's edge: clumps, not a scatter, standing in the
     shallows and on the wet margin; green and dry stems, and bulrush heads
     on the tall ones (2026-12-03: 140 lone stems read as stubble) */
  reeds(G, p){
    const rnd = litRand(p.seed || 1), gG = G('frond'), gD = G('frondDry'), head = G('palmtrunk');
    for (let c = 0; c < 46; c++){
      const a = rnd() * Math.PI * 2, rr = 0.9 + rnd() * 0.16, cx = p.x + Math.cos(a) * p.rx * rr, cz = p.z + Math.sin(a) * p.rz * rr;
      const n = 6 + Math.floor(rnd() * 8), tall = 1.0 + rnd() * 0.9;
      for (let i = 0; i < n; i++){
        const x = cx + (rnd() - 0.5) * 0.9, z = cz + (rnd() - 0.5) * 0.9, h = tall * (0.6 + rnd() * 0.5);
        const tx = x + (rnd() - 0.5) * 0.35, tz = z + (rnd() - 0.5) * 0.35;
        litCyl(rnd() < 0.7 ? gG : gD, x, 0, z, tx, h, tz, 0.022, 0.004, 4, 1, false, false);
        if (h > 1.3 && rnd() < 0.35) litCyl(head, tx, h - 0.28, tz, tx, h - 0.06, tz, 0.035, 0.03, 6, 1, true, true);
      }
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
  fuselamps(G, p){
    if (p.ax === 'x'){ for (let i = 0; i < 3; i++) litCyl(G('vitals'), p.x + (i - 1) * 0.4, p.y, p.z, p.x + (i - 1) * 0.4, p.y, p.z - 0.12, 0.11, 0.11, 10, 1, true, true); return; }   // along a north face (the stair-house's lintel)
    for (let i = 0; i < 3; i++) litCyl(G('vitals'), p.x, p.y, p.z + (i - 1) * 0.4, p.x + 0.12, p.y, p.z + (i - 1) * 0.4, 0.11, 0.11, 10, 1, true, true); },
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
  /* THE DRAIN, the extract (2026-12-03): an old storm-drain shaft in the
     floor of a chamber off the qanat. A brick collar flush to its `water`
     box, a stone cap, iron rungs down the inside, and black below: the
     floor cannot open, so the shaft is the collar's dark inside. The cast
     grate that covered it leans on the chamber's west wall. */
  drain(G, p){
    const t = 0.24, y = p.y, { x0, x1, z0, z1 } = p;
    litBox(G('qanatwall'), x0, 0, z0, x1, y, z0 + t, {}); litBox(G('qanatwall'), x0, 0, z1 - t, x1, y, z1, {});
    litBox(G('qanatwall'), x0, 0, z0 + t, x0 + t, y, z1 - t, {}); litBox(G('qanatwall'), x1 - t, 0, z0 + t, x1, y, z1 - t, {});
    /* the cap: four dressed stones, a little chipped (inside the footprint) */
    litBox(G('stonestep'), x0, y, z0, x1, y + 0.07, z0 + t, {}); litBox(G('stonestep'), x0, y, z1 - t, x1, y + 0.07, z1, {});
    litBox(G('stonestep'), x0, y, z0 + t, x0 + t, y + 0.07, z1 - t, {}); litBox(G('stonestep'), x1 - t, y, z0 + t, x1, y + 0.07, z1 - t, {});
    /* the dark: the shaft's floor, and a lip of grime just inside the collar */
    litDQuad(G('drainvoid'), [x0 + t, 0.012, z0 + t], [x1 - t, 0.012, z0 + t], [x1 - t, 0.012, z1 - t], [x0 + t, 0.012, z1 - t]);
    litBox(G('drainslime'), x0 + t, 0.012, z0 + t, x1 - t, 0.16, z0 + t + 0.01, {}); litBox(G('drainslime'), x0 + t, 0.012, z1 - t - 0.01, x1 - t, 0.16, z1 - t, {});
    /* three iron rungs on the north inside face, the lowest going into the dark */
    const cx = (x0 + x1) / 2, zi = z0 + t;
    for (const ry of [0.34, 0.2, 0.06]){
      litCyl(G('rust'), cx - 0.22, ry, zi + 0.13, cx + 0.22, ry, zi + 0.13, 0.016, 0.016, 6, 1, true, true);
      for (const sx of [-0.22, 0.22]) litCyl(G('rust'), cx + sx, ry, zi, cx + sx, ry, zi + 0.13, 0.016, 0.016, 6, 1, false, true);
    }
    /* the grate, lifted off and stood against the chamber's west wall */
    const gx0 = x0 - 0.92, gx1 = x0 - 0.78, gz0 = (z0 + z1) / 2 - 0.75, gz1 = (z0 + z1) / 2 + 0.75;
    litBox(G('gunsteel'), gx0 + 0.02, 0, gz0, gx1, 0.06, gz1, {});
    for (let i = 0; i <= 6; i++){ const z = gz0 + (gz1 - gz0) * i / 6;
      litCyl(G('gunsteel'), gx1 - 0.04, 0.06, z, gx0 + 0.03, 1.42, z, 0.022, 0.022, 4, 1, true, true); }
    for (const k of [0.33, 0.66, 1]){ const yy = 0.06 + 1.36 * k, xx = gx1 - 0.04 - 0.11 * k;
      litCyl(G('gunsteel'), xx, yy, gz0, xx, yy, gz1, 0.02, 0.02, 4, 1, true, true); }
  },
});
/* the cistern's lamps in the bake (lighting.js litPanelLights asks this) */
function litDesertLights(p, out){
  if (p.kind === 'worklamps') for (const [x, z] of p.pts) out.push(x, p.y - 0.02, z, 0.25, 0.25, LIT.worklampL * 0.8);
  /* a house's bare bulb: a small, dim light */
  if (p.kind === 'houselamp') out.push(p.x, p.y - p.drop - 0.06, p.z, 0.12, 0.12, LIT.worklampL * 0.35);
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
  /* the dunes are levelled where the far town, its road and the village
     stand: a wadi plain east (angles -0.75..0.2, z north is negative) and a
     gap south-west round the village (2026-12-04) */
  const flatAt = (a) => {
    const d = (lo, hi, e) => { const t = a < lo ? (lo - a) / e : a > hi ? (a - hi) / e : 0; return Math.min(1, t); };
    return Math.min(d(-0.75, 0.2, 0.25), d(2.3, 2.62, 0.2));
  };
  const ring = (r0, r1, h, base, n, ph) => {
    const seg = 160, rows = [];
    for (let j = 0; j <= 2; j++){
      const row = [];
      for (let i = 0; i <= seg; i++){
        const a = i / seg * Math.PI * 2, rr = j === 0 ? r0 : j === 1 ? (r0 + r1) / 2 : r1;
        const crest = j === 1 ? h * (0.55 + 0.45 * Math.sin(a * n + ph) * Math.sin(a * (n + 3) + ph * 2)) * flatAt(a) : 0;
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
    let a = rnd() * Math.PI * 2; if (flatAt(a) < 1) a += 1.4;          // not on the town's plain
    const r = 360 + rnd() * 70, cx = Math.cos(a) * r, cz = Math.sin(a) * r, R = 18 + rnd() * 28, Hh = 22 + rnd() * 30, N = 10;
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
  /* ---------------------------------------------------------------
     THE FAR TOWN, THE ROAD TO IT, AND A FARMING VILLAGE (2026-12-04,
     Jack: build the far town). Scenery only, one unlit mesh like the
     rest. The east road (z 7 on the map) runs on out of the gate across a
     flat wadi plain - the dunes are levelled in that sector (`flatAt`) -
     into a walled town: a street grid of flat-roofed houses one to three
     storeys, whitewash and mud, dark windows, a mosque with a dome and a
     minaret, a water tower, palms in the courtyards. South-west, past the
     dunes, a village sits in its palm grove among green irrigated plots.
     --------------------------------------------------------------- */
  const box3 = (x0, y0, z0, x1, y1, z1, col, top) => {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    const N = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0]];
    const faces = [[0, 1, 5, 4, 0], [1, 2, 6, 5, 1], [2, 3, 7, 6, 2], [3, 0, 4, 7, 3], [4, 5, 6, 7, 4]];
    for (const f of faces){ const c = shade(f[4] === 4 && top ? top : col, new THREE.Vector3(...N[f[4]])); const ids = f.slice(0, 4).map(q => push(v[q][0], v[q][1], v[q][2], c)); I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]); }
  };
  const quad = (a, b, c, d, col, n) => { const k = shade(col, n); const ids = [a, b, c, d].map(q => push(q[0], q[1], q[2], k)); I.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3], ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]); };
  const WASH = [[0.86, 0.82, 0.74], [0.80, 0.70, 0.55], [0.76, 0.64, 0.48], [0.84, 0.76, 0.62], [0.72, 0.60, 0.46]];
  const DARK = [0.16, 0.13, 0.11];
  /* a house: walls, a parapet, windows on each face, sometimes a stair hut */
  const house = (cx, cz, w, d, st, col) => {
    const h = st * 3.2;
    box3(cx - w, 0, cz - d, cx + w, h, cz + d, col, [col[0] * 0.95, col[1] * 0.93, col[2] * 0.9]);
    for (const [x0, z0, x1, z1] of [[cx - w, cz - d, cx + w, cz - d + 0.3], [cx - w, cz + d - 0.3, cx + w, cz + d], [cx - w, cz - d, cx - w + 0.3, cz + d], [cx + w - 0.3, cz - d, cx + w, cz + d]])
      box3(x0, h, z0, x1, h + 0.7, z1, col);
    if (rnd() < 0.35) box3(cx + w * 0.3, h, cz - d * 0.6, cx + w * 0.85, h + 2.4, cz - d * 0.05, col);
    for (let s = 0; s < st; s++){ const y = s * 3.2 + 1.3;
      for (let t = -w + 1.2; t < w - 1.0; t += 2.6 + rnd()){ if (rnd() < 0.3) continue;
        quad([cx + t, y, cz - d - 0.05], [cx + t + 0.8, y, cz - d - 0.05], [cx + t + 0.8, y + 1.1, cz - d - 0.05], [cx + t, y + 1.1, cz - d - 0.05], DARK, new THREE.Vector3(0, 0, -1));
        quad([cx + t, y, cz + d + 0.05], [cx + t + 0.8, y, cz + d + 0.05], [cx + t + 0.8, y + 1.1, cz + d + 0.05], [cx + t, y + 1.1, cz + d + 0.05], DARK, new THREE.Vector3(0, 0, 1)); }
      for (let t = -d + 1.2; t < d - 1.0; t += 2.6 + rnd()){ if (rnd() < 0.3) continue;
        quad([cx - w - 0.05, y, cz + t], [cx - w - 0.05, y, cz + t + 0.8], [cx - w - 0.05, y + 1.1, cz + t + 0.8], [cx - w - 0.05, y + 1.1, cz + t], DARK, new THREE.Vector3(-1, 0, 0));
        quad([cx + w + 0.05, y, cz + t], [cx + w + 0.05, y, cz + t + 0.8], [cx + w + 0.05, y + 1.1, cz + t + 0.8], [cx + w + 0.05, y + 1.1, cz + t], DARK, new THREE.Vector3(1, 0, 0)); }
    }
    quad([cx - 0.6, 0, cz - d - 0.06], [cx + 0.6, 0, cz - d - 0.06], [cx + 0.6, 2.1, cz - d - 0.06], [cx - 0.6, 2.1, cz - d - 0.06], [0.25, 0.32, 0.36], new THREE.Vector3(0, 0, -1));
  };
  /* a palm: a leaning trunk and a star of fronds */
  const palm = (x, z, h) => {
    const lx = (rnd() - 0.5) * 1.2, lz = (rnd() - 0.5) * 1.2, tx = x + lx, tz = z + lz;
    box3(x - 0.2, 0, z - 0.2, x + 0.2, h * 0.5, z + 0.2, [0.45, 0.36, 0.26]);
    box3((x + tx) / 2 - 0.17, h * 0.5, (z + tz) / 2 - 0.17, (x + tx) / 2 + 0.17, h, (z + tz) / 2 + 0.17, [0.45, 0.36, 0.26]);
    for (let k = 0; k < 7; k++){ const a = k / 7 * Math.PI * 2 + rnd(), L = 3 + rnd(), ex = tx + Math.cos(a) * L, ez = tz + Math.sin(a) * L, px = -Math.sin(a) * 0.7, pz = Math.cos(a) * 0.7;
      quad([tx, h, tz], [tx + Math.cos(a) * L * 0.5 + px, h + 0.4, tz + Math.sin(a) * L * 0.5 + pz], [ex, h - 1.2, ez], [tx + Math.cos(a) * L * 0.5 - px, h + 0.4, tz + Math.sin(a) * L * 0.5 - pz], k > 5 ? [0.55, 0.48, 0.3] : [0.32, 0.45, 0.2], new THREE.Vector3(0, 1, 0)); }
  };
  /* a dome: rings of quads over a drum */
  const dome = (cx, cz, y, r, col) => {
    const N = 14, R = 6; let prev = null;
    for (let j = 0; j <= R; j++){ const ph = j / R * Math.PI / 2, rr = r * Math.cos(ph), yy = y + r * Math.sin(ph), row = [];
      for (let i = 0; i <= N; i++){ const a = i / N * Math.PI * 2, n = new THREE.Vector3(Math.cos(a) * Math.cos(ph), Math.sin(ph), Math.sin(a) * Math.cos(ph)); row.push(push(cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr, shade(col, n))); }
      if (prev) for (let i = 0; i < N; i++) I.push(prev[i], row[i], prev[i + 1], prev[i + 1], row[i], row[i + 1], prev[i], prev[i + 1], row[i], prev[i + 1], row[i + 1], row[i]);
      prev = row; }
  };
  /* the road: on from the east gate along z 7, then a bend north-east into the town */
  const road = (ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), px = -dz / L * w / 2, pz = dx / L * w / 2;
    quad([ax + px, 0.02, az + pz], [bx + px, 0.02, bz + pz], [bx - px, 0.02, bz - pz], [ax - px, 0.02, az - pz], [0.3, 0.29, 0.28], new THREE.Vector3(0, 1, 0));
    for (let t = 4; t < L - 3; t += 9){ const u = t / L, v = (t + 4) / L;                           // the centre dashes
      quad([ax + dx * u - px * 0.03, 0.04, az + dz * u - pz * 0.03], [ax + dx * v - px * 0.03, 0.04, az + dz * v - pz * 0.03], [ax + dx * v + px * 0.03, 0.04, az + dz * v + pz * 0.03], [ax + dx * u + px * 0.03, 0.04, az + dz * u + pz * 0.03], [0.8, 0.76, 0.6], new THREE.Vector3(0, 1, 0)); } };
  road(128, 7, 250, 7, 7); road(250, 7, 282, -22, 7); road(282, -22, 300, -48, 7);
  /* the town: a grid of blocks round (306, -78), a wall round it */
  const TX = 306, TZ = -78;
  for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j++){
    if (i === 0 || j === 0 || Math.abs(i) === 3) continue;                                          // streets
    const bx = TX + i * 15, bz = TZ + j * 15;
    if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;                                            // the square round the mosque
    const split = rnd() < 0.55;
    if (split){ for (const s of [-1, 1]) house(bx + s * 3.4, bz, 3.0 + rnd() * 0.3, 5.2 + rnd() * 1.2, 1 + Math.floor(rnd() * 3), WASH[Math.floor(rnd() * WASH.length)]); }
    else house(bx, bz, 5.8 + rnd() * 0.6, 5.2 + rnd() * 1.0, 1 + Math.floor(rnd() * 3), WASH[Math.floor(rnd() * WASH.length)]);
    if (rnd() < 0.3) palm(bx + (rnd() - 0.5) * 6, bz + (rnd() < 0.5 ? -7 : 7), 7 + rnd() * 4);
  }
  /* the mosque in the square: a prayer hall, a dome, a minaret */
  box3(TX - 9, 0, TZ - 7, TX + 9, 7, TZ + 7, [0.88, 0.85, 0.78]);
  box3(TX - 5, 7, TZ - 5, TX + 5, 8.5, TZ + 5, [0.88, 0.85, 0.78]);
  dome(TX, TZ, 8.5, 5, [0.55, 0.66, 0.62]);
  box3(TX - 0.3, 13.4, TZ - 0.3, TX + 0.3, 15, TZ + 0.3, [0.75, 0.66, 0.38]);
  box3(TX + 10, 0, TZ - 9, TX + 13, 30, TZ - 6, [0.88, 0.85, 0.78]);
  box3(TX + 9.4, 24, TZ - 9.6, TX + 13.6, 25, TZ - 5.4, [0.82, 0.78, 0.7]);
  box3(TX + 10.4, 30, TZ - 8.6, TX + 12.6, 33, TZ - 6.4, [0.88, 0.85, 0.78]);
  dome(TX + 11.5, TZ - 7.5, 33, 1.3, [0.55, 0.66, 0.62]);
  /* a water tower at the town's edge, on four legs */
  { const wx = TX + 70, wz = TZ + 40;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box3(wx + sx * 3 - 0.3, 0, wz + sz * 3 - 0.3, wx + sx * 3 + 0.3, 18, wz + sz * 3 + 0.3, [0.5, 0.48, 0.45]);
    box3(wx - 4, 18, wz - 4, wx + 4, 24, wz + 4, [0.78, 0.8, 0.82]); }
  /* the town wall, broken where the road comes in */
  for (const [x0, z0, x1, z1] of [[TX - 84, TZ - 66, TX + 84, TZ - 64], [TX - 84, TZ + 64, TX - 8, TZ + 66], [TX + 8, TZ + 64, TX + 84, TZ + 66], [TX - 86, TZ - 66, TX - 84, TZ + 66], [TX + 84, TZ - 66, TX + 86, TZ + 66]])
    box3(x0, 0, z0, x1, 3.5 + rnd() * 1.5, z1, [0.7, 0.58, 0.42]);
  /* telegraph poles beside the road, with their wires */
  for (let x = 140; x < 250; x += 26) box3(x - 0.12, 0, 12.5, x + 0.12, 8, 12.74, [0.32, 0.26, 0.2]);
  /* the village to the south-west in its palm grove, green plots round it */
  const VX = -230, VZ = 190;
  for (let k = 0; k < 16; k++){ const a = rnd() * Math.PI * 2, r = 8 + rnd() * 30; house(VX + Math.cos(a) * r, VZ + Math.sin(a) * r, 2.6 + rnd() * 2, 2.6 + rnd() * 2, 1 + (rnd() < 0.25 ? 1 : 0), WASH[1 + Math.floor(rnd() * 4)]); }
  for (let k = 0; k < 70; k++){ const a = rnd() * Math.PI * 2, r = 25 + rnd() * 45; palm(VX + Math.cos(a) * r, VZ + Math.sin(a) * r, 8 + rnd() * 5); }
  for (let k = 0; k < 14; k++){ const a = rnd() * Math.PI * 2, r = 40 + rnd() * 30, x = VX + Math.cos(a) * r, z = VZ + Math.sin(a) * r, w = 6 + rnd() * 8, d = 5 + rnd() * 8;
    quad([x - w, 0.03, z - d], [x + w, 0.03, z - d], [x + w, 0.03, z + d], [x - w, 0.03, z + d], rnd() < 0.7 ? [0.36, 0.5, 0.22] : [0.48, 0.52, 0.26], new THREE.Vector3(0, 1, 0)); }
  box3(VX - 2, 0, VZ - 2, VX + 2, 14, VZ + 2, [0.84, 0.8, 0.7]);                                 // the village minaret
  dome(VX, VZ, 14, 1.6, [0.84, 0.8, 0.7]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setIndex(I);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  m.userData.ownMaterial = true;
  litAdd(m, false); m.receiveShadow = false;
  void map;
}

/* ---------------------------------------------------------------------
   REAL HOUSES (2026-12-03, oasis.js REAL HOUSES): what a family keeps in
   them, and what a house shows outside - doors, shutters, timber lintels,
   the ends of the roof beams. Each piece of furniture is its own box and is
   drawn flush to it; the outside dressing is props, none of it more than
   7cm proud of its wall (inside a body's 0.4m).
   --------------------------------------------------------------------- */
Object.assign(LIT_KIT_MATS, {
  drainvoid: [0x020202, 1, 0, 0, 0], drainslime: [0x1e2418, 0.6, 0, 0.3, 0],
  mattress: [0xc2ad86, 0.95, 0, 0.04, 0], blanketA: [0x8c3a2e, 0.95, 0, 0.04, 0], blanketB: [0x2f4f6b, 0.95, 0, 0.04, 0], blanketC: [0x6b6a3a, 0.95, 0, 0.04, 0],
  pillow: [0xd9ccb0, 0.95, 0, 0.04, 0], lowtable: [0x6b4a2e, 0.8, 0, 0.1, 0], chest: [0x5a3b24, 0.8, 0.05, 0.12, 0],
  jar: [0xa86a44, 0.88, 0, 0.06, 1], jarDark: [0x7a4a2e, 0.88, 0, 0.06, 1],
  doorblue: [0x2e5a6e, 0.8, 0, 0.08, 0], doorgreen: [0x4a6a48, 0.8, 0, 0.08, 0], doorbrown: [0x6a4528, 0.85, 0, 0.08, 0],
  shutter: [0x5c7b80, 0.85, 0, 0.06, 0], rugA: [0x8e3328, 0.98, 0, 0.02, 0], rugB: [0x2c4a6a, 0.98, 0, 0.02, 0], rugC: [0x9a7a3a, 0.98, 0, 0.02, 0],
  rugEdge: [0xd8c8a0, 0.98, 0, 0.02, 0], clothA: [0xb84a3a, 0.95, 0, 0.03, 0], clothB: [0xe0d6c0, 0.95, 0, 0.03, 0], clothC: [0x3c6a8a, 0.95, 0, 0.03, 0],
});
LIT_SEG_BIG.plank = 1.6;
for (const k of ['mattress', 'lowtable', 'chest', 'jars', 'bench']) LIT_INDOOR[k] = 1;
Object.assign(LIT_DRAW, {
  /* a mattress on the floor, a folded blanket over its foot, a pillow */
  mattress(G, b, x0, z0, x1, z1){
    const alongX = x1 - x0 > z1 - z0, k = Math.abs(Math.round(b.x * 7 + b.z * 3)) % 3;
    litBox(G('mattress'), x0, 0, z0, x1, b.h - 0.04, z1, { bevel: 0.03, seg: 1, tile: 1 });
    const bl = G(['blanketA', 'blanketB', 'blanketC'][k]);
    if (alongX) { litBox(bl, x0 + (x1 - x0) * 0.45, b.h - 0.05, z0, x1, b.h, z1, { bevel: 0.02, seg: 1 });
                  litBox(G('pillow'), x0 + 0.08, b.h - 0.05, z0 + 0.12, x0 + 0.5, b.h + 0.06, z1 - 0.12, { bevel: 0.04, seg: 1 }); }
    else { litBox(bl, x0, b.h - 0.05, z0 + (z1 - z0) * 0.45, x1, b.h, z1, { bevel: 0.02, seg: 1 });
           litBox(G('pillow'), x0 + 0.12, b.h - 0.05, z0 + 0.08, x1 - 0.12, b.h + 0.06, z0 + 0.5, { bevel: 0.04, seg: 1 }); }
  },
  /* a low wooden table, four stubby legs, a brass tray and a teapot on it */
  lowtable(G, b, x0, z0, x1, z1){
    litBox(G('lowtable'), x0, b.h - 0.05, z0, x1, b.h, z1, { bevel: 0.01, seg: 1 });
    for (const [x, z] of [[x0 + 0.07, z0 + 0.07], [x1 - 0.07, z0 + 0.07], [x0 + 0.07, z1 - 0.07], [x1 - 0.07, z1 - 0.07]])
      litBox(G('lowtable'), x - 0.04, 0, z - 0.04, x + 0.04, b.h - 0.05, z + 0.04, {});
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    litCyl(G('brasskit'), cx, b.h, cz, cx, b.h + 0.015, cz, 0.24, 0.24, 14, 1, false, true);
    litCyl(G('brasskit'), cx + 0.08, b.h + 0.015, cz, cx + 0.08, b.h + 0.12, cz, 0.06, 0.045, 10, 1, false, true);
    litCyl(G('brasskit'), cx + 0.08, b.h + 0.12, cz, cx + 0.08, b.h + 0.16, cz, 0.03, 0.01, 8, 1, false, true);
  },
  /* a wooden chest: a body, a lid, two brass straps */
  chest(G, b, x0, z0, x1, z1){
    litBox(G('chest'), x0, 0, z0, x1, b.h - 0.1, z1, { bevel: 0.01, seg: 1 });
    litBox(G('chest'), x0 - 0.005, b.h - 0.1, z0 - 0.005, x1 + 0.005, b.h, z1 + 0.005, { bevel: 0.015, seg: 1 });
    const alongX = x1 - x0 > z1 - z0;
    for (const f of [0.22, 0.78]){
      if (alongX){ const x = x0 + (x1 - x0) * f; litBox(G('brasskit'), x - 0.025, 0.02, z0 - 0.008, x + 0.025, b.h + 0.006, z1 + 0.008, {}); }
      else { const z = z0 + (z1 - z0) * f; litBox(G('brasskit'), x0 - 0.008, 0.02, z - 0.025, x1 + 0.008, b.h + 0.006, z + 0.025, {}); }
    }
  },
  /* clay water jars, two big and one small, inside the box */
  jars(G, b, x0, z0, x1, z1){
    const alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, W = alongX ? z1 - z0 : x1 - x0, r = Math.min(W / 2, L / 4.2) - 0.01;
    const cs = L >= 4 * r + 0.1 ? [r + 0.02, L - r - 0.02] : [L / 2];
    cs.forEach((c, i) => {
      const x = alongX ? x0 + c : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + c, h = b.h * (i ? 0.85 : 1), g = G(i ? 'jarDark' : 'jar');
      litCyl(g, x, 0, z, x, h * 0.18, z, r * 0.55, r * 0.95, 12, 1, true, false);
      litCyl(g, x, h * 0.18, z, x, h * 0.55, z, r * 0.95, r, 12, 1, false, false);
      litCyl(g, x, h * 0.55, z, x, h * 0.85, z, r, r * 0.42, 12, 1, false, false);
      litCyl(g, x, h * 0.85, z, x, h, z, r * 0.36, r * 0.42, 12, 1, false, false);
    });
  },
});
/* ---------------------------------------------------------------------
   THE STADIUM (2026-12-04, Jack: 绿洲镇 "the shape of a stadium"; oasis.js
   THE OUTLINE). The wall round it, the dunes and the scrub on the new
   ground. The wall's and the dunes' collision is `hidden` boxes; these
   draw what stands there.
   --------------------------------------------------------------------- */
/* a quad with per-corner normals, wound to face the way they point */
function litNQuad(g, A, B, C, D, nA, nB, nC, nD, uA, uB, uC, uD){
  const i0 = g.p.length / 3;
  for (const [q, n, u] of [[A, nA, uA], [B, nB, uB], [C, nC, uC], [D, nD, uD]]){ g.p.push(q[0], q[1], q[2]); g.n.push(n[0], n[1], n[2]); g.uv.push(u[0], u[1]); }
  /* the diagonals, not two edges: a quad with two corners together (a
     dune's middle ring) still has a facing */
  const e1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], e2 = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
  const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
  const ns = [nA[0] + nB[0] + nC[0] + nD[0], nA[1] + nB[1] + nC[1] + nD[1], nA[2] + nB[2] + nC[2] + nD[2]];
  if (cx * ns[0] + cy * ns[1] + cz * ns[2] > 0) g.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  else g.i.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}
Object.assign(LIT_PROP, {
  /* The wall: broken lengths of crumbling mud wall 2.6-3.6 high on the
     curve itself, inner face at r, outer at r + t, each length's top a
     little ragged, curved faces in 1m facets with radial normals. */
  stadium(G, p){
    const g = G('ruin'), { x: X, z: Z, c, r, t } = p, rnd = litRand(p.seed || 7);
    const Ls = 2 * c, Lc = Math.PI * r, tot = 2 * Ls + 2 * Lc;
    /* s metres round the inner line from the north straight's west end,
       clockwise seen from above (east is +x, north -z) */
    const at = (s, rho) => {
      s = ((s % tot) + tot) % tot;
      if (s < Ls) return [X - c + s, Z - rho, 0, -1];
      s -= Ls; if (s < Lc){ const a = -Math.PI / 2 + s / r; return [X + c + rho * Math.cos(a), Z + rho * Math.sin(a), Math.cos(a), Math.sin(a)]; }
      s -= Lc; if (s < Ls) return [X + c - s, Z + rho, 0, 1];
      s -= Ls; const a = Math.PI / 2 + s / r; return [X - c + rho * Math.cos(a), Z + rho * Math.sin(a), Math.cos(a), Math.sin(a)];
    };
    const T = 3;
    /* (stage 5) the road gate on the east curve: no wall between its towers */
    const gs = p.gate ? [Ls + (Math.asin((p.gate.z0 - Z) / r) + Math.PI / 2) * r, Ls + (Math.asin((p.gate.z1 - Z) / r) + Math.PI / 2) * r] : null;
    for (let s0 = 0; s0 < tot - 1e-6; ){
      if (gs && s0 >= gs[0] - 1e-6 && s0 < gs[1]) { s0 = gs[1]; continue; }
      const L = Math.min(tot - s0, 1.5 + rnd() * 2, gs && s0 < gs[0] ? gs[0] - s0 : 1e9), h0 = 2.6 + rnd() * 1.0;
      const n = Math.max(1, Math.ceil(L / 1.0));
      for (let k = 0; k < n; k++){
        const sa = s0 + L * k / n, sb = s0 + L * (k + 1) / n;
        const ha = h0 + (k === 0 ? 0 : 0), hb = h0;
        const ia = at(sa, r), ib = at(sb, r), oa = at(sa, r + t), ob2 = at(sb, r + t);
        const nIa = [-ia[2], 0, -ia[3]], nIb = [-ib[2], 0, -ib[3]], nOa = [oa[2], 0, oa[3]], nOb = [ob2[2], 0, ob2[3]], up = [0, 1, 0];
        litNQuad(g, [ia[0], 0, ia[1]], [ib[0], 0, ib[1]], [ib[0], hb, ib[1]], [ia[0], ha, ia[1]], nIa, nIb, nIb, nIa, [sa / T, 0], [sb / T, 0], [sb / T, hb / T], [sa / T, ha / T]);
        litNQuad(g, [oa[0], 0, oa[1]], [ob2[0], 0, ob2[1]], [ob2[0], hb, ob2[1]], [oa[0], ha, oa[1]], nOa, nOb, nOb, nOa, [sa / T, 0], [sb / T, 0], [sb / T, hb / T], [sa / T, ha / T]);
        litNQuad(g, [ia[0], ha, ia[1]], [ib[0], hb, ib[1]], [ob2[0], hb, ob2[1]], [oa[0], ha, oa[1]], up, up, up, up, [sa / T, 0], [sb / T, 0], [sb / T, t / T], [sa / T, t / T]);
      }
      /* the end faces of this length (the step up or down to the next) */
      for (const [ss, dir] of [[s0, -1], [s0 + L, 1]]){
        const i = at(ss, r), o = at(ss, r + t), tx = -i[3] * dir, tz = i[2] * dir, nn = [tx, 0, tz];
        litNQuad(g, [i[0], 0, i[1]], [o[0], 0, o[1]], [o[0], h0, o[1]], [i[0], h0, i[1]], nn, nn, nn, nn, [0, 0], [t / T, 0], [t / T, h0 / T], [0, h0 / T]);
      }
      /* now and then a fallen lump at the inner foot */
      if (rnd() < 0.18){ const q = at(s0 + L / 2, r - 0.35), w = 0.35 + rnd() * 0.3;
        litBox(g, q[0] - w, 0, q[1] - w * 0.7, q[0] + w, 0.25 + rnd() * 0.2, q[1] + w * 0.7, { seg: 1, tile: 3 }); }
      s0 += L;
    }
  },
  /* (stage 5) the road gate: what stands on its mud towers and lintel
     (the boxes draw themselves; the leaves are mission.js's, they open) -
     a timber beam under the lintel, merlons on the towers, hinge posts,
     two lamps on iron brackets, a weathered board on the inside face */
  roadgate(G, p){
    const x = p.x, z0 = p.z0, z1 = p.z1, y = p.y, w = G('wood'), st = G('steel');
    litBox(w, x - 0.45, y - 0.32, z0, x + 0.25, y, z1, {});
    for (let z = z0 + 0.6; z < z1 - 0.3; z += 1.3) litCyl(st, x - 0.46, y - 0.16, z, x - 0.5, y - 0.16, z, 0.04, 0.04, 6, 1, true, true);
    for (const [a, b] of [[z0 - p.tw, z0], [z1, z1 + p.tw]]){
      /* merlons round the top's edge, 0.5 wide with 0.4 gaps, 0.3 thick */
      const X0 = x - 0.7, X1 = p.x1, m = 0.5, g = 0.4, th = 0.3, top = p.th, h = 0.55;
      const run = (L, put) => { const n = Math.max(1, Math.floor((L + g) / (m + g))), off = (L - (n * m + (n - 1) * g)) / 2; for (let i = 0; i < n; i++) put(off + i * (m + g)); };
      run(X1 - X0, u => { litBox(G('mud'), X0 + u, top, a, X0 + u + m, top + h, a + th, { tile: 1.6 }); litBox(G('mud'), X0 + u, top, b - th, X0 + u + m, top + h, b, { tile: 1.6 }); });
      run(b - a - 2 * th, u => { litBox(G('mud'), X0, top, a + th + u, X0 + th, top + h, a + th + u + m, { tile: 1.6 }); litBox(G('mud'), X1 - th, top, a + th + u, X1, top + h, a + th + u + m, { tile: 1.6 }); });
    }
    for (const zz of [z0 + 0.12, z1 - 0.12]) litBox(w, x - 0.05, 0, zz - 0.12, x + 0.2, y - 0.32, zz + 0.12, {});
    for (const zz of [z0 - 0.9, z1 + 0.9]){
      litBox(st, x - 0.72, 3.4, zz - 0.04, x - 1.15, 3.46, zz + 0.04, {});
      litCyl(G('cable'), x - 1.12, 3.4, zz, x - 1.12, 3.15, zz, 0.012, 0.012, 4, 1, false, false);
      litCyl(st, x - 1.12, 3.15, zz, x - 1.12, 2.95, zz, 0.05, 0.16, 8, 1, false, true);
      litCyl(G('lamp'), x - 1.12, 2.94, zz, x - 1.12, 2.95, zz, 0.15, 0.15, 8, 1, true, false);
    }
    litBox(w, x - 0.39, y + 0.15, (z0 + z1) / 2 - 1.4, x - 0.35, y + 0.75, (z0 + z1) / 2 + 1.4, {});
  },
  /* A dune: a low drift, the mound h(1 - q) over its ellipse (q the
     ellipse radius squared), sinking a little past the rim so it meets the
     sand without a seam; ripples ride on it in the texture. */
  dune(G, p){
    const g = G('dunesand'), R = 10, N = 28, H = p.h, rows = [];
    for (let j = 0; j <= R; j++){
      const rho = j / R * 1.08, row = [];
      for (let i = 0; i <= N; i++){
        const a = i / N * Math.PI * 2, lx = Math.cos(a) * rho * p.rx, lz = Math.sin(a) * rho * p.rz;
        const q = rho * rho, y = rho <= 1 ? H * (1 - q) : -0.06 * (rho - 1) / 0.08;
        const gx = rho <= 1 ? -2 * H * lx / (p.rx * p.rx) : 0, gz = rho <= 1 ? -2 * H * lz / (p.rz * p.rz) : 0;
        const nl = Math.hypot(gx, 1, gz);
        row.push({ p: [p.x + lx, y, p.z + lz], n: [-gx / nl, 1 / nl, -gz / nl], u: [(p.x + lx) / 4, (p.z + lz) / 4] });
      }
      rows.push(row);
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < N; i++){
      const A = rows[j][i], B = rows[j][i + 1], C = rows[j + 1][i + 1], D = rows[j + 1][i];
      litNQuad(g, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.u, B.u, C.u, D.u);
    }
  },
  /* the sand bank over the tunnel (2026-12-04): flat `top` within `flat`
     of the tunnel's rects, falling to the plain over `skirt` (1 - smoothstep
     of the square-cornered distance, the one oasis.js stacks its tiers by),
     sunk a little past the foot; cut off at the tier's wall (`east`). */
  berm(G, p){
    const g = G('dunesand'), R = p.rects, S = 0.5;
    const dist = (x, z) => { let d = 1e9; for (const r of R) d = Math.min(d, Math.max(r[0] - x, x - r[1], r[2] - z, z - r[3], 0)); return d; };
    const hAt = (x, z) => { const d = dist(x, z); if (d <= p.flat) return p.top; const t = (d - p.flat) / p.skirt; return t >= 1 ? -0.06 : p.top * (1 - t * t * (3 - 2 * t)); };
    const out = p.flat + p.skirt + 0.5;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const r of R){ x0 = Math.min(x0, r[0] - out); x1 = Math.max(x1, r[1] + out); z0 = Math.min(z0, r[2] - out); z1 = Math.max(z1, r[3] + out); }
    x1 = Math.min(x1, p.east);
    const nx = Math.ceil((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S), V = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++){
      const x = Math.min(x1, x0 + i * S), z = z0 + j * S, y = hAt(x, z), e = 0.25;
      const gx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), gz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e), nl = Math.hypot(gx, 1, gz);
      V.push({ p: [x, y, z], n: [-gx / nl, 1 / nl, -gz / nl], u: [x / 4, z / 4] });
    }
    const at = (i, j) => V[j * (nx + 1) + i];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++){
      const A = at(i, j + 1), B = at(i + 1, j + 1), C = at(i + 1, j), D = at(i, j);
      if (A.p[1] < 0 && B.p[1] < 0 && C.p[1] < 0 && D.p[1] < 0) continue;
      litNQuad(g, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.u, B.u, C.u, D.u);
    }
  },
  /* desert scrub: a low clump of grey-green tufts, some dry, over a few
     bare twigs. Solid tufts (low cones), not flat blades: a flat blade on
     the sand took the bake's full sky and drew as white paper. */
  scrub(G, p){
    const rnd = litRand(p.seed || 3), s = p.s || 0.8, gG = G('scrubG'), gD = G('scrubD'), gT = G('scrubTwig');
    for (let k = 0; k < 4; k++){ const a = rnd() * Math.PI * 2, l = s * (0.5 + rnd() * 0.4);
      litCyl(gT, p.x, 0, p.z, p.x + Math.cos(a) * l * 0.6, s * (0.45 + rnd() * 0.35), p.z + Math.sin(a) * l * 0.6, 0.02, 0.008, 4, 1, false, false); }
    for (let k = 0, n = 4 + Math.floor(rnd() * 4); k < n; k++){
      const a = rnd() * Math.PI * 2, d = rnd() * s * 0.45, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const r = s * (0.16 + rnd() * 0.14), h = s * (0.25 + rnd() * 0.35), lean = 0.08 * s;
      litCyl(rnd() < 0.3 ? gD : gG, x, 0.0, z, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean, r, r * 0.35, 7, 1, false, true);
    }
  },
});
Object.assign(LIT_PROP, {
  /* a rug on the floor: a field, a pale border, a darker centre panel */
  rug(G, p){
    const k = (p.seed || 0) % 3, field = G(['rugA', 'rugB', 'rugC'][k]);
    litBox(G('rugEdge'), p.x0, p.y - 0.008, p.z0, p.x1, p.y, p.z1, { seg: 1 });
    litBox(field, p.x0 + 0.1, p.y, p.z0 + 0.1, p.x1 - 0.1, p.y + 0.002, p.z1 - 0.1, { noSides: true, seg: 1 });
    litBox(G(['rugB', 'rugC', 'rugA'][k]), (p.x0 + p.x1) / 2 - (p.x1 - p.x0) * 0.22, p.y + 0.002, (p.z0 + p.z1) / 2 - (p.z1 - p.z0) * 0.22,
           (p.x0 + p.x1) / 2 + (p.x1 - p.x0) * 0.22, p.y + 0.004, (p.z0 + p.z1) / 2 + (p.z1 - p.z0) * 0.22, { seg: 1 });
  },
  /* a bare bulb on a cord from the ceiling (a light in the bake too) */
  houselamp(G, p){
    litCyl(G('cable'), p.x, p.y, p.z, p.x, p.y - p.drop + 0.1, p.z, 0.008, 0.008, 4, 1, false, false);
    litCyl(G('steel'), p.x, p.y - p.drop + 0.1, p.z, p.x, p.y - p.drop + 0.04, p.z, 0.025, 0.03, 8, 1, false, false);
    litCyl(G('lamp'), p.x, p.y - p.drop + 0.04, p.z, p.x, p.y - p.drop - 0.06, p.z, 0.045, 0.03, 8, 1, false, true);
  },
  /* a washing line across a yard with the wash on it */
  washline(G, p){
    const rnd = litRand(p.seed || 3);
    litCyl(G('cable'), p.x0, p.y, p.z, p.x1, p.y, p.z, 0.006, 0.006, 4, 1, false, false);
    for (let x = p.x0 + 0.5 + rnd() * 0.6; x < p.x1 - 1.0; x += 0.9 + rnd() * 0.9){
      const w = 0.45 + rnd() * 0.5, d = 0.45 + rnd() * 0.5, g = G(['clothA', 'clothB', 'clothC'][Math.floor(rnd() * 3)]);
      litDQuad(g, [x, p.y, p.z], [x + w, p.y, p.z], [x + w, p.y - d, p.z + 0.02], [x, p.y - d, p.z + 0.02]);
    }
  },
  /* the outside of a house, a piece at a time */
  fac(G, p){
    const ns = p.f === 'N' || p.f === 'S', sgn = (p.f === 'S' || p.f === 'E') ? 1 : -1, pl = ns ? p.z : p.x;
    const a0 = ns ? p.x0 : p.z0, a1 = ns ? p.x1 : p.z1;
    const fb = (g, b0, b1, y0, y1, d0, d1, o) => {
      const c0 = pl + sgn * d0, c1 = pl + sgn * d1, lo = Math.min(c0, c1), hi = Math.max(c0, c1);
      if (ns) litBox(g, b0, y0, lo, b1, y1, hi, o || {}); else litBox(g, lo, y0, b0, hi, y1, b1, o || {});
    };
    const doorMat = ['doorblue', 'doorgreen', 'doorbrown'][(p.c || 0) % 3];
    if (p.t === 'door'){
      fb(G('plank'), a0 - 0.08, a1 + 0.08, p.y0, p.y1 + 0.1, 0, 0.03);
      fb(G(doorMat), a0, a1, p.y0, p.y1, 0.03, 0.06);
      const m = (a0 + a1) / 2;
      fb(G(doorMat), m - 0.006, m + 0.006, p.y0 + 0.05, p.y1 - 0.05, 0.06, 0.065);                     // the split between the two leaves
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++){                                          // iron studs
        const a = a0 + (a1 - a0) * (0.2 + i * 0.3), y = p.y0 + 0.35 + j * (p.y1 - p.y0 - 0.6) / 3;
        fb(G('steel'), a - 0.018, a + 0.018, y - 0.018, y + 0.018, 0.06, 0.075);
      }
      fb(G('brasskit'), m + 0.08, m + 0.13, p.y0 + 1.0, p.y0 + 1.16, 0.06, 0.09);                     // the knocker
    } else if (p.t === 'leaf'){
      fb(G(doorMat), a0, a1, p.y0, p.y1, -0.05, 0);
    } else if (p.t === 'shut'){
      fb(G('plank'), a0 - 0.1, a1 + 0.1, p.y0 - 0.07, p.y0, 0, 0.09);                                   // the sill
      fb(G('plank'), a0 - 0.18, a1 + 0.18, p.y1, p.y1 + 0.12, 0, 0.05);                                 // the lintel
      const m = (a0 + a1) / 2;
      for (const [b0, b1] of [[a0, m - 0.008], [m + 0.008, a1]]){
        fb(G('shutter'), b0, b1, p.y0, p.y1, 0, 0.035);
        for (const f of [0.12, 0.5, 0.88]){ const y = p.y0 + (p.y1 - p.y0) * f; fb(G('shutter'), b0 + 0.03, b1 - 0.03, y - 0.035, y + 0.035, 0.035, 0.05); }
      }
    } else if (p.t === 'lintel'){
      fb(G('plank'), a0 - 0.25, a1 + 0.25, p.y0, p.y1, 0, 0.05);
    } else if (p.t === 'sill'){
      fb(G('mud'), a0 - 0.08, a1 + 0.08, p.y0 - 0.07, p.y0, 0, 0.08);
    } else if (p.t === 'viga'){
      for (let a = a0 + 0.45; a < a1 - 0.3; a += 0.9){
        const [x, z] = ns ? [a, pl] : [pl, a], [ox, oz] = ns ? [0, sgn * 0.32] : [sgn * 0.32, 0];
        litCyl(G('wood'), x, p.y0, z, x + ox, p.y0 - 0.02, z + oz, 0.075, 0.07, 6, 1, false, true);
      }
    }
  },
});

/* ---------------------------------------------------------------------
   THE CHECKPOINT, THE OPEN SAND, THE TOWN'S DRESSING (2026-12-03).
   These kinds were plain boxes (a truck was a beige block); each is drawn
   to its box now, flush, its top at the box's top.
   --------------------------------------------------------------------- */
Object.assign(LIT_KIT_MATS, {
  twallbase: [0xa39b8c, 0.95, 0, 0.05, 0], burnt: [0x2a2420, 0.9, 0.35, 0.15, 0], rust: [0x6a3a22, 0.9, 0.3, 0.15, 0],
  cabpaint: [0x8a7a5a, 0.55, 0.3, 0.5, 0], tarp: [0x6b6a4a, 0.95, 0, 0.05, 0], techpaint: [0xb9ad92, 0.45, 0.3, 0.6, 0], gunsteel: [0x23272a, 0.4, 0.7, 0.6, 0],
  fruitA: [0xc0602a, 0.7, 0, 0.1, 1], fruitB: [0x7a8a2a, 0.7, 0, 0.1, 1], fruitC: [0x8a2a2a, 0.7, 0, 0.1, 1], spice: [0xa8582a, 0.98, 0, 0.02, 1],
  militia: [0x3a4a2a, 0.95, 0, 0.03, 0], radiobox: [0x3b4436, 0.5, 0.4, 0.5, 0],
});
const litSeed = (b) => { let s = Math.abs(Math.round(b.x * 131 + b.z * 71)) % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
Object.assign(LIT_DRAW, {
  /* a T-wall: the foot, then the wall (two boxes), lifting loops on top */
  twallbase(G, b, x0, z0, x1, z1){ litBox(G('twallbase'), x0, 0, z0, x1, b.h, z1, { bevel: 0.03, seg: 1, tile: 2 }); },
  twall(G, b, x0, z0, x1, z1){
    litBox(G('twall'), x0, 0, z0, x1, b.h, z1, { bevel: 0.02, seg: 2, tile: 2 });
    const alongX = x1 - x0 > z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = alongX ? x1 - x0 : z1 - z0;
    for (const f of [-0.3, 0.3]){ const x = alongX ? cx + f * L : cx, z = alongX ? cz : cz + f * L;
      litCyl(G('rust'), x, b.h, z, x, b.h + 0.09, z, 0.03, 0.03, 6, 1, false, true); }
    /* a grimy splash band at the foot of the wall, on both broad faces */
    if (alongX){ litBox(G('burnt'), x0 + 0.02, 0, z0 - 0.003, x1 - 0.02, 0.35, z0, { noTop: true }); litBox(G('burnt'), x0 + 0.02, 0, z1, x1 - 0.02, 0.35, z1 + 0.003, { noTop: true }); }
    else { litBox(G('burnt'), x0 - 0.003, 0, z0 + 0.02, x0, 0.35, z1 - 0.02, { noTop: true }); litBox(G('burnt'), x1, 0, z0 + 0.02, x1 + 0.003, 0.35, z1 - 0.02, { noTop: true }); }
  },
  /* sandbags: courses of bags, every other course offset half a bag */
  sandbags(G, b, x0, z0, x1, z1){
    const g = G('sandbags'), alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, W = alongX ? z1 - z0 : x1 - x0;
    const rows = Math.max(1, Math.round(W / 0.45)), cw = W / rows, n = Math.max(1, Math.round(b.h / 0.18)), ch = b.h / n;
    for (let k = 0; k < n; k++){
      const off = (k % 2) * 0.3, y0 = k * ch, y1 = y0 + ch;
      for (let r = 0; r < rows; r++) for (let a = -off; a < L - 1e-3; a += 0.6){
        const a0 = Math.max(0, a) + 0.01, a1 = Math.min(L, a + 0.6) - 0.01, c0 = r * cw + 0.01, c1 = (r + 1) * cw - 0.01;
        if (a1 - a0 < 0.05) continue;
        if (alongX) litBox(g, x0 + a0, y0, z0 + c0, x0 + a1, y1, z0 + c1, { bevel: 0.035, seg: 1, tile: 1 });
        else litBox(g, x0 + c0, y0, z0 + a0, x0 + c1, y1, z0 + a1, { bevel: 0.035, seg: 1, tile: 1 });
      }
    }
  },
  /* a flatbed truck: chassis, wheels, the cab at the front (z0 or x0 end),
     the load under a tarp */
  truck(G, b, x0, z0, x1, z1){ litTruck(G, b, x0, z0, x1, z1, false); },
  /* the same truck burnt out: no tyres, no glass, no tarp, rust and soot */
  wreck(G, b, x0, z0, x1, z1){ litTruck(G, b, x0, z0, x1, z1, true); },
  /* the militia's pickup (a technical): body, cab, the bed with a heavy
     gun on a post behind a shield */
  pickup(G, b, x0, z0, x1, z1){
    const wr = 0.38, h = b.h, paint = G('techpaint');
    litBox(paint, x0 + 0.05, 0.45, z0, x1 - 0.05, 1.05, z1, { bevel: 0.06, seg: 2, tile: 2 });
    litBox(paint, x0 + 0.12, 1.05, z0 + 1.2, x1 - 0.12, 1.75, z0 + 2.9, { bevel: 0.08, seg: 1, tile: 2 });
    litBox(G('glass'), x0 + 0.14, 1.1, z0 + 1.15, x1 - 0.14, 1.68, z0 + 1.6, { seg: 1 });
    litBox(G('gunsteel'), x0 + 0.15, 1.05, z0 + 3.0, x1 - 0.15, 1.12, z1 - 0.1, {});                      // the bed floor's lip
    for (const z of [z0 + 0.85, z1 - 0.9]) for (const [xa, xb] of [[x0, x0 + 0.26], [x1 - 0.26, x1]]){
      litCyl(G('tyre'), xa, wr, z, xb, wr, z, wr, wr, 14, 1, true, true); litCyl(G('steel'), xa - 0.004, wr, z, xb + 0.004, wr, z, wr * 0.5, wr * 0.5, 10, 1, true, true); }
    const cx = (x0 + x1) / 2, cz = z0 + 4.0;
    litCyl(G('gunsteel'), cx, 1.1, cz, cx, 1.65, cz, 0.06, 0.06, 8, 1, false, true);
    litBox(G('gunsteel'), cx - 0.45, 1.6, cz - 0.08, cx + 0.45, h, cz - 0.02, {});                        // the shield
    litBox(G('gunsteel'), cx - 0.09, 1.66, cz - 0.4, cx + 0.09, 1.86, cz + 0.45, {});                      // the receiver
    litCyl(G('gunsteel'), cx, 1.78, cz - 0.4, cx, 1.78, z0 + 2.95, 0.035, 0.03, 8, 1, false, true);       // the barrel, over the cab
  },
  /* a low ruined wall: courses of mud brick, the top broken, never below
     the box by more than a hand */
  ruinwall(G, b, x0, z0, x1, z1){
    const g = G('ruin'), alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, rnd = litSeed(b);
    for (let a = 0; a < L - 1e-6; ){
      const st = Math.min(L - a, 0.8 + rnd() * 1.4), h = b.h - rnd() * 0.1;
      if (alongX) litBox(g, x0 + a, 0, z0, x0 + a + st, h, z1, { seg: 1, tile: 2 }); else litBox(g, x0, 0, z0 + a, x1, h, z0 + a + st, { seg: 1, tile: 2 });
      a += st;
    }
  },
  /* an old well: a square stone curb, the dark shaft, a beam across */
  wellhead(G, b, x0, z0, x1, z1){
    const t = 0.3, g = G('stonestep');
    litBox(g, x0, 0, z0, x1, b.h, z0 + t, { seg: 1, tile: 1.5 }); litBox(g, x0, 0, z1 - t, x1, b.h, z1, { seg: 1, tile: 1.5 });
    litBox(g, x0, 0, z0 + t, x0 + t, b.h, z1 - t, { seg: 1, tile: 1.5 }); litBox(g, x1 - t, 0, z0 + t, x1, b.h, z1 - t, { seg: 1, tile: 1.5 });
    litBox(G('burnt'), x0 + t, b.h - 0.08, z0 + t, x1 - t, b.h - 0.07, z1 - t, { noSides: true });
    litBox(G('plank'), x0 - 0.05, b.h, (z0 + z1) / 2 - 0.08, x1 + 0.05, b.h + 0.12, (z0 + z1) / 2 + 0.08, {});
  },
  /* boulders (mat 'boulder' - NOT 'rock', which is the mound's fill and must draw as a whole box): three weathered chunks inside the box, the biggest at full height */
  boulder(G, b, x0, z0, x1, z1){
    const g = G('rock'), w = x1 - x0, d = z1 - z0, rnd = litSeed(b);
    litBox(g, x0, 0, z0, x1 - w * 0.25, b.h, z1 - d * 0.15, { bevel: 0.12, seg: 1, tile: 2 });
    litBox(g, x0 + w * 0.45, 0, z0 + d * 0.25, x1, b.h * (0.55 + rnd() * 0.2), z1, { bevel: 0.1, seg: 1, tile: 2 });
    litBox(g, x0 + w * 0.1, 0, z0 + d * 0.55, x0 + w * 0.5, b.h * (0.3 + rnd() * 0.2), z1, { bevel: 0.08, seg: 1, tile: 2 });
  },
  /* a market stall: a plank counter, and what it sells on top (out of
     reach of nothing: the goods are a hand high, no collision) */
  stall(G, b, x0, z0, x1, z1){
    const rnd = litSeed(b), h = b.h;
    litBox(G('stall'), x0, 0, z0, x1, h - 0.05, z1, { seg: 1, tile: 1 });
    litBox(G('plank'), x0 - 0.03, h - 0.05, z0 - 0.03, x1 + 0.03, h, z1 + 0.03, { seg: 1, tile: 1 });
    const alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, kind = Math.floor(rnd() * 4);
    for (let a = 0.25; a < L - 0.2; a += 0.5){
      const x = alongX ? x0 + a : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + a;
      if (kind === 0){                                                    // fruit in heaps
        const g = G(['fruitA', 'fruitB', 'fruitC'][Math.floor(rnd() * 3)]);
        litCyl(g, x, h, z, x, h + 0.16, z, 0.21, 0.04, 10, 1, false, true);
      } else if (kind === 1){                                             // bolts of cloth, lying
        const g = G(['clothA', 'clothB', 'clothC', 'rugA', 'rugB'][Math.floor(rnd() * 5)]);
        if (alongX) litCyl(g, x - 0.2, h + 0.09, z0 + 0.12, x - 0.2, h + 0.09, z1 - 0.12, 0.08, 0.08, 10, 1, true, true);
        else litCyl(g, x0 + 0.12, h + 0.09, z - 0.2, x1 - 0.12, h + 0.09, z - 0.2, 0.08, 0.08, 10, 1, true, true);
      } else if (kind === 2){                                             // spice in open sacks
        litCyl(G('sacks'), x, h, z, x, h + 0.2, z, 0.17, 0.19, 10, 1, false, false);
        litCyl(G(['spice', 'fruitB', 'fruitC'][Math.floor(rnd() * 3)]), x, h + 0.2, z, x, h + 0.25, z, 0.17, 0.05, 10, 1, false, true);
      } else {                                                            // brass and clay pots
        litCyl(G(rnd() < 0.5 ? 'brasskit' : 'jar'), x, h, z, x, h + 0.14 + rnd() * 0.12, z, 0.09, 0.07, 10, 1, false, true);
      }
    }
  },
});
/* a truck along the box's long axis; `burnt` for the wreck */
function litTruck(G, b, x0, z0, x1, z1, burnt){
  const alongX = x1 - x0 > z1 - z0, rot = (a0, a1, c0, c1) => alongX ? [x0 + a0, z0 + c0, x0 + a1, z0 + c1] : [x0 + c0, z0 + a0, x0 + c1, z0 + a1];
  const L = alongX ? x1 - x0 : z1 - z0, W = alongX ? z1 - z0 : x1 - x0, h = b.h, wr = 0.5;
  const bx = (g, a0, a1, c0, c1, y0, y1, o) => { const [p, q, r, s] = rot(a0, a1, c0, c1); litBox(g, p, y0, q, r, y1, s, o || {}); };
  const body = G(burnt ? 'burnt' : 'cabpaint'), metal = G(burnt ? 'rust' : 'gunsteel');
  bx(metal, 0.3, L - 0.2, 0.35, W - 0.35, 0.55, 0.95);                                                   // the chassis
  bx(body, 0, 1.9, 0.05, W - 0.05, 0.95, h - (burnt ? 0.25 : 0), { bevel: 0.08, seg: 1, tile: 2 });     // the cab
  if (!burnt) bx(G('glass'), -0.01, 0.2, 0.2, W - 0.2, 1.9, h - 0.3, {});
  bx(metal, 2.0, L, 0.05, W - 0.05, 0.95, 1.15, {});                                                      // the deck
  if (burnt){
    for (const c of [0.1, W - 0.18]) for (let a = 2.1; a < L; a += 1.1) bx(G('rust'), a, a + 0.08, c, c + 0.08, 1.15, h, {});   // the bare stakes
    bx(G('rust'), 2.0, L, 0.1, 0.18, h - 0.08, h, {}); bx(G('rust'), 2.0, L, W - 0.18, W - 0.1, h - 0.08, h, {});
  } else {
    bx(G('tarp'), 2.05, L - 0.05, 0.08, W - 0.08, 1.15, h, { bevel: 0.1, seg: 2, tile: 2 });
    for (let a = 2.4; a < L - 0.2; a += 1.2) bx(G('cable'), a, a + 0.03, 0.06, W - 0.06, h - 0.02, h + 0.01, {});
  }
  for (const a of [1.2, L - 1.9, L - 0.8]) for (const [c0, c1] of [[0, 0.3], [W - 0.3, W]]){
    const [p, q, r, s] = rot(a, a, c0, c1), ax = alongX ? p : p, az = alongX ? q : q;
    const [ex, ez] = alongX ? [p, s] : [r, q];
    if (!burnt) litCyl(G('tyre'), ax, wr, az, ex, wr, ez, wr, wr, 14, 1, true, true);
    litCyl(G(burnt ? 'rust' : 'steel'), ax, wr, az, ex, wr, ez, wr * (burnt ? 0.62 : 0.5), wr * (burnt ? 0.62 : 0.5), 10, 1, true, true);
  }
}
Object.assign(LIT_PROP, {
  /* the guard hut's radio on its desk */
  radio(G, p){
    litBox(G('radiobox'), p.x - 0.16, p.y, p.z - 0.1, p.x + 0.16, p.y + 0.14, p.z + 0.1, {});
    litCyl(G('gunsteel'), p.x + 0.12, p.y + 0.14, p.z, p.x + 0.12, p.y + 0.6, p.z, 0.006, 0.004, 4, 1, false, false);
  },
  /* a flag on a pole over the barracks */
  flag(G, p){
    litCyl(G('steel'), p.x, p.y, p.z, p.x, p.y + p.h, p.z, 0.035, 0.025, 8, 1, false, true);
    litDQuad(G('militia'), [p.x, p.y + p.h - 0.05, p.z], [p.x - 1.2, p.y + p.h - 0.15, p.z + 0.1], [p.x - 1.2, p.y + p.h - 0.85, p.z + 0.1], [p.x, p.y + p.h - 0.75, p.z]);
  },
  /* the militia's banners, hung over the top of two T-walls */
  banners(G, p){
    for (const [x, z, w, d] of p.pts){
      const thinX = w < d, y = 3.6;
      if (thinX) for (const s of [-1, 1]) litDQuad(G('militia'), [x + s * 0.19, y, z - 0.6], [x + s * 0.19, y, z + 0.6], [x + s * 0.19, y - 1.4, z + 0.6], [x + s * 0.19, y - 1.4, z - 0.6]);
      else for (const s of [-1, 1]) litDQuad(G('militia'), [x - 0.6, y, z + s * 0.19], [x + 0.6, y, z + s * 0.19], [x + 0.6, y - 1.4, z + s * 0.19], [x - 0.6, y - 1.4, z + s * 0.19]);
    }
  },
  /* a painted board or a poster flat on a wall (`wallsign`): faced like
     `fac`, its picture is LIT_SIGNS[t] */
  wallsign(G, p){
    const ns = p.f === 'N' || p.f === 'S', sgn = (p.f === 'S' || p.f === 'E') ? 1 : -1, pl = (ns ? p.z : p.x) + sgn * 0.012;
    const a0 = ns ? p.x0 : p.z0, a1 = ns ? p.x1 : p.z1, W = a1 - a0, H = p.y1 - p.y0;
    /* the plate's own right, seen from outside: N faces -z so right is -x, S +x, E -z, W +z */
    const right = { N: [-1, 0], S: [1, 0], E: [0, -1], W: [0, 1] }[p.f], n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[p.f];
    const start = right[0] + right[1] > 0 ? a0 : a1;
    const ox = ns ? start : pl, oz = ns ? pl : start;
    litGrid(G('sign_' + p.t), ox, p.y0, oz, right[0], 0, right[1], 0, 1, 0, W, H, n[0], 0, n[1], 1, 1, W, H);
    if (p.board) { const t = 0.03, c0 = (ns ? p.z : p.x), c1 = c0 + sgn * 0.011;
      if (ns) litBox(G('plank'), a0 - t, p.y0 - t, Math.min(c0, c1), a1 + t, p.y1 + t, Math.max(c0, c1), {});
      else litBox(G('plank'), Math.min(c0, c1), p.y0 - t, a0 - t, Math.max(c0, c1), p.y1 + t, a1 + t, {}); }
  },
  /* the clinic's canopy over its front door: a steel frame and a white
     sheet, out of reach above the door */
  canopy2(G, p){
    litBox(G('white'), p.x0, p.y, p.z0, p.x1, p.y + 0.06, p.z1, { bottom: true });
    for (const x of [p.x0 + 0.05, p.x1 - 0.05]) litCyl(G('steel'), x, p.y, p.z0 + 0.05, x, p.y + 0.6, p.z1 - 0.02, 0.02, 0.02, 6, 1, false, false);
  },
});
/* pictures for the posters and boards (lighting.js litSignTexture takes a `draw`) */
Object.assign(LIT_SIGNS, {
  /* 哈姆克's 静息片: a calm blue poster, the name, a blister of pills */
  jxp: { w: 256, h: 340, draw(g, w, h){
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d8e8ee'); gr.addColorStop(1, '#7fa8bc'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d4a63'; g.textAlign = 'center'; g.font = '700 64px "Noto Sans SC", "Microsoft YaHei", sans-serif'; g.fillText('静息片', w / 2, 86);
    g.fillStyle = '#e9eef0'; g.fillRect(48, 120, 160, 120); g.strokeStyle = '#9fb3bd'; g.lineWidth = 3; g.strokeRect(48, 120, 160, 120);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++){ g.fillStyle = '#f7f7f2'; g.beginPath(); g.ellipse(84 + i * 44, 155 + j * 50, 15, 10, 0, 0, 7); g.fill(); g.strokeStyle = '#a8b8c0'; g.stroke(); }
    g.fillStyle = '#1d4a63'; g.font = '600 26px "Noto Sans SC", "Microsoft YaHei", sans-serif'; g.fillText('哈姆克诊所', w / 2, 288);
    const rnd = litRand(77); for (let i = 0; i < 90; i++){ g.fillStyle = 'rgba(90,70,40,' + (rnd() * 0.14).toFixed(3) + ')'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 2 + rnd() * 20); }
    g.fillStyle = 'rgba(240,230,205,0.6)'; g.beginPath(); g.moveTo(w, 0); g.lineTo(w - 40, 0); g.lineTo(w, 50); g.fill();   // a torn corner
  } },
  /* shop boards: a painted sign of what is sold, no words */
  shopbread: { w: 320, h: 110, draw(g, w, h){ litShopBoard(g, w, h, '#7a3b22', (c) => { c.fillStyle = '#e0b070'; for (let i = 0; i < 3; i++){ c.beginPath(); c.ellipse(110 + i * 50, 56, 22, 22, 0, 0, 7); c.fill(); } }); } },
  shopcloth: { w: 320, h: 110, draw(g, w, h){ litShopBoard(g, w, h, '#2c4a6a', (c) => { for (let i = 0; i < 4; i++){ c.fillStyle = ['#c0503a', '#e0d0a0', '#5a8a6a', '#d0a040'][i]; c.fillRect(100 + i * 32, 26, 26, 60); } }); } },
  shoptea:   { w: 320, h: 110, draw(g, w, h){ litShopBoard(g, w, h, '#3a5a3a', (c) => { c.fillStyle = '#d8b060'; c.beginPath(); c.ellipse(160, 62, 34, 26, 0, 0, 7); c.fill(); c.fillRect(150, 26, 20, 12); c.beginPath(); c.moveTo(192, 58); c.lineTo(222, 40); c.lineTo(222, 48); c.lineTo(194, 70); c.fill(); }); } },
  shoptools: { w: 320, h: 110, draw(g, w, h){ litShopBoard(g, w, h, '#4a4a4a', (c) => { c.strokeStyle = '#e0e0d8'; c.lineWidth = 10; c.beginPath(); c.moveTo(120, 86); c.lineTo(200, 26); c.moveTo(120, 26); c.lineTo(200, 86); c.stroke(); }); } },
  shopspice: { w: 320, h: 110, draw(g, w, h){ litShopBoard(g, w, h, '#8a5a1a', (c) => { for (let i = 0; i < 3; i++){ c.fillStyle = ['#c0602a', '#d8b040', '#8a2a2a'][i]; c.beginPath(); c.moveTo(105 + i * 50, 86); c.lineTo(130 + i * 50, 34); c.lineTo(155 + i * 50, 86); c.fill(); } }); } },
  /* the drain chamber's board: a stencilled DRAIN and the arrow down */
  drain: { w: 320, h: 130, draw(g, w, h){
    g.fillStyle = '#2b2e2c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8b030'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#e8dcb8'; g.textAlign = 'center'; g.font = '700 44px "Noto Sans SC", "Microsoft YaHei", sans-serif'; g.fillText('排水井', 128, 62);
    g.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText('DRAIN', 128, 104);
    g.fillStyle = '#d8b030'; g.beginPath(); g.moveTo(250, 104); g.lineTo(222, 66); g.lineTo(240, 66); g.lineTo(240, 28); g.lineTo(260, 28); g.lineTo(260, 66); g.lineTo(278, 66); g.closePath(); g.fill();
    const rnd = litRand(31); for (let i = 0; i < 70; i++){ g.fillStyle = 'rgba(60,40,20,' + (rnd() * 0.25).toFixed(3) + ')'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 10, 2 + rnd() * 18); }
  } },
  clinicboard: { w: 256, h: 320, draw(g, w, h){
    g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f8a46'; g.fillRect(103, 30, 50, 130); g.fillRect(63, 70, 130, 50);
    g.fillStyle = '#1f3a2a'; g.textAlign = 'center'; g.font = '700 46px "Noto Sans SC", "Microsoft YaHei", sans-serif'; g.fillText('诊所', w / 2, 225);
    g.font = '600 30px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText('CLINIC', w / 2, 270);
    const rnd = litRand(13); for (let i = 0; i < 60; i++){ g.fillStyle = 'rgba(90,70,40,' + (rnd() * 0.12).toFixed(3) + ')'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 2 + rnd() * 24); }
  } },
});
function litShopBoard(g, w, h, bg, pic){
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8dcc0'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
  pic(g);
  const rnd = litRand(w + h + bg.length); for (let i = 0; i < 50; i++){ g.fillStyle = 'rgba(230,215,180,' + (rnd() * 0.15).toFixed(3) + ')'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 14, 1 + rnd() * 3); }
}
/* what the houses' upper floors and roofs show from below: timber and mud, not concrete */
LIT_UNDER.plank = 'plank'; LIT_UNDER.mud = 'mud';
/* The desert sun lights a plain paint several times harder than the
   overcast these colours were first picked under (works.js's kit), and a
   mid-grey T-wall read as a white block in the sun (2026-12-03). The town's
   textures are tuned to it; the plain paints that stand OUT in the sun are
   taken down to match. (Colours here are linear, as THREE r128 reads a hex.) */
for (const [f, ks] of [[0.18, ['twall', 'twallbase', 'sandbags']], [0.25, ['cabpaint', 'tarp', 'techpaint', 'militia', 'fueltank', 'transformerhut', 'stall', 'cart']], [0.4, ['sacks', 'trough']],
                        [0.45, ['clothA', 'clothB', 'clothC', 'frond', 'frondDry', 'rust']], [0.28, ['scrubG', 'scrubD', 'scrubTwig']]]) for (const k of ks){
  const c = LIT_KIT_MATS[k]; if (!c) continue;
  const r = (c[0] >> 16) & 255, g = (c[0] >> 8) & 255, b = c[0] & 255;
  c[0] = (Math.round(r * f) << 16) | (Math.round(g * f) << 8) | Math.round(b * f);
}

/* =====================================================================
   THE LAB, FURNISHED (2026-12-04, Jack: the lab furniture was coloured
   boxes). Every piece keeps its collision box: the body is drawn flush to
   it, details sit inside it, and only loose things (glassware, a lamp
   overhead, cables to the ceiling) stand outside it. `f` on a box is the
   way its front faces ('z-' = north); without one the long side is the
   front's width. litFr maps (u across the front, d back from it, y up).
   ===================================================================== */
function litFr(b, x0, z0, x1, z1){
  const f = b.f || ((x1 - x0) >= (z1 - z0) ? 'z-' : 'x-'), ax = f[0] === 'x';
  const W = ax ? z1 - z0 : x1 - x0, D = ax ? x1 - x0 : z1 - z0;
  const P = (u, d) => f === 'z-' ? [x0 + u, z0 + d] : f === 'z+' ? [x1 - u, z1 - d] : f === 'x-' ? [x0 + d, z1 - u] : [x1 - d, z0 + u];
  return {
    f, W, D, P,
    box(g, u0, u1, d0, d1, y0, y1, o){ const a = P(u0, d0), c = P(u1, d1);
      litBox(g, Math.min(a[0], c[0]), y0, Math.min(a[1], c[1]), Math.max(a[0], c[0]), y1, Math.max(a[1], c[1]), o || {}); },
    cyl(g, u0, d0, y0, u1, d1, y1, r0, r1, n, caps){ const a = P(u0, d0), c = P(u1, d1);
      litCyl(g, a[0], y0, a[1], c[0], y1, c[1], r0, r1, n || 8, 1, caps !== false, caps !== false); },
  };
}
Object.assign(LIT_DRAW, {
  /* the synthesis benches: white base units with doors and drawers, a black
     epoxy top, a reagent rack up the middle, glassware */
  labbench(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, rnd = litSeed(b);
    F.box(G('white'), 0.03, W - 0.03, 0.03, D - 0.03, 0.1, h - 0.04, { seg: 1, tile: 1 });
    F.box(G('chairblack'), 0.08, W - 0.08, 0.08, D - 0.08, 0, 0.1, {});                         // the plinth
    F.box(G('chairblack'), 0, W, 0, D, h - 0.04, h, { seg: 1 });                                  // the epoxy top
    const n = Math.max(1, Math.round(W / 0.6));
    for (let i = 0; i <= n; i++){ const u = 0.03 + (W - 0.06) * i / n;                            // door seams, both long faces
      F.box(G('cabgrey'), u - 0.004, u + 0.004, 0.025, 0.035, 0.12, h - 0.06, {});
      F.box(G('cabgrey'), u - 0.004, u + 0.004, D - 0.035, D - 0.025, 0.12, h - 0.06, {}); }
    for (let i = 0; i < n; i++){ const u = 0.03 + (W - 0.06) * (i + 0.5) / n;                    // handles and a drawer line
      F.box(G('stainless'), u - 0.08, u + 0.08, 0.01, 0.03, h - 0.16, h - 0.14, {});
      F.box(G('stainless'), u - 0.08, u + 0.08, D - 0.03, D - 0.01, h - 0.16, h - 0.14, {});
      F.box(G('cabgrey'), u - 0.28, u + 0.28, 0.025, 0.035, h - 0.26, h - 0.25, {}); F.box(G('cabgrey'), u - 0.28, u + 0.28, D - 0.035, D - 0.025, h - 0.26, h - 0.25, {}); }
    if (D > 0.9){                                                                                  // a reagent rack down the spine
      for (const u of [0.15, W - 0.15]) F.box(G('stainless'), u - 0.02, u + 0.02, D / 2 - 0.02, D / 2 + 0.02, h, h + 0.75, {});
      for (const y of [h + 0.35, h + 0.72]) F.box(G('galv'), 0.13, W - 0.13, D / 2 - 0.13, D / 2 + 0.13, y, y + 0.02, {});
      for (let u = 0.3; u < W - 0.3; u += 0.11 + rnd() * 0.08){ const y = rnd() < 0.5 ? h + 0.37 : h + 0.74, r = 0.03 + rnd() * 0.02;
        F.cyl(G(rnd() < 0.4 ? 'bottlemaroon' : rnd() < 0.6 ? 'bottleblack' : 'white'), u, D / 2 + (rnd() - 0.5) * 0.14, y, u, D / 2, y + 0.12 + rnd() * 0.08, r, r, 7); }
    }
    for (let k = 0; k < Math.round(W * 1.2); k++){                                               // flasks and beakers on the top
      const u = 0.2 + rnd() * (W - 0.4), d = rnd() < 0.5 ? 0.25 : D - 0.25, r = 0.04 + rnd() * 0.04;
      if (rnd() < 0.5){ F.cyl(G('glass'), u, d, h, u, d, h + 0.09, r * 1.6, r * 0.5, 9); F.cyl(G('glass'), u, d, h + 0.09, u, d, h + 0.17, r * 0.4, r * 0.4, 7); }
      else F.cyl(G('glass'), u, d, h, u, d, h + 0.08 + rnd() * 0.08, r, r, 9);
    }
    if (W > 3){ const u = W * 0.7;                                                                // a balance and a hot plate
      F.box(G('white'), u, u + 0.32, 0.12, 0.42, h, h + 0.1, { bevel: 0.01 }); F.box(G('glass'), u + 0.04, u + 0.28, 0.16, 0.38, h + 0.1, h + 0.3, {});
      F.box(G('cabgrey'), 0.4, 0.7, D - 0.42, D - 0.12, h, h + 0.08, { bevel: 0.01 }); F.cyl(G('chairblack'), 0.55, D - 0.27, h + 0.08, 0.55, D - 0.27, h + 0.085, 0.11, 0.11, 16); }
  },
  /* the mixing vessels: a stainless drum with a cone, on four legs, a motor
     and gearbox on top, a control box */
  blender(G, b, x0, z0, x1, z1){
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = b.h, R = Math.min(x1 - x0, z1 - z0) / 2 - 0.25;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]){                                // legs and their feet
      const lx = cx + sx * (R + 0.05), lz = cz + sz * (R + 0.05);
      litBox(G('steel'), lx - 0.05, 0, lz - 0.05, lx + 0.05, 1.5, lz + 0.05, {});
      litBox(G('steel'), lx - 0.08, 0, lz - 0.08, lx + 0.08, 0.02, lz + 0.08, {}); }
    litBox(G('steel'), cx - R - 0.1, 1.42, cz - R - 0.1, cx + R + 0.1, 1.5, cz + R + 0.1, {});    // the ring frame
    litCyl(G('stainless'), cx, 0.55, cz, cx, 1.0, cz, 0.12, R, 20, 1, true, false);              // the cone and outlet
    litCyl(G('stainless'), cx, 0.35, cz, cx, 0.55, cz, 0.08, 0.08, 10, 1, true, false);
    litCyl(G('steel'), cx, 0.4, cz, cx + 0.3, 0.4, cz, 0.04, 0.04, 6, 1, true, true);           // the valve handle
    litCyl(G('stainless'), cx, 1.0, cz, cx, 2.0, cz, R, R, 20, 1, false, false);                // the drum
    litCyl(G('stainless'), cx, 2.0, cz, cx, 2.15, cz, R, R * 0.8, 20, 1, false, true);
    for (const y of [1.25, 1.75]) litCyl(G('steel'), cx, y, cz, cx, y + 0.04, cz, R + 0.02, R + 0.02, 20, 1, true, true);   // the bands
    litBox(G('genblue'), cx - 0.22, 2.15, cz - 0.22, cx + 0.22, 2.4, cz + 0.22, { bevel: 0.02 });                       // gearbox
    litCyl(G('genblue'), cx, 2.4, cz, cx, h, cz, 0.16, 0.16, 12, 1, false, true);                                         // motor
    for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2; litBox(G('genblue'), cx + Math.cos(a) * 0.16 - 0.01, 2.42, cz + Math.sin(a) * 0.16 - 0.01, cx + Math.cos(a) * 0.17 + 0.01, h - 0.02, cz + Math.sin(a) * 0.17 + 0.01, {}); }
    litCyl(G('stainless'), cx + R * 0.5, 2.15, cz, cx + R * 0.5, 2.3, cz, 0.08, 0.08, 10, 1, false, true);              // a charge port
    litBox(G('white'), x1 - 0.22, 0.9, cz - 0.2, x1 - 0.05, 1.3, cz + 0.2, { bevel: 0.01 });                            // the control box
    litBox(G('ledgreen'), x1 - 0.052, 1.18, cz - 0.12, x1 - 0.045, 1.22, cz - 0.06, {}); litBox(G('redlamp'), x1 - 0.052, 1.18, cz + 0.06, x1 - 0.045, 1.22, cz + 0.12, {});
    litCyl(G('cable'), x1 - 0.13, 1.3, cz, cx + 0.1, 2.3, cz, 0.02, 0.02, 5, 1, false, false);
    litBox(G('hazard'), cx - R - 0.1, 1.5, cz - R - 0.1, cx + R + 0.1, 1.52, cz - R - 0.06, {});
  },
  /* the tablet press: a white cabinet, a turret behind a clear guard, a
     hopper on top, the screen and the stop button */
  pillpress(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('white'), 0, W, 0, D, 0.08, 0.95, { bevel: 0.02, tile: 1 }); F.box(G('chairblack'), 0.05, W - 0.05, 0.05, D - 0.05, 0, 0.08, {});
    F.box(G('stainless'), 0, W, 0, D, 0.95, 1.0, {});
    F.box(G('glass'), 0.1, W - 0.1, 0.1, D - 0.1, 1.0, 1.75, {});
    for (const [u, d] of [[0.1, 0.1], [W - 0.1, 0.1], [0.1, D - 0.1], [W - 0.1, D - 0.1]]) F.box(G('stainless'), u - 0.025, u + 0.025, d - 0.025, d + 0.025, 1.0, 1.75, {});
    F.box(G('stainless'), 0.08, W - 0.08, 0.08, D - 0.08, 1.75, 1.8, {});
    F.cyl(G('steel'), W / 2, D / 2, 1.05, W / 2, D / 2, 1.35, 0.55, 0.55, 18);                   // the turret
    for (let i = 0; i < 12; i++){ const a = i / 12 * Math.PI * 2, u = W / 2 + Math.cos(a) * 0.48, d = D / 2 + Math.sin(a) * 0.48; F.cyl(G('stainless'), u, d, 1.35, u, d, 1.6, 0.025, 0.025, 6); }
    F.cyl(G('stainless'), W / 2, D / 2, 1.8, W / 2, D / 2, 1.85, 0.1, 0.1, 10);                   // the hopper
    F.cyl(G('stainless'), W / 2, D / 2, 1.85, W / 2, D / 2, h, 0.1, 0.32, 14);
    F.box(G('chairblack'), W - 0.75, W - 0.15, -0.006, 0.004, 0.55, 0.88, {}); F.box(G('screenglow'), W - 0.71, W - 0.19, -0.01, -0.004, 0.59, 0.84, {});
    F.cyl(G('redlamp'), 0.3, 0, 0.75, 0.3, -0.04, 0.75, 0.04, 0.04, 10); F.box(G('yellow'), 0.22, 0.38, -0.004, 0.002, 0.67, 0.83, {});
    for (let u = 0.6; u < W - 0.9; u += 0.5) F.box(G('cabgrey'), u, u + 0.006, -0.004, 0.002, 0.12, 0.9, {});          // panel seams
  },
  /* the blister line: a long stainless base, a belt, the foil roll at the
     feed end, a forming hood in the middle, cards stacking at the end */
  blisterline(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('stainless'), 0, W, 0.05, D - 0.05, 0.1, h - 0.12, { tile: 1 }); F.box(G('chairblack'), 0.08, W - 0.08, 0.1, D - 0.1, 0, 0.1, {});
    F.box(G('steel'), 0, W, 0.15, D - 0.15, h - 0.12, h - 0.06, {}); F.box(G('beltblack'), 0.05, W - 0.05, 0.2, D - 0.2, h - 0.06, h - 0.04, {});
    for (const d of [0.12, D - 0.12]) F.box(G('stainless'), 0, W, d - 0.03, d + 0.03, h - 0.12, h, {});                 // guide rails
    F.cyl(G('stainless'), 0.35, 0.2, h + 0.22, 0.35, D - 0.2, h + 0.22, 0.22, 0.22, 16);                                // the foil roll
    F.cyl(G('steel'), 0.35, 0.12, h + 0.22, 0.35, D - 0.12, h + 0.22, 0.04, 0.04, 6);
    for (const d of [0.1, D - 0.1]) F.box(G('steel'), 0.32, 0.38, d - 0.02, d + 0.02, h - 0.06, h + 0.24, {});
    const m = W * 0.45;                                                                          // the forming hood
    F.box(G('stainless'), m - 0.5, m + 0.5, 0.05, D - 0.05, h, h + 0.08, {});
    F.box(G('glass'), m - 0.45, m + 0.45, 0.1, D - 0.1, h + 0.08, h + 0.5, {}); F.box(G('stainless'), m - 0.5, m + 0.5, 0.05, D - 0.05, h + 0.5, h + 0.58, {});
    F.box(G('chairblack'), m - 0.3, m + 0.3, -0.006, 0.05, h - 0.4, h - 0.15, {}); F.box(G('screenglow'), m - 0.26, m + 0.26, -0.01, -0.004, h - 0.37, h - 0.18, {});
    for (let u = m + 0.6; u < W - 0.6; u += 0.22) F.box(G('white'), u, u + 0.14, 0.35, D - 0.35, h - 0.04, h - 0.025, {});   // cards on the belt
    for (let k = 0; k < 6; k++) F.box(G(k % 2 ? 'white' : 'stainless'), W - 0.5, W - 0.18, 0.3, D - 0.3, h + k * 0.012, h + k * 0.012 + 0.012, {});   // the stack
    F.box(G('redlamp'), m + 0.4, m + 0.46, -0.008, 0.002, h - 0.3, h - 0.24, {});
    F.cyl(G('ledgreen'), m - 0.5, 0.15, h + 0.58, m - 0.5, 0.15, h + 0.9, 0.035, 0.035, 8);                             // a stack light
  },
  /* the cold store's racking: galvanised uprights, five shelves, stock */
  coldrack(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, rnd = litSeed(b);
    const n = Math.max(2, Math.round(W / 1.6));
    for (let i = 0; i <= n; i++){ const u = Math.min(W - 0.04, Math.max(0.04, W * i / n));
      for (const d of [0.04, D - 0.04]) F.box(G('galv'), u - 0.04, u + 0.04, d - 0.04, d + 0.04, 0, h, {}); }
    for (let s = 0; s < 5; s++){ const y = 0.15 + s * (h - 0.25) / 4;
      F.box(G('galv'), 0, W, 0, D, y, y + 0.03, { seg: 2 });
      if (s === 4) continue;
      for (let u = 0.08; u < W - 0.25; ){                                                       // stock: boxes and tubs, labelled
        const w = 0.25 + rnd() * 0.35, hh = Math.min(0.42, 0.15 + rnd() * 0.3), kind = rnd();
        if (kind < 0.15){ u += w; continue; }
        const g = kind < 0.55 ? 'cardboard' : kind < 0.8 ? 'white' : 'hdpe';
        F.box(G(g), u, Math.min(W - 0.08, u + w), 0.1, D - 0.1, y + 0.03, y + 0.03 + hh, { seg: 1 });
        if (g !== 'cardboard') F.box(G('greencross'), u + w * 0.3, Math.min(W - 0.1, u + w * 0.7), 0.096, 0.1, y + 0.08, y + 0.1, {});
        u += w + 0.03;
      }
    }
  },
  /* the upright freezers: white, a door with a long handle, a display */
  freezer(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('white'), 0, W, 0.04, D, 0.08, h, { bevel: 0.02, tile: 1 });
    F.box(G('white'), 0.02, W - 0.02, 0, 0.05, 0.12, h - 0.3, { bevel: 0.015 });                // the door
    F.box(G('cabgrey'), 0.02, W - 0.02, 0.02, 0.04, h - 0.3, h - 0.29, {});
    F.box(G('stainless'), W - 0.14, W - 0.1, -0.04, 0, 0.6, 1.6, {});
    F.box(G('chairblack'), 0.15, 0.6, -0.004, 0.04, h - 0.25, h - 0.1, {}); F.box(G('ledblue'), 0.18, 0.4, -0.008, 0.0, h - 0.22, h - 0.13, {});
    F.box(G('ledgreen'), 0.48, 0.53, -0.008, 0.0, h - 0.2, h - 0.15, {});
    for (let u = 0.15; u < W - 0.15; u += 0.06) F.box(G('cabgrey'), u, u + 0.03, 0.035, 0.045, 0.1, 0.11, {});           // the kick vent
    for (const u of [0.1, W - 0.1]) for (const d of [0.15, D - 0.15]) F.cyl(G('chairblack'), u, d, 0, u, d, 0.08, 0.04, 0.04, 8);
    F.box(G('hazard'), 0.2, 0.5, -0.004, 0.04, 1.0, 1.15, {});                                   // a biohazard label
  },
  /* the ward's beds: a steel frame on castors, a mattress, a pillow at the
     head (f), head and foot boards, restraint straps */
  bed(G, b, x0, z0, x1, z1){
    if (!b.f) return litBox(G('bed'), x0, 0, z0, x1, b.h, z1, { bevel: 0.02 });                // the town's beds keep the old look
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;                                // u across, d from the head back
    F.box(G('steel'), 0.05, W - 0.05, 0.05, D - 0.05, 0.4, 0.46, {});
    for (const u of [0.08, W - 0.08]) for (const d of [0.12, D - 0.12]){ F.box(G('steel'), u - 0.02, u + 0.02, d - 0.02, d + 0.02, 0.1, 0.42, {}); F.cyl(G('chairblack'), u, d, 0, u, d, 0.1, 0.05, 0.05, 8); }
    F.box(G('white'), 0.07, W - 0.07, 0.08, D - 0.08, 0.46, 0.62, { bevel: 0.03 });             // the mattress
    F.box(G('pillow'), 0.2, W - 0.2, 0.1, 0.45, 0.62, 0.68, { bevel: 0.03 });
    F.box(G('blanketA'), 0.06, W - 0.06, 0.9, D - 0.15, 0.6, 0.64, { bevel: 0.01 });
    F.box(G('steel'), 0, W, 0, 0.05, 0.3, h, {}); F.box(G('steel'), 0, W, D - 0.05, D, 0.3, h - 0.08, {});              // head and foot boards
    for (const d of [0.7, 1.35]) F.box(G('beltblack'), 0.05, W - 0.05, d, d + 0.07, 0.62, 0.645, {});                  // straps
    for (const u of [0.01, W - 0.01]) F.box(G('steel'), u - 0.01, u + 0.01, 0.4, D - 0.5, 0.64, 0.67, {});               // side rails
  },
  /* the monitor stand beside each bed: castor base, pole, screen toward the
     bed (f), a drip bag on the hook */
  vitals(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, cu = W / 2, cd = D / 2;
    for (let i = 0; i < 5; i++){ const a = i / 5 * Math.PI * 2, eu = cu + Math.cos(a) * (W / 2 - 0.04), ed = cd + Math.sin(a) * (D / 2 - 0.04);
      F.cyl(G('steel'), cu, cd, 0.08, eu, ed, 0.06, 0.015, 0.015, 5); F.cyl(G('chairblack'), eu, ed, 0, eu, ed, 0.05, 0.025, 0.025, 6); }
    F.cyl(G('stainless'), cu, cd, 0.06, cu, cd, h, 0.018, 0.018, 8);
    F.box(G('chairblack'), cu - 0.17, cu + 0.17, cd - 0.14, cd - 0.04, 1.0, 1.25, { bevel: 0.01 });
    F.box(G('screenglow'), cu - 0.14, cu + 0.14, cd - 0.146, cd - 0.14, 1.03, 1.22, {});
    F.box(G('ledgreen'), cu - 0.12, cu - 0.02, cd - 0.15, cd - 0.146, 1.18, 1.185, {}); F.box(G('redlamp'), cu + 0.08, cu + 0.12, cd - 0.15, cd - 0.146, 1.06, 1.08, {});
    F.cyl(G('stainless'), cu - 0.12, cd, h - 0.02, cu + 0.12, cd, h - 0.02, 0.008, 0.008, 5);
    F.box(G('glass'), cu - 0.12, cu - 0.02, cd - 0.03, cd + 0.03, h - 0.32, h - 0.06, { bevel: 0.01 });
    F.cyl(G('cable'), cu - 0.07, cd, h - 0.32, cu - 0.05, cd - 0.3, 0.7, 0.004, 0.004, 4, false);
    F.cyl(G('cable'), cu, cd - 0.1, 1.0, cu + 0.05, cd - 0.35, 0.65, 0.006, 0.006, 4, false);
  },
  /* the operating table: a column base, a padded top, a head frame at the
     head end (f) with its pins, arm boards, straps */
  optable(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('stainless'), W / 2 - 0.3, W / 2 + 0.3, D * 0.4, D * 0.4 + 0.7, 0, 0.06, {});
    F.box(G('stainless'), W / 2 - 0.12, W / 2 + 0.12, D * 0.4 + 0.15, D * 0.4 + 0.55, 0.06, h - 0.12, {});
    F.box(G('stainless'), 0.05, W - 0.05, 0.3, D - 0.05, h - 0.12, h - 0.08, {});
    F.box(G('chairblack'), 0.06, W - 0.06, 0.3, D - 0.06, h - 0.08, h, { bevel: 0.02 });
    F.box(G('chairblack'), W / 2 - 0.13, W / 2 + 0.13, 0.12, 0.3, h - 0.08, h - 0.03, { bevel: 0.02 });                  // the head rest
    F.box(G('stainless'), W / 2 - 0.02, W / 2 + 0.02, 0, 0.3, h - 0.12, h - 0.08, {});
    for (const s of [-1, 1]){                                                                   // the head frame: posts and skull pins
      F.cyl(G('stainless'), W / 2 + s * 0.18, 0.2, h - 0.1, W / 2 + s * 0.18, 0.2, h + 0.22, 0.015, 0.015, 6);
      F.cyl(G('steel'), W / 2 + s * 0.18, 0.2, h + 0.12, W / 2 + s * 0.08, 0.2, h + 0.12, 0.008, 0.002, 5, false); }
    F.cyl(G('stainless'), W / 2 - 0.18, 0.2, h + 0.22, W / 2 + 0.18, 0.2, h + 0.22, 0.015, 0.015, 6);
    for (const d of [0.9, 1.6]) F.box(G('beltblack'), 0.04, W - 0.04, d, d + 0.06, h, h + 0.012, {});
  },
  /* the surgical rig beside the table: a castor base, a column, a drill on
     an arm over the head end, and the theatre lamp overhead */
  surgrig(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, cu = W / 2;
    F.box(G('white'), 0.05, W - 0.05, 0.1, D - 0.05, 0.08, 0.3, { bevel: 0.02 });
    for (const u of [0.1, W - 0.1]) for (const d of [0.15, D - 0.1]) F.cyl(G('chairblack'), u, d, 0, u, d, 0.08, 0.04, 0.04, 8);
    F.box(G('white'), cu - 0.1, cu + 0.1, D / 2 - 0.1, D / 2 + 0.1, 0.3, h - 0.1, {});
    F.box(G('white'), cu - 0.2, cu + 0.2, D / 2 - 0.18, D / 2 + 0.12, h - 0.4, h, { bevel: 0.02 });        // the head unit
    F.box(G('screenglow'), cu - 0.15, cu + 0.15, D / 2 - 0.186, D / 2 - 0.18, h - 0.33, h - 0.1, {});
    F.cyl(G('stainless'), cu, D / 2 - 0.1, h - 0.2, cu, -0.5, h - 0.25, 0.025, 0.025, 8);                 // the arm, out over the table
    F.cyl(G('steel'), cu, -0.5, h - 0.25, cu, -0.55, h - 0.5, 0.04, 0.04, 10);                            // the drill
    F.cyl(G('stainless'), cu, -0.55, h - 0.5, cu, -0.56, h - 0.62, 0.008, 0.002, 6, false);
    F.cyl(G('cable'), cu, D / 2, h - 0.15, cu, -0.5, h - 0.2, 0.01, 0.01, 4, false);
    F.cyl(G('stainless'), cu, D / 2, h, cu, D / 2, 2.4, 0.02, 0.02, 6);                                  // the theatre lamp's arm and head
    F.cyl(G('stainless'), cu, D / 2, 2.4, cu, -0.9, 2.4, 0.02, 0.02, 6);
    F.cyl(G('white'), cu, -0.9, 2.4, cu, -0.9, 2.25, 0.08, 0.32, 18);
    F.cyl(G('bulb'), cu, -0.9, 2.249, cu, -0.9, 2.245, 0.28, 0.28, 18);
  },
  /* the server racks: black, a mesh door over rows of units and lights */
  serverrack(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, rnd = litSeed(b);
    F.box(G('chairblack'), 0, W, 0, D, 0, h, { tile: 1 });
    F.box(G('cabgrey'), 0.03, W - 0.03, -0.008, 0.004, 0.1, h - 0.1, {});                         // the door frame
    F.box(G('chairblack'), 0.07, W - 0.07, -0.012, -0.004, 0.14, h - 0.14, {});
    for (let y = 0.18; y < h - 0.2; y += 0.09){                                                  // the units behind the mesh
      F.box(G(rnd() < 0.3 ? 'cabgrey' : 'gunsteel'), 0.1, W - 0.1, -0.016, -0.012, y, y + 0.07, {});
      const n = 1 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++){ const u = 0.14 + rnd() * (W - 0.32); F.box(G(rnd() < 0.7 ? 'ledgreen' : rnd() < 0.7 ? 'ledblue' : 'ledamber'), u, u + 0.012, -0.02, -0.016, y + 0.03, y + 0.042, {}); }
    }
    F.box(G('stainless'), W - 0.12, W - 0.1, -0.03, -0.012, h / 2 - 0.15, h / 2 + 0.15, {});     // the handle
    for (let i = 0; i < 4; i++){ const u = 0.2 + i * (W - 0.4) / 3;                              // cables up into the ceiling
      F.cyl(G('cable'), u, D - 0.15, h, u, D - 0.15, 3.4, 0.03, 0.03, 5, false); }
    F.box(G('ledblue'), 0.1, W - 0.1, -0.009, -0.004, h - 0.08, h - 0.06, {});
  },
  /* the data core: a black housing under a glass lid with the drives
     glowing inside, cable trunks to the ceiling */
  datacore(G, b, x0, z0, x1, z1){
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = b.h, hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
    litBox(G('chairblack'), x0, 0, z0, x1, h - 0.4, z1, { bevel: 0.03, tile: 1 });
    litBox(G('glass'), x0 + 0.05, h - 0.4, z0 + 0.05, x1 - 0.05, h, z1 - 0.05, {});
    litBox(G('gunsteel'), x0, h - 0.42, z0, x1, h - 0.38, z1, {});
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++){ const x = x0 + 0.25 + i * (hw * 2 - 0.5) / 3, z = z0 + 0.25 + j * (hd * 2 - 0.5) / 3;
      litBox(G('ledblue'), x - 0.1, h - 0.38, z - 0.03, x + 0.1, h - 0.12, z + 0.03, {}); }
    litBox(G('ledblue'), x0 - 0.005, 0.08, z0 + 0.2, x0, 0.11, z1 - 0.2, {}); litBox(G('ledblue'), x1, 0.08, z0 + 0.2, x1 + 0.005, 0.11, z1 - 0.2, {});   // light strips round the foot
    litBox(G('ledblue'), x0 + 0.2, 0.08, z0 - 0.005, x1 - 0.2, 0.11, z0, {}); litBox(G('ledblue'), x0 + 0.2, 0.08, z1, x1 - 0.2, 0.11, z1 + 0.005, {});
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      litCyl(G('cable'), cx + sx * (hw - 0.2), h, cz + sz * (hd - 0.2), cx + sx * (hw - 0.35), 3.4, cz + sz * (hd - 0.35), 0.06, 0.06, 8, 1, false, false);
  },
  /* the holo table: a dark drum, a glowing top, the town drawn in light */
  holotable(G, b, x0, z0, x1, z1){
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = b.h, R = Math.min(x1 - x0, z1 - z0) / 2, rnd = litSeed(b);
    litBox(G('chairblack'), cx - R * 0.5, 0, cz - R * 0.5, cx + R * 0.5, h - 0.1, cz + R * 0.5, { bevel: 0.05 });
    litBox(G('gunsteel'), x0, h - 0.1, z0, x1, h, z1, { bevel: 0.03 });
    litBox(G('screenglow'), x0 + 0.1, h, z0 + 0.1, x1 - 0.1, h + 0.004, z1 - 0.1, {});
    for (let k = 0; k < 22; k++){ const x = cx + (rnd() - 0.5) * (2 * R - 0.5), z = cz + (rnd() - 0.5) * (2 * R - 0.5), s = 0.06 + rnd() * 0.12;
      litBox(G('ledblue'), x - s, h, z - s, x + s, h + 0.04 + rnd() * 0.12, z + s, {}); }
    litCyl(G('ledblue'), cx + 0.2, h, cz - 0.1, cx + 0.2, h + 0.35, cz - 0.1, 0.03, 0.03, 8, 1, false, true);   // the minaret, in light
  },
  /* the control room's video wall: screens in black bezels */
  wallscreen(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('chairblack'), 0, W, 0, D, 0, h, {});
    const cols = Math.max(1, Math.round(W / 2)), rows = 2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++){
      const u0 = i * W / cols + 0.04, u1 = (i + 1) * W / cols - 0.04, y0 = 0.05 + j * (h - 0.1) / rows + 0.03, y1 = 0.05 + (j + 1) * (h - 0.1) / rows - 0.03;
      F.box(G((i + j) % 5 === 3 ? 'mimicpanel' : 'screenglow'), u0, u1, -0.008, 0.002, y0, y1, {}); }
  },
  /* the fabrication test rig: a steel bench, a dummy head in a headset on a
     stand, a screen at the back, cables */
  testrig(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, bt = 0.9;
    for (const u of [0.05, W - 0.05]) for (const d of [0.05, D - 0.05]) F.box(G('steel'), u - 0.03, u + 0.03, d - 0.03, d + 0.03, 0, bt, {});
    F.box(G('stainless'), 0, W, 0, D, bt - 0.04, bt, {}); F.box(G('steel'), 0.05, W - 0.05, 0.05, D - 0.05, 0.2, 0.23, {});
    const hu = W / 2, hd = 0.4;
    F.cyl(G('steel'), hu, hd, bt, hu, hd, bt + 0.3, 0.025, 0.025, 8);                            // the head on its stand
    F.cyl(G('porcelain'), hu, hd, bt + 0.3, hu, hd, bt + 0.5, 0.1, 0.11, 12);
    F.cyl(G('porcelain'), hu, hd, bt + 0.5, hu, hd, bt + 0.58, 0.11, 0.05, 12);
    F.cyl(G('gunsteel'), hu, hd, bt + 0.46, hu, hd, bt + 0.52, 0.125, 0.125, 14);               // the headset band
    F.box(G('ledblue'), hu - 0.08, hu + 0.08, hd - 0.13, hd - 0.11, bt + 0.44, bt + 0.47, {});
    for (const s of [-1, 1]) F.cyl(G('cable'), hu + s * 0.1, hd, bt + 0.5, hu + s * 0.3, D - 0.3, bt, 0.008, 0.008, 4, false);
    F.box(G('chairblack'), 0.1, W - 0.1, D - 0.2, D - 0.12, bt, bt + 0.04, {});                   // the screen, at the back
    F.box(G('chairblack'), 0.12, W - 0.12, D - 0.18, D - 0.14, bt + 0.04, h, {});
    F.box(G('screenglow'), 0.15, W - 0.15, D - 0.186, D - 0.18, bt + 0.1, h - 0.05, {});
    F.box(G('techpaint'), 0.15, 0.45, 0.6, 0.9, bt, bt + 0.12, { bevel: 0.01 }); F.box(G('ledamber'), 0.2, 0.26, 0.596, 0.6, bt + 0.05, bt + 0.08, {});
  },
  /* the scrap bins: a wire cage heaped with failed headsets */
  scrapbin(G, b, x0, z0, x1, z1){
    const h = b.h, rnd = litSeed(b), t = 0.03;
    litBox(G('galv'), x0, 0, z0, x1, 0.08, z1, {});
    for (const [xa, za] of [[x0, z0], [x1 - t, z0], [x0, z1 - t], [x1 - t, z1 - t]]) litBox(G('galv'), xa, 0, za, xa + t, h, za + t, {});
    for (let y = 0.2; y < h; y += 0.2){ litBox(G('galv'), x0, y, z0, x1, y + 0.012, z0 + 0.012, {}); litBox(G('galv'), x0, y, z1 - 0.012, x1, y + 0.012, z1, {});
      litBox(G('galv'), x0, y, z0, x0 + 0.012, y + 0.012, z1, {}); litBox(G('galv'), x1 - 0.012, y, z0, x1, y + 0.012, z1, {}); }
    for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.1){ litBox(G('galv'), x, 0.08, z0, x + 0.008, h, z0 + 0.008, {}); litBox(G('galv'), x, 0.08, z1 - 0.008, x + 0.008, h, z1, {}); }
    for (let z = z0 + 0.1; z < z1 - 0.05; z += 0.1){ litBox(G('galv'), x0, 0.08, z, x0 + 0.008, h, z + 0.008, {}); litBox(G('galv'), x1 - 0.008, 0.08, z, x1, h, z + 0.008, {}); }
    for (let k = 0; k < 16; k++){ const x = x0 + 0.12 + rnd() * (x1 - x0 - 0.24), z = z0 + 0.12 + rnd() * (z1 - z0 - 0.24), y = 0.1 + rnd() * (h - 0.15), r = 0.08 + rnd() * 0.03;
      litCyl(G(rnd() < 0.6 ? 'gunsteel' : 'chairblack'), x - r * 0.3, y, z, x + r * 0.3, y + 0.04, z + 0.02, r, r, 10, 1, true, true);
      if (rnd() < 0.4) litBox(G(rnd() < 0.5 ? 'ledblue' : 'cable'), x - 0.02, y + 0.03, z - 0.06, x + 0.02, y + 0.05, z + 0.06, {}); }
  },
  /* the incinerator: a steel casing, a loading door in firebrick with a
     glowing port, a burner, the flue to the ceiling, an ash trolley */
  furnace(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('techpaint'), 0, W, 0, D, 0, h - 0.15, { bevel: 0.03, tile: 1.5 });
    F.box(G('rust'), 0, W, 0, D, h - 0.15, h, {});
    for (let u = 0.6; u < W - 0.3; u += 1.1) F.box(G('steel'), u, u + 0.12, -0.04, 0.0, 0, h - 0.15, {});          // buckstays
    F.box(G('rubble'), 1.0, 3.4, -0.02, 0.0, 0.5, 2.3, {});                                                         // the firebrick round the door
    F.box(G('steel'), 1.2, 3.2, -0.08, -0.02, 0.6, 2.2, { bevel: 0.02 });                                           // the door
    F.box(G('glow'), 2.0, 2.4, -0.09, -0.08, 1.5, 1.75, {});                                                        // the sight port
    F.box(G('steel'), 3.1, 3.3, -0.16, -0.08, 1.3, 1.5, {}); F.cyl(G('steel'), 3.2, -0.12, 1.4, 3.2, -0.12, 1.0, 0.025, 0.025, 6);
    F.box(G('hazard'), 1.0, 3.4, -0.004, 0.0, 2.3, 2.45, {});
    F.box(G('genblue'), W - 1.6, W - 0.7, -0.3, 0.0, 0.9, 1.5, { bevel: 0.02 });                                    // the burner
    F.cyl(G('steel'), W - 1.15, -0.15, 1.2, W - 1.15, -0.5, 1.2, 0.12, 0.12, 12);
    F.cyl(G('pipeoil'), W - 0.9, -0.3, 0.9, W - 0.9, -0.3, 0.0, 0.03, 0.03, 6);
    F.box(G('cabgrey'), W - 0.6, W - 0.15, -0.2, 0.0, 1.2, 2.0, { bevel: 0.01 }); F.box(G('screenglow'), W - 0.55, W - 0.2, -0.206, -0.2, 1.6, 1.9, {});
    F.box(G('redlamp'), W - 0.5, W - 0.44, -0.206, -0.2, 1.3, 1.36, {}); F.box(G('ledgreen'), W - 0.38, W - 0.32, -0.206, -0.2, 1.3, 1.36, {});
    F.cyl(G('rust'), W * 0.25, D / 2, h, W * 0.25, D / 2, 3.4, 0.35, 0.35, 14);                                     // the flue to the ceiling
    F.cyl(G('steel'), W * 0.25, D / 2, h + 0.3, W * 0.25, D / 2, h + 0.36, 0.4, 0.4, 14);
    F.box(G('steel'), 1.4, 2.6, -0.9, -0.3, 0.12, 0.55, {});                                                        // the ash trolley
    for (const u of [1.5, 2.5]) for (const d of [-0.85, -0.35]) F.cyl(G('chairblack'), u, d, 0.06, u + 0.001, d, 0.06, 0.06, 0.06, 8);
    F.box(G('rubble'), 1.45, 2.55, -0.85, -0.35, 0.55, 0.6, {});
  },
  /* the power plant's switchboards face north (the substation room's face) */
  switchbank(G, b, x0, z0, x1, z1){ litMvFace(G, b, x0, z0, x1, z1, 'n'); },
  /* the generators: a skid, the engine, the radiator end, an exhaust stack */
  genset2(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;                               // u along the set
    F.box(G('steel'), 0, W, 0, D, 0, 0.2, {}); F.box(G('hazard'), 0, W, -0.004, 0.0, 0.05, 0.15, {});
    F.box(G('gengreen'), 0.05, W * 0.72, 0.15, D - 0.15, 0.2, h - 0.15, { bevel: 0.04, tile: 1 });               // the enclosure
    for (let u = 0.3; u < W * 0.7; u += 0.12) for (const d of [0.144, D - 0.156]) F.box(G('chairblack'), u, u + 0.06, d - 0.006, d + 0.006, h - 0.7, h - 0.45, {});   // louvres
    F.box(G('steel'), W * 0.72, W - 0.05, 0.1, D - 0.1, 0.2, h - 0.1, {});                                         // the radiator
    for (let d = 0.2; d < D - 0.2; d += 0.07) F.box(G('chairblack'), W - 0.06, W - 0.05, d, d + 0.035, 0.3, h - 0.2, {});
    F.cyl(G('steel'), W * 0.3, D / 2, h - 0.15, W * 0.3, D / 2, h, 0.08, 0.08, 10);                               // the exhaust
    F.cyl(G('rust'), W * 0.3, D / 2, h, W * 0.3, D / 2, 3.6, 0.07, 0.07, 10, false);
    F.box(G('cabgrey'), 0.0, 0.05, 0.4, D - 0.4, 0.8, 1.5, {}); F.box(G('screenglow'), -0.004, 0.0, 0.55, D - 0.55, 1.2, 1.4, {});
    F.box(G('ledgreen'), -0.006, 0.0, 0.6, 0.66, 0.95, 1.0, {}); F.box(G('redlamp'), -0.006, 0.0, 0.75, 0.81, 0.95, 1.0, {});
  },
  /* the packing line: a roller conveyor on legs, boxes of 静息片 on it */
  packline(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h, rnd = litSeed(b);
    for (let u = 0.1; u < W; u += 1.4) for (const d of [0.08, D - 0.08]) F.box(G('steel'), u - 0.03, u + 0.03, d - 0.03, d + 0.03, 0, h - 0.08, {});
    for (const d of [0.04, D - 0.04]) F.box(G('rackblue'), 0, W, d - 0.04, d + 0.04, h - 0.12, h, {});
    for (let u = 0.08; u < W - 0.04; u += 0.16) F.cyl(G('galv'), u, 0.08, h - 0.04, u, D - 0.08, h - 0.04, 0.03, 0.03, 6);
    for (let u = 0.3; u < W - 0.6; u += 0.6 + rnd() * 0.5){ const w = 0.35 + rnd() * 0.15, hh = 0.25 + rnd() * 0.15;
      F.box(G('cardboard'), u, u + w, 0.2, D - 0.2, h, h + hh, {}); F.box(G('white'), u + 0.05, u + w - 0.05, 0.196, 0.2, h + 0.06, h + hh - 0.06, {}); }
    F.box(G('chairblack'), W - 0.5, W - 0.1, 0.0, 0.12, h - 0.4, h - 0.12, {}); F.box(G('redlamp'), W - 0.35, W - 0.27, -0.006, 0.0, h - 0.3, h - 0.22, {});
  },
  /* the rail cart at the qanat's mouth: a hopper on four wheels, laden */
  railcart(G, b, x0, z0, x1, z1){
    const F = litFr(b, x0, z0, x1, z1), W = F.W, D = F.D, h = b.h;
    F.box(G('steel'), 0.1, W - 0.1, 0.15, D - 0.15, 0.18, 0.28, {});
    for (const u of [0.25, W - 0.25]) for (const d of [0.1, D - 0.1]) F.cyl(G('gunsteel'), u, d, 0.15, u, d + (d < D / 2 ? 0.06 : -0.06), 0.15, 0.15, 0.15, 12);
    F.box(G('rust'), 0, W, 0.05, D - 0.05, 0.28, h, { bevel: 0.02, tile: 1 });
    F.box(G('chairblack'), 0.05, W - 0.05, 0.1, D - 0.1, h - 0.05, h - 0.04, {});
    for (let i = 0; i < 3; i++) F.box(G(i === 1 ? 'white' : 'cardboard'), 0.15 + i * 0.4, 0.5 + i * 0.4, 0.2, D - 0.2, h - 0.04, h + 0.2, {});
  },
  /* the drive's pedestal in the vault */
  pedestal(G, b, x0, z0, x1, z1){
    const h = b.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    litBox(G('chairblack'), x0, 0, z0, x1, 0.12, z1, { bevel: 0.02 });
    litBox(G('stainless'), cx - 0.18, 0.12, cz - 0.18, cx + 0.18, h - 0.08, cz + 0.18, { bevel: 0.02 });
    litBox(G('gunsteel'), x0 + 0.05, h - 0.08, z0 + 0.05, x1 - 0.05, h, z1 - 0.05, { bevel: 0.02 });
    litBox(G('ledblue'), x0 + 0.045, h - 0.06, z0 + 0.045, x1 - 0.045, h - 0.05, z1 - 0.045, { noTop: true });
  },
  /* the security arch's posts: grey, a light strip on both faces */
  scanpost(G, b, x0, z0, x1, z1){
    litBox(G('cabgrey'), x0, 0, z0, x1, b.h, z1, { bevel: 0.02, tile: 1 });
    litBox(G('chairblack'), x0 - 0.01, 0, z0 - 0.01, x1 + 0.01, 0.12, z1 + 0.01, {});
    litBox(G('ledgreen'), x0 + 0.1, 0.4, z0 - 0.006, x1 - 0.1, b.h - 0.3, z0, {}); litBox(G('ledgreen'), x0 + 0.1, 0.4, z1, x1 - 0.1, b.h - 0.3, z1 + 0.006, {});
    litBox(G('redlamp'), x0 + 0.08, b.h - 0.12, z0 + 0.08, x1 - 0.08, b.h + 0.04, z1 - 0.08, {});
  },
  /* the decon airlock's door leaves, standing open */
  spraydoor(G, b, x0, z0, x1, z1){
    const h = b.h, ax = (x1 - x0) >= (z1 - z0);
    litBox(G('stainless'), x0, 0, z0, x1, h, z1, { bevel: 0.01, tile: 1 });
    if (ax){ litBox(G('glass'), x0 + 0.25, 1.3, z0 - 0.004, x1 - 0.25, 1.9, z1 + 0.004, {}); litBox(G('hazard'), x0, 0.05, z0 - 0.004, x1, 0.2, z1 + 0.004, {});
      litBox(G('steel'), x1 - 0.12, 0.95, z0 - 0.04, x1 - 0.08, 1.15, z1 + 0.04, {}); }
    else { litBox(G('glass'), x0 - 0.004, 1.3, z0 + 0.25, x1 + 0.004, 1.9, z1 - 0.25, {}); litBox(G('hazard'), x0 - 0.004, 0.05, z0, x1 + 0.004, 0.2, z1, {});
      litBox(G('steel'), x0 - 0.04, 0.95, z1 - 0.12, x1 + 0.04, 1.15, z1 - 0.08, {}); }
  },
});

/* ---------------------------------------------------------------------
   THE COLLAPSE'S HEAP (绿洲镇 stage 3, PLAN-oasis-mission.md §4). Drawn
   hidden into 'cz2:' materials (litBuildArena) and shown at the blast.
   The surface runs through the middle of each 2m cell of the rubble's
   collision boxes (p.h, scratchpad/oasis.js), so it is never more than a
   step's half off what you stand on. On it: the lab's shell broken into
   concrete chunks and floor slabs, its wall panels, mud brick and palm-log
   roof beams from the houses that stood over it, bent rebar, and round the
   power plant the burnt engine casing and the embers in the gaps. Nothing
   on it is shaped like a floor you could stand on above the heap.
   --------------------------------------------------------------------- */
function rubbleHeightAt(p, x, z){
  const C = p.cell, NX = p.nx, NZ = p.nz, H = p.h;
  const u = Math.max(0, Math.min(NX - 1, (x - p.x0) / C - 0.5)), v = Math.max(0, Math.min(NZ - 1, (z - p.z0) / C - 0.5));
  const i = Math.min(NX - 2, Math.floor(u)), j = Math.min(NZ - 2, Math.floor(v)), fu = u - i, fv = v - j;
  const a = H[j * NX + i], b = H[j * NX + i + 1], c = H[(j + 1) * NX + i], d = H[(j + 1) * NX + i + 1];
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
}
/* a quad with its own uvs (tu metres a repeat), wound so it faces n */
function litRQuad(g, a, b, c, d, tu, su, sv){
  const i0 = g.p.length / 3;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  for (const [q, s0, t0] of [[a, 0, 0], [b, su, 0], [c, su, sv], [d, 0, sv]]){ g.p.push(q[0], q[1], q[2]); g.n.push(nx, ny, nz); g.uv.push(s0 / tu, t0 / tu); }
  g.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}
/* a box turned any way: centre, half sizes, yaw, then two tilts */
function litRBox(g, cx, cy, cz, hx, hy, hz, yaw, tx, tz, tu){
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ')), e = m.elements;
  const A = [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]], hs = [hx, hy, hz];
  const pt = (s0, s1, s2) => [cx + A[0][0] * hx * s0 + A[1][0] * hy * s1 + A[2][0] * hz * s2,
                              cy + A[0][1] * hx * s0 + A[1][1] * hy * s1 + A[2][1] * hz * s2,
                              cz + A[0][2] * hx * s0 + A[1][2] * hy * s1 + A[2][2] * hz * s2];
  for (let k = 0; k < 3; k++) for (const sg of [1, -1]){
    const u = (k + 1) % 3, v = (k + 2) % 3;
    const at = (su, sv) => { const s3 = [0, 0, 0]; s3[k] = sg; s3[u] = su; s3[v] = sv; return pt(s3[0], s3[1], s3[2]); };
    const a = at(-1, -1), b = at(1, -1), c = at(1, 1), d = at(-1, 1);
    if (sg > 0) litRQuad(g, a, b, c, d, tu, 2 * hs[u], 2 * hs[v]); else litRQuad(g, a, d, c, b, tu, 2 * hs[v], 2 * hs[u]);
  }
}
Object.assign(LIT_DRAW, { rubblefill(){} });     // the heap's collision cells: the rubble prop draws the heap
Object.assign(LIT_PROP, {
  rubble(G, p){
    const rnd = litRand(907), K = p.keep, B = p.blast;
    const underKeep = (x, z, m) => x > K.x0 + m && x < K.x1 - m && z > K.z0 + m && z < K.z1 - m;
    const fine = (x, z) => (Math.sin(x * 3.1 + z * 1.7) + Math.sin(x * 1.3 - z * 2.9) + Math.sin(x * 7.3 + z * 5.1) * 0.5) * 0.035;
    /* the heap: a 0.5m grid, its normals from the neighbours */
    const g = G('rubble'), S = 0.5, NX = Math.round((p.x1 - p.x0) / S), NZ = Math.round((p.z1 - p.z0) / S);
    const Y = (i, j) => { const x = p.x0 + i * S, z = p.z0 + j * S; return rubbleHeightAt(p, x, z) + fine(x, z); };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++){
      const x = p.x0 + i * S, z = p.z0 + j * S;
      if (underKeep(x + S / 2, z + S / 2, 0.6)) continue;
      const base = g.p.length / 3;
      for (const [di, dj] of [[0, 0], [0, 1], [1, 1], [1, 0]]){
        const ii = i + di, jj = j + dj, y = Y(ii, jj);
        const nx = Y(ii - 1, jj) - Y(ii + 1, jj), nz = Y(ii, jj - 1) - Y(ii, jj + 1), l = Math.hypot(nx, 2 * S, nz);
        g.p.push(p.x0 + ii * S, y, p.z0 + jj * S); g.n.push(nx / l, 2 * S / l, nz / l); g.uv.push((p.x0 + ii * S) / 3, (p.z0 + jj * S) / 3);
      }
      g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const spot = () => { for (let k = 0; k < 30; k++){ const x = p.x0 + 0.6 + rnd() * (p.x1 - p.x0 - 1.2), z = p.z0 + 0.6 + rnd() * (p.z1 - p.z0 - 1.2);
      if (!underKeep(x, z, -0.8)) return [x, z, rubbleHeightAt(p, x, z)]; } return null; };
    const edgeD = (x, z) => Math.min(x - p.x0, p.x1 - x, z - p.z0, p.z1 - z);
    const nearBlast = (x, z) => Math.hypot(x - B.x, z - B.z);
    /* concrete chunks of the lab's shell, a third buried */
    const conc = G('rubbleconc');
    for (let n = 0; n < 320; n++){ const s = spot(); if (!s) continue;
      const hx = 0.12 + rnd() * 0.38, hy = 0.1 + rnd() * 0.26, hz = 0.12 + rnd() * 0.34;
      litRBox(nearBlast(s[0], s[1]) < 9 ? G('rubbleburnt') : conc, s[0], s[2] + hy * 0.4, s[1], hx, hy, hz, rnd() * 6.28, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7, 1.2); }
    /* the lab's floor slabs, broken and tipped; rebar out of their edges */
    const slab = G('rubbleconc'), bar = G('rebar');
    for (let n = 0; n < 80; n++){ const s = spot(); if (!s) continue;
      const hx = 0.6 + rnd() * 0.75, hz = 0.45 + rnd() * 0.5, yaw = rnd() * 6.28, tilt = 0.15 + rnd() * 0.45;
      litRBox(slab, s[0], s[2] + 0.05 + Math.sin(tilt) * hz * 0.5, s[1], hx, 0.11, hz, yaw, tilt * (rnd() < 0.5 ? 1 : -1), (rnd() - 0.5) * 0.3, 2);
      if (rnd() < 0.6) for (let r = 0; r < 3; r++){
        const a = yaw + (rnd() - 0.5) * 0.4, ox = s[0] + Math.cos(a) * hx, oz = s[1] - Math.sin(a) * hx, oy = s[2] + 0.12 + rnd() * 0.2;
        const len = 0.4 + rnd() * 0.8, bx = ox + Math.cos(a) * len, bz = oz - Math.sin(a) * len, by = oy + (rnd() - 0.2) * 0.5;
        litCyl(bar, ox, oy, oz, bx, by, bz, 0.011, 0.011, 4, 1, false, false);
        litCyl(bar, bx, by, bz, bx + (rnd() - 0.5) * 0.5, by + rnd() * 0.4, bz + (rnd() - 0.5) * 0.5, 0.011, 0.011, 4, 1, false, true);
      } }
    /* the lab's wall panels, standing at angles out of the heap */
    const panel = G('labwall');
    for (let n = 0; n < 16; n++){ const s = spot(); if (!s) continue;
      const hx = 0.4 + rnd() * 0.5, hy = 0.3 + rnd() * 0.35, yaw = rnd() * 6.28;
      litRBox(panel, s[0], s[2] + hy * 0.45, s[1], hx, hy, 0.06, yaw, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 0.5, 2.5); }
    /* the houses that stood over it: mud brick and palm-log beams, near the lip */
    const mud = G('mud'), log = G('palmtrunk');
    for (let n = 0; n < 420; n++){ const s = spot(); if (!s || edgeD(s[0], s[1]) > 13 + rnd() * 6) continue;
      litRBox(mud, s[0], s[2] + 0.06, s[1], 0.08 + rnd() * 0.22, 0.06 + rnd() * 0.12, 0.08 + rnd() * 0.18, rnd() * 6.28, (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8, 1.5); }
    for (let n = 0; n < 34; n++){ const s = spot(); if (!s || edgeD(s[0], s[1]) > 14) continue;
      const a = rnd() * 6.28, len = 1.6 + rnd() * 2.4, rise = 0.2 + rnd() * 0.8;
      litCyl(log, s[0], s[2] + 0.05, s[1], s[0] + Math.cos(a) * len, s[2] + rise, s[1] + Math.sin(a) * len, 0.09, 0.08, 7, 1, true, true); }
    /* the engine: its casing thrown on its side, burnt, half buried; embers in the gaps round it */
    const burnt = G('rubbleburnt'), hb = rubbleHeightAt(p, B.x, B.z);
    litRBox(burnt, B.x + 1.2, hb + 0.35, B.z - 0.8, 1.7, 0.75, 0.8, 0.6, 0.35, 0.25, 2);
    litRBox(burnt, B.x - 2.6, hb + 0.2, B.z + 1.9, 0.9, 0.5, 0.6, 2.1, -0.4, 0.3, 2);
    litCyl(G('rebar'), B.x + 2.4, hb + 0.9, B.z - 0.2, B.x + 4.8, hb + 2.1, B.z + 1.3, 0.12, 0.12, 8, 1, true, true);   // an exhaust stack, bent up out of it
    const em = G('ember');
    for (let n = 0; n < 70; n++){ const a = rnd() * 6.28, r = 0.6 + rnd() * 7.5, x = B.x + Math.cos(a) * r, z = B.z + Math.sin(a) * r;
      if (x < p.x0 + 0.3 || x > p.x1 - 0.3 || z < p.z0 + 0.3 || z > p.z1 - 0.3) continue;
      const s = 0.04 + rnd() * 0.09; litRBox(em, x, rubbleHeightAt(p, x, z) + s * 0.4, z, s, s * 0.7, s, rnd() * 6.28, rnd(), rnd(), 1); }
    for (let n = 0; n < 50; n++){ const a = rnd() * 6.28, r = rnd() * 8, x = B.x + Math.cos(a) * r, z = B.z + Math.sin(a) * r;
      if (x < p.x0 + 0.3 || x > p.x1 - 0.3 || z < p.z0 + 0.3 || z > p.z1 - 0.3) continue;
      litRBox(burnt, x, rubbleHeightAt(p, x, z) + 0.05, z, 0.5 + rnd() * 0.9, 0.04, 0.4 + rnd() * 0.7, rnd() * 6.28, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1, 2); }   // scorch: black ash laid flat on the heap
  },
});

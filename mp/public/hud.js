/* =============================================================
   Crimson X — hud.js  (9 of 10 in load order)

   HUD, kill feed, audio, armory and compass.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after effects.js and before loop.js, and anything it
   references at load time must already have run. Function declarations
   hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- HUD ---- */
function updateHUD(){ document.getElementById('hpNum').textContent=Math.max(0,Math.round(me.hp));
  /* the bar is a share of YOUR full health: 100 for most, TxF's 500 */
  const hpPct = Math.max(0, Math.min(100, me.hp / maxHp() * 100));
  document.getElementById('hpFill').style.width=hpPct+'%';
  document.getElementById('hpFill').style.background = me.hp > maxHp() ? '#ffd24a' : hpPct>50 ? '#fff' : hpPct>25 ? '#ffb648' : '#ff4d4d';
  armorHud();
  const w=curW();
  updateCrosshair();                               // ring for the shotgun, cross otherwise
  if(w.melee){                                     // combo chain, no ammo
    if(performance.now()>comboUntil && comboStep!==0) comboStep=0;
    document.getElementById('magNum').textContent = (comboStep||0)+1;
    document.getElementById('reserveNum').textContent = '/ '+w.combo.length;
    const nextDmg = w.combo[Math.min(comboStep,w.combo.length-1)];
    document.getElementById('modeLbl').textContent =
      'BLADE · HIT '+((comboStep||0)+1)+'/'+w.combo.length+
      (comboStep===w.combo.length-1 ? ' · FINISHER' : '')+' · '+nextDmg+' DMG';
  } else if(w.txf){                                // TxF: the minigun's heat, the missiles left
    const now = performance.now();
    if(w.kind === 'minigun'){
      const hot = now < txf.mgHotUntil;
      document.getElementById('magNum').textContent = hot ? '--' : Math.round(txf.mgHeat * 100) + '%';
      document.getElementById('reserveNum').textContent = '';
      document.getElementById('modeLbl').textContent = hot ? 'MINIGUN · OVERHEAT ' + Math.ceil((txf.mgHotUntil - now) / 1000) + 's' : 'MINIGUN · HEAT';
    } else if(w.kind === 'inferno'){
      const rl = now < txf.infReloadAt;
      document.getElementById('magNum').textContent = rl ? '--' : txf.infMag;
      document.getElementById('reserveNum').textContent = '/ ' + TXF.inferno.mag;
      document.getElementById('modeLbl').textContent = rl ? 'INFERNO · RELOADING' : 'INFERNO · FIRE BLAST';
    } else if(w.kind === 'arc'){
      const cd = Math.max(0, Math.ceil((txf.arcBurstAt - now) / 1000));
      document.getElementById('magNum').textContent = cd ? cd + 's' : 'READY';
      document.getElementById('reserveNum').textContent = '';
      /* the combo's next swing, and the shockwave on right-click */
      const live = txf.arcStep && now - txf.arcAt <= TXF.arc.windowMs, nx = live ? (txf.arcStep % 3) + 1 : 1;
      document.getElementById('modeLbl').textContent = t('arc.next') + ' ' + nx + '/3 ' + t('arc.step' + TXF.arc.combo[nx - 1].k) + ' · ' + t('arc.rmb');
    } else {
      const have = txfMslHave(now), next = txf.mslQ.length ? Math.max(0, Math.ceil((Math.min(...txf.mslQ) - now) / 1000)) : 0;
      document.getElementById('magNum').textContent = have;
      document.getElementById('reserveNum').textContent = '/ ' + TXF.missile.charges;
      document.getElementById('modeLbl').textContent = 'MISSILE · ' + TXF.missile.blast.radius + 'm BLAST' + (next ? ' · ' + next + 's' : '');
    }
  } else if(w.ability){                            // charges, not magazines
    abilityTick();
    const q = abilityRecharge[currentWeapon] || [];
    document.getElementById('magNum').textContent = abilityCharges[currentWeapon];
    document.getElementById('reserveNum').textContent = '/ '+w.charges;
    const next = q.length ? Math.max(0,Math.ceil((q[0]-performance.now())/1000)) : 0;
    const label = (w.kind==='xbow') ? 'CROSSBOW · '+(ricochet?'RICOCHET':'DIRECT')
                : (w.kind==='sensor') ? 'SENSOR · CLICK A SURFACE TO PLACE'
                : (w.kind==='missile') ? 'MISSILE · CLICK: STRAIGHT · RIGHT-CLICK THEN CLICK: STEER IT'
                : (w.kind==='binoc') ? 'LTD-9M · RIGHT-CLICK: LOOK · CLICK: CALL BARRAGE'
                : (w.kind==='aircharge') ? 'AIR CHARGE · STRAIGHT, NO DROP · AT YOUR FEET: LAUNCH'
                : (w.kind==='incen') ? 'INCENDIARY · '+(ricochet?'FRAG · 1s FUSE':'FIRE')+' · RIGHT-CLICK TO SWITCH'
                : (w.kind==='sting') ? 'STING GUN · '+(mb.kind==='heal'?'HEAL':'POISON')+' · X: SWAP · '+(SETTINGS.lookKeys?'B':'F')+': INJECT'
                : (w.kind==='search') ? 'SEARCHLIGHT · SHOWS THEM THROUGH WALLS · X: PUT IT AWAY'
                : 'SMOKE · ' + (ricochet?'RICOCHET':'DIRECT');
    document.getElementById('modeLbl').textContent = label + (next?(' · '+next+'s'):'');
  } else {
    document.getElementById('magNum').textContent=reloading?'--':curAmmo().mag;
    document.getElementById('reserveNum').textContent='/ '+curAmmo().reserve;
    document.getElementById('modeLbl').textContent = w.name+' · '+w.mode;
  }
  /* The magazine as a bar under the number: rounds left for a gun, charges
     left for an ability, the step of the combo for the blade. Low is red
     from a quarter down, which is when you want to be reloading. */
  const magFill = document.querySelector('#magBar i');
  if (magFill){
    const f = w.melee ? ((comboStep||0)+1) / w.combo.length
            : w.ability ? abilityCharges[currentWeapon] / w.charges
            : reloading ? 0 : curAmmo().mag / w.magMax;
    magFill.style.width = Math.max(0, Math.min(1, f)) * 100 + '%';
    magFill.classList.toggle('low', !w.melee && f <= 0.25);
  }
  renderSlots();
  updateStanceLabel(); }
/* The weapon strip over the ammo: everything you carry, keyed the way the
   number keys select it - by POSITION in your list, the blade on F - with
   the one in your hands lit. Abilities are not on it; they have their own
   tiles. Rebuilt only when the list or the selection actually changes. */
let slotSig = '';
function renderSlots(){
  const host = document.getElementById('slotRow'); if (!host) return;
  /* Match only. On the range you hold all five guns and the blade at once,
     so the strip is six boxes saying "everything" - Jack: "i dont think the
     weapons should be displayed in the practice mode". In a match it shows
     the two or three you actually bought, which is the point of it. */
  if (gameMode !== 'mp'){ if (slotSig !== 'off'){ host.innerHTML = ''; host.style.display = 'none'; slotSig = 'off'; } return; }
  host.style.display = '';
  const inv = inventory(), sig = inv.join(',') + '|' + currentWeapon;
  if (sig === slotSig) return; slotSig = sig;
  host.innerHTML = inv.map((i, k) => {
    const key = String(k + 1);
    return `<span class="slot${i === currentWeapon ? ' on' : ''}"><b>${key}</b>${WEAPONS[i].name}</span>`;
  }).join('');
}
/* Its own function so the language switch can repaint it: applyLang()
   calls this, and updateHUD() is event-driven and may not run again for
   a while. */
function updateStanceLabel(){
  const el = document.getElementById('stanceVal'); if(!el) return;
  el.textContent = t('stance.' + (me.stance === 'crouch' ? 'crouch' : me.stance === 'prone' ? 'prone' : 'stand'));
}
/* Damage direction. The server tells the victim where each hit came from;
   an arc round the crosshair points that way and fades over HURT.ms.

   The angle is recomputed every frame from where you are and which way you
   are facing NOW, so the arc stays pinned to the attacker as you turn toward
   them — a mark that froze at the angle it was hit from would point at
   nothing the moment you reacted. A second hit from about the same place
   refreshes its arc instead of stacking another on top. */
const HURT = { ms: 1500, max: 3, same: 4 };
const hurtMarks = [];                       // { x, z, until, el }
function hurtFrom(x, z){
  const now = performance.now();
  let m = hurtMarks.find(h => Math.hypot(h.x - x, h.z - z) < HURT.same);
  if(!m){
    if(hurtMarks.length < HURT.max){
      const el = document.createElement('div'); el.className = 'hurtarc';
      document.getElementById('hurtDir').appendChild(el);
      m = { el }; hurtMarks.push(m);
    } else m = hurtMarks.reduce((a, b) => a.until < b.until ? a : b);   // reuse the oldest
  }
  m.x = x; m.z = z; m.until = now + HURT.ms;
}
function updateHurtMarks(){
  if(!hurtMarks.length) return;
  const now = performance.now();
  const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  for(const m of hurtMarks){
    const left = m.until - now;
    if(left <= 0 || !me.alive){ if(m.shown !== 0){ m.el.style.opacity = 0; m.shown = 0; } continue; }
    const dx = m.x - me.x, dz = m.z - me.z;
    // forward is (-sin, -cos), right is (cos, -sin); clockwise from straight ahead
    const ang = Math.atan2(dx*cos - dz*sin, -dx*sin - dz*cos);
    m.el.style.transform = 'rotate(' + ang.toFixed(3) + 'rad)';
    m.el.style.opacity = Math.min(1, left / 500).toFixed(2);   // hold, then fade the last half second
    m.shown = 1;
  }
}

/* The three ability tiles beside the ammo.

   Driven from loop() rather than updateHUD(), which only runs on events -
   a countdown hung off it would sit frozen between shots. That means this
   runs every frame, so every write is guarded on the value actually
   changing; setting .textContent unconditionally would dirty layout 60
   times a second for text that changes once a second.

   "Spent" is nothing left to use: the roll past its cooldown, an ability at
   zero charges. An ability holding one charge while the second regenerates
   is usable, so it stays bright and shows the thin bar instead. */
const CD_TILES = [
  { id:'cdRoll',  kind:'roll'  },
  { id:'cdXbow',  kind:'xbow'  },
  { id:'cdSmoke', kind:'smoke' },
];
/* The three tiles are V, G and X, so what they show depends on the agent. */
const CD_ART = { roll:'cd-roll', xbow:'cd-fire', smoke:'cd-smoke', focus:'cd-focus', dash:'cd-dash', grenade:'cd-grenade', zone:'cd-zone', aircharge:'cd-aircharge',
                 sensor:'cd-sensor', drone:'cd-drone', dog:'cd-dog',
                 /* Salvo: stand-ins until Jack draws his three */
                 barrage:'cd-fire', binoc:'cd-fire', incen:'cd-grenade', missile:'cd-drone',
                 /* TxF, the hidden agent */
                 laser:'cd-laser', tele:'cd-tele', pulse:'cd-pulse',
                 /* 德穆兰: stand-ins until Jack draws her three */
                 threat:'cd-sensor', car:'cd-drone', strike:'cd-pulse',
                 /* Camehra: the camera bot (drawn by script, like TxF's) */
                 cambot:'cd-cambot', camplace:'cd-camplace', camtele:'cd-camtele',
                 /* 信标 (beacon.js; icons drawn by script) */
                 bhook:'cd-bhook', bstun:'cd-bstun', beacon:'cd-beacon',
                 /* 曼巴 (mamba.js; icons drawn by script) */
                 mboost:'cd-mboost', msmoke:'cd-msmoke', sting:'cd-sting',
                 /* 深蓝 (sineva.js; icons drawn by script) */
                 sshield:'cd-sshield', swall:'cd-swall', srage:'cd-srage',
                 /* 典狱长 (warden.js; icons drawn by script) */
                 wcollar:'cd-wcollar', wrage:'cd-wrage', wlight:'cd-wlight',

                 /* 信标 (ghost.js; icons drawn by script) */
                 gsmoke:'cd-gsmoke', gcloak:'cd-gcloak', gspikes:'cd-gspikes',
                 /* 加尼耶 (garnier.js; icons drawn by script) */
                 gflare:'cd-gflare', gemp:'cd-gemp', gtank:'cd-gtank' };
function configureTiles(){
  const a = agent();
  const kinds = [typeof a.v === 'number' ? WEAPONS[a.v].kind : a.v, a.g == null ? null : typeof a.g === 'string' ? a.g : a.g === XBOW ? 'xbow' : a.g === INCEN ? 'incen' : a.g === AIRCHG ? 'aircharge' : 'grenade',   // null: no ability on that key (Camehra's V and G)
                 a.x === 'bolt' ? (aseedBolt === 'smoke' ? 'smoke' : 'xbow') :   // Aseed's X shows the bolt that is loaded
                 typeof a.x === 'string' ? a.x : a.x === SMOKE ? 'smoke' : a.x === MISSILE ? 'missile' : 'grenade'];
  CD_TILES.forEach((t, k) => {
    t.kind = kinds[k];
    const box = document.getElementById(t.id), img = box.querySelector('.cdico');
    box.style.display = t.kind ? '' : 'none'; if(!t.kind) return;     // a key with nothing on it has no tile
    img.src = 'assets/' + (k === 2 && a.x === 'bolt' ? 'cd-fire' : CD_ART[t.kind]) + '.png'; img.alt = t.kind;   // Aseed's X is always the fire arrow (Jack, 2026-12-05); the count and timer follow the loaded bolt
    const n = box.querySelector('.cdn'); if(n) n.style.display = (t.kind === 'swall' || t.kind === 'xbow' || t.kind === 'smoke' || t.kind === 'grenade' || t.kind === 'aircharge' || t.kind === 'sensor' || t.kind === 'incen' || t.kind === 'tele' || t.kind === 'car' || t.kind === 'strike' || t.kind === 'bhook' || t.kind === 'beacon' || t.kind === 'mboost' || t.kind === 'sting' || t.kind === 'gflare' || t.kind === 'gemp' || t.kind === 'gsmoke' || t.kind === 'gspikes') ? '' : 'none';
  });
  cdEls = null;
}
let cdEls = null;
function cdCache(){
  if(cdEls) return cdEls;
  cdEls = CD_TILES.map(t => {
    const box = document.getElementById(t.id);
    return { ...t, box, sweep:box.querySelector('.cdsweep'), time:box.querySelector('.cdtime'),
             bar:box.querySelector('.cdbar i'), n:box.querySelector('.cdn'),
             last:{} };
  });
  return cdEls;
}
/* remain/total in ms for one tile, plus how many uses are in hand. */
function cdState(kind, now){
  /* 德穆兰 (dm.js): the threat display lit while it runs; the car's two
     charges; the strike lit with its missiles while the pulse shows */
  if(kind === 'threat'){
    if(dmThreatOn()) return { live:true, txt: String(Math.ceil((dm.threatUntil - now) / 1000)) + (dm.zoomI ? ' ' + DMS.threat.zooms[dm.zoomI] + 'x' : ''), remain:0, total:1, have:1, max:1 };
    const remain = Math.max(0, dm.threatReadyAt - now); return { remain, total: DMS.threat.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  if(kind === 'car'){ const have = dmCarHave(now), q = dm.carQ; return { remain: q.length ? Math.max(0, Math.min(...q) - now) : 0, total: DMS.car.cdMs, have, max: DMS.car.charges }; }
  if(kind === 'strike'){
    if(now < dm.showUntil && dm.left > 0) return { live:true, txt: String(Math.ceil((dm.showUntil - now) / 1000)), remain:0, total:1, have: dm.left, max: DMS.strike.missiles };
    const remain = Math.max(0, dm.strikeReadyAt - now); return { remain, total: DMS.strike.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  if(kind === 'roll'){
    const remain = Math.max(0, rollCdUntil - now);
    return { remain, total:ROLL.cdMs, have:remain > 0 ? 0 : 1, max:1 };
  }
  if(kind === 'dash'){
    const remain = Math.max(0, dashCdUntil - now);
    return { remain, total:DASH.cdMs, have:remain > 0 ? 0 : 1, max:1 };
  }
  /* Silvars' three: the sensor and drone are plain cooldowns; while the dog
     is out its tile is lit and shows its health, then the 70s runs. */
  if(kind === 'sensor') return { remain: Math.max(0, sensorNext(now)), total: SILV.sensor.cdMs, have: sensorHave(now), max: SILV.sensor.charges };
  if(kind === 'drone'){
    if(silv.droneOut) return { live:true, txt: String(Math.max(0, silv.droneLeft | 0)), remain:0, total:1, have:1, max:1 };   // lit, counting its 70s down
    const remain = Math.max(0, isFinite(silv.droneAt) ? silv.droneAt - now : 0);
    return { remain, total: SILV.drone.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  if(kind === 'dog'){
    // while it is out the tile counts its 120s down
    if(silv.dogOut) return { live:true, txt: String(Math.max(0, silv.dogLeft | 0)), remain:0, total:1, have:1, max:1 };
    const remain = Math.max(0, silv.dogAt - now);
    return { remain: isFinite(remain) ? remain : 0, total: SILV.dog.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  /* Salvo: the barrage is a plain cooldown; the missile's tile is lit and
     counts its fuel down while it flies */
  if(kind === 'barrage' || kind === 'binoc'){
    const remain = Math.max(0, salvo.barrageAt - now);
    return { remain, total: SALVO.barrage.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  if(kind === 'missile'){
    if(salvo.missile) return { live:true, txt: cdFree() && salvo.missile.guided ? '∞' : String(Math.max(0, Math.ceil(SALVO.missile.lifeMs / 1000 - salvo.missile.t))), remain:0, total:1, have:1, max:1 };
    const remain = Math.max(0, salvo.missileAt - now);
    return { remain, total: SALVO.missile.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  /* TxF: the laser's tile is lit while it fires and shows the heat; an
     overheat is its cooldown. The teleport has two charges, the pulse one. */
  if(kind === 'laser'){
    if(now < txf.hotUntil) return { remain: txf.hotUntil - now, total: TXF.laser.coolMs, have: 0, max: 1 };
    if(txf.laserOn) return { live:true, txt: Math.round(txf.heat * 100) + '%', remain:0, total:1, have:1, max:1 };
    return { remain: 0, total: 1, have: 1, max: 1 };
  }
  if(kind === 'tele'){
    const have = teleHave(now), q = txf.teleQ;
    return { remain: q.length ? Math.max(0, Math.min(...q) - now) : 0, total: TXF.tele.cdMs, have, max: TXF.tele.charges };
  }
  if(kind === 'pulse'){
    const remain = Math.max(0, txf.pulseAt - now);
    return { remain, total: TXF.pulse.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  /* 信标: the hook's two charges (lit while he swings), the bomb, and the
     beacon - lit with the seconds it has left while it is out, the 5s between recalls, the cooldown after it goes */
  if(kind === 'bhook'){
    if(bcSwinging() && !bc.swing.recall) return { live:true, txt: String(Math.max(0, Math.ceil(BEACON.hook.swingMs / 1000 - bc.swing.t))), remain:0, total:1, have:1, max:1 };
    const free = cdFree(), have = free ? BEACON.hook.charges : bcHave(bc.hookQ, BEACON.hook.charges, now), q = bc.hookQ;
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: BEACON.hook.cdMs, have, max: BEACON.hook.charges };
  }
  if(kind === 'bstun'){ const free = cdFree(), have = free ? 1 : bcHave(bc.stunQ, 1, now), q = bc.stunQ;
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: BEACON.stun.cdMs, have, max: 1 }; }
  if(kind === 'beacon'){
    const r = bcMine(), R = BEACON.beacon.recalls;
    if(!r){ const wait = cdFree() ? 0 : Math.max(0, (bc.plantAt || 0) - now);   // the cooldown after the last beacon went
      return wait > 0 ? { remain: wait, total: BEACON.beacon.cdMs, have:0, max:R } : { remain:0, total:1, have:R, max:R }; }   // the count: recalls left in this beacon
    const left = Math.max(0, R - (bc.uses || 0)), remain = cdFree() ? 0 : Math.max(0, bc.recallAt - now);
    if(remain > 0) return { remain, total: BEACON.beacon.gapMs, have:left, max:R };
    const life = Math.max(0, Math.ceil((BEACON.beacon.lifeMs - (now - (bc.plantedAt || now))) / 1000));   // seconds it has left
    return { live:true, txt: life + 's', remain:0, total:1, have:left, max:R };
  }
  /* 曼巴: the boots lit while the next jump is boosted, the canisters, and the
     loaded kind of dart */
  if(kind === 'mboost'){
    if(mb.armed) return { live:true, txt:'↑', remain:0, total:1, have:1, max:1 };
    const S = MAMBA.boost, free = cdFree(), have = free ? S.charges : mbHave(mb.boostQ, S.charges), q = mb.boostQ;
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: S.cdMs, have, max: S.charges };
  }
  if(kind === 'msmoke'){ const S = MAMBA.smoke, free = cdFree(), have = free ? S.charges : mbHave(mb.smokeQ, S.charges), q = mb.smokeQ;
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: S.cdMs, have, max: S.charges }; }
  if(kind === 'sting'){ const have = mbDarts(mb.kind), q = mb.darts[mb.kind];
    return { remain: !cdFree() && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: MAMBA.sting.cdMs, have, max: MAMBA.sting.darts }; }
  /* 深蓝: the shield lit with what is left of it, the gears (lit while he
     charges), the rage lit while it runs */
  if(kind === 'sshield'){
    if(sva.sh > 0) return { live:true, txt: String(Math.ceil(sva.sh)), remain:0, total:1, have:1, max:1 };
    const remain = cdFree() ? 0 : Math.max(0, sva.shAt - now); return { remain, total: SINEVA.shield.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  if(kind === 'swall'){ const S = SINEVA.wall, free = cdFree(), have = free ? S.charges : svHave(), q = sva.wallQ;
    if(sva.ch) return { live:true, txt: Math.max(0, (sva.ch.until - now) / 1000).toFixed(1), remain:0, total:1, have, max: S.charges };
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: S.cdMs, have, max: S.charges }; }
  if(kind === 'srage'){
    if(now < sva.rageUntil) return { live:true, remain: sva.rageUntil - now, total: SINEVA.rage.ms, have:1, max:1 };
    const remain = cdFree() ? 0 : Math.max(0, sva.rageAt - now); return { remain, total: SINEVA.rage.cdMs, have: remain > 0 ? 0 : 1, max: 1 };
  }
  /* 信标: the canisters, the seconds unseen (then the cooldown), the bursts */
  if(kind === 'gsmoke' || kind === 'gspikes'){ const S = kind === 'gsmoke' ? GHOST.smoke : GHOST.spike, q = kind === 'gsmoke' ? gh.smokeQ : gh.spikeQ, free = cdFree(), have = free ? S.charges : mbHave(q, S.charges);
    return { remain: !free && q.length ? Math.max(0, Math.min(...q) - now) : 0, total: S.cdMs, have, max: S.charges }; }
  if(kind === 'gcloak'){
    if(ghCloaked()) return { live:true, remain: gh.cloakUntil - now, total: GHOST.cloak.ms, have:1, max:1 };
    const remain = cdFree() ? 0 : Math.max(0, gh.cloakAt - now);
    return { remain, total: GHOST.cloak.cdMs, have: remain > 0 ? 0 : 1, max:1 };
  }
  /* 典狱长: the collar, Enhance and the searchlight; the last two lit with the seconds they have left */
  if(kind === 'wcollar'){ const remain = cdFree() ? 0 : Math.max(0, wd.collarAt - now); return { remain, total: WARDEN.collar.cdMs, have: remain > 0 ? 0 : 1, max:1 }; }
  if(kind === 'wrage'){
    if(now < wd.rageUntil) return { live:true, remain: wd.rageUntil - now, total: WARDEN.rage.ms, have:1, max:1 };
    const remain = cdFree() ? 0 : Math.max(0, wd.rageAt - now); return { remain, total: WARDEN.rage.cdMs, have: remain > 0 ? 0 : 1, max:1 };
  }
  if(kind === 'wlight'){
    if(wd.lightOn) return { live:true, remain: Math.max(0, wd.lightUntil - now), total: WARDEN.light.ms, have:1, max:1 };
    const remain = cdFree() ? 0 : Math.max(0, wd.lightAt - now); return { remain, total: WARDEN.light.cdMs, have: remain > 0 ? 0 : 1, max:1 };
  }
  if(kind === 'gflare' || kind === 'gemp' || kind === 'gtank') return gnTile(kind, now);   // 加尼耶 (garnier.js)
  /* Camehra's camera bot: lit with REC while it flies, otherwise ready (no cooldown) */
  if(kind === 'cambot') return cam.mode === 'bot' ? { live:true, txt:'REC', remain:0, total:1, have:1, max:1 } : { remain:0, total:1, have:1, max:1 };
  if(kind === 'camplace') return cam.mode === 'fixed' ? { live:true, txt:'CAM ' + (camList.indexOf(cam.fixed) + 1), remain:0, total:1, have:1, max:1 } : { remain:0, total:1, have:CAMP.max - camList.length, max:CAMP.max };
  if(kind === 'camtele'){ const remain = Math.max(0, camv.readyAt - now); return (camv.shown || camv.zoomOn) ? { live:true, txt: camv.shown ? 'TP' : CAMV.zoom + 'x', remain:0, total:1, have:1, max:1 } : { remain, total:CAMV.cdMs, have: remain > 0 ? 0 : 1, max:1 }; }
  if(kind === 'focus'){
    if(now < focusUntil) return { live:true, remain: focusUntil - now, total:FOCUS.ms, have:1, max:1 };
    const remain = Math.max(0, focusReadyAt - now);
    return { remain, total:FOCUS.cdMs, have:remain > 0 ? 0 : 1, max:1 };
  }
  if(kind === 'zone'){
    // while it runs the tile counts the 25s DOWN, lit; then the cooldown
    if(now < zoneUntil) return { live:true, remain: zoneUntil - now, total:ZONE.ms, have:1, max:1 };
    const remain = Math.max(0, zoneReadyAt - now);
    return { remain, total:ZONE.cdMs, have:remain > 0 ? 0 : 1, max:1 };
  }
  const slot = kind === 'xbow' ? XBOW : kind === 'grenade' ? GRENADE : kind === 'incen' ? INCEN : kind === 'aircharge' ? AIRCHG : SMOKE, w = WEAPONS[slot];
  const q = abilityRecharge[slot] || [];
  return { remain: q.length ? Math.max(0, q[0] - now) : 0, total:w.cooldownMs,
           have: abilityCharges[slot] | 0, max:w.charges };
}
function updateCooldowns(){
  flaskHud();                                    // the potion tile beside them
  plateHud();                                    // and the armor plates' (F)
  medHud();                                      // and the med kit's (T)
  const now = performance.now();
  abilityTick();
  for(const t of cdCache()){
    if(!t.kind) continue;                          // hidden tile (configureTiles)
    const st = cdState(t.kind, now), L = t.last;
    const live = !!st.live;
    const cool = !live && st.have <= 0, regen = !live && !cool && st.remain > 0;
    if(L.live !== live){ t.box.classList.toggle('live', live); L.live = live; }
    if(L.cool !== cool){ t.box.classList.toggle('cool', cool); L.cool = cool; }
    if(L.regen !== regen){ t.box.classList.toggle('regen', regen); L.regen = regen; }
    if(live){
      const secs = st.txt !== undefined ? st.txt : String(Math.ceil(st.remain / 1000));
      if(L.secs !== secs){ t.time.textContent = secs; L.secs = secs; }
    } else if(cool){
      /* A 1.2s roll counted in whole seconds reads "2" for most of its life
         and never shows 1 for long, which looks broken. Short cooldowns get
         a decimal; a 30s ability does not need one. */
      const secs = st.total < 3000 ? (Math.ceil(st.remain / 100) / 10).toFixed(1)
                                   : String(Math.ceil(st.remain / 1000));
      if(L.secs !== secs){ t.time.textContent = st.remain > 0 ? secs : ''; L.secs = secs; }
      // the dark wedge covers what is LEFT, so it drains anticlockwise to nothing
      const deg = Math.round(360 * Math.min(1, st.remain / st.total));
      if(L.deg !== deg){
        t.sweep.style.background =
          'conic-gradient(rgba(0,0,0,.78) ' + deg + 'deg, rgba(0,0,0,.1) 0)';
        L.deg = deg;
      }
    } else if(regen){
      const pct = Math.round(100 * (1 - st.remain / st.total));
      if(L.pct !== pct){ t.bar.style.width = pct + '%'; L.pct = pct; }
    }
    if(t.n && L.have !== st.have){ t.n.textContent = st.have; L.have = st.have; }
  }
}

/* The hit marker now says WHERE you hit: red and bigger for a head, white
   for the torso, small and blue for a limb, with the word underneath. Without
   this the zones only existed in the damage numbers, which you cannot read
   mid-fight. */
let hmT, hzT;
function hitmark(zone){
  const h=document.getElementById('hitmarker'), z=document.getElementById('hitzone');
  // SETTINGS.hitZone off = the old plain white marker, no colour and no word
  if(!SETTINGS.hitZone) zone = null;
  const kind = zone==='head' ? 'head' : (zone==='arms'||zone==='legs') ? 'limb'
             : zone==='torso' ? 'torso' : '';
  h.className = kind;
  h.style.opacity=1; clearTimeout(hmT); hmT=setTimeout(()=>h.style.opacity=0, kind==='head'?150:90);
  if(z){
    if(zone){ z.textContent = zone.toUpperCase(); z.className = kind; z.style.opacity=1;
              clearTimeout(hzT); hzT=setTimeout(()=>z.style.opacity=0, 500); }
    else { z.style.opacity=0; }
  }
}
let dmgT; function dmgFlash(){ const d=document.getElementById('dmg'); d.style.opacity=1; clearTimeout(dmgT); dmgT=setTimeout(()=>d.style.opacity=0,120); }
/* Kill feed: each entry lives briefly, fades out, then removes itself so the
   feed never stays cluttered. */
const FEED_LIFE_MS = 4500, FEED_FADE_MS = 600;
function addFeed(d){
  const host = document.getElementById('feed'); if(!host) return;
  const el = document.createElement('div');
  el.innerHTML = `<b>${esc(d.by)}</b> ${d.head?'<span class="hs">⚡</span>':'✖'} ${esc(d.victim)}`;
  host.prepend(el);                                   // newest first
  while(host.children.length > 5) host.lastChild.remove();
  el._fadeT = setTimeout(()=>{
    el.classList.add('fade');
    el._killT = setTimeout(()=>el.remove(), FEED_FADE_MS);
  }, FEED_LIFE_MS);
}
function clearFeed(){
  const host = document.getElementById('feed'); if(!host) return;
  [...host.children].forEach(el=>{ clearTimeout(el._fadeT); clearTimeout(el._killT); });
  host.innerHTML='';
}
/* Rounds won is all the board shows. A kill IS a round win here, so printing
   both was the same number twice over. Kills still break ties in the order. */
/* Passive detection readout. Three states: listening, something heard (and
   for how much longer), or recharging. Multiplayer only — there is nothing to
   hear in target practice. */
function updateDetectHUD(){
  const el = document.getElementById('detect');
  if(!el) return;
  const now = performance.now();
  /* Silvars: the same readout for Linked Sight, on the range too */
  if(gameState === 'playing' && myAgent === 'silvars'){
    const on = (silv.linkUntil || 0) > now, cool = !on && (silv.linkReadyAt || 0) > now;
    el.style.display = 'block';
    el.className = on ? 'active' : cool ? 'cooling' : 'ready';
    document.getElementById('detectTxt').textContent =
        on   ? 'LINKED ' + Math.ceil((silv.linkUntil - now) / 1000) + 's'
      : cool ? 'LINK ' + Math.ceil((silv.linkReadyAt - now) / 1000) + 's'
      :        'LINK READY';
    return;
  }
  if(gameMode !== 'mp' || gameState !== 'playing' || !agent().hearing){ el.style.display='none'; return; }
  const active = detectUntil > now, cooling = !active && detectReady > now;
  el.style.display = 'block';
  el.className = active ? 'active' : cooling ? 'cooling' : 'ready';
  document.getElementById('detectTxt').textContent =
      active  ? 'CONTACT ' + Math.ceil((detectUntil-now)/1000) + 's'
    : cooling ? 'DETECT ' + Math.ceil((detectReady-now)/1000) + 's'
    :           'DETECT READY';
}
/* The reticle follows the weapon: a ring for the shotgun's cone, a cross for
   anything that shoots a point. Driven from updateHUD so it changes the
   instant you switch. */
/* The ring belongs to a weapon that HAS a cone. Switch spread off in the
   practice range and the shotgun is pinpoint, so there is none to draw —
   and sizing a zero cone just pinned the ring to its lower bound, a ~6px
   circle that reads as a broken reticle rather than as "this gun has no
   spread". It falls back to the ordinary cross, which is what every other
   pinpoint weapon already shows. `sizeReticle` owns the class for that
   reason; `updateCrosshair` only forces a re-test after a weapon change. */
function updateCrosshair(){ ringOn = null; sizeReticle(); }
/* The shotgun ring has to BE the cone, not a guess at it.

   It was a flat 34px, which is only honest at one FOV and one window
   height: spread is an ANGLE, so how wide it lands on screen scales with
   the window and shrinks as the FOV narrows. 34px was tuned while ADS at
   768p and is right nowhere else — hip-firing at 768p it understates the
   cone by 17%, at 1080p by 41%, at 1440p by 56%. You aim with a ring that
   says the pellets are tighter than they are, and the ones that land
   outside it read as the gun missing.

   Same projection the shots use: half-angle over tan(fov/2), against half
   the viewport. `camera.fov` is read live, so ADS and the sprint widening
   are both already in it, and the cone blends with `ads` exactly as
   `shoot()` blends it — including the /0.85, so the ring tightens when the
   accuracy does rather than a moment later. Drawn at the spread's half
   width: the pellet pattern is a SQUARE (each axis is nudged
   independently), and this is the circle inside it, which holds about 79%
   of them. The circle round the outside would be 41% wider and mostly
   empty. */
let ringPx = -1, gapPx = -1, ringOn = null;
/* Half the cone, in screen pixels: the same projection the shots use, so
   whatever is drawn is the angle actually being fired. `camera.fov` is read
   live, which folds in ADS and the sprint widening for free. */
function conePx(cone){
  return (innerHeight / 2) * (cone / 2) / Math.tan(camera.fov * Math.PI / 360);
}
function sizeReticle(){
  const el = document.getElementById('crosshair'); if(!el) return;
  const w = curW();
  const cone = currentCone(w, Math.min(1, ads / 0.85));
  /* A pellet gun gets a ring: eight pellets land ANYWHERE in the cone, so a
     point of aim would be a lie. Everything else fires one round down the
     middle, so it keeps a cross and the cone becomes the gap around it.
     With spread switched off on the range there is no cone to draw at all,
     and sizing a zero one just pinned the ring to its floor — a ~6px circle
     that reads as a broken reticle rather than "this gun has no spread". */
  const ring = !!w.pellets && cone > 0;
  if(ring !== ringOn){ el.classList.toggle('spread', ring); ringOn = ring; }

  if(ring){
    // a real but tight cone is still a ring; below this it stops reading as one
    const px = Math.max(14, Math.round(conePx(cone) * 2));
    if(px === ringPx) return;                   // runs every frame; don't thrash layout
    ringPx = px; el.style.setProperty('--ring', px + 'px');
    return;
  }
  /* The gap from the centre to each arm IS the cone radius, with a 3px floor
     so the arms never close into a solid plus and swallow the dot. Nothing is
     exaggerated: a planted pistol sits at the floor, a hip-fired sniper opens
     to ~14px, and scoping it shuts again. */
  const px = Math.round(3 + conePx(cone));
  if(px === gapPx) return;
  gapPx = px; el.style.setProperty('--gap', px + 'px');
}
let toastT;
/* 绿洲镇's collapse (stage 3) on the plans: the rubble's cells are never drawn (the heap is ground), and once it has fallen nothing that stood in the hole is */
function planCz(b){
  if (b.cz === 2) return true;
  const C = typeof CZ !== 'undefined' && CZ.on && currentMap.mission && currentMap.mission.collapse;
  return !!C && collapseIn(C, b.x, boxY(b) + b.h, b.z);
}
function toast(msg){
  const el=document.getElementById('toast'); if(!el) return;
  el.textContent=msg; el.style.opacity=1;
  clearTimeout(toastT); toastT=setTimeout(()=>el.style.opacity=0, 1400);
}
/* In a mission room the board is by TEAM: teammates side by side, your
   team's rows marked, a T1/T2 tag on each. */
function updateBoard(pl){
  pl = pl.filter(q => q.team !== 'boss' && q.team !== 'haavk');  // TxF and the Haavk soldiers ride in the roster (mission.js)
  const team = typeof roomMode !== 'undefined' && roomMode === 'mission';
  const tw = t => Math.max(0, ...pl.filter(q => q.team === t).map(q => q.wins || 0));
  document.getElementById('rows').innerHTML=[...pl]
  .sort((a,b)=> team && a.team !== b.team ? (tw(b.team) - tw(a.team)) || String(a.team).localeCompare(String(b.team), undefined, { numeric: true })
                                          : (b.wins||0)-(a.wins||0) || b.kills-a.kills).map(p=>
  `<div class="row ${p.id===myId?'me':''}${team && p.team && p.team === myTeam && p.id !== myId ? ' mate' : ''}"><span>` +
  (team && p.team ? `<i class="tm">${esc(String(p.team).toUpperCase())}</i>` : '') + `${esc(p.name)}</span>` +
  `<span class="k">${p.wins||0}</span></div>`).join('');
  renderRoomCount(pl.length);
}
/* How busy YOUR room is, against the cap the server enforces — the server
   runs many rooms now, so this is never the whole player base. Multiplayer
   only: the practice range's "players" are local targets. */
function renderRoomCount(n){
  const rc = document.getElementById('roomCount');
  if(!rc) return;
  const show = gameMode === 'mp';
  rc.textContent = show ? (myRoom ? myRoom + ' · ' : '') + n + '/' + roomMax : '';
  rc.classList.toggle('full', show && n >= roomMax);
}
function updateRoomHUD(){ renderRoomCount(others.size + 1); }

/* The round/match banner. Everything it shows comes from the server's match
   block, so every client agrees on the score and the countdown. */
let matchState = null;
function updateMatchUI(m, players){
  matchState = m;
  const el = document.getElementById('banner');
  if(!m || gameMode !== 'mp'){ el.style.display='none'; return; }
  const nameOf = id => { const p = players.find(p=>p.id===id); return p ? p.name : 'nobody'; };
  const secs = Math.ceil(m.endsIn/1000);
  let big='', sub='', cls='';
  if(typeof roomMode !== 'undefined' && roomMode === 'mission' && typeof runBanner === 'function'){
    const r = runBanner(m, secs);                              // one scored run, not rounds (mission.js)
    el.className = r.cls || ''; el.style.display = (r.big || r.sub) ? 'block' : 'none';
    document.getElementById('bannerBig').textContent = r.big; document.getElementById('bannerSub').textContent = r.sub;
    return;
  }
  if(m.phase === 'waiting'){
    big = 'WAITING FOR AN OPPONENT';
    sub = 'first to ' + (m.winsNeeded || winsNeeded) + ' rounds wins';
  } else if(m.phase === 'paused'){
    big = 'OPPONENT DISCONNECTED';
    sub = 'SCORES HELD · MATCH RESUMES IF THEY RETURN IN ' + secs + 's';
  } else if(m.phase === 'live'){
    big = ''; sub = 'ROUND ' + m.round;
  } else if(m.phase === 'intermission'){
    const won = m.roundWinner === myId;
    big = m.roundWinner ? (won ? 'ROUND WON' : 'ROUND LOST') : 'DRAW';
    cls = m.roundWinner ? (won ? 'win' : 'lose') : '';
    sub = m.roundWinner && !won ? nameOf(m.roundWinner).toUpperCase() + ' TAKES IT · NEXT IN ' + secs
                                : 'NEXT ROUND IN ' + secs;
  } else {                                   // over
    const won = m.matchWinner === myId;
    big = won ? 'YOU WIN THE MATCH' : nameOf(m.matchWinner).toUpperCase() + ' WINS THE MATCH';
    cls = won ? 'win' : 'lose';
    sub = 'RESTARTING IN ' + secs;
  }
  el.className = cls;
  el.style.display = 'block';
  document.getElementById('bannerBig').textContent = big;
  document.getElementById('bannerSub').textContent = sub;
}
function esc(s){ return (s||'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }

/* ================= AUDIO =================
   All SFX are synthesized with Web Audio (no asset files). The reload
   call-out uses the browser's speech synthesis so the character speaks. */
/* ---- Sound ----
   Everything is synthesised in the browser; there are no audio files. The
   first version was single beeps — one oscillator or one noise burst per
   event — which is why it read as a toy. Real impulsive sounds are layered:
   a gunshot is a crack (a few milliseconds of high noise), a body (band-
   passed noise that carries the weapon's size), a thump (a sine dropping in
   pitch, the part you feel) and a tail (low noise decaying over a fraction of
   a second, which is the room answering). Each weapon is those four layers
   with different weights, so a pistol snaps and a sniper booms rather than
   all of them being the same hiss at different lengths.

   Sounds can be PLACED. Pass `at` ({x,z}) and the sound is attenuated and
   muffled by distance and panned to the side it is on, relative to where you
   stand and face. That is what makes other players audible at all: their
   shots used to draw a tracer and play nothing, and their footsteps did not
   exist. Without `at` a sound is yours and plays dead centre.

   One shared noise buffer is read from random offsets instead of building a
   fresh buffer per sound — a rifle fires every 95ms and each shot is four
   layers. Everything runs through a compressor, so several loud things at
   once squash rather than clip. */
const Sfx = (()=>{
  let ctx=null, master=null, noiseBuf=null;
  const MASTER = 2.4;                      // makeup before the compressor, see build()
  /* Envelopes fall to this fraction of their level by the end of `dur`,
     then cut. Decaying all the way to silence exponentially spends most of
     the duration inaudible — a 0.28s tail was over in 0.1 — so the stated
     length would be a third of what you hear. */
  const FLOOR = 0.03;
  function build(c){
    ctx = c;
    const comp = c.createDynamicsCompressor();
    /* Gain staging, measured rather than guessed. Rendered offline, the first
       cut of these peaked at 0.13 of full scale for a rifle — quieter than
       the beeps it replaced — because filtered noise loses most of its level
       and a -14dB threshold then sat on what was left. So: push everything up
       before the compressor, and let it catch only the genuinely loud stack. */
    comp.threshold.value = -7; comp.knee.value = 6; comp.ratio.value = 8;
    comp.attack.value = 0.001; comp.release.value = 0.15;
    master = c.createGain(); master.gain.value = MASTER;
    // the worst stack measured (sniper, shotgun, three rifles and a hit at one
    // instant) overshot to 1.04 through the compressor's attack, and scaling down did not cure it...
    // ...so a tanh shaper sits last as a ceiling. A compressor only leans on
    // peaks; this cannot emit more than 1.0 whatever arrives.
    const post = c.createWaveShaper();
    const curve = new Float32Array(2049);
    for(let i=0;i<curve.length;i++) curve[i] = Math.tanh((i/1024 - 1) * 3);   // input spans -3..3
    post.curve = curve; post.oversample = '2x';
    const pre = c.createGain(); pre.gain.value = 1/3;                        // map +-3 onto the curve
    master.connect(comp).connect(pre).connect(post).connect(c.destination);
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for(let i=0;i<d.length;i++) d[i] = Math.random()*2 - 1;
    plant = null; ambient = null;            // they belonged to the context this one replaces
  }
  /* The plant's own noise: the one sound here that never stops, so it is
     built once and only its LEVEL is moved.
     A transformer hums at twice the mains frequency, because the core is
     squeezed once on each half of the wave: 100Hz for a 50Hz grid, with
     its harmonics, and a second 100Hz a fraction off so the two beat slowly
     the way two real units side by side do. A turbine is a low roar with a
     thin whine riding it, and the shaft itself at 50 turns a second.
     The fundamentals are below what a laptop speaker can make, so most of
     what carries on one is the 200 to 400Hz partials and the whine. */
  let plant = null, laserNodes = null, spinNodes = null;
  /* THE AMBIENCE (2026-11-23, the Saltline list): wind over the site
     outdoors - band-passed noise whose pitch and level drift on two slow
     LFOs so it gusts - and room tone indoors, a low muffled air with a
     faint 120Hz of fittings. Built once, only the levels move. */
  let ambient = null;
  function ambBuild(){
    const c = ensure(), wind = c.createGain(), room = c.createGain();
    wind.gain.value = 0; room.gain.value = 0; wind.connect(master); room.connect(master);
    const n = c.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.7;
    const gust = c.createGain(); gust.gain.value = 1;
    const l1 = c.createOscillator(), l1g = c.createGain(); l1.frequency.value = 0.07; l1g.gain.value = 220; l1.connect(l1g).connect(bp.frequency);
    const l2 = c.createOscillator(), l2g = c.createGain(); l2.frequency.value = 0.11; l2g.gain.value = 0.45; l2.connect(l2g).connect(gust.gain);
    n.connect(bp).connect(gust).connect(wind);
    const n2 = c.createBufferSource(); n2.buffer = noiseBuf; n2.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 230;
    n2.connect(lp).connect(room);
    const hum = c.createOscillator(), hg = c.createGain(); hum.frequency.value = 120; hg.gain.value = 0.12; hum.connect(hg).connect(room);
    n.start(); n2.start(0, 0.7); l1.start(); l2.start(); hum.start();
    ambient = { wind, room };
  }
  function plantBuild(){
    const c = ensure(), tx = c.createGain(), tb = c.createGain();
    tx.gain.value = 0; tb.gain.value = 0; tx.connect(master); tb.connect(master);
    [[100,1],[200,0.5],[300,0.26],[400,0.1],[100.6,0.5]].forEach(([f,a])=>{
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = a*0.3; o.connect(g).connect(tx); o.start(); });
    const n = c.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 170;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1250; bp.Q.value = 9;
    const gw = c.createGain(); gw.gain.value = 0.10;
    n.connect(lp).connect(tb); n.connect(bp).connect(gw).connect(tb); n.start();
    const so = c.createOscillator(), sg = c.createGain();
    so.frequency.value = 50; sg.gain.value = 0.35; so.connect(sg).connect(tb); so.start();
    plant = { tx, tb };
  }
  const ensure = ()=>{ if(!ctx) build(new (window.AudioContext||window.webkitAudioContext)()); return ctx; };

  /* Where a sound enters the graph. Null means too faint to bother. */
  /* `ref` is how far a sound carries: the distance at which it is half as
     loud. A footstep is 11m; a gunshot is 30, because at 11 a rifle 40m off
     measured 0.02 of full scale — inaudible, in a game whose passive lets you
     hear a shot from exactly that far. */
  function bus(at, ref){
    const c = ensure();
    if(!at) return master;
    ref = ref || 11;
    const dx = at.x - me.x, dz = at.z - me.z, d = Math.hypot(dx, dz);
    const vol = 1 / (1 + Math.pow(d / ref, 1.7));
    if(vol < 0.012) return null;
    const g = c.createGain(); g.gain.value = vol;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = Math.max(650, 18000 / (1 + d / (ref * 0.75)));   // distance eats the highs first
    lp.connect(g);
    if(c.createStereoPanner){
      const pan = c.createStereoPanner();
      // right is (cos yaw, -sin yaw); fully to one side is softened so it never hard-pans
      pan.pan.value = d < 0.6 ? 0 : Math.max(-1, Math.min(1, (dx*Math.cos(me.yaw) - dz*Math.sin(me.yaw)) / d)) * 0.8;
      g.connect(pan).connect(master);
    } else g.connect(master);
    return lp;
  }
  /* A burst of filtered noise with a fast attack and an exponential decay. */
  function nz(dest, type, freq, dur, vol, q, sweepTo, delay){
    if(!dest) return;
    const c = ctx, t = c.currentTime + (delay || 0);
    const src = c.createBufferSource(); src.buffer = noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if(q) f.Q.value = q;
    if(sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(vol * FLOOR, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.025);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.2, dur + 0.08);
  }
  /* An oscillator sliding from f0 to f1, same envelope. */
  function osc(dest, type, f0, f1, dur, vol, delay){
    if(!dest) return;
    const c = ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if(f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(vol * FLOOR, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.025);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  /* crack: [highpass Hz, seconds, level]   body: [bandpass Hz, seconds, level]
     thump: [start Hz, seconds, level]      tail: [lowpass Hz, seconds, level] */
  const GUN = {
    RIFLE:      { crack:[2200,0.018,0.50], body:[700,0.09,0.55],  thump:[160,0.07,0.50], tail:[1100,0.28,0.16] },
    SNIPER:     { crack:[1600,0.025,0.70], body:[420,0.22,0.80],  thump:[110,0.16,0.90], tail:[800,0.90,0.30] },
    SHOTGUN:    { crack:[1400,0.030,0.60], body:[320,0.20,0.90],  thump:[95,0.15,0.85],  tail:[700,0.60,0.26] },
    PISTOL:     { crack:[2600,0.014,0.55], body:[900,0.07,0.45],  thump:[200,0.055,0.40], tail:[1300,0.22,0.12] },
    'PISTOL X': { crack:[2300,0.015,0.60], body:[760,0.085,0.55], thump:[170,0.065,0.50], tail:[1200,0.26,0.14] },
    S12K:       { crack:[1650,0.026,0.62], body:[380,0.16,0.88],  thump:[105,0.12,0.80], tail:[760,0.48,0.24] },   // the pump's boom, sharper and shorter
    'VEX-9':    { crack:[3400,0.008,0.16], body:[520,0.05,0.34],  thump:[140,0.045,0.34], tail:[900,0.10,0.05] },  // suppressed: a soft cough, little crack, short tail
  };
  function gunshot(p, dest){
    const v = 0.96 + Math.random()*0.08;          // no two shots identical, or auto fire drones
    nz(dest, 'highpass', p.crack[0]*v, p.crack[1], p.crack[2]);
    nz(dest, 'bandpass', p.body[0]*v,  p.body[1],  p.body[2], 0.8);
    osc(dest, 'sine',    p.thump[0]*v, p.thump[0]*0.35, p.thump[1], p.thump[2]);
    nz(dest, 'lowpass',  p.tail[0],    p.tail[1],  p.tail[2]);
  }
  const safe = fn => (...a)=>{ try{ ensure(); return fn(...a); }catch(e){} };

  return {
    resume(){ try{ const c=ensure(); if(c.state==='suspended') c.resume(); }catch(e){} },
    /* A gun's report, or an ability's launch. `at` places someone else's. */
    shoot: safe((w, at)=>{
      const dest = bus(at, 30); if(!dest) return;
      if(w.kind === 'xbow'){                       // string snap, then the bolt leaving
        osc(dest, 'sawtooth', 240, 85, 0.16, 0.30); nz(dest, 'highpass', 2600, 0.03, 0.30);
        nz(dest, 'bandpass', 900, 0.22, 0.16, 1.2, 2400);
      } else if(w.kind === 'smoke'){               // a hollow launcher thump
        osc(dest, 'sine', 130, 55, 0.18, 0.55); nz(dest, 'lowpass', 900, 0.20, 0.35);
      } else if(w.kind === 'aircharge'){           // Blast's Air Charge: a compressed thump and the air tearing away
        osc(dest, 'sine', 150, 48, 0.22, 0.75); nz(dest, 'bandpass', 520, 0.30, 0.55, 0.7, 2600);
        nz(dest, 'highpass', 3600, 0.05, 0.22); osc(dest, 'triangle', 820, 1500, 0.20, 0.07, 0.03);
      } else if(w.kind === 'grenade' || w.kind === 'incen'){   // the pin, then the throw
        osc(dest, 'triangle', 2400, 1800, 0.03, 0.18); nz(dest, 'bandpass', 700, 0.22, 0.22, 0.8, 1500);
      } else gunshot(GUN[w.name] || GUN.RIFLE, dest);
    }),
    magOut: safe(()=>{ nz(master,'highpass',3000,0.022,0.28); osc(master,'triangle',1700,800,0.035,0.10); }),
    magIn:  safe(()=>{ nz(master,'bandpass',1300,0.045,0.34,1.5); osc(master,'sine',240,150,0.07,0.22); }),
    bolt:   safe(()=>{ nz(master,'highpass',2400,0.02,0.26); osc(master,'triangle',900,500,0.04,0.10);
                       nz(master,'bandpass',1500,0.035,0.26,2); osc(master,'triangle',700,420,0.05,0.10,0.07); }),
    empty:  safe(()=>{ nz(master,'highpass',3200,0.012,0.22); osc(master,'square',150,110,0.025,0.05); }),
    /* Landing a hit: a dry tick on the body, a brighter two-note ring on the head. */
    hit: safe((zone)=>{
      // has to cut through your own gunfire, so it sits well above its natural level
      if(zone === 'head'){ osc(master,'sine',2100,2100,0.10,0.34); osc(master,'sine',3150,3150,0.08,0.18);
                           nz(master,'highpass',4000,0.012,0.24); }
      else { osc(master,'sine',1350,950,0.04,0.32); nz(master,'highpass',3000,0.010,0.22); }
    }),
    /* Being hit: low and dull, so it can never be mistaken for landing one. */
    hurt: safe(()=>{ osc(master,'sine',150,70,0.13,0.42); nz(master,'lowpass',700,0.09,0.30); }),
    kill: safe(()=>{ osc(master,'sine',660,660,0.09,0.10); osc(master,'sine',990,990,0.14,0.10,0.08); }),
    step: safe((left, at, ref)=>{ const dest = bus(at, ref); if(!dest) return;
      nz(dest,'lowpass', left ? 520 : 460, 0.07, at ? 0.46 : 0.30); osc(dest,'sine', left ? 95 : 86, 60, 0.05, at ? 0.22 : 0.14); }),
    land: safe(()=>{ nz(master,'lowpass',420,0.13,0.26); osc(master,'sine',85,45,0.12,0.22); }),
    roll: safe(()=>{ nz(master,'bandpass',420,0.30,0.22,0.9,1500); }),
    dash: safe(()=>{ nz(master,'bandpass',900,0.22,0.30,0.9,3200); osc(master,'sine',180,90,0.12,0.18); }),
    /* Blast's zone coming on: a rising swell and a heartbeat thump. */
    zone: safe(()=>{ osc(master,'sawtooth',110,330,0.45,0.10); osc(master,'sine',60,48,0.30,0.40,0.05);
                     nz(master,'highpass',2600,0.35,0.10); }),
    /* A grenade: the biggest sound in the game, and it carries. */
    boom: safe((at)=>{ const dest = bus(at, 40); if(!dest) return;
      nz(dest,'highpass',1800,0.04,0.80); osc(dest,'sine',95,28,0.55,1.10);
      nz(dest,'lowpass',520,0.45,0.95); nz(dest,'lowpass',260,1.40,0.40); }),
    swap: safe(()=>{ nz(master,'bandpass',2100,0.03,0.16,1.4); osc(master,'triangle',520,420,0.03,0.05); }),
    /* Blast's Air Charge: its burst is a deep whump with a rush of air
       outward (no crack: nothing explodes), heard from where it went off;
       riding it is the rush past your ears; a fire going out is a hiss. */
    airBurst: safe((at)=>{ const dest = at ? bus(at, 30) : master; if(!dest) return;
      osc(dest,'sine',110,34,0.42,0.95); nz(dest,'lowpass',700,0.38,0.75,0,180);
      nz(dest,'bandpass',1400,0.55,0.42,0.6,320); nz(dest,'highpass',2800,0.08,0.18); }),
    airLaunch: safe(()=>{ nz(master,'bandpass',700,0.75,0.42,0.5,2400); osc(master,'sine',70,140,0.5,0.22); }),
    /* thrown into a wall by an Air Charge: a body slam and a high ring in the ears */
    airShock: safe(()=>{ nz(master,'lowpass',260,0.25,0.55); osc(master,'sine',95,40,0.22,0.5); osc(master,'sine',3200,3150,0.95,0.06); }),
    airFly: safe((at)=>{ const dest = bus(at, 18); if(!dest) return; nz(dest,'bandpass',1800,0.35,0.16,2.2,700); }),
    /* 加尼耶 (garnier.js): the flare going up and its scan; the mine set and its
       pulse; the 战车 put down, running, its guns, a ram; the tablet up and down */
    flareUp: safe((at)=>{ const dest = bus(at, 26); if(!dest) return; nz(dest,'lowpass',420,0.10,0.6); nz(dest,'bandpass',900,0.8,0.32,1.2,3200); osc(dest,'sine',500,1500,0.7,0.05); }),
    flarePing: safe((at)=>{ const dest = bus(at, 26); if(!dest) return; osc(dest,'sine',1180,1180,0.22,0.15); osc(dest,'sine',1770,1760,0.30,0.08,0.09); }),
    empSet: safe(()=>{ nz(master,'highpass',2600,0.04,0.35); nz(master,'lowpass',320,0.09,0.45); osc(master,'square',620,620,0.05,0.04,0.12); osc(master,'square',930,930,0.07,0.04,0.21); }),
    empBoom: safe((at)=>{ const dest = bus(at, 34); if(!dest) return; nz(dest,'highpass',3000,0.10,0.8); osc(dest,'sawtooth',1700,60,0.42,0.28); osc(dest,'sine',95,34,0.55,0.75); nz(dest,'bandpass',5200,0.65,0.18,3,1200); }),
    tankOut: safe((at)=>{ const dest = bus(at, 22); if(!dest) return; nz(dest,'lowpass',240,0.18,0.9); osc(dest,'sine',70,38,0.25,0.6); osc(dest,'sawtooth',55,120,0.7,0.12,0.12); nz(dest,'bandpass',1400,0.25,0.18,2,2400); }),
    tankRun: safe((at, k)=>{ const dest = bus(at, 12); if(!dest) return; osc(dest,'sawtooth',52 + 46 * k,50 + 46 * k,0.17,0.045 + 0.06 * k); osc(dest,'triangle',210 + 260 * k,205 + 260 * k,0.17,0.012 + 0.02 * k); if(k > 0.08) nz(dest,'bandpass',900 + 500 * Math.random(),0.05,0.10 * k,2); }),
    tankMg: safe((at)=>{ const dest = bus(at, 34); if(!dest) return; nz(dest,'highpass',1500,0.05,0.65); nz(dest,'lowpass',700,0.10,0.5); osc(dest,'sine',150,60,0.08,0.4); }),
    tankGl: safe((at)=>{ const dest = bus(at, 30); if(!dest) return; nz(dest,'lowpass',420,0.14,0.8); osc(dest,'sine',160,55,0.16,0.6); osc(dest,'triangle',900,700,0.06,0.10,0.10); }),
    ram: safe((at)=>{ const dest = bus(at, 20); if(!dest) return; nz(dest,'lowpass',300,0.16,0.9); osc(dest,'sine',85,40,0.18,0.6); nz(dest,'highpass',2600,0.05,0.25); }),
    tablet: safe((on)=>{ osc(master,'sine',on ? 520 : 780,on ? 780 : 520,0.09,0.10); osc(master,'sine',on ? 1040 : 520,on ? 1040 : 520,0.07,0.07,0.09); }),
    /* 信标 (beacon.js): the wrist launcher's thunk and the line paying out; the
       hook biting (steel on steel, or a body); the reel winding; the stun bomb's
       flashbang crack, heard from where it went off; the ring in a dazed man's
       ears; the beacon set down, called back to, and picked up. */
    hookFire: safe((at)=>{ const dest = at ? bus(at, 22) : master; if(!dest) return;
      nz(dest,'lowpass',380,0.09,0.55); osc(dest,'sine',140,60,0.1,0.35); nz(dest,'bandpass',2400,0.32,0.22,1.6,900); }),
    hookHit: safe((at, body)=>{ const dest = at ? bus(at, 20) : master; if(!dest) return;
      if(body){ nz(dest,'lowpass',300,0.14,0.6); osc(dest,'sine',90,50,0.12,0.4); }
      else { nz(dest,'highpass',3200,0.05,0.5); osc(dest,'triangle',1900,1700,0.18,0.12); osc(dest,'triangle',2650,2500,0.12,0.06); } }),
    reel: safe(()=>{ nz(master,'bandpass',1500,0.12,0.12,5,1100); osc(master,'square',260,300,0.08,0.025); }),
    stunBang: safe((at)=>{ const dest = at ? bus(at, 45) : master; if(!dest) return;
      nz(dest,'highpass',2200,0.06,1.0); nz(dest,'bandpass',900,0.22,0.8,0.8); osc(dest,'sine',120,40,0.3,0.7); nz(dest,'lowpass',500,0.9,0.35); }),
    ring: safe((ms)=>{ const d = (ms || 2500) / 1000; osc(master,'sine',3400,3300,d,0.09); osc(master,'sine',3460,3380,d * 0.8,0.05); nz(master,'lowpass',220,0.5,0.4); }),
    beaconPlant: safe(()=>{ nz(master,'lowpass',260,0.12,0.5); osc(master,'sine',880,880,0.08,0.14,0.08); osc(master,'sine',1320,1320,0.12,0.12,0.18); }),
    beaconRecall: safe((at)=>{ const dest = at ? bus(at, 30) : master; if(!dest) return;
      osc(dest,'sine',1600,300,0.35,0.18); osc(dest,'triangle',300,1200,0.3,0.08,0.12); nz(dest,'bandpass',1800,0.35,0.18,1.0,500); }),
    /* 曼巴 (2026-12-22): the dart gun's puff of gas, the needle, a dart of
       healing, the darts swapped over, gloves on a wall, the boots */
    sting: safe((at)=>{ const dest = at ? bus(at, 26) : master; if(!dest) return;
      nz(dest,'bandpass',1500,0.12,0.7,0.9,500); nz(dest,'highpass',4200,0.05,0.25); osc(dest,'sine',220,70,0.09,0.4); }),
    inject: safe(()=>{ nz(master,'highpass',3600,0.03,0.3); nz(master,'bandpass',2600,0.28,0.16,2.5,900); osc(master,'sine',130,85,0.12,0.3); }),
    dartHeal: safe(()=>{ osc(master,'sine',520,780,0.18,0.10); osc(master,'sine',780,1040,0.22,0.08,0.12); }),
    dartSwap: safe(()=>{ nz(master,'highpass',3000,0.03,0.3); osc(master,'triangle',1500,1300,0.05,0.10); nz(master,'highpass',2400,0.03,0.25); osc(master,'triangle',1900,1800,0.06,0.08,0.09); }),
    cling: safe(()=>{ nz(master,'lowpass',420,0.09,0.6); nz(master,'bandpass',1300,0.12,0.14,1.5,600); }),
    boostArm: safe(()=>{ osc(master,'sawtooth',160,420,0.22,0.05); nz(master,'bandpass',1800,0.2,0.10,2,3200); }),
    boots: safe((at)=>{ const dest = at ? bus(at, 24) : master; if(!dest) return;
      nz(dest,'lowpass',700,0.4,0.7,0,180); nz(dest,'bandpass',2200,0.25,0.25,0.8,700); osc(dest,'sine',110,45,0.22,0.5); }),
    /* 深蓝 (2026-12-25): his fist on the chest button, the shield coming up,
       hit and breaking; the gear thrown, setting, hit and broken; the shield
       swung up for the charge; the roar; a blow through the air and landing */
    svPunch: safe((at)=>{ const dest = at ? bus(at, 14) : master; if(!dest) return;
      nz(dest,'bandpass',900,0.16,0.12,1,1600); nz(dest,'lowpass',420,0.12,0.8,0,140,0.26); osc(dest,'sine',120,52,0.16,0.5,0.26); nz(dest,'highpass',2600,0.03,0.25,0,0,0.28); }),
    svShieldUp: safe((at)=>{ const dest = at ? bus(at, 16) : master; if(!dest) return;
      osc(dest,'sine',180,720,0.34,0.16); osc(dest,'triangle',360,1440,0.30,0.06,0.03); nz(dest,'bandpass',2400,0.35,0.10,2,5200); }),
    svShieldHit: safe(()=>{ osc(master,'sine',980,520,0.10,0.14); nz(master,'bandpass',3200,0.07,0.16,2.5,1800); }),
    svShieldBreak: safe((at)=>{ const dest = at ? bus(at, 20) : master; if(!dest) return;
      nz(dest,'highpass',2600,0.28,0.4,0,5600); osc(dest,'sine',760,110,0.30,0.22); osc(dest,'triangle',1900,700,0.16,0.08,0.03); }),
    svThrow: safe((at)=>{ const dest = at ? bus(at, 14) : master; if(!dest) return;
      nz(dest,'bandpass',700,0.20,0.3,0.8,1500); nz(dest,'highpass',2400,0.03,0.2,0,0,0.05); }),
    svWallSet: safe((at)=>{ const dest = bus(at, 34); if(!dest) return;
      nz(dest,'bandpass',1700,0.18,0.35,1.2,700); osc(dest,'sawtooth',150,330,0.24,0.07); nz(dest,'lowpass',520,0.32,0.95,0,110,0.24); osc(dest,'sine',95,38,0.34,0.7,0.24); osc(dest,'triangle',640,560,0.20,0.10,0.26); }),
    svWallHit: safe((at)=>{ const dest = bus(at, 26); if(!dest) return;
      osc(dest,'triangle',760,610,0.12,0.18); osc(dest,'sine',1530,1310,0.08,0.08); nz(dest,'bandpass',2600,0.05,0.4,1.4); }),
    svWallBreak: safe((at)=>{ const dest = at ? bus(at, 36) : master; if(!dest) return;
      nz(dest,'lowpass',900,0.45,1.0,0,120); osc(dest,'triangle',420,170,0.38,0.28); nz(dest,'bandpass',2100,0.30,0.4,1.2,700,0.05); osc(dest,'sine',80,34,0.4,0.5); }),
    svChargeUp: safe((at)=>{ const dest = at ? bus(at, 26) : master; if(!dest) return;
      nz(dest,'bandpass',1500,0.12,0.4,1.4,700); osc(dest,'triangle',330,260,0.14,0.2,0.08); nz(dest,'lowpass',500,0.30,0.6,0,140,0.10); }),
    svGuard: safe((at)=>{ const dest = at ? bus(at, 26) : master; if(!dest) return;
      osc(dest,'triangle',900,700,0.14,0.22); nz(dest,'bandpass',2900,0.06,0.4,1.4); osc(dest,'sine',210,120,0.10,0.3); }),
    svRoar: safe((at)=>{ const dest = at ? bus(at, 40) : master; if(!dest) return;
      osc(dest,'sawtooth',96,150,0.30,0.20); osc(dest,'sawtooth',150,70,0.75,0.22,0.26); osc(dest,'sawtooth',154,73,0.75,0.16,0.26); nz(dest,'bandpass',620,0.95,0.7,1.6,340); nz(dest,'bandpass',1300,0.8,0.22,2.2,800,0.12); }),
    svSwing: safe((at)=>{ const dest = at ? bus(at, 14) : master; if(!dest) return; nz(dest,'bandpass',520,0.20,0.42,0.9,1500); }),
    svBlowHit: safe((at)=>{ const dest = at ? bus(at, 24) : master; if(!dest) return;
      nz(dest,'lowpass',620,0.16,1.0,0,130); osc(dest,'sine',150,46,0.20,0.8); nz(dest,'highpass',1900,0.04,0.35); }),
    svBashHit: safe((at)=>{ const dest = at ? bus(at, 40) : master; if(!dest) return;   // 深蓝's shield into someone: a slam, the plate ringing, a low boom
      nz(dest,'highpass',1700,0.05,0.8); nz(dest,'lowpass',900,0.30,1.4,0,90); osc(dest,'sine',130,30,0.42,1.0); osc(dest,'triangle',540,300,0.34,0.30,0.01); osc(dest,'triangle',1240,980,0.22,0.12,0.01); nz(dest,'lowpass',260,0.5,0.6,0,70,0.06); }),
    /* 信标 (2026-12-25): the burst of gas and steel, spikes going in, one
       pulled, all of them out, and the world going thin and coming back */
    spikeFire: safe((at)=>{ const dest = at ? bus(at, 26) : master; if(!dest) return;
      nz(dest,'highpass',2600,0.05,0.7); nz(dest,'bandpass',1300,0.16,0.7,1.1,420); osc(dest,'sine',190,60,0.11,0.45); osc(dest,'triangle',3100,1700,0.14,0.07,0.02); }),
    spiked: safe(()=>{ nz(master,'highpass',2400,0.04,0.5); osc(master,'triangle',2300,900,0.10,0.16); osc(master,'sine',150,62,0.20,0.45,0.02); }),
    pluck: safe(()=>{ nz(master,'bandpass',900,0.18,0.22,1.6,1700); osc(master,'triangle',420,560,0.14,0.06); }),
    spikeOut: safe(()=>{ for(const d of [0, 0.07, 0.13]) osc(master,'triangle',2700 - d * 3000,1900,0.09,0.09,d); nz(master,'lowpass',500,0.12,0.25); }),
    cloakIn: safe(()=>{ nz(master,'bandpass',2600,0.45,0.18,1.4,320); osc(master,'sine',620,140,0.42,0.12); }),
    cloakOut: safe(()=>{ nz(master,'bandpass',380,0.28,0.16,1.4,2400); osc(master,'sine',160,520,0.26,0.10); }),
    /* 典狱长 (2026-12-25): the collar thrown and biting, the shock, Enhance, the
       searchlight's breaker and its hum dying, the geiger ticks of being in it */
    collarThrow: safe(()=>{ nz(master,'bandpass',1500,0.16,0.35,1.2,700); osc(master,'triangle',1500,1250,0.12,0.10); osc(master,'triangle',2300,2100,0.08,0.05,0.03); }),
    collarHit: safe((at, body)=>{ const dest = at ? bus(at, 24) : master; if(!dest) return;
      nz(dest,'highpass',3000,0.05,0.5); osc(dest,'triangle',1700,1500,0.16,0.14);
      if(body){ osc(dest,'square',1250,1180,0.05,0.10,0.05); for(let i=0;i<5;i++) osc(dest,'square',3200 - Math.random()*1800,700,0.028,0.10,0.06 + i*0.055); osc(dest,'sawtooth',110,95,0.45,0.16,0.05); } }),
    shocked: safe(()=>{ osc(master,'sawtooth',100,92,0.7,0.14); for(let i=0;i<8;i++) osc(master,'square',3200 - Math.random()*1800,700,0.028,0.09,i*0.08); }),
    enhance: safe((at)=>{ const dest = at ? bus(at, 24) : master; if(!dest) return;
      osc(dest,'sine',70,120,0.35,0.6); nz(dest,'lowpass',500,0.4,0.4,0,1600); osc(dest,'sine',62,48,0.16,0.7,0.34); osc(dest,'sine',62,48,0.18,0.55,0.56); }),
    lampOn: safe((at)=>{ const dest = at ? bus(at, 30) : master; if(!dest) return;
      nz(dest,'lowpass',900,0.05,0.7); osc(dest,'square',58,60,0.10,0.14); osc(dest,'sawtooth',60,240,0.55,0.07,0.04); osc(dest,'sine',120,480,0.6,0.12,0.04); }),
    lampOff: safe(()=>{ nz(master,'lowpass',800,0.05,0.6); osc(master,'sine',420,60,0.5,0.14); osc(master,'sawtooth',200,45,0.4,0.05); }),
    geiger: safe(()=>{ for(let i=0;i<14;i++) osc(master,'square',2600,1400,0.007,0.14,Math.random()*0.7); nz(master,'bandpass',900,0.5,0.10,1.5,500); }),
    beaconPick: safe(()=>{ osc(master,'sine',1320,880,0.12,0.12); nz(master,'bandpass',2000,0.05,0.12,2); }),
    douse: safe((at)=>{ const dest = bus(at, 16); if(!dest) return; nz(dest,'highpass',2200,0.7,0.30,0,5200); nz(dest,'lowpass',400,0.3,0.18); }),
    /* A pool catching, and a cloud bursting — heard from where they land. */
    ignite: safe((at)=>{ const dest = bus(at, 16); if(!dest) return;
      nz(dest,'lowpass',500,0.55,0.34,0,1400); osc(dest,'sine',90,60,0.25,0.22); }),
    /* Silvars: the sensor's ping, which everyone near it hears; a robot's
       warning before it acts (the drone's lock, the dog drawing a bead);
       the dog's bite. */
    /* Salvo: a shell falling (a long falling whistle), and the missile leaving */
    whistle: safe((at)=>{ const dest = bus(at, 70); if(!dest) return;
      osc(dest, 'sine', 1900, 520, 1.8, 0.16); osc(dest, 'sine', 1940, 540, 1.8, 0.06); }),
    launch: safe(()=>{ nz(master, 'bandpass', 600, 0.45, 0.32, 0.7, 2600); osc(master, 'sawtooth', 90, 240, 0.4, 0.12); }),
    /* TxF: the teleport's rising zip, the pulse's deep wave, the DETECTED
       ping the pulse's targets hear, the overheat, the jet pack lighting,
       and the laser's hum (held: only its level moves). */
    teleport: safe((at)=>{ const dest = at ? bus(at, 30) : master; if(!dest) return;
      osc(dest,'sine',240,1900,0.32,0.20); osc(dest,'triangle',1500,200,0.42,0.09,0.06); nz(dest,'bandpass',2600,0.3,0.16,1.2,700); }),
    pulse: safe((at)=>{ const dest = at ? bus(at, 140) : master; if(!dest) return;
      osc(dest,'sine',70,32,1.3,0.55); osc(dest,'sine',960,240,0.9,0.10); nz(dest,'lowpass',320,1.1,0.42); }),
    ping: safe(()=>{ osc(master,'sine',1320,1320,0.16,0.24); osc(master,'sine',1980,1980,0.22,0.18,0.13); osc(master,'sine',1320,1320,0.16,0.2,0.3); }),
    overheat: safe(()=>{ nz(master,'highpass',2600,0.7,0.24); osc(master,'square',420,130,0.45,0.07); }),
    /* TxF's own weapons: the minigun's buzz-saw report, its motor whine
       (held: only the level moves), the missile leaving, and the 100m blast. */
    minigun: safe((at)=>{ const dest = bus(at, 40); if(!dest) return;
      gunshot({ crack:[2600,0.012,0.42], body:[560,0.05,0.45], thump:[140,0.045,0.42], tail:[900,0.12,0.10] }, dest); }),
    mgSpin: safe((level)=>{
      let S = spinNodes;
      if(!S){ if(!(level > 0.003)) return;
        const c = ctx, g = c.createGain(); g.gain.value = 0; g.connect(master);
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 60;
        const lp = c.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = 1.2;
        o.connect(lp).connect(g); o.start(); S = spinNodes = { g, o, c };
      }
      if(S.c !== ctx){ spinNodes = null; return; }
      const t = ctx.currentTime;
      S.g.gain.setTargetAtTime(Math.max(0, level) * 0.05, t, 0.05);
      S.o.frequency.setTargetAtTime(60 + level * 260, t, 0.08);
    }),
    /* INFERNO's roar of fire, the arc blades' crackling swish, and their burst */
    inferno: safe((at)=>{ const dest = at ? bus(at, 50) : master; if(!dest) return;
      nz(dest,'lowpass',700,0.5,0.6,0.7,240); nz(dest,'bandpass',1800,0.25,0.3,1.0,600); osc(dest,'sawtooth',90,40,0.4,0.18); }),
    arcSlash: safe((at)=>{ const dest = at ? bus(at, 16) : master; if(!dest) return;
      nz(dest,'highpass',3200,0.16,0.28,1.0,900); osc(dest,'sawtooth',900,240,0.14,0.07); osc(dest,'square',2400,1800,0.05,0.04,0.03); }),
    arcBurst: safe((at)=>{ const dest = at ? bus(at, 40) : master; if(!dest) return;
      nz(dest,'highpass',2400,0.35,0.5); osc(dest,'sawtooth',180,60,0.5,0.22); nz(dest,'bandpass',900,0.4,0.35,0.8,3000); }),
    txfLaunch: safe((at)=>{ const dest = at ? bus(at, 60) : master; if(!dest) return;
      nz(dest,'bandpass',700,0.6,0.42,0.7,2800); osc(dest,'sawtooth',70,220,0.5,0.14); osc(dest,'sine',1400,500,0.7,0.06); }),
    bigBoom: safe((at)=>{ const dest = at ? bus(at, 260) : master; if(!dest) return;
      osc(dest,'sine',48,22,2.4,0.9); nz(dest,'lowpass',420,2.6,0.75); nz(dest,'lowpass',160,3.8,0.55);
      nz(dest,'highpass',1600,0.12,0.5); osc(dest,'sine',95,40,1.2,0.5,0.05); }),
    thrust: safe(()=>{ nz(master,'lowpass',900,0.5,0.4,0.8,240); osc(master,'sawtooth',70,140,0.35,0.08); }),
    laserHum: safe((level)=>{
      let L = laserNodes;
      if(!L){ if(!(level > 0.003)) return;
        const c = ctx, g = c.createGain(); g.gain.value = 0; g.connect(master);
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; lp.connect(g);
        const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 112; o1.connect(lp);
        const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 225; o2.connect(lp);
        const n = c.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = 2.5;
        const ng = c.createGain(); ng.gain.value = 0.3; n.connect(bp).connect(ng).connect(g);
        o1.start(); o2.start(); n.start(); L = laserNodes = { g, o1, c };
      }
      if(L.c !== ctx){ laserNodes = null; return; }
      const t = ctx.currentTime;
      L.g.gain.setTargetAtTime(Math.max(0, level) * 0.10, t, 0.03);
      L.o1.frequency.setTargetAtTime(112 + level * 18, t, 0.1);
    }),
    /* the lockdown (mission.js): a shutter slamming, one rise-and-fall of
       the siren, and the missile alarm's double pip */
    slam: safe((at)=>{ const dest = bus(at, 30); if(!dest) return;
      nz(dest,'lowpass',260,0.9,0.9); osc(dest,'sine',70,32,0.7,0.6); nz(dest,'bandpass',1900,0.18,0.35,3); osc(dest,'triangle',420,380,0.5,0.12,0.04); }),
    siren: safe((at)=>{ const dest = bus(at, 40); if(!dest) return;
      osc(dest,'sawtooth',520,980,0.6,0.07); osc(dest,'sawtooth',980,520,0.6,0.07,0.6); osc(dest,'sine',1040,1960,0.6,0.04); osc(dest,'sine',1960,1040,0.6,0.04,0.6); }),
    alarm: safe(()=>{ osc(master,'square',1320,1320,0.09,0.09); osc(master,'square',990,990,0.09,0.09,0.12); }),
    beep: safe((at)=>{ const dest = bus(at, 14); if(!dest) return;
      osc(dest,'square',1760,1760,0.07,0.16); osc(dest,'square',2350,2350,0.07,0.14,0.1); }),
    lock: safe((at)=>{ const dest = bus(at, 16); if(!dest) return;
      osc(dest,'sawtooth',520,1480,0.55,0.12); osc(dest,'sine',880,1760,0.5,0.10,0.05); }),
    bite: safe((at)=>{ const dest = bus(at, 12); if(!dest) return;
      nz(dest,'bandpass',1600,0.05,0.5,1.4); osc(dest,'square',190,90,0.09,0.28); nz(dest,'lowpass',500,0.12,0.4); }),
    hiss: safe((at)=>{ const dest = bus(at, 16); if(!dest) return;
      nz(dest,'highpass',1700,0.75,0.20); osc(dest,'sine',120,70,0.12,0.25); }),
    /* How loud the plant is from where you stand, 0..1 for each of its two
       voices. Nothing is built until there is something to hear, so a map
       with no plant costs nothing. The levels glide: this is called a few
       times a second, and a hum that steps is a hum you notice. */
    plant: safe((tx, turbine)=>{
      if(!plant){ if(!(tx > 0.003 || turbine > 0.003)) return; plantBuild(); }
      const t = ctx.currentTime;
      plant.tx.gain.setTargetAtTime(Math.max(0, tx) * 0.05, t, 0.3);
      plant.tb.gain.setTargetAtTime(Math.max(0, turbine) * 0.055, t, 0.3);
    }),
    /* How much of the site's air you hear, 0..1 out and in (ambience below). */
    amb: safe((outside, inside)=>{
      if(!ambient){ if(!(outside > 0.003 || inside > 0.003)) return; ambBuild(); }
      const t = ctx.currentTime;
      ambient.wind.gain.setTargetAtTime(Math.max(0, outside) * 0.032, t, 0.8);
      ambient.room.gain.setTargetAtTime(Math.max(0, inside) * 0.024, t, 0.8);
    }),
    /* A distant one-off: gulls, small birds, a clank of steel, a steam vent. */
    ambOne: safe((kind, v)=>{
      if(!master) return;
      if(kind === 'gull'){ osc(master,'sine',1550,980,0.32,v); osc(master,'sine',1400,900,0.28,v*0.8,0.42); osc(master,'triangle',1500,1000,0.3,v*0.3,0.42); }
      else if(kind === 'birds'){ for(let i=0;i<4;i++) osc(master,'sine',3000+i*180,4100,0.06,v*0.7,i*0.13); }
      else if(kind === 'clank'){ nz(master,'bandpass',2300,0.05,v,5); osc(master,'triangle',640,615,0.9,v*0.45); osc(master,'triangle',1380,1340,0.6,v*0.2); }
      else if(kind === 'hiss'){ nz(master,'highpass',3100,0.7,v*0.6,0,2600); }
    }),
    /* For tests only: swap in another context (an OfflineAudioContext, say)
       so a sound can be rendered and measured instead of merely not throwing. */
    _use(c){ build(c); },
  };
})();

/* ---- The plant, heard from where you stand ----
   A map's transformers and turbines are found in its own data (a box with
   mat 'transformer', a prop of kind 'turbine'), so a map with neither is
   silent without being told to be. Each adds by distance; a turbine is
   measured to the nearest point of its 15m length, not to its middle, or
   walking along one would make it fade and swell.
   It listens from the CAMERA, so someone watching a match after being
   eliminated hears the hall the player they are following is standing in.
   Called every frame and does its work about eight times a second. */
let humAcc = 0, humMap = null, humTx = [], humTb = [], humOn = false;
function stationHum(dt){
  humAcc += dt; if(humAcc < 0.12) return; humAcc = 0;
  if(humMap !== currentMap){ humMap = currentMap;
    humTx = ((currentMap && currentMap.boxes) || []).filter(b => b.mat === 'transformer');
    humTb = ((currentMap && currentMap.props) || []).filter(p => p.kind === 'turbine'); }
  let tx = 0, tb = 0;
  if(gameState === 'playing' && !paused){
    const px = camera.position.x, pz = camera.position.z;
    for(const b of humTx) tx += 1 / (1 + Math.pow(Math.hypot(px - b.x, pz - b.z) / 9, 2));
    for(const p of humTb) tb += 1 / (1 + Math.pow(Math.hypot(Math.max(0, Math.abs(px - p.x) - 7.5), pz - p.z) / 15, 2));
  }
  /* Nothing to play and nothing playing: do not touch the audio at all. At
     the menu this would otherwise open an AudioContext before the first
     click, which the browser refuses and complains about. */
  const want = tx > 0.003 || tb > 0.003;
  if(!want && !humOn) return;
  humOn = want;
  Sfx.plant(Math.min(1, tx), Math.min(1, tb));
}
/* A hidden tab stops running the loop above, and a hum that was playing
   would simply carry on at whatever level it had. */
document.addEventListener('visibilitychange', ()=>{ if(document.hidden && humOn){ humOn = false; Sfx.plant(0, 0); }
                                                    if(document.hidden && ambOn){ ambOn = false; Sfx.amb(0, 0); } });

/* ---- The site's air (2026-11-23, the Saltline list) ----
   Wind when you are under the sky, room tone under a roof, eased between
   them; now and then something far off - gulls and small birds outside,
   a clank of steel or a vent letting go anywhere. "Under a roof" is
   anything raised and wide over you (a slab, a deck, a roof) or a roof
   rect. A map with no sky is all room. */
let ambAcc = 0, ambOut = 0, ambOn = false, ambNext = 8;
function ambience(dt){
  ambAcc += dt; ambNext -= dt; if(ambAcc < 0.25) return; const step = ambAcc; ambAcc = 0;
  const live = gameState === 'playing' && !paused && currentMap;
  if(!live){ if(ambOn){ ambOn = false; Sfx.amb(0, 0); } return; }
  const px = camera.position.x, py = camera.position.y, pz = camera.position.z;
  let under = !currentMap.sky;
  if(!under) for(const r of mapRoofRects(currentMap)) if(px > r.minx && px < r.maxx && pz > r.minz && pz < r.maxz && py < r.y){ under = true; break; }
  if(!under) for(const b of currentMap.boxes){
    if(boxY(b) > py && b.w > 2 && b.d > 2 && Math.abs(px - b.x) < b.w / 2 && Math.abs(pz - b.z) < b.d / 2){ under = true; break; } }
  ambOut += ((under ? 0 : 1) - ambOut) * Math.min(1, step * 1.5);
  ambOn = true; Sfx.amb(ambOut, 1 - ambOut);
  if(ambNext <= 0){
    ambNext = 7 + Math.random() * 11;
    const r = Math.random();
    if(ambOut > 0.5) Sfx.ambOne(r < 0.35 ? 'gull' : r < 0.6 ? 'birds' : r < 0.82 ? 'clank' : 'hiss', 0.05);
    else Sfx.ambOne(r < 0.6 ? 'clank' : 'hiss', 0.035);
  }
}

/* Character voice line — speaks "Reloading!" on reload. */
const Voice = (()=>{
  let pick=null;
  function voice(){
    if(pick!==null) return pick;
    const vs = speechSynthesis.getVoices();
    if(!vs.length) return null;
    // prefer a deeper English male voice for the operator
    pick = vs.find(v=>/en(-|_)?(US|GB)?/i.test(v.lang) && /david|male|daniel|george|mark/i.test(v.name))
        || vs.find(v=>/^en/i.test(v.lang)) || vs[0];
    return pick;
  }
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = ()=>{ pick=null; voice(); };
  return { say(text, {rate=1.05, pitch=0.75, volume=0.9}={}){
    try{ if(!window.speechSynthesis) return;
      speechSynthesis.cancel();
      const u=new SpeechSynthesisUtterance(text);
      const v=voice(); if(v) u.voice=v;
      u.rate=rate; u.pitch=pitch; u.volume=volume;
      speechSynthesis.speak(u);
    }catch(e){}
  } };
})();

/* ---- Armory (Tab) ----
   In target practice this is a rack: click anything, equip it. In multiplayer
   it is the SHOP — you hold one bought gun at a time plus the free abilities,
   and it only opens its till between rounds. Prices and money come from the
   server; clicking sends a 'buy' and the server decides. ---- */
let armoryOpen=false;
function renderArmory(){
  const shop = (gameMode === 'mp');
  const station = typeof shopOnly === 'function' && shopOnly();   // a mission room with weapon stations: bought at one, live or not
  const canBuy = shop && matchState && (station ? matchState.phase !== 'over' : matchState.phase !== 'live');
  // nobody to fight yet: the range is a sandbox, take anything
  const sandbox = shop && matchState && matchState.phase === 'waiting';
  const stale = shop && !econOnline;      // server is older than the economy
  const head = document.querySelector('#armory h2');
  if(head) head.textContent = !shop ? 'ARMORY'
    : stale ? 'ARMORY — shop unavailable'
    : station ? `WEAPON STATION — $${myMoney}`
    : sandbox ? 'ARMORY — FREE RANGE'
    : `ARMORY — $${myMoney}` + (canBuy ? '' : '  (shop shut during a round)');

  const hint = document.querySelector('#armory .armHint');
  if(hint) hint.textContent = !shop
    ? `Click a gun to take it — you carry ${MAX_MAIN} primaries and ${MAX_SIDE} sidearm · Tab to close`
    : stale ? 'This server is running an older build with no economy — restart it · Tab to close'
    : sandbox ? 'No opponent yet — try anything, free. Scroll or 1-9 to switch · Tab to close'
    : canBuy ? `Click to buy — ${MAX_MAIN} primaries and ${MAX_SIDE} sidearm` + (station ? ' · kill Haavk and TxF for cash' : '') + ' · Tab to close'
             : 'Shop opens between rounds · Tab to close';

  /* Guns only, in every mode (2026-12-04, Jack: "for duel mode the only
     weapon that should appear in the buy weapon section should be primary
     and side arm", then "for target practice follow the duel mode format",
     no limit there, and the mission's weapon stations). Abilities and the
     blade stay on their keys. */
  document.getElementById('armGrid').innerHTML = WEAPONS.map((w,i)=>{
    if(w.ability && !agentHas(i)) return '';      // another agent's kit
    if(!MAIN_SLOTS.includes(i) && !SIDE_SLOTS.includes(i)) return '';
    const free  = w.ability || w.melee;
    const price = free ? 0 : (shopPrices[i] || 0);
    const isMain = MAIN_SLOTS.includes(i), isSide = SIDE_SLOTS.includes(i);
    const held = shop ? myGuns : practiceGuns;   // the range keeps its own three (weapons.js)
    const owned = free || held.includes(i);
    const afford = sandbox || myMoney >= price;
    // at the cap, buying drops the OLDEST of that kind — say which
    const sameKind = held.filter(g => MAIN_SLOTS.includes(g) === isMain);
    const cap = isMain ? MAX_MAIN : MAX_SIDE;
    const heldInSlot = (!owned && sameKind.length >= cap) ? (!shop && sameKind.includes(currentWeapon) ? currentWeapon : sameKind[0]) : null;
    // where it sits in your list, which is what the number keys select
    const invPos = inventory().indexOf(i);
    /* Guns get STAT BARS, normalised against the other guns, the way a
       loadout screen compares them; abilities and the blade are not on that
       scale and get spec lines instead. */
    const line = (k, v) => `<div class="wl"><span>${k}</span><b>${v}</b></div>`;
    const stats = w.ability
      ? line('DAMAGE', w.headDmg ? (w.headDmg+' HEAD / '+w.bodyDmg+' BODY') : (w.dmg ? String(w.dmg) : 'NONE'))
        + line('CHARGES', w.charges) + line('RECHARGE', Math.round(w.cooldownMs/1000)+'s')
      : w.melee
      ? line('COMBO', w.combo.join(' / ')) + line('REACH', w.reach+'m')
      : gunBars(w);
    let tag;
    if(!shop)      tag = i===currentWeapon ? '<b style="color:var(--ac-soft)">EQUIPPED</b>'
                     : owned ? '<b style="color:var(--ac-soft)">CARRIED</b>'
                     : '<b style="color:var(--ac-soft)">TAKE IT</b>' + (heldInSlot !== null ? `<br><span style="opacity:.55;font-size:10px">replaces ${WEAPONS[heldInSlot].name}</span>` : '');
    else if(free)  tag = i===currentWeapon ? '<b style="color:var(--ac-soft)">EQUIPPED</b>' : '<span style="opacity:.6">FREE</span>';
    else if(owned) tag = i===currentWeapon ? '<b style="color:var(--ac-soft)">EQUIPPED</b>' : '<b style="color:var(--ac-soft)">OWNED</b>';
    else if(!canBuy) tag = `<span style="opacity:.45">$${price}</span>`;
    else if(sandbox) tag = '<b style="color:var(--ac-soft)">TAKE IT</b>';
    else {
      const swaps = heldInSlot !== null && heldInSlot !== undefined;
      tag = `<b style="color:${afford?'#ffd15a':'#ff6a6a'}">$${price}</b>` +
            (swaps && afford ? `<br><span style="opacity:.55;font-size:10px">replaces ${WEAPONS[heldInSlot].name}</span>` : '');
    }
    // label the category so the two-gun rule is visible rather than guessed at
    const slotLbl = !shop ? '' : isMain ? ' · MAIN' : isSide ? ' · SIDE' : '';
    const dim = (shop && !owned && (!canBuy || !afford)) ? 'opacity:.45;' : '';
    const cat = w.ability ? 'ABILITY' : w.melee ? 'MELEE' : isMain ? 'PRIMARY' : isSide ? 'SIDEARM' : '';
    const key = w.ability || w.melee ? WEAPON_KEY[i] : (invPos >= 0 ? String(invPos+1) : '–');
    return `<div class="wcard ${i===currentWeapon?'equipped':''}" data-i="${i}" style="${dim}">
      <div class="wc-top"><span class="wkey">${key}</span><span class="wcat">${cat}</span></div>
      <div class="wname">${w.name}</div>
      <div class="wmode">${w.mode}${w.scope?' · SCOPE':''}${w.pellets?' · '+w.pellets+' PELLETS':''}${!w.ability && !w.melee ? ' · '+w.magMax+'/'+w.reserveMax : ''}</div>
      <div class="wstats">${stats}</div>
      <div class="wtag">${tag}</div>
    </div>`;
  }).join('') + flaskCard(shop, station, canBuy, sandbox) + armorCard(shop, canBuy, sandbox);

  [...document.querySelectorAll('.wcard')].forEach(el=> el.onclick=()=>{
    if(el.dataset.flask){ buyFlask(); return; }
    if(el.dataset.armor){ buyArmor(); return; }
    const i = +el.dataset.i, w = WEAPONS[i];
    const free = w.ability || w.melee;
    if(shop && !free && !myGuns.includes(i)){
      if(!canBuy || (!sandbox && myMoney < (shopPrices[i]||0))){ Sfx.empty(); return; }
      socket.emit('buy', { slot:i });     // server confirms with 'bought'
      return;
    }
    if(!shop && !free) practiceTake(i);   // the range: take it, swapping one of the same kind
    switchWeapon(i); toggleArmory(false);
  });
}
/* THE HEALTH POTION (Jack, 2026-12-04: "add a health potion that can be
   brought in the weapons machine"). Bought at a weapon station in a mission
   room (server.js FLASK owns it there); on the range the armory hands them
   out free, to try. Carry FLASK_C.max; B drinks one: +heal, not past full,
   one every gapMs, only while hurt. Keep in step with server.js FLASK. */
const FLASK_C = { price: 100, heal: 60, max: 2, gapMs: 1500 };
let flaskAt = 0;
function flaskOn(){ return gameMode !== 'mp' || (typeof shopOnly === 'function' && shopOnly()); }   // a duel room has no potions
function flaskCard(shop, station, canBuy, sandbox){
  if(!flaskOn()) return '';
  const full = myFlasks >= FLASK_C.max, afford = !shop || sandbox || myMoney >= FLASK_C.price, live = !shop || canBuy;
  const line = (k, v) => `<div class="wl"><span>${k}</span><b>${v}</b></div>`;
  const tag = full ? '<b style="color:var(--ac-soft)">FULL</b>'
            : !shop || sandbox ? '<b style="color:var(--ac-soft)">TAKE ONE</b>'
            : !live ? `<span style="opacity:.45">$${FLASK_C.price}</span>`
            : `<b style="color:${afford ? '#ffd15a' : '#ff6a6a'}">$${FLASK_C.price}</b>`;
  const dim = (full || !afford || !live) ? 'opacity:.55;' : '';
  return `<div class="wcard" data-flask="1" style="${dim}">
      <div class="wc-top"><span class="wkey">5</span><span class="wcat">MEDICAL</span></div>
      <div class="wname">HEALTH POTION</div>
      <div class="wmode">HOLD 5, PICK POTION · CARRY ${FLASK_C.max}</div>
      <div class="wstats">${line('HEALS', '+' + FLASK_C.heal)}${line('CARRYING', myFlasks + ' / ' + FLASK_C.max)}${line('BETWEEN DRINKS', (FLASK_C.gapMs / 1000) + 's')}</div>
      <div class="wtag">${tag}</div>
    </div>`;
}
/* ---- ARMOR (Jack, 2026-12-06) ----
   Plates of 25, $2 a point ($50), up to 4 carried, bought wherever guns are.
   F puts one on: 1 s, the gun down meanwhile. Worn armor stops at 100 and
   takes a hit's damage before health does (server.js ARMOR, soak). The range
   hands plates out free. Keep in step with server.js ARMOR. */
const ARMOR_C = { max: 100, step: 25, perPoint: 2, carry: 4, putMs: 1000 };
let myArmor = 0, myPlates = 0, plateUntil = 0, plateTimer = null;
function plating(){ return performance.now() < plateUntil; }
function armorOK(){ return myAgent !== 'txf'; }
function armorCard(shop, canBuy, sandbox){
  if(!armorOK()) return '';
  const price = ARMOR_C.step * ARMOR_C.perPoint;
  const full = myPlates >= ARMOR_C.carry, afford = !shop || sandbox || myMoney >= price, live = !shop || canBuy;
  const line = (k, v) => `<div class="wl"><span>${k}</span><b>${v}</b></div>`;
  const tag = full ? '<b style="color:var(--ac-soft)">FULL</b>'
            : !shop || sandbox ? '<b style="color:var(--ac-soft)">TAKE ONE</b>'
            : !live ? `<span style="opacity:.45">$${price}</span>`
            : `<b style="color:${afford ? '#ffd15a' : '#ff6a6a'}">$${price}</b>`;
  const dim = (full || !afford || !live) ? 'opacity:.55;' : '';
  return `<div class="wcard" data-armor="1" style="${dim}">
      <div class="wc-top"><span class="wkey">5</span><span class="wcat">ARMOR</span></div>
      <div class="wname">ARMOR PLATE</div>
      <div class="wmode">HOLD 5, PICK ARMOR · ${ARMOR_C.putMs / 1000}s · CARRY ${ARMOR_C.carry}</div>
      <div class="wstats">${line('ARMOR', '+' + ARMOR_C.step)}${line('CARRYING', myPlates + ' / ' + ARMOR_C.carry)}${line('WEARING', myArmor + ' / ' + ARMOR_C.max)}</div>
      <div class="wtag">${tag}</div>
    </div>`;
}
function buyArmor(){
  if(!armorOK() || myPlates >= ARMOR_C.carry){ Sfx.empty(); return; }
  if(gameMode === 'mp'){
    const sandbox = matchState && matchState.phase === 'waiting', station = typeof shopOnly === 'function' && shopOnly();
    const open = station ? (typeof shopHere !== 'function' || shopHere()) : (matchState && matchState.phase !== 'live');
    if(!open || (!sandbox && myMoney < ARMOR_C.step * ARMOR_C.perPoint)){ Sfx.empty(); return; }
    if(socket) socket.emit('buyArmor');                 // the server answers with 'armor'
    return;
  }
  myPlates++; Sfx.swap(); plateHud(); renderArmory();    // the range: free
}
/* F: one plate on, after 1 s */
function plateKey(){
  if(!armorOK() || gameState !== 'playing' || !me.alive || plating()) return;
  if(myPlates <= 0){ toast('NO ARMOR PLATES  ·  BUY THEM IN THE SHOP'); Sfx.empty(); return; }
  if(myArmor >= ARMOR_C.max){ toast('ARMOR FULL'); return; }
  plateUntil = performance.now() + ARMOR_C.putMs; aiming = false;
  toast('PUTTING ON ARMOR…'); Sfx.swap();
  if(gameMode === 'mp'){ if(socket) socket.emit('plate'); return; }   // the server puts it on, and says so
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => { if(!me.alive || myPlates <= 0) return;
    myPlates--; myArmor = Math.min(ARMOR_C.max, myArmor + ARMOR_C.step); armorOn(); }, ARMOR_C.putMs);
}
function armorOn(){ plateUntil = 0; updateHUD(); plateHud(); toast('ARMOR ' + myArmor); Sfx.swap(); if(armoryOpen) renderArmory(); }
/* the server's word: { a: worn, n: plates, money?, hit?, on?, bought? } */
function armorMsg(d){
  if(d.a != null) myArmor = d.a;
  if(d.n != null) myPlates = d.n;
  if(d.money != null) myMoney = d.money;
  if(d.on){ armorOn(); return; }
  if(d.bought) Sfx.swap();
  if(!myPlates && !myArmor) plateUntil = 0;
  updateHUD(); plateHud(); if(armoryOpen) renderArmory();
}
function armorReset(){ myArmor = 0; myPlates = 0; plateUntil = 0; clearTimeout(plateTimer); }
function armorHud(){
  const row = document.getElementById('arRow'); if(!row) return;
  row.style.display = myArmor > 0 ? '' : 'none'; if(!(myArmor > 0)) return;
  document.getElementById('arNum').textContent = Math.round(myArmor);
  document.getElementById('arFill').style.width = Math.min(100, myArmor / ARMOR_C.max * 100) + '%';
}
function plateHud(){
  const el = document.getElementById('cdPlate'); if(!el) return;
  const show = armorOK() && gameState === 'playing' && myPlates > 0;
  el.style.display = show ? '' : 'none'; if(!show) return;
  el.querySelector('.cdn').textContent = myPlates;
  el.classList.toggle('cool', plating());
}
function buyFlask(){
  if(myFlasks >= FLASK_C.max){ Sfx.empty(); return; }
  if(gameMode === 'mp'){
    const sandbox = matchState && matchState.phase === 'waiting';
    if(!shopOnly() || (typeof shopHere === 'function' && !shopHere()) || (!sandbox && myMoney < FLASK_C.price)){ Sfx.empty(); return; }
    if(socket) socket.emit('buyFlask');                 // the server answers with 'flasks'
    return;
  }
  myFlasks++; Sfx.swap(); flaskHud(); renderArmory();  // the range: free
}
function drinkFlask(){
  if(!flaskOn() || gameState !== 'playing' || !me.alive || myFlasks <= 0) return;
  const now = performance.now();
  if(me.hp >= maxHp()){ toast('ALREADY AT FULL HEALTH'); return; }
  if(now < flaskAt) return;
  flaskAt = now + FLASK_C.gapMs;
  if(gameMode === 'mp'){ if(socket) socket.emit('drink'); return; }   // the server heals, and says so
  const heal = Math.min(FLASK_C.heal, maxHp() - me.hp); me.hp += heal; myFlasks--;
  updateHUD(); flaskHud(); flaskFx(); toast('+' + heal + ' HEALTH  ·  POTION');
}
/* the tile beside V / G / X: how many you carry, dimmed while the next drink waits */
function flaskHud(){
  const el = document.getElementById('cdHeal'); if(!el) return;
  const show = flaskOn() && myFlasks > 0;
  el.style.display = show ? '' : 'none';
  if(!show) return;
  el.querySelector('.cdn').textContent = myFlasks;
  el.classList.toggle('cool', performance.now() < flaskAt);
}
/* The med kit's tile (T): lit with a + while it heals, a countdown while
   the 3s after a hit run, dim at full health. */
function medHud(){
  const el = document.getElementById('cdMed'); if(!el) return;
  const show = gameState === 'playing' && me.alive;
  el.style.display = show ? '' : 'none'; if(!show) return;
  const now = performance.now(), wait = Math.max(0, MEDKIT.waitMs - (now - medHurtAt)), full = me.hp >= maxHp();
  const live = medOn() && !full && wait <= 0, cool = medOn() && !full && wait > 0;
  el.classList.toggle('live', live); el.classList.toggle('cool', cool); el.classList.toggle('full', full && !medOn());
  const txt = live ? '+' : cool ? (Math.ceil(wait / 100) / 10).toFixed(1) : '';
  const tm = el.querySelector('.cdtime'); if(tm.textContent !== txt) tm.textContent = txt;
}
/* Aseed's focus paid out on a kill: G is back and +30 HP */
function focusKillFx(){ flaskFx(); toast(t('focus.kill')); }
/* drinking: a green wash at the screen's edge and the pickup chime */
let flaskT; function flaskFx(){
  Sfx.swap();
  let d = document.getElementById('healWash');
  if(!d){ d = document.createElement('div'); d.id = 'healWash';
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity .35s;background:radial-gradient(ellipse at center,rgba(60,255,140,0) 50%,rgba(40,220,120,.38) 100%)';
    document.body.appendChild(d); }
  d.style.opacity = 1; clearTimeout(flaskT); flaskT = setTimeout(() => d.style.opacity = 0, 260);
}
/* Five bars for a gun, each against the best gun on that axis. Accuracy is
   its AIMED cone on a log scale: the cones run from 0.0015 to 0.06, forty
   to one, and on a straight scale every gun but the sniper would read empty. */
function gunBars(w){
  const guns = WEAPONS.filter(g => !g.ability && !g.melee);
  const dpsh = g => g.dmg * (g.pellets || 1), rpm = g => 60000 / g.fireRate;
  const max = f => Math.max(...guns.map(f));
  const lo = Math.min(...guns.map(g => g.adsSpread)), hi = Math.max(...guns.map(g => g.adsSpread));
  const acc = g => Math.log(hi / g.adsSpread) / Math.log(hi / lo);
  const rows = [
    ['DAMAGE',   dpsh(w) / max(dpsh), dpsh(w)],
    ['FIRE RATE', rpm(w) / max(rpm), Math.round(rpm(w))],
    ['RANGE',    w.range / max(g => g.range), w.range + 'm'],
    ['ACCURACY', acc(w), Math.round(acc(w) * 100)],
    ['MAGAZINE', w.magMax / max(g => g.magMax), w.magMax],
  ];
  return rows.map(([k, f, v]) =>
    `<div class="wb"><span>${k}</span><em>${v}</em><i><u style="width:${Math.max(4, f * 100).toFixed(0)}%"></u></i></div>`).join('');
}
function toggleArmory(force){
  const want = (force!==undefined) ? force : !armoryOpen;
  if(want && myAgent === 'txf'){ toast('TxF CARRIES HIS OWN WEAPONS'); return; }   // nothing to buy
  if(want && typeof shopOnly === 'function' && shopOnly() && !shopHere()){ toast('FIND A WEAPON STATION'); return; }   // mission mode: only at one
  armoryOpen = want;
  document.getElementById('armory').classList.toggle('hidden', !want);
  if(want){ renderArmory(); document.exitPointerLock(); }
  else if(gameState==='playing') lockPointer();
}

/* ---- Compass strip (bearing ticks like AAA shooters) ---- */
const cmp = document.getElementById('compass'), cg = cmp.getContext('2d');
const CARDINALS = { 0:'N', 45:'NE', 90:'E', 135:'SE', 180:'S', 225:'SW', 270:'W', 315:'NW' };
function drawCompass(){
  const W=cmp.width, H=cmp.height, pxPerDeg = W/120;             // 120° field of view
  const heading = (((-me.yaw)*180/Math.PI)%360+360)%360;
  cg.clearRect(0,0,W,H);
  cg.fillStyle='rgba(0,0,0,0.25)'; cg.fillRect(0,0,W,H);
  cg.textAlign='center'; cg.textBaseline='top';
  for(let d=-65; d<=65; d++){
    const deg = ((Math.round(heading)+d)%360+360)%360;
    if(deg%5!==0) continue;
    const x = W/2 + (deg - heading + ((deg-heading>180)?-360:(deg-heading<-180)?360:0))*pxPerDeg;
    if(x<4||x>W-4) continue;
    const card = CARDINALS[deg];
    if(card){ cg.fillStyle='rgba(255,255,255,0.95)'; cg.font="700 13px 'Barlow Condensed','Segoe UI',sans-serif"; cg.fillText(card, x, 3);
      cg.fillRect(x-0.5, 18, 1.5, 8); }
    else if(deg%15===0){ cg.fillStyle='rgba(255,255,255,0.6)'; cg.fillRect(x-0.5, 20, 1, 6); }
    else { cg.fillStyle='rgba(255,255,255,0.3)'; cg.fillRect(x-0.5, 22, 1, 4); }
  }
  // center marker
  cg.fillStyle='#fff'; cg.beginPath(); cg.moveTo(W/2,26); cg.lineTo(W/2-4,30); cg.lineTo(W/2+4,30); cg.closePath(); cg.fill();
}
let prevHp=100;


/* =======================================================================
   WHERE YOU ARE  —  the corner map, and the whole site on M
   =======================================================================
   Both are drawn by ONE function from `currentMap`, the same data the
   arena's geometry and the server's collision are built from, so the plan
   cannot show a room the match is not playing. The lobby's map card
   (drawMapThumb, session.js) draws from it too; this is the in-play twin.

   NORTH-UP, not rotating. The compass already says which way you face, and
   a plan that spins under you is much harder to read a POSITION off —
   which is what Jack asked for. The arrow turns instead.

   North is -z, which is what the compass already calls N, and the canvas
   has +z downward, so -z is up and the two agree by construction.          */
const MAPC = {
  floor:  '#13161a',
  indoor: 'rgba(120,140,170,.11)',    // under a roof
  wall:   '#aeb6bf',                  // buildings and barriers
  plant:  '#737c88',                  // machinery
  thin:   '#4e555f',                  // lattice, steps, columns
  grid:   'rgba(255,255,255,.045)',
  you:    '#ffd23a',                  // yellow, as in the site plan's legend
  them:   '#ff4d5e',
  supply: '#27ff9e',
};
/* Which of those three a box is drawn in. A kind not named here is plant,
   which is the right default: most of a power station is machinery. */
const MAPC_WALL = { cladding:1, firewall:1, block:1, wall:1, boiler:1, shed:1,
                    hall:1, control:1, intake:1, tower:1, annex:1, pillar:1,
                    facade:1, core:1, counter:1, bwall:1, shedwall:1, duct:1, stackwall:1 };
const MAPC_THIN = { lattice:1, column:1, step:1, hvtower:1, firebox:1, desk:1, bench:1 };

/* Glass and raised boxes, on either plan. Glass is a thin pale line (a
   window, not a wall). A raised box - an upper floor's slab, a stair tread -
   is an OUTLINE, because filled it would paint over everything under it and
   a slab covers a whole building. Returns true when it drew the box. */
function planRaised(g, b, x0, z0, w, d){
  /* the turbine hall's rooflights are glass boxes in its roof: on a plan
     they were blue stripes across the whole hall (Jack: "remove the blue
     lines on the map for turbine hall") - roof glazing is left off */
  if (b.mat === 'glass' && boxY(b) > 12) return true;
  if (b.mat === 'glass'){ g.fillStyle = 'rgba(150,205,230,.6)'; g.fillRect(x0, z0, Math.max(1, w), Math.max(1, d)); return true; }
  if (b.mat === 'palisade'){ g.fillStyle = 'rgba(200,205,210,.55)'; g.fillRect(x0, z0, Math.max(1, w), Math.max(1, d)); return true; }   // the switchyard fence
  /* A building's roof is its outline with the inside visible, like the
     hall's; its floor slabs are not drawn at all (dozens of seams). */
  if (b.mat === 'handrail' || b.mat === 'pipewalk' || b.mat === 'ringdeck' || b.mat === 'ringrail' || b.mat === 'towerwall' || b.mat === 'hallroof') return true;        // rails and the pipes' walk: clutter on a plan
  if (PLAN_ROOFS[b.mat]){
    g.fillStyle = 'rgba(120,140,170,.11)'; g.fillRect(x0, z0, w, d);
    g.strokeStyle = 'rgba(160,175,192,.6)'; g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, z0 + 0.5, w - 1, d - 1);
    return true;
  }
  if (b.mat === 'slab') return true;
  if (boxY(b) < 0.05) return false;
  g.strokeStyle = 'rgba(160,175,192,.45)'; g.lineWidth = 1;
  g.strokeRect(x0 + 0.5, z0 + 0.5, Math.max(1, w - 1), Math.max(1, d - 1));
  return true;
}

/* LAYERS (2026-12-04, Jack: "when i am at above ground it shows me things
   on that level, and when i am underground the map should show me that
   level only and the rest of the map are just darker and layers on top and
   below is not shown"). A map with `layers` (绿洲镇: the lab under the
   mound) names an area, the ground's height over it (`top`) and the levels
   under it. planLevel() is the level you stand on, null above ground.
   planShow(): 0 leave it off, 1 draw it. Above ground, anything in the area
   that does not reach over the ground is left off (the lab, the fill, the
   floor slabs). Underground, in the area only what stands in the band you
   would stand in on your level (its floor + 0.3 to + 1.8: walls, kit,
   doors) is drawn - not the floors under you or the ceilings over you; the
   rest of the map stays, and planDim() darkens it. */
function planLevel(map){
  const L = map && map.layers; if (!L || typeof me === 'undefined') return null;
  const a = L.area;
  if (!(me.x > a[0] && me.x < a[1] && me.z > a[2] && me.z < a[3]) || me.feetY > L.top - 1.0) return null;
  let lv = L.levels[0];
  for (const v of L.levels) if (me.feetY >= v.y - 0.5) lv = v;
  return lv;
}
function planShow(map, b, lv){
  const L = map.layers; if (!L) return 1;
  const a = L.area, inA = b.x > a[0] && b.x < a[1] && b.z > a[2] && b.z < a[3], y0 = boxY(b), y1 = y0 + b.h;
  if (!inA) return 1;
  if (!lv) return y1 > L.top + 0.3 ? 1 : 0;
  return (y0 < lv.y + 1.8 && y1 > lv.y + 0.3) ? 1 : 0;
}
/* underground: everything outside the area goes dark, and the level's name */
function planDim(g, map, lv, px, pz, W, H, k){
  if (!lv) return;
  const a = map.layers.area;
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(px(a[1]), pz(a[2]), -(a[1] - a[0]) * (px(1) - px(0)), (a[3] - a[2]) * (pz(1) - pz(0)));
  g.fillStyle = 'rgba(0,0,0,.62)'; g.fill('evenodd');
  g.strokeStyle = 'rgba(120,200,255,.55)'; g.lineWidth = 1.5; g.strokeRect(px(a[0]), pz(a[2]), (a[1] - a[0]) * (px(1) - px(0)), (a[3] - a[2]) * (pz(1) - pz(0)));
  g.restore();
}
function planLevelTag(g, lv, x, y, k){
  if (!lv) return;
  g.save(); g.font = `700 ${Math.round(10 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
  const s = lv.name, w = g.measureText(s).width + 10 * k;
  g.fillStyle = 'rgba(7,11,16,.8)'; g.fillRect(x, y, w, 16 * k); g.fillStyle = '#7cc8ff'; g.fillText(s, x + 5 * k, y + 3 * k);
  g.restore();
}

/* `o` = { cx, cz, span, labels }. Everything else is read live. */
function drawMapPlan(g, W, H, o){
  const map = (typeof currentMap !== 'undefined') ? currentMap : null;
  if (!map) return;
  const A = map.arena, span = o.span, s = Math.min(W, H) / span;
  const px = x => W / 2 + (x - o.cx) * s, pz = z => H / 2 + (z - o.cz) * s;

  g.clearRect(0, 0, W, H);
  g.fillStyle = MAPC.floor; g.fillRect(0, 0, W, H);

  /* A 20m grid, so distance on the plan means something. */
  g.strokeStyle = MAPC.grid; g.lineWidth = 1;
  g.beginPath();
  for (let x = Math.ceil((o.cx - span) / 20) * 20; x <= o.cx + span; x += 20){
    g.moveTo(px(x), 0); g.lineTo(px(x), H); }
  for (let z = Math.ceil((o.cz - span) / 20) * 20; z <= o.cz + span; z += 20){
    g.moveTo(0, pz(z)); g.lineTo(W, pz(z)); }
  g.stroke();

  /* Under a roof. Drawn first and faint: it is a region, not a thing, and
     it is the one cue that says "you are inside the hall". */
  for (const r of (map.roofRects || [])){
    g.fillStyle = MAPC.indoor;
    g.fillRect(px(r.minx), pz(r.minz), (r.maxx - r.minx) * s, (r.maxz - r.minz) * s);
  }

  /* The site boundary: the square, or a map's own outline (绿洲镇), with
     everything past it darkened, since none of it is ground you can reach. */
  if (map.bounds){
    g.save(); g.beginPath(); g.rect(0, 0, W, H);
    for (const b of map.bounds) g.rect(px(b[1]), pz(b[2]), -(b[1] - b[0]) * s, (b[3] - b[2]) * s);   // wound the other way: holes
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fill('evenodd'); g.restore();
  } else {
    g.strokeStyle = 'rgba(255,255,255,.17)'; g.lineWidth = 1.5;
    g.strokeRect(px(-A), pz(-A), A * 2 * s, A * 2 * s);
  }

  /* The plant. `hidden` boxes are skipped: they stand inside something the
     prop already draws, so on a plan they only thicken what is there. */
  const lv = planLevel(map);
  for (const b of map.boxes){
    if (b.mat === 'hidden' || planCz(b)) continue;
    const x0 = px(b.x - b.w / 2), z0 = pz(b.z - b.d / 2), w = b.w * s, d = b.d * s;
    if (x0 + w < 0 || z0 + d < 0 || x0 > W || z0 > H) continue;     // off this view
    if (!planShow(map, b, lv)) continue;                            // another layer
    if (planRaised(g, b, x0, z0, w, d)) continue;
    g.fillStyle = MAPC_WALL[b.mat] ? MAPC.wall : MAPC_THIN[b.mat] ? MAPC.thin : MAPC.plant;
    g.fillRect(x0, z0, Math.max(1, w), Math.max(1, d));
  }

  /* The resupply, in the green it has everywhere else - in a match only:
     the range has none. */
  if (gameMode === 'mp'){
    const rs = map.resupply || { x: 0, z: 0 };
    g.strokeStyle = MAPC.supply; g.lineWidth = 1.5;
    g.beginPath(); g.arc(px(rs.x), pz(rs.z), Math.max(3, 5 * s), 0, Math.PI * 2); g.stroke();
  }

  /* Labels, from the map's own floor stencils — so the names on the plan
     are the names painted on the ground. */
  if (o.labels){
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.font = '600 11px ui-monospace,monospace'; g.textAlign = 'center';
    for (const p of (map.paint || [])) if (p.k === 'text')
      g.fillText(p.t, px(p.x), pz(p.z));
    g.textAlign = 'left';
  }

  planDim(g, map, lv, px, pz, W, H, 1);                     // underground: the rest of the map darker
  if (o.labels) planLevelTag(g, lv, 6, 22, 1);              // the large corner map names the level
  drawMissionMarks(g, px, pz, 1, o.labels);                 // fuses, the lab, the vault (绿洲镇)

  /* Everyone else. Bots in the range are local; in a match `others` is the
     room, and an opponent is on the map ONLY while one of your own abilities
     has them (Jack, 2026-11-29: "i should not be able to see my opponents
     location on the map"): see onMapNow(). */
  const dot = (x, z, col, r) => { g.fillStyle = col; g.beginPath();
    g.arc(px(x), pz(z), r, 0, Math.PI * 2); g.fill(); };
  if (typeof others !== 'undefined' && others)
    for (const p of others.values()) if (p.alive !== false && onMapNow(p)) dot(p.bx != null ? p.bx : p.tx, p.bz != null ? p.bz : p.tz, isMate(p) ? MATE_COL : MAPC.them, 3);
  if (typeof localBots !== 'undefined' && localBots)
    for (const b of localBots) if (b.alive) dot(b.x, b.z, MAPC.them, 3);

  /* You, as an arrow. Base points up (north); canvas rotate is clockwise,
     and the forward vector for yaw is (-sin, -cos), so the angle is -yaw. */
  g.save(); g.translate(px(me.x), pz(me.z)); g.rotate(-me.yaw);
  g.fillStyle = MAPC.you;
  g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6);
  g.closePath(); g.fill();
  g.restore();
}

/* THE MISSION ON THE MAP (Jack, 2026-12-03; PLAN-oasis-town.md: "three fuse
   boxes round the town, shown on the map"). Each fuse box is a numbered
   square, red while it is off and green once on; the way down to the lab
   (the clinic's back stair) is an amber chevron with LAB; the vault is a
   ring, red shut and green open. Read live from mission.js (`MS.st`), so
   both plans show what everyone is told. `k` scales the marks. */
function drawMissionMarks(g, px, pz, k, words){
  const map = (typeof currentMap !== 'undefined') ? currentMap : null, M = map && map.mission;
  if (!M || (typeof missionActive === 'function' && !missionActive())) return;   // mission mode only
  const st = (typeof MS !== 'undefined' && MS.st) ? MS.st : null;
  /* nothing of the mission until you have taken it (mission.js MPR);
     the Power Station's ways out and TxF's keycard are the run's, so they stay */
  const took = typeof missionTaken === 'function' && missionTaken();
  if (!took && M.type !== 'data') return;
  const ON = '#3dff8a', OFF = '#ff4a4a', AMB = '#ffb020';
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  /* the weapon stations: a gold square with a $ (always, not part of the take) */
  if (M.shops) for (const s of M.shops){ const x = px(s.x), z = pz(s.z), r = 5 * k;
    g.shadowColor = '#ffd15a'; g.shadowBlur = 6 * k; g.fillStyle = '#ffd15a'; g.fillRect(x - r, z - r, r * 2, r * 2);
    g.shadowBlur = 0; g.fillStyle = '#1a1206'; g.font = `800 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`; g.fillText('$', x, z + 0.5);
    if (words){ g.font = `700 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`; g.lineWidth = 3; g.strokeStyle = 'rgba(7,11,16,.85)';
      g.strokeText(t('map.armsShort'), x, z + r * 2.1); g.fillStyle = '#ffd15a'; g.fillText(t('map.armsShort'), x, z + r * 2.1); } }
  /* the Power Station's data run: the control room (take / copy) as a
     cyan square with a C, each piece of data still out there as a cyan
     diamond (a ring round it for a download), dropped data amber */
  if (M.type === 'data'){
    const CY = '#40d8ff', lbl = (s, x, z) => { if (!words) return; g.shadowBlur = 0; g.font = `700 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`;
      g.lineWidth = 3; g.strokeStyle = 'rgba(7,11,16,.85)'; g.strokeText(s, x, z); g.fillText(s, x, z); };
    if (took){ const x = px(M.start.x), z = pz(M.start.z), r = 6 * k, done = !!(st && st.done);
      g.shadowColor = done ? ON : CY; g.shadowBlur = 6 * k; g.fillStyle = done ? ON : CY; g.fillRect(x - r, z - r, r * 2, r * 2);
      g.shadowBlur = 0; g.fillStyle = '#071018'; g.font = `800 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`; g.fillText('C', x, z + 0.5);
      g.fillStyle = CY; lbl(t('map.controlShort'), x, z + r * 1.9); }
    if (took) M.sites.forEach((s, i) => {
      if (st && st.g && st.g[i]) return;
      const x = px(s.x), z = pz(s.z), r = 5 * k;
      g.shadowColor = CY; g.shadowBlur = 8 * k; g.fillStyle = CY;
      g.beginPath(); g.moveTo(x, z - r); g.lineTo(x + r, z); g.lineTo(x, z + r); g.lineTo(x - r, z); g.closePath(); g.fill();
      if (s.kind === 'dl'){ g.strokeStyle = CY; g.lineWidth = 1.4 * k; g.beginPath(); g.arc(x, z, r * 1.7, 0, Math.PI * 2); g.stroke(); }
    });
    if (took && st && st.dr){ const x = px(st.dr.x), z = pz(st.dr.z), r = 6 * k;
      g.shadowColor = AMB; g.shadowBlur = 8 * k; g.fillStyle = AMB;
      g.beginPath(); g.moveTo(x, z - r); g.lineTo(x + r, z); g.lineTo(x, z + r); g.lineTo(x - r, z); g.closePath(); g.fill(); lbl(t('map.dropShort'), x, z + r * 1.9); }
    /* the ways out (stage 4): the city gate and the exit tunnel, a green
       square with an arrow out; the tunnel goes red once it is closed or
       another team has it. TxF's keycard, on the floor, a yellow card. */
    const RS = (typeof RN !== 'undefined' && RN.st) ? RN.st : null;
    const exitMark = (Z, col, s) => { const x = px((Z.x0 + Z.x1) / 2), z = pz((Z.z0 + Z.z1) / 2), r = 6 * k;
      g.shadowColor = col; g.shadowBlur = 6 * k; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.6 * k;
      g.strokeRect(x - r, z - r, r * 2, r * 2);
      g.beginPath(); g.moveTo(x + r * 0.7, z); g.lineTo(x, z - r * 0.6); g.lineTo(x, z - r * 0.22); g.lineTo(x - r * 0.7, z - r * 0.22);
      g.lineTo(x - r * 0.7, z + r * 0.22); g.lineTo(x, z + r * 0.22); g.lineTo(x, z + r * 0.6); g.closePath(); g.fill(); lbl(s, x, z + r * 1.9); };
    if (M.gate) exitMark(M.gate, ON, t('map.gateShort'));
    if (M.tunnel){ const mine = typeof myTeam !== 'undefined' ? myTeam : null, closed = RS && (RS.shut || (RS.tunnel && RS.tunnel !== mine));
      exitMark(M.tunnel, closed ? OFF : ON, t('map.tunnelShort')); }
    if (st && st.k && !st.k.t && !st.k.gone){ const x = px(st.k.x), z = pz(st.k.z), r = 5 * k, Y = '#ffd23a';
      g.shadowColor = Y; g.shadowBlur = 8 * k; g.fillStyle = Y; g.fillRect(x - r, z - r * 0.65, r * 2, r * 1.3);
      g.shadowBlur = 0; g.fillStyle = '#071018'; g.fillRect(x - r * 0.6, z - r * 0.25, r * 0.7, r * 0.5); g.fillStyle = Y; lbl(t('map.keyShort'), x, z + r * 1.9); }
    g.restore(); return;
  }
  if (M.door){
    const x = px((M.door.x0 + M.door.x1) / 2), z = pz(M.door.z), r = 6 * k;
    g.shadowColor = AMB; g.shadowBlur = 6 * k; g.fillStyle = AMB;
    g.beginPath(); g.moveTo(x - r, z - r * 0.5); g.lineTo(x, z + r * 0.6); g.lineTo(x + r, z - r * 0.5); g.lineTo(x + r * 0.55, z - r * 0.5);
    g.lineTo(x, z - r * 0.05); g.lineTo(x - r * 0.55, z - r * 0.5); g.closePath(); g.fill();
    if (words){ g.shadowBlur = 0; g.font = `700 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`;
      g.lineWidth = 3; g.strokeStyle = 'rgba(7,11,16,.85)'; g.strokeText('LAB', x, z + r * 1.6); g.fillText('LAB', x, z + r * 1.6); }
  }
  if (M.vault){
    const open = !!(st && st.v), x = px(M.vault.x), z = pz((M.vault.z0 + M.vault.z1) / 2);
    g.shadowColor = open ? ON : OFF; g.shadowBlur = 6 * k; g.strokeStyle = open ? ON : OFF; g.lineWidth = 2 * k;
    g.beginPath(); g.arc(x, z, 4.5 * k, 0, Math.PI * 2); g.stroke();
  }
  /* the extract: the drain under the qanat, a green arrow down into a square */
  if (M.win){
    const x = px((M.win.x0 + M.win.x1) / 2), z = pz((M.win.z0 + M.win.z1) / 2), r = 6 * k, X = '#3dff8a';
    g.shadowColor = X; g.shadowBlur = 6 * k; g.strokeStyle = X; g.fillStyle = X; g.lineWidth = 1.6 * k;
    g.strokeRect(x - r, z - r, r * 2, r * 2);
    g.beginPath(); g.moveTo(x, z + r * 0.7); g.lineTo(x - r * 0.6, z); g.lineTo(x - r * 0.22, z); g.lineTo(x - r * 0.22, z - r * 0.7);
    g.lineTo(x + r * 0.22, z - r * 0.7); g.lineTo(x + r * 0.22, z); g.lineTo(x + r * 0.6, z); g.closePath(); g.fill();
    if (words){ g.shadowBlur = 0; g.font = `700 ${Math.round(9 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`;
      g.lineWidth = 3; g.strokeStyle = 'rgba(7,11,16,.85)'; g.strokeText(t('map.extractShort'), x, z + r * 1.8); g.fillText(t('map.extractShort'), x, z + r * 1.8); }
  }
  (M.fuses || []).forEach((f, i) => {
    const on = !!(st && st.f && st.f[i]), x = px(f.x), z = pz(f.z), h = 5.5 * k;
    g.shadowColor = on ? ON : OFF; g.shadowBlur = 8 * k; g.fillStyle = on ? ON : OFF;
    g.fillRect(x - h, z - h, h * 2, h * 2);
    g.shadowBlur = 0; g.fillStyle = '#071018'; g.font = `800 ${Math.round(8 * k)}px 'Barlow Condensed','Segoe UI',sans-serif`;
    g.fillText(String(f.id || i + 1), x, z + 0.5);
  });
  g.restore();
}
/* Is this opponent on your map right now? Only while an ability of yours
   has found them, the same ones that outline them through walls: your smoke
   tag, your hearing (Aseed), Linked Sight (Silvars), or the pulse (TxF,
   which was always meant to show on the map). Otherwise, nobody. */
/* your teammate in a mission room (lastMeta carries every player's team) */
function isMate(o){
  if (typeof roomMode === 'undefined' || roomMode !== 'mission' || !myTeam || typeof lastMeta === 'undefined' || !lastMeta) return false;
  const q = lastMeta.players.find(m => m.id === o.id); if (!q || !q.team) return false;
  return q.team === myTeam || (typeof runAllied === 'function' && runAllied(q.team));   // an allied team (CONNECT) is on your map too
}
const MATE_COL = '#46c8ff';
function onMapNow(o){
  const now = performance.now();
  if (isMate(o)) return true;                                   // your teammate is always on your map
  if (o.cloak) return false;                                    // 信标 unseen: no dot for anyone but his team
  if (o.markedBy && typeof myId !== 'undefined' && o.markedBy === myId) return true;
  if (typeof detectTarget !== 'undefined' && detectTarget === o.id && detectUntil > now) return true;
  if (typeof focusSees === 'function' && o.mesh && focusSees(o, o.mesh.position.x, o.mesh.position.z)) return true;   // Aseed's G
  if (typeof isLinked === 'function' && isLinked(o)) return true;
  if (typeof missionCarrierId === 'function' && missionCarrierId() === o.id && missionTaken()) return true;   // whoever has 哈姆克's drive: shown once you have taken the mission
  if (typeof txf !== 'undefined' && txf.seen && (txf.seen.get(o) || 0) > now) return true;
  return false;
}
/* The corner map, centred on you, at two sizes. Jack: "make the map
   smaller and make it extendable". It starts SMALL, and M steps it up:
   small -> large -> the whole site -> back to small. One key, three answers
   to "where am I", from glance to plan.

   Both corner sizes draw at the SAME SCALE (about 1.8px a metre), so
   growing it shows more ground round you rather than zooming in on the
   same ground - you keep your bearings through the change.

   The canvas is sized to the panel in real pixels (capped at 2x) and drawn
   with a transform, so it stays sharp on a high-DPI screen at either size
   and drawMapPlan can keep working in CSS pixels. Throttled: canvas 2D over
   three hundred boxes, and nothing on it moves fast enough to want 60Hz. */
const MAP_SIZES = [ { px: 150, span: 84 }, { px: 340, span: 190 } ];
let mapSize = (() => { try { return localStorage.getItem('cx.mapsize') === '1' ? 1 : 0; } catch (e) { return 0; } })();
let mapAt = 0;
function setMapSize(i){
  mapSize = i; mapAt = 0;                                   // redraw on the next frame, not in 90ms
  const p = byId('mapPanel'); if (p) p.classList.toggle('big', i === 1);
  try { localStorage.setItem('cx.mapsize', String(i)); } catch (e) {}
}
/* A remembered LARGE map has to be large from the first frame. */
{ const p = byId('mapPanel'); if (p) p.classList.toggle('big', mapSize === 1); }
function drawMinimap(now){
  const c = byId('minimap'); if (!c || gameState !== 'playing') return;
  if (now - mapAt < 90) return; mapAt = now;
  const sz = MAP_SIZES[mapSize], r = Math.min(2, window.devicePixelRatio || 1);
  const want = Math.round(sz.px * r);
  if (c.width !== want){ c.width = want; c.height = want; }
  const g = c.getContext('2d');
  g.setTransform(want / sz.px, 0, 0, want / sz.px, 0, 0);
  drawMapPlan(g, sz.px, sz.px, { cx: me.x, cz: me.z, span: sz.span, labels: mapSize === 1 });
  g.setTransform(1, 0, 0, 1, 0, 0);
}
/* M: small -> large -> the whole site -> small. The site plan is centred on
   the arena rather than on you, because the question it answers is "where
   am I in all this". Leaving it drops back to the SMALL map, so the cycle
   always comes round to where it started. */
function cycleMap(){
  const big = byId('bigmap'); if (!big) return;
  if (!big.classList.contains('hidden')){ big.classList.add('hidden'); setMapSize(0); return; }
  if (mapSize === 0){ setMapSize(1); return; }
  big.classList.remove('hidden'); bigAt = 0; drawBigMap();
}
/* The whole site, on M. Sized to its box in real pixels like the corner
   map, and throttled the same way. */
let bigAt = 0;
function drawBigMap(){
  const c = byId('bigmapCv'); if (!c || typeof currentMap === 'undefined' || !currentMap) return;
  const now = performance.now(); if (now - bigAt < 90) return; bigAt = now;
  const cw = c.clientWidth || 1100, ch = c.clientHeight || 900, r = Math.min(2, window.devicePixelRatio || 1);
  const ww = Math.round(cw * r), wh = Math.round(ch * r);
  if (c.width !== ww || c.height !== wh){ c.width = ww; c.height = wh; }
  const g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  drawSitePlan(g, cw, ch);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/* =======================================================================
   THE SITE PLAN  —  a blueprint of the whole site
   =======================================================================
   Jack's reference: a dark blueprint, lettered A-H across the top and
   numbered 1-8 down both sides, buildings in light grey, the big buildings
   as an outline you can see into, area names in capitals, a legend, and you
   as a yellow arrow with a soft view cone.

   The game has no objectives, so the green ring is the RESUPPLY, and the
   legend says so rather than pretending. Red is anyone else (the range's
   bots, or the room in a match) and anything burning or smoking.

   Same data as the corner map (`currentMap`), same north-up rule, so the two
   can never disagree about where a wall is. */
const PLAN = {
  page:   '#070b10',
  paper:  '#0b121b',
  grid:   'rgba(120,160,200,.16)',
  fine:   'rgba(120,160,200,.055)',
  ref:    'rgba(170,196,222,.7)',     // the grid letters and numbers
  edge:   'rgba(150,175,200,.55)',    // the site boundary
  shell:  '#8e9aa8',                  // a big building's outline
  inside: '#111c28',                  // and what you see through it
  wall:   '#c5cdd6',
  plant:  '#4b5764',
  plantE: 'rgba(170,190,210,.25)',
  thin:   '#343e4a',
  label:  'rgba(222,230,238,.9)',
  ink:    '#18212b',                  // a label written ON a light building
  you:    '#ffd23a',
  them:   '#ff3b4e',
  fire:   '#ff6a1a',
  smoke:  'rgba(170,176,186,.32)',
  supply: '#27ff9e',
};
/* Buildings named on the plan that have no stencil on the ground. Keyed by
   what the map already calls them, so another map gets its names for free. */
const PLAN_BOX_NAMES  = { boiler: 'map.boiler', intake: 'map.intake', roofslab: 'map.offices',
                          boilerroof: 'map.boiler', intakeroof: 'map.intake', esp: 'map.esp' };
/* A building's roof: drawn as its outline with the inside visible. */
const PLAN_ROOFS = { roofslab: 1, boilerroof: 1, shedroof: 1, intakeroof: 1 };
const PLAN_PROP_NAMES = { coolingtower: 'map.cooling', stack: 'map.stack' };
const PLAN_COLS = 'ABCDEFGH', PLAN_CELLS = 8;
/* the part of the map the plan's grid covers: an outline's box (and its wall), or the square */
function planFrame(map){
  if (!map.bounds) return { x0: -map.arena, x1: map.arena, z0: -map.arena, z1: map.arena };
  const B = map.bounds, e = 2;
  return { x0: Math.min(...B.map(b => b[0])) - e, x1: Math.max(...B.map(b => b[1])) + e,
           z0: Math.min(...B.map(b => b[2])) - e, z1: Math.max(...B.map(b => b[3])) + e };
}

/* `W` x `S`: the plan is the S x S square on the right, and the strip to its
   left holds the legend. The legend used to sit ON the plan, top-left, as in
   the reference, and it covered a cooling tower: a key should never hide
   part of what it is the key to. */
function drawSitePlan(g, W, S){
  const map = currentMap, A = map.arena, X = W - S;  // X = width of the legend strip
  const M = Math.round(S * 0.036) + 12;              // margin for the grid references
  /* THE FRAME the grid covers (Jack, 2026-12-03): a map with an outline
     (绿洲镇) is framed to the outline's bounding box plus its wall, not the
     whole square, so A-H and 1-8 cover only ground you can play on. The
     plan keeps one scale (the longer side fills it) and is centred; the
     cells are then rectangles. A map without one is its square, as before. */
  const F = planFrame(map), P = S - M * 2, s = P / Math.max(F.x1 - F.x0, F.z1 - F.z0);
  const ox = M + (P - (F.x1 - F.x0) * s) / 2, oz = M + (P - (F.z1 - F.z0) * s) / 2;
  const px = x => ox + (x - F.x0) * s, pz = z => oz + (z - F.z0) * s;
  const fx0 = px(F.x0), fx1 = px(F.x1), fz0 = pz(F.z0), fz1 = pz(F.z1), cw = (fx1 - fx0) / PLAN_CELLS, chh = (fz1 - fz0) / PLAN_CELLS;
  const font = (wt, sz) => `${wt} ${sz}px 'Barlow Condensed','Segoe UI',ui-monospace,sans-serif`;
  const spaced = v => { if ('letterSpacing' in g) g.letterSpacing = v; };

  g.clearRect(0, 0, W, S);
  g.fillStyle = PLAN.page;  g.fillRect(0, 0, W, S);
  g.save(); g.translate(X, 0);                       // the plan, in its own square
  g.fillStyle = PLAN.paper; g.fillRect(M, M, P, P);
  /* a map with an outline (绿洲镇): only its ground is paper, the rest is
     the page, so the plan shows the shape you can actually go */
  /* (Jack, 2026-12-02: "yes, outline") The square frame is gone: the town's
     own outline is drawn round it (each rect filled a little larger in the
     edge colour first, then the paper over them, which leaves a line round
     the union and none between the rects), and the grid stays inside it. */
  const boundsPath = () => { g.beginPath(); for (const b of map.bounds) g.rect(px(b[0]), pz(b[2]), (b[1] - b[0]) * s, (b[3] - b[2]) * s); };
  if (map.bounds){ g.fillStyle = PLAN.page; g.fillRect(M, M, P, P);
    const e = 2; g.fillStyle = PLAN.edge || PLAN.ref;
    for (const b of map.bounds) g.fillRect(px(b[0]) - e, pz(b[2]) - e, (b[1] - b[0]) * s + e * 2, (b[3] - b[2]) * s + e * 2);
    g.fillStyle = PLAN.paper;
    for (const b of map.bounds) g.fillRect(px(b[0]), pz(b[2]), (b[1] - b[0]) * s, (b[3] - b[2]) * s); }

  /* The grid over the frame: a fine one every third of a cell, then the cells. */
  if (map.bounds){ g.save(); boundsPath(); g.clip(); }          // only on the town's ground
  g.lineWidth = 1;
  g.strokeStyle = PLAN.fine; g.beginPath();
  for (let i = 1; i < PLAN_CELLS * 3; i++){ if (i % 3 === 0) continue;
    const vx = fx0 + i * cw / 3, vz = fz0 + i * chh / 3;
    g.moveTo(vx, fz0); g.lineTo(vx, fz1); g.moveTo(fx0, vz); g.lineTo(fx1, vz); }
  g.stroke();
  g.strokeStyle = PLAN.grid; g.beginPath();
  for (let i = 1; i < PLAN_CELLS; i++){
    const vx = Math.round(fx0 + i * cw) + 0.5, vz = Math.round(fz0 + i * chh) + 0.5;
    g.moveTo(vx, fz0); g.lineTo(vx, fz1); g.moveTo(fx0, vz); g.lineTo(fx1, vz); }
  g.stroke();
  if (map.bounds) g.restore();

  /* Grid references: letters across the top of the frame, numbers down both sides. */
  g.fillStyle = PLAN.ref; g.font = font(700, Math.round(M * 0.42)); spaced('1px');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < PLAN_CELLS; i++){
    g.fillText(PLAN_COLS[i], fx0 + (i + 0.5) * cw, fz0 - M * 0.5);
    g.fillText(String(i + 1), fx0 - M * 0.5, fz0 + (i + 0.5) * chh);
    g.fillText(String(i + 1), fx1 + M * 0.5, fz0 + (i + 0.5) * chh);
  }

  /* Big buildings first, as an outline you can see into: the region under a
     roof is the building, and the plant inside it is drawn on top. */
  for (const r of (map.roofRects || [])){
    const x = px(r.minx), z = pz(r.minz), w = (r.maxx - r.minx) * s, d = (r.maxz - r.minz) * s;
    g.fillStyle = PLAN.inside; g.fillRect(x, z, w, d);
  }

  /* Round things are drawn round. Their colliders are rings of hidden boxes,
     which the plan skips, so without this the cooling towers are missing. */
  for (const p of (map.props || [])){
    if (p.kind === 'coolingtower'){
      g.fillStyle = PLAN.inside; g.strokeStyle = PLAN.wall; g.lineWidth = 1.5;
      g.beginPath(); g.arc(px(p.x), pz(p.z), p.basin * s, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = PLAN.shell; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); g.arc(px(p.x), pz(p.z), p.rt * s, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    } else if (p.kind === 'stack'){
      g.fillStyle = PLAN.wall;
      g.beginPath(); g.arc(px(p.x), pz(p.z), Math.max(2, p.r * s), 0, Math.PI * 2); g.fill();
    }
  }

  const lv = planLevel(map);
  for (const b of map.boxes){
    if (b.mat === 'hidden' || planCz(b)) continue;
    if (!planShow(map, b, lv)) continue;                            // another layer
    const x0 = px(b.x - b.w / 2), z0 = pz(b.z - b.d / 2), w = Math.max(1, b.w * s), d = Math.max(1, b.d * s);
    if (planRaised(g, b, x0, z0, w, d)) continue;
    if (MAPC_WALL[b.mat]){ g.fillStyle = PLAN.wall; g.fillRect(x0, z0, w, d); }
    else if (MAPC_THIN[b.mat]){ g.fillStyle = PLAN.thin; g.fillRect(x0, z0, w, d); }
    else { g.fillStyle = PLAN.plant; g.fillRect(x0, z0, w, d);
      if (w > 4 && d > 4){ g.strokeStyle = PLAN.plantE; g.lineWidth = 0.75; g.strokeRect(x0 + 0.5, z0 + 0.5, w - 1, d - 1); } }
  }

  /* The outline goes on last, so cladding drawn as boxes cannot hide it. */
  g.strokeStyle = PLAN.shell; g.lineWidth = 1.5;
  for (const r of (map.roofRects || []))
    g.strokeRect(px(r.minx), pz(r.minz), (r.maxx - r.minx) * s, (r.maxz - r.minz) * s);
  if (!map.bounds){ g.strokeStyle = PLAN.edge; g.lineWidth = 1.5; g.strokeRect(M + 0.5, M + 0.5, P - 1, P - 1); }   // an outlined map has its own edge

  /* Hazards: what is burning and what is smoking, at their real size. */
  if (typeof groundFires !== 'undefined') for (const f of groundFires){
    const x = px(f.g.position.x), z = pz(f.g.position.z), r = GFIRE.radius * s;
    const gr = g.createRadialGradient(x, z, 0, x, z, r);
    gr.addColorStop(0, 'rgba(255,120,40,.75)'); gr.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, z, r, 0, Math.PI * 2); g.fill();
    g.save(); g.shadowColor = PLAN.them; g.shadowBlur = 8; g.fillStyle = PLAN.them;   // the legend's red
    g.beginPath(); g.arc(x, z, 3, 0, Math.PI * 2); g.fill(); g.restore();
  }
  if (typeof smokes !== 'undefined') for (const sm of smokes){
    g.fillStyle = PLAN.smoke; g.beginPath(); g.arc(px(sm.x), pz(sm.z), SMOKEFX.radius * s, 0, Math.PI * 2); g.fill();
  }
  if (typeof mb !== 'undefined') for (const c of mb.clouds){          // 曼巴's
    g.fillStyle = PLAN.smoke; g.beginPath(); g.arc(px(c.x), pz(c.z), MAMBA.smoke.radius * s, 0, Math.PI * 2); g.fill();
  }
  if (typeof gh !== 'undefined') for (const c of gh.clouds){          // 信标's
    g.fillStyle = PLAN.smoke; g.beginPath(); g.arc(px(c.x), pz(c.z), GHOST.smoke.radius * s, 0, Math.PI * 2); g.fill();
  }

  if (typeof sva !== 'undefined') for (const w of sva.walls.values()){   // 深蓝's walls: what is left of each half
    const cx = Math.cos(w.yaw), cz = -Math.sin(w.yaw), half = SINEVA.wall.w / 2; g.lineWidth = Math.max(2.5, SINEVA.wall.thick * s); g.strokeStyle = '#8fb8e8';
    for (const h of [0, 1]) if (w.hp[h] > 0){ const e = h ? half : -half; g.beginPath(); g.moveTo(px(w.x + cx * e * 0.04), pz(w.z + cz * e * 0.04)); g.lineTo(px(w.x + cx * e), pz(w.z + cz * e)); g.stroke(); }
  }

  /* Area names. The stencils painted on the ground first, then the named
     buildings. A name on a light building is written in dark ink. */
  const label = (text, x, z, sz, ink) => {
    g.font = font(700, sz); spaced(Math.round(sz * 0.16) + 'px');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!ink){ g.lineWidth = 3; g.strokeStyle = 'rgba(7,11,16,.85)'; g.strokeText(text, x, z); }
    g.fillStyle = ink ? PLAN.ink : PLAN.label; g.fillText(text, x, z);
  };
  const big = Math.max(11, Math.round(S * 0.018)), small = Math.max(10, Math.round(S * 0.014));
  for (const p of (map.paint || [])) if (p.k === 'text' && p.plan !== false) label(p.t, px(p.x), pz(p.z), big);   // plan: false - road words (STOP), not place names
  for (const b of map.boxes) if (PLAN_BOX_NAMES[b.mat])                 // dark ink on a light (ground) building
    label(t(PLAN_BOX_NAMES[b.mat]), px(b.x), pz(b.z), small, boxY(b) < 0.05);
  const groups = {};
  for (const p of (map.props || [])) if (PLAN_PROP_NAMES[p.kind]) (groups[p.kind] = groups[p.kind] || []).push(p);
  for (const k in groups){                           // one name for a group, under its middle
    const ps = groups[k], x = ps.reduce((a, p) => a + p.x, 0) / ps.length, z = ps.reduce((a, p) => a + p.z, 0) / ps.length;
    const r = Math.max(...ps.map(p => p.basin || p.r || 0));
    label(t(PLAN_PROP_NAMES[k]), px(x), pz(z + r) + small + 2, small);
  }

  planDim(g, map, lv, px, pz, S, S, 1);                     // underground: the rest of the map darker
  planLevelTag(g, lv, M + 6, M + 6, Math.max(1.2, S / 640));
  drawMissionMarks(g, px, pz, Math.max(1.2, S / 640), true);   // fuses, the lab, the vault (绿洲镇)

  /* The resupply: a green ring that glows (a match only: the range has none). */
  if (gameMode === 'mp'){
    const rs = map.resupply || { x: 0, z: 0 }, rx = px(rs.x), rz = pz(rs.z);
    g.save(); g.shadowColor = PLAN.supply; g.shadowBlur = 12;
    g.strokeStyle = PLAN.supply; g.lineWidth = 2.5;
    g.beginPath(); g.arc(rx, rz, Math.max(7, 4 * s), 0, Math.PI * 2); g.stroke();
    g.fillStyle = PLAN.supply; g.beginPath(); g.arc(rx, rz, 2.5, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  /* Everyone else, as glowing red dots. */
  g.save(); g.shadowColor = PLAN.them; g.shadowBlur = 10; g.fillStyle = PLAN.them;
  const dot = (x, z, c) => { if (c){ g.shadowColor = c; g.fillStyle = c; } g.beginPath(); g.arc(px(x), pz(z), 4, 0, Math.PI * 2); g.fill(); if (c){ g.shadowColor = PLAN.them; g.fillStyle = PLAN.them; } };
  if (typeof others !== 'undefined' && others)
    for (const p of others.values()) if (p.alive !== false && onMapNow(p)) dot(p.bx != null ? p.bx : p.tx, p.bz != null ? p.bz : p.tz, isMate(p) ? MATE_COL : null);
  if (typeof localBots !== 'undefined' && localBots)
    for (const b of localBots) if (b.alive) dot(b.x, b.z);
  g.restore();

  /* You: a soft view cone, the arrow, and YOU beside it. Same rotation as
     the corner map: the forward vector for yaw is (-sin, -cos), so -yaw. */
  const yx = px(me.x), yz = pz(me.z), reach = 42 * s, half = 0.55;
  g.save(); g.translate(yx, yz); g.rotate(-me.yaw);
  const cone = g.createRadialGradient(0, 0, 0, 0, 0, reach);
  cone.addColorStop(0, 'rgba(255,210,58,.38)'); cone.addColorStop(1, 'rgba(255,210,58,0)');
  g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0);
  g.arc(0, 0, reach, -Math.PI / 2 - half, -Math.PI / 2 + half); g.closePath(); g.fill();
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 4;
  g.fillStyle = PLAN.you; g.beginPath();
  g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3.5); g.lineTo(-7, 7); g.closePath(); g.fill();
  g.restore();
  label(t('map.you'), yx + 16, yz - 14, small);
  g.restore();                                       // back out of the plan's square

  /* The legend, top-left, in its own strip, then which square you are in. */
  const lx = Math.max(8, Math.round(X * 0.08)), ly = M, rowH = Math.round(small * 1.9);
  g.font = font(700, small); spaced('1.5px');
  const mOn = map.mission && typeof missionActive === 'function' && missionActive(), dataRun = mOn && map.mission.type === 'data';
  const mTook = mOn && typeof missionTaken === 'function' && missionTaken();          // the mission's own rows only once taken
  const rows = [['you', t('map.you')], ['mate', t('map.mate')], ['supply', t('map.supply')], ['them', t('map.enemy')], ['fuse', t('map.fuse')], ['lab', t('map.lab')], ['extract', t('map.extract')],
                ['control', t('map.control')], ['data', t('map.data')], ['exit', t('map.exits')], ['key', t('map.key')], ['arms', t('map.arms')]]
    .filter(r => (r[0] !== 'supply' || gameMode === 'mp') && (r[0] !== 'mate' || (gameMode === 'mp' && typeof roomMode !== 'undefined' && roomMode === 'mission'))
              && ((r[0] !== 'fuse' && r[0] !== 'lab' && r[0] !== 'extract') || (mOn && !dataRun && mTook)) && ((r[0] !== 'exit' && r[0] !== 'key') || dataRun)
              && ((r[0] !== 'control' && r[0] !== 'data') || (dataRun && mTook)) && (r[0] !== 'arms' || (mOn && !!map.mission.shops)));
  const lw = X - lx - 8, lh = rowH * (rows.length + 1) + 6;
  g.fillStyle = 'rgba(7,11,16,.9)'; g.fillRect(lx, ly, lw, lh);
  g.strokeStyle = PLAN.grid; g.lineWidth = 1; g.strokeRect(lx + 0.5, ly + 0.5, lw - 1, lh - 1);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = PLAN.ref; g.fillText(t('map.legend'), lx + 10, ly + rowH * 0.6 + 2);
  rows.forEach((r, i) => {
    const cy = ly + rowH * (i + 1.6) + 2, ix = lx + 18;
    g.save();
    if (r[0] === 'you'){ g.fillStyle = PLAN.you; g.beginPath();
      g.moveTo(ix, cy - 7); g.lineTo(ix + 5, cy + 5); g.lineTo(ix, cy + 2.5); g.lineTo(ix - 5, cy + 5); g.closePath(); g.fill(); }
    else if (r[0] === 'supply'){ g.shadowColor = PLAN.supply; g.shadowBlur = 6; g.strokeStyle = PLAN.supply; g.lineWidth = 2;
      g.beginPath(); g.arc(ix, cy, 5.5, 0, Math.PI * 2); g.stroke(); }
    else if (r[0] === 'fuse'){ g.fillStyle = '#ff4a4a'; g.fillRect(ix - 9, cy - 4, 8, 8); g.fillStyle = '#3dff8a'; g.fillRect(ix + 1, cy - 4, 8, 8); }
    else if (r[0] === 'mate'){ g.shadowColor = MATE_COL; g.shadowBlur = 6; g.fillStyle = MATE_COL; g.beginPath(); g.arc(ix, cy, 4, 0, Math.PI * 2); g.fill(); }
    else if (r[0] === 'control'){ g.fillStyle = '#40d8ff'; g.fillRect(ix - 5, cy - 5, 10, 10); g.fillStyle = '#071018'; g.fillText('C', ix - 2.6, cy + 0.5); }
    else if (r[0] === 'data'){ g.fillStyle = '#40d8ff'; g.beginPath(); g.moveTo(ix, cy - 5); g.lineTo(ix + 5, cy); g.lineTo(ix, cy + 5); g.lineTo(ix - 5, cy); g.closePath(); g.fill();
      g.strokeStyle = '#40d8ff'; g.lineWidth = 1.2; g.beginPath(); g.arc(ix, cy, 8, 0, Math.PI * 2); g.stroke(); }
    else if (r[0] === 'extract'){ g.strokeStyle = '#3dff8a'; g.fillStyle = '#3dff8a'; g.lineWidth = 1.5; g.strokeRect(ix - 6, cy - 6, 12, 12);
      g.beginPath(); g.moveTo(ix, cy + 4); g.lineTo(ix - 4, cy); g.lineTo(ix + 4, cy); g.closePath(); g.fill(); g.fillRect(ix - 1.4, cy - 4, 2.8, 4); }
    else if (r[0] === 'exit'){ g.strokeStyle = '#3dff8a'; g.fillStyle = '#3dff8a'; g.lineWidth = 1.5; g.strokeRect(ix - 6, cy - 6, 12, 12);
      g.beginPath(); g.moveTo(ix + 4, cy); g.lineTo(ix, cy - 4); g.lineTo(ix, cy + 4); g.closePath(); g.fill(); g.fillRect(ix - 4, cy - 1.4, 4, 2.8); }
    else if (r[0] === 'arms'){ g.fillStyle = '#ffd15a'; g.fillRect(ix - 5, cy - 5, 10, 10); g.fillStyle = '#1a1206'; g.textAlign = 'center'; g.fillText('$', ix, cy + 0.5); g.textAlign = 'left'; }
    else if (r[0] === 'key'){ g.fillStyle = '#ffd23a'; g.fillRect(ix - 6, cy - 4, 12, 8); g.fillStyle = '#071018'; g.fillRect(ix - 3.5, cy - 1.5, 4, 3); }
    else if (r[0] === 'lab'){ g.fillStyle = '#ffb020'; g.beginPath(); g.moveTo(ix - 6, cy - 3); g.lineTo(ix, cy + 4); g.lineTo(ix + 6, cy - 3); g.closePath(); g.fill(); }
    else { g.shadowColor = PLAN.them; g.shadowBlur = 6; g.fillStyle = PLAN.them;
      g.beginPath(); g.arc(ix, cy, 4, 0, Math.PI * 2); g.fill(); }
    g.restore();
    g.fillStyle = PLAN.label; g.fillText(r[1], lx + 32, cy);
  });
  /* "YOU ARE IN C5": the grid is only worth drawing if it answers this. */
  const col = Math.floor((me.x - F.x0) / (F.x1 - F.x0) * PLAN_CELLS), row = Math.floor((me.z - F.z0) / (F.z1 - F.z0) * PLAN_CELLS);
  if (col >= 0 && col < PLAN_CELLS && row >= 0 && row < PLAN_CELLS){
    const gy = ly + lh + rowH * 1.4;
    g.fillStyle = PLAN.ref; g.fillText(t('map.at'), lx + 2, gy);
    g.fillStyle = PLAN.you; g.font = font(700, Math.round(small * 2.4));
    g.fillText(PLAN_COLS[col] + (row + 1), lx + 2, gy + rowH * 1.5);
  }
  spaced('0px'); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}

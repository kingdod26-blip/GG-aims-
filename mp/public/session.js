/* =============================================================
   Crimson X — session.js  (6 of 10 in load order)

   Game state and flow: menus, settings panel, pause, networking, local bots.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after weapons.js and before input.js, and anything it
   references at load time must already have run. Function declarations
   hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- Game state ---- */
let gameState='home', gameMode=null, myId=null, connected=false, localKills=0;
/* Economy, mirrored from the server — never trusted as the source of truth,
   it only drives what the shop shows and what you're allowed to equip. */
let myMoney=0, myGuns=[], econOnline=false, myFlasks=0;   // myFlasks: health potions carried (hud.js FLASK_C)     // myGuns: owned slots, purchase order
let roomWasFull=false;                          // so the kick doesn't read as a dropout
let lastTp=-1;                                  // last forced-move stamp we obeyed
/* Passive detection, mirrored from the server. detectTarget is who your
   passive has picked out; detectUntil/detectReady are local deadlines so the
   HUD can count down smoothly between snapshots. */
let detectTarget=null, detectUntil=0, detectReady=0;
let shopPrices=[150,300,150,50,100,250,200], MAIN_SLOTS=[0,1,2,5,6], SIDE_SLOTS=[3,4];
let winsNeeded=3;            // from welcome; the snapshot no longer carries it
let myRoom=null;             // which room this client landed in
let MAX_MAIN=2, MAX_SIDE=1;
let roomMax=5;                 // room cap, so the HUD can show "3/5"
/* the room's MODE (2026-12-03): 'duel' has no mission pieces, 'mission' is
   teams of two with the map's mission. myTeam is your team there. */
let roomMode='duel', myTeam=null;
let socket=null;
const others = new Map();     // networked players
const serverBots = new Map(); // networked bots (mp)
const localBots = [];         // { mesh,x,z,hp,alive } (bots mode)
const tracers = [];

/* ---- Spatial menu interaction: mouse parallax + drag-to-inspect ----
   The pointer feeds BOTH the CSS glass layers (via --mx/--my custom props)
   and the real 3D camera, so the flat UI and the 3D scene move together. */
const menuMouse = { x:0, y:0 };
const camLerp = { x:0, y:0 };
let dragging=false, dragDX=0, heroSpinVel=0, lastDragX=0;
const rootEl = document.documentElement;
addEventListener('mousemove', (e)=>{
  if(gameState==='playing') return;                 // in-game look is pointer-locked
  const w=innerWidth||1, h=innerHeight||1;          // guard: never divide by zero
  const nx=e.clientX/w-0.5, ny=e.clientY/h-0.5;
  if(!isFinite(nx)||!isFinite(ny)) return;          // never let NaN reach the camera
  /* The background and the glass layers only move while you drag (Jack,
     2026-12-03: "dont move it unless i drag"); left alone, they stay put. */
  if(!dragging) return;
  menuMouse.x=nx; menuMouse.y=ny;
  rootEl.style.setProperty('--mx', nx.toFixed(4));
  rootEl.style.setProperty('--my', ny.toFixed(4));
  dragDX += e.clientX - lastDragX; lastDragX = e.clientX;   // summed: several moves can land in one frame
});
addEventListener('mousedown', (e)=>{
  if(gameState==='playing' || e.button!==0) return;
  const t=e.target;
  if(t && t.closest && t.closest('button, input, .card')) return;   // don't hijack UI clicks
  dragging=true; lastDragX=e.clientX||0; document.body.style.cursor='grabbing';
});
addEventListener('mouseup', ()=>{ if(dragging){ dragging=false; document.body.style.cursor=''; } });

/* ---- Graphics settings panel ---- */
/* THE SETTINGS PANEL, IN THREE TABS. It was one list headed GRAPHICS & HUD
   with gameplay and training rows mixed in under the frame cap; Jack asked
   for it to be SETTINGS, split into graphics, gameplay and abilities.
   `tab` says which page a row lives on. A row with `get`/`set` is backed by
   something other than SETTINGS (the map size has its own key, `cx.mapsize`,
   and the M key changes it in play), so the panel reads and writes it the
   same way the game does rather than keeping a second copy. */
const SET_DEFS = [
  { tab:'graphics', key:'fpsCap',   label:'FRAME CAP',  opts:[[30,'30'],[60,'60'],[120,'120'],[0,'UNCAPPED']] },
  { tab:'graphics', key:'resScale', label:'RESOLUTION', opts:[[0.75,'75%'],[1,'100%'],[1.5,'150%'],[2,'200%']] },
  { tab:'graphics', key:'shadows',  label:'SHADOWS',    opts:[[0,'OFF'],[1024,'MEDIUM'],[2048,'HIGH']] },
  { tab:'graphics', key:'bloom',    label:'BLOOM GLOW', opts:[[0,'OFF'],[1,'ON']] },
  /* There was a LIGHTING row here (LIT / FLAT). Jack, 2026-11-21: it "does
     not make sense" - and it did not: FLAT was never a lighting choice, it
     swapped in the old arena, which on the power station is bare grey
     boxes, no plant, a beige wall. The look is always on now (core.js);
     the frame cap, resolution, shadows and bloom are the speed levers. */

  { tab:'gameplay', key:'sens',     label:'SENSITIVITY', opts:[[0.5,'0.5x'],[0.75,'0.75x'],[1,'1x'],[1.25,'1.25x'],[1.5,'1.5x'],[2,'2x']] },
  { tab:'gameplay', key:'lookKeys', label:'LOOK WITH', opts:[[0,'MOUSE'],[1,'ARROW KEYS']] },
  { tab:'gameplay', key:'hitZone',  label:'HIT MARKER', opts:[[0,'PLAIN'],[1,'SHOW ZONE']] },
  { tab:'gameplay', key:'mapSize',  label:'MAP',        opts:[[0,'SMALL'],[1,'LARGE']],
    get:()=> (typeof mapSize !== 'undefined' ? mapSize : 0), set:(v)=> setMapSize(v) },
  /* practice:true rows never appear in multiplayer. training() already
     refuses to honour them there, so showing them would only advertise
     options that quietly do nothing — and read as cheats to everyone else
     in the room. */
  { tab:'gameplay', key:'showBoxes',label:'HITBOXES',   opts:[[0,'HIDDEN'],[1,'SHOW']], practice:true },
  { tab:'gameplay', key:'noSpread',  label:'PRACTICE SPREAD', opts:[[0,'NORMAL'],[1,'NONE']], practice:true },
  { tab:'gameplay', key:'noFall',    label:'FALL DAMAGE', opts:[[0,'ON'],[1,'OFF']], practice:true },

  /* Only Aseed's bolts bank: the crossbow and the smoke tag both take it.
     Blast's grenade bounces whatever, so the row is not shown to Blast. */
  { tab:'abilities', key:'ricochetStart', label:'BOLTS START', opts:[[0,'STRAIGHT'],[1,'RICOCHET']], agent:'aseed' },
  { tab:'abilities', key:'noCooldown',label:'PRACTICE COOLDOWN', opts:[[0,'NORMAL'],[1,'NONE']], practice:true },
];
let setTab = (()=>{ try { const v = localStorage.getItem('cx.settab'); return ['graphics','gameplay','abilities'].includes(v) ? v : 'graphics'; }
                    catch(e){ return 'graphics'; } })();
function renderSettingsUI(){
  const panel = document.getElementById('settings'); if(!panel) return;
  /* The tabs. Remembered, so reopening the panel lands where you left it. */
  panel.querySelectorAll('.settab').forEach(b => {
    b.classList.toggle('on', b.dataset.tab === setTab);
    b.onclick = () => { setTab = b.dataset.tab; try{ localStorage.setItem('cx.settab', setTab); }catch(e){}
                        renderSettingsUI(); Sfx.swap(); };
  });
  panel.querySelectorAll('.setpage').forEach(p => p.classList.toggle('hidden', p.dataset.page !== setTab));

  /* A ROW IS A STEPPER: the label on the left, `< VALUE >` on the right with
     one pip per option under it, which is how shooters show a setting with a
     handful of fixed values - you read where you are on the scale without
     every option shouting at once. Clicking the value steps forward; the
     arrows go either way and stop at the ends rather than wrapping, because
     wrapping from 2x sensitivity to 0.5x in one click is a nasty surprise.
     Pointing at a row explains it in the right-hand pane. */
  for (const tab of ['graphics','gameplay','abilities']){
    const host = document.getElementById('setRows-' + tab); if(!host) continue;
    const rows = SET_DEFS.filter(d => d.tab === tab
      && !(d.practice && gameMode === 'mp')
      && !(d.agent && d.agent !== myAgent));
    host.innerHTML = rows.map(d => {
      const i = setIndex(d), lbl = d.opts[i] ? d.opts[i][1] : '?';
      return `<div class="srow${setHover === d.key ? ' hov' : ''}" data-key="${d.key}">
        <label>${t('setl.' + d.key) !== 'setl.' + d.key ? t('setl.' + d.key) : d.label}${d.practice ? ' <em>' + t('set.practice') + '</em>' : ''}</label>
        <div class="step">
          <button class="sl" ${i <= 0 ? 'disabled' : ''}>&lsaquo;</button>
          <span class="sv">${lbl}</span>
          <button class="sr" ${i >= d.opts.length - 1 ? 'disabled' : ''}>&rsaquo;</button>
          <div class="pips">${d.opts.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        </div></div>`;
    }).join('');
    host.querySelectorAll('.srow').forEach(row => {
      const d = SET_DEFS.find(x => x.key === row.dataset.key);
      row.onmouseenter = () => { setHover = d.key; describeSetting(d); };
      row.querySelector('.sl').onclick = () => stepSetting(d, -1);
      row.querySelector('.sr').onclick = () => stepSetting(d, +1);
      row.querySelector('.sv').onclick = () => stepSetting(d, setIndex(d) >= d.opts.length - 1 ? -(d.opts.length - 1) : +1);
    });
  }
  renderAbilityCards();
  /* The pane describes the hovered row, or the page's first row before you
     have pointed at anything, so it is never blank. */
  const shown = SET_DEFS.find(d => d.key === setHover && d.tab === setTab)
             || SET_DEFS.find(d => d.tab === setTab && !(d.practice && gameMode === 'mp') && !(d.agent && d.agent !== myAgent));
  if (shown) describeSetting(shown);
  const fr = document.querySelector('#settings .fpsread'); if (fr) fr.style.display = setTab === 'graphics' ? '' : 'none';
}
let setHover = null;
function setIndex(d){
  const v = Number(d.get ? d.get() : SETTINGS[d.key]);
  const i = d.opts.findIndex(o => Number(o[0]) === v);
  return i < 0 ? 0 : i;
}
function stepSetting(d, dir){
  const i = Math.max(0, Math.min(d.opts.length - 1, setIndex(d) + dir));
  const v = Number(d.opts[i][0]);
  if (d.set) d.set(v); else { SETTINGS[d.key] = v; applySettings(); }
  setHover = d.key;
  renderSettingsUI(); Sfx.swap();
}
/* document.getElementById, NOT byId: this runs while session.js is still
   loading (renderSettingsUI is called at line ~240) and `byId` is a const
   declared further down - touching it before its line throws, and that
   aborted the rest of this file and with it the whole game's startup. */
function describeSetting(d){
  const tt = document.getElementById('setDescTitle'), tb = document.getElementById('setDescBody'); if (!tt || !tb) return;
  const name = t('setl.' + d.key) !== 'setl.' + d.key ? t('setl.' + d.key) : d.label;
  tt.textContent = name;
  const body = t('setd.' + d.key);
  tb.textContent = body === 'setd.' + d.key ? '' : body;
  document.querySelectorAll('#settings .srow').forEach(r => r.classList.toggle('hov', r.dataset.key === d.key));
}
/* Keys, while the panel is up: Esc backs out, left/right step the row under
   the pointer, up/down move between rows. Its own listener because the
   game's keydown stops listening outside play. */
addEventListener('keydown', e => {
  const panel = document.getElementById('settings'); if (!panel || panel.classList.contains('hidden')) return;
  if (typingInField(e.target)) return;
  if (e.code === 'Escape'){ e.preventDefault(); closeSettings(); return; }
  const rows = SET_DEFS.filter(d => d.tab === setTab && !(d.practice && gameMode === 'mp') && !(d.agent && d.agent !== myAgent));
  if (!rows.length) return;
  let k = rows.findIndex(d => d.key === setHover); if (k < 0) k = 0;
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown'){
    e.preventDefault(); k = Math.max(0, Math.min(rows.length - 1, k + (e.code === 'ArrowDown' ? 1 : -1)));
    setHover = rows[k].key; describeSetting(rows[k]);
  }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight'){
    e.preventDefault(); stepSetting(rows[k], e.code === 'ArrowRight' ? 1 : -1);
  }
});

/* THE ABILITIES PAGE: what each agent's kit does, with the numbers read
   live from the same constants the game runs on - ROLL, DASH, ZONE and each
   ability weapon's own `charges` and `cooldownMs` - so the page cannot
   advertise a cooldown the game does not have. Your agent first; the other
   one under it, dimmed, because "different abilities" is a comparison as
   much as a reference. You CHANGE agent in OPERATORS, not here. */
function renderAbilityCards(){
  const host = document.getElementById('abilityCards'); if(!host) return;
  const sec = ms => (ms / 1000 % 1 ? (ms / 1000).toFixed(1) : String(ms / 1000));
  const fill = (k, o) => Object.keys(o).reduce((s, n) => s.split('{' + n + '}').join(o[n]), t(k));
  const ch = slot => ({ n: WEAPONS[slot].charges, cd: sec(WEAPONS[slot].cooldownMs) });
  const kit = {
    aseed: [
      ['P', t('ab.hearing'), fill('ab.hearing.d', {})],
      ['V', t('ab.roll'),    fill('ab.roll.d',  { cd: sec(ROLL.cdMs) })],
      ['G', t('ab.focus'),   fill('ab.focus.d', { s: sec(FOCUS.ms), r: FOCUS.sight, h: FOCUS.hear, spd: Math.round((FOCUS.speedMul - 1) * 100), hp: FOCUS.killHp, cap: FOCUS.overCap, cd: sec(FOCUS.cdMs) })],
      ['X', t('ab.bolt'),    fill('ab.bolt.d',  ch(XBOW))],
    ],
    blast: [
      ['P', t('ab.djump'),   fill('ab.djump.d', {})],
      ['V', t('ab.dash'),    fill('ab.dash.d',  { cd: sec(DASH.cdMs) })],
      ['G', t('ab.airc'),    fill('ab.airc.d',  { n: AIRC.charges, cd: sec(AIRC.cdMs), dmg: AIRC.dmg, r: AIRC.radius, kb: AIRC.knock })],
      ['X', t('ab.zone'),    fill('ab.zone.d',  { dur: sec(ZONE.ms), cd: sec(ZONE.cdMs), hp: ZONE.regen })],
    ],
    salvo: [
      ['P', t('ab.blastproof'), fill('ab.blastproof.d', { pct: Math.round((1 - SALVO.blastMul) * 100) })],
      ['V', t('ab.barrage'),    fill('ab.barrage.d',    { range: SALVO.barrage.range, warn: sec(SALVO.barrage.warnMs), n: SALVO.barrage.shells, r: SALVO.barrage.radius, dmg: SALVO.barrage.blast.dmg, cd: sec(SALVO.barrage.cdMs) })],
      ['G', t('ab.incen'),      fill('ab.incen.d',      { n: SALVO.incen.charges, cd: sec(SALVO.incen.cdMs), fuse: sec(SALVO.incen.fragFuseMs), dmg: SALVO.frag.dmg })],
      ['X', t('ab.missile'),    fill('ab.missile.d',    { life: sec(SALVO.missile.lifeMs), dmg: SALVO.missile.blast.dmg, n: SALVO.missile.bomblets, bd: SALVO.missile.bomb.dmg, hp: SALVO.missile.hp, cd: sec(SALVO.missile.cdMs) })],
    ],
    txf: [
      ['P', t('ab.flight'), fill('ab.flight.d', { spd: TXF.fly.speed, fast: TXF.fly.fast, hp: TXF.hp })],
      ['V', t('ab.laser'),  fill('ab.laser.d',  { dps: TXF.laser.dps, range: TXF.laser.range, heat: sec(TXF.laser.heatMs), cool: sec(TXF.laser.coolMs) })],
      ['G', t('ab.tele'),   fill('ab.tele.d',   { range: TXF.tele.range, n: TXF.tele.charges, cd: sec(TXF.tele.cdMs) })],
      ['X', t('ab.pulse'),  fill('ab.pulse.d',  { r: TXF.pulse.radius, dmg: TXF.pulse.dmg, s: sec(TXF.pulse.showMs), cd: sec(TXF.pulse.cdMs) })],
    ],
    camehra: [
      ['P', t('ab.camfly'),  fill('ab.camfly.d', { spd: TXF.fly.speed, fast: TXF.fly.fast })],
      ['V', t('ab.camtele'), fill('ab.camtele.d', typeof CAMV !== 'undefined' ? { z: CAMV.zoom, s: sec(CAMV.holdMs), cd: sec(CAMV.cdMs) } : {})],
      ['G', t('ab.camplace'), fill('ab.camplace.d', typeof CAMP !== 'undefined' ? { r: CAMP.range, n: CAMP.max } : {})],
      ['X', t('ab.cambot'),  fill('ab.cambot.d', typeof CAM !== 'undefined' ? { spd: CAM.speed, fast: CAM.fast, acc: CAM.acc } : {})],   // CAM: camehra.js, loaded later
    ],
    kage: [
      ['P', t('ab.bslide'), fill('ab.bslide.d', { m: 7, s: sec(BEACON.slide.dur * 1000), cd: sec(BEACON.slide.cdMs) })],
      ['V', t('ab.bhook'),  fill('ab.bhook.d',  { r: BEACON.hook.range, p: BEACON.hook.pull, s: sec(BEACON.hook.stunMs), sw: sec(BEACON.hook.swingMs), n: BEACON.hook.charges, cd: sec(BEACON.hook.cdMs) })],
      ['G', t('ab.bstun'),  fill('ab.bstun.d',  { fuse: sec(BEACON.stun.fuseMs), rad: BEACON.stun.radius, dmg: BEACON.stun.dmg, daze: sec(BEACON.stun.dazeMs), cd: sec(BEACON.stun.cdMs) })],
      ['X', t('ab.beacon'), fill('ab.beacon.d', { n: BEACON.beacon.recalls, life: sec(BEACON.beacon.lifeMs), cd: sec(BEACON.beacon.cdMs), gap: sec(BEACON.beacon.gapMs), hp: BEACON.beacon.hp, leash: BEACON.beacon.leash })],
    ],
    beacon: [
      ['P', t('ab.quiet'),   fill('ab.quiet.d', { r: GHOST.stepRef })],
      ['V', t('ab.gsmoke'),  fill('ab.gsmoke.d', { w: GHOST.smoke.radius * 2, s: sec(GHOST.smoke.ms), n: GHOST.smoke.charges, cd: sec(GHOST.smoke.cdMs) })],
      ['G', t('ab.gcloak'),  fill('ab.gcloak.d', { s: sec(GHOST.cloak.ms), r: GHOST.cloak.nearM, cd: sec(GHOST.cloak.cdMs) })],
      ['X', t('ab.gspikes'), fill('ab.gspikes.d', ghSpikeFacts())],
    ],
    garnier: [['P', 'gfix'], ['V', 'gflare'], ['G', 'gemp'], ['X', 'gtank']].map(([k, id]) => [k, t('ab.' + id), fill('ab.' + id + '.d', gnFacts()[id])]),
    mamba: [
      ['P', t('ab.sticky'), fill('ab.sticky.d', { s: sec(MAMBA.hang.ms) })],
      ['V', t('ab.mboost'), fill('ab.mboost.d', { n: MAMBA.boost.charges, cd: sec(MAMBA.boost.cdMs) })],
      ['G', t('ab.msmoke'), fill('ab.msmoke.d', { w: MAMBA.smoke.radius * 2, s: sec(MAMBA.smoke.ms), l: sec(MAMBA.smoke.lingerMs), n: MAMBA.smoke.charges, cd: sec(MAMBA.smoke.cdMs) })],
      ['X', t('ab.sting'),  fill('ab.sting.d', mbStingFacts())],
    ],
    sineva: [
      ['P', t('ab.athlete'), fill('ab.athlete.d', svFacts('athlete'))],
      ['V', t('ab.sshield'), fill('ab.sshield.d', svFacts('sshield'))],
      ['G', t('ab.swall'),   fill('ab.swall.d', svFacts('swall'))],
      ['X', t('ab.srage'),   fill('ab.srage.d', svFacts('srage'))],
    ],
    warden: [
      ['P', t('ab.grip'),   fill('ab.grip.d', wdFacts().grip)],
      ['V', t('ab.collar'), fill('ab.collar.d', wdFacts().collar)],
      ['G', t('ab.rage'),   fill('ab.rage.d', wdFacts().rage)],
      ['X', t('ab.light'),  fill('ab.light.d', wdFacts().light)],
    ],
    desmoulins: [
      ['P', t('ab.danger'),  fill('ab.danger.d', { r: DMS.danger.range })],
      ['V', t('ab.threat'),  fill('ab.threat.d', { s: sec(DMS.threat.ms), h: sec(DMS.threat.holdMs), cd: sec(DMS.threat.cdMs) })],
      ['G', t('ab.car'),     fill('ab.car.d',    { n: DMS.car.charges, cd: sec(DMS.car.cdMs), dmg: DMS.car.blast.dmg, hp: DMS.car.hp, fuse: DMS.car.fuseMs / 1000 })],
      ['X', t('ab.strike'),  fill('ab.strike.d', { r: DMS.strike.range, s: sec(DMS.strike.showMs), n: DMS.strike.missiles, dmg: DMS.strike.blast.dmg, cd: sec(DMS.strike.cdMs) })],
    ],
    silvars: [
      ['P', t('ab.linked'),  fill('ab.linked.d', { s: sec(SILV.linkMs), cd: sec(SILV.linkCdMs) })],
      ['V', t('ab.sensor'),  fill('ab.sensor.d', { n: SILV.sensor.charges, r: SILV.sensor.radius, s: sec(SILV.linkMs), cd: sec(SILV.sensor.cdMs) })],
      ['G', t('ab.drone'),   fill('ab.drone.d',  { life: sec(SILV.drone.lifeMs), or: SILV.order.range, lock: sec(SILV.drone.lockMs), dmg: SILV.drone.dmg, hp: SILV.drone.hp, cd: sec(SILV.drone.cdMs) })],
      ['X', t('ab.dog'),     fill('ab.dog.d',    { sh: SILV.dog.shield, or: SILV.order.range, life: sec(SILV.dog.lifeMs), leash: SILV.dog.leash, gun: SILV.dog.gunDmg, bite: SILV.dog.bite, hp: SILV.dog.hp, cd: sec(SILV.dog.cdMs) })],
    ],
  };
  const order = [myAgent];                // only your own agent's kit (Jack, 2026-11-27)
  host.innerHTML = order.map(a => `
    <div class="abagent ${a === myAgent ? 'mine' : ''}">
      <div class="abhead"><b>${AGENTS[a].name}</b>${a === myAgent ? `<span>${t('ab.you')}</span>` : ''}</div>
      ${kit[a].map(([k, n, d]) => `<div class="abrow"><kbd class="${k === 'P' ? 'pass' : ''}">${k === 'P' ? t('ab.passive') : k}</kbd>
        <div><b>${n}</b><p>${d}</p></div></div>`).join('')}
    </div>`).join('');
}
/* ---- Pause menu + quit to menu ---- */
let paused=false;
function openPause(){
  if(gameState!=='playing' || paused) return;
  paused=true;
  document.getElementById('pauseMode').textContent = t((gameMode==='mp') ? 'pause.mp' : 'pause.bots');
  document.getElementById('pause').classList.remove('hidden');
  document.exitPointerLock();
  wantFire=false; aiming=false;            // don't keep firing/aiming while paused
}
function closePause(resume){
  paused=false;
  document.getElementById('pause').classList.add('hidden');
  if(resume && gameState==='playing') lockPointer();
}
/* Full teardown back to the home screen — leaves no timers, sockets or
   leftover meshes behind, so starting a new match is a clean slate. */
function quitToMenu(){
  loadCancel();                        // backing out of the loading screen (Esc)
  if(typeof missionQuit==='function') missionQuit();   // the range forgets the run: fuses, take, doors, drive, debrief, radio (mission.js)
  closePause(false);
  toggleArmory(false);
  document.getElementById('settings').classList.add('hidden');
  // stop the match
  gameState='home';
  document.exitPointerLock();
  // drop the multiplayer connection and everyone it spawned
  if(socket){ try{ socket.disconnect(); }catch(e){} socket=null; }
  myId=null; connected=false;
  detectTarget=null; detectUntil=0; detectReady=0; revealHazards(false);
  for(const o of others.values()) scene.remove(o.mesh); others.clear();
  for(const o of serverBots.values()) scene.remove(o.mesh); serverBots.clear();
  // clear local targets
  if(typeof statueRemove==='function') statueRemove();
  localBots.forEach(b=>scene.remove(b.mesh)); localBots.length=0;
  // clear tracers (frees their GPU resources too)
  while(tracers.length) disposeTracer(tracers.pop());
  // clear arrows in flight + reset ability state
  while(arrows.length) removeArrow(arrows[0]);
  for(const [id,m] of arrowGfx) scene.remove(m); arrowGfx.clear();
  rollT=0; rollQueued=false; me.jumped=false; slideT=0; leanAmt=0; resetAbilities(); clearSmoke(); clearGrenades(); if(typeof airReset === 'function') airReset(); silvReset(); if(typeof salvoReset === 'function') salvoReset(); if(typeof dmReset === 'function') dmReset(); if(typeof txfReset === 'function') txfReset(); if(typeof bcReset === 'function') bcReset(); if(typeof mbReset === 'function') mbReset(); if(typeof ghReset === 'function') ghReset(); if(typeof wdReset === 'function') wdReset(); if(typeof svReset === 'function') svReset();
  dashT=0; dashCdUntil=0; climbT=0; zoneUntil=0; zoneReadyAt=0; document.body.classList.remove('inzone');
  focusUntil=0; focusReadyAt=0; focusHeard.clear(); medHeld=false; medHurtAt=0;
  me.hv.set(0,0,0); camRoll=0; camDip=0; comboStep=0; swingT=0;
  // stop timers / audio / input state
  clearTimeout(reloadTimer); reloadSfxTimers.forEach(clearTimeout); reloadSfxTimers=[];
  reloading=false; wantFire=false; semiQueued=false; aiming=false; ads=0;
  try{ if(window.speechSynthesis) speechSynthesis.cancel(); }catch(e){}
  // restore the menu presentation
  camera.fov=80; camera.updateProjectionMatrix();
  document.body.classList.remove('playing');
  document.getElementById('crosshair').style.display='none';
  document.getElementById('scope').style.display='none';
  showEliminated(false);
  clearFeed(); clearGroundFires();
  heroGroup.forEach(o=>o.visible=true); gun.visible=false;
  setMenuBackdrop(true);               // the studio, not the map
  setPotions([]);
  pendingRoom = null;
  showScreen('home');
}
document.getElementById('resumeBtn').onclick   = ()=> closePause(true);
document.getElementById('quitBtn').onclick     = quitToMenu;
document.getElementById('exitHud').onclick     = openPause;
document.getElementById('pauseSettings').onclick = ()=>{
  document.getElementById('pause').classList.add('hidden');   // keep paused underneath
  openSettings();
};

let settingsReturnToPlay=false;
function openSettings(){
  settingsReturnToPlay = (gameState==='playing');
  if(settingsReturnToPlay) document.exitPointerLock();
  renderSettingsUI();
  document.getElementById('settings').classList.remove('hidden');
}
function closeSettings(){
  document.getElementById('settings').classList.add('hidden');
  // opened from the pause menu? go back to it rather than straight into the game
  if(paused){ document.getElementById('pause').classList.remove('hidden'); return; }
  if(settingsReturnToPlay && gameState==='playing') lockPointer();
}
document.getElementById('gearBtn').onclick = openSettings;
document.getElementById('setClose').onclick = closeSettings;
document.querySelectorAll('.preset').forEach(p=> p.onclick = ()=> applyPreset(p.dataset.preset));
renderSettingsUI();

/* ---- The deployment terminal ----
   One screen instead of two. Home used to be a splash page with a START
   button that led to a mode screen; both are this now, with the tabs
   swapping what the left column shows and the right column carrying what
   you are about to drop into. The middle is left empty for the 3D operator.

   Everything here is built or relabelled by renderLobbyCards(), which
   applyLang() calls — so a language switch repaints the cards rather than
   leaving yesterday's English sitting in them. */
const byId = id => document.getElementById(id);

/* Which mode PREPARE will start. Remembered, because whoever opens the page
   to shoot at bots usually opens it to shoot at bots again. */
let lobbyMode = (()=>{ try { const m = localStorage.getItem('cx.mode');
                             return (m === 'bots' || m === 'mp') ? m : 'mp'; } catch(e){ return 'mp'; } })();
/* Which arena the MAP card is showing. It is what the practice range
   builds and what CREATE ROOM asks the server for; joining someone
   else's room adopts theirs instead, from `welcome`. */
let pickedMap = (()=>{ try { const m = localStorage.getItem('cx.map');
                             return MAPS[m] ? m : DEFAULT_MAP; } catch(e){ return DEFAULT_MAP; } })();

function renderAgentPick(){
  document.querySelectorAll('#agentRow .agent').forEach(el => el.classList.toggle('on', el.dataset.agent === myAgent));
}
/* The arsenal list is built rather than written into the markup, so the
   weapon names can change language. The right-hand values are mostly keys
   too; the ones that are a KEYBOARD key and a number are not words and stay
   as they are. */
const ARSENAL_ROWS = [
  ['w.rifle','wm.auto'], ['w.sniper','wm.scope'], ['w.shotgun','wm.pellet'],
  ['w.pistol','wm.semi'], ['w.pistolx','wm.semi'],
  ['w.crossbow','wm.fire'], ['w.smoke','wm.tag'],
  ['w.grenade','G · ×2'], ['w.zone','X · 25s'], ['w.blade','wm.combo'],
];
function renderArsenal(){
  const host = byId('arsenalRows'); if(!host) return;
  host.innerHTML = '';
  for(const [nameKey, metaKey] of ARSENAL_ROWS){
    const row = document.createElement('div');
    row.className = 'lb-row';
    const a = document.createElement('span'); a.textContent = t(nameKey);
    const b = document.createElement('b');    b.textContent = metaKey.startsWith('wm.') ? t(metaKey) : metaKey;
    row.append(a, b); host.appendChild(row);
  }
}
/* A plan of the arena, drawn from the SAME data the game builds geometry
   from (maps.js), so the card cannot show a layout the match is not
   playing. Square, because the arena is. */
function drawMapThumb(){
  /* The map's picture (Jack, 2026-11-23: "replace the picture for when
     choosing the map to this"): assets/map-<id>.jpg. The plan is drawn
     underneath regardless and shows whenever there is no picture. */
  /* The PICKED map's cover, not the built one's: the arena is built a beat
     after the click (cardMap.onclick), and keying the picture off it showed
     the old map's cover, or the drawn plan, until the build caught up. */
  const pic = byId('mapPic');
  if(pic){
    const src = 'assets/map-' + mapById(pickedMap).id + '.jpg';
    /* The cover art carries the map's name, so the MAP / name row under it
       is hidden while a picture shows (Jack, 2026-11-30: "remove the words
       below the map since the map already stated the name"); a map with no
       picture keeps the row under its drawn plan. */
    const row = document.querySelector('#cardMap .lb-maprow');
    if(pic.dataset.src !== src){ pic.dataset.src = src; pic.hidden = true; if(row) row.hidden = false;
      pic.onload = () => { pic.hidden = false; if(row) row.hidden = true; };
      pic.onerror = () => { pic.hidden = true; if(row) row.hidden = false; }; pic.src = src; }
  }
  const c = byId('mapThumb'); if(!c || typeof currentMap === 'undefined' || !currentMap) return;
  const g = c.getContext('2d'), W = c.width, H = c.height, A = currentMap.arena;
  const s = Math.min(W, H) / (A * 2) * 0.92;
  const px = x => W/2 + x*s, pz = z => H/2 + z*s;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0e0a0c'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1;
  g.strokeRect(px(-A), pz(-A), A*2*s, A*2*s);
  for(const b of currentMap.boxes){
    /* Walls crimson, crates orange, plant white. A casing's 'hidden' steps
       are drawn faint: three of them sit on one pedestal, and at full
       strength the stack read as a solid white bar. */
    g.fillStyle = b.mat === 'crate' ? 'rgba(255,154,90,.6)'
                : (b.mat === 'block' || b.mat === 'firewall') ? 'rgba(255,45,74,.5)'
                : b.mat === 'hidden' ? 'rgba(255,255,255,.13)'
                : 'rgba(255,255,255,.34)';
    g.fillRect(px(b.x - b.w/2), pz(b.z - b.d/2), b.w*s, b.d*s);
  }
  const rs = currentMap.resupply || { x:0, z:0 };
  g.strokeStyle = 'rgba(39,255,158,.85)'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(px(rs.x), pz(rs.z), 5*s, 0, Math.PI*2); g.stroke();
}
function renderLobbyCards(){
  if(!byId('agentName')) return;
  const bots = lobbyMode === 'bots';
  byId('agentName').textContent = (AGENTS[myAgent] || AGENTS.aseed).name;
  byId('agentKit').textContent  = t(myAgent + '.kit');
  agentBars();
  byId('modeName').textContent  = t(bots ? 'mode.bots' : 'mode.mp');
  byId('modeSub').textContent   = t(bots ? 'mode.bots.sub' : 'mode.mp.sub');
  byId('mapName').textContent = mapById(pickedMap).name;
  renderAgentPick(); renderArsenal(); drawMapThumb();
}

/* The agent card's bars (the restyle, Jack's picture, 2026-12-05): one row per
   ability key, V / G / X, with its icon and how often it comes back - a full
   bar is a cooldown of 8s or less, a 40s cooldown is a fifth. Real numbers
   from the AGENTS page's kit (agentKit, pages.js), which loads later: until
   then, and for anything without a cooldown, the bar is full. */
function agentBars(){
  const el = byId('agentBars'); if (!el) return;
  const kit = (typeof agentKit === 'function') ? agentKit(myAgent) : [];
  el.innerHTML = kit.filter(r => r.k !== 'P').map(r => {
    const cd = parseFloat(r.cd), f = cd > 0 ? Math.max(0.12, Math.min(1, 8 / cd)) : 1, ic = (typeof AG_ICON !== 'undefined' && AG_ICON[r.id]) || 'cd-fire';
    return `<div title="${r.k} · ${r.name}${cd > 0 ? ' · ' + r.cd + 's' : ''}"><img src="assets/${ic}.png" alt=""><i><em style="width:${Math.round(f * 100)}%"></em></i></div>`;
  }).join('');
}
/* Tabs. The left column is four panes and only one is on. */
function showTab(name){
  document.querySelectorAll('#lbTabs .lb-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.lb-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === name));
}
document.querySelectorAll('#lbTabs .lb-tab').forEach(b => b.onclick = ()=>{ showTab(b.dataset.tab); Sfx.swap(); });
/* Tab cycles them, which is what the footer claims. Guarded on the home
   screen and on not typing, since the callsign box lives in a tab. */
addEventListener('keydown', e=>{
  if(gameState !== 'home' || e.code !== 'Tab') return;
  if(typeof typingInField === 'function' && typingInField(e.target)) return;
  e.preventDefault();
  const tabs = [...document.querySelectorAll('#lbTabs .lb-tab[data-tab]')];   // AGENTS / WEAPONS are pages (pages.js), not panes
  const i = tabs.findIndex(b => b.classList.contains('on'));
  showTab(tabs[(i + 1) % tabs.length].dataset.tab);
  Sfx.swap();
});

/* The agent picker lives in the OPERATORS tab now. The choice is remembered
   and locked once you drop in — startPlay reads it, and the server takes it
   from the handshake and never again. */
document.querySelectorAll('#agentRow .agent').forEach(el => el.onclick = ()=>{
  myAgent = el.dataset.agent;
  try{ localStorage.setItem('cx.agent', myAgent); }catch(e){}
  setHeroLook(myAgent);                     // the podium wears the agent you picked
  renderLobbyCards(); Sfx.swap();
});
byId('cardAgent').onclick = ()=> showTab('operators');
byId('cardMode').onclick  = ()=>{
  lobbyMode = (lobbyMode === 'mp') ? 'bots' : 'mp';
  try{ localStorage.setItem('cx.mode', lobbyMode); }catch(e){}
  renderLobbyCards(); Sfx.swap();
};
let cardMapBuildT = 0;
/* every map's cover, fetched once at load, so switching shows it at once */
for (const id of MAP_IDS){ const im = new Image(); im.src = 'assets/map-' + id + '.jpg'; }
byId('cardMap').onclick   = ()=>{
  /* With one map in the list the card has nothing to cycle TO: without this
     it rebuilds the same arena and plays the swap sound, which reads as a
     broken button rather than as "there is only one map". */
  if (MAP_IDS.length < 2) return;
  const i = MAP_IDS.indexOf(pickedMap);
  pickedMap = MAP_IDS[(i + 1) % MAP_IDS.length];
  try{ localStorage.setItem('cx.map', pickedMap); }catch(e){}
  /* The card changes FIRST and the arena is built a beat later, behind
     the menu (Jack, 2026-11-30: switching maps was slow and sometimes
     showed the game's map instead of the cover). Building it synchronously
     in the click froze the page for the 2-3s a build takes before the new
     cover could even be drawn. It is still built here, not at PREPARE, so
     its light can bake while you are on the menu. */
  renderLobbyCards(); Sfx.swap();
  if (typeof partySettings === 'function') partySettings();   // the party (if you lead it) follows the menu's map (2026-12-07)
  clearTimeout(cardMapBuildT);
  cardMapBuildT = setTimeout(() => ensureMap(pickedMap), 120);
};
byId('prepareBtn').onclick = ()=>{
  if(lobbyMode === 'bots') startPlay('bots'); else openLobby();
};
document.querySelectorAll('#langSw button').forEach(b => b.onclick = ()=>{ setLang(b.dataset.lang); Sfx.swap(); });
/* The UID chip is the reconnect token's tail — the id the server already
   knows you by, rather than a number invented for the screen. */
byId('uidVal').textContent = clientToken().slice(-4).toUpperCase();
/* How many people are in rooms right now. The same warm-up request the
   lobby makes at page load answers this, so it costs nothing extra. */
function setOnline(d){
  const n = byId('lbOnline'), dot = byId('lbDot'); if(!n) return;
  if(!d){ n.textContent = '—'; dot.classList.add('off'); return; }
  n.textContent = (d.rooms || []).reduce((a, r) => a + (r.players || 0), 0);
  dot.classList.remove('off');
}
renderLobbyCards();

/* ---- Room browser ----
   Multiplayer no longer connects straight away: you pick a room first. The
   listing comes over plain HTTP so it works before any socket exists. */
let pendingRoom = null;              // the room startPlay('mp') should join
function showScreen(id){
  for(const s of ['home','lobby']) document.getElementById(s).classList.add('hidden');
  const bn = document.getElementById('banner'); if(bn) bn.style.display = 'none';   // "WAITING FOR AN OPPONENT" is for inside a room only (Jack, 2026-12-03)
  if(id) document.getElementById(id).classList.remove('hidden');
}
function lobbySay(msg, good){
  const el = document.getElementById('lobbyMsg');
  el.textContent = msg || ''; el.style.color = good ? '#27ff9e' : '#ff9a5a';
}
function openLobby(){
  gameState = 'lobby'; showScreen('lobby');
  lobbySay('');
  if(typeof partyOpen === 'function') partyOpen();          // the party lobby (party.js)
  refreshRooms();
}
/* The game server sleeps when nobody is playing, and the first request can
   take the best part of a minute to come back. Two things follow.

   One: start knocking as soon as the page loads, not when they click
   Multiplayer. Reading the menu and picking a mode is free time the wake-up
   can happen in, and often it is awake before they ask.

   Two: say which it is. "No rooms yet" during a cold start describes a game
   nobody plays; "Waking the server — 12s" describes a wait that ends. The
   in-flight request is shared rather than re-fired, or hitting REFRESH
   queues another 60-second wait behind the first. */
const warm = { state:'cold', since:0, p:null };
function warmServer(again){
  if(warm.p && !again && warm.state !== 'cold') return warm.p;
  warm.state = 'waking'; warm.since = performance.now();
  warm.p = fetch(mpUrl('/rooms'), { cache:'no-store' })
    .then(r => r.json())
    .then(d => { warm.state = 'up'; return d; })
    .catch(e => { warm.state = 'cold'; throw e; });
  return warm.p;
}
addEventListener('load', ()=>{ warmServer().then(d => setOnline(d)).catch(()=> setOnline(null)); });

async function refreshRooms(){
  const host = document.getElementById('roomList');
  if(!host) return warmServer().then(d => setOnline(d)).catch(()=>{});   // the lobby has no room list now (party.js); still keep the count fresh
  const cold = warm.state !== 'up';
  const p = warmServer(!cold);          // awake: ask again. cold: join the knock already going
  let tick = null;
  if(cold){
    const t0 = warm.since;
    const say = ()=>{ host.innerHTML = '<div class="empty">Waking the server — '
      + Math.round((performance.now() - t0)/1000) + 's.<br>'
      + 'It sleeps when nobody is playing. The practice range is ready now.</div>'; };
    say(); tick = setInterval(say, 1000);
  } else host.innerHTML = '<div class="empty">Loading…</div>';
  let data;
  try { data = await p; }
  catch(e){ clearInterval(tick);
            host.innerHTML = '<div class="empty">Could not reach the server.</div>'; return; }
  clearInterval(tick);
  const list = data.rooms || [];
  if(!list.length){
    host.innerHTML = '<div class="empty">No rooms yet — Quick Play opens one, '
                   + 'or create a room and share the code.</div>';
    return;
  }
  host.innerHTML = '';
  for(const r of list){
    const full = r.players >= r.max;
    const row = document.createElement('div');
    row.className = 'roomrow' + (full ? ' full' : '');
    const phase = r.phase === 'live' ? 'ROUND ' + r.round
                : r.phase === 'waiting' ? 'WAITING'
                : r.phase === 'paused' ? 'PAUSED' : 'BUY WINDOW';
    row.innerHTML = '<span class="rid' + (r.named ? ' code' : '') + '">' + esc(r.id) + '</span>'
      + '<span class="rmeta"><span class="rn">' + r.players + '/' + r.max + '</span> · ' + phase
      + (r.mapName ? ' · <span class="rmap">' + esc(r.mapName) + '</span>' : '') + '</span>';
    if(!full) row.onclick = ()=> (typeof partyGoto === 'function' ? partyGoto(r.id) : joinRoom(r.id));   // the party goes too
    host.appendChild(row);
  }
}
function joinRoom(id){ pendingRoom = id; startPlay('mp'); }
/* Bounced out of a room: back to the browser with the reason, rather than
   all the way to the main menu. */
function backToLobby(msg){
  pendingRoom = null;
  gameState = 'lobby'; showScreen('lobby');
  if(typeof partyOpen === 'function') partyOpen();
  refreshRooms(); lobbySay(msg);
}
/* The lobby's buttons are party.js's now (the multiplayer lobby, 2026-12-03). */

/* The nearest point to (x, z) where a standing player overlaps nothing:
   no box from the floor to head height within the body's radius (plus a
   margin). Rings of 1m outward, 16 bearings each, up to 40m. */
function clearSpawnSpot(x, z){
  const rects = (typeof currentMap !== 'undefined' && currentMap) ? mapRects(currentMap) : [];
  const R = (me.radius || 0.4) + 0.15, A = ARENA - 3;
  const free = (px, pz) => Math.abs(px) < A && Math.abs(pz) < A && mapInBounds(currentMap, px, pz, 1) &&
    !rects.some(r => r.miny < 1.9 && r.maxy > 0.05 && px > r.minx - R && px < r.maxx + R && pz > r.minz - R && pz < r.maxz + R);
  if (free(x, z)) return [x, z];
  for (let d = 1; d <= 40; d++) for (let k = 0; k < 16; k++){
    const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (free(px, pz)) return [px, pz];
  }
  return [x, z];
}
/* ---- The loading screen (2026-12-04) ----
   Jack: "add a feature where by there is a loading screen before entering
   the game, like saltline, and player only comes in when finish loading
   completely". Saltline's #boot: a dark page, the name, one line saying
   what it is doing and a thin bar, faded out after the first frames are
   drawn. Here PREPARE / a room join puts it up, then: build the map, finish
   its light bake in slices (litBakeAwait - before this, entering finished
   the bake in one go and the page froze), the PAC-9 model, and in a match
   the server's welcome (and its map, if it differs). Then a few frames are
   drawn BEHIND the screen, so shaders compile and textures upload there and
   not in your first second of play. Only then does it lift. While it is up
   nothing moves you: no input, no movement (`playLoading`, input.js and
   loop.js). The click that started it is the only gesture there is, so
   sound and the mouse lock are taken from it straight away. Esc goes back. */
let playLoading = false, loadGen = 0;
function loadSay(key, frac, extra){
  const m = document.getElementById('loadMsg'), f = document.getElementById('loadFill');
  if (m) m.textContent = t(key) + (extra || '');
  if (f && frac != null) f.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
}
function loadFrame(){ return new Promise(r => requestAnimationFrame(() => r())); }
function loadShow(on){
  const el = document.getElementById('loadScreen'); if (!el) return;
  if (on){ el.hidden = false; void el.offsetWidth; el.classList.remove('done'); }
  else { el.classList.add('done'); setTimeout(() => { if (!playLoading) el.hidden = true; }, 650); }
}
function loadCancel(){ if (!playLoading) return; playLoading = false; loadGen++; loadShow(false); }
function startPlay(mode){
  if (playLoading) return;
  const gen = ++loadGen; playLoading = true;
  Sfx.resume(); lockPointer();                 // both need the click itself
  const f = document.getElementById('loadFill'); if (f) f.style.width = '0%';
  loadShow(true); loadSay('load.map', 0.03);
  loadRun(mode, gen);
}
async function loadRun(mode, gen){
  const live = () => playLoading && gen === loadGen;
  await loadFrame(); await loadFrame();        // the screen is painted before the heavy work starts
  if (!live()) return;
  try {
    if (mode === 'bots') ensureMap(pickedMap);
    loadSay('load.light', 0.1);
    await litBakeAwait(p => { if (live()) loadSay('load.light', 0.1 + p * 0.6); });
    if (!live()) return;
    loadSay('load.kit', 0.72);
    await Promise.race([pac9Ready, new Promise(r => setTimeout(r, 15000))]);
    if (!live()) return;
    startPlayNow(mode);
    if (mode === 'mp'){
      const t0 = performance.now();
      while (live() && !myId){               // a sleeping server takes 30-60s to wake
        const s = Math.floor((performance.now() - t0) / 1000);
        loadSay('load.server', 0.78, s >= 3 ? '  ' + s + 's' : '');
        await new Promise(r => setTimeout(r, 250));
      }
      if (!live()) return;
      loadSay('load.light', 0.84);           // the room's map, if it was not the one built
      await litBakeAwait(p => { if (live()) loadSay('load.light', 0.84 + p * 0.06); });
      if (!live()) return;
    }
    loadSay('load.warm', 0.92);
    for (let i = 0; i < 5; i++) await loadFrame();
  } catch (e) { console.error('[load]', e); }
  if (!live()) return;
  loadSay('load.ready', 1);
  playLoading = false; loadShow(false);
  if (!pointerLocked) lockPointer();          // refused without a fresh click; clicking the view locks it
}
/* At page open (2026-12-04, Jack: the lobby was slow - "just add a
   loading page before it"). index.html shows #loadScreen from the first
   paint, so it covers the scripts loading; loop.js calls this last. It
   waits for the menu world's light bake (the per-mesh pass is ~7s of work
   on the works map, and in slices behind a live menu it still stuttered)
   and the PAC-9, draws a few frames behind the screen, then lifts. */
async function bootLoad(){
  const el = document.getElementById('loadScreen'); if (!el) return;
  try {
    loadSay('load.light', 0.1);
    await litBakeAwait(p => { if (!playLoading) loadSay('load.light', 0.1 + p * 0.75); });
    loadSay('load.kit', 0.88);
    await Promise.race([pac9Ready, new Promise(r => setTimeout(r, 15000))]);
    loadSay('load.warm', 0.95);
    for (let i = 0; i < 4; i++) await loadFrame();
  } catch (e) { console.error('[boot]', e); }
  el.classList.remove('boot');
  if (playLoading) return;                    // PREPARE already took the screen over
  loadSay('load.ready', 1);
  loadShow(false);
}
function startPlayNow(mode){
  gameMode = mode; gameState='playing';
  warmTracers();                     // compile the tracer now, not on the first shot (effects.js)
  showScreen(null);
  document.body.classList.add('playing');
  document.getElementById('crosshair').style.display='block';
  document.getElementById('board').style.display = (mode==='mp') ? 'block' : 'none';
  document.getElementById('banner').style.display = 'none';
  document.getElementById('feed').style.display  = (mode==='mp') ? 'block' : 'none';
  Sfx.resume();                       // unlock audio (browsers require a user gesture)
  if(window.speechSynthesis) speechSynthesis.getVoices();   // warm up voice list
  /* The range is entirely client-side, so it just builds what you picked.
     Multiplayer ignores this and takes the room's map from `welcome`. */
  if(mode === 'bots') ensureMap(pickedMap);
  heroGroup.forEach(o=>o.visible=false); gun.visible=true;
  setMenuBackdrop(false);              // out of the studio, into the map
  const nm = callsignName() || (mode==='bots'?'You':'Player');
  /* TxF only while the code is in the CALLSIGN box (txf.js) */
  if(myAgent === 'txf' && !txfUnlocked()){ myAgent = 'aseed'; try{ localStorage.setItem('cx.agent', myAgent); }catch(e){} }
  // reset player + weapons
  /* z=44 is a corner of Foundry and the WALL of anything smaller, so the
     spawn is clamped to the arena actually standing. */
  me.x=0; me.z=Math.min(44, ARENA-8);
  if(currentMap && currentMap.spawn){ me.x=currentMap.spawn.x; me.z=currentMap.spawn.z; }   // a map may name its own (绿洲镇)
  me.feetY=0; me.eyeH=1.7; me.stance='stand'; me.vy=0; me.hp=maxHp(); me.alive=true; me.ladder=null; txfReset(); myFlasks=0; armorReset();   // a fresh go carries no potions, no armor
  /* ...and then moved to the nearest spot where nothing stands (2026-11-22).
     Jack: "every time when i enter the game i am pushed or moved a
     distance". On the power station (0, 44) is inside the turbine hall's
     corner tower, so the collision shoved you out on the first frame. The
     search runs over the same boxes the movement does, in rings of 1m. */
  { const p = clearSpawnSpot(me.x, me.z); me.x = p[0]; me.z = p[1]; }
  me.hv.set(0, 0, 0);
  weaponAmmo = WEAPONS.map(w=>({ mag:w.magMax, reserve:w.reserveMax }));
  currentWeapon = mode==='mp' ? 0 : practiceGuns[0]; weaponHolders.forEach((h,i)=>h.visible=i===currentWeapon);   // the range: your first carried gun
  reloading=false; clearTimeout(reloadTimer); aiming=false; ads=0; semiQueued=false; paused=false;
  camera.fov=80; camera.updateProjectionMatrix();
  localKills=0;
  dashT=0; dashCdUntil=0; climbT=0; zoneUntil=0; zoneReadyAt=0; focusUntil=0; focusReadyAt=0; focusHeard.clear(); medHeld=false; configureTiles();   // the agent is locked from here
  if(myAgent === 'txf') switchWeapon(MINIGUN);        // TxF holds his own minigun, never a bought gun
  updateHUD();
  if (mode==='mp'){ connectMP(nm); document.getElementById('status').textContent=t('status.connecting'); }
  else { spawnLocalBots(8); document.getElementById('status').textContent=t('status.offline'); }
  lockPointer();
}

/* Which room to join. Without one the server drops you into the first with a
   free slot; with one you and your friends land together. Taken from the URL
   (?room=foo) so a link is all it takes to share. */
function roomCode(){
  if(pendingRoom) return pendingRoom;
  try { return new URLSearchParams(location.search).get('room') || null; }
  catch(e){ return null; }
}

/* Identifies this browser across reconnects so the server can hand back the
   rounds we had already won. The socket id is no good for that — it is new
   every connection — and names are not unique (two tabs are both "Player"). */
function clientToken(){
  let t = null;
  try { t = localStorage.getItem('bs_tok'); } catch(e){}
  if(!t){ t = 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36);
          try { localStorage.setItem('bs_tok', t); } catch(e){} }
  return t;
}

/* ---- Multiplayer networking ---- */
function connectMP(name){
  roomWasFull = false; lastTp = -1;
  /* Never stack connections. io() happily opens a second socket, and the
     server counts it as a whole extra player that nothing will ever clean up
     — one tab, two people in the match. Entering multiplayer twice without
     quitting in between (a double-click on the card will do it) was enough. */
  if(socket){ try{ socket.disconnect(); }catch(e){} socket=null; }
  const pv = (typeof PT !== 'undefined' && PT.view) ? PT.view : null;
  const opts = { auth: { tok: clientToken(), room: roomCode(), agent: myAgent,
                         mode: (pv && pv.mode) || (typeof PT !== 'undefined' && PT.mode) || 'duel', map: (pv && pv.map) || pickedMap, party: pv ? pv.code : undefined,
                         txf: myAgent === 'txf' ? document.getElementById('nameInput').value : undefined } };
  socket = MP_SERVER ? io(MP_SERVER, opts) : io(opts);
  socket.on('connect', ()=>{ connected=true; document.getElementById('status').textContent='connected'; socket.emit('state',{name}); });
  socket.on('disconnect', ()=>{ connected=false;
    document.getElementById('status').textContent = roomWasFull ? 'room full' : 'disconnected'; });
  /* The room is capped. The server turns the extra player away rather than
     letting them join an invisible sixth slot, so say so plainly and put
     them back on the menu instead of leaving them staring at an empty
     arena. The disconnect that follows must not look like a dropout. */
  socket.on('full', d=>{
    const max = (d && d.max) || 5;
    roomWasFull = true;
    quitToMenu();
    backToLobby((d && d.code)
      ? 'Room ' + d.code + ' is full (' + max + ' max). Pick another.'
      : 'That room is full (' + max + ' max). Pick another.');
  });
  /* A code with no room behind it — a typo, or a link to a room that has
     since emptied and been retired. Codes come from Create Room; typing one
     does not conjure a room, or every typo would strand you alone in a
     brand new one. */
  socket.on('nosuchroom', d=>{
    roomWasFull = true;                      // same flag: this is not a dropout
    quitToMenu();
    backToLobby('No room "' + ((d && d.code) || '') + '". Check the code.');
  });
  socket.on('welcome', d=>{ myId=d.id; me.x=d.spawn.x; me.z=d.spawn.z;
    /* Prices, slot lists and the caps used to ride in every snapshot, 30
       times a second, despite never changing. They come once now. An older
       server sends none of this, in which case the defaults stand. */
    myRoom = d.room || null;
    roomMode = d.mode === 'mission' ? 'mission' : 'duel'; myTeam = d.team || null;
    /* The server names the arena it is simulating; build that one before
       anything else reads geometry, or the collision you get is the map
       the page happened to load with. A no-op when it already matches. */
    if (d.map) ensureMap(d.map);
    if(d.prices)     shopPrices = d.prices;
    if(d.resupply)   RESUPPLY   = d.resupply;
    if(d.mainSlots)  MAIN_SLOTS = d.mainSlots;
    if(d.sideSlots)  SIDE_SLOTS = d.sideSlots;
    if(d.maxPlayers) roomMax    = d.maxPlayers;
    if(d.maxMain)    MAX_MAIN   = d.maxMain;
    if(d.maxSide)    MAX_SIDE   = d.maxSide;
    if(d.winsNeeded) winsNeeded = d.winsNeeded;
    updateRoomHUD();
  });
  /* The roster and the slow-moving numbers. Sent only when they change, and
     always before the first frame that refers to a slot. */
  socket.on('meta', m=>{ lastMeta = m; });
  /* Ammunition is the server's. We keep a local copy purely so the HUD can
     tick down the instant you fire, and take the server's word whenever it
     speaks — which is after every shot, buy and resupply. */
  socket.on('ammo', d=>{
    if(!weaponAmmo[d.slot]) return;
    weaponAmmo[d.slot].mag = d.mag; weaponAmmo[d.slot].reserve = d.reserve;
    updateHUD();
  });
  /* Where the potions are. Sent on a round start and on join, not every
     tick — only whether each is still there changes, and that rides in the
     snapshot as a single byte. */
  socket.on('potions', d=> setPotions((d && d.at) || []));
  socket.on('mission', d=> { if (typeof missionFromServer === 'function') missionFromServer(d); });
  socket.on('hdoors', d=> { if (typeof hdoorApply === 'function') hdoorApply(d); });
  socket.on('run', d=> { if (typeof runFromServer === 'function') runFromServer(d); });
  socket.on('npcheal', d=> { if (typeof npcHealFx === 'function') npcHealFx(d); });   // a Haavk medic at work   // the mission run: timer, extracts, results (mission.js)   // 绿洲镇 (mission.js)
  socket.on('healed', d=>{
    me.hp = d.hp; updateHUD(); Sfx.swap();
    toast('+' + d.heal + ' HEALTH' + (d.nth > 1 ? '  \u00b7  POTION ' + d.nth : ''));
  });
  /* Bounce the server's clock back so it can measure our round trip — that
     number is what lag compensation rewinds shots by. */
  socket.on('ping2', t=> socket.emit('pong2', t));
  socket.on('snapshot', frame=>{
    /* socket.io hands binary over as an ArrayBuffer in the browser and as a
       typed array/Buffer elsewhere; an object means an older JSON server. */
    const raw = (frame instanceof ArrayBuffer) ? frame
              : (frame && frame.buffer instanceof ArrayBuffer)
                ? frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength)
                : null;
    const s = raw ? decodeSnapshot(raw) : frame;
    if(s) onSnapshot(s);                 // null until the roster has landed
  });
  /* Someone else firing: the tracer, and now the report, placed where they
     are. It used to be a silent line across the room. */
  socket.on('shot', d=>{
    addTracer(new THREE.Vector3(d.ox,d.oy,d.oz), new THREE.Vector3(d.dx,d.dy,d.dz), d.len);
    if(d.w === 'mg') Sfx.minigun({ x:d.ox, z:d.oz });       // TxF's minigun
    else if(d.f && WEAPONS[d.w]) Sfx.shoot(WEAPONS[d.w], { x:d.ox, z:d.oz });
  });
  /* Only your own hits get a marker. `impact` reaches the whole room, and
     marking all of them showed you other people's fights and your own
     wounds. Bolts and the blade send no zone, so a bolt's is rebuilt from
     its head flag — its two hitboxes are exactly head and body. */
  socket.on('impact', d=>{
    if(!d || d.by !== myId) return;
    const zone = d.zone || (d.fire ? (d.head ? 'head' : 'torso') : undefined);
    hitmark(zone); Sfx.hit(zone);              // a match had no hit sound at all
  });
  socket.on('hurt', d=>{ if(d){ hurtFrom(d.x, d.z); Sfx.hurt(); } });
  /* Blast's Air Charge (aircharge.js): someone's in flight, a burst, and being thrown by one */
  socket.on('acfly', d=> onAcFly(d));
  socket.on('acburst', d=> onAcBurst(d));
  socket.on('acknock', d=> onAcKnock(d));
  socket.on('acshock', d=> onAcShock(d));
  socket.on('groundfire', d=> spawnGroundFire(d.x, d.y||0, d.z, d.r ? { r:d.r, ms:d.ms } : null, d.from !== undefined ? d.from : (d.y||0)));
  /* TxF: refused, his timers, everyone's beams, teleports and pulses */
  socket.on('txfno', d=> onTxfRefused(d));
  socket.on('txfjoin', ()=> toast(t('txf.joined')));
  socket.on('txf', d=> onTxfTimers(d));
  socket.on('teleno', ()=> onTeleRefused());
  socket.on('telefx', d=> onTeleFx(d));
  socket.on('lasers', list=> onLasers(list));
  socket.on('pulsefx', d=> onPulseFx(d));
  socket.on('pulse', d=> onPulseSeen(d));
  socket.on('pulsed', d=> onPulsed(d));
  socket.on('txfboom', d=> onTxfBoom(d));
  socket.on('infernofx', d=> onInfernoFx(d));
  socket.on('arcburstfx', d=> onArcBurstFx(d));
  socket.on('arcslashfx', d=> { if(d && d.by !== myId) Sfx.arcSlash({ x:d.x, z:d.z }); });
  socket.on('txflaunch', d=> { if(d && d.by !== myId) Sfx.txfLaunch({ x:d.x, z:d.z }); });
  /* Salvo: everyone's barrage warning, and his own timers and missile id */
  socket.on('barrage', d=> onBarrage(d));
  socket.on('salvo', d=> onSalvoTimers(d));
  /* 德穆兰 (dm.js) */
  socket.on('dm', d=> onDmTimers(d));
  socket.on('dmseen', d=> onDmSeen(d));
  socket.on('danger', d=> onDanger(d));
  socket.on('dmpulsefx', d=> dmPulseFx(d));
  socket.on('dmmiss', ()=> { toast(t('dm.nomark')); Sfx.empty(); });
  socket.on('missile', d=> onMissileStart(d));
  socket.on('smoke', d=> spawnSmoke(d.x, d.y||0, d.z, d.by));
  // the server decides the cash; ammo is ours to refill
  // somebody took the round's cash — tell everyone, and grey out the ring
  socket.on('claimed', d=>{
    if(d && d.name) toast(`${d.name.toUpperCase()} TOOK THE $${d.cash}`);
  });
  socket.on('resupply', d=>{
    /* The ammo is one player every 30s now, so walking in does not always
       give you any — say so rather than playing the sound and changing
       nothing. The cash is separate and still one per round. */
    const gotAmmo = !d || d.ammo !== false;
    if(gotAmmo){
      refillAllWeapons();
      /* the server refilled only the guns you OWN, so mirror exactly that */
      for(const a of (d && d.ammoNow) || [])
        if(weaponAmmo[a.slot]){ weaponAmmo[a.slot].mag = a.mag; weaponAmmo[a.slot].reserve = a.reserve; }
      updateHUD(); Sfx.swap();
    }
    if(d && d.cash) toast(gotAmmo ? `RESUPPLIED  +${d.cash}` : `+${d.cash}  ·  AMMO IN ${d.in}s`);
    else toast(gotAmmo ? 'RESUPPLIED' : `AMMO IN ${d.in}s`);
  });
  socket.on('ammotaken', d=>{
    if(d && d.name && d.name !== (callsignName()||'Player'))
      toast(`${d.name.toUpperCase()} TOOK THE AMMO`);
  });
  /* loot (2026-12-04): a Haavk soldier or TxF you downed paid you (server.js LOOT) */
  socket.on('loot', d=>{ myMoney = d.money; toast('+$' + d.amt + '  ·  ' + (d.from === 'boss' ? 'TxF' : d.from === 'hamke' ? '哈姆克' : 'HAAVK SOLDIER')); Sfx.swap(); if(armoryOpen) renderArmory(); });
  socket.on('armor', d=>{ if(d) armorMsg(d); });   // armor plates bought, put on, shot off (server.js ARMOR)
  socket.on('flasks', d=>{                    // a health potion bought, drunk, or the run's reset (server.js FLASK)
    myFlasks = d.n || 0; if (d.money != null) myMoney = d.money;
    if (d.hp != null){ me.hp = d.hp; updateHUD(); toast('+' + d.heal + ' HEALTH  ·  POTION'); flaskFx(); } else if (d.money != null) Sfx.swap();
    flaskHud(); if (armoryOpen) renderArmory();
  });
  socket.on('bought', d=>{ myMoney=d.money; myGuns=(d.guns||[]).slice(); Sfx.swap();
    refillWeapon(d.slot);              // you paid for it, it comes loaded
    if(d.mag !== undefined && weaponAmmo[d.slot])
      { weaponAmmo[d.slot].mag = d.mag; weaponAmmo[d.slot].reserve = d.reserve; }
    reloading=false; clearTimeout(reloadTimer);
    switchWeapon(d.slot); updateHUD(); if(armoryOpen) renderArmory(); });
  // the server wipes fire, smoke and arrows between rounds — follow it, or
  // last round's pools keep burning on screen over the new one
  /* Silvars: the robots, what they do, his cooldowns, and Linked Sight */
  socket.on('robots', list=>onRobots(list));
  socket.on('robotfx', d=>onRobotFx(d));
  socket.on('silv', d=>onSilvTimers(d));
  /* 信标 (beacon.js): his timers, the hook, the stun bomb, the daze, the recall */
  socket.on('beacon', d=>onBeaconTimers(d));
  socket.on('bhooked', d=>onBHooked(d));
  socket.on('bhookfx', d=>onBHookFx(d));
  socket.on('bhookoff', d=>onBHookOff(d));
  socket.on('bstunfx', d=>onBStunFx(d));
  socket.on('daze', d=>onBDaze(d));
  socket.on('brecallfx', d=>onBRecallFx(d));
  socket.on('bgone', d=>onBGone(d));
  /* 曼巴 (mamba.js): his timers, the darts, the poison and healing, the smoke, the boots */
  /* 信标 (ghost.js): his timers, the smoke, the spikes, who they are in and out of */
  socket.on('ghost', d=>onGhost(d));
  socket.on('gsmokefx', d=>ghCloud(d));
  socket.on('gspikefx', d=>onGSpikeFx(d));
  socket.on('gspiked', d=>onGSpiked(d));
  socket.on('gfree', d=>onGFree(d));
  socket.on('mamba', d=>onMamba(d));
  socket.on('mdartfx', d=>onMDartFx(d));
  socket.on('mpoison', d=>onMPoison(d));
  socket.on('mheal', d=>onMHeal(d));
  socket.on('mgiddy', d=>onMGiddy(d));
  socket.on('msmokefx', d=>mbCloud(d));
  socket.on('mboostfx', d=>onMBoostFx(d));
  /* 深蓝 (sineva.js): his timers, the walls, the blows, who hit him */
  socket.on('sineva', d=>onSineva(d));
  socket.on('swalls', list=>svOnWalls(list));
  socket.on('swallhit', d=>onSWallHit(d));
  socket.on('sguard', d=>onSGuard(d));
  socket.on('sblow', d=>onSBlow(d));
  socket.on('ssense', d=>onSSense(d));
  socket.on('spunch', d=>onSPunch(d));
  socket.on('sroar', d=>onSRoar(d));
  /* 加尼耶 (garnier.js): his timers, what his flare found, an EMP mine on you */
  socket.on('garn', d=>onGarn(d));
  socket.on('gmark', d=>onGMark(d));
  socket.on('gemped', d=>onGEmped(d));
  /* 典狱长 (warden.js): his timers, the collar's flight and end, the slows and burns done to me, Enhance, the beam */
  socket.on('warden', d=>onWarden(d));
  socket.on('wcfly', d=>{ if(d && d.by !== myId) wdCollarFly(d.id, d.by, new THREE.Vector3(d.x,d.y,d.z), new THREE.Vector3(d.dx,d.dy,d.dz)); });
  socket.on('wcturn', d=>onWcTurn(d));
  socket.on('wcend', d=>onWcEnd(d));
  socket.on('wslow', d=>onWSlow(d));
  socket.on('wshock', d=>onWShock(d));
  socket.on('wburn', d=>onWBurn(d));
  socket.on('wragefx', d=>onWRageFx(d));
  socket.on('wbeam', d=>onWBeam(d));
  socket.on('fell', ()=>{ dmgFlash(); });          // the server's fall damage; the landing already thudded
  socket.on('linked', list=>onLinked(list));
  socket.on('fieldclear', ()=>{
    clearGroundFires(); clearSmoke(); mbCure(); mbClearField(); ghCure(); ghClearField(); wdCure(); wdClearField(); gnFieldClear(); svCure(); svClearField(); clearRobots(); linkedNow.clear();
    for(const [id,m] of arrowGfx){ scene.remove(m); disposeTree(m); }
    arrowGfx.clear();
    for(const o of others.values()){ clearBurnFx(o); clearMark(o); }
  });
  socket.on('kill', d=>{ addFeed(d); if(d && d.byId === myId){ Sfx.kill(); creditKill(); } });
  socket.on('boom', d=>{ if(d) boom(d.x, d.y || 0, d.z, d.fx); });
  /* The server's answer to X as Blast: the zone's timers, or a refusal that
     still tells us when it will be ready. */
  /* Aseed's G: its timers from the server, or a refusal saying when. A kill
     during it comes back here too, with G ready and the new hp. */
  socket.on('focus', d=>{
    const now = performance.now();
    focusUntil = now + ((d && d.ms) || 0);
    focusReadyAt = now + ((d && d.readyIn) || 0);
    if(d && d.kill){ if(d.hp != null){ me.hp = d.hp; updateHUD(); } focusKillFx(); }
    else if(d && d.ms) Sfx.zone(); else Sfx.empty();
  });
  socket.on('fHeard', d=>{ if(d && d.id) focusHeard.set(d.id, performance.now() + FOCUS.heardMs); });
  socket.on('zone', d=>{
    const now = performance.now();
    zoneUntil = now + ((d && d.ms) || 0);
    zoneReadyAt = now + ((d && d.readyIn) || 0);
    if(d && d.ms) Sfx.zone(); else Sfx.empty();
  });
}
/* The eliminated banner: loud for a moment, then it gets out of the way so
   you can actually watch the rest of the round. */
let eliminatedTimer = 0;
/* ---- Spectating ----
   Death is elimination: you are out until the round ends, which can be a
   minute of looking at the patch of floor you fell on. Instead the camera
   rides behind whoever is still alive, and a click moves to the next one.

   It is a chase camera, not their eyes, on purpose. The snapshot carries a
   player's yaw but not their pitch, so a first-person view would stare at
   the horizon while they shot at something above or below it; adding pitch
   means a byte per player per tick and a protocol bump. From behind the
   shoulder yaw is all the view needs, and you get to see the model.

   The camera is eased toward its spot rather than welded to it, because the
   target is itself a predicted, eased remote player — riding that directly
   passes every correction straight to your eyes. It is pulled in along its
   own line when a wall is in the way, so it never ends up outside the map
   looking at the back of a texture. */
const SPEC = { back: 3.4, up: 0.9, side: 0.55, ease: 9 };
let specId = null, specOn = false, specFresh = true, specShown = '';
const specPos = new THREE.Vector3();
const _specHead = new THREE.Vector3(), _specWant = new THREE.Vector3(), _specDir = new THREE.Vector3();
function specTargets(){ return [...others.values()].filter(o => o.alive && o.team !== 'haavk' && o.team !== 'boss'); }   // people only, not TxF or Haavk's soldiers
function specTarget(){
  const list = specTargets();
  if(!list.length){ specId = null; return null; }
  let o = list.find(x => x.id === specId);
  if(!o){ o = list[0]; specId = o.id; specFresh = true; }   // first look, or the one we watched just died
  return o;
}
function cycleSpectate(dir){
  const list = specTargets(); if(list.length < 2) return;
  const at = list.findIndex(o => o.id === specId);
  specId = list[(at + dir + list.length) % list.length].id; specFresh = true;
}
function specLabel(text){
  if(text === specShown) return;
  specShown = text;
  const tag = document.getElementById('specTag');
  tag.innerHTML = text; tag.style.display = text ? 'block' : 'none';
  document.body.classList.toggle('spectating', !!text);   // hides your own reticle, see style.css
}
function spectateOff(){ if(specOn || specShown){ specOn = false; specFresh = true; specLabel(''); } }
function spectateCamera(dt){
  const o = specTarget();
  if(!o){ spectateOff(); return; }          // nobody left standing: stay where we fell
  const x = o.bx !== undefined ? o.bx : o.tx, y = o.by !== undefined ? o.by : (o.ty || 0),
        z = o.bz !== undefined ? o.bz : o.tz;
  const look = o.mesh.rotation.y - Math.PI;                 // models face +Z, a look yaw means -Z
  const fx = -Math.sin(look), fz = -Math.cos(look);
  const eye = [1.6, 1.05, 0.5][o.tst || 0];
  _specHead.set(x, y + eye, z);
  _specWant.set(x - fx*SPEC.back + Math.cos(look)*SPEC.side, y + eye + SPEC.up,
                z - fz*SPEC.back - Math.sin(look)*SPEC.side);
  _specDir.copy(_specWant).sub(_specHead);
  const len = _specDir.length(); _specDir.divideScalar(len);
  _ray.set(_specHead, _specDir); _ray.far = len;
  const hit = _ray.intersectObjects(wallMeshes, false)[0];
  if(hit) _specWant.copy(_specHead).addScaledVector(_specDir, Math.max(0.3, hit.distance - 0.3));
  if(specFresh){ specPos.copy(_specWant); specFresh = false; }
  else specPos.lerp(_specWant, 1 - Math.exp(-SPEC.ease*dt));
  camera.position.copy(specPos);
  camera.lookAt(x + fx*6, y + eye*0.9, z + fz*6);
  specOn = true;
  specLabel('SPECTATING <b>' + esc(o.name || 'PLAYER') + '</b>'
            + (specTargets().length > 1 ? ' · CLICK FOR NEXT' : ''));
}
function showEliminated(on){
  const el = document.getElementById('respawn');
  clearTimeout(eliminatedTimer);
  el.classList.remove('quiet');
  el.style.display = on ? 'block' : 'none';
  if(on) eliminatedTimer = setTimeout(()=> el.classList.add('quiet'), 1800);
}
/* ---- Binary snapshot ----
   The server packs each frame into bytes rather than JSON; see the layout
   comment in server.js, which this MUST stay in step with. Everything here
   exists to rebuild exactly the object onSnapshot used to be handed, so the
   rest of the client never learns the difference.

   Players arrive as a one-byte SLOT instead of a 20-character socket id, so
   nothing can be read until 'meta' has supplied the slot -> id mapping. */
const SNAP_VERSION = 5;          // 2 lean, 3 ammo timer, 4 potions, 5 hp u16 (TxF's 500)
const PHASES = ['waiting', 'intermission', 'live', 'over', 'paused'];
let lastMeta = null, warnedVersion = false;
function decodeSnapshot(buf){
  if(!lastMeta) return null;                    // roster not here yet
  const d = new DataView(buf);
  if(d.getUint8(0) !== SNAP_VERSION){
    if(!warnedVersion){ warnedVersion = true;
      console.error('Snapshot version mismatch — this page is out of date with the server.'); }
    return null;
  }
  const bySlot = new Map();
  for(const p of lastMeta.players) bySlot.set(p.slot, p);
  const idOf = slot => { const p = bySlot.get(slot); return p ? p.id : null; };

  let o = 1;
  const phase = PHASES[d.getUint8(o++)] || 'waiting';
  const round = d.getUint8(o++);
  const endsIn = d.getUint16(o, true); o += 2;
  const roundWinner = idOf(d.getInt8(o++));
  const matchWinner = idOf(d.getInt8(o++));
  const resupplyTaken = !!d.getUint8(o++);
  const ammoIn = d.getUint8(o++);               // seconds until the crate has ammo again
  const potions = d.getUint8(o++);              // one bit per potion still on the map
  const np = d.getUint8(o++), na = d.getUint8(o++);

  const players = [];
  for(let i=0;i<np;i++){
    const slot = d.getUint8(o++);
    const flags = d.getUint8(o++);
    const st = d.getUint8(o++);
    const hp = d.getUint16(o,true); o += 2;
    const x = d.getInt16(o,true)/100; o += 2;
    const y = d.getInt16(o,true)/100; o += 2;
    const z = d.getInt16(o,true)/100; o += 2;
    const yaw = d.getUint16(o,true)/65535*Math.PI*2; o += 2;
    const rl = d.getUint8(o++)/255;
    const tp = d.getUint8(o++);
    const lo = d.getInt8(o++)/100;
    const mk = idOf(d.getInt8(o++));
    const dT = idOf(d.getInt8(o++));
    const dU = d.getUint16(o,true); o += 2;
    const dR = d.getUint16(o,true); o += 2;
    const meta = bySlot.get(slot);
    if(!meta) continue;                        // a join we have not been told about yet
    players.push({ id: meta.id, name: meta.name, color: meta.color, agent: meta.agent,
      money: meta.money, wins: meta.wins, kills: meta.kills, guns: meta.guns, team: meta.team || null,
      x, y, z, yaw, st, hp, alive: !!(flags & 1), bn: !!(flags & 2), fly: !!(flags & 4), cl: !!(flags & 8), sv: flags >> 4 & 7,
      rl, tp, lo, mk, dT, dU, dR });
  }
  const arrows = [];
  for(let i=0;i<na;i++){
    const id = d.getUint16(o,true); o += 2;
    const ax = d.getInt16(o,true)/100; o += 2;
    const ay = d.getInt16(o,true)/100; o += 2;
    const az = d.getInt16(o,true)/100; o += 2;
    const vx = d.getInt16(o,true)/100; o += 2;
    const vy = d.getInt16(o,true)/100; o += 2;
    const vz = d.getInt16(o,true)/100; o += 2;
    const fl = d.getUint8(o++);                  // bit0 smoke bolt, bit1 grenade, bit2 Salvo's incendiary, bit3 TxF's missile
    arrows.push({ id, x:ax, y:ay, z:az, vx, vy, vz, sm: !!(fl & 1), gr: !!(fl & 2), ic: !!(fl & 4), tm: !!(fl & 8), sb: !!(fl & 16), gd: !!(fl & 32), pl: !!(fl & 64), wg: !!(fl & 128) });
  }
  return { match:{ phase, round, endsIn, roundWinner, matchWinner, resupplyTaken, ammoIn, potions },
           players, arrows };
}

function onSnapshot(s){
  /* A server from before the trim still puts these in every snapshot; take
     them if they turn up, otherwise welcome has already set them. */
  if(s.prices) shopPrices = s.prices;
  if(s.resupply) RESUPPLY = s.resupply;
  if(s.mainSlots) MAIN_SLOTS = s.mainSlots;
  if(s.sideSlots) SIDE_SLOTS = s.sideSlots;
  if(s.maxPlayers) roomMax = s.maxPlayers;
  if(s.maxMain)   MAX_MAIN = s.maxMain;
  if(s.maxSide)   MAX_SIDE = s.maxSide;
  updateMatchUI(s.match, s.players);
  if (typeof missionPhaseSet === 'function') missionPhaseSet(s.match.phase);
  setResupplyState(!!(s.match && s.match.resupplyTaken), (s.match && s.match.ammoIn) || 0);
  updatePotions(s.match ? (s.match.potions || 0) : 0);
  const mine = s.players.find(p=>p.id===myId);
  if (mine){ me.hp=mine.hp;
    const incoming = mine.guns || [];
    const loadoutChanged = (myGuns.join() !== incoming.join());
    // A server from before the economy sends no money at all. Without this the
    // shop just shows $0 and silently refuses every purchase, which looks
    // exactly like a broken shop rather than a stale server.
    econOnline = (mine.money !== undefined);
    detectTarget = mine.dT || null;
    detectUntil  = mine.dU ? performance.now() + mine.dU : 0;
    detectReady  = mine.dR ? performance.now() + mine.dR : 0;
    myMoney = mine.money||0; myGuns = incoming.slice();
    // unconditional: you join holding the rifle from init, which you do not own
    ensureValidWeapon();
    if(loadoutChanged && armoryOpen) renderArmory();
    /* Movement is client-authoritative, so the server moving you does
       nothing on its own — we would just keep broadcasting the old position
       over it. That is why the round WINNER never moved at the start of the
       next round: they were alive throughout, so nothing made them accept
       the new spawn, and they stayed face to face with whoever respawned
       near them. tp is bumped by the server every time it forces a move;
       when it changes, we take the position it gives us. */
    /* An Air Charge's throw (aircharge.js) is a forced move too, but it
       slides you there over a moment instead of snapping; it takes the
       stamp itself when the slide ends. */
    if (mine.tp !== undefined && mine.tp !== lastTp && typeof airKnockTake === 'function' && airKnockTake(mine)){ /* sliding */ }
    else if (mine.tp !== undefined && mine.tp !== lastTp){
      if (typeof airKnockCancel === 'function') airKnockCancel();
      lastTp = mine.tp;
      me.x=mine.x; me.z=mine.z; me.feetY=mine.y||0; me.vy=0; me.hv.set(0,0,0);
      if (typeof missionSpawnFace === 'function') missionSpawnFace();   // a team spawn faces into the site (mission.js)
    }
    if (me.alive && !mine.alive){ showEliminated(true); document.exitPointerLock(); }
    if (!me.alive && mine.alive) showEliminated(false);
    me.alive=mine.alive;
  }
  const seen=new Set();
  for (const p of s.players){ if(p.id===myId) continue; seen.add(p.id);
    /* o.id matters: updateMarks walks others.values(), so without the id on
       the entry itself the passive's `detectTarget === o.id` compared against
       undefined and the heard-them-shoot silhouette never drew once. The smoke
       tag was unaffected because it tests o.markedBy, which comes off the
       snapshot. */
    let o=others.get(p.id); if(!o){ const mesh=newPlayerMesh(p.color, p.agent); scene.add(mesh); o={mesh,id:p.id,agent:p.agent,tx:p.x,tz:p.z,ty:p.y||0,tyaw:p.yaw}; others.set(p.id,o); }
    o.id = p.id;
    /* Velocity between snapshots, measured BEFORE the new position lands.
       animate() extrapolates with it so a moving player is drawn where they
       are now rather than where they were a snapshot ago. */
    const tAt = performance.now();
    const gap = o.tAt ? (tAt - o.tAt)/1000 : 0;
    if(gap > 0.005 && gap < 0.5){ o.vx = (p.x-o.tx)/gap; o.vz = (p.z-o.tz)/gap;
      /* faster than anyone runs is not running: a respawn or a forced move
         (an Air Charge's throw, TxF's shockwave). Extrapolating it would fling
         the body tens of metres past where it landed, so it starts from rest
         (the server does the same, `state`). */
      if(Math.hypot(o.vx, o.vz) > 30){ o.vx = 0; o.vz = 0; } }
    else if(!o.tAt){ o.vx = 0; o.vz = 0; }
    o.tAt = tAt;
    // +PI: our character models face +Z, but a player's yaw describes a -Z
    // look direction — without this, remote players appear to run backwards.
    o.tx=p.x; o.tz=p.z; o.ty=p.y||0; o.tyaw=p.yaw+Math.PI; o.tst=p.st||0; o.trl=p.rl||0;
    o.tlo=p.lo||0;                    // how far they are peeking out of cover
    o.tburn=!!p.bn; o.cloak=!!p.cl; o.mesh.visible=p.alive && ghSeen(o); o.alive=!!p.alive; o.name=p.name; o.fly=!!p.fly; o.svF=p.sv||0;   // svF, 深蓝: 1 chest shield, 2 rage, 4 charging
    o.wins=p.wins||0; o.hp=p.hp;      // o.hp: the boss's bar (mission.js)
    o.team=p.team||null;              // 'haavk': a soldier (mission.js); 'boss': TxF
    o.markedBy = p.mk || null; }       // set only while the tag is live
  for (const [id,o] of others){ if(!seen.has(id)){ clearMark(o); clearBurnFx(o); scene.remove(o.mesh); others.delete(id); } }
  const bseen=new Set();
  for (const b of (s.bots||[])){ bseen.add(b.id);   // no bots in MP any more
    let o=serverBots.get(b.id); if(!o){ const mesh=newBotMesh(); scene.add(mesh); o={mesh,tx:b.x,tz:b.z,ty:0,tyaw:b.yaw}; serverBots.set(b.id,o); }
    // server bots are stationary with a fixed yaw — turn them to face you instead
    o.tx=b.x; o.tz=b.z; o.tyaw=Math.atan2(me.x-b.x, me.z-b.z); o.mesh.visible=b.alive; }
  for (const [id,o] of serverBots){ if(!bseen.has(id)){ scene.remove(o.mesh); serverBots.delete(id); } }
  // arrows in flight (server-simulated) — spawn/move/retire their meshes
  const aseen=new Set();
  for(const ar of (s.arrows||[])){ aseen.add(ar.id);
    let m=arrowGfx.get(ar.id);
    if(!m){ m = ar.wg ? makeSvGear() : ar.pl ? makeSmokeCanMesh() : ar.gd ? makeGiddyCanMesh() : ar.sb ? makeStunBombMesh() : ar.tm ? makeTxfMissileMesh() : ar.ic ? makeIncenMesh() : ar.gr ? makeGrenadeMesh() : makeArrowMesh(); if(ar.ic) m.scale.setScalar(1.6); if(ar.sm) tintSmokeBolt(m); scene.add(m); arrowGfx.set(ar.id,m); }
    m.position.set(ar.x,ar.y,ar.z);
    if(ar.gr){ m.rotation.x += 0.15; m.rotation.z += 0.08; continue; }   // a grenade tumbles; no bolt trail
    if(ar.tm){ m.lookAt(ar.x+ar.vx, ar.y+ar.vy, ar.z+ar.vz); continue; }   // TxF's missile: nose along its flight
    const voff = boltVisualOffset(ar.id, m.position);
    if(voff) m.position.add(voff);          // leaves the barrel, then catches up
    m.lookAt(ar.x+ar.vx, ar.y+ar.vy, ar.z+ar.vz);
    flickerArrow(m, performance.now());
  }
  for(const [id,m] of arrowGfx){ if(!aseen.has(id)){ scene.remove(m); arrowGfx.delete(id); arrowOwn.delete(id); } }
  updateBoard(s.players);
}

/* ---- Local target bots (bots mode) ---- */
function openSpot(){ let x,z,t=0; do{ x=(Math.random()*2-1)*(ARENA-8); z=(Math.random()*2-1)*(ARENA-8); t++; }
  while((insideWall(x,z) || !mapInBounds(currentMap, x, z, 2)) && t<200); return {x,z}; }   // inside the map's outline (绿洲镇)
function insideWall(x,z){ for(const c of colliders) if(x>c.minx-1&&x<c.maxx+1&&z>c.minz-1&&z<c.maxz+1) return true; return false; }
function spawnLocalBots(n){ localBots.forEach(b=>scene.remove(b.mesh)); localBots.length=0;
  for(let i=0;i<n;i++){ const s=openSpot(); const mesh=newBotMesh(); mesh.position.set(s.x,0,s.z); mesh.rotation.y=Math.random()*6.28; scene.add(mesh);
    localBots.push({mesh,x:s.x,z:s.z,hp:100,alive:true}); }
  if(typeof statueAdd==='function') statueAdd(); }   // the training statue (statue.js), range only
function respawnLocalBot(b){ if(b.statue) return; extinguish(b); const s=openSpot(); b.x=s.x; b.z=s.z; b.hp=100; b.alive=true; b.mesh.position.set(s.x,0,s.z); b.mesh.rotation.y=Math.random()*6.28; b.mesh.visible=true; }

/* A peek must not put your eye through a corner. Tries the full offset, then
   shorter ones, and takes the first that is clear of geometry at eye height.
   Height matters: you can lean out over a low crate. */
function clearLean(x, z, y, rx, rz, want){
  const blocked = (px, pz)=>{
    for(const c of colliders){
      if(y < c.miny || y > c.maxy) continue;
      if(px > c.minx-0.12 && px < c.maxx+0.12 && pz > c.minz-0.12 && pz < c.maxz+0.12) return true;
    }
    return false;
  };
  for(const f of [1, 0.66, 0.33]){
    const o = want*f;
    if(!blocked(x + rx*o, z + rz*o)) return o;
  }
  return 0;
}

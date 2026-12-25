/* =============================================================
   Crimson X — weapons.js  (5 of 10 in load order)

   Player state, ability charges, peek/roll tuning, the weapon roster and its viewmodels.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after models.js and before session.js, and anything it
   references at load time must already have run. Function declarations
   hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- Stance system + local player ---- */
const STANCE = { stand:{eye:1.7,spd:1.0,body:1.8}, crouch:{eye:1.05,spd:0.5,body:1.15}, prone:{eye:0.6,spd:0.3,body:0.7} };
/* How fast you move, in m/s, before the stance multiplier.
   `walk` is deliberately below the old flat 7: everyone is a little
   heavier now, so holding Shift is a real decision rather than the
   speed you simply always have. Sprint is EVERYONE'S again (it was
   briefly Blast's alone, inside the zone); the zone now buys him a
   faster sprint on top, which is what makes it an engage tool.
   All three stay under MOVE.maxSpeed (20) on the server, which is the
   sustained ceiling its token bucket allows — go past it and the server
   clamps you back, which reads as rubber-banding rather than speed. */
const MOVE_SPD = { walk:5.6, sprint:8.4, zoneSprint:12,
  /* Blade out, you move a quarter faster (Jack, 2026-11-22: "i should be
     moving faster when i equip the sword"): nothing to aim, nothing heavy.
     The fastest it makes anything is the zone sprint at 15 m/s, inside the
     server's 20 m/s movement budget (MOVE.maxSpeed). */
  bladeMul:1.25,
  /* Aiming slows you (Jack, 2026-11-28): at full ADS you move at `aimMul`
     of your speed (walk 5.6 -> 3.4), blended in with the sight coming up. */
  aimMul:0.6 };
const JUMP_V = 10.5, GRAV = 24;
// jumps are per agent now: AGENTS[...].jumps (Blast's passive is the second)
let jumpPressed = false;             // edge-triggered by keydown

/* ---- Abilities ---- */
// lean: peak camera roll, in radians, on a pure sideways roll (0.22 ~= 12.6 deg).
// A forward/back roll scales this to 0 and only dips.
/* fov/tuck give a forward roll some punch without touching where you're
   looking. There WAS a pitch arc here that somersaulted the view; it was
   removed on Jack's call — tilting the POV on a forward roll felt bad.
   Sideways rolls still lean (ROLL.lean). */
const ROLL = { dur:0.62, speed:20, cdMs:1200, lean:0.22,
               fov:9, tuck:0.22,                       // V — dodge roll (~7m)
               jumpMul:1.4, jumpWinMs:180 };
/* JUMP ROLL (Jack, 2026-11-27): press V in the air after a jump and the roll
   fires the moment you land, carrying the jump into it - it lasts jumpMul
   longer, so it goes further (~10m against ~7m). Pressing V within jumpWinMs
   of touching down counts too. Longer, not faster: 20 m/s is the server's
   sustained movement limit, so distance has to come from time. */
/* Q/E peek. Deliberately shallow — angle is the camera roll in radians
   (0.16 ~= 9 deg), offset is how far the eye slides sideways. Enough to
   clear a corner without the horizon tipping over. */
/* Remote player smoothing. REMOTE_EASE is the ease rate in units/second (its
   reciprocal is the time constant, ~45ms); REMOTE_PREDICT caps how far ahead
   we will ever guess, so a lost packet cannot fling a body across the room. */
const REMOTE_EASE = 22, REMOTE_PREDICT = 0.22;
/* A `steady` weapon has NO spread while you are planted: still, on the
   ground, and not mid-roll or slide. Move and its normal cone returns.
   Peeking with Q/E deliberately still counts as planted — leaning shifts
   the body sideways but never touches me.hv, so it falls out for free. */
const STEADY_SPEED = 0.1;          // m/s below which you count as stopped
/* The cone this weapon is throwing RIGHT NOW, in radians.

   One definition, because there are two callers: the shot itself and the
   reticle that claims to show it. Written twice they drift, and a reticle
   that disagrees with the bullet is worse than no reticle - you cannot see
   that it is lying, you just miss.

   `aimK` is the ADS blend, `min(1, ads/0.85)`: the scope overlay appears at
   0.85, so accuracy has to arrive with it rather than at the end of the
   zoom. A `steady` weapon is pinpoint while planted - stopped, grounded,
   not mid-roll or slide. Peeking with Q/E still counts, because leaning
   never writes me.hv. */
function isPlanted(){
  return me.hv.length() < STEADY_SPEED && me.onGround && rollT <= 0 && slideT <= 0;
}
function currentCone(w, aimK){
  if(!w || training('noSpread')) return 0;
  const steady = w.steady && isPlanted();
  const hip = steady ? 0 : (w.spread || 0);
  const aim = steady ? 0 : (w.adsSpread || 0);
  return (hip + (aim - hip) * aimK) * (zoneOn() ? ZONE.spreadMul : 1) * (focusOn() ? FOCUS.spreadMul : 1) * (typeof dmConeMul === 'function' ? dmConeMul() : 1);   // 德穆兰's threat display steadies her aim
}


const LEAN = { angle:0.16, offset:0.45, rate:9 };
// SLIDE IS CURRENTLY DISABLED — flip this to true to bring it back.
// The full implementation is kept intact below and documented in
// extras/slide-ability.md. With it off, C is always a plain crouch toggle.
const SLIDE_ENABLED = false;
/* ...for everyone but 信标, whose passive it is (2026-12-06; tuned to
   robots.js BEACON.slide, see beacon.js) */
function slideOn(){ return SLIDE_ENABLED || myAgent === 'kage'; }
const SLIDE= { dur:0.80, speed:13.0, cdMs:1500 };     // C while sprinting
let rollT=0, rollDur=ROLL.dur, rollCdUntil=0, rollDir=new THREE.Vector3();
let rollQueued=false, jumpLandAt=-1e9;    // the jump roll: V held over from the air, and when a jump last landed
let slideT=0, slideCdUntil=0, slideDir=new THREE.Vector3(), slideSpd=0;
// Crossbow charges regenerate independently: each entry is a "ready at" time.
/* Each ability slot keeps its OWN charges and its own recharge timers, so
   firing the crossbow never eats a smoke charge. Keyed by weapon index. */
const abilityCharges = {};                // slot -> charges in hand
const abilityRecharge = {};               // slot -> [ms timestamps a charge returns]
let ricochet = false;                     // alt-fire mode for the crossbow
function abilityTick(){
  const now = performance.now();
  for(const slot of ABILITY_SLOTS){
    if(slot === SENSOR){ abilityCharges[slot] = typeof silv !== 'undefined' ? sensorHave(now) : WEAPONS[slot].charges; continue; }
    if(slot === SEARCH){ abilityCharges[slot] = typeof wd === 'undefined' || wdLightReady() ? 1 : 0; continue; }   // 典狱长's searchlight (warden.js)
    if(slot === STING){                         // 曼巴's darts: the kind that is loaded (mamba.js)
      if(typeof mb !== 'undefined'){ abilityCharges[slot] = mbDarts(mb.kind); abilityRecharge[slot] = mb.darts[mb.kind].slice().sort((a, b) => a - b); }
      continue;
    }
    if(slot === BINOC){                         // Salvo's binoculars: ready when the barrage is
      const now2 = performance.now(), ok = typeof salvo === 'undefined' || salvo.barrageAt <= now2 || (typeof cdFree === 'function' && cdFree());
      abilityCharges[slot] = ok ? 1 : 0;
      abilityRecharge[slot] = (!ok && typeof salvo !== 'undefined') ? [salvo.barrageAt] : [];
      continue;
    }
    if(slot === MISSILE){                       // Salvo's launcher: ready, or the cooldown salvo.js keeps
      const ok = typeof salvo === 'undefined' || missileReady();
      abilityCharges[slot] = ok ? 1 : 0;
      abilityRecharge[slot] = (!ok && typeof salvo !== 'undefined' && salvo.missileAt > now) ? [salvo.missileAt] : [];
      continue;
    }
    const q = abilityRecharge[slot] || (abilityRecharge[slot] = []);
    while(q.length && q[0] <= now){ q.shift(); abilityCharges[slot]++; }
    if(abilityCharges[slot] > WEAPONS[slot].charges) abilityCharges[slot] = WEAPONS[slot].charges;
  }
}
function resetAbilities(){
  for(const slot of ABILITY_SLOTS){ abilityCharges[slot] = WEAPONS[slot].charges; abilityRecharge[slot] = []; }
  /* Whether bolts start out banking, from the ABILITIES tab. Right-click
     still flips it in play; this is only where each round begins. */
  ricochet = !!(typeof SETTINGS !== 'undefined' && SETTINGS.ricochetStart);
}
const STANCE_ID = { stand:0, crouch:1, prone:2 };
const STANCE_BY_ID = ['stand','crouch','prone'];
const me = { x:0, z:44, feetY:0, eyeH:1.7, stance:'stand', yaw:0, pitch:0, vy:0, onGround:true, radius:0.4, hp:100, alive:true,
  hv:new THREE.Vector3() };     // horizontal velocity — carries momentum between abilities
let camRoll=0, camDip=0, rollLean=0, slideLean=0, leanAmt=0;   // leanAmt: -1 left .. +1 right
/* The viewmodel's carry motion (loop.js): walk bob, look sway, landing dip.
   bobPh is the stride phase, bobAmt how much of the bob is showing,
   swayYaw the lagged turn rate, landP/landV the landing spring. */
let bobPh=0, bobAmt=0, swayYaw=0, prevYaw=null, landP=0, landV=0;
/* Its sizes, in gun space (metres and radians, before a gun's `vm.motion`).
   bob*: at a walk (sprint scales by sprintMul). sway: radians of lag per
   rad/s of turn, capped at swayMax, eased at swayRate. land*: the spring
   (K stiffness, C damping, slightly under critical so it overshoots once)
   and how far it moves the gun. adsKeep: how much aiming removes. */
const VM_CARRY = { bobX:0.011, bobY:0.009, bobRoll:0.022, bobPitch:0.014, sprintMul:1.7,
                   breathe:0.0018, sway:0.018, swayMax:0.045, swayRate:10,
                   landK:160, landC:18, landY:1.6, landPitch:1.6, adsKeep:0.9 };
let rollFwd=0, rollPunch=0;      // rollFwd: +1 forward, -1 backward, 0 sideways
                                 // rollPunch: 0..1 envelope for the FOV/weapon kick
/* Weapon roster (keys 1-5, Tab shows the armory). ADS on right-click. */
const WEAPONS = [
  { name:'RIFLE', redDot:true,    mode:'AUTO', auto:true,  fireRate:95,   dmg:25,  recoil:0.011, spread:0.2, adsSpread:0.009,  range:240, magMax:30, reserveMax:120, reloadMs:1600, adsFov:62, scope:false },
  { name:'SNIPER',   mode:'BOLT', auto:false, fireRate:1200, dmg:110, recoil:0.045, spread:0.3,  adsSpread:0.0015, range:400, magMax:5,  reserveMax:25,  reloadMs:2400, adsFov:20, scope:true  },
  { name:'SHOTGUN', redDot:true,  mode:'PUMP', auto:false, fireRate:900,  dmg:12,  pellets:8, recoil:0.03,  spread:0.09, adsSpread:0.06, range:60,  magMax:6,  reserveMax:36,  reloadMs:2200, adsFov:68, scope:false },
  { name:'PISTOL', redDot:true,   mode:'SEMI', auto:false, fireRate:200,  dmg:30,  recoil:0.013, spread:0.010, adsSpread:0.004, steady:true,  range:180, magMax:12, reserveMax:60,  reloadMs:1200, adsFov:66, scope:false },
  { name:'PISTOL X', redDot:true, mode:'SEMI', auto:false, fireRate:170,  dmg:40,  recoil:0.012, spread:0.012, adsSpread:0.005, steady:true,  range:180, magMax:10, reserveMax:50,  reloadMs:1100, adsFov:66, scope:false },
  /* S12K (Jack, 2026-11-28): a semi-automatic 12-gauge on an AK action, fed
     from a 20-round drum. ~300 rounds a minute, one round per trigger pull,
     eight pellets each. Lighter pellets than the pump (9 against 12) and a
     wider cone, because it can fire four times in the pump's one. Slot 5,
     a MAIN; server.js GUNS[5] must match. Model: drawS12K (drawn.js). */
  { name:'S12K', redDot:true,     mode:'SEMI', auto:false, fireRate:200,  dmg:9,   pellets:8, recoil:0.034, spread:0.10, adsSpread:0.07, range:45,  magMax:20, reserveMax:60,  reloadMs:3000, adsFov:66, scope:false },
  /* VEX-9 (Jack, 2026-12-05): a suppressed 9mm submachine gun. 18 a round at
     ~920 rounds a minute, with a tight cone hip and aimed (Jack: "very
     small spread"; then "add some spread", 2026-12-05: hip 0.008 -> 0.018,
     aimed 0.003 -> 0.005), lighter recoil than the rifle, shorter reach. Slot 6, a
     MAIN; server.js GUNS[6] must match. Model: drawVEX9 (drawn.js). */
  { name:'VEX-9', redDot:true,    mode:'AUTO', auto:true,  fireRate:65,   dmg:18,  recoil:0.007, spread:0.018, adsSpread:0.005, range:140, magMax:30, reserveMax:150, reloadMs:1700, adsFov:64, scope:false },
  // ABILITY: charge-based, no magazine/reload. Each shot burns one charge that
  // regenerates on its own 30s timer. Right-click toggles RICOCHET.
  // 90 to the head, 50 to the body — see the XBOW block in server.js.
  { name:'CROSSBOW', mode:'ABILITY', ability:true, kind:'xbow', auto:false, fireRate:700,
    headDmg:90, bodyDmg:50,
    // burnMs is how long a PERSON burns; the fire left on the ground is a
    // separate, longer-lived thing (GFIRE.ms).
    burnDps:12, burnMs:5000, charges:2, cooldownMs:30000, speed:62,
    recoil:0.02, spread:0.004, adsSpread:0.004, range:320, adsFov:70, scope:false },
  // ABILITY: smoke bolt. Same charge model as the crossbow, no damage. The
  // cloud is a little wider than a fire pool, and anyone who walks into it is
  // MARKED for SMOKE.markMs — the thrower then sees them through walls.
  { name:'SMOKE', mode:'ABILITY', ability:true, kind:'smoke', auto:false, fireRate:700, dmg:0,
    charges:2, cooldownMs:30000, speed:52,
    recoil:0.012, spread:0.004, adsSpread:0.004, range:320, adsFov:70, scope:false },
  // ABILITY (Blast): frag grenade. Two charges, 30s each. Lobbed, bounces,
  // and goes off GREN.fuseMs after it leaves your hand. `dmg` is the most it
  // can do, inside GREN.full of the blast; see the GREN block in effects.js
  // and GRENADE in server.js, which must agree.
  { name:'GRENADE', mode:'ABILITY', ability:true, kind:'grenade', auto:false, fireRate:600, dmg:90,
    charges:2, cooldownMs:30000, speed:17,
    recoil:0.01, spread:0, adsSpread:0, range:60, adsFov:75, scope:false },
  // ABILITY (Silvars): the sensor. V puts it in your hand like the grenade;
  // left-click sticks it on the surface in front of you (Jack, 2026-11-27).
  // Two charges, 30s each (abilityTick reads silv.sensorQ, which the
  // server's 'silv' answer keeps). Two can be out at once.
  { name:'SENSOR', mode:'ABILITY', ability:true, kind:'sensor', auto:false, fireRate:400, dmg:0,
    charges:2, cooldownMs:30000, speed:0,
    recoil:0, spread:0, adsSpread:0, range:3, adsFov:75, scope:false },
];
// MELEE: five-hit combo. Every swing moves the chain on, hit or miss, and the
// fifth is a heavy finisher. Stop swinging for comboWindowMs and it restarts.
WEAPONS.push({ name:'BLADE', mode:'MELEE', melee:true, auto:false, fireRate:360,
  combo:[22,22,28,28,70], comboWindowMs:1600, reach:3.2, arc:0.55,
  recoil:0.004, spread:0, adsSpread:0, range:3.2, adsFov:75, scope:false });
/* THE CHARGED CUT (2026-11-22). Jack: "the right click aim should allow me
   to use a charge up swing". With the blade out, right-click no longer
   zooms: HOLD it and the sword is drawn back over the shoulder, RELEASE and
   it comes down as one heavy cut. Under `minMs` it is called off; from
   there the damage climbs to `max` at `fullMs`, and the cut reaches a
   little further. It resets the combo. The SERVER times the hold (from
   its own `meleeCharge` packet to the `melee` one) - keep its
   MELEE.heavy in step with this. */
const HEAVY = { minMs:250, fullMs:1100, min:35, max:85, reachAdd:0.6, cut:5,
  /* SPEED (2026-11-23, Jack: "the faster you are when stabbing the more
     damage it deals"): the stab's damage is multiplied by how fast you are
     moving when you let go - nothing extra at a walk under speedFrom m/s,
     rising to +speedGain at speedTo (a slide; a blade sprint is 10.5). */
  speedFrom:2, speedTo:13, speedGain:0.5 };
function heavySpeedMul(v){ return 1 + HEAVY.speedGain * Math.min(1, Math.max(0, (v - HEAVY.speedFrom) / (HEAVY.speedTo - HEAVY.speedFrom))); }
let chargeFrom = 0;                       // performance.now() the hold began; 0 = not charging
function heavyCharge(now){ return chargeFrom ? Math.min(1, (now - chargeFrom) / HEAVY.fullMs) : 0; }
/* SALVO's G (2026-11-28): the composite incendiary, thrown like the frag;
   right-click (`ricochet`) makes it a frag with a 1s fuse. Appended AFTER the
   blade so the guns keep slots 0-4, which the server's GUNS is indexed by.
   Numbers are SALVO.incen in robots.js. */
WEAPONS.push({ name:'INCENDIARY', mode:'ABILITY', ability:true, kind:'incen', auto:false, fireRate:600, dmg:90,
  charges:2, cooldownMs:30000, speed:17,
  recoil:0.01, spread:0, adsSpread:0, range:60, adsFov:75, scope:false });
/* SALVO's X (2026-11-28): the missile LAUNCHER. Hip-fired it flies straight;
   aimed (right-click) you fly it (salvo.js). Its one "charge" is the
   cooldown, SALVO.missile in robots.js. */
WEAPONS.push({ name:'MISSILE', mode:'ABILITY', ability:true, kind:'missile', auto:false, fireRate:800, dmg:75,
  charges:1, cooldownMs:60000, speed:22,
  recoil:0.03, spread:0, adsSpread:0, range:180, adsFov:55, scope:false });
/* SALVO's V (Jack, 2026-11-30): the LTD-9M targeting BINOCULARS. V takes them
   out; right-click looks through them (zoomed, adsFov); a click while looking
   calls the shell barrage there (salvo.js). Its one "charge" is the barrage's
   cooldown, SALVO.barrage in robots.js. */
WEAPONS.push({ name:'BINOCULARS', mode:'ABILITY', ability:true, kind:'binoc', auto:false, fireRate:400, dmg:0,
  charges:1, cooldownMs:50000, speed:0,
  recoil:0, spread:0, adsSpread:0, range:100, adsFov:22, scope:false });
/* TxF's OWN weapons (2026-11-28; txf.js, TXF.mg / TXF.missile in robots.js).
   He carries nothing else: no bought guns, no blade. `txf` marks them so
   the inventory and the firing code tell them apart from everyone's. */
WEAPONS.push({ name:'MINIGUN', mode:'ROTARY', txf:true, kind:'minigun', auto:true, fireRate:50, dmg:20,
  recoil:0.0035, spread:0.05, adsSpread:0.012, range:300, adsFov:66, scope:false });
WEAPONS.push({ name:'TxF MISSILE', mode:'LAUNCHER', txf:true, kind:'txfmsl', auto:false, fireRate:600, dmg:200,
  recoil:0.04, spread:0, adsSpread:0, range:300, adsFov:62, scope:false });
WEAPONS.push({ name:'INFERNO', mode:'FIRE BLAST', txf:true, kind:'inferno', auto:false, fireRate:200, dmg:120,
  recoil:0.05, spread:0.22, adsSpread:0.22, range:20, adsFov:66, scope:false });
WEAPONS.push({ name:'ARC BLADES', mode:'CLOSE COMBAT', txf:true, kind:'arc', auto:false, fireRate:220, dmg:50,   // each swing keeps its own time (TXF.arc.combo)
  recoil:0, spread:0, adsSpread:0, range:3.5, adsFov:80, scope:false });
/* 德穆兰's G (Jack, 2026-12-03: "it should be equipped than thrown out"):
   the seeker bomb car, HELD. G puts it in her hand, a click throws it (dm.js
   dmCarKey) and her gun comes back. Its charges are DMS.car's, kept in dm.js,
   not abilityCharges. */
WEAPONS.push({ name:'BOMB CAR', mode:'ABILITY', ability:true, kind:'bombcar', auto:false, fireRate:500, dmg:0,
  charges:2, cooldownMs:60000, speed:0,
  recoil:0, spread:0, adsSpread:0, range:40, adsFov:80, scope:false });
/* BLAST's G (Jack, 2026-12-05): the AIR CHARGE, which replaced his frag.
   G puts the air projector in your hands; a click fires a sphere of
   swirling air straight down the aim (no drop) that bursts into a
   shockwave. Numbers are AIRC in robots.js; the client side aircharge.js,
   the server 'aircharge'. The GRENADE slot stays (its model and code are
   shared) but no agent carries it. */
WEAPONS.push({ name:'AIR CHARGE', mode:'ABILITY', ability:true, kind:'aircharge', auto:false, fireRate:450, dmg:AIRC.dmg,
  charges:AIRC.charges, cooldownMs:AIRC.cdMs, speed:AIRC.speed,
  recoil:0.02, spread:0, adsSpread:0, range:AIRC.range, adsFov:70, scope:false });
/* 曼巴 MAMBA's X (2026-12-22): the STING GUN, heal and poison darts, three of
   each. Numbers are MAMBA.sting in robots.js; the darts in hand are kept in
   mamba.js, and abilityCharges[STING] follows the kind that is loaded. */
WEAPONS.push({ name:'STING GUN', mode:'ABILITY', ability:true, kind:'sting', auto:false, fireRate:MAMBA.sting.gapMs, dmg:0,
  charges:MAMBA.sting.darts, cooldownMs:MAMBA.sting.cdMs, speed:0,
  recoil:0.012, spread:0.12, adsSpread:0, range:MAMBA.sting.range, adsFov:22, scope:true });
/* what the pages say about X, from the numbers themselves (here
   because session.js reads it as it loads) */
function ghSpikeFacts(){ const S = GHOST.spike;
  return { r: S.range, dmg: S.dmg, slow: Math.round((1 - S.slowMul) * 100), b: S.per * 1000 / S.everyMs, bs: S.ticks * S.everyMs / 1000, h: S.pluckMs / 1000, n: S.charges, cd: S.cdMs / 1000 }; }
/* 典狱长 WARDEN's X (2026-12-25): the RADIATION SEARCHLIGHT, held in place of
   the gun. It has no trigger: it is lit while it is out (warden.js). */
WEAPONS.push({ name:'SEARCHLIGHT', mode:'ABILITY', ability:true, kind:'search', auto:false, fireRate:500, dmg:0,
  charges:1, cooldownMs:WARDEN.light.cdMs, speed:0,
  recoil:0, spread:0, adsSpread:0, range:WARDEN.light.range, adsFov:78, scope:false });
/* the numbers 典狱长's text quotes: here because session.js reads them as it loads */
function wdFacts(){
  const s = ms => String(ms / 1000), p = k => String(Math.round(Math.abs(1 - k) * 100)), G = WARDEN.grip, C = WARDEN.collar, R = WARDEN.rage, L = WARDEN.light;
  return { grip: { n: p(G.nearMul), m: G.near, a: p(G.mul), sl: p(G.slowMul), s: s(G.slowMs) },
           collar: { d: C.dmg, sl: p(C.slowMul), s: s(C.slowMs), cd: s(C.cdMs), r: C.shock.radius, sd: C.shock.dmg, ss: s(C.shock.slowMs) },
           rage: { s: s(R.ms), p: p(R.mul), t: p(R.takeMul), cd: s(R.cdMs) },
           light: { r: L.range, w: L.endW, s: s(L.ms), d: L.dps, cd: s(L.cdMs) } };
}
/* the numbers its text quotes (session.js reads them as it loads, so they live here) */
function mbStingFacts(){
  const S = MAMBA.sting, s = ms => String(ms / 1000);
  return { n: S.darts, h: S.heal.now, hp: S.heal.per, hs: s(S.heal.ticks * S.heal.everyMs), p: S.poison.per, ps: s(S.poison.ticks * S.poison.everyMs),
           sp: S.self.per, hm: Math.round((S.hurtMul - 1) * 100), rs: Math.round((S.self.speedMul - 1) * 100), se: s(S.self.everyMs), ss: s(S.self.ticks * S.self.everyMs), b: s(S.blindMs), cd: s(S.cdMs) };
}
/* The guns are slots 0..GUN_N-1 (keys and shop slots); everything after them
   is an ability, the blade or TxF's kit. server.js GUNS has GUN_N entries. */
const GUN_N = 7;
const XBOW  = WEAPONS.findIndex(w=>w.kind==='xbow');    // crossbow slot
const GRENADE = WEAPONS.findIndex(w=>w.kind==='grenade');   // Blast's frag slot
const SMOKE = WEAPONS.findIndex(w=>w.kind==='smoke');   // smoke slot
const SENSOR = WEAPONS.findIndex(w=>w.kind==='sensor');  // Silvars' sensor slot
const INCEN = WEAPONS.findIndex(w=>w.kind==='incen');    // Salvo's incendiary slot
const MISSILE = WEAPONS.findIndex(w=>w.kind==='missile');   // Salvo's launcher slot
const BINOC = WEAPONS.findIndex(w=>w.kind==='binoc');       // Salvo's targeting binoculars (V)
const BLADE = WEAPONS.findIndex(w=>w.melee);            // blade slot
const MINIGUN = WEAPONS.findIndex(w=>w.kind==='minigun');   // TxF's minigun
const TXFMSL = WEAPONS.findIndex(w=>w.kind==='txfmsl');     // TxF's missile launcher
const INFERNO = WEAPONS.findIndex(w=>w.kind==='inferno');   // TxF's fire shotgun (3)
const ARCBLADES = WEAPONS.findIndex(w=>w.kind==='arc');     // TxF's twin blades (F)
const BOMBCAR = WEAPONS.findIndex(w=>w.kind==='bombcar');   // 德穆兰's held bomb car (G)
const AIRCHG = WEAPONS.findIndex(w=>w.kind==='aircharge');   // Blast's Air Charge (G)
const STING = WEAPONS.findIndex(w=>w.kind==='sting');       // 曼巴's sting gun (X)
const SEARCH = WEAPONS.findIndex(w=>w.kind==='search');     // 典狱长's radiation searchlight (X)
const ABILITY_SLOTS = WEAPONS.map((w,i)=>w.ability?i:-1).filter(i=>i>=0);
/* What the armory should print on each card. Guns are 1-5; the abilities
   and the blade have their own keys, and printing i+1 told you to press 7
   for smoke — a key that isn't bound to anything. */
const WEAPON_KEY = WEAPONS.map((w,i)=> String(i+1));
WEAPON_KEY[XBOW]='G'; WEAPON_KEY[SMOKE]='X'; WEAPON_KEY[GRENADE]='G'; WEAPON_KEY[SENSOR]='V'; WEAPON_KEY[INCEN]='G'; WEAPON_KEY[MISSILE]='X'; WEAPON_KEY[BINOC]='V'; WEAPON_KEY[BOMBCAR]='G'; WEAPON_KEY[SEARCH]='X'; WEAPON_KEY[AIRCHG]='G'; WEAPON_KEY[STING]='X';

/* ---- Agents ----
   You play an AGENT, picked on the menu and locked for the match. Each has a
   passive and three abilities on V, G and X. Sprint and the double jump used
   to be everybody's; they are agent kit now.

     ASEED  passive: hears gunfire through walls (the detection passive)
            V roll · G focus (4s: sight, hearing, aim, speed; a kill resets it)
            X the crossbow: tap to take it out, hold to swap fire / smoke bolts
     BLAST  passive: double jump
            V dash · G the Air Charge (2 charges; was the frag) · X "the zone": 25s of
            sprint, faster aim, +10 HP/s and a tighter cone, then a 90s wait

   G and X name a WEAPONS slot when the ability is aimed and fired like a
   weapon, or a string when it is instant. The server keeps its own copy of
   who is which (auth.agent, at connect) and refuses the other agent's
   abilities, so a patched client cannot throw grenades as Aseed. */
const AGENTS = {
  aseed: { id:'aseed', name:'ASEED', jumps:1, v:'roll', g:'focus', x:'bolt', hearing:true },   // 2026-12-05: X is both bolts (hold to swap), G the focus
  blast: { id:'blast', name:'BLAST', jumps:2, v:'dash', g:'aircharge', x:'zone', hearing:false },   // G: the Air Charge (2026-12-05), was GRENADE; instant, not equipped (aircharge.js airChargeKey)
  /* SILVARS (2026-11-27, PLAN-characters.md). Passive: Linked Sight. All
     three are instant, so they are strings: V the sensor, G the drone, X the
     dog. The robots and their rules are robots.js; the client side silvars.js. */
  silvars: { id:'silvars', name:'SILVARS', jumps:1, v:SENSOR, g:'drone', x:'dog', hearing:false },
  /* SALVO (2026-11-28, PLAN-characters.md section 4; salvo.js): fire- and
     blast-proof. G the incendiary slot, V the barrage, X the missile. */
  salvo: { id:'salvo', name:'SALVO', jumps:1, v:BINOC, g:INCEN, x:MISSILE, hearing:false },   // V: the binoculars (2026-11-30)
  /* TxF, THE HIDDEN AGENT (2026-11-28, PLAN-characters.md section 7; txf.js).
     Only while the secret code is in the CALLSIGN box, one per room. Flies,
     500 HP. V the laser (held), G teleport, X the pulse. `hidden` keeps it
     off every list until the code is typed. */
  txf: { id:'txf', name:'TxF', jumps:1, v:'laser', g:'tele', x:'pulse', hearing:false, hidden:true },
  /* 德穆兰 (young), Haavk's senior manager (2026-12-03, PLAN-characters.md
     section 9; dm.js). Passive: danger sense. V threat display, G the seeker
     bomb car, X the strike call. */
  desmoulins: { id:'desmoulins', name:'DESMOULINS', jumps:1, v:'threat', g:'car', x:'strike', hearing:false },
  /* CAMEHRA, THE SECOND HIDDEN AGENT (2026-12-04, Jack; camehra.js). Typing
     his name in the CALLSIGN box unlocks him, like TxF's code. Just a person
     with bought guns. On the range only: he flies (TxF's flight), V zooms and
     a held V teleports, G places cameras and looks through them, X sends out
     the camera bot. */
  camehra: { id:'camehra', name:'CAMEHRA', jumps:1, v:'camtele', g:'camplace', x:'cambot', hearing:false, hidden:true },   // 2026-12-05: flies (range), V zoom/teleport, G cameras
  /* BEACON (信标), Jack's design (2026-12-06, PLAN-characters.md section 5;
     beacon.js, numbers robots.js BEACON). Passive: the slide (C while
     sprinting). V the grappling hook (enemy: pull and stagger; surface: hold
     to swing), G the stun bomb, X the beacon (plant, tap to go back, hold to
     take it back). All instant: strings. */
  /* 2026-12-07, Jack: "switch the ability kit bonded to kage and beacon" -
     the whole kit above (slide, hook, stun bomb, beacon) is 影 KAGE's now,
     and 信标 BEACON takes Kage's old plan (quiet steps, smoke, invisibility,
     spikes; PLAN-characters.md). The code keeps its BEACON / beacon.js
     names: X is still a beacon. */
  kage: { id:'kage', name:'KAGE', jumps:1, v:'bhook', g:'bstun', x:'beacon', hearing:false },
  /* 曼巴 MAMBA (2026-12-22, PLAN-characters.md section 12; mamba.js, numbers
     robots.js MAMBA). Passive: hangs on walls. V the boosted jump, G the giddy
     smoke, X the sting gun (a held weapon, but X again swaps its darts, so a
     string). */
  mamba: { id:'mamba', name:'MAMBA', jumps:1, v:'mboost', g:'msmoke', x:'sting', hearing:false },
  /* 深蓝 SINEVA (2026-12-25, PLAN-characters.md section 6; sineva.js, numbers
     robots.js SINEVA). Passive: faster, higher, quicker to aim. V the chest
     shield, G the wall gear (tap: a wall; hold: a charge), X the rage. */
  sineva: { id:'sineva', name:'SINEVA', jumps:1, v:'sshield', g:'swall', x:'srage', hearing:false },
  /* 信标 BEACON (2026-12-25, PLAN-characters.md section 5; ghost.js, numbers
     robots.js GHOST). Passive: quiet steps. V plain smoke, G invisibility, X
     the spike burst. All instant: strings. */
  beacon: { id:'beacon', name:'BEACON', jumps:1, v:'gsmoke', g:'gcloak', x:'gspikes', hearing:false },
  /* 典狱长 WARDEN (2026-12-25, PLAN-characters.md section 11; warden.js, numbers
     robots.js WARDEN). Passive: takes less, slows who he hits. V the shock
     collar, G Enhance, X the radiation searchlight. */
  warden: { id:'warden', name:'WARDEN', jumps:1, v:'wcollar', g:'wrage', x:'wlight', hearing:false },
  /* 加尼耶 GARNIER (2026-12-25, PLAN-characters.md section 10; garnier.js,
     numbers robots.js GARN), 德穆兰's engineer. Passive: his machines mend near
     him. V the flare, G the EMP mine, X the 战车 he drives from a tablet. */
  garnier: { id:'garnier', name:'GARNIER', jumps:1, v:'gflare', g:'gemp', x:'gtank', hearing:false },
};
/* the numbers in his ability texts (session.js, pages.js) */
function gnFacts(){
  const s = ms => String(+(ms / 1000).toFixed(1)), F = GARN.flare, E = GARN.emp, K = GARN.tank;
  return { gfix: { hp: GARN.fix.rate, r: GARN.fix.range },
    gflare: { h: F.hangH, s: s(F.lifeMs), e: s(F.scanMs), r: F.radius, m: s(F.showMs), n: F.charges, cd: s(F.cdMs) },
    gemp: { dmg: E.dmg, s: s(E.offMs), r: E.radius, t: E.trigR, n: E.charges, cd: s(E.cdMs) },
    gtank: { hp: K.hp, s: s(K.lifeMs), mg: K.mg.dmg, mr: Math.round(1000 / K.mg.gapMs), gl: GARN.shell.blast.dmg, n: K.gl.shells, sp: K.speed, ram: K.ram.dmg, cd: s(K.cdMs) } };
}
/* Full health: 100 for everyone but TxF (robots.js TXF.hp). */
/* 深蓝's live numbers for the ability cards and the agents page */
function svFacts(k){
  const S = SINEVA, s = ms => String(+(ms / 1000).toFixed(1)), A = S.athlete, W = S.wall, C = S.charge, R = S.rage;
  return k === 'athlete' ? { spd: Math.round((A.speedMul - 1) * 100), jump: Math.round((A.jumpMul * A.jumpMul - 1) * 100), aim: Math.round((A.aimRate / 10 - 1) * 100) }
    : k === 'sshield' ? { hp: S.shield.hp, cd: s(S.shield.cdMs) }
    : k === 'swall' ? { w: W.w, h: W.h, hp: W.half, s: s(W.ms), n: W.charges, cd: s(W.cdMs), cs: s(C.ms), chp: C.hp, dmg: C.dmg, kb: C.knock }
    : { s: s(R.ms), hp: R.hp, pct: Math.round((1 - R.take) * 100), a: R.strike.dmg, b: R.kick.dmg, c: R.airStrike.dmg, d: R.airKick.dmg, w: s(R.windMs), cd: s(R.cdMs) };
}
function maxHp(){ return myAgent === 'txf' ? TXF.hp : 100; }
/* The hidden agent whose code or name is in the CALLSIGN box, or null. */
function hiddenAgent(){ return (typeof txfUnlocked === 'function' && txfUnlocked()) ? 'txf' : (typeof camUnlocked === 'function' && camUnlocked()) ? 'camehra' : null; }
/* The agents a list should show. While a hidden agent is typed, ONLY that
   one (Jack, 2026-12-04: the hidden agent takes the menu over); otherwise
   everyone who is not hidden. */
function agentIds(){ const h = hiddenAgent(); return h ? [h] : Object.keys(AGENTS).filter(id => !AGENTS[id].hidden); }
let myAgent = (()=>{ try{ let a = localStorage.getItem('cx.agent');   // 'beacon' is 信标 again (2026-12-25)
  return AGENTS[a] && !AGENTS[a].hidden ? a : 'aseed'; }   // TxF never survives a reload: the code is typed each time
                     catch(e){ return 'aseed'; } })();
function agent(){ return AGENTS[myAgent]; }
function agentHas(slot){ const a = agent(); return a.g === slot || a.x === slot || a.v === slot || (slot === BOMBCAR && a.g === 'car') || (slot === STING && a.x === 'sting') || (slot === SEARCH && a.x === 'wlight')
  || (a.x === 'bolt' && (slot === XBOW || slot === SMOKE)); }   // Aseed's X carries both bolts

/* Blast's V. A straight burst at roll speed, no tumble, and it works in the
   air: an air dash holds you level rather than dropping you through it.
   Kept at ROLL.speed because the server's movement check allows 20 m/s
   sustained and a faster dash would just be clamped back. */
/* dur x speed is the distance: 0.45s at 20 m/s is ~9m. It was 0.3s (~6.3m),
   which Jack found too short to break an angle with. The SPEED is what must
   not rise — 20 is the server's sustained limit — so a longer dash buys its
   distance with time, which is also what makes it committal. */
const DASH = { dur:0.45, speed:20, cdMs:5000 };
/* Climb, and EVERY agent has it — it is movement, not kit.
   `minRise` is the lip worth a pull-up (below it you can just walk on);
   `maxRise` is as high as you can reach, deliberately under the 2.5m
   3m centre block's and the 4m walls' tops. 2.7 is chosen to clear the
   2.5m crates, which a jump cannot: JUMP_V 10.5 against GRAV 24 tops
   out at 2.3m, so those were cover you could never get onto. The 3m
   block stays out of reach on purpose — that is the resupply crate,
   and a new perch over the middle of the map is a balance decision,
   not a movement one. `reach` is how far past your own radius the ledge
   may be, `land` how far past its edge you end up.
   `upPart` is the share of the move spent going UP before you go over,
   and it is the whole trick: while your feet are below the ledge you
   must stay out of the box's footprint, or the client's wall push and
   the server's resolveBody both shove you straight back off it. */
const CLIMB = { minRise:0.5, maxRise:2.7, reach:0.7, land:0.95, dur:0.42, upPart:0.62 };
let climbT = 0, climbFrom = null, climbTo = null;
let dashT = 0, dashCdUntil = 0;
/* A kill clears Blast's dash. Five seconds is a long wait for an engage
   tool, so the reward for winning the fight is the way back out -- which
   also means the dash is never the reason you cannot chase a second one.
   Called from every place a kill is credited to you: the server's `kill`
   event in a match, and each local bot death on the range. The cooldown
   lives on the client (dash is client-authoritative movement), so there
   is nothing for the server to send and nothing new to trust. */
function creditKill(){
  if (agent().v === 'dash') dashCdUntil = 0;
  /* Aseed's focus: the server rewards a match kill itself (and says so with
     a 'focus' event); the range does it here */
  if (gameMode !== 'mp' && myAgent === 'aseed' && focusOn()){
    focusReadyAt = performance.now(); me.hp = Math.min(FOCUS.overCap, me.hp + FOCUS.killHp);
    updateHUD(); focusKillFx();
  }
}
const dashDir = new THREE.Vector3();

/* Blast's X, a buff on himself. `aimRate` is how fast ADS comes up (the
   normal rate is 10) and `spreadMul` scales every cone, shot and reticle
   alike, since both read currentCone(). Regen is the server's job in a
   match, because hp is server-owned; the range does it locally. */
const ZONE = { ms:25000, cdMs:90000, regen:10, aimRate:18, spreadMul:0.55,
               reloadMul:0.6 };     // and MOVE_SPD.zoneSprint for the legs
let zoneUntil = 0, zoneReadyAt = 0;
function zoneOn(){ return performance.now() < zoneUntil; }
/* How long THIS reload takes. The zone cuts it, so there are four callers
   that must agree: the timer that refills the magazine, the two magazine
   sounds placed inside it, and the progress bar. The server applies the
   same multiplier to its own clock, which is the one that really decides. */
/* ASEED'S G, FOCUS (Jack, 2026-12-05). 4s: enemies within 40m are outlined
   through walls, anyone firing within 80m too; the cone halves, ADS comes up
   fast, and he moves a fifth faster (walk 6.7, sprint 10.1 - inside the
   server's 20 m/s). A kill while it runs resets G and gives +30 HP, up to
   130; what is over 100 goes when the 4s end. The cooldown counts from the
   end. Keep in step with FOCUS in server.js. */
const FOCUS = { ms:4000, cdMs:25000, spreadMul:0.5, aimRate:18, speedMul:1.2,
                sight:40, hear:80, heardMs:4000, killHp:30, overCap:130 };
let focusUntil = 0, focusReadyAt = 0;
const focusHeard = new Map();             // id -> until: who fired within 80m
function focusOn(){ return performance.now() < focusUntil; }
/* Aseed's X: one crossbow, two bolts. Which one a tap takes out. */
let aseedBolt = 'fire';
const BOLT_HOLD_MS = 400;
function boltSlot(){ return aseedBolt === 'smoke' ? SMOKE : XBOW; }
/* THE MED KIT, T (Jack, 2026-12-05): every agent, every mode. Held, it heals
   10 HP a second up to full; you walk slowly and cannot shoot or use an
   ability. Unlimited, but nothing heals until 3s after the last hit. The
   server heals in a match; the range here. */
const MEDKIT = { rate:10, waitMs:3000, speed:1.5 };
let medHeld = false, medHurtAt = 0;
function medOn(){ return medHeld && me.alive && gameState === 'playing'; }
function reloadMsNow(w){ return (w.reloadMs || 0) * (zoneOn() ? ZONE.reloadMul : 1); }
resetAbilities();

// One holder per WEAPONS entry (the ability/melee slots have no file model,
// so they get procedural ones below).
const weaponHolders = WEAPONS.map(()=>new THREE.Group());
weaponHolders.forEach((h,i)=>{ gun.add(h); h.visible = i===0; });

/* ---- Red dot ----
   Guns with `redDot` (rifle, shotgun, both pistols) show a red dot when you
   aim; the sniper keeps its 4x scope. There was a modelled tube sight round
   it, and Jack had it taken off - just the dot.

   The dot is fixed to the camera, dead on the axis, because that is where
   every shot goes: the shot starts at the camera, not the barrel. A dot
   attached to the gun would move with recoil and sway and mark somewhere
   the bullet is not. */
/* A bright core with a soft halo — normal blending, not additive, which
   vanishes against a bright wall. */
const redDot = new THREE.Group();
(function buildDot(){
  const mk = (r, op) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20),
    new THREE.MeshBasicMaterial({ color:0xff2238, transparent:true, opacity:op, depthTest:false, depthWrite:false }));
    m.renderOrder = 1002; return m; };
  redDot.add(mk(0.0019, 0.28), mk(0.0008, 1));     // ~3px core, faint 7px halo at 768 high
  redDot.position.set(0, 0, -0.32); redDot.visible = false; camera.add(redDot);
})();

/* Procedural crossbow (ability slot) */
(function buildCrossbow(){
  const g=new THREE.Group(), dark=new THREE.MeshLambertMaterial({color:0x2a2420}),
        metal=new THREE.MeshLambertMaterial({color:0x4a4f57}),
        glow=new THREE.MeshBasicMaterial({color:0xff8a2a});
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.08,0.08,0.75),dark),0,0,-0.1));     // stock
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.62,0.045,0.07),metal),0,0.05,-0.34)); // limbs
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.09,0.16,0.1),dark),0,-0.12,0.08));  // grip
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.03,0.03,0.5),metal),0,0.09,-0.2));  // rail
  const bolt=at(new THREE.Mesh(new THREE.ConeGeometry(0.05,0.16,8),glow),0,0.09,-0.5);
  bolt.rotation.x=-Math.PI/2; g.add(bolt);                                            // loaded bolt
  g.scale.setScalar(0.62);                 // keep it in scale with the rifles
  g.position.set(0.02,-0.05,-0.08);
  g.userData.drawn = true;                 // replaced by Jack's crossbow model when it loads
  weaponHolders[XBOW].add(g);
})();

/* Procedural smoke launcher (smoke ability slot) — a stubby wide-bore tube
   so it reads as nothing like the crossbow at a glance. */
(function buildSmokeLauncher(){
  const g=new THREE.Group(),
        body =new THREE.MeshLambertMaterial({color:0x37414a}),
        trim =new THREE.MeshLambertMaterial({color:0x222a31}),
        band =new THREE.MeshLambertMaterial({color:0x9aa0a8});
  const tube=at(new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.15,0.62,12),body),0,0.01,-0.3);
  tube.rotation.x=Math.PI/2; g.add(tube);                                            // barrel
  const muzzle=at(new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.16,0.07,12),trim),0,0.01,-0.6);
  muzzle.rotation.x=Math.PI/2; g.add(muzzle);                                        // flared mouth
  const ring=at(new THREE.Mesh(new THREE.CylinderGeometry(0.155,0.155,0.045,12),band),0,0.01,-0.36);
  ring.rotation.x=Math.PI/2; g.add(ring);                                            // grey ID band
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.09,0.2,0.11),trim),0,-0.16,0.0));   // grip
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.07,0.07,0.2),body),0,0.12,-0.1));   // sight rail
  const can=at(new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,0.16,10),band),0,0.01,-0.62);
  can.rotation.x=Math.PI/2; g.add(can);                                              // loaded canister
  g.position.set(0.02,-0.04,-0.04);
  g.userData.drawn = true;                 // replaced by Jack's crossbow model when it loads
  weaponHolders[SMOKE].add(g);
})();

/* Procedural sensor (Silvars' V slot): a silver puck with a crimson ring,
   held face-out. Replaced by the gloved one in drawn.js. */
(function buildSensorHeld(){
  const g=new THREE.Group(),
        silver=new THREE.MeshLambertMaterial({color:0x9aa1a9}), crim=new THREE.MeshLambertMaterial({color:0xc8102e}),
        led=new THREE.MeshBasicMaterial({color:0xff3348});
  const puck=at(new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.07,0.03,16),silver),0,0,-0.28); puck.rotation.x=Math.PI/2; g.add(puck);
  const ring=at(new THREE.Mesh(new THREE.TorusGeometry(0.055,0.005,6,20),crim),0,0,-0.297); g.add(ring);
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.012,8,6),led),0,0,-0.3));
  g.position.set(0.02,-0.04,0.02);
  weaponHolders[SENSOR].add(g);
})();

/* Procedural frag grenade (Blast's G slot) */
(function buildGrenade(){
  const g=new THREE.Group(),
        body=new THREE.MeshLambertMaterial({color:0x3a4a33}),
        metal=new THREE.MeshLambertMaterial({color:0x8e959c});
  const egg=at(new THREE.Mesh(new THREE.SphereGeometry(0.075,16,12),body),0,0,-0.28);
  egg.scale.set(1,1.25,1); g.add(egg);
  for(let k=-1;k<=1;k++){ const r=at(new THREE.Mesh(new THREE.TorusGeometry(0.073,0.006,6,20),body),0,k*0.035,-0.28);
    r.rotation.x=Math.PI/2; g.add(r); }                                          // the frag grooves
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.03,0.04,10),metal),0,0.105,-0.28));   // fuse head
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.018,0.11,0.02),metal),0.035,0.07,-0.28));      // spoon
  const pin=at(new THREE.Mesh(new THREE.TorusGeometry(0.02,0.004,6,14),metal),-0.035,0.11,-0.28);
  pin.rotation.y=Math.PI/2; g.add(pin);
  g.position.set(0.02,-0.04,0.02);
  weaponHolders[GRENADE].add(g);
})();

/* Procedural blade (melee slot) */
(function buildBlade(){
  const g=new THREE.Group(),
        steel=new THREE.MeshLambertMaterial({color:0xd8dde4, emissive:0x101418}),
        grip =new THREE.MeshLambertMaterial({color:0x1b1f25}),
        gold =new THREE.MeshLambertMaterial({color:0xd8a441});
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.055,0.012,0.62),steel),0,0,-0.3));  // blade
  const tip=at(new THREE.Mesh(new THREE.ConeGeometry(0.035,0.14,4),steel),0,0,-0.66);
  tip.rotation.x=-Math.PI/2; g.add(tip);                                              // point
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.14,0.02,0.035),gold),0,0,0.02));    // guard
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.04,0.04,0.17),grip),0,0,0.12));     // handle
  g.position.set(0.05,-0.06,0.02);
  weaponHolders[BLADE].add(g);
})();
/* Real crossbow + sword models (CreativeTrio / Quaternius, FBX).
   Both arrive as a SINGLE mesh with a SINGLE material and no usable texture —
   the sword has no maps at all, the crossbow points at a palette JPG that
   isn't in the download — so there is no material name to paint by. Instead we
   cut each one into material groups along its own long axis; the fractions
   below come from measuring where the parts actually sit in the geometry.
   Lambert throughout: no metalness, no envMap, no emissive, no extra lights,
   because there's no tone mapping or environment here to light them with.
   The procedural versions above stay on screen until these land, and remain
   the fallback if a load fails. */
const ABILITY_MODELS = [
  // Limbs are the wide end and already point -Z, so no reorientation.
  { slots:[XBOW, SMOKE], url:'assets/crossbow.fbx', len:0.70, ry:0, autoOrient:false,
    pos:[0.02,-0.05,-0.08],
    split:{ axis:'z', cuts:[0.42, Infinity], colors:[0x4a4f57, 0x3a322b] } },  // limbs | stock
  // Modelled standing upright with the tip at +Y; rx lays it forward.
  { slots:[BLADE], url:'assets/sword.fbx',  len:0.82, ry:0, rx:-Math.PI/2, autoOrient:false,
    pos:[0.05,-0.06,0.02],
    split:{ axis:'z', cuts:[0.25, 0.47, Infinity], colors:[0x1b1f25, 0xd8a441, 0xd8dde4] } },  // grip | guard | blade
];

/* Reorder a mesh's triangles into contiguous material groups, split by where
   each triangle's centre falls along `axis` as a 0..1 fraction of the model's
   own bounding box. Returns a new geometry; the caller disposes the old one. */
function splitGeometryByAxis(geo, axis, cuts){
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.attributes.position, triCount = pos.count/3;
  const bb = new THREE.Box3().setFromBufferAttribute(pos);
  const lo = bb.min[axis], span = (bb.max[axis]-lo) || 1;
  const buckets = cuts.map(()=>[]);
  const v = new THREE.Vector3();
  for(let t=0;t<triCount;t++){
    let mid=0;
    for(let k=0;k<3;k++){ v.fromBufferAttribute(pos, t*3+k); mid+=v[axis]; }
    const f = ((mid/3)-lo)/span;
    let gi = cuts.findIndex(c=>f<c); if(gi<0) gi = cuts.length-1;
    buckets[gi].push(t);
  }
  const out = new THREE.BufferGeometry();
  const order = [].concat(...buckets);
  for(const name of Object.keys(src.attributes)){
    const a = src.attributes[name], n = a.itemSize;
    const arr = new a.array.constructor(order.length*3*n);
    let w = 0;
    for(const t of order) for(let k=0;k<3;k++){
      const base = (t*3+k)*n;
      for(let c=0;c<n;c++) arr[w++] = a.array[base+c];
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  let at = 0;
  buckets.forEach((list,gi)=>{ out.addGroup(at, list.length*3, gi); at += list.length*3; });
  out.computeBoundingBox(); out.computeBoundingSphere();
  if(src!==geo) src.dispose();
  return out;
}

/* Anything flagged `userData.keep` is SHARED - one geometry or material used
   by every bolt, mark or tracer of its kind - and must outlive any one of
   them. Disposing a shared material is not just a dangling reference: once
   the last material using a shader program is disposed, three DELETES the
   program, and the next one to need it compiles it again from scratch. */
function disposeTree(obj){
  obj.traverse(o=>{
    if(!o.isMesh) return;
    if(o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
    const ms = Array.isArray(o.material)?o.material:[o.material];
    ms.forEach(m=>{ if(!m || m.userData.keep) return; if(m.map) m.map.dispose(); m.dispose(); });
  });
}
/* JACK'S CROSSBOW MODEL for both the fire and the smoke ability (2026-11-15:
   he did not like the drawn one). Only the crossbow - the blade keeps its
   drawn shape. The drawn shapes above stay on screen until the file lands
   and remain the fallback if it fails. The loader removes ONLY the parts
   tagged `userData.drawn`: drawn.js puts a hand in these same holders, and
   clearing the whole holder, as the original loader did, would take the
   hand with it. The smoke slot gets a clone, which shares geometry and
   materials, so neither holder is ever disposeTree'd after this.
   RETIRED 2026-11-28: Aseed's crossbow is drawn now (drawCrossbow in
   drawn.js, Jack: "make the crossbow ... like how the other gun was made"),
   so the file is no longer loaded. Kept, switched off, in case he wants it
   back. */
const LOAD_XBOW_FBX = false;
if (LOAD_XBOW_FBX && THREE.FBXLoader) ABILITY_MODELS.filter(am => am.slots.includes(XBOW)).forEach(am=>{
  const onErr=(err)=> console.warn(`[CrimsonX] ${am.url} failed, keeping the drawn crossbow`, err);
  try {
    new THREE.FBXLoader(fbxTexMgr).load(am.url, (model)=>{
      model.traverse(o=>{
        if(!o.isMesh) return;
        const old = o.geometry;
        o.geometry = splitGeometryByAxis(old, am.split.axis, am.split.cuts);
        if(old!==o.geometry) old.dispose();
        const prev = Array.isArray(o.material)?o.material:[o.material];
        prev.forEach(m=>{ if(!m) return; if(m.map) m.map.dispose(); m.dispose(); });
        o.material = am.split.colors.map(c=>new THREE.MeshLambertMaterial({color:c}));
      });
      const { holder } = fitWeaponModel(model, am);
      holder.position.set(am.pos[0], am.pos[1], am.pos[2]);
      am.slots.forEach((slot, n)=>{
        const h = weaponHolders[slot];
        h.children.filter(c => c.userData.drawn).forEach(c => { h.remove(c); disposeTree(c); });
        h.add(n === 0 ? holder : holder.clone());
        if (slot === currentWeapon) h.traverse(o => { o.renderOrder = 1000; });   // switchWeapon does this on equip
      });
      lookSoon();
    }, undefined, onErr);
  } catch(e){ onErr(e); }
});
let comboStep = 0, comboUntil = 0, swingT = 0, swingDir = 1, swingCut = 0;
let currentWeapon = 0;
let weaponAmmo = WEAPONS.map(w=>({ mag:w.magMax, reserve:w.reserveMax }));
const curW = ()=>WEAPONS[currentWeapon];
const curAmmo = ()=>weaponAmmo[currentWeapon];

/* Hit zones — the same table the server uses, and it MUST stay in step with
   mp/server.js or target practice will teach you the wrong aim. Head hurts
   most, torso is the baseline, arms and legs hurt less. Each entry is a
   sphere per stance: [height above the feet, radius], stand / crouch / prone.
   The arms sphere wraps the torso on purpose, so a shot through the middle
   reads as torso and only the outer edge of the silhouette counts as an arm;
   hitZone drops arms whenever the torso was hit too. */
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
const MULT = { head:2.5, torso:1.0, arms:0.65, legs:0.65 };
function hitZone(o, dir, cx, cz, baseY, st){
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
/* A range target's base and size (the training statue, statue.js, stands
   on a block at 3x a player's size; a bot is base 0, scale 1, which keeps
   every old number). `botHitZone` tests a target the way hitZone tests a
   bot, in the target's own scaled frame, so its zones are a bot's zones. */
function botY(b){ return b.y || 0; }
function botS(b){ return b.s || 1; }
function botHitZone(o, dir, b){
  const s = botS(b), y = botY(b);
  if (s === 1 && y === 0) return hitZone(o, dir, b.x, b.z, 0, 0);
  const so = new THREE.Vector3(b.x + (o.x - b.x) / s, (o.y - y) / s, b.z + (o.z - b.z) / s);
  const z = hitZone(so, dir, b.x, b.z, 0, 0);
  if (z) z.t *= s;
  return z;
}
/* A gun you just paid for arrives loaded — mag and reserve both full.
   Without this you could buy a rifle mid-match and get last round's
   leftovers, or three rounds later an empty one. */
function refillWeapon(i){
  const w = WEAPONS[i]; if(!w || w.magMax === undefined) return;
  weaponAmmo[i] = { mag: w.magMax, reserve: w.reserveMax };
}
/* Everything you carry, topped up — what the resupply crate hands out. */
function refillAllWeapons(){
  WEAPONS.forEach((w,i)=>{ if(w.magMax !== undefined) refillWeapon(i); });
  reloading = false; clearTimeout(reloadTimer);
}
/* The crate dead centre of the map. The server owns the cash side; the client
   owns ammo, so it refills its own. Overridden by the snapshot in a match. */
let RESUPPLY = { x:0, z:0, radius:5.0, cash:100 };
let inResupply = false;
let lastShot=0, reloading=false, reloadTimer=null;
let aiming=false, ads=0, semiQueued=false;   // ads = smoothed 0..1 aim amount
/* One dry click per trigger PULL. An auto weapon calls shoot() every frame
   while the button is down, and an empty magazine returns before lastShot
   is touched, so the fire-rate gate never throttled it -- the empty click
   played 60 times a second for as long as you held the button. This latches
   after the first one and is released by letting go (mouseup), by switching
   weapon, or by actually firing a round. */
let dryClicked=false;
/* What you can cycle through: the guns you bought, in the order you bought
   them, then the blade on the end. The crossbow and smoke are abilities —
   they live on their own keys and are deliberately NOT in this list, so the
   scroll wheel never lands on them mid-fight.
   Target practice has no economy, but you still carry only TWO mains and ONE
   sidearm (Jack, 2026-12-05: "hold 3 weapon only 2 main 1 side"): the
   armory there is free, and taking a gun swaps out one of the same kind. */
let practiceGuns = [0, 1, 3];                 // the range's loadout: RIFLE, SNIPER, PISTOL to start
function practiceTake(i){
  if(practiceGuns.includes(i)) return;
  const isMain = MAIN_SLOTS.includes(i);
  if(!isMain && !SIDE_SLOTS.includes(i)) return;
  const kind = practiceGuns.filter(g => MAIN_SLOTS.includes(g) === isMain);
  if(kind.length >= (isMain ? MAX_MAIN : MAX_SIDE)){
    const out = kind.includes(currentWeapon) ? currentWeapon : kind[0];   // the one in your hands goes, else the oldest
    practiceGuns[practiceGuns.indexOf(out)] = i;                           // same place, so the number keys stay put
  } else {
    let at = practiceGuns.length; if(isMain){ at = practiceGuns.findIndex(g => !MAIN_SLOTS.includes(g)); if(at < 0) at = practiceGuns.length; }
    practiceGuns.splice(at, 0, i);                                         // mains first, the sidearm last
  }
}
function inventory(){
  if(myAgent === 'txf') return [MINIGUN, TXFMSL, INFERNO, ARCBLADES];   // TxF: his own four, nothing else
  if(gameMode !== 'mp') return [...practiceGuns, BLADE];
  return [...myGuns, BLADE];
}
function canEquip(i){
  const w = WEAPONS[i]; if(!w) return false;
  if(w.txf || myAgent === 'txf') return !!w.txf && myAgent === 'txf';   // his weapons are his alone, and he has no others
  if(w.ability) return agentHas(i);          // only your own agent's abilities
  if(gameMode !== 'mp') return (MAIN_SLOTS.includes(i) || SIDE_SLOTS.includes(i)) ? practiceGuns.includes(i) : true;   // the range: only the three you carry
  return inventory().includes(i);
}
/* Called when the loadout changes: if you're holding something you no longer
   own, drop to the first thing in the list rather than leaving a phantom gun
   in hand. */
function ensureValidWeapon(){
  if(canEquip(currentWeapon)) return;
  const inv = inventory();
  switchWeapon(inv.length ? inv[0] : XBOW);
}
/* You are never left holding a spent ability.

   An ability at zero charges does nothing but make the fire button beep, and
   the old behaviour was to leave it in your hands until you noticed and
   switched yourself - which, mid-fight, is exactly when you don't. Firing
   the last charge now drops you straight back to a real weapon, and trying
   to equip a spent one is refused rather than honoured.

   "Main weapon" is the first GUN in your list: that list is purchase order,
   so it is the one you bought first. The blade is the floor, because it is
   the one thing you always have - in multiplayer a lost round strips your
   guns and leaves nothing else.

   Practice with noCooldown on never counts as spent; charges don't run down
   there, so there is nothing to drop out of. */
function abilitySpent(i){
  const w = WEAPONS[i];
  if(!w || !w.ability || training('noCooldown')) return false;
  if(i === SENSOR) return typeof silv !== 'undefined' && sensorHave(performance.now()) <= 0;   // both recharging
  if(i === MISSILE) return typeof salvo !== 'undefined' && !missileReady();                    // one in the air, or cooling down
  if(i === BOMBCAR) return typeof dm !== 'undefined' && dmCarHave(performance.now()) <= 0;     // both cars out
  if(i === SEARCH) return typeof wd !== 'undefined' && !wdLightReady();                        // the lamp is cooling
  if(i === STING) return typeof mb !== 'undefined' && mbDarts('heal') + mbDarts('poison') <= 0;   // both kinds out
  return (abilityCharges[i] | 0) <= 0;
}
function fallbackWeapon(){
  const gun = inventory().find(i => i !== BLADE && !WEAPONS[i].ability);
  return gun === undefined ? BLADE : gun;
}
function dropSpentAbility(){
  if(!abilitySpent(currentWeapon)) return false;
  switchWeapon(fallbackWeapon());
  return true;
}

/* Scroll through the list. Starting from an ability (which isn't in it) we
   enter at the top rather than jumping somewhere arbitrary. */
function cycleWeapon(dir){
  const inv = inventory(); if(!inv.length) return;
  const at = inv.indexOf(currentWeapon);
  const next = at < 0 ? 0 : (at + dir + inv.length) % inv.length;
  switchWeapon(inv[next]);
}
function switchWeapon(i){
  if(i===currentWeapon || i<0 || i>=WEAPONS.length) return;
  if(!canEquip(i)){ Sfx.empty(); return; }   // you don't own that one
  if(abilitySpent(i)){ Sfx.empty(); return; }  // nothing left in it to throw
  currentWeapon=i; reloading=false; clearTimeout(reloadTimer); reloadSfxTimers.forEach(clearTimeout); semiQueued=false;
  dryClicked=false;                 // a new gun deserves its own dry click
  weaponHolders.forEach((h,idx)=> h.visible = idx===i);
  // marks draw with depthTest off at renderOrder 900; the viewmodel has to
  // come after them or an enemy silhouette paints over your own gun
  weaponHolders[i].traverse(o=>{ o.renderOrder = 1000; });
  Sfx.swap(); updateHUD();
}

/* =============================================================
   Crimson X — input.js  (7 of 10 in load order)

   Keyboard and mouse, and firing every weapon.

   These files are CLASSIC scripts sharing ONE global scope, loaded in
   the order index.html lists them. That order is the whole contract:
   this file runs after session.js and before effects.js, and anything it
   references at load time must already have run. Function declarations
   hoist and are safe anywhere; a top-level const is not.
   ============================================================= */

/* ---- Input ---- */
const keys={}; let pointerLocked=false, wantFire=false;
/* Keystrokes aimed at a form field must never reach the game bindings.
   'o' was the visible one — it sits above the gameState guard below, so
   typing it opened the graphics panel AND preventDefault ate the character,
   making it impossible to put an o in your callsign. Every other bound
   letter (r, g, x, f, v, c, z) was being swallowed the same way, and Tab
   jumped to the armory instead of the next field. */
function typingInField(t){
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
addEventListener('keydown',e=>{
  if(typingInField(e.target)) return;            // let the field have it
  if(playLoading){ if(e.code==='Escape') quitToMenu(); return; }   // the loading screen: nothing but Esc (session.js)
  keys[e.code]=true;
  if(e.code==='KeyO'){ e.preventDefault();
    document.getElementById('settings').classList.contains('hidden') ? openSettings() : closeSettings(); return; }
  if(gameState!=='playing') return;
  if(e.code==='Tab'){ e.preventDefault(); toggleArmory(); return; }
  if(typeof gnKeyTaken === 'function' && gnKeyTaken(e)) return;   // 加尼耶 at his tablet: the keys drive the 战车 (garnier.js)
  /* shocked against a wall by an Air Charge (aircharge.js): no jump, abilities, kit or crouch for that second */
  if(typeof airShocked === 'function' && airShocked() && ['Space','KeyG','KeyX','KeyV','Digit5','KeyH','KeyC','KeyF'].includes(e.code)) return;
  /* LOOK WITH: ARROW KEYS (Jack, 2026-12-07). The arrows turn the view (loop.js
     keyLook); his arrow keys carry Home / PgUp / PgDn / End, so those count too.
     F fires and / aims in that mode only; the mouse still works as before. */
  const LOOKDIR = { ArrowUp:'up', PageUp:'up', ArrowDown:'down', PageDown:'down', ArrowLeft:'left', Home:'left', ArrowRight:'right', End:'right' }[e.code];
  if(LOOKDIR){ e.preventDefault(); if(supplyOpen()) supplyArrow(LOOKDIR); return; }
  if(e.code==='Digit5'){ if(!e.repeat) supplyKey(true); return; }   // 5: the supply wheel (supply.js), held
  if(SETTINGS.lookKeys && !paused){
    if(e.code==='KeyF'){ if(!e.repeat) btnDown(0); return; }
    if(e.code==='Slash'){ e.preventDefault(); if(!e.repeat){ if(typeof bc !== 'undefined') bc.rmb = true; btnDown(2); } return; }
  }
  if(e.code==='KeyR') reload();
  // Number keys select by POSITION in your list: whatever you bought first is
  // 1, the next is 2, and the blade sits on the end. They are not tied to a
  // particular weapon any more.
  const digit = /^Digit([1-9])$/.exec(e.code);
  if(digit){ const inv = inventory(), at = +digit[1] - 1;
             if(at < inv.length) switchWeapon(inv[at]); }
  if(camBotOn() && (e.code==='Space' || e.code==='KeyC')) return;   // Camehra's camera bot: Space rises and C sinks it, the body stays put
  if(e.code==='Space' && !e.repeat){ if(!txfSpace()) jumpPressed=true; }   // edge, so holding won't spam; TxF: a double tap flies
  // the med kit is on the 5 wheel now (supply.js); an ability stops the heal and goes ahead
  if(medOn() && (e.code==='KeyG' || e.code==='KeyX' || e.code==='KeyV')){ medAuto = false; medKey(false); }
  if(((typeof bcDazed === 'function' && bcDazed()) || (typeof gnEmped === 'function' && gnEmped())) && (e.code==='KeyG' || e.code==='KeyX' || e.code==='KeyV')){ Sfx.empty(); return; }   // dazed by a stun bomb (beacon.js) or hit by an EMP mine (garnier.js): no abilities
  // G and X are the agent's: a weapon slot to equip, or an instant ability
  if(typeof ghPlucking === 'function' && ghPlucking() && (e.code==='KeyG' || e.code==='KeyX' || e.code==='KeyV')){ Sfx.empty(); return; }   // pulling 信标's spikes out: no hand free (ghost.js)
  if(e.code==='KeyG' && !e.repeat){ const g = agent().g; if(g === 'focus') startFocus(); else if(typeof g === 'string') useAgentKey(g); else if(g != null) switchWeapon(g); }   // null: Camehra has no G
  if(e.code==='KeyX' && !e.repeat){ const x = agent().x; if(x === 'bolt') boltKey(true); else if(x === 'zone') startZone(); else if(typeof x === 'string') useAgentKey(x); else switchWeapon(x); }
  if(e.code==='KeyM' && !e.repeat){ e.preventDefault(); cycleMap(); }   // small -> large -> site
  if(e.code==='KeyH' && !e.repeat && !(typeof ghKey === 'function' && ghKey(true)) && typeof missionKey === 'function') missionKey(true);   // the use key: fuses and the drive (mission.js)
  if(e.code==='KeyV' && !e.repeat && agent().v != null){ const v = agent().v; if(v === 'dash') startDash(); else if(v === 'roll') startRoll();
    else if(typeof v === 'number') switchWeapon(v);   // Silvars: the sensor, into your hand
    else useAgentKey(v); }
  if(e.code==='KeyC' && typeof svKickKey === 'function' && svKickKey(e.repeat)) return;   // 深蓝 in his rage: C is the kick, not crouch (sineva.js)
  if(e.code==='KeyC' && txfFlying()) return;            // TxF in the air: C is down, not crouch
  if(e.code==='KeyC'){
    // sprinting -> slide; otherwise it's the normal crouch toggle
    // slide if you're sprinting OR still carrying speed (e.g. out of a roll)
    if(slideOn() && (me.sprinting || me.hv.length()>8.5) && me.onGround && slideT<=0) startSlide();
    else me.stance = me.stance==='crouch' ? 'stand' : 'crouch';
  }
  if(e.code==='KeyZ') me.stance = me.stance==='prone'  ? 'stand' : 'prone'; });

function startRoll(){
  const now=performance.now();
  // a roll may cancel a slide — that chain is the whole point
  if(gameState!=='playing' || !me.alive || rollT>0 || now<rollCdUntil) return;
  // in the air after a jump, or falling: roll on landing (a landing roll halves Aseed's fall damage)
  if(!me.onGround){ if(me.jumped || me.vy < -1) rollQueued=true; return; }
  const jumpRoll = rollQueued || now-jumpLandAt < ROLL.jumpWinMs;
  rollQueued=false;
  slideT=0;
  // roll the way you're moving; straight ahead if you're standing still
  const fwd=new THREE.Vector3(-Math.sin(me.yaw),0,-Math.cos(me.yaw));
  const rgt=new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw));
  const d=new THREE.Vector3();
  if(keys['KeyW'])d.add(fwd); if(keys['KeyS'])d.sub(fwd); if(keys['KeyD'])d.add(rgt); if(keys['KeyA'])d.sub(rgt);
  if(d.lengthSq()===0) d.copy(fwd);
  rollDir.copy(d.normalize()); rollDur=ROLL.dur*(jumpRoll ? ROLL.jumpMul : 1); rollT=rollDur; Sfx.roll();
  rollCdUntil = training('noCooldown') ? 0 : now+ROLL.cdMs;
  // lean the camera the way we're rolling, and pitch it the way we're going:
  // sideways rolls lean, forward/back rolls somersault
  rollLean = -rollDir.dot(new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw)));
  rollFwd  =  rollDir.dot(fwd);
  // velocity ramps in via the rate-30 easing below — punchy but not a jump
  me.stance='stand'; Sfx.land();
}
function startDash(){
  const now=performance.now();
  if(gameState!=='playing' || !me.alive || dashT>0 || now<dashCdUntil) return;
  const fwd=new THREE.Vector3(-Math.sin(me.yaw),0,-Math.cos(me.yaw));
  const rgt=new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw));
  const d=new THREE.Vector3();
  if(keys['KeyW'])d.add(fwd); if(keys['KeyS'])d.sub(fwd); if(keys['KeyD'])d.add(rgt); if(keys['KeyA'])d.sub(rgt);
  if(d.lengthSq()===0) d.copy(fwd);
  dashDir.copy(d.normalize()); dashT=DASH.dur;
  dashCdUntil = training('noCooldown') ? 0 : now+DASH.cdMs;
  if(me.vy < 0) me.vy = 0;
  Sfx.dash();
}
/* In a match the server decides: it checks the agent, the phase and the
   cooldown, and answers with a `zone` event that sets the timers here. On
   the range there is nobody to ask. */
function startZone(){
  const now=performance.now();
  if(gameState!=='playing' || !me.alive) return;
  if(now < zoneReadyAt){ Sfx.empty(); return; }
  if(gameMode==='mp'){ if(socket) socket.emit('zone'); return; }
  zoneUntil = now + ZONE.ms;
  zoneReadyAt = training('noCooldown') ? zoneUntil : zoneUntil + ZONE.cdMs;
  Sfx.zone();
}
/* Aseed's G. Like the zone: the server decides in a match, the range here. */
function startFocus(){
  const now=performance.now();
  if(gameState!=='playing' || !me.alive) return;
  if(now < focusReadyAt){ Sfx.empty(); return; }
  if(gameMode==='mp'){ if(socket) socket.emit('focus'); return; }
  focusUntil = now + FOCUS.ms;
  focusReadyAt = training('noCooldown') ? focusUntil : focusUntil + FOCUS.cdMs;
  Sfx.zone();
}
/* Aseed's X. A tap takes the crossbow out with the loaded bolt; held for
   BOLT_HOLD_MS it swaps fire and smoke (and the bolt in hand, if it is out). */
let boltTimer = 0, boltSwapped = false;
function boltKey(down){
  if(down){
    clearTimeout(boltTimer); boltSwapped = false;
    boltTimer = setTimeout(() => {
      if(!keys['KeyX'] || gameState !== 'playing') return;
      boltSwapped = true;
      aseedBolt = aseedBolt === 'smoke' ? 'fire' : 'smoke';
      const held = currentWeapon === XBOW || currentWeapon === SMOKE;
      if(held) switchWeapon(boltSlot()); else Sfx.swap();
      configureTiles();
      toast(aseedBolt === 'smoke' ? t('bolt.smoke') : t('bolt.fire'));
    }, BOLT_HOLD_MS);
    return;
  }
  clearTimeout(boltTimer);
  if(!boltSwapped && gameState === 'playing' && !medOn()) switchWeapon(boltSlot());
  boltSwapped = false;
}
/* T, the med kit: held or let go. The server heals in a match. */
function medKey(down){
  if(down && (gameState !== 'playing' || !me.alive)) return;
  if(medHeld === down) return;
  medHeld = down;
  if(down){ aiming = false; if(chargeFrom) chargeFrom = 0; }
  if(gameMode === 'mp' && socket) socket.emit('medkit', { on: down });
}
function startSlide(){
  const now=performance.now();
  if(now<slideCdUntil || !me.alive) return;
  const fwd=new THREE.Vector3(-Math.sin(me.yaw),0,-Math.cos(me.yaw));
  const rgt=new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw));
  const d=new THREE.Vector3();
  if(keys['KeyW'])d.add(fwd); if(keys['KeyS'])d.sub(fwd); if(keys['KeyD'])d.add(rgt); if(keys['KeyA'])d.sub(rgt);
  if(d.lengthSq()===0) d.copy(fwd);
  const BS = myAgent === 'kage' ? BEACON.slide : null;   // 影's slide (was 信标's, 2026-12-07) (robots.js), D-Wolf style
  slideDir.copy(d.normalize()); slideT=BS ? BS.dur : SLIDE.dur;
  // keep whatever speed you already had, so a slide out of a roll stays fast
  slideSpd=BS ? BS.speed : Math.max(SLIDE.speed, me.hv.length());
  slideLean = -slideDir.dot(new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw)));
  slideCdUntil=now+(BS ? BS.cdMs : SLIDE.cdMs); me.stance='crouch'; Sfx.step(true); me.slideY=undefined;
}
addEventListener('keyup',e=>{ keys[e.code]=false;
  if(e.code==='Digit5') supplyKey(false);
  if(e.code==='KeyF' && SETTINGS.lookKeys) btnUp(0);
  if(e.code==='Slash' && SETTINGS.lookKeys){ if(typeof bc !== 'undefined') bc.rmb = false; btnUp(2); }
  if(e.code==='KeyX' && agent().x === 'bolt') boltKey(false);
  if(e.code==='KeyH' && typeof ghKey === 'function') ghKey(false);
  if(e.code==='KeyH' && typeof missionKey === 'function') missionKey(false);
  if(e.code==='KeyV' && agent().v === 'laser') laserKey(false); });   // TxF: the laser fires while V is held
addEventListener('mousemove',e=>{ if(!pointerLocked || playLoading) return;
  if(typeof missileOn === 'function' && missileOn()){ steerMissile(e.movementX, e.movementY); return; }   // Salvo flying his missile
  if(typeof gnDriving === 'function' && gnDriving()){ gnLook(e.movementX, e.movementY); return; }   // 加尼耶: the 战车's turret
  if(camBotOn()){ camBotLook(e.movementX, e.movementY); return; }      // Camehra flying his camera bot
  if(supplyOpen()){ supplyPoint(e.movementX, e.movementY); return; }   // the 5 wheel is open: the mouse points, the view holds
  /* SETTINGS.sens scales it (GAMEPLAY tab). 0.0022 rad a count is the 1x it
     always was, so nobody's aim moves unless they ask for it to. */
  const sens = 0.0022*(SETTINGS.sens || 1)*(1 - ads*0.65)/camVZoom();   // slower, steadier aim while ADS; and while Camehra's V zooms
  me.yaw-=e.movementX*sens; me.pitch-=e.movementY*sens;
  const l=Math.PI/2-0.05; me.pitch=Math.max(-l,Math.min(l,me.pitch)); });
addEventListener('mousedown',e=>btnDown(e.button));
addEventListener('mouseup',e=>btnUp(e.button));
/* a press of the fire (0) or aim (2) button: the mouse, or F and / with LOOK WITH: ARROW KEYS */
function btnDown(button){
  const e = { button };
  if(playLoading) return;                       // the loading screen (session.js)
  if(supplyOpen()) return;                      // the 5 wheel is open: no shot, no aim
  if(typeof gnDriving === 'function' && gnDriving()){ if(pointerLocked || SETTINGS.lookKeys) gnBtn(button, true); return; }   // 加尼耶: the 战车's guns
  if(e.button===0 && medAuto && gameState==='playing'){ medAuto = false; medKey(false); }   // shooting stops the wheel's heal
  /* Salvo: aiming the barrage, left-click calls it in and right-click calls it
     off; while a missile flies, left-click sets it off where it is */
  if(typeof salvo !== 'undefined' && salvo.aiming && pointerLocked){ if(e.button===0) barrageConfirm(); else if(e.button===2) salvoAimOff(); return; }
  /* TxF: aiming the teleport, left-click goes and right-click calls it off */
  if(typeof txf !== 'undefined' && txf.aiming && pointerLocked){ if(e.button===0) teleConfirm(); else if(e.button===2) teleAimOff(); return; }
  if(typeof missileOn === 'function' && missileOn()){ if(e.button===0 && pointerLocked) missileDetonate(salvo.missile.pos.clone()); return; }
  if(camBotOn()) return;                                                // the camera bot carries no gun
  if(typeof airShocked === 'function' && airShocked()) return;          // shocked against a wall (aircharge.js): no shot, swing or charge
  if(typeof ghPlucking === 'function' && ghPlucking()) return;          // pulling 信标's spikes out (ghost.js)
  if(e.button===0){ wantFire=true; semiQueued=true; }
  // crossbow: right-click switches fire mode instead of aiming
  if(e.button===2 && typeof bcSwinging === 'function' && bcSwinging()) return;   // 信标 on the rope: right-click is the reel (beacon.js)
  if(e.button===2 && curW().kind === 'arc'){ arcBurst(); return; }   // TxF's blades: the lightning burst
  if(e.button===2){ if(curW().melee) startCharge();                 // the blade: hold to charge a cut
                    else if(curW().ability && curW().kind !== 'sensor' && curW().kind !== 'missile' && curW().kind !== 'binoc' && curW().kind !== 'bombcar' && curW().kind !== 'aircharge' && curW().kind !== 'sting' && curW().kind !== 'search'){ ricochet=!ricochet; Sfx.swap(); updateHUD(); }
                    else aiming=true; } }   // abilities don't ADS
function btnUp(button){
  if(typeof gnBtn === 'function') gnBtn(button, false);
  if(button===0){ wantFire=false; dryClicked=false; }   // the next pull may click again
  if(button===2){ aiming=false; if(chargeFrom) releaseCharge(); } }
/* Scroll to change weapon: through your guns and the blade, never onto the
   crossbow or smoke — landing on an ability mid-fight because you nudged the
   wheel would be miserable. They stay on G and H. */
addEventListener('wheel', e=>{
  if(gameState!=='playing' || !pointerLocked || paused) return;
  if(Math.abs(e.deltaY) < 1) return;
  e.preventDefault();
  if(typeof gnDriving === 'function' && gnDriving()) return;
  if(camBotOn()){ camBotZoom(e.deltaY > 0 ? 1 : -1); return; }      // the camera bot: the wheel is its zoom
  cycleWeapon(e.deltaY > 0 ? 1 : -1);
}, { passive:false });

addEventListener('contextmenu',e=> e.preventDefault());   // right-click = aim, not menu
document.addEventListener('pointerlockchange',()=>{
  pointerLocked = document.pointerLockElement===canvas;
  // Esc releases the mouse — treat that as "pause", unless another panel
  // (armory / settings) is what deliberately released it.
  if(!pointerLocked && gameState==='playing' && !paused && !armoryOpen && !playLoading && !(typeof debriefOn==='function' && debriefOn())
     && document.getElementById('settings').classList.contains('hidden')){
    openPause();
  }
});
canvas.addEventListener('click',()=>{
  if(gameState==='playing' && me.alive && !pointerLocked && !playLoading && !(typeof debriefOn==='function' && debriefOn())) lockPointer();
  else if(gameState==='playing' && specOn) cycleSpectate(1);     // eliminated: next survivor
});

/* ---- Shooting ---- */
const _ray = new THREE.Raycaster();
function raySphere(o,dir,cx,cy,cz,r){ const ox=o.x-cx,oy=o.y-cy,oz=o.z-cz; const b=ox*dir.x+oy*dir.y+oz*dir.z; const c=ox*ox+oy*oy+oz*oz-r*r; const disc=b*b-c; if(disc<0) return Infinity; const t=-b-Math.sqrt(disc); return t>0?t:Infinity; }
let reloadStart=0;
const RELOAD_LINES=['Reloading!','Reloading, cover me!','Changing mags!'];
function reload(){ const w=curW();
  if(w.txf){ if(w.kind === 'inferno') infernoReload(); return; }   // TxF's own: only the INFERNO reloads
  if(w.ability) return;                       // the crossbow recharges, it doesn't reload
  const a=curAmmo();
  if(reloading||a.mag===w.magMax||a.reserve<=0) return; reloading=true;
  // the magazine is the server's; it runs its own timer and corrects us
  if(gameMode==='mp' && socket) socket.emit('reload', { w: currentWeapon });
  reloadStart=performance.now(); updateHUD();
  // voice call-out + timed magazine sounds across the reload
  Voice.say(RELOAD_LINES[Math.floor(Math.random()*RELOAD_LINES.length)]);
  Sfx.magOut();
  const rms=reloadMsNow(w);          // the zone reloads faster; so must the sounds
  const t1=setTimeout(()=>Sfx.magIn(), rms*0.55);
  const t2=setTimeout(()=>Sfx.bolt(),  rms*0.85);
  reloadTimer=setTimeout(()=>{ const need=w.magMax-a.mag, take=Math.min(need,a.reserve); a.mag+=take; a.reserve-=take; reloading=false; updateHUD(); }, rms);
  reloadSfxTimers=[t1,t2]; }
let reloadSfxTimers=[];
/* The charged cut (HEAVY, weapons.js). */
function startCharge(){
  const now=performance.now(), w=curW();
  if(!w.melee || !me.alive || chargeFrom || gameState!=='playing' || paused) return;
  if(now-lastShot<w.fireRate || swingT>0.4) return;          // let the last cut land first
  chargeFrom=now; Sfx.swap();
  if(gameMode==='mp' && socket) socket.emit('meleeCharge');
}
function releaseCharge(){
  const now=performance.now(), w=curW(), held=now-chargeFrom;
  chargeFrom=0;
  if(!w.melee || !me.alive) return;
  if(held<HEAVY.minMs){ if(gameMode==='mp' && socket) socket.emit('meleeCharge', { off:true }); return; }   // called off
  const k=Math.min(1, (held-HEAVY.minMs)/(HEAVY.fullMs-HEAVY.minMs));
  const dmg=Math.round((HEAVY.min+(HEAVY.max-HEAVY.min)*k) * heavySpeedMul(Math.hypot(me.hv.x, me.hv.z))), reach=w.reach+HEAVY.reachAdd*k;
  lastShot=now; swingT=1; swingCut=HEAVY.cut; comboStep=0; comboUntil=0; Sfx.swap();
  const dir=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(me.pitch,me.yaw,0,'YXZ'));
  const o=camera.position.clone();
  if(gameMode==='mp' && socket){ socket.emit('melee',{ ox:o.x,oy:o.y,oz:o.z, dx:dir.x,dy:dir.y,dz:dir.z, heavy:true }); updateHUD(); return; }
  let best=null, bestD=Infinity;
  for(const b of localBots){ if(!b.alive) continue;
    const to=new THREE.Vector3(b.x-o.x, botY(b)+1.1*botS(b)-o.y, b.z-o.z); const d=to.length()-(botS(b)-1)*0.45;
    if(d>reach) continue;
    if(to.normalize().dot(dir) < w.arc) continue;
    if(d<bestD){ bestD=d; best=b; } }
  if(best){
    best.hp-=dmg*wdDmgMul(); hitmark(); Sfx.hit(); if(k>=1){ gunKick=1; Sfx.land(); }
    if(best.hp<=0 && best.alive){ best.alive=false; best.mesh.visible=false; extinguish(best);
      localKills++; creditKill(); setTimeout(()=>respawnLocalBot(best),2000); }
  }
  updateHUD();
}
function shoot(){
  const now=performance.now(), w=curW();
  if(reloading||now-lastShot<w.fireRate/(typeof wdRateMul === 'function' ? wdRateMul(w) : 1)||!me.alive) return;   // 典狱长 Enhanced fires faster (warden.js)
  if(medOn()) return;                               // healing: the gun stays down (the med kit, T)
  if(plating()) return;                             // putting on armor: the gun waits 1 s

  // --- BLADE: five-hit melee combo, cone hit test in front of you ---
  if(w.melee){
    if(chargeFrom) return;                          // charging: the release is the cut
    lastShot=now;
    if(now>comboUntil) comboStep=0;                 // chain timed out
    swingT=1; swingDir=-swingDir;                   // alternate slash direction
    swingCut=comboStep;                             // which of the five cuts to draw (drawn.js SWORD_CUTS)
    Sfx.swap();
    const dir=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(me.pitch,me.yaw,0,'YXZ'));
    const o=camera.position.clone();
    const dmg=w.combo[Math.min(comboStep, w.combo.length-1)];
    const finisher = comboStep===w.combo.length-1;

    if(gameMode==='mp' && socket){
      socket.emit('melee',{ ox:o.x,oy:o.y,oz:o.z, dx:dir.x,dy:dir.y,dz:dir.z });
      comboStep=(comboStep+1)%w.combo.length; comboUntil=now+w.comboWindowMs; updateHUD();
      return;
    }
    // local (target practice): nearest target inside the reach cone
    let best=null, bestD=Infinity;
    for(const b of localBots){ if(!b.alive) continue;
      const to=new THREE.Vector3(b.x-o.x, botY(b)+1.1*botS(b)-o.y, b.z-o.z); const d=to.length()-(botS(b)-1)*0.45;
      if(d>w.reach) continue;
      if(to.normalize().dot(dir) < w.arc) continue;  // outside the swing arc
      if(d<bestD){ bestD=d; best=b; } }
    if(best){
      best.hp-=dmg*wdDmgMul(); hitmark(); Sfx.hit();
      if(finisher){ gunKick=1; Sfx.land(); }
      if(best.hp<=0 && best.alive){ best.alive=false; best.mesh.visible=false; extinguish(best);
        localKills++; creditKill(); setTimeout(()=>respawnLocalBot(best),2000); }
    }
    /* Every swing moves the chain on, hit or miss (Jack, 2026-11-22: "i can
       do it anytime anywhere it doesnt have to be only when i hit
       someone"). Stop swinging for comboWindowMs and it starts again. */
    comboStep=(comboStep+1)%w.combo.length; comboUntil=now+w.comboWindowMs;
    updateHUD();
    return;
  }

  // --- TxF's own minigun and missile (txf.js) ---
  if(w.txf){ txfWeaponShot(w, now); return; }

  // --- CROSSBOW ability: spends a charge, launches a real flaming arrow ---
  // --- SENSOR (Silvars): held like the grenade, the click puts it on the wall ---
  if(w.kind === 'sensor'){
    lastShot=now;
    if(useSensor()){ abilityTick(); if(abilitySpent(SENSOR)) switchWeapon(fallbackWeapon()); }
    updateHUD();                                     // placed: keep holding the second, or back to your gun when both are out
    return;
  }
  /* 德穆兰's bomb car: held on G, the click throws it and her gun comes back */
  if(w.kind === 'bombcar'){ lastShot=now; if(dmCarKey()) switchWeapon(fallbackWeapon()); updateHUD(); return; }
  /* Salvo's binoculars: a click while looking through them calls the barrage */
  if(w.kind === 'binoc'){ lastShot=now; binocClick(); updateHUD(); return; }
  if(w.kind === 'search') return;                   // 典狱长's searchlight has no trigger: it is lit while it is out (warden.js)
  /* 曼巴's sting gun: a dart of the loaded kind (mamba.js) */
  if(w.kind === 'sting'){ lastShot=now; mbFire(); return; }
  /* Salvo's launcher: aimed (right-click held) it is guided, from the hip it flies straight */
  if(w.kind === 'missile'){
    lastShot=now;
    if(missileFire(ads > 0.6)){ gunKick=1; aiming=false; switchWeapon(fallbackWeapon()); }
    updateHUD();
    return;
  }
  if(w.ability){
    abilityTick();
    if(abilityCharges[currentWeapon]<=0){ Sfx.empty(); dropSpentAbility(); return; }
    if(!training('noCooldown')){                 // practice: charges never run down
      abilityCharges[currentWeapon]--; abilityRecharge[currentWeapon].push(now + w.cooldownMs);
    }
    lastShot=now; gunKick=1; Sfx.shoot(w); updateHUD();
    /* Blast's Air Charge (aircharge.js): straight down the aim, no drop */
    if(w.kind === 'aircharge'){ fireAirCharge(); dropSpentAbility(); return; }
    if(w.kind === 'grenade' || w.kind === 'incen'){
      /* A lob, not a bolt: thrown along the view with some lift, and the
         simulation (server in a match, effects.js on the range) does the
         bouncing and the fuse. It leaves from just below the eye so it does
         not spawn inside your own face. */
      const look=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(me.pitch,me.yaw,0,'YXZ'));
      const o=camera.position.clone().addScaledVector(look,0.5); o.y-=0.15;
      const v=look.clone().multiplyScalar(w.speed); v.y+=3.5;
      v.x+=me.hv.x*0.5; v.z+=me.hv.z*0.5;                 // a throw carries some of your run
      if(w.kind === 'incen'){                          // Salvo: right-click picked fire or frag
        if(gameMode==='mp' && socket) socket.emit('incen',{ ox:o.x,oy:o.y,oz:o.z, vx:v.x,vy:v.y,vz:v.z, frag:ricochet?1:0 });
        else spawnLocalGrenade(o, v, ricochet ? { cfg:SALVO.frag, fuseMs:SALVO.incen.fragFuseMs } : { incen:true });
      }
      else if(gameMode==='mp' && socket) socket.emit('grenade',{ ox:o.x,oy:o.y,oz:o.z, vx:v.x,vy:v.y,vz:v.z });
      else spawnLocalGrenade(o, v);
      dropSpentAbility();
      return;
    }
    /* Aim FIRST, kick after. This kicked the view up before working out
       where the bolt was going, so every bolt left along the post-recoil
       angle rather than the one you aimed — 0.6m high at 30m on the
       crossbow. The gun path has done it in this order for ages; the
       abilities were simply never given the same treatment. */
    const dir=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(me.pitch,me.yaw,0,'YXZ'));
    if(!training('noSpread')){ dir.x+=(Math.random()-0.5)*w.spread; dir.y+=(Math.random()-0.5)*w.spread; dir.z+=(Math.random()-0.5)*w.spread; }
    dir.normalize();
    /* The bolt FLIES along the aim line; only its appearance starts at the
       barrel.

       There is no single launch direction from an offset muzzle that meets
       the crosshair at every range: aim it at a convergence point and the
       bolt is on one side before that point and the other side after it.
       Worse, picking that point from "whatever the aim ray hits" made it
       jump between 23m, 36m and 45m depending on what happened to be behind
       the target, so the bolt drifted left or right unpredictably.

       So the simulated bolt is spawned ON the camera axis and fired straight
       down it — it goes exactly where the crosshair points, at any range.
       The muzzle offset is applied to the RENDERED arrow instead and decays
       over BOLT_SHOW (see effects.js), so it still looks like it leaves the
       crossbow. Gravity is untouched; the crossbow still arcs. */
    /* ON the aim line, and only the LOOK starts at the barrel.

       This used to spawn BOLT_DROP (0.3m) below the crosshair along the
       camera up vector, so the bolt flew parallel to the aim line but a
       constant 30cm under it. That was invisible while bolt damage was flat
       and the bolt's head sphere was a fat r0.34 — 0.34 > 0.30, so a bolt
       aimed at the head still clipped the bottom of it. Fitting that sphere
       to the model (r0.19) made the 30cm fatal: aiming dead at a head put
       the bolt 11cm outside it, EVERY time, so the head became unhittable
       and every shot read as a torso hit.

       So the simulated bolt spawns on the axis, and the muzzle offset is
       handed to the renderer to decay over BOLT_SHOW — which is what
       multiplayer already did for server-driven arrows, and now what the
       practice range does for its own. Gravity is untouched; it still arcs. */
    const o = camera.position.clone().addScaledVector(dir, 0.9);
    const vis = muzzleWorld().clone().sub(o);       // the visual offset to decay
    noteOwnBolt(vis);

    if(w.kind==='smoke'){
      if(gameMode==='mp' && socket) socket.emit('smokebolt',{ ox:o.x,oy:o.y,oz:o.z, dx:dir.x,dy:dir.y,dz:dir.z, ric:ricochet?1:0 });
      else spawnLocalArrow(o,dir,w,ricochet,vis);
    } else if(gameMode==='mp' && socket)
      socket.emit('arrow',{ ox:o.x,oy:o.y,oz:o.z, dx:dir.x,dy:dir.y,dz:dir.z, ric:ricochet?1:0 });
    else spawnLocalArrow(o,dir,w,ricochet,vis);
    me.pitch=Math.min(me.pitch + w.recoil, Math.PI/2-0.05);   // kick, now it has left
    dropSpentAbility();          // that was the last charge - back to a real weapon
    return;
  }

  const a=curAmmo();
  /* Empty: one click, not a stream of them. Holding the button on an auto
     weapon runs this every frame and nothing here moves lastShot, so the
     fire-rate gate above cannot throttle it. dryClicked latches until you
     let go. The reload attempt still runs every frame, which is what makes
     an empty gun reload itself the moment it can. */
  if(a.mag<=0){ if(!dryClicked){ dryClicked=true; Sfx.empty(); } reload(); return; }
  lastShot=now; dryClicked=false; if(!training('infAmmo')) a.mag--;   // practice: the mag never empties
  updateHUD(); gunKick=1; Sfx.shoot(w);
  /* Tighten to the full ADS cone by the time you are actually AIMING, not
     at the very end of the zoom. The scope overlay appears at ads 0.85, and
     at that point the old linear blend still left the sniper at 0.0088 — six
     times its aimed spread — so the first shot after the scope came up was
     far less accurate than the scope implied. */
  const aimK = Math.min(1, ads / 0.85);
  /* Each shot is nudged inside a cone, and because that is an ANGLE the miss
     grows with range: a rifle hip-fired lands a headshot 88% of the time at
     25m but 36% at 40m. The practice range can switch it off to see exactly
     where a shot goes; multiplayer always has it. */
  /* A `steady` weapon is pinpoint while you are PLANTED and keeps its cone
     the moment you move. Planted means stopped, on the ground, and not
     mid-roll or slide. Peeking with Q/E still counts as planted — leaning
     shifts the body sideways but never touches me.hv, so that falls out
     for free rather than needing a special case. */
  const spread = currentCone(w, aimK);   // shared with the reticle, see weapons.js
  const o=camera.position.clone();
  const pellets = w.pellets || 1;                            // shotgun fires several
  for(let p=0;p<pellets;p++){
    const dir=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(me.pitch,me.yaw,0,'YXZ'));
    dir.x+=(Math.random()-0.5)*spread; dir.y+=(Math.random()-0.5)*spread; dir.z+=(Math.random()-0.5)*spread; dir.normalize();
    /* End the line where the shot actually stops, not at the weapon's full
       240m range. A tracer drawn from the muzzle only meets the aim ray at
       its far END, so running it to maximum range left it passing a quarter
       of a metre to the RIGHT of whatever you were shooting at — it looked
       like the bullet was landing nowhere near the crosshair. Ending it on
       the first wall makes it converge there instead. */
    const tTargets = wallMeshes.slice();
    if(gameMode==='mp') for(const ot of others.values()) if(ot.mesh.visible) tTargets.push(ot.mesh);
    _ray.set(o,dir); _ray.far=w.range;
    const twh=_ray.intersectObjects(tTargets,true);   // players too, so it meets THEM
    const tlen=Math.min(twh.length?twh[0].distance:Infinity, w.range);
    /* Down the sight line once you are aiming. Hip-fired, starting at the
       barrel looks right. Aiming, the gun is tucked under your eye (and on
       the sniper it is hidden entirely), and the zoom magnifies the offset:
       at the sniper's 20 degree FOV that same 0.3m muzzle offset lands the
       tracer ~590px right and ~550px below a centred reticle on a 1024-wide
       screen. It read as the shot going nowhere near where you aimed. */
    const sight = o.clone().addScaledVector(dir, 0.4);   // just ahead of the eye
    addTracer(o,dir,tlen,muzzleWorld().clone().lerp(sight,ads));
    // damage and range are the SERVER's to decide; we only say which gun
    if(gameMode==='mp'){ socket.emit('fire',{ ox:o.x,oy:o.y,oz:o.z, dx:dir.x,dy:dir.y,dz:dir.z, w:currentWeapon }); continue; }
    // local hit detection (target practice)
    _ray.set(o,dir); _ray.far=w.range; const wh=_ray.intersectObjects(wallMeshes,false); let bd=Math.min(wh.length?wh[0].distance:Infinity, w.range);
    let best=null, mult=1, zone=null;
    // your own sensor takes a round if it is the first thing hit (Silvars)
    const own = shotSensor(o, dir, bd); if(own){ own.r.alive=false; own.r.why='destroyed'; hitmark('torso'); continue; }
    for(const b of localBots){ if(!b.alive) continue;
      const z = botHitZone(o, dir, b);     // bots always stand (the statue is a bot at its own size)
      if(z && z.t<bd){ bd=z.t; best=b; mult=z.mult; zone=z.zone; } }
    if(best){ best.hp-= w.dmg*mult*wdDmgMul(); hitmark(zone); Sfx.hit(zone);
      if(best.hp<=0 && best.alive){ best.alive=false; best.mesh.visible=false; localKills++; creditKill(); updateHUD(); setTimeout(()=>respawnLocalBot(best),2000); } }
  }
  // recoil kicks in AFTER the bullet leaves — shots land where the crosshair was
  me.pitch=Math.min(me.pitch + w.recoil*(1-ads*0.5), Math.PI/2-0.05);
}

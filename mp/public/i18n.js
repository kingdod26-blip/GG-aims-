/* =============================================================
   Elite Force — i18n.js  (loaded with config.js, ahead of core.js)

   Language. English and 简体中文, picked in the top bar and remembered.

   It sits outside the numbered 1..10 chain for the same reason config.js
   does: it depends on nothing, and everything after it may want `t()` at
   load time — session.js builds the settings rows and the armory while it
   runs, not on a click.

   Two ways to translate, and they cover different problems:

   - MARKUP carries `data-i18n="key"` and `applyLang()` rewrites the text.
     The English in the HTML stays put as the fallback and as the thing you
     read while editing the file, so a missing key degrades to English
     rather than to an empty element.
   - CODE calls `t('key')` for anything built at runtime.

   `applyLang()` re-runs every re-renderable piece of UI, because a language
   switch has to repaint what is already on screen, not just what is drawn
   next. Anything that renders text from JS must be called from there or it
   will sit in the old language until something else happens to redraw it.

   NOT translated, on purpose: player names and room codes (they are data,
   not copy), and the in-play kill feed and toasts, which are assembled from
   fragments at a dozen call sites. The menus, the HUD labels and the pause
   and settings panels are.
   ============================================================= */

const STRINGS = {
  en: {
    'brand.a':'ELITE', 'brand.b':' FORCE', 'brand.full':'ELITE FORCE',
    'load.map':'Building the map', 'load.light':'Lighting the map', 'load.kit':'Checking the rifle', 'load.server':'Reaching the server',
    'load.warm':'Getting ready', 'load.ready':'Ready', 'load.esc':'ESC  ·  BACK',
    'tab.agents':'AGENTS', 'tab.weapons':'WEAPONS',
    'pg.back':'BACK', 'pg.weapons':'WEAPONS', 'pg.agents':'AGENTS', 'pg.prev':'PREV', 'pg.next':'NEXT',
    'pg.drag':'drag to turn · scroll to zoom', 'pg.drag2':'drag the agent to turn them',
    'wp.grp.primary':'PRIMARY', 'wp.grp.sidearm':'SIDEARM', 'wp.grp.melee':'MELEE', 'wp.grp.gear':'AGENT GEAR',
    'w.inferno':'INFERNO', 'w.arcblades':'ARC BLADES', 'wp.s.burst':'Burst',
    'arc.next':'NEXT', 'arc.step1':'CROSS CUT', 'arc.step2':'PIVOT SWEEP', 'arc.step3':'OVERHEAD FINISHER', 'arc.rmb':'RIGHT-CLICK: SHOCKWAVE',
    'wp.inferno.d':'TxF\'s fire shotgun. Each shot throws a cone of fire: {dmg} inside {full}m, falling to nothing at {r}m, and it sets them burning at {bd}/s for {bs}s. Walls block it. {n} shots, then {rl}s to reload (R).',
    'wp.arcblades.d':'TxF\'s twin energy blades, a three-hit combo on left-click: 01 Overhead Finisher, both hands straight down ({d1}); 02 Cross Cut, a fast flat cut across ({d2}); 03 Pivot Sweep, a wide backhand through everyone in front ({d3}). Reach {reach}m; stop for {win}s and the combo starts again. Right-click is the Hazard Shockwave: {bd} to everyone within {br}m and thrown {kb}m back, walls block it, then {cd}s before the next.',
    'wp.grp.txf':'TxF ARSENAL', 'w.minigun':'MINIGUN', 'w.txfmsl':'FIREBALL LAUNCHER', 'wp.s.heat':'Heat / cool', 'wp.s.blast':'Blast radius',
    'wp.minigun.d':'TxF\'s six-barrel rotary gun. Hold the trigger: the barrels spin up for {spin}s, then it fires {rpm} rounds a minute at {dmg} each. No magazine: {heat}s of firing overheats it, then {cool}s to cool. Aim for the red dot.',
    'wp.txfmsl.d':'TxF\'s drum launcher. Each shot is a swirling fireball that bursts on the first thing it meets: {dmg} at the centre, falling to nothing at {r}m, and walls in between block it. TxF is spared his own. {n} rounds, each back {cd}s after it is fired.',
    'wp.key':'KEY', 'wp.reddot':'RED DOT', 'wp.mode.melee':'MELEE', 'wp.mode.gear':'AGENT ABILITY', 'wp.seeagent':'Whose kit:',
    'wp.bar.dmg':'Damage', 'wp.bar.rate':'Fire rate', 'wp.bar.range':'Range', 'wp.bar.acc':'Accuracy', 'wp.bar.ctrl':'Control', 'wp.bar.hand':'Handling',
    'wp.s.dmg':'Damage', 'wp.s.head':'Headshot', 'wp.s.rpm':'Rounds / min', 'wp.s.mag':'Magazine / reserve', 'wp.s.reload':'Reload',
    'wp.s.range':'Range', 'wp.s.combo':'Combo hits', 'wp.s.heavy':'Charged cut', 'wp.s.reach':'Reach', 'wp.s.charges':'Charges', 'wp.s.cd':'Recharge',
    'wp.rifle.d':'The all-rounder: full auto with a red dot, steady enough to hold on a target at range. The PAC-9.',
    'wp.sniper.d':'Bolt action behind a 4× scope. One shot to the head ends it; every miss costs you over a second.',
    'wp.shotgun.d':'Pump action, eight pellets a shell. Brutal through a doorway, wasted across a yard.',
    'wp.vex9.d':'A suppressed 9mm submachine gun on a side-folding brace: about 920 rounds a minute from a 30-round see-through magazine, with a very tight spread from the hip and aimed. Each round hits lighter than the rifle, and it reaches less far. Micro red dot, folding irons and a vertical grip.',
    'wp.s12k.d':'A semi-automatic 12-gauge on an AK action, fed from a 20-round drum: eight pellets every time you pull the trigger, about 300 rounds a minute. Holographic sight, laser and a vertical grip. Lighter pellets and a wider spread than the pump, and the drum is slow to change.',
    'wp.pistol.d':'The quick sidearm: light, accurate, a fast twelve-round magazine. Draw it when the rifle runs dry.',
    'wp.pistolx.d':'The heavy pistol: hits harder and reloads faster than the light one, at a slower rate of fire.',
    'wp.blade.d':'A five-hit combo that ends in a heavy finisher. Hold right-click to draw back for a charged cut; the faster you are moving, the harder it lands.',
    'w.sensor':'SENSOR',
    'ag.roster':'ROSTER', 'ag.agent':'AGENT', 'ag.yours':'YOUR AGENT', 'ag.jumps':'Jumps', 'ag.move':'V ability',
    'ag.select':'SELECT', 'ag.selected':'SELECTED', 'ag.seeweapon':'weapon page',
    'tab.start':'START', 'tab.operators':'OPERATORS', 'tab.arsenal':'ARSENAL', 'tab.controls':'CONTROLS',
    'top.settings':'SETTINGS',
    'card.agent':'AGENT', 'card.mode':'MODE', 'card.map':'MAP',
    'btn.prepare':'PREPARE',
    'mode.mp':'MULTIPLAYER', 'mode.mp.sub':'Round-based duelling · first to 3',
    'mode.bots':'TARGET PRACTICE', 'mode.bots.sub':'Offline range · nothing shoots back',
    'start.tagline':'Step onto the live-fire range. Five weapons, a scoped sniper, and an arena built for peeking, perching and precision.',
    'start.hint':'drag to inspect your operator · move the mouse to look around',
    'start.ready':'READY TO DEPLOY',
    'op.callsign':'CALLSIGN',
    'op.lead':'Pick who you drop in as. Locked once the match starts.',
    'op.passive':'Passive',
    'aseed.passive':'hears gunfire through walls',
    'aseed.kit':'roll · fire bolt · smoke tag',
    'blast.passive':'double jump',
    'blast.kit':'dash · air charge ×2 · the zone',
    'salvo.passive':'fire- and blast-proof: 75% less from both',
    'salvo.kit':'barrage · incendiary · missile',
    'desmoulins.passive':'danger sense: the edge of the screen lights where someone is aiming at her',
    'desmoulins.kit':'threat display · bomb car · strike call',
    /* 信标 BEACON (beacon.js) */
    'beacon.passive':'the slide: C while sprinting slides you about 7m, gun up, Space to jump out of it',
    'beacon.kit':'grappling hook ×2 · stun bomb · beacon recall',
    'beacon.lost':'BEACON LOST · X TO PLANT A NEW ONE',
    'ab.bslide':'THE SLIDE', 'ab.bslide.d':'C while sprinting: a quick slide, about {m}m in {s}s, like a roll that keeps you low, easing back into your sprint; further downhill. You can shoot all the way. Space during it or just after keeps the speed into a jump. {cd}s between slides.',
    'ab.bhook':'GRAPPLING HOOK', 'ab.bhook.d':'Fires a hook up to {r}m. On an enemy: pulls them {p}m toward you and staggers them, no shooting for {s}s. On anything else: HOLD V and the line reels you in hard and steadily the whole time while you swing round the hook, up to {sw}s; WASD steers a little. Let go to fly off with your speed. No aiming on the rope. A miss costs nothing. {n} charges, {cd}s each.',
    'ab.bstun':'STUN BOMB', 'ab.bstun.d':'Thrown; goes off after {fuse}s. Everyone within {rad}m it can see takes {dmg} and is dazed {daze}s: half speed, no sprint, jump or abilities, a blurred shaking aim, ringing ears. You too, if you are caught. {cd}s.',
    'ab.beacon':'BEACON RECALL', 'ab.beacon.d':'X plants the beacon at your feet. Then tap X and it pulls you back to it through the air ({gap}s between; a wall in the way stops you there), and hold X to pick it up. It stays after you go back. {hp} HP, enemies can shoot it; it breaks if you go over {leash}m from it or die. Then X plants a new one. No cooldown.',
    'ab.danger':'DANGER SENSE', 'ab.danger.d':'Anyone within {r}m who can see you and has his crosshair on you lights that edge of your screen; deeper when he aims down sights.',
    'ab.threat':'THREAT DISPLAY', 'ab.threat.d':'{s}s: enemies you can see are bracketed, the same size on screen at any range. Once spotted, the bracket follows them through walls and smoke for {h}s after you lose sight. Your aim is steadier and you move faster while aiming. V again: 2x, 4x, off. {cd}s from activation.',
    'ab.car':'SEEKER BOMB CAR', 'ab.car.d':'G takes it out, left-click throws it. It drives to the nearest enemy it can see, locks on and blows up {fuse}s later for {dmg}. {hp} HP, can be shot. {n} charges, {cd}s each.',
    'ab.strike':'STRIKE CALL', 'ab.strike.d':'A pulse shows everyone within {r}m for {s}s. Each shows with an X over them. While they show, X again calls a strike on the one you aim at: 3 bombs of {dmg} homing from the sky. {n} calls. {cd}s after.',
    'dm.nomark':'Aim at someone the pulse showed',
    'w.incen':'INCENDIARY',
    'ab.blastproof':'BLAST-PROOF', 'ab.blastproof.d':'Fire and explosions do {pct}% less to you: grenades, shells, missiles, the drone\'s dive and every burn.',
    'ab.incen':'INCENDIARY', 'ab.incen.d':'Thrown; bursts on whatever it hits into a fire pool wider, hotter and longer-lasting than Aseed\'s. Right-click switches it to a frag: {fuse}s fuse, {dmg} at the centre. {n} charges, {cd}s each.',
    'ab.barrage':'BARRAGE', 'ab.barrage.d':'V takes out the LTD-9M targeting binoculars. Right-click to look through them: the range and LOCK READY show in the viewfinder, up to {range}m, under open sky only. Click while looking to call it in. After {warn}s of warning everyone can see and hear, {n} shells land inside {r}m, up to {dmg} each. {cd}s cooldown.',
    'w.binoc':'LTD-9M BINOCULARS', 'binoc.look':'Right-click to look through the binoculars first',
    'wp.binoc.d':'Salvo\'s missile-targeting binoculars with a laser rangefinder: an emerald night-vision lens, an amber thermal and laser lens, a compass module on top. Take them out with V, right-click to look through them, click to call the shell barrage onto the spot.',
    'w.missile':'MISSILE',
    'ab.missile':'MISSILE', 'ab.missile.d':'X takes the launcher out. Click to fire it straight ahead: it flies on its own and you keep moving. Right-click to aim first and it is guided: fly it through its own camera with the mouse for up to {life}s, standing still while you do; hold W to speed it up, click to set it off in the air. It hits for {dmg}, then {n} bomblets of {bd}. {hp} HP: enemies can shoot it down. {cd}s cooldown once it lands.',
    'txf.passive':'flies, 500 HP, no fall damage',
    'txf.kit':'laser · teleport · pulse',
    'ab.flight':'FLIGHT', 'ab.flight.d':'Double-tap Space to take off, and again to land. In the air, Space rises, C sinks and WASD flies where you look at {spd} m/s ({fast} with Shift). {hp} HP, and no fall damage.',
    'ab.laser':'LASER', 'ab.laser.d':'Hold V: a beam straight down the crosshair, {dps} damage a second out to {range}m. Walls stop it. It heats as it fires: {heat}s of beam, then it overheats and takes {cool}s to cool.',
    'ab.tele':'TELEPORT', 'ab.tele.d':'Press G: a marker shows where you would land, up to {range}m away: on a floor, a roof, in front of a wall, or in the air. G again or left-click goes, right-click calls it off. {n} charges, {cd}s each.',
    'ab.pulse':'PULSE', 'ab.pulse.d':'Press X: everyone within {r}m takes {dmg} damage and is shown to you through walls for {s}s, with how far away they are. They hear it and see DETECTED. {cd}s cooldown.',
    'txf.unlocked':'TxF UNLOCKED · YOU ARE TxF',
    /* Camehra, the second hidden agent (camehra.js) */
    'camehra.passive':'just a person with a camera: flies on the range, no fall damage',
    'camehra.kit':'flight · zoom/teleport · cameras · camera bot',
    'camehra.unlocked':'CAMEHRA UNLOCKED · YOU ARE CAMEHRA',
    'ab.camfly':'FLIGHT', 'ab.camfly.d':'On the range: double-tap Space to take off, and again to land. In the air, Space rises, C sinks and WASD flies where you look at {spd} m/s ({fast} with Shift). No fall damage. Clear the CALLSIGN box to go back to your own agent.',
    'ab.camtele':'ZOOM · TELEPORT', 'ab.camtele.d':'Tap V to zoom {z}x, tap again to zoom back out. Hold V instead and a small marker shows where you would land; keep holding {s}s and you are there, let go early and nothing happens. {cd}s between teleports. The range only.',
    'ab.camplace':'CAMERA', 'ab.camplace.d':'Press G to stick a camera on the wall, floor or ceiling you aim at, up to {r}m away ({n} at most: a new one takes the oldest away). Aim at one of your cameras and press G to look through it, in the camera bot\u2019s quality; Q / E switch between your cameras, G comes back. A camera can be shot and broken. The range only.',
    'ab.cambot':'CAMERA BOT', 'ab.cambot.d':'Press X on the range: your view flies off as a camera bot while you stand still. Mouse looks, WASD flies where you look at {spd} m/s, Shift boosts to {fast}, speed changes at {acc} m/s² (the same as Salvo’s missile), Space up, C down, the wheel zooms. Through walls, no HUD, top picture quality. T switches snap stop (it stops dead when you let go). X again to come back. The range only.',
    'cam.hint':'<b>●</b> CAMERA BOT &nbsp;·&nbsp; WASD FLY &nbsp;·&nbsp; SPACE / C UP, DOWN &nbsp;·&nbsp; SHIFT BOOST &nbsp;·&nbsp; WHEEL ZOOM &nbsp;·&nbsp; X BACK',
    'cam.rangeonly':'The camera bot flies on the range only',
    'cam.snap.on':'T · SNAP STOP <b>ON</b>', 'cam.snap.off':'T · SNAP STOP OFF',
    'cam.fixhint':'<b>●</b> CAMERA {n}/{m} &nbsp;·&nbsp; Q / E SWITCH &nbsp;·&nbsp; MOUSE TURN &nbsp;·&nbsp; WHEEL ZOOM &nbsp;·&nbsp; G BACK',
    'camp.far':'No surface within 10m to put a camera on',
    'txf.joined':'⚠ TxF HAS ENTERED THE ROOM',
    'txf.refused.code':'TxF needs the code in the callsign box: you are Aseed this match',
    'txf.refused.taken':'Someone in this room is already TxF: you are Aseed this match',
    'txf.detected':'⚠ DETECTED',
    'txf.overheat':'OVERHEAT',
    'txf.heat':'LASER',
    'txf.flying':'FLIGHT',
    'silvars.passive':'linked sight: sees what his robots see',
    'silvars.kit':'sensor · drone · dog',
    'arsenal.lead':'Everything you can carry. Guns are bought in the shop between rounds.',
    'controls.lead':'Mouse to look, left click to fire, right click to aim.',
    'foot.switch':'switch tab', 'foot.armory':'armory', 'foot.online':'online',
    'w.rifle':'RIFLE', 'w.sniper':'SNIPER', 'w.shotgun':'SHOTGUN', 'w.s12k':'S12K', 'w.vex9':'VEX-9', 'w.pistol':'PISTOL',
    'w.pistolx':'PISTOL X', 'w.crossbow':'CROSSBOW', 'w.smoke':'SMOKE', 'w.blade':'BLADE',
    'w.grenade':'GRENADE', 'w.aircharge':'AIR CHARGE', 'w.zone':'THE ZONE',
    'wm.auto':'AUTO', 'wm.scope':'4× SCOPE', 'wm.pellet':'8 PELLET', 'wm.semi':'SEMI',
    'wm.fire':'G · FIRE', 'wm.tag':'X · TAG', 'wm.combo':'COMBO',
    'k.move':'move', 'k.jump':'jump / climb', 'k.crouch':'crouch', 'k.prone':'prone', 'k.reload':'reload',
    'k.weapons':'weapons', 'k.ability1':'ability 1', 'k.ability2':'ability 2', 'k.blade':'blade', 'k.armor':'armor plate',
    'k.move2':'dash / roll', 'k.peekl':'peek left', 'k.peekr':'peek right', 'k.sprint':'sprint',
    'k.armory':'armory', 'k.aim':'aim',
    'lobby.title':'PICK A ROOM',
    'lobby.lead':'Drop into any room with space, or make one and share the code.',
    'lobby.quick':'QUICK PLAY', 'lobby.create':'CREATE ROOM', 'lobby.join':'JOIN',
    'lobby.code':'CODE', 'lobby.open':'OPEN ROOMS', 'lobby.refresh':'↻ REFRESH', 'lobby.back':'← BACK',
    'mp.kick':'MULTIPLAYER', 'mp.party':'PARTY', 'mp.code':'PARTY CODE', 'mp.copy':'COPY LINK', 'mp.joinparty':'JOIN A FRIEND', 'mp.leave':'LEAVE PARTY',
    'mp.invite':'INVITE', 'mp.searching':'SEARCHING FOR A ROOM', 'mp.search':'SEARCHING', 'mp.cancel':'CANCEL', 'mp.map':'MAP', 'mp.mode':'MODE',
    'mp.joincode':'JOIN BY CODE', 'mp.ready':'READY', 'mp.cancelready':'READY ✓  ·  CANCEL', 'mp.waitpartner':'Waiting for your partner',
    'mp.partnerready':'Your partner is ready', 'mp.bothready':'Both ready up to search', 'mp.copied':'Link copied: send it to your friend',
    'mp.byleader':'Set by the party leader', 'mp.tapchange':'Click to change',
    'mp.duel':'DUEL', 'mp.duelsub':'First to 3 rounds', 'mp.mission':'MISSION', 'mp.missionsub':'3 teams of 1-2 · get out', 'mp.soon':'Coming soon', 'mp.creating':'Creating…', 'mp.room':'Room',
    'lobby.none':'No rooms yet — Quick Play opens one, or create a room and share the code.',
    'lobby.creating':'Creating…',
    'lobby.nocode':'The server could not open a room.',
    'lobby.shared':'share that code',
    'lobby.unreachable':'Could not reach the server.',
    'lobby.fiveletters':'A room code is 5 letters.',
    'lobby.waking':'Waking the server up…',
    'room.waiting':'WAITING', 'room.paused':'PAUSED', 'room.buy':'BUY WINDOW', 'room.round':'ROUND',
    'pause.title':'PAUSED', 'pause.resume':'RESUME',
    'pause.quit':'✕ QUIT TO MENU',
    'pause.mp':'Multiplayer', 'pause.bots':'Target Practice',
    'set.title':'SETTINGS', 'set.lead':'Lower settings = cooler machine and quieter fans.',
    'set.tab.graphics':'GRAPHICS', 'set.tab.gameplay':'GAMEPLAY', 'set.tab.abilities':'ABILITIES',
    'pause.graphics':'SETTINGS', 'set.back':'BACK', 'set.change':'CHANGE', 'set.info':'INFO', 'set.practice':'RANGE',
    'set.sec.preset':'QUICK PRESET', 'set.sec.display':'DISPLAY', 'set.sec.controls':'CONTROLS & HUD',
    'set.sec.options':'OPTIONS', 'set.sec.kits':'AGENT KITS',
    'setl.fpsCap':'FRAME CAP', 'setl.resScale':'RESOLUTION', 'setl.shadows':'SHADOWS', 'setl.bloom':'BLOOM',
    'setl.sens':'SENSITIVITY', 'setl.hitZone':'HIT MARKER', 'setl.mapSize':'MINIMAP',
    'setl.showBoxes':'HITBOXES', 'setl.infAmmo':'UNLIMITED AMMO', 'setl.noSpread':'NO SPREAD', 'setl.noFall':'FALL DAMAGE',
    'setl.ricochetStart':'BOLTS START', 'setl.noCooldown':'NO COOLDOWN',
    'setd.fpsCap':'How many frames are drawn each second. The biggest heat saver there is: 60 looks smooth and halves the work of an uncapped 144Hz.',
    'setd.resScale':'The resolution the game renders at. 200% draws four times the pixels; 100% usually looks nearly the same.',
    'setd.shadows':'Detail of the shadows cast by players and moving things. The map\'s own shadows are baked and cost nothing either way.',
    'setd.bloom':'Glow around bright light: the rooflights, muzzle flashes, a burning pool.',
    'setd.sens':'Mouse look speed. 1x is the original feel; aiming down sights slows it further on top of this.',
    'setd.hitZone':'Colour the hit marker by where the round landed - head, body or limb - and name it under the crosshair.',
    'setd.mapSize':'The size the corner map starts at. M cycles it in play: small, large, then the whole site.',
    'setd.showBoxes':'Draw the hit zones on the practice targets, exactly as the game tests them.',
    'setd.infAmmo':'Magazines never run dry. Practice range only - it never applies in a match.',
    'setd.noSpread':'Every round goes exactly through the crosshair at any range. Practice range only.',
    'setd.noFall':'Falls over 5m hurt: 10 a metre beyond that. Switch it off to climb about freely. Practice range only.',
    'setd.ricochetStart':'Whether Aseed\'s crossbow and smoke bolts start each round banking off walls. Right-click still switches it mid-fight.',
    'setd.noCooldown':'Abilities never run out of charges. Practice range only.',
    'set.lead.gameplay':'How it handles. Practice rows only appear on the range.',
    'set.lead.abilities':'What each agent carries. Change agent in OPERATORS.',
    'ab.you':'YOU', 'ab.passive':'PASS',
    'ab.hearing':'HEARING', 'ab.hearing.d':'An enemy who fires within 40m shows through walls for 4s. Then 30s before it can happen again.',
    'ab.focus':'FOCUS', 'ab.focus.d':'{s}s: enemies within {r}m, and anyone firing within {h}m, show through walls; half the spread, faster aim, {spd}% faster. A kill resets it and gives +{hp} HP (up to {cap} until it ends). {cd}s cooldown after it ends.',
    'ab.bolt':'CROSSBOW', 'ab.bolt.d':'Tap X to take it out, hold X to swap fire and smoke bolts. Fire: 90 to the head, 50 to the body, then a burn and a fire pool. Smoke: tags anyone inside it through walls. {n} charges of each, {cd}s each.',
    'bolt.fire':'FIRE BOLT LOADED', 'bolt.smoke':'SMOKE BOLT LOADED', 'focus.kill':'FOCUS RESET  ·  +30 HP',
    'ab.roll':'ROLL', 'ab.roll.d':'A fast ~7m roll in any direction. {cd}s cooldown.',
    'ab.xbow':'FLAMING CROSSBOW', 'ab.xbow.d':'90 to the head, 50 to the body, then a burn and a fire pool. {n} charges, {cd}s each. Right-click to ricochet.',
    'ab.smoke':'SMOKE TAG', 'ab.smoke.d':'A cloud that marks anyone inside it for you, through walls. {n} charges, {cd}s each. Right-click to ricochet.',
    'ab.djump':'DOUBLE JUMP', 'ab.djump.d':'A second jump in the air.',
    'ab.dash':'DASH', 'ab.dash.d':'A ~9m burst, on the ground or in the air. {cd}s cooldown, reset by a kill.',
    'ab.airc':'AIR CHARGE', 'ab.airc.d':'A sphere of swirling air that flies dead straight and bursts on what it hits: a shockwave that throws enemies up to {kb}m back (off ledges too) for at most {dmg} damage, {r}m round; an enemy thrown into a wall is shocked for 1s and cannot move, shoot or use abilities. Burst it at your feet to launch yourself about 5m up, or on a wall to be thrown back off it; your fall starts again there. Puts out fire. Nothing deflects it. {n} charges, {cd}s each.',
    'ab.gren':'FRAG GRENADE', 'ab.gren.d':'Lobbed, bounces, goes off after 2s: 90 at the centre. {n} charges, {cd}s each.',
    'ab.zone':'THE ZONE', 'ab.zone.d':'{dur}s of faster sprint, steadier aim, quicker reloads, +{hp} HP a second, full steering in the air and 90% less fall damage. {cd}s cooldown.',
    'ab.linked':'LINKED SIGHT', 'ab.linked.d':'Anyone your robots see lights up through walls with a health bar over their head, for {s}s. Then {cd}s before it can happen again. Your own eyes do not trigger it.',
    'ab.sensor':'SENSOR', 'ab.sensor.d':'Stick it on a surface by hand. Anyone who walks within {r}m is shown to you for {s}s; then {cd}s before it scans again. It beeps, and any damage destroys it. {n} charges, {cd}s each; two can be out at once.',
    'ab.drone':'DRONE', 'ab.drone.d':'Hunts what your team can see. After {lock}s with its own eyes on someone it dives in for {dmg} and is destroyed. {hp} HP, lasts {life}s, one at a time. Press G again to send it to guard the spot you aim at (up to {or}m). {cd}s cooldown once it is gone.',
    'ab.dog':'DOG', 'ab.dog.d':'Runs 10m ahead and pounces, then fights within {leash}m of you: a {gun}-damage gun and a {bite}-damage bite. {hp} HP behind a {sh} shield (a hit bigger than the shield only breaks it), lasts {life}s or until it is destroyed; then {cd}s. Press X again to send it to guard the spot you aim at (up to {or}m); aim at your feet to call it back.',
    'set.performance':'PERFORMANCE', 'set.balanced':'BALANCED', 'set.quality':'QUALITY',
    'set.current':'CURRENT:', 'set.done':'DONE',
    'hud.health':'HEALTH', 'hud.stance':'STANCE:', 'hud.detect':'DETECT',
    'map.title':'SITE PLAN', 'map.close':'M to close', 'map.closebtn':'[M] CLOSE MAP',
    'map.legend':'LEGEND', 'map.you':'YOU', 'map.supply':'RESUPPLY', 'map.enemy':'ENEMY / HAZARD', 'map.at':'YOU ARE IN', 'map.fuse':'FUSE OFF / ON', 'map.lab':'WAY DOWN (LAB)', 'map.extract':'EXTRACT (DRAIN)', 'map.extractShort':'EXTRACT', 'map.mate':'TEAMMATE', 'map.control':'TAKE / COPY (CONTROL)', 'map.controlShort':'CONTROL', 'map.data':'DATA / DOWNLOAD', 'map.dropShort':'DATA', 'map.exits':'WAY OUT (GATE / TUNNEL)', 'map.key':'KEYCARD (TxF)', 'map.gateShort':'CITY GATE', 'map.tunnelShort':'TUNNEL', 'map.keyShort':'KEYCARD', 'map.arms':'WEAPON STATION', 'map.armsShort':'ARMORY',
    'map.boiler':'BOILER HOUSE', 'map.intake':'INTAKE', 'map.cooling':'COOLING TOWERS', 'map.stack':'STACK', 'map.offices':'OFFICES', 'map.esp':'FILTER HOUSE',
    'hud.board':'Scoreboard', 'hud.armory':'ARMORY',
    'hud.armoryhint':'Click a weapon or press its number · Tab to close',
    'hud.eliminated':'ELIMINATED', 'hud.watching':'watching until the next round',
    'stance.stand':'STANDING', 'stance.crouch':'CROUCHING', 'stance.prone':'PRONE',
    'status.offline':'Target Practice — offline', 'status.connecting':'connecting…',
  },

  zh: {
    'brand.a':'精锐', 'brand.b':'队', 'brand.full':'精锐队',
    'load.map':'正在构建地图', 'load.light':'正在计算光照', 'load.kit':'正在检查武器', 'load.server':'正在连接服务器',
    'load.warm':'准备中', 'load.ready':'就绪', 'load.esc':'ESC  ·  返回',
    'tab.agents':'干员', 'tab.weapons':'武器',
    'pg.back':'返回', 'pg.weapons':'武器', 'pg.agents':'干员', 'pg.prev':'上一个', 'pg.next':'下一个',
    'pg.drag':'拖动旋转 · 滚轮缩放', 'pg.drag2':'拖动干员即可旋转',
    'wp.grp.primary':'主武器', 'wp.grp.sidearm':'副武器', 'wp.grp.melee':'近战', 'wp.grp.gear':'干员装备',
    'w.inferno':'炼狱', 'w.arcblades':'电弧双刃', 'wp.s.burst':'爆发',
    'arc.next':'下一击', 'arc.step1':'交叉斩', 'arc.step2':'回旋横扫', 'arc.step3':'过顶终结', 'arc.rmb':'右键：冲击波',
    'wp.inferno.d':'TxF 的火焰霰弹枪。每发喷出一道火焰锥：{full} 米内 {dmg} 伤害，到 {r} 米处衰减为零，并使目标燃烧，每秒 {bd}，持续 {bs} 秒。墙体可以阻挡。{n} 发后需 {rl} 秒装填（R）。',
    'wp.arcblades.d':'TxF 的能量双刃，左键三段连击：01 过顶终结，双手高举直劈而下（{d1}）；02 交叉斩，快速横斩（{d2}）；03 回旋横扫，反手大范围横扫前方所有人（{d3}）。攻击距离 {reach} 米；停顿 {win} 秒连击重新开始。右键为危险冲击波：{br} 米内所有人受到 {bd} 伤害并被击退 {kb} 米，墙体可以阻挡，之后需等待 {cd} 秒。',
    'wp.grp.txf':'TxF 武器', 'w.minigun':'转管机枪', 'w.txfmsl':'火球发射器', 'wp.s.heat':'过热 / 冷却', 'wp.s.blast':'爆炸半径',
    'wp.minigun.d':'TxF 的六管转管机枪。按住扳机：枪管先转动 {spin} 秒，然后每分钟射出 {rpm} 发，每发 {dmg} 伤害。没有弹匣：连续射击 {heat} 秒会过热，需要 {cool} 秒冷却。瞄准时有红点。',
    'wp.txfmsl.d':'TxF 的转轮发射器。每发都是一颗旋转的火球，碰到第一个物体就爆炸：中心 {dmg} 伤害，到 {r} 米处衰减为零，中间的墙体可以阻挡。TxF 不会被自己炸伤。{n} 发，每发射出后 {cd} 秒恢复。',
    'wp.key':'按键', 'wp.reddot':'红点', 'wp.mode.melee':'近战', 'wp.mode.gear':'干员技能', 'wp.seeagent':'所属干员：',
    'wp.bar.dmg':'伤害', 'wp.bar.rate':'射速', 'wp.bar.range':'射程', 'wp.bar.acc':'精度', 'wp.bar.ctrl':'稳定', 'wp.bar.hand':'操控',
    'wp.s.dmg':'伤害', 'wp.s.head':'爆头', 'wp.s.rpm':'每分钟射速', 'wp.s.mag':'弹匣 / 备弹', 'wp.s.reload':'换弹',
    'wp.s.range':'射程', 'wp.s.combo':'连击伤害', 'wp.s.heavy':'蓄力斩', 'wp.s.reach':'攻击距离', 'wp.s.charges':'充能', 'wp.s.cd':'充能时间',
    'wp.rifle.d':'全能型：全自动加红点瞄具，远距离也能稳稳压住目标。即 PAC-9。',
    'wp.sniper.d':'栓动步枪配 4 倍镜。一枪爆头即可结束战斗；但每次打空都要多等一秒以上。',
    'wp.shotgun.d':'泵动式，每发 8 颗弹丸。门口近战极其凶猛，隔着空地就毫无用处。',
    'wp.vex9.d':'带侧折枪托的消音 9 毫米冲锋枪：30 发透明弹匣，射速约每分钟 920 发，腰射和瞄准的散布都非常小。单发伤害比步枪低，射程也更短。配微型红点、折叠机械瞄具和垂直握把。',
    'wp.s12k.d':'AK 结构的半自动 12 号霰弹枪，20 发弹鼓供弹：每扣一次扳机打出 8 颗弹丸，射速约每分钟 300 发。配全息瞄具、激光指示器和垂直握把。弹丸比泵动霰弹枪轻、散布更大，换弹鼓也更慢。',
    'wp.pistol.d':'轻巧的副武器：精准，12 发弹匣，换弹快。步枪打空时立刻拔出。',
    'wp.pistolx.d':'重型手枪：比轻型手枪伤害更高、换弹更快，但射速更慢。',
    'wp.blade.d':'五段连击，最后一击为重击。按住右键可蓄力斩；移动越快，伤害越高。',
    'w.sensor':'传感器',
    'ag.roster':'干员名单', 'ag.agent':'干员', 'ag.yours':'当前干员', 'ag.jumps':'跳跃次数', 'ag.move':'V 技能',
    'ag.select':'选择', 'ag.selected':'已选择', 'ag.seeweapon':'武器页',
    'tab.start':'开始', 'tab.operators':'干员', 'tab.arsenal':'军械库', 'tab.controls':'操作',
    'top.settings':'设置',
    'card.agent':'干员', 'card.mode':'模式', 'card.map':'地图',
    'btn.prepare':'准备出战',
    'mode.mp':'多人对战', 'mode.mp.sub':'回合制对决 · 先胜三局',
    'mode.bots':'靶场训练', 'mode.bots.sub':'离线靶场 · 目标不会还手',
    'start.tagline':'进入实弹靶场。五把枪械、一把带瞄准镜的狙击枪，以及一座为探头、架点与精准射击而生的竞技场。',
    'start.hint':'拖动可查看你的干员 · 移动鼠标环顾四周',
    'start.ready':'可以出战',
    'op.callsign':'代号',
    'op.lead':'选择你要使用的干员。比赛开始后不可更改。',
    'op.passive':'被动',
    'aseed.passive':'可隔墙听到枪声',
    'aseed.kit':'翻滚 · 火焰弩箭 · 烟雾标记',
    'blast.passive':'二段跳',
    'blast.kit':'冲刺 · 气爆弹 ×2 · 领域',
    'salvo.passive':'防火防爆：两者伤害均降低 75%',
    'salvo.kit':'炮击 · 燃烧弹 · 导弹',
    'desmoulins.passive':'危险感知：有人瞄准她时，屏幕对应一侧的边缘会亮起',
    'desmoulins.kit':'威胁显像 · 寻敌爆破车 · 呼叫打击',
    'beacon.passive':'滑铲：冲刺时按 C 向前滑行约 7 米，可随时开枪，按空格跳出',
    'beacon.kit':'钩爪 ×2 · 震撼弹 · 信标回溯',
    'beacon.lost':'信标已失效 · 按 X 重新放置',
    'ab.bslide':'滑铲', 'ab.bslide.d':'冲刺时按 C：快速滑铲，{s} 秒滑出约 {m} 米，像翻滚一样迅速，随后平滑回到冲刺，下坡滑得更远。滑行中可以开枪。滑行中或刚结束时按空格，可带着速度起跳。两次滑铲间隔 {cd} 秒。',
    'ab.bhook':'钩爪', 'ab.bhook.d':'射出钩爪，最远 {r} 米。钩中敌人：将其拉向你 {p} 米并使其踉跄，{s} 秒内无法开枪。钩中其他物体：按住 V，绳索全程稳定有力地把你收向钩点，同时你绕钩点摆荡，最多 {sw} 秒；WASD 微调方向。松开 V 带着速度飞出。挂绳时无法开镜。未钩中不消耗次数。{n} 次充能，每次 {cd} 秒。',
    'ab.bstun':'震撼弹', 'ab.bstun.d':'投掷，{fuse} 秒后爆炸。{rad} 米内能被看到的所有人受到 {dmg} 点伤害并眩晕 {daze} 秒：速度减半，无法冲刺、跳跃或使用技能，视线模糊晃动，耳鸣。你自己被波及也一样。冷却 {cd} 秒。',
    'ab.beacon':'信标回溯', 'ab.beacon.d':'按 X 在脚下放置信标。之后轻按 X，信标会把你从空中拉回它身边（间隔 {gap} 秒；途中被墙挡住就停在那里），按住 X 收回。拉回后信标仍保留。{hp} 点生命，敌人可将其击毁；离开超过 {leash} 米或你阵亡时信标失效，再按 X 放置新的。无冷却。',
    'ab.danger':'危险感知', 'ab.danger.d':'{r} 米内能看到你、且准星对着你的敌人，会让屏幕对应一侧的边缘亮起；对方开镜时颜色更深。',
    'ab.threat':'威胁显像系统', 'ab.threat.d':'{s} 秒：你能看到的敌人会被框出，框在屏幕上远近一样大。被发现后，即使离开视线，框也会穿墙、穿烟继续跟随 {h} 秒。瞄准更稳，开镜移动更快。再按 V：2 倍、4 倍、关闭。冷却 {cd} 秒（从启动算起）。',
    'ab.car':'寻敌爆破车', 'ab.car.d':'按 G 拿出，左键投出。它会自动开向能看到的最近敌人，锁定 {fuse} 秒后爆炸，伤害 {dmg}。{hp} 点生命，可被击毁。{n} 次充能，每次 {cd} 秒。',
    'ab.strike':'呼叫打击', 'ab.strike.d':'脉冲显示 {r} 米内所有人 {s} 秒。被显示的人头顶会出现 X 标记。显示期间再按 X，对你瞄准的那个人呼叫打击：3 枚炸弹从空中追踪落下，每枚 {dmg}。共 {n} 次。之后冷却 {cd} 秒。',
    'dm.nomark':'瞄准脉冲显示出的人',
    'w.incen':'燃烧弹',
    'ab.blastproof':'防火防爆', 'ab.blastproof.d':'火焰与爆炸对你的伤害降低 {pct}%：手雷、炮弹、导弹、无人机俯冲以及所有燃烧。',
    'ab.incen':'复合燃烧弹', 'ab.incen.d':'投掷后碰到任何物体即爆开，形成比 Aseed 更大、更烫、更持久的火池。右键切换为破片手雷：{fuse} 秒引信，中心伤害 {dmg}。{n} 次充能，每次 {cd} 秒。',
    'ab.barrage':'炮击', 'ab.barrage.d':'按 V 取出 LTD-9M 目标指示望远镜。按住右键通过望远镜观察：取景器中显示距离与"锁定就绪"，最远 {range} 米，只能落在露天处。观察时点击左键呼叫炮击。所有人都能看见并听见 {warn} 秒的预警，随后 {n} 发炮弹落在 {r} 米范围内，每发最多 {dmg} 伤害。冷却 {cd} 秒。',
    'w.binoc':'LTD-9M 望远镜', 'binoc.look':'先按住右键通过望远镜观察',
    'wp.binoc.d':'Salvo 的导弹目标指示望远镜，带激光测距：翠绿色夜视镜头、琥珀色热成像与激光镜头、顶部的指南针模块。按 V 取出，按住右键观察，点击左键把炮击呼叫到目标处。',
    'w.missile':'导弹',
    'ab.missile':'导弹', 'ab.missile.d':'按 X 取出发射器。直接左键发射，导弹沿准星直线飞行，你可以继续移动。先按右键瞄准再发射则为制导：用鼠标通过导弹自身的视角操控最多 {life} 秒，操控期间你原地不动；按住 W 加速，左键在空中引爆。命中造成 {dmg} 伤害，随后 {n} 枚子弹各 {bd}。{hp} 生命：敌人可以将其击落。落地后冷却 {cd} 秒。',
    'txf.passive':'飞行、500 生命、无坠落伤害',
    'txf.kit':'激光 · 传送 · 脉冲',
    'ab.flight':'飞行', 'ab.flight.d':'双击空格起飞，再双击降落。空中按空格上升、C 下降，WASD 朝视线方向飞行，速度 {spd} 米/秒（按住 Shift 为 {fast}）。{hp} 生命，无坠落伤害。',
    'ab.laser':'激光', 'ab.laser.d':'按住 V：沿准星射出光束，每秒 {dps} 伤害，射程 {range} 米，墙体可阻挡。发射时会升温：可持续 {heat} 秒，之后过热，需要 {cool} 秒冷却。',
    'ab.tele':'传送', 'ab.tele.d':'按 G：显示落点标记，最远 {range} 米：地面、屋顶、墙前或空中皆可。再按 G 或左键传送，右键取消。{n} 次充能，每次 {cd} 秒。',
    'ab.pulse':'脉冲', 'ab.pulse.d':'按 X：{r} 米内所有人受到 {dmg} 伤害，并在 {s} 秒内透过墙体向你显示，附带距离。他们会听到声音并看到"已被侦测"。冷却 {cd} 秒。',
    'txf.unlocked':'TxF 已解锁 · 你现在是 TxF',
    'camehra.passive':'带着相机的普通人：在训练场可飞行，无坠落伤害',
    'camehra.kit':'飞行 · 变焦/传送 · 摄像头 · 摄像机器人',
    'camehra.unlocked':'CAMEHRA 已解锁 · 你现在是 CAMEHRA',
    'ab.camfly':'飞行', 'ab.camfly.d':'训练场中：双击空格起飞，再双击降落。空中按空格上升、C 下降，WASD 朝视线方向飞行，速度 {spd} 米/秒（按住 Shift 为 {fast}）。无坠落伤害。清空代号栏即可换回你原来的干员。',
    'ab.camtele':'变焦 · 传送', 'ab.camtele.d':'轻按 V 放大 {z} 倍，再轻按一次恢复。按住 V 则以小标记显示落点；持续按住 {s} 秒即传送过去，提前松开则不传送。两次传送间隔 {cd} 秒。仅限训练场。',
    'ab.camplace':'摄像头', 'ab.camplace.d':'按 G 在你瞄准的墙面、地面或天花板上安放摄像头，最远 {r} 米（最多 {n} 个：新的会替换最旧的）。准星对准你的摄像头按 G 即可通过它观看，画质与摄像机器人相同；Q / E 切换摄像头，G 返回。摄像头可被射击摧毁。仅限训练场。',
    'ab.cambot':'摄像机器人', 'ab.cambot.d':'在训练场按 X：你的视角化作摄像机器人飞出，身体原地不动。鼠标转向，WASD 朝视线方向飞行，速度 {spd} 米/秒，Shift 加速至 {fast}，加减速 {acc} 米/秒²（与 Salvo 的导弹相同），空格上升，C 下降，滚轮变焦。可穿墙，无 HUD，最高画质。按 T 切换急停（松开按键立即停下）。再按 X 返回。仅限训练场。',
    'cam.hint':'<b>●</b> 摄像机器人 &nbsp;·&nbsp; WASD 飞行 &nbsp;·&nbsp; 空格 / C 上升、下降 &nbsp;·&nbsp; SHIFT 加速 &nbsp;·&nbsp; 滚轮变焦 &nbsp;·&nbsp; X 返回',
    'cam.rangeonly':'摄像机器人仅可在训练场使用',
    'cam.snap.on':'T · 急停 <b>开</b>', 'cam.snap.off':'T · 急停 关',
    'cam.fixhint':'<b>●</b> 摄像头 {n}/{m} &nbsp;·&nbsp; Q / E 切换 &nbsp;·&nbsp; 鼠标转向 &nbsp;·&nbsp; 滚轮变焦 &nbsp;·&nbsp; G 返回',
    'camp.far':'10 米内没有可安放摄像头的表面',
    'txf.joined':'⚠ TxF 已进入房间',
    'txf.refused.code':'TxF 需要在代号栏输入密码：本局你将使用 Aseed',
    'txf.refused.taken':'本房间已有 TxF：本局你将使用 Aseed',
    'txf.detected':'⚠ 已被侦测',
    'txf.overheat':'过热',
    'txf.heat':'激光',
    'txf.flying':'飞行',
    'silvars.passive':'联动视野：机器人看到的他也能看到',
    'silvars.kit':'传感器 · 无人机 · 机械犬',
    'arsenal.lead':'你能携带的全部装备。枪械在回合之间于商店购买。',
    'controls.lead':'鼠标控制视角，左键射击，右键瞄准。',
    'foot.switch':'切换标签', 'foot.armory':'军械库', 'foot.online':'在线',
    'w.rifle':'步枪', 'w.sniper':'狙击枪', 'w.shotgun':'霰弹枪', 'w.s12k':'S12K', 'w.vex9':'VEX-9', 'w.pistol':'手枪',
    'w.pistolx':'手枪 X', 'w.crossbow':'弩', 'w.smoke':'烟雾弹', 'w.blade':'近战刀',
    'w.grenade':'手雷', 'w.aircharge':'气爆弹', 'w.zone':'领域',
    'wm.auto':'全自动', 'wm.scope':'4× 倍镜', 'wm.pellet':'8 弹丸', 'wm.semi':'半自动',
    'wm.fire':'G · 燃烧', 'wm.tag':'X · 标记', 'wm.combo':'连击',
    'k.move':'移动', 'k.jump':'跳跃 / 攀爬', 'k.crouch':'蹲伏', 'k.prone':'卧倒', 'k.reload':'换弹',
    'k.weapons':'切换武器', 'k.ability1':'技能一', 'k.ability2':'技能二', 'k.blade':'近战', 'k.armor':'护甲板',
    'k.move2':'冲刺 / 翻滚', 'k.peekl':'左探头', 'k.peekr':'右探头', 'k.sprint':'疾跑',
    'k.armory':'军械库', 'k.aim':'瞄准',
    'lobby.title':'选择房间',
    'lobby.lead':'加入任意有空位的房间，或开一个房间把房间码分享出去。',
    'lobby.quick':'快速游戏', 'lobby.create':'创建房间', 'lobby.join':'加入',
    'lobby.code':'房间码', 'lobby.open':'公开房间', 'lobby.refresh':'↻ 刷新', 'lobby.back':'← 返回',
    'mp.kick':'多人游戏', 'mp.party':'小队', 'mp.code':'小队码', 'mp.copy':'复制链接', 'mp.joinparty':'加入好友', 'mp.leave':'离开小队',
    'mp.invite':'邀请', 'mp.searching':'正在寻找房间', 'mp.search':'搜索中', 'mp.cancel':'取消', 'mp.map':'地图', 'mp.mode':'模式',
    'mp.joincode':'用房间码加入', 'mp.ready':'已准备', 'mp.cancelready':'已准备 ✓ · 取消', 'mp.waitpartner':'等待队友准备',
    'mp.partnerready':'队友已准备', 'mp.bothready':'双方准备后开始搜索', 'mp.copied':'链接已复制，发给你的好友',
    'mp.byleader':'由队长设置', 'mp.tapchange':'点击切换',
    'mp.duel':'对决', 'mp.duelsub':'先赢 3 回合', 'mp.mission':'任务', 'mp.missionsub':'最多3队 · 每队1-2人 · 撤离', 'mp.soon':'即将推出', 'mp.creating':'创建中…', 'mp.room':'房间',
    'lobby.none':'暂时没有房间——快速游戏会开一个，或者创建房间后分享房间码。',
    'lobby.creating':'正在创建…',
    'lobby.nocode':'服务器无法开启房间。',
    'lobby.shared':'把这个房间码分享出去',
    'lobby.unreachable':'无法连接服务器。',
    'lobby.fiveletters':'房间码是 5 个字母。',
    'lobby.waking':'正在唤醒服务器…',
    'room.waiting':'等待中', 'room.paused':'已暂停', 'room.buy':'购买阶段', 'room.round':'第',
    'pause.title':'已暂停', 'pause.resume':'继续游戏',
    'pause.quit':'✕ 退出到主菜单',
    'pause.mp':'多人对战', 'pause.bots':'靶场训练',
    'set.title':'设置', 'set.lead':'画质越低，机器越凉，风扇越安静。',
    'set.tab.graphics':'画面', 'set.tab.gameplay':'玩法', 'set.tab.abilities':'技能',
    'pause.graphics':'设置', 'set.back':'返回', 'set.change':'调整', 'set.info':'说明', 'set.practice':'练习',
    'set.sec.preset':'快速预设', 'set.sec.display':'显示', 'set.sec.controls':'操作与界面',
    'set.sec.options':'选项', 'set.sec.kits':'特工技能',
    'setl.fpsCap':'帧率上限', 'setl.resScale':'渲染分辨率', 'setl.shadows':'阴影', 'setl.bloom':'泛光',
    'setl.sens':'灵敏度', 'setl.hitZone':'命中提示', 'setl.mapSize':'小地图',
    'setl.showBoxes':'显示判定框', 'setl.infAmmo':'无限弹药', 'setl.noSpread':'无散布', 'setl.noFall':'坠落伤害',
    'setl.ricochetStart':'弩箭初始', 'setl.noCooldown':'无冷却',
    'setd.fpsCap':'每秒绘制的帧数。最省发热的一项：60 帧已经流畅，工作量只有 144Hz 不限帧的一半。',
    'setd.resScale':'游戏渲染的分辨率。200% 绘制四倍像素，100% 通常几乎看不出区别。',
    'setd.shadows':'玩家与移动物体投下的阴影精度。地图本身的阴影已预先烘焙，开关都不耗性能。',
    'setd.bloom':'强光周围的光晕：顶灯、枪口火焰、燃烧的火池。',
    'setd.sens':'鼠标视角速度。1x 为原始手感；开镜瞄准时还会在此基础上再降低。',
    'setd.hitZone':'按命中部位（头部、躯干、四肢）为命中提示着色，并在准星下方显示部位。',
    'setd.mapSize':'角落小地图的初始大小。游戏中按 M 循环：小、大、全图。',
    'setd.showBoxes':'在练习靶上画出判定区域，与游戏实际检测完全一致。',
    'setd.infAmmo':'弹匣永不打空。仅限练习场，对战中从不生效。',
    'setd.ricochetStart':'Aseed 的火焰弩与烟雾弹每回合开始时是否默认反弹。战斗中仍可右键切换。',
    'setd.noSpread':'任何距离每一发都精确穿过准星。仅限练习场。',
    'setd.noFall':'超过 5 米的坠落会受伤：每多 1 米 10 点。关闭后可随意攀爬。仅限练习场。',
    'setd.noCooldown':'技能充能永不耗尽。仅限练习场。',
    'set.lead.gameplay':'操作手感。练习专用项只在练习场显示。',
    'set.lead.abilities':'每位特工的技能。更换特工请到"特工"页。',
    'ab.you':'当前', 'ab.passive':'被动',
    'ab.hearing':'听觉', 'ab.hearing.d':'40 米内开火的敌人会透墙显示 4 秒，之后 30 秒内不会再次触发。',
    'ab.focus':'专注', 'ab.focus.d':'{s} 秒内：{r} 米内的敌人和 {h} 米内开火的敌人会透墙显示；散布减半，开镜更快，移速提高 {spd}%。期间击杀会重置该技能并回复 {hp} 生命（结束前最多 {cap}）。结束后冷却 {cd} 秒。',
    'ab.bolt':'弩', 'ab.bolt.d':'轻按 X 拿出弩，长按 X 切换火焰箭和烟雾箭。火焰箭：爆头 90、身体 50，随后燃烧并留下火池。烟雾箭：烟雾中的敌人会被你透墙标记。两种各 {n} 次充能，每次 {cd} 秒。',
    'bolt.fire':'已装填火焰箭', 'bolt.smoke':'已装填烟雾箭', 'focus.kill':'专注重置 · +30 生命',
    'ab.roll':'翻滚', 'ab.roll.d':'向任意方向快速翻滚约 7 米。冷却 {cd} 秒。',
    'ab.xbow':'火焰弩', 'ab.xbow.d':'爆头 90、身体 50，随后燃烧并留下火池。{n} 次充能，每次 {cd} 秒。右键切换反弹。',
    'ab.smoke':'烟雾标记', 'ab.smoke.d':'烟雾中的敌人会被你透墙标记。{n} 次充能，每次 {cd} 秒。右键切换反弹。',
    'ab.djump':'二段跳', 'ab.djump.d':'在空中再跳一次。',
    'ab.dash':'冲刺', 'ab.dash.d':'地面或空中冲刺约 9 米。冷却 {cd} 秒，击杀后立即重置。',
    'ab.airc':'气爆弹', 'ab.airc.d':'一团旋转的压缩空气，直线飞行不下坠，命中即爆开：冲击波把 {r} 米内的敌人击退最多 {kb} 米（可击落高台），最多造成 {dmg} 伤害；被击飞撞墙的敌人会被震晕 1 秒，无法移动、射击或使用技能。在脚下引爆可把自己弹起约 5 米，在墙上引爆可把自己弹开，坠落从那里重新计算。可扑灭火焰，任何东西都挡不住它。{n} 次充能，每次 {cd} 秒。',
    'ab.gren':'破片手雷', 'ab.gren.d':'抛出后可反弹，2 秒后爆炸，中心伤害 90。{n} 次充能，每次 {cd} 秒。',
    'ab.zone':'领域', 'ab.zone.d':'{dur} 秒内冲刺更快、瞄准更稳、换弹更快，每秒回复 {hp} 生命，空中可自由转向，摔落伤害降低 90%。冷却 {cd} 秒。',
    'ab.linked':'联动视野', 'ab.linked.d':'你的机器人看到的敌人会透墙高亮，并在头顶显示血条，持续 {s} 秒；之后 {cd} 秒内不会再次触发。你自己看到的不会触发。',
    'ab.sensor':'传感器', 'ab.sensor.d':'用手贴在物体表面。{r} 米内有人经过时会向你显示 {s} 秒，之后 {cd} 秒才能再次扫描。会发出提示音，受到任何伤害即被摧毁。{n} 次充能，每次 {cd} 秒；最多同时放置两个。',
    'ab.drone':'无人机', 'ab.drone.d':'追踪队伍看到的敌人。亲眼锁定 {lock} 秒后俯冲撞击，造成 {dmg} 伤害并自毁。{hp} 生命，持续 {life} 秒，同时只能有一架。再按 G 可派它守卫你瞄准的位置（最远 {or} 米）。消失后冷却 {cd} 秒。',
    'ab.dog':'机械犬', 'ab.dog.d':'向前冲 10 米并扑向敌人，之后在你 {leash} 米范围内作战：每发 {gun} 伤害的枪和 {bite} 伤害的撕咬。{hp} 生命加 {sh} 护盾（超过护盾的单次伤害只会击碎护盾），持续 {life} 秒或直到被摧毁；之后冷却 {cd} 秒。再按 X 可派它守卫你瞄准的位置（最远 {or} 米）；瞄准脚下可召回。',
    'set.performance':'流畅', 'set.balanced':'均衡', 'set.quality':'画质',
    'set.current':'当前：', 'set.done':'完成',
    'hud.health':'生命值', 'hud.stance':'姿态：', 'hud.detect':'感知',
    'map.title':'厂区平面图', 'map.close':'按 M 关闭', 'map.closebtn':'[M] 关闭地图',
    'map.legend':'图例', 'map.you':'你', 'map.supply':'补给', 'map.enemy':'敌人 / 危险', 'map.at':'你所在方格', 'map.fuse':'保险盒 关 / 开', 'map.lab':'入口（实验室）', 'map.extract':'撤离点（排水井）', 'map.extractShort':'撤离', 'map.mate':'队友', 'map.control':'接取 / 复制（控制室）', 'map.controlShort':'控制室', 'map.data':'数据 / 下载', 'map.dropShort':'数据', 'map.exits':'撤离（城门 / 隧道）', 'map.key':'TxF 的门禁卡', 'map.gateShort':'城门', 'map.tunnelShort':'隧道', 'map.keyShort':'门禁卡', 'map.arms':'武器站', 'map.armsShort':'军械',
    'map.boiler':'锅炉房', 'map.intake':'取水泵房', 'map.cooling':'冷却塔', 'map.stack':'烟囱', 'map.offices':'办公楼', 'map.esp':'除尘器',
    'hud.board':'计分板', 'hud.armory':'军械库',
    'hud.armoryhint':'点击武器或按它的数字键 · 按 Tab 关闭',
    'hud.eliminated':'已阵亡', 'hud.watching':'观战至下一回合',
    'stance.stand':'站立', 'stance.crouch':'蹲伏', 'stance.prone':'卧倒',
    'status.offline':'靶场训练 — 离线', 'status.connecting':'连接中…',
  },
};

/* The remembered choice, else the browser's own language, else English.
   `zh` covers zh-CN, zh-TW and friends: the copy is Simplified, and showing
   it to a Traditional reader is far better than showing them English. */
let LANG = (() => {
  try { const s = localStorage.getItem('cx.lang'); if (STRINGS[s]) return s; } catch (e) {}
  const nav = (navigator.language || 'en').toLowerCase();
  return nav.startsWith('zh') ? 'zh' : 'en';
})();

/* Falls back to English, then to the key itself — a missing translation
   should read as English, never as a blank space on the screen. */
function t(key, fallback) {
  const pack = STRINGS[LANG] || STRINGS.en;
  if (pack[key] != null) return pack[key];
  if (STRINGS.en[key] != null) return STRINGS.en[key];
  return fallback != null ? fallback : key;
}

/* Rewrite everything on screen. `data-i18n` sets text, `data-i18n-ph` sets a
   placeholder, `data-i18n-title` a tooltip. Then every renderer that builds
   text from JS is re-run, because switching language must repaint what is
   ALREADY drawn and not just the next thing drawn. */
function applyLang() {
  document.documentElement.lang = (LANG === 'zh') ? 'zh-CN' : 'en';
  document.body.classList.toggle('lang-zh', LANG === 'zh');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.title = (LANG === 'zh') ? '精锐队 · Elite Force' : 'Elite Force · 精锐队';
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('#langSw button').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG));
  /* Re-render the pieces that are built in JS. Each is guarded: this runs at
     load time too, before some of them are defined. */
  if (typeof renderSettingsUI === 'function') renderSettingsUI();
  if (typeof renderLobbyCards === 'function') renderLobbyCards();
  if (typeof renderArsenal === 'function') renderArsenal();
  if (typeof updateHUD === 'function' && typeof me !== 'undefined') updateHUD();
  if (typeof updateStanceLabel === 'function') updateStanceLabel();
  /* The armory grid is only rebuilt when it is OPEN: renderArmory() reads
     live match state (money, what you own) and calling it from here at
     load time would run before any of that exists. */
  if (typeof renderArmory === 'function' && typeof armoryOpen !== 'undefined' && armoryOpen) renderArmory();
}

/* First paint of the chosen language. Deferred to DOMContentLoaded because
   the renderers applyLang() re-runs live further down the load chain —
   hud.js and loop.js have not executed yet while this file is parsed, and
   the scripts sit at the end of <body>, so this fires after all of them. */
addEventListener('DOMContentLoaded', applyLang);

function setLang(code) {
  if (!STRINGS[code] || code === LANG) return;
  LANG = code;
  try { localStorage.setItem('cx.lang', code); } catch (e) {}
  applyLang();
}

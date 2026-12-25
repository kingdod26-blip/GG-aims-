# Plan: the characters (started 2026-11-27)

Jack's character roster for Crimson X. **Characters first, nothing else for
now**: story, missions, NPCs and bosses come after the roster is settled.
Every character goes in this file, including the two already in the game.

## The template every agent follows

| Part | What it is |
|---|---|
| Name | shown on the OPERATORS card and the AGENT card |
| Role | one word for the job (new: not in the game yet) |
| Passive | always on, nothing to press |
| V | movement / utility, short cooldown |
| G | aimed or thrown ability, charges |
| X | utility or ultimate |
| Backstory | two or three lines (new: not in the game yet) |
| Look | their own operator variant: helmet, plates, accent colour (new: today every agent shares one model) |
| Voice | one line of how they talk, for radio chatter later (new) |

In code an agent is `AGENTS` in `mp/public/weapons.js` + `AGENT_IDS` in
`mp/server.js` (must match), a card in `index.html`, strings in `i18n.js`
(EN + 简体中文), three cooldown icons `assets/cd-*.png` (Jack's art), and a
server check on every ability (`p.agent`).

**Polish rule (Jack, 2026-11-28): every agent ships finished.** The
abilities must play well: tuned, with clear effects, sounds and feedback,
and checked by playing them. The model and every piece of gear (held
devices, thrown items, launchers, placed objects) must be detailed drawn
models like the guns, crossbow, sensor and grenade, never placeholder
boxes. Each piece also gets its entry on the weapons and agents pages.

---

## 1. ASEED (in the game)

| | |
|---|---|
| Name | **Aseed** |
| Role | *to decide* |
| Passive | **Hearing**: an enemy who fires a gun, bolt or smoke bolt within 40m is shown through walls for 4s; then 30s before it can trigger again. Blade swings are silent. |
| Passive (new, planned) | **Trap sense**: Aseed can see enemy TRAPS through walls, the same see-through outline he gets on a heard player. First trap: Silvars' sensor. |
| V | **Roll**: ~7.4m in 0.62s, 1.2s cooldown. **Jump roll** (added 2026-11-27): press V in the air after a jump and the roll fires on landing, ~10.2m in 0.87s. |
| G | **Focus** (2026-12-05): 4s. Enemies within 40m are outlined through walls, and anyone who fires within 80m; spread x0.5, faster ADS, +20% move speed (walk 6.7, sprint 10.1). A kill during it makes G ready at once and gives +30 HP, up to 130; anything over 100 lasts until it is shot off or the 4s end. 25s cooldown, from the end of the 4s. |
| X | **Crossbow** (merged 2026-12-05, was G crossbow + X smoke): tap X to take it out, hold X (0.4s) to swap fire and smoke bolts; the X tile shows the one loaded. **Fire bolt**: 2 charges, 30s each. 90 head / 50 body, then burns 12/s for 5s; leaves a fire pool (18/s while inside, 9s). **Smoke bolt**: 2 charges, 30s each (its own). A cloud (5.5m radius) that marks anyone inside it for 4s, seen through walls by Aseed. Right-click: ricochet once. |
| Jumps | one |
| Backstory | *to decide* |
| Look | *to decide* |
| Voice | *to decide* |

## 2. BLAST (in the game)

| | |
|---|---|
| Role | *to decide* |
| Passive | **Double jump** (second jump slightly weaker). Single jump 2.3m high; double jump up to ~4.1m. |
| V | **Dash**: ~9m in 0.45s, works in the air, 5s cooldown, reset by a kill. |
| G | **Frag grenade**: 2 charges, 30s each. Bounces, explodes after 2s; 90 within 1.5m, falling to 0 at 5.5m; cover blocks it; never hurts the thrower. |
| X | **The Zone**: 25s buff, then 90s cooldown. Sprint 12 m/s (everyone else 8.4), faster ADS, tighter aim (x0.55 spread), +10 HP/s, reloads in 60% of the time. |
| Jumps | two |
| Backstory | *to decide* |
| Look | *to decide* |
| Voice | *to decide* |

## 3. SILVARS (new, Jack's design; BUILT 2026-11-27)

| | |
|---|---|
| Role | Recon / robotics (*suggested*) |
| Passive | **Linked Sight**: Silvars and his own robots share what they see. An enemy seen by any of them is shown to Silvars for 2s, with **a health bar above their head** for that time. |
| V | **Sensor**: placed **by hand** on the surface of an object. It must sit ON the surface and stay visible to opponents (never sunk into the wall). When a player enters its small area it detects them and lets Silvars see them through walls for ~2s. **30s cooldown, for both placing and re-scanning**: it scans only when it detects someone, then needs 30s before it can trigger again (not a fixed 30s pulse). It makes a small sound that **everyone can hear**; Aseed can also SEE it through walls with his trap sense. It is destroyed when it takes damage. |
| G | **Drone**: summons one flying drone; only one at a time. **60 HP** (can be shot down). It hunts enemies, and after looking at a player for 1s it crashes into them for **40 damage** and is **destroyed by the crash**. **40s cooldown, starting when the ability is used.** |
| X | **Dog Bot**: a robot dog with **200 HP**, close-combat attack and a small gun that deals **10 damage per shot**. **Stays until destroyed**; **70s cooldown** after that. It hunts **near Silvars**, within a range it must stay inside. **When first released it runs 10m forward** (no damage from the run itself); if it detects a player on the way it pounces on them. |
| Bots | Both the drone and the dog find the enemy, track and attack them. Both feed Linked Sight. |
| Credit | Everything the drone and dog do is credited to Silvars (damage, kills, money, round wins). **No kill-resets-cooldown** for Silvars. |
| Death | When Silvars dies, his drone and dog die with him. |
| Backstory | *suggested*: the station's robotics technician, who built the inspection drones for the boiler flues and the robot dog for the cable tunnels. |
| Look | *to decide* |
| Voice | *to decide* |

Agreed with Jack 2026-11-27: health bar above the head; sensor by hand,
visible on the surface; 30s for placing and re-scanning, triggered by
detection; drone 60 HP, 40 crash damage, destroyed on crash, cooldown from
use; dog until destroyed, 70s cooldown, stays near Silvars, 10m dash on
release.

**Suggested numbers (not agreed yet):**
- Sensor: scans an 8m radius; one out at a time.
- Drone: dodge it by breaking line of sight before the 1s lock.
- Dog: stays within ~15m of Silvars; bite 25; gun fires every 0.5s out to 20m; about sprint speed.

**Multiplayer:** the same numbers everywhere; bots are not weakened for multiplayer (Jack, 2026-11-27).

**Settled by the build (robots.js `SILV`, checked 2026-12-04):** dog leash
15m (8 on guard), bite 25, gun every 0.5s to 20m; sensor radius 8m, two
charges, up to two out at once.

**Reference: Saltline's Gull and Hound** (Jack, 2026-11-27: "refer to the
design for Saltline ... not just the design but generally"). Saltline
(`Mini games/SALETINE`) has exactly these two robots as its enemies: the
drone is the **Gull**, the robot dog is the **Hound**. Silvars' bots take
their look AND their behaviour from them. What Saltline does, read from its
code and its showcase (`Saltline.html?show=enemies&eshow=gull|hound`):

*Gull -> Silvars' drone*
- Look: a quad-rotor with four ducted fans (white shells, orange rims,
  yellow/black hazard tabs), a small central pod, two whip antennas, a chin
  sensor/gun with a searchlight that throws a visible beam where it looks,
  a stencilled ID ("G-11").
- Flight: hovers and orbits at 4-8m, up to 8 m/s, eases in and out; banks
  and pitches as it moves.
- Warning before it attacks: a 0.55s "telegraph" - the lens glows brighter
  and a warning sound plays - then it fires. **Use this for the 1s lock**:
  the lens and beam brighten over the second, so the target can see and hear
  it coming and break line of sight.
- Damaged: trails smoke and sparks. Destroyed: spins, falls, crashes with
  debris. Saltline's Gull also has a 3m blast (30 damage) - our drone's
  40-damage crash plays like that.
- Sound: a rotor whine whose pitch rises with speed (3D-placed), a cry, a
  death sound.

*Hound -> Silvars' dog*
- Look: a four-legged robot dog: white/grey body panels with orange stripes,
  black jointed legs with round knee joints and feet, a sensor block for a
  head, an antenna, an amber beacon, a stencilled ID.
- Movement: a real walking gait - feet planted on the ground and stepped in
  diagonal pairs, body pitching and rolling with the ground and with
  speed-ups and turns, a footstep sound on every step, a servo whine.
  Speeds: patrol 1.5, stalk 2, run 4.5 m/s. Hounds push apart so they do
  not stack.
- Fighting: picks a firing spot using cover, keeps 8-18m away, turns to
  face, 0.5s telegraph, then a 4-shot burst. **Lunge**: within 3m it winds
  up (0.28s warning), then leaps at 9.5 m/s for a hit; 3.5s before the next.
  **This is the pounce** (release run, and its close-combat attack).
- Destroyed: sparks, collapses, bounces, lies as a wreck, sinks away.
- Senses (both robots): sight 45m in a 200-degree cone, lose a target after
  4s unseen, search 8s, hear gunfire within 45m. Only two robots may attack
  at the same moment, 1.25s apart, so attacks never all land at once.

*Our numbers stay Jack's*: drone 60 HP / 40 crash; dog 200 HP, gun 10 a
shot, 70s cooldown. Saltline's speeds need one change: its Hound runs 4.5
m/s, slower than our 5.6 walk, so **our dog must run at least sprint speed
(8.4)** to keep up with Silvars and catch players.

**Decided (Jack, 2026-11-27, changed from "copy"): our OWN versions,
modified from Saltline's Gull and Hound.** Drawn in code in `drawn.js` like
the rest of the game's models, following the Gull's and Hound's shape,
parts and behaviour above, but made Crimson X's own - not a copy of
Saltline's models. Credit Saltline as the reference.

**Paint (Jack, 2026-11-27): more SILVER.** The drone and dog are mostly
silver metal rather than Saltline's white-and-orange panels. **Trim is crimson** (stripes, rims, hazard tabs, lights) to tie them to Crimson X.

**Build note:** the drone and dog are real AI units that must find their way
round the map and be run by the server. This is separate from the practice
bots, which stay untouched (Jack's rule).

---

## 4. SALVO (new, Jack's design; BUILT 2026-11-28)

Jack: an explosives agent modelled on Delta Force's **Uluru (乌鲁鲁)**:
his Composite Incendiary (复合型燃烧弹) for G and his Loitering Munition
(巡飞弹) for X. Uluru's own passive is "Battle Hardened" (resists being
slowed); Salvo's is Jack's own.

| Part | Salvo |
|---|---|
| Name | **SALVO** (Jack picked it from suggestions: a volley of shells fired together) |
| Role | *to decide* |
| Passive | **Fire- and blast-proof**: takes **75% less** fire and explosive damage, his own and the enemy's (grenades, fire pools and burning, the drone's dive, his own G/V/X). A grenade's 90 becomes about 22. |
| G | **Composite Incendiary**, thrown. **2 charges, 30s each.** Bursts on landing into a fire pool that is **stronger than Aseed's**: wider, burns harder and longer. **Right-click switches** it to a **frag grenade**: **1s fuse, 90 at the centre**, and a **wider blast than Blast's: 8 m radius, full 90 inside 2 m** (Blast's is 2s, 5.5 m; widened by Jack 2026-11-28). |
| V | **Shell barrage**, called by **aim and press**: press V, a target circle shows where you aim (up to **60m**), press again or left-click to confirm. After a **2s** warning, **6 shells** land at random inside a **~10m circle** over **3s**, each up to **60**. Enemies hear a whistle and see the circle. **50s** cooldown. |
| X | **Missile launcher**, like Uluru's loitering munition: X takes it out; **click from the hip** and it flies straight on its own while you keep moving; **right-click to aim, then click**, and you fly it **through its own camera** with the mouse for up to **8s**; on impact **75** plus **4 bomblets of 25**. You stand still and exposed while steering. **Can be shot down** (a few rifle hits). **60s** cooldown after it lands. |
| Jumps | 1 (no movement ability: his V is the barrage) |
| Backstory / Look / Voice | *to decide* (look: from Jack's character sheet, like the others) |

**Standard set with Salvo (Jack, 2026-11-28): any agent ability that targets a
spot uses AIM AND PRESS**: press the key, a marker shows where you aim (within
range), press again or left-click to confirm. Silvars' G/X orders already work
this way.

**Notes for building it:** fire pools, burning and grenades already exist
(effects.js, the GREN and GFIRE blocks; server.js), so G is mostly those with
Salvo's numbers. The 75% cut goes where the SERVER applies fire and blast
damage. V and X are new: a server-timed barrage, and a missile the server
moves and the client steers (a new camera mode). Each needs a `cd-*.png` icon
from Jack.

---

## 5. BEACON (信标) (Jack's design, 2026-11-28; KIT SWAPPED WITH KAGE 2026-12-07: he now has Kage's old plan below, BUILT 2026-12-25: agent id `beacon`, ghost.js, numbers in robots.js `GHOST`. His old built kit - slide, hook, stun bomb, beacon - is KAGE's, see section 8)

He is the Beacon of the background story: the G.T.I. deep-cover spy who was
killed on Hudson's orders. References: Delta Force's **D-Wolf (红狼)** for the
slide, and **Tempest (疾风)**'s ultimate, 紧急回避装置, for X.

| Part | Beacon |
|---|---|
| Name | **BEACON** / 信标 |
| Passive | **Soundproof.** His footsteps, jumps and landings carry about **3 m** (everyone else's 11 m), so he is heard only up close. **His gunshots stay as loud as everyone's** (the gun fire is not touched). |
| V | **Smoke.** A plain smoke screen that blocks sight; it marks nobody (unlike Aseed's smoke tag). **2 charges, 30 s each.** |
| G | **Invisibility, 3 s**, then **20 s cooldown**. **Firing, throwing or using another ability ends it at once**; taking damage does not. Fully invisible beyond about **5 m**; closer than that a **faint heat-haze shimmer** gives him away. |
| X | **Spike burst. 2 charges, 30 s each.** Fires a spread of sharp spikes in a **25° cone out to 15 m**. A hit does **15 damage**, and the target is **spiked**: **30% slower** (walk 5.6 → about 3.9, sprint 8.4 → about 5.9), **cannot aim down sights**, **aim shakes**, and **bleeds 10 HP/s for 20 s**. **The bleed alone never kills: it stops at 1 HP.** |
| Jumps | one |
| Look | Jack's sheets `信标.jpg` / `信标 模型.jpg`: short black hair, a dark worn field jacket over a grey-and-black panelled suit with silver chevrons, a black turtleneck, a chest rig with three pouches, an ID badge on a lanyard, fingerless gloves, a **wrist screen on the left arm** (where the hook launcher goes), a radio pack on his back with a coiled cable to the collar, a thigh holster, combat boots. |
| Backstory / Voice | **G.T.I.'s man, lent to 银翼** (Harrison Intelligence; Jack, 2026-12-02, so he stays the G.T.I. spy of the Delta Force background); in 2026 **undercover inside Haavk as an engineer at the Power Station** (Jack, 2026-12-02). Voice *to decide*. |

**Built 2026-12-25. Numbers that are not Jack's, chosen to fill gaps:** the
smoke is 10 m wide for 12 s and opens 1 s after the throw; pulling the spikes
out walks at 55% speed; a second burst starts the 20 s again instead of adding
up; two bursts need 0.5 s between them. Robots and Haavk's soldiers cannot see
him past 5 m while he is unseen; soldiers and bosses take the spikes' damage
and bleeding, not the slow or the shaking. His icons are drawn by script.

---

## 6. SINEVA (the young 教官) (Jack's design, 2026-11-28; BUILT 2026-12-25, agent id `sineva`, sineva.js)

He is Alexei Petrov (阿列克谢·彼得罗夫, born 1990): the young version of
Delta Force's **深蓝 (Sineva)**, whom players call **教官 (Instructor)**. He
keeps the Delta Force name, SINEVA (Jack). His story is in the story bible
(`Elite force/story/Elite Force background.html`). His early life comes
from fan write-ups of 深蓝, not official text. The rest is our own draft:
he is an army bomb-disposal engineer, his love dies in the hospital on
Blackout Night, and he is HALBERD's training instructor from 2025.
References: Delta Force's **Uluru (乌鲁鲁)** 速凝掩体 for G.

| Part | Sineva |
|---|---|
| Name | **SINEVA** (深蓝 / 教官 in the story) |
| Passive | **Athlete**: walk and sprint **+15%** (6.4 / 9.7 m/s; Blast's zone sprint stays his own), a jump about **30% higher** (~1.55 m, onto waist-high crates without climbing), **aim down sights 40% faster**. Stays under the server's `MOVE.maxSpeed` 20. |
| V | **Chest shield**: he punches the button on his chest (~0.6 s, he can't shoot during the press) and a **50-point shield** wraps his body. It takes damage before HP and stays **until it is shot off**. There is a blue shimmer on the body and a blue bar above HP. **30 s cooldown, starting when it breaks.** |
| G | **Wall gear**, thrown, like Uluru's 速凝掩体: where it lands it sets into a **3 m wide, 1.5 m high** wall facing the thrower (crouch behind it or shoot over it). **Two halves of 225 HP** break separately. It stops bullets and blasts; fire and explosives eat it faster. It lasts **60 s**. **2 charges, 35 s each**, at most 2 walls up. The server owns the wall (collision, HP). **Tap G** throws it as above. **Hold G** (Jack, 2026-12-08): he carries the wall gear in front of him **as a shield and charges** forward; **left-click** while charging hits the opponent with it for **knockback and a stun**. **Combos with X**: in rage he **charges faster**. Numbers (Jack, 2026-12-08): the charge lasts **4 s** at **11 m/s**, **13 with Shift**, **15 in rage**, **17 with both** (under the server's 20 cap). The shield has **225 HP, front only** (side and back shots still hit him); if it breaks, the charge ends. The left-click hit: **35 damage, 7 m knockback (was 4; Jack wanted the knock stronger, 2026-12-25), 1 s stun**, reach **2.5 m** in front of the shield, and the charge ends on a hit. It **uses 1 of the 2 G charges** (35 s to come back). |
| X | **Rage**, **30 s**. **+75 HP**, **30% less damage taken**. Guns still fire on left-click. **Right-click becomes close combat**: **tap** = **gun strike** (hits with the gun itself), **hold** = aim as normal. **C** = **kick** while rage runs, instead of crouch (Jack, 2026-12-25; it was a double-tap). The gun strike is always weaker than the kick. **Gun strike** 25, 1 m knockback, 0.3 s stagger. **Kick** 30, **0.6 s stun, 2 m knockback**. **With a jump**: a **flying gun strike** (40, 1.5 m) and a **flying kick** (50, 1 s stun, **4 m knockback**). Reach 2.2 m. **He senses every hit**: a big red arrow points at the shooter and the shooter is outlined through walls for 1 s. Afterwards he is winded for 2 s (slower). **90 s cooldown** (to re-check in play now that rage lasts 30 s). |
| Jumps | 1 (higher, from the passive) |
| Look | Jack's sheets `shen lan.jpg` / `shen lan 3D.jpg` (`Elite force/Pictures/character design`): a big man in a dark navy padded combat suit, olive-green full helmet with a clear blue-lit flip-up visor and jaw guard, navy balaclava, high fleece collar, plate carrier with a square olive chest module (shield emblem in a ring of blue lights), a harmonica in the chest pocket, twin canisters on his back, big knee pads, olive straps and fingerless gloves, M4-style rifle. 深蓝 is a very big man (198 cm). The bomb suit and shield are his Delta Force kit. |
| Backstory | Grew up under shelling in a cold country, became an army bomb-disposal engineer, came to Calderhaven to study, and lost the woman he loved on Blackout Night with the ring still in his pocket. He joined HALBERD in 2025 to guard other people's happiness. The rage is that grief let loose. |

**As built (2026-12-25), where the table left a choice:**
- The jump is 30% higher than the others' real jump, not 1.55 m: theirs is
  already higher than that.
- The rage's 90 s start when the rage ends. Its extra health goes at the
  end. A stun is 信标-bomb style (half speed, no jump, sprint or abilities)
  without the white flash; they can still shoot.
- The shield soaks burning too, but not falls. His own side's fire stops at
  the wall and does it no harm. Fire eats a wall at 45 a second, blasts
  count double.
- Soldiers and bosses take the blows' damage only. Practice targets are
  never moved.
- A blow in a jump reaches 3.4 m down, so it lands from the top of the jump.

**Notes for building it:**
- The kick and gun strike are new melee hits the server resolves
  (`MELEE`-style, line-of-sight through `RAY_BOXES`). Knockback is a forced
  move (bumps `p.tp`), and the stun reuses Beacon's daze where it can.
- The hit-direction arrow already exists (`hurtFrom` in hud.js). Rage makes
  it bigger and adds the outline.
- The 50 shield is server HP that soaks damage first. It goes in the
  snapshot/meta so others see the shimmer.
- The wall is a server collider that can break, so it must stay in step on
  both sides, like the drone and dog.
- Every piece of gear is a detailed model (the polish rule above): the
  chest button rig, the thrown gear, and the wall as it sets.

---

## 7. TxF, THE HIDDEN AGENT (Jack's design, 2026-11-28; BUILT 2026-11-28)

A secret agent that only a code typed in the CALLSIGN box can summon.

| Part | Hidden agent |
|---|---|
| Unlock | **Typed every time.** While the secret code is in the CALLSIGN box (`#nameInput`), the agent shows on the AGENTS page and can be picked. Clear it and the agent is gone. Jack chooses the code. The **server checks the code** and keeps only a scrambled (hashed) copy, so reading the game files does not reveal it. The code is **never shown as the player's name**: the server swaps it for the agent's name in the feed, the scoreboard and the nameplate. |
| Where | The **practice range** and **matches, one per room** (the server refuses a second one). Any **future modes** too. In a match the feed warns everyone when it joins. |
| Name / look | **TxF** (Jack). Jack chose the code; it is stored only as a hash, never written down. Look: black suit, hazard-yellow plates, amber visor, danger signs, jet pack, shoulder emitter. |
| Passive | **Flight** and **500 HP**. Double-tap Space to take off, and again to land. In the air, Space goes up, Ctrl/C goes down, and WASD moves where you look at **12 m/s (Shift 18)**. Capped by the roof and the map's sky lid. **No fall damage.** The server's `vetMove` must allow its flying (`MOVE.maxSpeed` 20 still holds). |
| V | **Laser beam**: **hold V** to fire a continuous beam down the crosshair. **120 m** range, **300 damage a second** (a 100 HP player dies in about 0.3 s), stopped by walls. A **heat bar** allows **4 s** of firing, then it overheats and takes **6 s** to cool. A bright beam that everyone sees, with a hum. The server resolves the hits every tick. |
| G | **Teleport**, by **aim and press**: press G and a marker shows where the crosshair hits, **up to 200 m** away (a floor, a roof, or in front of a wall face). Press again or left-click to go. A flash shows where you leave and where you land. **2 charges, 8 s each.** The server checks that the spot is free and inside the map, and bumps `p.tp`. |
| X | **Pulse**: every player within **200 m** takes **40 damage** and is **outlined in red through walls for 8 s**, with distance tags, and shows on the minimap. The targets hear a ping and see **DETECTED**. **25 s cooldown.** |
| Weapons | **His own only** (Jack, 2026-11-28): no bought guns, no blade. **1 Minigun**: spin-up, 20 a round at 20/s, overheats after 6s of firing (3s to cool). **2 Missile**: a drum launcher firing a swirling fireball (Jack's reference picture), **200 damage, 75m blast radius** (was 100m; cut to 75%), walls block it, he is immune; **3 charges, 20s each**. **3 INFERNO** (Jack's picture): a fire shotgun, 120 inside 7m to nothing at 20m, sets them burning 8/s for 4s, 300 RPM semi-auto (0.2s between shots), 20 then a 2.5s reload. **F ARC BLADES** (Jack's picture): slash 50 within 3.5m; right-click a lightning burst, 80 within 4m, 8s. All his weapons aim with the red dot. |
| Jumps | none needed (it flies) |

**Notes for building it:**
- The polish rule applies: a detailed model, beam and teleport effects, and
  sounds.
- It is deliberately overpowered (a boss to hunt). The one-per-room cap and
  the feed warning are what keep a match playable.

## 8. KAGE (影) (Jack's design, 2026-11-28; KIT SWAPPED WITH BEACON 2026-12-07 and BUILT: agent id `kage`, beacon.js, his look in drawn.js from Kage.jpg / Kage tripo sheet.jpg. The notes below the table about smoke, invisibility and spikes are now BEACON's plan)

The stealth agent. An original character, like Salvo and TxF. Jack named
the feel of his X after 蛊's X (a lasting effect the victim has to deal
with), not to copy it.

| Part | Kage |
|---|---|
| Name | **KAGE** / 影 ("shadow") |
| Role | Stealth (*suggested*) |
| Passive | **Slide, D-Wolf style.** Press crouch (C) while sprinting to slide about 5 m. You get a small speed boost that fades smoothly, with no hard stop, and you can shoot at once with no delay to raise the gun. The slide runs longer downhill. **Slide-jump**: Space during or at the end of a slide keeps its speed. Cooldown about 1 s. The old slide code (off since it "didn't feel good") is the starting point, retuned: entry speed about sprint plus 25%, not 13 m/s. |
| V | **Grappling hook** from the wrist launcher. **2 charges, 12 s each.** Range about 30 m. **On an enemy**: pulls them a few metres toward Beacon and staggers them; they cannot shoot for about 0.5 s. **On a wall, ceiling or object** (pipes, rails, the crane): **hold V** to hang on the rope and swing like a pendulum, WASD steers a little, Space reels in, up to 4 s; **let go of V** to fly off with your speed. **No aiming while swinging** (hip fire only). |
| G | **Stun bomb**, thrown. 1.5 s fuse, 6 m radius, blocked by walls, **30 damage**. For 2.5 s it dazes anyone caught, Beacon included: half speed, blurred and shaky aim, no sprint, jump or abilities, ears ringing. 1 charge, 25 s. |
| X | **Beacon recall** (Tempest's 紧急回避装置, changed by Jack). **No cooldown.** Press X to plant the beacon where you stand. It stays until you **hold X** to take it back. **Tap X** to teleport back to it, **at least 5 s between teleports**. It stays planted after a teleport, so you can go out and come back again. It **does not save you**: no pull-back when you are killed ("you die you die"). Enemies can shoot it (60 HP), and it breaks if you go more than 40 m away. If it breaks, X plants a new one. |
| Plucking | The spiked player **holds H for 3 s** to pull the spikes out, which ends every effect. While plucking they can **slow-walk but not shoot**; taking damage **does not** reset the 3 s. **Only the spiked player can pluck**; teammates cannot. |
| Jumps | 1 (the slide-jump and the hook are his movement) |
| Backstory | **Japanese, ex-special forces** (a scout and infiltrator) before Harrison Intelligence hired him (Jack, 2026-12-02). Original to Elite Force. |
| Look | Jack's sheets `Kage.jpg` / `Kage 3D.jpg` (`Elite force/Pictures/character design`): all black, red-glow accents: a hood over a helmet with headphones, glowing red goggles, a black face mask, black jacket and cargo trousers edged in red light, chest rig with grenades, knee pads, combat boots, a red-dot carbine with a red-lit rail. (Older draft, replaced:) lean build. A fitted **charcoal-indigo** stealth suit with soft quilted padding at the joints (nothing rattles), a **matte black half-mask** over nose and mouth with a thin **indigo** seam, and a low hood over short black hair tied back. **Cloth wraps** on forearms and shins, split-toe **soft-soled boots** for silent steps. A **spike launcher on the right forearm**: a slim magazine of steel spikes along the arm. **Two smoke canisters** strapped tight on the belt. No dangling gear; every strap is taped down. Accent colour: deep indigo. |
| Voice | *to decide* (suggested: few words, said low) |

**Notes for building it:**
- Passive: other players' footsteps are client audio (`loop.js`,
  `REMOTE_STRIDE`; `hud.js` `bus(at, ref)`, ref 11 for a step). Kage's steps
  play with ref about 3. `noiseMade` (Aseed's hearing) only fires on shots,
  so it is unchanged.
- Invisibility: the server tells the others he is cloaked; their clients
  hide his model beyond 5 m and draw the shimmer inside it. The nameplate
  and minimap dot hide too.
- Spikes: the server rolls the cone and the hits, owns the `spiked` state
  (slow, no ADS, shake, bleed floor at 1 HP) and the 3 s pluck on `KeyH`
  (free today).
- The polish rule applies: a detailed model, the forearm launcher, the
  spikes stuck in a hit player, smoke and shimmer effects, sounds, and a
  `cd-*.png` icon per ability from Jack.

---

## 9. 德穆兰 (young) (Jack, 2026-12-01; BUILT 2026-12-03, agent id `desmoulins`, dm.js)

The young **阿娜伊斯·德穆兰 (Anaïs Desmoulins)**, Haavk's future security
director (the Space City boss, "航天老太") in 2026, three years before the
bombing that scars her. Jack: "just like in the story", so she is taken
from the Delta Force write-ups (fan sources; no official dates):

| Part | 德穆兰 (2026) |
|---|---|
| Who | A **former fighter pilot and astronaut**, now a **senior manager (高层管理人员) at Haavk's Ahsarah branch**. Career-driven, a striking figure, popular at the local branch. |
| Family | Her daughter **卡米** is about **4** in 2026 (7 at the 2029 bombing). |
| Body | Whole and unscarred: no lost eye, her voice intact, **no 脑机 implant yet** (that comes after 2029). |
| Later (Delta Force) | 2029: the Ahsarah Guard bombs Space City's opening; she is badly hurt shielding 巴希尔·瓦拉比 (loses an eye and her voice); Jacob (雅各布) saves her daughter and promises to restore her, so she becomes his loyal supporter. She takes the experimental Relink 脑机, becomes Haavk's (global) security director, and in Season 8 leads the alliance against Hudson. Her later 副官: 阿拉米斯 and 阿托斯. |
| Passive | **Danger sense, always on** (like Haavk's 脑机 fluid "Superbody"'s spider-sense). When an enemy **within 80 m who can see her** (no wall between) has his crosshair on her, the **screen edge on that side lights up**: in front, the top edge; behind, the bottom; left and right, the sides. Hip aim counts; **aiming down sights makes the colour deeper**. It stays lit while they keep aiming. (Replaces her Delta Force passive, weakness analysis.) |
| V | **威胁显像系统, threat display** (as in Delta Force): **20 s**, **40 s cooldown from activation**. Enemies in her view are highlighted (not through smoke) and shown to her team; the brackets are one size on screen at any range, and once someone is spotted the bracket follows them **through walls and smoke for 5 s** after she loses sight (Jack, 2026-12-03); while it runs her aim is steadier and she moves faster while aiming. **Pressing V again while it is on steps a zoom: 2x, then 4x, then off** (Jack). |
| G | **寻敌爆破车, seeker bomb car** (as in Delta Force): held on G, thrown on a click; it drives itself to the nearest enemy, locks on and blows up **0.4 s** later (Jack, 2026-12-05; was 1 s) for **35** (Jack, 2026-12-03; was 40). Drawn and hit at 60% size, about 0.36 m across (Jack, 2026-12-05: smaller). Low HP, can be shot. **2 charges, 60 s each.** |
| X | **Strike call** (Jack's, replacing her combat vehicle). **Step 1:** she points up and pulses: **everyone within 80 m** is outlined through walls for **8 s** (no damage; like TxF's pulse but smaller). **Step 2:** while they are shown, she points at a detected person and presses **X** to send a missile at them; she holds **2**, so two targets or both on one. Each missile drops from the sky and **homes** on its target, about **1.5 s** to arrive, **60** in a **3 m** blast (cover overhead can block it); both on one person is 120. **60 s cooldown** after the second missile, or when the 8 s runs out. |
| Delta Force reference | Her boss kit there: passive 弱点分析 (slows armour repair and healing on who she hits), 威胁显像系统 (20 s, CD 40 s), 寻敌爆破车 (2, CD 60 s or 90 s by source, 40 damage), 脑机遥控战车 (CD 100 s). Her 副官 阿拉米斯 (flares, airburst grenades) and 阿托斯 (smoke grenades, remote bombs). |
| Look | Jack's sheets `德穆兰.jpg` / `德穆兰3D.jpg` / `Gemini_Generated_Image_9nh61p9nh61p9nh6.jpg` (close-up) (`Elite force/Pictures/character design`): short silver-white bob with bangs, violet eyes, a stern look; a blue-grey collared field shirt, dark grey plate carrier with a scuffed steel front plate and twin mag pouches, shoulder pads, arm straps, duty belt, drop-leg holster, fingerless gloves, dark cargo trousers, knee pads, worn combat boots; wet and mud-flecked. |
| Her 工程师 | **Émile Garnier** (section 10), who maintains her 战车. |
| Side | Haavk, not one of our three sides; where she fits in the story is to decide. |

---

## 10. ÉMILE GARNIER (埃米尔·加尼耶), 德穆兰's engineer (Jack, 2026-12-01; BUILT 2026-12-25, agent id `garnier`)

Original to Elite Force. The engineer who keeps 德穆兰's 战车 (combat
vehicle) running: maintaining it is his job (Jack).

| Part | Émile Garnier |
|---|---|
| Who | **Haavk's vehicle engineer.** He built the 战车 prototype and is assigned to 德穆兰 at Haavk's Ahsarah branch. Loyal to the machine more than to Haavk. |
| Basics | **Man, about 35** in 2026 (Jack, 2026-12-02; was 25). **French**, from Haavk's European side; came out to Ahsarah with the prototype. |
| Personality | **Quiet genius.** Shy, talks to the machine more than to people, brilliant with his hands; 德穆兰 is the only one he speaks freely to. |
| Later | After the 2029 Space City bombing, **he rebuilds the 战车 so 德穆兰 can drive it with her 脑机**: the 脑机遥控战车 of her Delta Force boss kit is his work. |
| Look | Jack's portrait `ÉMILE GARNIER.jpg` (`Elite force/Pictures/character design`): a lean older man, slicked-back dark greying hair, a hard thin face; a dark grey-blue long work coat over a vest and harness, two glowing blue coil packs on the shoulder straps, armoured gauntlets, a rugged tablet in his hands. (Older placeholder, replaced:) Grey Haavk coveralls with the sleeves tied at the waist, a fitted black undershirt, a tool harness, welding goggles pushed up in messy dark hair, a headset, a tablet strapped to his forearm, oil-stained gloves. |
| Playable | **Yes**, an agent like Aseed (playable though not HALBERD). |
| Passive | **Mechanic:** his machines (the 战车 and anything else he deploys) repair themselves **10 HP a second** while he is within **10 m** of them. |
| V | **Flare** (like 德穆兰's 副官 阿拉米斯's 照明弹): fired where he aims, it hangs **12 m** up for **15 s** and scans **every 3 s**: enemies within **25 m** under it are marked through walls for **2 s**. Enemies can shoot it down. **2 charges, 45 s each.** |
| G | **EMP mine:** placed; when an enemy comes near it goes off, dealing **30 damage** (Jack), **shutting off their abilities for 5 s**, and **disabling robots and devices within 6 m**. **2 charges, 40 s each.** |
| X | **The 战车**, his prototype, driven by remote control from a tablet (no 脑机 in 2026). **400 HP**, lasts **30 s**. A **machine-gun turret** (15 a round, 8 a second) and a **grenade launcher** (60 blast, 3 rounds, 1.5 s apart). Drives at **8 m/s**; **ramming deals 30**. While he drives, Émile **stands still and can be shot**. It can be destroyed. **120 s cooldown** after it is gone. |
| Name | 埃米尔·加尼耶 is a draft Chinese name. |
| Not Jack's numbers | Flare: 20 HP, 60 m reach. Mine: 1 HP, 2.6 m reach, armed after 1 s, set off within 3 m, by people only (not robots), two out at once. 战车: 1.5 x 1 m, backs up at 5 m/s, turns 2.2 rad/s, ram counts above 3 m/s, once a second per person; grenade blast 3.5 m. X puts the tablet down and takes it up again. |

## 11. 典狱长 (the Warden of 潮汐监狱) (Jack, 2026-12-02; BUILT 2026-12-25)

Agent id `warden` (warden.js; numbers in robots.js `WARDEN`).

| Part | 典狱长 |
|---|---|
| Passive | **Iron Grip**: **30% less** melee and close-range damage, and **10% less** of all other damage (Jack). Enemies he hits are slowed for 1 s. |
| V | **Shock collar, thrown** like 无名's throw (Jack): it flies at an enemy and the one it hits is **slowed and shocked**: **30 shock damage, 40% slow for 3 s, 20 s cooldown**. It **tracks a little**, and where it **breaks** it **shocks a small radius** (Jack, 2026-12-25). |
| G | **Enhance** (Jack): for **4 s** he raises **all his basic attributes** : **+30%** move speed, damage dealt, damage resistance and fire rate. **30 s cooldown** (Jack). |
| X | **Radiation searchlight** (Jack: vision and damage): a **radiation device he takes out** like a piece of gear (in his hands in place of the gun) and can put away whenever he likes. It throws a **cone 40 m long and 8 m wide** at the end, for **8 s** per use; anyone in it is **revealed through walls** and **burned 15 a second**. **45 s cooldown**, from when the 8 s end or he puts it away. |
| X model (Jack, 2026-12-05) | **The Air Charge projector, restyled** (its model, `drawAirCharge` in aircharge.js, was drawn from Jack's reference picture and is set aside for this; Blast's G keeps no device). Agreed changes: the bell's **mouth stays open**, a glowing core inside in place of the air swirl, and the cone comes out of it; **all glow amber** (prison searchlight): the core, the light between the compressor's ribs, the gauges, the screen; the olive tank becomes a **radiation cell**: heavy lead-grey canister, yellow-and-black hazard bands, a trefoil, a small amber window on the glow inside, and the braided hose becomes a **thick power cable**; the body **dark gunmetal grey with worn orange-yellow edges**, stencilled with a serial. In 2026 he is GTI, so the stencil reads **G.T.I.**, not 潮汐监狱 (a Tide Prison version only if a later-era skin is made). |
| Who | **格赫罗斯 (Ghroth; also written 赫格罗斯)**, as in the Delta Force background. **Side: G.T.I.** in 2026 (Jack); later the whistleblower Haavk takes in as warden of 潮汐监狱. |
| In 2026, at GTI (Jack, 2026-12-05: describe him as he was in GTI) | A GTI operator, still inside the organisation: before he blows the whistle on what is going on inside it, before he is hunted for it, and before Haavk shelters him and gives him 潮汐监狱. Delta Force's sources agree he is GTI's whistleblower who later ran the prison with an elite guard loyal to him personally, built on his own charisma and a strict order of his own; they **disagree** on the rest (one: he exposed internal wrongdoing and dealt with a superior who broke the rules; another: teammates sold him out on an operation; an unofficial page: a special-squad leader chasing his superior's weapons smuggling), so none of that is set here. In-game he is a hard man who already doubts what he is told to serve, which is what his kit says: he soaks punishment (Iron Grip), pins people (the collar) and lights them up wherever they hide (the searchlight). His boss fight there carries an ASH rifle (unofficial listing). |
| Look | Jack's pictures `warden.jpg` (turnaround) / `warden 3D.jpg` (full figure, in a dark prison corridor under amber cage lamps) (`Elite force/Pictures/character design`, 2026-12-05). They replace the look Elite Force had described before them. Built 2026-12-25. |
| Look in 2026 (from Jack's pictures) | a lean, middle-aged man, dark hair greying and slicked back with a side part, long sideburns, light stubble, a lined and stern face (the 'iron face' his prisoners will later name him for). No helmet. A black tactical uniform with a high stand collar; a black plate carrier with a G.T.I. / WARDEN chest patch, three magazine pouches, a radio with a shoulder mic and a small pack on the back; G.T.I. WARDEN patches on both upper arms. Steel forearm guards and elbow guards, dark red leather gloves. A duty belt with a steel cuff ring at the front left and a black baton on the left hip; a pistol in a drop-leg holster on the right thigh; knee pads and black boots. Colours: black, steel, dark red. The X searchlight is described in the X model row. |
| Jack's answer (2026-12-25) | The searchlight **shows** enemies through walls, but only **burns** those the light really reaches: cover saves you from the burn. |
| Not Jack's numbers | "Close" = within **6 m**; his hits slow by **20%**; the collar flies at 32 m/s for up to 40 m, bending at most 45 degrees a second toward an enemy within 15 degrees of its line and 16 m; its shock is **2.5 m, 15 damage, 40% slow for 1.5 s**. Soldiers and bosses take damage only, never slowed (as with 曼巴). |

## 12. MAMBA (曼巴) (Jack, 2026-12-10; BUILT 2026-12-22)

A black man from Africa. Agent id `mamba` (mamba.js; numbers in robots.js `MAMBA`).

| Part | MAMBA |
|---|---|
| Name | **MAMBA 曼巴** (Jack chose it; after the black mamba). |
| Passive | **Sticky gloves:** in the air, **hold Shift** next to a wall to hang on it for up to **2 s**. Space **jumps off the wall**. |
| V | **Booster boots:** his next jump is **2.5x higher**, in **any direction** (the movement keys; none = straight up. Jack, 2026-12-22: "its just a boost"). **Hanging on a wall**, it launches him **where he looks**. **2 charges, 6 s each** (Jack, 2026-12-22). |
| G | **Giddy smoke:** a canister **thrown** like a grenade; a cloud **5 m** wide that lasts **10 s** and blocks sight. Opponents in it are **giddy**, and stay giddy **2 s** after they leave. It does not affect him. **1 charge, 20 s** (Jack, 2026-12-22; was 2). |
| X | **Sting gun** (sniper-like), **6 darts: 3 heal, 3 poison**. **X** takes it out, **X again** swaps heal / poison. **Left click** shoots, **right click** aims (scope), **F** injects himself with the loaded dart. Each dart comes back **20 s** after it is used; the heal set and the poison set are counted on their own. |
| Heal dart | Teammates or himself: **+30 at once**, then **+5 a second for 4 s**. |
| Poison dart, opponent | **10 a second for 8 s** (80 in all), and for those 8 s **slowed, giddy and screen shake**. A **head hit** also **blinds for 10 s**. |
| Poison dart, himself | **15 every 2 s for 8 s** (60 in all). For those 8 s he is stronger (Jack, 2026-12-22): **runs faster, jumps higher and further, aims faster**. Not Jack's numbers: speed x1.3, jump height x1.4, sights up twice as fast. |
| Poisoned (anyone, himself too) | Takes **20% more damage** while the poison runs (Jack, 2026-12-22): hits, blasts and burns; not the poison itself or falls, and not soldiers or bosses. |
| Giddy | The view **sways and rolls**, the **aim drifts** on its own, the **screen edges blur**. Controls work normally. |
| Blind | The screen goes **nearly black with a heavy blur** for about the first 3 s, then **slowly clears** over the rest of the 10 s. |
| Look | From Jack's reference photo (2026-12-11, black and white, so colours not set): a young, very lean, muscular black man, **shirtless**. A **durag** on his head; a **grey knit scarf over nose and mouth** (only the eyes show). **Layered steel chains** round the neck, the longest ending in a big **carabiner** pendant. Fingerless **tactical gloves** with knuckle guards and wrist straps. A dark web belt; on his right hip **two smoke canisters** on a strap (his G), on his left hip a **pistol in a drop holster**. Loose, worn **cargo trousers** with big thigh pockets, bunched over high **black lace-up combat boots** with light laces. Picture: `Elite force/Pictures/character design/mamba/mamba.webp`. |
| Jack's answers (2026-12-22) | With LOOK WITH: ARROW KEYS he injects with **B**. Mission soldiers and bosses take the **poison damage only** (no slow, giddy or blind). His own boosted jump does **no fall damage**; landing lower than he took off counts only the extra drop. |
| Not Jack's numbers | Poisoned speed x0.6, canister fuse 1.3 s, 0.9 s between darts, dart range 200 m, skin and cloth colours (the picture is black and white). |

## Looks (Jack's sheets, `Crinsome x/Pictures/character design`) - built 2026-11-27

**Planned agents' pictures (Jack, 2026-12-02: every planned agent has one;
build each model from these).** All in `Elite force/Pictures/character design`;
each section's Look row describes them:
- **BEACON (信标)**: `信标.jpg`, `信标 模型.jpg`
- **SINEVA** (young 教官 / 深蓝): `shen lan.jpg`, `shen lan 3D.jpg`
- **KAGE (影)**: `Kage.jpg`, `Kage 3D.jpg`
- **德穆兰** (young): `德穆兰.jpg`, `德穆兰3D.jpg`, and the close-up
  `Gemini_Generated_Image_9nh61p9nh61p9nh6.jpg`
- **ÉMILE GARNIER**: `ÉMILE GARNIER.jpg`
- **典狱长 (the Warden, 格赫罗斯)**: `warden.jpg`, `warden 3D.jpg`

- **Aseed**: grey hood, crimson mask, plaid poncho over maroon
  sleeves, tattered crimson-and-grey cape, bandolier, crimson spined
  vambraces and greaves, olive camo trousers.
- **Blast**: black helmet with a four-lens night-vision unit (red lenses),
  olive scarf and ear cups, dark camo, black plate carrier with two red
  grenades, big black pack.
- **Silvars**: grey hair, no helmet, charcoal hooded jacket (hood down),
  brown vest with radios and green screens, wrist screens, knee pads, brown
  pack with antennas and cable. (The sheet has a hawk on his pack; not built.)
- **Ahsarah boss — Raven's uncle (渡鸦的叔叔)** (`Ashara boss.jpg`): skull-faced
  metal mask, scarf, dark camo, tattered cloak, bandolier. Prince Itake
  (Raven / 渡鸦)'s royal uncle who later frames him and throws him into Tide
  Prison; to be introduced later in the story ("Ashara" on the file name
  meant Ahsarah, not a character name).

Built numbers used where Jack had not set one: dog leash 15m, bite and
pounce 25, dog gun every 0.5s to 20m, sensor radius 8m, one sensor at a
time, Aseed's trap sense 40m.

**Changes 2026-11-27 (Jack):** V now puts the sensor in your hand like the
grenade and left-click places it; it holds **two charges** (30s each) and two
can be out at once. The drone and dog stay **around** Silvars instead of
always behind him.

**Linked Sight (Jack, 2026-11-27):** only his robots light someone up (not his
own eyes): see-through outline and health bar for 2s, then a **20s cooldown**.

**Dog (Jack, 2026-11-27):** **120 HP**; lasts **120 seconds**, then disappears; the 70s
cooldown starts after that (or after it is destroyed, if sooner).

**Orders (Jack, 2026-11-27):** press X (dog) or G (drone) again while it is out
to send it to **guard** the spot you aim at, up to **20m** away. It stays
there and fights anyone who comes near; aim at your feet to call it back, and
it comes back by itself if you go more than 20m from the spot. Both abilities
stay "on" while the robot is out; the cooldown (dog 70s, drone 40s) starts
when it is gone.

**Drone (Jack, 2026-11-27):** lasts **20 seconds**, then disappears; the 40s cooldown starts after.

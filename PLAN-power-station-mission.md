# Plan: the Power Station mission, TxF as the final boss (Jack, 2026-12-02)

Decided with Jack one question at a time. **Building in stages** (Jack,
2026-12-03, mode first): 1 the mode and teams of two - **BUILT 2026-12-03**
(CLAUDE.md "Mission mode, stage 1"); 2 the data run - **BUILT 2026-12-03** (CLAUDE.md "Mission mode, stage 2"); 3 Connect/allies - **BUILT 2026-12-03**;
4 the lockdown and TxF - **BUILT 2026-12-03** with the new run rules below (CLAUDE.md "Mission mode: the run, the lockdown and TxF"); 5 the Haavk soldiers - **BUILT 2026-12-03** (CLAUDE.md "Mission mode, stages 3 and 5").

## The story

Harrison Intelligence is investigating a **bio-weapon** Haavk is making. The
bio-weapon work itself is in **the factory beside the Power Station** (the
"other works" in the background scenery); that factory is a later mission and
is **not planned yet**. Haavk controls the Power Station, and the data on it
is the way in. **Haavk's experiments are to create a super weapon, and TxF
IS that super weapon** (Jack, 2026-12-02): what the bio-weapon work made.

## Mission mode (new mode)

- Players enter in **teams of two**. Several teams share the map.
- Teams that have not connected are **rivals** and can kill each other.
- Two teams can **become allies**: get close to each other, open the map, and
  press a **Connect** button.
- **What the other teams want (Jack: both):** connect with the mission team
  and escort it, sharing the win when it completes; or hunt the mission team
  and take its dropped data to take the mission over.

## The Haavk soldiers (new enemy, Mission mode only)

Jack: his bots are for the practice range only; **the range bots are not
touched**. The soldiers are a separate, new kind.
- **Roaming squads**: **4 squads of 4** patrol the whole site.
- **Mixed squad**: two **riflemen** (100 HP), a **gunner** (150 HP, heavier
  gun), a **medic**.
- **No respawn**: once dead, gone. Cleared ground stays clear.

## The mission, step by step

1. **Take the mission** in the **control room inside the turbine hall**.
   Only the team that takes it first can collect its data.
2. **Collect data at five places** (any order):

   | Place | Exactly | How |
   |---|---|---|
   | Boiler house | the **top gallery, 21 m**, between the boilers | quick grab (press H) |
   | The office | a **server room on the ground floor** by the lobby (new room) | **timed download** |
   | Cooling tower | the top of the **west** tower | **timed download** |
   | Turbine hall | the **hall office, level two** (glass office at 6.4 m) | quick grab (press H) |
   | Switchyard | in one of the **grey control kiosks** | quick grab (press H) |

   - A **timed download takes 30 s** and you **must hold H** the whole time;
     let go and it pauses (it keeps what it has).
   - Allies (connected teams) can **escort only**: they fight beside the
     mission team but cannot collect.
   - If **both** members of the mission team die, **the data they carry
     drops** where they died; another team can pick it up and take over.
3. **Return to the control room** with all five and **copy the data** there.
4. Copying **releases TxF**: the **centre generator's top opens and he rises
   out of it**. The **whole turbine hall locks down** until he is defeated:
   **steel shutters slam over every door, the lights turn red, a siren**.
   **Nobody gets in or out** while it is locked; outside, the match carries
   on. **TxF fights everyone inside the hall.**
5. TxF, beaten, **drops the factory access key** (a Haavk keycard to the
   bio-weapon factory next door). **Only the mission team can pick it up**,
   and picking it up **completes the mission**. The hall reopens.

## The lockdown shutters (Jack, 2026-12-03)

The turbine hall has **4 entrances**: two in the west wall (z -20..-14 and
14..20, 6 m), one north (x 46..54, 8 m), one south (x 20..28, 8 m). The east
wall has none. Each gets a blast shutter:
- **Open**: the raised steel blast door **hangs visibly above each doorway**.
- **Closing**: when TxF is released they **slam down instantly** (under a
  second), with the red lights and siren. Anyone **standing in a doorway when
  it slams is crushed** (killed).
- **Unbreakable**: bullets, blasts and abilities all stop on them; nothing
  gets through until TxF dies.
- **The roof is sealed too**: the rooflights get steel covers, so nobody
  drops in from the roof.
- **Opening**: when TxF is beaten the alarm stops, the lights go back to
  normal and the shutters **grind back up over 4 s**.

## TxF the boss

- **HP** is set by the players inside when the hall locks:
  **+100 per player**, **500** for one, **cap 1000** (6+).
- **Flight** and his **abilities** (V laser, G teleport, X pulse that reveals
  everyone), as the playable TxF.
- **Weapons by his HP:**
  - full to 2/3: **ARC BLADES**
  - 2/3 to 1/3: **minigun**
  - last third: **missile launcher** if **3 or more** players are inside,
    otherwise **INFERNO**
- **The missile keeps its 75 m blast, but cover blocks it**: anyone behind
  an obstacle (out of the blast's line) survives. Before each one he
  **charges for 3 s**: the launcher **glows**, an **alarm** sounds, and an
  **on-screen warning** shows.

## Still open

- Building notes: Mission mode needs its own lobby option, team-of-two
  matchmaking, the Connect button on the map, shared-win rules for allies,
  the soldiers' AI and models (polished, per Jack's rule), the server room in
  the office, the shutters, and the generator's opening top.

## Mission mode rules changed (Jack, 2026-12-03, after stage 2)

- **3 teams max, each 1 or 2 players.** A run can start with ONE player; no
  waiting for opponents.
- **One 15-minute run per match, scored** (no rounds). At 15:00 **TxF wakes
  and kills everyone still inside**.
- **The goal is to extract.** Two ways out:
  - **The city gate (east gate)**: needs the **keycard** (TxF's drop). Out
    with keycard + all five data = **the win / top score**; keycard alone =
    out, lower score.
  - **The tunnel behind a cooling tower**: no keycard needed, **one team
    only**, then it closes.
- **Spawns**: the east gate, the south gate, and behind the cooling tower
  (one team each).
- Replaces stage 1's "8 a room, teams of two, two teams to start, last team
  standing wins the round" and stage 2's "the copy wins the round".
- **Built 2026-12-03** together with stage 4. My choices, to confirm with
  Jack: the tunnel behind the WEST tower and the spawn behind the EAST one;
  scores (tunnel 100, gate 200, keycard 100, data 40 each); the copy 10s;
  TxF without his laser and with softer blades / minigun / inferno; 绿洲镇
  at 15:00 just runs out of time (no TxF there).

## Stages 3 and 5 built (2026-12-03)

- **Connect**: open the map (M) within 8 m of another team's player and
  press H; when they do the same within 20 s, the teams are allied for the
  run. Allies: no damage between them, on each other's map, the keycard's
  city gate opens for both, and an ally that also gets out shares a win
  (+150).
- **Haavk soldiers**: 4 squads of 4 (2 riflemen 100 HP, gunner 150, medic),
  one per quarter of the site, no respawn. They patrol, see in a cone (all
  round once alert), hear gunfire, chase and search, fire in bursts; the
  medic heals.
- My choices, to confirm with Jack: the Connect key and range; the ally
  bonus; soldier damage (rifle 7, gunner 6, medic 9 a round, with real
  spread: a squad did 60-86 damage in 3 s to a player standing in the open
  at 14 m); soldiers stay on the ground floor; killing one scores nothing.

## Choices confirmed and changed (Jack, 2026-12-03, after stages 3 and 5)

Confirmed as built: the tunnel behind the WEST tower and the third spawn
behind the EAST one; scores (tunnel 100, gate 200, keycard 100, data 40,
ally win 150); the copy 10 s; the hall boss without the laser and softer;
Connect (M then H, 8 m); soldier damage; soldiers on the ground floor only;
killing a soldier gives nothing.

**To build (not done yet):**
1. **The exit tunnel opens only for the last 5 minutes** (at 5:00 left on
   the run clock). Before that its gate is down. Then it is as now: the
   first team through gets it, and it shuts after that one use.
2. **TxF in his prime after 15:00**, replacing the instant kill:
   - At 15:00 he comes out at FULL power: the playable TxF's damage, the V
     laser back, 2000 HP.
   - He hunts the WHOLE SITE (flies after anyone still inside the fence),
     not just the hall.
   - He comes back even if he was beaten in the hall earlier.
   - The run goes on until everyone is dead or out (no hard end).
   - My reading, to check when building: if the hall fight is still going
     at 15:00 the shutters go up and that TxF becomes the prime one.
     Beating the prime TxF drops nothing new; the run still ends when
     nobody is left inside.
3. **绿洲镇 at 15:00**: Jack will decide later. Leave it as is.

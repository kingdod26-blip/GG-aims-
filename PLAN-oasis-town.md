# Plan: Oasis Town (绿洲镇), the Hamke map (Jack, 2026-11-28)

Elite Force's second map, alongside the Power Station (`works`). This file
is the plan only; nothing has been built yet.

## Story

- Oasis Town in Ahsarah's eastern desert, in **2026**, our story's year.
  Hamke is a young warlord, and his lab under the town is new and running.
- In Delta Force (Season 12, 2035) this is where Hamke's secret lab is
  exposed by the 亚尼 brothers: scrap brain-machines refurbished and sold to
  the poor, and 静息片, which is really a narcotic. G.T.I. destroys it, and
  Hamke escapes. In our 2026 that lab has only just started.
- It ties to our story: in Delta Force's timeline Hamke massacres the
  village of Aseed's family in 2029.

## Size and look

- **300 m across** (half-extent 150). The Power Station is 240 m. The hard
  limit is about 640 m: positions travel as 16-bit centimetres.
- **Late afternoon**: a low warm sun, long shadows down the alleys,
  sand-gold walls against a hazy blue sky.

## Above ground (all four, Jack)

1. **The oasis and palm grove**: the pool at the heart of the town, a ring
   of date palms, an irrigation channel, a pump house.
2. **The old town and souk**: mud-brick houses with flat roofs you can walk
   on, narrow alleys, a covered market with stalls, and a minaret or water
   tower as the landmark.
3. **Hamke's clinic**: the front where the "repaired" brain-machines and
   静息片 are sold. Its back stair is **the one way down** to the lab.
4. **The edges**: the road in with Hamke's militia checkpoint, a truck
   depot / garage, and dunes and ruined walls round the rim.

## The lab

- **Jack already has the underground laboratory** and will provide it.
  Build the town around it; do not design a new lab.
- Engine note: the floor cannot go below y = 0, so "underground" means the
  town is raised over the lab (raised boxes, `y:`), or the lab is built to
  sit at ground level under it. Fit this to Jack's lab when it arrives.

## The mission and the objective (Jack's choices)

- **The lab door behind the clinic is shut until the mission is done:
  power the door.** Three **fuse boxes** round the town, shown on the map.
  All three are IN the town (Jack, 2026-11-28): one in the old town's
  houses on the mound, one in the souk, one in the lower town.
  Hold **H for 5 s** at each to switch it on (H is the use key: Jack, 2026-11-28).
- **Contested**: anyone can switch a fuse back **off (3 s)** until all
  three are on. When all three are on, the door opens for everyone for the
  rest of the round.
- **The objective in the lab is intel: Hamke's drive.** Pick it up in the
  lab and carry it out to the road. **Reaching the road with it wins the
  round outright.** The carrier is shown to everyone and moves a little
  slower. If the carrier dies, the drive drops where they fell.
- Everything (fuses, door, drive) **resets each round**.
- The server owns all of it: fuse states, the door, who holds the drive,
  and the win. It goes on the wire like the potions (a mask in the snapshot
  header or a small event), not per tick.

## Progress

- **Stage 1 built (2026-11-29):** the whole map as geometry (`scratchpad/oasis.js`),
  registered as `oasis` beside `works`, with the desert look (`public/desert.js`).
  Not yet seen in a browser.
- **Stage 2 built (2026-11-30):** the mission, as below. Was: the mission - the H use key, the three fuse boxes
  (hold 5s on, 3s off, contested), the vault door opening on three, the
  drive (carry, drop on death, carrier shown, a little slower), the win zone
  on the east road, reset each round, all server-owned. Also decide: the
  qanat and the flue are open both ways now - one-way exits, or fine?
- **Stage 3:** polish - the lab furniture drawn properly (it is coloured
  boxes now), signs and posters for 静息片, the souk's stall goods, the
  clinic's front, reeds and dates, the far town, the map card picture.
  **Done 2026-12-03:** 静息片 posters, stall goods, the clinic's front, shop
  boards, reeds; plus the map review fixes (real houses with rooms and
  ladders, roof links, furnished rooms, cover on the open sand, real
  checkpoint buildings, fuses and the lab door on both maps, the grid fitted
  to the town). **Done 2026-12-04:** the stairs redrawn (Jack: they all
  looked wrong), the lab furniture, dates on the palms, the far town. The
  map card picture was already Jack's own (2026-11-30). Stage 3 is done.
- **Mission planning** (Jack, 2026-12-03): all three lab exits came up on
  the west side and the extract was far east over open sand (a 156-206m,
  22-29s run for a marked, slower carrier). **Decided: the extract is a
  drain under the qanat.** Jack: "remake the tunnel to link to underground
  drain, jump in the hole to the drain to extract".
  - The qanat is remade so it meets an old storm drain. At the join there is
    an open drain hole in the tunnel floor; carrying the drive into it wins
    the round outright.
  - The hole is a collider (like `water`): nobody can walk over it. Touching
    it with the drive is the jump. Anyone else just stops at the edge.
  - The carry stays underground: vault -> across level 2 -> the store -> into
    the qanat -> the hole, about 90-100m (~14s at the carrier's 7 m/s).
  - The qanat still runs on to the well in the grove, so it stays a way in
    and out for players.
  - The east road EXTRACT (win zone x 124..142, z 3.5..14.5, old frame) and
    its paint go; the checkpoint stays as scenery and cover.
  - Map marks: the drain hole as the EXTRACT on both plans.
  - **Built 2026-12-03** (CLAUDE.md "绿洲镇 extract").
- **Modes (Jack, 2026-12-03): duel mode has NONE of this.** The fuses, the
  lab door, the vault, the drive and the drain extract belong to a separate
  MISSION mode. Duel mode on 绿洲镇 is the plain round-based duel. Built
  2026-12-03 with Mission mode stage 1: a duel room has no mission.

## Building it (when Jack says go)

- A new map id (e.g. `oasis`) in `maps.js`, added to `MAP_IDS` so the MAP
  card cycles again. The generator would follow `scratchpad/works.js`.
- Lit look: a desert sky, a sun low in the west, sand and mud-brick
  materials, palms (round trunks drawn as their own collision, like the
  drums), stalls and awnings (out of reach, or real boxes: the rule "if it
  looks like a floor, it is one").
- Interaction: a new **use key, H** (Jack), held for the fuse boxes and
  pressed to pick up the drive. E stays lean-right and F the blade.
- The polish rule applies: detailed fuse boxes, door, drive, clinic.
- Check after building: the drawn-vs-collision probe, pairwise overlaps,
  spawns, and a real match with the mission played through.

## Still open

- ~~Jack's lab~~: received 2026-11-28, https://claude.ai/artifact/E6hPmW7McSg19dLg6L16xd
  ("Helix-9 Blacksite"). One level, 68 x 46 m on a 2 m grid (34 x 23
  cells), 3.4 m ceilings, ten rooms off corridors: loading bay (west,
  freight door + cargo lift), security checkpoint, decon airlock, core
  atrium (hub, specimen column), synthesis lab, cold storage, specimen
  containment (10 cells), server core, control room, waste incinerator
  (flue shaft). Written in three r165 modules, so it is rebuilt as map
  boxes, not ported. Its guards/drones/boss are NOT coming over (no bots).
  **Jack: improvise and improve on it** (2026-11-28). Agreed by Jack:
  - Tie it to Hamke's story: the synthesis lab makes 静息片 and cold
    storage holds its stock; add a refurb workshop where scrap
    brain-machines are rebuilt; containment becomes the test ward.
  - Route: the clinic's back stair comes down into the loading bay, the
    one way in. The incinerator flue becomes a ladder up into the souk, a
    second way OUT, so the drive carrier has a choice.
  - Height: make the core atrium double height with a gallery round it
    (fights over the drive need angles); keep 3.4 m elsewhere.
  - Cover and sightlines in every room, no corridor sightline over ~20 m.
  - Hamke's drive: in the vault on level 2 (below).

## Story fit: a brain-machine (脑机) experiment site (Jack, 2026-11-29)

Jack finished the map (`Elite force/story/oasis Town and Lab.html`) and
wants the whole lab to be a place for 脑机 experiments. In 2026 the 脑机 is
only an early prototype (Ash Line stole it in 2025; Haavk's money comes
in 2029), so the lab is Hamke trying to COPY it from what he got hold of,
and testing on people. **Source (Jack, 2026-11-29): from the Ash Line** -
Hamke's piece is a copy taken from the prototype the Ash Line stole in
2025 (the one Captain Rafiq hides at the power station). Settled 2026-12-02:
the prototype went missing after the raid, copies were sold on the black
market, and Hamke BOUGHT his there. Agreed layout:
- Atrium column: the real piece, Hamke's copy of the prototype, on a
  reverse-engineering rig.
- Clinic upstairs: free "treatment" for the poor; chosen patients go
  down as test subjects. The headsets it sells are failed copies.
- 静息片: the sedative that keeps subjects calm, and sold to pay for it.
- Test ward: implant trials; N-4 escaped.
- New surgery theatre (where the decon airlock/scrub is): operating
  table, head frame, drill rig, microscope.
- Refurb workshop -> fabrication: building copies from the data, bins of
  failed units.
- Server core: neural recordings of every subject.
- Incinerator: medical waste (implied, not shown).
- The drive: all the experiment data and the subject list. HALBERD's
  target.

## Level 2: the cistern and the vault (Jack: "a second layer below, you
## think of what to build", 2026-11-28)

Oasis towns sit on old water works: real ones have cisterns and qanats
(hand-dug tunnels that carry groundwater to the surface). Hamke built his
lab over one, and the level under it is the old town's cistern, which he
uses for what he cannot let even his own chemists see.

- **The cistern hall**: the centrepiece. A columned stone hall about 40 x
  30 m, 6 m high, ankle-deep water (paint and sound, no collision), rows of
  thick columns as cover, a raised walkway along one side. Dim, lit by work
  lamps on cables. The big fight room of the map.
- **Hamke's vault**: off the cistern, behind a steel door. His office,
  ledgers, cash, crates of 静息片 ready to ship, and **the drive**. Moving
  the drive here makes the mission go all the way down and back up.
- **The power plant**: generators and switchboards that run the lab. The
  three fuse boxes in the town feed it; when all three are on, its lights
  come up room by room, which is how the door upstairs gets power. Visual
  only, the server still owns the door.
- **The smuggling store**: where shipments are packed, a pallet line and
  a small rail cart on a track running into the qanat.
- **The qanat**: a narrow, winding hand-cut tunnel (about 1.6 m wide) that
  leads out to an old well in the palm grove. A third way OUT with the
  drive: long and tight, but it comes up far from the clinic.

### Ways between the levels
- The loading bay's cargo lift shaft gets a steel stair wrapped round it
  (no moving lifts in the engine): level 1 down to the smuggling store.
- A rough rock stair from the incinerator down to the power plant.
- Two links, so neither one can be held alone.

### Heights (the floor cannot go below y = 0)
- Level 2 floor at 0 (cistern 6 m, the rest about 4 m).
- Level 1 floor at about 6.5, ceilings 3.4 (atrium double height).
- Town surface over the lab at about 10.5.
- The double-height atrium (6.5 + 6.8 = 13.3) rises above that, so the
  town square over it stands on a raised terrace (about 3 m up) with the
  minaret on it.
- So the old town and the clinic stand on a **tell**, the mound real old
  towns grow on as each one is built on the last. The lower town and the
  oasis sit at y = 0 round it, with ramps, stairs and alleys up the slope.
  The lab is inside the tell. This also gives the map height: the old town
  looks down on the oasis.
- Fall damage starts at 5 m, so the tell's edges need stairs and ramps,
  not just drops.

### Ways out with the drive
1. Up the clinic stair (shortest, most defended).
2. Up the incinerator flue into the souk.
3. Out through the qanat to the palm grove well (longest).
- **Decided (Jack, 2026-12-04): 哈姆克's militia** guard 绿洲镇 in mission
  mode, the way the Haavk soldiers guard the power station (a new kind of
  enemy Jack asked for, not the bots). No 哈姆克 boss. Jack's answers:
  - in the town AND the lab;
  - the same as the Haavk soldiers: 16 in 4 squads of 4, same health,
    damage and reaction;
  - **the look: Jack will send a picture** to Pictures/character design;
    build them from it. Not started until it arrives.

# Elite Force (精锐队) — project context

**The game is called Elite Force, 精锐队 in Chinese** (Jack, 2026-11-28; it
was Crimson X). The name and the emblem (`icon.png`, `icon-180.png`,
`favicon.ico`, `assets/brand-emblem-square.png`, link preview
`assets/og-elite-force.jpg`, all cut from Jack's red triangle-in-a-ring
emblem) must be the same everywhere: tab title, browser tab icon, settings
crumb (`brand.full`), link preview. The emblem is NOT drawn inside the game
(Jack, 2026-11-28): the menu logo is text only (`brand.a/b` in i18n.js). The
live link is eliteforce.onrender.com, served by NEW Render services
`eliteforce` + `eliteforce-server` (Render cannot rename an address, and
elite-force.onrender.com belongs to someone else); config.js sends any visit
to the old crimson-x / crimson-x-play addresses to the new link until Jack
deletes that pair in the dashboard; internal ids like `cx.agent` keep their old prefix on purpose,
so nobody's saved settings are lost. The folder is now `Elite force/GG aims`.

Browser FPS built with Three.js. No game engine: the browser is the runtime,
Three.js does rendering, and physics/collision/netcode are hand-written.

**Owner:** Jack. Address him as Jack.

## Layout

```
GG aims/
├── fps-game.html      # standalone single-player range (older, less featured)
├── mp/                # THE MAIN GAME — work here
│   ├── server.js      # Node + Socket.IO authoritative server
│   └── public/
│       ├── index.html # markup only (~190 lines)
│       ├── style.css  # all the styling
│       ├── config.js  # 0. WHERE THE SERVER IS (runs before core.js)
│       ├── i18n.js    # 0. EN / 简体中文 strings and t() (also before core.js)
│       ├── core.js    # 1. scene, camera, lights, post, graphics settings
│       ├── maps.js    # 2. THE ARENAS AS DATA — the server requires this too
│       ├── lighting.js#    THE LIT ARENA — baked light, the floor's mirror (unnumbered, see below)
│       ├── desert.js  #    THE DESERT LOOK for 绿洲镇: sky, sun, sand, mud brick, palms, water (unnumbered; right after lighting.js)
│       ├── world.js   # 3. materials, arena geometry, floor/walls/ceiling, signage
│       ├── models.js  # 4. box humanoid, weapon models, Spartan, podium
│       ├── weapons.js # 5. player state, movement speeds, abilities, roster, viewmodels
│       ├── session.js # 6. game state, menus, pause, networking, local bots
│       ├── input.js   # 7. keyboard/mouse, shooting
│       ├── robots.js  #    SILVARS' ROBOTS: rules for sensor/drone/dog (unnumbered; the server requires it too)
│       ├── effects.js # 8. fire pools, smoke, marks, arrows, grenades, burn FX
│       ├── silvars.js #    Silvars on the client: abilities, robot models, Linked Sight (unnumbered)
│       ├── salvo.js   #    Salvo on the client: barrage aim, missile flight and camera, incendiary look (unnumbered)
│       ├── aircharge.js #  Blast's G, the Air Charge: flight, burst, launch, the throw's slide (unnumbered; after camehra.js)
│       ├── hud.js     # 9. HUD, kill feed, audio, armory, compass
│       ├── pages.js   #    the WEAPONS and AGENTS pages off the lobby's top bar (unnumbered; after hud.js)
│       ├── loop.js    # 10. movement, collision, main loop
│       └── assets/    # models + textures
└── extras/            # parked features (see slide-ability.md)
```

Almost all work happens in the numbered client files above and **`mp/server.js`**.

Those ten are **classic scripts sharing one global scope**, not modules.
`maps.js` is the exception that proves the rule: it is pure data with no
THREE and no `document`, because **the Node server requires that same file**.
Keep it that way or the server stops booting. `i18n.js` sits outside the
numbering with config.js for the opposite reason: it depends on nothing and
everything after it wants `t()` at load time. `lighting.js` is unnumbered
too, so the ten keep their numbers: it loads between maps.js and world.js,
runs nothing at load but definitions, and is called from `buildArena`.
**The order `index.html` lists them in is the contract** — each runs after
the one before it, and anything referenced at load time must already have
run. Function declarations hoist and move freely; a top-level `const` does
not. Don't reorder the `<script>` tags, and when adding a file, put it where
its dependencies are already satisfied. Each file's header says where it sits
in the chain.

## Running it

```bash
cd mp
npm install        # first time only
npm start          # http://localhost:8200
```

The project lives at `C:\Self\Self projects\Game project\GG aims` (it moved from
`Self game project`; probe scripts that hardcode the old path need `mpclient.js`
repointed). Kill a stuck server with `taskkill //F //IM node.exe`. The server can take
~5s to bind; the first `curl` often returns 000 — retry before assuming failure.

## Deployment

- GitHub: https://github.com/kingdod26-blip/GG-aims- (private)
- Live: https://eliteforce.onrender.com (server: eliteforce-server.onrender.com; old crimson-x addresses redirect there)
- `render.yaml` is a Render blueprint; **`git push` auto-deploys**.
- Free tier sleeps after ~15 min idle (first load ~30-60s).
- **The client can be hosted apart from the server, and should be.** It used
  to be inseparable: `index.html` pulled `/socket.io/socket.io.js` out of the
  Node process and `io()` connected same-origin, so a sleeping server was not
  a slow game, it was a BLANK WHITE PAGE — nothing to render, because the
  thing serving the page is the thing asleep. On a host that idles after 15
  minutes nearly every new visitor got that, and a blank tab for 30-60s with
  no spinner reads as a dead link.
  `public/config.js` now owns the server address. `MP_SERVER` is `''`
  (same-origin) on localhost and when the page's HOST equals `SERVER_URL`'s
  host, so `npm start` and the Node box serving the client on its own are
  both unchanged; anywhere else it is `SERVER_URL`, the one line to edit.
  **That test matches the host exactly, never the domain.** It was
  `/\.onrender\.com$/`, which held while Render ran only the Node box — but a
  Render STATIC SITE is also `*.onrender.com`, so the client would read its
  own address, decide the server was right there, and open a socket against
  a host that only serves files. The flip side is that `SERVER_URL` must be
  right: rename the service and the live client points at an address that no
  longer answers. `scratchpad/configcases.js` runs the resolver against a
  stubbed `location` for all seven cases, including the two Render ones that
  cannot be reached from a dev machine. Every call goes through `mpUrl()`, socket.io comes from a CDN
  pinned to the server's version, and `?server=` overrides the address on a
  LOCAL page only — on a real one a crafted link could aim a player's client,
  and the reconnect token it sends, at someone else's server.
  **`render.yaml` now declares both**: the `crimson-x` web service (the
  server, `rootDir: mp`) and a `crimson-x-play` static site publishing
  `./mp/public`. One blueprint, both deploy on push. A Render static site
  suits this repo because it is PRIVATE — GitHub Pages wants a paid plan for
  that — and Render is already connected. Cloudflare Pages works too. The menu is
  then up in about a second and target practice — which is entirely
  client-side — is playable while the server wakes behind it.
  The server allows any origin by default (`ALLOW_ORIGINS`, comma-separated,
  narrows it). There is nothing an origin check protects here: no cookies, no
  browser-held session, and `auth.tok` is sent explicitly by the client
  rather than attached by the browser.
  `refreshRooms` knocks on `/rooms` at page LOAD rather than on click, and
  shares the in-flight request, so pressing REFRESH does not queue a second
  60s wait behind the first. While it is waking the lobby says so with a
  running count instead of "No rooms yet", which during a cold start
  describes a game nobody plays rather than a wait that ends.
- **The service name in `render.yaml` is what the URL is built from, and
  changing it here does not rename the service Render is already running** —
  Render matches blueprint entries by name, so a new name reads as a new
  service and the old one keeps serving the old URL. Rename it in the Render
  dashboard (service > Settings > Name) and keep `render.yaml` in step; the
  old address stops resolving the moment it changes.

## Architecture

- **A shot names its gun; the server supplies every number.** The fire
  handler used to read `d.dmg` and `d.range` straight off the packet, so
  three lines in a browser console bought a 99999-damage rifle with 400m of
  reach. The client now sends only `w`, the shop slot, and must actually own
  it (`p.guns`, which the buy handler owns). Damage, range, fire rate and
  pellet count all come from `GUNS` in `server.js`, **which must stay in step
  with `WEAPONS` in `public/weapons.js`**.
  Shots are also rate-limited server-side, which they never were: a trigger
  pull may send up to `pellets` packets (the shotgun sends one per pellet)
  and the next pull waits `fireRate * RATE_SLACK` (0.75, for jitter).
  Measured: a spoofed `dmg:99999` deals 26, a gun you do not own deals
  nothing, 20 packets at once land one shot, and three properly spaced
  rounds all land.
  **Test probes must buy a gun before they can shoot** — `arm()` and
  `shoot()` in `scratchpad/mpclient.js`. Probes still sending `dmg` are
  silently ignored, which looks exactly like a broken game.
- **Room creation is capped and throttled.** `/rooms/new` is unauthenticated
  and holds each reserved room for 60s, so a loop against it allocated rooms
  as fast as the network allowed. `MAX_ROOMS` (200) bounds it and
  `NEWROOM.perMinute` (6 per IP) stops one visitor reaching the cap; the
  auto-create path in `roomFor` returns null at the cap and the joiner is
  told the server is full.
- **Movement is still simulated on the client, but no longer believed on
  faith.** The server stored whatever x/y/z arrived, so a modified client
  could teleport, run at any speed, walk through walls or hover. `vetMove`
  now checks every state packet: a **token bucket** (`MOVE.maxSpeed` 20, the
  roll speed, with `MOVE.burst` 2m of unspent credit) so a stalled client can
  catch up while the SUSTAINED rate can never exceed what the game allows — a
  flat per-packet allowance with slack in it permits the slack forever, which
  is the mistake to avoid; a vertical cap and a floor/ceiling clamp; and
  `resolveBody`, which pushes you out of any box your body intersects.
  `resolveBody` is height-aware on purpose: plain `resolve2D` is 2D and would
  shove a player off the crate they are standing on, so it skips boxes under
  your feet exactly as the client does. Over-reach is CLAMPED along its own
  direction rather than rejected, so a laggy player slides instead of
  freezing. `moveAt` resets on every forced move, or the teleport itself
  looks like a speed hack.
  Measured: a 91m teleport moves you 9.8m at 19.2 m/s and never arrives, a
  5m-per-packet speed hack holds at 19.5 m/s, walking into the centre crate
  pushes you out, and a normal 7 m/s run is delivered in full.
  **Probes must walk** — `goTo()` in `mpclient.js`, which owns its intended
  position and steps that forward. Stepping from the server-reported position
  does not work: that updates at 20Hz, so it re-asks for the same spot and
  barely moves. It also strafes when it stops making progress, or it jams
  against a crate forever.
- **Ammunition is the server’s too.** It used to be counted only in the
  browser, so a patched client simply never ran out. `GUNS` now carries
  `magMax`/`reserveMax`/`reloadMs` and the server keeps `p.ammo[slot]`. One
  trigger pull costs one round however many pellets it throws — the shotgun
  sends eight `fire` packets, so the magazine is only decremented on the
  FIRST packet of a volley, reusing the rate limiter’s grouping.
  Reloads are requested by the client and timed by the server (`p.reloadAt`,
  resolved lazily in `settleReload`, so there is nothing to tick); firing is
  refused while one is in flight, and spamming the request cannot shorten
  it. The client keeps its own copy purely so the HUD ticks down instantly,
  and is corrected by an `ammo` event after every shot, buy and resupply.
  Measured: a pistol arrives with 12, twelve shots empty it, eight more
  change nothing, firing 300ms into a 1200ms reload is refused, and the
  reload lands 12 rounds taking 12 off the reserve.
- **Stopping is `COAST_RATE` 28 with a snap at `STOP_SNAP` 0.2 m/s**
  (`loop.js`). It was rate 12 with a snap at 0.02: a 7 m/s run coasted 0.58m
  over half a second, which read as ice, and kept the `steady` pistols
  inaccurate for that half second after letting go. Now 0.19m in 0.13s. The
  snap only applies while nothing is wanted, or it eats the first frames of
  pulling away from rest.
- **Damage has a direction.** The server sends the victim alone a `hurt`
  event with the attacker's position (hitscan, blade, bolt; burn ticks have
  none), and `hurtFrom`/`updateHurtMarks` in `hud.js` draw an arc round the
  crosshair for `HURT.ms`. The angle is recomputed every frame from where you
  stand and face NOW — an arc frozen at the angle it was hit from points at
  nothing the moment you turn toward it.
  **`impact` goes to the whole room, so it carries `by`**, and only the
  shooter flashes a hit marker. It used to mark every impact for everyone:
  other people's fights, and your own wounds. `kill` carries `byId` for the
  same reason (names are not unique — two tabs are both "Player").
- **Eliminated players spectate.** `spectateCamera` (`session.js`, called
  from `loop()` while `gameMode==='mp' && !me.alive`) rides behind a survivor;
  a click cycles. It is a CHASE camera on purpose: the snapshot carries yaw
  but not pitch, so first person would stare at the horizon while they aimed
  above or below it, and pitch costs a byte per player per tick plus a
  `SNAP_VERSION` bump. It is eased (its target is itself a predicted remote
  player) and pulled in along its own line when a wall is in the way.
  `specOn` hides the viewmodel; the `spectating` body class hides the
  reticle. With only two players a kill ends the round at once, so there is
  nothing to watch — testing it needs three (`scratchpad/spec3.js`).
- **A snapshot moving `me.hp` does not refresh the HUD by itself.** The
  snapshot handler writes `me.hp = mine.hp` and nothing else, so the number
  and the bar sat at whatever they last showed until something unrelated
  happened to call `updateHUD()` - a weapon switch, a buy, a reload. In
  multiplayer that is every point of damage you take: the red `dmgFlash()`
  fired from `loop()` and worked, which made it look as though only the bar
  was broken. `loop()` now calls `updateHUD()` when `me.hp` differs from
  `prevHp`, which it already tracked for the flash - the one place that
  knows hp moved. Guarded on an actual change, because `updateHUD` does real
  work and this runs every frame. Note it sits after the `document.hidden`
  early return, so a hidden tab heals on its first visible frame, same as the
  canvas check.
- **Damage is server-authoritative** (hitscan, arrows, melee all resolved in
  `server.js`). Movement is client-authoritative — cheatable, accepted tradeoff.
- **Remote players are predicted, not just smoothed.** The server hit-tests
  shots against a player's latest reported position, so whatever the client
  DRAWS has to match that or you cannot hit a moving target. The old ease was
  `o.bx += (o.tx-o.bx)*0.2` — per FRAME, so frame-rate dependent, and with no
  extrapolation at all, which left a permanent trailing error: a sprinting
  opponent was drawn 0.82m behind their true position at 60fps and 1.47m at
  30fps, against a model only ~0.41m wide. You had to lead a strafing player
  by two body widths. `session.js` now measures each remote player's velocity
  between snapshots (before overwriting `o.tx`) and `animate()` extrapolates
  by the snapshot's age PLUS `1/REMOTE_EASE` — adding the ease's own time
  constant is what CANCELS the trailing error rather than just shrinking it —
  then eases with `1-Math.exp(-REMOTE_EASE*dt)`. Error drops to 0.09m at
  60fps and 0.16m at 30fps. `REMOTE_PREDICT` (0.22s) caps the guess so a lost
  packet slides a body slightly instead of flinging it across the map; the
  cost is ~0.27m of momentary overshoot when someone stops dead, which beats
  a permanent 0.82m lag. If you change `TICK` or the client's 33ms send rate,
  re-measure.
- Client sends `state {x,z,y,yaw,pitch,st}` at ~30Hz; server broadcasts a
  snapshot of players, bots and arrows at 30Hz.
- Two modes: **Target Practice** (offline, client simulates, stationary bots)
  and **Multiplayer** (server simulates, **no bots** — round-based duelling).
- **The room holds `MATCH.maxPlayers` (5).** A sixth connection is refused
  with a `full` event before it is ever added to `players`, and the client
  says so and returns to the menu rather than sitting in an empty arena.
- **Moving a player server-side does nothing on its own.** Movement is
  client-authoritative, so the client just keeps broadcasting its old
  position over the top. Every forced move bumps `p.tp`; the client adopts
  the server's position whenever that stamp changes **and echoes `tp` back in
  its state packets**, so the server can ignore position from packets already
  in flight. Both halves are needed: without the echo the teleport is undone
  for a few frames, which was long enough for someone parked on the resupply
  circle during prep to collect the cash the instant the round went live. Without it the round
  WINNER never moved between rounds — they were alive throughout, so nothing
  made them take the new spawn, and they stayed face to face with whoever
  respawned nearby.
- A round with **nobody left standing** goes to whoever died last (`diedAt`),
  not to a draw. Killing someone while you are on fire can finish you in the
  same tick, and throwing that round away felt wrong — you did outlive them.
- **Round starts use `spreadSpawns`**, which picks spots at least
  `SPAWN_APART` (22m) apart and prefers ones with geometry between them, so
  nobody can be shot before they have moved. It scores rather than rejects:
  with five people in one room a perfect no-sightline set may not exist, so
  it takes the best of a bounded search instead of looping forever.
- **The scoreboard shows rounds won only.** It used to print `wins · kills`,
  but a kill IS a round win here, so that was the same number twice. Kills
  still break ties in the sort order. Its header carries the room count
  (`#roomCount`, "3/5" against `MATCH.maxPlayers` from the snapshot), green
  until the room is full and red at the cap. Multiplayer only — the practice
  range's "players" are local targets, so it renders blank there.
- **The server runs many rooms, not one match.** `players`, `match`,
  `fires`, `smokes` and `arrows` used to be module-level globals, so five
  people filled the entire game. They live on a room now (`makeRoom`), the
  tick runs `tickRoom` per room, and every broadcast is `io.to(room.id)`
  rather than `io.emit` — miss one of those and rooms leak into each other.
  Handlers take `players`/`match`/`parked` as locals from the room at
  connection time, which is why most handler bodies read unchanged.
  `roomFor(code, tok)` picks in priority order: the room holding your parked
  score (per-room now, so without this a reconnecting player's score would be
  stranded in a room they no longer rejoin), then the room your `?room=` code
  names, then any room with people and space, then a new one. It deliberately
  skips rooms that are empty but still hold parked scores — those belong to
  someone mid-reload, and a stranger joining one would sit in a stranger's
  half-finished match. Rooms are retired when empty with nothing parked.
  Scaling follows from rooms never interacting: cost is driven by
  players-per-room, so small rooms stay cheap however many run.
- **There is a lobby, and rooms have codes.** Multiplayer no longer connects
  on click: `openLobby()` shows the room browser, which reads `GET /rooms`
  over plain HTTP (it must work before any socket exists). `GET /rooms/new`
  reserves a unique 5-letter code — no digits, and no I or O so nobody
  mistypes a 1 or a 0 — and holds that room for 60s so it survives the trip
  before its creator connects. Typing a code does NOT create a room: an
  unknown code returns `'nosuch'` and the client is bounced back to the
  browser, because otherwise every typo would strand someone alone in a new
  room. `?room=CODE` still works as a shareable link.
- **Auto room ids take the lowest free number, never a counter.** With a
  counter, leaving an empty server and coming back put you in "r2", then
  "r3", the room you had just left having been retired behind you. Note a
  room is NOT retired while it holds parked scores, so returning after a
  match was running puts you back in the room your score is in — which is
  the point of the token lookup in `roomFor`.
- **Tracers run from the muzzle when hip-firing and down the SIGHT LINE
  when aiming.** `muzzleWorld()` reads the viewmodel group's world matrix, which
  the bob/sway/recoil code rewrites every frame, so the line leaves the
  barrel and follows the weapon as it moves. The shot itself still starts at
  the camera — that is what the crosshair points at and what the server
  tests — and the tracer is drawn from the muzzle to the far end of that same
  ray, so it converges on the aim point instead of running parallel to it.
  The start blends toward the sight line as `ads` rises, because zoom
  magnifies the muzzle offset: at the sniper's 20-degree ADS FOV the same
  0.3m put the tracer ~590px right and ~550px below a dead-centre reticle on
  a 1024-wide screen, which read as the shot going nowhere near where you
  aimed. The shot itself was always exact — verified by projecting the fired
  ray back to screen space, hip and scoped, where it lands at (0,0).
- **A bolt FLIES along the aim line; only its look starts at the barrel.**
  There is no single launch direction from an offset muzzle that meets the
  crosshair at every range — aim at a convergence point and the bolt sits on
  one side of the aim line before it and the other side after. Choosing that
  point from “whatever the aim ray hits” was worse still: it jumped between
  23m, 36m and 45m depending on what happened to be BEHIND the target, so
  the bolt drifted left or right unpredictably. Before that, copying the
  camera direction from an offset muzzle sent it parallel to the aim line,
  a constant 0.41m to one side forever.
  So the simulated bolt flies straight down the aim line — measured within
  0.1° at every pitch, with zero sideways offset — and spawns ON it, 0.9m
  forward. It used to spawn `BOLT_DROP` (0.3m) below the crosshair along the
  camera up vector, because dead on the axis it appeared in the middle of
  your view and read as coming out of your face. **That cost 30cm of
  vertical aim on every shot**, which was invisible while bolt damage was
  flat and the bolt's head sphere was a fat r0.34 (0.34 > 0.30, so a bolt
  aimed at a head still clipped the bottom of it). Fitting that sphere to
  the model at r0.19 made it fatal: aiming dead at a head put the bolt 11cm
  outside it EVERY time, so the head became unhittable and every shot read
  as a torso hit. `BOLT_DROP` is gone.
  The muzzle offset is applied to the RENDERED arrow instead and decays over
  `BOLT_SHOW` (0.18s, `effects.js`), so it still leaves the crossbow to look
  at — server-driven arrows get that in `session.js`, and local ones through
  `placeArrow` / `a.vis` in `effects.js`, which is the half that did NOT
  exist and was the whole reason the drop was there. Only your own bolts get
  it; everyone else’s already look right from a distance.
  Gravity is untouched — the crossbow still arcs, and that arc is why aiming
  DEAD at a head only scores a head hit inside ~13m: the drop is
  ½·9·(d/62)², which reaches the 0.19 sphere radius at 12.7m. Measured on
  the range: head at 5m and 10m scores 90, at 15m and 20m it scores 50. Past
  that you aim above the head, as you would for any arcing shot.
- **Ability recoil must be applied AFTER the bolt leaves.** The gun path has
  always done this — there is a comment saying so — but the ability branch
  kicked `me.pitch` up BEFORE computing the direction, so every bolt left
  along the post-recoil angle: 0.6m high at 30m on the crossbow. Combined
  with the parallel-offset bug above, the crossbow was 0.74m out at 30m and
  smoke 1.11m. Both are now ~0.12m, which is just the 0.004 spread cone.
- **Both pistols are pinpoint while PLANTED, and keep their cone the moment
  you move.** They carry `steady:true`; `shoot()` treats you as planted when
  `me.hv` is under `STEADY_SPEED` (0.1 m/s), you are on the ground, and you
  are not mid-roll or slide. **Peeking with Q/E still counts as planted** —
  leaning shifts the body sideways but never writes `me.hv` (only the
  movement easing in `loop.js` does), so that requirement falls out for free
  rather than needing a special case. Standing, peeking and ADS give 0;
  walking, jumping and rolling give the normal 0.010/0.012. Every other
  weapon ignores `steady` and keeps its cone always.
- **Spread can be switched off in the practice range only**, via the
  `noSpread` setting and `training()`, which already refuses practice flags
  in multiplayer. Multiplayer always has the cone. Off, every shot goes
  exactly through the crosshair at any range and aiming only zooms. Note the
  shotgun becomes a rifle with it off — all 8 pellets land on one point, 96
  damage at any range — which is fine on a range and is the reason it is not
  a global switch.
- **The menu palette lives in four tokens at the top of `style.css`.** The
  name and the icon are crimson on near-black, so the chrome is: `--ac`
  (#ff2d4a) for borders, glows and fills, `--ac-soft` (#ff6274) for small
  accent TEXT because the saturated crimson is only ~4:1 on the background,
  `--ac2` (ember) as the far end of every gradient and `--ac-deep` so white
  on a filled button clears 4.5:1. Text is three tiers, `--t1/--t2/--t3`,
  and the dimmest is still 74% white: the old slate greys (#7f8c9a, #9aa6b2,
  #5a6472) were set against a flat mock, not against the LIVE 3D arena that
  shows through the glass panels, and OPEN ROOMS / REFRESH / BACK were close
  to invisible over a lit wall.
  **Colours that signal state are deliberately NOT themed**: the win banner's
  green reads against the lose banner's red, `#detect`'s dot is a
  green/amber/grey traffic light, the bot health bar is green/amber/red, the
  hit marker is red/white/blue by zone, and the room count flips green to red
  at the cap. Recolour any of those to crimson and a pair collapses into one
  colour. The crosshair stays green for the same reason — it has to read
  against fire pools, which are crimson and orange.
  `#lobby` was missing from the `::before` readability veil that `#home`
  has, so PICK A ROOM was white text on a white wall; both share the rule
  now. (`#mode` had it too, until that screen was folded into the menu.)
- **Practice-only settings are hidden in multiplayer.** Rows marked
  `practice:true` in `SET_DEFS` are filtered out when `gameMode === 'mp'`,
  and `renderSettingsUI()` re-runs on every open so the panel is right for
  the mode you are in. `training()` already refused to honour them there, so
  showing them only advertised options that quietly did nothing.
- **The canvas must match the viewport, every frame.** Shots go through the
  centre of the CANVAS; `#crosshair` and `#scope` are `position:fixed`, so
  they sit at the centre of the VIEWPORT. If those drift apart your aim is
  silently wrong and nothing looks broken — at 1514x1123 with a stale
  1024x768 canvas the reticle sat 245px right and 177px BELOW where the
  bullet went, which reads as "it lands above where I am aiming", and the
  error grows with how far the two sizes differ. There is a `resize`
  listener, but it cannot catch everything (a resize the page never hears
  about, a zoom change, a device-pixel-ratio switch), so `loop()` compares
  `renderer.domElement.clientWidth/Height` against `innerWidth/Height` each
  frame and re-runs `applySettings()` when they differ. Do not assume the
  listener is enough. Note the check sits after the `document.hidden` early
  return, so a hidden tab heals on its first visible frame.
- **The reticle is four arms round a dot, and the GAP is the cone.** Every
  weapon except a pellet gun fires one round down the middle, so it keeps a
  point of aim and the spread is shown by how far the arms sit off it:
  `--gap` is the cone RADIUS in pixels plus a 3px floor, so the arms never
  close into a solid plus and swallow the dot. Nothing is exaggerated. A
  planted pistol sits at the floor (3px), walking opens it to 5, a rifle hip
  is 6 against 5 scoped, and a hip-fired sniper yawns to 14 before the scope
  shuts it to 5 — which is the honest picture of a weapon that is 0.05 rad
  from the hip and 0.0015 scoped. A pellet gun still gets the ring instead,
  because eight pellets land ANYWHERE in the cone and a point of aim would
  be a lie.
  `currentCone(w, aimK)` in `weapons.js` is the ONE definition, used by the
  shot and by the reticle. It was written twice — `shoot()` had its own
  `planted` test and spread blend — and two copies of a rule like that drift;
  a reticle that disagrees with the bullet is worse than none, because you
  cannot see it lying, you just miss. Measured after the merge: the max
  deviation of 400 shots lands on the square's corner (half-cone x sqrt2) for
  every weapon and state, and a planted pistol is exactly 0.
- **The shotgun ring IS the cone, measured, not a constant.** It was a flat
  34px. Spread is an ANGLE, so how wide it lands on screen scales with the
  window height and shrinks as the FOV narrows — 34px was tuned while ADS at
  768p and is right nowhere else: hip-firing it understates the cone by 17%
  at 768p, 41% at 1080p and 56% at 1440p, so pellets land outside a ring
  that says they shouldn't and the gun reads as missing. `sizeReticle()`
  (hud.js, called from `loop()`) projects it the same way the shots are:
  half-angle over tan(fov/2) against half the viewport, reading `camera.fov`
  live so ADS and the sprint widening are both already in it, and blending
  the cone with `ads` exactly as `shoot()` does, `/0.85` included. It is the
  circle INSIDE the pattern, not around it: each axis is nudged
  independently so the pellets form a SQUARE, and the inscribed circle holds
  about 79% of them while the circumscribed one is 41% wider and mostly
  empty. Measured by wrapping `addTracer` and projecting 3200 real shots:
  76-79% land inside at hip, sprint-FOV and full ADS, max radius exactly the
  square's corner. The CSS keeps 34px as the `var(--ring)` fallback.
  **No cone means no ring.** Spread switched off in the practice range
  makes the shotgun pinpoint, and sizing a zero cone pinned the ring to
  its lower bound — a ~6px circle that reads as a broken reticle, not as
  "this gun has no spread". `reticleCone()` returns 0 for that (and for
  any weapon without `pellets`), and `sizeReticle` then drops the `spread`
  class so you get the ordinary cross, which is what every other pinpoint
  weapon shows. It owns that class for this reason; `updateCrosshair` only
  clears `ringOn` to force a re-test after a weapon change. The floor is
  14px, so a real but tight cone still reads as a ring.
- **The rifle, shotgun and both pistols show a red dot when aiming**
  (`redDot:true` in `WEAPONS`); the sniper keeps its 4x scope. There was a
  modelled tube sight round the dot and Jack had it removed — just the dot.
  `redDot` is a camera child at (0,0,-0.32), dead on the axis, because every
  shot starts at the camera, not the barrel; a dot riding the gun would move
  with recoil and sway and mark somewhere the bullet is not. Shown only when
  `ads > 0.82` and not reloading, rolling or spectating. Stance and sprint
  poses give way while aiming, and ADS recoil is gentler (rotation
  `1-ads*0.85`, kick-back `0.1-0.06*ads`).
  **Aiming is iron-sight style:** a red-dot gun comes all the way up to the
  eye, so you look straight down the barrel and the front sight's tip meets
  the dot. `aimTop` is the gun's top ALONG ITS CENTRELINE — the highest
  vertex within 4mm of it, found by `centrelineTop` in `models.js` at load.
  A point lands on the screen's centre row exactly when it is level with the
  eye, whatever its distance, so the right number is the top of the slice
  the centre column looks down — not the bounding box, which a lever or a
  rear sight off to the side can set. `AIM_GAP` is 0: a 6mm gap plus the box
  top left the tip 7-9px under the dot on every gun. Measured by marching
  rays down the centre column: 0.5px on all four now.
- **ADS accuracy arrives when the scope does.** The spread blended linearly
  with `ads`, but the scope overlay appears at `ads > 0.85`, where the sniper
  was still at 0.0088 — six times its aimed cone. Scoped HEADSHOTS were 59%
  at 50m and 30% at 70m while the scope said otherwise. The blend now uses
  `min(1, ads/0.85)`, so seeing the scope means having scope accuracy: 100%
  at both. Hip-firing a sniper remains deliberately awful (15% body, 2% head
  at 50m) — that is what the scope is for.
- **Leaning moves your body, not just your camera.** Q/E slid the camera up
  to `LEAN.offset` (0.45m) sideways but the client never told anyone, so your
  hitbox and your model stayed in cover: you could shoot from around a corner
  and nothing could shoot back. The client now sends `lo`, the offset
  `clearLean` actually allowed (already clamped against walls), and every aim
  test goes through `aimX()`/`aimZ()`, which apply it along the player's
  right vector `(cos yaw, -sin yaw)`. The remote renderer applies the same
  offset, so what you see is what you can hit — the two formulas are checked
  against each other, not just written to look alike.
- **Shots are lag-compensated.** The server tested where a player had LAST
  REPORTED being, while the shooter was aiming at what their own screen drew,
  and against a sprinting target those differ by half a metre or more — which
  is why perfectly-aimed shots passed through people. Each player's recent
  positions are kept in `p.hist` (`LAGCOMP.historyMs`, 500ms) and hitscan and
  melee rewind to `now - (rtt - LAGCOMP.lead)`, capped at 200ms so nobody on
  a bad line is shooting at ghosts. The lead term (45ms, `1/REMOTE_EASE`)
  gives some of the rewind back because the CLIENT already predicts forward.
  RTT comes from our own `ping2`/`pong2` pair — socket.io has a heartbeat but
  does not hand us the number — and is the **minimum** of the last 8 samples,
  never an average. Latency has a floor, the real network time, and
  everything else only ADDS to it. A backgrounded browser tab is the worst
  offender: Chrome throttles its timers, the reply comes back up to a second
  late, an averaged RTT climbs to something absurd, and the rewind then drags
  every target metres into the past so the shooter hits nothing. Playing in
  two tabs did exactly that: measured 1/12 shots landing with an average,
  12/12 with the minimum. The window takes ~10s to follow a genuine latency
  change, which is the right way to be wrong — under-rewinding costs a little
  accuracy, over-rewinding costs every shot.
  **Faking latency in a test by delaying only the pong does not validate the
  rewind**: the packets still arrive instantly, so it measures pure overshoot.
  It is good for proving a WRONG latency number hurts, nothing more. Arrows do not rewind: they fly on the server,
  in the present, so there is no stale view to correct.
  When no rewind is wanted the server uses the LIVE position and extrapolates
  it from `p.vx/p.vz` by up to 60ms (and never more than 0.5m), because
  history is only sampled once a tick and a 50ms-old sample is over half a
  metre at a hard strafe — which made a fast connection aim WORSE than a slow
  one. **That velocity must reject jumps**: a step implying over 30 m/s is a
  respawn or a late packet, not travel, and trusting it threw the hitbox tens
  of metres. Measured: on a fast link, 1/10 perfect shots landed before, 10/10
  after; at a simulated 150ms, 8/10 land where the shooter saw the target and
  1/10 where the server last heard it.
- **The snapshot is the entire bandwidth bill.** It goes to everyone in the
  room every tick, so anything added to it is paid per player per tick. The
  static config — `prices`, slot lists, `resupply`, the carry caps, the room
  cap, `winsNeeded` — is sent once in `welcome`; it used to ride along 30
  times a second. Positions are rounded to 2dp (centimetres, well under the
  client's own ~9cm prediction error) because `"x":12.344999999999999` costs
  20 bytes to say 12.34. With `TICK` at 20Hz instead of 30 — the client
  predicts remote players, so the longer gap barely shows — a 5-player room
  went from 249 to 131 KB/s, measured against the previous server.
  The client still accepts the static fields from a snapshot if an older
  server sends them.
- **The snapshot is binary, and split in two.** JSON spelled out a field name
  and a decimal for every value — `"hp":100` is nine characters for one byte,
  and a 20-character socket id rode along per player per tick. Now:
  `'meta'` is JSON sent only when it CHANGES (ids, names, colours, money,
  wins, kills, guns — none of which move at 20Hz) and carries the slot->id
  mapping; `'snapshot'` is a packed frame every tick holding only what moves,
  with players keyed by a one-byte SLOT. A 5-player frame went from 1337 to
  110 bytes — 130.6 to 10.7 KB/s per room, 12x less.
  **The layout comment in `server.js` and the decoder in `session.js` must
  stay in step**, which is what `SNAP_VERSION` guards: a stale client logs
  once and stops rather than misreading every field. Nothing downstream
  changed — `decodeSnapshot` rebuilds exactly the object `onSnapshot` used
  to be handed. Arrow ids are u16 now rather than `'a'+n` strings.
  Test probes share `scratchpad/mpclient.js`, which mirrors the decoder;
  change the layout and that has to change too.
- **Multiplayer is round-based.** Kill the opposition to take a round; first to
  `MATCH.winsNeeded` (3) takes the match, then it resets and runs again. Death
  inside a round is **elimination** — no respawn until the next round starts.
  Phases are `waiting` → `live` → `intermission` → … → `over`, driven entirely
  by the server and shipped in the snapshot's `match` block so every client
  agrees. Damage handlers all return early unless the phase is `live`.
- **A round ending puts the field out.** The award branch used to set
  `intermission` without `clearField()`, and neither `scorch()` nor
  `burnTick()` looks at the phase, so last round's pools burned right through
  the 30s buy window — enough to take the round WINNER from 100 to 46 while
  they shopped. It now calls `clearField()` and `douseAll()` at round end.
- **Melee tests geometry, like gunfire does.** The blade checked distance and
  cone only, so 3.4m of reach stabbed clean through a wall. It now ray-tests
  `RAY_BOXES` toward the target, in 3D so it still works over low cover you
  are standing on; hits closer than 0.1 are ignored so the crate you are
  pressed against does not block your own swing.
- **A bolt stopped by geometry falls, and nothing re-tests it.** Zeroing its
  velocity was not enough: it re-ran the wall test every tick, and a bolt
  fired point-blank — muzzle inside the crate you are flush against —
  collided at t=0 forever, hanging at the launch point for its whole 5s life
  before dropping its pool at your feet. It now sets `a.falling` and only
  gravity applies.
- **You join between rounds, never into one.** A mid-round joiner used to
  arrive alive at full health and could win a round they were not in at the
  start; with 3+ in the room, reloading was a free heal. They now arrive
  `alive: false` during a live round and `respawnAll()` brings them in at
  the next one. Note `state` still applies the `name` field while you are
  down — it used to drop the whole packet, leaving anyone sitting a round out
  as "Player-a1b2" on the scoreboard.
- **A dropped connection PAUSES the match, it does not end it.** The room
  dipping below `minPlayers` used to throw the match away and call
  `resetEconomy`, which zeroes `wins` — so one tab losing its socket wiped
  everybody's score, and the board read 0 wins no matter how many rounds you
  had taken. Chrome throttling a background tab until socket.io's heartbeat
  times out is enough to do it, which is exactly what playing in two tabs
  does. Now the phase goes to `paused` for `MATCH.rejoinMs` (60s) with
  `round` and every `wins` left alone; enough players returning resumes the
  SAME match at a buy window, and only the grace running out abandons it.
- **A player who reconnects in time gets their own score back.** On
  disconnect their wins/money/guns are held in `parked`, keyed by a token the
  client keeps in `localStorage` (`bs_tok`, sent as socket.io `auth.tok`) —
  not by socket id, which is new on every connection, and not by name, since
  two tabs are both "Player". Rejoining inside the window restores and clears
  the entry, and `parked.clear()` runs when a match restarts — held scores
  belong to the match that produced them, and without it a player who dropped
  in a match's closing seconds rejoined the NEXT one still carrying their old
  money, guns and round wins.
- **There is an economy.** You start each match on `ECON.start` ($200) with no
  guns, take `ECON.win` ($200) for winning a round and `ECON.loss` ($100) for
  losing. Money resets **per match, never between rounds** — `resetEconomy`
  runs only at match start and match end.
- **Losing a round costs you your guns.** The round winner carries their
  loadout into the next round; everyone else has `p.guns` cleared and buys
  again out of the payout. A genuine draw strips nobody — nobody lost. The
  client needs no special handling: it takes `guns` straight off the snapshot
  and `ensureValidWeapon` drops it back to the crossbow or blade. Note the
  squeeze this creates — lose round 1 and $100 only covers a pistol.
  `PRICES` by slot: rifle 150, sniper 300, shotgun 150, pistol 50, pistol X
  100, S12K 250 (slot 5, a main), VEX-9 200 (slot 6, a main) — Pistol X hits for 40 against the Pistol's 30, so matching their
  prices left no reason to ever buy the Pistol.
  You carry `MAX_MAIN` (2) mains and `MAX_SIDE` (1) side, held as an
  **ordered list** (`p.guns`, purchase order). Buying past the cap drops the
  **oldest of that category**, no refund. Number keys select by **position in
  the list**, not by weapon — first bought is 1. The mouse wheel cycles the
  same list (`cycleWeapon`), which is guns + blade and deliberately **never
  the abilities**: landing on the crossbow because you nudged the wheel would
  be miserable, so they stay on G and X.
  While the phase is `waiting` the range is a **free sandbox** — buying costs
  nothing so you can try every weapon. The cap still applies, so you cycle
  through rather than hoarding. The crossbow, smoke and blade are always yours and
  cost nothing. **Tab opens the shop**, which only trades outside a live round. A gun you
  buy arrives loaded (`refillWeapon`). `MATCH.prepMs` (30s) is the prep
  window, the same before round 1 as between rounds.
  Money and ownership are server-side: the `buy` handler re-checks phase,
  price and affordability, so a patched client can't hand itself a sniper.
  `canEquip`/`ensureValidWeapon` keep the client honest about what's in hand —
  you join holding the rifle from init, which in a match you don't own.
  If the server predates the economy it sends no `money`, and the shop says
  so (`econOnline`) rather than showing $0 and silently refusing everything. Shared gameplay numbers must be kept in
  sync between `WEAPONS` (client) and `XBOW`/`MELEE`/`STANCE_BOX` (server).
- Bots are **stationary targets** by design — they don't move or shoot. They
  exist only in Target Practice now; the server has none. **They keep the
  random heading they spawn with** (a new one on each respawn); they used
  to turn to face you every frame and Jack asked for that gone
  (2026-11-15). Facing does not change what you can hit: every hitbox is a
  sphere or the vertical `CORE_R` axis. Their health bar
  (`updateBotHealthBars`) is a child of the bot, so it turns ITSELF to the
  camera: local yaw = world yaw to the camera minus the bot's own yaw.
- The arena is **indoors**: flat dark backdrop, fog on the same value, a
  ceiling at `WH`, and unlit emissive panels standing in for ceiling lamps.
  There is no sky and no sun.
- **The Spartan is the player avatar**, not the bots. Bots are the cheap
  procedural box humanoids (`humanoid()`) on purpose: stationary targets
  don't earn the detail, and eight boxes cost nearly nothing.

## Arenas

**The arena is data, in one place: `public/maps.js`.** The browser loads it as
a script and `server.js` requires it, so there is exactly one copy of the
numbers. It used to be written out twice — a `LAYOUT` in world.js as
`[x,z,w,h,d,colour]` and another in server.js as `[x,z,w,d,h]`, the same boxes
in a DIFFERENT argument order — with nothing but a note in this file keeping
them equal. Get one height wrong and the cover you can see is not the cover
that stops a bullet. A box is an object now (`{x,z,w,d,h,mat}`), so there is no
order to get wrong.

- `arena` is a HALF-extent (60 -> a 120x120 room). The four perimeter walls,
  the roof and the lamp grid are all DERIVED from it, so a different-sized map
  changes one number rather than four wall entries. Floor, wall and ceiling
  textures tile by world metre (`texRepeat`), so a smaller map keeps the same
  grain instead of stretching it.
- Materials are NAMED (`crate`, `block`, `pillar`, `wall`), not hex colours.
  The client used to key its material table off the colour in the layout, so
  the colour was really an id and two boxes could not share a look without
  sharing a number.
- `mapRects` / `mapWallRects` / `mapCeilingRect` are in maps.js so both sides
  build their collision boxes from one function. The ceiling stays out of the
  wall rects for the old reason: that list also drives the 2D movement tests,
  and a box over the whole arena would shove every player sideways out of the
  map.

**`buildArena(map)` in world.js can run again** — the arena is no longer
welded in at page load. Three things that makes necessary, all of them
learned here: materials are CACHED by name (`arenaMat`), or a rebuild
re-downloads every photoscan; discarded geometry is DISPOSED; and
`colliders` / `wallMeshes` are emptied IN PLACE, never reassigned, because
effects.js, input.js, loop.js and session.js all hold that same array.
Measured: rebuilding foundry leaves the collider count, the wallMesh count
and `scene.children` all unchanged (21 / 22 / 59).

**Every ROOM has its own arena.** The collision lists used to be module-level
constants, so one arena served the whole server. `makeRoom` now spreads
`arenaOf(map)` onto the room — `rects` (cover plus the four perimeter walls,
for movement and line of sight), `rayBoxes` (those plus the roof, for
anything that flies), `arena`, `wallH` and `resupply` — and **every helper
that tests geometry takes the room**: `lineClear`, `resolveBody`, `vetMove`,
`resolve2D`, `randomSpawn`, `insideWall`, `spreadSpawns` and `eliminate`.
Miss one and that room is playing a map while the physics answers for
another, which is invisible until someone walks through a wall that is not
there. There is no module-level `RECTS`, `RAY_BOXES`, `ARENA` or `WALL_H`
left; if you find yourself reaching for one, you want the room.

The arena is fixed when the room is made and never changes under the people
in it — swapping it mid-match would leave everyone standing in cover that is
no longer there.

**How a map gets chosen.** `GET /rooms/new?map=<id>` creates on that arena
(an unknown id falls back to the default rather than refusing, so an older
client cannot get a dead Create button); `GET /rooms` lists every room's map
and advertises what the server has; `welcome` carries `map`, `mapName` and
`arena`, and the client calls `ensureMap(id)` — a no-op when it already
matches. `process.env.MAP` still sets what a server defaults to.

On the client the MAP card in the menu cycles through `MAP_IDS` (remembered
as `cx.map`) and builds the arena as you click — not to show it off (the menu
stands in its own set now, see The menu) but because the card's plan is drawn
from whatever is built and the range wants it standing anyway.
That pick is what CREATE ROOM asks for and what the practice range builds;
joining someone else's room adopts theirs instead. Note `startPlay` clamps
the range's spawn to `ARENA-8`: z=44 is a corner of Foundry and the WALL of
anything smaller.

**The client builds its perimeter from `mapWallRects()` too**, rather than
from four `addBox` calls carrying their own numbers. Those two agreed
everywhere except the CORNERS — the server's walls ran a metre past each end
and the client's stopped dead — so there was a metre of wall at each corner
that stopped a bullet on one side and not the other. Deriving the mesh from
the rect makes the box you see the box that is tested, by construction.
Measured: all 21 rects match on both maps, where four did not before.

**THE GAME SHIPS ONE MAP: `works`.** Jack asked for the list trimmed to it
(2026-11-14) once it combined the other three. `MAP_IDS` therefore has one
entry, `DEFAULT_MAP` is `works`, and the MAP card returns early rather than
cycling to itself — a card that rebuilds the same arena and plays the swap
sound reads as a broken button.

**The other three are not deleted: they are in
`mp/scratchpad/retired-maps.js`.** That file is outside `mp/public`, so it is
never served to a browser and never required by the server; nothing in it has
any effect until `scratchpad/works.js` reads it. Two reasons to keep it: the
combined map is BUILT from those boxes, so without the file it could only be
hand-edited, never regenerated; and they are three finished maps, a paste
from bringing one back.

`mapById` falls back to the default for an id it does not know, which is what
makes the trim safe: a saved `cx.map` of `powerstation`, an old `?room=` link
on another arena, or `MAP=substation` all land on `works` rather than on
nothing. Verified by setting `cx.map` to `powerstation` and reloading.

The three, for reference: `powerstation` is the 120m turbine hall (its own
section below), `substation` is 88m with the middle walled into three lanes,
and `station` is the first outdoor site. All three now exist inside `works` —
the hall and the compound as themselves, the site as the ground between.

`scratchpad/permap.js` is the proof that a room really simulates its own
arena rather than just reporting its name: it samples twenty spawns per room
and checks each against that map's own bound and geometry, which a server
holding one global arena would fail. Measured: 20/20 inside the bound and
none inside geometry, on both maps.

### The power station (was Foundry)

The main arena, id `powerstation`. Rebuilt from the floor up on 2026-11-13
after Jack played it: *"remove all the obstacle and build it like how a
logical power station would be like"*, with a photograph of a tokamak in its
pit for the middle — *"such a big thing would give u supplies and all"*. The
id `foundry` no longer exists; `mapById` falls back to the default, so an old
link, a saved `cx.map` or `MAP=foundry` lands here.

**THE RULE THE MAP IS BUILT ON: if it looks like a floor, it is one.** What
Jack actually reported was *"a lot of them is not able to allow me to stand
on, basically they are visually there but they are not physically there"*. A
raycast of the whole hall against `colliders` found the cause exactly: below
head height there was no mismatch anywhere, and all 8,780 mismatched square
metres sat at 5.7m — the `gallery` prop, a steel walkway with handrails drawn
along each aisle with no collision at all. It is deleted, not fixed: a
walkway you stand on has to be a box standing on the floor, which means a
solid mezzanine, and that is what the operating decks are. **Keep that probe
in your pocket** — rasterising the drawn geometry and differencing it against
`colliders` is the only way to catch this class of bug, and it caught four
more during the rebuild.

- **A turbine hall has two levels, and so does this.** The machines stand on
  an OPERATING FLOOR (`deck`, 3.2m, one per unit); the GROUND FLOOR around it
  carries the condensers and is where a casing is laid down. 3.2 is over
  `CLIMB.maxRise` (2.7) **on purpose**: the stairs are the way up, which is
  both how a real hall works and the only honest way to build a mezzanine out
  of boxes that all stand on the floor. The condensers beside each deck are
  2.6, so there is also a climb-climb route up for anyone who knows it.
- **The middle is the reactor.** A bioshield deck (2.4 — one climb, from any
  side), a ribbed stainless drum on it, a flanged lid, eight cable looms
  sweeping off the lid to the deck. The resupply sits on that deck in the
  walkway round the vessel: `resupply.y` lifts the marker ring (world.js), the
  server's 5m test is 2D and unchanged. The vessel's radius is 3.1 so the
  whole walkway falls inside that 5m — a fatter drum and the pickup would be
  unreachable.
- **NO HANDRAIL on the shield deck**, though every photograph has one. A rail
  is a thing you cannot walk through, and the deck has to be climbable from
  any side, so a drawn rail would be exactly the lie the galleries told. The
  yellow nosing does that job and it is paint.
- **A ROUND THING IS A STAIRCASE — AND IT IS DRAWN AS ONE.** ~~43mm~~. That
  figure, in the commit that introduced it, was wrong, and it is worth
  keeping the mistake written down because it is so easy to make again: the
  staircase's OUTER corners do sit exactly on the circle, and those are what
  I measured. The INNER corners between them do not, and those are the
  error. Measured properly:

  | | reactor R=3.1 | feedwater R=3.5 | cooling tower R=13 |
  |---|---|---|---|
  | 5 steps, uniform | 0.50m | 0.56m | 2.08m |
  | 5 steps, equal-area | 0.33m | 0.37m | 1.37m |
  | 9 steps, equal-area | 0.18m | 0.20m | 0.74m |

  Half a metre of vessel you could walk into, at eight places round each.
  More steps only buy a smaller fraction of the same mistake — the error
  falls as 1/N, so a cooling tower would want twenty-odd boxes a band. So
  the drums stopped being approximated: **within reach of a player a drum is
  DRAWN as the rectilinear prism its own collision boxes make** (`litDrumPrism`),
  36 sides, which reads as round from two metres and *is* the collision, by
  construction. Above reach it goes back to a smooth cylinder, where nothing
  can touch it to find out. `litDrumSteps` holds the step formula and the
  map generator uses the same one, so the two cannot drift.
  Equal-area spacing (`θ = asin √((i+½)/N)`) packs the steps toward the
  diagonal, where the error is, rather than spreading them evenly — a third
  off the worst case for nothing.
  All but the first box carry mat `hidden`; the first carries `r` and `n`.
- **A dome on a box is an invisible wall.** The feedwater tanks had dished
  tops: collision is a box of one height, so the drum stopped you at 6.5m
  where the dome had already sloped away to 5.4. Flat-topped now, with a
  0.18m taper. The vent runs all the way to the roof for the same reason — a
  pipe that stops in mid-air reads as a ledge.
- **Draw a box's FULL footprint.** The columns drew their steel 0.1m inside
  the collision box on each side. Only 100mm, but a column is something you
  hug, so it is the 100mm you feel.
- **`axis: 'z'` lays a turbine down the hall** rather than across it, which is
  how units are actually arranged (in a row, crane travelling parallel to
  them). The prop is written in an along/across frame and the axis just
  swaps which world coordinate is which. The casing is a cylinder of radius
  2.2 about an axis at 5.6m and the map's four `hidden` steps are the widths
  that cylinder really has at their heights — measured agreement 0.09m, bar
  0.2m of crown above the top step, because a box cannot be round.
- **Everything else in `props` is overhead** (crane, trusses, trays, steam
  lines, busducts) at 9m and up, and **nothing up there is shaped like a
  floor**. That is the test to apply before adding a prop.
- **Five bays of rooflight, not one.** `lamps.reachX: 2`, 7m panels on a 24m
  pitch, overcast daylight (`rgb`, `refl`, `show`), `gain: 0.95`. One strip
  down the nave looked wonderful over the machines and left both aisles and
  the entire roof in the black — and the aisles are where half the fight is.
- **`LIT_NBOX` is 44, and `litUniformsFor` now skips `step` as well as
  `column` and `hidden`.** The loop STOPS at the budget, so a map over it
  does not slow down, it quietly drops its last boxes out of the floor's
  shading. 107 boxes offer 60; the 24 stair treads alone would have pushed
  the real plant off the end. Without them it offers 36 (+4 walls = 40).
- **`mat` names what a box IS** and `LIT_DRAW` builds each kind: `deck` /
  `step` / `tower` share `plinth` (concrete with a yellow nosing),
  `bioshield` adds a hazard band, `tank` is a drum, `control` is a concrete
  base with a glazing band and a parapet whose top IS the box's top,
  `transformer` grows fins and bushings, `switch` is a cabinet row with
  emissive status lamps. FLAT draws them all as plain boxes (`arenaMat`).
- **Round geometry needs its own material** (`machineR`, `vessel`, define
  `CX_ROUND`): the edge-wear shader treats a normal between two axes as a
  worn bevel, and on a cylinder every normal is one.
- **Brushed, not polished.** The vessel at roughness 0.17 / env 1.35 was a
  mirror six metres across under a rooflight and came back as a white
  silhouette with the shape burnt out of it — the same failure the Spartan
  had on the menu. 0.34 / 0.88 / env 0.55 reads as heavy steel.
- **The plant hums** (`Sfx.plant`, `stationHum` in hud.js): transformers at
  100Hz and harmonics, turbines a low roar, by distance from the camera,
  silent at the menu and on a hidden tab. The level was chosen on paper, NOT
  measured, and nobody has listened to it yet.
- Measured after the rebuild: 107 boxes, half-turn symmetry exact (every box
  has its `(-x,-z)` twin), 62.5% of the floor clear for spawns, and the
  drawn-vs-collision probe clean over the whole hall — **0** surfaces that
  look standable and are not, **0** invisible collision bar the full-height
  columns, whose tops are at the roof and have no drawn top face to see. Not
  checked: a real multiplayer match, the frame cost, or the hum by ear.
- Re-probed after the drum fix above: **0 and 0** over the whole hall, at 1m
  spacing, with 127 boxes.

## The station (`station`) — the site, outdoors

Jack sent an aerial photograph of a two-unit thermal station and asked for it
as a map; then, while it was being built, said what he actually wanted was
the two put together — *"what you already build is for indoors, and the map
is to help you build the outdoor part"*. So `station` is one map with both:
two natural-draught cooling towers, a switchyard, the boiler house and its
stack, an oil tank farm, a quay — and a turbine hall in the middle of it that
you walk into through a door.

`powerstation` is untouched and still the full-size indoor hall. This one's
hall is smaller, because it has to fit on a site.

### A roof over walkable space (`roofRects`)

This is the piece that makes a building you can enter possible at all. A
collision box stands on the floor, so **no box can ever be a roof** — give
the hall's roof one and the hall fills up solid. But a roof never has to stop
a *player*: you walk under it, not on it. It only has to stop a *bullet*. And
the arena has had exactly that primitive since it has had a ceiling — a rect
with its own `miny`, in the 3D ray tests and out of the 2D movement tests.

`mapRoofRects(map)` generalises it. The server concatenates them into
`rayBoxes` and nowhere else; the client draws a slab and pushes it into
`wallMeshes` only. The walls are ordinary boxes with the doors simply left
out of the map.

### Open sky

Three flags, and nothing else in the engine knows or cares:

- **`sky: true`** — no roof drawn, no light fittings, a sky box instead, the
  perimeter drawn as a treeline, and the outdoor haze (`skyFogNear/Far`,
  `fogSky`). The sky box is unlit, unfogged, `depthWrite: false`,
  `renderOrder -1`, and deliberately NOT in `litMeshes`: it has no `cxBake`
  attribute and the vertex pass dies on it.
- **`skyY`** — where the bake puts its light. An overcast sky **is** one
  enormous soft source, so it is baked as the very same grid of rectangles a
  roof uses, lifted to 46m and spread wide enough to be continuous (7×7 of
  26m). That buys the thing a directional light cannot: real contact
  darkening under the pipe bridges and inside the tower basins. No new
  machinery at all.
- **`roofY`** — the lid a bullet stops at, at 76m, over the stack. Without it
  every long shot would stop dead at the height of the site fence, because
  the ceiling rect used to sit at `wallH`.

**The bloom has to be re-aimed outdoors**, in `litLights`. Indoors the only
thing over the threshold is a ceiling panel: a few hundred bright pixels in a
dark room, which is what a bloom is for. Open the roof and half the screen is
sky, all of it over that threshold, and the pass lays a flat glow over
everything — measured, **100% of pixels clipped to white with bloom on and
none with it off**. `LIT.bloomSky` puts the threshold above the sky's own
brightness. This cost an hour of chasing the wrong thing, because the first
symptom looks exactly like over-exposure.

**`buildArena` now calls `applySettings()` at the end.** The look and the post
chain depend on which map is up, and nothing re-applied them on a map change
— only on a settings click.

### The bake got a broadphase

`litBlocked` is the whole cost of the bake and it used to try every box
against every shadow ray. The early reject is five comparisons, which sounds
free until you count: ten million rays against a hundred-odd boxes is six
billion comparisons. The site is cut into 10m cells, each told which boxes
overlap it (CSR-style, two typed arrays), and a ray walks only the cells it
crosses with a DDA. **8.3s → 2.5s** on the station, and it is what makes a
143-box outdoor map affordable at all.

`litUniformsFor` also picks **the biggest** boxes for the floor shader rather
than the first ones — the loop stops at the budget, so map order silently
decided which plant got to shade the ground.

### The site

- **Cooling towers.** A hyperboloid of one sheet, `r(y) = rt·√(1+((y−yt)/a)²)`,
  which is what one actually is. Two drums of collision, not five: the
  **basin** (R 13, 2.6m — one climb, and the 2.5m of rim left outside the
  shell is a walkway all the way round) and the **ring beam** above it
  (R 10.54 to 5.6m, a straight section where the shell leaves the basin,
  which a real tower has there anyway). Both drawn as exactly their own
  boxes. The hyperboloid starts at 5.6m, out of reach from a 2.6m rim with a
  2.7m climb, so above the ring beam it can be a smooth curve safely.
- **The stack** is 68m of collision box. A box standing on the floor may be
  as tall as it likes, so there is no height at which it stops being there.
- **The hall** is 48×50 inside, two units on 3.0m operating floors with 12m
  of laydown bay between them. At 20m deep the decks left 4m and the bay came
  out a corridor.
- Switchyard portals are `lattice` (four angles and a zigzag of bracing);
  `gear` is a breaker with insulator stacks; `pipe` bridges are the only
  cover on open ground.
- **Not symmetric, and it does not need to be**: spawns are random and spread,
  there are no sides, so the map can be the shape the photograph is.

### Measured

143 boxes, 147 colliders, 127k triangles, bake 2.5–3.1s, 72% of the floor
clear for spawns. Drawn-vs-collision probe over the whole site at 2m spacing:
**2** surfaces that look standable and are not (both insulator stacks on top
of switchgear — thin, round, and nobody reads porcelain as a floor), and
**27** cells of invisible collision, all of them the 0.4m gaps *between* the
three pipes on a pipe bridge, where you stand on the pipes. Nothing else.
Four real faults it caught on the way, all fixed: drum tops wound inside-out
(u and v swapped — for an upward normal the winding is z-then-x, as
`litBox`'s own top face is), switchgear and pipe bridges drawn 0.5m short of
their collision, the switchgear cabinet inset 0.3m inside its box, and the
ring beam's top left undrawn.

Not checked: a real multiplayer match, and the frame cost.

## The works (`works`, shown as POWER STATION) — all three maps on one site

**Renamed POWER STATION on the card (2026-11-14); the id stays `works`.** Ids
are internal and stable — saved `cx.map` values, room links and `MAP=` all
key off them — so the display name changed and nothing else did.

Jack: *"combind the three map ... as big as u can and as big as u want as big
as you need"*. So 240 metres square, with the turbine hall and the substation
at the exact dimensions they already had.

**Nothing in it is re-typed.** `scratchpad/works.js` **reads** maps.js and
places the other two maps' boxes: the hall's are `powerstation`'s moved 56m
east, the compound's are `substation`'s moved 62m west. The reactor bay, both
turbine units, the column rows, the three lanes and the corner towers are
therefore exactly what they are in the maps they came from, and cannot drift
from them by being copied badly. Regenerate with
`node scratchpad/works.js` — it is idempotent, and it reads the file it
rewrites, so **repair maps.js before re-running it if it has left the file
broken** (it cannot parse its own bad output).

What had to change for them to fit together:

- **The hall's perimeter was derived from its own `arena`.** Here it is
  `cladding` with the doors left out between segments, plus a `roofRect`.
  Two doors west onto the yard, one north to the boiler house, one south to
  the quay; the east face is solid onto the service road.
- **The substation never needed a roof.** It was always an outdoor shape, so
  it becomes the walled compound it always looked like — `firewall` at 5m,
  with a gate on each of three sides.
- **`crane`, `truss` and `tray` take `x0/x1/z0/z1` and `h` now.** Drawn to
  the arena, as they were, the hall's crane would have spanned the cooling
  towers.
- **Walls are written as FROM/TO spans, not centre-and-width.** Doing that
  arithmetic in my head first time gave the hall an 80m west wall straight
  across its own doorway, and the compound a north wall of *negative* width.
  The probe for "is this doorway open" caught both.
- **`gain` is 1.0, not the station's 0.75.** The sky panels are higher (52m)
  and further apart (30m) because the site is wider, so fewer fall inside the
  bake's 38m cull radius and every surface gets less light. Measure per map;
  never inherit it.

**The yard between the two is the only ground every route crosses**, so the
step-up transformers and the resupply are in it.

### Map improvement, stage 1 (2026-11-15)

Jack supplied reference photos (`Icon Images/Pictures for power station`)
and `3D_Power_Station_Master_Prompts.md` (Prompt B: audit, plan, then
stages). Plan agreed: 1 broken-looking structures, 2 light and sky, 3 ground,
4 industrial detail, 5 checks. Stage 1, all in lighting.js, no collision
change:

- **Steam** (`litSteam`): the plume was seven stacked translucent cylinders
  and read as a glass funnel on each tower. It is now camera-facing puffs
  that rise, swell, drift and fade, animated in the vertex shader off one
  shared clock (`STEAMU.uTime`, set in `litFrame`). The two materials are
  cached in `STEAM_MATS` and never disposed - one per build would compile
  per build. Measured: 0 programs linked while playing, ~0.5ms a frame with
  the towers filling the view.
- **Tower shell**: vertical panel joints like the KKP-URA photo, no
  `litGrime` (its blotches repeat with the 6m tile and printed a grid of
  patches), a caged ladder up the curve from 5.6m (out of reach) and a hut at
  the lip.
- **Stack**: one texture tile for its whole height; concrete, with red and
  white bands only round the top fifth, soot at the lip.
- **Tower and stack shade as `cover`, not `wall`.** The wall kind strips 78%
  of the colour and adds the crimson strip's glow; it turned the aviation
  red navy.
- **`LIT_RING_BAKE`**: towerskin and stackband have their vertex bake
  averaged per 1m band (and facing), so a drum is lit evenly round under the
  sky grid instead of in patches.

Not done yet: everything outdoors is still overexposed into beige haze
(stage 2), which also tints the steam from the ground.

### Map improvement, stage 2: light and sky (2026-11-15)

The outdoor site was a beige haze: measured mean luminance 0.65-0.71 and
saturation ~0.10 (a well-exposed outdoor frame is ~0.5; the references are
0.25-0.35 saturated). Four causes, four fixes:

- **Exposure and grade are per-sky now.** `litLights` sets
  `renderer.toneMappingExposure` to `LIT.skyExposure` (1.0, against the
  hall-tuned 1.45) and the grade's new `uWarm` to `LIT.skyWarm` (0.3) and
  `uSat` to `LIT.skySat` (1.15) under an open sky in play; the menu and
  indoor maps keep 1.45 / 1.0 / 1.12. The split tone warms HIGHLIGHTS, and
  outdoors most of the screen is highlight.
- **The sky is a sphere that follows the camera** (`LIT_DOME`, moved in
  `litFrame`). It was a 280m box: the gradient streaked across its ceiling,
  and an aerial camera stood outside it. The texture is painted for a sphere:
  zenith, clouds, a hill line at the horizon, hazy fields below.
- **The haze is pale blue** (`fogSky` 0xc8d6e1, 120-640m), matching the
  horizon stop.
- **The treeline shades as `cover`**: the wall kind drew it black with the
  crimson strip.
- Steam colours run above 1: mid-grey steam beside saturated blue reads TAN
  (a contrast illusion; sampled pixels were neutral grey).

Measured after: luminance 0.49-0.59, saturation 0.20-0.29, near-white
pixels down from up to 9.4% to 3.6%.

### Map improvement, stage 3: the ground (2026-11-16)

`map.ground` (written by `scratchpad/works.js`) says what the floor is made
of: `grass` and `gravel` rectangles, and `road`s as a centreline plus width.
Anything not listed stays concrete. It is paint only - no collision, no
gameplay - and the roads replace the two yellow aisles at z = +-66.

- **Its own texture, `uLitGround`** (`litGroundTexture`), sampled before the
  markings. The markings are deliberately WORN by the roughness map, and
  grass worn like paint showed bare concrete in patches. A map with no
  `ground` gets `LIT_NOGROUND`, a transparent pixel, so indoor maps are
  untouched.
- **Ground colours are scaled into the concrete's range.** The concrete is a
  dark scan (linear 0.063 after its tint) that the site's light multiplies
  up to a light grey, so the canvas colours mean "how it looks beside that
  grey" and the shader multiplies by 0.063 / 0.53. Unscaled, gravel came out
  white and grass pale yellow. Each colour is also multiplied by the scan's
  own grain (squared), so every surface keeps texture up close.
- Grass and gravel lose 90% of the floor's mirror (`1 - 0.9 * litGround`).
- Roads draw kerbs, then asphalt, then lines, then asphalt again over every
  junction, so no kerb or line crosses a crossing road's mouth.
- Slab joints are cleared out of ground zones in the markings, and the
  crimson boundary line is indoors only now.
- **Every road edge, kerb included, is checked against the collision
  footprints in code: 0 overlaps.** The first south road ran its kerb 0.6m
  under a pipe bridge (it starts at z 68.5, not the 69 the rounded listing
  showed); it is 6m wide at z 65 now.
- Cost: lost in measurement noise (one texture read per floor pixel).

### Map improvement, stage 4: industrial detail (2026-11-16)

The rule held throughout, because it is what Jack's first complaint was
about: **anything a player can touch is a collision box, or sits closer to a
wall than a body's 0.4m radius; everything else is overhead. No walkways or
galleries** - they look standable.

- **Boiler house** (`LIT_DRAW.boiler`): a steel column every ~6.8m on every
  face (0.25m proud - inside the 0.4m a body keeps off a wall), window bands
  at three levels, louvres low down, fans/air handler/vents on the roof.
- **Pipe racks** (`piperack` prop) from the boiler house into tower 2 and
  between the towers, pipes at 7m running INTO the shells (radius 10.15 at
  that height). **The legs are 16 real boxes** of mat `column` (already
  handled by the floor shader, minimap and flat look), each 18.6m+ from a
  tower centre and overlapping nothing. 310 -> 326 boxes.
- **Pipe bridges** (`pipebridge`) carry three lagged steam lines over the
  north road at 9.5m, rising up the boiler face; placed between its columns
  (at x 68 the risers grazed one).
- **Flue** (`flue`): a ribbed duct from the boiler house to the stack, 16-20m.
- New material `lagging`: aluminium-clad insulation, the silver runs in the
  references. Transformers already had fins, bushings and a conservator.
- Lit triangles 318k -> 330k. **The server needs a restart to collide with
  the new legs** (it reads maps.js at boot; a deploy does this).

### Map improvement, stage 5: checks (2026-11-16)

- **Box overlaps: 0** across 326 boxes once concentric structures (a drum's
  own steps, the reactor's deck and vessel, a turbine's deck/pedestal/
  casing) are set aside - those share a centre by design.
- **Drawn-vs-collision probe at 0.5m (230,400 cells), in reach (< 5.6m).**
  Use ASYMMETRIC margins or thin boxes produce noise: a drawn top counts as
  supported against colliders EXPANDED 0.15m; a collision top counts as
  drawn against colliders SHRUNK 0.15m. At a 1m grid with one margin, every
  1.2m firewall, step and column showed up as a fake floor. What is left:
  - "invisible" tops: the 8 pipe-bridge covers only - documented design,
    you stand on the pipe crowns.
  - fake floors: transformer bushings/conservators (4.1-4.5m, on 3m boxes
    nobody can climb), the reactor's cable looms over the shield deck
    (3.6m, 8 cells - original art, not changed), and the 5m shed's roof
    eave, which overhung 0.35m. **Fixed: eaves overhang 0.12m now.**
- Server restart: boots on the new map, room created, a client joined and
  loaded 330 colliders including the 16 rack legs, no errors.
- Frame (whole loop, 1024x768, this machine): 4.8-9.6ms median at six
  ground viewpoints, against 16.6 for 60fps.
- Before/after at the 7 audit viewpoints. The hall interior now reads cooler
  than it did: it takes the outdoor exposure and grade, since it is on the
  sky map. Neutral, like the Vespa hall reference; not changed.

### The switchyard

The west compound was the `substation` map moved over: three walled lanes and
four corner towers. Jack sent a photograph of a real HV yard and asked for
that instead, so it is one now — four bays of `capbank` (galvanised racks
with white porcelain insulator stacks: the thing a yard is recognised by),
`gear` breakers in the aisles, grey `kiosk`s, red `firebox`es, an `hvtower`
transmission tower at each corner and two `gantry` props carrying the lines
across, with the conductors drawn as a catenary because a cylinder can only
be straight. The bays run north-south with aisles between, which is how a
yard is actually laid out and also what a map wants: long lanes along the
bays, chest-high cover across them. The old lane walls are gone; the bays do
that job and look like what they are.

- **Porcelain is white here, not brown** (`hvwhite`). Transformer bushings
  are glazed brown; outdoor HV insulators are white or pale grey, and that
  colour is most of why the photo reads as a switchyard.
- **An `hvtower` is ONE box and its steel stays inside it** at every height:
  legs splayed to the box's corners at the foot, drawing in to a narrow mast.
  The crossarms reach outside the box, at 16m and up, where nothing stands.
  It is skipped by the floor shader (`SKIP_FLOOR`): a 4m footprint that is
  four legs and some bracing would otherwise lay a solid shadow nothing casts.

## The map on screen (hud.js)

**Opponents are not on the map in a match** (Jack, 2026-11-29: "i should not
be able to see my opponents location on the map"). Both the corner map and the
full-site plan draw another player only while `onMapNow(o)` says an ability of
YOURS has them: your smoke tag (`o.markedBy === myId`), your hearing
(`detectTarget`, until `detectUntil`), Silvars' Linked Sight (`isLinked`), or
TxF's pulse (`txf.seen`, which was always meant to show on the map). The
practice range still shows its targets. Checked with two players on the local
server: hidden, shown while heard, hidden again when it ran out. The server
still sends everyone's position (it has to, to draw them when seen).


Jack: *"add a map for inside the map, so I can see where I am located"*,
then *"make the map smaller and make it extendable"*, and to keep the bots on
it. `#mapPanel` is a **150px** plan in the top-left while playing, and **M
steps it up**: small → large (340px, labelled) → the whole site (`#bigmap`)
→ back to small. One key, three answers, from a glance to a plan. The corner
size is remembered (`cx.mapsize`); the site plan never reopens on its own.
**Both corner sizes draw at the same scale** (~1.8px a metre), so growing it
shows more ground round you instead of zooming the same ground — you keep
your bearings through the change. The canvas is sized to the panel in real
pixels (capped at 2x) and drawn through a transform, so it is sharp at either
size and `drawMapPlan` keeps working in CSS pixels. The resize is a CSS
transition, which **freezes in a pane that is not painting** — measure the
size with the transition switched off, or it reads the old width. One function, `drawMapPlan`, draws
both from `currentMap` — the data the geometry and the server's collision are
built from — so neither can show a room the match is not playing.

- **North-up, not rotating.** The compass already says which way you face,
  and a plan that spins under you is much harder to read a POSITION off,
  which is the question being asked. The arrow turns instead: north is -z
  (what the compass calls N) and the canvas has +z downward, so they agree by
  construction; the forward vector for yaw is `(-sin, -cos)`, which makes the
  canvas rotation `-yaw`.
- The full map shows the whole site with the floor stencils as labels, so the
  names on the plan are the names painted on the ground.
- **Under a roof is tinted** (from `roofRects`), which is the one cue that
  says you are inside the hall.
- **It shows everyone**, the bots on the range and the room in a match.
  Asked whether a match should hide opponents, Jack said keep them
  (2026-11-14). That is information the game does not otherwise give, so it
  is a balance decision that has been made, not an oversight.
- Throttled to ~11Hz: canvas 2D over three hundred boxes, and nothing on it
  moves fast enough to want 60.
- Strings `map.title` / `map.close` are in both language packs. Adding markup
  with `data-i18n` and no strings shows the raw keys, which it did at first.

### The site plan is a blueprint (2026-11-21)

Jack sent a reference: a dark blueprint of the whole site, lettered A-H
across the top and numbered 1-8 down both sides, buildings light grey, the
big ones as an outline you can see into, area names in capitals, a legend,
YOU as a yellow arrow with a soft view cone, a green ring and red dots.
`drawSitePlan` (hud.js) draws the M view; the corner sizes still use
`drawMapPlan`. Both read `currentMap`.

- **The grid is the site cut into 8 x 8** (30m squares on `works`), so the
  references land on the site edge, not on round metres. Under the legend it
  says which square you are in ("YOU ARE IN D5"); a grid that cannot answer
  that is decoration.
- **The game has no objectives**, so the green ring is the RESUPPLY and the
  legend says RESUPPLY. Red is anyone else (range bots, or the room in a
  match) and hazards: a fire pool is an orange glow with a red dot in it,
  smoke a grey disc, both at their real radius.
- **The legend is in its own strip, left of the plan, not on it.** On the
  plan, top-left as in the reference, it covered the west cooling tower. The
  canvas is 13:10 for that strip.
- **Round plant is drawn round.** Cooling towers and the stack collide as
  rings of `hidden` boxes, which the plan skips, so they were missing from
  the plan entirely. They come from `props` now (`coolingtower` basin and
  throat, `stack`).
- **Names**: the ground stencils, plus buildings named by what the map
  already calls them (`PLAN_BOX_NAMES` by box `mat`, `PLAN_PROP_NAMES` by prop
  kind, one name under the middle of a group). A name on a light building is
  written in dark ink. The stencils stay English in Chinese: they are what is
  painted on the ground. The office (Task B) gets its name here.
- **Your arrow is yellow on every size now**, and others red, so the corner
  map and the legend agree.
- The M view is throttled to ~11Hz like the corner map, and sized to its box
  in real pixels. `cycleMap` zeroes `bigAt` so opening it draws at once.

### Three things that were clipping (2026-11-14)

Jack: *"fix the things that is clipping"*. Found by differencing the map
rather than by looking: box pairs whose footprints overlap **and whose
heights match**, which is exactly where two coplanar faces fight for one
depth.

- **A WINDING IS NOT A NORMAL, and confusing them made every drum in the
  game half transparent.** `litGrid` winds its triangles from `u × v`. With
  `u` along a wall segment and `v` straight up, that is `(-uz, 0, ux)`.
  `litDrumPrism` passed `(uz, 0, -ux)` — exactly the opposite — and then
  "corrected" it by flipping the NORMAL whenever it pointed inward. Flipping
  a normal does not flip a winding: every facet that needed no flip was left
  facing inwards and was culled. The reactor deck, both cooling towers, the
  stack, the vessel and all four tanks were rings of alternating visible
  panels and see-through gaps. It reads as holes in the geometry, because it
  is. The fix reverses the direction of TRAVEL when the winding's own normal
  points inward, which flips the winding with it.
  **Probe it from OUTSIDE.** The first test fired rays outward from inside
  each drum and reported everything missing — correctly, since the facets are
  backfaces from in there. Cast inward from outside and check the hit lands
  at the radius: 0 missed facets on all six drums, at 72 angles each.
- **The facets take a RADIAL normal, not their own.** A staircase has four
  face normals, so under a sky the ±x and ±z facets take very different
  light and the ring stripes bright/dark. Aiming each facet's normal at the
  circle it stands for makes the shading sweep round like a cylinder's while
  the surface stays exactly the boxes that stop you.
- **The shield deck is one drum, not two crossed boxes.** Two boxes of the
  same height each draw their own top, so over the 16×16 where they
  overlapped there were two coplanar faces — 256m² of flicker on the thing
  you stand on to resupply.
- **Walls BUTT, they do not cross.** Running both the side and end walls
  long gave every building corner a 1.5×1.5m overlap of two same-height
  boxes: eight more coplanar tops. End walls now span between the side
  walls' faces.
- **The hall roof sits 50mm above the walls.** Its underside was drawn at
  `y - 0.01` while the cladding's parapet tops out at exactly `y`, so every
  wall poked a centimetre through the ceiling along its whole length.

Re-checked after: **0** coplanar drawn tops anywhere in the map.

**Then a wider test, and it found more.** Same-height overlap is only one
kind of clipping; any two drawn boxes standing through each other is
another. Testing every pair found eleven: the yard's pipe bridges had been
placed as cover on the first outdoor layout's open ground, and when the
switchyard and the boiler house moved onto that ground the list was never
revisited — so pipes ran through compound walls, through capacitor racks,
through a transmission tower and the corner of the boiler house, and two
stood inside the turbine hall. A blast wall placed the same way stood 4.7m
inside the switchyard's main gate and through a kiosk. All replaced or
removed; **the only interpenetrating pairs left are the two turbine
pedestals standing on their operating floors, which is the design.**
**Run the pairwise overlap test after any layout change**, not just the
same-height one — a generator that composes old layouts will keep placing
things on ground that is no longer empty. And the new plant was drawn flush
to its boxes from the start: the capacitor racks were inset 6cm and the
cabinet lids overhung by 5-7cm, both the column mistake again.

### Measured

280 boxes, 284 colliders, build+bake **1.5s** (the broadphase
is doing the work — this is a bigger map than the station and bakes faster
than the station did before it), 73.7% of the floor clear for spawns. Every
door and gate probed open and every wall probed solid. Drawn-vs-collision
over the whole site at 3m spacing: **0** surfaces that look standable and are
not, and **4** cells of invisible collision — all four the same box corner,
where a ray hits the edge exactly and misses.

Not checked: a real multiplayer match, and the frame cost at 270k triangles.

## Upper floors: raised boxes, stairs and glass (2026-11-21)

Groundwork for a three-storey office (Task B in the handoff). Until now every
box stood on the floor: `mapRects` hard-coded `miny: 0` and the client built
the same. Nothing on any current map uses what follows yet, so **the live
site is unchanged**; it is the engine an upper floor needs.

- **A box may have a base: `{x, z, w, d, h, y?}` spans `y..y+h`.** `boxY(b)`
  (maps.js) is `b.y || 0`, so every existing box means what it meant. Carried
  through `mapRects` (server collision), `buildArena` (mesh + collider), the
  `works.js` emitter (writes `y:` only when set, so regenerating changed no
  lines), the lit arena and both map plans.
- **Lit arena:** the LIT_DRAW drawers all build from y = 0, so a raised box is
  drawn as if on the floor and the vertices it added are lifted afterwards,
  rather than teaching forty drawers about a base. **No drawer gives a box a
  bottom face** (a box on the floor never shows one), so a raised box also
  gets a concrete underside; without it you looked up through the slab. The
  bake's box list is six numbers a box now (`miny` too), so a slab shades
  the floor under it; a floor texel is only "under a crate" for a box ON the
  floor; the floor shader's contact list skips raised boxes and glass.
- **Client movement (loop.js):**
  - **Step up:** a box no more than `STEP_UP` (0.35) above the feet, with
    headroom on top, is not pushed against; you walk onto it.
  - **The feet stand on a circle (`FOOT_R` 0.25), not the centre point.**
    With a point, stairs could not be climbed: a tread is 28cm deep and the
    body 40cm round, so the body touches tread 2 (two risers up, a wall)
    before the centre is over tread 1. Side effect, accepted: you stay on a
    crate's top until your centre is 25cm past its edge.
  - **Step down:** grounded, not jumping, and the drop is no more than a
    step, the feet follow it. Before this each tread was a 17cm fall: a few
    frames in the air, no footsteps, no double jump.
  - **Head bump:** rising into a box with air under it stops at its
    underside. A jump reaches 2.2m feet / 4.0m head, so under a 4.2m slab it
    never touches; under a stair flight or a lower ceiling it does. The push
    loop skips a box whose underside is exactly at head height, or the bump
    would be undone sideways.
  - `headroom()` treats only boxes whose underside is more than a step up as
    overhead: the next tread is not over your head. `findLedge` refuses a
    climb with no room for the body where it lands, or on the way up.
- **Server:** `resolveBody` already skipped boxes above the head, so raised
  rects just work. The height clamp is `mapRoofY - 1.9` (the lid of the
  world) instead of `wallH - 1.9`: a third floor puts feet at 8.7m and a jump
  from there was pulled back to 9.1. `floorUnder()` gives the highest top
  under a point; a bolt stopped by a wall falls onto it, where it used to
  fall through everything to the ground.
- **Glass, `mat: 'glass'`: stops a player, not a shot.** It is a collider
  (movement, leaning, spawning) but NOT in `wallMeshes` on the client, and its
  rect carries `glass: true` so `arenaOf` leaves it out of `rayBoxes` on the
  server. One faint unlit mesh (`addGlass`, world.js) drawn in both looks,
  no shadow, not baked. On the plans it is a pale line; a raised box is an
  outline (`planRaised`), because a filled slab would cover its building.
- **Measured** on a temporary rig (25 treads of 0.18/0.28 up to a 20x10 slab
  at 4.2, a glass pane, a slab at 3.0), injected in the browser and never
  saved: up and down the flight walking and sprinting, **0 frames off the
  ground**; head bump stops feet at exactly 1.20 under the 3.0 slab with no
  sideways shift; can walk under the high end of a flight, not the low end;
  glass stops you 0.4 from its face; climb refused under a slab, allowed in
  the open. Server functions run in Node against the same rig: glass in
  rects, not rays; a shot passes through it; a shot up stops at 4.2.
  An MP join on the restarted server, no errors.
- **Build + bake is ~2.6s on this machine, before AND after** (timed with
  the changes stashed): the 1.5s in "The works" was a faster machine.

## The offices: a three-storey office block (2026-11-21)

Jack: *"a real indoor office, whereby it has three levels, you can search
online on how it looks like"*. Built in `scratchpad/works.js` ("THE
OFFICES") on the raised-box engine above, to the numbers real ones use:

- **Where:** x 55..95, z 80..92, south of the hall. The busbars (z 78 and
  z 94, 11m up, the full width of the site) fix the depth: 12m between them,
  which is inside the usual 12-15m window-to-window plan. Roof slab top
  11.7, parapet to 12.6; the conductors pass 1.2m clear of either face.
- **Storeys:** floors at 0 / 3.9 / 7.8, slabs 0.3 (3.6 clear: a real office
  is 2.75-3m under a suspended ceiling, and there is none here). A jump
  indoors meets the ceiling (feet stop at 1.8 above the floor, tested).
- **Facades:** a ribbon of glass (sill 0.9, head 3.3) over a render sill,
  mullions every ~3m, solid where the stairs and the core are. Entrance
  (4m, no door leaf) facing the road, a back door beside the core, a paved
  path to the kerb. Glass is `mat: 'glass'`: stops you, not a shot.
- **Two switch-back stairs**, one at each end (`stairCore`, mirrored):
  22 risers of 0.177 and 0.28 treads a storey, 1.85m flights either side of
  a full-height wall, half landing at +1.95. Treads are thin raised boxes, so
  there is a nook under the first flight. A rail on the top floor guards the
  drop over the last flight.
- **Inside:** a central lift and toilet core (closed), a double-height
  lobby with a reception counter and benches, a glass balustrade round the
  void on the first floor, a glass meeting room in the east bay on every
  floor, and desk clusters (four desks, a raised screen down the middle:
  knee-high cover with a head-high screen).
- **Slabs** are the footprint minus the stairwells, the core and (first
  floor) the lobby void, cut into the fewest boxes by `rectsMinus`.
- **Placed by faces, not centres** (`ob`): `box()` rounds a centre to 2
  places, which moved butting edges by 5mm and made overlaps.
- **Lit look:** new plain paints (`render`, `mullion`, `paint`, `carpet`,
  `desk`, `carcass`, `fabric`, `nosing`) and drawers for each office kind,
  all flush to their boxes. Ceiling light panels are a prop
  (`ceilinglights`), unlit and not baked, like the hall's. The ground floor
  is a `floor` ground zone (1.2m stone tiles: 0.6m was a moire grid at 8.5
  texels a metre), the path a `paving` zone.
- **The yard's keep-clear lines are not painted round office boxes**
  (`LIT_INDOOR`) or any raised box. They were, and drew a bright grid of
  outlines over the whole ground floor - every slab strip and tread.
- **Climbing checks the PATH now** (`segCrossesRect`): a sill is a 0.9m lip
  with glass standing on it, the landing spot beyond is clear, and the climb
  carried you through the pane.
- **Plan:** the roof slab is drawn as an outline you can see into, labelled
  OFFICES; floor slabs are not drawn; treads and screens are outlines.
- **The generator reads maps.js with CRLF tolerated**: git hands the file
  back with CRLF after a stash, and the anchor search then failed.

**Measured:** 406 boxes (map 732). Pairwise 3D overlap: 0 new pairs (only
the two turbine pedestals, by design). Walked by script: ground to top floor
up the west stair, top to first down the east, every step "ok", 0 frames
off the ground; window sill stops you 0.4 off; balustrade and top-floor rail
hold; climbing onto a sill refused; meeting-room door and back door open.
Server, in Node against the real map: a shot passes through the windows and
the meeting-room glass, stops at a sill and at a slab's underside; 0 of
2000 random spawns inside the block. MP join, standing on the first floor:
connected, no errors either side. Build + bake 1.55s; a frame inside the
office 10.0ms against 10.5ms elsewhere.

**Was not done, fixed since:** the ground floor was dimmer than the upper
floors (the slabs blocked the sky in the bake). "Lighting that makes sense"
(2026-11-22) made the ceiling panels bake lights; checked 2026-12-04, the
ground floor reads as lit as the floors above.

## Ladders, the pipes, and the indoor plant (2026-11-21)

Jack, in one go: *"i want to be able to climb the ladders and stand on the
pips"*, *"i wanted there to be a indoor at the boiler house too"*, *"i want to
be able to go inside the stack from the boiler house"*, *"the three buildings
behind the office i want those to have indoors too"*.

### Ladders (loop.js, `mapLadders` in maps.js)

- **A ladder is a prop of kind `ladder`: a climb line.** `x, z` (or `path`
  [[x,y,z]...] for one that follows a curve), `y0..y1`, `nx, nz` out from the
  wall toward where you hang, `ex, ez` the step off the top. `draw: false`
  when something else draws it (the cooling towers draw their own caged one).
- **Controls:** face it and press W to take hold. On it, W climbs, or
  descends if you are looking down (pitch < -0.45), so from the top you look
  down the ladder and walk onto it; S descends; Space lets go and pushes you
  off backwards. At the top the step off is a `startClimb`, a short pull-up
  (no 1.6m teleport the server would have to swallow). At the foot S releases.
- **From the top**, the grab reach is 1.25m (0.55 elsewhere) and you must
  face back along `-e`; otherwise walking off the platform edge toward the
  ladder would drop you before you came within reach.
- **No gravity and no wall push on a ladder**: every climb line is placed
  0.5m clear of solid boxes, so the server's `resolveBody` never moves you.
- Where they are: up a leg of each pipe rack (x -48 and 10), up the hall's
  north wall beside each pipe bridge (x 42.3 and 68.3), inside the stack (to
  the flue at 14m), the tall workshop's mezzanine, and both cooling towers
  (2.6m basin rim to the 33.5m lip, about 10s, to a grating landing where
  the hut used to be drawn). **The tower top is a 33.5m vantage over the whole
  site.** That is what was asked for, but it is a balance decision, so flag
  it if play says otherwise.

### Standing on the pipes

`pipewalk` boxes (drawn by nothing: the rack or bridge draws the pipes) the
width of each frame. Racks: 6.6..7.6 from where the pipes leave one tower
shell to where they enter the next, or the boiler house wall. Bridges:
8.75..9.82 between the boiler house and hall walls. They stop shots and
cast bake shadow like the pipes they stand for.

### Hollow buildings (`building()` in works.js)

`building(B, openings, wallMat, roofMat)`: four walls cut into boxes around
their openings by `rectsMinus` (in along/height space), a pane in each glazed
opening, a roof slab on top. N and S walls run the full length; W and E run
between them. `steelStair()` builds straight steel flights (risers <= 0.19,
goings 0.25). `rail()` is a 1.1m `handrail`.

- **`handrail` is MOVE_ONLY like glass** (maps.js `MOVE_ONLY`): a collider, not
  in `wallMeshes`, `glass: true` on its rect so the server leaves it out of
  `rayBoxes`. A shot goes between the rails.
- **The boiler house** (x 29..83, z -96..-68, 28m): two boiler casings through
  the middle (to 24m), steel grating galleries at 7.6 / 14 / 21 round an open
  middle with a walkway bridge between the boilers, yellow handrails on every
  edge, two straight flights up the west end (A then B then A, side by side),
  fans and mills on the ground. Window bands are real glazed openings at the
  heights the facade always drew them. Doors: 5.5m roll-up door south, a door
  onto the east pipe rack from the first gallery (west wall), a ground door
  east to the stack corridor, and the flue duct door on the second gallery.
  The roof drawer (`boilerroof`) draws what the old solid box drew outside -
  floor bands, frame columns, corner columns, roof plant - left out wherever
  it would cross a doorway (`LIT_BOILER_DOORS`; keep it in step with `bOps`).
  **The west stairs start 2m further north than first built:** at first the
  rack door opened straight onto the first flight's stairwell.
- **The stack moved from z -96 to z -88**, onto the line of the boiler house's
  east doors, and is hollow: 36 boxes, each the bounding box of a 10-degree
  piece of the ring (r 2.5..3), with the four west pieces cut away for the
  ground doorway (0..3.8) and the flue opening (13.8..17.8). The bounding
  boxes overlap each other (collision only, never drawn) and reach a quarter
  metre inward at the diagonals. The stack prop draws the ring as curved
  panels with RADIAL normals per vertex (flat panels striped like a fan),
  jambs, heads and sills at the doorways, a rim, and platform rings that are
  rings now, not discs. Open to the sky: look up from inside.
  A corridor (ground) and the flue duct (walkable, 14m) run from the boiler
  house's east wall to it; a ladder inside goes from the floor to a landing at
  the flue. Loop: boiler ground, corridor, stack, ladder, duct, second gallery.
- **Intake house**: four pumps and their header, doors north and east.
  **Workshop (78,104)**: racking, a workbench, crates. **Tall workshop
  (100,100)**: a grating mezzanine at 3.2 on a ladder, rails, crates, a lathe.
- Ceiling light panels (`ceilinglights`) under every new roof and gallery.

### Measured

Map 1077 boxes, 8 ladders. Pairwise overlap: 0 new pairs (stack ring pieces
excluded, like `hidden`). Walked by script, every leg "ok": rack ladder (2.8s)
-> along the pipes -> rack door -> down the stairs -> across the ground ->
corridor -> stack -> ladder up (4.9s) -> duct -> second gallery -> up to 21;
down the stack ladder looking down; pipe bridge up and across; tower to 33.5;
mezzanine; intake and workshop doors. Server in Node against the real map:
a shot crosses a void rail and the window bands, stops at a gallery's
underside and at the stack wall; floor under the rack is 7.6; 0 of 3000
spawns inside the boiler house or the stack. MP join: standing on the pipes
and hanging on the stack ladder, no errors. Frame 5.5-6.4ms.
**Build + bake is ~2.4s now** (1.5s vertex bake, 0.7s floor bake): it runs in
slices behind the menu, so it is not felt, but it grows with every surface.
New building surfaces use 3m tessellation, not the cover's 0.75m, which
brought it down from 3.5s.

**Was not done, fixed since:** the boiler house's machines read near black
indoors (the bake only saw sky through the windows). The 2026-11-22 lighting
pass (panel lights, work lamps, eye adaptation) lit them; checked 2026-12-04.
Still true: the flat look has no ladders (the flat look is no longer offered).

## The PAC-9, the overcast, and the edge of the world (2026-11-21)

Jack, after playing Saltline (`Mini games/SALETINE`): "improve my game base
off this, as in the game looks and feel and especially the gun, just use
that gun to replace the rifle if u can, and the graphic and how it took
cared of the boarders are good, but i dont want you to add the bots, thats
a strict no". So: no enemies, no new bots, and per his standing rule nothing
about firing (shoot(), tracers, recoil, spread, sounds, stats) was touched.

**This reverses "Saltline is to be read, not shipped" for ONE thing, at his
request: the rifle IS Saltline's PAC-9.** Saltline has no licence; it is
Claude Fable 5.2's game for Felix Rieseberg (Anthropic), credited in the
README and in drawn.js. Everything else below is technique, written here.

### The rifle (drawn.js, `PAC9`)
- `assets/pac9.bin` (980KB, ~550KB gzipped) is the model's finished geometry,
  read out of the running Saltline once: a copy of its page with
  `window.__vm=e` after `e.name="viewmodel-pac9"`, then an exporter that
  walked the group. 11 meshes: 4 finishes of the gun (anodised, phosphate,
  polymer, matte), the bolt, the tan magazine + brass (one group), the
  stencil markings (a decal with its own PNG in the header), the right hand +
  index finger, the left hand. Quantised: int16 positions per mesh bbox,
  int8 normals, uint16 tints, indexed. `pac9Build` unpacks it.
- **Colours are linear** and go in with `setRGB`; the per-vertex tint is a
  MULTIPLIER (up to ~40 on the gloves), not a colour. The finish shader
  (`pac9Detail`) is Saltline's: object-space noise varies roughness and bumps
  the normal - scuffs on aluminium, turned rings on steel, stipple on
  polymer. Rain was taken out. The brass and glove textures lived on the GPU
  in Saltline and could not be read back, so those two are plain (glove base
  x0.4 stands in for its weave).
- **Placement keeps the tracer honest**: the model sits at `PAC9.at` in the
  rig so its muzzle lands on (0, 0, -0.55) in gun space, which is exactly
  where `muzzleWorld()` (effects.js) starts tracers. effects.js unchanged.
- **The viewmodel lens.** Saltline draws its gun through a second camera at
  54 degrees. Here a weapon may carry `vm` (hip pose, ADS distance, cant,
  `viewFov`); loop.js scales the gun's view-space x and y by
  tan(fov/2)/tan(viewFov/2) - the same picture with one camera. Only the
  PAC-9 has `vm`; every other gun takes `VM_POSE`, the old numbers, and
  `gun.scale` goes back to 1 on a switch (checked).
- **The sight**: Saltline's coated-glass shader with the sky it reflects set
  to ours, and its centre dot removed - the game's own red dot (camera-fixed,
  where the shot goes) sits inside the 65 MOA ring. `aimTop` is the window's
  centre (0.069), so ADS looks through the glass.
- **Hands**: Saltline's gloves replace drawArm for slot 0. `VM_RIGS[0]` maps
  them for `armsFrame`: left hand = the handguard pose, magAt = that plus
  `PAC9.magTrip` (Saltline's own mag-grab pose), mag = the magazine group.
- Until the file loads (or if it fails), slot 0 keeps `drawRifle`.

### The overcast (lighting.js, core.js)
- The bake always lit the site as an overcast sky; the sky is now painted as
  one. **Overcast is brightest at the zenith** (CIE: horizon ~1/3), so the
  gradient runs bright overhead to a grey-blue horizon = `LIT.fogSky`
  (0x9da4a8), with darker cloud masses and a small warm break at `EDGE.sun`.
- **The dome's material colour is x1.8.** r128 takes the fog's hex as linear
  and decodes the sky texture from sRGB, so the same stop came out 0.34 in
  the sky and 0.62 in the haze. At 1.8 they meet, and the far world fades
  INTO the sky instead of sitting on a pale band.
- Haze: `skyFogNear 18, skyFogFar 430` (was 120/640). Outdoors only:
  `skyGain 0.55` on the bake, exposure 0.95, saturation 0.85, contrast 0.32.
  Outdoor slab 0xa9adb0 (indoors unchanged). Grass muted to an olive verge.
- `_litDir` = `EDGE.sun`, 25 degrees up in the south-west: the key only
  lights moving things, so this is longer player shadows, nothing else.
- **Metal reflects the sky outdoors**: `litSkyEnv()` is a PMREM of the
  overcast (bright top, grey horizon, warm sun lobe, dull ground);
  `litLights` swaps `scene.environment` to it in play outdoors and back to
  the hall's room at the menu. This is what makes the gun read as metal.
- Grain used a sine hash on the screen UV that drew a faint lattice over a
  smooth grey sky; it is Hoskins' hash12 on whole pixels now. (A grid you
  still see in the PANE's screenshots is the pane shrinking 1024px to 800 -
  read the canvas itself to judge.)

### The edge of the world (lighting.js, `EDGE`, `litBoundary`, `litFarWorld`)
- The treeline wall is gone outdoors. The boundary is a 3.6m precast wall
  (inner and outer faces, piers every 6m, coping, baked as `concrete`) with
  a palisade to 6.2m (alpha-tested texture, posts, unbaked). The server's
  11m collision wall is unchanged; above 6.2m it is air you cannot pass.
- Past it, ONE unlit mesh with shading baked into vertex colours
  (MeshBasic + fog): fields, tree belts (puff-cluster broadleaf, tiered
  conifers) at r 200-290, three corridors of lattice pylons leaving the
  site with catenary conductors (LineSegments), a town NE with a church and
  two towers, a neighbouring works NW with two banded chimneys, a gas holder
  and tanks, a second station's cooling towers far S, and a hill ring at
  455. Red aviation lights (Points, unfogged) flash in `litFrame`.
- **Roads out, and more town and works** (2026-12-01, Jack: in case either
  becomes a map later; scenery only, in `litFarWorld`): a lit road from the
  EAST gate (z 65) into the town's main street, one from the SOUTH gate
  (x -12) to the neighbouring works' gate, and a yellow-lined bypass round
  the south between them; asphalt with a gravel shoulder, centre dashes,
  lamp posts. The town gains a street grid, blocks of flats with window
  bands, shops with awnings on the main street, a fuel station and a depot
  by the road in, parked cars, a water tower and a market hall. The works
  gains sawtooth-roofed sheds, a row of silos fed by a conveyor gantry,
  stacked containers, tanks, a flare stack, a gantry crane over the yard
  road, a rail spur and a fence. New pieces are kept clear of the old
  works' hall and chimneys.
- Everything is inside ~460m because the camera's far plane is 500 and the
  haze is total by 430, so nothing pops.
- Lit look only; the flat look keeps its walls.

Measured: lit 3.0ms / flat 2.1ms a frame (forced finish), no console errors,
ADS / reload / switching checked in the pane.

### Same day, Jack's follow-ups
- **The LIGHTING row is gone** ("does not make sense"): FLAT was never a
  lighting choice, it swapped in the old arena - on the power station, bare
  grey boxes and a beige wall. core.js forces `SETTINGS.look = 1` after
  loading saved settings, so nobody is left stuck in FLAT; a machine where
  `LIT_OK` fails still falls back by itself. The flat code paths remain.
- **Every gun wears the PAC-9's gloves** (`gloveEveryGun`, drawn.js), placed
  by each gun's own `grip` and `fore`: the right hand keeps its offset from
  the PAC-9 grip [0,-0.1,0.073], the left its offset from the handguard
  bottom [0,-0.021,-0.236] (a drawn gun's fore-end bottom is `fore.y + 0.01`).
  The reload trip is the old one measured from the new spot. Slots 5+ (the
  abilities and the blade) swap their right drawArm too (`HOLD_ARMS`).
  drawArm is only seen until pac9.bin loads.
- **The rifle no longer moves more than the dot.** The lens stretch (vk)
  applies to the resting pose and the model only, not to the motion; and
  `vm.motion` (0.6 on the PAC-9) scales the reload/stance/sprint offsets and
  the kick's ROTATION of the viewmodel, because a gun drawn twice as close
  to the eye swings its sight ~1.5x further for the same angle. gunKick
  itself and the camera's recoil are unchanged.
- **The dosing house** (the 14x12x7 shed at -100,-60 by the cooling towers)
  is hollow: `building()` with a 4m door north toward the towers, a door
  east, window bands, a bunded pair of tanks, two dosing pumps on a header,
  a panel, a bench, ceiling lights. 0 overlaps, 0 of 5000 spawns inside.
  `shedwall` and `bwall` joined `LIT_INDOOR`, which had been drawing a
  keep-clear outline round every wall piece on the floor INSIDE the hollow
  sheds.
- **The other guns, brought up to the PAC-9** ("improve on the model for
  other guns and refer to the rifle"). Three things, in order of effect:
  1. *Finish*: `M_STEEL/M_DARK/M_POLY/M_POLY2/M_TAN/M_WOOD` are now `dmatL`
     materials - dark LINEAR colours and the PAC-9's `pac9Detail` shader
     (kind 0 anodised, 1 steel, 2 polymer). The operator's third-person
     rifle shares them.
  2. *Pose*: every drawn gun returns a `vm` (mountGun copies it to
     WEAPONS[slot].vm): the long guns use the PAC-9's lens (54) set back by
     how far behind the grip their stocks run; the pistols use 64 and sit
     out at arm's length with both hands in view. All have `motion: 0.6`.
  3. *Detail* (helpers `dRail`, `dScrew`, `dKnurl`, `dKnob`, `dDecal`):
     sniper - scope rail, ring caps and screws, knurled objective and
     eyepiece, open flip cap, three turrets, bolt shroud, fluted barrel,
     ported brake, M-LOK slots, trigger and guard, sling cups, butt ribs,
     markings; shotgun - receiver rail, ghost-ring rear and protected post
     with a dot, vented heat shield, a six-shell side saddle (red hulls,
     brass heads), sling loop, loading port, pins, markings; pistols -
     front and rear serrations, barrel hood and extractor, three-dot
     sights, slide stop, takedown and mag release, rail slots, stippled
     panels, magwell, markings; the heavy one adds a ported compensator and
     lightening cuts.
  `built.aimTop` overrides the centreline probe where the highest point on
  the line is not the sight line (the shotgun's ghost ring). Checked by
  projecting the sights at full ADS: shotgun post (0, 0), ring on the same
  line; pistols front/rear within 0.006 NDC of centre.

## The cooling tower tops (2026-11-22)

Jack: "make the full top of the tower and not just a little platform, just
make it like how the top of a real cooling tower would look like". The 1.8m
grating landing is gone. What a real natural-draught shell has up there,
and what is now drawn (`litTowerTop`, lighting.js, from the prop's `rim`):
- the shell's INSIDE face (`litCylIn`: litCyl with normals and winding
  turned round), in its own darker material `towerin` - on the outside
  colour the bake, seeing only sky over the lip, made it nearly white;
- the cap ring (cornice) at the lip;
- an inspection gallery the whole way round: galvanised grating 1.4m wide
  centred on the lip (r = R(33) +/- 0.7), cantilevered both sides on
  brackets every 10 degrees, toe boards, and a yellow two-rail railing on
  each edge; the outer railing has a 1.5m gate where the caged ladder
  arrives (the ladder's own angle, atan2(0.93, 0.36));
- four steady red aviation lights (`redlamp`, MeshBasic over 1 so the bloom
  holds them) and eight lightning rods on the outer rail, with two
  down-conductors running down the outside of the shell beside the ladder;
- down the throat, on the ring beam's top at 5.6m: the cooling deck - a
  dark eliminator floor, 24 radial distribution headers, a ring main and a
  central riser.

Collision (works.js, THE TOWER TOPS): 72 `ringdeck` boxes per tower, each
the bounding box of a 5-degree sector of the annulus (33.3-33.5), and
`ringrail` posts every 0.6m on both edges (1.1m, gaps of 0.52 - a 0.8m body
cannot pass), skipped across the gate. `ringrail` is in MOVE_ONLY (maps.js):
shots pass, players do not. Both draw nothing themselves (LIT_DRAW) and are
left off the site plan. The map went from 1108 to 1570 boxes.

Checked: client - walking inward stops at r 7.46, outward at 8.04, a 600-
degree lap never leaves 33.5, walking out of the gate takes the ladder.
Server - floor 33.5 round the rim (an exact sector seam samples 5.6 for the
bolt's floorUnder, harmless), the throat open to 5.6, a shot passes the
rail and stops on the deck, 210 move packets round the ring, none refused.

**The shotgun's sights went back to flat** the same day ("make the aim flat
like before"): the ghost ring and protected post are gone, the bead is the
sight again (`aimTop: 0.044` given outright - the centreline probe misses a
6mm bead), it aims at the old 0.43m, and `vm.adsPlain` fades its lens out as
it comes up, so the aimed picture is exactly the old one.

## Clutter and wear, first pass (2026-11-22)

From the Saltline comparison: its port carries 7.7 loose objects per 100 m2,
about half turned off the grid; the works carried 0.4 and none. Jack: "Yes,
start it".

- **The kit** (lighting.js, THE CLUTTER KIT; `LIT_KIT` merged into
  LIT_DRAW): drum, drums4 (on a pallet, strapped), ibc, barrier (jersey),
  pallets (stack, each a little off true), palletload (boxed, wrapped,
  strapped), gascage, reel (cable drum, axle along X), skip, van, forklift,
  toolcart, bin, gen, cabin, lighttower. Each is a real box kind with
  collision - cover, and shots stop on it. Paints are `LIT_KIT_MATS`
  (muted on purpose: a drum a year in the weather is not catalogue blue).
- **Turned boxes.** A box may carry `ry` with its footprint `fw` x `fd`:
  the build loop draws it about that footprint and rotates the new vertices
  and normals about the box centre; its collision `w` x `d` is the turned
  footprint's bounding box (a few cm generous at the corners, never short).
  The emitter writes `ry, fw, fd`. Only kit boxes are turned. The grime
  pass skips turned boxes, and kit boxes get no keep-clear outline
  (LIT_INDOOR).
- **Placing** (works.js, CLUTTER AND WEAR): `kit(kind, x, z, ry, h)` refuses
  anything that would overlap an existing box at a shared height and
  prints what it hit, so clusters are written by eye and kept honest.
  Clusters: a contractors' laydown yard SW (cabin, skip, three cable drums,
  pallets, a drum pallet, barrier line, generator cabled to a lighting
  tower, van, gas cage, cones), the dosing house's chemical store, a pipe and
  drum yard north of the boiler house, loading at the boiler house's south
  and west doors (forklift), cable drums in the HV yard, drums and bins at
  the quay and workshops, stock and tool carts along the turbine hall's
  walls with a coned-off job and a hose, and drums on the boiler house
  floor. 72 items, 63 turned, 0 refused.
- **Loose things** (no collision): the `clutter` prop's `items` - cones,
  cable runs, hoses, signs (`LIT_SIGNS`: hv, ppe, chem, nosmk, fork, site;
  canvas-painted and weathered, on posts or flat on a wall), and `oil`
  stains, which litGroundTexture paints into the ground.
- **Ground**: the yard east of the laydown gravel is concrete hardstanding
  now (grass x -19..-5 removed) and the north drum yard has a gravel pad.
- **Wear**: `litFootGrime` lays a black decal strip (alphaMap - read from
  GREEN, so the gradient is white to black) round the foot of every box on
  the floor, 0.55 of its height up to 0.9m. NOTE the name: there was
  already a `litGrime(g, S, n, rnd)` for block textures, and a second
  function declaration of the same name silently replaced it.

Checked: 0 of 4000 server spawns touch a kit box; a shot along the
barrier line stops on the first barrier; frame ~4.5-5ms at the spawn view
(the grime layer is ~0.6ms of it). Not done yet from the comparison list:
rust runs, more signs and painted markings, wet ground and puddles,
dressing the office interiors, ambient sound.

## Jack's six fixes, and two more (2026-11-22)

- **No push on spawning.** Practice spawned at (0, 44), inside the turbine
  hall's corner tower, so collision shoved you out on the first frame.
  `clearSpawnSpot` (session.js) moves the spawn to the nearest point where
  no box stands between the floor and head height within the body's radius
  (rings of 1m, 16 bearings, up to 40m). Spawns now at (-0.7, 43.3), still.
- **The busbars are gone.** Two `busbars` props at z 78 and 94 ran three
  conductors 11.4m up across the whole site, over the offices, connected to
  nothing: leftovers from the old hall, where they hung inside it.
- **The cooling towers are solid, with a way out.** The shell above the ring
  beam had no collision: from the cooling deck you walked through it, and
  shots passed through the whole tower. `towerShell` (works.js) adds bands
  of `towerwall` sector boxes - 72 to the ring in the two bands reachable
  from the deck (inner face at the band's narrowest), 36 above - and a box
  round the central riser. A doorway faces east at deck level (the first
  shell course, drawn with `litCylArc` leaving it out, its reveals and head
  drawn), onto a railed grating landing at 5.6 and a steel stair to the
  basin rim. Checked: inside, the wall stops you at r 9.24; out of the door,
  down the stair, off the basin to the ground. Shots across the shell stop
  on it (a ray EXACTLY on z = tz threads the seam between two sectors - the
  slab test is open at the faces - so test off the seam).
- **The sword is held.** Researched: the handshake grip - handle across the
  palm and through the fist, thumb and forefinger controlling, edge in line
  with the knuckles, the blade continuing the forearm's line. The sword is
  built on the PAC-9 glove's own grip line (`PAC9_GRIP_AXIS`, the line the
  fist closes round), guard at the top of the fist, pommel under the little
  finger, then glove and sword pitched forward together (-0.5 rad) to a
  guard about 30 degrees above the forearm, and rolled on its axis so the
  flat and fuller face you. Its own pose (`WEAPONS[BLADE].vm`).
- **The sword is a LONGSWORD now, held upright** (same day, after the video
  Jack sent - a first-person longsword set for UE4, `tSYZoErN2fA`). Frames
  from it: idle is the sword nearly vertical at the right of the view, flat
  toward you, a wide blade running off the top, a cross guard curving up,
  the hilt low with the hand just under the guard. `buildSword` is a
  two-handed longsword (0.25m grip, 0.98m blade, curved quillons,
  scent-stopper pommel) built with its origin at the upper hand; held with
  pivot turn [0.35, 0, 0.12] and roll 1.5, pose x .2 y -.12 z -.52. The
  existing melee swing (loop.js) sweeps it across as a cut and was left as
  it is. Not done: their second hand on the grip during cuts (the PAC-9
  left glove is posed for a handguard, not a sword grip).
  **Lowered and leaned out** (Jack: "the sword is too up right ... a bit
  lower, as a whole and the angle too, its blocking the sight too much"):
  turn [-0.15, 0, -0.4] roll 1.5, pose x .3 y -.2 z -.5. The hilt sits low
  at the right edge and the blade leans toward the upper right corner,
  clear of the centre. The five cuts start from it unchanged.
  **Edge first, in front** (Jack: "i am slicing with the blade not the
  metal, and the swinging should be swinging infront not at the side").
  The keys only aimed the point and the roll fell wherever the shortest
  turn left it, so most cuts led with the flat. Each key is now a whole
  orientation (`bladeKeyQuats`): blade along its direction, the sword's
  +Y edge turned into the direction of travel there, and the keys are
  slerped. ALWAYS the same edge - choosing whichever edge needed less roll
  put opposite edges on two keys of one strike and it rolled flat-first
  through the middle. The forearm follows only the swing, not the roll.
  The strikes are moved to the middle of the view, arms out, angled across
  the screen (a blade aimed at the camera shrinks to a stub). Measured:
  the edge's share of the tip's motion through each strike is 0.98-1.00.
- **The charged cut** (Jack: "the right click aim should allow me to use a
  charge up swing"). With the blade out right-click no longer zooms: HOLD
  it and the sword is drawn back over the shoulder (SWORD_CUTS' sixth
  entry's first key, trembling when full), RELEASE and it comes down as one
  cut. `HEAVY` (weapons.js) and `MELEE.heavy` (server.js) - keep in step:
  under 250ms it is called off; 35 rising to 85 damage at 1.1s; +0.6m
  reach at full; resets the combo. **The server times the hold itself**
  (`meleeCharge` -> `melee` with `heavy`, 60ms slack, stale after 15s), so
  a client cannot claim a full charge. Left-click does nothing while
  charging; a weapon switch, death or pause drops the charge.
  **Speed (2026-11-23, Jack: "the faster you are when stabbing the more
  damage it deals"):** the stab's damage is multiplied by your horizontal
  speed at release - x1 up to 2 m/s, rising to x1.5 at 13 m/s (a slide).
  Full charge: 85 standing, ~104 blade walk, ~118 blade sprint, 128 max.
  Client uses `me.hv` (`heavySpeedMul`, weapons.js); the server uses its
  own measured `p.vx/p.vz`, capped at 13, so it can't be spoofed.
- **The five cuts are yours anytime** (Jack: "i can do it anytime anywhere
  it doesnt have to be only when i hit someone"): every swing moves the
  chain on, hit or miss, client and server; stop swinging for
  `comboWindowMs` and it restarts. Before, a miss reset it to cut 1.
  `scratchpad/meleeheavy.js` checks both on the server: heavy refused
  without a charge and after a 100ms tap; four misses then a hit lands the
  70 finisher; a 320ms charge then kills.
- **The charged attack is a STAB, charged on the left** (Jack: "the charge
  attack for the sword should be a stab", "charge at the left side and
  stab"). SWORD_CUTS' sixth entry: the charge draws the hilt back on the
  left with the point levelled in across the view, the release drives the
  hand forward to the middle along the line to the dot, holds at full
  reach, recovers. Damage, reach and the server's timing are unchanged.
- **Both hands on the sword** ("add in both hands for the swinging ...
  when using the sword"): the left hand is the right glove reflected
  through the grip's plane - a GROUP with scale.x -1 holding a clone of the
  right glove, because the glove model carries its own rotation and
  flipping its own x left the forearm pointing up out of the fist. It
  hangs from the wrist group like the right (its forearm follows a third
  of a cut) and bladeSwingFrame puts its origin, the fist, on the grip
  0.115m below the right hand every frame. Measured: 0.000mm off the grip
  through all six moves.
- **The left hand lower, the arms whole, the charge on the aim** (Jack:
  "the second hand should not be blocking the screen too much, it should be
  lower", "the main thing is not to make the whole model of the arm be
  shown", "only the elbow is allowed to be bend", "when charging the sword
  should be pointing to the aim"):
  - the left hand is turned 70 degrees round the handle (fist kept on it),
    so its forearm runs down-left instead of up across the view;
  - **Arms: plain glove for the swings, jointed arms for the charge**
    (Jack: "be like the original swing before all this, dont show too much
    arm" - "only for the swing not for the charge"). For rest and the five
    cuts the sword is held by the plain right glove alone: no elbow, no
    upper arm, the hand at its default turn on the grip. While a charge is
    held (`chargeFrom`) and through the stab (`swingCut === HEAVY.cut`)
    both hands are on it with JOINTED ARMS: two-bone IK from the fist to a
    shoulder (+-0.21, -0.38, 0.14 camera space) with the elbow pushed out
    and down; the glove IS the forearm (the PAC-9 glove runs fist to cuff
    ~0.4m), the elbow is its cuff (`ARM.elbowT` 0.40), and the hand turns
    round the handle each frame (analytically, about PAC9_GRIP_AXIS) so the
    forearm points at the IK elbow - no wrist bend. A small elbow joint
    (r 0.064) and an upper arm run toward the shoulder, cut where they
    leave the view (`armClip`) and kept 0.22m off the lens (the near plane
    sliced a tube into a flat slab). `bladeArmsFrame` switches all of it.
    Research behind it: longsword wind-ups are made with the elbows bent
    and out, the cut extends the arms forward through the strike. Tried and
    dropped on the way: a wrist bend ("not the wrist"), sleeves stretched
    off-screen (a cover, not an arm), a separate forearm tube (it kinked).
    Cut 3 finishes low and right. Lesson: in first person every bit of
    arm is screen taken - keep it for the moves that need it.
  - the charge and the stab keys are `'aim'`: the blade laid along the line
    from the hand at that key to 8m down the crosshair (bladeKeyQuats).
    Measured: the blade's line at 8m lands at NDC (0.001, 0.002).

**The range has unlimited ammo and no resupply** (2026-11-22, Jack: "remove
the resupply in training, ammo in training should be unlimited").
`training('infAmmo')` (core.js) is always true off a match, so the magazine
never counts down there; the PRACTICE AMMO settings row is gone (nothing
left to choose). The range's local resupply check (loop.js) is gone, its
ring is hidden off a match, and both plans leave the ring and its legend row
out. A match is unchanged: the server's ammo and resupply rules stand.
Checked: 60 rifle shots on the range leave it at 30/120.

**The red dot and the sight agree under recoil** (2026-11-22, Jack: "the
actual position the bullet lands is suppose to be the same as what is
shown on the scopes aim"). Aimed, the viewmodel still TIPPED with the kick
(15% of the hip rotation, x0.6 motion: ~2 degrees on the PAC-9), so the
sight's window rose off the camera-fixed dot and aimed ~1.8m high at 50m.
loop.js now removes the tip entirely at full ADS on red-dot guns
(`adsTip`); the camera's recoil, the shot, spread and the kick back along
the barrel are untouched, so window, dot and shot rise together. Measured
with gunKick 1 at full ADS: barrel 0.00 degrees off the shot line, the
sight's aim 0.0px from the dot at 50m. **The sniper's open flip cap is
gone** (Jack asked).

## The switchyard rebuilt (2026-11-22)

Jack, with a screenshot of the south-west yard: "why does this look so
empty, where are the wires on top". Fourteen lattice legs held nothing: the
conductors over them were the `busbars` runs taken out that morning because
they also crossed the site over the offices. works.js THE SWITCHYARD and
lighting.js `LIT_PROP.switchyard` now make it a working outdoor yard:
- **Portals**: each leg pair (rows z 78 / 94, x -110..-26 every 14m) has a
  lattice beam across at 12.3-13m; earth peaks on every leg, an earth wire
  along each row.
- **Three phases** (z 82 / 86 / 90) on insulator strings under every beam,
  sagging beam to beam. **Every bay**: disconnector (`hviso`), three-pole
  breaker (`breaker`, poles along z), CTs (`hvct`), each phase dropped from
  the bus and jumpered through and back up.
- **Lines that go somewhere**: IN from the HV compound's corner tower
  (-24, 40; its arms are `HVT_ARMS`, shared with `hvtower`) onto an entry
  beam along the north row; OUT from the west portal to a terminal tower at
  (-150, 86) beyond the wall, and on west on pylons (`litFarWorld`, from the
  prop's `exit`).
- **Ground**: palisade fence (`palisade`, MOVE_ONLY - stops players, not
  shots; drawn by the prop with the boundary's cut-out material, now
  `litPalisadeMat()`), gates to the road (two), the HV strip and the
  laydown yard, DANGER signs, two floodlight `mast`s, two kiosks. The
  laydown barrier line and its sign moved outside the fence.
- **`galv` reads near white under the open sky** - the yard's steel is
  `girder`, like the legs. Flat steel trench covers read as a white stripe
  and were taken out. No keep-clear outlines on the gravel (LIT_INDOOR).
Checked: 0 overlaps among the new boxes; walking - in through the north and
east gates, stopped 0.4m off the fence and by the breakers; the server marks
the fence shots-pass; frame 2.5-5.4ms in the yard. Map 2532 boxes.
- **The five cuts** (Jack: "its the animation of the 5 swinging of the
  sword, i want you to make the swing like the video"). The video's attacks,
  read at 0.05s steps: from the upright guard the sword is drawn back (over
  a shoulder or down to one side), then CUTS in about 0.2s - an arc right
  through the view, both arms extending, the blade leaving the frame -
  holds in the follow-through and comes back up to the guard. Seen: 18.8s
  forehand diagonal, 21.1s left-to-right horizontal, 26.8/32.2s rising cut;
  35-57s is a held blocking guard, 0-4s and 23.6-25s draw/put away.
  `SWORD_CUTS` (drawn.js) is five keyframed cuts, one per combo hit: 1
  forehand diagonal, 2 horizontal, 3 rising, 4 backhand diagonal, 5 the
  finisher straight down from overhead. Each key is [time, hand offset in
  view space, blade direction]; `bladeSwingFrame` (called from loop.js when
  the blade is out, where the generic sine swing `sw` is now zero) moves
  the hand and turns the blade about the grip; the glove hangs from its
  own WRIST group and follows only 35% of the turn, so a downward cut does
  not swing the sleeve up across the view. A cut chained before the last
  one ended starts from where that one had got to. `swingCut` (input.js,
  set at the swing) picks the cut - nothing about damage, reach, timing or
  the hit test changed. Keep blade directions mostly ACROSS the screen: a
  blade pointed at the camera foreshortens to a stub.
  To read a YouTube video's frames: seek the <video>, draw it into a canvas,
  show it as a fixed <img> sized to `innerWidth` (the pane's page is 400 CSS
  px wide - an 800px overlay showed only the left half), and screenshot.
  YouTube's CSP blocks posting frames to the local receiver.
- **The sword and grenade redrawn** (drawn.js `buildSword`,
  `buildFragGrenade`, placed by `holdInGlove`): an arming sword - a blade
  tapering in width and thickness, flattened-diamond section, fullers, a
  cross guard with finials, a leather grip with risers and ferrules, a wheel
  pommel; and a modern frag - a 64mm olive steel sphere, yellow band,
  stencil, fuze, spoon down the side, clip, pin and ring. The THROWN grenade
  (effects.js makeGrenadeMesh) is the same model at 1.6x, visual only.
- **The boilers are furnaces you can enter.** The two solid 11x14x24 blocks
  are `building()`s of `boilerwall` with a door at the foot of the side
  facing the walkway, drawn by the `boiler` prop (`litBoiler`): lagged
  casing, buckstays every 3m, nine burners on the front, inspection ports,
  soot blowers, the steam drum on saddles with risers, four downcomers,
  main steam leads, a nameplate; inside, tube walls (`tubewall`: NOT
  litPatch'd - the lit look replaces lighting, emissive included, and the
  bake sees nothing in a closed box - a plain material with an emissive copy
  of its texture), burner throats glowing, platens under the roof, an ash
  floor, a work lamp. Feed pumps, a panel and instrument racks on the floor.
- **Signs on their walls**, not in front of them (the hall's hard-hat sign
  stood 0.8m off its wall; the forklift sign faced into the boiler house).
- **The site cabin is indoors**: a hollow 3.2 x 9.8m office cabin, door and
  windows toward the yard, desks, plan chest, lockers, a kettle bench, a
  ceiling light.
- **Faster with the sword**: `MOVE_SPD.bladeMul` 1.25 (walk 7.0, sprint 10.5,
  zone sprint 15 - inside the server's 20 m/s MOVE.maxSpeed).

Map: 2441 boxes (714 tower-wall sectors). 0 of 4000 server spawns inside
anything. Frame time: the pane measured ~10ms at every spot - and the
previous commit, run beside it in a worktree, measured the same, so that
is the pane's state (hidden), not this work. **Two lessons:** a `const`
touched at the top level before its declaration in the same file kills the
whole script (TDZ) - LIT_PROP, LIT_NOGRIME here; and close any other game
tab (Saltline) before timing anything.

## Lighting that makes sense (2026-11-22)

Jack: "look into the game and see the lighting, fix all the lighting that
does not make sense ... the lighting inside the main building, there isnt
any light but the whole building is very bright ... mabey its the roof not
real ... doesnt block the light comming from on top". Toured 16 spots:
- **The hall's roof was not real to the bake.** It is a `roofRect` (stops
  bullets, not players), and `litContext` only took boxes as occluders, so
  the hall was baked as open sky. The roof slab is an occluder now LESS its
  rooflight strips (`litRooflights`, the same 5m strips every 12m hallroof
  draws), and those strips are drawn on the UNDERSIDE too, glowing, so the
  daylight comes from glazing you can see.
- **No fitting lit anything.** Every `ceilinglights` panel and the new
  hall `highbay` lamps (works.js, every 12m at HH-1.2) are area lights in
  the bake (`litPanelLights` -> ctx.panels, six floats each; summed in
  `litDirect`). Office panels are binned into 4.8m cells, radiance scaled
  by how much of the cell is panel - hundreds of separate lights would be
  hundreds of shadow rays a point. Each boiler's work lamp is one too.
  `LIT.panelL 3.6, highbayL 90, worklampL 60, panelRGB` warm white. 322
  lights on works; the bake finishes ~7s after load (behind the menu).
- **Moving things are lit by where you stand** (`litDynamicLight`, in
  `litFrame`): every 6 frames `litDirect` at the camera against the
  brightest open ground sets the fill (hemi), and a ray toward the sun
  (`litBlocked`) whether the key can reach you; both ease. They are global
  lights, so other players are lit by where YOU stand.
- **Eye adaptation**: exposure rises indoors (up to `adaptMax` 1.9x,
  `adaptRate` 0.025 a frame) from that same measurement, so a lit room
  reads as lit (it is a fifth of the yard's light) and the door back out is
  bright.
- The furnace tube walls glow more (emissive 0.95/0.66/0.46); the office's
  ground-floor tiles are lighter (it shares the darkened outdoor slab).
- Measured floor light: yard ~3, hall ~1.4, office ~0.6, under the boiler
  house galleries ~0.15 (it gets exposure). Frame 6.4ms.
- A "shade" found in the open at (-30, 80) was real: a 13m lamp post's
  shadow. Check what blocks before calling a sun test wrong.

## The hall roof is walkable (2026-11-22)

Jack: "i want to be able to stand on the roof". The turbine hall's roof was
a `roofRect` only (stops bullets, not players). works.js THE HALL ROOF adds
a deck: the slab as `hallroof` boxes (HH+0.05..HH+0.6 = 16.6 top; drawn by
the hallroof prop, so LIT_DRAW draws nothing, LIT_UNDER null, off the plan)
split round the rooflight strips, which are `glass` boxes flush with the
deck - you stand on them, shots pass them, daylight passes them (glass is
MOVE_ONLY, so out of the bake's occluders and the roofRect still stops
shots from above). A rail 0.3m in from every edge, open 1.6m where each
ladder arrives; ladders up the west wall at z -40 (by the HV yard) and the
south wall at x 40 (by the road). Checked: climb, top-out at 16.6, walk
over a rooflight without dropping, rails stop you at the north and west
edges; server floorUnder 16.6 everywhere on it. (Testing note: `vetMove`
RETURNS the accepted position, it does not move `p`; feed packets at a
real running speed or the budget clips them.)

## The rest of the Saltline list (2026-11-23)

- **Rust runs** (`litRust`, lighting.js): decal strips on outdoor walls
  (`LIT_RUSTY` kinds), MULTIPLY-blended (white = untouched; needs
  `premultipliedAlpha`, `toneMapped: false`, `fog: false`), seeded.
- **Markings**: paint kinds `zebra`, `arrow`, `keep` in `litMarksTexture`;
  works.js `PAINT_MORE` places crossings at doors, SLOW text, lane arrows,
  keep-clear boxes at the hall's west doors and the switchyard gate.
- **Signs**: `assembly`, `ear`, `exit`, `slow` added to `LIT_SIGNS`.
- **Puddles**: 46 `puddle` clutter items (works.js THE WET GROUND, out of
  every `building()` footprint via `BUILT`, 0.8m off any box), painted into
  the ground texture: damp margin, sky-grey water, sheen.
- **Offices dressed**: chairs at every desk and the meeting table, filing
  cabinets, a printer, a water cooler, plants on all three floors
  (`place` refuses overlaps; 128 placed, 0 refused). Drawers in lighting.js.
- **Ambience** (hud.js `ambience`, `Sfx.amb`/`ambOne`): gusting wind under
  the sky, room tone under a roof or raised slab, and every 7-18s a distant
  gull, birds, a steel clank or a vent hiss.
- **Map card picture**: `drawMapThumb` shows `assets/map-<id>.jpg` when it
  exists (works: `assets/map-works.jpg`), the drawn plan otherwise.
- **Lights in the world**: 20 post-top `lamppost`s along the roads (works.js
  LAMP POSTS, refused where they would stand in something) and the
  switchyard's floodlight `mast`s are area lights in the bake
  (`litPanelLights`, `LIT.postL` 45, `LIT.mastL` 70).
- Checked in the browser after Jack asked: no errors (the one 404 is the
  map picture until it is saved); zebra stripes run WITH the traffic (first
  cut had them across); puddles lightened to read as water, not holes; rust
  softened; office chairs on a desk's north side are `chairn` (back to the
  north) so every chair faces its desk. Frame ~1.4ms at a roadside view.

## The turbine hall, fitted out (2026-11-23)

From Jack's indoors brief (catwalks, bridges, railings, generators, pipes,
control room) and his "Inside a power station" picture
(`Crinsome x/Pictures/Inner power station pics`). works.js THE TURBINE
HALL, FITTED OUT; drawers in lighting.js.
- A **catwalk** along each long wall at 6.4m (z +-57..59, x 9.5..103), and
  two **bridges** across the hall at x 20 and x 92 joining them. Rails on
  every open edge (MOVE_ONLY handrail); the catwalk ends are left open
  (Jack: the end rail blocked the way). The control room's stair now starts
  1.4m off the west wall (x 7.7..11.9, stairwell x 7.5..12, north console
  shortened to x 13.6) so there is room to step onto it.
  **Stairs (2026-11-23, Jack: they were hidden in the wall / corner towers):**
  two flights per catwalk come straight off its open edge, square to the
  walk, down into the hall at x 24..25.6 and x 86.4..88 (foot at z +-48.75),
  rail open at each stair head; `stringers` prop draws their side channels
  and handrails. Walked: floor to 6.4 on the x 87 flight.
- **The centre generator (2026-11-23, Jack's vertical-generator photo):** the
  `reactor` prop at (56,0) is a vertical generator now: dark ribbed stator
  drum (same r3.1/7m collision) with access hatches facing the stairs, an
  upper bracket (hub, arms, square frame on four columns - the columns are
  `hidden` boxes), the exciter on top, oil pipes, and a `gencooler` box on
  each flank (z +-2.9..4.3, to 5.4m). The plinth (r11, 2.4) has a yellow
  ring rail (`ringrail` posts at r10.45, drawn by the prop) open at two real
  concrete stairs west and east (13 risers, replacing the old block steps).
  Materials `stator` / `spider` in LIT_KIT_MATS. Walked: floor to deck.
- **Yellow rails** round both turbine decks (x 43..69), open at their steps.
- The hall's `machine` boxes are now `condenser` (twin silver shells, blue
  water boxes, on a frame) and `pumpset` (blue motor, yellow coupling guard,
  pump casing), via `hallKind` in the copy loop.
- **Cooling water**: a green riser on each pump and a drop into each
  condenser (`cwpipe`, collision), joined by a run at 9m (`cwruns` prop,
  out of reach). `P_LATE` carries props written before `P` exists.
- **Generators are blue** (`genblue`); the control rooms show glowing
  screens behind their glass (`screenglow`); yellow walkways at x 25/87.
**The generator room** (works.js THE GENERATOR ROOM, 2026-11-23): a 40 x
22 x 12m clad house at x 10..50, z 74..96, across the south road from the
hall's south door (roll-up door north, doors east and west, high windows).
Two `genset`s (blue drum on a plinth, 14 x 3.6 x 4m), an exciter cubicle, a
mezzanine at 4m along the back wall on a steel stair with switchgear
under it, cooling water dropping into each set from a 9m main, a duct,
cable trays and wall fans (`genroom` prop), high-bays, and a `plate`
(chequer plate) ground zone. `GROUND_MORE` adds ground zones from later
sections; props from sections after `P` exists go straight into `P`.
Walked: in at the doors, up the stair, stopped by the rail and the sets.
**The substation room** (works.js THE SUBSTATION ROOM): a closed 26 x 13 x
7m house at x -52..-26, z 51..64 between the HV compound and the switchyard
road. Two transformers in bays split by a blast wall, switchgear along the
back (kept clear of both doors - the first cut stood in the transformer
door), a control panel island, cable trays with cables dropping (across,
then straight down) to every piece (`subroom` prop), louvres, keep-clear
hatching, DANGER signs. The site plan no longer draws ROOF glazing
(glass above 12m): the hall's rooflights were blue stripes across it.
Jack asked where the rooms are in the turbine hall: he expects the
indoor rooms INSIDE the hall building, not as separate houses - settle
that with him before building more.
Jack chose to keep both: the houses outside stay, and the hall got rooms
of its own:
- **The control room** (THE CONTROL ROOM; **removed 2026-11-30**, Jack: "the office
  at around E5 remove that completely" - the east control room replaces it): the hall's west control block
  (x 6..22, z -6..6) is skipped in the copy loop and built hollow, two
  storeys under the x 20 bridge (roof 6.1): shift office below (desks,
  chairs, filing, printer, cooler, tiled floor), a stair along the north
  wall up to a control room at 3.0m glazed all round from 3.9m - a U of
  `console`s with screens and an emergency stop, chairs, relay panels,
  the supervisor's desk.
- **The hall office, level two** (THE HALL OFFICE): Jack: "bottom right of
  the room looking from the map ... at level two" = the hall's south-east
  corner. A 10 x 10m office on the corner block, its floor at the
  catwalk's 6.4m on a `core` base, glazed north and west, a door in the
  west wall off a landing at the end of the south catwalk (that catwalk's
  rail stops at x 101). Desks, chairs, manager's desk, meeting table,
  filing, a plant. Walked: catwalk to landing to the far wall.
- **The generators redone** ("the generator ... looks very bad"): the
  hall's turbine generators are a ribbed blue stator drum on a sole plate
  with domed end shields, bearing housings, a finned cooler, lugs and a
  nameplate (collision still the map's steps, within ~0.1m, above deck
  reach); the generator-room `genset`s have a steel skid with a hazard
  edge, ribbed stator, short end shields, bearing pedestals, shaft and
  coupling, an exciter housing, a side terminal box with cables, a finned
  cooler, lugs, a nameplate.
- **The maintenance workshop** (THE MAINTENANCE WORKSHOP): an enclosed
  shop in the hall's north-east corner (x 88..109, z -44..-27, 4.5m),
  roll-up door west, a door north, windows. Benches under a pegboard of
  tools (`pegboard` prop), red tool chests, a pillar drill, a welding bay
  behind orange screens with its set, a bench and gas bottles, a spare
  turbine rotor on yellow stands in keep-clear hatching, spares on
  pallets, a drum pallet, a tool cart, tall storage cabinets. NOTE: kit()
  is defined far down works.js (its KIT and CL consts with it), so the
  hall sections place kit kinds with plain box() calls.
- **The service tunnels** (THE SERVICE TUNNELS): the floor cannot go below
  0, so they are cut-and-cover culverts at ground level behind the boiler
  house: corridor A (x 24..66, inner z -111..-107.4), a junction room (x
  66..74, door south toward the boiler house), corridor B offset 4m (x
  74..112) so no line runs the length. `tpipe` (two lagged pipes on
  saddles, collision) narrows each to ~2.2m; the `tunnel` prop draws cable
  trays, roof fans, bulkheads, red emergency lights, maintenance doors;
  a drain (`trench` paint); bulkheads are dim bake lights (`LIT.tunnelL`).
- **The store** (THE STORE): the hall's north-west corner (x 3..28, z
  -43.5..-28, 5m), roll-up door south, door east. `racking` (blue uprights,
  orange beams, seeded pallets of boxes and drums on three levels, 4.2m),
  a 20ft `container`, drums, an IBC, gas bottles, a spare motor, cable
  drums, pallets, a tool cart, `shelving` of supplies. The hall's painted
  walkways now stop short of the store and the workshop.
Every room in Jack's indoors brief is now built.

From Jack's photographs (`Crinsome x/Pictures/Inner power station pics`,
2026-11-23): each turbine is now TWO casings in line (HP and LP, silver,
ribbed, bolted joints, a coupling between) with crossover pipes arching
from one to the other ("make this two be two turbine"); the control room's
west wall is a `mimic` wall (canvas `litMimicTexture`: teal panels, plant
schematic, lamps, switches, gauges, screens); the substation room's gear
is `mvpanel` switchgear (canvas `litSwitchFaceTexture`, faces north) and
`drytx` transformers (green finned tanks in steel bund trays, cable boots),
with a blue `epoxy` walkway (a ground kind).

## The working plant (2026-11-30, PLAN-new-map.md)

Jack's saved plan, done in one pass. works.js THE WORKING PLANT (and THE
HALL'S LEFTOVERS, THE EAST CONTROL ROOM, the boiler house block, the
offices); drawers in lighting.js THE WORKING PLANT.
- **The chain, as a coal station runs it.** A1: a COAL YARD on the old drum
  yard (x -8..22, z -110..-86): two stockpiles of three 1.6m `coal` tiers
  (drawn raked in 0.35, inside a body's radius), a stacker-reclaimer
  (`reclaimer` + the `stacker` prop, a `hidden` turret box), belts, a
  TRANSFER TOWER (x 11..20, z -82..-74, switch-back stair to 7.6) and a
  walkable CONVEYOR GALLERY up to the boiler house's 14m gallery (stair
  0.188/0.273, every piece a box at its tread's height: `galleryc` draws
  nothing, the `conveyorgallery` prop draws the sloping skin). A2: the gas
  leaves the boiler house's east wall at 25.4..27.4 (`flueduct`), crosses
  north of the stack to the FILTER HOUSE (`esp`, x 101..115, z -100..-78,
  casing 6..27.4 on `column` legs, six hoppers = two `hidden` steps each),
  drops into the ID FAN HOUSE and goes along a duct at 4m into the stack.
  The old 14m duct to the stack is the access gallery it can honestly be.
  A3: an intake CHANNEL along the south wall (x 20..119, z 111.5..119),
  culvert under the wall, band screens, the pumps' suction pipes; the river
  is outside (litPerimeter). A4: cooling water inside the hall (`cwmains`:
  supply in through the south wall at x 52.5 down both sides into all four
  condensers, risers into return mains on the outer column lines, a north
  header at 11.2 because it crosses the x 20 bridge, out at the north-west
  corner), the `cwrack` to the east tower, channels from both basins
  (`drumEdge` keeps them off the basin's collision) into a CW PUMP HOUSE
  between the towers and back up onto the rack. A5: an OIL COMPOUND
  (x -115..-50, z 98.4..119): three `oiltank`s in `bund`s, an `oilpipe`
  header on supports, a pump house, the pipeline, a palisade (`fence` prop).
- **`water` is MOVE_ONLY** (maps.js): a channel's water stops a player and
  not a shot, 8m tall so nothing can mantle onto it, collider-only in
  world.js (not in wallMeshes). Rails on the kerbs are the stop you see.
- **Gates (B6)**: `GATES` / the `gates` prop. litBoundary takes gaps and
  leaves them out of the drawn wall; the collision wall is unchanged, so
  both stay shut. Main gate east (z 61.3..68.7): sliding gate, barrier,
  hut, POWER OI monolith (`brandsign`), lights, `cctv`. Service gate south
  (x -16.4..-7.6): gate, barrier, `weighbridge`, hut, a road painted in.
- **Outside the fence (B8)**: `litPerimeter` - a perimeter road, a light
  and a camera on poles every 24m, the river south of the road.
- **The hall (C9)**: the corner blocks are ELECTRICAL ROOMS (`mvpanels` /
  `mvpanel`, `drytx`, a panel, `subroom` trays); the feedwater tanks stand
  on 3.2m `deck` plinths (lifted in the copy loop; `tank` vents to 16 when
  raised) with stairs toward the middle; the end-wall cabinet rows are
  MCCs facing into the hall (`mcce` / `mccw`); the east control block is
  gone and an EAST CONTROL ROOM stands at 6.4 off the x 92 bridge (its rail
  is cut there), on columns over two switchgear lineups. The four floating
  pieces are fixed (tunnel portals run to the roof; the dosing header sits
  on its pumps).
- **The boiler house (D11-12)**: `fan`, `coalmill` (two), `feeder`,
  `pumpset`, `airheater`; fuel pipes (`pfpipe` collision on the first
  gallery, the `pfpipes` prop above); a platform off every gallery to each
  boiler's front, railed clear of the burners, ladders between them
  offset so each lands on a floor, a ladder up through the first gallery
  in the north-east corner; high-bays under the roof and short ones under
  every gallery (`short`: half the light); `bhoverhead` (flue ducts, the
  steam header on hangers, above 25.1), `bhwalls` (BAY 1..8, BOILER 1/2,
  fire points). The steam leads that come down through the south galleries
  are `hidden` collision now.
- **The office (D13)**: branded (now HAAVK, see below; it was POWER OI). Lit letters
  on the roofline, decals, logo wall, fins and spandrel panels (skipped over
  the doors), louvres, flags, a canopy, roof plant behind a screen; inside,
  speed gates, a PPE rack, drawing desks and plan chests, glass managers'
  offices, a training room, a break room with a kitchenette and lockers,
  boards and screens (`boards`), carpet tiles (`carpettile`) and a ceiling
  grid (LIT_UNDER.slab = `ceilgrid`). `OFFICE_CLUSTERS(s)` says which desk
  clusters each floor keeps. Outside: a car park (`bays` paint, `car` kit),
  `planterbox`es (not `planter`: the desert town has one), trees whose
  crowns start at 4.2, flagpoles.
- **Roofs (D14)**: plant and vents on the hall deck, the generator room's
  roof walkable (rail, a ladder up its west wall), `roofdetail` gutters and
  downpipes (skipped at doors and ladders).
- Site-plan text paint can carry `plan: false` (road words like STOP).
- **Checked**: every new box against every box: 0 overlaps bar the steam
  leads' `hidden` boxes through the gallery floors (by design); every drawer
  and new material run offline against the real map (no exceptions, no NaN);
  a reachability flood (0.25m grid, stairs only) reaches the transfer tower,
  the gallery, the boiler platforms, the east control room, all three office
  floors, the plinths, the rooms. **Not checked in a browser** (Jack's rule:
  only when he asks): how it all looks, the bake time, the frame cost.
  Map 3991 boxes.
- **The booth's view (same day, Jack's screenshot: "i need to see the full
  view of the engine")**: the east-side cooling-water mains run at 12.6, over
  the booth's window head (eye 8.1); the hall column at (82, 0) that stood
  dead in front of its glass is gone. A ray test from the booth's eye to the
  generator finds no solid box in the way. Map 3920 boxes.

## No passing through walls at speed (2026-11-30)

Jack: "i will be able to glitch through when my speed is too fast". The
frame's whole move was made at once and the walls pushed you back only
afterwards; at dash speed (20 m/s) a frame (dt is capped at 0.05) is up to a
metre, more than a wall is thick, so the centre landed past the wall's middle
and the push threw you out of the far side. `moveInSteps()` (loop.js) now cuts
a move into steps of at most `MOVE_STEP` 0.15m (under the 0.4m radius) and
runs `wallPush()` after each, so the centre never gets inside a wall. Walking,
rolls, dashes, slides and TxF's flight all move this way. Measured: 55 dashes
into 40 thin walls at 20fps - old code through all 55, new code through 0.

Up and down too (2026-12-01, Jack: "i can go through objects from up and
down when my speed is too fast"): a fast fall moved the feet past a thin
floor's top in one frame, so the ground test (tops under the feet) missed it.
`movePlayer()` and `txfFlyStep()` now keep the feet height from the start of
the frame (`feet0`): any top between the old and new feet counts as ground,
and a head bump counts any underside the head crossed this frame. Measured on
the range: 90 m/s drops onto 12 roof slabs (0.4m thick) all land on top; a
60 m/s rise into the works boiler-house slab stops the head under it.

## Far cooling towers gone (2026-12-02)

Jack: "the power station map there is a big cooling tower at the
background, i want you to just remove that and add abit of trees there".
The second station's two cooling towers far to the south (`litFarWorld`,
r 400-415, az 3.55-3.68) are gone; two short tree belts (the same
`trees()` the field belts use) stand there instead. The site's own two
cooling towers are untouched.

Then: "for that side facing the cooling tower originally i want you to add
big mountain there". `litMountains()` (lighting.js, called from
`litFarWorld`) draws three ranges across the south (az ~2.6-4.75): a
forested front ridge at 410m (to ~78m), the main range at 440m with snow
peaks (to ~190m, the highest where the towers stood) and a paler range at
470m (to ~230m). One unlit vertex-coloured mesh, `EDGE_MOUNT`, fixed in
the world like the rest of the far scenery (Jack asked for that after first
seeing it ride with the camera); the camera's far plane went 500 -> 700
(core.js) so it is in reach from every corner. It is unfogged (fog ends at
430m) with the haze painted into the colours, thickest at the foot.

## Haavk sign and the Oasis outline (2026-12-02)

- **The office brand is HAAVK** (Jack: the Power Station is Haavk's in the
  story; it was POWER OI). `litBrandTexture` draws a blue (#59b7ff, the story
  pages' Haavk colour) hexagon-and-chevrons mark, our own drawing, and HAAVK
  in spaced white capitals on graphite; the monolith's `navy` paint is
  graphite now; the site-plan drawing and the safety board say HAAVK.
- **Oasis Town's plans have no square** (Jack: "yes, outline"). The M site
  plan draws the town's outline (each `bounds` rect filled 2px larger in
  `PLAN.edge`, then paper over them), clips the grid to it and skips the
  square frame; the corner map darkens everything outside the outline
  (even-odd fill) instead of stroking the square.

## The training statue (2026-12-02, PLAN-training-statue.md)

`statue.js` (after txf.js): a 3x stone soldier on the capacitor yard's
control block (-62, 0, top 4.5), practice range only, 1000 HP. It rides in
`localBots` with `y`/`s`; damage paths place targets with `botY`/`botS`/
`botHitZone` (weapons.js; a bot is base 0, scale 1, so bots are unchanged).
Its `hp` is a setter (statueDamage): at 0 it sets `alive` false before any
caller's kill branch, crumbles to rubble and rebuilds after 3 s; `x`/`z`
ignore writes. Board over it: HP, DPS, total, hits, time to kill; damage
numbers pop. 5 s without a hit resets it. Checked on the range: rifle,
blast, fire, crumble/rebuild, idle reset, no kill counted.

## Hall shutters and tower ladders (2026-12-03)

- **The turbine hall's four doors are 8m tall now** (a `cladding` lintel
  from 8 to 16 over each), and each wears its lockdown blast shutter
  RAISED (works.js THE LOCKDOWN SHUTTERS, `HALL_DOORS`; lighting.js
  `blastdoors`): guide rails with hazard feet, a headbox, the ribbed plate
  with a hazard band hung in front of the lintel, red lamps both sides.
  Drawn only (8m up, out of reach); the slam and the crush are the mission's
  to build (PLAN-power-station-mission.md).
- **Both cooling towers' caged ladders are on the back** (north, toward the
  boundary; Jack: "move the ladder behind"): `TLX/TLZ` -0.36/-0.93, the
  rim gate `gateA` the same way, and the drawer reads the gate from the prop.

## The multiplayer lobby and parties (2026-12-03, PLAN-multiplayer-lobby.md)

- **Parties** live on the server's `/party` socket.io namespace (server.js
  Parties), never in a room: a party is you and one friend (`PARTY.max` 2).
  Everyone opening the lobby gets one with a 5-letter code; `?party=CODE`
  or JOIN A FRIEND joins it. QUICK PLAY is a READY (`pready`); all ready
  starts a search that every second looks for a room with people and seats
  for the whole party, and after `PARTY.searchMs` (15s) opens a new room.
  `pgo {room}` tells every member, who then join the usual way (joinRoom ->
  connectMP auth.room), so the room code is untouched. Create / join-by-code
  / the room list send the party too (`pgoto`). The party socket stays up
  through a match. Leaving: the other goes back to solo, code still works.
- **The screens** (index.html #lobby, party.js, style.css `.mpl-*`): MAIN
  (party panel left, both operators on the podium with name tags, + INVITE
  in the empty slot, the big QUICK PLAY bottom-right), SEARCH (timer at the
  top, CREATE ROOM top-right, CANCEL), CREATE (map, mode - Mission is
  "coming soon" - join by code, open rooms). `lobbyFrame` (from the menu
  branch of loop()) places the friend's operator, the tags and + INVITE by
  projecting podium points. `showScreen` hides #banner, so "WAITING FOR AN
  OPPONENT" only shows inside a room.
- Checked with two tabs: link join, both on the podium, ready-up, search,
  both landed in one room, party kept after the match, leaving -> solo.
- **Same day, Jack's fixes:** this page IS your room, so the create-room
  screen (and its join-by-code and room list) is GONE. Instead, MODE / MAP /
  AGENT cards sit over QUICK PLAY: mode and map are the party LEADER's (the
  first member; `psettings`, carried in the party view; the friend's cards
  say "Set by the party leader"), Mission shows locked; agent is your own
  (`pinfo`). Quick Play searches rooms on the leader's map and opens new
  rooms on it. Two podiums in the lobby (`lobbyPodiums`: yours moves left,
  a clone stands right with + INVITE over it, both scaled 0.54), and the
  lobby camera stands further back (`POD.back/up/lookX`). The spare
  platform behind in the menu set (world.js) is removed.

## 德穆兰, the sixth agent (2026-12-03, PLAN-characters.md section 9)

Agent id `desmoulins` (AGENTS name DESMOULINS). Rules in robots.js `DMS`
(shared), client `dm.js` (after txf.js), server handlers beside Salvo's.
- **Passive, danger sense**: the server's `dangerTick` (from tickRobots,
  every `DMS.danger.tickMs`) sends her alone `danger` [{x,z,ad}]: anyone
  within 80m with a clear line (`lineClear`) whose aim ray (his yaw/pitch
  from `state`) passes within 0.8m of her chest or head. The client lights
  the screen edge on that side (`#dmDanger`), deeper when `ad` (the state
  packet now carries `ad`, ADS > 0.5). Unit-tested against a mock room.
- **V threat display**: client-side, 20s / 40s from activation; red
  brackets on enemies she can see (raycast to wallMeshes, not through
  smoke); `dmConeMul` in `currentCone` (x0.6), `dmAdsMoveMul` in the move
  speed (x1.25 while aiming); V again steps `dmZoom` 2x, 4x, off (divides
  the target FOV in loop.js).
- **G seeker bomb car**: robot kind `car` (wire `c`), `stepCar`: nearest
  enemy within 40m, `carSteer` (the dog's path-finding, else straight with
  small deflections), locks at 1m, 1s fuse, `dmBlast` 40 in 3m (cover
  blocks). 20 HP, shootable (`robotHitT`). 2 charges, 60s each
  (`dmcar`, `p.carShots`).
- **X strike call**: `dmpulse` shows everyone within 80m for 8s (her client
  marks them with TxF's `txf.seen`, so they show through walls and on the
  map); `dmstrike` sends robot kind `strike` (wire `x`) at the shown enemy
  nearest her aim: spawned 45m above, homes in at 32 m/s, 60 in 3m, stops on
  cover overhead. 2 missiles; 60s after the second or when the 8s end.
- Look: `OP_LOOKS.desmoulins` + a head block in makeOperator (silver bob
  with bangs, violet eyes, collar, steel front plate, twin mag pouches,
  shoulder pads, drop-leg holster), darker than the sheet so the menu's
  spotlight does not wash it white. Car and strike models in dm.js. HUD
  tiles use stand-in icons (cd-sensor / cd-drone / cd-pulse).
- Checked on the range: threat brackets and zoom steps, the car (40 on a
  target 14m away), two strikes on one target (120). In a match: car and
  pulse through the server.
- **Same day, Jack's changes:** each strike CALL drops 3 bombs of 40
  (`DMS.strike.perCall`, each `stagger` 5m higher and `spread` 1.2m off, so
  they land one after another; 120 a call, still 2 calls); everyone the
  pulse shows wears a pulsing crimson X over the head, through walls
  (`dmXFrame`, from the `dmseen` list / `dm.localSeen`); the V zoom eases
  (`dm.zoomCur`, ~0.3s) instead of jumping. Checked on the range: 2 X
  labels, 3 bombs, 120 on the target, zoom 1 -> 1.42 -> 1.66 -> ... -> 2.
- **The car is THROWN** (Jack: "she throws it out instead of purely summoning
  it"): `dmcar` carries her aim; the car starts at her hand with
  `throwV` 11 along the aim + `throwUp` 3, flies under `gravity` 18
  (`carFly`: a wall stops its run, it lands on the ground or on a top it
  meets, `carland` fx), then drives. Landed on a raised top it cannot drive
  off: it waits there and locks on anyone within lockR+1.5. The model is
  rebuilt from Jack's picture (orange body, mecanum rollers, camera and red
  lights); the X labels are blue.
- **The car is HELD first** (Jack: "it should be equipped than thrown out"):
  G puts it in her right glove (WEAPONS slot `BOMBCAR`, kind `bombcar`,
  appended after TxF's kit; `dmCarEquip`, G again puts it away), the click
  throws it (input.js shoot -> `dmCarKey`, which now returns true on a
  throw) and her main gun comes back. `agentHas` allows the slot for an
  agent whose g is 'car'; `abilitySpent` reads `dmCarHave`, so a spent car
  is refused. The charge is counted locally in a match too until the
  server's timers arrive. Viewmodel: `makeCarMesh` at 0.2 on the palm
  (`dmGlove`, hooked into gloveEveryGun). Car blast now **35** (Jack).
  Checked on the range: G equips, the click throws and swaps back, one
  charge left, the car took 35 off a target.
- **V brackets keep one size on screen** (Jack: "the label for detection
  should be constantly as big"): built round their middle, scaled each frame
  by depth along the view and the V zoom's fov (`DM_BR_REF` 10m = the size
  a person is at 10m), drawn over walls and fog-free, and blue (MARK_DM)
  like the rest of her detection. Checked: 87px tall at 5, 20, 60 and 117m,
  turned and at 4x.

## Air momentum (2026-11-29)

Jack: "when i run and jump in the air i can stop when ever i want, there
should be velocity". Off the ground (and not in a roll, dash or slide) the
velocity no longer eases to the keys at the ground rate: `AIR.steer` 2.5 while
a key is held (about 0.4s to turn a jump round) and `AIR.drag` 0.25 with no
keys, instead of `COAST_RATE` 28 (stopped in about a tenth of a second).
Measured with movePlayer at 60fps: a sprint jump at 8.4 m/s with the keys let
go just after take-off is still doing 6.8 at landing and covers 6.6m (7.3m
holding forward). Ground movement is unchanged.

## Fall damage (2026-11-27)

Jack: safe up to 5m, then 10 a metre (so ~15m is lethal from full).
- **The server decides** (`FALL`, `trackFall`, `groundAt` in server.js): from
  each accepted position it keeps the highest point since you last stood on
  something (`groundAt` tests the feet CIRCLE, 0.3m, like the client's
  `touches`, so stair treads and crate edges count as ground), and on landing
  the drop is peak minus here. It sends the victim `fell {dmg, h}`.
- The client says what restarts the count, in the state packet's `fl`:
  1 ladder or mantle, 2 Blast's air dash or his double jump (held 150ms so a
  packet carries it), 4 a landing roll queued. **Aseed's landing roll halves
  it** (V while falling now queues a roll even without a jump, `startRoll`).
- **A fall death goes to whoever hurt you in the last 5s** (`hitBy` at every
  damage site sets `lastHitBy/At`); otherwise the feed says "the fall".
- **The range** applies it locally (`landFall` in loop.js, `FALL` must match
  the server's), refills you 4s after (`rangeRegen`), and a lethal fall puts
  you back at the start. Setting FALL DAMAGE (gameplay, `noFall`, practice
  only) switches it off.
- Measured: `scratchpad/fallunit.js` runs the server's own functions on the
  real map: 4.8m 0, 12m 70, 12m with Aseed's roll 35 (Blast gets no halving),
  16.6m dead, down a ladder 0, pushed at 40 HP credited to the attacker. On
  the range: 11m 60, rolled 30, double jump at 6m 27, setting off 0.
  Heights: catwalk 6.4 (14), boiler gallery 7.6 (26), office roof 11.7 (67),
  hall roof 16.6 (dead).

## 绿洲镇 / OASIS TOWN (`oasis`, 2026-11-29)

The second map, built from Jack's own map page (`Elite force/story/oasis
Town and Lab.html`) and `PLAN-oasis-town.md`. **Generated by
`node scratchpad/oasis.js`** (never edit the `oasis` entry by hand); it sits
in MAPS before `works`, and each generator only rewrites its own entry.

- **The datum is lifted.** Jack's page digs the lab below the plain; the
  engine has no floor under 0. So the plain is 0, the lab's lower level
  (cistern, store, power plant, vault) stands on it INSIDE the mound, the
  upper level (his 34x23 grid of 2m cells, copied exactly) is at 6.5, the
  town is on the mound at 10.6, the square's terrace (over the double-height
  atrium) at 13.9, the minaret's balcony at 33.9. A tier at 5.35 runs round
  the mound; every way up is a flight on the plain to the tier and a flight
  cut into the platform as a slot (risers <= 0.18), so no drop is over ~5.3.
- **The mound is solid and the lab is what is left out of it**: horizontal
  bands at every height where something starts or stops, each filled with
  the fewest boxes that leave every room, stairwell and slot empty
  (`rectsMinus`). Fill faces are painted by height: `rock` below 6, `labslab`
  6..6.5, `labwall` above. The outside is `retain` (rim walls with a 1m
  parapet), the town and tier walk on thin skins (`townground`,
  `tierground`).
- Joins: the clinic's back stair (courtyard -> loading bay), a square spiral
  round the cargo lift (loading bay -> store), the rock stair (incinerator
  -> power plant), the flue ladder (incinerator -> souk chimney), the qanat
  (store -> grove well, a ground-level tunnel under a 2.6m spoil bank).
- **`map.mission`** holds the fuse boxes, the lab door, the vault door, the
  drive and the win zone. Nothing reads it yet (stage 2). Fuse boxes are
  real boxes (`fusebox`, carrying `fuse: id`).
- **The look (`look: 'desert'`, desert.js)**: `litSkyLook(map)` returns
  `LIT_DESERT` instead of LIT's overcast numbers for fog, exposure, grade
  and the bake's sky gain; `litSetSun` swaps `EDGE.sun` and the key light;
  the sky dome, metal's sky reflection (`LIT_SKY_ENVS` per look), the
  boundary (a crumbling mud wall) and the far world (dunes, mesas, a far
  town) are its own. **The bake has a SUN for this look** (`ctx.sun`, one
  shadow ray per sample in `litDirect`, its strength `sunRatio` x the open
  sky's, measured on open sand by `litSunCalibrate`): long shadows down the
  alleys are most of a desert afternoon. The power station is unchanged
  (`litSkyLook` returns LIT for it).
- Checked: 1846 boxes, 0 overlaps, nothing raised standing on air;
  `scratchpad/oasiswalk.js` floods a 0.5m grid of standable surfaces from the
  sand (steps 0.36, mantles 2.7, drops 5, ladders) and every room, roof,
  stair, the minaret balcony, the qanat and the watchtower is reachable.
  The server boots and makes a room on it.
- **Checked in the browser (2026-11-30)**: builds and plays with no errors;
  the Power Station still bakes and looks as before (its fog and sun come
  back when you switch to it). Two faults found and fixed there:
  - **desert.js declared its own `litTri`**, which silently REPLACED
    lighting.js's `litTri` (a different signature) for every map, so every
    bevelled box corner in the game drew long stray triangles across the
    view. Renamed `litDTri` / `litDQuad`, and every function and const in
    desert.js was checked against the other scripts for clashes. **Any new
    unnumbered file: grep its top-level names against the rest first.**
  - **The bake took 28s**: the mound's fill was tessellated at the cover's
    0.75m. `LIT_SEG_BIG` (desert.js) gives the big plain surfaces 1.6-4m
    quads, soffits of slabs over 16m2 are 3m, stair treads are plain unbevelled
    blocks, palm trunks are 4 x 6 sides, and the generator merges stacked
    boxes of one footprint. 662k -> ~230k baked vertices; measured side by
    side in the same tab, 绿洲镇 now bakes in ~11s against ~20s for the
    Power Station.
  - Desert tops are NOT `CX_PLAINTOP`: the town's lanes and roofs are box
    tops, and the average-colour lid made the whole town a flat beige.
- **Smaller, an outline not a square, and a market (2026-11-30, Jack).**
  The playable ground is `map.bounds`, bands of [x0, x1, z0, z1] (oasis.js
  `BANDS`): the grove west, the MARKET QUARTER north of the mound (plaza and
  town well at the north stair's foot, the market street of stalls under
  cloth, a caravanserai with arcade rooms and a walk on its roof, a block of
  shops, a covered market hall with a roof up a ladder, a tent market, the
  watchtower), the road east as a corridor to the checkpoint, the lower town
  south. An `edgewall` (11m collision, drawn as a crumbling 3m mud wall)
  runs round it, built from the 1m ring of cells outside the bands. **Nothing
  stands outside it** (Jack, 2026-12-01: "completely exclude the ruins
  outside"): the ruins and rocks that lay in the sand past the wall are gone,
  and **the lit floor is cut to the bands** plus 2m for the wall
  (`litBuildArena`, lighting.js: one plane per band, each keeping the whole
  square's UVs so the bake and ground texture land where they did), so past
  the wall you see `litDesertFar`'s open plain, not the old square slab. A
  map without `bounds` still gets the square floor. Everything was then shifted (DX -21,
  DZ -2) to centre the outline, and the arena is 128, not 150.
  `mapInBounds(map, x, z, margin)` (maps.js) keeps the server's spawns and
  potions, the range's targets (`openSpot`) and the range spawn
  (`clearSpawnSpot`, `map.spawn`) inside; a map without bounds is its whole
  square as before. The site plan papers only the bands. Checked: 0
  overlaps, every place reachable and outside the wall not, 3000 sampled
  spawns all inside, the mission test passes, 8/8 range targets inside, the
  plan and the market looked at in the browser, bake ~8s.
- **THE MISSION (stage 2, 2026-11-30).** Server: `THE MISSION` in server.js
  (`MISSION` numbers, `missionReset/State/Send/Near/OpenVault/Drop/CheckWin`,
  handlers `mUse`/`mStop`/`mDone`/`mGrab`); client: `public/mission.js`
  (unnumbered, after pages.js; `MISSION_C` must match the server's numbers).
  - **H** is the use key: HOLD at a fuse box (5s on, 3s off; anyone may
    switch one off until all three are on), PRESS at the drive. The server
    times the hold itself (mUse starts it, mDone claims it, 150ms slack),
    as it does the sword's charge.
  - Three on: the vault opens for the rest of the round. Its door is a box
    of mat `vaultdoor` (drawn by mission.js, not the lit arena): the server
    moves its rect to y -60 (rects and rayBoxes share the object, so bodies
    and shots both pass), the client does the same to its collider, takes
    the mesh out of `wallMeshes` and slides it up into the wall.
  - The drive: picked up by pressing H, refused while the vault is shut;
    its carrier is shown on everyone's map (`onMapNow`), has a beam over
    them, and moves at `MISSION_C.slow` (0.85). `eliminate` and a
    disconnect drop it where they fell (`floorUnder`). Carried into
    `mission.win` (the road east of the checkpoint), it sets
    `match.forceWinner`, and the live branch awards the round to the
    carrier however many are still standing.
  - All of it resets at `openBuyWindow`, `startRound` and the inline award
    branch. Wire: a `mission` event on every change (fuses, vault, drive,
    who did it), never the snapshot. The phase reaches mission.js from each
    snapshot (`missionPhaseSet`); H only works in a live round.
  - On the practice range the same rules run locally in mission.js (no
    server): the vault opens, the drive can be carried, and getting it to
    the road says DRIVE EXTRACTED and resets.
  - Checked: `scratchpad/missiontest.js` runs server.js in-process with
    three socket players and plays it through - 17 checks, all pass (short
    hold refused, full hold, switch-off, hold from 6m refused, vault opens
    and its collision goes, no switch-off after, drive refused while shut,
    taken, dropped on death, picked up by another, carried to the road
    wins the round with others standing, reset). The range checked in the
    browser: prompts, progress bar, lamps, door, carrying, extraction.

## Agents

You play an **agent**, picked in the menu's OPERATORS tab (`#agentRow`,
remembered in `localStorage` as `cx.agent`) and **locked for the match**: `startPlay` reads
it, and the server takes it once from the socket handshake (`auth.agent`) and
never again. The double jump used to be everybody's; it is Blast's
passive now. `AGENTS` in `weapons.js` and `AGENT_IDS` in `server.js` must
agree.

**Sprint belongs to everyone, and the zone makes Blast's faster.** It was
briefly Blast-in-the-zone only, which left every other agent with one speed.
`MOVE_SPD` (weapons.js) is the whole ladder: `walk` 5.6, `sprint` 8.4 on
Shift, `zoneSprint` 12 for Blast while the zone runs. Walk is deliberately
below the old flat 7 — everyone is heavier now, so holding Shift is a
decision rather than the speed you simply always have. All three stay under
`MOVE.maxSpeed` (20) on the server, which is the sustained ceiling its token
bucket allows; go past it and the server clamps you, which reads as
rubber-banding rather than speed. Measured in the range: 5.6 walking, 8.4 on
Shift, 12 on Shift in the zone, 2.8 crouched, and aiming still refuses to
sprint.

- **Aseed** (the original kit; the name stays Aseed - Jack, 2026-11-28). Passive: **hearing** (the detection passive —
  the server skips non-Aseed listeners in `noiseMade`, and `#detect` is
  hidden for anyone else). V roll · G flaming crossbow · X smoke tag. One
  jump, no sprint.
- **Blast**. Passive: **double jump** (`jumps:2`). V **dash** · G **the Air
  Charge** (2026-12-05, replaced the frag; see its section) · X **the zone**.
- **Silvars** (2026-11-27, Jack's design, `PLAN-characters.md`). Passive:
  **Linked Sight**. V **sensor** · G **drone** · X **dog**. See Silvars below.
- **Salvo** (2026-11-28, Jack's design after Delta Force's Uluru,
  `PLAN-characters.md` section 4). Passive **blast-proof**. V **barrage** ·
  G **incendiary** (right-click: frag) · X **missile**. See Salvo below.
- **TxF, the hidden agent** (2026-11-28, Jack's design, `PLAN-characters.md`
  section 7). Only while the secret code is in the CALLSIGN box, one per
  room. Passive **flight**, 500 HP. V **laser** · G **teleport** · X
  **pulse**. See TxF below.

**Each agent wears their own outfit** (2026-11-27, from Jack's sheets in
`Crinsome x/Pictures/character design`): `makeOperator(accent, look)` in
drawn.js, `OP_LOOKS` for the cloth colours. Aseed: grey hood, crimson
mask, plaid poncho, tattered crimson cape, bandolier, spined crimson
vambraces. Blast: black helmet with a four-lens red night-vision unit, olive
scarf and ear cups, dark camo, two red grenades, a big black pack. Silvars:
grey hair and a face (no helmet), charcoal jacket with the hood down, brown
vest with radios and green screens, wrist screens, a brown pack with
antennas. The range's targets keep the plain plated operator. The agent rides
in `meta` (`agent`) so other players are built in theirs, and the menu
podium is rebuilt in the picked agent (`setHeroLook`). Cloth colours are set
DARK on purpose: the outdoor light lifts everything, and the first pass read
khaki. Jack's sheets also hold **"Ashara boss"** (a skull mask, scarf,
tattered cloak) - a boss for the story, not built.

`AGENTS[...].g` / `.x` name a WEAPONS slot when the ability is aimed and fired
like a weapon (crossbow, smoke, grenade) or a string when it is instant
(`'zone'`). `canEquip` only lets you equip your own agent's ability slots, the
armory hides the other agent's, and the three cooldown tiles are re-pointed
per agent by `configureTiles()` (`CD_ART` maps kind to icon). **Every ability
handler on the server checks `p.agent`**, so a patched client cannot throw a
grenade as Aseed or a bolt as Blast — measured both refused.

### Silvars

`public/robots.js` holds the RULES (`SILV` numbers, the AI, the geometry)
and is plain JS required by the server and loaded by the browser, like
maps.js: the server runs it per room, the range runs it locally against the
targets, one copy. It talks to the world through an adapter `W`
(`robotWorld` in server.js, `localRobotWorld` in silvars.js).
- **Linked Sight**: an enemy seen by Silvars (a 100-degree view, 45m, line of
  sight) or any of his robots (200-degree cone, as Saltline's) is shown to him
  for 2s with a health bar over the head (`MARK_LINK`, silver-blue). The
  server sends him `linked` each tick ([{id, hp, ms}]).
- **V sensor is HELD, like the grenade** (Jack, 2026-11-27): V puts it in
  the hand (WEAPONS slot `SENSOR`, kind 'sensor'; `agentHas` counts `a.v`),
  a ghost shows where it would stick (`updateSensorGhost`), and LEFT-CLICK
  places it (`shoot()` -> `useSensor()`). **Two charges, 30s each, and two
  can be out at once**; a third takes the oldest away. Charges are
  `silv.sensorQ` (when each spent one comes back), fed by the server's
  `silv.sensorQ` answer and `p.sensorShots`; `abilityTick` and
  `abilitySpent` read it, so you keep holding the second after the first and
  drop back to your gun when both are out. Measured on the range and the
  server (`scratchpad/sensor2.js`): third placement refused, two out.
- **Orders** (Jack, 2026-11-27): while the dog (X) or drone (G) is out,
  pressing its key again sends it to GUARD the spot you aim at, up to
  `SILV.order.range` (20m): `robotOrderPoint` (what the look meets, stopped
  0.6m short of a wall, or the end of the range), socket `order {k, dx,dy,dz}`,
  `r.guard`. The dog holds the spot and fights within `guardLeash` (8m) of
  it; the drone hovers over it. Aiming at your own feet (within 3m) calls it
  back, and walking more than 20m from the spot sends it back too
  (`guardCheck`). A crimson ring marks the spot (`orderMark`). Robots now
  notice anyone within 6m whatever way they face (`robotSees`), or a
  guarding dog missed someone behind it.
- **The drone lasts 20s** (`SILV.drone.lifeMs`, Jack 2026-11-27; 70s was tried first) unless already diving, then powers down (`expired`); its G tile counts it down.
- **The drone's 40s starts when it is GONE** (crash, shot down, round end),
  not when sent; its G tile is lit while it is out (server `drone: -1`).
- **The dog lasts 120s** (`SILV.dog.lifeMs`, Jack 2026-11-27), then powers
  down and is gone (`why: 'expired'`, robotfx `expire`: no explosion); the
  70s starts then, as when it is destroyed. Its X tile counts the 120s down
  while it is out (wire field `e`, seconds left). Measured: gone at 120.0s.
- **The dog is 50 HP behind a 40 shield** (Jack, 2026-11-28; `damageRobot`):
  the shield takes every hit first and a hit bigger than what is left only
  breaks it (nothing carries through), so no single shot kills the dog. A
  sniper round leaves it at 50 HP, shield gone. Measured: 110 -> 50/0, then
  three rifle rounds (26) kill it.
- **Aseed's trap sense works like his hearing** (Jack: the passive has a
  cooldown): a sensor within 40m lights up for 4s, then 30s before another
  can (`TRAP` in silvars.js). His hearing already had its 30s (DETECT).
- **Aiming slows you** (`MOVE_SPD.aimMul` 0.6, blended by `ads`): walk 5.6 ->
  3.4 at full ADS. Measured on the range.
- **Linked Sight is robots only, with a 20s cooldown** (Jack, 2026-11-27):
  only the drone, dog and sensors light someone up for him (2s, outline +
  health bar), never his own eyes; then `SILV.linkCdMs` (20s) before it can
  again. Two maps per Silvars: `teamSeen` (what the robots hunt by, fed by
  him and them, no cooldown) and `linked` (what he is SHOWN, gated by
  `linkUntil`/`linkReadyAt`). `linked` now sends `{l, r, u}`; the #detect
  readout shows LINK READY / LINKED 2s / LINK 18s for Silvars, on the range too.
  Measured on the range: own eyes 0 lit, drone lit 2s, then dark with the
  drone still watching. The settings ABILITIES page shows only your own agent.
- **You can destroy your OWN sensor** (Jack, 2026-11-27): `spares(r, id)` in
  server.js spares the owner's drone and dog from his fire but not his
  sensors (bullets, blade, bolts, grenades); on the range `shotSensor` does the
  same for bullets. Measured: own shot removes it, own dog stays at 200.
- **Idle robots** (Jack): the DRONE hangs behind him over his right shoulder
  and looks where he looks (an orbit was tried and dropped: "just make it
  stay behind me"); neither robot turns to face him. The dog stays
  put while he turns and only moves when he gets ~4.4m away, back to the near
  point on its own side, facing outward. Turning on the spot moves neither.
- **V sensor**: placed by hand within 2.6m, on a surface or the floor; the
  server re-casts the ray from his eye (`sensor` handler), so it cannot go
  inside a wall. It sits proud of the surface. Triggers when an enemy is
  within 8m with line of sight, reveals them, beeps (everyone hears it), then
  30s before it can trigger again. Placing is on a 30s cooldown; one at a time.
  1 HP. **Aseed's trap sense**: an Aseed sees enemy sensors through walls
  within 40m (`updateTrapMark`).
- **G drone**: 60 HP, one at a time, 40s from SENT. Follows over his shoulder,
  hunts whoever the team can see, holds and locks for 1s with its own eyes
  (lens and searchlight brighten, warning sound), then dives at 22 m/s: 40 on
  contact and it is destroyed; a wall first is a crash for nothing.
- **X dog**: 120 HP (was 200; Jack 2026-11-27), 120s or until destroyed, then 70s. Released it runs 10m the way he
  faces and pounces (a 25 bite) on anyone within 3.5m it sees; then heels,
  shoots (0.4s warning, 10 a shot every 0.5s to 20m, some spread) and bites
  (25, every 1.2s) within a 15m leash of him. Runs at 8.4 (Saltline's Hound
  runs 4.5, slower than our walk). Ground only: an A* grid of the floor
  (0.75m cells, `robotGeo`), string-pulled. It cannot climb stairs.
- Everything a robot does is credited to Silvars (damage, hit marker, kill,
  `via` on the kill event). No kill clears his cooldowns (Jack).
- Robots die with him, on disconnect, and at round end (`clearField`); a dog
  cleared by the round ending does not start its 70s.
- **Robots stop shots**: the fire handler, melee, bolts and grenades test
  them (`robotOnRay`, `shootRobot`). This is a change to what a shot can HIT,
  needed for "destroyed upon taking damage" (Jack's design); the guns
  themselves are untouched.
- On the wire: `robots` (every robot, every tick while any is out),
  `robotfx` (beep, lock, dive, crash, dogshot, bite, die), `silv` (his three
  timers in ms; -1 = the dog is out), `linked`. Nothing added to the binary
  snapshot.
- Models (silvars.js) are our own versions of Saltline's Gull and Hound,
  silver with crimson trim: a quad with ducted fans and a chin searchlight;
  a quadruped with a sensor head, a back gun and diagonal-pair gait. The
  cooldown icons (`cd-sensor/drone/dog.png`) are placeholders, not Jack's art.
- Probes: `scratchpad/robotsim.js` (the AI headless on the real map) and
  `scratchpad/silvarsmp.js` (a real room; `DOGSHOT=1` shoots the dog).
  Measured: drone lock 1.0s then 40; dog kills a 60 HP target in six shots;
  kill credited "SILVARS -> VICTIM via dog"; three rifle rounds take the dog
  200 -> 122. On the range, frames are throttled when the pane is hidden and
  the robots crawl; step `updateSilvars(0.05)` by hand to test.

**Dash** (`DASH`): 0.45s at 20 m/s, about 9m, 5s cooldown, works in the air
and holds you level while it runs. Kept at 20 m/s because that is the
server's sustained movement limit; a faster dash would just be clamped back —
so a longer dash buys its distance with TIME, which is also what makes it
committal. It was 0.3s (~6.3m), too short to break an angle with.
**A kill clears the cooldown.** Five seconds is a long wait for an engage
tool, so winning the fight buys you the way back out. `creditKill()` in
weapons.js does it, called from everywhere a kill is credited to you: the
server's `kill` event when `byId` is yours, and each local bot death on the
range. The cooldown lives on the CLIENT — dash is client-authoritative
movement like everything else about where you stand — so there is nothing for
the server to send and nothing new to trust. It reads `agent().v`, so Aseed
is untouched by it. Measured: 9.05m travelled, a 5.0s cooldown, zero after a
kill, and Aseed's own timer left alone.

**Grenade** (`GRENADE` server, `GREN` client — keep in step): 2 charges, 30s
each, server-owned like the crossbow's (`p.gshots`). Lobbed (view direction
x17 m/s plus 3.5 up, plus half your run), gravity 14, bounces off boxes and
the floor at `bounce` 0.22, explodes 2s after the throw. It was 0.42, which
sent a frag skipping back out of the room it was thrown into.
**A BODY stops a grenade.** Players were not in the flight test at all, so one
thrown straight at someone flew through them and went off behind. They are
boxes now (`bodyBoxes`, `bodyR` 0.45 half-width, the stance's own `BODY_H`),
tested with the same `rayBoxHit` that handles cover and placed with the same
lean-aware `aimX`/`aimZ` the shots use — so what stops a frag is where the
player actually is. A body ABSORBS: it keeps `bodyBounce` 0.12 rather than
the wall figure, so the grenade drops at their feet. Two details matter. The
THROWER is skipped, or their own body swats every throw out of the air as it
leaves their hand. And a body hit must require `h.t > 0.02`, because
`rayBoxHit` returns `t: 0` with `axis: -1` when the origin is already inside
a box — a grenade resting under someone's feet would otherwise flip its
velocity every tick. Measured on the range: a live bot stops it at their feet
with 0.3 m/s left, while a dead one lets the same throw sail 4.7m further;
floor restitution measures 0.224 against the 0.22 asked for.
Measured on the server with `scratchpad/grenadebody.js`:
thrown flat at a player 6m away it goes off at z 31.3, just in front of
them, while the identical throw through empty air carries on to z 25.5 --
5.8m further. 90 inside 1.5m, linear to 0
at 5.5m, measured to the chest; geometry between blast and chest blocks it
entirely; the thrower is never hurt by their own. The explosion is a noise,
so Aseeds in earshot hear who threw it. **Grenades ride the snapshot's arrow
section with flag bit1** — no layout change, no `SNAP_VERSION` bump — and the
server clamps throw speed to 26 and the origin to within reach of the
thrower. Measured: 90 / 63 / 31 / 0 at the feet / 2.5m / 4m / 6m, and 0 with
a crate between.

**The zone** (`ZONE`): a buff on Blast himself for 25s, then 90s before it is
ready. A faster sprint (`MOVE_SPD.zoneSprint` 12 against everyone's 8.4), ADS
comes up at rate 18 instead of 10, every cone x0.55 through `currentCone`
(shot and reticle alike), +10 HP/s, and a reload at `ZONE.reloadMul` (0.6) of
its usual length.
**The reload multiplier has to be applied on BOTH sides.** The server owns
the clock that decides when you may fire again (`p.reloadAt`); the client
owns the magazine sounds and the progress bar, all of which go through one
`reloadMsNow(w)` in weapons.js so the bar, the two mag sounds and the refill
timer cannot drift apart. Shorten only the client and the bar finishes early
while the gun is still refused. Measured: a rifle's 1600ms becomes 960ms in the
client, and on the server (`scratchpad/zonereload.js`) a shot fired 1050ms
into a reload is refused normally -- the magazine is still three rounds
down -- and lands in the zone, where the reload has already pushed four
rounds up out of the reserve.
**Note what an `ammo` event does NOT prove.** The server sends one to
correct the client when it REFUSES a shot as well as when it lands one,
so from outside the two look identical; the probe reads the RESERVE
instead, which only moves when a reload really completes. **Regen is the server's** (hp is server-owned; the range
does it locally), and the server ANSWERS every `zone` request with the timers
— the duration and readiness, or a refusal saying when — so the client's
tile and `zoneUntil` come from it, not from guessing. Measured on the server:
30 -> 40 -> 50 -> 60 -> 70 over four seconds. A crimson edge glow
(`#zoneFx`, body class `inzone`) shows while it runs, and its tile is lit and
counts the 25s down before it starts the cooldown.

Probing as an agent: `client(name, tok, code, port, agent)` in
`scratchpad/mpclient.js`. Note a crossbow bolt and the pool it leaves burn at
12 + 18/s, which outpaces the zone's regen — killing the target in a regen
test is the test's fault, not the regen's.

## Features

Weapons (`1`–`5`): rifle, sniper (4× scope), shotgun (8 pellets), 2 pistols.
`G` crossbow ability — 2 charges, 30s each, flaming arrow, 90 to the head /
50 to the body, then
**12/s for 5s** on the victim. The pool it leaves burns anyone standing in it
at **18/s** — higher on purpose, because a direct hit already lands 90 up
front while a pool only hurts you for as long as you stay in it. Walk out and
you keep burning at 6/s for 5s.
Burning players show flames in multiplayer: the snapshot carries `bn` and the
client attaches the same `makeBurnFx` used on local bots.
Two separate fire lifetimes: a **person** burns for `burnMs` (5s), while the
- **Health potions: five a round, scattered, one use each.** `placePotions`
  scatters `POTION.n` (5) at least `POTION.apart` (20m) from each other and
  `clearOfCrate` (12m) from the resupply ring, so the middle of the map is
  not the answer to everything. Each is gone for the round once anybody
  takes it.
  The falloff is **per player, not per room**: your first potion of the round
  gives 40, then 30, 20, 15, 10. Room-wide falloff would punish the second
  player for the first one’s pickup; per-player is what stops one person
  hoovering all five and topping back to full each time. Picking up requires
  `hp < 100` and a live round.
  **Anything that belongs to the start of a round has to be done in BOTH
  `openBuyWindow` AND the round-award branch**, because that branch sets the
  phase to `intermission` inline rather than calling `openBuyWindow` — miss
  it and potions never come back after round 1. They are deliberately NOT
  re-placed in `startRound`: doing that moved every potion at the bell, so
  the positions clients had been shown were already stale.
  Positions ride in their own `potions` event (round start, and on join)
  while the snapshot header carries a one-byte mask of which are still
  there — the positions only change once a round, so they do not belong in
  the tick.
- **The resupply crate holds two prizes on different timers.** The cash is
  one per round for the whole room (`match.resupplyBy`). The ammo used to top
  anyone up every time they walked in, which made the middle of the map a
  free refill station; it is now one player every `RESUPPLY.ammoMs` (30s),
  shared, and only while a round is LIVE — outside one it is free, since the
  buy window already hands you a loaded gun. `match.ammoAt` holds when it is
  next available and resets with the round. The seconds remaining ride in the
  snapshot header so the ring can grey out, and the client only plays the
  refill when the server actually gave it: walking in on cooldown says when
  it is back instead of pretending.

**pool the arrow leaves on the ground** lasts `GFIRE.ms` (9s). A pool is
dropped wherever the arrow ends up — floor, foot of a wall, or under whoever
it hit. Right-click toggles ricochet on **either** ability — the crossbow
and the smoke bolt both bank off geometry once. A bounced bolt is spent:
`BOUNCE.keep` (0.55) of its speed and at most `BOUNCE.lifeS` (1.1s) left to
run, so a bank is a short shot round a corner rather than a second full
flight. Keep the client and server `BOUNCE` blocks in step.
`F` blade — 5-hit combo 22/22/28/28/70, resets on miss.
**Standing inside a cloud is handled by a veil, not by the puffs.** From the
inside the spheres cull to nothing (front-face only, you're within them) and
they're thinned near the camera to save fill rate, so the puffs alone leave
you able to see straight out. `updateSmokeVeil` draws one camera-attached
quad instead, opacity scaled by how deep you are. Deliberately **not** a
blur: `backdrop-filter` or a blur pass re-reads the framebuffer every frame,
which is the cost we're avoiding, and movement still reads through a blur.
It sits at z=-1 so your weapon stays in front, and renderOrder 850 so
detection silhouettes (900) still show — the passive works in smoke.

`X` smoke — 2 charges, 30s each, no damage. Lands a cloud (`SMOKEFX.radius`
5.5, slightly wider than a fire pool) that **tags** anyone standing in it for
4s; the thrower sees tagged opponents through walls, and the tag renews every
tick they stay in the cloud. Your own smoke can't tag you.
Both crossbow and blade use real models (`assets/crossbow.fbx`, `assets/sword.fbx`). Each
arrives as one mesh with one material, so `splitGeometryByAxis` cuts the
triangles into material groups along the model's long axis — limbs/stock for
the crossbow, grip/guard/blade for the sword. The procedural versions are
still there and stay on screen until the files load, or if a load fails.
`V` roll (~7m, 1.2s cd). **Jump roll** (2026-11-27): press V in the air after a
jump and the roll fires on landing at `ROLL.jumpMul` (1.4x) its length --
10.2m measured against 7.4m; V within `ROLL.jumpWinMs` (180ms) of landing a
jump counts too. Longer, not faster, because 20 m/s is the server's limit.
Walking off a ledge does not queue one (`me.jumped` is set only by a jump). Sideways rolls lean the camera (`ROLL.lean`, ~12°).
Forward/back rolls punch the FOV and tuck the weapon but **do not pitch the
view** — there was a `ROLL.arc` somersault and Jack had it removed, so don't
reintroduce camera pitch here. Other players see a full hip-pivoted tumble,
driven by roll progress sent in the state packet.
**Passive detection** — everyone has it, nothing to equip. When an opponent
makes a noise (gun, crossbow bolt or smoke bolt — all three call
`noiseMade`) it picks them out through walls for `DETECT.revealMs` (4s),
then sleeps for `DETECT.cooldownMs` (30s). A blade swing is deliberately
silent. It is **hearing, so it has a range**: `DETECT.range` (40m). The
arena is 120x120, so map-wide detection meant a shot from the far corner lit
you up. Out of earshot nothing happens at all — the listener's cooldown is
not spent either, so you are not punished for a noise you could not hear.
Entries in `others` must carry `o.id`. `updateMarks` walks
`others.values()`, so the id has to live on the entry, not just the Map key —
it did not, so `detectTarget === o.id` tested against `undefined` and the
heard-them-shoot silhouette **never drew once**. The smoke tag hid the bug by
still working: it tests `o.markedBy`, which comes straight off the snapshot.
The server side was fine throughout, which is why it looked like a render
problem and not a detection one.
It reveals **people only**. It used to also draw fire pools and smoke clouds
through walls, treating them as stand-ins for traps, but traps do not exist
yet — that was inventing a feature. `revealHazards` is kept as a no-op so
the call sites mark where it would go back in. Silhouettes are amber for
"heard them fire" and green for a smoke tag, and smoke wins if both apply.
Resets to ready at the start of every round.

**Roll, crossbow and smoke each have a cooldown tile** in the ammo corner
(`#cdRow`, above the magazine). A tile is READY (bright glyph, charge count)
or SPENT (greyed and darkened, the seconds left over the top, a conic wipe
draining round it - darkened rather than blanked, because a full-bleed card
hidden outright reads as a broken tile instead of a busy ability); an ability holding one charge while the second regenerates is
READY with a thin bar for the one coming back, because dimming something you
can still throw reads as "no". Short cooldowns show a decimal — the roll is
1.2s, and in whole seconds it reads "2" for most of its life.
The glyphs are Jack's artwork (`assets/cd-roll.png`, `cd-fire.png`,
`cd-smoke.png`), painted cards rather than pictograms, so they FILL the tile
via `object-fit:cover` and round with it through `border-radius:inherit` -
`overflow:hidden` is not an option, since the key and charge badges hang
outside the edge on purpose. All three are now white marks keyed off their own
background by luminance and recomposited on one card black (21,23,20), each
scaled to fill 104 of its 128px square so they read as the same weight. Two
of the sources carry a frame around the art; crop inside it with a margin,
or an edge of it survives the downscale as a stray line.
`updateCooldowns()` is called from `loop()`, **not** `updateHUD()`: that one
is event-driven and a countdown hung off it sits frozen between shots. It
therefore runs every frame, so every write is guarded on the value actually
changing, or it dirties layout 60 times a second for text that changes once.

**You are never left holding a spent ability.** `abilitySpent` is an ability
at zero charges (never true in practice with `noCooldown`, where charges do
not run down). Firing the last charge calls `dropSpentAbility()`, and
`switchWeapon` refuses to equip a spent one — otherwise the fire button just
beeps and you find out mid-fight. `fallbackWeapon()` is the first GUN in
`inventory()`, which is purchase order, so it is the one you bought first;
the blade is the floor, since a lost round strips your guns and it is the
one thing you always have.

**Climb is everyone's, and it is movement rather than kit.** Press jump
facing a ledge between `CLIMB.minRise` (0.5m) and `CLIMB.maxRise` (2.7m)
above your feet and you pull up onto it instead of jumping into its side;
it works from the ground or from the air, so Blast can double-jump to a
lip and still mantle it. 2.7 is chosen to clear the **2.5m crates, which
a jump cannot** — `JUMP_V` 10.5 against `GRAV` 24 tops out at 2.3m, so
those were cover nobody could ever get onto. The 3m centre block stays
out of reach on purpose: that is the resupply crate, and a new perch over
the middle of the map is a balance decision rather than a movement one.
The perimeter walls are 7-8m, so you cannot climb out of the arena.
**The pull-up goes UP before it goes OVER** (`CLIMB.upPart`, 62% of its
0.42s), and that ordering is the whole trick: while your feet are below
the ledge you have to stay out of the box's footprint, or the client's
wall push and the server's `resolveBody` both shove you straight back
off it. It refuses while rolling, dashing, sliding, crouched or dead, and
refuses when anything taller stands where you would land.
Nothing about it asks the server for new trust: it rises at 9.6 m/s and
slides forward at 8.5, against `MOVE.maxRise` 16 and `MOVE.maxSpeed` 20,
so `vetMove` passes it like any other movement. Measured on the range:
the 2.5m, 2.0m and 1.5m crates all climbable, the 3m block and the
perimeter wall both refused, a mantle started mid-jump lands on top, and
open air does nothing.

`Q`/`E` peek left/right — hold to lean. `LEAN.angle` 0.16 rad (~9°) plus a
0.45m sideways shift of the eye, clamped by `clearLean` so you can't put your
camera through a corner. Suppressed during a roll or slide. (Double jump and sprint are agent kit now — see
Agents.) Stances: `C` crouch,
`Z` prone — these shrink your server-side hitbox.
`Tab` armory, `O` graphics & HUD settings, `Esc` pause/quit.
The home page's top nav had three dead words (RANGE / ARMORY /
MULTIPLAYER) that were never links — removed, along with `.navlinks`.
`SETTINGS.hitZone` toggles the zone-coloured hit marker and its label back
to the plain white one. It lives in the settings panel with the graphics
options and saves with them, but the presets deliberately leave it alone —
picking PERFORMANCE shouldn't rearrange your HUD.

## The menu

**One screen, not three.** There used to be a splash page (`#home`) with a
START button that led to a mode screen (`#mode`) that led to the room browser.
`#mode` is gone; `#home` is a deployment terminal modelled on a shooter lobby,
and `#lobby` (the room browser) is still the one step after it, for
multiplayer only.

- **Top bar**: the UID chip (the tail of the reconnect token, so it is the id
  the server already knows you by rather than a number invented for the
  screen), four tabs, the language switch, and SETTINGS.
- **Tabs** swap the left column only: START (the pitch), OPERATORS (callsign
  + the agent cards, which used to live on `#mode`), ARSENAL, CONTROLS. `Tab`
  cycles them, which is what the footer claims.
- **The middle column is deliberately EMPTY** — that is where the 3D Spartan
  stands. `.lobby-ui` is `pointer-events:none` and only the controls take the
  pointer back, so dragging to spin him still works anywhere over the layout.
  Get that backwards and the one interaction the screen advertises is dead.
- **The right column** is what you are about to drop into: agent, mode
  (click to flip between multiplayer and the range, remembered as `cx.mode`),
  the map, and PREPARE, which either starts the range or opens the room
  browser.
- **The map card draws the arena from `maps.js`**, the same data the game
  builds geometry from, so it cannot show a plan the match is not playing.
  Crates orange, blocks crimson, the resupply ring green.
- **The menu runs a 52° lens** (`MENU_FOV` in loop.js) rather than the 80° the
  game plays at. The operator is the centrepiece and at 80 he is a small
  figure in a wide room; narrowing the LENS instead of walking the camera in
  keeps him clear of the podium and compresses what is behind him into a
  backdrop. `startPlay` puts it back to 80.
- **The menu has its own SET, and the arena is hidden behind it.** It used to
  be staged in the map you were about to play, which made the backdrop busy,
  lit the screen like a warehouse and changed its character every time the
  map did. `menuSet` in world.js is a small studio for the one job — a
  vignetted backdrop with a crimson pool low behind the character, a floor pad
  to stand him on, and two short strips at his shoulders — and
  `setMenuBackdrop(on)` swaps it for the arena, called from `startPlay` and
  from the quit path. Everything in it is UNLIT except the floor pad, which is
  Lambert so the podium spotlight's shadow lands on something; the glow is
  painted into the textures rather than lit, because with no tone mapping
  another real light in here would blow the floor out the way the ceiling
  lamps would in the arena.
  Two things the first cut got wrong, both worth keeping in mind: the wall was
  lit evenly, so the operator was exactly as bright as the room and had
  nothing to stand against — contrast is the job, not detail; and the strips
  ran long and above his head, which read as scaffolding rather than lighting.
  **`buildArena()` has to honour `menuBackdropOn`**: a rebuild makes fresh
  meshes, which default to visible, so changing map from the menu would
  otherwise drop the arena back in behind the panels. Measured: 0 of 52 arena
  parts visible at the menu, all 52 in game, 0 again on quitting, and 0 after
  a map change.

- **The set is an ARMOURY now (Jack's mockup, 2026-12-01)**, replacing the
  studio above: `menuSet` (world.js) is a closed dim warehouse - stacked
  military crates and shelving down the left, steel columns with red work
  lamps, roof trusses and pipes, a corrugated back wall with a roller door
  open onto red light, yellow lane lines on dark concrete, red haze sprites,
  a spotlight cone and dust (`menuSetTick`, called from the menu branch of
  loop.js). Still unlit except the floor: each box face is painted its own
  shade and far things are darker by hand. **It must be closed** (side
  walls and a roof): open, the loaded map's sky showed through. The podium
  (models.js) is a two-step steel stand with bolts, an inset glowing ring
  and a red spill on the floor, scaled 0.82; its steel is kept dark because
  the spotlight lifts it, and the hero stands on its deck at y 0.26. The
  "drag to inspect" hint is gone from the start pane (the mockup has none).
- **`.overlay` is `overflow:clip`, not `hidden`, and that matters.** The
  ambient orbs bleed past the edges on purpose, which gives the overlay a
  scrollable overflow area — and `hidden` still scrolls PROGRAMMATICALLY.
  Once the menu had buttons near the edges, the browser scrolling a newly
  focused one into view dragged the whole screen 90px sideways and cut the
  brand off; `getBoundingClientRect` showed every child at -90 while the
  parent sat at 0, which reads like a transform bug and is not one. `clip`
  means there is no scroll container to scroll.

## The tactical look (style.css, last section)

Jack: *"i want the ui ... to be more hard core looking like a real fps
game"* (2026-11-14), across the settings, the home page and the weapon
system. **Everything above the `THE TACTICAL LAYER` comment in style.css is
the old look and stays as the base; that one section overrides it**, so the
look can be read, tuned or reverted as a unit.

- **Type:** Barlow Condensed for labels and headings, JetBrains Mono for
  every NUMBER (ammo, health, keys, ids) so counts never shift width, and a
  system sans for running text. Loaded from Google Fonts with
  `display=swap`, so a slow or blocked font never holds anything up. Chinese
  falls back per glyph to YaHei / PingFang through the same stacks.
- **Shape:** 2px corners, 1px rules, corner brackets on panels (`::before`/
  `::after` - only on elements that were not already using them), and the
  primary button NOTCHED on two corners with `clip-path`, not rounded.
- **Colour:** crimson only as an accent - an edge bar, a bracket, a fill.
  The state colours (win green, lose red, crosshair, resupply green) are
  deliberately untouched.
- **Settings** is laid out the way shooters lay theirs out: a numbered
  vertical rail, label-left / `< value >` rows with one pip per option, and
  an INFO pane describing the row you are on (`setd.<key>` in both language
  packs). The arrows stop at the ends rather than wrapping. Esc backs out,
  up/down move between rows, left/right step. Research behind the vertical
  rail: Modern Warfare II's horizontal tile menus were the most criticised
  UI in the series, and what players asked for was the vertical list.
- **HUD:** health is a mono number over a ten-cell bar (the fill is MASKED
  into cells, so `updateHUD` still sets one width and one colour), the ammo
  is a big mono count over a magazine bar that goes red at a quarter, and a
  slot strip over it shows what you carry keyed the way the number keys
  select it (`renderSlots`, rebuilt only when the list or selection changes).
  **Match only**: on the range you hold every gun at once and the strip was
  six boxes saying "everything" (Jack asked for it gone there).
- **Armory** is a loadout screen: a card per weapon tagged PRIMARY /
  SIDEARM / ABILITY / MELEE, and for guns five bars (damage per shot, fire
  rate, range, accuracy, magazine) each against the best gun on that axis
  (`gunBars`). Accuracy is the AIMED cone on a LOG scale: the cones run forty
  to one, and on a straight scale every gun but the sniper read empty.
- **Never give a button a 3D transform AND a clip-path/filter.** The old
  look floated every `.btn` 40px forward with `translateZ` inside the menus'
  perspective stage; this layer added a notched `clip-path` and a
  drop-shadow `filter`. Together the button was DRAWN in one place and
  HIT-TESTED in another - clicking the middle of RESUME landed on the
  container behind it, so resume did nothing. `.btn` is `transform:none`
  now. Check a button with `document.elementFromPoint` at its centre and
  edges, not by looking at it: it looked perfect.
- **A trap this hit:** `byId` is a `const` declared ~line 310 of session.js,
  and the settings renderer runs at load from ~line 240. The new settings
  code called `byId` and threw, which aborted the rest of session.js and
  with it the whole startup - a black screen with an empty menu. Code that
  runs during session.js's own load uses `document.getElementById`.

## Settings (O)

**SETTINGS, in three categories** (2026-11-14; restyled as a rail - see The tactical look). It was one list headed GRAPHICS &
HUD with gameplay and practice rows mixed in under the frame cap; Jack asked
for it to be split into graphics, gameplay and abilities. Each `SET_DEFS` row
carries a `tab`; the last tab you used is remembered (`cx.settab`).

- **GRAPHICS** — presets, frame cap, resolution, shadows, bloom, look, the FPS
  readout and the heat notes.
- **GAMEPLAY** — **sensitivity** (new: `SETTINGS.sens` scales the 0.0022
  rad/count that mouse look always used, so 1x is exactly the old feel), hit
  marker, map size, and on the range only the practice aids.
- **ABILITIES** — **bolts start straight/ricochet** (new: `ricochetStart`,
  applied in `resetAbilities`; right-click still flips it in play; shown only
  to Aseed, because Blast's grenade bounces regardless), practice cooldown,
  and a card per ability for BOTH agents, yours first and marked YOU. **The
  card numbers are read live** from `ROLL`, `DASH`, `ZONE` and each ability
  weapon's own `charges` / `cooldownMs`, so the page cannot advertise a
  cooldown the game does not have. Hearing's 40m / 4s / 30s are written into
  the copy, because those live on the server.
- **A row can be backed by something other than SETTINGS** via `get`/`set`.
  The MAP row reads and writes `mapSize` through `setMapSize`, the same path
  the M key takes, so the panel and the key cannot disagree.
- The tab labels and ability cards are in both language packs. The row
  labels are still English-only, as they were before.

## Language

English and 简体中文, picked in the top bar and remembered as `cx.lang`;
with nothing remembered it follows `navigator.language`, so a `zh-*` browser
opens in Chinese. `i18n.js` owns both packs and `t(key)`.

Two ways in, and they cover different problems. **Markup** carries
`data-i18n` (plus `data-i18n-ph` for placeholders) and `applyLang()` rewrites
the text — the English stays in the HTML as the fallback and as the thing you
read while editing, so a missing key degrades to English rather than to an
empty element. **Code** calls `t()` for anything built at runtime.

**`applyLang()` must re-run every renderer that writes text**, because a
language switch has to repaint what is ALREADY on screen, not just what is
drawn next: `renderSettingsUI`, `renderLobbyCards` (which covers the agent,
mode and map cards and the arsenal list), `updateHUD`, `updateStanceLabel`,
and the armory only while it is open. Add a renderer and add it there, or it
sits in the old language until something unrelated redraws it. The first call
is deferred to `DOMContentLoaded` because those renderers live further down
the load chain.

`t()` falls back to English and then to the key itself. Not translated on
purpose: player names and room codes (data, not copy), and the in-play kill
feed and toasts, which are assembled from fragments at a dozen call sites.

## The look (merged to main 2026-11-13)

Behind `SETTINGS.look` (LOOK: FLAT / LIT in the settings panel), so the two
can be compared in one session rather than from memory, and `main` is
untouched. **FLAT is the game exactly as it was**: the original arena
meshes, the original gun materials, no tone mapping. LIT is everything in
this section and the next.

It began as an experiment after reading Saltline — an environment to
reflect, a filmic curve and a grade, laid over the SAME evenly lit arena
(the switch read GRADED then). What that taught is at the end of this
section: a grade cannot find contrast the lights never made. The lit arena
in the next section is the answer, and the two now arrive under one switch.
If the lit arena cannot build (`LIT_OK` false: WebGL1, or a Three build
whose light chunk has moved), LIT falls back to exactly that older graded
look over the flat arena. `?nolit` in the URL forces the fallback so it can
be looked at; measured there: no lit meshes, 48 flat parts drawn, lights at
0.22 / 1.55, no errors.

It deliberately reverses the rule in Gotchas — no tone mapping, no envMap,
`metalness` pinned at 0. That rule is correct *for a scene with no
environment*; give it one and the constraint lifts, which is why all three
arrive and leave together. **The Gotchas still describe FLAT**, and still
hold there.

- **The environment is a small ROOM baked into a PMREM**, not a sky: Crimson X
  is indoors, so what the armour should pick up is a dim cool shell, a floor
  that bounces and warm panels overhead.
- **ACES tone mapping** with exposure 1.45. The graded figures for the two
  real lights — hemisphere down from 0.55 to 0.22, key up from 0.85 to 1.55
  and warmer — now apply **at the menu only**, where the operator on the
  podium was tuned with them. In the arena those lights are reset for moving
  things alone (`litLights`, next section).
- **One grade pass** after the bloom: split tone (teal shadows, warm
  highlights), S-curve, lifted blacks, saturation, vignette, animated grain
  weighted to the shadows, ordered dither against banding in the gradients.
  **It also smooths edges (FXAA).** `antialias:true` only covers the canvas;
  the moment a composer is in the chain the scene is drawn into a render
  target that has none, so with bloom or the look on every crate edge was a
  staircase. `uPx` is one pixel of the target and is set in `applySettings`.
- **Every FLAT arena material is Standard now**, including the two that were
  Lambert — Lambert cannot see `scene.environment` at all, so with the look on
  the blocks and pillars were the only flat things in the room.
- **`lookTag(m, graded, flat)`** records a material's two personalities where
  the numbers are known, at creation. Reading the flat values back off the
  material at toggle time does not work: by then they are whatever the last
  toggle left. `userData.envK` is a material's own share of the room's
  reflection; without it everything took `LOOK.envIntensity`, which was too
  much for a wall and too little for bare steel.
- **BLOOM GLOW used to decide whether the composer ran at all** (loop.js fell
  back to a direct render), which would have taken the grade with it. It
  switches its own pass now and the loop uses the composer when either wants
  it.
- **Models that load late need the look applied again: `lookSoon()`.** Their
  graded metalness is only RECORDED by lookTag, not set, and files arrive
  after `applyLook` ran at boot — so a freshly loaded Spartan or sniper sat at
  metalness 0 until something unrelated (a resize, a settings click)
  re-applied it. Every model loader calls `lookSoon()`, which waits 80ms so
  several files landing together cost one pass.
- **The gun has two skins** (`lookMats` on each viewmodel mesh, models.js).
  The weapon files ship as Phong, nearly black with a pure white highlight,
  which under one directional light gives exactly two tones — that is why the
  rifle read as a black-and-white placeholder. `vmLitMaterial` builds a
  physically-based twin from the material's NAME where the file has one (the
  Quaternius guns: Metal, DarkMetal, Wood, Main…) and from its colour where it
  does not (crossbow, grenade, blade). `applyLook` picks a skin; FLAT draws
  the originals. Two traps: `envK` at 1.3 washed the room's cool shell over
  the whole gun and a black rifle came out an even blue-grey, like a toy (it
  is 0.8, and the furniture has no metal); and **`Object3D.clone()` copies
  `userData` through JSON**, which would turn `lookMats` into garbage — the
  ability models are cloned BEFORE `lookSoon()` for that reason.

Two things learned the hard way, both the same lesson one step on from the
old one. **Metal is only as bright as what it reflects**: at metalness 0.70
against the first, dim capture the Spartan went to a silhouette on the menu.
The capture is brighter now (panel AREA, since a colour is clamped at 1) and
the armour sits at 0.40 — painted, not chrome. And **the arena was evenly lit
by design**, so the grade did far less for it than for the character; a real
jump there meant redesigning the map's lighting, not grading it harder. That
is the next section.

## The lit arena (`lighting.js`)

The room's light is worked out from the fixtures that are in it. The old
arena had a hemisphere and one directional key, which light every square
metre of floor identically: no pool under a lamp, no shadow behind a crate.
The ceiling panels were pictures of lamps. They are emitters now, and so is
a crimson strip round the walls at 3m — the menu's colour, brought into the
arena, which until now looked like a different game from its own front page.

**There are two arenas, and only one is ever looked at.** Everything
`buildArena` used to make carries `userData.flat`; its lit twin from
`litBuildArena` carries `userData.lit`; `arenaVis()` shows one set by LOOK
(neither at the menu). **The flat boxes stay in `wallMeshes` in both looks**,
hidden but still ray-tested — a hidden mesh is skipped by the renderer, not
by `Raycaster` — so every bullet, bolt and grenade meets the same plain boxes
the server collides with. No lit mesh is in `wallMeshes` or `colliders`. That
is what lets the lit cover have bevels, and the walls be one merged mesh,
without the picture and the physics being able to disagree. Measured: a ray
north from (0, 1.5, 44) stops at 19.00m on a box reporting `visible:false`;
`wallMeshes` / `colliders` are still 22 / 21; a rebuild leaves the scene's
child count unchanged, and GPU geometries and textures were steady at
162 / 69 across ten rebuilds.

- **The bake.** Each panel and each stretch of strip is an AREA light,
  sampled at several points (18 on the nearest panel, fewer with distance),
  each sample tested against the cover. That is where soft-edged shadows come
  from, with a penumbra that widens the further the caster stands from the
  floor — what one point light and a shadow map cannot do. The floor gets a
  lightmap (256² on Foundry, about 0.47m a texel), jittered then blurred so a
  regular grid's banding becomes noise fine enough to blur away, and packed
  SQUARE-ROOT into 8 bits because light is wanted most finely in the dark.
  Cover, walls, roof and fixtures take the same light per vertex in a
  `cxBake` attribute, plus what the floor throws back up. Ambient is NOT
  baked: it is a uniform, so it tunes without a re-bake.
  **One unit of baked light is the floor directly under a single panel**,
  measured per map rather than assumed, so a lower roof or a bigger panel
  lands at the same exposure.
- **It is spread over frames behind the menu, and finished at the door.** A
  whole map is about half a second of work (Foundry 367-475ms for rebuild
  plus bake). Behind the menu that is free, because the arena is not on
  screen; done in one go it would freeze the MAP card on every click.
  `setMenuBackdrop(false)` calls `litBakeFinishNow()` so the first frame of
  the arena is never an unlit one, and a build that happens while already
  playing (a multiplayer `welcome` naming another map) bakes synchronously.
- **Texels the bake cannot reach are filled from their neighbours** — under
  cover, inside the walls. They are never seen, but the texture is filtered,
  and a black texel beside a crate smeared a dark edge onto the floor in a
  different place for every crate, depending on how it fell on the grid.
- **The shader patch** (`litPatch`, kinds floor / wall / cover / ceil) is
  `MeshStandardMaterial` with Three's own light loop cut at two known lines so
  the directional block is fenced off, and the ambient term replaced by the
  bake. **Point lights still land on these surfaces** (a flaming bolt), which
  is why the key is skipped rather than all direct light zeroed. **The key's
  shadow map is still read by hand**, so a player's shadow falls on baked
  ground. Nothing static casts in this look, so the shadow box is 68m round
  the camera instead of 140m round the arena — the same texture over a
  quarter of the area — and its focus is snapped to whole texels in the
  LIGHT's frame, or every shadow edge crawls as you walk.
- **Contact shadow at the foot of cover is computed, not baked**: how much of
  the sky a point on the floor has lost to each box, per pixel. A lightmap
  texel half a metre across could never be crisp there. The perimeter walls
  join that list with their height capped at 2.6m; at the full 8m they dimmed
  the floor for eight metres out, which read as a dirty room.
- **The floor's mirror is solved, not rendered.** The panels are rectangles
  on a grid at a known height, so the reflection is exact per pixel: reflect
  the eye ray, meet the lamp plane, see whether it landed on a panel, blur by
  roughness, and test the ray against the cover so a lamp behind a crate does
  not show in the floor in front of it. The wall strip is done the same way
  against the four wall planes. No second render of the scene. It keeps only
  a tenth of the generic PMREM reflection, which is what made the old graded
  floor milky at a distance.
- **`LIT` holds every number; `LITU` holds the uniforms**, one set of objects
  shared by every lit material, so `LITU.uLitGain.value = 6` in the console
  retunes the whole room live. Gain, ambient, shadow depth, reflection
  strength and the strip colours need no re-bake.
- **The two real lights only reach what moves.** A lit surface skips the key
  and replaces the ambient, so in the arena the hemisphere and the key light
  players, targets and the gun and nothing else, and are set for those:
  fill 0.62, key 1.05, coming down 23° off vertical. With the old slanted key
  and 0.22 fill anyone facing away from it was a black cut-out. `litLights()`
  switches these on entering the arena and back at the menu.
- **Players carry a rim light** (`rimPatch` / `RIMU`, models.js): a cool edge
  highlight, strongest on what faces up. Dark armour in front of a dark
  barrier was a shape found late. Zero at the menu and in FLAT.
- **The floor is labelled A1 to E5**, one cell per lamp, as callouts two
  players can both see. All markings are one canvas laid over the arena,
  drawn north-up, premultiplied so paint edges have no dark fringe.

Learned here, each of them the hard way:
- **The strip is an accent.** At full strength on what faces down it turned
  the roof red for ten metres in from every wall and the room stopped having
  a colour of its own. It is `stripRoof` (0.22) on the roof, and the tan wall
  scan is mostly desaturated in the shader, because tan under crimson is
  salmon.
- **A canvas colour is decoded from sRGB, which stretches the gap between
  channels.** A slate picked as (65, 75, 89) came out royal blue in the room.
  Paint for these textures is chosen nearly neutral.
- **Used raw, the photoscan's roughness chopped the mirror into chalk.** Every
  scratch switched the reflection on and off. The mirror takes 70% of one
  fixed roughness and 30% of the texture.
- **Picking one of two box extents for the contact shadow drew a straight
  line from every corner of every long barrier.** It blends between them.
- **A bevel given one texture coordinate along its width** showed a single
  column of the texture stretched across it — on a crate, a strip of
  something else nailed down the corner. Its far edge carries the UVs on by
  the bevel's own width.

**Frame cost, measured** on Intel Arc integrated graphics (ANGLE, D3D11) by
running the whole `loop()` 40 times at each of five viewpoints and forcing
the GPU to finish with a one-pixel `readPixels`: at 1280×720, LIT 3.2-3.6ms
against FLAT 2.6-2.8ms; at 1920×1080, 5.05ms against 3.3-3.5ms. Both leave a
60fps budget of 16.6ms mostly unused on that machine. Lit geometry on Foundry
is 8 meshes, 11,684 vertices, 15,522 triangles.

Checked: the menu keeps its lights (0.22 / 1.55) and its bloom; FLAT draws 48
flat parts and no lit ones with the Phong rifle back; LIT draws 8 lit and no
flat; quitting restores the studio and the sun at (25, 55, 18). Two clients
joined one room on Foundry with no console errors and saw each other.

Not checked: a real match played by people, a phone, or a machine weaker than
the one above. **Substation gets all of this for free and has not been tuned**
— Jack considers that map badly made and wants it left alone for now
(2026-11-13), so nothing here should be read as a judgement that it looks
right.

## Every model is drawn in code (`drawn.js`)

Jack, 2026-11-15: remove every downloaded model, draw them, show the hands in
first person and move them on a reload. Loaded after weapons.js, unnumbered.
The FBX/GLB files and the Spartan textures are deleted from the repo; the
loaders in models.js and weapons.js are gone. This also ends the problem that
the player model was fan art of a character another company owns.

- **Except the rifle**, which since 2026-11-21 is Saltline's PAC-9 loaded from
  `assets/pac9.bin` (see The PAC-9, above); `drawRifle` is its fallback.
- **Guns** (`drawRifle` etc.) are boxes and tubes built pointing down -Z in
  the holder at the old offset (0.02, -0.03, 0.05). The front sight must be on
  the centre line: `aimTop` is still found by `centrelineTop`.
- **Arms** (`drawArm`) have their origin AT THE HAND. `armsFrame()` (called
  from `feelFrame`) walks the left hand fore-end -> magazine -> down -> back,
  timed as a share of `reloadMsNow`, with the magazine following the hand.
  The shotgun feeds three shells instead.
- **loop.js used to plunge the gun out of view on a reload** (`rDip` 0.22,
  full `rRot`), which hid all of it; it is a slight tilt now (0.05, 0.30),
  and the hip pose is raised from -0.28 to -0.225 so the hands are in frame.
- **The operator** (`makeOperator`) replaces `newPlayerMesh` / `newBotMesh`
  and the menu hero. Limbs are groups pivoted at the joint, so `animate()`
  in loop.js makes remote players WALK; the Spartan was a rigid statue.
  Practice targets are amber so a target is never mistaken for a person.
  Only parts 0.25m or bigger cast shadows.
- **The crossbow is Jack's MODEL again, not drawn** (2026-11-15: he did not
  like the drawn one). `assets/crossbow.fbx` was restored from git and loads
  into both ability slots, fire (G) and smoke (X), through the old
  `ABILITY_MODELS` entry. The loader swaps out only the parts tagged
  `userData.drawn` - drawn.js puts a hand in the same holders. The blade is
  still drawn.
- **The rifle has NO scope, by Jack's choice** (2026-11-15). A tube scope and
  then an open reflex sight with a close aim (`adsZ`) were built and he had
  them removed: the rifle aims on its iron sights and red dot, as before.
- **The muzzle flash has no real light.** One PointLight in the scene, even at
  intensity 0, made every lit pixel compute it: an idle frame went from about
  5ms to 9-11ms and Jack felt it as lag on the trigger. Do not add one back.
- Seen in captured frames: rifle idle with the left arm, a mid-reload frame,
  the pistol, the menu operator (before its visor fix). NOT seen: the fixed
  visor, sniper, shotgun, the abilities with a hand, a remote player walking.

## Feel was removed (2026-11-15)

There was a `feel.js` (muzzle flash sprite, impact sparks, a camera kick on
your own shots, a spring on the weapon, patrolling practice targets) and a
16% convolution reverb in the audio graph. **Jack had all six removed.** Do
not bring any of them back unasked. What remains of that file is one line in
`loop()`: `armsFrame()` (drawn.js) is called directly while playing, because
feel.js was what drove the hands and the reload animation.

- Practice targets are **stationary again**, as Architecture says.
- The view still rises on each shot: that is the gun's own recoil, applied to
  `me.pitch` in `shoot()`, not the removed kick.
- Checked by driving frames: no sprite or Points object in the scene, all 8
  targets unmoved over 120 frames, the left hand 38cm off its rest pose
  halfway through a reload, no console errors.

## Firing lag: shader programs (2026-11-15)

Jack: *"why is it so laggy when i open fire"*. `shoot()` itself costs ~0.6ms.
The lag came from **shader programs being built mid-fight**, measured by
wrapping `gl.linkProgram` / `gl.deleteProgram`: idle frames build none, 20
rifle shots built 20 and deleted 20, and **one crossbow bolt built 16**.

- **Three deletes a program when the last material using it is disposed.**
  Every tracer made a `LineBasicMaterial` and disposed it 60ms later, so the
  program died and the NEXT shot compiled it again. Tracers are now a pool
  (`tracerPool` in effects.js): hidden and reused, never disposed.
- **Changing the number of lights recompiles EVERY material in the scene.**
  Each bolt carried its own `PointLight`, so firing one rebuilt every lit
  material, and so did it going out. The bolt has no light now (the faint glow
  on nearby walls is gone). **Never add or remove a light per event.**
- **Per-event materials are shared and flagged `userData.keep`** (arrow and
  smoke-bolt parts `ARROW_MAT`/`ARROW_GEO`, mark silhouettes `MARK_MAT`).
  `disposeTree` in weapons.js skips anything flagged, so clearing one arrow
  cannot delete the program every other arrow uses.
- **`renderer.compile()` does not warm what the composer draws.** It built a
  program under a different key and the first real shot still compiled.
  `warmTracers()` (called first thing in `startPlay`) warms through the REAL
  render path: one zero-length live tracer in front of the camera,
  `frustumCulled = false` because the camera has not reached the spawn yet.
- Measured after: a 30-round burst builds **0** programs and deletes 0, the
  shotgun 0, a repeat bolt 0, a repeat smoke 0. The first shot of a session
  and the first bolt still build **1** each, once — a single hitch, not one
  per shot. Not fixed: the baseline frame (~318k lit triangles, ~173 draws).

## Sound

All of it is synthesised in `Sfx` (`hud.js`); there are no audio files. The
first version was one oscillator or one noise burst per event, which is why
it read as a toy. A gunshot is now four layers — crack (ms of high noise),
body (band-passed noise, the weapon's size), thump (a sine dropping in
pitch) and tail (low noise, the room answering) — weighted per weapon in the
`GUN` table.

**Footsteps are paced by the distance you actually COVERED**, measured at
the end of `movePlayer` after collision has had its say — not by the
velocity you asked for. In the open the two are the same number; with
something in the way they are nothing alike. Collision moves you back out
of a wall, it does not slow you down, so `me.hv` sits at full walking
speed for as long as you hold the key while you go nowhere — and the old
test (`me.hv.lengthSq()>1`, distance from `me.hv.length()*dt`) laid down a
step every 1.6m of travel that never happened. Measured: six footsteps
while moving 10cm into a wall, now zero, with open-ground pacing
unchanged (3 steps per 5.6m walking, 7 per 15.6m sprinting, 4 per 5.25m
crouched). Remote players' footsteps a few hundred lines down have always
been paced this way, off the drawn delta. `gone < 1` guards it: a jump of
over a metre is a respawn or a teleport, not a stride.

**Sounds can be placed.** Pass `at` ({x,z}) and `bus()` attenuates, low-passes
and pans it relative to where you stand and face. `ref` is the distance at
which it is half as loud: 11m for a footstep, 30 for a gunshot, 16 for a pool
or a cloud. This is what makes other players audible at all — their shots
used to draw a tracer and play nothing, and their footsteps did not exist.
The server's `shot` event carries `w` (the gun) and `f` (first packet of a
trigger pull), because a shotgun sends eight packets per shot and eight
reports is just noise. Remote footsteps are paced by distance covered
(`REMOTE_STRIDE`) and only while upright — crouch or go prone to move quietly.

**Levels were measured, not guessed**, by rendering each sound through an
`OfflineAudioContext` (`Sfx._use(ctx)` exists for exactly that). The first
cut peaked at 0.13 of full scale for a rifle, quieter than the beeps it
replaced: filtered noise loses most of its level. `MASTER` (2.4) is makeup
gain before a compressor, and a tanh shaper sits last as a ceiling — a
compressor only leans on peaks, and the worst stack (sniper, shotgun, four
rifles, a hit and a kill at one instant) overshot to 1.04 through its
attack. Measured now: own rifle ~0.36, sniper ~0.49, that stack 0.79-0.84.
Envelopes fall to `FLOOR` (3%) by the end of their duration and then cut;
decaying exponentially all the way to silence spends most of the stated
length inaudible.

## Hit zones

Bullets are zoned: **head ×2.5, torso ×1.0, arms and legs ×0.65**. Each zone
is a sphere per stance in the `ZONES` table, so crouching and going prone
still shrink you. **Head and torso are exactly the old two-box model** —
head 1.70/0.30, torso the former body sphere 1.05/0.55 — so nothing that
used to connect reads differently. Arms wrap the torso and legs sit under
it, meaning limbs only ever ADD hits that previously missed. The table lives in **both** `mp/server.js` and
`mp/public/weapons.js` and must stay in step, or target practice teaches the
wrong aim.

The **head sphere is fitted to the model**: its head box is 0.26×0.28 at 1.68
with a helmet above, so the head occupies y1.54–1.87 and is 0.15 half-wide,
and the sphere is r0.19 at 1.70. It used to be r0.30 — reaching 14cm down
into the chest and 13cm of empty air above the helmet. Because it now hugs
the head, **a head hit simply wins**; that was unsafe at r0.30, which is why
the old code had to fall back on nearest-entry against the body.
An **`upper`** sphere covers the shoulders and upper arms: the torso sphere
tops out at y1.60 while the arm boxes run to 1.75, so without it the upper
arms swallowed shots entirely.
**Training aids** in the settings panel, all target-practice only via the
`training(key)` helper: `showBoxes` draws the hitboxes, `infAmmo` stops the
mag emptying, `noCooldown` stops ability charges draining and clears the roll
cooldown. They are gated to practice on purpose — ammo and charges are
client-side, so honouring them in a match would just be a cheat switch.

Turn on **HITBOXES** in the settings panel (target practice only) to see all
of this drawn on the bots. It is generated from the same `HITBOX` table that
`hitZone` tests, so the picture cannot drift from the behaviour.
A body hit is then split by **how central it is** — the perpendicular
distance from the shot line to the target's vertical axis, against `CORE_R`
(0.26). Inside that it's the torso, outside it's an arm. It is NOT a second
sphere: a sphere small enough to exclude the arms also excludes the upper
chest, so central shoulder-height shots would have scored as arm hits. The
model is only ~0.41 wide (torso to ±0.25, arms 0.27–0.41), which is why an
"arms" sphere *outside* the 0.55 body sphere never registered at all.
Legs are only consulted when neither head nor body connected.

**Crossbow bolts are zoned now, with their own two numbers.** `XBOW.headDmg`
90 and `XBOW.bodyDmg` 50, not the gun multipliers: ×2.5/×1.0/×0.65 off a 90
head gives 36 on the torso and 23 on a limb, which guts a 30s cooldown. The
bolt only has two hitboxes anyway, body and head - no arms or legs. The burn
rides on top of either, so a head hit is effectively 150 and a body hit 110.
Two things this needed beyond the numbers. The arrow loop already fired both
`raySphere` tests and threw the answer away with `Math.min`, so it just had
to keep which one it met. And **a head hit WINS, it is not the nearest
entry**: the body sphere runs to 1.65 while the head starts at 1.51, and
nearest-entry hands that 14cm band to the bigger sphere - a bolt straight
through the head scored 50 unless it cleared 1.65. Same rule `hitZone` uses,
and safe for the same reason: the bolt's head sphere is now `HITBOX.head`
(r0.19 fitted) rather than the old r0.34, which reached 14cm into the chest
and would have paid out for centre mass. The `impact` and `kill` events
carried a hardcoded `head:false`; they report it properly now, so the marker
and the kill feed agree with the damage.
Measured on the server at 4m: head 100->10, body 100->50, and a shot at 1.58
in the overlap band 100->10. On the range the boundary sits exactly on the
sphere - 1.55 gives 90, 1.50 gives 50.
**One shot per round when probing this**: 90 plus the burn kills, and a
second reading off a corpse, or off hp clamped at 0, says nothing. Note too
that (0,0) is the resupply crate, so a target sent there is pushed onto it
and bolts bury themselves in its side - the 18 damage you see is the pool
burning, not a hit (`scratchpad/bolthead.js`).

## Resupply crate

The big crate dead centre of the map is a pickup. Walk inside `RESUPPLY.radius`
(5m, drawn as a ring on the floor) and your ammo is topped up. In a match it
also pays `RESUPPLY.cash` ($100), but that is **one prize per round for the
whole room** — the first player to reach the crate takes it (`resupplyBy`)
and nobody else can until the next round. Everyone else still gets ammo, and
ammo refills every time anyone re-enters. The claim is broadcast so the ring
greys out and the room knows it has gone.
The server owns the money, the client owns ammo and refills its own, so target
practice does the proximity check itself in `loop.js`.

## Gotchas discovered the hard way

- **`object.position` is read-only** in this Three.js build —
  `Object.assign(mesh,{position:...})` throws. Use `.position.set()`.
- **Additive blending is invisible** against bright backgrounds. The fire bug
  was exactly this. Use solid materials with opacity.
- **Tone mapping and the HDR environment were deliberately removed** (Jack's
  call). Because of that, **metalness must stay at 0** — metal with nothing to
  reflect renders black. Don't reintroduce `envMap`/`metalness` without an env.
- **Don't add point lights casually** — with no tone mapping they blow the
  ground out to white discs.
- Character models face **+Z**, and every place we aim one already accounts
  for it: remote players get `yaw + PI`, and bots get `atan2(dx,dz)`, which
  points +Z at you. So **no extra per-model flip is needed** — `SPARTAN_FACE`
  is 0. It used to be `Math.PI`, which corrected an already-corrected angle
  and showed you the Spartan's back.
- **Replacement materials on a SkinnedMesh need `skinning: true`.** Build a
  fresh `MeshStandardMaterial` for a rigged model and it defaults to false,
  the GPU ignores the bones, and the model renders in its raw bind pose —
  standing there with its arms out. The shadow pass warns once per mesh per
  frame, which also floods the console.
- **Sketchfab FBX exports carry junk**: the Spartan ships a display
  groundplane mesh named `Floor` (drop it, or every player drags a 2.3m disc
  around) and references three `.dds` IBL cubemaps that aren't in the
  download. `fbxTexMgr` redirects those and the crossbow's missing palette
  JPG to a 1px blank so they don't 404.
- **Force `metalness = 0` on anything loaded from a file.** `fitWeaponModel`
  does this now — the sniper's GLB arrived at 0.4 and rendered dark.
- `requestPointerLock()` returns a promise that rejects in embedded frames —
  always go through `lockPointer()`.
- Viewmodel holders are built from `WEAPONS`, not the model-file list. A new
  weapon needs a holder or every model vanishes when you equip it.
- Dispose **both** geometry and material on throwaway meshes (tracer leak).
- **The global keydown handler must bail on form fields** (`typingInField`).
  It binds bare letters, and `KeyO` sits *above* the `gameState` guard and
  calls `preventDefault()` — so typing an `o` in the callsign box opened the
  graphics panel and ate the character. Any new binding inherits this; add it
  below the guard.
- **An empty gun clicks ONCE per trigger pull.** An auto weapon calls
  `shoot()` every frame while the button is held, and the empty-magazine
  branch returns before `lastShot` is touched — so the fire-rate gate at
  the top of `shoot()` never throttled it and `Sfx.empty()` fired 60 times
  a second. `dryClicked` latches after the first one and is released by
  mouseup, by switching weapon, or by actually firing a round. The reload
  attempt still runs every frame, which is what makes an empty gun reload
  itself the moment it is able to. Measured: 1 click while holding the
  trigger for 120 frames, against 120 before.
- **Ability charges are per-slot** (`abilityCharges` / `abilityRecharge`,
  keyed by weapon index, `ABILITY_SLOTS` lists them). They used to be two
  crossbow-only globals; with a second ability that would have meant both
  sharing one pool. Add an ability → give it `kind`, and read charges by
  `currentWeapon`, never a global.
- **Through-wall marks rely on `depthTest:false` plus `renderOrder`.** Marks
  sit at 900 and `switchWeapon` pushes the equipped viewmodel to 1000, or an
  enemy silhouette paints over your own gun. A newly loaded weapon model only
  gets that renderOrder when you next equip it.
- **Put fire out through `extinguish()`, never by zeroing `burnUntil`.** The
  burn loop skips dead bots, so a bot killed mid-burn kept its fx group
  parented to its mesh and `respawnLocalBot` made that mesh visible again —
  it came back permanently alight. Every kill path has to call it.
- **The ceiling is in `wallMeshes` / `RAY_BOXES`, never in `colliders` or
  `RECTS`.** Bullets and arrows must stop at it, but those two lists also feed
  2D movement (`resolve2D`, `insideWall`, `lineClear`), and a box spanning the
  whole arena there would shove every player sideways out of the map.
- **Only a TOP face holds a bolt.** A wall, the side of a crate or the roof
  stops it dead and it falls straight down from the point of contact,
  landing wherever it comes to rest. Nothing hangs in mid-air on a wall
  or dangles from the ceiling. Ricochet reflects exactly **once**
  (`bounces` starts at 1); after that the bolt obeys the same rule. **The
  floor is not a collider box** — it's the `a.y < 0` test — so it carries
  its own ricochet branch, or a banked shot dies on the ground.
- **A bolt that runs out of life mid-air fizzles onto the ground beneath**
  rather than vanishing. A floor ricochet lands there: it skips upward and
  the post-bounce life cap expires before it comes back down.
- **Payloads land at the height the bolt stopped**, not on the floor. `dropFire`
  / `dropSmoke` and `spawnGroundFire` / `spawnSmoke` all take a y, and "am I
  standing in it" is measured relative to the pool's own height — so a pool on
  a crate burns people on that crate, not under it.
- **Don't let the ceiling cast shadows.** A shadow-casting lid between the key
  light and the floor drops the entire room to black.
- **Server colliders are 3D boxes (`RECTS` carry `miny`/`maxy`), and the ray
  tests must stay 3D.** They used to be full-height 2D rectangles, so you
  could never shoot over cover — and standing *on* a crate put your own muzzle
  inside a collider, which set the wall distance to 0 and made every shot you
  fired miss. `rayBoxHit` returns a true 3D distance in the same units as
  `raySphere`; the old 2D test returned a *horizontal* distance, so any angled
  shot was comparing two different scales. Keep `LAYOUT` heights in sync with
  the client's. `resolve2D`, `lineClear` and `insideWall` are still 2D on
  purpose — they only ever run at ground level.

## Testing notes

Verify in the browser via `javascript_tool`, not by eyeballing. Two traps:
- Calling `loop()` synchronously gives `dt ≈ 0`, so anything time-smoothed
  (FOV, stance, velocity) won't move. Force a timestep:
  `frameGate=0; last=performance.now()-16; loop();`
- Set `SETTINGS.fpsCap = 0` first or the frame limiter skips your frames.
- Reset ability state (`rollT`, `slideT`, cooldowns) between checks — leftover
  state silently invalidates results.
- **`loop()` re-arms itself, so calling it by hand starts a SECOND loop** that
  never stops: every manual call leaves another `requestAnimationFrame` chain
  running and the game does its work twice, then three times. Stub it for the
  call: `const raf=requestAnimationFrame; requestAnimationFrame=()=>0;
  try{ loop(); } finally { requestAnimationFrame=raf; }`.
- **`applySettings()` saves.** Setting `SETTINGS.fpsCap = 0` or a resolution
  scale for a test and then calling it writes that to `localStorage`
  (`botstrike.gfx`). Put the values back and call it again when done.
- **To look at a frame, capture the canvas rather than the pane.** The Browser
  pane's own screenshot returned only the top-left quarter of the page at
  device-pixel-ratio 2, and nothing renders at all while the pane is hidden.
  `renderer.domElement.toDataURL()` works, but only in the SAME task as the
  render — the drawing buffer is cleared once the frame is presented — so
  drive `loop()` by hand as above, read the canvas straight after, and send
  the result somewhere it can be opened (a throwaway local receiver that
  writes the POST body to a file does it). That is how every lit-arena frame
  was judged. The HUD is HTML and is not in such a capture, which for judging
  the 3D is an advantage.
- **Time a frame with a forced finish**, not with `rAF`: run `loop()` N times,
  then `gl.readPixels` one pixel so the GPU has to complete, and divide.
  `rAF` in the pane is throttled whenever the pane is not in view.

## Parked / possible next

- **The push toward a AAA standard** (Jack's ask, 2026-11-12). He pointed at
  Saltline as the bar. The framing agreed with him: a literal AAA game is
  hundreds of people's models, animation and recorded sound, which code
  cannot make; what code CAN close is lighting, materials, feel and sound.
  **Saltline is in `SALETINE/` to be read, not shipped** (one exception, at
  Jack's request on 2026-11-21: the rifle is its PAC-9) — techniques only,
  never its code, its level or its look; Crimson X's look is its own menu's
  crimson on near-black. Done so far: the lit arena on Foundry, the gun's
  second skin, the rim light. What is left, in the order it would show:
  1. ~~Feel~~ and 2. ~~the room in the sound~~ were built (flash, sparks,
     kick, weapon spring, reverb) and **Jack had them removed** (2026-11-15).
     Not a to-do any more; see Feel was removed.
  3. **Moving things lit by where they stand.** The gun and the players are
     as bright in a shadow as under a lamp. `litBounceAt` already samples the
     floor's light on the CPU at any point; it is not yet used for this.
  4. **Air.** Dust in the pools of light, shafts under the panels — additive
     blending works now the room is dark, which it never did before.
  5. **The operator.** He is fan art of a character Microsoft owns (see the
     README: hobby use only), he has no animation at all — he stands in one
     pose and slides — and nothing above fixes either. An original, animated
     operator is the largest single gap left and is not a code problem.
  6. **Substation**, when Jack wants it: he considers the map itself badly
     made, so the lit look there is untuned by request.
- **Slide is disabled** behind `SLIDE_ENABLED` — see `extras/slide-ability.md`.
- **Smoke is cosmetic cover only**: it does not block bullets or line of
  sight server-side. You can see and be shot straight through it. Making it
  actually occlude means adding the clouds to the `fire` handler's occlusion
  test, which is a real balance decision.
- The snapshot ships `mk` (who tagged you) to **every** client, and each one
  filters to `myId`. A modified client could read other people's tags — the
  same accepted tradeoff as client-authoritative movement.
- Firing while clipped **inside** a collider drops the payload at your feet,
  since the ray starts inside the box. `resolve2D` normally keeps players out
  of geometry, so it shouldn't happen in play.
- **The roll tumble pivots at the hips, and its offset must not feed back
  into the position lerp.** `animate()` keeps an interpolated base
  (`o.bx/by/bz`) and adds the tumble on top. Writing the offset straight onto
  `m.position` and lerping from it next frame compounds the error — the
  avatar ended a roll floating ~2m up and sank back down.
- Remote avatars use Euler order **`YXZ`** so `rotation.x` tips them relative
  to the way they face. With the default order it is a world-axis rotation,
  which cartwheeled anyone not facing north.
- **Peek moves the camera, not your hitbox.** The server only knows the x/z
  you send, so leaning out shows you more without exposing you. That is the
  usual lean tradeoff; closing it means sending a lean offset and applying it
  to the server's hitbox.
- **Ground fire burns whoever stands in it** — `FIRE.dps` (18), renewed every
  tick they stay. **Stepping out doesn't put you out**: you walk away alight
  at `FIRE.lingerDps` (6) for `FIRE.lingerMs` (5s). `graceMs` only covers the
  gap between ticks while you're still in it. A fiercer burn from a direct hit
  keeps precedence over the lingering rate. That is ~6s
  to kill a full-health player, in a 8.7m pool that lasts 9s: strong area
  denial, so it is the first number to turn down if the crossbow feels
  oppressive. Burns carry a per-victim `burnRate`, and walking into a pool
  takes the MAX of the two so a pool can never slow a fiercer burn. The pool's own thrower
  is immune, same rule as smoke not tagging its own thrower; drop the
  `f.by === id` check in `standingInFire` to make it burn everyone.
- **`FIRE` on the server and `GFIRE` on the client must agree** on radius and
  lifetime, or the fire you see is not the fire that hurts you. Both also
  carry `top`, the feet height above which you are clear of a pool.
- `GFIRE.radius` is 4.35 (3x `baseRadius`). Flame count and size are derived
  from that ratio, so changing the radius alone keeps the pool looking right.
- The crossbow's CreativeTrio palette texture wasn't in the download, so it's
  flat two-tone (limbs vs stock). A palette JPG would give it real colour.
- Never built: a real fail state. Bots don't shoot, so you can't lose. Wave
  survival + a difficulty toggle is the biggest remaining gameplay gap.
- Sound is still synthesised (no audio files), but layered and placed now —
  see the Sound section. Recorded samples would be the next step up; they
  need files Jack supplies or approves a source for.


## Salvo (2026-11-28)

The fire-and-explosives agent, after Delta Force's Uluru (his Composite
Incendiary and Loitering Munition). **All numbers are `SALVO` in robots.js**,
the one file both sides load, so the range and the match cannot disagree.

- **Passive, blast-proof:** `blastMul` (0.25) of every fire and explosion
  reaches him - `blastAt` (every blast), `burnTick` (pool and crossbow burns)
  and the drone's dive (`robotWorld.hurt`, how 'drone'). Owners were already
  immune to their own grenades and pools. Measured: a 90 frag at his feet
  does 23.
- **One blast function now:** `blastAt(room, x, y, z, byId, cfg, now, name)`
  (server.js) is the old explodeGrenade body with `cfg` {radius, full, dmg};
  Blast's grenade goes through it with `GRENADE`, unchanged. `room.blasts`
  holds timed blasts (barrage shells, missile bomblets) ticked in tickRoom.
  `blastDamage` in robots.js is the same falloff for the range.
- **G, `INCEN` slot** (weapons.js, appended AFTER the blade so the guns keep
  0-4, which GUNS indexes): thrown by the grenade code; `ricochet` (right-
  click) is FRAG. Fire bursts on the first thing it touches (server: a
  collision or the floor sets `fuseAt` to now) into a pool with its own
  `r/dps/ms/linger` (`dropFire(..., pool)`, `spawnGroundFire(..., opt)`;
  pools carry their own numbers now, Aseed's pass none and are unchanged).
  Frag: 1s fuse, `SALVO.frag`. Snapshot flag bit 2 (4) marks the
  incendiary for its own mesh.
- **V, barrage, AIM AND PRESS** (the standard for any spot-targeting
  ability now): V shows a ring where the crosshair meets the world (grey
  past 60m), left-click calls it, V again, right-click or Esc calls it off. The
  server checks range and cooldown, lays 6 shells at random in 10m over 3s
  after a 2s warning, and tells the whole room (`barrage`: ring + whistle).
  **Open sky only** (Jack, 2026-11-29: not indoors): `openSky(rects, x, y, z)`
  in robots.js refuses a spot with any box or roof over it (roofs, upper
  floors, galleries, pipe racks); the ring goes grey and the server checks
  the same with `mapRects + mapRoofRects`. ~63% of works is open sky.
- **X takes out the LAUNCHER** (`MISSILE` slot, appended after `INCEN`;
  Jack, 2026-11-28, like Uluru's): click from the hip and it flies straight
  down your aim on its own while you keep moving; right-click to aim, then
  click, and it is guided (camera, mouse, feet frozen). `missileFire(guided)`
  in salvo.js; its one "charge" is the cooldown (`abilityTick` / `abilitySpent`
  special-case it), and after firing you are handed your gun back.
  Guided, **W boosts it** to `speed x boost` (22 -> 55 m/s, `boostAcc` 40
  m/s2) and the view widens 16 degrees; the server's `mpos` check allows the
  boosted speed. With NO COOLDOWN on the range a GUIDED one has no fuel limit (a hip shot keeps its 8s) and
  flies past the site edge; left-click while flying sets it off in the air.
- **The missile itself = a robot of kind 'missile'** so the existing shot code
  (`robotOnRay`, `shootRobot`, `damageRobot`) shoots it down: 40 HP, two
  rifle hits. The PILOT flies it locally (salvo.js: mouse steers, camera
  rides the nose, movement and firing frozen) and reports `mpos` (vetted
  against its top speed) and `mboom` (75 + 4 bomblets of 25). Out of fuel
  (8s) or the pilot dead: it goes off where it is; shot down: no blast.
  A refused launch answers `missile {no:1}` and the client ends it. The
  owner's copy from the server is hidden (he draws his own).
- **Range:** the same timings with `localBlast` / `localMissileBlast`
  against the targets.
- **The gear is drawn like the guns** (2026-11-28, Jack: "improve the model
  for the vgx ... more detailed"), all in salvo.js with drawn.js's kit
  (dmatL finishes, dProf, dRail, dScrew, dKnob, dDecal), real sizes:
  `makeIncenMesh` an AN-M14-style can (63 x 118mm, red bands, vents, fuze,
  spoon, pin, stencils; thrown at 1.6x), `drawLauncher` a shoulder tube
  mounted with `mountGun` (two gloves, VM_RIGS) whose REFLEX SIGHT is on the
  centreline with the tube to its right, so aiming (`redDot`, aimTop 0)
  looks through it over the tube; `makeMissileMesh` (ogive, seeker, canards,
  scissor wings, tail fins, nozzle, flame); `makeShellMesh` a 155mm HE round.
  `salvoGlove` wraps `gloveEveryGun` to put both in the PAC-9 gloves.
  **The barrage event carries its shells** (`shells: [[dx, dz, ms, y]]`,
  `barrageLayout` in robots.js, shared by the server and the range): one per
  slice of the 10m circle so they cover the area, each falling STRAIGHT DOWN
  from 70m onto whatever is under its own spot (ground, crate, roof), in a
  shuffled order; drawn for the last 1.1s before it lands.
- **Placeholders until Jack draws them:** the three HUD tiles reuse
  cd-grenade / cd-fire / cd-drone, and `OP_LOOKS.salvo` is scorched brown
  with an ember plate.
- Frag widened (Jack, 2026-11-28: "a wider area" for the grenade): radius 5.5 -> 8 m, full damage inside 2 m (was 1.5); Blast's frag is unchanged. `SALVO.frag.fx` (1.45) scales its flash and smoke: `blastAt` sends it in 'boom', `boom(x, y, z, fx)` reads it.
- Measured: range - incendiary pool r 5.5, frag 1s/90, barrage on a target
  (100 -> 25), missile kill; match (two tabs) - out-of-range barrage
  refused, barrage warning seen by the victim and 56 damage, frag kills,
  passive 90 -> 23, the server's missile follows the pilot, shot down by a
  rifle (`die:missile`) and the pilot's view ends. No errors either side.

## Salvo's V: the LTD-9M binoculars (2026-11-30)

Jack (with his LTD-9M picture): "take out this binoculars, right click to aim
than click to release". The shell barrage is the same (SALVO.barrage, the
server's 'barrage'); only how it is aimed changed. V is now the WEAPONS slot
`BINOC` (kind 'binoc', `AGENTS.salvo.v`), whose one charge is the barrage's
cooldown (abilityTick, like the missile): during the cooldown V does nothing.
Right-click looks through them (adsFov 22; the gun is hidden as with a scope)
and `binocFrame()` (salvo.js) shows the viewfinder: a green night-vision tint
and vignette, a compass strip with the heading, corner brackets, a crosshair
with a diamond, "DIST 0009m //" and LOCK READY / NO CLEAR SKY / OUT OF RANGE,
plus the barrage ring on the ground. A click while looking (`binocClick`)
calls `barrageConfirm()` (now returns true when sent) and switches back to
your gun; a click without looking gives a toast. The old V ring-aim mode
(barrageKey) is no longer bound. Model `drawBinoculars()`: olive composite
housing, emerald NVG and amber FLIR objectives with screwed bezels, laser
emitter, control panel with two knurled buttons, red LED and labels, a hinged
GPS/compass lid with its rose, ribbed rubber grip, stencils, rubber eyecups;
held in both PAC-9 gloves. Weapons page entry and strings (EN + zh). Checked
in game: out on V, viewfinder, LOCK READY outdoors, the barrage lands and the
cooldown runs, V refused while cooling.
Range then raised to 100m (Jack): `SALVO.barrage.range` 60 -> 100, which the
server's 'barrage' check and the viewfinder's OUT OF RANGE both read.

## TxF, the hidden agent (2026-11-28)

Jack: a hidden character only a code in the callsign can summon. Name TxF;
Jack chose the code (ask him; it is not written anywhere). **All numbers are `TXF` in robots.js**,
shared like SALVO. Client side is `txf.js` (after salvo.js, before hud.js).

- **The code is never written in the game.** robots.js keeps only two
  hashes (`TXF_HASHES`, the sign first or last; spaces, emoji variation
  marks and case ignored) and `txfCodeOk(s)` is used on both sides. Do not
  write the code itself into any file, comment or commit message.
- **Unlock is typed every time** (Jack's choice): while the CALLSIGN box
  (`#nameInput`) holds the code, `agentIds()` includes TxF and the AGENTS
  page lists it (`AGENTS.txf.hidden`). Clear the box and you go back to your
  previous agent (`txf.prevAgent`). `myAgent` never loads as `txf` from
  localStorage. `callsignName()` sends "TxF" in place of the code; the
  server also renames anyone whose name passes `txfCodeOk`, and a TxF is
  always named TxF, so the code can never reach a scoreboard or kill feed.
- **The server checks the code** from `auth.txf` at connect, and **one per
  room**: a second TxF or a wrong code joins as Aseed and gets `txfno`
  (`code` / `taken`); the client switches and says so. Others get `txfjoin`.
- **500 HP**: `maxHpOf(p)` (server) and `maxHp()` (client) for every "back to
  full" (respawn, potions, the range's fall reset). The HUD bar is a share
  of max. **The snapshot's hp is a u16 now: SNAP_VERSION 5, PLAYER_B 22**,
  and player flags bit2 is "flying". The decoder in session.js changed with
  it; the probe `mp/scratchpad/txfmp.js` has its own decoder.
- **Flight** (`txfFlyStep`, from movePlayer before ladders): double-tap Space
  (300ms) to take off or land; Space up, **C down** (not Ctrl: Ctrl+W closes
  the tab), WASD along the look at 12 m/s, Shift 18, horizontal capped at 19
  for the server's 20 m/s budget. Floors, slabs over the head, walls and the
  map's lid stop him. No fall damage on either side (`landFall`,
  `trackFall`). The state packet carries `fly` so others see his jet flame.
- **V laser** (held: keydown starts, keyup in input.js stops): the server
  runs `tickLasers` every tick from his eye along his yaw/pitch, against
  rayBoxes, robots and bodies (`hitZone`, no rewind), 300/s in whole points
  (`laserAcc`), heat 4s then a 6s overheat (`overheatUntil`). Everyone gets
  `lasers` [{id, o, e}] while any fires. The client mirrors the heat for the
  bar and draws its own beam from the shoulder emitter (`makeEmitterMesh`,
  a camera child); on the range it damages the targets itself.
- **G teleport**, aim and press: `teleAimPoint` puts the feet on a floor or
  roof, in front of a wall, under a ceiling or in the air at 200m, nudged up
  then back until a body fits (`teleClearLocal`); the server re-checks with
  `teleClear`, moves him, bumps `p.tp`, and sends `telefx` (both ends) with
  `fly` set when he lands in the air. 2 charges, 8s.
- **X pulse**: 40 to every player within 200m (3D), `pulsed` to each (the
  DETECTED warning and a ping), `pulse {ids}` to him: they are outlined in
  amber through walls (`txfMark`, separate from `mark`) for 8s with distance
  tags (`#txfTags`). 25s.
- Timers come from the server's `txf` event (heat, hot, teleQ, pulse).
- **Look**: `OP_LOOKS.txf` in drawn.js: black suit, hazard-yellow plates, a
  closed helmet with an amber T-visor, a danger sign on the brow and chest,
  a jet pack (`userData.thrust`, lit while flying) and a shoulder emitter.
  Icons `cd-laser/tele/pulse.png` (drawn by script, line art like the rest).
- **His own weapons** (Jack, 2026-11-28): **no bought guns and no blade.**
  `inventory()` is `[MINIGUN, TXFMSL]` for TxF, `canEquip` refuses
  everything else (and refuses those two to anyone else), the shop (Tab) is
  shut to him, and the server refuses his `buy`, `fire` and `melee`. Both
  slots carry `txf:true` and are fired by `txfWeaponShot` (input.js hands
  over before any other weapon code).
  - **1 Minigun** (`TXF.mg`): spins up 0.4s, then 20 a round at 20/s
    (rate kept by the server), cone 0.05 hip / 0.012 aimed through
    `currentCone`; no magazine: 6s of firing overheats it for 3s (both
    sides). Server event `mg`, hit test like a gunshot (rewind, `hitZone`,
    robots). Others' tracers come as `shot` with `w: 'mg'`. Drawn: six
    barrels on a rotor that turns with the spin, motor, ammo can, chute,
    carry handle, two grips.
  - **2 Missile** (`TXF.missile`, Jack's reference picture): a drum
    launcher (three-chamber drum that turns a third per shot, a loaded
    round's base showing in each full chamber; ribbed barrel, flared muzzle,
    reflex sight; steel with orange and dark-blue trim) firing a swirling
    FIREBALL with a flame trail, lightning arcs at the muzzle. 3 charges,
    20s each. Flies straight at 45 m/s for up to 6s on the server
    (`room.txfMissiles`, snapshot arrow flag bit3, `tickTxfMissiles`); the
    first wall, body or the floor sets it off: `blastAt` with radius 100,
    full 6, 200 (was radius 100; Jack cut it to 75%, so 75) - walls between block it, the thrower is spared. `txfboom`
    draws the fireball and the 75m shock ring for everyone.
  - **3 INFERNO** (`TXF.inferno`, Jack's "HP210" picture, named INFERNO by
    him): a fire shotgun. One cone of fire a shot (0.22 rad each side): 120
    inside 7m, falling to nothing at 20m (was 4/12), walls block it, and the target
    burns 8/s for 4s through the ordinary burn tick. 0.2s between shots, 300 RPM semi-auto (Jack), 20
    then a 2.5s reload (R, or empty); server event `inferno` keeps rate, mag
    and reload; everyone sees `infernofx`. Drawn: boxy worn-steel receiver,
    slotted sides, rail with raised orange-tipped sights, the round drum with
    its name plate on the left (the side you see), the tube under the
    barrel, a wide mouth, a sling strap. Aims with the red dot (`dotOnly`).
  - **F ARC BLADES** (`TXF.arc`, Jack's picture, his name): twin energy
    blades on one hilt - wrapped grip, hazard-striped pommel and knuckle
    guard, a housing with a glowing danger sign and pipes, two curved
    additive blades with lightning lines redrawn every 70ms. Held in the
    right glove only. Left-click slashes for 50 within 3.5m (the sword's arc
    0.55 and pace 360ms; walls block; server `arcslash`); right-click is the
    lightning burst: 80 to everyone within 4m, walls block, 8s (`arcburst`,
    `arcburstfx`). F picks them for TxF; inventory is [MINIGUN, TXFMSL,
    INFERNO, ARCBLADES]. The weapons page lists all four for TxF.
  - **Models rebuilt for detail** (2026-11-28, Jack: "improve on the model
    design and details"). INFERNO (~200 meshes): chamfered gunmetal
    receiver with worn edges, panel lines, vents and screws; rail with
    front-sight ears and an aperture rear; the HP210 disc (segmented bezel,
    face plate, name plate, warnings, latch); the fuel canister with bands,
    a checkered button and bolt; the labelled igniter block and an angled
    fore grip; a thumbhole skeleton stock (ExtrudeGeometry with holes),
    yellow trigger, sling strap and buckle, ribbed butt; a hot glow in the
    mouth. ARC BLADES (~65 meshes): cord-wrapped grip with hazard tape
    (`M_TXFHAZ`, a canvas stripe texture), screwed pommel, hazard-striped
    knuckle guard, riveted head with a glowing danger sign, coil drums and
    hoses, forked blade clamps; blades with a hooked tang, a halo, a
    white-hot core and a bright edge line. Same hands, poses and APIs as
    before (`userData.blades/bolts`, grip/fore/vm unchanged).
  - **ARC BLADES laid out on the picture** (2026-11-29, Jack: "the sword
    should look like this"): the two blades now sit SIDE BY SIDE across a
    wider head with a gap, both broadside and leaning the same way; each
    has a short neck, a big hooked tang with its spur pointing back and
    down, a notch, then a long curve to the point. The head carries a pod
    on each top corner, copper pipes down its sides, a clamp outside each
    blade and glowing sockets; the knuckle guard is on the blade side (an
    angled bracket out of a big square hazard pommel, then a striped bar up
    to the head); the grip is wrapped in leather on the slant. The
    lightning (`arcBoltsFrame`) follows each blade's curving middle.
  - **ARC BLADES checked in the game** (2026-11-29, Jack's screenshot showed
    thin white slivers with a needle at the base, a grip of rings and loose
    copper hoops). Blades now: a broader outline with a chunky angular
    beard; the face is a canvas texture (`arcBladeTex`: molten orange,
    hotter in the middle, frozen lightning cracks) mapped by the shape's own
    x,y uv, one soft centred halo, a thin hot edge; set 0.106 apart so they
    no longer overlap. Grip: a leather-wrap texture (`arcWrapTex`) with shallow
    lapped edges. Copper hoses are TubeGeometry runs hugging the head down
    to the grip and the guard, with fittings. Head in dark worn steel
    (`arciron2`), wider to hold the spaced blades; the guard bar's hazard
    stripes come from its own repeated copy of the texture so they slant.
    Then STRAIGHT (Jack: "the blade need to be straight"): no lean, both
    edges straight lines to a point on the blade's centre line; the
    lightning runs up that centre.
    And MIRRORED ("the two blades face different directions"): the second
    blade has scale.x -1, so the hooks point outward and the cutting edges
    face each other; set at -0.054 / +0.064.
    Longer (Jack): 0.78 and 0.82m (were 0.56 / 0.60); the blade texture's
    v scale follows (1 / 0.84). The slash's reach (`TXF.arc.reach`, robots.js,
    read by server and range alike) went with them: 3.5m -> 5m (Jack).
  - **ARC BLADES combo order 3-1-2** (2026-12-02, Jack: "rearrange it into
    312"): left-click now runs Overhead Finisher -> Cross Cut -> Pivot Sweep.
    Each `TXF.arc.combo` entry carries `k`, its own swing key (1 cross, 2
    sweep, 3 overhead), and the cut, trail, thud, head hit and HUD name all
    follow `k`; the list order alone is the chain order.
    Same day, Jack: "remove the light for the swing": the molten light
    trail across the view (`arcTrail`) is no longer drawn on any swing.
  - **ARC BLADES three-hit combo** (2026-11-29, Jack's storyboard "Cross Cut
    / Pivot Sweep / Overhead Finisher"; right-click is the shockwave).
    `TXF.arc.combo` (robots.js, shared; damage since raised, see below): 01 Cross Cut 40, arc 0.55, 300ms,
    a 0.12s lunge at dash speed (~2.4m, since removed); 02 Pivot Sweep 55, arc 0.15 (wide),
    380ms, CLEAVES everyone in the arc; 03 Overhead Finisher 90, arc 0.80,
    reach 5.5, 560ms, single target, no blast. `windowMs` 1200 resets the
    chain. The SERVER walks the combo on its own clock (p.arcStep/arcAt;
    each swing waits 75% of the last one's ms) and sends `s` in arcslashfx;
    the client only decides what is drawn and what the range takes. Poses:
    `ARC_KEYS` [p, tilt x, roll z, hand x, hand y] per swing, `arcPose`
    blends them; trails: `arcTrail` puts an orange arc with a hot core on
    the camera along the swing's path, fading in 0.24s. HUD: NEXT n/3 and
    the swing's name, "RIGHT-CLICK: SHOCKWAVE" (`arc.*`, EN + zh). The
    shockwave now also throws everyone it hits `knock` 3m straight back,
    stopping 0.5m short of walls (server bumps `tp`; the range moves its
    targets). Blades are equal (0.80m). Checked on the range: 40 / 55 / 90,
    then back to 01; a pause resets; the poses and the trail seen in game.
    Not yet checked in a live match (needs the TxF code).
  - **How the blades are held** (2026-11-29, Jack's notes). Poses are
    [tilt, yaw, twist, hand x, y, z], applied as yaw, then tilt, then a twist
    about the blade's own length (`arcApplyPose`, quaternions) so the faces
    turn to the eye instead of showing an edge. Idle: low right, forward and
    down, blades along the forward line (`ARC_REST`). 01 flat across the body
    right to left at chest height; 02 low left up to high right; 03 straight
    up at 12 o'clock then down to 6; right-click: a thrust straight ahead
    (`ARC_KEYS[4]`, played by `txf.arcAnim`, which is separate from the
    combo count). Trail 01 is now a flat sweep at chest height. Every pose
    was tuned by looking in game. Damage raised so any two swings kill 100
    HP: 55 / 65 / 100; the first swing no longer steps you forward.
  - **Held and cut like the sword** (2026-11-29, Jack: "just refer to how
    the other blade was made"; replaces the hand-made poses above). The
    blade rig is now one per slot (`BLADE_RIGS`, `bladeRig()` is the one in
    your hand); `holdInGlove` mounts the ARC BLADES exactly as the sword
    (same glove, rest pose, vm), the model turned into the sword's frame
    (blades along -Z, edges along Y, flats facing X, origin at the head).
    The combo drives the sword's cuts through `swingT`/`swingCut`: 01 the
    horizontal mirrored to run right to left (`ARC_CROSS`), 02 the rising
    cut, 03 the overhead finisher, right-click the stab (both hands on it).
    `bladeSwingFrame` takes a cut as its own key array too. loop.js treats
    `kind === 'arc'` as a blade out. Damage unchanged (55/65/100).
  - **Resting hold from Jack's picture** (2026-11-29; after a forward-flat
    try he rejected): the classic first-person sword hold - fist on the hilt
    at the lower right, the blades upright leaning a little in toward the
    middle, the FLATS facing you, edges left and right. `arcRestPose()` sets
    it as the rig's base (blade direction (-0.30, 1, -0.22), edge axis -X), so
    every cut starts from and returns to it. Screen place is the sword's vm.
    Seen in game.
    Then turned 45 degrees on the blade's length so the flat faces half
    left (Jack chose "turn the blade left", 45): flat normal (-0.68, 0, 0.73).
    Then Jack's second picture: straight up (no lean), turned the full 90 degrees
    so it is EDGE-ON to you, the fist at the bottom just left of the middle
    (vm x -0.035, y -0.15) - the crosshair stays clear. Edge-on, the twin blades
    line up one behind the other and read as one thin glowing line.
    FINAL (Jack picked the first edge-on screenshot, "just leaning a bit
    forward"): blade direction (0, 1, -0.30), edge-on, in the right third
    (vm x 0.14, the sword's y).
    The HAND keeps only the swing toward that direction, not the blades'
    90-degree roll (`R.wristBase`, used by bladeSwingFrame): rolled with them,
    the right glove read as a left hand (Jack). Seen in game: a right hand.
    Reach a metre longer (Jack, "a bit"): 6 / 6 / 6.5m (base 6); tested on the
    range: hits at 5.7 and 6.3m, misses at 7m.
    Then "make it 7": every swing 7m.
    Then leaning further forward (blade direction (0, 1, -0.55)) and longer
    blades, 0.80 -> 0.95m (texture v scale 1 / 1.0). Seen in game.
    Wider slashes (Jack): hit arcs (cosine of the half-width) 01 0.55 -> 0.30
    (~73 degrees each side), 02 0.15 -> -0.05 (just past 90 each side), 03 0.80 -> 0.60
    (~53); the light trails sweep wider and thicker to match.
  - **The right-click stab lunges you forward** (2026-12-09, Jack: "allow me
    to stab forward", picked the dash-speed lunge): `TXF.arc.stabLunge` 0.12s
    at `DASH.speed` 20 = ~2.4m along your facing, set in `arcBurst` after the
    cooldown check (no lunge while flying). The hit test still runs from where
    you pressed it. Not tested in the browser.
  - **The drum launcher rebuilt too** (2026-11-28, from Jack's HAZARD
    BLASTER picture, ~160 meshes): a hazard-striped yellow drum with blue
    bands, steel end rings and flutes (three chambers, top one on the bore,
    the loaded rounds' brass at the back still `userData.noses`, the drum
    still `userData.drum` turning a third a shot); a front yoke and rear hub
    with a spine tube over the drum; a squared shroud with ribbed top and
    side rails, orange-lit slits, a warning sticker and a copper sling ring;
    a flared yellow muzzle; a copper-wound fore grip on a blue foot; the
    receiver, a grip with blue panels and an orange safety; a box stock with
    a yellow skeleton, light strips and a ribbed butt. Still no sight (Jack
    took it off). Same hands, pose and muzzle (-0.55).
  - Measured (`scratchpad/txfmelee.js`): INFERNO six shots then the reload;
    slash 100 -> 50; burst kills, credited to TxF, 8s cooldown. Range:
    INFERNO 100 -> 12 at 6.1m and burning; slash 50; burst 80; a second
    burst refused.
  - Measured (`scratchpad/txfarms.js`): buy and rifle refused, two minigun
    rounds 100 -> 60, two at once land one, a missile at the victim's feet
    kills from 100 and TxF stays 500. Range: spin-up then a kill; missile in
    the open kills targets at 0.7m and 13m, spares one 31m off behind cover.
- **Fixed on the way:** decoded players never carried `agent`, so every
  remote player was drawn in the plain outfit; `agent` is copied from meta now.
- Measured (`TXF_CODE=<the code> URL=http://localhost:8210 node mp/scratchpad/txfmp.js`): second
  TxF refused `taken`, wrong code refused `code`, a TxF whose callsign is the
  code is named TxF, 500 on the wire, 300m teleport refused and 170m landed,
  a teleport into the air sets flying, pulse 100 -> 60 with the id sent back
  and a second at once refused, laser overheats after 4s and is refused
  while hot, then kills a victim at 14m in about 0.35s credited
  "TxF -> VICTIM". Range: flight rises ~7 m/s and holds its height, laser
  300/s on a target, teleports to the floor and into the air, the third
  refused, pulse 40 to all eight targets and marks them. No console errors.

## Camehra, the second hidden agent (2026-12-04)

Jack: a hidden agent called **Camehra** (spelt exactly so), unlocked like
TxF by typing his name, "just a person", whose ability is a camera bot for
filming the game: high quality, no lag, as fast as Salvo's missile. Client
side is `camehra.js` (after dm.js, before hud.js); icon `cd-cambot.png`
(drawn by script, line art like the rest).

- **Unlock:** `camNameOk(s)` - "camehra" with spaces and case ignored. Not
  hashed like TxF's code: the agent is shown by that name, so it is no
  secret. `callsignName()` sends "Camehra". `AGENTS.camehra` is `hidden`,
  `v: null, g: null, x: 'cambot'` (no V or G: those tiles are hidden by
  `configureTiles`, and input.js ignores the keys). Bought guns as anyone.
  The server only knows him as an agent id (`AGENT_IDS`); no per-room limit.
- **Hidden agents take the menu over (TxF too).** `hiddenAgent()`
  (weapons.js) is 'txf', 'camehra' or null from the CALLSIGN box. While one
  is typed, `agentIds()` returns ONLY that agent, and `hiddenTakeover`
  (txf.js, the box's input listener) picks it for you (not saved to
  `cx.agent`), dresses the podium, and sets body class `hid-txf` /
  `hid-camehra`. **Switching back = clearing or changing the box**: you get
  your previous agent (`txf.prevAgent`) and the normal menu.
- **The look** (style.css, end): the palette tokens `--ac/-soft/2/-deep`
  and the new **`--ac-rgb`** (every `rgba(255,45,74,a)` in the sheet is now
  `rgba(var(--ac-rgb),a)`) are re-set on `#home, #lobby, .mpage` only, so
  the in-match HUD keeps its colours. TxF: amber, hazard bands top and
  bottom, a big danger sign, "TxF · CLEARANCE GRANTED". Camehra: film
  silver with a red REC light, viewfinder corner brackets, film
  perforations down both edges, "REC · CAMEHRA". Filled buttons follow.
  The decorations are `.hid-deco` divs in `#home` (index.html). **Not
  themed:** the 3D menu set itself (its red comes from its own textures and
  lights in world.js).
- **The model** (`OP_LOOKS.camehra`, drawn.js; no picture from Jack yet,
  built from his brief): `civ` drops the plate carrier, pouches, holster,
  cargo pockets and knee pads. Navy bomber jacket open over a grey tee
  (zip, collar, ribbed hem, chest pocket), jeans (seams, back pockets),
  trainers (white soles, toe caps, laces, stripe), bare hands with ribbed
  cuffs and a watch, a cap worn backwards, headphones round the neck, a
  camera on a neck strap on his chest (lens, focus ring, grip, REC dot), a
  camera bag with a tripod and the camera bot (four rotors, gimbal camera)
  clipped on top. Colours are dark on purpose: the menu's spotlight lifts
  them a lot.
- **X, the camera bot** (the range only; in a match X toasts
  `cam.rangeonly` - a camera through walls would be a scouting tool, Jack's
  choice). The body stands still (loop.js, like Salvo flying his missile);
  the view flies from your eyes. **Speed is read from `SALVO.missile`**:
  22 m/s, Shift to 55 (speed x boost), and the velocity VECTOR changes at
  `boostAcc` 40 m/s2 (0.55s to cruise, 0.83s cruise to boost, 1.38s from
  boost to a stop; checked by stepping `camStep`). Mouse looks (eased at
  rate 14; slower when zoomed), WASD along the view, Space up, C down, the
  wheel zooms 30-100 degrees (eased), a slight bank into sideways moves.
  Through walls; y 0.3..400, x/z within 1000.
  **T toggles SNAP STOP** (2026-12-05, Jack: "sudden stop"): no easing -
  the velocity is set to the wanted one each frame, so it goes at full
  speed the moment a key is down and stops dead when it is let go.
  Remembered in `cx.camsnap`; the hint shows its state. Hooks: input.js (mousemove,
  mousedown, wheel, Space/C), loop.js (`camBotCamera(dt)` before the
  missile camera, `camBotFov()`, body frozen, no frame cap while it flies).
- **Recording mode:** body class `cambot` hides every child of `<body>` but
  the canvas, `#camHint`, pause and settings; the gun is hidden; a key hint
  shows for 4s then fades. Quality: render scale up to the screen's own
  (at least 1.5x, max 2), 2048 shadows if shadows are on (turning shadows
  ON would recompile every material, so off stays off), bloom on; none of
  it saved. If the frame time averages over 1/50s for half a second the
  scale steps down 0.25, never below your own. X again (or death, a match,
  leaving play) ends it and `applySettings()` puts your settings back.
  Recording itself is Jack's own tool (Game Bar / OBS): no in-game recorder.
- **Checked in the preview:** unlock, list of one, takeover look for both
  (TxF by stubbing `txfUnlocked`, the code is not written anywhere), back
  to Aseed on clearing; tiles; HUD all hidden; render scale 2 while flying
  and 1 after, saved settings untouched; the range-only refusal in a match;
  a socket probe sees `agent: 'camehra', name: 'Camehra'`. Frame rate was
  NOT measured (the pane was hidden and throttled to ~20fps).

### Camehra's full kit (2026-12-05)

Jack: "his passive should be able to fly, his g allow me to place a camera,
and the quality of the camera is just like the drone, and his v ability just
allow him to zoom him and hold to teleport there"; then "camera should be
able to place at a 10m distance, and you need to have your crosshair aimed
at it to press g to view again, than the marker for v needs to be small but
clear". **The whole kit is RANGE ONLY**: in a match he is a plain agent with
guns (each key toasts `cam.rangeonly`). Kit: P flight, V zoom/teleport,
G cameras, X camera bot.

- **P, flight**: TxF's flight. `canFly()` (txf.js) is TxF, or Camehra off a
  match; `txfSpace`, `txfFlying` and the server's `fly` echo read it. No
  fall damage on the range (`landFall`, loop.js).
- **G, cameras** (`CAMP`, camehra.js): G sticks a camera on the wall, floor
  or ceiling under the crosshair, up to 10m (raycast `wallMeshes` + the
  floor plane; nothing in range toasts `camp.far`). Max 3, a fourth
  replaces the oldest. To look through one, put the crosshair ON it
  (`camAimed`: within 0.35m of the aim ray, plus a little with distance,
  nothing in between) and press G; G again comes back. The view is the
  drone's (`camBotStart(fixed)`: same render quality, look and wheel zoom,
  no movement); the camera's head turns with it. A wall camera faces out
  of the wall (`atan2(-n.x, -n.z)`; an extra +PI pointed it at the wall).
  Model `makeCamMesh`: action camera on a ball mount, blinking REC light.
- **V, zoom and teleport** (`CAMV`): hold V, the view eases to 3x
  (`camVZoom()` divides the FOV in loop.js and the sensitivity in
  input.js); hold 1s and you teleport to TxF's landing for that aim
  (`teleAimPoint`, `teleportMe`, `onTeleFx`); 8s cooldown (none with
  `noCooldown`). Let go early and nothing happens. **The marker** is a
  white ring with a black edge and a red dot, a red ring filling with the
  hold, grey when the aim cannot land. It sits where the crosshair meets
  the world (wall, floor or full range) and is sized in PIXELS (`markPx`
  11 = ring radius on screen) from its distance and the live FOV, so it is
  the same small size at 1m or 40m and through the zoom.
- `camehraReset()` (called from `txfReset`) ends any view, the V hold,
  clears the cameras and lands him. HUD tiles: G shows cameras left or
  "CAM n" while viewing, V "3x" while held then its cooldown, X "REC".
- **Checked in the preview:** flight up and down; a camera on the floor at
  3.9m, viewed by aiming at it and back; nothing within 10m refused; wall
  camera faces out; V zoom 3.0, teleport after 1s, cooldown, zoom back to
  1; the marker at 14m reads as a small ring and dot. No console errors.
- **Changed the same day** (Jack: "switch with qe when i enter it", "the
  camera should also be able to be destroyed", "the zoom is tap once, the
  teleport is hold, they are not the same"):
  - **Q / E** while looking through a camera go to the previous / next one
    (`camSwitch`); the hint shows "CAMERA n/m".
  - **Cameras break when shot.** Firing is untouched: camehra.js wraps
    `addTracer` (effects.js), which every shot already calls with its own
    line stopped at the first wall, and breaks a camera that line passes
    within `CAMP.hitR` (0.11m) of: a flash, nine pieces that fall and
    bounce, the hit marker. Viewing it drops you back to your body.
  - **V: tap toggles the 3x zoom, hold teleports.** Under `CAMV.tapMs`
    (220ms) the release is a tap; past it the marker comes up and the 1s
    fill starts from then, with no zoom. Let go early and nothing happens.
    The tile reads "3x" while zoomed, "TP" while holding. The zoom drops on
    death, a match, or a camera view.
  - Checked in the preview: E/Q cycle, a shot through a camera breaks it and
    one into the sky does not, tap on/off (k 2.92 / 1.00), hold shows the
    marker with k 1.00, early release changes nothing, a full hold moved
    5.5m with the 8s cooldown. No console errors.

## The S12K (2026-11-28)

Jack: a semi-automatic shotgun, "base fire rate around 300 RPM", from his
"Dragon's Breath S12K" render. The real gun is the Saiga-12K: a 12-gauge on
an AK action (gas-operated, rotating bolt), 430mm barrel, about 3.5kg, fed
from box magazines or a 12-30 round drum.

- **Slot 5, a MAIN.** Guns are now slots `0..GUN_N-1` (`GUN_N` = 6 in
  weapons.js); every ability, the blade and TxF's kit sit after them, found by
  `findIndex` as before. The places that assumed five guns now read `GUN_N`:
  the glove swap and the held-item arms in drawn.js, the weapons page's
  bars and stats. Server: `GUNS[5]`, `PRICES[5]` = 250, `MAIN_SLOTS` gains 5.
  The practice inventory is 0-5 plus the blade.
- **Numbers:** `SEMI`, `fireRate` 200 (300 RPM), 8 pellets of **9** (72 a
  shot; the pump is 8 x 12 every 900ms), spread 0.10 / ADS 0.07 (the pump's
  0.09 / 0.06), range 45, a **20-round drum**, 60 reserve, 3.0s reload,
  recoil 0.034, red dot. One trigger pull costs one round, like the pump.
- **Model** (`drawS12K`, drawn.js, ~250 meshes): stamped black receiver with
  rivets, the AK safety lever and charging handle on the right, a rail on
  the dust cover carrying a **holographic sight** (aimed through its window:
  `aimTop` 0.087 is the window centre), folding adapter, buffer tube and a
  collapsible stock with cheek riser, a long rail handguard with M-LOK slots,
  a side rail and a **vertical grip** (the left hand's `fore`), a
  laser/light module with a lit red emitter, barrel and gas cylinder past the
  handguard, an AK front sight on the gas block, a slotted brake, and the
  **drum** (rust-red geared face plates, a feed tower) as the reload's `mag`.
  Markings: `S12K 12 GA 12x76`, `DRAGON'S BREATH`.
- **Rebuilt the same day** from Jack's screenshots of the first build (too
  long, a slab stock, the drum too far back, a solid box for a sight, a grip
  of rings, stripes on the drum face): laid out to the render's proportions
  over 0.92m (stock 20%, receiver 28%, handguard 24%, barrel and brake the
  rest; drum under the middle, 15% of the length). Skeleton stock with a
  hole, a short tube, an AK grip with stippled panels; dust cover with its
  seam and a rear sight; handguard with two rows of oval slots
  (`s12Slot`) and full-length side rails; fluted vertical grip; an open-sided
  holo hood you can see through; AK front sight and a windowed brake; the
  drum face uses the scuffed finish (kind 0), not turned steel (kind 1,
  which drew rings like wood grain), with a raised cog, annulus and hub.
  Hands moved with it (grip z 0.185, fore -0.155), so `vm` z is -0.40 and
  adsZ 0.12 to keep the hold and the sight distance.
- **Sight and drum, 2026-11-29** (Jack: the sight was "just a square"; the
  drum needs a tilt). The holographic sight now follows the EOTech EXPS3
  (97 x 58 x 73mm, a 30 x 23mm window): a QD mount with its lever, a lower
  body with the transverse battery cap at the front and a raised rear with
  two buttons (left) and windage/elevation screws (right), and the hood as
  an arched tunnel (an ExtrudeGeometry of a round-shouldered outline with a
  rounded landscape window cut through it), a rear frame ring, a front lip,
  a copper-coated front pane, a clear rear pane, and the 68 MOA ring with a
  centre dot in the window. `aimTop` is still the window's centre (0.0885).
  The rear of the body was first raised to 84mm and, being nearest the
  eye, covered the window's lower half when aimed (Jack's screenshot); it is
  now 72mm, below the 77mm window bottom, and the buttons and screws sit
  lower on its sides.
  The drum leans forward 0.20 rad like the render's: `mag` pivots at the
  bottom of the well, `drumIn` keeps the parts' coordinates, `magAt` moved
  to the tilted centre. Then (Jack: "the ammo part mainly", pointing at the
  render) the drum is also TURNED 0.50 rad about the vertical so its face
  angles toward the muzzle, the lean cut to 0.10, and it is 13% fatter.
- **Checked in the game, 2026-11-29** (Jack: "look in the game before saying
  you're done"). The drum's turn about the vertical was wrong (seen from the
  front it stuck out sideways): the axis is square again, lean 0.12, 10%
  fatter. The cog now reads: bright rust cog and eight broad teeth on a dark
  rust face. Stock is a solid body with a slim window (it read as a bracket),
  ribs only on the butt's back face; the AK front sight is lower and tapered;
  grip panels match the grip. Aimed: the hood walls are thin and the window
  as big as they allow (like the PAC-9's), the sight comes nearer the eye
  (adsZ 0.19), and the sight's back face, which fills the view under the
  window from 8cm, carries a grey panel with -/+ buttons (it must sit
  outside the body's 4mm bevel, zc+0.0515, or it is buried). The rail is a
  lighter grey with white ticks, and the receiver's rear sight folded low.
- **Sound:** `GUN.S12K` in hud.js, the pump's boom made sharper and shorter.
- Page: `wp.s12k.d` (EN + 简体中文), key 6 on the weapons page.
- Not done: the "Dragon's Breath" name is markings only; its shells do not
  set fire. Checked: syntax, and the model builds headless (247 meshes). Not
  yet seen in the browser.

## Carry motion: walk bob, look sway, landing dip (2026-11-30)

The viewmodel never moved with the body (a comment promised a "faster bob"
that was never written). `loop.js` CARRY MOTION adds three cosmetic parts,
sized by `VM_CARRY` (weapons.js) and scaled by each gun's `vm.motion`:
- **Walk bob**: the phase advances by DISTANCE (pi per footstep, the same
  strides as the step sound), so the gun dips once per footstep at any speed
  and sways side to side once per two. Fades off the ground, rolling,
  sliding, on a ladder or dead. Sprint is 1.7x. A faint breath when still.
- **Look sway**: the gun trails a turn and settles. YAW ONLY: recoil moves
  the pitch, and the gun must not react to its own kick.
- **Landing dip**: a spring knocked by fall speed at touchdown (in the
  landing branch of `movePlayer`), one small overshoot.
Aiming removes 90% of bob and sway (`adsKeep`), so a red-dot sight stays on
the dot. Shots leave the camera, so none of it moves where a bullet goes;
recoil, gunKick and firing are untouched. Simulated: a walk dips ~0.9cm
7 times in 2s (7 footsteps), sprint ~1.5cm 8 times (8.4 steps).
Not felt in play yet; tune the numbers in `VM_CARRY` only.

## The site is drawn in tiles (2026-12-01)

Jack: the game is slow. The lit arena merged each material into ONE mesh
spanning the whole site, which the frustum test can never skip, so every
frame drew ~830k triangles whichever way you faced. `litTiles` (lighting.js)
now cuts any material geometry over ~1000 triangles that spans more than a
tile into `LIT_SITE_TILE` (60m) squares by triangle centre; ring-baked drums
stay whole (their bake averages each band all the way round). Same geometry,
same picture, client only - the server never draws. Measured over 8 headings
on works: untiled 829k triangles / 355 draw calls, 60m tiles 522k / 458
(40m: 487k / 531 - more calls for little more saving). Frame time was not
measured reliably (the preview pane was hidden, its timings swing 2x).

## All fire comes straight down (2026-12-03)
Jack: fire from every ability (Aseed's fire bolt, Salvo's incendiary) falls
plumb. server.js `dropFire` finds the first top under the point
(`floorUnder`), and the pool only burns (`f.at`) once the fall is over
(`FIRE_FALL` g 20, drops under 0.4m are instant). It sends `from` with
'groundfire'; effects.js `spawnGroundFire(x, y, z, opt, from)` draws a burning
drop falling straight down and shows the pool on landing. Called without
`from` (the range), it finds the top itself with `fireFloor` over `colliders`.
A bolt that runs out of time now falls from where it is, not onto y 0.

## Lobby drag (2026-12-03)
- Jack: "make the drag more sensitive". Dragging on the menu/lobby turns the
  operator directly, `HERO_DRAG` 0.018 rad a pixel (loop.js; ~100 degrees
  for a 100px swipe), and he coasts on at your release speed, slowing to a
  stop. `dragDX` is now summed between frames (session.js) so fast moves
  are not lost.

## 德穆兰 V: spotted stays spotted (2026-12-03)
- Jack: "right after detection it should be able to last for a while and
  visible through walls and objects". Spotting still needs a clear line (no
  wall, no smoke), but the bracket then follows that person for
  `DMS.threat.holdMs` (5s) after she last saw them, through walls and smoke,
  at ~55% opacity while out of sight (`dm.spotted`, dmThreatFrame). Seen
  again, it is full strength and the 5s restart. Checked on the range: 8
  spotted, all still bracketed (dim) 1.5s after walls came back between,
  gone at 6s.

## 德穆兰 passive check (2026-12-03)
- Jack: "i dont think it works". Findings: the server sends her `danger`
  ~7 times a second in a live match and the screen edge lights from it
  (checked with two clients and an injected list). The aim test was sound,
  but the cover test was `lineClear`, a flat 2D test against every map box
  whatever its height, which hid 3% (oasis) to 17% (works) of real
  sightings. It is now `ROBOTS.robotLos` from his eye to her chest/head, the
  3D line the robots use. Run against the real maps (the server's own
  dangerTick, 300 random clear-line aims each): 300/300 lit, ADS flagged.
- On the RANGE it never lights: the targets stand still and never aim.
  Only real players trigger it.

## 绿洲镇 map fixes: layers, real houses, cover (2026-12-03)
Jack: "fix the oasis map ... think about layers of map, detail on map and
weather the buildings and all is build logically", then "Yes, all of it".
All in `scratchpad/oasis.js` (regenerate; never edit maps.js) and desert.js.
- **Real houses (REAL HOUSES, `hollowHouse`)**: half the old town and every
  souk shop is hollow now: 0.4 mud walls, a street door, windows (0.8 x 0.9,
  sill 1.2), a timber upper floor at +3.0 on two-storey houses, and LADDERS
  INSIDE through hatches (`ex/ez` = 1.4 along the wall's normal, so the step
  off lands past the hatch). Each storey: mattress, low table on a rug, chest,
  water jars, a bulb (`houselamp`, a dim bake light). Lower-town courtyard
  houses (`courtHouse2`) have a real room each side of the passage on wide
  plots. The rest stay solid but are dressed (`dressSolid`: door, shutters,
  roof-beam ends). Dressing is the `fac` prop, max 9cm proud of its wall.
  Parapet cutting for planks now uses the `PARAPETS` / `PLANKS` sets, not
  "mud boxes 0.8 high" (wall pieces can be that height).
- **Roof links**: planks across the east-west alleys and between one-storey
  roofs; a ladder up the clinic's back wall. Reach: 14m roofs 40% -> 68%,
  17m 42% -> 91%; enterable roofed town floor ~315 -> 1134 m2.
- **Cover**: a burnt truck (`wreck`), ruined field walls (`ruinwall`), palm
  clumps round dry wells (`wellhead`), pallets, drums, barriers, a car, and
  round the extract a container, barriers and a sandbag nest. Ground with no
  cover within 6m: mid-E 51% -> 21%, NE 36% -> 15%, NW 29% -> 19%.
- **Checkpoint**: T-walls are a foot box + a thin wall box (what you see
  stops you); a hollow guard hut (desk, chair, radio) and a block barracks
  (bunks, lockers, table, sandbagged roof post up a ladder, a flag); the
  `banners` prop (was undrawn) is drawn. Truck, pickup (technical), sandbags,
  rocks and stalls (with goods) have drawers now - they were plain boxes.
- **Stage 3 dressing**: 静息片 posters (`wallsign` + `LIT_SIGNS.jxp`, 20,
  placed only where `onWall` finds bare wall), painted shop boards over the
  souk and market doors, the clinic's canopy, bench and notice board, reeds
  in clumps with bulrush heads. `litSignTexture` takes a `draw` function.
- **Plain paints in the desert sun are much brighter than written** (a
  0x4d483f T-wall drew near white): kit hexes are linear in r128 and the sun
  is strong. desert.js scales the sunlit ones down at the end of the file;
  pick new outdoor paints with that in mind.
- **Maps (hud.js)**: fuses (numbered, red off / green on), the lab door and
  the vault on the corner map and the site plan, legend rows; the site plan's
  A-H / 1-8 grid is fitted to the outline (`planFrame`), not the square.
- Checked: overlaps 0; mission test all passed; walk probes ok; 20000
  spawns, none bad; no console errors. Map 2889 boxes (was 1826); the bake
  takes ~6s (was 3.8s) behind the menu. Not checked: a real match.
- Deferred to mission planning (Jack): all three lab exits come up west and
  the extract is far east over open sand. Settled below.

## 绿洲镇 extract: the drain under the qanat (2026-12-03)

Jack: "remake the tunnel to link to underground drain, jump in the hole to
the drain to extract". The east road extract (a 156-206m run in the open)
is gone; oasis.js THE DRAIN.
- The qanat's turn opens south into a storm-drain chamber (old frame x
  -60..-56, z -21..-14, walls and spoil roof like the qanat). In its floor
  is the shaft: one `water` box (MOVE_ONLY: stops a player, not a shot,
  draws nothing) 2x2m, drawn by the `drain` prop (desert.js): brick collar
  0.42m, stone cap, iron rungs, a black inside (the floor cannot be cut,
  so the hole is the collar's dark inside), the grate stood on the west
  wall. A bulb (a bake light), EXTRACT painted on the floor, a 排水井 /
  DRAIN board.
- `MISSION.win` is the shaft plus 0.75m: a body stopped at the collar is
  0.4 off it, inside the zone. Touching it with the drive = the jump = the
  round. The carry is all underground, vault -> store -> qanat -> drain,
  about 90-100m. The qanat still runs on to the well in the grove.
- Maps: a green arrow-into-square EXTRACT mark and a legend row (撤离点).
  The checkpoint keeps its cover; its EXTRACT paint is gone. Carrier
  prompts say THE DRAIN (QANAT).
- Checked: no overlaps round the chamber; walk probe reaches the collar and
  the chamber; mission test all passed, including "the old road extract
  does not win" and a win from 0.35m off the collar. Not checked in the
  browser (Jack's rule: only when asked).

## Mission mode, stage 1: the mode and teams of two (2026-12-03)

Jack: "lets build the mission for the power station", built in stages (his
pick: mode first). PLAN-power-station-mission.md. Jack's rule: DUEL has none
of the mission pieces; they are MISSION mode's.
- **A room has a mode** (`room.mode`, server.js MODES): `/rooms/new?mode=`,
  the party's mode (the leader's MODE card, now live), and `auth.mode` for
  quick play, which only fills rooms of that mode. `welcome` carries `mode`
  and `team`; `roomList` the mode.
- **Duel**: `missionReset` makes no mission, so no fuses, drive or extract
  (the 绿洲镇 vault door just stays shut). The client gates every mission
  piece, the H key, the HUD and the map marks on `missionActive()`
  (mission.js): MS.on and (the range, or `roomMode === 'mission'`).
- **Mission**: 8 a room (`TEAM.maxPlayers`, `capOf(room)`), teams of two
  (`p.team`, `teamFor`): your party's team (`auth.party` = the party code);
  else a lone solo's team, but only while that leaves two teams; else a new
  one. So two solos are two teams and the third pairs with the first.
- **Teammates cannot hurt each other** (`mates(room, a, b)`): hitscan and
  melee skip them (a shot passes through a teammate), blasts, arrows, fire,
  TxF and Silvars' robots spare them.
- **A round is a team's**: it ends when one team is left standing (or the
  mission is done) and every member of the winning team gets the win and
  the pay; a match needs two teams to start.
- Client: your teammate is always on both maps in blue (`isMate`), the
  scoreboard is grouped by team with T1/T2 tags and your mate in blue.
- Checked: `scratchpad/teamtest.js` all passed (duel has no mission, caps,
  pairing, parties, no teammate damage, team round win, quick play by
  mode); `missiontest.js` (now in a mission room) all passed. Not checked
  in the browser.
- Next stages: 2 the data run on the power station, 3 Connect/allies,
  4 the lockdown and TxF, 5 the Haavk soldiers.


## Mission mode, stage 2: the data run (2026-12-03)

Jack: "Yes, stage 2". The Power Station's mission (mission rooms and the
range only; duel has none of it).
- **Take it** at the east control room (`map.mission.start`, 100.4/6.4/0,
  press H). Only the team that took it can collect; nobody can take it
  while a team holds it.
- **Five places** (works.js MISSION, `map.mission.sites`): boiler house top
  gallery 21m (grab, press H), a new OFFICE SERVER ROOM by the lobby
  (download), the west cooling tower's top (download, a quarter of the rim
  round from the ladder), the hall office level two (grab), a switchyard
  kiosk at (-97.85, 0) (grab). Downloads are HOLD H for 30s
  (`DATA.dlMs`); letting go or walking off pauses it and the place keeps
  its progress, for any later holder. One holder a place.
- **The server room** (works.js, x 59.55..68, z 86.2..91.7): racks
  (`srack`/`srackn`, blinking LEDs), trays, a CRAC unit, a terminal desk,
  a glass panel to the lobby; two desk clusters moved out for it.
- **Wiped**: when no member of the mission team is alive the data drops
  where the last one fell (amber beam and map mark); another team presses H
  on it and takes over the mission with every piece held so far.
- **The copy**: with all five, hold H at the control room for 10s
  (`DATA.copyMs`, my choice - the plan gave no time). In stage 2 that wins
  the round for the team (`forceWinner`); stage 4 will make it release TxF.
- The server owns all of it (server.js DATA, `dataTick`, handlers `dTake`
  `dGrab` `dUse` `dStop`, the `mission` event with `t: 'data'`); the client
  (mission.js DATA_C section) draws the laptop, cases, beams and the HUD
  line; hud.js marks the control room, the places left and dropped data.
- Checked: `scratchpad/datatest.js` all passed (take, other team refused,
  grabs, paused download kept, one holder, wipe drops it, pick-up takes
  over, copy refused at 4/5, copy wins the round, reset). teamtest.js and
  missiontest.js still pass. Not checked in the browser.

## Mission mode: the run, the lockdown and TxF (stage 4, 2026-12-03)

Jack's new rules (after stage 2) plus stage 4 of the plan, built together
("All together"). PLAN-power-station-mission.md. Mission rooms only (and the
range's local data run); duel is unchanged.
- **Teams** (server.js TEAM, `teamFor`): 3 teams at most, each 1 or 2, so 6
  a room; a party joins its mate's team, a solo gets a new team while there
  are fewer than 3, else a lone solo's spare seat, else the room is full.
  It starts with ONE player; nobody waits for an opponent.
- **The run** (server.js THE RUN, `runFlow` replaces the duel's round flow
  in mission rooms): buy window (30s) -> one 15-minute run (`RUN.ms`) ->
  results (`RUN.endMs` 15s) -> again. Team spawns from
  `map.mission.spawns`: MAIN GATE (east), SERVICE GATE (south), BEHIND THE
  EAST COOLING TOWER. The goal is to GET OUT; getting out takes you off the
  field (`p.out`, alive false) and you spectate.
- **Two ways out on the Power Station**: the CITY GATE (`mission.gate`, the
  east main gate) only for the team holding TxF's keycard; the EXIT TUNNEL
  behind the WEST cooling tower (`mission.tunnel`, works.js THE EXIT
  TUNNEL, x -77.6..-70.4, z -119..-107), no keycard, ONE team: the first to
  step in claims it, and when that team has nobody left inside its gate
  drops (`shutRect`, a wall to bodies and shots). The tunnel is behind the
  WEST tower and the spawn behind the EAST one on purpose, so the team that
  spawns there does not get a free way out. Walking into a way out you
  cannot use tells you why (`nag`).
- **Score** (`SCORE`): tunnel 100, gate 200, (绿洲镇 drain 300), keycard
  100, each piece of data 40, (drive 200). **The WIN is the keycard and all
  five data out of the city gate** (or the drive down the drain on 绿洲镇).
  Results sort by score, then the win, then data. A team wiped while some
  are out takes the data with it (`m.gone`).
- **At 15:00 TxF wakes** and kills everyone still inside (on 绿洲镇, with
  no TxF, time just runs out).
- **The lockdown** (server.js THE LOCKDOWN): the copy no longer wins; it
  releases TxF. The four blast shutters (`mission.doors`) slam, crushing
  anyone in a doorway; they and steel covers over the rooflight glass go
  into `rects`/`rayBoxes`. When he is beaten the shutters grind up over 4s
  (`BOSS.openMs`).
- **TxF, the boss** (server.js TxF THE BOSS): a pseudo-player in `players`
  (`boss: true`, team 'boss', `room.boss`), so every existing gun, blade,
  bolt, blast and fire hits him and **no gunfire code changed**. Left out of
  seats, teams, spawns, resupply, potions and the scoreboard. HP 400 + 100
  a player inside when it locks (500 for one, cap 1000). Rises out of the
  centre generator (its top opens), flies. Weapons by HP: arc blades to
  2/3, minigun to 1/3, then the missile launcher with 3+ inside (3s charge:
  a glow, an alarm, "MISSILE INCOMING"; cover blocks the 75m blast), else
  the inferno. The pulse every 25s, a teleport to whoever he has lost.
  **His damage is turned down from the playable TxF** (arc x0.6, inferno
  x0.5, minigun 9 a round in 2.6s bursts) and **he has no laser** (300/s
  would kill anyone in a third of a second). Beaten, he drops the KEYCARD
  on a reachable floor spot (`bossFloorSpot`); any team takes it with H
  (`dGrab {i: -3}`); it drops where the last of a wiped team fell.
- **Client** (mission.js THE RUN, THE LOCKDOWN AND TxF): the shutters (now
  drawn here, not in lighting.js `blastdoors`, which keeps the rails and
  headbox), the generator's top in two hinged halves (lighting.js `reactor`
  lost its cap), the rooflight covers, the tunnel gate, red turning
  beacons, the siren (`Sfx.siren/slam/alarm`), a red edge inside the hall,
  the keycard with a beam, the gate/tunnel zones (green, amber gate without
  the keycard, red tunnel once not yours), TxF's weapon in hand on his body
  (clones of the viewmodel guns; `rifle` hidden), his HP bar and the
  missile warning, the run timer in the banner, EXTRACTED on the eliminated
  card, the results table. The shutters, the generator's top and the
  tunnel gate are the map's own (`MS.keep`): shown in every mode, they only
  move in mission mode. hud.js marks the gate, the tunnel and the keycard
  on the site plan.
- Checked: `scratchpad/runtest.js` (new) all passed: solo start, teams
  t1,t2,t3,t1,t2,t3 and the 7th refused, team spawns, the gate shut without
  the keycard, the data run, the lock (4 shutters, 15 covers), the crush,
  the boss at 600 for two inside, his weapons by HP and the missile charge,
  boss down -> keycard -> shutters up, out by the gate (300) and the tunnel
  (300), the tunnel gate drops, results, the next run, time-up kills.
  teamtest, missiontest and datatest updated to the new rules and pass.
  **Not checked in the browser** (the client side was syntax-checked only).
- **Played in the browser (2026-12-03, Jack asked)** with
  `scratchpad/browserdrive.js` (the real server on 8296 with its insides
  reachable: write JS to `drive.tmp`, rename it to `drive.cmd`, read
  `drive.out`; launch config `mission-drive`). Checked: spawn, timer, the
  gate refusing without the keycard, the copy -> lockdown (shutters down,
  red edge, beacons, generator top open, hall dark), TxF rising with his
  blades then the minigun, his bar, the missile warning, beating him ->
  keycard -> shutters up, out by the gate (500, WIN) and by the tunnel
  (100, its gate drops), results, the next run. Fixed on the way:
  - **No mission pieces on the Power Station at all**: world.js builds the
    first arena at load, before mission.js exists, so `missionBuild` never
    ran for it (this hid the stage 2 data run too). mission.js now builds
    for the standing arena at its end.
  - Spawns faced wherever you last looked (into the gate wall): a team
    spawn now turns you its way (`missionSpawnFace`).
  - The server covered the roof's handrails as "rooflights" (15 not 9):
    covers now come from the `glass` boxes, as on the client.
  - TxF stuck behind the control room's glass (he sees through it, so he
    never "lost" you): 2.5s of getting nowhere now teleports him to a spot
    with a clear body path (`bossWalk`, `BOSS.tele.stuckMs`).
  - His guns pointed out to his side (the body's rifle pose): held at the
    right hip now, x1.3. HUD: his bar under the timer, results under the
    middle of the screen, "DATA COPIED · GET OUT WITH IT", the keycard
    toast says YOU for your team, the mode card "3 teams of 1-2 · get out".
  - Not checked by eye: the missile with 3+ inside (server-tested only).
    A hidden Browser pane throttles the game loop: walking stalls there.

## Mission mode, stages 3 and 5: CONNECT and the Haavk soldiers (2026-12-03)

Jack: "continue on the next two stage". PLAN-power-station-mission.md.

**Stage 3, CONNECT (allies).** server.js `socket.on('ally')`, mission.js
CONNECT section.
- Open the site plan (M) within 8m (`ALLY.range`) of a player of another
  team and press H (or click the line under the plan). That team is asked
  (`run` with `ask`); when one of them does the same within 20s
  (`ALLY.askMs`) the two teams are allied for the run (`room.run.allies`,
  sent in `run`, reset with the run).
- Allies count as `mates`: no damage either way (shots pass through
  them), and each is on the other's map (`isMate`, hud.js).
- The keycard's city gate opens for the keycard team's allies too.
- A shared win: at the end, an allied team that got out (any way) beside a
  team that WON gets the win as well and `SCORE.ally` (150). The results
  say ALLY WIN. Collecting data stays the mission team's alone.

**Stage 5, the Haavk soldiers.** server.js THE HAAVK SOLDIERS; drawn.js
`haavk_r/g/m` looks. Jack asked for these himself, as a NEW kind. The
practice range's bots are untouched and so is gunfire: the soldiers' shots
are ray-cast like TxF's minigun and sent as the existing `shot` / `impact`
events.
- Four squads of four (two riflemen at 100 HP, a gunner at 150, a medic),
  spawned at every run, one per quarter of the site and at least 45m from
  every team spawn. There is no respawn: a dead soldier is removed.
- Like TxF they ride in `players` with `boss: true` (not a person: no
  seat, team, spawn, resupply or potion) plus `npc: true`. Their team is
  'haavk', and `sideOf` puts TxF ('boss') on the same side, so neither
  hurts the other. `humanCount` is `humansOf(room).length` now.
- **Walking**: `navBuild` makes a 1m grid of the ground floor from
  `room.rects` (anything from 0.1 to 1.8m up blocks, plus 0.45 for the
  body). Only the part joined to the yard counts, and the grid is cached
  on the room. A* runs 8-way with no corner cutting and is pulled straight
  afterwards (~2.5ms a path). The leader walks the path, and the others
  follow his trail at 2.4m. Every step passes `navBody`, a round body
  (r 0.4) against the boxes beside that cell. Measured: 0 samples inside
  anything over 8s of patrolling, on four runs.
- **Seeing and fighting**: a 120-degree cone out to 55m while on patrol,
  all round once alert, always within 6m; LOS through the map
  (`bossLos`), looked for 4x a second each. Reaction 0.8-1.3s, then
  bursts. Rifle: 7 a round in 3-4 round bursts. Gunner: 6 a round in 6-10
  round bursts. Medic: a pistol, 9. Spread is 0.05-0.065 rad, plus more
  against a moving target. Gunshots within 38m and being hit bring a squad
  to search; it gives up after 20s without contact. The medic heals a
  squadmate 20 every 2.5s (a green cross, `npcheal`). Measured: a squad
  that saw a player standing in the open at 14m did 60-86 damage in 3s.
- **Client**: soldiers are off the scoreboard and off the spectator
  cycle, and are not on the map unless spotted (like any opponent). The
  status line counts them (HAAVK n). Look: corporate security, not an
  army. Grey urban kit, blue-grey plates, a closed helmet with Haavk's blue
  visor band, blue logo patches. The gunner has heavier plate and an LMG
  (long barrel, box magazine, bipod, feed belt); the medic has white
  crosses, an armband and a medical pack. Fan wikis describe Haavk's gear
  as grey, partly blue, and often carrying the logo; Jack has no sheet for
  them yet.
- Tests: `scratchpad/soldiertest.js` (both stages, 27 checks); runtest,
  teamtest, missiontest and datatest still pass.
- Not done: soldiers only walk the ground floor (no stairs or ladders);
  the nav grid does not know about the lockdown shutters or the tunnel
  gate (a squad stuck against one gives up the path after 1.5s); balance
  in a real match.

## Mission mode: the tunnel's last 5 minutes and TxF in his prime (2026-12-03)

Jack's changes after stages 3 and 5 (PLAN-power-station-mission.md, last
section). server.js, client in mission.js.
- **The exit tunnel opens at 5:00 left** (`RUN.tunnelMs`). `tunnelDoor(room,
  shut)` adds or removes a gate rect (`R.shutRect`, from `mission.tunnel.door`)
  in `room.rects` and `room.rayBoxes`; `runReset` lowers it for every run,
  `extractTick` lifts it at 5:00 (`run` event `tunnelOpen`) and drops it again
  once the first tunnel team has nobody left inside (`shutNow`). Tunnel
  extraction needs `R.tunnelOpen`. The banner shows `· TUNNEL OPEN`.
- **At 15:00 TxF comes out in his prime** (data maps with a generator only;
  绿洲镇 keeps the old end until Jack decides). `primeStart`: lifts the
  shutters if locked, spawns him if he is down (he comes back even if beaten),
  `b.prime`, 2000 HP (`BOSS.prime`), the V laser on (`b.laserOn` from
  `bossTick`, heat and damage by `tickLasers`), the full minigun
  (`BOSS.mgPrime`), no hall limit (the bounds are the whole site). The run has
  no hard end any more: it ends when everyone is dead or out. Beating him
  drops nothing (`primeDown`). `lockStart` refuses once prime.
- The join/leave log counts people (`humanCount`), not soldiers and TxF.
- Tests: `scratchpad/primetest.js` (19 checks) and `runtest.js` updated; run,
  prime, soldier, team, mission and data tests all pass. Not played in a
  browser.

## 绿洲镇: stairs, lab furniture, dates, the far town (2026-12-04)

Jack: the stairs "looks wrong", all of them; then the rest of stage 3.
oasis.js (regenerate maps.js with `node scratchpad/oasis.js`) and desert.js.
- **Stairs.** litBox textured every tread from its own corner, so a
  flight's side was bricks restarting every 29cm and a riser a random slice
  of a block; the cheek walls were one box per five treads, a sawtooth of
  0.9m blocks. Now every tread box carries `sd` (the way the stair climbs:
  flight, spiral, rock, clinic and atrium stairs) and `litTread` draws its
  sides in WORLD space (u along the face, v = height) so a flight's side is
  one wall, with a lighter nosing band on the riser and a strip on the top.
  Cheeks are one `cheek` box a tread (`rs` = the rise), drawn by
  `litCheek` as one sloping wall with a coping; the drawn top is at most
  one rise below the box at the tread's low end. Lab steel treads with
  `sd` get a chequer top and yellow nosing (the power station's keep the
  old drawer); the atrium's open stairs get `labstringers` (steel channels,
  a handrail on the open side). oasiswalk gives the same answers as before.
- **Lab furniture**: 24 kinds drawn (`litFr` maps u across the front, d
  back from it): benches with glassware, mixing vessels, tablet press,
  blister line, cold racking, freezers, beds with straps, monitor stands,
  operating table with head frame, drill rig and theatre lamp, server
  racks, data core, holo table, video wall, headset test rig, scrap cages,
  incinerator, switchboards (`litMvFace`), generators, packing line, rail
  cart, the drive's pedestal, scanner posts, airlock doors. `f` on a box is
  its front. Bodies flush to their boxes; only loose things stand outside.
- **Dates**: most palms carry 2-4 bunches (stalk, a packed-fruit mass,
  loose strands), 30% still yellow. All above reach.
- **The far town** (`litDesertFar`): the east road runs on from the gate
  to a walled town on a levelled wadi plain (`flatAt` flattens the dunes):
  a street grid of 1-3 storey houses with windows and parapets, a mosque
  with a dome and minaret, a water tower, palms; south-west a village in
  its palm grove with green plots. Scenery only.
- The map card already had Jack's own picture (`assets/map-oasis.jpg`).

## 绿洲镇: hollows beside the stairs, fuse places, EXTRACTED (2026-12-04)

- **The mound's fill was drawn as loose rocks.** LIT_DRAW had a `rock`
  drawer (three boulder chunks inside the box) and the fill boxes are mat
  `rock`, so every fill box was drawn as chunks. Seen through a stair slot's
  wall: a brick "corridor" with no ceiling (Jack's screenshot). The sand
  rocks are mat `boulder` now; `rock` is a plain box again.
- **The fuses sat in the generator's frame.** `shiftObj` does not walk into
  arrays of objects, so `mission.fuses` were 21m/2m off their boxes: the H
  hold prompt only appeared at an empty spot. Shifted now; nothing else in
  the map was nested like that (checked).
- **EXTRACTED, not ELIMINATED, down the drain.** `runHudFrame` ran only in
  the data run's frame; the fuse mission's frame calls it too.
- Play-tested in the browser (local server, `browserdrive.js`): power
  station - Connect (ALLIED WITH TEAM T2), a squad seeing and killing a
  player, TUNNEL OPEN at 5:00, TxF prime 2000 HP at 15:00, results; 绿洲镇 -
  three fuses, vault opens, drive taken, drain win (500, WIN). The lab door
  is the open clinic-stair entrance; the vault door is the gate.

## The loading screen (2026-12-04)

Jack: "add a feature where by there is a loading screen before entering the
game, like saltline, and player only comes in when finish loading
completely". After Saltline's `#boot`: a dark page, the name, one line of
what it is doing, a thin crimson bar, faded out at the end.

- `startPlay` (session.js) now puts up `#loadScreen` and runs `loadRun`; the
  old body is `startPlayNow`. Order: build the map (practice), finish the
  light bake in ~12ms slices (`litBakeAwait`, lighting.js, 0..1 progress:
  floor rows 60%, per-mesh vertex pass 40%), the PAC-9 (`pac9Ready`,
  drawn.js, 15s cap), then `startPlayNow`; in a match it waits for the
  server's `welcome` (a running seconds count while it wakes) and the room's
  map bake; then 5 frames are drawn BEHIND the screen so shaders compile
  there. Only then does it lift.
- Before this, entering finished the bake in one synchronous go
  (`litBakeFinishNow` from `setMenuBackdrop(false)`): the page froze.
  `litBakeDone` is now `litBakeFloor` (steps 1-4) + the mesh loop, and a bake
  started during loading is sliced (`playLoading`), not finished at once.
- `playLoading` blocks all input (input.js: keys, mouse, look, the lock-click
  and the Esc pause) and movement/firing/state packets (loop.js). Sound and
  the mouse lock are taken from the PREPARE click itself (a later
  `requestPointerLock` has no gesture); Esc during loading = `quitToMenu`,
  which calls `loadCancel`. The `full`/`nosuchroom` paths go through it too.
- `#loadScreen` must sit directly in `<body>`: inside the HUD wrapper it is
  `display:none` at the menu.
- Measured on this machine: 绿洲镇 from the menu ~11s (1.3s build, ~7s
  light, ~2s first frames); no freeze, no console errors. A match join that
  lands on a different map rebuilds it behind the screen.

## The mission, presented (2026-12-04)

Jack: look at how Saltline builds its mission and build the details. He
picked all four (radio voice, opening location card, objective panel,
debrief) and added: the debrief also offers QUIT TO MENU, and "there should
be nothing on the screen or map about the mission unless the player took it".
All in mission.js, block `MPR` near the top; styles in style.css.

- **Taken** (`missionTaken`): the data run when your team holds it
  (`st.team`); on 绿洲镇 you take it at the clinic (see below; before
  that, starting a fuse hold or picking up the drive took it). Stays taken for the run; cleared on
  a new run (`missionPhaseSet` to intermission/waiting, `d.go`) and the
  range's resets. Before that: no objective panel, no mission radio, no
  mission toasts, no fuses/LAB/vault/drain or control/data marks on either
  map or in the legend, no drive/data beacons, the drive carrier is not on
  your map. The run's own things stay: timer, the Power Station's gate and
  tunnel, the keycard, the lockdown and TxF toasts. The [H] prompts still
  show where you stand (that is how you take it).
- **Radio** (`radio`, `RADIO`): CONTROL, lower left, typed in and spoken by
  `Voice` (hud.js), queued (max 4). Lines replace the old mission toasts.
  No new story facts: the speaker is just CONTROL.
- **Location card** (`locCard`): "<MAP> · AHSARAH · 2026" and your side
  (TARGET PRACTICE — SOLO, or ELITE FORCE — TEAM T1 · n OPERATORS), on a
  run's `go` and on entering the range, after the loading screen lifts.
- **Objective panel** (`objectiveFrame`): under the corner map at any size;
  the objective in words, pips, and the old `#mStatus` details (vault,
  keycard, allies). `#mStatus` is no longer shown.
- **Debrief** (`debriefShow`): kinds `out` (you extracted), `down` (died in
  a live run), `over` (run end, every team's result - `runResults` feeds it,
  the old centre table is gone), and on the range `drive` / `copied`.
  Stats: time, kills, objective, way out, score. Rating CLEAN / OUT ALIVE /
  STAYED IN / DOWN. Buttons: REDEPLOY (range: a fresh go through the loading
  screen; match: back in) or WATCH THE RUN, and QUIT TO MENU. It frees the
  mouse; input.js does not open the pause menu for it.
- Checked: range on 绿洲镇 (card + intro line, nothing before taking, three
  fuses, vault, drive, drain → debrief, REDEPLOY, QUIT) and the Power
  Station (take → objective/radio, map marks drawn without errors); a real
  mission room on 绿洲镇 (card on go, nothing before taking); `down` and
  `over` debriefs with a stub result. Not checked: an MP extract, an MP
  death, and two teams at once.

## 绿洲镇: the clinic take point and the lab door (2026-12-04)

Jack: "add a take point at the clinic", and the way down to the lab had no
roof and no door, so you could walk in without the fuses.

- **Take point:** `MISSION.take` in scratchpad/oasis.js (client -45, -20,
  on the clinic desk; a laptop whose screen blinks until taken). [H] TAKE
  THE MISSION. Until taken, H does nothing else (no fuse, no drive).
  Server: `socket.on('mTake')` (reach check) pushes `p.team || p.id` into
  `mission.tk`; `mUse` and `mGrab` refuse anyone not in it
  (`missionTookBy`). The range pushes 'me'.
- **Stair house:** over the courtyard stair (CLSTAIR) - two side walls,
  roof with a small eave, lintel, and a `labdoor` box at the north (top)
  end with the fuse lamps over it. desert.js draws nothing for `labdoor`;
  mission.js builds the steel door (`MS.doors`, with the vault door).
- **Doors:** shut until all three fuses are on, then the lab door sinks
  into the floor and the vault lifts (`missionApplyDoor`). Duel rooms: lab
  open, vault shut. Non-mission rooms: lab rects open (`makeRoom`).
- Checked: missiontest (refused before taking, far take, all three teams
  take, both doors open), runtest, teamtest, datatest; range on 绿洲镇:
  fuse before taking does nothing, take, three fuses, door sinks, walked
  down the stair.

## The lobby freeze, and a loading page at page open (2026-12-04)

Jack: the lobby was slow on entering the game. Measured: the menu world's
light bake ran its last step (`litBakeDone`, the per-vertex pass over all
410 lit meshes on works) in one go, a single ~7s freeze about 4s after load.
- `litBakeStart`'s menu tick now does the mesh pass in ~7ms slices too.
  That removed the freeze, but single meshes still cost 50-150ms, so the
  menu stuttered for ~8s.
- So, as Jack asked ("if there still is the lag ... just add a loading page
  before it"): `#loadScreen` starts visible with class `boot` (index.html),
  covering the scripts loading; `bootLoad()` (session.js, called last in
  loop.js) waits for `litBakeAwait` and `pac9Ready`, draws a few frames and
  lifts it. `boot` hides the ESC hint. Measured: up ~10s on this machine,
  then no long tasks on the menu; PREPARE after it loads and plays as before.

## The range forgets the run on quit (2026-12-04)

Jack: "for target practice everything should be reset and not memorised
once i quit to menu". The range's mission state was reset only when the
MODE changed (`MS.mode`), so QUIT then PREPARE found the take, fuses, vault
and lab door, the drive, the data run and the Power Station's lockdown as
left. `missionQuit()` (mission.js), called from `quitToMenu`, resets the
range's mission, sets `MS.mode = null` (the next go replays the intro, as
REDEPLOY does), `worksReset`, clears the radio, debrief and objective panel.
Player, ammo, kills and targets were already fresh on each PREPARE.
Checked: dirtied everything on 绿洲镇 and the Power Station, quit, PREPARE -
identical to a first go, lab door shut, no console errors.

## Power Station downloads are 20s (2026-12-04)

Jack: "make hold 20 seconds for office and cooling tower". Those are the
data run's only two `dl` sites, so `DATA.dlMs` (server.js) and
`DATA_C.dlMs` (mission.js) are both 20000 (were 30000). The copy stays 10s.
datatest, missiontest, runtest, teamtest pass.

## The duel shop sells guns only (2026-12-04)

Jack, starting a redo of the in-game weapon page: "for duel mode the only
weapon that should appear in the buy weapon section should be primary and
side arm". `renderArmory` (hud.js): `duel` (mp and `roomMode === 'duel'`)
skips every slot not in `MAIN_SLOTS` / `SIDE_SLOTS`, and the hint reads
"2 primaries and 1 sidearm". Mission rooms and the range are unchanged.
Checked by rendering it with a faked duel room: RIFLE, SNIPER, SHOTGUN,
PISTOL, PISTOL X, S12K only. Note: the range and mission list also show
TxF's MINIGUN, TxF MISSILE, INFERNO and ARC BLADES with no category label.

## Weapon stations in mission mode, and guns-only menus (2026-12-04)

Jack: in mission mode weapons are bought at stations, three on the Power
Station (two on 绿洲镇 later) "at the corner"; his screenshots placed them.
Asked and answered: all three always work; every run starts on $200, with
"loot from bots and boss"; the buy menu opens ONLY at a station; target
practice follows duel's format, guns only, no limit.
- **Map** (works.js THE WEAPON STATIONS, `SHOPS`): tall workshop by the main
  gate (NW corner), substation room (SE corner, replacing the fourth
  `mvpanel` and its cable drop), dosing house (NE corner; its bench and
  crate removed). Boxes `armss` (faces +z) / `armsn` (faces -z), 1.4 x 0.9 x
  2.2; `MISSION.shops` = the spot 0.75m in front of each face.
- **Model** (lighting.js THE WEAPON STATIONS, `litArmsStation`): steel
  cabinet, lit ARMORY / 军械 header sign, lit bay with two racked rifles,
  shelf, pistols, ammo cans, control column (screen, keypad, card slot,
  green lamp), hazard plinth, amber beacon.
- **Server**: `SHOP` reach 1.6 / 1.5; `shopStations`, `shopNear`; `buy` in a
  mission room on a map with stations needs `shopNear` (any phase but over,
  alive) - elsewhere the old rule (shut mid-round). `LOOT` soldier $100,
  boss (TxF) $300, paid by `lootPay` from `eliminate` to `lastHitBy` within
  10s, `loot` event. A map without stations (绿洲镇 now) keeps the old
  buy window. `ECON.start` $200 was already reset per run (`resetEconomy`).
- **Client**: mission.js `shopOnly`, `shopHere`, `shopPrompt` ("[TAB] WEAPON
  STATION · $n" in the H prompt slot), `shopFrame` closes the menu when you
  walk off. hud.js: Tab refused away from one ("FIND A WEAPON STATION"),
  head "WEAPON STATION — $n"; the menu lists ONLY primaries and sidearms in
  every mode (the range too: free, no limit); gold $ squares labelled
  ARMORY on both maps and a WEAPON STATION legend row. session.js `loot`
  toast "+$100 · HAAVK SOLDIER".
- Checked: `scratchpad/shoptest.js` (3 stations, $200, refused away, bought
  mid-run at each, unaffordable refused, soldier pays $100, TxF $300, no
  hit no pay, duel still shut mid-round); missiontest, runtest, teamtest,
  datatest; in the browser: the model, range menu, faked mission room
  (opens at a station, dims what you cannot afford, closes walking off,
  refused away), site plan marks. Not checked: a real MP mission run.
- **绿洲镇's two** (same day, Jack's screenshots; oasis.js `SHOPS`): the
  depot yard against its north wall in the line of the containers (client
  67, 28.85, faces +z) and the caravanserai court's south-east corner
  (client -30.3, -63.05, faces -z). `MISSION.shops` needs its own
  `shiftObj` pass (shiftObj does not walk arrays of objects). Now every
  mission map has stations, so the old buy window no longer applies to any
  current mission room. shoptest covers both (refused away, each sells);
  oasiswalk shows only its two expected lines.
- **绿洲镇's third** (same day, Jack: "one more here"): the souk's back
  courtyard on the town level, its south-east corner beside 哈姆克's clinic
  poster and fuse 2 (client -43.7, 28.55, y 10.6, faces -z). `SHOPS` entries
  take a `y` now (box base and `MISSION.shops[].y`); the reach test already
  compares heights, so standing on the ground under it does not count.
  shoptest checks 3 stations, the height refusal and the sale up top.

**The lower town's yards are roofed** (2026-12-04, Jack: "the top of some
house at the bottom town there is no roof, add them"). Every courtyard house
(oasis.js `courtHouse2`, 13 of them) was a roofed room block on the street
and an open walled yard, which from above read as houses with no top. The
yard walls now run up to the rooms' roof line (3.1, so no longer climbable
from the street), one flat roof at 3.1..3.4 covers the yard, with a 1.2m
hatch where the ladder comes up, two small windows in the back wall and a
lamp inside. Checked: 0 overlaps in the lower town; climbed the ladder
through the hatch onto the roof and walked off it; the yard reads lit.
oasiswalk shows only its two expected lines.

## 绿洲镇 is a stadium (2026-12-04)

Jack: "the shape of the oasis map is it possible to make it the shape of a
stadium, just the shape" (with a stadium photo); chose "Hold everything" and
"Desert cover". oasis.js THE OUTLINE and THE NEW GROUND; drawers in
desert.js THE STADIUM.
- **The shape:** two straights joined by half circles, long axis east-west,
  the smallest that holds every box with 1.8m to spare. Client frame: spine
  centre (-8, -6), half-straight `c` 50, radius `r` 85, about 270 x 170m
  (was ~31,000 m2 of stepped bands, now ~38,000). `arena` went 128 -> 146 to
  fit it (DX/DZ unchanged, so nothing moved).
- **`map.stadium` {x, z, c, r}** is the shape; `mapInBounds` (maps.js) tests
  it exactly when present. `bounds` is still written, as 1m rows of the
  same shape, because the lit floor and both plans draw from rects.
- **The wall:** collision is `hidden` boxes (11m, like the old edge wall):
  one per straight, and 1m strips round the curves (rows where it runs N-S,
  columns where it runs E-W, overlapping at 45 degrees), each with its inner
  face on the curve at the strip's middle: 506 boxes. The `stadium` prop
  draws a crumbling mud wall 2.6-3.6m high ON the curve (1m facets, radial
  normals, ragged lengths, the odd fallen lump). Walked into: you stop
  84.6 from the spine (0.4 off the face), 84.3 at the 45-degree points.
- **The new ground** (seeded, so a regenerate is identical): 5 dunes, 11
  rock groups, 11 ruined L-walls, 8 wrecks/cars, 2 palm clumps round dry
  wells, 92 scrub clumps, each 3m clear of every box and 4m off the wall.
  - A **dune** is walkable: three 0.3 tiers of crossed `hidden` boxes
    carrying `dune: 1`, all under the drawn mound (`dune` prop, height
    H(1-q)); feet sink at most 0.3. `dune` boxes are left out of the bake's
    occluders (lighting.js litContext), or they shade their own mound.
  - **Scrub** is solid tufts (low cones), not flat blades: flat blades took
    the bake's full sky and drew as white paper. Its paints are in desert.js's
    sun-darkening list (x0.28) like the fronds; a new plain paint for the
    desert needs to be in that list or it draws near white.
  - `litNQuad` winds by the quad's DIAGONALS: a dune's middle ring has two
    corners together, and edge-based winding culled it (a hole on top).
- Checked: 0 overlaps among the new cover, nothing drawn reaching the wall,
  20k random points through `mapInBounds` all inside the shape; shoptest,
  missiontest, runtest, teamtest, datatest pass; oasiswalk only its two
  expected lines (its outside probe moved to z 84, past the new wall).
  Not checked: a real MP match on it.

## 绿洲镇 lab and tunnel fixes (2026-12-04)

Jack's screenshots, four in a row (oasis.js; regenerate):
- **The test ward's cells are walled** ("this part should be a wall", both
  rows): each cell's front is `labwall` with a 1.2m door and a wall over it
  to the ceiling, where it was glass. The smashed N-4 front is a door too.
- **The atrium stairs' stringers and handrails sat 2m off their treads.**
  The `labstringers` prop names its ends `za`/`zb`, and `shiftObj` only
  moved `z`, `z0`, `z1` into the client's frame. It moves `za`/`zb` now. A
  new prop with its own coordinate names needs adding there too.
- **The airlock's doors** ("this door is broken"): the airlock (gen x -10..-8,
  z -3..1) had no end walls, so its two spray-door leaves stood in mid-air in
  4m openings. Each end is a wall now with a 1.1m door, still off-line
  (store end north, atrium end south), the leaves open flat against the
  inside, hinged at the jamb. The atrium-side wall stands just outside the
  atrium's line (x -8.24..-8) so it clears the gallery.
- **The tunnel ends at the exit** ("the tunnel should end at the exit
  point"): the qanat's third run west into the grove, its stone mouth, the
  lifting frame and the channel to the pool are gone; the turn's west wall
  runs down to the drain chamber. oasiswalk's "qanat mouth" probe went.
- Checked: 0 overlaps in the lab and the ward; tests pass; oasiswalk only
  its two expected lines; looked at all four in the game.

## The map has layers (2026-12-04)

Jack: "when i am at above ground it shows me things on that level, and when
i am underground the map should show me that level only and the rest of the
map are just darker and layers on top and below is not shown".
- **`map.layers`** (written by oasis.js): `area` (the mound's platform, in
  the client frame), `top` (the town's ground, 10.6) and `levels` (the lab's
  lower level at 0, upper at 6.5, each with a name).
- **hud.js `planLevel(map)`** is the level you stand on: null above ground
  (outside the area, or feet within 1m of `top`), else the highest level at
  or under your feet. **`planShow(map, b, lv)`** decides each box on both
  plans: outside the area, always; above ground, an area box only if it
  reaches over the ground (so the lab, the fill and the floor slabs are off);
  underground, an area box only if it stands in the band you would stand in
  on that level (its floor +0.3 to +1.8) - so floors under you and ceilings
  over you are off, walls and kit are on. **`planDim`** then darkens
  everything outside the area and outlines it; the level's name is tagged on
  the site plan and the large corner map. Mission marks stay bright on top.
- A map without `layers` draws as before.
- Checked on the site plan and corner map: lower level (rooms cut out of the
  rock, the rest dark, tagged), upper level (the lab grid), the town (houses,
  no lab).

## 绿洲镇: the lab's ways in, hidden (2026-12-04)

- **The clinic's back courtyard is a sealed house** (Jack: "this whole room
  should be sealed and disguised as a normal house"). oasis.js: walls to
  3.3 with a roof, the east gate walled up, so the only way in is the
  clinic's back door. Outside it is a street house: a shut door (`fac`
  door, no opening), shutters, beam ends, a parapet, and a ladder up the
  west wall to the roof (gap in the parapet there). Inside: ceiling lights,
  a bench, a rug, the stair head and its `labdoor`. The ladder up the
  clinic's back wall is gone (that wall is indoors now); the clinic roof is
  a 0.8m climb from the house roof.
- **The flue has a hatch that opens when the drive is taken** (Jack: "this
  should be sealed and opened after the drive is taken"). Box mat
  `flueseal` over the flue's mouth, flush with the alley. Server: in
  `room.mission.flue` (not `doors`, so the fuses leave it shut), opened in
  `mGrab`; a duel room has it open. Client (mission.js): a chequer plate
  with a hazard edge; `missionApplyDoor` opens it once `d.home` is false,
  sliding it off south onto the alley. The ladder under it carries
  `seal: 'flue'`: `ladderGrab` skips it and `updateLadder` keeps your head
  under the hatch while `missionFlueShut()`. `rail` on a ladder prop sets
  how far its stiles run past the top (default 1m; this one -0.3).
  missiontest checks it shut with the vault open, open after the grab.
- **The tunnel is buried** (Jack: "the whole tunnel should be covered and
  not revealed"). A sand bank (`BERM`, oasis.js; `berm` prop, desert.js)
  over the whole tunnel from the tier's wall: flat 3.0 over it, down to the
  plain over 6m, walkable on `hidden` `dune` tiers of 0.3 (the same
  square-cornered distance in both files). The corner between the turn and
  the tier's wall is a third rect, filled solid, so the bank is one whole
  (Jack: "cover this part behind the tunnel so its a whole"). **The drain runs straight on**
  from the turn at the same 2m width (it was a 4m chamber off to one side:
  "slanted and not straight"); the shaft is 1.4m wide, win zone round it.
- Checked: all five tests, oasiswalk (its drain probe moved), 0 overlaps
  round the bank and the house; in the browser, the bank from the grove and
  above, the straight drain inside, the house outside and inside, the hatch
  shut and sliding open.

## 绿洲镇 mission, stage 1: spawns and lab loot (2026-12-04)

PLAN-oasis-mission.md (Jack's design for the whole mission) stage 1.
- **Spawns:** `MISSION.spawns` in oasis.js (written in the generator's
  frame, `at` moved to the client's by hand after `shiftObj`): THE ROAD
  GATE (east, by the checkpoint, facing west), THE LAKE (the grove pool's
  east shore, facing east), THE LOWER TOWN (facing north). Two seats each.
  server.js `respawnAll` already seats each team on its own spawn in a
  mission room; the range keeps `map.spawn`.
- **Loot:** `MISSION.loot`, nine pieces: 静息片 STOCK x3 (cold storage
  aisles), 脑机 PARTS x3 (fabrication bench), TEST RECORDS x3 (the ward's
  first three beds). Server: `room.mission.loot` ({by, x, y, z, gone});
  `mLoot {i}` picks one up (taken the mission, MISSION.grab, 2.2 up/down);
  `missionDrop` drops a dead carrier's loot round where they fell;
  `lootBank` counts it into the team's `R.loot` when they get out
  (`extractPlayer`), and when the drive ends the run the drive team's
  living players' loot counts too. `SCORE.loot` 40 a piece. State `l`.
  Client (mission.js): a model per kind (`MS.loot`), [H] TAKE <name>,
  hidden while carried, CARRYING n LOOT on the objective panel, LOOT in
  the debrief and the results table. The range runs the same rules.
- Until stage 2 opens the drain to everyone, only the drive's team can
  get loot out.
- Checked: missiontest (three teams on three spawns, loot reach, carry,
  drop on death, 540 = drain 300 + drive 200 + one piece 40, reset), the
  other four tests; on the range the prompt, the model on the bench, the
  pickup, the drop on death.

## 绿洲镇 mission, stage 2: the lockdown and 哈姆克 (2026-12-04)

PLAN-oasis-mission.md section 3. Mission mode only. The server owns all of
it (server.js "绿洲镇: THE LOCKDOWN AND 哈姆克"); the range has no lockdown.
- **Trigger:** any live player on the lower level (`map.mission.lower`: the
  cistern, the store, the power plant; y < 3) sets `m.lk = 1`. The lab door,
  the vault and the flue hatch shut (their rects get `closed` back), the
  drain takes nobody, and the drive cannot be taken.
- **哈姆克** rides in `players` like TxF (`boss: true`, `hamke: true`, team
  'boss', agent 'hamke'), so every weapon hits him and nothing about gunfire
  changed. He comes out on the walkway in front of the vault
  (`map.mission.hamke`) and stays in `map.mission.cistern`. He walks
  (steps up and down the 0.34m walkway: `HAMKE.step`), keeps 7–14m off his
  target, looks for a spot he can see you from when he has lost you, fires
  the soldiers' ray-cast round (`soldierShot`) in bursts, and is 2.5x less
  accurate at someone standing in smoke. He drops smoke at his feet every
  9–14s, and the cistern gets a fresh cloud every 2.5s.
  HP is 300 + 200 a player on the lower level when it locks, capped at 900.
  `scratchpad/hamkeprobe.js` measures him: 209–353 damage in 20s against
  someone standing still.
- **Beaten** (`eliminate` -> `hamkeDown`): knocked out, off the field,
  `m.lk = 2` (never locks again that run), the lab door and the vault open,
  the flue still waits for the drive. His killer gets LOOT.boss ($300).
- **Everyone down there gone for 6s:** he goes back in, `m.lk = 0`, the
  doors go back to how they were, and the next team in starts it again
  (my call: otherwise a wiped team would lock the lab for the rest of the run).
- **Client** (mission.js `hamkeFrame`): his bar (bossBar with a name), the
  doors shut while `st.lk === 1`, and inside the cistern during the lockdown
  the fog closes to 1.2..11m in near black, with a dark edge on the screen;
  `hamkeUndark` gives the fog back on quit. Radio lines in `RADIO.hamke`.
- **His look** (drawn.js `hamke`) is from Jack's `Pictures/character
  design/Hamuke.jpg` and `Hamuke3D.jpg`.

## The health potion at the weapon stations (2026-12-04)

Jack: "add a health potion that can be brought in the weapons machine".
- server.js `FLASK` (price 100, +60 HP since 2026-12-05, carry 2, 1.5s between drinks) and
  hud.js `FLASK_C` must stay in step. `buyFlask` only at a station in a
  mission room; `drink` only in a live run, while hurt, not past full.
  `resetEconomy` empties it with the money.
- The armory shows a HEALTH POTION card (MEDICAL) in mission rooms with
  stations and on the range, where it is free. **B** drinks one; a tile
  beside V/G/X shows how many you carry. A duel room has none.
- Checked: missiontest (buy away from a station refused, two bought, a third
  refused, 40 -> 90, a second drink straight after refused, then 90 -> 100);
  on the range the card, the tile and drinking.

## 绿洲镇 mission, stage 3: the blast and the collapse (2026-12-04)

Jack (PLAN-oasis-mission.md §4): at 15:00 the engine in the power plant
blows; the lab and the ground over it crash into rubble; everyone in it or
on it dies; the lab and the drain can no longer be reached.

- **Data** (scratchpad/oasis.js THE COLLAPSE): `mission.collapse` = `lab`
  (LABR, the hole), `keep` (the square's terrace TER, y = TOWN: the square
  and the minaret stand as an island, stage 4 puts 哈姆克 up there),
  `tunnel` (the qanat's runs: it caves in too), `blast` (the power plant's
  middle). The RUBBLE is 346 boxes of mat `rubblefill`, `cz: 2`, 2m cells
  from the floor, heights quantised to 0.3 (8.1 to 10.3, banked to 11.5
  round the terrace so it is one climb onto it); 85% of steps are 0.66 or
  less, the rest up to 1.2 (a hop). The `rubble` prop (`cz: 2`) carries
  the same heights and draws the heap.
- **One rule for both sides** (maps.js): `collapseIn` (a point falls) and
  `collapseCut` (a rect's pieces left standing). The keep zone is widened
  by 0.3m (`COLLAPSE_KEEP_M`): the minaret's north wall stands exactly on
  TER's edge and was cut away without it.
- **Server** (THE BLAST AND THE COLLAPSE): `arenaOf` puts every cz 2 rect
  out of the tests. `runFlow` on a map with `collapse`: warning at
  BLAST.warnMs (60s) left, `blastStart` at 15:00 (kills by collapseIn or
  the tunnel, as 'THE BLAST'; 哈姆克 removed; lab loot buried; the drive
  dropped and refused; fuses refused; `m.cz = 1`), `collapseSet` cuts
  every rect reaching into the hole (outside pieces kept, extra pieces
  pushed onto rects/rayBoxes) and brings the rubble in. The run goes on
  after it (stage 5, below). `missionReset`
  calls `collapseSet(false)` first, so every run starts whole.
- **Client**: litBuildArena gathers cz 2 boxes/props under 'cz2:' names
  (rubble meshes, unbaked: `litRubbleBake`, `LIT.rubbleL` 2.2 against the
  open square's ~3.9) and cuts every other material's triangles in the hole
  into their own meshes (`litCutCollapse`), tagged `userData.cz`.
  **`arenaVis` (world.js) decides their visibility from `CZ.on`**: it
  resets every lit mesh on a settings pass, so saving and restoring
  `visible` was wrong (the heap showed inside the lab). mission.js
  `collapseApply` cuts colliders the same way, takes fallen wallMeshes
  out, hides pieces in the hole; `blastFx` is the flash, fireball,
  thrown slabs, dust, sound, shake; smoke columns rise for the run. **The
  shake moves the picture only** (loop.js calls collapseShakeOn/Off round
  the render), so aim and fire are untouched. Ladders in the hole are off;
  the plans never draw rubble cells.
- The heap (desert.js `rubble`): a 0.5m surface through the cells'
  middles, concrete chunks and broken slabs with rebar, a few lab panels,
  mud brick and palm-log beams near the lip, the burnt engine casing and
  embers round the blast point.
- Checked: `scratchpad/blasttest.js` (all pass: who dies and who lives,
  the lip slab cut, rubble in and out, doors/drive/fuses/loot, end, reset);
  all other tests pass; oasiswalk skips cz 2 boxes. In the browser: before
  and after views, walking the heap (feet on the drawn surface), the blast
  effects, no console errors. **Not checked: a live two-player run to 15:00
  on the deployed server.**

## 绿洲镇 mission, stage 5: 哈姆克 on the minaret, his key, the road gate (2026-12-04)

Jack (PLAN-oasis-mission.md §5): after 15:00 哈姆克 wakes and climbs the
minaret with a sniper rifle and shoots everyone in sight; there is no way
up (its entrance is sealed); shoot him off it; beaten, he drops down; take
his key to open the road gate and escape through it; the run ends when
everyone is out or dead.

- **Map** (scratchpad/oasis.js): the minaret's foot door is bricked up in
  `mud`, 10cm back in its reveal (oasiswalk: balcony and stair now NO).
  `mission.minaret` {x, z, y = the balcony floor 33.9, ring 3.3, half}
  comes from the `minarettop` prop. THE ROAD GATE, where the road meets
  the wall on the east curve (client x ~125, z 3..11): two 6.2m `mud`
  towers, a `mud` lintel at 4.7, a `hidden` box on the leaves' line (the
  wall's 1m strips stay behind it): **nobody ever walks through it**.
  `mission.road` is the 5m in front of the leaves. The `stadium` prop's
  `gate` {z0, z1} leaves its drawn wall out between the towers
  (desert.js); the `roadgate` prop draws the timber beam, merlons, hinge
  posts, lamps and board.
- **Server** (THE MINARET section after hamkeTick): `HAMKE.sn` -
  `wakeMs` 8s after the blast `minaretWake` puts him on the balcony
  (`hamkeMake`, shared with the cistern's `hamkeLock`; HP 300 + 200 per
  player still in, cap 900). He walks a square path `ring` out from the
  middle (`minaretAt`/`minaretFacing`, a perimeter coordinate u, so he
  never cuts through the shaft) crouched, to the side facing whoever he
  wants; with someone in sight (bossLos from his eye, range 220) he stands
  and aims for `aimMs` 1.6s (missionState `hk.aim`, `hk.am`), then one
  `soldierShot` with the game's sniper numbers (110, spread 0.004 plus
  the target's own movement), then ducks (st 1) for `gap` 2.2-3.4s.
  **The parapet hides the foot of the minaret**: his eye is 0.4m over it
  and 0.5m in from its outer edge, so he cannot see down past ~39 degrees.
  Beaten: `hamkeDown` -> `minaretFall` (m.mn 2): he lands `ring` + 2.4
  out from his side at `floorUnder` and his key (`m.key`, the data run's
  shape, so `keyTick` carries and drops it) lies there. `mKey` takes it
  (1.8m, any team, mission taken or not). `roadTick`: the key's team or
  its allies in `road` go out `'road'` (SCORE.road 150 + the key's 100 =
  250, plus loot); anyone else is nagged. `extractPlayer` sets R.key for
  any map's key now. **BLAST.endMs is gone**: the run ends by the usual
  all-out-or-dead check, or at `BLAST.capMs` (5 min after the blast, my
  call, a backstop) when `runTimeUp` kills whoever is still in.
- **Client** (mission.js 哈姆克 ON THE MINARET): `MN`. Laser (additive red
  rod, scope glint sprite) from his mesh to his target while `hk.aim`;
  the target gets a lock tone, faster beeps in the last 0.6s and a red
  screen edge with SNIPER · MOVE. His fall: a `newPlayerMesh(.., 'hamke')`
  arcing out and down over 1.4s, toppling face down, left lying. The key:
  an old iron key with a red tag under a red beam; H takes it. A key
  holder (or ally) sees a green pad and beam at the gate. The two timber
  leaves (`keep`: shut in every room) swing out when `ro` comes. After the
  blast the objective panel shows for everyone (shoot him off / take the
  key / the road gate), the banner and the radio say the same.
- Checked: blasttest extended (bricked door, wake on the balcony at 33.9,
  HP 700 for two, laser state, one 110 hit after the aim, the fall, the
  key on the heap, no exit without it, 4m too far, taken, out by the road
  for 290 with one loot, run ends when the last is down, reset); all
  other tests pass (missiontest's "he shoots" is random and passed on
  rerun). Browser: the gate shut and open, the laser, the red edge and
  the objective, the fall and the key, faked on the client; no console
  errors. **Not checked: a live run to 15:00 against the real sniper.**


## 绿洲镇 lab walls and doors, from Jack's screenshots (2026-12-05)

Agreed with Jack over five screenshots before building:
- **The ward's back wall.** The corridor cells behind the test ward (MAP
  row 7 and row 16, cols 26-27) are fill now, so the ward no longer opens
  into cold storage or the control room. Every room is still reachable:
  cold storage through synthesis, the control room through the server core,
  the ward through the atrium's corridor.
- **The atrium stairs' stringers** (desert.js `labstringers`) are steel
  plates UNDER each end of the treads, their top running through every
  tread's back corner. They were round bars beside the treads that read as
  loose poles. The handrail is unchanged.
- **The fabrication bench** stood across the control room's doorway. It is
  along the north wall now, with its three 脑机 PARTS on it. The doorway
  stays open (no wall).
- **H doors** (mat `hdoor`; server.js THE H DOORS / HDOOR; mission.js THE
  H DOORS): the airlock onto the atrium (its spray doors and the security
  end wall are gone) and the clinic's front door. H beside one opens or
  shuts it, for anyone, in every mode. Shut, it stops bodies and shots;
  open, its rect is lifted out of every test and the leaf slides (`sx`,
  `sz`) into the wall. The server owns the state (`hDoor` in, `hdoors` out,
  sent on join), refuses to shut on a body in the doorway, shuts them all at
  each run's reset, and the lockdown does not touch them. The range toggles
  locally. Each has a dark frame (`wt` = the wall's thickness); the lab's
  has a lamp, red shut, green open. Buried with the lab after the blast, the
  airlock door is left to the collapse.
- **The clinic's headset shelf** stood 0.15m behind the front door, so
  nobody could come in that way. It is on the back wall now.
- `scratchpad/hdoortest.js`: both doors, mission and duel rooms, all pass.
  The other six tests and oasiswalk unchanged.

## 绿洲镇 stage 5 numbers, settled with Jack (2026-12-05)

- **哈姆克 on the minaret: 350 / 500 / 650 HP** for 1 / 2 / 3+ players
  (`HAMKE.mnHp`: 200 + 150 a player, capped at 650; `hamkeMake` takes the
  rule as an argument). The cistern keeps 300 + 200 a player, cap 900.
- **His sniper round stays 110**: a hit kills; the 1.6s laser is the warning.
- **The road gate stays 150** (250 with his key). 绿洲镇 has two ways out,
  the drain (300) and the road; tunnel and gate are the Power Station's.
- **The 5-minute backstop after the blast stays.**
- **Beating him on the minaret: +100** (`SCORE.hamke`) to the team whose
  player hit him last (`m.beatBy`, same 10s credit as `lootPay`), paid when
  that team gets out (`R.beat`). The results list shows KEY and 哈姆克 BEATEN.
- **Beating him in the cistern: +150** (`SCORE.cistern`, Jack 2026-12-05), same
  last-hit credit (`m.cbeatBy` -> `R.cbeat`); results show CISTERN WON. Every
  other 绿洲镇 number was kept as built (PLAN-oasis-mission.md, "Settled").

## Blast's G: the Air Charge (2026-12-05)

Jack: an "Air Charge" for Blast (he first said V, then G), a pressurised
sphere of swirling air that flies straight with no drop and bursts on a
surface or a target into a localised shockwave: launch yourself from your
feet, knock enemies back and off ledges, put fire out, nothing deflects it.
Settled with him one question at a time: **it replaces the frag**; **25 at
the centre**; **4m radius, up to 6m push**; **2 charges, 15s each**;
**about a 5m launch**; of the remote triggers, **fire pools only** (the H
doors, fuses and breakable crates were offered and not chosen).

- **Numbers: `AIRC` in robots.js**, shared by server and client: speed 44,
  range 60, radius 4, full 0.8 (25 inside it, linear to 0 at 4), knock 6
  at the heart falling to 40% at the edge, lift 0.7, selfR 2.6 / selfFull
  1.3, launchV 15.5 (5m against GRAV 24), selfPush 7.
- **Server (`aircharge`, `tickAirCharges`, `airBurst`)**: Blast only, charges
  server-side (`p.acShots`), starts where he is. Flies straight against
  `rayBoxes` (glass and rails let it through, as they do shots), bodies
  (`bodyBoxes`, never the thrower's), the floor, or bursts at its range.
  Burst: enemy robots and players with no cover between take `airDmg`;
  players (not mission teammates) are thrown along the ground away from it,
  stopped 0.5m short of anything at knee (0.45) or chest (1.4) height, lifted
  under any overhead, then `resolveBody`; `tp` is bumped like every forced
  move, `fallPeak` keeps the lifted height and `hitBy` credits the thrower,
  so a push off a roof is his kill. Burning players stop burning. Fire pools
  whose edge is inside it (and within 2.6m of its height) are removed and
  listed in `acburst.out`. `room.airCharges` is cleared with the field.
  **The 'grenade' handler is gone** (nobody carries the frag; its slot,
  model and the shared grenade tick stay, Salvo's frag uses them).
  `MOVE.maxRise` 16 -> 18 so the 15.5 m/s launch is never clamped.
- **G is a straight-away release, not an equip** (Jack, same day: "g is
  not a equip, it a straight away release"). `AGENTS.blast.g` is the string
  `'aircharge'`; input.js sends G through `useAgentKey`, which aircharge.js
  wraps (`airChargeKey`): one charge leaves down the crosshair at once,
  whatever is in your hands, and the gun stays out. Charges still live in
  `abilityCharges[AIRCHG]`; the AIRCHG slot is never equipped now, its
  projector model is only the WEAPONS page's. The charge is drawn from low
  right of the view (the hand) and joins the aim line in 0.15s. Checked on
  the range: rifle still in hand, 2 -> 1 -> 0, the third press refused,
  the launch unchanged.
- **More bounce, and walls bounce you** (Jack, same day: "doesnt bounce me
  back off walls tho, and also increase the bounce"). The sideways part was
  added to `me.hv`, which the ground's easing ate in a frame, and a wall
  more than 2.6m from your middle did nothing. Now: `selfR` 3.5 / `selfFull`
  1.6, `launchV` 18.3 (about 7m), and the shove is its own move in loop.js
  (`airPushT`, ahead of roll/dash/slide): `selfPush` 17 m/s at the heart,
  easing to 35% over `pushMs` 450 (under the server's 20 m/s). Any burst not
  over your head also hops you (at least 0.3 of the launch). The charge now
  starts at the eye, not 0.45m out, so a wall at arm's length is not
  behind it. `MOVE.maxRise` 21. Measured at 60 steps a second on the range:
  a wall 1.2m ahead throws you 4.2m back with a 0.6m hop; at your feet,
  6.8m up.
- **It works in a jump** (Jack, same day: "the air charge doesnt work when
  i jump"). Reach was measured to your MIDDLE, so at the top of a jump the
  ground under you was ~3m off and the launch faded to a nudge. It is now
  measured to the NEAREST part of you (feet to head; client `airLaunchMe`
  and the server's fall reset alike), full inside `selfFull` 2.0 and 70%
  (`selfEdge`) at `selfR` 3.5; the direction is still burst-to-middle.
  Measured at 60 steps a second, looking down: from the ground 6.8m; fired
  1.8m up a jump, 7.1m more (peak 8.9); at the jump's top, 6.7m more.
- **The bounce works at every angle** (Jack, same day). `selfR` is 4 (the
  burst's own radius). Below your head it throws you up (at least 0.3 of
  the launch) and away; a burst above your middle pushes from the NEAREST
  part of you, so a wall hit high up throws you back off it, not down; a
  burst above your head keeps your fall and still throws you back; only
  one truly OVER you (rise over 1.5x its sideways distance: a ceiling)
  drives you down, at half strength, and only off the ground. Measured,
  wall 1.6m ahead, pitch -0.9 to +0.9, standing and mid-jump: thrown back
  3.2-6.6m every time; open ground looking down 47-90 degrees mid-jump,
  1.0-6.9m up; under the office's first-floor slab, a jump and a charge
  straight up brings you back down. Further than ~4m away nothing happens.
- **It never takes speed away** (Jack, same day: "if i am moving fast ...
  i should gain more speed"). The throw is ADDED to the run you had
  (`airPushBase`, eased toward base + push in loop.js), and a launch up
  keeps a faster rise. Measured at 10 m/s: thrown the way you run, 15-21
  m/s; sideways, the run kept plus 14 across; only a throw against the run
  slows it. The server's movement budget (`vetMove`) gets `moveBonus`
  metres (1.3x the push) for 1.5s after his own burst, or it would clamp
  the extra speed.
- **Opponents keep their run too** (Jack: "same for them"). The server still
  decides where the throw lands; the thrown player's client carries their
  own run on top through the slide (wall-checked: `moveInSteps` +
  `wallPush`) and after it keeps run + 0.35 of the push (`airKnockStep`),
  and a rise they had. The server gives them `moveBonus` for 1.5s. Measured
  at a 10 m/s run: thrown with it, 15.9 m/s after; across it, 11.6; against
  it, 4.1 still forward; running into a wall while thrown along it, they
  stop 0.4m off it.
- **A boost ON TOP of a dash, roll or slide** (Jack: "when i dash than i
  press G in the middle ... i dont want that"). The push used to REPLACE
  the move: the dash was paused under it and snapped back after. loop.js
  now runs the move as usual and adds the push to what it wants; with no
  move running it rides on the speed you had. Measured, dashing at 20 m/s:
  a charge behind you, 29-33 m/s and still ~23 in the air afterwards;
  across, ~25; ahead (against), 17 then back up to the dash.
- **Thrown further off a wall** (Jack, same day: "increase the air charge
  distance for the wall part"). `selfPush` 17 -> 25 m/s, Blast's own
  sideways throw only: the launch up (`launchV`) and the throw on opponents
  are unchanged (their leftover push is a plain 6 m/s now, not
  `selfPush*0.35`). Measured, wall 1.6m ahead, pitch -0.9 to +0.9: 4.8-9.3m
  back standing, 5.0-9.7m mid-jump (was 3.2-6.6m).
  **Reverted to 17** (Jack, same day: "reduce the thrown back to before"):
  only the push strength went back; the wall deflect, the shock and the
  opponents' plain 6 m/s leftover stay.
- **Off a wall it DEFLECTS your speed** (Jack, same day: "it deflects all
  the speed into the direction together with the speed it gives"). A wall
  burst (off the floor, mostly sideways: `y > feet + 0.25 && hz > 0.5` in
  `airLaunchMe`) turns all the horizontal speed you had to point away from
  the wall, and the push goes on top; a dash, roll or slide carrying you
  ends there (its speed is the deflected base). A floor burst keeps the
  add-to-your-run rule. Measured at `selfPush` 17, firing level at a wall
  ~1.5m ahead, 1s: standing 4.4m back, running 7 m/s 7.3m, 10.5 m/s 7.7m,
  out of a dash 13.7m (at 25 it was 8.4 / 9.5 / 10 / 16.5m).
- **Thrown into a wall: a 1s SHOCK** (Jack, same day; he chose "frozen +
  shaky screen"). Server (`airBurst`): when the throw is cut short by
  something solid (`go < full - 0.05`), `t.shockUntil = now + shockSlideMs
  (250) + shockMs (1000)`, `acknock` carries `shock: 1` and the room gets
  `acshock`. While shocked `vetMove` zeroes the move budget (held where they
  hit) and a per-socket `socket.use` refuses every `SHOCK_BLOCK` event
  (fire, melee, every ability, med kit, flask). Client (aircharge.js
  `airShockStart` at the end of the slide): no run carried into the wall,
  speed zeroed, `airShocked()` stops movement and jump (loop.js), shooting
  (loop.js) and the action keys and mouse (input.js); looking around still
  works. The picture shakes (`airShockShakeOn/Off` round the render, like
  绿洲镇's collapse), a pale blue flash fades over the second,
  `Sfx.airShock` (a slam and a ring). Others see a puff of air at their head
  and hear it. `scratchpad/airshock.js`: shocked at the wall face, room
  told, a shot refused, a move held, the shot lands after; thrown in the
  open, no shock. All 9 pass.

## Fall damage halved (2026-12-05)

Jack: "reduce the fall damage by half for all characters". `FALL.perM` is
5 (was 10) in server.js and loop.js (keep them equal): still free to 5m,
then 5 a metre, so a full-health drop is lethal at about 25m instead of
15m. The roll and Blast's zone multiply that as before.
- **Events**: `acfly` (to the others: draw it), `acburst` {x,y,z,out,kn},
  `acknock` (to the thrown player, just before the snapshot with the new tp).
- **Client (`aircharge.js`)**: the projector (`drawAirCharge`, mounted like
  a gun, both gloves via `airGlove`): receiver and raked grip, olive bottle
  with gauge (needle reads the charges), finned compressor, steel bell with
  spinning vanes, the next charge swirling in its mouth (shrinks when fired,
  swells back), a cyan light per charge, a ring sight (right-click aims; it
  does not flip `ricochet`). The charge is `airSwirl`: core, shell, three
  turning rings, a trail. Your own charge is predicted (bursts here at
  once, so your launch has no lag; `airDone` stops the server's burst being
  drawn twice); others' fly from `acfly` and stop at what they meet until
  `acburst`. Burst look: a pop, a shell swelling to the real 4m, a ground
  ring, dust; a view dip nearby. Sounds: `Sfx.shoot` aircharge branch,
  `airBurst`, `airLaunch`, `airFly`, `douse`.
- **Your launch (client: movement is)**: inside selfR, `me.vy` is REPLACED
  (falling into it stops the fall) by launchV x closeness x the upward part
  of the line from burst to your middle (min 0.3), plus selfPush along the
  ground; `fallPeak` resets and `fallFlags` bit 2 tells the server (`me.acAt`),
  so landing at or above where you left is free. One air jump is left after.
- **Being thrown**: `airKnockTake` (session.js's tp branch) slides you there
  over up to 0.23s on a low arc and only takes the new `tp` at the end, so
  the server ignores your packets meanwhile and nothing fights the slide.
- **Remote players no longer fling on a forced move**: session.js zeroes a
  measured velocity over 30 m/s (a throw, a respawn, TxF's shockwave), as
  the server's `state` already did; extrapolating 120 m/s for 0.22s drew
  the body 26m past where it landed.
- **The range**: same flight and burst; targets take the damage and stop
  burning but are never pushed (the bots are left alone).
- HUD: G tile `cd-aircharge.png` (drawn by script, line art), label "AIR
  CHARGE · STRAIGHT, NO DROP · AT YOUR FEET: LAUNCH"; AGENTS/WEAPONS pages
  and the abilities help show `ab.airc` (EN/中文 气爆弹).
- **Measured** (`scratchpad/aircharge.js`, 9/9): it bursts on the body
  (z 30.51 for a body at 30), hurts, throws 6.0m straight back with a 0.7
  lift; the second charge flies and the third is refused; Aseed cannot fire
  one; Blast's old 'grenade' is refused; a crossbow pool inside the burst
  goes out; fired straight up it bursts on what is overhead. Range (pane,
  20 fps): a charge at your feet lifts you 4.61m where a jump reaches 2.06
  (the same integration loss as a jump: 5.0 / 2.3 at full frame rate); a
  pool 6m ahead goes out; no console errors. Not checked: a real two-browser
  match (the throw's slide as seen by the thrown player), and the knock's
  wall stop against real walls (same rays as TxF's tested shockwave).

## Aseed's G focus, X crossbow, and the T med kit (2026-12-05)

Jack: merge Aseed's X and G, hold X to switch bolts, G a new 4s boost; and a
healing system: the potion heals 60, T is a med kit for every agent.
- **AGENTS.aseed is `g:'focus', x:'bolt'`.** X tap equips `boltSlot()`
  (XBOW or SMOKE by `aseedBolt`); held `BOLT_HOLD_MS` (0.4s) it swaps, swaps
  the bolt in hand if one is out, and re-runs `configureTiles` so the X tile
  keeps the fire arrow icon (Jack) while its count and timer follow the
  loaded bolt. `agentHas` knows 'bolt' carries both slots. The
  server's bolt handlers and the two charge pools are unchanged.
- **Focus**: `FOCUS` in weapons.js and server.js (keep in step). The server
  owns the timers ('focus' answers {ms, readyIn} like 'zone'), the kill
  reward (`focusKill`, first line of `eliminate`, killer = `lastHitBy`
  within 10s) and `fHeard` (pushed from `noiseMade` for shots within 80m).
  Over-100 HP is flagged `focusOver` and taken off when the 4s end - only
  then, so test probes that set huge hp are left alone. The client does the
  feel: `currentCone` x0.5, ADS rate 18, speed x1.2, outlines
  (`MARK_FOCUS`, `focusSees` in effects.js; mates never) and the map
  (`onMapNow`). The HP bar is gold over max. Icon `assets/cd-focus.png`.
- **Med kit**: `MEDKIT` (rate 10/s, waitMs 3000). Client: hold T ->
  'medkit' {on}; while held `medOn()` walks you at 1.5 m/s, no sprint or
  jump, no ADS, `shoot()` returns, V/G/X are ignored; tile `#cdMed`
  (green while healing, a countdown while the 3s after a hit run). Server
  tick heals while `medOn`, live phase, under max, 3s after the last HP
  drop (`medLastHp`/`hurtAt`). The range heals locally. Camehra's KeyT is
  only used while his camera bot flies, where T does not start the kit.
- Checked: `scratchpad/focustest.js` (timers, refusal, Blast refused,
  heard at 30m not 100m, kill -> ready + 130 HP, back to 100 after, a kill
  outside focus nothing, med kit ~10/s, 3s wait after a hit, stops on
  release and at full, potion 60); missiontest (30 -> 90) and blasttest pass.
  Not checked in a browser (Jack's rule: only when he asks).

## The workshop restyle (2026-12-05)

Jack sent a picture of the home screen restyled ("a better color thats not so
plain"), then: "every page ... including the loading page" and "the lobby
should look exactly like the screenshot". Same layouts, a new finish
everywhere. Section "THE WORKSHOP RESTYLE" at the end of style.css owns it:
- **Amber/brass accent** (the `--ac*` tokens at the top of style.css, `--ac`
  #e8a33d); warm off-white text and warm panels/lines.
- **Brick red (`--go`) only for the main action on each screen**: PREPARE,
  RESUME / `.btn`, DONE, QUICK PLAY, `.mpl-go`, SELECT agent, the open
  language. Secondary buttons (COPY LINK, JOIN, see-weapon) are brass.
- **Every panel is a worn plate** (`--plate`: `--wear` blotches, `--grit`
  speckle, warm steel, a brass edge, square corners). The noise is SVG data
  URIs, no files. Selected rows get an amber wash over the plate.
- **Titles are worn slab** (Roboto Slab, `--f-title`, edges chipped by the
  `--chips` mask): home title, loading title, page titles, PAUSED, ARMORY,
  banners, PREPARE / QUICK PLAY.
- **Home, to the picture**: brass top bar with the open tab as a lit brass
  block, the CALLSIGN box a grey plate, the agent card's bars (`agentBars`,
  session.js: one row per V/G/X, icon and bar = how often it comes back,
  full at an 8s cooldown or less, from `agentKit`'s `cd`), the mode card's
  hazard strip and faint warning sign, the red PREPARE.
- **Loading page**: warm worn background, hazard bands top and bottom, the
  slab title, a striped amber bar in a brass track.
- **HUD**: health and ammo on faded plates with brass edges, amber labels.
- **The menu set** (world.js `menuSet`) is lit amber: wall lamps, haze, the
  roller door nearly shut with light under it, high grey windows, smoke
  drifting off the podium (`menuSetTick`). **The podium rings** (models.js)
  are amber outside and blue inside (`POD_AMBER`, `POD_BLUE`) with
  `toneMapped:false`: under ACES a bright pure colour washes to white.
  `BRAND` stays crimson (the operator's colour; the emblem is crimson too).
- Unchanged on purpose: state colours (crosshair, win/lose, health, hit marks,
  danger edges, team blue), the blueprint site plan, and the hidden agents'
  themes (`body.hid-*`), which still override all of it.
- Checked in the pane at 1376x768: loading, home, AGENTS, WEAPONS, settings,
  the multiplayer lobby, HUD, pause, armory, banners.
- **Sharper pass, same day** (Jack: "it looks like a childs work make it
  look more hard core more realistic and sharper"): the "SHARPER PASS"
  section after it in style.css overrides the tokens rather than deleting
  them. Out: the blotchy `--wear` dirt, the round slab title and its chipped
  speckle, chunky brass blocks, soft glows. In: near-black panels with a
  hairline edge and a faint top sheen (`--sheen`, `--plate`), a 2px amber
  line, titles in Teko with a steel gradient (`background-clip:text`, so the
  shadow is a `filter`, not `text-shadow`), a solid amber open tab with
  dark type, a clean red slab for the main action, a dark entry field for the
  callsign, a black loading page with a faint grid and a hairline bar.
  Podium rings are thin LED strips now (models.js).

## The sculpted operator (2026-12-05)

Jack: "Yes, rebuild him" (the menu operator, realistic), and chose a
sculpted body in code over a bought model. `makeOperator` (drawn.js) is the
one figure for the menu hero, other players and the range targets, so all
of them changed look; nothing about how they move, get hit or shoot did.

- **Helpers** before makeOperator: `opRBoxGeo` (rounded box, exact normals,
  optional bend for plates), `opLoftGeo` (rings of squared ellipses, seam
  normals welded), `opLimbGeo` (limb with a muscle swell), `opTextures`
  (canvas twill normal map for cloth, a worn colour map for kit).
- **Body**: lofted trunk, belt, neck and boot shafts; limbs with swell;
  gloves with fingers and knuckle guards; knee pads; boots with sole and
  laces; a plate carrier with straps, cummerbund, MOLLE, pouches, collar.
  Every `B()` box is now rounded. The per-agent heads and kit are unchanged.
- **`opMerge`** joins meshes per (container, material) at the end: about
  100 draw calls per figure became about 30, at ~23k triangles (was ~7k).
  Containers are the figure, each leg and the rifle, so walking, the rifle
  swap and TxF's thrust still work. Mirrored parts are turned back round.
- **阿希德's poncho** is a loft close over the shoulders now: the old open
  cone caught the menu's top light as a pale bib across the chest.
- Checked: every look on the menu podium, a practice start, no console
  errors. Not checked: a full multiplayer room's frame time.

## The VEX-9 submachine gun, and the rifle at 25 (2026-12-05)

- **Spread raised** (Jack: "add some spread to the smg"): hip 0.008 -> 0.018, aimed 0.003 -> 0.005 (weapons.js; spread is client-side, no server change).

Jack sent a photo of a suppressed 9mm SMG on a range bench: "add this weapon
... it has very small spread". He chose the name VEX-9 and ~900 rounds a
minute, then set the damage: rifle 25 (was 26), VEX-9 18.
- **Slot 6, a main, $200**, key 7 on the range. `WEAPONS[6]` (weapons.js) and
  `GUNS[6]` (server.js) must match: 18 a hit, `fireRate` 65 (923 rpm), 30 /
  150, reload 1.7s, range 140. `GUN_N` is 7; `PRICES`, `MAIN_SLOTS` and the
  client's `shopPrices` carry slot 6. Abilities are found by `findIndex`, so
  inserting it moved them all up one with no other change.
- **Spread**: 0.008 hip, 0.003 aimed (the rifle's hip is 0.2). Recoil 0.007.
- **Model** `drawVEX9` (drawn.js), to the photo: side-folding skeleton brace
  (a holed profile: top beam, strut, raked butt with a round hole and sling
  slot), flat-top upper with a full rail, slotted handguard with a low side
  rail and a ribbed vertical grip, folded flip-up irons, an 18cm suppressor
  on a QD mount, a micro red dot on a riser (an open tube you look through;
  `aimTop` is its centre, the game's dot sits in it), and a smoked
  see-through stick magazine with 9mm rounds stacked inside. Red fire mark
  on the selector.
- **Sound**: `'VEX-9'` in hud.js GUN, a soft suppressed cough.
- **Page**: `vex9` in pages.js WPN, strings `w.vex9` / `wp.vex9.d` (EN, 中文).
- Checked: `scratchpad/vex9test.js` (server in-process) - bought in slot 6,
  one round 100 -> 82, ten at once land one, three at 70ms all land, a rifle
  round 100 -> 75. Range: red dot centred in the tube at full ADS, 923 rpm,
  no console errors. Not checked: a real two-player match.


## Practice range carries 2 mains + 1 sidearm (2026-12-05)

Jack: "set the weapon for the target practice as hold 3 weapon only 2 main 1 side".
- weapons.js `practiceGuns` (starts RIFLE, SNIPER, PISTOL) is the range's loadout;
  `inventory()` and `canEquip()` use it, so number keys and the wheel only reach
  those three plus the blade. Abilities are unchanged.
- The Tab armory there stays free: a gun not carried shows TAKE IT and
  "replaces X"; clicking it (`practiceTake`) swaps out the same kind (the one in
  your hands, else the oldest), in the same slot. Caps are `MAX_MAIN`/`MAX_SIDE`.
- startPlay puts the first carried gun in your hands. The slot strip stays
  hidden on the range, as Jack asked earlier.

## 绿洲镇 lockdown starts in the cistern only (2026-12-05)

Jack: "its only when i enter the big room than the mission start not when i got
to that flour". server.js `hamkeInCistern` (map.mission.cistern, below
HAMKE.lowY): `hamkeTick` locks only once a live player is inside the cistern.
The store and the power plant no longer set it off. 哈姆克's HP still counts
everyone on the lower level, and the "everyone gone, he resets" check still
uses the whole lower level.

## Armor plates on F; the blade leaves F (2026-12-06)

Jack: armor in the weapon shop, "only be use to stack 100 armor on you", "$2 to
1 armor"; then "i dont want f to be close combat weapon ... i want to armor to
be f and using armor takes 1s". Settled one question at a time:
- **Plates of 25** at $2 a point ($50), up to **4 carried**. Sold in every
  shop: the duel Tab shop between rounds, the mission weapon stations, free on
  the range (and in a room's waiting phase). TxF gets none.
- **F puts one plate on: 1 s**, the gun can't fire meanwhile (`plating()`).
  Worn armor stops at **100**; F at 100 says ARMOR FULL.
- **Worn armor takes ALL of a hit first**, then health (server.js `soak`, used
  by every damage site: guns, melee, blasts, air burst, crossbow bolt, TxF /
  Haavk / 哈姆克 via txfHurt, Silvars' robots). **Falls and burning skip it.**
- **Die and armor and plates are gone** (`armorOff` in eliminate, and at a new
  match); live through a round and you keep them.
- Server `ARMOR` + `buyArmor` / `plate` events, `'armor'` messages
  `{a, n, money?, hit?, on?}`; client hud.js `ARMOR_C`, armor card in the
  armory, a blue ARMOR row under HEALTH, an F tile with the plate count.
- **The blade is no longer on F**: it sits on the end of the number keys and
  the wheel (4 with a full loadout; TxF's arc blades are his 4). The controls
  page shows F = armor plate.

## Blast's jump + dash goes further ON PURPOSE (2026-12-06)

A dash that ends in the air keeps its speed under air momentum, so jump + dash
covers more ground than a ground dash. Jack asked to cap it, then had it
reverted ("i like it before the fix"). Leave it as is.

## 信标 BEACON, the seventh agent (2026-12-06, PLAN-characters.md section 5)

G.T.I.'s spy, undercover as a Haavk engineer. Client `beacon.js` (after
aircharge.js); numbers in robots.js `BEACON` (shared with the server); look
`OP_LOOKS.beacon` in drawn.js, from Jack's sheets `信标.jpg` / `信标 模型.jpg`.
- **Passive, the slide**: the old parked slide, switched on for him only
  (`slideOn()`, weapons.js) with his own numbers, built like Aseed's roll
  (Jack: "should be quick"): 20 m/s easing out to 0.42 of it over 0.6s,
  7m (measured 6.96), then you are sprinting, longer downhill (`downMul`), Space during it keeps the speed.
- **V, the hook** (2 x 12s, 30m; a miss costs nothing). On an enemy the
  server pulls them 3.2m (never nearer than 1.6), bumps `tp`, staggers 0.5s
  (`shockUntil`); the victim slides there through the airKnock wrappers.
  On the range a target is only marked (the bots are never moved). On a
  surface: hold V to SWING while the line REELS YOU IN (`bcSwingStep`,
  loop.js hands over) - Jack: "pull hard and consistent throughout" and
  "the v should still swing also": a pendulum with full gravity whose rope
  shortens at `reel` 12 m/s the whole hold (measured: inward 11-12 m/s
  steady while the swing round the hook builds to 14), down to 1.6m, then
  you swing on the short line; WASD steers; release flies with your speed;
  4s max. The recall uses the straight pull (`pullSpeed` 17). Client movement under
  `MOVE.maxSpeed` (20). **It went through walls**: moveInSteps only pushes
  off walls between its steps and a frame's move is often one step, so it
  crept in every frame; `bcSwingStep` now calls `wallPush` after the move
  and at the new height, and speed into a wall is dropped. Checked: 0 frames
  inside a box in 20 swings, 0 frame-to-frame wall crossings in 44.
  **Jump on the rope** (Jack, 2026-12-07: jumping off the ground should
  "increase the pull by a bit"): Space while on the ground during a V
  swing is a normal jump and sets your speed along the rope to `reel` +
  `jumpPull` (4) - added to the reel, or the rope just takes it back.
  Measured: 8.7m closed in 0.6s against 7.2m without (~20% more). In the
  air Space does nothing on the rope.
- **G, the stun bomb**: a server grenade with `stun` (snapshot flag 16),
  1.5s fuse, 6m with line of sight, 30 to enemies, 2.5s `daze` to everyone
  caught, him too. Dazed: half speed, no sprint/jump/abilities (server
  `DAZE_BLOCK`), blur, shake, a wandering aim, ringing.
- **X, the beacon**: a robot of kind `beacon` (wire `b`), 60 HP, enemies can
  shoot it, broken past 40m (`stepBeacon`) or when he dies. X plants (a
  new one replaces the old), tap PULLS you back to it (Jack: "pull you back
  not teleport") - the V pull aimed at the beacon (`bc.swing.recall`), a
  wall in the way stops you there; the server only times it (5s between)
  and shows it, no `tp`. **No light** (Jack: "no light effect just rope
  pull"): only the plain cable from his wrist to the beacon, for everyone;
  no columns, rings or screen flash. Hold 0.45s picks up.
  **Two recalls a beacon** (Jack, 2026-12-07: "you can only recall twice";
  `BEACON.beacon.recalls`): the second uses it up - the server drops the
  robot (`bpick` fx), the client toasts `beacon.spent`, and X plants a new
  one with two fresh recalls. The tile counts the recalls left.
  Checked: range (1st keeps it, 2nd removes it, 3rd does nothing) and a
  probe match (server removes it after the 2nd `brecall`).
  **It lasts 30s, then a 15s cooldown** (Jack, 2026-12-07; `lifeMs`,
  `cdMs`): `stepBeacon` ages it and ends it `expired` (toast
  `beacon.expired`); however it goes - expired, used up, picked up, shot,
  leash, death - the next plant waits `cdMs` (server `p.bPlantAt`, sent as
  `plant` in `beacon` and `bgone`; the client starts its own when its
  beacon vanishes). The tile shows the seconds left while it is out.
  Checked: range and a probe match (pick -> plant refused 15s -> plant ->
  expired at 30s with `bgone`).
- Checked: range - plant, recall, pick-up, stun daze, swing; match (two
  probe clients) - recall to the beacon, hook pull 7.8m to 4.6m with
  `bhooked`, bomb 100 to 70 HP and both dazed. Not checked: a real
  two-person match by hand, the feel of the swing at speed.

## Beacon: WASD steers the V swing (2026-12-07)

Jack: "if i press left key, a when swinging on the wall i would swing more to
the left". beacon.js bcSwingStep (the swing, not the recall): WASD now pushes at
`BEACON.hook.swingSteer` 20 (robots.js; was `steer` 7, which the recall keeps),
and only the part ACROSS the rope counts. Measured on the range: holding A
swings you 1.5m left on the way in (D the same to the right); on the short line
at the hook the pendulum brings you back under it.

## 绿洲镇: climb walls, roofs and ledges (2026-12-07)

Jack: "a lot of room and places does not allow me to climb help me fix that in
oasis town"; chose "both" (higher reach + land on ledges). loop.js findLedge:
- **Reach per map**: `climbMax` in maps.js (绿洲镇 4.25: its walls and roofs
  are 3-4m, a roof's parapet top 4.1m); other maps keep CLIMB.maxRise 2.7.
  A taller pull-up takes a little longer (`climbDur`, ~0.5s at 4m).
- **The lip is searched along the reach** (three probes), not only at its far
  end: a 0.4m parapet is thinner than the reach, so the old probe landed past
  it on the roof and the parapet then refused the climb "across the way".
- **Landing on the lip itself** when the spot past it is taken (a ledge
  against a wall): `rayRectEnter` + `landClear(onLip)`, a body in from the edge,
  if the whole body fits there.
- Scan of the town level (every wall face, 3 points each): climbable faces
  308 -> 916; walls over 2.7m: 76 of 101 now climbable. Real climbs through
  movePlayer: 10.6 -> 14.7 (over a parapet), 10.6 -> 13.9 (roof).

## Beacon: swing on a fixed rope, Space reels in (2026-12-07)

Jack: "i want the pull to be lesser and more swing ... if i press w i will swing
to the front"; chose: reel ONLY while Space is held; A left, D right. beacon.js
bcSwingStep: `S.len` shrinks by `reel` only while `keys['Space']`; otherwise
the rope keeps its length and you swing on it, WASD steering at swingSteer 20.
Space on the ground still jumps with `jumpPull`. Measured (rope 11.9m, 2s):
no keys swings you under and up the far side; W carries you 4.6m further on and
higher; D 9.9m right; Space reels the rope to 1.6m.

## Beacon: A/D circle the hook (2026-12-07)

Jack: "when i hook on the wall i can swing a circle around it"; chose "A/D
orbits". beacon.js bcSwingStep: holding A or D (with you more than 0.6m out
from under the hook) drives you round it at `BEACON.hook.orbit` 10 m/s
(`orbitAcc` 30), A to your left, D to your right, the way round fixed when the
key goes down (`S.orbitSgn`). While circling gravity is cancelled and the rope
pulls you IN, not up, so your height stays. W/S still swing you on and back;
Space still reels in. Measured: 6m out, 351 degrees in 3.8s at a steady height.
The swing still ends at swingMs (4s).
- **Faster (2026-12-07, Jack: "make the swing faster")**: orbit 10 -> 15 m/s
  (orbitAcc 30 -> 45), WASD swing steering 20 -> 30. Still under the rope's
  maxSpeed 18 (the server's bound is 20).
- **Stronger and faster (2026-12-10, Jack: "make the swing for kage v
  stronger and faster")**: swingSteer 30 -> 42, orbit 15 -> 20 m/s (orbitAcc
  45 -> 65), and the swing's own cap is the new `swingMax` 24 (was maxSpeed
  18; the recall and the right-click pull keep theirs). Under the 26 m/s
  server.js allows while `hookFastUntil` runs (set on every surface hook).
  Measured with no geometry in the way, 2s from rest under a hook 11m up:
  W swing peak 18 -> 24 m/s, 25.7 -> 31.2m, 15 m/s reached 0.82 -> 0.62s;
  A/D circling peak 15 -> 20, 27.6 -> 37.0m. A free drop with no key is
  gravity alone and unchanged (16.4). 32 random swings on the real map at
  the new speeds: 0 frames inside geometry. Not checked: a real match.

## Beacon: V stays HOLD (2026-12-07)

A press-to-toggle V was tried and reverted at Jack's word ("nvm redo it"): hold
V to stay on the rope, let go to fly off. The ability text (EN + 中文)
describes the current swing: W/S on and back, A/D circle, Space reels.
- **Right-click reels, not Space (2026-12-07)**: Jack: "since i cant aim when
  swinging the right click should be the pull". beacon.js `bc.rmb` (right
  button held) drives the reel; input.js ignores right-click on the rope (no
  ADS, no blade charge). Space on the ground still jumps with jumpPull.
- **Right-click pulls STRAIGHT to the hook (2026-12-07)**: Jack: "i dont want
  to get pulled down, directly pulled to the point of v". Holding right-click
  on the rope now runs the recall's straight pull (pullSpeed 17) with NO
  gravity and sideways/falling drift damped 4x faster; at the hook you hang
  there; let go and you swing on the rope from where you are. Measured: 14.9m
  to the hook in ~1s, still in line (0 m off); thrown in falling at 8 m/s,
  0.37m off the line and 0.26m of drop before it straightened.

## 绿洲镇: the cistern's doors slam on the lockdown (2026-12-07)

Jack: "the moment i enter the big room, there would be a door that shut behind
me and all other entrance would be shut too". The cistern has three ways in:
the store doorway, the power-plant doorway and the vault door (already shut by
the lockdown). New `cistdoor` boxes fill the other two (scratchpad/oasis.js,
regenerated into maps.js; the generator now also writes `climbMax`).
- server.js: `m.cdoors`, open at the run's start, `hamkeShut` on hamkeLock,
  `hamkeOpen` in hamkeDoors (beaten or reset); duel rooms have them open.
- mission.js: ribbed steel shutters with hazard chevrons, up in the lintel
  from the start, slam down (alarm) for the lockdown, rise over 1.5s after.

## 绿洲镇: the caravanserai gets a second floor and a roof (2026-12-07)
Jack: "this room should have a second flour and a roof". Chose: a floor over
the whole court at the top walk's height (4.4m), and the court's stair up
through a stairwell plus a ladder through a roof hatch. In
`scratchpad/oasis.js` (market quarter, K): court slab 4.1..4.4 minus the
stair's well (handrails on its open sides); a storey of mud walls 4.4..7.8
with 1.2m windows (sill 5.4, head 6.6) replacing the old parapet; roof slab
7.8..8.1 with a hatch over a pier ladder (maps.js x -39, z -73.5) and a
parapet 8.1..8.9; ceiling lights under both floors; sacks, pallets and drums
upstairs. Tested: the stair reaches 4.4, the ladder reaches the roof (8.1).

## 绿洲镇: fuse 1 moved to the square (2026-12-07)
Jack, with a screenshot of the square's terrace: "move fuse 1 to here". Fuse 1
now stands in the open on the terrace (TERR 13.9) between the fountain and the
café tables: generator (-2.5, 0.5), maps.js (-23.5, -1.5). It was in the old
town's alley north-east of the square. scratchpad/oasis.js MISSION.fuses.

## Picking 绿洲镇 put you in the 发电站 (fixed 2026-12-07)
Jack: "when i choose oasis town and enter the game its the power station map".
Causes, all fixed:
- server.js `roomFor`: a seat held from an earlier game (parked by tok, kept
  MATCH.rejoinMs) won over everything, even the room code you were sent to.
  Now the code comes first; a held seat comes back only on a quick join of
  the same mode AND map.
- Quick join with no code ignored the map and made rooms on the server
  default ('works'). The client now sends `auth.map` (party map, else
  pickedMap); quick join matches it and makes the room on it.
- The party kept the map from when it first connected: the main menu's map
  card and reopening the lobby now send `psettings` (the leader's pick).
Tested on a spare server: leave a works mission, quick-join oasis -> oasis
(the old code put you back in works).

## The kits of 影 KAGE and 信标 BEACON swapped (2026-12-07)
Jack: "switch the ability kit bonded to kage and beacon". Chose: swap in the
game now, passives too. The built agent is now **KAGE**, id `kage`
(weapons.js AGENTS, server.js AGENT_IDS and the agent checks, beacon.js
BC_ME, input.js/loop.js slide, session.js/pages.js kit tables, i18n
`kage.passive` / `kage.kit`). The code keeps the BEACON / beacon.js /
robot kind 'beacon' names: X is still a beacon. A saved `cx.agent` of
'beacon' loads as 'kage'. His look (drawn.js `kage`, from Kage.jpg / Kage
tripo sheet.jpg): faceted black hood over a helmet, dark ear cups and band,
red goggles, faceted mask, high collar lit red, plate carrier with a red
light bar, grenade and light sticks, red shoulder marks, black pack, elbow
pads and forearm guards, right-thigh drop holster. BEACON is planned again
with Kage's old kit (PLAN-characters.md section 5); his look code stays
under 'beacon' in drawn.js.

## 影's hook: the right-click pull keeps the swing (2026-12-07)
Jack: "when i pull while swinging it should be swing and pull happening at
the same time". The right-click pull is no longer a straight line to the
hook. beacon.js bcSwingStep: right-click held (`reeling`) shortens the rope
at BEACON.hook.reel (12 m/s) inside the normal pendulum, with gravity off
while reeling (no drop), so what carries you round the hook is kept and grows
as the rope shortens; WASD steer and A/D circling still work. The recall (X)
keeps its own straight pull. Tested by simulation: moving sideways at 8 m/s,
holding right-click closed 14.1 m to 2.2 m in 1 s while still swinging round
(no right-click: the rope held 14.1 m); circling with D while pulling also
closes in.
- **Stronger pull (2026-12-07)**: Jack: "make the pulling up stronger".
  BEACON.hook.reel 12 -> 17 m/s (robots.js; the rope's speed cap stays
  maxSpeed 18, under the server's 20). Tested: straight up a 17 m rope in
  about 1 s (was 12 m), and a sideways swing still swings while it closes.
- **Momentum into the pull (2026-12-07)**: Jack: "sliding and using the v
  should make me pull faster, basically similar to blast, the momentum
  builds up". beacon.js: a surface hook stores `carry` (your speed then) and
  ends the slide; holding right-click starts the reel at max(reel 17, carry +
  carryAdd 3) and builds it by reelAcc 4 m/s/s up to fastMax 26 (robots.js
  BEACON.hook). The swing's speed cap rises with it and eases back 10 m/s/s
  after you let go. server.js: a surface hook sets p.hookFastUntil (swingMs +
  1.5 s, cut to 1.5 s on bhookoff); vetMove then allows fastMax horizontally
  and fastMax + 1 up. Tested: 26.9 m rope, standing pull 1.28 s (19 m/s at
  0.5 s); from a 20 m/s slide 0.98 s (26 m/s at 0.5 s). vetMove harness: 26 m/s
  for 1 s kept in full while hooked, cut to 20 when not.
- **The pull only shortens the rope (2026-12-07, replaces the two notes
  above)**: Jack: "the pull is a bit too strong, i dont want the pull to
  affect the swing, like the pull is only suppose to make the swing lesser of
  a radius". beacon.js: the swing runs exactly as without right-click
  (gravity on, its own speed), then you are moved in along the rope by
  BEACON.hook.reel = 8 m/s; the velocity is not touched, so the pull adds no
  speed. reelAcc and carryAdd are gone. Kept: the hook ends a slide, and the
  speed you hook with (`carry`, up to fastMax 26) is the swing's cap at first,
  easing down 4 m/s/s to maxSpeed 18; the server's hookFastUntil allowance
  stays. Tested: swinging sideways at 8 m/s, with or without right-click the
  speed is the same (8.7 / 10.3-10.5 / 11.7-12.3 m/s) while right-click
  shortens the rope 14.1 -> 6.1 m in 1 s.
- **The pull only with no movement key (2026-12-07)**: Jack: "the right click
  pull is only suppose to work when i am not pressing any movement key".
  beacon.js `reeling` also needs W, A, S and D all up. Tested: 1 s of
  right-click shortens a 14.1 m rope to 6.1 m with no key, and leaves it at
  14.1 m with W or D held.
- **Ceiling hook: no drop (2026-12-07)**: Jack: "if the v is shot on the
  ceiling, the top, no drop at all" (chose: hold your height). beacon.js
  bcHookTrace marks `ceil` when the face hit looks down (world normal y <
  -0.7); the swing then has no gravity, any rise or fall dies away
  (exp(-6 dt)), and WASD steering is kept level. Right-click still draws you
  up the rope. Tested: the trace marks 3 slab undersides (4.1-4.7 m) as
  ceilings and a flat aim as not; on a ceiling hook you never go below your
  start height with no key, W, D or right-click (a wall hook drops ~4 m).
- **The straight right-click pull is back (2026-12-07, replaces "the pull
  only shortens the rope")**: Jack: "you might have missed out the direct
  right click pull", then "Yes, bring it back". It was lost when "swing and
  pull at the same time" REPLACED it instead of living beside it. Now in
  beacon.js: right-click with NO W/A/S/D held = `straight` (the recall's
  branch: no gravity, drift across the line damped x4, up to pullSpeed 17,
  stops at `near`); any movement key held = the plain swing, no pull. The
  in-swing reel is removed. Ability text (EN/中文) updated. Tested: 14.1 m
  rope, moving sideways at 8 m/s: right-click alone reaches the hook in ~1 s,
  never below start height, at most 0.39 m off the straight line; with W
  held the rope stays 14.1 m and you swing.
- **Slide momentum and the 16 m/s jump back (2026-12-07)**: Jack: "Yes, bring
  both back". beacon.js straight pull: target speed `ps` = pullSpeed 17, or,
  if you hooked carrying more (`carry`, e.g. a slide), carry + carryAdd 3,
  then + buildAcc 4 m/s/s while held, up to fastMax 26 (the swing cap S.fast
  is raised with it; letting go of right-click keeps the built speed for the
  next press). A standing pull stays 17 (his "too strong" note). Space on the
  ground pushes you along the rope at jumpSpeed 16 (robots.js; `reel` and
  `jumpPull` are gone). Measured on a 26.9 m rope, before -> after: standing
  1.58 s / 17 m/s -> same; from a 20 m/s slide 1.47 s / 17 m/s at 0.5 s ->
  1.02 s / 24.9 m/s (top 26), no drop; the jump 11.9 -> 15.8 m/s along the rope.

## Arrow-key look and the 5 supply wheel (2026-12-07)

Jack: "a choice in the setting to choose ... the four direction key, home
pgup pg down end ... shoot with F and aim with /, and also ... a supply key
bond to 5, hold than it will have a circle, you can choose the heal or armor
from there instead".
- **LOOK WITH** (GAMEPLAY settings, `SETTINGS.lookKeys`, default MOUSE). On
  ARROW KEYS: the arrows turn the view (`keyLook`, loop.js: `KEYLOOK` 2.4
  rad/s yaw, 1.6 pitch, x SENSITIVITY, slowed by ADS like the mouse); Home /
  End / PgUp / PgDn count too (his keyboard prints them on the arrows). F
  fires and / aims (`btnDown`/`btnUp`, input.js: the old mousedown/mouseup
  bodies, so a key press is exactly a click; / also sets `bc.rmb` for
  影's rope pull). The mouse still works in that mode. MOUSE mode: F and /
  do nothing. The view holds while the settings panel is open (its rows use
  the arrows).
- **The supply wheel** (supply.js, before loop.js): hold 5, point with the
  mouse (counts add up, 18 dead zone) or the arrows, let go to use; nothing
  picked = cancelled. MED KIT up, POTION left, ARMOR PLATE right; icons are
  the HUD tiles' own SVGs. The view and the guns hold while it is open.
  **T, B and F are freed**: everything is on the wheel (tiles and armory
  cards say 5). 5 no longer selects a weapon (controls page: 1-4).
- **The wheel's med kit heals until full** (`medAuto`): loop.js lets go at
  max HP; shooting, G/X/V (the ability still goes) or opening the wheel stop
  it. Camehra's T (camera bot) is untouched.
- Checked in the browser (scripted): arrows turn 1.2 / 0.8 rad in 0.5 s; F
  and / fire and aim only in arrow mode; wheel picks by arrows and by mouse
  direction; med heals then stops at 100; fire, reopening stop it; potion
  and plate used from the wheel; T and B do nothing. No console errors.
  Not checked: a real match (the server sees the same `medkit` events as T
  sent), and by hand with a locked pointer.

## 曼巴 MAMBA (2026-12-22)

Jack's agent, PLAN-characters.md section 12. Numbers: robots.js `MAMBA`
(client and server). Client: `mamba.js` (after beacon.js). Look: drawn.js
`OP_LOOKS.mamba`, `mambaLeg`. Text: i18n `ab.sticky/mboost/msmoke/sting`.

- **Passive** `mbHangStep` (loop.js movePlayer): Shift by a wall in the air,
  2 s in all until he lands; Space leaps off. Sends fall flag 2.
- **V** `mboost` arms the next jump (V again disarms); `mbJumped` raises
  only its height (any direction, by the movement keys), but off a wall he hangs on it
  goes along the look; 2 charges, and each one's cooldown runs from the jump. The fall counts from no
  higher than the take-off (`mbFallPeak`; server `trackFall`, `p.boostY`).
- **G** `msmoke`: a canister in the grenade list with `giddy`; its cloud is
  his own (`room.giddy`, `mbCloud`), not Aseed's smoke.
- **X** the sting gun (slot `STING`): `mb.kind` is the loaded dart, heal and
  poison counted apart. F injects, B in arrow-key mode. Soldiers and bosses
  take the poison's damage only; on the range so do the targets, which are
  never moved.
- **His own poison** also gives a rush while it runs (`mbRush`,
  `MAMBA.sting.self`): run speed, jump (every jump, V and wall leaps too)
  and how fast the sights come up. Client side; the server's move limits
  (20 m/s, 21 m/s up) already allow it. No fire rate, recoil or damage.
- **Poisoned = 20% more damage** (`MAMBA.sting.hurtMul`): server
  `poisonMul` in `soak` and in the burn tick; the poison's own ticks and
  falls are not raised, soldiers and bosses are left out.
- `mbStingFacts` lives in weapons.js because session.js reads it as it loads.
- hud.js `updateHUD`: its magazine-bar local is `magFill`; it was `mb` and
  hid mamba.js's `mb`.
- Checks: `node scratchpad/mambatest.js poison|self|smoke|jump|mission`
  (the real server). The client was run in Node with a stubbed page and a
  newer three.js; it has not been played in a browser.

## 深蓝 SINEVA (2026-12-25)

Jack's agent, PLAN-characters.md section 6. Numbers: robots.js `SINEVA`
(client and server; `sinevaWallRects` gives the wall's boxes to both).
Client: `sineva.js` (state `sva`). Look: drawn.js `OP_LOOKS.sineva`,
`sinevaLeg`; shared materials and gear models are in sineva.js (`SVM`,
`makeSvWallHalf`, `makeSvShield`, `makeSvGear`). Text: i18n
`ab.athlete/sshield/swall/srage`; live numbers `svFacts` (weapons.js).

- **Passive**: `svSpeed`, `svJumpMul`, `svAimRate`, asked by loop.js.
- **V** `sshield`: the server's `svTake` takes damage off the shield inside
  `soak` and the burn tick. The 30 s run from when it breaks.
- **G** `swall`: a tap or a hold is decided in sineva.js (250 ms). Thrown, it
  is a grenade with `wallGear`; the walls live in `room.walls`, and the
  client gets the full list (`swalls`) on every change. Halves are colliders
  plus one plain ray box each (`userData.svWall`). Held, it is `scharge`;
  the server takes hits from in front off `svCh.hp` (`svFront`).
- **X** `srage`: the right button goes through `btnDown`/`btnUp` wrappers
  (tap = gun strike, held = aim); C is the kick while it runs (`svKickKey`,
  asked by input.js before crouch/slide; Jack, 2026-12-25). `svBlow` on the server picks the target.
- **Snapshot**: player bits 16 shield, 32 rage, 64 charging; arrow bit 128.
- `daze` with `soft:1` skips 影's white flash (beacon.js `onBDaze`).
- shoot() is untouched: it is wrapped only to stop it while both hands are
  busy and to wear his own wall on the range.
- Checks: `node scratchpad/sinevatest.js shield|wall|charge|rage|blows|mission|cross`
  (the real server). The client was run in Node with a stubbed page; it has
  not been played in a browser.

## 信标 BEACON (2026-12-25)

Jack's agent with 影's old plan, PLAN-characters.md section 5. Agent id
`beacon`. **Names:** `BEACON` / beacon.js / `bc*` are 影 KAGE's kit; 信标's are
`GHOST` (robots.js, client and server), `ghost.js` (after mamba.js), `gh*` and
the server's `ghost*`. Look: drawn.js `OP_LOOKS.beacon`. Text: i18n
`ab.quiet/gsmoke/gcloak/gspikes`. weapons.js no longer turns a saved `beacon`
into `kage`.

- **Passive**: loop.js passes `GHOST.stepRef` to `Sfx.step` for his remote steps.
- **V** `gsmoke`: a grenade with `plain` (snapshot arrow bit 64), its own cloud
  (`ghCloud`); also hides from 德穆兰's brackets (`dmInSmoke`).
- **G** `gcloak`: `p.gCloakUntil`, player snapshot flag bit 8. The packet guard
  (`socket.use`) ends it on anything in `REVEALS`; a NEW ability event must be
  added to `SHOCK_BLOCK` to count. `ghostHid` is what soldiers and bosses ask;
  `robotWorld.enemies(id)` leaves him out, `enemies(id, true)` (blasts) does not.
  Client: `ghSeen` hides the body past 5 m, `ghDress` swaps its materials for
  the shimmer and back.
- **X** `gspike`: `spikeCone` (robots.js, shared) at chest, head and legs, walls
  by `ghostOpen`. `t.gSpike` bleeds in `ghostTick`, straight off health, never
  below 1. H (`ghKey`, before `missionKey`) sends `gpluck`; the server counts 3s.
- Everything is cleared through `mambaClear` -> `ghostClear`.
- Gear pages: a `WPN` entry may carry its own `w` instead of a weapon slot.
- Checks: `node scratchpad/ghosttest.js smoke|cloak|spike|pluck|clear|mission`
  (the real server). The client was run in Node with a stubbed page and a
  stand-in for three.js; it has not been seen or played in a browser.

## 典狱长 WARDEN (2026-12-25)

Jack's agent, PLAN-characters.md section 11, id `warden`. Numbers: robots.js
`WARDEN` (client and server). Client: `warden.js` (after mamba.js; its state
is `wd`). Look: drawn.js `OP_LOOKS.warden` and the `L === 'warden'` blocks
(head and kit, leg, arms); `wdPatchTex` is the G.T.I. patch. Text: i18n
`ab.grip/collar/rage/light`; its numbers `wdFacts` in weapons.js.

- **Passive** server `wardenTake` / `wardenOut` inside `soak` (which now takes
  the attacker and whether it was a blade), and in the burn tick and falls.
  Close = the attacker within `grip.near`. `wardenGrip` slows whoever his gun
  or blade hit. On the range only his falls are reduced: nothing else hits him.
- **V** `wcollar`: `room.collars`, flown by `wardenTick`; the client draws its
  own copy at once and drops it on `wcend`. It bends a little toward an enemy
  near its line (`wardenSteer`, `collar.track`; `wcturn` tells the clients;
  not toward 信标 unseen or anyone behind a wall), and wherever it breaks it
  shocks other enemies in the open within `collar.shock.radius` (Jack,
  2026-12-25). Whoever wears it takes the 30 only, not the shock as well.
- **G** `wrage`: 1.3x speed (`wdSpeedMul`), damage, resistance and fire rate.
  The guns' own numbers are untouched: `shoot()` and the server's rate limit
  divide the gap by 1.3 for him only, while it runs.
- **X** slot `SEARCH`, lit the moment it is out; X or any other weapon puts it
  out and starts the cooldown. The server burns (`wardenCone` + a clear line to
  chest or head); the client works out who shows through walls (`wdLit`, in
  effects.js `updateMarks`), for him only. Jack, 2026-12-25: cover saves you
  from the burn, not from being seen.
- `wbeam` carries his pitch while lit, because snapshots do not.
- Soldiers, bosses and the range's targets take damage only, never slowed.
- The searchlight's model is Blast's old projector restyled
  (`drawSearchlight`); `drawAirCharge` is gone from aircharge.js.
- Checks: `node scratchpad/wardentest.js grip|collar|rage|light|mission` (the
  real server). The client was run in Node with a stubbed page and a newer
  three.js; it has not been played in a browser.

## 加尼耶 GARNIER, the engineer (2026-12-25)

Jack's agent, PLAN-characters.md section 10. Numbers and rules: robots.js
`GARN` (server and range). Client: `garnier.js` (after mamba.js). Look:
drawn.js `OP_LOOKS.garnier`, `garnierBody` / `garnierLeg` / `garnierArms`; the
coat's skirt hangs from the legs so it moves with them. Text: i18n
`ab.gfix/gflare/gemp/gtank`.

- All he puts out are robots: `flare` f, `emp` e, `tank` t, `shell` h on the
  wire. The rules ask the room for `W.mark`, `W.emp`, `W.round`, `W.blast`:
  `robotWorld` (server.js) and the wrapped `localRobotWorld` (garnier.js).
- **EMP**: a player gets `p.empUntil` (the socket gate beside the daze, same
  `DAZE_BLOCK` list; a new ability event must be added to `SHOCK_BLOCK`); a
  robot gets `r.empUntil` and `stepRobots` skips it. Soldiers and bosses take
  the damage only.
- **战车**: `gdrive` ~20 times a second fills `r.cmd`; none for 0.5 s and it
  stops. The camera comes through the wrapped `missileCamera`; input.js and
  loop.js ask `gnDriving()`. Its cooldown starts in `gone`.
- `gnFacts` lives in weapons.js because session.js reads it as it loads.
- Checks: `node scratchpad/garniertest.js flare|mine|drive|guns|life|mission`
  (the real server). The client was run in Node with a stubbed page and a
  newer three.js; it has not been played in a browser.

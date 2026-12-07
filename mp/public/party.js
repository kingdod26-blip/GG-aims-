/* =============================================================
   Elite Force — party.js  (unnumbered: after pages.js, before mission.js)

   THE MULTIPLAYER LOBBY (Jack, 2026-12-03; PLAN-multiplayer-lobby.md).
   Three panes in #lobby:
   - MAIN: your party on the podium (you and one friend), + INVITE (party
     code and COPY LINK; or type a friend's code), one big QUICK PLAY.
     In a party of two, QUICK PLAY is a READY: the search starts when both
     are ready.
   - SEARCH: the timer at the top, your party still on the podium, CANCEL,
     and CREATE ROOM top-right.
   - CREATE: pick the map and the mode, CREATE ROOM; JOIN BY CODE; the open
     rooms list.
   The party lives on the server's `/party` namespace (server.js Parties).
   When it is told a room (`pgo`) every member joins it the usual way
   (joinRoom -> startPlay('mp')), so the match code is untouched. The party
   socket stays up through the match, so you come back to the lobby still
   together. Without a party connection (an old server, or offline) the
   buttons fall back to joining a room on your own.

   Nothing runs at load but definitions and button wiring. openLobby calls
   partyOpen; the menu branch of loop() calls lobbyFrame.
   ============================================================= */
const PT = {
  s: null, view: null, pane: 'main', skew: 0,
  url: (() => { try { return (new URLSearchParams(location.search).get('party') || '').toUpperCase() || null; } catch (e) { return null; } })(),
  friend: null, friendAgent: null,
  mode: 'duel',
};
const MP_MODES = [{ id: 'duel', name: 'mp.duel', sub: 'mp.duelsub' }, { id: 'mission', name: 'mp.mission', sub: 'mp.missionsub' }];
const byIdP = id => document.getElementById(id);
function partyName(){ try { return (typeof callsignName === 'function' ? callsignName() : '') || 'Player'; } catch (e) { return 'Player'; } }
function partyOn(){ return !!(PT.s && PT.s.connected && PT.view); }
function partyMe(){ return PT.view && PT.s ? PT.view.members.find(m => m.id === PT.s.id) : null; }
function partyMate(){ return PT.view && PT.s ? PT.view.members.find(m => m.id !== PT.s.id) : null; }

/* ---------- the connection ---------- */
function partyOpen(){
  setPane('main');
  if (PT.s){ if (PT.s.connected){ PT.s.emit('pinfo', { name: partyName(), agent: myAgent }); partySettings(); } return; }   // and the map picked on the menu since (2026-12-07)
  if (typeof io !== 'function') return;
  const o = { forceNew: true };
  PT.s = MP_SERVER ? io(MP_SERVER + '/party', o) : io('/party', o);
  PT.s.on('connect', () => { PT.s.emit('hello', { name: partyName(), agent: myAgent, map: pickedMap, join: PT.url }); PT.url = null; });
  PT.s.on('disconnect', () => { PT.view = null; partyRender(); });
  PT.s.on('party', v => { PT.view = v; PT.skew = (v.now || Date.now()) - Date.now(); partyRender(); });
  PT.s.on('perr', d => lobbySay((d && d.msg) || ''));
  PT.s.on('pgo', d => { if (!d || !d.room) return; lobbySay(''); joinRoom(d.room); });
}
/* Someone picked a room (created, typed or from the list): the party goes. */
function partyGoto(id){
  if (partyOn()) PT.s.emit('pgoto', id);
  else joinRoom(id);
}

/* ---------- the panes ---------- */
function setPane(p){
  PT.pane = p;
  const root = document.querySelector('#lobby .mpl'); if (root) root.dataset.pane = p;
  const kick = byIdP('mplKick');
  if (kick) kick.textContent = t(p === 'search' ? 'mp.search' : 'mp.kick');
}
function partyRender(){
  const v = PT.view, me = partyMe(), mate = partyMate();
  byIdP('partyCode').textContent = v ? v.code : '-----';
  byIdP('partyCount').textContent = (v ? v.members.length : 1) + ' / ' + ((v && v.max) || 2);
  byIdP('partyLeave').style.display = mate ? '' : 'none';
  byIdP('slot2').classList.toggle('on', !!mate);
  /* searching follows the server: both of you see it start and stop together */
  if (v && v.searching && PT.pane !== 'search') setPane('search');
  else if (v && !v.searching && PT.pane === 'search') setPane('main');
  const btn = byIdP('quickBtn'), st = byIdP('playStatus');
  if (mate && me){
    btn.textContent = me.ready ? t('mp.cancelready') : t('lobby.quick');
    btn.classList.toggle('ready', !!me.ready);
    st.textContent = me.ready ? t('mp.waitpartner') : mate.ready ? t('mp.partnerready') : t('mp.bothready');
  } else { btn.textContent = t('lobby.quick'); btn.classList.remove('ready'); st.textContent = ''; }
  partyFriendModel(mate ? mate.agent : null);
  renderCards();
}

/* ---------- the cards: MODE and MAP (the leader's), AGENT (your own) ---------- */
function partyLeader(){ return !PT.view || !PT.s || PT.view.leader === PT.s.id; }
function renderCards(){
  const v = PT.view, lead = partyLeader();
  const mode = MP_MODES.find(m => m.id === ((v && v.mode) || PT.mode)) || MP_MODES[0];
  const mapId = (v && v.map) || pickedMap;
  byIdP('mpMode').textContent = t(mode.name);
  byIdP('mpModeSub').textContent = lead ? t(mode.sub) : t('mp.byleader');
  byIdP('mpMap').textContent = (MAPS[mapId] && MAPS[mapId].name) || mapId;
  byIdP('mpMapSub').textContent = lead ? t('mp.tapchange') : t('mp.byleader');
  byIdP('mpAgent').textContent = ((AGENTS[myAgent] || AGENTS.aseed).name);
  byIdP('mpAgentSub').textContent = t(myAgent + '.kit');
  byIdP('mpCardMode').classList.toggle('locked', !lead); byIdP('mpCardMap').classList.toggle('locked', !lead);
}
const partySettings = () => { if (partyOn()) PT.s.emit('psettings', { mode: PT.mode, map: pickedMap }); };
byIdP('mpCardMode').onclick = () => {
  if (!partyLeader()) return;
  /* Duel, or Mission: teams of two (2026-12-03) */
  const next = MP_MODES[(MP_MODES.findIndex(m => m.id === PT.mode) + 1) % MP_MODES.length];
  if (next.off){ lobbySay(t(next.name) + ': ' + t(next.sub)); Sfx.swap(); return; }
  PT.mode = next.id; Sfx.swap(); renderCards(); partySettings();
};
byIdP('mpCardMap').onclick = () => {
  if (!partyLeader() || MAP_IDS.length < 2) return;
  byId('cardMap').onclick();                 // the main menu's map card: same choice, same remembered value, same build
  renderCards(); partySettings();
};
byIdP('mpCardAgent').onclick = () => {
  const ids = agentIds(), i = ids.indexOf(myAgent);
  myAgent = ids[(i + 1) % ids.length];
  try { localStorage.setItem('cx.agent', myAgent); } catch (e) {}
  setHeroLook(myAgent); renderLobbyCards(); Sfx.swap(); renderCards();
  if (partyOn()) PT.s.emit('pinfo', { name: partyName(), agent: myAgent });
};

/* ---------- the two podiums ---------- */
/* In the lobby your podium moves left and a second stands on the right for
   the friend, with + INVITE over it while it is empty (Jack, 2026-12-03:
   "under the second player there should be another platform"). Both a
   little smaller so they fit side by side. Back on the home screen the one
   podium returns to the middle. */
const POD = { x: 1.05, s: 0.54, home: 0.82, back: 2.7, up: 0.3, lookX: 0.4 };   // lookX nudges the pair right of the party panel
let podium2 = null;
function lobbyPodiums(on){
  if (typeof podium === 'undefined') return;
  if (on && !podium2){ podium2 = new THREE.Group(); podium2.add(podium.clone(true), podiumRing.clone(true)); podium2.children.forEach(c => c.position.set(0, 0, 0)); scene.add(podium2); }
  const s = on ? POD.s : POD.home, x = on ? -POD.x : 0;
  podium.position.x = x; podiumRing.position.x = x; podium.scale.set(s, 1, s); podiumRing.scale.set(s, 1, s);
  if (podium2){ podium2.visible = !!on; podium2.position.set(POD.x, 0, 32); podium2.children.forEach(c => c.scale.set(s, 1, s)); }
}

/* ---------- the friend on the podium ---------- */
let friendMesh = null;
function partyFriendModel(agent){
  const want = (gameState === 'lobby' && agent) ? agent : null;
  if (want === PT.friendAgent && (!!friendMesh === !!want)) return;
  if (friendMesh){ scene.remove(friendMesh); friendMesh = null; }
  PT.friendAgent = want;
  if (!want) return;
  friendMesh = makeOperator(BRAND, want);
  friendMesh.position.set(POD.x, 0.26, 32); scene.add(friendMesh);
}
/* every frame at the menu: the two operators side by side, their name tags
   and the + INVITE marker where the empty slot is */
const _pv = new THREE.Vector3();
function lobbyFrame(){
  const on = gameState === 'lobby' && !byIdP('lobby').classList.contains('hidden');
  const mate = on ? partyMate() : null, me = on ? partyMe() : null;
  if (!on && friendMesh) partyFriendModel(null);
  lobbyPodiums(on);
  if (typeof hero !== 'undefined' && hero) hero.position.x = on ? -POD.x : 0;
  /* the lobby's camera stands further back than the home screen's, so both
     podiums fit between the party panel and the cards */
  if (on){ PT.camK = Math.min(1, (PT.camK || 0) + 0.06); } else PT.camK = Math.max(0, (PT.camK || 0) - 0.08);
  if (PT.camK > 0){ const k = PT.camK * PT.camK * (3 - 2 * PT.camK);
    camera.position.z += POD.back * k; camera.position.y += POD.up * k; camera.lookAt(POD.lookX * k, 1.05, 32); }
  if (friendMesh && hero) friendMesh.rotation.y = hero.rotation.y;
  const place = (el, x, y, show) => {
    if (!el) return; if (!show){ el.style.display = 'none'; return; }
    _pv.set(x, y, 32).project(camera);
    el.style.display = el.classList.contains('mpl-invite') ? 'flex' : 'block'; el.style.left = ((_pv.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - _pv.y) / 2 * innerHeight) + 'px';
  };
  const tag = (el, m) => { if (!el || !m) return; const nm = esc(m.name || 'Player'), ag = esc(String(m.agent || '').toUpperCase());
    const html = `<b>${nm}</b><small>${ag}</small>${m.ready ? `<i>${esc(t('mp.ready'))}</i>` : ''}`; if (el._h !== html){ el._h = html; el.innerHTML = html; } };
  tag(byIdP('tagMe'), me || (on ? { name: partyName(), agent: myAgent } : null));
  tag(byIdP('tagFriend'), mate);
  place(byIdP('tagMe'), -POD.x, 2.28, on);
  place(byIdP('tagFriend'), POD.x, 2.28, on && !!mate);
  place(byIdP('inviteMark'), POD.x, 1.1, on && !mate);
  /* the search timer */
  if (on && PT.pane === 'search' && PT.view && PT.view.since){
    const s = Math.max(0, Math.floor((Date.now() + PT.skew - PT.view.since) / 1000));
    byIdP('mplTimer').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
}

/* ---------- the buttons ---------- */
byIdP('quickBtn').onclick = () => {
  Sfx.swap();
  if (!partyOn()){ pendingRoom = null; startPlay('mp'); return; }   // no party server: the old quick join
  const me = partyMe(); PT.s.emit('pready', !(me && me.ready));
};
byIdP('cancelBtn').onclick = () => { Sfx.swap(); if (partyOn()) PT.s.emit('pcancel'); setPane('main'); };
byIdP('lobbyBack').onclick = () => {
  Sfx.swap();
  if (PT.pane === 'search'){ if (partyOn()) PT.s.emit('pcancel'); setPane('main'); return; }
  partyFriendModel(null); lobbyPodiums(false); if (typeof hero !== 'undefined' && hero) hero.position.x = 0;
  gameState = 'home'; showScreen('home');
};
const partyLink = () => PT.view ? location.origin + location.pathname + '?party=' + PT.view.code : '';
async function copyPartyLink(){
  const url = partyLink(); if (!url) return;
  try { await navigator.clipboard.writeText(url); lobbySay(t('mp.copied'), true); }
  catch (e){ lobbySay(url, true); }                // no clipboard: show it to copy by hand
}
byIdP('copyLink').onclick = () => { Sfx.swap(); copyPartyLink(); };
byIdP('inviteMark').onclick = () => { Sfx.swap(); copyPartyLink(); const a = document.querySelector('#lobby .mpl-party'); if (a){ a.classList.remove('flash'); void a.offsetWidth; a.classList.add('flash'); } };
byIdP('partyJoinBtn').onclick = () => {
  const code = (byIdP('partyJoinInput').value || '').trim().toUpperCase();
  if (code.length !== 5){ lobbySay('A party code is 5 letters.'); return; }
  if (partyOn()) PT.s.emit('pjoin', code);
};
byIdP('partyJoinInput').addEventListener('keydown', e => { if (e.key === 'Enter') byIdP('partyJoinBtn').click(); });
byIdP('partyLeave').onclick = () => { Sfx.swap(); if (partyOn()) PT.s.emit('pleave'); };
/* a ?party= link opens the lobby straight away */
if (PT.url) addEventListener('load', () => setTimeout(() => { if (gameState === 'home' && typeof openLobby === 'function'){ lobbyMode = 'mp'; openLobby(); } }, 600));

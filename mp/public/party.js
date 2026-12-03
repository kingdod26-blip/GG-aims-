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
  crMap: null, crMode: 'duel',
};
const MP_MODES = [{ id: 'duel', name: 'mp.duel', sub: 'mp.duelsub' }, { id: 'mission', name: 'mp.mission', sub: 'mp.soon', off: true }];
const byIdP = id => document.getElementById(id);
function partyName(){ try { return (typeof callsignName === 'function' ? callsignName() : '') || 'Player'; } catch (e) { return 'Player'; } }
function partyOn(){ return !!(PT.s && PT.s.connected && PT.view); }
function partyMe(){ return PT.view && PT.s ? PT.view.members.find(m => m.id === PT.s.id) : null; }
function partyMate(){ return PT.view && PT.s ? PT.view.members.find(m => m.id !== PT.s.id) : null; }

/* ---------- the connection ---------- */
function partyOpen(){
  setPane('main');
  if (PT.s){ if (PT.s.connected) PT.s.emit('pinfo', { name: partyName(), agent: myAgent }); return; }
  if (typeof io !== 'function') return;
  const o = { forceNew: true };
  PT.s = MP_SERVER ? io(MP_SERVER + '/party', o) : io('/party', o);
  PT.s.on('connect', () => { PT.s.emit('hello', { name: partyName(), agent: myAgent, join: PT.url }); PT.url = null; });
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
  if (kick) kick.textContent = t(p === 'search' ? 'mp.search' : p === 'create' ? 'lobby.create' : 'mp.kick');
  if (p === 'create'){ renderCreate(); refreshRooms(); }
}
function partyRender(){
  const v = PT.view, me = partyMe(), mate = partyMate();
  byIdP('partyCode').textContent = v ? v.code : '-----';
  byIdP('partyCount').textContent = (v ? v.members.length : 1) + ' / ' + ((v && v.max) || 2);
  byIdP('partyLeave').style.display = mate ? '' : 'none';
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
}
function renderCreate(){
  const maps = (typeof MAP_IDS !== 'undefined' ? MAP_IDS : []);
  if (!PT.crMap || !maps.includes(PT.crMap)) PT.crMap = (typeof pickedMap !== 'undefined' && maps.includes(pickedMap)) ? pickedMap : maps[0];
  byIdP('crMaps').innerHTML = maps.map(id => `<button class="mpl-opt${id === PT.crMap ? ' on' : ''}" data-map="${id}"><b>${esc((MAPS[id] && MAPS[id].name) || id)}</b></button>`).join('');
  byIdP('crModes').innerHTML = MP_MODES.map(m => `<button class="mpl-opt${m.id === PT.crMode ? ' on' : ''}${m.off ? ' off' : ''}" data-mode="${m.id}"${m.off ? ' disabled' : ''}><b>${esc(t(m.name))}</b><small>${esc(t(m.sub))}</small></button>`).join('');
  byIdP('crMaps').querySelectorAll('button').forEach(b => b.onclick = () => { PT.crMap = b.dataset.map; Sfx.swap(); renderCreate(); });
  byIdP('crModes').querySelectorAll('button:not([disabled])').forEach(b => b.onclick = () => { PT.crMode = b.dataset.mode; Sfx.swap(); renderCreate(); });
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
  friendMesh.position.set(0.6, 0.26, 32); scene.add(friendMesh);
}
/* every frame at the menu: the two operators side by side, their name tags
   and the + INVITE marker where the empty slot is */
const _pv = new THREE.Vector3();
function lobbyFrame(){
  const on = gameState === 'lobby' && !byIdP('lobby').classList.contains('hidden');
  const mate = on ? partyMate() : null, me = on ? partyMe() : null;
  if (!on && friendMesh) partyFriendModel(null);
  if (typeof hero !== 'undefined' && hero) hero.position.x = (on && mate) ? -0.6 : 0;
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
  const tags = on && PT.pane !== 'create';                   // the create screen's panels sit where the tags would
  place(byIdP('tagMe'), mate ? -0.6 : 0, 2.28, tags);
  place(byIdP('tagFriend'), 0.6, 2.28, tags && !!mate);
  place(byIdP('inviteMark'), 1.05, 1.15, on && !mate && PT.pane !== 'create');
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
byIdP('createBtn').onclick = () => { Sfx.swap(); if (partyOn()) PT.s.emit('pcancel'); setPane('create'); };
byIdP('lobbyBack').onclick = () => {
  Sfx.swap();
  if (PT.pane === 'create'){ setPane('main'); return; }
  if (PT.pane === 'search'){ if (partyOn()) PT.s.emit('pcancel'); setPane('main'); return; }
  partyFriendModel(null); if (typeof hero !== 'undefined' && hero) hero.position.x = 0;
  gameState = 'home'; showScreen('home');
};
byIdP('crGo').onclick = async () => {
  lobbySay(t('mp.creating'), true);
  try {
    const d = await (await fetch(mpUrl('/rooms/new?map=' + encodeURIComponent(PT.crMap || '')))).json();
    if (!d.code){ lobbySay(d.error || 'The server could not open a room.'); return; }
    lobbySay(t('mp.room') + ' ' + d.code, true);
    partyGoto(d.code);
  } catch (e){ lobbySay('Could not reach the server.'); }
};
byIdP('joinBtn').onclick = () => {
  const code = (byIdP('codeInput').value || '').trim().toUpperCase();
  if (code.length !== 5){ lobbySay('A room code is 5 letters.'); return; }
  partyGoto(code);
};
byIdP('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') byIdP('joinBtn').click(); });
byIdP('refreshBtn').onclick = () => refreshRooms();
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

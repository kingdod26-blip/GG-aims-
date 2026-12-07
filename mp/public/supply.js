/* ---- THE SUPPLY WHEEL (Jack, 2026-12-07) ----
   "add a supply key bond to 5, hold than it will have a circle, you can
   choose the heal or armor from there". Chose: everything moves onto the
   wheel (T, B and F are freed), point with the mouse or the arrow keys,
   let go of 5 to use what you point at (nothing pointed at: cancelled).
   Three slices: MED KIT (up), POTION (left), ARMOR PLATE (right).
   The med kit from the wheel heals on its own until you are full; shooting,
   an ability or opening the wheel again stops it (medAuto, loop.js). */
const SUPPLY = { slices: [
  { id: 'med',   key: 'up',    ang: -Math.PI / 2, name: 'MED KIT',     zh: '医疗包' },
  { id: 'flask', key: 'left',  ang: Math.PI,      name: 'POTION',      zh: '药水' },
  { id: 'plate', key: 'right', ang: 0,            name: 'ARMOR PLATE', zh: '护甲板' },
], dead: 18 };                                     // mouse counts before a slice is picked
const sup = { open: false, pick: null, mx: 0, my: 0, el: null };
let medAuto = false;                               // the med kit started from the wheel: heals until full
function supplyOpen(){ return sup.open; }
function supplyHave(id){
  if (id === 'med') return { ok: me.hp < maxHp(), n: '∞' };
  if (id === 'flask') return { ok: typeof flaskOn === 'function' && flaskOn() && myFlasks > 0, n: typeof myFlasks !== 'undefined' ? myFlasks : 0 };
  if (id === 'plate') return { ok: typeof armorOK === 'function' && armorOK() && myPlates > 0 && myArmor < ARMOR_C.max, n: typeof myPlates !== 'undefined' ? myPlates : 0 };
  return { ok: false, n: 0 };
}
function supplyEl(){
  if (sup.el) return sup.el;
  const el = document.createElement('div'); el.id = 'supplyWheel';
  el.innerHTML = '<div class="swRing"></div><div class="swHub"><b>5</b><i></i></div>' +
    SUPPLY.slices.map(s => `<div class="swSlice" data-id="${s.id}" style="left:${50 + Math.cos(s.ang) * 36}%;top:${50 + Math.sin(s.ang) * 36}%">
      <div class="swIco swIco-${s.id}"></div><div class="swName"></div><div class="swN"></div><div class="swKey">${{ up: '↑', left: '←', right: '→' }[s.key]}</div></div>`).join('');
  /* the icons are the HUD tiles' own pictures, so the wheel and the tiles agree */
  const TILE = { med: 'cdMed', flask: 'cdHeal', plate: 'cdPlate' };
  for (const s of SUPPLY.slices){
    const svg = document.querySelector('#' + TILE[s.id] + ' svg');
    if (svg) el.querySelector('.swIco-' + s.id).appendChild(svg.cloneNode(true));
  }
  document.body.appendChild(el);
  return (sup.el = el);
}
function supplyRender(){
  const el = supplyEl(), zh = typeof lang !== 'undefined' && lang === 'zh';
  el.classList.toggle('on', sup.open);
  for (const s of SUPPLY.slices){
    const d = el.querySelector(`.swSlice[data-id="${s.id}"]`), h = supplyHave(s.id);
    d.querySelector('.swName').textContent = zh ? s.zh : s.name;
    d.querySelector('.swN').textContent = s.id === 'med' ? (h.ok ? '' : (zh ? '生命已满' : 'FULL HEALTH')) : '×' + h.n;
    d.classList.toggle('pick', sup.pick === s.id); d.classList.toggle('off', !h.ok);
  }
  const hub = el.querySelector('.swHub i'), p = SUPPLY.slices.find(s => s.id === sup.pick);
  hub.textContent = p ? (zh ? p.zh : p.name) : (zh ? '选择补给' : 'SUPPLIES');
}
/* 5 down: open (and stop a wheel-started heal); 5 up: use the pick */
function supplyKey(down){
  if (down){
    if (sup.open || gameState !== 'playing' || !me.alive || paused) return;
    if (medAuto){ medAuto = false; medKey(false); }
    sup.open = true; sup.pick = null; sup.mx = 0; sup.my = 0; wantFire = false; aiming = false;
    supplyRender(); Sfx.swap(); return;
  }
  if (!sup.open) return;
  const id = sup.pick; sup.open = false; sup.pick = null; supplyRender();
  if (!id || gameState !== 'playing' || !me.alive) return;
  if (id === 'med'){
    if (me.hp >= maxHp()){ toast(typeof lang !== 'undefined' && lang === 'zh' ? '生命已满' : 'ALREADY AT FULL HEALTH'); return; }
    medAuto = true; medKey(true);
  } else if (id === 'flask'){
    if (!(myFlasks > 0)){ toast('NO POTIONS  ·  BUY THEM IN THE SHOP'); Sfx.empty(); return; }
    drinkFlask();
  } else if (id === 'plate') plateKey();
}
function supplyClose(){ if (sup.open){ sup.open = false; sup.pick = null; supplyRender(); } }
/* pointing: the mouse (counts add up from where the wheel opened) */
function supplyPoint(dx, dy){
  sup.mx = Math.max(-80, Math.min(80, sup.mx + dx)); sup.my = Math.max(-80, Math.min(80, sup.my + dy));
  if (Math.hypot(sup.mx, sup.my) < SUPPLY.dead) return;
  const a = Math.atan2(sup.my, sup.mx);
  let best = null, bd = Infinity;
  for (const s of SUPPLY.slices){ let d = Math.abs(a - s.ang); if (d > Math.PI) d = 2 * Math.PI - d; if (d < bd){ bd = d; best = s; } }
  if (best && bd < Math.PI * 0.42 && sup.pick !== best.id){ sup.pick = best.id; supplyRender(); Sfx.swap(); }
}
/* pointing: the arrow keys (or the Home / End / PgUp / PgDn they carry) */
function supplyArrow(dir){
  const s = SUPPLY.slices.find(q => q.key === dir);
  if (s && sup.pick !== s.id){ sup.pick = s.id; supplyRender(); Sfx.swap(); }
}

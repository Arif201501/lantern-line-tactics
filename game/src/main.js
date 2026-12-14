// LANTERN LINE UI: canvas board, DOM HUD/forecast, procedural audio.
// All rules live in engine.js; this file only presents and animates them.
import * as E from './engine.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
let ctx = canvas.getContext('2d'); // swapped briefly when painting the cached board layer
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED_PARAM = params.has('seed') ? Number(params.get('seed')) : null;
const nextSeed = () => SEED_PARAM ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0); // M5: fresh seed every start/replay

const save = {
  get stars() { try { return JSON.parse(localStorage.getItem('lantern-line-stars') || '{}'); } catch { return {}; } },
  set stars(v) { if (!SHOT) localStorage.setItem('lantern-line-stars', JSON.stringify(v)); },
  get unlocked() { return Number(localStorage.getItem('lantern-line-unlocked') || 1); },
  set unlocked(v) { if (!SHOT) localStorage.setItem('lantern-line-unlocked', String(v)); },
};
const settings = {
  mute: localStorage.getItem('ll-mute') === '1',
  contrast: localStorage.getItem('ll-contrast') === '1',
  motion: localStorage.getItem('ll-motion') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches,
};

let g = null;              // engine game state
let selected = null;       // selected player unit
let hover = null;          // {x,y} tile under pointer/keyboard cursor
let cursor = { x: 0, y: 0 };
let busy = false;          // animating / enemy phase
let particles = [], floaters = [], anims = [];
let screen = 'menu';
let gameGen = 0;           // F8: bumped on menu/start; stale async work aborts
let armed = null;          // F7: {atkId, defId} touch forecast armed, tap again to strike

// ---------- audio (procedural WebAudio, no assets) ----------
let AC = null;
function audio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
function tone(freq, dur = 0.12, type = 'sine', vol = 0.12, slide = 0) {
  if (settings.mute) return;
  try {
    const ac = audio(), o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ac.currentTime + dur);
    gn.gain.setValueAtTime(vol, ac.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(gn).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch { /* audio is optional */ }
}
const sfx = {
  step: () => tone(220, 0.06, 'triangle', 0.05),
  select: () => tone(660, 0.07, 'sine', 0.07),
  shoot: () => tone(880, 0.16, 'sawtooth', 0.08, -620),
  hit: () => tone(160, 0.2, 'square', 0.1, -80),
  miss: () => tone(1200, 0.12, 'sine', 0.05, -700),
  lantern: () => { tone(523, 0.14, 'sine', 0.09); setTimeout(() => tone(784, 0.2, 'sine', 0.09), 90); },
  snuff: () => tone(392, 0.25, 'sine', 0.09, -220),
  heal: () => { tone(587, 0.15, 'sine', 0.08); setTimeout(() => tone(880, 0.22, 'sine', 0.08), 110); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.11), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.36, 'triangle', 0.1), i * 170)),
};

// ---------- helpers ----------
const tileSize = () => canvas.width / (g ? g.w : 12);
const center = (x, y) => { const t = tileSize(); return [x * t + t / 2, y * t + t / 2]; };
let speedFactor = 1; // click / Space during the enemy phase fast-forwards it
const sleep = (ms) => new Promise((r) => setTimeout(r, settings.motion ? Math.min(ms, 30) : ms / speedFactor));
let bannerGen = 0;
function banner(text, ms = 1100) {
  const b = $('banner'); b.textContent = text; b.hidden = false;
  const gen = ++bannerGen;
  setTimeout(() => { if (gen === bannerGen) b.hidden = true; }, settings.motion ? 350 : ms);
}
function hideBanner() { bannerGen++; $('banner').hidden = true; }
function burst(x, y, color, n = 16) {
  if (settings.motion) return;
  const [cx, cy] = center(x, y);
  for (let i = 0; i < n; i++) particles.push({
    x: cx, y: cy, vx: (Math.random() - 0.5) * 3.4, vy: -Math.random() * 2.6 - 0.4,
    life: 1, color, r: 2 + Math.random() * 3,
  });
}
function floater(x, y, text, color = '#fff') {
  const [cx, cy] = center(x, y);
  floaters.push({ x: cx, y: cy - tileSize() * 0.4, text, color, life: 1 });
}

// ---------- rendering ----------
function drawShape(shape, cx, cy, r, fill, stroke) {
  ctx.beginPath();
  const poly = (n, rot = -Math.PI / 2) => {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  };
  if (shape === 'shield') {
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.85, cy - r * 0.55); ctx.lineTo(cx + r * 0.85, cy + r * 0.25);
    ctx.quadraticCurveTo(cx + r * 0.8, cy + r * 0.85, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.8, cy + r * 0.85, cx - r * 0.85, cy + r * 0.25);
    ctx.lineTo(cx - r * 0.85, cy - r * 0.55); ctx.closePath();
  } else if (shape === 'triangle') poly(3);
  else if (shape === 'pentagon') poly(5);
  else if (shape === 'diamond') poly(4);
  else if (shape === 'square') ctx.rect(cx - r * 0.82, cy - r * 0.82, r * 1.64, r * 1.64);
  else ctx.arc(cx, cy, r, 0, Math.PI * 2); // flame = circle
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = stroke; ctx.stroke();
}

let litCache = { key: '', lit: null };
function cachedLight() {
  const key = g.units.map((u) => `${u.x},${u.y},${u.lantern ? 1 : 0},${u.alive && !u.evacuated ? 1 : 0}`).join(';')
    + '|' + g.towers.map((t) => t.owner || '-').join(',');
  if (key !== litCache.key) litCache = { key, lit: E.lightMap(g) };
  return litCache.lit;
}
// Static board layer (tiles + terrain + glow) painted once per light
// change instead of every frame: keeps animation timers honest on weak
// hardware, which the <=3s enemy phase depends on (F9).
let boardLayer = null, boardLayerKey = '';
function paintBoardLayer(t, lit, now) {
  const key = [canvas.width, canvas.height, settings.contrast, settings.motion,
    g.towers.map((tw) => tw.owner || '-').join(','), lit.map((v) => (v ? 1 : 0)).join('')].join('|');
  if (boardLayer && key === boardLayerKey) return;
  boardLayerKey = key;
  if (!boardLayer) boardLayer = document.createElement('canvas');
  boardLayer.width = canvas.width; boardLayer.height = canvas.height;
  const main = ctx;
  ctx = boardLayer.getContext('2d');
  const hc = settings.contrast;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const tile = E.tileAt(g, x, y), isLit = lit[E.idx(g, x, y)];
    const checker = (x + y) % 2 === 0;
    ctx.fillStyle = isLit
      ? (checker ? (hc ? '#6b4d00' : '#5a4632') : (hc ? '#7d5a00' : '#66503a'))
      : (checker ? (hc ? '#050510' : '#141a38') : (hc ? '#0a0a20' : '#10142e'));
    ctx.fillRect(x * t, y * t, t, t);
    if (isLit) { // warm glow wash
      const grad = ctx.createRadialGradient(x * t + t / 2, y * t + t / 2, 2, x * t + t / 2, y * t + t / 2, t * 0.85);
      grad.addColorStop(0, 'rgba(255,190,90,0.34)'); grad.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = grad; ctx.fillRect(x * t, y * t, t, t);
    }
    ctx.strokeStyle = hc ? 'rgba(255,255,255,.25)' : 'rgba(120,140,220,.14)';
    ctx.lineWidth = 1; ctx.strokeRect(x * t + 0.5, y * t + 0.5, t - 1, t - 1);
    drawTerrain(tile, x, y, t, isLit, now);
  }
  ctx = main;
}
function render(now = 0) {
  requestAnimationFrame(render);
  if (!g) { drawMenuBackdrop(now); return; }
  const t = tileSize(), lit = cachedLight();
  paintBoardLayer(t, lit, now);
  ctx.drawImage(boardLayer, 0, 0);
  // movement highlight + path (Q2: the player's view — a concealed
  // Night Shade's tile highlights exactly like empty floor, path too,
  // so the highlight cannot betray her exact tile before contact)
  if (selected && selected.side === 'player' && selected.ap >= 1 && !busy && g.phase === 'player' && !g.over) {
    const reach = E.reachableForPlayer(g, selected, lit); // cached light: no per-frame lightMap
    for (const node of reach.values()) {
      ctx.fillStyle = 'rgba(77,216,194,.30)';
      ctx.fillRect(node.x * t + 3, node.y * t + 3, t - 6, t - 6);
      ctx.strokeStyle = 'rgba(77,216,194,.8)'; ctx.lineWidth = 2;
      ctx.strokeRect(node.x * t + 3, node.y * t + 3, t - 6, t - 6);
    }
    const target = hover && reach.get(hover.x + ',' + hover.y);
    if (target) {
      ctx.beginPath();
      target.path.forEach(([px, py], i) => { const [cx, cy] = center(px, py); i ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy); });
      ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
    }
  }
  // attackable enemies ring
  if (selected && selected.ap >= 1 && !busy && g.phase === 'player') {
    for (const u of g.units) {
      if (u.side !== 'enemy' || !u.alive) continue;
      if (E.isConcealedFromPlayer(g, lit, u)) continue; // P4: no ring on an unknown tile
      if (!E.forecast(g, selected, u, { lit }).ok) continue;
      const [cx, cy] = center(u.x, u.y);
      ctx.beginPath(); ctx.arc(cx, cy, t * 0.46, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // keyboard cursor
  if (hover) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.strokeRect(hover.x * t + 2, hover.y * t + 2, t - 4, t - 4);
  }
  // units
  for (const u of g.units) if (u.alive && !u.evacuated) drawUnit(u, t, lit, now);
  // particles + floaters
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life -= 0.022;
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  floaters = floaters.filter((f) => f.life > 0);
  ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(t * 0.34)}px system-ui`;
  for (const f of floaters) {
    f.y -= 0.7; f.life -= 0.016;
    ctx.globalAlpha = Math.max(0, f.life);
    ctx.fillStyle = '#000'; ctx.fillText(f.text, f.x + 2, f.y + 2);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  // ambient embers from lit towers
  if (!settings.motion && Math.random() < 0.25) {
    for (const tw of g.towers) if (tw.owner) burst(tw.x, tw.y, 'rgba(255,190,90,.9)', 1);
  }
}

function drawTerrain(tile, x, y, t, isLit, now) {
  const [cx, cy] = center(x, y);
  if (tile === '#') {
    // Pale slate brick with a bright cap: walls must never read as dark
    // floor, lit or not (M7).
    ctx.fillStyle = settings.contrast ? '#666' : '#4a5896';
    ctx.fillRect(x * t + 2, y * t + 2, t - 4, t - 4);
    ctx.fillStyle = settings.contrast ? '#ddd' : 'rgba(210,222,255,.55)';
    ctx.fillRect(x * t + 2, y * t + 2, t - 4, 8);
    ctx.strokeStyle = 'rgba(8,10,28,.65)'; ctx.lineWidth = 2;
    ctx.strokeRect(x * t + 2, y * t + 2, t - 4, t - 4);
    ctx.beginPath();
    ctx.moveTo(x * t + 4, y * t + t / 2); ctx.lineTo(x * t + t - 4, y * t + t / 2);
    ctx.moveTo(x * t + t / 2, y * t + 10); ctx.lineTo(x * t + t / 2, y * t + t / 2);
    ctx.moveTo(x * t + t * 0.28, y * t + t / 2); ctx.lineTo(x * t + t * 0.28, y * t + t - 4);
    ctx.moveTo(x * t + t * 0.72, y * t + t / 2); ctx.lineTo(x * t + t * 0.72, y * t + t - 4);
    ctx.stroke();
  } else if (tile === 'L' || tile === 'H') {
    const hgt = tile === 'H' ? 0.72 : 0.42;
    ctx.fillStyle = tile === 'H' ? '#7a5c38' : '#8a6a42';
    const w = t * 0.8, hh = t * hgt;
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy + t * 0.34 - hh, w, hh, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,180,.5)'; ctx.fillRect(cx - w / 2, cy + t * 0.34 - hh, w, 5);
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(t * 0.26)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText(tile === 'H' ? '🛡🛡' : '🛡', cx, cy + t * 0.30);
  } else if (tile === 'T') {
    const tw = g.towers.find((o) => o.x === x && o.y === y);
    ctx.fillStyle = '#3a3358';
    ctx.beginPath(); ctx.moveTo(cx - t * 0.3, cy + t * 0.42); ctx.lineTo(cx - t * 0.16, cy - t * 0.1);
    ctx.lineTo(cx + t * 0.16, cy - t * 0.1); ctx.lineTo(cx + t * 0.3, cy + t * 0.42); ctx.closePath(); ctx.fill();
    const litTower = tw && tw.owner;
    const flick = settings.motion ? 1 : 1 + Math.sin(now / 160 + x) * 0.12;
    if (litTower) {
      const grad = ctx.createRadialGradient(cx, cy - t * 0.26, 2, cx, cy - t * 0.26, t * 1.5);
      grad.addColorStop(0, 'rgba(255,200,100,.75)'); grad.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy - t * 0.26, t * 1.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy - t * 0.26, t * 0.15 * flick, t * 0.24 * flick, 0, 0, Math.PI * 2);
    ctx.fillStyle = litTower ? (tw.owner === 'player' ? '#ffcf6e' : '#ff7a5c') : '#565d85'; ctx.fill();
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath(); ctx.ellipse(cx, cy - t * 0.2, t * 0.07, t * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  } else if (tile === 'E') {
    ctx.fillStyle = 'rgba(77,216,194,.35)'; ctx.fillRect(x * t + 3, y * t + 3, t - 6, t - 6);
    ctx.fillStyle = '#bff5ea'; ctx.font = `900 ${Math.round(t * 0.3)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('EXIT', cx, cy + t * 0.11);
  }
}

function drawUnit(u, t, lit, now) {
  // P4: a hidden Night Shade is not drawn at all — no glyph, no HP bar,
  // no exact tile to block or melee by sight. She appears when her tile
  // is lit, a hero stands beside her, or she telegraphs (⚠ stays loud).
  if (E.isConcealedFromPlayer(g, lit, u)) return;
  const c = E.CLASSES[u.cls];
  let [cx, cy] = center(u.x, u.y);
  const anim = anims.find((a) => a.unit === u);
  if (anim) { cx = anim.x; cy = anim.y; }
  const hidden = E.isHidden(g, lit, u);
  const r = t * 0.34;
  ctx.globalAlpha = hidden ? 0.55 : 1; // only the player's own hidden Shade reaches here
  if (u.lantern) {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, t * 1.15);
    grad.addColorStop(0, 'rgba(255,205,110,.65)'); grad.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, t * 1.15, 0, Math.PI * 2); ctx.fill();
  }
  if (u === selected) {
    ctx.beginPath(); ctx.arc(cx, cy, r + 9 + (settings.motion ? 0 : Math.sin(now / 220) * 2.5), 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 4; ctx.stroke();
  }
  const fill = u.side === 'player' ? '#ffb84d' : '#8e3b5e';
  const stroke = u.side === 'player' ? '#fff3d6' : '#ffb3c8';
  drawShape(c.shape, cx, cy, r, fill, stroke);
  // class glyph
  ctx.fillStyle = u.side === 'player' ? '#3a2000' : '#ffe3ec';
  ctx.font = `900 ${Math.round(t * 0.3)}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText({ vanguard: 'V', ranger: 'R', keeper: 'K', shade: 'S', brute: 'B', slinger: 'G', eshade: 'S' }[u.cls], cx, cy + t * 0.11);
  // lantern dot
  if (u.lantern) {
    ctx.beginPath(); ctx.arc(cx + r * 0.95, cy - r * 0.95, t * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9a8'; ctx.fill(); ctx.strokeStyle = '#ff9a3d'; ctx.lineWidth = 2; ctx.stroke();
  } else if (E.isShade(u)) {
    ctx.fillStyle = '#cfd6ff'; ctx.font = `${Math.round(t * 0.24)}px system-ui`;
    ctx.fillText('🌑', cx + r * 0.95, cy - r * 0.7);
  }
  if (u.overwatch) { ctx.font = `${Math.round(t * 0.3)}px system-ui`; ctx.fillText('👁', cx - r * 1.05, cy - r * 0.7); }
  if (u.hunkered) { ctx.font = `${Math.round(t * 0.28)}px system-ui`; ctx.fillText('🛡', cx - r * 1.05, cy + r * 1.15); }
  if (u.telegraph) {
    ctx.fillStyle = '#ff5252'; ctx.font = `900 ${Math.round(t * 0.5)}px system-ui`;
    ctx.fillText('!', cx, cy - r - 8 + (settings.motion ? 0 : Math.sin(now / 140) * 3));
  }
  // HP bar + AP dots
  const bw = t * 0.78;
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(cx - bw / 2, cy + r + 4, bw, 8);
  ctx.fillStyle = u.hp / u.maxHp > 0.4 ? '#4dd8c2' : '#ff6b6b';
  ctx.fillRect(cx - bw / 2 + 1, cy + r + 5, (bw - 2) * Math.max(0, u.hp / u.maxHp), 6);
  if (u.side === 'player') for (let i = 0; i < 2; i++) {
    ctx.beginPath(); ctx.arc(cx - 9 + i * 18, cy + r + 19, 5, 0, Math.PI * 2);
    ctx.fillStyle = i < u.ap ? '#ffd98a' : 'rgba(255,255,255,.22)'; ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMenuBackdrop(now) {
  ctx.fillStyle = '#0a0e24'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 46; i++) {
    const x = (i * 173) % canvas.width, y = (i * 97) % canvas.height;
    const flick = settings.motion ? 0.8 : 0.55 + 0.45 * Math.sin(now / 300 + i * 1.7);
    const grad = ctx.createRadialGradient(x, y, 1, x, y, 66);
    grad.addColorStop(0, `rgba(255,190,90,${0.5 * flick})`); grad.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, 66, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- HUD / panels ----------
function refresh() {
  if (!g) return;
  $('missionInfo').textContent = `Mission ${g.mission.id}: ${g.mission.name} · Turn ${g.turn}/${E.turnLimit(g)} (par ${g.mission.par}) · ${g.phase === 'player' ? 'Your move' : 'Enemy…'}`;
  $('objective').textContent = '🎯 ' + E.objectiveText(g);
  $('log').innerHTML = g.log.slice(-14).map((l) => `<div>${l}</div>`).join('');
  $('log').scrollTop = $('log').scrollHeight;
  renderUnitCard(); renderActions(); renderForecast();
  $('btnEnd').disabled = busy || g.phase !== 'player' || !!g.over;
}
function renderUnitCard() {
  const u = selected;
  if (!u || (g && E.isConcealedFromPlayer(g, E.lightMap(g), u))) { $('unitCard').innerHTML = '<h2>Select a hero</h2><div class="blurb">Gold shapes are yours. Pink shapes are the dark. Lit tiles are warm; dark tiles hide Shades — a hidden Night Shade is not drawn at all until she telegraphs.</div>'; return; }
  const c = E.CLASSES[u.cls], lit = E.lightMap(g);
  const state = [
    E.isShade(u) && !u.lantern ? '🌑 snuffed (counts as darkness)' : E.isLit(lit, g, u.x, u.y) ? '☀ in light' : '🌑 in darkness',
    E.isHidden(g, lit, u) ? 'hidden' : '',
    u.overwatch ? '👁 overwatch' : '', u.hunkered ? '🛡 hunkered' : '',
    u.telegraph ? '⚠ about to strike' : '',
  ].filter(Boolean).join(' · ');
  $('unitCard').innerHTML = `<h2>${u.side === 'enemy' ? '☠ ' : ''}${c.name}</h2>
    <div class="blurb">${c.blurb}</div>
    <div class="pips">${Array.from({ length: u.maxHp }, (_, i) => `<span class="pip ${i < u.hp ? 'on' : ''}"></span>`).join('')}</div>
    <div>HP ${u.hp}/${u.maxHp} · Move ${c.move} · Range ${c.range} · Dmg ${c.dmg} · Light r${c.light}</div>
    <div class="blurb">${state}</div>`;
}
function renderForecast() {
  const box = $('forecast');
  if (!selected || selected.side !== 'player' || !hover || busy) { box.hidden = true; return; }
  const target = E.unitAt(g, hover.x, hover.y);
  if (!target || target.side !== 'enemy') { box.hidden = true; return; }
  if (E.isConcealedFromPlayer(g, E.lightMap(g), target)) { box.hidden = true; return; } // P4: hovering must not reveal her tile
  const f = E.forecast(g, selected, target);
  box.hidden = false;
  if (!f.ok) { box.innerHTML = `<h3>${E.CLASSES[selected.cls].name} → ${E.CLASSES[target.cls].name}</h3><div class="bad">✖ ${f.reason}</div>`; return; }
  const armedHere = armed && armed.atkId === selected.id && armed.defId === target.id;
  // P2: never invite a strike the hero cannot make. At AP 0 (e.g. just
  // after attacking, as in the cover screenshot) the panel still shows
  // the honest numbers, but says so instead of "click to strike".
  const canStrike = selected.ap >= 1 && g.phase === 'player' && !g.over;
  const cta = !canStrike
    ? (selected.ap < 1 ? 'No AP left — this hero cannot strike this turn.' : 'Cannot strike right now.')
    : armedHere ? 'Tap the enemy again to strike.' : 'Click / tap the enemy to strike.';
  box.innerHTML = `<h3>${E.CLASSES[selected.cls].name} → ${E.CLASSES[target.cls].name}${f.backstab ? ' 🗡 BACKSTAB' : ''}</h3>
    <table>${f.lines.map((l) => `<tr><td>${l.label}${l.crit ? ` (+${l.crit} crit)` : ''}</td><td>${l.val > 0 ? '+' : ''}${l.val}</td></tr>`).join('')}
    <tr class="total"><td>HIT CHANCE</td><td>${f.hit}%</td></tr>
    ${f.shielded ? '<tr><td>Vanguard shield</td><td>-1 dmg</td></tr>' : ''}
    <tr><td>Damage / Crit ${f.crit}%</td><td>${f.dmg} / ${f.critDmg}</td></tr>
    <tr><td>Target HP</td><td>${target.hp}/${target.maxHp}${f.dmg >= target.hp ? ' ☠ lethal' : ''}</td></tr></table>
    <div class="blurb">${cta} No hidden modifiers — ever.</div>`;
}
function renderActions() {
  const box = $('actions'); box.innerHTML = '';
  const u = selected;
  const mk = (label, fn, enabled = true, title = '') => {
    const b = document.createElement('button');
    b.textContent = label; b.disabled = !enabled || busy; b.title = title;
    b.onclick = () => { audio(); fn(); };
    box.appendChild(b); return b;
  };
  if (!u || u.side !== 'player' || g.phase !== 'player' || g.over) {
    mk('— select a hero —', () => {}, false); return;
  }
  const ranged = E.CLASSES[u.cls].range > 1;
  mk('👁 Overwatch (O)', () => act(() => E.setOverwatch(g, u)), u.ap >= 1 && !u.hunkered && ranged,
    ranged ? 'Fire when an enemy has moved 2+ tiles this turn and steps through light, -15' : 'Melee heroes cannot overwatch');
  const coverNear = E.hasAdjacentCover(g, u);
  mk('🛡 Hunker (H)', () => act(() => E.setHunker(g, u)), u.ap >= 1 && coverNear,
    coverNear ? 'Cover doubled until your next turn' : 'Hunker needs cover beside you');
  if (E.isShade(u)) mk(u.lantern ? '🌑 Snuff lantern (L)' : '🏮 Light lantern (L)',
    () => act(() => { if (E.toggleLantern(g, u)) { sfx.lantern(); burst(u.x, u.y, '#ffcf6e', 10); } }),
    !(u.lantern && u.snuffLocked) && !u.lanternToggled,
    u.lantern && u.snuffLocked ? 'Revealed by her strike — cannot re-snuff this turn'
      : u.lanternToggled ? 'Lantern already toggled this turn (once per turn)'
      : 'Once per turn. Snuffed = darkness: backstab 6, attacks against her -25, hidden on dark tiles');
  const tower = g.towers.find((t) => E.dist(u, t) <= 1 && t.owner !== 'player');
  if (tower) mk('🏮 Capture tower', () => act(() => { if (E.captureTower(g, u)) { sfx.lantern(); burst(tower.x, tower.y, '#ffcf6e', 26); banner('TOWER LIT!'); } }), u.ap >= 1);
  if (E.tileAt(g, u.x, u.y) === 'E') mk('➜ Evacuate', () => act(() => E.evacuate(g, u)), u.ap >= 1);
  if (u.cls === 'keeper') {
    const hurt = g.units.filter((a) => a !== u && a.side === 'player' && a.alive && !a.evacuated && a.hp < a.maxHp && E.dist(u, a) <= 3 && E.hasLoS(g, u.x, u.y, a.x, a.y))
      .sort((a, b) => a.hp - b.hp)[0];
    const amount = hurt ? Math.min(4, hurt.maxHp - hurt.hp) : 0;
    mk(hurt ? `✚ Heal ${E.CLASSES[hurt.cls].name} +${amount}` : '✚ Heal (no ally in reach)', () => act(() => { const ev = E.heal(g, u, hurt); if (ev) { sfx.heal(); floater(hurt.x, hurt.y, `+${-ev.dmg}`, '#4dd8c2'); burst(hurt.x, hurt.y, '#4dd8c2', 14); } }),
      u.ap >= 1 && u.cooldown === 0 && !!hurt, u.cooldown ? `Cooldown ${u.cooldown}` : 'Heal another ally within 3 and line of sight for up to 4 (walls block healing)');
  }
  mk('↩ Undo move (U)', () => act(() => tryUndo(u)), !!u.undo,
    'Step back to the tile you left (blocked while another unit stands there)');
  mk('⏭ Next hero (Tab)', () => cycleHero());
}
function act(fn) { if (busy) return; fn(); afterAction(); }
// Q1: a refused undo (origin tile now occupied) must say so, not fail
// silently; the snapshot survives, so undo works once the tile frees up.
function tryUndo(u) {
  if (E.undoMove(g, u)) return;
  floater(u.x, u.y, u.undo ? 'Undo blocked: tile occupied' : 'Nothing to undo', '#ff8a8a');
  sfx.miss();
}
function afterAction() {
  if (selected && (!selected.alive || selected.evacuated)) selected = nextHero();
  refresh();
  if (g.over) showEnd();
}

// ---------- animation of engine events ----------
async function playEvents(events, gen = gameGen) {
  for (const ev of events) {
    if (gen !== gameGen) return; // F8: a newer game owns the screen now
    if (ev.type === 'move') {
      const u = ev.unit, path = ev.path;
      if (settings.motion || path.length < 2) { await sleep(60); continue; }
      const anim = { unit: u, x: 0, y: 0 }; anims.push(anim);
      for (let i = 1; i < path.length; i++) {
        const [x0, y0] = center(path[i - 1][0], path[i - 1][1]);
        const [x1, y1] = center(path[i][0], path[i][1]);
        const steps = 4;
        for (let s = 1; s <= steps; s++) {
          anim.x = x0 + (x1 - x0) * (s / steps); anim.y = y0 + (y1 - y0) * (s / steps);
          await sleep(11);
        }
        sfx.step();
      }
      anims = anims.filter((a) => a !== anim);
    } else if (ev.type === 'attack') {
      sfx.shoot();
      const [x0, y0] = center(ev.atk.x, ev.atk.y), [x1, y1] = center(ev.def.x, ev.def.y);
      particles.push({ x: x0, y: y0, vx: (x1 - x0) / 9, vy: (y1 - y0) / 9, life: 0.5, color: '#ffe9a8', r: 5 });
      await sleep(75);
      if (ev.hit) { sfx.hit(); floater(ev.def.x, ev.def.y, `-${ev.dmg}${ev.crit ? ' CRIT!' : ''}`, ev.crit ? '#ffd400' : '#ff8a8a'); burst(ev.def.x, ev.def.y, '#ffb84d', ev.crit ? 26 : 14); }
      else { sfx.miss(); floater(ev.def.x, ev.def.y, 'MISS', '#cfd6ff'); }
      if (ev.died) { burst(ev.def.x, ev.def.y, '#ffffff', 30); floater(ev.def.x, ev.def.y, 'DOWN', '#fff'); }
      refresh(); await sleep(95);
    } else if (ev.type === 'bump') {
      // Q2 contact: the hero stopped beside the concealed Night Shade;
      // she is revealed by adjacency now, so naming her is honest.
      banner('⚠ NIGHT SHADE!', 700); sfx.snuff();
      floater(ev.def.x, ev.def.y, '!', '#ff5252'); burst(ev.def.x, ev.def.y, '#ffb3c8', 14);
      await sleep(200);
    } else if (ev.type === 'telegraph') {
      banner('⚠ NIGHT SHADE!', 700); sfx.snuff(); await sleep(200);
    } else if (ev.type === 'snuff') {
      banner('THE BELL IS SNUFFED', 800); sfx.snuff(); burst(ev.tower.x, ev.tower.y, '#8a93c9', 22); await sleep(200);
    } else if (ev.type === 'capture') {
      sfx.lantern(); burst(ev.unit.x, ev.unit.y, '#ffcf6e', 22); await sleep(140);
    } else if (ev.type === 'heal') {
      sfx.heal(); floater(ev.def.x, ev.def.y, `+${-ev.dmg}`, '#4dd8c2'); await sleep(140);
    }
    refresh();
  }
}

// ---------- turn flow ----------
function nextHero(after = null) {
  const heroes = g.units.filter((u) => u.side === 'player' && u.alive && !u.evacuated && u.ap > 0);
  if (!heroes.length) return g.units.find((u) => u.side === 'player' && u.alive && !u.evacuated) || null;
  if (!after) return heroes[0];
  const i = heroes.indexOf(after);
  return heroes[(i + 1) % heroes.length];
}
function cycleHero() { selected = nextHero(selected); armed = null; sfx.select(); refresh(); }

async function endTurn() {
  if (busy || !g || g.phase !== 'player' || g.over) return;
  const gen = gameGen, game = g;
  const apLeft = g.units.filter((u) => u.side === 'player' && u.alive && !u.evacuated && u.ap > 0);
  if (apLeft.length && !SHOT) {
    const ok = await confirmModal(`${apLeft.length} hero${apLeft.length > 1 ? 'es' : ''} still ${apLeft.length > 1 ? 'have' : 'has'} AP left. End the turn anyway?`);
    if (!ok || gen !== gameGen || g !== game) return;
  }
  busy = true; speedFactor = 1; armed = null; refresh();
  E.endPlayerTurn(g);
  if (g.over) { busy = false; showEnd(); refresh(); return; }
  banner('ENEMY TURN', 600);
  await sleep(160);
  if (gen !== gameGen || g !== game) return; // menu/restart during the phase (F8)
  const events = E.enemyPhase(g);
  await playEvents(events, gen);
  if (gen !== gameGen || g !== game) return;
  if (!g.over) {
    E.startPlayerTurn(g);
    if (!g.over) banner(`TURN ${g.turn}`, 600);
    selected = nextHero();
  }
  busy = false; refresh();
  if (g.over) showEnd();
}

// P3: while any modal is open, game keyboard shortcuts are dead (see the
// keydown guard). Escape closes Help / cancels the confirm; Tab is trapped
// among the modal's own buttons so Enter cannot fire a button behind it.
let modalResolve = null; // confirmModal's resolver while it is open
function closeModal(value) {
  $('modal').hidden = true;
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(value); }
}
function confirmModal(text) {
  return new Promise((resolve) => {
    const m = $('modal'), card = $('modalCard');
    card.innerHTML = `<h2>End turn?</h2><p>${text}</p>
      <div style="display:flex;gap:.5rem"><button class="primary" id="mYes">End turn</button><button id="mNo">Keep playing</button></div>`;
    modalResolve = resolve;
    m.hidden = false;
    $('mYes').onclick = () => closeModal(true);
    $('mNo').onclick = () => closeModal(false);
    $('mNo').focus(); // safe default: Enter keeps playing
  });
}

// ---------- input ----------
function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - rect.left) / rect.width * g.w);
  const y = Math.floor((ev.clientY - rect.top) / rect.height * g.h);
  return E.inBounds(g, x, y) ? { x, y } : null;
}
canvas.addEventListener('pointermove', (ev) => { if (!g) return; hover = tileFromEvent(ev); cursor = hover || cursor; renderForecast(); });
canvas.addEventListener('pointerdown', async (ev) => {
  if (busy) { speedFactor = 3.2; return; }
  if (!g || screen !== 'game') return;
  audio();
  const tile = tileFromEvent(ev); if (!tile) return;
  hover = tile; cursor = tile;
  await clickTile(tile, ev.pointerType);
});
async function clickTile(tile, pointerType = 'mouse') {
  const gen = gameGen;
  if (g.phase !== 'player' || g.over) return;
  const clickedRaw = E.unitAt(g, tile.x, tile.y);
  // P4: a concealed Night Shade cannot be clicked, selected or struck by
  // probing her tile; the click behaves as if the tile were empty (the
  // move simply cannot path onto an occupied tile).
  const clicked = clickedRaw && E.isConcealedFromPlayer(g, E.lightMap(g), clickedRaw) ? null : clickedRaw;
  if (clicked && clicked.side === 'player') { selected = clicked; armed = null; sfx.select(); refresh(); return; }
  if (!selected || selected.side !== 'player') { if (clicked) { selected = clicked; armed = null; refresh(); } return; }
  if (clicked && clicked.side === 'enemy') {
    if (selected.ap < 1) { floater(clicked.x, clicked.y, 'No AP left', '#ff8a8a'); return; }
    const f = E.forecast(g, selected, clicked);
    if (!f.ok) { armed = null; floater(clicked.x, clicked.y, f.reason, '#ff8a8a'); banner(f.reason.toUpperCase(), 700); refresh(); return; }
    // F7: touch has no hover, so the first tap only shows the forecast;
    // a second tap on the same enemy commits the strike.
    if ((pointerType === 'touch' || pointerType === 'pen')
      && !(armed && armed.atkId === selected.id && armed.defId === clicked.id)) {
      armed = { atkId: selected.id, defId: clicked.id };
      sfx.select(); refresh(); return;
    }
    armed = null;
    busy = true; refresh();
    const ev = E.spendAttack(g, selected, clicked);
    await playEvents([ev], gen);
    if (gen !== gameGen) return;
    busy = false;
    // Forecast stays on screen after a touch strike: if the hero can act
    // again, the next tap on the same enemy commits (it was previewed).
    if ((pointerType === 'touch' || pointerType === 'pen')
      && selected.ap >= 1 && clicked.alive) armed = { atkId: selected.id, defId: clicked.id };
    if (selected.ap <= 0) selected = nextHero(selected);
    afterAction(); return;
  }
  armed = null;
  if (selected.ap >= 1) {
    busy = true; refresh();
    const events = E.spendMove(g, selected, tile, { playerView: true }); // Q2: plan as seen, bump on contact
    if (events) await playEvents(events, gen);
    if (gen !== gameGen) return;
    busy = false;
    if (!events) { floater(tile.x, tile.y, "Can't reach there", '#ff8a8a'); sfx.miss(); }
    afterAction();
  } else {
    floater(tile.x, tile.y, 'No AP left', '#ff8a8a');
  }
}
document.addEventListener('keydown', async (ev) => {
  // P3: a modal is modal for the keyboard too. O/E/L/U/Tab/arrows/Enter
  // must not act on the game behind Help, the tutorial or End-turn?.
  // Only the modal's own controls work: Escape, Tab among its buttons,
  // and native Enter/Space on the focused button.
  if (!$('modal').hidden) {
    if (ev.key === 'Escape') { ev.preventDefault(); closeModal(false); }
    else if (ev.key === 'Tab') {
      ev.preventDefault();
      const btns = [...$('modalCard').querySelectorAll('button:not(:disabled)')];
      if (btns.length) {
        const i = btns.indexOf(document.activeElement);
        btns[(i + (ev.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
      }
    }
    return;
  }
  if (busy && ev.key === ' ') { speedFactor = 3.2; return; }
  if (ev.key === 'm' || ev.key === 'M') { toggleMute(); return; }
  if (!g || screen !== 'game') return;
  if (!$('overlay').hidden) return; // win/lose overlay: no game keys behind it either
  const k = ev.key;
  if (k === 'Tab') { ev.preventDefault(); cycleHero(); }
  else if (k.startsWith('Arrow') || 'wasd'.includes(k.toLowerCase()) && k.length === 1) {
    ev.preventDefault();
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[k] || { W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] }[k];
    if (d) { cursor = { x: Math.max(0, Math.min(g.w - 1, cursor.x + d[0])), y: Math.max(0, Math.min(g.h - 1, cursor.y + d[1])) }; hover = cursor; renderForecast(); }
  }
  else if (k === 'Enter' && hover && !busy) { audio(); await clickTile(hover); }
  else if ((k === 'e' || k === 'E') && !busy) endTurn();
  else if (!busy && selected && selected.side === 'player') {
    const deny = (msg) => { floater(selected.x, selected.y, msg, '#ff8a8a'); sfx.miss(); };
    if (k === 'o' || k === 'O') act(() => { if (!E.setOverwatch(g, selected)) deny(E.CLASSES[selected.cls].range <= 1 ? 'Melee: no overwatch' : 'Cannot overwatch'); });
    if (k === 'h' || k === 'H') act(() => { if (!E.setHunker(g, selected)) deny('Hunker needs cover'); });
    if (k === 'l' || k === 'L') act(() => { if (E.toggleLantern(g, selected)) sfx.lantern(); else deny('Lantern locked this turn'); });
    if (k === 'u' || k === 'U') act(() => tryUndo(selected)); // Q1: blocked undo says why
    if (k === 'Escape') { selected = null; armed = null; refresh(); }
  }
});
$('btnEnd').onclick = () => { audio(); endTurn(); };

// ---------- screens ----------
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.hidden = false; }
function hideOverlay() { $('overlay').hidden = true; }
function showMenu() {
  gameGen++; // F8: any in-flight enemy phase now aborts instead of
             // calling startPlayerTurn() on the next game
  screen = 'menu'; g = null; selected = null; busy = false; armed = null; speedFactor = 1;
  hideBanner();
  $('overlay').classList.add('menu');
  canvas.width = 960; canvas.height = 720;
  $('missionInfo').textContent = 'Turn-based tactics of light & darkness';
  $('objective').textContent = '🏮 Light is territory. Darkness is a weapon.';
  $('unitCard').innerHTML = '<h2>How it works</h2><div class="blurb">Every lantern lights a binary circle of tiles. A target in light is +10 to hit and overwatch guards lit crossings. A snuffed Shade counts as darkness wherever she stands — even beside a lit lantern: attacks against her are -25, on a dark tile she cannot be shot at all, and her strike backstabs for 6, then her lantern flares, locked lit for the rest of the turn. Night Shades always telegraph ⚠ before they strike, and a hidden Night Shade is not drawn at all — her tile is unknown until she telegraphs or a hero stands beside her; movement highlights treat her tile as empty floor, and bumping into her stops you beside her. Every hit chance and damage number is shown, line by line, before you commit.</div>';
  $('actions').innerHTML = ''; $('forecast').hidden = true;
  $('log').innerHTML = '<div>Pick a mission. Progress and stars save locally.</div>';
  $('btnEnd').disabled = true;
  const stars = save.stars, unlocked = SHOT ? 6 : save.unlocked;
  showOverlay(`<h1>🏮 LANTERN LINE</h1>
    <p>Lead four lantern-bearers through six nights. Capture towers to move the light, flank cover, overwatch the crossings — and mind the Night Shades: they always telegraph before they strike.</p>
    <div class="missionGrid">${E.MISSIONS.map((m) => `
      <button data-mission="${m.id}" ${m.id > unlocked ? 'disabled' : ''}>
        <span class="st">${'★'.repeat(stars[m.id] || 0)}${'☆'.repeat(3 - (stars[m.id] || 0))}</span>
        <b>${m.id}. ${m.name}</b><br>${m.id > unlocked ? '🔒 finish the previous night' : m.brief}
      </button>`).join('')}
    </div>
    <p style="font-size:.9rem">Keyboard + mouse + touch · procedural audio · high-contrast & reduced-motion toggles above</p>`);
  document.querySelectorAll('[data-mission]').forEach((b) => b.onclick = () => { audio(); startMission(Number(b.dataset.mission)); });
}
function startMission(id) {
  gameGen++; // F8: clean restart, always turn 1
  const gen = gameGen;
  g = E.newGame(id, nextSeed());
  screen = 'game'; busy = false; armed = null; speedFactor = 1;
  particles = []; floaters = []; anims = [];
  $('overlay').classList.remove('menu'); hideBanner();
  canvas.width = g.w * 80; canvas.height = g.h * 80;
  selected = g.units.find((u) => u.side === 'player');
  cursor = { x: selected.x, y: selected.y }; hover = null;
  hideOverlay(); refresh();
  banner(g.mission.name.toUpperCase(), 1200);
  const teach = g.mission.teach || [];
  // Tutorial modal once per mission, not on every replay (M7).
  const teachKey = `ll-taught-${id}`;
  if (teach.length && !SHOT && localStorage.getItem(teachKey) !== '1') {
    // Q3: the tutorial waits for a free screen AND the player's own
    // phase — never another modal (End-turn? opened in the first
    // 350ms), never mid enemy phase covering its animation, never
    // over the win/lose overlay. Marked taught only once shown, so a
    // mission abandoned before it appears still teaches next time.
    const tryTeach = () => {
      if (gen !== gameGen || !g || g.over) return;
      if (busy || g.phase !== 'player' || !$('modal').hidden || !$('overlay').hidden) {
        setTimeout(tryTeach, 400); return;
      }
      localStorage.setItem(teachKey, '1');
      showHelp(`<h2>${g.mission.name}</h2><p>${g.mission.brief}</p><ul>${teach.map((t) => `<li>${t}</li>`).join('')}</ul>`, 'Begin');
    };
    setTimeout(tryTeach, 350);
  }
}
function showEnd() {
  if (!g || !g.over) return;
  hideBanner(); // M7: no banner text over the win/lose overlay
  const win = g.over.result === 'win';
  if (win) {
    sfx.win();
    const stars = save.stars;
    stars[g.mission.id] = Math.max(stars[g.mission.id] || 0, g.over.stars);
    save.stars = stars;
    save.unlocked = Math.max(save.unlocked, Math.min(6, g.mission.id + 1));
    burst(g.w >> 1, g.h >> 1, '#ffcf6e', 60);
  } else sfx.lose();
  const last = g.mission.id >= 6;
  showOverlay(`<h1>${win ? '🌅 DAWN BREAKS' : '🌑 THE LIGHT GOES OUT'}</h1>
    ${win ? `<div class="stars">${'★'.repeat(g.over.stars)}${'☆'.repeat(3 - g.over.stars)}</div>` : ''}
    <p>${win ? `Mission complete in ${g.turn} turns (par ${g.mission.par}) · heroes fallen: ${g.fallen} · enemies down: ${g.kills}.`
             : 'The darkness keeps this road tonight. Reposition the light, flank the cover, try again.'}</p>
    <div style="display:flex;gap:.6rem;flex-wrap:wrap;justify-content:center">
      ${win && !last ? `<button class="primary" id="ovNext">Next mission ➜</button>` : ''}
      <button id="ovRetry">↻ Replay mission</button>
      <button id="ovMenu">☰ Missions</button>
    </div>`);
  const next = $('ovNext'); if (next) next.onclick = () => startMission(g.mission.id + 1);
  $('ovRetry').onclick = () => startMission(g.mission.id);
  $('ovMenu').onclick = () => showMenu();
}
function showHelp(body, btn = 'Close') {
  const m = $('modal'), card = $('modalCard');
  card.innerHTML = `${body}<button class="primary" id="mClose">${btn}</button>`;
  modalResolve = null;
  m.hidden = false;
  $('mClose').onclick = () => closeModal(false);
  $('mClose').focus();
}
const HELP = `<h2>How to play LANTERN LINE</h2>
<p><b>Light is territory.</b> Each hero carries a lantern (Keeper radius 3, others 2; towers 3). Tiles are binary: lit (warm) or dark (blue). Walls block light and sight.</p>
<ul>
<li><b>2 AP</b> per hero: move + act, or move twice. Attacking ends the hero — except the Shade. Undo a move before acting (blocked while another unit stands on the tile you left).</li>
<li><b>Open forecast:</b> hover (or tap once on touch) an enemy to see every modifier before committing. Base 70–85, target in light +10, low cover −20, high cover −40, flank removes cover (+25 crit), long range −5/tile past 3, striking from darkness +15 and +1 damage, overwatch −15, Vanguard shield −1 damage. Clamped 5–95. The roll is logged. Darkness is a status for Shades: a snuffed Shade counts as darkness wherever she stands — even beside your lit lantern, where her tile looks lit — so attacks against her take −25, and on a dark tile ranged fire cannot target her at all.</li>
<li><b>Shade:</b> snuff her lantern (L, once per turn). Snuffed + dark tile = ranged enemies cannot target her. Snuffed anywhere, her strike is a backstab: 6 damage (5 + 1 darkness) against anyone, then her lantern flares and cannot be re-snuffed until her next turn. Lighting the lantern to reveal a Night Shade means staying lit through the enemy phase — undoing a move never restores the toggle or snuffs it again.</li>
<li><b>Overwatch (O, ranged heroes)</b> fires the moment an enemy has moved 2+ tiles this turn — split moves count too — and steps through a lit tile you can shoot, even if it ends in darkness. <b>Hunker (H)</b> doubles cover and needs cover beside you. <b>Keeper</b> heals another ally for up to 4 within 3 tiles and line of sight — walls block healing. <b>Vanguard</b> shields adjacent allies (−1 damage, shown in the forecast).</li>
<li><b>Night Shades</b> always show ⚠ one turn before striking — snuffed or lit, in darkness or beside your lantern. While hidden on a dark tile she is not drawn at all: her exact tile and HP are unknown until her tile is lit, a hero stands beside her, or she telegraphs — movement highlights and path previews treat her tile as empty floor, and if your path bumps into her you stop beside her and she is revealed. Move the target away, block her, or kill her while she telegraphs.</li>
<li>Every mission has a dawn deadline, shown in the HUD and objective (Hold: keep the tower lit through the enemy phase of turn 5). Stars: finish, no hero fallen, beat par (Hold: tower never lost). Progress saves in your browser; every attempt rolls a fresh seed.</li>
</ul>`;

// ---------- settings ----------
function applySettings() {
  document.body.classList.toggle('contrast', settings.contrast);
  $('btnMute').textContent = settings.mute ? '🔇' : '🔊';
  $('btnContrast').textContent = settings.contrast ? '●' : '◐';
  $('btnMotion').textContent = settings.motion ? '🐢' : '🐇';
}
function toggleMute() { settings.mute = !settings.mute; localStorage.setItem('ll-mute', settings.mute ? '1' : '0'); applySettings(); }
$('btnMute').onclick = toggleMute;
$('btnContrast').onclick = () => { settings.contrast = !settings.contrast; localStorage.setItem('ll-contrast', settings.contrast ? '1' : '0'); applySettings(); };
$('btnMotion').onclick = () => { settings.motion = !settings.motion; localStorage.setItem('ll-motion', settings.motion ? '1' : '0'); applySettings(); };
$('btnHelp').onclick = () => showHelp(HELP);
$('btnMenu').onclick = () => showMenu();

// ---------- screenshot staging (?shot=...&seed=..., never saves) ----------
function stageShot(kind) {
  settings.motion = true;
  if (kind === 'menu') { showMenu(); return; }
  // F10: honest staging. Every unit stands on a legal tile, every log line
  // comes from a real engine action, and the win shot has no live enemies.
  if (kind === 'cover') {
    startMission(6); hideOverlay(); $('modal').hidden = true;
    const [v, r, k, s] = g.units.filter((u) => u.side === 'player');
    Object.assign(v, { x: 3, y: 4 }); Object.assign(r, { x: 2, y: 4 });
    Object.assign(k, { x: 3, y: 5 }); Object.assign(s, { x: 2, y: 6, lantern: true });
    g.towers[0].owner = 'player'; g.turn = 4;
    const brute = g.units.find((u) => u.cls === 'brute');
    Object.assign(brute, { x: 7, y: 4 }); // low cover at (6,4) between Ranger and Brute
    selected = r; hover = { x: brute.x, y: brute.y };
    E.log(g, 'Vanguard lit the centre tower on turn 3.');
    E.spendAttack(g, r, brute); // real roll: log % always equals the panel %
    refresh(); return;
  }
  if (kind === 'stealth') {
    startMission(4); hideOverlay(); $('modal').hidden = true;
    const shade = g.units.find((u) => u.cls === 'shade');
    Object.assign(shade, { x: 6, y: 4, lantern: false });
    const es = g.units.find((u) => u.cls === 'eshade');
    Object.assign(es, { x: 8, y: 3, telegraph: true, lantern: false });
    const v = g.units.find((u) => u.cls === 'vanguard'); Object.assign(v, { x: 2, y: 4 });
    const k = g.units.find((u) => u.cls === 'keeper'); Object.assign(k, { x: 2, y: 6 });
    const brute = g.units.find((u) => u.cls === 'brute'); Object.assign(brute, { x: 8, y: 5 });
    const slingers = g.units.filter((u) => u.cls === 'slinger');
    Object.assign(slingers[0], { x: 8, y: 1 }); Object.assign(slingers[1], { x: 10, y: 6 });
    g.turn = 3; selected = shade;
    E.log(g, 'Shade snuffs her lantern. The dark hides her.');
    E.log(g, 'A Night Shade is about to strike from the dark!');
    refresh(); return;
  }
  if (kind === 'tower') {
    startMission(2); hideOverlay(); $('modal').hidden = true;
    g.towers[0].owner = 'player'; // top tower lit, bottom tower (6,7) next
    const [v, r, s] = g.units.filter((u) => u.side === 'player');
    Object.assign(v, { x: 5, y: 7 }); Object.assign(r, { x: 4, y: 6, overwatch: true });
    Object.assign(s, { x: 7, y: 7 });
    g.turn = 5; selected = v;
    E.log(g, 'One tower lit. One to go.');
    refresh(); return;
  }
  if (kind === 'win') {
    startMission(1); hideOverlay(); $('modal').hidden = true;
    const [v, s] = g.units.filter((u) => u.side === 'player');
    Object.assign(v, { x: 7, y: 3 }); Object.assign(s, { x: 6, y: 4, lantern: true });
    for (const e of g.units.filter((u) => u.side === 'enemy')) { e.alive = false; e.hp = 0; }
    g.kills = 2; g.turn = 3;
    E.captureTower(g, v); // real capture -> checkEnd -> win, 3 stars
    refresh(); showEnd(); return;
  }
  showMenu();
}

// test hook for headless playthroughs (read-only handle)
window.__lantern = { get game() { return g; }, startMission, endTurn, clickTile, E };

applySettings();
if (SHOT) stageShot(SHOT); else showMenu();
requestAnimationFrame(render);

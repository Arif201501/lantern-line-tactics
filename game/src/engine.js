// LANTERN LINE engine — pure turn-based tactics logic, no DOM, no network.
// Light is territory: every tile is binary lit or dark, computed from lantern
// radius with walls blocking line of sight. The same forecast function feeds
// the UI panel, the roll, the enemy AI and the headless balancing bot, so the
// number the player sees is always the number the game uses.

export const CLASSES = {
  vanguard: { name: 'Vanguard', side: 'player', hp: 12, move: 4, range: 1, base: 85, dmg: 4, light: 2, shape: 'shield', blurb: 'Melee wall. Adjacent allies take 1 less damage.' },
  ranger:   { name: 'Ranger',   side: 'player', hp: 8,  move: 4, range: 5, base: 75, dmg: 3, light: 2, shape: 'triangle', blurb: 'Long shot, needs line of sight. -5 per tile past 3.' },
  keeper:   { name: 'Lantern Keeper', side: 'player', hp: 9, move: 4, range: 3, base: 70, dmg: 2, light: 3, shape: 'flame', blurb: 'Widest light (radius 3). Heals an ally for 4.' },
  shade:    { name: 'Shade',    side: 'player', hp: 7,  move: 5, range: 1, base: 80, dmg: 3, light: 2, shape: 'diamond', blurb: 'Can snuff her lantern: hidden in darkness, backstab 5.' },
  brute:    { name: 'Brute',    side: 'enemy',  hp: 11, move: 4, range: 1, base: 80, dmg: 4, light: 2, shape: 'square', blurb: 'Enemy melee. Presses your Keeper.' },
  slinger:  { name: 'Slinger',  side: 'enemy',  hp: 7,  move: 4, range: 5, base: 70, dmg: 3, light: 2, shape: 'pentagon', blurb: 'Enemy ranged. Loves cover and overwatch.' },
  eshade:   { name: 'Night Shade', side: 'enemy', hp: 7, move: 5, range: 1, base: 75, dmg: 3, light: 2, shape: 'diamond', blurb: 'Stalks in darkness. Always telegraphs before it strikes.' },
};

// Tile legend: . floor  # wall (blocks move + sight + light)
// L low cover (blocks move, -20 when between)  H high cover (blocks move, -40)
// T lantern tower (walkable, capture it)  E exit zone (walkable)
export const MISSIONS = [
  {
    id: 1, name: 'First Light', par: 5, objective: 'capture', towersNeeded: 1,
    brief: 'Darkness hides. Light reveals. Take the tower.',
    teach: ['Click a hero, then a highlighted tile to move.', 'Enemies in your light are easier to hit (+10). In darkness: -25.', 'Stand on or beside the tower and press Capture.'],
    map: [
      '..........',
      '.##....##.',
      '.##..L...#',
      '....LL..T.',
      '.L......L.',
      '.##..H....',
      '....L..##.',
      '..........',
    ],
    players: [['vanguard', 1, 6], ['shade', 2, 7]],
    enemies: [['brute', 7, 2, 8], ['slinger', 8, 5, 6]],
  },
  {
    id: 2, name: 'Two Towers', par: 8, objective: 'capture', towersNeeded: 2,
    brief: 'Light both towers. Overwatch guards the crossings.',
    teach: ['Overwatch: fire on enemies that move 2+ tiles in your light (-15 to hit).'],
    map: [
      '............',
      '.##..T..##..',
      '....LLL.....',
      '.L...#...L..',
      '....LHL.....',
      '..L...#..L..',
      '.....LLL....',
      '..##..T..##.',
      '............',
    ],
    players: [['vanguard', 1, 7], ['ranger', 1, 4], ['shade', 2, 8]],
    enemies: [['brute', 6, 3], ['slinger', 9, 4], ['brute', 6, 5]],
  },
  {
    id: 3, name: 'Hold the Line', par: 5, objective: 'hold', holdTurns: 5,
    brief: 'Keep the tower lit for 5 turns. Waves are coming.',
    teach: ['The Keeper heals for 4 (2-turn cooldown). Hunker doubles cover.'],
    map: [
      '............',
      '...##....##.',
      '......L.....',
      '.L..L...L...',
      '.....T......',
      '...L...L..L.',
      '......H.....',
      '.##....##...',
      '............',
    ],
    players: [['vanguard', 4, 5], ['ranger', 6, 5], ['keeper', 5, 6]],
    enemies: [['brute', 1, 1, 9], ['slinger', 10, 2, 6]],
    waves: { 2: [['brute', 10, 7, 9], ['slinger', 1, 6]], 4: [['slinger', 5, 0, 6], ['eshade', 11, 4]] },
    towerOwner: 'player',
  },
  {
    id: 4, name: 'Dark Crossing', par: 8, objective: 'evac', evacNeeded: 3,
    brief: 'Get 3 heroes to the exit. The Shade walks unseen.',
    teach: ['Snuff the Shade lantern (L) and stay dark: ranged enemies cannot target her.'],
    map: [
      '............',
      '.##..##...EE',
      '....L....L..',
      '..#....#....',
      '....LL......',
      '.L....#..L..',
      '....#.......',
      '..##...##.EE',
      '............',
    ],
    players: [['vanguard', 1, 4], ['ranger', 1, 6], ['keeper', 2, 7], ['shade', 1, 2]],
    enemies: [['slinger', 6, 2, 6], ['brute', 7, 5, 9], ['slinger', 9, 6, 6], ['eshade', 8, 3, 6]],
  },
  {
    id: 5, name: 'The Snuffed Bell', par: 9, objective: 'bell',
    brief: 'Light the bell tower and clear the dark. They snuff it every 3 turns.',
    teach: ['While any enemy lives, the tower is snuffed on turn 3, 6, 9...'],
    map: [
      '............',
      '..##.....##.',
      '.....LL.....',
      '.L...##...L.',
      '.....T......',
      '.L...##...L.',
      '.....LL.....',
      '..##.....##.',
      '............',
    ],
    players: [['vanguard', 1, 7], ['ranger', 1, 4], ['keeper', 2, 8], ['shade', 1, 1]],
    enemies: [['brute', 8, 3], ['slinger', 10, 4], ['brute', 8, 5], ['eshade', 10, 7]],
  },
  {
    id: 6, name: 'Lantern Line', par: 10, objective: 'finale',
    brief: 'Take the centre tower. End both Night Shades.',
    teach: ['Everything at once: light, cover, stealth, overwatch.'],
    map: [
      '............',
      '.##..LL..##.',
      '....#....#..',
      '.L..L.T.L.L.',
      '....LHL.....',
      '.L..L...L.L.',
      '....#....#..',
      '.##..LL..##.',
      '............',
    ],
    players: [['vanguard', 1, 7], ['ranger', 1, 4], ['keeper', 2, 8], ['shade', 1, 1]],
    enemies: [['brute', 7, 2, 9], ['slinger', 10, 4, 6], ['brute', 7, 6, 9], ['eshade', 10, 1, 6], ['eshade', 10, 7, 6]],
  },
];

let uid = 1;
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function newGame(missionId, seed = 20261214) {
  const m = MISSIONS.find((x) => x.id === missionId) || MISSIONS[0];
  const h = m.map.length, w = m.map[0].length;
  const tiles = [];
  const towers = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = m.map[y][x];
    tiles.push(c);
    if (c === 'T') towers.push({ x, y, owner: m.towerOwner || null });
  }
  const mk = ([cls, x, y, hp]) => {
    const c = CLASSES[cls];
    return {
      id: uid++, cls, side: c.side, x, y, hp: hp ?? c.hp, maxHp: hp ?? c.hp,
      ap: 2, lantern: cls !== 'shade' && cls !== 'eshade',
      overwatch: false, hunkered: false, telegraph: false, cooldown: 0,
      alive: true, evacuated: false, movedTiles: 0, undo: null, acted: false,
    };
  };
  return {
    mission: m, w, h, tiles, towers,
    units: [...m.players.map(mk), ...m.enemies.map(mk)],
    turn: 1, phase: 'player', over: null, evacuated: 0,
    rng: makeRng(seed + missionId * 7919), seed,
    log: [`${m.name} — ${m.brief}`], kills: 0, fallen: 0,
  };
}

export const idx = (g, x, y) => y * g.w + x;
export const inBounds = (g, x, y) => x >= 0 && y >= 0 && x < g.w && y < g.h;
export const tileAt = (g, x, y) => (inBounds(g, x, y) ? g.tiles[idx(g, x, y)] : '#');
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const unitAt = (g, x, y) => g.units.find((u) => u.alive && !u.evacuated && u.x === x && u.y === y) || null;
export const isShade = (u) => u.cls === 'shade' || u.cls === 'eshade';

// Supercover line: every tile the segment touches. Walls block sight/light.
export function lineTiles(x0, y0, x1, y1) {
  const pts = [];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 4;
  let last = '';
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t);
    const k = x + ',' + y;
    if (k !== last) { pts.push([x, y]); last = k; }
  }
  return pts;
}
export function hasLoS(g, x0, y0, x1, y1) {
  const pts = lineTiles(x0, y0, x1, y1);
  for (let i = 1; i < pts.length - 1; i++) {
    if (tileAt(g, pts[i][0], pts[i][1]) === '#') return false;
  }
  return true;
}

// Binary light map: lit by any burning lantern (unit or captured tower,
// radius 3) with wall-blocked sight. Recomputed from scratch, always.
export function lightMap(g) {
  const lit = new Array(g.w * g.h).fill(false);
  const sources = [];
  for (const u of g.units) if (u.alive && !u.evacuated && u.lantern) sources.push({ x: u.x, y: u.y, r: CLASSES[u.cls].light });
  for (const t of g.towers) if (t.owner) sources.push({ x: t.x, y: t.y, r: 3 });
  for (const s of sources) {
    for (let y = s.y - s.r; y <= s.y + s.r; y++) for (let x = s.x - s.r; x <= s.x + s.r; x++) {
      if (!inBounds(g, x, y)) continue;
      if (Math.hypot(x - s.x, y - s.y) > s.r + 0.01) continue;
      if (hasLoS(g, s.x, s.y, x, y)) lit[idx(g, x, y)] = true;
    }
  }
  return lit;
}
export const isLit = (lit, g, x, y) => lit[idx(g, x, y)];
export function isHidden(g, lit, u) {
  return isShade(u) && !u.lantern && !isLit(lit, g, u.x, u.y) && !u.telegraph;
}

// Cover: the tile next to the target, stepped toward the attacker along the
// shot line. Cover only counts from that direction; cover elsewhere = flanked.
export function coverInfo(g, atk, def) {
  const pts = lineTiles(atk.x, atk.y, def.x, def.y);
  const before = pts.length >= 2 ? pts[pts.length - 2] : null;
  let cover = 0, kind = null;
  if (before && dist(atk, def) > 1) {
    const t = tileAt(g, before[0], before[1]);
    if (t === 'L') { cover = 20; kind = 'low'; }
    if (t === 'H') { cover = 40; kind = 'high'; }
  }
  let adjacentCover = false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const t = tileAt(g, def.x + dx, def.y + dy);
    if (t === 'L' || t === 'H') adjacentCover = true;
  }
  return { cover, kind, flanked: cover === 0 && adjacentCover && dist(atk, def) > 1 };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// The open forecast. Every modifier is a named line; the roll uses this sum.
export function forecast(g, atk, def, opts = {}) {
  const lit = opts.lit || lightMap(g);
  const c = CLASSES[atk.cls];
  const d = dist(atk, def);
  const lines = [{ label: `${c.name} base`, val: c.base }];
  let crit = 10;
  const fromDark = !isLit(lit, g, atk.x, atk.y);
  const backstab = isShade(atk) && fromDark;
  let dmg = backstab ? 5 : c.dmg;
  if (d > c.range) return { ok: false, reason: 'Out of range', lines, hit: 0, crit, dmg, dist: d };
  if (d > 1 && !hasLoS(g, atk.x, atk.y, def.x, def.y)) return { ok: false, reason: 'No line of sight', lines, hit: 0, crit, dmg, dist: d };
  if (d > 1 && isHidden(g, lit, def)) return { ok: false, reason: 'Hidden in darkness', lines, hit: 0, crit, dmg, dist: d };
  if (isLit(lit, g, def.x, def.y)) lines.push({ label: 'Target in light', val: 10 });
  else lines.push({ label: 'Target in darkness', val: -25 });
  const cov = coverInfo(g, atk, def);
  if (cov.cover) {
    const mult = def.hunkered ? 2 : 1;
    lines.push({ label: `${cov.kind === 'high' ? 'High' : 'Low'} cover${def.hunkered ? ' (hunkered x2)' : ''}`, val: -cov.cover * mult });
  } else if (cov.flanked) {
    crit += 25;
    lines.push({ label: 'Flanked (cover bypassed)', val: 0, crit: 25 });
  }
  if (c.range > 1 && d > 3) lines.push({ label: `Long range (${d} tiles)`, val: -5 * (d - 3) });
  if (fromDark && !isLit(lit, g, atk.x, atk.y)) {
    lines.push({ label: 'Strike from darkness', val: 15 });
    dmg += 1;
  }
  if (opts.overwatch) lines.push({ label: 'Overwatch reaction', val: -15 });
  const raw = lines.reduce((s, l) => s + l.val, 0);
  const hit = clamp(raw, 5, 95);
  if (hit !== raw) lines.push({ label: 'Clamped 5-95', val: hit - raw });
  return { ok: true, lines, hit, crit, dmg, dist: d, backstab, fromDark, flanked: cov.flanked, cover: cov.cover };
}

export function passable(g, x, y, self) {
  if (!inBounds(g, x, y)) return false;
  const t = tileAt(g, x, y);
  if (t === '#' || t === 'L' || t === 'H') return false;
  const u = unitAt(g, x, y);
  return !u || u === self;
}

// BFS movement: returns Map key "x,y" -> {x,y,cost,path:[[x,y],...]}
export function reachable(g, unit, budget = CLASSES[unit.cls].move) {
  const start = unit.x + ',' + unit.y;
  const seen = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] }]]);
  let frontier = [seen.get(start)];
  while (frontier.length) {
    const next = [];
    for (const cur of frontier) {
      if (cur.cost >= budget) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = cur.x + dx, y = cur.y + dy, k = x + ',' + y;
        if (seen.has(k) || !passable(g, x, y, unit)) continue;
        const node = { x, y, cost: cur.cost + 1, path: [...cur.path, [x, y]] };
        seen.set(k, node); next.push(node);
      }
    }
    frontier = next;
  }
  seen.delete(start);
  return seen;
}

export function log(g, msg) { g.log.push(msg); if (g.log.length > 60) g.log.shift(); }

// Apply an attack roll. Returns an event object for animation/log.
export function resolveAttack(g, atk, def, opts = {}) {
  const f = forecast(g, atk, def, opts);
  if (!f.ok) return { type: 'invalid', reason: f.reason, atk, def };
  const roll = 1 + Math.floor(g.rng() * 100);
  const hit = roll <= f.hit;
  let dmg = 0, crit = false;
  if (hit) {
    crit = g.rng() * 100 < f.crit;
    dmg = crit ? Math.ceil(f.dmg * 1.5) : f.dmg;
    // Vanguard shield: adjacent allied vanguard absorbs 1.
    const shielded = g.units.some((u) => u.alive && u.side === def.side && u.cls === 'vanguard' && u !== def && dist(u, def) === 1);
    if (shielded && dmg > 1) dmg -= 1;
    def.hp -= dmg;
  }
  const wasHidden = isHidden(g, lightMap(g), atk);
  if (f.fromDark && isShade(atk)) atk.lantern = true; // revealed by the strike
  else if (wasHidden) atk.lantern = true;
  atk.telegraph = false;
  log(g, `${CLASSES[atk.cls].name} -> ${CLASSES[def.cls].name}: ${f.hit}% roll ${roll} ${hit ? `HIT ${dmg}${crit ? ' CRIT' : ''}` : 'MISS'}`);
  let died = false;
  if (def.hp <= 0 && def.alive) {
    def.alive = false; def.hp = 0; died = true;
    if (def.side === 'enemy') g.kills++; else g.fallen++;
    log(g, `${CLASSES[def.cls].name} is down.`);
  }
  checkEnd(g);
  return { type: 'attack', atk, def, hit, crit, dmg, roll, forecast: f, died };
}

// Move a unit along a path (already validated). Overwatch reactions from the
// opposing side fire mid-path; events are returned in order for animation.
export function moveUnit(g, unit, path) {
  const events = [{ type: 'move', unit, path }];
  const steps = path.length - 1;
  unit.x = path[path.length - 1][0]; unit.y = path[path.length - 1][1];
  unit.movedTiles += steps;
  if (steps >= 2) {
    for (const w of g.units) {
      if (!w.alive || w.side === unit.side || !w.overwatch || !unit.alive) continue;
      const lit = lightMap(g);
      if (!isLit(lit, g, unit.x, unit.y)) continue;
      const f = forecast(g, w, unit, { overwatch: true, lit });
      if (!f.ok) continue;
      w.overwatch = false;
      log(g, `${CLASSES[w.cls].name} overwatch fires!`);
      events.push(resolveAttack(g, w, unit, { overwatch: true }));
      if (!unit.alive) break;
    }
  }
  return events;
}

export function spendMove(g, unit, dest) {
  const reach = reachable(g, unit);
  const node = reach.get(dest.x + ',' + dest.y);
  if (!node || unit.ap < 1) return null;
  unit.undo = { x: unit.x, y: unit.y, ap: unit.ap };
  unit.ap -= 1;
  const events = moveUnit(g, unit, node.path);
  if (events.some((e) => e.type === 'attack')) unit.undo = null; // no undo through fire
  log(g, `${CLASSES[unit.cls].name} moves to ${dest.x + 1},${dest.y + 1}.`);
  checkEnd(g);
  return events;
}
export function undoMove(g, unit) {
  if (!unit.undo) return false;
  unit.x = unit.undo.x; unit.y = unit.undo.y; unit.ap = unit.undo.ap; unit.undo = null;
  log(g, `${CLASSES[unit.cls].name} steps back (undo).`);
  return true;
}
// Attacking ends the unit, except the Shade who keeps her second AP.
export function spendAttack(g, atk, def) {
  if (atk.ap < 1) return null;
  const ev = resolveAttack(g, atk, def);
  if (ev.type === 'invalid') return ev;
  atk.ap = isShade(atk) ? atk.ap - 1 : 0;
  atk.undo = null; atk.acted = true;
  return ev;
}
export function setOverwatch(g, unit) {
  if (unit.ap < 1 || unit.hunkered) return false;
  unit.overwatch = true; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, `${CLASSES[unit.cls].name} on overwatch.`);
  return true;
}
export function setHunker(g, unit) {
  if (unit.ap < 1) return false;
  unit.hunkered = true; unit.overwatch = false; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, `${CLASSES[unit.cls].name} hunkers down (cover doubled).`);
  return true;
}
export function toggleLantern(g, unit) {
  if (!isShade(unit)) return false;
  unit.lantern = !unit.lantern;
  log(g, `${CLASSES[unit.cls].name} ${unit.lantern ? 'lights' : 'snuffs'} her lantern.`);
  return true;
}
export function heal(g, keeper, ally) {
  if (keeper.cls !== 'keeper' || keeper.ap < 1 || keeper.cooldown > 0) return null;
  if (dist(keeper, ally) > 3 || ally.side !== keeper.side || ally.hp >= ally.maxHp) return null;
  const amount = Math.min(4, ally.maxHp - ally.hp);
  ally.hp += amount; keeper.cooldown = 2; keeper.ap = 0; keeper.undo = null; keeper.acted = true;
  log(g, `Keeper heals ${CLASSES[ally.cls].name} +${amount}.`);
  return { type: 'heal', atk: keeper, def: ally, dmg: -amount };
}
export function captureTower(g, unit) {
  const t = g.towers.find((t) => Math.abs(t.x - unit.x) + Math.abs(t.y - unit.y) <= 1);
  if (!t || unit.ap < 1 || t.owner === unit.side) return false;
  t.owner = unit.side; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, `${CLASSES[unit.cls].name} lights the tower!`);
  checkEnd(g);
  return true;
}
export function evacuate(g, unit) {
  if (tileAt(g, unit.x, unit.y) !== 'E' || unit.ap < 1) return false;
  unit.evacuated = true; unit.ap = 0; g.evacuated++;
  log(g, `${CLASSES[unit.cls].name} escapes into the dawn (${g.evacuated}).`);
  checkEnd(g);
  return true;
}

export function objectiveText(g) {
  const m = g.mission;
  const owned = g.towers.filter((t) => t.owner === 'player').length;
  switch (m.objective) {
    case 'capture': return `Light ${m.towersNeeded} tower${m.towersNeeded > 1 ? 's' : ''} (${owned}/${m.towersNeeded})`;
    case 'hold': return `Tower ${owned ? 'lit' : 'DARK - relight it!'} at dawn: turn ${Math.min(g.turn, m.holdTurns)}/${m.holdTurns}`;
    case 'evac': return `Evacuate ${m.evacNeeded} heroes (${g.evacuated}/${m.evacNeeded})`;
    case 'bell': return `Tower ${owned ? 'lit' : 'dark'} + clear enemies (${g.units.filter((u) => u.side === 'enemy' && u.alive).length} left)`;
    case 'finale': {
      const shades = g.units.filter((u) => u.cls === 'eshade' && u.alive).length;
      return `Tower ${owned ? 'lit' : 'dark'} + end Night Shades (${shades} left)`;
    }
    default: return '';
  }
}

export function checkEnd(g) {
  if (g.over) return g.over;
  const m = g.mission;
  const playersAlive = g.units.filter((u) => u.side === 'player' && u.alive && !u.evacuated).length;
  const enemiesAlive = g.units.filter((u) => u.side === 'enemy' && u.alive).length;
  const owned = g.towers.filter((t) => t.owner === 'player').length;
  let win = false, lose = false;
  if (m.objective === 'capture' && owned >= m.towersNeeded) win = true;
  if (m.objective === 'evac' && g.evacuated >= m.evacNeeded) win = true;
  if (m.objective === 'bell' && owned >= 1 && enemiesAlive === 0) win = true;
  if (m.objective === 'finale' && owned >= 1 && !g.units.some((u) => u.cls === 'eshade' && u.alive)) win = true;
  if (playersAlive === 0 && g.evacuated < (m.evacNeeded || 99)) lose = true;
  if (m.objective === 'evac' && g.evacuated + playersAlive < m.evacNeeded) lose = true;
  if (g.turn > m.par + 6 && m.objective !== 'hold') lose = true;
  if (win) g.over = { result: 'win', stars: 1 + (g.fallen === 0 ? 1 : 0) + (g.turn <= m.par ? 1 : 0) };
  else if (lose) g.over = { result: 'lose', stars: 0 };
  if (g.over) log(g, g.over.result === 'win' ? `Victory in ${g.turn} turns — ${g.over.stars} star${g.over.stars > 1 ? 's' : ''}.` : 'The light goes out...');
  return g.over;
}

// Score one hypothetical shot from a tile, for AI and bot alike.
function shotScore(g, unit, from, target, lit) {
  const ghost = { ...unit, x: from.x, y: from.y };
  const f = forecast(g, ghost, target, { lit });
  if (!f.ok) return -Infinity;
  let s = (f.hit / 100) * f.dmg * 10;
  if (f.dmg >= target.hp) s += 25;                    // kill bonus
  s += (1 - target.hp / target.maxHp) * 6;            // focus the wounded
  if (target.cls === 'keeper') s += 5;                // press the Keeper
  if (f.flanked) s += 4;
  return s;
}
function tileScore(g, unit, pos, lit) {
  let s = 0;
  const cov = Math.max(...g.units.filter((u) => u.alive && u.side !== unit.side)
    .map((e) => coverInfo(g, e, { x: pos.x, y: pos.y }).cover), 0);
  s += cov / 10;
  const litHere = isLit(lit, g, pos.x, pos.y);
  if (isShade(unit) && !unit.lantern && !litHere) s += 6;   // darkness is home
  if (litHere && cov === 0) s -= 4;                          // exposed in light
  for (const t of g.towers) if (t.owner !== unit.side && dist(pos, t) <= 1) s += 8;
  return s;
}

// One unit's full activation for AI (enemy) or bot (player). Returns events.
// Enemy Shades never strike from hiding without a telegraph turn first.
export function aiActivate(g, unit) {
  const events = [];
  if (!unit.alive || unit.evacuated || g.over) return events;
  unit.ap = 2; unit.hunkered = false; unit.overwatch = false; unit.movedTiles = 0;
  if (unit.cooldown > 0) unit.cooldown--;
  const foes = () => g.units.filter((u) => u.alive && !u.evacuated && u.side !== unit.side);
  const allies = () => g.units.filter((u) => u.alive && !u.evacuated && u.side === unit.side);

  // Keeper heals a badly hurt ally first.
  if (unit.cls === 'keeper' && unit.cooldown === 0) {
    const hurt = allies().filter((a) => a.hp <= a.maxHp - 3 && dist(unit, a) <= 3)
      .sort((a, b) => a.hp - b.hp)[0];
    if (hurt) { const ev = heal(g, unit, hurt); if (ev) events.push(ev); return events; }
  }
  // Capture / evacuate if already in place.
  if (unit.side === 'player' && tileAt(g, unit.x, unit.y) === 'E' && evacuate(g, unit)) return events;
  const towerHere = g.towers.find((t) => dist(unit, t) <= 1 && t.owner !== unit.side);
  const wantsTower = unit.side === 'player' || g.mission.objective === 'hold';
  if (towerHere && wantsTower && captureTower(g, unit)) { events.push({ type: 'capture', unit }); return events; }

  // Evaluate move+shoot plans (including staying put).
  let lit = lightMap(g);
  const reach = reachable(g, unit);
  const spots = [{ x: unit.x, y: unit.y, path: [[unit.x, unit.y]], cost: 0 }, ...reach.values()];
  let best = null;
  for (const spot of spots) {
    let base = tileScore(g, unit, spot, lit) - spot.cost * 0.2 + g.rng() * 0.5;
    if (unit.side === 'player' && g.mission.objective === 'hold') base -= dist(spot, g.towers[0]) * 2.2;
    if (unit.side === 'player' && g.towers.some((t) => t.owner !== 'player' && dist(unit, t) <= 1)) base -= dist(spot, g.towers.find((t) => t.owner !== 'player')) * 3;
    for (const foe of foes()) {
      const s = shotScore(g, unit, spot, foe, lit);
      if (s === -Infinity) continue;
      const total = base + s;
      if (!best || total > best.total) best = { spot, foe, total };
    }
    // Approach value when no shot: close on objective / nearest foe.
    const goal = goalTile(g, unit);
    const approach = base - dist(spot, goal) * 1.6;
    if (!best || approach > best.total) {
      if (!best || best.foe == null || approach > best.total) best = { spot, foe: null, total: approach };
    }
  }
  if (!best) return events;
  if (unit.side === 'player' && g.mission.objective === 'evac' && best.foe && best.foe.hp > CLASSES[unit.cls].dmg + 1) {
    const goal = goalTile(g, unit);
    let run = null;
    for (const spot of spots) { const v = -dist(spot, goal) * 2 + tileScore(g, unit, spot, lit); if (!run || v > run.v) run = { spot, v }; }
    if (run) best = { spot: run.spot, foe: null, total: run.v };
  }

  const hiddenNow = isHidden(g, lit, unit);
  const mustTelegraph = unit.cls === 'eshade' && hiddenNow && !unit.telegraph && best.foe;
  if (best.spot.cost > 0 && unit.ap >= 1) {
    unit.ap -= 1;
    events.push(...moveUnit(g, unit, best.spot.path));
    if (!unit.alive || g.over) return events;
  }
  lit = lightMap(g);
  // After moving, capture/evacuate opportunistically.
  if (unit.side === 'player' && tileAt(g, unit.x, unit.y) === 'E' && unit.ap >= 1 && evacuate(g, unit)) return events;
  if (wantsTower && unit.ap >= 1 && captureTower(g, unit)) { events.push({ type: 'capture', unit }); return events; }

  if (mustTelegraph) {
    unit.telegraph = true; unit.ap = 0;
    log(g, 'A Night Shade is about to strike from the dark!');
    events.push({ type: 'telegraph', unit });
    return events;
  }
  if (best.foe && best.foe.alive && unit.ap >= 1) {
    const ev = spendAttack(g, unit, best.foe);
    if (ev && ev.type === 'attack') { events.push(ev); return events; }
  }
  // No shot: ranged units overwatch from cover, others hunker or advance again.
  if (unit.ap >= 1 && !g.over) {
    if (unit.side === 'player' && g.mission.objective === 'evac') {
      const goal = goalTile(g, unit);
      let step = null;
      for (const sp of reachable(g, unit).values()) { const v = -dist(sp, goal) * 2; if (!step || v > step.v) step = { s: sp, v }; }
      if (step && dist(step.s, goal) < dist(unit, goal)) { unit.ap -= 1; events.push(...moveUnit(g, unit, step.s.path)); if (tileAt(g, unit.x, unit.y) === 'E') { unit.ap = 1; evacuate(g, unit); } }
      else setHunker(g, unit);
    }
    else if (CLASSES[unit.cls].range > 1) setOverwatch(g, unit);
    else if (best.spot.cost === 0) setHunker(g, unit);
    else {
      const reach2 = reachable(g, unit);
      const goal = goalTile(g, unit);
      let step = null;
      for (const s of reach2.values()) {
        const v = -dist(s, goal) * 1.6 + tileScore(g, unit, s, lightMap(g));
        if (!step || v > step.v) step = { s, v };
      }
      if (step && dist(step.s, goal) < dist(unit, goal)) {
        unit.ap -= 1; events.push(...moveUnit(g, unit, step.s.path));
      } else setHunker(g, unit);
    }
  }
  return events;
}

function goalTile(g, unit) {
  const m = g.mission;
  if (unit.side === 'player') {
    if (m.objective === 'evac') {
      let best = null;
      for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++)
        if (tileAt(g, x, y) === 'E' && (!best || dist(unit, { x, y }) < dist(unit, best))) best = { x, y };
      if (best) return best;
    }
    const t = g.towers.find((t) => t.owner !== 'player');
    if (t) return t;
  } else {
    const t = g.towers.find((t) => t.owner === 'player');
    if (t && (m.objective === 'hold' || m.objective === 'bell')) return t;
  }
  const foes = g.units.filter((u) => u.alive && !u.evacuated && u.side !== unit.side);
  if (!foes.length) return { x: unit.x, y: unit.y };
  return foes.sort((a, b) => dist(unit, a) - dist(unit, b))[0];
}

// Full enemy phase, synchronous (UI replays events with animation).
export function enemyPhase(g) {
  const events = [];
  g.phase = 'enemy';
  for (const u of g.units.filter((u) => u.side === 'enemy')) {
    if (g.over) break;
    events.push(...aiActivate(g, u));
  }
  // Bell mission: the dark snuffs the tower every 3rd turn.
  if (g.mission.objective === 'bell' && g.turn % 3 === 0 && !g.over) {
    for (const t of g.towers) if (t.owner === 'player') { t.owner = null; log(g, 'The bell is snuffed! Light it again.'); events.push({ type: 'snuff', tower: t }); }
  }
  return events;
}

export function endPlayerTurn(g) {
  const m = g.mission;
  if (m.objective === 'hold' && g.turn >= m.holdTurns && !g.over) {
    if (g.towers.some((t) => t.owner === 'player')) {
      g.over = { result: 'win', stars: 1 + (g.fallen === 0 ? 1 : 0) + 1 };
      log(g, 'Dawn breaks. The line held!');
    } else {
      g.over = { result: 'lose', stars: 0 };
      log(g, 'Dawn breaks on a dark tower...');
    }
  }
  return g.over;
}

export function startPlayerTurn(g) {
  g.turn++;
  g.phase = 'player';
  const m = g.mission;
  if (m.waves && m.waves[g.turn]) {
    for (const [cls, x, y] of m.waves[g.turn]) {
      if (!unitAt(g, x, y)) {
        const c = CLASSES[cls];
        g.units.push({ id: uid++, cls, side: 'enemy', x, y, hp: c.hp, maxHp: c.hp, ap: 2, lantern: cls !== 'eshade', overwatch: false, hunkered: false, telegraph: false, cooldown: 0, alive: true, evacuated: false, movedTiles: 0, undo: null, acted: false });
        log(g, `More ${c.name}s emerge from the dark!`);
      }
    }
  }
  if (m.objective === 'hold' && g.turn > m.holdTurns && !g.over) {
    if (g.towers.some((t) => t.owner === 'player')) {
      g.over = { result: 'win', stars: 1 + (g.fallen === 0 ? 1 : 0) + 1 };
      log(g, 'Dawn breaks. The line held!');
    } else {
      g.over = { result: 'lose', stars: 0 };
      log(g, 'Dawn breaks on a dark tower...');
    }
  }
  for (const u of g.units) {
    if (u.side !== 'player') continue;
    u.ap = 2; u.hunkered = false; u.overwatch = false; u.movedTiles = 0; u.undo = null; u.acted = false;
    if (u.cooldown > 0) u.cooldown--;
  }
  checkEnd(g);
}

// Headless bot match for balancing: greedy player vs the real enemy AI.
export function simulate(missionId, seed) {
  const g = newGame(missionId, seed);
  let guard = 0;
  while (!g.over && guard++ < 40) {
    for (const u of g.units.filter((u) => u.side === 'player')) {
      if (g.over) break;
      if (u.alive && !u.evacuated) { u.ap = 2; aiActivate(g, u); }
    }
    if (g.over) break;
    endPlayerTurn(g);
    if (g.over) break;
    enemyPhase(g);
    if (g.over) break;
    startPlayerTurn(g);
  }
  return { result: g.over ? g.over.result : 'timeout', turns: g.turn, fallen: g.fallen, stars: g.over ? g.over.stars : 0 };
}

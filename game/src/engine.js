// LANTERN LINE engine — pure turn-based tactics logic, no DOM, no network.
// Light is territory: every tile is binary lit or dark, computed from lantern
// radius with walls blocking line of sight. The same forecast function feeds
// the UI panel, the roll, the enemy AI and the headless balancing bot, so the
// number the player sees is always the number the game uses.

export const CLASSES = {
  vanguard: { name: 'Vanguard', side: 'player', hp: 12, move: 4, range: 1, base: 85, dmg: 4, light: 2, shape: 'shield', blurb: 'Melee wall. Adjacent allies take 1 less damage.' },
  ranger:   { name: 'Ranger',   side: 'player', hp: 8,  move: 4, range: 5, base: 75, dmg: 3, light: 2, shape: 'triangle', blurb: 'Long shot, needs line of sight. -5 per tile past 3.' },
  keeper:   { name: 'Lantern Keeper', side: 'player', hp: 9, move: 4, range: 3, base: 70, dmg: 2, light: 3, shape: 'flame', blurb: 'Widest light (radius 3). Heals another ally up to 4 within 3 + line of sight.' },
  shade:    { name: 'Shade',    side: 'player', hp: 7,  move: 5, range: 1, base: 80, dmg: 3, light: 2, shape: 'diamond', blurb: 'Snuffed = darkness: hidden on dark tiles, backstab 6 vs anyone, attacks against her -25.' },
  brute:    { name: 'Brute',    side: 'enemy',  hp: 11, move: 4, range: 1, base: 80, dmg: 4, light: 2, shape: 'square', blurb: 'Enemy melee. Presses your Keeper.' },
  slinger:  { name: 'Slinger',  side: 'enemy',  hp: 7,  move: 4, range: 5, base: 70, dmg: 3, light: 2, shape: 'pentagon', blurb: 'Enemy ranged. Loves cover and overwatch.' },
  eshade:   { name: 'Night Shade', side: 'enemy', hp: 7, move: 5, range: 1, base: 75, dmg: 3, light: 2, shape: 'diamond', blurb: 'Stalks in darkness. Always telegraphs before it strikes.' },
};

// Tile legend: . floor  # wall (blocks move + sight + light)
// L low cover (blocks move, -20 when between)  H high cover (blocks move, -40)
// T lantern tower (walkable, capture it)  E exit zone (walkable)
export const MISSIONS = [
  {
    id: 1, name: 'First Light', par: 5, turnLimit: 11, objective: 'capture', towersNeeded: 1,
    brief: 'Darkness hides. Light reveals. Take the tower.',
    teach: ['Click a hero, then a highlighted tile to move.', 'Enemies in your light are easier to hit (+10). A snuffed Shade counts as darkness even beside a lit lantern: she cannot be shot on a dark tile, attacks against her are -25, and her strike backstabs for 6 — then she is revealed, locked lit that turn.', 'Stand on or beside the tower and press Capture. Win by the turn limit in the HUD.'],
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
    id: 2, name: 'Two Towers', par: 8, turnLimit: 14, objective: 'capture', towersNeeded: 2,
    brief: 'Light both towers. Overwatch guards the crossings.',
    teach: ['Overwatch: fire the moment an enemy has moved 2+ tiles this turn and steps through your light (-15 to hit). Splitting the move 1+1 does not dodge it.'],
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
    enemies: [['brute', 6, 3, 13], ['slinger', 9, 4, 8], ['brute', 7, 5, 13]],
  },
  {
    id: 3, name: 'Hold the Line', par: 5, turnLimit: 5, objective: 'hold', holdTurns: 5,
    brief: 'Keep the tower lit for 5 turns. Waves are coming.',
    teach: ['The Keeper heals another ally for up to 4 within 3 tiles and line of sight — walls block healing too (2-turn cooldown). Hunker doubles cover — it needs cover beside you.'],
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
    enemies: [['brute', 1, 1, 8], ['slinger', 10, 2, 5]],
    waves: { 2: [['brute', 10, 7, 6], ['slinger', 1, 6, 5]], 4: [['slinger', 5, 0, 5], ['eshade', 11, 4, 6]] },
    towerOwner: 'player',
  },
  {
    id: 4, name: 'Dark Crossing', par: 8, turnLimit: 14, objective: 'evac', evacNeeded: 3,
    brief: 'Get 3 heroes to the exit. The Shade walks unseen.',
    teach: ['Snuff the Shade lantern (L, once per turn) and stay on dark tiles: ranged enemies cannot target her there.'],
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
    players: [['vanguard', 1, 4], ['ranger', 1, 6], ['keeper', 2, 8], ['shade', 1, 2]],
    enemies: [['slinger', 7, 2, 7], ['brute', 8, 5, 10], ['slinger', 9, 6, 7], ['eshade', 9, 4, 7]],
    overwatchStart: ['slinger'],
  },
  {
    id: 5, name: 'The Snuffed Bell', par: 9, turnLimit: 15, objective: 'bell',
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
    enemies: [['brute', 8, 3, 13], ['slinger', 10, 4, 8], ['brute', 8, 5, 13], ['eshade', 10, 6, 8]],
  },
  {
    id: 6, name: 'Lantern Line', par: 10, turnLimit: 20, objective: 'finale',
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
    players: [['vanguard', 1, 8], ['ranger', 1, 4], ['keeper', 2, 8], ['shade', 1, 0]],
    enemies: [['brute', 7, 2, 10], ['slinger', 10, 4, 6], ['brute', 7, 6, 10], ['eshade', 8, 1, 6], ['eshade', 8, 7, 6]],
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
      overwatch: !!(m.overwatchStart && m.overwatchStart.includes(cls)), hunkered: false, telegraph: false, cooldown: 0,
      alive: true, evacuated: false, movedTiles: 0, undo: null, acted: false,
      snuffLocked: false, // revealed by a strike: cannot re-snuff until next own turn (F4)
      lanternToggled: false, // N6: at most one lantern toggle per own turn
    };
  };
  return {
    mission: m, w, h, tiles, towers,
    units: [...m.players.map(mk), ...m.enemies.map(mk)],
    turn: 1, phase: 'player', over: null, evacuated: 0,
    rng: makeRng(seed + missionId * 7919), seed,
    log: [`${m.name} — ${m.brief}`], kills: 0, fallen: 0,
    pendingWaves: [], towerLost: false,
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
// P4: what the player may know. A hidden enemy is not drawn, hovered or
// clicked at all — her exact tile is unknown — mirroring the AI's blindness
// to a hidden player Shade (M6). Two honest exceptions, same as the AI's:
// a hero standing beside her knows she is there, and a telegraphing Night
// Shade is revealed by her warning (isHidden is false while telegraphing).
export function isConcealedFromPlayer(g, lit, u) {
  if (u.side !== 'enemy' || !isHidden(g, lit, u)) return false;
  return !g.units.some((h) => h.side === 'player' && h.alive && !h.evacuated && dist(h, u) <= 1);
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

// Vanguard shield: an adjacent allied Vanguard absorbs 1 damage (min 1).
// Part of the forecast, so the panel, the lethal marker and the roll agree.
export function shieldedBy(g, def) {
  return g.units.some((u) => u.alive && !u.evacuated && u.side === def.side
    && u.cls === 'vanguard' && u !== def && dist(u, def) === 1);
}
const afterShield = (dmg, shielded) => (shielded && dmg > 1 ? dmg - 1 : dmg);

// Darkness is a STATUS for Shades, not just a tile (N1-N3): a melee tile is
// always lit by the opponent's adjacent lantern, so tile-light alone made
// backstab / telegraph / -25 impossible against normal units. A snuffed
// Shade strikes from darkness and is a darkness target wherever she stands;
// a dark tile still counts for anyone. Hidden (untargetable at range) stays
// narrower: snuffed AND on a dark tile (isHidden).
export const strikesFromDarkness = (g, lit, u) => (isShade(u) && !u.lantern) || !isLit(lit, g, u.x, u.y);
export const isDarknessTarget = (g, lit, u) => (isShade(u) && !u.lantern) || !isLit(lit, g, u.x, u.y);

// The open forecast. Every modifier is a named line; the roll uses this sum.
export function forecast(g, atk, def, opts = {}) {
  const lit = opts.lit || lightMap(g);
  const c = CLASSES[atk.cls];
  const d = dist(atk, def);
  const lines = [{ label: `${c.name} base`, val: c.base }];
  let crit = 10;
  const fromDark = strikesFromDarkness(g, lit, atk);
  const backstab = isShade(atk) && fromDark;
  let rawDmg = backstab ? 5 : c.dmg; // +1 from darkness below = backstab 6 total
  const shielded = shieldedBy(g, def);
  const dmgOf = () => afterShield(rawDmg, shielded);
  const critDmgOf = () => afterShield(Math.ceil(rawDmg * 1.5), shielded);
  if (d > c.range) return { ok: false, reason: 'Out of range', lines, hit: 0, crit, dmg: dmgOf(), critDmg: critDmgOf(), shielded, dist: d };
  if (d > 1 && !hasLoS(g, atk.x, atk.y, def.x, def.y)) return { ok: false, reason: 'No line of sight', lines, hit: 0, crit, dmg: dmgOf(), critDmg: critDmgOf(), shielded, dist: d };
  if (d > 1 && isHidden(g, lit, def)) return { ok: false, reason: 'Hidden in darkness', lines, hit: 0, crit, dmg: dmgOf(), critDmg: critDmgOf(), shielded, dist: d };
  if (isShade(def) && !def.lantern) lines.push({ label: 'Snuffed Shade in darkness', val: -25 });
  else if (isLit(lit, g, def.x, def.y)) lines.push({ label: 'Target in light', val: 10 });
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
  if (fromDark) {
    lines.push({ label: 'Strike from darkness', val: 15 });
    rawDmg += 1;
  }
  if (opts.overwatch) lines.push({ label: 'Overwatch reaction', val: -15 });
  const raw = lines.reduce((s, l) => s + l.val, 0);
  const hit = clamp(raw, 5, 95);
  if (hit !== raw) lines.push({ label: 'Clamped 5-95', val: hit - raw });
  return {
    ok: true, lines, hit, crit, dmg: dmgOf(), critDmg: critDmgOf(), rawDmg, shielded,
    dist: d, backstab, fromDark, flanked: cov.flanked, cover: cov.cover,
  };
}

export function passable(g, x, y, self, opts = {}) {
  if (!inBounds(g, x, y)) return false;
  const t = tileAt(g, x, y);
  if (t === '#' || t === 'L' || t === 'H') return false;
  const u = unitAt(g, x, y);
  if (!u || u === self) return true;
  // Q2: in the player's view a concealed Night Shade's tile is empty
  // floor, exactly as drawn (P4). Only the display/path layer may ask
  // for this; the real board (AI, spawning, enemy movement) never does.
  return !!opts.concealedAsEmpty && isConcealedFromPlayer(g, opts.lit || lightMap(g), u);
}

// BFS movement: returns Map key "x,y" -> {x,y,cost,path:[[x,y],...]}
export function reachable(g, unit, budget = CLASSES[unit.cls].move, opts = {}) {
  const view = opts.concealedAsEmpty ? { concealedAsEmpty: true, lit: opts.lit || lightMap(g) } : opts;
  const start = unit.x + ',' + unit.y;
  const seen = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] }]]);
  let frontier = [seen.get(start)];
  while (frontier.length) {
    const next = [];
    for (const cur of frontier) {
      if (cur.cost >= budget) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = cur.x + dx, y = cur.y + dy, k = x + ',' + y;
        if (seen.has(k) || !passable(g, x, y, unit, view)) continue;
        const node = { x, y, cost: cur.cost + 1, path: [...cur.path, [x, y]] };
        seen.set(k, node); next.push(node);
      }
    }
    frontier = next;
  }
  seen.delete(start);
  return seen;
}

// Q2: what the movement highlight and path preview may show. Identical
// to the board with the concealed Night Shade absent — her tile and the
// tiles beyond it highlight with the same costs and paths as empty
// floor, so the highlight cannot betray her exact tile before contact.
export const reachableForPlayer = (g, unit, lit) => reachable(g, unit, undefined, { concealedAsEmpty: true, lit });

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
    dmg = crit ? f.critDmg : f.dmg; // shield already inside the forecast (F2)
    def.hp -= dmg;
  }
  if (isShade(atk)) {
    // N1: a snuffed Shade's strike always reveals her — backstab against a
    // normal lit enemy included — and locks her lit for the rest of the
    // turn (F4). A lit Shade who strikes is locked too, so she cannot
    // hit-and-hide by snuffing right after the attack.
    atk.lantern = true;
    atk.snuffLocked = true;
  }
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

// Move a unit along a path (already validated), one tile at a time.
// Overwatch (F5): a watcher fires the moment the mover has moved 2+ tiles
// this turn (accumulated across separate move actions, so 1+1 does not
// dodge it) AND steps onto a lit tile the watcher can shoot — even if the
// move later ends in darkness. Events are split into move segments around
// each shot so animation shows the shot where it really happens.
export function moveUnit(g, unit, path) {
  const events = [];
  let segment = [path[0]];
  const flush = () => { if (segment.length > 1) events.push({ type: 'move', unit, path: segment }); segment = [[unit.x, unit.y]]; };
  for (let i = 1; i < path.length; i++) {
    unit.x = path[i][0]; unit.y = path[i][1];
    unit.movedTiles += 1;
    segment.push(path[i]);
    if (unit.movedTiles < 2) continue;
    for (const w of g.units) {
      if (!w.alive || w.evacuated || w.side === unit.side || !w.overwatch || !unit.alive) continue;
      if (w.cls === 'eshade' && !w.telegraph) continue; // N2: no untelegraphed strike, overwatch included
      const lit = lightMap(g);
      if (!isLit(lit, g, unit.x, unit.y)) continue; // dark tile: no shot (yet)
      const f = forecast(g, w, unit, { overwatch: true, lit });
      if (!f.ok) continue; // out of range / no LoS: watcher stays ready for a later tile
      w.overwatch = false;
      log(g, `${CLASSES[w.cls].name} overwatch fires!`);
      flush();
      events.push(resolveAttack(g, w, unit, { overwatch: true }));
      if (!unit.alive) break;
    }
    if (!unit.alive) break; // died mid-path: stays on the tile where it fell
  }
  flush();
  if (!events.length) events.push({ type: 'move', unit, path: [path[0], [unit.x, unit.y]] });
  return events;
}

export function spendMove(g, unit, dest, opts = {}) {
  // Q2: a player-ordered move plans on the player's view (concealed
  // tile = empty floor, same as the highlight). The truth is applied
  // only on contact: if the planned path steps onto the concealed
  // Night Shade, the hero stops on the tile beside her — now adjacent,
  // she is revealed — instead of stacking onto her tile or passing
  // through. Nothing before that bump reveals where she was.
  const viewLit = opts.playerView ? lightMap(g) : null;
  const reach = opts.playerView ? reachableForPlayer(g, unit, viewLit) : reachable(g, unit);
  const node = reach.get(dest.x + ',' + dest.y);
  if (!node || unit.ap < 1) return null;
  let path = node.path, bumped = null;
  if (opts.playerView) {
    const lit = viewLit;
    const hit = path.findIndex(([x, y], i) => {
      if (i === 0) return false;
      const u = unitAt(g, x, y);
      return !!u && u !== unit && isConcealedFromPlayer(g, lit, u);
    });
    if (hit > 0) {
      bumped = unitAt(g, path[hit][0], path[hit][1]);
      path = path.slice(0, hit); // stop beside her, never on her tile
      if (path.length < 2) return null; // unreachable in play: adjacency reveals her first
    }
  }
  // P1: the snapshot deliberately excludes lantern state. Undoing a move
  // must never restore the once-per-turn toggle allowance or snuff a
  // lantern that was lit after the move (its light may already have
  // revealed a Night Shade for a teammate's shot): staying lit through
  // the enemy phase is the promise, undo or not.
  unit.undo = { x: unit.x, y: unit.y, ap: unit.ap, movedTiles: unit.movedTiles };
  unit.ap -= 1;
  const events = moveUnit(g, unit, path);
  if (events.some((e) => e.type === 'attack')) unit.undo = null; // no undo through fire
  // N5/Q4: never claim a destination the unit did not reach alive, and
  // never say "never reaches" about the very tile it fell on.
  if (!unit.alive) {
    log(g, unit.x === dest.x && unit.y === dest.y
      ? `${CLASSES[unit.cls].name} falls at ${unit.x + 1},${unit.y + 1} — the tile it was making for.`
      : `${CLASSES[unit.cls].name} falls at ${unit.x + 1},${unit.y + 1} — never reaches ${dest.x + 1},${dest.y + 1}.`);
  } else if (bumped && unit.x === path[path.length - 1][0] && unit.y === path[path.length - 1][1]) {
    events.push({ type: 'bump', unit, def: bumped });
    log(g, `${CLASSES[unit.cls].name} bumps into a Night Shade and stops at ${unit.x + 1},${unit.y + 1}!`);
  } else {
    log(g, `${CLASSES[unit.cls].name} moves to ${unit.x + 1},${unit.y + 1}.`);
  }
  checkEnd(g);
  return events;
}
export function undoMove(g, unit) {
  if (!unit.undo) return false;
  // Q1: the tile the unit left may have been taken since (another hero
  // moved onto it). Undoing onto an occupied tile would stack two
  // units on one tile, so refuse, keep the snapshot, and say why —
  // once the occupant moves away the same undo works again.
  const occupant = unitAt(g, unit.undo.x, unit.undo.y);
  if (occupant && occupant !== unit) {
    log(g, `${CLASSES[unit.cls].name} cannot step back — that tile is occupied.`);
    return false;
  }
  // Position/AP/movedTiles only (P1): lantern, lanternToggled and
  // snuffLocked keep their current values, so a toggle spent after the
  // move stays spent and a lit lantern stays lit.
  unit.x = unit.undo.x; unit.y = unit.undo.y; unit.ap = unit.undo.ap;
  unit.movedTiles = unit.undo.movedTiles;
  unit.undo = null;
  log(g, `${CLASSES[unit.cls].name} steps back (undo).`);
  return true;
}
// Attacking ends the unit, except the Shade who keeps her second AP.
export function spendAttack(g, atk, def) {
  if (atk.ap < 1) return null;
  // N2, every path: a Night Shade never strikes without a telegraph turn
  // first — snuffed or lit, dark tile or beside a hero's lantern. The AI
  // turns this into a telegraph event; any other caller is refused.
  if (atk.cls === 'eshade' && !atk.telegraph) return { type: 'invalid', reason: 'Night Shade must telegraph first', atk, def };
  const ev = resolveAttack(g, atk, def);
  if (ev.type === 'invalid') return ev;
  atk.ap = isShade(atk) ? atk.ap - 1 : 0;
  atk.undo = null; atk.acted = true;
  return ev;
}
export function hasAdjacentCover(g, unit) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const t = tileAt(g, unit.x + dx, unit.y + dy);
    return t === 'L' || t === 'H';
  });
}
export function setOverwatch(g, unit) {
  // Melee overwatch is near-useless (range 1, mover must end adjacent in
  // light): not offered, for player or AI (M7).
  if (unit.ap < 1 || unit.hunkered || CLASSES[unit.cls].range <= 1) return false;
  unit.overwatch = true; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, `${CLASSES[unit.cls].name} on overwatch.`);
  return true;
}
export function setHunker(g, unit) {
  // Hunker only doubles cover; in the open it does nothing, so it is not
  // offered there (M7).
  if (unit.ap < 1 || !hasAdjacentCover(g, unit)) return false;
  unit.hunkered = true; unit.overwatch = false; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, `${CLASSES[unit.cls].name} hunkers down (cover doubled).`);
  return true;
}
export function toggleLantern(g, unit) {
  if (!isShade(unit)) return false;
  // F4: a Shade revealed by her own strike cannot re-snuff for free in the
  // same turn. The lock clears at the start of her side's next turn.
  if (unit.lantern && unit.snuffLocked) {
    log(g, `${CLASSES[unit.cls].name} is revealed — she cannot snuff her lantern again this turn.`);
    return false;
  }
  // N6: one toggle per own turn. Lighting the lantern to help a forecast
  // or reveal a Night Shade, then snuffing again before the enemy phase,
  // is no longer free.
  if (unit.lanternToggled) {
    log(g, `${CLASSES[unit.cls].name} already toggled her lantern this turn.`);
    return false;
  }
  unit.lantern = !unit.lantern;
  unit.lanternToggled = true;
  log(g, `${CLASSES[unit.cls].name} ${unit.lantern ? 'lights' : 'snuffs'} her lantern.`);
  return true;
}
export function heal(g, keeper, ally) {
  if (keeper.cls !== 'keeper' || keeper.ap < 1 || keeper.cooldown > 0) return null;
  if (ally === keeper) return null; // heals another ally, never herself (M4)
  // N4: walls block healing like they block light and sight.
  if (dist(keeper, ally) > 3 || !hasLoS(g, keeper.x, keeper.y, ally.x, ally.y)
    || ally.side !== keeper.side || !ally.alive || ally.evacuated || ally.hp >= ally.maxHp) return null;
  const amount = Math.min(4, ally.maxHp - ally.hp);
  ally.hp += amount; keeper.cooldown = 2; keeper.ap = 0; keeper.undo = null; keeper.acted = true;
  log(g, `Keeper heals ${CLASSES[ally.cls].name} +${amount}.`);
  return { type: 'heal', atk: keeper, def: ally, dmg: -amount };
}
export function captureTower(g, unit) {
  const t = g.towers.find((t) => Math.abs(t.x - unit.x) + Math.abs(t.y - unit.y) <= 1);
  if (!t || unit.ap < 1 || t.owner === unit.side) return false;
  if (t.owner === 'player' && unit.side === 'enemy') g.towerLost = true;
  t.owner = unit.side; unit.ap = 0; unit.undo = null; unit.acted = true;
  log(g, unit.side === 'player' ? `${CLASSES[unit.cls].name} lights the tower!` : `${CLASSES[unit.cls].name} seizes the tower — its light turns against you!`);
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

// The dawn deadline is part of the mission, shown in HUD + objective (F6).
export const turnLimit = (g) => g.mission.turnLimit ?? (g.mission.par + 6);

export function objectiveText(g) {
  const m = g.mission;
  const owned = g.towers.filter((t) => t.owner === 'player').length;
  const by = m.objective === 'hold' ? '' : ` · win by turn ${turnLimit(g)}`;
  switch (m.objective) {
    case 'capture': return `Light ${m.towersNeeded} tower${m.towersNeeded > 1 ? 's' : ''} (${owned}/${m.towersNeeded})${by}`;
    case 'hold': return `Keep the tower lit through turn ${m.holdTurns} (now ${Math.min(g.turn, m.holdTurns)}/${m.holdTurns})${owned ? '' : ' — TOWER DARK, relight it!'}`;
    case 'evac': return `Evacuate ${m.evacNeeded} heroes (${g.evacuated}/${m.evacNeeded})${by}`;
    case 'bell': return `Tower ${owned ? 'lit' : 'dark'} + clear enemies (${g.units.filter((u) => u.side === 'enemy' && u.alive).length} left)${by}`;
    case 'finale': {
      const shades = g.units.filter((u) => u.cls === 'eshade' && u.alive).length;
      return `Tower ${owned ? 'lit' : 'dark'} + end Night Shades (${shades} left)${by}`;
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
  if (g.turn > turnLimit(g) && m.objective !== 'hold') lose = true; // dawn deadline, shown in HUD (F6)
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
  // Only foes the unit can actually see count (M6: no omniscience about a
  // hidden Shade).
  const cov = Math.max(...g.units.filter((u) => u.alive && !u.evacuated && u.side !== unit.side && !isHidden(g, lit, u))
    .map((e) => coverInfo(g, e, { x: pos.x, y: pos.y }).cover), 0);
  s += cov / 10;
  const litHere = isLit(lit, g, pos.x, pos.y);
  if (isShade(unit) && !unit.lantern && !litHere) s += 6;   // darkness is home
  if (litHere && cov === 0) s -= 4;                          // exposed in light
  for (const t of g.towers) if (t.owner !== unit.side && dist(pos, t) <= 1) s += 8;
  return s;
}

// One unit's full activation for AI (enemy) or bot (player). Returns events.
// Night Shades never strike without a telegraph turn first (N2) — whatever
// tile they end their move on, snuffed or lit, beside a hero or in darkness.
export function aiActivate(g, unit) {
  const wasTelegraph = unit.telegraph;
  const events = aiActivateInner(g, unit);
  // A telegraph that was not used this activation expires, so a stale
  // warning never grants a free dark strike on a later turn.
  if (wasTelegraph && unit.telegraph
    && !events.some((e) => e.type === 'attack' && e.atk === unit)
    && !events.some((e) => e.type === 'telegraph')) unit.telegraph = false;
  return events;
}
function aiActivateInner(g, unit) {
  const events = [];
  if (!unit.alive || unit.evacuated || g.over) return events;
  unit.ap = 2; unit.hunkered = false; unit.overwatch = false; unit.movedTiles = 0;
  unit.snuffLocked = false; // new own turn: may snuff again (F4)
  unit.lanternToggled = false; // new own turn: one fresh toggle (N6)
  // A Shade revealed last turn snuffs again now that the lock has cleared
  // — the other side had a full turn to shoot her while lit. (Bot Shade
  // included: the sim must play the stealth loop a human would.)
  if (isShade(unit) && unit.lantern) toggleLantern(g, unit);
  if (unit.cooldown > 0) unit.cooldown--;
  // Known foes only (M6): a hidden Shade is unknown unless already adjacent.
  const lit0 = lightMap(g);
  const foes = () => g.units.filter((u) => u.alive && !u.evacuated && u.side !== unit.side
    && (!isHidden(g, lit0, u) || dist(unit, u) <= 1));
  const allies = () => g.units.filter((u) => u.alive && !u.evacuated && u.side === unit.side);

  // Keeper heals a badly hurt ally first (never herself, M4).
  if (unit.cls === 'keeper' && unit.cooldown === 0) {
    const hurt = allies().filter((a) => a !== unit && a.hp <= a.maxHp - 3 && dist(unit, a) <= 3
      && hasLoS(g, unit.x, unit.y, a.x, a.y)) // N4: no healing through walls
      .sort((a, b) => a.hp - b.hp)[0];
    if (hurt) { const ev = heal(g, unit, hurt); if (ev) events.push(ev); return events; }
  }
  // Capture / evacuate if already in place. Enemies retake towers in every
  // mission, not just Hold (M6).
  if (unit.side === 'player' && tileAt(g, unit.x, unit.y) === 'E' && evacuate(g, unit)) return events;
  const towerHere = g.towers.find((t) => dist(unit, t) <= 1 && t.owner !== unit.side);
  const wantsTower = true;
  // Enemies retake towers (M6), but a defender in reach is fought first —
  // otherwise every tower is stolen the moment an enemy steps beside it,
  // including on the final Hold phase with no chance to answer.
  const hasShot = () => foes().some((f) => forecast(g, unit, f).ok);
  if (towerHere && (unit.side === 'player' || !hasShot()) && captureTower(g, unit)) { events.push({ type: 'capture', unit }); return events; }

  // Evaluate move+shoot plans (including staying put).
  let lit = lightMap(g);
  const reach = reachable(g, unit);
  const spots = [{ x: unit.x, y: unit.y, path: [[unit.x, unit.y]], cost: 0 }, ...reach.values()];
  const goal = goalTile(g, unit); // once, not per spot (lightMap is pricey)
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
    const approach = base - dist(spot, goal) * 1.6;
    if (!best || approach > best.total) {
      if (!best || best.foe == null || approach > best.total) best = { spot, foe: null, total: approach };
    }
  }
  if (!best) return events;
  if (unit.side === 'player' && g.mission.objective === 'evac' && best.foe && best.foe.hp > CLASSES[unit.cls].dmg + 1) {
    let run = null;
    for (const spot of spots) { const v = -dist(spot, goal) * 2 + tileScore(g, unit, spot, lit); if (!run || v > run.v) run = { spot, v }; }
    if (run) best = { spot: run.spot, foe: null, total: run.v };
  }

  if (best.spot.cost > 0 && unit.ap >= 1) {
    unit.ap -= 1;
    events.push(...moveUnit(g, unit, best.spot.path));
    if (!unit.alive || g.over) return events;
  }
  lit = lightMap(g);
  // After moving, capture/evacuate opportunistically (enemies: only when
  // no defender is in reach to fight instead, see above).
  if (unit.side === 'player' && tileAt(g, unit.x, unit.y) === 'E' && unit.ap >= 1 && evacuate(g, unit)) return events;
  if (wantsTower && unit.ap >= 1 && (unit.side === 'player' || !hasShot()) && captureTower(g, unit)) { events.push({ type: 'capture', unit }); return events; }

  // N2: decide from the END of the move. A Night Shade that would strike
  // ANYONE — hero with a lit lantern beside her included — telegraphs
  // instead unless she already telegraphed last turn. No exceptions;
  // spendAttack refuses an untelegraphed Night Shade strike as a backstop.
  if (unit.cls === 'eshade' && !unit.telegraph && best.foe && best.foe.alive && unit.ap >= 1) {
    const f = forecast(g, unit, best.foe, { lit });
    if (f.ok) {
      unit.telegraph = true; unit.ap = 0;
      log(g, 'A Night Shade is about to strike from the dark!');
      events.push({ type: 'telegraph', unit });
      return events;
    }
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
  const lit = lightMap(g);
  // Known foes only (M6): never beeline to a hidden Shade's exact tile.
  const foes = g.units.filter((u) => u.alive && !u.evacuated && u.side !== unit.side
    && (!isHidden(g, lit, u) || dist(unit, u) <= 1));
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
    // Enemies retake a player-lit tower in every mission (M6) when it is
    // the mission focus, nearby, or there is no visible foe to press.
    const t = g.towers.find((t) => t.owner === 'player');
    if (t && (m.objective === 'hold' || m.objective === 'bell' || dist(unit, t) <= 6 || !foes.length)) return t;
  }
  if (!foes.length) {
    const t = g.towers.find((t) => t.owner !== unit.side);
    return t || { x: g.w >> 1, y: g.h >> 1 }; // patrol the centre, not the hidden foe
  }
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
  // Hold the Line is NOT decided here (M2): the enemy still gets its 5th
  // phase. Dawn is judged in startPlayerTurn, after that phase.
  return checkEnd(g);
}

// Spawn one wave unit (M3): exact tile if free, else the nearest free
// passable tile; if the whole board is blocked it queues for next turn
// instead of silently vanishing. The mission HP override is honoured.
function spawnWaveUnit(g, [cls, x, y, hp]) {
  const c = CLASSES[cls];
  let spot = null;
  const candidates = [];
  for (let yy = 0; yy < g.h; yy++) for (let xx = 0; xx < g.w; xx++)
    candidates.push({ x: xx, y: yy, d: Math.abs(xx - x) + Math.abs(yy - y) });
  candidates.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  for (const cand of candidates) {
    if (passable(g, cand.x, cand.y, null)) { spot = cand; break; }
  }
  if (!spot) {
    g.pendingWaves.push([cls, x, y, hp]);
    log(g, `Something stirs in the dark, but every approach is blocked...`);
    return false;
  }
  g.units.push({
    id: uid++, cls, side: 'enemy', x: spot.x, y: spot.y,
    hp: hp ?? c.hp, maxHp: hp ?? c.hp, ap: 2, lantern: cls !== 'eshade',
    overwatch: false, hunkered: false, telegraph: false, cooldown: 0,
    alive: true, evacuated: false, movedTiles: 0, undo: null, acted: false, snuffLocked: false, lanternToggled: false,
  });
  log(g, spot.d === 0
    ? `A ${c.name} emerges from the dark!`
    : `A ${c.name} emerges from the dark beside the blocked approach!`);
  return true;
}

export function startPlayerTurn(g) {
  g.turn++;
  g.phase = 'player';
  const m = g.mission;
  // Dawn after the final enemy phase decides Hold (M2). Stars are honest:
  // finish + no hero fallen + tower never lost (par is the hold itself,
  // so no free par star).
  if (m.objective === 'hold' && g.turn > m.holdTurns && !g.over) {
    if (g.towers.some((t) => t.owner === 'player')) {
      g.over = { result: 'win', stars: 1 + (g.fallen === 0 ? 1 : 0) + (g.towerLost ? 0 : 1) };
      log(g, 'Dawn breaks. The line held!');
    } else {
      g.over = { result: 'lose', stars: 0 };
      log(g, 'Dawn breaks on a dark tower...');
    }
    return g.over;
  }
  if (g.pendingWaves.length) {
    const queued = g.pendingWaves; g.pendingWaves = [];
    for (const w of queued) spawnWaveUnit(g, w);
  }
  if (m.waves && m.waves[g.turn]) {
    for (const w of m.waves[g.turn]) spawnWaveUnit(g, w);
  }
  for (const u of g.units) {
    if (u.side !== 'player') continue;
    u.ap = 2; u.hunkered = false; u.overwatch = false; u.movedTiles = 0; u.undo = null; u.acted = false;
    u.snuffLocked = false; // new turn: a revealed Shade may snuff again (F4)
    u.lanternToggled = false; // new turn: one fresh lantern toggle (N6)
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

// Unit tests for the LANTERN LINE rules. Run: node tests/engine.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as E from '../game/src/engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };
const fresh = () => E.newGame(6, 42);
const unit = (g, cls) => g.units.find((u) => u.cls === cls);
const place = (u, x, y) => { u.x = x; u.y = y; };

test('forecast: lit target +10, dark target -25, clamp 5-95', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  place(r, 1, 4); place(b, 3, 4); // brute inside ranger light (r2)
  let f = E.forecast(g, r, b);
  assert.equal(f.ok, true);
  assert.ok(f.lines.some((l) => l.label === 'Target in light' && l.val === 10));
  place(b, 5, 3); b.lantern = false; // dark tile, still in range 5
  for (const u of g.units) if (u !== r && u !== b) place(u, 0, 8);
  f = E.forecast(g, r, b);
  assert.ok(f.lines.some((l) => l.label === 'Target in darkness' && l.val === -25));
  assert.ok(f.hit >= 5 && f.hit <= 95);
});

test('cover: low -20 / high -40 from the front, flank removes it +25 crit', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  // Mission 6 map row 4: "....LHL....." low at 4, high at 5, low at 6
  place(r, 2, 4); place(b, 7, 4);
  let cov = E.coverInfo(g, r, b);
  assert.equal(cov.cover, 20); // low cover at x=6 sits before the brute
  place(b, 6, 3); place(r, 6, 6); // shot from below, low cover at (6,4) between
  cov = E.coverInfo(g, r, b);
  assert.equal(cov.cover, 20);
  place(r, 9, 3); // from the side: cover no longer between -> flanked
  cov = E.coverInfo(g, r, b);
  assert.equal(cov.cover, 0);
  assert.equal(cov.flanked, true);
  const f = E.forecast(g, r, b);
  assert.equal(f.crit, 35);
});

test('hunker doubles cover', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  place(r, 2, 4); place(b, 7, 4); b.hunkered = true;
  const f = E.forecast(g, r, b);
  assert.ok(f.lines.some((l) => l.val === -40 && /hunkered/.test(l.label)));
});

test('walls block line of sight and light', () => {
  const g = E.newGame(1, 7);
  // wall block at (1,1)-(2,2)
  assert.equal(E.hasLoS(g, 0, 1, 4, 1), false);
  assert.equal(E.hasLoS(g, 0, 0, 4, 0), true);
  const v = unit(g, 'vanguard'); place(v, 0, 1);
  for (const u of g.units) if (u !== v) { u.lantern = false; place(u, 9, 7); }
  const lit = E.lightMap(g);
  assert.equal(E.isLit(lit, g, 1, 1), true);  // adjacent wall face lit
  assert.equal(E.isLit(lit, g, 3, 1), false); // behind the wall: dark
});

test('hidden shade cannot be targeted at range; backstab reveals her', () => {
  const g = fresh();
  const s = unit(g, 'shade'), b = unit(g, 'brute'), r = unit(g, 'slinger');
  for (const u of g.units) { u.lantern = false; place(u, 0, 8); }
  place(s, 2, 0); place(b, 3, 0); place(r, 0, 0);
  const lit = E.lightMap(g);
  assert.equal(E.isHidden(g, lit, s), true);
  assert.equal(E.forecast(g, r, s).ok, false); // ranged: hidden
  const f = E.forecast(g, s, b);
  assert.equal(f.backstab, true);
  assert.equal(f.dmg, 6); // 5 backstab + 1 from darkness
  assert.ok(f.lines.some((l) => l.label === 'Strike from darkness' && l.val === 15));
  E.resolveAttack(g, s, b);
  assert.equal(s.lantern, true); // revealed
});

test('AP: attack ends unit except shade; move twice allowed; undo before acting', () => {
  const g = fresh();
  const v = unit(g, 'vanguard'), b = unit(g, 'brute'), s = unit(g, 'shade');
  place(v, 3, 4); place(b, 3, 3); v.ap = 2;
  E.spendAttack(g, v, b);
  assert.equal(v.ap, 0);
  place(s, 3, 2); s.ap = 2;
  E.spendAttack(g, s, b);
  assert.equal(s.ap, 1); // shade keeps second AP
  const r = unit(g, 'ranger'); place(r, 1, 4); r.ap = 2;
  const dest = [...E.reachable(g, r).values()][0];
  E.spendMove(g, r, dest);
  assert.equal(r.ap, 1);
  assert.equal(E.undoMove(g, r), true);
  assert.equal(r.ap, 2);
  assert.deepEqual([r.x, r.y], [1, 4]);
});

test('overwatch: fires once on a 2+ tile move in light, not in darkness', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  for (const u of g.units) place(u, 0, 8);
  place(r, 2, 0); place(b, 6, 0);
  E.setOverwatch(g, r);
  const hpBefore = b.hp;
  const events = E.moveUnit(g, b, [[6, 0], [5, 0], [4, 0]]);
  assert.ok(events.some((e) => e.type === 'attack' && e.forecast.lines.some((l) => l.label === 'Overwatch reaction' && l.val === -15)));
  assert.equal(r.overwatch, false); // spent
  assert.ok(b.hp <= hpBefore);
  // darkness: no trigger
  const g2 = fresh();
  const r2 = unit(g2, 'ranger'), b2 = unit(g2, 'brute');
  for (const u of g2.units) { u.lantern = false; place(u, 0, 8); }
  place(r2, 2, 0); place(b2, 6, 0); r2.lantern = false; b2.lantern = false;
  E.setOverwatch(g2, r2);
  const ev2 = E.moveUnit(g2, b2, [[6, 0], [5, 0], [4, 0]]);
  assert.ok(!ev2.some((e) => e.type === 'attack'));
});

test('enemy shade telegraphs before striking from darkness', () => {
  const g = fresh();
  const es = unit(g, 'eshade'), v = unit(g, 'vanguard');
  for (const u of g.units) { u.lantern = false; place(u, 0, 8); }
  place(es, 5, 0); place(v, 7, 0);
  const hp = v.hp;
  E.aiActivate(g, es);
  assert.equal(v.hp, hp);            // no strike yet
  assert.equal(es.telegraph, true);  // warned instead
  E.aiActivate(g, es);
  assert.ok(v.hp < hp || es.lantern); // now it may strike (and reveal)
});

test('objectives: capture wins mission 1; stars computed', () => {
  const g = E.newGame(1, 3);
  const v = unit(g, 'vanguard');
  place(v, 8, 3); v.ap = 2;
  assert.equal(E.captureTower(g, v), true);
  assert.equal(g.over.result, 'win');
  assert.ok(g.over.stars >= 1 && g.over.stars <= 3);
});

test('determinism: same seed, same simulation', () => {
  assert.deepEqual(E.simulate(2, 1234), E.simulate(2, 1234));
  assert.deepEqual(E.simulate(6, 999), E.simulate(6, 999));
});

test('all missions terminate in sim', () => {
  for (const m of E.MISSIONS) {
    const r = E.simulate(m.id, 555);
    assert.ok(['win', 'lose'].includes(r.result), `${m.name}: ${r.result}`);
  }
});

// ---- QC 14 Dec regression tests: one per FATAL, plus MINOR coverage ----
const clearBoard = (g) => { for (const u of g.units) { u.lantern = false; u.overwatch = false; place(u, 0, 8); } };
const readRepo = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('F2 forecast includes Vanguard shield in damage, crit and lethal', () => {
  const g = fresh(); clearBoard(g);
  const sl = unit(g, 'slinger'), r = unit(g, 'ranger'), v = unit(g, 'vanguard');
  place(sl, 2, 0); sl.lantern = true;
  place(r, 4, 0); r.lantern = true; r.hp = 3;
  place(v, 5, 0); v.lantern = true; // adjacent ally: shield -1
  const f = E.forecast(g, sl, r);
  assert.equal(f.shielded, true);
  assert.equal(f.dmg, 2);       // panel damage, not raw 3
  assert.equal(f.critDmg, 4);   // ceil(3*1.5)-1
  assert.ok(f.dmg < r.hp);      // not lethal, panel must not claim it is
  const rolls = [0.5, 0.99]; g.rng = () => rolls.shift(); // hit, no crit
  const ev = E.resolveAttack(g, sl, r);
  assert.equal(ev.dmg, 2);
  assert.equal(r.hp, 1); assert.equal(r.alive, true);
  place(v, 0, 8); // shield gone: full damage again
  assert.equal(E.forecast(g, sl, r).dmg, 3);
});

test('F3 Night Shade starting lit, ending dark, telegraphs instead of striking', () => {
  const g = E.newGame(3, 42); clearBoard(g); // open map: room to slip into darkness
  const es = unit(g, 'brute'); es.cls = 'eshade';
  const s = unit(g, 'ranger'); s.cls = 'shade';
  const sl = unit(g, 'slinger');
  place(sl, 4, 0); sl.lantern = true;      // lights (6,0), not (7,0)
  place(es, 6, 0);                          // starts lit, lantern snuffed
  place(s, 7, 0);                           // dark, hidden, but adjacent = known
  const lit = E.lightMap(g);
  assert.equal(E.isLit(lit, g, 6, 0), true);
  assert.equal(E.isHidden(g, lit, s), true);
  const hp = s.hp;
  const events = E.aiActivate(g, es);       // best strike is from dark (7,1)
  assert.equal(s.hp, hp);                   // no dark strike without warning
  assert.equal(es.telegraph, true);
  assert.ok(events.some((e) => e.type === 'telegraph'));
  E.aiActivate(g, es);                      // warned: now it may strike
  assert.ok(s.hp < hp || es.lantern);
});

test('F4 revealed Shade cannot re-snuff for free in the same turn', () => {
  const g = fresh(); clearBoard(g);
  const s = unit(g, 'shade'), b = unit(g, 'brute');
  place(s, 2, 0); place(b, 3, 0); s.ap = 2;
  E.spendAttack(g, s, b);                   // backstab reveals her
  assert.equal(s.lantern, true);
  assert.equal(s.ap, 1);
  assert.equal(E.toggleLantern(g, s), false); // no free re-snuff
  assert.equal(s.lantern, true);
  E.startPlayerTurn(g);                     // next turn: lock clears
  assert.equal(E.toggleLantern(g, s), true);
  assert.equal(s.lantern, false);
});

test('F5 overwatch: 1+1 split move and crossing light into darkness both trigger', () => {
  // 1+1 split move through light
  const g = fresh(); clearBoard(g);
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  place(r, 2, 0); r.lantern = true; place(b, 5, 0); b.lantern = true; b.ap = 2;
  E.setOverwatch(g, r);
  let events = E.spendMove(g, b, { x: 4, y: 0 }); // 1 tile: no shot yet
  assert.ok(!events.some((e) => e.type === 'attack'));
  assert.equal(r.overwatch, true);
  events = E.spendMove(g, b, { x: 3, y: 0 });     // cumulative 2: shot
  assert.ok(events.some((e) => e.type === 'attack'));
  assert.equal(r.overwatch, false);
  // crossing a lit tile, ending in darkness
  const g2 = fresh(); clearBoard(g2);
  const r2 = unit(g2, 'ranger'), s2 = unit(g2, 'eshade'); // enemy mover, snuffed
  place(r2, 4, 1); r2.lantern = true; place(s2, 1, 0); // snuffed, dark start
  E.setOverwatch(g2, r2);
  const ev2 = E.moveUnit(g2, s2, [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0]]);
  assert.ok(ev2.some((e) => e.type === 'attack'), 'shot fired mid-path in light');
  assert.deepEqual([s2.x, s2.y], [6, 0]); // ended in darkness, still shot at
  assert.equal(r2.overwatch, false);
});

test('F6 dawn deadline is explicit, displayed, and mission 6 is loosened', () => {
  const g = E.newGame(6, 1);
  assert.equal(E.turnLimit(g), 20);
  assert.match(E.objectiveText(g), /win by turn 20/);
  g.turn = 20; assert.equal(E.checkEnd(g), null);
  g.turn = 21; assert.equal(E.checkEnd(g).result, 'lose');
  for (const m of E.MISSIONS) {
    const gg = E.newGame(m.id, 1);
    assert.ok(m.turnLimit >= m.par, `${m.name} has a turn limit`);
    assert.match(E.objectiveText(gg), m.objective === 'hold' ? /through turn 5/ : /win by turn/);
  }
  assert.match(readRepo('game/src/main.js'), /Turn \$\{g\.turn\}\/\$\{E\.turnLimit\(g\)\}/); // HUD shows it
});

test('F1/F7/F8/F9/F10 UI regressions are wired (verified live in Playwright)', () => {
  const css = readRepo('game/style.css'), main = readRepo('game/src/main.js'), html = readRepo('game/index.html');
  assert.match(css, /#overlay\.menu\{position:relative/);          // F1 menu flows, no spill
  assert.match(css, /\.missionGrid\{grid-template-columns:1fr/);   // F1 one column on phone
  assert.match(main, /pointerType === 'touch'/);                    // F7 first tap = forecast
  assert.match(main, /Tap the enemy again to strike/);
  assert.ok((main.match(/gameGen\+\+/g) || []).length >= 2);        // F8 menu + start bump token
  assert.match(main, /gen !== gameGen/);                            // F8 stale async aborts
  assert.match(main, /await sleep\(160\)/);                         // F9 short enemy banner wait
  assert.ok(!/sleep\(4[23]0\)/.test(main));                         // F9 no 420/430ms stalls
  assert.ok(!main.includes('85% roll 41'));                         // F10 no fake staging log
  assert.match(main, /E\.spendAttack\(g, r, brute\)/);              // F10 log from a real roll
  assert.match(html, /End Turn \(E\)/);                             // M7 honest key label
});

test('M1 backstab is 6 everywhere; M8 darkness wording is honest', () => {
  assert.match(E.CLASSES.shade.blurb, /backstab 6/);
  assert.match(readRepo('README.md'), /backstabs for 6/);
  // N1-N3 wording: darkness is the snuffed status, not the melee tile.
  assert.match(readRepo('README.md'), /counts as\s+darkness wherever she stands/);
  assert.match(readRepo('README.md'), /attacks against her are −25/);
  assert.match(readRepo('game/src/main.js'), /Darkness is a status for Shades/);
  assert.match(readRepo('game/src/main.js'), /her strike is a backstab: 6 damage/);
});

test('M2 hold is decided after enemy phase 5, stars are honest', () => {
  const g = E.newGame(3, 5);
  for (const e of g.units.filter((u) => u.side === 'enemy')) { e.alive = false; e.hp = 0; }
  g.turn = 5;
  assert.equal(E.endPlayerTurn(g), null);   // not won before enemy phase 5
  E.enemyPhase(g);
  E.startPlayerTurn(g);
  assert.equal(g.over.result, 'win');
  assert.equal(g.over.stars, 3);            // finish + no fallen + tower never lost
  const g2 = E.newGame(3, 5);
  for (const e of g2.units.filter((u) => u.side === 'enemy')) { e.alive = false; e.hp = 0; }
  g2.turn = 5; g2.towerLost = true;
  E.enemyPhase(g2); E.startPlayerTurn(g2);
  assert.equal(g2.over.stars, 2);           // no free par star
  // enemy steals the tower on phase 5: dawn is dark, mission lost
  const g3 = E.newGame(3, 5);
  for (const u of g3.units) { u.lantern = false; place(u, 0, 8); }
  const brute = unit(g3, 'brute'); place(brute, 5, 3); brute.lantern = true;
  for (const e of g3.units.filter((u) => u.side === 'enemy' && u !== brute)) { e.alive = false; e.hp = 0; }
  g3.turn = 5;
  E.enemyPhase(g3); E.startPlayerTurn(g3);
  assert.equal(g3.towers[0].owner, 'enemy');
  assert.equal(g3.over.result, 'lose');
});

test('M3 wave spawns beside a blocked tile with mission HP override', () => {
  const g = E.newGame(3, 5);
  const camper = unit(g, 'vanguard'); place(camper, 10, 7); // wave brute tile
  const before = g.units.filter((u) => u.side === 'enemy').length;
  E.startPlayerTurn(g); // turn 2 wave
  const enemies = g.units.filter((u) => u.side === 'enemy');
  assert.equal(enemies.length, before + 2); // nobody silently vanished
  const waveBrute = enemies[enemies.length - 2];
  assert.notDeepEqual([waveBrute.x, waveBrute.y], [10, 7]);
  assert.equal(waveBrute.hp, 6); assert.equal(waveBrute.maxHp, 6); // override, not class 11
  const waveSlinger = enemies[enemies.length - 1];
  assert.equal(waveSlinger.hp, 5); assert.equal(waveSlinger.maxHp, 5);
});

test('M4 keeper cannot heal herself; heal amount is capped and reported', () => {
  const g = fresh(); clearBoard(g);
  const k = unit(g, 'keeper'), r = unit(g, 'ranger');
  place(k, 2, 0); k.hp = 3; place(r, 3, 0); r.hp = r.maxHp - 1;
  assert.equal(E.heal(g, k, k), null);
  const ev = E.heal(g, k, r);
  assert.equal(-ev.dmg, 1);                 // actual amount, not always +4
  assert.equal(r.hp, r.maxHp);
});

test('M5 fresh seed per start unless pinned; M7 undo/hunker/overwatch guards', () => {
  const main = readRepo('game/src/main.js');
  assert.match(main, /SEED_PARAM \?\? \(\(Date\.now\(\)/);
  assert.match(main, /ll-taught-/);         // tutorial once per mission
  assert.match(main, /hideBanner\(\); \/\/ M7/);
  const g = fresh(); clearBoard(g);
  const s = unit(g, 'shade'); place(s, 1, 0); s.lantern = false; s.ap = 2;
  E.spendMove(g, s, { x: 2, y: 0 });
  E.toggleLantern(g, s);                    // light it after moving
  assert.equal(s.lantern, true);
  assert.equal(E.undoMove(g, s), true);
  assert.deepEqual([s.x, s.y], [1, 0]);     // position/AP still undo (M7)
  assert.equal(s.ap, 2);
  assert.equal(s.lantern, true);            // P1: undo does NOT snuff it again
  assert.equal(s.lanternToggled, true);     // P1: toggle allowance stays spent
  assert.equal(s.movedTiles, 0);
  const v = unit(g, 'vanguard'); place(v, 0, 0); v.ap = 2;
  assert.equal(E.setHunker(g, v), false);   // open ground: no cover to double
  assert.equal(E.setOverwatch(g, v), false); // melee overwatch not offered
  place(v, 3, 4);                           // low cover at (4,4) beside him
  assert.equal(E.setHunker(g, v), true);
  const r = unit(g, 'ranger'); place(r, 0, 0); r.ap = 2;
  assert.equal(E.setOverwatch(g, r), true); // ranged overwatch still works
});

test('M6 AI is blind to a hidden Shade and retakes towers', () => {
  const g = fresh(); clearBoard(g);
  const b = unit(g, 'brute'), s = unit(g, 'shade');
  for (const u of g.units) if (u !== b && u !== s) { u.alive = false; u.hp = 0; }
  place(b, 0, 8); b.lantern = true; place(s, 11, 0); // hidden in darkness, far away
  const towerDistBefore = E.dist(b, g.towers[0]);
  E.aiActivate(g, b);
  assert.ok(E.dist(b, s) > 4, 'brute did not beeline to the hidden Shade');
  assert.ok(E.dist(b, g.towers[0]) < towerDistBefore, 'brute pressed the tower instead');
  // retake: brute beside a player-lit tower, no defender in reach
  const g2 = fresh(); clearBoard(g2);
  const b2 = unit(g2, 'brute');
  for (const u of g2.units) if (u !== b2 && u.side === 'enemy') { u.alive = false; u.hp = 0; }
  g2.towers[0].owner = 'player';
  place(b2, 5, 2); b2.lantern = true;       // adjacent to tower (5,3)
  E.aiActivate(g2, b2);
  assert.equal(g2.towers[0].owner, 'enemy');
  assert.equal(g2.towerLost, true);
});

test('all mission start and wave tiles are legal', () => {
  for (const m of E.MISSIONS) {
    const g = E.newGame(m.id, 1);
    for (const u of g.units) assert.ok(!'#LH'.includes(E.tileAt(g, u.x, u.y)), `${m.name} ${u.cls} on ${E.tileAt(g, u.x, u.y)}`);
    for (const wave of Object.values(m.waves || {}))
      for (const [cls, x, y] of wave) assert.ok(!'#LH'.includes(E.tileAt(g, x, y)), `${m.name} wave ${cls}`);
  }
});


// ---- QC v2 regression tests: N1-N6, normal lanterns LIT (no clearBoard) ----
// The v2 root cause: stealth tests used lantern=false for non-Shades, a
// state the real game never reaches. These keep every normal lantern on.
const parkOthers = (g, keep) => { for (const u of g.units) if (!keep.includes(u)) place(u, 0, 8); };

test('N1 snuffed Shade backstabs a normal lit enemy for 6, reveals + locks', () => {
  const g = fresh(); // mission 6; non-Shade lanterns stay ON as spawned
  const s = unit(g, 'shade'), b = unit(g, 'brute');
  parkOthers(g, [s, b]);
  place(s, 0, 0); place(b, 5, 0);
  assert.equal(b.lantern, true);
  assert.equal(E.isHidden(g, E.lightMap(g), s), true); // infiltrating, dark tile
  s.ap = 2;
  E.spendMove(g, s, { x: 4, y: 0 });                   // now beside the Brute
  assert.equal(E.isLit(E.lightMap(g), g, s.x, s.y), true); // her tile IS lit by his lantern
  const f = E.forecast(g, s, b);                       // panel must promise the backstab
  assert.equal(f.backstab, true);
  assert.equal(f.fromDark, true);
  assert.equal(f.dmg, 6);
  assert.equal(f.hit, 95);                             // 80 + 10 light + 15 darkness, clamped
  assert.ok(f.lines.some((l) => l.label === 'Strike from darkness' && l.val === 15));
  const rolls = [0.5, 0.99]; g.rng = () => rolls.shift(); // hit, no crit
  const hp = b.hp;
  const ev = E.spendAttack(g, s, b);
  assert.equal(ev.dmg, 6);
  assert.equal(b.hp, hp - 6);
  assert.equal(s.lantern, true);                       // revealed by the strike
  assert.equal(s.snuffLocked, true);                   // locked lit this turn
  assert.equal(E.toggleLantern(g, s), false);
  assert.equal(s.lantern, true);
});

test('N2 Night Shade telegraphs before striking a lit hero, every path', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = E.newGame(6, seed);
    const es = unit(g, 'eshade'), v = unit(g, 'vanguard');
    parkOthers(g, [es, v]);
    place(v, 5, 0); place(es, 9, 0);                   // hidden, infiltrates beside the hero
    assert.equal(v.lantern, true);
    assert.equal(E.isHidden(g, E.lightMap(g), es), true);
    const hp = v.hp;
    const events = E.aiActivate(g, es);
    assert.equal(v.hp, hp, `seed ${seed}: untelegraphed strike`);
    assert.ok(!events.some((e) => e.type === 'attack'), `seed ${seed}`);
    assert.equal(es.telegraph, true, `seed ${seed}: must telegraph`);
  }
  // After the warning turn she may strike — backstab 6, reveal + lock.
  const g = fresh();
  const es = unit(g, 'eshade'), v = unit(g, 'vanguard');
  parkOthers(g, [es, v]);
  place(v, 5, 0); place(es, 9, 0);
  E.aiActivate(g, es);
  assert.equal(es.telegraph, true);
  g.rng = () => 0.5; // planning noise + roll 51 (hit) + no crit, deterministically
  const events = E.aiActivate(g, es);
  const atk = events.find((e) => e.type === 'attack' && e.atk === es);
  assert.ok(atk, 'telegraphed strike happens');
  assert.equal(atk.forecast.dmg, 6);
  assert.equal(v.hp, v.maxHp - 6);
  assert.equal(es.lantern, true);
  assert.equal(es.snuffLocked, true);
  // Direct path is refused too, lit or snuffed.
  const g2 = fresh();
  const es2 = unit(g2, 'eshade'), v2 = unit(g2, 'vanguard');
  parkOthers(g2, [es2, v2]);
  place(es2, 4, 0); place(v2, 5, 0); es2.ap = 2;
  assert.equal(E.spendAttack(g2, es2, v2).type, 'invalid');
  es2.lantern = true;
  assert.equal(E.spendAttack(g2, es2, v2).type, 'invalid');
  assert.equal(v2.hp, v2.maxHp);
  // A lit Night Shade re-snuffs on activation and still telegraphs first.
  const g3 = fresh();
  const es3 = unit(g3, 'eshade'), v3 = unit(g3, 'vanguard');
  parkOthers(g3, [es3, v3]);
  place(es3, 4, 0); place(v3, 5, 0); es3.lantern = true;
  const ev3 = E.aiActivate(g3, es3);
  assert.equal(v3.hp, v3.maxHp);
  assert.equal(es3.telegraph, true);
  assert.ok(ev3.some((e) => e.type === 'telegraph'));
});

test('N3 melee (and any attack) vs a snuffed Shade is -25, never +10', () => {
  const g = fresh();
  const s = unit(g, 'shade'), b = unit(g, 'brute'), sl = unit(g, 'slinger'), v = unit(g, 'vanguard');
  parkOthers(g, [s, b, sl, v]);
  place(s, 4, 0); place(b, 5, 0); place(sl, 1, 0); place(v, 0, 0);
  assert.equal(b.lantern, true);
  assert.equal(E.isLit(E.lightMap(g), g, s.x, s.y), true); // lit tile, dark status
  const f = E.forecast(g, b, s);
  assert.ok(f.lines.some((l) => l.val === -25 && /Snuffed Shade/.test(l.label)));
  assert.ok(!f.lines.some((l) => l.label === 'Target in light'));
  assert.equal(f.hit, 55);                                 // 80 - 25
  const fr = E.forecast(g, sl, s);                         // ranged, targetable on lit tile
  assert.equal(fr.ok, true);
  assert.ok(fr.lines.some((l) => l.val === -25));
  assert.ok(!fr.lines.some((l) => l.label === 'Target in light'));
  // Lit Shade is a normal lit target again.
  s.lantern = true;
  const fl = E.forecast(g, b, s);
  assert.ok(fl.lines.some((l) => l.label === 'Target in light' && l.val === 10));
  assert.equal(fl.hit, 90);
});

test('N4 Keeper heal needs line of sight; walls block it', () => {
  const g = fresh(); // mission 6: wall at (4,2)
  const k = unit(g, 'keeper'), r = unit(g, 'ranger');
  parkOthers(g, [k, r]);
  place(k, 3, 2); place(r, 5, 2); r.hp = r.maxHp - 4; k.ap = 2; k.cooldown = 0;
  assert.equal(E.hasLoS(g, k.x, k.y, r.x, r.y), false);
  assert.equal(E.heal(g, k, r), null);                     // no healing through the wall
  assert.equal(r.hp, r.maxHp - 4);
  assert.equal(k.ap, 2);                                   // refused heal spends nothing
  place(r, 3, 3);                                          // same distance class, clear sight
  const ev = E.heal(g, k, r);
  assert.ok(ev && -ev.dmg === 4);
  assert.equal(r.hp, r.maxHp);
});

test('N5 move log is honest when overwatch kills the mover mid-path', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  parkOthers(g, [r, b]);
  place(r, 2, 0); place(b, 6, 0); b.hp = 1; b.ap = 2; b.movedTiles = 0;
  assert.equal(E.setOverwatch(g, r), true);
  const rolls = [0.1, 0.99]; g.rng = () => rolls.shift();  // overwatch hits, no crit
  E.spendMove(g, b, { x: 3, y: 0 });                       // dies at (4,0), short of (3,0)
  assert.equal(b.alive, false);
  assert.deepEqual([b.x, b.y], [4, 0]);
  assert.ok(!g.log.some((l) => l === 'Brute moves to 4,1.'), 'log must not claim the destination');
  assert.ok(g.log.some((l) => /Brute falls at 5,1 — never reaches 4,1/.test(l)));
});

test('N6 lantern toggle is once per turn, reveal lock still holds', () => {
  const g = fresh();
  const s = unit(g, 'shade');
  parkOthers(g, [s]);
  place(s, 0, 0); s.ap = 2;
  assert.equal(s.lantern, false);
  assert.equal(E.toggleLantern(g, s), true);               // light it (help a forecast)
  for (let i = 0; i < 9; i++) assert.equal(E.toggleLantern(g, s), false);
  assert.equal(s.lantern, true);                           // cannot snuff again before enemy phase
  assert.equal(s.ap, 2);                                   // toggle itself is free, just once
  E.startPlayerTurn(g);                                    // next turn: fresh allowance
  assert.equal(E.toggleLantern(g, s), true);
  assert.equal(s.lantern, false);
  assert.equal(E.toggleLantern(g, s), false);
});

// ---- QC v3 regression tests: P1-P4 ----
test('P1 undo after a revealing toggle keeps lantern lit + toggle spent', () => {
  const g = fresh(); // mission 6, normal lanterns ON (QC v3 probe, verbatim)
  const s = unit(g, 'shade'), r = unit(g, 'ranger'), es = unit(g, 'eshade');
  parkOthers(g, [s, r, es]);
  place(r, 1, 0); place(s, 2, 0); place(es, 6, 0);
  s.ap = 2; r.ap = 2;
  assert.equal(E.isHidden(g, E.lightMap(g), es), true);
  assert.equal(E.forecast(g, r, es).ok, false);        // Hidden in darkness
  E.spendMove(g, s, { x: 4, y: 0 });                   // snuffed move (2,0)->(4,0)
  assert.equal(E.toggleLantern(g, s), true);           // light it: reveals the Night Shade
  const f = E.forecast(g, r, es);
  assert.equal(f.ok, true);
  assert.equal(f.hit, 40);                             // 75 -25 snuffed -10 distance
  E.spendAttack(g, r, es);                             // teammate spends the reveal
  assert.equal(E.undoMove(g, s), true);                // undo the move...
  assert.deepEqual([s.x, s.y], [2, 0]);
  assert.equal(s.ap, 2);
  assert.equal(s.lantern, true);                       // ...but she stays lit
  assert.equal(s.lanternToggled, true);                // ...and the toggle stays spent
  assert.equal(E.toggleLantern(g, s), false);          // no second toggle this turn
  assert.equal(s.lantern, true);
  // Mirror image: snuffing after a move is not undone either.
  const g2 = fresh();
  const s2 = unit(g2, 'shade'); parkOthers(g2, [s2]);
  place(s2, 1, 0); s2.lantern = true; s2.ap = 2;
  E.spendMove(g2, s2, { x: 2, y: 0 });
  assert.equal(E.toggleLantern(g2, s2), true);         // snuff after moving
  assert.equal(E.undoMove(g2, s2), true);
  assert.equal(s2.lantern, false);
  assert.equal(s2.lanternToggled, true);
  assert.equal(E.toggleLantern(g2, s2), false);
  // Plain undo without a toggle is unchanged (M7).
  const g3 = fresh();
  const v3 = unit(g3, 'vanguard'); parkOthers(g3, [v3]);
  place(v3, 1, 0); v3.ap = 2;
  E.spendMove(g3, v3, { x: 3, y: 0 });
  assert.equal(E.undoMove(g3, v3), true);
  assert.deepEqual([v3.x, v3.y, v3.ap, v3.movedTiles], [1, 0, 2, 0]);
});

test('P4 hidden Night Shade is concealed; telegraph/adjacent/lit reveal her', () => {
  const g = fresh();
  const es = unit(g, 'eshade'), v = unit(g, 'vanguard'), s = unit(g, 'shade');
  parkOthers(g, [es, v, s]);
  place(v, 1, 0); place(s, 2, 0); place(es, 8, 0);     // dark tile, far from heroes
  let lit = E.lightMap(g);
  assert.equal(E.isHidden(g, lit, es), true);
  assert.equal(E.isConcealedFromPlayer(g, lit, es), true);  // not drawn/hovered/clicked
  es.telegraph = true;                                      // warning reveals her
  lit = E.lightMap(g);
  assert.equal(E.isConcealedFromPlayer(g, lit, es), false);
  es.telegraph = false;
  place(s, 7, 0);                                           // hero beside her knows
  lit = E.lightMap(g);
  assert.equal(E.isHidden(g, lit, es), true);               // still hidden status...
  assert.equal(E.isConcealedFromPlayer(g, lit, es), false); // ...but known adjacent
  place(s, 2, 0); place(v, 6, 0);                           // her tile now lit
  lit = E.lightMap(g);
  assert.equal(E.isHidden(g, lit, es), false);
  assert.equal(E.isConcealedFromPlayer(g, lit, es), false);
  // The player's own hidden Shade is never concealed from the player.
  place(v, 1, 0); place(s, 8, 0);
  lit = E.lightMap(g);
  assert.equal(E.isHidden(g, lit, s), true);
  assert.equal(E.isConcealedFromPlayer(g, lit, s), false);
});

test('P2/P3/P4 UI wiring (behaviour verified live in tools/ui-verify.mjs)', () => {
  const main = readRepo('game/src/main.js');
  assert.match(main, /No AP left — this hero cannot strike this turn/); // P2 footer
  assert.match(main, /const canStrike = selected\.ap >= 1/);            // P2 gate
  assert.ok(main.includes("if (!$('modal').hidden)"));                // P3 modal key guard
  assert.match(main, /closeModal\(false\)/);                            // P3 Escape cancels
  assert.ok((main.match(/isConcealedFromPlayer/g) || []).length >= 4);  // P4 draw/hover/click/card/ring
  assert.ok(!main.includes('0.55 : 0.28'));                                    // P4 no ghost alpha left
  assert.match(main, /undoing a move never restores the toggle/);       // P1 help wording
  assert.match(main, /not drawn at all/);                               // P4 help wording
});


// ---- QC v4 regression tests: Q1-Q4 ----
const noOverlap = (g) => {
  const seen = new Set();
  for (const u of g.units) {
    if (!u.alive || u.evacuated) continue;
    const k = u.x + ',' + u.y;
    assert.ok(!seen.has(k), `two units stacked on ${k}`);
    seen.add(k);
  }
};

test('Q1 undo refuses an occupied origin tile, snapshot survives', () => {
  const g = E.newGame(1, 42); // QC v4 probe, verbatim, mission 1 turn 1
  const v = unit(g, 'vanguard'), s = unit(g, 'shade');
  assert.deepEqual([v.x, v.y], [1, 6]);
  assert.deepEqual([s.x, s.y], [2, 7]);
  E.spendMove(g, v, { x: 3, y: 6 }, { playerView: true });
  E.spendMove(g, s, { x: 1, y: 6 }, { playerView: true }); // Shade takes Vanguard's origin
  assert.equal(E.undoMove(g, v), false);                    // refused, not stacked
  assert.deepEqual([v.x, v.y, v.ap], [3, 6, 1]);
  assert.deepEqual([s.x, s.y], [1, 6]);
  assert.ok(v.undo, 'snapshot kept for a later retry');
  assert.ok(g.log.some((l) => /Vanguard cannot step back — that tile is occupied/.test(l)));
  noOverlap(g);
  E.spendMove(g, s, { x: 2, y: 7 }, { playerView: true }); // occupant leaves again
  assert.equal(E.undoMove(g, v), true);                     // same undo now works
  assert.deepEqual([v.x, v.y, v.ap, v.movedTiles], [1, 6, 2, 0]);
  noOverlap(g);
});

test('Q2 movement highlight treats a concealed Night Shade tile as empty', () => {
  const setup = (eshadeX) => {
    const g = fresh(); // mission 6, normal lanterns on
    const v = unit(g, 'vanguard'), es = unit(g, 'eshade');
    parkOthers(g, [v, es]);
    for (const u of g.units) if (u !== v && u !== es) { u.alive = false; u.hp = 0; }
    place(v, 1, 0); place(es, eshadeX, 0); es.lantern = false; es.telegraph = false;
    return { g, v, es };
  };
  const { g, v, es } = setup(4); // QC v4 probe: Vanguard (1,0), concealed (4,0)
  assert.equal(E.isConcealedFromPlayer(g, E.lightMap(g), es), true);
  assert.equal(E.reachable(g, v).has('4,0'), false);        // engine truth: occupied
  const view = E.reachableForPlayer(g, v);
  assert.ok(view.has('4,0'), 'her tile highlights like empty floor');
  assert.ok(view.has('3,0') && view.has('4,1') && view.has('5,0'));
  // Strongest form: the whole highlight (tiles, costs, paths) is byte-
  // identical to the board where she is simply not there.
  const absent = setup(11);
  const norm = (m) => [...m.entries()].sort().map(([k, n]) => [k, n.cost, n.path]);
  assert.deepEqual(norm(view), norm(E.reachableForPlayer(absent.g, absent.v)));
  // Planning onto her tile without the player view is still refused.
  assert.equal(E.spendMove(g, v, { x: 4, y: 0 }), null);
  assert.deepEqual([v.x, v.y, v.ap], [1, 0, 2]);
});

test('Q2 moving onto/through a concealed Night Shade bumps and stops beside her', () => {
  const setup = () => {
    const g = fresh();
    const s = unit(g, 'shade'), es = unit(g, 'eshade');
    parkOthers(g, [s, es]);
    for (const u of g.units) if (u !== s && u !== es) { u.alive = false; u.hp = 0; }
    place(s, 1, 0); s.lantern = false; s.ap = 2;            // snuffed: stays dark en route
    place(es, 4, 0); es.lantern = false; es.telegraph = false;
    assert.equal(E.isConcealedFromPlayer(g, E.lightMap(g), es), true);
    return { g, s, es };
  };
  { // destination is her exact tile
    const { g, s, es } = setup();
    const events = E.spendMove(g, s, { x: 4, y: 0 }, { playerView: true });
    assert.deepEqual([s.x, s.y, s.ap, s.movedTiles], [3, 0, 1, 2]); // stopped beside her
    assert.deepEqual([es.x, es.y], [4, 0]);
    assert.ok(events.some((e) => e.type === 'bump' && e.def === es));
    assert.ok(g.log.some((l) => /Shade bumps into a Night Shade and stops at 4,1/.test(l)));
    assert.equal(E.isConcealedFromPlayer(g, E.lightMap(g), es), false); // adjacency reveals
    noOverlap(g);
  }
  { // destination beyond her: path preview crosses her tile, body cannot
    const { g, s, es } = setup();
    assert.deepEqual(E.reachableForPlayer(g, s).get('5,0').path,
      [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0]]);            // preview as if empty
    const events = E.spendMove(g, s, { x: 5, y: 0 }, { playerView: true });
    assert.deepEqual([s.x, s.y], [3, 0]);
    assert.ok(events.some((e) => e.type === 'bump'));
    assert.ok(!g.log.some((l) => /moves to 6,1/.test(l)), 'log must not claim the destination');
    noOverlap(g);
    // Undo after a bump still works and restores AP (origin is empty).
    assert.equal(E.undoMove(g, s), true);
    assert.deepEqual([s.x, s.y, s.ap], [1, 0, 2]);
  }
});

test('Q4 overwatch kill exactly on the destination logs honestly', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  parkOthers(g, [r, b]);
  place(r, 2, 0); place(b, 6, 0); b.hp = 1; b.ap = 2; b.movedTiles = 0;
  assert.equal(E.setOverwatch(g, r), true);
  const rolls = [0.1, 0.99]; g.rng = () => rolls.shift();  // overwatch hits, no crit
  E.spendMove(g, b, { x: 4, y: 0 });                       // dies ON the destination
  assert.equal(b.alive, false);
  assert.deepEqual([b.x, b.y], [4, 0]);
  assert.ok(g.log.some((l) => /Brute falls at 5,1 — the tile it was making for/.test(l)));
  assert.ok(!g.log.some((l) => /never reaches 5,1/.test(l)), 'no self-contradictory log');
});

test('Q1/Q2/Q3 UI wiring (behaviour verified live in tools/ui-verify.mjs)', () => {
  const main = readRepo('game/src/main.js');
  assert.match(main, /Undo blocked: tile occupied/);                    // Q1 feedback
  assert.match(main, /reachableForPlayer\(g, selected, lit\)/);              // Q2 highlight view
  assert.match(main, /spendMove\(g, selected, tile, \{ playerView: true \}\)/); // Q2 bump move
  assert.match(main, /bumps into her|bumping into her/);                // Q2 honest wording
  assert.match(main, /busy \|\| g\.phase !== 'player' \|\| !\$\('modal'\)\.hidden/); // Q3 waits
  assert.match(main, /gen !== gameGen \|\| !g \|\| g\.over/);            // Q3 not over end overlay
});

console.log(`\n${passed} tests passed`);

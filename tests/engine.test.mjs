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
  assert.match(readRepo('README.md'), /only dark target is a snuffed Shade/);
  assert.match(readRepo('game/src/main.js'), /Backstab from darkness: 6 damage/);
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
  assert.equal(s.lantern, false);           // undo restores the lantern too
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


console.log(`\n${passed} tests passed`);

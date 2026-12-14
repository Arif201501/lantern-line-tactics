// Unit tests for the LANTERN LINE rules. Run: node tests/engine.test.mjs
import assert from 'node:assert';
import * as E from '../game/src/engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };
const fresh = () => E.newGame(6, 42);
const unit = (g, cls) => g.units.find((u) => u.cls === cls);
const place = (u, x, y) => { u.x = x; u.y = y; };

test('forecast: lit target +10, dark target -25, clamp 5-95', () => {
  const g = fresh();
  const r = unit(g, 'ranger'), b = unit(g, 'brute');
  place(r, 2, 4); place(b, 4, 4); // brute inside ranger light (r2)
  let f = E.forecast(g, r, b);
  assert.equal(f.ok, true);
  assert.ok(f.lines.some((l) => l.label === 'Target in light' && l.val === 10));
  place(b, 7, 4); b.lantern = false;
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
  place(s, 5, 4); place(b, 6, 4); place(r, 5, 1);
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
  place(v, 4, 4); place(b, 5, 4); v.ap = 2;
  E.spendAttack(g, v, b);
  assert.equal(v.ap, 0);
  place(s, 5, 5); s.ap = 2;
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
  place(r, 2, 4); place(b, 6, 4);
  E.setOverwatch(g, r);
  const hpBefore = b.hp;
  const events = E.moveUnit(g, b, [[6, 4], [5, 4], [4, 4]]);
  assert.ok(events.some((e) => e.type === 'attack' && e.forecast.lines.some((l) => l.label === 'Overwatch reaction' && l.val === -15)));
  assert.equal(r.overwatch, false); // spent
  assert.ok(b.hp <= hpBefore);
  // darkness: no trigger
  const g2 = fresh();
  const r2 = unit(g2, 'ranger'), b2 = unit(g2, 'brute');
  for (const u of g2.units) { u.lantern = false; place(u, 0, 8); }
  place(r2, 2, 4); place(b2, 6, 4); r2.lantern = false;
  E.setOverwatch(g2, r2);
  const ev2 = E.moveUnit(g2, b2, [[6, 4], [5, 4], [4, 4]]);
  assert.ok(!ev2.some((e) => e.type === 'attack'));
});

test('enemy shade telegraphs before striking from darkness', () => {
  const g = fresh();
  const es = unit(g, 'eshade'), v = unit(g, 'vanguard');
  for (const u of g.units) { u.lantern = false; place(u, 0, 8); }
  place(es, 5, 4); place(v, 7, 4);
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

console.log(`\n${passed} tests passed`);

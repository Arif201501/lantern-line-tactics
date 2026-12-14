// UI verification in a real Chromium (desktop + 390px phone + touch).
// Needs playwright-core: `npm i -D playwright-core` or set
// PLAYWRIGHT_CORE_PATH to an existing playwright-core install, and
// CHROME_PATH if the browser binary is not in the default cache.
//   node tools/ui-verify.mjs [--shots]   # --shots also rewrites screenshots/
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch {
  const p = process.env.PLAYWRIGHT_CORE_PATH
    || join(homedir(), 'workspace/makefun/screenshot-tool/node_modules/playwright-core');
  ({ chromium } = createRequire(join(p, 'package.json'))(p));
}
const exe = process.env.CHROME_PATH
  || join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const REPO = new URL('..', import.meta.url).pathname;
const PORT = 8813;
const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: REPO });
await new Promise((r) => setTimeout(r, 1000));
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {});
let failures = 0, errors = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}${extra ? ' ' + extra : ''}`);
  if (!ok) failures++;
};
const watch = (page) => {
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log('CONSOLE ERROR', m.text()); } });
  page.on('pageerror', (e) => { errors++; console.log('PAGE ERROR', e.message); });
};
const base = `http://127.0.0.1:${PORT}`;

// ---- F10 honest staging + screenshots (1280x880) ----
const page = await browser.newPage({ viewport: { width: 1280, height: 880 } });
watch(page);
const shots = [['1-cover.jpg', 'cover'], ['2-stealth.jpg', 'stealth'], ['3-tower.jpg', 'tower'], ['4-win.jpg', 'win']];
for (const [name, shot] of shots) {
  await page.goto(`${base}/?shot=${shot}&seed=20261214`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => {
    const { game: g, E } = window.__lantern;
    const illegal = g.units.filter((u) => u.alive && '#LH'.includes(E.tileAt(g, u.x, u.y)))
      .map((u) => `${u.cls}@${u.x},${u.y}`);
    return {
      illegal, log: g.log.slice(-3), over: g.over,
      enemiesAlive: g.units.filter((u) => u.side === 'enemy' && u.alive).length,
      forecast: document.getElementById('forecast').textContent,
      overlay: document.getElementById('overlay').textContent,
    };
  });
  check(`F10 ${shot}: all live units on legal tiles`, info.illegal.length === 0, JSON.stringify(info.illegal));
  if (shot === 'cover') {
    const logPct = info.log.join(' ').match(/Ranger -> Brute: (\d+)%/)?.[1];
    const panelPct = info.forecast.match(/HIT CHANCE\s*(\d+)%/)?.[1];
    check('F10 cover: log % equals forecast panel %', !!logPct && logPct === panelPct, `log ${logPct}% panel ${panelPct}%`);
    // P2: the Ranger already attacked (AP 0) in this shot, so the panel
    // must not invite another strike.
    check('P2 cover: AP0 panel says No AP left, never click/tap to strike',
      /No AP left/.test(info.forecast) && !/to strike/.test(info.forecast), info.forecast.slice(-90));
  }
  if (shot === 'win') {
    check('F10 win: no live enemies, overlay says enemies down: 2',
      info.enemiesAlive === 0 && /enemies down: 2/.test(info.overlay) && info.over?.stars === 3);
  }
  if (process.argv.includes('--shots')) {
    await page.screenshot({ path: join(REPO, 'screenshots', name), type: 'jpeg', quality: 80 });
    const kb = Math.round(statSync(join(REPO, 'screenshots', name)).size / 1024);
    check(`screenshot ${name} under 256 KB`, kb < 256, `${kb} KB`);
  }
}

// ---- desktop menu readable (M7) ----
await page.goto(`${base}/`, { waitUntil: 'load' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('lantern-line-unlocked', '6'); });
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(600);
const deskMenu = await page.evaluate(() => ({
  hOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  widths: [...document.querySelectorAll('[data-mission]')].map((b) => Math.round(b.getBoundingClientRect().width)),
}));
check('M7 desktop menu buttons readable, no overflow',
  deskMenu.hOverflow <= 0 && deskMenu.widths.length === 6 && Math.min(...deskMenu.widths) >= 200,
  JSON.stringify(deskMenu.widths));
await page.screenshot({ path: '/tmp/lantern-desktop-menu.png' });

// ---- F1 mobile menu 390px + desktop menu ----
const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
watch(mob);
await mob.goto(`${base}/`, { waitUntil: 'load' });
await mob.evaluate(() => localStorage.clear());
await mob.reload({ waitUntil: 'load' });
await mob.waitForTimeout(600);
const menu = await mob.evaluate(() => {
  const ov = document.getElementById('overlay').getBoundingClientRect();
  const board = document.getElementById('board').getBoundingClientRect();
  const side = document.getElementById('side').getBoundingClientRect();
  const btns = [...document.querySelectorAll('[data-mission]')].map((b) => {
    const r = b.getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width, clipped: b.scrollWidth > b.clientWidth + 1 };
  });
  return {
    hOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    overlayBelowBoard: ov.top >= board.bottom - 1,
    overlayAboveSide: ov.bottom <= side.top + 1 || side.top > ov.top,
    btns,
  };
});
check('F1 mobile menu: no horizontal overflow', menu.hOverflow <= 0, `${menu.hOverflow}px`);
check('F1 mobile menu: overlay flows below board, not over it', menu.overlayBelowBoard);
check('F1 mobile menu: 6 mission buttons inside viewport, unclipped',
  menu.btns.length === 6 && menu.btns.every((b) => b.left >= 0 && b.right <= 390 && !b.clipped),
  JSON.stringify(menu.btns.map((b) => Math.round(b.width))));
await mob.screenshot({ path: '/tmp/lantern-mobile-menu.png' });

// ---- F7 touch: first tap forecast, second tap strike ----
await mob.tap('[data-mission="1"]');
await mob.waitForTimeout(700);
if (await mob.evaluate(() => !document.getElementById('modal').hidden)) await mob.tap('#mClose');
await mob.waitForTimeout(300);
await mob.evaluate(() => {
  const g = window.__lantern.game;
  const shade = g.units.find((u) => u.cls === 'shade');
  const brute = g.units.find((u) => u.cls === 'brute');
  shade.x = brute.x - 1; shade.y = brute.y; shade.ap = 2;
});
const tapTile = async (x, y) => {
  const box = await mob.evaluate(() => {
    const r = document.getElementById('board').getBoundingClientRect();
    const g = window.__lantern.game;
    return { left: r.left, top: r.top, w: r.width, h: r.height, gw: g.w, gh: g.h };
  });
  await mob.touchscreen.tap(box.left + (x + 0.5) * box.w / box.gw, box.top + (y + 0.5) * box.h / box.gh);
  await mob.waitForTimeout(450);
};
const pos = await mob.evaluate(() => {
  const g = window.__lantern.game;
  const shade = g.units.find((u) => u.cls === 'shade');
  const brute = g.units.find((u) => u.cls === 'brute');
  return { shade: [shade.x, shade.y], brute: [brute.x, brute.y], hp: brute.hp, log: g.log.length };
});
await tapTile(...pos.shade);
await tapTile(...pos.brute); // first tap on enemy
const afterFirst = await mob.evaluate(() => ({
  forecastVisible: !document.getElementById('forecast').hidden,
  forecast: document.getElementById('forecast').textContent,
  hp: window.__lantern.game.units.find((u) => u.cls === 'brute').hp,
  attacks: window.__lantern.game.log.filter((l) => l.includes('Shade -> Brute')).length,
}));
check('F7 touch first tap shows forecast, no attack yet',
  afterFirst.forecastVisible && /HIT CHANCE/.test(afterFirst.forecast)
  && afterFirst.hp === pos.hp && afterFirst.attacks === 0);
await tapTile(...pos.brute); // second tap commits
const afterSecond = await mob.evaluate(() => ({
  attacks: window.__lantern.game.log.filter((l) => l.includes('Shade -> Brute')).length,
}));
check('F7 touch second tap strikes', afterSecond.attacks === 1);
await mob.screenshot({ path: '/tmp/lantern-mobile-game.png' });

// ---- F8 menu during enemy phase, restart is clean turn 1 ----
await page.goto(`${base}/?seed=20261214`, { waitUntil: 'load' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('lantern-line-unlocked', '6'); });
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('[data-mission="6"]');
await page.waitForTimeout(700);
if (await page.evaluate(() => !document.getElementById('modal').hidden)) await page.click('#mClose');
await page.evaluate(() => {
  const g = window.__lantern.game;
  for (const u of g.units) if (u.side === 'player') u.ap = 0;
  window.__pendingEndTurn = window.__lantern.endTurn(); // deliberately not awaited
});
await page.waitForTimeout(250); // enemy phase is animating now
await page.click('#btnMenu');
await page.waitForTimeout(300);
await page.click('[data-mission="1"]');
await page.waitForTimeout(4500); // old phase would have finished by now
const restart = await page.evaluate(() => {
  const g = window.__lantern.game;
  return { mission: g.mission.id, turn: g.turn, phase: g.phase };
});
check('F8 restart during enemy phase stays clean turn 1',
  restart.mission === 1 && restart.turn === 1 && restart.phase === 'player', JSON.stringify(restart));

// ---- F9 full-board enemy phase <= 3s at default speed ----
await page.evaluate(() => window.__lantern.startMission(6));
await page.waitForTimeout(400);
const phaseMs = await page.evaluate(async () => {
  const g = window.__lantern.game;
  for (const u of g.units) if (u.side === 'player') u.ap = 0;
  const t0 = performance.now();
  await window.__lantern.endTurn();
  return Math.round(performance.now() - t0);
});
check('F9 mission 6 enemy phase <= 3000ms default', phaseMs <= 3000, `${phaseMs}ms`);

// ---- M5 fresh seed per replay + M7 tutorial once ----
await page.goto(`${base}/`, { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('[data-mission="1"]');
await page.waitForTimeout(700);
const tut1 = await page.evaluate(() => !document.getElementById('modal').hidden);
if (tut1) await page.click('#mClose');
const seeds = await page.evaluate(async () => {
  const s1 = window.__lantern.game.seed;
  window.__lantern.startMission(1);
  await new Promise((r) => setTimeout(r, 700));
  return { s1, s2: window.__lantern.game.seed, modalAgain: !document.getElementById('modal').hidden };
});
check('M7 tutorial modal shows first time only', tut1 && !seeds.modalAgain);
check('M5 replay rolls a fresh seed', seeds.s1 !== seeds.s2, `${seeds.s1} -> ${seeds.s2}`);

// ---- P3 keyboard is dead behind Help and End-turn? modals ----
await page.goto(`${base}/?seed=20261214`, { waitUntil: 'load' });
await page.evaluate(() => {
  localStorage.clear(); localStorage.setItem('lantern-line-unlocked', '6');
  for (let i = 1; i <= 6; i++) localStorage.setItem(`ll-taught-${i}`, '1');
});
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
await page.evaluate(async () => {
  window.__lantern.startMission(2);
  const r = window.__lantern.game.units.find((u) => u.cls === 'ranger');
  await window.__lantern.clickTile({ x: r.x, y: r.y }); // select the Ranger
});
await page.waitForTimeout(400);
await page.click('#btnHelp');
await page.waitForTimeout(250);
await page.screenshot({ path: '/tmp/lantern-p3-help.png' });
for (const k of ['o', 'e', 'l', 'u', 'h', 'Tab', 'ArrowRight', 'm']) await page.keyboard.press(k);
await page.waitForTimeout(250);
const behindHelp = await page.evaluate(() => {
  const g = window.__lantern.game;
  const r = g.units.find((u) => u.cls === 'ranger');
  return {
    modalOpen: !document.getElementById('modal').hidden,
    modalText: document.getElementById('modalCard').textContent.slice(0, 40),
    ap: r.ap, overwatch: r.overwatch, turn: g.turn, phase: g.phase,
    mute: document.getElementById('btnMute').textContent,
  };
});
check('P3 O/E/etc do nothing behind Help modal',
  behindHelp.modalOpen && /How to play/.test(behindHelp.modalText)
  && behindHelp.ap === 2 && !behindHelp.overwatch && behindHelp.turn === 1
  && behindHelp.phase === 'player' && behindHelp.mute === '🔊', JSON.stringify(behindHelp));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('P3 Escape closes Help', await page.evaluate(() => document.getElementById('modal').hidden));
await page.keyboard.press('e'); // AP left -> End turn? confirm modal
await page.waitForTimeout(350);
for (const k of ['o', 'e', 'Tab']) await page.keyboard.press(k);
await page.waitForTimeout(250);
const behindConfirm = await page.evaluate(() => {
  const g = window.__lantern.game;
  const r = g.units.find((u) => u.cls === 'ranger');
  return {
    modalOpen: !document.getElementById('modal').hidden,
    modalText: document.getElementById('modalCard').textContent.slice(0, 20),
    ap: r.ap, overwatch: r.overwatch, turn: g.turn,
  };
});
check('P3 O/E do nothing behind End-turn? modal',
  behindConfirm.modalOpen && /End turn\?/.test(behindConfirm.modalText)
  && behindConfirm.ap === 2 && !behindConfirm.overwatch && behindConfirm.turn === 1,
  JSON.stringify(behindConfirm));
await page.keyboard.press('Escape'); // cancels the confirm, turn does not end
await page.waitForTimeout(250);
await page.keyboard.press('o'); // keyboard works again once modal is gone
await page.waitForTimeout(250);
const afterModal = await page.evaluate(() => {
  const g = window.__lantern.game;
  const r = g.units.find((u) => u.cls === 'ranger');
  return { modalHidden: document.getElementById('modal').hidden, turn: g.turn, ap: r.ap, overwatch: r.overwatch };
});
check('P3 Escape cancels confirm; O works after modal closes',
  afterModal.modalHidden && afterModal.turn === 1 && afterModal.overwatch && afterModal.ap === 0,
  JSON.stringify(afterModal));

// ---- P2 forecast panel at AP 0 never invites a strike ----
await page.evaluate(() => {
  window.__lantern.startMission(1);
  const g = window.__lantern.game;
  const v = g.units.find((u) => u.cls === 'vanguard');
  const b = g.units.find((u) => u.cls === 'brute');
  v.x = b.x - 1; v.y = b.y; v.ap = 0; // selected hero, in range, no AP
});
await page.waitForTimeout(400);
const tileCenter = async (x, y) => page.evaluate(([tx, ty]) => {
  const r = document.getElementById('board').getBoundingClientRect();
  const g = window.__lantern.game;
  return [r.left + (tx + 0.5) * r.width / g.w, r.top + (ty + 0.5) * r.height / g.h];
}, [x, y]);
const brutePos = await page.evaluate(() => {
  const b = window.__lantern.game.units.find((u) => u.cls === 'brute');
  return [b.x, b.y];
});
await page.mouse.move(...await tileCenter(...brutePos));
await page.waitForTimeout(250);
const ap0Panel = await page.evaluate(() => document.getElementById('forecast').textContent);
check('P2 AP0 hover panel: numbers shown, No AP left, no strike invite',
  /HIT CHANCE/.test(ap0Panel) && /No AP left/.test(ap0Panel) && !/to strike/.test(ap0Panel),
  ap0Panel.slice(-90));
await page.screenshot({ path: '/tmp/lantern-p2-ap0.png' });
await page.evaluate(() => { window.__lantern.game.units.find((u) => u.cls === 'vanguard').ap = 2; });
await page.mouse.move(...await tileCenter(brutePos[0] - 2, brutePos[1]));
await page.mouse.move(...await tileCenter(...brutePos));
await page.waitForTimeout(250);
const ap2Panel = await page.evaluate(() => document.getElementById('forecast').textContent);
check('P2 AP2 hover panel invites the strike again', /Click \/ tap the enemy to strike/.test(ap2Panel));

// ---- P4 hidden Night Shade: no glyph/HP pixels, no hover/click leak ----
await page.evaluate(() => {
  window.__lantern.startMission(6);
  const g = window.__lantern.game;
  const put = (cls, x, y, n = 0) => { const u = g.units.filter((a) => a.cls === cls)[n]; u.x = x; u.y = y; return u; };
  put('vanguard', 0, 8); put('ranger', 1, 8); put('keeper', 2, 8); put('shade', 3, 8);
  put('brute', 10, 8, 0); put('brute', 11, 8, 1); put('slinger', 9, 8);
  put('eshade', 11, 0, 1);
  const es = put('eshade', 8, 0, 0); es.telegraph = false; es.lantern = false;
});
await page.waitForTimeout(500);
const tilePixels = async (x, y) => page.evaluate(([tx, ty]) => {
  const c = document.getElementById('board');
  const g = window.__lantern.game;
  const t = c.width / g.w;
  const d = c.getContext('2d').getImageData(tx * t, ty * t, t, t).data;
  let pink = 0, teal = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] > 90 && d[i] > d[i + 2] + 20) pink++;        // enemy glyph/stroke
    if (d[i + 1] > 150 && d[i] < 120) teal++;              // HP bar
  }
  const { E } = window.__lantern;
  const es = g.units.find((u) => u.cls === 'eshade' && u.x === tx && u.y === ty);
  return { pink, teal, hidden: E.isHidden(g, E.lightMap(g), es), concealed: E.isConcealedFromPlayer(g, E.lightMap(g), es) };
}, [x, y]);
const hiddenPx = await tilePixels(8, 0);
check('P4 hidden Night Shade draws no glyph and no HP bar',
  hiddenPx.hidden && hiddenPx.concealed && hiddenPx.pink === 0 && hiddenPx.teal === 0,
  JSON.stringify(hiddenPx));
await page.screenshot({ path: '/tmp/lantern-p4-hidden.png' });
await page.mouse.move(...await tileCenter(8, 0));
await page.waitForTimeout(250);
const hoverLeak = await page.evaluate(async () => {
  const forecastHidden = document.getElementById('forecast').hidden;
  await window.__lantern.clickTile({ x: 8, y: 0 }); // probing click
  return {
    forecastHidden,
    card: document.getElementById('unitCard').textContent.slice(0, 30),
    attacks: window.__lantern.game.log.filter((l) => l.includes('-> Night Shade')).length,
  };
});
check('P4 hover shows no forecast and probing click reveals nothing',
  hoverLeak.forecastHidden && !/Night Shade/.test(hoverLeak.card) && hoverLeak.attacks === 0,
  JSON.stringify(hoverLeak));
await page.evaluate(() => {
  const es = window.__lantern.game.units.find((u) => u.cls === 'eshade' && u.x === 8 && u.y === 0);
  es.telegraph = true;
});
await page.waitForTimeout(1400); // let the probing floater fade
const telePx = await tilePixels(8, 0);
check('P4 telegraphing Night Shade is drawn clearly again',
  !telePx.concealed && telePx.pink > 100, JSON.stringify(telePx));
await page.screenshot({ path: '/tmp/lantern-p4-telegraph.png' });


// ---- Q1 undo cannot stack two heroes on one tile (real clicks, mission 1) ----
await page.evaluate(() => window.__lantern.startMission(1));
await page.waitForTimeout(400);
const clickTileMouse = async (x, y, wait = 650) => {
  await page.mouse.click(...await tileCenter(x, y));
  await page.waitForTimeout(wait);
};
await clickTileMouse(1, 6);            // select Vanguard
await clickTileMouse(3, 6);            // Vanguard (1,6)->(3,6)
await clickTileMouse(2, 7);            // select Shade
await clickTileMouse(1, 6);            // Shade takes Vanguard's origin tile
await clickTileMouse(3, 6);            // select Vanguard again
await page.keyboard.press('u');        // undo must be refused, with feedback
await page.waitForTimeout(200);
await page.screenshot({ path: '/tmp/lantern-q1-undo-blocked.png' });
const q1Blocked = await page.evaluate(() => {
  const g = window.__lantern.game;
  const v = g.units.find((u) => u.cls === 'vanguard');
  const s = g.units.find((u) => u.cls === 'shade');
  return { v: [v.x, v.y, v.ap], s: [s.x, s.y], undoKept: !!v.undo,
    log: g.log.some((l) => /cannot step back — that tile is occupied/.test(l)) };
});
check('Q1 undo onto occupied tile refused, no stacking, feedback logged',
  JSON.stringify(q1Blocked.v) === '[3,6,1]' && JSON.stringify(q1Blocked.s) === '[1,6]'
  && q1Blocked.undoKept && q1Blocked.log, JSON.stringify(q1Blocked));
await clickTileMouse(1, 6);            // select Shade
await clickTileMouse(2, 7);            // Shade leaves the origin tile
await clickTileMouse(3, 6);            // select Vanguard
await page.keyboard.press('u');        // same undo now succeeds
await page.waitForTimeout(300);
const q1Freed = await page.evaluate(() => {
  const v = window.__lantern.game.units.find((u) => u.cls === 'vanguard');
  return [v.x, v.y, v.ap];
});
check('Q1 undo succeeds once the origin tile is free', JSON.stringify(q1Freed) === '[1,6,2]', JSON.stringify(q1Freed));

// ---- Q2 highlight does not leak the concealed tile; click bumps honestly ----
await page.evaluate(() => {
  window.__lantern.startMission(6);
  const g = window.__lantern.game;
  const put = (cls, x, y, n = 0) => { const u = g.units.filter((a) => a.cls === cls)[n]; u.x = x; u.y = y; return u; };
  put('vanguard', 1, 0); put('ranger', 0, 8); put('keeper', 1, 8); put('shade', 2, 8);
  put('brute', 10, 8, 0); put('brute', 11, 8, 1); put('slinger', 9, 8);
  put('eshade', 11, 0, 1);
  const es = put('eshade', 4, 0, 0); es.telegraph = false; es.lantern = false;
});
await page.waitForTimeout(500);
await page.mouse.move(...await tileCenter(0, 0));
await page.waitForTimeout(300);
const q2View = await page.evaluate(() => {
  const { game: g, E } = window.__lantern;
  const v = g.units.find((u) => u.cls === 'vanguard');
  const es = g.units.find((u) => u.cls === 'eshade' && u.x === 4 && u.y === 0);
  const view = E.reachableForPlayer(g, v);
  const c = document.getElementById('board');
  const t = c.width / g.w;
  const d = c.getContext('2d').getImageData(4 * t, 0, t, t).data;
  let highlighted = 0; // teal movement-highlight wash over the dark floor
  for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 60 && d[i + 1] > d[i] + 15) highlighted++;
  return { concealed: E.isConcealedFromPlayer(g, E.lightMap(g), es),
    has40: view.has('4,0'), has50: view.has('5,0'), has41: view.has('4,1'), highlighted };
});
check('Q2 concealed tile (and beyond) highlight like empty floor',
  q2View.concealed && q2View.has40 && q2View.has50 && q2View.has41 && q2View.highlighted > 1000,
  JSON.stringify(q2View));
await page.screenshot({ path: '/tmp/lantern-q2-highlight.png' });
await clickTileMouse(4, 0, 900);       // order the move onto her tile: bump
const q2Bump = await page.evaluate(() => {
  const { game: g, E } = window.__lantern;
  const v = g.units.find((u) => u.cls === 'vanguard');
  const es = g.units.find((u) => u.cls === 'eshade' && u.x === 4 && u.y === 0);
  return { v: [v.x, v.y, v.ap], es: [es.x, es.y],
    concealed: E.isConcealedFromPlayer(g, E.lightMap(g), es),
    log: g.log.some((l) => /bumps into a Night Shade and stops at 4,1/.test(l)) };
});
check('Q2 move onto concealed tile stops beside her, revealed, no stacking',
  JSON.stringify(q2Bump.v) === '[3,0,1]' && JSON.stringify(q2Bump.es) === '[4,0]'
  && !q2Bump.concealed && q2Bump.log, JSON.stringify(q2Bump));
await page.screenshot({ path: '/tmp/lantern-q2-bump.png' });

// ---- Q3 tutorial never opens mid enemy phase ----
await page.goto(`${base}/`, { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
await page.evaluate(() => {
  // Same tick: start mission 1 and press E inside the 350ms teach delay.
  document.querySelector('[data-mission="1"]').click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
});
await page.waitForTimeout(300);
const q3Confirm = await page.evaluate(() => document.getElementById('modalCard').textContent.slice(0, 20));
await page.click('#mYes');             // end the turn: enemy phase begins
let q3Bad = 0, q3Final = null;
for (let i = 0; i < 48; i++) {
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => {
    const g = window.__lantern.game;
    return { open: !document.getElementById('modal').hidden,
      tutorial: /Click a hero, then a highlighted tile/.test(document.getElementById('modalCard').textContent),
      phase: g.phase, turn: g.turn };
  });
  if (st.open && st.tutorial && (st.phase === 'enemy' || st.turn === 1)) q3Bad++;
  if (st.open && st.tutorial) { q3Final = st; break; }
}
check('Q3 tutorial waits out confirm + enemy phase, opens on player turn 2',
  /End turn\?/.test(q3Confirm) && q3Bad === 0 && !!q3Final
  && q3Final.phase === 'player' && q3Final.turn === 2,
  JSON.stringify({ q3Confirm, q3Bad, q3Final }));
await page.screenshot({ path: '/tmp/lantern-q3-tutorial.png' });
if (q3Final) await page.click('#mClose');

check('no console/page errors', errors === 0, `${errors} errors`);
await browser.close();
server.kill();
console.log(failures ? `\n${failures} UI FAILURES` : '\nall UI checks passed');
process.exitCode = failures ? 1 : 0;

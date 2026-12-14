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

check('no console/page errors', errors === 0, `${errors} errors`);
await browser.close();
server.kill();
console.log(failures ? `\n${failures} UI FAILURES` : '\nall UI checks passed');
process.exitCode = failures ? 1 : 0;

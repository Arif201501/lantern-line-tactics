# lantern-line-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Arif201501/lantern-line-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Arif201501/lantern-line-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

LANTERN LINE — turn-based tactics where **lantern light is territory**. Every
tile is binary lit or dark, computed from lantern radius with walls blocking
sight. In light: +10 to hit and overwatch works. In darkness: −25, and a
Shade who snuffs her lantern is invisible to ranged fire — until she
backstabs for 5 and her lantern flares. Capture lantern towers to move the
light itself across the map.

Contents: 4 hero classes (Vanguard shield, Ranger, Lantern Keeper heal +
radius-3 light, stealth Shade) vs 3 enemy archetypes (Brute, Slinger,
telegraphing Night Shade) · 2 AP with movement highlight, path preview and
undo · fully open hit-chance forecast (base, light/dark, low/high cover
−20/−40, flank +25 crit, range, darkness strike +15/+1, overwatch −15,
hunker doubling cover, clamp 5–95) with the roll logged · expected-damage
enemy AI playing by the same rules · 6 missions (tutorial capture, two
towers, hold the line, dark-crossing evacuation, snuffed bell, finale) with
1–3 stars and localStorage progress · keyboard + mouse + touch · procedural
WebAudio with mute · high-contrast and reduced-motion toggles · class icons
differ by shape, not just colour. No network, no assets, no build step.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

## Verify it

```sh
node tests/engine.test.mjs   # rules: forecast, cover/flank, LoS/light, stealth, AP, overwatch, telegraph
node tools/sim.mjs 200       # bot balancing: greedy player vs the real enemy AI, win% per mission
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in dossier (deterministic)
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3dhrshbb&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>

# lantern-line-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Arif201501/lantern-line-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Arif201501/lantern-line-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

LANTERN LINE — turn-based tactics where **lantern light is territory**. Every
tile is binary lit or dark, computed from lantern radius with walls blocking
sight. A target in light is +10 to hit, and overwatch guards lit crossings.
Darkness is narrower than it sounds — every non-Shade carries a lit lantern,
so the only dark target is a snuffed Shade: ranged fire cannot target her at
all, melee against her is −25, and she backstabs for 6 (5 + 1 darkness)
before her lantern flares, locked lit for the rest of the turn. Capture
lantern towers to move the light itself across the map — enemies retake
them, too.

Contents: 4 hero classes (Vanguard shield, Ranger, Lantern Keeper heal +
radius-3 light, stealth Shade) vs 3 enemy archetypes (Brute, Slinger,
telegraphing Night Shade) · 2 AP with movement highlight, path preview and
undo · fully open forecast before you commit, on mouse hover and on first
touch tap (base, light, low/high cover −20/−40, flank +25 crit, range,
darkness strike +15/+1, overwatch −15, Vanguard shield −1 damage, hunker
doubling cover, clamp 5–95) with the roll logged · overwatch that triggers
per tile once a mover has covered 2+ tiles this turn, split moves included ·
enemy AI playing by the same rules, blind to a hidden Shade, Night Shades
always telegraphing before any strike from darkness · 6 missions (tutorial
capture, two towers, hold the line through the fifth enemy phase,
dark-crossing evacuation, snuffed bell, finale), each with a dawn turn
deadline shown in the HUD, 1–3 stars, localStorage progress and a fresh
seed every attempt · keyboard + mouse + touch · procedural
WebAudio with mute · high-contrast and reduced-motion toggles · class icons
differ by shape, not just colour. No network, no assets, no build step.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

## Verify it

```sh
node tests/engine.test.mjs   # rules: forecast+shield, cover/flank, LoS/light, stealth lock, AP, overwatch per tile, telegraph, hold/waves/heal/AI
node tools/sim.mjs 200       # bot balancing: greedy player vs the real enemy AI, win% per mission
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in dossier (deterministic)
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3dhrshbb&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>

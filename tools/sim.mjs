// Balancing simulation: greedy bot (same forecast/AI scoring as the enemy)
// plays every mission headlessly. Run: node tools/sim.mjs [runsPerMission]
import { MISSIONS, simulate } from '../game/src/engine.js';

const N = Number(process.argv[2] || 200);
console.log(`LANTERN LINE bot simulation, ${N} runs per mission`);
for (const m of MISSIONS) {
  let wins = 0, turns = 0, fallen = 0, stars = 0;
  for (let i = 0; i < N; i++) {
    const r = simulate(m.id, 1000 + i * 37);
    if (r.result === 'win') wins++;
    turns += r.turns; fallen += r.fallen; stars += r.stars;
  }
  console.log(
    `${m.id} ${m.name.padEnd(18)} win ${String(Math.round(wins / N * 100)).padStart(3)}%` +
    `  avgTurns ${(turns / N).toFixed(1)} (par ${m.par})  avgFallen ${(fallen / N).toFixed(2)}  avgStars ${(stars / N).toFixed(2)}`,
  );
}

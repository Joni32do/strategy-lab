/* Trains the value function of web/js/kiesel/brain.js by self-play.
 *
 *   node scripts/train_kiesel.mjs                 # train, then write weights.js
 *   node scripts/train_kiesel.mjs --rounds 0      # only measure the current weights
 *   node scripts/train_kiesel.mjs --rounds 0 --polish 1   # duel over single weights
 *
 * Each round, copies of the current brain play each other and remember every
 * position. Then a softmax regression asks: which numbers told who would win?
 * The new weights play the next round. That is approximate policy iteration,
 * the same loop Lumi runs on the phone (learn.js), only with more games.
 *
 * Polishing comes after it. A regression learns what winners have, which is
 * not quite the same as what makes them win. So every weight is tried larger
 * and smaller in duels, and a change stays only if it also wins a second
 * series on fresh islands. */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { WEIGHTS } from '../web/js/kiesel/weights.js';
import { fit, playGame } from '../web/js/kiesel/learn.js';
import { FEATURES, NF } from '../web/js/kiesel/brain.js';

const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : Number(process.argv[i + 1]); };

if (!isMainThread) {
  const { jobs } = workerData;
  const rows = []; const wins = {}; let turns = 0; let capped = 0;
  for (const j of jobs) {
    const g = playGame({ ...j, record: j.record });
    turns += g.rounds; if (g.winner < 0) capped += 1;
    if (g.winner >= 0) wins[j.names[g.winner]] = (wins[j.names[g.winner]] || 0) + 1;
    if (j.record) rows.push(...g.rows);
  }
  parentPort.postMessage({ rows, wins, turns, capped });
} else {
  const cores = Math.max(1, Math.min(10, os.cpus().length - 4));
  const run = (jobs) => Promise.all(Array.from({ length: cores }, (_, k) => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: jobs.filter((_, i) => i % cores === k) } });
    w.on('message', ok); w.on('error', no);
  }))).then((parts) => ({
    rows: parts.flatMap((p) => p.rows), turns: parts.reduce((a, p) => a + p.turns, 0),
    capped: parts.reduce((a, p) => a + p.capped, 0),
    wins: parts.reduce((a, p) => { for (const k in p.wins) a[k] = (a[k] || 0) + p.wins[k]; return a; }, {}),
  }));
  const setups = (i) => ({ players: 3 + (i % 2), goal: [7, 10, 7, 10][i % 4], pebbles: i % 3 !== 0, seed: 1e6 + i * 7919 });

  /* Duel: new weights in one seat against old weights in the others. */
  async function duel(a, b, games, salt = 0) {
    const jobs = Array.from({ length: games }, (_, i) => {
      const c = setups(i); const seat = i % c.players;
      return { ...c, seed: c.seed + salt, brains: Array.from({ length: c.players }, (_, p) => (p === seat ? a : b)), names: Array.from({ length: c.players }, (_, p) => (p === seat ? 'new' : 'old')) };
    });
    const r = await run(jobs);
    const fair = jobs.reduce((x, j) => x + 1 / j.players, 0) / games;
    return { win: (r.wins.new || 0) / games, fair, rounds: r.turns / games, capped: r.capped };
  }

  const rounds = arg('rounds', 5); const games = arg('games', 1200);
  // Start from a guess by hand, so that a run does not depend on the last one.
  const GUESS = [6, 4, 2.2, 1.2, 0.5, 0.5, 0.7, 0.4, 0.5, -0.5, 0.7, 0.6, 0.25, 1.6, 0.2, 0.7, 0.3, 0.5, 0.4, 0.5, 0.4, 0.6, 0.3, -1.0];
  let w = process.argv.includes('--resume') || !rounds ? WEIGHTS.slice() : GUESS.slice(); const start = GUESS.slice();
  for (let k = 0; k < rounds; k++) {
    const t0 = Date.now();
    const jobs = Array.from({ length: games }, (_, i) => {
      const c = setups(i);
      return { ...c, seed: c.seed + 31 * (k + 1), brains: Array(c.players).fill(w), names: Array(c.players).fill('x'), noise: 0.25, record: true };
    });
    const r = await run(jobs);
    const f = fit(r.rows, w, { epochs: 6, l2: 2e-4 });
    const d = await duel(f.w, w, 400, k * 101);
    console.log(`round ${k + 1}: ${r.rows.length} positions, loss ${f.before.toFixed(3)} -> ${f.after.toFixed(3)}, new brain wins ${(100 * d.win).toFixed(1)}% (fair share ${(100 * d.fair).toFixed(1)}%), ${d.rounds.toFixed(1)} rounds per game, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (d.win > d.fair) w = f.w;                  // only a brain that wins gets to teach the next
  }
  for (let pass = 0; pass < arg('polish', 0); pass++) {
    for (let i = 0; i < NF; i++) {
      for (const k of [2, 0.5]) {
        const x = w.slice(); x[i] = w[i] ? w[i] * k : (k > 1 ? 0.4 * (['excess', 'blocked'].includes(FEATURES[i][0]) ? -1 : 1) : 0);
        if (x[i] === w[i]) continue;
        const a = await duel(x, w, 500, 5000 + 97 * i);
        if (a.win < a.fair + 0.035) continue;
        const b = await duel(x, w, 1000, 900000 + 97 * i + pass);
        const keep = b.win > b.fair + 0.02;
        console.log(`${FEATURES[i][0].padEnd(12)} ${w[i].toFixed(2)} -> ${x[i].toFixed(2)}: ${(100 * a.win).toFixed(1)}%, then ${(100 * b.win).toFixed(1)}% (fair ${(100 * b.fair).toFixed(1)}%)${keep ? ' kept' : ''}`);
        if (keep) { w = x; break; }
      }
    }
  }
  const d = await duel(w, start, 600, 999);
  console.log(`final against the start: ${(100 * d.win).toFixed(1)}% (fair share ${(100 * d.fair).toFixed(1)}%), ${d.rounds.toFixed(1)} rounds per game, ${d.capped} without a winner`);
  FEATURES.forEach(([id], i) => console.log(id.padEnd(12), start[i].toFixed(2).padStart(7), w[i].toFixed(2).padStart(7)));
  if ((rounds || arg('polish', 0)) && !process.argv.includes('--dry')) {
    writeFileSync(new URL('../web/js/kiesel/weights.js', import.meta.url), `/* Weights of the value function in brain.js (order: FEATURES), learned by
 * self-play: node scripts/train_kiesel.mjs */
export const WEIGHTS = [
  ${w.map((x) => +x.toFixed(3)).join(', ')},
];
`);
  }
  console.log('features', NF);
}

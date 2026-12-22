/* Learning by playing: self-play games and the regression that turns them
 * into weights. Used by scripts/train_kiesel.mjs on a computer and by Lumi,
 * the apprentice, in a worker on the phone (lumi-worker.js). */

import { apply, newGame, points } from './engine.js';
import { NF, SIGNS, bestBird, bestDrop, bestFirstRoad, bestPlan, dream, features, openingWorth, outlook } from './brain.js';
import { NODES } from './geo.js';

/* One whole game between brains (weight vectors), as fast as it goes.
 * noise: chance of a random idea, so that new things get tried.
 * record: keep the features of every position at the end of each turn. */
export function playGame({ players = 3, goal = 7, pebbles = true, seed = 1, brains, noise = 0, record = false, cap = 70, depth = 3, beam = 3 }) {
  const s = newGame({ players, goal, pebbles, seed, first: seed % players });
  const rnd = quick(seed ^ 0x5bd1e995);
  const rows = [];
  const keep = (me) => {
    const f = features(s, me);
    const x = new Float32Array(players * NF);
    for (let p = 0; p < players; p++) x.set(f[p], p * NF);
    rows.push({ x, n: players, y: -1 });
  };
  while (s.phase !== 'over' && s.round < cap) {
    const p = s.turn;
    const w = brains[p];
    switch (s.phase) {
      case 'village0': {
        let best = 0; let top = -Infinity;
        for (let n = 0; n < NODES; n++) {
          if (s.shut[n]) continue;
          const v = openingWorth(s, p, n) + rnd() * (0.6 + 4 * noise);
          if (v > top) { top = v; best = n; }
        }
        apply(s, { t: 'village', n: best });
        break;
      }
      case 'road0': apply(s, { t: 'road', e: bestFirstRoad(s, p, s.last) }); break;
      case 'roll': {
        const a = scareFirst(s, p, w);
        apply(s, a || { t: 'roll' });
        break;
      }
      case 'drop':
        for (let q = 0; q < players; q++) if (s.owe[q]) apply(s, { t: 'drop', p: q, c: bestDrop(s, q, s.owe[q], brains[q]) });
        break;
      case 'bird': apply(s, bestBird(s, p, { w }).action); break;
      default: {
        const scare = s.phase === 'main' ? scareFirst(s, p, w) : null;
        if (scare) { apply(s, scare); break; }
        const plan = bestPlan(s, p, { w, depth, beam, bias: noise ? () => (rnd() - 0.5) * noise : null });
        if (plan.path.length) apply(s, plan.path[0]);
        else {
          if (record && s.round > 0) keep(p);
          apply(s, { t: 'end' });
        }
      }
    }
  }
  for (const r of rows) r.y = s.winner;
  return { winner: s.winner, rounds: s.round, rows: s.winner >= 0 ? rows : [], points: Array.from({ length: players }, (_, p) => points(s, p)) };
}

/** Play a scarecrow now? Yes if moving the magpie is worth more than keeping it. */
export function scareFirst(s, p, w) {
  if (s.carded || !s.dev[p][0]) return null;
  const after = dream(s, { t: 'scare' });
  const b = bestBird(after, p, { w });
  return b.value > outlook(s, p, w) + 0.02 ? { t: 'scare' } : null;
}

/** A small seeded random generator. */
export function quick(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Softmax regression with Adam: make the winner's score the highest. */
export function fit(rows, w0, { epochs = 4, rate = 0.02, l2 = 2e-4, batch = 256, mask = null } = {}) {
  const w = Float64Array.from(w0);
  const m = new Float64Array(NF); const v = new Float64Array(NF); const g = new Float64Array(NF);
  const z = new Float64Array(4);
  const loss = (ww) => {
    let sum = 0; const step = Math.max(1, Math.floor(rows.length / 20000)); let k = 0;
    for (let i = 0; i < rows.length; i += step) { sum += one(rows[i], ww, null, z); k += 1; }
    return sum / Math.max(1, k);
  };
  const before = loss(w);
  let t = 0;
  const order = rows.map((_, i) => i);
  for (let e = 0; e < epochs; e++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let i = 0; i < order.length; i += batch) {
      g.fill(0);
      const end = Math.min(order.length, i + batch);
      for (let j = i; j < end; j++) one(rows[order[j]], w, g, z);
      t += 1;
      const lr = rate / Math.sqrt(1 + e);
      for (let k = 0; k < NF; k++) {
        if (mask && !mask[k]) continue;
        const d = g[k] / (end - i) + l2 * w[k];
        m[k] = 0.9 * m[k] + 0.1 * d; v[k] = 0.999 * v[k] + 0.001 * d * d;
        w[k] -= (lr * (m[k] / (1 - 0.9 ** t))) / (Math.sqrt(v[k] / (1 - 0.999 ** t)) + 1e-8);
        if (w[k] * SIGNS[k] < 0) w[k] = 0;
      }
    }
  }
  return { w: Array.from(w), before, after: loss(w) };
}

function one({ x, n, y }, w, g, z) {
  let top = -Infinity;
  for (let p = 0; p < n; p++) {
    let s = 0; const o = p * NF;
    for (let k = 0; k < NF; k++) s += w[k] * x[o + k];
    z[p] = s; if (s > top) top = s;
  }
  let all = 0;
  for (let p = 0; p < n; p++) { z[p] = Math.exp(z[p] - top); all += z[p]; }
  if (g) {
    for (let p = 0; p < n; p++) {
      const d = z[p] / all - (p === y ? 1 : 0); const o = p * NF;
      for (let k = 0; k < NF; k++) g[k] += d * x[o + k];
    }
  }
  return -Math.log(Math.max(1e-9, z[y] / all));
}

/** Practice for an apprentice with weights w: play yourself, then learn from
 * the winners. New weights meet the old ones halfway, which keeps a lucky
 * evening from turning her head. */
export function practice({ w, mask = null, lessons = 0, games = 32, seed = Date.now(), onStep = () => null }) {
  const rows = [];
  for (let i = 0; i < games; i++) {
    const g = playGame({ players: 3, goal: 7, seed: (seed + i * 7919) >>> 0, brains: [w, w, w], noise: 0.5, record: true, cap: 45, depth: 2 });
    rows.push(...g.rows);
    onStep({ what: 'play', done: i + 1, all: games });
  }
  // The first lessons change a lot, later ones fine-tune.
  const f = fit(rows, w, { epochs: 10, rate: 0.05 / Math.sqrt(1 + lessons * 0.4), l2: 1e-3, mask });
  return f.w.map((x, i) => (w[i] ? (x + w[i]) / 2 : x));
}

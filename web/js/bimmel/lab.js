/* Ways to play Bimmel for experiments: the races in the guide and
 * scripts/bimmel_lab.mjs. All are Vera with one thing changed. */

import { apply, newGame } from './engine.js';
import { HABITS, decide } from './brain.js';
import { quick } from '../table/rng.js';

/* Without fear: securing the bottleneck first made no difference (measured),
 * but takes most of the time. */
const vera = { ...HABITS.vera, fear: 0 };
export const WAYS = {
  vera,
  alone: { ...vera, joint: false },                       // every ticket on its own
  short: { ...vera, pay: 0, turn: 0, long: 0 },           // the shortest way, long lines do not count
  greedy: { ...vera, more: 3 },                           // new tickets until the wagons are gone
  three: { ...vera, keep: 3 },                            // keeps all three tickets at the start
  late: { ...vera, hold: 0.5 },                           // collects in secret, then builds in one go
  first: { ...vera, fear: 0.6 },                          // the line whose loss would hurt most comes first
};

/** a, b: names from WAYS or habits. seat: where a sits. Returns 0 (a wins), 1 or -1. */
export function duel({ a, b }, seed, seat) {
  const who = [WAYS[a] || HABITS[a] || a, WAYS[b] || HABITS[b] || b]; const s = newGame({ players: 2, seed, first: seed % 2 }); const rnd = quick(seed + 5); let k = 0;
  while (s.phase !== 'over' && k++ < 2000) apply(s, decide(s, s.turn, who[(s.turn + seat) % 2], rnd));
  return s.winner < 0 ? -1 : (s.winner + seat) % 2;
}

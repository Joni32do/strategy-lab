/* Experiments with Stapel: two shopping plans against each other. */

import { newGame } from './engine.js';
import { PLANS, playOut } from './brain.js';

/** a, b: a plan or its name. seat: where a sits. Returns 0 (a wins), 1 or -1. */
export function duel({ a, b, set, castles = 5 }, seed, seat) {
  const A = PLANS[a] || a; const B = PLANS[b] || b;
  const s = newGame({ seed, castles, ...(set ? { set } : {}) });
  playOut(s, seat ? [B, A] : [A, B]);
  return s.winner < 0 ? -1 : (s.winner + seat) % 2;
}

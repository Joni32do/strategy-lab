/* Exams for Lumi: a row of quick games against two copies of an islander,
 * played with the same heads they use at the table. */

import { apply, newGame } from './engine.js';
import { decide, newMind } from './rivals.js';
import { quick } from './learn.js';

/** The school classes, one islander each. */
export const CLASSES = ['hilde', 'pip', 'brack', 'rocco', 'vera'];

/** How many of `games` games weights w win against two of `id`.
 * onStep({what: 'exam', done, all, won}) after each game. */
export function exam(w, id, { games = 30, seed = 1, onStep = () => null } = {}) {
  let won = 0;
  for (let i = 0; i < games; i++) {
    const seat = i % 3;
    const rnd = quick(seed * 7919 + i * 101);
    const s = newGame({ players: 3, goal: 7, seed: (seed * 104729 + i * 31) >>> 0, first: i % 3 });
    const minds = [0, 1, 2].map((p) => ({ ...newMind(p === seat ? 'lumi' : id), ...(p === seat ? { w } : null), seat: p, you: -1 }));
    let k = 0;
    while (s.phase !== 'over' && s.round < 45 && k++ < 3000) {
      const p = s.phase === 'drop' ? s.owe.findIndex(Boolean) : s.turn;
      apply(s, decide(p === s.turn ? s : { ...s, turn: p }, p, minds[p], rnd));
    }
    if (s.winner === seat) won += 1;
    onStep({ what: 'exam', done: i + 1, all: games, won: s.winner === seat });
  }
  return won;
}

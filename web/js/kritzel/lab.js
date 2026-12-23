/* Ways to play Kritzel for experiments: the races in the guide and
 * scripts/kritzel_lab.mjs. A "+" joins them: 'plain+everyday'.
 *
 *   plain     the most points now
 *   leaves    points plus what the kept letters are worth
 *   long      as many letters as possible, then points
 *   blind     does not see the colored fields
 *   everyday, known   only words of this level */

import { SIZE, VALUE, apply, newGame } from './engine.js';
import { bestAction } from './brain.js';
import { LEAVES } from './leaves.js';
import { loadWords } from './words.js';

/* What a move would pay on a board without colored fields, minus what it pays. */
const blindness = (s) => (m) => {
  const v = VALUE[s.lang]; let sum = 0;
  const at = (i) => s.cells[m.d === 1 ? m.line * SIZE + i : i * SIZE + m.line];
  let a = m.pos[0]; while (a > 0 && at(a - 1)) a -= 1;
  for (let i = a, k = 0; i < SIZE; i++) { if (at(i)) sum += v[at(i)]; else if (k < m.k && m.pos[k] === i) { sum += v[m.tile[k]]; k += 1; } else break; }
  return sum - m.pts;
};

export function player(name, lang) {
  const o = { min: 1 };
  for (const part of name.split('+')) {
    if (part === 'long') { o.leaves = false; o.taste = () => (m) => 1000 * m.k; }
    if (part === 'blind') { o.leaves = false; o.taste = blindness; }
    if (part === 'plain') o.leaves = false;
    if (part === 'everyday') o.min = 3;
    if (part === 'known') o.min = 2;
    const m = part.match(/^shift(-?[\d.]+)$/);            // every kept letter this much dearer
    if (m) { const w = LEAVES[lang]; o.w = { ...w, first: w.first.map((x) => x + +m[1]), again: w.again.map((x) => x + +m[1]) }; }
  }
  return o;
}
export const act = (s, o, dict) => bestAction(s, s.turn, dict, o.taste ? { ...o, taste: o.taste(s) } : o);

let dict = null;
export async function ready({ lang }) { dict = await loadWords(lang); }

/** One game a against b. seat: where a sits. Returns 0 (a wins), 1 or -1. */
export function duel({ a, b, lang }, seed, seat) {
  const who = [player(a, lang), player(b, lang)]; const s = newGame({ lang, seed, first: 0 });
  while (s.phase !== 'over' && s.turns < 120) apply(s, act(s, who[(s.turn + seat) % 2], dict));
  return s.winner < 0 ? -1 : (s.winner + seat) % 2;
}

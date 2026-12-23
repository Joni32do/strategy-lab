/* Chance that can be replayed: the seed travels in the game state (s.rng),
 * so a saved game goes on exactly as it would have. */

/** The next number, 0 <= x < 1. */
export function roll(s) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const pickInt = (s, n) => Math.floor(roll(s) * n);

export function shuffle(s, list) {
  for (let i = list.length - 1; i > 0; i--) { const j = pickInt(s, i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

/** A plain random function from a seed, for bots and experiments. */
export function quick(seed) { const s = { rng: seed | 0 }; return () => roll(s); }

export const hash = (text) => { let x = 2166136261; for (const c of text) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };

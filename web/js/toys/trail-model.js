/* Fox trails, the model: a small Markov decision process.
 *
 *   state    the field a fox stands on
 *   action   the arrow on that field
 *   chance   on ice the fox may slip sideways
 *   goal     the den; traps and getting lost end the walk
 *
 * Map letters: '.' grass, '#' rock, 'T' trap, '~' ice, 'D' den, 'S' start,
 * '*' a berry bush: a stop that is worth something, once per fox. */

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];      // up, right, down, left
export const STEPS = 60;

export const LEVELS = [
  { name: 'First steps', slip: 0, map: ['..D..', '.....', '.###.', '.....', '.....', '..S..'], tip: 'Swipe over the fields to paint arrows. The foxes follow them.' },
  { name: 'Mind the traps', slip: 0, map: ['....D', '.TT#.', '.....', '.#TT.', '.....', 'TT.#.', 'S....'], tip: 'Every field needs its own answer.' },
  { name: 'Thin ice', slip: 0.2, map: ['..D..', '.....', '~~~~~', 'T~~~T', '~~~~~', '.....', '..S..'], tip: 'On ice, one fox in five slips to the side. It needs an arrow there, too.' },
  { name: 'The narrow pass', slip: 0.25, map: ['..D...', '.T~~T.', '..~~..', '#T~~T#', '..~~..', '......', '..S...'], tip: 'Short and slippery, or long and safe?' },
  { name: 'Lake crossing', slip: 0.3, map: ['...D..', '~~~~~~', '~T~~T~', '~~~~~~', '~T~~~~', '~~~~T~', '..S...'], tip: 'Sometimes the best arrow points away from the den.' },
  { name: 'The long night', slip: 0.35, map: ['D~~~..', '~T~~T.', '~~~#~~', '.T~~~T', '~~~T~~', '..~~..', '#..S.#'], tip: 'Nobody brings all of them home here.' },
];

export function parse(level) {
  const rows = level.map; const H = rows.length; const W = rows[0].length;
  const cell = rows.join('').split('');
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x);
  const next = cell.map((c, i) => DIRS.map(([dx, dy]) => {
    const j = at((i % W) + dx, Math.floor(i / W) + dy);
    return j < 0 || cell[j] === '#' ? i : j;                  // rocks and edges: stay
  }));
  return { W, H, cell, next, slip: level.slip, start: cell.indexOf('S'), den: cell.indexOf('D') };
}

export const ends = (m, i) => m.cell[i] === 'D' || m.cell[i] === 'T';
/** Where a fox may land: [[field, probability], ...]. */
export function moves(m, i, a) {
  const s = m.cell[i] === '~' ? m.slip : 0;
  if (!s) return [[m.next[i][a], 1]];
  return [[m.next[i][a], 1 - s], [m.next[i][(a + 1) % 4], s / 2], [m.next[i][(a + 3) % 4], s / 2]];
}

/** Value iteration. v[i]: chance to get home from field i with the best
 * arrows (a tiny cost per step prefers short ways). Keeps every sweep, so the
 * toy can show the knowledge spreading from the den. */
export function solve(m, sweeps = 60) {
  let v = m.cell.map((c) => (c === 'D' ? 1 : 0));
  const film = [v];
  for (let k = 0; k < sweeps; k++) {
    const w = v.map((x, i) => (m.cell[i] === '#' || ends(m, i) ? x : Math.max(...DIRS.map((_, a) => 0.999 * moves(m, i, a).reduce((s, [j, p]) => s + p * v[j], 0)))));
    film.push(w);
    if (w.every((x, i) => Math.abs(x - v[i]) < 1e-5)) { v = w; break; }
    v = w;
  }
  const best = m.cell.map((c, i) => (c === '#' || ends(m, i) ? -1 : DIRS.reduce((b, _, a) => {
    const q = moves(m, i, a).reduce((s, [j, p]) => s + p * v[j], 0) - (m.next[i][a] === i ? 1e-6 : 0);
    return q > b[0] + 1e-9 ? [q, a] : b;
  }, [-1, 0])[1]));
  return { v, best, film };
}

/** Exact chance to get home within STEPS steps by following `arrows`. */
export function chanceHome(m, arrows) {
  let here = m.cell.map((_, i) => (i === m.start ? 1 : 0));
  let home = 0;
  for (let k = 0; k < STEPS; k++) {
    const to = Array(m.cell.length).fill(0);
    here.forEach((p, i) => {
      if (!p) return;
      if (arrows[i] < 0) return;                               // no arrow: lost
      for (const [j, q] of moves(m, i, arrows[i])) { if (m.cell[j] === 'D') home += p * q; else if (m.cell[j] !== 'T') to[j] += p * q; }
    });
    here = to;
  }
  return home;
}

/** One fox: the list of fields it visits, and how it ends. */
export function walk(m, arrows, rnd = Math.random) {
  const path = [m.start]; let i = m.start;
  for (let k = 0; k < STEPS; k++) {
    if (arrows[i] < 0) return { path, end: 'lost' };
    let r = rnd(); let j = i;
    for (const [t, p] of moves(m, i, arrows[i])) { r -= p; j = t; if (r <= 0) break; }
    i = j; path.push(i);
    if (m.cell[i] === 'D') return { path, end: 'home' };
    if (m.cell[i] === 'T') return { path, end: 'trap' };
  }
  return { path, end: 'lost' };
}

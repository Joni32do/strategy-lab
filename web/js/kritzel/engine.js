/* The rules of Kritzel, a word game on an 11 x 11 board. Pure functions on a
 * plain state; no drawing, no dictionary (words.js has it).
 *
 * A tile is a letter code (words.js), a blank in a rack or in the bag is
 * BLANK. On the board a blank is its letter plus JOKER, and worth nothing.
 *
 *   {t: 'play', tiles: [[cell, letter, blank], ...]}
 *   {t: 'swap', give: [tile, ...]}
 *   {t: 'pass'} */

import { shuffle } from '../table/rng.js';
import { codes, spell } from './words.js';

export const SIZE = 11;
export const CELLS = SIZE * SIZE;
export const CENTER = 60;
export const RACK = 7;
export const BLANK = 30;
export const JOKER = 32;
export const ALL_SEVEN = 40;               // extra points for a whole rack

/* 2 and 3: letter counts double, triple. 4 and 5: the word does. */
export const L2 = 2; export const L3 = 3; export const W2 = 4; export const W3 = 5;
const PLAN = `
..#.l.l.#..
.w...L...w.
#...l.l...#
...w...w...
l.l.L.L.l.l
.L...w...L.
l.l.L.L.l.l
...w...w...
#...l.l...#
.w...L...w.
..#.l.l.#..`;
export const BONUS = Uint8Array.from(PLAN.replace(/\n/g, ''), (c) => ({ l: L2, L: L3, w: W2, '#': W3 }[c] || 0));

/* How many of each letter are in the bag. The rarer a letter is in everyday
 * words, the more it pays: that is the whole price list. */
const BAGS = {
  de: 'E9 N5 T4 R4 S4 A4 I3 U3 L3 H2 G2 O2 B2 M2 D2 K1 C1 F1 P1 Z1 W1 Ä1 Ü1 V1 Ö1 J1 X1 Q1',
  en: 'E8 A5 I4 O4 R4 T4 N4 S3 L3 D3 U2 G2 C2 P2 M2 H2 B1 Y1 F1 K1 W1 V1 Z1 X1 J1 Q1',
};
const PRICES = {
  de: { ETNRSAIL: 1, HGUOB: 2, MKCFD: 3, PZWÄ: 4, ÜV: 6, Ö: 8, JYXQ: 10 },
  en: { ESARITNOL: 1, DCUGPM: 2, HB: 3, YFKWV: 4, ZX: 8, JQ: 10 },
};
export const BLANKS = 2;
export const bagOf = (lang) => BAGS[lang].split(' ').flatMap((x) => Array(+x.slice(1)).fill(codes(x[0])[0])).concat(Array(BLANKS).fill(BLANK));
export const VALUE = Object.fromEntries(Object.entries(PRICES).map(([lang, list]) => {
  const v = new Uint8Array(64);            // a joker on the board stays at 0
  for (const [letters, k] of Object.entries(list)) for (const c of codes(letters)) v[c] = k;
  return [lang, v];
}));

export function newGame({ lang = 'de', players = 2, seed = 1, first = 0 } = {}) {
  const s = {
    v: 1, lang, n: players, turn: first % players, phase: 'play', rng: seed | 0,
    cells: Array(CELLS).fill(0), bag: null, rack: [], score: Array(players).fill(0), still: 0, turns: 0, winner: -1,
  };
  s.bag = shuffle(s, bagOf(lang));
  for (let p = 0; p < players; p++) s.rack.push(s.bag.splice(-RACK));
  return s;
}

export const clone = (s) => ({ ...s, cells: s.cells.slice(), bag: s.bag.slice(), rack: s.rack.map((x) => x.slice()), score: s.score.slice() });
export const empty = (s) => !s.cells.some(Boolean);

/* ------------------------------------------------------------- judging a move */
const row = (c) => Math.floor(c / SIZE);
const col = (c) => c % SIZE;

/** The word through cell c in direction d (1 across, SIZE down) as cells. */
function wordAt(cells, c, d) {
  let a = c; let b = c;
  const edge = d === 1 ? (x) => col(x) : (x) => row(x);
  while (edge(a) > 0 && cells[a - d]) a -= d;
  while (edge(b) < SIZE - 1 && cells[b + d]) b += d;
  const out = [];
  for (let x = a; x <= b; x += d) out.push(x);
  return out;
}

/** Looks at tiles on the board: {ok, why, pts, words: [{cells, code, text, pts}]}.
 * why: 'none', 'line', 'gap', 'center', 'alone'. Whether the words exist is
 * for the dictionary to say: see check(). */
export function lay(s, tiles) {
  const no = (why) => ({ ok: false, why, pts: 0, words: [] });
  if (!tiles.length) return no('none');
  const sameRow = tiles.every((t) => row(t[0]) === row(tiles[0][0]));
  const sameCol = tiles.every((t) => col(t[0]) === col(tiles[0][0]));
  if (!sameRow && !sameCol) return no('line');
  const cells = s.cells.slice();
  for (const [c, letter, blank] of tiles) { if (cells[c]) return no('line'); cells[c] = letter + (blank ? JOKER : 0); }
  const fresh = new Set(tiles.map((t) => t[0]));
  let d = sameRow ? 1 : SIZE;
  if (tiles.length === 1 && wordAt(cells, tiles[0][0], 1).length < 2) d = SIZE;
  const main = wordAt(cells, tiles[0][0], d);
  if (!tiles.every((t) => main.includes(t[0]))) return no('gap');
  const first = empty(s);
  if (first && !fresh.has(CENTER)) return no('center');
  const list = main.length > 1 ? [main] : [];
  for (const [c] of tiles) { const w = wordAt(cells, c, d === 1 ? SIZE : 1); if (w.length > 1) list.push(w); }
  if (!first && list.every((w) => w.every((c) => fresh.has(c)))) return no('alone');
  if (!list.length) return no(first ? 'none' : 'alone');
  const value = VALUE[s.lang];
  let pts = tiles.length === RACK ? ALL_SEVEN : 0;
  const words = list.map((w) => {
    let sum = 0; let times = 1;
    for (const c of w) {
      const b = fresh.has(c) ? BONUS[c] : 0;
      sum += value[cells[c]] * (b === L2 ? 2 : b === L3 ? 3 : 1);
      if (b === W2) times *= 2; else if (b === W3) times *= 3;
    }
    pts += sum * times;
    const code = w.map((c) => cells[c] & 31);
    return { cells: w, code, text: spell(code), pts: sum * times };
  });
  return { ok: true, why: '', pts, words };
}

/** lay() plus the dictionary: why is 'word' and `bad` names the culprit. */
export function check(s, tiles, dict) {
  const m = lay(s, tiles);
  if (!m.ok) return m;
  m.level = 3;
  for (const w of m.words) {
    const k = dict.level(w.code);
    if (!k) return { ...m, ok: false, why: 'word', bad: w.text };
    m.level = Math.min(m.level, k);
  }
  return m;
}

/* --------------------------------------------------------------- playing it */
export const rackValue = (s, p) => s.rack[p].reduce((k, t) => k + VALUE[s.lang][t], 0);
export const canSwap = (s) => s.bag.length > 0;

function take(rack, tile) {
  const i = rack.indexOf(tile);
  if (i < 0) throw new Error(`no ${spell([tile])} in the rack`);
  rack.splice(i, 1);
}

export function apply(s, a, ev = null) {
  if (s.phase === 'over') throw new Error('the game is over');
  const p = s.turn; const rack = s.rack[p];
  const draw = () => { const got = []; while (rack.length < RACK && s.bag.length) { const t = s.bag.pop(); rack.push(t); got.push(t); } return got; };
  s.turns += 1;
  if (a.t === 'play') {
    const m = lay(s, a.tiles);
    if (!m.ok) throw new Error(`not a move: ${m.why}`);
    for (const [c, letter, blank] of a.tiles) { take(rack, blank ? BLANK : letter); s.cells[c] = letter + (blank ? JOKER : 0); }
    s.score[p] += m.pts;
    s.still = 0;
    const got = draw();
    ev?.push({ e: 'play', p, tiles: a.tiles, pts: m.pts, words: m.words, got });
    if (!rack.length) { finish(s, p, ev); return s; }
  } else if (a.t === 'swap') {
    if (!a.give.length || a.give.length > s.bag.length) throw new Error('cannot swap that many');
    for (const t of a.give) take(rack, t);
    const got = draw();
    s.bag.push(...a.give);
    shuffle(s, s.bag);
    s.still += 1;
    ev?.push({ e: 'swap', p, k: a.give.length, got });
  } else {
    s.still += 1;
    ev?.push({ e: 'pass', p });
  }
  if (s.still >= 2 * s.n) { finish(s, -1, ev); return s; }
  s.turn = (p + 1) % s.n;
  return s;
}

/* The end: what is left in a rack counts against you, and for whoever is out. */
function finish(s, out, ev) {
  s.phase = 'over';
  const left = s.rack.map((_, p) => rackValue(s, p));
  left.forEach((k, p) => { s.score[p] -= k; if (out >= 0) s.score[out] += k; });
  const top = Math.max(...s.score);
  s.winner = s.score.filter((x) => x === top).length > 1 ? -1 : s.score.indexOf(top);
  ev?.push({ e: 'over', out, left, winner: s.winner });
}

/** Letters that player p cannot see: the bag and the other racks. */
export function unseen(s, p) {
  const n = new Uint8Array(31);
  for (const t of bagOf(s.lang)) n[t] += 1;
  for (const c of s.cells) if (c) n[c & JOKER ? BLANK : c] -= 1;
  for (const t of s.rack[p]) n[t] -= 1;
  return n;
}

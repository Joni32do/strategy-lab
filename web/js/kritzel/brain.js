/* How a computer finds words: every legal move, and the best of them.
 *
 * The search is Appel and Jacobson's: a word must touch the board somewhere,
 * so it grows out of the "anchors", the empty cells next to a tile. The word
 * graph is walked along with it, so a dead end is noticed at the first
 * letter that leads nowhere. */

import {
  ALL_SEVEN, BLANK, BONUS, CELLS, CENTER, JOKER, L2, L3, RACK, SIZE, VALUE, W2, W3, canSwap, empty,
} from './engine.js';
import { ENDS, LAST } from './words.js';
import { LEAVES } from './leaves.js';

const MASK = new Uint32Array(CELLS);        // letters that fit the crossing word
const SUM = new Int16Array(CELLS);          // what the crossing tiles are worth, -1: no crossing word
const TOUCH = new Uint8Array(CELLS);        // is this cell an anchor?
const LINE = new Uint8Array(SIZE);
const have = new Int8Array(31);
const placedPos = new Int8Array(RACK + 1); const placedTile = new Uint8Array(RACK + 1);

/** Calls visit(move) for every legal move of `rack`. The move object is used
 * again and again: copy what you keep. min: least common word level allowed.
 *   {d, line, k, pos, tile, pts}: k tiles at pos[i] in this line (tile + JOKER = blank) */
export function eachMove(cells, rack, lang, dict, visit, min = 1) {
  const { e } = dict; const value = VALUE[lang];
  have.fill(0); for (const t of rack) have[t] += 1;
  const start = !cells.some(Boolean);
  for (let c = 0; c < CELLS; c++) {
    const r = Math.floor(c / SIZE); const q = c % SIZE;
    TOUCH[c] = cells[c] ? 0 : start ? (c === CENTER ? 1 : 0)
      : (r && cells[c - SIZE]) || (r < SIZE - 1 && cells[c + SIZE]) || (q && cells[c - 1]) || (q < SIZE - 1 && cells[c + 1]) ? 1 : 0;
  }
  const move = { d: 1, line: 0, k: 0, pos: placedPos, tile: placedTile, pts: 0 };
  const wordOk = (edge) => (edge & ENDS) && ((edge >>> 7) & 3) >= min;

  for (const d of [1, SIZE]) {
    const x = d === 1 ? SIZE : 1;                 // the crossing direction
    crossings(cells, x, e, value, wordOk);
    move.d = d;
    for (let line = 0; line < SIZE; line++) {
      const at = (i) => (d === 1 ? line * SIZE + i : i * SIZE + line);
      let any = false;
      for (let i = 0; i < SIZE; i++) { LINE[i] = cells[at(i)]; if (TOUCH[at(i)]) any = true; }
      if (!any) continue;
      move.line = line;
      let k = 0; let anchor = 0;

      const right = (node, i, end, sum, times, cross) => {
        // Everything before i is laid. May the word stop here?
        const free = i >= SIZE || !LINE[i];
        if (free && i > anchor && k && wordOk(end)) {
          move.k = k; move.pts = sum * times + cross + (k === RACK ? ALL_SEVEN : 0);
          visit(move);
        }
        if (i >= SIZE || !node) return;
        if (LINE[i]) {
          const want = LINE[i] & 31;
          for (let j = node; ; j++) {
            if ((e[j] & 31) === want) { right(e[j] >>> 9, i + 1, e[j], sum + value[LINE[i]], times, cross); return; }
            if (e[j] & LAST) return;
          }
        }
        if (k >= RACK) return;
        const c = at(i); const mask = MASK[c]; const b = BONUS[c];
        const lt = b === L2 ? 2 : b === L3 ? 3 : 1; const wt = b === W2 ? 2 : b === W3 ? 3 : 1;
        for (let j = node; ; j++) {
          const letter = e[j] & 31;
          if (mask >>> letter & 1) {
            for (const t of have[letter] ? (have[BLANK] ? [letter, BLANK] : [letter]) : have[BLANK] ? [BLANK] : NONE) {
              const pts = t === BLANK ? 0 : value[letter] * lt;
              have[t] -= 1; placedPos[k] = i; placedTile[k] = t === BLANK ? letter + JOKER : letter; k += 1;
              right(e[j] >>> 9, i + 1, e[j], sum + pts, times * wt, cross + (SUM[c] >= 0 ? (SUM[c] + pts) * wt : 0));
              k -= 1; have[t] += 1;
            }
          }
          if (e[j] & LAST) return;
        }
      };

      // Letters in front of the anchor: cells there touch nothing.
      const left = (node, room, edge) => {
        const n = k;
        const s0 = anchor - n;
        let sum = 0; let times = 1;
        for (let i = 0; i < n; i++) {
          placedPos[i] = s0 + i;
          const b = BONUS[at(s0 + i)];
          sum += (placedTile[i] & JOKER ? 0 : value[placedTile[i]]) * (b === L2 ? 2 : b === L3 ? 3 : 1);
          if (b === W2) times *= 2; else if (b === W3) times *= 3;
        }
        right(node, anchor, edge, sum, times, 0);
        if (!room || !node) return;
        for (let j = node; ; j++) {
          const letter = e[j] & 31;
          for (const t of have[letter] ? (have[BLANK] ? [letter, BLANK] : [letter]) : have[BLANK] ? [BLANK] : NONE) {
            have[t] -= 1; placedTile[k] = t === BLANK ? letter + JOKER : letter; k += 1;
            left(e[j] >>> 9, room - 1, e[j]);
            k -= 1; have[t] += 1;
          }
          if (e[j] & LAST) return;
        }
      };

      for (anchor = 0; anchor < SIZE; anchor++) {
        if (!TOUCH[at(anchor)]) continue;
        k = 0;
        if (anchor && LINE[anchor - 1]) {
          let i = anchor - 1; while (i > 0 && LINE[i - 1]) i -= 1;
          let node = 1; let sum = 0; let edge = 0;
          for (; i < anchor && node; i++) {
            const want = LINE[i] & 31; let j = node;
            while ((e[j] & 31) !== want) { if (e[j] & LAST) { j = -1; break; } j += 1; }
            if (j < 0) { node = 0; break; }
            edge = e[j]; node = edge >>> 9; sum += value[LINE[i]];
          }
          if (node) right(node, anchor, edge, sum, 1, 0);
        } else {
          let room = 0; while (anchor - room > 0 && !LINE[anchor - room - 1] && !TOUCH[at(anchor - room - 1)]) room += 1;
          left(1, Math.min(room, rack.length - 1), 0);
        }
      }
    }
  }
}
const NONE = [];

/* Which letters fit between the tiles above and below (or left and right)? */
function crossings(cells, d, e, value, wordOk) {
  const step = (node, want) => { if (!node) return 0; for (let j = node; ; j++) { if ((e[j] & 31) === want) return j; if (e[j] & LAST) return 0; } };
  for (let c = 0; c < CELLS; c++) {
    if (cells[c]) continue;
    const pos = d === 1 ? c % SIZE : Math.floor(c / SIZE);
    let a = 0; while (pos - a > 0 && cells[c - (a + 1) * d]) a += 1;
    let b = 0; while (pos + b < SIZE - 1 && cells[c + (b + 1) * d]) b += 1;
    if (!a && !b) { MASK[c] = 0xffffffff; SUM[c] = -1; continue; }
    let sum = 0; let node = 1;
    for (let i = a; i; i--) { const t = cells[c - i * d]; sum += value[t]; const j = step(node, t & 31); node = j ? e[j] >>> 9 : 0; }
    for (let i = 1; i <= b; i++) sum += value[cells[c + i * d]];
    let mask = 0;
    if (node) {
      for (let j = node; ; j++) {
        let edge = e[j]; let ok = true;
        for (let i = 1; i <= b && ok; i++) { const k = step(edge >>> 9, cells[c + i * d] & 31); if (k) edge = e[k]; else ok = false; }
        if (ok && wordOk(edge)) mask |= 1 << (e[j] & 31);
        if (e[j] & LAST) break;
      }
    }
    MASK[c] = mask >>> 0; SUM[c] = sum;
  }
}

/** A visited move as something that can be played: [[cell, letter, blank], ...]. */
export const tilesOf = (m) => Array.from({ length: m.k }, (_, i) => [
  m.d === 1 ? m.line * SIZE + m.pos[i] : m.pos[i] * SIZE + m.line, m.tile[i] & 31, m.tile[i] & JOKER ? 1 : 0]);

/* -------------------------------------------------------- what is left counts */
const VOWEL = new Uint8Array(31); for (const c of [1, 5, 9, 15, 21, 27, 28, 29]) VOWEL[c] = 1;   // A E I O U Ä Ö Ü

/** What kept letters are worth, in points on the next turns: learned from
 * games against itself (scripts/kritzel_lab.mjs). n: count per letter. */
export function leaveValue(n, lang, w = LEAVES[lang]) {
  let v = 0; let vowels = 0; let others = 0;
  for (let t = 1; t < 31; t++) {
    const k = n[t];
    if (!k) continue;
    v += w.first[t] + (k > 1 ? (k - 1) * w.again[t] : 0);
    if (VOWEL[t]) vowels += k; else if (t !== BLANK) others += k;
  }
  const gap = Math.abs(vowels - others);
  return v + (gap > 1 ? (gap - 1) * w.gap : 0);
}

const after = new Int8Array(31);
/** What the move leaves in the rack, as counts. */
function keep(rack, m) {
  after.fill(0); for (const t of rack) after[t] += 1;
  for (let i = 0; i < m.k; i++) after[m.tile[i] & JOKER ? BLANK : m.tile[i]] -= 1;
  return after;
}

/** The best moves, best first: [{tiles, pts, keep, value}].
 * value = points + what the kept letters are worth (nothing once the bag is empty).
 * taste(m, tiles): extra points a rival gives a move, for its character. */
export function bestMoves(s, p, dict, { min = 1, top = 1, leaves = true, taste = null, w = undefined } = {}) {
  const rack = s.rack[p]; const list = [];
  let floor = -Infinity;
  const last = !s.bag.length;
  const theirs = last ? s.rack.reduce((k, r, q) => k + (q === p ? 0 : r.reduce((a, t) => a + VALUE[s.lang][t], 0)), 0) : 0;
  eachMove(s.cells, rack, s.lang, dict, (m) => {
    let kept = 0;
    if (!last) kept = leaves ? leaveValue(keep(rack, m), s.lang, w) : 0;
    else if (m.k === rack.length) kept = 2 * theirs;               // going out: their letters count for you
    let value = m.pts + kept;
    if (taste) value += taste(m);
    if (value <= floor) return;
    const x = { d: m.d, tiles: tilesOf(m), pts: m.pts, keep: kept, value };
    let i = list.length; while (i && list[i - 1].value < value) i -= 1;
    list.splice(i, 0, x);
    if (list.length > top) list.pop();
    if (list.length === top) floor = list[top - 1].value;
  }, min);
  return list;
}

/** Which letters to give back when nothing good can be laid. */
export function bestSwap(s, p, w = undefined) {
  if (!canSwap(s)) return null;
  const rack = s.rack[p]; const most = Math.min(s.bag.length, rack.length);
  let best = null;
  for (let bits = 1; bits < 1 << rack.length; bits++) {
    const give = rack.filter((_, i) => bits >> i & 1);
    if (give.length > most) continue;
    const n = new Int8Array(31); rack.forEach((t, i) => { if (!(bits >> i & 1)) n[t] += 1; });
    const value = leaveValue(n, s.lang, w);
    if (!best || value > best.value) best = { t: 'swap', give, value };
  }
  return best;
}

/** The move of a player who wants to win: points plus letters, or a swap. */
export function bestAction(s, p, dict, opts = {}) {
  const [m] = bestMoves(s, p, dict, opts);
  const swap = opts.leaves === false && m ? null : bestSwap(s, p, opts.w);
  if (m && (!swap || m.value >= swap.value)) return { t: 'play', tiles: m.tiles };
  if (swap) return { t: 'swap', give: swap.give };
  return { t: 'pass' };
}
export { empty };

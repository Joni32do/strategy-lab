/* The brain every rival shares: a value function and a small search.
 *
 * chances(s, me) looks at the island through the eyes of player `me` and says
 * how likely each player is to win. It is a softmax over one linear score per
 * player: a dozen or two readable numbers (FEATURES) times learned weights
 * (weights.js, trained by self-play in scripts/train_kiesel.mjs).
 *
 * bestPlan(s, p) tries short chains of moves (swap at the dock, then build)
 * and keeps the chain that leaves the best chances.
 *
 * Nobody cheats: rivals' hands and cards count only by number, a bought card
 * is unknown until it is paid for, and a stolen card is a guess. */

import {
  COST, DESERT, PEBBLES, PIECES, apply, birdMoves, cardPlays, cardsLeft, clone, covers, openPoints,
  owner, pips, points, roadSpots, total, townSpots, villageSpots,
} from './engine.js';
import { EDGE_NODES, NODE_DOCK, NODE_EDGES, NODE_TILES, NODES, TILE_NODES, TILES } from './geo.js';
import { WEIGHTS } from './weights.js';

/* What the value function looks at, one line per number. The texts show up in
 * the "inside a rival's head" secrets. */
export const FEATURES = [
  ['points', 'points so far'],
  ['points2', 'being close to the goal'],
  ['income', 'cards per roll'],
  ['mix', 'a good mix of cards'],
  ['kinds', 'how many kinds of card come in'],
  ['build', 'wood together with clay'],
  ['grow', 'grain together with ore'],
  ['dock', 'cheap swaps at a dock'],
  ['cards', 'cards in hand'],
  ['excess', 'more than 7 cards in hand'],
  ['nearTown', 'nearly a town'],
  ['nearVillage', 'nearly a village'],
  ['nearCard', 'nearly a card'],
  ['spot0', 'a good spot, ready to build on'],
  ['spots', 'several spots to choose from'],
  ['spot1', 'a good spot one road away'],
  ['spot2', 'a good spot two roads away'],
  ['road', 'a long road'],
  ['roadTop', 'the longest road'],
  ['bird', 'scarecrows played'],
  ['birdTop', 'the most scarecrows'],
  ['secret', 'unplayed cards'],
  ['pebbles', 'pebbles'],
  ['blocked', 'cards the magpie keeps away'],
];
/* Which way each number may count: more income never hurts, more blocked cards
 * never help. Without this, learning mixes up cause and company: whoever is
 * rich also has more to block, so "blocked" looked like a good thing. */
export const SIGNS = FEATURES.map(([id]) => (id === 'excess' || id === 'blocked' ? -1 : 1));
export const NF = FEATURES.length;
export const FI = Object.fromEntries(FEATURES.map(([id], i) => [id, i]));

/* What a corner is worth to somebody who already gets `inc` (cards per roll). */
const RES_WEIGHT = [1.0, 1.0, 0.85, 1.1, 1.05];

/* Scratch space: features() runs tens of thousands of times per second. */
const INC = Array.from({ length: 4 }, () => new Float64Array(5));
const LOST = new Float64Array(4);
const DIST = new Int8Array(NODES);
const QUEUE = new Int16Array(NODES * 2);
const F = Array.from({ length: 4 }, () => new Float64Array(NF));

const near = (h, c, size) => {
  let miss = 0;
  for (let r = 0; r < 5; r++) if (h[r] < c[r]) miss += c[r] - h[r];
  return 1 - miss / size;
};

/** Fill and return the feature vectors of all players as player `me` sees them.
 * The arrays are reused by the next call: copy them if you keep them. */
export function features(s, me) {
  const { n, isle } = s;
  for (let p = 0; p < n; p++) { INC[p].fill(0); LOST[p] = 0; }
  for (let t = 0; t < TILES; t++) {
    const r = isle.res[t];
    if (r === DESERT) continue;
    const w = pips(isle.num[t]) / 36;
    const ns = TILE_NODES[t];
    for (let i = 0; i < 6; i++) {
      const b = s.bld[ns[i]];
      if (!b) continue;
      const p = (b - 1) & 7;
      const k = b > 8 ? 2 * w : w;
      INC[p][r] += k;
      if (t === s.bird) LOST[p] += k;                // it will fly on some day
    }
  }
  for (let p = 0; p < n; p++) {
    const f = F[p];
    f.fill(0);
    const inc = INC[p];
    const mine = p === me;
    const pts = mine ? points(s, p) : openPoints(s, p) + 0.2 * (total(s.dev[p]) + total(s.fresh[p]) + s.blind[p]);
    const x = pts / s.goal;
    f[0] = x;
    f[1] = x * x * x;
    let sumI = 0; let mix = 0; let kinds = 0; let dock = 0;
    for (let r = 0; r < 5; r++) {
      const v = inc[r];
      if (v <= 0) continue;
      sumI += v; mix += Math.sqrt(v); kinds += 1;
      dock += v * (4 - s.rate[p][r]);
    }
    f[2] = sumI;
    f[3] = mix / 2;
    f[4] = kinds / 5;
    f[5] = Math.min(inc[0], inc[1]) * 4;
    f[6] = Math.min(inc[3], inc[4]) * 4;
    f[7] = dock;
    const h = s.hand[p];
    const count = total(h);
    f[8] = Math.min(count, 7) / 7;
    f[9] = Math.max(0, count - 7) / 5;
    // How far a building or a card is. Of a rival we only know the number of cards.
    const canTown = s.nv[p] > 0 && s.nt[p] < PIECES.town;
    const canVillage = s.nv[p] < PIECES.village;
    if (mine) {
      if (canTown) { const a = near(h, COST.town, 5); f[10] = a * a; }
      if (canVillage) { const a = near(h, COST.village, 4); f[11] = a * a; }
      const a = near(h, COST.card, 3);
      f[12] = a * a;
    } else {
      const g = Math.min(1, count / 8);
      if (canTown) f[10] = 0.55 * g;
      if (canVillage) f[11] = 0.55 * g;
      f[12] = 0.7 * g;
    }
    if (canVillage) reach(s, p, inc, f);
    f[17] = Math.min(s.len[p], 10) / 10;
    f[18] = s.roadTop === p ? 1 : 0;
    f[19] = Math.min(s.used[p][0], 5) / 5;
    f[20] = s.birdTop === p ? 1 : 0;
    const held = total(s.dev[p]) + total(s.fresh[p]) + s.blind[p];
    f[21] = Math.min(4, mine ? held - s.dev[p][4] - s.fresh[p][4] : held) / 4;
    f[22] = Math.min(s.peb[p], 6) / 6;
    f[23] = LOST[p];
    // A spot is worth more while a village for it is within reach.
    f[13] *= 0.6 + 0.4 * f[11];
  }
  return F;
}

/* The best village spots p can reach with 0, 1 or 2 more roads. */
function reach(s, p, inc, f) {
  let head = 0; let tail = 0;
  DIST.fill(9);
  for (let n = 0; n < NODES; n++) {
    const b = s.bld[n];
    const o = b ? (b - 1) & 7 : -1;
    let on = o === p;
    if (!on) {
      const es = NODE_EDGES[n];
      for (let i = 0; i < es.length; i++) if (s.road[es[i]] === p) { on = true; break; }
    }
    if (on) { DIST[n] = 0; if (o < 0 || o === p) QUEUE[tail++] = n; }
  }
  const deep = Math.min(2, PIECES.road - s.nr[p]);
  let b0 = 0; let b1 = 0; let b2 = 0; let open = 0;
  for (let n = 0; n < NODES; n++) {
    if (DIST[n] === 0 && !s.shut[n]) { open += 1; const v = spotWorth(s, p, n, inc); if (v > b0) b0 = v; }
  }
  while (head < tail) {
    const n = QUEUE[head++];
    const d = DIST[n];
    if (d >= deep) continue;
    const es = NODE_EDGES[n];
    for (let i = 0; i < es.length; i++) {
      const e = es[i];
      if (s.road[e] >= 0) continue;
      const m = EDGE_NODES[e][0] === n ? EDGE_NODES[e][1] : EDGE_NODES[e][0];
      if (DIST[m] <= d + 1) continue;
      DIST[m] = d + 1;
      const b = s.bld[m];
      if (b && ((b - 1) & 7) !== p) continue;
      QUEUE[tail++] = m;
      if (s.shut[m]) continue;
      const v = spotWorth(s, p, m, inc);
      if (d === 0) { if (v > b1) b1 = v; } else if (v > b2) b2 = v;
    }
  }
  f[13] = b0; f[14] = Math.min(open, 3) / 3; f[15] = b1; f[16] = b2;
}

export function spotWorth(s, p, n, inc) {
  let v = 0;
  const ts = NODE_TILES[n];
  for (let i = 0; i < ts.length; i++) {
    const r = s.isle.res[ts[i]];
    if (r === DESERT) continue;
    v += (pips(s.isle.num[ts[i]]) / 36) * RES_WEIGHT[r] * (inc[r] > 0 ? 1 : 1.5);
  }
  if (NODE_DOCK[n] >= 0) {
    const k = s.isle.dock[NODE_DOCK[n]];
    v += k === 5 ? 0.04 : 0.02 + 0.3 * inc[k];
  }
  return v;
}

/* ------------------------------------------------------------------- value */
const dot = (w, f) => { let z = 0; for (let i = 0; i < NF; i++) z += w[i] * f[i]; return z; };

/** Win chance of every player, as `me` sees the table. */
export function chances(s, me, w = WEIGHTS) {
  if (s.phase === 'over') return Array.from({ length: s.n }, (_, p) => (p === s.winner ? 1 : 0));
  const f = features(s, me);
  const z = [];
  for (let p = 0; p < s.n; p++) z.push(dot(w, f[p]));
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const all = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / all);
}

/** The same as one number: my log-odds. Bigger is better, and small steps
 * still count when somebody is far ahead. */
export function outlook(s, me, w = WEIGHTS) {
  if (points(s, me) >= s.goal) return 50;
  const f = features(s, me);
  const mine = dot(w, f[me]);
  let rest = 0;
  for (let p = 0; p < s.n; p++) if (p !== me) rest += Math.exp(dot(w, f[p]));
  return mine - Math.log(rest);
}

/* ------------------------------------------------------------------- "what if" */
/** Which card a rival most likely holds: a guess from what their land pays. */
export function likelyCard(s, v) {
  let best = 0; let top = -1;
  const inc = [0, 0, 0, 0, 0];
  for (let t = 0; t < TILES; t++) {
    const r = s.isle.res[t];
    if (r === DESERT) continue;
    for (const n of TILE_NODES[t]) if (s.bld[n] && owner(s.bld[n]) === v) inc[r] += pips(s.isle.num[t]) * (s.bld[n] > 8 ? 2 : 1);
  }
  for (let r = 0; r < 5; r++) if (inc[r] > top) { top = inc[r]; best = r; }
  return best;
}

/** Apply an action without peeking at hidden cards. Returns a new state. */
export function dream(s, a) {
  const c = clone(s);
  if (a.t === 'card') return apply(c, { t: 'card', blind: true });
  if (a.t === 'bird' && a.v >= 0) {
    apply(c, { t: 'bird', h: a.h, v: -1 });
    const r = likelyCard(s, a.v);
    c.hand[c.turn][r] += 1;
    // Only the number of a rival's cards matters to the value function.
    const vh = c.hand[a.v];
    for (let q = 0; q < 5; q++) if (vh[q] > 0) { vh[q] -= 1; break; }
    return c;
  }
  if (a.t === 'market') {
    let guess = 0;
    for (let q = 0; q < s.n; q++) if (q !== s.turn) guess += total(s.hand[q]) * share(s, q, a.r);
    apply(c, { t: 'market', r: a.r });
    c.hand[c.turn][a.r] = s.hand[s.turn][a.r] + Math.round(guess);
    return c;
  }
  return apply(c, a);
}

function share(s, q, r) {
  let mine = 0.4; let all = 2;
  for (let t = 0; t < TILES; t++) {
    const k = s.isle.res[t];
    if (k === DESERT) continue;
    for (const n of TILE_NODES[t]) {
      if (s.bld[n] && owner(s.bld[n]) === q) { all += pips(s.isle.num[t]); if (k === r) mine += pips(s.isle.num[t]); }
    }
  }
  return mine / all;
}

/* ------------------------------------------------------------------- search */
/* Moves worth thinking about now (the magpie and discards have their own
 * functions). At most `wide` roads and swaps, so a turn takes milliseconds. */
function ideas(s, p) {
  const out = [];
  const h = s.hand[p];
  if (covers(h, COST.town)) for (const n of townSpots(s, p)) out.push({ t: 'town', n });
  if (covers(h, COST.village)) for (const n of villageSpots(s, p)) out.push({ t: 'village', n });
  if (covers(h, COST.card) && cardsLeft(s) > 0) out.push({ t: 'card' });
  if (covers(h, COST.road)) for (const e of roadSpots(s, p)) out.push({ t: 'road', e });
  for (let g = 0; g < 5; g++) {
    if (h[g] < s.rate[p][g]) continue;
    for (let r = 0; r < 5; r++) if (r !== g && s.bank[r] > 0) out.push({ t: 'bank', g, r });
  }
  if (s.pebbles && s.peb[p] >= PEBBLES) for (let r = 0; r < 5; r++) if (s.bank[r] > 0) out.push({ t: 'pebble', r });
  return out;
}

/**
 * The best chain of moves for the player to move, in phase main (or trail).
 * Returns {path: [actions], value, base}: `base` is the value of ending now.
 * @param opts {w, depth, beam, bias(action, s): number}
 */
export function bestPlan(s, p, opts = {}) {
  const { w = WEIGHTS, depth = 4, beam = 5, bias = null } = opts;
  const base = outlook(s, p, w);
  let best = { path: [], value: base, base };
  let front = [{ s, path: [], extra: 0 }];
  for (let d = 0; d < depth && front.length; d++) {
    const next = [];
    for (const node of front) {
      const acts = node.s.phase === 'trail'
        ? roadSpots(node.s, p).map((e) => ({ t: 'road', e }))
        : [...ideas(node.s, p), ...(node.s.carded ? [] : cardPlays(node.s, p).filter((a) => a.t !== 'scare'))];
      for (const a of acts) {
        const c = dream(node.s, a);
        const extra = node.extra + (bias ? bias(a, node.s) : 0);
        const value = outlook(c, p, w) + extra;
        next.push({ s: c, path: [...node.path, a], extra, value });
      }
    }
    next.sort((a, b) => b.value - a.value);
    front = [];
    const seen = new Set();
    for (const x of next) {
      const key = Math.round(x.value * 1e6);
      if (seen.has(key)) continue;               // the same moves in another order
      seen.add(key);
      front.push(x);
      if (x.value > best.value + 1e-9 && x.s.phase !== 'trail') best = { path: x.path, value: x.value, base };
      if (front.length >= beam) break;
    }
  }
  if (!best.path.length && s.phase === 'trail') {
    const e = roadSpots(s, p)[0];
    best.path = [{ t: 'road', e }];
  }
  return best;
}

/** Where to send the magpie. bias(action) adds a personal grudge. */
export function bestBird(s, p, { w = WEIGHTS, bias = null } = {}) {
  let best = null; let top = -Infinity;
  for (const a of birdMoves(s, p)) {
    const v = outlook(dream(s, a), p, w) + (bias ? bias(a) : 0);
    if (v > top) { top = v; best = a; }
  }
  return { action: best, value: top };
}

/** Which k cards to give up: drop the one that hurts least, k times. */
export function bestDrop(s, p, k, w = WEIGHTS) {
  const c = clone(s);
  const out = [0, 0, 0, 0, 0];
  for (let i = 0; i < k; i++) {
    let best = -1; let top = -Infinity;
    for (let r = 0; r < 5; r++) {
      if (!c.hand[p][r]) continue;
      c.hand[p][r] -= 1;
      const v = outlook(c, p, w) + 0.01 * c.hand[p][r];
      c.hand[p][r] += 1;
      if (v > top) { top = v; best = r; }
    }
    c.hand[p][best] -= 1; out[best] += 1;
  }
  return out;
}

/* ------------------------------------------------------------------ opening */
/** How good corner n is as an opening village for p: dots, variety, a dock
 * that fits, and room to grow. */
export function openingWorth(s, p, n, taste = null) {
  const have = [0, 0, 0, 0, 0];
  const nums = new Set();
  for (let m = 0; m < NODES; m++) {
    if (s.bld[m] !== p + 1) continue;
    for (const t of NODE_TILES[m]) if (s.isle.res[t] !== DESERT) { have[s.isle.res[t]] += pips(s.isle.num[t]); nums.add(s.isle.num[t]); }
  }
  let v = 0;
  const here = [0, 0, 0, 0, 0];
  for (const t of NODE_TILES[n]) {
    const r = s.isle.res[t];
    if (r === DESERT) continue;
    const k = pips(s.isle.num[t]);
    v += k * RES_WEIGHT[r] * (taste ? taste[r] : 1);
    if (!have[r] && !here[r]) v += 1.6;            // a new kind of card
    if (!nums.has(s.isle.num[t])) v += 0.35;       // a new number
    here[r] += k;
  }
  if ((have[0] + here[0]) && (have[1] + here[1])) v += 0.9;
  if ((have[3] + here[3]) && (have[4] + here[4])) v += 0.9;
  const d = NODE_DOCK[n];
  if (d >= 0) {
    const k = s.isle.dock[d];
    v += k === 5 ? 1.0 : 0.4 + 0.18 * (have[k] + here[k]);
  }
  return v;
}

/** The opening road: toward the best corner that will still be free. */
export function bestFirstRoad(s, p, n) {
  let best = -1; let top = -Infinity;
  for (const e of NODE_EDGES[n]) {
    if (s.road[e] >= 0) continue;
    const m = EDGE_NODES[e][0] === n ? EDGE_NODES[e][1] : EDGE_NODES[e][0];
    let v = -5;
    if (!s.bld[m]) {
      for (const f of NODE_EDGES[m]) {
        if (f === e || s.road[f] >= 0) continue;
        const k = EDGE_NODES[f][0] === m ? EDGE_NODES[f][1] : EDGE_NODES[f][0];
        if (!s.shut[k]) v = Math.max(v, openingWorth(s, p, k));
      }
    }
    if (v > top) { top = v; best = e; }
  }
  return best;
}

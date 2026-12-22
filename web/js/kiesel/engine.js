/* Kiesel, the rules: the settlers game this family calls "Siedler".
 *
 * Pure functions over one plain state object. No DOM, no clock, no global
 * randomness: every die and every drawn card comes from the seed stored in
 * the state, so a game can be saved as JSON, resumed, replayed, copied for a
 * bot's "what if" and simulated a thousand times in a worker.
 *
 *   const s = newGame({ players: 3, goal: 7, seed: 42 });
 *   legal(s)                every action the player to move may take
 *   apply(s, action, ev)    change s; push what happened to ev (for the show)
 *
 * catanatron stays the referee: tests/test_kiesel.py plays its games on this
 * engine too and compares every legal move, hand and bank on the way.
 *
 * Words      village = settlement, town = city, magpie = robber,
 *            scarecrow = knight, dock = harbor, pebble = see below.
 * Resources  0 wood, 1 clay, 2 wool, 3 grain, 4 ore
 * Cards      0 scarecrow, 1 gift basket, 2 market day, 3 trail crew, 4 landmark
 *
 * Phases     village0, road0   the opening placements
 *            roll              the dice have to be rolled (a card may go first)
 *            drop              somebody holds too many cards after a 7
 *            bird              the magpie has to move
 *            main              trade and build
 *            trail             free roads from a trail crew
 *            over              s.winner is set
 *
 * Pebbles (optional house rule): whoever gets nothing from a roll picks up a
 * pebble, and three pebbles buy one card of your choice. Bad luck pays a
 * little, so the opening is quicker and nobody only watches. */

import {
  DOCK_NODES, EDGE_NODES, EDGES, NODE_DOCK, NODE_EDGES, NODE_NEXT, NODE_TILES, NODES,
  TILE_NEXT, TILE_NODES, TILES, edgeOf,
} from './geo.js';

export const RES = ['wood', 'clay', 'wool', 'grain', 'ore'];
export const CARDS = ['scarecrow', 'gift', 'market', 'trail', 'landmark'];
export const COST = {
  road: [1, 1, 0, 0, 0],
  village: [1, 1, 1, 1, 0],
  town: [0, 0, 0, 2, 3],
  card: [0, 0, 1, 1, 1],
};
export const DECK = [14, 2, 2, 2, 5];
export const PIECES = { road: 15, village: 5, town: 4 };
export const LIMIT = 7;            // hold more on a 7 and half of them go
export const PEBBLES = 3;          // pebbles for one card
export const DESERT = -1;
/* Ways to roll a sum with two dice, out of 36: the dots on a number. */
export const pips = (n) => (n >= 2 && n <= 12 ? 6 - Math.abs(7 - n) : 0);

const zeros = (n) => Array(n).fill(0);
const sum = (a) => a[0] + a[1] + a[2] + a[3] + a[4];
export const total = sum;
export const covers = (have, need) => have[0] >= need[0] && have[1] >= need[1]
  && have[2] >= need[2] && have[3] >= need[3] && have[4] >= need[4];

/* ------------------------------------------------------------- randomness */
/* A small seeded generator (mulberry32). Its whole memory is s.rng. */
export function rand(s) {
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const pickInt = (s, n) => Math.floor(rand(s) * n);

function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickInt(s, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* -------------------------------------------------------------- the island */
const TILE_BAG = [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, DESERT];
const NUMBER_BAG = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const DOCK_BAG = [0, 1, 2, 3, 4, 5, 5, 5, 5];      // 5: three of a kind for anything

/* Draw islands until one is fair: no 6 or 8 side by side, no equal numbers
 * side by side, no big fields of one land, and every resource gets a share
 * of the good numbers. */
export function makeIsland(s) {
  let best = null;
  for (let tries = 0; tries < 400; tries++) {
    const res = shuffle(s, TILE_BAG.slice());
    const bag = shuffle(s, NUMBER_BAG.slice());
    const num = res.map((r) => (r === DESERT ? 0 : bag.pop()));
    let faults = 0;
    const dots = zeros(5);
    for (let t = 0; t < TILES; t++) {
      if (res[t] !== DESERT) dots[res[t]] += pips(num[t]);
      let same = 0;
      for (const u of TILE_NEXT[t]) {
        if (res[u] === res[t]) same += 1;
        if (u < t) continue;
        if (pips(num[t]) === 5 && pips(num[u]) === 5) faults += 6;
        if (num[t] && num[t] === num[u]) faults += 3;
      }
      if (same > 1) faults += 2;
    }
    for (let r = 0; r < 5; r++) {
      const least = r === 1 || r === 4 ? 8 : 10;
      if (dots[r] < least) faults += least - dots[r];
      if (dots[r] > 16) faults += dots[r] - 16;
    }
    if (!best || faults < best.faults) best = { res, num, faults };
    if (!faults) break;
  }
  return { res: best.res, num: best.num, dock: shuffle(s, DOCK_BAG.slice()) };
}

/* ---------------------------------------------------------------- new game */
export function newGame({ players = 3, goal = 7, pebbles = true, dice = 'wild', seed = 1, first = 0, island = null } = {}) {
  const n = players;
  const s = {
    v: 1, n, goal, pebbles, dice, seed: seed >>> 0, rng: seed >>> 0,
    isle: null,                       // {res, num, dock}: never changes
    bird: 0,                          // tile the magpie sits on
    bld: zeros(NODES),                // 0 empty, 1+p a village, 9+p a town
    road: Array(EDGES).fill(-1),
    shut: zeros(NODES),               // 1: nobody may build here any more
    bank: Array(5).fill(19),
    hand: Array.from({ length: n }, () => zeros(5)),
    dev: Array.from({ length: n }, () => zeros(5)),       // playable cards
    fresh: Array.from({ length: n }, () => zeros(5)),     // bought this turn
    used: Array.from({ length: n }, () => zeros(5)),      // played cards
    blind: zeros(n),                  // a bot's "what if": cards bought unseen
    rate: Array.from({ length: n }, () => Array(5).fill(4)),
    peb: zeros(n),
    nr: zeros(n), nv: zeros(n), nt: zeros(n),
    len: zeros(n), roadTop: -1, birdTop: -1,
    deck: null, at: 0, bag: null,
    turn: first, first, phase: 'village0', step: 0, last: -1,
    carded: false, rolled: false, free: 0, owe: zeros(n),
    round: 0, turns: 0, rolls: 0, die: [0, 0], hist: zeros(13),
    winner: -1,
  };
  s.isle = island || makeIsland(s);
  s.bird = s.isle.res.indexOf(DESERT);
  s.deck = shuffle(s, DECK.flatMap((k, i) => Array(k).fill(i)));
  return s;
}

/** A copy that can be changed freely. The island and the deck are shared. */
export function clone(s) {
  const c = { ...s };
  c.bld = s.bld.slice(); c.road = s.road.slice(); c.shut = s.shut.slice(); c.bank = s.bank.slice();
  c.hand = s.hand.map((x) => x.slice());
  c.dev = s.dev.map((x) => x.slice()); c.fresh = s.fresh.map((x) => x.slice()); c.used = s.used.map((x) => x.slice());
  c.blind = s.blind.slice(); c.rate = s.rate.map((x) => x.slice()); c.peb = s.peb.slice();
  c.nr = s.nr.slice(); c.nv = s.nv.slice(); c.nt = s.nt.slice(); c.len = s.len.slice();
  c.owe = s.owe.slice(); c.die = s.die.slice(); c.hist = s.hist.slice();
  if (s.bag) c.bag = s.bag.slice();
  return c;
}

/* --------------------------------------------------------------- questions */
export const owner = (b) => (b ? (b - 1) & 7 : -1);
export const isTown = (b) => b > 8;

/** Points everybody can see. */
export const openPoints = (s, p) => s.nv[p] + 2 * s.nt[p] + (s.roadTop === p ? 2 : 0) + (s.birdTop === p ? 2 : 0);
/** All points, landmarks in hand included. */
export const points = (s, p) => openPoints(s, p) + s.dev[p][4] + s.fresh[p][4];
export const cardsLeft = (s) => s.deck.length - s.at;
export const cardCount = (s, p) => sum(s.dev[p]) + sum(s.fresh[p]) + s.blind[p];

export function piecesLeft(s, p, what) {
  if (what === 'road') return PIECES.road - s.nr[p];
  if (what === 'village') return PIECES.village - s.nv[p];
  return PIECES.town - s.nt[p];
}

/** May p lay a road on edge e (cost aside)? */
export function roadFits(s, p, e) {
  if (s.road[e] >= 0) return false;
  for (const n of EDGE_NODES[e]) {
    const o = owner(s.bld[n]);
    if (o === p) return true;
    if (o >= 0) continue;                       // a rival's house ends the road
    for (const f of NODE_EDGES[n]) if (s.road[f] === p) return true;
  }
  return false;
}

export function villageFits(s, p, n) {
  if (s.shut[n]) return false;
  for (const e of NODE_EDGES[n]) if (s.road[e] === p) return true;
  return false;
}

export function roadSpots(s, p) {
  if (!piecesLeft(s, p, 'road')) return [];
  const out = [];
  for (let e = 0; e < EDGES; e++) if (s.road[e] < 0 && roadFits(s, p, e)) out.push(e);
  return out;
}

export function villageSpots(s, p) {
  if (!piecesLeft(s, p, 'village')) return [];
  const out = [];
  for (let n = 0; n < NODES; n++) if (!s.shut[n] && villageFits(s, p, n)) out.push(n);
  return out;
}

export function townSpots(s, p) {
  if (!piecesLeft(s, p, 'town')) return [];
  const out = [];
  for (let n = 0; n < NODES; n++) if (s.bld[n] === p + 1) out.push(n);
  return out;
}

/** Who can be robbed on tile t: rivals with a house there and a card in hand. */
export function victims(s, p, t) {
  const out = [];
  for (const n of TILE_NODES[t]) {
    const o = owner(s.bld[n]);
    if (o >= 0 && o !== p && sum(s.hand[o]) > 0 && !out.includes(o)) out.push(o);
  }
  return out;
}

export function birdMoves(s, p) {
  const out = [];
  for (let t = 0; t < TILES; t++) {
    if (t === s.bird) continue;
    const vs = victims(s, p, t);
    if (vs.length) for (const v of vs) out.push({ t: 'bird', h: t, v });
    else out.push({ t: 'bird', h: t, v: -1 });
  }
  return out;
}

const mayPlay = (s, p, c) => !s.carded && s.dev[p][c] > 0;

/** Every action of the player to move. In phase "drop" several players act at
 * once: s.owe says who owes how many, and each answers with one drop action. */
export function legal(s) {
  const p = s.turn;
  const out = [];
  switch (s.phase) {
    case 'village0':
      for (let n = 0; n < NODES; n++) if (!s.shut[n]) out.push({ t: 'village', n });
      return out;
    case 'road0':
      for (const e of NODE_EDGES[s.last]) if (s.road[e] < 0) out.push({ t: 'road', e });
      return out;
    case 'trail':
      return roadSpots(s, p).map((e) => ({ t: 'road', e }));
    case 'bird':
      return birdMoves(s, p);
    case 'roll':
      out.push({ t: 'roll' }, ...cardPlays(s, p));
      return out;
    case 'main': break;
    default: return out;
  }
  out.push({ t: 'end' }, ...cardPlays(s, p));
  const h = s.hand[p];
  if (covers(h, COST.road)) for (const e of roadSpots(s, p)) out.push({ t: 'road', e });
  if (covers(h, COST.village)) for (const n of villageSpots(s, p)) out.push({ t: 'village', n });
  if (covers(h, COST.town)) for (const n of townSpots(s, p)) out.push({ t: 'town', n });
  if (covers(h, COST.card) && cardsLeft(s) > 0) out.push({ t: 'card' });
  for (let g = 0; g < 5; g++) {
    if (h[g] < s.rate[p][g]) continue;
    for (let r = 0; r < 5; r++) if (r !== g && s.bank[r] > 0) out.push({ t: 'bank', g, r });
  }
  if (s.pebbles && s.peb[p] >= PEBBLES) for (let r = 0; r < 5; r++) if (s.bank[r] > 0) out.push({ t: 'pebble', r });
  return out;
}

export function cardPlays(s, p) {
  const out = [];
  if (s.carded) return out;
  if (mayPlay(s, p, 0)) out.push({ t: 'scare' });
  if (mayPlay(s, p, 1)) {
    for (let a = 0; a < 5; a++) {
      for (let b = a; b < 5; b++) {
        const both = a === b ? s.bank[a] > 1 : s.bank[a] > 0 && s.bank[b] > 0;
        if (both) out.push({ t: 'gift', a, b });
      }
      if (s.bank[a] > 0 && sum(s.bank) === 1) out.push({ t: 'gift', a, b: -1 });
    }
  }
  if (mayPlay(s, p, 2)) for (let r = 0; r < 5; r++) out.push({ t: 'market', r });
  if (mayPlay(s, p, 3) && roadSpots(s, p).length) out.push({ t: 'trail' });
  return out;
}

/* ------------------------------------------------------------ longest road */
/* The longest trail of p's roads that uses no road twice. A rival's house
 * ends a trail: you may arrive there but not walk through. */
export function roadLength(s, p) {
  const seen = new Uint8Array(EDGES);
  let best = 0;
  const walk = (n, len) => {
    if (len > best) best = len;
    for (const e of NODE_EDGES[n]) {
      if (s.road[e] !== p || seen[e]) continue;
      const m = EDGE_NODES[e][0] === n ? EDGE_NODES[e][1] : EDGE_NODES[e][0];
      seen[e] = 1;
      const o = owner(s.bld[m]);
      if (o >= 0 && o !== p) { if (len + 1 > best) best = len + 1; } else walk(m, len + 1);
      seen[e] = 0;
    }
  };
  for (let n = 0; n < NODES; n++) {
    let mine = false;
    for (const e of NODE_EDGES[n]) if (s.road[e] === p) mine = true;
    if (mine) walk(n, 0);
  }
  return best;
}

function awardRoad(s, ev) {
  const best = Math.max(...s.len);
  let top = s.roadTop;
  if (best < 5) top = -1;
  else if (top < 0 || s.len[top] < best) {
    const tops = [];
    for (let p = 0; p < s.n; p++) if (s.len[p] === best) tops.push(p);
    top = tops.length === 1 ? tops[0] : -1;
  }
  if (top !== s.roadTop) {
    if (ev) ev.push({ e: 'award', what: 'road', p: top, from: s.roadTop, len: best });
    s.roadTop = top;
  }
}

/* ------------------------------------------------------------------ moves */
function pay(s, p, cost) {
  const h = s.hand[p];
  for (let r = 0; r < 5; r++) { h[r] -= cost[r]; s.bank[r] += cost[r]; }
}

function putVillage(s, p, n) {
  s.bld[n] = p + 1;
  s.nv[p] += 1;
  s.shut[n] = 1;
  for (const m of NODE_NEXT[n]) s.shut[m] = 1;
  const d = NODE_DOCK[n];
  if (d >= 0) {
    const kind = s.isle.dock[d];
    const rate = s.rate[p];
    if (kind === 5) { for (let r = 0; r < 5; r++) rate[r] = Math.min(rate[r], 3); } else rate[kind] = 2;
  }
}

/** Pay out a roll (not a 7). Exported so bots can ask "what if an 8 comes?" */
export function harvest(s, roll, ev) {
  const want = [];
  const need = zeros(5);
  for (let t = 0; t < TILES; t++) {
    if (s.isle.num[t] !== roll || t === s.bird) continue;
    const r = s.isle.res[t];
    for (const n of TILE_NODES[t]) {
      const b = s.bld[n];
      if (!b) continue;
      const k = isTown(b) ? 2 : 1;
      want.push([owner(b), r, k, t, n]);
      need[r] += k;
    }
  }
  const got = zeros(s.n);
  for (let r = 0; r < 5; r++) {
    if (!need[r]) continue;
    if (need[r] > s.bank[r]) {
      // Not enough left: nobody gets any, unless only one player is waiting.
      const who = new Set(want.filter((w) => w[1] === r).map((w) => w[0]));
      if (s.strict || who.size > 1 || !s.bank[r]) {
        if (ev) ev.push({ e: 'empty', r });
        for (const w of want) if (w[1] === r) w[2] = 0;
        continue;
      }
      let left = s.bank[r];
      for (const w of want) if (w[1] === r) { w[2] = Math.min(w[2], left); left -= w[2]; }
    }
  }
  for (const [p, r, k, t, n] of want) {
    if (!k) continue;
    s.hand[p][r] += k; s.bank[r] -= k; got[p] += k;
    if (ev) ev.push({ e: 'gain', p, r, k, t, n });
  }
  if (s.pebbles) {
    for (let p = 0; p < s.n; p++) {
      if (got[p]) continue;
      s.peb[p] += 1;
      if (ev) ev.push({ e: 'pebble', p, have: s.peb[p] });
    }
  }
  return got;
}

function rollDice(s) {
  if (s.dice === 'fair') {
    // A bag with all 36 combinations. It is refilled before it runs dry, so
    // the last few rolls cannot be counted out.
    if (!s.bag || s.bag.length <= 6) s.bag = shuffle(s, Array.from({ length: 36 }, (_, i) => i));
    const c = s.bag.pop();
    return [1 + Math.floor(c / 6), 1 + (c % 6)];
  }
  return [1 + pickInt(s, 6), 1 + pickInt(s, 6)];
}

/** Everything after the dice have stopped. d = [a, b]. */
export function afterRoll(s, d, ev) {
  const roll = d[0] + d[1];
  s.die = d; s.rolled = true; s.rolls += 1; s.hist[roll] += 1;
  if (ev) ev.push({ e: 'dice', p: s.turn, d, roll });
  if (roll !== 7) {
    harvest(s, roll, ev);
    s.phase = 'main';
    return;
  }
  let any = false;
  for (let p = 0; p < s.n; p++) {
    const k = sum(s.hand[p]);
    s.owe[p] = k > LIMIT ? k >> 1 : 0;
    if (s.owe[p]) any = true;
  }
  if (ev) ev.push({ e: 'seven', p: s.turn, owe: s.owe.slice() });
  s.phase = any ? 'drop' : 'bird';
}

function takeCard(s, from, to, r, ev, why) {
  s.hand[from][r] -= 1;
  s.hand[to][r] += 1;
  if (ev) ev.push({ e: 'steal', p: to, v: from, r, why });
}

function checkWin(s, ev) {
  if (s.phase !== 'over' && s.phase !== 'village0' && s.phase !== 'road0' && points(s, s.turn) >= s.goal) {
    s.phase = 'over';
    s.winner = s.turn;
    if (ev) ev.push({ e: 'win', p: s.turn });
  }
}

/** Apply action a of the player to move (or of a.p in phase "drop"). */
export function apply(s, a, ev = null) {
  const p = s.turn;
  const h = s.hand[p];
  switch (a.t) {
    case 'village': {
      if (s.phase === 'village0') {
        putVillage(s, p, a.n);
        s.last = a.n;
        if (ev) ev.push({ e: 'village', p, n: a.n, opening: true });
        if (s.step >= s.n) {                    // the second village pays at once
          for (const t of NODE_TILES[a.n]) {
            const r = s.isle.res[t];
            if (r === DESERT) continue;
            h[r] += 1; s.bank[r] -= 1;
            if (ev) ev.push({ e: 'gain', p, r, k: 1, t, n: a.n });
          }
        }
        s.phase = 'road0';
        return s;
      }
      pay(s, p, COST.village);
      putVillage(s, p, a.n);
      if (ev) ev.push({ e: 'village', p, n: a.n });
      // It may have cut a rival's road in two.
      const cut = new Set();
      for (const e of NODE_EDGES[a.n]) if (s.road[e] >= 0 && s.road[e] !== p) cut.add(s.road[e]);
      if (cut.size) {
        for (const q of cut) s.len[q] = roadLength(s, q);
        awardRoad(s, ev);
      }
      break;
    }
    case 'road': {
      if (s.phase === 'road0') {
        s.road[a.e] = p; s.nr[p] += 1; s.len[p] = roadLength(s, p);
        if (ev) ev.push({ e: 'road', p, x: a.e, opening: true });
        s.step += 1;
        if (s.step < s.n) s.turn = (s.first + s.step) % s.n;
        else if (s.step < 2 * s.n) s.turn = (s.first + 2 * s.n - 1 - s.step) % s.n;
        else { s.phase = 'roll'; s.turn = s.first; s.round = 1; if (ev) ev.push({ e: 'start', p: s.turn }); return s; }
        s.phase = 'village0';
        return s;
      }
      const free = s.phase === 'trail';
      if (!free) pay(s, p, COST.road);
      s.road[a.e] = p; s.nr[p] += 1;
      s.len[p] = Math.max(s.len[p], roadLength(s, p));
      if (ev) ev.push({ e: 'road', p, x: a.e, free });
      awardRoad(s, ev);
      if (free) {
        s.free -= 1;
        if (!s.free || !roadSpots(s, p).length) { s.free = 0; s.phase = s.rolled ? 'main' : 'roll'; }
      }
      break;
    }
    case 'town':
      pay(s, p, COST.town);
      s.bld[a.n] = p + 9; s.nv[p] -= 1; s.nt[p] += 1;
      if (ev) ev.push({ e: 'town', p, n: a.n });
      break;
    case 'card': {
      pay(s, p, COST.card);
      if (a.blind) { s.blind[p] += 1; s.at += 1; break; }
      const c = a.c ?? s.deck[s.at];
      s.at += 1;
      s.fresh[p][c] += 1;
      if (ev) ev.push({ e: 'card', p, c });
      break;
    }
    case 'bank': {
      const k = s.rate[p][a.g];
      h[a.g] -= k; s.bank[a.g] += k; h[a.r] += 1; s.bank[a.r] -= 1;
      if (ev) ev.push({ e: 'bank', p, g: a.g, k, r: a.r });
      break;
    }
    case 'pebble':
      s.peb[p] -= PEBBLES; h[a.r] += 1; s.bank[a.r] -= 1;
      if (ev) ev.push({ e: 'swap', p, r: a.r });
      break;
    case 'trade': {                              // p gives a.give to a.q for a.get
      const q = s.hand[a.q];
      for (let r = 0; r < 5; r++) {
        h[r] += a.get[r] - a.give[r];
        q[r] += a.give[r] - a.get[r];
      }
      if (ev) ev.push({ e: 'trade', p, q: a.q, give: a.give, get: a.get });
      break;
    }
    case 'roll':
      afterRoll(s, a.d || rollDice(s), ev);
      break;
    case 'drop': {
      const q = s.hand[a.p];
      for (let r = 0; r < 5; r++) { q[r] -= a.c[r]; s.bank[r] += a.c[r]; }
      s.owe[a.p] = 0;
      if (ev) ev.push({ e: 'drop', p: a.p, c: a.c });
      if (!s.owe.some(Boolean)) s.phase = 'bird';
      break;
    }
    case 'bird': {
      const from = s.bird;
      s.bird = a.h;
      if (ev) ev.push({ e: 'bird', p, h: a.h, from, v: a.v });
      if (a.v >= 0) {
        let r = a.r;
        if (r == null) {
          let k = pickInt(s, sum(s.hand[a.v]));
          for (r = 0; k >= s.hand[a.v][r]; r++) k -= s.hand[a.v][r];
        }
        takeCard(s, a.v, p, r, ev, 'bird');
      }
      s.phase = s.rolled ? 'main' : 'roll';
      break;
    }
    case 'scare':
      s.dev[p][0] -= 1; s.used[p][0] += 1; s.carded = true;
      if (ev) ev.push({ e: 'play', p, c: 0 });
      if (s.used[p][0] >= 3 && s.birdTop !== p && (s.birdTop < 0 || s.used[p][0] > s.used[s.birdTop][0])) {
        if (ev) ev.push({ e: 'award', what: 'bird', p, from: s.birdTop, len: s.used[p][0] });
        s.birdTop = p;
      }
      s.phase = 'bird';
      break;
    case 'gift':
      s.dev[p][1] -= 1; s.used[p][1] += 1; s.carded = true;
      for (const r of [a.a, a.b]) if (r >= 0) { h[r] += 1; s.bank[r] -= 1; }
      if (ev) ev.push({ e: 'play', p, c: 1, a: a.a, b: a.b });
      break;
    case 'market': {
      s.dev[p][2] -= 1; s.used[p][2] += 1; s.carded = true;
      const took = zeros(s.n);
      for (let q = 0; q < s.n; q++) {
        if (q === p) continue;
        took[q] = s.hand[q][a.r]; h[a.r] += took[q]; s.hand[q][a.r] = 0;
      }
      if (ev) ev.push({ e: 'play', p, c: 2, r: a.r, took });
      break;
    }
    case 'trail':
      s.dev[p][3] -= 1; s.used[p][3] += 1; s.carded = true;
      s.free = Math.min(2, piecesLeft(s, p, 'road'));
      s.phase = 'trail';
      if (ev) ev.push({ e: 'play', p, c: 3 });
      break;
    case 'end':
      for (let c = 0; c < 5; c++) { s.dev[p][c] += s.fresh[p][c]; s.fresh[p][c] = 0; }
      s.carded = false; s.rolled = false; s.free = 0;
      s.turn = (p + 1) % s.n; s.turns += 1;
      if (s.turn === s.first) s.round += 1;
      s.phase = 'roll';
      if (ev) ev.push({ e: 'turn', p: s.turn });
      break;
    default: throw new Error(`unknown action ${JSON.stringify(a)}`);
  }
  checkWin(s, ev);
  return s;
}

/* ------------------------------------------------------ handy for the show */
/** Expected cards per roll for p, by resource (the magpie's tile pays nothing). */
export function income(s, p) {
  const out = zeros(5);
  for (let t = 0; t < TILES; t++) {
    const r = s.isle.res[t];
    if (r === DESERT || t === s.bird) continue;
    for (const n of TILE_NODES[t]) {
      const b = s.bld[n];
      if (b && owner(b) === p) out[r] += (isTown(b) ? 2 : 1) * pips(s.isle.num[t]) / 36;
    }
  }
  return out;
}

/** What p would get if `roll` came up now. */
export function payout(s, p, roll) {
  const out = zeros(5);
  for (let t = 0; t < TILES; t++) {
    if (s.isle.num[t] !== roll || t === s.bird) continue;
    for (const n of TILE_NODES[t]) {
      const b = s.bld[n];
      if (b && owner(b) === p) out[s.isle.res[t]] += isTown(b) ? 2 : 1;
    }
  }
  return out;
}

/** Dots around a corner: the quick measure of a good spot. */
export const nodeDots = (s, n) => NODE_TILES[n].reduce((k, t) => k + pips(s.isle.num[t]), 0);

export { DOCK_NODES, EDGE_NODES, NODE_DOCK, NODE_EDGES, NODE_NEXT, NODE_TILES, TILE_NODES, edgeOf };

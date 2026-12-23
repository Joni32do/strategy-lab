/* The rules of Stapel. Everybody starts with the same ten weak cards and buys
 * better ones; whoever owns the most points at the end wins.
 *
 * A turn: play one card with a face (more if a card allows it), then all your
 * money, then buy one card (more if ...). Played, bought and unused cards go
 * to your discards; when your pile is empty they are shuffled and come back.
 *
 *   {t: 'play', c}           a card from your hand
 *   {t: 'buy', c}            lays down all money first
 *   {t: 'end'}               clean up, draw five
 *   {t: 'pick', list}        the answer to s.ask: cards from the hand (or pile names) */

import { pickInt, shuffle } from '../table/rng.js';
import { CARDS, FIRST_SET, IDS, LANDS } from './cards.js';

export const HAND = 5;

export function newGame({ players = 2, seed = 1, first = 0, set = FIRST_SET, castles = 5 } = {}) {
  const s = {
    v: 1, n: players, rng: seed | 0, turn: first % players, phase: 'play', set: set.slice(), castles,
    pile: {}, deck: [], hand: [], used: [], table: [], out: [],
    has: Array.from({ length: players }, () => ({ penny: 7, hut: 3 })),   // how many of each card a player owns, wherever they are
    acts: 1, buys: 1, coins: 0, paid: false, ask: null, queue: [], turns: Array(players).fill(0), winner: -1, last: null,
  };
  for (const id of IDS) if (CARDS[id].kind !== 'act') s.pile[id] = { penny: 60, silver: 40, gold: 30, nettle: 10 * (players - 1) }[id] ?? castles;
  for (const id of set) s.pile[id] = 8;
  for (let p = 0; p < players; p++) {
    s.deck.push(shuffle(s, [...Array(7).fill('penny'), ...Array(3).fill('hut')]));
    s.hand.push([]); s.used.push([]);
    draw(s, p, HAND, null);
  }
  return s;
}

export const clone = (s) => ({
  ...s, pile: { ...s.pile }, deck: s.deck.map((x) => x.slice()), hand: s.hand.map((x) => x.slice()), used: s.used.map((x) => x.slice()),
  has: s.has.map((x) => ({ ...x })), table: s.table.slice(), out: s.out.slice(), queue: s.queue.map((q) => ({ ...q })), ask: s.ask && { ...s.ask }, turns: s.turns.slice(),
});

export const owned = (s, p) => [...s.deck[p], ...s.hand[p], ...s.used[p], ...(s.turn === p ? s.table : [])];
export const points = (s, p) => { const n = s.has[p]; return (n.hut || 0) + 3 * (n.house || 0) + 6 * (n.castle || 0) - (n.nettle || 0); };
export const moneyIn = (hand) => hand.reduce((k, c) => k + (CARDS[c].kind === 'money' ? CARDS[c].coins : 0), 0);
/** What you can spend now: coins on the table plus the money in your hand. */
export const purse = (s, p = s.turn) => s.coins + (s.paid ? 0 : moneyIn(s.hand[p]));
export const emptyPiles = (s) => Object.keys(s.pile).filter((c) => !s.pile[c]);
/** For sale is everything but pennies and nettles. */
export const forSale = (c) => c !== 'nettle' && c !== 'penny';
export const buyable = (s, coins = purse(s)) => Object.keys(s.pile).filter((c) => s.pile[c] > 0 && CARDS[c].cost <= coins && forSale(c));
const take = (list, c) => { const i = list.indexOf(c); if (i < 0) throw new Error(`no ${c} here`); list.splice(i, 1); return c; };

function draw(s, p, k, ev) {
  const got = [];
  for (let i = 0; i < k; i++) {
    if (!s.deck[p].length) {
      if (!s.used[p].length) break;
      s.deck[p] = shuffle(s, s.used[p]); s.used[p] = [];
      ev?.push({ e: 'shuffle', p, k: s.deck[p].length });
    }
    const c = s.deck[p].pop(); s.hand[p].push(c); got.push(c);
  }
  if (got.length) ev?.push({ e: 'draw', p, cards: got });
  return got;
}

function gain(s, p, c, ev, why, to = 'used') {
  if (!s.pile[c]) return false;
  s.pile[c] -= 1;
  s[to][p].push(c); s.has[p][c] = (s.has[p][c] || 0) + 1;
  ev?.push({ e: 'gain', p, c, why });
  return true;
}

/* Out of the deck, for good. */
function throwOut(s, p, c) { s.out.push(take(s.hand[p], c)); s.has[p][c] -= 1; }

export function legal(s) {
  if (s.phase === 'over') return [];
  if (s.ask) return options(s).map((list) => ({ t: 'pick', list }));
  const p = s.turn; const out = [];
  if (!s.paid && s.acts) for (const c of new Set(s.hand[p])) if (CARDS[c].kind === 'act') out.push({ t: 'play', c });
  if (s.buys) for (const c of buyable(s)) out.push({ t: 'buy', c });
  out.push({ t: 'end' });
  return out;
}

/* All answers to a question, for bots and tests. Cards of the same name are the same. */
function options(s) {
  const { ask } = s; const p = ask.p;
  if (ask.from === 'pile') return [...Object.keys(s.pile).filter((c) => canMake(s, c, ask.upto)).map((c) => [c]), ...(ask.min ? [] : [[]])];
  const pool = s.hand[p].filter((c) => !ask.only || CARDS[c].kind === ask.only).sort();
  const seen = new Set(); const out = [];
  const go = (i, list) => {
    if (list.length >= ask.min) { const key = list.join(); if (!seen.has(key)) { seen.add(key); out.push(list); } }
    if (list.length === ask.max) return;
    for (let j = i; j < pool.length; j++) if (j === i || pool[j] !== pool[j - 1]) go(j + 1, [...list, pool[j]]);
  };
  go(0, []);
  return out;
}
export const canMake = (s, c, upto) => s.pile[c] > 0 && CARDS[c].cost <= upto && forSale(c);

/* A question for a player. Without a choice it answers itself. */
function askFor(s, ask) {
  if (ask.from === 'pile') { if (!Object.keys(s.pile).some((c) => canMake(s, c, ask.upto))) return; } else {
    const pool = s.hand[ask.p].filter((c) => !ask.only || CARDS[c].kind === ask.only).length;
    if (!pool) return;
    ask.min = Math.min(ask.min, pool); ask.max = Math.min(ask.max, pool);
  }
  s.ask = ask;
}

/* Everything on a card, top to bottom. */
function run(s, c, ev) {
  const p = s.turn; const x = CARDS[c];
  s.acts += x.acts || 0; s.buys += x.buys || 0; s.coins += x.coins || 0;
  if (x.cards) draw(s, p, x.cards, ev);
  const others = Array.from({ length: s.n - 1 }, (_, i) => (p + 1 + i) % s.n);
  switch (x.then) {
    case 'sweep': askFor(s, { p, what: 'sweep', from: 'hand', min: 0, max: 4 }); break;
    case 'make': askFor(s, { p, what: 'make', from: 'pile', upto: x.upto, min: 1 }); break;
    case 'swap': askFor(s, { p, what: 'swap', from: 'hand', min: 1, max: 1 }); break;
    case 'twice': askFor(s, { p, what: 'twice', from: 'hand', only: 'act', min: 0, max: 1 }); break;
    case 'tax': for (const q of others) {
      if (s.hand[q].includes('umbrella')) { ev?.push({ e: 'guard', p: q, by: p }); continue; }
      if (s.hand[q].length > 3) s.queue.push({ q: { p: q, what: 'tax', from: 'hand', min: s.hand[q].length - 3, max: s.hand[q].length - 3 } });
    } break;
    case 'nettles': for (const q of others) {
      if (s.hand[q].includes('umbrella')) ev?.push({ e: 'guard', p: q, by: p }); else gain(s, q, 'nettle', ev, 'magpie');
    } break;
    default: break;
  }
}

/* Work off what is still waiting: taxed players, the second go of a doubled card. */
function settle(s, ev) {
  while (!s.ask && s.queue.length) {
    const job = s.queue.shift();
    if (job.q) askFor(s, job.q); else { ev?.push({ e: 'again', p: s.turn, c: job.run }); run(s, job.run, ev); }
  }
}

export function apply(s, a, ev = null) {
  if (s.phase === 'over') throw new Error('the game is over');
  const p = s.turn;
  if (a.t === 'pick') answer(s, a.list, ev);
  else if (s.ask) throw new Error('answer the question first');
  else if (a.t === 'play') {
    if (!s.acts || s.paid || CARDS[a.c].kind !== 'act') throw new Error(`cannot play ${a.c}`);
    s.table.push(take(s.hand[p], a.c));
    s.acts -= 1;
    ev?.push({ e: 'play', p, c: a.c });
    run(s, a.c, ev);
  } else if (a.t === 'buy') {
    if (!s.paid) {
      const cash = s.hand[p].filter((c) => CARDS[c].kind === 'money');
      s.hand[p] = s.hand[p].filter((c) => CARDS[c].kind !== 'money');
      s.coins += moneyIn(cash); s.table.push(...cash); s.paid = true;
      if (cash.length) ev?.push({ e: 'pay', p, cards: cash });
    }
    if (!s.buys || !buyable(s, s.coins).includes(a.c)) throw new Error(`cannot buy ${a.c}`);
    s.coins -= CARDS[a.c].cost; s.buys -= 1;
    gain(s, p, a.c, ev, 'buy');
  } else {
    s.used[p].push(...s.table, ...s.hand[p]);
    s.table = []; s.hand[p] = [];
    s.turns[p] += 1;
    ev?.push({ e: 'end', p });
    if (!s.pile.castle || emptyPiles(s).length >= 3) { finish(s, ev); return s; }
    draw(s, p, HAND, ev);
    s.turn = (p + 1) % s.n;
    s.acts = 1; s.buys = 1; s.coins = 0; s.paid = false;
    ev?.push({ e: 'turn', p: s.turn });
  }
  settle(s, ev);
  return s;
}

function answer(s, list, ev) {
  const { ask } = s;
  if (!ask) throw new Error('nobody asked');
  const { p } = ask;
  const ok = ask.from === 'pile' ? list.length <= 1 && list.length >= ask.min && list.every((c) => canMake(s, c, ask.upto))
    : list.length >= ask.min && list.length <= ask.max && list.every((c) => !ask.only || CARDS[c].kind === ask.only);
  if (!ok) throw new Error('not an answer to this question');
  s.ask = null;
  switch (ask.what) {
    case 'sweep': for (const c of list) throwOut(s, p, c); if (list.length) ev?.push({ e: 'sweep', p, cards: list }); break;
    case 'tax': for (const c of list) s.used[p].push(take(s.hand[p], c)); ev?.push({ e: 'tax', p, cards: list }); break;
    case 'make': if (list.length) gain(s, p, list[0], ev, 'make'); break;
    case 'swap': {
      const c = list[0]; throwOut(s, p, c); ev?.push({ e: 'sweep', p, cards: [c] });
      askFor(s, { p, what: 'make', from: 'pile', upto: CARDS[c].cost + 2, min: 1 });
      break;
    }
    case 'twice': if (list.length) {
      const c = take(s.hand[p], list[0]); s.table.push(c);
      ev?.push({ e: 'play', p, c, twice: true });
      s.queue.unshift({ run: c });
      run(s, c, ev);
    } break;
    default: break;
  }
}

/* Most points. If equal, fewer turns. */
function finish(s, ev) {
  s.phase = 'over';
  const pts = s.turns.map((_, p) => points(s, p));
  const rank = pts.map((x, p) => x * 1000 - s.turns[p]);
  const top = Math.max(...rank);
  s.winner = rank.filter((x) => x === top).length > 1 ? -1 : rank.indexOf(top);
  ev?.push({ e: 'over', winner: s.winner, pts });
}

/** What another player may imagine: hand and pile of `p` mixed again. */
export function forget(s, me) {
  const c = clone(s);
  for (let p = 0; p < s.n; p++) {
    if (p === me) { shuffle(c, c.deck[p]); continue; }
    const k = c.hand[p].length; const all = shuffle(c, [...c.hand[p], ...c.deck[p]]);
    c.hand[p] = all.slice(0, k); c.deck[p] = all.slice(k);
  }
  return c;
}
export { LANDS, pickInt };

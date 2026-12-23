/* How a computer plays Stapel.
 *
 * Playing the cards of a hand is easy: a few rules of thumb (playCards) come
 * close to perfect. The hard question is what to buy. Two answers:
 *
 *  - a plan: a shopping list with limits, read from top to bottom. The
 *    characters shop like this, and scripts/stapel_lab.mjs searched for the
 *    best list for the first set.
 *  - the crystal ball (look): try every card you could buy now, play the rest
 *    of the game out hundreds of times each, and see who wins. */

import { quick, shuffle } from '../table/rng.js';
import { BOOK } from './book.js';
import { CARDS, FIRST_SET, LANDS, PEOPLE } from './cards.js';
import { HAND, apply, buyable, canMake, clone, forget, owned, points, purse } from './engine.js';

/* ------------------------------------------------------------------- plans */
/* list: [card, how many at most], best first. houses, huts: buy them when so
 * few castles are left. A plan without a castle line buys one with 8 anyway. */
export const PLANS = {
  money: { name: 'Only money', list: [['castle', 99], ['gold', 99], ['silver', 99]], houses: 2, huts: 1 },
  baker: { name: 'Money and two Hildes', list: [['castle', 99], ['gold', 99], ['hilde', 2], ['silver', 99]], houses: 2, huts: 1 },
  best: { name: 'The best list', list: [['castle', 99], ['gold', 99], ['vera', 4], ['rocco', 2], ['brack', 2], ['silver', 99]], houses: 3, huts: 1 },
  clean: { name: 'Sweep first', list: [['castle', 99], ['broom', 1], ['gold', 99], ['vera', 4], ['brack', 2], ['rocco', 1], ['silver', 3], ['pip', 1]], houses: 2, huts: 1, wait: 3 },
  crowd: { name: 'Every helper once', list: [['castle', 99], ['vera', 2], ['brack', 2], ['fair', 2], ['magpie', 1], ['gold', 1], ['hilde', 2], ['rocco', 1], ['lumi', 1], ['tinker', 1], ['pip', 2], ['bench', 1], ['silver', 2], ['umbrella', 1], ['broom', 1]], houses: 1, huts: 0 },
};

const keyOf = (set) => PEOPLE.map((c, i) => (set.includes(c) ? String.fromCharCode(97 + i) : '')).join('');
/** Games in 100 the best list wins against "only money". */
export const bookWins = (set) => +(BOOK[keyOf(set)] || '|||0').split('|')[4];
/** The best list found for a market of eight (book.js). */
export function bookPlan(set) {
  if (!BOOK[keyOf(set)]) return PLANS.baker;
  const [list, houses, huts, wait] = BOOK[keyOf(set)].split('|');
  return { name: 'The best list', list: [['castle', 99], ...list.split(' ').map((x) => [{ G: 'gold', S: 'silver' }[x[0]] || PEOPLE[x.charCodeAt(0) - 97], +x.slice(1) || 99])], houses: +houses, huts: +huts, wait: +wait };
}
PLANS.book = bookPlan(FIRST_SET);

/* How the islanders shop in a market. */
export function planOf(id, set, seed = 1) {
  const some = (list) => list.filter(([c]) => set.includes(c) || !PEOPLE.includes(c));
  if (id === 'vera') return bookPlan(set);
  if (id === 'pip') return { list: some([['castle', 99], ...shuffle({ rng: seed }, set.slice()).map((c) => [c, CARDS[c].cost > 3 ? 2 : 1]), ['gold', 2], ['silver', 2]]), houses: 1, huts: 0 };
  if (id === 'rocco') return { list: some([['castle', 99], ['magpie', 3], ['gold', 99], ['rocco', 3], ['silver', 99]]), houses: 2, huts: 1 };
  if (id === 'brack') return { list: some([['castle', 99], ['gold', 99], ['brack', 3], ['vera', 1], ['fair', 1], ['silver', 99], ['pip', 1]]), houses: 2, huts: 1 };
  return { list: some([['castle', 99], ['hilde', 3], ['gold', 99], ['silver', 4], ['umbrella', 1], ['bench', 1]]), houses: 4, huts: 2 };       // hilde: cozy, a little early with the houses
}

/** What a hand of this deck is worth: coins to spend on average, how often it
 * reaches 8, and how often each sum comes (12 means 12 or more). The deck is
 * shuffled and played k times. */
export function strength(s, p, k = 120, seed = 5) {
  const all = owned(s, p); let sum = 0; let eight = 0; const rnd = { rng: seed }; const hist = Array(13).fill(0);
  for (let i = 0; i < k; i++) {
    const t = clone(s); t.turn = p; t.phase = 'play'; t.ask = null; t.queue = []; t.table = []; t.acts = 1; t.buys = 1; t.coins = 0; t.paid = false; t.n = 1; t.rng = seed * 1000 + i;
    t.deck[p] = shuffle(rnd, all.slice()); t.hand[p] = t.deck[p].splice(-HAND); t.used[p] = [];
    for (let go = 0; go < 60; go++) { if (t.ask) { apply(t, { t: 'pick', list: answer(t) }); continue; } const c = nextCard(t, p); if (!c) break; apply(t, { t: 'play', c }); }
    const v = purse(t, p); sum += v; eight += v >= 8; hist[Math.min(12, v)] += 1;
  }
  return { coins: sum / k, castle: eight / k, hist: hist.map((x) => x / k), cards: all.length };
}

/** What the plan buys with this many coins, or null. */
export function shop(s, p, plan, coins = purse(s)) {
  const left = s.pile.castle; const mine = s.has[p];
  const can = (c) => s.pile[c] > 0 && CARDS[c].cost <= coins;
  if (can('castle') && (mine.gold || 0) + (mine.silver || 0) >= (plan.wait || 0)) return 'castle';
  if (left <= plan.houses && can('house')) return 'house';
  if (left <= plan.huts && can('hut')) return 'hut';
  for (const [c, most] of plan.list) if (c in s.pile && can(c) && (mine[c] || 0) < most) return c;
  return null;
}

/* ---------------------------------------------------------- playing a hand */
/* How much a card is worth having, for answers to questions. */
const WORTH = { nettle: -3, penny: 0.6, hut: 0.2, umbrella: 2.2, broom: 1.5, pip: 2.6, bench: 2.6, silver: 3, hilde: 4.2, rocco: 3.8, lumi: 3.4, tinker: 3.4, brack: 5, fair: 5, vera: 5.6, magpie: 5.8, house: 1.4, gold: 6, castle: 5 };
const late = (s) => s.pile.castle <= 2;
const worth = (s, c) => (LANDS.includes(c) ? (late(s) ? 2.5 * CARDS[c].points : WORTH[c]) : late(s) ? WORTH[c] * 0.6 : WORTH[c]);

/* Cards that let the turn go on come first, then the strongest of the rest. */
const FIRST = { vera: 9, brack: 8, pip: 7, fair: 6 };
const THEN = { magpie: 6, hilde: 5, rocco: 4, umbrella: 3, tinker: 2.5, bench: 2, broom: 1 };

function junk(s, p) {
  const hand = s.hand[p]; const all = s.has[p];
  const cash = (all.penny || 0) + 2 * (all.silver || 0) + 3 * (all.gold || 0);
  const out = hand.filter((c) => c === 'nettle');
  if (s.pile.castle > 2) out.push(...hand.filter((c) => c === 'hut'));
  let spare = Math.max(0, cash - 5);
  for (const c of hand) if (c === 'penny' && spare > 0) { out.push(c); spare -= 1; }
  return out.slice(0, 4);
}

/** The next card to play from this hand, or null when it is time to buy. */
export function nextCard(s, p) {
  if (!s.acts || s.paid) return null;
  let best = null; let top = 0;
  const acts = s.hand[p].filter((c) => CARDS[c].kind === 'act');
  for (const c of new Set(acts)) {
    let v = FIRST[c] ? 10 + FIRST[c] : THEN[c] || 0;
    if (c === 'broom') v = junk(s, p).length > 1 ? (s.acts > 1 ? 12 : 5.5) : 0;
    if (c === 'magpie' && !s.pile.nettle) v = 3.5;
    if (c === 'lumi') v = acts.some((x) => x !== 'lumi' && x !== 'broom') ? 9.5 : 0;
    if (c === 'tinker') v = swapBest(s, p).gain > 0.5 ? (s.hand[p].includes('gold') && s.pile.castle ? 7 : 2.5) : 0;
    if (c === 'umbrella' && s.n > 1 && s.acts === 1 && acts.length > 1) v = 1.2;
    if (v > top) { top = v; best = c; }
  }
  return best;
}

function swapBest(s, p, hand = s.hand[p]) {
  let best = { gain: -9, out: hand[0], take: null };
  for (const c of new Set(hand)) {
    if (c === 'tinker' && hand.filter((x) => x === 'tinker').length < 2 && s.hand[p] === hand) continue;
    for (const g of Object.keys(s.pile)) {
      if (!canMake(s, g, CARDS[c].cost + 2)) continue;
      const v = (g === 'castle' ? 9 : worth(s, g)) - (c === 'castle' ? 12 : worth(s, c));
      if (v > best.gain) best = { gain: v, out: c, take: g };
    }
  }
  return best;
}

/** The answer to s.ask by rule of thumb. */
export function answer(s, plan = PLANS.baker) {
  const { ask } = s; const { p } = ask; const hand = s.hand[p];
  if (ask.what === 'sweep') return junk(s, p);
  if (ask.what === 'tax') {
    const dead = (c) => (LANDS.includes(c) || c === 'nettle' ? -5 : CARDS[c].kind === 'act' ? WORTH[c] - 1.5 : CARDS[c].coins * 1.6);
    return hand.slice().sort((a, b) => dead(a) - dead(b)).slice(0, ask.min);
  }
  if (ask.what === 'swap') return [swapBest(s, p, hand.slice()).out];
  if (ask.what === 'twice') {
    const list = hand.filter((c) => CARDS[c].kind === 'act' && c !== 'broom');
    const rank = { vera: 9, magpie: 8.5, hilde: 8, brack: 7, fair: 6.5, rocco: 5, pip: 4, lumi: 6, umbrella: 3, bench: 2.5, tinker: 2 };
    return list.length ? [list.sort((a, b) => rank[b] - rank[a])[0]] : [];
  }
  // make: the plan first, then the best thing for the money
  const mine = s.has[p];
  const want = plan.list.find(([c, most]) => c in s.pile && canMake(s, c, ask.upto) && (mine[c] || 0) < most && (CARDS[c].cost >= ask.upto - 1 || !late(s)));
  if (late(s) && canMake(s, 'house', ask.upto)) return ['house'];
  if (late(s) && s.pile.castle <= 1 && canMake(s, 'hut', ask.upto)) return ['hut'];
  if (want) return [want[0]];
  const list = Object.keys(s.pile).filter((c) => canMake(s, c, ask.upto)).sort((a, b) => worth(s, b) - worth(s, a));
  return list.length ? [list[0]] : [];
}

/** The next action of the player to move, following a plan. */
export function step(s, plan) {
  if (s.ask) return { t: 'pick', list: answer(s, plan) };
  const p = s.turn;
  const c = nextCard(s, p);
  if (c) return { t: 'play', c };
  if (s.buys) { const b = shop(s, p, plan); if (b) return { t: 'buy', c: b }; }
  return { t: 'end' };
}

/** Plays a game to its end. plans: one per seat. */
export function playOut(s, plans, limit = 60) {
  while (s.phase !== 'over' && s.turns[0] < limit) apply(s, step(s, plans[s.ask ? s.ask.p : s.turn]));
  return s;
}

/* --------------------------------------------------------- the crystal ball */
/** What the ball compares: every card you could buy now, and buying nothing. */
export function wishes(s, p, coins = purse(s, p)) {
  // Six points that also end the game while you are ahead: nothing to think about.
  if (coins >= CARDS.castle.cost && s.pile.castle === 1 && points(s, p) + 6 > Math.max(...s.turns.map((_, q) => (q === p ? -99 : points(s, q))))) return ['castle'];
  return [...buyable(s, coins), null];
}

/** Plays the rest of the game out, k times per card, with the same shuffles
 * for each of them. Returns sums, so that many short looks add up:
 * [{c, win, lead, n}]. Nobody's hand is known: `forget` mixes them again. */
export function look(s, p, list, { from = 0, k = 20, salt = 1, plan = bookPlan(s.set) } = {}) {
  const out = list.map((c) => ({ c, win: 0, lead: 0, n: k })); const plans = Array(s.n).fill(plan);
  for (let g = from; g < from + k; g++) for (const x of out) {
    const t = forget({ ...s, rng: (salt * 7919 + g * 104729) | 0 }, p);
    apply(t, x.c ? { t: 'buy', c: x.c } : { t: 'end' });
    playOut(t, plans);                             // further buys of this turn follow the plan
    const pts = t.turns.map((_, q) => points(t, q));
    x.win += t.phase === 'over' && t.winner === p ? 1 : t.winner < 0 ? 0.5 : 0;
    x.lead += pts[p] - Math.max(...pts.filter((_, q) => q !== p));
  }
  return out;
}
/** Games won count, points ahead make it calmer. */
export const glow = (x) => (x.win + 0.015 * x.lead) / x.n;
export const advise = (s, p, { k = 200, salt = 1, plan } = {}) => look(s, p, wishes(s, p), { k, salt, plan }).sort((a, b) => glow(b) - glow(a));

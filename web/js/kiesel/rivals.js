/* The islanders you play against: who they are, how they think, trade,
 * hold grudges and talk.
 *
 * All of them use the same brain (brain.js). What differs is what they love
 * (bias), how careful they are (noise), and how they feel about you (mood).
 * Every islander stands for one idea; you find it out by beating them
 * (secrets/list.js, "heads"). */

import { PEBBLES, RES, clone, covers, COST, legal, openPoints, pips, total } from './engine.js';
import {
  bestBird, bestDrop, bestFirstRoad, bestPlan, dream, openingWorth, outlook,
} from './brain.js';
import { scareFirst } from './learn.js';
import { WEIGHTS } from './weights.js';
import { NODES, NODE_DOCK, NODE_TILES } from './geo.js';

export const RIVALS = {
  hilde: {
    name: 'Hilde', kind: 'hedgehog', level: 1,
    tag: 'Bakes for everyone. Trades with a smile.',
    noise: 0.9, slip: 0.22, greed: -0.1, patience: 3, forgive: 0.5, trades: 1.2,
  },
  pip: {
    name: 'Pip', kind: 'squirrel', level: 2,
    tag: 'Swears that a number is "due".',
    noise: 0.55, slip: 0.12, greed: 0.05, patience: 2, forgive: 0.4, trades: 1, lucky: true,
  },
  brack: {
    name: 'Captain Brack', short: 'Brack', kind: 'otter', level: 3,
    tag: 'Knows every dock and every price.',
    noise: 0.2, slip: 0.03, greed: 0.3, patience: 2, forgive: 0.25, trades: 1.6,
    taste: { dock: 1.6 },
  },
  rocco: {
    name: 'Rocco', kind: 'boar', level: 3,
    tag: 'Friends with the magpie. Never forgets.',
    noise: 0.18, slip: 0.03, greed: 0.25, patience: 1, forgive: 0.08, trades: 0.8, grudge: 1.8,
    taste: { card: 0.35 },
  },
  vera: {
    name: 'Vera', kind: 'owl', level: 4,
    tag: 'Has already counted your cards.',
    noise: 0, slip: 0, greed: 0.35, patience: 1, forgive: 1, trades: 1, cool: true,
  },
  lumi: {
    name: 'Lumi', kind: 'firefly', level: 0,
    tag: 'Your apprentice. Knows what you taught her.',
    noise: 0.05, slip: 0.02, greed: 0.1, patience: 2, forgive: 0.6, trades: 1, learner: true,
  },
};
export const RIVAL_IDS = ['hilde', 'pip', 'brack', 'rocco', 'vera', 'lumi'];
export const shortName = (id) => RIVALS[id].short || RIVALS[id].name;

/* Everything about a rival that is not part of the rules: kept next to the
 * game state and saved with it. */
export const newMind = (id) => ({ id, mood: 0, asked: 0, offered: -1, hot: [] });

const weightsOf = (mind) => mind.w || WEIGHTS;

/* ------------------------------------------------------------------ playing */
/** The next action of rival p. `rnd` is a function, so tests can fix it. */
export function decide(s, p, mind, rnd = Math.random) {
  const who = RIVALS[mind.id];
  const w = weightsOf(mind);
  switch (s.phase) {
    case 'village0': return { t: 'village', n: openingSpot(s, p, who, rnd) };
    case 'road0': return { t: 'road', e: bestFirstRoad(s, p, s.last) };
    case 'roll': {
      if (rnd() < who.slip * 2) return { t: 'roll' };
      return scareFirst(s, p, w) || { t: 'roll' };
    }
    case 'bird': return birdFor(s, p, mind, rnd);
    case 'drop': return { t: 'drop', p, c: bestDrop(s, p, s.owe[p], w) };
    default: break;
  }
  if (s.phase === 'main' && rnd() > who.slip) {
    const a = scareFirst(s, p, w);
    if (a) return a;
  }
  // Now and then somebody simply overlooks a good move.
  if (s.phase === 'main' && rnd() < who.slip) return { t: 'end' };
  const bias = (a) => {
    let b = who.noise ? (rnd() - 0.5) * who.noise : 0;
    if (who.lucky && (a.t === 'village' || a.t === 'town')) b += due(s, a.n);
    if (who.taste?.card && a.t === 'card') b += who.taste.card;
    if (who.taste?.dock && a.t === 'bank') b += 0.05;
    return b;
  };
  const plan = bestPlan(s, p, { w, bias, depth: who.level >= 3 ? 4 : 3, beam: who.level >= 3 ? 6 : 3 });
  return plan.path[0] || { t: 'end' };
}

/* The gambler's fallacy as a feature: Pip builds where the numbers have
 * stayed away, because surely they must come now. */
function due(s, n) {
  let late = 0;
  for (const t of NODE_TILES[n]) {
    const k = s.isle.num[t];
    if (k) late += Math.max(-1, Math.min(2, (s.rolls * pips(k)) / 36 - s.hist[k]));
  }
  return 0.16 * late;
}

function openingSpot(s, p, who, rnd) {
  const list = [];
  for (let n = 0; n < NODES; n++) {
    if (s.shut[n]) continue;
    let v = openingWorth(s, p, n);
    if (who.taste?.dock && NODE_DOCK[n] >= 0) v += who.taste.dock;
    list.push([v + (rnd() - 0.5) * (0.4 + 5 * who.slip * 4), n]);
  }
  list.sort((a, b) => b[0] - a[0]);
  return list[0][1];
}

function birdFor(s, p, mind, rnd) {
  const who = RIVALS[mind.id];
  const bias = (a) => {
    let b = who.noise ? (rnd() - 0.5) * who.noise : 0;
    // A grudge makes you the first choice; a friend spares you.
    if (a.v === mind.you) b -= mind.mood * 0.22 * (who.grudge || (who.cool ? 0 : 1));
    return b;
  };
  return bestBird(s, p, { w: weightsOf(mind), bias }).action;
}

/* ------------------------------------------------------------------ trading */
/* What rival q gains by giving `give` and getting `get` from player p, in
 * log-odds, minus what q asks for it. Positive: q says yes.
 *
 * The premium for a strong partner is the idea of the old trading policy
 * (strategy_lab/games/catan/policy.py): the closer you are to winning, the
 * more it takes, and one step from the goal nobody helps you any more. */
export function keen(s, q, mind, p, give, get) {
  if (!covers(s.hand[q], give)) return -9;
  const who = RIVALS[mind.id];
  const gap = s.goal - openPoints(s, p);
  if (gap <= 1 && !who.learner) return -5;
  const w = weightsOf(mind);
  const before = outlook(s, q, w);
  const c = clone(s);
  for (let r = 0; r < 5; r++) {
    c.hand[q][r] += get[r] - give[r];
    c.hand[p][r] += give[r] - get[r];
  }
  // What can q do with it on their own turn? A short look ahead.
  const gain = Math.max(outlook(c, q, w), reachBest(c, q, w)) - Math.max(before, reachBest(s, q, w));
  const lead = Math.max(0, openPoints(s, p) - openPoints(s, q));
  const fear = 0.06 * lead + (gap <= 3 ? 0.22 * (4 - gap) : 0);
  const mood = who.cool ? 0 : 0.09 * mind.mood;
  return gain - who.greed * 0.45 - fear + mood;
}

/* The outlook after the best single build this hand allows. */
function reachBest(s, q, w) {
  let best = -Infinity;
  const h = s.hand[q];
  const saved = [s.turn, s.phase];
  s.turn = q; s.phase = 'main';
  for (const kind of ['town', 'village']) {
    if (!covers(h, COST[kind])) continue;
    const a = legal(s).find((x) => x.t === kind);
    if (a) best = Math.max(best, outlook(dream(s, a), q, w) - 0.35);   // it is not their turn yet
  }
  [s.turn, s.phase] = saved;
  return best;
}

const one = (r, k = 1) => { const a = [0, 0, 0, 0, 0]; a[r] = k; return a; };

/** Bundles player p could give away for one card r, cheapest first. */
function bundles(hand, r) {
  const out = [];
  for (let k = 1; k <= 3; k++) for (let g = 0; g < 5; g++) if (g !== r && hand[g] >= k) out.push(one(g, k));
  for (let a = 0; a < 5; a++) {
    for (let b = a + 1; b < 5; b++) {
      if (a === r || b === r || !hand[a] || !hand[b]) continue;
      const x = one(a); x[b] = 1; out.push(x);
    }
  }
  return out.sort((x, y) => total(x) - total(y));
}

/** Deals for one card r right now, best for player p first:
 * [{who: seat | 'dock' | 'pebble', give, get, cost}] */
export function dealsFor(s, p, r, minds, w = WEIGHTS) {
  const out = [];
  const h = s.hand[p];
  const worth = (give) => {                       // how much p would miss the cards
    const c = clone(s);
    for (let i = 0; i < 5; i++) c.hand[p][i] -= give[i];
    return outlook(s, p, w) - outlook(c, p, w);
  };
  const list = bundles(h, r).map((give) => ({ give, cost: total(give) * 0.5 + worth(give) }))
    .sort((a, b) => a.cost - b.cost);
  for (const m of minds) {
    if (!m || m.closed || s.hand[m.seat][r] < 1) continue;
    let found = 0;
    for (const { give, cost } of list) {
      if (keen(s, m.seat, m, p, one(r), give) <= 0) continue;
      out.push({ who: m.seat, give, get: one(r), cost });
      found += 1;
      if (found >= 2) break;
    }
  }
  if (s.bank[r] > 0) {
    let best = null;
    for (let g = 0; g < 5; g++) {
      if (g === r || h[g] < s.rate[p][g]) continue;
      const give = one(g, s.rate[p][g]);
      const cost = total(give) * 0.5 + worth(give);
      if (!best || cost < best.cost) best = { who: 'dock', give, get: one(r), cost, g };
    }
    if (best) out.push(best);
    if (s.pebbles && s.peb[p] >= PEBBLES) out.push({ who: 'pebble', give: one(0, 0), get: one(r), cost: 0.2 });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

/** How a rival looks at an offer: 2 happy, 1 tempted, 0 no. */
export function faceFor(s, mind, p, give, get) {
  if (!total(give) && !total(get)) return 1;
  if (!covers(s.hand[mind.seat], get)) return -1;            // does not have it
  const k = keen(s, mind.seat, mind, p, get, give);
  return k > 0 ? 2 : k > -0.22 ? 1 : 0;
}

/** The counter-offer of a rival who is only tempted: one more card. */
export function counter(s, mind, p, give, get) {
  for (let g = 0; g < 5; g++) {
    if (get[g] || s.hand[p][g] <= give[g]) continue;
    const more = give.slice(); more[g] += 1;
    if (keen(s, mind.seat, mind, p, get, more) > 0) return more;
  }
  return null;
}

/** Haggle for a cheaper price. Chance of success, before it is tried. */
export const haggleChance = (mind) => Math.max(0.1, Math.min(0.85,
  0.45 + 0.09 * mind.mood - 0.5 * RIVALS[mind.id].greed));

/** Does rival q (whose turn it is) want to trade? Looks for a swap that
 * completes a building. Returns {to: seat, give, get} from q's side, or null. */
export function wish(s, q, mind, minds, you, rnd = Math.random) {
  const who = RIVALS[mind.id];
  if (s.phase !== 'main' || mind.offered === s.turns || rnd() > 0.55 * who.trades) return null;
  const w = weightsOf(mind);
  const h = s.hand[q];
  const now = bestPlan(s, q, { w, depth: 2, beam: 3 }).value;
  let best = null;
  for (const kind of ['town', 'village', 'card', 'road']) {
    const cost = COST[kind];
    const miss = cost.map((k, r) => Math.max(0, k - h[r]));
    if (total(miss) !== 1) continue;
    const want = miss.findIndex(Boolean);
    const spare = h.map((k, r) => Math.max(0, k - cost[r]));
    for (let g = 0; g < 5; g++) {
      if (g === want || !spare[g]) continue;
      for (const k of [1, 2]) {
        if (spare[g] < k) continue;
        const give = one(g, k); const get = one(want);
        for (let p = 0; p < s.n; p++) {
          if (p === q || s.hand[p][want] < 1 || s.goal - openPoints(s, p) <= 1) continue;
          if (p !== you && keen(s, p, minds[p], q, get, give) <= 0) continue;
          const c = clone(s);
          for (let r = 0; r < 5; r++) { c.hand[q][r] += get[r] - give[r]; c.hand[p][r] += give[r] - get[r]; }
          const value = bestPlan(c, q, { w, depth: 2, beam: 3 }).value - now - 0.04 * k - (p === you ? 0.05 - 0.03 * mind.mood : 0);
          if (value > 0.12 && (!best || value > best.value)) best = { to: p, give, get, value, kind };
        }
      }
    }
  }
  return best;
}

/* -------------------------------------------------------------------- moods */
/** Something happened between you and a rival. */
export function feel(mind, change) {
  const who = RIVALS[mind.id];
  if (who.cool) return;
  mind.mood = Math.max(-3, Math.min(3, mind.mood + change * (change < 0 ? (who.grudge || 1) : 1)));
}
/** Feelings fade a little every round. */
export function cool(mind) {
  const who = RIVALS[mind.id];
  mind.mood *= 1 - 0.18 * who.forgive;
  if (Math.abs(mind.mood) < 0.08) mind.mood = 0;
}

/* ------------------------------------------------------------- what they say */
/* Short lines, picked at random. {r} is a resource. */
const SAY = {
  hilde: {
    hello: ['Welcome, dear! Tea?', 'Oh good, company!'],
    gain: ['Lovely!', 'That will do nicely.'],
    big: ['Goodness, my basket!', 'Three at once? Bless me!'],
    robbed: ['My poor {r}...', 'That was not very kind.'],
    robs: ['Sorry, dear. Rules are rules.', 'I feel terrible about this.'],
    deal: ['A pleasure!', 'For you? Always.'],
    no: ['I need that one, dear.', 'Not today, sweetheart.'],
    town: ['A proper town, with a bakery!'],
    seven: ['Oh dear, the magpie.'],
    block: ['I wanted to build there!', 'Oh. Well. Never mind.'],
    lead: ['I am winning? Me?'],
    win: ['Cake for everybody!'],
    lose: ['Well played, dear!'],
    haggle: ['Oh, all right then.'], stubborn: ['My price is fair, dear.'],
  },
  pip: {
    hello: ['I feel lucky today!', 'My tail says: an 11 is coming!'],
    gain: ['Knew it!', 'Lucky tail!'],
    big: ['JACKPOT!', 'I told you it was due!'],
    robbed: ['Hey! My {r}!', 'Thief! Thief!'],
    robs: ['Yoink!', 'Finders keepers!'],
    deal: ['Deal deal deal!', 'Ha! I win this one.'],
    no: ['Nope. Bad feeling.', 'My tail says no.'],
    town: ['Bigger! Better! Townier!'],
    seven: ['A 7! Those are never due!'],
    block: ['That was MY lucky corner!'],
    lead: ['First! I am first!'],
    win: ['LUCK IS A SKILL!'],
    lose: ['The dice owe me one.'],
    haggle: ['Fine, fine, take it!'], stubborn: ['No way, José!'],
  },
  brack: {
    hello: ['Fair winds and fair prices.', 'Name your price, sailor.'],
    gain: ['Cargo aboard.', 'Into the hold!'],
    big: ['Now that is a haul!'],
    robbed: ['Pirates! My {r}!', 'That goes on your bill.'],
    robs: ['Harbor tax.', 'Call it a toll.'],
    deal: ['Good business.', 'We have a deal.'],
    no: ['At that price? Ha!', 'My crew would laugh.'],
    town: ['A harbor town, as it should be.'],
    seven: ['Storm birds. Bad for trade.'],
    block: ['You took my mooring!'],
    lead: ['The wind is with me.'],
    win: ['Anchors down. I win.'],
    lose: ['You sailed well.'],
    haggle: ['You drive a hard bargain.'], stubborn: ['The price stands.'],
  },
  rocco: {
    hello: ['Hrmpf.', 'Stay out of my corner.'],
    gain: ['Mine.', 'Good.'],
    big: ['ALL mine!'],
    robbed: ['You will regret that.', 'I. Will. Remember.'],
    robs: ['Good bird.', 'Told you so.', 'That is for last time.'],
    deal: ['Hrmpf. Fine.', 'This changes nothing.'],
    no: ['No.', 'Ask the magpie.'],
    town: ['Big town. My town.'],
    seven: ['There is my bird!'],
    block: ['WRONG corner, friend.'],
    lead: ['Try to stop me.'],
    win: ['Told you.'],
    lose: ['Next time. Next. Time.'],
    haggle: ['Take it and go.'], stubborn: ['I said NO.'],
  },
  vera: {
    hello: ['Your chance is 33%. For now.', 'I have prepared a table.'],
    gain: ['As expected.', 'Within the margin.'],
    big: ['An outlier. Pleasant.'],
    robbed: ['You took a {r}. Noted.', 'Statistically, I recover.'],
    robs: ['It was the best tile.', 'Nothing personal. Just math.'],
    deal: ['This helps me more.', 'Acceptable.'],
    no: ['Negative value.', 'The numbers say no.'],
    town: ['Doubling is efficient.'],
    seven: ['One in six. Every time.'],
    block: ['I had a second plan.'],
    lead: ['As calculated.'],
    win: ['The probable happened.'],
    lose: ['Interesting. Show me again.'],
    haggle: ['A rounding error. Fine.'], stubborn: ['I do not round.'],
  },
  lumi: {
    hello: ['I practiced!', 'Watch what I learned!'],
    gain: ['Ooh, shiny!', 'I like this!'],
    big: ['So many!!'],
    robbed: ['Oh. That hurts. Learning...', 'My {r}! Noted.'],
    robs: ['You taught me that!', 'Is this good? It feels good.'],
    deal: ['Thank you, teacher!'],
    no: ['I learned to say no!'],
    town: ['I made a town! Look!'],
    seven: ['Is a 7 good or bad?'],
    block: ['I will remember that spot.'],
    lead: ['Am I winning? I am!'],
    win: ['You taught me well!'],
    lose: ['Again! Again!'],
    haggle: ['Okay!'], stubborn: ['Hmm, no!'],
  },
};
export function say(id, what, rnd = Math.random, r = null) {
  const lines = SAY[id]?.[what];
  if (!lines) return '';
  return lines[Math.floor(rnd() * lines.length)].replace('{r}', r == null ? 'things' : RES[r]);
}

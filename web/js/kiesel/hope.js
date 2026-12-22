/* Hoping. Before the dice land, everybody at the table has a number in mind:
 * "an 8, please!" These functions know which numbers those are, and how
 * likely one of them is. They draw nothing. */

import {
  COST, PEBBLES, TILE_NODES, covers, owner, payout, roadSpots, total, townSpots, villageSpots,
} from './engine.js';

const NUMBERS = [6, 8, 5, 9, 4, 10, 3, 11, 2, 12];       // the likely ones first
const sumOf = (c) => 2 + Math.floor(c / 6) + (c % 6);    // roll c of 36, as in the engine's bag

/** What seat p hopes for: {kind, nums, sure, ready}, or null.
 * sure: each of these numbers completes the cards for `kind` at once.
 * Otherwise they only bring something that is missing.
 * ready: all cards are there already, no number needed. */
export function hopes(s, p) {
  const hand = s.hand[p];
  const wild = s.pebbles ? Math.floor(s.peb[p] / PEBBLES) : 0;    // three pebbles are any card
  const spots = { town: townSpots(s, p).length, village: villageSpots(s, p).length };
  const look = (kind) => {
    const lack = COST[kind].map((k, r) => Math.max(0, k - hand[r]));
    if (total(lack) <= wild) return { kind, nums: [], sure: true, ready: true };
    const full = []; const part = [];
    for (const roll of NUMBERS) {
      const got = payout(s, p, roll);
      const still = total(lack.map((k, r) => Math.max(0, k - got[r])));
      if (still <= wild) full.push(roll); else if (still < total(lack)) part.push(roll);
    }
    return full.length ? { kind, nums: full, sure: true, ready: false } : part.length ? { kind, nums: part, sure: false, ready: false } : null;
  };
  const houses = ['town', 'village'].filter((k) => spots[k]).map(look).filter(Boolean);
  const best = (list) => list.sort((a, b) => ways(b.nums) - ways(a.nums))[0];
  return houses.find((x) => x.ready) || best(houses.filter((x) => x.sure))
    || [s.at < s.deck.length ? look('card') : null, !spots.village && roadSpots(s, p).length ? look('road') : null].find((x) => x?.sure && !x.ready)
    || best(houses) || null;
}

/** How many of the 36 rolls show one of these numbers. */
export const ways = (nums) => nums.reduce((k, n) => k + 6 - Math.abs(7 - n), 0);

/** The tiles that would pay seat p for one of these numbers. */
export const luckyTiles = (s, p, nums) => s.isle.num.map((_, t) => t).filter((t) => nums.includes(s.isle.num[t]) && t !== s.bird
  && TILE_NODES[t].some((n) => s.bld[n] && owner(s.bld[n]) === p));

/** The rolls that can still come: all 36, or what is left in the bag. */
export function rollsLeft(s) {
  const bag = s.dice === 'fair' && s.bag && s.bag.length > 6 ? new Set(s.bag) : null;
  return Array.from({ length: 36 }, (_, c) => ({ a: 1 + Math.floor(c / 6), b: 1 + (c % 6), sum: sumOf(c), left: !bag || bag.has(c) }));
}

/** The chance that at least one of the next k rolls shows one of `nums`. */
export function chanceWithin(s, nums, k) {
  const open = rollsLeft(s).filter((x) => x.left);
  let all = open.length; let hits = open.filter((x) => nums.includes(x.sum)).length;
  let miss = 1;
  for (let i = 0; i < k; i++) {
    miss *= (all - hits) / all;
    if (s.dice !== 'fair') continue;
    all -= 1;                                   // the bag keeps what has not come yet
    if (all <= 6) { all = 36; hits = ways(nums); }
  }
  return 1 - miss;
}

/** Enough for `kind`, counting three pebbles as any card? */
export function enough(s, p, kind) {
  if (covers(s.hand[p], COST[kind])) return true;
  const lack = total(COST[kind].map((k, r) => Math.max(0, k - s.hand[p][r])));
  return s.pebbles && lack <= Math.floor(s.peb[p] / PEBBLES);
}

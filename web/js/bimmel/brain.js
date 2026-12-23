/* How a computer plays Bimmel.
 *
 * The heart is net(): the cheapest set of lines that joins the two cities of
 * every ticket. Not each ticket on its own, but all together, because lines
 * can serve two tickets at once. It is exact (Dreyfus and Wagner's method for
 * Steiner trees, then the best way to split the tickets into groups).
 *
 * Around it are a few rules: build what the plan needs before somebody else
 * does, collect the colors it asks for, and once the tickets are done, look
 * for more. HABITS holds the numbers; scripts/bimmel_lab.mjs tuned Vera's. */

import { ANY, AT, CITIES, COUNT, LINE, LOCO, PAY, TICKET, other, pathTo, ways } from './map.js';
import { done, groups, legal, payments, sum } from './engine.js';
import { quick } from '../table/rng.js';

/** Cheapest lines that join every pair: {cost, lines} or null.
 * cost(line): 0 for your own, Infinity for somebody else's.
 * The work triples with every city, so beyond `exact` cities a quick search
 * takes over (quickNet). */
export function net(pairs, cost, exact = 9) {
  const ends = [...new Set(pairs.flat())]; const k = ends.length;
  if (!k) return { cost: 0, lines: [] };
  if (k > exact) return quickNet(pairs, cost);
  const all = 1 << k; const D = Array(all); const from = Array(all);
  const relax = (d, f) => {                       // Dijkstra from many starts at once
    const seen = new Uint8Array(CITIES);
    for (;;) {
      let c = -1;
      for (let i = 0; i < CITIES; i++) if (!seen[i] && d[i] < Infinity && (c < 0 || d[i] < d[c])) c = i;
      if (c < 0) return;
      seen[c] = 1;
      for (const l of AT[c]) { const o = other(l, c); const x = d[c] + W[l]; if (x < d[o] - 1e-9) { d[o] = x; f[o] = ~l; } }
    }
  };
  const W = Float64Array.from({ length: COUNT }, (_, l) => cost(l));
  for (let m = 1; m < all; m++) {
    const d = new Float64Array(CITIES).fill(Infinity); const f = new Int32Array(CITIES);   // f: ~line (moved) or a submask (merged)
    if (!(m & (m - 1))) d[ends[31 - Math.clz32(m)]] = 0;
    else for (let a = (m - 1) & m; a > (m ^ a); a = (a - 1) & m) {
      const x = D[a]; const y = D[m ^ a];
      for (let c = 0; c < CITIES; c++) if (x[c] + y[c] < d[c]) { d[c] = x[c] + y[c]; f[c] = a; }
    }
    relax(d, f); D[m] = d; from[m] = f;
  }
  // Split the tickets into groups that share one connected net each.
  const bit = (c) => 1 << ends.indexOf(c);
  const need = pairs.map(([a, b]) => bit(a) | bit(b)); const n = pairs.length;
  const treeOf = (g) => { let m = 0; for (let i = 0; i < n; i++) if (g >> i & 1) m |= need[i]; let c = 0; for (let i = 1; i < CITIES; i++) if (D[m][i] < D[m][c]) c = i; return { m, c, cost: D[m][c] }; };
  const trees = Array.from({ length: 1 << n }, (_, g) => (g ? treeOf(g) : null));
  const best = Array(1 << n).fill(Infinity); const part = Array(1 << n).fill(0); best[0] = 0;
  for (let g = 1; g < 1 << n; g++) {
    const low = g & -g;
    for (let a = g; a; a = (a - 1) & g) if (a & low && trees[a].cost + best[g ^ a] < best[g] - 1e-9) { best[g] = trees[a].cost + best[g ^ a]; part[g] = a; }
  }
  const total = best[(1 << n) - 1];
  if (!(total < Infinity)) return null;
  const lines = new Set();
  const trace = (m, c) => { const f = from[m][c]; if (f < 0) { lines.add(~f); trace(m, other(~f, c)); } else if (f) { trace(f, c); trace(m ^ f, c); } };
  for (let g = (1 << n) - 1; g; g ^= part[g]) { const t = trees[part[g]]; trace(t.m, t.c); }
  return { cost: total, lines: [...lines] };
}

/** A good net for many tickets: add them one after the other, each may use
 * what is there, drop what nobody needs, reroute every ticket once more.
 * Tries several orders. */
export function quickNet(pairs, cost, tries = 24) {
  const W = Float64Array.from({ length: COUNT }, (_, l) => cost(l)); const n = pairs.length;
  const linked = (set, [a, b]) => { const seen = new Uint8Array(CITIES); const todo = [a]; seen[a] = 1; while (todo.length) { const c = todo.pop(); if (c === b) return true; for (const l of AT[c]) if (set.has(l)) { const o = other(l, c); if (!seen[o]) { seen[o] = 1; todo.push(o); } } } return false; };
  const add = (set, [a, b]) => { const w = ways(a, (l) => (set.has(l) ? 0 : W[l])); if (!(w.far[b] < Infinity)) return false; for (const l of pathTo(w.via, a, b)) set.add(l); return true; };
  const prune = (set) => { for (const l of [...set].sort((x, y) => W[y] - W[x])) { set.delete(l); if (!pairs.every((p) => linked(set, p))) set.add(l); } };
  const price = (set) => { let v = 0; for (const l of set) v += W[l]; return v; };
  const rnd = quick(77); const order = pairs.map((_, i) => i); let best = null; let top = Infinity;
  for (let t = 0; t < tries; t++) {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    let set = new Set(); for (const i of order) if (!add(set, pairs[i])) return null;
    prune(set); let v = price(set);
    for (let again = true; again;) {
      again = false;
      for (const l of [...set]) {                 // without this line, is there something cheaper?
        const s2 = new Set(set); s2.delete(l); const w = W[l]; W[l] = Infinity; let ok = true;
        for (const p of pairs) if (!linked(s2, p) && !add(s2, p)) { ok = false; break; }
        W[l] = w; if (!ok) continue;
        prune(s2); const v2 = price(s2); if (v2 < v - 1e-9) { set = s2; v = v2; again = true; break; }
      }
    }
    if (v < top - 1e-9) { top = v; best = set; }
  }
  return { cost: top, lines: [...best] };
}

/* ------------------------------------------------------------------ characters */
/* wagon, turn, pay: what a line costs in the plan: wagon * length + turn - pay * points.
 * joint: plan all tickets together. more: take new tickets while this many
 * wagons are left. loco: when an open locomotive is worth a whole turn.
 * fear: how much a line that could be lost counts. block: likes your lines. */
export const HABITS = {
  hilde: { wagon: 1, turn: 0, pay: 0, joint: false, more: 99, fear: 0, slip: 0.25, keep: 2 },
  pip: { wagon: 1, turn: 0, pay: 0, joint: false, more: 9, fear: 0, slip: 0.08, keep: 3, loco: true },
  brack: { wagon: 1, turn: 1, pay: 0.7, joint: true, more: 99, fear: 0.3, slip: 0.03, keep: 2 },
  rocco: { wagon: 1, turn: 1, pay: 0.2, joint: true, more: 14, fear: 0.6, slip: 0.03, keep: 2, block: 1 },
  vera: { wagon: 1, turn: 1.5, pay: 0.7, joint: true, more: 99, fear: 0.6, slip: 0, keep: 2, free: 14, long: 1.5 },
};

const price = (h, l) => Math.max(0.15, h.wagon * LINE[l].len + h.turn - h.pay * PAY[LINE[l].len]);
export const lineCost = (s, p, h = HABITS.vera) => (l) => (s.own[l] === p ? 0 : s.own[l] >= 0 ? Infinity : price(h, l));

/** The lines p still needs for these tickets: {lines, cost, lost: [ticket ids]}. */
export function plan(s, p, ids = null, h = HABITS.vera) {
  const ok = done(s, p); const cost = lineCost(s, p, h); const g = groups(s, p);
  let open = (ids || s.tickets[p]).filter((i) => !ok.includes(i)); const lost = [];
  // A ticket whose cities can no longer be joined is lost.
  open = open.filter((i) => { const t = TICKET[i]; if (g[t.a] === g[t.b]) return false; if (ways(t.a, cost).far[t.b] < Infinity) return true; lost.push(i); return false; });
  const wagons = (lines) => sum(lines.map((l) => LINE[l].len));
  for (;;) {
    let r = { cost: 0, lines: [] };
    if (h.joint) r = net(open.map((i) => [TICKET[i].a, TICKET[i].b]), cost);
    else { const set = new Set(); for (const i of open) for (const l of pathTo(ways(TICKET[i].a, cost).via, TICKET[i].a, TICKET[i].b)) set.add(l); r.lines = [...set]; }
    const lines = r.lines.filter((l) => s.own[l] < 0);
    if (wagons(lines) <= s.wagons[p] || !open.length) return { lines, cost: r.cost, lost };
    open = open.slice().sort((a, b) => TICKET[b].pts - TICKET[a].pts); lost.push(open.pop());   // too much: give up the cheapest
  }
}

/** Cards that are missing for line l, with locomotives filling in. */
export const missing = (hand, l) => {
  const { len, color } = LINE[l]; const have = color === ANY ? Math.max(...hand.slice(0, 6)) : hand[color];
  return Math.max(0, len - have - hand[LOCO]);
};

/** The next action of p, who plays by the habits h. */
export function decide(s, p, h = HABITS.vera, rnd = Math.random) {
  const hand = s.hand[p];
  if (s.phase === 'keep') return { t: 'keep', list: chooseTickets(s, p, h, rnd) };
  const drawing = s.phase === 'draw';
  if (rnd() < h.slip) { const l = legal(s).filter((a) => a.t === 'take'); if (l.length) return l[Math.floor(rnd() * l.length)]; }
  const want = plan(s, p, null, h);
  let goal = want.lines;
  const racing = s.last >= 0;
  if (!drawing) {
    if (!goal.length && !racing && s.tix.length && s.wagons[p] >= h.more && s.tickets[p].length < 7) return { t: 'tickets' };
    const now = goal.filter((l) => s.wagons[p] >= LINE[l].len && payments(hand, l).length);
    if (h.block && !racing) { const b = nuisance(s, p, h); if (b >= 0 && !now.length) return build(s, p, b); }
    // hold: collect in secret and build in one go, unless the hand gets big or time runs out
    if (now.length) {
      const wait = h.hold && !racing && sum(hand) < 14 && goal.some((l) => missing(hand, l) > h.hold) && Math.min(...s.wagons) > 8 && s.turns < 4 * s.n;
      if (!wait) return build(s, p, urgent(s, p, now, goal, h));
    }
  }
  if (!goal.length || racing) {
    // Tickets are done (or time is short): lines for their own points.
    const free = []; for (let l = 0; l < COUNT; l++) if (s.own[l] < 0 && LINE[l].len <= s.wagons[p]) free.push(l);
    const now = free.filter((l) => payments(hand, l).length).sort((a, b) => LINE[b].len - LINE[a].len || (LINE[b].color >= 0) - (LINE[a].color >= 0));
    const top = now[0];
    if (!drawing && top != null && (racing || LINE[top].len >= 4 || sum(hand) >= (h.free || 12) || LINE[top].len >= Math.max(...free.map((l) => LINE[l].len)))) return build(s, p, top);
    goal = free.sort((a, b) => missing(hand, a) - (h.long ?? 0.9) * LINE[a].len - (missing(hand, b) - (h.long ?? 0.9) * LINE[b].len)).slice(0, 2);
  }
  return draw(s, p, goal, h);
}

function build(s, p, l) { const [x] = payments(s.hand[p], l); return { t: 'build', l, ...x }; }

/* The line whose loss would hurt the plan most. */
function urgent(s, p, now, goal, h) {
  let best = now[0]; let top = -Infinity;
  for (const l of now) {
    const own = s.own[l]; s.own[l] = 99;
    const ids = s.tickets[p]; let hurt = 0;
    if (h.fear) { const other = plan(s, p, ids, h); hurt = Math.min(12, sum(other.lines.map((x) => LINE[x].len)) - sum(goal.map((x) => LINE[x].len)) + 6 * other.lost.length); }
    s.own[l] = own;
    const v = h.fear * hurt + 0.5 * PAY[LINE[l].len] - 0.8 * payments(s.hand[p], l)[0].k;
    if (v > top) { top = v; best = l; }
  }
  return best;
}

/* Rocco: a short line that a neighbor seems to need, next to their network. */
function nuisance(s, p, h) {
  let best = -1; let top = 1.2;
  for (let l = 0; l < COUNT; l++) {
    if (s.own[l] >= 0 || LINE[l].len > 3 || LINE[l].len > s.wagons[p] || !payments(s.hand[p], l).length) continue;
    const { a, b } = LINE[l]; let v = 0;
    for (const c of [a, b]) {
      const theirs = AT[c].some((x) => s.own[x] >= 0 && s.own[x] !== p); const ways2 = AT[c].filter((x) => s.own[x] < 0).length;
      if (theirs) v += ways2 <= 2 ? 1.4 : ways2 <= 3 ? 0.7 : 0.2;
    }
    v = h.block * v - 0.25 * LINE[l].len;
    if (v > top) { top = v; best = l; }
  }
  return best;
}

/* Which card helps the plan most? */
function draw(s, p, goal, h) {
  const hand = s.hand[p]; const second = s.phase === 'draw';
  const value = Array(7).fill(0);
  const lines = goal.slice().sort((a, b) => missing(hand, a) - missing(hand, b));
  lines.forEach((l, i) => {
    const { len, color } = LINE[l]; const weight = 1 / (1 + 0.6 * i);
    if (color !== ANY) { const m = len - hand[color]; if (m > 0) value[color] += weight * (1 + 1 / m); } else {
      let c = 0; for (let x = 1; x < 6; x++) if (hand[x] > hand[c]) c = x;
      if (hand[c] < len) value[c] += weight * 0.8;
    }
  });
  let best = -1; let top = 0.45;                 // a card from the pile: luck, but a locomotive may come
  s.open.forEach((c, i) => {
    if (c === LOCO) {
      if (second) return;
      const helps = lines.some((l) => missing(hand, l) === 1);
      const v = h.loco || helps ? 2.4 : 0.4;
      if (v > top) { top = v; best = i; }
    } else if (value[c] > top) { top = value[c]; best = i; }
  });
  if (best < 0 && !(s.deck.length + s.used.length)) best = s.open.findIndex((c) => !second || c !== LOCO);
  if (best < 0 && !(s.deck.length + s.used.length)) return { t: 'pass' };
  return { t: 'take', i: best };
}

/* Tickets that go well together: points per wagon that they still need. */
export function chooseTickets(s, p, h = HABITS.vera, rnd = Math.random) {
  const cost = lineCost(s, p, h); const old = s.tickets[p].filter((i) => !done(s, p).includes(i));
  let best = null; let top = -Infinity;
  const n = s.offer.length;
  for (let b = 1; b < 1 << n; b++) {
    const list = s.offer.filter((_, i) => b >> i & 1);
    if (list.length < s.min) continue;
    let v;
    if (h.joint) {
      const r = net([...old, ...list].map((i) => [TICKET[i].a, TICKET[i].b]), cost);
      const wagons = r ? sum(r.lines.filter((l) => s.own[l] < 0).map((l) => LINE[l].len)) : 99;
      const over = Math.max(0, wagons - (s.wagons[p] - 2));
      v = sum(list.map((i) => TICKET[i].pts)) + sum((r?.lines || []).filter((l) => s.own[l] < 0).map((l) => 0.6 * PAY[LINE[l].len])) - 1.05 * wagons - 3 * over;
      if (!old.length && s.min === 2 && list.length > h.keep) v -= 2.5;
    } else v = -Math.abs(list.length - h.keep) * 10 + rnd() - (h.keep < 3 ? 0.3 * sum(list.map((i) => TICKET[i].pts)) : 0);
    if (v > top) { top = v; best = list; }
  }
  return best;
}

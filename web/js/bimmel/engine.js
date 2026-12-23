/* The rules of Bimmel, a railway game. Collect cards of one color, turn them
 * into a line on the map, and join the two cities on your secret tickets.
 *
 * One thing per turn:
 *   {t: 'take', i}          a card: 0 to 4 from the open ones, -1 from the pile. Then a second one.
 *                           An open locomotive counts as two.
 *   {t: 'build', l, c, k}   line l with cards of color c, k of them locomotives
 *   {t: 'tickets'}          look at three more tickets, then {t: 'keep', list}
 *   {t: 'pass'}             only if nothing else is possible */

import { shuffle } from '../table/rng.js';
import { ANY, AT, CITIES, COUNT, LINE, LOCO, PAY, TICKET, other } from './map.js';

export const WAGONS = 24;
export const OPEN = 5;
export const LONGEST = 8;                   // points for the longest line without a gap
export const EACH = 11;                     // cards of every color
export const LOCOS = 11;
export const sum = (a) => a.reduce((x, y) => x + y, 0);

export function newGame({ players = 3, seed = 1, first = 0 } = {}) {
  const s = {
    v: 1, n: players, rng: seed | 0, turn: first % players, phase: 'keep', own: Array(COUNT).fill(-1),
    hand: Array.from({ length: players }, () => Array(7).fill(0)), wagons: Array(players).fill(WAGONS), lines: Array(players).fill(0),
    tickets: Array.from({ length: players }, () => []), offer: null, min: 2, tix: null,
    deck: [], open: [], used: [], last: -1, turns: 0, winner: -1, still: 0,
  };
  s.deck = shuffle(s, [...Array(6 * EACH).keys()].map((i) => i % 6).concat(Array(LOCOS).fill(LOCO)));
  s.tix = shuffle(s, TICKET.map((_, i) => i));
  for (let p = 0; p < players; p++) for (let i = 0; i < 4; i++) s.hand[p][s.deck.pop()] += 1;
  refill(s, null);
  s.offer = s.tix.splice(-3);
  return s;
}
export const clone = (s) => ({
  ...s, own: s.own.slice(), hand: s.hand.map((x) => x.slice()), wagons: s.wagons.slice(), lines: s.lines.slice(), tickets: s.tickets.map((x) => x.slice()),
  offer: s.offer && s.offer.slice(), tix: s.tix.slice(), deck: s.deck.slice(), open: s.open.slice(), used: s.used.slice(),
});

function pop(s) {
  if (!s.deck.length) { s.deck = shuffle(s, s.used); s.used = []; }
  return s.deck.length ? s.deck.pop() : -1;
}
/* Five open cards. With three locomotives among them, all are swept away. */
function refill(s, ev) {
  for (let go = 0; go < 4; go++) {
    while (s.open.length < OPEN) { const c = pop(s); if (c < 0) return; s.open.push(c); }
    if (s.open.filter((c) => c === LOCO).length < 3) return;
    if (s.deck.length + s.used.length < 6) return;
    ev?.push({ e: 'sweep' });
    s.used.push(...s.open); s.open = [];
  }
}

/* -------------------------------------------------------------- what is legal */
/** The ways to pay for line l from a hand: [{c, k}], fewest locomotives first. */
export function payments(hand, l) {
  const { len, color } = LINE[l]; const out = [];
  for (const c of color === ANY ? [0, 1, 2, 3, 4, 5] : [color]) {
    const k = Math.max(0, len - hand[c]);
    if (k <= hand[LOCO] && k < len) out.push({ c, k });
  }
  if (!out.length && hand[LOCO] >= len) out.push({ c: color === ANY ? 0 : color, k: len });
  return out.sort((a, b) => a.k - b.k);
}
export const canBuild = (s, p, l) => s.own[l] < 0 && s.wagons[p] >= LINE[l].len && payments(s.hand[p], l).length > 0;

export function legal(s) {
  if (s.phase === 'over') return [];
  const p = s.turn; const out = [];
  if (s.phase === 'keep') {
    const n = s.offer.length;
    for (let b = 1; b < 1 << n; b++) { const list = s.offer.filter((_, i) => b >> i & 1); if (list.length >= s.min) out.push({ t: 'keep', list }); }
    return out;
  }
  const second = s.phase === 'draw';
  s.open.forEach((c, i) => { if (!second || c !== LOCO) out.push({ t: 'take', i }); });
  if (s.deck.length + s.used.length) out.push({ t: 'take', i: -1 });
  if (second) return out.length ? out : [{ t: 'pass' }];
  for (let l = 0; l < COUNT; l++) if (canBuild(s, p, l)) for (const x of payments(s.hand[p], l)) out.push({ t: 'build', l, ...x });
  if (s.tix.length) out.push({ t: 'tickets' });
  return out.length ? out : [{ t: 'pass' }];
}

/* ----------------------------------------------------------------- playing it */
export function apply(s, a, ev = null) {
  if (s.phase === 'over') throw new Error('the game is over');
  const p = s.turn;
  if (a.t === 'keep') {
    if (s.phase !== 'keep' || a.list.length < s.min || !a.list.every((i) => s.offer.includes(i))) throw new Error('cannot keep these');
    const before = done(s, p);
    s.tickets[p].push(...a.list);
    s.tix.unshift(...s.offer.filter((i) => !a.list.includes(i)));
    s.offer = null;
    ev?.push({ e: 'keep', p, list: a.list });
    joined(s, p, before, ev);
    if (s.tickets.some((t) => !t.length)) {                  // the start: everybody picks
      s.turn = (p + 1) % s.n; s.offer = s.tix.splice(-3); s.min = 2;
      return s;
    }
    s.phase = 'main';
    if (!s.turns) { s.turn = (p + 1) % s.n; s.turns = 1; ev?.push({ e: 'start' }, { e: 'turn', p: s.turn }); return s; }
    return next(s, ev);
  }
  if (a.t === 'take') {
    if (s.phase !== 'main' && s.phase !== 'draw') throw new Error('not now');
    const second = s.phase === 'draw'; let c;
    if (a.i < 0) { c = pop(s); if (c < 0) throw new Error('the pile is empty'); } else {
      c = s.open[a.i];
      if (c == null || (second && c === LOCO)) throw new Error('cannot take this card');
      s.open.splice(a.i, 1);
    }
    s.hand[p][c] += 1; s.still = 0;
    ev?.push({ e: 'take', p, c, i: a.i });
    if (a.i >= 0) refill(s, ev);
    if (second || (a.i >= 0 && c === LOCO) || !(s.open.some((x) => x !== LOCO) || s.deck.length + s.used.length)) return next(s, ev);
    s.phase = 'draw';
    return s;
  }
  if (s.phase !== 'main' && a.t !== 'pass') throw new Error('take your second card first');
  if (a.t === 'build') {
    const { len, color } = LINE[a.l]; const h = s.hand[p];
    if (s.own[a.l] >= 0 || s.wagons[p] < len || (color !== ANY && a.k < len && a.c !== color) || h[LOCO] < a.k || h[a.c] < len - a.k) throw new Error('cannot build this line');
    const before = done(s, p);
    h[a.c] -= len - a.k; h[LOCO] -= a.k;
    for (let i = 0; i < len; i++) s.used.push(i < a.k ? LOCO : a.c);
    s.own[a.l] = p; s.wagons[p] -= len; s.lines[p] += PAY[len]; s.still = 0;
    ev?.push({ e: 'build', p, l: a.l, c: a.c, k: a.k, pts: PAY[len] });
    refill(s, ev);
    joined(s, p, before, ev);
    return next(s, ev);
  }
  if (a.t === 'tickets') {
    if (!s.tix.length) throw new Error('no tickets left');
    s.offer = s.tix.splice(-3); s.min = 1; s.phase = 'keep';
    ev?.push({ e: 'look', p });
    return s;
  }
  s.still += 1; ev?.push({ e: 'pass', p });
  return next(s, ev);
}

function next(s, ev) {
  const p = s.turn;
  s.phase = 'main'; s.turns += 1;
  if (s.last >= 0) s.last -= 1;
  else if (s.wagons[p] <= 2) { s.last = s.n; ev?.push({ e: 'last', p }); }
  if (s.last === 0 || s.still >= s.n) { finish(s, ev); return s; }
  s.turn = (p + 1) % s.n;
  ev?.push({ e: 'turn', p: s.turn });
  return s;
}

/* ------------------------------------------------------------------- counting */
/** Which cities hang together in p's network: a group number per city. */
export function groups(s, p) {
  const g = Array(CITIES).fill(-1); let k = 0;
  for (let c = 0; c < CITIES; c++) {
    if (g[c] >= 0) continue;
    const todo = [c]; g[c] = k;
    while (todo.length) { const x = todo.pop(); for (const l of AT[x]) if (s.own[l] === p) { const o = other(l, x); if (g[o] < 0) { g[o] = k; todo.push(o); } } }
    k += 1;
  }
  return g;
}
/** Tickets of p that are complete, as ids. */
export function done(s, p) { const g = groups(s, p); return s.tickets[p].filter((i) => g[TICKET[i].a] === g[TICKET[i].b]); }
function joined(s, p, before, ev) { if (ev) for (const i of done(s, p)) if (!before.includes(i)) ev.push({ e: 'ticket', p, i }); }

/** The longest line without a gap, as a list of line ids (each used once). */
export function longest(s, p) {
  let best = []; let size = 0; const used = new Set();
  const go = (c, list, len) => {
    if (len > size) { size = len; best = list.slice(); }
    for (const l of AT[c]) if (s.own[l] === p && !used.has(l)) { used.add(l); list.push(l); go(other(l, c), list, len + LINE[l].len); list.pop(); used.delete(l); }
  };
  for (let c = 0; c < CITIES; c++) go(c, [], 0);
  return { len: size, list: best };
}

/** The bill: {lines, plus, minus, bonus, total, long} for every player. */
export function bill(s) {
  const long = s.hand.map((_, p) => longest(s, p).len); const top = Math.max(...long);
  return s.hand.map((_, p) => {
    const ok = done(s, p); const plus = sum(ok.map((i) => TICKET[i].pts)); const minus = sum(s.tickets[p].filter((i) => !ok.includes(i)).map((i) => TICKET[i].pts));
    const bonus = top && long[p] === top ? LONGEST : 0;
    return { lines: s.lines[p], plus, minus, bonus, long: long[p], done: ok.length, total: s.lines[p] + plus - minus + bonus };
  });
}
function finish(s, ev) {
  s.phase = 'over';
  const b = bill(s); const top = Math.max(...b.map((x) => x.total));
  const first = b.map((x, p) => p).filter((p) => b[p].total === top).sort((x, y) => b[y].done - b[x].done || b[y].long - b[x].long);
  s.winner = first.length > 1 && b[first[0]].done === b[first[1]].done && b[first[0]].long === b[first[1]].long ? -1 : first[0];
  ev?.push({ e: 'over', winner: s.winner });
}

/* Replays catanatron games (JSON on stdin, one game per line) on the
 * JavaScript engine and compares every position. Run by tests/test_kiesel.py. */
import { createInterface } from 'node:readline';
import * as K from '../web/js/kiesel/engine.js';

const CARD = { KNIGHT: 0, YEAR_OF_PLENTY: 1, MONOPOLY: 2, ROAD_BUILDING: 3, VICTORY_POINT: 4 };
const RES = ['WOOD', 'BRICK', 'SHEEP', 'WHEAT', 'ORE'];
const COLORS = ['RED', 'BLUE', 'ORANGE', 'WHITE'];

function code(a, s) {
  switch (a.t) {
    case 'roll': return 'ROLL';
    case 'end': return 'END_TURN';
    case 'card': return 'BUY_DEV';
    case 'village': return `SETTLEMENT:${a.n}`;
    case 'town': return `CITY:${a.n}`;
    case 'road': return `ROAD:${K.EDGE_NODES[a.e].join('-')}`;
    case 'bird': return `ROBBER:${a.h}:${a.v < 0 ? '-' : COLORS[a.v]}`;
    case 'scare': return 'KNIGHT';
    case 'trail': return 'ROAD_BUILDING';
    case 'market': return `MONOPOLY:${RES[a.r]}`;
    case 'gift': return `YOP:${RES[a.a]}${a.b >= 0 ? `+${RES[a.b]}` : ''}`;
    case 'bank': return `BANK:${RES[a.g]}*${s.rate[s.turn][a.g]}>${RES[a.r]}`;
    default: return a.t;
  }
}

function parse(c) {
  const [k, ...rest] = c.split(':');
  switch (k) {
    case 'ROLL': return { t: 'roll' };
    case 'END_TURN': return { t: 'end' };
    case 'BUY_DEV': return { t: 'card' };
    case 'SETTLEMENT': return { t: 'village', n: +rest[0] };
    case 'CITY': return { t: 'town', n: +rest[0] };
    case 'ROAD': return { t: 'road', e: K.edgeOf(...rest[0].split('-').map(Number)) };
    case 'ROBBER': return { t: 'bird', h: +rest[0], v: rest[1] === '-' ? -1 : COLORS.indexOf(rest[1]) };
    case 'KNIGHT': return { t: 'scare' };
    case 'ROAD_BUILDING': return { t: 'trail' };
    case 'MONOPOLY': return { t: 'market', r: RES.indexOf(rest[0]) };
    case 'YOP': { const [a, b] = rest[0].split('+').map((r) => RES.indexOf(r)); return { t: 'gift', a, b: b ?? -1 }; }
    case 'BANK': { const [g, r] = rest[0].split('>'); return { t: 'bank', g: RES.indexOf(g.split('*')[0]), r: RES.indexOf(r) }; }
    default: return null;
  }
}

const stats = { games: 0, positions: 0, moves: 0, legal: 0, finished: 0, roads: 0 };
const fail = (g, i, what, a, b) => {
  console.log(JSON.stringify({ ok: false, game: g, step: i, what, engine: a, referee: b, stats }));
  process.exit(1);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const g = JSON.parse(line);
  const s = K.newGame({ players: g.players, goal: g.goal, pebbles: false, seed: 1, island: g.island });
  s.strict = true;                               // catanatron's rule for an empty bank
  let held = null;                               // a decision that waits for its dice or card
  let drop = null;
  stats.games += 1;
  for (let i = 0; i < g.steps.length; i++) {
    const st = g.steps[i];
    if (s.phase === 'over') break;               // the road award may differ, see test_kiesel.py
    if (st.state && !drop) {
      stats.positions += 1;
      if (s.phase === 'drop') { if (!same(s.owe, st.state.owe)) fail(stats.games, i, 'owe', s.owe, st.state.owe); }
      else {
        if (s.turn !== st.p) fail(stats.games, i, 'turn', s.turn, st.p);
        const mine = K.legal(s).map((a) => code(a, s)).filter((c) => !/^YOP:[A-Z]+$/.test(c)).sort();
        const ref = st.legal.filter((c) => !/^YOP:[A-Z]+$/.test(c)).sort();
        if (!same(mine, ref)) {
          fail(stats.games, i, 'legal moves', mine.filter((c) => !ref.includes(c)), ref.filter((c) => !mine.includes(c)));
        }
        stats.legal += ref.length;
      }
      if (!same(s.hand, st.state.hand)) fail(stats.games, i, 'hands', s.hand, st.state.hand);
      if (!same(s.bank, st.state.bank)) fail(stats.games, i, 'bank', s.bank, st.state.bank);
      if (!same(s.len, st.state.len)) fail(stats.games, i, 'road length', s.len, st.state.len);
      const base = s.hand.map((_, p) => K.points(s, p) - (s.roadTop === p ? 2 : 0));
      if (!same(base, st.state.points)) fail(stats.games, i, 'points', base, st.state.points);
      stats.roads += Math.max(...s.len) >= 5 ? 1 : 0;
    }
    if (st.p === -1) {                           // dice, a drawn card, a stolen card
      if (!held) fail(stats.games, i, 'chance without a decision', null, st.a);
      if (held.t === 'roll') held.d = st.a > 6 ? [6, st.a - 6] : [1, st.a - 1];
      else if (held.t === 'card') held.c = CARD[st.a];
      else held.r = RES.indexOf(st.a);
      K.apply(s, held); held = null; stats.moves += 1;
      continue;
    }
    if (st.a.startsWith('DISCARD:')) {           // one by one there, all at once here
      if (!drop) drop = { t: 'drop', p: st.p, c: [0, 0, 0, 0, 0] };
      drop.c[RES.indexOf(st.a.slice(8))] += 1;
      if (K.total(drop.c) === s.owe[drop.p]) { K.apply(s, drop); drop = null; stats.moves += 1; }
      continue;
    }
    const a = parse(st.a);
    if (a.t === 'roll' || a.t === 'card' || (a.t === 'bird' && a.v >= 0)) { held = a; continue; }
    K.apply(s, a, []); stats.moves += 1;
  }
  if (s.phase === 'over') stats.finished += 1;
}
console.log(JSON.stringify({ ok: true, stats }));

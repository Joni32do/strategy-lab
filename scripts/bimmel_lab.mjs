/* Experiments with Bimmel, run by hand with Node.
 *
 *   node scripts/bimmel_lab.mjs tune 45              search for strong habits (web/js/bimmel/brain.js)
 *   node scripts/bimmel_lab.mjs table 1800           every character against two of the others
 *   node scripts/bimmel_lab.mjs test vera '{"pay":0.7}' 3000   vera with a change against vera
 *
 *   node scripts/bimmel_lab.mjs duel vera hilde 2400        two players; also '{"more":14}' for vera with a change
 *
 * tune changes one or two numbers at a time and keeps a change that wins more
 * three-player games against the field, on the same shuffles for both. */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { apply, bill, newGame } from '../web/js/bimmel/engine.js';
import { HABITS, decide } from '../web/js/bimmel/brain.js';
import { duel } from '../web/js/bimmel/lab.js';
import { quick } from '../web/js/table/rng.js';

const CREW = +(process.env.CREW || 12);

/** One game. habits: one per seat. */
function play(habits, seed) {
  const s = newGame({ players: habits.length, seed, first: seed % habits.length }); const rnd = quick(seed + 5); let k = 0;
  while (s.phase !== 'over' && k++ < 2000) apply(s, decide(s, s.turn, habits[s.turn], rnd));
  return s;
}
/** `me` against two from the field, every seat in turn. */
function score(me, field, games, seed) {
  const out = { games, w: 0, pts: 0, lines: 0, plus: 0, minus: 0, bonus: 0, tickets: 0, turns: 0 };
  for (let g = 0; g < games; g++) {
    const seat = g % 3; const a = field[g % field.length]; const b = field[(g * 7 + 1 + Math.floor(g / field.length)) % field.length];
    const s = play([0, 1, 2].map((p) => (p === seat ? me : p === (seat + 1) % 3 ? a : b)), seed + Math.floor(g / 3));
    const x = bill(s)[seat]; out.w += s.winner === seat ? 1 : s.winner < 0 ? 1 / 3 : 0;
    out.pts += x.total; out.lines += x.lines; out.plus += x.plus; out.minus += x.minus; out.bonus += x.bonus; out.tickets += s.tickets[seat].length; out.turns += s.turns / 3;
  }
  return out;
}

const STEP = { turn: [0, 0.5, 1, 1.5, 2, 3], pay: [0, 0.2, 0.35, 0.5, 0.7, 0.85, 1], fear: [0, 0.15, 0.3, 0.6, 1], more: [8, 10, 12, 14, 17, 20, 99], keep: [2, 3], hold: [0, 0.5, 1, 2], free: [0, 8, 10, 12, 14], long: [0, 0.5, 1, 1.5, 2], loco: [false, true] };
function mutate(h, rnd) {
  const n = { ...h }; const keys = Object.keys(STEP);
  for (let k = rnd() < 0.5 ? 2 : 1; k; k--) { const key = keys[Math.floor(rnd() * keys.length)]; n[key] = STEP[key][Math.floor(rnd() * STEP[key].length)]; }
  return n;
}
function tune({ seed, seconds, from }) {
  const rnd = quick(seed); let best = from; const others = Object.values(HABITS).filter((h) => h.joint); let rounds = 0; const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const next = mutate(best, rnd); const field = [...others, best]; const s0 = Math.floor(rnd() * 1e9); rounds += 1;
    const v = (h, g, s) => { const r = score(h, field, g, s); return r.w / g + 0.004 * r.pts / g; };
    if (v(next, 36, s0) <= v(best, 36, s0)) continue;
    if (v(next, 150, s0 + 5e5) > v(best, 150, s0 + 5e5) + 0.02) best = next;
  }
  return { best, rounds };
}

function duels(d) { let w = 0; for (let g = 0; g < d.games; g++) { const r = duel(d, d.seed + (g >> 1), g % 2); w += r === 0 ? 1 : r < 0 ? 0.5 : 0; } return { w, games: d.games }; }

const crew = (part, n = CREW) => Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: part(i) }); w.on('message', ok); w.on('error', no); })));
const add = (list) => list.reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
const measure = async (me, field, games) => add(await crew((i) => ({ what: 'score', me, field, games: 3 * Math.ceil(games / CREW / 3), seed: 6e8 + i * 1e5 })));
const show = (r) => { const v = r.w / r.games; const m = (k) => (r[k] / r.games).toFixed(1); return `${(100 * v).toFixed(1)}% ±${(196 * Math.sqrt(v * (1 - v) / r.games)).toFixed(1)}  ${m('pts')} points = lines ${m('lines')} + tickets ${m('plus')} - ${m('minus')} + longest ${m('bonus')}; ${m('tickets')} tickets, ${m('turns')} turns`; };

if (!isMainThread) {
  const d = workerData; parentPort.postMessage(d.what === 'duel' ? duels(d) : d.what === 'score' ? score(d.me, d.field, d.games, d.seed) : tune(d));
} else {
  const [what, ...rest] = process.argv.slice(2);
  if (what === 'table') for (const id of Object.keys(HABITS)) console.log(id.padEnd(6), show(await measure(HABITS[id], Object.keys(HABITS).filter((x) => x !== id).map((x) => HABITS[x]), +(rest[0] || 1800))));
  else if (what === 'duel') {
    const half = (x) => (x.startsWith('{') ? { ...HABITS.vera, ...JSON.parse(x) } : x);
    const parts = await crew((i) => ({ what: 'duel', a: half(rest[0]), b: half(rest[1]), games: 2 * Math.ceil(+(rest[2] || 2400) / CREW / 2), seed: 7e8 + i * 1e5 }));
    const { w, games } = add(parts); const v = w / games; console.log(rest[0], 'beats', rest[1], `in ${(100 * v).toFixed(1)}% ±${(196 * Math.sqrt(v * (1 - v) / games)).toFixed(1)} of ${games} two-player games`);
  } else if (what === 'test') { const h = { ...HABITS[rest[0]], ...JSON.parse(rest[1]) }; console.log(rest[1], show(await measure(h, [HABITS[rest[0]]], +(rest[2] || 3000)))); } else if (what === 'tune') {
    const starts = [HABITS.vera, { ...HABITS.vera, turn: 2, pay: 0.85 }, { ...HABITS.vera, more: 14, pay: 0.5 }];
    const found = await crew((i) => ({ what: 'tune', seed: 50 + i, seconds: +(rest[0] || 45), from: starts[i % 3] }));
    const field = found.map((f) => f.best); const list = [];
    // All finalists at once, each on one core, on the same shuffles.
    const done = await crew((i) => ({ what: 'score', me: found[i].best, field: [...field, HABITS.brack], games: 600, seed: 6e8 }));
    found.forEach((f, i) => list.push({ ...f, r: done[i] }));
    list.sort((a, b) => b.r.w / b.r.games - a.r.w / a.r.games);
    for (const f of list) console.log(show(f.r), '|', f.rounds, 'tries', JSON.stringify(f.best));
  }
}

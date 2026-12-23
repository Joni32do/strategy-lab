/* Experiments with Stapel, run by hand with Node.
 *
 *   node scripts/stapel_lab.mjs search 40 [castles]    find a strong shopping plan for the first set
 *   node scripts/stapel_lab.mjs duel <planA> <planB> 6000 [castles]
 *   node scripts/stapel_lab.mjs table 4000             every named plan against every other
 *   node scripts/stapel_lab.mjs ball 240               the crystal ball against the best plan
 *
 * The search starts from simple plans and changes one thing at a time: a
 * limit, a place in the list, the moment to turn green. A change stays if it
 * wins more games against the field, with the same shuffles for both. */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { apply, newGame, points } from '../web/js/stapel/engine.js';
import { PLANS, advise, playOut, step } from '../web/js/stapel/brain.js';
import { FIRST_SET } from '../web/js/stapel/cards.js';
import { quick } from '../web/js/table/rng.js';

const CREW = 12;

/** Share of games plan A wins against B; seats and shuffles are mirrored. */
function share(A, B, games, seed, castles = 5) {
  let w = 0; let turns = 0; let lead = 0;
  for (let g = 0; g < games; g++) {
    const s = newGame({ seed: seed + (g >> 1), castles }); const me = g % 2;
    playOut(s, me ? [B, A] : [A, B]);
    w += s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0; turns += s.turns[me]; lead += points(s, me) - points(s, 1 - me);
  }
  return { w, games, turns, lead };
}

function mutate(plan, rnd) {
  const p = { ...plan, list: plan.list.map((x) => x.slice()) };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let k = rnd() < 0.4 ? 2 : 1; k; k--) {
    const r = rnd();
    if (r < 0.32) { const x = pick(p.list.filter(([c]) => c !== 'castle')); x[1] = x[1] === 99 ? pick([3, 5, 99]) : Math.max(0, x[1] + pick([-1, 1])); } else if (r < 0.6) {
      const i = 1 + Math.floor(rnd() * (p.list.length - 1)); const [x] = p.list.splice(i, 1); p.list.splice(1 + Math.floor(rnd() * p.list.length), 0, x);
    } else if (r < 0.82) {
      const c = pick(FIRST_SET); const i = p.list.findIndex((x) => x[0] === c);
      if (i < 0) p.list.splice(1 + Math.floor(rnd() * p.list.length), 0, [c, 1 + Math.floor(rnd() * 2)]); else p.list.splice(i, 1);
    } else if (r < 0.9) p.houses = Math.max(0, Math.min(5, p.houses + pick([-1, 1]))); else if (r < 0.95) p.huts = Math.max(0, Math.min(3, p.huts + pick([-1, 1]))); else p.wait = Math.max(0, (p.wait || 0) + pick([-1, 1, 2]));
  }
  p.list = p.list.filter(([, m]) => m > 0);
  return p;
}

function search({ seed, seconds, castles }) {
  const rnd = quick(seed); const starts = [PLANS.best, PLANS.clean, PLANS.baker, { ...PLANS.money, list: [['castle', 99], ['gold', 99], ['vera', 3], ['brack', 2], ['hilde', 1], ['silver', 99], ['pip', 1], ['broom', 1]] }];
  let best = starts[seed % starts.length]; const field = [PLANS.money, PLANS.baker, PLANS.best]; let rounds = 0;
  const end = Date.now() + seconds * 1000;
  const value = (p, s0, n) => { let v = 0; for (const f of [...field, best]) v += share(p, f, n, s0, castles).w / n; return v; };
  while (Date.now() < end) {
    const next = mutate(best, rnd); const s0 = Math.floor(rnd() * 1e9); rounds += 1;
    if (value(next, s0, 80) <= value(best, s0, 80)) continue;
    if (value(next, s0 + 1e6, 500) > value(best, s0 + 1e6, 500) + 0.012) best = next;
  }
  return { best, rounds };
}

/* The crystal ball: at every purchase it looks into the future. */
function ball({ seed, games, against, castles }) {
  let w = 0;
  for (let g = 0; g < games; g++) {
    const s = newGame({ seed: seed + (g >> 1), castles }); const me = g % 2; let bought = false;
    while (s.phase !== 'over' && s.turns[0] < 60) {
      const p = s.ask ? s.ask.p : s.turn;
      let a = step(s, against);
      if (p === me && !s.ask && (a.t === 'buy' || a.t === 'end') && s.buys && !bought) { const [x] = advise(s, me, { games: 50, plans: [against, PLANS.baker], salt: g * 31 + s.turns[me] }); a = x.c ? { t: 'buy', c: x.c } : { t: 'end' }; bought = s.buys < 2; }
      if (a.t === 'end') bought = false;
      apply(s, a);
    }
    w += s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0;
  }
  return { w, games };
}

const crew = (part, n = CREW) => Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: part(i) }); w.on('message', ok); w.on('error', no); })));
const add = (list) => list.reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
async function duel(A, B, games, castles) {
  const n = 2 * Math.ceil(games / CREW / 2);
  return add(await crew((i) => ({ what: 'share', A, B, games: n, seed: 4e8 + i * 1e5, castles })));
}
const show = (r) => { const v = r.w / r.games; return `${(100 * v).toFixed(1)}% ±${(196 * Math.sqrt(v * (1 - v) / r.games)).toFixed(1)}`; };
const text = (p) => `${p.list.map(([c, m]) => c + (m < 99 ? m : '')).join(' ')} | houses ${p.houses} huts ${p.huts} wait ${p.wait || 0}`;

if (!isMainThread) {
  const d = workerData;
  parentPort.postMessage(d.what === 'share' ? share(d.A, d.B, d.games, d.seed, d.castles) : d.what === 'search' ? search(d) : ball(d));
} else {
  const [what, ...rest] = process.argv.slice(2);
  if (what === 'search') {
    const castles = +(rest[1] || 5);
    const found = await crew((i) => ({ what: 'search', seed: 100 + i, seconds: +(rest[0] || 40), castles }));
    const list = [];
    for (const f of found) { const a = await duel(f.best, PLANS.money, 2400, castles); const b = await duel(f.best, PLANS.best, 3600, castles); list.push({ ...f, v: 0.2 * a.w / a.games + b.w / b.games, a, b }); }
    list.sort((x, y) => y.v - x.v);
    for (const f of list) console.log(`money ${show(f.a)}  best ${show(f.b)}  ${f.rounds} tries  ${text(f.best)}`);
    for (const o of list.slice(1, 4)) console.log('  first against', list.indexOf(o) + 1, show(await duel(list[0].best, o.best, 4800, castles)));
    console.log(JSON.stringify(list[0].best));
  } else if (what === 'duel') console.log(rest[0], 'against', rest[1], show(await duel(PLANS[rest[0]], PLANS[rest[1]], +(rest[2] || 6000), +(rest[3] || 5))));
  else if (what === 'table') {
    const ids = Object.keys(PLANS);
    for (const a of ids) { const cells = []; for (const b of ids) { if (a === b) continue; const r = await duel(PLANS[a], PLANS[b], +(rest[0] || 4000)); cells.push(`${b} ${show(r)}`); } console.log(a.padEnd(8), cells.join('  ')); }
  } else if (what === 'ball') {
    const against = PLANS[rest[1] || 'best'] || PLANS.baker;
    console.log('crystal ball against', rest[1] || 'best', show(add(await crew((i) => ({ what: 'ball', seed: 7e8 + i * 1e5, games: 2 * Math.ceil(+(rest[0] || 240) / CREW / 2), against, castles: 5 })))));
  }
}

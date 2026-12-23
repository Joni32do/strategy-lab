/* Experiments with Stapel, run by hand with Node.
 *
 *   node scripts/stapel_lab.mjs search 40 [castles]    find a strong shopping plan for the first set
 *   node scripts/stapel_lab.mjs duel <planA> <planB> 6000 [castles]
 *   node scripts/stapel_lab.mjs table 4000             every named plan against every other
 *   node scripts/stapel_lab.mjs ball 240 200           the crystal ball (200 futures per card) against the best list
 *   node scripts/stapel_lab.mjs book out.jsonl 10 8    the best list for each of the 495 markets (10 s each, 8 at a time);
 *                                                      goes on where out.jsonl stops, then: node ... write out.jsonl
 *   node scripts/stapel_lab.mjs mix out.jsonl mixed.jsonl 8    every list tries every market it fits; then: write mixed.jsonl
 *   node scripts/stapel_lab.mjs rivals 1200            the islanders against each other, first market and random ones
 *   node scripts/stapel_lab.mjs moments out.jsonl 50   collect purchases from real games where one card is clearly best (50 s)
 *   node scripts/stapel_lab.mjs judge picks.json 3000  look 3000 futures deep into chosen moments (for puzzles.js)
 *   node scripts/stapel_lab.mjs houses 6000            the best list, turning green earlier or later
 *
 * The search starts from simple plans and changes one thing at a time: a
 * limit, a place in the list, the moment to turn green. A change stays if it
 * wins more games against the field, with the same shuffles for both. */

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { apply, newGame, points } from '../web/js/stapel/engine.js';
import { PLANS, advise, look, planOf, playOut, step, wishes } from '../web/js/stapel/brain.js';
import { FIRST_SET, PEOPLE } from '../web/js/stapel/cards.js';
import { quick } from '../web/js/table/rng.js';

const CREW = +(process.env.CREW || 12);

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

function mutate(plan, rnd, set = FIRST_SET) {
  const p = { ...plan, list: plan.list.map((x) => x.slice()) };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let k = rnd() < 0.4 ? 2 : 1; k; k--) {
    const r = rnd();
    if (r < 0.32) { const x = pick(p.list.filter(([c]) => c !== 'castle')); x[1] = x[1] === 99 ? pick([3, 5, 99]) : Math.max(0, x[1] + pick([-1, 1])); } else if (r < 0.6) {
      const i = 1 + Math.floor(rnd() * (p.list.length - 1)); const [x] = p.list.splice(i, 1); p.list.splice(1 + Math.floor(rnd() * p.list.length), 0, x);
    } else if (r < 0.82) {
      const c = pick(set); const i = p.list.findIndex((x) => x[0] === c);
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

/* The best list for one market: add the card that helps most, again and
 * again, then try small changes. Every comparison uses the same shuffles. */
function findPlan(set, seconds, seed) {
  const rnd = quick(seed); const end = Date.now() + seconds * 1000; let tries = 0;
  const vs = (a, b, n, s0) => { let w = 0; for (let g = 0; g < n; g++) { const s = newGame({ seed: s0 + (g >> 1), set }); const me = g % 2; playOut(s, me ? [b, a] : [a, b]); w += s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0; } tries += n; return w / n; };
  const money = PLANS.money; let best = money;
  const without = (p, c) => p.list.filter(([x]) => x !== c);
  const spots = (p, c, k) => { const l = without(p, c); const out = []; for (const i of new Set([l.findIndex(([x]) => x === 'gold'), l.findIndex(([x]) => x === 'gold') + 1, l.findIndex(([x]) => x === 'silver'), l.length])) if (i > 0) out.push({ ...p, list: [...l.slice(0, i), [c, k], ...l.slice(i)] }); return out; };
  for (let go = 0; go < 6 && Date.now() < end; go++) {
    const s0 = Math.floor(rnd() * 1e9); const list = [];
    const old = vs(best, money, 120, s0);
    for (const c of set) for (const k of [1, 2, 4]) for (const p of spots(best, c, k)) list.push({ p, v: 0.5 * vs(p, money, 40, s0) + vs(p, best, 40, s0) });
    list.sort((a, b) => b.v - a.v);
    const top = list.slice(0, 5).map(({ p }) => ({ p, v: vs(p, best, 300, s0 + 1e6), m: vs(p, money, 120, s0) })).filter((x) => x.m > old - 0.05).sort((a, b) => b.v - a.v)[0];
    if (!top || top.v < 0.515) break;
    best = top.p;
  }
  while (Date.now() < end) {
    const p = mutate(best, rnd, set); const s0 = Math.floor(rnd() * 1e9);
    if (vs(p, best, 100, s0) < 0.52) continue;
    if (vs(p, best, 600, s0 + 1e6) > 0.515) best = p;
  }
  best = { list: best.list.filter(([c, m]) => m > 0 && c !== 'castle'), houses: best.houses, huts: best.huts, wait: best.wait || 0 };
  return { set, plan: best, tries, money: vs({ ...best, list: [['castle', 99], ...best.list] }, money, 800, 9e8) };
}

/* A short search gets stuck. So every list found anywhere tries its luck in
 * every market that has its people: many games for few, few games for many. */
function mix({ sets, pool }) {
  const money = PLANS.money; const full = (p) => ({ ...p, list: [['castle', 99], ...p.list] });
  for (const [i, set] of sets) {
    const vs = (a, b, n, s0) => { let w = 0; for (let g = 0; g < n; g++) { const s = newGame({ seed: s0 + (g >> 1), set }); const me = g % 2; playOut(s, me ? [b, a] : [a, b]); w += s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0; } return w / n; };
    let list = pool.filter((p) => p.list.every(([c]) => !PEOPLE.includes(c) || set.includes(c))).map((p) => ({ p, v: 0 }));
    for (const [n, keep, s0] of [[24, 40, 1e6], [80, 12, 2e6], [300, 4, 3e6]]) { for (const x of list) x.v = vs(full(x.p), money, n, s0 + i * 1000); list.sort((a, b) => b.v - a.v); list = list.slice(0, keep); }
    // The last four play each other: beating money is not everything.
    for (const x of list) { x.v = vs(full(x.p), money, 800, 9e8); x.d = 0; }
    for (const a of list) for (const b of list) if (a !== b) a.d += vs(full(a.p), full(b.p), 300, 4e6 + i * 1000) / Math.max(1, list.length - 1);
    list.sort((a, b) => b.v + b.d - a.v - a.d);
    parentPort.postMessage({ i, set, plan: list[0].p, money: list[0].v });
  }
  return { end: true };
}
function book({ sets, seconds }) { for (const [i, set] of sets) parentPort.postMessage({ i, ...findPlan(set, seconds, 77 + i) }); return { end: true }; }

/* The crystal ball: at every purchase it looks into the future. */
function ball({ seed, games, against, castles, k }) {
  let w = 0;
  for (let g = 0; g < games; g++) {
    const s = newGame({ seed: seed + (g >> 1), castles }); const me = g % 2; let bought = false;
    while (s.phase !== 'over' && s.turns[0] < 60) {
      const p = s.ask ? s.ask.p : s.turn;
      let a = step(s, against);
      if (p === me && !s.ask && (a.t === 'buy' || a.t === 'end') && s.buys && !bought) { const [x] = advise(s, me, { k, salt: g * 31 + s.turns[me], plan: against }); a = x.c ? { t: 'buy', c: x.c } : { t: 'end' }; bought = s.buys < 2; }
      if (a.t === 'end') bought = false;
      apply(s, a);
    }
    w += s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0;
  }
  return { w, games };
}

/* Every islander against every other, mirrored seats. */
function rivals({ ids, games, seed }) {
  const out = {};
  for (const kind of [0, 1]) for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    for (let g = 0; g < games; g++) {
      const sd = seed + (g >> 1); const rnd = quick(sd); const set = kind ? PEOPLE.map((c) => [rnd(), c]).sort((x, y) => x[0] - y[0]).slice(0, 8).map((x) => x[1]) : FIRST_SET;
      const s = newGame({ seed: sd, set }); const me = g % 2; const A = planOf(a, set, sd); const B = planOf(b, set, sd); playOut(s, me ? [B, A] : [A, B]); const w = s.winner === me ? 1 : s.winner < 0 ? 0.5 : 0;
      for (const [x, y, v] of [[a, b, w], [b, a, 1 - w]]) { out[`${kind}${x}${y}`] = (out[`${kind}${x}${y}`] || 0) + v; out[`n${kind}${x}${y}`] = (out[`n${kind}${x}${y}`] || 0) + 1; }
    }
  }
  return out;
}

/* Purchases in real games where the futures agree on one card. */
function moments({ seed, seconds }) {
  const rnd = quick(seed); const end = Date.now() + seconds * 1000; const out = []; const who = ['vera', 'vera', 'brack', 'rocco', 'hilde'];
  while (Date.now() < end) {
    const sd = Math.floor(rnd() * 1e9); const set = rnd() < 0.35 ? FIRST_SET : PEOPLE.map((c) => [rnd(), c]).sort((x, y) => x[0] - y[0]).slice(0, 8).map((x) => x[1]);
    const ids = [who[Math.floor(rnd() * who.length)], who[Math.floor(rnd() * who.length)]]; const plans = ids.map((id) => planOf(id, set, sd)); const s = newGame({ seed: sd, set });
    while (s.phase !== 'over' && s.turns[0] < 40 && Date.now() < end) {
      const a = step(s, plans[s.ask ? s.ask.p : s.turn]);
      if (!s.ask && s.turn === 0 && !s.paid && (a.t === 'buy' || a.t === 'end') && rnd() < 0.3) {
        const list = wishes(s, 0);
        if (list.length >= 4) {
          const rank = (r) => r.sort((x, y) => y.win - x.win); let r = rank(look(s, 0, list, { k: 60 })); const v = r[0].win / 60;
          if (v > 0.25 && v < 0.85 && v - r[1].win / 60 > 0.03) { r = rank(look(s, 0, list, { k: 500, from: 60 })); if (r[0].win - r[1].win > 22) out.push({ ids, state: s, rows: r.map((x) => [x.c, Math.round(x.win) / 5, Math.round(x.lead / 5) / 100]) }); if (out.length) out[out.length - 1] = JSON.parse(JSON.stringify(out[out.length - 1])); }
        }
      }
      apply(s, a);
    }
  }
  return out;
}
function judge({ list, k }) { return list.map(([i, state]) => [i, look(state, 0, wishes(state, 0), { k, salt: 77 }).map((x) => [x.c, x.win / k, x.lead / k])]); }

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
  parentPort.postMessage(d.what === 'book' ? book(d) : d.what === 'mix' ? mix(d) : d.what === 'rivals' ? rivals(d) : d.what === 'moments' ? moments(d) : d.what === 'judge' ? judge(d) : d.what === 'share' ? share(d.A, d.B, d.games, d.seed, d.castles) : d.what === 'search' ? search(d) : ball(d));
} else {
  const [what, ...rest] = process.argv.slice(2);
  if (what === 'book') {
    const [out, seconds = '10', cores = '8'] = rest; const sets = [];
    for (let m = 0; m < 1 << PEOPLE.length; m++) { const set = PEOPLE.filter((_, i) => m >> i & 1); if (set.length === 8) sets.push(set); }
    const have = new Set(existsSync(out) ? readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).i) : []);
    const todo = sets.map((s, i) => [i, s]).filter(([i]) => !have.has(i)); let left = +cores;
    for (let c = 0; c < +cores; c++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { what: 'book', sets: todo.filter((_, k) => k % +cores === c), seconds: +seconds } });
      w.on('message', (m) => { if (m.end) { if (!--left) console.log('done', sets.length); } else appendFileSync(out, `${JSON.stringify(m)}\n`); });
    }
  } else if (what === 'mix') {
    const [from, out, cores = '8'] = rest; const rows = readFileSync(from, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); const seen = new Map();
    const best = { ...PLANS.best, list: PLANS.best.list.filter(([c]) => c !== 'castle') };
    for (const p of [best, ...rows.map((r) => r.plan)]) seen.set(JSON.stringify([p.list, p.houses, p.huts, p.wait || 0]), { list: p.list, houses: p.houses, huts: p.huts, wait: p.wait || 0 });
    const pool = [...seen.values()]; let left = +cores; console.log(pool.length, 'different lists');
    for (let c = 0; c < +cores; c++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { what: 'mix', pool, sets: rows.map((r) => [r.i, r.set]).filter((_, k) => k % +cores === c) } });
      w.on('message', (m) => { if (m.end) { if (!--left) console.log('done', rows.length); } else appendFileSync(out, `${JSON.stringify(m)}\n`); });
    }
  } else if (what === 'write') {
    const rows = readFileSync(rest[0], 'utf8').trim().split('\n').map((l) => JSON.parse(l)); const code = { gold: 'G', silver: 'S', hut: 'h', house: 'H' };
    const short = (c) => code[c] ?? String.fromCharCode(97 + PEOPLE.indexOf(c));
    const lines = rows.sort((a, b) => a.i - b.i).map((r) => `  '${r.set.map(short).join('')}': '${r.plan.list.map(([c, m]) => short(c) + (m < 99 ? m : '')).join(' ')}|${r.plan.houses}|${r.plan.huts}|${r.plan.wait}|${Math.round(100 * r.money)}',`);
    writeFileSync(new URL('../web/js/stapel/book.js', import.meta.url), `/* The best shopping list found for every market of eight, by\n * node scripts/stapel_lab.mjs book + write (do not edit). Key: the people,\n * a = ${PEOPLE[0]} ... l = ${PEOPLE[11]}. Value: list with limits (G gold, S silver)\n * | houses | huts | wait | games in 100 won against "only money". */\nexport const BOOK = {\n${lines.join('\n')}\n};\n`);
    console.log(rows.length, 'markets written');
  } else if (what === 'search') {
    const castles = +(rest[1] || 5);
    const found = await crew((i) => ({ what: 'search', seed: 100 + i, seconds: +(rest[0] || 40), castles }));
    const list = [];
    for (const f of found) { const a = await duel(f.best, PLANS.money, 2400, castles); const b = await duel(f.best, PLANS.best, 3600, castles); list.push({ ...f, v: 0.2 * a.w / a.games + b.w / b.games, a, b }); }
    list.sort((x, y) => y.v - x.v);
    for (const f of list) console.log(`money ${show(f.a)}  best ${show(f.b)}  ${f.rounds} tries  ${text(f.best)}`);
    for (const o of list.slice(1, 4)) console.log('  first against', list.indexOf(o) + 1, show(await duel(list[0].best, o.best, 4800, castles)));
    console.log(JSON.stringify(list[0].best));
  } else if (what === 'rivals') {
    const ids = ['hilde', 'pip', 'brack', 'rocco', 'vera'];
    const parts = await crew((i) => ({ what: 'rivals', ids, games: Math.ceil(+(rest[0] || 1200) / CREW), seed: 3e8 + i * 1e5 }));
    for (const kind of [0, 1]) { console.log(kind ? 'random markets' : 'first market'); for (const a of ids) console.log(' ', a.padEnd(6), ids.filter((b) => b !== a).map((b) => { const k = `${kind}${a}${b}`; const w = parts.reduce((v, x) => v + (x[k] || 0), 0); const n = parts.reduce((v, x) => v + (x[`n${k}`] || 0), 0); return `${b} ${Math.round((100 * w) / n)}%`; }).join('  ')); }
  } else if (what === 'moments') {
    const all = (await crew((i) => ({ what: 'moments', seed: 900 + i + +(rest[2] || 0), seconds: +(rest[1] || 50) }))).flat(); appendFileSync(rest[0], all.map((x) => `${JSON.stringify(x)}\n`).join('')); console.log(all.length, 'moments');
  } else if (what === 'judge') {
    const list = JSON.parse(readFileSync(rest[0], 'utf8')); const got = (await crew((i) => ({ what: 'judge', k: +(rest[1] || 3000), list: list.map((x, j) => [j, x.state]).filter(([j]) => j % CREW === i) }))).flat().sort((a, b) => a[0] - b[0]);
    writeFileSync(rest[0], JSON.stringify(list.map((x, j) => ({ ...x, rows: got[j][1].sort((a, b) => b[1] - a[1]) })))); for (const [j, r] of got) console.log(j, r.map(([c, w]) => `${c} ${(100 * w).toFixed(1)}`).join('  '));
  } else if (what === 'houses') {
    const base = PLANS.book; for (let houses = 0; houses <= 5; houses++) console.log('houses when', houses, 'castles are left:', show(await duel({ ...base, houses }, base, +(rest[0] || 6000), 5)));
  } else if (what === 'duel') console.log(rest[0], 'against', rest[1], show(await duel(PLANS[rest[0]], PLANS[rest[1]], +(rest[2] || 6000), +(rest[3] || 5))));
  else if (what === 'table') {
    const ids = Object.keys(PLANS);
    for (const a of ids) { const cells = []; for (const b of ids) { if (a === b) continue; const r = await duel(PLANS[a], PLANS[b], +(rest[0] || 4000)); cells.push(`${b} ${show(r)}`); } console.log(a.padEnd(8), cells.join('  ')); }
  } else if (what === 'ball') {
    const k = +(rest[1] || 200); const t = Date.now();
    console.log('crystal ball with', k, 'futures against the best list', show(add(await crew((i) => ({ what: 'ball', seed: 7e8 + i * 1e5, games: 2 * Math.ceil(+(rest[0] || 240) / CREW / 2), against: PLANS.best, castles: 5, k })))), Math.round((Date.now() - t) / 1000), 's');
  }
}

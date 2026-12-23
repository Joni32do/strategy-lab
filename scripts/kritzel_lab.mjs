/* Experiments with Kritzel, run by hand with Node.
 *
 *   node scripts/kritzel_lab.mjs learn de en     what is a kept letter worth? -> web/js/kritzel/leaves.js
 *   node scripts/kritzel_lab.mjs duel de "leaves" "plain" 600
 *
 * learn: the player keeps some letters, draws new ones and plays on. How many
 * points do the next two moves bring, compared with keeping nothing? A linear
 * fit over many games against itself gives a price for every letter. The next
 * round plays with these prices, and so on (policy iteration).
 *
 * Players for a duel: plain (most points now), leaves (points plus letters),
 * everyday / known (only such words), long (as many letters as possible), blind
 * (does not see the colored cells). A "+" joins: "plain+everyday". */

import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { SIZE, VALUE, apply, bagOf, newGame } from '../web/js/kritzel/engine.js';
import { bestAction } from '../web/js/kritzel/brain.js';
import { Words, spell } from '../web/js/kritzel/words.js';
import { LEAVES } from '../web/js/kritzel/leaves.js';

const dictionary = (lang) => { const b = readFileSync(new URL(`../web/assets/words-${lang}.bin`, import.meta.url)); return new Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const NF = 63;                                 // 1, first copy of a letter (30), further copies (30), sorts out of balance
const VOWELS = new Set([1, 5, 9, 15, 21, 27, 28, 29]);

function features(kept) {
  const x = new Float64Array(NF); x[0] = 1;
  const n = new Int8Array(31); for (const t of kept) n[t] += 1;
  let v = 0; let c = 0;
  for (let t = 1; t < 31; t++) { if (n[t]) x[t] = 1; if (n[t] > 1) x[31 + t] = n[t] - 1; if (t !== 30) { if (VOWELS.has(t)) v += n[t]; else c += n[t]; } }
  x[62] = Math.max(0, Math.abs(v - c) - 1);
  return x;
}
const at31 = (t) => 31 + t;

function learnPart({ lang, seed, games, w }) {
  const dict = dictionary(lang); const A = new Float64Array(NF * NF); const b = new Float64Array(NF); let count = 0;
  for (let g = 0; g < games; g++) {
    const s = newGame({ lang, seed: seed + g, first: g % 2 }); const log = [[], []];
    while (s.phase !== 'over' && s.turns < 80) {
      const p = s.turn; const before = s.rack[p].slice(); const a = bestAction(s, p, dict, { w });
      const kept = before.slice(); const used = a.t === 'play' ? a.tiles.map((t) => (t[2] ? 30 : t[1])) : a.give || [];
      for (const t of used) kept.splice(kept.indexOf(t), 1);
      const was = s.score[p]; const bag = s.bag.length;
      apply(s, a);
      log[p].push({ kept, pts: s.phase === 'over' ? null : s.score[p] - was, full: bag >= used.length + 7 });
    }
    for (const l of log) for (let i = 0; i + 2 < l.length; i++) {
      if (!l[i].full || l[i + 1].pts == null || l[i + 2].pts == null) continue;
      const x = features(l[i].kept); const y = l[i + 1].pts + l[i + 2].pts; count += 1;
      for (let j = 0; j < NF; j++) if (x[j]) { b[j] += x[j] * y; for (let k = 0; k < NF; k++) if (x[k]) A[j * NF + k] += x[j] * x[k]; }
    }
  }
  return { A, b, count };
}

/* What a move would pay on a board without colored cells, minus what it pays. */
const blindness = (s) => (m) => {
  const v = VALUE[s.lang]; let sum = 0;
  const at = (i) => s.cells[m.d === 1 ? m.line * SIZE + i : i * SIZE + m.line];
  let a = m.pos[0]; while (a > 0 && at(a - 1)) a -= 1;
  for (let i = a, k = 0; i < SIZE; i++) { if (at(i)) sum += v[at(i)]; else if (k < m.k && m.pos[k] === i) { sum += v[m.tile[k]]; k += 1; } else break; }
  return sum - m.pts;
};

function player(name, lang) {
  const o = { min: 1 };
  for (const part of name.split('+')) {
    if (part === 'long') { o.leaves = false; o.taste = () => (m) => 1000 * m.k; } if (part === 'blind') { o.leaves = false; o.taste = blindness; }
    if (part === 'plain') o.leaves = false; if (part === 'everyday') o.min = 3; if (part === 'known') o.min = 2;
    const m = part.match(/^shift(-?[\d.]+)$/);            // every kept letter this much dearer
    if (m) { const w = LEAVES[lang]; o.w = { ...w, first: w.first.map((x) => x + +m[1]), again: w.again.map((x) => x + +m[1]) }; }
  }
  return o;
}
function duelPart({ lang, seed, games, names }) {
  const dict = dictionary(lang); const opts = names.map((x) => player(x, lang)); const out = { won: [0, 0], draws: 0, pts: [0, 0], turns: 0, moves: [0, 0], diff2: 0 };
  for (let g = 0; g < games; g++) {
    // The same bag twice, with the seats swapped.
    const s = newGame({ lang, seed: seed + (g >> 1), first: 0 });
    while (s.phase !== 'over' && s.turns < 120) { const who = (s.turn + g) % 2; const o = opts[who]; apply(s, bestAction(s, s.turn, dict, o.taste ? { ...o, taste: o.taste(s) } : o)); out.moves[who] += 1; }
    const a = s.score[g % 2]; const b = s.score[1 - (g % 2)];
    out.pts[0] += a; out.pts[1] += b; out.turns += s.turns; out.diff2 += (a - b) ** 2;
    if (a > b) out.won[0] += 1; else if (b > a) out.won[1] += 1; else out.draws += 1;
  }
  return out;
}

function solve(A, b, n, ridge) {
  const M = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n + 1 }, (_, j) => (j === n ? b[i] : A[i * n + j] + (i === j ? (i ? ridge : 1e-6) : 0))));
  for (let i = 0; i < n; i++) {
    let q = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[q][i])) q = r;
    [M[i], M[q]] = [M[q], M[i]];
    if (Math.abs(M[i][i]) < 1e-9) continue;
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-9 ? 0 : r[n] / r[i]));
}

const CREW = 12;
const crew = (what, part) => Promise.all(Array.from({ length: CREW }, (_, i) => new Promise((ok, no) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { what, ...part(i) } }); w.on('message', ok); w.on('error', no);
})));

if (!isMainThread) {
  parentPort.postMessage(workerData.what === 'learn' ? learnPart(workerData) : duelPart(workerData));
} else {
  const [what, ...rest] = process.argv.slice(2);
  if (what === 'learn') {
    const path = new URL('../web/js/kritzel/leaves.js', import.meta.url);
    const all = { ...LEAVES };
    for (const lang of rest.length ? rest : ['de', 'en']) {
      let w = { first: Array(31).fill(0), again: Array(31).fill(0), gap: 0 };
      for (let round = 1; round <= 3; round++) {
        const parts = await crew('learn', (i) => ({ lang, seed: round * 1e6 + i * 1e4, games: [200, 300, 1300][round - 1], w }));
        const A = new Float64Array(NF * NF); const b = new Float64Array(NF); let count = 0;
        for (const p of parts) { p.A.forEach((x, i) => { A[i] += x; }); p.b.forEach((x, i) => { b[i] += x; }); count += p.count; }
        const z = solve(A, b, NF, 60); const r = (x) => +x.toFixed(1);
        // An average letter is worth 0: keeping more or fewer letters is neither good nor bad.
        const bag = bagOf(lang); const mean = bag.reduce((k, t) => k + z[t], 0) / bag.length;
        for (let t = 1; t < 62; t++) z[t] -= mean;
        w = { first: Array.from({ length: 31 }, (_, t) => (t ? r(z[t]) : 0)), again: Array.from({ length: 31 }, (_, t) => (t && t !== 0 && at31(t) < 62 ? r(z[at31(t)]) : 0)), gap: r(z[62]) };
        const best = w.first.map((v, t) => [v, t]).slice(1).filter(([v]) => v).sort((a, c) => c[0] - a[0]);
        console.log(lang, 'round', round, count, 'samples', best.map(([v, t]) => `${t === 30 ? '?' : spell([t])}${v}`).join(' '), '| gap', w.gap);
      }
      all[lang] = w;
    }
    writeFileSync(path, `/* What a kept letter is worth, in points on the next two moves. Learned from
 * games against itself: node scripts/kritzel_lab.mjs learn (do not edit).
 * Index = letter code, 30 = blank. first: one copy, again: every further one,
 * gap: per letter that vowels and consonants are out of balance. */
export const LEAVES = {\n${Object.entries(all).map(([k, w]) => `  ${k}: { first: [${w.first.join(', ')}],\n    again: [${w.again.join(', ')}], gap: ${w.gap} },`).join('\n')}\n};\n`);
  } else {
    const [lang, a, b, games = '600'] = rest;
    const parts = await crew('duel', (i) => ({ lang, names: [a, b], seed: 5e6 + i * 1e4, games: 2 * Math.ceil(+games / CREW / 2) }));
    const t = parts.reduce((x, y) => ({ won: x.won.map((v, i) => v + y.won[i]), draws: x.draws + y.draws, pts: x.pts.map((v, i) => v + y.pts[i]), turns: x.turns + y.turns, moves: x.moves.map((v, i) => v + y.moves[i]), diff2: x.diff2 + y.diff2 }));
    const n = t.won[0] + t.won[1] + t.draws; const share = (t.won[0] + t.draws / 2) / n; const d = (t.pts[0] - t.pts[1]) / n;
    console.log(`${lang}  ${a} beats ${b} in ${(100 * share).toFixed(1)}% ±${(196 * Math.sqrt(share * (1 - share) / n)).toFixed(1)} of ${n} games; ${(t.pts[0] / n).toFixed(0)} : ${(t.pts[1] / n).toFixed(0)} points (margin ${d.toFixed(1)} ±${(1.96 * Math.sqrt((t.diff2 / n - d * d) / n)).toFixed(1)}), ${(t.turns / n).toFixed(1)} turns, ${(t.pts[0] / t.moves[0]).toFixed(1)} per turn`);
  }
}

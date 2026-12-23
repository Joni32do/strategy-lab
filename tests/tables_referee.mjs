/* Checks of our own tables (Kritzel, Bimmel, Stapel), run by tests/test_tables.py:
 *
 *   node tests/tables_referee.mjs <check>     prints one line of JSON
 *
 * Every check compares the engine with a second, simpler way to get the same
 * answer: counting all cards again, trying every placement, all shortest ways. */
import { readFileSync } from 'node:fs';
import * as K from '../web/js/kritzel/engine.js';
import { bestAction, eachMove, tilesOf } from '../web/js/kritzel/brain.js';
import { Words, codes, spell } from '../web/js/kritzel/words.js';
import * as B from '../web/js/bimmel/engine.js';
import { AT, CITIES, COUNT, LINE, PAY, TICKET, other } from '../web/js/bimmel/map.js';
import { HABITS, decide, net, quickNet } from '../web/js/bimmel/brain.js';
import * as S from '../web/js/stapel/engine.js';
import { BOOK } from '../web/js/stapel/book.js';
import { CARDS, PEOPLE } from '../web/js/stapel/cards.js';
import { bookPlan, bookWins, look, planOf, step } from '../web/js/stapel/brain.js';
import { PUZZLES } from '../web/js/stapel/puzzles.js';
import { quick, shuffle } from '../web/js/table/rng.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const must = (ok, ...what) => { if (!ok) throw new Error(what.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
const tally = (list) => { const n = {}; for (const c of list) n[c] = (n[c] || 0) + 1; return n; };
const clean = (n) => Object.fromEntries(Object.entries(n).filter(([, k]) => k).sort(([a], [b]) => (a < b ? -1 : 1)));
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const dictionary = (lang) => { const b = readFileSync(new URL(`../web/assets/words-${lang}.bin`, import.meta.url)); return new Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

/* ------------------------------------------------------------------ Kritzel */
/** Every word of the graph, read edge by edge. */
function allWords({ e }) {
  const out = new Set();
  const walk = (node, text) => { for (let k = node; ; k++) { const t = text + spell([e[k]]); if (e[k] & 32) out.add(t); if (e[k] >>> 9) walk(e[k] >>> 9, t); if (e[k] & 64) return; } };
  walk(1, ''); return out;
}
/** All moves with up to `most` tiles, found by trying everything. Quiet words are not for computers. */
function byHand(s, dict, most) {
  const out = new Map(); const rack = s.rack[s.turn]; const letters = codes('ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ');
  for (const d of [1, K.SIZE]) for (let line = 0; line < K.SIZE; line++) for (let from = 0; from < K.SIZE; from++) {
    const free = [];
    for (let i = from; i < K.SIZE && free.length < most; i++) { const c = d === 1 ? line * K.SIZE + i : i * K.SIZE + line; if (!s.cells[c]) free.push(c); else if (i === from) break; }
    const go = (tiles, left) => {
      if (tiles.length) { const m = K.check(s, tiles, dict); if (m.ok && !m.words.some((w) => dict.quiet(w.code))) out.set(JSON.stringify(tiles.slice().sort((a, b) => a[0] - b[0])), m.pts); }
      if (tiles.length === free.length) return;
      for (const t of new Set(left)) {
        const rest = left.slice(); rest.splice(rest.indexOf(t), 1);
        for (const letter of t === K.BLANK ? letters : [t]) go([...tiles, [free[tiles.length], letter, t === K.BLANK ? 1 : 0]], rest);
      }
    };
    go([], rack);
  }
  return out;
}

const CHECKS = {
  dictionary() {
    const out = {};
    for (const [lang, yes, no] of [['de', ['HAUS', 'KATZE', 'SCHÖN', 'UND'], ['HAUSX', 'QQ', 'KATZEN']], ['en', ['HOUSE', 'CAT', 'AND'], ['HOUSEX', 'QQ', 'XQZ']]]) {
      const dict = dictionary(lang); const all = allWords(dict); const rnd = quick(4); let made = 0;
      for (const w of yes) must(dict.level(codes(w)) === 3, lang, w, 'should be an everyday word');
      for (const w of no) must(Boolean(dict.level(codes(w))) === all.has(w), lang, w);
      for (const w of all) must(dict.level(codes(w)) > 0, lang, w, 'is in the graph but not found');
      for (let i = 0; i < 40000; i++) {              // random strings: words by chance, mostly nonsense
        const w = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => pick(rnd, 'EEEETTNNRRSSAAIILLHDUOGMBCKFWZPVÄÜÖJYXQ'.split(''))).join('');
        must((dict.level(codes(w)) > 0) === all.has(w), lang, w); if (all.has(w)) made += 1;
      }
      const quiet = [...all].filter((w) => dict.quiet(codes(w))).length; must(quiet > 500 && quiet < 3000, lang, 'quiet words', quiet);
      out[lang] = { words: all.size, byChance: made, quiet };
    }
    return out;
  },

  /** The word search finds exactly what trying everything finds. */
  search() {
    let positions = 0; let short = 0; let long = 0; let quiet = 0;
    for (const lang of ['de', 'en']) {
      const dict = dictionary(lang);
      for (let seed = 1; seed <= 7; seed++) {
        const s = K.newGame({ lang, seed: 40 + seed }); for (let i = 0; i < 2 * seed - 2 && s.phase !== 'over'; i++) K.apply(s, bestAction(s, s.turn, dict));
        if (s.phase === 'over') continue;
        const most = s.rack[s.turn].includes(K.BLANK) ? 2 : 3; const found = new Map();
        eachMove(s.cells, s.rack[s.turn], lang, dict, (m) => {
          const tiles = tilesOf(m); const c = K.check(s, tiles, dict);
          must(c.ok && c.pts === m.pts, 'found a wrong move', lang, seed, tiles, c.why, c.pts, m.pts);
          if (tiles.length <= most) found.set(JSON.stringify(tiles.slice().sort((a, b) => a[0] - b[0])), m.pts); else long += 1;
        });
        const all = byHand(s, dict, most); positions += 1; short += all.size;
        for (const [k, pts] of all) must(found.get(k) === pts, 'missed', lang, seed, k, pts, found.get(k) ?? null);
        must(found.size === all.size, 'found too many', lang, seed, found.size, all.size);
      }
    }
    for (const [lang, words] of [['de', ['KOTZEN', 'SCHEISSE', 'KACKE']], ['en', ['CRAPPY', 'PISSED', 'TURDS']]]) {
      const dict = dictionary(lang);                 // valid for you, but no computer, tip or puzzle lays them
      for (const word of words) {
        const s = K.newGame({ lang, seed: 1 }); const rack = codes(word); const row = Math.floor(K.CENTER / K.SIZE) * K.SIZE;
        const yours = K.check(s, rack.map((t, i) => [row + 2 + i, t, 0]), dict); must(yours.ok && yours.level === 1 && dict.quiet(rack), lang, word, yours.why);
        eachMove(s.cells, rack, lang, dict, (m) => { const c = K.check(s, tilesOf(m), dict); must(!c.words.some((w) => dict.quiet(w.code)), 'a computer would lay', c.words.map((w) => w.text)); });
        quiet += 1;
      }
    }
    return { positions, short, long, quiet };
  },

  /** No letter gets lost, and the points add up. */
  letters() {
    let games = 0; let moves = 0;
    for (const lang of ['de', 'en']) {
      const dict = dictionary(lang); const full = clean(tally(K.bagOf(lang)));
      for (let seed = 0; seed < 24; seed++) {
        const n = 2 + (seed % 3); const s = K.newGame({ lang, seed, players: n, first: seed % n }); const rnd = quick(seed); const pts = Array(n).fill(0);
        while (s.phase !== 'over') {
          const p = s.turn; const r = rnd(); const list = []; let a;
          if (r > 0.12) eachMove(s.cells, s.rack[p], lang, dict, (m) => { if (list.length < 400) list.push(tilesOf(m)); });
          if (list.length) a = { t: 'play', tiles: pick(rnd, list) };
          else if (r < 0.08 && s.bag.length) a = { t: 'swap', give: s.rack[p].slice(0, 1 + Math.floor(rnd() * Math.min(s.bag.length, s.rack[p].length))) };
          else a = { t: 'pass' };
          const ev = []; K.apply(s, a, ev); moves += 1;
          for (const e of ev) if (e.e === 'play') pts[p] += e.pts;
          const end = ev.find((e) => e.e === 'over');
          if (end) { end.left.forEach((k, q) => { pts[q] -= k; if (end.out >= 0) pts[end.out] += k; }); }
          must(same(s.score, pts), 'points', s.score, pts);
          must(same(clean(tally([...s.bag, ...s.rack.flat(), ...s.cells.filter(Boolean).map((c) => (c & K.JOKER ? K.BLANK : c))])), full), 'letters', lang, seed);
          must(moves < 40000, 'the game does not end');
        }
        const top = Math.max(...s.score); must(s.winner === (s.score.filter((x) => x === top).length > 1 ? -1 : s.score.indexOf(top)), 'winner'); games += 1;
      }
    }
    return { games, moves };
  },

  /* ----------------------------------------------------------------- Bimmel */
  /** The cheapest net for two tickets, compared with all shortest ways: a net
   * for four cities has at most two crossings. */
  net() {
    const rnd = quick(11); let cases = 0; let joined = 0; let quickRight = 0;
    for (let i = 0; i < 160; i++) {
      const W = Array.from({ length: COUNT }, (_, l) => { const r = rnd(); return r < 0.12 ? 0 : r < 0.24 ? Infinity : LINE[l].len + (i % 2 ? Math.floor(rnd() * 3) : 0); });
      const D = Array.from({ length: CITIES }, (_, a) => Array.from({ length: CITIES }, (_, b) => (a === b ? 0 : Infinity)));
      LINE.forEach((x, l) => { D[x.a][x.b] = Math.min(D[x.a][x.b], W[l]); D[x.b][x.a] = D[x.a][x.b]; });
      for (let k = 0; k < CITIES; k++) for (let a = 0; a < CITIES; a++) for (let b = 0; b < CITIES; b++) if (D[a][k] + D[k][b] < D[a][b]) D[a][b] = D[a][k] + D[k][b];
      const [t, u] = shuffle({ rng: i + 5 }, TICKET.slice()); const pairs = [[t.a, t.b], [u.a, u.b]];
      let best = D[t.a][t.b] + D[u.a][u.b]; const apart = best;
      for (const [[a, b], [c, d]] of [[[t.a, t.b], [u.a, u.b]], [[t.a, u.a], [t.b, u.b]], [[t.a, u.b], [t.b, u.a]]]) for (let x = 0; x < CITIES; x++) for (let y = 0; y < CITIES; y++) best = Math.min(best, D[a][x] + D[b][x] + D[x][y] + D[c][y] + D[d][y]);
      const got = net(pairs, (l) => W[l]); cases += 1;
      if (best === Infinity) { must(got === null, 'there is no net', i, got); continue; }
      must(Math.abs(got.cost - best) < 1e-6, 'net', i, got.cost, best);
      const g = groupsOf(got.lines); for (const [a, b] of pairs) must(g(a) === g(b), 'not joined', i);
      must(Math.abs(got.lines.reduce((k, l) => k + W[l], 0) - best) < 1e-6, 'price of the lines', i); if (best < apart) joined += 1;
      const fast = quickNet(pairs, (l) => W[l]); must(fast.cost >= best - 1e-6, 'too cheap to be true', i); if (fast.cost < best + 1e-6) quickRight += 1;
    }
    return { cases, joined, quickRight };
  },

  /** Cards, wagons, tickets and points in random games and in games of the islanders. */
  trains() {
    let games = 0; let moves = 0; const all = 6 * B.EACH + B.LOCOS;
    for (let seed = 0; seed < 90; seed++) {
      const n = 2 + (seed % 3); const s = B.newGame({ players: n, seed, first: seed % n }); const rnd = quick(seed + 1); const wild = seed % 3 > 0; const who = Object.values(HABITS); let k = 0;
      while (s.phase !== 'over') {
        const p = s.turn; let a = wild ? null : decide(s, p, who[(p + seed) % who.length], rnd); const list = B.legal(s);
        if (wild) { const lines = list.filter((x) => x.t === 'build'); a = lines.length && rnd() < 0.6 ? pick(rnd, lines) : pick(rnd, list.filter((x) => x.t !== 'tickets' || rnd() < 0.2).concat(list.length === 1 ? list : [])) || list[0]; }
        B.apply(s, a); k += 1; moves += 1; must(k < 6000, 'the game does not end', seed);
        const cards = s.deck.length + s.used.length + s.open.length + s.hand.flat().reduce((x, y) => x + y, 0); must(cards === all, 'cards', seed, cards);
        must(s.hand.flat().every((x) => x >= 0), 'a hand below zero', seed);
        for (let q = 0; q < n; q++) { const mine = LINE.filter((_, l) => s.own[l] === q); must(s.wagons[q] === B.WAGONS - mine.reduce((x, l) => x + l.len, 0) && s.wagons[q] >= 0, 'wagons', seed); must(s.lines[q] === mine.reduce((x, l) => x + PAY[l.len], 0), 'points of the lines', seed); }
        const tix = [...s.tix, ...s.tickets.flat(), ...(s.offer || [])]; must(tix.length === TICKET.length && new Set(tix).size === tix.length, 'tickets', seed);
      }
      const bill = B.bill(s); const long = [];
      for (let q = 0; q < n; q++) {
        const mine = LINE.map((_, l) => l).filter((l) => s.own[l] === q); const g = groupsOf(mine); let sum = 0;
        for (const t of s.tickets[q]) sum += g(TICKET[t].a) === g(TICKET[t].b) ? TICKET[t].pts : -TICKET[t].pts;
        const { len, list } = B.longest(s, q); long.push(len); must(new Set(list).size === list.length && list.every((l) => s.own[l] === q) && list.reduce((x, l) => x + LINE[l].len, 0) === len && inOneGo(list), 'longest line', seed, list);
        must(bill[q].plus - bill[q].minus === sum && bill[q].total === s.lines[q] + sum + bill[q].bonus, 'bill', seed, bill[q], sum);
      }
      const top = Math.max(...long); long.forEach((x, q) => must(bill[q].bonus === (top && x === top ? B.LONGEST : 0), 'bonus', seed));
      if (s.winner >= 0) must(bill[s.winner].total === Math.max(...bill.map((x) => x.total)), 'winner', seed); games += 1;
    }
    return { games, moves };
  },

  /* ----------------------------------------------------------------- Stapel */
  /** No card gets lost, and the running tally of every deck is right. */
  cards() {
    let games = 0; let moves = 0;
    for (let seed = 0; seed < 220; seed++) {
      const n = 2 + (seed % 2); const set = shuffle({ rng: seed + 9 }, PEOPLE.slice()).slice(0, 8); const s = S.newGame({ players: n, seed, set, castles: seed % 4 ? 5 : 8 }); const rnd = quick(seed); let k = 0;
      const everything = () => { const t = { ...s.pile }; for (const c of [...s.deck.flat(), ...s.hand.flat(), ...s.used.flat(), ...s.table, ...s.out]) t[c] = (t[c] || 0) + 1; return clean(t); };
      const full = everything();
      while (s.phase !== 'over') {
        S.apply(s, pick(rnd, S.legal(s))); k += 1; moves += 1; must(k < 9000, 'the game does not end', seed);
        must(same(everything(), full), 'cards', seed, everything(), full); must(s.coins >= 0 && s.buys >= 0 && s.acts >= 0, 'below zero', seed);
        for (let q = 0; q < n; q++) must(same(clean(tally(S.owned(s, q))), clean(s.has[q])), 'tally', seed, q);
      }
      const pts = s.has.map((h) => (h.hut || 0) + 3 * (h.house || 0) + 6 * (h.castle || 0) - (h.nettle || 0)); must(same(pts, s.has.map((_, q) => S.points(s, q))), 'points', seed);
      must(!s.pile.castle || S.emptyPiles(s).length >= 3, 'ended too early', seed); games += 1;
    }
    return { games, moves };
  },

  /** A list for all 495 markets, and only with cards that are for sale there. */
  book() {
    let low = 100; let high = 0; const keys = Object.keys(BOOK);
    for (const key of keys) {
      const set = [...key].map((x) => PEOPLE[x.charCodeAt(0) - 97]); const plan = bookPlan(set); must(set.length === 8 && new Set(set).size === 8 && set.every(Boolean), key);
      for (const [c, most] of plan.list) must(CARDS[c] && most > 0 && (set.includes(c) || ['castle', 'gold', 'silver'].includes(c)), key, c, most);
      low = Math.min(low, bookWins(set)); high = Math.max(high, bookWins(set));
    }
    return { markets: keys.length, low, high };
  },

  /** The puzzles are real moments, and their answers name every possible purchase. */
  puzzles() {
    PUZZLES.forEach((x, i) => {
      const s = x.state; const no = `puzzle ${i + 1}`; const coins = S.purse(s);
      for (const p of [0, 1]) must(same(clean(tally(S.owned(s, p))), clean(s.has[p])), no, 'tally', p);
      must(same(x.rows.map(([c]) => c).sort(), ['', ...S.buyable(s)].sort()), no, 'purchases', x.rows.map(([c]) => c), S.buyable(s));
      must(x.rows.every(([, w], k) => !k || w <= x.rows[k - 1][1]), no, 'order'); must(x.rows[0][1] - x.rows[1][1] > 0.02, no, 'too close');
      must(s.hand[0].every((c) => CARDS[c].kind !== 'act') || !s.acts, no, 'a helper is still in the hand'); must(coins >= 2 && x.why.length > 40 && x.why.length < 170, no, 'text', x.why.length);
      must(s.set.length === 8 && s.set.every((c) => CARDS[c]?.kind === 'act') && s.set.includes('tinker') === ('tinker' in s.pile), no, 'market');
    });
    // One of them has a proof: only the house does not lose at once.
    const sure = PUZZLES.find((x) => x.rows[1][1] === 0); const got = look(sure.state, 0, sure.rows.map(([c]) => c || null), { k: 60, salt: 3 });
    for (const r of got) must(r.c === sure.rows[0][0] ? r.win > 15 : r.win === 0, 'the sure puzzle', r);
    return { puzzles: PUZZLES.length };
  },

  /* -------------------------------------------------------------------- all */
  /** The same seed gives the same game, move by move. */
  seeds() {
    const dict = dictionary('de');
    const play = {
      kritzel: () => { const s = K.newGame({ lang: 'de', seed: 7 }); while (s.phase !== 'over') K.apply(s, bestAction(s, s.turn, dict)); return s; },
      bimmel: () => { const s = B.newGame({ players: 3, seed: 7 }); const rnd = quick(3); while (s.phase !== 'over') B.apply(s, decide(s, s.turn, HABITS.vera, rnd)); return s; },
      stapel: () => { const s = S.newGame({ players: 2, seed: 7 }); const plans = ['vera', 'hilde'].map((id) => planOf(id, s.set, 7)); while (s.phase !== 'over') S.apply(s, step(s, plans[s.ask ? s.ask.p : s.turn])); return s; },
    };
    const out = {}; for (const [id, f] of Object.entries(play)) { const a = f(); must(same(a, f()), id); out[id] = a.turns; }
    return out;
  },
};

/** Union-find over some lines: g(city) names its group. */
function groupsOf(lines) { const up = Array.from({ length: CITIES }, (_, c) => c); const root = (c) => (up[c] === c ? c : (up[c] = root(up[c]))); for (const l of lines) up[root(LINE[l].a)] = root(LINE[l].b); return root; }
/** Can these lines be walked in this order without a jump? */
function inOneGo(list) { if (!list.length) return true; return [LINE[list[0]].a, LINE[list[0]].b].some((c) => { let at = c; for (const l of list) { if (!AT[at].includes(l)) return false; at = other(l, at); } return true; }); }

try { console.log(JSON.stringify({ ok: true, ...CHECKS[process.argv[2]]() })); } catch (e) { console.log(JSON.stringify({ ok: false, error: e.message, at: String(e.stack).split('\n')[2]?.trim() })); process.exit(1); }

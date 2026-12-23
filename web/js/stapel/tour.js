/* Stapel explained. Rules: a short film with real cards. The optimum: the
 * first two hands, a deck to tinker with, bets on races between shopping
 * lists, the moment to turn green, and a crystal ball that has to settle.
 * Numbers: node scripts/stapel_lab.mjs duel / houses / ball. */

import { h, sleep, svg } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { openGuide } from '../ui/guide.js';
import { go } from '../router.js';
import { face } from '../kiesel/art.js';
import { choice, race } from '../table/race.js';
import { quick, shuffle } from '../table/rng.js';
import { CARDS } from './cards.js';
import { apply, moneyIn, newGame } from './engine.js';
import { PLANS, look, step, strength } from './brain.js';
import { back, card, pic, sign, tone } from './art.js';

const forever = (ctx, ms, fn) => { (async () => { while (ctx.alive()) { await fn(); await sleep(ms); } })(); };
/** Cards on an empty stage. Places are percent of the stage. */
function cast(stage, ...more) {
  const box = h('div.st-film', more); stage.replaceChildren(box);
  const go2 = (el, x, y, k = 1, turn = 0) => { Object.assign(el.style, { left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%) scale(${k}) rotate(${turn}deg)` }); };
  return { box, go: go2, put(c, x, y, k = 1, shown = true) { const el = h('div.st-actor', { html: shown ? card(c, 78) : back(78) }); go2(el, x, y, k); box.append(el); return el; }, turn(el, c, shown = true) { el.innerHTML = shown ? card(c, 78) : back(78); } };
}
const START = [...Array(7).fill('penny'), ...Array(3).fill('hut')];
const slot = (i, n = 5) => 50 + (i - (n - 1) / 2) * Math.min(19, 88 / n);
const K = 0.84;                                   // cards of a hand, side by side
const counter = () => h('div.st-tell', h('b', '0'), h('i', { html: sign('coin', 26) }));
const tick = (el, n) => { el.firstChild.textContent = String(n); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };

const RULES = { id: 'rules', label: 'Rules', icon: 'book', more: 'The optimum', steps: [
  { title: 'Everybody starts the same', text: 'Ten weak cards: seven pennies and three huts. Every turn you draw five of them and spend their coins.',
    show: (st, ctx) => { const say = counter(); const f = cast(st, say); f.put('penny', 12, 80, 0.72, false); let deck = [];
      forever(ctx, 300, async () => {
        if (deck.length < 5) { deck = shuffle({ rng: Math.random() * 1e9 | 0 }, START.slice()); play('shake'); await sleep(400); }
        const hand = deck.splice(0, 5); let coins = 0; tick(say, 0);
        const els = []; for (const [i, c] of hand.entries()) { if (!ctx.alive()) return; const el = f.put(c, 12, 80, 0.72); els.push(el); play('card'); await sleep(30); f.go(el, slot(i), 46, K); await sleep(230); if (c === 'penny') { coins += 1; tick(say, coins); play('gain', coins); } }
        await sleep(1300); if (!ctx.alive()) return; for (const el of els) f.go(el, 88, 80, 0.72); play('card'); await sleep(480); els.slice(0, -1).forEach((el) => el.remove()); for (const el of f.box.querySelectorAll('.old')) el.remove(); els[4].classList.add('old');
      }); } },
  { title: 'Buy better cards', text: 'You buy one card per turn. It lands on your discards. When your pile is empty, all of them are shuffled, and your new card comes to your hand.',
    show: (st, ctx) => { const say = h('p.st-caption', ''); const f = cast(st, say);
      forever(ctx, 600, async () => {
        f.box.replaceChildren(say); const alive = ctx.alive; const heap = f.put('penny', 12, 80, 0.72, false); const hand = ['penny', 'penny', 'penny', 'hut', 'penny'].map((c, i) => f.put(c, slot(i), 50, K)); const shop = f.put('silver', 50, 15, 0.85);
        say.textContent = '4 coins: a Silver costs 3'; await sleep(1300); if (!alive()) return; play('coin'); f.go(shop, 88, 80, 0.72); await sleep(500); if (!alive()) return; say.textContent = 'It waits on the discards'; hand.forEach((el) => f.go(el, 88, 80, 0.72)); play('card'); await sleep(1200); if (!alive()) return;
        say.textContent = 'Fresh shuffle!'; play('shake'); [...hand, shop].forEach((el) => { f.turn(el, 'penny', false); f.go(el, 12, 80, 0.72); }); await sleep(800); if (!alive()) return; hand.forEach((el) => el.remove()); shop.remove();
        const next = ['penny', 'silver', 'penny', 'hut', 'penny']; say.textContent = 'And there it is: 5 coins'; for (const [i, c] of next.entries()) { if (!alive()) return; const el = f.put(c, 12, 80, 0.72); await sleep(30); f.go(el, slot(i), 50, K); play(c === 'silver' ? 'star' : 'card'); if (c === 'silver') el.classList.add('shine'); await sleep(200); } heap.remove(); await sleep(1900);
      }); } },
  { title: 'Helpers work for you', text: 'Before you buy, you may play one helper. The signs on the card tell you what it brings.',
    show: (st) => st.replaceChildren(h('div.st-legend', h('div.pic', { html: card('brack', 132) }), h('div.rows', [['card', 'Draw a card'], ['play', 'Play one more helper'], ['bag', 'Buy one more card'], ['coin', 'A coin for this turn']].map(([k, t]) => h('p', h('i', { html: sign(k, 30) }), t))))) },
  { title: 'Keep the turn going', text: 'Vera draws two cards and lets you play another helper. That one may bring the next. Good decks run through half of their cards in one turn.',
    show: (st, ctx) => { const say = counter(); const f = cast(st, say);
      const film = [['vera', ['brack', 'silver']], ['brack', ['hilde']], ['hilde', ['gold', 'penny', 'silver']]];
      forever(ctx, 700, async () => {
        f.box.replaceChildren(say); f.put('penny', 10, 84, 0.6, false); let hand = [['vera'], ['penny'], ['penny'], ['hut']].map(([c]) => ({ c, el: f.put(c, 50, 74, 0.8) })); let coins = 2; tick(say, coins); let line = 0;
        const lay = () => hand.forEach((x, i) => f.go(x.el, slot(i, Math.max(5, hand.length)), 74, 0.76)); await sleep(30); lay(); await sleep(900);
        for (const [i, [c, got]] of film.entries()) {
          if (!ctx.alive()) return; const me = hand.find((x) => x.c === c); hand = hand.filter((x) => x !== me); f.go(me.el, 27 + 23 * i, 30, 0.8); play('gain', i + 2); lay(); await sleep(450);
          if (c === 'brack') { coins += 1; tick(say, coins); play('coin'); }
          for (const g of got) { if (!ctx.alive()) return; const x = { c: g, el: f.put(g, 10, 84, 0.6) }; hand.push(x); await sleep(30); lay(); play('card'); await sleep(230); if (CARDS[g].kind === 'money') { coins += CARDS[g].coins; tick(say, coins); play('gain', Math.min(12, coins)); } }
          await sleep(500); line += 1;
        }
        if (ctx.alive() && line === 3) { play('star'); say.classList.add('good'); await sleep(1700); say.classList.remove('good'); }
      }); } },
  { title: 'Points are heavy', text: 'Only huts, houses and castles are points. They decide the game, but in your hand they do nothing at all.',
    show: (st) => st.replaceChildren(h('div.st-lands', ['hut', 'house', 'castle'].map((c) => h('div', h('span', { html: card(c, 92) }), h('b', String(CARDS[c].points)), h('small', CARDS[c].points === 1 ? 'point' : 'points'), h('em', 'costs ', h('i', String(CARDS[c].cost))))))) },
  { title: 'The market closes', text: 'When the last castle is sold, or any three piles are empty, the game is over. Most points win. If two are equal, the one who needed fewer turns wins.',
    show: (st, ctx) => { const n = h('b', '5'); const box = h('div.st-close', { html: card('castle', 128) }, n); st.replaceChildren(box); let k = 5; forever(ctx, 700, async () => { k = k ? k - 1 : 5; n.textContent = k ? String(k) : 'Closed!'; box.classList.toggle('over', !k); play(k ? 'coin' : 'win'); if (!k) await sleep(1700); }); } },
] };

/* ------------------------------------------------------------- the optimum */
/* The first two hands: five of ten cards, seven of them pennies. */
function firstHands(st) {
  const share = [['2 and 5', 1 / 12], ['3 and 4', 5 / 12], ['4 and 3', 5 / 12], ['5 and 2', 1 / 12]]; const got = [0, 0, 0, 0]; const rnd = quick(Date.now());
  const hands = [h('div.st-five'), h('div.st-five')]; const bars = share.map(([t, v]) => h('div', h('span', h('i.bar'), h('i.exp', { style: { bottom: `${v * 200}%` } })), h('b', ''), h('small', t)));
  const draw = () => { const all = got.reduce((a, b) => a + b, 0); bars.forEach((el, i) => { const v = all ? got[i] / all : 0; el.querySelector('.bar').style.height = `${Math.min(100, v * 200)}%`; el.querySelector('b').textContent = all ? `${Math.round(100 * v)}%` : ''; }); note.textContent = all ? `${all.toLocaleString('en-US')} ${all === 1 ? 'shuffle' : 'shuffles'}` : 'dotted: what mathematics says'; };
  const deal = (times) => { for (let k = 0; k < times; k++) { const d = START.map((c) => [rnd(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); const a = moneyIn(d.slice(0, 5)); got[a - 2] += 1; if (k === times - 1) hands.forEach((el, i) => el.replaceChildren(...d.slice(5 * i, 5 * i + 5).sort((x) => (x === 'penny' ? -1 : 1)).map((c) => h('span', { html: card(c, 46) })), h('b', String(i ? 7 - a : a)))); } play('shake'); knock(); draw(); };
  const note = h('small.st-note', '');
  st.replaceChildren(h('div.st-lab', hands[0], hands[1], h('div.st-split', bars), h('div.st-do', h('button.kd-chip', { onclick: () => deal(1) }, icon('shuffle'), 'Shuffle'), h('button.kd-chip', { onclick: () => deal(100) }, '100 times'), note)));
  deal(1);
}

/* Seven changes to the first deck: how often does a hand reach 8 coins? */
function tinker(st) {
  const s = newGame({ seed: 1 }); const first = { penny: 7, hut: 3, silver: 0, gold: 0, hilde: 0, vera: 0 }; let n = { ...first }; let left = 7;
  const kinds = ['penny', 'hut', 'silver', 'gold', 'hilde', 'vera']; const big = h('b', ''); const avg = h('small', ''); const hist = h('div.st-hist'); const note = h('p.st-note', '');
  const tiles = kinds.map((c) => h('button.st-mix', { style: { '--tone': tone(c) }, dataset: { c }, onclick: () => { const out = c === 'penny' || c === 'hut'; if (!left || (out && !n[c])) { play('no'); return; } n[c] += out ? -1 : 1; left -= 1; play(out ? 'pop' : 'coin'); knock(); draw(); } }, h('i', { html: pic(c, 46) }), h('b', ''), h('small', c === 'penny' || c === 'hut' ? 'take out' : 'add')));
  const again = h('button.kd-chip', { onclick: () => { n = { ...first }; left = 7; play('card'); draw(); } }, icon('reset'), 'Again');
  function draw() {
    s.deck[0] = kinds.flatMap((c) => Array(n[c]).fill(c)); s.hand[0] = []; s.used[0] = []; const x = strength(s, 0, 600, 4); const top = Math.max(...x.hist); const v = Math.round(100 * x.castle);
    big.textContent = `${v}%`; avg.textContent = `of the hands reach 8 coins. Average: ${x.coins.toFixed(1)}`;
    hist.replaceChildren(...x.hist.map((y, i) => h('div', { class: i >= 8 ? 'win' : '' }, h('span', h('i', { style: { height: `${(100 * y) / top}%` } })), h('small', i === 12 ? '12+' : String(i)))));
    tiles.forEach((el, i) => { el.querySelector('b').textContent = String(n[kinds[i]]); el.classList.toggle('off', !left); });
    const stars = v >= 76 ? 3 : v >= 65 ? 2 : v >= 50 ? 1 : 0; if (!left) play(stars > 1 ? 'star' : 'pop');
    note.replaceChildren(left ? `${left} ${left === 1 ? 'change' : 'changes'} left` : h('span', h('span.st-stars', [1, 2, 3].map((k) => h('i', { class: k <= stars ? 'on' : '' }, icon('star')))), stars === 3 ? ' A thin deck beats a rich one!' : stars === 2 ? ' Good! It works with 81%.' : ' Seven Gold give 65%. Try to do better.'));
  }
  st.replaceChildren(h('div.st-lab', h('div.st-big', big, avg), hist, h('div.st-mixes', tiles), h('div.st-do', note, again))); draw();
}

/* One purchase, three cards, more and more futures: the lines calm down. */
export function ballState() {
  const s = newGame({ seed: BALL.seed }); const plans = [PLANS.book, PLANS.book];
  while (!(s.turns[0] === BALL.turn && s.turn === 0)) apply(s, step(s, plans[s.ask ? s.ask.p : s.turn]));
  for (let a = step(s, PLANS.book); a.t === 'play' || a.t === 'pick'; a = step(s, PLANS.book)) apply(s, a);
  return s;
}
export const BALL = { seed: 1, turn: 4, cards: ['vera', 'silver', 'house'] };
function settle(st, ctx) {
  const s = ballState(); const cards = BALL.cards; const COLOR = ['#1355b8', '#7a5cd6', '#0bab75']; const W = 340; const H = 190; const MOST = 1000; let salt = 1; let run = 0;
  const x = (n) => 34 + (Math.log(n / 5) / Math.log(MOST / 5)) * (W - 84); const y = (v) => 10 + (0.95 - Math.max(0.1, Math.min(0.95, v))) / 0.85 * (H - 34);
  const chart = svg('svg.kt-chart', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Share of games won after each purchase, over the number of futures' });
  for (const v of [0.2, 0.4, 0.6, 0.8]) chart.append(svg('line', { x1: 34, x2: W - 50, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: 28, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, `${Math.round(100 * v)}%`));
  for (const n of [10, 100, 1000]) chart.append(svg('text', { x: x(n), y: H - 6, 'text-anchor': 'middle', class: 'tick' }, n.toLocaleString('en-US')));
  const old = svg('g', { opacity: 0.22 }); const lines = cards.map((_, i) => svg('path', { fill: 'none', stroke: COLOR[i], 'stroke-width': 3, 'stroke-linejoin': 'round' })); const ends = cards.map((c, i) => svg('g', svg('text', { class: 'st-end', fill: COLOR[i] }, ''))); chart.append(old, ...lines, ...ends);
  const say = h('small.st-note', ''); const button = h('button.kd-chip', { onclick: () => { play('secret'); knock(); start(); } }, icon('eye'), 'Look again');
  st.replaceChildren(h('div.st-lab', h('div.st-three', cards.map((c, i) => h('span', { style: { '--c': COLOR[i] } }, h('i', { html: pic(c, 44) }), h('b', CARDS[c].name)))), chart, h('div.st-do', button, say)));
  function start() {
    lines.forEach((l) => { if (l.getAttribute('d')) { const c = l.cloneNode(); c.setAttribute('stroke-width', 1.5); old.append(c); } l.setAttribute('d', ''); });
    const sum = cards.map(() => 0); const d = cards.map(() => ''); let n = 0; const me = ++run; salt += 1;
    const frame = () => {
      if (!ctx.alive() || me !== run) return; const k = n < 40 ? 1 : n < 200 ? 4 : 12;
      look(s, 0, cards, { from: n, k, salt }).forEach((r, i) => { sum[i] += r.win; }); n += k;
      if (n >= 5) cards.forEach((c, i) => { const v = sum[i] / n; d[i] += `${d[i] ? 'L' : 'M'}${x(n).toFixed(1)} ${y(v).toFixed(1)}`; lines[i].setAttribute('d', d[i]); const t = ends[i].firstChild; t.setAttribute('x', x(n) + 6); t.setAttribute('y', y(v) + 4); t.textContent = `${Math.round(100 * v)}%`; });
      say.textContent = `${n.toLocaleString('en-US')} futures per card`; if (n < MOST) requestAnimationFrame(frame); else play('star');
    };
    frame();
  }
  start();
}

const BEST = { id: 'best', label: 'The optimum', icon: 'target', steps: [
  { title: 'Your first two hands', text: 'Ten cards make exactly two hands, with seven coins between them. Mostly 3 and 4, in one of twelve games 2 and 5. Only 5 coins buy a helper like Vera right away.', show: firstHands },
  { title: 'Eight coins from five cards', text: 'A castle costs 8. That is 1.6 coins per card, and a penny brings only one. Change seven cards: how often can you reach a castle?', show: tinker },
  { title: 'Every helper once?', text: 'All helpers look useful. One computer buys as many different ones as it can. The other ignores them all and buys only silver, gold and castles.',
    show: race({ ask: 'Who wins more often?', a: { name: 'All the helpers', html: face('squirrel', 'glad', 60) }, b: { name: 'Only money', html: pic('gold', 72) }, job: { game: 'stapel', a: 'crowd', b: 'money' }, games: 200, long: { games: 6000, share: 0.28 }, after: 'One helper per turn: the others only fill your hand.' }) },
  { title: 'The short list', text: 'Gold first. Then a few Veras, who never cost you a turn, one or two each of Brack and Rocco, and silver. Our computer tried thousands of lists, and this one won.',
    show: race({ ask: 'And against only money?', a: { name: 'The short list', note: 'Gold, Vera, Brack, Rocco, Silver', html: face('owl', 'glad', 60) }, b: { name: 'Only money', note: 'Gold and Silver', html: pic('gold', 72) }, job: { game: 'stapel', a: 'book', b: 'money' }, games: 200, long: { games: 6000, share: 0.869 }, after: 'Few helpers, but the right ones.' }) },
  { title: 'When do you turn green?', text: 'Houses are points, but they clog your hands. Buy them too early and your deck starves. Buy them too late and the points are gone.',
    show: choice({ ask: 'When does the best player start to buy houses?', max: 60, show: (v) => `${Math.round(v)}%`,
      options: [['Right away', '5 castles left', 3.8], ['In the middle', '3 castles left', 51.8], ['At the very end', '1 castle left', 44.4], ['Never', 'only castles', 39.5]].map(([name, note, value]) => ({ name, note, value, el: h('span.st-left', { html: pic(name === 'Never' ? 'castle' : 'house', 50) }) })),
      right: 'Half of the castles gone: that is the moment. The bars show games won against our best list.', wrong: 'The bars show games won against our best list. Half of the castles gone: that is the moment.' }) },
  { title: 'The crystal ball', text: 'Buy a card, play the game to its end, count the wins. Ten futures are gossip, a thousand are knowledge. With 50 futures per card, the ball lost to our short list. With 200, it won 57% of 800 games.', show: settle },
  { title: 'Now you', text: 'Twenty moments from real games. What do you buy? We looked into thousands of futures for every answer.',
    show: (st) => st.replaceChildren(h('div.kz-now', h('span', { html: face('owl', 'glad', 130) }), h('div.kz-stars', [1, 2, 3].map(() => h('i.on', icon('star')))))) },
], extra: { label: 'To the puzzles', on: () => go('/stapel?go=puzzle') } };

export function openShopGuide(start = 'rules') { openGuide({ title: 'How to play Stapel', tracks: [RULES, BEST], start, cls: 'stapel' }); }

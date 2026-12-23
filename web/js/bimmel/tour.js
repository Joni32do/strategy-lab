/* Bimmel explained. Rules: a short film on the real map. The optimum: bets
 * on races between two ways to play, and a net you can cut to pieces.
 * Numbers: node scripts/bimmel_lab.mjs duel <a> vera 3000. */

import { h, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { openGuide } from '../ui/guide.js';
import { go } from '../router.js';
import { SEAT_COLOR, face } from '../kiesel/art.js';
import { race } from '../table/race.js';
import { LINE, PAY, cityId, pathTo, ways } from './map.js';
import { longest } from './engine.js';
import { net } from './brain.js';
import { PAINT, card, mini, wagon } from './art.js';
import { RailMap, fit } from './board.js';

const len = (l) => LINE[l].len;
const lineOf = (a, b) => { const x = cityId(a); const y = cityId(b); return LINE.findIndex((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x)); };
const way = (a, b) => pathTo(ways(cityId(a), len).via, cityId(a), cityId(b));
const YOU = SEAT_COLOR.you;

/** A map in the stage of the guide. Returns [map, cleanup]. */
function onMap(stage, { onTap = null, below = null } = {}) {
  const map = new RailMap({ onTap }); const box = h('div.bi-film', map.el);
  stage.replaceChildren(box, ...(below ? [below] : []));
  const eye = new ResizeObserver(() => fit(box, map)); eye.observe(box);
  return [map, () => eye.disconnect()];
}
const forever = (ctx, ms, fn) => { (async () => { while (ctx.alive()) { await fn(); await sleep(ms); } })(); };
const wipe = (map) => LINE.forEach((_, l) => map.set(l, null));

const RULES = { id: 'rules', label: 'Rules', icon: 'book', more: 'The optimum', steps: [
  { title: 'Trains need tickets', text: 'Every ticket names two cities. Join them with your own lines and its points are yours. If you do not make it, you lose them.',
    show: (st, ctx) => { const [map, off] = onMap(st); map.spot('want', [cityId('Hamburg'), cityId('Stuttgart')]); const list = way('Hamburg', 'Stuttgart');
      forever(ctx, 1200, async () => { wipe(map); await sleep(500); for (const l of list) { if (!ctx.alive()) return; await map.lay(l, YOU, { gap: 110, alive: ctx.alive }); await sleep(120); } if (!ctx.alive()) return; play('whistle'); await map.train(list, cityId('Hamburg'), { color: YOU }); });
      return off; } },
  { title: 'Take two cards ...', text: 'You do one thing per turn. The first choice: take two wagon cards, from the open ones or blind from the pile.',
    show: (st, ctx) => { const hand = Array(7).fill(0); hand[1] = 1; const market = h('div.bi-shelf'); const row = h('div.bi-shelf.hand'); const deck = [1, 4, 0, 6, 1, 3, 2, 5, 1, 4, 0, 3]; let at = 5; const open = deck.slice(0, 5);
      const draw = () => { market.replaceChildren(...open.map((c) => h('span', { html: card(c, 60) })), h('span', { html: card(-1, 60) })); row.replaceChildren(...hand.map((n, c) => h('span', { class: n ? '' : 'none', html: card(c, 42) }, h('b', String(n))))); };
      draw(); st.replaceChildren(h('div.bi-table', market, icon('chevron-down'), row));
      forever(ctx, 700, async () => { for (const i of [0, 4]) { await sleep(800); if (!ctx.alive()) return; const c = open[i]; market.children[i].classList.add('taken'); play('card'); await sleep(380); if (!ctx.alive()) return; hand[c] += 1; if (hand[c] > 4) hand[c] = 1; open[i] = deck[at++ % deck.length]; draw(); row.children[c].classList.add('lands'); play('gain', hand[c]); } }); } },
  { title: '... or build a line', text: 'A line costs as many cards of its color as it has fields. Gray lines take any color, as long as all cards match.',
    show: (st, ctx) => { const pay = h('div.bi-payrow'); const [map, off] = onMap(st, { below: pay }); const show = [[lineOf('Hamburg', 'Rostock'), 1], [lineOf('Hamburg', 'Magdeburg'), 5], [lineOf('Stuttgart', 'München'), 5]]; let i = 0;
      forever(ctx, 900, async () => { const [l, c] = show[i++ % show.length]; wipe(map); map.mark('sel', [l]); pay.replaceChildren(...Array.from({ length: len(l) }, () => h('span', { html: card(c, 54) }))); await sleep(1100); if (!ctx.alive()) return; for (const el of pay.children) el.classList.add('taken'); await map.lay(l, YOU, { gap: 130, alive: ctx.alive }); map.mark('sel', []); if (ctx.alive()) play('coin'); });
      return off; } },
  { title: 'The golden locomotive', text: 'It fits every color. But if you take it from the open cards, it uses up both of your picks.',
    show: (st) => st.replaceChildren(h('div.bi-table', h('div.bi-eq', h('span', { html: card(4, 66) }), h('b', '+'), h('span', { html: card(4, 66) }), h('b', '+'), h('span.shine', { html: card(6, 66) })), h('div.bi-eq', h('b', '='), h('svg-box', { html: `<svg viewBox="-130 -20 260 40" width="250" height="39">${[-86, 0, 86].map((x) => `<g transform="translate(${x} 0)">${wagon(80, PAINT[4])}</g>`).join('')}</svg>` })))) },
  { title: 'Long lines pay', text: 'One wagon earns one point. Five wagons in one line earn ten. That is worth a detour, and worth collecting for.',
    show: (st) => st.replaceChildren(h('div.bi-bars', [1, 2, 3, 4, 5].map((n) => h('div', h('span', { html: `<svg viewBox="0 -14 ${n * 40} 28" width="${n * 32}" height="22">${Array.from({ length: n }, (_, i) => `<g transform="translate(${20 + i * 40} 0)">${wagon(35, YOU)}</g>`).join('')}</svg>` }), h('b', String(PAY[n])), h('small', PAY[n] === 1 ? 'point' : 'points'))))) },
  { title: '... or take new tickets', text: 'The third choice: look at three more tickets and keep at least one. Careful: what is unfinished at the end costs its points.',
    show: (st, ctx) => { const all = [['Köln', 'Dresden', 9], ['Kiel', 'Erfurt', 7], ['Frankfurt', 'Freiburg', 4]].map(([a, b, n]) => h('div.bi-ticket', h('span', { html: mini({ dash: [cityId(a), cityId(b)], dots: [[cityId(a), '#e2453c'], [cityId(b), '#1355b8']], line: LINE, w: 74 }) }), h('b', a), h('b', b), h('i', String(n)))); st.replaceChildren(h('div.bi-cards.film', all)); let i = 0;
      forever(ctx, 900, async () => { all.forEach((el, k) => el.classList.toggle('on', k === i % 3)); play('pop'); i += 1; }); } },
  { title: 'The last round', text: 'When somebody has two wagons or fewer left, everyone gets one more turn. Then all tickets are opened. The longest line without a gap earns 8 extra points.',
    show: (st, ctx) => { const [map, off] = onMap(st); const own = Array(LINE.length).fill(-1); const put = (p, list) => list.forEach((l) => { if (own[l] < 0) own[l] = p; }); put(0, way('Kiel', 'München')); put(1, way('Berlin', 'Regensburg')); put(1, [lineOf('Berlin', 'Rostock')]); put(2, way('Essen', 'Freiburg')); put(2, [lineOf('Emden', 'Münster')]);
      own.forEach((p, l) => { if (p >= 0) map.set(l, [YOU, SEAT_COLOR.pip, SEAT_COLOR.brack][p]); }); const best = longest({ own }, 0).list; let on = false;
      forever(ctx, 900, async () => { on = !on; map.mark('sel', on ? best : []); if (on) play('star'); }); return off; } },
] };

/* The two tickets of the example: 22 wagons one by one, 14 together. */
const PAIRS = [['Kiel', 'München'], ['Hamburg', 'Stuttgart']].map((p) => p.map(cityId));
const pic = (kind, mood = 'glad') => face(kind, mood, 60);

const BEST = { id: 'best', label: 'The optimum', icon: 'target', steps: [
  { title: 'Two tickets, one track', text: 'Kiel to München needs 13 wagons, Hamburg to Stuttgart 9. That makes 22. Planned together, both trains run on 14.',
    show: (st, ctx) => { const note = h('div.bi-count', h('b', '0'), h('small', 'wagons')); const [map, off] = onMap(st, { below: note }); map.spot('goal', PAIRS.flat()); map.letters(PAIRS.flatMap(([a, b], i) => [[a, 'AB'[i], ['#d6382f', '#1355b8'][i]], [b, 'AB'[i], ['#d6382f', '#1355b8'][i]]]));
      const count = (n, cls = '') => { note.className = `bi-count ${cls}`; note.firstChild.textContent = String(n); };
      forever(ctx, 1500, async () => {
        wipe(map); let n = 0; count(0);
        for (const [i, [a, b]] of PAIRS.entries()) for (const l of pathTo(ways(a, len).via, a, b)) { if (!ctx.alive()) return; if (!map.color[l]) await map.lay(l, ['#d6382f', '#1355b8'][i], { gap: 45, alive: ctx.alive }); n += len(l); count(n, 'bad'); }
        await sleep(1500); if (!ctx.alive()) return; wipe(map); n = 0; count(0); play('flip'); const best = net(PAIRS, len);
        for (const l of best.lines) { if (!ctx.alive()) return; await map.lay(l, '#d99a00', { gap: 60, alive: ctx.alive }); n += len(l); count(n, 'good'); }
        if (!ctx.alive()) return; play('star'); const set = new Set(best.lines); const run = ([a, b], color) => map.train(pathTo(ways(a, (l) => (set.has(l) ? len(l) : Infinity)).via, a, b), a, { color });
        await Promise.all([run(PAIRS[0], '#d6382f'), sleep(450).then(() => ctx.alive() && run(PAIRS[1], '#1355b8'))]);
      }); return off; } },
  { title: 'Does it win games?', text: 'Two computers with the same cards and the same luck. One plans all its tickets as one net, the other joins them one after the other.',
    show: race({ ask: 'Who wins more often?', a: { name: 'One by one', html: pic('hedgehog') }, b: { name: 'All together', html: pic('owl') }, job: { game: 'bimmel', a: 'alone', b: 'vera' }, games: 60, long: LONG('alone') }) },
  { title: 'Short way or long lines?', text: 'One computer takes the shortest way to everything. The other makes detours if they lead over long lines. Place your bet!',
    show: race({ ask: 'Who wins more often?', a: { name: 'Shortest way', html: pic('hedgehog') }, b: { name: 'Long lines', html: pic('owl') }, job: { game: 'bimmel', a: 'short', b: 'vera' }, games: 60, long: LONG('short'), after: 'Few things on this map count as much.' }) },
  { title: 'More and more tickets?', text: 'Your tickets are done. One computer takes new ones, again and again. The other stops and builds long lines until the end.',
    show: race({ ask: 'Who wins more often?', a: { name: 'New tickets', html: pic('squirrel') }, b: { name: 'Enough is enough', html: pic('owl') }, job: { game: 'bimmel', a: 'greedy', b: 'vera' }, games: 60, long: LONG('greedy'), after: 'An unfinished ticket costs you twice: its points, and the wagons.' }) },
  { title: 'Three tricks that did nothing', text: 'Many people swear by them, so we tested them, too. 10,000 games each, against the same computer without the trick. Close to 50% means: it does not matter.',
    show: (st) => st.replaceChildren(h('div.bi-myths', [['three', 'Keep all three tickets', 'cards'], ['late', 'Hide your cards and build late', 'eye'], ['first', 'Build the bottleneck first', 'lock']].map(([id, text, ic]) => { const v = 100 * LONG(id).share; return h('div', icon(ic), h('span', h('b', text), h('span.track', h('i', { style: { width: `${v}%` } }), h('u'))), h('strong', `${Math.round(v)}%`)); }))) },
  { title: 'Cut her net', text: 'This is what Vera sees: the shortest net for three tickets. Tap a golden line and Rocco takes it. Where does it hurt most?',
    show: (st) => { const pairs = [['Kiel', 'München'], ['Hamburg', 'Stuttgart'], ['Berlin', 'Köln']].map((p) => p.map(cityId)); const cut = new Set(); let best = null; let was = 0;
      const note = h('div.bi-count.good', h('b', ''), h('small', '')); const again = h('button.kd-chip', { onclick: () => { play('card'); for (const l of cut) map.set(l, null); cut.clear(); was = 0; draw(); } }, icon('reset'), 'Again');
      const [map, off] = onMap(st, { below: h('div.bi-under', note, again), onTap: (l) => { if (l < 0 || cut.has(l) || !best) return; knock(); cut.add(l); map.lay(l, SEAT_COLOR.rocco, { gap: 60 }); draw(); } });
      map.letters(pairs.flatMap(([a, b], i) => [[a, 'ABC'[i], ['#d6382f', '#1355b8', '#23804a'][i]], [b, 'ABC'[i], ['#d6382f', '#1355b8', '#23804a'][i]]]));
      function draw() { best = net(pairs, (l) => (cut.has(l) ? Infinity : len(l))); map.mark('gold', best ? best.lines : []); const d = best ? best.cost - was : 0; note.firstChild.textContent = best ? String(best.cost) : 'Cut!'; note.lastChild.textContent = !best ? 'no net is left' : was && d ? `wagons, ${d} more` : was ? 'wagons, no harm done' : 'wagons'; note.className = `bi-count ${best && d < 3 ? 'good' : 'bad'}`; if (was) play(d > 2 || !best ? 'ouch' : 'pop'); if (best) was = best.cost; }
      draw(); return off; } },
  { title: 'Now you', text: 'Your own net, no rivals, no luck: join the cities with as few wagons as you can. We know the best answer for every puzzle.',
    show: (st) => st.replaceChildren(h('div.kz-now', h('span', { html: face('owl', 'glad', 130) }), h('div.kz-stars', [1, 2, 3].map(() => h('i.on', icon('star')))))) },
], extra: { label: 'To the puzzles', on: () => go('/bimmel?go=puzzle') } };

/* Measured with two players: how often the named way wins against Vera's. */
function LONG(id) { const [games, share] = { alone: [3000, 0.435], short: [3000, 0.327], greedy: [3000, 0.346], three: [10000, 0.496], late: [10000, 0.493], first: [10000, 0.506] }[id]; return { games, share }; }

export function openRailGuide(start = 'rules') { openGuide({ title: 'How to play Bimmel', tracks: [RULES, BEST], start, cls: 'bimmel' }); }

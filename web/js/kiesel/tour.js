/* The rules of Kiesel on a real island, one picture at a time, and a second
 * track: what a computer sees. The scenes are engine states, so they can
 * never show something the rules do not allow. */

import { h, sleep } from '../dom.js';
import { play } from '../fx/sound.js';
import { openGuide } from '../ui/guide.js';
import { COST, RES, apply, newGame, nodeDots, pips } from './engine.js';
import { NODE_EDGES, NODE_NEXT, NODE_TILES, NODES } from './geo.js';
import { chances, bestPlan, openingWorth, bestFirstRoad } from './brain.js';
import { CARD_INFO, SEAT_COLOR, cardArt, cardIcon, die, face, pebbleIcon, resIcon, roadIcon, townIcon, villageIcon, youFace } from './art.js';
import { Board, nodeAt, tileAt } from './board.js';
import { discover } from '../secrets/found.js';

const COLORS = [SEAT_COLOR.you, SEAT_COLOR.pip, SEAT_COLOR.brack];

/* A small game that has just begun: everybody has two villages. */
function scene() {
  const s = newGame({ players: 3, goal: 7, seed: 20, first: 0 });
  while (s.phase === 'village0' || s.phase === 'road0') {
    if (s.phase === 'village0') {
      let best = 0; let top = -1;
      for (let n = 0; n < NODES; n++) if (!s.shut[n]) { const v = openingWorth(s, s.turn, n); if (v > top) { top = v; best = n; } }
      apply(s, { t: 'village', n: best });
    } else apply(s, { t: 'road', e: bestFirstRoad(s, s.turn, s.last) });
  }
  s.hand = s.hand.map(() => [2, 2, 1, 1, 0]);
  return s;
}

const pic = (html, cls = '') => h('span', { class: cls, html });
const cost = (what) => h('span.gc', COST[what].flatMap((k, r) => Array.from({ length: k }, () => pic(resIcon(r, 28)))));

function island(stage, s, colors = COLORS) {
  const b = new Board(s.isle, colors);
  b.draw(s, { fresh: false });
  stage.replaceChildren(h('div.guide-sea', b.el));
  return b;
}

export function rulesTour() {
  const s = scene();
  const mine = s.bld.map((b, n) => (b === 1 ? n : -1)).filter((n) => n >= 0);
  const home = mine.sort((a, b) => nodeDots(s, b) - nodeDots(s, a))[0];
  const tiles = NODE_TILES[home].filter((t) => s.isle.num[t]);
  const lucky = [...tiles].sort((a, b) => pips(s.isle.num[b]) - pips(s.isle.num[a]))[0];
  const town = structuredClone(s); town.bld[home] = 9;
  const fly = async (stage, b, t, n, count) => {
    const box = stage.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const from = b.toScreen(tileAt(t)); const to = b.toScreen(nodeAt(n));
      const el = h('div.guide-fly', { html: resIcon(s.isle.res[t], 40), style: { left: `${from.x - box.left - 20}px`, top: `${from.y - box.top - 20}px` } });
      stage.append(el);
      el.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'translateY(-26px) scale(1.2)', opacity: 1, offset: 0.35 }, { transform: `translate(${to.x - from.x}px,${to.y - from.y - 26}px) scale(1)`, opacity: 1, offset: 0.8 }, { transform: `translate(${to.x - from.x}px,${to.y - from.y - 40}px) scale(.8)`, opacity: 0 }], { duration: 1300, delay: i * 180, fill: 'both' }).finished.then(() => el.remove(), () => null);
      setTimeout(() => play('gain', i), 800 + i * 180);
    }
  };
  const rollScene = (stage, ctx, state, count) => {
    const b = island(stage, state);
    const num = s.isle.num[lucky];
    const d = num - 6 > 0 ? [6, num - 6] : [num - 1, 1];
    const dice = h('div.guide-dice', pic(die(d[0], 54)), pic(die(d[1], 54)));
    stage.append(dice);
    (async () => { while (ctx.alive()) { dice.classList.remove('go'); void dice.offsetWidth; dice.classList.add('go'); await sleep(650); if (!ctx.alive()) return; b.hit(num); fly(stage, b, lucky, home, count); await sleep(2700); } })();
  };
  const steps = [
    { title: 'You live on corners', text: 'A village touches up to three pieces of land. Each one can pay you a card.',
      show: (st) => { const b = island(st, s); b.spotlight([{ n: home }, ...tiles.map((t) => ({ t }))]); } },
    { title: 'The dice decide who earns', text: 'Two dice every turn, for everybody. If your number comes, you get a card from that land. More dots, more often.',
      show: (st, ctx) => rollScene(st, ctx, s, 1) },
    { title: 'A town earns double', text: 'Turn a village into a town and the same land pays two cards.',
      show: (st, ctx) => rollScene(st, ctx, town, 2) },
    { title: 'Cards become buildings', text: 'Tap what you want to build. If something is missing, the game shows you how to get it.',
      show: (st) => st.replaceChildren(h('div.guide-costs',
        h('div', pic(roadIcon(COLORS[0], 46)), h('b', 'Road'), cost('road'), h('em', 'leads on')),
        h('div', pic(villageIcon(COLORS[0], 52)), h('b', 'Village'), cost('village'), h('em', '1 point')),
        h('div', pic(townIcon(COLORS[0], 56)), h('b', 'Town'), cost('town'), h('em', '2 points')),
        h('div', pic(cardIcon(48)), h('b', 'Card'), cost('card'), h('em', 'a surprise')))) },
    { title: 'Keep your distance', text: 'New villages need one of your roads, and an empty corner on every side.',
      show: (st) => { const b = island(st, s); const free = Array.from({ length: NODES }, (_, n) => n).filter((n) => !s.shut[n]); b.spots('village', free, '#fff'); b.notes([...NODE_NEXT[home].map((n) => ({ n, text: '×', tone: 'no' }))]); b.spotlight(NODE_EDGES[home].filter((e) => s.road[e] === 0).map((e) => ({ e }))); } },
    { title: 'Seven: the magpie', text: 'It lands where you want, blocks that land, and steals a card there. Whoever holds more than 7 cards loses half.',
      show: (st, ctx) => { const b = island(st, s); (async () => { const spots = [tiles[0], s.bird, tiles[1] ?? tiles[0]]; let i = 0; while (ctx.alive()) { b.setBird(spots[i % spots.length]); if (i) play('wings'); i += 1; await sleep(1900); } })(); } },
    { title: 'Trade', text: 'Ask your neighbors, watch their faces, haggle. At a dock you swap 2 or 3 for 1. No cards from a roll? You get a pebble, and three pebbles buy any card.',
      show: (st) => st.replaceChildren(h('div.guide-trade', h('div.row', pic(youFace(84)), h('span.arrows', pic(resIcon(2, 46)), '⇄', pic(resIcon(4, 46))), pic(face('squirrel', 'glad', 84))), h('div.row', pic(resIcon(3, 40)), pic(resIcon(3, 40)), h('b', '→'), pic(resIcon(0, 40)), h('em', 'at a grain dock')), h('div.row', pic(pebbleIcon(40)), pic(pebbleIcon(40)), pic(pebbleIcon(40)), h('b', '→'), h('em', 'any card')))) },
    { title: 'First to 7 points wins', text: 'In the long game it is 10.',
      show: (st) => st.replaceChildren(h('div.guide-points', [[villageIcon(COLORS[0], 48), 'Village', '1'], [townIcon(COLORS[0], 54), 'Town', '2'], [roadIcon(COLORS[0], 46), 'Longest road, from 5 on', '2'], [cardArt(0, 54), 'Most scarecrows, from 3 on', '2'], [cardArt(4, 54), 'Lighthouse, hidden', '1']].map(([p, name, k]) => h('div', pic(p), h('b', name), h('strong', k))))) },
  ];
  return { id: 'rules', label: 'Rules', icon: 'book', steps, more: 'How a computer sees it' };
}

/* The same island as a model: state, actions, chance, value. */
export function mindTour() {
  const s = scene();
  const names = ['You', 'Pip', 'Brack'];
  const c = chances(s, 0);
  const plan = bestPlan({ ...s, phase: 'main', turn: 0 }, 0);
  return { id: 'mind', label: 'Computer view', icon: 'brain', steps: [
    { title: 'A photo is enough', text: 'Who lives where, who holds what, whose turn it is. This photo is called the state. How the game got here does not matter any more.',
      show: (st) => { island(st, s); st.append(h('div.guide-tags', h('span', `${s.bld.filter(Boolean).length} villages`), h('span', `${s.road.filter((x) => x >= 0).length} roads`), h('span', `${s.hand.flat().reduce((a, b) => a + b, 0)} cards`), h('span', 'your turn'))); } },
    { title: 'Moves lead to new photos', text: 'Build, trade or pass: each move turns this photo into another one. The player to move chooses.',
      show: (st) => { const b = island(st, s); b.spots('road', s.road.map((x, e) => (x < 0 && NODES && [0].some(() => true) ? e : -1)).filter((e) => e >= 0 && touches(s, e)), COLORS[0]); } },
    { title: 'The dice choose too', text: 'After you, chance moves: eleven possible photos, each with its own probability.',
      show: (st) => st.replaceChildren(h('div.guide-chance', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((k) => h('div', { class: k === 7 ? 'seven' : '' }, h('i', { style: { height: `${(6 - Math.abs(7 - k)) * 15}%` } }), h('b', String(k)), h('small', `${6 - Math.abs(7 - k)}/36`))))) },
    { title: 'Every photo has a price tag', text: 'The chance to win from here. A computer learns to guess it by playing thousands of games against itself.',
      show: (st) => { island(st, s); st.append(h('div.guide-odds', c.map((x, p) => h('span', { style: { flexGrow: x, background: COLORS[p] } }, `${names[p]} ${Math.round(100 * x)}%`)))); } },
    { title: 'Then playing well is simple', text: 'Try every move in your head, look at the price tag, take the best. That is all Vera does.',
      show: (st) => { const b = island(st, s); const a = plan.path[0]; if (a?.t === 'road') b.spotlight([{ e: a.e }]); if (a?.n != null) b.spotlight([{ n: a.n }]); st.append(h('div.guide-owl', { html: face('owl', 'think', 92) })); discover('vera'); } },
  ] };
}
const touches = (s, e) => NODE_EDGES.some((es) => es.includes(e) && es.some((f) => s.road[f] === 0));

export function openRules(_, start = 'rules') {
  openGuide({ title: 'How to play Kiesel', tracks: [rulesTour(), mindTour()], start, cls: 'kiesel' });
}
export { CARD_INFO, RES };

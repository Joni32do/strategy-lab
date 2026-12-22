/* The end of a game: who won, the story of everybody's chances, the moments
 * that decided it, and how much of it was luck. */

import { h, local, svg } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { confetti } from '../ui/celebrate.js';
import { openPoints, points } from './engine.js';
import { discover } from '../secrets/found.js';

const YOU = 0;
const LOG = 'lab.kiesel.log';
export const gamesLog = () => local.get(LOG, []);

/** Write the result down: the lobby shows medals, the history page a list. */
function record(table) {
  const { s, game } = table;
  const log = gamesLog();
  if (log.some((x) => x.id === game.id)) return log;
  const again = log.some((x) => x.seed === game.opts.seed);
  log.unshift({
    id: game.id, at: Date.now(), won: s.winner === YOU, winner: table.ids[s.winner], rivals: game.opts.rivals, goal: s.goal,
    points: s.hand.map((_, p) => points(s, p)), rounds: s.round, seed: game.opts.seed, daily: game.daily || null, luck: +game.luck.toFixed(3),
  });
  local.set(LOG, log.slice(0, 300));
  if (again) discover('again');
  return log;
}

export async function finale(table) {
  const { s, game } = table;
  const won = s.winner === YOU;
  record(table);
  table.drawTop();
  table.shout(won ? 'You win!' : `${table.nameOf(s.winner)} wins`, won ? 'good' : 'bad');
  play(won ? 'win' : 'lose'); knock(won ? [30, 60, 30, 60, 60] : 'firm');
  if (won) { confetti(120); setTimeout(() => confetti(80), 700); }
  for (let p = 1; p < s.n; p++) table.flash(p, p === s.winner ? 'glad' : won ? 'sad' : 'calm', 9000);
  const voice = won ? 1 + Math.floor(Math.random() * (s.n - 1)) : s.winner;
  table.talk(voice, won ? 'lose' : 'win', { always: true });
  await new Promise((r) => setTimeout(r, won ? 1900 : 1700));
  if (table.dead) return;
  if (won) {
    for (const id of game.opts.rivals) discover(`head-${id}`);
    const low = Math.min(...game.story.slice(s.n * 2).map((x) => x[YOU]), 1);
    if (low < 0.12) discover('comeback');
  }
  const order = s.hand.map((_, p) => p).sort((a, b) => points(s, b) - points(s, a));
  const marks = [...game.marks].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3).sort((a, b) => a.i - b.i);
  const luck = Math.round(100 * game.luck);
  const close = () => el.remove();
  const el = h('div.kt-end', { role: 'dialog', 'aria-label': 'The end of the game' }, h('div.kt-endbox',
    h('div.kt-podium', { class: won ? 'won' : '' },
      h('span.big', { html: table.faceOf(s.winner, 'glad', 116) }),
      h('h2', won ? pick(['The island is yours!', 'You win!', 'What a finish!']) : pick([`${table.nameOf(s.winner)} takes the island`, `${table.nameOf(s.winner)} was faster`]))),
    h('div.kt-ranks', order.map((p) => h('div', { class: p === YOU ? 'you' : '' },
      h('span', { html: table.faceOf(p, p === s.winner ? 'glad' : null, 38) }), h('b', String(points(s, p))),
      points(s, p) > openPoints(s, p) && p !== YOU ? h('small', `${points(s, p) - openPoints(s, p)} hidden`) : h('small', table.nameOf(p))))),
    game.story.length > 3 ? h('section.kt-story', h('h4', 'Who was going to win?'), storyChart(table), marks.length ? h('ul', marks.map((m) => h('li',
      h('b', { class: m.d > 0 ? 'up' : 'down' }, `${m.d > 0 ? '+' : ''}${Math.round(m.d * 100)}%`), m.text))) : null) : null,
    h('div.kt-two',
      h('div', h('b', { class: luck >= 0 ? 'up' : 'down' }, `${luck > 0 ? '+' : ''}${luck}%`), h('small', luck >= 8 ? 'Luck was on your side' : luck <= -8 ? 'You had no luck at all' : 'Luck did not decide this')),
      h('div', h('b', game.moves ? `${game.same}/${game.moves}` : '-'), h('small', 'decisions as good as Vera\'s'))),
    h('div.kt-endbtns',
      h('button.kt-btn.go.wide', { onclick: () => { play('tap'); close(); table.onAgain({ fresh: true }); } }, 'New island'),
      h('button.kt-btn', { onclick: () => { play('tap'); close(); table.onAgain({ same: true }); } }, icon('reset'), 'Same island'),
      h('button.kt-btn', { onclick: () => { play('tap'); close(); table.onExit(); } }, icon('home'), 'Home'))));
  table.root.append(el);
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* Win chances of everybody, turn by turn. Faces name the lines; drag over the
 * chart to read any moment. */
export function storyChart(table) {
  const { game, colors } = table;
  const data = game.story;
  const n = data[0].length;
  const W = 340; const H = 168; const L = 36; const R = 40; const T = 10; const B = 16;
  const x = (i) => L + (i / Math.max(1, data.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - v) * (H - T - B);
  const path = (p) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[p]).toFixed(1)}`).join('');
  const el = svg('svg.kt-chart', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Win chances over ${data.length} turns. You started at ${Math.round(100 * data[0][YOU])} percent and ended at ${Math.round(100 * data[data.length - 1][YOU])} percent.` });
  for (const v of [0, 0.5, 1]) {
    el.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, `${v * 100}%`));
  }
  for (let p = n - 1; p >= 0; p--) el.append(svg('path', { d: path(p), fill: 'none', stroke: colors[p], 'stroke-width': p === YOU ? 3.5 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  // Faces at the line ends, moved apart where they would overlap.
  const ends = Array.from({ length: n }, (_, p) => ({ p, y0: y(data[data.length - 1][p]) })).sort((a, b) => a.y0 - b.y0);
  let last = -99;
  for (const e of ends) { e.y = Math.max(e.y0, last + 25); last = e.y; }
  const over = last - (H - 12);
  if (over > 0) { let cap = H - 12; for (const e of [...ends].reverse()) { e.y = Math.min(e.y, cap); cap = e.y - 25; } }
  for (const e of ends) {
    if (Math.abs(e.y - e.y0) > 3) el.append(svg('line', { x1: W - R, y1: e.y0, x2: W - R + 10, y2: e.y, stroke: colors[e.p], 'stroke-width': 1 }));
    el.append(svg('g', { transform: `translate(${W - R + 9} ${e.y - 12})`, html: table.faceOf(e.p, null, 24) }));
  }
  const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const dots = Array.from({ length: n }, (_, p) => svg('circle', { r: 4.5, fill: colors[p], class: 'dot', visibility: 'hidden' }));
  el.append(cross, ...dots);
  const tip = h('div.kt-tip', { hidden: true });
  const box = h('div.kt-chartbox', el, tip);
  const at = (e) => {
    const r = el.getBoundingClientRect();
    const i = Math.max(0, Math.min(data.length - 1, Math.round((((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (data.length - 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    dots.forEach((d, p) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(data[i][p])); d.setAttribute('visibility', 'visible'); });
    tip.hidden = false;
    tip.replaceChildren(h('b', `Turn ${i + 1}`), ...data[i].map((v, p) => h('span', h('i', { style: { background: colors[p] } }), `${table.nameOf(p)} ${Math.round(v * 100)}%`)));
    tip.style.left = `${Math.min(68, Math.max(8, (x(i) / W) * 100))}%`;
  };
  const off = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); };
  el.addEventListener('pointermove', at); el.addEventListener('pointerdown', at);
  el.addEventListener('pointerleave', off);
  return box;
}

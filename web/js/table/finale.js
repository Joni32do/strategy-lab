/* The end of a game: the winner jumps, the ranks, the story as a line chart,
 * two facts, and what to do next. Used by all tables of our own games. */

import { h, local, svg } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { confetti } from '../ui/celebrate.js';
import { YOU, gamesLog } from './stage.js';

export const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

/** Write the result down: lobby, history page and medals read it.
 * Returns true if this seed was played before. */
export function record(table, entry) {
  const { s, game, id } = table;
  const log = gamesLog(id);
  if (log.some((x) => x.id === game.id)) return false;
  const again = log.some((x) => x.seed === game.opts.seed);
  log.unshift({ id: game.id, at: Date.now(), won: s.winner === YOU, winner: table.ids[s.winner] ?? 'nobody', rivals: game.opts.rivals, seed: game.opts.seed, daily: game.daily || null, ...entry });
  local.set(`lab.${id}.log`, log.slice(0, 300));
  return again;
}

/** Cheers or a sigh, faces, a last word. Resolves when it is time for the box. */
export async function applause(table, { won, winner }) {
  const { s } = table;
  table.shout(won ? 'You win!' : winner < 0 ? 'A draw!' : `${table.nameOf(winner)} wins`, won ? 'good' : 'bad');
  play(won ? 'win' : 'lose'); knock(won ? [30, 60, 30, 60, 60] : 'firm');
  if (won) { confetti(120); setTimeout(() => confetti(80), 700); }
  for (let p = 1; p < s.n; p++) table.flash(p, p === winner ? 'glad' : won ? 'sad' : 'calm', 9000);
  const voice = won || winner < 0 ? 1 + Math.floor(Math.random() * (s.n - 1)) : winner;
  table.talk(voice, won ? 'lose' : 'win', { always: true });
  await new Promise((r) => setTimeout(r, won ? 1900 : 1700));
  return !table.dead;
}

/** The box itself. ranks: [{p, points, note}], facts: [[big, small, tone]],
 * middle: elements between, again: labels of the two buttons. */
export function endBox(table, { won, winner, title, ranks, middle = [], facts = [], again = ['New game', 'Same again'] }) {
  const close = () => el.remove();
  const el = h('div.kt-end', { role: 'dialog', 'aria-label': 'The end of the game' }, h('div.kt-endbox',
    h('div.kt-podium', { class: won ? 'won' : '' },
      h('span.big', { html: table.faceOf(winner < 0 ? YOU : winner, 'glad', 116) }), h('h2', title)),
    h('div.kt-ranks', ranks.map(({ p, points, note }) => h('div', { class: p === YOU ? 'you' : '' },
      h('span', { html: table.faceOf(p, p === winner ? 'glad' : null, 38) }), h('b', String(points)), h('small', note || table.nameOf(p))))),
    middle,
    facts.length ? h('div.kt-two', facts.map(([big, small, tone]) => h('div', h('b', { class: tone || '' }, big), h('small', small)))) : null,
    h('div.kt-endbtns',
      h('button.kt-btn.go.wide', { onclick: () => { play('tap'); close(); table.onAgain({ fresh: true }); } }, again[0]),
      h('button.kt-btn', { onclick: () => { play('tap'); close(); table.onAgain({ same: true }); } }, icon('reset'), again[1]),
      h('button.kt-btn', { onclick: () => { play('tap'); close(); table.onExit(); } }, icon('home'), 'Home'))));
  table.root.append(el);
  return el;
}

/* One line per player over the whole game. Faces name the lines; drag over
 * the chart to read any moment. data: one row per step, one value per player. */
export function lineChart({ data, colors, faceOf, nameOf, max = 1, ticks = [0, 0.5, 1], show = (v) => `${Math.round(v * 100)}%`, step = 'Turn', label = '' }) {
  const n = data[0].length;
  const W = 340; const H = 168; const L = 36; const R = 40; const T = 10; const B = 16;
  const low = Math.min(0, ticks[0]);
  const x = (i) => L + (i / Math.max(1, data.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - low) / (max - low)) * (H - T - B);
  const path = (p) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[p]).toFixed(1)}`).join('');
  const el = svg('svg.kt-chart', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
  for (const v of ticks) {
    el.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, show(v)));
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
    el.append(svg('g', { transform: `translate(${W - R + 9} ${e.y - 12})`, html: faceOf(e.p, null, 24) }));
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
    tip.replaceChildren(h('b', `${step} ${i + 1}`), ...data[i].map((v, p) => h('span', h('i', { style: { background: colors[p] } }), `${nameOf(p)} ${show(v)}`)));
    tip.style.left = `${Math.min(68, Math.max(8, (x(i) / W) * 100))}%`;
  };
  const off = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); };
  el.addEventListener('pointermove', at); el.addEventListener('pointerdown', at);
  el.addEventListener('pointerleave', off);
  return box;
}

/** Points over time, with round numbers on the axis. */
export function pointsChart(table, data) {
  const top = Math.max(10, ...data.flat()); const low = Math.min(0, ...data.flat());
  const step = [5, 10, 20, 25, 50, 100, 200].find((k) => top / k <= 3.2) || 500;
  const ticks = []; for (let v = low < 0 ? -step : 0; v < top + step; v += step) { ticks.push(v); if (v >= top) break; }
  return lineChart({
    data, colors: table.colors, faceOf: (...a) => table.faceOf(...a), nameOf: (p) => table.nameOf(p), max: ticks[ticks.length - 1], ticks, show: (v) => String(Math.round(v)), step: 'Turn',
    label: `Points over ${data.length} turns. At the end: ${data[data.length - 1].map((v, p) => `${table.nameOf(p)} ${v}`).join(', ')}.`,
  });
}

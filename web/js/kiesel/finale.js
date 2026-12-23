/* The end of a game: who won, the story of everybody's chances, the moments
 * that decided it, and how much of it was luck. */

import { h } from '../dom.js';
import { openPoints, points } from './engine.js';
import { discover } from '../secrets/found.js';
import { YOU, gamesLog as log } from '../table/stage.js';
import { applause, endBox, lineChart, pickOne, record } from '../table/finale.js';

export const gamesLog = () => log('kiesel');

export async function finale(table) {
  const { s, game } = table;
  const won = s.winner === YOU;
  if (record(table, { goal: s.goal, points: s.hand.map((_, p) => points(s, p)), rounds: s.round, luck: +game.luck.toFixed(3) })) discover('again');
  table.drawTop();
  if (!await applause(table, { won, winner: s.winner })) return;
  if (won) {
    for (const id of game.opts.rivals) discover(`head-${id}`);
    const low = Math.min(...game.story.slice(s.n * 2).map((x) => x[YOU]), 1);
    if (low < 0.12) discover('comeback');
  }
  const order = s.hand.map((_, p) => p).sort((a, b) => points(s, b) - points(s, a));
  const marks = [...game.marks].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3).sort((a, b) => a.i - b.i);
  const luck = Math.round(100 * game.luck);
  endBox(table, {
    won, winner: s.winner,
    title: won ? pickOne(['The island is yours!', 'You win!', 'What a finish!']) : pickOne([`${table.nameOf(s.winner)} takes the island`, `${table.nameOf(s.winner)} was faster`]),
    ranks: order.map((p) => ({ p, points: points(s, p), note: points(s, p) > openPoints(s, p) && p !== YOU ? `${points(s, p) - openPoints(s, p)} hidden` : '' })),
    middle: game.story.length > 3 ? h('section.kt-story', h('h4', 'Who was going to win?'), storyChart(table), marks.length ? h('ul', marks.map((m) => h('li',
      h('b', { class: m.d > 0 ? 'up' : 'down' }, `${m.d > 0 ? '+' : ''}${Math.round(m.d * 100)}%`), m.text))) : null) : [],
    facts: [[`${luck > 0 ? '+' : ''}${luck}%`, luck >= 8 ? 'Luck was on your side' : luck <= -8 ? 'You had no luck at all' : 'Luck did not decide this', luck >= 0 ? 'up' : 'down'],
      [game.moves ? `${game.same}/${game.moves}` : '-', 'decisions as good as Vera\'s']],
    again: ['New island', 'Same island'],
  });
}

/* Win chances of everybody, turn by turn. */
function storyChart(table) {
  const data = table.game.story;
  return lineChart({
    data, colors: table.colors, faceOf: (...a) => table.faceOf(...a), nameOf: (p) => table.nameOf(p),
    label: `Win chances over ${data.length} turns. You started at ${Math.round(100 * data[0][YOU])} percent and ended at ${Math.round(100 * data[data.length - 1][YOU])} percent.`,
  });
}

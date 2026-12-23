/* Bimmel's front door (#/bimmel). Our take on Ticket to Ride. */

import { h, sleep } from '../dom.js';
import { SEAT_COLOR } from '../kiesel/art.js';
import { makePage } from '../table/door.js';
import { LINE, TICKET, pathTo, ways } from './map.js';
import { net } from './brain.js';
import { RailMap, fit } from './board.js';
import { RAILS, RAIL_RIVALS } from './rivals.js';
import { NetTable, railPuzzle, starsNow } from './puzzle.js';
import { RailTable, freshGame } from './table.js';
import { openRailGuide } from './tour.js';

/* Trains run on a small network behind the title. */
function scene(el) {
  const map = new RailMap(); const box = h('div.bi-door', map.el); el.replaceChildren(box); let on = true;
  const eye = new ResizeObserver(() => fit(box, map)); eye.observe(box);
  const from = Math.floor(Math.random() * TICKET.length); const tours = [0, 7, 13].map((k) => TICKET[(from + k) % TICKET.length]);
  const lines = net(tours.map((t) => [t.a, t.b]), (l) => LINE[l].len).lines; const set = new Set(lines);
  for (const l of lines) map.set(l, SEAT_COLOR.you);
  (async () => { for (let i = 0; on; i++) { const t = tours[i % 3]; const [a, b] = i % 2 ? [t.b, t.a] : [t.a, t.b]; await map.train(pathTo(ways(a, (l) => (set.has(l) ? LINE[l].len : Infinity)).via, a, b), a, { color: [SEAT_COLOR.rocco, SEAT_COLOR.brack, '#d99a00'][i % 3], ms: 3000, sound: false }); await sleep(500); if (!box.isConnected) on = false; } })();
  return () => { on = false; eye.disconnect(); };
}

export const BIMMEL = {
  id: 'bimmel', name: 'Bimmel', after: 'Our Ticket to Ride',
  rivals: { ids: RAIL_RIVALS, tag: (id) => RAILS[id], max: 3, start: ['hilde', 'pip'] },
  defaults: {}, Table: RailTable, fresh: freshGame, scene, rules: openRailGuide,
  puzzle: {
    Table: NetTable, make: async (k) => railPuzzle(k),
    next: () => { const have = starsNow(); let k = 1; while (have[k] === 3) k += 1; return k; },
    done: () => Object.values(starsNow()).reduce((a, b) => a + b, 0),
  },
};
export const BimmelPage = makePage(BIMMEL);

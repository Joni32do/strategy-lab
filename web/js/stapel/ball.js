/* The crystal ball, in the background: plays the rest of the game out again
 * and again for every card you could buy. Cards that fall far behind are
 * dropped, so the close ones get more futures.
 * In: {s, p, list, salt, most, ms}. Out: {rows: [{c, win, lead, n, out}], n, end}. */

import { look } from './brain.js';

onmessage = ({ data: { s, p, list, salt = 1, most = 600, ms = 3500 } }) => {
  const rows = list.map((c) => ({ c, win: 0, lead: 0, n: 0, out: false })); const t0 = performance.now(); const k = 10;
  for (let from = 0; ; from += k) {
    const live = rows.filter((x) => !x.out);
    look(s, p, live.map((x) => x.c), { from, k, salt }).forEach((x, i) => { live[i].win += x.win; live[i].lead += x.lead; live[i].n += k; });
    const n = from + k; const best = Math.max(...live.map((x) => x.win / x.n));
    if (n >= 60) for (const x of live) if (best - x.win / x.n > 1.4 / Math.sqrt(n)) x.out = true;
    const end = n >= most || performance.now() - t0 > ms;
    postMessage({ rows, n, end });
    if (end) return;
  }
};

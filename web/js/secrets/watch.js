/* Secrets hidden in the Python games: called after each of your moves with
 * the game id, the answer of /api/play and your seat. */

import { discover } from './found.js';

const WATCH = {
  // Quit while you are ahead: hold with 20 or more on the table.
  pig(res, seat) {
    const log = res.log; const at = log.length - 1;
    const hold = log.findLastIndex((x) => x.p === seat && x.a === 'hold');
    if (hold < 0 || hold < at - 2) return;
    let sum = 0;
    for (let i = hold - 1; i >= 0; i--) {
      if (log[i].p === -1) sum += Number(log[i].a) || 0;
      else if (log[i].p !== seat || log[i].a === 'hold') break;
    }
    if (sum >= 20) discover('hotdice');
  },
  // Try something silly now and then: win at the slot machines.
  bandit(res) { if (res.terminal && res.outcome === 'win') discover('explore'); },
};

export function watchGame(id, res, seat) {
  try { WATCH[id]?.(res, seat); } catch { /* a secret less, no harm done */ }
}

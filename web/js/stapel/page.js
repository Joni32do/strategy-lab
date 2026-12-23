/* Stapel's front door (#/stapel). Our take on Dominion. */

import { h, sleep } from '../dom.js';
import { makePage } from '../table/door.js';
import { card, lanterns } from './art.js';
import { PEOPLE } from './cards.js';
import { SHOPPERS, SHOP_RIVALS } from './rivals.js';
import { COUNT, ShopPuzzle, shopPuzzle, starsNow } from './puzzle.js';
import { ShopTable, freshGame } from './table.js';
import { openShopGuide } from './tour.js';

/* Five cards under the lanterns; now and then one of them is swapped. */
function scene(el) {
  const now = ['gold', 'vera', 'castle', 'pip', 'hilde']; const cards = now.map((c, i) => h('span', { style: { '--i': i - 2 }, html: card(c, 110) })); let on = true;
  el.replaceChildren(h('div.st-door', h('div.st-sky', { html: lanterns(400, 9) }), h('div.st-fan', cards)));
  (async () => { while (on) { await sleep(2100); if (!on || !el.isConnected) return; const i = [0, 1, 3, 4][Math.floor(Math.random() * 4)]; const free = [...PEOPLE, 'gold', 'silver', 'house'].filter((c) => !now.includes(c)); cards[i].classList.add('away'); await sleep(260); now[i] = free[Math.floor(Math.random() * free.length)]; cards[i].innerHTML = card(now[i], 110); cards[i].classList.remove('away'); } })();
  return () => { on = false; };
}

export const STAPEL = {
  id: 'stapel', name: 'Stapel', after: 'Our Dominion',
  rivals: { ids: SHOP_RIVALS, tag: (id) => SHOPPERS[id], max: 2, start: ['hilde'] },
  seg: [['market', [['first', 'First market', 'good to learn'], ['random', 'Surprise', '495 markets']]], ['castles', [[5, 'Short', '5 castles'], [8, 'Long', '8 castles']]]],
  defaults: { market: 'first', castles: 5 }, today: () => ({ market: 'random', castles: 5 }),
  Table: ShopTable, fresh: freshGame, scene, rules: openShopGuide,
  puzzle: { Table: ShopPuzzle, make: async (k) => shopPuzzle(k), next: () => { const have = starsNow(); let k = 1; while (have[k] === 3) k += 1; return k > COUNT ? 1 : k; }, done: () => Object.values(starsNow()).reduce((a, b) => a + b, 0) },
};
export const StapelPage = makePage(STAPEL);

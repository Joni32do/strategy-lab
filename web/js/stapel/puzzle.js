/* What do you buy? A moment from a real game: your hand, your deck, the
 * market. Tap a card, and every card shows how many futures it wins. The
 * moments and their answers are in puzzles.js, judged by stapel_lab.mjs. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { CARDS } from './cards.js';
import { clone } from './engine.js';
import { PUZZLES } from './puzzles.js';
import { ShopTable } from './table.js';

const KEY = 'lab.stapel.puzzles';
export const starsNow = () => local.get(KEY, {});
export const COUNT = PUZZLES.length;
/** Three stars for the best card or one that is just as good. */
export const starsFor = (win, best) => (win >= best - 0.012 ? 3 : win >= best - 0.05 ? 2 : 1);

export function shopPuzzle(k) {
  k = 1 + (k - 1) % COUNT; const i = k - 1; const x = PUZZLES[i];
  return { v: 1, id: `buy-${k}`, opts: { rivals: [x.rival], puzzle: k, seed: i, market: 'random', castles: 5 }, s: clone(x.state), x, story: [], tips: 0, looks: 0, best: 0, chain: 0, thrown: 0 };
}

export class ShopPuzzle extends ShopTable {
  save() {}
  topBar() {
    const { puzzle } = this.game.opts;
    return h('header.kt-top', h('button.kt-round', { 'aria-label': 'Back', onclick: () => { play('tap'); this.onExit(); } }, icon('back')), h('div.kz-title', h('b', `Puzzle ${puzzle}`), h('small', `What do you buy? ${puzzle} of ${COUNT}`)), h('span.kt-round'));
  }
  async run() { this.busy = false; this.setLine(this.advice()); this.drawAll(); }
  advice() {
    const { s } = this; const coins = s.coins + this.hand.list.reduce((a, it) => a + (CARDS[it.c].kind === 'money' ? CARDS[it.c].coins : 0), 0); const left = s.pile.castle;
    return `Round ${s.turns[0] + 1}, ${coins} coins, ${left} ${left === 1 ? 'castle' : 'castles'} left. You have ${this.points(0)} points, ${this.nameOf(1)} ${this.points(1)}.`;
  }
  points(p) { const n = this.s.has[p]; return (n.hut || 0) + 3 * (n.house || 0) + 6 * (n.castle || 0) - (n.nettle || 0); }
  drawTop() { this.me.replaceChildren(h('b', String(this.points(0))), h('small', 'points')); }

  async act(a) {
    if (this.told || (a.t !== 'buy' && a.t !== 'end')) return;
    this.told = true; this.busy = true; const pick = a.t === 'buy' ? a.c : null; const { x, opts } = this.game;
    const rows = x.rows.map(([c, win]) => ({ c: c || null, win, lead: 0, n: 1, out: false })); const best = rows[0]; const mine = rows.find((r) => r.c === pick) || rows[rows.length - 1];
    const k = starsFor(mine.win, best.win); const all = starsNow(); if (k > (all[opts.puzzle] || 0)) { all[opts.puzzle] = k; local.set(KEY, all); }
    this.odds = { rows }; this.sel = pick; this.gold = best.c; this.market.classList.add('ball'); this.paint();
    play(k === 3 ? 'win' : k === 2 ? 'star' : 'pop'); knock(k === 3 ? [20, 40, 20, 40, 40] : 'light'); if (k === 3) this.sparkle(this.middle(this.tiles[best.c] || this.market), 80);
    const pct = (r) => `${Math.round(100 * r.win)} of 100`; const name = (c) => (c ? CARDS[c].name : 'Buying nothing');
    this.hand.el.hidden = true; this.line.hidden = true;
    this.rowEl.className = 'st-verdict';
    this.rowEl.replaceChildren(h('div.kz-stars', [1, 2, 3].map((i) => h('i', { class: i <= k ? 'on' : '' }, icon('star')))),
      h('p', k === 3 ? h('b', pick === best.c ? `${name(pick)} wins ${pct(best)} futures. ` : `${name(pick)} is just as good as ${name(best.c)}. `) : h('b', `${name(pick)} wins ${pct(mine)}, ${name(best.c)} ${pct(best)}. `), x.why),
      h('button.kt-btn.go', { onclick: () => { play('tap'); if (opts.puzzle < COUNT) this.onAgain({ next: true }); else this.onExit(); } }, opts.puzzle < COUNT ? 'Next puzzle' : `${Object.values(all).reduce((a, b) => a + b, 0)} of ${3 * COUNT} stars`));
  }
  drawRow() { if (!this.told) super.drawRow(); }
}

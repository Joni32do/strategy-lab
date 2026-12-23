/* Join the pairs with as few wagons as you can. Three or four tickets, the
 * whole map free, all the time in the world. The best answer is exact
 * (net() in brain.js), and it is never the one you get ticket by ticket. */

import { clear, h, local, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { discover } from '../secrets/found.js';
import { Stage, YOU } from '../table/stage.js';
import { panel } from '../table/panel.js';
import { pickOne } from '../table/finale.js';
import { shuffle } from '../table/rng.js';
import { AT, CITIES, CITY, LINE, TICKET, other, pathTo, ways } from './map.js';
import { WAGONS, sum } from './engine.js';
import { net } from './brain.js';
import { RailMap, fit } from './board.js';

const len = (l) => LINE[l].len;
export const PAIR_COLOR = ['#d6382f', '#1355b8', '#23804a', '#8a3fd6'];
const KEY = 'lab.bimmel.puzzles';
export const starsNow = () => local.get(KEY, {});

/** What you get if every pair takes its own shortest way. */
export const oneByOne = (pairs) => new Set(pairs.flatMap(([a, b]) => pathTo(ways(a, len).via, a, b)));

export function railPuzzle(k) {
  const count = k <= 3 ? 2 : k <= 10 ? 3 : 4;
  for (let seed = k * 7919 + 5; ; seed++) {
    const list = shuffle({ rng: seed }, TICKET.map((_, i) => i)).slice(0, count); const pairs = list.map((i) => [TICKET[i].a, TICKET[i].b]);
    const best = net(pairs, len); const plain = sum([...oneByOne(pairs)].map(len));
    if (plain - best.cost < (count > 2 ? 3 : 2) || best.cost > WAGONS - 1) continue;
    return { v: 1, id: `net-${k}`, opts: { rivals: [], puzzle: k, seed }, s: { n: 1, phase: 'play', turns: 0 }, pairs, best };
  }
}
export const starsFor = (cost, best) => (cost <= best ? 3 : cost <= best + 2 ? 2 : 1);

export class NetTable extends Stage {
  constructor(root, game, hooks) {
    super('bimmel', root, game, hooks);
    this.k = () => 1; this.pairs = game.pairs; this.set = new Set(); this.best = 0; this.busy = false;
    clear(root).classList.add('bimmel', 'puzzle');
    this.map = new RailMap({ onTap: (l) => this.tap(l) });
    this.sea = h('div.kt-sea', this.map.el, this.banner);
    this.pairsEl = h('div.bi-pairs'); this.actEl = h('div.kt-act');
    root.append(h('header.kt-top', h('button.kt-round', { 'aria-label': 'Back', onclick: () => { play('tap'); this.onExit(); } }, icon('back')), h('div.kz-title', h('b', `Puzzle ${game.opts.puzzle}`), h('small', 'Join the pairs, fewest wagons')), h('span.kt-round')),
      this.sea, h('footer.kt-deck', this.line, this.pairsEl, this.actEl), this.layer, this.air);
    this.sizer = new ResizeObserver(() => fit(this.sea, this.map)); this.sizer.observe(this.sea);
    this.map.letters(this.pairs.flatMap(([a, b], i) => [[a, 'ABCD'[i], PAIR_COLOR[i]], [b, 'ABCD'[i], PAIR_COLOR[i]]]));
    this.map.spot('goal', this.pairs.flat());
    this.draw();
  }
  save() {}
  stop() { this.sizer.disconnect(); this.dead = true; }
  async run() { this.setLine('Tap a line to lay it. Tap again to take it back.'); }

  joined([a, b], set = this.set) {
    const seen = new Uint8Array(CITIES); const todo = [a]; seen[a] = 1;
    while (todo.length) { const c = todo.pop(); if (c === b) return true; for (const l of AT[c]) if (set.has(l)) { const o = other(l, c); if (!seen[o]) { seen[o] = 1; todo.push(o); } } }
    return false;
  }
  get cost() { return sum([...this.set].map(len)); }

  tap(l) {
    if (l < 0 || this.busy) return;
    const was = this.pairs.map((p) => this.joined(p)); knock();
    if (this.set.has(l)) { this.set.delete(l); this.map.set(l, null); play('tap'); } else {
      if (this.cost + len(l) > WAGONS) { this.setLine(`You only have ${WAGONS} wagons. Take some back.`, 'no'); return; }
      this.set.add(l); this.map.lay(l, this.colors[YOU], { gap: 45 });
    }
    const now = this.pairs.map((p) => this.joined(p));
    if (now.some((x, i) => x && !was[i])) { setTimeout(() => play('gain', 3 + now.filter(Boolean).length * 2), 90); knock([14, 30, 26]); }
    this.setLine(now.every(Boolean) ? `All joined with ${this.cost} wagons. Is there a shorter net?` : `${this.cost} wagons so far.`);
    this.draw();
  }
  draw() {
    const now = this.pairs.map((p) => this.joined(p));
    this.pairsEl.replaceChildren(...this.pairs.map(([a, b], i) => h('span.bi-pair', { class: now[i] ? 'ok' : '', style: { '--c': PAIR_COLOR[i] } }, h('i', now[i] ? icon('check') : 'ABCD'[i]), h('b', CITY[a], h('br'), CITY[b]))));
    this.actEl.replaceChildren(h('button.kt-btn.icon', { 'aria-label': 'Take all back', disabled: !this.set.size, onclick: () => { play('card'); for (const l of this.set) this.map.set(l, null); this.set.clear(); this.setLine('All 24 wagons are back.'); this.draw(); } }, icon('undo')),
      h('button.kt-btn.go.wide', { disabled: !now.every(Boolean), onclick: () => this.solve() }, now.every(Boolean) ? `Done with ${this.cost} wagons` : `${now.filter(Boolean).length} of ${now.length} pairs joined`));
  }

  run3(set, colors) {                                   // a train for every pair, all at once
    return Promise.all(this.pairs.map(async ([a, b], i) => { await sleep(i * 260); if (this.dead) return; const w = ways(a, (l) => (set.has(l) ? len(l) : Infinity)); await this.map.train(pathTo(w.via, a, b), a, { color: colors[i], sound: i === 0 }); }));
  }
  async solve() {
    const { game } = this; const best = game.best.cost; const cost = this.cost; const k = starsFor(cost, best);
    const all = starsNow(); if (k > (all[game.opts.puzzle] || 0)) { all[game.opts.puzzle] = k; local.set(KEY, all); }
    this.busy = true; this.actEl.replaceChildren(); play('whistle');
    await this.run3(this.set, PAIR_COLOR);
    if (this.dead) return;
    this.busy = false; play(k === 3 ? 'win' : 'star'); if (k === 3) { this.sparkle(this.middle(this.sea), 100); knock([20, 40, 20, 40, 40]); discover('bi-net'); }
    this.draw();
    const p = panel(this, h('div.kz-solved', h('div.kz-stars', [1, 2, 3].map((i) => h('i', { class: i <= k ? 'on' : '' }, icon('star')))),
      h('p', k === 3 ? pickOne(['Not a single wagon less is possible.', 'Nobody can do it with fewer.']) : `Your net needs ${cost} wagons. It works with ${best}.`),
      k === 3 ? h('button.kt-btn.go', { onclick: () => { p.close(); this.onAgain({ next: true }); } }, 'Next puzzle')
        : h('div.kt-act', h('button.kt-btn', { onclick: () => { p.close(); this.reveal(); } }, 'Show me'), h('button.kt-btn.go', { onclick: () => p.close() }, 'Try again'))), { title: `${cost} wagons` });
  }
  async reveal() {
    this.busy = true; for (const l of this.set) this.map.set(l, null); this.set.clear(); this.actEl.replaceChildren();
    this.setLine(`The shortest net: ${this.game.best.cost} wagons.`);
    for (const l of this.game.best.lines) { await this.map.lay(l, '#d99a00', { gap: 60, alive: () => !this.dead }); if (this.dead) return; }
    this.actEl.replaceChildren(h('button.kt-btn.go.wide', { onclick: () => { play('tap'); this.onAgain({ next: true }); } }, 'Next puzzle'));
    this.run3(new Set(this.game.best.lines), PAIR_COLOR);
  }
}

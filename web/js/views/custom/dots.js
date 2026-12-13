/* DotsView: a Dots and Boxes board (scene part "dots", emitted by
 * strategy_lab/games/dots.py).
 *
 * Part: {n, edges: [owner per line: -1 free, -2 drawn at the start, else a
 *        seat], boxes: [owner per box, -1 open], last: line | null, live}
 *
 * Lines are numbered as in the game: the horizontal ones row by row
 * (r * n + c), then the vertical ones (n * (n + 1) + r * (n + 1) + c).
 * Every free line is a hit strip 36 px thick that plays its own number.
 * All parts are absolutely placed in percent of a square, so nothing moves
 * or resizes between moves. */

import { h } from '../../dom.js';
import { View } from '../view.js';
import { registerView } from '../registry.js';

export class DotsView extends View {
  static type = 'dots';

  render(part) {
    const n = part.n;
    const H = n * (n + 1);
    const pct = (k) => `${(k / n) * 100}%`;
    const grid = h('div.dt-grid', { style: { '--n': String(n) } });
    part.boxes.forEach((o, b) => {
      const owned = o >= 0;
      grid.append(h('div.dt-box', {
        class: owned ? 'owned' : '',
        style: { left: pct(b % n), top: pct(Math.floor(b / n)), '--own': owned ? this.color(o) : 'transparent' },
      }, owned ? h('span.dt-mark', this.initial(o)) : null));
    });
    part.edges.forEach((o, e) => {
      const horiz = e < H;
      const r = horiz ? Math.floor(e / n) : Math.floor((e - H) / (n + 1));
      const c = horiz ? e % n : (e - H) % (n + 1);
      const kind = o === -1 ? 'free' : o === -2 ? 'start' : 'drawn';
      const line = h('div.dt-line', {
        class: `${horiz ? 'h' : 'v'} ${kind}${e === part.last ? ' last' : ''}`,
        style: { left: pct(c), top: pct(r), '--own': o >= 0 ? this.color(o) : 'var(--text-2)' },
      }, h('span.dt-ink'));
      if (o === -1 && part.live) this.actionable(line, e);
      grid.append(line);
    });
    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) grid.append(h('span.dt-dot', { style: { left: pct(c), top: pct(r) } }));
    }
    this.el.append(h('div.dt', grid));
  }

  /* The mark in a closed box: the first letter of its owner's name. */
  initial(seat) {
    return String(this.name(seat) || '?').trim().charAt(0).toUpperCase();
  }
}
registerView(DotsView);

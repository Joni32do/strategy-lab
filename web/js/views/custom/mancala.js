/* MancalaView: a Kalah board (scene part "mancala", emitted by
 * strategy_lab/games/mancala.py).
 *
 * Part: {pits, top: [pit], bottom: [pit], left: store, right: store, note}
 *   pit   = {n, owner, label, action, hot, end, from, cap}
 *   store = {n, owner, hot, end}
 * Rows come already oriented: `bottom` is the viewer's row left to right,
 * `top` the opponent's row as seen from across the table, `right` the
 * viewer's store. `hot` marks the pits the last move sowed into, `end` the
 * pit of its last seed, `from` the pit it emptied, `cap` captured pits.
 *
 * Every cell of the grid has a fixed size (columns share the width, pits are
 * square), so nothing moves between turns. Seeds show as a number plus up to
 * a few dots. */

import { h } from '../../dom.js';
import { View } from '../view.js';
import { registerView } from '../registry.js';

const PIT_DOTS = 6;
const STORE_DOTS = 12;

function flags(x) {
  return ['hot', 'end', 'from', 'cap'].filter((k) => x[k]).join(' ');
}

export class MancalaView extends View {
  static type = 'mancala';

  render(part) {
    const cols = part.pits + 2;
    const board = h('div.mc-board', {
      style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, '--mc-cols': cols },
    });
    board.append(this.store(part.left, 1));
    board.append(this.store(part.right, cols));
    part.top.forEach((p, i) => board.append(this.pit(p, 1, i + 2)));
    part.bottom.forEach((p, i) => board.append(this.pit(p, 2, i + 2)));
    this.el.append(h('div.mc', board, h('div.mc-note.small.muted', part.note || '\u{00A0}')));
  }

  dots(n, max) {
    const box = h('span.mc-dots');
    for (let k = 0; k < Math.min(n, max); k++) box.append(h('i.mc-seed'));
    return box;
  }

  pit(p, row, col) {
    const el = h('div.mc-pit', {
      class: flags(p),
      title: `${this.name(p.owner)} pit ${p.label}: ${p.n} seed${p.n === 1 ? '' : 's'}`,
      style: { gridRow: String(row), gridColumn: String(col), '--mc-own': this.color(p.owner) },
    },
    h('span.mc-label', p.label),
    h('b.mc-n.num', String(p.n)),
    this.dots(p.n, PIT_DOTS));
    return this.actionable(el, p.action);
  }

  store(s, col) {
    return h('div.mc-store', {
      class: flags(s),
      title: `${this.name(s.owner)} store: ${s.n} seed${s.n === 1 ? '' : 's'}`,
      style: { gridRow: '1 / span 2', gridColumn: String(col), '--mc-own': this.color(s.owner) },
    },
    h('b.mc-n.num', String(s.n)),
    this.dots(s.n, STORE_DOTS));
  }
}
registerView(MancalaView);

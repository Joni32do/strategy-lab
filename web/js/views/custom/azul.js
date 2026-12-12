/* AzulView: factory displays, the center and one board per player (scene
 * part "azul", emitted by strategy_lab/games/azul.py).
 *
 * Part: {factories: [[{color, n, action}]], center: [{color, n, action}],
 *        marker, held: {color, n, seat}, boards: [{seat, title, score,
 *        lines: [{size, n, color, action}], wall: [[{color, filled, fresh}]],
 *        floor: [color | "marker"], penalties, floorAction, active, compact,
 *        report: {gain, loss}, bonus, starter}], bag, lid, colors, round,
 *        filling, fresh}
 *
 * A turn is two clicks: a tile in a factory or the center (every tile of
 * that color there plays the same action), then a pattern line or the floor. */

import { h } from '../../dom.js';
import { View } from '../view.js';
import { registerView } from '../registry.js';

function tile(color, extra = '') {
  return h(`span.az-tile.az-${color}${extra}`);
}

export class AzulView extends View {
  static type = 'azul';

  render(part) {
    const root = h('div.az', { class: part.fresh ? 'fresh' : '' });
    root.append(this.offer(part));
    if (part.held) root.append(this.held(part));
    const boards = h('div.az-boards');
    for (const b of part.boards) boards.append(this.board(b));
    root.append(boards);
    this.el.append(root);
  }

  offer(part) {
    const wrap = h('div.az-offer');
    const facs = h('div.az-factories');
    part.factories.forEach((groups, i) => {
      const f = h('div.az-factory', { class: groups.length ? '' : 'empty' }, h('span.az-flabel', String(i + 1)));
      const tiles = h('div.az-ftiles');
      for (const g of groups) for (let j = 0; j < g.n; j++) tiles.append(this.pickable(g));
      f.append(tiles);
      facs.append(f);
    });
    wrap.append(facs);
    const center = h('div.az-center', h('span.az-clabel.small.muted', 'Center'));
    if (part.marker) center.append(h('span.az-tile.az-marker', { title: 'Starting player marker' }, '1'));
    for (const g of part.center) {
      const pile = h('span.az-pile');
      for (let j = 0; j < g.n; j++) pile.append(this.pickable(g));
      center.append(pile);
    }
    wrap.append(center, this.bag(part));
    return wrap;
  }

  /* A tile that plays its group's action; hovering lights up the whole group. */
  pickable(g) {
    const el = this.actionable(tile(g.color), g.action);
    if (g.action) {
      const key = JSON.stringify(g.action);
      const light = (on) => {
        for (const t of this.el.querySelectorAll('.az-tile[data-action]')) {
          if (t.dataset.action === key) t.classList.toggle('hl', on);
        }
      };
      el.addEventListener('mouseenter', () => light(true));
      el.addEventListener('mouseleave', () => light(false));
    }
    return el;
  }

  bag(part) {
    const box = h('div.az-bag', h('div.small.muted', `Round ${part.round}`));
    const total = part.bag.reduce((a, b) => a + b, 0);
    const lid = part.lid.reduce((a, b) => a + b, 0);
    const row = (label, counts, n) => {
      const r = h('div.az-bagrow', h('span.small.muted', `${label} ${n}`));
      counts.forEach((c, k) => r.append(h('span.az-count', { title: `${c} ${part.colors[k]}` },
        tile(part.colors[k], '.mini'), h('b.num', String(c)))));
      return r;
    };
    box.append(row('Bag', part.bag, total), row('Lid', part.lid, lid));
    return box;
  }

  held(part) {
    const row = h('div.az-held', h('span.small.muted', `${this.name(part.held.seat)} placing`));
    for (let j = 0; j < part.held.n; j++) row.append(tile(part.held.color));
    return row;
  }

  board(b) {
    const el = h('div.az-board', { class: `${b.compact ? 'compact' : ''}${b.active ? ' active' : ''}` });
    el.style.setProperty('--owner', this.color(b.seat));
    const report = b.report ? `+${b.report.gain}${b.report.loss ? ` -${b.report.loss}` : ''} last round` : '';
    el.append(h('div.az-head', h('span.az-title', b.title),
      b.starter ? h('span.az-tile.az-marker.mini', { title: 'Starts the next round' }, '1') : null,
      h('span.small.muted', report),
      b.bonus != null ? h('span.small.muted', `bonus +${b.bonus}`) : null,
      h('span.az-score.num', String(b.score))));
    const body = h('div.az-body');
    const lines = h('div.az-lines');
    for (const line of b.lines) {
      const r = h('div.az-line');
      for (let j = line.size - 1; j >= 0; j--) {
        r.append(j < line.n ? tile(line.color) : h('span.az-slot'));
      }
      lines.append(this.actionable(r, line.action));
    }
    const wall = h('div.az-wall');
    for (const row of b.wall) {
      for (const c of row) {
        wall.append(tile(c.color, `${c.filled ? '' : '.ghost'}${c.fresh ? '.new' : ''}`));
      }
    }
    body.append(lines, wall);
    el.append(body);
    const floor = h('div.az-floor');
    b.penalties.forEach((p, i) => {
      const t = b.floor[i];
      floor.append(h('span.az-fslot', h('span.az-pen.num', `-${p}`),
        t === 'marker' ? h('span.az-tile.az-marker', '1') : t ? tile(t) : h('span.az-slot')));
    });
    el.append(this.actionable(floor, b.floorAction));
    return el;
  }
}
registerView(AzulView);

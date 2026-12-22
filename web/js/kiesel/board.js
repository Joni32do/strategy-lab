/* The island on screen. It draws a state, shows where you may build, finds
 * the spot nearest to your thumb, and turns board places into screen places
 * so that cards can fly. It knows no rules. */

import { clear, svg } from '../dom.js';
import {
  DOCK_NODES, EDGE_NODES, NODE_TILES, NODE_XY, TILE_XY, TILES,
} from './geo.js';
import { RES_COLOR, hexPoints, magpie, pebble, resInner, tile, town, village } from './art.js';

const U = 100;                                    // one hex radius
const BOX = { x: -458, y: -512, w: 916, h: 1026 };  // the island and its docks
const at = ([x, y]) => [x * U, y * U];
const move = (x, y) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
const css = (x, y) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;

export const nodeAt = (n) => at(NODE_XY[n]);
export const tileAt = (t) => at(TILE_XY[t]);
export const edgeAt = (e) => {
  const [a, b] = EDGE_NODES[e].map(nodeAt);
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
const roadLine = (e, trim = 0.2) => {
  const [a, b] = EDGE_NODES[e].map(nodeAt);
  const dx = (b[0] - a[0]) * trim; const dy = (b[1] - a[1]) * trim;
  return { x1: a[0] + dx, y1: a[1] + dy, x2: b[0] - dx, y2: b[1] - dy };
};

export class Board {
  /** @param isle {res, num, dock}   @param colors one color per seat */
  constructor(isle, colors) {
    this.isle = isle;
    this.colors = colors;
    this.el = svg('svg.kb', { viewBox: `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`, role: 'img', 'aria-label': 'The island' });
    this.layers = {};
    for (const name of ['shore', 'docks', 'tiles', 'hope', 'glow', 'roads', 'spots', 'houses', 'bird', 'ghost', 'notes']) {
      this.layers[name] = svg(`g.kb-${name}`);
      this.el.append(this.layers[name]);
    }
    this._land();
    this.bird = svg('g.kb-birdspot', svg('g.kb-birdbody', { html: magpie() }));
    this.layers.bird.append(this.bird);
    this.birdTile = -1;
    this.seen = { road: new Set(), house: new Map() };
  }

  _land() {
    const { shore, docks, tiles } = this.layers;
    for (const [w, c] of [[74, 'rgba(255,255,255,.16)'], [50, 'rgba(255,255,255,.3)'], [26, '#f7e8bd']]) {
      const ring = svg('g', { fill: c, stroke: c, 'stroke-width': w, 'stroke-linejoin': 'round' });
      for (let t = 0; t < TILES; t++) ring.append(svg('polygon', { points: hexPoints(96), transform: move(...tileAt(t)) }));
      shore.append(ring);
    }
    DOCK_NODES.forEach(([a, b], d) => {
      const A = nodeAt(a); const B = nodeAt(b);
      const mx = (A[0] + B[0]) / 2; const my = (A[1] + B[1]) / 2;
      const len = Math.hypot(mx, my);
      // Out to sea from the tile this edge belongs to.
      const home = NODE_TILES[a].filter((t) => NODE_TILES[b].includes(t))[0];
      const [hx, hy] = tileAt(home);
      const l2 = Math.hypot(mx - hx, my - hy) || len;
      const x = mx + ((mx - hx) / l2) * 41; const y = my + ((my - hy) / l2) * 41;
      const kind = this.isle.dock[d];
      docks.append(
        svg('g', { stroke: '#a9753f', 'stroke-width': 11, 'stroke-linecap': 'round' },
          ...[A, B].map((P) => svg('line', { x1: P[0] + (x - P[0]) * 0.12, y1: P[1] + (y - P[1]) * 0.12, x2: x, y2: y }))),
        svg('g.kb-dock', { transform: move(x, y), 'data-dock': d },
          svg('circle', { r: 31, cy: 4, fill: '#0b4a5c', opacity: 0.28 }),
          svg('circle', { r: 31, fill: '#fffaf0', stroke: kind === 5 ? '#2b6777' : RES_COLOR[kind], 'stroke-width': 6 }),
          kind === 5
            ? svg('text', { y: 11, 'text-anchor': 'middle', 'font-size': 31, fill: '#23303f' }, '3:1')
            : svg('g', svg('g', { transform: 'translate(-17 -23) scale(.85)', html: resInner(kind) }),
              svg('text', { y: 24, 'text-anchor': 'middle', 'font-size': 18, fill: '#23303f' }, '2:1'))),
      );
    });
    // From back to front, so that the thick edges overlap the right way.
    this.tiles = Array(TILES);
    Array.from({ length: TILES }, (_, t) => t).sort((a, b) => TILE_XY[a][1] - TILE_XY[b][1]).forEach((t) => {
      const r = this.isle.res[t];
      const body = svg('g.kb-tile', { html: tile(r, t * 13 + r) + (this.isle.num[t] ? pebble(this.isle.num[t]) : '') });
      this.tiles[t] = body;
      tiles.append(svg('g', { transform: move(...tileAt(t)), 'data-tile': t }, body));
    });
  }

  /* ----------------------------------------------------------- the pieces */
  /** Show the pieces of state s. New ones drop in if `fresh` is set. */
  draw(s, { fresh = true } = {}) {
    const { roads, houses } = this.layers;
    const first = !this.drawn;
    this.drawn = true;
    const have = new Set();
    s.road.forEach((p, e) => {
      if (p < 0) return;
      have.add(e);
      if (this.seen.road.has(e)) return;
      const l = roadLine(e);
      const g = svg('g.kb-road', { 'data-e': e, class: fresh && !first ? 'drop' : '' },
        svg('line', { ...l, stroke: 'rgba(11,26,51,.3)', 'stroke-width': 27, transform: 'translate(0 6)' }),
        svg('line', { ...l, stroke: '#fff', 'stroke-width': 27 }),
        svg('line', { ...l, stroke: this.colors[p], 'stroke-width': 17 }));
      const [cx, cy] = edgeAt(e);
      g.style.transformOrigin = `${cx}px ${cy}px`;
      roads.append(g);
    });
    for (const g of [...roads.children]) if (!have.has(+g.dataset.e)) g.remove();
    this.seen.road = have;
    const now = new Map();
    s.bld.forEach((b, n) => { if (b) now.set(n, b); });
    for (const g of [...houses.children]) if (now.get(+g.dataset.n) !== +g.dataset.b) g.remove();
    [...now].sort((a, b) => NODE_XY[a[0]][1] - NODE_XY[b[0]][1]).forEach(([n, b]) => {
      let g = [...houses.children].find((x) => +x.dataset.n === n);
      if (!g) {
        g = svg('g', { transform: move(...nodeAt(n)), 'data-n': n, 'data-b': b },
          svg('g', { class: fresh && !first ? 'kb-piece drop' : 'kb-piece', html: (b > 8 ? town : village)(this.colors[(b - 1) & 7]) }));
      }
      houses.append(g);
    });
    this.setBird(s.bird, false);
  }

  setBird(t, fly = true) {
    const [x, y] = tileAt(t);
    this.bird.classList.toggle('fly', fly);
    this.bird.style.transform = css(x + 40, y - 34);
    if (this.birdTile >= 0) this.tiles[this.birdTile].classList.remove('robbed');
    this.tiles[t].classList.add('robbed');
    this.birdTile = t;
  }

  /* ----------------------------------------------------------- highlights */
  /** The tiles of a rolled number jump. */
  hit(num, blocked = -1) {
    this.isle.num.forEach((k, t) => {
      if (k !== num) return;
      const el = this.tiles[t];
      el.classList.remove('hit', 'stuck');
      void el.getBoundingClientRect();
      el.classList.add(t === blocked ? 'stuck' : 'hit');
    });
  }

  /** The numbers you hope for: a gold ring around each. */
  hope(tiles = []) {
    const g = clear(this.layers.hope);
    for (const t of tiles) {
      const [x, y] = tileAt(t);
      g.append(svg('circle.kb-hope', { cx: x, cy: y + 17, r: 41 }));
    }
  }

  /** Where may I build? kind: village, town, road or tile. */
  spots(kind = null, list = [], color = '#fff') {
    const g = clear(this.layers.spots);
    clear(this.layers.glow);
    this.el.classList.toggle('choosing', Boolean(kind));
    if (!kind) return;
    for (const id of list) {
      if (kind === 'road') g.append(svg('g.kb-spot.road', svg('line', { ...roadLine(id, 0.24), stroke: color, 'stroke-width': 27 }), svg('line', { ...roadLine(id, 0.24), stroke: '#fff', 'stroke-width': 14 })));
      else if (kind === 'tile') this.layers.glow.append(svg('polygon.kb-spot.tile', { points: hexPoints(90), transform: move(...tileAt(id)) }));
      else {
        const [x, y] = nodeAt(id);
        g.append(svg('g', { transform: move(x, y) }, svg('circle.kb-spot', { r: kind === 'town' ? 36 : 17, stroke: color, class: kind })));
      }
    }
  }

  /** The piece you are about to build, waiting for a second tap. */
  ghost(kind = null, id = -1, color = '#2659e8') {
    const g = clear(this.layers.ghost);
    if (!kind) return;
    if (kind === 'road') {
      g.append(svg('g.kb-ghost', svg('line', { ...roadLine(id), stroke: '#fff', 'stroke-width': 31 }), svg('line', { ...roadLine(id), stroke: color, 'stroke-width': 19 })));
    } else if (kind === 'bird') {
      const [x, y] = tileAt(id);
      g.append(svg('g', { transform: move(x, y) }, svg('polygon.kb-aim', { points: hexPoints(92) }), svg('g.kb-ghost', { transform: 'translate(0 -6) scale(1.25)' }, svg('g', { html: magpie() }))));
    } else {
      const [x, y] = nodeAt(id);
      g.append(svg('g', { transform: move(x, y) }, svg('circle.kb-aim', { r: 50 }), svg('g.kb-ghost', { html: (kind === 'town' ? town : village)(color) })));
    }
  }

  /** Small labels on corners (what a corner is worth, Vera's advice). */
  notes(list = []) {
    const g = clear(this.layers.notes);
    for (const { n, t, text, tone = '' } of list) {
      const [x, y] = t != null ? tileAt(t) : nodeAt(n);
      g.append(svg('g.kb-note', { transform: move(x, y), class: tone }, svg('circle', { r: 21 }), svg('text', { y: 8, 'text-anchor': 'middle', 'font-size': 23 }, text)));
    }
  }

  /** Shine a light on some places (the guided tour and Vera's hints). */
  spotlight(items = []) {
    const g = clear(this.layers.glow);
    for (const it of items) {
      if (it.t != null) g.append(svg('polygon.kb-lit', { points: hexPoints(92), transform: move(...tileAt(it.t)) }));
      else if (it.n != null) g.append(svg('circle.kb-lit', { cx: nodeAt(it.n)[0], cy: nodeAt(it.n)[1], r: 46 }));
      else if (it.e != null) g.append(svg('line.kb-lit.road', roadLine(it.e, 0.1)));
    }
  }

  /* -------------------------------------------------------------- places */
  _scale() {
    const r = this.el.getBoundingClientRect();
    const k = Math.min(r.width / BOX.w, r.height / BOX.h);
    return { k, x0: r.left + (r.width - BOX.w * k) / 2, y0: r.top + (r.height - BOX.h * k) / 2 };
  }

  /** Board coordinates to the screen. */
  toScreen([x, y]) {
    const { k, x0, y0 } = this._scale();
    return { x: x0 + (x - BOX.x) * k, y: y0 + (y - BOX.y) * k, k };
  }

  toBoard(cx, cy) {
    const { k, x0, y0 } = this._scale();
    return [(cx - x0) / k + BOX.x, (cy - y0) / k + BOX.y];
  }

  /** The candidate closest to a tap, or -1 if the tap is far from all. */
  nearest(kind, list, cx, cy, reach = 1.0) {
    const [x, y] = this.toBoard(cx, cy);
    const where = kind === 'road' ? edgeAt : kind === 'tile' ? tileAt : nodeAt;
    let best = -1; let top = reach * U;
    for (const id of list) {
      const [a, b] = where(id);
      const d = Math.hypot(a - x, b - y);
      if (d < top) { top = d; best = id; }
    }
    return best;
  }
}

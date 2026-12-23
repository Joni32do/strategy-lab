/* The map of Bimmel on the screen: lines that can glow, wagons that land on
 * them, cities with pins, and trains that run. Used by the table, the
 * puzzles, the guide and the door. */

import { svg } from '../dom.js';
import { play } from '../fx/sound.js';
import { CITY, LINE, SIDE, XY, other } from './map.js';
import { engine, landscape, slot, wagon } from './art.js';

export const BOX = { x: -284, y: -424, w: 572, h: 868 };
const R = 13;                                         // a city is a circle of this size
/** Where the fields of every line are. */
export const GEO = LINE.map(({ a, b, len }) => {
  const [x1, y1] = XY[a]; const [x2, y2] = XY[b]; const d = Math.hypot(x2 - x1, y2 - y1); const ux = (x2 - x1) / d; const uy = (y2 - y1) / d;
  const step = (d - 2 * R - 6) / len; let rot = (Math.atan2(uy, ux) * 180) / Math.PI;
  if (rot > 90) rot -= 180; else if (rot <= -90) rot += 180;
  return { x1, y1, x2, y2, w: step - 5, rot, slots: Array.from({ length: len }, (_, i) => { const t = R + 3 + (i + 0.5) * step; return [x1 + ux * t, y1 + uy * t]; }) };
});
const away = (g, x, y) => {                            // distance from a point to a line on the map
  const dx = g.x2 - g.x1; const dy = g.y2 - g.y1; const t = Math.max(0.12, Math.min(0.88, ((x - g.x1) * dx + (y - g.y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - g.x1 - t * dx, y - g.y1 - t * dy);
};
const move = (g, i, extra = '') => `translate(${g.slots[i][0]} ${g.slots[i][1]}) rotate(${g.rot})${extra}`;

export class RailMap {
  /** onTap(line): the line nearest to a tap, or -1. */
  constructor({ onTap = null, label = 'The map' } = {}) {
    this.lines = LINE.map((l, i) => {
      const g = GEO[i];
      const el = svg('g.bi-line', svg('path.halo', { d: `M${g.x1} ${g.y1}L${g.x2} ${g.y2}` }), svg('g.fields', g.slots.map((_, k) => svg('g', { transform: move(g, k), html: slot(g.w, l.color) }))));
      return el;
    });
    this.cities = CITY.map((name, c) => {
      const side = SIDE[c]; const t = { n: { x: 0, y: -R - 6 }, s: { x: 0, y: R + 4, dy: '.8em' }, e: { x: R + 6, y: 0, dy: '.34em', 'text-anchor': 'start' }, w: { x: -R - 6, y: 0, dy: '.34em', 'text-anchor': 'end' },
        ne: { x: 1, y: -R - 6, 'text-anchor': 'start' }, nw: { x: 7, y: -R - 6, 'text-anchor': 'end' }, sw: { x: 6, y: R + 4, dy: '.8em', 'text-anchor': 'end' } }[side];
      return svg('g.bi-city', { transform: `translate(${XY[c][0]} ${XY[c][1]})` }, svg('circle.ring', { r: R + 9 }), svg('circle.dot', { r: R }), svg('circle.core', { r: 6 }), svg('text', { 'text-anchor': 'middle', ...t }, name));
    });
    this.pins = svg('g'); this.air = svg('g.bi-trains');
    this.el = svg('svg.bi-map', { viewBox: `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`, role: 'img', 'aria-label': label }, svg('g', { html: landscape() }), svg('g', this.lines), svg('g', this.cities), this.pins, this.air);
    this.color = Array(LINE.length).fill(null);
    if (onTap) this.el.addEventListener('click', (e) => onTap(this.near(e)));
  }

  near(e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.el.getScreenCTM().inverse());
    let best = -1; let top = 40;
    GEO.forEach((g, l) => { const d = away(g, p.x, p.y) - (this.lines[l].classList.contains('can') ? 9 : 0); if (d < top) { top = d; best = l; } });
    return best;
  }
  /** A point of the map on the screen. */
  screen(x, y) { const p = new DOMPoint(x, y).matrixTransform(this.el.getScreenCTM()); return { x: p.x, y: p.y }; }
  city(c) { return this.screen(...XY[c]); }
  field(l, i) { return this.screen(...GEO[l].slots[i]); }
  middle(l) { const g = GEO[l]; return this.screen((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2); }
  scale() { return this.el.getScreenCTM().a; }

  /** Who owns line l: a color, or null for empty fields. */
  set(l, color, upto = 99) {
    if (this.color[l] === color && upto > 9) return;
    this.color[l] = upto > 9 ? color : null; const g = GEO[l];
    this.lines[l].classList.toggle('own', Boolean(color));
    this.lines[l].querySelector('.fields').replaceChildren(...g.slots.map((_, k) => svg('g', { transform: move(g, k), html: color && k < upto ? wagon(g.w + 3, color) : slot(g.w, LINE[l].color) })));
  }
  /** Wagons land one after the other, each a little higher in tone. */
  async lay(l, color, { gap = 95, alive = () => true, quiet = false } = {}) {
    const g = GEO[l]; const box = this.lines[l].querySelector('.fields'); this.lines[l].classList.add('own'); this.color[l] = color;
    for (let k = 0; k < g.slots.length; k++) {
      const el = svg('g.lands', { html: wagon(g.w + 3, color) });
      box.children[k].replaceChildren(el);
      if (!quiet) play('clack', k);
      await new Promise((r) => setTimeout(r, gap));
      if (!alive()) return;
    }
  }

  /** Puts a class on the lines of a list and takes it from all others. */
  mark(cls, list) { const set = new Set(list); this.lines.forEach((el, l) => el.classList.toggle(cls, set.has(l))); }
  /** The same for cities. */
  spot(cls, list) { const set = new Set(list); this.cities.forEach((el, c) => el.classList.toggle(cls, set.has(c))); }
  /** Letters at cities: [[city, 'A', color], ...]. */
  letters(list) {
    const at = {}; const all = {}; for (const [c] of list) all[c] = (all[c] || 0) + 1;
    this.pins.replaceChildren(...list.map(([c, text, color]) => { const k = (at[c] = (at[c] || 0) + 1) - 1; return svg('g.bi-pin', { transform: `translate(${XY[c][0] + 27 * (k - (all[c] - 1) / 2)} ${XY[c][1]})` }, svg('circle', { r: 16, fill: color }), svg('text', { y: 6.5, 'text-anchor': 'middle' }, text)); }));
  }

  /** A train runs over the lines of a list, beginning in a city. */
  train(list, from, { color = '#1355b8', ms = 1900, sound = true } = {}) {
    const pts = [XY[from]]; let c = from;
    for (const l of list) { c = other(l, c); pts.push(XY[c]); }
    const seg = []; let all = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push([all, d, pts[i - 1], pts[i]]); all += d; }
    const cars = [engine(color), wagon(34, color), wagon(34, color)].map((html) => svg('g', { html, visibility: 'hidden' }));
    this.air.append(...cars.slice().reverse());
    const put = (el, s) => {
      if (s < 0 || s > all + 1) { el.setAttribute('visibility', 'hidden'); return; }
      const [from0, d, a, b] = seg.findLast(([x]) => x <= s) || seg[0]; const t = Math.min(1, (s - from0) / d);
      const x = a[0] + (b[0] - a[0]) * t; const y = a[1] + (b[1] - a[1]) * t; const back = b[0] < a[0]; const deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      el.setAttribute('visibility', 'visible');
      el.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - 5).toFixed(1)}) rotate(${(back ? deg + 180 : deg).toFixed(1)}) scale(${back ? -1.25 : 1.25} 1.25)`);
    };
    let puffs = 0;
    return new Promise((ok) => {
      const t0 = performance.now(); const long = Math.min(2600, Math.max(900, (ms * all) / 620));
      const frame = (t) => {
        const k = Math.min(1, (t - t0) / long); const s = all * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
        cars.forEach((el, i) => put(el, s - i * 50));
        if (t - t0 > puffs * 130 && k < 1) { puffs += 1; if (sound) play('chug'); this.smoke(cars[0].getAttribute('transform')); }
        if (k < 1 && this.el.isConnected) requestAnimationFrame(frame); else { for (const el of cars) el.remove(); ok(); }
      };
      requestAnimationFrame(frame);
    });
  }
  smoke(at) {
    const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(at || ''); if (!m) return;
    const el = svg('circle.bi-smoke', { cx: +m[1], cy: +m[2] - 22, r: 8 }); this.air.prepend(el);
    setTimeout(() => el.remove(), 800);
  }
}

/** Puts the map as large as it goes into a box. The open cards stand beside
 * it as a column or below it as a row, whatever leaves the larger map. */
export function fit(box, map, cards = null) {
  const rim = 6; const W = box.clientWidth - 2 * rim; const H = box.clientHeight; if (W <= 0 || !H) return;   // rim: room for the names of the outer cities
  const low = H < 480; const side = cards ? (low ? 60 : 70) : 0; const foot = cards ? 56 : 0;
  const beside = Math.min((W - side) / BOX.w, H / BOX.h); const below = Math.min(W / BOX.w, (H - foot) / BOX.h);
  const row = cards && below > beside; const k = row ? below : beside; const w = BOX.w * k; const free = W - w - (row ? 0 : side);
  Object.assign(map.el.style, { left: `${rim + free / 2}px`, top: `${(H - (row ? foot : 0) - BOX.h * k) / 2}px`, width: `${w}px`, height: `${BOX.h * k}px` });
  map.el.style.setProperty('--fs', `${Math.max(17, Math.min(25, 12.4 / k))}px`);
  if (cards) { cards.classList.toggle('flat', row); cards.style.left = row ? '0' : `${rim + free / 2 + w}px`; cards.style.width = row ? '100%' : `${side}px`; }
}

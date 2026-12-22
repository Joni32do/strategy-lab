/* A scene on the screen: draw its parts, scale them to a frame.
 * Shared by the game page and the guided view. */

import { clear, h } from '../dom.js';
import { skin } from '../skins/registry.js';
import { ensureViews, viewClass } from '../views/registry.js';

const MIN_ZOOM = 0.25;
const WIDTHS = [1, 1.2, 1.45, 1.75, 2.1];

/** Draw `scene` into `area`; returns the views, to pass in again next time. */
export async function drawScene(area, views, scene, ctx) {
  const parts = scene.parts || [];
  await ensureViews(parts.map((p) => p.view));
  const sk = skin();
  const same = views.length === parts.length && views.every((v, i) => v.constructor === viewClass(parts[i].view, sk));
  if (!same) {
    clear(area);
    views = parts.map((p) => new (viewClass(p.view, sk))({ ...ctx }));
    let row = null;
    views.forEach((v, i) => {
      row = parts[i].compact ? row || area.appendChild(h('div.compact-row')) : null;
      (row || area).append(v.el);
    });
  }
  views.forEach((v) => Object.assign(v.ctx, ctx));
  parts.forEach((p, i) => views[i].update(p));
  area.classList.toggle('split', scene.layout === 'split');
  // A ring of streets has an empty middle: dice, money and decisions go there.
  const middle = views[0]?.el.querySelector('.track-center');
  if (middle && views.length > 1) { middle.classList.add('hosts'); middle.append(...views.slice(1).map((v) => v.el)); }
  return views;
}

/** Lay the area out at `width` and measure it. Content that sticks out of
 * its box counts, so nothing is ever cut off. Transforms do not change these
 * numbers, so measuring never feeds back. */
export function measure(area, width) {
  area.style.width = `${width}px`;
  let cw = 0;
  for (const c of area.children) cw = Math.max(cw, Math.min(c.offsetWidth, width), c.scrollWidth);
  if (cw > width + 1) { area.style.width = `${cw}px`; width = cw; }
  return { lw: width, cw, ch: area.offsetHeight };
}

export const zoom = (box, w, hgt, max) => Math.max(MIN_ZOOM, Math.min(max, w / box.cw, hgt / box.ch));

/** A wider layout can be flatter (dice in one row instead of two), so a few
 * widths are tried and the one that ends up largest wins. */
export function bestBox(area, w, hgt, max) {
  let best = null; let gain = 0;
  for (const k of WIDTHS) {
    const b = measure(area, Math.max(280, w * k));
    const s = zoom(b, w, hgt, max);
    const size = s * Math.min(b.cw, w / s);
    if (!best || size > gain + 4) { best = b; gain = size; }
  }
  measure(area, best.lw);
  return best;
}

export function place(area, box, w, hgt, max) {
  const s = zoom(box, w, hgt, max);
  const dx = (w - box.lw) / 2;
  const dy = Math.max(0, (hgt - Math.max(box.ch, area.offsetHeight) * s) / 2);
  area.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
}

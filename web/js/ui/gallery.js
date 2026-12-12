/* The gallery: every game as a tile, nothing else.
 *
 * Tiles follow the learning path: games of one chapter sit together and
 * share its color, without a heading. Locked games show a lock, and the
 * next game on your path pulses. */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { go } from '../router.js';
import { toast } from './shell.js';

export class GalleryPage {
  async mount(el) {
    this.el = el;
    this.offs = [store.on('catalog', () => this.draw())];
    this.draw();
  }

  unmount() { this.offs.forEach((f) => f()); }

  draw() {
    const cat = store.catalog;
    const next = store.nextGame();
    const path = store.pathOrder();
    const groups = cat.chapters.filter((c) => c.count && (c.id !== 'workbench' || store.dev));
    const page = h('div.page.gallery', groups.map((ch) => {
      const games = ch.families.flatMap((f) => f.games).sort((a, b) => a.order - b.order);
      return h('section.tile-group', { style: { '--cc': `var(--c-${ch.color})` }, dataset: { chapter: ch.id } },
        games.map((g) => this.tile(g, g.id === next?.id, path)));
    }));
    if (store.dev) {
      page.append(...Object.entries(cat.broken || {}).map(([mod, tb]) =>
        h('details.broken', h('summary', icon('wrench'), ` ${mod} failed to load`), h('pre', tb))));
    }
    this.el.replaceChildren(page);
  }

  tile(g, isNext, path) {
    const state = !g.unlocked ? 'locked' : g.finished ? 'done' : 'new';
    return h('button.tile', {
      class: `state-${state}${isNext ? ' next' : ''}${g.draft ? ' draft' : ''}`,
      dataset: { game: g.id },
      title: g.unlocked ? g.tagline : g.name,
      onclick: () => (g.unlocked ? go(`/game/${g.id}`) : toast(lockedHint(g, path), { icon: 'lock', timeout: 2500 })),
    },
    h('span.tile-icon', icon(g.unlocked ? g.icon : 'lock')),
    h('span.tile-name', g.name),
    g.stars ? starRow(g.stars, g.maxStars) : null);
  }
}

function lockedHint(g, path) {
  const i = path.findIndex((x) => x.id === g.id);
  const prev = i > 0 ? path[i - 1] : null;
  return prev && !prev.finished ? `Finish ${prev.name} first.` : 'Finish more games first.';
}

export function starRow(n, max) {
  if (!max) return null;
  return h('span.stars', Array.from({ length: max }, (_, i) => icon('star', { cls: i < n ? '' : 'off' })));
}

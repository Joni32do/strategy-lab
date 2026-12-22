/* The playground: toys that make one idea fun to poke at, and the small
 * games whose whole charm is one idea. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { cover } from './covers.js';
import { shelf } from './home.js';
import { TOYS } from '../toys/page.js';
import { lumi } from '../kiesel/lumi.js';

const best = {
  duel: () => { const b = local.get('lab.duel.best', 0); return b ? `Best run ${b}` : null; },
  foxes: () => { const s = Object.values(local.get('lab.foxes.stars', {})).reduce((a, b) => a + b, 0); return s ? `${s} stars` : null; },
  pet: () => { const b = local.get('lab.pet.best', 0); return b ? `Record: ${b} treats` : null; },
  lumi: () => { const n = lumi().lessons; return n ? `${n} ${n > 1 ? 'lessons' : 'lesson'}` : null; },
};

export class PlaygroundPage {
  async mount(el) {
    this.el = el;
    this.off = store.on('catalog', () => this.draw());
    this.draw();
  }

  unmount() { this.off?.(); }

  draw() {
    const shelves = (store.catalog.shelves || []).filter((s) => s.room === 'ideas');
    this.el.replaceChildren(h('div.page.tabpage', { dataset: { tab: 'playground' } },
      h('header.band', h('h1', 'Playground'), h('p', 'Break things. See what happens.')),
      h('div.toys', Object.entries(TOYS).map(([id, t]) => h('a.toy-card', { href: `#/toy/${id}`, dataset: { toy: id }, onclick: () => { play('pop'); knock(); } },
        h('span.toy-pic', { html: cover(`toy-${id}`) }),
        h('span.toy-words', h('b', t.title), h('small', t.text), best[id]?.() ? h('em', icon('star'), best[id]()) : null)))),
      shelves.map((s) => shelf(s.title, store.shelf(s.id)))));
  }
}

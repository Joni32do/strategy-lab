/* A toy fills the screen: #/toy/<id>. Every toy module exports
 * mount(root, frame) and may return a cleanup function. */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';

export const TOYS = {
  duel: { title: 'Which is likelier?', text: 'Your gut against the dice', load: () => import('./duel.js') },
  foxes: { title: 'Fox trails', text: 'Paint arrows, bring 100 foxes home', load: () => import('./foxes.js') },
  pet: { title: 'Good boy!', text: 'Teach a puppy with nothing but treats', load: () => import('./pet.js') },
  lumi: { title: 'Lumi\'s school', text: 'Train your own Kiesel player', load: () => import('./school.js') },
};

export class ToyPage {
  async mount(el, { id }) {
    const toy = TOYS[id];
    if (!toy) { location.hash = '#/playground'; return; }
    const side = h('span.toy-side');
    const body = h('div.toy-body');
    this.root = h('div.toy', { dataset: { toy: id } },
      h('header.toy-top', h('a.toy-back', { href: '#/playground', 'aria-label': 'Back', onclick: () => play('tap') }, icon('back')), h('h1', toy.title), side), body);
    el.append(this.root);
    const mod = await toy.load();
    if (this.gone) return;
    this.cleanup = mod.mount(body, { side, root: this.root });
  }

  unmount() { this.gone = true; this.cleanup?.(); }
}

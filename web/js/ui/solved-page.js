/* The answer shelf: every game, sorted by how well its best play is known.
 * An answer stays under its cover until you ask for it, because knowing it
 * can spoil the game (data: strategy_lab/learn/shelves.py, and ours.js for
 * the tables that live in the browser only). */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { play } from '../fx/sound.js';
import { cover } from './covers.js';
import { OURS, stamp } from './ours.js';

export class SolvedPage {
  async mount(el) {
    const seen = new Set(local.get('lab.solved', []));
    const games = [...OURS.map((g) => ({ ...g, ours: true })), ...store.games().filter((g) => g.solution)];
    el.append(h('div.page.tabpage', { dataset: { tab: 'solved' } },
      h('header.band', h('a.band-back', { href: '#/secrets', 'aria-label': 'Back to Secrets' }, icon('back')), h('h1', 'The answer shelf'), h('p', 'What is the best way to play, and does anybody know? Spoilers under every cover.')),
      (store.catalog.ways || []).map((w) => {
        const mine = games.filter((g) => g.solution.way === w.id);
        return mine.length ? h('section.shelf', h('h2', w.title, h('small', w.text)), h('div.ans-list', mine.map((g) => answer(g, seen)))) : null;
      })));
  }
}

function answer(g, seen) {
  const el = h('article.ans', { class: seen.has(g.id) ? 'open' : '' },
    h('span.ans-pic', { html: g.ours ? stamp(g.id) : cover(g.id) }),
    h('div.ans-words', h('small', g.name), h('b', g.solution.ask),
      h('button.ans-cover', { onclick: () => { play('flip'); seen.add(g.id); local.set('lab.solved', [...seen]); el.classList.add('open'); } }, icon('eye'), 'Show me'),
      h('p', g.solution.answer),
      h('span.ans-links', h('a', { href: g.ours ? `#/${g.id}` : g.id === 'catan' ? '#/kiesel' : `#/game/${g.id}` }, 'Play it'),
        g.ours ? h('a', { href: `#/${g.id}?show=best` }, 'See for yourself') : h('a', { href: `#/game/${g.id}?view=lab` }, 'Prove it in the lab'))));
  return el;
}

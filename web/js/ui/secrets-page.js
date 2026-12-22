/* The journal of secrets. What you found is written out, the rest is a
 * riddle that tells you where to poke. Nothing here has to be read to play. */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { GROUPS, LIST } from '../secrets/list.js';
import { countFound, found, isNew, markRead } from '../secrets/found.js';
import { TOYS } from '../toys/page.js';
import { closeModal, modal } from './shell.js';
import { openCheatsheet } from './cheatsheet.js';

export class SecretsPage {
  async mount(el, { open } = {}) {
    const n = countFound();
    el.append(h('div.page.tabpage', { dataset: { tab: 'secrets' } },
      h('header.band', h('h1', 'Secrets'), h('p', n ? `${n} of ${LIST.length} found. The rest are hiding in the games.` : 'Every game hides a few ideas. Play, and they find you.'),
        h('div.sec-meter', { role: 'img', 'aria-label': `${n} of ${LIST.length} found` }, LIST.map((x) => h('i', { class: found(x.id) ? 'on' : '' })))),
      GROUPS.map(([id, title, text]) => {
        const items = LIST.filter((x) => x.group === id);
        return h('section.shelf', h('h2', title, h('small', text)), h('div.sec-list', items.map((x) => this.card(x))));
      }),
      h('section.shelf', h('h2', 'For the really curious'), h('div.sec-more',
        link('#/solved', 'trophy', 'The answer shelf', 'How solved is every game? Full of spoilers.'),
        link(null, 'cheatsheet', 'Concept cards', 'The theory in small bites', () => openCheatsheet()),
        link('#/history', 'history', 'Your history', 'Games, stars and replays')))));
    const item = LIST.find((x) => x.id === open && found(x.id));
    if (item) this.show(item);
  }

  unmount() { markRead(); document.body.classList.remove('has-new'); closeModal(); }

  card(x) {
    if (!found(x.id)) return h('div.sec.locked', h('span.sec-pic', icon('lock')), h('p', x.riddle));
    return h('button.sec', { class: isNew(x.id) ? 'new' : '', onclick: () => { play('card'); this.show(x); } },
      h('span.sec-pic', icon(x.icon)), h('b', x.title));
  }

  show(x) {
    modal(h('div.sec-open', h('span.sec-pic', icon(x.icon)), h('h2', x.title), h('p', x.text),
      h('p.sec-word', 'In books it is called ', h('b', x.word.toLowerCase().includes('markov') || x.word.includes('\'') ? x.word : x.word.toLowerCase()), '.'),
      h('div.sec-btns', x.toy ? h('a.toy-go', { href: `#/toy/${x.toy}`, onclick: () => { closeModal(); play('pop'); } }, `Try it: ${TOYS[x.toy].title}`) : null,
        h('button.toy-link', { onclick: () => closeModal() }, 'Close'))));
  }
}

const link = (href, ic, title, text, onclick = null) => h(href ? 'a.home-card' : 'button.home-card', { href, onclick: () => { play('tap'); onclick?.(); } }, h('span.pic', icon(ic)), h('span', h('b', title), h('small', text)));

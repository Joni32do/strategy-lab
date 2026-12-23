/* The home screen: games, fun first.
 *
 * Kiesel on top with its island, then our other tables with the same
 * neighbors (ours.js), then the shelves (strategy_lab/learn/shelves.py). Everything here is drawn from the catalog photo, so it is
 * there the moment the app opens. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { go } from '../router.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { cover } from './covers.js';
import { posters } from './ours.js';
import { Board } from '../kiesel/board.js';
import { newGame, points } from '../kiesel/engine.js';
import { savedGame } from '../kiesel/table.js';
import { dailyGame, dailyStreak, dayKey } from '../kiesel/page.js';
import { gamesLog } from '../kiesel/finale.js';
import { RIVALS, shortName } from '../kiesel/rivals.js';
import { face } from '../kiesel/art.js';
import { countFound } from '../secrets/found.js';
import { LIST } from '../secrets/list.js';

export class HomePage {
  async mount(el) {
    this.el = el;
    this.off = store.on('catalog', () => this.draw());
    this.draw();
  }

  unmount() { this.off?.(); }

  draw() {
    const shelves = (store.catalog.shelves || []).filter((s) => s.room === 'play');
    const recent = local.get('lab.recent', []).map((id) => store.gameMeta(id)).filter((g) => g && g.room === 'play').slice(0, 3);
    this.el.replaceChildren(h('div.page.front', hero(),
      h('section.shelf', h('h2', 'More from the island'), posters()),
      recent.length ? shelf('Again?', recent) : null,
      shelves.map((s) => shelf(s.title, store.shelf(s.id))),
      h('div.home-more',
        h('a.home-card', { href: '#/toy/duel', onclick: () => play('tap') }, h('span.pic', icon('scale')), h('span', h('b', 'Which is likelier?'), h('small', 'Your gut against the dice'))),
        h('a.home-card', { href: '#/secrets', onclick: () => play('tap') }, h('span.pic', icon('key')), h('span', h('b', `${countFound()} of ${LIST.length} secrets`), h('small', 'Found by playing')))),
      store.dev && Object.keys(store.catalog.broken || {}).length
        ? Object.entries(store.catalog.broken).map(([mod, tb]) => h('details.broken', h('summary', icon('wrench'), ` ${mod} failed to load`), h('pre', tb))) : null));
  }
}

export function shelf(title, games) {
  if (!games.length) return null;
  return h('section.shelf', h('h2', title), h('div.covers', games.map(coverTile)));
}

export function coverTile(g) {
  return h('button.cover', { dataset: { game: g.id }, title: g.tagline, onclick: () => { play('pop'); knock(); go(`/game/${g.id}`); } },
    h('span.cover-pic', { html: cover(g.id) }), h('span.cover-name', g.name),
    g.stars ? h('span.cover-stars', icon('star'), String(g.stars)) : null);
}

function hero() {
  const old = savedGame();
  const log = gamesLog();
  const today = log.find((g) => g.daily === dayKey());
  const streak = dailyStreak();
  const crowd = old ? old.opts.rivals : (local.get('lab.kiesel.opts', {}).rivals || ['hilde', 'pip']);
  const s = old?.s || newGame({ players: 3, seed: dailyGame().seed });
  const board = new Board(s.isle, ['#1355b8', '#b340ff', '#ffb320', '#0bab75']);
  board.draw(s, { fresh: false });
  const won = log.filter((g) => g.won).length;
  return h('section.hero', { onclick: () => { play('pop'); knock(); go('/kiesel'); } },
    h('div.hero-isle', board.el),
    h('div.hero-text', h('h1', 'Kiesel'), h('p', old ? `${points(old.s, 0)} of ${old.s.goal} points. Your turn?` : won ? `${won} ${won > 1 ? 'islands' : 'island'} won` : 'Our take on Siedler')),
    h('div.hero-faces', crowd.filter((id) => RIVALS[id]).slice(0, 3).map((id) => h('span', { title: shortName(id), html: face(RIVALS[id].kind, 'happy', 58) }))),
    h('div.hero-btns',
      h('button.hero-go', { onclick: (e) => { e.stopPropagation(); play('star'); knock('firm'); go(old ? '/kiesel?go=on' : '/kiesel'); } }, old ? 'Continue' : 'Play'),
      h('button.hero-day', { onclick: (e) => { e.stopPropagation(); play('pop'); go('/kiesel?go=daily'); } }, icon(today?.won ? 'check' : 'sun'),
        h('span', 'Island of the day', h('small', streak > 1 ? `${streak} days in a row` : today?.won ? 'won today' : dailyGame().rivals.map(shortName).join(' and '))))));
}

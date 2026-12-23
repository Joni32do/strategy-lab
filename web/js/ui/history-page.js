/* Your games: Kiesel and our other tables first (kept on this device by
 * kiesel/finale.js and table/finale.js), then everything else, with records
 * and replays from the history of the lab. */

import { api } from '../api.js';
import { h, timeAgo } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { splitBar } from '../charts.js';
import { face } from '../kiesel/art.js';
import { RIVALS, shortName } from '../kiesel/rivals.js';
import { gamesLog } from '../kiesel/finale.js';
import { gamesLog as tableLog } from '../table/stage.js';
import { OURS } from './ours.js';
import { botLevel, levelIcon } from './level.js';

export class HistoryPage {
  async mount(el) {
    this.el = el;
    this.rest = h('div.hs-rest', h('div.waking-bar', h('i')));
    el.append(h('div.page.front.history',
      h('header.band', h('h1', 'Your games'), h('p', 'Every island, every win, every "one more round".')),
      this.kiesel(), OURS.map((g) => this.table(g)), this.rest));
    await store.ready();
    await store.refresh();
    const { games } = await api.history({ limit: 30 });
    this.recent = games;
    this.details = {};                                   // bot levels need each game's bot list
    await Promise.all([...new Set(games.map((g) => g.game))].map(async (id) => {
      try { this.details[id] = await api.game(id); } catch { /* game removed */ }
    }));
    if (this.el.isConnected) this.rest.replaceChildren(...this.others());
  }

  kiesel() {
    const log = gamesLog();
    if (!log.length) return h('section.hs-card', h('h2', 'Kiesel'), h('p.muted', 'No island yet.'), h('a.btn.primary', { href: '#/kiesel' }, 'Play'));
    const won = log.filter((g) => g.won).length;
    const best = log.filter((g) => g.won).sort((a, b) => a.rounds - b.rounds)[0];
    return h('section.hs-card', h('h2', 'Kiesel'),
      h('div.hs-three', stat(log.length, log.length > 1 ? 'islands' : 'island'), stat(won, 'won'), stat(best ? best.rounds : '-', 'fewest rounds')),
      h('div.hs-list', log.slice(0, 12).map((g) => row(g, `${g.points.join(' : ')} in ${g.rounds} rounds`))));
  }

  /* Kritzel, Bimmel, Stapel: only those you have played. */
  table({ id, name }) {
    const log = tableLog(id);
    if (!log.length) return null;
    return h('section.hs-card', h('h2', name),
      h('div.hs-three', stat(log.length, log.length > 1 ? 'games' : 'game'), stat(log.filter((g) => g.won).length, 'won'), stat(Math.max(...log.map((g) => g.points[0])), 'most points')),
      h('div.hs-list', log.slice(0, 8).map((g) => row(g, `${g.points.join(' : ')} points${g.daily ? ', game of the day' : ''}`))));
  }

  others() {
    const st = store.stats;
    const rows = Object.entries(st.games).sort((a, b) => b[1].last - a[1].last);
    if (!rows.length) return [h('h2', 'Other games'), h('p.muted', 'The other games you finish show up here.')];
    return [
      h('h2', 'Other games'),
      h('div.game-records', rows.map(([gid, r]) => {
        const meta = store.gameMeta(gid) || { name: gid, icon: 'puzzle' };
        return h('div.record', h('span.title-icon', icon(meta.icon)),
          h('div.grow', h('strong', meta.name), h('div.small.muted', `${r.played} played \u{B7} last ${timeAgo(r.last)}${r.best != null ? ` \u{B7} best ${fmt(r.best)}` : ''}`),
            splitBar([{ value: r.win, color: 'var(--good)', label: 'W' }, { value: r.draw, color: 'var(--muted)', label: 'D' }, { value: r.loss, color: 'var(--bad)', label: 'L' }])),
          h('a.btn.small', { href: `#/game/${gid}` }, icon('play'), 'Play'));
      })),
      this.recent.length ? h('h2', 'Watch again') : null,
      h('div.hs-list', this.recent.map((g) => h('a.hs-row', { class: g.outcome === 'win' ? 'won' : '', href: `#/game/${g.game}?replay=${g.id}` },
        h('span.grow', h('b', (store.gameMeta(g.game) || { name: g.game }).name), h('small', `${{ win: 'won', loss: 'lost', draw: 'draw' }[g.outcome] || g.outcome}, ${g.steps} steps, ${timeAgo(g.ts)}`)),
        this.opponents(g), icon('history')))),
    ].filter(Boolean);
  }

  /* The bots you played against, as level symbols. */
  opponents(g) {
    const d = this.details[g.game];
    if (!d || !g.bots?.length) return null;
    return h('span.row', g.bots.map((b) => levelIcon(botLevel(d, b), 14)));
  }
}

/* One finished game: who was there, who won, and the points (yours first). */
const row = (g, text) => h('div.hs-row', { class: g.won ? 'won' : '' },
  h('span.hs-faces', g.rivals.map((id) => h('i', { html: face(RIVALS[id]?.kind || 'hedgehog', g.won ? 'sad' : g.winner === id ? 'glad' : 'calm', 34) }))),
  h('span.grow', h('b', g.won ? `You beat ${names(g.rivals)}` : RIVALS[g.winner] ? `${shortName(g.winner)} won` : 'A draw'), h('small', `${text}, ${timeAgo(g.at / 1000)}`)),
  g.won ? icon('trophy') : null);
const names = (ids) => ids.map(shortName).join(', ').replace(/, ([^,]*)$/, ' and $1');
const stat = (n, label) => h('div', h('b.num', String(n)), h('small', label));
function fmt(x) { return Number.isInteger(x) ? String(x) : x.toFixed(1); }

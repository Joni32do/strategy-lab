/* The front door of a game: a picture, who comes along, one big button.
 *
 * A game describes itself with a plain object (see kritzel/page.js):
 *   {id, name, after, rivals: {ids, tag(id), max, start}, seg: [[key, items, title]], defaults,
 *    Table, fresh(opts), scene(el, opts), rules(start), today, puzzle: {done, open}} */

import { clear, h, local, randomSeed } from '../dom.js';
import { icon } from '../icons.js';
import { go } from '../router.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { RIVALS, shortName } from '../kiesel/rivals.js';
import { SEAT_COLOR, face } from '../kiesel/art.js';
import { setFeedbackContext } from '../ui/feedback.js';
import { dropSaved, gamesLog, savedGame } from './stage.js';
import { hash } from './rng.js';

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** How many days in a row the daily game was played. */
export function streak(id) {
  const days = new Set(gamesLog(id).filter((g) => g.daily).map((g) => g.daily));
  let k = 0; const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { k += 1; d.setDate(d.getDate() - 1); }
  return k;
}
/** Everybody gets the same game and the same rivals on the same day. */
export function dailyOpts(game, key = dayKey()) {
  const seed = hash(`${game.id} ${key}`); const { ids, start } = game.rivals; const k = start.length;
  const from = seed % ids.length; const step = 1 + (Math.floor(seed / 7) % (ids.length - 1));
  const rivals = Array.from({ length: k }, (_, i) => ids[(from + i * step) % ids.length]).filter((x, i, a) => a.indexOf(x) === i);
  return { ...game.defaults, ...(game.today?.(seed) || {}), rivals, seed, daily: key };
}

export function makePage(game) {
  const { id } = game; const OPTS = `lab.${id}.opts`;
  return class TablePage {
    async mount(el, params = {}) {
      this.el = el;
      document.body.classList.add('kiesel-on'); document.body.dataset.table = id;
      this.root = h('div.kt-door', { class: id });
      el.append(this.root);
      const had = local.get(OPTS, {});
      this.opts = { ...game.defaults, rivals: game.rivals.start, ...had };
      this.opts.rivals = this.opts.rivals.filter((x) => game.rivals.ids.includes(x)).slice(0, game.rivals.max);
      if (!this.opts.rivals.length) this.opts.rivals = game.rivals.start.slice();
      const old = savedGame(id);
      if (params.go === 'on' && old) this.play(old);
      else if (params.go === 'daily') this.play(game.fresh(dailyOpts(game)));
      else if (params.go === 'new') this.play(game.fresh({ ...this.opts, seed: params.seed ? +params.seed : null }));
      else if (params.go === 'puzzle') this.puzzle(+params.k || 0);
      else { this.door(); if (params.show) game.rules(params.show); }
    }

    unmount() { setFeedbackContext(null); this.gone = true; this.off?.(); this.table?.stop(); this.table = null; document.body.classList.remove('kiesel-on'); delete document.body.dataset.table; }

    back() { dropSaved(id); this.table?.stop(); dropSaved(id); this.table = null; clear(this.el).append(this.root); this.door(); }

    play(g) {
      this.table?.stop(); this.off?.(); this.off = null;
      if (!g.daily) local.set(OPTS, { ...this.opts, rivals: g.opts.rivals });
      const root = h('div.kt', { class: id });
      clear(this.el).append(root);
      this.table = new game.Table(root, g, {
        onExit: () => go('/'),
        onAgain: ({ same = false, fresh = false } = {}) => {
          if (same) this.play(game.fresh({ ...g.opts }));
          else if (fresh) this.play(game.fresh({ ...g.opts, seed: null, daily: null }));
          else this.back();
        },
      });
      setFeedbackContext(() => ({ id, name: game.name, view: 'table', replay: JSON.stringify({ ...g, game: id, story: [], log: [] }) }));
      window.table = this.table;                    // for tests and the curious
      this.table.start();
    }

    /** Puzzles have numbers: the first unsolved one, or number k. */
    async puzzle(k = 0) {
      const g = await game.puzzle.make(k || game.puzzle.next(this.opts), this.opts);
      if (this.gone) return;
      this.table?.stop(); this.off?.(); this.off = null;
      const root = h('div.kt', { class: `${id} puzzle` });
      clear(this.el).append(root);
      this.table = new game.puzzle.Table(root, g, {
        onExit: () => { this.table?.stop(); this.table = null; clear(this.el).append(this.root); this.door(); },
        onAgain: ({ next = false } = {}) => this.puzzle(g.opts.puzzle + (next ? 1 : 0)),
      });
      setFeedbackContext(() => ({ id, name: `${game.name}, puzzle ${g.opts.puzzle}`, view: 'puzzle', replay: '' }));
      window.table = this.table;
      this.table.start();
    }

    door() {
      this.off?.();
      const { opts } = this; const save = () => local.set(OPTS, opts);
      const old = savedGame(id); const log = gamesLog(id);
      const scene = h('div.kd-isle');
      const draw = () => { this.off?.(); this.off = game.scene(scene, opts) || null; };
      const crowd = h('div.kd-crowd', { class: `n${game.rivals.ids.length}` });
      const names = () => opts.rivals.map(shortName).join(', ').replace(/, ([^,]*)$/, ' and $1');
      const drawCrowd = () => crowd.replaceChildren(...game.rivals.ids.map((r) => {
        const on = opts.rivals.includes(r); const won = log.filter((g) => g.won && g.rivals.includes(r)).length;
        return h('button.kd-rival', { class: on ? 'on' : '', style: { '--c': SEAT_COLOR[r] }, 'aria-pressed': on ? 'true' : 'false', onclick: () => {
          play('pop'); knock();
          if (on) { if (opts.rivals.length > 1) opts.rivals = opts.rivals.filter((x) => x !== r); } else opts.rivals = [...opts.rivals, r].slice(-game.rivals.max);
          save(); drawCrowd();
          tag.textContent = `${RIVALS[r].name}: ${game.rivals.tag(r)}`;
        } }, h('span', { html: face(RIVALS[r].kind, on ? 'happy' : 'calm', 54) }), h('b', shortName(r)), h('small', '★'.repeat(RIVALS[r].level)),
        won ? h('i.medal', { title: `Beaten ${won} times` }, icon('check')) : null);
      }));
      const tag = h('p.kd-tag', `${names()} ${opts.rivals.length > 1 ? 'are' : 'is'} waiting.`);
      const seg = ([key, items, title]) => {
        const box = h('div.kd-seg', items.map(([v, label, small]) => {
          const b = h('button', { class: opts[key] === v ? 'on' : '', onclick: () => { opts[key] = v; save(); play('tap'); for (const x of b.parentElement.children) x.classList.toggle('on', x === b); draw(); } }, h('b', label), small ? h('small', small) : null);
          return b;
        }));
        return title ? h('div.kd-line', h('span', title), box) : box;
      };
      const today = log.find((g) => g.daily === dayKey()); const days = streak(id);
      const { puzzle } = game; const solved = puzzle ? puzzle.done(opts) : 0;
      this.root.replaceChildren(
        h('header.kd-top', h('a.kt-round', { href: '#/', 'aria-label': 'Home' }, icon('back')),
          h('div.kd-title', h('h1', game.name), h('small', game.after)),
          h('button.kt-round', { 'aria-label': 'How to play', onclick: () => { play('tap'); game.rules('rules'); } }, icon('help'))),
        h('div.kd-scene', scene,
          h('div.kd-chips',
            h('button.kd-chip', { class: log.length ? '' : 'first', onclick: () => { play('pop'); knock(); game.rules(log.length ? 'best' : 'rules'); } }, icon(log.length ? 'target' : 'play'), log.length ? 'The best way to play' : 'New here? One minute'),
            puzzle ? h('button.kd-chip', { onclick: () => { play('pop'); knock(); this.puzzle(); } }, icon('puzzle'), solved ? `Puzzles, ${solved} stars` : 'Puzzles') : null)),
        h('div.kd-sheet', crowd, tag, (game.seg || []).map(seg),
          h('div.kd-go',
            old ? h('button.kt-btn', { onclick: () => { play('tap'); this.play(old); } }, icon('play'), 'Continue') : h('button.kt-btn', { class: today ? 'done' : '', onclick: () => { play('tap'); this.play(game.fresh(dailyOpts(game))); } },
              icon(today?.won ? 'check' : 'sun'), h('span', 'Game of the day', h('small', days > 1 ? `${days} days in a row` : today ? (today.won ? 'won' : 'try again') : dailyOpts(game).rivals.map(shortName).join(' and ')))),
            h('button.kt-btn.go', { onclick: () => { play('star'); knock('firm'); this.play(game.fresh({ ...opts, seed: randomSeed() })); } }, 'Play'))));
      drawCrowd(); draw();
    }
  };
}

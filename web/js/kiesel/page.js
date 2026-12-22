/* Kiesel's front door (#/kiesel) and the table (#/kiesel/play).
 *
 * The door shows the island you are about to play: shuffle until you like
 * it, pick who comes along, go. House rules are folded away. */

import { clear, h, local, randomSeed } from '../dom.js';
import { icon } from '../icons.js';
import { go } from '../router.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { newGame, points } from './engine.js';
import { RIVALS, RIVAL_IDS, shortName } from './rivals.js';
import { SEAT_COLOR, face } from './art.js';
import { Board } from './board.js';
import { Table, dropSaved, freshGame, savedGame } from './table.js';
import { gamesLog } from './finale.js';
import { openRules } from './tour.js';
import { found } from '../secrets/found.js';
import { lumi } from './lumi.js';
import { setFeedbackContext } from '../ui/feedback.js';

const OPTS = 'lab.kiesel.opts';
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hash = (t) => { let x = 2166136261; for (const c of t) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };

/** Everybody gets the same island and the same rivals on the same day. */
export function dailyGame(key = dayKey()) {
  const seed = hash(`kiesel ${key}`);
  const crowd = ['hilde', 'pip', 'brack', 'rocco', 'vera'];
  const a = seed % 5; const b = (a + 1 + (Math.floor(seed / 5) % 4)) % 5;
  return { rivals: [crowd[a], crowd[b]], goal: 7, pebbles: true, dice: 'wild', seed, daily: key };
}
export function dailyStreak() {
  const days = new Set(gamesLog().filter((g) => g.daily).map((g) => g.daily));
  let k = 0; const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { k += 1; d.setDate(d.getDate() - 1); }
  return k;
}

export class KieselPage {
  async mount(el, params = {}) {
    this.el = el;
    document.body.classList.add('kiesel-on');
    this.root = h('div.kt-door');
    el.append(this.root);
    this.opts = { rivals: ['hilde', 'pip'], goal: 7, pebbles: true, dice: 'wild', ...local.get(OPTS, {}) };
    this.opts.rivals = this.opts.rivals.filter((id) => RIVALS[id]).slice(0, 3);
    this.seed = randomSeed();
    if (params.go === 'on' && savedGame()) this.play(savedGame());
    else if (params.go === 'daily') this.play(freshGame(dailyGame()));
    else if (params.go === 'new') this.play(freshGame({ ...this.opts, seed: this.seed }));
    else this.door();
  }

  unmount() { setFeedbackContext(null); this.table?.stop(); this.table = null; document.body.classList.remove('kiesel-on'); }

  play(game) {
    this.table?.stop();
    local.set(OPTS, { rivals: game.daily ? this.opts.rivals : game.opts.rivals, goal: game.daily ? this.opts.goal : game.opts.goal, pebbles: this.opts.pebbles, dice: this.opts.dice });
    const root = h('div.kt');
    clear(this.el).append(root);
    this.table = new Table(root, game, {
      onExit: () => go('/'),
      onAgain: ({ same = false, fresh = false } = {}) => {
        if (same) this.play(freshGame({ ...game.opts }));
        else if (fresh) this.play(freshGame({ ...game.opts, seed: null, daily: null }));
        else { dropSaved(); this.table.stop(); dropSaved(); this.table = null; clear(this.el).append(this.root); this.door(); }
      },
    });
    setFeedbackContext(() => ({ id: 'kiesel', name: 'Kiesel', view: 'table', replay: JSON.stringify({ ...game, game: 'kiesel', marks: [], story: [] }) }));
    window.kiesel = this.table;                    // for tests and the curious
    this.table.start();
  }

  door() {
    const { opts } = this;
    const save = () => local.set(OPTS, opts);
    const old = savedGame();
    const log = gamesLog();
    const draw = (again = false) => {
      const s = newGame({ players: opts.rivals.length + 1, seed: this.seed });
      const board = new Board(s.isle, opts.rivals.map((id) => SEAT_COLOR[id]));
      board.draw(s, { fresh: false });
      if (again) board.el.classList.add('deal');
      isle.replaceChildren(board.el);
    };
    const isle = h('div.kd-isle');
    const crowd = h('div.kd-crowd');
    const drawCrowd = () => crowd.replaceChildren(...RIVAL_IDS.map((id) => {
      const on = opts.rivals.includes(id);
      const won = log.filter((g) => g.won && g.rivals.includes(id)).length;
      return h('button.kd-rival', { class: on ? 'on' : '', style: { '--c': SEAT_COLOR[id] }, 'aria-pressed': on ? 'true' : 'false', onclick: () => {
        play('pop'); knock();
        if (on) { if (opts.rivals.length > 1) opts.rivals = opts.rivals.filter((x) => x !== id); } else { opts.rivals = [...opts.rivals, id].slice(-3); }
        save(); drawCrowd();
        tag.textContent = `${RIVALS[id].name}: ${RIVALS[id].tag}`;
      } }, h('span', { html: face(RIVALS[id].kind, on ? 'happy' : 'calm', 54) }), h('b', shortName(id)),
      h('small', id === 'lumi' ? (lumi().lessons ? `${lumi().lessons} lessons` : 'new here') : '★'.repeat(RIVALS[id].level)),
      found(`head-${id}`) ? h('i.medal', { title: `Beaten ${won} times` }, icon('check')) : null);
    }));
    const tag = h('p.kd-tag', opts.rivals.map((id) => shortName(id)).join(', ').replace(/, ([^,]*)$/, ' and $1') + ' are waiting.');
    const seg = (key, items) => h('div.kd-seg', items.map(([v, label, small]) => {
      const b = h('button', { class: opts[key] === v ? 'on' : '', onclick: () => { opts[key] = v; save(); play('tap'); for (const x of b.parentElement.children) x.classList.toggle('on', x === b); } }, h('b', label), small ? h('small', small) : null);
      return b;
    }));
    const today = log.find((g) => g.daily === dayKey());
    const streak = dailyStreak();
    this.root.replaceChildren(
      h('header.kd-top', h('a.kt-round', { href: '#/', 'aria-label': 'Home' }, icon('back')),
        h('div.kd-title', h('h1', 'Kiesel'), h('small', 'Our Siedler')),
        h('button.kt-round', { 'aria-label': 'How to play', onclick: () => { play('tap'); openRules(); } }, icon('help'))),
      h('div.kd-scene', isle, h('button.kd-shuffle', { onclick: () => { this.seed = randomSeed(); play('shake'); knock(); draw(true); } }, icon('shuffle'), 'Other island')),
      h('div.kd-sheet',
        crowd, tag,
        seg('goal', [[7, 'Short', '7 points'], [10, 'Long', '10 points']]),
        h('details.kd-house', h('summary', 'House rules'),
          h('div', h('p', 'Dice'), seg('dice', [['wild', 'Wild', 'pure luck'], ['fair', 'Bag', 'evens out']])),
          h('div', h('p', 'Pebbles for rolls that pay nothing'), seg('pebbles', [[true, 'Yes'], [false, 'No']]))),
        h('div.kd-go',
          old ? h('button.kt-btn', { onclick: () => { play('tap'); this.play(old); } }, icon('play'), `Continue, ${points(old.s, 0)} of ${old.s.goal}`) : h('button.kt-btn', { class: today ? 'done' : '', onclick: () => { play('tap'); this.play(freshGame(dailyGame())); } },
            icon(today?.won ? 'check' : 'sun'), h('span', 'Island of the day', h('small', streak > 1 ? `${streak} days in a row` : today ? (today.won ? 'won' : 'try again') : dailyGame().rivals.map(shortName).join(' and ')))),
          h('button.kt-btn.go', { onclick: () => { play('star'); knock('firm'); this.play(freshGame({ ...opts, seed: this.seed })); } }, 'Play'))));
    draw(); drawCrowd();
  }
}

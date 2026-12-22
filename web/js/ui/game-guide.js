/* The guided view of a game.
 *
 *   Rules            a few pages, each a small film on the real board
 *                    (strategy_lab/learn/guides.py)
 *   How a computer   the position you are playing right now, taken apart
 *   sees it          into state, moves, chance and reward, and then: how
 *                    much of it may the machine forget?
 *
 *   openGameGuide(page, 'rules' | 'mind') */

import { api } from '../api.js';
import { clear, h, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { face } from '../kiesel/art.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { discover } from '../secrets/found.js';
import { bestBox, drawScene, place } from './board.js';
import { openGuide } from './guide.js';
import { toast } from './shell.js';

const FACES = ['hedgehog', 'squirrel', 'otter', 'boar'];
const MAX_ZOOM = 1.7;
const cache = new Map();

/* "rolls again" -> "roll again", for lines about you. */
const plain = (w) => (/(ss|sh|ch|x|z)es$/.test(w) ? w.slice(0, -2) : /[^aeiou]ies$/.test(w) ? `${w.slice(0, -3)}y` : w === 'goes' ? 'go' : /[a-z]s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w);
const youText = (t) => t.replace(/^\w+/, plain).replace(/(\band |, |: )([a-z]+s)(?= |$)/g, (_, a, w) => a + plain(w));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const dot = (t) => (!t ? '' : /[.!?]$/.test(t) ? cap(t) : `${cap(t)}.`);
/* The model texts are written for the lens: drop the jargon here. */
const simple = (t) => (t || '').replace(/;? ?gamma[^.;]*/g, '').replace(/^\(([^()]*)\)$/, '$1');

/* One board in the viewer, with the scores above and a line of text below. */
class Film {
  constructor(stage, names) {
    this.names = names;
    this.views = [];
    this.scores = h('div.gg-scores');
    this.area = h('div.board-area');
    this.frame = h('div.gg-frame', this.area);
    this.line = h('div.gg-line');
    this.el = h('div.gg', this.scores, this.frame, this.line);
    stage.append(this.el);
    this.watch = new ResizeObserver(() => this.fit());
    this.watch.observe(this.frame);
  }

  async show(scene, mine = false) {
    this.views = await drawScene(this.area, this.views, scene, { onAction() {}, interactive: () => false, names: this.names, viewer: 0 });
    this.area.classList.toggle('interactive', mine);
    this.drawScores(scene);
    this.fit();
  }

  fit() {
    const w = this.frame.clientWidth - 20; const hgt = this.frame.clientHeight - 20;
    if (!this.area.childElementCount || w <= 0 || hgt <= 0) return;
    place(this.area, bestBox(this.area, w, hgt, MAX_ZOOM), w, hgt, MAX_ZOOM);
  }

  drawScores(scene) {
    const rows = (scene.players || []).filter((p) => p.score != null);
    const old = this.last || [];
    clear(this.scores).append(...rows.map((p, i) => h('span', { class: `${p.active ? 'on' : ''}${old[i] != null && old[i] !== p.score ? ' new' : ''}`, style: { '--pc': `var(--p${(p.owner ?? i) % 6})` } },
      this.who(p.owner ?? i, 24), h('b.num', String(p.score)))));
    this.last = rows.map((p) => p.score);
  }

  who(p, size = 30) {
    if (p === 0) return h('em', 'You');
    if (p < 0) return h('span.gg-pic', icon('dice'));
    return h('span.gg-pic', { html: face(FACES[(p - 1) % 4], 'calm', size) });
  }

  say(f) {
    clear(this.line);
    if (!f?.text) return;
    this.line.append(h('div', this.who(f.player), h('span', f.player === 0 ? youText(f.text) : cap(f.text))));
  }

  /* Your move: tap the field on the board, or the button below it. */
  async tap(f) {
    const key = JSON.stringify(f.action);
    let el = [...this.area.querySelectorAll('[data-action]')].find((e) => e.dataset.action === key);
    if (!el) {
      el = h('button.move', { tabIndex: -1 }, f.label);
      clear(this.line).append(el);
      await sleep(500);
    }
    el.classList.add('gg-tap');
    await sleep(750);
    el.classList.remove('gg-tap');
  }

  end() { this.watch.disconnect(); }
}

/* A page of the rules: its moment, played over and over. */
function filmStep(page, names) {
  return {
    title: page.title,
    text: page.text,
    show(stage, { alive }) {
      const film = new Film(stage, names);
      const { frames } = page;
      (async () => {
        for (let round = 0; alive(); round += 1) {
          film.last = null;
          await film.show(frames[0].scene, frames[1]?.player === 0);
          film.say(null);
          if (frames.length === 1) return;
          await sleep(round ? 700 : 900);
          for (let i = 1; i < frames.length; i += 1) {
            const f = frames[i];
            if (!alive()) return;
            if (f.player === 0 && f.label != null) await film.tap(f);
            if (!alive()) return;
            await film.show(f.scene, frames[i + 1]?.player === 0);
            film.say(f);
            if (!round) { if (f.player < 0) play('land'); else play('pebble', i % 4); if (f.player === 0) knock(); }
            await sleep(f.player < 0 ? 1200 : 1500);
          }
          await sleep(1600);
        }
      })();
      return () => film.end();
    },
  };
}

const MARK = {
  true: ['Remembers enough', 'good', 'glad'],
  approx: ['Nearly enough', 'some', 'think'],
  false: ['Forgets too much', 'bad', 'shock'],
};

/* The game as a machine sees it, on the position in front of you. */
function mindSteps(page, guide, names) {
  const full = guide.models.find((m) => m.markov === true) || guide.models[0];
  const now = page.state?.scene?.parts ? page.state : { scene: guide.pages[0].frames[0].scene, legal: [] };
  const board = async (stage) => { const f = new Film(stage, names); await f.show(now.scene, true); return f; };
  return [
    { title: 'What a computer sees', text: 'No fun, no friends, no nerves. Every game is made of the same four things.',
      show(stage) {
        const tile = (ic, t, x, i) => h('div', { style: { animationDelay: `${i * 0.22}s` } }, icon(ic), h('b', t), h('small', x));
        stage.append(h('div.gg-four', tile('layers', 'State', 'What is on the table?', 0), tile('compass', 'Moves', 'What can I do?', 1),
          tile('dice', 'Chance', 'Where will I end up?', 2), tile('star', 'Reward', 'Was that good?', 3)));
      } },
    { title: 'A photo of the game', text: `This is a state: everything it has to know to go on. ${dot(simple(full.state))}`,
      async show(stage) {
        const f = await board(stage);
        f.frame.classList.add('photo'); play('flip');
        if (full.size) f.line.append(h('div', icon('layers'), h('span', h('b', 'How big is that? '), dot(full.size))));
        return () => f.end();
      } },
    { title: 'What can I do?', text: `The moves: ${dot(full.actions).replace(/^./, (c) => c.toLowerCase())}`,
      async show(stage) {
        const f = await board(stage);
        const n = now.legal?.length || 0;
        if (n) f.line.append(h('div', icon('compass'), h('span', h('b', `${n} right now. `), n > 1 ? 'It looks at every single one.' : 'Not much of a choice.')));
        f.area.classList.add('gg-moves');
        return () => f.end();
      } },
    { title: 'And then?', text: dot(full.transition || 'Dice, cards or the other player decide where you land. The machine only learns how likely each place is.'),
      show(stage, { alive }) {
        const box = h('div.gg-fan', { html: fanSvg() }); stage.append(box);
        const count = [0, 0, 0, 0]; let n = 0;
        const odds = [0.1, 0.4, 0.3, 0.2];
        (async () => {
          const ball = box.querySelector('.ball');
          await sleep(500);
          while (alive()) {
            let r = Math.random(); let k = 0; while (k < 3 && (r -= odds[k]) > 0) k += 1;
            ball.style.transition = 'none'; ball.style.transform = 'translate(0, 0)'; ball.style.opacity = 1; await sleep(60);
            ball.style.transition = ''; ball.style.transform = 'translate(94px, 0)'; await sleep(n < 6 ? 420 : 160);
            if (!alive()) return;
            ball.style.transform = `translate(222px, ${-87 + k * 58}px)`; await sleep(n < 6 ? 480 : 190);
            if (!alive()) return;
            ball.style.opacity = 0;
            count[k] += 1; n += 1;
            box.querySelectorAll('.pile').forEach((e, i) => { e.setAttribute('width', (count[i] / Math.max(...count)) * 52); });
            box.querySelectorAll('.pct').forEach((e, i) => { e.textContent = `${Math.round((100 * count[i]) / n)}%`; });
            if (n > 260) return;
          }
        })();
      } },
    { title: 'Was that good?', text: `${dot(simple(full.reward))} That number is all it ever wants. It does not know what winning is.`,
      show(stage) {
        stage.append(h('div.gg-reward', h('div', { html: face('firefly', 'glad', 120) }, h('b.plus', '+1')), h('div', { html: face('firefly', 'sad', 120) }, h('b.minus', '\u{2212}1'))));
      } },
    { title: 'What may it forget?', text: 'Less to remember means faster to learn. Forget too much, and it plays blind. Tap one.',
      show(stage) {
        const box = h('div.gg-models'); const seen = new Set();
        const draw = (on) => {
          clear(box).append(...guide.models.map((m, i) => {
            const [label, tone, mood] = MARK[String(m.markov)] || MARK.approx;
            return h('button', { class: `tone-${tone}${on === i ? ' on' : ''}`, onclick: () => { play('flip'); seen.add(i); draw(on === i ? -1 : i); if (seen.size === guide.models.length) discover('state'); } },
              h('span.gg-pic', { html: face('firefly', mood, 44) }), h('span', h('b', m.name), h('small', label)),
              on === i ? h('p', dot(m.state), h('br'), m.note) : null);
          }), page.setView && page.detail?.playableByHuman ? h('a.toy-link', { onclick: () => { document.querySelector('.guide-x')?.click(); page.setView('lab'); } }, 'Build your own player in the lab') : null);
        };
        draw(-1); stage.append(box);
      } },
  ];
}

/* State, action, and a fan of places where you may end up. */
function fanSvg() {
  const y = (i) => 113 + (i - 1.5) * 58;
  return `<svg viewBox="0 0 340 226" role="img" aria-label="From one state, a move leads to several places, some more often than others">
    <path d="M34 113H128" class="arm"/>${[0, 1, 2, 3].map((i) => `<path d="M128 113C176 113 196 ${y(i)} 246 ${y(i)}" class="arm" style="stroke-width:${[2, 7, 5, 3.5][i]}"/>`).join('')}
    <circle cx="34" cy="113" r="21" class="st"/><text x="34" y="156">now</text><circle cx="128" cy="113" r="10" class="ac"/><text x="128" y="142">your move</text>
    ${[0, 1, 2, 3].map((i) => `<circle cx="256" cy="${y(i)}" r="17" class="st s${i}"/><rect x="280" y="${y(i) - 5}" width="0" height="10" rx="4" class="pile"/><text x="282" y="${y(i) - 9}" class="pct"></text>`).join('')}
    <circle cx="34" cy="113" r="9" class="ball"/></svg>`;
}

export async function openGameGuide(page, start = 'rules') {
  play('tap');
  const { id } = page;
  let guide = cache.get(id);
  if (!guide) {
    try { guide = await api.guide(id); cache.set(id, guide); } catch (e) { toast(e.message, { tone: 'bad' }); return; }
  }
  if (page.alive === false) return;
  const n = page.detail?.players || 2;
  const names = Array.from({ length: n }, (_, i) => (i === 0 ? 'You' : n === 2 ? 'Bot' : page.detail.seats[i]));
  const tracks = [{ id: 'rules', label: 'Rules', icon: 'book', steps: guide.pages.map((p) => filmStep(p, names)),
    extra: page.openLab ? { label: 'Every detail', on: () => page.openLab('rules') } : null }];
  if (guide.models?.length) tracks.push({ id: 'mind', label: 'As a computer', icon: 'brain', steps: mindSteps(page, guide, names) });
  openGuide({ title: page.detail?.name || 'Rules', tracks, start, cls: 'game' });
}

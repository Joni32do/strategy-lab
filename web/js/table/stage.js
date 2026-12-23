/* The stage: what every table of our own games shares. Rivals with faces that
 * talk, things that fly through the air, big words, one line that says what
 * to do, a hurry button, saving.
 *
 * A table extends Stage, builds its own middle and hand, and plays events one
 * after another (the state has changed long before the picture catches up). */

import { h, local, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { confetti } from '../ui/celebrate.js';
import { RIVALS, shortName } from '../kiesel/rivals.js';
import { SEAT_COLOR, face, youFace } from '../kiesel/art.js';

export const YOU = 0;
export const FAST = 'lab.kiesel.fast';       // one switch for all tables; the name is from the first one

/* A running game and the results of finished ones, per kind of game. */
export const savedGame = (id) => { const g = local.get(`lab.${id}.game`); return g?.v === 1 && g.s?.phase !== 'over' ? g : null; };
export const dropSaved = (id) => local.remove(`lab.${id}.game`);
export const gamesLog = (id) => local.get(`lab.${id}.log`, []);

/** After a quick drag, Chrome swallows the click of the next tap. If a finger
 * lifts from a button and no click follows, click it. */
export function rescueTaps(root) {
  let down = null; let timer = 0; let saved = 0;
  root.addEventListener('pointerdown', (e) => { down = e.target.closest('button'); }, true);
  root.addEventListener('pointerup', (e) => {
    const b = e.target.closest('button');
    if (e.pointerType !== 'touch' || !b || b !== down) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (b.isConnected && !b.disabled) { b.click(); saved = performance.now(); } }, 90);
  }, true);
  root.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    clearTimeout(timer);
    if (performance.now() - saved < 400) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
}

export class Stage {
  /** @param id 'kiesel', 'bimmel' ...: names the save game
   * @param root an empty element   @param game {s, opts: {rivals}, minds} */
  constructor(id, root, game, { onExit, onAgain }) {
    Object.assign(this, { id, root, game, onExit, onAgain });
    this.s = game.s; this.minds = game.minds || []; this.n = game.s.n;
    this.ids = ['you', ...game.opts.rivals];
    this.colors = this.ids.map((x) => SEAT_COLOR[x]);
    this.busy = false; this.hurry = false; this.dead = false; this.running = false;
    this.talked = Array(this.n).fill(-9);
    this.rivalsEl = h('div.kt-rivals');
    this.banner = h('div.kt-banner', { 'aria-live': 'polite' });
    this.line = h('p.kt-line', { 'aria-live': 'polite' });
    this.air = h('div.kt-air');
    this.layer = h('div.kt-layer');
  }

  /** The bar on top: back, the rivals, the menu. */
  topBar(menu) {
    return h('header.kt-top',
      h('button.kt-round', { 'aria-label': 'Leave the table', onclick: () => { play('tap'); this.onExit(); } }, icon('back')),
      this.rivalsEl,
      h('button.kt-round', { 'aria-label': 'Menu', onclick: () => { play('tap'); menu(); } }, icon('more')));
  }

  nameOf(p) { return p === YOU ? 'You' : shortName(this.ids[p]); }
  faceOf(p, mood = null, size = 46) { return p === YOU ? youFace(size) : face(RIVALS[this.ids[p]].kind, mood || this.moodFace(p), size); }
  moodFace() { return 'calm'; }

  start() { return this.run(); }
  stop() { this.dead = true; this.save(); }
  save() { if (this.s.phase === 'over') dropSaved(this.id); else local.set(`lab.${this.id}.game`, this.game); }

  /* How long things take. A tap while others play hurries them. */
  k() { return (this.hurry ? 0.28 : 1) * (local.get(FAST, false) ? 0.55 : 1) * (document.documentElement.dataset.motion === 'off' ? 0.3 : 1); }
  pause(ms) { return sleep(ms * this.k()); }

  /* --------------------------------------------------------------- rivals */
  /** One rival in the top bar. chips: small counters under the name. */
  rivalCard(p, { points, close = false, chips = [], label = '', on = false, asks = false, open = null }) {
    return h('button.kt-rival', {
      class: [on ? 'on' : '', asks ? 'asks' : ''].join(' '), style: { '--c': this.colors[p] }, 'aria-label': label || `${this.nameOf(p)}: ${points} points`,
      onclick: () => { play('tap'); open?.(p); },
    },
    h('span.kt-face', { html: this.faceOf(p) }),
    h('span.kt-rinfo', h('b', this.nameOf(p)), h('span.kt-chips', chips)),
    h('span.kt-pts', { class: close ? 'close' : '' }, String(points)));
  }

  /** Draws all rivals; card(p) gives the options above. Keeps speech bubbles. */
  drawRivals(card) {
    const keep = [...this.rivalsEl.children].map((c) => c.querySelector('.kt-say'));
    this.rivalsEl.classList.toggle('three', this.n > 3);
    this.rivalsEl.replaceChildren(...this.ids.slice(1).map((_, i) => {
      const el = this.rivalCard(i + 1, card(i + 1));
      if (keep[i]) el.append(keep[i]);
      return el;
    }));
  }
  rivalFace(p) { return this.rivalsEl.children[p - 1]?.querySelector('.kt-face'); }

  /* What a rival says; a table brings its own lines: sayLine(id, what, extra). */
  clock() { return this.s.turns; }
  sayLine() { return ''; }

  /** A short line in a speech bubble under the rival's face. */
  talk(p, what, { r = null, always = false, mood = null } = {}) {
    if (p === YOU || p < 0) return;
    if (!always && (this.clock() - this.talked[p] < 3 || Math.random() < 0.45)) return;
    this.talked[p] = this.clock();
    const text = this.sayLine(this.ids[p], what, r);
    if (text) this.bubble(p, text);
    if (text && mood) this.flash(p, mood);
  }
  bubble(p, text, ms = 2300) {
    const card = this.rivalsEl.children[p - 1];
    if (!card) return;
    for (const old of this.rivalsEl.querySelectorAll('.kt-say')) old.remove();   // one voice at a time
    const b = h('span.kt-say', { class: p === 1 ? 'first' : p === this.n - 1 ? 'last' : '' }, text);
    card.append(b);
    setTimeout(() => b.classList.add('out'), ms);
    setTimeout(() => b.remove(), ms + 400);
  }

  /** Show a feeling for a moment. */
  flash(p, mood, ms = 1700) {
    if (p === YOU) return;
    const f = this.rivalFace(p);
    if (!f) return;
    f.innerHTML = this.faceOf(p, mood);
    f.classList.remove('hop'); void f.offsetWidth; f.classList.add('hop');
    clearTimeout(f._t);
    f._t = setTimeout(() => { if (f.isConnected) f.innerHTML = this.faceOf(p); }, ms);
  }

  /* ---------------------------------------------------------------- the show */
  /** The middle of an element on the screen. */
  middle(el) { const b = (el || this.root).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }

  /** Something flies in an arc. html: a string, or an element to use as it is. */
  fly(html, from, to, { ms = 520, delay = 0, size = 34, arc = 60, end = 0.75, begin = 0.2 } = {}) {
    const own = typeof html === 'string' ? { html } : {};
    const el = h('div.kt-flying', { ...own, style: { left: `${from.x - size / 2}px`, top: `${from.y - size / 2}px`, width: `${size}px`, height: `${size}px` } });
    if (typeof html !== 'string') el.append(html);
    this.air.append(el);
    const dx = to.x - from.x; const dy = to.y - from.y;
    const k = this.k();
    const run = el.animate([
      { transform: `translate(0,0) scale(${begin})`, opacity: begin < 0.5 ? 0 : 1 },
      { transform: `translate(0,${-arc * 0.5}px) scale(1.25)`, opacity: 1, offset: 0.24, easing: 'ease-in-out' },
      { transform: `translate(${dx * 0.55}px,${dy * 0.5 - arc}px) scale(1.1)`, offset: 0.62, easing: 'ease-in' },
      { transform: `translate(${dx}px,${dy}px) scale(${end})`, opacity: 1 },
    ], { duration: Math.max(90, ms * k), delay: delay * k, fill: 'both' });
    return run.finished.then(() => el.remove(), () => el.remove());
  }

  puff({ x, y }, color) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283 + Math.random();
      const el = h('i.kt-puff', { style: { left: `${x}px`, top: `${y}px`, background: i % 2 ? '#fff' : color } });
      this.air.append(el);
      el.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 0.95 }, { transform: `translate(calc(-50% + ${Math.cos(a) * 34}px), calc(-50% + ${Math.sin(a) * 26}px)) scale(.2)`, opacity: 0 }],
        { duration: 420, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
  }
  sparkle(at, k = 26) { confetti(k, at); }

  /** A number that rises where something was won. */
  plus(text, { x, y }, tone = '') {
    const el = h('b.kt-plus', { class: tone, style: { left: `${x}px`, top: `${y}px` } }, text);
    this.air.append(el);
    el.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-150%) scale(1)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%,-220%) scale(.9)', opacity: 0 }],
      { duration: 1250, easing: 'ease-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
  }

  /** A big word over the board. */
  shout(text, tone = '') {
    const b = h('div.kt-shout', { class: tone }, text);
    this.banner.replaceChildren(b);
    setTimeout(() => b.remove(), 1500);
  }

  setLine(text, tone = '') {
    this.line.className = `kt-line ${tone}`;
    this.line.replaceChildren(...[text].flat());
    if (tone === 'no') { play('no'); this.line.classList.add('shake'); }
  }

  /** The button that stands there while the others play. */
  hurryButton() { return h('button.kt-btn.wide.quiet', { onclick: () => { this.hurry = true; play('tap'); } }, this.hurry ? 'Hurrying...' : 'Hurry up'); }

  /* Events: on_<name>(event) of the table shows each one. */
  async show(ev, a) {
    for (const x of ev) { if (this.dead) return; await this[`on_${x.e}`]?.(x, a); }
  }

  closeLayer() { this._close?.(); this._close = null; }
}

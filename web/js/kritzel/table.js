/* The table of Kritzel. Letters go from the rack to the board in three ways:
 * tap a field, then letters (they run on by themselves); tap a letter, then
 * a field; or drag. Points and "is it a word?" are live, so trying things out
 * costs nothing. rules: engine.js, word search: brain.js. */

import { clear, h, local, randomSeed, uid } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { discover } from '../secrets/found.js';
import { Stage, YOU, rescueTaps } from '../table/stage.js';
import { menu, panel, row } from '../table/panel.js';
import { applause, endBox, pickOne, pointsChart, record } from '../table/finale.js';
import { quick } from '../table/rng.js';
import {
  ALL_SEVEN, BLANK, BONUS, CELLS, CENTER, JOKER, L2, L3, RACK, SIZE, VALUE, W2, W3, apply, bagOf, canSwap, check, newGame, unseen,
} from './engine.js';
import { bestMoves } from './brain.js';
import { ABC, loadWords, spell } from './words.js';
import { WAYS, decide, sayWord } from './rivals.js';
import { openGuideOf } from './tour.js';

const LETTERS = { de: 29, en: 26 };
const small = (word) => word[0] + word.slice(1).toLowerCase();
const cross = (c, d) => (d === 1 ? c % SIZE : Math.floor(c / SIZE));       // place along direction d
export const defaultLang = () => (/^de/i.test(navigator.language || '') ? 'de' : 'en');

export function freshGame({ rivals = ['hilde'], lang = defaultLang(), seed = null, daily = null } = {}) {
  const sd = (seed ?? randomSeed()) >>> 0;
  const n = rivals.length + 1;
  return {
    v: 1, id: uid(), at: Date.now(), daily, opts: { rivals, lang, seed: sd, daily }, s: newGame({ lang, players: n, seed: sd, first: sd % n }),
    story: [], log: [], got: 0, could: 0, tops: 0, tips: 0,
  };
}

/** Position number k to think about: a game between two islanders, stopped in the middle. */
export function puzzleGame(k, lang, dict) {
  let seed = (k * 7919 + (lang === 'de' ? 17 : 91)) >>> 0;
  for (;; seed += 1) {
    const s = newGame({ lang, players: 2, seed, first: 0 }); const rnd = quick(seed);
    for (let i = 0; i < 4 + (k % 5); i++) if (s.phase !== 'over') apply(s, decide(s, s.turn, i % 2 ? 'brack' : 'pip', dict, rnd));
    if (s.phase === 'over' || s.rack[s.turn].length < RACK || s.rack[s.turn].includes(BLANK)) continue;
    if (s.turn !== YOU) { s.rack.reverse(); s.turn = YOU; }
    s.score = [0, 0];
    const [m] = bestMoves(s, YOU, dict, { min: 2, leaves: false });
    if (m && m.pts >= 18) return { v: 1, id: `puzzle-${lang}-${k}`, opts: { rivals: ['vera'], lang, seed, puzzle: k }, s, story: [], log: [], got: 0, could: 0, tops: 0, tips: 0 };
  }
}
export const stars = (pts, best) => (pts >= best ? 3 : pts >= 0.75 * best ? 2 : pts >= 0.5 * best ? 1 : 0);

export const tile = (letter, lang, cls = '') => h('span.kz-tile', { class: `${letter & JOKER || letter === BLANK ? 'joker' : ''} ${cls}` },
  h('b', letter === BLANK ? '' : ABC[letter & 31]), h('i', letter & JOKER || letter === BLANK ? '' : String(VALUE[lang][letter])));

export class WordTable extends Stage {
  constructor(root, game, hooks) {
    super('kritzel', root, game, hooks);
    this.lang = this.s.lang; this.puzzle = game.opts.puzzle || 0;
    this.next = 0;
    this.tray = this.s.rack[YOU].map((t) => this.piece(t));
    this.order = [];                      // cells in the order they were filled
    this.cursor = null; this.held = null; this.swap = null; this.dir = 1; this.last = []; this.tipAt = 0;
    this._build();
  }

  piece(t) { return { id: this.next++, t, cell: -1, letter: t === BLANK ? 0 : t }; }
  sayLine(id, what) { return sayWord(id, what); }
  save() { if (!this.puzzle) super.save(); }
  get mine() { return this.s.turn === YOU && !this.busy && !this.running && this.s.phase !== 'over'; }

  /* -------------------------------------------------------------- building */
  _build() {
    const { root } = this;
    clear(root).classList.add('kritzel');
    this.cells = Array.from({ length: CELLS }, (_, c) => {
      const b = BONUS[c];
      const el = h('div.kz-cell', { class: { [L2]: 'l2', [L3]: 'l3', [W2]: 'w2', [W3]: 'w3' }[b] || (c === CENTER ? 'center' : '') });
      if (b) el.append(h('small', b === L2 || b === W2 ? '×2' : '×3'));
      return el;
    });
    this.cursorEl = h('div.kz-cursor', { hidden: true });
    this.badge = h('div.kz-badge', { hidden: true });
    this.board = h('div.kz-board', this.cells, this.cursorEl, this.badge);
    this.scoreEl = h('button.kz-score', { onclick: () => { play('tap'); this.standing(); }, 'aria-label': 'Points' });
    this.feed = h('div.kz-feed', { 'aria-live': 'polite' });
    this.bagEl = h('button.kz-bag', { onclick: () => { play('tap'); bagPanel(this); }, 'aria-label': 'Letters left' });
    this.rackEl = h('div.kz-rack');
    this.actEl = h('div.kt-act');
    this.deck = h('footer.kt-deck', this.line, this.rackEl, this.actEl);
    this.sea = h('div.kt-sea.kz-desk', h('div.kz-paper', this.board), h('div.kz-status', this.scoreEl, this.feed, this.bagEl), this.banner);
    root.append(this.puzzle ? this.puzzleBar() : this.topBar(() => this.menu()), this.sea, this.deck, this.layer, this.air);
    this.board.addEventListener('pointerdown', (e) => this.boardDown(e));
    this.rackEl.addEventListener('pointerdown', (e) => this.rackDown(e));
    this.sea.addEventListener('pointerup', () => { if (this.running) this.hurry = true; });
    rescueTaps(root);
    this.onKey = (e) => this.key(e);
    document.addEventListener('keydown', this.onKey);
    this.drawAll();
  }

  puzzleBar() {
    return h('header.kt-top', h('button.kt-round', { 'aria-label': 'Back', onclick: () => { play('tap'); this.onExit(); } }, icon('back')),
      h('div.kz-title', h('b', `Puzzle ${this.puzzle}`), h('small', 'Which word pays most?')), h('span.kt-round'));
  }

  stop() { document.removeEventListener('keydown', this.onKey); super.stop(); }

  /* -------------------------------------------------------------- the loop */
  async run() {
    if (this.running) return;
    this.running = true;
    this.setLine('Opening the dictionary...');
    try { this.dict = await loadWords(this.lang); } catch { this.setLine('The dictionary did not load. Check your connection and come back.', 'no'); this.running = false; return; }
    if (!this.game.log.length && !this.puzzle && this.s.turn !== YOU) setTimeout(() => this.talk(1, 'hello', { always: true }), 200);
    while (!this.dead && this.s.phase !== 'over' && this.s.turn !== YOU) await this.rivalStep();
    this.running = false;
    if (this.dead) return;
    if (this.s.phase === 'over') { this.save(); await this.finale(); return; }
    this.hurry = false;
    this.yourMove();
  }

  async rivalStep() {
    const p = this.s.turn;
    this.setLine(`${this.nameOf(p)} is thinking.`);
    this.drawTop(); this.drawAct();
    await this.pause(650);
    if (this.dead) return;
    await this.play(decide(this.s, p, this.ids[p], this.dict));
    await this.pause(260);
  }

  async play(a) {
    const { s, game } = this; const ev = [];
    apply(s, a, ev);
    game.story.push(s.score.slice());
    if (this.puzzle) s.phase = 'play';
    this.save();
    await this.show(ev, a);
  }

  async act(a) {
    if (!this.mine) return;
    this.busy = true;
    this.closeLayer(); this.cursor = null; this.held = null; this.drawCursor();
    await this.play(a);
    this.busy = false;
    await this.run();
  }

  yourMove() {
    const { s, game } = this;
    play('turn'); knock();
    this.tipAt = 0; this.tip = null;
    if (this.waiting !== s.turns) {        // once per turn, in a quiet moment: what would have been possible?
      this.waiting = s.turns;
      setTimeout(() => { if (!this.dead) this.look(); }, 60);
    }
    if (!game.log.length && !this.puzzle) setTimeout(() => this.talk(1, 'hello', { always: true }), 500);
    this.judge(); this.drawAll();
  }
  look() {
    const [best] = bestMoves(this.s, YOU, this.dict, { min: 2, leaves: false });
    this.best = best || null; this.bestAt = this.s.turns;
    return this.best;
  }

  /* --------------------------------------------------------- placing letters */
  laid() { return this.order.map((c) => this.tray.find((x) => x.cell === c)).map((x) => [x.cell, x.letter, x.t === BLANK ? 1 : 0]); }
  free(c) { return !this.s.cells[c] && !this.tray.some((x) => x.cell === c); }

  put(x, c) {
    if (!this.free(c)) return;
    if (x.t === BLANK) { this.askLetter(x, c); return; }
    this.lay(x, c);
  }
  lay(x, c) {
    if (x.cell >= 0) this.order = this.order.filter((k) => k !== x.cell);
    x.cell = c; this.order.push(c);
    this.held = null;
    play('land'); knock();
    this.advance(c);
    this.judge(); this.drawAll();
    this.cells[c].querySelector('.kz-tile')?.classList.add('fall');
  }
  /** Back into the rack. */
  lift(x, quiet = false) {
    this.order = this.order.filter((c) => c !== x.cell);
    const from = x.cell; x.cell = -1; if (x.t === BLANK) x.letter = 0;
    if (!quiet) { play('tap'); this.cursor = { c: from, d: this.dir }; this.judge(); this.drawAll(); }
  }
  clearAll() { for (const x of this.tray) if (x.cell >= 0) this.lift(x, true); this.cursor = null; this.judge(); this.drawAll(); }

  /* After a letter, the cursor moves on to the next free field. */
  advance(c) {
    const lined = this.order.length > 1;
    if (lined) { const [a, b] = this.order.slice(-2); if (Math.floor(a / SIZE) !== Math.floor(b / SIZE) && a % SIZE === b % SIZE) this.dir = SIZE; else if (Math.floor(a / SIZE) === Math.floor(b / SIZE)) this.dir = 1; }
    const d = this.dir; let k = c;
    while (cross(k, d) < SIZE - 1) { k += d; if (this.free(k)) { this.cursor = { c: k, d }; return; } }
    this.cursor = null;
  }

  tapCell(c) {
    if (this.swap) return;
    const x = this.tray.find((t) => t.cell === c);
    if (x) { this.lift(x); return; }
    if (this.s.cells[c]) { this.wordInfo(c); return; }
    if (this.held) { const t = this.held; if (!this.order.length) this.dir = this.guessDir(c); this.put(t, c); return; }
    play('tap'); knock();
    if (this.cursor?.c === c) { this.dir = this.cursor.d === 1 ? SIZE : 1; } else if (!this.order.length) this.dir = this.guessDir(c);
    this.cursor = { c, d: this.dir };
    this.drawCursor(); this.judge();
  }
  /* Does a new word at c run across or down? The neighbors decide. */
  guessDir(c) {
    const { cells } = this.s; const x = c % SIZE; const y = Math.floor(c / SIZE);
    const side = (x && cells[c - 1]) || (x < SIZE - 1 && cells[c + 1]); const above = (y && cells[c - SIZE]) || (y < SIZE - 1 && cells[c + SIZE]);
    if (side && !above) return 1;
    if (above && !side) return SIZE;
    return this.dir;
  }

  tapRack(x) {
    if (!x) return;
    if (this.swap) { if (this.swap.has(x)) this.swap.delete(x); else this.swap.add(x); play('tap'); knock(); this.drawRack(); this.drawAct(); return; }
    if (x.cell >= 0) { this.lift(x); return; }
    if (this.cursor && this.free(this.cursor.c)) { this.put(x, this.cursor.c); return; }
    play('tap'); knock();
    this.held = this.held === x ? null : x;
    this.drawRack(); this.judge();
  }

  askLetter(x, c) {
    const p = panel(this, h('div.kz-letters', Array.from({ length: LETTERS[this.lang] }, (_, i) => h('button', { onclick: () => { p.close(); x.letter = i + 1; this.lay(x, c); } }, ABC[i + 1]))), { title: 'The blank can be any letter' });
  }

  /* Dragging: from the rack or from the board. A short touch counts as a tap. */
  rackDown(e) {
    if (!this.mine) return;
    const slot = e.target.closest('[data-id]');
    if (slot) this.drag(e, this.tray.find((x) => x.id === +slot.dataset.id), () => this.tapRack(this.tray.find((x) => x.id === +slot.dataset.id)));
  }
  cellAt(x, y) {
    const b = this.board.getBoundingClientRect(); const i = Math.floor(((x - b.left) / b.width) * SIZE); const j = Math.floor(((y - b.top) / b.height) * SIZE);
    return i >= 0 && j >= 0 && i < SIZE && j < SIZE ? j * SIZE + i : -1;
  }
  boardDown(e) {
    if (!this.mine) return;
    const c = this.cellAt(e.clientX, e.clientY); if (c < 0) return;
    const x = this.tray.find((t) => t.cell === c);
    if (x) this.drag(e, x, () => this.tapCell(c)); else { e.preventDefault(); const up = () => { this.board.removeEventListener('pointerup', up); if (this.mine) this.tapCell(c); }; this.board.addEventListener('pointerup', up, { once: true }); }
  }
  drag(e, x, tap) {
    e.preventDefault();
    const x0 = e.clientX; const y0 = e.clientY; let ghost = null; let over = -1;
    const lift = e.pointerType === 'mouse' ? 0 : 44;             // stay visible above the finger
    const move = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 9 || this.swap) return;
        ghost = h('div.kz-ghost', tile(x.t === BLANK && x.letter ? x.letter | JOKER : x.t, this.lang)); this.air.append(ghost);
        this.root.classList.add('dragging'); play('pop');
        (x.cell >= 0 ? this.cells[x.cell] : this.rackEl.querySelector(`[data-id="${x.id}"]`))?.classList.add('away');
      }
      ghost.style.transform = `translate(${ev.clientX}px,${ev.clientY - lift}px)`;
      const c = this.cellAt(ev.clientX, ev.clientY - lift); const ok = c >= 0 && (this.free(c) || c === x.cell) ? c : -1;
      if (ok !== over) { this.cells[over]?.classList.remove('aim'); this.cells[ok]?.classList.add('aim'); over = ok; if (ok >= 0) knock(); }
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!ghost) { if (ev.type === 'pointerup') tap(); return; }
      ghost.remove(); this.root.classList.remove('dragging'); this.cells[over]?.classList.remove('aim');
      if (over >= 0 && over !== x.cell) { if (!this.order.length) this.dir = this.guessDir(over); this.put(x, over); } else if (over < 0) {
        if (x.cell >= 0) this.lift(x, true);
        this.reorder(x, ev.clientX, ev.clientY);
        this.judge();
      }
      this.drawAll();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  reorder(x, px, py) {
    const b = this.rackEl.getBoundingClientRect();
    if (py < b.top - 50 || py > b.bottom + 60) return;
    const at = Math.max(0, Math.min(this.tray.length - 1, Math.floor(((px - b.left) / b.width) * RACK)));
    this.tray = this.tray.filter((t) => t !== x); this.tray.splice(at, 0, x);
    play('tap');
  }
  shuffleRack() {
    const old = this.tray.map((x) => x.id).join();
    for (let i = 0; i < 6 && this.tray.map((x) => x.id).join() === old; i++) this.tray.sort(() => Math.random() - 0.5);
    play('shake'); knock(); this.drawRack(true);
  }

  key(e) {
    if (!this.mine || this.swap || this._close || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.guide, .sheet-layer.open, .drawer-layer.open, .modal-layer.open')) return;
    if (e.target.closest?.('input, select, textarea')) return;      // a note to us is not a word on the board
    const letter = e.key.length === 1 ? ABC.indexOf(e.key.toUpperCase()) : -1;
    if (letter > 0) {
      const x = this.tray.find((t) => t.cell < 0 && t.t === letter) || this.tray.find((t) => t.cell < 0 && t.t === BLANK);
      if (!x) return;
      this.cursor ||= { c: this.free(CENTER) ? CENTER : this.s.cells.findIndex((_, c) => this.free(c)), d: this.dir };
      if (x.t === BLANK) x.letter = letter;
      this.lay(x, this.cursor.c);
    } else if (e.key === 'Backspace') { const c = this.order[this.order.length - 1]; if (c != null) this.lift(this.tray.find((x) => x.cell === c)); } else if (e.key === 'Enter') { if (this.now?.ok) this.commit(); } else if (e.key === ' ' && this.cursor) this.tapCell(this.cursor.c);
    else if (e.key.startsWith('Arrow')) {
      const k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE }[e.key]; let c = this.cursor?.c ?? CENTER;
      for (let i = 0; i < SIZE; i++) { const d = Math.abs(k); const at = cross(c, d); if (k < 0 ? !at : at === SIZE - 1) return; c += k; if (this.free(c)) break; }
      if (this.free(c)) { this.dir = Math.abs(k); this.cursor = { c, d: this.dir }; this.drawCursor(); }
    } else return;
    e.preventDefault();
  }

  /** What would this pay? Points at the word, one line of text, the button. */
  judge() {
    const { s } = this; const tiles = this.laid();
    this.now = tiles.length && this.dict ? check(s, tiles, this.dict) : null;
    const m = this.now;
    this.badge.hidden = !(m && m.words.length);
    if (m?.words.length) {
      const w = m.words[0].cells; const end = w[w.length - 1];
      this.badge.textContent = m.ok ? String(m.pts) : '?';
      this.badge.className = `kz-badge ${m.ok ? 'ok' : ''}`;
      this.badge.style.left = `${((end % SIZE) + 1) * (100 / SIZE)}%`; this.badge.style.top = `${(Math.floor(end / SIZE) + 1) * (100 / SIZE)}%`;
    }
    this.board.classList.toggle('fits', Boolean(m?.ok));
    if (this.mine) this.setLine(this.advice(m));
    this.drawAct();
  }
  advice(m) {
    const { s } = this;
    if (this.swap) return 'Tap the letters you want to give back.';
    if (!m) {
      if (this.held) return 'Tap a field for it.';
      if (this.cursor) return 'Now tap your letters.';
      if (this.puzzle) return 'Find the word that pays most.';
      return s.cells.some(Boolean) ? 'Your turn. Tap a field, then your letters.' : 'The first word crosses the middle.';
    }
    if (m.ok) return [h('b', m.words.map((w) => small(w.text)).join(', ')), ` for ${m.pts} points`];
    return { word: `${small(m.bad || m.words[0]?.text || '')}: not a word yet.`, gap: 'No gaps, please.', line: 'All letters in one line.', center: 'The first word crosses the middle.', alone: 'It has to touch another word.', none: 'One letter is not a word yet.' }[m.why];
  }

  commit() {
    if (!this.now?.ok) return;
    knock('firm');
    if (this.puzzle) { this.solve(); return; }
    this.act({ t: 'play', tiles: this.laid() });
  }

  /* ----------------------------------------------------------------- tips */
  /* Three steps: where, which letters, the word itself. */
  nextTip() {
    if (!this.mine) return;
    play('pop'); knock();
    if (!this.tip) {
      const top = bestMoves(this.s, YOU, this.dict, { min: 2, top: 3 });
      [this.tip] = top; this.tipAt = 0; this.game.tips += 1;
      if (!this.tip) { this.setLine('Not a single word fits. Give some letters back.'); return; }
    }
    this.clearAll();
    this.tipAt = Math.min(3, this.tipAt + 1);
    const t = this.tip; const cells = t.tiles.map(([c]) => c); this.drawAct();
    if (this.tipAt === 1) this.setLine('A good word fits here.');
    if (this.tipAt === 2) this.setLine('These letters.');
    if (this.tipAt < 3) { for (const c of cells) this.cells[c].classList.add('hint'); }
    if (this.tipAt === 2) for (const x of this.tipPieces()) this.rackEl.querySelector(`[data-id="${x.id}"]`)?.classList.add('hint');
    if (this.tipAt === 3) {
      const list = this.tipPieces();
      t.tiles.forEach(([c, letter], i) => { const x = list[i]; x.cell = c; x.letter = letter; this.order.push(c); });
      this.judge(); this.drawAll();
      const kept = this.tray.filter((x) => x.cell < 0).map((x) => x.t);
      this.setLine([h('b', small(this.now.words[0].text)), ` for ${t.pts}`, kept.length ? `, and you keep ${kept.map((k) => (k === BLANK ? 'the blank' : ABC[k])).join(' ')}` : '', '.']);
      discover('kz-keep');
    }
  }
  tipPieces() {
    const left = this.tray.slice();
    return this.tip.tiles.map(([, letter, blank]) => left.splice(left.findIndex((x) => x.t === (blank ? BLANK : letter)), 1)[0]);
  }

  /* -------------------------------------------------------------- drawing */
  drawAll() { this.drawBoard(); this.drawRack(); this.drawCursor(); this.drawTop(); this.drawStatus(); this.drawAct(); }

  drawBoard() {
    for (let c = 0; c < CELLS; c++) {
      const el = this.cells[c]; const x = this.tray.find((t) => t.cell === c);
      const key = this.s.cells[c] ? `f${this.s.cells[c]}` : x ? `m${x.letter}${x.t}` : '';
      el.classList.remove('hint', 'away');
      const on = this.last.includes(c); el.classList.toggle('last', on); if (on) el.style.setProperty('--c', this.lastColor);
      if (el.dataset.k === key) continue;
      el.dataset.k = key; el.querySelector('.kz-tile')?.remove();
      if (key) el.append(tile(this.s.cells[c] || (x.t === BLANK ? x.letter | JOKER : x.letter), this.lang, x ? 'mine' : ''));
    }
  }
  drawRack(jump = false) {
    this.rackEl.classList.toggle('swapping', Boolean(this.swap));
    this.rackEl.replaceChildren(...this.tray.map((x) => h('div.kz-slot', { dataset: { id: x.id }, class: `${x.cell >= 0 ? 'gone' : ''} ${this.held === x ? 'held' : ''} ${this.swap?.has(x) ? 'cut' : ''} ${jump ? 'jump' : ''}` }, x.cell >= 0 ? null : tile(x.t, this.lang))));
  }
  drawCursor() {
    const on = this.cursor && this.free(this.cursor.c) && this.mine; this.cursorEl.hidden = !on;
    if (!on) return;
    this.cursorEl.style.left = `${(this.cursor.c % SIZE) * (100 / SIZE)}%`; this.cursorEl.style.top = `${Math.floor(this.cursor.c / SIZE) * (100 / SIZE)}%`;
    this.cursorEl.className = `kz-cursor ${this.cursor.d === 1 ? 'across' : 'down'}`;
  }
  drawTop() {
    if (this.puzzle) return;
    const { s } = this; const top = Math.max(...s.score);
    this.drawRivals((p) => ({
      points: s.score[p], on: s.turn === p && s.phase !== 'over', close: s.score[p] === top && top > s.score[YOU] + 40,
      label: `${this.nameOf(p)}: ${s.score[p]} points`, open: () => rivalPanel(this, p),
      chips: [s.bag.length ? h('i.kz-mini', 'Aa') : h('i.kt-cards', { title: 'Letters left' }, String(s.rack[p].length))],
    }));
  }
  drawStatus() {
    const { s } = this;
    this.scoreEl.replaceChildren(h('b', String(this.puzzle ? this.game.got : s.score[YOU])), h('small', this.puzzle ? 'best try' : 'points'));
    this.scoreEl.classList.toggle('on', s.turn === YOU);
    this.bagEl.replaceChildren(h('span', { html: BAG }), h('b', String(s.bag.length)));
    this.bagEl.hidden = Boolean(this.puzzle);
    this.feed.replaceChildren(...this.game.log.slice(-3).reverse().map((x, i) => h('div', { class: i ? 'old' : '' }, h('span', { html: this.faceOf(x.p, null, 22) }), h('b', x.text), x.pts ? h('i', `+${x.pts}`) : null)));
  }
  drawAct() {
    const { s } = this;
    if (s.phase === 'over') { this.actEl.replaceChildren(); return; }
    if (!this.mine) { this.actEl.replaceChildren(this.running && s.turn !== YOU ? this.hurryButton() : h('span')); return; }
    if (this.swap) {
      const k = this.swap.size;
      this.actEl.replaceChildren(h('button.kt-btn.icon', { 'aria-label': 'Cancel', onclick: () => { this.swap = null; play('tap'); this.judge(); this.drawAll(); } }, icon('close')),
        h('button.kt-btn.go.wide', { disabled: !k || k > s.bag.length, onclick: () => { const give = [...this.swap].map((x) => x.t); this.swap = null; this.act({ t: 'swap', give }); } }, k ? `Swap ${k} ${k > 1 ? 'letters' : 'letter'}` : 'Pick letters'));
      return;
    }
    const some = this.order.length > 0; const m = this.now;
    this.actEl.replaceChildren(...[
      some ? h('button.kt-btn.icon', { 'aria-label': 'Take letters back', onclick: () => { play('card'); this.clearAll(); } }, icon('undo')) : h('button.kt-btn.icon', { 'aria-label': 'Shuffle letters', onclick: () => this.shuffleRack() }, icon('shuffle')),
      this.puzzle ? null : h('button.kt-btn.icon', { 'aria-label': 'Swap letters', onclick: () => this.startSwap() }, icon('swap')),
      this.puzzle ? null : h('button.kt-btn.icon.kz-tip', { 'aria-label': 'Give me a tip', onclick: () => this.nextTip() }, icon('lightbulb'), this.tipAt ? h('i', `${this.tipAt}/3`) : null),
      h('button.kt-btn.go.wide', { disabled: !m?.ok, onclick: () => this.commit() }, m?.ok ? `Play, ${m.pts} points` : 'Play'),
    ].filter(Boolean));
  }
  startSwap() {
    play('tap');
    if (!canSwap(this.s)) { const p = panel(this, h('div.kz-pass', h('p', 'The bag is empty. You can pass, but two quiet rounds end the game.'), h('button.kt-btn.go', { onclick: () => { p.close(); this.act({ t: 'pass' }); } }, 'Pass')), { title: 'No letters left' }); return; }
    this.clearAll(); this.swap = new Set(); this.judge(); this.drawAll();
  }

  /* ---------------------------------------------------------------- the show */
  async on_play(x) {
    const { s, game } = this; const you = x.p === YOU;
    const cells = x.tiles.map((t) => t[0]); const main = x.words[0];
    if (you) {
      const best = this.bestAt === s.turns - 1 ? this.best : null;
      const used = this.tray.filter((t) => t.cell >= 0);
      this.tray = this.tray.filter((t) => t.cell < 0); this.order = [];
      this.now = null; this.badge.hidden = true;
      game.got += x.pts; game.could += Math.max(x.pts, best?.pts || 0);
      this.last = cells; this.lastColor = this.colors[YOU];
      this.drawBoard(); this.drawRack(); this.drawAct(); this.setLine('');
      await this.jump(x.words);
      if (this.dead) return;
      this.plus(`+${x.pts}`, this.middle(this.cells[main.cells[main.cells.length - 1]]), 'good');
      const top = best && x.pts >= best.pts;
      if (top) { game.tops += 1; discover('kz-best'); }
      if (used.length === RACK) { this.shout(`All seven! +${ALL_SEVEN}`, 'good'); play('win'); knock([20, 40, 20, 40, 40]); this.sparkle(this.middle(this.board), 90); discover('kz-seven'); this.talk(1, 'seven', { always: true, mood: 'shock' }); } else if (top && x.pts >= 12) { this.shout('The best word there was!', 'good'); play('star'); knock([14, 30, 26]); this.sparkle(this.middle(this.board), 40); } else if (x.pts >= 28) { this.shout(`${small(main.text)}!`, 'good'); play('star'); } else play('coin');
      if (used.length < RACK && x.pts >= 24) for (let p = 1; p < s.n; p++) { this.flash(p, 'shock'); this.talk(p, 'wow'); }
      if (best && best.pts >= x.pts * 1.35 && best.pts - x.pts >= 8) this.missed = { pts: best.pts, tiles: best.tiles, cells: s.cells.map((v, c) => (cells.includes(c) ? 0 : v)), you: small(main.text), yours: x.pts }; else this.missed = null;
      this.logLine(x);
      await this.deal(x.got);
    } else {
      this.last = []; this.drawBoard();
      const from = this.middle(this.rivalFace(x.p));
      const jobs = x.tiles.map(([c, letter, blank], i) => {
        const t = tile(blank ? letter | JOKER : letter, this.lang);
        const size = this.cells[c].getBoundingClientRect().width;
        return this.fly(t, from, this.middle(this.cells[c]), { size, delay: i * 130, ms: 430, end: 1, arc: 40 }).then(() => {
          if (this.dead) return;
          play('land'); this.cells[c].dataset.k = `f${s.cells[c]}`; this.cells[c].querySelector('.kz-tile')?.remove(); this.cells[c].append(tile(s.cells[c], this.lang, 'fall'));
        });
      });
      await Promise.all(jobs);
      if (this.dead) return;
      this.last = cells; this.lastColor = this.colors[x.p]; this.drawBoard();
      await this.jump(x.words, true);
      this.plus(`+${x.pts}`, this.middle(this.cells[main.cells[main.cells.length - 1]]), x.pts >= 24 ? 'bad' : '');
      if (x.pts >= 22) { this.flash(x.p, 'glad'); this.talk(x.p, 'big', { always: x.pts >= 30 }); }
      this.logLine(x);
      await this.pause(420);
    }
    this.drawTop(); this.drawStatus();
  }

  /** The letters of a new word hop one after the other, up the scale. */
  async jump(words, soft = false) {
    let i = 0;
    for (const w of words) for (const c of w.cells) {
      const el = this.cells[c].querySelector('.kz-tile'); if (!el) continue;
      const k = i++;
      setTimeout(() => { if (this.dead) return; play(soft ? 'rival' : 'gain', k); if (!soft && k < 7) knock(); el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }, k * 75 * this.k());
    }
    await this.pause(i * 75 + 180);
  }
  /** New letters fly out of the bag. */
  async deal(got) {
    const fresh = got.map((t) => this.piece(t)); this.tray.push(...fresh);
    this.drawRack(); this.drawStatus();
    const slots = fresh.map((x) => this.rackEl.querySelector(`[data-id="${x.id}"]`));
    for (const el of slots) el.style.visibility = 'hidden';
    await Promise.all(fresh.map((x, i) => this.fly(tile(x.t, this.lang), this.middle(this.bagEl), this.middle(slots[i]), { size: slots[i].offsetWidth, delay: i * 80, ms: 380, end: 1 }).then(() => { play('card'); slots[i].style.visibility = ''; })));
  }
  logLine(x) {
    this.game.log.push({ p: x.p, text: x.words ? small(x.words[0].text) : x.k ? `swapped ${x.k}` : 'passed', pts: x.pts || 0 });
    this.drawStatus();
  }
  async on_swap(x) {
    this.last = []; this.logLine(x);
    if (x.p === YOU) {
      play('shake'); this.tray = this.tray.slice();
      const left = this.s.rack[YOU].slice(0, RACK - x.got.length); const keep = [];
      for (const t of left) { const i = this.tray.findIndex((y) => y.t === t && !keep.includes(y)); if (i >= 0) keep.push(this.tray[i]); }
      this.tray = keep; this.missed = null; this.drawBoard(); this.drawRack(); this.drawAct();
      discover('kz-keep');
      await this.deal(x.got);
    } else { play('shake'); this.talk(x.p, 'swap', { always: true }); await this.pause(700); }
  }
  async on_pass(x) { this.logLine(x); await this.pause(400); }

  /* ------------------------------------------------------------ the puzzle */
  solve() {
    const { game } = this; const best = this.best || this.look(); const pts = this.now.pts;
    game.got = Math.max(game.got, pts);
    const k = stars(pts, best.pts); const key = `${this.lang}${this.puzzle}`;
    const all = local.get('lab.kritzel.puzzles', {}); if (k > (all[key] || 0)) { all[key] = k; local.set('lab.kritzel.puzzles', all); }
    this.jump(this.now.words).then(() => {
      if (this.dead) return;
      play(k === 3 ? 'win' : k ? 'star' : 'tap'); if (k === 3) { this.sparkle(this.middle(this.board), 90); discover('kz-best'); }
      this.drawStatus();
      const row3 = h('div.kz-stars', [1, 2, 3].map((i) => h('i', { class: i <= k ? 'on' : '' }, icon('star'))));
      const p = panel(this, h('div.kz-solved', row3,
        h('p', k === 3 ? pickOne(['Nothing on this board pays more.', 'That is the top word!']) : `${pts} of ${best.pts} points. ${k === 2 ? 'Close!' : 'There is more on this board.'}`),
        k === 3 ? h('button.kt-btn.go', { onclick: () => { p.close(); this.onAgain({ next: true }); } }, 'Next puzzle') : h('div.kt-act',
          h('button.kt-btn', { onclick: () => { p.close(); this.reveal(best); } }, 'Show me'), h('button.kt-btn.go', { onclick: () => { p.close(); this.clearAll(); } }, 'Try again'))),
      { title: small(this.now.words[0].text) });
    });
  }
  /** Lay the best word, letter by letter, and say why. */
  async reveal(best) {
    this.clearAll(); this.tip = best; const list = this.tipPieces();
    for (let i = 0; i < list.length; i++) { list[i].cell = best.tiles[i][0]; list[i].letter = best.tiles[i][1]; this.order.push(best.tiles[i][0]); this.judge(); this.drawBoard(); this.drawRack(); play('gain', i); await this.pause(170); if (this.dead) return; }
    this.setLine([h('b', this.now.words.map((w) => small(w.text)).join(', ')), ` for ${this.now.pts} points`]);
    this.actEl.replaceChildren(h('button.kt-btn.go.wide', { onclick: () => { play('tap'); this.onAgain({ next: true }); } }, 'Next puzzle'));
  }

  /* ----------------------------------------------------------------- extras */
  menu() {
    menu(this, [
      row('lightbulb', 'Give me a tip', () => { this.closeLayer(); this.nextTip(); }),
      row('layers', 'Which letters are left?', () => bagPanel(this)),
      this.missed ? row('eye', `A word for ${this.missed.pts} was hiding`, () => missedPanel(this)) : null,
      row('target', 'The best way to play', () => { this.closeLayer(); openGuideOf(this.lang, 'best'); }),
    ], { title: `${this.s.bag.length} letters in the bag`, rules: () => openGuideOf(this.lang), quit: 'Give up this game' });
  }
  standing() { if (this.missed) missedPanel(this); else bagPanel(this); }
  wordInfo(c) {
    const { cells } = this.s; const words = [];
    for (const d of [1, SIZE]) { let a = c; while (cross(a, d) > 0 && cells[a - d]) a -= d; const w = []; for (let k = a; ; k += d) { if (!cells[k]) break; w.push(cells[k]); if (cross(k, d) === SIZE - 1) break; } if (w.length > 1) words.push(w); }
    play('tap');
    this.setLine(words.map((w) => { const code = w.map((x) => x & 31); return `${small(spell(code))} (${['', 'rare', 'known', 'everyday'][this.dict?.level(code) || 0]})`; }).join(', '));
  }

  async finale() {
    const { s, game } = this; const won = s.winner === YOU;
    if (record(this, { points: s.score.slice(), lang: this.lang })) discover('again');
    this.drawTop(); this.drawStatus();
    if (!await applause(this, { won, winner: s.winner })) return;
    const words = game.log.filter((x) => x.p === YOU && x.pts).sort((a, b) => b.pts - a.pts);
    const order = s.score.map((_, p) => p).sort((a, b) => s.score[b] - s.score[a]);
    const share = game.could ? Math.round((100 * game.got) / game.could) : 0;
    endBox(this, {
      won, winner: s.winner, title: won ? pickOne(['What a wordsmith!', 'You win!', 'The board is yours!']) : s.winner < 0 ? 'A draw!' : pickOne([`${this.nameOf(s.winner)} had the last word`, `${this.nameOf(s.winner)} wins`]),
      ranks: order.map((p) => ({ p, points: s.score[p] })),
      middle: [game.story.length > 3 ? h('section.kt-story', h('h4', 'Points, turn by turn'), pointsChart(this, [s.score.map(() => 0), ...game.story])) : null,
        words.length ? h('p.kz-bestword', 'Your best word: ', h('b', words[0].text), ` for ${words[0].pts}`) : null].filter(Boolean),
      facts: [[`${share}%`, 'of the points you could have found'], [String(game.tops), game.tops === 1 ? 'time you found the best word' : 'times you found the best word']],
      again: ['New letters', 'Same letters'],
    });
  }
}

const BAG = '<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><path d="M13 12Q4 22 6 31 8 37 20 37t14-6Q36 22 27 12Z" fill="#b5703a"/><path d="M13 12Q4 22 6 31 8 37 14 37 9 24 17 12Z" fill="#cf8b52"/><path d="M12 12h16l3-7-6 2-5-3-5 3-6-2Z" fill="#cf8b52"/><path d="M12 12.500h16" stroke="#ffd43b" stroke-width="3.500" stroke-linecap="round"/></svg>';

/* ------------------------------------------------------------------- panels */
/* What nobody has laid yet: count the board, and you know the rest. */
export function bagPanel(table) {
  const { s, lang } = table; const left = unseen(s, YOU); const all = new Uint8Array(31); for (const t of bagOf(lang)) all[t] += 1;
  const total = left.reduce((a, b) => a + b, 0); const vowels = [1, 5, 9, 15, 21, 27, 28, 29].reduce((k, t) => k + left[t], 0);
  panel(table, h('div.kz-left', h('div.kz-grid', [...all].map((n, t) => [n, t]).filter(([n]) => n).map(([n, t]) => h('div', { class: left[t] ? '' : 'none' }, tile(t, lang), h('span', Array.from({ length: n }, (_, i) => h('i', { class: i < left[t] ? 'on' : '' })))))),
    h('p.kt-note', `${total} letters are not on the board and not yours: ${s.bag.length} in the bag, ${total - s.bag.length} with the others. ${total ? `About ${Math.round((100 * vowels) / total)}% are vowels.` : ''}`),
    h('p.kt-note', 'A letter pays more, the less often it turns up in everyday words.')), { title: 'Still out there' });
  discover('kz-rare');
}

function missedPanel(table) {
  const m = table.missed; if (!m) return;
  const fresh = new Map(m.tiles.map(([c, letter, blank]) => [c, blank ? letter | JOKER : letter]));
  panel(table, h('div.kz-missed', h('div.kz-board.mini', m.cells.map((v, c) => h('div.kz-cell', { class: ['', '', 'l2', 'l3', 'w2', 'w3'][BONUS[c]] || '' }, fresh.has(c) ? tile(fresh.get(c), table.lang, 'mine') : v ? tile(v, table.lang) : null))),
    h('p.kt-note', `You played ${m.you} for ${m.yours}. These letters would have paid ${m.pts}.`)), { title: `${m.pts} points were hiding` });
}

function rivalPanel(table, p) {
  const id = table.ids[p]; const list = table.game.log.filter((x) => x.p === p && x.pts).slice(-6).reverse();
  panel(table, h('div.kt-who', h('div.kt-whotop', h('span', { html: table.faceOf(p, null, 92) }), h('div', h('p.tag', WAYS[id].tag))),
    list.length ? h('div.kz-words', list.map((x) => h('span', h('b', x.text), h('i', String(x.pts))))) : h('p.kt-note', 'Nothing on the board yet.')), { title: table.nameOf(p) });
}

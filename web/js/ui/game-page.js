/* The game page: two views of one game.
 *
 *   Play    You against a bot. The screen shows only the game: status,
 *           scores, the board, your moves and a row of icons (undo, new
 *           game, move log, rules, lenses).
 *   Watch   Opens once you have finished the game yourself. Two strategies
 *           (bot levels) play game after game. You pick the levels and the
 *           speed, finish a game at once, or keep only the most interesting
 *           games (highlights). Every game played counts in the tally.
 *
 * The browser owns the session {game, params, seed, seats, log, sid}; the
 * server replays it on every request (strategy_lab/core/session.py). In
 * Play, bots and chance step one request at a time so you can follow them.
 * In Watch, a game is played out in one request, then shown frame by frame
 * from its log, so fast-forward and highlights know the whole game.
 *
 * Rules, goals and lenses share one panel, closed by default: beside the
 * board on wide screens, over it on phones. A lens keeps its badges on the
 * board after the panel closes.
 *
 * The page fills the window, and fit() scales the board to its frame
 * (FIT_QUERY). */

import { api } from '../api.js';
import { clear, h, local, prob, randomSeed, sleep, uid } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { go } from '../router.js';
import { skin } from '../skins/registry.js';
import { ensureViews, viewClass } from '../views/registry.js';
import { lensClass } from '../lenses/registry.js';
import { conceptName } from '../lenses/lens.js';
import { md } from '../text.js';
import { closeSheet, sheet, toast } from './shell.js';
import { openCheatsheet } from './cheatsheet.js';
import { confetti } from './celebrate.js';
import { starRow } from './gallery.js';
import { botLevel, botsByLevel, levelIcon, levelPicker } from './level.js';

const CHANCE = -1;
/* Keep both in sync with the media queries in css/app.css. */
const FIT_QUERY = '(min-height: 480px)';
const WIDE_QUERY = '(min-width: 1081px)';
const NARROW_QUERY = '(max-width: 760px)';
const MAX_ZOOM = 2.2;
const MIN_ZOOM = 0.25;
/* Highlights: games played out for every game shown. */
const HIGHLIGHT_BATCH = 6;
/* Watch speed: x3 to start. The slider runs from x0.5 to x16 in doublings. */
const WATCH_SPEED = 3;
const toSlider = (speed) => 2 * (Math.log2(speed) + 1);
const fromSlider = (v) => 2 ** (v / 2 - 1);

export class GamePage {
  async mount(el, params) {
    this.el = el;
    this.id = params.id;
    this.alive = true;
    this.views = [];
    this.lenses = {};
    this.overlay = null;
    this.busy = false;
    this.paused = false;
    this.steps = [];
    this.speed = 1;
    this.view = 'play';
    this.watchToken = 0;
    this.labOpen = false;
    this.tab = local.get(`lab.tab.${this.id}`, 'rules');
    try {
      this.detail = await api.game(this.id);
    } catch (e) {
      el.append(h('div.page.narrow', h('h2', 'Game not found'), h('p', e.message), h('a.btn', { href: '#/' }, icon('map'), 'Games')));
      return;
    }
    this.meta = store.gameMeta(this.id) || {};
    if (this.meta.unlocked === false) { this.lockedScreen(); return; }
    this.build();
    this.offs = [
      store.on('reloaded', () => this.reloadRules()),
      store.on('skin', () => { this.views = []; if (this.state) this.render(this.state); }),
      store.on('profile', () => this.drawGoalsIfOpen()),
      store.on('catalog', () => { this.meta = store.gameMeta(this.id) || this.meta; this.drawSwitch(); }),
    ];
    this.keys = (e) => this.onKey(e);
    document.addEventListener('keydown', this.keys);
    if (params.replay) {
      await this.startReplay(params.replay);
    } else if (!this.detail.playableByHuman
      || (local.get(`lab.view.${this.id}`, 'play') === 'watch' && this.watchOpen())) {
      await this.setView('watch');
    } else {
      await this.enterPlay();
    }
  }

  unmount() {
    this.alive = false;
    this.watchToken += 1;
    this.fitter?.disconnect();
    (this.offs || []).forEach((f) => f());
    document.removeEventListener('keydown', this.keys);
    closeSheet();
  }

  key() { return `lab.session.v1.${this.id}`; }

  lockedScreen() {
    this.el.append(h('div.page.narrow.locked-screen', icon('lock', { size: 40 }), h('h2', this.detail.name),
      h('a.btn.primary', { href: '#/' }, icon('map'), 'Games')));
  }

  /* ------------------------------------------------------------------ layout */
  build() {
    const d = this.detail;
    const color = this.meta.chapterColor || 'slate';
    this.root = h('div.page.game-page', { style: { '--cc': `var(--c-${color})` }, dataset: { view: 'play' } });
    this.switchEl = h('div.view-switch');
    this.head = h('header.game-head',
      h('div.game-title', h('span.title-icon', icon(d.icon)), h('h1', d.name)),
      this.switchEl);
    this.statusEl = h('div.status-line');
    this.scoreEl = h('div.scoreboard');
    this.watchEl = h('div.watch-panel');
    this.boardEl = h('div.board-area');
    this.barEl = h('div.actionbar.hidden');
    this.controlsEl = h('div.controls');
    this.bannerEl = h('div.end-banner.hidden');
    this.setupEl = h('div.setup.hidden');
    this.notice = h('div.notice.hidden');
    this.wrapEl = h('div.board-wrap', this.boardEl, this.bannerEl, this.setupEl);
    this.stage = h('section.stage',
      this.notice, this.statusEl, this.scoreEl, this.watchEl, this.wrapEl, this.barEl, this.controlsEl);
    this.tabsEl = h('nav.dock-tabs');
    this.panelEl = h('div.dock-panel');
    this.dock = h('aside.dock', { 'aria-label': 'Rules and lenses' },
      h('div.dock-head', this.tabsEl,
        h('button.btn.ghost.icon-only.small.dock-x', { onclick: () => this.closeLab(), title: 'Close', 'aria-label': 'Close' }, icon('close'))),
      this.panelEl);
    this.root.append(this.head, h('div.game-grid', this.stage, this.dock));
    this.el.append(this.root);
    this.drawSwitch();
    this.drawTabs();
    if (matchMedia(WIDE_QUERY).matches && local.get('lab.labOpen', false)) this.openLab(this.tab, false);
    this.fitter = new ResizeObserver(() => this.fit());
    this.fitter.observe(this.wrapEl);
    this.fitter.observe(this.boardEl);
  }

  /* Scale the board to fill its frame. Transforms leave offsetWidth and
   * offsetHeight alone, so measuring never feeds back. The scale fits the
   * largest board seen since the frame last changed size, so a board that
   * grows and shrinks every move (a row that comes and goes) does not
   * pulse. */
  fit() {
    const area = this.boardEl;
    const bar = document.querySelector('.topbar');
    document.documentElement.style.setProperty('--topbar-h', `${bar ? bar.offsetHeight : 0}px`);
    // A split board on a phone stacks its side panels under the board:
    // keep the board at full width and let the frame scroll to the panels.
    const stacked = area.classList.contains('split') && matchMedia(NARROW_QUERY).matches;
    this.wrapEl.classList.toggle('scroll', stacked);
    if (!matchMedia(FIT_QUERY).matches || stacked) { area.style.transform = ''; this.fitBox = null; return; }
    const cs = getComputedStyle(this.wrapEl);
    const w = this.wrapEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const hgt = this.wrapEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let cw = 0;
    for (const c of area.children) cw = Math.max(cw, c.offsetWidth);
    let ch = area.offsetHeight;
    if (!cw || !ch || w <= 0 || hgt <= 0) return;
    const box = this.fitBox;
    if (box && box.w === w && box.h === hgt) {
      cw = Math.max(cw, box.cw);
      ch = Math.max(ch, box.ch);
    }
    this.fitBox = { w, h: hgt, cw, ch };
    const s = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, w / cw, hgt / ch));
    const dy = Math.max(0, (hgt - ch * s) / 2);
    area.style.transform = `translateY(${dy}px) scale(${s})`;
  }

  /* ------------------------------------------------------------------- views */
  watchOpen() {
    return !this.detail.playableByHuman || Boolean(this.meta.finished)
      || Boolean(store.setting('unlockAll')) || Boolean(this.justFinished);
  }

  drawSwitch() {
    if (!this.switchEl) return;
    clear(this.switchEl);
    if (this.replay || !this.detail.playableByHuman || !this.watchOpen()) return;
    const fresh = !local.get('lab.watchSeen', false);
    this.switchEl.append(h('div.segmented',
      h('button', { class: this.view === 'play' ? 'on' : '', onclick: () => this.setView('play') }, icon('gamepad'), h('span', 'Play')),
      h('button', { class: `${this.view === 'watch' ? 'on' : ''}${fresh ? ' fresh' : ''}`, onclick: () => this.setView('watch') },
        icon('bot'), h('span', 'Watch'))));
  }

  async setView(v) {
    if (v === this.view && this.state) return;
    this.view = v;
    if (this.detail.playableByHuman) local.set(`lab.view.${this.id}`, v);
    this.watchToken += 1;
    this.paused = false;
    this.steps = [];
    this.root.dataset.view = v;
    this.hideSetup();
    this.bannerEl.classList.add('hidden');
    this.barEl.classList.add('hidden');
    this.setOverlay(null);
    if (v === 'watch' && !local.get('lab.watchSeen', false)) {
      local.set('lab.watchSeen', true);
      api.seeConcept('policy').then((r) => store.achieved(r.achieved)).catch(() => null);
    }
    this.drawSwitch();
    if (v === 'watch') {
      this.startWatch();
    } else {
      clear(this.watchEl);
      this.speed = 1;
      await this.enterPlay();
    }
  }

  /* ------------------------------------------------------------------- setup */
  /* The setup you used last, else the Medium bot with you in the first seat. */
  prefs() {
    const d = this.detail;
    const prev = local.get(this.key(), null) || {};
    const ladder = botsByLevel(d);
    const bot = prev.bot && d.bots.some((b) => b.id === prev.bot) ? prev.bot : (ladder[1] || ladder[0])?.id;
    return { bot, seat: Math.min(prev.seat ?? 0, d.players - 1), params: { ...d.values, ...(prev.params || {}) } };
  }

  async enterPlay() {
    const saved = local.get(this.key(), null);
    if (saved?.log && !saved.terminal) await this.resume(saved);
    else await this.start(this.prefs());
  }

  showSetup() {
    if (this.view !== 'play') return;
    const d = this.detail;
    let { bot, seat, params } = this.sess ? { bot: this.sess.bot, seat: this.sess.seat, params: { ...this.sess.params } } : this.prefs();
    let variantOpen = false;
    const box = h('div.setup-card');
    const redraw = () => {
      clear(box);
      if (d.bots.length && d.players > 1) {
        box.append(h('div.setup-row', h('span.setup-label', d.players > 2 ? 'Opponents' : 'Opponent'),
          levelPicker(d, bot, (id) => { bot = id; redraw(); }, 24)));
      }
      if (d.players > 1) {
        box.append(h('div.setup-row', h('span.setup-label', 'You'), h('div.segmented', d.seats.map((name, i) =>
          h('button', { class: i === seat ? 'on' : '', onclick: () => { seat = i; redraw(); } }, name)))));
      }
      if (d.params.length) {
        const form = h('div.params');
        for (const p of d.params) form.append(paramInput(p, params));
        box.append(h('details.variant', { open: variantOpen, ontoggle: (e) => { variantOpen = e.target.open; } },
          h('summary', icon('sliders'), 'Variant'), form));
      }
      box.append(h('div.row.end',
        this.state ? h('button.btn.ghost', { onclick: () => this.hideSetup() }, 'Cancel') : null,
        h('button.btn.primary.big', { onclick: () => this.start({ bot, seat, params }) }, icon('play'), 'Play')));
    };
    redraw();
    clear(this.setupEl).append(box);
    this.setupEl.classList.remove('hidden');
    this.boardEl.classList.add('dimmed');
  }

  hideSetup() {
    this.setupEl.classList.add('hidden');
    this.boardEl.classList.remove('dimmed');
  }

  async start({ bot, seat, params }) {
    const n = this.detail.players;
    const seats = Array.from({ length: n }, (_, i) => (i === seat ? { kind: 'human' } : { kind: 'bot', bot }));
    this.sess = { game: this.id, params, seed: randomSeed(), seats, log: [], sid: uid(), bot, seat };
    this.steps = [];
    this.paused = false;
    this.replay = null;
    this.fitBox = null;
    this.hideSetup();
    this.bannerEl.classList.add('hidden');
    await this.request({ mode: 'none' }, true);
    this.runBots();
  }

  async resume(saved) {
    this.sess = { ...saved };
    await this.request({ mode: 'none' }, true);
    if (this.state?.replayError) {
      toast(`The rules changed since this game was saved: ${this.state.replayError}. Continuing from there.`, { tone: 'warn', timeout: 7000 });
    }
    this.runBots();
  }

  /* ------------------------------------------------------------------ server */
  body() {
    const s = this.sess;
    return { game: s.game, params: s.params, seed: s.seed, seats: s.seats, log: s.log, sid: s.sid };
  }

  async request(extra = {}, full = false) {
    const since = full ? 0 : this.steps.length;
    let res;
    try {
      res = await api.play({ ...this.body(), since, record: !this.replay, ...extra });
    } catch (e) {
      toast(e.message, { tone: 'bad' });
      return null;
    }
    if (!this.alive || this.view !== 'play') return null;
    if (res.error) toast(res.error, { tone: 'warn' });
    if (full || res.count < this.steps.length || extra.undo) this.steps = res.steps;
    else this.steps = this.steps.concat(res.steps.filter((st) => st.i >= this.steps.length));
    this.sess.log = res.log;
    this.state = res;
    if (!this.replay) {
      local.set(this.key(), { ...this.sess, terminal: res.terminal });
    }
    await this.render(res);
    if (res.achieved) store.achieved(res.achieved);
    return res;
  }

  async act(action) {
    if (this.busy || !this.state?.humanTurn || this.replay || this.view !== 'play') return;
    this.busy = true;
    try {
      const res = await this.request({ action, mode: 'none' });
      if (res && !res.error) await this.runBots();
    } finally {
      this.busy = false;
      this.drawControls();
    }
  }

  async runBots() {
    if (this.running) return;
    this.running = true;
    try {
      let n = 0;
      while (this.alive && this.view === 'play' && this.state && !this.state.terminal && !this.state.humanTurn
        && !this.paused && !this.replay) {
        await sleep(this.delay(this.state.toMove === CHANCE, n));
        if (!this.alive || this.paused || this.view !== 'play') break;
        const res = await this.request({ mode: 'step' });
        if (!res) break;
        n += 1;
      }
    } finally {
      this.running = false;
      if (this.view === 'play') this.drawControls();
      if (this.lensStale && this.alive) {
        this.lensStale = false;
        this.refreshLens();
      }
    }
  }

  delay(chance, n) {
    const base = chance ? 260 : 520;
    const ff = n > 30 ? 0.15 : n > 10 ? 0.5 : 1;
    return (base * ff) / (this.speed || 1);
  }

  async skip() {
    this.paused = false;
    await this.request({ mode: 'play' });
  }

  async undo() {
    if (this.busy) return;
    this.busy = true;
    try {
      this.bannerEl.classList.add('hidden');
      await this.request({ undo: true, mode: 'none' }, true);
    } finally {
      this.busy = false;
    }
  }

  async runLens(id, options) {
    const res = await api.lens(id, { ...this.body(), options, sid: this.sess.sid, record: !this.replay });
    if (res.achieved) store.achieved(res.achieved);
    return res.result;
  }

  opponentBot() { return this.sess?.bot || null; }

  /* ------------------------------------------------------------------ render */
  async render(res) {
    const scene = res.scene || { parts: [] };
    const parts = scene.parts || [];
    await ensureViews(parts.map((p) => p.view));
    const sk = skin();
    const same = this.views.length === parts.length
      && this.views.every((v, i) => v.constructor === viewClass(parts[i].view, sk));
    if (!same) {
      clear(this.boardEl);
      const ctx = {
        onAction: (a) => this.act(a),
        interactive: () => this.view === 'play' && Boolean(this.state?.humanTurn) && !this.busy && !this.replay,
        names: this.seatNames(),
        viewer: res.viewer,
      };
      this.views = parts.map((p) => new (viewClass(p.view, sk))(ctx));
      this.views.forEach((v) => this.boardEl.append(v.el));
    }
    this.views.forEach((v) => { v.ctx.names = this.seatNames(); v.ctx.viewer = res.viewer; });
    parts.forEach((p, i) => this.views[i].update(p));
    this.boardEl.classList.toggle('split', scene.layout === 'split');
    this.boardEl.classList.toggle('interactive', this.view === 'play' && Boolean(res.humanTurn) && !this.replay);
    this.drawStatus(res);
    this.drawScore(res, scene);
    this.drawLog();
    if (this.view === 'play') {
      this.drawBar(res);
      this.drawControls();
      // Above speed 1 the bots move faster than a lens can redraw, so lenses
      // wait until the bots stop instead of flashing every step.
      const fast = this.running && this.speed > 1 && !res.terminal && !res.humanTurn && !this.paused;
      if (fast) {
        this.lensStale = true;
        this.overlay = null;
      }
      this.applyOverlay();
      if (res.terminal && !this.replay) this.drawBanner(res);
      else this.bannerEl.classList.add('hidden');
      if (!fast && (res.humanTurn || res.terminal || this.paused || !this.hasHuman())) {
        this.lensStale = false;
        this.refreshLens();
      }
    }
    this.fit();
  }

  /* "You", then "Bot" when one bot plays, else the seat names (Red, O, ...). */
  seatNames() {
    const d = this.detail;
    const seats = this.sess?.seats || [];
    const humans = seats.filter((s) => s.kind === 'human').length;
    const bots = seats.length - humans;
    return seats.map((s, i) => {
      if (s.kind === 'human') return humans > 1 ? `You (${d.seats[i]})` : 'You';
      return bots === 1 && humans ? 'Bot' : (d.seats[i] || `Bot ${i + 1}`);
    });
  }

  hasHuman() { return (this.sess?.seats || []).some((s) => s.kind === 'human'); }

  drawStatus(res) {
    let text = res.status;
    if (!text) {
      if (res.terminal) text = this.view === 'watch' ? this.watchResult() : 'Game over';
      else if (res.humanTurn) text = 'Your move';
      else if (res.toMove === CHANCE) text = 'Rolling...';
      else text = 'Thinking...';
    }
    clear(this.statusEl).append(
      h('span.turn-dot', { class: res.humanTurn ? 'you' : res.terminal ? 'over' : 'wait' }),
      h('span.status-text', text));
    if (this.view === 'watch' && res.terminal && this.w?.game?.upset) this.statusEl.append(h('span.chip.tiny.on', 'Upset'));
  }

  drawScore(res, scene) {
    const names = this.seatNames();
    // A game's own scoreboard keeps its scores and sub-lines, but the page
    // knows who sits where.
    const rows = scene.players ? scene.players.map((p, i) => ({ ...p, name: names[p.owner ?? i] ?? p.name }))
      : names.map((n, i) => ({
        name: n,
        sub: this.detail.seats[i] && this.detail.seats[i] !== n ? this.detail.seats[i] : '',
        score: res.terminal ? res.returns[i] : null,
        active: res.toMove === i,
        owner: i,
      }));
    clear(this.scoreEl).append(...rows.map((p, i) => {
      const owner = p.owner ?? i;
      const seat = this.sess?.seats?.[owner];
      return h('div.score', {
        class: `${p.active ? 'active' : ''}${seat?.kind === 'human' ? ' me' : ''}`,
        style: { '--pc': `var(--p${owner % 6})` },
      }, h('span.score-dot'),
      seat?.kind === 'bot' ? levelIcon(botLevel(this.detail, seat.bot), 16) : null,
      h('div.score-name', h('strong', p.name), p.sub ? h('span.small.muted', p.sub) : null),
      p.score != null ? h('span.score-val.num', fmtNum(p.score)) : null);
    }));
  }

  drawBar(res) {
    // Once the bar has been shown it keeps its space while empty, so the
    // board above does not jump between your turn and the bots' turns.
    const off = () => {
      this.barEl.classList.toggle('idle', Boolean(this.barShown));
      this.barEl.classList.toggle('hidden', !this.barShown);
    };
    const onBoard = new Set([...this.boardEl.querySelectorAll('[data-action]')].map((e) => e.dataset.action));
    const rest = res.humanTurn && !this.replay ? res.legal.filter((l) => !onBoard.has(JSON.stringify(l.a))) : [];
    if (!rest.length) {
      for (const b of this.barEl.querySelectorAll('button')) b.disabled = true;
      off();
      return;
    }
    clear(this.barEl);
    this.barShown = true;
    this.barEl.classList.remove('hidden', 'idle');
    const many = rest.length > 18;
    this.barEl.append(h('div.moves', { class: many ? 'many' : '' }, rest.map((l, i) =>
      h('button.move', { dataset: { action: JSON.stringify(l.a) }, onclick: () => this.act(l.a) },
        i < 9 && !many ? h('span.kbd', String(i + 1)) : null, l.label))));
  }

  drawControls() {
    if (this.view === 'watch') { this.drawWatchControls(); return; }
    clear(this.controlsEl);
    if (!this.state || this.replay) return;
    const res = this.state;
    const canUndo = this.steps.some((st) => this.sess.seats[st.p]?.kind === 'human');
    const left = h('div.ctl-group',
      iconBtn('undo', 'Undo (u)', () => this.undo(), !canUndo || this.busy),
      iconBtn('reset', 'New game (n)', () => this.showSetup()),
      !res.terminal && !res.humanTurn ? iconBtn('skip', 'Skip to my turn', () => this.skip()) : null);
    const right = h('div.ctl-group',
      iconBtn('history', 'Moves', () => this.openLog()),
      iconBtn('book', 'Rules', () => this.toggleLab('rules'), false, this.labOpen && this.tab === 'rules' ? 'on' : ''),
      this.lensButton());
    this.controlsEl.append(left, right);
  }

  /* The eye opens the lenses. While a lens draws on the board and the
   * panel is closed, it becomes a chip: tap to reopen, x to turn it off. */
  lensButton() {
    const lenses = this.detail.lenses;
    if (!lenses.length) return null;
    const active = lenses.find((l) => l.id === this.tab);
    if (active && !this.labOpen) {
      return h('span.lens-chip',
        h('button.chip.on', { onclick: () => this.openLab(active.id), title: active.blurb || active.title }, icon(active.icon), h('span', active.title)),
        h('button.lens-off', { onclick: () => this.openTab('rules'), title: 'Turn off', 'aria-label': 'Turn off' }, icon('close')));
    }
    const last = local.get(`lab.lastLens.${this.id}`, null);
    const id = active?.id || (lenses.some((l) => l.id === last) ? last : lenses[0].id);
    return iconBtn('eye', 'Lenses', () => this.toggleLab(id), false, active ? 'on' : '');
  }

  drawLog() {
    if (!this.logList) return;
    const names = this.seatNames();
    const items = this.steps.slice(-120).reverse().map((st) => {
      const who = st.p === CHANCE ? 'Chance' : names[st.p] || `Seat ${st.p + 1}`;
      return h('li', { class: st.p === CHANCE ? 'chance' : '', style: { '--pc': st.p >= 0 ? `var(--p${st.p % 6})` : 'var(--muted)' } },
        h('span.log-who', who), h('span.log-text', st.text),
        st.chance?.prob != null ? h('span.chip.tiny', { title: 'probability of this outcome' }, `p = ${prob(st.chance.prob)}`) : null);
    });
    clear(this.logList).append(...(items.length ? items : [h('li.empty', 'No moves yet.')]));
  }

  openLog() {
    this.logList = h('ol.movelog');
    this.drawLog();
    sheet(this.logList, { title: 'Moves', onClose: () => { this.logList = null; } });
  }

  drawBanner(res) {
    const out = res.outcome;
    const title = out === 'win' ? 'You win!' : out === 'draw' ? 'Draw' : out === 'loss' ? 'You lose' : 'Game over';
    const firstWatch = !local.get('lab.watchSeen', false);
    this.justFinished = true;
    this.drawSwitch();
    const next = store.nextGame();
    const scores = this.seatNames().map((n, i) => h('span.chip', { style: { '--pc': `var(--p${i % 6})` } },
      h('span.score-dot'), `${n}: ${fmtNum(res.returns[i])}`));
    clear(this.bannerEl).append(h('div.banner-card', { class: `out-${out || 'over'}` },
      h('button.btn.ghost.icon-only.small.banner-x', { onclick: () => this.bannerEl.classList.add('hidden'), title: 'Look at the board', 'aria-label': 'Close' }, icon('close')),
      h('div.banner-icon', icon(out === 'win' ? 'trophy' : out === 'draw' ? 'scale' : out === 'loss' ? 'brain' : 'flag', { size: 30 })),
      h('h2', title),
      h('div.row.wrap.center', scores),
      h('div.row.wrap.center',
        h('button.btn.primary', { onclick: () => this.start({ bot: this.sess.bot, seat: this.sess.seat, params: this.sess.params }) }, icon('reset'), 'Again'),
        this.detail.bots.length ? h('button.btn', { class: firstWatch ? 'fresh' : '', onclick: () => this.setView('watch') }, icon('bot'), 'Watch') : null,
        next && next.id !== this.id ? h('button.btn.ghost', { onclick: () => go(`/game/${next.id}`) }, 'Next', icon('arrow-right')) : null)));
    this.bannerEl.classList.remove('hidden');
    if (out === 'win' && this.celebrated !== this.sess.sid) { this.celebrated = this.sess.sid; confetti(); }
  }

  /* ------------------------------------------------------------------ watch */
  watchPrefs() {
    const ladder = botsByLevel(this.detail);
    const saved = local.get(`lab.watch.${this.id}`, {});
    const has = (id) => ladder.some((b) => b.id === id);
    return {
      hero: has(saved.hero) ? saved.hero : ladder[ladder.length - 1]?.id,
      opp: has(saved.opp) ? saved.opp : (ladder[1] || ladder[0])?.id,
      highlights: Boolean(saved.highlights),
      speed: saved.speed || WATCH_SPEED,
    };
  }

  saveWatch() {
    const w = this.w;
    local.set(`lab.watch.${this.id}`, { hero: w.hero, opp: w.opp, highlights: w.highlights, speed: this.speed });
  }

  startWatch() {
    if (!this.detail.bots.length) {
      clear(this.statusEl).append(h('span.status-text', 'No bots for this game yet.'));
      return;
    }
    this.w = { ...this.watchPrefs(), game: null, ff: false };
    this.speed = this.w.speed;
    this.drawControls();
    this.restartWatch();
  }

  restartWatch() {
    this.saveWatch();
    this.w.tally = { n: 0, win: 0, draw: 0, loss: 0, sum: 0 };
    this.w.lengths = [];
    this.drawWatchPanel();
    this.watchLoop(++this.watchToken);
  }

  live(token) { return this.alive && this.view === 'watch' && token === this.watchToken; }

  async watchLoop(token) {
    while (this.live(token)) {
      const game = await this.nextWatchGame(token);
      if (!game || !this.live(token)) return;
      this.w.game = game;
      this.w.ff = false;
      this.steps = [];
      for (let i = 0; i <= game.log.length; i++) {
        while (this.paused && !this.w.ff && this.live(token)) await sleep(100);
        if (!this.live(token)) return;
        if (this.w.ff) i = game.log.length;
        const res = await this.frame(game, i, token);
        if (!res) return;
        if (i < game.log.length) await sleep(((res.toMove === CHANCE ? 260 : 520) / this.speed));
      }
      this.count(game);
      this.drawWatchPanel();
      await sleep(Math.max(250, 1200 / this.speed));
      while (this.paused && this.live(token)) await sleep(100);
    }
  }

  /* The game to show next: one game, or the best of a batch (highlights).
   * Every game played counts in the tally, shown or not. */
  async nextWatchGame(token) {
    const n = this.w.highlights ? HIGHLIGHT_BATCH : 1;
    let best = null;
    this.watchEl.classList.toggle('busy', n > 1);
    try {
      for (let k = 0; k < n; k++) {
        const g = await this.playOut(token);
        if (!g) return null;
        this.w.lengths.push(g.length);
        g.interest = this.interest(g);
        if (!best || g.interest > best.interest) {
          if (best) this.count(best);
          best = g;
        } else {
          this.count(g);
        }
        if (n > 1) this.drawWatchPanel();
      }
    } finally {
      this.watchEl.classList.remove('busy');
    }
    return best;
  }

  watchSeats() {
    return Array.from({ length: this.detail.players }, (_, i) => ({ kind: 'bot', bot: i === 0 ? this.w.hero : this.w.opp }));
  }

  async playOut(token) {
    const game = { seed: randomSeed(), seats: this.watchSeats(), params: this.prefs().params, sid: uid() };
    let res;
    try {
      res = await api.play({ game: this.id, params: game.params, seed: game.seed, seats: game.seats, log: [],
        sid: game.sid, since: 1e9, mode: 'play', record: false });
    } catch (e) {
      if (this.live(token)) toast(e.message, { tone: 'bad' });
      return null;
    }
    if (!this.live(token)) return null;
    return { ...game, log: res.log, returns: res.returns || [], length: res.count };
  }

  async frame(game, i, token) {
    let res;
    try {
      res = await api.play({ game: this.id, params: game.params, seed: game.seed, seats: game.seats,
        log: game.log.slice(0, i), sid: game.sid, since: this.steps.length, mode: 'none', record: false });
    } catch (e) {
      if (this.live(token)) toast(e.message, { tone: 'bad' });
      return null;
    }
    if (!this.live(token)) return null;
    this.steps = this.steps.concat(res.steps.filter((st) => st.i >= this.steps.length));
    this.sess = { game: this.id, params: game.params, seed: game.seed, seats: game.seats, log: res.log, sid: game.sid };
    this.state = res;
    await this.render(res);
    return res;
  }

  /* Seat 0's result against the best other seat; null with one player. */
  heroResult(g) {
    const r = g.returns || [];
    if (r.length < 2) return null;
    const other = Math.max(...r.slice(1));
    return r[0] > other ? 'win' : r[0] < other ? 'loss' : 'draw';
  }

  count(g) {
    const t = this.w.tally;
    t.n += 1;
    t.sum += g.returns[0] ?? 0;
    const o = this.heroResult(g);
    if (o) t[o] += 1;
  }

  /* How much a game is worth watching: the weaker side won (3), a close
   * score (up to 1), longer than usual (up to 1.5). */
  interest(g) {
    const lengths = this.w.lengths;
    const mean = lengths.reduce((a, x) => a + x, 0) / (lengths.length || 1);
    let s = Math.min(1.5, g.length / (mean || 1));
    const o = this.heroResult(g);
    if (o && o !== 'draw') {
      const lh = botLevel(this.detail, this.w.hero);
      const lo = botLevel(this.detail, this.w.opp);
      g.upset = (o === 'win' && lh < lo) || (o === 'loss' && lo < lh);
      if (g.upset) s += 3;
      const r = g.returns;
      const top = Math.max(...r.map(Math.abs));
      if (top > 1) s += 1 - Math.min(1, Math.abs(r[0] - Math.max(...r.slice(1))) / top);
    }
    return s;
  }

  watchResult() {
    const g = this.w?.game;
    if (!g) return 'Game over';
    const o = this.heroResult(g);
    const names = this.seatNames();
    if (!o) return `${names[0]}: ${fmtNum(g.returns[0])}`;
    if (o === 'draw') return 'Draw';
    if (o === 'win') return `${names[0]} wins`;
    const r = g.returns;
    return `${names[r.indexOf(Math.max(...r.slice(1)), 1)]} wins`;
  }

  drawWatchPanel() {
    if (this.view !== 'watch' || !this.w?.tally) { clear(this.watchEl); return; }
    const d = this.detail;
    const w = this.w;
    const t = w.tally;
    const two = d.players > 1;
    const side = (seat, id, set) => h('div.watch-side', { style: { '--pc': `var(--p${seat % 6})` } },
      levelPicker(d, id, (bid) => { set(bid); this.restartWatch(); }, 18));
    // Wins of the left side : wins of the right side, draws below.
    const score = two
      ? h('div.tally', { title: `${t.n} games: ${t.win} won, ${t.draw} drawn, ${t.loss} lost by the left side` },
        h('span.tally-score.num', `${t.win}:${t.loss}`),
        t.draw ? h('span.small.muted.num', `${t.draw} =`) : null)
      : h('div.tally', { title: `${t.n} games` }, h('span.small.muted', 'avg'),
        h('span.tally-score.num', t.n ? fmtNum(t.sum / t.n) : '-'));
    clear(this.watchEl).append(h('div.watch-sides',
      side(0, w.hero, (id) => { w.hero = id; }), score,
      two ? side(1, w.opp, (id) => { w.opp = id; }) : null));
  }

  drawWatchControls() {
    clear(this.controlsEl);
    const w = this.w;
    if (!w) return;
    const left = h('div.ctl-group',
      iconBtn(this.paused ? 'play' : 'pause', this.paused ? 'Play (space)' : 'Pause (space)', () => { this.paused = !this.paused; this.drawControls(); }),
      iconBtn('skip', 'Finish this game (f)', () => { w.ff = true; }),
      iconBtn('sparkle', w.highlights ? 'Highlights only: on' : 'Highlights only: off', () => {
        w.highlights = !w.highlights;
        this.saveWatch();
        this.drawControls();
        toast(w.highlights ? 'Highlights: only the most interesting games.' : 'Every game.', { timeout: 2000 });
      }, false, w.highlights ? 'on' : ''));
    const speed = h('label.speed', { title: 'Speed' }, icon('fast'),
      h('input', { type: 'range', min: 0, max: 10, step: 0.25, value: toSlider(this.speed), 'aria-label': 'Speed',
        oninput: (e) => { this.speed = fromSlider(parseFloat(e.target.value)); this.saveWatch(); } }));
    const right = h('div.ctl-group',
      iconBtn('history', 'Moves', () => this.openLog()),
      iconBtn('book', 'Rules', () => this.toggleLab('rules'), false, this.labOpen && this.tab === 'rules' ? 'on' : ''));
    this.controlsEl.append(left, speed, right);
  }

  /* --------------------------------------------------------------- the panel */
  openLab(tab, remember = true) {
    this.labOpen = true;
    this.root.classList.add('lab-open');
    if (remember && matchMedia(WIDE_QUERY).matches) local.set('lab.labOpen', true);
    this.openTab(tab);
    this.drawControls();
  }

  closeLab() {
    if (!this.labOpen) return;
    this.labOpen = false;
    this.root.classList.remove('lab-open');
    if (matchMedia(WIDE_QUERY).matches) local.set('lab.labOpen', false);
    this.drawControls();
  }

  toggleLab(tab) {
    if (this.labOpen && this.tab === tab) this.closeLab();
    else this.openLab(tab);
  }

  drawTabs() {
    const d = this.detail;
    const tabs = [{ id: 'rules', title: 'Rules', icon: 'book' }, { id: 'goals', title: 'Goals', icon: 'trophy' },
      ...d.lenses.map((l) => ({ id: l.id, title: l.title, icon: l.icon, lens: l }))];
    if (!tabs.some((t) => t.id === this.tab)) this.tab = 'rules';
    clear(this.tabsEl).append(...tabs.map((t) => h('button.tab', {
      class: t.id === this.tab ? 'on' : '', dataset: { tab: t.id }, onclick: () => this.openTab(t.id), title: t.lens?.blurb || t.title,
    }, icon(t.icon), h('span', t.title))));
    this.openTab(this.tab, true);
  }

  async openTab(id, force = false) {
    if (this.tab === id && !force) return;
    if (this.lenses[this.tab] && this.tab !== id) this.lenses[this.tab].unmount();
    this.tab = id;
    local.set(`lab.tab.${this.id}`, id);
    for (const b of this.tabsEl.children) b.classList.toggle('on', b.dataset.tab === id);
    clear(this.panelEl);
    if (id === 'rules' || id === 'goals') {
      this.panelEl.append(id === 'rules' ? this.rulesPanel() : this.goalsPanel());
      this.setOverlay(null);
      this.drawControls();
      return;
    }
    const meta = this.detail.lenses.find((l) => l.id === id);
    if (!meta) return;
    local.set(`lab.lastLens.${this.id}`, id);
    if (!this.lenses[id]) {
      const Cls = await lensClass(id);
      this.lenses[id] = new Cls(this, meta);
      this.lenses[id].mount();
    }
    if (this.tab !== id) return;
    this.panelEl.append(this.lenses[id].el);
    if (this.state && this.view === 'play') this.lenses[id].refresh();
    this.drawControls();
  }

  refreshLens() {
    const lens = this.lenses[this.tab];
    if (lens && this.state && this.view === 'play') lens.positionChanged();
  }

  setOverlay(ov) { this.overlay = this.view === 'play' ? ov : null; this.applyOverlay(); }

  applyOverlay() {
    for (const v of this.views) v.annotate(this.overlay);
    for (const b of this.barEl.querySelectorAll('.move')) {
      b.querySelector('.ov')?.remove();
      const o = this.overlay?.actions?.[String(JSON.parse(b.dataset.action))];
      if (o) b.append(h(`span.ov.tone-${o.tone || 'neutral'}`, o.text ?? ''));
    }
  }

  rulesPanel() {
    const d = this.detail;
    const rb = d.rulebook;
    const box = h('section.lens.rules');
    if (!rb) { box.append(h('div.empty', 'No rulebook yet.')); return box; }
    box.append(h('p.lens-blurb', rb.summary), h('ol.rule-steps', rb.steps.map((s) => h('li', h('strong', s.title), md(s.text)))));
    if (rb.extra.length) {
      box.append(h('details.rule-extra', h('summary', 'More'),
        h('ul', rb.extra.map((s) => h('li', h('strong', s.title), md(s.text))))));
    }
    if (rb.source) box.append(h('p.small', h('a', { href: rb.source, target: '_blank', rel: 'noopener' }, icon('book'), ' Official rules')));
    return box;
  }

  goalsPanel() {
    const d = this.detail;
    const earned = new Set(store.progress?.stars?.[this.id] || d.earned || []);
    const learned = new Set(store.progress?.concepts || []);
    const box = h('section.lens.goals');
    box.append(h('ul.challenges', d.challenges.map((c) => h('li', { class: earned.has(c.id) ? 'done' : '' },
      icon(earned.has(c.id) ? 'badge' : 'target'), h('span', c.title), starRow(c.stars, c.stars)))));
    if (d.concepts.length) {
      box.append(h('div.row.wrap', d.concepts.map((c) => h('button.chip', { class: learned.has(c) ? 'on' : '', onclick: () => openCheatsheet(c) },
        icon(learned.has(c) ? 'check' : 'lock'), conceptName(c)))));
    }
    const st = d.stats;
    if (st) {
      box.append(h('div.stat-row.record-row',
        h('div.stat', h('span.stat-label', 'Played'), h('span.stat-value.num', String(st.played))),
        h('div.stat', h('span.stat-label', 'Won'), h('span.stat-value.num', String(st.win))),
        h('div.stat', h('span.stat-label', 'Draw'), h('span.stat-value.num', String(st.draw))),
        h('div.stat', h('span.stat-label', 'Lost'), h('span.stat-value.num', String(st.loss)))));
    }
    return box;
  }

  drawGoalsIfOpen() {
    if (this.tab === 'goals' && this.panelEl) clear(this.panelEl).append(this.goalsPanel());
  }

  openConcept(id) { openCheatsheet(id); }

  /* ------------------------------------------------------------------- dev */
  async reloadRules() {
    if (!this.sess || !this.alive) return;
    try {
      this.detail = await api.game(this.id);
    } catch (e) {
      this.showNotice(`The game failed to load after your edit: ${e.message}`);
      return;
    }
    this.lenses = {};
    this.drawTabs();
    this.views = [];
    if (this.view === 'watch') { this.hideNotice(); this.restartWatch(); return; }
    const before = this.sess.log.length;
    const res = await this.request({ mode: 'none' }, true);
    if (!res) return;
    if (res.replayError) {
      this.showNotice(`Rules changed: ${res.replayError}. The game continues from move ${res.count}.`);
    } else {
      this.hideNotice();
      toast(`Reloaded the rules and replayed ${before} steps.`, { icon: 'bolt', timeout: 2500 });
    }
    this.runBots();
  }

  showNotice(text) {
    clear(this.notice).append(icon('wrench'), h('span', text), h('button.btn.small.ghost', { onclick: () => this.hideNotice() }, 'OK'));
    this.notice.classList.remove('hidden');
  }

  hideNotice() { this.notice.classList.add('hidden'); }

  /* ----------------------------------------------------------------- replay */
  async startReplay(sid) {
    const { games } = await api.history({ game: this.id, logs: 1, limit: 500 });
    const ev = games.find((g) => g.id === sid);
    if (!ev) { toast('That game is not in your history any more.', { tone: 'warn' }); await this.enterPlay(); return; }
    const n = this.detail.players;
    const bots = [...(ev.bots || [])];
    const seats = Array.from({ length: n }, (_, i) => (i === ev.seat ? { kind: 'human' } : { kind: 'bot', bot: bots.shift() || 'random' }));
    this.replay = { log: ev.log, at: ev.log.length };
    this.sess = { game: this.id, params: ev.params, seed: ev.seed, seats, log: ev.log, sid: `replay-${sid}` };
    this.drawSwitch();
    const slider = h('input', { type: 'range', min: 0, max: ev.log.length, value: ev.log.length, 'aria-label': 'Move' });
    const label = h('span.num.small', `${ev.log.length}/${ev.log.length}`);
    const seek = async (i) => {
      this.replay.at = i;
      label.textContent = `${i}/${ev.log.length}`;
      this.sess.log = ev.log.slice(0, i);
      await this.request({ mode: 'none' }, true);
    };
    slider.addEventListener('input', () => seek(parseInt(slider.value, 10)));
    this.stage.prepend(h('div.replay-bar', icon('history'),
      h('button.btn.small.ghost.icon-only', { onclick: () => seek(Math.max(0, this.replay.at - 1)).then(() => { slider.value = this.replay.at; }), 'aria-label': 'Back' }, icon('arrow-left')),
      slider,
      h('button.btn.small.ghost.icon-only', { onclick: () => seek(Math.min(ev.log.length, this.replay.at + 1)).then(() => { slider.value = this.replay.at; }), 'aria-label': 'Forward' }, icon('arrow-right')),
      label,
      h('button.btn.small.icon-only', { onclick: () => go(`/game/${this.id}`), title: 'Leave replay', 'aria-label': 'Leave replay' }, icon('close'))));
    await seek(ev.log.length);
  }

  /* --------------------------------------------------------------- keyboard */
  onKey(e) {
    if (e.target.closest('input, select, textarea')) return;
    if (e.key === 'Escape') { this.closeLab(); return; }
    if (this.view === 'watch') {
      if (e.key === ' ') { e.preventDefault(); this.paused = !this.paused; this.drawControls(); }
      else if (e.key === 'f' && this.w) this.w.ff = true;
      return;
    }
    if (e.key === 'u' && this.hasHuman()) this.undo();
    else if (e.key === 'n') this.showSetup();
    else if (/^[1-9]$/.test(e.key)) {
      const b = this.barEl.querySelectorAll('.move')[parseInt(e.key, 10) - 1];
      if (b) b.click();
    }
  }
}

function iconBtn(name, label, onclick, disabled = false, cls = '') {
  return h('button.btn.ghost.icon-only.ctl', { class: cls, title: label, 'aria-label': label, disabled, onclick }, icon(name));
}

function paramInput(p, values) {
  const set = (v) => { values[p.name] = v; };
  let input;
  if (p.type === 'bool') {
    input = h('input', { type: 'checkbox', checked: Boolean(values[p.name]), onchange: (e) => set(e.target.checked) });
    return h('label.toggle', input, p.label, p.help ? h('span.small.muted', ` ${p.help}`) : null);
  }
  if (p.choices?.length) {
    input = h('select', { onchange: (e) => set(p.type === 'int' ? parseInt(e.target.value, 10) : p.type === 'float' ? parseFloat(e.target.value) : e.target.value) },
      p.choices.map((c) => h('option', { value: c, selected: c === values[p.name] }, String(c))));
  } else if (p.type === 'int' || p.type === 'float') {
    input = h('input', { type: 'number', value: values[p.name], min: p.min, max: p.max, step: p.type === 'int' ? 1 : 0.01,
      onchange: (e) => set(p.type === 'int' ? parseInt(e.target.value, 10) : parseFloat(e.target.value)) });
  } else {
    input = h('input', { type: 'text', value: values[p.name], onchange: (e) => set(e.target.value) });
  }
  return h('label.field', h('span', p.label), input, p.help ? h('span.hint', p.help) : null);
}

function fmtNum(x) {
  if (x == null) return '-';
  if (typeof x !== 'number') return String(x);
  return Number.isInteger(x) ? String(x) : x.toFixed(1);
}

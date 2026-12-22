/* The game page: two views of one game.
 *
 *   Play    You against a bot. The screen shows only the game: one row on
 *           top (back, scores, menu), the board, your moves, undo and the
 *           rules. Everything else (moves, goals, lenses, the lab) waits in
 *           the menu until you are curious.
 *   Lab     The Strategy Lab (ui/lab-view.js): build a strategy from cards,
 *           run it against a bot over many games, watch the highlights in
 *           a small window that borrows this page's board.
 *
 * The browser owns the session {game, params, seed, seats, log, sid}; the
 * server replays it on every request (strategy_lab/core/session.py). In
 * Play, bots and chance step one request at a time so you can follow them.
 *
 * The rules are a guided view (game-guide.js). Written rules, goals and
 * lenses share one panel, closed by default: beside the board on wide
 * screens, over it on phones. A lens keeps its badges on the board after
 * the panel closes.
 *
 * The page fills the window, and fit() scales the board to its frame
 * (FIT_QUERY). */

import { api } from '../api.js';
import { clear, h, local, prob, randomSeed, sleep, uid } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { go } from '../router.js';
import { lensClass } from '../lenses/registry.js';
import { conceptName } from '../lenses/lens.js';
import { md } from '../text.js';
import { openFeedback, setFeedbackContext } from './feedback.js';
import { closeSheet, sheet, toast } from './shell.js';
import { openCheatsheet } from './cheatsheet.js';
import { confetti } from './celebrate.js';
import { starRow } from './stars.js';
import { LEVELS, botLevel, botsByLevel, levelPicker } from './level.js';
import { LabView } from './lab-view.js';
import { bestBox, drawScene, measure, place } from './board.js';
import { cover, coverColor } from './covers.js';
import { openGameGuide } from './game-guide.js';
import { face } from '../kiesel/art.js';
import { play, setSound, soundOn } from '../fx/sound.js';
import { hapticsOn, knock, setHaptics } from '../fx/haptics.js';
import { watchGame } from '../secrets/watch.js';

/* The islanders of Kiesel sit in for the bots, wiser ones for stronger bots. */
const FACES = ['hedgehog', 'squirrel', 'otter', 'boar', 'owl'];

const CHANCE = -1;
/* Keep both in sync with the media queries in css/app.css. */
const FIT_QUERY = '(min-height: 480px)';
const WIDE_QUERY = '(min-width: 1081px)';
const NARROW_QUERY = '(max-width: 760px)';
const MAX_ZOOM = 2.2;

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
    this.labOpen = false;
    this.tab = local.get(`lab.tab.${this.id}`, 'rules');
    // Python may still be asleep (a phone wakes it up only now).
    const known = store.gameMeta(this.id) || {};
    this.wait = h('div.waking', { style: { '--g1': coverColor(this.id) } }, h('span.waking-pic', { html: cover(this.id) }), h('b', known.name || 'One moment'), h('p', known.tagline || ''), h('div.waking-bar', h('i')));
    el.append(this.wait);
    try {
      await store.ready();
      this.detail = await api.game(this.id);
    } catch (e) {
      this.wait.remove();
      el.append(h('div.page.narrow', h('h2', 'Game not found'), h('p', e.message), h('a.btn', { href: '#/' }, icon('map'), 'Games')));
      return;
    }
    if (!this.alive) return;
    this.wait.remove();
    this.meta = store.gameMeta(this.id) || {};
    local.set('lab.recent', [this.id, ...local.get('lab.recent', []).filter((x) => x !== this.id)].slice(0, 6));
    this.build();
    setFeedbackContext(() => this.feedbackContext());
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
    } else if (!this.detail.playableByHuman || params.view === 'lab') {
      await this.setView('lab');
    } else {
      await this.enterPlay();
    }
  }

  unmount() {
    this.alive = false;
    setFeedbackContext(null);
    this.labView?.stop();
    this.fitter?.disconnect();
    (this.offs || []).forEach((f) => f());
    document.removeEventListener('keydown', this.keys);
    closeSheet();
  }

  key() { return `lab.session.v1.${this.id}`; }

  /* For the feedback sheet: the game, the view and the session on screen
   * (in the Lab, the replayed highlight). */
  feedbackContext() {
    const extra = this.view === 'lab' && this.labView ? this.labView.snapshot() : {};
    return { id: this.id, name: this.detail.name, view: this.view, sess: this.sess, extra };
  }

  /* ------------------------------------------------------------------ layout */
  build() {
    const d = this.detail;
    const color = this.meta.chapterColor || 'slate';
    this.root = h('div.page.game-page', { style: { '--cc': `var(--c-${color})`, '--gc': coverColor(this.id) }, dataset: { view: 'play', game: this.id } });
    this.switchEl = h('div.view-switch');
    this.headScore = h('div.head-score');
    const home = this.meta.room === 'ideas' ? '#/playground' : this.id === 'catan' ? '#/kiesel' : '#/';
    this.head = h('header.game-head',
      h('button.head-btn', { 'aria-label': 'Back', title: 'Back', onclick: () => { play('tap'); if (this.view === 'lab' && d.playableByHuman) this.setView('play'); else location.hash = home; } }, icon('back')),
      h('div.game-title', h('h1', d.name)), this.headScore,
      this.switchEl,
      h('button.head-btn', { 'aria-label': 'Menu', title: 'Menu', onclick: () => this.menu() }, icon('more')));
    // Read out to screen readers only: the scoreboard shows whose turn it is.
    this.statusEl = h('div.status-line.sr-only', { 'aria-live': 'polite' });
    this.scoreEl = h('div.scoreboard');
    this.boardEl = h('div.board-area');
    this.barEl = h('div.actionbar.hidden');
    this.controlsEl = h('div.controls');
    this.bannerEl = h('div.end-banner.hidden');
    this.setupEl = h('div.setup.hidden');
    this.notice = h('div.notice.hidden');
    this.wrapEl = h('div.board-wrap', this.boardEl, this.bannerEl, this.setupEl);
    this.headScore.append(this.scoreEl);
    this.stage = h('section.stage', this.notice, this.statusEl, this.wrapEl, this.barEl, this.controlsEl);
    this.tabsEl = h('nav.dock-tabs');
    this.panelEl = h('div.dock-panel');
    this.dock = h('aside.dock', { 'aria-label': 'Rules and lenses' },
      h('div.dock-head', this.tabsEl,
        h('button.btn.ghost.icon-only.small.dock-x', { onclick: () => this.closeLab(), title: 'Close', 'aria-label': 'Close' }, icon('close'))),
      this.panelEl);
    this.labSlot = h('div.lab-slot');
    this.root.append(this.head, h('div.game-grid', this.stage, this.labSlot, this.dock));
    this.el.append(this.root);
    this.drawSwitch();
    this.drawTabs();
    if (matchMedia(WIDE_QUERY).matches && local.get('lab.labOpen', false)) this.openLab(this.tab, false);
    this.fitter = new ResizeObserver(() => this.fit());
    this.fitter.observe(this.wrapEl);
    this.fitter.observe(this.boardEl);
  }

  /* Fill the frame with the board, whatever its shape (ui/board.js). The
   * layout is kept while it still fits: a board that changes a little every
   * move does not pulse. */
  fit() {
    const area = this.boardEl;
    const bar = document.querySelector('.topbar');
    document.documentElement.style.setProperty('--topbar-h', `${bar ? bar.offsetHeight : 0}px`);
    // A split board on a phone stacks its side panels under the board:
    // keep the board at full width and let the frame scroll to the panels.
    const stacked = this.view === 'play' && area.classList.contains('split') && matchMedia(NARROW_QUERY).matches;
    this.wrapEl.classList.toggle('scroll', stacked);
    if (!matchMedia(FIT_QUERY).matches || stacked) { area.style.transform = ''; area.style.width = ''; this.fitBox = null; return; }
    const cs = getComputedStyle(this.wrapEl);
    const w = this.wrapEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const hgt = this.wrapEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (!area.childElementCount || w <= 0 || hgt <= 0) return;
    const old = this.fitBox;
    let box = old && old.w === w && old.h === hgt ? old : null;
    if (box) {
      const now = measure(area, box.lw);
      if (now.lw > box.lw + 1 || now.ch > box.ch + 1) box = null;
    }
    if (!box) {
      box = { ...bestBox(area, w, hgt, MAX_ZOOM), w, h: hgt };
      if (old && old.w === w && old.h === hgt && old.lw === box.lw) box.ch = Math.max(box.ch, old.ch);
    }
    this.fitBox = box;
    place(area, box, w, hgt, MAX_ZOOM);
  }

  /* ------------------------------------------------------------------- views */
  drawSwitch() {
    if (!this.switchEl) return;
    clear(this.switchEl);
    if (this.replay || !this.detail.playableByHuman) return;
    this.switchEl.append(h('div.segmented',
      h('button', { class: this.view === 'play' ? 'on' : '', onclick: () => this.setView('play') }, icon('gamepad'), h('span', 'Play')),
      h('button', { class: this.view === 'lab' ? 'on' : '', onclick: () => this.setView('lab') }, icon('flask'), h('span', 'Lab'))));
  }

  async setView(v) {
    if (v === this.view && (this.state || v === 'lab')) return;
    const was = this.view;
    this.view = v;
    this.paused = false;
    this.root.dataset.view = v;
    this.hideSetup();
    this.closeLab();
    this.bannerEl.classList.add('hidden');
    this.barEl.classList.add('hidden');
    this.setOverlay(null);
    this.drawSwitch();
    this.fitBox = null;
    if (v === 'lab') {
      if (!this.labView) {
        this.labView = new LabView(this);
        this.labSlot.append(this.labView.el);
      }
      this.labView.attach(this.scoreEl, this.wrapEl);
      clear(this.controlsEl);
      if (this.labView.result) this.labView.show(this.labView.current);
      else { this.state = null; this.views = []; clear(this.boardEl); clear(this.scoreEl); }
      return;
    }
    this.labView?.stop();
    this.stage.insertBefore(this.wrapEl, this.barEl);
    this.headScore.append(this.scoreEl);
    this.speed = 1;
    if (was === 'lab') { this.steps = []; this.state = null; this.views = []; }
    await this.enterPlay();
  }

  /* Everything that is not playing lives here. */
  menu() {
    play('tap');
    const d = this.detail;
    const item = (ic, title, text, on) => h('button.gm-item', { onclick: () => { closeSheet(); play('tap'); on(); } }, h('span.pic', icon(ic)), h('span', h('b', title), text ? h('small', text) : null));
    const inPlay = this.view === 'play' && !this.replay;
    sheet(h('div.gm',
      inPlay ? h('div.gm-grid',
        item('reset', 'New game', 'Opponents and variants', () => this.showSetup()),
        item('book', 'Rules', 'In a few pictures', () => this.rules()),
        item('history', 'Moves', 'What happened so far', () => this.openLog()),
        item('trophy', 'Goals', 'Little challenges', () => this.openLab('goals'))) : null,
      inPlay && d.lenses.length ? [h('h3', 'X-ray glasses'), h('div.gm-lens', d.lenses.map((l) => h('button', { class: this.labOpen && this.tab === l.id ? 'on' : '', title: l.blurb || l.title, onclick: () => { closeSheet(); play('flip'); this.openLab(l.id); } }, icon(l.icon), h('span', l.title))))] : null,
      h('h3', 'Behind the curtain'),
      h('div.gm-list',
        d.playableByHuman ? item(this.view === 'lab' ? 'gamepad' : 'flask', this.view === 'lab' ? 'Back to the game' : 'The lab', this.view === 'lab' ? '' : 'Build a strategy and let it play', () => this.setView(this.view === 'lab' ? 'play' : 'lab')) : null,
        d.models?.length ? item('brain', 'How a computer sees it', 'States, moves, chance and goal', () => this.rules('mind')) : null,
        item('feedback', 'Something is off?', 'Tell us, with this position attached', () => openFeedback()),
        h('div.gm-switches', h('label.toggle', h('input', { type: 'checkbox', checked: soundOn(), onchange: (e) => setSound(e.target.checked) }), 'Sound'),
          h('label.toggle', h('input', { type: 'checkbox', checked: hapticsOn(), onchange: (e) => setHaptics(e.target.checked) }), 'Vibration')))), { title: d.name });
  }

  /* The guided view (ui/game-guide.js). */
  rules(track = 'rules') { openGameGuide(this, track); }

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
    if (!full && !extra.undo) this.sounds(res, extra.action != null);
    if (extra.action != null) watchGame(this.id, res, this.sess.seat);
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

  /* One soft sound per request: yours, theirs, dice, the end. */
  sounds(res, mine) {
    const fresh = res.steps.filter((st) => st.i >= this.steps.length);
    if (!fresh.length) return;
    if (res.terminal) { play(res.outcome === 'win' ? 'win' : res.outcome === 'loss' ? 'lose' : 'turn'); knock('firm'); return; }
    const last = fresh[fresh.length - 1];
    if (last.p === CHANCE) play('land');
    else if (mine) { play('pop'); knock(); } else if (this.speed <= 1) play('rival', last.i % 5);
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
    this.views = await drawScene(this.boardEl, this.views, scene, {
      onAction: (a) => this.act(a),
      interactive: () => this.view === 'play' && Boolean(this.state?.humanTurn) && !this.busy && !this.replay,
      names: this.seatNames(),
      viewer: res.viewer,
    });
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

  /* "You" (or your strategy in the lab), then "Bot" when one bot plays,
   * else the seat names (Red, O, ...). */
  seatNames() {
    const d = this.detail;
    const seats = this.sess?.seats || [];
    const humans = seats.filter(isMine).length;
    const bots = seats.length - humans;
    return seats.map((s, i) => {
      if (isMine(s)) return humans > 1 ? `You (${d.seats[i]})` : 'You';
      return bots === 1 && humans ? 'Bot' : (d.seats[i] || `Bot ${i + 1}`);
    });
  }

  /* Who sits there? The stronger the bot, the wiser the face. */
  faceOf(owner) {
    const level = Math.max(1, botLevel(this.detail, this.sess.seats[owner].bot));
    const bots = this.sess.seats.map((x, i) => (x.kind === 'bot' ? i : -1)).filter((i) => i >= 0);
    return FACES[(level - 1 + bots.indexOf(owner)) % FACES.length];
  }

  hasHuman() { return (this.sess?.seats || []).some((s) => s.kind === 'human'); }

  drawStatus(res) {
    let text = res.status;
    if (!text) {
      if (res.terminal) text = 'Game over';
      else if (res.humanTurn) text = 'Your move';
      else if (res.toMove === CHANCE) text = 'Rolling...';
      else text = 'Thinking...';
    }
    if (this.statusEl.textContent !== text) this.statusEl.textContent = text;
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
        class: `${p.active ? 'active' : ''}${seat && isMine(seat) ? ' me' : ''}`,
        style: { '--pc': `var(--p${owner % 6})` },
      }, h('span.score-dot'),
      seat?.kind === 'bot' && !isMine(seat) ? h('span.score-face', { title: LEVELS[Math.max(0, botLevel(this.detail, seat.bot) - 1)], html: face(this.faceOf(owner), res.terminal ? (res.outcome === 'win' ? 'sad' : 'glad') : p.active ? 'think' : 'calm', 28) }) : null,
      h('div.score-name', h('strong', p.name), h('span.small.muted', p.sub || '')),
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
    if (this.view !== 'play') return;
    clear(this.controlsEl);
    if (!this.state || this.replay) return;
    const res = this.state;
    const canUndo = this.steps.some((st) => this.sess.seats[st.p]?.kind === 'human');
    const left = h('div.ctl-group',
      iconBtn('undo', 'Undo (u)', () => { play('card'); this.undo(); }, !canUndo || this.busy),
      iconBtn('reset', 'New game (n)', () => this.showSetup()),
      !res.terminal && !res.humanTurn ? iconBtn('skip', 'Skip to my turn', () => this.skip()) : null);
    const right = h('div.ctl-group', this.lensButton(),
      h('button.ctl-rules', { title: 'Rules', 'aria-label': 'Rules', onclick: () => this.rules() }, '?'));
    this.controlsEl.append(left, right);
  }

  /* While a lens draws on the board and its panel is closed, it is a chip:
   * tap to reopen, x to turn it off. The lenses themselves are in the menu. */
  lensButton() {
    const lenses = this.detail.lenses;
    if (!lenses.length) return null;
    const active = lenses.find((l) => l.id === this.tab);
    if (active && !this.labOpen) {
      return h('span.lens-chip',
        h('button.chip.on', { onclick: () => this.openLab(active.id), title: active.blurb || active.title }, icon(active.icon), h('span', active.title)),
        h('button.lens-off', { onclick: () => this.openTab('rules'), title: 'Turn off', 'aria-label': 'Turn off' }, icon('close')));
    }
    return null;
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
    const them = (this.sess.seats || []).findIndex((x) => x.kind === 'bot');
    const scores = this.seatNames().map((n, i) => h('span.chip', { style: { '--pc': `var(--p${i % 6})` } },
      h('span.score-dot'), `${n}: ${fmtNum(res.returns[i])}`));
    clear(this.bannerEl).append(h('div.banner-card', { class: `out-${out || 'over'}` },
      h('button.btn.ghost.icon-only.small.banner-x', { onclick: () => this.bannerEl.classList.add('hidden'), title: 'Look at the board', 'aria-label': 'Close' }, icon('close')),
      them >= 0 ? h('span.banner-face', { html: face(this.faceOf(them), out === 'win' ? 'sad' : 'glad', 92) }) : h('div.banner-icon', icon(out === 'win' ? 'trophy' : 'flag', { size: 30 })),
      h('h2', title),
      h('div.row.wrap.center', scores),
      h('button.toy-go', { onclick: () => { play('star'); this.start({ bot: this.sess.bot, seat: this.sess.seat, params: this.sess.params }); } }, 'Again'),
      h('div.row.wrap.center', h('button.toy-link', { onclick: () => this.showSetup() }, 'Change opponent'), h('a.toy-link', { href: '#/' }, 'Other games'))));
    this.bannerEl.classList.remove('hidden');
    if (out === 'win' && this.celebrated !== this.sess.sid) { this.celebrated = this.sess.sid; confetti(); }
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
    const tv = this.triviaBox();
    if (tv) box.append(tv);
    return box;
  }

  /* Other names, variations and history, folded under the rules. */
  triviaBox() {
    const tv = this.detail.trivia;
    if (!tv || !(tv.names.length || tv.variants.length || tv.facts.length)) return null;
    const item = (s) => h('li', h('strong', `${s.title}: `), s.text);
    return h('details.rule-extra.trivia', h('summary', 'Trivia'),
      tv.names.length ? h('p.trivia-names', h('span.muted', 'Also known as '),
        tv.names.map((n, i) => [i ? ', ' : '', h('strong', n.name), n.where ? h('span.muted', ` (${n.where})`) : null])) : null,
      tv.variants.length ? [h('h4', 'Variations'), h('ul', tv.variants.map(item))] : null,
      tv.facts.length ? [h('h4', 'Facts'), h('ul', tv.facts.map(item))] : null,
      tv.source ? h('p.small', h('a', { href: tv.source, target: '_blank', rel: 'noopener' }, 'Source')) : null);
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
    if (this.view === 'lab') { this.hideNotice(); return; }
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
    if (this.view === 'lab') { this.labView?.onKey(e); return; }
    if (e.key === 'u' && this.hasHuman()) this.undo();
    else if (e.key === 'n') this.showSetup();
    else if (/^[1-9]$/.test(e.key)) {
      const b = this.barEl.querySelectorAll('.move')[parseInt(e.key, 10) - 1];
      if (b) b.click();
    }
  }
}

/* A seat that plays for you: a human, or your own strategy in the lab. */
function isMine(seat) { return seat.kind === 'human' || seat.cards != null || seat.weights != null; }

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

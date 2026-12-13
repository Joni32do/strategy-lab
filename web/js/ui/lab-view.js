/* The Strategy Lab: the second view of a game.
 *
 * You build a strategy, run it against one bot over many games, and watch
 * the games worth watching in a small window. Your strategy has two forms:
 *
 *   Cards     an ordered stack of rule cards, read top to bottom
 *             (RulePolicy in strategy_lab/core/policy.py)
 *   Weights   every card votes with a weight, the best total wins
 *             (WeightedPolicy). A draft of a second way to write a strategy.
 *
 * Only the opponent has a level (the circles of ui/level.js). Your side is
 * whatever your cards say. POST /api/lab plays the games and returns the
 * highlights with their seed, seats and log, and the window replays one of
 * them frame by frame (POST /api/play, mode none), on the game page's own
 * board, which the lab borrows while it is open. */

import { api } from '../api.js';
import { clear, h, local, pct, randomSeed, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { toast } from './shell.js';
import { botLevel, botsByLevel, levelIcon, levelPicker, LEVELS } from './level.js';

const CHANCE = -1;
const RUNS = [20, 100, 300];
const SPEED = 3;
/* The speed slider runs from x0.5 to x16 in doublings. */
const toSlider = (speed) => 2 * (Math.log2(speed) + 1);
const fromSlider = (v) => 2 ** (v / 2 - 1);
const WEIGHTS = [0, 1, 2, 3];

export class LabView {
  constructor(page) {
    this.page = page;
    this.d = page.detail;
    this.id = page.id;
    const saved = local.get(`lab.lab.${this.id}`, {});
    const ladder = botsByLevel(this.d);
    this.mode = saved.mode === 'weights' ? 'weights' : 'cards';
    this.stack = (local.get(`lab.stack.${this.id}`, null) || []).filter((c) => this.card(c));
    this.weights = saved.weights || {};
    this.opp = ladder.some((b) => b.id === saved.opp) ? saved.opp : (ladder[1] || ladder[0])?.id;
    this.n = RUNS.includes(saved.n) ? saved.n : 100;
    this.speed = saved.speed || SPEED;
    this.result = null;
    this.prev = null;
    this.current = 0;
    this.token = 0;
    this.paused = false;
    this.running = false;
    this.el = h('section.lab-view');
    this.build();
  }

  card(id) { return this.d.cards.find((c) => c.id === id); }

  save() {
    local.set(`lab.stack.${this.id}`, this.stack);
    local.set(`lab.lab.${this.id}`, { mode: this.mode, weights: this.weights, opp: this.opp, n: this.n, speed: this.speed });
  }

  build() {
    this.stratEl = h('div.lab-card.lab-strategy');
    this.runEl = h('div.lab-card.lab-run');
    this.resultEl = h('div.lab-card.lab-result');
    this.chipsEl = h('div.lab-chips');
    this.ctlEl = h('div.controls.lab-controls');
    this.screenEl = h('div.lab-screen');
    this.replayEl = h('div.lab-card.lab-replay.hidden', this.chipsEl, this.screenEl, this.ctlEl);
    this.el.append(
      h('div.lab-col', this.stratEl, this.runEl),
      h('div.lab-col', this.resultEl, this.replayEl));
    this.drawStrategy();
    this.drawRun();
    this.drawResult();
  }

  /* The lab shows the page's scoreboard and board in its window. */
  attach(scoreEl, wrapEl) {
    this.screenEl.append(scoreEl, wrapEl);
  }

  live(token) { return this.page.alive && this.page.view === 'lab' && token === this.token; }

  stop() { this.token += 1; }

  /* ---------------------------------------------------------------- strategy */
  drawStrategy() {
    const box = clear(this.stratEl);
    const cards = this.d.cards;
    box.append(h('div.lab-head', h('h2', 'Your strategy'),
      cards.length ? h('div.segmented.small', ['cards', 'weights'].map((m) => h('button', {
        class: m === this.mode ? 'on' : '', onclick: () => this.setMode(m),
      }, m === 'cards' ? 'Cards' : 'Weights'))) : null));
    if (!cards.length) {
      box.append(h('p.muted', 'No strategy cards for this game yet. Your side plays at random.'));
      return;
    }
    box.append(this.mode === 'cards' ? this.cardsForm() : this.weightsForm());
  }

  setMode(m) {
    if (m === this.mode) return;
    if (m === 'weights' && !Object.values(this.weights).some(Boolean)) {
      // Start from the stack: the top card weighs most.
      this.weights = Object.fromEntries(this.stack.map((c, i) => [c, Math.max(1, 3 - i)]));
    }
    this.mode = m;
    this.save();
    this.drawStrategy();
  }

  cardsForm() {
    const wrap = h('div.lab-cards');
    const list = h('ol.stack-list');
    this.stack.forEach((cid, i) => {
      const c = this.card(cid);
      list.append(h('li.stack-card', { class: c.kind },
        h('span.sc-kind', c.kind === 'avoid' ? 'AVOID' : 'PICK'),
        cardBody(c),
        h('span.sc-tools',
          h('button.btn.ghost.icon-only.small', { title: 'Up', 'aria-label': 'Up', disabled: i === 0, onclick: () => this.moveCard(i, -1) }, icon('chevron-down', { cls: 'flip' })),
          h('button.btn.ghost.icon-only.small', { title: 'Remove', 'aria-label': 'Remove', onclick: () => this.setStack(this.stack.filter((x) => x !== cid)) }, icon('close')))));
    });
    if (!this.stack.length) list.append(h('li.stack-empty', 'Empty: every move is random. Tap a card below.'));
    const pal = h('div.palette');
    for (const c of this.d.cards) {
      if (this.stack.includes(c.id)) continue;
      pal.append(h('button.palette-card', { class: c.kind, title: c.desc, onclick: () => this.setStack([...this.stack, c.id]) },
        h('span.sc-kind', c.kind === 'avoid' ? 'AVOID' : 'PICK'), h('strong', c.name), h('span.sc-desc.small.muted', c.desc)));
    }
    wrap.append(list);
    if (pal.children.length) wrap.append(pal);
    const bots = this.d.bots.filter((b) => b.cards?.length);
    if (bots.length) {
      wrap.append(h('details.lab-copy', h('summary', 'Start from a bot'),
        h('div.row.wrap', bots.map((b) => {
          const lv = botLevel(this.d, b.id);
          return h('button.chip', { title: b.name, onclick: () => this.setStack(b.cards.filter((c) => this.card(c))) },
            levelIcon(lv, 16), LEVELS[lv - 1]);
        }))));
    }
    return wrap;
  }

  setStack(ids) { this.stack = ids; this.save(); this.drawStrategy(); }

  moveCard(i, d) {
    const st = [...this.stack];
    [st[i], st[i + d]] = [st[i + d], st[i]];
    this.setStack(st);
  }

  /* Weights: every card votes with 0 to 3; the action with the most votes
   * is played (an AVOID card votes against the moves it vetoes). */
  weightsForm() {
    const list = h('ul.weight-list');
    for (const c of this.d.cards) {
      const w = this.weights[c.id] || 0;
      list.append(h('li.weight-row', { class: `${c.kind}${w ? '' : ' off'}` },
        h('span.sc-kind', c.kind === 'avoid' ? 'AVOID' : 'PICK'),
        cardBody(c),
        h('span.weight-pick', { role: 'group', 'aria-label': `Weight of ${c.name}` }, WEIGHTS.map((v) => h('button', {
          class: v === w ? 'on' : '', 'aria-pressed': String(v === w), title: `Weight ${v}`,
          onclick: () => { this.weights = { ...this.weights, [c.id]: v }; this.save(); this.drawStrategy(); },
        }, String(v))))));
    }
    return h('div.lab-weights', h('p.small.muted.lab-note', 'Each card votes for a move with its weight. The move with the most votes is played.'), list);
  }

  /* Lab settings and result, for a feedback issue. */
  snapshot() {
    const out = { Strategy: this.strategy(), Against: this.opp, Games: this.n };
    const r = this.result;
    if (r) {
      out.Result = `${r.stats.wins} won, ${r.stats.draws} drawn, ${r.stats.losses} lost`;
      const hl = r.highlights[this.current];
      if (hl) out.Replay = `${hl.tag}, seed ${hl.seed}`;
    }
    return out;
  }

  strategy() {
    return this.mode === 'weights'
      ? { mode: 'weights', weights: Object.fromEntries(Object.entries(this.weights).filter(([, w]) => w)) }
      : { mode: 'cards', stack: this.stack };
  }

  /* --------------------------------------------------------------------- run */
  drawRun() {
    const box = clear(this.runEl);
    if (this.d.players > 1 && this.d.bots.length) {
      box.append(h('div.lab-row', h('span.lab-label', 'Against'),
        levelPicker(this.d, this.opp, (id) => { this.opp = id; this.save(); this.drawRun(); }, 22)));
    }
    box.append(h('div.lab-row',
      h('div.segmented.small', { title: 'Games' }, RUNS.map((n) => h('button', {
        class: n === this.n ? 'on' : '', onclick: () => { this.n = n; this.save(); this.drawRun(); },
      }, String(n)))),
      h('button.btn.primary.lab-go', { disabled: this.running, onclick: () => this.run() },
        icon(this.running ? 'hourglass' : 'play'), this.running ? 'Playing...' : `Play ${this.n} games`)));
  }

  async run() {
    if (this.running) return;
    this.running = true;
    this.stop();
    this.drawRun();
    let res;
    try {
      res = await api.lab({ game: this.id, params: this.page.prefs().params, strategy: this.strategy(),
        bot: this.opp, n: this.n, seed: randomSeed() });
    } catch (e) {
      toast(e.message, { tone: 'bad' });
      return;
    } finally {
      this.running = false;
      this.drawRun();
    }
    if (!this.page.alive) return;
    if (this.result && this.result.stats.bot === res.stats.bot) this.prev = this.result.stats;
    else this.prev = null;
    this.result = res;
    this.drawResult();
    store.achieved(res.achieved);
    if (matchMedia('(max-width: 1080px)').matches) this.resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (res.highlights.length) this.show(0);
  }

  /* ------------------------------------------------------------------ result */
  drawResult() {
    const box = clear(this.resultEl);
    const r = this.result;
    if (!r) {
      box.classList.add('empty');
      box.append(h('div.lab-empty', icon('flask', { size: 28 }), h('span', 'Run your strategy to see how it does.')));
      this.replayEl.classList.add('hidden');
      return;
    }
    box.classList.remove('empty');
    const s = r.stats;
    const solo = s.players === 1;
    const rate = s.wins / s.n;
    let delta = null;
    if (this.prev && !solo) {
      const d = Math.round(100 * (rate - this.prev.wins / this.prev.n));
      delta = h('span.lab-delta', { class: d > 0 ? 'up' : d < 0 ? 'down' : '' }, `${d > 0 ? '+' : ''}${d}`);
    }
    box.append(h('div.lab-score',
      h('span.lab-big.num', solo ? fmt(s.mean) : pct(rate)),
      h('span.lab-sub', solo ? 'average score' : `won against ${this.oppName(s.bot)}`),
      delta));
    if (!solo) {
      box.append(h('div.lab-strip', { title: `${s.wins} won, ${s.draws} drawn, ${s.losses} lost` },
        [...s.outcomes].map((o) => h('span', { class: o }))),
      h('div.lab-wdl.small.muted.num', `${s.wins} won \u{B7} ${s.draws} drawn \u{B7} ${s.losses} lost`));
    }
    this.replayEl.classList.toggle('hidden', !r.highlights.length);
    this.drawChips();
  }

  oppName(botId) {
    const lv = botLevel(this.d, botId);
    return LEVELS[lv - 1]?.toLowerCase() || botId;
  }

  drawChips() {
    const r = this.result;
    clear(this.chipsEl).append(...(r?.highlights || []).map((hl, i) => h('button.chip', {
      class: `${i === this.current ? 'on' : ''} out-${hl.outcome || 'none'}`, onclick: () => this.show(i),
    }, hl.tag)));
  }

  /* ------------------------------------------------------------------ replay */
  async show(i) {
    const token = ++this.token;
    const hl = this.result.highlights[i];
    this.current = i;
    this.paused = false;
    this.done = false;
    this.drawChips();
    this.page.steps = [];
    this.page.fitBox = null;
    this.drawControls();
    for (let k = 0; k <= hl.log.length; k++) {
      while (this.paused && !this.ff && this.live(token)) await sleep(100);
      if (!this.live(token)) return;
      if (this.ff) k = hl.log.length;
      const res = await this.frame(hl, k, token);
      if (!res) return;
      if (k < hl.log.length) await sleep((res.toMove === CHANCE ? 260 : 520) / this.speed);
    }
    this.ff = false;
    this.done = true;
    this.drawControls();
  }

  async frame(hl, k, token) {
    const page = this.page;
    let res;
    try {
      res = await api.play({ game: this.id, params: page.prefs().params, seed: hl.seed, seats: hl.seats,
        log: hl.log.slice(0, k), sid: `lab-${hl.seed}`, since: page.steps.length, mode: 'none', record: false });
    } catch (e) {
      if (this.live(token)) toast(e.message, { tone: 'bad' });
      return null;
    }
    if (!this.live(token)) return null;
    page.steps = page.steps.concat(res.steps.filter((st) => st.i >= page.steps.length));
    page.sess = { game: this.id, params: page.prefs().params, seed: hl.seed, seats: hl.seats, log: res.log, sid: `lab-${hl.seed}` };
    page.state = res;
    await page.render(res);
    return res;
  }

  drawControls() {
    const box = clear(this.ctlEl);
    if (!this.result) return;
    const btn = (name, label, fn, cls = '') => h('button.btn.ghost.icon-only.ctl', { class: cls, title: label, 'aria-label': label, onclick: fn }, icon(name));
    box.append(
      h('div.ctl-group',
        this.done
          ? btn('reset', 'Watch again', () => this.show(this.current))
          : btn(this.paused ? 'play' : 'pause', this.paused ? 'Play' : 'Pause', () => { this.paused = !this.paused; this.drawControls(); }),
        this.done ? null : btn('skip', 'To the end', () => { this.ff = true; })),
      h('label.speed', { title: 'Speed' }, icon('fast'),
        h('input', { type: 'range', min: 0, max: 10, step: 0.25, value: toSlider(this.speed), 'aria-label': 'Speed',
          oninput: (e) => { this.speed = fromSlider(parseFloat(e.target.value)); this.save(); } })),
      h('div.ctl-group', btn('history', 'Moves', () => this.page.openLog())));
  }

  onKey(e) {
    if (e.key === ' ' && this.result && !this.done) { e.preventDefault(); this.paused = !this.paused; this.drawControls(); }
    else if (e.key === 'f') this.ff = true;
  }
}

/* A card's name and one line of its text: tap to read all of it. */
function cardBody(c) {
  return h('span.sc-body', { title: c.desc, onclick: (e) => e.currentTarget.classList.toggle('full') },
    h('strong', c.name), h('span.sc-desc.small.muted', c.desc));
}

function fmt(x) {
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
}

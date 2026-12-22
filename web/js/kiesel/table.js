/* The table: one running game of Kiesel, from the first village to the win.
 *
 * The rules live in engine.js, the rivals in rivals.js. This file is the show:
 * whose turn it is, what your thumb may do now, dice, flying cards, faces and
 * short lines. The state changes at once; the picture catches up, event by
 * event (show()). Everything is saved after every move. */

import { clear, h, local, randomSeed, sleep, uid } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { confetti } from '../ui/celebrate.js';
import {
  COST, LIMIT, PEBBLES, RES, apply, birdMoves, cardCount, cardPlays, clone, covers, newGame, openPoints, owner,
  nodeDots, payout, points, roadSpots, total, townSpots, victims, villageSpots,
} from './engine.js';
import { NODE_EDGES, NODES } from './geo.js';
import { bestPlan, chances, dream, outlook } from './brain.js';
import {
  RIVALS, cool, decide, feel, newMind, say, shortName, wish,
} from './rivals.js';
import {
  CARD_INFO, SEAT_COLOR, cardArt, cardIcon, die, face, pebbleIcon, resIcon, roadIcon, townIcon, villageIcon, youFace,
} from './art.js';
import { Board, edgeAt, nodeAt, tileAt } from './board.js';
import {
  cardsPanel, dicePanel, hopePanel, menuPanel, pickPanel, rivalPanel, standingPanel, tilePanel, tradePanel,
} from './panels.js';
import { finale } from './finale.js';
import { hopes, luckyTiles } from './hope.js';
import { discover } from '../secrets/found.js';
import { lumiMind } from './lumi.js';

export const YOU = 0;
const SAVE = 'lab.kiesel.game';
const PIECE = { road: 'road', village: 'village', town: 'town', card: 'card' };

/* ----------------------------------------------------------- a game record */
export function freshGame({ rivals = ['hilde', 'pip'], goal = 7, pebbles = true, dice = 'wild', seed = null, island = null, daily = null } = {}) {
  const sd = (seed ?? randomSeed()) >>> 0;
  const n = rivals.length + 1;
  const s = newGame({ players: n, goal, pebbles, dice, seed: sd, first: sd % n, island });
  return {
    v: 1, id: uid(), at: Date.now(), daily,
    opts: { rivals, goal, pebbles, dice, seed: sd, daily },
    s,
    minds: [null, ...rivals.map((id, i) => ({ ...(id === 'lumi' ? lumiMind() : newMind(id)), seat: i + 1, you: YOU }))],
    belief: s.hand.map((x) => x.slice()),
    story: [], marks: [], luck: 0, same: 0, moves: 0, asked: 0,
    tally: { got: Array(n).fill(0), robbed: Array(n).fill(0), deals: 0, sevens: 0 },
    lastRoll: {},
  };
}
export const savedGame = () => { const g = local.get(SAVE); return g?.v === 1 && g.s?.phase !== 'over' ? g : null; };
export const dropSaved = () => local.remove(SAVE);

/* What everybody at the table can know about hands: everything is public
 * except which card the magpie took from somebody else. */
function track(belief, before, after, a) {
  const p = before.turn;
  const secret = a.t === 'bird' && a.v >= 0 && p !== YOU && a.v !== YOU;
  for (let q = 0; q < after.n; q++) {
    if (secret && (q === p || q === a.v)) continue;
    for (let r = 0; r < 5; r++) belief[q][r] = Math.max(0, belief[q][r] + after.hand[q][r] - before.hand[q][r]);
  }
  if (secret) {
    const all = total(belief[a.v]) || 1;
    for (let r = 0; r < 5; r++) { const x = belief[a.v][r] / all; belief[a.v][r] -= x; belief[p][r] += x; }
  }
  for (let q = 0; q < after.n; q++) {
    const have = total(after.hand[q]); const b = belief[q]; const now = total(b);
    if (q === YOU) { belief[q] = after.hand[q].slice(); continue; }
    if (!have) b.fill(0); else if (now > 0) for (let r = 0; r < 5; r++) b[r] *= have / now;
  }
}

export class Table {
  /** @param root an empty element   @param game freshGame() or savedGame() */
  constructor(root, game, { onExit, onAgain }) {
    Object.assign(this, { root, game, onExit, onAgain });
    this.s = game.s; this.minds = game.minds; this.n = game.s.n;
    this.ids = ['you', ...game.opts.rivals];
    this.colors = this.ids.map((id) => SEAT_COLOR[id]);
    this.mode = null; this.undo = []; this.busy = false; this.hurry = false; this.dead = false;
    this.talked = Array(this.n).fill(-9);
    this.hands = this.s.hand.map((x) => x.slice());
    this.pebs = this.s.peb.slice();
    this._build();
  }

  nameOf(p) { return p === YOU ? 'You' : shortName(this.ids[p]); }
  faceOf(p, mood = null, size = 46) { return p === YOU ? youFace(size) : face(RIVALS[this.ids[p]].kind, mood || this.moodFace(p), size); }
  moodFace(p) { const m = this.minds[p].mood; return m <= -0.9 ? 'angry' : m >= 1.1 ? 'happy' : 'calm'; }

  /* -------------------------------------------------------------- building */
  _build() {
    const { root } = this;
    clear(root);
    this.board = new Board(this.s.isle, this.colors);
    this.top = h('header.kt-top',
      h('button.kt-round', { 'aria-label': 'Leave the table', onclick: () => { play('tap'); this.onExit(); } }, icon('back')),
      this.rivalsEl = h('div.kt-rivals'),
      h('button.kt-round', { 'aria-label': 'Menu', onclick: () => { play('tap'); menuPanel(this); } }, icon('more')));
    this.tray = h('button.kt-tray', { 'aria-label': 'Dice diary', onclick: () => { play('tap'); dicePanel(this); } });
    this.banner = h('div.kt-banner', { 'aria-live': 'polite' });
    this.odds = h('div.kt-odds');
    this.sea = h('div.kt-sea', this.board.el, this.odds, this.tray, this.banner);
    this.line = h('p.kt-line', { 'aria-live': 'polite' });
    this.handEl = h('div.kt-hand');
    this.buildEl = h('div.kt-build');
    this.actEl = h('div.kt-act');
    this.deck = h('footer.kt-deck', this.line, this.handEl, this.buildEl, this.actEl);
    this.air = h('div.kt-air');
    this.layer = h('div.kt-layer');
    root.append(this.top, this.sea, this.deck, this.layer, this.air);
    this.sea.addEventListener('pointerup', (e) => this.tapSea(e));
    this.board.draw(this.s, { fresh: false });
    this.drawTop(); this.drawHand(); this.drawTray(); this.drawOdds(); this.drawHope();
  }

  start() { return this.run(); }
  stop() { this.dead = true; this.save(); }
  save() { if (this.s.phase === 'over') dropSaved(); else local.set(SAVE, this.game); }

  /* How long things take. Tapping the island while others play hurries them. */
  k() { return (this.hurry ? 0.28 : 1) * (local.get('lab.kiesel.fast', false) ? 0.55 : 1) * (document.documentElement.dataset.motion === 'off' ? 0.3 : 1); }
  pause(ms) { return sleep(ms * this.k()); }

  /* -------------------------------------------------------------- the loop */
  async run() {
    if (this.running) return;
    this.running = true;
    while (!this.dead) {
      const { s } = this;
      if (s.phase === 'over') { this.save(); await finale(this); this.running = false; return; }
      if (s.phase === 'drop') {
        const q = s.owe.findIndex((k, p) => k && p !== YOU);
        if (q < 0) break;
        await this.play(decide({ ...s, turn: q }, q, this.minds[q]));
        continue;
      }
      if (s.turn === YOU) break;
      await this.rivalStep();
    }
    this.running = false;
    if (!this.dead) { this.hurry = false; this.yourMove(); }
  }

  /* Something you do. */
  async act(a) {
    if (this.busy || this.running || this.dead) return;
    this.busy = true;
    this.closeLayer();
    this.setMode(null);
    const { s } = this;
    const secret = ['roll', 'card', 'bird', 'market', 'end', 'scare', 'drop'].includes(a.t) || s.phase === 'village0' || s.phase === 'road0' || a.t === 'trade';
    if (secret) this.undo = [];
    else this.undo.push(JSON.stringify({ s, belief: this.game.belief }));
    this.judge(a);
    await this.play(a);
    this.busy = false;
    await this.run();
  }

  /* Did you do what Vera would have done? Kept for the story at the end. */
  judge(a) {
    const { s, game } = this;
    if (s.phase !== 'main' || !['road', 'village', 'town', 'card', 'end'].includes(a.t)) return;
    const best = bestPlan(s, YOU, { depth: 2, beam: 4 });
    const mine = a.t === 'end' ? outlook(s, YOU) : (() => { const c = dream(s, a); return Math.max(outlook(c, YOU), c.phase === 'main' ? bestPlan(c, YOU, { depth: 1, beam: 3 }).value : -99); })();
    game.moves += 1;
    if (mine > best.value - 0.12) game.same += 1;
  }

  /* One action, by anybody: rules first, then the show. */
  async play(a) {
    const { s, game } = this;
    const before = clone(s);
    const p = s.turn;
    const was = s.round > 0 ? chances(s, YOU) : null;
    const ev = [];
    this.hoped = a.t === 'roll' && s.round > 0 ? hopes(s, YOU) : null;
    this.hands = s.hand.map((x) => x.slice()); this.pebs = s.peb.slice();
    apply(s, a, ev);
    track(game.belief, before, s, a);
    this.save();
    await this.show(ev, a, p);
    if (this.dead) return;
    this.hands = s.hand.map((x) => x.slice()); this.pebs = s.peb.slice();
    this.drawTop(); this.drawHand();
    if (was) this.remember(was, a, ev, p);
    this.drawOdds(); this.drawHope();
    if (a.t === 'end') { for (const m of this.minds) if (m) { cool(m); m.closed = false; } }
    this.save();
  }

  /* The story: win chances over time, and the moments that changed them. */
  remember(was, a, ev, p) {
    const { s, game } = this;
    const now = chances(s, YOU);
    const d = now[YOU] - was[YOU];
    if (['roll', 'bird', 'card', 'market'].includes(a.t)) game.luck += d;
    if (a.t === 'end' || s.phase === 'over') game.story.push(now.map((x) => +x.toFixed(4)));
    if (Math.abs(d) > 0.045) game.marks.push({ i: game.story.length, d: +d.toFixed(3), p, text: this.describe(a, ev, p) });
  }

  describe(a, ev, p) {
    const me = p === YOU;
    const who = this.nameOf(p);
    const award = ev.find((x) => x.e === 'award');
    if (award) return `${award.p < 0 ? 'Nobody has' : `${this.nameOf(award.p)} took`} the ${award.what === 'road' ? 'longest road' : 'most scarecrows'}`;
    switch (a.t) {
      case 'roll': {
        const roll = s7(ev);
        const got = ev.filter((x) => x.e === 'gain' && x.p === YOU).reduce((k, x) => k + x.k, 0);
        return roll === 7 ? `${who} rolled a 7` : `A ${roll}${got ? `, and ${got} ${got > 1 ? 'cards' : 'card'} for you` : ', and nothing for you'}`;
      }
      case 'town': return `${who} built a town`;
      case 'village': return `${who} built a village`;
      case 'road': return `${who} built a road`;
      case 'card': return me ? `You drew a ${CARD_INFO[ev.find((x) => x.e === 'card').c].name.toLowerCase()}` : `${who} bought a card`;
      case 'bird': return a.v >= 0 ? `${who} sent the magpie to ${a.v === YOU ? 'you' : this.nameOf(a.v)}` : `${who} moved the magpie`;
      case 'trade': return `${who} traded with ${a.q === YOU ? 'you' : this.nameOf(a.q)}`;
      case 'market': return `${who} held a market day`;
      default: return `${who} made a move`;
    }
  }

  /* --------------------------------------------------------------- rivals */
  async rivalStep() {
    const { s } = this;
    const p = s.turn; const mind = this.minds[p];
    this.setLine(s.phase === 'village0' || s.phase === 'road0' ? `${this.nameOf(p)} is choosing a corner.` : `${this.nameOf(p)} plays.`);
    this.drawDeck();
    await this.pause(s.phase === 'main' ? 180 : 420);
    if (this.dead) return;
    if (s.phase === 'main') {
      const w = wish(s, p, mind, this.minds, YOU);
      if (w) {
        mind.offered = s.turns;
        const deal = { t: 'trade', q: w.to, give: w.give, get: w.get };
        if (w.to !== YOU) { await this.play(deal); return; }
        const yes = await this.askOffer(p, w);
        if (this.dead) return;
        if (yes) { feel(mind, 0.5); this.game.tally.deals += 1; await this.play(deal); this.talk(p, 'deal', { always: true }); } else { feel(mind, -0.12); }
        return;
      }
    }
    await this.play(decide(s, p, mind));
  }

  /* A rival asks you for a trade. */
  askOffer(p, w) {
    return new Promise((done) => {
      const answer = (yes) => { if (!this.offer) return; this.offer = null; play(yes ? 'deal' : 'tap'); knock(); this.drawDeck(); done(yes); };
      this.offer = { p, w, answer };
      play('turn');
      this.drawTop();
      this.drawDeck();
    });
  }

  /** A short line in a speech bubble over the rival's face. */
  talk(p, what, { r = null, always = false, mood = null } = {}) {
    if (p === YOU || p < 0) return;
    const { s } = this;
    if (!always && (s.turns - this.talked[p] < 3 || Math.random() < 0.45)) return;
    this.talked[p] = s.turns;
    const text = say(this.ids[p], what, Math.random, r);
    if (!text) return;
    const card = this.rivalsEl.children[p - 1];
    for (const old of this.rivalsEl.querySelectorAll('.kt-say')) old.remove();   // one voice at a time
    const b = h('span.kt-say', { class: p === 1 ? 'first' : p === this.n - 1 ? 'last' : '' }, text);
    card.append(b);
    setTimeout(() => b.classList.add('out'), 2300);
    setTimeout(() => b.remove(), 2700);
    if (mood) this.flash(p, mood);
  }

  /** Show a feeling for a moment. */
  flash(p, mood, ms = 1700) {
    if (p === YOU) return;
    const f = this.rivalsEl.children[p - 1]?.querySelector('.kt-face');
    if (!f) return;
    f.innerHTML = this.faceOf(p, mood);
    f.classList.remove('hop'); void f.offsetWidth; f.classList.add('hop');
    clearTimeout(f._t);
    f._t = setTimeout(() => { if (f.isConnected) f.innerHTML = this.faceOf(p); }, ms);
  }

  /* ------------------------------------------------------------- your move */
  yourMove() {
    const { s } = this;
    if (s.phase === 'over') return;
    const open = { village0: 'village', road0: 'road', trail: 'road', bird: 'bird', drop: 'drop' }[s.phase];
    if (s.phase !== this.lastPhase && (s.phase === 'roll' || s.phase === 'village0')) { play('turn'); knock(); }
    this.lastPhase = s.phase;
    if (open) this.setMode({ kind: open });
    else this.setMode(null);
  }

  spotsFor(kind) {
    const { s } = this;
    if (s.phase === 'village0') return Array.from({ length: NODES }, (_, n) => n).filter((n) => !s.shut[n]);
    if (s.phase === 'road0') return NODE_EDGES[s.last].filter((e) => s.road[e] < 0);
    if (kind === 'road') return roadSpots(s, YOU);
    if (kind === 'village') return villageSpots(s, YOU);
    if (kind === 'town') return townSpots(s, YOU);
    if (kind === 'bird') return [...new Set(birdMoves(s, YOU).map((a) => a.h))];
    return [];
  }

  /** What your next tap means: null, or {kind, spots, pick, v, c}. */
  setMode(m) {
    this.mode = m;
    this.board.spotlight([]);
    if (m && m.kind !== 'card' && m.kind !== 'drop') {
      m.spots ??= this.spotsFor(m.kind);
      m.pick ??= m.spots.length === 1 && m.kind !== 'bird' ? m.spots[0] : -1;
      this.board.spots(m.kind === 'bird' ? 'tile' : m.kind, m.spots, this.colors[YOU]);
      this.board.ghost(m.pick >= 0 ? m.kind : null, m.pick, this.colors[YOU]);
    } else { this.board.spots(null); this.board.ghost(null); }
    if (m?.kind === 'drop') m.c ??= [0, 0, 0, 0, 0];
    if (this.showValues) this.cornerValues();
    this.drawHand();
    this.drawDeck();
  }

  mustChoose() { return ['village0', 'road0', 'trail', 'bird', 'drop'].includes(this.s.phase); }

  tapSea(e) {
    if (e.target.closest('button')) return;
    if (this.running && !this.offer) { this.hurry = true; return; }
    if (this.busy) return;
    const { mode: m, s } = this;
    if (s.turn !== YOU && !this.offer) return;
    if (m?.spots) {
      const id = this.board.nearest(m.kind === 'bird' ? 'tile' : m.kind, m.spots, e.clientX, e.clientY, m.kind === 'bird' ? 1 : 0.75);
      if (id < 0) { if (!this.mustChoose()) this.setMode(null); else this.tileInfo(e); return; }
      if (id === m.pick) { this.confirmPick(); return; }
      m.pick = id; m.v = undefined;
      play('tap'); knock();
      this.board.ghost(m.kind, id, this.colors[YOU]);
      this.drawDeck();
      return;
    }
    // Nothing chosen yet: a tap on a spot you can afford picks the piece.
    if (s.phase === 'main' && !this.offer) {
      for (const kind of ['town', 'village', 'road']) {
        if (!covers(s.hand[YOU], COST[kind])) continue;
        const spots = this.spotsFor(kind);
        const id = this.board.nearest(kind, spots, e.clientX, e.clientY, 0.36);
        if (id >= 0) { play('tap'); knock(); this.setMode({ kind, spots, pick: id }); return; }
      }
    }
    this.tileInfo(e);
  }

  tileInfo(e) {
    const t = this.board.nearest('tile', this.s.isle.num.map((_, i) => i), e.clientX, e.clientY, 0.8);
    if (t >= 0) { play('tap'); tilePanel(this, t); }
  }

  confirmPick() {
    const { mode: m, s } = this;
    if (!m) return;
    if (m.kind === 'card') { this.act({ t: 'card' }); return; }
    if (m.kind === 'drop') { if (total(m.c) === s.owe[YOU]) this.act({ t: 'drop', p: YOU, c: m.c }); return; }
    if (m.pick < 0) return;
    if (m.kind === 'bird') {
      const vs = victims(s, YOU, m.pick);
      if (vs.length > 1 && m.v == null) return;                // choose whom first
      const v = vs.length ? (m.v ?? vs[0]) : -1;
      if (v < 0) { this.act({ t: 'bird', h: m.pick, v }); return; }
      pickPanel(this, v, () => this.act({ t: 'bird', h: m.pick, v }));
      return;
    }
    knock('firm');
    this.act(m.kind === 'road' ? { t: 'road', e: m.pick } : { t: m.kind, n: m.pick });
  }

  async takeBack() {
    const last = this.undo.pop();
    if (!last || this.busy || this.running) return;
    const { s, belief } = JSON.parse(last);
    for (const k of Object.keys(s)) this.s[k] = s[k];
    this.game.belief = belief;
    this.hands = this.s.hand.map((x) => x.slice()); this.pebs = this.s.peb.slice();
    play('card');
    this.board.draw(this.s, { fresh: false });
    this.drawTop(); this.drawOdds();
    this.save();
    this.yourMove();
  }

  /** What do you want to build? Affordable: choose a spot. Else: find a deal. */
  want(kind) {
    const { s } = this;
    if (this.busy || this.running || s.phase !== 'main') return;
    play('tap'); knock();
    if (this.mode?.kind === kind) { this.setMode(null); return; }
    const lack = COST[kind].map((k, r) => Math.max(0, k - s.hand[YOU][r]));
    if (total(lack)) { this.setMode(null); tradePanel(this, { get: lack, kind }); return; }
    if (kind === 'card') {
      if (s.at >= s.deck.length) { this.setLine('All cards are gone.', 'no'); return; }
      this.setMode({ kind: 'card' });
      return;
    }
    const spots = this.spotsFor(kind);
    if (!spots.length) {
      this.setLine(kind === 'village' ? 'No free corner on your roads. A road opens one.' : kind === 'town' ? 'A town grows out of a village, and you have none.' : 'No room for a road.', 'no');
      return;
    }
    this.setMode({ kind, spots });
  }

  /* --------------------------------------------------------------- drawing */
  drawTop() {
    const { s } = this;
    const keep = [...this.rivalsEl.children].map((c) => c.querySelector('.kt-say'));
    this.rivalsEl.classList.toggle('three', this.n > 3);
    this.rivalsEl.replaceChildren(...this.ids.slice(1).map((id, i) => {
      const p = i + 1;
      const cards = total(this.hands[p]);
      const el = h('button.kt-rival', {
        class: [s.turn === p && s.phase !== 'over' ? 'on' : '', this.offer?.p === p ? 'asks' : ''].join(' '),
        style: { '--c': this.colors[p] }, 'aria-label': `${this.nameOf(p)}: ${openPoints(s, p)} points, ${cards} cards`,
        onclick: () => { play('tap'); rivalPanel(this, p); },
      },
      h('span.kt-face', { html: this.faceOf(p) }),
      h('span.kt-rinfo',
        h('b', this.nameOf(p)),
        h('span.kt-chips',
          h('i.kt-cards', { class: cards > LIMIT ? 'many' : '', title: 'Cards in hand' }, String(cards)),
          cardCount(s, p) ? h('i.kt-devs', { title: 'Hidden cards' }, String(cardCount(s, p))) : null,
          s.roadTop === p ? h('i.kt-aw', { html: roadIcon(this.colors[p], 16) }) : null,
          s.birdTop === p ? h('i.kt-aw', { html: cardArt(0, 18) }) : null)),
      h('span.kt-pts', { class: s.goal - openPoints(s, p) <= 2 ? 'close' : '' }, String(openPoints(s, p))));
      if (keep[i]) el.append(keep[i]);
      return el;
    }));
  }

  /* The live win chance: hidden until you switch it on in the menu. */
  drawOdds() {
    const { s } = this;
    this.odds.classList.toggle('on', Boolean(local.get('lab.kiesel.odds', false)) && s.round > 0);
    if (!this.odds.classList.contains('on')) return;
    const c = chances(s, YOU);
    this.odds.replaceChildren(...c.map((x, p) => h('i', { style: { flexGrow: Math.max(0.02, x), background: this.colors[p] } }, x > 0.13 ? `${Math.round(100 * x)}%` : '')));
  }

  drawTray() {
    const [a, b] = this.s.die;
    this.tray.replaceChildren(...(a ? [h('span', { html: die(a, 30) + die(b, 30) })] : []));
    this.tray.classList.toggle('empty', !a);
  }

  drawHand() {
    const { s, mode: m } = this;
    const drop = m?.kind === 'drop';
    const next = s.phase === 'main' || s.phase === 'roll';
    this.handEl.replaceChildren(
      h('button.kt-me', { 'aria-label': 'Your points', onclick: () => { play('tap'); standingPanel(this); }, class: s.turn === YOU ? 'on' : '' },
        h('b', String(points(s, YOU))), h('small', `of ${s.goal}`)),
      h('div.kt-res', RES.map((name, r) => {
        const k = this.hands[YOU][r] - (drop ? m.c[r] : 0);
        return h('button.kt-slot', {
          class: [k ? '' : 'none', `r${r}`, drop && m.c[r] ? 'cut' : ''].join(' '), 'data-r': r, 'aria-label': `${k} ${name}`,
          onclick: () => this.tapSlot(r),
        }, h('span', { html: resIcon(r, 34) }), h('b', String(k)), drop && m.c[r] ? h('em', `-${m.c[r]}`) : null);
      })),
      h('button.kt-purse', { class: cardCount(s, YOU) ? '' : 'none', 'aria-label': 'Your cards', onclick: () => { play('tap'); cardsPanel(this); } },
        h('span', { html: cardIcon(34) }), h('b', String(cardCount(s, YOU))),
        next && s.turn === YOU && !s.carded && cardPlays(s, YOU).length ? h('i.dot') : null),
      s.pebbles ? h('button.kt-purse.peb', { class: `${this.pebs[YOU] ? '' : 'none'} ${this.pebs[YOU] >= PEBBLES ? 'full' : ''}`, 'aria-label': 'Your pebbles', onclick: () => { play('tap'); tradePanel(this, {}); } },
        h('span', { html: pebbleIcon(30) }), h('b', String(this.pebs[YOU]))) : null);
  }

  tapSlot(r) {
    const { mode: m, s } = this;
    if (m?.kind === 'drop') {
      if (this.s.hand[YOU][r] - m.c[r] > 0 && total(m.c) < s.owe[YOU]) m.c[r] += 1;
      else m.c[r] = 0;
      play('tap'); knock();
      this.drawHand(); this.drawDeck();
      return;
    }
    if (this.busy || this.running || this.offer) return;
    play('tap');
    tradePanel(this, {});
  }

  setLine(text, tone = '') {
    this.line.className = `kt-line ${tone}`;
    this.line.textContent = text;
    if (tone === 'no') { play('no'); this.line.classList.add('shake'); }
  }

  /** Build row and action row, for whatever is possible now. */
  drawDeck() {
    const { s, mode: m } = this;
    const mine = s.turn === YOU && !this.offer;
    const main = mine && s.phase === 'main';
    const hand = this.hands[YOU];
    this.deck.classList.toggle('waiting', !mine && !this.offer);
    this.buildEl.classList.toggle('gone', s.round === 0);     // else it keeps its place, so the island stays put
    const pic = { road: roadIcon(this.colors[YOU], 34), village: villageIcon(this.colors[YOU], 38), town: townIcon(this.colors[YOU], 40), card: cardIcon(34) };
    this.buildEl.replaceChildren(...Object.keys(PIECE).map((kind) => {
      const can = covers(hand, COST[kind]);
      const room = kind === 'card' ? s.at < s.deck.length : this.spotsFor(kind).length > 0;
      const left = hand.slice();
      const cost = COST[kind].flatMap((k, r) => Array.from({ length: k }, () => { const ok = left[r] > 0; left[r] -= 1; return h('i', { class: ok ? 'ok' : '', html: resIcon(r, 15) }); }));
      return h('button.kt-piece', {
        class: [can && room ? 'can' : '', m?.kind === kind ? 'on' : '', main ? '' : 'off'].join(' '), 'aria-label': kind,
        onclick: () => this.want(kind),
      }, h('span.pic', { html: pic[kind] }), h('span.cost', cost));
    }));
    this.actEl.replaceChildren(...this.buttons().filter(Boolean));
    this.prompt();
  }

  /* One line that always says what to do now. */
  prompt() {
    const { s, mode: m, offer } = this;
    if (offer) { this.setLine(`${this.nameOf(offer.p)} asks:`); return; }
    if (s.turn !== YOU && !(s.phase === 'drop' && s.owe[YOU])) return;
    const text = {
      village0: s.step < s.n ? 'Pick a corner for your first village. Red numbers pay most.' : 'Second village. It pays its cards right away.',
      road0: 'Now a road. Toward the next good corner?',
      drop: `Too many cards! The magpie wants ${s.owe[YOU]}. Tap what you can spare.`,
      bird: s.phase === 'bird' && m?.pick >= 0 ? this.birdLine(m) : 'Where should the magpie land?',
      trail: s.free > 1 ? 'Two free roads. Place the first.' : 'One more free road.',
    }[s.phase];
    if (text) { this.setLine(text); return; }
    if (s.phase === 'roll') { this.hopeLine(); return; }
    if (m?.kind === 'card') this.setLine('A mystery card. Scarecrows, gifts, or a secret point.');
    else if (m) this.setLine(m.pick >= 0 ? 'Tap again to build.' : 'Tap a glowing spot.');
    else {
      const can = ['town', 'village', 'card', 'road'].filter((x) => covers(s.hand[YOU], COST[x]) && (x === 'card' ? s.at < s.deck.length : this.spotsFor(x).length));
      const words = { town: 'build a town', village: 'build a village', card: 'buy a card', road: 'build a road' };
      this.setLine(can.length ? `You can ${words[can[0]]}${can[1] ? ` or ${words[can[1]]}` : ''}.` : 'Trade for what is missing, or pass the dice.');
    }
  }

  /* Before your roll: which numbers would be great now? Tap it for the odds. */
  hopeLine() {
    const { s } = this;
    const cards = total(s.hand[YOU]);
    const w = hopes(s, YOU);
    const num = (n) => h('i', { class: n === 7 ? 'bad' : n === 6 || n === 8 ? 'hot' : '' }, String(n));
    if (cards > LIMIT) {
      this.setLine('');
      this.line.append(h('button.kt-hope.bad', { onclick: () => { play('tap'); hopePanel(this, { nums: [7], cost: cards >> 1 }); } }, `${cards} cards! Anything but a `, num(7)));
      return;
    }
    if (!w) { this.setLine('Your turn. Good luck!'); return; }
    if (w.ready) { this.setLine(`Your turn. You can already build a ${w.kind}!`); return; }
    const some = w.nums.slice(0, 4);
    this.setLine('');
    this.line.append(h('button.kt-hope', { onclick: () => { play('tap'); hopePanel(this, w); } },
      ...some.flatMap((n, i) => [i ? (i === w.nums.length - 1 ? ' or ' : ' ') : '', num(n)]), w.nums.length > 4 ? ' and more' : '',
      w.sure ? ` gets you a ${w.kind}!` : ` would help with a ${w.kind}`));
  }

  /* Gold rings around the numbers you hope for, whoever rolls. */
  drawHope() {
    const { s } = this;
    const calm = s.round > 0 && s.phase !== 'over' && !(s.turn === YOU && s.phase !== 'roll');
    const w = calm ? hopes(s, YOU) : null;
    this.board.hope(w && (w.sure || s.turn === YOU) ? luckyTiles(s, YOU, w.nums) : []);
  }

  birdLine(m) {
    const vs = victims(this.s, YOU, m.pick);
    if (!vs.length) return 'Nobody to rob here.';
    return vs.length > 1 && m.v == null ? 'Whose card do you want?' : `One card from ${this.nameOf(m.v ?? vs[0])}.`;
  }

  buttons() {
    const { s, mode: m, offer } = this;
    if (offer) {
      const { w } = offer;
      const pile = (c) => c.flatMap((k, r) => Array.from({ length: k }, () => h('i', { html: resIcon(r, 30) })));
      return [h('div.kt-offer', h('span.pile', pile(w.get)), h('small', 'for'), h('span.pile', pile(w.give))),
        h('button.kt-btn', { onclick: () => offer.answer(false) }, 'No'),
        h('button.kt-btn.go', { onclick: () => offer.answer(true) }, 'Deal')];
    }
    if (s.phase === 'over') return [];
    if (s.phase === 'drop' && s.owe[YOU]) {
      const left = s.owe[YOU] - total(m?.c || [0, 0, 0, 0, 0]);
      return [h('button.kt-btn.go.wide', { disabled: left > 0, onclick: () => this.confirmPick() }, left ? `${left} more` : 'Throw them to the magpie')];
    }
    if (s.turn !== YOU) return [h('button.kt-btn.wide.quiet', { onclick: () => { this.hurry = true; play('tap'); } }, this.hurry ? 'Hurrying...' : 'Hurry up')];
    const cancel = this.mustChoose() ? null : h('button.kt-btn.icon', { 'aria-label': 'Cancel', onclick: () => { play('tap'); this.setMode(null); } }, icon('close'));
    if (m?.kind === 'bird' && m.pick >= 0) {
      const vs = victims(s, YOU, m.pick);
      if (vs.length > 1) {
        return vs.map((v) => h('button.kt-btn.who', { style: { '--c': this.colors[v] }, onclick: () => { m.v = v; this.confirmPick(); } },
          h('span', { html: this.faceOf(v, 'shock', 34) }), `Rob ${this.nameOf(v)}`));
      }
      return [h('button.kt-btn.go.wide', { onclick: () => this.confirmPick() }, vs.length ? `Rob ${this.nameOf(vs[0])}` : 'Land here')];
    }
    if (m?.spots) {
      const label = { road: 'Build the road', village: 'Build the village', town: 'Build the town', bird: 'Pick a tile' }[m.kind];
      return [cancel, h('button.kt-btn.go.wide', { disabled: m.pick < 0, onclick: () => this.confirmPick() }, m.pick < 0 ? (m.kind === 'bird' ? 'Tap a tile' : 'Tap a glowing spot') : s.round === 0 ? 'Here!' : label)];
    }
    if (m?.kind === 'card') return [cancel, h('button.kt-btn.go.wide', { onclick: () => this.confirmPick() }, 'Buy the card')];
    if (s.phase === 'roll') {
      const b = h('button.kt-btn.go.wide.roll', h('span', { html: die(5, 30) + die(3, 30) }), h('b', 'Roll', local.get('lab.kiesel.shook', false) ? null : h('small', 'Hold to shake')));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.shake(); });
      b.addEventListener('pointerup', () => this.letGo());
      b.addEventListener('pointercancel', () => this.letGo());
      b.addEventListener('pointerleave', () => { if (this.shaking) this.letGo(); });
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { this.shake(); this.letGo(); } });
      return [cardPlays(s, YOU).some((a) => a.t === 'scare') ? h('button.kt-btn', { onclick: () => { play('tap'); cardsPanel(this); } }, 'Play a card') : null, b];
    }
    return [
      this.undo.length ? h('button.kt-btn.icon', { 'aria-label': 'Undo', onclick: () => this.takeBack() }, icon('undo')) : null,
      h('button.kt-btn', { onclick: () => { play('tap'); tradePanel(this, {}); } }, icon('swap'), 'Trade'),
      h('button.kt-btn.go', { onclick: () => { play('tap'); knock(); this.act({ t: 'end' }); } }, 'Done'),
    ];
  }

  /* ------------------------------------------------------------------ dice */
  shake() {
    if (this.shaking || this.busy || this.running) return;
    this.shaking = Date.now();
    this.root.classList.add('hoping');
    this.dice?.remove();
    this.dice = h('div.kt-dice.shaking', h('span.a', { html: die(6, 62) }), h('span.b', { html: die(1, 62) }));
    this.sea.append(this.dice);
    const rattle = () => { if (!this.shaking) return; play('shake'); knock(); this.spin(); this._rattle = setTimeout(rattle, 290); };
    rattle();
  }

  spin() {
    if (!this.dice) return;
    for (const c of this.dice.children) c.innerHTML = die(1 + Math.floor(Math.random() * 6), 62);
  }

  async letGo() {
    if (!this.shaking) return;
    const held = Date.now() - this.shaking;
    if (held > 700) local.set('lab.kiesel.shook', true);
    if (held < 260) await sleep(260 - held);
    clearTimeout(this._rattle);
    this.shaking = 0;
    this.act({ t: 'roll' });
  }

  async rollShow(d, p) {
    const mine = p === YOU;
    if (!this.dice) { this.dice = h('div.kt-dice', h('span.a'), h('span.b')); this.sea.append(this.dice); }
    const el = this.dice;
    el.className = `kt-dice tumble ${mine ? '' : 'small'}`;
    const t0 = performance.now(); const len = (mine ? 560 : 400) * this.k();
    if (!mine) play('shake');
    while (performance.now() - t0 < len) { this.spin(); await sleep(62); }
    if (this.dead) return;
    el.children[0].innerHTML = die(d[0], 62); el.children[1].innerHTML = die(d[1], 62);
    el.className = `kt-dice landed ${mine ? '' : 'small'}`;
    play('land'); if (mine) knock('firm');
    const roll = d[0] + d[1];
    el.append(h('b.sum', { class: roll === 7 ? 'seven' : roll === 6 || roll === 8 ? 'hot' : '' }, String(roll)));
    await this.pause(mine ? 520 : 330);
    el.classList.add('gone');
    this.drawTray();
    setTimeout(() => el.remove(), 260);
    this.dice = null;
  }

  /* -------------------------------------------------------------- the show */
  async show(ev, a, by) {
    for (let i = 0; i < ev.length;) {
      if (this.dead) return;
      const x = ev[i];
      if (x.e === 'gain' || x.e === 'pebble') {
        const list = [];
        while (i < ev.length && (ev[i].e === 'gain' || ev[i].e === 'pebble')) { list.push(ev[i]); i += 1; }
        await this.harvestShow(list, by);
        continue;
      }
      if (this[`on_${x.e}`]) await this[`on_${x.e}`](x, a);
      i += 1;
    }
  }

  /** Where things fly to: your slot for r, a rival's face, or the purse. */
  spot(p, r = null) {
    const el = p === YOU ? (r === 'peb' ? this.handEl.querySelector('.peb') : r === 'card' ? this.handEl.querySelector('.kt-purse') : this.handEl.querySelector(`[data-r="${r}"]`))
      : this.rivalsEl.children[p - 1]?.querySelector('.kt-face');
    const b = (el || this.deck).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }

  fly(html, from, to, { ms = 520, delay = 0, size = 34, arc = 60, end = 0.75 } = {}) {
    const el = h('div.kt-flying', { html, style: { left: `${from.x - size / 2}px`, top: `${from.y - size / 2}px`, width: `${size}px`, height: `${size}px` } });
    this.air.append(el);
    const dx = to.x - from.x; const dy = to.y - from.y;
    const k = this.k();
    const run = el.animate([
      { transform: 'translate(0,0) scale(.2)', opacity: 0 },
      { transform: `translate(0,${-arc * 0.5}px) scale(1.25)`, opacity: 1, offset: 0.24, easing: 'ease-in-out' },
      { transform: `translate(${dx * 0.55}px,${dy * 0.5 - arc}px) scale(1.1)`, offset: 0.62, easing: 'ease-in' },
      { transform: `translate(${dx}px,${dy}px) scale(${end})`, opacity: 1 },
    ], { duration: Math.max(90, ms * k), delay: delay * k, fill: 'both' });
    return run.finished.then(() => el.remove(), () => el.remove());
  }

  async harvestShow(list, by) {
    const { s, game } = this;
    const dice = s.round > 0;
    if (dice) {
      const roll = s.die[0] + s.die[1];
      this.board.hit(roll, s.bird);
      for (let p = 0; p < s.n; p++) if (list.some((x) => x.e === 'gain' && x.p === p)) game.lastRoll[p] = roll;
    }
    const waits = [];
    let mine = 0; let theirs = 0;
    const each = Array(s.n).fill(0);
    for (const x of list.filter((y) => y.e === 'gain')) {
      game.tally.got[x.p] += x.k; each[x.p] += x.k;
      for (let j = 0; j < x.k; j++) {
        const from = this.board.toScreen(j || !dice ? nodeAt(x.n) : tileAt(x.t));
        const you = x.p === YOU;
        const step = you ? mine++ : theirs++;
        const delay = you ? step * 95 : 40 + theirs * 45;
        waits.push(this.fly(resIcon(x.r, you ? 40 : 28), from, this.spot(x.p, x.r), { delay, ms: you ? 600 : 460, size: you ? 40 : 28 })
          .then(() => {
            if (this.dead) return;
            this.hands[x.p][x.r] += 1;
            if (you) { play('gain', step); knock(); this.bump(x.r); } else { play('rival', step); this.countCards(x.p); }
          }));
      }
    }
    for (const x of list.filter((y) => y.e === 'pebble')) {
      const you = x.p === YOU;
      const from = this.board.toScreen([0, 470]);
      waits.push(this.fly(pebbleIcon(you ? 36 : 22), from, this.spot(x.p, 'peb'), { size: you ? 36 : 22, ms: 480, arc: 30 })
        .then(() => { if (this.dead) return; this.pebs[x.p] += 1; if (you) { play('pebble'); this.drawHand(); } }));
    }
    await Promise.all(waits);
    if (dice) {
      for (let p = 1; p < s.n; p++) {
        if (each[p] >= 3) { this.flash(p, 'glad'); this.talk(p, 'big', { always: each[p] > 3 }); } else if (each[p] === 2) this.talk(p, 'gain');
        else if (each[p]) this.flash(p, 'happy', 900);
      }
      if (each[YOU] >= 3 && !this.lucky) this.shout(`${each[YOU]} cards!`, 'good');
      if (by === YOU && !each[YOU] && s.pebbles && s.peb[YOU] === PEBBLES) this.shout('3 pebbles: pick any card!', 'good');
    }
  }

  bump(r) {
    const el = this.handEl.querySelector(`[data-r="${r}"]`);
    if (!el) return;
    el.querySelector('b').textContent = String(this.hands[YOU][r]);
    el.classList.remove('none', 'bump'); void el.offsetWidth; el.classList.add('bump');
  }

  countCards(p) {
    const el = this.rivalsEl.children[p - 1]?.querySelector('.kt-cards');
    if (el) { const k = total(this.hands[p]); el.textContent = String(k); el.classList.toggle('many', k > LIMIT); }
  }

  /** A big word over the island. */
  shout(text, tone = '') {
    const b = h('div.kt-shout', { class: tone }, text);
    this.banner.replaceChildren(b);
    setTimeout(() => b.remove(), 1500);
  }

  sync() { this.hands = this.s.hand.map((x) => x.slice()); this.pebs = this.s.peb.slice(); this.drawTop(); this.drawHand(); }

  async on_village(x) { return this.built(x, 'village'); }
  async on_town(x) { return this.built(x, 'town'); }
  async on_road(x) { return this.built(x, 'road'); }

  async built(x, kind) {
    if (!x.opening) this.sync(); else this.drawTop();
    this.board.draw(this.s);
    if (x.p === YOU || kind !== 'road') play(kind); else play('land');
    if (x.p === YOU) knock('firm');
    const at = this.board.toScreen(kind === 'road' ? edgeAt(x.x) : nodeAt(x.n));
    this.puff(at, this.colors[x.p]);
    if (kind === 'town') { this.talk(x.p, 'town'); if (x.p === YOU) this.sparkle(at); }
    if (kind === 'village' && !x.opening) this.blockedPlan(x);
    await this.pause(x.p === YOU ? 260 : 430);
  }

  /* You took a corner that a rival could have used. */
  blockedPlan(x) {
    if (x.p !== YOU) return;
    for (let p = 1; p < this.s.n; p++) {
      if (NODE_EDGES[x.n].some((e) => this.s.road[e] === p)) { feel(this.minds[p], -0.7); this.talk(p, 'block', { always: true, mood: 'angry' }); return; }
    }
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

  sparkle(at) { confetti(26, at); }

  async on_dice(x) {
    await this.rollShow(x.d, x.p);
    const w = this.hoped;
    this.root.classList.remove('hoping');
    this.board.hope();
    this.lucky = Boolean(w?.sure && w.nums.includes(x.roll));
    if (this.dead || !w?.sure) return;
    if (this.lucky) { this.shout(`Yes! Enough for a ${w.kind}!`, 'good'); play('star'); knock([14, 30, 26]); }
    else if (x.p === YOU && x.roll !== 7 && w.nums.some((n) => Math.abs(n - x.roll) === 1) && Math.random() < 0.5) this.shout('So close!', 'soft');
  }

  async on_seven(x) {
    this.game.tally.sevens += 1;
    play('bird');
    this.root.classList.remove('quake'); void this.root.offsetWidth; this.root.classList.add('quake');
    this.shout('The magpie!', 'bad');
    this.talk(1 + Math.floor(Math.random() * (this.n - 1)), 'seven');
    if (x.owe[YOU]) knock([20, 40, 20]);
    discover('seven');
    await this.pause(620);
  }

  async on_drop(x) {
    const jobs = [];
    x.c.forEach((k, r) => { for (let j = 0; j < k; j++) jobs.push(this.fly(resIcon(r, 28), this.spot(x.p, r), this.board.toScreen(tileAt(this.s.bird)), { size: 28, delay: jobs.length * 45, ms: 420 })); });
    this.sync();
    if (x.p === YOU) play('ouch'); else { this.flash(x.p, 'sad'); }
    await Promise.all(jobs);
  }

  async on_bird(x) {
    play('wings');
    this.board.setBird(x.h);
    await this.pause(760);
    play('bird');
  }

  async on_steal(x) {
    const { s, game } = this;
    const known = x.p === YOU || x.v === YOU;
    game.tally.robbed[x.p] += 1;
    const pic = known ? resIcon(x.r, 40) : cardIcon(30);
    this.hands[x.v] = s.hand[x.v].slice(); this.drawTop(); this.drawHand();
    if (x.v === YOU) { play('ouch'); knock([15, 30, 15]); } else play('card');
    await this.fly(pic, this.spot(x.v, x.r), this.spot(x.p, x.r), { size: known ? 44 : 30, ms: 760, arc: 40 });
    this.sync();
    if (x.p === YOU) {
      const mind = this.minds[x.v];
      const grudge = mind.mood > -0.9;
      feel(mind, -1);
      this.talk(x.v, 'robbed', { r: x.r, always: true, mood: 'angry' });
      this.setLine(`You took 1 ${RES[x.r]}.`);
      if (grudge && mind.mood <= -1.5) discover('grudge');
    } else if (x.v === YOU) {
      this.shout(`${this.nameOf(x.p)} took 1 ${RES[x.r]}`, 'bad');
      this.talk(x.p, 'robs', { always: true, mood: 'smug' });
      await this.pause(380);
    } else { feel(this.minds[x.v], 0.15); this.flash(x.v, 'angry'); }
  }

  async on_card(x) {
    this.sync();
    if (x.p !== YOU) { play('card'); await this.fly(cardIcon(30), this.board.toScreen([0, 430]), this.spot(x.p), { size: 30 }); return; }
    await this.reveal(x.c);
    if (x.c === 4) discover('landmark');
  }

  /* You drew a card: it lies face down until you tap it. */
  reveal(c) {
    return new Promise((done) => {
      const info = CARD_INFO[c];
      play('card');
      let open = false;
      const inner = h('div.kt-flip',
        h('div.side.back', { html: cardIcon(96) }),
        h('div.side.front', { style: { background: info.color } }, h('span', { html: cardArt(c, 128) }), h('b', info.name), h('p', info.text)));
      const card = h('button.kt-draw', { 'aria-label': 'Turn the card over', onclick: () => {
        if (!open) { open = true; inner.classList.add('open'); play('flip'); knock('firm'); if (c === 4) setTimeout(() => play('star'), 260); return; }
        el.classList.add('out'); setTimeout(() => { el.remove(); done(); }, 200);
        play('pop');
      } }, inner, h('small.kt-hint', 'Tap'));
      const el = h('div.kt-over', card);
      this.root.append(el);
      if (this.dead) done();
    });
  }

  async on_play(x) {
    const { s } = this;
    const who = x.p === YOU ? 'You' : this.nameOf(x.p);
    this.drawHand();
    this.shout(CARD_INFO[x.c].name, 'good');
    play('flip');
    await this.pause(480);
    if (x.c === 1) {
      const from = this.board.toScreen([0, 0]);
      await Promise.all([x.a, x.b].filter((r) => r >= 0).map((r, i) => this.fly(resIcon(r, 38), from, this.spot(x.p, r), { delay: i * 110, size: 38 }).then(() => { if (x.p === YOU) { this.hands[YOU][r] += 1; this.bump(r); play('gain', i); } })));
    }
    if (x.c === 2) {
      const jobs = [];
      x.took.forEach((k, q) => { for (let j = 0; j < Math.min(k, 5); j++) jobs.push(this.fly(resIcon(x.r, 34), this.spot(q, x.r), this.spot(x.p, x.r), { delay: jobs.length * 80 }).then(() => play('gain', jobs.length))); });
      await Promise.all(jobs);
      const all = total([...x.took, 0, 0, 0, 0, 0].slice(0, 5));
      this.shout(`${who} got ${all} ${RES[x.r]}`, x.p === YOU ? 'good' : 'bad');
      for (let q = 1; q < s.n; q++) if (x.took[q] && x.p === YOU) { feel(this.minds[q], -0.6); this.flash(q, 'shock'); }
      if (x.took[YOU]) knock([15, 30, 15]);
    }
    this.sync();
  }

  async on_bank(x) {
    const sea = this.board.toScreen([0, 450]);
    this.hands[x.p][x.g] -= x.k; this.drawHand(); this.drawTop();
    if (x.p === YOU) play('deal');
    await Promise.all(Array.from({ length: x.k }, (_, i) => this.fly(resIcon(x.g, 28), this.spot(x.p, x.g), sea, { size: 28, delay: i * 40, ms: 320, arc: 20 })));
    await this.fly(resIcon(x.r, 38), sea, this.spot(x.p, x.r), { size: 38, ms: 420 });
    if (x.p === YOU) { play('gain', 3); this.sync(); }
  }

  async on_swap(x) {
    if (x.p === YOU) play('pebble');
    await this.fly(resIcon(x.r, 38), this.board.toScreen([0, 450]), this.spot(x.p, x.r), { size: 38, ms: 460 });
    if (x.p === YOU) { play('gain', 2); discover('pebbles'); }
    this.sync();
  }

  async on_trade(x) {
    const jobs = [];
    const send = (c, from, to) => c.forEach((k, r) => { for (let j = 0; j < k; j++) jobs.push(this.fly(resIcon(r, 34), this.spot(from, r), this.spot(to, r), { delay: jobs.length * 70, ms: 560 })); });
    send(x.give, x.p, x.q); send(x.get, x.q, x.p);
    if (x.p === YOU || x.q === YOU) play('deal'); else this.shout(`${this.nameOf(x.p)} and ${this.nameOf(x.q)} trade`, 'soft');
    await Promise.all(jobs);
    this.sync();
    for (const p of [x.p, x.q]) if (p !== YOU) this.flash(p, 'happy', 1100);
    if (x.p === YOU || x.q === YOU) discover('trade');
  }

  async on_award(x) {
    this.drawTop();
    if (x.p < 0) return;
    const what = x.what === 'road' ? 'Longest road' : 'Most scarecrows';
    this.shout(`${what}: ${x.p === YOU ? 'yours' : this.nameOf(x.p)}! +2`, x.p === YOU ? 'good' : 'bad');
    if (x.p === YOU) { play('star'); this.sparkle(this.spot(YOU, 0)); } else this.talk(x.p, 'lead', { always: true, mood: 'smug' });
    if (x.from > 0) this.flash(x.from, 'sad');
    await this.pause(700);
  }

  async on_empty(x) { this.shout(`No ${RES[x.r]} left for all`, 'soft'); await this.pause(500); }

  async on_start() {
    this.drawTop();
    this.shout('Here we go!', 'good');
    play('star');
    await this.pause(500);
    this.talk(1 + Math.floor(Math.random() * (this.n - 1)), 'hello', { always: true });
  }

  async on_turn(x) { this.drawTop(); if (x.p !== YOU) await this.pause(120); }

  /* ----------------------------------------------------------------- extras */
  /** Numbers on the free corners: how many dots, so how often they pay. */
  cornerValues() {
    const { s } = this;
    this.board.notes(!this.showValues ? [] : Array.from({ length: NODES }, (_, n) => n).filter((n) => !s.shut[n]).map((n) => {
      const d = nodeDots(s, n);
      return { n, text: String(d), tone: d >= 11 ? 'hot' : d >= 8 ? 'warm' : '' };
    }));
  }

  /** Ask the owl: the best move by the value function, shown on the island. */
  adviceSpot(a) {
    if (!a) return;
    if (a.t === 'village' || a.t === 'town') this.board.spotlight([{ n: a.n }]);
    if (a.t === 'road') this.board.spotlight([{ e: a.e }]);
    if (a.t === 'bird') this.board.spotlight([{ t: a.h }]);
  }

  closeLayer() { this._close?.(); this._close = null; }
  chanceNow() { return chances(this.s, YOU); }
  ownerName(b) { return b ? this.nameOf(owner(b)) : ''; }
  payoutNow(p, roll) { return payout(this.s, p, roll); }
}

const s7 = (ev) => ev.find((x) => x.e === 'dice')?.roll;

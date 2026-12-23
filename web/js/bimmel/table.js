/* The table of Bimmel: the map, five open cards, your hand, your tickets.
 * Lines you can pay glow, so a turn is one tap on a card or two on a line.
 * rules: engine.js, computer players: brain.js, the map: board.js. */

import { clear, h, randomSeed, uid } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { discover } from '../secrets/found.js';
import { Stage, YOU } from '../table/stage.js';
import { menu, panel, row } from '../table/panel.js';
import { applause, endBox, pickOne, record } from '../table/finale.js';
import { ANY, CITY, LINE, LOCO, PAY, TICKET, pathTo, ways } from './map.js';
import { EACH, LOCOS, LONGEST, apply, bill, canBuild, done, longest, newGame, payments, sum } from './engine.js';
import { HABITS, decide, missing, net, plan } from './brain.js';
import { COLOR_NAME, PAINT, card, mini } from './art.js';
import { RailMap, fit } from './board.js';
import { RAILS, sayRail } from './rivals.js';
import { openRailGuide } from './tour.js';

export const wagonsOf = (lines) => sum(lines.map((l) => LINE[l].len));
const name2 = (l) => `${CITY[LINE[l].a]} to ${CITY[LINE[l].b]}`;
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function freshGame({ rivals = ['pip', 'brack'], seed = null, daily = null } = {}) {
  const sd = (seed ?? randomSeed()) >>> 0; const n = rivals.length + 1;
  return { v: 1, id: uid(), at: Date.now(), daily, opts: { rivals, seed: sd, daily }, s: newGame({ players: n, seed: sd, first: 0 }), story: [], seen: Array.from({ length: n }, () => Array(7).fill(0)), tips: 0, extra: 0 };
}

export class RailTable extends Stage {
  constructor(root, game, hooks) {
    super('bimmel', root, game, hooks);
    this.sel = -1; this.look = -1; this.pick = new Set(); this.gold = [];
    this._build();
  }

  sayLine(id, what) { return sayRail(id, what); }
  clock() { return Math.floor(this.s.turns / this.n); }
  get mine() { return this.s.turn === YOU && !this.busy && !this.running && this.s.phase !== 'over'; }

  /* -------------------------------------------------------------- building */
  _build() {
    const { root } = this;
    clear(root).classList.add('bimmel');
    this.map = new RailMap({ onTap: (l) => this.tapLine(l), label: 'Map of Germany with 48 railway lines' });
    this.market = h('div.bi-market');
    this.sea = h('div.kt-sea', this.map.el, this.market, this.banner);
    this.me = h('button.kt-me', { onclick: () => { play('tap'); this.ticketPanel(); }, 'aria-label': 'Your points and tickets' });
    this.handEl = h('div.bi-hand');
    this.rowEl = h('div.bi-row');
    this.deck = h('footer.kt-deck', this.line, h('div.bi-mine', this.me, this.handEl), this.rowEl);
    root.append(this.topBar(() => this.menu()), this.sea, this.deck, this.layer, this.air);
    this.sea.addEventListener('pointerup', () => { if (this.running) this.hurry = true; });
    this.sizer = new ResizeObserver(() => fit(this.sea, this.map, this.market)); this.sizer.observe(this.sea);
    this.s.own.forEach((p, l) => { if (p >= 0) this.map.set(l, this.colors[p]); });
    this.drawAll();
  }
  stop() { this.sizer.disconnect(); super.stop(); }

  /* -------------------------------------------------------------- the loop */
  async run() {
    if (this.running) return;
    this.running = true;
    while (!this.dead && this.s.phase !== 'over' && this.s.turn !== YOU) await this.rivalStep();
    this.running = false;
    if (this.dead) return;
    if (this.s.phase === 'over') { this.save(); await this.finale(); return; }
    this.hurry = false;
    this.yourMove();
  }

  async rivalStep() {
    const p = this.s.turn; const start = this.s.phase === 'keep' && !this.s.turns;
    if (start) this.setLine(`${this.nameOf(p)} picks tickets.`); else if (this.s.phase === 'main') this.setLine(`${this.nameOf(p)} is thinking.`);
    this.drawTop(); this.drawRow();
    await this.pause(start ? 420 : this.s.phase === 'main' ? 560 : 160);
    if (this.dead) return;
    await this.play(decide(this.s, p, HABITS[this.ids[p]]));
  }

  async play(a) {
    const { s, game } = this; const ev = [];
    const was = this.openPlan();
    apply(s, a, ev);
    if (a.t === 'build') game.story.push(s.lines.slice());
    this.save();
    this.before = was;
    await this.show(ev, a);
    this.drawTop();
  }
  async act(a) {
    if (!this.mine) return;
    this.busy = true;
    this.closeLayer(); this.unselect();
    await this.play(a);
    this.busy = false;
    await this.run();
  }

  yourMove() {
    const { s } = this;
    if (s.phase !== 'draw') { play('turn'); knock(); }
    if (s.phase === 'keep') { this.pick = new Set(); if (!s.turns) setTimeout(() => this.talk(1, 'hello', { always: true }), 600); }
    this.gold = [];
    this.setLine(this.advice());
    this.drawAll();
  }
  advice() {
    const { s } = this;
    if (s.phase === 'keep') return s.turns ? 'Keep at least one. Unfinished tickets cost points.' : 'Which trips do you want? Keep two or three.';
    if (s.phase === 'draw') return 'And one more card.';
    if (s.last >= 0) return 'Your last turn! Use what you have.';
    const can = this.buildable().length; const open = s.tickets[YOU].length - done(s, YOU).length;
    if (s.turns <= this.n) return can ? 'Take two cards, or tap a glowing line.' : 'Take two cards. You need them for your lines.';
    if (!open) return 'All tickets done! Now long lines pay.';
    return can ? 'Your turn: two cards or a glowing line.' : 'Your turn: take two cards.';
  }
  buildable() { const { s } = this; return s.phase === 'main' && s.turn === YOU ? LINE.map((_, l) => l).filter((l) => canBuild(s, YOU, l)) : []; }
  /** How many wagons your open tickets still need, one number per ticket. */
  need(i) { const { s } = this; const t = TICKET[i]; return ways(t.a, (l) => (s.own[l] === YOU ? 0 : s.own[l] >= 0 ? Infinity : LINE[l].len)).far[t.b]; }
  openPlan() { const { s } = this; const ok = done(s, YOU); return Object.fromEntries(s.tickets[YOU].filter((i) => !ok.includes(i)).map((i) => [i, this.need(i)])); }

  /* ------------------------------------------------------------- your taps */
  tapLine(l) {
    if (l < 0) { this.unselect(); this.drawRow(); if (this.mine) this.setLine(this.advice()); return; }
    const { s } = this; const { len, color } = LINE[l]; const own = s.own[l];
    play('tap'); knock();
    if (own >= 0) { this.unselect(); this.setLine(`${name2(l)} is ${own === YOU ? 'yours' : `taken by ${this.nameOf(own)}`}.`); this.drawRow(); return; }
    if (this.sel === l && this.mine && s.phase === 'main') { const pays = payments(s.hand[YOU], l); if (pays.length === 1 && canBuild(s, YOU, l)) { this.act({ t: 'build', l, ...pays[0] }); return; } }
    this.sel = l; this.look = -1; this.map.mark('sel', [l]); this.map.mark('gold', []); this.map.spot('want', []);
    const worth = `${many(PAY[len], 'point')}`; const need = missing(s.hand[YOU], l);
    if (this.mine && s.phase === 'main' && canBuild(s, YOU, l)) this.setLine([h('b', name2(l)), ` for ${worth}. How do you pay?`]);
    else if (s.phase === 'draw' && !need) this.setLine('Take your second card first. Then you can build it.');
    else if (s.wagons[YOU] < len) this.setLine('You do not have enough wagons for it.');
    else this.setLine([h('b', name2(l)), `: ${len} ${color === ANY ? 'cards of one color' : `${COLOR_NAME[color]} card${len > 1 ? 's' : ''}`}, ${worth}. ${need ? `${need} missing.` : ''}`]);
    this.drawRow();
  }
  unselect() { this.sel = -1; this.look = -1; this.map.mark('sel', []); this.map.mark('gold', this.gold); this.map.spot('want', []); }

  tapTicket(i) {
    play('tap'); knock(); this.closeLayer();
    const again = this.look === i; this.unselect();
    if (again) { this.setLine(this.advice()); this.drawRow(); return; }
    this.look = i; const { s } = this; const t = TICKET[i]; const ok = done(s, YOU).includes(i);
    this.map.spot('want', [t.a, t.b]);
    const w = ways(t.a, (l) => (s.own[l] === YOU ? 0 : s.own[l] >= 0 ? Infinity : LINE[l].len)); const list = pathTo(w.via, t.a, t.b);
    if (list) this.map.mark('gold', list.filter((l) => ok || s.own[l] < 0));
    const trip = `${CITY[t.a]} to ${CITY[t.b]}`;
    this.setLine(ok ? [h('b', trip), `: done, ${t.pts} points.`] : list ? [h('b', trip), `: ${many(w.far[t.b], 'wagon')} to go, ${t.pts} points.`] : [h('b', trip), ': no way left. It will cost you points.']);
    this.drawRow();
  }
  tapColor(c) {
    play('tap'); knock();
    const { s } = this; const list = LINE.map((_, l) => l).filter((l) => s.own[l] < 0 && (c === LOCO || LINE[l].color === c));
    const on = this.color === c; this.color = on ? -1 : c;
    this.unselect(); this.map.mark('sel', on || c === LOCO ? [] : list);
    this.setLine(on ? this.advice() : c === LOCO ? 'Locomotives fit every line, whatever its color.' : `${list.length} free lines take ${COLOR_NAME[c]}. Gray ones take any color.`);
    this.drawRow();
  }

  /** The tip: all open tickets planned together. */
  tip() {
    if (!this.mine) return;
    const { s, game } = this; play('pop'); knock(); game.tips += 1; this.closeLayer();
    if (s.phase === 'keep') { this.tipKeep(); return; }
    const p = plan(s, YOU); this.unselect();
    if (!p.lines.length) {
      const best = LINE.map((_, l) => l).filter((l) => s.own[l] < 0 && LINE[l].len <= s.wagons[YOU]).sort((a, b) => missing(s.hand[YOU], a) - 1.5 * LINE[a].len - missing(s.hand[YOU], b) + 1.5 * LINE[b].len).slice(0, 3);
      this.gold = best; this.map.mark('gold', best); this.setLine('Your tickets are done. These long lines fit your cards best.'); return;
    }
    this.gold = p.lines; this.map.mark('gold', p.lines);
    this.setLine([`Vera would build these: ${wagonsOf(p.lines)} wagons for `, p.lost.length ? 'what can still be done.' : s.tickets[YOU].length - done(s, YOU).length > 1 ? 'all your tickets together.' : 'your ticket.']);
  }
  tipKeep() {
    const { s } = this; const list = this.pick.size ? [...this.pick] : s.offer; const cost = (l) => (s.own[l] === YOU ? 0 : s.own[l] >= 0 ? Infinity : LINE[l].len);
    const pairs = list.map((i) => [TICKET[i].a, TICKET[i].b]); const all = net(pairs, cost); const alone = sum(pairs.map(([a, b]) => ways(a, cost).far[b]));
    if (!all) return;
    this.gold = all.lines; this.map.mark('gold', all.lines);
    this.setLine(list.length > 1 && all.cost < alone ? `Together they need only ${all.cost} wagons, one by one ${alone}.` : `${all.cost} wagons. You have ${s.wagons[YOU]}.`);
  }

  /* -------------------------------------------------------------- drawing */
  drawAll() { this.drawTop(); this.drawMarket(); this.drawHand(); this.drawMap(); this.drawRow(); }

  drawTop() {
    const { s } = this; const b = s.phase === 'over' ? this.tally : null;
    this.drawRivals((p) => ({
      points: b ? b[p] : s.lines[p], on: s.turn === p && s.phase !== 'over', close: s.wagons[p] <= 5 && s.phase !== 'over', open: () => this.rivalPanel(p),
      label: `${this.nameOf(p)}: ${s.lines[p]} points, ${s.wagons[p]} wagons left, ${sum(s.hand[p])} cards, ${s.tickets[p].length} tickets`,
      chips: [h('i.kt-cards', { title: 'Cards' }, String(sum(s.hand[p]))), h('i.bi-tix', { title: 'Tickets' }, String(s.tickets[p].length)), h('i.bi-left', { title: 'Wagons left' }, String(s.wagons[p]))],
    }));
    this.me.replaceChildren(h('b', String(b ? b[YOU] : s.lines[YOU])), h('small', many(s.wagons[YOU], 'wagon')));
    this.me.classList.toggle('on', s.turn === YOU && s.phase !== 'over');
  }
  drawMarket() {
    const { s } = this; const take = this.mine && (s.phase === 'main' || s.phase === 'draw'); const second = s.phase === 'draw';
    this.market.classList.toggle('on', take);
    this.market.replaceChildren(...s.open.map((c, i) => h('button.bi-open', { class: second && c === LOCO ? 'no' : '', dataset: { i }, 'aria-label': `Take ${COLOR_NAME[c]}`, onclick: () => this.take(i) }, h('span', { html: card(c, 50) }))),
      h('button.bi-pile', { 'aria-label': 'Take a card from the pile', class: s.deck.length + s.used.length ? '' : 'no', onclick: () => this.take(-1) }, h('span', { html: card(-1, 50) })));
  }
  take(i) {
    if (!this.mine) { play('no'); return; }
    const { s } = this;
    if (s.phase === 'keep') { this.setLine('First pick your tickets.', 'no'); return; }
    if (i >= 0 && s.phase === 'draw' && s.open[i] === LOCO) { this.setLine('An open locomotive counts as two cards.', 'no'); return; }
    if (i < 0 && !(s.deck.length + s.used.length)) { this.setLine('The pile is empty.', 'no'); return; }
    knock(); this.act({ t: 'take', i });
  }
  drawHand() {
    const { s } = this; const hand = s.hand[YOU];
    this.handEl.replaceChildren(...[...hand.keys()].map((c) => h('button.kt-slot.bi-slot', { class: hand[c] ? '' : 'none', dataset: { c }, 'aria-label': `${hand[c]} ${COLOR_NAME[c]}`, onclick: () => this.tapColor(c) }, h('span', { html: card(c, 38) }), h('b', String(hand[c])))));
  }
  drawMap() {
    const { s } = this; const ok = done(s, YOU); const mine = s.tickets[YOU]; const keep = s.phase === 'keep' && s.turn === YOU ? [...this.pick] : [];
    this.map.mark('can', this.mine ? this.buildable() : []);
    this.map.spot('goal', [...mine.filter((i) => !ok.includes(i)), ...keep].flatMap((i) => [TICKET[i].a, TICKET[i].b]));
    this.map.spot('done', ok.flatMap((i) => [TICKET[i].a, TICKET[i].b]));
  }

  ticketChip(i) {
    const { s } = this; const t = TICKET[i]; const ok = done(s, YOU).includes(i); const n = ok ? 0 : this.need(i);
    return h('button.bi-chip', { class: `${ok ? 'ok' : n === Infinity ? 'lost' : ''} ${this.look === i ? 'on' : ''}`, dataset: { ticket: i }, onclick: () => this.tapTicket(i) },
      h('b', CITY[t.a], h('br'), CITY[t.b]), ok ? icon('check') : h('i', String(t.pts)));
  }
  drawRow() {
    const { s } = this; this.deck.classList.toggle('choosing', this.mine && s.phase === 'keep');
    if (s.phase === 'over') { this.rowEl.replaceChildren(); return; }
    if (this.mine && s.phase === 'keep') { this.drawOffer(); return; }
    this.rowEl.className = 'bi-row';
    if (this.running) { this.rowEl.replaceChildren(this.hurryButton()); return; }
    if (this.mine && s.phase === 'main' && this.sel >= 0 && canBuild(s, YOU, this.sel)) {
      const { len } = LINE[this.sel]; const pays = payments(s.hand[YOU], this.sel);
      this.rowEl.replaceChildren(h('button.kt-btn.icon', { 'aria-label': 'Back', onclick: () => { play('tap'); this.unselect(); this.setLine(this.advice()); this.drawRow(); } }, icon('close')),
        h('div.bi-pays', pays.map((x) => h('button.kt-btn.go.bi-pay', { 'aria-label': `Pay with ${len - x.k} ${COLOR_NAME[x.c]} and ${x.k} locomotives`, onclick: () => this.act({ t: 'build', l: this.sel, ...x }) },
          pays.length === 1 ? h('span', 'Build') : null, len - x.k ? h('span.n', h('span', { html: card(x.c, 38) }), h('i', String(len - x.k))) : null, x.k ? h('span.n', h('span', { html: card(LOCO, 38) }), h('i', String(x.k))) : null))));
      return;
    }
    this.rowEl.replaceChildren(h('button.kt-btn.icon', { 'aria-label': 'Give me a tip', disabled: !this.mine, onclick: () => this.tip() }, icon('lightbulb')),
      h('div.bi-chips', s.tickets[YOU].map((i) => this.ticketChip(i))),
      h('button.kt-btn.icon', { 'aria-label': 'Three new tickets', disabled: !this.mine || s.phase !== 'main' || !s.tix.length, onclick: () => this.askTickets() }, icon('plus')));
  }
  askTickets() {
    const { s } = this; const open = s.tickets[YOU].length - done(s, YOU).length; play('tap');
    const p = panel(this, h('div.bi-ask', h('p', open ? `You still have ${many(open, 'open ticket')}. ` : '', 'You see three new tickets and must keep at least one. It takes your turn, and what you do not finish costs its points.'), h('button.kt-btn.go', { onclick: () => { p.close(); this.game.extra += 1; discover('bi-greed'); this.act({ t: 'tickets' }); } }, 'Show me three')), { title: 'New tickets?' });
  }
  drawOffer() {
    const { s } = this; const free = this.pick.size;
    this.rowEl.className = 'bi-row bi-offer';
    this.rowEl.replaceChildren(h('div.bi-cards', s.offer.map((i) => { const t = TICKET[i]; return h('button.bi-ticket', { class: this.pick.has(i) ? 'on' : '', dataset: { ticket: i }, 'aria-pressed': this.pick.has(i) ? 'true' : 'false', onclick: () => {
      play(this.pick.has(i) ? 'tap' : 'pop'); knock(); if (this.pick.has(i)) this.pick.delete(i); else this.pick.add(i);
      this.gold = []; this.map.mark('gold', []); this.drawMap(); this.drawRow();
    } }, h('span', { html: mini({ dash: [t.a, t.b], dots: [[t.a, '#e2453c'], [t.b, '#1355b8']], line: LINE, w: 62 }) }), h('b', CITY[t.a]), h('b', CITY[t.b]), h('i', String(t.pts))); })),
    h('div.kt-act', h('button.kt-btn.icon', { 'aria-label': 'Give me a tip', onclick: () => this.tip() }, icon('lightbulb')),
      h('button.kt-btn.go.wide', { disabled: free < s.min, onclick: () => { const list = [...this.pick]; this.gold = []; this.map.mark('gold', []); this.act({ t: 'keep', list }); } }, free < s.min ? (s.min > 1 ? `Pick ${s.min - free} more` : 'Pick one') : `Keep ${many(free, 'ticket')}`)));
  }

  /* ---------------------------------------------------------------- the show */
  async on_keep(x) {
    if (x.p === YOU) { play('deal'); this.pick = new Set(); this.drawAll(); } else { play('rival', 2); this.drawTop(); }
    if (this.s.phase === 'keep' && this.s.turn === YOU && !this.running) this.setLine(this.advice());
  }
  async on_start() { this.drawAll(); }
  async on_take(x) {
    const { s, game } = this; const from = this.middle(x.i < 0 ? this.market.querySelector('.bi-pile') : this.market.children[x.i]);
    if (x.p === YOU) {
      const to = this.handEl.querySelector(`[data-c="${x.c}"]`);
      const old = x.i >= 0 ? this.market.children[x.i] : null; if (old) old.style.visibility = 'hidden';
      play('card');
      await this.fly(card(x.c, 50), from, this.middle(to), { ms: 420, size: 50, begin: 1, arc: 34 });
      if (this.dead) return;
      this.drawHand(); this.handEl.querySelector(`[data-c="${x.c}"]`).classList.add('bump'); play(x.c === LOCO ? 'star' : 'gain', s.hand[YOU][x.c]);
      if (x.c === LOCO && x.i < 0) { this.plus('A locomotive!', { x: from.x - 70, y: from.y }, 'good'); knock([14, 30, 26]); }
      this.drawMarket();
    } else {
      if (x.i >= 0) game.seen[x.p][x.c] += 1;
      const old = x.i >= 0 ? this.market.children[x.i] : null; if (old) old.style.visibility = 'hidden';
      await this.fly(card(x.i < 0 ? -1 : x.c, 50), from, this.middle(this.rivalFace(x.p)), { ms: 430, size: 46, begin: 1, arc: 26 });
      play('rival', x.c); this.drawMarket(); this.drawTop();
    }
  }
  async on_sweep() { this.market.classList.add('sweep'); play('shake'); this.shout('Three locomotives: fresh cards!', 'soft'); await this.pause(500); this.market.classList.remove('sweep'); this.drawMarket(); }
  async on_build(x) {
    const { s, game } = this; const { len } = LINE[x.l]; const you = x.p === YOU;
    if (you) { this.map.mark('can', []); this.drawHand(); } else { const seen = game.seen[x.p]; seen[x.c] = Math.max(0, seen[x.c] - (len - x.k)); seen[LOCO] = Math.max(0, seen[LOCO] - x.k); this.setLine(`${this.nameOf(x.p)} builds ${name2(x.l)}.`); }
    await this.map.lay(x.l, this.colors[x.p], { gap: (you ? 105 : 85) * this.k(), alive: () => !this.dead });
    if (this.dead) return;
    this.plus(`+${x.pts}`, this.map.middle(x.l), you ? 'good' : '');
    if (you) {
      knock(len > 3 ? [14, 30, 26] : 'firm'); play(len > 3 ? 'star' : 'coin');
      if (len >= 5) { this.shout(`Five wagons! +${x.pts}`, 'good'); this.sparkle(this.map.middle(x.l), 46); discover('bi-long'); for (let p = 1; p < s.n; p++) { this.flash(p, 'shock'); this.talk(p, 'wow'); } }
      if (this.gold.length) { this.gold = this.gold.filter((l) => l !== x.l); this.map.mark('gold', this.gold); }
      this.drawMarket(); this.drawTop(); this.drawMap();
      await this.pause(180);
      return;
    }
    if (len >= 4) { this.flash(x.p, 'glad'); this.talk(x.p, 'long'); }
    await this.blocked(x);
    this.drawMarket(); this.drawTop();
    await this.pause(260);
  }
  /** Did that hurt? Then say how much. */
  async blocked(x) {
    const now = this.openPlan(); let worst = 0; let who = -1;
    for (const [i, n] of Object.entries(this.before || {})) { const d = (now[i] ?? n) - n; if (d > worst) { worst = d; who = +i; } }
    this.drawRow();
    if (worst <= 0) return;
    const t = TICKET[who]; const trip = `${CITY[t.a]} to ${CITY[t.b]}`;
    this.gold = []; this.map.mark('gold', []); this.flash(x.p, 'glad');
    if (worst === Infinity) { this.shout('No way left!', 'bad'); play('lose'); knock('firm'); this.setLine(`${trip} can no longer be joined.`, 'no'); this.talk(x.p, 'block', { always: true }); await this.pause(1500); } else {
      if (worst > 1) { this.shout('Detour!', 'bad'); this.root.classList.add('quake'); setTimeout(() => this.root.classList.remove('quake'), 460); this.talk(x.p, 'block', { always: worst > 2 }); }
      play('ouch'); this.setLine(`That was on your way: ${trip} is ${many(worst, 'wagon')} longer now.`); await this.pause(worst > 1 ? 1400 : 900);
    }
  }
  /** A ticket is complete: the train runs. A rival only smiles. */
  async on_ticket(x) {
    const { s } = this;
    if (x.p !== YOU) { this.flash(x.p, 'glad'); this.talk(x.p, 'ticket'); return; }
    const t = TICKET[x.i]; const w = ways(t.a, (l) => (s.own[l] === YOU ? LINE[l].len : Infinity)); const list = pathTo(w.via, t.a, t.b) || [];
    this.map.spot('want', [t.a, t.b]); this.drawRow(); play('whistle'); this.setLine([h('b', `${CITY[t.a]} to ${CITY[t.b]}`), ': the train is running!']);
    await this.map.train(list, t.a, { color: this.colors[YOU], ms: 1900 * Math.min(1, this.k() + 0.2) });
    if (this.dead) return;
    const at = this.map.city(t.b); this.sparkle(at, 60); this.plus(`+${t.pts}`, at, 'good'); play('win'); knock([20, 40, 20, 40, 40]);
    this.rowEl.querySelector(`[data-ticket="${x.i}"]`)?.classList.add('stamp');
    this.map.spot('want', []); this.drawMap();
    if (done(s, YOU).length === s.tickets[YOU].length) this.shout('All tickets done!', 'good');
    await this.pause(620);
  }
  async on_look(x) { if (x.p === YOU) { play('flip'); return; } play('flip'); this.talk(x.p, 'look', { always: Math.random() < 0.6 }); await this.pause(400); }
  async on_last(x) { this.shout('One more turn for everyone!', 'soft'); play('whistle'); this.talk(x.p === YOU ? 1 : x.p, 'last', { always: true }); await this.pause(1100); }
  async on_pass() { await this.pause(200); }

  /* ----------------------------------------------------------------- panels */
  menu() {
    menu(this, [
      row('lightbulb', 'Give me a tip', () => this.tip()),
      row('layers', 'What is in the pile?', () => this.pilePanel()),
      row('cards', 'My tickets', () => this.ticketPanel()),
      row('target', 'The best way to play', () => { this.closeLayer(); openRailGuide('best'); }),
    ], { title: `${this.s.deck.length} cards in the pile`, rules: () => openRailGuide(), quit: 'Give up this game' });
  }
  ticketPanel() {
    const { s } = this; const ok = done(s, YOU); const long = longest(s, YOU);
    panel(this, h('div.bi-list', s.tickets[YOU].map((i) => { const t = TICKET[i]; const y = ok.includes(i); const n = y ? 0 : this.need(i); return h('button.bi-big', { class: y ? 'ok' : n === Infinity ? 'lost' : '', onclick: () => this.tapTicket(i) },
      h('span', { html: mini({ dash: [t.a, t.b], dots: [[t.a, '#e2453c'], [t.b, '#1355b8']], line: LINE, lines: [[s.own.map((p, l) => (p === YOU ? l : -1)).filter((l) => l >= 0), '#1355b8']], w: 58 }) }),
      h('span.t', h('b', `${CITY[t.a]} to ${CITY[t.b]}`), h('small', y ? 'Done!' : n === Infinity ? 'No way left' : `${many(n, 'wagon')} to go`)), h('strong', `${y ? '+' : ''}${t.pts}`)); }),
    h('p.kt-note', `Your longest line without a gap: ${many(long.len, 'wagon')}. The longest one at the end earns ${LONGEST} extra points.`)), { title: 'My tickets' });
  }
  /** What the next card from the pile may be: all cards minus those you know. */
  pilePanel() {
    const { s } = this; const left = Array.from({ length: 7 }, (_, c) => (c === LOCO ? LOCOS : EACH) - s.hand[YOU][c] - s.open.filter((x) => x === c).length - s.used.filter((x) => x === c).length); const all = sum(left); const top = Math.max(...left);
    panel(this, h('div.bi-odds', left.map((n, c) => h('div', h('span', { html: card(c, 42) }), h('span.track', h('i', { style: { width: `${(100 * n) / top}%`, background: PAINT[c] } })), h('b', all ? `${Math.round((100 * n) / all)}%` : '-'))),
      h('p.kt-note', `${all} cards are out of your sight: ${s.deck.length} in the pile, the rest in other hands. A locomotive is among two cards from the pile ${all > 1 ? Math.round(100 * (1 - ((all - left[LOCO]) * (all - 1 - left[LOCO])) / (all * (all - 1)))) : 0}% of the time.`)), { title: 'The next card from the pile' });
  }
  rivalPanel(p) {
    const { s, game } = this; const id = this.ids[p]; const seen = game.seen[p]; const known = Math.min(sum(seen), sum(s.hand[p]));
    panel(this, h('div.kt-who', h('div.kt-whotop', h('span', { html: this.faceOf(p, null, 92) }), h('div', h('p.tag', RAILS[id]), h('p.kt-note', `${many(s.wagons[p], 'wagon')} left, ${many(s.tickets[p].length, 'ticket')}.`))),
      h('h4', 'Cards you saw'), known ? h('div.bi-seen', seen.map((n, c) => (n ? h('span', h('span', { html: card(c, 44) }), h('b', String(n))) : null))) : h('p.kt-note', 'Nothing yet. Open cards that rivals take show up here.'),
      h('p.kt-note', `${sum(s.hand[p]) - known} more came from the pile. Nobody knows them.`)), { title: this.nameOf(p) });
  }

  /* ------------------------------------------------------------------ the end */
  async finale() {
    const { s } = this; const b = bill(s); this.tally = s.lines.slice(); this.map.mark('can', []); this.map.mark('gold', []); this.drawTop(); this.drawRow(); this.market.classList.remove('on');
    this.hurry = false; const skip = () => { this.hurry = true; }; this.sea.addEventListener('pointerup', skip);
    this.shout('Tickets on the table!', 'soft'); play('flip'); await this.pause(900);
    for (const p of [...Array(s.n).keys()].slice(1).concat(YOU)) {
      const ok = done(s, p);
      for (const i of s.tickets[p]) {
        if (this.dead) return;
        const t = TICKET[i]; const good = ok.includes(i); const w = ways(t.a, (l) => (s.own[l] === p ? LINE[l].len : Infinity)); const list = good ? pathTo(w.via, t.a, t.b) : [];
        this.map.spot('want', [t.a, t.b]); this.map.mark('sel', list);
        this.setLine([h('b', `${this.nameOf(p)}: ${CITY[t.a]} to ${CITY[t.b]}`), good ? `, plus ${t.pts}` : `, minus ${t.pts}`]);
        this.tally[p] += good ? t.pts : -t.pts; this.drawTop(); play(good ? 'coin' : 'ouch'); this.plus(`${good ? '+' : '-'}${t.pts}`, this.map.city(t.b), good ? 'good' : 'bad'); if (p) this.flash(p, good ? 'glad' : 'sad');
        await this.pause(1050);
      }
    }
    const top = b.map((_, p) => p).filter((p) => b[p].bonus);
    for (const p of top) { if (this.dead) return; const l = longest(s, p); this.map.spot('want', []); this.map.mark('sel', l.list); this.tally[p] += LONGEST; this.drawTop(); play('star'); this.setLine([h('b', this.nameOf(p)), ` ${p === YOU ? 'have' : 'has'} the longest line: ${l.len} wagons, plus ${LONGEST}`]); await this.pause(1500); }
    this.sea.removeEventListener('pointerup', skip); this.map.mark('sel', []); this.map.spot('want', []); this.hurry = false;
    if (this.dead) return;
    const won = s.winner === YOU;
    if (record(this, { points: b.map((x) => x.total) })) discover('again');
    if (!await applause(this, { won, winner: s.winner })) return;
    const order = b.map((_, p) => p).sort((x, y) => b[y].total - b[x].total); const ok = done(s, YOU); const mine = s.tickets[YOU];
    const cities = mine.flatMap((i) => [TICKET[i].a, TICKET[i].b]); const best = net(mine.map((i) => [TICKET[i].a, TICKET[i].b]), (l) => LINE[l].len);
    const used = ok.length === mine.length ? net(mine.map((i) => [TICKET[i].a, TICKET[i].b]), (l) => (s.own[l] === YOU ? LINE[l].len : Infinity)) : null;
    if (used && used.cost === best.cost) discover('bi-net');
    const own = s.own.map((p, l) => (p === YOU ? l : -1)).filter((l) => l >= 0); const dots = cities.map((c) => [c, '#fff']);
    endBox(this, {
      won, winner: s.winner, title: won ? pickOne(['King of the rails!', 'You win!', 'All trains lead to you!']) : s.winner < 0 ? 'A draw!' : pickOne([`${this.nameOf(s.winner)} arrives first`, `${this.nameOf(s.winner)} wins`]),
      ranks: order.map((p) => ({ p, points: b[p].total })),
      middle: [
        h('table.bi-bill', h('tr', h('th', ''), order.map((p) => h('th', { html: this.faceOf(p, null, 24) }))), [['Lines', 'lines'], ['Tickets', 'plus'], ['Unfinished', 'minus'], ['Longest', 'bonus']].map(([label, k]) => h('tr', h('td', label), order.map((p) => h('td', { class: k === 'minus' && b[p][k] ? 'bad' : '' }, b[p][k] ? `${k === 'minus' ? '-' : ''}${b[p][k]}` : '0'))))),
        h('div.bi-nets', h('figure', { html: mini({ lines: [[own, '#1355b8', 26]], dots, line: LINE, w: 104 }) }, h('figcaption', h('b', 'Your lines'), used ? `${used.cost} wagons for your tickets` : `${ok.length} of ${mine.length} tickets joined`)),
          h('figure', { html: mini({ lines: [[best.lines, '#d99a00', 26]], dots, line: LINE, w: 104 }) }, h('figcaption', h('b', 'The shortest net'), `${best.cost} wagons for all of them`))),
      ],
      again: ['New tickets', 'Same cards'],
    });
  }
}

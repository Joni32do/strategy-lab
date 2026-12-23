/* The table of Stapel: a night market, your hand, the cards you played.
 * One tap plays a helper, a second tap on a card in the market buys it.
 * Coins count themselves. rules: engine.js, computer players: brain.js. */

import { clear, h, randomSeed, uid } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { discover } from '../secrets/found.js';
import { quick, shuffle } from '../table/rng.js';
import { Stage, YOU } from '../table/stage.js';
import { menu, panel, row } from '../table/panel.js';
import { applause, endBox, lineChart, pickOne, pointsChart, record } from '../table/finale.js';
import { CARDS, FIRST_SET, PEOPLE } from './cards.js';
import { apply, buyable, canMake, moneyIn, newGame, points, purse } from './engine.js';
import { answer, bookPlan, bookWins, glow, nextCard, planOf, shop, step, strength, wishes } from './brain.js';
import { back, card, gives, lanterns, pic, sign, tone } from './art.js';
import { SHOPPERS, sayShop } from './rivals.js';
import { openShopGuide } from './tour.js';

const SMALL = ['silver', 'gold', 'hut', 'house', 'castle'];
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const an = (c) => `${/^[AEIOU]/.test(CARDS[c].name) ? 'an' : 'a'} ${CARDS[c].name}`;
/* People have names, things have articles. */
export const called = (c) => (['pip', 'hilde', 'rocco', 'lumi', 'brack', 'vera'].includes(c) ? CARDS[c].name : an(c));
const RANK = { act: 0, money: 1, land: 2, nettle: 3 };
const order = (c) => 100 * RANK[CARDS[c].kind] - CARDS[c].cost;
export const sorted = (list) => list.slice().sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));

export function freshGame({ rivals = ['hilde'], seed = null, daily = null, market = 'first', castles = 5 } = {}) {
  const sd = (seed ?? randomSeed()) >>> 0; const n = rivals.length + 1;
  const set = market === 'first' ? FIRST_SET : shuffle({ rng: sd }, PEOPLE.slice()).slice(0, 8);
  return { v: 1, id: uid(), at: Date.now(), daily, opts: { rivals, seed: sd, daily, market, castles }, s: newGame({ players: n, seed: sd, first: 0, set, castles }), story: [], tips: 0, looks: 0, best: 0, chain: 0, thrown: 0 };
}

/** Cards side by side that make room for each other. */
class Row {
  constructor(cls, { tap = null, sort = false, most = 84 } = {}) { this.el = h(`div.${cls}`); this.tap = tap; this.sort = sort; this.most = most; this.list = []; }
  get w() { return Math.min(this.most, this.el.clientHeight / 1.4, (this.el.clientWidth - 16) / 5) || 60; }
  add(c, { hide = false } = {}) {
    const it = { c, x: 0 };
    it.el = h('button.st-held', { class: hide ? 'hide' : '', dataset: { c }, 'aria-label': CARDS[c].name, html: card(c, 90), onclick: () => this.tap?.(it) });
    let i = this.list.length; if (this.sort) while (i > 0 && order(this.list[i - 1].c) > order(c)) i -= 1;
    this.list.splice(i, 0, it); this.el.append(it.el); this.layout(true); return it;
  }
  drop(it) { this.list = this.list.filter((x) => x !== it); it.el.remove(); this.layout(); }
  empty() { this.list = []; this.el.replaceChildren(); }
  /** The middle of a card on the screen, where it will be when it stops. */
  at(it) { const b = this.el.getBoundingClientRect(); return { x: b.left + it.x + this.w / 2, y: b.top + b.height / 2 }; }
  layout(jump = false) {
    const W = this.el.clientWidth; const { w } = this; const xs = []; let x = 0;
    this.list.forEach((it, i) => { if (i) x += it.c === this.list[i - 1].c && this.list.length > 5 ? w * 0.34 : w + 4; xs.push(x); });
    const k = x + w > W && x ? (W - w) / x : 1; const left = Math.max(0, (W - x * k - w) / 2);
    this.list.forEach((it, i) => { const fresh = jump && !it.set; it.set = true; it.x = left + xs[i] * k; Object.assign(it.el.style, { width: `${w}px`, zIndex: i, transition: fresh ? 'none' : '' }); it.el.style.setProperty('--x', `${it.x}px`); if (fresh) { void it.el.offsetWidth; it.el.style.transition = ''; } });
  }
}

export class ShopTable extends Stage {
  constructor(root, game, hooks) {
    super('stapel', root, game, hooks);
    const { set, seed } = { set: this.s.set, seed: game.opts.seed };
    this.plans = this.ids.map((id) => planOf(id === 'you' ? 'vera' : id, set, seed)); this.list = bookPlan(set);
    this.sel = null; this.gold = null; this.odds = null; this.marked = new Set(); this.queue = null; this.sure = false; this.chain = 0;
    this._build();
  }

  sayLine(id, what) { return sayShop(id, what); }
  clock() { return Math.max(...this.s.turns); }
  who() { return this.s.ask ? this.s.ask.p : this.s.turn; }
  get mine() { return this.who() === YOU && !this.busy && !this.running && this.s.phase !== 'over'; }

  /* -------------------------------------------------------------- building */
  _build() {
    const { root, s } = this;
    clear(root).classList.add('stapel');
    const tile = (c) => { const el = h('button.st-pile', { class: SMALL.includes(c) ? 'small' : '', dataset: { c }, style: { '--tone': tone(c) }, onclick: () => this.tapPile(c) },
      h('span.pic', { html: pic(c, 60) }), h('b', CARDS[c].name),
      SMALL.includes(c) ? null : h('span.signs', gives(c).map(([n, k]) => h('span', n === '' ? null : String(n), h('i', { html: sign(k, 14) })))),
      h('i.cost', String(CARDS[c].cost)), h('em', ''), h('span.odds', h('i'), h('strong'))); return el; };
    this.tiles = Object.fromEntries([...s.set.slice().sort((a, b) => CARDS[a].cost - CARDS[b].cost || (a < b ? -1 : 1)), ...SMALL].map((c) => [c, tile(c)]));
    this.market = h('div.st-market', h('div.st-people', s.set.slice().sort((a, b) => CARDS[a].cost - CARDS[b].cost || (a < b ? -1 : 1)).map((c) => this.tiles[c])), h('div.st-small', SMALL.map((c) => this.tiles[c])));
    this.strip = new Row('st-table', { most: 62 });
    this.purseEl = h('div.st-purse');
    this.pileEl = h('button.st-heap', { 'aria-label': 'Your pile', onclick: () => { play('tap'); this.deckPanel(YOU); } });
    this.usedEl = h('button.st-heap', { 'aria-label': 'Your discards', onclick: () => { play('tap'); this.deckPanel(YOU); } });
    this.sea = h('div.kt-sea.st-stall', h('div.st-sky', { html: lanterns(400, 9) }), this.market, h('div.st-strip', this.pileEl, this.strip.el, this.usedEl, this.purseEl), this.banner);
    this.me = h('button.st-me', { onclick: () => { play('tap'); this.deckPanel(YOU); } });
    this.hud = h('div.st-hud');
    this.hand = new Row('st-hand', { tap: (it) => this.tapHand(it), sort: true });
    this.rowEl = h('div.kt-act');
    this.deck = h('footer.kt-deck', h('div.st-info', this.me, this.hud), this.line, this.hand.el, this.rowEl);
    root.append(this.topBar(() => this.menu()), this.sea, this.deck, this.layer, this.air);
    this.sea.addEventListener('pointerup', () => { if (this.running) this.hurry = true; });
    for (const c of s.hand[YOU]) this.hand.add(c);
    for (const c of s.table) this.strip.add(c);
    this.sizer = new ResizeObserver(() => { this.hand.layout(true); this.strip.layout(true); }); this.sizer.observe(this.hand.el); this.sizer.observe(this.strip.el);
    this.drawAll();
  }
  stop() { this.sizer.disconnect(); this.closeBall(); super.stop(); }

  /* -------------------------------------------------------------- the loop */
  async run() {
    if (this.running) return;
    this.running = true; this.drawAll();
    while (!this.dead && this.s.phase !== 'over' && this.who() !== YOU) await this.rivalStep();
    this.running = false;
    if (this.dead) return;
    if (this.s.phase === 'over') { this.save(); await this.finale(); return; }
    this.hurry = false; await this.dealing;
    if (!this.dead) this.yourMove();
  }

  async rivalStep() {
    const { s } = this; const p = this.who(); const fresh = !s.ask && !s.table.length;
    if (fresh) { this.setLine(`${this.nameOf(p)} is shopping.`); this.drawTop(); this.drawRow(); await this.pause(260); }
    if (this.dead) return;
    const a = step(s, this.plans[p]);
    if (a.t === 'end' && !this.bought && moneyIn(s.hand[p]) + s.coins < 3) this.talk(p, 'broke', { mood: 'sad' });
    await this.play(a);
    if (a.t === 'end') this.bought = false; else if (a.t === 'buy') this.bought = true;
  }

  async play(a) {
    const { s, game } = this; const ev = []; const p = this.who();
    apply(s, a, ev);
    if (a.t === 'end' && p === YOU) game.story.push(this.rowOf());
    this.save();
    await this.show(ev, a);
    if (!this.dead) { this.drawTop(); this.drawHud(); }
  }
  /** One row of the story: points and strength of every deck. */
  rowOf() { const { s } = this; return { pts: s.turns.map((_, p) => points(s, p)), coins: s.turns.map((_, p) => strength(s, p, 60).coins) }; }

  async act(a) {
    if (!this.mine) return;
    this.busy = true; this.closeLayer(); this.closeBall(); this.sel = null; this.gold = null; this.marked.clear();
    if (a.t === 'buy') this.game.best = Math.max(this.game.best, purse(this.s));
    if (this.s.ask?.what === 'twice') this.setLine(a.list.length ? `${CARDS[a.list[0]].name} works twice!` : 'Nobody works twice.');
    this.paint(); await this.play(a);
    const { s } = this;
    // Nothing left to buy with: the turn ends by itself.
    if (!this.dead && a.t === 'buy' && !s.buys && s.phase !== 'over') { await this.pause(130); if (!this.dead) await this.play({ t: 'end' }); }
    this.busy = false;
    if (!this.dead) await this.run();
  }

  yourMove() {
    const { s } = this;
    if (!s.ask && !s.table.length && !s.paid) { play('turn'); knock(); this.chain = 0; this.sure = false; if (!s.turns[YOU]) setTimeout(() => this.talk(1, 'hello', { always: true }), 700); } else if (s.ask) { play('pop'); knock(); }
    this.setLine(this.advice()); this.drawAll();
    // A tap that came too early counts now.
    const next = this.queue; this.queue = null;
    if (next && this.playable(next)) this.act({ t: 'play', c: next });
  }
  playable(c) { const { s } = this; return !s.ask && s.turn === YOU && s.acts > 0 && !s.paid && CARDS[c].kind === 'act' && s.hand[YOU].includes(c); }
  helpers() { return this.s.hand[YOU].filter((c) => this.playable(c)); }

  advice() {
    const { s } = this; const { ask } = s; const coins = purse(s, YOU);
    if (ask) return { sweep: `Throw cards out of your deck for good, up to ${ask.max}.`, make: `Take a card that costs up to ${ask.upto}.`, swap: 'Throw out one card and take one that costs up to 2 more.', twice: 'Which helper works twice?', tax: `Taxes! Put ${many(ask.min, 'card')} away.` }[ask.what];
    if (this.helpers().length) return s.table.length ? 'Go on: play another helper!' : s.turns[YOU] < 5 ? 'Tap a helper to play it, then go shopping.' : `${many(coins, 'coin')} so far. Play your helpers first.`;
    if (!s.turns[YOU] && !s.paid) return `You have ${many(coins, 'coin')}. Tap a card in the market to buy it.`;
    if (coins >= CARDS.castle.cost && s.pile.castle) return `${coins} coins: enough for a castle!`;
    return coins < 2 ? `Only ${many(coins, 'coin')}. Nothing to buy today.` : `You have ${many(coins, 'coin')}. What do you buy?`;
  }

  /* ------------------------------------------------------------- your taps */
  tapPile(c) {
    const { s } = this; const x = CARDS[c]; play('tap'); knock();
    const again = this.sel === c;
    if (this.mine && s.ask?.from === 'pile') {
      if (!canMake(s, c, s.ask.upto)) { this.setLine(`${x.name} costs ${x.cost}. You may take a card up to ${s.ask.upto}.`, 'no'); return; }
      if (again) { this.act({ t: 'pick', list: [c] }); return; }
    } else if (this.mine && !s.ask && s.buys && buyable(s).includes(c) && again) { this.buy(c); return; }
    this.sel = again ? null : c; this.sure = false;
    if (again) this.setLine(this.advice()); else this.setLine([h('b', x.name), `: ${this.tell(c)}`]);
    this.paint(); this.drawRow();
  }
  tell(c) {
    const { s } = this; const x = CARDS[c]; const short = this.mine && !s.ask ? x.cost - purse(s) : 0;
    const what = x.text || (x.kind === 'money' ? `${many(x.coins, 'coin')} in every hand it comes to.` : `${many(x.points, 'point')} at the end. Until then it only takes up room.`);
    return !s.pile[c] ? 'sold out.' : short > 0 ? `${what} ${many(short, 'coin')} short.` : what;
  }
  buy(c) {
    const { s } = this; const left = this.helpers();
    if (left.length && !this.sure) { this.sure = true; this.setLine(`First play ${called(left[0])}? After buying, helpers must wait.`, 'no'); return; }
    this.act({ t: 'buy', c });
  }
  tapHand(it) {
    const { s } = this; const { c } = it; const x = CARDS[c];
    if (!this.mine) { if (x.kind === 'act' && (this.busy || this.running)) { this.queue = c; play('tap'); } return; }
    if (s.ask) {
      if (s.ask.from !== 'hand') { this.setLine(this.advice(), 'no'); return; }
      if (s.ask.only && x.kind !== s.ask.only) { this.setLine('Only a helper can work twice.', 'no'); return; }
      play(this.marked.has(it) ? 'tap' : 'pop'); knock();
      if (this.marked.has(it)) this.marked.delete(it); else { if (this.marked.size >= s.ask.max) { if (s.ask.max > 1) { this.setLine(`${s.ask.max} cards at most.`, 'no'); return; } this.marked.clear(); } this.marked.add(it); }
      this.paint(); this.drawRow(); return;
    }
    if (this.playable(c)) { knock(); this.tapped = it; this.act({ t: 'play', c }); return; }
    knock();
    if (x.kind === 'act') this.setLine(s.paid ? 'You are shopping already. Helpers come before money.' : 'One helper per turn, unless a card lets you play more.', 'no');
    else { play('tap'); this.setLine(x.kind === 'money' ? `Coins count by themselves. You have ${purse(s, YOU)}.` : x.points > 0 ? `${many(x.points, 'point')} at the end. Until then it only takes up room.` : 'A nettle: useless, and it costs you a point. A broom would help.'); }
  }
  end() {
    const { s } = this; const left = this.helpers(); const coins = purse(s);
    if (!this.sure && (left.length || (s.buys && coins >= 3))) { this.sure = true; this.setLine(left.length ? `You can still play ${called(left[0])}. End the turn anyway?` : `You still have ${coins} coins. End the turn anyway?`, 'no'); this.drawRow(); return; }
    this.act({ t: 'end' });
  }

  /** The tip: what the best list says, and why. */
  tip() {
    if (!this.mine) return;
    const { s, game } = this; play('pop'); knock(); game.tips += 1; this.closeLayer(); this.closeBall(); this.sel = null; this.marked.clear();
    if (s.ask) {
      const list = answer(s, this.list);
      if (s.ask.from === 'pile') { [this.sel] = list; this.setLine([h('b', CARDS[this.sel].name), ' is the best of them for your deck.']); } else {
        const free = this.hand.list.slice(); for (const c of list) { const i = free.findIndex((x) => x.c === c); if (i >= 0) this.marked.add(free.splice(i, 1)[0]); }
        this.setLine({ sweep: list.length ? 'Out with these! A thin deck is a strong deck.' : 'You need all of these. Throw nothing out.', tax: 'These you miss least.', twice: 'This one is worth playing twice.', swap: 'This one turns into something better.' }[s.ask.what]);
      }
      this.paint(); this.drawRow(); return;
    }
    const c = nextCard(s, YOU);
    if (c) { this.gold = c; this.setLine([h('b', `Play ${called(c)}`), CARDS[c].acts ? '. The turn goes on after it.' : '. It brings the most.']); this.paint(); return; }
    const b = s.buys ? shop(s, YOU, this.list) : null;
    this.gold = b; this.sel = b; this.setLine(b ? [h('b', `${CARDS[b].name}. `), this.reason(b)] : 'Nothing here helps your deck. Better buy nothing.');
    this.paint(); this.drawRow();
  }
  reason(c) {
    const { s } = this; const x = CARDS[c]; const left = s.pile.castle; const mine = s.has[YOU][c] || 0; const line = this.list.list.find(([y]) => y === c);
    if (c === 'castle') return 'With 8 coins, always.';
    if (x.kind === 'land') return `Only ${many(left, 'castle')} left. Now points count more than coins.`;
    if (c === 'gold') return 'Three coins in one card make every hand richer.';
    if (c === 'silver') return 'Two coins beat a weak helper almost every time.';
    return `It is on the best list for this market${line?.[1] < 99 ? `: up to ${line[1]}, you have ${mine}` : ''}.`;
  }

  /* ------------------------------------------------------ the crystal ball */
  closeBall() { this.ball?.terminate(); this.ball = null; if (this.odds) { this.odds = null; this.market.classList.remove('ball'); this.paint(); } }
  look() {
    const { s, game } = this; const coins = purse(s);
    if (!this.mine || s.ask || !s.buys) return;
    if (this.odds) { play('tap'); this.closeBall(); this.setLine(this.advice()); return; }
    if (this.helpers().length) { this.setLine('Play your helpers first. Then the ball knows your coins.', 'no'); return; }
    if (coins < 2) { this.setLine('Nothing to compare: too few coins.', 'no'); return; }
    play('secret'); knock(); game.looks += 1; discover('st-ball'); this.sel = null; this.gold = null; this.odds = {}; this.market.classList.add('ball');
    this.ball = new Worker(new URL('./ball.js', import.meta.url), { type: 'module' });
    this.ball.onmessage = ({ data }) => { if (this.dead || !this.odds) return; this.odds = data; this.paint(); this.tellBall(data); if (Math.random() < 0.25) play('rival', Math.floor(Math.random() * 8)); };
    this.ball.onerror = () => { this.closeBall(); this.setLine('The ball stays dark on this phone.'); };
    this.ball.postMessage({ s: { ...s, last: null }, p: YOU, list: wishes(s, YOU), salt: s.turns[YOU] + 1 });
    this.setLine('The ball plays this game to the end, again and again ...'); this.paint(); this.drawRow();
  }
  tellBall({ rows, n, end }) {
    const games = rows.reduce((a, x) => a + x.n, 0);
    if (!end) { this.setLine(`${games.toLocaleString('en-US')} futures so far. Watch the numbers settle.`); return; }
    this.ball?.terminate(); this.ball = null;
    const top = rows.filter((x) => !x.out).sort((a, b) => glow(b) - glow(a)); const [a, b] = top; const name = (x) => (x.c ? CARDS[x.c].name : 'Buying nothing'); const pct = (x) => Math.round((100 * x.win) / x.n);
    const near = b && a.win / a.n - b.win / b.n < 1 / Math.sqrt(n);
    this.gold = a.c; play('star'); this.paint();
    this.setLine(near ? [h('b', `${name(a)} or ${name(b)}`), `: too close to call after ${games.toLocaleString('en-US')} futures.`] : [h('b', name(a)), ` wins ${pct(a)} of 100 futures.`]);
  }

  /* -------------------------------------------------------------- drawing */
  drawAll() { this.drawTop(); this.drawHud(); this.drawHeaps(); this.paint(); this.drawRow(); }
  drawTop() {
    const { s } = this; const t = this.tally;
    this.drawRivals((p) => { const pts = t ? t[p] : points(s, p); return {
      points: pts, on: s.turn === p && s.phase !== 'over', asks: s.ask?.p === p, open: () => this.deckPanel(p),
      label: `${this.nameOf(p)}: ${pts} points, ${this.size(p)} cards`, chips: [h('i.kt-cards', { title: 'Cards in the deck' }, String(this.size(p)))],
    }; });
    const pts = t ? t[YOU] : points(s, YOU);
    this.me.replaceChildren(h('b', String(pts)), h('small', pts === 1 ? 'point' : 'points')); this.me.classList.toggle('on', this.who() === YOU && s.phase !== 'over'); this.me.setAttribute('aria-label', `You: ${pts} points`);
  }
  size(p) { return Object.values(this.s.has[p]).reduce((a, b) => a + b, 0); }
  /* Coins rise with every card that arrives, not before. */
  drawHud() {
    const { s } = this; const turn = s.turn === YOU && s.phase !== 'over'; const coins = (turn ? s.coins : 0) + (turn && s.paid ? 0 : moneyIn(this.hand.list.filter((x) => !x.el.classList.contains('hide')).map((x) => x.c)));
    const stat = (k, n, label) => h('span.st-stat', { class: `${k} ${n ? '' : 'none'}`, title: label, 'aria-label': `${n} ${label}` }, h('i', { html: sign(k, k === 'coin' ? 24 : 19) }), h('b', String(n)));
    if (coins !== this.coins) this.bumped = true; this.coins = coins;
    if (s.phase === 'over') { this.hud.replaceChildren(); return; }
    this.hud.replaceChildren(...(turn ? [stat('play', s.paid ? 0 : s.acts, 'helpers you may play'), stat('bag', s.buys, 'cards you may buy')] : [h('small', 'next hand')]), stat('coin', coins, 'coins'));
    if (this.bumped && turn) this.hud.lastChild.classList.add('bump'); this.bumped = false;
  }
  drawHeaps() {
    const { s } = this; const d = s.deck[YOU].length; const u = s.used[YOU];
    this.pileEl.replaceChildren(d ? h('span', { html: back(44) }) : h('span.gap'), h('em', String(d)));
    this.usedEl.replaceChildren(u.length ? h('span', { html: card(u[u.length - 1], 44) }) : h('span.gap'), h('em', String(u.length)));
  }
  /** Marks on the market and in the hand. */
  paint() {
    const { s } = this; const yours = this.mine; const { ask } = s; const can = yours ? (ask ? (ask.from === 'pile' ? Object.keys(s.pile).filter((c) => canMake(s, c, ask.upto)) : []) : s.buys ? buyable(s) : []) : [];
    const rows = this.odds?.rows || []; const top = Math.max(0.01, ...rows.map((x) => x.win / x.n));
    for (const [c, el] of Object.entries(this.tiles)) {
      const left = s.pile[c]; const x = rows.find((y) => y.c === c);
      el.classList.toggle('empty', !left); el.classList.toggle('can', can.includes(c)); el.classList.toggle('sel', this.sel === c); el.classList.toggle('gold', this.gold === c); el.classList.toggle('few', c === 'castle' && left <= 2 && left > 0); el.classList.toggle('told', Boolean(x)); el.classList.toggle('out', Boolean(x?.out));
      el.querySelector('em').textContent = String(left); el.setAttribute('aria-label', `${CARDS[c].name}, costs ${CARDS[c].cost}, ${left} left`);
      if (x) { el.querySelector('.odds i').style.width = `${(100 * x.win) / x.n / top}%`; el.querySelector('.odds strong').textContent = `${Math.round((100 * x.win) / x.n)}%`; }
    }
    const act = yours && !ask;
    for (const it of this.hand.list) { const k = CARDS[it.c].kind; const p = act && this.playable(it.c); it.el.classList.toggle('can', p || (yours && ask?.from === 'hand' && (!ask.only || ask.only === k))); it.el.classList.toggle('dim', act && !p && (k === 'land' || k === 'nettle' || (k === 'act'))); it.el.classList.toggle('sel', this.marked.has(it)); it.el.classList.toggle('gold', act && this.gold === it.c); }
  }
  drawRow() {
    const { s } = this;
    if (s.phase === 'over') { this.rowEl.replaceChildren(); return; }
    if (this.running) { this.rowEl.replaceChildren(this.hurryButton()); return; }
    if (!this.mine) return;
    const tip = h('button.kt-btn.icon', { 'aria-label': 'Give me a tip', onclick: () => this.tip() }, icon('lightbulb')); const { ask, buys } = s; const go = (label, on, fn) => h('button.kt-btn.go.wide', { disabled: !on, onclick: fn }, label);
    if (ask) {
      const n = this.marked.size; const list = [...this.marked].map((x) => x.c); const pick = () => this.act({ t: 'pick', list }); const one = list[0] && CARDS[list[0]].name;
      this.rowEl.replaceChildren(tip, ask.from === 'pile' ? go(this.sel ? `Take ${called(this.sel)}` : 'Pick a card', this.sel && canMake(s, this.sel, ask.upto), () => this.act({ t: 'pick', list: [this.sel] }))
        : ask.what === 'sweep' ? go(n ? `Throw out ${many(n, 'card')}` : 'Throw out nothing', true, pick) : ask.what === 'tax' ? go(n < ask.min ? `${many(ask.min - n, 'card')} more` : 'Put them away', n >= ask.min, pick)
          : ask.what === 'swap' ? go(one ? `Throw out ${one}` : 'Pick a card', n === 1, pick) : go(one ? `${one} works twice` : 'Nobody', true, pick));
      return;
    }
    const ok = this.sel && buys && buyable(s).includes(this.sel); const rich = buys && purse(s) >= 2;
    this.rowEl.replaceChildren(tip, h('button.kt-btn.icon.st-ball', { class: this.odds ? 'on' : '', 'aria-label': 'Look into the crystal ball', disabled: !rich, onclick: () => this.look() }, icon('eye')),
      ok ? h('button.kt-btn.go.wide', { onclick: () => { play('tap'); this.buy(this.sel); } }, h('span', `Buy ${called(this.sel)}`), h('span.st-price', String(CARDS[this.sel].cost)))
        : h('button.kt-btn.wide', { class: rich || this.helpers().length ? '' : 'go', onclick: () => { play('tap'); this.end(); } }, this.sure ? 'Yes, end the turn' : 'End turn'));
  }

  /* ---------------------------------------------------------------- the show */
  /** A card flies from somewhere onto a row and stays there. */
  async land(c, from, line, { ms = 300, size = 104 } = {}) {
    const it = line.add(c, { hide: true });
    await this.fly(card(c, 90), from, line.at(it), { ms, size, begin: 0.6, end: (line.w * 1.4) / size, arc: 26 });
    it.el.classList.remove('hide'); return it;
  }
  async on_play(x) {
    const { s, game } = this; const { c, p } = x; const y = CARDS[c];
    if (p !== YOU) {
      this.setLine(`${this.nameOf(p)} plays ${called(c)}.`); play('rival', this.strip.list.length + 2);
      await this.land(c, this.middle(this.rivalFace(p)), this.strip, { ms: 330 }); this.drawPurse(p);
      if (y.then === 'tax' || y.then === 'nettles') { this.talk(p, 'attack', { mood: 'smug', always: Math.random() < 0.5 }); await this.pause(260); }
      await this.pause(120); return;
    }
    const it = this.tapped && this.hand.list.includes(this.tapped) ? this.tapped : this.hand.list.find((z) => z.c === c); this.tapped = null;
    const from = this.hand.at(it); this.hand.drop(it); this.chain += 1; game.chain = Math.max(game.chain, this.chain); play('card');
    await this.land(c, from, this.strip, { ms: 250 });
    if (this.dead) return;
    play('gain', this.chain + 1); this.drawHud(); const at = this.strip.at(this.strip.list[this.strip.list.length - 1]);
    if (y.coins) { this.plus(`+${y.coins}`, { x: at.x, y: at.y - 30 }, 'good'); play('coin'); }
    const who = this.ids.indexOf(c); if (who > 0) { this.talk(who, 'me', { always: Math.random() < 0.6, mood: 'happy' }); this.flash(who, 'happy'); }
    if (this.chain >= 3) { this.shout(this.chain === 3 ? 'Three in a row!' : `Chain of ${this.chain}!`, this.chain > 3 ? 'good' : 'soft'); if (this.chain > 3) { this.sparkle(at, 14 * this.chain); knock([14, 30, 26]); this.talk(1 + Math.floor(Math.random() * (s.n - 1)), 'chain'); } }
    if (this.chain >= 5) discover('st-chain');
  }
  async on_again(x) { if (x.p === YOU) { this.shout('Once more!', 'soft'); play('flip'); } else this.setLine(`${CARDS[x.c].name} works a second time.`); this.strip.list[this.strip.list.length - 1]?.el.classList.add('again'); await this.pause(420); }
  /* Your next hand is dealt while the others already shop. */
  async on_shuffle(x, a) { if (x.p !== YOU) return; if (a.t === 'end') this.mixFirst = true; else await this.mix(); }
  async on_draw(x, a) {
    if (x.p !== YOU) return;
    const mix = this.mixFirst; this.mixFirst = false;
    const job = (async () => { if (mix) await this.mix(); if (!this.dead) await this.deal(x.cards); })();
    if (a.t === 'end') this.dealing = job; else await job;
  }
  async mix() {
    play('shake'); this.pileEl.classList.add('mix'); this.usedEl.replaceChildren(h('span.gap'), h('em', '0'));
    if (this.s.turns[YOU] < 6 && !this.running) this.setLine('Your discards are shuffled. What you bought can come now!');
    await this.pause(330); this.pileEl.classList.remove('mix');
  }
  async deal(cards) {
    const from = this.middle(this.pileEl); this.drawHeaps();
    await Promise.all(cards.map(async (c, i) => {
      await this.pause(i * 85); if (this.dead) return;
      play('card'); await this.land(c, from, this.hand, { ms: 300 });
      if (this.dead) return;
      if (CARDS[c].kind === 'money') play('gain', Math.min(12, this.coins + 1)); this.drawHud();
    }));
    this.paint();
  }
  async on_pay(x) {
    if (x.p !== YOU) { for (const c of sorted(x.cards)) { this.strip.add(c); play('rival', this.strip.list.length + 3); this.drawPurse(x.p); await this.pause(50); } await this.pause(120); return; }
    const list = this.hand.list.filter((it) => CARDS[it.c].kind === 'money');
    await Promise.all(list.map(async (it, i) => { await this.pause(i * 45); if (this.dead) return; const from = this.hand.at(it); this.hand.drop(it); play('gain', i + 3); await this.land(it.c, from, this.strip, { ms: 230 }); }));
  }
  drawPurse(p) { const { s } = this; const on = p !== YOU && this.strip.list.length; const n = s.coins + (s.paid ? 0 : this.strip.list.reduce((k, it) => k + (CARDS[it.c].kind === 'money' ? CARDS[it.c].coins : 0), 0)); this.purseEl.classList.toggle('on', Boolean(on && n)); this.purseEl.replaceChildren(h('b', String(n)), h('i', { html: sign('coin', 18) })); }
  async on_gain(x) {
    const { s } = this; const { p, c } = x; const tile = this.tiles[c]; const from = this.middle(tile || this.strip.el); const you = p === YOU; const big = c === 'castle';
    if (tile) { tile.querySelector('em').textContent = String(s.pile[c]); tile.classList.add('sold'); setTimeout(() => tile.classList.remove('sold'), 400); }
    if (x.why === 'magpie') { play('bird'); if (you) { this.root.classList.add('quake'); setTimeout(() => this.root.classList.remove('quake'), 460); this.shout('A nettle for you!', 'bad'); } }
    if (!you) this.setLine(x.why === 'buy' ? `${this.nameOf(p)} buys ${called(c)}.` : `${this.nameOf(p)} gets ${called(c)}.`); else if (x.why !== 'magpie') { play(big ? 'town' : 'coin'); knock(big ? [20, 40, 20, 40, 40] : 'firm'); }
    await this.fly(card(c, 90), from, you ? this.middle(this.usedEl) : this.middle(this.rivalFace(p)), { ms: you ? 430 : 400, size: 112, begin: 0.8, end: 0.45, arc: you ? 60 : 30 });
    if (this.dead) return;
    if (you) {
      this.drawHeaps(); this.usedEl.classList.add('bump'); setTimeout(() => this.usedEl.classList.remove('bump'), 420);
      if (x.why === 'magpie') play('ouch'); else if (CARDS[c].points) this.plus(`+${CARDS[c].points}`, this.middle(this.me), 'good');
      if (big) { this.lastCastle = !s.pile.castle; this.sparkle(from, 60); this.shout(s.has[YOU].castle === 1 ? 'Your first castle!' : `Castle number ${s.has[YOU].castle}!`, 'good'); for (let q = 1; q < s.n; q++) this.flash(q, 'shock'); this.talk(1 + Math.floor(Math.random() * (s.n - 1)), 'yours'); }
    } else { play('rival', big ? 9 : 4); if (big) this.talk(p, 'castle', { always: true, mood: 'glad' }); else if (x.why === 'magpie') this.flash(p, 'angry'); }
    this.drawTop(); this.paint();
    if (big && s.pile.castle && s.pile.castle <= 2) { this.shout(s.pile.castle === 1 ? 'One castle left!' : 'Two castles left!', 'soft'); this.talk(1 + Math.floor(Math.random() * (s.n - 1)), 'last'); await this.pause(700); }
    if (!you) await this.pause(120);
  }
  async on_sweep(x) {
    if (x.p !== YOU) { this.setLine(`${this.nameOf(x.p)} throws out ${x.cards.length === 1 ? called(x.cards[0]) : `${x.cards.length} cards`}.`); play('rival', 1); await this.pause(420); return; }
    this.game.thrown += x.cards.length; const free = this.hand.list.slice(); play('wings');
    await Promise.all(x.cards.map(async (c, i) => { const k = free.findIndex((it) => it.c === c); const [it] = free.splice(k, 1); const at = this.hand.at(it); await this.pause(i * 70); if (this.dead) return; this.hand.drop(it); await this.fly(card(c, 90), at, { x: at.x + 40 - 80 * Math.random(), y: at.y - 190 }, { ms: 460, size: 104, begin: 1, end: 0.15, arc: 30 }); this.puff({ x: at.x, y: at.y - 185 }, '#ff8a73'); }));
    this.plus(`${x.cards.length} out`, this.middle(this.strip.el), 'good'); play('star'); this.drawHud();
  }
  async on_tax(x) {
    if (x.p !== YOU) { this.setLine(`${this.nameOf(x.p)} keeps 3 cards.`); this.flash(x.p, 'angry'); await this.pause(420); return; }
    const free = this.hand.list.slice(); play('ouch'); const to = this.middle(this.usedEl);
    await Promise.all(x.cards.map(async (c, i) => { const [it] = free.splice(free.findIndex((z) => z.c === c), 1); const at = this.hand.at(it); this.hand.drop(it); await this.fly(card(c, 90), at, to, { ms: 360, delay: 70 * i, size: 104, begin: 1, end: 0.5, arc: 20 }); }));
    this.drawHeaps(); this.drawHud();
  }
  async on_guard(x) { if (x.p === YOU) { this.shout('Your umbrella holds!', 'good'); play('star'); this.flash(x.by, 'angry'); } else { this.setLine(`${this.nameOf(x.p)} holds up an umbrella.`); play('no'); } await this.pause(700); }
  async on_end(x) {
    if (x.p !== YOU) { this.purseEl.classList.remove('on'); this.strip.el.classList.add('fade'); await this.pause(190); this.strip.empty(); this.strip.el.classList.remove('fade'); return; }
    const to = this.middle(this.usedEl); const all = [...this.strip.list.map((it) => [this.strip, it]), ...this.hand.list.map((it) => [this.hand, it])]; const spots = all.map(([r, it]) => r.at(it)); play('card'); this.strip.empty(); this.hand.empty(); this.gold = null; this.sel = null;
    await Promise.all(all.map(([, it], i) => this.fly(card(it.c, 90), spots[i], to, { ms: 270, delay: 16 * i, size: 84, begin: 1, end: 0.55, arc: 8 })));
    this.drawHeaps(); this.drawHud(); this.paint();
  }

  /* ----------------------------------------------------------------- panels */
  menu() {
    menu(this, [
      row('lightbulb', 'Give me a tip', () => this.tip()),
      row('eye', 'Look into the crystal ball', () => { this.closeLayer(); this.look(); }),
      row('cheatsheet', 'The best list for this market', () => this.listPanel()),
      row('layers', 'My deck', () => this.deckPanel(YOU)),
      row('target', 'The best way to play', () => { this.closeLayer(); openShopGuide('best'); }),
    ], { title: `Round ${this.s.turns[YOU] + 1}`, rules: () => openShopGuide(), quit: 'Give up this game' });
  }
  /** A deck counted: what is in it, and what a hand of it is worth. */
  deckPanel(p) {
    const { s } = this; const has = Object.entries(s.has[p]).filter(([, n]) => n); const x = strength(s, p, 400); const top = Math.max(...x.hist); const you = p === YOU; const inPile = s.deck[YOU].reduce((m, c) => ({ ...m, [c]: (m[c] || 0) + 1 }), {});
    panel(this, h('div.st-deck',
      you ? null : h('div.kt-whotop', h('span', { html: this.faceOf(p, null, 78) }), h('p.tag', SHOPPERS[this.ids[p]])),
      h('div.st-count', sorted(has.map(([c]) => c)).map((c) => h('span', { style: { '--tone': tone(c) } }, h('i', { html: pic(c, 46) }), h('b', String(s.has[p][c])), h('small', CARDS[c].name)))),
      h('div.kt-two', h('div', h('b', x.coins.toFixed(1)), h('small', 'coins in an average hand')), h('div', h('b', `${Math.round(100 * x.castle)}%`), h('small', 'of the hands reach 8 for a castle'))),
      h('div.st-hist', x.hist.map((v, i) => h('div', { class: i >= 8 ? 'win' : '' }, h('span', h('i', { style: { height: `${(100 * v) / top}%` } })), h('small', i === 12 ? '12+' : String(i))))),
      you && s.deck[YOU].length ? h('p.kt-note', `Still in your pile, in secret order: ${sorted(Object.keys(inPile)).map((c) => `${inPile[c]} ${CARDS[c].name}`).join(', ')}.`) : h('p.kt-note', you ? 'Your pile is empty. The next card brings a fresh shuffle.' : 'Everybody may count: all purchases are in the open.')), { title: you ? `Your deck: ${many(this.size(p), 'card')}` : `${this.nameOf(p)}: ${many(this.size(p), 'card')}` });
  }
  /** The best list found for these eight people. */
  listPanel() {
    const { s, list } = this; const left = s.pile.castle;
    panel(this, h('div.st-list', h('p.kt-note', 'Read it from the top: buy the first card you can pay. Skip a card when you have enough of it.'),
      list.list.map(([c, n]) => { const mine = s.has[YOU][c] || 0; const full = mine >= n; return h('div', { class: full ? 'full' : '' }, h('i', { html: pic(c, 44) }), h('b', CARDS[c].name), h('small', n < 99 ? `${mine} of ${n}` : c === 'castle' ? 'always' : 'as many as you can'), full ? icon('check') : h('span.st-price', String(CARDS[c].cost))); }),
      h('p.kt-note', `Houses: ${list.houses ? `when ${many(list.houses, 'castle')} or fewer are left` : 'never'}${left <= list.houses ? ' (now!)' : ''}. Huts: ${list.huts ? `when ${many(list.huts, 'castle')} or fewer are left` : 'never'}.`),
      h('p.kt-note', `Our computer tried thousands of lists for this market. This one won ${bookWins(s.set)} of 100 games against someone who only buys money.`)), { title: 'The best list we found' });
  }

  /* ------------------------------------------------------------------ the end */
  async finale() {
    const { s, game } = this; this.tally = s.turns.map(() => 0); this.strip.empty(); this.hand.empty(); this.purseEl.classList.remove('on'); this.drawAll(); game.story.push(this.rowOf());
    this.hurry = false; const skip = () => { this.hurry = true; }; this.sea.addEventListener('pointerup', skip);
    this.setLine('Now all points are counted.'); this.shout('The market closes!', 'soft'); play('flip'); await this.pause(1000);
    for (const p of [...s.turns.keys()].slice(1).concat(YOU)) {
      this.strip.empty(); const names = [];
      for (const c of ['castle', 'house', 'hut', 'nettle']) for (let i = 0; i < (s.has[p][c] || 0); i++) {
        if (this.dead) return;
        this.strip.add(c); this.tally[p] += CARDS[c].points; this.drawTop(); play(c === 'nettle' ? 'ouch' : 'gain', this.strip.list.length); if (!i) names.push(c);
        this.setLine([h('b', this.nameOf(p)), `: ${names.map((y) => many(s.has[p][y], CARDS[y].name.toLowerCase())).join(', ')}, ${many(this.tally[p], 'point')}`]); await this.pause({ castle: 230, house: 130 }[c] || 80);
      }
      await this.pause(620);
    }
    this.sea.removeEventListener('pointerup', skip); this.hurry = false;
    if (this.dead) return;
    const pts = s.turns.map((_, p) => points(s, p)); const won = s.winner === YOU;
    if (won && (s.has[YOU].penny || 0) <= 3) discover('st-lean');
    if (won && this.lastCastle) discover('st-turn');
    if (record(this, { points: pts })) discover('again');
    if (!await applause(this, { won, winner: s.winner })) return;
    const rank = pts.map((_, p) => p).sort((a, b) => pts[b] - pts[a]); const last = game.story[game.story.length - 1].coins; const top = Math.max(8, ...game.story.flatMap((r) => r.coins)); const ticks = top > 12 ? [0, 8, 16] : [0, 4, 8, 12];
    endBox(this, {
      won, winner: s.winner, title: won ? pickOne(['The market is yours!', 'You win!', 'What a deck!']) : s.winner < 0 ? 'A draw!' : pickOne([`${this.nameOf(s.winner)} shopped better`, `${this.nameOf(s.winner)} wins`]),
      ranks: rank.map((p) => ({ p, points: pts[p] })),
      middle: [
        h('table.bi-bill', h('tr', h('th', ''), rank.map((p) => h('th', { html: this.faceOf(p, null, 24) }))), [['Castles', 'castle'], ['Houses', 'house'], ['Huts', 'hut'], ['Nettles', 'nettle']].map(([label, c]) => h('tr', h('td', label), rank.map((p) => h('td', { class: c === 'nettle' && s.has[p][c] ? 'bad' : '' }, String(s.has[p][c] || 0))))), h('tr', h('td', 'Coins per hand'), rank.map((p) => h('td', last[p].toFixed(1))))),
        h('div.kt-story', h('h4', 'How rich was a hand? Average coins, round by round'), lineChart({ data: game.story.map((r) => r.coins), colors: this.colors, faceOf: (...a) => this.faceOf(...a), nameOf: (p) => this.nameOf(p), max: ticks[ticks.length - 1], ticks, show: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)), step: 'Round', label: 'Average coins per hand of every deck' })),
        h('div.kt-story', h('h4', 'Points'), pointsChart(this, game.story.map((r) => r.pts))),
      ],
      facts: [[String(game.best), 'coins in your best turn'], [String(game.chain), 'helpers in your longest chain']],
      again: ['New market', 'Same cards'],
    });
  }
}

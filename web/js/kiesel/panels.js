/* What slides up over the table: trading, your cards, a rival up close, the
 * dice diary, a tile's odds, your chances. The first two are part of the
 * game. The others are the quiet layer below it: nothing pushes you there,
 * you find it by tapping what makes you curious. */

import { h, local, pct } from '../dom.js';
import { icon } from '../icons.js';
import { knock } from '../fx/haptics.js';
import { hapticsOn, setHaptics } from '../fx/haptics.js';
import { play, setSound, soundOn } from '../fx/sound.js';
import {
  CARDS, COST, DESERT, PEBBLES, RES, cardCount, cardPlays, cardsLeft, covers, income, openPoints, owner, pips, points, total,
} from './engine.js';
import { NODE_DOCK, TILE_NODES } from './geo.js';
import {
  CARD_INFO, RES_COLOR, cardArt, cardIcon, die, pebbleIcon, resIcon, roadIcon,
} from './art.js';
import { FEATURES, bestBird, bestPlan, chances, features, openingWorth, bestFirstRoad } from './brain.js';
import { RIVALS, counter, dealsFor, faceFor, feel, haggleChance } from './rivals.js';
import { chanceWithin, rollsLeft } from './hope.js';
import { HEADS, found, discover } from '../secrets/found.js';
import { openFeedback } from '../ui/feedback.js';

const YOU = 0;
const zeros = () => [0, 0, 0, 0, 0];
const pile = (c, size = 26) => c.flatMap((k, r) => Array.from({ length: k }, () => h('i.kt-ri', { html: resIcon(r, size) })));

/** Open a panel over the table. Swipe the handle down or tap outside to close. */
export function panel(table, content, { title = '', cls = '', onClose = null } = {}) {
  table.closeLayer();
  const head = h('header', h('span.grip'), title ? h('h3', title) : null,
    h('button.kt-x', { 'aria-label': 'Close', onclick: () => { play('tap'); close(); } }, icon('close')));
  const box = h('section.kt-panel', { class: cls, role: 'dialog', 'aria-label': title?.textContent || title || null }, head, h('div.kt-body', content));
  const scrim = h('div.kt-scrim', { onclick: () => close() });
  table.layer.replaceChildren(scrim, box);
  requestAnimationFrame(() => table.layer.classList.add('open'));
  let gone = false;
  function close() {
    if (gone) return;
    gone = true;
    table._close = null;
    table.layer.classList.remove('open');
    setTimeout(() => { if (box.isConnected) { box.remove(); scrim.remove(); } }, 230);
    onClose?.();
  }
  let y0 = null;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', (e) => { if (y0 != null) box.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const up = (e) => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; box.style.transform = ''; if (d > 60) close(); };
  head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  table._close = close;
  return { box, close };
}

/* ------------------------------------------------------------------ trading */
/* What do you want? What would you give? The faces answer while you decide. */
export function tradePanel(table, { get = null, kind = null } = {}) {
  const { s } = table;
  const can = s.turn === YOU && s.phase === 'main' && !table.busy && !table.running;
  const g = { get: zeros(), give: zeros(), note: '' };
  if (get) { const r = get.findIndex(Boolean); if (r >= 0) g.get[r] = 1; }
  const body = h('div.kt-trade');
  const p = panel(table, body, { title: kind ? h('span.kt-lack', `For ${kind === 'town' ? 'a town' : `a ${kind}`} you need`, pile(get, 24)) : 'Trade', cls: 'tall' });

  const chip = (side, r) => {
    const k = g[side][r];
    const max = side === 'give' ? s.hand[YOU][r] : 3;
    const el = h('button.kt-chip', { class: `${k ? 'on' : ''} ${max ? '' : 'none'}`, 'aria-label': `${side} ${RES[r]}`, onclick: () => {
      if (k >= max) g[side][r] = 0; else { g[side][r] += 1; g[side === 'get' ? 'give' : 'get'][r] = 0; }
      g.note = '';
      play('tap'); knock(); draw();
    } }, h('span', { html: resIcon(r, 34) }), k ? h('b', String(k)) : side === 'give' ? h('small', String(max)) : null);
    return el;
  };

  const deal = (a, mind = null) => {
    if (!can) return;
    p.close();
    if (mind) { feel(mind, 0.35); table.game.tally.deals += 1; }
    table.act(a).then(() => null);
  };

  const haggle = (mind, give) => {
    const chance = haggleChance(mind);
    const ok = Math.random() < chance;
    discover('haggle');
    if (ok) {
      const less = give.slice();
      const r = less.reduce((b, k, i) => (k > 0 && (b < 0 || k > less[b]) ? i : b), -1);
      less[r] -= 1;
      play('coin'); knock('firm');
      table.talk(mind.seat, 'haggle', { always: true, mood: 'smug' });
      deal({ t: 'trade', q: mind.seat, give: less, get: g.get.slice() }, mind);
    } else {
      play('no'); knock([10, 30, 10]);
      mind.closed = true; feel(mind, -0.5);
      g.note = `${table.nameOf(mind.seat)} walks away for this turn.`;
      table.talk(mind.seat, 'stubborn', { always: true, mood: 'angry' });
      table.drawTop();
      draw();
    }
  };

  /* One row per rival: a face that reacts to exactly this offer. */
  const partner = (q) => {
    const mind = table.minds[q];
    const name = table.nameOf(q);
    if (mind.closed) return h('div.kt-partner.no', h('span', { html: table.faceOf(q, 'angry', 46) }), h('b', name), h('em', 'No more deals this turn'));
    const asks = total(g.get); const offers = total(g.give);
    if (!asks) return h('div.kt-partner.idle', h('span', { html: table.faceOf(q, null, 46) }), h('b', name), h('em', offers ? 'What do you want for it?' : 'Is listening'));
    if (!covers(s.hand[q], g.get)) return h('div.kt-partner.no', h('span', { html: table.faceOf(q, 'sad', 46) }), h('b', name), h('em', 'Has none'));
    if (!offers) return h('div.kt-partner.idle', h('span', { html: table.faceOf(q, 'think', 46) }), h('b', name), h('em', 'What do I get?'));
    const mood = faceFor(s, mind, YOU, g.give, g.get);
    if (mood === 2) {
      return h('div.kt-partner.yes', h('span', { html: table.faceOf(q, 'glad', 46) }), h('b', name),
        offers > 1 && can ? h('button.kt-mini', { title: 'One card less, or no deal at all', onclick: () => haggle(mind, g.give) }, 'Haggle') : null,
        h('button.kt-mini.go', { disabled: !can, onclick: () => deal({ t: 'trade', q, give: g.give.slice(), get: g.get.slice() }, mind) }, 'Deal'));
    }
    const more = mood === 1 ? counter(s, mind, YOU, g.give, g.get) : null;
    if (more) {
      return h('div.kt-partner.hmm', h('span', { html: table.faceOf(q, 'think', 46) }), h('b', name),
        h('button.kt-mini', { onclick: () => { g.give = more; play('tap'); draw(); } }, 'Add ', pile(more.map((k, r) => k - g.give[r]), 22), '?'));
    }
    return h('div.kt-partner.no', h('span', { html: table.faceOf(q, 'angry', 46) }), h('b', name), h('em', mood === 1 ? 'Tempting, but no' : 'No way'));
  };

  const quick = () => {
    const r = g.get.findIndex(Boolean);
    if (r < 0 || total(g.get) !== 1 || total(g.give)) return null;
    const deals = dealsFor(s, YOU, r, table.minds).slice(0, 5);
    if (!deals.length) return h('p.kt-note', `Nobody sells ${RES[r]} for what you have.`);
    return h('div.kt-deals', deals.map((d) => h('button.kt-deal', { disabled: !can, onclick: () => {
      if (d.who === 'dock') deal({ t: 'bank', g: d.give.findIndex(Boolean), r });
      else if (d.who === 'pebble') deal({ t: 'pebble', r });
      else if (total(d.give) > 1) { g.give = d.give.slice(); play('tap'); draw(); } else deal({ t: 'trade', q: d.who, give: d.give, get: d.get }, table.minds[d.who]);
    } },
    h('span.who', d.who === 'dock' ? { html: dockPic(d.give) } : d.who === 'pebble' ? { html: pebbleIcon(38) } : { html: table.faceOf(d.who, 'happy', 38) }),
    h('span.what', d.who === 'pebble' ? [h('b', '3'), h('i.kt-ri', { html: pebbleIcon(24) })] : pile(d.give)), icon('right'), h('span.what', pile(d.get)))));
  };

  const dockRow = () => {
    const r = g.get.findIndex(Boolean); const giveR = g.give.findIndex(Boolean);
    if (r < 0 || giveR < 0 || total(g.get) !== 1 || g.give.filter(Boolean).length !== 1) return null;
    const rate = s.rate[YOU][giveR];
    const ok = g.give[giveR] === rate;
    return h('div.kt-partner', { class: ok ? 'yes' : 'idle' }, h('span', { html: dockPic(g.give, 46) }), h('b', 'Harbor'),
      ok ? h('button.kt-mini.go', { disabled: !can, onclick: () => deal({ t: 'bank', g: giveR, r }) }, 'Swap')
        : h('em', `Takes ${rate} ${RES[giveR]} for 1`));
  };

  function draw() {
    const fast = quick();
    body.replaceChildren(...[
      h('div.kt-side', h('h4', 'You get'), h('div.kt-chips5', RES.map((_, r) => chip('get', r)))),
      h('div.kt-side', h('h4', 'You give'), h('div.kt-chips5', RES.map((_, r) => chip('give', r)))),
      g.note ? h('p.kt-note.bad', g.note) : null,
      fast,
      h('div.kt-partners', table.ids.slice(1).map((_, i) => partner(i + 1)), dockRow()),
      s.pebbles ? h('div.kt-pebrow', { class: s.peb[YOU] >= PEBBLES ? 'full' : '' },
        h('span', { html: pebbleIcon(30) }), h('b', `${s.peb[YOU]} of ${PEBBLES}`),
        s.peb[YOU] >= PEBBLES && can
          ? h('span.kt-chips5.small', RES.map((_, r) => h('button.kt-chip', { 'aria-label': `3 pebbles for ${RES[r]}`, onclick: () => deal({ t: 'pebble', r }) }, h('span', { html: resIcon(r, 26) }))))
          : h('em', 'A roll without cards gives a pebble. Three buy any card.')) : null,
    ].filter(Boolean));
  }
  draw();
  return p;
}

const dockPic = (_, size = 38) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><path d="M4 27h32l-5 8H9Z" fill="#a9753f"/><path d="M19 5v20" stroke="#6b4a2b" stroke-width="2.600"/><path d="M21 6 L33 22 H21Z" fill="#fff" stroke="#c9d3e1"/><path d="M17 9 L8 22h9Z" fill="#ff5d5d"/><path d="M2 36q4.500-3 9 0t9 0 9 0 9 0" stroke="#2b8fa3" stroke-width="2.600" fill="none" stroke-linecap="round"/></svg>`;

/* --------------------------------------------------------------- your cards */
export function cardsPanel(table) {
  const { s } = table;
  const plays = s.turn === YOU && !table.busy && !table.running && !table.offer ? cardPlays(s, YOU) : [];
  const body = h('div.kt-cardsrow');
  const p = panel(table, body, { title: cardCount(s, YOU) ? 'Your cards' : 'No cards yet' });
  const use = (c) => {
    if (c === 1 || c === 2) { chooseCards(table, c); return; }
    p.close();
    play('flip');
    table.act(c === 0 ? { t: 'scare' } : { t: 'trail' });
  };
  let any = false;
  for (let c = 0; c < 5; c++) {
    const old = s.dev[YOU][c]; const fresh = s.fresh[YOU][c];
    if (!old && !fresh) continue;
    any = true;
    const kinds = ['scare', 'gift', 'market', 'trail'];
    const ok = c < 4 && plays.some((a) => a.t === kinds[c]);
    body.append(h('div.kt-cardbig', { style: { background: CARD_INFO[c].color } },
      old + fresh > 1 ? h('em', `x${old + fresh}`) : null,
      h('span', { html: cardArt(c, 84) }), h('b', CARD_INFO[c].name), h('p', CARD_INFO[c].text),
      c === 4 ? h('small', 'Counts by itself') : ok ? h('button.kt-mini.go', { onclick: () => use(c) }, 'Play')
        : h('small', fresh && !old ? 'From your next turn' : s.turn !== YOU ? 'On your turn' : s.carded ? 'One card per turn' : 'Not now')));
  }
  if (!any) {
    body.append(h('p.kt-note', 'A card costs ', pile(COST.card, 22), ' and may hide:'),
      h('div.kt-mini5', CARDS.map((_, c) => h('span', { style: { background: CARD_INFO[c].color } }, h('i', { html: cardArt(c, 44) }), h('small', CARD_INFO[c].short)))));
  }
}

/* Gift basket: two cards. Market day: one kind. */
function chooseCards(table, c) {
  const { s } = table;
  const need = c === 1 ? 2 : 1;
  const picked = [];
  const body = h('div.kt-trade');
  const p = panel(table, body, { title: c === 1 ? 'Take any two' : 'Everybody hands you all their...' });
  const draw = () => body.replaceChildren(...[h('div.kt-chips5.big', RES.map((name, r) => {
    const k = picked.filter((x) => x === r).length;
    return h('button.kt-chip', { class: k ? 'on' : '', 'aria-label': name, disabled: c === 1 && s.bank[r] <= k, onclick: () => {
      picked.push(r); play('tap'); knock();
      if (picked.length < need) { draw(); return; }
      p.close();
      const [a, b] = picked.sort((x, y) => x - y);
      table.act(c === 1 ? { t: 'gift', a, b } : { t: 'market', r: a });
    } }, h('span', { html: resIcon(r, 42) }), k ? h('b', String(k)) : null);
  })), c === 2 ? h('p.kt-note', `Together the others hold ${total(s.hand.map((x, q) => (q === YOU ? 0 : total(x))).concat([0, 0, 0, 0]).slice(0, 5))} cards.`) : null].filter(Boolean));
  draw();
}

/* Pick one of the victim's face-down cards. Every card is equally likely. */
export function pickPanel(table, v, done) {
  const { s } = table;
  const k = total(s.hand[v]);
  play('card');
  let taken = false;
  const fan = h('div.kt-fan', Array.from({ length: k }, (_, i) => {
    const a = (i - (k - 1) / 2) * Math.min(13, 70 / k);
    return h('button.kt-back', { 'aria-label': `Card ${i + 1}`, style: { transform: `rotate(${a}deg) translateY(${Math.abs(a) * 0.5}px)`, zIndex: i }, onclick: (e) => {
      if (taken) return;
      taken = true;
      play('pop'); knock('firm');
      e.currentTarget.classList.add('took');
      setTimeout(() => { p.close(); done(); }, 260);
    } }, h('i', { html: cardIcon(58) }));
  }));
  const p = panel(table, h('div.kt-pick', h('span', { html: table.faceOf(v, 'shock', 88) }), fan), { title: `Take one card from ${table.nameOf(v)}` });
}

/* ------------------------------------------------------------ a rival's sheet */
export function rivalPanel(table, p) {
  const { s, game } = table;
  const id = table.ids[p]; const who = RIVALS[id]; const mind = table.minds[p];
  const b = game.belief[p];
  const n = total(s.hand[p]);
  const m = mind.mood;
  const feels = who.cool ? 'Has no feelings about it' : m <= -1.5 ? 'Is furious with you' : m <= -0.5 ? 'Is cross with you' : m >= 1.2 ? 'Likes you a lot' : m >= 0.4 ? 'Likes you' : 'Is neutral';
  const sure = b.every((x) => Math.abs(x - Math.round(x)) < 0.02);
  const head = HEADS[id];
  const beaten = found(`head-${id}`);
  discover('faces');
  panel(table, h('div.kt-who',
    h('div.kt-whotop', h('span', { html: table.faceOf(p, null, 104) }),
      h('div', h('p.tag', who.tag), h('p.mood', { class: m < -0.4 ? 'bad' : m > 0.35 ? 'good' : '' }, feels),
        h('div.kt-moodbar', h('i', { style: { left: `${50 + m * 15}%` } })))),
    n ? h('div.kt-guess', h('h4', sure ? `${n} cards, and you could know them all` : `${n} cards, probably`),
      h('div.kt-bars', b.map((x, r) => h('div', { title: RES[r] }, h('span.col', h('i', { style: { height: `${Math.min(100, (x / Math.max(3, ...b)) * 100)}%`, background: RES_COLOR[r] } })), h('i', { html: resIcon(r, 26) }), h('small', x < 0.05 ? '0' : Math.abs(x - Math.round(x)) < 0.02 ? String(Math.round(x)) : x.toFixed(1))))),
      h('p.kt-note', 'Every gain and every payment is public. Only the magpie steals in secret.')) : h('p.kt-note', 'No cards in hand.'),
    s.round ? h('div.kt-facts', h('div', h('b', pct(table.chanceNow()[p])), h('small', 'wins from here')), h('div', h('b', total(income(s, p)).toFixed(2)), h('small', 'cards per roll')), h('div', h('b', String(s.len[p])), h('small', 'roads in a row'))) : null,
    h('div.kt-secret', { class: beaten ? 'open' : '' }, icon(beaten ? 'bulb' : 'lock'),
      beaten ? h('div', h('b', head.title), h('p', head.text)) : h('p', `Beat ${table.nameOf(p)} once to look inside this head.`))),
  { title: who.name });
}

/* ------------------------------------------------------------ quiet numbers */
/** What a tile is good for. */
export function tilePanel(table, t) {
  const { s } = table;
  const r = s.isle.res[t]; const num = s.isle.num[t];
  if (r === DESERT) {
    panel(table, h('div.kt-tileinfo', h('p', 'The magpie\'s beach. It pays nothing.')), { title: 'Beach' });
    return;
  }
  const w = pips(num);
  const pay = {};
  for (const n of TILE_NODES[t]) if (s.bld[n]) { const o = owner(s.bld[n]); pay[o] = (pay[o] || 0) + (s.bld[n] > 8 ? 2 : 1); }
  const combos = [];
  for (let a = 1; a <= 6; a++) if (num - a >= 1 && num - a <= 6) combos.push([a, num - a]);
  discover('dots');
  panel(table, h('div.kt-tileinfo',
    h('div.kt-combos', combos.map(([a, b]) => h('span', { html: die(a, 30) + die(b, 30) }))),
    h('p', h('b', `${w} of 36`), ` rolls make ${/^(8|11)/.test(String(num)) ? 'an' : 'a'} ${num}. That is about once in ${(36 / w).toFixed(1).replace('.0', '')} rolls.`),
    Object.keys(pay).length ? h('div.kt-payrow', Object.entries(pay).map(([p, k]) => h('span', h('i', { html: table.faceOf(+p, null, 34) }), h('b', `${k}`), h('i.kt-ri', { html: resIcon(r, 24) })))) : h('p.kt-note', 'Nobody lives here yet.'),
    t === s.bird ? h('p.kt-note.bad', 'The magpie sits here. Until it leaves, this tile pays nothing.') : null),
  { title: `${RES[r][0].toUpperCase()}${RES[r].slice(1)} ${num}` });
}

/** The dice diary: what came, what was to be expected. */
export function dicePanel(table) {
  const { s } = table;
  const n = s.rolls;
  const exp = (k) => (n * pips7(k)) / 36;
  const top = Math.max(1, ...s.hist, exp(7));
  let odd = 0; for (let k = 2; k <= 12; k++) odd += Math.abs(s.hist[k] - exp(k));
  const late = [...Array(11)].map((_, i) => i + 2).filter((k) => !s.hist[k]).sort((a, b) => pips7(b) - pips7(a))[0];
  discover('diary');
  panel(table, h('div.kt-diary',
    h('div.kt-hist', [...Array(11)].map((_, i) => {
      const k = i + 2;
      const mine = total(table.payoutNow(YOU, k));
      return h('div', { class: k === 7 ? 'seven' : mine ? 'mine' : '' },
        h('small', s.hist[k] ? String(s.hist[k]) : ''),
        h('span.col', h('i.bar', { style: { height: `${(s.hist[k] / top) * 100}%` } }), h('i.exp', { style: { bottom: `${(exp(k) / top) * 100}%` } })),
        h('b', String(k)));
    })),
    h('p.kt-legend', h('i.exp'), 'what the odds say after ', String(n), ' rolls'),
    late && n > 12 ? h('p.kt-note', table.ids.includes('pip') ? `Pip says the ${late} is due. ` : `The ${late} has not come yet. `, `Its chance is still ${pips7(late)} in 36, as always. Dice do not remember.`)
      : h('p.kt-note', s.dice === 'fair' ? 'House rule: these dice come from a bag with all 36 rolls, so they even out sooner.' : 'Blue numbers pay you.')),
  { title: 'Dice diary' });
}
const pips7 = (k) => 6 - Math.abs(7 - k);

/** All 36 rolls with the lucky ones lit, and what waiting is worth.
 * w is what hopes() found, or {nums: [7], cost} when a 7 would hurt. */
export function hopePanel(table, w) {
  const { s } = table;
  const six = [1, 2, 3, 4, 5, 6];
  const rolls = rollsLeft(s);
  const open = rolls.filter((x) => x.left);
  const hits = open.filter((x) => w.nums.includes(x.sum)).length;
  const k = w.cost ? s.n : s.n + 1;             // up to your next turn; to build then, your own roll counts too
  const row = (name, x) => h('div.row', h('span', name), h('b', pct(x)), h('i', h('i', { style: { width: `${100 * x}%` } })));
  discover('hope');
  panel(table, h('div.kt-lucky', { class: w.cost ? 'bad' : '' },
    h('div.kt-36', h('span'), six.map((b) => h('span', { html: die(b, 24) })),
      six.flatMap((a) => [h('span', { html: die(a, 24) }), ...six.map((b) => {
        const x = rolls[(a - 1) * 6 + b - 1];
        return h('i', { class: `${w.nums.includes(x.sum) ? 'hit' : ''} ${x.left ? '' : 'gone'}` }, String(x.sum));
      })])),
    h('p.kt-of', h('b', `${hits} of ${open.length}`), w.cost ? ` rolls cost you ${w.cost} cards` : ` rolls ${w.sure ? 'get you' : 'help with'} a ${w.kind}`),
    row('This roll', chanceWithin(s, w.nums, 1)),
    row(w.cost ? `If you keep them for ${k} rolls` : `By your next turn, ${k} rolls`, chanceWithin(s, w.nums, k)),
    h('p.kt-note', s.dice === 'fair' ? 'House rule: these dice come from a bag. Gray rolls are already out.'
      : w.cost ? 'Hold more than 7 cards on a 7, and half of them are gone. So build before you pass the dice.'
        : 'Everybody\'s dice pay you, not just your own.')),
  { title: w.cost ? 'Please, no 7' : 'Your lucky rolls' });
}

/** Where you stand, and why. */
export function standingPanel(table) {
  const { s } = table;
  const c = table.chanceNow();
  const f = features(s, YOU).slice(0, s.n).map((x) => Array.from(x));
  const inc = income(s, YOU);
  const parts = [['Villages', s.nv[YOU]], ['Towns', 2 * s.nt[YOU]], ['Longest road', s.roadTop === YOU ? 2 : 0], ['Most scarecrows', s.birdTop === YOU ? 2 : 0], ['Lighthouses', s.dev[YOU][4] + s.fresh[YOU][4]]];
  panel(table, h('div.kt-stand',
    s.round ? h('div.kt-odds.on.big', c.map((x, p) => h('i', { style: { flexGrow: Math.max(0.02, x), background: table.colors[p] } }, x > 0.1 ? pct(x) : ''))) : null,
    h('div.kt-pointrows', parts.filter(([, k]) => k).map(([name, k]) => h('p', name, h('b', `+${k}`)))),
    h('h4', 'Cards you can expect per 10 rolls'),
    h('div.kt-inc', inc.map((x, r) => h('span', { class: x ? '' : 'none' }, h('i', { html: resIcon(r, 28) }), h('b', x ? (10 * x).toFixed(1) : '0')))),
    h('p.kt-note', f[YOU][2] >= Math.max(...f.slice(1).map((x) => x[2])) ? 'Nobody earns more than you.' : 'Somebody earns more than you. Towns double a corner.'),
    h('div.kt-goals', h('span', { html: roadIcon(table.colors[YOU], 24) }), h('p', roadText(table)), h('span', { html: cardArt(0, 28) }), h('p', birdText(table)))),
  { title: `${points(s, YOU)} of ${s.goal} points` });
  discover('standing');
}
function roadText(table) {
  const { s } = table; const p = s.roadTop;
  if (p === YOU) return 'The longest road is yours: 2 points.';
  const need = p < 0 ? 5 : s.len[p] + 1;
  return `Longest road (2 points): ${p < 0 ? 'nobody yet' : table.nameOf(p)}. You have ${s.len[YOU]}, you need ${need}.`;
}
function birdText(table) {
  const { s } = table; const p = s.birdTop;
  if (p === YOU) return 'Most scarecrows: yours, 2 points.';
  const need = p < 0 ? 3 : s.used[p][0] + 1;
  return `Most scarecrows (2 points): ${p < 0 ? 'nobody yet' : table.nameOf(p)}. You played ${s.used[YOU][0]}, you need ${need}.`;
}

/* ------------------------------------------------------------ ask the owl */
/* What would Vera do, and why? The reasons are the numbers in her head that
 * improve most, times how much she cares about them. */
export function advice(table) {
  const { s } = table;
  let a = null; let why = '';
  if (s.phase === 'village0') {
    let top = -1;
    for (let n = 0; n < s.shut.length; n++) if (!s.shut[n]) { const v = openingWorth(s, YOU, n); if (v > top) { top = v; a = { t: 'village', n }; } }
    const kinds = new Set(TILE_NODES.flatMap((ns, t) => (ns.includes(a.n) && s.isle.res[t] !== DESERT ? [s.isle.res[t]] : [])));
    const dots = TILE_NODES.reduce((k, ns, t) => k + (ns.includes(a.n) ? pips(s.isle.num[t]) : 0), 0);
    why = `${dots} dots and ${kinds.size} kinds of cards${NODE_DOCK[a.n] >= 0 ? ', with a dock' : ''}. Hard to beat.`;
  } else if (s.phase === 'road0') { a = { t: 'road', e: bestFirstRoad(s, YOU, s.last) }; why = 'It points to the best corner that will still be free.'; } else if (s.phase === 'bird') {
    a = bestBird(s, YOU).action;
    why = a.v < 0 ? 'It hurts the leader most.' : `It blocks a good tile and takes a card from ${table.nameOf(a.v)}.`;
  } else if (s.phase === 'roll') why = 'Roll. There is nothing to think about yet.';
  else if (s.phase === 'main' || s.phase === 'trail') {
    const plan = bestPlan(s, YOU, { depth: 4, beam: 6 });
    if (!plan.path.length) why = 'Keep your cards. Nothing you can do now is better than waiting.';
    else {
      a = plan.path[0];
      const words = plan.path.map((x) => ({ town: 'build a town', village: 'build a village', road: 'build a road', card: 'buy a card', bank: `swap ${RES[x.g]} for ${RES[x.r]}`, pebble: `take ${RES[x.r]} for pebbles`, scare: 'play the scarecrow', gift: 'open the gift basket', market: `hold a market day for ${RES[x.r]}`, trail: 'send the trail crew' }[x.t]));
      const text = words.filter((x, i) => words.indexOf(x) === i).slice(0, 3).join(', then ');
      why = `${text[0].toUpperCase()}${text.slice(1)}.`;
    }
  } else why = 'Nothing to decide right now.';
  return { a, why };
}

/* ------------------------------------------------------------------- menu */
export function menuPanel(table) {
  const toggle = (label, on, change) => h('button.kt-row', { onclick: (e) => { const v = !on(); change(v); play('tap'); e.currentTarget.querySelector('.kt-switch').classList.toggle('on', v); } },
    h('span', label), h('i.kt-switch', { class: on() ? 'on' : '' }));
  const row = (ic, label, fn) => h('button.kt-row', { onclick: () => { play('tap'); fn(); } }, icon(ic), h('span', label));
  const { s } = table;
  const p = panel(table, h('div.kt-menu',
    s.turn === YOU && !table.busy && !table.running ? row('owl', 'What would Vera do?', () => {
      const { a, why } = advice(table);
      p.close();
      table.game.asked += 1;
      discover('vera');
      if (table.mode?.spots && a && (a.t === 'village' || a.t === 'road')) { table.mode.pick = -1; table.board.ghost(null); }
      table.adviceSpot(a);
      table.setLine(`Vera: "${why}"`);
    }) : null,
    row('dice', 'Dice diary', () => dicePanel(table)),
    row('chart', 'Where do I stand?', () => standingPanel(table)),
    toggle('Show my chances', () => Boolean(local.get('lab.kiesel.odds', false)), (v) => { local.set('lab.kiesel.odds', v); table.drawOdds(); if (v) discover('odds'); }),
    toggle('Show what corners are worth', () => Boolean(table.showValues), (v) => { table.showValues = v; table.cornerValues(); }),
    h('hr'),
    toggle('Sound', soundOn, setSound),
    toggle('Vibration', hapticsOn, setHaptics),
    toggle('Faster rivals', () => Boolean(local.get('lab.kiesel.fast', false)), (v) => local.set('lab.kiesel.fast', v)),
    h('hr'),
    row('cheatsheet', 'How to play', () => { p.close(); import('./tour.js').then((m) => m.openRules(table.root)); }),
    row('feedback', 'Something is off?', () => { p.close(); openFeedback(); }),
    row('reset', 'Give up this island', () => { p.close(); table.onAgain?.(); })),
  { title: `${cardsLeft(s)} cards left, round ${s.round || 1}` });
}

export { FEATURES, chances, openPoints };

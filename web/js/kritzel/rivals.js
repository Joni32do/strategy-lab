/* How the islanders play with words. They all know the same dictionary; what
 * differs is how rare a word may be (min), how close to the best move they
 * come (aim) and what they fall for (taste). */

import { BONUS, JOKER, SIZE, VALUE, apply, clone, unseen } from './engine.js';
import { bestAction, bestMoves, eachMove, tilesOf } from './brain.js';

export const WAYS = {
  hilde: { min: 3, aim: 0.4, tag: 'Knows the words of a good kitchen.' },
  pip: { min: 3, aim: 0.52, wild: 0.22, tag: 'Crazy about rare letters.' },
  brack: { min: 2, aim: 0.7, tag: 'Sails from one colored field to the next.' },
  rocco: { min: 2, aim: 0.8, tag: 'Shuts the door behind every word.' },
  vera: { min: 2, aim: 1, tag: 'Thinks about the letters she keeps.' },
};
export const WORD_RIVALS = Object.keys(WAYS);

/** What rival `id` does on their turn. */
export function decide(s, p, id, dict, rnd = Math.random) {
  const way = WAYS[id];
  if (id === 'vera') return bestAction(s, p, dict, { min: way.min });
  if (id === 'rocco') return shutTheDoor(s, p, dict, way) || bestAction(s, p, dict, { min: way.min });
  const value = VALUE[s.lang];
  const rack = s.rack[p];
  let top = 0;
  eachMove(s.cells, rack, s.lang, dict, (m) => { if (m.pts > top) top = m.pts; }, way.min);
  if (!top) return bestAction(s, p, dict, { min: 1 });
  const want = top * Math.min(1, Math.max(0.2, (rnd() < (way.wild || 0) ? 1 : way.aim) + (rnd() - 0.5) * 0.24));
  let best = null; let near = Infinity;
  eachMove(s.cells, rack, s.lang, dict, (m) => {
    let d = Math.abs(m.pts - want) + 1.5 * rnd();
    if (id === 'pip') for (let i = 0; i < m.k; i++) if (!(m.tile[i] & JOKER) && value[m.tile[i]] >= 6) d -= 5;
    if (id === 'brack') for (let i = 0; i < m.k; i++) if (BONUS[m.d === 1 ? m.line * SIZE + m.pos[i] : m.pos[i] * SIZE + m.line]) d -= 2.5;
    if (id === 'hilde') d += 0.6 * m.k;
    if (d < near) { near = d; best = tilesOf(m); }
  }, way.min);
  return { t: 'play', tiles: best };
}

/* Rocco looks one step further: what could you do after his word? */
function shutTheDoor(s, p, dict, way) {
  const list = bestMoves(s, p, dict, { min: way.min, top: 10 });
  if (!list.length) return null;
  const racks = [guess(s, p, 1), guess(s, p, 2)];
  let best = null; let top = -Infinity;
  for (const m of list) {
    const c = clone(s); apply(c, { t: 'play', tiles: m.tiles });
    let reply = 0;
    for (const r of racks) { let k = 0; eachMove(c.cells, r, s.lang, dict, (x) => { if (x.pts > k) k = x.pts; }, way.min); reply += k / racks.length; }
    const v = m.pts * way.aim + 0.4 * m.keep - 0.55 * reply;
    if (v > top) { top = v; best = m; }
  }
  return { t: 'play', tiles: best.tiles };
}
/* Seven letters that somebody else may hold, a different set for every k. */
function guess(s, p, k) {
  const all = []; unseen(s, p).forEach((n, t) => { for (let i = 0; i < n; i++) all.push(t); });
  return Array.from({ length: Math.min(7, all.length) }, (_, i) => all[(i * 7 * k + 3 * k + s.turns) % all.length]);
}

const SAY = {
  hilde: {
    hello: ['Let us write something nice!', 'I brought cookies and letters.'], big: ['Oh! Did I do that?', 'That one tastes good.'], wow: ['What a lovely word!', 'You clever thing!'],
    seven: ['All seven? My goodness!'], swap: ['These letters are stale.'], win: ['Words are like dough, dear.'], lose: ['Beautiful words, dear!'],
  },
  pip: {
    hello: ['I want the X! Give me the X!', 'Big words today, I feel it!'], big: ['RARE! RARE! RARE!', 'Did you see that one?'], wow: ['Whoa! Is that even a word?', 'Hey, that was my spot!'],
    seven: ['ALL of them?! No fair!'], swap: ['Boring letters. Next!'], win: ['The X did it!'], lose: ['I was saving my Q for you!'],
  },
  brack: {
    hello: ['Every colored field is a harbor.', 'Mind the triple field, sailor.'], big: ['Full cargo, triple pay.', 'That field was mine.'], wow: ['A fine catch!', 'You read the waters well.'],
    seven: ['The whole crew overboard!'], swap: ['New cargo, please.'], win: ['The fields pay, not the words.'], lose: ['You found the better harbors.'],
  },
  rocco: {
    hello: ['Short words. Closed doors.', 'Hrmpf. Letters.'], big: ['Mine.', 'Try to get past that.'], wow: ['Who left that open?', 'Hrmpf!'],
    seven: ['That should be forbidden.'], swap: ['Garbage. All of it.'], win: ['No door, no word.'], lose: ['I left ONE door open.'],
  },
  vera: {
    hello: ['There are 375,623 words. I know them.', 'I kept an E for later.'], big: ['Points, and good letters left.', 'As searched.'], wow: ['I had that on my list, too.', 'Impressive. Statistically.'],
    seven: ['Forty extra points. Noted.'], swap: ['This hand has no future.'], win: ['It was the letters I kept.'], lose: ['I will search deeper.'],
  },
};
export const sayWord = (id, what, rnd = Math.random) => { const l = SAY[id]?.[what]; return l ? l[Math.floor(rnd() * l.length)] : ''; };

/* Kritzel explained: the rules as a short film, then the optimum as a chain
 * of small bets. The numbers were measured (scripts/kritzel_lab.mjs). */

import { h, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { openGuide } from '../ui/guide.js';
import { go } from '../router.js';
import { discover } from '../secrets/found.js';
import { face } from '../kiesel/art.js';
import { choice, race } from '../table/race.js';
import { BLANK, BONUS, CELLS, CENTER, SIZE, VALUE, bagOf } from './engine.js';
import { LEAVES } from './leaves.js';
import { ABC, codes } from './words.js';
import { tile } from './table.js';

const CLS = ['', '', 'l2', 'l3', 'w2', 'w3'];
/* Words for the pictures, in both languages. */
const TEXT = {
  de: { first: 'SPIEL', cross: 'LEISE', triple: 'KEKSE', all: 'KNIRPSE', a: ['SO', 21, 'PIKCN', 57], b: ['NICK', 18, 'POS', 70], hand: 'PIOKCNS', walk: ['KATZE', 'KTAZE', 'KAZTE'] },
  en: { first: 'GAMES', cross: 'SMILE', triple: 'HONEY', all: 'CORNERS', a: ['XI', 27, 'OTVGN', 52], b: ['VOTING', 25, 'X', 72], hand: 'OIXTVGN', walk: ['TIGER', 'TGIER', 'TIRGE'] },
};

function board(stage, extra = null) {
  const cells = Array.from({ length: CELLS }, (_, c) => h('div.kz-cell', { class: CLS[BONUS[c]] || (c === CENTER ? 'center' : '') }, BONUS[c] ? h('small', BONUS[c] % 2 ? '×3' : '×2') : null));
  stage.replaceChildren(h('div.kz-board.film', cells), ...(extra ? [extra] : []));
  return cells;
}
const line = (text, c, d) => [...text].map((x, i) => [c + i * d, codes(x)[0]]);
async function write(cells, list, lang, ctx, { cls = '', gap = 170, note = 0 } = {}) {
  for (let i = 0; i < list.length; i++) {
    const [c, letter] = list[i];
    if (cells[c].querySelector('.kz-tile')) continue;
    await sleep(gap);
    if (!ctx.alive()) return;
    cells[c].append(tile(letter, lang, `fall ${cls}`)); play('gain', note + i);
  }
}
const forever = (ctx, ms, fn) => { (async () => { while (ctx.alive()) { await fn(); await sleep(ms); } })(); };
const plusAt = (stage, cell, text) => { const a = stage.getBoundingClientRect(); const b = cell.getBoundingClientRect(); const el = h('b.kz-pay', { style: { left: `${b.left - a.left + b.width / 2}px`, top: `${b.top - a.top}px` } }, text); stage.append(el); return el; };

function rules(lang) {
  const T = TEXT[lang]; const n = T.first.length; const start = CENTER - Math.floor(n / 2); const w1 = line(T.first, start, 1);
  const cross = line(T.cross, w1[n - 1][0] - SIZE * T.cross.indexOf(T.first[n - 1]), SIZE);
  return { id: 'rules', label: 'Rules', icon: 'book', more: 'The optimum', steps: [
    { title: 'Seven letters, one board', text: 'Lay a word across the middle. Then fill up to seven letters again and pass on.',
      show: (st, ctx) => forever(ctx, 2600, async () => { const cells = board(st); await write(cells, w1, lang, ctx, { cls: 'mine' }); }) },
    { title: 'Words hold hands', text: 'Every new word has to touch one that is already there. Whatever stands in a row must be a real word.',
      show: (st, ctx) => forever(ctx, 2600, async () => { const cells = board(st); for (const [c, x] of w1) cells[c].append(tile(x, lang)); await write(cells, cross, lang, ctx, { cls: 'mine' }); }) },
    { title: 'Rare letters pay more', text: 'The price of a letter is how seldom it turns up in everyday words. The two blanks can be any letter, but pay nothing.',
      show: (st) => { const list = [...new Set(bagOf(lang))].filter((t) => t !== BLANK).sort((a, b) => VALUE[lang][a] - VALUE[lang][b] || a - b); st.replaceChildren(h('div.kz-prices', [...list, BLANK].map((t, i) => { const el = tile(t, lang, 'fall'); el.style.animationDelay = `${i * 28}ms`; return el; }))); } },
    { title: 'Colored fields multiply', text: 'Round fields count for one letter, square fields for the whole word. They work once, for whoever gets there first.',
      show: (st, ctx) => forever(ctx, 2400, async () => {
        const cells = board(st); const word = line(T.triple, 8 * SIZE, 1);         // from the triple word field on
        await write(cells, word, lang, ctx, { cls: 'mine' }); if (!ctx.alive()) return;
        const sum = word.reduce((k, [c, x]) => k + VALUE[lang][x] * (BONUS[c] === 2 ? 2 : BONUS[c] === 3 ? 3 : 1), 0); const times = word.reduce((k, [c]) => k * (BONUS[c] === 4 ? 2 : BONUS[c] === 5 ? 3 : 1), 1);
        await sleep(300); if (ctx.alive()) { plusAt(st, cells[word[word.length - 1][0]], times > 1 ? `${sum} × ${times} = ${sum * times}` : `${sum}`); play('coin'); }
      }) },
    { title: 'All seven at once', text: `Get rid of your whole hand in one move and 40 points come on top. When Vera plays against herself, it happens in ${lang === 'de' ? 'two games out of five' : 'almost every second game'}.`,
      show: (st, ctx) => forever(ctx, 2600, async () => { const cells = board(st); const w = line(T.all, CENTER - 3, 1); await write(cells, w, lang, ctx, { cls: 'mine', gap: 120 }); await sleep(200); if (ctx.alive()) { plusAt(st, cells[CENTER], '+40'); play('star'); } }) },
    { title: 'The last letter', text: 'When the bag is empty and somebody lays their last letter, the game is over. What is left in your hand costs its points. So get rid of the hard ones in time!',
      show: (st, ctx) => forever(ctx, 2200, async () => {
        const left = codes(lang === 'de' ? 'NEQ' : 'TIQ').map((c) => tile(c, lang)); const sum = codes(lang === 'de' ? 'NEQ' : 'TIQ').reduce((k, c) => k + VALUE[lang][c], 0); const count = h('b', '');
        st.replaceChildren(h('div.kz-lastone', h('span', { html: face('hedgehog', 'glad', 92) }), h('p', 'Hilde is done!'), h('span.kz-hand.big', left), count));
        for (let i = 0, k = 0; i < left.length; i++) { await sleep(650); if (!ctx.alive()) return; left[i].classList.add('dead', 'hop'); k += VALUE[lang][codes(lang === 'de' ? 'NEQ' : 'TIQ')[i]]; count.textContent = `-${k}`; play('no'); }
        if (sum) await sleep(300);
      }) },
    { title: 'Tap a field, then letters', text: 'They run on by themselves. Tap the field again to turn the arrow. Or drag letters. You see the points at once, so just try things out.',
      show: (st, ctx) => forever(ctx, 1500, async () => {
        const cursor = h('div.kz-cursor.across'); const cells = board(st); st.firstChild.append(cursor); const at = (c) => { cursor.style.left = `${(c % SIZE) * (100 / SIZE)}%`; cursor.style.top = `${Math.floor(c / SIZE) * (100 / SIZE)}%`; };
        at(start); play('tap'); await sleep(800);
        for (const [c, x] of w1) { if (!ctx.alive()) return; cells[c].append(tile(x, lang, 'fall mine')); play('land'); at(Math.min(c + 1, start + n)); await sleep(380); }
        cursor.hidden = true; if (ctx.alive()) plusAt(st, cells[w1[n - 1][0]], '✓');
      }) },
  ] };
}

const chips = (text, lang, cls = '') => h('span.kz-hand', { class: cls }, codes(text).map((c) => tile(c, lang)));

function best(lang) {
  const T = TEXT[lang]; const w = LEAVES[lang];
  const long = { games: 3000, share: lang === 'de' ? 0.27 : 0.22 }; const keep = { games: 6000, share: lang === 'de' ? 0.61 : 0.6 };
  const vera = face('owl', 'think', 60); const pip = face('squirrel', 'glad', 60); const brack = face('otter', 'happy', 60);
  return { id: 'best', label: 'The optimum', icon: 'target', steps: [
    { title: 'Long words or good points?', text: 'Two computers know every word. One always lays the longest, the other the one that pays most. Place your bet!',
      show: race({ ask: 'Who wins more often?', a: { name: 'Longest word', html: pip }, b: { name: 'Most points', html: brack }, job: { game: 'kritzel', a: 'long+everyday', b: 'plain+everyday', lang }, games: 60, long, after: 'Short words on good fields are the better deal.' }) },
    { title: 'What stays in your hand', text: 'Your hand is part of the move. We played both words on, a thousand times each, and added up what the next two words brought.',
      show: choice({ ask: ['Your letters: ', chips(T.hand, lang)], max: 100, show: (v) => String(v), options: [T.a, T.b].map(([word, pts, rest, then]) => ({ el: chips(word, lang), name: `${pts} points`, note: `keeps ${[...rest].join(' ')}`, value: pts + then })),
        right: `${T.a[1] - T.b[1]} points less now, but the hard letters are gone. With the next two words it is ${T.b[1]} + ${T.b[3]} against ${T.a[1]} + ${T.a[3]}.`, on: () => discover('kz-keep') }) },
    { title: 'The price list in Vera\'s head', text: 'After thousands of games against itself, the computer looked back: which letters helped when they stayed? Green ones are worth keeping, red ones should go.',
      show: (st) => { const list = Array.from({ length: 30 }, (_, i) => i + 1).filter((t) => bagOf(lang).includes(t)).sort((a, b) => w.first[b] - w.first[a]); const top = Math.max(...list.map((t) => Math.abs(w.first[t])));
        st.replaceChildren(h('div.kz-worth', list.map((t) => h('div', tile(t, lang), h('span.kz-bar', h('i', { class: w.first[t] < 0 ? 'low' : '', style: { width: `${(50 * Math.abs(w.first[t])) / top}%` } })), h('b', `${w.first[t] > 0 ? '+' : ''}${Math.round(w.first[t])}`))))); } },
    { title: 'Points now plus letters for later', text: 'Vera adds both numbers for every word and takes the highest sum. That is the whole trick, and it is how strong players of nearly every game think.',
      show: race({ ask: 'How much does it help? Same dictionary, same luck.', a: { name: 'Points plus letters', html: vera }, b: { name: 'Points only', html: brack }, job: { game: 'kritzel', a: 'leaves+everyday', b: 'plain+everyday', lang }, games: 80, long: keep, after: 'Nothing else changed, only what she keeps.' }) },
    { title: 'How she finds every word', text: 'Seven letters make 13,699 rows, if you count the short ones. She never tries them all: she walks through the dictionary letter by letter and turns around at the first dead end.',
      show: (st, ctx) => { const rows = T.walk.map((x) => h('div.kz-walk')); st.replaceChildren(h('div.kz-maze', rows)); const [good] = T.walk;
        forever(ctx, 1600, async () => { for (const r of rows) r.replaceChildren(); for (let i = T.walk.length - 1; i >= 0; i--) { const word = T.walk[i]; for (let k = 0; k < word.length; k++) { if (!ctx.alive()) return; const ok = i === 0 || good.startsWith(word.slice(0, k + 1)); rows[i].append(tile(codes(word[k])[0], lang, `fall ${ok ? 'mine' : 'dead'}`)); play(ok ? 'gain' : 'no', k); await sleep(ok ? 260 : 700); if (!ok) { rows[i].append(h('span.end', icon('close'))); break; } } if (i === 0) rows[0].append(h('span.end.ok', icon('check'))); } }); } },
    { title: 'Now you', text: 'One board, one question: which word pays most? The computer has looked at all of them. You get as many tries as you like.',
      show: (st) => st.replaceChildren(h('div.kz-now', h('span', { html: face('owl', 'glad', 130) }), h('div.kz-stars', [1, 2, 3].map(() => h('i.on', icon('star')))))) },
  ], extra: { label: 'To the puzzles', on: () => go('/kritzel?go=puzzle') } };
}

export const letterName = (t) => (t === BLANK ? 'blank' : ABC[t]);
export function openGuideOf(lang, start = 'rules') {
  openGuide({ title: 'How to play Kritzel', tracks: [rules(lang), best(lang)], start, cls: 'kritzel' });
}

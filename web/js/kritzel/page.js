/* Kritzel's front door (#/kritzel). Our take on Scrabble. */

import { h, local } from '../dom.js';
import { makePage } from '../table/door.js';
import { WAYS, WORD_RIVALS } from './rivals.js';
import { WordTable, defaultLang, freshGame, puzzleGame, tile } from './table.js';
import { openGuideOf } from './tour.js';
import { codes, loadWords } from './words.js';

const langNow = () => local.get('lab.kritzel.opts', {}).lang || defaultLang();

/* The title on squared paper, with a word that crosses it. */
function scene(el, opts) {
  loadWords(opts.lang).catch(() => null);            // so that it is there when you sit down
  const across = codes('KRITZEL'); const down = codes(opts.lang === 'de' ? 'WORT' : 'WORD'); const at = [1, 2];
  const put = (c, x, y, i) => { const t = tile(c, opts.lang, 'fall'); t.style.gridArea = `${y + 1} / ${x + 1}`; t.style.animationDelay = `${i * 70}ms`; return t; };
  const seen = new Set(across.map((_, i) => `${i},2`));
  el.replaceChildren(h('div.kz-scene', across.map((c, i) => put(c, i, 2, i)), down.map((c, i) => [c, at[0], 2 - at[1] + i]).filter(([, x, y]) => !seen.has(`${x},${y}`)).map(([c, x, y], i) => put(c, x, y, 7 + i))));
}

const starsOf = (lang) => Object.entries(local.get('lab.kritzel.puzzles', {})).filter(([k]) => k.startsWith(lang));
export const KRITZEL = {
  id: 'kritzel', name: 'Kritzel', after: 'Our Scrabble',
  rivals: { ids: WORD_RIVALS, tag: (id) => WAYS[id].tag, max: 2, start: ['hilde'] },
  defaults: { lang: defaultLang() }, seg: [['lang', [['de', 'Deutsch'], ['en', 'English']]]],
  today: () => ({ lang: langNow() }),
  Table: WordTable, fresh: freshGame, scene, rules: (start) => openGuideOf(langNow(), start),
  puzzle: {
    Table: WordTable, make: async (k, opts) => puzzleGame(k, opts.lang, await loadWords(opts.lang)),
    next: (opts) => { const have = local.get('lab.kritzel.puzzles', {}); let k = 1; while ((have[`${opts.lang}${k}`] || 0) === 3) k += 1; return k; },
    done: (opts) => starsOf(opts.lang).reduce((k, [, v]) => k + v, 0),
  },
};
export const KritzelPage = makePage(KRITZEL);

/* The dictionary: a word graph made by scripts/build_words.py (the format is
 * described there). Letters are numbers: A = 1 ... Z = 26, Ä 27, Ö 28, Ü 29. */

export const ABC = ' ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ';
export const codes = (text) => [...text].map((c) => ABC.indexOf(c));
export const spell = (list) => list.map((c) => ABC[c & 31]).join('');

export const ENDS = 32;                    // bits of an edge
export const LAST = 64;

export class Words {
  constructor(buffer) { this.e = new Uint32Array(buffer); }

  /** The last edge of a word, 0 if it is none. */
  find(word) {
    const { e } = this;
    let node = 1; let end = 0;
    for (let i = 0; i < word.length; i++) {
      if (!node) return 0;
      let k = node;
      while ((e[k] & 31) !== word[i]) { if (e[k] & LAST) return 0; k += 1; }
      end = e[k]; node = end >>> 9;
    }
    return end & ENDS ? end : 0;
  }
  /** How common a word is: 3 everyday, 2 known, 1 in the dictionary, 0 no word. */
  level(word) { const e = this.find(word); return e ? (e >>> 7) & 3 || 1 : 0; }
  /** Swear words count when you lay them, but no computer does (scripts/quiet_words.txt). */
  quiet(word) { const e = this.find(word); return Boolean(e) && !((e >>> 7) & 3); }
}

const loaded = {};
/** The dictionary of a language, loaded once. */
export const loadWords = (lang) => (loaded[lang] ||= fetch(new URL(`../../assets/words-${lang}.bin`, import.meta.url))
  .then((r) => { if (!r.ok) throw new Error(`no dictionary (${r.status})`); return r.arrayBuffer(); })
  .then((b) => new Words(b))
  .catch((e) => { delete loaded[lang]; throw e; }));

/* Bot difficulty as one symbol, like an effort level: a hollow circle for
 * the weakest bot, then half, full, ringed and double-ringed.
 *
 * The level is the bot's rank by stars (ties keep list order), so two bots
 * of one game never share a symbol. */

import { h } from '../dom.js';

export const LEVELS = ['Low', 'Medium', 'High', 'Extra high', 'Max'];

/* Text forms, for places that only take text (a <select>). */
const GLYPHS = ['\u{25CB}', '\u{25D0}', '\u{25CF}', '\u{25C9}', '\u{29BF}'];

const SHAPES = [
  '<circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/>',
  '<circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/>'
    + '<path d="M10 4.5 A5.5 5.5 0 0 0 10 15.5 Z" fill="currentColor"/>',
  '<circle cx="10" cy="10" r="6.5" fill="currentColor"/>',
  '<circle cx="10" cy="10" r="4.5" fill="currentColor"/>'
    + '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  '<circle cx="10" cy="10" r="3.5" fill="currentColor"/>'
    + '<circle cx="10" cy="10" r="6.3" fill="none" stroke="currentColor" stroke-width="1.5"/>'
    + '<circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" stroke-width="1.3"/>',
];

/** Bots of a game detail, weakest first. */
export function botsByLevel(detail) {
  return detail.bots.map((b, i) => ({ b, i }))
    .sort((x, y) => (x.b.stars - y.b.stars) || (x.i - y.i))
    .map((x) => x.b)
    .slice(0, LEVELS.length);
}

/** 1-based level of a bot id (0 if the game has no such bot). */
export function botLevel(detail, botId) {
  return botsByLevel(detail).findIndex((b) => b.id === botId) + 1;
}

/** The level symbol as an inline SVG. */
export function levelIcon(level, size = 18) {
  const k = Math.max(1, Math.min(LEVELS.length, level)) - 1;
  return h('span.level', {
    role: 'img', 'aria-label': LEVELS[k], title: LEVELS[k],
    html: `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${SHAPES[k]}</svg>`,
  });
}

/** "<glyph> <name>", for text-only places. */
export function levelText(level) {
  const k = Math.max(1, Math.min(LEVELS.length, level)) - 1;
  return `${GLYPHS[k]} ${LEVELS[k]}`;
}

/** A row of level buttons, one per bot. onPick(botId). */
export function levelPicker(detail, current, onPick, size = 22) {
  return h('div.level-picker', { role: 'radiogroup' }, botsByLevel(detail).map((b, i) =>
    h('button.level-btn', {
      class: b.id === current ? 'on' : '', role: 'radio', 'aria-checked': String(b.id === current),
      title: `${LEVELS[i]}: ${b.desc || b.name}`, onclick: () => onPick(b.id),
    }, levelIcon(i + 1, size))));
}

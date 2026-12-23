/* Our own tables beside Kiesel: the poster on the home screen, and what our
 * computers found out about the best way to play. The home screen, the
 * history and the answer shelf read this list.
 *
 * The numbers in `answer` were measured by the scripts in scripts/
 * (kritzel_lab.mjs, bimmel_lab.mjs, stapel_lab.mjs); docs/tables.md has the
 * whole list. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { go } from '../router.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';
import { engine, wagon } from '../bimmel/art.js';
import { card, lanterns } from '../stapel/art.js';
import { gamesLog, savedGame } from '../table/stage.js';

/* 120 x 150, the important part between y = 15 and y = 135: the answer shelf
 * cuts a square out of it. */
const tile = (x, y, ch, n, own) => `<g transform="translate(${x} ${y})"><rect x="-13.500" y="-13.500" width="27" height="27" rx="6" fill="${own ? '#dda200' : '#e0c68f'}"/><rect x="-13.500" y="-13.500" width="27" height="24" rx="6" fill="${own ? '#ffd95e' : '#fff3d3'}"/><text x="-1" y="6" text-anchor="middle" font-size="19" font-weight="800" fill="#3a2a1c" font-family="Bricolage, sans-serif">${ch}</text><text x="11" y="8.500" text-anchor="end" font-size="6.500" font-weight="700" fill="#3a2a1c" font-family="Inter, sans-serif">${n}</text></g>`;
const cells = () => { let out = ''; for (let r = -3; r <= 3; r++) for (let c = -2; c <= 2; c++) { const k = Math.abs(r) + Math.abs(c); const tone = k === 5 ? '#e2453c' : k === 3 && r % 2 ? '#2f86e0' : k === 4 && c === 0 ? '#3c9d57' : '#fff'; out += `<rect x="${60 + c * 29 - 13.5}" y="${75 + r * 29 - 13.5}" width="27" height="27" rx="6" fill="${tone}" opacity="${tone === '#fff' ? 0.24 : 0.72}"/>`; } return out; };
const city = (x, y, c) => `<circle cx="${x}" cy="${y}" r="9" fill="#fff"/><circle cx="${x}" cy="${y}" r="5.600" fill="${c}"/>`;
const pine = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 -20 L11 -3 H-11Z M0 -11 L14 8 H-14Z" fill="#5fa35a"/><rect x="-2.500" y="8" width="5" height="7" fill="#8a6846"/></g>`;
const held = (c, x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r}) translate(-26 -36.500)">${card(c, 52)}</g>`;

export const POSTER = {
  kritzel: ['#ffb184', '#ec6a4c', () => `${cells()}${tile(31, 75, 'F', 4)}${tile(60, 75, 'U', 2, true)}${tile(89, 75, 'N', 1)}${tile(60, 46, 'S', 1, true)}${tile(60, 104, 'N', 1, true)}`],
  bimmel: ['#7fcdea', '#93c67f', () => `<path d="M0 62Q30 40 62 52T120 38V150H0Z" fill="#a6d38f"/><path d="M0 100Q40 82 74 98T120 92V150H0Z" fill="#8cc479"/>${pine(97, 62, 0.95)}${pine(20, 74, 0.8)}${pine(104, 128, 1.05)}${pine(33, 132, 0.7)}<g fill="none"><path d="M-10 109H130" stroke="#8a6846" stroke-width="9" stroke-dasharray="4 7"/><path d="M-10 107H130" stroke="#5b616e" stroke-width="3"/></g>${city(15, 45, '#e2453c')}${city(56, 27, '#e2453c')}${city(104, 32, '#2f86e0')}<path d="M25 41L46 31" stroke="#e2453c" stroke-width="7" stroke-linecap="round" stroke-dasharray="6 11"/><path d="M66 28L94 31" stroke="#2f86e0" stroke-width="7" stroke-linecap="round" stroke-dasharray="7 11"/><g transform="translate(20 91) scale(1.180)">${wagon(44, '#e2453c')}</g><g transform="translate(83 91.500) scale(1.320)">${engine('#ffc933', true)}</g><g fill="#fff"><circle cx="94" cy="58" r="5" opacity=".95"/><circle cx="83" cy="52" r="7" opacity=".9"/><circle cx="69" cy="49" r="4.500" opacity=".8"/></g>`],
  stapel: ['#6f57c4', '#2c245c', () => `<svg x="-10" y="6" width="140" height="22" viewBox="0 0 400 58" overflow="visible">${lanterns(400, 5)}</svg>${held('castle', 30, 80, -15)}${held('vera', 90, 80, 15)}${held('gold', 60, 75, 0)}`],
};
const art = (id, box) => { const [a, b, draw] = POSTER[id]; return `<svg viewBox="${box}" aria-hidden="true"><defs><linearGradient id="po-${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="120" height="150" fill="url(#po-${id})"/>${draw()}</svg>`; };
export const poster = (id) => art(id, '0 0 120 150');
export const stamp = (id) => art(id, '0 15 120 120');

export const OURS = [
  { id: 'kritzel', name: 'Kritzel', after: 'Our Scrabble', tagline: 'Seven letters, one board', solution: { way: 'machine', ask: 'Which word should I lay?',
    answer: 'Not the longest one: it wins only one game in four against the word that pays most. And even that is not the best. Add what the letters left in your hand are worth, and you win 60 of 100 against points alone.' } },
  { id: 'bimmel', name: 'Bimmel', after: 'Our Ticket to Ride', tagline: 'Wagons across the map', solution: { way: 'open', ask: 'The shortest way, or long lines?',
    answer: 'Long lines, but planned together: one net for all your tickets, with detours where a line is long. Taking the shortest ways wins only one game in three against that, and so does asking for new tickets again and again.' } },
  { id: 'stapel', name: 'Stapel', after: 'Our Dominion', tagline: 'A deck that grows with you', solution: { way: 'open', ask: 'How many helpers does a good deck need?',
    answer: 'Few. Buying every helper once wins only 28 of 100 games against someone who buys just money and castles. Our short list, Gold first and then a few helpers that never cost you a turn, wins 87. And houses wait until half of the castles are gone.' } },
];

/** Three posters: tap one and you sit at the table, in the middle of your game if there is one. */
export function posters() {
  return h('div.posters', OURS.map((g) => {
    const old = savedGame(g.id); const won = gamesLog(g.id).filter((x) => x.won).length;
    return h('button.poster', { title: g.tagline, dataset: { game: g.id }, onclick: () => { play('pop'); knock(); go(`/${g.id}${old ? '?go=on' : ''}`); } },
      h('span.poster-pic', { html: poster(g.id) }), h('b', g.name), h('small', g.after),
      old ? h('i.poster-flag', 'Your turn') : won ? h('i.poster-flag.won', icon('trophy'), String(won)) : local.get(`lab.${g.id}.opts`) || gamesLog(g.id).length ? null : h('i.poster-flag', 'New'));
  }));
}

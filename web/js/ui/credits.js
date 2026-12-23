/* What we borrowed, and from whom. Opened from the settings. The sentences of
 * Tatoeba ask for their name and license to be shown (CC BY). */

import { h } from '../dom.js';
import { closeModal, modal } from './shell.js';

const a = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export function openCredits() {
  modal(h('div.credits',
    h('h2', 'Thank you'),
    h('h4', 'For the ideas'),
    h('p', 'Kiesel, Kritzel, Bimmel and Stapel are our own take, with our own names, cards and drawings. The ideas come from Catan by Klaus Teuber, Scrabble by Alfred Butts, Ticket to Ride by Alan R. Moon and Dominion by Donald X. Vaccarino. If you like ours, play the originals with your friends.'),
    h('h4', 'For the words'),
    h('p', 'German: ', a('https://github.com/enz/german-wordlist', 'german-wordlist'), ' (public domain, CC0). English: ENABLE (public domain). Which words people really use: counted in the sentences of ', a('https://tatoeba.org', 'Tatoeba'), ' (', a('https://creativecommons.org/licenses/by/2.0/fr/', 'CC BY 2.0 FR'), ').'),
    h('h4', 'For the looks'),
    h('p', 'Icons by ', a('https://lucide.dev', 'Lucide'), '. The fonts Bricolage Grotesque, Inter, JetBrains Mono and Caveat. Formulas by KaTeX.'),
    h('div.sec-btns', h('button.toy-link', { onclick: () => closeModal() }, 'Close'))));
}

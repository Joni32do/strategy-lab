/* Everything you see in Stapel, drawn as SVG strings. A card is a 100 x 140
 * box, its picture a 100 x 84 box, the little signs 20 x 20. Six of the
 * twelve helpers are the islanders of Kiesel in person. */

import { face, magpie } from '../kiesel/art.js';
import { CARDS } from './cards.js';

const TONE = {
  penny: '#ffdcc0', silver: '#dfe6ee', gold: '#ffe9a3', hut: '#d4efbf', house: '#bfe6a8', castle: '#a5d98c', nettle: '#d9cdea',
  broom: '#ffe9bd', umbrella: '#cfe9fb', pip: '#ffdfb4', bench: '#f1dcc4', hilde: '#ecd8ff', rocco: '#f8cfd2', lumi: '#ffd8f1', tinker: '#d6ebe3', brack: '#bff0de', fair: '#ffd9cf', vera: '#d4dbfb', magpie: '#d2e4f7',
};
const coin = (x, y, r, [fill, rim, light], n) => `<circle cx="${x}" cy="${y + r * 0.14}" r="${r}" fill="${rim}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${x}" cy="${y}" r="${r * 0.76}" fill="none" stroke="${light}" stroke-width="${r * 0.11}"/>${n ? `<text x="${x}" y="${y + r * 0.4}" text-anchor="middle" font-size="${r * 1.12}" font-weight="800" fill="#4a2f12" font-family="Bricolage, sans-serif">${n}</text>` : ''}`;
const COPPER = ['#e59a5f', '#a8602c', '#ffcfa3']; const SILVER = ['#c3cedb', '#7e8ea2', '#f6fafd']; const GOLD = ['#ffc933', '#c98a00', '#fff0b0'];
const ground = (rx = 30, y = 77) => `<ellipse cx="50" cy="${y}" rx="${rx}" ry="5" fill="#2b2447" opacity=".16"/>`;
const person = (kind, mood) => face(kind, mood, 80).replace('<svg ', '<svg x="10" y="2" ');
const tower = (x, w, top, c = '#e8e2f2', d = '#b9aed0') => `<path d="M${x} 76V${top}h${w}v${76 - top}Z" fill="${c}"/><path d="M${x + w * 0.62} 76V${top}h${w * 0.38}v${76 - top}Z" fill="${d}" opacity=".55"/><path d="M${x - 2} ${top + 1}v-8h${w * 0.27}v4h${w * 0.2}v-4h${w * 0.27}v4h${w * 0.2}v-4h${w * 0.27}v8Z" fill="${c}"/>`;
const flag = (x, y, c) => `<path d="M${x} ${y}v-14" stroke="#5a4b7a" stroke-width="2.200" stroke-linecap="round"/><path d="M${x} ${y - 14}l12 4-12 5Z" fill="${c}"/>`;
const PIC = {
  penny: ground(24) + coin(50, 43, 28, COPPER, 1),
  silver: ground(32) + coin(37, 37, 23, SILVER) + coin(59, 47, 26, SILVER, 2),
  gold: ground(36) + coin(31, 47, 20, GOLD) + coin(69, 45, 20, GOLD) + coin(50, 39, 28, GOLD, 3),
  hut: `${ground(30)}<path d="M28 76V48l22-19 22 19v28Z" fill="#fff6e2"/><path d="M50 29 72 48v28H58Z" fill="#e6d3ac"/><path d="M18 52 50 20l32 32-6 6-26-25-26 25Z" fill="#d9713f"/><path d="M43 76V60q7-8 14 0v16Z" fill="#7d5638"/>`,
  house: `${ground(38)}<rect x="60" y="14" width="9" height="20" fill="#9a5a3c"/><path d="M20 76V42l30-22 30 22v34Z" fill="#fff6e2"/><path d="M50 20 80 42v34H62Z" fill="#e6d3ac"/><path d="M9 45 50 11l41 34-6 7-35-29-35 29Z" fill="#c4483a"/><path d="M41 76V55h18v21Z" fill="#7d5638"/><circle cx="55" cy="66" r="1.800" fill="#ffd43b"/><g fill="#7cc0f5" stroke="#fff" stroke-width="2.500"><rect x="25" y="50" width="11" height="12"/><rect x="64" y="50" width="11" height="12"/></g>`,
  castle: `${ground(44)}${flag(24, 22, '#e2453c')}${flag(76, 22, '#1355b8')}${flag(50, 14, '#ffc933')}${tower(15, 18, 30)}${tower(67, 18, 30)}<path d="M30 76V42h40v34Z" fill="#d8cfe8"/><path d="M29 43v-7h8v4h7v-4h12v4h7v-4h8v7Z" fill="#d8cfe8"/>${tower(41, 18, 22, '#f5f1fb')}<path d="M42 76V62q8-9 16 0v14Z" fill="#5a4b7a"/><g fill="#5a4b7a"><rect x="21" y="42" width="5" height="9" rx="2.500"/><rect x="74" y="42" width="5" height="9" rx="2.500"/><rect x="47.500" y="33" width="5" height="9" rx="2.500"/></g>`,
  nettle: `${ground(22)}<path d="M50 76Q48 50 50 22" stroke="#3f8a3a" stroke-width="5" fill="none" stroke-linecap="round"/><g fill="#5cae4b" stroke="#3f8a3a" stroke-width="1.600" stroke-linejoin="round"><path d="M50 62 38 64l-2-5-7 1-1-6-7-2 6-5 1-5 7 2 4-3Z"/><path d="M50 58 62 60l2-5 7 1 1-6 7-2-6-5-1-5-7 2-4-3Z"/><path d="M50 34 36 36l-1-5-7-2 5-5 1-5 7 2 3-4 6 8Z"/><path d="M50 32 64 34l1-5 7-2-5-5-1-5-7 2-3-4-6 8Z"/></g><circle cx="50" cy="38" r="12" fill="#7bc463"/><circle cx="45.500" cy="38" r="2.200" fill="#23303f"/><circle cx="54.500" cy="38" r="2.200" fill="#23303f"/><path d="M41 32l7 3M59 32l-7 3M46 45q4-4 8 0" stroke="#23303f" stroke-width="2.200" fill="none" stroke-linecap="round"/>`,
  broom: `${ground(32)}<path d="M72 8 47 48" stroke="#a86c33" stroke-width="6" stroke-linecap="round"/><path d="M39 43 56 54 50 62 33 50Z" fill="#e2453c"/><path d="M33 50 50 62 41 78 14 74Q17 58 33 50Z" fill="#f0b93f"/><path d="M36 54 22 74M42 58 31 76M47 61 39 77" stroke="#c98a1a" stroke-width="2.400" stroke-linecap="round"/><g fill="#fff"><circle cx="70" cy="70" r="6"/><circle cx="80" cy="64" r="4.500"/><circle cx="61" cy="73" r="4"/></g>`,
  umbrella: `<g stroke="#5fa8dd" stroke-width="3.400" stroke-linecap="round"><path d="M14 14l-3 8M34 6l-3 8M72 6l-3 8M91 16l-3 8M9 52l-3 8M94 50l-3 8"/></g><path d="M50 20V68q0 8 8 8t8-7" stroke="#7d5638" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M12 48Q14 14 50 14T88 48Q82 41 75 48 68 41 62.500 48 56 41 50 48 44 41 37.500 48 31 41 25 48 18 41 12 48Z" fill="#e2453c"/><path d="M37.500 48Q38 24 50 14 62 24 62.500 48 56 41 50 48 44 41 37.500 48Z" fill="#ff8a73"/><circle cx="50" cy="13" r="3.500" fill="#7d5638"/>`,
  bench: `${ground(40)}<g fill="#8d5a33"><rect x="18" y="56" width="8" height="21" rx="2"/><rect x="74" y="56" width="8" height="21" rx="2"/></g><rect x="10" y="48" width="80" height="11" rx="4" fill="#c9884c"/><rect x="10" y="48" width="80" height="4" rx="2" fill="#e2a76c"/><path d="M58 45 78 17" stroke="#8d5a33" stroke-width="5.500" stroke-linecap="round"/><path d="M66 11 86 25l-6 9-20-14Z" fill="#76859d"/><path d="M18 46l6-26 9 2-4 24Z" fill="#b9c4d2"/><path d="M22 20h13l1-9H23Z" fill="#e2453c"/><path d="M41 47q2-8 8-8t7 8Z" fill="#ffe0a8"/>`,
  tinker: `${ground(30)}<g transform="translate(43 42)"><path d="M-5-32h10l2 7 7 3 6-4 7 7-4 6 3 7 7 2v10l-7 2-3 7 4 6-7 7-6-4-7 3-2 7H-5l-2-7-7-3-6 4-7-7 4-6-3-7-7-2v-10l7-2 3-7-4-6 7-7 6 4 7-3Z" transform="scale(.82)" fill="#2e9a86"/><circle r="11" fill="#d6ebe3"/></g><path d="M88 14q-10-6-16 2-3 5-1 10L46 57q-6 7 0 12t12-1l24-32q8 1 12-6 3-6-1-12l-8 9-7-5Z" fill="#ffc933" stroke="#c98a00" stroke-width="2"/>`,
  fair: `${ground(40)}<path d="M22 76V44h56v32Z" fill="#fff"/><path d="M22 76V44h11v32ZM44 76V44h12v32ZM67 76V44h11v32Z" fill="#ff8a73"/><path d="M12 46 50 14 88 46Z" fill="#fff"/><path d="M12 46 50 14 31 46ZM50 14 44 46h12ZM50 14 88 46H69Z" fill="#e2453c"/><path d="M12 46a6.300 6 0 0 0 12.600 0 6.300 6 0 0 0 12.700 0 6.300 6 0 0 0 12.700 0 6.300 6 0 0 0 12.700 0 6.300 6 0 0 0 12.700 0 6.300 6 0 0 0 12.600 0Z" fill="#ffc933"/>${flag(50, 15, '#1355b8')}<path d="M43 76V60q7-7 14 0v16Z" fill="#5a4b7a"/>`,
  magpie: `<g transform="translate(45 42) scale(1)">${magpie()}</g>`,
  hilde: person('hedgehog', 'happy'), pip: person('squirrel', 'happy'), brack: person('otter', 'happy'), rocco: person('boar', 'smug'), vera: person('owl', 'calm'), lumi: person('firefly', 'happy'),
};
/** Only the picture of a card. */
export const pic = (c, w = 60) => `<svg class="st-pic" viewBox="0 0 100 84" width="${w}" height="${Math.round(w * 0.84)}" aria-hidden="true">${PIC[c]}</svg>`;
export const tone = (c) => TONE[c];

/* What a card gives, as little signs: a card, one more helper, one more
 * thing to buy, a coin; and a sign for everything special. */
const SIGN = {
  card: '<rect x="4" y="1.500" width="12" height="17" rx="2.600" fill="#7a5cd6"/><rect x="6.300" y="3.800" width="7.400" height="12.400" rx="1.400" fill="none" stroke="#fff" stroke-width="1.300"/>',
  play: '<circle cx="10" cy="10" r="9" fill="#f0761f"/><path d="M7.500 5.500v9l7-4.500Z" fill="#fff"/>',
  bag: '<path d="M3.500 7h13l1.300 11.500H2.200Z" fill="#1f8fd1"/><path d="M6.700 9V6a3.300 3.300 0 0 1 6.600 0v3" fill="none" stroke="#0f5e90" stroke-width="1.900" stroke-linecap="round"/>',
  coin: '<circle cx="10" cy="10.800" r="8.600" fill="#c98a00"/><circle cx="10" cy="9.600" r="8.600" fill="#ffc933"/><circle cx="10" cy="9.600" r="5.700" fill="none" stroke="#fff0b0" stroke-width="1.700"/>',
  bin: '<path d="M4 6.500h12L15 18.500H5Z" fill="#e2453c"/><path d="M2.700 4.300h14.600M8 2h4" stroke="#a81a32" stroke-width="2.200" stroke-linecap="round"/><path d="M8.300 9.500v6M11.700 9.500v6" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/>',
  gift: '<rect x="2.500" y="8" width="15" height="10.500" rx="1.500" fill="#1fa37b"/><rect x="1.500" y="5" width="17" height="4.500" rx="1.300" fill="#27c497"/><path d="M10 5v13.500" stroke="#fff" stroke-width="2.200"/><path d="M10 5Q4 4 5.500 1.500T10 5q3-5.500 4.500-3.500T10 5Z" fill="none" stroke="#fff" stroke-width="1.500"/>',
  two: '<circle cx="10" cy="10" r="9" fill="#e23ba0"/><text x="10" y="14.200" text-anchor="middle" font-size="11.500" font-weight="800" fill="#fff" font-family="Bricolage, sans-serif">x2</text>',
  up: '<circle cx="10" cy="10" r="9" fill="#2e9a86"/><path d="M10 15V5.500M5.700 9.500 10 5l4.300 4.500" stroke="#fff" stroke-width="2.300" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  shield: '<path d="M10 1 17.500 3.500V10q0 6-7.500 9-7.500-3-7.500-9V3.500Z" fill="#1f8fd1"/><path d="M6.500 9.800 9 12.500l4.800-5.500" stroke="#fff" stroke-width="2.200" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  tax: '<circle cx="10" cy="10" r="9" fill="#a81a32"/><text x="10" y="14.400" text-anchor="middle" font-size="12" font-weight="800" fill="#fff" font-family="Bricolage, sans-serif">3</text>',
  leaf: '<path d="M10 19Q9 12 10 6" stroke="#3f8a3a" stroke-width="2" stroke-linecap="round"/><path d="M10 15 3 13l1.500-3L2 7.500l4-.8L7 3l3 3 3-3 1 3.700 4 .8L15.500 10l1.500 3Z" fill="#5cae4b" stroke="#3f8a3a" stroke-width="1"/>',
  star: '<path d="m10 1.300 2.600 5.700 6.200.7-4.600 4.200 1.300 6.100L10 14.900 4.500 18l1.300-6.100L1.200 7.700l6.200-.7Z" fill="#3c9d57"/>',
};
export const sign = (k, size = 20) => `<svg class="st-sign" viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${SIGN[k]}</svg>`;
const SPECIAL = { sweep: 'bin', make: 'gift', swap: 'up', twice: 'two', tax: 'tax', nettles: 'leaf' };
/** [[number or '', sign], ...] */
export function gives(c) {
  const x = CARDS[c]; const out = [];
  if (x.kind === 'money') return [[x.coins, 'coin']];
  if (x.points) return [[x.points, 'star']];
  if (x.cards) out.push([x.cards, 'card']);
  if (x.acts) out.push([x.acts, 'play']);
  if (x.buys) out.push([x.buys, 'bag']);
  if (x.coins) out.push([x.coins, 'coin']);
  if (x.then) out.push(['', SPECIAL[x.then]]);
  if (x.guard) out.push(['', 'shield']);
  return out;
}
/* The signs in one line around x = 50. */
function signs(c, y, k = 1) {
  const list = gives(c); const wide = ([n]) => (n === '' ? 21 : list.length > 3 ? 29 : 33) * k; let x = 50 - list.reduce((a, b) => a + wide(b), 0) / 2; let out = '';
  for (const e of list) {
    const [n, s] = e;
    if (n !== '') out += `<text x="${x + 11.500 * k}" y="${y + 5.500 * k}" text-anchor="end" font-size="${16.500 * k}" font-weight="800" fill="#2b2447" font-family="Bricolage, sans-serif">${n}</text>`;
    out += `<svg x="${x + (n === '' ? 1.500 : 13) * k}" y="${y - 9 * k}" width="${18 * k}" height="${18 * k}" viewBox="0 0 20 20">${SIGN[s]}</svg>`;
    x += wide(e);
  }
  return out;
}

/** A whole card from the front. */
export function card(c, w = 78) {
  const x = CARDS[c]; const n = gives(c).length; const k = n > 3 ? 0.8 : n > 2 ? 0.9 : 1.06;
  return `<svg class="st-card" viewBox="0 0 100 140" width="${w}" height="${Math.round(w * 1.4)}" aria-hidden="true"><rect x="1.500" y="1.500" width="97" height="137" rx="15" fill="#fffdf6" stroke="#2b2447" stroke-opacity=".3" stroke-width="3"/><rect x="7" y="7" width="86" height="80" rx="10" fill="${TONE[c]}"/><svg x="8" y="11" width="84" height="71" viewBox="0 0 100 84">${PIC[c]}</svg><text x="50" y="104.500" text-anchor="middle" font-size="${x.name.length > 8 ? 14 : 16}" font-weight="800" fill="#2b2447" font-family="Bricolage, sans-serif">${x.name}</text>${signs(c, 121, k)}</svg>`;
}
/** A card from the back. */
export const back = (w = 78) => `<svg class="st-card" viewBox="0 0 100 140" width="${w}" height="${Math.round(w * 1.4)}" aria-hidden="true"><rect x="1.500" y="1.500" width="97" height="137" rx="15" fill="#fffdf6" stroke="#2b2447" stroke-opacity=".3" stroke-width="3"/><rect x="8" y="8" width="84" height="124" rx="10" fill="#7a5cd6"/><g fill="none" stroke="#9d86ea" stroke-width="5"><path d="M8 40 40 8M8 72 72 8M8 104 92 20M22 122 92 52M54 132l38-38"/></g><circle cx="50" cy="70" r="23" fill="#fffdf6"/><g transform="translate(50 70)"><rect x="-13" y="-15" width="19" height="26" rx="3.500" fill="#ffc933" transform="rotate(-14)"/><rect x="-7" y="-12" width="19" height="26" rx="3.500" fill="#f0761f" stroke="#fffdf6" stroke-width="2" transform="rotate(8)"/></g></svg>`;

/** A string of lanterns, w units wide. */
export function lanterns(w = 400, n = 8) {
  const y = (t) => 5 + 74 * t * (1 - t); let out = `<path d="${Array.from({ length: 25 }, (_, i) => `${i ? 'L' : 'M'}${((w * i) / 24).toFixed(1)} ${y(i / 24).toFixed(1)}`).join('')}" stroke="#1d1743" stroke-width="2" fill="none"/>`;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const c = ['#ffc933', '#ff8a73', '#7fe0c3', '#ff9fd6'][i % 4]; out += `<g transform="translate(${(w * t).toFixed(1)} ${y(t).toFixed(1)})"><circle cy="12" r="22" fill="${c}" opacity=".17"/><rect x="-3.500" y="-1" width="7" height="4" fill="#1d1743"/><ellipse cy="11" rx="8.500" ry="9.500" fill="${c}"/><ellipse cx="-2.500" cy="9" rx="2.400" ry="5" fill="#fff" opacity=".55"/></g>`; }
  return `<svg class="st-lanterns" viewBox="0 0 ${w} 58" preserveAspectRatio="xMidYMin meet" aria-hidden="true">${out}</svg>`;
}

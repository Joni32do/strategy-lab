/* Everything you see on Kiesel, drawn as SVG strings: land, houses, the
 * magpie, resource icons, cards and the islanders with their moods.
 *
 * The board uses 100 units per hex radius. Icons use a 40 x 40 box, faces
 * a 100 x 100 box. */

/* ------------------------------------------------------------------- colors */
export const LAND = [
  { top: '#58a95c', side: '#37743f', ink: '#2f6b3c' },      // wood
  { top: '#df8357', side: '#a4512f', ink: '#a94f2d' },      // clay
  { top: '#a9d873', side: '#74a344', ink: '#7fb04c' },      // wool
  { top: '#f6cb52', side: '#c3922a', ink: '#d79f2b' },      // grain
  { top: '#aab7c9', side: '#74829a', ink: '#76859d' },      // ore
];
export const BEACH = { top: '#f0e0b4', side: '#c9b27c', ink: '#cdb98a' };
export const RES_COLOR = ['#3f9150', '#cf6a3e', '#7db83f', '#e3a81c', '#73839c'];
/* House colors. Chosen by search so that any two stay apart for red-green
 * blind players too (worst pair: deltaE 11.7 in OKLab x 100). */
export const YOU = '#1355b8';
export const SEAT_COLOR = {
  you: YOU, hilde: '#b340ff', pip: '#ffb320', brack: '#0bab75', rocco: '#a81a32', vera: '#191c2c', lumi: '#ff93e2',
};

/* A steady pseudo-random number per tile, so trees do not jump around. */
const wobble = (seed) => { let a = (seed * 2654435761) >>> 0; return () => { a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return (a % 1000) / 1000; }; };
const n1 = (x) => Math.round(x * 10) / 10;

/* --------------------------------------------------------------------- land */
const HEX = (r) => Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i;
  return `${n1(r * Math.cos(a))},${n1(r * Math.sin(a))}`;
}).join(' ');
export const hexPoints = HEX;

const pine = (x, y, k, dark) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(k)})">
  <ellipse cx="0" cy="15" rx="12" ry="3.5" fill="#1d4a2c" opacity=".28"/>
  <rect x="-2.6" y="6" width="5.2" height="9" rx="1.6" fill="#7a4e2d"/>
  <path d="M0-24 L13 -4 Q0 1 -13 -4Z" fill="${dark ? '#2f7d46' : '#3d9455'}"/>
  <path d="M0-14 L16 8 Q0 14 -16 8Z" fill="${dark ? '#286e3d' : '#35854b'}"/>
  <path d="M0-24 L4 -17 Q0 -14 -5 -16Z" fill="#8fd08a" opacity=".55"/></g>`;
const round = (x, y, k) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(k)})">
  <ellipse cx="0" cy="15" rx="11" ry="3.4" fill="#1d4a2c" opacity=".28"/>
  <rect x="-2.4" y="4" width="4.8" height="11" rx="1.6" fill="#7a4e2d"/>
  <circle cx="0" cy="-5" r="13" fill="#4fa757"/><circle cx="-4" cy="-9" r="6.5" fill="#79c473" opacity=".8"/></g>`;
const lamb = (x, y, k, flip) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -k : k} ${k})">
  <ellipse cx="0" cy="11" rx="15" ry="3.4" fill="#4d7a25" opacity=".3"/>
  <path d="M-7 5v6M-2 6v6M4 6v6M8 5v6" stroke="#4a4038" stroke-width="2.6" stroke-linecap="round"/>
  <g fill="#fffdf6"><circle cx="-8" cy="0" r="7"/><circle cx="0" cy="-3.5" r="8.4"/><circle cx="8" cy="0" r="6.6"/><rect x="-10" y="-1" width="20" height="8.4" rx="4"/></g>
  <ellipse cx="13.5" cy="-3.5" rx="5" ry="6" fill="#4a4038"/><circle cx="15" cy="-5" r="1.1" fill="#fff"/><ellipse cx="9.6" cy="-6.6" rx="3" ry="1.7" fill="#4a4038"/></g>`;
const tuft = (x, y, c) => `<path d="M${n1(x - 5)} ${n1(y)}q1.4-6 0-9M${n1(x)} ${n1(y)}v-11M${n1(x + 5)} ${n1(y)}q-1.4-6 0-9" stroke="${c}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
const ear = (x, y, k, lean) => `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(lean)}) scale(${n1(k)})">
  <path d="M0 16V-6" stroke="#b97f17" stroke-width="2.6" stroke-linecap="round"/>
  <g fill="#fff0b8" stroke="#c98f1d" stroke-width="1"><ellipse cx="0" cy="-16" rx="3" ry="5"/><ellipse cx="-4" cy="-10" rx="2.7" ry="4.6" transform="rotate(-24 -4 -10)"/><ellipse cx="4" cy="-10" rx="2.7" ry="4.6" transform="rotate(24 4 -10)"/><ellipse cx="-4" cy="-3" rx="2.7" ry="4.6" transform="rotate(-24 -4 -3)"/><ellipse cx="4" cy="-3" rx="2.7" ry="4.6" transform="rotate(24 4 -3)"/></g></g>`;
const peak = (x, y, w, t) => `<g transform="translate(${n1(x)} ${n1(y)})">
  <path d="M${-w} 0 L${n1(-w * 0.12)} ${-t} L0 ${n1(-t * 0.96)} L${w} 0Z" fill="#8391a8"/>
  <path d="M0 ${n1(-t * 0.96)} L${w} 0 L${n1(w * 0.1)} 0 L${n1(-w * 0.05)} ${n1(-t * 0.4)}Z" fill="#67758d"/>
  <path d="M${n1(-w * 0.38)} ${n1(-t * 0.7)} L${n1(-w * 0.12)} ${-t} L0 ${n1(-t * 0.96)} L${n1(w * 0.34)} ${n1(-t * 0.66)} L${n1(w * 0.12)} ${n1(-t * 0.6)} L${n1(-w * 0.05)} ${n1(-t * 0.7)} L${n1(-w * 0.2)} ${n1(-t * 0.58)}Z" fill="#fff"/></g>`;
const brick = (x, y) => `<g transform="translate(${n1(x)} ${n1(y)})"><g fill="#b9532f" stroke="#8c3a1d" stroke-width="1.4"><rect x="-13" y="2" width="12" height="7" rx="1.6"/><rect x="1" y="2" width="12" height="7" rx="1.6"/><rect x="-6" y="-6" width="12" height="7" rx="1.6"/></g><rect x="-4.5" y="-5" width="6" height="1.8" rx=".9" fill="#f0a27e"/></g>`;
const stone = (x, y, a, b, c, rot) => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(a)}" ry="${n1(b)}" fill="${c}" transform="rotate(${n1(rot)} ${n1(x)} ${n1(y)})"/>`;

const MOTIF = [
  (r) => [[-50, -30], [-26, -54], [2, -46], [29, -57], [53, -31], [-69, 4], [70, 6], [-44, 52], [46, 54]]
    .map(([x, y], i) => ((i + Math.floor(r() * 2)) % 3 ? pine : round)(x + r() * 6 - 3, y + r() * 5 - 2, 0.86 + r() * 0.3, i % 2)).join(''),
  (r) => `<path d="M-58 -26 Q-30 -66 6 -58 Q46 -56 60 -24 Q34 -8 0 -14 Q-32 -8 -58 -26Z" fill="#c4663c"/>
    <path d="M-44 -29 Q-22 -56 6 -50 Q38 -48 47 -27 Q26 -17 0 -21 Q-24 -16 -44 -29Z" fill="#ab5230"/>
    <path d="M-28 -32 Q-12 -46 6 -42 Q26 -40 33 -29 Q16 -25 0 -28 Q-14 -24 -28 -32Z" fill="#8f3f22"/>
    <path d="M-56 -28 Q-30 -64 4 -57" stroke="#f3ab86" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
    ${brick(-55, 34 + r() * 5)}${brick(57, 30 + r() * 6)}${r() > 0.4 ? brick(-34, 62) : ''}`,
  (r) => `<path d="M-74 -14 Q-40 -42 -4 -24 T72 -20 L52 -70 H-52Z" fill="#bce687" opacity=".75"/>
    ${tuft(-60, 12, '#6f9f3e')}${tuft(62, 16, '#6f9f3e')}${tuft(-38, 66, '#6f9f3e')}${tuft(26, -58, '#7fb04c')}
    ${lamb(-28 + r() * 8, -44, 1.15, r() > 0.5)}${lamb(36 - r() * 6, -34, 0.95, r() > 0.5)}${lamb(50, 52, 0.85, true)}`,
  (r) => `<path d="M-76 -10 L-46 -72 H46 L76 -10 Q0 -34 -76 -10Z" fill="#f9d978" opacity=".8"/>
    ${[-54, -36, -18, 0, 18, 36, 54].map((x, i) => ear(x + r() * 4 - 2, -36 - (i % 2) * 9, 0.96 + r() * 0.2, r() * 14 - 7)).join('')}
    ${[-62, 62].map((x) => ear(x, 26, 0.86, r() * 16 - 8)).join('')}${[-42, 42].map((x) => ear(x, 58, 0.78, r() * 16 - 8)).join('')}`,
  (r) => `${peak(-34, -14, 34, 46 + r() * 8)}${peak(34, -12, 32, 40 + r() * 8)}${peak(0, -8, 40, 62 + r() * 8)}
    ${stone(-60, 22, 10, 7, '#8391a8', -8)}${stone(-50, 30, 6, 4.4, '#c9d3e1', 0)}${stone(60, 24, 9, 6.4, '#8391a8', 10)}${stone(42, 60, 8, 5.6, '#c9d3e1', 0)}
    <path d="M57 -44l2.4 5.6 5.6 2.4-5.6 2.4L57-28l-2.4-5.6-5.6-2.4 5.6-2.4Z" fill="#fff" opacity=".9"/>`,
];
const NEST = (r) => `${stone(-52, -34, 14, 9, '#d6c79c', -12)}${stone(-34, -52, 9, 6.5, '#b9ab84', 8)}${stone(44, -46, 15, 10, '#c9ba8e', 14)}
  ${stone(62, -18, 8, 6, '#e4d7ae', 0)}${stone(-62, 22, 9, 6, '#b9ab84', 20)}${stone(-44, 54, 13, 8, '#d6c79c', 5)}${stone(48, 50, 12, 8, '#bdb08a', -14)}${stone(20, 66, 7, 5, '#e4d7ae', r() * 20)}
  <g stroke="#93713f" stroke-width="4.5" stroke-linecap="round" fill="none"><path d="M-33 14 Q0 38 33 12"/><path d="M-36 4 Q0 30 37 4"/><path d="M-30 20 L20 6M-14 27 L34 9M-24 7 L16 25"/></g>`;

/** One tile, centered on 0,0. */
export function tile(res, seed) {
  const c = res < 0 ? BEACH : LAND[res];
  const r = wobble(seed + 7);
  r(); r();
  return `<polygon points="${HEX(92)}" transform="translate(0 10)" fill="${c.side}" stroke="${c.side}" stroke-width="9" stroke-linejoin="round"/>
    <polygon class="kb-top" points="${HEX(92)}" fill="${c.top}" stroke="${c.top}" stroke-width="9" stroke-linejoin="round"/>
    <g class="kb-motif">${(res < 0 ? NEST : MOTIF[res])(r)}</g>`;
}

/** The number, painted on a pebble. Rolled more often: more dots, warmer. */
export function pebble(num) {
  const dots = 6 - Math.abs(7 - num);
  const hot = dots === 5;
  const size = 22 + dots * 1.7;
  const ink = hot ? '#d62839' : '#3b3228';
  return `<g class="kb-pebble" transform="translate(0 17)">
    <ellipse cx="0" cy="5" rx="${size + 2}" ry="${size - 1}" fill="#1d2433" opacity=".25"/>
    <path d="M${-size - 1} 1 C${-size} ${-size * 0.9} ${-size * 0.4} ${-size - 1} 2 ${-size} C${size * 0.7} ${-size + 1} ${size + 2} ${-size * 0.5} ${size + 1} 3 C${size} ${size * 0.8} ${size * 0.5} ${size} -1 ${size - 1} C${-size * 0.7} ${size - 1} ${-size - 2} ${size * 0.6} ${-size - 1} 1Z" fill="#fffaf0" stroke="#e2d5bb" stroke-width="2"/>
    <text x="0" y="${n1(size * 0.2)}" text-anchor="middle" font-size="${n1(size * 1.25)}" fill="${ink}" class="kb-num">${num}</text>
    <g fill="${ink}">${Array.from({ length: dots }, (_, i) => `<circle cx="${n1((i - (dots - 1) / 2) * 6.6)}" cy="${n1(size * 0.58)}" r="2.3"/>`).join('')}</g></g>`;
}

/* ------------------------------------------------------------------- pieces */
export const shade = (hex, k) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `#${v.map((x) => Math.round(k < 0 ? x * (1 + k) : x + (255 - x) * k).toString(16).padStart(2, '0')).join('')}`;
};
export const village = (c) => `<g class="kb-house"><ellipse cx="0" cy="21" rx="30" ry="8" fill="#101a2c" opacity=".28"/>
  <path d="M-25 21 V-3 L0 -29 L25 -3 V21Z" fill="${c}" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>
  <path d="M-25 21 V-3 L0 -29 L25 -3 V21Z" fill="${shade(c, 0.18)}"/>
  <path d="M-29 1 L0 -30 L29 1 L20 3 L0 -17 L-20 3Z" fill="${shade(c, -0.28)}"/>
  <rect x="-6" y="4" width="12" height="17" rx="5" fill="#fff4dc"/></g>`;
export const town = (c) => `<g class="kb-house kb-town"><ellipse cx="2" cy="25" rx="42" ry="9" fill="#101a2c" opacity=".3"/>
  <path d="M-36 25 V2 L-18 -16 L-4 -3 V-34 L13 -52 L30 -34 V25Z" fill="${c}" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>
  <path d="M-36 25 V2 L-18 -16 L0 2 V25Z" fill="${shade(c, 0.26)}"/><path d="M-4 25 V-34 L13 -52 L30 -34 V25Z" fill="${shade(c, 0.1)}"/>
  <path d="M-40 6 L-18 -17 L-2 0 L-7 5 L-18 -6 L-33 9Z" fill="${shade(c, -0.28)}"/><path d="M-9 -30 L13 -54 L35 -30 L27 -28 L13 -42 L-1 -28Z" fill="${shade(c, -0.3)}"/>
  <g fill="#fff4dc"><rect x="-23" y="9" width="10" height="16" rx="4"/><rect x="7" y="-22" width="12" height="13" rx="4"/><rect x="7" y="-1" width="12" height="13" rx="4"/></g>
  <path d="M13 -54 V-72" stroke="#6b4a2b" stroke-width="3.4" stroke-linecap="round"/><path class="kb-flag" d="M14 -72 L31 -66 L14 -59Z" fill="#ffd43b" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>`;

/** The thieving magpie. */
export const magpie = () => `<g class="kb-magpie"><ellipse cx="2" cy="34" rx="26" ry="7" fill="#101a2c" opacity=".32"/>
  <path d="M-12 8 L-52 34 L-44 38 L-4 22Z" fill="#1c2340" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
  <path d="M-12 8 L-52 34 L-44 38 L-4 22Z" fill="#23407c"/>
  <path d="M-4 33v-9M8 33v-9" stroke="#e39a2d" stroke-width="4" stroke-linecap="round"/>
  <path d="M-22 6 C-22 -22 -4 -34 8 -34 C26 -34 32 -20 30 -6 C28 16 14 26 0 26 C-14 26 -22 18 -22 6Z" fill="#161a2e" stroke="#fff" stroke-width="6"/>
  <path d="M-22 6 C-22 -22 -4 -34 8 -34 C26 -34 32 -20 30 -6 C28 16 14 26 0 26 C-14 26 -22 18 -22 6Z" fill="#161a2e"/>
  <path d="M4 22 C20 20 27 6 26 -4 C16 -6 6 2 4 22Z" fill="#fff"/>
  <path class="kb-wing" d="M-18 4 C-14 -12 2 -12 6 0 C4 12 -8 18 -18 14Z" fill="#2f5fc4"/><path d="M-13 6 C-8 -2 -2 -3 3 1" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>
  <path d="M27 -23 L47 -17 L28 -12Z" fill="#f3b23c"/><circle cx="16" cy="-20" r="5" fill="#fff"/><circle cx="17.6" cy="-19.6" r="2.6" fill="#111"/>
  <circle cx="46" cy="-12" r="5" fill="#ffd43b" stroke="#b9820e" stroke-width="1.6"/></g>`;

/* ----------------------------------------------------------- resource icons */
const ICON = [
  `<g transform="rotate(-18 20 20)"><rect x="4" y="13" width="28" height="13" rx="6.5" fill="#8d5a33"/><rect x="4" y="13" width="28" height="5" rx="2.5" fill="#b27a4a"/><ellipse cx="31" cy="19.5" rx="5" ry="6.5" fill="#f1cf9b"/><ellipse cx="31" cy="19.5" rx="2.6" ry="3.6" fill="none" stroke="#b27a4a" stroke-width="1.4"/></g><path d="M9 11q-1-6 5-7 1 6-5 7Z" fill="#6cc070"/>`,
  `<g stroke="#8c3a1d" stroke-width="1.6" stroke-linejoin="round"><rect x="5" y="22" width="14" height="9" rx="2" fill="#c85f38"/><rect x="21" y="22" width="14" height="9" rx="2" fill="#dc7348"/><rect x="13" y="11" width="14" height="9" rx="2" fill="#e88659"/></g><rect x="15" y="12.6" width="8" height="2" rx="1" fill="#ffc7ab"/>`,
  `<g fill="#fffdf7" stroke="#b9b09c" stroke-width="1.4"><circle cx="13" cy="21" r="7.4"/><circle cx="27" cy="21" r="7.4"/><circle cx="20" cy="15" r="8.4"/><circle cx="20" cy="25" r="7.4"/></g><g fill="#fffdf7"><circle cx="20" cy="20" r="9"/></g><path d="M14 19q3-4 6 0t6 0" stroke="#d5ccb7" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
  `<path d="M20 36V14" stroke="#c98f1d" stroke-width="2.6" stroke-linecap="round"/><g fill="#ffd95c" stroke="#c98f1d" stroke-width="1.2"><ellipse cx="20" cy="8" rx="3.6" ry="5.6"/><ellipse cx="14.6" cy="14" rx="3.3" ry="5.4" transform="rotate(-26 14.6 14)"/><ellipse cx="25.4" cy="14" rx="3.3" ry="5.4" transform="rotate(26 25.4 14)"/><ellipse cx="14.6" cy="22" rx="3.3" ry="5.4" transform="rotate(-26 14.6 22)"/><ellipse cx="25.4" cy="22" rx="3.3" ry="5.4" transform="rotate(26 25.4 22)"/></g>`,
  `<path d="M6 27 L11 14 L20 8 L31 13 L35 25 L28 33 L12 33Z" fill="#8494ad" stroke="#56647c" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 14 L20 8 L22 19 L14 23Z" fill="#c3cfe0"/><path d="M22 19 L31 13 L35 25 L25 27Z" fill="#6b7b95"/><path d="M27 6l1.3 3.2 3.2 1.3-3.2 1.3L27 15l-1.3-3.2-3.2-1.3 3.2-1.3Z" fill="#fff"/>`,
];
export const resIcon = (r, size = 24) => `<svg class="ri" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${ICON[r]}</svg>`;
export const resInner = (r) => ICON[r];

/* -------------------------------------------------------------------- cards */
const CARD_ART = [
  /* scarecrow */
  `<path d="M50 96V40" stroke="#8d5a33" stroke-width="6" stroke-linecap="round"/><path d="M18 52H82" stroke="#8d5a33" stroke-width="5" stroke-linecap="round"/>
   <path d="M28 46h44l4 14-14 2v20H38V62l-14-2Z" fill="#3f8fd6"/><path d="M44 46h12v36H44Z" fill="#7cc0f5"/><g fill="#ffd43b"><path d="M20 47l-8 5 8 5Z"/><path d="M80 47l8 5-8 5Z"/></g>
   <circle cx="50" cy="31" r="14" fill="#f7dca4"/><path d="M28 23h44l-9-4-4-13H41l-4 13Z" fill="#b9793b"/><circle cx="45" cy="31" r="2.2" fill="#4a3420"/><circle cx="55" cy="31" r="2.2" fill="#4a3420"/><path d="M44 38q6 4 12 0" stroke="#4a3420" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  /* gift basket */
  `<path d="M24 50Q50 4 76 50" stroke="#a86c33" stroke-width="6" fill="none"/><circle cx="38" cy="47" r="11" fill="#e8553d"/><circle cx="60" cy="45" r="12" fill="#8bc34a"/><circle cx="49" cy="40" r="10" fill="#ffd95c"/>
   <path d="M16 50h68l-8 36q-1 4-5 4H29q-4 0-5-4Z" fill="#d4995a"/><path d="M19 62h62M22 76h56M36 50l4 40M50 50v40M64 50l-4 40" stroke="#a86c33" stroke-width="3"/>`,
  /* market day */
  `<rect x="20" y="42" width="5" height="48" fill="#8d5a33"/><rect x="75" y="42" width="5" height="48" fill="#8d5a33"/><rect x="16" y="64" width="68" height="12" rx="2" fill="#b27a4a"/>
   <path d="M12 42 L22 18H78L88 42Z" fill="#fff"/><path d="M12 42L22 18H36L31 42ZM50 42V18H64L69 42Z" fill="#e8553d"/><path d="M12 42a9.5 7 0 0 0 19 0a9.5 7 0 0 0 19 0a9.5 7 0 0 0 19 0a9.5 7 0 0 0 19 0Z" fill="#c43d28"/><circle cx="36" cy="59" r="6" fill="#ffd95c"/><circle cx="50" cy="58" r="7" fill="#8bc34a"/><circle cx="64" cy="59" r="6" fill="#ff9f43"/>`,
  /* trail crew */
  `<path d="M40 96 Q34 70 52 58 T58 18" stroke="#e6cf9c" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M40 94 Q34 70 52 58 T58 20" stroke="#b98d4f" stroke-width="3" stroke-dasharray="7 8" fill="none"/>
   <g transform="rotate(34 66 60)"><rect x="63" y="24" width="6" height="42" rx="3" fill="#8d5a33"/><path d="M56 64h20v14q0 8-10 12-10-4-10-12Z" fill="#8494ad"/><rect x="58" y="20" width="16" height="6" rx="3" fill="#8d5a33"/></g><circle cx="22" cy="34" r="10" fill="#58a95c"/><rect x="20" y="42" width="4" height="10" fill="#8d5a33"/>`,
  /* landmark: the lighthouse */
  `<path d="M50 24 L6 8 V34Z" fill="#fff3b0" opacity=".85"/><path d="M50 24 L94 8 V34Z" fill="#fff3b0" opacity=".85"/><path d="M38 90 L42 34H58L62 90Z" fill="#fff"/><path d="M39.600 70h20.800l1 14H38.600ZM41 50h18l1 12H40.200Z" fill="#e8553d"/><rect x="38" y="28" width="24" height="7" rx="2" fill="#23263d"/><rect x="43" y="16" width="14" height="13" rx="2" fill="#ffd43b"/><path d="M40 17L50 6L60 17Z" fill="#c43d28"/><path d="M16 92q17-9 34-4t34 2v8H16Z" fill="#8494ad"/>`,
];
export const CARD_INFO = [
  { name: 'Scarecrow', text: 'Scare the magpie to another tile and take a card from a neighbor.', short: 'Move the magpie', color: '#d9ecff' },
  { name: 'Gift basket', text: 'Take any 2 cards.', short: 'Any 2 cards', color: '#ffe8cf' },
  { name: 'Market day', text: 'Name a card. Everyone hands you all they have of it.', short: 'All of one kind', color: '#ffe0dc' },
  { name: 'Trail crew', text: 'Build 2 roads for free.', short: '2 free roads', color: '#e4f3d8' },
  { name: 'Lighthouse', text: 'Worth 1 point. Only you can see it.', short: '1 secret point', color: '#fff3c4' },
];
export const cardArt = (c, size = 60) => `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${CARD_ART[c]}</svg>`;

/* -------------------------------------------------------------- the islanders */
/* Moods: calm, happy, glad (eyes closed), sad, angry, think, shock, smug. */
const EYES = {
  calm: (x, y, k, c = '#2a2118') => `<g class="blink"><circle cx="${50 - x}" cy="${y}" r="${k}" fill="${c}"/><circle cx="${50 + x}" cy="${y}" r="${k}" fill="${c}"/><circle cx="${50 - x + k * 0.35}" cy="${y - k * 0.4}" r="${k * 0.34}" fill="#fff"/><circle cx="${50 + x + k * 0.35}" cy="${y - k * 0.4}" r="${k * 0.34}" fill="#fff"/></g>`,
  glad: (x, y, k, c = '#2a2118') => [-1, 1].map((d) => `<path d="M${50 + d * x - k * 1.3} ${y + k * 0.6} q${k * 1.3} ${-k * 2} ${k * 2.6} 0" stroke="${c}" stroke-width="${k * 0.75}" fill="none" stroke-linecap="round"/>`).join(''),
  think: (x, y, k, c = '#2a2118') => `<circle cx="${50 - x}" cy="${y}" r="${k}" fill="${c}"/><circle cx="${50 + x}" cy="${y}" r="${k}" fill="${c}"/><circle cx="${50 - x + k * 0.4}" cy="${y - k * 0.5}" r="${k * 0.42}" fill="#fff"/><circle cx="${50 + x + k * 0.4}" cy="${y - k * 0.5}" r="${k * 0.42}" fill="#fff"/>`,
  shock: (x, y, k, c = '#2a2118') => [-1, 1].map((d) => `<circle cx="${50 + d * x}" cy="${y}" r="${k * 1.6}" fill="#fff" stroke="${c}" stroke-width="1.6"/><circle cx="${50 + d * x}" cy="${y}" r="${k * 0.62}" fill="${c}"/>`).join(''),
};
const BROW = {
  angry: (x, y, k, c) => `<path d="M${50 - x - k * 1.5} ${y - k * 2.5} l${k * 2.8} ${k * 1.2}M${50 + x + k * 1.5} ${y - k * 2.5} l${-k * 2.8} ${k * 1.2}" stroke="${c}" stroke-width="${k * 0.8}" stroke-linecap="round"/>`,
  sad: (x, y, k, c) => `<path d="M${50 - x - k * 1.4} ${y - k * 1.5} l${k * 2.6} ${-k * 1.1}M${50 + x + k * 1.4} ${y - k * 1.5} l${-k * 2.6} ${-k * 1.1}" stroke="${c}" stroke-width="${k * 0.7}" stroke-linecap="round"/>`,
  think: (x, y, k, c) => `<path d="M${50 + x - k * 1.3} ${y - k * 2.6} q${k * 1.3} ${-k} ${k * 2.6} ${k * 0.2}" stroke="${c}" stroke-width="${k * 0.7}" fill="none" stroke-linecap="round"/>`,
};
const MOUTH = {
  calm: (y, c) => `<path d="M44 ${y} q6 4 12 0" stroke="${c}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
  happy: (y, c) => `<path d="M41 ${y - 1} q9 13 18 0Z" fill="${c}" stroke="${c}" stroke-width="2" stroke-linejoin="round"/><path d="M45 ${y + 4.500} q5 3.500 10 0" stroke="#ff8787" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  sad: (y, c) => `<path d="M43 ${y + 4} q7 -7 14 0" stroke="${c}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`,
  flat: (y, c) => `<path d="M44 ${y + 1} h12" stroke="${c}" stroke-width="2.8" stroke-linecap="round"/>`,
  smug: (y, c) => `<path d="M43 ${y + 1} q8 4 15 -4" stroke="${c}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`,
  shock: (y, c) => `<ellipse cx="50" cy="${y + 3}" rx="4.600" ry="6" fill="${c}"/>`,
};
const LOOK = {
  calm: ['calm', null, 'calm'], happy: ['calm', null, 'happy'], glad: ['glad', null, 'happy'], sad: ['calm', 'sad', 'sad'],
  angry: ['calm', 'angry', 'sad'], think: ['think', 'think', 'flat'], shock: ['shock', null, 'shock'], smug: ['glad', null, 'smug'],
};
const look = (mood, { x = 14, y = 50, k = 4.4, m = 70, c = '#2a2118', brow = c }) => {
  const [e, b, mo] = LOOK[mood] || LOOK.calm;
  return EYES[e](x, y, k, c) + (b ? BROW[b](x, y, k, brow) : '') + MOUTH[mo](m, c);
};

const HEAD = {
  hedgehog: (mood) => `<path d="M50 6 L58 14 L69 9 L73 20 L85 20 L84 32 L95 38 L89 48 L97 58 L87 65 L90 77 L78 79 L74 90 L62 86 L50 94 L38 86 L26 90 L22 79 L10 77 L13 65 L3 58 L11 48 L5 38 L16 32 L15 20 L27 20 L31 9 L42 14Z" fill="#7a5a43"/>
    <path d="M50 18 L62 21 L74 30 L82 46 L80 62 L70 76 L50 82 L30 76 L20 62 L18 46 L26 30 L38 21Z" fill="#94705a"/>
    <path d="M50 34 C70 30 80 48 76 62 C72 78 62 84 50 84 C38 84 28 78 24 62 C20 48 30 30 50 34Z" fill="#ffe9cf"/>
    <circle cx="31" cy="64" r="5.500" fill="#ffb3a7" opacity=".7"/><circle cx="69" cy="64" r="5.500" fill="#ffb3a7" opacity=".7"/>
    ${look(mood, { x: 14, y: 53, k: 4, m: 71 })}<ellipse cx="50" cy="63" rx="5" ry="4" fill="#3b2a20"/>
    <g fill="none" stroke="#c77dff" stroke-width="2.600"><circle cx="36" cy="53" r="9"/><circle cx="64" cy="53" r="9"/><path d="M45 52q5-3 10 0"/></g>
    <path d="M24 30 Q50 8 76 30 Q50 22 24 30Z" fill="#c77dff"/><g fill="#fff"><circle cx="38" cy="23" r="2"/><circle cx="50" cy="20" r="2"/><circle cx="62" cy="23" r="2"/></g>`,
  squirrel: (mood) => `<path d="M22 38 L18 4 L42 24Z" fill="#d9772b"/><path d="M78 38 L82 4 L58 24Z" fill="#d9772b"/><path d="M24 31 L23 13 L36 24Z" fill="#ffd9b8"/><path d="M76 31 L77 13 L64 24Z" fill="#ffd9b8"/>
    <path d="M50 18 C76 18 88 36 87 56 C86 78 70 92 50 92 C30 92 14 78 13 56 C12 36 24 18 50 18Z" fill="#f08c3a"/>
    <path d="M50 54 C64 50 80 56 79 68 C77 82 64 90 50 90 C36 90 23 82 21 68 C20 56 36 50 50 54Z" fill="#fff0dc"/><path d="M50 18 q-7 12 0 28 q7 -16 0 -28Z" fill="#c9651e"/>
    ${look(mood, { x: 17, y: 49, k: 5.4, m: 71 })}<path d="M45 61h10l-5 6Z" fill="#5b3216"/>
    ${mood === 'sad' || mood === 'angry' || mood === 'shock' ? '' : '<path d="M46.500 73.500h7v6.500q-3.500 2-7 0Z" fill="#fff" stroke="#c9b79f" stroke-width="1"/><path d="M50 73.500v7" stroke="#c9b79f"/>'}
    <g transform="translate(77 24) rotate(18)" fill="#3fae5a" stroke="#2a8442" stroke-width="1"><circle cx="-4.500" cy="-4.500" r="5"/><circle cx="4.500" cy="-4.500" r="5"/><circle cx="-4.500" cy="4.500" r="5"/><circle cx="4.500" cy="4.500" r="5"/><path d="M0 0q2 8 7 12" stroke-width="2.400" fill="none"/></g>`,
  otter: (mood) => `<circle cx="17" cy="46" r="9" fill="#7d5638"/><circle cx="83" cy="46" r="9" fill="#7d5638"/><circle cx="17" cy="46" r="4.500" fill="#b98a66"/><circle cx="83" cy="46" r="4.500" fill="#b98a66"/>
    <path d="M50 22 C76 22 86 40 86 58 C86 80 70 93 50 93 C30 93 14 80 14 58 C14 40 24 22 50 22Z" fill="#96694a"/>
    <path d="M50 58 C60 52 76 58 76 70 C76 82 64 90 50 90 C36 90 24 82 24 70 C24 58 40 52 50 58Z" fill="#f3dcc0"/>
    ${look(mood, { x: 17, y: 52, k: 4.4, m: 75 })}<path d="M43 60 q7 -5 14 0 q-1 8 -7 8 q-6 0 -7 -8Z" fill="#33231a"/>
    <path d="M30 70 L12 66M30 75 L12 77M70 70 L88 66M70 75 L88 77" stroke="#fff" stroke-width="1.800" stroke-linecap="round" opacity=".9"/>
    <path d="M12 36 Q50 20 88 36 L84 42 Q50 28 16 42Z" fill="#12233f"/><path d="M17 34 Q14 10 50 8 Q86 10 83 34 Q50 20 17 34Z" fill="#fff"/><path d="M17 34 Q50 20 83 34 L82 28 Q50 15 18 28Z" fill="#20c997"/>
    <g transform="translate(50 19)" stroke="#e0a100" stroke-width="2.600" fill="none" stroke-linecap="round"><circle cx="0" cy="-5" r="2"/><path d="M0-3V7M-6 2q1 6 6 6t6-6"/></g>`,
  boar: (mood) => `<path d="M20 36 L6 12 L36 22Z" fill="#4e4650"/><path d="M80 36 L94 12 L64 22Z" fill="#4e4650"/><path d="M21 31 L14 18 L30 24Z" fill="#c58f98"/><path d="M80 31 L86 18 L78 17 L77 23 L70 24Z" fill="#c58f98"/>
    <path d="M50 16 C78 16 90 38 87 58 C84 80 68 92 50 92 C32 92 16 80 13 58 C10 38 22 16 50 16Z" fill="#6d6270"/><path d="M50 10 L56 20 L64 14 L64 25 Q50 20 36 25 L36 14 L44 20Z" fill="#3d3640"/>
    ${look(mood, { x: 18, y: 45, k: 4.2, m: 85, c: '#1d171f', brow: '#2c2530' })}
    ${mood === 'calm' || mood === 'think' ? '<path d="M25 37 l13 3M75 37 l-13 3" stroke="#2c2530" stroke-width="4" stroke-linecap="round"/>' : ''}
    <ellipse cx="50" cy="67" rx="19" ry="13.500" fill="#d99aa3"/><ellipse cx="43" cy="67" rx="3.600" ry="5" fill="#7d4650"/><ellipse cx="57" cy="67" rx="3.600" ry="5" fill="#7d4650"/>
    <path d="M27 82 q-5 -7 -2 -15 q3 8 8 11Z" fill="#fffbe9" stroke="#cfc4a5" stroke-width="1.400"/><path d="M73 82 q5 -7 2 -15 q-3 8 -8 11Z" fill="#fffbe9" stroke="#cfc4a5" stroke-width="1.400"/>
    <path d="M15 63 l9 -2 M17 57 l8 1" stroke="#a99aac" stroke-width="2.400" stroke-linecap="round"/>`,
  owl: (mood) => `<path d="M18 34 L12 6 L38 18Z" fill="#4b5078"/><path d="M82 34 L88 6 L62 18Z" fill="#4b5078"/>
    <path d="M50 12 C78 12 90 34 88 58 C86 82 70 94 50 94 C30 94 14 82 12 58 C10 34 22 12 50 12Z" fill="#6a70a0"/>
    <path d="M50 64 C64 60 76 68 74 80 C68 90 60 93 50 93 C40 93 32 90 26 80 C24 68 36 60 50 64Z" fill="#dfe2f5"/><path d="M36 76q4 5 8 0M46 76q4 5 8 0M56 76q4 5 8 0M41 84q4 5 8 0M51 84q4 5 8 0" stroke="#a9aed4" stroke-width="2.200" fill="none" stroke-linecap="round"/>
    <circle cx="32" cy="46" r="18.500" fill="#eef0fb"/><circle cx="68" cy="46" r="18.500" fill="#eef0fb"/>
    ${mood === 'glad' || mood === 'smug' ? EYES.glad(18, 46, 6, '#23263d') : `<g class="blink"><circle cx="32" cy="46" r="${mood === 'shock' ? 14 : 10}" fill="#ffc93c"/><circle cx="68" cy="46" r="${mood === 'shock' ? 14 : 10}" fill="#ffc93c"/><circle cx="${mood === 'think' ? 35 : 32}" cy="${mood === 'think' ? 42 : 46}" r="5" fill="#1b1d31"/><circle cx="${mood === 'think' ? 71 : 68}" cy="${mood === 'think' ? 42 : 46}" r="5" fill="#1b1d31"/><circle cx="34" cy="43.500" r="1.900" fill="#fff"/><circle cx="70" cy="43.500" r="1.900" fill="#fff"/></g>`}
    ${mood === 'angry' ? BROW.angry(18, 40, 6, '#23263d') : mood === 'sad' ? BROW.sad(18, 36, 6, '#23263d') : ''}
    <path d="M43 56 Q50 52 57 56 L50 70Z" fill="#ff9f1c"/>
    <g fill="none" stroke="#23263d" stroke-width="3"><rect x="14" y="29" width="35" height="33" rx="13"/><rect x="51" y="29" width="35" height="33" rx="13"/></g>`,
  firefly: (mood) => `<circle cx="50" cy="52" r="46" fill="#ffe066" opacity=".35"/><path d="M36 26 Q26 14 18 12M64 26 Q74 14 82 12" stroke="#3a3f63" stroke-width="3.600" fill="none" stroke-linecap="round"/><circle class="glow" cx="17" cy="11" r="7" fill="#ffe066"/><circle class="glow" cx="83" cy="11" r="7" fill="#ffe066"/>
    <path d="M50 20 C74 20 85 38 85 56 C85 78 70 91 50 91 C30 91 15 78 15 56 C15 38 26 20 50 20Z" fill="#4a5189"/><path d="M50 38 C68 34 77 48 75 62 C73 78 62 86 50 86 C38 86 27 78 25 62 C23 48 32 34 50 38Z" fill="#ffe8cf"/>
    <path d="M27 48 Q36 26 52 30 Q70 28 74 48 Q60 36 50 40 Q38 36 27 48Z" fill="#f0379a"/>
    <circle cx="32" cy="69" r="5.500" fill="#ff9fb0" opacity=".75"/><circle cx="68" cy="69" r="5.500" fill="#ff9fb0" opacity=".75"/>${look(mood, { x: 13, y: 58, k: 5.8, m: 73 })}`,
};
/** A face. mood: calm, happy, glad, sad, angry, think, shock, smug. */
export const face = (kind, mood = 'calm', size = 48) => `<svg class="kface k-${kind}" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${HEAD[kind](mood)}</svg>`;

/** Your own badge: a straw hat, a smile. */
export const youFace = (size = 48) => `<svg class="kface" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="56" r="33" fill="#ffd7ae"/><ellipse cx="50" cy="35" rx="44" ry="10" fill="#e3b04b"/><path d="M27 34 Q28 8 50 8 Q72 8 73 34 Q50 42 27 34Z" fill="#f2c866"/><path d="M27 31 Q50 40 73 31 L73 36 Q50 44 27 36Z" fill="${YOU}"/>${EYES.calm(12, 57, 4.2)}${MOUTH.happy(69, '#2a2118')}</svg>`;

/** Two dice faces as dots on a 3 x 3 grid. */
const PIP = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
export const die = (v, size = 44, ink = '#2a2118') => `<svg viewBox="0 0 60 60" width="${size}" height="${size}" aria-hidden="true"><rect x="3" y="3" width="54" height="54" rx="14" fill="#fff"/><rect x="3" y="44" width="54" height="13" rx="6.500" fill="#0b1a33" opacity=".07"/>${PIP[v].map((i) => `<circle cx="${15 + 15 * (i % 3)}" cy="${15 + 15 * Math.floor(i / 3)}" r="5.400" fill="${ink}"/>`).join('')}</svg>`;

export const roadIcon = (c, size = 30) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><path d="M8 32 L32 8" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="M8 32 L32 8" stroke="${c}" stroke-width="8.500" stroke-linecap="round"/><path d="M13 27l3 3M19 21l3 3M25 15l3 3" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/></svg>`;
export const villageIcon = (c, size = 30) => `<svg viewBox="-38 -40 76 76" width="${size}" height="${size}" aria-hidden="true">${village(c)}</svg>`;
export const townIcon = (c, size = 30) => `<svg viewBox="-50 -80 100 116" width="${size}" height="${size}" aria-hidden="true">${town(c)}</svg>`;
export const cardIcon = (size = 30) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><rect x="9" y="4" width="22" height="32" rx="5" fill="#fff"/><rect x="11.500" y="6.500" width="17" height="27" rx="3" fill="#ffb703"/><path d="M20 12l2.300 5.200 5.700.6-4.300 3.800 1.200 5.600L20 24.300l-4.900 2.900 1.200-5.600-4.300-3.800 5.700-.6Z" fill="#fff"/></svg>`;
export const pebbleIcon = (size = 22) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><ellipse cx="20" cy="24" rx="15" ry="11" fill="#0b1a33" opacity=".2"/><path d="M5 22 C5 12 13 8 21 9 C30 9 36 15 35 23 C34 31 27 33 19 33 C10 33 5 30 5 22Z" fill="#d8dee9" stroke="#8d99ae" stroke-width="1.600"/><path d="M11 18 Q15 12 23 13" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;

/* Everything you see in Bimmel, drawn as SVG strings: the land, the wagons,
 * the cards with their cargo, tickets. The map uses the units of map.js,
 * cards a 52 x 40 box, cargo signs a 20 x 20 box. */

import { shade } from '../kiesel/art.js';
import { XY } from './map.js';

/* Card colors and what the wagons carry: the sign tells them apart when the
 * color does not. 6 is the golden locomotive. */
export const PAINT = ['#e2453c', '#2f86e0', '#f0b400', '#3c9d57', '#9457dd', '#3d4350', '#ffc933'];
export const COLOR_NAME = ['red', 'blue', 'yellow', 'green', 'violet', 'black', 'locomotive'];
const PALE = ['#fbd3cd', '#cfe4fa', '#fdeaa8', '#cdebd3', '#e5d5fa', '#d3d6dd', '#ece7d8'];
const SIGN = [
  '<path d="M10 7C6 4 2 7 3 12c.8 4 3.700 6 7 4.600 3.300 1.400 6.200-.6 7-4.600 1-5-3-8-7-5Z"/><path d="M10 6.500Q10 3 13.500 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  '<path d="M1.500 10Q7 3.500 13 8l5.500-3.800v11.600L13 12Q7 16.500 1.500 10Z"/>',
  '<path d="M1.500 14.500 13 4.500q5.500 1.500 5.500 7v3Z"/>',
  '<path d="M10 1 16 8.500h-2.600l4.100 5.500H11.300v4.500H8.700V14H2.500l4.100-5.500H4Z"/>',
  '<circle cx="6.200" cy="12" r="4.300"/><circle cx="13.800" cy="12" r="4.300"/><circle cx="10" cy="5.800" r="4.300"/>',
  '<path d="M6 3h8l4 6.500-3.200 7.500H5L2 9.500Z"/>',
  '<path d="m10 1.500 2.500 5.700 6.200.6-4.700 4.100 1.400 6.100L10 14.800 4.600 18 6 11.900 1.300 7.800l6.200-.6Z"/>',
];
export const sign = (c, size = 16) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true" fill="currentColor" style="color:${PAINT[c]}">${SIGN[c]}</svg>`;

/* ------------------------------------------------------------------ on rails */
/** An empty field of a line, w long, around 0,0. c: color or -1. */
export const slot = (w, c) => {
  const k = c < 0 ? 6 : c; const s = Math.min(0.72, (w - 6) / 20);
  return `<rect x="${-w / 2}" y="-9" width="${w}" height="18" rx="6" fill="${PALE[k]}" stroke="${c < 0 ? '#a29a86' : PAINT[c]}" stroke-width="2.800" stroke-opacity=".8"/>${c < 0 ? '' : `<g transform="translate(${-10 * s} ${-10 * s}) scale(${s})" fill="${PAINT[c]}" color="${PAINT[c]}">${SIGN[c]}</g>`}`;
};
/** A wagon that stands on a field. */
export const wagon = (w, color) => {
  const n = Math.max(1, Math.round((w - 8) / 13)); const step = (w - 8) / n;
  const wheel = (x) => `<circle cx="${x}" cy="12" r="5" fill="#2b303b" stroke="#fff" stroke-width="2.400"/>`;
  return `${wheel(-w / 4)}${wheel(w / 4)}<rect x="${-w / 2}" y="-13" width="${w}" height="24" rx="6" fill="${color}" stroke="#fff" stroke-width="3.600"/>
    <path d="M${-w / 2} -7 Q${-w / 2} -13 ${-w / 2 + 6} -13 H${w / 2 - 6} Q${w / 2} -13 ${w / 2} -7Z" fill="${shade(color, -0.42)}"/>${Array.from({ length: n }, (_, i) => `<rect x="${-w / 2 + 4 + i * step + 2}" y="-4" width="${step - 4}" height="8" rx="2" fill="#fff" opacity=".92"/>`).join('')}`;
};
/** A little engine, looking to the right. */
export const engine = (color, gold = false) => `<g stroke="#fff" stroke-width="3.400" stroke-linejoin="round" paint-order="stroke"><rect x="-22" y="-17" width="17" height="25" rx="3.500" fill="${color}"/><rect x="-9" y="-7" width="29" height="15" rx="6" fill="${color}"/><path d="M8 -8 L6 -19 H17 L15 -8Z" fill="${gold ? '#c98a00' : '#2b303b'}"/><path d="M18 8 L27 8 L20 0Z" fill="#2b303b"/></g>
  <rect x="-25" y="-20" width="23" height="5" rx="2.500" fill="${gold ? '#c98a00' : '#2b303b'}"/><rect x="-18" y="-12" width="9" height="9" rx="2" fill="#fff"/><rect x="-6" y="-4" width="22" height="3" rx="1.500" fill="#fff" opacity=".45"/>
  <g fill="#2b303b" stroke="#fff" stroke-width="1.600"><circle cx="-15" cy="10" r="5.500"/><circle cx="0" cy="11" r="4.500"/><circle cx="12" cy="11" r="4.500"/></g><circle cx="20" cy="-1" r="2.600" fill="#ffe066"/>`;

/* --------------------------------------------------------------------- cards */
const wheels = (dark = '#2b303b') => [14, 38].map((x) => `<circle cx="${x}" cy="33" r="5.600" fill="${dark}"/><circle cx="${x}" cy="33" r="2" fill="#d6dbe4"/>`).join('');
/** A card is a wagon: 0 to 5 a color, 6 the locomotive, -1 from the back. */
export function card(c, w = 52) {
  const box = (inner) => `<svg class="bi-card" viewBox="0 0 52 40" width="${w}" height="${(w * 40) / 52}" aria-hidden="true">${inner}</svg>`;
  if (c === 6) return box(`<g transform="translate(24.500 23) scale(1.120)">${engine('#ffc933', true)}</g>`);
  if (c < 0) return box(`<path d="M0 27h52" stroke="#2b303b" stroke-width="3"/><rect x="3" y="5" width="46" height="25" rx="6" fill="#2d6a77"/><rect x="3" y="5" width="46" height="7" rx="3.500" fill="#4b98a6"/><text x="26" y="26.500" text-anchor="middle" font-size="17" font-weight="800" fill="#fff" font-family="Bricolage, sans-serif">?</text>${wheels()}`);
  return box(`<path d="M0 27h52" stroke="#2b303b" stroke-width="3"/><rect x="3" y="4" width="46" height="26" rx="6" fill="${PAINT[c]}"/><rect x="3" y="4" width="46" height="6" rx="3" fill="#fff" opacity=".3"/><g transform="translate(16 9.500) scale(.98)" fill="#fff" color="#fff">${SIGN[c]}</g>${wheels()}`);
}

/* ------------------------------------------------------------------ the land */
const OUTLINE = [
  [8.65, 54.9], [9.4, 54.83], [9.95, 54.74], [10.05, 54.45], [10.7, 54.36], [11.1, 54.42], [10.85, 54.0], [11.5, 54.02], [12.1, 54.2], [12.6, 54.46], [13.4, 54.68], [13.75, 54.28], [14.2, 53.9], [14.32, 53.3],
  [14.15, 52.85], [14.62, 52.55], [14.72, 52.1], [14.75, 51.5], [15.02, 51.15], [14.8, 50.87], [14.3, 51.02], [13.5, 50.68], [12.95, 50.4], [12.3, 50.2], [12.5, 49.85], [12.8, 49.4], [13.4, 48.95], [13.83, 48.77],
  [13.45, 48.5], [12.85, 48.15], [13.0, 47.6], [12.2, 47.62], [11.4, 47.45], [10.45, 47.5], [10.2, 47.3], [9.65, 47.5], [9.2, 47.5], [8.6, 47.7], [7.6, 47.58], [7.5, 48.1], [7.8, 48.6], [8.2, 48.98], [7.4, 49.15], [6.8, 49.15],
  [6.4, 49.5], [6.45, 49.85], [6.1, 50.15], [6.2, 50.6], [6.0, 50.85], [5.92, 51.1], [6.1, 51.45], [5.97, 51.82], [6.7, 51.95], [6.9, 52.3], [6.75, 52.6], [7.02, 52.85], [7.05, 53.3], [7.1, 53.62], [8.0, 53.72], [8.2, 53.45],
  [8.5, 53.6], [8.7, 53.88], [9.25, 53.88], [8.9, 54.1], [8.6, 54.35], [8.95, 54.55],
].map(([lon, lat]) => [(lon - 10.25) * 73, (51 - lat) * 116]);
const n1 = (x) => Math.round(x * 10) / 10;
function smooth(pts, k = 0.17) {
  const n = pts.length; const at = (i) => pts[(i + n) % n]; let d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(b[0] + (c[0] - a[0]) * k)} ${n1(b[1] + (c[1] - a[1]) * k)} ${n1(c[0] - (e[0] - b[0]) * k)} ${n1(c[1] - (e[1] - b[1]) * k)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return `${d}Z`;
}
export const LAND = smooth(OUTLINE);
const pine = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 -20 L11 -3 H-11Z M0 -11 L14 8 H-14Z" fill="#7fb56a"/><rect x="-2.500" y="8" width="5" height="7" fill="#9a7650"/></g>`;
const peak = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-34 0 L-4 -46 L10 -28 L18 -38 L42 0Z" fill="#9fb0bd"/><path d="M-4 -46 L-14 -30 L-6 -34 L0 -28 L10 -28Z M18 -38 L12 -28 L19 -30 L26 -26Z" fill="#fff"/></g>`;
const boat = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-16 4 H16 L10 13 H-10Z" fill="#b5533c"/><path d="M-1 1 V-24 L-15 1Z" fill="#fff"/><path d="M2 1 V-20 L13 1Z" fill="#ffe3a3"/></g>`;
/** The sea is the background; this is everything that stands on land. */
export const landscape = () => `<path d="M-4000 -200 L-900 -230 L-420 -262 L-300 -272 L-235 -290 L-215 -200 L-100 -300 L-118 -450 Q-140 -520 -96 -560 Q-40 -580 -14 -530 Q0 -490 -22 -452 L60 -300 L180 -300 L292 -330 L420 -372 L900 -420 L4000 -440 V3000 H-4000Z" fill="#a6d38f"/>
  <g class="bi-far">${peak(60, 446, 1.05)}${peak(150, 452, 1.25)}${peak(240, 440, 0.95)}${peak(-50, 450, 0.8)}${pine(250, 170, 1.1)}${pine(274, 190, 0.9)}${pine(232, 196, 0.8)}${pine(-262, 190, 1)}${pine(-240, 214, 0.8)}${pine(-266, -120, 0.9)}${boat(-196, -362, 1.1)}</g>
  <path d="${LAND}" transform="translate(0 9)" fill="#1f5c46" opacity=".28"/><path d="${LAND}" fill="#fbf6e0" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>
  <g class="bi-near">${pine(-128, 268, 0.75)}${pine(-146, 292, 0.6)}${pine(10, -56, 0.6)}${pine(-6, -40, 0.75)}${pine(212, 252, 0.6)}${pine(196, -196, 0.6)}${pine(20, 318, 0.6)}</g>`;

/** A small picture of the map: lines = [[ids, color, width]], dots = [[city, color]]. */
export function mini({ lines = [], dots = [], line, dash = null, w = 90 }) {
  const seg = (l, color, k) => { const [x1, y1] = XY[line[l].a]; const [x2, y2] = XY[line[l].b]; return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" stroke-width="${k}" stroke-linecap="round"/>`; };
  return `<svg class="bi-mini" viewBox="-335 -470 700 912" width="${w}" height="${(w * 912) / 700}" aria-hidden="true"><path d="${LAND}" fill="#d9ecc6" stroke="#a9cf92" stroke-width="10"/>
    ${lines.map(([ids, color, k = 22]) => ids.map((l) => seg(l, color, k)).join('')).join('')}
    ${dash ? `<path d="M${XY[dash[0]]}L${XY[dash[1]]}" stroke="#23303f" stroke-width="13" stroke-dasharray="8 30" stroke-linecap="round" opacity=".7"/>` : ''}
    ${dots.map(([c, color]) => `<circle cx="${XY[c][0]}" cy="${XY[c][1]}" r="34" fill="${color}" stroke="#fff" stroke-width="13"/>`).join('')}</svg>`;
}

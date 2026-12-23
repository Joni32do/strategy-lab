/* The map of Bimmel: cities where they really are, and the lines between
 * them. Our own network: which cities are joined, how long and in which
 * color is made up so that a game on a phone takes about ten minutes.
 *
 * Places: longitude, latitude, and on which side the name stands (a wind
 * direction). */

const PLACES = [
  ['Kiel', 10.13, 54.33, 'n'], ['Rostock', 12.13, 54.08, 'n'], ['Hamburg', 9.99, 53.56, 'w'], ['Emden', 7.2, 53.37, 'n'],
  ['Bremen', 8.8, 53.05, 'n'], ['Berlin', 13.4, 52.52, 'ne'], ['Hannover', 9.73, 52.35, 'n'], ['Magdeburg', 11.63, 52.1, 's'],
  ['Münster', 7.62, 52.02, 'n'], ['Essen', 6.95, 51.42, 'nw'], ['Kassel', 9.5, 51.3, 'w'], ['Leipzig', 12.37, 51.36, 'n'],
  ['Köln', 6.95, 50.72, 'sw'], ['Erfurt', 11.03, 50.98, 'n'], ['Dresden', 13.74, 51.05, 's'], ['Frankfurt', 8.6, 50.1, 'n'],
  ['Mannheim', 8.4, 49.4, 'w'], ['Nürnberg', 11.08, 49.45, 'e'], ['Stuttgart', 9.2, 48.72, 'e'], ['Regensburg', 12.3, 48.95, 'e'],
  ['Freiburg', 7.85, 48.0, 'w'], ['München', 11.58, 48.02, 's'], ['Konstanz', 9.35, 47.6, 's'],
];
export const CITY = PLACES.map(([name]) => name);
export const SIDE = PLACES.map((p) => p[3]);
export const CITIES = CITY.length;
/* Degrees to map units: 100 units are about 96 km. */
export const XY = PLACES.map(([, lon, lat]) => [(lon - 10.25) * 73, (51 - lat) * 116]);
export const cityId = (name) => CITY.indexOf(name);

/* Colors of cards and lines. 6 is the locomotive, which fits every line. */
export const COLORS = ['red', 'blue', 'yellow', 'green', 'violet', 'black'];
export const LOCO = 6;
export const ANY = -1;                      // a gray line: any one color

const [R, B, Y, G, V, K, _] = [0, 1, 2, 3, 4, 5, ANY];
const LINES = [
  ['Kiel', 'Hamburg', 1, _], ['Kiel', 'Rostock', 3, Y], ['Rostock', 'Hamburg', 3, B], ['Rostock', 'Berlin', 4, R],
  ['Emden', 'Bremen', 2, _], ['Emden', 'Münster', 3, G], ['Bremen', 'Hamburg', 2, V], ['Bremen', 'Hannover', 2, _], ['Bremen', 'Münster', 3, R],
  ['Hamburg', 'Hannover', 2, K], ['Hamburg', 'Berlin', 5, G], ['Hamburg', 'Magdeburg', 4, _],
  ['Hannover', 'Magdeburg', 3, B], ['Hannover', 'Kassel', 2, Y], ['Hannover', 'Münster', 3, V],
  ['Magdeburg', 'Berlin', 2, _], ['Magdeburg', 'Leipzig', 2, V], ['Magdeburg', 'Erfurt', 3, _], ['Kassel', 'Magdeburg', 4, R],
  ['Berlin', 'Leipzig', 3, K], ['Berlin', 'Dresden', 3, Y], ['Leipzig', 'Dresden', 2, _], ['Leipzig', 'Erfurt', 2, R],
  ['Münster', 'Essen', 1, _], ['Essen', 'Köln', 1, _], ['Essen', 'Kassel', 4, K], ['Köln', 'Kassel', 4, B], ['Köln', 'Frankfurt', 3, _],
  ['Köln', 'Mannheim', 4, G], ['Kassel', 'Erfurt', 2, G], ['Kassel', 'Frankfurt', 2, _], ['Erfurt', 'Nürnberg', 3, Y], ['Frankfurt', 'Erfurt', 4, V],
  ['Dresden', 'Regensburg', 5, B], ['Leipzig', 'Nürnberg', 4, _], ['Frankfurt', 'Mannheim', 1, _], ['Frankfurt', 'Nürnberg', 4, K],
  ['Mannheim', 'Stuttgart', 2, Y], ['Mannheim', 'Freiburg', 3, _], ['Nürnberg', 'Regensburg', 2, _], ['Nürnberg', 'München', 3, R],
  ['Nürnberg', 'Stuttgart', 3, G], ['Regensburg', 'München', 2, V], ['Stuttgart', 'München', 4, K], ['Stuttgart', 'Freiburg', 3, B],
  ['Stuttgart', 'Konstanz', 2, R], ['Freiburg', 'Konstanz', 2, V], ['Konstanz', 'München', 4, Y],
];
/** Every line: {a, b, len, color}. */
export const LINE = LINES.map(([a, b, len, color]) => ({ a: cityId(a), b: cityId(b), len, color }));
export const COUNT = LINE.length;
/** The lines that start in a city. */
export const AT = CITY.map((_, c) => LINE.map((l, i) => (l.a === c || l.b === c ? i : -1)).filter((i) => i >= 0));
export const other = (line, c) => (LINE[line].a === c ? LINE[line].b : LINE[line].a);

/** Points for a line of 1, 2, 3 ... wagons: long lines pay far better. */
export const PAY = [0, 1, 2, 4, 7, 10];

/* ------------------------------------------------------------------ distances */
/** Cheapest way from one city to all others. cost(line) may be Infinity.
 * Returns {far: [...], via: [...]} (via: the line that leads back). */
export function ways(from, cost = (i) => LINE[i].len) {
  const far = Array(CITIES).fill(Infinity); const via = Array(CITIES).fill(-1); const done = Array(CITIES).fill(false);
  far[from] = 0;
  for (;;) {
    let c = -1;
    for (let i = 0; i < CITIES; i++) if (!done[i] && far[i] < Infinity && (c < 0 || far[i] < far[c])) c = i;
    if (c < 0) return { far, via };
    done[c] = true;
    for (const l of AT[c]) { const o = other(l, c); const d = far[c] + cost(l); if (d < far[o]) { far[o] = d; via[o] = l; } }
  }
}
export function pathTo(via, from, to) {
  const out = []; let c = to;
  while (c !== from) { const l = via[c]; if (l < 0) return null; out.push(l); c = other(l, c); }
  return out.reverse();
}
export const FAR = CITY.map((_, c) => ways(c).far);

/* Tickets: two cities. They pay what the shortest way costs in wagons. */
const TOURS = [
  ['Kiel', 'München'], ['Emden', 'Dresden'], ['Hamburg', 'Stuttgart'], ['Berlin', 'Köln'], ['Rostock', 'Frankfurt'], ['Bremen', 'Nürnberg'],
  ['Köln', 'Dresden'], ['Freiburg', 'Leipzig'], ['Konstanz', 'Kassel'], ['Berlin', 'Regensburg'], ['Essen', 'München'], ['Kiel', 'Köln'],
  ['Hannover', 'Mannheim'], ['Münster', 'Erfurt'], ['Magdeburg', 'Stuttgart'], ['Hamburg', 'Dresden'], ['Rostock', 'Münster'], ['Emden', 'Frankfurt'],
  ['Leipzig', 'München'], ['Köln', 'Konstanz'], ['Bremen', 'Berlin'], ['Kassel', 'Regensburg'], ['Frankfurt', 'Freiburg'], ['Hannover', 'Leipzig'],
  ['Essen', 'Magdeburg'], ['Mannheim', 'Dresden'], ['Erfurt', 'Freiburg'], ['Kiel', 'Erfurt'], ['Nürnberg', 'Konstanz'], ['Berlin', 'Stuttgart'],
];
export const TICKET = TOURS.map(([a, b]) => { const x = cityId(a); const y = cityId(b); return { a: x, b: y, pts: FAR[x][y] }; });

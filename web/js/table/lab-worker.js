/* Plays many games in the background and reports the score as it goes.
 * In: {game, a, b, games, seed}. Out: {w: [wins of a, wins of b], n, all}. */

const LABS = { kritzel: '../kritzel/lab.js', bimmel: '../bimmel/lab.js', stapel: '../stapel/lab.js' };

onmessage = async ({ data }) => {
  const { duel, ready } = await import(LABS[data.game]);
  await ready?.(data);
  const w = [0, 0]; let last = performance.now();
  for (let g = 0; g < data.games; g++) {
    const r = duel(data, data.seed + (g >> 1), g % 2);       // the same shuffle twice, seats swapped
    if (r < 0) { w[0] += 0.5; w[1] += 0.5; } else w[r] += 1;
    if (performance.now() - last > 60 || g + 1 === data.games) { last = performance.now(); postMessage({ w, n: g + 1, all: data.games }); }
  }
};

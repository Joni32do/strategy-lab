/* First you bet, then you watch: two ways to play meet a few hundred times,
 * live on this phone, and two bars race to the result. It is the step that
 * makes "the optimum" believable, and a guess makes people care.
 *
 *   show: race({ ask, a: {name, note, html}, b: {...}, job, games, long })
 *
 * job goes to lab-worker.js: {game, a, b}. games: how many at most.
 * long: {games, share} measured before with scripts/<game>_lab.mjs, because
 * a few hundred games still wobble. */

import { h } from '../dom.js';
import { knock } from '../fx/haptics.js';
import { play } from '../fx/sound.js';

export function race({ ask, a, b, job, games = 200, long = null, after = '' }) {
  return (stage, ctx) => {
    let worker = null; let bet = -1; const sides = [a, b];
    const cards = sides.map((x, i) => h('button.race-card', { onclick: () => start(i) }, h('span.pic', { html: x.html }), h('b', x.name), x.note ? h('small', x.note) : null));
    const bars = sides.map(() => h('i')); const nums = sides.map(() => h('b', '0'));
    const lanes = h('div.race-lanes', sides.map((x, i) => h('div.race-lane', { class: `s${i}` }, h('span', { html: x.html }), h('span.track', bars[i]), nums[i])));
    const line = h('p.race-line', { 'aria-live': 'polite' }, ask);
    const box = h('div.race', line, h('div.race-cards', cards), lanes);
    stage.replaceChildren(box);

    function start(i) {
      if (bet >= 0) return;
      bet = i; play('pop'); knock();
      cards[i].classList.add('bet'); cards[1 - i].classList.add('other');
      box.classList.add('on');
      line.textContent = 'They play...';
      worker = new Worker(new URL('./lab-worker.js', import.meta.url), { type: 'module' });
      let shown = [0, 0]; let news = null; let last = 0;
      const paint = (t) => {
        if (!ctx.alive() || !box.isConnected) return;
        if (news && t - last > 90) {
          last = t; const { w, n, all } = news;
          // The bars may not jump: a few games per frame, so that you can cheer.
          const step = Math.max(1, Math.ceil(all / 60));
          shown = shown.map((v, k) => Math.min(w[k], v + step));
          shown.forEach((v, k) => { bars[k].style.width = `${(100 * v) / all}%`; nums[k].textContent = String(Math.round(v)); });
          if (Math.random() < 0.5) play('rival', Math.floor((10 * (shown[0] + shown[1])) / all));
          if (n >= all && shown[0] >= w[0] && shown[1] >= w[1]) { done(w, all); return; }
        }
        requestAnimationFrame(paint);
      };
      worker.onmessage = (e) => { news = e.data; };
      worker.onerror = () => { line.textContent = 'This phone could not run the race.'; };
      worker.postMessage({ ...job, games, seed: Math.floor(Math.random() * 1e6) });
      requestAnimationFrame(paint);
    }

    function done(w, all) {
      worker?.terminate(); worker = null;
      const top = w[0] === w[1] ? -1 : w[0] > w[1] ? 0 : 1; const right = top === bet;
      lanes.children[Math.max(0, top)].classList.add('won');
      play(right ? 'star' : 'pop'); knock(right ? [14, 30, 26] : 'light');
      const pct = (x) => `${Math.round(100 * x)}%`;
      const real = long && Math.max(long.share, 1 - long.share);
      line.replaceChildren(h('b', right ? 'Good bet! ' : top < 0 ? 'A tie! ' : 'Surprise! '), top < 0 ? `Nobody is ahead after ${all} games.` : `${sides[top].name} won ${pct(w[top] / all)} of ${all} games.`,
        long ? ` Over ${long.games.toLocaleString('en-US')} games it was ${pct(real)} for ${sides[long.share > 0.5 ? 0 : 1].name.toLowerCase()}.` : '', after ? ` ${after}` : '');
    }
    return () => { worker?.terminate(); worker = null; };
  };
}

/** The same idea with one decision: pick, then see what it was worth.
 * options: [{el, name, value, note}], show(value): how a value is written. */
export function choice({ ask, options, max, show: write = String, right, wrong, on = null }) {
  return (stage) => {
    const best = options.reduce((b, x, i) => (x.value > options[b].value ? i : b), 0); let done = false;
    const line = h('p.race-line', { 'aria-live': 'polite' }, ask);
    const bars = options.map(() => h('i')); const nums = options.map(() => h('b', ''));
    const cards = options.map((x, i) => h('button.race-card.wide', { onclick: () => {
      if (done) return;
      done = true; const ok = i === best;
      cards[i].classList.add('bet'); play('pop'); knock();
      stage.querySelector('.race').classList.add('on');
      options.forEach((y, k) => setTimeout(() => { bars[k].style.width = `${(100 * y.value) / max}%`; nums[k].textContent = write(y.value); play('gain', 2 + 3 * k); if (k === best) cards[k].classList.add('won'); }, 250 + 500 * k));
      setTimeout(() => { play(ok ? 'star' : 'pop'); line.replaceChildren(h('b', ok ? 'Yes! ' : 'Look again. '), ok ? right : wrong || right); on?.(ok); }, 300 + 500 * options.length);
    } }, x.el, h('span.race-name', h('b', x.name), x.note ? h('small', x.note) : null), h('span.track', bars[i]), nums[i]));
    stage.replaceChildren(h('div.race', line, h('div.race-cards.col', cards)));
  };
}

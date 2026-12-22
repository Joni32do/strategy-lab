/* Which is likelier? Two events, one tap. Then the truth appears as a
 * picture you can count: the 36 ways two dice can land, or 100 dots.
 *
 * The questions are the lesson: no formula anywhere, but after ten rounds
 * you start counting ways instead of trusting your gut. */

import { h, local, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { confetti } from '../ui/celebrate.js';
import { discover } from '../secrets/found.js';
import { die, face } from '../kiesel/art.js';

const two = (text, ok, pic = null) => {
  let k = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (ok(a, b)) k += 1;
  return { text, p: k / 36, ok, note: `${k} of 36 ways`, pic: pic || [2, 5], topic: 'dice' };
};
const event = (text, p, note, emoji) => ({ text, p, note, emoji, topic: 'other' });
const fact = (n) => { let x = 1; for (let i = 2; i <= n; i++) x *= i; return x; };
const heads = (n, k) => fact(n) / fact(k) / fact(n - k) / 2 ** n;
const birthday = (n) => { let q = 1; for (let i = 0; i < n; i++) q *= (365 - i) / 365; return 1 - q; };

/* Everything that can be asked. `lv`: how early it may come. */
export const EVENTS = [
  ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({ lv: 0, ...two(`Two dice make ${n}`, (a, b) => a + b === n, n === 2 ? [1, 1] : n > 6 ? [6, n - 6] : [n - 1, 1]) })),
  { lv: 1, ...two('A double', (a, b) => a === b, [4, 4]) },
  { lv: 1, ...two('10 or more', (a, b) => a + b >= 10, [6, 5]) },
  { lv: 1, ...two('At least one 6', (a, b) => a === 6 || b === 6, [6, 2]) },
  { lv: 1, ...two('No 6 at all', (a, b) => a !== 6 && b !== 6, [3, 2]) },
  { lv: 1, ...two('4 or less', (a, b) => a + b <= 4, [1, 3]) },
  { lv: 2, ...two('A 6 or an 8', (a, b) => a + b === 6 || a + b === 8, [3, 5]) },
  { lv: 2, ...two('Two numbers side by side', (a, b) => Math.abs(a - b) === 1, [3, 4]) },
  { lv: 2, ...two('Exactly one 1', (a, b) => (a === 1) !== (b === 1), [1, 5]) },
  { lv: 2, ...two('Both odd', (a, b) => a % 2 === 1 && b % 2 === 1, [3, 5]) },
  { lv: 2, ...two('The first die is higher', (a, b) => a > b, [5, 2]) },
  { lv: 2, ...event('Three coins, all heads', 1 / 8, '1 of 8 ways', '🪙') },
  { lv: 2, ...event('Four coins, exactly two heads', heads(4, 2), '6 of 16 ways', '🪙') },
  { lv: 2, ...event('An ace from a full deck', 4 / 52, '4 of 52 cards', '🂡') },
  { lv: 2, ...event('A heart from a full deck', 1 / 4, '13 of 52 cards', '♥️') },
  { lv: 3, ...event('No 7 in four rolls of two dice', (5 / 6) ** 4, 'five sixths, four times over', '🍀') },
  { lv: 3, ...event('Ten coins, exactly five heads', heads(10, 5), '252 of 1024 ways', '🪙') },
  { lv: 3, ...event('23 people, two share a birthday', birthday(23), 'there are 253 pairs', '🎂') },
  { lv: 3, ...event('10 people, two share a birthday', birthday(10), 'there are 45 pairs', '🎂') },
  { lv: 3, ...event('40 people, two share a birthday', birthday(40), 'there are 780 pairs', '🎂') },
  { lv: 3, ...event('A 6 within four throws of one die', 1 - (5 / 6) ** 4, 'a bit better than even', '🎲') },
  { lv: 3, ...event('A double 6 within 24 throws', 1 - (35 / 36) ** 24, 'a bit worse than even', '🎲') },
  { lv: 3, ...event('Three doors, one prize: you switch', 2 / 3, 'you only lose if your first pick was right', '🚪') },
  { lv: 3, ...event('Three doors, one prize: you stay', 1 / 3, 'your first pick has to be right', '🚪') },
  { lv: 3, ...event('Six dice show six different numbers', fact(6) / 6 ** 6, '720 of 46656 ways', '🎲') },
];

/** Two events that differ enough to be fair, and close enough to be a question. */
export function question(level, rnd = Math.random) {
  const pool = EVENTS.filter((e) => e.lv <= Math.min(3, Math.floor(level / 3)));
  for (let i = 0; i < 400; i++) {
    const a = pool[Math.floor(rnd() * pool.length)];
    const fresh = pool.filter((e) => e.lv === Math.min(3, Math.floor(level / 3)));
    const b = fresh[Math.floor(rnd() * fresh.length)];
    const gap = Math.abs(a.p - b.p);
    if (a !== b && gap > 0.024 && gap < Math.max(0.12, 0.45 - level * 0.03)) return rnd() < 0.5 ? [a, b] : [b, a];
  }
  return [pool[0], pool[5]];
}

export function mount(root, { side }) {
  let level = 0; let row = 0; let lives = 3; let dead = false;
  let best = local.get('lab.duel.best', 0);
  const drawSide = () => side.replaceChildren(...Array.from({ length: 3 }, (_, i) => h('i.life', { class: i < lives ? '' : 'off' }, icon('heart'))));

  const picture = (e) => {
    if (e.ok) {
      const g = h('div.d36');
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) g.append(h('i', { class: e.ok(a, b) ? 'yes' : '', style: { '--d': `${(a + b) * 28}ms` } }));
      return g;
    }
    const g = h('div.d100'); const k = Math.round(e.p * 100);
    for (let i = 0; i < 100; i++) g.append(h('i', { class: i < k ? 'yes' : '', style: { '--d': `${i * 4}ms` } }));
    return g;
  };

  function ask() {
    if (dead) return;
    const q = question(level);
    let done = false;
    const cards = q.map((e, i) => h('button.duel-card', { onclick: () => answer(i) },
      h('span.duel-pic', e.ok ? { html: die(e.pic[0], 52) + die(e.pic[1], 52) } : null, e.ok ? null : e.emoji),
      h('b', e.text)));
    const line = h('p.duel-line', level ? 'Which is likelier?' : 'Tap the one that happens more often.');
    root.replaceChildren(h('div.duel',
      h('div.duel-score', h('span', h('b', String(row)), h('small', 'in a row')), h('span', h('b', String(best)), h('small', 'best'))),
      line, h('div.duel-cards', cards[0], h('i.duel-or', 'or'), cards[1])));

    async function answer(i) {
      if (done) return;
      done = true;
      const right = q[i].p > q[1 - i].p;
      knock(right ? 'light' : [15, 40, 15]);
      cards.forEach((c, j) => { c.classList.add('open', q[j].p > q[1 - j].p ? 'more' : 'less'); c.append(picture(q[j]), h('small.duel-note', h('strong', pct(q[j].p)), q[j].note)); });
      play(right ? 'star' : 'no');
      level += 1;
      if (right) { row += 1; if (row > best) { best = row; local.set('lab.duel.best', best); } if (row === 5) discover('duel'); if (row % 5 === 0) confetti(50); } else { row = 0; lives -= 1; drawSide(); }
      line.textContent = right ? pick(['Yes!', 'Right!', 'Good eye!', 'Exactly!']) : pick(['Your gut fooled you.', 'Count the lit ones.', 'Surprising, isn\'t it?']);
      line.classList.add(right ? 'good' : 'bad');
      await sleep(350);
      if (dead) return;
      root.firstChild.append(h('button.toy-go', { onclick: () => { play('tap'); if (lives > 0) ask(); else over(); } }, lives > 0 ? 'Next' : 'See how you did'));
    }
  }

  function over() {
    root.replaceChildren(h('div.toy-end', h('span', { html: face(best >= 10 ? 'owl' : 'squirrel', best >= 10 ? 'glad' : 'happy', 130) }),
      h('h2', `${level} questions, best run ${best}`),
      h('p', best >= 10 ? 'Vera: "You count. I like that."' : best >= 5 ? 'Pip: "How do you DO that? I just feel it."' : 'Pip: "My gut was sure too!"'),
      h('button.toy-go', { onclick: () => { play('tap'); level = 0; row = 0; lives = 3; drawSide(); ask(); } }, 'Again')));
    play(best >= 5 ? 'win' : 'turn');
  }
  drawSide(); ask();
  return () => { dead = true; };
}
const pct = (p) => (p < 0.1 ? `${(100 * p).toFixed(1)}%` : `${Math.round(100 * p)}%`);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

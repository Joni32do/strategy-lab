/* Good boy! Teach a puppy three tricks with nothing but treats.
 *
 * The puppy never stops moving. You hold up a sign and throw a treat when it
 * does the right thing. Whatever it was doing in that moment becomes a bit
 * more likely for that sign: Q-learning without a next state, or, in plain
 * words, how dogs work. Throw too late and you teach the wrong trick. */

import { h, local, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { confetti } from '../ui/celebrate.js';
import { discover } from '../secrets/found.js';

const SIGNS = [{ id: 'sit', sign: '✋', name: 'Sit' }, { id: 'roll', sign: '🌀', name: 'Roll' }, { id: 'speak', sign: '💬', name: 'Speak' }];
const TRICKS = [{ id: 'sit', name: 'sits' }, { id: 'roll', name: 'rolls' }, { id: 'speak', name: 'barks' }, { id: 'tail', name: 'chases its tail' }, { id: 'dig', name: 'digs' }];
const RATE = 0.42; const HEAT = 0.24; const BEAT = 1400; const KNOWS = 0.8;

/* What the puppy thinks of doing trick a at sign s: 0 no idea, 1 surely a treat. */
export const newBrain = () => SIGNS.map(() => TRICKS.map(() => 0.12));
export const odds = (q) => { const e = q.map((x) => Math.exp(x / HEAT)); const all = e.reduce((a, b) => a + b, 0); return e.map((x) => x / all); };
export const learn = (Q, s, a, reward) => { Q[s][a] += RATE * (reward - Q[s][a]); };

const PUP = `<svg viewBox="0 0 200 180"><g class="pup"><ellipse class="shadow" cx="100" cy="164" rx="58" ry="9" fill="rgba(60,35,15,.2)"/>
  <path class="tail" d="M150 118Q182 108 176 80" stroke="#c98444" stroke-width="15" fill="none" stroke-linecap="round"/>
  <path class="bodyp" d="M58 160Q44 96 100 92 156 96 142 160Z" fill="#dd9b58"/><path d="M80 160Q74 116 100 114 126 116 120 160Z" fill="#fff3e0"/>
  <g class="paws" fill="#fff3e0"><ellipse cx="78" cy="159" rx="14" ry="9"/><ellipse cx="122" cy="159" rx="14" ry="9"/></g>
  <g class="headp"><path class="ear l" d="M62 34Q34 36 36 84 52 90 66 62Z" fill="#a5642e"/><path class="ear r" d="M138 34Q166 36 164 84 148 90 134 62Z" fill="#a5642e"/>
  <path d="M100 20C140 20 148 54 144 76 138 104 120 110 100 110 80 110 62 104 56 76 52 54 60 20 100 20Z" fill="#dd9b58"/><path d="M100 22Q88 50 100 66 112 50 100 22Z" fill="#fff3e0"/><ellipse cx="100" cy="86" rx="26" ry="19" fill="#fff3e0"/>
  <g class="eyes"><circle cx="79" cy="62" r="7" fill="#2b1d12"/><circle cx="121" cy="62" r="7" fill="#2b1d12"/><circle cx="81.500" cy="59.500" r="2.300" fill="#fff"/><circle cx="123.500" cy="59.500" r="2.300" fill="#fff"/></g>
  <ellipse cx="100" cy="77" rx="9" ry="6.500" fill="#2b1d12"/><path class="mouth" d="M88 91Q100 101 112 91" stroke="#2b1d12" stroke-width="3.500" fill="none" stroke-linecap="round"/><path class="tongue" d="M94 95h12v9q0 6-6 6t-6-6Z" fill="#ff7d92"/></g></g></svg>`;

export function mount(root, { side }) {
  let Q = newBrain(); let s = 0; let a = 3; let gone = false; let treats = 0; let shown = 0; let looking = false; let since = 0; let eaten = false; let stage = 0; let wrong = 0; let passed = [false, false, false];
  const known = () => SIGNS.map((_, i) => odds(Q[i])[i]);
  const best = local.get('lab.pet.best', 0);
  const line = h('p.toy-line', 'Pick a sign. When the puppy does it, throw a treat. Quick!');
  const pup = h('div.pet-pup', { html: PUP }); const say = h('span.pet-say');
  const signs = h('div.pet-signs', SIGNS.map((g, i) => h('button', { 'aria-label': g.name, onclick: () => { s = i; play('tap'); knock(); draw(); } }, h('b', g.sign), h('small', g.name), h('i.pet-bar', h('i')))));
  const brain = h('div.pet-brain'); const count = h('b.pet-count', '0');
  side.replaceChildren(h('span.pet-treats', '🦴', count));
  const throwBtn = h('button.toy-go', { onclick: () => treat() }, '🦴 Treat!');
  const look = h('button.toy-round', { 'aria-label': 'Look inside its head', onclick: () => { looking = !looking; play('tap'); look.classList.toggle('on', looking); draw(); } }, icon('brain'));
  const stopBtn = h('button.toy-round', { 'aria-label': 'Start again', onclick: () => { Q = newBrain(); treats = 0; wrong = 0; count.textContent = '0'; stage = 0; passed = [false, false, false]; play('card'); draw(); } }, icon('reset'));
  root.replaceChildren(h('div.pet', signs, h('div.pet-yard', say, pup, brain), line, h('div.toy-row', stopBtn, throwBtn, look)));

  function draw() {
    const k = known();
    [...signs.children].forEach((b, i) => { b.classList.toggle('on', i === s); b.querySelector('.pet-bar i').style.width = `${Math.round(100 * k[i])}%`; if (k[i] > KNOWS) passed[i] = true; b.classList.toggle('done', passed[i]); });
    brain.classList.toggle('on', looking);
    if (looking) brain.replaceChildren(h('p', `When it sees ${SIGNS[s].sign}`), ...odds(Q[s]).map((p, i) => h('div', { class: i === s ? 'want' : '' }, h('small', TRICKS[i].name), h('i', { style: { width: `${Math.max(2, 100 * p)}%` } }), h('b', `${Math.round(100 * p)}%`))));
  }

  function treat() {
    if (eaten || gone) return;
    eaten = true; treats += 1; count.textContent = String(treats);
    learn(Q, s, a, 1);
    // A treat for one trick makes the others a bit less interesting.
    TRICKS.forEach((_, i) => { if (i !== a) Q[s][i] *= 0.93; });
    play('coin'); knock();
    pup.classList.remove('yum'); void pup.offsetWidth; pup.classList.add('yum');
    const bone = h('span.pet-bone', '🦴'); pup.parentElement.append(bone); setTimeout(() => bone.remove(), 650);
    if (a === s) line.textContent = ['Yes! It remembers that.', 'Good timing.', 'That made sense to the puppy.'][treats % 3];
    else { wrong += 1; line.textContent = `Oh. You just paid for: ${TRICKS[a].name}.`; }
    const o = odds(Q[s]); const top = o.indexOf(Math.max(...o));
    if (top !== s && o[top] > 0.62) { discover('cheat'); line.textContent = `Now it ${TRICKS[top].name} whenever it sees ${SIGNS[s].sign}. You taught it that.`; }
    draw();
    if (!stage && passed.every(Boolean)) finish();
  }

  async function finish() {
    stage = 1; discover('pet'); play('win'); confetti(90);
    const old = local.get('lab.pet.best', 0); const rec = !old || treats < old;
    if (rec) local.set('lab.pet.best', treats);
    line.replaceChildren(h('b', `All three tricks with ${treats} treats!`), rec && old ? ' A new record.' : '', wrong ? ` ${wrong} of them for the wrong trick.` : ' Not one wasted.');
  }

  (async () => {
    while (!gone) {
      const o = odds(Q[s]); let r = Math.random(); a = 0;
      while (a < o.length - 1 && r > o[a]) { r -= o[a]; a += 1; }
      eaten = false; since = performance.now(); shown += 1;
      pup.className = 'pet-pup'; void pup.offsetWidth; pup.className = `pet-pup do-${TRICKS[a].id}`;
      say.textContent = a === 2 ? 'Woof!' : ''; say.classList.toggle('on', a === 2);
      if (a === 2) play('no');
      if (stage && a === s && shown % 2) play('pop');
      await sleep(BEAT);
      // No treat came: it is a little less sure about what it did.
      if (!eaten && !gone) { learn(Q, s, a, Q[s][a] * 0.86); if (shown % 2) draw(); }
    }
  })();
  if (best) line.textContent = `Your record: ${best} treats. Pick a sign and wait for the right moment.`;
  draw();
  return () => { gone = true; void since; };
}

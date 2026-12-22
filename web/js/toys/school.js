/* Lumi's school. You decide what she pays attention to, she finds out by
 * playing herself how much it matters. After every lesson she sits an exam
 * against two copies of an islander. Pass, and she moves up a class. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { confetti } from '../ui/celebrate.js';
import { go } from '../router.js';
import { discover } from '../secrets/found.js';
import { PASS, TOPICS, lesson, lumi, resetLumi } from '../kiesel/lumi.js';
import { CLASSES } from '../kiesel/exam.js';
import { FEATURES } from '../kiesel/brain.js';
import { RIVALS, shortName } from '../kiesel/rivals.js';
import { face } from '../kiesel/art.js';
import { freshGame } from '../kiesel/table.js';

export function mount(root, { side }) {
  let busy = false; let gone = false; let old = null;

  const draw = (note = null) => {
    if (gone) return;
    const l = lumi(); const last = l.exams[l.exams.length - 1];
    side.replaceChildren(l.lessons ? h('button.toy-lv', { 'aria-label': 'Start over', onclick: () => { resetLumi(); old = null; play('card'); draw('Lumi forgot everything. A fresh start!'); } }, icon('reset')) : '');
    root.replaceChildren(h('div.school',
      h('div.school-top', h('span.school-face', { html: face('firefly', last?.passed ? 'glad' : l.lessons ? 'happy' : 'calm', 108) }),
        h('p.school-say', note || (l.lessons ? `${l.games} practice games so far. What next, teacher?` : 'Hi! I only know that points are good. What should I look at when I play?'))),
      h('div.school-class', CLASSES.map((id, i) => h('span', { class: i < l.cls ? 'done' : i === l.cls ? 'now' : '' }, h('i', { html: face(RIVALS[id].kind, i < l.cls ? 'sad' : 'calm', 46) }), i < l.cls ? icon('check') : null, h('small', shortName(id))))),
      h('div.school-topics', TOPICS.map((t) => { const has = l.topics.includes(t.id); return h('button', { class: has ? 'has' : '', disabled: busy || has, onclick: () => teach(t) }, icon(has ? 'check' : 'eye'), h('b', t.name), h('small', t.text)); })),
      l.exams.length ? report(l.exams) : null,
      l.topics.length ? mind(l) : null,
      h('div.toy-row', l.lessons ? h('button.toy-round.wide', { onclick: () => teach(null), disabled: busy }, icon('reset'), 'Practice') : null,
        h('button.toy-go', { onclick: () => { play('star'); local.set('lab.kiesel.game', freshGame({ rivals: ['lumi', 'pip'], goal: 7 })); go('/kiesel?go=on'); } }, 'Play against her'))));
  };

  async function teach(topic) {
    if (busy) return;
    busy = true; play('tap'); knock();
    const against = CLASSES[Math.min(lumi().cls, CLASSES.length - 1)];
    const title = h('h3', topic ? topic.name : 'More practice'); const what = h('p', 'Lumi plays against herself...');
    const board = h('div.school-board', Array.from({ length: 32 }, () => h('i')));
    const pic = h('span', { html: face('firefly', 'think', 96) }); const btn = h('div.school-ok');
    const over = h('div.school-over', h('div.school-card', pic, title, board, what, btn));
    root.firstChild.append(over);
    let won = 0; let lastTone = 0;
    const tick = (n) => { const t = performance.now(); if (t - lastTone > 90) { lastTone = t; play('gain', n); } };
    try {
      const r = await lesson(topic?.id || null, { onStep: (e) => {
        if (gone) return;
        if (e.what === 'play') { board.children[e.done - 1]?.classList.add('on'); tick(Math.floor(e.done / 4)); what.textContent = 'She plays herself and asks: what did the winner have?'; return; }
        if (e.done === 1) { board.classList.add('exam'); board.replaceChildren(...Array.from({ length: e.all }, () => h('i'))); pic.innerHTML = face(RIVALS[against].kind, 'sly', 84) + face('firefly', 'think', 96) + face(RIVALS[against].kind, 'sly', 84); pic.className = 'school-vs'; title.textContent = `Exam: two ${shortName(against)}s`; }
        board.children[e.done - 1].className = e.won ? 'won' : 'lost'; if (e.won) { won += 1; tick(won); }
        what.textContent = `${won} won. She needs ${Math.ceil(PASS * e.all)}.`;
      } });
      if (gone) return;
      busy = false; old = r.before; discover('lumi');
      const { passed, won: k, of } = r.exam; const next = CLASSES[r.after.cls];
      title.textContent = passed ? 'Passed!' : k >= PASS * of - 3 ? 'So close!' : 'Not yet';
      what.textContent = `${k} of ${of} games won against two ${shortName(against)}s. ${passed ? (next ? `Next class: ${shortName(next)}.` : 'She can beat anybody now!') : 'A fair share would be one in three.'}`;
      play(passed ? 'win' : 'turn'); knock(passed ? 'firm' : 'light'); if (passed) confetti(80);
      const close = () => { play('tap'); over.remove(); draw(passed ? `I passed ${shortName(against)}'s class!` : ['Hm. What am I not seeing?', 'I keep losing. Teach me something new?', 'Learning goes up and down. Once more?'][r.after.lessons % 3]); };
      btn.replaceChildren(h('button.toy-go', { onclick: close }, passed ? 'Hooray!' : 'Keep going'));
    } catch (e) { busy = false; draw(`Something went wrong: ${e.message}`); }
  }

  /* Her mind: how much each number counts for her. */
  const mind = (l) => {
    const on = new Set(['points', ...TOPICS.filter((t) => l.topics.includes(t.id)).flatMap((t) => t.on)]);
    const rows = FEATURES.map(([id, text], i) => ({ id, text, w: l.w[i], was: old?.w[i] })).filter((r) => on.has(r.id) && Math.abs(r.w) > 0.01).sort((a, b) => Math.abs(b.w) - Math.abs(a.w));
    const top = Math.max(...rows.map((r) => Math.abs(r.w)));
    return h('details.school-card', h('summary', h('h3', 'What matters to her')), h('p.small', 'Nobody told her these numbers. She found them by playing.'),
      rows.map((r) => h('div.school-w', h('small', r.text), h('span', h('i', { class: r.w < 0 ? 'neg' : '', style: { width: `${(100 * Math.abs(r.w)) / top}%` } })), h('b', r.w < 0 ? 'bad' : r.was != null && Math.abs(r.w - r.was) > 0.05 ? (r.w > r.was ? '▲' : '▼') : ''))));
  };
  draw();
  return () => { gone = true; };
}

/* The last exams: games won, with a mark at the fair share. */
function report(exams) {
  return h('section.school-card', h('h3', 'Report card'), exams.slice(-5).map((e) => h('div.school-r', { role: 'img', 'aria-label': `${e.won} of ${e.of} against ${shortName(e.id)}` },
    h('small', shortName(e.id)), h('span', h('i', { class: e.passed ? 'ok' : '', style: { width: `${(100 * e.won) / e.of}%` } }), h('u', { style: { left: `${100 * PASS}%` } })), h('b', `${e.won}/${e.of}`), e.passed ? icon('check') : h('s'))));
}

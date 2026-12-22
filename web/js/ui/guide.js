/* The guided view: one picture and one sentence at a time, on the real board.
 *
 *   openGuide({ title, tracks: [{ id, label, icon, steps }], start: 'rules' })
 *
 * A step is {title, text, show(stage, ctx)}. show() draws into the stage and
 * may return a cleanup function. A track may end with a link: extra = {label, on}. The same viewer explains the rules and, as
 * a second track, how a computer sees the game (state, moves, chance, goal). */

import { clear, h } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';

let open = null;
export function closeGuide() { open?.(); }

export function openGuide({ title, tracks, start = null, onClose = null, cls = '' }) {
  closeGuide();
  let track = tracks.find((t) => t.id === start) || tracks[0];
  let at = 0; let cleanup = null; let run = 0;
  const stage = h('div.guide-stage');
  const head = h('h3'); const text = h('p');
  const dots = h('div.guide-dots');
  const extra = h('button.guide-extra', { onclick: () => { const { on } = track.extra; close(); on(); } });
  const back = h('button.guide-btn', { 'aria-label': 'Back', onclick: () => go(-1) }, icon('arrow-left'));
  const next = h('button.guide-btn.go', { onclick: () => go(1) });
  const tabs = h('div.guide-tabs', tracks.length > 1 ? tracks.map((t) => h('button', { dataset: { id: t.id }, onclick: () => { play('tap'); track = t; at = 0; draw(); } }, icon(t.icon || 'book'), t.label)) : h('b', title));
  const el = h('div.guide', { class: cls, role: 'dialog', 'aria-label': title },
    h('header', tabs, h('button.guide-x', { 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
    stage, h('footer', h('div.guide-words', head, text, extra), h('div.guide-nav', back, dots, next)));

  function go(d) {
    play('tap');
    if (at + d >= track.steps.length) { const i = tracks.indexOf(track); if (tracks[i + 1] && track.more) { track = tracks[i + 1]; at = 0; draw(); } else close(); return; }
    at = Math.max(0, at + d);
    draw();
  }
  async function draw() {
    const mine = ++run;
    const step = track.steps[at];
    for (const b of tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === track.id);
    head.textContent = step.title || ''; head.hidden = !step.title;
    text.replaceChildren(...[step.text].flat());
    dots.replaceChildren(...track.steps.map((_, i) => h('i', { class: i === at ? 'on' : i < at ? 'done' : '' })));
    back.style.visibility = at ? 'visible' : 'hidden';
    next.replaceChildren(at + 1 < track.steps.length ? 'Next' : track.more && tracks[tracks.indexOf(track) + 1] ? track.more : 'Got it');
    extra.hidden = !track.extra || at + 1 < track.steps.length; extra.textContent = track.extra?.label || '';
    cleanup?.(); cleanup = null;
    const keep = step.keep && stage.childElementCount;
    if (!keep) clear(stage);
    const c = await step.show?.(stage, { alive: () => mine === run && el.isConnected });
    if (mine !== run) c?.(); else cleanup = c || null;
  }
  // Swipe left and right, like pictures.
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input')) x0 = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 == null) return; const d = e.clientX - x0; x0 = null; if (Math.abs(d) > 60) { if (d < 0) go(1); else if (at) go(-1); } });
  const key = (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft' && at) go(-1); else if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  function close() {
    if (!open) return;
    open = null; run += 1;
    document.removeEventListener('keydown', key);
    cleanup?.();
    el.classList.remove('in');
    setTimeout(() => el.remove(), 220);
    onClose?.();
  }
  open = close;
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  draw();
  return { close };
}

/* What slides up over a table, and the rows of its menu. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { hapticsOn, setHaptics } from '../fx/haptics.js';
import { play, setSound, soundOn } from '../fx/sound.js';
import { openFeedback } from '../ui/feedback.js';
import { FAST } from './stage.js';

/** Open a panel over the table. Swipe the handle down or tap outside to close. */
export function panel(table, content, { title = '', cls = '', onClose = null } = {}) {
  table.closeLayer();
  const head = h('header', h('span.grip'), title ? h('h3', title) : null,
    h('button.kt-x', { 'aria-label': 'Close', onclick: () => { play('tap'); close(); } }, icon('close')));
  const box = h('section.kt-panel', { class: cls, role: 'dialog', 'aria-label': title?.textContent || title || null }, head, h('div.kt-body', content));
  const scrim = h('div.kt-scrim', { onclick: () => close() });
  table.layer.replaceChildren(scrim, box);
  requestAnimationFrame(() => table.layer.classList.add('open'));
  let gone = false;
  function close() {
    if (gone) return;
    gone = true;
    table._close = null;
    table.layer.classList.remove('open');
    setTimeout(() => { if (box.isConnected) { box.remove(); scrim.remove(); } }, 230);
    onClose?.();
  }
  let y0 = null;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', (e) => { if (y0 != null) box.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const up = (e) => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; box.style.transform = ''; if (d > 60) close(); };
  head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  table._close = close;
  return { box, close };
}

/** A switch in a menu. */
export const toggle = (label, on, change) => h('button.kt-row', { onclick: (e) => { const v = !on(); change(v); play('tap'); e.currentTarget.querySelector('.kt-switch').classList.toggle('on', v); } },
  h('span', label), h('i.kt-switch', { class: on() ? 'on' : '' }));
/** A line in a menu that does something. */
export const row = (ic, label, fn) => h('button.kt-row', { onclick: () => { play('tap'); fn(); } }, icon(ic), h('span', label));

/** The menu: rows of this game first, then what all tables have. */
export function menu(table, rows, { title = 'Menu', rules, quit = 'Give up this game' }) {
  const close = () => p.close();
  const p = panel(table, h('div.kt-menu', rows,
    rows.length ? h('hr') : null,
    toggle('Sound', soundOn, setSound),
    toggle('Vibration', hapticsOn, setHaptics),
    toggle('Faster rivals', () => Boolean(local.get(FAST, false)), (v) => local.set(FAST, v)),
    h('hr'),
    row('cheatsheet', 'How to play', () => { close(); rules(); }),
    row('feedback', 'Something is off?', () => { close(); openFeedback(); }),
    row('reset', quit, () => { close(); table.onAgain?.(); })), { title });
  return p;
}

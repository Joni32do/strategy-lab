/* The shell around every page: the top bar (the map home link, feedback
 * and the settings), popover menus, modal, drawer, bottom sheet and toasts. Pages
 * render into the outlet returned by initShell(). */

import { clear, h } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { SKINS, setSkin, skin } from '../skins/registry.js';
import { openFeedback } from './feedback.js';
import { setSound, soundOn } from '../fx/sound.js';
import { hapticsOn, setHaptics } from '../fx/haptics.js';
import { countNew } from '../secrets/found.js';

let layers = null;

export function brandMark(size = 30) {
  const s = `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
    <path d="M16 9 L9 21 M16 9 L23 21" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="16" cy="8" r="3.4" fill="var(--c-amber)"/>
    <circle cx="9" cy="22.5" r="3.4" fill="var(--p0)"/>
    <circle cx="23" cy="22.5" r="3.4" fill="var(--p1)"/></svg>`;
  return h('span.brand-mark', { html: s });
}

export function initShell(root, handlers) {
  clear(root);
  const header = h('header.topbar');
  const outlet = h('main.outlet');
  layers = {
    modal: h('div.modal-layer'),
    drawer: h('div.drawer-layer'),
    sheet: h('div.sheet-layer'),
    toasts: h('div.toasts'),
    pop: null,
  };
  const tabs = h('nav.tabbar', { 'aria-label': 'Rooms' },
    h('a', { href: '#/' }, icon('gamepad'), h('span', 'Play')),
    h('a', { href: '#/playground' }, icon('paw'), h('span', 'Playground')),
    h('a', { href: '#/secrets' }, icon('key'), h('span', 'Secrets'), h('i.tab-dot')));
  document.body.classList.toggle('has-new', countNew() > 0);
  root.append(header, outlet, tabs, layers.drawer, layers.sheet, layers.modal, layers.toasts);
  drawHeader(header, handlers);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closePop(); closeModal(); closeDrawer(); closeSheet(); }
  });
  document.addEventListener('click', (e) => {
    if (layers.pop && !layers.pop.contains(e.target) && !e.target.closest('[data-pop]')) closePop();
  });
  return outlet;
}

function drawHeader(header, handlers) {
  clear(header);
  header.append(...[
    h('a.home', { href: '#/', title: 'Home', 'aria-label': 'Home' }, brandMark(26), h('span.home-name', 'Strategy Lab')),
    h('span.grow'),
    store.dev ? h('span.chip.dev-chip', { title: 'Dev mode: edits reload live' }, icon('bolt'), 'dev') : null,
    h('button.bar-btn', { title: 'Feedback', 'aria-label': 'Feedback', onclick: () => openFeedback() }, icon('feedback')),
    h('button.bar-btn', { 'data-pop': 'settings', title: 'Settings', 'aria-label': 'Settings',
      onclick: (e) => settingsMenu(e.currentTarget, handlers) }, icon('settings')),
  ].filter(Boolean));
}

/* ------------------------------------------------------------------ popovers */
export function popover(anchor, content) {
  closePop();
  const r = anchor.getBoundingClientRect();
  const pop = h('div.popover', content);
  pop.style.top = `${r.bottom + 8 + window.scrollY}px`;
  pop.style.right = `${Math.max(12, window.innerWidth - r.right)}px`;
  document.body.append(pop);
  layers.pop = pop;
  return pop;
}

export function closePop() { if (layers?.pop) { layers.pop.remove(); layers.pop = null; } }

function settingsMenu(anchor, handlers) {
  const st = store.profile.settings;
  const themes = h('div.theme-row', SKINS.map((S) => h('button.theme-btn', {
    class: S.id === skin().id ? 'on' : '', dataset: { skin: S.id }, title: S.blurb,
    onclick: async () => {
      setSkin(S.id);
      for (const b of themes.children) b.classList.toggle('on', b.dataset.skin === S.id);
      await store.patch({ settings: { skin: S.id, skinPicked: true } });
      store.emit('skin', S.id);
    },
  }, h('span.swatch', { 'data-skin-swatch': S.id }), h('span', S.label))));
  const toggle = (label, on, change) => h('label.menu-item.toggle',
    h('input', { type: 'checkbox', checked: on, onchange: (e) => change(e.target.checked) }), h('strong', label));
  popover(anchor, h('div.menu',
    h('div.menu-title', 'Theme'), themes,
    h('div.menu-sep'),
    store.progress?.gated === false ? null : toggle('Open all games', st.unlockAll, async (on) => {
      await store.patch({ settings: { unlockAll: on } });
      toast(on ? 'All games are open.' : 'Games open as you play.', { timeout: 2500 });
    }),
    toggle('Sound', soundOn(), setSound),
    toggle('Vibration', hapticsOn(), setHaptics),
    toggle('Animations', st.motion !== false, (on) => store.patch({ settings: { motion: on } })),
    h('div.menu-sep'),
    h('button.menu-item', { onclick: () => { closePop(); handlers.cheatsheet(); } }, icon('cheatsheet'), h('strong', 'Concept cards')),
    h('a.menu-item', { href: '#/history', onclick: () => closePop() }, icon('history'), h('strong', 'Your games')),
    h('button.menu-item', { onclick: () => { closePop(); handlers.credits(); } }, icon('heart'), h('strong', 'Thank you')),
    h('button.menu-item.danger', { onclick: async () => {
      closePop();
      if (await confirmBox('Forget your profile, history, stars and concept cards?', 'Reset everything')) handlers.reset();
    } }, icon('reset'), h('strong', 'Reset progress'))));
}

/* --------------------------------------------------------------------- modal */
let modalClose = null;

export function modal(content, { wide = false, onClose, dismissable = true } = {}) {
  closeModal();
  const box = h('div.modal', { class: wide ? 'wide' : '', role: 'dialog' }, content);
  const scrim = h('div.scrim', { onclick: () => { if (dismissable) closeModal(); } });
  clear(layers.modal).append(scrim, box);
  layers.modal.classList.add('open');
  modalClose = () => {
    layers.modal.classList.remove('open');
    clear(layers.modal);
    modalClose = null;
    if (onClose) onClose();
  };
  return modalClose;
}

export function closeModal() { if (modalClose) modalClose(); }

export function confirmBox(text, okLabel = 'OK') {
  return new Promise((resolve) => {
    const done = (v) => { closeModal(); resolve(v); };
    modal(h('div.confirm', h('p', text), h('div.row.end',
      h('button.btn', { onclick: () => done(false) }, 'Cancel'),
      h('button.btn.primary', { onclick: () => done(true) }, okLabel))));
  });
}

/* -------------------------------------------------------------------- drawer */
let drawerClose = null;

export function drawer(content, { onClose } = {}) {
  closeDrawer();
  const panel = h('aside.drawer', content);
  const scrim = h('div.scrim', { onclick: () => closeDrawer() });
  clear(layers.drawer).append(scrim, panel);
  requestAnimationFrame(() => layers.drawer.classList.add('open'));
  drawerClose = () => {
    layers.drawer.classList.remove('open');
    setTimeout(() => { if (!drawerClose) clear(layers.drawer); }, 300);
    drawerClose = null;
    if (onClose) onClose();
  };
  return { panel, close: drawerClose };
}

export function closeDrawer() { if (drawerClose) drawerClose(); }

/* --------------------------------------------------------------------- sheet */
let sheetClose = null;

/* A panel that slides up from the bottom edge (the move log). */
export function sheet(content, { title = '', onClose } = {}) {
  closeSheet();
  const panel = h('div.sheet', { role: 'dialog', 'aria-label': title || null },
    h('header.sheet-head', h('strong', title),
      h('button.btn.ghost.icon-only.small', { onclick: () => closeSheet(), 'aria-label': 'Close' }, icon('close'))),
    h('div.sheet-body', content));
  const scrim = h('div.scrim', { onclick: () => closeSheet() });
  clear(layers.sheet).append(scrim, panel);
  requestAnimationFrame(() => layers.sheet.classList.add('open'));
  sheetClose = () => {
    layers.sheet.classList.remove('open');
    setTimeout(() => { if (!sheetClose) clear(layers.sheet); }, 300);
    sheetClose = null;
    if (onClose) onClose();
  };
  return { panel, close: sheetClose };
}

export function closeSheet() { if (sheetClose) sheetClose(); }

/* -------------------------------------------------------------------- toasts */
export function toast(content, { tone = 'info', timeout = 4200, icon: ic = null, actions = [] } = {}) {
  const el = h('div.toast', { class: `tone-${tone}` },
    ic ? h('span.toast-icon', icon(ic)) : null,
    h('div.toast-body', content),
    actions.length ? h('div.toast-actions', actions.map((a) => h('button.btn.small', {
      onclick: () => { a.onclick(); dismiss(); },
    }, a.label))) : null,
    h('button.toast-x', { onclick: () => dismiss(), 'aria-label': 'Dismiss' }, icon('close')));
  layers.toasts.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  let t = timeout ? setTimeout(dismiss, timeout) : 0;
  el.addEventListener('mouseenter', () => clearTimeout(t));
  el.addEventListener('mouseleave', () => { if (timeout) t = setTimeout(dismiss, 2000); });
  function dismiss() {
    clearTimeout(t);
    el.remove();
  }
  return dismiss;
}

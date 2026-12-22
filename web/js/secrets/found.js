/* Secrets: ideas you find by playing, not by reading.
 *
 * discover('seven') is called where something happens in a game. The first
 * time, a small ribbon says that you found something; the journal
 * (ui/secrets-page.js) keeps it. Until then the journal only shows a riddle. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { LIST } from './list.js';

const KEY = 'lab.secrets';
let have = null;
const load = () => (have ||= local.get(KEY, {}));

export const found = (id) => Boolean(load()[id]);
export const countFound = () => LIST.filter((x) => found(x.id)).length;
export const isNew = (id) => load()[id] === 1;
export function markRead() { const d = load(); for (const k of Object.keys(d)) d[k] = 2; local.set(KEY, d); }
export const countNew = () => LIST.filter((x) => isNew(x.id)).length;

const queue = [];
let showing = false;

/** Something was found. Quietly ignored the second time. */
export function discover(id, { quiet = false } = {}) {
  const item = LIST.find((x) => x.id === id);
  if (!item || found(id)) return false;
  load()[id] = 1;
  local.set(KEY, have);
  document.body.classList.add('has-new');
  if (!quiet) { queue.push(item); next(); }
  return true;
}

function next() {
  if (showing || !queue.length || typeof document === 'undefined') return;
  showing = true;
  const item = queue.shift();
  const el = h('a.secret-ribbon', { href: `#/secrets?open=${item.id}` }, icon('key'), h('span', h('small', 'Secret found'), h('b', item.title)));
  document.body.append(el);
  setTimeout(() => play('secret'), 250);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  setTimeout(() => el.classList.remove('in'), 3600);
  setTimeout(() => { el.remove(); showing = false; next(); }, 4100);
}

/* What goes on inside the islanders' heads. Opened by beating them. */
export const HEADS = Object.fromEntries(LIST.filter((x) => x.id.startsWith('head-')).map((x) => [x.id.slice(5), x]));

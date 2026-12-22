/* A small row of stars: earned ones filled. */

import { h } from '../dom.js';
import { icon } from '../icons.js';

export function starRow(n, max) {
  if (!max) return null;
  return h('span.stars', Array.from({ length: max }, (_, i) => icon('star', { cls: i < n ? '' : 'off' })));
}

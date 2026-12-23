/* Icons by name (web/assets/icons.json, built by scripts/build_icons.py
 * from the Lucide set). Games name their icon in Python: `icon = "dice"`. */

const NS = 'http://www.w3.org/2000/svg';
/* A few shapes the set lacks, drawn here. */
const EXTRA = {
  back: '<path d="m14.500 18-6-6 6-6"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.400"/>',
  swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  bulb: '<path d="M9 18h6M10 21.500h4"/><path d="M12 2.500a6.500 6.500 0 0 0-4 11.600c.8.700 1 1.300 1 2.400h6c0-1.100.2-1.700 1-2.400a6.500 6.500 0 0 0-4-11.600Z"/>',
  owl: '<path d="M4 4.500c2 .2 3.300.8 4.500 1.800a9 9 0 0 1 7 0c1.200-1 2.500-1.600 4.500-1.800-.6 2 .3 3.800.3 7.500a8.300 8.300 0 0 1-16.600 0c0-3.700.9-5.500.3-7.500Z"/><circle cx="8.700" cy="11" r="2"/><circle cx="15.300" cy="11" r="2"/><path d="m12 13.500-1 1.500 1 1.500 1-1.500Z"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4Z"/><path d="M15.500 9a4 4 0 0 1 0 6"/><path d="M18.500 6a8 8 0 0 1 0 12"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4Z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>',
  paw: '<ellipse cx="12" cy="16" rx="4.500" ry="3.800"/><circle cx="5.800" cy="11.500" r="1.700"/><circle cx="9.500" cy="7" r="1.800"/><circle cx="14.500" cy="7" r="1.800"/><circle cx="18.200" cy="11.500" r="1.700"/>',
  key: '<circle cx="8" cy="15.500" r="4.500"/><path d="m11.300 12.200 8.200-8.200M16 7.500l3 3"/>',
};
let ICONS = {};

export async function loadIcons() {
  try {
    ICONS = { ...EXTRA, ...(await (await fetch('assets/icons.json')).json()) };
  } catch {
    ICONS = { ...EXTRA };
  }
}

export function hasIcon(name) { return Boolean(ICONS[name]); }

export function icon(name, opts = {}) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', opts.stroke || 2);
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('class', `icon ${opts.cls || ''}`.trim());
  if (opts.size) { el.setAttribute('width', opts.size); el.setAttribute('height', opts.size); }
  el.innerHTML = ICONS[name] || ICONS.puzzle || '';
  return el;
}

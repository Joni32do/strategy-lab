/* A small knock in the hand. Android has navigator.vibrate. Safari on the
 * iPhone has not, but a switch control ticks when it flips (iOS 17.4 and
 * later), so a hidden one is flipped inside the tap. Where neither exists,
 * nothing happens. */

import { local } from '../dom.js';

let label = null;
let on = local.get('lab.haptics', true);

export const hapticsOn = () => on;
export function setHaptics(v) { on = v; local.set('lab.haptics', v); if (v) knock(); }

function tick() {
  if (!label) {
    const input = document.createElement('input');
    input.type = 'checkbox'; input.setAttribute('switch', ''); input.id = 'haptic-switch'; input.tabIndex = -1;
    label = document.createElement('label');
    label.htmlFor = input.id; label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0;pointer-events:none';
    label.append(input); document.body.append(label);
  }
  label.click();
}

/** kind: light, firm or a pattern in ms ([on, off, on]). */
export function knock(kind = 'light') {
  if (!on || navigator.userActivation?.hasBeenActive === false) return;   // browsers refuse before the first tap
  try {
    if (navigator.vibrate) navigator.vibrate(Array.isArray(kind) ? kind : kind === 'firm' ? 22 : 9);
    else tick();
  } catch { /* fine without */ }
}

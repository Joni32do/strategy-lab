/* Available skins, the default first. To add one: subclass Skin, add tokens
 * to css/skins.css, list the class here. */

import { LabSkin } from './lab.js';
import { PaperSkin } from './paper.js';
import { MinimalSkin } from './minimal.js';

export const SKINS = [PaperSkin, LabSkin, MinimalSkin];
export const DEFAULT_SKIN = PaperSkin.id;

let active = new PaperSkin();

export function setSkin(id) {
  const Cls = SKINS.find((s) => s.id === id) || PaperSkin;
  active = new Cls();
  active.apply();
  // The browser chrome (Android status bar, desktop PWA title bar) takes the top bar's color.
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bar) meta.content = bar;
  return active;
}

export function skin() { return active; }

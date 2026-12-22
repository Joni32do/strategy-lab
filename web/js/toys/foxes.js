/* Fox trails: paint an arrow on every field with your finger, then let 100
 * foxes run. On ice they slip, so a trail is not enough: a fox that ends up
 * somewhere else needs an arrow there too. That "answer for every
 * situation" is what a policy is, and the owl shows how it is computed. */

import { h, local, sleep } from '../dom.js';
import { icon } from '../icons.js';
import { play } from '../fx/sound.js';
import { knock } from '../fx/haptics.js';
import { confetti } from '../ui/celebrate.js';
import { discover } from '../secrets/found.js';
import { face } from '../kiesel/art.js';
import { LEVELS, chanceHome, ends, parse, solve, walk } from './trail-model.js';

const KEY = 'lab.foxes';
const TURN = [0, 90, 180, 270];
const FOX = '<svg viewBox="0 0 60 60"><path d="M9 26 12 5 26 16H34L48 5 51 26Z" fill="#c84a08"/><circle cx="30" cy="32" r="20" fill="#e8590c"/><path d="M12 37Q21 30 30 43 39 30 48 37 43 53 30 53 17 53 12 37Z" fill="#fff"/><circle cx="22" cy="30" r="3" fill="#23263d"/><circle cx="38" cy="30" r="3" fill="#23263d"/><circle cx="30" cy="42" r="3.600" fill="#23263d"/></svg>';
const PIC = {
  S: FOX,
  D: '<svg viewBox="0 0 60 60"><path d="M6 52Q4 20 30 16 56 20 54 52Z" fill="#8a5a30"/><path d="M18 52Q17 32 30 31 43 32 42 52Z" fill="#3b2414"/><path d="M14 22 30 8 46 22" stroke="#5e9f3e" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  T: '<svg viewBox="0 0 60 60"><circle cx="30" cy="32" r="21" fill="#4a3526"/><path d="M12 32l6-9 6 9 6-9 6 9 6-9 6 9" fill="none" stroke="#d7dee8" stroke-width="4.500" stroke-linejoin="round"/><path d="M14 40l5.500 7 5.500-7 5.500 7 5.500-7 5.500 7 4-6" fill="none" stroke="#d7dee8" stroke-width="4.500" stroke-linejoin="round"/></svg>',
  '#': '<svg viewBox="0 0 60 60"><path d="M8 46 16 22 32 13 48 24 53 46Z" fill="#8494ad"/><path d="M16 22 32 13 34 32 20 40Z" fill="#b8c5d8"/></svg>',
};

export function mount(root, { side }) {
  let at = Math.min(LEVELS.length - 1, local.get(`${KEY}.at`, 0));
  let gone = false;
  const stars = () => local.get(`${KEY}.stars`, {});

  function level() {
    const L = LEVELS[at]; const m = parse(L);
    const best = solve(m); const top = chanceHome(m, best.best);
    const arrows = m.cell.map(() => -1);
    let running = false; let owl = false;
    side.replaceChildren(h('button.toy-lv', { onclick: () => pickLevel() }, `${at + 1}/${LEVELS.length}`));

    const cells = m.cell.map((c, i) => h('div.fx-cell', { class: { '.': 'grass', S: 'grass', '~': 'ice', T: 'grass', D: 'grass', '#': 'grass', '*': 'grass' }[c], dataset: { i } },
      h('u'), PIC[c] ? h('span', { html: PIC[c] }) : null, h('b.arrow', { html: '<svg viewBox="0 0 40 40"><path d="M20 33V9M10 18 20 8 30 18" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>' })));
    const grid = h('div.fx-grid', { style: { '--w': m.W, '--h': m.H } }, cells);
    const canvas = h('canvas.fx-run');
    const field = h('div.fx-field', { style: { '--ratio': m.W / m.H } }, grid, canvas);
    const line = h('p.toy-line', L.tip);
    const go = h('button.toy-go', { onclick: () => release() }, 'Let 100 foxes run');
    const owlBtn = h('button.toy-round', { 'aria-label': 'What does the owl see?', onclick: () => see(), html: face('owl', 'think', 44) });
    const wipe = h('button.toy-round', { 'aria-label': 'Clear', onclick: () => { play('card'); arrows.fill(-1); draw(); } }, icon('reset'));
    root.replaceChildren(h('div.fx', h('h2', L.name), field, line, h('div.toy-row', wipe, go, owlBtn)));

    const draw = () => cells.forEach((c, i) => {
      c.classList.toggle('set', arrows[i] >= 0);
      if (arrows[i] >= 0) c.style.setProperty('--r', `${TURN[arrows[i]]}deg`);
      c.classList.toggle('start', i === m.start);
    });
    draw();

    /* Drawing: a drag leaves arrows behind it, a tap turns one. */
    let from = -1; let moved = false;
    const hit = (e) => { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.fx-cell'); return c && grid.contains(c) ? +c.dataset.i : -1; };
    const ok = (i) => i >= 0 && m.cell[i] !== '#' && !ends(m, i);
    grid.addEventListener('pointerdown', (e) => { if (running) return; from = hit(e); moved = false; grid.setPointerCapture?.(e.pointerId); });
    grid.addEventListener('pointermove', (e) => {
      if (from < 0) return;
      const j = hit(e);
      if (j < 0 || j === from) return;
      const dx = (j % m.W) - (from % m.W); const dy = Math.floor(j / m.W) - Math.floor(from / m.W);
      const a = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      if (ok(from)) { arrows[from] = a; play('tap'); knock(); draw(); }
      from = m.cell[j] === '#' ? -1 : j; moved = true;
    });
    const up = () => { if (from >= 0 && !moved && ok(from)) { arrows[from] = (arrows[from] + 1) % 4; play('pop'); knock(); draw(); } from = -1; };
    grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', () => { from = -1; });

    async function release() {
      if (running) return;
      if (arrows[m.start] < 0) { line.textContent = 'The foxes wait at the bottom. Draw a trail from there.'; play('no'); return; }
      running = true; go.disabled = true; owlOff();
      const runs = Array.from({ length: 100 }, () => walk(m, arrows));
      const n = { home: 0, trap: 0, lost: 0 };
      const box = field.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = box.width * dpr; canvas.height = box.height * dpr;
      const c = canvas.getContext('2d'); const u = (box.width * dpr) / m.W;
      const fox = runs.map((r, k) => ({ ...r, t0: k * 14, jx: (Math.random() - 0.5) * 0.44, jy: (Math.random() - 0.5) * 0.44, done: false }));
      const step = 105; const t0 = performance.now();
      play('shake');
      await new Promise((finish) => {
        const frame = (now) => {
          if (gone) { finish(); return; }
          c.clearRect(0, 0, canvas.width, canvas.height);
          let live = 0;
          for (const f of fox) {
            const t = (now - t0 - f.t0) / step;
            if (t < 0) { live += 1; continue; }
            const k = Math.min(Math.floor(t), f.path.length - 1); const next = Math.min(k + 1, f.path.length - 1); const q = Math.min(1, t - k);
            if (k >= f.path.length - 1 && !f.done) { f.done = true; n[f.end] += 1; if (n.home % 12 === 1 && f.end === 'home') play('gain', Math.floor(n.home / 12)); if (f.end === 'trap' && n.trap % 8 === 1) play('ouch'); }
            if (!f.done) live += 1;
            if (f.done && f.end !== 'lost') continue;
            const x = ((f.path[k] % m.W) * (1 - q) + (f.path[next] % m.W) * q + 0.5 + f.jx) * u;
            const y = (Math.floor(f.path[k] / m.W) * (1 - q) + Math.floor(f.path[next] / m.W) * q + 0.5 + f.jy) * u;
            drawFox(c, x, y - Math.abs(Math.sin(t * 3.1)) * u * 0.06, u * 0.115, f.done);
          }
          line.textContent = `${n.home} home${n.trap ? `, ${n.trap} trapped` : ''}`;
          if (live && now - t0 < 11000) requestAnimationFrame(frame); else finish();
        };
        requestAnimationFrame(frame);
      });
      if (gone) return;
      for (const f of fox) if (!f.done) { f.done = true; n[f.end] += 1; }
      running = false; go.disabled = false;
      const s = n.home >= 100 * top - 4 ? 3 : n.home >= 80 * top ? 2 : n.home >= 50 * top ? 1 : 0;
      const all = stars(); if (s > (all[at] || 0)) { all[at] = s; local.set(`${KEY}.stars`, all); }
      if (n.home >= 90 && m.cell.includes('~')) discover('foxes');
      play(s === 3 ? 'win' : s ? 'star' : 'lose'); if (s === 3) confetti(70);
      line.replaceChildren(h('b', `${n.home} of 100 home`), n.trap ? `, ${n.trap} trapped` : '', n.lost ? `, ${n.lost} lost their way` : '', h('span.fx-stars', [0, 1, 2].map((i) => icon('star', { cls: i < s ? '' : 'off' }))));
      if (s >= 2 && at < LEVELS.length - 1) go.replaceWith(h('button.toy-go', { onclick: () => { play('tap'); at += 1; local.set(`${KEY}.at`, at); level(); } }, 'Next forest'));
      else if (n.lost > 8) line.append(h('small', 'Lost foxes stood on a field without an arrow, or ran in circles.'));
    }

    function owlOff() { owl = false; for (const c of cells) { c.classList.remove('seen'); c.style.removeProperty('--v'); } }
    /* The owl's view: how good is every field? It starts at the den and
     * spreads, one step per sweep. Then the best arrows. */
    async function see() {
      if (running) return;
      play('tap');
      if (owl) { owlOff(); line.textContent = L.tip; return; }
      owl = true;
      line.textContent = 'Vera starts at the den: "Next to home is good. Next to that is almost as good..."';
      const show = Math.min(best.film.length, 26);
      for (let k = 0; k < show && owl && !gone; k++) {
        const v = best.film[Math.min(best.film.length - 1, k)];      // v ** 7: 0.9 and 0.99 should look different
        cells.forEach((c, i) => { if (m.cell[i] !== '#') { c.classList.add('seen'); c.style.setProperty('--v', (v[i] ** 7).toFixed(3)); } });
        if (k < 9) play('gain', k);
        await sleep(k < 9 ? 230 : 60);
      }
      if (!owl || gone) return;
      const good = best.best.filter((a, i) => a >= 0 && a === arrows[i]).length; const all = best.best.filter((a) => a >= 0).length;
      line.replaceChildren(`The brighter, the better the chance to get home. ${good} of your ${all} arrows are the ones Vera would paint. `,
        h('button.toy-link', { onclick: () => { best.best.forEach((a, i) => { if (a >= 0) arrows[i] = a; }); draw(); play('flip'); } }, 'Show hers'));
    }
  }

  function pickLevel() {
    play('tap');
    const s = stars();
    root.replaceChildren(h('div.fx-levels', LEVELS.map((L, i) => h('button', { class: i === at ? 'on' : '', onclick: () => { play('pop'); at = i; local.set(`${KEY}.at`, i); level(); } },
      h('b', String(i + 1)), h('span', L.name), h('span.fx-stars', [0, 1, 2].map((k) => icon('star', { cls: k < (s[i] || 0) ? '' : 'off' })))))));
  }
  level();
  return () => { gone = true; };
}

function drawFox(c, x, y, r, lost) {
  c.globalAlpha = lost ? 0.45 : 1;
  c.fillStyle = '#e8590c';
  c.beginPath(); c.moveTo(x - r, y - r * 0.3); c.lineTo(x - r * 0.85, y - r * 1.55); c.lineTo(x - r * 0.1, y - r * 0.8); c.lineTo(x + r * 0.1, y - r * 0.8); c.lineTo(x + r * 0.85, y - r * 1.55); c.lineTo(x + r, y - r * 0.3); c.closePath(); c.fill();
  c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y + r * 0.45, r * 0.52, 0, 6.3); c.fill();
  c.fillStyle = '#1b1d31'; c.beginPath(); c.arc(x, y + r * 0.2, r * 0.17, 0, 6.3); c.arc(x - r * 0.42, y - r * 0.18, r * 0.14, 0, 6.3); c.arc(x + r * 0.42, y - r * 0.18, r * 0.14, 0, 6.3); c.fill();
  c.globalAlpha = 1;
}

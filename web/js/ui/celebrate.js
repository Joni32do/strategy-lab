/* Celebrations: short toasts for unlocks, stars and concept cards, and a
 * little confetti. Listens to store 'achieved'. */

import { api } from '../api.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { go } from '../router.js';
import { toast } from './shell.js';
import { openCheatsheet } from './cheatsheet.js';

const details = {};

async function challengeTitle(gameId, cid) {
  try {
    details[gameId] ||= await api.game(gameId);
    return details[gameId].challenges.find((c) => c.id === cid)?.title || cid;
  } catch {
    return cid;
  }
}

/* Everything one game earned goes into one short toast. */
export function initCelebrate() {
  store.on('achieved', async (a) => {
    const parts = [];
    const actions = [];
    const stars = Object.entries(a.stars || {}).flatMap(([g, ids]) => ids.map((cid) => [g, cid]));
    if (stars.length === 1) parts.push(await challengeTitle(...stars[0]));
    else if (stars.length) parts.push(`${stars.length} stars`);
    const cards = a.concepts || [];
    if (cards.length === 1) {
      const c = (await store.loadConcepts(true)).concepts.find((x) => x.id === cards[0]);
      parts.push(`New card: ${c?.title || cards[0]}`);
    } else if (cards.length) {
      parts.push(`${cards.length} new cards`);
    }
    if (cards.length) actions.push({ label: 'Cards', onclick: () => openCheatsheet(cards[0]) });
    const games = a.games || [];
    if (games.length === 1) parts.push(`${store.gameMeta(games[0])?.name || games[0]} unlocked`);
    else if (games.length) parts.push(`${games.length} games unlocked`);
    if (games.length) actions.push({ label: 'Play', onclick: () => go(`/game/${games[0]}`) });
    if (parts.length) {
      toast(parts.join(' \u{B7} '), {
        icon: stars.length ? 'star' : games.length ? 'unlock' : 'cheatsheet',
        tone: stars.length ? 'star' : 'good', timeout: 6000, actions,
      });
    }
    if (a.chapters?.length) confetti(90);
    else if (stars.length) confetti(40);
  });
}

/* A short burst of confetti. Respects the animation setting. */
export function confetti(count = 70, at = null) {
  if (document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = h('canvas.confetti');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const W = (canvas.width = innerWidth);
  const H = (canvas.height = innerHeight);
  const styles = getComputedStyle(document.documentElement);
  const colors = ['--p0', '--p1', '--p2', '--p3', '--p4', '--c-amber'].map((v) => styles.getPropertyValue(v).trim() || '#fff');
  const parts = Array.from({ length: count }, () => ({
    x: at ? at.x : W / 2 + (Math.random() - 0.5) * W * 0.3, y: at ? at.y : H * 0.35,
    vx: (Math.random() - 0.5) * (at ? 9 : 14), vy: -Math.random() * (at ? 8 : 13) - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6, h: 4 + Math.random() * 4,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now();
  function frame(t) {
    const dt = Math.min(2, (t - (frame.last || t)) / 16.7);
    frame.last = t;
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.35 * dt;
      p.vx *= 0.99;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (t - t0 < 2200) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

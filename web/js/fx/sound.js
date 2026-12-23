/* Sounds, made on the spot with WebAudio. No files, nothing to download,
 * and the phone's silent switch mutes them.
 *
 *   play('pop')              one of SOUNDS below
 *   play('gain', 3)          a step up the scale: card after card climbs
 *   setSound(false)          remembered on this device
 *
 * iOS only starts audio inside a tap, so unlock() runs on the first one. */

import { local } from '../dom.js';

let ctx = null;
let out = null;
let noiseBuf = null;
let on = local.get('lab.sound', true);

export const soundOn = () => on;
export function setSound(v) { on = v; local.set('lab.sound', v); if (v) { unlock(); play('pop'); } }

export function unlock() {
  if (!on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16; squash.ratio.value = 5;
    out = ctx.createGain(); out.gain.value = 0.55;
    out.connect(squash); squash.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => null);
}
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
}

/* One note: a waveform with a quick attack and a soft tail. */
function tone(f, at, len, { type = 'sine', vol = 0.3, to = 0, attack = 0.004 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
}

/* A puff of filtered noise: wood, paper, wings, sea. */
function puff(at, len, { f = 1200, q = 1, vol = 0.3, to = 0, kind = 'bandpass' } = {}) {
  const t = ctx.currentTime + at;
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const b = ctx.createBiquadFilter(); b.type = kind; b.Q.value = q; b.frequency.setValueAtTime(f, t);
  if (to) b.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  n.connect(b); b.connect(g); g.connect(out); n.start(t, Math.random() * 0.8); n.stop(t + len + 0.02);
}

/* A five-note scale never sounds wrong, however fast the cards come. */
const SCALE = [0, 2, 4, 7, 9];
const note = (i, base = 392) => base * 2 ** ((SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);

export const SOUNDS = {
  tap: () => tone(620, 0, 0.05, { type: 'triangle', vol: 0.12 }),
  pop: () => tone(420, 0, 0.09, { to: 760, vol: 0.25 }),
  no: () => { tone(196, 0, 0.12, { type: 'triangle', vol: 0.25 }); tone(165, 0.09, 0.16, { type: 'triangle', vol: 0.25 }); },
  shake: () => { for (let i = 0; i < 5; i++) puff(i * 0.055, 0.035, { f: 2400 + 700 * Math.random(), q: 5, vol: 0.35 }); },
  land: () => { puff(0, 0.05, { f: 1500, q: 3, vol: 0.6 }); tone(190, 0, 0.07, { type: 'triangle', vol: 0.35, to: 120 }); },
  gain: (i = 0) => { tone(note(i), 0, 0.22, { type: 'triangle', vol: 0.28 }); tone(note(i) * 2, 0.012, 0.14, { vol: 0.09 }); },
  rival: (i = 0) => tone(note(i, 262), 0, 0.12, { vol: 0.07 }),
  pebble: () => { tone(1250, 0, 0.05, { type: 'triangle', vol: 0.2, to: 900 }); tone(980, 0.07, 0.06, { type: 'triangle', vol: 0.12, to: 740 }); },
  road: () => { puff(0, 0.07, { f: 700, q: 2, vol: 0.55 }); tone(150, 0, 0.1, { type: 'triangle', vol: 0.4, to: 95 }); puff(0.11, 0.05, { f: 900, q: 2, vol: 0.35 }); },
  village: () => { SOUNDS.road(); [0, 2, 4].forEach((n, i) => tone(note(n + 2), 0.12 + i * 0.07, 0.25, { type: 'triangle', vol: 0.25 })); },
  town: () => { SOUNDS.road(); [0, 2, 3, 5].forEach((n, i) => tone(note(n + 2), 0.1 + i * 0.075, 0.34, { type: 'triangle', vol: 0.28 })); puff(0.4, 0.4, { f: 5200, q: 1, vol: 0.09 }); },
  card: () => { puff(0, 0.16, { f: 900, to: 3600, q: 1.4, vol: 0.32 }); },
  flip: () => { puff(0, 0.09, { f: 2600, q: 1, vol: 0.3 }); [4, 6, 9].forEach((n, i) => tone(note(n), 0.08 + i * 0.06, 0.3, { vol: 0.16 })); },
  wings: () => { for (let i = 0; i < 6; i++) puff(i * 0.09, 0.07, { f: 420 + 60 * (i % 2), q: 1.2, vol: 0.5, kind: 'lowpass' }); },
  bird: () => { for (let i = 0; i < 3; i++) { tone(1500 + 120 * i, i * 0.09, 0.06, { type: 'sawtooth', vol: 0.09, to: 900 }); } },
  ouch: () => { tone(330, 0, 0.16, { type: 'triangle', vol: 0.3, to: 220 }); tone(220, 0.14, 0.26, { type: 'triangle', vol: 0.3, to: 147 }); },
  deal: () => { tone(note(5), 0, 0.1, { type: 'triangle', vol: 0.25 }); tone(note(7), 0.08, 0.22, { type: 'triangle', vol: 0.28 }); },
  coin: () => { tone(988, 0, 0.07, { type: 'square', vol: 0.07 }); tone(1319, 0.07, 0.22, { type: 'square', vol: 0.07 }); },
  turn: () => { tone(note(3), 0, 0.12, { type: 'triangle', vol: 0.2 }); tone(note(5), 0.1, 0.2, { type: 'triangle', vol: 0.22 }); },
  secret: () => [7, 9, 10, 12].forEach((n, i) => tone(note(n), i * 0.07, 0.4, { vol: 0.13 })),
  star: () => [5, 7, 9].forEach((n, i) => tone(note(n), i * 0.06, 0.25, { type: 'triangle', vol: 0.2 })),
  clack: (i = 0) => { puff(0, 0.045, { f: 1100 + 90 * i, q: 3, vol: 0.6 }); tone(210 + 26 * i, 0, 0.08, { type: 'triangle', vol: 0.4, to: 130 + 16 * i }); },
  chug: () => puff(0, 0.09, { f: 520, q: 0.8, vol: 0.32, kind: 'lowpass' }),
  whistle: () => { for (const [t, l] of [[0, 0.15], [0.21, 0.42]]) for (const [f, v] of [[740, 0.16], [932, 0.12], [1110, 0.08]]) tone(f, t, l, { type: 'triangle', vol: v, attack: 0.03 }); },
  win: () => { [0, 2, 4, 5, 4, 5, 7, 10].forEach((n, i) => { tone(note(n), i * 0.12, 0.34, { type: 'triangle', vol: 0.3 }); tone(note(n - 5), i * 0.12, 0.3, { vol: 0.13 }); }); puff(0.9, 0.9, { f: 6000, q: 0.8, vol: 0.1 }); },
  lose: () => [5, 4, 2, 0].forEach((n, i) => tone(note(n, 294), i * 0.19, 0.4, { type: 'triangle', vol: 0.22 })),
};

export function play(name, arg) {
  if (!on || !ctx || ctx.state !== 'running') return;
  try { SOUNDS[name]?.(arg); } catch { /* a missed sound is no reason to stop a game */ }
}

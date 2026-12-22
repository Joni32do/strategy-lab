/* Lumi, the apprentice: a rival who starts with an almost empty head and
 * learns from lessons. A lesson is self-play in a worker (lumi-worker.js):
 * Lumi plays herself, looks at what winners had, and adjusts her weights.
 * Same loop as scripts/train_kiesel.mjs, small enough for a phone. */

import { local } from '../dom.js';
import { FEATURES } from './brain.js';
import { newMind } from './rivals.js';
import { CLASSES } from './exam.js';

const KEY = 'lab.lumi';

/* What a lesson can be about. A topic opens a few numbers for her; how much
 * each one matters she finds out alone. */
export const TOPICS = [
  { id: 'earn', name: 'Earning cards', text: 'How much the land pays per roll', on: ['income', 'kinds'] },
  { id: 'mix', name: 'A good mix', text: 'Wood with clay, grain with ore', on: ['mix', 'build', 'grow'] },
  { id: 'room', name: 'Free corners', text: 'Where the next village could stand', on: ['spot0', 'spots', 'spot1', 'spot2'] },
  { id: 'hand', name: 'Cards in hand', text: 'How close the next building is', on: ['cards', 'excess', 'nearTown', 'nearVillage', 'nearCard'] },
  { id: 'road', name: 'Long roads', text: 'The longest road and who has it', on: ['road', 'roadTop'] },
  { id: 'secret', name: 'Scarecrows', text: 'Played and hidden cards', on: ['bird', 'birdTop', 'secret'] },
  { id: 'dock', name: 'Docks and pebbles', text: 'Cheap ways to swap', on: ['dock', 'pebbles'] },
  { id: 'magpie', name: 'The magpie', text: 'Land that pays nothing', on: ['blocked'] },
];
/* She knows that points are good. Everything else she has to find out. */
const START = ['points', 'points2'];
export const maskOf = (topics) => {
  const on = new Set([...START, ...TOPICS.filter((t) => topics.includes(t.id)).flatMap((t) => t.on)]);
  return FEATURES.map(([id]) => on.has(id));
};
const V = 3;
/* cls: her school class (exam.js CLASSES), exams: [{id, won, of}]. */
const baby = () => ({ v: V, w: FEATURES.map(([id]) => (id === 'points' ? 1.5 : 0)), topics: [], lessons: 0, games: 0, cls: 0, exams: [] });

export const lumi = () => { const l = local.get(KEY); return l?.v === V && l.w?.length === FEATURES.length ? l : baby(); };
export const resetLumi = () => local.remove(KEY);
export const lumiMind = () => ({ ...newMind('lumi'), w: lumi().w });
export const PASS = 1 / 3;

/** One lesson, about a new topic or (topic = null) more practice, and the
 * exam of her class. onStep(step) reports progress. Resolves to
 * {before, after, exam: {id, won, of, passed}}. */
export function lesson(topic = null, { games = 32, tests = 30, onStep = () => null } = {}) {
  const old = lumi();
  const topics = topic && !old.topics.includes(topic) ? [...old.topics, topic] : old.topics;
  const against = CLASSES[Math.min(old.cls, CLASSES.length - 1)];
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./lumi-worker.js', import.meta.url), { type: 'module' });
    w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'The lesson could not start.')); };
    w.onmessage = ({ data }) => {
      if (data.step) { onStep(data.step); return; }
      w.terminate();
      const passed = data.won >= PASS * tests;
      const e = { id: against, won: data.won, of: tests, passed };
      const after = { v: V, w: data.w, topics, lessons: old.lessons + 1, games: old.games + games, cls: Math.min(CLASSES.length, old.cls + (passed ? 1 : 0)), exams: [...old.exams, e].slice(-30) };
      local.set(KEY, after);
      ok({ before: old, after, exam: e });
    };
    w.postMessage({ w: old.w, mask: maskOf(topics), lessons: old.lessons, games, tests, against });
  });
}

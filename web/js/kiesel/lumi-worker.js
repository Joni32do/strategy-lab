/* A lesson for Lumi, off the main thread: practice, then an exam. */
import { practice } from './learn.js';
import { exam } from './exam.js';

self.onmessage = ({ data }) => {
  const onStep = (step) => self.postMessage({ step });
  const w = practice({ ...data, onStep });
  self.postMessage({ w, won: exam(w, data.against, { games: data.tests, seed: data.lessons + 1, onStep }) });
};

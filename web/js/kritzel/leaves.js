/* What a kept letter is worth, in points on the next two moves. Learned from
 * games against itself: node scripts/kritzel_lab.mjs learn (do not edit).
 * Index = letter code, 30 = blank. first: one copy, again: every further one,
 * gap: per letter that vowels and consonants are out of balance. */
export const LEAVES = {
  de: { first: [0, -0.1, -2.4, -5.4, -0.1, 1.7, -2.9, -2.3, -0.9, 0.4, 4.9, -1.6, -2, -1, -0.5, -1.2, -0.1, -7.5, 0.3, -0.1, -0.2, 0.7, -3.1, -3.2, 6.1, 2.7, -1.9, -4, 5, -3.4, 11.9],
    again: [0, -4.4, -6.2, 2.7, -5, -2.3, 2.7, -5.1, -4.9, -4.3, 2.7, 2.7, -5, -3, -5.6, -3.6, 2.7, 2.7, -3.7, -2.1, -1.9, -5.4, 2.7, 2.7, 2.7, 2.7, 2.7, 2.7, 2.7, 2.7, 6], gap: -1.4 },
  en: { first: [0, 1.9, -1.3, -2.8, -0.7, 1.3, -0.3, -3.3, 0.2, 0, 5.1, -0.8, -2.7, -2, -2.1, 0.1, -2.4, -5.3, -1.6, 2.8, -2.2, 0.1, -4.1, -0.6, 4.7, 1.5, 1.7, 2, 2, 2, 12.3],
    again: [0, -3, 2, -4.2, -3.3, -3.8, 2, -2.5, -4.7, -4.3, 2, 2, -4.8, -4.4, -6.1, -3.4, -4.1, 2, -6.3, -2.4, -5.9, -3.4, 2, 2, 2, 2, 2, 2, 2, 2, 9.3], gap: -1.1 },
};

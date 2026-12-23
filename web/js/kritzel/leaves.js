/* What a kept letter is worth, in points on the next two moves. Learned from
 * games against itself: node scripts/kritzel_lab.mjs learn (do not edit).
 * Index = letter code, 30 = blank. first: one copy, again: every further one,
 * gap: per letter that vowels and consonants are out of balance. */
export const LEAVES = {
  de: { first: [0, 0.6, -2, -6.2, -0.7, 2.1, -3.1, -1.6, -1.8, 0, 5.2, -1.3, -2.5, -0.6, -0.5, -1.1, -1.2, -7, 0.2, 0.1, -0.4, 0, -2.5, -4.4, 6.5, 2.6, -1.8, -4.2, 3.9, -2.7, 11.8],
    again: [0, -4.2, -4.6, 2.6, -6.3, -2.5, 2.6, -5, -5.9, -5.3, 2.6, 2.6, -4.3, -3.6, -4.4, -2.1, 2.6, 2.6, -6.8, -4.5, -4.4, -4.3, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 4.7], gap: -1.6 },
  en: { first: [0, 1.9, -1.6, -2.7, -1.1, 1.2, -0.3, -4.2, -0.4, 0.3, 5.8, -1.4, -3.4, -2.5, -2.3, -0.3, -2.6, -5.3, -1.4, 3, -1.1, 0.1, -3.8, 0.5, 5.6, 3.1, 0.8, 1.9, 1.9, 1.9, 12.5],
    again: [0, -2.2, 1.9, -6, -3.7, -2.6, 1.9, -3.9, -4.2, -3.8, 1.9, 1.9, -3.2, -3.7, -6.1, -4.2, -3.6, 1.9, -6, -0.2, -5.4, -5, 1.9, 1.9, 1.9, 1.9, 1.9, 1.9, 1.9, 1.9, 3.3], gap: -1.3 },
};

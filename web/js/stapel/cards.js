/* The cards of Stapel, a game of building a deck. The islanders of Kiesel
 * are the cards you buy. Numbers here are the whole rulebook: what a card
 * gives, and in `then` what happens after that (engine.js). */

export const CARDS = {
  /* money */
  penny: { name: 'Penny', cost: 0, coins: 1, kind: 'money' },
  silver: { name: 'Silver', cost: 3, coins: 2, kind: 'money' },
  gold: { name: 'Gold', cost: 6, coins: 3, kind: 'money' },
  /* points: worth nothing while you play, everything at the end */
  hut: { name: 'Hut', cost: 2, points: 1, kind: 'land' },
  house: { name: 'House', cost: 5, points: 3, kind: 'land' },
  castle: { name: 'Castle', cost: 8, points: 6, kind: 'land' },
  nettle: { name: 'Nettle', cost: 0, points: -1, kind: 'nettle' },
  /* people and things */
  broom: { name: 'Broom', cost: 2, kind: 'act', then: 'sweep', text: 'Throw up to 4 cards out of your deck, for good.' },
  umbrella: { name: 'Umbrella', cost: 2, kind: 'act', cards: 2, guard: true, text: 'In your hand, it keeps nettles and the tax man away.' },
  pip: { name: 'Pip', cost: 3, kind: 'act', cards: 1, acts: 2, text: 'Runs ahead. Two more cards may follow.' },
  bench: { name: 'Workbench', cost: 3, kind: 'act', then: 'make', upto: 4, text: 'Take any card that costs up to 4.' },
  hilde: { name: 'Hilde', cost: 4, kind: 'act', cards: 3, text: 'Bakes three new cards.' },
  rocco: { name: 'Rocco', cost: 4, kind: 'act', coins: 2, then: 'tax', text: 'Everybody else keeps only 3 cards.' },
  lumi: { name: 'Lumi', cost: 4, kind: 'act', then: 'twice', text: 'Play another card from your hand twice.' },
  tinker: { name: 'Tinker', cost: 4, kind: 'act', then: 'swap', text: 'Throw a card out and take one that costs up to 2 more.' },
  brack: { name: 'Brack', cost: 5, kind: 'act', cards: 1, acts: 1, buys: 1, coins: 1, text: 'A bit of everything, straight from the harbor.' },
  fair: { name: 'Fair', cost: 5, kind: 'act', acts: 2, buys: 1, coins: 2, text: 'Money, and time to spend it.' },
  vera: { name: 'Vera', cost: 5, kind: 'act', cards: 2, acts: 1, text: 'Two cards, and the turn goes on.' },
  magpie: { name: 'Magpie', cost: 5, kind: 'act', cards: 2, then: 'nettles', text: 'Everybody else gets a nettle.' },
};
export const IDS = Object.keys(CARDS);
export const MONEY = ['penny', 'silver', 'gold'];
export const LANDS = ['hut', 'house', 'castle'];
export const PEOPLE = IDS.filter((id) => CARDS[id].kind === 'act');

/** Eight people per game. The first set is a friendly one to learn with. */
export const FIRST_SET = ['broom', 'umbrella', 'pip', 'hilde', 'rocco', 'brack', 'vera', 'fair'];

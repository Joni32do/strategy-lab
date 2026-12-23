/* Twenty purchases from real games between our computer players, found by
 * node scripts/stapel_lab.mjs moments + judge: the rest of the game was played
 * 4,000 times for every card. Letters: P penny, S silver, G gold, u hut,
 * H house, C castle, n nettle, a to l the people in the order of cards.js.
 *
 * [rival, market, turns, [helpers, purchases, coins on the table],
 *  your [pile, hand, discards, played], the rival's [pile, hand, discards],
 *  what is left of every card, games won in 100 after each purchase, why] */

import { PEOPLE } from './cards.js';

const NAME = { P: 'penny', S: 'silver', G: 'gold', u: 'hut', H: 'house', C: 'castle', n: 'nettle', '-': '' };
const name = (x) => NAME[x] ?? PEOPLE[x.charCodeAt(0) - 97];
const cards = (t) => [...t].map(name);
const pairs = (t) => t.split(' ').map((x) => [name(x[0]), +x.slice(1)]);
const count = (list) => list.reduce((n, c) => ({ ...n, [c]: (n[c] || 0) + 1 }), {});

function open([rival, set, turns, [acts, buys, coins], me, other, pile, rows, why]) {
  const [deck, hand, used, table] = me.map(cards); const [deck2, hand2, used2] = other.map(cards);
  return { rival, why, rows: pairs(rows).map(([c, v]) => [c, v / 100]), state: {
    v: 1, n: 2, rng: 1, turn: 0, phase: 'play', set: cards(set), castles: 5, pile: Object.fromEntries(pairs(pile)), deck: [deck, deck2], hand: [hand, hand2], used: [used, used2], table, out: [],
    has: [count([...deck, ...hand, ...used, ...table]), count([...deck2, ...hand2, ...used2])], acts, buys, coins, paid: false, ask: null, queue: [], turns, winner: -1, last: null,
  } };
}
export const PUZZLES = [
  ["vera", 'abefghjl', [0,0], [1, 1, 0], ['PPPPu', 'PPPuu', '', ''], ['PPPPu', 'PPPuu', ''],
    'P60 S40 G30 u5 H5 C5 n10 l8 e8 a8 b8 f8 g8 j8 h8',
    'S57.6 b43.6 -42.4 a30.5 u26.2',
    "Silver does the work of two pennies, in every hand it comes to. A hut would only be dead weight now."],
  ["hilde", 'abcdegij', [2,2], [0, 1, 0], ['PPPu', 'PPPPSuu', '', 'e'], ['PPPPPSe', 'PPuuu', ''],
    'P60 S38 G30 u5 H5 C5 n10 b8 d8 j8 c8 g8 e6 i8 a8',
    'G70.3 S52.0 i46.8 e46.2 j44.6 -35.9 b35.4 c32.6 g31.4 H28.9 d27.7 a27.2 u21.3',
    "Three coins in one card. Six coins this early are a gift, and no helper makes your deck that much richer."],
  ["vera", 'acdegijk', [0,0], [1, 1, 0], ['PPPuu', 'PPPPu', '', ''], ['PPPPu', 'PPPuu', ''],
    'P60 S40 G30 u5 H5 C5 n10 k8 c8 g8 i8 j8 d8 e8 a8',
    'e60.1 S50.9 -38.0 d34.7 c34.3 g26.7 a23.0 u19.5',
    "One Hilde finds your coins faster, and nothing is in her way yet. The first helper is always the best one."],
  ["vera", 'abcehijk', [7,7], [1, 1, 0], ['PPSuu', 'GPPPS', 'GPPSSu', ''], ['CPPPPPSSuu', 'GPPeu', ''],
    'P60 S34 G27 u5 H5 C4 n10 b8 e7 i8 a8 h8 c8 k8 j8',
    'C58.1 G38.9 i33.8 k33.4 S32.4 j31.7 e31.3 -29.3 b28.2 H27.8 c25.5 u21.7 h20.5 a15.4',
    "Six points for one purchase. The game is half over, so waiting for an even richer deck no longer pays."],
  ["brack", 'adefhikl', [1,1], [1, 1, 0], ['', 'PPPPP', 'PPuuu', ''], ['', 'PPPPu', 'PPPSuu'],
    'P60 S39 G30 u5 H5 C5 n10 e8 a8 i8 d8 f8 k8 h8 l8',
    'l75.5 f43.4 S42.4 k41.8 i39.5 e36.8 a31.5 h29.6 d20.4 -18.8 H10.6 u7.0',
    "Two cards for you, a nettle for Brack, every time you play her. The earlier she flies, the more it hurts."],
  ["hilde", 'abcefijk', [4,4], [0, 1, 0], ['', 'PPPPeuu', 'PPPSeu', 'e'], ['PPe', 'PPeuu', 'PPPSeu'],
    'P60 S38 G30 u5 H5 C5 n10 a8 b8 c8 e2 f8 i8 k8 j8',
    'S73.9 c69.0 f55.5 -53.6 e44.0 b41.6 u38.3 a30.8',
    "You already have three Hildes, but only one helper may work per turn. A fourth would just sit and watch. Silver always works."],
  ["rocco", 'abcdghij', [12,12], [1, 1, 0], ['GPPPPPPSSSbg', 'CGSuu', 'GHPdgu', ''], ['CGGGGGPPPPPSSSuuu', 'PPSSS', ''],
    'P60 S30 G22 u5 H4 C3 n10 g6 b7 j8 a8 c8 d7 i8 h8',
    'H68.3 u43.9 i28.7 j28.3 S27.9 b27.7 c26.8 -26.6 h26.4 d25.6 g25.5 a24.7',
    "Two of five castles are gone. What you buy now comes back once or twice, so points beat coins from here on."],
  ["vera", 'abcefijk', [6,6], [0, 1, 2], ['PPPPSSkuu', 'PPPfu', '', 'fk'], ['GPPPPPPSSku', 'PSf', 'uu'],
    'P60 S35 G29 u5 H5 C5 n10 a8 b8 c8 e8 f5 i8 k5 j8',
    'k57.3 i52.3 j48.9 S45.6 f42.7 c41.9 -40.5 b35.9 H34.9 e32.5 u27.7 a21.6',
    "Vera gives you the turn back. That is why a third Vera is as good as the first one, and never in the way."],
  ["vera", 'abcefijk', [1,1], [1, 1, 0], ['', 'PPuuu', 'PPPPPe', ''], ['', 'PPPPu', 'PPPSuu'],
    'P60 S39 G30 u5 H5 C5 n10 a8 b8 c8 e7 f8 i8 k8 j8',
    '-28.7 b24.7 a17.9 u15.2',
    "You may simply buy nothing! Every weak card makes Hilde and your coins harder to find. A thin deck is a fast deck."],
  ["rocco", 'abcdghij', [13,13], [0, 1, 0], ['GPSSg', 'PPPPPS', 'CGGHHPSdguuu', 'b'], ['CGGGGGPPPSuu', 'PPSSu', 'CPPSSS'],
    'P60 S30 G22 u5 H3 C2 n10 g6 b7 j8 a8 c8 d7 i8 h8',
    'H77.5 u63.7 G7.6 j7.0 S7.0 i7.0 b6.8 c6.5 g6.4 h6.3 d6.3 a6.3 -6.2',
    "Two castles left. The Gold would hardly come back once, but three points count for sure. At 15 to 15 that decides the game."],
  ["rocco", 'bceghijl', [0,0], [1, 1, 0], ['PPPuu', 'PPPPu', '', ''], ['PPuuu', 'PPPPP', ''],
    'P60 S40 G30 u5 H5 C5 n10 h8 b8 g8 e8 i8 l8 j8 c8',
    'b59.7 S57.1 e54.2 h48.1 c43.5 -40.2 g33.6 u20.9',
    "There is a magpie in this market, and Rocco loves her. The umbrella draws two cards and keeps the nettles away."],
  ["vera", 'aefgijkl', [3,3], [1, 1, 0], ['Pu', 'PPPPS', 'PPSSuu', ''], ['Pu', 'PPPPu', 'PPSSlu'],
    'P60 S35 G30 u5 H5 C5 n10 a8 k8 j8 i8 f8 g8 e8 l7',
    'l59.7 G45.4 k34.8 i33.4 j32.4 f31.8 S31.1 e30.0 -21.9 g20.0 H19.5 a19.0 u12.4',
    "Everybody grabs the Gold. But the magpie brings two cards and a nettle for Vera, again and again. One of the few cards that beat Gold."],
  ["brack", 'abcefijk', [7,7], [1, 2, 1], ['GPPPS', 'PPPPS', 'SSSuuu', 'i'], ['GPPPPP', 'GSiuu', 'GPPSSu'],
    'P60 S32 G26 u5 H5 C5 n10 a8 b8 c8 e8 f8 i6 k8 j8',
    'e54.4 f49.2 S48.7 b47.9 G46.0 c41.7 k39.9 i37.1 j33.9 H30.8 u30.7 -26.5 a24.9',
    "Brack gave you a second purchase! Hilde for 4 and Silver for 3 are worth more together than one Gold."],
  ["rocco", 'abcdghij', [2,2], [1, 1, 0], ['PPPPPSu', 'PPSuu', '', ''], ['PPPPSuu', 'PPPSu', ''],
    'P60 S36 G30 u5 H5 C5 n10 g8 b8 j8 a8 c8 d8 i8 h8',
    'a59.5 S50.3 b46.7 c41.4 -40.2 h30.9 d30.1 u25.7 g23.2',
    "Pennies and huts out: a thin deck draws its good cards again and again. It only pays early, while there is time to enjoy it."],
  ["vera", 'abcefijk', [15,15], [0, 1, 0], ['CGGHPPPPPPPeeuuu', 'HHSbuuu', '', 'e'], ['GGHPPPPPPPSkuu', 'CGHSu', 'CGGSff'],
    'P60 S36 G23 u2 H0 C2 n10 a8 b7 c8 e5 f6 i8 k7 j8',
    'u41.0 -14.3 b14.1 a13.6',
    "21 to 21, and all houses are sold. One single point can decide this game, so take it."],
  ["vera", 'bcdeghik', [5,5], [0, 1, 0], ['Pkuu', 'PPPPPPSu', '', 'ek'], ['CGPPPekuu', 'PPPPu', ''],
    'P60 S39 G29 u5 H5 C4 n10 b8 i8 e6 c8 k5 g8 d8 h8',
    'G37.0 C31.1 S23.4 k23.3 i22.6 e15.5 c15.3 -13.9 H12.5 b12.4 h11.2 g10.9 d10.3 u7.9',
    "A castle already? This game has at least five more rounds. The Gold pays for two castles later, the castle only clogs your hands."],
  ["vera", 'bcdefhkl', [17,17], [1, 1, 0], ['CGPSlnnuu', 'HPPPSu', 'CGHPPPSSklnnnnuu', 'k'], ['CGPPSSlnu', 'PPSnu', 'CGHPPPSSSklnnuuu'],
    'P60 S30 G26 u1 H2 C1 n0 l4 h8 k5 b8 e8 f8 d8 c8',
    'H73.5 u49.0 S26.1 f25.6 k25.5 e25.5 h25.3 l25.2 b25.2 -25.2 c25.1 d24.9',
    "Three points now. Otherwise a simple house would be enough for Vera to pass you, and she can afford one in almost every hand."],
  ["vera", 'bcefghik', [17,17], [0, 1, 2], ['CGPPPPPPSSSSSfuu', 'PS', 'CGGHSSfu', 'f'], ['', 'GSg', 'CCGGGHHHPPPPPPPSfffkkuuu'],
    'P60 S30 G23 u5 H1 C1 n10 b8 k6 g7 i8 e8 c8 h8 f2',
    'H55.9 S0.0 u0.0 b0.0 k0.0 g0.0 i0.0 e0.0 c0.0 h0.0 f0.0 -0.0',
    "Count! A castle alone makes 24 to 24, and Vera wins ties with fewer turns. House now, castle next: 27. Everything else loses for sure."],
  ["brack", 'abcefijk', [10,10], [1, 2, 1], ['CGPPPiuu', 'GPPSS', 'GPPSSu', 'i'], ['CCGPPPPSSiijkuu', 'PPPiu', ''],
    'P60 S34 G26 u5 H5 C2 n10 a8 b8 c8 e8 f8 i3 k7 j7',
    'H32.7 u25.9 C25.9 b25.1 a20.1 f17.9 i16.7 e16.3 j16.2 k15.9 S14.6 c14.1 G11.2 -6.8',
    "You are behind, so you need time. Two houses are worth as much as a castle, and both castles stay on the table."],
  ["brack", 'abdefjkl', [14,14], [1, 1, 0], ['GPl', 'GGPPS', 'CGGHPPPPSSfkkuuu', ''], ['GGGGPPPPSSknnnnu', 'CGPPu', 'CHPSSu'],
    'P60 S33 G20 u5 H3 C2 n6 e8 a8 d8 j8 b8 k5 f7 l7',
    'H77.4 C60.2 u34.2 j33.2 e32.7 k32.5 f32.0 -31.9 l31.8 G31.5 b31.5 S30.5 d28.9 a27.2',
    "If you take a castle, only one is left. Brack buys it, the game ends, and you have lost. The house keeps you in the race."],
].map(open);

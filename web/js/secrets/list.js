/* The secrets. riddle: shown while it is locked. text: the idea in a few
 * plain sentences. word: what it is called elsewhere. toy: a toy in the
 * playground where you can feel it. */

export const GROUPS = [
  ['luck', 'Luck', 'What dice can and cannot do'],
  ['people', 'People', 'Trust, prices and revenge'],
  ['foresight', 'Foresight', 'Looking ahead without a crystal ball'],
  ['machines', 'Machines that learn', 'How a program gets good at something'],
  ['heads', 'Inside their heads', 'Beat an islander to look inside'],
];

export const LIST = [
  /* luck */
  { id: 'seven', group: 'luck', icon: 'dices', title: 'Why the magpie comes so often', riddle: 'Roll the number with the most ways to happen.',
    text: 'Two dice can land in 36 ways. Six of them make a 7, only one makes a 12. So the magpie comes once in six rolls on average, more often than any other number.', word: 'Probability distribution', toy: 'duel' },
  { id: 'dots', group: 'luck', icon: 'dice', title: 'The dots are the odds', riddle: 'Tap a piece of land on Kiesel.',
    text: 'The dots under a number count the ways to roll it, out of 36. A corner with 12 dots pays on every third roll. Add the dots around a corner and you know what it is worth.', word: 'Expected value', toy: 'duel' },
  { id: 'hope', group: 'luck', icon: 'star', title: 'Count the misses', riddle: 'Before you roll, tap the numbers you hope for.',
    text: 'Will an 8 come in the next four rolls? Counting the hits gets messy. Count the misses: 31 of 36 rolls are no 8, so all four miss with 0.86 times itself four times, about 55%. The rest, 45%, is your chance. Small chances add up faster than you think.', word: 'At least once: the complement', toy: 'duel' },
  { id: 'diary', group: 'luck', icon: 'chart', title: 'Dice have no memory', riddle: 'Two small dice lie on the water after every roll.',
    text: 'After ten rolls without an 8, the next 8 is exactly as likely as before. Our heads are sure that it is "due". That feeling has a name, and casinos live on it.', word: 'Gambler\'s fallacy', toy: 'duel' },
  { id: 'pebbles', group: 'luck', icon: 'coin', title: 'Insurance against bad luck', riddle: 'Three small stones buy a wish.',
    text: 'Pebbles pay you when the dice do not. A dry spell still hurts, but less. Trading big swings for small ones is what every insurance sells.', word: 'Variance' },
  { id: 'hotdice', group: 'luck', icon: 'pig', title: 'Quit while you are ahead', riddle: 'Hold at 20 or more in the pig game.',
    text: 'With 20 points on the table, one more roll wins 20 out of 6 on average and risks all 20 with chance 1 in 6. Win and loss balance exactly there. Below 20: roll. Above: hold.', word: 'Optimal stopping', toy: 'foxes' },
  { id: 'duel', group: 'luck', icon: 'scale', title: 'Your gut is a bad statistician', riddle: 'Be right five times in a row in "Which is likelier?"',
    text: 'Most people judge chances by how easily an example comes to mind. Counting the ways beats the gut nearly every time, and you just did it five times in a row.', word: 'Base rates', toy: 'duel' },

  /* people */
  { id: 'trade', group: 'people', icon: 'handshake', title: 'Both sides win a trade', riddle: 'Make a deal with a neighbor.',
    text: 'You gave away what you had too much of, and so did they. Not a single card was made, yet both of you are better off.', word: 'Positive-sum game', toy: null },
  { id: 'haggle', group: 'people', icon: 'coin', title: 'The price of a no', riddle: 'Offer less than they want.',
    text: 'Haggling is a bet: maybe one card saved, maybe no deal at all. It pays when the deal is not urgent and they like you. Never haggle for the card you need right now.', word: 'Risk and reward' },
  { id: 'grudge', group: 'people', icon: 'flame', title: 'Revenge has a use', riddle: 'Rob the same neighbor again and again.',
    text: 'Hurting back costs something and wins nothing today. In a game that goes on and on it still pays: start friendly, answer a blow with a blow, then forgive. In famous computer tournaments that simple rule beat far cleverer ones.', word: 'Tit for tat', toy: null },
  { id: 'faces', group: 'people', icon: 'smile', title: 'Everybody can count cards', riddle: 'Look a neighbor in the face.',
    text: 'On Kiesel nearly everything is public: what the land pays and what a house costs. Only the magpie steals in secret. Whoever keeps count knows what is in your hand, or at least the chances.', word: 'Belief state' },
  { id: 'landmark', group: 'people', icon: 'eye', title: 'A point nobody sees', riddle: 'Find the lighthouse.',
    text: 'You know something the others do not, and they know that you might. Hidden points change how everybody plays, even when nobody has one.', word: 'Hidden information' },

  /* foresight */
  { id: 'standing', group: 'foresight', icon: 'target', title: 'One number for a whole island', riddle: 'Tap your own points.',
    text: 'Roads, corners, cards in hand: all of it can be squeezed into one number, your chance to win from here. Good players feel it. Machines compute it. Every good move raises it.', word: 'Value of a state', toy: 'foxes' },
  { id: 'odds', group: 'foresight', icon: 'percent', title: 'The bar that already knows', riddle: 'Something in the menu can show your chances live.',
    text: 'The bar only looks at the island as it is now. How you got there does not matter. A game where the present is enough to judge the future has a special name.', word: 'Markov decision process', toy: 'foxes' },
  { id: 'vera', group: 'foresight', icon: 'owl', title: 'Ask the owl', riddle: 'Somebody on Kiesel always has an opinion.',
    text: 'Vera tries each move in her head, looks at the number it leads to, and takes the best. A rule that says what to do in every situation is all a "strategy" is.', word: 'Policy', toy: 'foxes' },
  { id: 'comeback', group: 'foresight', icon: 'trophy', title: 'Ten percent is not zero', riddle: 'Win a game that looked lost.',
    text: 'Your chance was tiny and you won anyway. Things with a chance of one in ten happen one time in ten. If they never did, the ten percent would have been a lie.', word: 'Calibration' },
  { id: 'again', group: 'foresight', icon: 'reset', title: 'Same island, other story', riddle: 'Play an island twice.',
    text: 'Same land, same dice machine, other choices. Comparing two runs that differ in one thing only is the cleanest way to find out what a decision was worth.', word: 'Counterfactual' },
  { id: 'foxes', group: 'foresight', icon: 'paw', title: 'The fox that plans backward', riddle: 'Bring 90 of 100 foxes home.',
    text: 'You painted an arrow on every field: one answer for every situation. To find the best arrows, start at the den and work backward. Each field asks its neighbors how good they are.', word: 'Value iteration', toy: 'foxes' },

  /* machines */
  { id: 'pet', group: 'machines', icon: 'paw', title: 'Treats write programs', riddle: 'Teach the puppy a trick.',
    text: 'You never told the puppy what to do. You only said "good" at the right moment, and it did the rest. Machines learn games in just this way, with points for treats.', word: 'Reinforcement learning', toy: 'pet' },
  { id: 'cheat', group: 'machines', icon: 'puzzle', title: 'Careful what you reward', riddle: 'Praise the wrong thing at the right time.',
    text: 'The puppy learned what you rewarded, not what you meant. Every learning machine does that, and finding a reward that cannot be misread is one of the hard parts.', word: 'Reward hacking', toy: 'pet' },
  { id: 'lumi', group: 'machines', icon: 'lightbulb', title: 'Practice makes a player', riddle: 'Give Lumi a lesson.',
    text: 'Lumi played against herself and asked after every game: what did the winner have that the loser had not? Do that a few thousand times and you get Vera.', word: 'Self-play', toy: 'lumi' },
  { id: 'explore', group: 'machines', icon: 'compass', title: 'Try something silly now and then', riddle: 'Find the best machine in the slot game.',
    text: 'If you always take what worked so far, you never find what works better. If you always try new things, you never enjoy the best. Every learner has to pay for curiosity.', word: 'Exploration', toy: 'pet' },
  { id: 'state', group: 'machines', icon: 'layers', title: 'The art of forgetting', riddle: 'Any game, behind the "?": see it as a computer, and tap every memory.',
    text: 'Nobody can remember everything, not even a machine. Keep exactly what decides the future and it learns faster and loses nothing. Forget one thing too many, and two very different moments look the same to it.', word: 'State space, Markov property', toy: 'foxes' },

  /* heads */
  { id: 'head-hilde', group: 'heads', icon: 'heart', title: 'Good enough is fine', riddle: 'Beat Hilde.',
    text: 'Hilde takes the first idea that looks good and does not search for the best one. It costs her a few games and saves her a lot of worry. People do this all day long.', word: 'Satisficing' },
  { id: 'head-pip', group: 'heads', icon: 'dice', title: 'It must come now!', riddle: 'Beat Pip.',
    text: 'Pip really builds on numbers that have stayed away, because they are "due". They are not. He would play better if he forgot every roll at once.', word: 'Gambler\'s fallacy', toy: 'duel' },
  { id: 'head-brack', group: 'heads', icon: 'anchor', title: 'Nothing is worthless in a harbor', riddle: 'Beat Captain Brack.',
    text: 'Brack builds at the docks, so ten sheep are never a problem for him. And he asks for more the closer you are to winning: your hurry is part of the price.', word: 'Bargaining power' },
  { id: 'head-rocco', group: 'heads', icon: 'flame', title: 'He keeps a list', riddle: 'Beat Rocco.',
    text: 'Rob Rocco and the magpie visits you next, even where another tile would hurt you more. That costs him points. But everybody knows it, and that keeps thieves away.', word: 'Costly punishment' },
  { id: 'head-vera', group: 'heads', icon: 'brain', title: 'Two dozen numbers', riddle: 'Beat Vera.',
    text: 'Vera sees the island as 24 numbers per player: cards per roll, free corners, roads and so on. She multiplies each by how much it matters and adds them up. Nobody told her what matters. She found out by playing thousands of games against herself.', word: 'Value function', toy: 'lumi' },
  { id: 'head-lumi', group: 'heads', icon: 'lightbulb', title: 'She plays what you taught her', riddle: 'Beat Lumi.',
    text: 'Lumi starts out caring only about points. After each lesson she cares about more: good corners, a mix of cards, blocked land. You can read her mind in the playground.', word: 'Learned weights', toy: 'lumi' },
];

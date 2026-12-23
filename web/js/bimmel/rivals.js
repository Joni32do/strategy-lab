/* The islanders on rails: what they love and what they say. How they play is
 * in brain.js (HABITS). */

export const RAILS = {
  hilde: 'Takes the shortest way, one ticket after the other.',
  pip: 'Loves locomotives and always wants new tickets.',
  brack: 'Plans all tickets at once, like a good captain.',
  rocco: 'Builds where it hurts you.',
  vera: 'Knows the shortest net for every set of tickets.',
};
export const RAIL_RIVALS = Object.keys(RAILS);

const SAY = {
  hilde: {
    hello: ['I packed sandwiches for the trip!', 'All aboard, dears!'], long: ['Oh, that is a long one!', 'So many wagons!'], block: ['Oh dear, was that yours?'], ticket: ['Arrived! Time for tea.', 'Look, my little train!'],
    look: ['One more little trip.'], wow: ['What a lovely line!'], last: ['Already the last round?'], win: ['Slow trains arrive, too!'], lose: ['A wonderful journey, dear!'],
  },
  pip: {
    hello: ['Choo choo! I drive!', 'I want the golden one!'], long: ['ZOOM!', 'Longest train EVER!'], block: ['Mine! I was faster!'], ticket: ['TOOT TOOT!', 'Heehee, arrived!'],
    look: ['New tickets! Gimme!', 'Where to next?'], wow: ['Whoa, how many wagons is that?'], last: ['Wait, I have tickets left!'], win: ['Fastest train in the land!'], lose: ['Too many tickets, again...'],
  },
  brack: {
    hello: ['Rails. Like rivers, but straight.', 'I have a plan for this map.'], long: ['Full speed ahead.', 'That one pays.'], block: ['Sorry, that is my route.'], ticket: ['Cargo delivered.', 'On schedule.'],
    look: ['A new order. Good.'], wow: ['Well laid, sailor.'], last: ['Last call for all passengers.'], win: ['Everything went to plan.'], lose: ['A better plan than mine.'],
  },
  rocco: {
    hello: ['Nice map. Shame about your route.', 'Hrmpf. Stay off my tracks.'], long: ['Move over.', 'Mine now.'], block: ['Oh? Did you need that?', 'Detour! Heh.', 'Closed for repairs.'], ticket: ['Heh.', 'Done. Your turn to sweat.'],
    look: ['More tickets. More trouble.'], wow: ['Hrmpf. Lucky cards.'], last: ['Hurry up. Or do not.'], win: ['All your ways lead to me.'], lose: ['I should have blocked more.'],
  },
  vera: {
    hello: ['I have looked at all 48 lines.', 'Your tickets show in your eyes.'], long: ['Ten points for five wagons.', 'Long lines. Always.'], block: ['Nothing personal. It was in my net.'], ticket: ['As planned.', 'One track, two tickets.'],
    look: ['Interesting. The odds changed.'], wow: ['That was the best line on the map.'], last: ['Two rounds earlier than I thought.'], win: ['The shortest net wins.'], lose: ['I will recalculate.'],
  },
};
export const sayRail = (id, what, rnd = Math.random) => { const l = SAY[id]?.[what]; return l ? l[Math.floor(rnd() * l.length)] : ''; };

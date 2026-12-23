/* The islanders at the night market. They are players and cards at the same
 * time, and they notice when somebody plays them. How they shop: planOf in
 * brain.js. */

export const SHOPPERS = {
  hilde: 'Bakes many cards and buys pretty houses early.',
  pip: 'Wants one of everything. Everything!',
  brack: 'Solid trade: gold, silver, good people.',
  rocco: 'Taxes your hand and sends the magpie.',
  vera: 'Has the best shopping list for every market.',
};
export const SHOP_RIVALS = Object.keys(SHOPPERS);

const SAY = {
  hilde: {
    hello: ['What a lovely market!', 'I smell cinnamon.'], me: ['Oh, that is me!', 'Three buns, coming up!'], chain: ['It never stops!', 'Goodness, one more?'], castle: ['A castle! With a kitchen?', 'My first castle!'],
    yours: ['How fancy, dear!'], attack: ['Oh dear, sorry!'], last: ['Hurry, only a few left!'], win: ['Homemade victory!'], lose: ['You bought so cleverly!'], broke: ['Only pennies today...'],
  },
  pip: {
    hello: ['I buy EVERYTHING!', 'Shiny! Shiny! Shiny!'], me: ['That is ME! Run, me, run!', 'Heehee, my face!'], chain: ['WHOA! Again! Again!', 'How do you DO that?'], castle: ['MINE! With flags!', 'Castle! Castle!'],
    yours: ['I wanted that one!'], attack: ['Oops! Heehee!'], last: ['Only a few left! Quick!'], win: ['I have ALL the points!'], lose: ['But I had one of everything...'], broke: ['Where did my coins go?'],
  },
  brack: {
    hello: ['Good trade tonight.', 'Fresh cargo at pier three.'], me: ['Aye, that is me.', 'A bit of everything, as promised.'], chain: ['Smooth sailing.', 'Now that is a long rope.'], castle: ['Solid stone.', 'A harbor with towers.'],
    yours: ['A fine purchase, sailor.'], attack: ['Rough sea today.'], last: ['The stocks are running low.'], win: ['Honest trade pays.'], lose: ['You had the better cargo.'], broke: ['Low tide in my purse.'],
  },
  rocco: {
    hello: ['I collect the taxes here.', 'Nice coins. Shame if ...'], me: ['Hey. That is my face.', 'You play me? Good taste.'], chain: ['Is this going to take long?', 'Hrmpf. Show-off.'], castle: ['Thick walls. Good.', 'Mine. Keep out.'],
    yours: ['Enjoy it. While you can.'], attack: ['Taxes!', 'Hand it over.', 'Three cards are plenty.'], last: ['It ends soon. Good.'], win: ['Crime pays. I mean taxes.'], lose: ['I should have taxed you more.'], broke: ['Hrmpf.'],
  },
  vera: {
    hello: ['495 markets. I have a list for each.', 'Shall we shop?'], me: ['A wise choice. Me.', 'Two cards and the turn goes on.'], chain: ['Your deck is working.', 'Nicely built.'], castle: ['Six points, as listed.', 'Exactly eight coins.'],
    yours: ['That was on my list.'], attack: ['It is only mathematics.'], last: ['Now points count, not coins.'], win: ['The list wins.'], lose: ['I will update my list.'], broke: ['A bad shuffle. It happens.'],
  },
};
export const sayShop = (id, what, rnd = Math.random) => { const l = SAY[id]?.[what]; return l ? l[Math.floor(rnd() * l.length)] : ''; };

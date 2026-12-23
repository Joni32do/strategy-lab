# Our own tables

Kiesel, Kritzel, Bimmel and Stapel run in the browser without Python. They are
our own take on Siedler, Scrabble, Ticket to Ride and Dominion, with our own
names, cards and drawings, and the same five islanders at every table.

| Table | Folder | After | Differences to the model |
| --- | --- | --- | --- |
| Kiesel | `web/js/kiesel/` | Siedler | first to 7 or 10, trading by feeling, dice you can hope for |
| Kritzel | `web/js/kritzel/` | Scrabble | 11 x 11 fields, German or English, 40 points for all seven letters |
| Bimmel | `web/js/bimmel/` | Ticket to Ride | 23 German cities, 24 wagons, ticket points are the distance |
| Stapel | `web/js/stapel/` | Dominion | 12 helpers, 8 per game, 5 or 8 castles, fewer turns break a tie |

Every table has the same parts:

* `engine.js`: the rules. `newGame({seed})`, `apply(state, action, events)`. The
  state is plain JSON, so it can be saved, replayed and sent with a feedback.
* `brain.js`: how a computer plays. `rivals.js`: the islanders, who differ in
  habits and not in luck.
* `table.js`: the show. It plays the events of `apply()` as animations.
* `puzzle.js`: moments with a known best answer. `tour.js`: the rules as a short
  film, then *The optimum*. `lab.js`: the players of the races in the guide.
* `page.js`: the door, described by a plain object for `makePage()`.

What they share is in `web/js/table/`: `stage.js` (rivals, cards that fly, saved
games, taps that Chrome swallows), `door.js`, `finale.js`, `panel.js`, `race.js`
(place your bet, then watch two computers play it out in a worker) and `rng.js`.
`web/js/ui/ours.js` lists the tables for the home screen and the answer shelf.

## How the optimum is taught

1. **Bet first.** Two ways to play race each other, live, on the phone. You
   say who wins before you see it, so a surprise is really one.
2. **Then try it.** A deck to change, a net to cut, a word to lay, always with
   the computer's best answer to beat.
3. **Then the reason**, in one sentence. Everything deeper is a secret that you
   find while playing (`web/js/secrets/list.js`, group *Tactics*).

Folklore is tested, too. Three tricks that many people swear by did nothing in
Bimmel, and the guide says so.

## What we measured

All numbers in the app come from these runs (two players, seats and shuffles
mirrored; ± is the 95% range). "Best" means the best we found, not proven.

**Kritzel** (everyday words, so that only the choice differs)

| Way to play | against | wins | games |
| --- | --- | --- | --- |
| the longest word | most points | 22% ±2 (German 27%) | 3,000 |
| points plus the value of the kept letters | most points | 60% ±1 (German 61%) | 6,000 |

What a kept letter is worth was learned by self-play: play on, add up the next
two words, fit a price per letter, repeat with these prices (policy iteration).

**Bimmel** (against Vera, who plans all tickets as one net and likes long lines)

| Way to play | wins | games |
| --- | --- | --- |
| each ticket on its own | 43.5% ±1.8 | 3,000 |
| always the shortest way | 32.7% ±1.7 | 3,000 |
| new tickets again and again | 34.6% ±1.7 | 3,000 |
| keep all three tickets at the start | 49.6% ±1.0 | 10,000 |
| collect in secret, build late | 49.3% ±1.0 | 10,000 |
| build the bottleneck first | 50.6% ±1.0 | 10,000 |

The net itself is exact up to nine cities (Dreyfus and Wagner's method for
Steiner trees); beyond that a quick search takes over.

**Stapel** (first market, five castles)

| Shopping list | against | wins | games |
| --- | --- | --- | --- |
| our best list | only silver, gold and castles | 87% ±1 | 6,000 |
| every helper once | only silver, gold and castles | 28% ±1 | 6,000 |
| the crystal ball, 50 futures per card | our best list | 42% ±3 | 800 |
| the crystal ball, 200 futures per card | our best list | 57% ±3 | 800 |

When to buy the first house, against the same list that starts at 2 castles
left (6,000 games each, ±1.3): never 40%, at 1 castle 44%, at 2 50%, at 3 52%,
at 4 46%, at once 4%. For each of the 495 markets there is a list
(`web/js/stapel/book.js`); against "only money" it wins 65 to 91 of 100 games,
half of them at least 88.

## Measure again

```bash
node scripts/kritzel_lab.mjs duel en "leaves+everyday" "plain+everyday" 6000
node scripts/bimmel_lab.mjs duel short vera 3000
node scripts/stapel_lab.mjs duel book money 6000
```

`CREW=4` sets how many cores they use. Each script explains its other
commands at the top (learning letter prices, tuning habits, the book of lists,
collecting puzzles). `scripts/build_words.py` builds the dictionaries. Swear words
and slurs in `scripts/quiet_words.txt` count when a player lays them, but no
computer, tip or puzzle ever does.

## Tests

`tests/test_tables.py` runs `tests/tables_referee.mjs`, which finds every answer
a second time in a simpler way: it tries every placement of up to three
letters, compares nets with all shortest ways, and counts all cards after
every move of hundreds of random games.

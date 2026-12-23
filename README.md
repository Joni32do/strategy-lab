# Strategy Lab

**Play a game. Then find its best strategy.**

Strategy Lab is a set of games built for exploring strategy. You play
against bots with personalities, then look at the same position through
*lenses*: the odds of every roll, the game tree, Nash equilibria, a
learning agent's value function. You write down what you found as rule
cards and test them on 100 games. Every idea you meet lands on your
cheatsheet.

```bash
git submodule update --init catanatron Gymnasium
uv run python -m strategy_lab serve --dev      # http://127.0.0.1:8000
```

## What is inside

- **Seven chapters**: Game Trees, Chance, Luck Meets Skill, Outguess,
  Hidden Cards, Learning Machines, Many Players. During development every
  game is open (`GATED` in `strategy_lab/learn/progress.py`).
- **Two views per game**: *Play* against a bot, and the *Lab*, where you
  build a strategy from cards (as an ordered stack or as weighted votes),
  run it against a bot over 20 to 300 games and watch the highlights.
- **Your history**: every finished game is kept in `data/history.jsonl`,
  with records per game and replays.
- **Trivia**: other names, variations and history of every game, folded
  under its rules.
- **Lenses**: Cards, Odds, Game tree, Nash, Learn, Model and Trading.
- **Skins**: Paper (hand-drawn, default), Lab (dark) and Minimal (characters only).
- **Engines**: native Python games, plus adapters for
  [OpenSpiel](https://github.com/google-deepmind/open_spiel) (chess, skat,
  backgammon, Kuhn poker, our Doppelkopf), Gymnasium (CartPole) and
  catanatron (Catan).

## Built on inheritance

```
Game                       strategy_lab/core/game.py (OpenSpiel-shaped API)
 +- MNKGame                k in a row: Tic-Tac-Toe, Connect Four
 +- DiceGame               Pig, Qoiy, Zalu (a bag of tiles), Liar's Dice
 |   +- RollAndMoveGame    Snakes & Ladders, Mensch aergere dich nicht, ...
 +- MatrixGame             Rock-Paper-Scissors, Prisoner's Dilemma, ...
 +- SinglePlayerGame       bandit, FrozenLake, Cliff Walking
 +- CardTable              Mau-Mau (and on OpenSpiel: Kuhn poker, Skat, Doppelkopf)
 +- SpielGame / GymGame    external engines
 +- (standalone)           Nim, Reversi, Mancala, Dots and Boxes, Bulls and Cows
```

Views follow the same idea in the browser: `GridView`, `DiceView`,
`MatrixView` and more draw scene parts, and skins subclass them.

## Add a game and iterate while playing

```bash
uv run python -m strategy_lab new my_game     # a playable draft in the Workbench
uv run python -m strategy_lab serve --dev     # edit, save, keep playing
uv run python -m strategy_lab check my_game   # conformance tests
```

Saving the file restarts the server and replays your open game under the
new rules. See `docs/adding-a-game.md`.

## Feedback while playing

The speech bubble in the top bar opens a short form. It becomes a GitHub
issue labeled `feedback`, with the game, the app version and the replay
of the game on screen attached. Read and replay them with:

```bash
uv run python scripts/feedback.py        # open feedback issues
uv run python scripts/feedback.py 12     # issue 12 with its position rebuilt
```

## Documentation and tests

```bash
uv run sphinx-build -b html docs docs/_build/html
uv run pytest -q
```

The `doppelkopf/` package (our OpenSpiel Doppelkopf with its own bots and
web UI) and `rust_cli_implementation/` (a terminal take on the same ideas)
live alongside the app.

## Fun first: what is where

- **Kiesel**, the settlers game (`web/js/kiesel/`), runs in the browser without Python: `engine.js` (rules, checked move by
  move against catanatron in `tests/test_kiesel.py`), `brain.js` (value function), `rivals.js` (characters), `table.js` (the
  show), `hope.js` (which numbers you hope for before a roll).
- **Kritzel, Bimmel, Stapel** (`web/js/kritzel/`, `bimmel/`, `stapel/`): our own take on Scrabble, Ticket to Ride and
  Dominion, with puzzles and an optimum you discover by betting first. How they are built and every measured number:
  `docs/tables.md`. What all tables share is in `web/js/table/`.
- **Rules as short films**: `strategy_lab/learn/guides.py` finds each scene in a bot game. After a rule change run
  `python -m strategy_lab.learn.guides`.
- **Playground** (`web/js/toys/`) and **secrets** (`web/js/secrets/list.js`): probability, MDPs and RL to discover while playing.
- **Shelves** (`strategy_lab/learn/shelves.py`): fun games in front, solved games on their own page. After changing them run
  `python -m strategy_lab.web.snapshot`, which writes the catalog that opens the app at once.

## Credits

The ideas behind our tables come from Catan (Klaus Teuber), Scrabble (Alfred Butts), Ticket to Ride (Alan R. Moon) and
Dominion (Donald X. Vaccarino). Names, cards, drawings and texts are our own, and none of these games is affiliated with us.

Kritzel's dictionaries: [german-wordlist](https://github.com/enz/german-wordlist) (CC0), ENABLE (public domain). How common a
word is was counted in the sentences of [Tatoeba](https://tatoeba.org) ([CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/)).
Icons: [Lucide](https://lucide.dev). Fonts and KaTeX: see the licenses in `web/vendor/`.

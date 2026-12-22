"""The rules as a picture book: a few pages per game, each one a real moment.

A page is a title, one or two short sentences and a moment on the real board,
shown as a tiny film. Which moment is said in one of two ways:

``log``
    the moves themselves, ``"0:3 1:3"`` (seat, action). A number in quotes,
    ``"-1:'155'"``, is an action that is a string;
``find``
    a regular expression for how the moment reads in the move log. The search
    runs over the last six steps, one line each: ``"-1: rolls a 1 and loses"``.
    Lines of seat 0 ("you") start with ``0:``.

Found moments are kept in ``guides.json``, so that the app only has to replay
them. After changing a page or a game's rules, search again::

    python -m strategy_lab.learn.guides

The second half of the guide explains how a computer sees the game. It needs
no text here: it is made from the game's :class:`~strategy_lab.core.game.Model`
descriptions.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from strategy_lab.core import registry
from strategy_lab.core.game import Game
from strategy_lab.core.session import Seat, Session

STORE = Path(__file__).with_name("guides.json")


@dataclass(frozen=True)
class Page:
    title: str
    text: str
    log: str = ""
    find: str = ""
    #: How many steps at the end of the moment play as a film.
    show: int = 1
    #: Steps to add after the found one.
    more: int = 0
    #: Do not look before this step.
    late: int = 0


P = Page
GUIDES: dict[str, tuple[Page, ...]] = {
    # ------------------------------------------------------- quick and lucky
    "pig": (
        P("Roll, roll, roll", "Everything you roll goes on a pile. Roll as often as you dare.",
          find=r"0: starts rolling\n-1: rolls a [4-6].*\n0: rolls again\n-1: rolls a [3-6]: .*$", show=4),
        P("But a 1 ruins it", "Roll a 1 and the whole pile is gone. The next player is up.",
          find=r"0: rolls again\n-1: rolls a 1 and loses ([6-9]|1\d).*$", show=2),
        P("Hold to keep it", "The pile goes into your bank, and nobody can take it back.",
          find=r"0: holds and banks 1\d.*$", late=10),
        P("First to 50 wins", "Greedy or careful? That is the whole game.",
          find=r"0: holds and banks \d+, now at 5\d$"),
    ),
    "qoiy": (
        P("Cross from left to right", "Numbers you skip are gone for good. Every further cross in a "
          "row is worth one point more than the last.", find=r"0: crosses \w+ \d+, skipping 1$", late=60),
        P("White dice are for everybody", "Add the two white dice. Everybody may cross that number, "
          "in one row.", find=r"-1: rolls [3-5] on the blue die\n0: crosses \w+ \d+.*$", show=2),
        P("Whoever rolled gets one more", "One white die plus one colored die, in the row of that color.",
          find=r"3: .*\n0: crosses \w+ \d+$", late=12),
        P("Nothing crossed? Minus 5", "But only if it was your roll. The others may pass for free.",
          find=r"0: passes and takes a penalty.*$"),
        P("Lock a row", "Have five crosses, then cross the last number. That closes the row for "
          "everybody. Two locks, or four penalties, end the game.", find=r"0: crosses \w+ \d+ and locks the row$"),
    ),
    "maumau": (
        P("Match the top card", "Same suit or same rank goes on the pile. Get rid of all your cards.",
          find=r"0: plays (9|10|Q|K).$"),
        P("Nothing fits? Draw one", "If the new card fits, you may play it right away.",
          find=r"0: draws .*$"),
        P("7: take two. 8: sit out", "Both hit the player after you.",
          find=r"0: plays 7.: next takes 2\n1: takes 2.*$", show=2),
        P("Jack: make a wish", "It goes on anything, and you choose the suit that comes next.",
          find=r"0: plays J.\n0: wishes \w+$", show=2),
        P("Ace: go again", "Put another card on top at once.", find=r"0: plays A.: plays again\n0: plays .*$", show=2),
        P("Last card out wins", "An ace cannot be your last card.", find=r"0: plays .*$", late=-1),
    ),
    "liarsdice": (
        P("Everybody peeks", "Three dice each, under a cup. You only see your own.",
          log="-1:'155' -1:'246'", show=0),
        P("Bid on all the dice", "\"3 x 5\" means: at least three 5s on the whole table. Ones count as "
          "anything.", log="-1:'155' -1:'246' 0:2-5"),
        P("Go higher", "More dice, or the same number of a higher face.", log="-1:'155' -1:'246' 0:2-5 1:3-2"),
        P("Or call the lie", "All cups up. Was the bid true, the bidder wins. If not, you do.",
          log="-1:'155' -1:'246' 0:2-5 1:3-2 0:liar"),
    ),
    "snakes": (
        P("Pick one of two dice", "Walk that far. The other die is thrown away.",
          find=r"-1: rolls 2 and [456]\n0: takes the \d from \d+ to \d+$", show=2),
        P("Ladders up", "Stop at the foot of a ladder and climb it.", find=r"0: .*climbs the ladder.*$"),
        P("Snakes down", "Stop on a snake's head and slide back down.", find=r"0: .*slides down the snake.*$"),
        P("Hit 100 exactly", "Too far, and you bounce back.", find=r"0: takes the \d from \d+ to 100, and wins$"),
    ),
    "maedn": (
        P("A 6 opens the door", "It brings a token out, and you roll again.",
          find=r"-1: rolls a 6\n0: brings a token out and rolls again$", show=2),
        P("Walk around the board", "Move one token by the number you rolled.",
          find=r"-1: rolls a [345]\n0: moves a token [345] squares$", show=2, late=60),
        P("Kick them out", "Land on somebody's token and it starts all over. Don't get angry.",
          find=r"0: moves a token \d squares and kicks .*$"),
        P("Bring all four home", "The home cells need the exact number.",
          find=r"0: moves a token \d squares into the home cells.*$"),
    ),
    # ------------------------------------------------------- around the table
    "zalu": (
        P("Take one color", "All tiles of one color from one plate. What is left slides to the middle.",
          find=r"0: takes [23] \w+ from factory \d$"),
        P("Fill a line", "One line, one color. You want it exactly full.",
          find=r"0: takes [23] \w+ from .*\n0: places them in line [23]$", show=2),
        P("Too many fall down", "Tiles without a place land on the floor and cost points.",
          find=r"0: .*fall to the floor$"),
        P("Full lines build the wall", "One tile moves over. It scores for every neighbor it touches.",
          find=r"\d: .*\n-1: draws \w+ for factory 1$", show=2, late=60),
        P("One full row ends it", "Full rows, columns and colors give extra points.", find=r"\d: .*$", late=-1),
    ),
    "monopoly": (
        P("The dice move you", "You only decide: buy, build, or pay your way out of jail.",
          find=r"-1: rolls [1-6] and [1-6] and lands on \w+ Ave$", late=2),
        P("Buy where you land", "If nobody owns it, it can be yours.", find=r"-1: rolls .*\n0: buys \w+.* Ave for .*$", show=2),
        P("Then the others pay", "Whoever lands on your street pays you rent.",
          find=r"0: .*\n-1: rolls .*lands on .*, pays \$\d+ rent$", late=20),
        P("Own a whole color, build houses", "Houses are where the big money is.", find=r"0: builds .*$"),
        P("Broke means out", "Cannot pay, nothing left to sell: you lose. After the last round the "
          "richer player wins.", find=r".*$", late=-1),
    ),
    "life": (
        P("School first, or work?", "College costs money now and pays better later.", find=r"0: heads to college.*$"),
        P("Spin and drive", "Every eighth field is payday.", find=r"-1: spins an? \d+.*$", late=3),
        P("Trouble ahead", "Two spots can cost you 40k. Insurance costs 15k.", find=r"0: buys full insurance.*$"),
        P("Feeling lucky?", "Twice you may bet on the stock market. Or drive on.", find=r"0: (bets|walks past|gambles).*$"),
        P("Retire rich", "Take the safe 100k, or spin for a mansion. Most money wins.", find=r"0: retires.*$"),
    ),
    "backgammon": (
        P("Run home", "Your 15 checkers go around the board into your corner. The other side comes "
          "towards you.", find=r"0: plays .*$"),
        P("Two dice, two walks", "One checker for each die, or one checker for both. Doubles count twice.",
          find=r"-1: rolls .*\n0: plays \S+ \S+$", show=2, late=4),
        P("Catch a lonely checker", "It goes to the bar and has to start over. Two together are safe.",
          find=r"0: plays \S*\*.*$"),
        P("Take them off", "All home? Now carry them out. First one done wins.", find=r"0: plays .*Off.*$"),
    ),
    "skat": (
        P("Ten cards each, two left over", "The two spare cards are the skat.", find=r"-1: deals .*$", late=31, show=0),
        P("One against two", "Whoever names a game plays alone, gets the skat and puts two cards away.",
          find=r"0: names \w+$"),
        P("Follow suit", "Can you match the first card? Then you must. Jacks and the named suit are trumps.",
          find=r"1: plays .*\n2: plays .*\n0: plays .*$", show=3, late=36),
        P("61 points win", "Ace 11, ten 10, king 4, queen 3, jack 2. The two others try to stop you.",
          find=r".*plays .*$", late=-1),
    ),
    "doppelkopf": (
        P("Who is with me?", "The two players with a queen of clubs are a team. Nobody says it out loud.",
          find=r"-1: deals .*$", late=47, show=0),
        P("Every card twice", "Ten of hearts beats all, then queens, jacks and all diamonds: those are trumps.",
          find=r"0: plays (♥10|♣Q|♠Q)$"),
        P("Follow the first card", "Trump on trump, suit on suit. The highest card takes the trick.",
          find=r"1: plays .*\n2: plays .*\n3: plays .*\n0: plays .*$", show=4, late=50),
        P("121 of 240 points win", "Ace 11, ten 10, king 4, queen 3, jack 2.", find=r".*plays .*$", late=-1),
    ),
    # ------------------------------------------------------- outsmart somebody
    "connect4": (
        P("Drop a disc", "It falls to the lowest free spot.", log="0:3 1:3 0:2"),
        P("Four in a row win", "Across, up or on the diagonal.",
          log="0:0 1:1 0:1 1:2 0:3 1:2 0:2 1:3 0:4 1:3 0:3"),
        P("Spoil their plan", "Three in a row over there? Put your disc in the way.",
          log="0:2 1:3 0:2 1:4 0:0 1:5 0:6", show=2),
    ),
    "dots": (
        P("Draw a line", "Between two dots that are next to each other.", log="0:0 1:16"),
        P("Close a box and go again", "The fourth side makes it yours. Then you must draw another line.",
          find=r"0: .*closes 1 box\n0: .*$", show=2),
        P("Most boxes win", "Careful with the third side of a box. It is a present.", find=r"\d: .*$", late=-1),
    ),
    "bullscows": (
        P("Crack your code", "Four different digits. Nobody knows them, not even you.", log="-1:1911 -1:3172", show=0),
        P("Guess and learn", "A bull: right digit, right place. A cow: right digit, wrong place.",
          find=r"0: guesses \d+: [12]B [12]C$", show=4),
        P("Fewer guesses win", "Everybody gets the same number of tries.", find=r"0: guesses \d+: 4B.*$", show=4),
    ),
    "mancala": (
        P("Pick up a pit and sow", "Drop the seeds one by one to the right, into your store too.", log="0:4"),
        P("End in your store, go again", "Count before you pick.", log="0:2"),
        P("End in an empty pit, catch", "You get that seed and everything across from it.",
          find=r"0: .*captures [3-9]$"),
        P("More seeds win", "It is over when one side is empty.", find=r"\d: .*$", late=-1),
    ),
    "reversi": (
        P("Trap a line", "Put a disc so that theirs are stuck between two of yours.", find=r"0: plays \w+, flips 1$"),
        P("The whole line flips", "In every direction at once.", find=r"0: plays \w+, flips [6-9]$"),
        P("Corners stay", "Nothing can ever flip a corner back.", find=r"0: plays [ah][18], flips \d+$"),
        P("Most discs win", "Being ahead early means nothing.", find=r"\d: .*$", late=-1),
    ),
    "chess": (
        P("Catch the king", "Attack it so that it cannot get away: checkmate.", find=r"\d: plays \S+#$"),
        P("Take what you can reach", "Every piece walks its own way. Land on theirs and it is gone.",
          find=r"0: plays [BRQN]x\S+$"),
        P("Hide the king", "Once per game, king and rook may jump together: castling.", find=r"\d: plays O-O$"),
        P("A pawn can become a queen", "If it makes it all the way across.", find=r"\d: plays \S*=Q.*$"),
    ),
    "tictactoe": (
        P("One mark each", "Take turns, any free square.", log="0:4 1:0", show=2),
        P("Three in a line win", "Across, down or diagonal.", log="0:4 1:0 0:2 1:3 0:6"),
        P("All full, nobody wins", "It happens a lot.", log="0:4 1:0 0:2 1:6 0:3 1:5 0:1 1:7 0:8"),
    ),
    "nim": (
        P("Take from one heap", "As many as you like, but never from two heaps at once.", log="0:2:3"),
        P("Take the last one and win", "Everything before that is about who gets there.",
          log="0:2:5 1:1:4 0:0:3"),
    ),
    # ------------------------------------------------------- trust and bluff
    "rps": (
        P("Choose in secret", "Then both show at the same time.", log="0:0 1:2", show=2),
        P("Rock, scissors, paper", "Rock breaks scissors, scissors cut paper, paper wraps rock.", log="0:0 1:2 0:1 1:2"),
        P("Twenty rounds", "Can you read them before they read you?", log="0:0 1:2 0:1 1:2 0:2 1:1 0:0 1:0", show=2),
    ),
    "prisonersdilemma": (
        P("Trust or betray", "Both decide in secret.", log="0:0 1:0", show=1),
        P("Both trust: 3 each", "Not bad. But there is more to get...", log="0:0 1:0"),
        P("One betrays: 5 and 0", "The one who trusted gets nothing.", log="0:0 1:0 0:1 1:0"),
        P("Both betray: 1 each", "And you will meet again. Ten times.", log="0:0 1:0 0:1 1:0 0:1 1:1"),
    ),
    "staghunt": (
        P("A stag needs two", "Hunt it together and both get 4.", log="0:0 1:0"),
        P("A hare is safe", "You catch it alone, for 3. Whoever waits for the stag gets nothing.", log="0:0 1:0 0:0 1:1"),
        P("Do you trust them?", "Ten rounds with the same partner.", log="0:0 1:0 0:0 1:1 0:1 1:1"),
    ),
    "matchingpennies": (
        P("Hide a coin", "Heads or tails, both in secret.", log="0:0 1:1", show=1),
        P("Same side: you win", "Different sides: they win.", log="0:0 1:1 0:1 1:1", show=3),
        P("Don't be predictable", "They are watching you.", log="0:0 1:1 0:1 1:1 0:0 1:0", show=2),
    ),
    "kuhn_poker": (
        P("Three cards, one each", "King beats queen beats jack. You only see yours.", log="-1:0 -1:2", show=0),
        P("Bet or check", "One chip is in the pot already. Bet one more, even with nothing?", log="-1:0 -1:2 0:1"),
        P("Call or fold", "Fold and you lose your chip. Call and the cards are shown.", log="-1:1 -1:0 0:1 1:1"),
    ),
    # ------------------------------------------------------- teach a machine
    "bandit": (
        P("Pull an arm", "It pays 1 or nothing.", find=r"0: pulls arm \w\n-1: arm \w pays 1$", show=2),
        P("Some pay more often", "Nobody tells you which.", find=r"-1: arm \w pays nothing$", show=4, late=8),
        P("Thirty pulls", "Try them all, or stay with a good one?", find=r"-1: arm \w pays.*$", late=30, show=2),
    ),
    "frozenlake": (
        P("Get across the ice", "From one corner to the other.", find=r"-1: moves \w+ as intended$", show=2),
        P("It is slippery", "Only one step in three goes where you want.", find=r"-1: slips: .*$", show=2),
        P("Mind the holes", "One wrong slip and it is over.", find=r"-1: .*$", late=-1, show=2),
    ),
    "cliffwalking": (
        P("Every step costs 1", "So take a short way.", find=r"0: steps up\n0: steps right$", show=2),
        P("Falling costs 100", "And you start again.", log="0:up 0:right 0:down", show=2),
        P("Reach the goal", "How close to the edge do you dare to walk?", find=r"0: .*$", late=-1, show=3),
    ),
    "cartpole": (
        P("Push left or right", "The cart rolls, the pole tips.", find=r"0: pushes the cart left\n0: pushes the cart right$", show=2),
        P("Keep the pole up", "Every step it stands is a point.", find=r"0: .*$", late=20, show=6),
        P("Too far, and it falls", "More than 12 degrees is the end.", find=r"0: .*$", late=-1, show=5),
    ),
}


def _parse(log: str) -> list[dict]:
    out = []
    for item in log.split():
        p, a = item.split(":", 1)
        out.append({"p": int(p), "a": int(a) if re.fullmatch(r"-?\d+", a) else a.strip("'")})
    return out


def _seats(game: Game) -> list[Seat]:
    return [Seat("human")] + [Seat("bot") for _ in range(game.num_players - 1)]


def search(game_id: str, page: Page, seeds: int = 80) -> list[dict] | None:
    """The first bot game with the moment ``page`` describes, cut off there."""
    game = registry.create(game_id)
    bots = game.detail()["bots"]
    bot = bots[min(1, len(bots) - 1)]["id"] if bots else "random"
    for seed in range(1, seeds + 1):
        sess = Session(game, [Seat("bot", bot) for _ in range(game.num_players)], seed)
        limit = 900
        while not sess.terminal and len(sess.steps) < limit:
            sess.step()
            n = len(sess.steps)
            if page.late < 0 and not sess.terminal:
                continue
            if n <= page.late:
                continue
            lines = "\n".join(f"{st.player}: {st.text}" for st in sess.steps[-6:])
            if re.search(page.find, lines):
                for _ in range(page.more):
                    if not sess.terminal:
                        sess.step()
                return sess.log
    return None


@lru_cache(maxsize=1)
def _found() -> dict:
    return json.loads(STORE.read_text(encoding="utf-8")) if STORE.exists() else {}


def pages(game: Game) -> list[dict]:
    """The guide of one game: ``[{title, text, frames: [{scene, text, player}]}]``."""
    out = []
    found = _found().get(game.id, {})
    for i, page in enumerate(GUIDES.get(game.id, ())):
        log = _parse(page.log) if page.log else [{"p": p, "a": a} for p, a in found[str(i)]]
        out.append({"title": page.title, "text": page.text, "frames": frames(game, log, page.show)})
    if not out:                                     # a new game without a guide yet
        first = frames(game, [], 0)
        out = [{"title": t, "text": x, "frames": first} for t, x in game.rulebook.steps]
    return out


def frames(game: Game, log: list[dict], show: int) -> list[dict]:
    """The last ``show`` steps of a log as scenes, with the position before them.
    Your own steps carry the action and its label, so that the page can show
    which field or button was tapped."""
    sess = Session(game, _seats(game), 0, log[:len(log) - show], strict=True)
    out = [{"scene": game.scene(sess.state, 0), "text": "", "player": None}]
    for e in log[len(log) - show:]:
        label = game.action_label(sess.state, e["a"]) if e["p"] == 0 else None
        sess._apply(e["p"], e["a"])
        st = sess.steps[-1]
        hidden = st.private is not None and 0 not in st.private
        out.append({"scene": game.scene(sess.state, 0), "text": st.hidden_text if hidden else st.text,
                    "player": st.player, "action": st.action if e["p"] == 0 else None, "label": label})
    return out


def main() -> None:
    old = _found()
    out: dict[str, dict] = {}
    for gid, book in GUIDES.items():
        if gid not in {g.id for g in registry.games()}:      # OpenSpiel is not installed
            out[gid] = old.get(gid, {})
            continue
        out[gid] = {}
        for i, page in enumerate(book):
            if page.log:
                continue
            log = search(gid, page)
            if log is None:
                print(f"{gid}: no moment for page {i + 1} ({page.title!r}): {page.find}")
                continue
            out[gid][str(i)] = [[e["p"], e["a"]] for e in log]
    text = "{\n" + ",\n".join(
        f" {json.dumps(g)}: {{" + ", ".join(f"\n  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in d.items()) + "}"
        for g, d in out.items()) + "\n}\n"
    STORE.write_text(text, encoding="utf-8")
    print(f"wrote {STORE} ({len(text) // 1024} KB)")


if __name__ == "__main__":
    main()

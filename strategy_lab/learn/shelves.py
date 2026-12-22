"""Where a game stands in the app, and how well its solution is known.

The home screen puts fun first: ``SHELVES`` sorts games by the mood you are
in, not by the theory they teach (that is :mod:`curriculum`). Games whose
charm is one idea live in the playground, next to the toys.

``SOLVED`` is the other end of the shelf: every game sorted by *how* its best
play is known, from "three lines on paper" to "nobody knows". The app shows
it behind a cover, because knowing the solution can spoil the fun.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Shelf:
    id: str
    title: str
    #: ``play`` (home screen) or ``ideas`` (playground)
    room: str
    games: tuple[str, ...]


SHELVES: tuple[Shelf, ...] = (
    Shelf("quick", "Quick and lucky", "play",
          ("pig", "qoiy", "maumau", "liarsdice", "snakes", "maedn")),
    Shelf("table", "Around the table", "play",
          ("zalu", "monopoly", "life", "backgammon", "skat", "doppelkopf")),
    Shelf("duel", "Outsmart somebody", "play",
          ("connect4", "dots", "bullscows", "mancala", "reversi", "chess", "tictactoe", "nim")),
    Shelf("people", "Trust and bluff", "ideas",
          ("rps", "prisonersdilemma", "staghunt", "matchingpennies", "kuhn_poker")),
    Shelf("machines", "Teach a machine", "ideas",
          ("bandit", "frozenlake", "cliffwalking", "cartpole")),
    Shelf("siedler", "Siedler, for the lab", "lab", ("catan",)),
)


@dataclass(frozen=True)
class Way:
    """One way to know the best play."""

    id: str
    title: str
    text: str


WAYS: tuple[Way, ...] = (
    Way("paper", "Solved on paper", "A short argument is enough. No computer needed."),
    Way("count", "Solved by counting", "Small enough to work through every position."),
    Way("giant", "Solved by huge searches", "Proven, but nobody can keep the proof in their head."),
    Way("machine", "Machines play it better than we do", "Not solved. Programs just got very good."),
    Way("open", "Nobody knows", "Too many people, too much luck, or too much hidden."),
)


@dataclass(frozen=True)
class Solution:
    way: str
    #: What the cover asks before you look.
    ask: str
    answer: str


SOLVED: dict[str, Solution] = {
    # --- on paper
    "nim": Solution("paper", "Can you always win at Nim?",
                    "Write the heaps in binary and add them without carrying. If the result is not "
                    "zero, you can make it zero and win. If it is zero, you lose against somebody "
                    "who knows this."),
    "rps": Solution("paper", "Is there a best throw?",
                    "Only a best mix: each throw one third of the time. Nobody can exploit you, "
                    "and you exploit nobody."),
    "matchingpennies": Solution("paper", "Heads or tails?",
                                "Half and half, and never on a pattern."),
    "prisonersdilemma": Solution("paper", "Talk or stay silent?",
                                 "Played once, betraying is better whatever the other does. That is "
                                 "why two clever players end up worse than two trusting ones."),
    "staghunt": Solution("paper", "Stag or hare?",
                         "Both are stable: everybody on the stag, or everybody on the hares. Which "
                         "one you get depends on trust, not on math."),
    # --- by counting
    "tictactoe": Solution("count", "Who wins with perfect play?",
                          "Nobody. If neither side makes a mistake, every game is a draw."),
    "pig": Solution("count", "When should you stop rolling?",
                    "Holding at 20 is a good rule. The exact answer also looks at both scores: "
                    "roll longer when you are behind. Neller and Presser computed it."),
    "kuhn_poker": Solution("count", "Is bluffing right?",
                           "Yes, and the math says how often. The first player still loses one "
                           "eighteenth of a chip per hand on average."),
    "bullscows": Solution("count", "How many guesses are enough?",
                          "Seven always suffice. With perfect play the average is about 5.21."),
    "frozenlake": Solution("count", "What is the best step on ice?",
                           "Value iteration finds it. On slippery ice you often walk away from "
                           "the goal to stay clear of the holes."),
    "cliffwalking": Solution("count", "Along the cliff or around it?",
                             "The edge is the shortest way and the best one, if you never slip. A "
                             "learner that still experiments does better a step further away."),
    # --- huge searches
    "connect4": Solution("giant", "Who wins with perfect play?",
                         "The first player, by starting in the middle column. Allen and Allis "
                         "both proved it in October 1988."),
    "mancala": Solution("giant", "Does the first player win?",
                        "Yes. With six pits and four seeds each, by eight seeds."),
    "reversi": Solution("giant", "What happens if nobody errs?",
                        "On the 8 x 8 board, a draw. On 4 x 4 and 6 x 6 the second player wins."),
    # --- machines
    "chess": Solution("machine", "Does White win?",
                      "Nobody has proven it. Programs beat every human, and most games between the "
                      "best programs end in a draw."),
    "backgammon": Solution("machine", "Can dice games be learned?",
                           "TD-Gammon taught itself in the early 1990s by playing against itself, "
                           "and changed how people open."),
    "bandit": Solution("machine", "Which arm is best?",
                       "You never know for sure. Good rules keep trying the others less and less "
                       "often, but never stop completely."),
    "cartpole": Solution("machine", "Can you balance forever?",
                         "As long as you like. A simple rule on four numbers is enough, and "
                         "programs find it by falling over a few hundred times."),
    # --- open
    "catan": Solution("open", "What is the best way to settle?",
                      "Nobody knows. More than two players, trading and hidden cards: there is not "
                      "even one clear meaning of \"best\"."),
    "qoiy": Solution("open", "How many numbers may you skip?",
                     "Skipping one is usually fine, skipping three hardly ever. An exact answer "
                     "would have to look at everybody's sheet."),
    "maumau": Solution("open", "Is it all luck?",
                       "Mostly. Keeping sevens and jacks for later helps, but how much depends on "
                       "what the others hide."),
    "liarsdice": Solution("open", "When is a bid a lie?",
                          "For two players with a few dice, computers know. With more, it is about "
                          "reading people."),
    "snakes": Solution("open", "Can you be good at it?",
                       "With one choice per roll, a little. In the classic version without any "
                       "choice, not at all."),
    "maedn": Solution("open", "Who should you kick?",
                      "Usually the token that is closest to home. A full answer for four players "
                      "does not exist."),
    "zalu": Solution("open", "Which tiles should you leave behind?",
                     "Looking at what the next player wants is half the game. Search programs play "
                     "it well, but it is not solved."),
    "monopoly": Solution("open", "Which streets are best?",
                         "The orange ones, because so many players come out of jail right before "
                         "them. How to trade for them, nobody has worked out."),
    "life": Solution("open", "College or career?",
                     "Work out the averages and one road is ahead. But the wheel decides far more "
                     "than you do."),
    "dots": Solution("open", "Why give boxes away?",
                     "Because whoever has to open a long chain loses it. Small boards are solved, "
                     "larger ones are not."),
    "skat": Solution("open", "Can a program bid?",
                     "Good programs play like experts. Perfect play with hidden cards and two "
                     "partners is out of reach."),
    "doppelkopf": Solution("open", "Who is your partner?",
                           "That is the point: you find out while playing. Nobody has a full "
                           "strategy for that."),
}


def place(game_id: str) -> dict:
    """Shelf, room and solution of one game, for the catalog."""
    for shelf in SHELVES:
        if game_id in shelf.games:
            sol = SOLVED.get(game_id)
            return {"shelf": shelf.id, "room": shelf.room, "pos": shelf.games.index(game_id),
                    "solution": dict(sol.__dict__) if sol else None}
    return {"shelf": "", "room": "play", "pos": 99, "solution": None}


def to_json() -> dict:
    return {"shelves": [{"id": s.id, "title": s.title, "room": s.room} for s in SHELVES],
            "ways": [dict(w.__dict__) for w in WAYS]}
